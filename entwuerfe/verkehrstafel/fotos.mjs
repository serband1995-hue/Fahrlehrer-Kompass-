// Fotos der Verkehrstafel-Entwürfe (Handy hoch 412×860 und iPad quer 1180×820).
// Aufruf:  NODE_PATH=$(npm root -g) node entwuerfe/verkehrstafel/fotos.mjs [a b c d]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const ZIEL = join(ROOT, "kontrolle-bilder", "verkehrstafel-entwurf");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml" };
const ENTWUERFE = { a: "a-glas", b: "b-inspektor", c: "c-kreide", d: "d-papier" };
const wahl = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ENTWUERFE);

const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" });
    res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/entwuerfe/verkehrstafel/`;
await mkdir(ZIEL, { recursive: true });

const GROESSEN = [
  { teil: "handy", width: 412, height: 860, query: "" },
  { teil: "ipad", width: 1180, height: 820, query: "" },
  { teil: "ipad-zu", width: 1180, height: 820, query: "?leiste=zu&auswahl=0" },
];

const browser = await chromium.launch();
try {
  for (const k of wahl) {
    const name = ENTWUERFE[k];
    for (const g of GROESSEN) {
      const ctx = await browser.newContext({ viewport: { width: g.width, height: g.height }, deviceScaleFactor: 2, hasTouch: true });
      const page = await ctx.newPage();
      const fehler = [];
      page.on("pageerror", (e) => fehler.push(e.message));
      await page.route("**/*", (r) => (r.request().url().startsWith("http://127.0.0.1:") ? r.continue() : r.abort()));
      await page.goto(basis + name + ".html" + g.query, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(400);
      const breit = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      const datei = join(ZIEL, `${k}-${name.split("-")[1]}-${g.teil}.png`);
      await page.screenshot({ path: datei });
      console.log((fehler.length || breit ? "PROBLEM " : "ok      ") + datei.replace(ROOT + "/", ""), fehler.join(" | "), breit ? "seitlich wischbar" : "");
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
