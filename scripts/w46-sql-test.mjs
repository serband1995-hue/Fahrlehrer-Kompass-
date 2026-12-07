// W46 Fund 8: Zurückholen „komplett“ (W24) löscht keine Autos mehr (Migration 20261211_w46_01) – echtes Postgres (PGlite).
// Prüft: ohne die Migration verschwindet ein nach der Sicherung angelegtes Auto und die Termin-Verbindung fahrzeug_id geht verloren (Kontrolle);
// mit ihr bleibt das Auto samt Verbindung; ein nach der Sicherung gelöschtes Auto kommt mit der Verbindung zurück; Modus ergänzen unverändert; zweimal einspielbar.
// Aufruf: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/w46-sql-test.mjs
process.on("unhandledRejection", (e) => { console.log("ABBRUCH: " + String(e && e.message).slice(0, 400)); process.exit(1); });
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { PGlite } = require("@electric-sql/pglite");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const lies = (n) => readFileSync(ROOT + "supabase/migrations/" + n, "utf8");
const BASIS = lies("20261204_w24_01_sicherung_vollstaendig.sql") + "\n" + lies("20261205_w27_01_sicherung_pruefungstausch.sql");
const W46 = lies("20261211_w46_01_sicherung_autos.sql");
const SR = ["service", "role"].join("_");
const FS = "11111111-1111-1111-1111-111111111111", FL = "a0000000-0000-0000-0000-000000000002";
const AUTO_ALT = "c0000000-0000-0000-0000-000000000001", AUTO_NEU = "c0000000-0000-0000-0000-000000000002", AUTO_WEG = "c0000000-0000-0000-0000-000000000003";
async function bau(mitW46) {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role ${SR} bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
    create table public.fahrschulen (id uuid primary key, name text, slug text not null unique, aktiv boolean not null default true);
    insert into public.fahrschulen values ('${FS}', 'Test', 'test', true);
    create table public.profiles (id uuid primary key, rolle text not null default 'fahrlehrer', fahrschule_id uuid, aktiv boolean not null default true);
    insert into public.profiles values ('${FL}', 'fahrlehrer', '${FS}', true);
    create function public.is_super_admin(u uuid) returns boolean language sql stable as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin') $$;
    create function public.is_buero(u uuid) returns boolean language sql stable as $$ select exists (select 1 from public.profiles where id = u and rolle = 'buero') $$;
    create function public.is_fahrschule_admin(u uuid) returns boolean language sql stable as $$ select exists (select 1 from public.profiles where id = u and rolle = 'fahrschule_admin') $$;
    create function public.my_fahrschule_id() returns uuid language sql stable as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
    create table public.schueler (id text primary key, fahrschule_id uuid, name text, status text default 'aktiv');
    create table public.fahrschule_fahrzeuge (id uuid primary key default gen_random_uuid(), fahrschule_id uuid not null references public.fahrschulen(id),
      name text not null, typ text, aktiv boolean not null default true, status text not null default 'faehrt');
    create table public.kalender_termine (id text primary key, fahrschule_id uuid not null, fahrlehrer_id uuid, art text, fahrzeug text,
      fahrzeug_id uuid references public.fahrschule_fahrzeuge(id) on delete set null, payload jsonb default '{}', geloescht boolean not null default false);
    create table public.snapshots (id uuid primary key default gen_random_uuid(), user_id uuid not null unique, data jsonb not null, updated_at timestamptz);
    create table public.fahrschule_backups (id uuid primary key default gen_random_uuid(), fahrschule_id uuid not null references public.fahrschulen(id),
      erstellt_am timestamptz not null default now(), automatisch boolean not null default true, daten jsonb not null);
    alter table public.fahrschule_backups enable row level security;
    insert into public.fahrschule_fahrzeuge (id, fahrschule_id, name) values ('${AUTO_ALT}', '${FS}', 'Golf'), ('${AUTO_WEG}', '${FS}', 'Polo');
    insert into public.kalender_termine (id, fahrschule_id, art, fahrzeug, fahrzeug_id) values ('t1', '${FS}', 'fahrstunde', 'Golf', '${AUTO_ALT}'), ('t4', '${FS}', 'fahrstunde', 'Polo', '${AUTO_WEG}');
  `);
  await db.exec(BASIS);
  if (mitW46) await db.exec(W46);
  return db;
}
let fehler = 0, ok = 0;
const pruef = (bed, text) => { if (bed) { ok++; console.log("ok  " + text); } else { fehler++; console.log("FEHLER  " + text); } };
const rows = async (db, s) => (await db.query(s)).rows;
async function lauf(db, modus) {
  const b = (await db.query("select public.fahrschule_backup_erstellen($1, false) id", [FS])).rows[0].id;
  // nach der Sicherung: neues Auto + festes (Storno) und normales Termin darauf; Polo endgültig weg (nur per SQL möglich); Golf umbenannt
  await db.exec(`
    insert into public.fahrschule_fahrzeuge (id, fahrschule_id, name) values ('${AUTO_NEU}', '${FS}', 'Neuwagen');
    insert into public.kalender_termine (id, fahrschule_id, art, fahrzeug, fahrzeug_id, payload) values
      ('t2', '${FS}', 'fahrstunde', 'Neuwagen', '${AUTO_NEU}', '{"storno":{"grund":"x"}}'), ('t3', '${FS}', 'fahrstunde', 'Neuwagen', '${AUTO_NEU}', '{}');
    delete from public.fahrschule_fahrzeuge where id = '${AUTO_WEG}';
    update public.fahrschule_fahrzeuge set name = 'Golf neu' where id = '${AUTO_ALT}';`);
  const v = (await db.query("select public.fahrschule_backup_vorschau($1, $2, null) v", [b, modus])).rows[0].v;
  const erg = (await db.query("select public.fahrschule_backup_wiederherstellen($1, $2, null, $3) r", [b, modus, v.code])).rows[0].r;
  return { v, erg };
}
const stand = async (db) => ({
  autos: (await rows(db, "select id, name from public.fahrschule_fahrzeuge order by name")).map((r) => r.name),
  t2: (await rows(db, "select fahrzeug_id from public.kalender_termine where id = 't2'"))[0],
  t3: (await rows(db, "select count(*)::int n from public.kalender_termine where id = 't3'"))[0].n,
  t4: (await rows(db, "select fahrzeug_id from public.kalender_termine where id = 't4'"))[0],
});

// Kontrolle: ohne W46 geht das neue Auto verloren und die feste Stunde verliert die Verbindung
let db = await bau(false);
await lauf(db, "komplett");
let s = await stand(db);
pruef(!s.autos.includes("Neuwagen") && s.t2.fahrzeug_id === null, "Kontrolle ohne W46: Neuwagen gelöscht, Termin t2 ohne Auto-Verbindung (" + JSON.stringify(s.autos) + ")");

// Mit W46
db = await bau(true);
await lauf(db, "komplett");
s = await stand(db);
pruef(s.autos.includes("Neuwagen"), "komplett: nach der Sicherung angelegtes Auto bleibt (" + JSON.stringify(s.autos) + ")");
pruef(s.t2.fahrzeug_id === AUTO_NEU, "komplett: feste Stunde t2 behält die Verbindung zum Auto");
pruef(s.t3 === 0, "komplett: normaler neuer Termin t3 ist wie bisher weg (Stand wie im Backup)");
pruef(s.autos.includes("Polo") && s.t4.fahrzeug_id === AUTO_WEG, "komplett: nach der Sicherung gelöschtes Auto kommt zurück, Termin t4 hat die Verbindung wieder");
pruef(s.autos.includes("Golf neu"), "komplett: umbenanntes Auto bleibt „Golf neu“ (Autos sind fest)");

// Modus ergänzen: wie vorher nichts gelöscht
db = await bau(true);
await lauf(db, "ergaenzen");
s = await stand(db);
pruef(s.autos.includes("Neuwagen") && s.autos.includes("Polo") && s.t3 === 1, "ergänzen: nichts gelöscht, Polo zurück");

// zweimal einspielbar, Prüf-Abfrage
await db.exec(W46);
const p = (await rows(db, "select public.w24_fest_sql('fahrschule_fahrzeuge', 'z') a, public.w24_fest_sql('fahrschule_backups', 'z') b"))[0];
pruef(p.a === "true" && p.b === "false", "zweimal einspielbar; andere Tabellen weiter nicht fest");
console.log(fehler ? `❌ W46-SQL-Test: ${fehler} Fehler, ${ok} ok` : `✅ W46-SQL-Test: alle ${ok} Prüfungen bestanden`);
process.exit(fehler ? 1 : 0);
