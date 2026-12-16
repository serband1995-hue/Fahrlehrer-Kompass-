// Vorher/Nachher-Bilder für „Ohne KI-Look“ (Fahrlehrer-Ansicht), Handy 412×915, deviceScaleFactor 2.
// Nur erfundene Testdaten, keine Datenbank (alle Fremdanfragen blockiert, getSupa() ist eine Attrappe).
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/ohne-ki-look-bilder.mjs <ausgabe-ordner> [hell|dunkel]
// Optional: KOMPASS_ROOT=/pfad/zur/kopie (anderer Stand, z. B. main für „vorher“), NUR=1-heute,… (nur diese Bilder), RUNTER=600 (so weit nach unten gescrollt)
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const REPO = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const ROOT = process.env.KOMPASS_ROOT || REPO;
const OUT = process.argv[2] || join(REPO, "docs", "ohne-ki-look");
const THEMA = process.argv[3] === "dunkel" ? "dark" : "light";
const NUR = process.env.NUR ? process.env.NUR.split(",") : null;
await mkdir(OUT, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" });
    res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium" });

const TAG = "2026-10-14";
const JETZT = new Date("2026-10-14T10:30:00+02:00");
const plusTage = (n) => new Date(Date.UTC(2026, 9, 14 + n)).toISOString().slice(0, 10);
const SZ = {
  students: [
    { id: "s1", name: "Anna Erfunden", telefon: "0170 1111111", anteil: 0.6, theorie: true, notiz: "Erfundene Notiz" },
    { id: "s2", name: "Bernd Erfunden", telefon: "0170 2222222", anteil: 0.95, theorie: true, theoryPassed: "2026-09-20T08:00:00.000Z", ready: "2026-10-01T08:00:00.000Z" },
    { id: "s3", name: "Clara Erfunden", telefon: "", anteil: 0.2, theorieWait: "2026-10-01T08:00:00.000Z" },
    { id: "s4", name: "Dieter Erfunden", telefon: "0170 4444444", anteil: 0.95, theorie: true, theoryPassed: "2026-09-25T08:00:00.000Z", ready: "2026-10-05T08:00:00.000Z" },
    { id: "s7", name: "Greta Erfunden", telefon: "0170 7777777", anteil: 0.4, theorie: true },
    { id: "s5", name: "Emma Erfunden", telefon: "0170 5555555", anteil: 1, passed: "2026-09-30", profil: "gruen" },
  ],
  lessons: [
    { id: "a1", date: "2026-10-12", von: "08:00", bis: "09:30", sid: "s1" },
    { id: "a2", date: TAG, von: "08:00", bis: "09:30", sid: "s1" },
    { id: "a9", date: TAG, von: "10:00", bis: "11:30", sid: "s7" },
    { id: "a3", date: TAG, von: "14:00", bis: "15:30", sid: "s1" },
    { id: "a10", date: TAG, von: "16:00", bis: "17:30", sid: "s4", art: "sonder" },
    { id: "a4", date: plusTage(1), von: "10:00", bis: "11:30", sid: "s3" },
    { id: "a5", date: plusTage(2), von: "16:00", bis: "17:30", sid: "s4", art: "sonder" },
    { id: "a6", date: "2026-10-05", von: "10:00", bis: "11:30", sid: "s2" },
    { id: "a7", date: "2026-09-21", von: "10:00", bis: "11:30", sid: "s1" },
  ],
  termine: [{ id: "P1", date: plusTage(1), von: "09:00", slots: ["s2", null] }],
  exams: [{ id: "E1", sid: "s5", name: "Emma Erfunden", date: "2026-09-30", von: "09:00", result: "pass", pruefer: "XY", note: "", attempt: 1, faults: [], eingriff: false, earnAt: "2026-09-30" }],
  todos: [{ id: "t1", text: "Erfundene Aufgabe Eins", done: false }, { id: "t2", text: "Erfundene Aufgabe Zwei", done: false }],
};
const BILDER = [
  { k: "1-heute", auf: "routeDashboard()" },
  { k: "2-schuelerliste", auf: "routeHome()" },
  { k: "3-schuelerakte", auf: "routeDetail('s1')" },
  { k: "4-statistik", auf: "routeStats()", ms: 1300 },
  { k: "5-kalender", auf: "_calView='woche';routeKalender()" },
  { k: "6-plan", auf: "routePlan('s1')" },
  { k: "7-pruefungen", auf: "window._pruefTab='termine';routePruefungen()" },
  { k: "8-einstellungen", auf: "routeSettings()" },
  { k: "9-menue", auf: "routeDashboard();openDrawer()" },
  { k: "10-todos", auf: "_todoTab='global';routeTodos()" },
];

const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
const page = await ctx.newPage();
const fehler = [];
page.on("pageerror", (e) => fehler.push(e.message));
page.on("dialog", (d) => d.dismiss().catch(() => {}));
await page.clock.setFixedTime(JETZT);
await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 });
await page.waitForTimeout(700);
await page.evaluate(() => {
  for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
  const leer = async () => ({ data: [], error: null });
  const q = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? undefined : k === "single" || k === "maybeSingle" ? leer : () => q), apply: () => q });
  window.getSupa = () => ({ from: () => q, rpc: leer, auth: { getUser: leer, getSession: leer }, functions: { invoke: leer } });
  window.open = () => null;
});
await page.evaluate(({ sz, thema }) => {
  ensureAusbildungsplaene(); ensureDB(); ensureTodos();
  const c = DB.ausbildungsplaene.find((p) => p.standard) || DB.ausbildungsplaene[0];
  DB.students = sz.students.map((p) => {
    const s = { id: p.id, name: p.name, form: "B", created: Date.now(), plan: newPlan(), planId: c.id, planSnapshot: JSON.parse(JSON.stringify(c.stufen)), telefon: p.telefon || "" };
    if (p.theorie) s.plan.theorie = true;
    for (const k of ["theoryPassed", "ready", "theorieWait", "passed", "profil", "notiz"]) if (p[k]) s[k] = p[k];
    s.plan.sonder = { ueberland: [], autobahn: [], nacht: [] };
    ensure(s);
    const ids = evalSkillsFor(s), k = Math.round(ids.length * (p.anteil || 0));
    ids.slice(0, k).forEach((id) => { s.plan.ampeln[id] = "gruen"; });
    return s;
  });
  DB.lessons = sz.lessons.map((l) => ({ id: l.id, date: l.date, von: l.von, bis: l.bis, art: l.art || "fahrstunde", sid: l.sid || null, name: "", status: "geplant", note: "", fc: null }));
  DB.termine = sz.termine.map((t) => ({ id: t.id, date: t.date, plaetze: t.slots.length, slots: t.slots.slice(), von: t.von, bis: min2hm(hm2min(t.von) + PRUEF_MIN) }));
  DB.exams = JSON.parse(JSON.stringify(sz.exams));
  DB.todos = JSON.parse(JSON.stringify(sz.todos));
  DB.pruefer = ["XY"];
  DB.workCfg.fahrzeuge = [{ id: "fz1", name: "Erfundenes Testauto", typ: "schalt" }];
  Object.assign(DB.workCfg, { vorMittag: { von: "10:00", bis: "14:30" }, nachMittag: { von: "15:00", bis: "19:30" }, nacht: { von: "19:30", bis: "21:00", an: true }, samstagAn: false });
  DB.verdienst = { proUE: 20, fixum: 2000, fixUE: 140, bonusUE: 240, bonus: 400, ziel: 240, startUE: 0, startMonth: "2026-06" };
  localStorage.setItem("serband-backup-stamp", String(Date.now()));
  localStorage.setItem(THEME_KEY, thema); applyTheme();
  try { localStorage.setItem("kompass-neuigkeiten-gesehen", "9999"); } catch (e) {}
  _navStack = [];
}, { sz: SZ, thema: THEMA });

for (const b of BILDER) {
  if (NUR && !NUR.includes(b.k)) continue;
  await page.evaluate((a) => { try { closeSheet(); } catch (e) {} try { closeDrawer(); } catch (e) {} document.querySelectorAll(".toast,.nk-hinweis").forEach((t) => t.remove()); (0, eval)(a); }, b.auf);
  await page.waitForTimeout(b.ms || 700);
  await page.evaluate((y) => { window.scrollTo(0, y); const v = document.getElementById("view"); if (v) v.scrollTop = y; document.querySelectorAll(".toast").forEach((t) => t.remove()); }, +(process.env.RUNTER || 0));
  await page.waitForTimeout(150);
  await page.screenshot({ path: join(OUT, `${b.k}.png`) });
  console.log("Bild", b.k);
}
if (fehler.length) console.log("JS-Fehler:", fehler.slice(0, 5).join(" | "));
await browser.close(); server.close();
