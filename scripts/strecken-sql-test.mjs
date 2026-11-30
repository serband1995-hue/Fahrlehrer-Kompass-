// W35 Strecken: Migration 20261207_w35_01 in echtem Postgres (PGlite) – Rechte je Rolle, Schutz-Trigger, Rückweg.
// Aufruf: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/strecken-sql-test.mjs
process.on("unhandledRejection", (e) => { console.log("ABBRUCH: " + String(e && e.message).slice(0, 400)); process.exit(1); });
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { PGlite } = require("@electric-sql/pglite");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const MIG = readFileSync(ROOT + "supabase/migrations/20261207_w35_01_strecken.sql", "utf8");
const MIG2 = readFileSync(ROOT + "supabase/migrations/20261208_w37b_02_strecken_leitung_ansehen.sql", "utf8");
const RUECK2 = readFileSync(ROOT + "supabase/rueckweg/20261208_w37b_02_rueckweg.sql", "utf8");
const RUECK = readFileSync(ROOT + "supabase/rueckweg/20261207_w35_01_rueckweg.sql", "utf8");
const db = new PGlite();
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const FL = "aaaaaaaa-0000-4000-8000-000000000001", FL2 = "aaaaaaaa-0000-4000-8000-000000000002", BU = "aaaaaaaa-0000-4000-8000-000000000003",
  LA = "aaaaaaaa-0000-4000-8000-000000000004", SA = "aaaaaaaa-0000-4000-8000-000000000005", FB = "aaaaaaaa-0000-4000-8000-000000000006",
  GESP = "aaaaaaaa-0000-4000-8000-000000000007", WEG = "aaaaaaaa-0000-4000-8000-000000000008";
let bad = 0, gut = 0;
const ok = (n, e, i) => { const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("FEHLER", n, "erwartet", a, "ist", b); } else { gut++; console.log("ok ", n); } };
const q = async (s, p) => (await db.query(s, p)).rows;
const als = async (uid, fn) => { await db.exec(`set test.uid = '${uid}'; set role authenticated;`); try { return await fn(); } finally { await db.exec(`reset role; set test.uid = ''`); } };
const fehler = async (fn) => { try { await fn(); return "kein Fehler"; } catch (x) { return String(x.message); } };
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to public;
  create table public.fahrschulen (id uuid primary key, name text);
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true, name text);
  create function public.is_super_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin') $$;
  grant usage on schema public to authenticated, anon;
  insert into public.fahrschulen values ('${A}','Muster'),('${B}','Fremd');
  insert into public.profiles values ('${FL}','${A}','fahrlehrer',true,'Serban Muster'),('${FL2}','${A}','fahrlehrer',true,'Jelena Beispiel'),
    ('${BU}','${A}','buero',true,'Büro Muster'),('${LA}','${A}','fahrschule_admin',true,'Leitung Muster'),('${SA}',null,'super_admin',true,'Betrieb'),
    ('${FB}','${B}','fahrlehrer',true,'Fremd Muster'),('${GESP}','${A}','fahrlehrer',false,'Gesperrt Muster'),('${WEG}','${A}','entfernt',true,'Weg Muster');
`);
let r = await db.exec(MIG);
r = await db.exec(MIG);
ok("zweimal einspielbar", 4, r[r.length - 1].rows[0].regeln);
// W37b S1: Leitung nur ansehen. Ab hier gilt die zweite Migration (Rückweg-Test weiter unten).
const r2 = await db.exec(MIG2); ok("W37b Prüf-Abfrage", { funktion: 1, ohne_leitung: true }, r2[r2.length - 1].rows[0]);
const r3 = await db.exec(MIG2); ok("W37b zweimal einspielbar", { funktion: 1, ohne_leitung: true }, r3[r3.length - 1].rows[0]);
ok("Prüf-Abfrage", { tabellen: 1, rls: true, regeln: 4, trigger: 1, anon_rechte: 0 }, r[r.length - 1].rows[0]);
const P = JSON.stringify([[50.1, 8.76], [50.101, 8.761], [50.102, 8.7605]]);
const MK = JSON.stringify([{ typ: "stopp", lat: 50.101, lon: 8.761, m: 120 }, { typ: "baustelle", lat: 50.102, lon: 8.7605, m: 230, notiz: "Engstelle", bis: "2027-01-31" }]);
const neu = (fs, name = "Runde", extra = {}) => q(`insert into public.fs_strecken (fahrschule_id, name, zwecke, punkte, markierungen, laenge_m, verfasser_id, verfasser_vorname, erstellt_am)
  values ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, 250, auth.uid(), $6, $7::date) returning *`, [fs, name, extra.zwecke || '["vorfahrt"]', extra.punkte || P, extra.mk || MK, extra.vorname || "Gefälscht", extra.datum || "2020-01-01"]);
const s1 = (await als(FL, () => neu(A, "  Runde Kaiserlei  ")))[0];
ok("Fahrlehrer legt an; Name getrimmt", "Runde Kaiserlei", s1.name);
ok("Vorname vom Server (nicht gefälscht)", "Serban", s1.verfasser_vorname);
ok("Datum vom Server, nicht zurückdatiert", true, String(s1.erstellt_am instanceof Date ? s1.erstellt_am.toISOString() : s1.erstellt_am).slice(0, 4) !== "2020");
ok("nur Datum, keine Uhrzeit (Spaltentyp date)", ["date", "date"], (await q(`select data_type from information_schema.columns where table_name='fs_strecken' and column_name in ('erstellt_am','geaendert_am') order by column_name`)).map((x) => x.data_type));
ok("keine Spalte mit Zeitstempel oder Schüler", 0, (await q(`select count(*)::int n from information_schema.columns where table_name='fs_strecken' and (data_type like 'timestamp%' or column_name like '%schueler%' or column_name like '%termin%')`))[0].n);
ok("Fahrlehrer fremder Fahrschule kann nicht in A anlegen", true, /row-level security|violates/.test(await fehler(() => als(FB, () => neu(A)))));
ok("gesperrtes Konto kann nicht anlegen", true, /row-level security|violates/.test(await fehler(() => als(GESP, () => neu(A)))));
ok("entfernter Zugang kann nicht anlegen", true, /row-level security|violates/.test(await fehler(() => als(WEG, () => neu(A)))));
const falsch = (await als(FL, () => q(`insert into public.fs_strecken (fahrschule_id, name, punkte, verfasser_id) values ('${A}','x','${P}','${FL2}') returning verfasser_id, verfasser_vorname`)))[0];
ok("anlegen nur als sich selbst (Server setzt den echten Verfasser)", [FL, "Serban"], [falsch.verfasser_id, falsch.verfasser_vorname]);
await q(`delete from public.fs_strecken where name='x'`);
const sB = (await als(FB, () => neu(B, "Fremde Runde")))[0];
ok("andere Fahrschule legt eigene an", "Fremd", sB.verfasser_vorname);
// Lesen
ok("Kollege sieht die Strecke (neue Fahrlehrer sofort)", 1, (await als(FL2, () => q(`select id from public.fs_strecken`))).length);
ok("Büro sieht sie", 1, (await als(BU, () => q(`select id from public.fs_strecken`))).length);
ok("Leitung sieht sie", 1, (await als(LA, () => q(`select id from public.fs_strecken`))).length);
ok("Super-Admin sieht alle", 2, (await als(SA, () => q(`select id from public.fs_strecken`))).length);
ok("fremde Fahrschule sieht A nicht", [sB.id], (await als(FB, () => q(`select id from public.fs_strecken`))).map((x) => x.id));
ok("gesperrtes Konto sieht nichts", 0, (await als(GESP, () => q(`select id from public.fs_strecken`))).length);
ok("entfernter Zugang sieht nichts", 0, (await als(WEG, () => q(`select id from public.fs_strecken`))).length);
await db.exec("set role anon");
ok("anon darf nicht lesen", true, /permission denied/.test(await fehler(() => q(`select * from public.fs_strecken`))));
await db.exec("reset role");
// Ändern
ok("Kollege darf nicht ändern (0 Zeilen)", 0, (await als(FL2, () => q(`update public.fs_strecken set name='Fremd geändert' where id=$1 returning id`, [s1.id]))).length);
ok("Verfasser darf ändern", "Runde Kaiserlei 2", (await als(FL, () => q(`update public.fs_strecken set name='Runde Kaiserlei 2' where id=$1 returning name`, [s1.id])))[0].name);
ok("Büro darf ändern", 1, (await als(BU, () => q(`update public.fs_strecken set zwecke='["kreisverkehr"]' where id=$1 returning id`, [s1.id]))).length);
ok("Vorname bleibt beim Ändern", "Serban", (await als(BU, () => q(`update public.fs_strecken set verfasser_vorname='X' where id=$1 returning verfasser_vorname`, [s1.id])))[0].verfasser_vorname);
ok("Verfasser nicht umschreibbar", true, /bleiben unverändert/.test(await fehler(() => als(BU, () => q(`update public.fs_strecken set verfasser_id='${BU}' where id=$1`, [s1.id])))));
ok("Fahrschule nicht umschreibbar", true, /bleiben unverändert|row-level/.test(await fehler(() => als(BU, () => q(`update public.fs_strecken set fahrschule_id='${B}' where id=$1`, [s1.id])))));
ok("fremde Fahrschule ändert nicht (0 Zeilen)", 0, (await als(FB, () => q(`update public.fs_strecken set name='x' where id=$1 returning id`, [s1.id]))).length);
// Inhalt prüfen
ok("Notiz > 140 abgelehnt", true, /Notiz zu lang/.test(await fehler(() => als(FL, () => neu(A, "x", { mk: JSON.stringify([{ typ: "notiz", lat: 50, lon: 8, notiz: "x".repeat(141) }]) })))));
ok("unbekanntes Feld in Markierung abgelehnt (z. B. Uhrzeit)", true, /unbekanntem Feld/.test(await fehler(() => als(FL, () => neu(A, "x", { mk: JSON.stringify([{ typ: "stopp", lat: 50, lon: 8, zeit: "10:15" }]) })))));
ok("kaputte Punkte abgelehnt", true, /GPS-Punkte ungültig/.test(await fehler(() => als(FL, () => neu(A, "x", { punkte: '[[50,8],[95,8]]' })))));
ok("nur ein Punkt abgelehnt", true, /check|violates/.test(await fehler(() => als(FL, () => neu(A, "x", { punkte: '[[50,8]]' })))));
ok("leerer Name abgelehnt", true, /check|violates/.test(await fehler(() => als(FL, () => neu(A, "   ")))));
ok("Zweck als Zahl abgelehnt", true, /Zwecke/.test(await fehler(() => als(FL, () => neu(A, "x", { zwecke: "[5]" })))));
ok("Baustelle mit falschem Datum abgelehnt", true, /Datum/.test(await fehler(() => als(FL, () => neu(A, "x", { mk: JSON.stringify([{ typ: "baustelle", lat: 50, lon: 8, bis: "morgen" }]) })))));
ok("Markierung ohne lat abgelehnt", true, /Markierung ungültig/.test(await fehler(() => als(FL, () => neu(A, "x", { mk: JSON.stringify([{ typ: "stopp", lon: 8.7 }]) })))));
ok("Markierung mit m als Text abgelehnt", true, /Markierung ungültig/.test(await fehler(() => als(FL, () => neu(A, "x", { mk: JSON.stringify([{ typ: "stopp", lat: 50, lon: 8, m: "viel" }]) })))));
ok("Schild-Typ nur Kleinbuchstaben/Ziffern/_", true, /Markierung ungültig/.test(await fehler(() => als(FL, () => neu(A, "x", { mk: JSON.stringify([{ typ: "<script>", lat: 50, lon: 8 }]) })))));
const fest = "bbbbbbbb-0000-4000-8000-000000000099";
await als(FL, () => q(`insert into public.fs_strecken (id, fahrschule_id, name, punkte) values ('${fest}','${A}','Feste Kennung','${P}')`));
ok("zweites Speichern mit derselben Kennung: Duplikat-Fehler (App holt dann die Zeile)", true, /duplicate key|23505|unique/.test(await fehler(() => als(FL, () => q(`insert into public.fs_strecken (id, fahrschule_id, name, punkte) values ('${fest}','${A}','Feste Kennung','${P}')`)))));
await q(`delete from public.fs_strecken where id='${fest}'`);
// Löschen
const s2 = (await als(FL2, () => neu(A, "Jelenas Runde")))[0];
ok("Kollege darf fremde nicht löschen", 0, (await als(FL, () => q(`delete from public.fs_strecken where id=$1 returning id`, [s2.id]))).length);
ok("Leitung darf fremde NICHT löschen (nur ansehen)", 0, (await als(LA, () => q(`delete from public.fs_strecken where id=$1 returning id`, [s2.id]))).length);
ok("Leitung darf fremde NICHT ändern", 0, (await als(LA, () => q(`update public.fs_strecken set name='Fremd' where id=$1 returning id`, [s2.id]))).length);
ok("Leitung sieht fremde weiter", 1, (await als(LA, () => q(`select id from public.fs_strecken where id=$1`, [s2.id]))).length);
const sL = (await als(LA, () => neu(A, "Leitungs eigene")))[0];
ok("Leitung darf EIGENE ändern", 1, (await als(LA, () => q(`update public.fs_strecken set name='Eigen 2' where id=$1 returning id`, [sL.id]))).length);
ok("Leitung darf EIGENE löschen", 1, (await als(LA, () => q(`delete from public.fs_strecken where id=$1 returning id`, [sL.id]))).length);
ok("Büro darf fremde löschen (Jelenas Runde)", 1, (await als(BU, () => q(`delete from public.fs_strecken where id=$1 returning id`, [s2.id]))).length);
const s3 = (await als(FL2, () => neu(A, "Noch eine")))[0];
ok("Büro darf löschen", 1, (await als(BU, () => q(`delete from public.fs_strecken where id=$1 returning id`, [s3.id]))).length);
ok("Verfasser darf eigene löschen", 1, (await als(FL, () => q(`delete from public.fs_strecken where id=$1 returning id`, [s1.id]))).length);
ok("Super-Admin darf fremde löschen", 1, (await als(SA, () => q(`delete from public.fs_strecken where id=$1 returning id`, [sB.id]))).length);
// Rückweg W37b: Leitung wie vorher
await db.exec(RUECK2);
const sR = (await als(FL2, () => neu(A, "Rückweg-Test")))[0];
ok("Rückweg W37b: Leitung darf wieder löschen", 1, (await als(LA, () => q(`delete from public.fs_strecken where id=$1 returning id`, [sR.id]))).length);
// Rückweg
await db.exec(RUECK);
ok("Rückweg: Tabelle weg", 0, (await q(`select count(*)::int n from pg_tables where tablename='fs_strecken'`))[0].n);
ok("Rückweg: Hilfsfunktionen weg", 0, (await q(`select count(*)::int n from pg_proc where proname like 'fs_strecken%'`))[0].n);
await db.exec(MIG);
ok("nach Rückweg wieder einspielbar", 1, (await q(`select count(*)::int n from pg_tables where tablename='fs_strecken'`))[0].n);
console.log(`\n${gut} ok, ${bad} Fehler`);
process.exit(bad ? 1 : 0);
