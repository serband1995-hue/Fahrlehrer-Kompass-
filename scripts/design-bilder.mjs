// W29 „Fein & Hell“: Vorher/Nachher-Bilder der wichtigsten Bildschirme. Nur erfundene Testdaten, keine Datenbank.
// App: 360×740 hoch, 412×915 hoch, 915×412 quer (hell, eine Auswahl dunkel). Büro: 1366×768 im Vorführ-Modus.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/design-bilder.mjs <ausgabeordner>   (KOMPASS_ROOT=/pfad = anderer Stand)
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = process.env.KOMPASS_ROOT || join(fileURLToPath(new URL(".", import.meta.url)), "..");
const AUS = process.argv[2] || "docs/w29/nachher";
await mkdir(AUS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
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
const browser = await chromium.launch({ args: ["--lang=de-DE"] });

const TAG = "2026-10-14", MONTAG = "2026-10-12";
const JETZT = new Date("2026-10-14T10:30:00+02:00");
const plusTage = (n) => new Date(Date.UTC(2026, 9, 14 + n)).toISOString().slice(0, 10);
const erledigt = (n) => Array.from({ length: n }, (_, i) => ({ d: "01.09.26", iso: `2026-09-${String(i + 1).padStart(2, "0")}` }));
const SZ = {
  students: [
    { id: "t1", name: "Erfundene Testperson", telefon: "0170 1234567", next: "Kreisverkehr üben", sonder: { ueberland: erledigt(5), autobahn: erledigt(4), nacht: erledigt(1) } },
    { id: "t2", name: "Erfundene Zweitperson", telefon: "0170 2222222" },
    { id: "t3", name: "Erfundene Drittperson", telefon: "0170 3333333" },
    { id: "t4", name: "Erfundene Viertperson", telefon: "0170 4444444" },
    { id: "t5", name: "Erfundene Fünftperson", telefon: "0170 5555555" },
  ],
  lessons: [
    { id: "L-mo", date: MONTAG, von: "08:00", bis: "09:30", sid: "t1" },
    { id: "L0", date: TAG, von: "08:00", bis: "09:30", sid: "t4" },
    { id: "L1", date: TAG, von: "10:00", bis: "11:30", sid: "t1" },
    { id: "L2", date: TAG, von: "13:30", bis: "15:00", sid: "t2" },
    { id: "L3", date: TAG, von: "16:30", bis: "17:15", sid: "t3" },
  ],
  termine: [{ id: "P1", date: plusTage(5), von: "09:00", slots: ["t1"] }],
};

const APP = [
  { id: "heute", js: "routeDashboard()" },
  { id: "schueler", js: "routeHome()" },
  { id: "akte", js: "routeDetail('t1')" },
  { id: "plan", js: "routePlan('t1')" },
  { id: "kalender", js: "routeKalender()" },
  { id: "pruefungen", js: "routePruefungen()" },
  { id: "einstellungen", js: "routeSettings()" },
  { id: "menue", js: "openDrawer()" },
];
const GROESSEN = [
  { id: "360", width: 360, height: 740 },
  { id: "412", width: 412, height: 915 },
  { id: "quer", width: 915, height: 412 },
];

async function appSeite(g, theme) {
  const ctx = await browser.newContext({ viewport: { width: g.width, height: g.height }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(JETZT);
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  await page.goto(basis + "index.html", { waitUntil: "load" });
  await page.waitForTimeout(600);
  await page.evaluate(({ sz, theme }) => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    const leer = async () => ({ data: [], error: null });
    const q = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? undefined : k === "single" || k === "maybeSingle" ? leer : () => q), apply: () => q });
    window.getSupa = () => ({ from: () => q, rpc: leer, auth: { getUser: leer, getSession: leer } });
    ensureAusbildungsplaene(); ensureDB();
    const c = DB.ausbildungsplaene.find((p) => p.standard) || DB.ausbildungsplaene[0];
    DB.students = sz.students.map((p) => {
      const s = { id: p.id, name: p.name, form: "B", created: Date.now(), plan: newPlan(), planId: c.id, planSnapshot: JSON.parse(JSON.stringify(c.stufen)), telefon: p.telefon };
      if (p.next) s.next = p.next;
      s.plan.sonder = JSON.parse(JSON.stringify(p.sonder || { ueberland: [], autobahn: [], nacht: [] }));
      return s;
    });
    DB.lessons = sz.lessons.map((l) => ({ id: l.id, date: l.date, von: l.von, bis: l.bis, art: "fahrstunde", sid: l.sid, name: "", status: "geplant", note: "", fc: null }));
    DB.termine = sz.termine.map((t) => ({ id: t.id, date: t.date, plaetze: 1, slots: t.slots.slice(), von: t.von, bis: min2hm(hm2min(t.von) + PRUEF_MIN) }));
    DB.weatherCfg = Object.assign({}, DB.weatherCfg, { aus: true });
    localStorage.setItem("serband-backup-stamp", String(Date.now()));
    localStorage.setItem(THEME_KEY, theme); applyTheme();
  }, { sz: SZ, theme });
  return { ctx, page };
}

let n = 0;
for (const theme of ["light", "dark"]) {
  for (const g of GROESSEN) {
    if (theme === "dark" && g.id !== "412") continue; // Dunkel: Auswahl bei 412 px
    const { ctx, page } = await appSeite(g, theme);
    for (const a of APP) {
      try {
        await page.evaluate((js) => { try { closeSheet(); } catch (e) {} try { closeDrawer(); } catch (e) {} window.scrollTo(0, 0); eval(js); }, a.js);
        await page.waitForTimeout(450);
        await page.screenshot({ path: join(AUS, `app-${a.id}-${g.id}${theme === "dark" ? "-dunkel" : ""}.png`) });
        n++;
      } catch (e) { console.log(`! ${a.id} @ ${g.id}: ${String(e.message).split("\n")[0]}`); }
    }
    await ctx.close();
  }
}

// Büro im Vorführ-Modus (erfundene Daten aus buero-vorfuehrung.js)
const BUERO = ["heute", "schueler", "kalender", "pruefungen", "zahlungen", "fristen", "einstellungen"];
const FEST = new Date("2026-12-02T09:30:00+01:00").getTime();
for (const dunkel of [false, true]) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: "de-DE", timezoneId: "Europe/Berlin", colorScheme: dunkel ? "dark" : "light" });
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  await page.clock.install({ time: FEST });
  await page.clock.resume();
  for (const h of BUERO) {
    if (dunkel && !["heute", "schueler"].includes(h)) continue;
    await page.goto(basis + "buero.html?vorfuehrung#" + h, { waitUntil: "load" });
    await page.waitForTimeout(1300);
    await page.screenshot({ path: join(AUS, `buero-${h}${dunkel ? "-dunkel" : ""}.png`) });
    n++;
  }
  await ctx.close();
}
await browser.close();
server.close();
console.log(`${n} Bilder in ${AUS}`);
