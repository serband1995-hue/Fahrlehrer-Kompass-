// W45b Geld: fahrschule_empfehlungen.bezahlt_am in echtem Postgres (PGlite), mit Rückweg. Erfundene Daten.
// Prüft: alte bezahlte Zeilen bekommen aktualisiert_am, Wechsel auf „bezahlt“ setzt die Zeit, bleibt bezahlt → Zeit bleibt
// (auch wenn jemand sie mitschicken will), weg von „bezahlt“ → leer, Fahrlehrer-Anlage mit „bezahlt“ (Schutz setzt zurück) → leer,
// wiederholbar, Rückweg entfernt alles.
// Aufruf: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/w45b-sql-test.mjs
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
const A = "11111111-1111-4111-8111-111111111111";
const BU = "aaaaaaaa-0000-4000-8000-000000000001", FL = "aaaaaaaa-0000-4000-8000-000000000002";
let bad = 0;
const ok = (n, e, i) => { const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", n, "erwartet", a, "ist", b); } else console.log("ok ", n); };
const q = async (s, p) => (await db.query(s, p)).rows;
const als = async (uid, fn) => { await db.exec(`set test.uid = '${uid}'; set role authenticated;`); try { return await fn(); } finally { await db.exec(`reset role; set test.uid = ''`); } };
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to public;
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, name text, email text);
  create function public.is_super_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin') $$;
  create function public.is_buero(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'buero') $$;
  create function public.is_fahrschule_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'fahrschule_admin') $$;
  create function public.my_fahrschule_id() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
  create table public.fahrschule_empfehlungen (id text primary key, fahrschule_id uuid, schueler_id text, schueler_name text, fahrlehrer_id uuid, fahrlehrer_name text,
    typ text, status text, betrag numeric, aufteilung jsonb, erstellt_am timestamptz default now(), aktualisiert_am timestamptz default now());
  alter table public.fahrschule_empfehlungen enable row level security;
  create policy alle on public.fahrschule_empfehlungen for all to authenticated using (true) with check (true);
  grant usage on schema public to authenticated, anon;
  grant select, insert, update on public.fahrschule_empfehlungen to authenticated;
  grant select on public.profiles to authenticated;
  insert into public.profiles values ('${BU}','${A}','buero','Büro Muster','b@example.org'),('${FL}','${A}','fahrlehrer','Anton Muster','a@example.org');
  insert into public.fahrschule_empfehlungen (id, fahrschule_id, fahrlehrer_id, typ, status, betrag, erstellt_am, aktualisiert_am) values
    ('alt-bez','${A}','${FL}','akademie','bezahlt',99,'2026-10-02T10:00:00Z','2026-10-31T23:30:00Z'),
    ('alt-off','${A}','${FL}','akademie','empfohlen',null,'2026-10-02T10:00:00Z','2026-10-03T10:00:00Z');
`);
await db.exec(sql("migrations/20261124_rechte_03_empfehlungen.sql"));
await db.exec(sql("migrations/20261211_w45b_01_geld.sql"));
await db.exec(sql("migrations/20261211_w45b_01_geld.sql")); // wiederholbar
const zeile = async (id) => (await q(`select status, bezahlt_am is not null as hat, to_char(bezahlt_am at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI') as am from public.fahrschule_empfehlungen where id = $1`, [id]))[0];
ok("Altbestand bezahlt: bezahlt_am = aktualisiert_am", { status: "bezahlt", hat: true, am: "2026-10-31T23:30" }, await zeile("alt-bez"));
ok("Altbestand offen: kein bezahlt_am", { status: "empfohlen", hat: false, am: null }, await zeile("alt-off"));
// Büro: offen → bezahlt → Zeit gesetzt
await als(BU, () => db.exec(`update public.fahrschule_empfehlungen set status = 'bezahlt', betrag = 49.9 where id = 'alt-off'`));
const nach = await zeile("alt-off");
ok("Büro setzt bezahlt: bezahlt_am gesetzt", true, nach.hat && nach.am > "2026-11");
// bleibt bezahlt, Zeit kann nicht von außen geändert werden
await als(BU, () => db.exec(`update public.fahrschule_empfehlungen set bezahlt_am = '2020-01-01T00:00:00Z', aktualisiert_am = now() where id = 'alt-bez'`));
ok("bleibt bezahlt: Zeit bleibt (nicht von außen änderbar)", "2026-10-31T23:30", (await zeile("alt-bez")).am);
// zurücknehmen → leer; wieder bezahlt → neue Zeit
await als(BU, () => db.exec(`update public.fahrschule_empfehlungen set status = 'storniert', betrag = null where id = 'alt-bez'`));
ok("zurückgenommen: bezahlt_am leer", false, (await zeile("alt-bez")).hat);
await als(BU, () => db.exec(`update public.fahrschule_empfehlungen set status = 'empfohlen' where id = 'alt-bez'; update public.fahrschule_empfehlungen set status = 'bezahlt' where id = 'alt-bez'`));
ok("wieder bezahlt: neue Zeit", true, (await zeile("alt-bez")).am > "2026-11");
// Büro legt gleich bezahlt an → Zeit; Fahrlehrer versucht bezahlt anzulegen → Schutz setzt „empfohlen“, Zeit leer
await als(BU, () => db.exec(`insert into public.fahrschule_empfehlungen (id, fahrschule_id, fahrlehrer_id, typ, status, betrag) values ('neu-bu','${A}','${FL}','simulator','bezahlt',30)`));
ok("Büro legt bezahlt an: Zeit gesetzt", true, (await zeile("neu-bu")).hat);
await als(FL, () => db.exec(`insert into public.fahrschule_empfehlungen (id, fahrschule_id, fahrlehrer_id, typ, status, betrag, bezahlt_am) values ('neu-fl','${A}','${FL}','akademie','bezahlt',null,'2026-01-01T00:00:00Z')`));
ok("Fahrlehrer: Status empfohlen, kein bezahlt_am", { status: "empfohlen", hat: false, am: null }, await zeile("neu-fl"));
// Prüf-Abfrage aus der Datei
const pr = (await q(sql("migrations/20261211_w45b_01_geld.sql").split("-- Prüf-Abfrage")[1].replace(/^[^\n]*\n/, "")))[0];
ok("Prüf-Abfrage", { spalte: 1, ausloeser: 1, bezahlt_ohne_datum: 0, offen_mit_datum: 0 }, Object.fromEntries(Object.entries(pr).map(([k, v]) => [k, Number(v)])));
// Rückweg
await db.exec(sql("rueckweg/20261211_w45b_01_rueckweg.sql"));
const rw = (await q(sql("rueckweg/20261211_w45b_01_rueckweg.sql").split("-- Prüf-Abfrage")[1].replace(/^[^\n]*\n/, "")))[0];
ok("Rückweg: alles weg", { spalte: 0, ausloeser: 0, funktionen: 0 }, Object.fromEntries(Object.entries(rw).map(([k, v]) => [k, Number(v)])));
await als(BU, () => db.exec(`update public.fahrschule_empfehlungen set status = 'storniert' where id = 'neu-bu'`));
ok("nach Rückweg: Speichern geht weiter", "storniert", (await q(`select status from public.fahrschule_empfehlungen where id = 'neu-bu'`))[0].status);
console.log(bad ? `W45b-SQL-Test: ${bad} Abweichungen` : "W45b-SQL-Test: alles gut");
process.exit(bad ? 1 : 0);
