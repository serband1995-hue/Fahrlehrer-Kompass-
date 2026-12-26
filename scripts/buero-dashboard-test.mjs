// Test des Kennzahlen-Dashboards auf „Heute“ (Runde 1, Richtung B) und der neuen Büro-Schriften, mit erfundenen Daten.
// Prüft: Kacheln mit Zahlen aus den Vorführdaten, Klick führt in die Liste, Zurück-Taste, Kurve und Ring, Schriften geladen,
// alle Büro-Bereiche bei 1366 und 412 px hell und dunkel ohne seitliches Scrollen und ohne Konsolenfehler, optional Bilder.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/buero-dashboard-test.mjs [ordner-fuer-fotos]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { bauDaten } = require("../buero-vorfuehrung.js");
const { chromium } = require("playwright");
const KR = require("../kompass-rechnen.js");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const FOTOS = process.argv[2] || null;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const HEUTE = new Date().toISOString().slice(0, 10);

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
if (FOTOS) await mkdir(FOTOS, { recursive: true });

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}); // GitHub: eigener Browser, hier: vorinstalliert
let probleme = 0;
function fehler(text) { probleme++; console.log("FEHLER:", text); }

async function oeffne({ nutzer, breite = 1366, hoehe = 860, hash = "", dunkel = false, vorbereiten, wer = "Paula Muster", uhr }) {
  const daten = bauDaten(HEUTE);
  const session = nutzer ? { user: { id: nutzer, email: nutzer + "@example.org" } } : null;
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: dunkel ? "dark" : "light" });
  const page = await ctx.newPage();
  const konsole = [];
  page.on("console", (m) => { if (m.type() === "error" && !/\/logos\/[^/]+\.png/.test((m.location() || {}).url || "")) konsole.push(m.text()); }); // W26: fehlendes Logo (Datei fehlt) ist gewollt: Quittung und Ausdrucke lassen es dann weg
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript(([d, s, v]) => {
    window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: s };
    if (v) (new Function("F", v))(window.__FAKE);
  }, [daten, session, vorbereiten ? vorbereiten.toString().replace(/^[^{]*{/, "").replace(/}\s*$/, "") : ""]);
  if (uhr) await page.clock.install({ time: new Date(uhr) }); // Uhrzeit fest vorgeben (läuft ab da weiter)
  await page.goto(basis + "buero.html" + hash);
  await page.waitForTimeout(400);
  // Gemeinsamer Büro-Zugang: „Wer bedient gerade?“ beantworten (Super-Admin wird nicht gefragt)
  if (wer && nutzer) {
    const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1200 }).catch(() => null);
    if (frage) { await meldePinAn(page, wer); }
  }
  return { page, ctx, konsole };
}
// Sauberes Layout: nichts ragt aus seinem Kästchen, kein Text überlappt anderen Text,
// kein Text wird ungewollt abgeschnitten (gewolltes „…“ nur in Kalender-Kacheln und Kalenderköpfen).
async function pruefeLayout(page, name) {
  const r = await page.evaluate(() => {
    // Die Seite (nicht den Dialog-Inhalt) nach oben holen: Playwright scrollt beim Klicken, dann läge der klebende
    // Rollenstreifen über einer Kachel und ergäbe einen Scheinfund. Danach die alte Position wiederherstellen.
    const sx = window.scrollX, sy = window.scrollY;
    window.scrollTo(0, 0);
    try { return layoutPruefen(); } finally { window.scrollTo(sx, sy); }
    function layoutPruefen() {
    const sichtbar = (el) => { const b = el.getBoundingClientRect(); const st = getComputedStyle(el); return b.width > 0 && b.height > 0 && st.visibility !== "hidden" && st.display !== "none"; };
    const gewolltGekuerzt = (el) => !!el.closest(".k-termin, .k-kopf, .hb-name, .nutzer-name, .nutzer-rolle, details:not([open])");
    const probleme = [];
    // 1) Inhalt ragt aus Kästchen
    for (const box of document.querySelectorAll(".kachel, .karte, .dialog-form, .aufgabe, .login-karte, .seite")) {
      if (!sichtbar(box)) continue;
      const b = box.getBoundingClientRect();
      for (const el of box.querySelectorAll("*")) {
        if (!sichtbar(el) || gewolltGekuerzt(el) || el.closest(".dialog-inhalt") && box.classList.contains("dialog-form")) continue;
        const e = el.getBoundingClientRect();
        if (e.left < b.left - 1 || e.right > b.right + 1) { probleme.push("ragt seitlich aus " + box.className.split(" ")[0] + ": " + el.tagName + "." + String(el.className).split(" ")[0] + " „" + (el.textContent || "").trim().slice(0, 30) + "“"); break; }
      }
    }
    // 1b) Knöpfe und Marken ragen über den Rand ihrer Tabellenzelle
    for (const el of document.querySelectorAll("td .knopf, td .marke-pill, td .haken, td select, td input")) {
      if (!sichtbar(el) || gewolltGekuerzt(el)) continue;
      const z = el.closest("td").getBoundingClientRect(), e = el.getBoundingClientRect();
      if (e.right > z.right + 1 || e.left < z.left - 1) { probleme.push("ragt aus Tabellenzelle: " + el.tagName + " „" + (el.textContent || "").trim().slice(0, 25) + "“"); break; }
    }
    // 2) Abgeschnittener Text
    for (const el of document.querySelectorAll("td, th, .knopf, .tab, .marke-pill, .name, .wert, .nav-punkt, .unter, h1, h2, h3, label, .chip, .aufgabe")) {
      if (!sichtbar(el) || gewolltGekuerzt(el)) continue;
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible") probleme.push("Text abgeschnitten: " + el.tagName + " „" + el.textContent.trim().slice(0, 30) + "“");
    }
    // 3) Text überlappt Text
    const blaetter = [];
    // Ein offenes Vollbild-Fenster (PIN) verdeckt die Seite absichtlich: dann nur das Fenster prüfen
    const ueber = document.querySelector("#wer:not([hidden])");
    // Mehrere Fenster übereinander: nur das oberste ist zu sehen, die darunter liegenden zählen nicht
    const fenster = [...document.querySelectorAll("dialog[open]")], oberstes = fenster[fenster.length - 1];
    const walker = document.createTreeWalker(ueber || document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const t = walker.currentNode;
      if (oberstes && t.parentElement && t.parentElement.closest("dialog[open]") && t.parentElement.closest("dialog[open]") !== oberstes) continue;
      if (!t.textContent.trim() || !t.parentElement || !sichtbar(t.parentElement) || t.parentElement.closest("#toast, .toast-undo, #tip, svg, dialog:not([open]), option, select, details:not([open]) > :not(summary)") || gewolltGekuerzt(t.parentElement)) continue;
      // Text, der in einem Scrollbereich gerade verdeckt ist, zählt nicht
      let clip = null;
      for (let a = t.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if (o === "auto" || o === "scroll" || o === "hidden") { clip = a.getBoundingClientRect(); break; } }
      const rg = document.createRange(); rg.selectNodeContents(t);
      for (const q of rg.getClientRects()) {
        if (q.width <= 2 || q.height <= 2) continue;
        if (clip && (q.top < clip.top - 1 || q.bottom > clip.bottom + 1)) continue;
        blaetter.push({ q, t: t.textContent.trim().slice(0, 25), el: t.parentElement });
      }
    }
    for (let i = 0; i < blaetter.length; i++) for (let j = i + 1; j < blaetter.length; j++) {
      const a = blaetter[i].q, b = blaetter[j].q;
      const ueber = Math.min(a.right, b.right) - Math.max(a.left, b.left), hoch = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ueber > 3 && hoch > 3 && blaetter[i].el !== blaetter[j].el) {
        // Dialog liegt bewusst über der Seite
        const dlgA = !!blaetter[i].el.closest("dialog[open]"), dlgB = !!blaetter[j].el.closest("dialog[open]");
        if (dlgA !== dlgB) continue;
        probleme.push(`Text überlappt: „${blaetter[i].t}“ / „${blaetter[j].t}“`);
      }
    }
    return [...new Set(probleme)].slice(0, 6);
    }
  });
  for (const p of r) fehler(`${name}: ${p}`);
}
const TEST_PIN = { "Paula Muster": "7352" };
async function meldePinAn(page, name) {
  await page.click(`#werListe button:has-text("${name}")`);
  await page.keyboard.type(TEST_PIN[name], { delay: 20 });
  await page.waitForTimeout(150);
}
// Kennzahl-Bausteine müssen auch bei 412 px in ihrer Karte bleiben
async function pruefeHeute412(page, id) {
  if (id !== "heute" && id !== "zahlen") return; // Handy: Zeilen des Eingangs auf „Heute“, die beiden Diagramme unter „Statistik“
  const n = await page.evaluate((heute) => document.querySelectorAll(heute ? "#ansicht .h-zeile" : ".kz-diagramme .karte").length, id === "heute");
  if (n < (id === "heute" ? 3 : 2)) fehler(`${id} 412px: ${id === "heute" ? "Zeilen im Eingang" : "Diagramme"} fehlen (${n})`);
  const r = await page.evaluate(() => [...document.querySelectorAll("#ansicht .h-zeile, .h-kreise a, .kz-diagramme .karte")].flatMap((box) => { const b = box.getBoundingClientRect(); return [...box.querySelectorAll("*")].filter((el) => { const e = el.getBoundingClientRect(); return e.width > 0 && (e.left < b.left - 1 || e.right > b.right + 1); }).map((el) => box.className.split(" ")[0] + ": " + el.tagName + "." + String(el.className.baseVal ?? el.className)); }).slice(0, 4));
  for (const p of r) fehler(`${id} 412px ragt über den Rand: ` + p);
}
const WARTE = (page) => page.waitForTimeout(350);

// 1) Heute: Kacheln, Kurve, Ring, Schriften
{
  const { page, ctx, konsole } = await oeffne({ nutzer: "bu-1", hash: "#heute" });
  await page.waitForSelector(".kz-kachel", { timeout: 4000 }).catch(() => fehler("Heute: keine Kennzahl-Kacheln"));
  const kach = await page.$$eval(".kz-kachel", (l) => l.map((a) => ({ id: a.dataset.kz, href: a.getAttribute("href"), zahl: a.querySelector(".kz-zahl").textContent.trim(), wandel: !!a.querySelector(".wandel"), spark: !!a.querySelector(".mini") })));
  if (kach.length !== 6) fehler(`Heute: ${kach.length} statt 6 Kacheln`); // R2 T5: dazu „Offen gesamt“ (Euro); R3 T2: „Aufgaben offen“
  const ist = Object.fromEntries(kach.map((k) => [k.id, k]));
  // Erwartung aus den Vorführdaten: aktive Schüler (inaktiv_seit leer) und Fahrstunden heute
  const daten = bauDaten(HEUTE).tabellen;
  const aktivErw = daten.schueler.filter((x) => !x.inaktiv_seit).length;
  const ue = (n) => Math.round(n * 10) / 10, zde = (n) => n.toLocaleString("de-DE", { maximumFractionDigits: 1 });
  const heuteFahrt = daten.kalender_termine.filter((t) => t.datum === HEUTE && ["fahrstunde", "sonder", "nacht"].includes(t.art) && !["abgebrochen", "nicht erschienen", "abgesagt"].includes(t.status));
  const fahrErw = zde(ue(heuteFahrt.reduce((a, t) => a + KR.ueOf(t.art, t.von, t.bis), 0))); // in UE, wie Statistik und Auslastung
  const wt = (new Date(HEUTE + "T12:00:00").getDay() + 6) % 7, sonntag = new Date(new Date(HEUTE + "T12:00:00").getTime() + (6 - wt) * 864e5).toISOString().slice(0, 10);
  const prErw = String(daten.pruefungstermine.filter((p) => p.status !== "abgesagt" && p.datum >= HEUTE && p.datum <= sonntag).length);
  if (!ist.schueler || ist.schueler.zahl !== String(aktivErw)) fehler(`Kachel Aktive Schüler zeigt ${ist.schueler && ist.schueler.zahl}, erwartet ${aktivErw}`);
  if (!ist.fahrstunden || ist.fahrstunden.zahl !== fahrErw) fehler(`Kachel Fahrstunden heute zeigt ${ist.fahrstunden && ist.fahrstunden.zahl}, erwartet ${fahrErw}`);
  if (!ist.pruefungen || ist.pruefungen.zahl !== prErw) fehler(`Kachel Prüfungen bis Sonntag zeigt ${ist.pruefungen && ist.pruefungen.zahl}, erwartet ${prErw}`);
  if (aktivErw < 1) fehler("Vorführdaten ohne aktive Schüler");
  for (const k of kach) { if (!(k.id === "konto" ? /^([\d.]+,\d\d\s€|–)$/ : /^\d+$/).test(k.zahl)) fehler(`Kachel ${k.id}: keine Zahl „${k.zahl}“`); if (!k.wandel) fehler(`Kachel ${k.id}: keine Veränderung`); }
  for (const id of ["schueler", "fahrstunden", "pruefungen"]) if (ist[id] && !ist[id].spark) fehler(`Kachel ${id}: keine Mini-Kurve`);
  // Beschriftungen, offene Zahlungen ohne Vorwochen-Vergleich, alte Zahlenreihe unten weg, Zeile „ohne Fahrlehrer“
  const namen = await page.$$eval(".kz-kachel .kz-name", (l) => l.map((x) => x.textContent.trim()));
  if (!namen.includes("Fahrstunden heute (UE)") || !namen.includes("Prüfungen bis Sonntag") || !namen.includes("Zahlung offen / Reaktivierung") || !namen.includes("Offene Beträge")) fehler("Kachel-Namen: " + namen.join(" | "));
  const zText = await page.$eval('.kz-kachel[data-kz="zahlungen"] .kz-fuss', (el) => el.textContent.replace(/\s+/g, " ").trim());
  if (!/^neu seit 7 Tagen: \d+$/.test(zText) || /Vorwoche|%/.test(zText)) fehler("Offene Zahlungen: Vergleich oder falscher Text: " + zText);
  if (await page.$(".kacheln, .kachel")) fehler("Heute: alte Kennzahlenreihe (.kachel) noch da");
  const ohneZeile = await page.$('.aufgaben a.aufgabe.rot[href="#schueler?lehrer=ohne"]');
  const ohneErw = daten.schueler.filter((x) => !x.inaktiv_seit && !x.fahrlehrer_id).length;
  if (ohneErw && !ohneZeile) fehler("Zeile „Schüler ohne Fahrlehrer“ fehlt in Fristen und Warnungen");
  if (ohneZeile) { const n = await ohneZeile.$eval("b", (b) => +b.textContent); if (n !== ohneErw) fehler(`„ohne Fahrlehrer“ zeigt ${n}, erwartet ${ohneErw}`); }
  // Vergleich bei Komma-UE: nicht auf ganze Zahlen runden (bdWandel, Vorwert 0)
  const w1 = await page.evaluate(() => [bdWandel(1.3, 0), bdWandel(2, 0), bdWandel(0.5, 2, {})].map((h) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()));
  if (!/^\+1,3 /.test(w1[0])) fehler("bdWandel(1,3 gegen 0) zeigt: " + w1[0]);
  if (!/^\+2 /.test(w1[1])) fehler("bdWandel(2 gegen 0) zeigt: " + w1[1]);
  const ringNamen = await page.$$eval(".dn-name", (l) => l.map((x) => x.textContent.trim()));
  if (ringNamen[0] !== "Theorie offen" || !ringNamen.includes("Praxisprüfung geplant")) fehler("Ring-Namen: " + ringNamen.join(", "));
  // Kurvenachse: nur ganze Zahlen
  const skala = await page.$$eval(".bk-skala", (l) => l.map((x) => x.textContent.trim()));
  if (skala.some((t) => !/^\d+$/.test(t))) fehler("Kurvenachse nicht ganzzahlig: " + skala.join(","));
  // Kurve und Ring
  if (!(await page.$(".kz-diagramme svg.bk .bk-flaeche"))) fehler("Heute: keine Kurve Fahrstunden je Woche");
  const nKurve = await page.$$eval(".bk-treffer", (l) => l.length);
  if (nKurve !== 12) fehler(`Kurve hat ${nKurve} statt 12 Wochen`);
  const flaeche = await page.$eval(".bk-flaeche", (el) => getComputedStyle(el).fill + "|" + getComputedStyle(el).fillOpacity);
  if (!/\|0\.12$/.test(flaeche)) fehler("Kurve: Fläche nicht flach 12 % (" + flaeche + ")");
  if (await page.$("linearGradient, radialGradient")) fehler("Heute: Verlauf im Diagramm");
  const ring = await page.$eval(".dn-mitte", (el) => el.textContent.trim());
  if (ring !== String(aktivErw)) fehler(`Ring zeigt ${ring} Schüler, erwartet ${aktivErw}`);
  const teile = await page.$$eval(".dn-wert", (l) => l.map((x) => +x.textContent.replace(/\D/g, "")));
  if (teile.reduce((a, b) => a + b, 0) !== aktivErw) fehler(`Ring-Teile ${teile} ergeben nicht ${aktivErw}`);
  // Schriften
  const schrift = await page.evaluate(async () => {
    await document.fonts.ready;
    return { archivo: document.fonts.check("800 38px Archivo"), jakarta: document.fonts.check("400 16px 'Plus Jakarta Sans'"), jakarta600: document.fonts.check("600 16px 'Plus Jakarta Sans'"),
      zahl: getComputedStyle(document.querySelector(".kz-zahl")).fontFamily, body: getComputedStyle(document.body).fontFamily,
      geladen: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/['"]/g, "") + " " + f.weight) };
  });
  if (!schrift.archivo || !schrift.jakarta || !schrift.jakarta600) fehler("Schriften nicht verfügbar: " + JSON.stringify(schrift));
  if (!/Archivo/.test(schrift.zahl)) fehler("Kachel-Zahl nicht in Archivo: " + schrift.zahl);
  if (!/Plus Jakarta Sans/.test(schrift.body)) fehler("Text nicht in Plus Jakarta Sans: " + schrift.body);
  if (!schrift.geladen.some((f) => /^Archivo 800/.test(f)) || !schrift.geladen.some((f) => /^Plus Jakarta Sans 400/.test(f))) fehler("Schnitte nicht wirklich geladen: " + schrift.geladen.join(", "));
  // Hauptknopf dunkel, vollrund
  const knopf = await page.$eval("#agNeu", (el) => { const c = getComputedStyle(el); return { r: c.borderTopLeftRadius, bg: c.backgroundColor }; });
  if (parseFloat(knopf.r) < 20) fehler("Hauptknopf nicht vollrund: " + knopf.r);
  if (knopf.bg !== "rgb(36, 36, 42)") fehler("Hauptknopf nicht dunkel: " + knopf.bg);
  // Klick führt in die Liste, Zurück-Taste kommt zurück
  for (const [id, hash] of [["schueler", "#schueler"], ["pruefungen", "#pruefungen?ansicht=kommend"], ["fahrstunden", "#kalender"], ["zahlungen", "#fristen"]]) {
    await page.click(`.kz-kachel[data-kz="${id}"]`); await WARTE(page);
    if (!(await page.url()).includes(hash)) fehler(`Klick auf ${id} führt nach ${await page.url()}, erwartet ${hash}`);
    if (await page.$(".kz-kachel")) fehler(`Nach Klick auf ${id} noch auf Heute`);
    await page.goBack(); await WARTE(page);
    if (!(await page.$(".kz-kachel"))) fehler(`Zurück-Taste nach ${id} führt nicht auf Heute`);
  }
  if (ohneZeile) { await page.click('.aufgaben a[href="#schueler?lehrer=ohne"]'); await WARTE(page); const n = await page.$$eval("#ansicht table.tabelle tbody tr", (l) => l.length); if (n !== ohneErw) fehler(`Liste „ohne Fahrlehrer“ zeigt ${n} Zeilen, erwartet ${ohneErw}`); await page.goBack(); await WARTE(page); }
  await page.click(".dn-zeile >> nth=-1"); await WARTE(page);
  if (!(await page.url()).includes("#schueler?sicht=warte")) fehler("Ring „Wartet“ führt nach " + await page.url());
  await page.goBack(); await WARTE(page);
  if (konsole.length) fehler("Konsole (Heute): " + konsole.slice(0, 3).join(" | "));
  await ctx.close();
}

// 1b) Handy: Kopfknöpfe mindestens 44 px; dunkles Gerät: Texte und Zahlen im Eingang (samt Fristen und Warnungen) Kontrast ≥ 4,5:1; 1024 px: Veränderung einzeilig
// Dunkel gibt es nur noch am PC: dort dieselbe Prüfung für die Zahlen in „Fristen und Warnungen“
for (const [breite, was, ab, wahl] of [
  [412, "Dunkles Handy", 10, "#ansicht .h-zeile .h-name, #ansicht .h-zeile .h-satz, #ansicht .h-zeile .h-rechts, #ansicht .h-zeile .h-menge, .h-gruppe, .h-gruppe span, .h-zahlen, .h-filter button, .h-leiste .h-zahl"],
  [1366, "PC dunkel", 1, ".aufgaben .aufgabe b"]]) {
  const { page, ctx } = await oeffne({ nutzer: "bu-1", breite, dunkel: true, hash: "#heute" });
  await page.waitForTimeout(500);
  if (breite === 412) for (const id of ["drucken", "neuLaden", "kopfWer"]) {
    const b = await page.$eval("#" + id, (el) => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, an: r.width > 0 }; });
    if (b.an && (b.w < 43.5 || b.h < 43.5)) fehler(`412 px: Knopf #${id} nur ${Math.round(b.w)}x${Math.round(b.h)} px`);
  }
  const kontraste = await page.evaluate((wahl) => {
    const rgba = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m[3] == null ? 1 : m[3] }; };
    const misch = (f, h) => ({ r: f.r * f.a + h.r * (1 - f.a), g: f.g * f.a + h.g * (1 - f.a), b: f.b * f.a + h.b * (1 - f.a), a: 1 });
    const lum = (c) => { const k = [c.r, c.g, c.b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]; };
    document.querySelectorAll("#ansicht details").forEach((d) => { d.open = true; });
    return [...document.querySelectorAll(wahl)].filter((b) => b.textContent.trim() && b.checkVisibility()).map((b) => {
      let grund = { r: 35, g: 41, b: 51, a: 1 }; const kette = [];
      for (let e = b; e; e = e.parentElement) kette.push(getComputedStyle(e).backgroundColor);
      for (const c of kette.reverse()) { const x = rgba(c); if (x.a > 0) grund = misch(x, grund); }
      const f = rgba(getComputedStyle(b).color), a = lum(f), h = lum(grund);
      return { text: b.textContent.trim().slice(0, 30), k: (Math.max(a, h) + 0.05) / (Math.min(a, h) + 0.05) };
    });
  }, wahl);
  if (kontraste.length < ab) fehler(`${was}: nur ${kontraste.length} Texte und Zahlen in Fristen und Warnungen gefunden`);
  for (const k of kontraste) if (k.k < 4.5) fehler(`${was}: Kontrast ${k.k.toFixed(2)} < 4,5 bei „${k.text}“`);
  await ctx.close();
}
{
  const z = await oeffne({ nutzer: "bu-1", breite: 1024, hoehe: 800, hash: "#heute" });
  await z.page.waitForTimeout(500);
  const hoehen = await z.page.$$eval(".kz-kachel:not(.kto-kachel) .wandel", (l) => l.map((x) => x.getBoundingClientRect().height));
  if (!hoehen.length || hoehen.some((h) => h > 24)) fehler("1024 px: Veränderung bricht um (die Konto-Kachel hat bewusst einen längeren Satz und bricht um): " + hoehen.join(","));
  await z.ctx.close();
}

// 2) Alle Büro-Bereiche: 1366 und 412 px, hell und dunkel
const FERTIG = [];
for (const [breite, hoehe] of [[1366, 860], [412, 860]]) for (const dunkel of [false, true]) {
  const { page, ctx, konsole } = await oeffne({ nutzer: "bu-1", breite, hoehe, dunkel, hash: "#heute" });
  await page.waitForTimeout(500);
  const ids = await page.evaluate(() => BEREICHE.filter((b) => !b.wenn || b.wenn()).map((b) => b.id));
  for (const id of ids) {
    await page.evaluate((h) => { location.hash = h; }, "#" + id);
    await page.waitForTimeout(450);
    const breiter = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (breiter > 1) fehler(`${id} ${breite}px ${dunkel ? "dunkel" : "hell"}: seitlich scrollbar (+${breiter}px)`);
    if (breite >= 1024) await pruefeLayout(page, `${id} ${breite}px ${dunkel ? "dunkel" : "hell"}`); // 412 px: Büro ist für den PC gebaut, dort zählt nur: nichts wischbar, keine Fehler (Tabellenköpfe sind dort bewusst versteckt)
    else await pruefeHeute412(page, id);
    FERTIG.push(id);
    if (FOTOS && (id === "heute" || id === "schueler" || id === "zahlen" || id === "kalender")) await page.screenshot({ path: join(FOTOS, `${id}-${breite}-${dunkel ? "dunkel" : "hell"}.png`), fullPage: id === "heute" });
  }
  if (konsole.length) fehler(`Konsole (${breite}px ${dunkel ? "dunkel" : "hell"}): ` + [...new Set(konsole)].slice(0, 3).join(" | "));
  await ctx.close();
}
console.log(`${FERTIG.length} Seitenansichten geprüft`);
await browser.close(); server.close();
console.log(probleme ? `${probleme} Problem(e)` : "Alles in Ordnung");
process.exit(probleme ? 1 : 0);
