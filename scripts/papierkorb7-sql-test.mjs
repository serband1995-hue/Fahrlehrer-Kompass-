// P7 (22.12.2026): „Gelöscht ist gelöscht“ in echtem Postgres (PGlite): höchstens 7 Tage, ohne Ausnahme, von Hand sofort, Rechte, Merkliste der Dateien, Rückweg.
// Prüft nur P7 selbst. Seit S1 (20261225_s1_01) bleiben gefahrene und unterschriebene Stunden stehen; das prüft storniert-sql-test.mjs.
// Dazu die Logik der Edge Function dokumente-aufraeumen mit einer Attrappe.
// Aufruf: NODE_PATH=/tmp/w15-pg/node_modules node --experimental-strip-types scripts/papierkorb7-sql-test.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { aufraeumen } from "../supabase/functions/dokumente-aufraeumen/aufraeumen.ts";
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const R = join(fileURLToPath(new URL(".", import.meta.url)), "..", "supabase") + "/";
const sql = (n) => readFileSync(R + n, "utf8");
const db = new PGlite();
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const BU = "aaaaaaaa-0000-4000-8000-000000000001", FL = "aaaaaaaa-0000-4000-8000-000000000002", LB = "aaaaaaaa-0000-4000-8000-000000000004", FB = "aaaaaaaa-0000-4000-8000-000000000005";
const SR = "service" + "_role";
let bad = 0;
const ok = (n, e, i) => { const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", n, "erwartet", a, "ist", b); } else console.log("ok ", n); };
const q = async (s, p) => (await db.query(s, p)).rows;
const als = async (uid, fn) => { await db.exec(`set test.uid = '${uid}'; set role authenticated;`); try { return await fn(); } finally { await db.exec(`reset role; set test.uid = ''`); } };
const fehler = async (fn) => { try { await fn(); return "kein Fehler"; } catch (x) { return String(x.message); } };
await db.exec(`
  create role anon; create role authenticated; create role ${SR};
  create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to public;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid); alter table storage.objects enable row level security;
  create table public.fahrschulen (id uuid primary key, name text);
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true);
  create table public.schueler (id text primary key, fahrschule_id uuid, name text);
  create table public.kalender_termine (id text primary key, fahrschule_id uuid, datum date, von text, bis text, art text, status text, payload jsonb, geloescht boolean default false, admin_entfernt_am timestamptz);
  create table public.aenderungsprotokoll (id bigserial, fahrschule_id uuid, tabelle text, datensatz_id text, feld text, alt text, neu text, geaendert_von uuid, bearbeiter text, grund text);
  create table public.anmeldungen (id uuid primary key default gen_random_uuid(), fahrschule_id uuid, status text, geloescht_am timestamptz);
  create table public.anmelde_vertraege (id serial primary key, anmeldung_id uuid references public.anmeldungen(id) on delete cascade);
  create table public.fahrzeug_fristen (id serial primary key, geloescht_am timestamptz);
  create table public.fahrzeug_eintraege (id serial primary key, geloescht_am timestamptz);
  create function public.is_super_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin') $$;
  create function public.is_buero(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'buero') $$;
  create function public.is_fahrschule_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'fahrschule_admin') $$;
  create function public.buero_bearbeiter() returns text language sql stable as $$ select 'Paula'::text $$;
  create function public.my_fahrschule_id() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
  create function public.k5_meine_fahrschule() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
  create function public.zm_darf(fs uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
    select coalesce(is_super_admin(auth.uid()) or (fs is not null and fs = k5_meine_fahrschule() and (is_buero(auth.uid()) or is_fahrschule_admin(auth.uid()))), false) $$;
  insert into public.fahrschulen values ('${A}','A'),('${B}','B');
  insert into public.profiles values ('${BU}','${A}','buero'),('${FL}','${A}','fahrlehrer'),('${LB}','${B}','fahrschule_admin'),('${FB}','${B}','fahrlehrer');
  insert into public.schueler values ('s1','${A}','Mia Muster');
`);
for (const m of ["20261123_k7_01_papierkorb.sql", "20261125_einst_01_fahrschule_einstellungen.sql", "20261128_w11_01_papierkorb_frist.sql", "20261221_r2_t4_01_dokumente.sql"]) await db.exec(sql("migrations/" + m));
const defAlt = (await q(`select pg_get_functiondef('public.papierkorb_leeren()'::regprocedure) d`))[0].d;
await db.exec(`insert into public.fahrschule_einstellungen (fahrschule_id, schluessel, wert) values ('${A}','papierkorb.tage','{"tage":90}')`);
let res;
for (const n of [1, 2]) { res = await db.exec(sql("migrations/20261222_p7_01_papierkorb_7_tage.sql"));
  ok("Prüf-Abfrage (Lauf " + n + ")", { sieben_tage: true, ohne_ausnahme: true, anon_loescht: false, rest_offen: false, muell_rls: true }, res[res.length - 1].rows[0]); }
ok("alte Einstellung weg", 0, (await q(`select 1 from public.fahrschule_einstellungen where schluessel='papierkorb.tage'`)).length);
const seed = () => db.exec(`
  alter table public.kalender_termine disable trigger user;
  delete from public.kalender_termine; delete from public.aenderungsprotokoll;
  insert into public.kalender_termine (id,fahrschule_id,datum,von,bis,payload,geloescht,geloescht_am) values
   ('a6','${A}','2026-01-01','10:00','11:00','{}',true, now()-interval '6 days 23 hours'),
   ('a8','${A}','2026-01-01','10:00','11:00','{}',true, now()-interval '7 days 1 hour'),
   ('a_storno','${A}',null,null,null,'{"storno":{"am":"x"}}',true, now()-interval '8 days'),
   ('a_signed','${A}',null,null,null,'{"signed":true}',true, now()-interval '8 days'),
   ('a_sigung','${A}',null,null,null,'{"signaturUngueltig":{}}',true, now()-interval '8 days'),
   ('a_neu','${A}',null,null,null,'{"signed":true}',true, now()),
   ('a_aktiv','${A}',null,null,null,'{}',false, null),
   ('b8','${B}',null,null,null,'{}',true, now()-interval '8 days');
  insert into public.kalender_termine (id,fahrschule_id,payload,geloescht,geloescht_am,admin_entfernt_am) values ('a_entf','${A}','{}',true,now(),now()-interval '1 day'),('a_entf8','${A}','{}',true,now(),now()-interval '8 days');
  alter table public.kalender_termine enable trigger user;`);
const rest = async () => (await q(`select id from public.kalender_termine order by id`)).map((r) => r.id).join(",");
await seed(); ok("Zeitplan: alles über 7 Tage, ohne Ausnahme", 5, (await q(`select public.papierkorb_leeren() n`))[0].n); ok("Zeitplan Rest", "a6,a_aktiv,a_entf,a_entf8,a_neu", await rest());
await seed(); ok("Büro A leert nur die eigene", 4, await als(BU, async () => (await q(`select public.papierkorb_leeren() n`))[0].n)); ok("b8 bleibt", true, (await rest()).includes("b8"));
await seed(); ok("Fahrlehrer leert nichts", 0, await als(FL, async () => (await q(`select public.papierkorb_leeren() n`))[0].n));
// von Hand
const hand = (uid, ids) => als(uid, async () => (await q(`select public.termine_endgueltig_loeschen($1::text[]) w`, [ids]))[0].w.sort().join(","));
ok("Büro: frisch und unterschrieben sofort weg; aktiv, fremd, von der Leitung entfernt bleiben", "a6,a_neu", await hand(BU, ["a6", "a_neu", "a_aktiv", "b8", "a_entf", "gibtsnicht"]));
ok("Rest nach Hand", "a8,a_aktiv,a_entf,a_entf8,a_signed,a_sigung,a_storno,b8", await rest());
ok("Spur mit Bearbeiter", [{ d: "a6", b: "Paula", g: "Von Hand endgültig gelöscht" }, { d: "a_neu", b: "Paula", g: "Von Hand endgültig gelöscht" }], await q(`select datensatz_id d, bearbeiter b, grund g from public.aenderungsprotokoll where feld='endgueltig_geloescht' order by 1`));
ok("Fahrlehrer von Hand: nichts", "", await hand(FL, ["a8"])); ok("fremde Leitung: nur ihre", "b8", await hand(LB, ["a8", "b8"])); ok("leere Liste", "", await hand(BU, []));
ok("anon abgelehnt", true, /permission denied/.test(await fehler(async () => { await db.exec("set role anon"); try { await q(`select public.termine_endgueltig_loeschen('{a8}')`); } finally { await db.exec("reset role"); } })));
ok("über 1000 abgelehnt", true, /1000/.test(await fehler(() => hand(BU, Array.from({ length: 1001 }, (_, i) => "x" + i)))));
// Auskunft fürs Handy
const wegAuskunft = (uid, ids) => als(uid, async () => (await q(`select public.termine_endgueltig_weg($1::text[]) w`, [ids]))[0].w.sort().join(","));
ok("Handy: genau die endgültig gelöschten der eigenen Fahrschule", "a6,a_neu", await wegAuskunft(FL, ["a6", "a_neu", "a8", "a_aktiv", "b8", "nie"]));
ok("Handy fremde Fahrschule: nur eigene", "b8", await wegAuskunft(FB, ["a6", "b8"]));
// Sperre: niemand legt ihn wieder an (auch kein altes Handy per Upsert); Prüfungen dürfen dieselbe Kennung wieder benutzen
await db.exec(`insert into public.kalender_termine (id,fahrschule_id,payload,art) values ('a6','${A}','{}','fahrstunde'),('ganz_neu','${A}','{}','fahrstunde') on conflict (id) do update set payload = excluded.payload`);
ok("a6 bleibt weg, neuer Termin geht", [false, true], [(await rest()).split(",").includes("a6"), (await rest()).includes("ganz_neu")]);
await db.exec(`insert into public.kalender_termine (id,fahrschule_id,payload,art,geloescht) values ('pt-1','${A}','{}','pruefung',true)`); await hand(BU, ["pt-1"]);
ok("Prüfung: das Handy erfährt, dass sie weg ist", "pt-1", await wegAuskunft(FL, ["pt-1"]));
await db.exec(`insert into public.kalender_termine (id,fahrschule_id,payload,art) values ('pt-1','${A}','{}','pruefung')`); ok("Prüfung vom Handy: bleibt weg", false, (await rest()).includes("pt-1"));
await db.exec(`set kompass.w21_spiegel = '1'; insert into public.kalender_termine (id,fahrschule_id,payload,art) values ('pt-1','${A}','{}','pruefung'); reset kompass.w21_spiegel;`); ok("Prüfung auf der Tafel neu geplant: gleiche Kennung geht", true, (await rest()).includes("pt-1"));
ok("neu geplante Prüfung gilt nicht mehr als weg", "", await wegAuskunft(FL, ["pt-1"]));
// Uhr des Büro-PCs zählt nicht
await db.exec(`insert into public.schueler_dokumente (id,fahrschule_id,schueler_id,art,dateiname,mime,groesse,pfad) values ('00000000-0000-4000-8000-0000000000aa','${A}','s1','ausweis','u.pdf','application/pdf',10,'${A}/s1/u.pdf')`);
const uhr = async (z) => { await als(BU, () => q(`update public.schueler_dokumente set geloescht_am=$1 where dateiname='u.pdf'`, [z])); return (await q(`select (geloescht_am between now()-interval '1 minute' and now()+interval '1 minute') x from public.schueler_dokumente where dateiname='u.pdf'`))[0].x; };
ok("Löschzeit vom Server (PC-Uhr 2026-01), Nachschieben wirkt nicht, Zurückholen geht", [true, true, null], [await uhr("2026-01-01"), await uhr("2099-01-01"), await uhr(null)]);
await db.exec(`delete from public.schueler_dokumente; delete from public.sd_datei_muell`);
// Rest
await db.exec(`
  insert into public.schueler_dokumente (fahrschule_id,schueler_id,art,dateiname,mime,groesse,pfad,geloescht_am) values
   ('${A}','s1','ausweis','alt.pdf','application/pdf',10,'${A}/s1/alt.pdf',now()-interval '8 days'),('${A}','s1','ausweis','neu.pdf','application/pdf',10,'${A}/s1/neu.pdf',now()-interval '6 days'),
   ('${A}','s1','ausweis','da.pdf','application/pdf',10,'${A}/s1/da.pdf',null);
  insert into public.anmeldungen (id,fahrschule_id,status,geloescht_am) values ('00000000-0000-4000-8000-000000000001','${A}','abgelehnt',now()-interval '8 days'),('00000000-0000-4000-8000-000000000002','${A}','abgelehnt',now()),
   ('00000000-0000-4000-8000-000000000003','${A}','neu',null),('00000000-0000-4000-8000-000000000004','${B}','abgelehnt',now());
  insert into public.anmelde_vertraege (anmeldung_id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000003');
  insert into public.fahrzeug_fristen (geloescht_am) values (null),(now()),(now()-interval '8 days'); insert into public.fahrzeug_eintraege (geloescht_am) values (null),(now()-interval '8 days'),(now()-interval '9 days');`);
ok("Rest-Lauf", { fristen: 1, dokumente: 1, eintraege: 2, anmeldungen: 1, entfernte_termine: 1 }, (await q(`select public.papierkorb_rest_leeren() j`))[0].j);
ok("Dokumente übrig", ["da.pdf", "neu.pdf"], (await q(`select dateiname n from public.schueler_dokumente order by 1`)).map((r) => r.n));
ok("Merkliste: nur die gelöschte Datei", [`${A}/s1/alt.pdf`], (await q(`select pfad from public.sd_datei_muell`)).map((r) => r.pfad));
ok("Vertrag der gelöschten Anmeldung mit weg", 1, (await q(`select 1 from public.anmelde_vertraege`)).length);
ok("entfernter Termin mit Spur", 1, (await q(`select 1 from public.aenderungsprotokoll where datensatz_id='a_entf8' and feld='endgueltig_geloescht'`)).length);
ok("Rest-Lauf nicht für Nutzer", true, /permission denied/.test(await fehler(() => als(BU, () => q(`select public.papierkorb_rest_leeren()`)))));
ok("Merkliste für Nutzer gesperrt", true, /permission denied/.test(await fehler(() => als(BU, () => q(`select * from public.sd_datei_muell`)))));
const anm = (uid, ids) => als(uid, async () => (await q(`select public.anmeldungen_endgueltig_loeschen($1::uuid[]) w`, [ids]))[0].w.map((x) => x.slice(-1)).sort().join(","));
const alleAnm = [2, 3, 4].map((n) => "00000000-0000-4000-8000-00000000000" + n);
ok("Anmeldungen: Fahrlehrer nichts", "", await anm(FL, alleAnm)); ok("Anmeldungen: Büro nur abgelehnte der eigenen", "2", await anm(BU, alleAnm));
// Edge Function (Attrappe)
const attrappe = (o = {}) => { const s = { muell: ["p/1", "p/2", "p/3"], zeilen: ["p/2"], entfernt: [], ...o };
  s.from = (t) => { let art = "select", ids = null; const x = { select: () => x, order: () => x, limit: () => x, delete: () => { art = "delete"; return x; }, in: (_k, v) => { ids = v; return x; },
    then: (f) => { if (t === "sd_datei_muell" && art === "delete") { s.muell = s.muell.filter((p) => !ids.includes(p)); return f({ error: null }); }
      if (t === "sd_datei_muell") return f({ data: s.muell.map((pfad) => ({ pfad })), error: null });
      return f(s.lesefehler ? { data: null, error: {} } : { data: s.zeilen.filter((p) => ids.includes(p)).map((pfad) => ({ pfad })), error: null }); } }; return x; };
  s.storage = { from: () => ({ remove: async (p) => { if (s.speicherfehler) return { error: {} }; s.entfernt.push(...p); return { data: [], error: null }; } }) }; return s; };
let s = attrappe(); ok("Dateien: Zeile lebt → Datei bleibt", { geloescht: 2, behalten: 1 }, await aufraeumen(s)); ok("Dateien weg, Merkliste leer", [["p/1", "p/3"], []], [s.entfernt, s.muell]);
s = attrappe({ lesefehler: true }); ok("Lesefehler: nichts löschen", [true, [], 3], [!!(await aufraeumen(s)).fehler, s.entfernt, s.muell.length]);
s = attrappe({ speicherfehler: true }); ok("Speicherfehler: Merkliste bleibt", [true, 3], [!!(await aufraeumen(s)).fehler, s.muell.length]);
// Rückweg
await db.exec(sql("rueckweg/20261222_p7_01_rueckweg.sql"));
ok("Rückweg: alte Funktion", true, (await q(`select pg_get_functiondef('public.papierkorb_leeren()'::regprocedure) d`))[0].d === defAlt);
ok("Rückweg: neue Teile weg", [null, null], [(await q(`select to_regclass('public.sd_datei_muell')::text x`))[0].x, (await q(`select to_regprocedure('public.termine_endgueltig_loeschen(text[])')::text x`))[0].x]);
await db.exec(`insert into public.kalender_termine (id,fahrschule_id,payload) values ('nach_rueckweg','${A}','{}')`);
await db.exec(`delete from public.schueler_dokumente`);
console.log(bad ? `P7-Test: ${bad} Fehler` : "P7-Test: alles in Ordnung"); if (bad) process.exit(1);
