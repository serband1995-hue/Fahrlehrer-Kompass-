// Prüfungstestfahrt Teil 2 (Server): Bestätigung der Leitung, Migration 20261224_t2_01 auf t1_01 in echtem Postgres (PGlite), mit Rückweg.
// Aufruf: NODE_PATH=/tmp/w15-pg/node_modules node scripts/pruefungsreife-sql-test.mjs   (npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17)
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
process.on("unhandledRejection", (e) => { console.log("ABBRUCH: " + String(e && e.message).slice(0, 500)); process.exit(1); });
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const ROOT = fileURLToPath(new URL("..", import.meta.url)), lies = (p) => readFileSync(ROOT + p, "utf8");
const T1 = lies("supabase/migrations/20261224_t1_01_pruefungstestfahrt.sql"), T2 = lies("supabase/migrations/20261224_t2_01_pruefungsreife_bestaetigung.sql"), RUECK = lies("supabase/rueckweg/20261224_t2_01_rueckweg.sql");
let gut = 0, bad = 0;
const sort = (x) => Array.isArray(x) ? x.map(sort) : x && typeof x === "object" && !(x instanceof Date) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sort(x[k])])) : x;
const ok = (n, soll, ist) => { const a = JSON.stringify(sort(soll)), b = JSON.stringify(sort(ist)); if (a === b) { gut++; console.log("ok   " + n); } else { bad++; console.log("FEHLER " + n + " erwartet " + a + " ist " + b); } };
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", P = (n) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const FL = P(1), BU = P(3), LA = P(4), SA = P(5), LB = P(6), LG = P(7);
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
    ('${LB}','${B}','fahrschule_admin',true,'Fremde Leitung'),('${LG}','${A}','fahrschule_admin',false,'Gesperrt');
  insert into public.schueler values ('s1','${A}','${FL}','Mia Muster','aktiv','{"geburtsdatum":"2008-02-01"}'),('s2','${A}','${FL}','Ben Muster','aktiv','{"geburtsdatum":"kaputt"}'),('s3','${A}','${FL}','Ida Muster','aktiv',null);
  insert into public.schueler_vertragsdaten values ('s1','${A}','2008-02-03');
`);
await db.exec(T1); await db.exec(T2); const r = await db.exec(T2);
ok("zweimal einspielbar, Prüf-Abfrage", { tabelle: true, rls: true, regeln: 1, muss_false_sein: false, anon_false: false }, r[r.length - 1].rows[0]);
let nr = 0; const uid = () => `cccccccc-0000-4000-8000-${String(++nr).padStart(12, "0")}`;
const fahrt = async (sid, erg = "reif", vor = 60) => { const id = uid(); await q(`insert into public.pruefungs_testfahrten (id, fahrschule_id, schueler_id, schueler_name, fahrlehrer_id, fahrlehrer_name, klasse, beginn, ende, dauer_s, soll_min, fahrzeit_min, ergebnis, fahrzeit_ok, fahrten, unterschrift_lehrer, unterschrift_schueler)
  select $1, '${A}', id, name, '${FL}', 'Max Beispiel', 'B', now() - make_interval(mins => $3::int), now() - make_interval(mins => $3::int - 52), 3060, 50, 25, $4, true, 'ja', 'x', 'x' from public.schueler where id = $2`, [id, sid, vor, erg]); return id; };
const best = async (u, id, okay = true, st = null) => (await als(u, () => q("select public.pruefungsreife_bestaetigen($1, $2, $3::jsonb) r", [id, okay, st && JSON.stringify(st)])))[0].r;
const nein = (u, ...a) => fehler(() => best(u, ...a)), zieh = async (u, id, g) => (await als(u, () => q("select public.pruefungsreife_zurueckziehen($1, $2) r", [id, g])))[0].r;

const f1 = await fahrt("s1"), ST = { ueberland: [5, 5], autobahn: [4, 4], nacht: [3, 3] };
ok("Schalter aus: Leitung noch nicht", true, /noch nicht freigegeben/.test(await nein(LA, f1)));
const b0 = await best(SA, f1, true, ST); ok("Schalter aus: Super-Admin darf", [true, true], [b0.ok, b0.neu]); ok("… und zurückziehen", true, await zieh(SA, b0.id, "nur eine Probe"));
await db.exec("create or replace function public.pruefungs_testfahrt_fuer_alle() returns boolean language sql immutable as $$ select true $$");
for (const [n, u] of [["Büro", BU], ["Fahrlehrer", FL], ["Leitung einer fremden Fahrschule", LB], ["gesperrte Leitung", LG]]) ok("bestätigen: " + n + " darf nicht", true, /nur die Leitung/.test(await nein(u, f1)));
ok("ohne Anmeldung keine Rechte", true, /permission denied/.test(await fehler(async () => { await db.exec("set role anon"); try { await q("select public.pruefungsreife_bestaetigen(gen_random_uuid(), true)"); } finally { await db.exec("reset role"); } })));
ok("die Hilfsfunktion ist von außen nicht aufrufbar", true, /permission denied/.test(await fehler(() => als(LA, () => q(`select public.pruefungsreife_darf('${A}')`)))));
ok("direkt schreiben geht nicht", true, /permission denied/.test(await fehler(() => als(LA, () => q("update public.pruefungsreife_bestaetigungen set bestaetigt_name = 'x'")))));
ok("ohne „Ausbildung abgeschlossen“ geht es nicht", [true, true], [/abgeschlossen/.test(await nein(LA, f1, false)), /abgeschlossen/.test(await nein(LA, f1, null))]);
for (const [n, s] of [["Text", "x"], ["unbekannte Fahrt", { stadt: [1, 1] }], ["keine Zahlen", { nacht: ["a", 1] }], ["zu viele Werte", { nacht: [1, 1, 1] }]]) ok("Stand der Pflichtfahrten ungültig: " + n, true, /ungültig/.test(await nein(LA, f1, true, s)));
const b1 = await best(LA, f1, true, ST); ok("Leitung bestätigt", true, b1.neu); ok("nochmal: nichts doppelt", { ok: true, id: b1.id, neu: false }, await best(LA, f1, true, ST));
await db.exec(`insert into public.fahrschule_briefkopf values ('${A}','Fahrschule Muster GmbH','Musterweg 1','12345','Musterstadt')`);
const z = async (id) => (await q("select inhalt, bestaetigt_name, zurueck_grund, zurueck_name from public.pruefungsreife_bestaetigungen where id = $1", [id]))[0], i1 = await z(b1.id);
ok("Inhalt vom Server, Geburtsdatum zuerst aus den Vertragsdaten, leere Felder fehlen", ["Mia Muster", "2008-02-03", "B", 51, "Max Beispiel", "Fahrschule Muster", undefined, ST, "Erika Beispiel"], [i1.inhalt.schueler, i1.inhalt.geburtsdatum, i1.inhalt.klasse, i1.inhalt.minuten, i1.inhalt.fahrlehrer, i1.inhalt.fahrschule, i1.inhalt.strasse, i1.inhalt.stand, i1.bestaetigt_name]);
ok("festgeschrieben: ändern geht nicht, auch nicht zusammen mit dem Zurückziehen", [true, true], [/nicht geändert/.test(await fehler(() => q("update public.pruefungsreife_bestaetigungen set bestaetigt_name = 'x' where id = $1", [b1.id]))), /nicht geändert/.test(await fehler(() => q("update public.pruefungsreife_bestaetigungen set inhalt = '{}', zurueck_am = now(), zurueck_name = 'x', zurueck_grund = 'xxx' where id = $1", [b1.id])))]);
const zahl = async (u) => (await als(u, () => q("select count(*)::int n from public.pruefungsreife_bestaetigungen")))[0].n;
ok("lesen: Leitung, Büro, Super-Admin ja; Fahrlehrer und fremde Fahrschule nein", [2, 2, 2, 0, 0], [await zahl(LA), await zahl(BU), await zahl(SA), await zahl(FL), await zahl(LB)]);
ok("zurückziehen: Büro darf nicht", true, /nur die Leitung/.test(await fehler(() => zieh(BU, b1.id, "Irrtum")))); ok("zurückziehen nur mit Grund", true, /Grund/.test(await fehler(() => zieh(LA, b1.id, "  "))));
ok("Leitung zieht zurück, Grund und Name bleiben sichtbar", [true, "Falscher Schüler", "Erika Beispiel"], [await zieh(LA, b1.id, " Falscher Schüler "), (await z(b1.id)).zurueck_grund, (await z(b1.id)).zurueck_name]); ok("zweimal zurückziehen: nichts", false, await zieh(LA, b1.id, "nochmal"));
ok("zurückgezogen bleibt zurückgezogen", true, /nicht geändert/.test(await fehler(() => q("update public.pruefungsreife_bestaetigungen set zurueck_am = null, zurueck_name = null, zurueck_grund = null where id = $1", [b1.id]))));
const b2 = await best(LA, f1, true); ok("danach neu bestätigen: neue Zeile mit neuem Briefkopf", [true, "Fahrschule Muster GmbH", "Musterweg 1", "12345 Musterstadt"], [b2.neu && b2.id !== b1.id, (await z(b2.id)).inhalt.fahrschule, (await z(b2.id)).inhalt.strasse, (await z(b2.id)).inhalt.ort]);
await q("update public.schueler set name = 'Mia Neumann' where id = 's1'"); await zieh(LA, b2.id, "Name geändert"); const b2n = await best(LA, f1); ok("Name kommt frisch aus der Akte: Schreibfehler lässt sich berichtigen", ["Mia Muster", "Mia Neumann"], [(await z(b2.id)).inhalt.schueler, (await z(b2n.id)).inhalt.schueler]);
const r2 = await fahrt("s2", "runde"); ok("„Noch eine Runde“ lässt sich nicht bestätigen", true, /Noch eine Runde/.test(await nein(LA, r2)));
const alt = await fahrt("s3", "reif", 5000), jung = await fahrt("s3", "runde", 100); ok("neuere Testfahrt: die ältere zählt nicht mehr", true, /neuere Testfahrt/.test(await nein(LA, alt)));
await q("delete from public.pruefungs_testfahrten where id = $1", [jung]); const b3 = await best(LA, alt); ok("Geburtsdatum fehlt: geht, Feld fehlt im Inhalt", [true, false], [b3.neu, "geburtsdatum" in (await z(b3.id)).inhalt]);
const f2 = await fahrt("s2"); const b4 = await best(LA, f2); ok("kaputtes Geburtsdatum wird nicht übernommen", false, "geburtsdatum" in (await z(b4.id)).inhalt);
const f3 = await fahrt("s1", "reif", 90); await q("delete from public.pruefungs_testfahrten where id = $1", [f1]); ok("Testfahrt weg (Frist vorbei): Bestätigungen gehen mit", 0, (await q("select count(*)::int n from public.pruefungsreife_bestaetigungen where testfahrt_id = $1", [f1]))[0].n);
await q(`update public.schueler set fahrschule_id = '${B}' where id = 's1'`); ok("nach Fahrschulwechsel nicht mehr", true, /neue Fahrschule/.test(await nein(LA, f3))); ok("unbekannte Testfahrt", true, /gibt es nicht mehr/.test(await nein(LA, uid())));
{ // Frist: ab Ende des Jahres, in dem die Ausbildung fertig war (Testfahrt im Dezember, bestanden im Januar)
  const J = new Date().getFullYear(), F = {}, da = async () => { await q("select public.pruefungs_testfahrten_aufraeumen()"); return (await q("select id from public.pruefungs_testfahrten where id = any($1)", [Object.values(F)])).map((r) => Object.keys(F).find((k) => F[k] === r.id)).sort(); };
  const s = (id, archiv, best) => q("insert into public.schueler (id, fahrschule_id, name, inaktiv_seit, praxis_bestanden_am) values ($1, $2, 'x', $3, $4)", [id, A, archiv, best]); // im Archiv bleibt status „aktiv“ (wie live)
  const f = async (k, sid, ende) => { F[k] = await fahrt(sid); await db.exec("alter table public.pruefungs_testfahrten disable trigger trg_ptf_fest"); await q("update public.pruefungs_testfahrten set beginn = $2::timestamptz - interval '1 hour', ende = $2 where id = $1", [F[k], ende]); await db.exec("alter table public.pruefungs_testfahrten enable trigger trg_ptf_fest"); };
  await s("fa", `${J - 1}-01-10`, `${J - 5}-01-10`); await f("bestandenImJanuar", "fa", `${J - 6}-12-15T10:00:00Z`); await s("fb", `${J - 1}-12-20`, `${J - 6}-12-20`); await f("vorbei", "fb", `${J - 6}-12-15T10:00:00Z`);
  await s("fc", `${J - 6}-12-01`, null); await f("alteFahrt", "fc", `${J - 6}-11-15T10:00:00Z`); await f("spaetereFahrt", "fc", `${J - 5}-02-01T10:00:00Z`); await s("fd", null, null); await f("faehrtNoch", "fd", `${J - 9}-02-01T10:00:00Z`);
  await s("fe", `${J - 6}-03-01`, null); await f("ohneDatum", "fe", `${J - 6}-02-01T10:00:00Z`); await s("fe2", `${J - 6}-03-01`, null); await f("silvester", "fe2", `${J - 6}-12-31T23:30:00Z`);
  await s("ff", `${J - 5}-02-01`, null); await f("abgebrochen", "ff", `${J - 6}-12-01T10:00:00Z`); await s("fg", null, null); await f("bestaetigtSpaeter", "fg", `${J - 6}-12-01T10:00:00Z`); await best(LA, F.bestaetigtSpaeter); await q("update public.schueler set inaktiv_seit = $1 where id = 'fg'", [`${J - 6}-12-05`]);
  await s("fh", `${J - 5}-02-01`, `${J - 12}-05-05`); await f("zweiteKlasse", "fh", `${J - 6}-12-10T10:00:00Z`); // früher B bestanden, dann neue Klasse, ohne Prüfung ins Archiv
  ok("Frist zählt ab dem Ende der Ausbildung, nicht ab der Testfahrt; danach ist alles weg", ["abgebrochen", "alteFahrt", "bestaetigtSpaeter", "bestandenImJanuar", "faehrtNoch", "silvester", "spaetereFahrt", "zweiteKlasse"], await da());
  ok("Aufräumen darf weiter kein Konto selbst starten", true, /permission denied/.test(await fehler(() => als(SA, () => q("select public.pruefungs_testfahrten_aufraeumen()")))));
}
ok("Rückweg bricht ab, solange es Bestätigungen gibt", true, /Bestätigungen/.test(await fehler(() => db.exec(RUECK)))); await db.exec("rollback"); await db.exec("delete from public.pruefungsreife_bestaetigungen"); await db.exec(RUECK);
ok("Rückweg räumt alles weg, Teil 1 bleibt", { t: null, f: 0, t1: true }, (await q("select to_regclass('public.pruefungsreife_bestaetigungen')::text t, (select count(*)::int from pg_proc where proname like 'pruefungsreife_%') f, to_regclass('public.pruefungs_testfahrten') is not null t1"))[0]); await db.exec(T2); ok("danach wieder einspielbar", 0, (await q("select count(*)::int n from public.pruefungsreife_bestaetigungen"))[0].n);
console.log(`\n${gut} von ${gut + bad} Prüfpunkten grün`); process.exit(bad ? 1 : 0);
