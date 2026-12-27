// Test Schüler-Akte als eigene Seite (#akte, Reiter), im echten Browser mit erfundenen Daten (Attrappe).
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/akte-seite-test.mjs [ordner-fuer-fotos]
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
// S1 (v218): Fenster „Stunde löschen“: Nein, Grund; doppelt = Doppelklick auf „Löschen“
async function loeschFenster(page, doppelt) {
  const f = page.locator("dialog[open]:has(.nw-loeschen)").last(); await f.locator("label:has(input[value=nein])").click(); await page.waitForTimeout(700);
  await f.locator("label:has-text('Ausgefallen')").click(); const b = f.locator("footer button[value=ok]"); if (doppelt) await b.dblclick({ delay: 20 }); else await b.click();
}

async function oeffne({ breite = 1366, hoehe = 860, heute, dunkel = false }) {
  const tag = heute || new Date().toISOString().slice(0, 10);
  const daten = bauDaten(tag);
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: dunkel ? "dark" : "light" });
  const page = await ctx.newPage();
  if (heute) await page.clock.setFixedTime(new Date(heute + "T15:00:00"));
  const konsole = [];
  page.on("console", (m) => { if (m.type() === "error") konsole.push(m.text()); });
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript(([d]) => { window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: { user: { id: "bu-1", email: "bu-1@example.org" } } }; }, [daten]);
  await page.goto(basis + "buero.html#schueler");
  await page.waitForTimeout(400);
  const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1500 }).catch(() => null);
  if (frage) { await page.click('#werListe button:has-text("Paula Muster")'); await page.keyboard.type("7352", { delay: 20 }); await page.waitForTimeout(200); }
  return { page, ctx, konsole };
}
// Schüler mit den meisten vergangenen Fahrstunden und Unterschriften
function testSchueler(heute) {
  const d = bauDaten(heute || new Date().toISOString().slice(0, 10));
  const z = {};
  for (const t of d.tabellen.kalender_termine) if (t.schueler_id && t.datum < (heute || new Date().toISOString().slice(0, 10))) z[t.schueler_id] = (z[t.schueler_id] || 0) + 1;
  const aktiv = new Set(d.tabellen.schueler.filter((s) => !s.inaktiv_seit && s.fahrlehrer_id).map((s) => s.id));
  return Object.entries(z).filter(([id]) => aktiv.has(id)).sort((a, b) => b[1] - a[1])[0][0];
}
const top = (page) => page.locator("dialog[open]").last();


const REITER = ["uebersicht", "nachweis", "pruefungen", "zahlungen", "dokumente", "notizen"];
const sid = testSchueler();

// ---------- 1. Liste, Name, Nachweis-Knopf, Reiter ----------
{
  const { page, ctx, konsole } = await oeffne({});
  const link = page.locator(`tr:has([data-sbearb="${sid}"]) a.name-link`);
  pruef(await link.count() === 1 && (await link.getAttribute("href")) === "#akte?id=" + sid, "Name in der Liste ist kein Link auf #akte?id=");
  const nw = page.locator(`[data-snachweis="${sid}"]`);
  pruef((await nw.getAttribute("href")) === `#akte?id=${sid}&reiter=nachweis`, "Knopf Nachweis führt nicht auf den Reiter");
  const zahl = await page.evaluate(() => location.hash);
  await link.click(); await page.waitForTimeout(600);
  pruef(await page.evaluate(() => location.hash) === "#akte?id=" + (sid), "Klick auf den Namen öffnet die Akte nicht");
  pruef(await page.locator(".akte-name").count() === 1 && await page.locator(".akte-karte h3:has-text('Persönliche Angaben')").count() === 1, "Übersicht ohne Persönliche Angaben");
  pruef(await page.locator("aside.akte-zahlung h3:has-text('Zahlungen')").count() === 1, "rechts fehlt der Bereich Zahlungen");
  const pos = await page.evaluate(() => { const a = document.querySelector(".akte-haupt").getBoundingClientRect(), b = document.querySelector("aside.akte-zahlung").getBoundingClientRect(); return b.left >= a.right - 1; });
  pruef(pos, "Zahlungen stehen nicht rechts neben der Person");
  pruef(!/undefined|null|NaN/.test(await page.locator("#ansicht").innerText()), "„undefined/null/NaN“ auf der Seite");
  pruef(await page.locator("#kopfZurueck").isVisible(), "Zurück-Knopf fehlt");
  // alle Reiter ohne Fehler, Adresse nur ersetzt
  const laenge0 = await page.evaluate(() => history.length);
  for (const r of REITER) {
    await page.click(`.akte-tabs [data-akte-reiter="${r}"]`); await page.waitForTimeout(500);
    pruef((await page.evaluate(() => location.hash)).includes(r === "uebersicht" ? "id=" : "reiter=" + r), "Reiter " + r + ": Adresse falsch");
    pruef(await page.locator(`.akte-tabs [aria-current="page"][data-akte-reiter="${r}"]`).count() === 1, "Reiter " + r + " nicht markiert");
    if (r === "nachweis") {
      await page.waitForSelector("#akteNachweis .nw-zeile", { timeout: 5000 }).catch(() => null);
      pruef(await page.locator("#akteNachweis .nw-zeile").count() > 3, "Reiter Nachweis zeigt keine Fahrstunden");
      pruef(await page.locator("#akteNwDruck").innerText() === "Nachweis erstellen", "Knopf „Nachweis erstellen“ fehlt");
      pruef(await page.locator("#akteTeil #nwTeil").count() === 1, "Teil-Nachweis-Haken nicht neben dem Knopf");
      const [popup] = await Promise.all([page.waitForEvent("popup"), page.click("#akteNwDruck")]);
      await popup.waitForLoadState();
      pruef(await popup.evaluate(() => document.querySelector("h1").textContent) === "Ausbildungsnachweis" && await popup.evaluate(() => document.querySelectorAll("tbody tr").length) > 3, "Druckbild fehlt");
      await popup.close();
    }
    if (r === "pruefungen") pruef(await page.locator("#ansicht h3:has-text('Prüfungen')").count() >= 1 && await page.locator("#ansicht h3:has-text('Theorieunterricht')").count() >= 1, "Reiter Prüfungen leer");
    if (r === "zahlungen") pruef(await page.locator("#ansicht h3:has-text('Zahlungsstand')").count() === 1 && await page.locator("#ansicht h3:has-text('Paket')").count() === 1, "Reiter Zahlungen unvollständig");
    if (r === "notizen") pruef(await page.locator("#notizBlock #nzText").count() === 1 && await page.locator("#aufgabenBlock #agText").count() === 1, "Reiter Notizen: Eingabefelder fehlen");
  }
  pruef(await page.evaluate(() => history.length) === laenge0, "Reiterwechsel legt Verlaufseinträge an");
  await page.goBack(); await page.waitForTimeout(500);
  pruef((await page.evaluate(() => location.hash)).startsWith("#schueler"), "Ein Zurück führt nicht zur Liste: " + await page.evaluate(() => location.hash));
  // Bearbeiten
  await page.click(`a.name-link >> nth=0`); await page.waitForTimeout(500);
  await page.click("#akteBearb"); await page.waitForTimeout(400);
  pruef(await page.locator("dialog[open] input[name=name]").count() === 1, "Bearbeiten öffnet das Fenster nicht");
  const neuName = "Lena Geändert";
  await page.fill("dialog[open] input[name=name]", neuName); await page.click("dialog[open] button[value=ok]"); await page.waitForTimeout(800);
  pruef(await page.locator(".akte-name").innerText() === neuName, "nach dem Speichern zeigt die Seite den alten Namen");
  pruef(!konsole.length, "Konsole: " + konsole.join(" | "));
  await ctx.close();
}

// ---------- 2. Nachweis-Knopf, auch direkt beim Aufruf; Notiz-Entwurf; unbekannte id ----------
{
  const { page, ctx, konsole } = await oeffne({});
  await page.locator(`[data-snachweis="${sid}"]`).click(); await page.waitForTimeout(600);
  pruef((await page.evaluate(() => location.hash)).includes("reiter=nachweis") && await page.locator(`.akte-tabs [aria-current="page"][data-akte-reiter="nachweis"]`).count() === 1, "Knopf Nachweis landet nicht im Reiter");
  await page.waitForSelector("#akteNachweis .nw-zeile");
  // Löschen im Reiter: gefahrene Stunde mit Frage und Grund (S1)
  const vorher = await page.locator("#akteNachweis .nw-liste").first().locator(".nw-zeile").count();
  await page.locator("#akteNachweis .nw-zeile:has(.marke-pill.gelb) [data-nwloeschen]").first().click(); await loeschFenster(page); await page.waitForTimeout(900);
  pruef(await page.locator("#akteNachweis .nw-liste").first().locator(".nw-zeile").count() === vorher - 1, "Löschen im Reiter: Zeile bleibt");
  pruef(await page.locator(".toast-undo").count() === 1, "Löschen im Reiter: kein Rückgängig");
  await page.click(".toast-undo [data-undo]"); await page.waitForTimeout(800);
  pruef(await page.locator("#akteNachweis .nw-liste").first().locator(".nw-zeile").count() === vorher, "Rückgängig im Reiter wirkt nicht");
  pruef(!/stornier/i.test(await page.locator("#akteNachweis").innerText()), "„Stornieren“ im Reiter");
  // Notiz-Entwurf übersteht das Neuladen
  await page.click('.akte-tabs [data-akte-reiter="notizen"]'); await page.waitForTimeout(400);
  await page.fill("#nzText", "Entwurf für den Fahrlehrer");
  await page.evaluate(() => ladeDaten()); await page.waitForTimeout(1200);
  pruef(await page.inputValue("#nzText") === "Entwurf für den Fahrlehrer", "Notiz-Entwurf nach dem Neuladen weg");
  await page.evaluate(() => { document.activeElement.blur(); }); await page.waitForTimeout(100);
  await page.fill("#nzText", ""); await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(600);
  // Fokus in einem Feld ohne Text: auch nicht neu aufbauen
  await page.focus("#agDatum");
  await page.evaluate(() => { window.__marke = document.querySelector("#agDatum"); return ladeDaten(); }); await page.waitForTimeout(1000);
  pruef(await page.evaluate(() => window.__marke === document.querySelector("#agDatum")), "Seite wird neu aufgebaut, obwohl der Cursor im Feld steht");
  await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(500);
  pruef(await page.evaluate(() => window.__marke !== document.querySelector("#agDatum")), "übersprungenes Neuzeichnen wird nicht nachgeholt");
  // unbekannte id
  await page.evaluate(() => { location.hash = "akte?id=gibt-es-nicht"; }); await page.waitForTimeout(500);
  pruef(await page.locator(".leer:has-text('Schüler nicht gefunden')").count() === 1 && await page.locator("a[href='#schueler']:has-text('Zur Schülerliste')").count() === 1, "unbekannte id: kein Hinweis");
  pruef(!konsole.length, "Konsole 2: " + konsole.join(" | "));
  await ctx.close();
}

// ---------- 2b. Reparaturrunde (Prüf-Team): Doppelklick, Haken, Entwurf, Mail-Blöcke, Schüler-Wechsel, Frische, Übersicht ----------
{
  const { page, ctx, konsole } = await oeffne({});
  const ids = await page.evaluate(() => { const z = {}; for (const t of window.__FAKE.tabellen.kalender_termine) if (t.schueler_id && t.datum < KR.todayISO()) z[t.schueler_id] = (z[t.schueler_id] || 0) + 1; return Object.entries(z).sort((a, b) => b[1] - a[1]).map((e) => e[0]); });
  const sidB = ids.find((i) => i !== sid);
  const gehe = async (h) => { await page.evaluate((h) => { location.hash = h; }, h); await page.waitForTimeout(600); };
  // B1 Doppelklick löscht genau eine Stunde
  await gehe(`akte?id=${sid}&reiter=nachweis`);
  await page.waitForSelector("#akteNachweis .nw-zeile");
  const n0 = await page.locator("#akteNachweis .nw-liste").first().locator(".nw-zeile").count();
  await page.locator("#akteNachweis .nw-zeile:has(.marke-pill.gelb) [data-nwloeschen]").first().dblclick({ delay: 20 }); await page.waitForTimeout(300);
  pruef(await page.locator("dialog[open]").count() === 1, "B1: Doppelklick öffnet nicht genau ein Fenster");
  await loeschFenster(page, true); await page.waitForTimeout(1200);
  pruef(await page.locator("#akteNachweis .nw-liste").first().locator(".nw-zeile").count() === n0 - 1, "B1: Doppelklick löscht nicht genau eine Stunde");
  await page.click(".toast-undo [data-undo]"); await page.waitForTimeout(800);
  // B2 Haken Teil-Nachweis bleibt
  await page.check("#akteTeil #nwTeil");
  await page.evaluate(() => ladeDaten()); await page.waitForTimeout(1200);
  pruef(await page.isChecked("#akteTeil #nwTeil"), "B2: Haken Teil-Nachweis springt nach dem Neuladen zurück");
  await page.waitForTimeout(600);
  await page.locator("#akteNachweis .nw-zeile:has(.marke-pill.gelb) [data-nwloeschen]").first().click(); await loeschFenster(page); await page.waitForTimeout(1000);
  pruef(await page.isChecked("#akteTeil #nwTeil"), "B2: Haken springt nach dem Löschen zurück");
  await page.click(".toast-undo [data-undo]"); await page.waitForTimeout(800);
  const [popup] = await Promise.all([page.waitForEvent("popup"), page.click("#akteNwDruck")]); await popup.waitForLoadState();
  pruef(await popup.evaluate(() => document.querySelector("h1").textContent.includes("Teil-Nachweis")), "B2: Druck ohne Teil-Nachweis trotz Haken");
  await popup.close();
  // D3 „Nachweis erstellen“ wartet auf die frische Ladung
  await page.evaluate(() => { const o = window.nwLaden; window.nwLaden = (s) => new Promise((r) => setTimeout(() => o(s).then(r), 1500)); window.__nwAlt = o; NW.merk = Date.now() + 5; });
  await page.evaluate(() => zeichne()); await page.waitForTimeout(300);
  pruef(await page.locator("#akteNwDruck").isDisabled(), "D3: Knopf „Nachweis erstellen“ nicht gesperrt, solange die frische Ladung fehlt");
  await page.waitForTimeout(2200);
  pruef(!(await page.locator("#akteNwDruck").isDisabled()), "D3: Knopf bleibt gesperrt");
  // D2 Wechsel A → B bei langsamer Ladung von A
  await page.evaluate(([a]) => { NW.stand = {}; const o = window.__nwAlt; window.nwLaden = (s) => s === a ? new Promise((r) => setTimeout(() => o(s).then(r), 1500)) : o(s); NW.merk = Date.now() + 5; }, [sid]);
  await gehe(`akte?id=${sid}&reiter=nachweis`);
  await gehe(`akte?id=${sidB}&reiter=nachweis`); await page.waitForTimeout(2500);
  const fremd = await page.evaluate((b) => { const z = document.querySelector("#akteNachweis"); const ids = [...z.querySelectorAll("[data-nwloeschen]")].map((x) => x.dataset.nwloeschen); const t = window.__FAKE.tabellen.kalender_termine; return { sid: z.dataset.sid, fremd: ids.filter((i) => (t.find((x) => x.id === i) || {}).schueler_id !== b).length, n: ids.length }; }, sidB);
  pruef(fremd.sid === sidB && fremd.fremd === 0 && fremd.n > 0, "D2: Nachweis des anderen Schülers landet auf der Seite: " + JSON.stringify(fremd));
  await page.evaluate(() => { window.nwLaden = window.__nwAlt; });
  // D6 gemerkter Stand wird bei anderer Person/Fahrschule geleert
  const d6 = await page.evaluate(() => { const k = Object.keys(NW.stand).length; const alt = S.user; S.user = { id: "anderer" }; nwPruefeSchluessel(); const n = Object.keys(NW.stand).length; S.user = alt; nwPruefeSchluessel(); return [k, n]; });
  pruef(d6[0] > 0 && d6[1] === 0, "D6: Stand bleibt beim Personwechsel: " + JSON.stringify(d6));
  // B3 Entwurf: Reiter, Zurück, Menü fragen
  await gehe("schueler"); await gehe(`akte?id=${sid}&reiter=notizen`);
  await page.fill("#nzText", "Mein Entwurf");
  await page.click('.akte-tabs [data-akte-reiter="uebersicht"]'); await page.waitForTimeout(400);
  pruef(await page.locator("dialog[open] h2:has-text('Eingaben verwerfen?')").count() === 1, "B3: Reiterwechsel fragt nicht");
  await page.click("dialog[open] footer button:has-text('Weiter bearbeiten')"); await page.waitForTimeout(400);
  pruef(await page.inputValue("#nzText") === "Mein Entwurf" && (await page.evaluate(() => location.hash)).includes("reiter=notizen"), "B3: Entwurf nach „Weiter bearbeiten“ weg");
  await page.click("#kopfZurueck"); await page.waitForTimeout(400);
  pruef(await page.locator("dialog[open] h2:has-text('Eingaben verwerfen?')").count() === 1, "B3: ‹ Zurück fragt nicht");
  await page.click("dialog[open] footer button:has-text('Weiter bearbeiten')"); await page.waitForTimeout(400);
  await page.click('#nav a[href="#kalender"]'); await page.waitForTimeout(400);
  pruef(await page.locator("dialog[open] h2:has-text('Eingaben verwerfen?')").count() === 1, "B3: Menüklick fragt nicht");
  await page.click("dialog[open] footer button:has-text('Ja, verwerfen')"); await page.waitForTimeout(600);
  pruef((await page.evaluate(() => location.hash)).startsWith("#kalender"), "B3: nach „Ja, verwerfen“ kein Wechsel");
  // Browser-Zurück: Text wird gerettet und kommt wieder
  await gehe(`akte?id=${sid}&reiter=notizen`); await page.fill("#nzText", "Gerettet");
  await page.goBack(); await page.waitForTimeout(500); await page.goForward(); await page.waitForTimeout(700);
  pruef(await page.evaluate(() => (document.querySelector("#nzText") || {}).value) === "Gerettet", "B3: Entwurf nach Browser-Zurück und Vor weg");
  await page.fill("#nzText", "");
  // B4 Mail-Blöcke nur einmal
  await gehe(`akte?id=${sid}&reiter=zahlungen`);
  const vor = await page.locator("#ansicht #zmBlock").count();
  await page.click("#akteBearb"); await page.waitForTimeout(600);
  const blk = await page.evaluate((s) => ({ alle: document.querySelectorAll("#zmBlock").length, imFenster: document.querySelectorAll("dialog[open] #zmBlock").length, gefunden: !!zmFinde(s) && !!zmFinde(s).closest("dialog[open]"), seite: document.querySelectorAll("#ansicht #zmBlock").length }), sid);
  pruef(vor >= 1 && blk.seite === 0 && blk.alle <= 1 && (blk.imFenster === 0 || blk.gefunden), "B4: Mail-Block doppelt: " + JSON.stringify([vor, blk]));
  await page.click("dialog[open] [data-schliessen] >> nth=0"); await page.waitForTimeout(600);
  pruef(await page.locator("#ansicht #zmBlock").count() >= 1, "B4: Mail-Block kommt nach dem Schließen nicht zurück");
  // M1, M2, K2
  await gehe(`akte?id=${sid}`);
  pruef(await page.locator(".akte-karte:has(h3:has-text('Ausbildungsstand')) .nw-kacheln").count() === 1 && await page.locator("a:has-text('Zum Ausbildungsnachweis')").count() === 1, "M1: Ausbildungsstand ohne Nachweis-Kacheln");
  const dts = await page.locator(".akte-dl dt").allInnerTexts();
  pruef(!dts.includes("Sehhilfe") && !dts.includes("Vorbesitz") && !dts.includes("Bewerbernummer (Rücklaufnummer)"), "M2: leere Zusatzfelder stehen noch da: " + dts.join(", "));
  pruef(await page.locator(".akte-dl dd:has-text('nicht eingetragen')").count() >= 1 && await page.locator(".akte-weg").count() === 0, "M2/M4: „nicht eingetragen“ fehlt oder Brotkrume noch da");
  pruef(await page.locator("#akteAk #akZugangKnopf").count() === 1, "K2: Akademie-Zugang fehlt");
  // R1: Haken Teil-Nachweis genau einmal im Dokument, auch nach Löschen und Rückgängig (Seite und Fenster)
  await gehe(`akte?id=${sid}&reiter=nachweis`); await page.waitForSelector("#akteNachweis .nw-zeile"); await page.waitForTimeout(500);
  await page.locator("#akteNachweis .nw-zeile:has(.marke-pill.gelb) [data-nwloeschen]").first().click(); await loeschFenster(page); await page.waitForTimeout(1200);
  pruef(await page.locator("#nwTeil").count() === 1, "R1: nach Löschen " + await page.locator("#nwTeil").count() + " × Haken Teil-Nachweis");
  await page.click(".toast-undo [data-undo]"); await page.waitForTimeout(1200);
  pruef(await page.locator("#nwTeil").count() === 1, "R1: nach Rückgängig " + await page.locator("#nwTeil").count() + " × Haken Teil-Nachweis");
  await page.evaluate((s) => nachweisDialog(s), sid); await page.waitForSelector("dialog[open] .nw-kacheln");
  await page.locator("dialog[open] .nw-zeile:has(.marke-pill.gelb) [data-nwloeschen]").first().click(); await loeschFenster(page); await page.waitForTimeout(1200);
  pruef(await page.locator("dialog[open] #nwTeil").count() === 1, "R1: im Fenster nach Löschen nicht genau ein Haken");
  await page.click(".toast-undo [data-undo]"); await page.waitForTimeout(1000);
  await page.click("dialog[open] [data-schliessen] >> nth=0"); await page.waitForTimeout(500);
  // R2: neue unterschriebene Stunden von außen, ladeDaten(): Übersicht zeigt dieselben Zahlen wie der Nachweis
  await gehe(`akte?id=${sid}`); await page.waitForSelector(".akte-karte .nw-kacheln");
  const unterschr = () => page.locator(".akte-karte .nw-kachel:has-text('Unterschriften') b").innerText();
  const vorher = await unterschr();
  await page.evaluate((s) => { const t = window.__FAKE.tabellen.kalender_termine, q = t.find((x) => x.schueler_id === s && x.payload && x.payload.signed); for (let i = 0; i < 3; i++) t.push(Object.assign(JSON.parse(JSON.stringify(q)), { id: "r2-" + i, datum: KR.addDaysISO(KR.todayISO(), -60 - i) })); }, sid);
  await page.evaluate(() => ladeDaten()); await page.waitForTimeout(500);
  await gehe("schueler"); await gehe(`akte?id=${sid}`); await page.waitForTimeout(1500);
  const nachher = await unterschr();
  pruef(vorher !== nachher && Number(nachher.split("/")[0]) === Number(vorher.split("/")[0]) + 3, "R2: Übersicht zeigt alte Zahlen " + vorher + " → " + nachher);
  await gehe(`akte?id=${sid}&reiter=nachweis`); await page.waitForSelector("#akteNachweis .nw-kacheln");
  pruef((await page.locator("#akteNachweis .nw-kachel:has-text('Unterschriften') b").innerText()) === nachher, "R2: Übersicht und Nachweis-Reiter zeigen verschiedene Zahlen");
  // R3 (Richter): stilles Nachladen schlägt fehl → keine Endlosschleife (höchstens 2 Versuche in 3 s), Kacheln bleiben
  await gehe(`akte?id=${sid}`); await page.waitForSelector(".akte-karte .nw-kacheln");
  await page.evaluate(() => { window.__r3 = 0; window.__r3Echt = nwLadenGeteilt; window.nwLadenGeteilt = async () => { window.__r3++; await new Promise((r) => setTimeout(r, 20)); return { fehler: "Netz weg" }; }; });
  await page.evaluate(() => ladeDaten()); await page.waitForTimeout(3000);
  const r3 = await page.evaluate(() => ({ n: window.__r3, kacheln: document.querySelectorAll(".akte-karte .nw-kacheln").length }));
  await page.evaluate(() => { window.nwLadenGeteilt = window.__r3Echt; });
  pruef(r3.n >= 1 && r3.n <= 2 && r3.kacheln === 1, "R3: Endlos-Nachladen nach Fehler oder Kacheln weg " + JSON.stringify(r3));
  // Entwurf gehört der Person: anderer Schlüssel verwirft ihn
  await page.evaluate((s) => { AKTE_ENTWURF[s] = { nz: "fremd", ag: "", wer: "andere|person" }; }, sid);
  await gehe(`akte?id=${sid}&reiter=notizen`);
  pruef(await page.inputValue("#nzText") === "", "Entwurf einer anderen Person wird gezeigt");
  pruef(!konsole.length, "Konsole 2b: " + konsole.join(" | "));
  await ctx.close();
}
// M3 Handy: Reiter eine Zeile, Zahlungen gleich nach den persönlichen Angaben
{
  const { page, ctx } = await oeffne({ breite: 412, hoehe: 915 });
  await page.evaluate((s) => { location.hash = "akte?id=" + s; }, sid); await page.waitForTimeout(700);
  const m = await page.evaluate(() => { const tops = [...document.querySelectorAll(".akte-tabs .tab")].map((t) => Math.round(t.getBoundingClientRect().top)); const k = document.querySelectorAll(".akte-haupt > .akte-karte"); const z = document.querySelector("aside.akte-zahlung").getBoundingClientRect(); return { eine: new Set(tops).size === 1, seite: document.documentElement.scrollWidth <= innerWidth, nachErster: z.top >= k[0].getBoundingClientRect().bottom - 1 && z.top < k[1].getBoundingClientRect().top }; });
  pruef(m.eine && m.seite && m.nachErster, "M3: Handy-Aufbau falsch " + JSON.stringify(m));
  await ctx.close();
}

// ---------- 3. Breiten, hell und dunkel: nichts wischbar, nichts verdeckt ----------
for (const dunkel of [false, true]) for (const breite of [1280, 1024, 412]) {
  const { page, ctx, konsole } = await oeffne({ breite, hoehe: breite > 500 ? 860 : 915, dunkel });
  if (breite === 412) { // Handy: Die ganze Zeile öffnet die Akte, gut antippbar, eine Zeile je Schüler
    const zeile = page.locator(`#sListe a.h-kontakt[href="#akte?id=${sid}"]`);
    pruef(await zeile.count() === 1, "412 px: Schüler steht nicht genau einmal in der Liste");
    const h = await zeile.evaluate((a) => a.getBoundingClientRect().height);
    pruef(h >= 44, "412 px: Zeile in der Liste nur " + h + " px hoch");
    await zeile.click(); await page.waitForTimeout(500);
    pruef(await page.evaluate(() => location.hash) === "#akte?id=" + sid && await page.locator(".akte-tabs").count() === 1, "412 px: Tipp auf die Zeile öffnet die Akte nicht");
  }
  await page.evaluate((s) => { location.hash = "akte?id=" + s; }, sid); await page.waitForTimeout(500);
  for (const r of REITER) {
    await page.evaluate(([s, r]) => { history.replaceState(null, "", "#akte?id=" + s + "&reiter=" + r); zeichne(); }, [sid, r]); await page.waitForTimeout(r === "nachweis" ? 900 : 350);
    const m = await page.evaluate(() => {
      const kasten = (e) => e.closest(".tabellen-kasten, .akte-tabs");
      const seite = document.documentElement.scrollWidth, fenster = innerWidth;
      const zu = [...document.querySelectorAll("#ansicht *")].filter((e) => e.offsetParent && !kasten(e) && e.getBoundingClientRect().right > fenster + 1).slice(0, 3).map((e) => e.tagName + "." + e.className);
      const klein = [...document.querySelectorAll("#ansicht .tab, #ansicht .akte-aktionen .knopf")].filter((e) => e.getBoundingClientRect().height < 43).map((e) => e.textContent.trim());
      const knoepfe = [...document.querySelectorAll("#ansicht button, #ansicht a.knopf, #ansicht .tab")].filter((b) => b.offsetParent && !(b.closest("details") && !b.closest("details").open && !b.closest("summary"))).map((b) => { const q = b.getBoundingClientRect(); if (q.width === 0 || q.bottom < 0 || q.top > innerHeight * 3) return null; const mx = q.left + q.width / 2; if (mx < 0 || mx > innerWidth - 1) return null; const my = q.top + q.height / 2; if (my < 0 || my > innerHeight) return null; const z = document.elementFromPoint(mx, my); return z && (z === b || b.contains(z) || z.contains(b)) ? null : b.textContent.trim().slice(0, 20); }).filter(Boolean);
      return { seite, fenster, zu, klein, knoepfe };
    });
    const tag = `${breite} px ${dunkel ? "dunkel" : "hell"} ${r}`;
    pruef(m.seite <= m.fenster, tag + ": Seite wischt seitlich " + JSON.stringify(m));
    pruef(!m.zu.length, tag + ": Inhalt ragt hinaus " + m.zu.join(", "));
    pruef(!m.klein.length, tag + ": zu kleine Tippflächen " + m.klein.join(", "));
    pruef(!m.knoepfe.length, tag + ": verdeckt " + m.knoepfe.join(", "));
    if (FOTOS && r === "uebersicht" && !(dunkel && breite === 1024)) { await page.evaluate(() => window.scrollTo(0, 0)); await page.screenshot({ path: join(FOTOS, `akte-${breite}-${dunkel ? "dunkel" : "hell"}.png`), fullPage: breite < 500 }); }
    if (FOTOS && r === "nachweis" && breite === 1280 && !dunkel) await page.screenshot({ path: join(FOTOS, "akte-nachweis-1280.png"), fullPage: false });
  }
  pruef(!konsole.length, `Konsole ${breite} ${dunkel}: ` + konsole.join(" | "));
  await ctx.close();
}

await browser.close(); server.close();
console.log(`Schüler-Akte: ${ok} Prüfungen bestanden, ${probleme} Fehler`);
process.exit(probleme ? 1 : 0);
