// W32: Vorher/Nachher-Bilder der Schülermaske (Überblick). Nur erfundene Daten, keine Datenbank.
// Aufruf: NODE_PATH=$(npm root -g) node scripts/w32-schuelermaske-bilder.mjs <vorher|nachher> [KOMPASS_ROOT]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const REPO = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const NAME = process.argv[2] || "vorher";
const ROOT = process.argv[3] || REPO;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try { const p = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const d = await readFile(join(ROOT, p === "/" ? "index.html" : p)); res.writeHead(200, { "Content-Type": TYPES[extname(p)] || "application/octet-stream" }); res.end(d);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const JETZT = new Date("2026-10-14T10:30:00+02:00");
async function bild(theme, mitSchule, datei, offen = false) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await ctx.newPage();
  const fehler = []; page.on("pageerror", (e) => fehler.push(e.message));
  await page.clock.setFixedTime(JETZT);
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  await page.goto(basis + "index.html", { waitUntil: "load" });
  await page.waitForTimeout(600);
  await page.evaluate(({ theme, mitSchule, offen }) => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    const leer = async () => ({ data: [], error: null });
    const q = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? undefined : k === "single" || k === "maybeSingle" ? leer : () => q), apply: () => q });
    window.getSupa = () => ({ from: () => q, rpc: leer, auth: { getUser: leer, getSession: leer }, functions: { invoke: leer } });
    ensureAusbildungsplaene(); ensureDB();
    const c = DB.ausbildungsplaene.find((p) => p.standard) || DB.ausbildungsplaene[0];
    const s = { id: "s1", name: "Lena Beispiel", form: "B", created: Date.now(), plan: newPlan(), planId: c.id, planSnapshot: JSON.parse(JSON.stringify(c.stufen)),
      telefon: "0170 1234567", email: "lena@beispiel.de", geburtsdatum: "2008-03-12", beginn: "08/2026", theoriePct: 70 };
    s.plan.sonder = { ueberland: [], autobahn: [], nacht: [] };
    ensure(s);
    const ids = evalSkillsFor(s); ids.slice(0, Math.round(ids.length * 0.55)).forEach((id) => { s.plan.ampeln[id] = "gruen"; });
    s.plan.ampelnZeit[ids[0]] = "2026-10-13T15:00:00";
    DB.students = [s];
    DB.lessons = [
      { id: "a1", date: "2026-10-13", von: "14:00", bis: "15:30", art: "fahrstunde", sid: "s1", name: "", status: "geplant", note: "", fc: null },
      { id: "a2", date: "2026-10-16", von: "16:00", bis: "17:30", art: "fahrstunde", sid: "s1", name: "", status: "geplant", note: "", fc: null },
    ];
    DB.termine = []; DB.exams = [];
    if (mitSchule) {
      _authUser = { id: "u1" }; _authProfile = { id: "u1", fahrschule_id: "fs1", rolle: "fahrlehrer" };
      _adrSpalteDa = true;
      _schuelerFristen = { s1: { kundennummer: 1042, bewerbernummer: "BW-12345", theorie_frist_bis: "2027-04-30", strasse: "Musterweg 3", plz: "70173", ort: "Stuttgart" } };
      _paketVerkauft = { s1: { name: "Erfundenes Paket", posten: [{ art: "fahrstunde", bezeichnung: "Fahrstunden", anzahl: 20 }, { art: "grundbetrag", bezeichnung: "Grundbetrag", anzahl: 1 }] } };
    }
    _navStack = [];
    localStorage.setItem("serband-backup-stamp", String(Date.now()));
    localStorage.setItem(THEME_KEY, theme); applyTheme();
    localStorage.setItem("serband-akte-klapp", offen ? JSON.stringify({ ausbildung: 1, empfehlungen: 1, daten: 1 }) : "{}");
    routeDetail("s1");
  }, { theme, mitSchule, offen });
  await page.waitForTimeout(900);
  await page.screenshot({ path: datei + "-oben.png" });
  // ganze Seite: Ansicht so hoch machen wie ihr Inhalt
  const h = await page.evaluate(() => { const v = document.getElementById("view"); return v.scrollHeight + v.getBoundingClientRect().top + 40; });
  await page.setViewportSize({ width: 412, height: Math.ceil(h) });
  await page.waitForTimeout(400);
  await page.screenshot({ path: datei + "-ganz.png" });
  if (fehler.length) console.log("JS-Fehler:", fehler);
  await ctx.close();
}
const out = join(REPO, "docs/w32");
await bild("light", true, join(out, NAME + "-fahrschule-hell"));
await bild("dark", false, join(out, NAME + "-allein-dunkel"));
if (NAME === "nachher") await bild("light", true, join(out, NAME + "-fahrschule-hell-aufgeklappt"), true);
await browser.close(); server.close();
console.log("fertig", NAME);
