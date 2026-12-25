// Prüfungstestfahrt Teil 4 (Server): Stellen und Bezug in den Einträgen. Migration 20261225_t4_01 auf t1_01, t2_01, t3_01 in echtem Postgres (PGlite), mit Rückweg.
// Aufruf: NODE_PATH=/tmp/w15-pg/node_modules node scripts/testfahrt-stellen-sql-test.mjs   (npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17)
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
process.on("unhandledRejection", (e) => { console.log("ABBRUCH: " + String(e && e.message).slice(0, 500)); process.exit(1); });
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const ROOT = fileURLToPath(new URL("..", import.meta.url)), lies = (p) => readFileSync(ROOT + p, "utf8");
const T1 = lies("supabase/migrations/20261224_t1_01_pruefungstestfahrt.sql"), T2 = lies("supabase/migrations/20261224_t2_01_pruefungsreife_bestaetigung.sql"), T3 = lies("supabase/migrations/20261224_t3_01_testfahrt_freigabe.sql");
const T4 = lies("supabase/migrations/20261225_t4_01_testfahrt_stellen.sql"), RUECK = lies("supabase/rueckweg/20261225_t4_01_rueckweg.sql");
let gut = 0, bad = 0;
const sort = (x) => Array.isArray(x) ? x.map(sort) : x && typeof x === "object" && !(x instanceof Date) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sort(x[k])])) : x;
const ok = (n, soll, ist) => { const a = JSON.stringify(sort(soll)), b = JSON.stringify(sort(ist)); if (a === b) { gut++; console.log("ok   " + n); } else { bad++; console.log("FEHLER " + n + " erwartet " + a + " ist " + b); } };
const A = "11111111-1111-4111-8111-111111111111", P = (n) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const FL = P(1), SA = P(5);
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
  insert into public.fahrschulen values ('${A}','Fahrschule Muster');
  insert into public.profiles values ('${FL}','${A}','fahrlehrer',true,'Max Muster'),('${SA}','${A}','super_admin',true,'Betrieb Muster');
  insert into public.schueler values ('s1','${A}','${SA}','Mia Muster');
`);

ok("ohne Teil 1 bricht Teil 4 ab", true, /zuerst 20261224_t1_01/.test(await fehler(() => db.exec(T4)))); await db.exec("rollback");

const DEF = async () => (await q("select pg_get_functiondef('public.pruefungs_testfahrt_speichern(jsonb)'::regprocedure) d"))[0].d;
const RECHTE = async () => (await q(`select has_function_privilege('authenticated', 'public.pruefungs_testfahrt_speichern(jsonb)', 'execute') app, has_function_privilege('anon', 'public.pruefungs_testfahrt_speichern(jsonb)', 'execute') anon,
  (select prosecdef from pg_proc where oid = 'public.pruefungs_testfahrt_speichern(jsonb)'::regprocedure) definer, (select proacl::text from pg_proc where oid = 'public.pruefungs_testfahrt_speichern(jsonb)'::regprocedure) acl, public.pruefungs_testfahrt_fuer_alle() schalter`))[0];
await db.exec(T1); const defAlt = await DEF(), rechteAlt = await RECHTE();
await db.exec(T2); await db.exec(T3);
await db.exec(T4); const r = await db.exec(T4);
ok("zweimal einspielbar, Prüf-Abfrage", { stellen: true, app_darf: true, anon_false: false, fuer_alle: false }, r[r.length - 1].rows[0]);
ok("Rechte wie vorher, Schalter aus", rechteAlt, await RECHTE());
ok("Rechte: App ja, anon nein, Schalter aus", [true, false, false], [rechteAlt.app, rechteAlt.anon, rechteAlt.schalter]);
const rumpf = (d) => [d.slice(0, d.indexOf("  bild constant")).split("  orte jsonb")[0], d.slice(d.indexOf("  bild constant"), d.indexOf("  for x in select")), d.slice(d.indexOf("  if v_reif then"))];
ok("Rest der Funktion wortgleich aus Teil 1", rumpf(defAlt), rumpf(await DEF()));

const BILD = "data:image/jpeg;base64,/9j/4AAQSkZJRg==", vor = (min) => new Date(Date.now() - min * 60000).toISOString();
let nr = 0; const uid = () => `cccccccc-0000-4000-8000-${String(++nr).padStart(12, "0")}`;
const fahrt = (eintraege, x = {}) => ({ id: uid(), schueler_id: "s1", klasse: "B", beginn: vor(60), ende: vor(9), dauer_s: 3060, eintraege, ergebnis: "runde", ...x });
const roh = async (text, u = SA) => (await als(u, () => q("select public.pruefungs_testfahrt_speichern($1::jsonb) r", [text])))[0].r;
const senden = (p, u) => roh(JSON.stringify(p), u);
const code = async (fn) => { try { await fn(); return "angenommen"; } catch (x) { return x.code === "22023" && /Einträge der Fahrt/.test(x.message) ? "22023" : x.code + " " + x.message; } };
const gespeichert = async (id) => ((await q("select eintraege from public.pruefungs_testfahrten where id = $1", [id]))[0] || {}).eintraege;
const anzahl = async () => (await q("select count(*)::int n from public.pruefungs_testfahrten"))[0].n;
const ort = (s, n, x = {}) => ({ s, k: "ort", o: "rechts_vor_links", n, ...x });

// ---- angenommen
const ALT = [{ s: 120, k: "beo" }, { s: 600, k: "pos", e: true }, { s: 700, k: "gut" }, { s: 900, k: "stop" }, { s: 901, k: "tem", e: false }, { s: 902.5, k: "ver" }, { s: 3065, k: "bed" }];
const alt = fahrt(ALT); ok("alte Einträge (s, k, e) weiter angenommen", true, (await senden(alt)).neu); ok("… und unverändert gespeichert", ALT, await gespeichert(alt.id));
ok("leere Liste", "angenommen", await code(() => senden(fahrt([]))));
const NEU = [ort(10, 1), ort(20, 2), ort(30, 3), ort(40, 4, { o: "stopp" }), ort(50, 5, { o: "stopp" }), { s: 25, k: "stop", z: 2 }, { s: 30, k: "beo", e: true, z: 3 }, { s: 31, k: "gut", z: 1 }, { s: 60, k: "tem" }];
const neu = fahrt(NEU); ok("Serbands Beispiel: fünf Stellen, ein Eingriff an der zweiten", true, (await senden(neu)).neu); ok("… und unverändert gespeichert", NEU, await gespeichert(neu.id));
const CODES = ["rechts_vor_links", "stopp", "vorfahrt_achten", "anlieger_frei", "einbahnstrasse", "merken", "vorfahrtstrasse", "kreisverkehr", "ampel", "zebrastreifen", "tempo30", "spielstrasse", "fahrradstrasse", "engstelle", "bahnuebergang", "abbiegen_links", "fahrstreifenwechsel", "einparken"];
ok("alle 18 Schilder", "angenommen", await code(() => senden(fahrt(CODES.map((o, i) => ort(i, i + 1, { o }))))));
ok("Nummern 1 und 300, beliebige Reihenfolge, Bezug vor der Stelle in der Liste, gleiche Sekunde", "angenommen", await code(() => senden(fahrt([{ s: 5, k: "stop", z: 300 }, ort(5, 300), ort(0, 1)]))));
ok("genau 300 Einträge, davon Stellen", "angenommen", await code(() => senden(fahrt(Array.from({ length: 300 }, (_, i) => ort(i, i + 1))))));
const reif = fahrt(NEU, { ergebnis: "reif", fahrzeit_ok: true, fahrten: "ja", unterschrift_lehrer: BILD, unterschrift_schueler: BILD });
ok("„Prüfungsreif“ mit Stellen", "angenommen", await code(() => senden(reif)));

// ---- abgelehnt
const vorher = await anzahl();
for (const [n, e] of [
  ["unbekanntes Schild", [ort(1, 1, { o: "kinder" })]], ["Schild fehlt", [{ s: 1, k: "ort", n: 1 }]], ["Schild als Zahl", [ort(1, 1, { o: 5 })]], ["Schild als Liste", [ort(1, 1, { o: ["stopp"] })]], ["Schild leer", [ort(1, 1, { o: "" })]], ["Schild null", [ort(1, 1, { o: null })]],
  ["unbekannter Bereich", [{ s: 1, k: "xyz" }]], ["Bereich fehlt", [{ s: 1 }]],
  ["doppelte Nummer", [ort(1, 1), ort(2, 1, { o: "stopp" })]], ["Stelle ohne Nummer", [{ s: 1, k: "ort", o: "stopp" }]], ["Nummer 0", [ort(1, 0)]], ["Nummer 301", [ort(1, 301)]], ["Nummer negativ", [ort(1, -1)]], ["Nummer als Kommazahl", [ort(1, 1.5)]], ["Nummer als Text", [ort(1, "1")]], ["Nummer null", [ort(1, null)]],
  ["Bezug ohne Stelle", [{ s: 5, k: "beo", z: 1 }]], ["Bezug auf fehlende Nummer", [ort(1, 1), { s: 5, k: "beo", z: 2 }]], ["Bezug auf spätere Stelle", [{ s: 5, k: "stop", z: 1 }, ort(6, 1)]], ["Bezug als Kommazahl", [ort(1, 1), { s: 5, k: "beo", z: 1.5 }]], ["Bezug als Text", [ort(1, 1), { s: 5, k: "beo", z: "1" }]], ["Bezug 0", [ort(1, 1), { s: 5, k: "beo", z: 0 }]], ["Bezug riesig", [ort(1, 1), { s: 5, k: "beo", z: 1e30 }]], ["Bezug null", [ort(1, 1), { s: 5, k: "beo", z: null }]],
  ["Schwere an der Stelle", [ort(1, 1, { e: true })]], ["Schwere „nein“ an der Stelle", [ort(1, 1, { e: false })]], ["Bezug an der Stelle", [ort(1, 1), ort(2, 2, { z: 1 })]], ["Schwere am Lob", [{ s: 1, k: "gut", e: true }]], ["Schwere am Eingriff", [{ s: 1, k: "stop", e: true }]],
  ["unbekanntes Feld an der Stelle (Ort)", [ort(1, 1, { lat: 50 })]], ["unbekanntes Feld am Fehler", [{ s: 1, k: "beo", lat: 50 }]], ["Schild am Fehler", [{ s: 1, k: "beo", o: "stopp" }]], ["Nummer am Fehler", [{ s: 1, k: "beo", n: 1 }]],
  ["Sekunde als Text", [ort("1", 1)]], ["Sekunde außerhalb", [ort(99999, 1)]], ["Sekunde negativ", [ort(-1, 1)]], ["Eintrag ist keine Angabe", [7]], ["Eintrag null", [null]],
  ["über 300 Einträge", Array.from({ length: 301 }, (_, i) => ({ s: i, k: "beo" }))], ["Einträge als Text", "x"],
]) ok("abgelehnt: " + n, "22023", await code(() => senden(fahrt(e))));
for (const [n, t] of [["Nummer 1.0", '{"s":1,"k":"ort","o":"stopp","n":1.0}'], ["Bezug 1.0", '{"s":1,"k":"ort","o":"stopp","n":1},{"s":2,"k":"beo","z":1.0}']]) ok("abgelehnt: " + n, "22023", await code(() => roh(JSON.stringify(fahrt([])).replace('"eintraege":[]', `"eintraege":[${t}]`))));
ok("nichts davon gespeichert", vorher, await anzahl());
ok("Schalter aus: Fahrlehrer speichert weiter nicht", true, /noch nicht freigegeben/.test(await fehler(() => senden(fahrt(NEU), FL))));
ok("anon: keine Rechte", true, /permission denied/.test(await fehler(async () => { await db.exec("set role anon"); try { await q("select public.pruefungs_testfahrt_speichern('{}')"); } finally { await db.exec("reset role"); } })));

// ---- Reihenfolge und Rückweg
const BESTAND = () => q("select * from public.pruefungs_testfahrten order by id");
const bestand = await BESTAND();
await db.exec(RUECK); await db.exec(RUECK);
ok("Rückweg: Funktion wie nach Teil 1", defAlt, await DEF());
ok("Rückweg: Rechte und Schalter wie vorher", rechteAlt, await RECHTE());
ok("Rückweg: gespeicherte Fahrten unverändert", bestand, await BESTAND());
ok("Rückweg: Stellen werden wieder abgelehnt", "22023", await code(() => senden(fahrt(NEU))));
ok("Rückweg: alte Einträge gehen", "angenommen", await code(() => senden(fahrt(ALT))));
ok("Rückweg: schon gespeicherte Fahrt mit Stellen nochmal gesendet bleibt ok", { ok: true, id: neu.id, neu: false }, await senden(neu));
await db.exec(T4);
ok("danach wieder einspielbar", "angenommen", await code(() => senden(fahrt(NEU))));
console.log(`\n${gut} von ${gut + bad} Prüfpunkten grün`); process.exit(bad ? 1 : 0);
