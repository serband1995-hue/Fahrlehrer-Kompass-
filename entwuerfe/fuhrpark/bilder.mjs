// Fuhrpark (W44): Entwurfsbilder der Phase-1-Bildschirme → kontrolle-bilder/fuhrpark/entwurf/
// Büro: echte Büro-Seite in der Vorführung (erfundene Daten), nur der Inhalt der Seite ist der Entwurf. App: app-entwurf.html.
// Aufruf:  NODE_PATH=$(npm root -g) node entwuerfe/fuhrpark/bilder.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const ZIEL = join(ROOT, "kontrolle-bilder", "fuhrpark", "entwurf");
await mkdir(ZIEL, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" });
    res.end(await readFile(join(ROOT, pfad)));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
for (const schema of ["light", "dark"]) {
  const name = schema === "light" ? "hell" : "dunkel";
  // Büro am PC
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: schema, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.goto(basis + "buero.html?vorfuehrung#flotte");
  await page.waitForTimeout(1500);
  await page.addStyleTag({ url: basis + "entwuerfe/fuhrpark/fuhrpark-entwurf.css" });
  await page.addScriptTag({ url: basis + "entwuerfe/fuhrpark/entwurf-inhalt.js" });
  await page.evaluate(() => {
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    document.getElementById("titel").textContent = "Autos";
    document.querySelectorAll(".nav-punkt").forEach((n) => { if (/Fahrzeuge/.test(n.textContent)) n.innerHTML = n.innerHTML.replace("Fahrzeuge", "Autos"); });
    document.getElementById("ansicht").innerHTML = FP_ENTWURF.bueroListe;
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(ZIEL, `buero-pc-liste-${name}.png`) });
  for (const reiter of ["ueberblick", "fristen"]) {
    await page.evaluate((r) => {
      document.querySelectorAll("dialog.fp-akte").forEach((d) => d.remove());
      const d = document.createElement("dialog"); d.className = "fl-blatt fp-akte fl-offen"; d.innerHTML = FP_ENTWURF.akte(r); document.body.appendChild(d); d.showModal();
    }, reiter);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(ZIEL, `buero-pc-akte-${reiter}-${name}.png`) });
  }
  await ctx.close();
  // App am Handy (360 px)
  const hctx = await browser.newContext({ viewport: { width: 360, height: 760 }, colorScheme: schema, deviceScaleFactor: 2 });
  const h = await hctx.newPage();
  await h.goto(basis + "entwuerfe/fuhrpark/app-entwurf.html"); await h.waitForTimeout(500);
  await h.screenshot({ path: join(ZIEL, `app-handy-360-liste-${name}.png`) });
  for (const reiter of ["ueberblick", "fristen"]) {
    await h.goto(basis + "entwuerfe/fuhrpark/app-entwurf.html?akte=" + reiter); await h.waitForTimeout(500);
    await h.screenshot({ path: join(ZIEL, `app-handy-360-akte-${reiter}-${name}.png`) });
  }
  await hctx.close();
}
await browser.close(); server.close();
console.log("Bilder in kontrolle-bilder/fuhrpark/entwurf/");
