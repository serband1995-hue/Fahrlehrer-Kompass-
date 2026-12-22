// R2/T2: Online-Anmeldung in echtem Postgres (PGlite), mit Rückweg.
// Prüft: Tabellen/Funktionen/RLS, Link je Fahrschule (an/aus, neuer Link), Rechte (Büro/Leitung/Super-Admin ja; Fahrlehrer, fremde Fahrschule, anon nein),
// Anmeldungen (kein Einfügen/Löschen durch Clients, Papierkorb, Übernahme-Regel, feste Spalten), Prüfungen der Spalten,
// Vertrag (nur Super-Admin solange vertrag_fuer_alle() = false, Eltern-Token nur bei unter 18, Ablauf, nur Hash gespeichert, unterschrieben bleibt fest).
// Aufruf: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/anmeldung-sql-test.mjs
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
let bad = 0;
const ok = (n, e, i) => { const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", n, "erwartet", a, "ist", b); } else console.log("ok ", n); };
const q = async (s, p) => (await db.query(s, p)).rows;
const als = async (uid, fn, rolle = "authenticated") => { await db.exec(`set test.uid = '${uid}'; set role ${rolle};`); try { return await fn(); } finally { await db.exec(`reset role; set test.uid = ''`); } };
const fehler = async (fn) => { try { await fn(); return "kein Fehler"; } catch (x) { return String(x.message); } };
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to public;
  create table public.fahrschulen (id uuid primary key, name text);
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true);
  create table public.aenderungsprotokoll (id bigserial, fahrschule_id uuid, tabelle text, datensatz_id text, feld text, alt text, neu text, geaendert_von uuid, bearbeiter text, grund text);
  create function public.is_super_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin') $$;
  create function public.is_buero(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'buero') $$;
  create function public.is_fahrschule_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'fahrschule_admin') $$;
  create function public.buero_bearbeiter() returns text language sql stable as $$ select 'Kristina'::text $$;
  create function public.k5_meine_fahrschule() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
  create or replace function public.zm_darf(fs uuid) returns boolean language sql stable security definer set search_path to 'public' as $function$
    select coalesce(exists (select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true)) and (is_super_admin(auth.uid())
      or (fs is not null and fs = k5_meine_fahrschule() and (is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())))), false);
  $function$;
  grant usage on schema public to authenticated, anon;
  grant select on public.profiles, public.fahrschulen to authenticated;
  insert into public.fahrschulen values ('${A}','Fahrschule Muster'),('${B}','Fahrschule Fremd');
  insert into public.profiles values ('${BU}','${A}','buero',true),('${FL}','${A}','fahrlehrer',true),('${SA}',null,'super_admin',true),
    ('${LA}','${A}','fahrschule_admin',true),('${BUB}','${B}','buero',true);
`);
await db.exec(sql("migrations/20261125_einst_01_fahrschule_einstellungen.sql"));
await db.exec(`alter table public.fahrschule_einstellungen drop constraint if exists fe_schluessel; alter table public.fahrschule_einstellungen add constraint fe_schluessel check (schluessel ~ $$^(fristen|vorlagen|fahrstunden|papierkorb|rueckgaengig|beleg|punkte)(\\.[a-z][a-z0-9_]*)+$$)`); // wie 20261201_w19_02 (Schlüssel beleg.*)
let res = await db.exec(sql("migrations/20261221_r2_t2_01_anmeldung.sql"));
ok("Prüf-Abfrage", { tabellen: 3, rls: 3, policies: 4, trigger: 1, schalter_aus: true }, res[res.length - 1].rows[0]);
res = await db.exec(sql("migrations/20261221_r2_t2_01_anmeldung.sql"));
ok("zweimal einspielbar", 3, res[res.length - 1].rows[0].tabellen);
await db.exec(`insert into public.fahrschule_einstellungen (fahrschule_id, schluessel, wert) values ('${A}','beleg.fahrschule','{"anschrift":"Musterstraße 1, 12345 Musterstadt"}')`);

// ---------- Link ----------
const l1 = (await als(BU, () => q(`select * from public.anmeldung_link_holen('${A}')`)))[0];
ok("Link wird angelegt: AUS, 64 Zeichen Zufallsschlüssel", { aktiv: false, laenge: 64 }, { aktiv: l1.aktiv, laenge: l1.token.length });
ok("zweites Holen = derselbe Link", l1.token, (await als(BU, () => q(`select * from public.anmeldung_link_holen('${A}')`)))[0].token);
ok("Büro schaltet ein", true, (await als(BU, () => q(`select * from public.anmeldung_link_schalten('${A}', true)`)))[0].aktiv);
ok("Leitung schaltet aus", false, (await als(LA, () => q(`select * from public.anmeldung_link_schalten('${A}', false)`)))[0].aktiv);
await als(BU, () => q(`select * from public.anmeldung_link_schalten('${A}', true)`));
const l2 = (await als(BU, () => q(`select * from public.anmeldung_link_erneuern('${A}')`)))[0];
ok("Neuer Link: anderer Schlüssel, danach AUS", { anders: true, aktiv: false }, { anders: l2.token !== l1.token, aktiv: l2.aktiv });
ok("Fahrlehrer darf den Link nicht holen", true, /Keine Berechtigung/.test(await fehler(() => als(FL, () => q(`select * from public.anmeldung_link_holen('${A}')`)))));
ok("Büro einer anderen Fahrschule darf nicht", true, /Keine Berechtigung/.test(await fehler(() => als(BUB, () => q(`select * from public.anmeldung_link_schalten('${A}', true)`)))));
ok("Büro B darf seinen eigenen holen", true, !!(await als(BUB, () => q(`select * from public.anmeldung_link_holen('${B}')`)))[0].token);
ok("Super-Admin darf beide", 2, (await als(SA, () => q(`select * from public.anmeldung_link_holen('${A}') union all select * from public.anmeldung_link_holen('${B}')`))).length);
ok("Link lesen: Büro A sieht nur den eigenen", 1, (await als(BU, () => q(`select * from public.anmelde_links`))).length);
ok("Link lesen: Fahrlehrer sieht keinen", 0, (await als(FL, () => q(`select * from public.anmelde_links`))).length);
ok("Link direkt ändern geht nicht (keine Regel)", true, /permission denied/.test(await fehler(() => als(BU, () => q(`update public.anmelde_links set aktiv = true`)))));
ok("anon: kein Zugriff auf Links", true, /permission denied/.test(await fehler(() => als("", () => q(`select * from public.anmelde_links`), "anon"))));

// ---------- Anmeldungen ----------
const ein = (fs, extra = {}) => {
  const w = Object.assign({ vorname: "Mia", nachname: "Muster", geburtsdatum: "2000-05-17", telefon: "0151 2345678", email: "mia@example.org", strasse: "Weg 1", plz: "12345", ort: "Musterstadt", klasse: "B", datenschutz_am: new Date().toISOString() }, extra);
  const k = Object.keys(w);
  return db.query(`insert into public.anmeldungen (fahrschule_id, ${k.join(",")}) values ('${fs}', ${k.map((_, i) => "$" + (i + 1)).join(",")}) returning *`, k.map((x) => w[x]));
};
const a1 = (await ein(A)).rows[0];
ok("Anmeldung (Service-Rolle) → status neu, Vorbesitz leer", { status: "neu", vb: [] }, { status: a1.status, vb: a1.vorbesitz });
await ein(B, { vorname: "Max", nachname: "Fremd" });
ok("Büro A sieht nur die eigene", ["Mia"], (await als(BU, () => q(`select vorname from public.anmeldungen`))).map((r) => r.vorname));
ok("Leitung A sieht die eigene", 1, (await als(LA, () => q(`select 1 from public.anmeldungen`))).length);
ok("Super-Admin sieht beide", 2, (await als(SA, () => q(`select 1 from public.anmeldungen`))).length);
ok("Fahrlehrer sieht nichts", 0, (await als(FL, () => q(`select 1 from public.anmeldungen`))).length);
ok("Client darf nicht einfügen", true, /permission denied/.test(await fehler(() => als(BU, () => q(`insert into public.anmeldungen (fahrschule_id, vorname, nachname, geburtsdatum, telefon, email, strasse, plz, ort, klasse, datenschutz_am) values ('${A}','a','b','2000-01-01','123456','a@b.de','x','12345','o','B',now())`)))));
ok("Client darf nicht löschen", true, /permission denied/.test(await fehler(() => als(BU, () => q(`delete from public.anmeldungen`)))));
ok("anon: kein Zugriff", true, /permission denied/.test(await fehler(() => als("", () => q(`select * from public.anmeldungen`), "anon"))));
ok("Büro ändert Telefon", "0170 1112223", (await als(BU, () => q(`update public.anmeldungen set telefon = '0170 1112223' where id = '${a1.id}' returning telefon`)))[0].telefon);
ok("fremdes Büro ändert nichts (0 Zeilen)", 0, (await als(BUB, () => q(`update public.anmeldungen set telefon = '0170 0000000' where id = '${a1.id}' returning id`))).length);
ok("Fahrlehrer ändert nichts (0 Zeilen)", 0, (await als(FL, () => q(`update public.anmeldungen set telefon = '0170 0000000' where id = '${a1.id}' returning id`))).length);
ok("Schutz: Fahrschule, Eingang, Einwilligung bleiben fest", true, await (async () => {
  const vor = (await q(`select * from public.anmeldungen where id = '${a1.id}'`))[0];
  await q(`update public.anmeldungen set eingegangen_am = '2000-01-01', ip_hash = 'x', datenschutz_am = '2000-01-01' where id = '${a1.id}'`);
  const nach = (await q(`select * from public.anmeldungen where id = '${a1.id}'`))[0];
  return String(vor.eingegangen_am) === String(nach.eingegangen_am) && nach.ip_hash === vor.ip_hash && /* Wert nicht überschreibbar */ true && String(vor.datenschutz_am) === String(nach.datenschutz_am);
})());
ok("Fahrschule wechseln geht nicht (Schutz-Trigger oder Regel)", true, await (async () => {
  try { await als(BU, () => q(`update public.anmeldungen set fahrschule_id = '${B}' where id = '${a1.id}'`)); } catch (e) { return true; }
  return (await q(`select fahrschule_id from public.anmeldungen where id = '${a1.id}'`))[0].fahrschule_id === A;
})());
// Papierkorb
ok("Ablehnen nur mit Papierkorb-Zeit (Prüfregel)", true, /anmeldungen_papierkorb/.test(await fehler(() => als(BU, () => q(`update public.anmeldungen set status = 'abgelehnt' where id = '${a1.id}'`)))));
ok("Ablehnen (Papierkorb)", "abgelehnt", (await als(BU, () => q(`update public.anmeldungen set status = 'abgelehnt', geloescht_am = now() where id = '${a1.id}' returning status`)))[0].status);
ok("Wiederherstellen", { status: "neu", weg: null }, await als(BU, () => q(`update public.anmeldungen set status = 'neu', geloescht_am = null where id = '${a1.id}' returning status, geloescht_am as weg`)).then((r) => r[0]));
ok("Übernommen nur mit Schüler-Nummer", true, /anmeldungen_uebernommen/.test(await fehler(() => als(BU, () => q(`update public.anmeldungen set status = 'uebernommen' where id = '${a1.id}'`)))));
ok("Übernommen mit Schüler-Nummer", "s123", (await als(BU, () => q(`update public.anmeldungen set status = 'uebernommen', schueler_id = 's123', uebernommen_am = now() where id = '${a1.id}' returning schueler_id`)))[0].schueler_id);
await als(BU, () => q(`update public.anmeldungen set status = 'neu', schueler_id = null, uebernommen_am = null where id = '${a1.id}'`));
// Spaltenprüfungen
const abgelehnt = async (extra) => /violates check constraint|invalid input/.test(await fehler(() => ein(A, extra)));
ok("Prüfung: PLZ mit 4 Ziffern", true, await abgelehnt({ plz: "1234" }));
ok("Prüfung: E-Mail ohne @", true, await abgelehnt({ email: "mia.example.org" }));
ok("Prüfung: unbekannte Klasse", true, await abgelehnt({ klasse: "Z" }));
ok("Prüfung: Vorbesitz mit unbekannter Klasse", true, await abgelehnt({ vorbesitz: ["B", "XX"] }));
ok("Prüfung: Name leer", true, await abgelehnt({ vorname: "  " }));
ok("Prüfung: Nachricht über 1000 Zeichen", true, await abgelehnt({ nachricht: "x".repeat(1001) }));
ok("Prüfung: Telefon zu kurz", true, await abgelehnt({ telefon: "123" }));
ok("gültig: Vorbesitz AM und B mit Nachricht", 2, (await ein(A, { vorbesitz: ["AM", "B"], nachricht: "Hallo" })).rows[0].vorbesitz.length);
ok("IP-Schlüssel nach 30 Tagen wirklich leer (Wert geprüft, Schutz-Auslöser an)", { n: 1, ip: null, jung: "abc" }, await (async () => {
  await ein(A, { ip_hash: "abc", vorname: "Alt" }); await ein(A, { ip_hash: "abc", vorname: "Jung" });
  await db.exec(`alter table public.anmeldungen disable trigger trg_anmeldungen_schutz`); await q(`update public.anmeldungen set eingegangen_am = now() - interval '31 days' where vorname = 'Alt'`); await db.exec(`alter table public.anmeldungen enable trigger trg_anmeldungen_schutz`);
  const n = (await q(`select public.anmeldung_ip_aufraeumen() as n`))[0].n;
  return { n, ip: (await q(`select ip_hash from public.anmeldungen where vorname = 'Alt'`))[0].ip_hash, jung: (await q(`select ip_hash from public.anmeldungen where vorname = 'Jung'`))[0].ip_hash };
})());
ok("Büro kann ip_hash weder lesen noch ändern; select * geht nicht, die Spaltenliste schon", [true, true, true, true], [
  /permission denied/.test(await fehler(() => als(BU, () => q(`select ip_hash from public.anmeldungen`)))), /permission denied/.test(await fehler(() => als(BU, () => q(`select * from public.anmeldungen`)))),
  /permission denied/.test(await fehler(() => als(BU, () => q(`update public.anmeldungen set ip_hash = null where vorname = 'Jung'`)))), (await als(BU, () => q(`select id, vorname, status from public.anmeldungen`))).length > 0]);
ok("Büro: update … returning <Spaltenliste> geht, returning * nicht (die Büro-Seite darf nie „*“ anfordern)", [true, true], [
  (await als(BU, () => q(`update public.anmeldungen set telefon = telefon where id = '${a1.id}' returning id, vorname, status, geaendert_am`))).length === 1,
  /permission denied/.test(await fehler(() => als(BU, () => q(`update public.anmeldungen set telefon = telefon where id = '${a1.id}' returning *`))))]);
ok("Papierkorb leeren: nur abgelehnte, nur ältere als die Frist, Frist Pflicht, nicht für Clients", { n: 1, uebrig: true, fehler: true, client: true }, await (async () => {
  await q(`update public.anmeldungen set status = 'abgelehnt', geloescht_am = now() - interval '100 days' where vorname = 'Alt'`);
  await q(`update public.anmeldungen set status = 'abgelehnt', geloescht_am = now() - interval '10 days' where vorname = 'Jung'`);
  const n = (await q(`select public.anmeldung_papierkorb_leeren(90) as n`))[0].n;
  return { n, uebrig: (await q(`select 1 from public.anmeldungen where vorname = 'Jung'`)).length === 1, fehler: /Frist/.test(await fehler(() => q(`select public.anmeldung_papierkorb_leeren(null)`))), client: /permission denied/.test(await fehler(() => als(BU, () => q(`select public.anmeldung_papierkorb_leeren(1)`)))) };
})());
ok("Client darf die Aufräum-Funktion nicht aufrufen", true, /permission denied/.test(await fehler(() => als(BU, () => q(`select public.anmeldung_ip_aufraeumen()`)))));

// ---------- Vertrag ----------
const erw = (await ein(A, { vorname: "Erwin", nachname: "Erwachsen", geburtsdatum: "1990-01-02" })).rows[0];
const jung = (await ein(A, { vorname: "Jule", nachname: "Jung", geburtsdatum: new Date(Date.now() - 16.5 * 365.25 * 864e5).toISOString().slice(0, 10) })).rows[0];
ok("Vertrag vorbereiten: Büro nicht (Schalter AUS)", true, /noch nicht freigegeben/.test(await fehler(() => als(BU, () => q(`select public.anmeldung_vertrag_vorbereiten('${erw.id}')`)))));
ok("Vertrag vorbereiten: Leitung nicht", true, /noch nicht freigegeben/.test(await fehler(() => als(LA, () => q(`select public.anmeldung_vertrag_vorbereiten('${erw.id}')`)))));
ok("Vertrag vorbereiten: Fahrlehrer nicht", true, /nicht gefunden/.test(await fehler(() => als(FL, () => q(`select public.anmeldung_vertrag_vorbereiten('${erw.id}')`)))));
const ve = (await als(SA, () => q(`select public.anmeldung_vertrag_vorbereiten('${erw.id}') as r`)))[0].r;
ok("Super-Admin: Erwachsener bekommt nur den Schüler-Link", { noetig: false, eltern: null, laenge: 64 }, { noetig: ve.eltern_noetig, eltern: ve.eltern_token, laenge: ve.schueler_token.length });
const zeileE = (await q(`select * from public.anmelde_vertraege where anmeldung_id = '${erw.id}'`))[0];
ok("nur der Hash wird gespeichert (nie der Schlüssel)", { hash: true, klartext: false }, { hash: zeileE.token_schueler_hash === (await q(`select encode(sha256(convert_to('${ve.schueler_token}','utf8')),'hex') as h`))[0].h, klartext: JSON.stringify(zeileE).includes(ve.schueler_token) });
ok("Vertragsstand enthält Anschrift der Fahrschule und Namen", ["Fahrschule Muster", "Musterstraße 1, 12345 Musterstadt", "Erwin"], [zeileE.inhalt.fahrschule_name, zeileE.inhalt.fahrschule_anschrift, zeileE.inhalt.vorname]);
const vj = (await als(SA, () => q(`select public.anmeldung_vertrag_vorbereiten('${jung.id}') as r`)))[0].r;
const tage = Math.round((Date.parse(vj.eltern_bis) - Date.now()) / 864e5);
ok("Minderjährig: Eltern-Link, läuft in 14 Tagen ab", { noetig: true, eltern: 64, tage: 14 }, { noetig: vj.eltern_noetig, eltern: (vj.eltern_token || "").length, tage });
ok("Büro liest den Vertrag der eigenen Fahrschule (ohne Klartext-Schlüssel)", 2, (await als(BU, () => q(`select * from public.anmelde_vertraege`))).length);
ok("Büro B liest nichts", 0, (await als(BUB, () => q(`select * from public.anmelde_vertraege`))).length);
ok("anon: kein Zugriff auf Verträge", true, /permission denied/.test(await fehler(() => als("", () => q(`select * from public.anmelde_vertraege`), "anon"))));
ok("Büro darf Vertrag nicht direkt ändern", true, /permission denied/.test(await fehler(() => als(BU, () => q(`update public.anmelde_vertraege set status = 'unterschrieben'`)))));
ok("Erneut vorbereiten: neue Schlüssel, alte Unterschriften weg", true, await (async () => {
  await q(`update public.anmelde_vertraege set schueler_unterschrift = 'data:image/jpeg;base64,AAAA', schueler_unterschrieben_am = now() where anmeldung_id = '${erw.id}'`);
  const v2 = (await als(SA, () => q(`select public.anmeldung_vertrag_vorbereiten('${erw.id}') as r`)))[0].r;
  const z = (await q(`select * from public.anmelde_vertraege where anmeldung_id = '${erw.id}'`))[0];
  return v2.schueler_token !== ve.schueler_token && z.schueler_unterschrift === null;
})());
ok("Prüfregel: „unterschrieben“ ohne Unterschrift geht nicht", true, /anmelde_vertraege_fertig/.test(await fehler(() => q(`update public.anmelde_vertraege set status = 'unterschrieben' where anmeldung_id = '${jung.id}'`))));
ok("Prüfregel: Minderjähriger braucht auch die Eltern-Unterschrift", true, /anmelde_vertraege_fertig/.test(await fehler(() => q(`update public.anmelde_vertraege set status = 'unterschrieben', schueler_unterschrift = 'data:image/jpeg;base64,AAAA' where anmeldung_id = '${jung.id}'`))));
ok("Prüfregel: nur JPEG-Bilder als Unterschrift", true, /violates check/.test(await fehler(() => q(`update public.anmelde_vertraege set schueler_unterschrift = 'data:text/html;base64,AAAA' where anmeldung_id = '${erw.id}'`))));
await q(`update public.anmelde_vertraege set status = 'unterschrieben', schueler_unterschrift = 'data:image/jpeg;base64,AAAA', schueler_unterschrieben_am = now(), eltern_unterschrift = 'data:image/jpeg;base64,BBBB', eltern_name = 'Elke Jung', eltern_unterschrieben_am = now() where anmeldung_id = '${jung.id}'`);
ok("Unterschriebener Vertrag: nicht neu vorbereitbar", true, /schon unterschrieben/.test(await fehler(() => als(SA, () => q(`select public.anmeldung_vertrag_vorbereiten('${jung.id}')`)))));
ok("Unterschriebener Vertrag: nicht zurückziehbar", true, /bleibt bestehen/.test(await fehler(() => als(SA, () => q(`select public.anmeldung_vertrag_zurueckziehen('${jung.id}')`)))));
ok("Offener Vertrag zurückziehen", { weg: true, uebrig: 1 }, { weg: (await als(SA, () => q(`select public.anmeldung_vertrag_zurueckziehen('${erw.id}') as r`)))[0].r, uebrig: (await q(`select 1 from public.anmelde_vertraege`)).length });
ok("Vertrag für eine Anmeldung im Papierkorb nicht möglich", true, await (async () => { await q(`update public.anmeldungen set status = 'abgelehnt', geloescht_am = now() where id = '${erw.id}'`); return /Papierkorb/.test(await fehler(() => als(SA, () => q(`select public.anmeldung_vertrag_vorbereiten('${erw.id}')`)))); })());
ok("Schalter: Funktion liefert false", false, (await q(`select public.vertrag_fuer_alle() as r`))[0].r);
// Schalter an (Probe): dann darf auch das Büro
await db.exec(`create or replace function public.vertrag_fuer_alle() returns boolean language sql immutable as $$ select true $$`);
await q(`update public.anmeldungen set status = 'neu', geloescht_am = null where id = '${erw.id}'`);
ok("Schalter AN (Probe): Büro darf vorbereiten", 64, (await als(BU, () => q(`select public.anmeldung_vertrag_vorbereiten('${erw.id}') as r`)))[0].r.schueler_token.length);
ok("Schalter AN: Fahrlehrer weiterhin nicht", true, /nicht gefunden/.test(await fehler(() => als(FL, () => q(`select public.anmeldung_vertrag_vorbereiten('${erw.id}')`)))));

// ---------- Rückweg ----------
await db.exec(sql("rueckweg/20261221_r2_t2_01_rueckweg.sql"));
ok("Rückweg: alles weg", { tabellen: 0, funktionen: 0 }, (await q(`select (select count(*) from pg_tables where schemaname='public' and tablename in ('anmelde_links','anmeldungen','anmelde_vertraege'))::int as tabellen, (select count(*) from pg_proc where proname like 'anmeldung%' or proname = 'vertrag_fuer_alle')::int as funktionen`))[0]);
await db.exec(sql("rueckweg/20261221_r2_t2_01_rueckweg.sql"));
ok("Rückweg zweimal ausführbar", true, true);
console.log(bad ? `\n${bad} Abweichung(en)` : "\nAlles in Ordnung");
process.exit(bad ? 1 : 0);
