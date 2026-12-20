// CSV-Import und CSV-Export im Büro (Runde 1, Team 4), im echten Browser mit erfundenen Daten (Nachname „Muster“, Vorführmodus).
// Prüft:
//   B  Bausteine ohne Browser: Trennzeichen, Anführungszeichen, Windows-1252 / UTF-8 mit BOM / UTF-16, Zeilen mit Umbruch, Formel-Schutz
//   I1 Knopf „CSV importieren“ (Büro, Leitung, Super-Admin) in der Schülerliste; Fahrlehrer sieht ihn nicht und kommt nicht hinein
//   I2 Datei mit 5 Zeilen (Windows-1252, Semikolon, Umlaute): Spalten automatisch zugeordnet, Vorschau 3 gültig · 1 Dublette · 1 Fehler
//   I3 Zuordnung änderbar (Vorschau rechnet neu), „Dubletten trotzdem anlegen“ schaltet die Zahl um
//   I4 Import legt genau 3 an (Umlaute, Geburtsdatum, Klasse, Fahrlehrer, Kundennummer vom Server, Notiz-Marke), Dublette/Fehler nicht
//   I5 „Import rückgängig“ entfernt die 3 wieder; Schüler mit Termin bleiben; Büro ohne Löschrecht: Archiv statt Löschen
//   I6 Zu große Datei (> 2000 Zeilen) wird abgelehnt; leere/kaputte Datei gibt eine Meldung; Zurück-Taste schließt das Fenster
//   E1 Export Schülerliste: BOM, Semikolon, Kopf + Zeilen, Umlaute, deutsches Datum, Filter (Klasse) gilt
//   E2 Export Prüfungen, Zahlungen (Verkäufe), Statistik-Tabellen: Datei mit Kopf + Zeilen, Zahlen deutsch
//   X  keine JS-Fehler
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/csv-import-test.mjs [ordner-fuer-fotos]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = process.env.KOMPASS_ROOT || join(fileURLToPath(new URL(".", import.meta.url)), "..");
const { bauDaten } = require(join(ROOT, "buero-vorfuehrung.js"));
const BExport = require(join(ROOT, "buero-export.js"));
const { chromium } = require("playwright");
const FOTOS = process.argv[2] || null;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const HEUTE = new Date().toISOString().slice(0, 10);
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "buero.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const fake = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
if (FOTOS) await mkdir(FOTOS, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

let fehlerZahl = 0, okZahl = 0;
async function pruefe(id, text, fn) {
  let r; try { r = await fn(); } catch (e) { r = "Test-Ausnahme: " + String(e.message || e).split("\n")[0]; }
  if (r === undefined || r === null || r === true || (Array.isArray(r) && !r.length)) { okZahl++; console.log(`ok  ${id} ${text}`); return; }
  fehlerZahl++; console.log(`FEHLER  ${id} ${text}: ${Array.isArray(r) ? r.join(" · ") : r}`);
}
const warte = (p, ms = 250) => p.waitForTimeout(ms);
const TEST_PIN = { "Mia Muster": "5917", "Noah Muster": "2846", "Paula Muster": "7352" };

async function oeffne({ nutzer, hash = "#schueler", breite = 1366, hoehe = 900, dunkel = false, wer = "Paula Muster" }) {
  const daten = bauDaten(HEUTE);
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: dunkel ? "dark" : "light", acceptDownloads: true, locale: "de-DE", timezoneId: "Europe/Berlin" });
  const page = await ctx.newPage();
  const konsole = [];
  page.on("console", (m) => { if (m.type() === "error" && !/\/logos\/[^/]+\.png/.test((m.location() || {}).url || "")) konsole.push(m.text()); });
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript(([d, s]) => { window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: s }; }, [daten, { user: { id: nutzer, email: nutzer + "@example.org" } }]);
  await page.goto(basis + "buero.html" + hash);
  await warte(page, 400);
  if (wer) {
    const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1200 }).catch(() => null);
    if (frage) { await page.click(`#werListe button:has-text("${wer}")`); await page.keyboard.type(TEST_PIN[wer], { delay: 20 }); await warte(page, 200); }
  }
  await page.waitForSelector("#ansicht .karte, #ansicht .leer", { timeout: 8000 }).catch(() => {});
  return { page, ctx, konsole };
}
const csv = (zeilen, sep = ";") => zeilen.map((z) => z.join(sep)).join("\r\n") + "\r\n";
const datei = (name, text, kodierung = "latin1") => ({ name, mimeType: "text/csv", buffer: Buffer.from(text, kodierung) });
const anzahl = (p) => p.evaluate(() => S.schueler.length);
const dbAnzahl = (p) => p.evaluate(() => window.__FAKE.tabellen.schueler.length);
async function dateiWaehlen(p, d) {
  if (!(await p.$("dialog[open] #impDatei"))) { await p.click("#sImport"); await p.waitForSelector("dialog[open] #impDatei"); }
  await p.setInputFiles("dialog[open] #impDatei", d);
  await warte(p, 350);
}
const summe = (p) => p.$eval("dialog[open] [data-imp-summe]", (e) => e.textContent.replace(/\s+/g, " ").trim()).catch(() => "");
async function zeigeLast(p) { await p.evaluate(() => document.querySelector("dialog[open]")); }

// ------------------------------------------------------------------ B: Bausteine
await pruefe("B1", "Trennzeichen und Anführungszeichen: Semikolon, Komma, Tab, Zeilenumbruch im Feld, \"\" im Feld", () => {
  const f = [];
  const a = BExport.zerlege('Name;Ort\r\n"Muster; Anna";"Bad ""Muster"""\r\n"Zeile\neins";x\r\n\r\n');
  if (a.trenner !== ";" || a.zeilen.length !== 3) f.push("Semikolon: " + JSON.stringify(a));
  if (a.zeilen[1][0] !== "Muster; Anna" || a.zeilen[1][1] !== 'Bad "Muster"' || a.zeilen[2][0] !== "Zeile\neins") f.push("Felder falsch: " + JSON.stringify(a.zeilen));
  const b = BExport.zerlege("a,b,c\n1,2,3\n");
  if (b.trenner !== "," || b.zeilen.length !== 2) f.push("Komma: " + JSON.stringify(b));
  const c = BExport.zerlege("a\tb\n1\t2");
  if (c.trenner !== "\t" || c.zeilen[1][1] !== "2") f.push("Tab: " + JSON.stringify(c));
  const d = BExport.zerlege("sep=;\r\nName;Tel\r\nAnna;1\r\n");
  if (d.zeilen.length !== 2 || d.zeilen[0][0] !== "Name") f.push("sep=-Zeile: " + JSON.stringify(d));
  return f;
});
await pruefe("B2", "Zeichensatz: UTF-8 mit BOM, UTF-8 ohne BOM, Windows-1252 (Umlaute), UTF-16", () => {
  const f = [], t = "Äpfel; Müller; Größe; Zoë";
  const u8bom = BExport.dekodiere(Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from(t, "utf8")]));
  const u8 = BExport.dekodiere(Buffer.from(t, "utf8"));
  const w = BExport.dekodiere(Buffer.from(t, "latin1"));
  const u16 = BExport.dekodiere(Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(t, "utf16le")]));
  for (const [n, r, k] of [["BOM", u8bom, "UTF-8"], ["UTF-8", u8, "UTF-8"], ["1252", w, "Windows-1252"], ["UTF-16", u16, "UTF-16"]]) if (r.text !== t || r.kodierung !== k) f.push(`${n}: ${r.kodierung} „${r.text}“`);
  return f;
});
await pruefe("B3", "Schreiben: Semikolon, Anführungszeichen nur wo nötig, Zahlen deutsch, Formel-Schutz, Datum", () => {
  const f = [];
  const t = BExport.csvText(["Name", "Betrag"], [["Muster; Anna", BExport.zahlDE(12.5, 2)], ['Sagt "hallo"', "-3,50 €"], ["=SUMME(A1)", "@x"], ["Zeile\numbruch", BExport.datumDE("2026-12-20")]]);
  const z = t.split("\r\n");
  if (z[0] !== "Name;Betrag") f.push("Kopf: " + z[0]);
  if (z[1] !== '"Muster; Anna";12,50') f.push("Zeile 1: " + z[1]);
  if (z[2] !== '"Sagt ""hallo""";-3,50 €') f.push("Zeile 2: " + z[2]);
  if (z[3] !== "'=SUMME(A1);'@x") f.push("Formel-Schutz: " + z[3]);
  if (!t.includes('"Zeile\numbruch";20.12.2026')) f.push("Umbruch/Datum: " + JSON.stringify(z.slice(4)));
  return f;
});

// ------------------------------------------------------------------ I: Import
const LEHRER2 = "Berta Muster";
const KOPF = ["Vorname", "Nachname", "Telefon", "E-Mail", "Geburtsdatum", "Klasse", "Fahrlehrer"];
const ZEILEN5 = [
  KOPF,
  ["Änne", "Müller-Muster", "0171 1110001", "aenne.muster@example.org", "01.02.1999", "B", ""],
  ["Jörg", "Muster", "0171 1110002", "joerg.muster@example.org", "15.07.2001", "Automatik", ""],
  ["Zoë", "Muster", "0171 1110003", "zoe.muster@example.org", "03.03.2000", "BE", LEHRER2],
  ["Doppelt", "Muster", "0170 0000001", "doppelt.muster@example.org", "05.05.1995", "B", ""], // Telefon wie vorhandener Schüler s1
  ["Fehler", "Muster", "0171 1110005", "fehler.muster@example.org", "31.02.2000", "B", ""], // 31.02. gibt es nicht
];
const DATEI5 = datei("schueler-muster.csv", csv(ZEILEN5)); // Windows-1252, Semikolon

{
  const { page, ctx, konsole } = await oeffne({ nutzer: "bu-1" });
  const vorher = await anzahl(page), dbVorher = await dbAnzahl(page);
  await pruefe("I1", "[Büro] Knopf „CSV importieren“ steht neben „+ Schüler anlegen“ in der Schülerliste", async () => {
    const r = await page.evaluate(() => { const a = document.getElementById("sImport"), b = document.getElementById("sNeu"); return a && b ? { gleicheReihe: a.parentElement === b.parentElement, text: a.textContent.trim() } : null; });
    return r && r.gleicheReihe && r.text === "CSV importieren" ? null : "Knopf fehlt oder falsch: " + JSON.stringify(r);
  });
  await page.click("#sImport");
  await page.waitForSelector("dialog[open] #impDatei");
  if (FOTOS) await page.screenshot({ path: join(FOTOS, "import-1-datei.png") });
  await dateiWaehlen(page, DATEI5);
  await pruefe("I2", "5 Zeilen (Windows-1252, Semikolon, Umlaute): Spalten automatisch zugeordnet", async () => {
    const m = await page.$$eval("dialog[open] [data-imp-spalte]", (s) => s.map((x) => x.value));
    const soll = ["vorname", "nachname", "telefon", "email", "geburtsdatum", "klasse", "fahrlehrer"];
    const info = await page.$eval("dialog[open] [data-imp-schritt2] > p", (e) => e.textContent);
    return m.join() === soll.join() && /Semikolon/.test(info) && /Windows-1252/.test(info) ? null : `Zuordnung ${m.join()} · ${info}`;
  });
  await pruefe("I2b", "Vorschau: 3 werden importiert, 1 Dublette, 1 Fehler (mit Grund je Zeile), Umlaute richtig", async () => {
    const s = await summe(page), f = [];
    if (!/5 Zeilen: 3 werden importiert, 1 Dubletten \(werden übersprungen\), 1 mit Fehler/.test(s)) f.push("Summe: " + s);
    const z = await page.$$eval("dialog[open] [data-imp-tabelle] tr", (t) => t.map((r) => ({ klasse: r.className, text: r.textContent.replace(/\s+/g, " ").trim() })));
    if (z.length !== 5) f.push(z.length + " Vorschau-Zeilen");
    if (!z[0] || !/AnlegenÄnne Müller-Muster/.test(z[0].text)) f.push("Zeile 1: " + (z[0] && z[0].text));
    if (!z[2] || !/Zoë Muster/.test(z[2].text) || !/Berta Muster/.test(z[2].text)) f.push("Zeile 3: " + (z[2] && z[2].text));
    if (!z[3] || z[3].klasse !== "imp-dublette" || !/Telefonnummer/.test(z[3].text) || !/Überspringen/.test(z[3].text)) f.push("Dublette: " + (z[3] && z[3].text));
    if (!z[4] || z[4].klasse !== "imp-fehler" || !/Geburtsdatum ungültig/.test(z[4].text)) f.push("Fehlerzeile: " + (z[4] && z[4].text));
    const knopf = await page.$eval("dialog[open] footer button[value=ok]", (b) => b.textContent.trim());
    if (knopf !== "3 Schüler importieren") f.push("Knopf: " + knopf);
    return f;
  });
  if (FOTOS) await page.screenshot({ path: join(FOTOS, "import-2-vorschau.png") });
  await pruefe("I3", "Zuordnung änderbar: Spalte Fahrlehrer abwählen → Vorschau rechnet neu; „trotzdem anlegen“ → 4 gültig", async () => {
    const f = [];
    await page.selectOption('dialog[open] [data-imp-spalte="6"]', "");
    await warte(page, 150);
    const z = await page.$$eval("dialog[open] [data-imp-tabelle] tr", (t) => t.map((r) => r.textContent));
    if (/Berta Muster/.test(z[2])) f.push("Fahrlehrer steht noch in der Vorschau");
    await page.selectOption('dialog[open] [data-imp-spalte="6"]', "fahrlehrer");
    await warte(page, 150);
    if (!/Berta Muster/.test(await page.$eval('dialog[open] [data-imp-zeile="4"]', (e) => e.textContent))) f.push("Fahrlehrer kommt nicht zurück");
    await page.check('dialog[open] [name=impDub][value=an]'); await warte(page, 150);
    const s = await summe(page);
    if (!/4 werden importiert/.test(s)) f.push("mit Dubletten: " + s);
    // Feld nur einmal: Telefon auf die Spalte „E-Mail“ legen → Telefon-Spalte wird frei
    await page.selectOption('dialog[open] [data-imp-spalte="3"]', "telefon"); await warte(page, 150);
    const m = await page.$$eval("dialog[open] [data-imp-spalte]", (s2) => s2.map((x) => x.value));
    if (m[2] !== "" || m[3] !== "telefon") f.push("Feld doppelt: " + m.join());
    await page.selectOption('dialog[open] [data-imp-spalte="3"]', "email"); await page.selectOption('dialog[open] [data-imp-spalte="2"]', "telefon");
    await page.check('dialog[open] [name=impDub][value=weg]'); await warte(page, 150);
    const s2 = await summe(page);
    if (!/3 werden importiert/.test(s2)) f.push("zurück: " + s2);
    return f;
  });
  await pruefe("I4", "Import legt genau 3 an (Dublette und Fehlerzeile nicht)", async () => {
    await page.click("dialog[open] footer button[value=ok]");
    await page.waitForSelector("dialog[open] [data-imp-ergebnis]", { timeout: 6000 });
    const f = [];
    const nach = await anzahl(page), dbNach = await dbAnzahl(page);
    if (nach - vorher !== 3 || dbNach - dbVorher !== 3) f.push(`Liste +${nach - vorher}, Datenbank +${dbNach - dbVorher}`);
    const e = await page.$eval("dialog[open] [data-imp-ergebnis]", (x) => x.textContent.replace(/\s+/g, " "));
    if (!/3 Schüler angelegt, 1 Dubletten übersprungen, 1 Zeilen mit Fehler nicht importiert/.test(e)) f.push("Ergebnis: " + e);
    const neu = await page.evaluate(() => window.__FAKE.tabellen.schueler.filter((x) => /^CSV-Import /.test(x.buero_notiz || "")).map((x) => ({ n: x.name, k: x.klasse, g: (x.ausbildung || {}).geburtsdatum, f: x.fahrlehrer_id, kn: x.kundennummer, t: x.telefon, form: x.ausbildung.form, art: x.ausbildungsart, st: x.status, fs: x.fahrschule_id })));
    const byName = Object.fromEntries(neu.map((x) => [x.n, x]));
    if (neu.length !== 3) f.push(neu.length + " Schüler mit Marke");
    const a = byName["Änne Müller-Muster"], j = byName["Jörg Muster"], z = byName["Zoë Muster"];
    if (!a || a.g !== "1999-02-01" || a.k !== "B" || a.t !== "0171 1110001") f.push("Änne: " + JSON.stringify(a));
    if (!j || j.k !== "B78" || j.form !== "Automatik" || j.g !== "2001-07-15") f.push("Jörg: " + JSON.stringify(j));
    if (!z || z.k !== "BE" || z.f !== "fl-2") f.push("Zoë: " + JSON.stringify(z));
    if (neu.some((x) => !x.kn || x.art !== "ersterwerb" || x.st !== "aktiv" || x.fs !== "fs-test-1")) f.push("Pflichtfelder: " + JSON.stringify(neu));
    if (new Set(neu.map((x) => x.kn)).size !== 3) f.push("Kundennummern nicht fortlaufend verschieden");
    if (byName["Doppelt Muster"] || byName["Fehler Muster"]) f.push("Dublette oder Fehlerzeile wurde angelegt");
    return f;
  });
  if (FOTOS) await page.screenshot({ path: join(FOTOS, "import-3-fertig.png") });
  await pruefe("I5", "„Import rückgängig“ entfernt die 3 wieder (Liste und Datenbank)", async () => {
    await page.click("dialog[open] [data-imp-rueckgaengig]");
    await page.waitForSelector("dialog[open]:has-text('Import rückgängig machen?') button[value=ok]");
    await page.locator("dialog[open]").last().locator("button[value=ok]").click();
    await page.waitForSelector("[data-imp-rueckmeldung]", { timeout: 6000 });
    const m = await page.$eval("[data-imp-rueckmeldung]", (e) => e.textContent);
    const f = [];
    if (!/3 Schüler entfernt/.test(m)) f.push("Meldung: " + m);
    if ((await anzahl(page)) !== vorher || (await dbAnzahl(page)) !== dbVorher) f.push(`Liste ${await anzahl(page)} statt ${vorher}, Datenbank ${await dbAnzahl(page)} statt ${dbVorher}`);
    return f;
  });
  // Fertig schließen
  await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300);
  await pruefe("I5b", "Fenster ist nach „Fertig“ zu", async () => ((await page.$("dialog[open]")) ? "Fenster noch offen" : null));

  // Erneut importieren, dann: etwas hängt dran (Termin) → bleibt; Rest weg
  await dateiWaehlen(page, DATEI5);
  await page.click("dialog[open] footer button[value=ok]");
  await page.waitForSelector("dialog[open] [data-imp-ergebnis]", { timeout: 6000 });
  await pruefe("I5c", "Schüler mit Termin bleibt beim Rückgängig, die anderen gehen; Hinweis nennt den Grund", async () => {
    const id = await page.evaluate(() => { const x = S.schueler.find((y) => y.name === "Jörg Muster"); S.termine.push({ id: "t-imp-1", schueler_id: x.id, datum: "2026-12-21", von: "09:00", bis: "10:30", art: "fahrstunde", fahrlehrer_id: "fl-1", fahrschule_id: x.fahrschule_id }); return x.id; });
    await page.click("dialog[open] [data-imp-rueckgaengig]");
    await page.locator("dialog[open]").last().locator("button[value=ok]").click();
    await page.waitForSelector("[data-imp-rueckmeldung]", { timeout: 6000 });
    const m = await page.$eval("[data-imp-rueckmeldung]", (e) => e.textContent), f = [];
    if (!/2 Schüler entfernt/.test(m) || !/1 bleibt, weil schon Termine, Zahlungen oder Notizen daran hängen/.test(m)) f.push("Meldung: " + m);
    const da = await page.evaluate((i) => S.schueler.some((x) => x.id === i), id);
    if (!da) f.push("Schüler mit Termin wurde entfernt");
    return f;
  });
  await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300);
  // Der letzte Lauf wird auch nach „Neuladen“ gefunden (Marke in der Büro-Notiz); der Schüler mit Termin ist der Rest dieses Laufs
  await pruefe("I5d", "Fenster neu öffnen: „Letzter Import“ mit Rückgängig-Knopf (aus der Büro-Notiz, ohne neue Spalte)", async () => {
    await page.click("#sImport"); await page.waitForSelector("dialog[open] [data-imp-letzter]", { timeout: 4000 });
    const t = await page.$eval("dialog[open] .imp-letzter", (e) => e.textContent.replace(/\s+/g, " "));
    await page.locator("dialog[open]").last().locator("[data-schliessen]").first().click(); await warte(page, 300);
    return /Letzter Import: .*, 1 Schüler/.test(t) ? null : "Text: " + t;
  });
  // Büro darf nicht endgültig löschen (Regel der Datenbank): Löschen liefert 0 Zeilen → Archiv mit Vermerk
  await pruefe("I5e", "Datenbank verweigert Löschen (wie beim Büro): Schüler kommen ins Archiv, Dubletten-Prüfung ignoriert sie", async () => {
    await page.evaluate(() => { window.__origFrom = supa.from.bind(supa); supa.from = (n) => { const q = window.__origFrom(n); if (n === "schueler") q.delete = () => ({ in: () => ({ select: async () => ({ data: [], error: null }) }) }); return q; }; S.termine = S.termine.filter((t) => t.id !== "t-imp-1"); });
    const ids = await page.evaluate(() => S.schueler.filter((x) => /^CSV-Import \d/.test(x.buero_notiz || "")).map((x) => x.id));
    const f = [];
    const e = await page.evaluate(async (i) => { const r = await (async () => { const lauf = BImport.letzterLauf(); return lauf; })(); return r ? r.ids : null; }, ids);
    if (!e || e.length !== 1) f.push("letzter Lauf: " + JSON.stringify(e));
    await page.click("#sImport"); await page.waitForSelector("dialog[open] [data-imp-letzter]");
    await page.click("dialog[open] [data-imp-letzter]");
    await page.locator("dialog[open]").last().locator("button[value=ok]").click();
    await page.waitForSelector("dialog[open] .imp-letzter p:not(.leise)", { timeout: 6000 });
    const m = await page.$eval("dialog[open] .imp-letzter", (x) => x.textContent);
    if (!/1 ins Archiv gelegt/.test(m)) f.push("Meldung: " + m);
    const x = await page.evaluate((i) => { const s = S.schueler.find((y) => y.id === i[0]); return s ? { aktiv: !s.inaktiv_seit, n: s.buero_notiz } : null; }, ids);
    if (!x || x.aktiv || !/^CSV-Import rückgängig/.test(x.n)) f.push("Archiv: " + JSON.stringify(x));
    // Dubletten-Prüfung: derselbe Name+Geburtsdatum/Telefon aus dem rückgängig gemachten Lauf zählt nicht mehr
    await page.locator("dialog[open]").last().locator("[data-schliessen]").first().click(); await warte(page, 300);
    await dateiWaehlen(page, datei("nochmal.csv", csv([KOPF, ["Jörg", "Muster", "0171 1110002", "joerg.muster@example.org", "15.07.2001", "B", ""]])));
    const s = await summe(page);
    if (!/1 Zeilen: 1 werden importiert, 0 Dubletten/.test(s)) f.push("Dublette trotz Archiv-Vermerk: " + s);
    await page.evaluate(() => { supa.from = window.__origFrom; });
    return f;
  });
  await page.locator("dialog[open]").last().locator("[data-schliessen]").first().click(); await warte(page, 300);
  const verwerfen = await page.$("dialog[open]"); if (verwerfen) { await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300); }

  // Dubletten innerhalb der Datei, Namen in einer Spalte, Komma-Datei mit BOM (UTF-8), Anschrift in einer Spalte
  await pruefe("I2c", "UTF-8 mit BOM, Komma, „Name“ in einer Spalte, Anschrift in einer Spalte, Dublette innerhalb der Datei", async () => {
    const t = '\ufeffName,Handy,Geburtstag,Adresse,Klasse\n"Muster, Lena",0172 5550001,07.08.2002,"Musterweg 5, 12345 Musterstadt",b\nLena Muster,0172 5550001,07.08.2002,,B\nUte Muster,0172 5550003,2003-09-10,Hauptstr. 1,Z99\n';
    await dateiWaehlen(page, datei("utf8.csv", t, "utf8"));
    const f = [];
    const m = await page.$$eval("dialog[open] [data-imp-spalte]", (s) => s.map((x) => x.value));
    if (m.join() !== "name,telefon,geburtsdatum,anschrift,klasse") f.push("Zuordnung: " + m.join());
    const z = await page.$$eval("dialog[open] [data-imp-tabelle] tr", (tr) => tr.map((r) => r.textContent.replace(/\s+/g, " ")));
    if (!/AnlegenMuster, Lena/.test(z[0])) f.push("Zeile 1: " + z[0]);
    if (!/Dublette: Name und Geburtsdatum wie Zeile 2 der Datei/.test(z[1]) && !/Dublette/.test(z[1])) f.push("Dublette in Datei: " + z[1]);
    if (!/Klasse unbekannt: Z99/.test(z[2])) f.push("Klasse: " + z[2]);
    const info = await page.$eval("dialog[open] [data-imp-schritt2] > p", (e) => e.textContent);
    if (!/Komma/.test(info) || !/UTF-8/.test(info)) f.push("Info: " + info);
    return f;
  });
  await pruefe("I6", "Zurück-Taste schließt das Import-Fenster, die Seite bleibt (Eingaben-Frage nur bei Eingaben)", async () => {
    const f = [];
    await page.goBack(); await warte(page, 500);
    // Es stehen Eingaben (Datei gewählt) im Fenster: erst die Frage „Eingaben verwerfen?“
    const frage = await page.$("dialog[open]:has-text('Eingaben verwerfen?')");
    if (!frage) f.push("keine Rückfrage bei gewählter Datei");
    else { await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 500); }
    if (await page.$("dialog[open]")) f.push("Fenster noch offen");
    if (!/#schueler/.test(page.url())) f.push("Seite gewechselt: " + page.url());
    await page.click("#sImport"); await page.waitForSelector("dialog[open] #impDatei");
    await page.goBack(); await warte(page, 500);
    if (await page.$("dialog[open]")) f.push("leeres Fenster: Zurück schließt es nicht");
    if (!/#schueler/.test(page.url())) f.push("Seite gewechselt (leer): " + page.url());
    return f;
  });
  await pruefe("I7", "Größe begrenzt: 2001 Zeilen werden abgelehnt, 2000 gehen; leere Datei und Müll geben eine Meldung", async () => {
    const f = [];
    const viele = (n) => csv([["Name", "Telefon"]].concat(Array.from({ length: n }, (_, i) => ["Test Muster" + i, "0151 " + String(1000000 + i)])));
    await page.click("#sImport"); await page.waitForSelector("dialog[open] #impDatei");
    await page.setInputFiles("dialog[open] #impDatei", datei("zuviel.csv", viele(2001), "utf8")); await warte(page, 400);
    const m = await page.$eval("dialog[open] [data-imp-meldung]", (e) => e.textContent);
    if (!/2001 Zeilen/.test(m) || !/höchstens 2000/.test(m)) f.push("Meldung zu groß: " + m);
    if (await page.$("dialog[open] [data-imp-schritt2]:not([hidden])")) f.push("Vorschau trotz Überschreitung");
    await page.setInputFiles("dialog[open] #impDatei", datei("leer.csv", "Name;Telefon\r\n", "utf8")); await warte(page, 300);
    if (!/keine Schüler/.test(await page.$eval("dialog[open] [data-imp-meldung]", (e) => e.textContent))) f.push("leere Datei ohne Meldung");
    await page.setInputFiles("dialog[open] #impDatei", datei("grenze.csv", viele(2000), "utf8")); await warte(page, 1500);
    const s = await summe(page);
    if (!/2000 Zeilen: 2000 werden importiert/.test(s)) f.push("2000 Zeilen: " + s);
    await page.locator("dialog[open]").last().locator("[data-schliessen]").first().click(); await warte(page, 300);
    if (await page.$("dialog[open]")) { await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300); }
    return f;
  });
  await pruefe("X1", "[Büro] keine JS-Fehler", () => konsole);
  await ctx.close();
}

// ------------------------------------------------------------------ I1: Rollen
for (const [id, name, wer] of [["ad-1", "Leitung", null], ["sa-1", "Super-Admin", null]]) {
  const { page, ctx } = await oeffne({ nutzer: id, wer });
  await pruefe("I1", `[${name}] sieht „CSV importieren“ und „Als CSV“`, async () => ((await page.$("#sImport")) && (await page.$("#sCsv")) ? null : "Knopf fehlt"));
  await ctx.close();
}
{
  const { page, ctx } = await oeffne({ nutzer: "fl-x", wer: null });
  await warte(page, 1200);
  await pruefe("I1", "[Fahrlehrer] kommt nicht in die Büro-Seite (Weiterleitung zur App), sieht keinen Import", async () => {
    const f = [];
    if (/buero\.html/.test(page.url()) && (await page.$("#sImport"))) f.push("Import-Knopf sichtbar");
    if (/buero\.html/.test(page.url()) && (await page.$("#ansicht .schueler-karte"))) f.push("Schülerliste sichtbar");
    return f;
  });
  await ctx.close();
}
{
  // Knopf und Funktion hängen an der Rolle, nicht nur an der Weiterleitung: Rolle in der Seite auf Fahrlehrer stellen
  const { page, ctx } = await oeffne({ nutzer: "bu-1" });
  await pruefe("I1", "[Rolle Fahrlehrer erzwungen] kein Knopf, importDialog öffnet nichts", async () => {
    const f = [];
    await page.evaluate(() => { S.profil.rolle = "fahrlehrer"; zeichne(); });
    await warte(page, 200);
    if (await page.$("#sImport")) f.push("Knopf sichtbar");
    await page.evaluate(() => BImport.importDialog());
    await warte(page, 200);
    if (await page.$("dialog[open]")) f.push("Fenster geöffnet");
    return f;
  });
  await ctx.close();
}

// ------------------------------------------------------------------ E: Export
async function laden(page, klick) {
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 6000 }), klick()]);
  const stream = await dl.createReadStream(); const teile = [];
  for await (const c of stream) teile.push(c);
  return { name: dl.suggestedFilename(), bytes: Buffer.concat(teile) };
}
const zerlegt = (b) => { const t = b.toString("utf8"); return { bom: t.charCodeAt(0) === 0xFEFF, zeilen: t.replace(/^\uFEFF/, "").split("\r\n").filter(Boolean).map((z) => z.split(";")) }; };
{
  const { page, ctx, konsole } = await oeffne({ nutzer: "bu-1" });
  await pruefe("E1", "Schülerliste: BOM, Semikolon, Kopf + Zeilen, Umlaute, deutsches Datum; Datei = gezeigte Liste", async () => {
    const f = [];
    const erwartet = await page.evaluate(() => slCsvListe.liste.length);
    const d = await laden(page, () => page.click("#sCsv"));
    const z = zerlegt(d.bytes);
    if (!z.bom) f.push("kein BOM");
    if (!/^schueler-aktiv-\d{4}-\d{2}-\d{2}\.csv$/.test(d.name)) f.push("Dateiname " + d.name);
    if (z.zeilen[0].join(";") !== "Kundennummer;Name;Telefon;E-Mail;Geburtsdatum;Straße;PLZ;Ort;Klasse;Fahrlehrer;Ausbildungsart;Bewerbernummer;Vertrag am;Stand") f.push("Kopf: " + z.zeilen[0].join(";"));
    if (z.zeilen.length - 1 !== erwartet) f.push(`${z.zeilen.length - 1} Zeilen statt ${erwartet}`);
    if (z.zeilen.some((r) => r.length !== z.zeilen[0].length)) f.push("Spaltenzahl schwankt");
    if (!z.zeilen.some((r) => /^\d{2}\.\d{2}\.\d{4}$/.test(r[12]))) f.push("kein deutsches Datum in Vertrag am");
    if (!d.bytes.toString("utf8").includes("Straße")) f.push("Umlaut ß im Kopf");
    return f;
  });
  await pruefe("E1b", "Schülerliste mit Filter „Klasse B78“: nur diese Zeilen, Umlaute aus der Datei bleiben", async () => {
    await page.selectOption("#sKlasse", "B78"); await warte(page, 300);
    const erwartet = await page.evaluate(() => slCsvListe.liste.length);
    const z = zerlegt((await laden(page, () => page.click("#sCsv"))).bytes), f = [];
    if (z.zeilen.length - 1 !== erwartet || erwartet < 1) f.push(`${z.zeilen.length - 1} Zeilen, erwartet ${erwartet}`);
    if (z.zeilen.slice(1).some((r) => r[8] !== "B78")) f.push("andere Klasse dabei");
    return f;
  });
  await pruefe("E1c", "Import → Export: der Import-Schüler mit Umlauten steht korrekt in der Datei", async () => {
    await page.evaluate(() => { history.replaceState(null, "", "#schueler?sicht=alle"); zeichne(); });
    await dateiWaehlen(page, DATEI5);
    await page.click("dialog[open] footer button[value=ok]"); await page.waitForSelector("dialog[open] [data-imp-ergebnis]", { timeout: 6000 });
    await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300);
    const t = (await laden(page, () => page.click("#sCsv"))).bytes.toString("utf8");
    const zeile = t.split("\r\n").find((r) => r.includes("Müller-Muster")) || "";
    const f = [];
    if (!/Änne Müller-Muster;0171 1110001;aenne\.muster@example\.org;01\.02\.1999;/.test(zeile)) f.push("Zeile: " + zeile);
    return f;
  });
  await page.evaluate(() => { history.replaceState(null, "", "#schueler"); zeichne(); });

  const pruefDatei = async (hash) => {
    await page.evaluate((h) => { location.hash = h; }, hash); await warte(page, 700);
    const knoepfe = await page.$$("[data-csv-knopf]");
    if (!knoepfe.length) return null;
    return await laden(page, () => knoepfe[0].click());
  };
  await pruefe("E2", "Prüfungen (Standardansicht): Datei mit Kopf + Zeilen, Datum und Zeit, ohne Knopf-Texte", async () => {
    const d = await pruefDatei("#pruefungen");
    if (!d) return "kein Knopf „Als CSV“ auf der Seite Prüfungen";
    const z = zerlegt(d.bytes), f = [];
    if (!z.bom || !/^pruefung/.test(d.name)) f.push(d.name);
    if (!/^(Tag|Datum, Zeit|Zeit)$/.test(z.zeilen[0][0]) || z.zeilen[0].indexOf("Schüler") < 0 || z.zeilen.length < 2) f.push("Kopf: " + z.zeilen[0].join(";"));
    if (z.zeilen.some((r) => /Bearbeiten|\+ Schüler|Ergebnis eintragen/.test(r.join(";")))) f.push("Knopf-Text in der Datei");
    if (z.zeilen.some((r) => r.length !== z.zeilen[0].length && r.length > 1)) f.push("Spaltenzahl schwankt");
    return f;
  });
  await pruefe("E2b", "Prüfungen (Liste „Kommende“/„Vergangene“): erste Spalte Tag mit Wochentag und Datum, dann Zeit, Art, Schüler", async () => {
    let d = null;
    for (const h of ["#pruefungen?ansicht=kommend", "#pruefungen?ansicht=vergangen", "#pruefungen?ansicht=alle"]) { d = await pruefDatei(h); if (d) break; }
    if (!d) return "in keiner Liste eine Prüfungstabelle (Beispieldaten)";
    const z = zerlegt(d.bytes), f = [];
    if (z.zeilen[0].slice(0, 4).join(";") !== "Tag;Zeit;Art;Schüler") f.push("Kopf: " + z.zeilen[0].join(";"));
    if (z.zeilen.length < 2 || !/^\S+, \d{2}\.\d{2}\.\d{4}$/.test(z.zeilen[1][0])) f.push("Tag-Spalte: " + (z.zeilen[1] || [])[0]);
    return f;
  });
  await pruefe("E3", "Zahlungen (Verkäufe): Datei mit Kopf + Zeilen, Beträge deutsch", async () => {
    await page.evaluate(() => { location.hash = "#zahlungen?reiter=verkaeufe"; }); await warte(page, 600);
    const f = [];
    const k = await page.$$("[data-csv-knopf]");
    if (!k.length) { await page.evaluate(() => { const m = document.getElementById("vMonat"); if (m && m.options.length) { m.selectedIndex = 0; m.dispatchEvent(new Event("change")); } }); await warte(page, 300); }
    const knoepfe = await page.$$("[data-csv-knopf]");
    if (!knoepfe.length) return "keine Verkäufe in den Beispieldaten: kein Knopf";
    const d = await laden(page, () => knoepfe[0].click());
    const z = zerlegt(d.bytes);
    if (!z.bom || !/^(verkaeufe|offene-provisionen)-/.test(d.name)) f.push(d.name);
    if (z.zeilen[0][0] !== "Schüler" && z.zeilen[0][0] !== "Fahrlehrer") f.push("Kopf: " + z.zeilen[0].join(";"));
    if (z.zeilen.slice(1).some((r) => /(?<![\d.])\d+\.\d{1,2}(?![\d.])/.test(r.join(";")))) f.push("englische Zahl in der Datei");
    return f;
  });
  await pruefe("E4", "Statistik-Tabellen („Als Tabelle“ und Listen): Datei mit Kopf + Zeilen", async () => {
    await page.evaluate(() => { location.hash = "#zahlen"; }); await warte(page, 800);
    await page.evaluate(() => document.querySelectorAll("details.als-tabelle").forEach((d) => { d.open = true; }));
    const knoepfe = await page.$$("[data-csv-knopf]");
    if (knoepfe.length < 2) return knoepfe.length + " Knöpfe „Als CSV“ in der Statistik";
    const d = await laden(page, () => knoepfe[0].click());
    const z = zerlegt(d.bytes), f = [];
    if (!/^statistik-/.test(d.name)) f.push(d.name);
    if (z.zeilen[0][0] !== "Monat" || z.zeilen.length < 3) f.push("Kopf/Zeilen: " + z.zeilen.slice(0, 2).join(" | "));
    // Liste „Unterrichtseinheiten“ (UE deutsch mit Komma)
    await page.evaluate(() => { location.hash = "#zahlen?liste=ue"; }); await warte(page, 800);
    const k2 = await page.$("[data-csv-knopf]");
    if (!k2) f.push("kein Knopf in der UE-Liste");
    else {
      const e = await laden(page, () => k2.click()); const z2 = zerlegt(e.bytes);
      if (z2.zeilen[0].join(";") !== "Datum;Fahrlehrer;Schüler;Art;UE" || z2.zeilen.length < 2) f.push("UE-Kopf: " + z2.zeilen[0].join(";"));
      if (!z2.zeilen.slice(1).every((r) => /^\d+(,\d)?$/.test(r[4]))) f.push("UE nicht deutsch: " + z2.zeilen.slice(1, 4).map((r) => r[4]).join(","));
    }
    return f;
  });
  if (FOTOS) { await page.evaluate(() => { location.hash = "#schueler"; }); await warte(page, 500); await page.screenshot({ path: join(FOTOS, "liste-412-pc.png") }); }
  await pruefe("X2", "[Export] keine JS-Fehler", () => konsole);
  await ctx.close();
}
// Handy 412 und dunkel: Knöpfe passen in die Zeile, nichts wischt seitlich
for (const [n, breite, dunkel] of [["412 hell", 412, false], ["1366 dunkel", 1366, true]]) {
  const { page, ctx } = await oeffne({ nutzer: "bu-1", breite, hoehe: 860, dunkel });
  await pruefe("L1", `Layout ${n}: Knöpfe in der Schülerliste sichtbar, kein seitliches Wischen`, async () => {
    const r = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, b: innerWidth, k: ["sImport", "sCsv", "sNeu"].map((i) => { const e = document.getElementById(i); const q = e && e.getBoundingClientRect(); return q ? Math.round(q.right) : -1; }) }));
    return r.w <= r.b + 1 && r.k.every((x) => x > 0 && x <= r.b + 1) ? null : JSON.stringify(r);
  });
  if (FOTOS) {
    await page.screenshot({ path: join(FOTOS, `liste-${breite}${dunkel ? "-dunkel" : ""}.png`) });
    await page.click("#sImport"); await page.waitForSelector("dialog[open] #impDatei");
    await page.setInputFiles("dialog[open] #impDatei", DATEI5); await warte(page, 400);
    await page.screenshot({ path: join(FOTOS, `import-vorschau-${breite}${dunkel ? "-dunkel" : ""}.png`) });
  }
  await ctx.close();
}
await browser.close(); server.close();
console.log(`\n${okZahl} ok, ${fehlerZahl} Fehler`);
process.exit(fehlerZahl ? 1 : 0);
