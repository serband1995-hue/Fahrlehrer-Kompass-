// Prüfungstestfahrt A3, App gegen Server: Was die App am Handy wirklich sendet, geht durch die echten Migrationen t1_01 bis t6_01 (PGlite), und was gespeichert ist, zeigt die App wieder an.
// Die anderen Tests prüfen beide Seiten getrennt (App mit Attrappe, SQL mit handgeschriebenen Einträgen). Hier fällt auf, wenn sie nicht zusammenpassen.
// Nur erfundene Namen und Orte (offener Atlantik), kein Netz. Braucht beides, PGlite und Playwright:
// Aufruf: NODE_PATH=/tmp/w15-pg/node_modules:$(npm root -g) node scripts/testfahrt-app-server-test.mjs   (npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17)
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
process.on("unhandledRejection", (e) => { console.log("ABBRUCH: " + String((e && e.message) || e).slice(0, 700)); process.exit(1); });
const require = createRequire(import.meta.url), { PGlite } = require("@electric-sql/pglite"), { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), ".."), mig = (n) => readFileSync(join(ROOT, `supabase/migrations/${n}.sql`), "utf8"), RUECK = readFileSync(join(ROOT, "supabase/rueckweg/20261225_t6_01_rueckweg.sql"), "utf8");
const VORHER = ["20261224_t1_01_pruefungstestfahrt", "20261224_t2_01_pruefungsreife_bestaetigung", "20261224_t3_01_testfahrt_freigabe", "20261225_t4_01_testfahrt_stellen", "20261225_t5_01_testfahrt_orte"].map(mig), T6 = mig("20261225_t6_01_testfahrt_punkte");
let gut = 0, bad = 0; const ok = (n, w, info) => { if (w === true) { gut++; console.log("ok   " + n); } else { bad++; console.log("FEHLER " + n + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 700) : "")); } };
const sort = (x) => (Array.isArray(x) ? x.map(sort) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sort(x[k])])) : x), gleich = (a, b) => JSON.stringify(sort(a)) === JSON.stringify(sort(b)); // jsonb ordnet die Felder um

/* ---------- Server: echtes Postgres mit den echten Migrationen ---------- */
const FS = "11111111-1111-4111-8111-111111111111", SA = "aaaaaaaa-0000-4000-8000-000000000005";
const db = new PGlite(), q = async (s, p) => (await db.query(s, p)).rows;
await db.exec(`
  create role anon; create role authenticated; create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to authenticated, anon;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
  create table public.fahrschulen (id uuid primary key, name text);
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true, name text);
  create table public.schueler (id text primary key, fahrschule_id uuid, fahrlehrer_id uuid, name text, status text default 'aktiv', ausbildung jsonb, praxis_bestanden_am date, inaktiv_seit date);
  create table public.schueler_vertragsdaten (schueler_id text primary key, fahrschule_id uuid, geburtsdatum date);
  create table public.fahrschule_briefkopf (fahrschule_id uuid primary key, name text default '', strasse text default '', plz text default '', ort text default '');
  create table public.aenderungsprotokoll (id bigint generated always as identity, fahrschule_id uuid, tabelle text, datensatz_id text, feld text, geaendert_von uuid, grund text);
  create function public.is_super_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin') $$;
  create function public.zm_darf(fs uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles p where p.id = auth.uid() and p.aktiv and (p.rolle = 'super_admin' or (p.fahrschule_id = fs and p.rolle in ('buero', 'fahrschule_admin')))) $$;
  insert into public.fahrschulen values ('${FS}','Fahrschule Muster');
  insert into public.profiles values ('${SA}','${FS}','super_admin',true,'Max Muster');
  insert into public.schueler values ('s1','${FS}','${SA}','Mia Muster');
`);
for (const t of VORHER) await db.exec(t);
// Eine Anfrage nach der anderen, als angemeldete Person, mit denselben Rechten wie in echt
let kette = Promise.resolve(); const TYP = { p: "jsonb", p_orte: "jsonb", p_schueler: "text", p_id: "uuid" }, protokoll = [];
const als = (fn) => (kette = kette.then(async () => { await db.exec(`set test.uid = '${SA}'; set role authenticated;`); try { return { data: await fn(), error: null }; } catch (x) { return { data: null, error: { code: x.code || "", message: x.message } }; } finally { await db.exec("reset role; set test.uid = ''"); } }));
const rufen = async (name, args) => {
  if (!/^pruefung[a-z_]+$/.test(name)) throw new Error("unbekannt: " + name);
  const k = Object.keys(args || {}), liste = name === "pruefungsreife_stand", w = k.map((x) => (TYP[x] === "jsonb" ? JSON.stringify(args[x]) : args[x])), arg = k.map((x, i) => `${x} => $${i + 1}::${TYP[x]}`).join(", ");
  const r = await als(async () => { const z = await q(liste ? `select to_jsonb(t) r from public.${name}(${arg}) t` : `select to_jsonb(public.${name}(${arg})) r`, w); return liste ? z.map((x) => x.r) : z[0].r; });
  protokoll.push({ name, args, r }); return r;
};
const lesen = (felder, filter) => als(async () => (await q(`select to_jsonb(t) r from (select ${felder.replace(/[^a-z_,]/g, "")} from public.pruefungs_testfahrten where ${filter.map(([k], i) => `${k.replace(/[^a-z_]/g, "")}::text = $${i + 1}`).join(" and ") || "true"} order by beginn desc limit 50) t`, filter.map(([, v]) => String(v)))).map((x) => x.r));
const zeile = async (id) => ((await q("select to_jsonb(t) r from public.pruefungs_testfahrten t where id = $1", [id]))[0] || {}).r, anzahl = async () => (await q("select count(*)::int n from public.pruefungs_testfahrten"))[0].n;

/* ---------- App: echter Browser ---------- */
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (a, b) => { try { const p = normalize(decodeURIComponent(a.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""), d = await readFile(join(ROOT, p === "/" ? "index.html" : p)); b.writeHead(200, { "Content-Type": TYPES[extname(p)] || "application/octet-stream" }); b.end(d); } catch { b.writeHead(404); b.end(); } });
await new Promise((r) => server.listen(0, "127.0.0.1", r)); const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), jsFehler = [];
const c = await browser.newContext({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, locale: "de-DE", timezoneId: "Europe/Berlin", serviceWorkers: "block" }), page = await c.newPage(); page.setDefaultTimeout(8000);
page.on("pageerror", (e) => jsFehler.push(e.message)); page.on("dialog", (d) => d.accept());
await page.exposeFunction("__rufen", rufen); await page.exposeFunction("__lesen", lesen);
await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort())); await page.goto(basis + "index.html", { waitUntil: "load" }); await page.waitForTimeout(400);
await page.evaluate(({ SA, FS }) => {
  for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
  TF.sperreMs = 0; _authUser = { id: SA, email: "beispiel@example.org" }; _authProfile = { id: SA, name: "Max Muster", rolle: "super_admin", fahrschule_id: FS, aktiv: true };
  const abfrage = (t) => { const f = []; let felder = "id", eins = false; const q = { select: (x) => ((felder = x || felder), q), order: () => q, limit: () => q, in: () => q, neq: () => q, eq: (k, v) => (f.push([k, v]), q), maybeSingle: () => ((eins = true), q),
    then: (a, b) => (t === "pruefungs_testfahrten" ? __lesen(felder, f).then((r) => (eins && r.data ? { data: r.data[0] || null, error: null } : r)) : Promise.resolve({ data: eins ? null : [], error: null })).then(a, b) }; return q; };
  getSupa = () => ({ from: abfrage, auth: { signOut: async () => ({}) }, rpc: (n, a) => __rufen(n, a || {}) });
  const s = { id: "s1", name: "Mia Muster", form: "B", hist: [], angelegt: "2026-01-01" }; DB.students.push(s); ensure(s);
}, { SA, FS });
const tipp = async (s) => { await page.click(s); await page.waitForTimeout(60); }, auf = (i) => tipp(`#tfVoll [data-auf="${i}"]`), haken = (i, code) => tipp(`#tfVoll [data-punkt="${i}"][data-code="${code}"]`);
const text = (s) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\u00AD/g, "").replace(/\s+/g, " ") : ""; }, s);
const fahrt = () => page.evaluate(() => JSON.parse(localStorage.getItem("kompass-testfahrt-v1") || "null")), offen = () => page.evaluate(() => (JSON.parse(localStorage.getItem("kompass-testfahrt-offen-v1") || "null") || { liste: [] }).liste);
const start = async () => { await page.evaluate(() => { TF.vergessen(); return TF.standLaden(true); }); await page.evaluate(() => routeTestfahrt("s1")); await page.waitForTimeout(200); };
let nr = 0; const lege = async (eintraege, x = {}) => { const id = "eeeeeeee-0000-4000-8000-" + String(++nr).padStart(12, "0"); await page.evaluate(({ eintraege, x, id }) => { const j = Date.now(); localStorage.setItem("kompass-testfahrt-v1", JSON.stringify(Object.assign({ uid: _authUser.id, id, sid: "s1", name: "Mia Muster", klasse: "B", soll: { gesamt: 50, fahrzeit: 25 }, phase: "auswertung", beginn: new Date(j - 3300e3).toISOString(), ende: new Date(j - 60e3).toISOString(), seit: null, gefahren: 3100, zuletzt: j - 60e3, eintraege }, x))); TF.weiter(); }, { eintraege, x, id }); return id; };
const runde = async () => { await tipp("#tfRunde"); await page.waitForFunction(() => !document.querySelector("#tfVoll:not([hidden])")); await page.waitForTimeout(300); };
const O = (s, o, n, x) => Object.assign({ s, k: "ort", o, n }, x);

// ---- 1. Server noch auf dem Stand von t5_01: neue App, nichts Neues, alte Einträge gehen
await start(); ok("1a neue App, Server ohne t6_01: „punkte“ ist 0, kein Eingang zu den Tasten", !(await page.$("#tfTasten")) && !!(await page.$("#tfStart")) && (await page.evaluate(() => JSON.parse(localStorage.getItem("kompass-testfahrt-liste-v1")).punkte)) === 0);
const A1 = [{ s: 120, k: "beo" }, { s: 600, k: "pos", e: true }, { s: 700, k: "gut" }, { s: 900, k: "stop" }], A2 = [O(10, "rechts_vor_links", 1), { s: 14, k: "beo", z: 1 }, O(40, "einparken", 2), { s: 45, k: "bed", e: true, z: 2 }, O(90, "merken", 3), { s: 95, k: "gut", z: 3 }, { s: 200, k: "stop" }];
for (const [n, l] of [["A1 (nur Bewertungen)", A1], ["A2 (mit Stellen)", A2]]) { const id = await lege(l); await runde(); ok(`1b alte Einträge ${n}: angenommen und unverändert gespeichert`, gleich((await zeile(id) || {}).eintraege, l) && !(await offen()).length, await offen()); }
// Punkte im Handy (Server war schon weiter und ist zurückgenommen): sichtbar abgelehnt, bleibt im Handy
const MITF = [O(20, "einparken", 1, { kz: 3 }), { s: 22, k: "bed", z: 1, f: ["lenkung", "korrekturzuege"] }, O(60, "autobahn", 2)]; const wartet = await lege(MITF); await runde();
ok("1c Fahrt mit Punkten an den alten Server: abgelehnt mit Grund, bleibt im Handy", !(await zeile(wartet)) && (await offen()).length === 1 && (await offen())[0].fehler === "Die Einträge der Fahrt sind ungültig.", await offen());

// ---- 2. t6_01 einspielen: Dieselbe Fahrt geht, dann der ganze Weg am Handy
await db.exec(T6); await page.evaluate(() => TF.standLaden(true)); await page.evaluate((id) => routeTestfahrtAnsehen(id), wartet); await page.waitForTimeout(150); await tipp("#tfNochmal"); await page.waitForTimeout(400);
ok("2a nach t6_01 klappt „Jetzt senden“, unverändert gespeichert", gleich((await zeile(wartet) || {}).eintraege, MITF) && !(await offen()).length, await offen());
await start(); ok("2b der Server meldet „punkte“, der Eingang zu den Tasten ist da", !!(await page.$("#tfTasten")));
await tipp("#tfTasten"); await tipp('[data-taste="3"]'); await tipp("#tfTausch"); await tipp('[data-neu="umkehren"]'); await tipp("#tfZu"); await tipp("#tfStart");
await page.evaluate(() => { const o = JSON.parse(localStorage.getItem("kompass-testfahrt-v1")); o.seit -= 55 * 60000; o.beginn = new Date(new Date(o.beginn).getTime() - 55 * 60000).toISOString(); localStorage.setItem("kompass-testfahrt-v1", JSON.stringify(o)); TF.weiter(); });
for (const s of ["[data-o=rechts_vor_links]", "[data-k=beo]", "[data-o=umkehren]", "[data-k=stop]", "[data-o=merken]"]) { await tipp("#tfVoll " + s); await page.waitForTimeout(1050); }
await tipp("#tfPause"); await tipp("#tfEnde"); await tipp("#tfStellen");
const wo = async (f) => (await fahrt()).eintraege.findIndex(f);
await auf(await wo((x) => x.o === "rechts_vor_links")); { const i = await wo((x) => x.o === "rechts_vor_links"); await haken(i, "vorfahrt"); await haken(i, "zu_schnell"); await tipp(`#tfVoll .tf-schwere [data-schwer="${await wo((x) => x.k === "tem")}"][data-wert="1"]`); }
await auf(await wo((x) => x.k === "stop")); await haken(await wo((x) => x.k === "stop"), "ein_worte"); await haken(await wo((x) => x.k === "stop"), "ein_bremse");
{ const i = await wo((x) => x.o === "merken"); await auf(i); await page.selectOption(`[data-schild="${i}"]`, "einparken"); for (let n = 0; n < 3; n++) await tipp(`[data-zug="${i}"][data-schritt="1"]`); await haken(i, "parkstand"); }
const imHandy = await fahrt(); ok("2c Gegenstück: im Handy stehen die Merker, die nie gesendet werden dürfen", imHandy.eintraege.some((x) => x.neu) && imHandy.eintraege.some((x) => x.gemerkt));
await tipp("#tfZu"); protokoll.length = 0; await runde();
{ const z = await zeile(imHandy.id), ges = (protokoll.find((x) => x.name === "pruefungs_testfahrt_speichern") || { args: { p: {} } }).args.p.eintraege, form = ((z || {}).eintraege || []).map((x) => [x.k, x.o || null, x.z || null, x.e || false, x.f || null, x.kz === undefined ? null : x.kz]);
  ok("2d ganzer Weg am Handy: vom Server angenommen, gespeichert = gesendet", !!z && gleich(z.eintraege, ges) && !(await offen()).length, await offen());
  const soll = [["ort", "rechts_vor_links", null, false, null, null], ["tem", null, 1, true, ["zu_schnell"], null], ["beo", null, 1, false, ["vorfahrt"], null], ["ort", "umkehren", null, false, null, null], ["stop", null, 2, false, ["ein_worte", "ein_bremse"], null], ["ort", "einparken", null, false, null, 3], ["pos", null, 3, false, ["parkstand"], null]], geordnet = (l) => l.map((x) => JSON.stringify(x)).sort();
  ok("2e es steht genau das drin, was getippt wurde", gleich(geordnet(form), geordnet(soll)), form);
  await page.evaluate(() => { TF.vergessen(); return TF.standLaden(true); }); await page.evaluate(() => TF.listeLaden("s1")); await page.evaluate((id) => routeTestfahrtAnsehen(id), imHandy.id); await page.waitForTimeout(150); const t = await text("#view");
  ok("2f frisch vom Server geladen: Punkte, Zahl und Schild sind wieder lesbar", /Vorfahrt oder Vorrang nicht beachtet/.test(t) && /Zu schnell/.test(t) && /Mit Worten · Mit der Bremse/.test(t) && /3 Korrekturzüge/.test(t) && /Umkehren/.test(t) && /Schräg oder über der Markierung/.test(t) && !/neu laden/.test(t), t); }

// ---- 3. Alles, was die Auswahl überhaupt hergibt: an jeder der 22 Stellen jeder Haken, dazu jeder Bereich ohne Stelle
{ const alles = await page.evaluate(() => { let l = TK.ORTE.map((x, i) => ({ s: i * 60, k: "ort", o: x.o, n: i + 1 })), t = 0; for (const x of TK.ORTE) { const da = () => l.findIndex((y) => y.o === x.o); for (const p of TK.punkteFuer(l, da())) { l = TK.punktSetzen(l, da(), p.c, true); t++; } }
    l = TK.zuegeSetzen(l, l.findIndex((x) => x.o === "einparken"), 1); for (const k of Object.keys(TK.PUNKTE)) l.push({ s: 3000, k, e: k !== "stop" });
    for (let i = 0; i < l.length; i++) if (l[i].k !== "ort") for (const p of TK.punkteFuer(l, i)) { l = TK.punktSetzen(l, i, p.c, true); t++; } return { l, t }; });
  const id = await lege(alles.l); await tipp("#tfStellen"); await tipp("#tfZu"); await runde(); const z = (await zeile(id) || {}).eintraege || [], codes = new Set(z.flatMap((x) => x.f || []));
  ok("3a jeder mögliche Haken an jeder Stelle und jedem Fehler wird angenommen", z.length === alles.l.length && gleich(z.map((x) => x.f || 0), alles.l.map((x) => x.f || 0)) && alles.t > 200, [z.length, alles.l.length, alles.t, await offen()]);
  ok("3b damit gingen alle 55 Punkte und alle 22 Schilder einmal durch den echten Server", codes.size === 55 && new Set(z.filter((x) => x.o).map((x) => x.o)).size === 22, [codes.size]);
  const voll = Array.from({ length: 300 }, (_, i) => { const k = ["beo", "pos", "tem", "ver", "bed", "stop"][i % 6]; return { s: i, k, f: [...new Set(z.filter((x) => x.k === k).flatMap((x) => x.f || []))] }; }), id2 = await lege(voll); await runde();
  ok("3c 300 Einträge mit allen Punkten ihres Bereichs: angenommen und vollständig", gleich((await zeile(id2) || {}).eintraege, voll), await offen()); }
for (const kz of [0, 20]) { const l = [O(5, "einparken", 1, { kz })], id = await lege(l); await runde(); ok(`3d ${kz} Korrekturzüge kommen als ${kz} an`, gleich((await zeile(id) || {}).eintraege, l), await offen()); }

// ---- 4. Alte Einträge an den neuen Server, kaputte Angaben im Speicher
for (const [n, l] of [["A1", A1], ["A2", A2], ["leer", []]]) { const id = await lege(l); await runde(); ok(`4a alte Einträge ${n} an den neuen Server: angenommen und unverändert`, gleich((await zeile(id) || {}).eintraege, l), await offen()); }
{ const id = await lege([O(5, "stopp", 1, { kz: 4, gemerkt: true }), { s: 6, k: "beo", z: 1, f: ["vorfahrt", "vorfahrt", "zu_schnell", 7, "<b>"], neu: true, lat: 1 }, { s: 7, k: "gut", z: 1, f: ["vorfahrt"] }, { s: 8, k: "pos", f: 7 }, O(9, "einparken", 2, { kz: "3" }), O(10, "einparken", 3, { kz: 99 })]); await runde();
  ok("4b kaputte Angaben: Die App räumt so auf, dass der Server annimmt", gleich((await zeile(id) || {}).eintraege, [O(5, "stopp", 1), { s: 6, k: "beo", z: 1, f: ["vorfahrt"] }, { s: 7, k: "gut", z: 1 }, { s: 8, k: "pos" }, O(9, "einparken", 2), O(10, "einparken", 3)]), [await zeile(id), await offen()]); }

// ---- 5. Prüfungsreif mit Unterschriften, Orte zu einer benannten Stelle
{ const id = await lege([O(20, "einparken", 1, { kz: 2, gemerkt: true, g: { a: 1000, m: 20000, v: 0, p: [10.00252, -40.5] } }), { s: 21, k: "pos", z: 1, f: ["bordstein"], neu: true }], { gps: true }); await tipp("#tfReif"); await page.check("#tfFz"); await page.check("#tfPf");
  for (const k of ["L", "S"]) { const e = page.locator("#tfSig" + k); await e.scrollIntoViewIfNeeded(); const b = await e.boundingBox(); await page.mouse.move(b.x + 30, b.y + 70); await page.mouse.down(); for (const [x, y] of [[60, 30], [90, 95], [130, 40], [180, 80], [230, 50]]) await page.mouse.move(b.x + x, b.y + y, { steps: 4 }); await page.mouse.up(); }
  ok("5a Nachweis sagt, wo die Einzelheiten stehen", /Die Einzelheiten stehen unter „Alle Stellen“\./.test(await text("#tfVoll"))); await tipp("#tfSpeichern"); await page.waitForTimeout(700); const z = await zeile(id), o = (await q("select * from public.pruefungs_testfahrt_orte where testfahrt_id = $1", [id]))[0];
  ok("5b „Prüfungsreif“ mit Punkt und Zahl gespeichert, mit beiden Unterschriften", !!z && z.ergebnis === "reif" && gleich(z.eintraege, [O(20, "einparken", 1, { kz: 2 }), { s: 21, k: "pos", z: 1, f: ["bordstein"] }]) && /^data:image\/jpeg/.test(z.unterschrift_lehrer) && /^data:image\/jpeg/.test(z.unterschrift_schueler), [z && z.eintraege, await offen()]);
  ok("5c der Ort der benannten Stelle liegt getrennt, im Nachweis steht keiner", !!o && gleich((o.orte || []).map((x) => x.n), [1]) && !/40\.5|lat|lon/.test(JSON.stringify(z.eintraege)), o); }

// ---- 6. Rückweg: gespeicherte Fahrten bleiben in der App lesbar
{ const n = await anzahl(); await db.exec(RUECK); await start(); await page.evaluate(() => TF.listeLaden("s1")); await page.evaluate((id) => routeTestfahrtAnsehen(id), imHandy.id); await page.waitForTimeout(150);
  ok("6 nach dem Rückweg: nichts zum Ändern, gespeicherte Punkte weiter lesbar, keine Fahrt verloren", (await anzahl()) === n && /Vorfahrt oder Vorrang nicht beachtet/.test(await text("#view")) && /3 Korrekturzüge/.test(await text("#view")) && (await page.evaluate(() => { routeTestfahrt("s1"); return !document.getElementById("tfTasten"); }))); }
ok("keine JS-Fehler", !jsFehler.length, jsFehler);
console.log(`\n${gut} von ${gut + bad} Prüfpunkten grün`); await browser.close(); server.close(); await db.close(); process.exit(bad ? 1 : 0);
