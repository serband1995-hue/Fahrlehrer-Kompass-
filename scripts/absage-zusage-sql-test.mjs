// R4_a (Server): Migration 20261223_r4_a_01_absage_zusage.sql in echtem Postgres (PGlite), mit Rückweg.
// Prüft: Nachtrag der zugesagten Frist nur für kommende eigene Online-Buchungen (vor der Umstellung 24 Stunden, danach der eingestellte Wert),
// LeadConnector/Sperrzeiten/vergangene/stornierte bleiben leer, Prüfregel der Spalten, Merkmal „serientermine“, Wiederholbarkeit, Rückweg.
// Aufruf: npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/absage-zusage-sql-test.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const require = createRequire(import.meta.url);
let PGlite;
try { ({ PGlite } = require("@electric-sql/pglite")); } catch (e) { console.error("PGlite fehlt: npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 und NODE_PATH=/tmp/w15-pg/node_modules"); process.exit(1); }
const lies = (p) => readFileSync(join(ROOT, p), "utf8");
const MIG = lies("supabase/migrations/20261223_r4_a_01_absage_zusage.sql"), RUECK = lies("supabase/rueckweg/20261223_r4_a_01_rueckweg.sql");
let faelle = 0, fehler = 0;
const ok = (name, gut, detail) => { faelle++; if (gut) console.log("ok   " + name); else { fehler++; console.log("FEHLER " + name + (detail !== undefined ? "\n       " + JSON.stringify(detail) : "")); } };
const FS = "11111111-1111-1111-1111-111111111111", FS2 = "22222222-2222-2222-2222-222222222222";
const L1 = "a0000000-0000-0000-0000-000000000001", L2 = "a0000000-0000-0000-0000-000000000002";
const db = new PGlite();
await db.exec(`
  create table public.profiles (id uuid primary key, fahrschule_id uuid);
  insert into public.profiles values ('${L1}', '${FS}'), ('${L2}', '${FS2}');
  create table public.fahrschule_einstellungen (fahrschule_id uuid, schluessel text, wert jsonb, geaendert_am timestamptz);
  insert into public.fahrschule_einstellungen values ('${FS}', 'fahrstunden.buchung', '{"absage_std":48}', now() - interval '2 hours'), ('${FS}', 'anderes', '{"absage_std":5}', now());
  create table public.public_bookings (id text primary key, fahrlehrer_id uuid not null, datum date not null, von text not null, status text not null default 'bestaetigt',
    lc_termin_id text, art text, created_at timestamptz not null default now());
  create table public.fahrschule_pakete (id text primary key, fahrschule_id uuid, name text not null);
  insert into public.fahrschule_pakete values ('t','${FS}','Turboboost'), ('ta','${FS}','Turboboost Automatik'), ('b','${FS}','Boost-Paket B');
  insert into public.public_bookings (id, fahrlehrer_id, datum, von, status, lc_termin_id, art, created_at) values
    ('alt', '${L1}', current_date + 5, '10:00', 'bestaetigt', null, null, now() - interval '3 days'),
    ('neu', '${L1}', current_date + 5, '12:00', 'bestaetigt', null, null, now() - interval '1 hour'),
    ('lc', '${L1}', current_date + 5, '14:00', 'bestaetigt', 'lc-1', null, now() - interval '3 days'),
    ('sperre', '${L1}', current_date + 5, '15:00', 'bestaetigt', null, 'block', now() - interval '3 days'),
    ('vorbei', '${L1}', current_date - 5, '10:00', 'bestaetigt', null, null, now() - interval '9 days'),
    ('weg', '${L1}', current_date + 5, '16:00', 'storniert', null, null, now() - interval '3 days'),
    ('ohneregel', '${L2}', current_date + 5, '10:00', 'bestaetigt', null, null, now() - interval '3 days');
`);
await db.exec(MIG);
const stand = async () => Object.fromEntries((await db.query("select id, absage_std, absage_ab from public.public_bookings")).rows.map((r) => [r.id, [r.absage_std, r.absage_ab]]));
const s = await stand();
ok("Vor der Umstellung gebucht: 24 Stunden ab Termin", JSON.stringify(s.alt) === '[24,"termin"]', s.alt);
ok("Nach der Umstellung gebucht: 48 Stunden ab Termin (so stand es in der Mail)", JSON.stringify(s.neu) === '[48,"termin"]', s.neu);
ok("Fahrschule ohne Einstellung: 24 Stunden", JSON.stringify(s.ohneregel) === '[24,"termin"]', s.ohneregel);
for (const [id, n] of [["lc", "LeadConnector-Termin"], ["sperre", "Sperrzeit"], ["vorbei", "vergangener Termin"], ["weg", "stornierter Termin"]]) ok(n + " bleibt leer", s[id][0] === null && s[id][1] === null, s[id]);
const pakete = async () => (await db.query("select id, serientermine from public.fahrschule_pakete order by id")).rows.map((r) => r.id + ":" + r.serientermine).join();
ok("Serientermine an bei Turboboost und Turboboost Automatik, sonst aus", await pakete() === "b:false,t:true,ta:true", await pakete());
const setze = (std, ab) => db.query("update public.public_bookings set absage_std = $1, absage_ab = $2 where id = 'neu'", [std, ab]).then(() => true, () => false);
ok("Prüfregel: 48/tag und leer/leer erlaubt", await setze(48, "tag") && await setze(null, null) && await setze(0, "termin"));
ok("Prüfregel: halbe Angaben, falsches Wort und falsche Zahl abgewiesen", !(await setze(48, null)) && !(await setze(null, "tag")) && !(await setze(48, "woche")) && !(await setze(-1, "tag")) && !(await setze(721, "tag")));
await setze(12, "tag"); await db.query("update public.fahrschule_pakete set serientermine = (id = 'b')");
let nochmal = true; try { await db.exec(MIG); } catch (e) { nochmal = false; console.log(e.message); }
const s2 = await stand();
ok("Wiederholen: kein Fehler, gemerkte Zusagen und Paket-Merkmal bleiben", nochmal && JSON.stringify(s2.neu) === '[12,"tag"]' && await pakete() === "b:true,t:false,ta:false", [s2.neu, await pakete()]);
let zurueck = true; try { await db.exec(RUECK); await db.exec(RUECK); } catch (e) { zurueck = false; console.log(e.message); }
const spalten = (await db.query("select count(*)::int n from information_schema.columns where table_schema = 'public' and column_name in ('absage_std','absage_ab','serientermine')")).rows[0].n;
ok("Rückweg: Spalten weg, wiederholbar, Buchungen bleiben", zurueck && spalten === 0 && (await db.query("select count(*)::int n from public.public_bookings")).rows[0].n === 7);
await db.exec(MIG);
ok("Nach dem Rückweg wieder einspielbar", JSON.stringify((await stand()).alt) === '[24,"termin"]');
console.log(`\n${faelle - fehler} von ${faelle} Prüfpunkten grün`);
process.exit(fehler ? 1 : 0);
