// W45 Migration 20261211_w45_01_buchung.sql in echtem Postgres (PGlite), mit Rückweg.
// Prüft: neue Spalten an public_bookings (alte Zeilen bleiben, absage_mail_offen = false), fahrzeug_buchung_info:
// verkauftes Auto → null, ausgefallenes Auto → Fahrlehrer, abgeschaltete Fahrschule → null, Leitung nur mit faehrt_selbst,
// ohne App nie; IP-Hash-Aufräumen nach 30 Tagen (nur Service-Rolle); zweimal einspielbar; Rückweg.
// Aufruf: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/w45-sql-test.mjs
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
const A = "11111111-1111-4111-8111-111111111111", AUS = "33333333-3333-4333-8333-333333333333";
const PA = "aaaaaaaa-0000-4000-8000-000000000002", LE = "aaaaaaaa-0000-4000-8000-000000000003", LF = "aaaaaaaa-0000-4000-8000-000000000004", OH = "aaaaaaaa-0000-4000-8000-000000000005", AP = "aaaaaaaa-0000-4000-8000-000000000006";
const F1 = "bbbbbbbb-0000-4000-8000-000000000001", VK = "bbbbbbbb-0000-4000-8000-000000000002", AF = "bbbbbbbb-0000-4000-8000-000000000003", FA = "bbbbbbbb-0000-4000-8000-000000000004";
let bad = 0;
const ok = (n, e, i) => { const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", n, "erwartet", a, "ist", b); } else console.log("ok ", n); };
const q = async (s, p) => (await db.query(s, p)).rows;
await db.exec(`
  create role anon; create role authenticated;
  grant usage on schema public to anon, authenticated;
  create table public.fahrschulen (id uuid primary key, aktiv boolean default true);
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true, name text, slug text, ohne_app boolean default false, faehrt_selbst boolean default false);
  create table public.fahrschule_fahrzeuge (id uuid primary key, fahrschule_id uuid, name text, typ text, aktiv boolean default true, status text not null default 'faehrt', fahrlehrer_ids uuid[] default '{}');
  create table public.public_bookings (id uuid primary key default gen_random_uuid(), fahrlehrer_id uuid, datum date, von text, bis text, status text default 'bestaetigt',
    schueler_email text, created_at timestamptz default now());
  insert into public.fahrschulen values ('${A}', true), ('${AUS}', false);
  insert into public.profiles (id, fahrschule_id, rolle, name, slug, ohne_app, faehrt_selbst) values
    ('${PA}','${A}','fahrlehrer','Patrick Muster','patrick',false,false),
    ('${LE}','${A}','fahrschule_admin','Lea Leitung','lea',false,false),
    ('${LF}','${A}','fahrschule_admin','Lars Leitung','lars',false,true),
    ('${OH}','${A}','fahrlehrer','Otto Ohne','otto',true,false),
    ('${AP}','${AUS}','fahrlehrer','Anna Aus','anna',false,false);
  insert into public.fahrschule_fahrzeuge (id, fahrschule_id, name, typ, status, fahrlehrer_ids) values
    ('${F1}','${A}','Q2 Schalter','schalt','faehrt','{${PA},${LE},${LF},${OH}}'),
    ('${VK}','${A}','Verkauft','schalt','verkauft','{${PA}}'),
    ('${AF}','${A}','Ausgefallen','schalt','ausgefallen','{${PA}}'),
    ('${FA}','${AUS}','Fremd','schalt','faehrt','{${AP}}');
  insert into public.public_bookings (fahrlehrer_id, datum, von, bis, schueler_email, created_at) values ('${PA}', '2026-12-20', '08:00', '09:30', 'alt@x.de', now() - interval '40 days');
`);
const mig = sql("migrations/20261211_w45_01_buchung.sql");
await db.exec(mig);
await db.exec(mig); // zweimal einspielbar
const sp = await q(`select column_name from information_schema.columns where table_name = 'public_bookings' and column_name in ('kontakt_email','kontakt_telefon','ip_hash','absage_mail_offen') order by 1`);
ok("vier neue Spalten", ["absage_mail_offen", "ip_hash", "kontakt_email", "kontakt_telefon"], sp.map((r) => r.column_name));
ok("alte Zeile: absage_mail_offen = false, Kontakt leer", [false, null], Object.values((await q(`select absage_mail_offen, kontakt_email from public.public_bookings`))[0]));
const info = async (id) => { await db.exec("set role anon"); try { return (await q(`select public.fahrzeug_buchung_info($1) as i`, [id]))[0].i; } finally { await db.exec("reset role"); } };
ok("anon: Q2 → Patrick und Leitung mit fährt selbst (nicht Leitung ohne, nicht ohne App)", ["lars", "patrick"], (await info(F1)).lehrer.map((l) => l.slug).sort());
ok("verkauftes Auto → null (nicht buchbar)", null, await info(VK));
ok("ausgefallenes Auto → bleibt buchbar", ["patrick"], (await info(AF)).lehrer.map((l) => l.slug));
ok("abgeschaltete Fahrschule → null", null, await info(FA));
await db.exec(`update public.public_bookings set ip_hash = 'abc'; insert into public.public_bookings (fahrlehrer_id, datum, von, bis, ip_hash) values ('${PA}', '2026-12-21', '08:00', '09:30', 'neu')`);
let anonDarf = "ja"; await db.exec("set role anon"); try { await q(`select public.buchung_ip_hash_aufraeumen()`); } catch (e) { anonDarf = "nein"; } finally { await db.exec("reset role"); }
ok("Aufräumen nicht für anon", "nein", anonDarf);
ok("Aufräumen: nur IP-Hash älter als 30 Tage geleert", [1, ["neu"]], [(await q(`select public.buchung_ip_hash_aufraeumen() as n`))[0].n, (await q(`select ip_hash from public.public_bookings where ip_hash is not null`)).map((r) => r.ip_hash)]);
await db.exec(sql("rueckweg/20261211_w45_01_rueckweg.sql"));
ok("Rückweg: Spalten weg", 0, (await q(`select count(*)::int n from information_schema.columns where table_name = 'public_bookings' and column_name in ('kontakt_email','kontakt_telefon','ip_hash','absage_mail_offen')`))[0].n);
ok("Rückweg: verkauftes Auto wieder wie W37b (buchbar)", ["patrick"], (await info(VK)).lehrer.map((l) => l.slug));
console.log(bad ? `\nW45-SQL-Test: ${bad} Abweichung(en)` : "\nW45-SQL-Test: alles gleich");
process.exit(bad ? 1 : 0);
