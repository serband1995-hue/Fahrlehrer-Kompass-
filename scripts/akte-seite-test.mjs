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


const REITER = ["uebersicht", "nachweis", "pruefungen", "zahlungen", "notizen"];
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
  // Löschen im Reiter wirkt direkt
  const vorher = await page.locator("#akteNachweis .nw-liste").first().locator(".nw-zeile").count();
  await page.locator("#akteNachweis .nw-zeile:has(.marke-pill.gelb) [data-nwloeschen]").first().click(); await page.waitForTimeout(900);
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

// ---------- 3. Breiten, hell und dunkel: nichts wischbar, nichts verdeckt ----------
for (const dunkel of [false, true]) for (const breite of [1280, 1024, 412]) {
  const { page, ctx, konsole } = await oeffne({ breite, hoehe: breite > 500 ? 860 : 915, dunkel });
  if (breite === 412) { // Name in der Liste gut antippbar
    const h = await page.locator(`tr:has([data-sbearb="${sid}"]) a.name-link`).evaluate((a) => a.getBoundingClientRect().height);
    pruef(h >= 44, "412 px: Name-Link nur " + h + " px hoch");
  }
  await page.evaluate((s) => { location.hash = "akte?id=" + s; }, sid); await page.waitForTimeout(500);
  for (const r of REITER) {
    await page.evaluate(([s, r]) => { history.replaceState(null, "", "#akte?id=" + s + "&reiter=" + r); zeichne(); }, [sid, r]); await page.waitForTimeout(r === "nachweis" ? 900 : 350);
    const m = await page.evaluate(() => {
      const kasten = (e) => e.closest(".tabellen-kasten");
      const seite = document.documentElement.scrollWidth, fenster = innerWidth;
      const zu = [...document.querySelectorAll("#ansicht *")].filter((e) => e.offsetParent && !kasten(e) && e.getBoundingClientRect().right > fenster + 1).slice(0, 3).map((e) => e.tagName + "." + e.className);
      const klein = [...document.querySelectorAll("#ansicht .tab, #ansicht .akte-aktionen .knopf")].filter((e) => e.getBoundingClientRect().height < 43).map((e) => e.textContent.trim());
      const knoepfe = [...document.querySelectorAll("#ansicht button, #ansicht a.knopf, #ansicht .tab")].filter((b) => b.offsetParent).map((b) => { const q = b.getBoundingClientRect(); if (q.width === 0 || q.bottom < 0 || q.top > innerHeight * 3) return null; const mx = Math.min(Math.max(q.left + q.width / 2, 0), innerWidth - 1); const my = q.top + q.height / 2; if (my < 0 || my > innerHeight) return null; const z = document.elementFromPoint(mx, my); return z && (z === b || b.contains(z) || z.contains(b)) ? null : b.textContent.trim().slice(0, 20); }).filter(Boolean);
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
