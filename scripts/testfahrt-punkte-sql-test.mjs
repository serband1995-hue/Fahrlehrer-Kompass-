// Prüfungstestfahrt Teil 6 (Server): Fehlerpunkte, Korrekturzüge, vier neue Situationen. Migration 20261225_t6_01 auf t1_01 bis t5_01 in echtem Postgres (PGlite), mit Rückweg.
// Aufruf: NODE_PATH=/tmp/w15-pg/node_modules node scripts/testfahrt-punkte-sql-test.mjs   (npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17)
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
process.on("unhandledRejection", (e) => { console.log("ABBRUCH: " + String(e && e.message).slice(0, 500) + "\n" + String(e && e.stack).split("\n").filter((x) => /punkte-sql/.test(x)).join("\n")); process.exit(1); });
const holen = createRequire(import.meta.url), { PGlite } = holen("@electric-sql/pglite");
const ROOT = fileURLToPath(new URL("..", import.meta.url)), lies = (p) => readFileSync(ROOT + p, "utf8"), mig = (n) => lies(`supabase/migrations/${n}.sql`);
const T1 = mig("20261224_t1_01_pruefungstestfahrt"), T2 = mig("20261224_t2_01_pruefungsreife_bestaetigung"), T3 = mig("20261224_t3_01_testfahrt_freigabe"), T4 = mig("20261225_t4_01_testfahrt_stellen"), T5 = mig("20261225_t5_01_testfahrt_orte"), T6 = mig("20261225_t6_01_testfahrt_punkte");
const RUECK = lies("supabase/rueckweg/20261225_t6_01_rueckweg.sql"), RUECK5 = lies("supabase/rueckweg/20261225_t5_01_rueckweg.sql"), RUECK4 = lies("supabase/rueckweg/20261225_t4_01_rueckweg.sql");
let gut = 0, bad = 0;
const sort = (x) => Array.isArray(x) ? x.map(sort) : x && typeof x === "object" && !(x instanceof Date) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sort(x[k])])) : x;
const ok = (n, soll, ist) => { const a = JSON.stringify(sort(soll)), b = JSON.stringify(sort(ist)); if (a === b) { gut++; console.log("ok   " + n); } else { bad++; console.log("FEHLER " + n + " erwartet " + String(a).slice(0, 1500) + " ist " + String(b).slice(0, 1500)); } };
const A = "11111111-1111-4111-8111-111111111111", P = (n) => `aaaaaaaa-0000-4000-8000-00000000000${n}`, FL = P(1), SA = P(5);

// Stand vom 25.12.2026, hier von Hand hingeschrieben: Wer einen Code umbenennt, verschiebt oder streicht, macht 5 Jahre alte Nachweise unlesbar. Neue Codes hinten ergänzen.
const PUNKTE = {
  beo: ["kreuzung_spaet", "querverkehr", "vorfahrt", "gegenverkehr", "rad_fuss", "schild_ampel", "rotlicht", "spiegel", "schulterblick", "umschauen", "luecke", "ausfahrt_spaet", "andere_gefaehrdet"],
  pos: ["zu_weit_vor", "sichtlinie", "haltlinie", "einordnen", "bogen", "abstand_vorn", "abstand_seite", "abstand_rad", "spur", "rechtsfahrgebot", "linie", "bordstein", "ansatz", "bordstein_abstand", "parkstand", "stelle_falsch"],
  tem: ["zu_schnell", "zu_langsam", "bremsbereit", "nicht_gehalten", "grundlos_gehalten", "beschleunigt", "ausfahrt_bremse"],
  ver: ["blinker", "blinker_falsch", "zeichen_andere", "absprache"],
  bed: ["lenkung", "korrekturzuege", "nicht_allein", "bremse_schwach", "bremse_spaet", "bremse_geloest", "nicht_beherrscht", "motor_aus", "gang", "ruckartig", "geraete"],
  stop: ["ein_worte", "ein_bremse", "ein_lenkung", "ein_anders"],
}, BEREICHE = Object.keys(PUNKTE);
const NEUE_SCHILDER = ["abbiegen_rechts", "autobahn", "umkehren", "gefahrbremsung"];
const SCHILDER = ["rechts_vor_links", "stopp", "vorfahrt_achten", "anlieger_frei", "einbahnstrasse", "merken", "vorfahrtstrasse", "kreisverkehr", "ampel", "zebrastreifen", "tempo30", "spielstrasse", "fahrradstrasse", "engstelle", "bahnuebergang", "abbiegen_links", "fahrstreifenwechsel", "einparken", ...NEUE_SCHILDER];

const db = new PGlite(), q = async (s, p) => (await db.query(s, p)).rows;
const als = async (u, fn, rolle = "authenticated") => { await db.exec(`set test.uid = '${u || ""}'; set role ${rolle};`); try { return await fn(); } finally { await db.exec("reset role; set test.uid = ''"); } };
const fehler = async (fn) => { try { await fn(); return "kein Fehler"; } catch (x) { return x.code + " " + x.message; } };
await db.exec(`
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
  insert into public.fahrschulen values ('${A}','Fahrschule Muster');
  insert into public.profiles values ('${FL}','${A}','fahrlehrer',true,'Max Muster'),('${SA}','${A}','super_admin',true,'Betrieb Muster');
  insert into public.schueler values ('s1','${A}','${SA}','Mia Muster');
`);
const pruef = (r) => r[r.length - 1].rows[0];
const ohne = async (n, sql, re) => { const f = await fehler(() => db.exec(sql)); ok(n, true, re.test(f) || f); await db.exec("rollback"); };
const DEFS = async () => new Map((await q("select p.oid::regprocedure::text f, pg_get_functiondef(p.oid) d, p.proacl::text a from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' order by 1")).map((x) => [x.f, [x.d, x.a]]));
const SONST = async () => [await q("select tgrelid::regclass::text t, pg_get_triggerdef(oid) d from pg_trigger where not tgisinternal order by 1, 2"), await q("select table_name t, column_name c, data_type d from information_schema.columns where table_schema = 'public' order by 1, 2"), await q("select tablename t, policyname p, qual q from pg_policies order by 1, 2"),
  await q("select relname r, relacl::text a, relrowsecurity s from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1"), await q("select conrelid::regclass::text t, pg_get_constraintdef(oid) d from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2")];
const SPEI = "pruefungs_testfahrt_speichern(jsonb)", STAND = "pruefungs_testfahrt_stand()";
const RECHTE = async () => (await q(`select has_function_privilege('authenticated', 'public.${SPEI}', 'execute') s_app, has_function_privilege('anon', 'public.${SPEI}', 'execute') s_anon, has_function_privilege('authenticated', 'public.${STAND}', 'execute') st_app, has_function_privilege('anon', 'public.${STAND}', 'execute') st_anon,
  (select bool_and(prosecdef and proconfig @> array['search_path=public']) from pg_proc where oid in ('public.${SPEI}'::regprocedure, 'public.${STAND}'::regprocedure)) sicher, public.pruefungs_testfahrt_fuer_alle() schalter`))[0];
const stand = async (u) => (await als(u, () => q("select public.pruefungs_testfahrt_stand() r")))[0].r;

// ---------- S1 Einspielen ----------
await ohne("S1 ohne Teil 1: klare Meldung", T6, /T6: zuerst 20261224_t1_01/);
await db.exec(T1); await db.exec(T2); await db.exec(T3); await ohne("S1 ohne Teil 4: klare Meldung", T6, /T6: zuerst 20261225_t4_01/);
await db.exec(T4); await ohne("S1 ohne Teil 5: klare Meldung", T6, /T6: zuerst 20261225_t5_01/);
await ohne("S1 Rückweg ohne Teil 5: klare Meldung", RUECK, /T6: 20261225_t5_01 fehlt/);
await db.exec(T5);
const defs5 = await DEFS(), sonst5 = await SONST(), rechte5 = await RECHTE(), standSA = await stand(SA), standFL = await stand(FL);
await db.exec(T6); const def6 = await DEFS(), r = await db.exec(T6);
ok("S1 zweimal einspielbar, Prüf-Abfrage", { speichern_punkte: true, stand_punkte: 1, app_darf: true, anon_false: false, fuer_alle: false }, pruef(r));
ok("S1 zweites Einspielen ändert nichts", [...def6], [...await DEFS()]);
ok("S1 neu gefasst sind genau zwei Funktionen, keine neue", [[SPEI, STAND], defs5.size], [[...def6].filter(([f, [d]]) => !defs5.has(f) || defs5.get(f)[0] !== d).map(([f]) => f), def6.size]);
ok("S1 keine Tabelle, Spalte, Regel und kein Auslöser geändert", sonst5, await SONST());
// Rest wortgleich: genau diese Zeilen sind anders
const zeilen = (a, b) => { const n = b.split("\n"); return a.split("\n").filter((z) => { const i = n.indexOf(z); if (i < 0) return true; n.splice(i, 1); return false; }).map((z) => z.trim()); };
ok("S1 speichern: aus Teil 4 sind nur drei Zeilen ersetzt (Schilder, zwei Feldlisten)", ["'zebrastreifen', 'tempo30', 'spielstrasse', 'fahrradstrasse', 'engstelle', 'bahnuebergang', 'abbiegen_links', 'fahrstreifenwechsel', 'einparken'];", "or exists (select 1 from jsonb_object_keys(x) k where k not in ('s', 'k', 'o', 'n'))", "or exists (select 1 from jsonb_object_keys(x) k where k not in ('s', 'k', 'e', 'z')) then"], zeilen(defs5.get(SPEI)[0], def6.get(SPEI)[0]));
ok("S1 speichern: 22 Zeilen neu (2 Schilder, 9 Punkte, 3 Korrekturzüge, 8 Fehler)", 22, zeilen(def6.get(SPEI)[0], defs5.get(SPEI)[0]).length);
ok("S1 stand: aus Teil 5, nur punkte dazu", defs5.get(STAND)[0], def6.get(STAND)[0].replace(", 'punkte', 1", ""));

// ---------- S7 Stand, Rechte, Schalter ----------
ok("S7 stand = Teil 5 plus punkte 1 (Super-Admin)", { ...standSA, punkte: 1 }, await stand(SA)); ok("S7 stand = Teil 5 plus punkte 1 (Fahrlehrer, weiter aus)", { ...standFL, an: false, punkte: 1 }, await stand(FL));
ok("S7 Rechte wie vorher", rechte5, await RECHTE()); ok("S7 Rechte: App ja, anon nein, sicher, Schalter aus", { s_app: true, s_anon: false, st_app: true, st_anon: false, sicher: true, schalter: false }, rechte5);
ok("S7 Rechte beider Funktionen zeichengleich", [SPEI, STAND].map((f) => defs5.get(f)[1]), [SPEI, STAND].map((f) => def6.get(f)[1]));
for (const [n, s] of [["speichern", "select public.pruefungs_testfahrt_speichern('{}')"], ["stand", "select public.pruefungs_testfahrt_stand()"]]) ok(`S7 anonym: ${n} verboten`, true, /^42501 permission denied/.test(await fehler(() => als("", () => q(s), "anon"))));

// ---------- Helfer ----------
const BILD = "data:image/jpeg;base64,/9j/4AAQSkZJRg==", vor = (min) => new Date(Date.now() - min * 60000).toISOString();
let nr = 0; const uid = () => `cccccccc-0000-4000-8000-${String(++nr).padStart(12, "0")}`;
const fahrt = (eintraege, x = {}) => ({ id: uid(), schueler_id: "s1", klasse: "B", beginn: vor(60), ende: vor(9), dauer_s: 3060, eintraege, ergebnis: "runde", ...x });
const roh = async (text, u = SA) => (await als(u, () => q("select public.pruefungs_testfahrt_speichern($1::jsonb) r", [text])))[0].r, senden = (p, u) => roh(JSON.stringify(p), u);
// „22023“ zählt nur mit genau der erwarteten Meldung, sonst steht hier der echte Fehler
const code = async (fn) => { try { const a = await fn(); return a.neu === true ? "angenommen" : JSON.stringify(a); } catch (x) { return x.code === "22023" && x.message === "Die Einträge der Fahrt sind ungültig." ? "22023" : x.code + " " + x.message; } };
const prob = (e) => code(() => senden(fahrt(e))), text = (t) => code(() => roh(JSON.stringify(fahrt([])).replace('"eintraege":[]', `"eintraege":[${t}]`)));
const gespeichert = async (id) => ((await q("select eintraege from public.pruefungs_testfahrten where id = $1", [id]))[0] || {}).eintraege, anzahl = async () => (await q("select count(*)::int n from public.pruefungs_testfahrten"))[0].n;
const ort = (s, n, x = {}) => ({ s, k: "ort", o: "einparken", n, ...x });
const sammeln = async (liste, soll) => { const f = []; for (const [n, e] of liste) { const c = await prob(e); if (c !== soll) f.push(n + ": " + c); } return f; }; // [] = alle wie erwartet

// ---------- S2 bisherige Formen und neue Schilder ----------
const ALT = [{ s: 120, k: "beo" }, { s: 600, k: "pos", e: true }, { s: 700, k: "gut" }, { s: 900, k: "stop" }, { s: 901, k: "tem", e: false }, { s: 902.5, k: "ver" }, { s: 3065, k: "bed" }];
const STELLEN = [ort(10, 1, { o: "rechts_vor_links" }), ort(20, 2, { o: "stopp" }), ort(40, 4), { s: 25, k: "stop", z: 2 }, { s: 30, k: "beo", e: true, z: 1 }, { s: 31, k: "gut", z: 1 }, { s: 60, k: "tem" }];
const alt = fahrt(ALT), stellen = fahrt(STELLEN);
ok("S2 alte Einträge (s, k, e)", "angenommen", await code(() => senden(alt))); ok("S2 … unverändert gespeichert", ALT, await gespeichert(alt.id));
ok("S2 Stellen und Bezug (s, k, o, n, z)", "angenommen", await code(() => senden(stellen))); ok("S2 … unverändert gespeichert", STELLEN, await gespeichert(stellen.id));
ok("S2 leere Liste", "angenommen", await prob([]));
ok("S2 jedes der 22 Schilder einzeln", [22, []], [new Set(SCHILDER).size, await sammeln(SCHILDER.map((o) => [o, [ort(1, 1, { o })]]), "angenommen")]);
ok("S2 alle 22 Schilder in einer Fahrt, an jedem ein Fehler mit Punkt", "angenommen", await prob(SCHILDER.flatMap((o, i) => [ort(i, i + 1, { o }), { s: i, k: "beo", z: i + 1, f: ["schulterblick"] }])));
ok("S2 ähnliche Schilder weiter abgelehnt", [], await sammeln(["abbiegen", "Autobahn", "umkehren ", "kraftfahrstrasse", "rueckwaerts", ""].map((o) => [o, [ort(1, 1, { o })]]), "22023"));

// ---------- S3 Fehlerpunkte ----------
ok("S3 55 Codes, keiner in zwei Bereichen", [55, 55], [BEREICHE.flatMap((k) => PUNKTE[k]).length, new Set(BEREICHE.flatMap((k) => PUNKTE[k])).size]);
for (const k of BEREICHE) {
  ok(`S3 ${k}: jeder eigene Code geht, einzeln und alle zusammen`, [[], "angenommen"], [await sammeln(PUNKTE[k].map((c) => [c, [{ s: 1, k, f: [c] }]]), "angenommen"), await prob([{ s: 1, k, f: PUNKTE[k] }])]);
  ok(`S3 ${k}: jeder Code eines anderen Bereichs wird abgelehnt`, [], await sammeln(BEREICHE.filter((x) => x !== k).flatMap((x) => PUNKTE[x].map((c) => [c, [{ s: 1, k, f: [c] }]])), "22023"));
}
ok("S3 stop mit schulterblick und beo mit ein_bremse nicht", ["22023", "22023"], [await prob([{ s: 1, k: "stop", f: ["schulterblick"] }]), await prob([{ s: 1, k: "beo", f: ["ein_bremse"] }])]);
ok("S3 mit Schwere und Bezug, erheblich und leicht", "angenommen", await prob([ort(1, 1), { s: 1, k: "bed", e: true, z: 1, f: ["lenkung", "korrekturzuege"] }, { s: 2, k: "beo", e: false, z: 1, f: ["umschauen"] }, { s: 3, k: "stop", z: 1, f: ["ein_worte", "ein_bremse"] }]));
for (const [n, f, k = "beo"] of [
  ["unbekannter Code", ["mia_muster"]], ["Freitext", ["Hat Mia Muster übersehen"]], ["groß geschrieben", ["Spiegel"]], ["Leerzeichen am Ende", ["spiegel "]], ["leerer Text", [""]], ["Name eines Bereichs", ["beo"]], ["ein guter und ein unbekannter", ["spiegel", "xyz"]], ["ein guter und ein fremder", ["spiegel", "zu_schnell"]],
  ["doppelt", ["spiegel", "spiegel"]], ["doppelt mit anderem dazwischen", ["spiegel", "luecke", "spiegel"]], ["leere Liste", []], ["Text statt Liste", "spiegel"], ["Zahl statt Liste", 1], ["Objekt statt Liste", { spiegel: true }], ["leeres Objekt", {}], ["ja/nein", true], ["null", null],
  ["Zahl in der Liste", [1]], ["null in der Liste", [null]], ["guter Code und null", ["spiegel", null]], ["Liste in der Liste", [["spiegel"]]], ["Objekt in der Liste", [{ spiegel: 1 }]], ["ja/nein in der Liste", [true]],
  ["am Lob, eigener Code gibt es nicht", ["spiegel"], "gut"], ["am Lob, leer", [], "gut"], ["am Lob, null", null, "gut"], ["unbekannter Bereich", ["spiegel"], "xyz"],
]) ok(`S3 abgelehnt: ${n}`, "22023", await prob([{ s: 1, k, f }]));
ok("S3 abgelehnt: an der Stelle, auch leer und null", ["22023", "22023", "22023"], [await prob([ort(1, 1, { f: ["umschauen"] })]), await prob([ort(1, 1, { f: [] })]), await prob([ort(1, 1, { f: null })])]);
ok("S3 abgelehnt: ein schlechter unter vielen guten, egal wo", ["22023", "22023"], [await prob([{ s: 1, k: "beo", f: ["xyz"] }, { s: 2, k: "beo", f: ["spiegel"] }]), await prob([...ALT, { s: 2, k: "tem", f: ["zu_schnell"] }, { s: 3, k: "tem", f: ["spiegel"] }])]);
const VOLL = Array.from({ length: 300 }, (_, i) => ({ s: i, k: BEREICHE[i % 6], f: PUNKTE[BEREICHE[i % 6]] })), voll = fahrt(VOLL);
ok("S3 300 Einträge, jeder mit allen Codes seines Bereichs", "angenommen", await code(() => senden(voll))); ok("S3 … vollständig gespeichert", VOLL, await gespeichert(voll.id));
ok("S3 301 Einträge weiter nicht", "22023", await prob([...VOLL, { s: 1, k: "beo" }]));

// ---------- S4 Korrekturzüge ----------
ok("S4 jede Zahl von 0 bis 20 geht", [], await sammeln(Array.from({ length: 21 }, (_, kz) => [String(kz), [ort(1, 1, { kz })]]), "angenommen"));
ok("S4 21 bis 120 nicht", [], await sammeln(Array.from({ length: 100 }, (_, i) => [String(i + 21), [ort(1, 1, { kz: i + 21 })]]), "22023"));
ok("S4 beim Einparken auch ohne Zahl", "angenommen", await prob([ort(1, 1)]));
for (const [n, kz] of [["negativ", -1], ["Kommazahl", 1.5], ["Text", "2"], ["leerer Text", ""], ["null", null], ["ja/nein", true], ["Liste", [2]], ["Objekt", { n: 2 }], ["riesig", 1e30]]) ok(`S4 abgelehnt: ${n}`, "22023", await prob([ort(1, 1, { kz })]));
ok("S4 abgelehnt: 2.0", "22023", await text('{"s":1,"k":"ort","o":"einparken","n":1,"kz":2.0}'));
ok("S4 abgelehnt: an jedem anderen Schild, auch 0", [], await sammeln(SCHILDER.filter((o) => o !== "einparken").flatMap((o) => [0, 2].map((kz) => [o + " " + kz, [ort(1, 1, { o, kz })]])), "22023"));
ok("S4 abgelehnt: an Fehler, Eingriff und Lob", [], await sammeln([...BEREICHE, "gut"].map((k) => [k, [ort(1, 1), { s: 2, k, z: 1, kz: 2 }]]), "22023"));

// ---------- S5 unbekannte Felder ----------
for (const [n, x] of [["neu", { neu: true }], ["gemerkt", { gemerkt: true }], ["Breitengrad", { lat: 1.5 }], ["Ort", { g: [1.5, 2.5] }], ["Freitext", { text: "Mia Muster" }], ["Notiz", { notiz: "" }], ["F groß", { F: ["spiegel"] }]])
  ok(`S5 abgelehnt an Fehler, Eingriff und Stelle: ${n}`, ["22023", "22023", "22023"], [await prob([{ s: 1, k: "beo", f: ["spiegel"], ...x }]), await prob([{ s: 1, k: "stop", f: ["ein_worte"], ...x }]), await prob([ort(1, 1, { kz: 2, ...x })])]);
ok("S5 abgelehnt wird nur im Ganzen: nichts davon ist gespeichert", 0, (await q("select count(*)::int n from public.pruefungs_testfahrten where eintraege::text ~ 'Muster|gemerkt|\"neu\"|lat|xyz|notiz'"))[0].n);

// ---------- S6 gespeichert = gesendet, fest ----------
const NEU = [ort(10, 1, { kz: 0 }), { s: 10, k: "bed", e: true, z: 1, f: ["korrekturzuege", "lenkung"] }, ort(50, 2, { o: "autobahn" }), { s: 55, k: "tem", z: 2, f: ["beschleunigt"] }, ort(90, 3, { kz: 20 }), { s: 91, k: "stop", z: 3, f: ["ein_lenkung"] }, { s: 95, k: "gut", z: 3 }];
const UNT = { ergebnis: "reif", fahrzeit_ok: true, fahrten: "ja", unterschrift_lehrer: BILD, unterschrift_schueler: BILD }, neu = fahrt(NEU, UNT), zeileVon = (id) => q("select * from public.pruefungs_testfahrten where id = $1", [id]);
ok("S6 „Prüfungsreif“ mit Punkten und Korrekturzügen", { ok: true, id: neu.id, neu: true }, await senden(neu)); ok("S6 gespeichert = gesendet, auch die Reihenfolge der Punkte", NEU, await gespeichert(neu.id));
const fest = await zeileVon(neu.id), n0 = await anzahl();
ok("S6 nochmal gesendet: nicht doppelt", { ok: true, id: neu.id, neu: false }, await senden(neu));
ok("S6 nochmal mit anderen Punkten gesendet: das Erste gilt", { ok: true, id: neu.id, neu: false }, await senden({ ...neu, eintraege: [{ s: 1, k: "beo", f: ["rotlicht"] }] }));
ok("S6 Zeile unverändert, keine zweite", [fest, n0], [await zeileVon(neu.id), await anzahl()]);
ok("S6 Ändern bleibt verboten, auch für die Datenbank selbst", true, /nicht mehr geändert/.test(await fehler(() => q(`update public.pruefungs_testfahrten set eintraege = '[{"s":1,"k":"beo","f":["spiegel"]}]' where id = $1`, [neu.id]))));
ok("S6 die App darf die Tabelle nicht schreiben", [true, true], [/^42501/.test(await fehler(() => als(SA, () => q("update public.pruefungs_testfahrten set eintraege = '[]' where id = $1", [neu.id])))), /^42501/.test(await fehler(() => als(SA, () => q("insert into public.pruefungs_testfahrten (id) values ($1)", [uid()]))))]);
ok("S6 Schalter aus: Fahrlehrer speichert weiter nicht", true, /^42501 .*noch nicht freigegeben/.test(await fehler(() => senden(fahrt(NEU), FL))));
ok("S6 Orte zu einer Stelle mit neuem Schild gehen (Teil 5)", { ok: true, neu: true }, (await als(SA, () => q("select public.pruefungs_testfahrt_orte_speichern($1, $2::jsonb) r", [neu.id, JSON.stringify([{ n: 2, lat: 10.00252, lon: -40.5 }])])))[0].r);

// ---------- S9 Server = App ----------
const eins = (muster) => { const m = T6.match(muster); return m ? m[1] : ""; }, sqlSchilder = [...eins(/schilder constant text\[\] := array\[([^\]]+)\]/).matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]), sqlPunkte = JSON.parse(eins(/punkte constant jsonb := '(\{[^']+\})';/) || "{}");
ok("S9 Schilder im SQL: die alten 18, dahinter die vier neuen", SCHILDER, sqlSchilder); ok("S9 Punkte im SQL wie festgeschrieben", PUNKTE, sqlPunkte);
const TK = holen("../testfahrt-kern.js"); try { holen("../testfahrt-katalog.js"); } catch (e) { console.log("Katalog: " + e.message.split("\n")[0]); }
const ordnen = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, l]) => [k, (Array.isArray(l) ? l : Object.keys(l)).slice().sort()]));
ok("S9 Schilder: SQL = TK.ORTE, gleiche Reihenfolge", TK.ORTE.map((x) => x.o), sqlSchilder); ok("S9 Punkte und Bereiche: SQL = TK.PUNKTE", ordnen(TK.PUNKTE), ordnen(sqlPunkte));
ok("S9 TK.punktFeld nennt für jeden Code den Bereich des Servers", [], BEREICHE.flatMap((k) => sqlPunkte[k].filter((c) => !TK.punktFeld || TK.punktFeld(c) !== k)));

// ---------- S8 Rückweg und Reihenfolge ----------
const BESTAND = () => q("select * from public.pruefungs_testfahrten order by id"), ORTE = () => q("select * from public.pruefungs_testfahrt_orte order by 1"), bestand = await BESTAND(), orte = await ORTE();
await db.exec(RUECK); await db.exec(RUECK);
ok("S8 Rückweg zweimal: alle Funktionen und Rechte wie nach Teil 5", [...defs5], [...await DEFS()]); ok("S8 Rückweg: sonst nichts geändert", sonst5, await SONST());
ok("S8 Rückweg: stand wieder ohne punkte", standSA, await stand(SA)); ok("S8 Rückweg: Fahrten und Orte unverändert", [bestand, orte], [await BESTAND(), await ORTE()]);
ok("S8 Rückweg: Punkte, Korrekturzüge und neue Schilder wieder abgelehnt", ["22023", "22023", "22023"], [await prob([{ s: 1, k: "beo", f: ["spiegel"] }]), await prob([ort(1, 1, { kz: 2 })]), await prob([ort(1, 1, { o: "autobahn" })])]);
ok("S8 Rückweg: alte Formen gehen", ["angenommen", "angenommen"], [await prob(ALT), await prob(STELLEN)]); ok("S8 Rückweg: schon gespeicherte Fahrt mit Punkten nochmal gesendet bleibt ok", { ok: true, id: neu.id, neu: false }, await senden(neu));
ok("S8 wie im Kopf des Rückwegs: nach 60 Tagen nimmt der Server keine Fahrt mehr an, vorher schon", ["22007 Bitte die Uhrzeit am Handy prüfen.", "angenommen"], [await code(() => senden(fahrt(ALT, { beginn: vor(61 * 1440), ende: vor(61 * 1440 - 51) }))), await code(() => senden(fahrt(ALT, { beginn: vor(59 * 1440), ende: vor(59 * 1440 - 51) })))]);
const wartet = fahrt(NEU); ok("S8 Rückweg: wartende Fahrt mit Punkten wird abgelehnt", "22023", await code(() => senden(wartet)));
await db.exec(T6); ok("S8 wieder einspielbar, die wartende Fahrt geht dann", ["angenommen", { ...standSA, punkte: 1 }], [await code(() => senden(wartet)), await stand(SA)]);
// „Schnell aus“ aus dem Kopf des Rückwegs: nur stand zurück, speichern bleibt
const nurStand = (RUECK.match(/create or replace function public\.pruefungs_testfahrt_stand\(\)[\s\S]*?\$function\$;/) || [""])[0]; await db.exec(nurStand);
ok("S8 Schnell aus: App bekommt kein punkte, wartende Fahrten gehen noch, Rechte bleiben", [standSA, "angenommen", rechte5], [await stand(SA), await prob(NEU), await RECHTE()]);
await db.exec(T6); await db.exec(T4); ok("S8 Teil 4 allein noch einmal: punkte steht noch da, Fahrten mit Punkten aber abgelehnt (deshalb der Hinweis im Kopf)", [1, "22023"], [(await stand(SA)).punkte, await prob(NEU)]);
await db.exec(T6); await db.exec(T5); ok("S8 Teil 5 allein noch einmal: nur punkte fehlt", [standSA, "angenommen"], [await stand(SA), await prob(NEU)]);
for (const t of [T1, T2, T3, T4, T5, T6]) await db.exec(t);
ok("S8 alles in der Reihenfolge noch einmal: wie nach dem ersten Mal", [[...def6], "angenommen"], [[...await DEFS()], await prob(NEU)]);
ok("S8 der Hinweis auf Teil 6 steht in Teil 1, 4 und 5 vor dem Beginn", [true, true, true], [T1, T4, T5].map((t) => /^-- Wird t1_01, t4_01 oder t5_01 noch einmal eingespielt: danach IMMER auch 20261225_t6_01/m.test(t.slice(0, t.indexOf("\nbegin;")))));
const b2 = await BESTAND(); await db.exec(RUECK); await db.exec(RUECK5); await ohne("S8 Rückweg nach dem von Teil 5: klare Meldung", RUECK, /T6: 20261225_t5_01 fehlt oder ist schon zurückgenommen/); await db.exec(RUECK4);
ok("S8 Rückbau t6, t5, t4 geht, Fahrten bleiben", b2, await BESTAND()); ok("S8 … danach gehen nur noch die ersten Formen", ["angenommen", "22023"], [await prob(ALT), await prob(STELLEN)]);
console.log(`\n${gut} von ${gut + bad} Prüfpunkten grün`); process.exit(bad ? 1 : 0);
