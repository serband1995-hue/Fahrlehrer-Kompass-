// W41 Bestandsanalyse Büro: fotografiert jede Ansicht im Vorführ-Modus und misst Kacheln, Schrift, Knöpfe, Filter.
// Nur erfundene Vorführ-Daten, keine Datenbank. Aufruf (aus dem Repo):
//   NODE_PATH=$(npm root -g) node docs/ordnung-buero/aufnahme-buero.mjs [nurmessen]
// Ergebnis: kontrolle-bilder/ordnung-buero/*.png und docs/ordnung-buero/messwerte-buero.json
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const BILDER = join(ROOT, "kontrolle-bilder", "ordnung-buero");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "buero.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
await mkdir(BILDER, { recursive: true });
const browser = await chromium.launch();

const ANSICHTEN = [
  ["heute", "#heute"], ["heute-alle", "#heute?alle=1"],
  ["kalender-tag", "#kalender"], ["kalender-woche", "#kalender?ansicht=woche"], ["kalender-monat", "#kalender?ansicht=monat"], ["kalender-jahr", "#kalender?ansicht=jahr"],
  ["kalender-urlaub", "#urlaub"], ["kalender-schichtplan", "#schichtplan"], ["kalender-auslastung", "#auslastung"],
  ["schueler", "#schueler"], ["pruefungen", "#pruefungen"], ["fristen", "#fristen"],
  ["zahlungen-preise", "#preise"], ["zahlungen-pakete", "#preise?reiter=pakete"], ["zahlungen-belege", "#belege"], ["zahlungen-verkaeufe", "#verkaeufe"],
  ["fahrcheck", "#fahrchecks"], ["statistik", "#zahlen"], ["statistik-durchfall", "#fehler"], ["statistik-verschiebungen", "#verlauf"],
  ["team", "#team"], ["fahrzeuge", "#flotte"], ["strecken", "#strecken"], ["neuigkeiten", "#neuigkeiten"], ["einstellungen", "#einstellungen"], ["backups", "#backups"],
];
const GROESSEN = { desktop: [1440, 900], ipad: [1180, 820], handy: [412, 860] };

// Mehr Fahrlehrer und Autos (10 / 8), um das Umbrechen der Filter zu sehen
const VIEL = `(() => { let f; Object.defineProperty(window, "__FAKE", { configurable: true, get() { return f; }, set(v) {
  f = v; const t = v && v.tabellen; if (!t || t.__viel) return; t.__viel = true;
  const namen = ["Franz", "Greta", "Hakan", "Ida", "Jonas"];
  namen.forEach((n, i) => t.profiles.push({ id: "fl-x" + i, name: n + " Muster", email: "x" + i + "@example.org", rolle: "fahrlehrer", fahrschule_id: "fs-test-1", aktiv: true, agb_akzeptiert_version: "1.0", klassen: ["B"] }));
  ["Polo Automatik 2", "Golf Schalter 3", "Transporter BE", "Motorrad A2"].forEach((n, i) => t.fahrschule_fahrzeuge.push({ id: "fz-x" + i, fahrschule_id: "fs-test-1", name: n, typ: "schalt", aktiv: true, erstellt_am: "2026-01-01" }));
} }); })();`;

function messen() {
  const v = document.getElementById("ansicht") || document.body;
  const cs = (e) => getComputedStyle(e);
  const sicht = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && cs(e).visibility !== "hidden"; };
  const alle = [...v.querySelectorAll("*")].filter((e) => !e.closest("svg,dialog") && sicht(e));
  // Kachel-artige Kästen: Rahmen oder Schatten oder eigener Hintergrund, Radius >= 6, mind. 120×36
  const kaesten = alle.filter((e) => {
    const s = cs(e), r = e.getBoundingClientRect();
    if (r.width < 120 || r.height < 36) return false;
    if (e.matches("button,a,input,select,textarea,label,summary,.knopf,.tab,.chip,td,th,tr,table")) return false;
    const rad = parseFloat(s.borderTopLeftRadius) || 0;
    const rahmen = parseFloat(s.borderTopWidth) > 0 && parseFloat(s.borderLeftWidth) > 0;
    const schatten = s.boxShadow !== "none";
    const bg = s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== cs(e.parentElement).backgroundColor;
    return rad >= 6 && (rahmen || schatten || bg);
  });
  const stil = (e) => { const s = cs(e); return `r${s.borderTopLeftRadius} b${s.borderTopWidth} ${s.borderTopColor} sh:${s.boxShadow === "none" ? "-" : "ja"} p${s.paddingTop}/${s.paddingLeft} bg${s.backgroundColor}`; };
  const kStile = {}; kaesten.forEach((e) => { const k = stil(e); kStile[k] = (kStile[k] || 0) + 1; });
  // Schrift
  const text = alle.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
  const fs = {}, fw = {};
  text.forEach((e) => { const s = cs(e); fs[s.fontSize] = (fs[s.fontSize] || 0) + 1; fw[s.fontWeight] = (fw[s.fontWeight] || 0) + 1; });
  // Knöpfe
  const kn = alle.filter((e) => e.matches("button,.knopf,a.tab,.tab,.chip,summary,a.textknopf,.textknopf"));
  const kSig = {}; kn.forEach((e) => { const s = cs(e), r = e.getBoundingClientRect(); const k = `h${Math.round(r.height)} r${s.borderTopLeftRadius} fs${s.fontSize}/${s.fontWeight} bg${s.backgroundColor} b${s.borderTopWidth}`; kSig[k] = (kSig[k] || 0) + 1; });
  // Abstände zwischen untereinander stehenden Kästen (gleiche Eltern)
  const luecken = {};
  kaesten.forEach((e) => { let n = e.nextElementSibling; while (n && !sicht(n)) n = n.nextElementSibling; if (n && kaesten.includes(n)) { const g = Math.round(n.getBoundingClientRect().top - e.getBoundingClientRect().bottom); if (g >= 0) luecken[g] = (luecken[g] || 0) + 1; } });
  const raster = alle.some((e) => cs(e).display.includes("grid") && e.children.length >= 3 && e.getBoundingClientRect().width > 300);
  // Filter: Zeilen mit Auswahl/Chips/Reitern/Suche
  const fsel = ".filterzeile,.chips,.tabs,select.suche,input[type=search],details>summary,.knopfreihe";
  const zeilen = (e) => { const tops = new Set(); [...e.children].filter(sicht).forEach((c) => tops.add(Math.round(c.getBoundingClientRect().top / 8))); return tops.size || 1; };
  const filter = [...v.querySelectorAll(".filterzeile,.chips,.tabs,details[class*=filter]")].filter(sicht).filter((e) => !e.parentElement.closest(".filterzeile,.chips,.tabs")).map((e) => ({
    cls: (e.className || e.tagName).toString().slice(0, 40), was: (e.getAttribute("aria-label") || e.querySelector(".chip-titel,summary")?.textContent || e.textContent).trim().replace(/\s+/g, " ").slice(0, 50),
    eintraege: e.querySelectorAll(".chip,.tab,option,button,select,input").length, zeilen: zeilen(e), hoehe: Math.round(e.getBoundingClientRect().height), top: Math.round(e.getBoundingClientRect().top + scrollY),
  }));
  const selects = [...v.querySelectorAll("select.suche, select")].filter(sicht).filter((e) => !e.closest("dialog,form")).map((e) => ({ was: e.getAttribute("aria-label") || e.closest("label")?.textContent.trim().slice(0, 30) || e.id, opt: e.options.length, w: Math.round(e.getBoundingClientRect().width) }));
  // Kopfbereich bis zum ersten Inhalt: Höhe aller Bedienzeilen über der ersten Tabelle/Liste/Kalenderfläche
  const inhalt = v.querySelector(".kalender,table,.monat,.jahr,ul,ol,.m-raster");
  const kopfH = inhalt ? Math.round(inhalt.getBoundingClientRect().top - v.getBoundingClientRect().top) : null;
  return {
    kaesten: kaesten.length, karte: v.querySelectorAll(".karte").length, kachelStile: Object.keys(kStile).length, kStile,
    schriftgroessen: Object.keys(fs).length, fs, gewichte: Object.keys(fw).length, fw,
    knopfStile: Object.keys(kSig).length, knoepfe: kn.length, kSig, luecken, raster, filter, selects, kopfH,
    titel: document.getElementById("titel")?.textContent || "", seiteH: document.documentElement.scrollHeight,
  };
}

const nurMessen = process.argv[2] === "nurmessen";
const ergebnis = {};
async function lauf(name, hash, groesse, { viel = false, foto = true, vorher } = {}) {
  const [w, h] = GROESSEN[groesse];
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: foto && !nurMessen ? 2 : 1, colorScheme: "light", locale: "de-DE", timezoneId: "Europe/Berlin" });
  const page = await ctx.newPage();
  const fehler = [];
  page.on("pageerror", (e) => fehler.push(String(e)));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  if (viel) await page.addInitScript(VIEL);
  await page.goto(basis + "buero.html?vorfuehrung" + hash);
  await page.waitForTimeout(700);
  if (vorher) { await vorher(page); await page.waitForTimeout(300); }
  // Filter aufklappen (Terminarten usw.)
  await page.evaluate(() => document.querySelectorAll("#ansicht details[class*=filter]").forEach((d) => (d.open = true)));
  await page.waitForTimeout(150);
  const m = await page.evaluate(messen);
  m.jsFehler = fehler;
  const key = `${name}${viel ? "-viel" : ""}@${groesse}`;
  ergebnis[key] = m;
  if (foto && !nurMessen) await page.screenshot({ path: join(BILDER, `${name}${viel ? "-10fl-8autos" : ""}-${groesse}.png`), fullPage: groesse !== "handy" ? true : false });
  await ctx.close();
}
for (const [name, hash] of ANSICHTEN) {
  await lauf(name, hash, "desktop");
  await lauf(name, hash, "ipad", { foto: ["kalender-tag", "kalender-woche", "schueler", "pruefungen", "fristen", "fahrcheck", "statistik", "heute", "team", "fahrzeuge"].includes(name) });
  await lauf(name, hash, "handy", { foto: ["kalender-tag", "schueler", "fahrcheck", "heute"].includes(name) });
}
for (const [name, hash] of ANSICHTEN.filter(([n]) => /^kalender-(tag|woche|monat)$|fahrcheck|statistik$|schueler|pruefungen|fahrzeuge/.test(n))) {
  await lauf(name, hash, "desktop", { viel: true });
  await lauf(name, hash, "ipad", { viel: true, foto: name === "kalender-tag" });
  await lauf(name, hash, "handy", { viel: true, foto: name === "kalender-tag" });
}
await writeFile(join(ROOT, "docs", "ordnung-buero", "messwerte-buero.json"), JSON.stringify(ergebnis, null, 1));
console.log("fertig", Object.keys(ergebnis).length, "Messungen");
for (const [k, m] of Object.entries(ergebnis)) if (m.jsFehler.length) console.log("JS-Fehler", k, m.jsFehler[0]);
await browser.close(); server.close();
