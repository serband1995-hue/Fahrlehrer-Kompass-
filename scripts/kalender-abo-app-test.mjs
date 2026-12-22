// Kalender-Abo (Runde 3, T4): Abschnitt in den Einstellungen der App (360 px), Attrappe statt Datenbank, erfundene Daten.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/kalender-abo-app-test.mjs   (BILD=/pfad.png speichert ein Bild)
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" });
    res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let ok = 0, schlecht = 0;
const pruefe = (name, bed, info = "") => { if (bed) { ok++; console.log("ok  " + name); } else { schlecht++; console.log("FEHLER  " + name + " " + info); } };

const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, locale: "de-DE", timezoneId: "Europe/Berlin" });
const page = await ctx.newPage();
const jsFehler = [];
let frage = true; // Antwort auf confirm()
page.on("pageerror", (e) => jsFehler.push(e.message));
page.on("dialog", (d) => (frage ? d.accept() : d.dismiss()).catch(() => {}));
await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
await page.goto(basis + "index.html");
await page.waitForTimeout(600);
await page.evaluate(() => {
  for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) { e.classList.add("hidden"); e.style.display = "none"; } }
  const DBF = window.__abo = { da: true, abo: null, n: 0, rufe: [] };
  const rpc = async (name, args) => {
    DBF.rufe.push(name);
    if (DBF.offline) return { data: null, error: { code: "", message: "TypeError: Failed to fetch" } };
    if (!DBF.da) return { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
    if (name === "kalender_abo_status") return { data: DBF.abo ? { darf: true, aktiv: true, ...DBF.abo } : { darf: true, aktiv: false }, error: null };
    if (name === "kalender_abo_neu") { DBF.n++; DBF.abo = { namen: DBF.abo ? DBF.abo.namen : "kurz", erstellt_am: "stand-" + DBF.n, zuletzt_abgerufen_am: null }; return { data: { token: String(DBF.n).repeat(64), namen: DBF.abo.namen, erstellt_am: DBF.abo.erstellt_am }, error: null }; }
    if (name === "kalender_abo_aus") { DBF.abo = null; return { data: null, error: null }; }
    if (name === "kalender_abo_namen") { DBF.abo.namen = args.p_namen; return { data: null, error: null }; }
    return { data: null, error: null };
  };
  const q = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? (a, b) => Promise.resolve({ data: [], error: null }).then(a, b) : () => q), apply: () => q });
  window.getSupa = () => ({ from: () => q, rpc, auth: {}, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} });
  ensureDB();
  _authUser = { id: "u-ich", email: "ich@example.org" };
  _authProfile = { id: "u-ich", rolle: "fahrlehrer", fahrschule_id: "fs-muster", name: "Ich Muster" };
  _settingsAccOpen = "kal";
  routeSettings();
});
const kasten = "#kalAboKasten";
const inhalt = () => page.locator(kasten).innerText();
const warte = () => page.waitForTimeout(250);
await warte();
pruefe("Aus: Knopf „Abo einschalten“", await page.locator(`${kasten} [data-kalabo="neu"]`).innerText() === "Abo einschalten" && await page.locator("#kalAboLink").count() === 0);
await page.click(`${kasten} [data-kalabo="neu"]`); await warte();
const link = await page.inputValue("#kalAboLink");
pruefe("Link wird angezeigt", link === "https://oectrvkjunntzsggyhxv.supabase.co/functions/v1/kalender-abo/kalender.ics?t=" + "1".repeat(64), link);
pruefe("„In Kalender öffnen“ und „Link kopieren“ da", await page.locator(`${kasten} [data-kalabo="oeffnen"]`).count() === 1 && await page.locator(`${kasten} [data-kalabo="kopieren"]`).count() === 1);
pruefe("Vorgabe: Name kurz", await page.inputValue("#kalAboNamen") === "kurz");
await page.selectOption("#kalAboNamen", "ohne"); await warte();
pruefe("Namens-Einstellung gespeichert", await page.evaluate(() => window.__abo.abo.namen) === "ohne" && await page.inputValue("#kalAboNamen") === "ohne");
await page.click(`${kasten} summary`); await warte();
pruefe("Anleitung iPhone und Google", /iPhone/.test(await inhalt()) && /Google/.test(await inhalt()));
pruefe("Linkfeld erst bei Kopierfehler sichtbar", !(await page.locator("#kalAboLink").isVisible()));
pruefe("Google-Hinweis ohne Aufklappen", /aktuell ist immer der Kompass/.test(await inhalt()));
pruefe("Knöpfe mindestens 44 px", await page.evaluate(() => [...document.querySelectorAll("#kalAboKasten button, #kalAboKasten select, #kalAboKasten summary")].every((b) => b.getBoundingClientRect().height >= 44)));
pruefe("Kein Überlauf nach rechts", await page.evaluate(() => [...document.querySelectorAll("#kalAboKasten *")].every((e) => e.getBoundingClientRect().right <= innerWidth + 1)));
if (process.env.BILD) await page.locator(kasten).screenshot({ path: process.env.BILD });
// Kopieren scheitert: Linkfeld erscheint
await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("nein")) } }); });
await page.click(`${kasten} [data-kalabo="kopieren"]`); await warte();
pruefe("Kopieren ging nicht: Link wird gezeigt", await page.locator("#kalAboLink").isVisible());
// Offline: Namens-Wechsel scheitert, Auswahl springt zurück
await page.evaluate(() => { window.__abo.offline = true; });
await page.selectOption("#kalAboNamen", "voll"); await warte();
pruefe("Offline: Namens-Auswahl zeigt wieder den gespeicherten Wert", await page.inputValue("#kalAboNamen") === "ohne" && await page.locator("#kalAboNamen").isEnabled());
await page.evaluate(() => routeSettings()); await warte();
pruefe("Offline mit gemerktem Link: Hinweis statt leer", await page.locator(kasten).isVisible() && /Gerade kein Internet/.test(await inhalt()));
await page.evaluate(() => { window.__abo.offline = false; routeSettings(); }); await warte();
frage = false;
await page.click(`${kasten} button:has-text("Neuen Link erzeugen")`); await warte();
pruefe("Neu erzeugen: Abbrechen ändert nichts", await page.evaluate(() => window.__abo.n) === 1);
frage = true;
await page.click(`${kasten} button:has-text("Neuen Link erzeugen")`); await warte();
pruefe("Neu erzeugen: neuer Link", (await page.inputValue("#kalAboLink")).endsWith("2".repeat(64)));
await page.evaluate(() => { window.__abo.abo.erstellt_am = "anderes-geraet"; routeSettings(); }); await warte();
pruefe("Auf anderem Gerät erzeugt: alter Link wird nicht mehr gezeigt", await page.locator("#kalAboLink").count() === 0 && /aus Sicherheit/.test(await inhalt()));
await page.click(`${kasten} [data-kalabo="aus"]`); await warte();
pruefe("Ausschalten: Abo weg, Link vom Gerät gelöscht", await page.evaluate(() => window.__abo.abo === null && localStorage.getItem("kompass-kalenderabo-v1") === null) && await page.locator("#kalAboLink").count() === 0);
await page.click(`${kasten} [data-kalabo="neu"]`); await warte();
pruefe("Abmelden löscht den gemerkten Link", await page.evaluate(() => { const vorher = !!localStorage.getItem("kompass-kalenderabo-v1"); _lokaleNutzerdatenLoeschen(); return vorher && !localStorage.getItem("kompass-kalenderabo-v1"); }));
for (const [name, prof, soll] of [
  ["Leitung, die selbst fährt", { rolle: "fahrschule_admin", faehrt_selbst: true }, true],
  ["reine Leitung", { rolle: "fahrschule_admin" }, false],
  ["Büro", { rolle: "buero" }, false],
  ["Super-Admin", { rolle: "super_admin" }, true],
  ["ohne Fahrschule", { rolle: "fahrlehrer", fahrschule_id: null }, false],
]) {
  await page.evaluate((p) => { _authProfile = Object.assign({ id: "u-ich", fahrschule_id: "fs-muster" }, p); routeSettings(); }, prof); await warte();
  pruefe(`${name}: Abschnitt ${soll ? "da" : "nicht da"}`, (await page.locator(kasten).isVisible()) === soll);
}
await page.evaluate(() => { window.__abo.da = false; _authProfile = { id: "u-ich", rolle: "fahrlehrer", fahrschule_id: "fs-muster" }; routeSettings(); }); await warte();
pruefe("Ohne Migration: Abschnitt unsichtbar, kein Fehler", !(await page.locator(kasten).isVisible()));
// Android: kein webcal:, „Link kopieren“ ist der Hauptknopf
const actx = await browser.newContext({ viewport: { width: 360, height: 780 }, userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile", locale: "de-DE" });
const ap = await actx.newPage();
ap.on("pageerror", (e) => jsFehler.push(e.message));
await ap.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
await ap.goto(basis + "index.html"); await ap.waitForTimeout(600);
await ap.evaluate(() => {
  for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) { e.classList.add("hidden"); e.style.display = "none"; } }
  localStorage.setItem("kompass-kalenderabo-v1", JSON.stringify({ uid: "u-ich", token: "1".repeat(64), erstellt_am: "s1" }));
  const q = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? (a, b) => Promise.resolve({ data: [], error: null }).then(a, b) : () => q), apply: () => q });
  window.getSupa = () => ({ from: () => q, rpc: async () => ({ data: { darf: true, aktiv: true, namen: "kurz", erstellt_am: "s1" }, error: null }), auth: {}, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} });
  ensureDB(); _authUser = { id: "u-ich" }; _authProfile = { id: "u-ich", rolle: "fahrlehrer", fahrschule_id: "fs-muster" };
  _settingsAccOpen = "kal"; routeSettings();
});
await ap.waitForTimeout(300);
pruefe("Android: kein „In Kalender öffnen“", await ap.locator(`${kasten} [data-kalabo="oeffnen"]`).count() === 0 && await ap.locator(`${kasten} [data-kalabo="kopieren"].btn-primary`).count() === 1);
pruefe("Keine JS-Fehler", !jsFehler.length, jsFehler.join(" | "));
await browser.close(); server.close();
console.log(`\n${ok} ok, ${schlecht} Fehler`);
process.exit(schlecht ? 1 : 0);
