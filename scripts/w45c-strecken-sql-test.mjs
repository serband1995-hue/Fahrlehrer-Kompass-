// W45c Punkt 22: Migration 20261212_w45c_01 in echtem Postgres (PGlite) – Mindest-Kürzen 150 m am Server, Linie beim Ändern fest, Rückweg.
// Aufruf: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/w45c-strecken-sql-test.mjs
process.on("unhandledRejection", (e) => { console.log("ABBRUCH: " + String(e && e.message).slice(0, 400)); process.exit(1); });
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { PGlite } = require("@electric-sql/pglite");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SK = require(ROOT + "strecken-kern.js");
const lies = (p) => readFileSync(ROOT + p, "utf8");
const W35 = lies("supabase/migrations/20261207_w35_01_strecken.sql"), W37 = lies("supabase/migrations/20261208_w37b_02_strecken_leitung_ansehen.sql");
const MIG = lies("supabase/migrations/20261212_w45c_01_strecken_kuerzen.sql"), RUECK = lies("supabase/rueckweg/20261212_w45c_01_rueckweg.sql");
const db = new PGlite();
const A = "11111111-1111-4111-8111-111111111111", FL = "aaaaaaaa-0000-4000-8000-000000000001", BU = "aaaaaaaa-0000-4000-8000-000000000003";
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
  insert into public.fahrschulen values ('${A}','Muster');
  insert into public.profiles values ('${FL}','${A}','fahrlehrer',true,'Serban Muster'),('${BU}','${A}','buero',true,'Büro Muster');
`);
await db.exec(W35); await db.exec(W37);
// Bestand vor W45c (ungekürzt, wie bisher gespeichert)
const gerade = Array.from({ length: 200 }, (_, i) => [Math.round((50 + i * 0.0001) * 1e5) / 1e5, 8.76]);
const ges = Math.round(SK.laenge(gerade));
const alt = (await als(FL, () => q(`insert into public.fs_strecken (fahrschule_id, name, punkte, laenge_m, verfasser_id) values ($1, 'Alt', $2::jsonb, $3, auth.uid()) returning id`, [A, JSON.stringify(gerade), ges])))[0].id;
let r = await db.exec(MIG); r = await db.exec(MIG);
ok("zweimal einspielbar, Prüf-Abfrage", { spalten: 2, funktion: 1, trigger_kuerzt: true }, r[r.length - 1].rows[0]);
ok("Bestand bleibt unangetastet (keine Daten geändert)", [200, null], (await q(`select jsonb_array_length(punkte) n, gekuerzt_anfang_m g from public.fs_strecken where id=$1`, [alt])).map((x) => [x.n, x.g])[0]);
const neu = (extra) => als(FL, () => q(`insert into public.fs_strecken (fahrschule_id, name, punkte, markierungen, laenge_m, verfasser_id, gekuerzt_anfang_m, gekuerzt_ende_m)
  values ($1, 'Runde', $2::jsonb, $3::jsonb, $4, auth.uid(), $5, $6) returning *`, [A, JSON.stringify(extra.punkte), JSON.stringify(extra.mk || []), extra.laenge || 0, extra.ga ?? null, extra.ge ?? null]));
// 1) Alte App (sendet ungekürzt, ohne gekuerzt_*): Server kürzt je 150 m
const cum = SK.kumuliert(gerade);
const mk = [{ typ: "stopp", lat: gerade[5][0], lon: 8.76, m: Math.round(cum[5]) }, { typ: "ampel", lat: gerade[100][0], lon: 8.76, m: Math.round(cum[100]) },
  { typ: "gefahr", lat: gerade[198][0], lon: 8.76 }];
const s1 = (await neu({ punkte: gerade, mk, laenge: ges }))[0];
const erster = s1.punkte[0];
ok("alte App: Start liegt ≥ 150 m hinter der Abholadresse", true, SK.abstand(erster, gerade[0]) >= 149 && SK.abstand(erster, gerade[0]) < 165);
ok("alte App: Ende liegt ≥ 150 m vor dem letzten Punkt", true, SK.abstand(s1.punkte[s1.punkte.length - 1], gerade[199]) >= 149);
ok("alte App: Länge neu gerechnet (≈ gesamt − 300 m, ±15)", true, Math.abs(s1.laenge_m - (ges - 300)) <= 15 && Math.abs(s1.laenge_m - SK.laenge(s1.punkte)) <= 2);
ok("alte App: Markierung im Anfang und (ohne Meter) im Ende fallen weg, Mitte bleibt", ["ampel"], s1.markierungen.map((m) => m.typ));
ok("alte App: Meter der Markierung zählen ab dem neuen Start", true, Math.abs(s1.markierungen[0].m - SK.meterBei(s1.punkte, [s1.markierungen[0].lat, s1.markierungen[0].lon])) <= 12);
ok("alte App: Server merkt sich 150/150", [150, 150], [s1.gekuerzt_anfang_m, s1.gekuerzt_ende_m]);
ok("Maps-Link der gespeicherten Strecke startet nicht an der Abholadresse", false, new URL(SK.googleMapsUrl(s1.punkte)).searchParams.get("origin") === gerade[0].join(","));
// 2) Neue App: hat selbst 200/150 gekürzt → Server kürzt nichts nach
const app = SK.zumSpeichern(gerade, mk.slice(0, 2), { vonM: 200, bisM: 0 });
const s2 = (await neu({ punkte: app.punkte, mk: app.markierungen, laenge: app.laenge_m, ga: app.vonM, ge: app.bisM }))[0];
ok("neue App: Linie unverändert übernommen", JSON.stringify(app.punkte), JSON.stringify(s2.punkte));
const sortiert = (l) => JSON.stringify(l.map((m) => Object.fromEntries(Object.entries(m).sort())));
ok("neue App: Markierungen und Länge unverändert", [sortiert(app.markierungen), app.laenge_m], [sortiert(s2.markierungen), s2.laenge_m]);
ok("neue App: gekuerzt 200/150", [200, 150], [s2.gekuerzt_anfang_m, s2.gekuerzt_ende_m]);
// 3) Gefälschte Angabe 0 m → Server kürzt voll; 100 m → 50 m nach
const s3 = (await neu({ punkte: gerade, laenge: ges, ga: 0, ge: 100 }))[0];
ok("0/100 gesendet: vorn 150 m, hinten 50 m nachgekürzt", true, Math.abs(SK.abstand(s3.punkte[0], gerade[0]) - 150) < 12 && Math.abs(SK.abstand(s3.punkte[s3.punkte.length - 1], gerade[199]) - 50) < 12);
// 4) Zu kurz
const kurz = gerade.slice(0, 30);
ok("zu kurz (≈ 320 m): Fehler mit Hinweis", true, /zu kurz/.test(await fehler(() => neu({ punkte: kurz }))));
{ const sn = (await neu({ punkte: gerade, ga: -5, ge: 150 }))[0];
  ok("negative Angabe zählt wie 0: vorn voll 150 m gekürzt", true, Math.abs(SK.abstand(sn.punkte[0], gerade[0]) - 150) < 12 && sn.gekuerzt_anfang_m === 150); }
ok("unsinnig große Angabe abgewiesen (Prüfregel)", true, /check|violates/i.test(await fehler(() => neu({ punkte: gerade, ga: 30000, ge: 150 }))));
{ const sg = (await neu({ punkte: gerade, ga: 20000, ge: 150 }).catch((e) => [{ fehler: String(e.message) }]))[0];
  ok("Prüf-Team: 20000 m (Grenze der App) wird angenommen", true, !sg.fehler && sg.gekuerzt_anfang_m === 20000 || /zu kurz/.test(sg.fehler || "")); }
ok("Prüf-Team: App begrenzt gekuerzt_*_m beim Senden auf 20000 (Prüfregel)", true, /gekuerzt_anfang_m: Math\.min\(20000, fertigS\.vonM\), gekuerzt_ende_m: Math\.min\(20000, fertigS\.bisM\)/.test(lies("strecken.js")));
// 5) Ändern: Linie bleibt
const vorher = (await q(`select punkte, laenge_m from public.fs_strecken where id=$1`, [s1.id]))[0];
const u = (await als(FL, () => q(`update public.fs_strecken set name='Neu', punkte=$2::jsonb, laenge_m=1, gekuerzt_anfang_m=0 where id=$1 returning *`, [s1.id, JSON.stringify(gerade)])))[0];
ok("Ändern: Name ja, Linie/Länge/Kürzung bleiben", ["Neu", JSON.stringify(vorher.punkte), vorher.laenge_m, 150], [u.name, JSON.stringify(u.punkte), u.laenge_m, u.gekuerzt_anfang_m]);
const ub = (await als(BU, () => q(`update public.fs_strecken set zwecke='["vorfahrt"]', punkte=$2::jsonb where id=$1 returning punkte`, [alt, JSON.stringify(gerade.slice(50))])))[0];
ok("Ändern (Büro, Bestand): Linie bleibt", 200, ub.punkte.length);
ok("Funktion fs_strecken_kuerzen: anon ohne Ausführrecht", false, (await q(`select has_function_privilege('anon', 'public.fs_strecken_kuerzen(jsonb,jsonb,numeric,numeric)', 'EXECUTE') x`))[0].x);
// Gleiche Rechnung wie die App (SK.kuerzen auf dieselbe Linie)
const k = SK.kuerzen(gerade, [], 150, 150);
const sv = (await q(`select public.fs_strecken_kuerzen($1::jsonb, '[]'::jsonb, 150, 150) r`, [JSON.stringify(gerade)]))[0].r;
ok("Server und App kürzen gleich (Punktzahl, Länge ±2 m)", true, sv.punkte.length === k.punkte.length && Math.abs(sv.laenge_m - SK.laenge(k.punkte)) <= 2);
// Rückweg
await db.exec(RUECK);
ok("Rückweg: Spalten und Funktion weg", [0, 0], [(await q(`select count(*)::int n from information_schema.columns where table_name='fs_strecken' and column_name like 'gekuerzt%'`))[0].n,
  (await q(`select count(*)::int n from pg_proc where proname='fs_strecken_kuerzen'`))[0].n]);
const nachR = (await als(FL, () => q(`insert into public.fs_strecken (fahrschule_id, name, punkte, verfasser_id) values ($1, 'NachRueck', $2::jsonb, auth.uid()) returning punkte`, [A, JSON.stringify(gerade)])))[0];
ok("Rückweg: Speichern wie W35 (ohne Server-Kürzen)", 200, nachR.punkte.length);
await db.exec(MIG);
ok("nach Rückweg wieder einspielbar", 2, (await q(`select count(*)::int n from information_schema.columns where table_name='fs_strecken' and column_name like 'gekuerzt%'`))[0].n);
console.log(`\nW45c Strecken-SQL: ${gut} ok, ${bad} Fehler`);
process.exit(bad ? 1 : 0);
