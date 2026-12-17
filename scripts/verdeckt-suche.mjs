// Verdeckt-Suche (🗣 Serband 16.12.2026): findet Inhalte, die ganz nach unten gescrollt von festen Elementen
// (Plus-Knopf, Reiterleiste, Kopfleiste, A–Z-Leiste, festgeklebte Knöpfe) verdeckt werden – 19 Fahrlehrer-Seiten, 360/412 hoch (BREITEN=740 → quer).
// Aufruf: NODE_PATH=$(npm root -g) node scripts/verdeckt-suche.mjs <bild-ordner> [dunkel]   (BILD=1 speichert Bilder, OBEN=1 prüft ungescrollt, INFO=1 zeigt Scrollwerte)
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
const SEITEN = [
  ["heute","routeDashboard()"],["schueler","routeHome()"],["schueler-az","_homeSortMode={eigen:'az',gesamt:'az'};routeHome()"],["akte","routeDetail('s1')"],["plan","routePlan('s1')"],
  ["termine","routeAkteTermine('s1')"],["kalender","_calView='woche';routeKalender()"],["kalender-tag","_calView='tag';routeKalender()"],["pruefungen","window._pruefTab='termine';routePruefungen()"],
  ["warteliste","routeWaitlist()"],["strecken","routeStrecken()"],["statistik","routeStats()"],["einstellungen","routeSettings()"],["todos","_todoTab='global';routeTodos()"],
  ["archiv","routeArchive()"],["autos","routeAutos()"],["notizen","routeNotes('s1')"],["historie","routeHistorie('s1')"],["arbeitszeit","routeArbeitszeit()"]];
const BREITEN = process.env.BREITEN ? process.env.BREITEN.split(",").map(Number) : [360, 412];
let funde = 0;
for (const breite of BREITEN) {
const ctx = await browser.newContext({ viewport: { width: breite, height: breite === 360 ? 740 : breite > 600 ? 360 : 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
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


for (const [k, auf] of SEITEN) {
  await page.evaluate((a) => { try { closeSheet(); } catch (e) {} try { closeDrawer(); } catch (e) {} document.querySelectorAll(".toast").forEach((t) => t.remove()); (0, eval)(a); }, auf);
  await page.waitForTimeout(500);
  if (process.env.OBEN) await page.evaluate(() => { window.__OBEN = 1; });
  const r = await page.evaluate(() => {
    const v = document.getElementById("view"); if (!v) return ["#view fehlt"];
    if (!window.__OBEN) { v.scrollTop = v.scrollHeight; window.scrollTo(0, document.documentElement.scrollHeight); document.scrollingElement.scrollTop = 1e6; }
    window.__info = { vScroll: v.scrollTop, vMax: v.scrollHeight - v.clientHeight, docScroll: document.scrollingElement.scrollTop, docMax: document.scrollingElement.scrollHeight - innerHeight };
    const sicht = (e) => { const s = getComputedStyle(e); if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
    // Feste Elemente: alles außerhalb von #view, das über dem Inhalt liegt (fixed, sticky oder absolute, z. B. Plus-Knopf, Reiterleiste, Kopfleiste),
    // dazu in #view festgeklebte Teile (sticky/fixed, z. B. A–Z-Leiste, „Neuer Termin“-Knopf). Vorfahren von #view zählen nicht.
    const vr = v.getBoundingClientRect();
    const fest = [...document.querySelectorAll("body *")].filter((e) => {
      if (!sicht(e) || e.contains(v)) return false;
      const p = getComputedStyle(e).position;
      if (v.contains(e)) return (p === "fixed" || p === "sticky") && !e.matches(".cal-nav"); // K3: feste Datumszeile im Tageskalender, darunter weggescrollter Inhalt ist gewollt
      if (!["fixed", "sticky", "absolute"].includes(p)) return false;
      const b = e.getBoundingClientRect();
      return b.bottom > vr.top && b.top < vr.bottom;
    }).filter((e) => !e.closest("#sheet,.sheet,.scrim,.sheet-scrim,#splash,#loginOverlay,.drawer,#drawer") && e.getBoundingClientRect().height < innerHeight * 0.6)
      .filter((e, _, l) => !l.some((o) => o !== e && o.contains(e)));
    const name = (e) => e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + (typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/)[0] : "");
    const out = [];
    const ziele = [...v.querySelectorAll("button, a, input, select, textarea, [onclick], [data-id], b, span, div, p, h1, h2, h3, h4, label")]
      .filter((e) => sicht(e) && !fest.some((f) => f.contains(e)) && ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || e.matches("button, a, input, select, textarea")));
    // Sichtbarer Teil nach dem Abschneiden durch Vorfahren (overflow) – zugeklappte Inhalte zählen so nicht; Inhalt geschlossener <details> auch nicht
    const sichtbarRect = (e) => {
      const r = e.getBoundingClientRect(); let x1 = r.left, y1 = r.top, x2 = r.right, y2 = r.bottom;
      for (let q = e.parentElement; q && q !== document.body; q = q.parentElement) {
        const st = getComputedStyle(q);
        if (st.display === "none" || st.visibility === "hidden" || +st.opacity === 0) return null;
        if (q.tagName === "DETAILS" && !q.open && !e.closest("summary")) return null;
        if (st.overflowX !== "visible" || st.overflowY !== "visible") { const b = q.getBoundingClientRect(); x1 = Math.max(x1, b.left); x2 = Math.min(x2, b.right); y1 = Math.max(y1, b.top); y2 = Math.min(y2, b.bottom); }
      }
      return x2 - x1 > 1 && y2 - y1 > 1 ? { left: x1, top: y1, right: x2, bottom: y2 } : null;
    };
    for (const z of ziele) {
      const a = sichtbarRect(z); if (!a) continue;
      if (a.bottom <= 0 || a.top >= innerHeight) continue;
      for (const f of fest) {
        if (f.contains(z) || z.contains(f)) continue;
        const b = f.getBoundingClientRect();
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 2 && y > 2) out.push(`${name(z)} „${(z.textContent || z.value || "").trim().replace(/\s+/g, " ").slice(0, 28)}“ unter ${name(f)} (${Math.round(x)}×${Math.round(y)} px)`);
      }
    }
    return [...new Set(out)].slice(0, 6);
  });
  const info = await page.evaluate(() => window.__info); if (process.env.INFO) console.log(k, JSON.stringify(info));
  if (r.length) { funde += r.length; console.log(`VERDECKT ${breite} ${THEMA} ${k}: ` + r.join(" | ")); } else console.log(`frei     ${breite} ${THEMA} ${k}`);
  if (process.env.BILD) await page.screenshot({ path: join(OUT, `${k}-${breite}-unten.png`) });
}
await ctx.close();
}
console.log(funde ? `${funde} Fundstellen` : "nichts verdeckt");
await browser.close(); server.close();
