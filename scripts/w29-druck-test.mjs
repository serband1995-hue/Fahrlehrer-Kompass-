// W29: fünf kleine Fehler aus dem Büro-Handbuch (W30). Erfundene Daten (Vorführ-Modus), alle Fremdanfragen blockiert, nichts verlässt den Browser.
//  1) Wochenkalender-Druck: Seite 1 hat Kalender-Inhalt (nicht leer, Raster beginnt nicht erst auf Seite 2)
//  2) Prüfungen › Ergebnisse eintragen: Hinweis „Wiederholung … frühestens ab …“ hat normale Breite und bricht nicht Wort für Wort um
//  3) QR-Blatt (und alle anderen Druckfenster): sinnvoller Fenstertitel statt „Dokument“, keine Überschrift „Dokument“
//  4) Logo im Druckfenster: print() kommt erst nach dem Laden des Bildes; ein kaputtes oder hängendes Bild blockiert den Druck nie
//  5) verwalterNamen(): kein fester Personenname im Code, Namen kommen aus den Daten
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/w29-druck-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { bauDaten } = require("../buero-vorfuehrung.js");
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const HEUTE = new Date().toISOString().slice(0, 10);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const tag = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

// Logo-Datei je nach Modus: "ok" sofort, "langsam" nach 1,2 s, "kaputt" 404, "haengt" antwortet nie (kein Playwright-Routing: das hängt bei Popups)
let logoModus = "ok";
const offeneAntworten = [];
const fake = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8"); // statt der Datenbank-Bibliothek: erfundene Daten (Vorführ-Modus)
const server = createServer(async (req, res) => {
  if (/^\/vendor\/supabase-js-[^/]*\.js/.test(req.url)) { res.writeHead(200, { "Content-Type": "text/javascript" }); res.end(fake); return; }
  if (/^\/logos\/[^/]+\.png/.test(req.url)) {
    if (logoModus === "kaputt") { res.writeHead(404); res.end(); }
    else if (logoModus === "haengt") offeneAntworten.push(res);
    else setTimeout(() => { res.writeHead(200, { "Content-Type": "image/png" }); res.end(PNG); }, logoModus === "langsam" ? 1200 : 0);
    return;
  }
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "buero.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
// Fremdanfragen blockiert: außer 127.0.0.1 löst der Browser keinen Namen auf (Routing wäre hier ungeeignet: es hängt Bilder in Druckfenstern/Popups)
const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"] });
let fehlerZahl = 0;
const ok = (t) => console.log("ok  " + t);
const fehler = (t) => { fehlerZahl++; console.log("FEHLER  " + t); };
async function pruefe(id, text, fn) {
  let r; try { r = await fn(); } catch (e) { r = "Test-Ausnahme: " + String(e.message || e).split("\n")[0]; }
  if (r === undefined || r === null || r === true || (Array.isArray(r) && !r.length)) ok(`${id} ${text}`);
  else fehler(`${id} ${text}: ${Array.isArray(r) ? r.join(" · ") : r}`);
}

// Seite im Vorführ-Modus öffnen; Fremdanfragen blockiert (nur 127.0.0.1)
async function oeffne(hash, { breite = 1366, hoehe = 860, nutzer = "bu-1", daten } = {}) {
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe } });
  // Im Druckfenster (Popup) wird print() nur protokolliert: Zeit seit Start und Zustand der Bilder, kein echter Druckdialog
  await ctx.addInitScript(() => {
    if (!window.opener) return;
    window.print = () => { try { window.opener.__prot.push({ ms: Date.now() - window.opener.__t0, bilder: [...document.images].map((i) => ({ komplett: i.complete, breite: i.naturalWidth })) }); } catch (e) { /* Opener weg */ } };
  });
  const page = await ctx.newPage();
  const konsole = [];
  page.on("pageerror", (e) => konsole.push(String(e)));
  const d = bauDaten(HEUTE);
  if (daten) daten(d);
  await page.addInitScript(([dd, s]) => { window.__FAKE = { tabellen: dd.tabellen, konten: dd.konten, session: s }; }, [d, { user: { id: nutzer, email: nutzer + "@example.org" } }]);
  await page.goto(basis + "buero.html" + hash);
  await page.waitForTimeout(500);
  const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1200 }).catch(() => null);
  if (frage) { await page.click('#werListe button:has-text("Paula Muster")'); await page.keyboard.type("7352", { delay: 20 }); await page.waitForTimeout(300); }
  await page.waitForTimeout(500);
  return { page, ctx, konsole };
}

/* ---------- 1) Wochenkalender-Druck: Seite 1 nicht leer ---------- */
const hatPdftotext = spawnSync("pdftotext", ["-v"]).error == null;
async function wochePdf(extra) {
  const t0 = tag(-3);
  const { page, ctx } = await oeffne(`#kalender?ansicht=woche&tag=${t0}`, { daten: (d) => {
    if (!extra) return;
    // Frühester und spätester Termin weiten den Kalender auf 06–22 Uhr: das Raster ist dann höher als der Rest von Seite 1, aber niedriger als eine ganze Seite
    const e = d.tabellen.kalender_termine.find((t) => t.fahrlehrer_id === "fl-1");
    d.tabellen.kalender_termine.push({ ...e, id: "w29-a", datum: t0, von: "06:00", bis: "07:00" }, { ...e, id: "w29-b", datum: t0, von: "20:30", bis: "22:00" });
  } });
  await page.evaluate(() => fuelleDruckKopf());
  await page.emulateMedia({ media: "print" });
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  await ctx.close();
  const dir = mkdtempSync(join(tmpdir(), "w29-")); const datei = join(dir, "k.pdf"); writeFileSync(datei, pdf);
  const seitenText = (n) => spawnSync("pdftotext", ["-f", String(n), "-l", String(n), "-layout", datei, "-"], { encoding: "utf8" }).stdout || "";
  const info = spawnSync("pdfinfo", [datei], { encoding: "utf8" }).stdout || "";
  const seiten = Number((info.match(/Pages:\s+(\d+)/) || [])[1] || 0);
  const r = { seiten, s1: seitenText(1), s2: seiten > 1 ? seitenText(2) : "" };
  rmSync(dir, { recursive: true, force: true });
  return r;
}
if (!hatPdftotext) console.log("HINWEIS  pdftotext fehlt: Prüfung 1 wird übersprungen");
else for (const [name, extra] of [["Standard 07–21 Uhr", false], ["erweitert 06–22 Uhr", true]]) {
  await pruefe("1", `Wochenkalender-Druck (${name}): Seite 1 enthält das Kalender-Raster`, async () => {
    const r = await wochePdf(extra);
    const f = [];
    if (!/Mo \d\d\.\d\d\./.test(r.s1) || !/Woche \d+/.test(r.s1)) f.push("Wochenkopf (Mo …) steht nicht auf Seite 1");
    if (!/\b0[6-9]:00|\b1\d:00/.test(r.s1)) f.push("keine Uhrzeiten des Rasters auf Seite 1");
    if (!/\d\d:\d\d–\d\d:\d\d/.test(r.s1)) f.push("kein Termin auf Seite 1");
    if (r.seiten < 1 || r.seiten > 2) f.push(r.seiten + " Seiten");
    return f;
  });
}

/* ---------- 2) Hinweis „Wiederholung … frühestens ab …“ ---------- */
{
  const { page, ctx } = await oeffne("#pruefungen?ansicht=ergebnis", { daten: (d) => {
    d.tabellen.pruefungstermine.push({ id: "pt-w29", fahrschule_id: "fs-test-1", schueler_id: "s12", fahrlehrer_id: "fl-2", art: "praxis", klasse: "B", datum: tag(-1), von: "11:00", status: "geplant" });
  } });
  await page.click('[data-enein="pt-w29"]'); await page.waitForTimeout(400);
  for (const b of [1366, 1024]) {
    await page.setViewportSize({ width: b, height: 860 }); await page.waitForTimeout(250);
    await pruefe("2", `Hinweis „Wiederholung … frühestens ab …“ bei ${b} px: normale Breite, höchstens 3 Zeilen`, async () => {
      const m = await page.evaluate(() => {
        const e = document.querySelector("[data-wiederholung]"); if (!e) return null;
        const r = e.getBoundingClientRect(), z = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.35;
        return { w: Math.round(r.width), h: Math.round(r.height), zeilen: Math.round(r.height / z), text: e.textContent };
      });
      if (!m) return "Hinweis nicht gefunden";
      const f = [];
      const mind = b >= 1300 ? 200 : 160; // bei 1024 px ist die Zelle selbst nur ~190 px breit
      if (m.w < mind) f.push(`nur ${m.w} px breit (mindestens ${mind})`);
      if (m.zeilen > 3) f.push(`${m.zeilen} Zeilen hoch (${m.h} px)`);
      if (!/frühestens ab/.test(m.text)) f.push("Text falsch: " + m.text);
      return f;
    });
  }
  await ctx.close();
}

/* ---------- 3) Fenstertitel der Druckfenster ---------- */
{
  const { page, ctx, konsole } = await oeffne("#schueler");
  const titelVon = (html) => { const m = /<title>([^<]*)<\/title>/.exec(html); return m ? m[1].replace(/&amp;/g, "&").trim() : ""; };
  const fang = async (js) => {
    await page.evaluate(() => { window.__druck = []; DRUCK.fenster = (t, h) => { window.__druck.push(h); return { document: { getElementById: () => null }, print() {}, close() {} }; }; });
    await page.evaluate(js); return page.evaluate(() => window.__druck.pop() || "");
  };
  const qr = await fang(() => { const l = S.lehrer[0]; l.slug = "anton-muster"; luBuchungsDialog(l.id); document.querySelector("[data-luqrdruck]").click(); });
  const bericht = await fang(() => { luMonatsberichtOeffnen(new Date().toISOString().slice(0, 7)); });
  await pruefe("3", "QR-Blatt: Fenstertitel sinnvoll (nicht „Dokument“, nicht leer) und keine Überschrift „Dokument“", () => {
    if (!qr) return "kein Druckfenster erzeugt";
    const t = titelVon(qr), f = [];
    if (!t || t === "Dokument") f.push("Titel: „" + t + "“");
    if (!/QR/.test(t)) f.push("Titel nennt kein QR: „" + t + "“");
    if (/class="dtitel">Dokument/.test(qr)) f.push("Überschrift „Dokument“ im Blatt");
    return f;
  });
  await pruefe("3", "alle Druckfenster über DRUCK.dokument: Titel nie „Dokument“ oder leer", async () => {
    const r = await page.evaluate(() => {
      const faelle = [{ body: "x" }, { titel: "", body: "x" }, { titel: "", fahrschule: "Muster-Fahrschule", body: "x" }, { titel: "Bericht", body: "x" }, { titel: "", fenstertitel: "Eigener Titel", body: "x" }];
      return faelle.map((o) => { const h = DRUCK.dokument(o); const m = /<title>([^<]*)<\/title>/.exec(h); return { titel: m ? m[1] : "", dok: /class="dtitel">Dokument/.test(h) }; });
    });
    return r.filter((x) => !x.titel.trim() || x.titel === "Dokument" || x.dok).map((x) => JSON.stringify(x));
  });
  // Die übrigen Druckfenster der Seite: Anwesenheit und Ausbildungsnachweis haben eigene Titel
  await pruefe("3", "Monatsbericht: Fenstertitel sinnvoll", () => { const t = titelVon(bericht); return bericht && t && t !== "Dokument" ? [] : ["Titel: „" + t + "“"]; });
  const anw = await fang(() => { S.theorie = S.schueler.slice(0, 3).map((x) => ({ schueler_id: x.id, datum: "2026-11-20", lektion: "3" })); druckeAnwesenheit("2026-11-20", "3", { von: "18:00", bis: "19:30" }); });
  await pruefe("3", "Anwesenheitsliste: Fenstertitel sinnvoll", () => { const t = titelVon(anw); return anw && t && t !== "Dokument" ? [] : ["Titel: „" + t + "“"]; });
  if (konsole.length) fehler("3 Konsole: " + konsole.join(" | "));
  await ctx.close();
}

/* ---------- 4) Logo im Druckfenster: print() erst nach dem Laden ---------- */
// Das Druckfenster wird vom echten DRUCK.fenster geöffnet; print() im Popup wird nur protokolliert (Init-Skript oben), kein echter Druckdialog.
const PROTOKOLL = () => { window.__prot = []; window.__t0 = Date.now(); };
const LOGO_OK = (b) => b.length > 0 && b.every((x) => x.komplett && x.breite > 0);
async function druckfensterLauf(modus, aktion, warte) {
  logoModus = modus;
  const { page, ctx } = await oeffne("#schueler");
  await page.evaluate(() => { S.fs.slug = "boost"; });
  await page.evaluate(PROTOKOLL);
  await page.evaluate(aktion);
  await page.waitForTimeout(warte);
  const r = await page.evaluate(() => window.__prot);
  await ctx.close(); logoModus = "ok";
  return r;
}
const FENSTER = () => { DRUCK.fenster("Test", DRUCK.dokument({ titel: "Test", fahrschule: "Muster-Fahrschule", logo: DRUCK.logoUrl("boost"), body: "<p>Inhalt</p>" }), {}); };
await pruefe("4", "Druckfenster mit verzögertem Logo (1,2 s): print() erst nach dem Laden, Logo ist da", async () => {
  const r = await druckfensterLauf("langsam", FENSTER, 2600);
  if (r.length !== 1) return `print() ${r.length}× aufgerufen`;
  const f = [];
  if (r[0].ms < 1100) f.push(`print() schon nach ${r[0].ms} ms (Logo braucht 1200 ms)`);
  if (!LOGO_OK(r[0].bilder)) f.push("Logo beim Drucken nicht geladen: " + JSON.stringify(r[0].bilder));
  return f;
});
await pruefe("4", "Druckfenster mit kaputtem Logo (Datei fehlt): print() kommt trotzdem, ohne Lücke", async () => {
  const r = await druckfensterLauf("kaputt", FENSTER, 1500);
  if (r.length !== 1) return `print() ${r.length}× aufgerufen`;
  return r[0].bilder.length ? "kaputtes Bild bleibt im Blatt stehen" : [];
});
await pruefe("4", "Druckfenster mit hängendem Logo (antwortet nie): print() kommt nach dem Zeitlimit (2–4 s)", async () => {
  const r = await druckfensterLauf("haengt", FENSTER, 4200);
  if (r.length !== 1) return `print() ${r.length}× aufgerufen`;
  const f = [];
  if (r[0].ms < 2000) f.push(`schon nach ${r[0].ms} ms`);
  if (r[0].ms > 4000) f.push(`erst nach ${r[0].ms} ms`);
  return f;
});
await pruefe("4", "Knopf „Drucken“ im Druckfenster (Leiste), sofort getippt: wartet ebenfalls auf das Logo", async () => {
  logoModus = "langsam";
  const { page, ctx } = await oeffne("#schueler");
  await page.evaluate(() => { S.fs.slug = "boost"; });
  await page.evaluate(PROTOKOLL);
  const pop = page.waitForEvent("popup");
  await page.evaluate(() => { DRUCK.fenster("Test", DRUCK.dokument({ titel: "Test", fahrschule: "Muster-Fahrschule", logo: DRUCK.logoUrl("boost"), body: "<p>Inhalt</p>", leiste: true }), { auto: false }); });
  const w = await pop;
  await w.click("#dDruck"); await page.waitForTimeout(2600);
  const r = await page.evaluate(() => window.__prot); await ctx.close(); logoModus = "ok";
  if (r.length !== 1) return `print() ${r.length}× aufgerufen`;
  const f = [];
  if (r[0].ms < 1100) f.push(`print() schon nach ${r[0].ms} ms`);
  if (!LOGO_OK(r[0].bilder)) f.push("Logo beim Drucken nicht geladen");
  return f;
});
await pruefe("4", "Büro-Knopf „Drucken“ (Liste): print() erst nach dem Laden des Logos", async () => {
  logoModus = "langsam";
  const { page, ctx } = await oeffne("#schueler");
  await page.evaluate(() => { S.fs.slug = "boost"; window.__prot = []; const t0 = Date.now(); window.print = () => window.__prot.push({ ms: Date.now() - t0, bilder: [...document.querySelectorAll("#druckKopf img")].map((i) => ({ komplett: i.complete, breite: i.naturalWidth })) }); });
  await page.click("#drucken"); await page.waitForTimeout(2600);
  const r = await page.evaluate(() => window.__prot); await ctx.close(); logoModus = "ok";
  if (r.length !== 1) return `print() ${r.length}× aufgerufen`;
  const f = [];
  if (r[0].ms < 1100) f.push(`print() schon nach ${r[0].ms} ms`);
  if (!LOGO_OK(r[0].bilder)) f.push("Logo beim Drucken nicht geladen: " + JSON.stringify(r[0].bilder));
  return f;
});

/* ---------- 5) verwalterNamen(): keine festen Personennamen ---------- */
{
  const { page, ctx, konsole } = await oeffne("#heute");
  await pruefe("5", "verwalterNamen() liefert Namen aus den Daten (Betreiber aus den Profilen, Büro-Personen mit Verwalten-Recht)", async () => {
    const r = await page.evaluate(() => ({ alle: verwalterNamen(), ohneMia: verwalterNamen("bp-1") }));
    const f = [];
    for (const n of ["Muster Betrieb", "Mia Muster", "Noah Muster"]) if (!r.alle.includes(n)) f.push(`„${n}“ fehlt in: ${r.alle}`);
    if (/Paula|Tom/.test(r.alle)) f.push("Person ohne Verwalten-Recht steht drin: " + r.alle);
    if (r.ohneMia.includes("Mia Muster") || !r.ohneMia.includes("Noah Muster")) f.push("ohneId greift nicht: " + r.ohneMia);
    if (!/ oder Noah Muster$/.test(r.alle)) f.push("letzter Name nicht mit „oder“ angehängt: " + r.alle);
    return f;
  });
  await pruefe("5", "ohne Daten: neutraler Text „die Verwaltung“", async () => {
    const t = await page.evaluate(() => { const a = [S.team, S.personen, S.profil]; S.team = []; S.personen = []; S.profil = { rolle: "buero" }; const r = verwalterNamen(); [S.team, S.personen, S.profil] = a; return r; });
    return t === "die Verwaltung" ? [] : "„" + t + "“";
  });
  await pruefe("5", "im Quelltext von verwalterNamen() steht kein Personenname („Serband“)", async () => {
    const q = await page.evaluate(() => verwalterNamen.toString());
    return /Serband/i.test(q) ? "„Serband“ steht noch im Code" : [];
  });
  const quelle = await readFile(join(ROOT, "buero.js"), "utf8");
  await pruefe("5", "in buero.js steht „Serband“ nur noch in Kommentaren, nicht in Texten oder Code", () => {
    const code = quelle.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((z, i) => [i + 1, z.replace(/(^|[\s;,)])\/\/.*$/, "$1")]);
    const treffer = code.filter(([, z]) => /Serband/.test(z));
    return treffer.map(([, z]) => z.trim().slice(0, 80));
  });
  if (konsole.length) fehler("5 Konsole: " + konsole.join(" | "));
  await ctx.close();
}

await browser.close(); offeneAntworten.forEach((r) => r.destroy()); server.close();
console.log(fehlerZahl ? `\n${fehlerZahl} FEHLER` : "\nalles ok");
process.exit(fehlerZahl ? 1 : 0);
