// W45 (Fehlersuche 06.12.2026): Reparaturen an der Server-Funktion public-booking – ohne Netz, mit Attrappe statt Datenbank
// und statt Mail-Dienst (es geht keine echte Mail raus). Prüft:
//  * wer buchbar ist (aktiv, Rolle, Leitung nur mit faehrt_selbst, nicht ohne App, Fahrschule aktiv), doppelter Link-Name → 409 statt 500
//  * month/typ/date-Prüfung, typ muss zum Auto passen, verkauftes Auto nicht buchbar, ausgefallenes schon
//  * Stamm-Auto: verkauftes/ausgefallenes anderes Auto zählt nicht
//  * Honigtopf-Feld, Grenze je Kontakt über alle Fahrlehrer, Grenze je IP (nur Hash gespeichert), 15/h ohne stornierte
//  * teacher_update: Lesefehler → 503 (Merker bleibt), Mail-Fehler → absage_mail_offen, doppelt → nur eine Mail
//  * send_reminders: keine Erinnerung für abgesagte/gelöschte Stunden, offene Absage-Mails werden nachgeholt
//  * alte Datenbank ohne W45-Spalten: Buchen klappt wie vorher
// Aufruf: NODE_PATH=$(npm root -g) node scripts/w45-buchung-test.mjs
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
let quelle = readFileSync(join(ROOT, "supabase/functions/public-booking/index.ts"), "utf8");
quelle = quelle.replace(/^import \{ createClient \} from .*$/m, "const { createClient } = globalThis.__supa;")
  .replace(/^import webpush from .*$/m, "const webpush = { setVapidDetails() {}, async sendNotification() {} };")
  .replace('"./regeln.ts"', '"./regeln.mjs"').replace('"./nachbesetzung.ts"', '"./nachbesetzung.mjs"'); // Terminregeln (T3): eigene Datei neben index.ts
const mod = await import("node:module");
const js = typeof mod.stripTypeScriptTypes === "function" ? mod.stripTypeScriptTypes(quelle, { mode: "strip" })
  : (() => { const ts = require("typescript"); return ts.transpileModule(quelle, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText; })();

const FS = "11111111-1111-4111-8111-111111111111", FS2 = "22222222-2222-4222-8222-222222222222", FSAUS = "33333333-3333-4333-8333-333333333333";
const PA = "aaaaaaaa-0000-4000-8000-000000000002", RA = "aaaaaaaa-0000-4000-8000-000000000003", EM = "aaaaaaaa-0000-4000-8000-000000000004";
const Q2 = "bbbbbbbb-0000-4000-8000-000000000001", VK = "bbbbbbbb-0000-4000-8000-000000000002", AF = "bbbbbbbb-0000-4000-8000-000000000003", RAALT = "bbbbbbbb-0000-4000-8000-000000000004", AUT = "bbbbbbbb-0000-4000-8000-000000000005";
const d0 = new Date(); d0.setDate(d0.getDate() + 21); while (d0.getDay() !== 1) d0.setDate(d0.getDate() + 1);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const TAG = iso(d0);
const workCfg = { blockMin: 90, vorMittag: { von: "08:00", bis: "12:30" }, nachMittag: { von: "13:00", bis: "17:30" } };
const leer = () => ({ workCfg, lessons: [], termine: [] });
let T;
function neuStart() {
  T = {
    profiles: [
      { id: PA, slug: "patrick", fahrschule_id: FS, rolle: "fahrlehrer", aktiv: true },
      { id: RA, slug: "rami", fahrschule_id: FS, rolle: "fahrlehrer" },
      { id: EM, slug: "emel", fahrschule_id: FS2, rolle: "fahrlehrer", aktiv: true },
      { id: "p-ohne", slug: "ohneapp", fahrschule_id: FS, rolle: "fahrlehrer", ohne_app: true },
      { id: "p-inaktiv", slug: "weg", fahrschule_id: FS, rolle: "fahrlehrer", aktiv: false },
      { id: "p-buero", slug: "buero", fahrschule_id: FS, rolle: "buero" },
      { id: "p-leitung", slug: "leitung", fahrschule_id: FS, rolle: "fahrschule_admin", faehrt_selbst: false },
      { id: "p-leitungf", slug: "leitungf", fahrschule_id: FS, rolle: "fahrschule_admin", faehrt_selbst: true },
      { id: "p-fsaus", slug: "fsaus", fahrschule_id: FSAUS, rolle: "fahrlehrer" },
      { id: "p-solo", slug: "solo", fahrschule_id: null, rolle: "fahrlehrer" },
      // doppelter Link-Name: zwei buchbare → nicht eindeutig; „doppelt2“: einer davon inaktiv → eindeutig
      { id: "p-d1", slug: "doppelt", fahrschule_id: FS, rolle: "fahrlehrer" }, { id: "p-d2", slug: "doppelt", fahrschule_id: FS, rolle: "fahrlehrer" },
      { id: "p-e1", slug: "doppelt2", fahrschule_id: FS, rolle: "fahrlehrer" }, { id: "p-e2", slug: "doppelt2", fahrschule_id: FS, rolle: "fahrlehrer", aktiv: false },
    ],
    fahrschulen: [{ id: FS, aktiv: true }, { id: FS2, aktiv: true }, { id: FSAUS, aktiv: false }],
    snapshots: [PA, RA, EM, "p-leitungf", "p-solo", "p-d1", "p-d2", "p-e1", "p-fsaus"].map((id) => ({ user_id: id, data: leer() })),
    fahrschule_fahrzeuge: [
      { id: Q2, name: "Q2 Schalter", typ: "schalt", aktiv: true, status: "faehrt", fahrschule_id: FS, fahrlehrer_ids: [PA, RA] },
      { id: VK, name: "Verkauft", typ: "schalt", aktiv: true, status: "verkauft", fahrschule_id: FS, fahrlehrer_ids: [PA] },
      { id: AF, name: "Ausgefallen", typ: "schalt", aktiv: true, status: "ausgefallen", fahrschule_id: FS, fahrlehrer_ids: [PA] },
      { id: RAALT, name: "Ramis altes", typ: "schalt", aktiv: true, status: "verkauft", fahrschule_id: FS, fahrlehrer_ids: [RA] }, // zählt nicht als Ramis eigenes Auto
      { id: AUT, name: "Automatik", typ: "automatik", aktiv: true, status: "faehrt", fahrschule_id: FS, fahrlehrer_ids: [PA] },
    ],
    kalender_termine: [
      { id: "k-rami", fahrlehrer_id: RA, fahrschule_id: FS, datum: TAG, von: "09:30", bis: "11:00", art: "fahrstunde", fahrzeug: null, geloescht: false }, // ohne Auto, Q2 ist Ramis Stamm-Auto
    ],
    public_bookings: [],
  };
}
neuStart();
let fehlerTab = null, fehlendeSpalten = [], mails = [], mailKaputt = false;
const SPALTEN_W45 = ["kontakt_email", "kontakt_telefon", "ip_hash", "absage_mail_offen"];
function builder(tab) {
  const f = []; let einzel = null, kopf = false, ins = null, upd = null, mitSelect = false, lim = null, spalten = [];
  const b = {
    select(c, o) { if (o && o.head) kopf = true; if (upd || ins) mitSelect = true; return b; },
    eq(k, v) { spalten.push(k); f.push((r) => (r[k] ?? null) === v); return b; }, neq(k, v) { spalten.push(k); f.push((r) => r[k] !== v); return b; },
    gte(k, v) { spalten.push(k); f.push((r) => String(r[k]) >= String(v)); return b; }, lte(k, v) { f.push((r) => String(r[k]) <= String(v)); return b; }, lt(k, v) { f.push((r) => r[k] == null || String(r[k]) < String(v)); return b; },
    in(k, v) { f.push((r) => v.includes(r[k])); return b; }, is(k, v) { spalten.push(k); f.push((r) => (r[k] ?? null) === v); return b; },
    not(k, op, v) { f.push((r) => (r[k] ?? null) !== null); return b; }, order() { return b; }, limit(n) { lim = n; return b; },
    single() { einzel = "s"; return b; }, maybeSingle() { einzel = "m"; return b; },
    insert(z) { ins = z; return b; }, update(z) { upd = z; return b; }, delete() { return b; },
    then(ok, nein) {
      const fertig = (x) => Promise.resolve(x).then(ok, nein);
      if (fehlerTab === tab) return fertig({ data: null, count: null, error: { code: "XX000", message: "kaputt" } });
      const neueSpalten = Object.keys(ins || upd || {}).concat(spalten);
      if (tab === "public_bookings" && neueSpalten.some((k) => fehlendeSpalten.includes(k))) return fertig({ data: null, count: null, error: { code: "PGRST204", message: "column not found" } });
      if (ins) { const z = Object.assign({ id: "pb" + (T[tab].length + 1), storno_token: "00000000-0000-4000-8000-00000000000" + T[tab].length, created_at: new Date().toISOString(), status: "bestaetigt", reminder_sent: false }, ins); T[tab].push(z); return fertig({ data: z, error: null }); }
      let rows = (T[tab] || []).filter((r) => f.every((g) => g(r)));
      if (upd) { rows.forEach((r) => Object.assign(r, upd)); return fertig({ data: mitSelect ? rows.map((r) => ({ id: r.id })) : null, error: null }); }
      if (lim) rows = rows.slice(0, lim);
      if (kopf) return fertig({ count: rows.length, error: null });
      return fertig({ data: einzel ? rows[0] || null : rows, error: null });
    },
  };
  return b;
}
const CRON = "c".repeat(40);
let angemeldet = PA;
globalThis.__supa = { createClient: () => ({ from: builder,
  rpc: async (_n, a = {}) => ({ data: a.secret_name === "resend_api_key" ? "re_test" : a.secret_name === "booking_cron_secret" ? CRON : null, error: null }),
  auth: { getUser: async (jwt) => ({ data: jwt ? { user: { id: angemeldet } } : null, error: null }) } }) };
globalThis.fetch = async (url, opt) => { // Attrappe Mail-Dienst – keine echte Mail
  if (String(url).includes("resend")) { const b = JSON.parse(opt.body); if (mailKaputt) return { ok: false, status: 500, text: async () => "kaputt" }; mails.push({ an: b.to[0], betreff: b.subject }); return { ok: true, status: 200, text: async () => "" }; }
  throw new Error("kein Netz im Test: " + url);
};
let handler;
globalThis.Deno = { env: { get: (k) => (k === "SUPABASE_SERVICE_ROLE_KEY" ? "service-test-schluessel" : "x") }, serve: (fn) => { handler = fn; } };
const dir = mkdtempSync(join(tmpdir(), "w45-"));
writeFileSync(join(dir, "fn.mjs"), js);
{ const rq = readFileSync(join(ROOT, "supabase/functions/public-booking/regeln.ts"), "utf8");
  writeFileSync(join(dir, "regeln.mjs"), typeof mod.stripTypeScriptTypes === "function" ? mod.stripTypeScriptTypes(rq, { mode: "strip" })
    : require("typescript").transpileModule(rq, { compilerOptions: { module: require("typescript").ModuleKind.ESNext, target: require("typescript").ScriptTarget.ES2022 } }).outputText); }
const warn = console.warn; console.warn = () => {}; console.error = () => {};
{ const nq = readFileSync(join(ROOT, "supabase/functions/public-booking/nachbesetzung.ts"), "utf8").replace('"./regeln.ts"', '"./regeln.mjs"'); // R2/T3: neue Datei neben index.ts
  writeFileSync(join(dir, "nachbesetzung.mjs"), typeof mod.stripTypeScriptTypes === "function" ? mod.stripTypeScriptTypes(nq, { mode: "strip" })
    : require("typescript").transpileModule(nq, { compilerOptions: { module: require("typescript").ModuleKind.ESNext, target: require("typescript").ScriptTarget.ES2022 } }).outputText); }
await import(pathToFileURL(join(dir, "fn.mjs")).href);

let bad = 0, n = 0;
const ok = (name, e, i) => { n++; const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", name, "erwartet", a, "ist", b); } else console.log("ok ", name); };
const rufe = async (q, body, kopf = {}) => { const r = await handler(new Request("https://x/public-booking?" + q, body ? { method: "POST", body: JSON.stringify(body), headers: kopf } : { headers: kopf })); return { status: r.status, data: await r.json() }; };
const slots = async (q) => { const r = await rufe("action=slots&typ=schalt&date=" + TAG + q); return r.status === 200 ? r.data.slots.map((s) => s.von) : r.status + " " + r.data.error; };
const ALLE = ["08:00", "09:30", "11:00", "13:00", "14:30", "16:00"];

// ---- 2) Wer ist buchbar ----
ok("Fahrlehrer normal → Fenster", ALLE, await slots("&lehrer=patrick"));
ok("ohne App → 404 (vorher: alles frei, weil kein Kalender-Stand)", "404 Fahrlehrer nicht gefunden", await slots("&lehrer=ohneapp"));
ok("inaktiv → 404", "404 Fahrlehrer nicht gefunden", await slots("&lehrer=weg"));
ok("Büro-Zugang → 404", "404 Fahrlehrer nicht gefunden", await slots("&lehrer=buero"));
ok("Leitung ohne fährt selbst → 404 (auch ohne Auto-Link)", "404 Fahrlehrer nicht gefunden", await slots("&lehrer=leitung"));
ok("Leitung fährt selbst → Fenster", ALLE, await slots("&lehrer=leitungf"));
ok("Fahrschule abgeschaltet → 404", "404 Fahrlehrer nicht gefunden", await slots("&lehrer=fsaus"));
ok("ohne Fahrschule (Einzel-Fahrlehrer) → Fenster", ALLE, await slots("&lehrer=solo"));
ok("unbekannter Link-Name → 404 statt 500", "404 Fahrlehrer nicht gefunden", await slots("&lehrer=gibtsnicht"));
const dop = await rufe("action=slots&typ=schalt&date=" + TAG + "&lehrer=doppelt");
ok("doppelter Link-Name, beide buchbar → 409 mit klarer Meldung (vorher 500)", [409, true], [dop.status, /nicht eindeutig/.test(dop.data.error)]);
ok("doppelter Link-Name, nur einer buchbar → der gilt", ALLE, await slots("&lehrer=doppelt2"));
ok("buchen bei Fahrlehrer ohne App → 404, nichts gespeichert", [404, 0], [(await rufe("action=book&lehrer=ohneapp", { typ: "schalt", subtyp: "uebung", date: TAG, von: "08:00", bis: "09:30", name: "Max" })).status, T.public_bookings.length]);

// ---- 5) month / typ ----
const mon = TAG.slice(0, 7);
const av = (m, q = "") => rufe(`action=availability&typ=schalt&month=${m}&lehrer=patrick${q}`).then((r) => r.status);
ok("month gültig → 200", 200, await av(mon));
ok("month 13 → 400", 400, await av(mon.slice(0, 4) + "-13"));
ok("month 00 → 400", 400, await av(mon.slice(0, 4) + "-00"));
ok("month absurdes Jahr 9999 → 400", 400, await av("9999-01"));
ok("month Jahr 1999 → 400", 400, await av("1999-05"));
ok("typ unbekannt → 400", 400, (await rufe(`action=availability&typ=lkw&month=${mon}&lehrer=patrick`)).status);
ok("slots: Datum weit in der Zukunft → 400", 400, (await rufe("action=slots&typ=schalt&date=2999-01-04&lehrer=patrick")).status);
{ const r = await rufe(`action=slots&typ=automatik&date=${TAG}&lehrer=patrick&auto=${Q2}`); ok("Auto-Link: typ passt nicht zum Auto (automatik auf Schalter) → 404", "404 Fahrzeug nicht gefunden", r.status + " " + r.data.error); }
ok("Auto-Link: typ passt (automatik auf Automatik) → Fenster", 200, (await rufe(`action=slots&typ=automatik&date=${TAG}&lehrer=patrick&auto=${AUT}`)).status);
ok("buchen: typ passt nicht zum Auto → 404", 404, (await rufe(`action=book&lehrer=patrick&auto=${Q2}`, { typ: "automatik", subtyp: "uebung", date: TAG, von: "08:00", bis: "09:30", name: "Max" })).status);

// ---- 3) verkauft / ausgefallen / Stamm ----
ok("Auto verkauft → 404", "404 Fahrzeug nicht gefunden", await slots("&lehrer=patrick&auto=" + VK));
ok("Auto ausgefallen → bleibt buchbar", ALLE, await slots("&lehrer=patrick&auto=" + AF));
ok("Q2: Ramis verkauftes anderes Auto zählt nicht → Q2 ist sein Stamm-Auto, sein Termin ohne Auto belegt 09:30", ALLE.filter((z) => z !== "09:30"), await slots("&lehrer=patrick&auto=" + Q2));
T.fahrschule_fahrzeuge.find((a) => a.id === RAALT).status = "faehrt";
ok("… wenn das andere Auto fährt, ist Q2 nicht Ramis Stamm-Auto → 09:30 frei", ALLE, await slots("&lehrer=patrick&auto=" + Q2));
T.fahrschule_fahrzeuge.find((a) => a.id === RAALT).status = "ausgefallen";
ok("… anderes Auto ausgefallen → Q2 wieder Stamm-Auto (lieber belegt als doppelt)", ALLE.filter((z) => z !== "09:30"), await slots("&lehrer=patrick&auto=" + Q2));
const ohneStatus = T.fahrschule_fahrzeuge.map((a) => { const c = Object.assign({}, a); delete c.status; return c; });
const merk = T.fahrschule_fahrzeuge; T.fahrschule_fahrzeuge = ohneStatus;
ok("alte Datenbank ohne Spalte status → wie vorher (verkauftes Auto nicht erkennbar, aber kein Fehler)", 200, (await rufe(`action=slots&typ=schalt&date=${TAG}&lehrer=patrick&auto=${VK}`)).status);
T.fahrschule_fahrzeuge = merk;

// ---- 4) Missbrauch ----
const buch = (lehrer, von, extra = {}, kopf = {}) => rufe("action=book&lehrer=" + lehrer, Object.assign({ typ: "schalt", subtyp: "uebung", date: TAG, von, bis: { "08:00": "09:30", "09:30": "11:00", "11:00": "12:30", "13:00": "14:30", "14:30": "16:00", "16:00": "17:30" }[von], name: "Max Muster" }, extra), kopf);
ok("Honigtopf ausgefüllt → 400, nichts gespeichert, keine Mail", [400, 0, 0], [(await buch("patrick", "08:00", { webseite: "http://spam", email: "a@b.de" })).status, T.public_bookings.length, mails.length]);
ok("Honigtopf leer → gebucht", 200, (await buch("patrick", "08:00", { webseite: "", email: "Max@Example.de", telefon: "+49 151 2345678" }, { "x-forwarded-for": "203.0.113.7, 10.0.0.1" })).status);
const z1 = T.public_bookings[0];
ok("Kontakt normiert gespeichert (E-Mail klein, Telefon Ziffern +49→0)", ["max@example.de", "01512345678"], [z1.kontakt_email, z1.kontakt_telefon]);
ok("IP nur als Hash (32 Hex-Zeichen), nicht im Klartext", [true, false], [/^[0-9a-f]{32}$/.test(z1.ip_hash || ""), JSON.stringify(z1).includes("203.0.113.7")]);
ok("2. und 3. offener Termin derselben E-Mail (auch bei anderem Fahrlehrer) → gebucht", [200, 200], [(await buch("patrick", "09:30", { email: "max@example.de" })).status, (await buch("rami", "08:00", { email: "MAX@example.de" })).status]);
const vierte = await buch("emel", "08:00", { email: "max@example.de" });
ok("4. offener Termin derselben E-Mail bei einem ANDEREN Fahrlehrer (andere Fahrschule) → 429", 429, vierte.status);
const telVoll = await buch("emel", "09:30", { telefon: "0151 234 5678" });
ok("Telefon in anderer Schreibweise zählt mit (1 offen) → noch erlaubt", 200, telVoll.status);
// alte Zeile ohne kontakt_* (vor W45 gebucht) zählt über den Rohtext
T.public_bookings.push({ id: "alt1", fahrlehrer_id: RA, status: "bestaetigt", datum: TAG, von: "16:00", bis: "17:30", schueler_email: "alt@x.de", created_at: "2000-01-01" });
T.public_bookings.push({ id: "alt2", fahrlehrer_id: EM, status: "bestaetigt", datum: TAG, von: "16:00", bis: "17:30", schueler_email: "alt@x.de", created_at: "2000-01-01" });
T.public_bookings.push({ id: "alt3", fahrlehrer_id: PA, status: "bestaetigt", datum: TAG, von: "16:00", bis: "17:30", schueler_email: "alt@x.de", created_at: "2000-01-01" });
ok("alte Zeilen ohne normierten Kontakt zählen über den Rohtext mit → 429", 429, (await buch("rami", "09:30", { email: "alt@x.de" })).status);
// IP-Grenze: 8 je Stunde
neuStart(); mails = [];
const ipKopf = { "x-forwarded-for": "198.51.100.9" };
const lehrerReihe = ["patrick", "rami", "solo", "leitungf"], zeitenReihe = ["08:00", "09:30", "11:00", "13:00", "14:30", "16:00"];
let gebucht = 0, ersteSperre = null;
for (let i = 0; i < 14; i++) T.public_bookings.push({ id: "ip" + i, fahrlehrer_id: "andere-" + i, status: "storniert", datum: TAG, von: "07:00", bis: "07:30", ip_hash: null, created_at: new Date().toISOString() });
for (let i = 0; i < 4; i++) { const r = await buch(lehrerReihe[i % 4], zeitenReihe[0], { name: "Person " + i }, ipKopf); if (r.status === 200) gebucht++; else if (!ersteSperre) ersteSperre = r.status; }
const hash1 = T.public_bookings.find((b) => b.ip_hash)?.ip_hash; T.public_bookings.filter((b) => b.id.startsWith("ip")).forEach((b) => { b.ip_hash = hash1; });
for (let i = 4; i < 10; i++) { const r = await buch(lehrerReihe[i % 4], zeitenReihe[Math.floor(i / 4)], { name: "Person " + i }, ipKopf); if (r.status === 200) gebucht++; else if (!ersteSperre) ersteSperre = r.status; }
ok("je IP höchstens 20 Buchungen je Stunde (auch stornierte zählen): 4 + 14 stornierte + 2 → die 21. → 429", [6, 429], [gebucht, ersteSperre]);
ok("andere IP bucht weiter", 200, (await buch("emel", "08:00", {}, { "x-forwarded-for": "198.51.100.10" })).status);
// 15/h je Fahrlehrer ohne stornierte
neuStart();
for (let i = 0; i < 15; i++) T.public_bookings.push({ id: "s" + i, fahrlehrer_id: PA, status: i < 3 ? "storniert" : "bestaetigt", datum: TAG, von: "07:00", bis: "07:30", created_at: new Date().toISOString() });
ok("15/h-Zähler: 15 neue, davon 3 storniert → noch buchbar", 200, (await buch("patrick", "08:00")).status);
T.public_bookings.push({ id: "s15", fahrlehrer_id: PA, status: "bestaetigt", datum: TAG, von: "07:00", bis: "07:30", created_at: new Date().toISOString() });
T.public_bookings.push({ id: "s16", fahrlehrer_id: PA, status: "bestaetigt", datum: TAG, von: "07:00", bis: "07:30", created_at: new Date().toISOString() });
ok("15/h-Zähler: 15 nicht stornierte → 429", 429, (await buch("patrick", "09:30")).status);
// alte Datenbank ohne W45-Spalten: Buchen geht wie vorher
neuStart(); fehlendeSpalten = SPALTEN_W45;
const altDb = await buch("patrick", "08:00", { email: "x@y.de", telefon: "0151 1" }, ipKopf);
ok("alte Datenbank (Spalten fehlen) → Buchung gespeichert ohne Schutz-Spalten", [200, 1, undefined], [altDb.status, T.public_bookings.length, T.public_bookings[0] && T.public_bookings[0].kontakt_email]);
for (const v of ["09:30", "11:00"]) await buch("patrick", v, { email: "x@y.de" });
ok("alte Datenbank: Kontakt-Grenze greift weiter über den Rohtext → 429", 429, (await buch("rami", "08:00", { email: "x@y.de" })).status);
fehlendeSpalten = [];

// ---- Fehlersucher Daten W45: alte Typ-Schreibweisen am Auto ----
neuStart();
T.fahrschule_fahrzeuge.find((a) => a.id === Q2).typ = "Schalter ";
ok("Auto mit altem Typ „Schalter “ bleibt mit typ=schalt buchbar", 200, (await rufe(`action=slots&typ=schalt&date=${TAG}&lehrer=patrick&auto=${Q2}`)).status);
ok("… aber nicht mit typ=automatik", 404, (await rufe(`action=slots&typ=automatik&date=${TAG}&lehrer=patrick&auto=${Q2}`)).status);
T.fahrschule_fahrzeuge.find((a) => a.id === Q2).typ = "lkw";
ok("Auto mit anderem Typ (Lkw) sperrt den Link nicht", 200, (await rufe(`action=slots&typ=schalt&date=${TAG}&lehrer=patrick&auto=${Q2}`)).status);
// IP: x-forwarded-for vorne selbst befüllt → zählt der vom Dienst gesetzte Eintrag
neuStart();
await buch("patrick", "08:00", {}, { "cf-connecting-ip": "198.51.100.77", "x-forwarded-for": "1.2.3.4, 198.51.100.77" });
await buch("rami", "08:00", {}, { "cf-connecting-ip": "198.51.100.77", "x-forwarded-for": "5.6.7.8, 198.51.100.77" });
ok("IP aus cf-connecting-ip: selbst befülltes x-forwarded-for umgeht die Grenze nicht (gleicher Schlüssel)", true, !!T.public_bookings[0].ip_hash && T.public_bookings[0].ip_hash === T.public_bookings[1].ip_hash);

// ---- 1) teacher_update / Absage-Mail ----
neuStart(); mails = [];
const absage = (lid, kopf = { Authorization: "Bearer t" }) => rufe("action=teacher_update", { merged_lesson_id: lid, type: "cancelled" }, kopf);
T.public_bookings.push({ id: "b1", fahrlehrer_id: PA, status: "bestaetigt", datum: TAG, von: "08:00", bis: "09:30", schueler_name: "Lea Test", schueler_email: "lea@test.invalid", merged_lesson_id: "L1", reminder_sent: false, absage_mail_offen: false });
fehlerTab = "public_bookings";
const lf = await absage("L1");
fehlerTab = null;
ok("Lesefehler → 503 (nicht ok, Merker bleibt), Buchung unverändert, keine Mail", [503, "bestaetigt", 0], [lf.status, T.public_bookings[0].status, mails.length]);
mailKaputt = true;
const mk = await absage("L1");
mailKaputt = false;
ok("Mail-Dienst kaputt → 200, storniert, absage_mail_offen gemerkt", [200, "storniert", true], [mk.status, T.public_bookings[0].status, T.public_bookings[0].absage_mail_offen]);
ok("zweite Absage derselben Stunde → keine zweite Mail", [200, 0], [(await absage("L1")).status, mails.length]);
T.public_bookings.push({ id: "b2", fahrlehrer_id: PA, status: "bestaetigt", datum: TAG, von: "09:30", bis: "11:00", schueler_name: "Tom", schueler_email: "tom@test.invalid", merged_lesson_id: "L2", reminder_sent: false });
const gut = await absage("L2");
ok("Absage mit funktionierender Mail → 1 Mail, absage_mail_offen false", [200, 1, false], [gut.status, mails.length, T.public_bookings[1].absage_mail_offen]);
angemeldet = EM;
T.public_bookings.push({ id: "b3", fahrlehrer_id: PA, status: "bestaetigt", datum: TAG, von: "11:00", bis: "12:30", schueler_name: "X", schueler_email: "x@test.invalid", merged_lesson_id: "L3" });
ok("fremder Fahrlehrer → 403", 403, (await absage("L3")).status);
angemeldet = PA;
fehlendeSpalten = SPALTEN_W45;
const altAbs = await absage("L3");
fehlendeSpalten = [];
ok("alte Datenbank ohne absage_mail_offen → Absage geht wie vorher", [200, "storniert"], [altAbs.status, T.public_bookings[2].status]);

// ---- send_reminders ----
const morgen = new Date(Date.now() + 20 * 3600000);
const MT = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(morgen);
const g = (t) => MT.find((x) => x.type === t).value;
const MDAT = `${g("year")}-${g("month")}-${g("day")}`, MVON = `${g("hour")}:${g("minute")}`;
neuStart(); mails = [];
T.kalender_termine.push({ id: "LG", fahrschule_id: FS, geloescht: true }, { id: "LA", fahrschule_id: FS, geloescht: false, status: "abgebrochen" }, { id: "LOK", fahrschule_id: FS, geloescht: false });
T.snapshots.find((s) => s.user_id === "p-solo").data.lessons = [{ id: "SOLO-DA", date: MDAT }];
const rb = (id, lid, fl = PA) => ({ id, fahrlehrer_id: fl, status: "bestaetigt", reminder_sent: false, datum: MDAT, von: MVON, bis: MVON, schueler_name: id, schueler_email: id + "@test.invalid", merged_lesson_id: lid });
T.public_bookings.push(rb("geloescht", "LG"), rb("abgebrochen", "LA"), rb("normal", "LOK"), rb("ohnemerge", null), rb("solo-weg", "SOLO-WEG", "p-solo"), rb("solo-da", "SOLO-DA", "p-solo"));
T.public_bookings.push({ id: "gerade", fahrlehrer_id: PA, status: "storniert", absage_mail_offen: true, storniert_at: new Date().toISOString(), datum: TAG, von: "08:00", bis: "09:30", schueler_name: "G", schueler_email: "gerade@test.invalid" });
T.public_bookings.push({ id: "nachholen", fahrlehrer_id: PA, status: "storniert", absage_mail_offen: true, datum: TAG, von: "08:00", bis: "09:30", schueler_name: "N", schueler_email: "nach@test.invalid" });
T.public_bookings.push({ id: "vorbei", fahrlehrer_id: PA, status: "storniert", absage_mail_offen: true, datum: "2020-01-01", von: "08:00", bis: "09:30", schueler_name: "V", schueler_email: "vorbei@test.invalid" });
ok("send_reminders ohne Geheimnis → 401", 401, (await rufe("action=send_reminders")).status);
const sr = await rufe("action=send_reminders", null, { "x-cron-secret": CRON });
ok("Erinnerungen: nur normal, ohne Zusammenführung und Einzel-Fahrlehrer mit Stunde im Kalender-Stand", ["nach@test.invalid", "normal@test.invalid", "ohnemerge@test.invalid", "solo-da@test.invalid"], mails.map((m) => m.an).sort());
ok("Antwort zählt gesendet/übersprungen/nachgeholt", { sent: 3, uebersprungen: 3, nachgeholt: 1 }, { sent: sr.data.sent, uebersprungen: sr.data.uebersprungen, nachgeholt: sr.data.nachgeholt });
ok("nachgeholte Absage-Mail: Merker weg; vergangener Termin bekommt keine Mail mehr", [false, true], [T.public_bookings.find((b) => b.id === "nachholen").absage_mail_offen, T.public_bookings.find((b) => b.id === "vorbei").absage_mail_offen]);
mails = []; fehlerTab = "kalender_termine";
await rufe("action=send_reminders", null, { "x-cron-secret": CRON });
fehlerTab = null;
ok("Kalender nicht lesbar → lieber Erinnerung senden (keine Stunde ohne Erinnerung)", ["abgebrochen@test.invalid", "geloescht@test.invalid", "solo-weg@test.invalid"], mails.map((m) => m.an).sort());

// ---- Urlaub vom Büro (25.12.2026): fahrschule_urlaub sperrt die Online-Buchung (alle Wege: Monat, Tag, Buchen, Auto-Link) ----
neuStart(); fehlerTab = null; mails = [];
const plusTage = (d, n2) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n2); return x.toISOString().slice(0, 10); };
const urlaub = (o = {}) => ({ id: "u1", fahrschule_id: FS, fahrlehrer_id: PA, mitarbeiter_name: "Pat Muster", von: TAG, bis: TAG, ...o });
const tageFrei = async (q = "&lehrer=patrick", m = TAG.slice(0, 7)) => (await rufe(`action=availability&typ=schalt&month=${m}${q}`)).data.days;
const buche = (von = "08:00", bis = "09:30") => rufe("action=book&lehrer=patrick", { typ: "schalt", subtyp: "uebung", date: TAG, von, bis, name: "Max Muster", email: "max@test.invalid" });
ok("Urlaub: ohne Eintrag ist der Tag frei (Gegenprobe)", [ALLE, true], [await slots("&lehrer=patrick"), (await tageFrei())[TAG]]);
T.fahrschule_urlaub = [urlaub({ von: plusTage(TAG, -3), bis: plusTage(TAG, 2) })];
ok("Urlaub über mehrere Tage: keine Zeiten an einem Tag mittendrin", [], await slots("&lehrer=patrick"));
{ const frei = {}; for (const m of new Set([-3, 0, 2, 7].map((i) => plusTage(TAG, i).slice(0, 7)))) Object.assign(frei, await tageFrei("&lehrer=patrick", m));
  ok("Urlaub: Monat zeigt keinen Urlaubstag als frei (erster Tag, Mitte, letzter Tag), Woche danach wieder frei", [undefined, undefined, undefined, true], [-3, 0, 2, 7].map((i) => frei[plusTage(TAG, i)])); }
{ const r = await buche(); ok("Urlaub: Buchen wird abgelehnt, nichts gespeichert, keine Mail", [409, 0, 0], [r.status, T.public_bookings.length, mails.length]); }
ok("Urlaub: Buchungslink je Auto ebenso", [], await slots("&lehrer=patrick&auto=" + Q2));
ok("Urlaub von Patrick sperrt den Kollegen nicht", ALLE, await slots("&lehrer=rami"));
T.fahrschule_urlaub = [urlaub({ von: plusTage(TAG, -3), bis: plusTage(TAG, -1) }), urlaub({ id: "u2", von: plusTage(TAG, 1), bis: plusTage(TAG, 4) })];
ok("Urlaub endet am Vortag und beginnt am Folgetag: der Tag dazwischen ist frei", ALLE, await slots("&lehrer=patrick"));
T.fahrschule_urlaub = [urlaub({ fahrlehrer_id: null })];
ok("Urlaub ohne Fahrlehrer-ID (andere Person) sperrt niemanden", ALLE, await slots("&lehrer=patrick"));
T.fahrschule_urlaub = [urlaub({ fahrschule_id: FS2 })];
ok("Urlaub aus einer früheren Fahrschule sperrt nicht", ALLE, await slots("&lehrer=patrick"));
T.fahrschule_urlaub = [urlaub()]; T.public_bookings.push({ id: "schon", fahrlehrer_id: PA, status: "bestaetigt", datum: TAG, von: "08:00", bis: "09:30", schueler_name: "Alt", merged_lesson_id: null });
await slots("&lehrer=patrick"); ok("Bereits gebuchte Stunde im Urlaub bleibt unverändert", "bestaetigt", T.public_bookings[0].status);
T.public_bookings.length = 0; T.fahrschule_urlaub = []; fehlerTab = "fahrschule_urlaub";
{ const s = await rufe("action=slots&typ=schalt&lehrer=patrick&date=" + TAG), b = await buche(); ok("Urlaub nicht lesbar → nichts als frei zeigen, nichts buchen", [500, 500, 0], [s.status, b.status, T.public_bookings.length]); }
fehlerTab = null;

console.warn = warn;
console.log(bad ? `\nW45-Buchungs-Test: ${bad} von ${n} abweichend` : `\nW45-Buchungs-Test: alle ${n} ok`);
process.exit(bad ? 1 : 0);
