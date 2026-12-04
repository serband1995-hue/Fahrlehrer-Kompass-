// W44 Fuhrpark Phase 1: Migration 20261210_w44_02 in echtem Postgres (PGlite), mit Rückweg.
// Prüft: neue Spalten am Auto (bestehende unberührt, Getriebe abgeleitet); Fristen inkl. „erledigt → nächste“ und „wieder offen“;
// Verlauf, Mangel-Stand, Km-Stand, Ausfall; Papierkorb + Rückgängig + endgültig löschen; Rechte je Rolle (sehen/anlegen/ändern/
// löschen/fremdes Auto, Führerscheinkontrolle, Verursacher); Stempel vom Server; Spur im Änderungsprotokoll; Sicherung; Rückweg.
// Aufruf: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/fuhrpark-sql-test.mjs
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
const WURZEL = join(fileURLToPath(new URL(".", import.meta.url)), "..") + "/";
const sql = (n) => readFileSync(WURZEL + "supabase/" + n, "utf8");
const db = new PGlite();
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const u = (n) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const BU = u(1), PA = u(2), RA = u(3), LA = u(4), SA = u(5), FREMD = u(6), BO = u(7), WEG = u(8);
const Q2 = "bbbbbbbb-0000-4000-8000-000000000001", A1 = "bbbbbbbb-0000-4000-8000-000000000002", FZB = "bbbbbbbb-0000-4000-8000-000000000004";
let bad = 0, gut = 0;
const ok = (n, e, i) => { const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", n, "erwartet", a, "ist", b); } else { gut++; console.log("ok ", n); } };
const q = async (s, p) => (await db.query(s, p)).rows;
const n = async (s, p) => (await db.query(s, p)).affectedRows;
const als = async (uid, fn) => { await db.exec(`set test.uid = '${uid}'; set role authenticated;`); try { return await fn(); } finally { await db.exec(`reset role; set test.uid = ''`); } };
const fehler = async (fn) => { try { await fn(); return "kein Fehler"; } catch (x) { return /row-level security/.test(String(x.message)) ? "RLS" : String(x.message); } };
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to public;
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true, name text, email text, verwalten boolean default false);
  create table public.fahrschule_fahrzeuge (id uuid primary key default gen_random_uuid(), fahrschule_id uuid, name text, typ text, aktiv boolean default true, erstellt_am timestamptz default now(), klasse text, fahrlehrer_ids uuid[] not null default '{}');
  create table public.aenderungsprotokoll (id bigserial, fahrschule_id uuid, tabelle text, datensatz_id text, feld text, alt text, neu text, geaendert_von uuid, bearbeiter text, grund text);
  alter table public.fahrschule_fahrzeuge enable row level security;
  create function public.is_buero(uid uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = uid and rolle = 'buero') $$;
  create function public.is_fahrschule_admin(uid uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = uid and rolle = 'fahrschule_admin') $$;
  create function public.is_super_admin(uid uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = uid and rolle = 'super_admin') $$;
  create function public.my_fahrschule_id() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
  create function public.k6_meine_fahrschule() returns uuid language sql stable security definer set search_path to 'public' as $$
    select p.fahrschule_id from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true) and coalesce(p.rolle, '') not in ('entfernt', '') $$;
  -- im Test: das Verwalten-Recht steht am Konto (live: an der PIN-Person)
  create function public.buero_darf_verwalten(fs uuid) returns boolean language sql stable security definer as $$ select coalesce((select verwalten from public.profiles where id = auth.uid() and fahrschule_id = fs), false) $$;
  create function public.buero_bearbeiter() returns text language sql stable as $$ select nullif(current_setting('test.bearbeiter', true), '') $$;
  create function public.w24_tabellen_liste() returns table(reihe integer, tabelle text, bereich text, spalte text, art text) language sql immutable as $$ values (26, 'fahrschule_fahrzeuge', 'fs', 'fahrschule_id', 'voll') $$;
  -- Regeln der Auto-Zeile wie live
  create policy "lesen" on public.fahrschule_fahrzeuge for select to public using (fahrschule_id = my_fahrschule_id());
  create policy "buero" on public.fahrschule_fahrzeuge for all to public using (is_buero(auth.uid()) and fahrschule_id = my_fahrschule_id() and buero_darf_verwalten(fahrschule_id)) with check (is_buero(auth.uid()) and fahrschule_id = my_fahrschule_id() and buero_darf_verwalten(fahrschule_id));
  create policy "leitung" on public.fahrschule_fahrzeuge for all to public using (is_fahrschule_admin(auth.uid()) and fahrschule_id = my_fahrschule_id()) with check (is_fahrschule_admin(auth.uid()) and fahrschule_id = my_fahrschule_id());
  create policy "super" on public.fahrschule_fahrzeuge for all to public using (is_super_admin(auth.uid()));
  grant usage on schema public to authenticated, anon;
  grant select, insert, update, delete on public.fahrschule_fahrzeuge to authenticated;
  grant select on public.profiles to authenticated;
  insert into public.profiles (id, fahrschule_id, rolle, aktiv, name, email, verwalten) values
    ('${BU}','${A}','buero',true,'Büro Muster','b@x.de',true), ('${BO}','${A}','buero',true,'Büro Ohne','bo@x.de',false),
    ('${PA}','${A}','fahrlehrer',true,'Patrick Muster','p@x.de',false), ('${RA}','${A}','fahrlehrer',true,'Rami Beispiel','r@x.de',false),
    ('${LA}','${A}','fahrschule_admin',true,'Lea Leitung','l@x.de',false), ('${SA}','${B}','super_admin',true,'Super Admin','s@x.de',false),
    ('${WEG}','${A}','entfernt',false,'Weg Muster','w@x.de',false), ('${FREMD}','${B}','fahrlehrer',true,'Fremd Muster','f@x.de',false);
  insert into public.fahrschule_fahrzeuge (id, fahrschule_id, name, typ, aktiv, klasse, fahrlehrer_ids) values
    ('${Q2}','${A}','Q2 Schalter','Schalter',true,'B', array['${PA}','${WEG}']::uuid[]), ('${A1}','${A}','A1 Automatik','automatik',true,'B', array['${RA}']::uuid[]),
    ('${FZB}','${B}','Fremdes Auto','schalt',true,'B', array['${FREMD}']::uuid[]),
    ('bbbbbbbb-0000-4000-8000-000000000009','${A}','Lkw','lkw',true,'C','{}');
`);
const PRUEF = { spalten: 7, tabellen: 3, regeln: 10, ausloeser: 6, funktionen: 11, in_sicherung: 3, getriebe_offen: 0 };
let res = await db.exec(sql("migrations/20261210_w44_02_fuhrpark.sql"));
ok("Prüf-Abfrage", PRUEF, res[res.length - 1].rows[0]);
res = await db.exec(sql("migrations/20261210_w44_02_fuhrpark.sql"));
ok("zweimal einspielbar", PRUEF, res[res.length - 1].rows[0]);
ok("Auto-Zeile: bestehende Spalten unberührt, Getriebe abgeleitet, Stand „faehrt“", [["A1 Automatik", "automatik", "automatik", "faehrt"], ["Fremdes Auto", "schalt", "schalter", "faehrt"], ["Lkw", "lkw", null, "faehrt"], ["Q2 Schalter", "Schalter", "schalter", "faehrt"]],
  (await q("select name, typ, getriebe, status from public.fahrschule_fahrzeuge order by name")).map((r) => [r.name, r.typ, r.getriebe, r.status]));
ok("Stand nur aus der festen Liste", true, /fahrschule_fahrzeuge_status_ok/.test(await fehler(() => q(`update public.fahrschule_fahrzeuge set status = 'kaputt' where id = '${Q2}'`))));
ok("Sicherung: drei neue Tabellen in der Liste, Autos weiter drin", ["fahrschule_fahrzeuge", "fahrzeug_fristen", "fahrzeug_eintraege", "fahrzeug_eintrag_verursacher"], (await q("select tabelle from public.w24_tabellen_liste() where tabelle in ('fahrschule_fahrzeuge', 'fahrzeug_fristen', 'fahrzeug_eintraege', 'fahrzeug_eintrag_verursacher') order by reihe")).map((r) => r.tabelle));

/* ---------- Fristen ---------- */
const frist = (uid, fz, art, titel, faellig, extra = "") => als(uid, async () => (await q(`insert into public.fahrzeug_fristen (fahrzeug_id, fahrschule_id, art, titel, faellig_am${extra ? ", " + extra.split("=")[0] : ""}) values ('${fz}', '${B}', '${art}', '${titel}', '${faellig}'${extra ? ", " + extra.split("=")[1] : ""}) returning id, fahrschule_id, erstellt_von, erstellt_von_name, erinnern_tage`))[0]);
await db.exec("set test.bearbeiter = 'Kristina'");
const f1 = await frist(BU, Q2, "hu", "HU", "2026-12-20", "intervall_monate=24");
await db.exec("set test.bearbeiter = ''");
ok("Büro legt Frist an: Fahrschule, wer und Name kommen vom Server (PIN-Person)", { fahrschule_id: A, erstellt_von: BU, erstellt_von_name: "Kristina", erinnern_tage: [30, 7] }, (({ fahrschule_id, erstellt_von, erstellt_von_name, erinnern_tage }) => ({ fahrschule_id, erstellt_von, erstellt_von_name, erinnern_tage }))(f1));
const f2 = await frist(PA, Q2, "reifen", "Reifen wechseln", "2027-04-01");
ok("Fahrlehrer legt Frist am eigenen Auto an (Name des Kontos)", { erstellt_von: PA, erstellt_von_name: "Patrick Muster" }, { erstellt_von: f2.erstellt_von, erstellt_von_name: f2.erstellt_von_name });
ok("Fahrlehrer: fremdes Auto → abgewiesen", "RLS", await fehler(() => frist(PA, A1, "reifen", "x", "2027-04-01")));
ok("Fahrlehrer: Führerscheinkontrolle → abgewiesen", "RLS", await fehler(() => frist(PA, Q2, "fuehrerscheinkontrolle", "x", "2027-04-01")));
ok("Entfernter Zugang (steht noch am Auto) → abgewiesen", "RLS", await fehler(() => frist(WEG, Q2, "reifen", "x", "2027-04-01")));
ok("Andere Fahrschule → abgewiesen", "RLS", await fehler(() => frist(FREMD, Q2, "reifen", "x", "2027-04-01")));
ok("Auto gibt es nicht → klare Meldung", "Dieses Auto gibt es nicht.", await fehler(() => frist(BU, "bbbbbbbb-0000-4000-8000-0000000000ff", "hu", "x", "2027-04-01")));
ok("verantwortlich aus fremder Fahrschule → abgewiesen", "Diese Person gehört nicht zur Fahrschule.", await fehler(() => frist(BU, Q2, "hu", "x", "2027-04-01", `verantwortlich='${FREMD}'`)));
const f3 = await frist(LA, Q2, "fuehrerscheinkontrolle", "Führerscheinkontrolle", "2026-12-10", "intervall_monate=6");
const f4 = await frist(BO, A1, "uvv", "UVV", "2026-12-15", "intervall_monate=12");
ok("Büro ohne Verwalten-Recht legt Frist an (jedes Auto)", BO, f4.erstellt_von);
ok("Büro ohne Verwalten-Recht: Führerscheinkontrolle anlegen → abgewiesen", "RLS", await fehler(() => frist(BO, A1, "fuehrerscheinkontrolle", "x", "2027-04-01")));
const sieht = (uid) => als(uid, async () => (await q("select titel from public.fahrzeug_fristen where geloescht_am is null order by titel")).map((r) => r.titel));
ok("Fahrlehrer sieht Fristen des eigenen Autos, ohne Führerscheinkontrolle", ["HU", "Reifen wechseln"], await sieht(PA));
ok("anderer Fahrlehrer sieht nur sein Auto", ["UVV"], await sieht(RA));
ok("Büro (mit Recht) sieht alles", ["Führerscheinkontrolle", "HU", "Reifen wechseln", "UVV"], await sieht(BU));
ok("Büro ohne Verwalten-Recht sieht alles, auch die Führerscheinkontrolle", ["Führerscheinkontrolle", "HU", "Reifen wechseln", "UVV"], await sieht(BO));
ok("Leitung sieht alles", 4, (await sieht(LA)).length);
ok("Super-Admin (andere Fahrschule) sieht alles", 4, (await sieht(SA)).length);
ok("Andere Fahrschule sieht nichts", [], await sieht(FREMD));
ok("Entfernter Zugang sieht nichts", [], await sieht(WEG));
await db.exec("set role anon");
ok("anon: Tabelle gesperrt", "permission denied for table fahrzeug_fristen", await fehler(() => q("select * from public.fahrzeug_fristen")));
await db.exec("reset role");

// erledigt → nächste
ok("Fahrlehrer erledigt die Frist des Büros", 1, await als(PA, () => n(`update public.fahrzeug_fristen set erledigt_am = '2026-12-18' where id = '${f1.id}'`)));
let z = await q(`select titel, faellig_am::text, intervall_monate, erledigt_am::text, erledigt_von, erledigt_von_name, vorgaenger_id, erstellt_von, erstellt_von_name from public.fahrzeug_fristen where fahrzeug_id = '${Q2}' and art = 'hu' order by faellig_am`);
ok("erledigt: wer und Name vom Server", { erledigt_am: "2026-12-18", erledigt_von: PA, erledigt_von_name: "Patrick Muster" }, (({ erledigt_am, erledigt_von, erledigt_von_name }) => ({ erledigt_am, erledigt_von, erledigt_von_name }))(z[0]));
ok("erledigt mit Abstand: nächste Frist ab dem Erledigt-Datum, gleicher Abstand, verbunden", { titel: "HU", faellig_am: "2028-12-18", intervall_monate: 24, erledigt_am: null, vorgaenger_id: f1.id, erstellt_von: BU, erstellt_von_name: "von selbst (Folge-Frist)" },
  (({ titel, faellig_am, intervall_monate, erledigt_am, vorgaenger_id, erstellt_von, erstellt_von_name }) => ({ titel, faellig_am, intervall_monate, erledigt_am, vorgaenger_id, erstellt_von, erstellt_von_name }))(z[1]));
ok("genau zwei HU-Zeilen (keine Kette)", 2, z.length);
await als(PA, () => n(`update public.fahrzeug_fristen set notiz = null where id = '${f1.id}' and false`));
await als(BU, () => n(`update public.fahrzeug_fristen set erledigt_am = '2026-12-19' where id = '${f1.id}'`));
ok("Erledigt-Datum korrigiert: keine zweite Folge-Frist", 2, (await q(`select count(*)::int c from public.fahrzeug_fristen where fahrzeug_id = '${Q2}' and art = 'hu' and geloescht_am is null`))[0].c);
// wieder offen
await als(PA, () => n(`update public.fahrzeug_fristen set erledigt_am = null where id = '${f1.id}'`));
z = await q(`select erledigt_am, erledigt_von, (select count(*)::int from public.fahrzeug_fristen x where x.vorgaenger_id = '${f1.id}' and x.geloescht_am is null) folge from public.fahrzeug_fristen where id = '${f1.id}'`);
ok("wieder offen (auch der Fahrlehrer): erledigt leer, unberührte Folge-Frist zurückgenommen", { erledigt_am: null, erledigt_von: null, folge: 0 }, z[0]);
await als(BU, () => n(`update public.fahrzeug_fristen set erledigt_am = '2026-12-18' where id = '${f1.id}'`));
const folge = (await q(`select id from public.fahrzeug_fristen where vorgaenger_id = '${f1.id}' and geloescht_am is null`))[0].id;
await als(BU, () => n(`update public.fahrzeug_fristen set faellig_am = '2028-11-30' where id = '${folge}'`));
await als(BU, () => n(`update public.fahrzeug_fristen set erledigt_am = null where id = '${f1.id}'`));
ok("wieder offen: von Hand geänderte Folge-Frist bleibt stehen", 1, (await q(`select count(*)::int c from public.fahrzeug_fristen where id = '${folge}' and geloescht_am is null`))[0].c);
await als(BU, () => n(`update public.fahrzeug_fristen set geloescht_am = now() where id = '${folge}'`));
ok("einmalige Frist erledigt: keine Folge-Frist", 0, await als(PA, async () => { await n(`update public.fahrzeug_fristen set erledigt_am = '2027-04-02' where id = '${f2.id}'`); return (await q(`select count(*)::int c from public.fahrzeug_fristen where vorgaenger_id = '${f2.id}'`))[0].c; }));
await als(PA, () => n(`update public.fahrzeug_fristen set erledigt_am = null where id = '${f2.id}'`));
// ändern / löschen
ok("Fahrlehrer ändert fremde Frist → klare Meldung", true, /jemand anderes angelegt/.test(await fehler(() => als(PA, () => n(`update public.fahrzeug_fristen set faellig_am = '2027-01-01' where id = '${f1.id}'`)))));
ok("Fahrlehrer löscht fremde Frist → klare Meldung", true, /jemand anderes angelegt/.test(await fehler(() => als(PA, () => n(`update public.fahrzeug_fristen set geloescht_am = now() where id = '${f1.id}'`)))));
ok("Fahrlehrer ändert eigene Frist", 1, await als(PA, () => n(`update public.fahrzeug_fristen set faellig_am = '2027-04-15', erinnern_tage = '{14,3,14,999}' where id = '${f2.id}'`)));
ok("Erinnerungs-Tage: doppelte und unsinnige raus, absteigend", [14, 3], (await q(`select erinnern_tage from public.fahrzeug_fristen where id = '${f2.id}'`))[0].erinnern_tage);
ok("Fahrlehrer: Frist am fremden Auto ändern → 0 Zeilen", 0, await als(PA, () => n(`update public.fahrzeug_fristen set erledigt_am = '2026-12-01' where id = '${f4.id}'`)));
ok("Fahrlehrer: Führerscheinkontrolle erledigen → 0 Zeilen", 0, await als(PA, () => n(`update public.fahrzeug_fristen set erledigt_am = '2026-12-01' where id = '${f3.id}'`)));
ok("Büro ohne Recht ändert fremde Frist → klare Meldung", true, /jemand anderes angelegt/.test(await fehler(() => als(BO, () => n(`update public.fahrzeug_fristen set titel = 'x' where id = '${f1.id}'`)))));
ok("Auto und Fahrschule einer Frist lassen sich nicht umhängen", { fahrzeug_id: Q2, fahrschule_id: A }, await als(BU, async () => { await n(`update public.fahrzeug_fristen set fahrzeug_id = '${A1}', fahrschule_id = '${B}', erstellt_von = '${RA}' where id = '${f1.id}'`); return (await q(`select fahrzeug_id, fahrschule_id from public.fahrzeug_fristen where id = '${f1.id}'`))[0]; }));
// Papierkorb + Rückgängig + endgültig
ok("Fahrlehrer löscht eigene Frist (Papierkorb): wer und wann vom Server", { weg: true, geloescht_von: PA }, await als(PA, async () => { await n(`update public.fahrzeug_fristen set geloescht_am = '2001-01-01' where id = '${f2.id}'`); const r = (await q(`select geloescht_am > now() - interval '1 minute' as weg, geloescht_von from public.fahrzeug_fristen where id = '${f2.id}'`))[0]; return r; }));
ok("Rückgängig: wieder da", { geloescht_am: null, geloescht_von: null }, await als(PA, async () => { await n(`update public.fahrzeug_fristen set geloescht_am = null where id = '${f2.id}'`); return (await q(`select geloescht_am, geloescht_von from public.fahrzeug_fristen where id = '${f2.id}'`))[0]; }));
ok("endgültig löschen ohne Papierkorb → 0 Zeilen", 0, await als(BU, () => n(`delete from public.fahrzeug_fristen where id = '${f2.id}'`)));
await als(PA, () => n(`update public.fahrzeug_fristen set geloescht_am = now() where id = '${f2.id}'`));
ok("endgültig löschen: Fahrlehrer → 0 Zeilen", 0, await als(PA, () => n(`delete from public.fahrzeug_fristen where id = '${f2.id}'`)));
ok("endgültig löschen: Büro ohne Recht → 0 Zeilen", 0, await als(BO, () => n(`delete from public.fahrzeug_fristen where id = '${f2.id}'`)));
ok("endgültig löschen: Büro mit Recht aus dem Papierkorb → 1 Zeile", 1, await als(BU, () => n(`delete from public.fahrzeug_fristen where id = '${f2.id}'`)));
ok("Führerscheinkontrolle erledigt (Leitung): „geprüft am … von …“ und nächste in 6 Monaten", { erledigt_am: "2026-12-09", erledigt_von_name: "Lea Leitung", naechste: "2027-06-09" }, await als(LA, async () => { await n(`update public.fahrzeug_fristen set erledigt_am = '2026-12-09' where id = '${f3.id}'`); const r = (await q(`select erledigt_am::text, erledigt_von_name, (select faellig_am::text from public.fahrzeug_fristen x where x.vorgaenger_id = '${f3.id}') naechste from public.fahrzeug_fristen where id = '${f3.id}'`))[0]; return r; }));
ok("Fahrlehrer sieht auch die Folge der Führerscheinkontrolle nicht", false, (await sieht(PA)).includes("Führerscheinkontrolle"));

/* ---------- Einträge (Verlauf, Mängel, Km, Ausfall) ---------- */
const eintrag = (uid, fz, art, text, extra = {}) => als(uid, async () => (await q(`insert into public.fahrzeug_eintraege (fahrzeug_id, fahrschule_id, art, text, km, kosten, datum, verfasser, verfasser_name) values ($1, '${B}', $2, $3, $4, $5, $6, '${FREMD}', 'Gefälscht') returning *`, [fz, art, text, extra.km ?? null, extra.kosten ?? null, extra.datum ?? "2026-12-01"]))[0]);
const e1 = await eintrag(PA, Q2, "mangel", "  Wischerblatt hinten schmiert ");
ok("Fahrlehrer meldet Mangel: Stand „offen“, Verfasser und Fahrschule vom Server, Text gesäubert", { fahrschule_id: A, verfasser: PA, verfasser_name: "Patrick Muster", mangel_status: "offen", text: "Wischerblatt hinten schmiert" }, (({ fahrschule_id, verfasser, verfasser_name, mangel_status, text }) => ({ fahrschule_id, verfasser, verfasser_name, mangel_status, text }))(e1));
const e2 = await eintrag(BU, Q2, "reparatur", "Bremsen vorn neu", { kosten: 412.5, km: 48000, datum: "2026-11-20" });
ok("Büro: Reparatur mit Kosten und Km; kein Mangel-Stand", { kosten: "412.50", km: 48000, mangel_status: null }, { kosten: e2.kosten, km: e2.km, mangel_status: e2.mangel_status });
ok("Km-Stand am Auto fortgeschrieben", { km_stand: 48000, km_stand_am: "2026-11-20" }, (await q(`select km_stand, km_stand_am::text from public.fahrschule_fahrzeuge where id = '${Q2}'`))[0]);
await eintrag(PA, Q2, "km", null, { km: 48210, datum: "2026-12-01" });
ok("Fahrlehrer trägt Km ein (ohne Text): Auto zeigt den neuen Stand", { km_stand: 48210, km_stand_am: "2026-12-01" }, (await q(`select km_stand, km_stand_am::text from public.fahrschule_fahrzeuge where id = '${Q2}'`))[0]);
await eintrag(BU, Q2, "wartung", "Nachtrag Ölwechsel", { km: 40000, datum: "2026-06-01" });
ok("älterer Nachtrag überschreibt den Km-Stand nicht", 48210, (await q(`select km_stand from public.fahrschule_fahrzeuge where id = '${Q2}'`))[0].km_stand);
ok("Km-Eintrag ohne Zahl → abgewiesen", true, /fahrzeug_eintraege_inhalt/.test(await fehler(() => eintrag(PA, Q2, "km", "viel gefahren"))));
ok("Eintrag ohne Text → abgewiesen", true, /fahrzeug_eintraege_inhalt/.test(await fehler(() => eintrag(PA, Q2, "notiz", "   "))));
ok("Fahrlehrer: Eintrag am fremden Auto → abgewiesen", "RLS", await fehler(() => eintrag(PA, A1, "notiz", "x")));
ok("Andere Fahrschule → abgewiesen", "RLS", await fehler(() => eintrag(FREMD, Q2, "notiz", "x")));
const e3 = await eintrag(RA, A1, "ausfall", "Springt nicht an");
ok("Ausfall gemeldet: Auto steht auf „ausgefallen“", "ausgefallen", (await q(`select status from public.fahrschule_fahrzeuge where id = '${A1}'`))[0].status);
ok("Fahrlehrer kann den Stand des Autos nicht selbst setzen (0 Zeilen)", 0, await als(RA, () => n(`update public.fahrschule_fahrzeuge set status = 'faehrt' where id = '${A1}'`)));
ok("Büro setzt das Auto zurück auf „faehrt“", 1, await als(BU, () => n(`update public.fahrschule_fahrzeuge set status = 'faehrt' where id = '${A1}'`)));
const liest = (uid) => als(uid, async () => (await q("select text from public.fahrzeug_eintraege where geloescht_am is null and text is not null order by text")).map((r) => r.text));
ok("Fahrlehrer liest den Verlauf des eigenen Autos", ["Bremsen vorn neu", "Nachtrag Ölwechsel", "Wischerblatt hinten schmiert"], await liest(PA));
ok("anderer Fahrlehrer liest nur sein Auto", ["Springt nicht an"], await liest(RA));
ok("Büro ohne Recht liest alles", 4, (await liest(BO)).length);
ok("Andere Fahrschule liest nichts", [], await liest(FREMD));
// Mangel-Stand
ok("Büro ohne Recht setzt fremden Mangel auf „in Arbeit“", "in_arbeit", await als(BO, async () => { await n(`update public.fahrzeug_eintraege set mangel_status = 'in_arbeit' where id = '${e1.id}'`); return (await q(`select mangel_status from public.fahrzeug_eintraege where id = '${e1.id}'`))[0].mangel_status; }));
ok("Fahrlehrer am fremden Auto: Mangel-Stand → 0 Zeilen", 0, await als(RA, () => n(`update public.fahrzeug_eintraege set mangel_status = 'erledigt' where id = '${e1.id}'`)));
ok("Mangel-Stand nur aus der festen Liste", true, /mangel_status/.test(await fehler(() => als(BU, () => n(`update public.fahrzeug_eintraege set mangel_status = 'egal' where id = '${e1.id}'`)))));
ok("Büro ohne Recht ändert fremden Text → klare Meldung", true, /jemand anderes geschrieben/.test(await fehler(() => als(BO, () => n(`update public.fahrzeug_eintraege set text = 'x' where id = '${e1.id}'`)))));
ok("Fahrlehrer löscht fremden Eintrag → klare Meldung", true, /jemand anderes geschrieben/.test(await fehler(() => als(PA, () => n(`update public.fahrzeug_eintraege set geloescht_am = now() where id = '${e2.id}'`)))));
ok("Fahrlehrer setzt eigenen Mangel auf „erledigt“", 1, await als(PA, () => n(`update public.fahrzeug_eintraege set mangel_status = 'erledigt' where id = '${e1.id}'`)));
ok("Fahrlehrer löscht eigenen Eintrag und holt ihn zurück", [true, false], await als(PA, async () => { await n(`update public.fahrzeug_eintraege set geloescht_am = now() where id = '${e1.id}'`); const a = (await q(`select geloescht_am is not null w from public.fahrzeug_eintraege where id = '${e1.id}'`))[0].w; await n(`update public.fahrzeug_eintraege set geloescht_am = null where id = '${e1.id}'`); return [a, (await q(`select geloescht_am is not null w from public.fahrzeug_eintraege where id = '${e1.id}'`))[0].w]; }));
ok("Leitung ändert und löscht fremden Eintrag", 1, await als(LA, () => n(`update public.fahrzeug_eintraege set text = 'Bremsen vorn und hinten neu' where id = '${e2.id}'`)));
ok("endgültig löschen nur aus dem Papierkorb und nur mit Recht", [0, 0, 1], await (async () => { const a = await als(BU, () => n(`delete from public.fahrzeug_eintraege where id = '${e3.id}'`)); await als(RA, () => n(`update public.fahrzeug_eintraege set geloescht_am = now() where id = '${e3.id}'`)); const b = await als(RA, () => n(`delete from public.fahrzeug_eintraege where id = '${e3.id}'`)); const c = await als(LA, () => n(`delete from public.fahrzeug_eintraege where id = '${e3.id}'`)); return [a, b, c]; })());

/* ---------- Verursacher ---------- */
const e4 = await eintrag(PA, Q2, "schaden", "Kratzer Stoßstange hinten");
ok("Büro trägt den Verursacher ein (Fahrschule und Bearbeiter vom Server)", { fahrschule_id: A, bearbeiter: "Büro Muster" }, await als(BU, async () => (await q(`insert into public.fahrzeug_eintrag_verursacher (eintrag_id, fahrschule_id, verursacher) values ('${e4.id}', '${B}', ' Fahrschüler in der Stunde ') returning fahrschule_id, bearbeiter`))[0]));
const vliest = (uid) => als(uid, async () => (await q("select verursacher from public.fahrzeug_eintrag_verursacher")).map((r) => r.verursacher));
ok("Fahrlehrer (auch der Verfasser) sieht den Verursacher nie", [], await vliest(PA));
ok("Büro ohne Recht liest den Verursacher", ["Fahrschüler in der Stunde"], await vliest(BO));
ok("Leitung liest den Verursacher", 1, (await vliest(LA)).length);
ok("Andere Fahrschule liest nichts", [], await vliest(FREMD));
ok("Fahrlehrer schreibt Verursacher → abgewiesen", "RLS", await fehler(() => als(PA, () => q(`insert into public.fahrzeug_eintrag_verursacher (eintrag_id, fahrschule_id, verursacher) values ('${e1.id}', '${A}', 'x')`))));
ok("Büro ohne Recht schreibt Verursacher → abgewiesen", "RLS", await fehler(() => als(BO, () => q(`insert into public.fahrzeug_eintrag_verursacher (eintrag_id, fahrschule_id, verursacher) values ('${e1.id}', '${A}', 'x')`))));

/* ---------- Spur ---------- */
const spur = async (tab, feld) => (await q(`select count(*)::int c from public.aenderungsprotokoll where tabelle = $1 and feld = $2 and fahrschule_id = '${A}'`, [tab, feld]))[0].c;
ok("Spur: Fristen angelegt (ohne die Folge-Fristen)", 4, await spur("fahrzeug_fristen", "angelegt"));
ok("Spur: erledigt und wieder offen", true, (await spur("fahrzeug_fristen", "erledigt")) >= 6);
ok("Spur: Frist gelöscht/zurückgeholt", true, (await spur("fahrzeug_fristen", "geloescht")) >= 3);
ok("Spur: Fälligkeit geändert", true, (await spur("fahrzeug_fristen", "faellig_am")) >= 2);
ok("Spur: Einträge angelegt", 6, await spur("fahrzeug_eintraege", "angelegt"));
ok("Spur: Mangel-Stand", 2, await spur("fahrzeug_eintraege", "mangel_status"));
ok("Spur: Stand des Autos (Ausfall und zurück)", 2, await spur("fahrschule_fahrzeuge", "status"));
ok("Spur nennt die PIN-Person", "Kristina", (await q(`select bearbeiter from public.aenderungsprotokoll where tabelle = 'fahrzeug_fristen' and datensatz_id = '${f1.id}' and feld = 'angelegt'`))[0].bearbeiter);

/* ---------- Funde des Daten-Prüfers (04.12.2026), am Auto A1 ---------- */
{
  const km = async () => (await q(`select km_stand, km_stand_am::text d from public.fahrschule_fahrzeuge where id = '${A1}'`))[0];
  const vor = await km();
  const tipp = await eintrag(BU, A1, "km", null, { km: 4800, datum: "2027-06-01" });
  ok("Km-Tippfehler mit neuerem Datum setzt den Stand", { km_stand: 4800, d: "2027-06-01" }, await km());
  await als(BU, () => n(`update public.fahrzeug_eintraege set geloescht_am = now() where id = '${tipp.id}'`));
  ok("Km-Eintrag gelöscht → Stand springt auf den letzten gültigen Eintrag zurück", vor, await km());
  await als(BU, () => n(`update public.fahrzeug_eintraege set geloescht_am = null where id = '${tipp.id}'`));
  ok("Km-Eintrag zurückgeholt → Stand gilt wieder", 4800, (await km()).km_stand);
  await als(BU, () => n(`update public.fahrzeug_eintraege set km = 48000 where id = '${tipp.id}'`));
  ok("Km-Eintrag berichtigt → Stand folgt", 48000, (await km()).km_stand);
  await als(BU, () => n(`update public.fahrzeug_eintraege set geloescht_am = now() where id = '${tipp.id}'`));

  // „Wieder im Einsatz“: wer am Auto mitarbeitet, meldet es nach einem Ausfall zurück – sonst niemand, und nur von „ausgefallen“
  const stand = async () => (await q(`select status from public.fahrschule_fahrzeuge where id = '${A1}'`))[0].status;
  const einsatz = (uid) => als(uid, async () => (await q(`select public.fuhrpark_wieder_im_einsatz('${A1}') as r`))[0].r);
  await eintrag(RA, A1, "ausfall", "Springt nicht an");
  ok("Fahrlehrer meldet Ausfall → Auto „ausgefallen“", "ausgefallen", await stand());
  ok("Fahrlehrer eines anderen Autos darf nicht zurückmelden", "Dafür fehlt die Berechtigung.", await fehler(() => einsatz(PA)));
  ok("Andere Fahrschule darf nicht zurückmelden", "Dafür fehlt die Berechtigung.", await fehler(() => einsatz(FREMD)));
  ok("Fahrlehrer des Autos meldet zurück → „faehrt“", [true, "faehrt"], [await einsatz(RA), await stand()]);
  ok("… noch einmal: nichts zu tun", false, await einsatz(RA));
  await q(`update public.fahrschule_fahrzeuge set status = 'werkstatt' where id = '${A1}'`);
  ok("„Werkstatt“ bleibt (der Weg gilt nur für „ausgefallen“)", [false, "werkstatt"], [await einsatz(BO), await stand()]);
  await q(`update public.fahrschule_fahrzeuge set status = 'ausgefallen' where id = '${A1}'`);
  ok("Büro ohne Verwalten-Recht meldet zurück", [true, "faehrt"], [await einsatz(BO), await stand()]);
  ok("… mit Spur im Änderungsprotokoll", true, (await q(`select count(*)::int c from public.aenderungsprotokoll where tabelle = 'fahrschule_fahrzeuge' and feld = 'status' and neu = 'faehrt' and datensatz_id = '${A1}'`))[0].c >= 2);
  ok("anon darf die Funktion nicht aufrufen", false, (await q(`select has_function_privilege('anon', 'public.fuhrpark_wieder_im_einsatz(uuid)', 'execute') as r`))[0].r);

  // Folge-Frist im Papierkorb + Original wieder offen + erneut erledigt → keine zweite Folge
  const fx = await frist(BU, A1, "inspektion", "Inspektion Probe", "2027-01-10", "intervall_monate=12");
  await als(BU, () => n(`update public.fahrzeug_fristen set erledigt_am = '2027-01-10' where id = '${fx.id}'`));
  await als(BU, () => n(`update public.fahrzeug_fristen set geloescht_am = now() where vorgaenger_id = '${fx.id}'`));
  await als(BU, () => n(`update public.fahrzeug_fristen set erledigt_am = null where id = '${fx.id}'`));
  await als(BU, () => n(`update public.fahrzeug_fristen set erledigt_am = '2027-01-11' where id = '${fx.id}'`));
  await als(BU, () => n(`update public.fahrzeug_fristen set geloescht_am = null where vorgaenger_id = '${fx.id}'`));
  ok("Folge-Frist im Papierkorb, Original erneut erledigt, Folge zurückgeholt → genau eine offene Folge", 1, (await q(`select count(*)::int c from public.fahrzeug_fristen where vorgaenger_id = '${fx.id}' and geloescht_am is null and erledigt_am is null`))[0].c);

  // Folge-Frist erbt den Anleger (Fable-Richter): Der Fahrlehrer kann die nächste Frist seiner eigenen Frist ändern und löschen
  const eigen = await frist(RA, A1, "inspektion", "Inspektion eigen", "2027-07-01", "intervall_monate=12");
  await als(RA, () => n(`update public.fahrzeug_fristen set erledigt_am = '2027-07-01' where id = '${eigen.id}'`));
  const folge = (await q(`select id, erstellt_von, erstellt_von_name from public.fahrzeug_fristen where vorgaenger_id = '${eigen.id}'`))[0];
  ok("Folge-Frist einer Fahrlehrer-Frist gehört dem Fahrlehrer", { erstellt_von: RA, erstellt_von_name: "von selbst (Folge-Frist)" }, { erstellt_von: folge.erstellt_von, erstellt_von_name: folge.erstellt_von_name });
  ok("… er kann den Abstand der Folge-Frist ändern", "kein Fehler", await fehler(() => als(RA, () => n(`update public.fahrzeug_fristen set intervall_monate = 6, faellig_am = '2028-01-01' where id = '${folge.id}'`))));
  await als(RA, () => n(`update public.fahrzeug_fristen set erledigt_am = null where id = '${eigen.id}'`));
  ok("… eine geänderte Folge-Frist bleibt beim „Wieder offen“ stehen (nur unberührte verschwinden)", 1, (await q(`select count(*)::int c from public.fahrzeug_fristen where vorgaenger_id = '${eigen.id}'`))[0].c);

  // vorgaenger_id lässt sich beim Anlegen nicht fälschen (sonst bliebe die Folge-Frist des Büros aus)
  const fy = await frist(BU, A1, "reifen", "Reifen Probe", "2027-02-01", "intervall_monate=6");
  const falsch = await frist(RA, A1, "eigene", "Gefälscht", "2027-03-01", `vorgaenger_id='${fy.id}'`);
  ok("Fahrlehrer legt Frist mit fremder vorgaenger_id an → Verbindung wird geleert", null, (await q(`select vorgaenger_id from public.fahrzeug_fristen where id = '${falsch.id}'`))[0].vorgaenger_id);
  await als(BU, () => n(`update public.fahrzeug_fristen set erledigt_am = '2027-02-01' where id = '${fy.id}'`));
  ok("… die Folge-Frist des Büros entsteht trotzdem", 1, (await q(`select count(*)::int c from public.fahrzeug_fristen where vorgaenger_id = '${fy.id}'`))[0].c);

  // Zuständige Person verlässt die Fahrschule: Frist bleibt erledigbar, Folge-Frist entsteht
  const fz = await frist(BU, A1, "uvv", "UVV Probe", "2027-05-01", "intervall_monate=12");
  await q(`update public.fahrzeug_fristen set verantwortlich = '${RA}' where id = '${fz.id}'`);
  await q(`update public.profiles set fahrschule_id = '${B}' where id = '${RA}'`);
  ok("Zuständige Person ist nicht mehr in der Fahrschule: „Erledigt“ geht trotzdem", "kein Fehler", await fehler(() => als(BU, () => n(`update public.fahrzeug_fristen set erledigt_am = '2027-05-01' where id = '${fz.id}'`))));
  ok("… und die Folge-Frist entsteht", 1, (await q(`select count(*)::int c from public.fahrzeug_fristen where vorgaenger_id = '${fz.id}'`))[0].c);
  ok("… neu als zuständig setzen geht weiter nicht", "Diese Person gehört nicht zur Fahrschule.", await fehler(() => als(BU, () => n(`update public.fahrzeug_fristen set verantwortlich = '${RA}', notiz = 'x' where id = '${fy.id}'`))));
  await q(`update public.profiles set fahrschule_id = '${A}' where id = '${RA}'`);
}

/* ---------- Auto mit Verlauf lässt sich nicht hart löschen; „verkauft“ behält alles ---------- */
ok("Auto mit Verlauf endgültig löschen → abgewiesen (Verlauf bleibt)", true, /violates foreign key|foreign key constraint/.test(await fehler(() => q(`delete from public.fahrschule_fahrzeuge where id = '${Q2}'`))));
await als(BU, () => n(`update public.fahrschule_fahrzeuge set status = 'verkauft', aktiv = false where id = '${Q2}'`));
ok("Auto „verkauft“: Verlauf und Fristen bleiben lesbar", [true, true], await als(BU, async () => [(await q(`select count(*)::int c from public.fahrzeug_eintraege where fahrzeug_id = '${Q2}'`))[0].c > 0, (await q(`select count(*)::int c from public.fahrzeug_fristen where fahrzeug_id = '${Q2}'`))[0].c > 0]));

/* ---------- Rückweg ---------- */
res = await db.exec(sql("rueckweg/20261210_w44_02_rueckweg.sql"));
ok("Rückweg Prüf-Abfrage", { spalten: 0, tabellen: 0, funktionen: 0, in_sicherung: 0 }, res[res.length - 1].rows[0]);
ok("Rückweg: Auto-Zeile wie vorher", ["id", "fahrschule_id", "name", "typ", "aktiv", "erstellt_am", "klasse", "fahrlehrer_ids"], Object.keys((await q("select * from public.fahrschule_fahrzeuge limit 1"))[0]));
ok("Rückweg: Sicherungsliste nennt die Autos weiter", 1, (await q("select count(*)::int c from public.w24_tabellen_liste() where tabelle = 'fahrschule_fahrzeuge'"))[0].c);
res = await db.exec(sql("rueckweg/20261210_w44_02_rueckweg.sql"));
ok("Rückweg zweimal", { spalten: 0, tabellen: 0, funktionen: 0, in_sicherung: 0 }, res[res.length - 1].rows[0]);
res = await db.exec(sql("migrations/20261210_w44_02_fuhrpark.sql"));
ok("nach dem Rückweg wieder einspielbar", PRUEF, res[res.length - 1].rows[0]);

console.log(bad ? `\n${bad} ABWEICHUNG(EN), ${gut} ok` : `\nAlles grün (${gut}).`);
process.exit(bad ? 1 : 0);
