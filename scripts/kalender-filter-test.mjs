// W42 „Ordnung im Büro“ Schritt 1: Filterleiste und Filter-Blatt im Büro-Kalender.
// Vorführ-Daten (keine Datenbank), dazu erfundene Fahrlehrer und Autos, sodass es mindestens 10 Fahrlehrer und 8 Autos gibt.
//   K1 Kopf bis zum Kalender: höchstens 200 px am PC, 500 px am Handy (Tag, Woche, Monat, Jahr)
//   K2 Filterzeile bleibt eine Zeile (auch mit vielen Marken), überall: 360/412 hoch und quer, Tablet, PC, hell und dunkel
//   K3 Blatt: öffnet von rechts, schließt mit Fertig, ✕, Hintergrund, Esc, Zurück-Taste (Seite bleibt), Fokus, aria
//   K4 Auswahl/Abwahl zeigt genau die Termine wie vorher (eigene Nachrechnung), Adresse wie vorher (lehrer/auto/wl)
//   K5 Alle/Keinen, Suche im Abschnitt, Zurücksetzen (Blatt und Zeile), Marke ✕
//   K6 Terminarten: alter gespeicherter Wert gilt weiter; Woche: ein Fahrlehrer (wl); Druckkopf nennt die Filter
//   K7 Weniger Bewegung: Blatt ohne Animation
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/kalender-filter-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const { bauDaten } = require(join(ROOT, "buero-vorfuehrung.js"));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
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
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const HEUTE = new Date().toISOString().slice(0, 10);
const FOTOS = process.env.FOTOS || "";
let rot = 0, gruen = 0, ARTN = 12;
const pruefe = (bed, text) => { if (bed) { gruen++; console.log("ok    " + text); } else { rot++; console.log("ROT   " + text); } };
const warte = (p, ms = 250) => p.waitForTimeout(ms);

async function oeffne({ breite = 1440, hoehe = 900, hash = "#kalender", dunkel = false, weniger = false, speicher } = {}) {
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: dunkel ? "dark" : "light", reducedMotion: weniger ? "reduce" : "no-preference" });
  const page = await ctx.newPage(); page.setDefaultTimeout(6000);
  const konsole = [];
  page.on("console", (m) => { if (m.type() === "error" && !/\/logos\/[^/]+\.png/.test((m.location() || {}).url || "")) konsole.push(m.text()); });
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route("**/*", (r) => { const u = r.request().url(); if (/vendor\/supabase-js-/.test(u)) return r.fallback(); return u.startsWith(basis) ? r.continue() : r.abort(); });
  const daten = bauDaten(HEUTE);
  const t = daten.tabellen;
  // erfundene Zusatz-Fahrlehrer und -Autos (Testdaten, als solche erkennbar)
  ["Test-Franz", "Test-Greta", "Test-Hakan", "Test-Ida", "Test-Jonas"].forEach((n, i) => t.profiles.push({ id: "fl-x" + i, name: n + " Muster", email: "x" + i + "@example.org", rolle: "fahrlehrer", fahrschule_id: "fs-test-1", aktiv: true, agb_akzeptiert_version: "1.0", klassen: ["B"] }));
  ["Test-Polo 2", "Test-Golf 3", "Test-Transporter", "Test-Motorrad"].forEach((n, i) => t.fahrschule_fahrzeuge.push({ id: "fz-x" + i, fahrschule_id: "fs-test-1", name: n, typ: "schalt", aktiv: true, erstellt_am: "2026-01-01" }));
  await page.addInitScript(([d]) => { window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: { user: { id: "ad-1", email: "ad-1@example.org" } } }; }, [daten]);
  if (speicher) await page.addInitScript((sp) => { for (const [k, v] of Object.entries(sp)) localStorage.setItem(k, v); }, speicher);
  await page.goto(basis + "buero.html" + hash); await warte(page, 900);
  return { page, ctx, konsole };
}
const kopfHoehe = (page) => page.evaluate(() => { const v = document.querySelector("#ansicht"), i = v.querySelector(".kalender,.kh-gitter,.monat,.jahr"); return i ? Math.round(i.getBoundingClientRect().top - v.getBoundingClientRect().top) : 9999; });
// Filterzeile: alle sichtbaren Teile auf einer Höhe, nichts ragt heraus
const zeileEinzeilig = (page) => page.evaluate(() => {
  // Bis 900 px (seit v229): die Filter stehen als ein Satz in „.kh-filter“, daneben „Zurücksetzen“. Alles auf einer Höhe, nichts ragt heraus
  const hz = document.querySelector(".kh .kh-filter");
  if (innerWidth <= 900) {
    if (!hz) return "keine Filterzeile"; const r = hz.getBoundingClientRect(), k = [...hz.children].map((e) => e.getBoundingClientRect()), m = k.map((b) => Math.round(b.top + b.height / 2));
    if (r.height > 72) return "Zeile " + Math.round(r.height) + " px hoch"; if (m.some((x) => Math.abs(x - m[0]) > 2)) return "Teile auf verschiedenen Höhen " + m.join(",");
    if (hz.querySelector("span").scrollWidth > hz.querySelector("span").clientWidth + 1) return "Text abgeschnitten"; if (![...hz.querySelectorAll("button")].some((b) => b.textContent === "Zurücksetzen")) return "„Zurücksetzen“ fehlt";
    return k.some((b) => b.left < r.left - 1 || b.right > r.right + 1) ? "ragt heraus" : null;
  }
  const z = document.querySelector("[data-fl-zeile]"); if (!z) return "keine Filterzeile";
  const r = z.getBoundingClientRect();
  // Handy (≤ 600 px): die Suche steht darüber, Filter/Marken/Zurücksetzen bilden die eine Zeile
  const handy = innerWidth <= 600;
  const teile = [...z.querySelectorAll(handy ? ".fl-marke,.fl-mehr-li,.fl-reset" : ".fl-vorne,.fl-knopf,.fl-marke,.fl-mehr-li,.fl-reset")].filter((e) => e.offsetParent !== null);
  if (handy) { const a = z.querySelector(".fl-vorne").getBoundingClientRect(), k = z.querySelector(".fl-knopf").getBoundingClientRect(); if (Math.abs((a.top + a.height / 2) - (k.top + k.height / 2)) > 2) return "Handy: Suche und Filter nicht nebeneinander"; }
  const mitten = teile.map((e) => { const b = e.getBoundingClientRect(); return Math.round(b.top + b.height / 2); });
  if (r.height > (handy ? 104 : 52)) return "Zeile " + Math.round(r.height) + " px hoch";
  if (mitten.some((m) => Math.abs(m - mitten[0]) > 2)) return "Teile auf verschiedenen Höhen " + mitten.join(",");
  const raus = teile.filter((e) => { const b = e.getBoundingClientRect(); return b.right > r.right + 1 || b.left < r.left - 1; });
  if (raus.length) return "ragt heraus: " + raus.map((e) => e.className).join(",");
  return null;
});
const ueberlauf = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1 ? `Seite ${document.documentElement.scrollWidth} > ${window.innerWidth}` : null);
const blattAuf = async (page) => { await page.click("#kFilterKnopf"); await warte(page, 450); };
const blattOffen = (page) => page.evaluate(() => !!document.querySelector(".fl-blatt[open]"));
const fertig = async (page) => { await page.click(".fl-blatt .fl-fertig"); await warte(page, 500); };
const eingabe = (page, abschnitt, wert) => page.locator(`.fl-blatt [data-fl-id="${abschnitt}"] input[value="${wert}"]`);
// Was die Tagesansicht zeigen muss – unabhängig nachgerechnet (Regeln wie vor W42: Fahrlehrer/Auto/Terminart)
const erwartet = (page) => page.evaluate(() => {
  const tag = kTag();
  const p = (n) => { const m = location.hash.match(new RegExp("[?&]" + n + "=([^&]*)")); return m ? decodeURIComponent(m[1]) : ""; };
  const lw = p("lehrer").split(",").filter(Boolean), aw = p("auto").split(",").filter(Boolean);
  let arten = []; try { arten = JSON.parse(localStorage.getItem("buero-kalender-arten") || "[]"); } catch (e) {}
  const aktiv = S.lehrer.filter((l) => l.aktiv !== false && (!lw.length || lw.includes(l.id))).map((l) => l.id);
  const norm = (x) => String(x == null ? "" : x).trim().toLowerCase().replace(/\s+/g, " ");
  const autoNamen = S.fahrzeuge.filter((f) => aw.includes(f.id)).map((f) => norm(f.name || f.bezeichnung));
  return S.termine.filter((t) => t.datum === tag && t.von && t.bis && aktiv.includes(t.fahrlehrer_id) && (!arten.length || arten.includes(t.art))
    && (!aw.length || (t.fahrzeug && autoNamen.includes(norm(t.fahrzeug))))
    && KR.hm2min(t.bis) > K_START && KR.hm2min(t.von) < K_ENDE).map((t) => t.id).sort().join(",");
});
const gezeigt = (page) => page.evaluate(() => [...document.querySelectorAll(".k-termin[data-termin]")].map((b) => b.dataset.termin).sort().join(","));

// K1/K2: Größen, hell und dunkel
const GROESSEN = [["PC", 1440, 900, 200], ["PC klein", 1280, 800, 200], ["Tablet hoch", 820, 1180, 500], ["Tablet quer", 1180, 820, 500], ["Handy 360 hoch", 360, 780, 500], ["Handy 412 hoch", 412, 900, 500], ["Handy 360 quer", 780, 360, 500], ["Handy 412 quer", 900, 412, 500]];
for (const dunkel of [false, true]) for (const [name, b, h, grenze] of GROESSEN) {
  if (dunkel && !/PC$|360 hoch|Tablet quer/.test(name)) continue; // dunkel: die drei Hauptgrößen
  const N = `${name}${dunkel ? " dunkel" : ""}`;
  // viele aktive Filter, damit die Marken nicht alle passen
  const { page, ctx, konsole } = await oeffne({ breite: b, hoehe: h, dunkel, hash: "#kalender?lehrer=fl-1,fl-2,fl-3&auto=fz-1", speicher: { "buero-kalender-arten": '["fahrstunde","pruefung"]' } });
  for (const ans of ["", "woche", "monat", "jahr"]) {
    if (ans) { await page.evaluate((a) => setzeFilter("kalender", { ansicht: a }), ans); await warte(page, 250); }
    const k = await kopfHoehe(page);
    pruefe(k <= grenze, `K1 ${N} ${ans || "tag"}: Kopf ${k} px ≤ ${grenze}`);
    const z = await zeileEinzeilig(page);
    pruefe(!z, `K2 ${N} ${ans || "tag"}: Filterzeile einzeilig ${z || ""}`);
    const u = await ueberlauf(page);
    pruefe(!u, `K2 ${N} ${ans || "tag"}: nichts läuft seitlich über ${u || ""}`);
  }
  await page.evaluate(() => setzeFilter("kalender", { ansicht: "" })); await warte(page, 250);
  const marken = await page.evaluate(() => ({ alle: document.querySelectorAll(".fl-marke").length, sicht: [...document.querySelectorAll(".fl-marke")].filter((e) => e.offsetParent).length, mehr: (document.querySelector(".fl-mehr-li:not([hidden]) .fl-mehr") || {}).textContent || "" }));
  if (b <= 900) { const satz = await page.evaluate(() => document.querySelector(".kh-filter span").textContent); pruefe(/^3 von \d+ Fahrlehrern, .+, 2 von 12 Terminarten$/.test(satz), `K2 ${N}: die Zeile nennt alle drei Filter („${satz}“)`); } // Handy (seit v229): Worte statt Marken
  else pruefe(marken.alle === 3 && (marken.sicht === 3 || marken.mehr === "+" + (3 - marken.sicht)) && (b > 600 || marken.sicht >= 1), `K2 ${N}: 3 Marken, ${marken.sicht} sichtbar${marken.mehr ? ", Rest als " + marken.mehr : ""}`);
  const knopf = await page.evaluate(() => { const k = document.querySelector("#kFilterKnopf"); return k && k.getAttribute("aria-label"); });
  pruefe(knopf === "Filter, 3 aktiv", `K2 ${N}: Knopf nennt die Zahl („${knopf}“)`);
  if (FOTOS && /PC$|360 hoch|Tablet quer/.test(name)) await page.screenshot({ path: join(FOTOS, `nachher-${name.replace(/\s+/g, "-").toLowerCase()}${dunkel ? "-dunkel" : ""}-zu.png`) });
  // Blatt in dieser Größe: ganz im Bild, Fuß sichtbar, von rechts
  await blattAuf(page);
  const lage = await page.evaluate(() => { const d = document.querySelector(".fl-blatt[open]"); if (!d) return null; const r = d.getBoundingClientRect(), f = d.querySelector(".fl-fertig").getBoundingClientRect(); return { l: r.left, r: r.right, w: r.width, top: r.top, unten: r.bottom, fb: f.bottom, vw: innerWidth, vh: innerHeight }; });
  pruefe(lage && Math.abs(lage.r - lage.vw) <= 1 && lage.l >= 0 && lage.fb <= lage.vh + 1 && lage.top >= -1, `K3 ${N}: Blatt rechts, ganz im Bild, „Fertig“ sichtbar ${JSON.stringify(lage)}`);
  if (lage) pruefe(b > 600 ? lage.w >= 360 && lage.w <= 400 : lage.w >= b - 40, `K3 ${N}: Breite ${Math.round(lage.w)} px (PC/Tablet 360–400, Handy fast voll)`);
  const blur = await page.evaluate(() => { const s = getComputedStyle(document.querySelector(".fl-blatt"), "::backdrop"); return (s.backdropFilter || s.webkitBackdropFilter || "") + " | " + s.backgroundColor; });
  pruefe(!/blur\(/.test(blur) && /rgba\(/.test(blur), `K3 ${N}: Hintergrund abgedunkelt, ohne Unschärfe (Ohne KI-Look) (${blur})`);
  if (FOTOS && /PC$|360 hoch|Tablet quer/.test(name)) await page.screenshot({ path: join(FOTOS, `nachher-${name.replace(/\s+/g, "-").toLowerCase()}${dunkel ? "-dunkel" : ""}-offen.png`) });
  await fertig(page);
  pruefe(!(await blattOffen(page)), `K3 ${N}: „Fertig“ schließt`);
  pruefe(!konsole.length, `${N}: keine Konsolenfehler ${konsole.join(" | ")}`);
  await ctx.close();
}

// K3: Öffnen/Schließen auf alle Arten, Fokus, Zurück-Taste
{
  const { page, ctx, konsole } = await oeffne({ hash: "#heute" });
  await page.evaluate(() => { location.hash = "#kalender"; }); await warte(page, 500); // echte Seite davor im Verlauf
  const vorHash = await page.evaluate(() => location.hash);
  await blattAuf(page);
  pruefe(await blattOffen(page), "K3 Knopf öffnet das Blatt");
  const f = await page.evaluate(() => ({ drin: !!document.activeElement.closest(".fl-blatt"), exp: document.querySelector("#kFilterKnopf").getAttribute("aria-expanded"), modal: document.querySelector(".fl-blatt").matches(":modal"), label: !!document.getElementById(document.querySelector(".fl-blatt").getAttribute("aria-labelledby")) }));
  pruefe(f.drin && f.exp === "true" && f.modal && f.label, "K3 Fokus im Blatt, aria-expanded, modal, Überschrift verknüpft " + JSON.stringify(f));
  // Fokusfalle: 60× Tab bleibt im Blatt
  let raus = false;
  for (let i = 0; i < 60; i++) { await page.keyboard.press("Tab"); if (!(await page.evaluate(() => !!document.activeElement.closest(".fl-blatt")))) { raus = true; break; } }
  for (let i = 0; i < 5; i++) { await page.keyboard.press("Shift+Tab"); if (!(await page.evaluate(() => !!document.activeElement.closest(".fl-blatt")))) { raus = true; break; } }
  pruefe(!raus, "K3 Fokusfalle: Tab und Shift+Tab bleiben im Blatt");
  await page.keyboard.press("Escape"); await warte(page, 500);
  const nachEsc = await page.evaluate(() => ({ offen: !!document.querySelector(".fl-blatt"), fokus: document.activeElement && document.activeElement.id, exp: document.querySelector("#kFilterKnopf").getAttribute("aria-expanded") }));
  pruefe(!nachEsc.offen && nachEsc.fokus === "kFilterKnopf" && nachEsc.exp === "false", "K3 Esc schließt, Fokus zurück auf „Filter“ " + JSON.stringify(nachEsc));
  // Hintergrund
  await blattAuf(page);
  await page.mouse.click(200, 450); await warte(page, 500);
  pruefe(!(await blattOffen(page)), "K3 Tippen auf den Hintergrund schließt");
  // Doppel-Tipp auf „Filter“: der zweite Tipp schließt das Blatt nicht gleich wieder
  await page.dblclick("#kFilterKnopf"); await warte(page, 500);
  pruefe(await blattOffen(page), "K3 Doppel-Tipp auf „Filter“: Blatt bleibt offen");
  await page.keyboard.press("Escape"); await warte(page, 500);
  // Zweiter Tipp landet kurz nach dem Öffnen auf einem Eintrag: schaltet nichts um
  const vorTipp = await page.evaluate(() => location.hash);
  await blattAuf(page);
  const ziel = await page.evaluate(() => { const r = document.querySelector('.fl-blatt [data-fl-id="lehrer"] .fl-wahl').getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; });
  await page.keyboard.press("Escape"); await warte(page, 500);
  const kn = await page.evaluate(() => { const r = document.querySelector("#kFilterKnopf").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.click(kn.x, kn.y); await warte(page, 150);
  await page.mouse.click(ziel.x, ziel.y); await warte(page, 400);
  const nachTipp = await page.evaluate(() => [...document.querySelectorAll(".fl-blatt [data-fl-id=lehrer] .fl-liste input")].every((i) => i.checked));
  pruefe(nachTipp, "K3 Tipp direkt nach dem Öffnen schaltet keinen Eintrag um");
  // Ziehen aus dem Blatt nach draußen schließt nicht
  const bl = await page.evaluate(() => { const r = document.querySelector(".fl-blatt .fl-kopf h2").getBoundingClientRect(); return { x: r.left + 10, y: r.top + 10 }; });
  await page.mouse.move(bl.x, bl.y); await page.mouse.down(); await page.mouse.move(200, 450, { steps: 4 }); await page.mouse.up(); await warte(page, 400);
  pruefe(await blattOffen(page), "K3 Ziehen aus dem Blatt nach draußen schließt nicht");
  await page.keyboard.press("Escape"); await warte(page, 500);
  // ✕
  await blattAuf(page);
  await page.click(".fl-blatt .fl-x"); await warte(page, 500);
  pruefe(!(await blattOffen(page)), "K3 ✕ schließt");
  // Tastatur: Knopf mit Enter
  await page.focus("#kFilterKnopf"); await page.keyboard.press("Enter"); await warte(page, 450);
  pruefe(await blattOffen(page), "K3 Tastatur: Enter auf „Filter“ öffnet");
  await page.keyboard.press("Escape"); await warte(page, 500);
  // Zurück-Taste: schließt nur das Blatt, Auswahl bleibt, Seite bleibt
  await blattAuf(page);
  await eingabe(page, "lehrer", "fl-2").uncheck(); await warte(page, 200);
  await page.evaluate(() => history.back()); await warte(page, 700);
  const z = await page.evaluate(() => ({ offen: !!document.querySelector(".fl-blatt"), hash: location.hash }));
  pruefe(!z.offen && /^#kalender/.test(z.hash) && /lehrer=/.test(z.hash) && !/fl-2/.test(z.hash.split("lehrer=")[1] || ""), "K3 Zurück-Taste schließt nur das Blatt, Kalender bleibt, Auswahl bleibt (" + z.hash + ")");
  pruefe(await erwartet(page) === await gezeigt(page), "K3 nach Zurück: Anzeige passt zur Auswahl");
  // noch einmal Zurück: jetzt die Seite davor (kein leerer Eintrag übrig)
  await page.evaluate(() => history.back()); await warte(page, 700);
  pruefe(/^#heute/.test(await page.evaluate(() => location.hash)), "K3 zweites Zurück führt zur Seite davor (kein Blatt-Eintrag übrig) " + await page.evaluate(() => location.hash));
  pruefe(vorHash === "#kalender", "K3 Ausgangsseite war der Kalender");
  pruefe(!konsole.length, "K3 keine Konsolenfehler " + konsole.join(" | "));
  await ctx.close();
}

// K4/K5: Auswahl wirkt sofort und genau wie vorher; Alle/Keinen; Suche; Zurücksetzen; Marke ✕
{
  const { page, ctx, konsole } = await oeffne({});
  const alleIds = await page.evaluate(() => S.lehrer.filter((l) => l.aktiv !== false).map((l) => l.id));
  ARTN = await page.evaluate(() => Object.keys(ARTEN).length);
  pruefe(alleIds.length >= 10, `K4 Testdaten: ${alleIds.length} aktive Fahrlehrer (≥ 10)`);
  pruefe(await page.evaluate(() => S.fahrzeuge.filter((f) => f.aktiv !== false).length) >= 8, "K4 Testdaten: mindestens 8 Autos");
  pruefe(await erwartet(page) === await gezeigt(page), "K4 ohne Filter: alle Termine des Tages");
  await blattAuf(page);
  const vorher = await gezeigt(page);
  await eingabe(page, "lehrer", "fl-1").uncheck(); await warte(page, 250);
  // sofort sichtbar (hinter dem Blatt), noch ohne Adresse
  const sofort = await page.evaluate(() => [...document.querySelectorAll(".k-spalte .k-flaeche")].map((f) => f.dataset.lehrer));
  pruefe(!sofort.includes("fl-1") && sofort.length === alleIds.length - 1, "K4 Abwahl wirkt sofort im Kalender dahinter");
  const stand = await page.textContent('.fl-blatt [data-fl-id="lehrer"] [data-fl-stand]');
  pruefe(stand === `${alleIds.length - 1} von ${alleIds.length}`, "K4 Zähler im Abschnitt: " + stand);
  await eingabe(page, "auto", "fz-1").uncheck(); await eingabe(page, "auto", "fz-2").uncheck(); await warte(page, 200);
  await eingabe(page, "arten", "fahrstunde").uncheck(); await warte(page, 200);
  await fertig(page);
  const h = await page.evaluate(() => location.hash);
  pruefe(/lehrer=/.test(h) && !/fl-1(,|%2C|&|$)/.test(h.split("lehrer=")[1]) && /auto=/.test(h), "K4 Adresse wie vorher (lehrer=…, auto=…): " + h);
  const ls = await page.evaluate(() => localStorage.getItem("buero-kalender-arten"));
  pruefe(ls && !JSON.parse(ls).includes("fahrstunde") && JSON.parse(ls).length === ARTN - 1, "K4 Terminarten gemerkt wie vorher (Liste ohne Fahrstunde)");
  const e1 = await erwartet(page), g1 = await gezeigt(page);
  pruefe(e1 === g1 && g1 !== vorher, `K4 Anzeige = Nachrechnung (${g1.split(",").filter(Boolean).length} Termine)`);
  // gleiche Adresse frisch geladen: gleiches Bild
  const { page: p2, ctx: c2 } = await oeffne({ hash: h, speicher: { "buero-kalender-arten": ls } });
  pruefe(await gezeigt(p2) === g1, "K4 gleiche Adresse neu geladen: gleiche Termine");
  await c2.close();
  // Marken
  const marken = await page.evaluate(() => [...document.querySelectorAll(".fl-marke .fl-marke-text")].map((m) => m.textContent));
  pruefe(marken.length === 3 && /Fahrlehrer: \d+ von \d+/.test(marken[0]) && /Autos: \d+ von \d+/.test(marken[1]) && marken[2] === `Terminarten: ${ARTN - 1} von ${ARTN}`, "K5 Marken: " + marken.join(" | "));
  const flaeche = await page.evaluate(() => { const r = document.querySelector('[data-fl-weg="auto"]').getBoundingClientRect(); const mitte = document.elementFromPoint(r.left + r.width / 2, r.top + 2); return { w: Math.round(r.width), h: Math.round(r.height), oben: !!(mitte && mitte.closest("[data-fl-weg]")) }; });
  pruefe(flaeche.w >= 40 && flaeche.h >= 44 && flaeche.oben, "K5 ✕ an der Marke: Tippfläche " + JSON.stringify(flaeche));
  await page.click('[data-fl-weg="auto"]'); await warte(page, 300);
  pruefe(!/auto=/.test(await page.evaluate(() => location.hash)) && await erwartet(page) === await gezeigt(page), "K5 Marke ✕ entfernt nur diesen Filter");
  pruefe(await page.evaluate(() => document.activeElement && document.activeElement.id) === "kFilterKnopf", "K5 nach ✕ steht der Fokus auf „Filter“");
  // Keinen / Alle
  await blattAuf(page);
  await page.click('.fl-blatt [data-fl-id="lehrer"] [data-fl-keine]'); await warte(page, 250);
  pruefe(/Kein Fahrlehrer gewählt/.test(await page.textContent(".kalender")) && (await page.textContent('.fl-blatt [data-fl-id="lehrer"] [data-fl-stand]')) === "keiner", "K5 „Keinen“: kein Fahrlehrer, Zähler „keiner“");
  await page.click('.fl-blatt [data-fl-id="lehrer"] [data-fl-alle]'); await warte(page, 250);
  pruefe((await page.textContent('.fl-blatt [data-fl-id="lehrer"] [data-fl-stand]')) === "alle", "K5 „Alle“: alle Fahrlehrer");
  // Suche im Abschnitt (ab 8 Einträgen)
  await page.fill('.fl-blatt [data-fl-id="lehrer"] [data-fl-suche]', "test-gre"); await warte(page, 150);
  const treffer = await page.evaluate(() => [...document.querySelectorAll('.fl-blatt [data-fl-id="lehrer"] .fl-wahl')].filter((l) => !l.hidden).map((l) => l.textContent.trim()));
  pruefe(treffer.length === 1 && /Greta/.test(treffer[0]), "K5 Suche im Abschnitt: " + treffer.join(", "));
  await page.click('.fl-blatt [data-fl-id="lehrer"] [data-fl-keine]'); await warte(page, 200); // wirkt nur auf Treffer
  const nachSuche = await page.textContent('.fl-blatt [data-fl-id="lehrer"] [data-fl-stand]');
  pruefe(nachSuche === `${alleIds.length - 1} von ${alleIds.length}`, "K5 „Keinen“ bei Suche wirkt nur auf die Treffer: " + nachSuche);
  await page.fill('.fl-blatt [data-fl-id="lehrer"] [data-fl-suche]', "zzz"); await warte(page, 150);
  pruefe(await page.isVisible('.fl-blatt [data-fl-id="lehrer"] [data-fl-leer]'), "K5 Suche ohne Treffer: „Nichts gefunden.“");
  pruefe(await page.locator('.fl-blatt [data-fl-id="arten"] [data-fl-suche]').count() === 1 && await page.locator('.fl-blatt [data-fl-id="wl"]').count() === 0, "K5 Suche ab 8 Einträgen (Terminarten haben eine)");
  // Zurücksetzen im Blatt
  await page.click(".fl-blatt [data-fl-blatt-reset]"); await warte(page, 300);
  const st = await page.evaluate(() => [...document.querySelectorAll(".fl-blatt [data-fl-stand]")].map((s) => s.textContent));
  pruefe(st.every((x) => x === "alle"), "K5 Zurücksetzen im Blatt: alles „alle“ (" + st.join(", ") + ")");
  await fertig(page);
  const nachReset = await page.evaluate(() => ({ h: location.hash, ls: localStorage.getItem("buero-kalender-arten"), marken: document.querySelectorAll(".fl-marke").length, reset: !!document.querySelector(".fl-reset") }));
  pruefe(!/lehrer=|auto=/.test(nachReset.h) && nachReset.ls === null && nachReset.marken === 0 && !nachReset.reset, "K5 nach Zurücksetzen: keine Filter, keine Marken, kein „Zurücksetzen“ " + JSON.stringify(nachReset));
  pruefe(await erwartet(page) === await gezeigt(page), "K5 nach Zurücksetzen: alle Termine");
  // Zurücksetzen in der Zeile
  await page.evaluate(() => setzeFilter("kalender", { auto: "fz-1" })); await warte(page, 250);
  await page.click("[data-fl-zeile] .fl-reset"); await warte(page, 300);
  pruefe(!/auto=/.test(await page.evaluate(() => location.hash)), "K5 „Zurücksetzen“ in der Zeile");
  // Terminarten „Keinen“: keine Termine
  await blattAuf(page);
  await page.click('.fl-blatt [data-fl-id="arten"] [data-fl-keine]'); await warte(page, 250);
  pruefe((await gezeigt(page)) === "", "K5 Terminarten „Keinen“: keine Termine");
  pruefe(/Alle Terminarten sind ausgeblendet/.test(await page.textContent("#ansicht")), "K5 Terminarten „Keinen“: Hinweis im Kalender");
  await page.click('.fl-blatt [data-fl-id="arten"] [data-fl-alle]'); await warte(page, 250);
  await fertig(page);
  pruefe(await page.evaluate(() => localStorage.getItem("buero-kalender-arten")) === null, "K5 Terminarten „Alle“: Speicher leer wie vorher");
  pruefe(!konsole.length, "K4/K5 keine Konsolenfehler " + konsole.join(" | "));
  await ctx.close();
}

// K6: alter Speicherwert, Woche, Druckkopf
{
  const { page, ctx, konsole } = await oeffne({ speicher: { "buero-kalender-arten": '["vortest","simulator"]' } });
  const m = await page.evaluate(() => [...document.querySelectorAll(".fl-marke-text")].map((x) => x.textContent));
  pruefe(m.includes(`Terminarten: 2 von ${ARTN}`), "K6 alter gespeicherter Wert gilt: " + m.join(" | "));
  await blattAuf(page);
  const an = await page.evaluate(() => [...document.querySelectorAll('.fl-blatt [data-fl-id="arten"] input:checked')].map((i) => i.value).sort().join());
  pruefe(an === "simulator,vortest", "K6 Blatt zeigt die gemerkten Arten: " + an);
  await fertig(page);
  // Woche: genau ein Fahrlehrer, als Einfachwahl; Marke zeigt immer, wer gezeigt wird
  await page.evaluate(() => { localStorage.removeItem("buero-kalender-arten"); setzeFilter("kalender", { ansicht: "woche" }); }); await warte(page, 300);
  const wm = await page.evaluate(() => [...document.querySelectorAll(".fl-marke")].map((x) => ({ t: x.textContent.trim(), weg: !!x.querySelector(".fl-weg") })));
  pruefe(wm.length === 1 && /^Fahrlehrer: /.test(wm[0].t) && !wm[0].weg, "K6 Woche: Marke nennt den Fahrlehrer (ohne ✕, Vorgabe) " + JSON.stringify(wm));
  await blattAuf(page);
  pruefe(await page.locator('.fl-blatt [data-fl-id="wl"] input[type=radio]').count() >= 10, "K6 Woche: Fahrlehrer als Einfachwahl");
  await eingabe(page, "wl", "fl-3").check(); await warte(page, 250);
  const spalteLehrer = await page.evaluate(() => [...new Set([...document.querySelectorAll(".k-flaeche")].map((f) => f.dataset.lehrer))].join());
  pruefe(spalteLehrer === "fl-3", "K6 Woche: Wahl wirkt sofort (" + spalteLehrer + ")");
  await fertig(page);
  pruefe(/wl=fl-3/.test(await page.evaluate(() => location.hash)), "K6 Woche: Adresse wl=fl-3 wie vorher");
  const wm2 = await page.evaluate(() => [...document.querySelectorAll(".fl-marke")].map((x) => ({ t: x.textContent.trim(), weg: !!x.querySelector(".fl-weg") })));
  pruefe(wm2.length === 1 && wm2[0].weg, "K6 Woche: gewählter Fahrlehrer hat ✕");
  // Druckkopf
  await page.evaluate(() => setzeFilter("kalender", { ansicht: "", lehrer: "fl-1,fl-2", auto: "fz-1" })); await warte(page, 250);
  await page.evaluate(() => fuelleDruckKopf());
  const kopf = await page.textContent("#druckKopf");
  pruefe(/Fahrlehrer: [^·]*,/.test(kopf) && /Autos: /.test(kopf), "K6 Druckkopf nennt Fahrlehrer und Autos: " + kopf.replace(/\s+/g, " ").slice(0, 200));
  await page.emulateMedia({ media: "print" });
  const druck = await page.evaluate(() => getComputedStyle(document.querySelector("[data-fl-zeile]")).display);
  pruefe(druck === "none", "K6 Filterzeile wird nicht gedruckt");
  await page.emulateMedia({ media: "screen" });
  pruefe(!konsole.length, "K6 keine Konsolenfehler " + konsole.join(" | "));
  await ctx.close();
}

// K7: weniger Bewegung
{
  const { page, ctx, konsole } = await oeffne({ weniger: true });
  await page.click("#kFilterKnopf"); await warte(page, 50);
  const s = await page.evaluate(() => { const d = document.querySelector(".fl-blatt"); return { offen: d.classList.contains("fl-offen"), tr: getComputedStyle(d).transitionDuration, t: getComputedStyle(d).transform }; });
  pruefe(s.offen && /^0s/.test(s.tr) && (s.t === "none" || /matrix\(1, 0, 0, 1, 0, 0\)/.test(s.t)), "K7 weniger Bewegung: Blatt sofort da, ohne Animation " + JSON.stringify(s));
  await page.keyboard.press("Escape"); await warte(page, 100);
  pruefe(!(await blattOffen(page)), "K7 weniger Bewegung: Esc schließt sofort");
  pruefe(!konsole.length, "K7 keine Konsolenfehler " + konsole.join(" | "));
  await ctx.close();
}
// Normal: Animation läuft (ca. 240 ms)
{
  const { page, ctx } = await oeffne({});
  const tr = await page.evaluate(() => { const d = document.createElement("dialog"); d.className = "fl-blatt"; document.body.appendChild(d); const t = getComputedStyle(d).transitionDuration; d.remove(); return t; });
  pruefe(/^0\.2[0-5]s/.test(tr), "K7 normale Bewegung: Blatt gleitet in " + tr);
  await ctx.close();
}

await browser.close(); server.close();
console.log(rot ? `\nKalender-Filter-Test: ${rot} ROT, ${gruen} ok` : `\nKalender-Filter-Test: alles in Ordnung (${gruen} Prüfungen).`);
process.exit(rot ? 1 : 0);
