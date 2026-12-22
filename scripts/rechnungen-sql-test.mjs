// R3 T1: Rechnungen in echtem Postgres (PGlite), mit Rückweg.
// Prüft: Nummernkreis lückenlos je Fahrschule und Jahr (auch nach gescheitertem Ausstellen/abgebrochener Transaktion), Beträge/Steuer vom Server,
// ausgestellt = kein Ändern/Löschen/Leeren (auch nicht als Besitzer der Datenbank), Client setzt nie Nummer/Status, Storno nur als
// Storno-Rechnung (einmal, nie ein Storno), Entwurf: Papierkorb und 7 Tage, Rechte (Büro/Leitung/Super-Admin; Fahrlehrer, fremde Fahrschule, anon nein).
// Aufruf: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/rechnungen-sql-test.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let PGlite;
try { ({ PGlite } = require("@electric-sql/pglite")); } catch (e) {
  console.error("PGlite fehlt: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 und NODE_PATH=/tmp/w15-pg/node_modules");
  process.exit(1);
}
const R = join(fileURLToPath(new URL(".", import.meta.url)), "..", "supabase") + "/";
const sql = (n) => readFileSync(R + n, "utf8");
const db = new PGlite();
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const BU = "aaaaaaaa-0000-4000-8000-000000000001", FL = "aaaaaaaa-0000-4000-8000-000000000002", SA = "aaaaaaaa-0000-4000-8000-000000000003",
  LA = "aaaaaaaa-0000-4000-8000-000000000004", BUB = "aaaaaaaa-0000-4000-8000-000000000005";
let bad = 0, n = 0;
const ok = (name, e, i) => { n++; const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", name, "erwartet", a, "ist", b); } else console.log("ok ", name); };
const q = async (s, p) => (await db.query(s, p)).rows;
const als = async (uid, fn, rolle = "authenticated") => { await db.exec(`set test.uid = '${uid}'; set role ${rolle};`); try { return await fn(); } finally { await db.exec(`reset role; set test.uid = ''`); } };
const fehler = async (fn) => { try { await fn(); return "kein Fehler"; } catch (x) { return String(x.message); } };
const scheitert = async (name, muster, fn) => { const m = await fehler(fn); ok(name, true, muster.test(m) || m); };
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to public;
  create table public.fahrschulen (id uuid primary key, name text);
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true);
  create table public.schueler (id text primary key, fahrschule_id uuid, name text);
  create table public.aenderungsprotokoll (id bigserial, fahrschule_id uuid, tabelle text, datensatz_id text, feld text, alt text, neu text, geaendert_von uuid, bearbeiter text, grund text);
  create function public.is_super_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin') $$;
  create function public.is_buero(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'buero') $$;
  create function public.is_fahrschule_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'fahrschule_admin') $$;
  create function public.buero_bearbeiter() returns text language sql stable as $$ select 'Kristina'::text $$;
  create function public.k5_meine_fahrschule() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
  -- zm_darf wörtlich wie 20261124_zm_01
  create or replace function public.zm_darf(fs uuid) returns boolean language sql stable security definer set search_path to 'public' as $function$
    select coalesce(exists (select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true)) and (is_super_admin(auth.uid())
      or (fs is not null and fs = k5_meine_fahrschule() and (is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())))), false);
  $function$;
  grant usage on schema public to authenticated, anon;
  grant select on public.schueler, public.profiles, public.fahrschulen to authenticated;
  insert into public.fahrschulen values ('${A}','Fahrschule Muster'),('${B}','Fahrschule Fremd');
  insert into public.profiles values ('${BU}','${A}','buero',true),('${FL}','${A}','fahrlehrer',true),('${SA}',null,'super_admin',true),
    ('${LA}','${A}','fahrschule_admin',true),('${BUB}','${B}','buero',true);
  insert into public.schueler values ('s1','${A}','Mia Muster'),('s2','${B}','Max Fremd');
`);
await db.exec(sql("migrations/20261125_einst_01_fahrschule_einstellungen.sql"));
await db.exec("alter table public.fahrschule_einstellungen drop constraint if exists fe_schluessel");
let res = await db.exec(sql("migrations/20261222_r3_t1_01_rechnungen.sql"));
ok("Prüf-Abfrage", { tabellen: 3, rls: true, client_nummer: false, anon_stellt_aus: false }, res[res.length - 1].rows[0]);
res = await db.exec(sql("migrations/20261222_r3_t1_01_rechnungen.sql"));
ok("zweimal einspielbar", 3, res[res.length - 1].rows[0].tabellen);

const POSTEN = (preis = 11900, menge = 1) => JSON.stringify([{ quelle: "fahrstunde|2026-01-01", text: "Übungsfahrstunde", menge, einzel_cent: preis, cent: 1 }]);
const entwurf = (uid = BU, fs = A, o = {}) => als(uid, async () => (await q(
  `insert into public.rechnungen (fahrschule_id, schueler_id, leistung_von, leistung_bis, empfaenger, posten, zahlungstext)
   values ($1, $2, '2026-01-01', '2026-01-31', $3, $4, 'Bitte zahlen') returning *`,
  [fs, o.sid || (fs === A ? "s1" : "s2"), o.empf || JSON.stringify({ name: "Mia Muster", anschrift: "Musterweg 1\n12345 Musterstadt" }), o.posten || POSTEN()]))[0]);
const stand = async (id) => ((await q("select geaendert_am::text as s from public.rechnungen where id = $1", [id]))[0] || {}).s || null;
const stellAus = async (id, uid = BU, s) => { const st = s === undefined ? await stand(id) : s; return als(uid, async () => (await q("select * from public.rechnung_ausstellen($1,$2)", [id, st]))[0]); };
const storniere = (id, grund = "falscher Betrag", uid = BU) => als(uid, async () => (await q("select * from public.rechnung_stornieren($1,$2)", [id, grund]))[0]);
const einst = (daten, fs = A, uid = BU) => als(uid, () => q(`insert into public.rechnung_einstellungen (fahrschule_id, daten) values ($1,$2) on conflict (fahrschule_id) do update set daten = excluded.daten`, [fs, JSON.stringify(daten)]));
const zaehler = async (fs = A) => ((await q("select letzte from public.rechnung_zaehler where fahrschule_id = $1", [fs]))[0] || { letzte: 0 }).letzte;
const jahr = new Date(Date.now()).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }).slice(0, 4);
const nr = (i, p = "RE") => `${p}-${jahr}-${String(i).padStart(4, "0")}`;

// Ohne Einstellungen/Kopf wird nicht ausgestellt, und keine Nummer verbraucht
const e1 = await entwurf();
ok("Entwurf ohne Nummer", [null, "entwurf", "rechnung"], [e1.nummer, e1.status, e1.art]);
await scheitert("ohne Kopf der Fahrschule nicht ausstellbar", /Name und Anschrift der Fahrschule/, () => stellAus(e1.id));
await als(BU, () => q(`insert into public.fahrschule_einstellungen (fahrschule_id, schluessel, wert) values ($1,'beleg.fahrschule',$2)`, [A, JSON.stringify({ name: "", anschrift: "Schulweg 1\n12345 Musterstadt", steuernummer: "12/345/6789", ustid: "" })]));
await scheitert("ohne Umsatzsteuer-Einstellung nicht ausstellbar", /Umsatzsteuer-Einstellung/, () => stellAus(e1.id));
await einst({ ust_modus: "regel", ust_satz: "19", praefix: "re", iban: "DE00" });
for (const [name, was, muster] of [
  ["ohne Anschrift des Empfängers", { empf: JSON.stringify({ name: "X" }) }, /Empfängers/],
  ["ohne Position", { posten: "[]" }, /keine Position/],
  ["Menge 0", { posten: POSTEN(100, 0) }, /Menge oder Preis/],
  ["Preis kein Zahlwert", { posten: JSON.stringify([{ text: "a", menge: 1, einzel_cent: "abc" }]) }, /Menge oder Preis/],
  ["Betrag negativ", { posten: POSTEN(-500) }, /größer als 0/],
]) { const e = await entwurf(BU, A, was); await scheitert(name, muster, () => stellAus(e.id)); }
ok("gescheiterte Versuche verbrauchen keine Nummer", 0, await zaehler());

const a1 = await stellAus(e1.id);
ok("Nr. 1, Format mit Präfix (groß) und Jahr", [nr(1), "ausgestellt", 1], [a1.nummer, a1.status, a1.lfd]);
ok("Server rechnet: Brutto, Netto, Steuer", [11900, 10000, 1900, 11900], [Number(a1.brutto_cent), Number(a1.netto_cent), Number(a1.steuer_cent), a1.posten[0].cent]);
ok("Aussteller und Steuer als feste Kopie", ["Fahrschule Muster", "12/345/6789", "DE00", "regel", 19], [a1.aussteller.name, a1.aussteller.steuernummer, a1.aussteller.iban, a1.steuer.modus, a1.steuer.satz]);
await scheitert("zweimal ausstellen geht nicht", /schon ausgestellt/, () => stellAus(a1.id));

// Wettlauf: bestätigt wurde ein anderer Stand als jetzt gespeichert ist
const e0 = await entwurf();
const s0 = await stand(e0.id);
await als(BU, () => q("update public.rechnungen set posten = $2 where id = $1", [e0.id, POSTEN(99900)]));
await scheitert("Entwurf inzwischen geändert: nicht ausstellbar", /inzwischen geändert/, () => stellAus(e0.id, BU, s0));
await scheitert("alter Aufruf ohne Stand wird abgelehnt", /neu laden/, () => als(BU, () => q("select public.rechnung_ausstellen($1)", [e0.id])));
await scheitert("Stand kann der Client nicht setzen", /permission denied/, () => als(BU, () => q("update public.rechnungen set geaendert_am = now() where id = $1", [e0.id])));
ok("abgelehnt: keine Nummer verbraucht, bleibt Entwurf", [1, "entwurf"], [await zaehler(), (await q("select status from public.rechnungen where id = $1", [e0.id]))[0].status]);

// Abgebrochene Transaktion nach dem Ausstellen: Zähler rollt mit zurück
const e2 = await entwurf();
await db.exec(`begin; set test.uid = '${BU}'; set local role authenticated; select public.rechnung_ausstellen('${e2.id}', '${await stand(e2.id)}'); rollback; reset role;`);
ok("Rollback: keine Nummer verbraucht", [1, "entwurf"], [await zaehler(), (await q("select status from public.rechnungen where id = $1", [e2.id]))[0].status]);
const a2 = await stellAus(e2.id, LA);
ok("Leitung stellt aus: Nr. 2 ohne Lücke", nr(2), a2.nummer);
ok("Super-Admin darf", nr(3), (await stellAus((await entwurf(SA)).id, SA)).nummer);

// Unveränderlich
for (const [name, s] of [["Text ändern", "update public.rechnungen set zahlungstext = 'x' where id = $1"], ["Posten ändern", "update public.rechnungen set posten = '[]' where id = $1"],
  ["Betrag ändern", "update public.rechnungen set brutto_cent = 1 where id = $1"], ["zurück auf Entwurf", "update public.rechnungen set status = 'entwurf', nummer = null, lfd = null where id = $1"],
  ["Papierkorb", "update public.rechnungen set geloescht_am = now() where id = $1"], ["löschen", "delete from public.rechnungen where id = $1"]]) {
  await scheitert("Datenbank-Besitzer: " + name + " gesperrt", /kann nicht (geändert|gelöscht)/, () => q(s, [a1.id]));
}
await scheitert("Besitzer: truncate gesperrt", /nicht geleert/, () => db.exec("truncate public.rechnungen cascade"));
await scheitert("Client: Nummer setzen verboten", /permission denied/, () => als(BU, () => q("update public.rechnungen set nummer = 'RE-1' where id = $1", [a1.id])));
await scheitert("Client: Betrag beim Anlegen verboten", /permission denied/, () => als(BU, () => q("insert into public.rechnungen (fahrschule_id, brutto_cent) values ($1, 5)", [A])));
await scheitert("Client: Status 'ausgestellt' verboten", /permission denied/, () => als(BU, () => q("insert into public.rechnungen (fahrschule_id, status) values ($1, 'ausgestellt')", [A])));
ok("Client: Ändern einer ausgestellten Rechnung trifft keine Zeile", 0, (await als(BU, () => q("update public.rechnungen set zahlungstext = 'x' where id = $1 returning id", [a1.id]))).length);
ok("Client: Löschen einer ausgestellten Rechnung trifft keine Zeile", 0, (await als(BU, () => q("delete from public.rechnungen where id = $1 returning id", [a1.id]))).length);
ok("Aufräumen der 7 Tage rührt ausgestellte nicht an", [0, 3], [(await q("select public.rechnung_papierkorb_leeren() as n"))[0].n, (await q("select count(*)::int n from public.rechnungen where status = 'ausgestellt'"))[0].n]);

// Storno
await scheitert("Storno ohne Grund", /Grund/, () => storniere(a1.id, "  "));
const st = await storniere(a1.id);
ok("Storno: eigene Nummer, verweist aufs Original, negative Beträge", [nr(4), "storno", "ausgestellt", a1.id, nr(1), -11900, -10000, -1900, -11900, -11900],
  [st.nummer, st.art, st.status, st.storno_von, st.storno_nummer, Number(st.brutto_cent), Number(st.netto_cent), Number(st.steuer_cent), st.posten[0].einzel_cent, st.posten[0].cent]);
ok("Original unverändert", [nr(1), 11900, "ausgestellt"], await q("select * from public.rechnungen where id = $1", [a1.id]).then(([x]) => [x.nummer, Number(x.brutto_cent), x.status]));
await scheitert("zweites Storno", /schon storniert/, () => storniere(a1.id));
await scheitert("Storno eines Stornos", /Nur eine ausgestellte Rechnung/, () => storniere(st.id));
await scheitert("Storno eines Entwurfs", /Nur eine ausgestellte Rechnung/, async () => storniere((await entwurf()).id));
ok("gescheiterte Stornos verbrauchen keine Nummer", 4, await zaehler());
await scheitert("Storno-Rechnung löschen", /kann nicht gelöscht/, () => q("delete from public.rechnungen where id = $1", [st.id]));

// Fremde, Fahrlehrer, anon
const e3 = await entwurf();
await scheitert("Fahrlehrer kann nicht ausstellen", /keine Berechtigung/, () => stellAus(e3.id, FL));
await scheitert("fremdes Büro kann nicht ausstellen", /keine Berechtigung/, () => stellAus(e3.id, BUB));
await scheitert("fremdes Büro kann nicht stornieren", /keine Berechtigung/, () => storniere(a2.id, "x", BUB));
await scheitert("anon darf die Funktion nicht", /permission denied/, () => als("", () => q("select public.rechnung_ausstellen($1, now())", [e3.id]), "anon"));
await scheitert("anon liest nichts", /permission denied/, () => als("", () => q("select * from public.rechnungen"), "anon"));
ok("Fahrlehrer sieht nichts", 0, (await als(FL, () => q("select id from public.rechnungen"))).length);
ok("fremdes Büro sieht nichts", 0, (await als(BUB, () => q("select id from public.rechnungen"))).length);
await scheitert("Fahrlehrer legt keinen Entwurf an", /row-level security/, () => entwurf(FL));
await scheitert("fremdes Büro legt nicht in Schule A an", /row-level security/, () => entwurf(BUB, A));
await scheitert("Zähler für Clients gesperrt", /permission denied/, () => als(BU, () => q("select * from public.rechnung_zaehler")));
await scheitert("Nummernfunktion für Clients gesperrt", /permission denied/, () => als(BU, () => q("select public.rechnung_nummer_nehmen($1, 2026)", [A])));
ok("Einstellungen fremder Schule unsichtbar", 0, (await als(BUB, () => q("select * from public.rechnung_einstellungen"))).length);
await scheitert("Schüler eines Entwurfs bleibt", /permission denied|bleiben fest/, () => als(BU, () => q("update public.rechnungen set schueler_id = 's2' where id = $1", [e3.id])));

// Eigener Nummernkreis je Fahrschule; Kleinunternehmer und steuerfrei
await als(BUB, () => q(`insert into public.fahrschule_einstellungen (fahrschule_id, schluessel, wert) values ($1,'beleg.fahrschule',$2)`, [B, JSON.stringify({ anschrift: "Fremdweg 2", ustid: "DE123456789" })]));
await einst({ ust_modus: "klein" }, B, BUB);
const k = await stellAus((await entwurf(BUB, B)).id, BUB);
ok("Fahrschule B beginnt bei 1, Kleinunternehmer: keine Steuer, Standardhinweis", [nr(1), 0, 11900, true], [k.nummer, Number(k.steuer_cent), Number(k.netto_cent), /§ 19 UStG/.test(k.steuer.hinweis)]);
await einst({ ust_modus: "frei" });
await scheitert("steuerfrei ohne Hinweistext", /Hinweistext/, () => stellAus(e3.id));
await einst({ ust_modus: "frei", hinweis_frei: "Steuerfrei nach § 4 Nr. 21 UStG", praefix: "FA" });
const f = await stellAus(e3.id);
ok("steuerfrei: Präfix geändert, Zähler läuft weiter", [nr(5, "FA"), 0, "Steuerfrei nach § 4 Nr. 21 UStG"], [f.nummer, Number(f.steuer_cent), f.steuer.hinweis]);
ok("alte Rechnung behält ihre Steuer", "regel", (await q("select steuer from public.rechnungen where id = $1", [a2.id]))[0].steuer.modus);
await einst({ ust_modus: "regel", ust_satz: "7,0" });
const rund = await stellAus((await entwurf(BU, A, { posten: JSON.stringify([{ text: "a", menge: 0.5, einzel_cent: 333 }, { text: "b", menge: 3, einzel_cent: 1001 }]) })).id);
ok("Rundung je Position, Netto/Steuer gehen auf", [167 + 3003, true], [Number(rund.brutto_cent), Number(rund.netto_cent) + Number(rund.steuer_cent) === Number(rund.brutto_cent)]);
const half = await stellAus((await entwurf(BU, A, { posten: JSON.stringify([{ text: "a", menge: 1.5, einzel_cent: 4501 }, { text: "b", menge: 0.29, einzel_cent: 50 }]) })).id);
ok("halbe Cent: weg von null (wie der Kompass)", [6752, 15], half.posten.map((p) => p.cent));
ok("alle Nummern von Schule A lückenlos", [1, 2, 3, 4, 5, 6, 7], (await q("select lfd from public.rechnungen where fahrschule_id = $1 and lfd is not null order by lfd", [A])).map((r) => r.lfd));
await q("update public.rechnung_zaehler set letzte = 9999 where fahrschule_id = $1", [A]);
ok("über 9999 wird nicht abgeschnitten", `RE-${jahr}-10000`, (await stellAus((await entwurf()).id)).nummer);

// Entwurf: Papierkorb
const w = await entwurf();
ok("ohne Papierkorb nicht endgültig löschbar", 0, (await als(BU, () => q("delete from public.rechnungen where id = $1 returning id", [w.id]))).length);
await als(BU, () => q("update public.rechnungen set geloescht_am = now() where id = $1", [w.id]));
await scheitert("aus dem Papierkorb nicht ausstellbar", /Papierkorb/, () => stellAus(w.id));
ok("noch keine 7 Tage: bleibt", 0, (await q("select public.rechnung_papierkorb_leeren() as n"))[0].n);
await q("update public.rechnungen set geloescht_am = now() - interval '8 days' where id = $1", [w.id]);
ok("nach 7 Tagen weg", 1, (await q("select public.rechnung_papierkorb_leeren() as n"))[0].n);
const w2 = await entwurf();
await als(BU, () => q("update public.rechnungen set geloescht_am = now() where id = $1", [w2.id]));
await als(BU, () => q("update public.rechnungen set geloescht_am = null where id = $1", [w2.id]));
await als(BU, () => q("update public.rechnungen set geloescht_am = now() where id = $1", [w2.id]));
ok("Entwurf im Papierkorb von Hand endgültig löschbar", 1, (await als(BU, () => q("delete from public.rechnungen where id = $1 returning id", [w2.id]))).length);

// Rückweg: bricht ab, solange Rechnungen ausgestellt sind
await scheitert("Rückweg bricht bei ausgestellten Rechnungen ab", /Aufbewahrungspflicht/, () => db.exec(sql("rueckweg/20261222_r3_t1_01_rueckweg.sql")));
ok("Rechnungen noch da", true, (await q("select count(*)::int n from public.rechnungen"))[0].n > 0);
const leer = new PGlite();
await leer.exec(`create role anon; create role authenticated; create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
  create table public.fahrschulen (id uuid primary key); create function public.zm_darf(fs uuid) returns boolean language sql as $$ select false $$;`);
await leer.exec(sql("migrations/20261222_r3_t1_01_rechnungen.sql"));
await leer.exec(sql("rueckweg/20261222_r3_t1_01_rueckweg.sql"));
ok("Rückweg ohne Rechnungen räumt alles weg", 0, (await leer.query("select count(*)::int n from pg_tables where tablename like 'rechnung%'")).rows[0].n);

console.log(bad ? `\n${bad} von ${n} Prüfungen abweichend` : `\nAlle ${n} Prüfungen in Ordnung.`);
process.exit(bad ? 1 : 0);
