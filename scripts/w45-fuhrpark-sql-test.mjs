// W45 Reparaturen am Fuhrpark: Migration 20261211_w45_02 in echtem Postgres (PGlite), auf W44 (Phase 0 + 1), mit Rückweg.
// Prüft: 7a alter App-Stand löscht/überschreibt die Verbindung Termin → Auto nicht (Echo des Textes, mit/ohne leeres fahrzeug_id);
// 7c „wieder offen“ erzeugt keine zwei offenen Fristen gleicher Art; 8 Folge-Frist früh/spät/HU; 7d Km-Stand plausibel je Rolle.
// Aufruf: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/w45-fuhrpark-sql-test.mjs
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
const BU = u(1), PA = u(2), RA = u(3), LA = u(4), BO = u(7);
const Q2 = "bbbbbbbb-0000-4000-8000-000000000001", A1 = "bbbbbbbb-0000-4000-8000-000000000002", DOP1 = "bbbbbbbb-0000-4000-8000-000000000005", DOP2 = "bbbbbbbb-0000-4000-8000-000000000006";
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
  create table public.kalender_termine (id text primary key, fahrschule_id uuid, fahrlehrer_id uuid, schueler_id text, datum date, von text, bis text, art text,
    fahrzeug text, status text, geloescht boolean default false, payload jsonb, admin_entfernt_am timestamptz, aktualisiert_am timestamptz);
  create table public.aenderungsprotokoll (id bigserial, fahrschule_id uuid, tabelle text, datensatz_id text, feld text, alt text, neu text, geaendert_von uuid, bearbeiter text, grund text);
  alter table public.fahrschule_fahrzeuge enable row level security;
  alter table public.kalender_termine enable row level security;
  create function public.is_buero(uid uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = uid and rolle = 'buero') $$;
  create function public.is_fahrschule_admin(uid uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = uid and rolle = 'fahrschule_admin') $$;
  create function public.is_super_admin(uid uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = uid and rolle = 'super_admin') $$;
  create function public.my_fahrschule_id() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
  create function public.k6_meine_fahrschule() returns uuid language sql stable security definer set search_path to 'public' as $$
    select p.fahrschule_id from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true) and coalesce(p.rolle, '') not in ('entfernt', '') $$;
  create function public.buero_darf_verwalten(fs uuid) returns boolean language sql stable security definer as $$ select coalesce((select verwalten from public.profiles where id = auth.uid() and fahrschule_id = fs), false) $$;
  create function public.buero_bearbeiter() returns text language sql stable as $$ select null::text $$;
  create function public.w24_tabellen_liste() returns table(reihe integer, tabelle text, bereich text, spalte text, art text) language sql immutable as $$ values (26, 'fahrschule_fahrzeuge', 'fs', 'fahrschule_id', 'voll') $$;
  create function public.termin_art_nur_buero(p_art text) returns boolean language sql immutable as $$ select coalesce(p_art = any (array['vortest', 'simulator', 'beratung', 'mpu']), false) $$;
  create policy "lesen" on public.fahrschule_fahrzeuge for select to public using (fahrschule_id = my_fahrschule_id());
  create policy "Fahrlehrer eigene Termine" on public.kalender_termine for all to public using (fahrlehrer_id = auth.uid()) with check (fahrlehrer_id = auth.uid());
  create policy "Buero Termine der Fahrschule" on public.kalender_termine for all to public using (is_buero(auth.uid()) and fahrschule_id = my_fahrschule_id()) with check (is_buero(auth.uid()) and fahrschule_id = my_fahrschule_id());
  grant usage on schema public to authenticated, anon;
  grant select, insert, update, delete on public.kalender_termine to authenticated;
  grant select on public.fahrschule_fahrzeuge, public.profiles to authenticated;
  insert into public.profiles (id, fahrschule_id, rolle, aktiv, name, email, verwalten) values
    ('${BU}','${A}','buero',true,'Büro Muster','b@x.de',true), ('${BO}','${A}','buero',true,'Büro Ohne','bo@x.de',false),
    ('${PA}','${A}','fahrlehrer',true,'Patrick Muster','p@x.de',false), ('${RA}','${A}','fahrlehrer',true,'Rami Beispiel','r@x.de',false),
    ('${LA}','${A}','fahrschule_admin',true,'Lea Leitung','l@x.de',false);
  insert into public.fahrschule_fahrzeuge (id, fahrschule_id, name, typ, aktiv, fahrlehrer_ids) values
    ('${Q2}','${A}','Q2 Schalter','schalt',true, array['${PA}']::uuid[]), ('${A1}','${A}','A1 Automatik','automatik',true, array['${RA}']::uuid[]),
    ('${DOP1}','${A}','Golf','schalt',true, '{}'), ('${DOP2}','${A}','golf','automatik',true, '{}');
`);
await db.exec(sql("migrations/20261209_w44_01_termin_fahrzeug_id.sql"));
await db.exec(sql("migrations/20261210_w44_02_fuhrpark.sql"));
const PRUEF = { w45_7a: 1, w45_7c: 1, w45_8: 1, w45_7d: 1 };
let res = await db.exec(sql("migrations/20261211_w45_02_fuhrpark.sql"));
ok("Prüf-Abfrage", PRUEF, res[res.length - 1].rows[0]);
res = await db.exec(sql("migrations/20261211_w45_02_fuhrpark.sql"));
ok("zweimal einspielbar", PRUEF, res[res.length - 1].rows[0]);

/* ---------- 7a: Termin → Auto ---------- */
const t = async (id) => (await q(`select fahrzeug, fahrzeug_id from public.kalender_termine where id = $1`, [id]))[0];
// Upsert wie eine App: mit fahrzeug_id (auch null) oder ohne die Spalte
const app = (id, fz, mitId, idWert = null, von = "10:15") => als(PA, () => q(mitId
  ? `insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug, fahrzeug_id) values ($1,'${A}','${PA}','2026-12-20',$3,'11:45',$2,$4)
     on conflict (id) do update set von = excluded.von, fahrzeug = excluded.fahrzeug, fahrzeug_id = excluded.fahrzeug_id`
  : `insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug) values ($1,'${A}','${PA}','2026-12-20',$3,'11:45',$2)
     on conflict (id) do update set von = excluded.von, fahrzeug = excluded.fahrzeug`, mitId ? [id, fz, von, idWert] : [id, fz, von]));
await als(BU, () => q(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug, fahrzeug_id) values ('r1','${A}','${PA}','2026-12-20','10:00','11:30','Golf','${DOP2}')`));
ok("Büro wählt eines von zwei gleichnamigen Autos", { fahrzeug: "Golf", fahrzeug_id: DOP2 }, await t("r1"));
await app("r1", "Golf", true, null);
ok("alter App-Stand schickt fahrzeug_id = null, Text gleich → Verbindung bleibt (vorher: gelöst)", { fahrzeug: "Golf", fahrzeug_id: DOP2 }, await t("r1"));
await app("r1", "  GOLF ", true, null);
ok("… Text nur anders geschrieben (Groß/Klein, Leerzeichen) → Verbindung bleibt", { fahrzeug: "  GOLF ", fahrzeug_id: DOP2 }, await t("r1"));
await app("r1", "golf", false);
ok("… ohne die Spalte, Text nur anders geschrieben → Verbindung bleibt (vorher: gelöst, Name doppelt)", { fahrzeug: "golf", fahrzeug_id: DOP2 }, await t("r1"));
await als(BU, () => q(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug, fahrzeug_id) values ('r2','${A}','${PA}','2026-12-20','12:00','13:30','Mein Q2','${Q2}')`));
await app("r2", "q2 schalter", true, null);
ok("fahrzeug_id = null, Text passt zum verbundenen Auto → Verbindung bleibt", { fahrzeug: "q2 schalter", fahrzeug_id: Q2 }, await t("r2"));
await app("r2", "A1 Automatik", true, null);
ok("fahrzeug_id = null, Text nennt ein anderes Auto → das andere Auto (wie bisher)", { fahrzeug: "A1 Automatik", fahrzeug_id: A1 }, await t("r2"));
await app("r2", "Mein Privatwagen", false);
ok("anderer, unbekannter Text → Verbindung leer (wie bisher)", { fahrzeug: "Mein Privatwagen", fahrzeug_id: null }, await t("r2"));
await als(BU, () => q(`update public.kalender_termine set fahrzeug = 'Q2 Schalter', fahrzeug_id = '${Q2}' where id = 'r2'`));
await app("r2", null, true, null);
ok("App nimmt das Auto heraus (Text leer) → beides leer", { fahrzeug: null, fahrzeug_id: null }, await t("r2"));
await als(BU, () => q(`update public.kalender_termine set fahrzeug = 'Q2 Schalter', fahrzeug_id = '${Q2}' where id = 'r2'`));
await als(BU, () => q(`update public.kalender_termine set fahrzeug = null, fahrzeug_id = null where id = 'r2'`));
ok("Büro „kein Auto“ (Text und id leer) → beides leer", { fahrzeug: null, fahrzeug_id: null }, await t("r2"));
await als(BU, () => q(`update public.kalender_termine set fahrzeug = 'Golf', fahrzeug_id = '${DOP1}' where id = 'r1'`));
ok("Büro wählt das andere gleichnamige Auto (neue id, gleicher Text) → gilt", { fahrzeug: "Golf", fahrzeug_id: DOP1 }, await t("r1"));
await app("r1", "Golf", true, DOP2);
ok("neue App schickt bewusst eine andere id → gilt", { fahrzeug: "Golf", fahrzeug_id: DOP2 }, await t("r1"));
ok("fremde id wird weiter abgewiesen", "Dieses Auto gehört nicht zu dieser Fahrschule.", await fehler(() => app("r1", "Golf", true, "bbbbbbbb-0000-4000-8000-0000000000ff")));
await app("r3", "Golf", true, null);
ok("neuer Termin mit null und doppeltem Namen → nichts geraten", { fahrzeug: "Golf", fahrzeug_id: null }, await t("r3"));

/* ---------- 8: Folge-Frist ---------- */
const frist = (uid, fz, art, faellig, iv) => als(uid, async () => (await q(`insert into public.fahrzeug_fristen (fahrzeug_id, fahrschule_id, art, titel, faellig_am, intervall_monate) values ('${fz}', '${A}', '${art}', '${art}', '${faellig}', ${iv == null ? "null" : iv}) returning id`))[0].id);
const erledige = (uid, id, am) => als(uid, () => n(`update public.fahrzeug_fristen set erledigt_am = ${am == null ? "null" : `'${am}'`} where id = '${id}'`));
const folgeAm = async (id) => ((await q(`select faellig_am::text f from public.fahrzeug_fristen where vorgaenger_id = '${id}' and geloescht_am is null`))[0] || {}).f || null;
let f = await frist(PA, Q2, "reifen", "2027-04-01", 6);
await erledige(PA, f, "2027-03-20");
ok("8 früh erledigt → ab dem Fälligkeitsdatum (01.04. + 6 Monate)", "2027-10-01", await folgeAm(f));
f = await frist(PA, Q2, "inspektion", "2027-04-01", 12);
await erledige(PA, f, "2027-04-15");
ok("8 spät erledigt → ab dem Erledigt-Datum", "2028-04-15", await folgeAm(f));
f = await frist(PA, Q2, "uvv", "2027-04-01", 12);
await erledige(PA, f, "2027-04-01");
ok("8 pünktlich erledigt → ab dem Tag", "2028-04-01", await folgeAm(f));
f = await frist(BU, Q2, "hu", "2027-06-01", 24);
await erledige(BU, f, "2027-05-10");
ok("8 HU früh erledigt → ab dem Prüfdatum (gesetzlich)", "2029-05-10", await folgeAm(f));
const hu2 = await frist(BU, A1, "hu", "2027-06-01", 24);
await erledige(BU, hu2, "2027-07-20");
ok("8 HU spät erledigt → ab dem Prüfdatum", "2029-07-20", await folgeAm(hu2));

/* ---------- 7c: wieder offen ---------- */
const offene = async (fz, art) => (await q(`select count(*)::int c from public.fahrzeug_fristen where fahrzeug_id = '${fz}' and art = '${art}' and geloescht_am is null and erledigt_am is null`))[0].c;
// unberührte Folge-Frist: wieder offen geht, Folge-Frist verschwindet
await erledige(BU, hu2, null);
ok("7c wieder offen mit unberührter Folge-Frist: geht, genau eine offene HU", [null, 1], [await folgeAm(hu2), await offene(A1, "hu")]);
// geänderte Folge-Frist: wieder offen abgewiesen
await erledige(BU, hu2, "2027-07-20");
const folgeId = (await q(`select id from public.fahrzeug_fristen where vorgaenger_id = '${hu2}'`))[0].id;
await als(BU, () => n(`update public.fahrzeug_fristen set faellig_am = '2029-07-31' where id = '${folgeId}'`));
ok("7c Folge-Frist schon geändert → wieder offen abgewiesen, mit klarer Meldung", true, /Nicht wieder geöffnet: Es gibt schon die offene Frist „hu“ \(fällig am 31\.07\.2029\)/.test(await fehler(() => erledige(RA, hu2, null))));
ok("7c … nichts geändert: alte erledigt, eine offene HU", [true, 1], [(await q(`select erledigt_am is not null e from public.fahrzeug_fristen where id = '${hu2}'`))[0].e, await offene(A1, "hu")]);
ok("7c … auch Leitung wird abgewiesen", true, /Nicht wieder geöffnet/.test(await fehler(() => erledige(LA, hu2, null))));
// von Hand angelegte zweite Frist gleicher Art
const r1 = await frist(PA, Q2, "versicherung", "2027-01-10", null);
await erledige(PA, r1, "2027-01-10");
const r2 = await frist(PA, Q2, "versicherung", "2027-07-10", null);
ok("7c andere offene Frist gleicher Art → wieder offen abgewiesen", true, /Nicht wieder geöffnet/.test(await fehler(() => erledige(PA, r1, null))));
await als(PA, () => n(`update public.fahrzeug_fristen set geloescht_am = now() where id = '${r2}'`));
ok("7c … liegt die andere im Papierkorb, geht es", 1, await erledige(PA, r1, null));
// eigene Erinnerungen dürfen mehrfach offen sein
const e1 = await frist(PA, Q2, "eigene", "2027-01-10", null), e2 = await frist(PA, Q2, "eigene", "2027-02-10", null);
await erledige(PA, e1, "2027-01-10");
ok("7c Folge-Frist einer ANDEREN Frist gleicher Art (Reifen aus Punkt 8) zählt auch", true, /Nicht wieder geöffnet: Es gibt schon die offene Frist „reifen“ \(fällig am 01\.10\.2027\)/.test(await fehler(async () => { const x = await frist(PA, Q2, "reifen", "2027-02-01", null); await erledige(PA, x, "2027-02-01"); return erledige(PA, x, null); })));
ok("7c Art „eigene“: zweite offene eigene Erinnerung stört nicht", 1, await erledige(PA, e1, null));
void e2;

/* ---------- 7d: Km-Stand ---------- */
const km = (uid, fz, wert, datum) => als(uid, async () => (await q(`insert into public.fahrzeug_eintraege (fahrzeug_id, fahrschule_id, art, km, datum) values ('${fz}', '${A}', 'km', ${wert}, '${datum}') returning id`))[0].id);
const stand = async (fz) => (await q(`select km_stand from public.fahrschule_fahrzeuge where id = '${fz}'`))[0].km_stand;
const k1 = await km(PA, Q2, 48000, "2026-12-01");
ok("7d erster Km-Stand des Fahrlehrers (nichts zum Vergleichen)", 48000, await stand(Q2));
ok("7d Fahrlehrer: weniger als der letzte Stand → abgewiesen", true, /weniger als der letzte Stand \(48\.000 km am 01\.12\.2026\)/.test(await fehler(() => km(PA, Q2, 47000, "2026-12-05"))));
ok("7d Fahrlehrer: mehr als 5.000 km Sprung → abgewiesen", true, /mehr als 5\.000 km .*Büro oder die Leitung/.test(await fehler(() => km(PA, Q2, 53001, "2026-12-05"))));
const k2 = await km(PA, Q2, 53000, "2026-12-05");
ok("7d Fahrlehrer: genau 5.000 km mehr → geht", 53000, await stand(Q2));
ok("7d Fahrlehrer: nachgetragen und größer als ein späterer Stand → abgewiesen", true, /mehr als ein späterer Stand \(53\.000 km am 05\.12\.2026\)/.test(await fehler(() => km(PA, Q2, 53500, "2026-12-03"))));
await km(PA, Q2, 50000, "2026-12-03");
ok("7d Fahrlehrer: passend nachgetragen → geht, Stand bleibt der neueste", 53000, await stand(Q2));
ok("7d Fahrlehrer ändert eigenen Eintrag auf Unsinn → abgewiesen", true, /weniger als der letzte Stand/.test(await fehler(() => als(PA, () => n(`update public.fahrzeug_eintraege set km = 100 where id = '${k2}'`)))));
ok("7d Fahrlehrer: Km bei anderem Eintrag (Wartung) wird genauso geprüft", true, /weniger als der letzte Stand/.test(await fehler(() => als(PA, () => q(`insert into public.fahrzeug_eintraege (fahrzeug_id, fahrschule_id, art, km, text, datum) values ('${Q2}', '${A}', 'wartung', 100, 'Öl', '2026-12-06')`)))));
await km(BO, Q2, 70000, "2026-12-06");
ok("7d Büro (auch ohne Verwalten-Recht): großer Sprung erlaubt", 70000, await stand(Q2));
await km(LA, Q2, 1200, "2026-12-07");
ok("7d Leitung: kleiner erlaubt (z. B. Tacho getauscht)", 1200, await stand(Q2));
await km(PA, Q2, 1300, "2026-12-07");
ok("7d danach misst der Fahrlehrer am neuen Stand", 1300, await stand(Q2));
await als(PA, () => n(`update public.fahrzeug_eintraege set geloescht_am = now() where id = '${k1}'`));
ok("7d Löschen eines eigenen Eintrags wird nicht geprüft", true, (await q(`select geloescht_am is not null g from public.fahrzeug_eintraege where id = '${k1}'`))[0].g);
await db.exec(`update public.fahrzeug_eintraege set km = 5 where id = '${k2}'`);
ok("7d Server ohne Nutzer (Sicherung) wird nicht geprüft", 5, (await q(`select km from public.fahrzeug_eintraege where id = '${k2}'`))[0].km);

/* ---------- Rückweg ---------- */
res = await db.exec(sql("rueckweg/20261211_w45_02_rueckweg.sql"));
ok("Rückweg Prüf-Abfrage", { w45_7a: 0, w45_7c: 0, w45_8: 0, w45_7d: 0 }, res[res.length - 1].rows[0]);
await als(BU, () => q(`update public.kalender_termine set fahrzeug = 'Golf', fahrzeug_id = '${DOP2}' where id = 'r1'`));
await app("r1", "Golf", true, null);
ok("Rückweg: Verhalten wie W44 (null löst die Verbindung)", { fahrzeug: "Golf", fahrzeug_id: null }, await t("r1"));
await km(RA, A1, 1, "2026-12-01");
ok("Rückweg: Km wird nicht mehr geprüft (nur die Oberfläche)", "kein Fehler", await fehler(() => km(RA, A1, 999999, "2026-12-02")));
res = await db.exec(sql("rueckweg/20261211_w45_02_rueckweg.sql"));
ok("Rückweg zweimal", { w45_7a: 0, w45_7c: 0, w45_8: 0, w45_7d: 0 }, res[res.length - 1].rows[0]);
res = await db.exec(sql("migrations/20261211_w45_02_fuhrpark.sql"));
ok("nach dem Rückweg wieder einspielbar", PRUEF, res[res.length - 1].rows[0]);

console.log(bad ? `\n${bad} ABWEICHUNG(EN), ${gut} ok` : `\nAlles grün (${gut}).`);
process.exit(bad ? 1 : 0);
