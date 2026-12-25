// Prüfungstestfahrt Teil 5 (Server): Ort je Stelle, 30 Tage. Migration 20261225_t5_01 auf t1_01, t2_01, t3_01, t4_01 in echtem Postgres (PGlite), mit Rückweg. Alle Orte erfunden (offener Atlantik).
// Aufruf: NODE_PATH=/tmp/w15-pg/node_modules node scripts/testfahrt-orte-sql-test.mjs   (npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17)
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
process.on("unhandledRejection", (e) => { console.log("ABBRUCH: " + String(e && e.message).slice(0, 500) + "\n" + String(e && e.stack).split("\n").filter((x) => /orte-sql/.test(x)).join("\n")); process.exit(1); });
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const ROOT = fileURLToPath(new URL("..", import.meta.url)), lies = (p) => readFileSync(ROOT + p, "utf8"), mig = (n) => lies(`supabase/migrations/${n}.sql`);
const T1 = mig("20261224_t1_01_pruefungstestfahrt"), T2 = mig("20261224_t2_01_pruefungsreife_bestaetigung"), T3 = mig("20261224_t3_01_testfahrt_freigabe"), T4 = mig("20261225_t4_01_testfahrt_stellen"), T5 = mig("20261225_t5_01_testfahrt_orte");
const RUECK = lies("supabase/rueckweg/20261225_t5_01_rueckweg.sql"), RUECK1 = lies("supabase/rueckweg/20261224_t1_01_rueckweg.sql");
let gut = 0, bad = 0;
const sort = (x) => Array.isArray(x) ? x.map(sort) : x && typeof x === "object" && !(x instanceof Date) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sort(x[k])])) : x;
const ok = (n, soll, ist) => { const a = JSON.stringify(sort(soll)), b = JSON.stringify(sort(ist)); if (a === b) { gut++; console.log("ok   " + n); } else { bad++; console.log("FEHLER " + n + " erwartet " + a + " ist " + b); } };
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", P = (n) => `aaaaaaaa-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const FL = P(1), FRUEHER = P(2), BU = P(3), LA = P(4), SA = P(5), FB = P(6), LB = P(7), INAKTIV = P(8), ANDERER = P(9), LF = P(10);
const q0 = (db) => async (s, p) => (await db.query(s, p)).rows;
const AUFBAU = `
  create role anon; create role authenticated; create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to authenticated, anon;
  alter default privileges in schema public grant all on tables to anon, authenticated; -- wie bei Supabase: Neues ist zuerst offen
  alter default privileges in schema public grant execute on functions to anon, authenticated;
  create table public.fahrschulen (id uuid primary key, name text);
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true, name text);
  create table public.schueler (id text primary key, fahrschule_id uuid, fahrlehrer_id uuid, name text, status text default 'aktiv', ausbildung jsonb, praxis_bestanden_am date, inaktiv_seit date);
  create table public.schueler_vertragsdaten (schueler_id text primary key, fahrschule_id uuid, geburtsdatum date);
  create table public.fahrschule_briefkopf (fahrschule_id uuid primary key, name text default '', strasse text default '', plz text default '', ort text default '');
  create table public.aenderungsprotokoll (id bigint generated always as identity, fahrschule_id uuid, tabelle text, datensatz_id text, feld text, geaendert_von uuid, grund text);
  create function public.is_super_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin') $$;
  create function public.zm_darf(fs uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles p where p.id = auth.uid() and p.aktiv and (p.rolle = 'super_admin' or (p.fahrschule_id = fs and p.rolle in ('buero', 'fahrschule_admin')))) $$;
  insert into public.fahrschulen values ('${A}','Fahrschule Muster'),('${B}','Fahrschule Zweitmuster');
  insert into public.profiles values ('${FL}','${A}','fahrlehrer',true,'Max Muster'),('${FRUEHER}','${A}','fahrlehrer',true,'Vera Muster'),('${BU}','${A}','buero',true,'Büro Muster'),('${LA}','${A}','fahrschule_admin',true,'Leitung Muster'),
    ('${SA}','${A}','super_admin',true,'Betrieb Muster'),('${FB}','${B}','fahrlehrer',true,'Frank Muster'),('${LB}','${B}','fahrschule_admin',true,'Lea Muster'),('${INAKTIV}','${A}','fahrlehrer',false,'Ina Muster'),('${ANDERER}','${A}','fahrlehrer',true,'Olaf Muster'),('${LF}','${A}','fahrschule_admin',true,'Lutz Muster');
`;
const db = new PGlite(), q = q0(db);
const als = async (u, fn, rolle = "authenticated") => { await db.exec(`set test.uid = '${u || ""}'; set role ${rolle};`); try { return await fn(); } finally { await db.exec("reset role; set test.uid = ''"); } };
const fehler = async (fn) => { try { await fn(); return "kein Fehler"; } catch (x) { return x.code + " " + x.message; } };
await db.exec(AUFBAU);
const ohne = async (n, re) => { ok(n, true, re.test(await fehler(() => db.exec(T5)))); await db.exec("rollback"); };

// ---------- S1 Einspielen ----------
await ohne("S1 ohne Teil 1: klare Meldung", /T5: zuerst 20261224_t1_01/);
await db.exec(T1); await ohne("S1 ohne Teil 2 und 3: klare Meldung", /T5: zuerst 20261224_t2_01 und 20261224_t3_01/);
await db.exec(T2); await db.exec(T3); await ohne("S1 ohne Teil 4: klare Meldung", /T5: zuerst 20261225_t4_01/);
await db.exec(T4);
const DEFS = async () => (await q("select p.oid::regprocedure::text f, pg_get_functiondef(p.oid) d, p.proacl::text a from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' order by 1"));
const AUSL = () => q("select tgrelid::regclass::text t, pg_get_triggerdef(oid) d from pg_trigger where not tgisinternal order by 1, 2");
const defsAlt = await DEFS(), auslAlt = await AUSL();
const standAlt = async (u) => (await als(u, () => q("select public.pruefungs_testfahrt_stand() r")))[0].r; const altSA = await standAlt(SA), altFL = await standAlt(FL);
const pruef = (r) => r[r.length - 1].rows[0];
ok("S1 ohne pg_cron und ohne Sicherung läuft es, die Prüf-Abfrage sagt es ehrlich", { ort_tage: 30, app_darf_lesen: true, anon_false: false, tabelle_zu: true, sicherung_aus: false, zeitplan: false, fuer_alle: false }, pruef(await db.exec(T5)));
// Nachbau von pg_cron und der einen Funktion der Sicherung
await db.exec(`create schema cron; create table cron.job (jobid bigint generated always as identity primary key, jobname text unique, schedule text, command text);
  create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (n, s, c) returning jobid $$;
  create function cron.unschedule(i bigint) returns boolean language sql as $$ delete from cron.job where jobid = i returning true $$;
  select cron.schedule('fremd', '1 1 * * *', 'select 1');
  create function public.w24_ausgenommen() returns text[] language sql immutable as $$ select array['push_subscriptions', 'kalender_abos']::text[] $$;`);
await db.exec(T5); const r2 = await db.exec(T5);
ok("S1 zweimal einspielbar, Prüf-Abfrage", { ort_tage: 30, app_darf_lesen: true, anon_false: false, tabelle_zu: true, sicherung_aus: true, zeitplan: true, fuer_alle: false }, pruef(r2));
ok("S1 genau ein Zeitplan, täglich 03:53, fremder bleibt", [["fremd", "1 1 * * *", "select 1"], ["pruefungs-testfahrt-orte-aufraeumen", "53 3 * * *", "select public.pruefungs_testfahrt_orte_aufraeumen()"]], (await q("select * from cron.job order by jobname")).map((x) => [x.jobname, x.schedule, x.command]));
ok("S1 Sicherung: Ausnahme einmal eingetragen, andere bleiben", ["kalender_abos", "pruefungs_testfahrt_orte", "push_subscriptions"], (await q("select public.w24_ausgenommen() a"))[0].a.slice().sort());
ok("S1 vorhandene Funktionen unverändert, außer „stand“", ["pruefungs_testfahrt_stand()"], await (async () => { const n = new Map((await DEFS()).map((x) => [x.f, x.d + x.a])); return defsAlt.filter((x) => n.get(x.f) !== x.d + x.a).map((x) => x.f); })());
ok("S1 keine neuen Auslöser", auslAlt, await AUSL());
ok("S1 Tabelle hat nur Fahrt und Orte", ["orte", "testfahrt_id"], (await q("select column_name c from information_schema.columns where table_name = 'pruefungs_testfahrt_orte' order by 1")).map((x) => x.c));

// ---------- S11 Stand ----------
ok("S11 stand = alt plus ort_tage und fuer_alle (Super-Admin)", { ...altSA, ort_tage: 30, fuer_alle: false }, await standAlt(SA)); ok("S11 stand = alt plus ort_tage und fuer_alle (Fahrlehrer)", { ...altFL, ort_tage: 30, fuer_alle: false }, await standAlt(FL));

// ---------- S2 Rechte ----------
const recht = async (r, a) => (await q(`select has_table_privilege('${r}', 'public.pruefungs_testfahrt_orte', '${a}') x`))[0].x;
for (const r of ["anon", "authenticated"]) { const a = []; for (const x of ["select", "insert", "update", "delete", "truncate", "references", "trigger"]) if (await recht(r, x)) a.push(x); ok(`S2 ${r}: kein Recht auf die Tabelle`, [], a); }
ok("S2 RLS an, keine Regel", [true, 0], [(await q("select relrowsecurity x from pg_class where relname = 'pruefungs_testfahrt_orte'"))[0].x, (await q("select count(*)::int n from pg_policies where tablename = 'pruefungs_testfahrt_orte'"))[0].n]);
ok("S2 aufrufbar sind genau die App-Funktionen, anonym nichts", { anon: [], authenticated: ["pruefungs_testfahrt_orte_lesen", "pruefungs_testfahrt_orte_loeschen", "pruefungs_testfahrt_orte_speichern", "pruefungs_testfahrt_stand"] }, await (async () => { const o = {};
  for (const r of ["anon", "authenticated"]) o[r] = (await q(`select proname from pg_proc where (proname like 'pruefungs_testfahrt_ort%' or proname = 'pruefungs_testfahrt_stand') and has_function_privilege('${r}', oid, 'execute') order by 1`)).map((x) => x.proname); return o; })());
ok("S2 alle neuen Funktionen mit festem search_path", [], (await q("select proname from pg_proc where proname like 'pruefungs_testfahrt_ort%' and not coalesce(proconfig, '{}') @> array['search_path=public']")).map((x) => x.proname));
ok("S2 direkt lesen scheitert", true, /permission denied/.test(await fehler(() => als(SA, () => q("select * from public.pruefungs_testfahrt_orte")))));

// ---------- Helfer ----------
await db.exec("grant select, insert, update, delete on public.schueler to authenticated"); // S7: Schüler löschen und ändern läuft als angemeldetes Konto
let nr = 0; const uid = () => `cccccccc-0000-4000-8000-${String(++nr).padStart(12, "0")}`;
const STELLEN = [{ s: 10, k: "ort", o: "stopp", n: 1 }, { s: 11, k: "beo", e: true, z: 1 }, { s: 20, k: "ort", o: "ampel", n: 2 }, { s: 30, k: "ort", o: "ampel", n: 7 }];
const schueler = async (id, x = {}) => q("insert into public.schueler (id, fahrschule_id, fahrlehrer_id, name) values ($1, $2, $3, 'Mia Muster')", [id, x.fs || A, x.fl || FL]);
const fahrt = async (sid, x = {}) => { const id = uid(); await q(`insert into public.pruefungs_testfahrten (id, fahrschule_id, schueler_id, schueler_name, fahrlehrer_id, fahrlehrer_name, klasse, beginn, ende, dauer_s, soll_min, fahrzeit_min, ergebnis, fahrzeit_ok, fahrten, unterschrift_lehrer, unterschrift_schueler, eintraege)
  select $1, $2, $3, 'Mia Muster', $4, 'Max Muster', 'B', now() - make_interval(mins => $5::int + 52), now() - make_interval(mins => $5::int), 3060, 50, 25, $6, true, 'ja', 'x', 'x', $7::jsonb`, [id, x.fs || A, sid, x.fl || FL, x.vor ?? 5, x.erg || "runde", JSON.stringify(x.eintraege || STELLEN)]); return id; };
const ORTE = [{ n: 1, lat: 10.00252, lon: -30.00001 }, { n: 2, lat: 10.00378, lon: -30.00002 }], TAG = 1440;
const speichern = async (u, id, o = ORTE) => (await als(u, () => q("select public.pruefungs_testfahrt_orte_speichern($1, $2::jsonb) r", [id, typeof o === "string" ? o : JSON.stringify(o)])))[0].r;
const lesen = async (u, id) => (await als(u, () => q("select public.pruefungs_testfahrt_orte_lesen($1) r", [id])))[0].r;
const loeschen = async (u, id) => (await als(u, () => q("select public.pruefungs_testfahrt_orte_loeschen($1) r", [id])))[0].r;
const stand = async (u, id) => (await lesen(u, id)).stand, zeile = async (id) => ((await q("select orte from public.pruefungs_testfahrt_orte where testfahrt_id = $1", [id]))[0] || {}).orte;
const aufraeumen = async () => (await q("select public.pruefungs_testfahrt_orte_aufraeumen() n"))[0].n;
const schalter = (an) => db.exec(`create or replace function public.pruefungs_testfahrt_fuer_alle() returns boolean language sql immutable set search_path to 'public' as $$ select ${an} $$`);
const frist = (n) => db.exec(`create or replace function public.pruefungs_testfahrt_ort_tage() returns integer language sql immutable set search_path to 'public' as $$ select ${n} $$`);
const NACHWEIS = async () => (await q("select id, md5(t::text) h from public.pruefungs_testfahrten t order by id")), GESPERRT = { stand: "gesperrt", tage: 30 };

// ---------- S3 Schalter und Rollen ----------
await schueler("s1"); await schueler("s2"); const f1 = await fahrt("s1"), fsa = await fahrt("s1", { fl: SA });
ok("S3 Schalter aus: Fahrlehrer speichert nicht", true, /^42501 .*noch nicht freigegeben/.test(await fehler(() => speichern(FL, f1)))); ok("S3 Schalter aus: Leitung speichert nicht", true, /^42501/.test(await fehler(() => speichern(LA, f1))));
ok("S3 Schalter aus: Super-Admin speichert die eigene Fahrt", { ok: true, neu: true }, await speichern(SA, fsa));
await db.exec(`insert into public.pruefungs_testfahrt_orte values ('${f1}', '${JSON.stringify(ORTE)}')`);
ok("S3 Schalter aus: lesen nur Super-Admin", ["gesperrt", "gesperrt", "gesperrt", "da"], [await stand(FL, f1), await stand(LA, f1), await stand(BU, f1), await stand(SA, f1)]);
ok("S3 Schalter aus: löschen nur Super-Admin", true, /^42501/.test(await fehler(() => loeschen(FL, f1))) && /^42501/.test(await fehler(() => loeschen(LA, f1))) && !!(await zeile(f1)).length);
await schalter(true);
const f2 = await fahrt("s2", { fl: FRUEHER, erg: "reif" }); ok("S3 Schalter an: Fahrlehrer der Fahrt speichert (Schüler gehört heute einem anderen)", { ok: true, neu: true }, await speichern(FRUEHER, f2));
const sicht = async (id) => { const o = {}; for (const [n, u] of Object.entries({ FL, FRUEHER, ANDERER, INAKTIV, BU, LA, SA, FB, LB, ohne: "" })) o[n] = await stand(u, id); return o; };
const zu = { FL: "gesperrt", FRUEHER: "gesperrt", ANDERER: "gesperrt", INAKTIV: "gesperrt", BU: "gesperrt", LA: "gesperrt", SA: "da", FB: "gesperrt", LB: "gesperrt", ohne: "gesperrt" };
ok("S3 sehen: Fahrlehrer der Fahrt, jetziger Fahrlehrer, Super-Admin; Leitung, Büro, andere, fremde nicht", { ...zu, FL: "da", FRUEHER: "da" }, await sicht(f2));
ok("S3 „gesperrt“ verrät nichts: gleiche Antwort für fremde und unbekannte Fahrt", [GESPERRT, GESPERRT, GESPERRT], [await lesen(BU, f2), await lesen(LB, f2), await lesen(FL, uid())]);
await q("update public.schueler set fahrlehrer_id = $1 where id = 's2'", [LF]);
ok("S3 Leitung, die selbst jetziger Fahrlehrer ist, sieht sie; der abgelöste nicht mehr", ["da", "gesperrt", "gesperrt"], [await stand(LF, f2), await stand(LA, f2), await stand(FL, f2)]);
const flf = await fahrt("s1", { fl: LF }); await speichern(LF, flf); ok("S3 Leitung, die selbst gefahren ist, sieht und löscht ihre Fahrt", ["da", true, "leer"], [await stand(LF, flf), await loeschen(LF, flf), await stand(LF, flf)]);
await q("update public.schueler set fahrlehrer_id = $1 where id = 's2'", [FL]);
ok("S3 jetziger Fahrlehrer sieht, löscht aber nicht; Leitung und Büro auch nicht", [true, true, true, "da"], [/^42501/.test(await fehler(() => loeschen(FL, f2))), /^42501/.test(await fehler(() => loeschen(LA, f2))), /^42501/.test(await fehler(() => loeschen(BU, f2))), await stand(SA, f2)]);
await q("update public.profiles set fahrschule_id = $1 where id = $2", [B, FRUEHER]);
ok("S3 Fahrlehrer der Fahrt nach Wechsel der Fahrschule: gesperrt, löscht nicht", ["gesperrt", true], [await stand(FRUEHER, f2), /^42501/.test(await fehler(() => loeschen(FRUEHER, f2)))]);
await q("update public.profiles set fahrschule_id = $1, aktiv = false where id = $2", [A, FRUEHER]);
ok("S3 Fahrlehrer der Fahrt, Konto gesperrt: sieht, löscht und speichert nicht", ["gesperrt", true, true], [await stand(FRUEHER, f2), /^42501/.test(await fehler(() => loeschen(FRUEHER, f2))), /^42501/.test(await fehler(() => speichern(FRUEHER, f2)))]);
await q("update public.profiles set aktiv = true, rolle = 'buero' where id = $1", [FRUEHER]); ok("S3 Fahrlehrer der Fahrt, heute Büro: gesperrt", "gesperrt", await stand(FRUEHER, f2)); await q("update public.profiles set rolle = 'fahrlehrer' where id = $1", [FRUEHER]);
ok("S3 anonym: keine Funktion aufrufbar", [true, true, true], await Promise.all([0]).then(async () => { const a = []; for (const s of ["orte_lesen($1)", "orte_loeschen($1)", "orte_speichern($1, '[]')"]) a.push(/permission denied/.test(await fehler(() => als("", () => q("select public.pruefungs_testfahrt_" + s, [f2]), "anon")))); return a; }));

// ---------- S4 Speichern ----------
await db.exec("delete from public.pruefungs_testfahrt_orte"); const vorher = await NACHWEIS();
ok("S4 speichern", { ok: true, neu: true }, await speichern(FL, f1)); ok("S4 genau diese Orte", ORTE, await zeile(f1));
const l1 = await lesen(FL, f1); ok("S4 lesen: da, Tage, Orte", ["bis,orte,stand,tage", "da", 30, ORTE], [Object.keys(l1).sort().join(), l1.stand, l1.tage, l1.orte]);
ok("S4 bis = Fahrtende plus 30 Tage", (await q("select extract(epoch from ende)::float8 e from public.pruefungs_testfahrten where id = $1", [f1]))[0].e + 30 * 86400, new Date(l1.bis).getTime() / 1000 > 0 ? (await q("select extract(epoch from $1::timestamptz)::float8 e", [l1.bis]))[0].e : null);
ok("S4 zweites Mal mit anderen Orten: unverändert", [{ ok: true, neu: false }, ORTE], [await speichern(FL, f1, [{ n: 7, lat: 11, lon: -31 }]), await zeile(f1)]);
ok("S4 vor dem Nachweis: P0002", "P0002 Die Testfahrt ist noch nicht gespeichert.", await fehler(() => speichern(FL, uid())));
ok("S4 fremde Fahrt", "42501 Das ist nicht deine Testfahrt.", await fehler(() => speichern(ANDERER, f1))); ok("S4 auch Super-Admin nicht für andere", true, /^42501/.test(await fehler(() => speichern(SA, f1))));
ok("S4 Büro und inaktives Konto speichern nicht", [true, true], [/^42501/.test(await fehler(() => speichern(BU, f1))), /^42501/.test(await fehler(() => speichern(INAKTIV, f1)))]);
const fw = await fahrt("s1"); await als(FL, () => q("select public.pruefungs_testfahrt_loeschen($1)", [fw])); ok("S4 gelöschte Fahrt: ok, aber nichts gespeichert", [{ ok: true, neu: false, grund: "geloescht" }, undefined], [await speichern(FL, fw), await zeile(fw)]);
const fr = await fahrt("s1"); await speichern(FL, fr, [{ n: 1, lat: 10.123456789, lon: -30.000004 }]); ok("S4 auf 5 Stellen gerundet", [{ n: 1, lat: 10.12346, lon: -30 }], await zeile(fr));

// ---------- S5 Format ----------
const ALLE300 = Array.from({ length: 300 }, (_, i) => ({ s: i, k: "ort", o: "ampel", n: i + 1 })), f300 = await fahrt("s1", { eintraege: ALLE300 }), o300 = ALLE300.map((x) => ({ n: x.n, lat: 10, lon: -30 })), o = (x) => [{ ...ORTE[0], ...x }];
const MELD = "22023 Die Orte der Fahrt sind ungültig.", fa = await fahrt("s1", { eintraege: [...STELLEN, { s: 40, k: "beo", z: 7 }] });
for (const [n, x] of [["keine Liste", {}], ["Text", '"x"'], ["Zahl", "5"], ["null", "null"], ["leere Liste", []], ["301 Einträge", [...o300, o300[0]]], ["Eintrag ist eine Zahl", [7]], ["Eintrag null", [null]], ["Eintrag ist eine Liste", [[1, 10, -30]]],
  ["n fehlt", [{ lat: 10, lon: -30 }]], ["lat fehlt", [{ n: 1, lon: -30 }]], ["lon fehlt", [{ n: 1, lat: 10 }]], ["ein Feld zu viel", o({ s: 5 })], ["Name dabei", o({ name: "Mia Muster" })], ["anderes Feld statt lon", [{ n: 1, lat: 10, lng: -30 }]],
  ["n als Text", o({ n: "1" })], ["lat als Text", o({ lat: "10.12345" })], ["lon als Text", o({ lon: "geheim" })], ["lat null", o({ lat: null })], ["lon wahr", o({ lon: true })],
  ["n 0", o({ n: 0 })], ["n 301", o({ n: 301 })], ["n negativ", o({ n: -1 })], ["n Kommazahl", o({ n: 1.5 })], ["n 1.0", '[{"n":1.0,"lat":10,"lon":-30}]'], ["n doppelt", [ORTE[0], ORTE[0]]], ["Nummer ohne Stelle", o({ n: 3 })],
  ["lat 90.1", o({ lat: 90.1 })], ["lat -90.1", o({ lat: -90.1 })], ["lon 180.1", o({ lon: 180.1 })], ["lon -180.1", o({ lon: -180.1 })], ["lat riesig", '[{"n":1,"lat":1e400,"lon":-30}]'], ["zweiter Eintrag falsch", [ORTE[0], { n: 2, lat: 95, lon: 0 }]]])
  ok("S5 abgelehnt: " + n, MELD, await fehler(() => speichern(FL, fa, x)));
ok("S5 abgelehnt: gar nichts (SQL null)", MELD, await fehler(() => als(FL, () => q("select public.pruefungs_testfahrt_orte_speichern($1, null)", [fa])))); ok("S5 nichts davon gespeichert", undefined, await zeile(fa));
ok("S5 Grenzen gehen (90, -180)", { ok: true, neu: true }, await speichern(FL, fa, [{ n: 1, lat: 90, lon: -180 }, { n: 2, lat: -90, lon: 180 }]));
ok("S5 300 Orte gehen", [{ ok: true, neu: true }, 300], [await speichern(FL, f300, o300), (await zeile(f300)).length]);

// ---------- S8 von Hand gelöscht ----------
ok("S8 löschen", [true, [], "leer"], [await loeschen(FL, f1), await zeile(f1), await stand(FL, f1)]); ok("S8 nachsenden legt nichts an", [{ ok: true, neu: false }, []], [await speichern(FL, f1), await zeile(f1)]);
const f8 = await fahrt("s1"); ok("S8 löschen, bevor das Handy sendet: danach kommt nichts mehr an", [true, { ok: true, neu: false }, "leer"], [await loeschen(FL, f8), await speichern(FL, f8), await stand(FL, f8)]);
ok("S8 Aufräumen lässt die Sperre stehen, solange die Frist läuft", [0, []], [await aufraeumen(), await zeile(f8)]); ok("S8 Super-Admin löscht, unbekannte Fahrt: false", [true, false], [await loeschen(SA, fa), await loeschen(FL, uid())]);

// ---------- S6 Frist ----------
const f29 = await fahrt("s1", { vor: 29 * TAG }), f30v = await fahrt("s1", { vor: 30 * TAG - 1 }), f30 = await fahrt("s1", { vor: 30 * TAG + 1 }), f30z = await fahrt("s1", { vor: 30 * TAG + 1, erg: "reif" });
for (const id of [f29, f30v, f30, f30z]) await db.exec(`insert into public.pruefungs_testfahrt_orte values ('${id}', '${JSON.stringify(ORTE)}')`);
const alt = await lesen(FL, f30); ok("S6 29 Tage und eine Minute davor: da; 30 Tage und 1 Minute: unsichtbar, Zeile noch vorhanden", ["da", "da", "abgelaufen", [], true], [await stand(FL, f29), await stand(FL, f30v), alt.stand, alt.orte, !!(await zeile(f30))]);
await db.exec("set timezone = 'Europe/Berlin'"); ok("S6 andere Zeitzone der Verbindung ändert nichts", ["da", "abgelaufen"], [await stand(FL, f30v), await stand(FL, f30)]); await db.exec("set timezone = 'UTC'");
ok("S6 Super-Admin sieht Abgelaufenes auch nicht", "abgelaufen", await stand(SA, f30));
ok("S6 Aufräumen löscht genau die zwei abgelaufenen", [2, undefined, undefined, ORTE, ORTE], [await aufraeumen(), await zeile(f30), await zeile(f30z), await zeile(f29), await zeile(f30v)]);
ok("S6 spätes Senden legt nichts an", [{ ok: true, neu: false, grund: "abgelaufen" }, undefined], [await speichern(FL, f30), await zeile(f30)]);
await db.exec(`insert into public.pruefungs_testfahrt_orte values ('${f30}', '${JSON.stringify(ORTE)}')`); const fj = await fahrt("s1"); await speichern(FL, fj); ok("S6 jedes Speichern räumt auf", [undefined, ORTE], [await zeile(f30), await zeile(fj)]);
await frist(5); const f6 = await fahrt("s1", { vor: 6 * TAG }), f4 = await fahrt("s1", { vor: 4 * TAG });
ok("S6 Frist 5: stand, lesen und speichern folgen", [5, "abgelaufen", 5, "abgelaufen", true], [(await standAlt(FL)).ort_tage, await stand(FL, f29), (await lesen(FL, f29)).tage, (await speichern(FL, f6)).grund, (await speichern(FL, f4)).neu]);
ok("S6 Frist 5: Aufräumen folgt (lief beim Speichern mit)", [undefined, undefined, ORTE], [await zeile(f29), await zeile(f30v), await zeile(f4)]);
await frist(0); const fz = await fahrt("s1", { vor: -5 }); await db.exec(`insert into public.pruefungs_testfahrt_orte values ('${fz}', '${JSON.stringify(ORTE)}')`);
ok("S6 Frist 0: alles aus, auch bei vorgehender Uhr", [0, "abgelaufen", "abgelaufen", "abgelaufen", null], [(await standAlt(FL)).ort_tage, await stand(FL, fj), await stand(FL, fz), (await speichern(FL, await fahrt("s1", { vor: -5 }))).grund, (await lesen(FL, fj)).bis]);
await aufraeumen(); ok("S6 Frist 0: beim nächsten Aufräumen ist alles weg", 0, (await q("select count(*)::int n from public.pruefungs_testfahrt_orte"))[0].n); await frist(30);

// ---------- S7 Fahrt oder Schüler weg ----------
const paar = async (sid) => { await schueler(sid); const a = await fahrt(sid, { erg: "reif" }), b = await fahrt(sid); await speichern(FL, a); await speichern(FL, b); return [a, b]; };
const fd = await fahrt("s1"); await speichern(FL, fd); await als(FL, () => q("select public.pruefungs_testfahrt_loeschen($1)", [fd])); ok("S7 Fahrt gelöscht: Orte mit weg", undefined, await zeile(fd));
const [xa, xb] = await paar("x0"); // unbeteiligter Schüler
const da = async (id) => (await q("select count(*)::int n from public.pruefungs_testfahrten where id = $1", [id]))[0].n;
for (const [wer, u] of [["Fahrlehrer", FL], ["Büro", BU]]) {
  const s = (n) => `${n}-${wer}`;
  const [a, b] = await paar(s("del")); ok(`S7 ${wer} löscht den Schüler: klappt, Orte sofort unsichtbar, Nachweis bleibt`, ["kein Fehler", 0, "leer", [], "gesperrt", 1, 0], [await fehler(() => als(u, () => q("delete from public.schueler where id = $1", [s("del")]))), (await q("select count(*)::int n from public.schueler where id = $1", [s("del")]))[0].n, await stand(FL, a), (await lesen(SA, a)).orte, await stand(FL, b), await da(a), await da(b)]);
  ok(`S7 ${wer}: Aufräumen löscht die Orte des Nachweises`, [1, undefined, undefined, { ok: true, neu: false, grund: "schueler_weg" }], [await aufraeumen(), await zeile(a), await zeile(b), await speichern(FL, a)]);
  const [c, d] = await paar(s("mark")); ok(`S7 ${wer} markiert als gelöscht: klappt, sofort unsichtbar`, ["kein Fehler", "leer", "leer"], [await fehler(() => als(u, () => q("update public.schueler set status = 'geloescht' where id = $1", [s("mark")]))), await stand(FL, c), await stand(SA, d)]);
  ok(`S7 ${wer}: Aufräumen und spätes Senden danach`, [2, undefined, "schueler_weg"], [await aufraeumen(), await zeile(c), (await speichern(FL, c)).grund]);
  const [e] = await paar(s("wechsel")); ok(`S7 ${wer}: Fahrschulwechsel klappt, sofort unsichtbar, auch für die neue Fahrschule`, ["kein Fehler", "leer", "leer", "gesperrt"], [await fehler(() => als(u, () => q("update public.schueler set fahrschule_id = $1, fahrlehrer_id = $2 where id = $3", [B, FB, s("wechsel")]))), await stand(FL, e), await stand(SA, e), await stand(FB, e)]);
  ok(`S7 ${wer}: Aufräumen nach dem Wechsel`, [2, undefined, "schueler_weg"], [await aufraeumen(), await zeile(e), (await speichern(FL, e)).grund]);
}
{ const [a, b] = await paar("repl"); await db.exec("set session_replication_role = replica; delete from public.schueler where id = 'repl'; set session_replication_role = origin;");
  ok("S7 Auslöser abgeschaltet (Zurücksetzen einer Sicherung): sofort leer, Aufräumen löscht", ["leer", "leer", 2, undefined], [await stand(FL, a), await stand(FL, b), await aufraeumen(), await zeile(a)]); }
ok("S7 andere Schüler unberührt", [ORTE, ORTE, "da", "da"], [await zeile(xa), await zeile(xb), await stand(FL, xa), await stand(FL, xb)]);

// ---------- S9 Nachweis unberührt, S10 Protokoll ----------
const danach = new Map((await NACHWEIS()).map((x) => [x.id, x.h])); ok("S9 Nachweise vor und nach allem byte-gleich", vorher, vorher.map((x) => ({ id: x.id, h: danach.get(x.id) })));
const BILD = "data:image/jpeg;base64,/9j/4AAQSkZJRg==", t = (m) => new Date(Date.now() - m * 60000).toISOString(), nachweis = (e) => ({ id: uid(), schueler_id: "s1", klasse: "B", beginn: t(60), ende: t(9), dauer_s: 3060, eintraege: e, ergebnis: "reif", fahrzeit_ok: true, fahrten: "ja", unterschrift_lehrer: BILD, unterschrift_schueler: BILD });
const nSenden = async (p) => (await als(FL, () => q("select public.pruefungs_testfahrt_speichern($1::jsonb) r", [JSON.stringify(p)])))[0].r;
ok("S9 Einträge mit lat oder g lehnt der Nachweis weiter ab", [true, true], [/^22023/.test(await fehler(() => nSenden(nachweis([{ ...STELLEN[0], lat: 10 }])))), /^22023/.test(await fehler(() => nSenden(nachweis([{ ...STELLEN[0], g: { p: [10, -30] } }]))))]);
{ const p = nachweis(STELLEN); await nSenden(p); const h = async () => (await q("select md5(t::text) h, eintraege e from public.pruefungs_testfahrten t where id = $1", [p.id]))[0], a = await h(); await speichern(FL, p.id); const b = await h(); await loeschen(FL, p.id);
  ok("S9 echter Weg: Nachweis, Orte, Löschen; der Nachweis bleibt gleich und ohne Ort", [a, a, STELLEN], [b, await h(), a.e]); }
ok("S10 Protokoll ohne Ort und ohne Eintrag zu den Orten", [0, true], [(await q("select count(*)::int n from public.aenderungsprotokoll where tabelle = 'pruefungs_testfahrt_orte' or aenderungsprotokoll::text ~ '10\\.0|-30|\\mlat\\M'"))[0].n, (await q("select count(*)::int n from public.aenderungsprotokoll"))[0].n > 0]);

// ---------- S12 Rückweg ----------
await schalter(false); const bestand = JSON.stringify([await NACHWEIS(), await q("select * from public.schueler order by id"), await q("select * from public.aenderungsprotokoll order by id")]);
ok("S12 Rückweg von Teil 1 geht nicht vorher", true, /Nachweise|depend/.test(await fehler(() => db.exec(RUECK1)))); await db.exec("rollback");
await db.exec(RUECK); await db.exec(RUECK);
ok("S12 Rückweg zweimal: alle Funktionen und Rechte wie vor Teil 5", defsAlt, (await DEFS()).filter((x) => !/w24_ausgenommen/.test(x.f))); ok("S12 Auslöser wie vorher", auslAlt, await AUSL());
ok("S12 Tabelle, Zeitplan und Sicherungs-Ausnahme weg, Fremdes bleibt", [null, ["fremd"], ["kalender_abos", "push_subscriptions"]], [(await q("select to_regclass('public.pruefungs_testfahrt_orte')::text x"))[0].x, (await q("select jobname from cron.job")).map((x) => x.jobname), (await q("select public.w24_ausgenommen() a"))[0].a.slice().sort()]);
ok("S12 Bestand unverändert, stand wie früher", [bestand, altSA], [JSON.stringify([await NACHWEIS(), await q("select * from public.schueler order by id"), await q("select * from public.aenderungsprotokoll order by id")]), await standAlt(SA)]);
ok("S12 wieder einspielbar", { ort_tage: 30, app_darf_lesen: true, anon_false: false, tabelle_zu: true, sicherung_aus: true, zeitplan: true, fuer_alle: false }, pruef(await db.exec(T5)));
const fe = await fahrt("s1", { fl: SA }); await speichern(SA, fe); for (const x of [T1, T2, T3, T4]) await db.exec(x);
ok("S12 Teil 1 bis 4 noch einmal eingespielt: Orte bleiben, ort_tage fehlt der App bis Teil 5", [ORTE, undefined, 30], [await zeile(fe), (await standAlt(SA)).ort_tage, (await db.exec(T5), await standAlt(SA)).ort_tage]);
console.log(`\n${gut} von ${gut + bad} Prüfpunkten grün`); process.exit(bad ? 1 : 0);
