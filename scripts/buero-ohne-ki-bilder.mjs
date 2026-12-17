// Vorher/Nachher-Bilder für „Ohne KI-Look“ auf der Büro-Seite, mit den erfundenen Daten der Vorführung (keine Datenbank, nichts wird gespeichert).
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/buero-ohne-ki-bilder.mjs <ausgabe-ordner> [hell|dunkel]
// Optional: KOMPASS_ROOT=/pfad/zur/kopie (anderer Stand, z. B. main für „vorher“), NUR=heute,kalender (nur diese Bereiche),
//           BREITEN=1280x800,412x915 (Standard), DSF=1 (Bildpunkte je Pixel, Standard 1)
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const REPO = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const ROOT = process.env.KOMPASS_ROOT || REPO;
const { bauDaten } = require(join(ROOT, "buero-vorfuehrung.js"));
const OUT = process.argv[2] || join(REPO, "docs", "ohne-ki-look", "buero");
const DUNKEL = process.argv[3] === "dunkel";
const NUR = process.env.NUR ? process.env.NUR.split(",") : null;
const BREITEN = (process.env.BREITEN || "1280x800,412x915").split(",").map((b) => b.split("x").map(Number));
const DSF = Number(process.env.DSF || 1);
await mkdir(OUT, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "buero.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" });
    res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const fake = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium" });
const HEUTE = "2026-10-14";
const UHR = "2026-10-14T10:30:00";
const BEREICHE = ["heute", "kalender", "schueler", "pruefungen", "fristen", "zahlungen", "fahrchecks", "zahlen", "team", "flotte", "einstellungen", "urlaub", "verkaeufe"];
const TEST_PIN = { "Paula Muster": "7352" };
let fehler = 0;
for (const [w, h] of BREITEN) {
  for (const b of BEREICHE) {
    if (NUR && !NUR.includes(b)) continue;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: DSF, colorScheme: DUNKEL ? "dark" : "light" });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => { fehler++; console.log("JS-Fehler", b, w, String(e)); });
    await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.continue().catch(() => r.fulfill({ status: 200, body: "" })));
    const daten = bauDaten(HEUTE);
    await page.addInitScript(([d]) => { window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: { user: { id: "ad-1", email: "ad-1@example.org" } } }; }, [daten]);
    await page.clock.install({ time: new Date(UHR) });
    await page.goto(basis + "buero.html#" + b);
    await page.waitForTimeout(500);
    const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1200 }).catch(() => null);
    if (frage) { await page.click('#werListe button:has-text("Paula Muster")'); await page.keyboard.type(TEST_PIN["Paula Muster"], { delay: 20 }); }
    await page.waitForTimeout(700);
    await page.evaluate(() => document.fonts && document.fonts.ready);
    await page.screenshot({ path: join(OUT, `${b}-${w}.png`) });
    await ctx.close();
  }
}
await browser.close();
server.close();
console.log("Bilder in", OUT, fehler ? `(${fehler} JS-Fehler)` : "(keine JS-Fehler)");
