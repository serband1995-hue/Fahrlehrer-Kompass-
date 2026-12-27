// CSV-Import und CSV-Export im Büro (Runde 1, Team 4), im echten Browser mit erfundenen Daten (Nachname „Muster“, Vorführmodus).
// Prüft:
//   B  Bausteine ohne Browser: Trennzeichen, Anführungszeichen, Windows-1252 / UTF-8 mit BOM / UTF-16, Zeilen mit Umbruch, Formel-Schutz
//   I1 Knopf „CSV importieren“ (Büro, Leitung, Super-Admin) in der Schülerliste; Fahrlehrer sieht ihn nicht und kommt nicht hinein
//   I2 Datei mit 5 Zeilen (Windows-1252, Semikolon, Umlaute): Spalten automatisch zugeordnet, Vorschau 3 gültig · 1 Dublette · 1 Fehler
//   I3 Zuordnung änderbar (Vorschau rechnet neu), „Dubletten trotzdem anlegen“ schaltet die Zahl um
//   I4 Import legt genau 3 an (Umlaute, Geburtsdatum, Klasse, Fahrlehrer, Kundennummer vom Server, Notiz-Marke), Dublette/Fehler nicht
//   I5 „Import rückgängig“ legt die 3 ins Archiv (nie Löschen); Schüler mit Termin/Fahrlehrer bleiben; fremder oder alter Lauf gesperrt; Abfragen in 100er-Blöcken
//   I8 2000 Zeilen: alle IDs verschieden, Rückgängig in Blöcken; R1 Rundlauf Export → Import (+49-Telefon); Q1 offenes Anführungszeichen
//   I6 Zu große Datei (> 2000 Zeilen) wird abgelehnt; leere/kaputte Datei gibt eine Meldung; Zurück-Taste schließt das Fenster
//   E1 Export Schülerliste: BOM, Semikolon, Kopf + Zeilen, Umlaute, deutsches Datum, Filter (Klasse) gilt
//   E2 Export Prüfungen, Zahlungen (Verkäufe), Statistik-Tabellen: Datei mit Kopf + Zeilen, Zahlen deutsch
//   F  „Fehlendes ergänzen“: nur leere Felder, Abweichungen bleiben, mehrdeutig/fremder Name nie, Geburtsdatum in schueler_vertragsdaten,
//      gleichzeitige Änderung, Rückgängig leert nur eigene Werte und archiviert niemanden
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
  const q = BExport.zerlege('a;b\r\n"x;y\r\nz;1\r\n');
  if (q.offen !== 2) f.push("offenes Anführungszeichen nicht erkannt: " + q.offen);
  if (BExport.zerlege('a;b\r\n"x";y\r\n').offen) f.push("geschlossen fälschlich als offen");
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
  const tel = BExport.csvText(["T"], [["+49 171 5550001"], ["+1 (555) 12-3"], ["+49abc"]]).split("\r\n");
  if (tel[1] !== "+49 171 5550001" || tel[2] !== "+1 (555) 12-3") f.push("Telefon bekommt ': " + tel.slice(1, 3).join(" | "));
  if (tel[3] !== "'+49abc") f.push("Formel-Schutz bei +49abc fehlt: " + tel[3]);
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
    await page.selectOption('dialog[open] [data-imp-spalte="6"]', ""); await warte(page, 150); // Fahrlehrer für diesen Lauf nicht übernehmen (mit Fahrlehrer wäre „rückgängig“ gesperrt)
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
    const neu = await page.evaluate(() => window.__FAKE.tabellen.schueler.filter((x) => /^CSV-Import /.test(x.buero_notiz || "")).map((x) => ({ n: x.name, k: x.klasse, g: (x.ausbildung || {}).geburtsdatum, f: x.fahrlehrer_id, kn: x.kundennummer, notiz: x.buero_notiz, v: x.vertrag_am, t: x.telefon, form: x.ausbildung.form, art: x.ausbildungsart, st: x.status, fs: x.fahrschule_id })));
    const byName = Object.fromEntries(neu.map((x) => [x.n, x]));
    if (neu.length !== 3) f.push(neu.length + " Schüler mit Marke");
    if (neu.some((x) => !/^CSV-Import #[a-z0-9]{5} \d{2}\.\d{2}\.\d{4} \d{2}:\d{2} ~[a-z0-9]{6,7}$/.test(x.notiz))) f.push("Marke ohne Lauf-Kennung: " + neu.map((x) => x.notiz).join(" | "));
    if (new Set(neu.map((x) => x.notiz.replace(/ ~.*$/, ""))).size !== 1) f.push("Läufe nicht gleich gekennzeichnet");
    const a = byName["Änne Müller-Muster"], j = byName["Jörg Muster"], z = byName["Zoë Muster"];
    if (!a || a.g !== "1999-02-01" || a.k !== "B" || a.t !== "0171 1110001") f.push("Änne: " + JSON.stringify(a));
    if (!j || j.k !== "B78" || j.form !== "Automatik" || j.g !== "2001-07-15") f.push("Jörg: " + JSON.stringify(j));
    if (!z || z.k !== "BE" || z.f) f.push("Zoë: " + JSON.stringify(z));
    if (neu.some((x) => !x.kn || x.art !== "ersterwerb" || x.st !== "aktiv" || x.fs !== "fs-test-1")) f.push("Pflichtfelder: " + JSON.stringify(neu));
    if (neu.some((x) => x.v !== null)) f.push("vertrag_am gesetzt, obwohl die Datei keine Spalte hat: " + neu.map((x) => x.v).join());
    if (new Set(neu.map((x) => x.kn)).size !== 3) f.push("Kundennummern nicht fortlaufend verschieden");
    if (byName["Doppelt Muster"] || byName["Fehler Muster"]) f.push("Dublette oder Fehlerzeile wurde angelegt");
    return f;
  });
  if (FOTOS) await page.screenshot({ path: join(FOTOS, "import-3-fertig.png") });
  await pruefe("I5", "„Import rückgängig“: Bestätigung mit Anzahl und Namen, dann alle 3 im Archiv, nichts gelöscht", async () => {
    await page.click("dialog[open] [data-imp-rueckgaengig]");
    await page.waitForSelector("dialog[open]:has-text('Import rückgängig machen?') button[value=ok]");
    const frage = await page.locator("dialog[open]").last().locator(".dialog-inhalt").textContent(), f = [];
    if (!/3 Schüler kommen ins Archiv: .*Änne Müller-Muster/.test(frage)) f.push("Bestätigung: " + frage);
    await page.locator("dialog[open]").last().locator("button[value=ok]").click();
    await page.waitForSelector("[data-imp-rueckmeldung]", { timeout: 6000 });
    const m = await page.$eval("[data-imp-rueckmeldung]", (e) => e.textContent);
    if (!/3 Schüler ins Archiv gelegt/.test(m)) f.push("Meldung: " + m);
    if ((await anzahl(page)) !== vorher + 3 || (await dbAnzahl(page)) !== dbVorher + 3) f.push("Zeilen sind verschwunden (nie löschen!)");
    const st = await page.evaluate(() => { const l = window.__FAKE.tabellen.schueler.filter((x) => /^CSV-Import rückgängig #[a-z0-9]{5} /.test(x.buero_notiz || "")); return { n: l.length, alleArchiv: l.every((x) => !!x.inaktiv_seit), geloescht: window.__FAKE.log.some((x) => x.tabelle === "schueler" && x.art === "delete") }; });
    if (st.n !== 3 || !st.alleArchiv) f.push("Archiv: " + JSON.stringify(st));
    if (st.geloescht) f.push("es wurde gelöscht");
    return f;
  });
  await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300);
  await pruefe("I5b", "Fenster ist nach „Fertig“ zu", async () => ((await page.$("dialog[open]")) ? "Fenster noch offen" : null));

  // Erneut importieren (mit Fahrlehrer für Zoë): Termin an Jörg, Fahrlehrer an Zoë → beide bleiben aktiv, nur Änne ins Archiv
  await dateiWaehlen(page, DATEI5);
  await page.click("dialog[open] footer button[value=ok]");
  await page.waitForSelector("dialog[open] [data-imp-ergebnis]", { timeout: 6000 });
  await pruefe("I5c", "Schüler mit Termin und Schüler mit nachträglich geändertem Fahrlehrer bleiben aktiv (mit Grund), die anderen kommen ins Archiv", async () => {
    // Zoë hat Berta aus der Datei (gehört zum Import); dann ändert jemand den Fahrlehrer → bleibt aktiv
    await page.evaluate(() => { const z = window.__FAKE.tabellen.schueler.find((y) => y.name === "Zoë Muster" && !y.inaktiv_seit); z.fahrlehrer_id = "fl-3"; });
    await page.evaluate(() => { const x = S.schueler.find((y) => y.name === "Jörg Muster" && !y.inaktiv_seit); S.termine.push({ id: "t-imp-1", schueler_id: x.id, datum: "2026-12-21", von: "09:00", bis: "10:30", art: "fahrstunde", fahrlehrer_id: "fl-1", fahrschule_id: x.fahrschule_id }); });
    await page.click("dialog[open] [data-imp-rueckgaengig]");
    await page.waitForSelector("dialog[open]:has-text('Import rückgängig machen?') button[value=ok]");
    const frage = await page.locator("dialog[open]").last().locator(".dialog-inhalt").textContent(), f = [];
    if (!/1 Schüler kommt ins Archiv: Änne Müller-Muster/.test(frage) || !/2 bleiben aktiv/.test(frage)) f.push("Bestätigung: " + frage);
    await page.locator("dialog[open]").last().locator("button[value=ok]").click();
    await page.waitForSelector("[data-imp-rueckmeldung]", { timeout: 6000 });
    const m = await page.$eval("[data-imp-rueckmeldung]", (e) => e.textContent);
    if (!/1 Schüler ins Archiv gelegt/.test(m) || !/2 bleiben aktiv/.test(m) || !/Jörg Muster: Termine, Zahlungen/.test(m) || !/Zoë Muster: seit dem Import geändert/.test(m)) f.push("Meldung: " + m);
    const aktiv = await page.evaluate(() => S.schueler.filter((x) => /^CSV-Import #/.test(x.buero_notiz || "") && !x.inaktiv_seit).map((x) => x.name).sort().join());
    if (aktiv !== "Jörg Muster,Zoë Muster") f.push("aktiv geblieben: " + aktiv);
    return f;
  });
  await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300);
  await pruefe("I5d", "Fenster neu öffnen: „Letzter Import“ mit Rückgängig-Knopf (Kennung aus der Büro-Notiz, ohne neue Spalte)", async () => {
    await page.click("#sImport"); await page.waitForSelector("dialog[open] [data-imp-letzter]", { timeout: 4000 });
    const t = await page.$eval("dialog[open] .imp-letzter", (e) => e.textContent.replace(/\s+/g, " "));
    await page.locator("dialog[open]").last().locator("[data-schliessen]").first().click(); await warte(page, 300);
    return /Letzter Import: .*, 2 Schüler/.test(t) ? null : "Text: " + t;
  });
  await pruefe("I5e", "Fremder oder alter Lauf (> 24 Stunden) lässt sich nicht rückgängig machen; Text sagt warum", async () => {
    const f = [];
    const offen = async () => { await page.click("#sImport"); await page.waitForSelector("dialog[open] .imp-letzter"); const t = { btn: !!(await page.$("dialog[open] [data-imp-letzter]")), text: await page.$eval("dialog[open] .imp-letzter", (e) => e.textContent.replace(/\s+/g, " ")) }; await page.locator("dialog[open]").last().locator("[data-schliessen]").first().click(); await warte(page, 300); return t; };
    const setze = (feld, wert) => page.evaluate(([k, v]) => { S.schueler.filter((x) => /^CSV-Import #/.test(x.buero_notiz || "")).forEach((x) => { x["_" + k] = x[k]; x[k] = v; }); }, [feld, wert]);
    const zurueck = (feld) => page.evaluate((k) => { S.schueler.filter((x) => "_" + k in x).forEach((x) => { x[k] = x["_" + k]; delete x["_" + k]; }); }, feld);
    await setze("erstellt_von", "bu-andere");
    let t = await offen(); if (t.btn || !/stammt von jemand anderem/.test(t.text)) f.push("fremd: " + JSON.stringify(t));
    await zurueck("erstellt_von");
    await setze("erstellt_am", new Date(Date.now() - 25 * 3600 * 1000).toISOString());
    t = await offen(); if (t.btn || !/älter als 24 Stunden/.test(t.text)) f.push("alt: " + JSON.stringify(t));
    await zurueck("erstellt_am");
    t = await offen(); if (!t.btn) f.push("eigener, frischer Lauf ist nicht erlaubt");
    return f;
  });
  await pruefe("I5f", "Rückgängig gemachte Schüler zählen nicht mehr als Dubletten (Archiv-Vermerk)", async () => {
    await dateiWaehlen(page, datei("nochmal.csv", csv([KOPF, ["Änne", "Müller-Muster", "0171 1110001", "aenne.muster@example.org", "01.02.1999", "B", ""]])));
    const s = await summe(page);
    await page.locator("dialog[open]").last().locator("[data-schliessen]").first().click(); await warte(page, 300);
    const frage = await page.$("dialog[open]"); if (frage) { await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300); }
    return /1 Zeilen: 1 werden importiert, 0 Dubletten/.test(s) ? null : "Dublette trotz Archiv-Vermerk: " + s;
  });

  // Dubletten innerhalb der Datei, Namen in einer Spalte, Komma-Datei mit BOM (UTF-8), Anschrift in einer Spalte
  await pruefe("I5g", "Lauf mit Fahrlehrer-Spalte (Fahrlehrer aus der Datei) lässt sich vollständig zurücknehmen", async () => {
    await dateiWaehlen(page, datei("mitlehrer.csv", csv([["Name", "Telefon", "Fahrlehrer"], ["Lehrer Eins Muster", "0154 4000001", "Berta Muster"], ["Lehrer Zwei Muster", "0154 4000002", "Anton Muster"]])));
    await page.click("dialog[open] footer button[value=ok]");
    await page.waitForSelector("dialog[open] [data-imp-ergebnis]", { timeout: 6000 });
    const f = [];
    const fl = await page.evaluate(() => S.schueler.filter((x) => /^Lehrer (Eins|Zwei) Muster$/.test(x.name)).map((x) => x.fahrlehrer_id).sort().join());
    if (fl !== "fl-1,fl-2") f.push("Fahrlehrer nicht gespeichert: " + fl);
    await page.click("dialog[open] [data-imp-rueckgaengig]");
    await page.waitForSelector("dialog[open]:has-text('Import rückgängig machen?') button[value=ok]");
    await page.locator("dialog[open]").last().locator("button[value=ok]").click();
    await page.waitForSelector("[data-imp-rueckmeldung]", { timeout: 6000 });
    const m = await page.$eval("[data-imp-rueckmeldung]", (e) => e.textContent);
    if (!/2 Schüler ins Archiv gelegt/.test(m) || /bleib/.test(m)) f.push("Meldung: " + m);
    await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300);
    return f;
  });
  await pruefe("I5i", "Hat ein importierter Schüler schon einen Ausbildungsvertrag, bleibt er beim Zurücknehmen aktiv", async () => {
    await page.evaluate(() => { S.vertragsdaten = S.vertragsdaten || []; });
    await dateiWaehlen(page, datei("mitvertrag.csv", csv([["Name", "Telefon"], ["Papier Eins Muster", "0156 6000001"], ["Papier Zwei Muster", "0156 6000002"]])));
    await page.click("dialog[open] footer button[value=ok]");
    await page.waitForSelector("dialog[open] [data-imp-ergebnis]", { timeout: 6000 });
    await page.evaluate(() => { const T = window.__FAKE.tabellen, z = T.schueler.find((y) => y.name === "Papier Eins Muster"); (T.ausbildungsvertraege = T.ausbildungsvertraege || []).push({ id: "av-imp", schueler_id: z.id, fahrschule_id: z.fahrschule_id }); });
    await page.click("dialog[open] [data-imp-rueckgaengig]");
    await page.waitForSelector("dialog[open]:has-text('Import rückgängig machen?') button[value=ok]");
    await page.locator("dialog[open]").last().locator("button[value=ok]").click();
    await page.waitForSelector("[data-imp-rueckmeldung]", { timeout: 6000 });
    const a = await page.evaluate(() => window.__FAKE.tabellen.schueler.filter((x) => /^Papier (Eins|Zwei) Muster$/.test(x.name)).map((x) => x.name + ":" + (x.inaktiv_seit ? "Archiv" : "aktiv")).sort().join());
    await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300);
    return a === "Papier Eins Muster:aktiv,Papier Zwei Muster:Archiv" ? null : "Stand: " + a;
  });
  await pruefe("V1", "Spalten „Vertrag am“ und „Ausbildungsart“: Vorschau zeigt sie, gespeichert wird genau das (leer = leer, nicht heute); ungültiges Datum und Art sind Fehler", async () => {
    const f = [];
    await dateiWaehlen(page, datei("vertrag.csv", csv([["Name", "Vertrag am", "Ausbildungsart"], ["Vertrag Eins Muster", "05.04.2020", "Umschreibung"], ["Vertrag Zwei Muster", "", ""], ["Vertrag Drei Muster", "32.01.2020", ""], ["Vertrag Vier Muster", "", "Quatsch"]]), "utf8"));
    const m = await page.$$eval("dialog[open] [data-imp-spalte]", (x) => x.map((y) => y.value));
    if (m.join() !== "name,vertrag_am,ausbildungsart") f.push("Zuordnung: " + m.join());
    const z = await page.$$eval("dialog[open] [data-imp-tabelle] tr", (t) => t.map((r) => r.textContent.replace(/\s+/g, " ")));
    if (!/05\.04\.2020/.test(z[0]) || !/Umschreibung/.test(z[0])) f.push("Vorschau Zeile 1: " + z[0]);
    if (!/Vertrag am ungültig/.test(z[2])) f.push("Datum-Fehler: " + z[2]);
    if (!/Ausbildungsart unbekannt: Quatsch/.test(z[3])) f.push("Art-Fehler: " + z[3]);
    await page.click("dialog[open] footer button[value=ok]"); await page.waitForSelector("dialog[open] [data-imp-ergebnis]", { timeout: 6000 });
    const r = await page.evaluate(() => window.__FAKE.tabellen.schueler.filter((x) => /^Vertrag (Eins|Zwei) Muster$/.test(x.name)).map((x) => [x.name, x.vertrag_am, x.ausbildungsart, (x.ausbildung || {}).umschreiber]));
    const e = r.find((x) => x[0] === "Vertrag Eins Muster"), zw = r.find((x) => x[0] === "Vertrag Zwei Muster");
    if (!e || e[1] !== "2020-04-05" || e[2] !== "umschreibung" || e[3] !== true) f.push("Zeile 1 gespeichert: " + JSON.stringify(e));
    if (!zw || zw[1] !== null || zw[2] !== "ersterwerb") f.push("Zeile 2 gespeichert: " + JSON.stringify(zw));
    await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300);
    return f;
  });
  await pruefe("I5h", "Fahrlehrerwechsel, während die Bestätigung offen ist: dieser Schüler bleibt aktiv, der andere kommt ins Archiv", async () => {
    const f = [];
    await dateiWaehlen(page, datei("wechsel.csv", csv([["Name", "Telefon"], ["Wechsel Eins Muster", "0155 5000001"], ["Wechsel Zwei Muster", "0155 5000002"]]), "utf8"));
    await page.click("dialog[open] footer button[value=ok]"); await page.waitForSelector("dialog[open] [data-imp-ergebnis]", { timeout: 6000 });
    await page.click("dialog[open] [data-imp-rueckgaengig]");
    await page.waitForSelector("dialog[open]:has-text('Import rückgängig machen?') button[value=ok]");
    await page.evaluate(() => { const z = window.__FAKE.tabellen.schueler.find((y) => y.name === "Wechsel Eins Muster"); z.fahrlehrer_id = "fl-3"; });
    await page.locator("dialog[open]").last().locator("button[value=ok]").click();
    await page.waitForSelector("[data-imp-rueckmeldung]", { timeout: 6000 });
    const m = await page.$eval("[data-imp-rueckmeldung]", (e) => e.textContent);
    if (!/1 Schüler ins Archiv gelegt/.test(m) || !/Wechsel Eins Muster: seit dem Import geändert/.test(m)) f.push("Meldung: " + m);
    const a = await page.evaluate(() => window.__FAKE.tabellen.schueler.filter((x) => /^Wechsel (Eins|Zwei) Muster$/.test(x.name)).map((x) => x.name + ":" + (x.inaktiv_seit ? "Archiv" : "aktiv")).sort().join());
    if (a !== "Wechsel Eins Muster:aktiv,Wechsel Zwei Muster:Archiv") f.push("Stand: " + a);
    await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300);
    return f;
  });
  await pruefe("I5i", "Alter Lauf ohne Prüfsumme (Stand nicht feststellbar): Schüler bleibt vorsichtshalber aktiv, mit Hinweis", async () => {
    const f = [];
    await dateiWaehlen(page, datei("alt.csv", csv([["Name", "Telefon"], ["Ohne Summe Muster", "0155 6000001"]]), "utf8"));
    await page.click("dialog[open] footer button[value=ok]"); await page.waitForSelector("dialog[open] [data-imp-ergebnis]", { timeout: 6000 });
    await page.evaluate(() => { for (const x of [...S.schueler, ...window.__FAKE.tabellen.schueler]) if (x.name === "Ohne Summe Muster") x.buero_notiz = x.buero_notiz.replace(/ ~.*$/, ""); });
    await page.click("dialog[open] [data-imp-rueckgaengig]");
    await page.waitForSelector("[data-imp-rueckmeldung]", { timeout: 6000 });
    const m = await page.$eval("[data-imp-rueckmeldung]", (e) => e.textContent);
    if (!/Ohne Summe Muster: Stand nicht feststellbar/.test(m) || /ins Archiv gelegt/.test(m)) f.push("Meldung: " + m);
    await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300);
    return f;
  });
  await pruefe("Z1", "Spalten-Erkennung streng: „Vertragsnummer“ und „Ausbildungsbeginn“ werden nicht zugeordnet, „Anmeldung“ und „Art“ nur als genauer Treffer", async () => {
    const f = [];
    const m = (k) => page.evaluate((x) => BImport.zuordnen(x), k);
    const a = await m(["Name", "Vertragsnummer", "Ausbildungsbeginn", "Anmeldungsgrund", "Artikel"]);
    if (a.slice(1).some((x) => x)) f.push("falsch zugeordnet: " + a.join());
    const b = await m(["Name", "Anmeldung", "Art"]);
    if (b.join() !== "name,vertrag_am,ausbildungsart") f.push("genauer Treffer: " + b.join());
    const c = await m(["Vorname", "Nachname", "Vertrag am", "Ausbildungsart"]);
    if (c.join() !== "vorname,nachname,vertrag_am,ausbildungsart") f.push("Vertrag am / Ausbildungsart: " + c.join());
    return f;
  });
  await pruefe("I5j", "Von der App geänderter Schüler (aktualisiert_am > erstellt_am + 1 Minute) bleibt aktiv; Satz zur Kennung im Ergebnis", async () => {
    const f = [];
    await dateiWaehlen(page, datei("app.csv", csv([["Name", "Telefon"], ["App Eins Muster", "0155 7000001"], ["App Zwei Muster", "0155 7000002"]]), "utf8"));
    await page.click("dialog[open] footer button[value=ok]"); await page.waitForSelector("dialog[open] [data-imp-ergebnis]", { timeout: 6000 });
    if (!/Kennung in der Büro-Notiz bitte stehen lassen/.test(await page.$eval("dialog[open] [data-imp-schritt3]", (e) => e.textContent))) f.push("Satz zur Kennung fehlt");
    await page.evaluate(() => { const z = window.__FAKE.tabellen.schueler.find((y) => y.name === "App Eins Muster"); z.aktualisiert_am = new Date(Date.parse(z.erstellt_am) + 5 * 60000).toISOString(); const w = window.__FAKE.tabellen.schueler.find((y) => y.name === "App Zwei Muster"); w.aktualisiert_am = z.erstellt_am; });
    await page.click("dialog[open] [data-imp-rueckgaengig]");
    await page.waitForSelector("dialog[open]:has-text('Import rückgängig machen?') button[value=ok]");
    await page.locator("dialog[open]").last().locator("button[value=ok]").click();
    await page.waitForSelector("[data-imp-rueckmeldung]", { timeout: 6000 });
    const m = await page.$eval("[data-imp-rueckmeldung]", (e) => e.textContent);
    if (!/1 Schüler ins Archiv gelegt/.test(m) || !/App Eins Muster: seit dem Import geändert/.test(m)) f.push("Meldung: " + m);
    await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300);
    return f;
  });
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
  await pruefe("Q1", "Anführungszeichen nicht geschlossen: Meldung mit Zeilennummer, keine Vorschau", async () => {
    await page.click("#sImport"); await page.waitForSelector("dialog[open] #impDatei");
    await page.setInputFiles("dialog[open] #impDatei", datei("offen.csv", 'Name;Telefon\r\nGut Muster;0151 1000001\r\n"Offen Muster;0151 1000002\r\nNoch Muster;0151 1000003\r\n', "utf8")); await warte(page, 400);
    const m = await page.$eval("dialog[open] [data-imp-meldung]", (e) => e.textContent), f = [];
    if (!/Anführungszeichen nicht geschlossen ab Zeile 3/.test(m)) f.push("Meldung: " + m);
    if (await page.$("dialog[open] [data-imp-schritt2]:not([hidden])")) f.push("Vorschau trotz offenem Anführungszeichen");
    await page.locator("dialog[open]").last().locator("[data-schliessen]").first().click(); await warte(page, 300);
    const fr = await page.$("dialog[open]"); if (fr) { await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300); }
    return f;
  });
  await pruefe("R1", "Rundlauf: Telefon +49 171 … im Export ohne ', Export-Datei wieder einlesbar (Apostroph-Formelschutz fällt beim Import weg)", async () => {
    const f = [];
    await page.evaluate(() => { history.replaceState(null, "", "#schueler?sicht=alle"); zeichne(); });
    await dateiWaehlen(page, datei("plus.csv", csv([["Name", "Telefon", "Geburtsdatum", "Vertrag am", "Ausbildungsart"], ["Plus Muster", "+49 171 5550001", "02.03.1990", "05.04.2020", "Umschreibung"]]), "utf8"));
    await page.click("dialog[open] footer button[value=ok]"); await page.waitForSelector("dialog[open] [data-imp-ergebnis]", { timeout: 6000 });
    await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300);
    const d = await laden(page, () => page.click("#sCsv"));
    const t = d.bytes.toString("utf8");
    const zeile = t.split("\r\n").find((r) => r.includes("Plus Muster")) || "";
    if (!/;Plus Muster;\+49 171 5550001;/.test(zeile)) f.push("Export-Zeile: " + zeile);
    if (/'\+49/.test(t)) f.push("Apostroph vor +49 in der Datei");
    // dieselbe Datei wieder einlesen: keine Fehlerzeile, Telefon unverändert
    await page.click("#sImport"); await page.waitForSelector("dialog[open] #impDatei");
    await page.setInputFiles("dialog[open] #impDatei", { name: "export.csv", mimeType: "text/csv", buffer: d.bytes }); await warte(page, 1200);
    const info = await page.evaluate(() => ({ fehler: document.querySelectorAll("dialog[open] [data-imp-tabelle] tr.imp-fehler").length, zeilen: document.querySelectorAll("dialog[open] [data-imp-tabelle] tr").length, plus: [...document.querySelectorAll("dialog[open] [data-imp-tabelle] tr")].some((r) => /\+49 171 5550001/.test(r.textContent) && /05\.04\.2020/.test(r.textContent) && /Umschreibung/.test(r.textContent)) }));
    if (info.fehler || info.zeilen < 5 || !info.plus) f.push("Wiedereinlesen: " + JSON.stringify(info));
    // Formelschutz-Apostroph am Anfang (alte Dateien) wird beim Einlesen entfernt: Name, Telefon, E-Mail
    const r = await page.evaluate(() => BImport.zeileBauen(["'=Muster", "'+49 171 1", "'@x.example.org"], ["name", "telefon", "email"], 2));
    if (r.name !== "=Muster" || r.telefon !== "+49 171 1") f.push("Apostroph nicht entfernt: " + JSON.stringify([r.name, r.telefon, r.email]));
    await page.locator("dialog[open]").last().locator("[data-schliessen]").first().click(); await warte(page, 300);
    const fr = await page.$("dialog[open]"); if (fr) { await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300); }
    return f;
  });
  await pruefe("I9", "Während „Wird angelegt …“: ✕, Abbrechen, Esc und Zurück-Taste sind gesperrt, Ergebnisseite kommt, danach wieder schließbar", async () => {
    const f = [];
    const viele = csv([["Name", "Telefon"]].concat(Array.from({ length: 300 }, (_, i) => ["Sperr Muster" + i, "0153 " + String(3000000 + i)])));
    await dateiWaehlen(page, datei("sperre.csv", viele, "utf8")); await warte(page, 600);
    await page.evaluate(() => { window.__FAKE.verzoegerung = 250; });
    await page.click("dialog[open] footer button[value=ok]");
    await warte(page, 300);
    if (!/Wird angelegt/.test(await summe(page))) f.push("nicht im Zustand „Wird angelegt“: " + await summe(page));
    const dis = await page.$$eval("dialog[open] [data-schliessen]", (b) => b.map((x) => x.disabled));
    if (!dis.length || dis.some((x) => !x)) f.push("✕/Abbrechen nicht gesperrt: " + dis.join());
    await page.keyboard.press("Escape"); await warte(page, 200);
    await page.goBack().catch(() => {}); await warte(page, 400);
    if (!(await page.$("dialog[open]"))) f.push("Fenster ließ sich schließen");
    await page.waitForSelector("dialog[open] [data-imp-ergebnis]", { timeout: 30000 }).catch(() => f.push("keine Ergebnisseite"));
    await page.evaluate(() => { window.__FAKE.verzoegerung = 0; });
    const n = await page.evaluate(() => window.__FAKE.tabellen.schueler.filter((x) => /^Sperr Muster/.test(x.name)).length);
    if (n !== 300) f.push(n + " von 300 angelegt");
    const dis2 = await page.$$eval("dialog[open] [data-schliessen]", (b) => b.map((x) => x.disabled && x.offsetParent !== null));
    if (dis2.some(Boolean)) f.push("nach dem Import noch gesperrt");
    await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300);
    if (await page.$("dialog[open]")) f.push("Fenster nach „Fertig“ noch offen");
    return f;
  });
  await pruefe("I8", "2000 Zeilen: alle Schüler-IDs verschieden, alle angelegt; Rückgängig fragt in 100er-Blöcken und archiviert alle", async () => {
    const f = [];
    const viele = csv([["Name", "Telefon"]].concat(Array.from({ length: 2000 }, (_, i) => ["Viel Muster" + i, "0152 " + String(2000000 + i)])));
    const vor = await anzahl(page), dbVor = await dbAnzahl(page);
    await dateiWaehlen(page, datei("viele.csv", viele, "utf8")); await warte(page, 1200);
    await page.click("dialog[open] footer button[value=ok]");
    await page.waitForSelector("dialog[open] [data-imp-ergebnis]", { timeout: 60000 });
    const nach = await anzahl(page), dbNach = await dbAnzahl(page);
    if (nach - vor !== 2000 || dbNach - dbVor !== 2000) f.push(`Liste +${nach - vor}, Datenbank +${dbNach - dbVor}`);
    const ids = await page.evaluate(() => { const l = window.__FAKE.tabellen.schueler.map((x) => x.id); return [l.length, new Set(l).size]; });
    if (ids[0] !== ids[1]) f.push(`doppelte IDs: ${ids[0] - ids[1]}`);
    await page.evaluate(() => { window.__maxIn = 0; const o = supa.from.bind(supa); supa.from = (n) => { const q = o(n); const oi = q.in.bind(q); q.in = (k, l) => { window.__maxIn = Math.max(window.__maxIn, l.length); return oi(k, l); }; return q; }; });
    await page.click("dialog[open] [data-imp-rueckgaengig]");
    await page.waitForSelector("dialog[open]:has-text('Import rückgängig machen?') button[value=ok]", { timeout: 60000 });
    await page.locator("dialog[open]").last().locator("button[value=ok]").click();
    await page.waitForSelector("[data-imp-rueckmeldung]", { timeout: 60000 });
    const m = await page.$eval("[data-imp-rueckmeldung]", (e) => e.textContent);
    if (!/2000 Schüler ins Archiv gelegt/.test(m)) f.push("Meldung: " + m);
    const mx = await page.evaluate(() => window.__maxIn);
    if (mx < 1 || mx > 100) f.push("größte .in()-Liste: " + mx);
    await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300);
    return f;
  });
  await pruefe("X1", "[Büro] keine JS-Fehler", () => konsole);
  await ctx.close();
}

// ------------------------------------------------------------------ F: Fehlendes ergänzen
{
  const { page, ctx, konsole } = await oeffne({ nutzer: "bu-1", breite: 360, hoehe: 780 });
  const F_KOPF = ["Name", "Telefon", "E-Mail", "Geburtsdatum", "Straße", "PLZ", "Ort", "Vertrag am", "Klasse", "Bewerbernummer"];
  const z = (name, o = {}) => [name, o.tel || "", o.mail || "", o.geb || "", o.str || "", o.plz || "", o.ort || "", o.v || "", o.kl || "", o.bn || ""];
  // erfundene Bestandsschüler
  await page.evaluate(() => {
    const neu = (id, name, o) => {
      const z = Object.assign({ id, fahrschule_id: S.fsId, fahrlehrer_id: "fl-1", name, status: "aktiv", klasse: "B", ausbildungsart: "ersterwerb", telefon: null, email: null, strasse: null, plz: null, ort: null, vertrag_am: null, bewerbernummer: null, buero_notiz: "Alte Notiz", paket_id: null, inaktiv_seit: null, erstellt_am: "2024-01-10T10:00:00Z", erstellt_von: "bu-1", ausbildung: { form: "Schaltung" } }, o || {});
      window.__FAKE.tabellen.schueler.push(JSON.parse(JSON.stringify(z))); S.schueler.push(z);
    };
    neu("e-leer", "Leer Muster", { email: "" });
    neu("e-halb", "Halb Muster", { telefon: "0160 2000001", vertrag_am: "2026-08-14", ort: "Altstadt", ausbildung: { form: "Schaltung", geburtsdatum: "2003-03-03" } });
    neu("e-zwei1", "Doppel Muster"); neu("e-zwei2", "Doppel Muster");
    neu("e-eltern", "Kind Muster", { telefon: "0160 2000009" });
    neu("e-archiv", "Archiv Muster", { inaktiv_seit: "2025-01-01", telefon: "0160 2000011" });
    neu("e-fremd", "Fremd Muster", { telefon: "0160 2000012", email: "fremd.muster@example.org", bewerbernummer: "BW-77" }); neu("e-altname", "Altname Muster", { inaktiv_seit: "2024-01-01" });
    neu("e-geb", "Gebda Muster", { ausbildung: { form: "Schaltung", geburtsdatum: "2000-01-01" } });
    neu("e-vd", "Zeile Muster"); neu("e-gleich", "Gleichzeitig Muster"); neu("e-viel", "Zweimal Muster", { telefon: "0160 2000010" });
    S.vertragsdaten = [{ schueler_id: "e-vd", fahrschule_id: S.fsId, geburtsdatum: null, geburtsort: "Musterstadt" }];
    window.__FAKE.tabellen.schueler_vertragsdaten = JSON.parse(JSON.stringify(S.vertragsdaten));
    zeichne();
  });
  const F_DATEI = datei("ergaenzen.csv", csv([F_KOPF,
    z("Leer Muster", { tel: "0160 3000001", mail: "leer.muster@example.org", geb: "02.03.2004", str: "Musterweg 1", plz: "12345", ort: "Musterstadt", v: "01.02.2024", kl: "BE", bn: "BW-1" }),
    z("Halb Muster", { tel: "0160 9999999", geb: "03.03.2003", str: "Neuweg 2", plz: "12345", ort: "Neustadt", v: "01.07.2026", mail: "halb.muster@example.org" }),
    z("Doppel Muster", { v: "01.07.2026" }),
    z("Mutter Muster", { tel: "0160 2000009", v: "01.07.2026" }),
    z("Archiv Muster", { tel: "0160 2000011", v: "01.07.2026" }),
    z("Fremd Muster", { tel: "0160 5000001", mail: "andere.person@example.org", bn: "BW-78", v: "01.07.2026" }), z("Altname Muster", { tel: "0160 5000002", v: "01.07.2026" }),
    z("Gebda Muster", { geb: "05.05.2005", v: "01.07.2026" }),
    z("Zeile Muster", { geb: "06.06.2004" }),
    z("Gleichzeitig Muster", { v: "01.07.2026", mail: "gleich.muster@example.org" }),
    z("Zweimal Muster", { tel: "0160 2000010", v: "01.07.2026" }), z("Zweimal Muster", { tel: "0160 2000010", v: "02.07.2026" }),
    z("Ganz Neu Muster", { tel: "0160 4000001" }),
  ]), "utf8");
  const stand = () => page.evaluate(() => ({ s: Object.fromEntries(window.__FAKE.tabellen.schueler.filter((x) => /^e-/.test(x.id)).map((x) => [x.id, x])), vd: window.__FAKE.tabellen.schueler_vertragsdaten, n: window.__FAKE.tabellen.schueler.length }));
  const vorher = await stand();
  await dateiWaehlen(page, F_DATEI);
  await pruefe("F1", "Vorauswahl „Überspringen“, gleicher Name ohne weiteren Treffer gibt einen Hinweis", async () => {
    const f = [];
    const r = await page.$$eval("dialog[open] [name=impDub]", (x) => x.map((y) => y.value + (y.checked ? "*" : "")));
    if (r.join() !== "weg*,erg,an") f.push("Auswahl: " + r.join());
    if (!/Gleicher Name wie Leer Muster/.test(await page.$eval('dialog[open] [data-imp-zeile="2"]', (e) => e.textContent))) f.push("Hinweis fehlt");
    if (!/mit gleichem Namen/.test(await summe(page))) f.push("Summe ohne Hinweis");
    return f;
  });
  await page.check("dialog[open] [name=impDub][value=erg]"); await warte(page, 200);
  await pruefe("F2", "Vorschau: was dazukommt, was bleibt, wer selbst zu prüfen ist, Satz zum Vertragsdatum; passt auf 360 px", async () => {
    const f = [], s = await summe(page);
    if (!/13 Zeilen: 5 werden ergänzt, 1 neu angelegt, 0 ohne fehlende Angaben, 7 bitte selbst prüfen, 0 mit Fehler/.test(s)) f.push("Summe: " + s);
    const t = await page.$eval("dialog[open] [data-imp-ergliste]", (e) => e.textContent.replace(/\s+/g, " "));
    for (const re of [/Vertrag am: in der Akte 14\.08\.2026, in der Datei 01\.07\.2026, bleibt/, /Telefon: in der Akte 0160 2000001, in der Datei 0160 9999999, bleibt/, /Anschrift: in der Akte Altstadt, in der Datei Neuweg 2, 12345 Neustadt, bleibt/,
      /Gleicher Name wie Gebda Muster, aber anderes Geburtsdatum/, /Archiv Muster \(im Archiv\)/, /Mehrere Schüler heißen Doppel Muster/, /Telefonnummer passt zu Kind Muster, aber der Name nicht/, /Mehrere Zeilen der Datei passen zu Zweimal Muster/,
      /Nur der Name passt zu Fremd Muster\. Anders: Telefonnummer, E-Mail, Bewerbernummer\./, /Altname Muster steht im Archiv, und nur der Name passt\./]) if (!re.test(t)) f.push("fehlt: " + re);
    const rk = await page.$eval("dialog[open] [data-imp-reakt]", (e) => e.textContent);
    if (!/Bei 3 Schülern kommt ein Vertragsdatum dazu\. .*12 Monate/.test(rk) || !/Bei 1 davon ist die Reaktivierung dann sofort fällig/.test(rk)) f.push("Reaktivierung: " + rk);
    const w = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, k: document.querySelector("dialog[open] .imp-erg").scrollWidth - document.querySelector("dialog[open] .imp-erg").clientWidth }));
    if (w.w > 361 || w.k > 1) f.push("zu breit: " + JSON.stringify(w));
    return f;
  });
  if (FOTOS) await page.screenshot({ path: join(FOTOS, "ergaenzen-360.png") });
  // jemand trägt zwischen Vorschau und Speichern das Vertragsdatum ein
  await page.evaluate(() => { window.__FAKE.tabellen.schueler.find((y) => y.id === "e-gleich").vertrag_am = "2025-05-05"; window.__FAKE.log.length = 0; });
  await page.click("dialog[open] footer button[value=ok]");
  await page.waitForSelector("dialog[open] [data-imp-ergebnis]", { timeout: 6000 });
  const nach = await stand();
  await pruefe("F3", "Nur leere Felder gefüllt; Klasse, Notiz, Fahrlehrer unberührt; Geburtsdatum in schueler_vertragsdaten, nicht in ausbildung", async () => {
    const f = [], a = nach.s["e-leer"], vd = nach.vd.find((d) => d.schueler_id === "e-leer");
    if (a.telefon !== "0160 3000001" || a.email !== "leer.muster@example.org" || a.strasse !== "Musterweg 1" || a.plz !== "12345" || a.ort !== "Musterstadt" || a.vertrag_am !== "2024-02-01" || a.bewerbernummer !== "BW-1") f.push("Leer: " + JSON.stringify(a));
    if (a.klasse !== "B" || a.buero_notiz !== "Alte Notiz" || a.fahrlehrer_id !== "fl-1") f.push("unberührt verletzt: " + JSON.stringify(a));
    if (a.ausbildung.geburtsdatum || !vd || vd.geburtsdatum !== "2004-03-02" || vd.fahrschule_id !== a.fahrschule_id) f.push("Geburtsdatum: " + JSON.stringify([a.ausbildung, vd]));
    const v = nach.vd.find((d) => d.schueler_id === "e-vd");
    if (!v || v.geburtsdatum !== "2004-06-06" || v.geburtsort !== "Musterstadt" || nach.vd.filter((d) => d.schueler_id === "e-vd").length !== 1) f.push("vorhandene Zeile: " + JSON.stringify(v));
    const mem = await page.evaluate(() => [S.schueler.find((x) => x.id === "e-leer").vertrag_am, (S.vertragsdaten.find((d) => d.schueler_id === "e-leer") || {}).geburtsdatum]);
    if (mem.join() !== "2024-02-01,2004-03-02") f.push("Speicher: " + mem.join());
    const up = await page.evaluate(() => window.__FAKE.log.filter((l) => l.tabelle === "schueler" && l.art === "update" && l.anzahl).length);
    if (up !== 4) f.push("Updates an schueler: " + up);
    return f;
  });
  await pruefe("F4", "Abweichendes bleibt; mehrdeutig, fremder Name mit gleicher Nummer und doppelte Zeilen ändern nichts; Gleichzeitiges wird gemeldet", async () => {
    const f = [], h = nach.s["e-halb"];
    if (h.telefon !== "0160 2000001" || h.vertrag_am !== "2026-08-14" || h.ort !== "Altstadt" || h.strasse !== null || h.plz !== null || h.email !== "halb.muster@example.org") f.push("Halb: " + JSON.stringify(h));
    for (const id of ["e-zwei1", "e-zwei2", "e-eltern", "e-geb", "e-viel", "e-fremd", "e-altname"]) if (JSON.stringify(nach.s[id]) !== JSON.stringify(vorher.s[id])) f.push(id + " geändert");
    const g = nach.s["e-gleich"];
    if (g.vertrag_am !== "2025-05-05" || g.email !== "gleich.muster@example.org") f.push("Gleichzeitig: " + JSON.stringify(g));
    if (nach.s["e-archiv"].vertrag_am !== "2026-07-01" || nach.s["e-archiv"].inaktiv_seit !== "2025-01-01") f.push("Archiv: " + JSON.stringify(nach.s["e-archiv"]));
    if (nach.n !== vorher.n + 1) f.push("neu angelegt: " + (nach.n - vorher.n));
    const e = await page.$eval("dialog[open] [data-imp-schritt3]", (x) => x.textContent.replace(/\s+/g, " "));
    for (const re of [/1 Schüler angelegt, 5 Schüler ergänzt, 0 ohne fehlende Angaben, 7 bitte selbst prüfen, 3 abweichende Angaben nicht überschrieben, 1 inzwischen geändert\./, /Gleichzeitig Muster: inzwischen geändert \(Vertrag am\)/, /solange dieses Fenster offen ist/]) if (!re.test(e)) f.push("Ergebnis fehlt " + re + " in " + e);
    return f;
  });
  await pruefe("F4b", "Ergebnisseite: Esc und Zurück-Taste fragen erst, weil „Ergänzungen rückgängig“ sonst weg wäre", async () => {
    const f = [];
    for (const [was, tun] of [["Esc", () => page.keyboard.press("Escape")], ["Zurück", () => page.evaluate(() => history.back())]]) {
      await tun();
      try { await page.waitForSelector("dialog[open]:has-text('nicht mehr auf einmal zurücknehmen')", { timeout: 4000 }); } catch (e) { f.push(was + ": keine Rückfrage"); continue; }
      await page.locator("dialog[open]").last().locator("button", { hasText: "Offen lassen" }).click(); await warte(page, 500);
      if (!(await page.$("dialog[open] [data-imp-ergzurueck]"))) f.push(was + ": Ergebnisseite ist weg");
    }
    return f;
  });
  await pruefe("F5", "„Ergänzungen rückgängig“ leert nur eigene Werte, archiviert niemanden, Büro-Notiz bleibt", async () => {
    const f = [];
    await page.evaluate(() => { window.__FAKE.tabellen.schueler.find((y) => y.id === "e-leer").telefon = "0160 7777777"; }); // inzwischen geändert
    await page.click("dialog[open] [data-imp-ergzurueck]");
    await page.waitForSelector("dialog[open]:has-text('Ergänzungen zurücknehmen?') button[value=ok]");
    await page.locator("dialog[open]").last().locator("button[value=ok]").click();
    await page.waitForSelector("[data-imp-ergmeldung]", { timeout: 6000 });
    const r = await stand(), a = r.s["e-leer"], m = await page.$eval("[data-imp-ergmeldung]", (e) => e.textContent);
    if (a.telefon !== "0160 7777777" || a.email !== "" || a.strasse !== null || a.plz !== null || a.ort !== null || a.vertrag_am !== null || a.bewerbernummer !== null) f.push("Leer: " + JSON.stringify(a));
    if (r.vd.find((d) => d.schueler_id === "e-leer").geburtsdatum !== null || r.vd.find((d) => d.schueler_id === "e-vd").geburtsdatum !== null || r.vd.find((d) => d.schueler_id === "e-vd").geburtsort !== "Musterstadt") f.push("Vertragsdaten: " + JSON.stringify(r.vd));
    if (r.s["e-gleich"].vertrag_am !== "2025-05-05" || r.s["e-gleich"].email !== null || r.s["e-halb"].vertrag_am !== "2026-08-14" || r.s["e-halb"].email !== null) f.push("fremde Werte: " + JSON.stringify([r.s["e-gleich"], r.s["e-halb"]]));
    for (const [id, x] of Object.entries(r.s)) if (x.inaktiv_seit !== vorher.s[id].inaktiv_seit || x.buero_notiz !== "Alte Notiz") f.push(id + " Archiv/Notiz geändert");
    if (!/inzwischen geändert/.test(m)) f.push("Meldung: " + m);
    return f;
  });
  await pruefe("F6", "Ohne Tabelle (S.vertragsdaten = null): Geburtsdatum bleibt weg, Vorschau sagt es", async () => {
    const f = [];
    await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 300);
    await page.evaluate(() => { S.vertragsdaten = null; });
    await dateiWaehlen(page, datei("ohne.csv", csv([["Name", "Geburtsdatum"], ["Leer Muster", "02.03.2004"]]), "utf8"));
    await page.check("dialog[open] [name=impDub][value=erg]"); await warte(page, 200);
    const t = await page.$eval("dialog[open] [data-imp-ergliste]", (e) => e.textContent);
    if (!/Geburtsdatum kann gerade nicht ergänzt werden/.test(t)) f.push("Text: " + t);
    if (!(await page.$eval("dialog[open] footer button[value=ok]", (b) => b.disabled))) f.push("Knopf nicht gesperrt, obwohl nichts zu tun ist");
    return f;
  });
  await pruefe("X3", "[Ergänzen] keine JS-Fehler", () => konsole);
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
// Handy 412 und dunkel: Knöpfe passen in die Zeile, nichts wischt seitlich. Am Handy stehen Import und CSV unter der Liste, „Schüler anlegen“ ist das Plus in der Leiste
for (const [n, breite, dunkel] of [["412 hell", 412, false], ["1366 dunkel", 1366, true]]) {
  const { page, ctx } = await oeffne({ nutzer: "bu-1", breite, hoehe: 860, dunkel });
  await pruefe("L1", `Layout ${n}: Knöpfe in der Schülerliste sichtbar, kein seitliches Wischen`, async () => {
    const handy = breite <= 900, drei = ["#sImport", "#sCsv", handy ? ".h-leiste [data-hneu]" : "#sNeu"];
    const r = await page.evaluate((drei) => ({ w: document.documentElement.scrollWidth, b: innerWidth, k: drei.map((i) => { const e = document.querySelector(i); const q = e && e.getBoundingClientRect(); return q ? Math.round(q.right) : -1; }) }), drei);
    if (!(r.w <= r.b + 1 && r.k.every((x) => x > 0 && x <= r.b + 1))) return JSON.stringify(r);
    if (!handy) return null;
    const f = []; await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await warte(page, 200);
    for (const [i, h] of await page.evaluate((drei) => drei.map((i) => { const e = document.querySelector(i), q = e.getBoundingClientRect(), o = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return [i, o && e.contains(o) ? Math.round(q.height) : 0]; }), drei)) if (h < 44) f.push(`${i} ${h ? "nur " + h + " px hoch" : "am Ende der Liste verdeckt"}`);
    await page.click("#sImport"); await page.waitForSelector("dialog[open] #impDatei", { timeout: 4000 }).catch(() => f.push("Import öffnet nicht")); await page.keyboard.press("Escape"); await page.waitForSelector("dialog[open]", { state: "detached", timeout: 4000 }); await warte(page, 700);
    await page.click(drei[2]); await page.waitForSelector("dialog[open] h2", { timeout: 4000 }); const t = await page.textContent("dialog[open] h2"); if (t !== "Schüler anlegen") f.push("Plus öffnet: " + t);
    await page.keyboard.press("Escape"); await page.waitForSelector("dialog[open]", { state: "detached", timeout: 4000 }); return f;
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
