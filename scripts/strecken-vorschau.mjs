// W35 Strecken: Vorschaubilder für Serband (docs/vorschau/strecken/*.png), mit erfundenen Strecken in Offenbach (strecken-demo.js).
// Keine Datenbank, kein Netz (fremde Anfragen werden blockiert). Handy 390 px hoch, deviceScaleFactor 2; Büro 1280 px.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/strecken-vorschau.mjs [zielordner]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const ZIEL = process.argv[2] || join(ROOT, "docs/vorschau/strecken");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const d = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(d);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
await mkdir(ZIEL, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const fehler = [];

async function app(thema) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => fehler.push(thema + ": " + e.message));
  await page.addInitScript((t) => { try { localStorage.setItem("serband-theme", t); localStorage.setItem("kompass-startbild-version", "x"); } catch (e) {} }, thema);
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  await page.goto(basis + "index.html", { waitUntil: "load" });
  await page.waitForTimeout(700);
  await page.addScriptTag({ url: basis + "strecken-demo.js" });
  await page.evaluate(() => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    // Erfundenes Konto: Fahrlehrer „Serban“ der Vorführ-Fahrschule (keine Datenbank)
    _authUser = { id: "fl-demo-1", email: "beispiel@example.org" };
    _authProfile = { id: "fl-demo-1", name: "Serban", rolle: "fahrlehrer", fahrschule_id: "fs-test-1", aktiv: true };
    STR.setzen(STRECKEN_DEMO.strecken(SK, "fs-test-1"));
    STR._idb.alles = async () => ({ meta: null, punkte: [], merk: [] }); // Vorschau: keine unfertige Aufnahme
  });
  return { ctx, page };
}
const foto = async (page, name) => { await page.waitForTimeout(450); await page.screenshot({ path: join(ZIEL, name) }); console.log("Bild " + name); };

for (const thema of ["light", "dark"]) {
  const { ctx, page } = await app(thema);
  const n = thema === "light" ? "hell" : "dunkel";
  // (1) Mehr › Strecken: Liste mit Filter
  await page.evaluate(() => tabGo("strecken")); await foto(page, `1-liste-${n}.png`);
  // Reiter unten bei 360 px (schmalstes Handy) und quer
  await page.setViewportSize({ width: 360, height: 740 }); await foto(page, `0-reiter-360-${n}.png`);
  if (thema === "light") { await page.setViewportSize({ width: 740, height: 360 }); await foto(page, `0-reiter-quer-${n}.png`); }
  await page.setViewportSize({ width: 390, height: 844 });
  if (thema === "light") {
    await page.evaluate(() => { document.querySelector('[data-zweck="pruefungsstrecke"]').click(); }); await foto(page, `1b-liste-filter-${n}.png`);
    await page.evaluate(() => { document.querySelector('[data-zweck=""]').click(); });

  }
  // (4) Detail
  await page.evaluate(() => routeStreckeDetail("str-demo-3")); await foto(page, `4-detail-${n}.png`);
  if (thema === "light") {
    await page.setViewportSize({ width: 390, height: 1500 }); await page.evaluate(() => { document.getElementById("view").scrollTop = 0; }); await foto(page, `4b-detail-ganz-${n}.png`);
    await page.setViewportSize({ width: 390, height: 844 });
    // (2) Aufnahme läuft: 60 % der Roh-Linie, 2 gemerkte Stellen, GPS gut
    await page.evaluate(() => {
      const roh = STRECKEN_DEMO.rohLinie(2), t0 = Date.now() - 14 * 60000 - 32000, teil = roh.slice(0, Math.round(roh.length * 0.6));
      const A = STR._a; A.punkte = teil.map((p, i) => ({ lat: p[0], lon: p[1], t: t0 + i * 1500 })); A.merk = [teil[50], teil[150]].map((p) => ({ lat: p[0], lon: p[1] }));
      A.laeuft = true; A.start = t0; A.dauerVorher = 0; A.letzteGenau = 6; A.letzteZeit = Date.now(); A.letzterFix = A.punkte[A.punkte.length - 1];
      STR._aufnahmeZeigen();
    });
    await foto(page, `2-aufnahme-dunkel.png`);
    await page.evaluate(() => { STR._a.laeuft = false; });
    // (3) Nach „Fertig“: Speichern mit Name, Zwecken, Schild-Auswahl
    await page.evaluate(() => {
      const roh = STRECKEN_DEMO.rohLinie(2), c = SK.kumuliert(roh), ges = c[c.length - 1];
      const bei = (a) => roh[c.findIndex((x) => x >= a * ges)];
      const merk = [[0.08, "vorfahrt_achten"], [0.31, "kinder"], [0.46, ""], [0.6, ""]].map(([a, typ]) => ({ lat: bei(a)[0], lon: bei(a)[1], typ }));
      STR._speichernOeffnen({ punkte: roh, merk, name: "Prüfungsstrecke Bieber – Rumpenheim", zwecke: ["pruefungsstrecke", "ueberland", "vorfahrt"], vonM: 0, bisM: 0 });
    });
    await foto(page, `3-speichern-${n}.png`);
    await page.evaluate(() => { document.querySelector("#strVoll .ss-rumpf").scrollTop = 520; }); await foto(page, `3b-speichern-schilder-${n}.png`);
    await page.evaluate(() => { document.querySelector('[data-ssmk="2"]').click(); }); await foto(page, `3c-schild-waehlen-${n}.png`);
  }
  await ctx.close();
}

// (5) Büro am PC: Vorführung (erfundene Daten, angemeldet als Leitung), Seite Strecken, eine Zeile aufgeklappt
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => fehler.push("buero: " + e.message));
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  await page.goto(basis + "buero.html?vorfuehrung#strecken", { waitUntil: "load" });
  await page.waitForTimeout(2500);
  await page.evaluate(() => { const d = document.querySelectorAll(".stb-zeile")[2]; if (d) { d.open = true; d.scrollIntoView({ block: "start" }); window.scrollBy(0, -20); } });
  await foto(page, "5-buero-pc-hell.png");
  await ctx.close();
}
await browser.close(); server.close();
if (fehler.length) { console.log("JS-Fehler:\n" + fehler.join("\n")); process.exit(1); }
