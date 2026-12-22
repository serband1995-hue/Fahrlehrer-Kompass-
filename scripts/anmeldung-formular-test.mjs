// R2 / T2: öffentliche Seite anmelden.html (Anmeldeformular und Vertrag) im Browser, mit Attrappe für die Edge Function.
// Prüft: handytauglich (360/412 hoch, 740 quer, PC), keine seitliche Wischbarkeit, Eingabefelder ≥ 16 px und Knöpfe ≥ 44 px, Prüfmeldungen,
// Schritte mit Zurück-Taste des Browsers, Honigtopf (unsichtbar, nicht erreichbar), nur die nötigen Felder werden gesendet,
// Danke-Seite (Zurück bleibt dort), Fehlermeldungen vom Server, Link aus/falsch, Datenschutz-Kurzsatz ohne Link, Vertrag (lesen, unterschreiben, Eltern, abgelaufen).
// Bilder: Umgebungsvariable ANMELDUNG_BILDER=/pfad
// Aufruf: NODE_PATH=$(npm root -g) node scripts/anmeldung-formular-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2" };
const BILDER = process.env.ANMELDUNG_BILDER || "";
if (BILDER) await mkdir(BILDER, { recursive: true });
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "anmelden.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/anmelden.html`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let okZahl = 0, fehlerZahl = 0;
async function pruefe(id, text, fn) {
  let r; try { r = await fn(); } catch (e) { r = "Test-Ausnahme: " + String(e.message || e).split("\n")[0]; }
  if (r === undefined || r === null || r === true || (Array.isArray(r) && !r.length)) { okZahl++; console.log(`ok  ${id} ${text}`); return; }
  fehlerZahl++; console.log(`FEHLER  ${id} ${text}: ${Array.isArray(r) ? r.join(" · ") : r}`);
}
const warte = (p, ms = 150) => p.waitForTimeout(ms);
const SIG = "data:image/jpeg;base64," + (await readFile(join(ROOT, "scripts/anmeldung-unterschrift.b64"), "utf8")).trim();

// Attrappe der Edge Function. Z.antwort = (body) → { status, body } überschreibt je Test
const Z = { anfragen: [], antwort: null };
const LINK = "a1".repeat(32), LINK_AUS = "b2".repeat(32), V_SCHUELER = "c3".repeat(32), V_ELTERN = "d4".repeat(32), V_ALT = "e5".repeat(32), V_FERTIG = "f6".repeat(32);
const VERTRAG = (rolle, extra = {}) => ({ ok: true, rolle, abgelaufen: false, schon: false, fertig: false, eltern_noetig: true, eltern_bis: "2027-01-04T10:00:00Z", name: "Jule Jäger", fahrschule: "Fahrschule Muster", entwurf: "Entwurf – vom Anwalt prüfen lassen", text_version: "entwurf-2026-12-21",
  bloecke: [{ art: "titel", text: "Ausbildungsvertrag" }, { art: "hinweis", text: "Entwurf – vom Anwalt prüfen lassen. Dies ist eine Vorlage ohne Rechtsprüfung." }, { art: "ueberschrift", text: "§ 1 Vertragsparteien" }, { art: "zeile", label: "Fahrschule", wert: "Fahrschule Muster, Musterstraße 1, 12345 Musterstadt" }, { art: "zeile", label: "Fahrschüler/in", wert: "Jule Jäger" }, { art: "ueberschrift", text: "§ 2 Gegenstand" }, { art: "absatz", text: "Die Fahrschule bildet aus. ".repeat(12) }, { art: "ueberschrift", text: "§ 9 Minderjährige" }, { art: "absatz", text: "Auch ein Elternteil unterschreibt." }], ...extra });
function standard(b) {
  if (b.action === "info") return b.t === LINK ? { status: 200, body: { ok: true, fahrschule: "Fahrschule Muster", ts: Date.now() - 20000, sig: "x".repeat(32), vertrag: false } } : { status: 404, body: { error: "Diesen Anmeldelink gibt es nicht oder er ist gerade ausgeschaltet." } };
  if (b.action === "senden") return { status: 200, body: { ok: true } };
  if (b.action === "vertrag_laden") {
    if (b.v === V_SCHUELER) return { status: 200, body: VERTRAG("schueler") };
    if (b.v === V_ELTERN) return { status: 200, body: VERTRAG("eltern") };
    if (b.v === V_ALT) return { status: 200, body: VERTRAG("eltern", { abgelaufen: true }) };
    if (b.v === V_FERTIG) return { status: 200, body: VERTRAG("schueler", { schon: true, fertig: true }) };
    return { status: 404, body: { error: "Diesen Vertragslink gibt es nicht oder er ist nicht mehr gültig." } };
  }
  if (b.action === "vertrag_unterschreiben") return { status: 200, body: { ok: true, fertig: false, wartet_auf: b.name === undefined ? "eltern" : "schueler" } };
  return { status: 400, body: { error: "?" } };
}
async function neueSeite(viewport, { dunkel = false } = {}) {
  const ctx = await browser.newContext({ viewport, colorScheme: dunkel ? "dark" : "light", hasTouch: viewport.width < 800 });
  const page = await ctx.newPage(); const js = []; page.on("pageerror", (e) => js.push(String(e)));
  await page.route("**/functions/v1/public-anmeldung", async (r) => {
    const b = JSON.parse(r.request().postData() || "{}"); Z.anfragen.push(b);
    const a = (Z.antwort && Z.antwort(b)) || standard(b);
    await r.fulfill({ status: a.status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(a.body) });
  });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  return { ctx, page, js };
}
const mass = (page) => page.evaluate(() => {
  const breit = document.documentElement.scrollWidth - innerWidth;
  const ctrl = [...document.querySelectorAll("input:not([type=checkbox]):not(.honig input), select, textarea, button, a.knopf, .wahl span")].filter((e) => e.getClientRects().length && !e.closest(".honig"));
  const klein = ctrl.filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => (e.id || e.textContent.trim() || e.tagName).slice(0, 24));
  const schrift = [...document.querySelectorAll("input:not([type=checkbox]), select, textarea")].filter((e) => e.getClientRects().length && !e.closest(".honig") && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id);
  const ueberRand = ctrl.filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 0.5 || r.left < -0.5; }).map((e) => e.id || e.textContent.trim().slice(0, 20));
  return { breit, klein, schrift, ueberRand };
});
const foto = async (page, name) => { if (BILDER) await page.screenshot({ path: join(BILDER, name + ".png"), fullPage: true }); };
async function fuelle1(page, o = {}) {
  const v = { vorname: "Mia", nachname: "Muster", geburtsdatum: "2000-05-17", telefon: "0151 2345678", email: "mia@example.org", ...o };
  for (const [k, w] of Object.entries(v)) await page.fill("#f_" + k, w);
}
async function fuelle2(page) {
  await page.fill("#f_strasse", "Weg 1"); await page.fill("#f_plz", "12345"); await page.fill("#f_ort", "Musterstadt"); await page.selectOption("#f_klasse", "B+BE");
  await page.locator(".vb label", { hasText: /^AM$/ }).click(); await page.locator(".vb label", { hasText: /^B$/ }).first().click();
}

// ---------- Formular ----------
for (const [n, vp] of [["360 hoch", { width: 360, height: 740 }], ["412 hoch", { width: 412, height: 915 }], ["740 quer", { width: 740, height: 360 }], ["PC 1366", { width: 1366, height: 860 }]]) {
  const { ctx, page, js } = await neueSeite(vp);
  await page.goto(basis + "?t=" + LINK); await page.waitForSelector("#f_vorname"); await warte(page, 200);
  const k = n.replace(/ /g, "-");
  await pruefe("A1", `[${n}] Schritt 1: Kopf mit Fahrschule, Schrittanzeige „1/3“, nicht seitlich wischbar, Felder ≥ 16 px, Knöpfe ≥ 44 px`, async () => {
    const m = await mass(page), t = await page.textContent("main");
    const f = []; if (m.breit > 0) f.push("wischbar +" + m.breit); if (m.klein.length) f.push("zu klein: " + m.klein); if (m.schrift.length) f.push("Schrift < 16: " + m.schrift); if (m.ueberRand.length) f.push("über den Rand: " + m.ueberRand);
    if (!/Fahrschule Muster/.test(t) || !/1\s*\/3/.test(t)) f.push("Kopf fehlt: " + t.slice(0, 80)); return f;
  });
  await foto(page, `anmelden-1-${k}`);
  if (n === "412 hoch") {
    await pruefe("A2", "Schritt 1 leer abschicken: Meldungen an jedem Feld, bleibt auf Schritt 1, Fokus im ersten falschen Feld", async () => {
      await page.click("#weiter"); await warte(page);
      const meld = await page.locator("[role=alert]:visible").count(), invalid = await page.locator("[aria-invalid=true]").count(), fokus = await page.evaluate(() => document.activeElement.id);
      return (meld >= 5 && invalid >= 5 && fokus === "f_vorname" && /1\s*\/3/.test(await page.textContent("main"))) || `Meldungen ${meld}, markiert ${invalid}, Fokus ${fokus}`;
    });
    await foto(page, "anmelden-1-fehler-412");
    await pruefe("A2b", "Datum deutsch (lang=de) mit Hinweis „Tag.Monat.Jahr“; Datenschutz-Kurzsatz schon in Schritt 1 (ohne Link); „unter 18“-Hinweis nur für Minderjährige", async () => {
      const f = []; if ((await page.getAttribute("#f_geburtsdatum", "lang")) !== "de" || !/Tag\.Monat\.Jahr/.test(await page.textContent("main"))) f.push("Datum nicht deutsch");
      if (!/Datenschutz: Deine Angaben nutzt deine Fahrschule nur für deine Anmeldung/.test(await page.textContent("#dsKurz")) || (await page.locator("#dsKurz a").count())) f.push("Datenschutz-Kurzsatz");
      await page.fill("#f_geburtsdatum", new Date(Date.now() - 16.5 * 365.25 * 864e5).toISOString().slice(0, 10)); await warte(page, 100); if (await page.isHidden("#u18")) f.push("kein Hinweis unter 18");
      await page.fill("#f_geburtsdatum", "2000-05-17"); await warte(page, 100); if (!(await page.isHidden("#u18"))) f.push("Hinweis bei Erwachsenem"); await page.fill("#f_geburtsdatum", ""); return f; });
    await pruefe("A3", "Zu jung (Geburtsdatum vor 10 Jahren) wird freundlich abgewiesen", async () => {
      await fuelle1(page, { geburtsdatum: new Date(Date.now() - 10 * 365.25 * 864e5).toISOString().slice(0, 10) }); await page.click("#weiter"); await warte(page);
      return /zu jung/.test(await page.textContent("#e_geburtsdatum")) || "keine Meldung";
    });
    await fuelle1(page); await page.click("#weiter"); await page.waitForSelector("#f_strasse"); await warte(page, 200);
    await foto(page, "anmelden-2-412");
    await pruefe("A4", "Schritt 2: Straße, PLZ, Ort, Klasse, Vorbesitz; PLZ mit 4 Ziffern und fehlende Klasse werden gemeldet", async () => {
      await page.fill("#f_strasse", "Weg 1"); await page.fill("#f_plz", "1234"); await page.fill("#f_ort", "Musterstadt"); await page.click("#weiter"); await warte(page);
      const t = await page.textContent("main"); const m = await mass(page);
      return (/5 Ziffern/.test(t) && /Klasse wählen/.test(t) && m.breit <= 0 && !m.klein.length) || `Text: ${t.slice(0, 160)} · ${JSON.stringify(m)}`;
    });
    await pruefe("A5", "Zurück-Taste des Browsers: Schritt 2 → 1 (Eingaben bleiben) → vor → 2", async () => {
      await page.goBack(); await page.waitForSelector("#f_vorname"); await warte(page, 150);
      const w = await page.inputValue("#f_vorname") + "|" + await page.inputValue("#f_telefon");
      await page.goForward(); await page.waitForSelector("#f_strasse"); await warte(page, 150);
      return (w === "Mia|0151 2345678" && /2\s*\/3/.test(await page.textContent("main")) && (await page.inputValue("#f_strasse")) === "Weg 1") || `Werte: ${w}`;
    });
    await pruefe("A6", "Knopf „‹ Zurück“ in der Seite = Zurück-Taste", async () => { await page.click("#zurueck"); await page.waitForSelector("#f_vorname"); return /1\s*\/3/.test(await page.textContent("main")) || "nicht auf Schritt 1"; });
    await page.click("#weiter"); await page.waitForSelector("#f_strasse"); await fuelle2(page); await page.click("#weiter"); await page.waitForSelector("#f_nachricht"); await warte(page, 200);
    await foto(page, "anmelden-3-412");
    await pruefe("A7", "Schritt 3: Honigtopf unsichtbar und nicht erreichbar, Datenschutz-Haken Pflicht, Kurzsatz ohne Link (RECHTSTEXTE_FUER_ALLE = false)", async () => {
      const r = await page.evaluate(() => { const h = document.getElementById("f_webseite"), b = h.getBoundingClientRect(); return { tab: h.tabIndex, hidden: !!h.closest("[aria-hidden=true]"), links: [...document.querySelectorAll("a[href*=datenschutz]")].length, links2: document.querySelectorAll("main a").length, aussen: b.right < 0 || b.width <= 1, fokus: (() => { const alle = [...document.querySelectorAll("input,select,textarea,button,a")].filter((e) => e.tabIndex >= 0 && e.getClientRects().length); return alle.includes(h); })() }; });
      const f = []; if (r.tab !== -1 || !r.hidden || r.fokus) f.push("Honigtopf erreichbar " + JSON.stringify(r)); if (!r.aussen) f.push("Honigtopf im Bild"); if (r.links2) f.push("Link auf der Seite: " + r.links2);
      await page.click("#weiter"); await warte(page); if (!/Datenschutzhinweis gelesen/.test(await page.textContent("#e_datenschutz"))) f.push("keine Meldung ohne Haken"); return f;
    });
    await pruefe("A8", "Server meldet 429 (zu viele): Meldung im Formular, Eingaben bleiben, kein Weiterspringen", async () => {
      Z.antwort = (b) => (b.action === "senden" ? { status: 429, body: { error: "Von diesem Gerät kamen gerade sehr viele Anmeldungen." } } : null);
      await page.check("#f_datenschutz"); await page.click("#weiter"); await warte(page, 300); Z.antwort = null;
      return (/sehr viele Anmeldungen/.test(await page.textContent("main")) && /3\s*\/3/.test(await page.textContent("main")) && (await page.isChecked("#f_datenschutz"))) || "Text: " + (await page.textContent("main")).slice(0, 120);
    });
    await pruefe("A9", "Server meldet Fehler an einem Feld (400 mit feld=email): springt zu Schritt 1, Feld markiert", async () => {
      Z.antwort = (b) => (b.action === "senden" ? { status: 400, body: { error: "Bitte eine gültige E-Mail-Adresse eintragen.", feld: "email" } } : null);
      await page.click("#weiter"); await warte(page, 300); Z.antwort = null;
      const ok = /1\s*\/3/.test(await page.textContent("main")) && (await page.getAttribute("#f_email", "aria-invalid")) === "true" && (await page.evaluate(() => history.state && history.state.s)) === 1; // Verlauf zeigt auf Schritt 1
      await page.click("#weiter"); await page.waitForSelector("#f_strasse"); await page.click("#weiter"); await page.waitForSelector("#f_nachricht"); await page.check("#f_datenschutz");
      return ok || "nicht bei Schritt 1";
    });
    await pruefe("A10", "Abschicken: genau die nötigen Felder, Honigtopf leer, Zeitmarke dabei; dann Danke-Seite", async () => {
      Z.anfragen.length = 0; await page.fill("#f_nachricht", "Ich fahre lieber nachmittags."); await page.click("#weiter"); await page.waitForSelector(".fertig"); await warte(page, 150);
      const b = Z.anfragen.find((x) => x.action === "senden");
      const soll = ["action", "datenschutz", "email", "geburtsdatum", "klasse", "nachname", "nachricht", "ort", "plz", "sig", "strasse", "t", "telefon", "ts", "vorbesitz", "vorname", "webseite"];
      const f = []; if (!b) return "keine Anfrage"; if (JSON.stringify(Object.keys(b).sort()) !== JSON.stringify(soll)) f.push("Felder: " + Object.keys(b).sort());
      if (b.webseite !== "" || b.klasse !== "B+BE" || JSON.stringify(b.vorbesitz) !== '["AM","B"]' || b.datenschutz !== true || b.t !== LINK) f.push("Werte: " + JSON.stringify(b)); return f;
    });
    await foto(page, "anmelden-danke-412");
    await pruefe("A11", "Danke-Seite: Zurück-Taste zeigt wieder „Danke“ (kein leeres Formular zum zweiten Absenden), nichts mehr im Speicher", async () => {
      await page.goBack(); await warte(page, 200);
      const t = await page.textContent("main"), felder = await page.locator("input[type=text]:visible").count();
      return (/Danke, deine Anmeldung ist da/.test(t) && felder === 0) || "Text: " + t.slice(0, 100);
    });
    await pruefe("A12", "keine JS-Fehler", () => js.length === 0 || js);
  }
  await ctx.close();
}
{ // dunkel
  const { ctx, page } = await neueSeite({ width: 412, height: 915 }, { dunkel: true });
  await page.goto(basis + "?t=" + LINK); await page.waitForSelector("#f_vorname"); await foto(page, "anmelden-1-412-dunkel");
  await pruefe("A13", "Dunkler Modus: Hintergrund dunkel, Text hell", async () => { const c = await page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).color]); return (c[0] === "rgb(27, 31, 39)" && c[1] === "rgb(236, 239, 244)") || c.join(" / "); });
  await ctx.close();
}
{ // Link-Fälle
  const { ctx, page, js } = await neueSeite({ width: 412, height: 915 });
  await page.goto(basis); await page.waitForSelector(".meldung"); await pruefe("A14", "ohne Link: freundlicher Hinweis", async () => /Link deiner Fahrschule/.test(await page.textContent("main")) || "falscher Text");
  await page.goto(basis + "?t=" + LINK_AUS); await page.waitForSelector(".meldung"); await pruefe("A15", "Link ausgeschaltet/unbekannt: „gibt es nicht oder ist ausgeschaltet“, kein Formular", async () => (/gerade ausgeschaltet/.test(await page.textContent("main")) && (await page.locator("form").count()) === 0) || "falsch");
  await foto(page, "anmelden-link-aus-412");
  await page.goto(basis + "?t=" + LINK); await page.waitForSelector("#f_vorname"); Z.antwort = (b) => (b.action === "info" ? null : null);
  await ctx.close();
}
{ // Zeitsperre-Antwort „zu alt“: Seite zum Neuladen anbieten
  const { ctx, page } = await neueSeite({ width: 412, height: 915 });
  await page.goto(basis + "?t=" + LINK); await page.waitForSelector("#f_vorname"); await fuelle1(page); await page.click("#weiter"); await page.waitForSelector("#f_strasse"); await fuelle2(page); await page.click("#weiter"); await page.waitForSelector("#f_nachricht"); await page.check("#f_datenschutz");
  Z.antwort = (b) => (b.action === "senden" ? { status: 400, body: { error: "Die Seite war zu lange offen. Bitte lade sie neu und fülle das Formular noch einmal aus.", zeit: "zu_alt" } } : null);
  await page.click("#weiter"); await warte(page, 300); Z.antwort = null;
  await pruefe("A16", "Zeitmarke zu alt: Hinweis mit Knopf „Seite neu laden“", async () => (/zu lange offen/.test(await page.textContent("main")) && (await page.locator("a.knopf:has-text('Seite neu laden')").count()) === 1) || "falsch");
  await ctx.close();
}

// ---------- Vertrag ----------
async function zeichne(page) { const c = await page.locator("#unterschrift").boundingBox(); await page.mouse.move(c.x + 20, c.y + 90); await page.mouse.down(); for (let i = 0; i <= 30; i++) await page.mouse.move(c.x + 20 + i * 8, c.y + 90 + Math.sin(i / 3) * 40); await page.mouse.up(); }
for (const [n, vp] of [["360 hoch", { width: 360, height: 740 }], ["412 hoch", { width: 412, height: 915 }], ["740 quer", { width: 740, height: 360 }]]) {
  const { ctx, page, js } = await neueSeite(vp);
  await page.goto(basis + "?v=" + V_SCHUELER); await page.waitForSelector("#zurUnterschrift"); await warte(page, 200);
  await pruefe("V1", `[${n}] Vertrag lesen: „Entwurf – vom Anwalt prüfen lassen“ oben, Angaben eingesetzt, nicht wischbar, Knopf ≥ 44 px`, async () => {
    const t = await page.textContent("main"), m = await mass(page); const f = [];
    if (!/Entwurf – vom Anwalt prüfen lassen/.test(t) || !/Jule Jäger/.test(t) || !/§ 9 Minderjährige/.test(t)) f.push("Text fehlt"); if (m.breit > 0) f.push("wischbar +" + m.breit); if (m.klein.length) f.push("zu klein " + m.klein); return f;
  });
  if (n === "412 hoch") {
    await foto(page, "vertrag-1-412");
    await page.click("#zurUnterschrift"); await page.waitForSelector("#unterschrift"); await warte(page, 200); await foto(page, "vertrag-2-412");
    await pruefe("V2", "Unterschreiben: Zurück-Taste geht zum Text, vor wieder zur Unterschrift", async () => {
      await page.goBack(); await page.waitForSelector("#zurUnterschrift"); const a = await page.locator("#unterschrift").count(); await page.goForward(); await page.waitForSelector("#unterschrift"); return (a === 0 && (await page.locator("#unterschrift").count()) === 1) || "Schritte stimmen nicht";
    });
    await pruefe("V3", "Ohne Unterschrift / ohne Haken wird nichts gesendet, Meldung steht da", async () => {
      Z.anfragen.length = 0; await page.click("#vAbsenden"); await warte(page, 150); const m1 = await page.textContent("#vMeld");
      await zeichne(page); await page.click("#vAbsenden"); await warte(page, 150); const m2 = await page.textContent("#vMeld");
      return (/im Feld unterschreiben/.test(m1) && /gelesen/.test(m2) && !Z.anfragen.some((x) => x.action === "vertrag_unterschreiben")) || `${m1} / ${m2}`;
    });
    await pruefe("V4", "Unterschrift löschen („Neu unterschreiben“) macht das Feld leer", async () => { await page.click("#vLoeschen"); await page.check("#vGelesen"); await page.click("#vAbsenden"); await warte(page, 150); return /im Feld unterschreiben/.test(await page.textContent("#vMeld")) || "ging trotzdem"; });
    await pruefe("V5", "Unterschreiben: JPEG-Bild (weißer Grund) und Haken werden gesendet; danach „fehlt noch Elternteil“", async () => {
      await zeichne(page); Z.anfragen.length = 0; await page.click("#vAbsenden"); await page.waitForSelector(".fertig"); const b = Z.anfragen.find((x) => x.action === "vertrag_unterschreiben");
      const t = await page.textContent("main"); const f = [];
      if (!b || !/^data:image\/jpeg;base64,/.test(b.unterschrift) || b.unterschrift.length < 1500 || b.bestaetigt !== true || b.v !== V_SCHUELER || b.name !== undefined) f.push("Anfrage: " + JSON.stringify(b).slice(0, 120));
      if (!/Elternteil/.test(t)) f.push("Text: " + t.slice(0, 100)); return f;
    });
    await foto(page, "vertrag-3-fertig-412");
    await pruefe("V6", "Nach dem Unterschreiben bringt Zurück wieder „fertig“, nicht das Unterschriftsfeld", async () => { await page.goBack(); await warte(page, 200); return ((await page.locator("#unterschrift").count()) === 0 && (await page.locator(".fertig").count()) === 1) || "Feld wieder da"; });
    await pruefe("V6b", "Hochkant öffnen, quer drehen: Feld wird neu angepasst, ist leer, Hinweis; quer gezeichnet liegt der Strich unter dem Stift (Tinte sichtbar); Hochkant-Strich ohne Anpassung zählt nicht", async () => {
      const f = [];
      await page.goto(basis + "?v=" + V_SCHUELER); await page.waitForSelector("#zurUnterschrift"); await page.click("#zurUnterschrift"); await page.waitForSelector("#unterschrift"); await zeichne(page);
      await page.setViewportSize({ width: 915, height: 412 }); await warte(page, 600);
      const m = await page.evaluate(() => { const c = document.getElementById("unterschrift"), r = c.getBoundingClientRect(), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return { n, bw: c.width, rw: r.width, hinweis: document.getElementById("vMeld").hidden ? "" : document.getElementById("vMeld").textContent }; });
      if (m.n !== 0 || !/beim Drehen angepasst/.test(m.hinweis)) f.push("nicht geleert/kein Hinweis: " + JSON.stringify(m));
      await page.check("#vGelesen"); await page.click("#vAbsenden"); await warte(page, 150); if (!/im Feld unterschreiben/.test(await page.textContent("#vMeld"))) f.push("leeres Feld wurde akzeptiert");
      const c = await page.locator("#unterschrift").boundingBox(); await page.mouse.move(c.x + c.width - 30, c.y + 100); await page.mouse.down(); for (let i = 0; i <= 30; i++) await page.mouse.move(c.x + c.width - 30 - i * 12, c.y + 100 + Math.sin(i / 3) * 30); await page.mouse.up();
      // Kontrolle: die Tinte liegt am rechten Rand des Feldes, wo gezeichnet wurde (nicht verschoben)
      const rechts = await page.evaluate(() => { const c = document.getElementById("unterschrift"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let max = 0; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 40 && x > max) max = x; return max / c.width; });
      if (rechts < 0.85) f.push("Strich verschoben (rechter Rand bei " + rechts.toFixed(2) + ")");
      Z.anfragen.length = 0; await page.click("#vAbsenden"); await page.waitForSelector(".fertig", { timeout: 3000 }).catch(() => {}); if (!Z.anfragen.some((x) => x.action === "vertrag_unterschreiben")) f.push("quer gezeichnete Unterschrift nicht gesendet");
      await page.setViewportSize(vp); return f;
    });
    await pruefe("V7", "keine JS-Fehler", () => js.length === 0 || js);
  }
  await ctx.close();
}
{ // Eltern
  const { ctx, page } = await neueSeite({ width: 412, height: 915 });
  await page.goto(basis + "?v=" + V_ELTERN); await page.waitForSelector("#zurUnterschrift");
  await pruefe("V8", "Eltern-Link: Hinweis „gesetzlicher Vertreter von Jule Jäger“ und Ablaufdatum", async () => { const t = await page.textContent("main"); return (/gesetzlicher Vertreter von Jule Jäger/.test(t) && /\d{2}\.\d{2}\.\d{4}/.test(t)) || t.slice(0, 160); });
  await foto(page, "vertrag-eltern-1-412");
  await page.click("#zurUnterschrift"); await page.waitForSelector("#elternName"); await zeichne(page); await page.check("#vGelesen");
  await pruefe("V9", "Eltern: ohne Namen kein Absenden, mit Namen geht der Name mit", async () => {
    Z.anfragen.length = 0; await page.click("#vAbsenden"); await warte(page, 120); const m = await page.textContent("#vMeld");
    await page.fill("#elternName", "Elke Jäger"); await page.click("#vAbsenden"); await page.waitForSelector(".fertig"); const b = Z.anfragen.find((x) => x.action === "vertrag_unterschreiben");
    return (/Namen/.test(m) && b && b.name === "Elke Jäger") || `${m} / ${JSON.stringify(b).slice(0, 80)}`;
  });
  await ctx.close();
}
{ // abgelaufen, fertig, unbekannt
  const { ctx, page } = await neueSeite({ width: 412, height: 915 });
  await page.goto(basis + "?v=" + V_ALT); await page.waitForSelector(".meldung");
  await pruefe("V10", "Abgelaufener Eltern-Link: Hinweis, kein Unterschriftsfeld", async () => (/abgelaufen/.test(await page.textContent("main")) && (await page.locator("canvas").count()) === 0) || "falsch");
  await foto(page, "vertrag-abgelaufen-412");
  await page.goto(basis + "?v=" + V_FERTIG); await page.waitForSelector(".fertig"); await pruefe("V11", "Schon unterschrieben: Danke-Seite statt Formular", async () => (await page.locator("canvas").count()) === 0 || "Feld da");
  await page.goto(basis + "?v=" + "00".repeat(32)); await page.waitForSelector(".meldung"); await pruefe("V12", "Unbekannter Vertragslink: Hinweis", async () => /nicht mehr gültig/.test(await page.textContent("main")) || "falsch");
  await ctx.close();
}
{ // PC-Ansicht Foto
  const { ctx, page } = await neueSeite({ width: 1366, height: 860 });
  await page.goto(basis + "?v=" + V_SCHUELER); await page.waitForSelector("#zurUnterschrift"); await foto(page, "vertrag-1-pc");
  await ctx.close();
}
await browser.close(); server.close();
console.log(`\nAnmelde-Formular-Test: ${okZahl} ok, ${fehlerZahl} Fehler`);
process.exit(fehlerZahl ? 1 : 0);
