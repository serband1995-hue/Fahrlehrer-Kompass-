// Prüfungstestfahrt Teil 1 (Server): Migration 20261224_t1_01 in echtem Postgres (PGlite), mit Rückweg.
// Prüft: Schalter (nur Super-Admin), Rechte je Rolle, Dauer und Pflichtangaben, nichts doppelt, fest nach dem Speichern, Löschen und Aufbewahrung.
// Aufruf: npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/pruefungstestfahrt-sql-test.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
process.on("unhandledRejection", (e) => { console.log("ABBRUCH: " + String(e && e.message).slice(0, 500)); process.exit(1); });
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const ROOT = fileURLToPath(new URL("..", import.meta.url)), lies = (p) => readFileSync(ROOT + p, "utf8");
const MIG = lies("supabase/migrations/20261224_t1_01_pruefungstestfahrt.sql"), RUECK = lies("supabase/rueckweg/20261224_t1_01_rueckweg.sql");
let gut = 0, bad = 0;
const sortiert = (x) => Array.isArray(x) ? x.map(sortiert) : x && typeof x === "object" && !(x instanceof Date) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sortiert(x[k])])) : x;
const ok = (n, soll, ist) => { const a = JSON.stringify(sortiert(soll)), b = JSON.stringify(sortiert(ist)); if (a === b) { gut++; console.log("ok   " + n); } else { bad++; console.log("FEHLER " + n + " erwartet " + a + " ist " + b); } };
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", P = (n) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const FL = P(1), FL2 = P(2), BU = P(3), LA = P(4), SA = P(5), FB = P(6), GESP = P(7);
const db = new PGlite(), q = async (s, p) => (await db.query(s, p)).rows;
const als = async (u, fn) => { await db.exec(`set test.uid = '${u}'; set role authenticated;`); try { return await fn(); } finally { await db.exec("reset role; set test.uid = ''"); } };
const fehler = async (fn) => { try { await fn(); return "kein Fehler"; } catch (x) { return String(x.message); } };
await db.exec(`
  create role anon; create role authenticated; create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to authenticated, anon;
  create table public.fahrschulen (id uuid primary key, name text);
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true, name text);
  create table public.schueler (id text primary key, fahrschule_id uuid, fahrlehrer_id uuid, name text, status text default 'aktiv');
  create table public.aenderungsprotokoll (id bigint generated always as identity, fahrschule_id uuid, tabelle text, datensatz_id text, feld text, geaendert_von uuid, grund text);
  create function public.is_super_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin') $$;
  create function public.zm_darf(fs uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles p where p.id = auth.uid() and p.aktiv and (p.rolle = 'super_admin' or (p.fahrschule_id = fs and p.rolle in ('buero', 'fahrschule_admin')))) $$;
  insert into public.fahrschulen values ('${A}','Muster'),('${B}','Fremd');
  insert into public.profiles values ('${FL}','${A}','fahrlehrer',true,'Max Beispiel'),('${FL2}','${A}','fahrlehrer',true,'Eva Beispiel'),('${BU}','${A}','buero',true,'Büro'),('${LA}','${A}','fahrschule_admin',true,'Leitung'),
    ('${SA}','${A}','super_admin',true,'Betrieb'),('${FB}','${B}','fahrlehrer',true,'Fremd'),('${GESP}','${A}','fahrlehrer',false,'Gesperrt');
  insert into public.schueler values ('s1','${A}','${FL}','Mia Muster'),('s2','${A}','${SA}','Ben Muster'),('s3','${B}','${FB}','Fremde Person');
`);
await db.exec(MIG); const r = await db.exec(MIG);
ok("zweimal einspielbar, Prüf-Abfrage", { tabelle: true, rls: true, regeln: 1, muss_false_sein: false, anon_false: false, fuer_alle: false }, r[r.length - 1].rows[0]);

const BILD = "data:image/jpeg;base64,/9j/4AAQSkZJRg==", vor = (min) => new Date(Date.now() - min * 60000).toISOString();
let nr = 0; const uid = () => `cccccccc-0000-4000-8000-${String(++nr).padStart(12, "0")}`;
const fahrt = (x = {}) => ({ id: uid(), schueler_id: "s1", klasse: "B", beginn: vor(60), ende: vor(9), dauer_s: 3060, eintraege: [{ s: 120, k: "beo" }, { s: 600, k: "pos", e: true }, { s: 700, k: "gut" }, { s: 900, k: "stop" }], ergebnis: "runde", ...x });
const reif = (x = {}) => fahrt({ ergebnis: "reif", fahrzeit_ok: true, fahrten: "ja", unterschrift_lehrer: BILD, unterschrift_schueler: BILD, ...x });
const senden = async (u, p) => (await als(u, () => q("select public.pruefungs_testfahrt_speichern($1::jsonb) r", [JSON.stringify(p)])))[0].r;
const nein = (u, p) => fehler(() => senden(u, p));
const stand = async (u) => (await als(u, () => q("select public.pruefungs_testfahrt_stand() r")))[0].r;

// ---- Schalter aus: nur Super-Admin
ok("Schalter aus: Fahrlehrer sieht nichts", false, (await stand(FL)).an);
ok("Schalter aus: Super-Admin darf", { an: true, jahre: 5, regeln: { B: { gesamt: 50, fahrzeit: 25 }, BE: { gesamt: 50, fahrzeit: 25 } } }, await stand(SA));
ok("Schalter aus: Fahrlehrer kann nicht speichern", true, /noch nicht freigegeben/.test(await nein(FL, fahrt())));
const s0 = fahrt({ schueler_id: "s2" }); ok("Super-Admin speichert", { ok: true, id: s0.id, neu: true }, await senden(SA, s0));

// ---- Schalter an
await db.exec("create or replace function public.pruefungs_testfahrt_fuer_alle() returns boolean language sql immutable as $$ select true $$");
const f1 = fahrt(); ok("Fahrlehrer speichert „Noch eine Runde“", true, (await senden(FL, f1)).neu);
ok("nochmal gesendet: nichts doppelt", { ok: true, id: f1.id, neu: false }, await senden(FL, f1));
ok("gleiche Kennung von jemand anderem: abgelehnt", true, /gibt es schon/.test(await nein(FL2, f1)));
const n1 = (await q("select schueler_name, fahrlehrer_name, soll_min, fahrzeit_min, fahrschule_id, unterschrift_lehrer from public.pruefungs_testfahrten where id = $1", [f1.id]))[0];
ok("Namen, Fahrschule und Regel kommen vom Server", { schueler_name: "Mia Muster", fahrlehrer_name: "Max Beispiel", soll_min: 50, fahrzeit_min: 25, fahrschule_id: A, unterschrift_lehrer: null }, n1);
const v = fahrt(); ok("Vertretung: Kollege derselben Fahrschule darf", true, (await senden(FL2, v)).neu);
for (const [n, u] of [["Büro", BU], ["gesperrtes Konto", GESP]]) ok(n + " speichert keine Testfahrt", true, /nur der Fahrlehrer/.test(await nein(u, fahrt())));
ok("fremde Fahrschule: abgelehnt", true, /nicht zu deiner Fahrschule/.test(await nein(FB, fahrt())));
ok("Schüler gibt es nicht mehr", true, /noch\) nicht/.test(await nein(FL, fahrt({ schueler_id: "weg" }))));
ok("nicht angemeldet: keine Rechte", true, /permission denied/.test(await fehler(async () => { await db.exec("set role anon"); try { await q("select public.pruefungs_testfahrt_speichern('{}')"); } finally { await db.exec("reset role"); } })));
ok("direkt schreiben geht nicht", true, /permission denied/.test(await fehler(() => als(FL, () => q("insert into public.pruefungs_testfahrten (id) values (gen_random_uuid())")))));

// ---- Angaben
for (const [n, p, m] of [
  ["Klasse ohne Regel", fahrt({ klasse: "A" }), /Klasse/], ["Klasse fehlt", fahrt({ klasse: undefined }), /Klasse/], ["Ende vor Beginn", fahrt({ ende: vor(70) }), /Uhrzeit/], ["Ende in der Zukunft", fahrt({ ende: vor(-60) }), /Uhrzeit/],
  ["Dauer länger als die Spanne", fahrt({ dauer_s: 9000 }), /Uhrzeit/], ["kaputte Kennung", fahrt({ id: "x" }), /vollständig/], ["Ergebnis fehlt", fahrt({ ergebnis: null }), /vollständig/], ["unbekannter Bereich", fahrt({ eintraege: [{ s: 1, k: "xyz" }] }), /Einträge/],
  ["unbekanntes Feld (z. B. Ort)", fahrt({ eintraege: [{ s: 1, k: "beo", lat: 50 }] }), /Einträge/], ["Sekunde außerhalb", fahrt({ eintraege: [{ s: 99999, k: "beo" }] }), /Einträge/], ["Lob mit Schwere", fahrt({ eintraege: [{ s: 1, k: "gut", e: true }] }), /Einträge/],
  ["Einträge als Text", fahrt({ eintraege: "x" }), /Einträge/],
  ["reif: zu kurz gefahren", reif({ dauer_s: 2999 }), /mindestens 50 Minuten/], ["reif: Fahrzeit nicht bestätigt", reif({ fahrzeit_ok: false }), /reine Fahrzeit/], ["reif: Fahrzeit als Text", reif({ fahrzeit_ok: "true" }), /reine Fahrzeit/],
  ["reif: Pflichtfahrten nicht bestätigt", reif({ fahrten: null }), /Überland/], ["reif: Unterschrift Schüler fehlt", reif({ unterschrift_schueler: "" }), /Unterschrift/], ["reif: Unterschrift ist kein Bild", reif({ unterschrift_lehrer: "javascript:1" }), /Unterschrift/],
  ["reif: Unterschrift zu groß", reif({ unterschrift_lehrer: "data:image/jpeg;base64," + "A".repeat(200001) }), /Unterschrift/],
]) { const e = await nein(FL, p); ok("abgelehnt: " + n, true, m.test(e) || e); }
const g = reif({ dauer_s: 3000 }); ok("reif: genau 50 Minuten reichen", true, (await senden(FL, g)).neu);
const u = reif({ fahrten: "entfaellt", eintraege: [{ s: 5, k: "stop" }] }); ok("reif: Umschreiber ohne Pflichtfahrten, und der Fahrlehrer entscheidet auch nach einem Eingriff", true, (await senden(FL, u)).neu);
ok("„Noch eine Runde“ darf kürzer sein und speichert keine Unterschrift", null, (await (async () => { const k = fahrt({ dauer_s: 300, eintraege: [], unterschrift_lehrer: BILD }); await senden(FL, k); return q("select unterschrift_lehrer u from public.pruefungs_testfahrten where id = $1", [k.id]); })())[0].u);

// ---- Lesen
const zahl = async (w) => (await als(w, () => q("select count(*)::int n from public.pruefungs_testfahrten where schueler_id = 's1'")))[0].n, alle = (await q("select count(*)::int n from public.pruefungs_testfahrten where schueler_id = 's1'"))[0].n;
ok("lesen: eigener Fahrlehrer, Büro, Leitung, Super-Admin sehen alle", [alle, alle, alle, alle], [await zahl(FL), await zahl(BU), await zahl(LA), await zahl(SA)]);
ok("lesen: Vertretung nur die eigene Fahrt", 1, await zahl(FL2));
ok("lesen: fremde Fahrschule und gesperrt nichts", [0, 0], [await zahl(FB), await zahl(GESP)]);
await q("update public.schueler set fahrlehrer_id = $1 where id = 's1'", [FL2]);
ok("lesen: neuer Fahrlehrer sieht die bisherigen", alle, await zahl(FL2));

// ---- Fest, Löschen, Aufbewahren
ok("gespeichert ist fest", true, /nicht mehr geändert/.test(await fehler(() => q("update public.pruefungs_testfahrten set ergebnis = 'runde' where id = $1", [g.id]))));
const weg = async (w, id) => fehler(async () => { const x = (await als(w, () => q("select public.pruefungs_testfahrt_loeschen($1) r", [id])))[0].r; if (!x) throw new Error("war weg"); });
ok("löschen: Kollege darf nicht", true, /darfst du nicht/.test(await weg(FL2, f1.id)));
ok("löschen: fremde Fahrschule darf nicht", true, /darfst du nicht/.test(await weg(FB, f1.id)));
ok("löschen: eigene ohne Nachweis", "kein Fehler", await weg(FL, f1.id));
ok("löschen: zweites Mal meldet weg", "war weg", await weg(FL, f1.id));
ok("löschen: Spur ohne Inhalte", [{ tabelle: "pruefungs_testfahrten", feld: "endgueltig_geloescht" }], await q("select tabelle, feld from public.aenderungsprotokoll where datensatz_id = $1", [f1.id]));
ok("gelöscht bleibt gelöscht, auch wenn ein zweites Gerät nachsendet", { ok: true, id: f1.id, neu: false, geloescht: true }, await senden(FL, f1));
ok("löschen: Nachweis nie, auch nicht Leitung und Super-Admin", [true, true, true], [/5 Jahre/.test(await weg(FL, g.id)), /5 Jahre/.test(await weg(LA, g.id)), /5 Jahre/.test(await weg(SA, g.id))]);
await q("delete from public.schueler where id = 's1'");
ok("Schüler gelöscht: nur Nachweise bleiben", ["reif", "reif"], (await q("select ergebnis from public.pruefungs_testfahrten where schueler_id = 's1'")).map((x) => x.ergebnis));
ok("Büro sieht den Nachweis weiter", 2, await zahl(BU));
const jahr = new Date().getFullYear(), alt = (id, j, s, erg = "reif") => q(`insert into public.pruefungs_testfahrten (id, fahrschule_id, schueler_id, schueler_name, fahrlehrer_id, fahrlehrer_name, klasse, beginn, ende, dauer_s, soll_min, fahrzeit_min, ergebnis, fahrzeit_ok, fahrten, unterschrift_lehrer, unterschrift_schueler)
  values ($1, '${A}', $2, 'x', '${FL}', 'x', 'B', $3::timestamptz - interval '1 hour', $3, 3000, 50, 25, '${erg}', true, 'ja', 'x', 'x')`, [id, s, `${j}-06-30T10:00:00Z`]);
const a5 = uid(), a6 = uid(), a6da = uid(); await alt(a5, jahr - 5, "alt"); await alt(a6, jahr - 6, "alt"); await alt(a6da, jahr - 6, "s2");
ok("Aufräumen: 5 volle Jahre, danach weg; solange der Schüler in Ausbildung ist, bleibt alles", [1, [a5, a6da]], [(await q("select public.pruefungs_testfahrten_aufraeumen() n"))[0].n, (await q("select id from public.pruefungs_testfahrten where id = any($1) order by id", [[a5, a6, a6da]])).map((x) => x.id)]);
const waise = uid(); await alt(waise, jahr, "gibtsnicht", "runde"); ok("Aufräumen: Fahrt ohne Nachweis und ohne Schüler geht am selben Tag, Nachweise bleiben", [1, 4], [(await q("select public.pruefungs_testfahrten_aufraeumen() n"))[0].n, (await q("select count(*)::int n from public.pruefungs_testfahrten where ergebnis = 'reif'"))[0].n]);
ok("Aufräumen darf kein Konto selbst starten", true, /permission denied/.test(await fehler(() => als(SA, () => q("select public.pruefungs_testfahrten_aufraeumen()")))));

// ---- Rückweg
ok("Rückweg bricht ab, solange es Nachweise gibt", true, /unterschriebene Nachweise/.test(await fehler(() => db.exec(RUECK)))); await db.exec("rollback");
await db.exec("delete from public.pruefungs_testfahrten"); await db.exec(RUECK);
ok("Rückweg räumt alles weg", { t: null, f: 0 }, (await q("select to_regclass('public.pruefungs_testfahrten')::text t, (select count(*)::int from pg_proc where proname like 'pruefungs_testfahrt%') f"))[0]);
await q("delete from public.schueler where id = 's2'"); await db.exec(MIG); ok("danach wieder einspielbar", true, (await q("select to_regclass('public.pruefungs_testfahrten') is not null d"))[0].d);
console.log(`\n${gut} von ${gut + bad} Prüfpunkten grün`); process.exit(bad ? 1 : 0);
