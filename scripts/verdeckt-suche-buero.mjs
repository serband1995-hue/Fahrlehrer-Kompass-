// Verdeckt-Suche Büro (Ohne KI-Look, 17.12.2026): wie scripts/verdeckt-suche.mjs, aber für buero.html.
// Jede Seite ganz nach unten gescrollt (und ungescrollt mit OBEN=1): wird Inhalt von festen Teilen verdeckt
// (Rollen-Streifen, Kopfzeile, klebende Tabellenköpfe, Hinweise unten)? Breiten 1280, 1024, 768, 412 (BREITEN=… ändert).
// Nur die erfundenen Daten der Vorführung (buero-vorfuehrung.js), keine Datenbank.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/verdeckt-suche-buero.mjs [bild-ordner] [dunkel]   (BILD=1 speichert Bilder)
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
const BREITEN = (process.env.BREITEN || "1280x800,1024x768,768x1024,412x915").split(",").map((b) => b.split("x").map(Number));
if (process.env.BILD) await mkdir(OUT, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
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
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const SEITEN = ["heute", "kalender", "kalender?ansicht=woche", "schueler", "pruefungen", "fristen", "zahlungen", "preise", "verkaeufe", "belege", "fahrchecks", "zahlen",
  "team", "flotte", "strecken", "neuigkeiten", "einstellungen", "urlaub", "schichtplan", "auslastung", "backups"];
let funde = 0;
for (const [w, h] of BREITEN) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: DUNKEL ? "dark" : "light" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { funde++; console.log("JS-FEHLER", w, String(e)); });
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.fulfill({ status: 200, body: "" }));
  const daten = bauDaten("2026-10-14");
  await page.addInitScript(([d]) => { window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: { user: { id: "ad-1", email: "ad-1@example.org" } } }; }, [daten]);
  await page.clock.install({ time: new Date("2026-10-14T10:30:00") });
  await page.goto(basis + "buero.html#heute");
  await page.waitForTimeout(800);
  for (const k of SEITEN) {
    await page.evaluate((h) => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); location.hash = "#" + h; }, k);
    await page.waitForTimeout(600);
    const r = await page.evaluate((oben) => {
      const v = document.getElementById("ansicht"); if (!v) return ["#ansicht fehlt"];
      if (!oben) { window.scrollTo(0, document.documentElement.scrollHeight); document.scrollingElement.scrollTop = 1e6; }
      const sicht = (e) => { const s = getComputedStyle(e); if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
      const fest = [...document.querySelectorAll("body *")].filter((e) => {
        if (!sicht(e) || e.contains(v)) return false;
        const p = getComputedStyle(e).position;
        if (!["fixed", "sticky"].includes(p)) return false;
        if (e.closest("dialog,.toast,.seite")) return false; // Leiste links (PC) liegt neben dem Inhalt, nicht darüber
        const b = e.getBoundingClientRect();
        return b.height < innerHeight * 0.6 && b.bottom > 0 && b.top < innerHeight;
      }).filter((e, _, l) => !l.some((o) => o !== e && o.contains(e)));
      const name = (e) => e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + (typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/)[0] : "");
      const ziele = [...v.querySelectorAll("button, a, input, select, textarea, b, span, div, p, h1, h2, h3, h4, label, td, th")]
        .filter((e) => sicht(e) && !fest.some((f) => f.contains(e)) && ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || e.matches("button, a, input, select, textarea")));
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
      const out = [];
      for (const z of ziele) {
        const a = sichtbarRect(z); if (!a) continue;
        if (a.bottom <= 0 || a.top >= innerHeight) continue;
        for (const f of fest) {
          if (f.contains(z) || z.contains(f)) continue;
          const b = f.getBoundingClientRect();
          // Klebende Köpfe oben (Rollen-Streifen, Tabellenkopf) verdecken beim Scrollen gewollt, was darunter durchläuft:
          // gezählt wird nur, was ganz unten gescrollt noch darunter liegt UND unten am Bildschirm (untere Hälfte) festsitzt.
          if (b.top < innerHeight / 2) continue;
          const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (x > 2 && y > 2) out.push(`${name(z)} „${(z.textContent || z.value || "").trim().replace(/\s+/g, " ").slice(0, 28)}“ unter ${name(f)} (${Math.round(x)}×${Math.round(y)} px)`);
        }
      }
      // Seitlich abgeschnitten: Seite breiter als der Bildschirm
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`Seite ${document.documentElement.scrollWidth - innerWidth} px zu breit`);
      return [...new Set(out)].slice(0, 6);
    }, !!process.env.OBEN);
    if (r.length) { funde += r.length; console.log(`VERDECKT ${w} ${DUNKEL ? "dunkel" : "hell"} ${k}: ` + r.join(" | ")); } else console.log(`frei     ${w} ${DUNKEL ? "dunkel" : "hell"} ${k}`);
    if (process.env.BILD) await page.screenshot({ path: join(OUT, `verdeckt-${k.replace(/\W+/g, "-")}-${w}-unten.png`) });
  }
  await ctx.close();
}
console.log(funde ? `${funde} Fundstellen` : "nichts verdeckt");
await browser.close(); server.close();
