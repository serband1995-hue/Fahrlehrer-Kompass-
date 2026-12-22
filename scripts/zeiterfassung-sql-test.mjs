// R3 T3: Zeiterfassung in echtem Postgres (PGlite): wer darf lesen/schreiben, Protokoll, Prüfungen, Papierkorb, Rückbau.
// Aufruf: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/zeiterfassung-sql-test.mjs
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
const MIG = readFileSync(R + "migrations/20261222_r3_t3_01_zeiterfassung.sql", "utf8");
const db = new PGlite();
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const id = (n) => `aaaaaaaa-0000-4000-8000-0000000000${n}`;
const BU = id("01"), FL = id("02"), SA = id("03"), LA = id("04"), FL2 = id("05"), LB = id("06");
const P1 = id("11"), P2 = id("12"), PB = id("13");
let bad = 0;
const ok = (n, e, i) => { const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", n, "erwartet", a, "ist", b); } else console.log("ok ", n); };
const q = async (s, p) => (await db.query(s, p)).rows;
const als = async (uid, fn, person = "") => { await db.exec(`set test.uid = '${uid}'; set test.person = '${person}'; set role authenticated;`); try { return await fn(); } finally { await db.exec(`reset role; set test.uid = ''; set test.person = ''`); } };
const fehler = async (fn) => { try { await fn(); return ""; } catch (x) { return String(x.code || x.message); } };
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to public;
  create table public.fahrschulen (id uuid primary key, name text);
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true, name text);
  create table public.buero_personen (id uuid primary key, fahrschule_id uuid, name text);
  create table public.buero_sitzungen (person_id uuid, fahrschule_id uuid);
  create function public.buero_sitzung_zeile() returns public.buero_sitzungen language sql stable security definer as $$
    select p.id, p.fahrschule_id from public.buero_personen p where p.id = nullif(current_setting('test.person', true), '')::uuid $$;
  create function public.buero_bearbeiter() returns text language sql stable security definer as $$
    select coalesce((select name from public.buero_personen where id = nullif(current_setting('test.person', true), '')::uuid),
      (select name from public.profiles where id = auth.uid() and rolle <> 'buero')) $$;
  create function public.is_super_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin') $$;
  create function public.is_buero(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'buero') $$;
  create function public.is_fahrschule_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'fahrschule_admin') $$;
  create function public.k5_meine_fahrschule() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() and aktiv and rolle <> 'entfernt' $$;
  create function public.zm_darf(fs uuid) returns boolean language sql stable security definer set search_path to 'public' as $function$
    select coalesce(exists (select 1 from public.profiles p where p.id = auth.uid() and p.aktiv) and (is_super_admin(auth.uid())
      or (fs is not null and fs = k5_meine_fahrschule() and (is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())))), false);
  $function$;
  grant usage on schema public to authenticated, anon;
  insert into public.fahrschulen values ('${A}','Muster'),('${B}','Fremd');
  insert into public.profiles values ('${BU}','${A}','buero',true,'Büro'),('${FL}','${A}','fahrlehrer',true,'Fritz Muster'),('${SA}','${A}','super_admin',true,'Admin'),
    ('${LA}','${A}','fahrschule_admin',true,'Lea Muster'),('${FL2}','${A}','fahrlehrer',true,'Frida Muster'),('${LB}','${B}','fahrschule_admin',true,'Leo Fremd');
  insert into public.buero_personen values ('${P1}','${A}','Mia Muster'),('${P2}','${A}','Noah Muster'),('${PB}','${B}','Bo Fremd');
`);
// Sicherungsliste wie zuletzt eingespielt (W44), damit die Ergänzung am echten Text geprüft wird
const W44 = readFileSync(R + "migrations/20261210_w44_02_fuhrpark.sql", "utf8");
const LISTE = W44.slice(W44.indexOf("create or replace function public.w24_tabellen_liste()"));
await db.exec(LISTE.slice(0, LISTE.indexOf("$function$;") + 11));
const liste = () => q("select reihe, tabelle, bereich, spalte, art from public.w24_tabellen_liste() order by reihe, tabelle");
const vorher = await liste();
await db.exec(MIG);
await db.exec(MIG);
ok("Migration zweimal ausführbar", true, true);
const nachher = await liste();
ok("Sicherung: drei Tabellen je einmal ergänzt", ["arbeitszeit_einstellungen:voll", "arbeitszeiten:anhaengen", "arbeitszeit_protokoll:anhaengen"], nachher.filter((x) => x.tabelle.startsWith("arbeitszeit")).map((x) => x.tabelle + ":" + x.art));
ok("Sicherung: vorhandene Einträge unverändert", vorher, nachher.filter((x) => !x.tabelle.startsWith("arbeitszeit")));

const min = (m) => new Date(Date.now() + m * 60000).toISOString();
const neu = (art, pid, extra = {}) => {
  const w = { fahrschule_id: A, person_art: art, person_id: pid, beginn: min(0), datum: "2000-01-01", ...extra };
  if (w.pausen) w.pausen = JSON.stringify(w.pausen);
  const k = Object.keys(w);
  return q(`insert into public.arbeitszeiten (${k.join(",")}) values (${k.map((_, i) => "$" + (i + 1)).join(",")}) returning *`, k.map((x) => w[x]));
};
const up = (zid, set, werte = []) => q(`update public.arbeitszeiten set ${set} where id = '${zid}' returning *`, werte);
const anz = async () => (await q("select count(*)::int n from public.arbeitszeiten"))[0].n;

// Stempeln
const z = (await als(FL, () => neu("profil", FL)))[0];
ok("Stempeln: Name, Datum vom Server, nicht nachträglich", ["Fritz Muster", false, true], [z.person_name, z.nachtraeglich, String(z.datum.getFullYear?.() || z.datum).slice(0, 4) !== "2000"]);
ok("zweiter offener Eintrag abgelehnt", true, !!(await fehler(() => als(FL, () => neu("profil", FL)))));
ok("Pause beginnen ist Stempeln", false, (await als(FL, () => up(z.id, "pausen = $1", [JSON.stringify([{ von: min(0), bis: null }])])))[0].nachtraeglich);
const p = (await q("select pausen from public.arbeitszeiten where id = $1", [z.id]))[0].pausen;
await db.exec("select pg_sleep(0.05)");
ok("Pause beenden + Ende ist Stempeln", false, (await als(FL, () => up(z.id, "pausen = $1, ende = $2", [JSON.stringify([{ von: p[0].von, bis: min(0) }]), min(0)])))[0].nachtraeglich);
// Korrektur
ok("Beginn ändern = nachträglich", true, (await als(FL, () => up(z.id, "beginn = $1, grund = 'vergessen'", [min(-120)])))[0].nachtraeglich);
ok("Merker lässt sich nicht löschen", true, (await als(FL, () => up(z.id, "nachtraeglich = false")))[0].nachtraeglich);
const log = await q("select aktion, grund, geaendert_von_name n, alt, neu from public.arbeitszeit_protokoll where zeit_id = $1 order by id", [z.id]);
ok("Protokoll: Stempel, Stempel, Stempel, Korrektur", ["stempel", "stempel", "stempel", "korrektur"], log.map((x) => x.aktion));
ok("Protokoll: wer, Grund, alt und neu", ["Fritz Muster", "vergessen", true], [log[3].n, log[3].grund, log[3].alt.beginn !== log[3].neu.beginn]);
ok("Protokoll nicht änderbar", "42501", await fehler(() => als(LA, () => q("delete from public.arbeitszeit_protokoll"))));
ok("Protokoll nicht beschreibbar", "42501", await fehler(() => als(LA, () => q("update public.arbeitszeit_protokoll set grund = 'x'"))));
// Nachtragen und Prüfungen
const gestern = (await als(FL, () => neu("profil", FL, { beginn: min(-1800), ende: min(-1500) })))[0];
ok("Nachtrag ist nachträglich", [true, "nachtrag"], [gestern.nachtraeglich, (await q("select aktion from public.arbeitszeit_protokoll where zeit_id=$1", [gestern.id]))[0].aktion]);
ok("Überschneidung abgelehnt", "23P01", await fehler(() => als(FL, () => neu("profil", FL, { beginn: min(-1600), ende: min(-1400) }))));
ok("Zukunft abgelehnt", "22023", await fehler(() => als(FL2, () => neu("profil", FL2, { beginn: min(60) }))));
ok("Pause außerhalb abgelehnt", "22023", await fehler(() => als(FL2, () => neu("profil", FL2, { beginn: min(-100), ende: min(-10), pausen: [{ von: min(-200), bis: min(-150) }] }))));
ok("Ende vor Beginn abgelehnt", "22023", await fehler(() => als(FL2, () => neu("profil", FL2, { beginn: min(-10), ende: min(-20) }))));
ok("Person wechseln verboten", "42501", await fehler(() => als(LA, () => up(z.id, `person_id = '${FL2}'`))));
// Rechte
ok("Fahrlehrer sieht nur eigene", [2, 2], [(await als(FL, () => q("select * from public.arbeitszeiten"))).length, await anz()]);
ok("Kollege sieht nichts", [0, 0], [(await als(FL2, () => q("select * from public.arbeitszeiten"))).length, (await als(FL2, () => q("select * from public.arbeitszeit_protokoll"))).length]);
ok("Kollege ändert nichts", 0, (await als(FL2, () => up(z.id, "grund = 'x'"))).length);
ok("Kollege legt nichts für andere an", "42501", await fehler(() => als(FL2, () => neu("profil", FL, { beginn: min(-3000), ende: min(-2900) }))));
{ const fl = (await als(LA, () => q(`select beginn from public.arbeitszeiten where person_id = '${FL}' order by beginn limit 1`)))[0];
  ok("Kollege erfährt nichts über fremde Zeiten (Überschneidung)", "42501", fl ? await fehler(() => als(FL2, () => neu("profil", FL, { beginn: new Date(fl.beginn).toISOString(), ende: min(5) }))) : "kein FL-Eintrag"); }
ok("Büro liest alle", 2, (await als(BU, () => q("select * from public.arbeitszeiten"))).length);
ok("Büro ändert fremde nicht", 0, (await als(BU, () => up(z.id, "grund = 'x'"), P1)).length);
ok("Büro ohne PIN kann nicht stempeln", "42501", await fehler(() => als(BU, () => neu("buero", P1))));
ok("Büro-Person stempelt nicht für andere", "42501", await fehler(() => als(BU, () => neu("buero", P2), P1)));
const b = (await als(BU, () => neu("buero", P1), P1))[0];
ok("Büro-Person stempelt selbst", "Mia Muster", b.person_name);
ok("Büro-Konto selbst ist keine Person", "42501", await fehler(() => als(BU, () => neu("profil", BU), P1)));
ok("Leitung ändert fremde, Protokoll nennt sie", ["Lea Muster", "korrektur"], await als(LA, () => up(z.id, "beginn = $1", [min(-130)])).then(async () => { const r = (await q("select geaendert_von_name n, aktion from public.arbeitszeit_protokoll where zeit_id=$1 order by id desc limit 1", [z.id]))[0]; return [r.n, r.aktion]; }));
ok("Leitung trägt für Kollegin nach", 1, (await als(LA, () => neu("profil", FL2, { beginn: min(-600), ende: min(-500) }))).length);
ok("fremde Leitung sieht nichts", 0, (await als(LB, () => q("select * from public.arbeitszeiten"))).length);
ok("fremde Person in eigene Schule unmöglich", "42501", await fehler(() => als(LA, () => neu("buero", PB, { beginn: min(-600), ende: min(-500) }))));
ok("anon darf nichts", "42501", await fehler(async () => { await db.exec("set role anon"); try { await q("select * from public.arbeitszeiten"); } finally { await db.exec("reset role"); } }));
ok("niemand löscht direkt", "42501", await fehler(() => als(LA, () => q("delete from public.arbeitszeiten"))));
// Schalter
ok("Fahrlehrer schaltet nicht", "42501", await fehler(() => als(FL, () => q(`insert into public.arbeitszeit_einstellungen(fahrschule_id, aktiv) values ('${A}', true)`))));
ok("Leitung schaltet ein, alle lesen", true, await als(LA, () => q(`insert into public.arbeitszeit_einstellungen(fahrschule_id, aktiv) values ('${A}', true)`)).then(() => als(FL, () => q("select aktiv from public.arbeitszeit_einstellungen"))).then((r) => r[0].aktiv));
// Papierkorb
await als(FL, () => up(gestern.id, "geloescht_am = now()"));
ok("Papierkorb im Protokoll", "geloescht", (await q("select aktion from public.arbeitszeit_protokoll where zeit_id=$1 order by id desc limit 1", [gestern.id]))[0].aktion);
ok("im Papierkorb nicht änderbar", "22023", await fehler(() => als(FL, () => up(gestern.id, "beginn = $1", [min(-1700)]))));
await als(FL, () => up(gestern.id, "geloescht_am = null"));
ok("wiederhergestellt", "wiederhergestellt", (await q("select aktion from public.arbeitszeit_protokoll where zeit_id=$1 order by id desc limit 1", [gestern.id]))[0].aktion);
ok("Zeitplan-Funktion nicht für Clients", "42501", await fehler(() => als(LA, () => q("select public.arbeitszeit_papierkorb_leeren()"))));
await als(FL, () => up(gestern.id, "geloescht_am = now()"));
ok("Leitung sieht und holt Gelöschtes zurück", [1, null], [(await als(LA, () => q(`select * from public.arbeitszeiten where id = '${gestern.id}' and geloescht_am is not null`))).length, (await als(LA, () => up(gestern.id, "geloescht_am = null")))[0].geloescht_am]);
await als(FL, () => up(gestern.id, "geloescht_am = now()"));
ok("frisch Gelöschtes bleibt", 0, (await q("select public.arbeitszeit_papierkorb_leeren() n"))[0].n);
await db.exec(`alter table public.arbeitszeiten disable trigger user; update public.arbeitszeiten set geloescht_am = now() - interval '23 months' where id = '${gestern.id}'; alter table public.arbeitszeiten enable trigger user;`);
ok("nach 23 Monaten noch da", 0, (await q("select public.arbeitszeit_papierkorb_leeren() n"))[0].n);
await db.exec(`alter table public.arbeitszeiten disable trigger user; update public.arbeitszeiten set geloescht_am = now() - interval '25 months' where id = '${gestern.id}'; alter table public.arbeitszeiten enable trigger user;`);
ok("nach 2 Jahren weg", 1, (await q("select public.arbeitszeit_papierkorb_leeren() n"))[0].n);
ok("Protokoll bleibt", "endgueltig_geloescht", (await q("select aktion from public.arbeitszeit_protokoll where zeit_id=$1 order by id desc limit 1", [gestern.id]))[0].aktion);
// Sammel-Speichern: jede Zeile bekommt ihren eigenen Protokoll-Eintrag (nicht den der letzten Zeile)
const sammel = await als(BU, () => q(`insert into public.arbeitszeiten (fahrschule_id, person_art, person_id, datum, beginn, ende, grund)
  values ('${A}','buero','${P2}','2000-01-01','${min(-3000)}','${min(-2900)}','Zettel'), ('${A}','buero','${P2}','2000-01-01','${min(0)}',null,null) returning id, nachtraeglich`), P2);
const spur = async (zid) => (await q("select aktion, grund from public.arbeitszeit_protokoll where zeit_id=$1 order by id", [zid]));
ok("Sammel-Speichern: Nachtrag bleibt Nachtrag mit Grund", [{ aktion: "nachtrag", grund: "Zettel" }], await spur(sammel[0].id));
ok("Sammel-Speichern: frischer Stempel bleibt Stempel", [{ aktion: "stempel", grund: null }], await spur(sammel[1].id));
ok("Sammel-Speichern: Merker je Zeile", [true, false], sammel.map((x) => x.nachtraeglich));
await als(BU, () => up(sammel[0].id, "grund = 'Zettel nachgereicht'"), P2);
ok("nur Grund ändern steht im Protokoll", { aktion: "korrektur", grund: "Zettel nachgereicht" }, (await spur(sammel[0].id)).at(-1));
await als(BU, () => up(sammel[0].id, "ende = $1", [min(-2890)]), P2);
ok("alter Grund hängt nicht an der nächsten Änderung", { aktion: "korrektur", grund: null }, (await spur(sammel[0].id)).at(-1));
// Rückbau laut Notiz in der Migration
await db.exec(`drop table public.arbeitszeit_protokoll, public.arbeitszeiten, public.arbeitszeit_einstellungen;
  drop function public.az_leitung(uuid), public.az_eigen(uuid, text, uuid), public.az_darf_lesen(uuid, text, uuid), public.az_darf_schreiben(uuid, text, uuid), public.az_pruefen(), public.az_protokollieren(), public.arbeitszeit_papierkorb_leeren();`);
ok("Rückbau läuft", 0, (await q("select count(*)::int n from pg_tables where tablename like 'arbeitszeit%'"))[0].n);
console.log(bad ? `${bad} Abweichungen` : "Alles in Ordnung");
process.exit(bad ? 1 : 0);
