// R2 T4: Dokumente am Schüler (Reiter „Dokumente“ in der Büro-Akte), im echten Browser mit Attrappe (kein Netz, keine echten Dateien).
// Prüft: Reiter und Kennzahlen, Grenzen im Browser (Größe, Typ, leer), Hochladen, Ansehen/Herunterladen über signierte Adresse (60 s),
// Umbenennen/Art ändern, Papierkorb mit Rückgängig, Wiederherstellen, endgültig löschen (nur Leitung/Super-Admin, mit Rückfrage, Datei UND Zeile),
// Büro sieht keinen „Endgültig löschen“-Knopf, Fahrlehrer-Rolle sieht nichts, Zurück-Taste, Handy ohne Seitwärtswischen, keine JS-Fehler.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/dokumente-test.mjs [ordner-fuer-fotos]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { bauDaten } = require("../buero-vorfuehrung.js");
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const FOTOS = process.argv[2] || null;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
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
let probleme = 0, ok = 0;
const fehler = (t) => { probleme++; console.log("FEHLER:", t); };
const pruef = (bed, t) => { if (bed) ok++; else fehler(t); };
const warte = (page, ms) => page.waitForTimeout(ms);

async function oeffne({ user = "bu-1", breite = 1366, hoehe = 860, dunkel = false, hash = "#schueler", spaet = 0 } = {}) {
  const tag = new Date().toISOString().slice(0, 10);
  const daten = bauDaten(tag);
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: dunkel ? "dark" : "light", acceptDownloads: true });
  const page = await ctx.newPage();
  const konsole = [];
  page.on("console", (m) => { if (m.type() === "error") konsole.push(m.text()); });
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  // gleiche Beispiele wie in der Vorführung (buero-vorfuehrung.js), hier selbst eingetragen: bauDaten() liefert sie nicht
  const FS = daten.tabellen.fahrschulen[0].id, vor = (t) => new Date(Date.now() - t * 86400000).toISOString();
  daten.tabellen.schueler_dokumente = [
    { id: "vd-1", fahrschule_id: FS, schueler_id: "s1", art: "sehtest", dateiname: "Sehtest-Beispiel.pdf", mime: "application/pdf", groesse: 182400, pfad: FS + "/s1/vd-1.pdf", erstellt_am: vor(9), erstellt_von: "bu-1", geloescht_am: null },
    { id: "vd-2", fahrschule_id: FS, schueler_id: "s1", art: "erste_hilfe", dateiname: "Erste-Hilfe-Beispiel.jpg", mime: "image/jpeg", groesse: 845000, pfad: FS + "/s1/vd-2.jpg", erstellt_am: vor(8), erstellt_von: "bu-1", geloescht_am: null },
    { id: "vd-3", fahrschule_id: FS, schueler_id: "s1", art: "vertrag", dateiname: "Vertrag-Beispiel.pdf", mime: "application/pdf", groesse: 412000, pfad: FS + "/s1/vd-3.pdf", erstellt_am: vor(30), erstellt_von: null, geloescht_am: null },
    { id: "vd-4", fahrschule_id: FS, schueler_id: "s1", art: "sonstiges", dateiname: "Doppelt-Beispiel.pdf", mime: "application/pdf", groesse: 182400, pfad: FS + "/s1/vd-4.pdf", erstellt_am: vor(9), erstellt_von: "bu-1", geloescht_am: vor(3) },
  ];
  await page.addInitScript(([d, u]) => { window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: { user: { id: u, email: u + "@example.org" } } }; }, [daten, user]);
  if (spaet) await page.route("**/buero-nachweis.js*", async (r) => { await new Promise((ok) => setTimeout(ok, spaet)); r.continue(); });
  await page.goto(basis + "buero.html" + hash);
  await warte(page, 500);
  const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1500 }).catch(() => null);
  if (frage) { await page.click('#werListe button:has-text("Paula Muster")'); await page.keyboard.type("7352", { delay: 20 }); await warte(page, 300); }
  return { page, ctx, konsole };
}
const zurDok = async (page, sid = "s1") => { await page.evaluate((s) => { location.hash = "#akte?id=" + s + "&reiter=dokumente"; }, sid); await page.waitForSelector("#dokInhalt .dok-karte", { timeout: 4000 }).catch(() => null); await warte(page, 200); };
const log = (page) => page.evaluate(() => window.__FAKE.log.filter((l) => l.storage || l.tabelle === "schueler_dokumente"));
const zeilen = (page) => page.locator("#dokInhalt .dok-karte .dok-zeile").count();
const korbZeilen = (page) => page.locator("#dokInhalt .dok-korb .dok-zeile").count();
const korbAuf = async (page) => { if (!(await page.locator("#dokKorb").evaluate((e) => e.open))) await page.click("#dokKorb summary"); };
const datei = (name, mime, groesse, fuell = "x") => ({ name, mimeType: mime, buffer: Buffer.alloc(groesse, fuell) });

// ---------- 0. Reiter direkt öffnen, buero-nachweis.js kommt spät (P7, Opus-Prüfer) ----------
{
  const { page, ctx, konsole } = await oeffne({ user: "ad-1", hash: "#akte?id=s1&reiter=dokumente", spaet: 1200 });
  await page.waitForSelector("#dokInhalt .dok-karte", { timeout: 6000 }).catch(() => {}); await warte(page, 300);
  pruef(await zeilen(page) > 0 && !/werden geladen/.test(await page.locator("#dokInhalt").innerText()), "Reiter Dokumente bleibt beim direkten Öffnen leer");
  pruef(!konsole.some((k) => /is not defined/.test(k)), "Direkt öffnen: " + konsole.filter((k) => /is not defined/.test(k))[0]);
  await ctx.close();
}

// ---------- 1. Büro: Reiter, Kennzahlen, Liste ----------
{
  const { page, ctx, konsole } = await oeffne({ user: "bu-1" });
  await page.evaluate(() => { location.hash = "#akte?id=s1"; }); await warte(page, 600);
  pruef(await page.locator('.akte-tabs [data-akte-reiter="dokumente"]').count() === 1, "Reiter „Dokumente“ fehlt");
  const h0 = await page.evaluate(() => history.length);
  await page.click('.akte-tabs [data-akte-reiter="dokumente"]'); await page.waitForSelector("#dokInhalt .dok-karte", { timeout: 4000 }); await warte(page, 200);
  pruef((await page.evaluate(() => location.hash)).includes("reiter=dokumente"), "Adresse hat nicht reiter=dokumente");
  pruef(await page.evaluate(() => history.length) === h0, "Reiterwechsel legt Verlaufseintrag an");
  pruef(await page.locator("#dokInhalt .dok-pf").count() === 4, "nicht 4 Nachweis-Zeilen");
  const kz = await page.locator("#dokInhalt .dok-pf").allInnerTexts();
  pruef(/Sehtest[\s\S]*abgelegt/.test(kz[0]) && /Ausweis[\s\S]*fehlt[\s\S]*Hochladen/.test(kz[2]) && /Vertrag[\s\S]*abgelegt/.test(kz[3]), "Nachweis-Zeilen zeigen falschen Stand: " + JSON.stringify(kz));
  pruef(/1 Nachweis fehlt: Ausweis/.test(await page.locator(".dok-status-text").innerText()), "Status-Zeile oben fehlt oder falsch: " + await page.locator(".dok-status-text").innerText());
  pruef(await page.evaluate(() => { const a = document.querySelector(".dok-stand").getBoundingClientRect().top, b = document.querySelector(".dok-karte").getBoundingClientRect().top, c = document.querySelector("#dokUpload").getBoundingClientRect().top; return a < b && a < c; }), "Reihenfolge: Status, Upload, Liste (Status zuerst)");
  pruef(await zeilen(page) === 3, "nicht 3 aktive Dokumente: " + await zeilen(page));
  pruef(await korbZeilen(page) === 1 && /Papierkorb \(1\)/.test(await page.locator("#dokKorb summary").innerText()), "Papierkorb zeigt nicht 1");
  pruef(await page.locator("#dokInhalt [data-dok-endgueltig]").count() === 0, "Büro sieht „Endgültig löschen“");
  pruef(await page.locator("#dokKorb[open]").count() === 0, "Papierkorb nicht zugeklappt");
  await page.click("#dokKorb summary");
  pruef(await page.locator("#dokKorb [data-dok-endgueltig]").count() === 0 && await page.locator("#dokKorb [data-dok-zurueck]").count() === 1, "Büro im Papierkorb: falsche Knöpfe");
  pruef(await page.locator("#dokInhalt [data-dok-ansehen]").count() === 3 && await page.locator("#dokInhalt [data-dok-laden]").count() === 3, "Ansehen/Herunterladen fehlen");
  pruef(await page.locator('[data-dok-laden="vd-1"]').isHidden() && await page.locator('[data-dok-ansehen="vd-1"]').isVisible(), "M5: Herunterladen nicht hinter „⋯“ oder Ansehen nicht sichtbar");
  await page.click('[data-dok="vd-1"] .dok-mehr summary'); pruef(await page.locator('[data-dok-name="vd-1"]').isVisible(), "„⋯“ öffnet kein Menü"); await page.click('[data-dok="vd-1"] .dok-mehr summary');
  await page.click('[data-dok-hoch="ausweis"]'); pruef(await page.locator("#dokArt").inputValue() === "ausweis", "„Hochladen“ bei fehlendem Ausweis wählt die Art nicht");
  pruef(!/undefined|null|NaN/.test(await page.locator("#ansicht").innerText()), "„undefined/null/NaN“ auf der Seite");
  // Schüler ohne Dokumente
  await zurDok(page, "s3");
  pruef(await zeilen(page) === 0 && /Noch keine Dokumente/.test(await page.locator("#dokInhalt").innerText()), "leerer Zustand fehlt");
  await zurDok(page, "s1");

  // ---------- 2. Grenzen im Browser ----------
  const vorher = (await log(page)).filter((l) => l.storage === "upload").length;
  await page.setInputFiles("#dokDatei", datei("zu-gross.pdf", "application/pdf", 10 * 1024 * 1024 + 1));
  await page.click("#dokHoch"); await warte(page, 400);
  pruef(/zu groß/.test(await page.locator("#dokStatus").innerText()), "Meldung „zu groß“ fehlt: " + await page.locator("#dokStatus").innerText());
  await page.setInputFiles("#dokDatei", datei("programm.exe", "application/x-msdownload", 100));
  await page.click("#dokHoch"); await warte(page, 400);
  pruef(/nicht erlaubt/.test(await page.locator("#dokStatus").innerText()), "Meldung „Typ nicht erlaubt“ fehlt");
  await page.setInputFiles("#dokDatei", datei("leer.pdf", "application/pdf", 0));
  await page.click("#dokHoch"); await warte(page, 400);
  pruef(/leer/.test(await page.locator("#dokStatus").innerText()), "Meldung „leer“ fehlt");
  await page.setInputFiles("#dokDatei", []);
  await page.click("#dokHoch"); await warte(page, 300);
  pruef(/zuerst eine Datei/.test(await page.locator("#dokStatus").innerText()), "Meldung „keine Datei gewählt“ fehlt");
  pruef((await log(page)).filter((l) => l.storage === "upload").length === vorher, "abgelehnte Datei wurde trotzdem hochgeladen");
  pruef(await zeilen(page) === 3, "abgelehnte Datei steht in der Liste");

  // ---------- 3. Hochladen ----------
  await page.selectOption("#dokArt", "ausweis");
  await page.setInputFiles("#dokDatei", [datei("Ausweis-Vorderseite.png", "image/png", 5000), datei("foto.HEIC", "", 7000)]);
  await page.click("#dokHoch"); await warte(page, 600);
  pruef(await zeilen(page) === 5, "nach dem Hochladen nicht 5 Zeilen: " + await zeilen(page));
  const l = await log(page);
  const ups = l.filter((x) => x.storage === "upload");
  pruef(ups.length === vorher + 2, "nicht 2 Uploads");
  const zeile = await page.evaluate(() => window.__FAKE.tabellen.schueler_dokumente.filter((d) => d.dateiname === "Ausweis-Vorderseite.png")[0]);
  pruef(zeile && zeile.art === "ausweis" && zeile.mime === "image/png" && zeile.groesse === 5000 && /^[^/]+\/s1\/[0-9a-f-]{36}\.png$/.test(zeile.pfad), "Zeile oder Pfad falsch: " + JSON.stringify(zeile));
  const heic = await page.evaluate(() => window.__FAKE.tabellen.schueler_dokumente.filter((d) => d.dateiname === "foto.HEIC")[0]);
  pruef(heic && heic.mime === "image/heic" && /\.heic$/.test(heic.pfad), "HEIC ohne Typ nicht erkannt");
  pruef(/Ausweis[\s\S]*2 Dateien/.test((await page.locator("#dokInhalt .dok-pf").allInnerTexts())[2]) && /Alle Nachweise/.test(await page.locator(".dok-status-text").innerText()), "Ausweis zählt nicht 2 / Status nicht „alle abgelegt“");
  pruef(await page.locator("#dokDateiName").innerText() === "Keine Datei gewählt", "Dateiname-Anzeige nicht zurückgesetzt");
  pruef(await page.locator("#dokDatei").evaluate((e) => e.files.length) === 0, "Feld nach Erfolg nicht geleert");

  // Waise: Eintragen scheitert nach dem Upload → die Datei wird wieder entfernt
  await page.evaluate(() => { window.__FAKE.log.length = 0; window.__FAKE.fehler = { schueler_dokumente: "new row violates row-level security policy" }; });
  await page.setInputFiles("#dokDatei", datei("waise.pdf", "application/pdf", 3000));
  await page.click("#dokHoch"); await warte(page, 500);
  const lw = await log(page);
  pruef(lw.some((x) => x.storage === "upload") && lw.some((x) => x.storage === "remove" && x.n === 1), "Waise: Datei nach gescheitertem Eintrag nicht entfernt");
  pruef(await page.evaluate(() => Object.keys(window.__FAKE.dateien || {}).every((p) => !/waise/.test(p)) && Object.keys(window.__FAKE.dateien || {}).length === 2), "Waise: Datei liegt noch im Speicher");
  await page.evaluate(() => { window.__FAKE.fehler = null; });
  await page.setInputFiles("#dokDatei", []);

  // ---------- 4. Ansehen und Herunterladen (signierte Adresse, 60 s) ----------
  const [popup] = await Promise.all([page.waitForEvent("popup"), page.click('[data-dok-ansehen="vd-1"]')]);
  await popup.waitForLoadState().catch(() => null); await warte(page, 500);
  pruef(/Beispiel-Dokument/.test(await popup.content().catch(() => "")), "Ansehen öffnet keine Probeseite: " + popup.url().slice(0, 40));
  await popup.close();
  const sig = (await log(page)).filter((x) => x.storage === "signiert");
  pruef(sig.length >= 1 && sig.every((x) => x.sek === 60), "signierte Adresse nicht mit 60 Sekunden: " + JSON.stringify(sig));
  await page.click('[data-dok="vd-1"] .dok-mehr summary');
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-dok-laden="vd-1"]')]);
  pruef(dl.suggestedFilename() === "Sehtest-Beispiel.pdf", "B2) Download heißt nicht wie das Dokument: " + dl.suggestedFilename());
  pruef((await log(page)).some((x) => x.storage === "download"), "B2) Herunterladen nutzt nicht storage.download");
  pruef((await log(page)).filter((x) => x.storage === "signiert").every((x) => !x.download), "Ansehen: signierte Adresse mit download-Option");

  // ---------- 5. Umbenennen / Art ändern, Zurück-Taste ----------
  await page.click('[data-dok="vd-1"] .dok-mehr summary'); await page.click('[data-dok-name="vd-1"]'); await page.waitForSelector("dialog[open] #dokNeuName");
  await page.goBack(); await warte(page, 400);
  pruef(await page.locator("dialog[open]").count() === 0 && (await page.evaluate(() => location.hash)).includes("reiter=dokumente"), "Zurück-Taste schließt das Fenster nicht sauber (bleibt auf der Akte)");
  await page.click('[data-dok="vd-1"] .dok-mehr summary'); await page.click('[data-dok-name="vd-1"]'); await page.waitForSelector("dialog[open] #dokNeuName");
  await page.fill("#dokNeuName", "Sehtest 2026"); await page.selectOption("#dokNeuArt", "sonstiges");
  await page.click("dialog[open] button[value=ok]"); await warte(page, 400);
  pruef(await page.locator('[data-dok="vd-1"] .dok-name').innerText() === "Sehtest 2026.pdf", "D) Umbenennen ohne Endung hängt die alte Endung nicht an: " + await page.locator('[data-dok="vd-1"] .dok-name').innerText());
  pruef(/Sonstiges/.test(await page.locator('[data-dok="vd-1"] .marke-pill').innerText()), "Art ändern wirkt nicht");
  await page.click('[data-dok="vd-1"] .dok-mehr summary'); await page.click('[data-dok-name="vd-1"]'); await page.waitForSelector("dialog[open] #dokNeuName");
  await page.fill("#dokNeuName", "   "); await page.click("dialog[open] button[value=ok]"); await warte(page, 300);
  pruef(await page.locator("dialog[open]").count() === 1, "leerer Name schließt das Fenster");
  await page.click("dialog[open] [data-schliessen] >> nth=-1"); await warte(page, 300);
  if (await page.locator("dialog[open]").count() === 2) { await page.click("dialog[open] >> nth=-1 >> button[value=ok]"); await warte(page, 300); } // „Eingaben verwerfen?“ → Ja
  pruef(await page.locator("dialog[open]").count() === 0, "Fenster lässt sich nicht schließen");
  await page.click('[data-dok="vd-1"] .dok-mehr summary'); await page.click('[data-dok-name="vd-1"]'); await page.waitForSelector("dialog[open] #dokNeuName");
  await page.fill("#dokNeuName", "Sehtest.pdf"); await page.selectOption("#dokNeuArt", "sehtest"); await page.click("dialog[open] button[value=ok]"); await warte(page, 400);

  // ---------- 6. Papierkorb, Rückgängig, Wiederherstellen ----------
  await page.evaluate(() => { window.__FAKE.log.length = 0; });
  await page.click('[data-dok="vd-2"] .dok-mehr summary'); await page.click('[data-dok-korb="vd-2"]'); await warte(page, 300);
  pruef(await zeilen(page) === 4 && /Papierkorb \(2\)/.test(await page.locator("#dokKorb summary").innerText()), "In den Papierkorb: Zahlen stimmen nicht");
  pruef(await page.locator(".toast-undo [data-undo]").count() === 1, "kein Rückgängig-Hinweis");
  await page.click(".toast-undo [data-undo]"); await warte(page, 400);
  pruef(await zeilen(page) === 5 && /Papierkorb \(1\)/.test(await page.locator("#dokKorb summary").innerText()), "Rückgängig holt das Dokument nicht zurück");
  pruef(await page.evaluate(() => window.__FAKE.tabellen.schueler_dokumente.some((d) => d.id === "vd-2" && !d.geloescht_am)), "Rückgängig: geloescht_am nicht leer");
  await korbAuf(page); await page.click('[data-dok-zurueck="vd-4"]'); await warte(page, 300);
  pruef(await zeilen(page) === 6 && await korbZeilen(page) === 0, "Wiederherstellen aus dem Papierkorb klappt nicht");
  pruef(await page.evaluate(() => !window.__FAKE.log.some((x) => x.storage === "remove")), "Papierkorb löscht schon Dateien");
  // A) Auswahl und Art bleiben beim Neuaufbau der Seite (Auffrischen, Fenster schließen)
  await page.selectOption("#dokArt", "erste_hilfe");
  await page.setInputFiles("#dokDatei", datei("behalten.pdf", "application/pdf", 900));
  await page.evaluate(() => { zeichne(); }); await warte(page, 300);
  pruef(await page.locator("#dokDatei").evaluate((e) => e.files.length) === 1 && await page.locator("#dokArt").inputValue() === "erste_hilfe", "A) Auswahl oder Art gingen beim Neuaufbau verloren");
  // C) teils gültig, teils nicht: ein Satz mit allen Fehlern
  await page.setInputFiles("#dokDatei", [datei("gut.pdf", "application/pdf", 900), datei("schlecht.exe", "application/x-msdownload", 50), datei("leer2.pdf", "application/pdf", 0)]);
  await page.click("#dokHoch"); await warte(page, 600);
  const satz = await page.locator("#dokStatus").innerText();
  pruef(/1 Dokument gespeichert, 2 nicht:/.test(satz) && /schlecht\.exe/.test(satz) && /leer2\.pdf/.test(satz), "C) Satz bei teils gültiger Auswahl falsch: " + satz);
  await page.evaluate(() => { window.__FAKE.tabellen.schueler_dokumente = window.__FAKE.tabellen.schueler_dokumente.filter((d) => d.dateiname !== "gut.pdf"); delete DOK.s1; });
  await zurDok(page, "s2"); await zurDok(page, "s1");
  // B) Reiterwechsel während des Uploads
  await page.evaluate(() => { window.__FAKE.speicherVerzoegerung = 900; });
  await page.setInputFiles("#dokDatei", datei("langsam.pdf", "application/pdf", 900));
  await page.click("#dokHoch"); await warte(page, 150);
  await page.evaluate(() => { location.hash = "#akte?id=s1&reiter=notizen"; }); await warte(page, 300);
  await page.evaluate(() => { location.hash = "#akte?id=s1&reiter=dokumente"; }); await warte(page, 300);
  pruef(await page.locator("#dokHoch").isDisabled(), "B) Formular nicht gesperrt, solange der Upload läuft");
  await warte(page, 1200);
  pruef(!(await page.locator("#dokHoch").isDisabled()) && await page.locator('.dok-name:has-text("langsam.pdf")').count() === 1, "B) nach dem Upload: Knopf nicht wieder aktiv oder Liste ohne die Datei");
  await page.evaluate(() => { window.__FAKE.speicherVerzoegerung = 0; });
  if (FOTOS) { await page.evaluate(() => window.scrollTo(0, 0)); await page.screenshot({ path: join(FOTOS, "dokumente-1366-hell.png") }); }
  pruef(!konsole.length, "Konsole (Büro): " + konsole.join(" | "));
  await ctx.close();
}

// ---------- 7. Leitung: endgültig löschen (Datei UND Zeile), mit Rückfrage ----------
for (const user of ["ad-1", "sa-1"]) {
  const { page, ctx, konsole } = await oeffne({ user });
  await zurDok(page, "s1");
  await korbAuf(page);
  pruef(await page.locator('[data-dok-endgueltig="vd-4"]').count() === 1, `${user}: „Endgültig löschen“ fehlt`);
  await page.click('[data-dok-endgueltig="vd-4"]'); await page.waitForSelector("dialog[open]");
  pruef(/endgültig/i.test(await page.locator("dialog[open]").innerText()), `${user}: keine Rückfrage`);
  await page.click("dialog[open] [data-schliessen] >> nth=-1"); await warte(page, 300); // „Nein, behalten“
  pruef(await page.evaluate(() => window.__FAKE.tabellen.schueler_dokumente.some((d) => d.id === "vd-4")) && await page.evaluate(() => !window.__FAKE.log.some((x) => x.storage === "remove")), `${user}: Nein löscht trotzdem`);
  await page.click('[data-dok-endgueltig="vd-4"]'); await page.waitForSelector("dialog[open]");
  await page.click("dialog[open] button[value=ok]"); await warte(page, 500);
  const rm = await page.evaluate(() => window.__FAKE.log.filter((x) => x.storage === "remove"));
  pruef(rm.length === 1 && rm[0].n === 1, `${user}: Datei im Speicher nicht gelöscht`);
  pruef(await page.evaluate(() => { const l = window.__FAKE.log, a = l.findIndex((x) => x.tabelle === "schueler_dokumente" && x.art === "delete"), b = l.findIndex((x) => x.storage === "remove"); return a >= 0 && b > a; }), `${user}: erst die Zeile, dann die Datei löschen`);
  if (user === "ad-1") {
    // Speicher löscht nichts (Ergebnis leer): offene Meldung, Zeile ist trotzdem weg
    await page.evaluate(() => { window.__FAKE.entfernenLeer = true; window.__FAKE.tabellen.schueler_dokumente.push({ id: "vd-9", fahrschule_id: window.__FAKE.tabellen.schueler_dokumente[0].fahrschule_id, schueler_id: "s1", art: "sonstiges", dateiname: "x.pdf", mime: "application/pdf", groesse: 5, pfad: "a/s1/x.pdf", erstellt_am: new Date().toISOString(), erstellt_von: null, geloescht_am: new Date().toISOString() }); delete DOK.s1; });
    await zurDok(page, "s2"); await zurDok(page, "s1"); await warte(page, 400); await korbAuf(page);
    await page.click('[data-dok-endgueltig="vd-9"]'); await page.waitForSelector("dialog[open]"); await page.click("dialog[open] button[value=ok]"); await warte(page, 500);
    pruef(/Die Datei löscht der Server/.test(await page.locator("#toast").innerText()), "leeres remove-Ergebnis wird nicht gemeldet");
  }
  pruef(await page.evaluate(() => !window.__FAKE.tabellen.schueler_dokumente.some((d) => d.id === "vd-4")), `${user}: Zeile nicht gelöscht`);
  pruef(await korbZeilen(page) === 0, `${user}: Papierkorb zeigt das Dokument noch`);
  pruef(!konsole.length, `Konsole (${user}): ` + konsole.join(" | "));
  await ctx.close();
}

// ---------- 8. Fahrlehrer-Rolle sieht nichts; Fehler der Datenbank ----------
{
  const { page, ctx, konsole } = await oeffne({ user: "bu-1" });
  await zurDok(page, "s1");
  const html = await page.evaluate(() => { const r = S.profil.rolle; S.profil.rolle = "fahrlehrer"; const h = akteDokumente(S.schueler[0]); const d = dokDarf(), lt = dokLeitung(); S.profil.rolle = r; return { h, d, lt }; });
  pruef(!html.d && !html.lt && /nur Büro und Leitung/.test(html.h) && !/dokForm/.test(html.h), "Fahrlehrer-Rolle sieht das Formular");
  // Tabelle fehlt (Migration noch nicht live): ruhiger Hinweis
  await page.evaluate(() => { window.__FAKE.fehler = { schueler_dokumente: 'relation "public.schueler_dokumente" does not exist' }; delete DOK.s1; });
  await zurDok(page, "s2"); await warte(page, 400);
  pruef(/noch nicht bereit/.test(await page.locator("#dokInhalt").innerText()), "kein Hinweis bei fehlender Tabelle");
  await page.evaluate(() => { window.__FAKE.fehler = { schueler_dokumente: "Netzwerkfehler" }; delete DOK.s1; });
  await zurDok(page, "s1"); await warte(page, 400);
  pruef(/nicht abrufbar/.test(await page.locator("#dokInhalt").innerText()) && await page.locator("[data-dok-nochmal]").count() === 1, "kein Fehlerhinweis mit „Erneut laden“");
  pruef(!konsole.length, "Konsole (Fehler): " + konsole.join(" | "));
  await ctx.close();
}

// ---------- 9. Zurück-Taste von der Akte und Handy / PC / dunkel ----------
{
  const { page, ctx } = await oeffne({ user: "bu-1" });
  await page.click("a.name-link >> nth=0"); await warte(page, 400);
  await page.click('.akte-tabs [data-akte-reiter="dokumente"]'); await warte(page, 400);
  await page.goBack(); await warte(page, 400);
  pruef((await page.evaluate(() => location.hash)).startsWith("#schueler"), "Zurück von Dokumente führt nicht zur Liste: " + await page.evaluate(() => location.hash));
  await ctx.close();
}
for (const [breite, hoehe, dunkel] of [[360, 740, false], [412, 915, false], [700, 900, false], [412, 915, true], [1366, 860, true]]) {
  const { page, ctx, konsole } = await oeffne({ user: "ad-1", breite, hoehe, dunkel });
  await zurDok(page, "s1"); await korbAuf(page); await warte(page, 200);
  if (breite < 900) { // B1) nach „Datei wählen“ ist der Dateiname sichtbar
    await page.click("#dokUpload > summary"); await page.setInputFiles("#dokDatei", datei("ein-langer-dateiname-fuer-den-test.pdf", "application/pdf", 500));
    const bw = await page.locator("#dokDateiName").evaluate((e) => e.getBoundingClientRect().width);
    pruef(bw > 40, `${breite} px: Dateiname unsichtbar (Breite ${bw})`);
    await page.setInputFiles("#dokDatei", []);
  }
  const m = await page.evaluate(() => {
    const fenster = innerWidth, seite = document.documentElement.scrollWidth;
    const zu = [...document.querySelectorAll("#ansicht *")].filter((e) => e.offsetParent && !e.closest(".akte-tabs") && e.getBoundingClientRect().right > fenster + 1).slice(0, 3).map((e) => e.tagName + "." + e.className);
    const klein = [...document.querySelectorAll("#dokInhalt button, #dokForm button, #dokForm select, .dok-dateiknopf, .dok-mehr summary, #dokUpload > summary, #dokKorb > summary")].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => (e.textContent || e.id).trim());
    return { seite, fenster, zu, klein };
  });
  const tag = `${breite} px ${dunkel ? "dunkel" : "hell"}`;
  pruef(m.seite <= m.fenster, tag + ": Seite wischt seitlich " + JSON.stringify(m));
  pruef(!m.zu.length, tag + ": Inhalt ragt hinaus " + m.zu.join(", "));
  pruef(!m.klein.length, tag + ": zu kleine Tippflächen " + m.klein.join(", "));
  if (FOTOS && breite !== 360) { await page.evaluate(() => window.scrollTo(0, 0)); await page.screenshot({ path: join(FOTOS, `dokumente-${breite}-${dunkel ? "dunkel" : "hell"}.png`), fullPage: breite < 600 }); }
  pruef(!konsole.length, `Konsole ${tag}: ` + konsole.join(" | "));
  await ctx.close();
}

await browser.close(); server.close();
console.log(`Dokumente: ${ok} Prüfungen bestanden, ${probleme} Fehler`);
process.exit(probleme ? 1 : 0);
