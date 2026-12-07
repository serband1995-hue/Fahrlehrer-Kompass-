// Test Werkstatt 11 Schritt 2: Büro-Seite „Einstellungen“ nach Themen (buero-einstellungen.js), erfundene Daten, keine Datenbank.
//   E1 Punkt in der Leiste (ganz unten, alle drei Rollen)   E2 Themen in der Reihenfolge, Hash ?thema=
//   E3 Fremdthema über die Warteliste (vor dem Laden und danach per push, gleiche id ersetzt)   E4 Rollen-Filter
//   E5 verlassen() false → Rückfrage (Klick und Hash/Zurück)   E6 Zahlungsdaten-Formular erscheint und speichert wie vorher
//   E7 Hinweis auf der Fristen-Seite   E8 UE pro Woche und Reaktivierung speichern wie vorher (nur Super-Admin)
//   E13 Werte je Fahrschule (Sonderfahrt, Papierkorb, Rückgängig) speichern/Grenzen/Standard/Rollen   E14 Zurück-Taste nach F5, ohne neuen Verlaufseintrag
//   E9 Animation nur beim Themenwechsel   E10 Handy 360/412   E11 dunkel   E12 keine Konsolenfehler
// Aufruf: NODE_PATH=$(npm root -g) node scripts/einstellungen-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { bauDaten } = require("../buero-vorfuehrung.js");
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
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
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let ok = 0, bad = 0;
function pruefe(id, text, f) {
  const fl = f === true || f == null ? [] : [].concat(f);
  if (!fl.length) { ok++; console.log(`ok  ${id} ${text}`); } else { bad++; console.log(`FEHLER  ${id} ${text}: ${fl.join(" · ")}`); }
}
const warte = (p, ms = 300) => p.waitForTimeout(ms);
async function oeffne({ hash = "#einstellungen", breite = 1366, hoehe = 900, nutzer = "ad-1", vorher = "", dunkel = false } = {}) {
  const daten = bauDaten(new Date().toISOString().slice(0, 10));
  const session = { user: { id: nutzer, email: nutzer + "@example.org" } };
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: dunkel ? "dark" : "light" });
  const page = await ctx.newPage();
  ctx.setDefaultTimeout(8000);
  const konsole = [];
  page.on("console", (m) => { if (m.type() === "error") konsole.push(m.text()); });
  page.on("pageerror", (e) => konsole.push(String(e)));
  page.on("dialog", (d) => { konsole.push("echtes Browser-Fenster: " + d.type()); d.dismiss().catch(() => {}); });
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  if (vorher) await page.addInitScript(vorher);
  await page.addInitScript(([d, s]) => { window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: s }; }, [daten, session]);
  await page.goto(basis + "buero.html" + hash);
  await warte(page, 800);
  // Gemeinsamer Büro-Zugang: wer bedient? (wie in zahlungsmail-test.mjs)
  if (await page.$("#wer:not([hidden])")) {
    await page.click('#werListe button:has-text("Paula Muster")');
    await page.keyboard.type("7352", { delay: 20 });
    await warte(page, 500);
  }
  return { page, ctx, konsole };
}
const themenListe = (page) => page.$$eval(".es-thema", (l) => l.map((a) => a.textContent.trim()));
const aktivesThema = (page) => page.$$eval('.es-thema[aria-current="page"]', (l) => l.map((a) => a.dataset.esThema).join(","));
const setzeHash = async (page, h) => { await page.evaluate((x) => { location.hash = x; }, h); await warte(page, 400); };
const konfig = (page) => page.evaluate(() => window.__FAKE.tabellen.fahrschulen.find((f) => f.id === "fs-test-1").konfiguration);
const SOLL = ["Fahrschule", "Preise & Pakete", "Zahlungen & Mails", "Belege & Quittungen", "Punktesystem", "Fristen", "Nachrichten-Vorlagen", "Fahrstunden & Kalender", "Löschen & Rückgängig", "Team & Zugänge", "Sicherheit (PIN)", "Backups", "Darstellung & Start"];

try {
  // E1 Leiste
  for (const nutzer of ["ad-1", "bu-1", "sa-1"]) {
    const { page, ctx, konsole } = await oeffne({ nutzer, hash: "#heute" });
    const p = await page.$$eval("#nav .nav-punkt", (l) => l.map((a) => [a.getAttribute("href"), !!a.querySelector("svg"), !!a.closest(".nav-neben")]));
    const letzter = p[p.length - 1], vorletzter = p[p.length - 2];
    pruefe("E1 " + nutzer, "Punkt „Einstellungen“ mit Symbol ganz unten im kleinen Teil, nach Neuigkeiten", letzter[0] === "#einstellungen" && letzter[1] && letzter[2] && vorletzter[0] === "#neuigkeiten" ? null : JSON.stringify(p.slice(-3)));
    if (nutzer === "ad-1") {
      const r = await page.evaluate(() => { const n = document.querySelector("#nav").getBoundingClientRect(), f = document.querySelector(".seite-fuss").getBoundingClientRect(); return [n.bottom, f.top]; });
      pruefe("E1b", "Leiste und Fußzeile überlappen nicht (1366x900)", r[0] <= r[1] + 1 ? null : JSON.stringify(r));
      await page.click('#nav a[href="#einstellungen"]'); await warte(page, 400);
      pruefe("E1c", "Klick öffnet die Seite, Titel „Einstellungen“, Punkt markiert", (await page.textContent("#titel")) === "Einstellungen" && (await page.$$eval('#nav .nav-punkt[aria-current="page"]', (l) => l.map((a) => a.getAttribute("href")).join())) === "#einstellungen" ? null : await page.textContent("#titel"));
    }
    pruefe("E12 " + nutzer, "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }

  // E2 Themenliste, Hash
  {
    const { page, ctx, konsole } = await oeffne();
    const l = await themenListe(page);
    pruefe("E2a", "Themen in der Reihenfolge 10–90 (mit „Fristen“ und „Nachrichten-Vorlagen“ von W15b)", l.join(" / ") === SOLL.join(" / ") ? null : l.join(" / "));
    pruefe("E2b", "ohne ?thema= ist das erste Thema offen (Fahrschule)", (await aktivesThema(page)) === "fahrschule" && (await page.locator("#esBox .es-abschnitt").first().innerText()) === "Fahrschule" ? null : await aktivesThema(page));
    await page.click('.es-thema[data-es-thema="team"]'); await warte(page, 350);
    pruefe("E2c", "Klick auf ein Thema: Adresse #einstellungen?thema=team, Thema markiert, Inhalt gewechselt", (await page.evaluate(() => location.hash)) === "#einstellungen?thema=team" && (await aktivesThema(page)) === "team" && /Fahrlehrer & Büro/.test(await page.locator("#esBox").innerText()) ? null : await page.evaluate(() => location.hash));
    await page.goBack(); await warte(page, 400);
    pruefe("E2d", "Zurück-Taste führt zum vorigen Thema", (await aktivesThema(page)) === "fahrschule" ? null : await aktivesThema(page));
    await page.goForward(); await warte(page, 400);
    pruefe("E2e", "Vor-Taste wieder zu „Team“", (await aktivesThema(page)) === "team" ? null : await aktivesThema(page));
    await ctx.close();
    const b = await oeffne({ hash: "#einstellungen?thema=sicherheit" });
    pruefe("E2f", "Seite direkt mit ?thema=sicherheit geöffnet", (await aktivesThema(b.page)) === "sicherheit" ? null : await aktivesThema(b.page));
    await setzeHash(b.page, "#einstellungen?thema=gibtesnicht");
    pruefe("E2g", "unbekanntes Thema: erstes Thema, kein Fehler", (await aktivesThema(b.page)) === "fahrschule" && !b.konsole.length ? null : b.konsole);
    // alle Themen öffnen, keines leer, Platzhalter nennt „kommt bald“
    const leer = [];
    for (const id of ["fahrschule", "preise", "zahlungen", "fristen", "vorlagen", "kalender", "team", "sicherheit", "backups", "darstellung"]) {
      await setzeHash(b.page, "#einstellungen?thema=" + id);
      const t = (await b.page.locator("#esBox").innerText()).trim();
      if (t.length < 15 || (await aktivesThema(b.page)) !== id) leer.push(id);
    }
    pruefe("E2h", "jedes Thema zeigt etwas", leer.length ? leer : null);
    await setzeHash(b.page, "#einstellungen?thema=vorlagen");
    pruefe("E2i", "Thema „Nachrichten-Vorlagen“ (W15 PR 3): echte Liste mit 9 Vorlagen statt „Hier kommt bald …“", !/Hier kommt bald/.test(await b.page.locator("#esBox").innerText()) && (await b.page.locator("#esBox [data-esv-art]").count()) === 9 ? null : "Platzhalter oder keine 9 Vorlagen");
    pruefe("E12b", "keine Konsolenfehler", b.konsole.length ? b.konsole : null);
    await b.ctx.close();
  }

  // E3 Fremdthema über die Warteliste
  {
    const vorher = `window.BUERO_EINSTELLUNGEN_THEMEN = [{ id: "fremd1", titel: "Vor dem Laden", reihenfolge: 15, render(el) { el.innerHTML = '<h2 class="es-abschnitt">Vor</h2><div class="es-zeile"><div class="es-name">Zeile eins<div class="es-hinweis">kleiner Hinweis</div></div><span class="es-neu">neu</span><label class="es-wert"><input type="number" value="5"><span class="es-einheit">Tage</span></label></div>'; } }];`;
    const { page, ctx, konsole } = await oeffne({ vorher, hash: "#einstellungen?thema=fremd1" });
    let l = await themenListe(page);
    pruefe("E3a", "Thema, das VOR dem Laden angemeldet wurde, steht zwischen Fahrschule und Preise und ist offen", l[1] === "Vor dem Laden" && (await aktivesThema(page)) === "fremd1" && (await page.locator("#esBox .es-zeile .es-wert input").count()) === 1 ? null : l.join(" / "));
    await page.evaluate(() => window.BUERO_EINSTELLUNGEN_THEMEN.push({ id: "fremd2", titel: "Nach dem Laden", reihenfolge: 45, render(el) { el.innerHTML = '<p>nachher da</p>'; } }));
    await warte(page, 150);
    l = await themenListe(page);
    pruefe("E3b", "Thema, das NACH dem Laden per push kommt, erscheint sofort in der Liste an der richtigen Stelle (45: nach Fristen, vor Vorlagen)", l.indexOf("Nach dem Laden") === l.indexOf("Fristen") + 1 && l.indexOf("Nach dem Laden") + 1 === l.indexOf("Nachrichten-Vorlagen") ? null : l.join(" / "));
    pruefe("E3c", "das offene Thema bleibt offen", (await aktivesThema(page)) === "fremd1" ? null : await aktivesThema(page));
    await page.click('.es-thema[data-es-thema="fremd2"]'); await warte(page, 300);
    pruefe("E3d", "nachträgliches Thema lässt sich öffnen", /nachher da/.test(await page.locator("#esBox").innerText()) ? null : await page.locator("#esBox").innerText());
    await page.evaluate(() => window.BUERO_EINSTELLUNGEN_THEMEN.push({ id: "vorlagen", titel: "Vorlagen echt", reihenfolge: 50, render(el) { el.innerHTML = '<p>echte Vorlagen</p>'; } }));
    await warte(page, 150);
    l = await themenListe(page);
    pruefe("E3e", "gleiche id (vorlagen) ersetzt den Platzhalter, nicht doppelt", l.includes("Vorlagen echt") && !l.includes("Nachrichten-Vorlagen") && l.filter((x) => /Vorlagen/.test(x)).length === 1 ? null : l.join(" / "));
    // Thema aus der Adresse, das erst später kommt
    await setzeHash(page, "#einstellungen?thema=spaet");
    await page.evaluate(() => window.BUERO_EINSTELLUNGEN_THEMEN.push({ id: "spaet", titel: "Spät", reihenfolge: 99, render(el) { el.innerHTML = '<p>spät da</p>'; } }));
    await warte(page, 300);
    pruefe("E3f", "Adresse nannte ein Thema, das erst später angemeldet wird: es öffnet sich dann", (await aktivesThema(page)) === "spaet" ? null : await aktivesThema(page));
    // Der Rahmen stürzt nicht, wenn ein Thema kaputt ist
    pruefe("E3g", "Layout des Fremdthemas: Name links, Wert rechts in einer Linie, Wert ≥ 44 px hoch", await (async () => { await setzeHash(page, "#einstellungen?thema=fremd1"); const r = await page.evaluate(() => { const z = document.querySelector("#esBox .es-zeile"), n = z.querySelector(".es-name").getBoundingClientRect(), w = z.querySelector(".es-wert").getBoundingClientRect(); return [n.right <= w.left + 1, Math.abs((n.top + n.height / 2) - (w.top + w.height / 2)) < 30, w.height >= 44]; }); return r.every(Boolean) ? null : JSON.stringify(r); })());
    pruefe("E12c", "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }

  // E4 Rollen-Filter
  {
    const vorher = `window.BUERO_EINSTELLUNGEN_THEMEN = [
      { id: "nur-super", titel: "Nur Super", reihenfolge: 12, rollen: ["superadmin"], render(el) { el.innerHTML = "<p>s</p>"; } },
      { id: "nur-buero", titel: "Nur Büro", reihenfolge: 13, rollen: ["buero"], render(el) { el.innerHTML = "<p>b</p>"; } },
      { id: "leitung-super", titel: "Leitung und Super", reihenfolge: 14, rollen: ["leitung", "superadmin"], render(el) { el.innerHTML = "<p>ls</p>"; } }];`;
    const erg = {};
    for (const [nutzer, name] of [["ad-1", "leitung"], ["bu-1", "buero"], ["sa-1", "super"]]) {
      const { page, ctx } = await oeffne({ vorher, nutzer });
      erg[name] = (await themenListe(page)).filter((t) => /Nur|Leitung/.test(t)).join(" / ");
      await ctx.close();
    }
    pruefe("E4", "Rollen-Filter: Leitung / Büro / Super-Admin sehen nur ihre Themen", erg.leitung === "Leitung und Super" && erg.buero === "Nur Büro" && erg.super === "Nur Super / Leitung und Super" ? null : JSON.stringify(erg));
    // ctx: rolle und Hinweiszeile
    const v2 = `window.BUERO_EINSTELLUNGEN_THEMEN = [{ id: "ctx", titel: "Kontext", reihenfolge: 5, render(el, ctx) { window.__CTX = { rolle: ctx.rolle, fs: ctx.fahrschuleId, sb: typeof ctx.sb.from, darf: ctx.darfSchreiben, m: typeof ctx.meldung }; el.innerHTML = '<button type="button" id="mk">ok</button><button type="button" id="mf">fehler</button><button type="button" id="mi">info</button>'; el.querySelector("#mk").onclick = () => ctx.meldung("Alles gut", "ok"); el.querySelector("#mf").onclick = () => ctx.meldung("Schief", "fehler"); el.querySelector("#mi").onclick = () => ctx.meldung("Zur Info", "info"); } }];`;
    const { page, ctx, konsole } = await oeffne({ vorher: v2, hash: "#einstellungen?thema=ctx", nutzer: "bu-1" });
    const c = await page.evaluate(() => window.__CTX);
    pruefe("E4b", "ctx: rolle, fahrschuleId, sb, darfSchreiben, meldung", c && c.rolle === "buero" && c.fs === "fs-test-1" && c.sb === "function" && c.darf === true && c.m === "function" ? null : JSON.stringify(c));
    const arten = [];
    for (const [id, art] of [["mk", "ok"], ["mf", "fehler"], ["mi", "info"]]) { await page.click("#" + id); arten.push(await page.evaluate((a) => { const m = document.getElementById("esMeldung"); return !m.hidden && m.classList.contains(a) && m.textContent.length > 3; }, art)); }
    pruefe("E4c", "meldung(text, art): Hinweiszeile für ok, fehler, info", arten.every(Boolean) ? null : JSON.stringify(arten));
    pruefe("E12d", "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }

  // E5 verlassen() false → Rückfrage
  {
    const vorher = `window.BUERO_EINSTELLUNGEN_THEMEN = [{ id: "dreck", titel: "Mit Eingabe", reihenfolge: 5, verlassen() { return !window.__DRECK; }, verwerfen() { window.__DRECK = false; window.__VERWORFEN = (window.__VERWORFEN || 0) + 1; }, render(el) { el.innerHTML = '<label class="es-wert"><input id="dr" type="text" value=""></label>'; el.querySelector("#dr").addEventListener("input", () => { window.__DRECK = true; }); } }];`;
    const { page, ctx, konsole } = await oeffne({ vorher, hash: "#einstellungen?thema=dreck" });
    await page.click('.es-thema[data-es-thema="team"]'); await warte(page, 300);
    pruefe("E5a", "ohne Änderung: Wechsel ohne Rückfrage", (await aktivesThema(page)) === "team" && (await page.locator("dialog[open]").count()) === 0 ? null : "Rückfrage trotz nichts");
    await setzeHash(page, "#einstellungen?thema=dreck");
    await page.fill("#dr", "abc");
    await page.click('.es-thema[data-es-thema="team"]'); await warte(page, 300);
    const dlg = await page.locator("dialog[open]").innerText().catch(() => "");
    pruefe("E5b", "mit Änderung: Rückfrage „Änderungen verwerfen?“, Thema bleibt", /Änderungen verwerfen\?/.test(dlg) && (await aktivesThema(page)) === "dreck" ? null : dlg + " / " + await aktivesThema(page));
    await page.click('dialog[open] button:has-text("Weiter bearbeiten")'); await warte(page, 300);
    pruefe("E5c", "„Weiter bearbeiten“: bleibt, Eingabe erhalten, Adresse unverändert", (await aktivesThema(page)) === "dreck" && (await page.inputValue("#dr")) === "abc" && (await page.evaluate(() => location.hash)) === "#einstellungen?thema=dreck" ? null : await page.evaluate(() => location.hash));
    // Adresse/Zurück-Weg
    await setzeHash(page, "#einstellungen?thema=team");
    const dlg2 = await page.locator("dialog[open]").innerText().catch(() => "");
    pruefe("E5d", "Adresse ändert sich von außen (wie Zurück-Taste): Rückfrage, altes Thema samt Eingabe bleibt, Adresse zurückgesetzt", /Änderungen verwerfen\?/.test(dlg2) && (await aktivesThema(page)) === "dreck" && (await page.inputValue("#dr")) === "abc" && (await page.evaluate(() => location.hash)) === "#einstellungen?thema=dreck" ? null : dlg2 + " / " + await page.evaluate(() => location.hash));
    await page.click('dialog[open] button:has-text("Weiter bearbeiten")'); await warte(page, 300);
    await page.click('.es-thema[data-es-thema="team"]'); await warte(page, 300);
    await page.click('dialog[open] button:has-text("Ja, verwerfen")'); await warte(page, 400);
    pruefe("E5e", "„Ja, verwerfen“: Wechsel, verwerfen() lief einmal", (await aktivesThema(page)) === "team" && (await page.evaluate(() => window.__VERWORFEN)) === 1 && (await page.evaluate(() => location.hash)) === "#einstellungen?thema=team" ? null : await aktivesThema(page));
    pruefe("E12e", "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }

  // E6 Zahlungsdaten und E7 Hinweis auf der Fristen-Seite
  {
    const { page, ctx, konsole } = await oeffne({ hash: "#einstellungen?thema=zahlungen" });
    pruefe("E6a", "Thema „Zahlungen & Mails“ zeigt das Zahlungsdaten-Formular (dasselbe wie bisher)", (await page.locator("#esBox #zmEinst #zmForm").count()) === 1 && (await page.locator("#zmForm input[name=iban]").count()) === 1 ? null : "kein Formular");
    await page.fill("#zmForm input[name=kontoinhaber]", "Boost Fahrschule Muster");
    pruefe("E6b", "ungespeicherte Eingabe: Themenwechsel fragt nach", await (async () => { await page.click('.es-thema[data-es-thema="team"]'); await warte(page, 300); const t = await page.locator("dialog[open]").innerText().catch(() => ""); await page.click('dialog[open] button:has-text("Weiter bearbeiten")'); await warte(page, 200); return /Änderungen verwerfen\?/.test(t) ? null : "keine Rückfrage"; })());
    await page.fill("#zmForm input[name=iban]", "de89 3704 0044 0532 0130 00");
    await page.click("#zmSpeichern"); await warte(page, 400);
    const z = await page.evaluate(() => window.__FAKE.tabellen.fahrschule_zahlungsdaten || []);
    pruefe("E6c", "Speichern wie vorher: Zeile in fahrschule_zahlungsdaten (IBAN ohne Leerzeichen, Test-Modus)", z.length === 1 && z[0].iban === "DE89370400440532013000" && z[0].kontoinhaber === "Boost Fahrschule Muster" && z[0].modus === "test" && z[0].fahrschule_id === "fs-test-1" ? null : JSON.stringify(z));
    pruefe("E6d", "nach dem Speichern bleibt das Thema offen, Formular zeigt den gespeicherten Stand, keine Rückfrage mehr beim Wechsel", (await aktivesThema(page)) === "zahlungen" && (await page.inputValue("#zmForm input[name=iban]")) === "DE89 3704 0044 0532 0130 00" ? null : await aktivesThema(page));
    await page.click('.es-thema[data-es-thema="team"]'); await warte(page, 300);
    pruefe("E6e", "danach Wechsel ohne Rückfrage", (await aktivesThema(page)) === "team" && (await page.locator("dialog[open]").count()) === 0 ? null : "Rückfrage");
    // Fristen-Seite
    await setzeHash(page, "#fristen");
    const f = await page.evaluate(() => ({ form: document.querySelectorAll("#zmEinst, #zmForm, #einstForm").length, hinweis: !!document.querySelector("#fristenEinstHinweis"), href: (document.querySelector("#fristenEinstHinweis a") || {}).getAttribute && document.querySelector("#fristenEinstHinweis a").getAttribute("href"), text: (document.querySelector("#fristenEinstHinweis a") || {}).textContent }));
    pruefe("E7a", "Fristen-Seite: kein Formular mehr, stattdessen Hinweis mit Link „Zahlungsdaten in den Einstellungen“", f.form === 0 && f.hinweis && f.href === "#einstellungen?thema=zahlungen" && f.text === "Zahlungsdaten in den Einstellungen" ? null : JSON.stringify(f));
    await page.click("#fristenEinstHinweis a"); await warte(page, 400);
    pruefe("E7b", "Link führt zu „Zahlungen & Mails“", (await aktivesThema(page)) === "zahlungen" ? null : await aktivesThema(page));
    pruefe("E12f", "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }

  // E8 UE pro Woche und Reaktivierung: speichern wie vorher (fahrschulen.konfiguration), nur Super-Admin
  {
    const { page, ctx, konsole } = await oeffne({ hash: "#einstellungen?thema=fahrschule", nutzer: "sa-1" });
    pruefe("E8a", "Fahrschule: Name wird nur angezeigt (kein Eingabefeld), UE-Feld da", /Vorführ-Fahrschule/.test(await page.locator("#esBox").innerText()) && (await page.locator("#esBox input[name=ue]").count()) === 1 && (await page.locator("#esBox input[type=text]").count()) === 0 ? null : await page.locator("#esBox").innerText());
    await page.fill("input[name=ue]", "48");
    await page.click('.es-thema[data-es-thema="preise"]'); await warte(page, 300);
    pruefe("E8b", "UE geändert, nicht gespeichert: Rückfrage beim Wechsel", /Änderungen verwerfen\?/.test(await page.locator("dialog[open]").innerText().catch(() => "")) ? null : "keine Rückfrage");
    await page.click('dialog[open] button:has-text("Weiter bearbeiten")'); await warte(page, 200);
    await page.click("#esFahrschuleForm button[type=submit]"); await warte(page, 400);
    const k = await konfig(page);
    pruefe("E8c", "UE gespeichert wie vorher (konfiguration.ueProWoche = 48, übrige Felder bleiben)", k.ueProWoche === 48 && k.akademieVermittlung && k.akademieVermittlung.betragAkademie === 100 ? null : JSON.stringify(k));
    pruefe("E8d", "Wert bleibt nach dem Speichern, Hinweiszeile „Gespeichert“", (await page.inputValue("input[name=ue]")) === "48" && /Gespeichert/.test(await page.locator("#esMeldung").innerText()) ? null : await page.inputValue("input[name=ue]"));
    pruefe("E8e", "„Wer hat Platz?“ rechnet mit 48", await page.evaluate(() => ueProWoche() === 48) ? null : "nicht 48");
    await setzeHash(page, "#einstellungen?thema=preise");
    pruefe("E8f", "Preise & Pakete: Link-Zeile „Preisliste“ → #zahlungen?reiter=preise, Reaktivierungs-Feld mit 240", /^Preisliste/.test(await page.locator('#esBox a.es-link[href="#zahlungen?reiter=preise"]').innerText()) && (await page.inputValue("input[name=betrag]")) === "240" ? null : await page.locator("#esBox").innerText());
    await page.fill("input[name=betrag]", "250");
    await page.click("#esPreiseForm button[type=submit]"); await warte(page, 400);
    const k2 = await konfig(page);
    pruefe("E8g", "Reaktivierungs-Vorgabe gespeichert wie vorher (konfiguration.reaktivierungBetrag = 250, ueProWoche bleibt)", k2.reaktivierungBetrag === 250 && k2.ueProWoche === 48 ? null : JSON.stringify(k2));
    await page.fill("input[name=betrag]", "0");
    await page.click("#esPreiseForm button[type=submit]"); await warte(page, 300);
    pruefe("E8h", "Betrag 0: nichts gespeichert (das Feld verlangt mindestens 1)", (await konfig(page)).reaktivierungBetrag === 250 ? null : "gespeichert?");
    await page.click('a[href="#zahlungen?reiter=preise"]'); await warte(page, 400);
    pruefe("E8i", "Link öffnet die Preisliste", (await page.textContent("#titel")) === "Zahlungen" && (await page.locator(".zahl-reiter .tab[aria-current=page]").innerText()).startsWith("Preise") ? null : await page.textContent("#titel"));
    pruefe("E12g", "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
    for (const nutzer of ["ad-1", "bu-1"]) {
      const o = await oeffne({ hash: "#einstellungen?thema=fahrschule", nutzer });
      const f1 = await o.page.evaluate(() => [document.querySelector("input[name=ue]").disabled, !!document.querySelector("#esFahrschuleForm button[type=submit]")]);
      await setzeHash(o.page, "#einstellungen?thema=preise");
      const f2 = await o.page.evaluate(() => [document.querySelector("input[name=betrag]").disabled, !!document.querySelector("#esPreiseForm button[type=submit]")]);
      pruefe("E8j " + nutzer, "nur Super-Admin ändert: Felder gesperrt, kein Speichern-Knopf, Hinweis", f1[0] && !f1[1] && f2[0] && !f2[1] && /Super-Admin/.test(await o.page.locator("#esBox").innerText()) ? null : JSON.stringify([f1, f2]));
      await o.ctx.close();
    }
  }

  // E9 Animation
  {
    const { page, ctx } = await oeffne({ hash: "#einstellungen?thema=team" });
    pruefe("E9a", "erstes Zeichnen: kein Einblenden (weder Seite noch Thema)", await page.evaluate(() => !document.querySelector(".es-ein") && !document.getElementById("ansicht").classList.contains("seite-ein")) ? null : "blendet ein");
    await page.evaluate(() => zeichne()); await warte(page, 50);
    pruefe("E9b", "Neuzeichnen desselben Themas: kein Einblenden", await page.evaluate(() => !document.querySelector(".es-ein")) ? null : "blendet ein");
    await page.click('.es-thema[data-es-thema="sicherheit"]'); await warte(page, 40);
    const w = await page.evaluate(() => { const b = document.getElementById("esBox"); return [b.classList.contains("es-ein"), getComputedStyle(b).animationName, getComputedStyle(b).animationDuration, document.getElementById("ansicht").classList.contains("seite-ein")]; });
    pruefe("E9c", "Themenwechsel: nur das Thema blendet ein (160 ms), nicht die ganze Seite", w[0] && w[1] === "es-ein" && w[2] === "0.16s" && !w[3] ? null : JSON.stringify(w));
    const sk = await page.evaluate(() => { const k = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch (e) { return []; } }).find((r) => r.name === "es-ein"); return k ? k.cssText : ""; });
    pruefe("E9d", "Bewegung: nur Deckkraft und 4 px nach oben, kein scale", /opacity/.test(sk) && /translateY\(4px\)/.test(sk) && !/scale/.test(sk) ? null : sk);
    await ctx.close();
    const r = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    const rp = await r.newPage();
    const d = bauDaten(new Date().toISOString().slice(0, 10));
    await rp.route("**/vendor/supabase-js-*.js", (x) => x.fulfill({ contentType: "text/javascript", body: fake }));
    await rp.route(/fonts\.(googleapis|gstatic)\.com/, (x) => x.fulfill({ status: 200, body: "" }));
    await rp.addInitScript(([dd]) => { window.__FAKE = { tabellen: dd.tabellen, konten: dd.konten, session: { user: { id: "ad-1", email: "a@example.org" } } }; }, [d]);
    await rp.goto(basis + "buero.html#einstellungen"); await warte(rp, 700);
    await rp.click('.es-thema[data-es-thema="team"]'); await warte(rp, 40);
    pruefe("E9e", "„Bewegung reduzieren“: keine Animation", (await rp.evaluate(() => getComputedStyle(document.getElementById("esBox")).animationName)) === "none" ? null : "läuft");
    await r.close();
  }

  // E10 Handy 360/412: Liste, dann Thema, nichts wischt seitlich
  for (const b of [360, 412]) {
    const { page, ctx, konsole } = await oeffne({ breite: b, hoehe: 740, hash: "#einstellungen" });
    const breit = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const sicht = await page.evaluate(() => [!!document.querySelector(".es-themen").offsetParent, !!document.querySelector(".es-inhalt").offsetParent]);
    const hoehen = await page.$$eval(".es-thema", (l) => l.map((a) => Math.round(a.getBoundingClientRect().height)));
    pruefe(`E10a ${b}`, "ohne Thema: Liste aller Themen untereinander (je ≥ 44 px), Inhalt noch zu, kein seitliches Wischen", sicht[0] && !sicht[1] && hoehen.length === SOLL.length && hoehen.every((h) => h >= 44) && (await breit()) <= 0 ? null : JSON.stringify([sicht, hoehen, await breit()]));
    await page.click('.es-thema[data-es-thema="preise"]'); await warte(page, 400);
    const s2 = await page.evaluate(() => [!!document.querySelector(".es-themen").offsetParent, !!document.querySelector(".es-inhalt").offsetParent, !!document.querySelector(".es-zurueck").offsetParent]);
    pruefe(`E10b ${b}`, "Thema offen: Inhalt statt Liste, „‹ Alle Themen“ da", !s2[0] && s2[1] && s2[2] ? null : JSON.stringify(s2));
    await page.click(".es-zurueck"); await warte(page, 400);
    pruefe(`E10c ${b}`, "„‹ Alle Themen“ zurück zur Liste", (await page.evaluate(() => !!document.querySelector(".es-themen").offsetParent)) ? null : "Liste fehlt");
    for (const id of ["fahrschule", "preise", "zahlungen", "kalender", "team", "sicherheit", "darstellung"]) {
      await setzeHash(page, "#einstellungen?thema=" + id);
      const r = await page.evaluate(() => ({ breit: document.documentElement.scrollWidth - window.innerWidth, ueber: [...document.querySelectorAll("#esBox *")].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).length, klein: [...document.querySelectorAll("#esBox .knopf, #esBox .es-wert, #esBox button, #esBox .zm-wahl")].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => e.className || e.tagName) }));
      pruefe(`E10d ${b} ${id}`, "nichts wischt seitlich, nichts ragt raus, Knöpfe und Felder ≥ 44 px", r.breit <= 0 && r.ueber === 0 && !r.klein.length ? null : JSON.stringify(r));
    }
    pruefe(`E12h ${b}`, "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }

  // Breite 1024/1280: Zeilen in einer Linie, kein seitliches Wischen
  for (const b of [1024, 1280]) {
    const { page, ctx } = await oeffne({ breite: b, hoehe: 800, hash: "#einstellungen?thema=fahrschule" });
    const r = await page.evaluate(() => ({ breit: document.documentElement.scrollWidth - window.innerWidth, links: document.querySelector(".es-themen").getBoundingClientRect().right <= document.querySelector(".es-inhalt").getBoundingClientRect().left, hoehe: [...document.querySelectorAll(".es-zeile")].map((z) => Math.round(z.getBoundingClientRect().height)), wert: [...document.querySelectorAll(".es-zeile .es-wert")].map((w) => Math.round(w.getBoundingClientRect().right)) }));
    pruefe(`E10e ${b}`, "Themen links, Felder rechts, Werte rechtsbündig in einer Linie", r.breit <= 0 && r.links && new Set(r.wert).size === 1 ? null : JSON.stringify(r));
    await ctx.close();
  }


  // ---- Nachbesserung nach dem Prüf-Team (A–I) ----
  const DRECK = `window.BUERO_EINSTELLUNGEN_THEMEN = [{ id: "dreck", titel: "Mit Eingabe", reihenfolge: 5, verlassen() { return !window.__DRECK; }, verwerfen() { window.__DRECK = false; }, render(el) { el.innerHTML = '<h2 class="es-abschnitt">Mit Eingabe</h2><label class="es-wert"><input id="dr" type="text" value=""></label>'; el.querySelector("#dr").addEventListener("input", () => { window.__DRECK = true; }); } }];`;
  const frage = (page) => page.locator("dialog[open]").innerText().catch(() => "");
  const fortfahren = async (page) => { await page.click('dialog[open] button:has-text("Weiter bearbeiten")'); await warte(page, 400); };

  // A Entwürfe wandern nicht zur nächsten Fahrschule
  {
    const { page, ctx, konsole } = await oeffne({ nutzer: "sa-1", hash: "#einstellungen?thema=fahrschule" });
    await page.fill("input[name=ue]", "48");
    await page.selectOption("#schulWahl", "fs-test-2"); await warte(page, 900);
    const b = await page.inputValue("input[name=ue]");
    pruefe("EA1", "Schulwechsel: Fahrschule B zeigt NICHT den Entwurf „48“ von A", b !== "48" ? null : b);
    await page.click('.es-thema[data-es-thema="team"]'); await warte(page, 300);
    pruefe("EA2", "und fragt beim Themenwechsel nicht nach (kein Entwurf in B)", (await page.locator("dialog[open]").count()) === 0 && (await aktivesThema(page)) === "team" ? null : "Rückfrage");
    await page.selectOption("#schulWahl", "fs-test-1"); await warte(page, 900);
    await setzeHash(page, "#einstellungen?thema=fahrschule");
    pruefe("EA3", "zurück zu A: der Entwurf ist weg (kein stilles Mitnehmen)", (await page.inputValue("input[name=ue]")) === "60" ? null : await page.inputValue("input[name=ue]"));
    pruefe("E12j", "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }

  // B/C Handy 360: Zurück-Taste mit Eingabe, Tipp auf dasselbe Thema
  {
    const { page, ctx, konsole } = await oeffne({ vorher: DRECK, breite: 360, hoehe: 740, hash: "#einstellungen" });
    await page.click('.es-thema[data-es-thema="dreck"]'); await warte(page, 300);
    await page.fill("#dr", "abc");
    await page.goBack(); await warte(page, 500);
    const st = await page.evaluate(() => ({ ansicht: document.querySelector(".es").dataset.ansicht, inhalt: !!document.querySelector(".es-inhalt").offsetParent, liste: !!document.querySelector(".es-themen").offsetParent }));
    pruefe("EB1", "Zurück-Taste mit Eingabe: Rückfrage, dahinter das Formular (nicht die Liste)", /Änderungen verwerfen\?/.test(await frage(page)) && st.ansicht === "thema" && st.inhalt && !st.liste ? null : JSON.stringify(st));
    await fortfahren(page);
    pruefe("EB2", "„Weiter bearbeiten“: Formular sichtbar, Eingabe erhalten, Adresse beim Thema", (await page.inputValue("#dr")) === "abc" && (await page.evaluate(() => location.hash)) === "#einstellungen?thema=dreck" ? null : await page.evaluate(() => location.hash));
    await page.click(".es-zurueck"); await warte(page, 400);
    pruefe("EC1", "„Zurück“-Pfeil zur Liste: keine Rückfrage, Liste sichtbar", (await page.locator("dialog[open]").count()) === 0 && (await page.evaluate(() => !!document.querySelector(".es-themen").offsetParent)) ? null : await frage(page));
    await page.click('.es-thema[data-es-thema="dreck"]'); await warte(page, 400);
    pruefe("EC2", "Tipp aus der Liste auf das Thema mit Eingabe: keine Rückfrage, Eingabe noch da", (await page.locator("dialog[open]").count()) === 0 && (await page.inputValue("#dr")) === "abc" ? null : await frage(page));
    await page.click(".es-zurueck"); await warte(page, 300);
    await page.click('.es-thema[data-es-thema="team"]'); await warte(page, 400);
    pruefe("EC3", "Tipp auf ein anderes Thema: Rückfrage", /Änderungen verwerfen\?/.test(await frage(page)) ? null : "keine");
    await fortfahren(page);
    pruefe("E12k", "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }

  // D Verlauf bleibt heil: zweimal Zurück, beide Male Rückfrage
  {
    const { page, ctx, konsole } = await oeffne({ vorher: DRECK, hash: "#einstellungen?thema=fahrschule" });
    await page.click('.es-thema[data-es-thema="dreck"]'); await warte(page, 300);
    await page.fill("#dr", "abc");
    await page.goBack(); await warte(page, 500);
    pruefe("ED1", "erstes Zurück: Rückfrage, altes Thema samt Eingabe", /Änderungen verwerfen\?/.test(await frage(page)) && (await page.inputValue("#dr")) === "abc" ? null : await frage(page));
    await fortfahren(page);
    pruefe("ED2", "Adresse wieder beim Thema mit Eingabe", (await page.evaluate(() => location.hash)) === "#einstellungen?thema=dreck" && (await aktivesThema(page)) === "dreck" ? null : await page.evaluate(() => location.hash));
    await page.goBack(); await warte(page, 500);
    pruefe("ED3", "zweites Zurück: wieder Rückfrage (nicht still nach Heute)", /Änderungen verwerfen\?/.test(await frage(page)) && (await page.textContent("#titel")) === "Einstellungen" ? null : await page.textContent("#titel"));
    await page.click('dialog[open] button:has-text("Ja, verwerfen")'); await warte(page, 500);
    pruefe("ED4", "„Ja, verwerfen“: zurück beim ersten Thema", (await aktivesThema(page)) === "fahrschule" ? null : await aktivesThema(page));
    pruefe("E12l", "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }

  // E Fokus überlebt das Auffrischen
  {
    const { page, ctx, konsole } = await oeffne({ nutzer: "sa-1", hash: "#einstellungen?thema=fahrschule", breite: 412, hoehe: 800 });
    await page.click("input[name=ue]"); await page.keyboard.press("End"); await page.keyboard.type("5");
    await page.evaluate(() => ladeDaten()); await warte(page, 900);
    const f = await page.evaluate(() => [document.activeElement && document.activeElement.name, document.querySelector("input[name=ue]").value]);
    await page.keyboard.type("6");
    pruefe("EE1", "nach dem Auffrischen steht der Cursor noch im Feld, Eingabe bleibt, weiter tippen geht", f[0] === "ue" && f[1] === "605" && (await page.inputValue("input[name=ue]")) === "6056" ? null : JSON.stringify(f));
    await page.evaluate(() => document.activeElement.blur()); await warte(page, 50);
    await page.evaluate(() => ladeDaten()); await warte(page, 900);
    pruefe("EE2", "ohne Fokus holt das Auffrischen keinen Fokus ins Feld", (await page.evaluate(() => document.activeElement && document.activeElement.name)) !== "ue" ? null : "Fokus geholt");
    pruefe("E12m", "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }

  // Fremdthemen: render wirft, async render lehnt ab, Ersetzen des offenen Themas, unshift
  {
    const v = `window.BUERO_EINSTELLUNGEN_THEMEN = [{ id: "wirft", titel: "Wirft", reihenfolge: 11, render() { throw new Error("test-kaputt"); } }, { id: "async", titel: "Async", reihenfolge: 12, async render(el) { el.innerHTML = "<p>kommt</p>"; throw new Error("test-abgelehnt"); } }];`;
    const { page, ctx, konsole } = await oeffne({ vorher: v, hash: "#einstellungen?thema=wirft" });
    pruefe("EK1", "render wirft: Hinweis statt weißer Seite, Liste lebt, Fehlerzeile", /nicht geöffnet/.test(await page.locator("#esBox").innerText()) && (await page.locator(".es-thema").count()) >= 9 && !(await page.locator("#esMeldung").isHidden()) ? null : await page.locator("#esBox").innerText());
    await page.click('.es-thema[data-es-thema="async"]'); await warte(page, 400);
    pruefe("EK2", "async render lehnt ab: Hinweis, Fehlerzeile, Seite lebt", /nicht geöffnet/.test(await page.locator("#esBox").innerText()) && !(await page.locator("#esMeldung").isHidden()) ? null : await page.locator("#esBox").innerText());
    await page.click('.es-thema[data-es-thema="vorlagen"]'); await warte(page, 300);
    await page.evaluate(() => window.BUERO_EINSTELLUNGEN_THEMEN.push({ id: "vorlagen", titel: "Vorlagen neu", reihenfolge: 50, render(el) { el.innerHTML = "<p>NEUE Vorlagen</p>"; } }));
    await warte(page, 300);
    pruefe("EK3", "push ersetzt das gerade offene Thema: es wird neu gezeichnet", /NEUE Vorlagen/.test(await page.locator("#esBox").innerText()) ? null : await page.locator("#esBox").innerText());
    await page.evaluate(() => { window.BUERO_EINSTELLUNGEN_THEMEN.unshift({ id: "vorn", titel: "Per unshift", reihenfolge: 1, render(el) { el.innerHTML = "<p>vorn</p>"; } }); });
    await warte(page, 300);
    pruefe("EK4", "unshift wird erkannt", (await themenListe(page))[0] === "Per unshift" ? null : (await themenListe(page)).join());
    await page.evaluate(() => { window.BUERO_EINSTELLUNGEN_THEMEN = [{ id: "neuarray", titel: "Neues Array", reihenfolge: 2, render(el) { el.innerHTML = "<p>neu</p>"; } }]; zeichne(); });
    await warte(page, 300);
    pruefe("EK5", "ein ganz neues Array wird beim nächsten Zeichnen gelesen", (await themenListe(page)).includes("Neues Array") ? null : (await themenListe(page)).join());
    pruefe("E12n", "nur die absichtlichen Fehler in der Konsole", konsole.filter((k) => !/test-kaputt|test-abgelehnt/.test(k)).length === 0 ? null : konsole);
    await ctx.close();
  }

  // G frisch holen, I Satz, Design (F)
  {
    const { page, ctx, konsole } = await oeffne({ nutzer: "sa-1", hash: "#einstellungen?thema=fahrschule" });
    await page.evaluate(() => { window.__FAKE.tabellen.fahrschulen.find((f) => f.id === "fs-test-1").konfiguration.vomAnderenPc = 7; }); // ein anderer PC hat inzwischen etwas gespeichert
    await page.fill("input[name=ue]", "50");
    await page.click("#esFahrschuleForm button[type=submit]"); await warte(page, 500);
    const k = await konfig(page);
    pruefe("EG1", "Speichern holt die Konfiguration frisch: Feld des anderen PCs bleibt, nur ueProWoche ergänzt", k.vomAnderenPc === 7 && k.ueProWoche === 50 && k.akademieVermittlung ? null : JSON.stringify(k));
    pruefe("EG2", "Fehler beim Holen: nichts gespeichert, Fehlerzeile", await (async () => {
      await page.evaluate(() => { window.__FAKE.fehler = { fahrschulen: "Failed to fetch" }; });
      await page.fill("input[name=ue]", "51"); await page.click("#esFahrschuleForm button[type=submit]"); await warte(page, 400);
      const ok2 = (await konfig(page)).ueProWoche === 50 && !(await page.locator("#esMeldung").isHidden());
      await page.evaluate(() => { window.__FAKE.fehler = {}; });
      return ok2 ? null : "gespeichert oder keine Zeile";
    })());
    pruefe("EG3", "W45c: Speichern schickt nur den geänderten Schlüssel (fahrschule_konfig_setzen)", await page.evaluate(() => {
      const l = window.__FAKE.log.filter((x) => x.rpc === "fahrschule_konfig_setzen"); const a = l.length && l[l.length - 1].args;
      return !!a && JSON.stringify(Object.keys(a.p_werte)) === '["ueProWoche"]' && a.p_fahrschule === "fs-test-1"; }) ? null : "nicht über die Funktion");
    pruefe("EG4", "W45c: ohne die neue Funktion (alte Datenbank) wie bisher frisch holen und schreiben", await (async () => {
      await page.evaluate(() => { window.__FAKE.konfigRpcFehlt = true; window.__FAKE.tabellen.fahrschulen.find((f) => f.id === "fs-test-1").konfiguration.vomAnderenPc2 = 8; });
      await page.fill("input[name=ue]", "52"); await page.click("#esFahrschuleForm button[type=submit]"); await warte(page, 500);
      const k2 = await konfig(page);
      await page.evaluate(() => { window.__FAKE.konfigRpcFehlt = false; });
      return k2.ueProWoche === 52 && k2.vomAnderenPc2 === 8 && k2.vomAnderenPc === 7 ? null : JSON.stringify(k2);
    })());
    await page.fill("input[name=ue]", "52"); // zurück auf den gespeicherten Wert: kein Entwurf mehr
    await setzeHash(page, "#einstellungen?thema=preise");
    pruefe("EI1", "Preise & Pakete nennt „Eine abweichende Zahlung (z. B. Sonderangebot) …“ (auch ohne Schreibrecht)", /Eine abweichende Zahlung \(z\. B\. Sonderangebot\) trägst du direkt beim Eintragen der Zahlung ein\./.test(await page.locator("#esBox").innerText()) ? null : "fehlt");
    const d = await page.evaluate(() => { const fuss = document.querySelector("#esPreiseForm .es-fuss"), kn = fuss.querySelector("button"), f = document.querySelector("#esPreiseForm").getBoundingClientRect(); return { knoepfe: document.querySelectorAll("#esBox .es-knopf").length, links: document.querySelectorAll("#esBox a.es-link").length, speichern: document.querySelectorAll("#esBox button.haupt").length, rechts: Math.abs(kn.getBoundingClientRect().right - f.right) < 2 }; });
    pruefe("EF1", "Preise & Pakete: Link-Zeilen statt breiter Knöpfe, ein Speichern-Knopf unten rechts", d.knoepfe === 0 && d.links >= 1 && d.speichern === 1 && d.rechts ? null : JSON.stringify(d));
    const f2 = await page.evaluate(() => { const w = document.querySelector(".es-wert"), a = document.querySelector('.es-thema[aria-current="page"]'), cs = getComputedStyle(a), bf = getComputedStyle(a, "::before"), ws = getComputedStyle(w); return { wert: ws.backgroundColor, rand: ws.borderTopColor, gewicht: cs.fontWeight, strich: bf.opacity, breite: bf.width }; });
    pruefe("EF2", "hell: aktives Thema fett mit Akzentstrich links; Feld weiß mit klarem Rand (#85858f)", f2.wert === "rgb(255, 255, 255)" && f2.rand === "rgb(133, 133, 143)" && Number(f2.gewicht) >= 700 && f2.strich === "1" && f2.breite === "4px" ? null : JSON.stringify(f2));
    await setzeHash(page, "#einstellungen?thema=zahlungen");
    const z = await page.evaluate(() => { const fs = document.querySelector("#zmForm .zm-modus-wahl"), akt = document.querySelector("[data-zmaktuell]"), h = [...document.querySelectorAll("#esBox legend, #esBox h2, #esBox h3")].map((x) => x.textContent.trim()); return { rahmen: getComputedStyle(fs).borderTopWidth, akt: akt ? akt.textContent : "", aktH: akt ? Math.round(akt.getBoundingClientRect().height) : 0, h }; });
    pruefe("EF3", "Zahlungen & Mails: kein äußerer Rahmen um Test/Echt, Zwischenüberschriften „Wohin gehen die Mails?“ und „Zahlungsdaten“, Test-Hinweis bleibt (eine Zeile)", z.rahmen === "0px" && z.h.includes("Wohin gehen die Mails?") && z.h.includes("Zahlungsdaten") && /TEST/.test(z.akt) && /Test-Adresse|Betreibers|Mails gehen nur an/.test(z.akt) && z.aktH <= 40 ? null : JSON.stringify(z));
    pruefe("E12o", "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }

  // F2 Handy: Thema mit großem Zurück-Pfeil und Themenname, kein doppelter Titel „Einstellungen“; quer 740x360
  for (const [b, h] of [[360, 740], [740, 360]]) {
    const { page, ctx, konsole } = await oeffne({ breite: b, hoehe: h, hash: "#einstellungen?thema=fahrschule" });
    const r = await page.evaluate(() => { const z = document.querySelector(".es-zurueck").getBoundingClientRect(), t = document.querySelector(".es-titel"), h1 = document.getElementById("titel"); return { zw: Math.round(z.width), zh: Math.round(z.height), links: z.left < 40, titel: t.textContent, titelSichtbar: !!t.offsetParent, h1: !!h1.offsetParent, doppelt: [...document.querySelectorAll("#esBox .es-abschnitt")].filter((x) => x.offsetParent && x.textContent.trim() === t.textContent).length }; });
    pruefe(`EF4 ${b}x${h}`, "Zurück-Pfeil links (≥ 44 px), Themenname als Titel, „Einstellungen“ nicht doppelt, Themenname nicht doppelt", r.zw >= 44 && r.zh >= 44 && r.links && r.titel === "Fahrschule" && r.titelSichtbar && !r.h1 && r.doppelt === 0 ? null : JSON.stringify(r));
    for (const id of ["fahrschule", "preise", "zahlungen", "team", "sicherheit", "darstellung"]) {
      await setzeHash(page, "#einstellungen?thema=" + id);
      const q = await page.evaluate(() => ({ breit: document.documentElement.scrollWidth - window.innerWidth, ueber: [...document.querySelectorAll("#esBox *")].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).length }));
      pruefe(`EF5 ${b}x${h} ${id}`, "nichts wischt seitlich", q.breit <= 0 && q.ueber === 0 ? null : JSON.stringify(q));
    }
    pruefe(`E12p ${b}x${h}`, "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }

  // E11 dunkel
  {
    const { page, ctx, konsole } = await oeffne({ dunkel: true, hash: "#einstellungen?thema=zahlungen" });
    const r = await page.evaluate(() => { const hell = (c) => { const m = c.match(/\d+(\.\d+)?/g).map(Number); return (m[0] * 299 + m[1] * 587 + m[2] * 114) / 1000; }; const i = document.querySelector(".es-inhalt"), t = document.querySelector(".es-inhalt h2"); return { flaeche: hell(getComputedStyle(i).backgroundColor), text: hell(getComputedStyle(t).color), thema: hell(getComputedStyle(document.querySelector('.es-thema[aria-current="page"]')).backgroundColor) }; });
    const dk = await page.evaluate(() => [getComputedStyle(document.querySelector(".es-inhalt")).backgroundColor, getComputedStyle(document.body).backgroundColor]);
    pruefe("E11b", "dunkel: Karte heller als der Hintergrund", dk[0] !== dk[1] ? null : JSON.stringify(dk));
    pruefe("E11a", "dunkel: Fläche dunkel, Text hell, aktives Thema abgesetzt", r.flaeche < 80 && r.text > 170 ? null : JSON.stringify(r));
    pruefe("E12i", "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }
  // ---- W11 Schritt 3: drei Werte je Fahrschule (fahrschule_einstellungen über KE) ----
  const keZeile = (page, schl) => page.evaluate((x) => (window.__FAKE.tabellen.fahrschule_einstellungen || []).filter((r) => r.schluessel === x), schl);
  for (const nutzer of ["ad-1", "bu-1", "sa-1"]) {
    const { page, ctx, konsole } = await oeffne({ nutzer, hash: "#einstellungen?thema=kalender" });
    const nm = " " + nutzer;
    pruefe("E13a" + nm, "Fahrstunden & Kalender: Eingabe „Länge einer Sonderfahrt“ mit 45, kein „Hier kommt bald“", (await page.inputValue("input[name=minuten]")) === "45" && !/kommt bald/.test(await page.locator("#esBox").innerText()) && /Ausbildungsplan/.test(await page.locator("#esBox").innerText()) && /Fahrchecks/.test(await page.locator("#esBox").innerText()) ? null : await page.locator("#esBox").innerText());
    pruefe("E13b" + nm, "kein „Auf Standard“-Knopf, solange nichts gespeichert ist", (await page.locator("[data-es-std]").count()) === 0 ? null : "da");
    await page.fill("input[name=minuten]", "29"); await page.click('form[data-es-ke="minuten"] button[type=submit]'); await warte(page, 300);
    pruefe("E13c" + nm, "29: abgelehnt mit den Grenzen 30 bis 90, nichts gespeichert", /30 bis 90/.test(await page.locator(".es-kefehler:not([hidden])").first().innerText()) && (await keZeile(page, "fahrstunden.sonderfahrt")).length === 0 ? null : await page.locator(".es-kefehler:not([hidden])").first().innerText());
    await page.fill("input[name=minuten]", "91"); await page.click('form[data-es-ke="minuten"] button[type=submit]'); await warte(page, 300);
    pruefe("E13d" + nm, "91: abgelehnt", (await keZeile(page, "fahrstunden.sonderfahrt")).length === 0 ? null : "gespeichert");
    await page.fill("input[name=minuten]", "45.5"); await page.click('form[data-es-ke="minuten"] button[type=submit]'); await warte(page, 300);
    pruefe("E13e" + nm, "keine ganze Zahl: abgelehnt", (await keZeile(page, "fahrstunden.sonderfahrt")).length === 0 ? null : "gespeichert");
    await page.fill("input[name=minuten]", "60"); await page.click('form[data-es-ke="minuten"] button[type=submit]'); await warte(page, 500);
    const z = await keZeile(page, "fahrstunden.sonderfahrt");
    pruefe("E13f" + nm, "60: richtige Zeile in fahrschule_einstellungen (fs-test-1, wert {minuten:60}), Meldung „Gespeichert“", z.length === 1 && z[0].fahrschule_id === "fs-test-1" && z[0].wert.minuten === 60 && /Gespeichert/.test(await page.locator(".es-keok:not([hidden])").first().innerText()) ? null : JSON.stringify(z));
    pruefe("E13g" + nm, "wirkt sofort: KR.sonderMinuten() = 60, Feld zeigt 60, Standard-Knopf da", (await page.evaluate(() => KR.sonderMinuten())) === 60 && (await page.inputValue("input[name=minuten]")) === "60" && (await page.locator("[data-es-std]").count()) === 1 ? null : String(await page.evaluate(() => KR.sonderMinuten())));
    await page.click("[data-es-std]"); await warte(page, 500);
    pruefe("E13h" + nm, "Auf Standard zurück: Zeile gelöscht, KR.sonderMinuten() = 45, Feld 45", (await keZeile(page, "fahrstunden.sonderfahrt")).length === 0 && (await page.evaluate(() => KR.sonderMinuten())) === 45 && (await page.inputValue("input[name=minuten]")) === "45" ? null : "nicht zurück");

    await setzeHash(page, "#einstellungen?thema=loeschen");
    const t = await page.locator("#esBox").innerText();
    pruefe("E13i" + nm, "Thema „Löschen & Rückgängig“: Papierkorb 30 Tage, Rückgängig 6 Sek., Hinweistext", (await page.inputValue("input[name=tage]")) === "30" && (await page.inputValue("input[name=sekunden]")) === "6" && /Gelöschte Termine bleiben so lange im Papierkorb, danach sind sie endgültig weg\. Unterschriebene und stornierte Stunden bleiben immer\./.test(t) ? null : t);
    await page.fill("input[name=tage]", "6"); await page.click('form[data-es-ke="tage"] button[type=submit]'); await warte(page, 300);
    pruefe("E13j" + nm, "Papierkorb 6: abgelehnt (7 bis 90)", /7 bis 90/.test(await page.locator(".es-kefehler:not([hidden])").first().innerText()) && (await keZeile(page, "papierkorb.tage")).length === 0 ? null : "?");
    await page.fill("input[name=tage]", "91"); await page.click('form[data-es-ke="tage"] button[type=submit]'); await warte(page, 300);
    pruefe("E13k" + nm, "Papierkorb 91: abgelehnt", (await keZeile(page, "papierkorb.tage")).length === 0 ? null : "gespeichert");
    await page.fill("input[name=tage]", "14"); await page.click('form[data-es-ke="tage"] button[type=submit]'); await warte(page, 500);
    const zt = await keZeile(page, "papierkorb.tage");
    pruefe("E13l" + nm, "Papierkorb 14: Zeile papierkorb.tage {tage:14}", zt.length === 1 && zt[0].wert.tage === 14 ? null : JSON.stringify(zt));
    const rest = await page.evaluate(() => { const vor = new Date(Date.now() - 3 * 86400000).toISOString(); return [nwRestTage({ geloescht_am: vor }), nwPapierkorbText({ geloescht_am: vor, payload: {} }), nwRestTage({ geloescht_am: "kaputt" })]; });
    pruefe("E13m" + nm, "Büro-Papierkorb rechnet mit 14 Tagen: nach 3 Tagen noch 11, Standardwert 14 bei unlesbarem Datum", rest[0] === 11 && /11 Tagen/.test(rest[1]) && rest[2] === 14 ? null : JSON.stringify(rest));
    await page.fill("input[name=sekunden]", "3"); await page.click('form[data-es-ke="sekunden"] button[type=submit]'); await warte(page, 300);
    pruefe("E13n" + nm, "Rückgängig 3: abgelehnt (4 bis 30)", /4 bis 30/.test(await page.locator(".es-kefehler:not([hidden])").first().innerText()) && (await keZeile(page, "rueckgaengig.sekunden")).length === 0 ? null : "?");
    await page.fill("input[name=sekunden]", "31"); await page.click('form[data-es-ke="sekunden"] button[type=submit]'); await warte(page, 300);
    pruefe("E13o" + nm, "Rückgängig 31: abgelehnt", (await keZeile(page, "rueckgaengig.sekunden")).length === 0 ? null : "gespeichert");
    await page.fill("input[name=sekunden]", "10"); await page.click('form[data-es-ke="sekunden"] button[type=submit]'); await warte(page, 500);
    const zs = await keZeile(page, "rueckgaengig.sekunden");
    pruefe("E13p" + nm, "Rückgängig 10: Zeile rueckgaengig.sekunden {sekunden:10}; der Papierkorb-Wert bleibt 14", zs.length === 1 && zs[0].wert.sekunden === 10 && (await page.inputValue("input[name=tage]")) === "14" ? null : JSON.stringify(zs));
    const ms = await page.evaluate(() => { const w = []; const alt = window.setTimeout; window.setTimeout = function (f, m) { w.push(m); return alt.apply(window, arguments); }; toastUndo("Test gelöscht", () => {}); window.setTimeout = alt; undoAblaufen(); return [w, undoMs()]; });
    pruefe("E13q" + nm, "Büro-toastUndo: Hinweis steht 10000 ms (aus den Einstellungen)", ms[0].includes(10000) && ms[1] === 10000 ? null : JSON.stringify(ms));
    await page.click('form[data-es-ke="sekunden"] [data-es-std]'); await warte(page, 500);
    pruefe("E13r" + nm, "Rückgängig auf Standard: Zeile weg, wieder 6000 ms", (await keZeile(page, "rueckgaengig.sekunden")).length === 0 && (await page.evaluate(() => undoMs())) === 6000 && (await page.inputValue("input[name=sekunden]")) === "6" ? null : "?");
    // Entwurf: nur das geänderte Feld zählt
    await page.fill("input[name=tage]", "20");
    await page.click('.es-thema[data-es-thema="team"]'); await warte(page, 400);
    pruefe("E13s" + nm, "Eingabe nicht gespeichert: Wechsel des Themas fragt nach", /Änderungen verwerfen\?/.test(await frage(page)) ? null : "keine Frage");
    await page.click('dialog[open] button:has-text("Ja, verwerfen")'); await warte(page, 400);
    await page.click('form[data-es-ke="tage"] [data-es-std]').catch(() => {});
    pruefe("E12p" + nm, "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }
  // Fehler beim Speichern: verständliche Meldung, Wert bleibt im Feld
  {
    const { page, ctx, konsole } = await oeffne({ nutzer: "ad-1", hash: "#einstellungen?thema=kalender" });
    await page.evaluate(() => { window.__FAKE.fehler = { fahrschule_einstellungen: "row-level security: new row violates" }; });
    await page.fill("input[name=minuten]", "50"); await page.click('form[data-es-ke="minuten"] button[type=submit]'); await warte(page, 400);
    pruefe("E13t", "Datenbank lehnt ab: Meldung „Keine Berechtigung …“, Wert 50 bleibt im Feld, Knopf wieder frei", /Berechtigung|nicht gespeichert|Nicht gespeichert/i.test(await page.locator(".es-kefehler:not([hidden])").first().innerText()) && (await page.inputValue("input[name=minuten]")) === "50" && !(await page.locator('form[data-es-ke="minuten"] button[type=submit]').isDisabled()) ? null : await page.locator(".es-kefehler:not([hidden])").first().innerText());
    await ctx.close();
  }
  // Handy: Löschen & Rückgängig passt (kein seitliches Wischen)
  for (const [b, h] of [[360, 740], [412, 860], [740, 360]]) {
    const { page, ctx } = await oeffne({ breite: b, hoehe: h, hash: "#einstellungen?thema=loeschen" });
    const r = await page.evaluate(() => ({ breit: document.documentElement.scrollWidth - window.innerWidth, eingaben: [...document.querySelectorAll("#esBox input")].every((i) => i.getBoundingClientRect().right <= window.innerWidth) }));
    pruefe(`E13u ${b}x${h}`, "Löschen & Rückgängig: kein seitliches Wischen, Felder im Bild", r.breit <= 0 && r.eingaben ? null : JSON.stringify(r));
    await ctx.close();
  }
  // E14 Zurück-Taste: Richtung des Rückgängig-Sprungs, nach F5 (JS-Stand neu, Verlaufsnummern der Adressleiste alt) und „Ja, verwerfen“ ohne neuen Eintrag
  for (const f5 of [false, true]) {
    const nm = f5 ? " (nach F5)" : "";
    const { page, ctx, konsole } = await oeffne({ vorher: DRECK, hash: "#einstellungen?thema=fahrschule" });
    await page.click('.es-thema[data-es-thema="dreck"]'); await warte(page, 300);
    await page.fill("#dr", "abc");
    if (f5) await page.evaluate(() => { buVerlauf.length = 0; }); // wie nach F5: im Arbeitsspeicher kennt niemand die alten Verlaufsnummern
    await page.goBack(); await warte(page, 800);
    pruefe("E14a" + nm, "Zurück mit Eingabe: Rückfrage, Eingabe noch da, Adresse beim Thema", /Änderungen verwerfen\?/.test(await frage(page)) && (await page.inputValue("#dr")) === "abc" && (f5 || (await page.evaluate(() => location.hash)) === "#einstellungen?thema=dreck") ? null : (await frage(page)) + (await page.evaluate(() => location.hash)));
    await page.click('dialog[open] button:has-text("Ja, verwerfen")'); await warte(page, 800);
    pruefe("E14b" + nm, "„Ja, verwerfen“: erstes Thema offen, Adresse beim ersten Thema", (await aktivesThema(page)) === "fahrschule" && (await page.evaluate(() => location.hash)) === "#einstellungen?thema=fahrschule" ? null : (await aktivesThema(page)) + (await page.evaluate(() => location.hash)));
    await page.goBack(); await warte(page, 600);
    pruefe("E14c" + nm, "kein zusätzlicher Verlaufseintrag: ein weiteres Zurück verlässt das Thema „Mit Eingabe“ (nicht wieder dorthin)", !/thema=dreck/.test(await page.evaluate(() => location.hash)) ? null : "wieder bei dreck");
    pruefe("E12q" + nm, "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }
  // ---- Prüf-Team zu Schritt 3: Handy-Knöpfe, Fehler an der Karte, später ankommende Werte, kleine Punkte ----
  for (const [b, h] of [[360, 740], [412, 860]]) {
    const { page, ctx, konsole } = await oeffne({ breite: b, hoehe: h, hash: "#einstellungen?thema=loeschen" });
    const nm = ` ${b}x${h}`;
    await page.fill("input[name=tage]", "45"); await page.click('form[data-es-ke="tage"] button[type=submit]'); await warte(page, 500);
    const k = await page.evaluate(() => { const f = document.querySelector('form[data-es-ke="tage"]'), bs = [...f.querySelectorAll(".es-fuss .knopf")].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((x) => { const r = x.getBoundingClientRect(); return { t: x.textContent.trim(), top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width) }; }); const wb = f.querySelector(".es-fuss").getBoundingClientRect(); return { bs, fuss: Math.round(wb.width), toast: !!document.querySelector(".toast.zeigen") && /gespeichert/i.test(document.querySelector(".toast.zeigen").textContent) }; });
    pruefe("E15a" + nm, "zwei Knöpfe untereinander, volle Breite, gleiche Höhe ≥ 44, „Speichern“ oben, einzeilig", k.bs.length === 2 && /Speichern/.test(k.bs[0].t) && /Standard/.test(k.bs[1].t) && k.bs[0].top < k.bs[1].top && k.bs.every((x) => x.h >= 44 && x.h === k.bs[0].h && x.w >= k.fuss - 2 && x.h < 60) ? null : JSON.stringify(k));
    pruefe("E15b" + nm, "kein Toast „Einstellungen gespeichert“ (nur die Meldung an der Karte)", !k.toast && /Gespeichert/.test(await page.locator('form[data-es-ke="tage"] .es-keok').innerText()) ? null : JSON.stringify(k));
    await page.fill("input[name=tage]", "3"); await page.click('form[data-es-ke="tage"] button[type=submit]'); await warte(page, 700);
    const f = await page.evaluate(() => { const i = document.querySelector("input[name=tage]"), e = document.querySelector('form[data-es-ke="tage"] .es-kefehler'), r = e.getBoundingClientRect(); return { alarm: e.getAttribute("role"), text: e.textContent, invalid: i.getAttribute("aria-invalid"), fokus: document.activeElement === i, rot: i.closest(".es-wert").hasAttribute("data-fehler"), sichtbar: r.top >= 0 && r.bottom <= window.innerHeight && !e.hidden }; });
    pruefe("E15c" + nm, "Fehler an der Karte: role=alert, nennt „Papierkorb“ und 7 bis 90, Feld rot, aria-invalid, Fokus, im Bild", f.alarm === "alert" && /^Papierkorb: .*7 bis 90/.test(f.text) && f.invalid === "true" && f.fokus && f.rot && f.sichtbar ? null : JSON.stringify(f));
    await page.fill("input[name=tage]", "20");
    pruefe("E15d" + nm, "beim Tippen verschwindet der Fehler", (await page.locator('form[data-es-ke="tage"] .es-kefehler').isHidden()) ? null : "noch da");
    pruefe("E15e" + nm, "Zahl-Feld ohne Auf/Ab-Pfeile", await page.evaluate(() => getComputedStyle(document.querySelector("input[name=tage]")).appearance === "textfield" || getComputedStyle(document.querySelector("input[name=tage]")).webkitAppearance === "textfield") ? null : "Pfeile da");
    pruefe("E12r" + nm, "keine Konsolenfehler", konsole.length ? konsole : null);
    await ctx.close();
  }
  {
    const { page, ctx } = await oeffne({ hash: "#einstellungen?thema=loeschen" });
    pruefe("E15f", "„Standard: 30“ am Feld, solange nichts gespeichert ist; danach weg", /Standard: 30/.test(await page.locator("#esBox").innerText()) ? null : "fehlt");
    await page.fill("input[name=tage]", "40"); await page.click('form[data-es-ke="tage"] button[type=submit]'); await warte(page, 500);
    pruefe("E15g", "nach dem Speichern kein „Standard: 30“ mehr beim Papierkorb", !/Standard: 30/.test(await page.locator('form[data-es-ke="tage"]').innerText()) ? null : "noch da");
    // Werte kommen später an (KE nach dem Zeichnen): Feld zieht nach, Entwurf bleibt
    await page.fill("input[name=sekunden]", "12");
    await page.evaluate(() => { window.__FAKE.tabellen.fahrschule_einstellungen.push({ fahrschule_id: "fs-test-1", schluessel: "fahrstunden.sonderfahrt", wert: { minuten: 60 } }); return KE.lade(supa, "fs-test-1"); });
    await warte(page, 500);
    pruefe("E15h", "später angekommener Wert zieht das Feld nach (Sonderfahrt 60), Entwurf (Rückgängig 12) bleibt", (await page.evaluate(() => KR.sonderMinuten())) === 60 && (await page.inputValue("input[name=sekunden]")) === "12" ? null : "Entwurf weg");
    await page.fill("input[name=sekunden]", "6");
    await setzeHash(page, "#einstellungen?thema=kalender");
    pruefe("E15i", "Kalender-Thema zeigt 60", (await page.inputValue("input[name=minuten]")) === "60" && !/in der App\s*$/m.test(await page.locator("#esBox .es-wert.es-text").allInnerTexts().then((a) => a.join("\n"))) ? null : await page.inputValue("input[name=minuten]"));
    pruefe("E15j", "Arbeitszeiten: Hinweiszeile ohne Feldoptik; Satz „Gilt auch für ältere Termine“; Abschnitt „Sonderfahrt“, Feld „Länge“", (await page.locator("#esBox .es-zeile .es-wert.es-text").count()) === 0 && /Arbeitszeiten stellt jeder Fahrlehrer/.test(await page.locator("#esBox").innerText()) && /Gilt auch für ältere Termine im Nachweis\./.test(await page.locator("#esBox").innerText()) && /^Länge/m.test(await page.locator("#esBox .es-name").first().innerText()) ? null : await page.locator("#esBox").innerText());
    await ctx.close();
  }
  {
    const { page, ctx } = await oeffne({ breite: 360, hoehe: 740, hash: "#einstellungen" });
    pruefe("E15k", "Handy-Themenliste ohne offenes Thema: kein Thema wirkt ausgewählt", await page.evaluate(() => { const a = document.querySelector('.es-thema[aria-current="page"]'); const c = getComputedStyle(a); return c.fontWeight === "500" && (c.boxShadow === "none" || /^0px 0px 0px 0px/.test(c.boxShadow)) && c.backgroundColor === "rgba(0, 0, 0, 0)"; }) ? null : "ausgewählt");
    await ctx.close();
  }
  // E16 nach F5: Zurück, „Weiter bearbeiten“, noch einmal Zurück fragt wieder
  {
    const { page, ctx } = await oeffne({ vorher: DRECK, hash: "#einstellungen?thema=fahrschule" });
    await page.click('.es-thema[data-es-thema="dreck"]'); await warte(page, 300);
    await page.fill("#dr", "abc");
    await page.evaluate(() => { buVerlauf.length = 0; });
    await page.goBack(); await warte(page, 800);
    pruefe("E16a", "nach F5: Zurück fragt", /Änderungen verwerfen\?/.test(await frage(page)) ? null : "keine Frage");
    await fortfahren(page); await warte(page, 300);
    pruefe("E16b", "„Weiter bearbeiten“: Eingabe da, Adresse beim Thema", (await page.inputValue("#dr")) === "abc" && (await page.evaluate(() => location.hash)) === "#einstellungen?thema=dreck" ? null : await page.evaluate(() => location.hash));
    await page.goBack(); await warte(page, 800);
    pruefe("E16c", "noch einmal Zurück: fragt wieder (nicht still weg)", /Änderungen verwerfen\?/.test(await frage(page)) && (await page.inputValue("#dr")) === "abc" ? null : "keine Frage");
    await page.click('dialog[open] button:has-text("Ja, verwerfen")'); await warte(page, 800);
    pruefe("E16d", "„Ja, verwerfen“: erstes Thema", (await aktivesThema(page)) === "fahrschule" ? null : await aktivesThema(page));
    await ctx.close();
  }
} finally {
  await browser.close(); server.close();
}
console.log(`\n${ok} ok, ${bad} Fehler`);
process.exit(bad ? 1 : 0);
