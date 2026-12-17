// Ohne KI-Look, Leitungsseiten (17.12.2026): Bilder und Verdeckt-Suche für die Gesamtansicht der Leitung in der App.
// Erfundene Daten wie in scripts/chef-sicht-test.mjs (Nachname „Muster“), keine Datenbank (getSupa() ist eine Attrappe, alle Fremdanfragen gesperrt).
// Jede Seite: Bild oben und ganz unten gescrollt; dazu wird gemeldet, wenn ganz unten Inhalt unter festen Teilen (Plus-Knopf, Reiterleiste) liegt.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/leitung-ohne-ki-bilder.mjs <ausgabe-ordner> [dunkel]
// Optional: KOMPASS_ROOT=/pfad (anderer Stand), BREITEN=412x915,360x780 (Standard 412x915), ROLLE=super_admin|buero (Standard Leitung)
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const REPO = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const ROOT = process.env.KOMPASS_ROOT || REPO;
const OUT = process.argv[2] || join(REPO, "docs", "ohne-ki-look", "leitung");
const DUNKEL = process.argv[3] === "dunkel";
const BREITEN = (process.env.BREITEN || "412x915").split(",").map((b) => b.split("x").map(Number));
await mkdir(OUT, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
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
const SEITEN = [
  ["1-start", "routeFahrschuleDashboard()"], ["2-verwaltung", "routeFahrschuleVerwaltung()"], ["3-fahrlehrer", "routeFahrschuleLehrer()"],
  ["4-fahrzeuge", "routeFahrschuleFahrzeuge()"], ["5-statistik", "routeFahrschuleStatistik()"], ["6-schichtplan", "routeFahrschuleSchichtplan()"],
  ["7-urlaub", "routeFahrschuleUrlaub()"], ["8-provisionen", "routeFahrschuleProvisionen()"], ["9-backups", "routeFahrschuleBackups()"],
  ["10-fahrcheck", "routeFahrschuleFahrcheckKontrolle()"], ["11-theorie", "routeFahrschuleKategorie('theorie_pruefung')"],
];
let funde = 0;
for (const [w, h] of BREITEN) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, colorScheme: DUNKEL ? "dark" : "light", timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { funde++; console.log("JS-FEHLER", String(e)); });
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
  await page.clock.setFixedTime(JETZT);
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 });
  await page.waitForTimeout(600);
  await page.evaluate(({ TAG, rolle, dunkel }) => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    const leer = async () => ({ data: [], error: null });
    const q = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? (ok) => ok({ data: [], error: null }) : k === "single" || k === "maybeSingle" ? leer : () => q), apply: () => q });
    window.getSupa = () => ({ from: () => q, rpc: leer, auth: { getUser: leer, getSession: leer } });
    try { localStorage.setItem("kompass-neuigkeiten-gesehen", "9999"); localStorage.setItem(THEME_KEY, dunkel ? "dark" : "light"); applyTheme(); } catch (e) {}
    ensureAusbildungsplaene(); ensureDB();
    const c = DB.ausbildungsplaene.find((p) => p.standard) || DB.ausbildungsplaene[0];
    const neu = (id, name, lid, lname, mitPlan) => Object.assign({ id, name, form: "B", created: Date.now(), telefon: "0170 1234567", _fahrlehrerId: lid, _fahrlehrerName: lname },
      mitPlan ? { plan: newPlan(), planId: c.id, planSnapshot: JSON.parse(JSON.stringify(c.stufen)) } : {});
    DB.students = [neu("s1", "Lena Muster", "L1", "Anna Muster", true), neu("s2", "Max Muster", "L2", "Bernd Muster", true), neu("s3", "Nina Muster", "L1", "Anna Muster", false)];
    const L = (id, o) => Object.assign({ id, date: TAG, von: "08:00", bis: "09:30", art: "fahrstunde", sid: "s1", name: "", status: "geplant", note: "", fc: null, fahrzeug: "Golf Muster", _fahrlehrerId: "L1", _fahrlehrerName: "Anna Muster" }, o);
    DB.lessons = [L("t1", {}), L("t2", { von: "10:00", bis: "11:30", sid: "s2", fahrzeug: "Polo Muster", _fahrlehrerId: "L2", _fahrlehrerName: "Bernd Muster" })];
    DB.termine = [];
    DB.exams = [{ id: "e1", sid: "s2", name: "Max Muster", date: TAG, result: "pass", pruefer: "Herr Muster", faults: [], von: "15:00", attempt: 1, _fahrlehrerId: "L2", _fahrlehrerName: "Bernd Muster" }];
    DB.todos = [];
    _authProfile = { id: "u1", rolle: rolle || "fahrschule_admin", fahrschule_id: "f1", name: "Leitung Muster" };
    _fsAgg = { fahrschuleId: "f1", fahrschule: { name: "Fahrschule Muster" },
      lehrer: [{ id: "L1", name: "Anna Muster", email: "anna@muster.invalid", aktiv: true, slug: null, rolle: "fahrlehrer" },
               { id: "L2", name: "Bernd Muster", email: "bernd@muster.invalid", aktiv: true, slug: "bernd-muster", rolle: "fahrlehrer" }],
      fahrzeuge: [{ name: "Golf Muster" }, { name: "Polo Muster" }], pakete: [] };
    _fsSetDrawer(true);
  }, { TAG, rolle: process.env.ROLLE, dunkel: DUNKEL });
  for (const [k, auf] of SEITEN) {
    await page.evaluate((a) => { try { closeSheet(); } catch (e) {} try { closeDrawer(); } catch (e) {} document.querySelectorAll(".toast").forEach((t) => t.remove()); (0, eval)(a); }, auf);
    await page.waitForTimeout(700);
    await page.evaluate(() => { const v = document.getElementById("view"); if (v) v.scrollTop = 0; window.scrollTo(0, 0); });
    await page.screenshot({ path: join(OUT, `${k}-${w}.png`) });
    const r = await page.evaluate(() => {
      const v = document.getElementById("view"); if (!v) return ["#view fehlt"];
      v.scrollTop = v.scrollHeight; document.scrollingElement.scrollTop = 1e6;
      const sicht = (e) => { const s = getComputedStyle(e); if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
      const vr = v.getBoundingClientRect();
      const fest = [...document.querySelectorAll("body *")].filter((e) => {
        if (!sicht(e) || e.contains(v) || v.contains(e)) return false;
        if (!["fixed", "sticky", "absolute"].includes(getComputedStyle(e).position)) return false;
        const b = e.getBoundingClientRect(); return b.bottom > vr.top && b.top < vr.bottom && b.height < innerHeight * 0.6;
      }).filter((e) => !e.closest("#sheet,.sheet,.scrim,.sheet-scrim,#splash,#loginOverlay,.drawer,#drawer")).filter((e, _, l) => !l.some((o) => o !== e && o.contains(e)));
      const out = [];
      for (const z of v.querySelectorAll("button, a, input, select, p, h4, div.fs-name, div.fs-sub, span")) {
        if (!sicht(z) || ![...z.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && !z.matches("button, a, input, select")) continue;
        const a = z.getBoundingClientRect(); if (a.bottom <= 0 || a.top >= innerHeight) continue;
        for (const f of fest) { const b = f.getBoundingClientRect(); const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (x > 2 && y > 2) out.push(`„${z.textContent.trim().slice(0, 24)}“ unter ${f.id || f.className}`); }
      }
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push("Seite zu breit");
      return [...new Set(out)].slice(0, 5);
    });
    await page.screenshot({ path: join(OUT, `${k}-${w}-unten.png`) });
    if (r.length) { funde += r.length; console.log(`VERDECKT ${w} ${k}: ${r.join(" | ")}`); } else console.log(`frei     ${w} ${k}`);
  }
  await ctx.close();
}
console.log(funde ? `${funde} Fundstellen` : "nichts verdeckt, keine JS-Fehler");
await browser.close(); server.close();
