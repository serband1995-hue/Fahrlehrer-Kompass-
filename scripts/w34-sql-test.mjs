// W34 Fahrzeuge für alle: Migration 20261207_w34_01 in echtem Postgres (PGlite), mit Rückweg.
// Prüft: Belegung nur der eigenen Fahrschule, ohne Schülerspalten und ohne Nur-Büro-Arten, gelöschte/abgebrochene nicht,
// höchstens 62 Tage; Fremde/Entfernte/anon bekommen nichts; Buchungs-Info je Auto für anon nur Vorname + slug der
// zugeordneten aktiven Fahrlehrer; Zuordnung schreibt nur Büro/Leitung (bestehende Regeln); zweimal einspielbar; Rückweg.
// Aufruf: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/w34-sql-test.mjs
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
const BU = "aaaaaaaa-0000-4000-8000-000000000001", PA = "aaaaaaaa-0000-4000-8000-000000000002", RA = "aaaaaaaa-0000-4000-8000-000000000003",
  LA = "aaaaaaaa-0000-4000-8000-000000000004", WEG = "aaaaaaaa-0000-4000-8000-000000000005", FREMD = "aaaaaaaa-0000-4000-8000-000000000006",
  OHNE = "aaaaaaaa-0000-4000-8000-000000000007";
const Q2 = "bbbbbbbb-0000-4000-8000-000000000001", A1 = "bbbbbbbb-0000-4000-8000-000000000002", ALT = "bbbbbbbb-0000-4000-8000-000000000003", FZB = "bbbbbbbb-0000-4000-8000-000000000004";
let bad = 0;
const ok = (n, e, i) => { const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", n, "erwartet", a, "ist", b); } else console.log("ok ", n); };
const q = async (s, p) => (await db.query(s, p)).rows;
const als = async (uid, fn) => { await db.exec(`set test.uid = '${uid}'; set role authenticated;`); try { return await fn(); } finally { await db.exec(`reset role; set test.uid = ''`); } };
const fehler = async (fn) => { try { await fn(); return "kein Fehler"; } catch (x) { return /row-level security/.test(String(x.message)) ? "RLS" : String(x.message); } };
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to public;
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true, name text, email text, slug text, ohne_app boolean default false, faehrt_selbst boolean default false);
  create table public.fahrschule_fahrzeuge (id uuid primary key, fahrschule_id uuid, name text, typ text, aktiv boolean default true, erstellt_am timestamptz default now(), klasse text);
  create table public.kalender_termine (id text primary key, fahrschule_id uuid, fahrlehrer_id uuid, schueler_id text, datum date, von text, bis text, art text,
    fahrzeug text, status text, geloescht boolean default false, payload jsonb, interessent_name text, admin_entfernt_am timestamptz);
  alter table public.kalender_termine enable row level security;
  alter table public.fahrschule_fahrzeuge enable row level security;
  create function public.is_buero(uid uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = uid and rolle = 'buero') $$;
  create function public.is_fahrschule_admin(uid uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = uid and rolle = 'fahrschule_admin') $$;
  create function public.is_super_admin(uid uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = uid and rolle = 'super_admin') $$;
  create function public.my_fahrschule_id() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
  -- wie live (K6 / W28)
  create function public.k6_meine_fahrschule() returns uuid language sql stable security definer set search_path to 'public' as $$
    select p.fahrschule_id from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true) and coalesce(p.rolle, '') not in ('entfernt', '') $$;
  create function public.termin_art_nur_buero(p_art text) returns boolean language sql immutable as $$ select coalesce(p_art = any (array['vortest', 'simulator', 'beratung', 'mpu']), false) $$;
  -- Regeln wie live (Fahrlehrer sieht nur eigene Termine; Fahrzeuge: lesen alle der Fahrschule, schreiben Büro/Leitung)
  create policy "Fahrlehrer sieht eigene Termine" on public.kalender_termine for select to public using (fahrlehrer_id = auth.uid());
  create policy "Fahrlehrer sieht Fahrzeuge seiner Fahrschule" on public.fahrschule_fahrzeuge for select to public using (fahrschule_id = my_fahrschule_id());
  create policy "Buero verwaltet Fahrzeuge" on public.fahrschule_fahrzeuge for all to public using (is_buero(auth.uid()) and fahrschule_id = my_fahrschule_id()) with check (is_buero(auth.uid()) and fahrschule_id = my_fahrschule_id());
  create policy "Leitung verwaltet Fahrzeuge" on public.fahrschule_fahrzeuge for all to public using (is_fahrschule_admin(auth.uid()) and fahrschule_id = my_fahrschule_id()) with check (is_fahrschule_admin(auth.uid()) and fahrschule_id = my_fahrschule_id());
  grant usage on schema public to authenticated, anon;
  grant select, insert, update, delete on public.kalender_termine, public.fahrschule_fahrzeuge to authenticated;
  grant select on public.profiles to authenticated;
  insert into public.profiles values
    ('${BU}','${A}','buero',true,'Büro Muster','b@x.de',null),
    ('${PA}','${A}','fahrlehrer',true,'Patrick Muster','p@x.de','patrick'),
    ('${RA}','${A}','fahrlehrer',true,'Rami Beispiel','r@x.de','rami'),
    ('${LA}','${A}','fahrschule_admin',true,'Lea Leitung','l@x.de','lea'),
    ('${WEG}','${A}','entfernt',false,'Weg Muster','w@x.de','weg'),
    ('${OHNE}','${A}','fahrlehrer',true,'Olaf Ohnelink','o@x.de',null),
    ('aaaaaaaa-0000-4000-8000-000000000008','${A}','fahrlehrer',true,'Cem OhneApp','c@x.de','cem'),
    ('${FREMD}','${B}','fahrlehrer',true,'Fremd Muster','f@x.de','fremd');
  update public.profiles set ohne_app = true where id = 'aaaaaaaa-0000-4000-8000-000000000008';
  insert into public.fahrschule_fahrzeuge (id, fahrschule_id, name, typ, aktiv) values
    ('${Q2}','${A}','Q2 Schalter','schalt',true), ('${A1}','${A}','A1 Schalter','schalt',true),
    ('${ALT}','${A}','Altes Auto','schalt',false), ('${FZB}','${B}','Fremdes Auto','automatik',true);
  insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, schueler_id, datum, von, bis, art, fahrzeug, status, geloescht, payload, interessent_name, admin_entfernt_am) values
    ('p1','${A}','${PA}','s-geheim','2026-12-03','10:00','11:30','fahrstunde','Q2 Schalter','geplant',false,'{"note":"privat"}','Ina Interessent',null),
    ('r1','${A}','${RA}','s-zwei','2026-12-03','12:00','13:30','fahrstunde','Q2 Schalter',null,false,null,null,null),
    ('r2','${A}','${RA}',null,'2026-12-03','14:00','15:00','block',null,null,false,null,null,null),
    ('v1','${A}','${RA}','s-drei','2026-12-03','16:00','17:00','vortest','Q2 Schalter',null,false,null,null,null),
    ('g1','${A}','${RA}','s-vier','2026-12-03','08:00','09:00','fahrstunde','A1 Schalter',null,true,null,null,null),
    ('x1','${A}','${RA}','s-fuenf','2026-12-03','09:00','10:00','fahrstunde','A1 Schalter','abgebrochen',false,null,null,null),
    ('e1','${A}','${RA}','s-sechs','2026-12-03','17:00','18:00','fahrstunde','A1 Schalter',null,false,null,null,'2026-11-29'),
    ('o1','${A}','${RA}','s-sieben','2026-12-03',null,null,'fahrstunde','A1 Schalter',null,false,null,null,null),
    ('s1','${A}','${RA}','s-acht','2027-03-01','10:00','11:00','fahrstunde','A1 Schalter',null,false,null,null,null),
    ('f1','${B}','${FREMD}','s-fremd','2026-12-03','10:00','11:30','fahrstunde','Fremdes Auto',null,false,null,null,null);
`);
let res = await db.exec(sql("migrations/20261207_w34_01_fahrzeuge.sql"));
ok("Prüf-Abfrage", { spalte: 1, funktionen: 2 }, res[res.length - 1].rows[0]);
res = await db.exec(sql("migrations/20261207_w34_01_fahrzeuge.sql"));
ok("zweimal einspielbar", { spalte: 1, funktionen: 2 }, res[res.length - 1].rows[0]);

const bel = (uid, von = "2026-12-01", bis = "2026-12-31") => als(uid, () => q(`select * from public.fs_fahrzeug_belegung('${von}','${bis}')`));
const zeilen = await bel(PA);
ok("Patrick sieht Belegung der Fahrschule (eigene + Rami, auch Blocker)", ["p1", "r1", "r2"], zeilen.map((r) => r.id));
ok("nur Zeit/Art/Auto/Fahrlehrer – keine Schülerspalten", ["id", "datum", "von", "bis", "art", "fahrzeug", "fahrlehrer_id", "fahrlehrer_name", "eigen"], Object.keys(zeilen[0]));
ok("kein Schülerwert im Ergebnis", false, /s-geheim|s-zwei|privat|Ina Interessent/.test(JSON.stringify(zeilen)));
ok("Rami-Termin: Auto, Name, nicht eigen", { fahrzeug: "Q2 Schalter", fahrlehrer_name: "Rami Beispiel", eigen: false }, (({ fahrzeug, fahrlehrer_name, eigen }) => ({ fahrzeug, fahrlehrer_name, eigen }))(zeilen.find((r) => r.id === "r1")));
ok("eigener Termin: eigen = true", true, zeilen.find((r) => r.id === "p1").eigen);
ok("Blocker ohne Auto: fahrzeug null", null, zeilen.find((r) => r.id === "r2").fahrzeug);
ok("Büro sieht dieselbe Belegung", ["p1", "r1", "r2"], (await bel(BU)).map((r) => r.id));
ok("Fremde Fahrschule sieht nur eigene", ["f1"], (await bel(FREMD)).map((r) => r.id));
ok("Entfernter Zugang sieht nichts", [], (await bel(WEG)).map((r) => r.id));
ok("mehr als 62 Tage: nichts", [], (await bel(PA, "2026-12-01", "2027-03-31")).map((r) => r.id));
ok("bis vor von: nichts", [], (await bel(PA, "2026-12-31", "2026-12-01")).map((r) => r.id));
ok("Tabellen-Regel unverändert: Patrick liest Ramis Zeilen direkt nicht", ["p1"], await als(PA, async () => (await q("select id from public.kalender_termine order by id")).map((r) => r.id)));
await db.exec("set role anon");
ok("anon: Belegung verboten", "permission denied for function fs_fahrzeug_belegung", await fehler(() => q("select * from public.fs_fahrzeug_belegung('2026-12-01','2026-12-31')")));
await db.exec("reset role");

// Zuordnung schreiben
ok("Fahrlehrer ordnet nicht zu (0 Zeilen)", 0, await als(PA, async () => (await db.query(`update public.fahrschule_fahrzeuge set fahrlehrer_ids = array['${PA}']::uuid[] where id = '${Q2}'`)).affectedRows));
ok("Büro ordnet Q2 Patrick + Rami (+ Entfernter, Ohne-Link, Fremder) zu", 1, await als(BU, async () => (await db.query(`update public.fahrschule_fahrzeuge set fahrlehrer_ids = array['${PA}','${RA}','${WEG}','${OHNE}','${FREMD}','aaaaaaaa-0000-4000-8000-000000000008']::uuid[] where id = '${Q2}'`)).affectedRows));
ok("Leitung ordnet A1 Patrick zu", 1, await als(LA, async () => (await db.query(`update public.fahrschule_fahrzeuge set fahrlehrer_ids = array['${PA}']::uuid[] where id = '${A1}'`)).affectedRows));
ok("Fahrlehrer liest die Zuordnung", [PA, RA, WEG, OHNE, FREMD, "aaaaaaaa-0000-4000-8000-000000000008"], await als(PA, async () => (await q(`select fahrlehrer_ids from public.fahrschule_fahrzeuge where id = '${Q2}'`))[0].fahrlehrer_ids));
ok("neues Auto ohne Angabe: leere Zuordnung", [], await als(BU, async () => { await q(`insert into public.fahrschule_fahrzeuge (id, fahrschule_id, name, typ) values ('bbbbbbbb-0000-4000-8000-000000000009','${A}','Neu','automatik')`); return (await q(`select fahrlehrer_ids from public.fahrschule_fahrzeuge where name = 'Neu'`))[0].fahrlehrer_ids; }));

// Buchungs-Info ohne Anmeldung
await db.exec("set role anon");
const info = async (id) => (await q(`select public.fahrzeug_buchung_info('${id}') as i`))[0].i;
ok("anon: Q2 → nur aktive mit Link (nicht ohne App, auch mit slug), nur Vorname + slug", { fahrzeug: "Q2 Schalter", typ: "schalt", lehrer: [{ name: "Patrick", slug: "patrick" }, { name: "Rami", slug: "rami" }] }, await info(Q2).then((i) => ({ fahrzeug: i.fahrzeug, typ: i.typ, lehrer: i.lehrer })));
ok("anon: entferntes Auto → null", null, await info(ALT));
ok("anon: unbekanntes Auto → null", null, await info("bbbbbbbb-0000-4000-8000-0000000000ff"));
ok("anon: Auto ohne Zuordnung → leere Liste", [], (await info(FZB)).lehrer);
ok("anon: Tabellen weiter gesperrt", "permission denied for table fahrschule_fahrzeuge", await fehler(() => q("select * from public.fahrschule_fahrzeuge")));
await db.exec("reset role");

// W37b S5: Leitung nur mit „fährt selbst“ buchbar (Migration 20261208_w37b_01)
await db.exec(`update public.fahrschule_fahrzeuge set fahrlehrer_ids = array['${PA}','${LA}']::uuid[] where id = '${A1}'`);
await db.exec("set role anon");
const slugs = async (id) => (await info(id)).lehrer.map((l) => l.slug);
ok("vorher (W34): Leitung ohne faehrt_selbst steht noch drin", ["lea", "patrick"], await slugs(A1));
await db.exec("reset role");
res = await db.exec(sql("migrations/20261208_w37b_01_auto_link_leitung.sql"));
ok("W37b Prüf-Abfrage", { funktion: 1, regel_drin: true }, res[res.length - 1].rows[0]);
res = await db.exec(sql("migrations/20261208_w37b_01_auto_link_leitung.sql"));
ok("W37b zweimal einspielbar", { funktion: 1, regel_drin: true }, res[res.length - 1].rows[0]);
await db.exec("set role anon");
ok("nachher: Leitung ohne faehrt_selbst fehlt, Fahrlehrer bleibt", ["patrick"], await slugs(A1));
await db.exec("reset role");
await db.exec(`update public.profiles set faehrt_selbst = true where id = '${LA}'`);
await db.exec("set role anon");
ok("Leitung mit faehrt_selbst ist buchbar", ["lea", "patrick"], await slugs(A1));
ok("Q2 unverändert (Patrick, Rami)", ["patrick", "rami"], await slugs(Q2));
await db.exec("reset role");
await db.exec(`update public.profiles set faehrt_selbst = false where id = '${LA}'`);
await db.exec(sql("rueckweg/20261208_w37b_01_rueckweg.sql"));
await db.exec("set role anon");
ok("Rückweg W37b: Leitung zählt wieder wie in W34", ["lea", "patrick"], await slugs(A1));
await db.exec("reset role");

// Rückweg
await db.exec(sql("rueckweg/20261207_w34_01_rueckweg.sql"));
ok("Rückweg: Spalte und Funktionen weg", { spalte: 0, funktionen: 0 }, (await q(`select (select count(*)::int from information_schema.columns where table_name = 'fahrschule_fahrzeuge' and column_name = 'fahrlehrer_ids') as spalte,
  (select count(*)::int from pg_proc where proname in ('fs_fahrzeug_belegung', 'fahrzeug_buchung_info')) as funktionen`))[0]);
ok("Rückweg: Autos bleiben", 5, (await q("select count(*)::int as n from public.fahrschule_fahrzeuge"))[0].n);

console.log(bad ? `\nW34-SQL-Test: ${bad} Abweichung(en)` : "\nW34-SQL-Test: alles gleich");
process.exit(bad ? 1 : 0);
