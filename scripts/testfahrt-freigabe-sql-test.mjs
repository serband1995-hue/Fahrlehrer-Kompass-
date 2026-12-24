// Prüfungstestfahrt Teil 3 (Server): Stand der Leitung für den Fahrlehrer, Ende der Ausbildung am Nachweis. Migration 20261224_t3_01 auf t1_01 und t2_01 in echtem Postgres (PGlite), mit Rückweg.
// Aufruf: NODE_PATH=/tmp/w15-pg/node_modules node scripts/testfahrt-freigabe-sql-test.mjs   (npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17)
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
process.on("unhandledRejection", (e) => { console.log("ABBRUCH: " + String(e && e.message).slice(0, 500)); process.exit(1); });
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const ROOT = fileURLToPath(new URL("..", import.meta.url)), lies = (p) => readFileSync(ROOT + p, "utf8");
const T1 = lies("supabase/migrations/20261224_t1_01_pruefungstestfahrt.sql"), T2 = lies("supabase/migrations/20261224_t2_01_pruefungsreife_bestaetigung.sql"), RUECK = lies("supabase/rueckweg/20261224_t2_01_rueckweg.sql"), T3 = lies("supabase/migrations/20261224_t3_01_testfahrt_freigabe.sql"), RUECK3 = lies("supabase/rueckweg/20261224_t3_01_rueckweg.sql");
let gut = 0, bad = 0;
const sort = (x) => Array.isArray(x) ? x.map(sort) : x && typeof x === "object" && !(x instanceof Date) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sort(x[k])])) : x;
const ok = (n, soll, ist) => { const a = JSON.stringify(sort(soll)), b = JSON.stringify(sort(ist)); if (a === b) { gut++; console.log("ok   " + n); } else { bad++; console.log("FEHLER " + n + " erwartet " + a + " ist " + b); } };
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", P = (n) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const FL = P(1), BU = P(3), LA = P(4), SA = P(5), LB = P(6), LG = P(7), VT = P(8), FB = P(9);
const db = new PGlite(), q = async (s, p) => (await db.query(s, p)).rows;
const als = async (u, fn) => { await db.exec(`set test.uid = '${u}'; set role authenticated;`); try { return await fn(); } finally { await db.exec("reset role; set test.uid = ''"); } };
const fehler = async (fn) => { try { await fn(); return "kein Fehler"; } catch (x) { return String(x.message); } };
await db.exec(`
  create role anon; create role authenticated; create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to authenticated, anon;
  create table public.fahrschulen (id uuid primary key, name text);
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true, name text);
  create table public.schueler (id text primary key, fahrschule_id uuid, fahrlehrer_id uuid, name text, status text default 'aktiv', ausbildung jsonb, praxis_bestanden_am date, inaktiv_seit date);
  create table public.schueler_vertragsdaten (schueler_id text primary key, fahrschule_id uuid, geburtsdatum date);
  create table public.fahrschule_briefkopf (fahrschule_id uuid primary key, name text default '', strasse text default '', plz text default '', ort text default '');
  create table public.aenderungsprotokoll (id bigint generated always as identity, fahrschule_id uuid, tabelle text, datensatz_id text, feld text, geaendert_von uuid, grund text);
  create function public.is_super_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin') $$;
  create function public.zm_darf(fs uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles p where p.id = auth.uid() and p.aktiv and (p.rolle = 'super_admin' or (p.fahrschule_id = fs and p.rolle in ('buero', 'fahrschule_admin')))) $$;
  insert into public.fahrschulen values ('${A}','Fahrschule Muster'),('${B}','Fremd');
  insert into public.profiles values ('${FL}','${A}','fahrlehrer',true,'Max Beispiel'),('${BU}','${A}','buero',true,'Büro'),('${LA}','${A}','fahrschule_admin',true,'Erika Beispiel'),('${SA}','${A}','super_admin',true,'Betrieb'),
    ('${LB}','${B}','fahrschule_admin',true,'Fremde Leitung'),('${LG}','${A}','fahrschule_admin',false,'Gesperrt'),('${VT}','${A}','fahrlehrer',true,'Vera Vertretung'),('${FB}','${B}','fahrlehrer',true,'Fremder Lehrer');
  insert into public.schueler values ('s1','${A}','${FL}','Mia Muster','aktiv','{"geburtsdatum":"2008-02-01"}'),('s2','${A}','${FL}','Ben Muster','aktiv','{"geburtsdatum":"kaputt"}'),('s3','${A}','${FL}','Ida Muster','aktiv',null);
  insert into public.schueler_vertragsdaten values ('s1','${A}','2008-02-03');
`);

await db.exec(T1); ok("ohne Teil 2 bricht Teil 3 ab", true, /zuerst 20261224_t1_01 und 20261224_t2_01/.test(await fehler(() => db.exec(T3)))); await db.exec("rollback"); await db.exec(T2);
let nr = 0; const uid = () => `cccccccc-0000-4000-8000-${String(++nr).padStart(12, "0")}`;
const fahrt = async (sid, erg = "reif", vor = 60) => { const id = uid(); await q(`insert into public.pruefungs_testfahrten (id, fahrschule_id, schueler_id, schueler_name, fahrlehrer_id, fahrlehrer_name, klasse, beginn, ende, dauer_s, soll_min, fahrzeit_min, ergebnis, fahrzeit_ok, fahrten, unterschrift_lehrer, unterschrift_schueler)
  select $1, '${A}', id, name, '${FL}', 'Max Beispiel', 'B', now() - make_interval(mins => $3::int), now() - make_interval(mins => $3::int - 52), 3060, 50, 25, $4, true, 'ja', 'x', 'x' from public.schueler where id = $2`, [id, sid, vor, erg]); return id; };
const best = async (u, id, okay = true, st = null) => (await als(u, () => q("select public.pruefungsreife_bestaetigen($1, $2, $3::jsonb) r", [id, okay, st && JSON.stringify(st)])))[0].r;
const nein = (u, ...a) => fehler(() => best(u, ...a)), zieh = async (u, id, g) => (await als(u, () => q("select public.pruefungsreife_zurueckziehen($1, $2) r", [id, g])))[0].r;


await db.exec("create or replace function public.pruefungs_testfahrt_fuer_alle() returns boolean language sql immutable as $$ select true $$");
const vorher = await fahrt("s3"); await q("delete from public.schueler where id = 's3'"); // Akte schon vor T3 weg
await db.exec(T3); const r = await db.exec(T3); ok("zweimal einspielbar", { spalte: true, app_darf: true, anon_false: false, ausloeser: 2, muss_false_sein: false }, r[r.length - 1].rows[0]);
const heute = (await q("select (now() at time zone 'Europe/Berlin')::date::text d"))[0].d, ende = async (id) => ((await q("select ausbildung_ende::text d from public.pruefungs_testfahrten where id = $1", [id]))[0] || { d: "weg" }).d;
await q("select public.pruefungs_testfahrten_aufraeumen()"); ok("Altfall: nachts heute eingetragen", heute, await ende(vorher)); ok("Schalter bleibt, wie er war", true, (await q("select public.pruefungs_testfahrt_fuer_alle() a"))[0].a);
const stand = async (u, s = "s1") => (await als(u, () => q("select * from public.pruefungsreife_stand($1)", [s])));
const f1 = await fahrt("s1", "reif", 200);
ok("Fahrlehrer: offen", ["offen", true, null], (await stand(FL)).map((x) => [x.stand, x.laufend, x.grund])[0]);
ok("nur die fünf Felder", "am,grund,laufend,stand,testfahrt_id", Object.keys((await stand(FL))[0]).sort().join());
const b1 = await best(LA, f1); ok("bestätigt", "bestaetigt", (await stand(FL))[0].stand);
ok("Vertretung ohne eigene Fahrt, fremd, gesperrt: nichts", [0, 0, 0, 0], [(await stand(VT)).length, (await stand(FB)).length, (await stand(LB)).length, (await stand(LG)).length]);
ok("Büro, Leitung, Super-Admin: ja", [1, 1, 1], [(await stand(BU)).length, (await stand(LA)).length, (await stand(SA)).length]);
ok("Tabelle selbst bleibt für den Fahrlehrer zu", 0, (await als(FL, () => q("select count(*)::int n from public.pruefungsreife_bestaetigungen")))[0].n);
ok("ohne Anmeldung zu", true, /permission denied/.test(await fehler(async () => { await db.exec("set role anon"); try { await q("select * from public.pruefungsreife_stand('s1')"); } finally { await db.exec("reset role"); } })));
await zieh(LA, b1.id, "Falscher Schüler"); ok("zurückgezogen mit Grund", ["zurueck", "Falscher Schüler"], (await stand(FL)).map((x) => [x.stand, x.grund])[0]);
const b2 = await best(LA, f1); ok("wieder bestätigt gewinnt, alter Grund weg", ["bestaetigt", null], (await stand(FL)).map((x) => [x.stand, x.grund])[0]);
// Vertretung fährt eine, danach fährt der Stammlehrer
const fv = await fahrt("s1", "reif", 150); await db.exec("alter table public.pruefungs_testfahrten disable trigger trg_ptf_fest"); await q("update public.pruefungs_testfahrten set fahrlehrer_id = $1 where id = $2", [VT, fv]); await db.exec("alter table public.pruefungs_testfahrten enable trigger trg_ptf_fest");
await fahrt("s1", "runde", 60); const v = await stand(VT); ok("Vertretung: nur die eigene", [1, fv], [v.length, v[0].testfahrt_id]);
ok("Archiv: nicht mehr offen", null, (await q("update public.schueler set inaktiv_seit = current_date where id = 's1'"), (await stand(FL)).find((x) => x.testfahrt_id === fv).stand)); await q("update public.schueler set inaktiv_seit = null where id = 's1'");
ok("fest bleibt fest", [true, true, true], [/nicht mehr geändert/.test(await fehler(() => q("update public.pruefungs_testfahrten set klasse = 'BE', ausbildung_ende = current_date where id = $1", [f1]))), /nicht mehr geändert/.test(await fehler(() => q("update public.pruefungs_testfahrten set ausbildung_ende = null where id = $1", [f1]))), /nicht mehr geändert/.test(await fehler(() => q("update public.pruefungs_testfahrten set ausbildung_ende = '2020-01-01' where id = $1", [vorher])))]);
ok("kein Konto darf das Datum setzen", true, /permission denied/.test(await fehler(() => als(SA, () => q("update public.pruefungs_testfahrten set ausbildung_ende = current_date")))));
{ const J = new Date().getFullYear(), F = {}, da = async () => { await q("select public.pruefungs_testfahrten_aufraeumen()"); return (await q("select id from public.pruefungs_testfahrten where id = any($1)", [Object.values(F)])).map((r) => Object.keys(F).find((k) => F[k] === r.id)).sort(); };
  const s = (id, archiv, best) => q("insert into public.schueler (id, fahrschule_id, name, inaktiv_seit, praxis_bestanden_am) values ($1, $2, 'x', $3, $4)", [id, A, archiv, best]);
  const roh = async (fn) => { await db.exec("alter table public.pruefungs_testfahrten disable trigger trg_ptf_fest"); await fn(); await db.exec("alter table public.pruefungs_testfahrten enable trigger trg_ptf_fest"); };
  const f = async (k, sid, e, erg) => { F[k] = await fahrt(sid, erg); await roh(() => q("update public.pruefungs_testfahrten set beginn = $2::timestamptz - interval '1 hour', ende = $2 where id = $1", [F[k], e])); };
  const D = `${J - 6}-12-15T10:00:00Z`;
  await s("a", `${J - 1}-01-10`, `${J - 5}-01-10`); await f("geloescht_bestandenJanuar", "a", D); await q("delete from public.schueler where id = 'a'");
  await s("b", `${J - 6}-12-20`, `${J - 6}-12-18`); await f("geloescht_vorbei", "b", D); await q("delete from public.schueler where id = 'b'");
  await s("c", null, null); await f("geloescht_ohneDatum", "c", D); await q("delete from public.schueler where id = 'c'");
  await s("d", `${J - 5}-02-01`, null); await f("wechsel_archivFebruar", "d", D); await q("update public.schueler set fahrschule_id = $1, inaktiv_seit = null where id = 'd'", [B]);
  await s("e", `${J - 6}-12-20`, null); await f("wechsel_vorbei_dortAktiv", "e", D); await q("update public.schueler set fahrschule_id = $1, inaktiv_seit = null where id = 'e'", [B]);
  await s("g", null, null); await f("weich_ohneDatum", "g", D); await f("weich_runde", "g", D, "runde"); await q("update public.schueler set status = 'geloescht' where id = 'g'");
  await s("h", `${J - 6}-12-20`, null); await f("weich_dann_hart", "h", D); await q("update public.schueler set status = 'geloescht' where id = 'h'"); await q("delete from public.schueler where id = 'h'");
  await s("i", null, null); await f("wechsel_runde", "i", D, "runde"); await q("update public.schueler set fahrschule_id = $1 where id = 'i'", [B]);
  await s("j", null, null); await f("reset_ohneAusloeser", "j", D); await db.exec("alter table public.schueler disable trigger user"); await q("delete from public.schueler where id = 'j'"); await db.exec("alter table public.schueler enable trigger user");
  await s("k", null, null); await f("speichern_ohneWechsel", "k", new Date().toISOString()); await q("update public.schueler set status = 'aktiv', fahrschule_id = $1, name = 'y' where id = 'k'", [A]);
  ok("Werte", [`${J - 5}-01-10`, `${J - 6}-12-18`, heute, `${J - 5}-02-01`, `${J - 6}-12-20`, heute, `${J - 6}-12-20`, null, null], await Promise.all(["geloescht_bestandenJanuar", "geloescht_vorbei", "geloescht_ohneDatum", "wechsel_archivFebruar", "wechsel_vorbei_dortAktiv", "weich_ohneDatum", "weich_dann_hart", "reset_ohneAusloeser", "speichern_ohneWechsel"].map((k) => ende(F[k]))));
  ok("Aufräumen", ["geloescht_bestandenJanuar", "geloescht_ohneDatum", "reset_ohneAusloeser", "speichern_ohneWechsel", "wechsel_archivFebruar", "wechsel_runde", "weich_ohneDatum", "weich_runde"], await da());
  await roh(() => q("update public.pruefungs_testfahrten set ausbildung_ende = current_date - 31 where id = any($1)", [[F.weich_runde, F.wechsel_runde]])); const n = await da(); ok("„Noch eine Runde“ ohne Akte: nach 30 Tagen weg", false, n.includes("weich_runde") || n.includes("wechsel_runde"));
}
{ const x = await fahrt("s2"), b = await best(LA, x); await q(`update public.schueler set fahrschule_id = '${B}' where id = 's2'`); ok("nach Wechsel: alte Leitung sieht und zieht zurück, neue nicht", [1, 0, true], [(await als(LA, () => q("select id from public.pruefungs_testfahrten where id = $1", [x]))).length, (await als(LB, () => q("select id from public.pruefungs_testfahrten where id = $1", [x]))).length, await zieh(LA, b.id, "Wechsel")]); ok("alter Fahrlehrer: eigene Fahrt noch lesbar", 1, (await stand(FL, "s2")).length); }
{ await db.exec(T1); ok("T1 allein nochmal: Schüler speichern und löschen klemmt nicht", ["kein Fehler", "kein Fehler"], [await fehler(() => q("update public.schueler set status = 'geloescht' where id = 'k'")), await fehler(() => q("delete from public.schueler where id = 'k'"))]); await db.exec(T2); await db.exec(T3); }
{ // „Noch eine Runde“, die eine Bestätigung aufhebt, bleibt; sonst wäre die alte Bestätigung wieder druckbar
  await db.exec("create or replace function public.pruefungs_testfahrt_fuer_alle() returns boolean language sql immutable as $$ select true $$"); // T1 oben hat den Schalter wieder ausgemacht
  const neu = async (sid) => { await q("insert into public.schueler (id, fahrschule_id, name) values ($1, $2, 'x')", [sid, A]); const a = await fahrt(sid, "reif", 300), b = await best(LA, a), r = await fahrt(sid, "runde", 100); return { a, b, r }; };
  const da = async (id) => (await q("select count(*)::int n from public.pruefungs_testfahrten where id = $1", [id]))[0].n, alt = (id) => db.exec(`alter table public.pruefungs_testfahrten disable trigger trg_ptf_fest; update public.pruefungs_testfahrten set ausbildung_ende = current_date - 40 where id = '${id}'; alter table public.pruefungs_testfahrten enable trigger trg_ptf_fest;`), auf = () => q("select public.pruefungs_testfahrten_aufraeumen()");
  const vonHand = await neu("u0"), hand = (id) => fehler(() => als(FL, () => q("select public.pruefungs_testfahrt_loeschen($1)", [id])));
  ok("von Hand: aufhebende Runde lässt sich nicht löschen, die Bestätigung lebt nicht wieder auf", [true, 1], [/hebt eine Bestätigung der Leitung auf/.test(await hand(vonHand.r)), await da(vonHand.r)]);
  await zieh(LA, vonHand.b.id, "Irrtum"); ok("nach dem Zurückziehen geht es", ["kein Fehler", 0], [await hand(vonHand.r), await da(vonHand.r)]); const frei = await fahrt("u0", "runde", 50); ok("Runde ohne Bestätigung davor: löschen wie bisher", "kein Fehler", await hand(frei));
  await q("insert into public.schueler (id, fahrschule_id, name, inaktiv_seit) values ('u9', $1, 'x', current_date - 60)", [A]); const spaet = await fahrt("u9", "runde"); await q("update public.schueler set status = 'geloescht' where id = 'u9'"); await auf(); ok("lange im Archiv, heute gelöscht: Runde bleibt 30 Tage ab dem Löschen", [heute, 1], [await ende(spaet), await da(spaet)]);
  { // gelöscht, zurückgeholt, wieder gelöscht
    await q("insert into public.schueler (id, fahrschule_id, name) values ('v1', $1, 'x')", [A]); const r = await fahrt("v1", "runde"), st = (x) => q("update public.schueler set status = $1 where id = 'v1'", [x]); await st("geloescht"); await alt(r); await st("aktiv"); await st("geloescht"); await auf(); ok("zurückgeholt und wieder gelöscht: 30 Tage zählen neu", [heute, 1], [await ende(r), await da(r)]);
    await st("geloescht"); await q("delete from public.schueler where id = 'v1'"); ok("ganz gelöscht: weg", 0, await da(r)); }
  { const J = new Date().getFullYear(), v = await neu("v2"); await db.exec("alter table public.pruefungs_testfahrten disable trigger trg_ptf_fest"); await q("update public.pruefungs_testfahrten set beginn = beginn - interval '9 years', ende = ende - interval '9 years', ausbildung_ende = $2 where id = $1", [v.r, `${J - 9}-01-01`]); await q("update public.pruefungs_testfahrten set beginn = beginn - interval '9 years 5 days', ende = ende - interval '9 years 5 days' where id = $1", [v.a]); await db.exec("alter table public.pruefungs_testfahrten enable trigger trg_ptf_fest");
    await q("update public.schueler set inaktiv_seit = $1 where id = 'v2'", [`${J - 9}-02-01`]); await db.exec("alter table public.pruefungsreife_bestaetigungen disable trigger user"); await q("update public.pruefungsreife_bestaetigungen set bestaetigt_am = now() - interval '9 years' where id = $1", [v.b.id]); await db.exec("alter table public.pruefungsreife_bestaetigungen enable trigger user");
    await auf(); const n1 = [await da(v.a), await da(v.r)]; await auf(); ok("Frist vorbei: erst der Nachweis, dann die Runde, die ihn aufhebt", [[0, 1], [0, 0]], [n1, [await da(v.a), await da(v.r)]]); }
  { await q("insert into public.schueler (id, fahrschule_id, name, praxis_bestanden_am) values ('v3', $1, 'x', '2206-05-01')", [A]); const t = await fahrt("v3"); await q("update public.schueler set status = 'geloescht' where id = 'v3'"); ok("Tippfehler im Prüfungsdatum (2206): höchstens heute", heute, await ende(t)); }
  const h = await neu("u1"); await q("delete from public.schueler where id = 'u1'"); await auf(); ok("ganz gelöscht: aufhebende Runde bleibt", 1, await da(h.r));
  const w = await neu("u2"); await q("update public.schueler set status = 'geloescht' where id = 'u2'"); await alt(w.r); await auf(); ok("markiert, nach 40 Tagen: aufhebende Runde bleibt", 1, await da(w.r));
  await zieh(LA, w.b.id, "Irrtum"); await auf(); ok("Bestätigung zurückgezogen: Runde geht", 0, await da(w.r));
  ok("Aufräumen hinterlässt eine Spur ohne Inhalte", [{ feld: "endgueltig_geloescht", grund: "Aufbewahrung vorbei", alt: null }], (await q("select feld, grund, null as alt from public.aenderungsprotokoll where datensatz_id = $1", [w.r])));
  const ohne = await neu("u3"); await zieh(LA, ohne.b.id, "Irrtum"); await q("delete from public.schueler where id = 'u3'"); ok("ganz gelöscht ohne gültige Bestätigung: Runde sofort weg", 0, await da(ohne.r));
  await q("insert into public.schueler (id, fahrschule_id, name, praxis_bestanden_am, fahrlehrer_id) values ('u4', $1, 'x', current_date, $2)", [A, FL]); const p = await fahrt("u4"); const bp = await best(LA, p); await zieh(LA, bp.id, "Irrtum"); ok("bestanden und zurückgezogen: nicht mehr laufend", ["zurueck", false], (await stand(FL, "u4")).map((x) => [x.stand, x.laufend])[0]);
}
ok("Rückweg von Teil 2 bricht ab, solange Teil 3 da ist", true, /Zuerst den Rückweg von Teil 3/.test(await fehler(() => db.exec(RUECK)))); await db.exec("rollback");
ok("Rückweg bricht ab, solange Enden gemerkt sind", true, /Stufe 1 ist erledigt.*gemerkte Ende/.test(await fehler(() => db.exec(RUECK3)))); await db.exec("rollback");
ok("Stufe 1 ist trotzdem gelaufen, das Aufräumen mit Frist bleibt", { f: null, a: 1, spalte: 1 }, (await q("select to_regprocedure('public.pruefungsreife_stand(text)')::text f, (select count(*)::int from pg_trigger where tgrelid = 'public.schueler'::regclass and tgname like 'trg_ptf%') a, (select count(*)::int from information_schema.columns where column_name = 'ausbildung_ende') spalte"))[0]);
await db.exec("delete from public.pruefungs_testfahrten"); await db.exec(RUECK3); const def = (n) => q("select pg_get_functiondef(oid) d from pg_proc where proname = $1", [n]).then((r) => r[0].d), n1 = await Promise.all(["pruefungs_testfahrt_loeschen", "pruefungs_testfahrt_fest", "pruefungs_testfahrt_schueler_weg", "pruefungs_testfahrten_aufraeumen"].map(def)); await db.exec(T1); await db.exec(T2);
ok("Rückweg = genau Teil 2", n1, await Promise.all(["pruefungs_testfahrt_loeschen", "pruefungs_testfahrt_fest", "pruefungs_testfahrt_schueler_weg", "pruefungs_testfahrten_aufraeumen"].map(def))); await db.exec(RUECK); ok("danach geht auch der Rückweg von Teil 2, nichts bleibt", 0, (await q("select count(*)::int n from pg_proc where proname like 'pruefungsreife_%'"))[0].n);
console.log(`\n${gut} von ${gut + bad} Prüfpunkten grün`); process.exit(bad ? 1 : 0);
