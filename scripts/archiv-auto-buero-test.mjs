// Test R1/T2 (Büro): Schüler kommen nach bestandener (letzter) Praxisprüfung automatisch ins Archiv (Attrappe archivDemo wie der
// Datenbank-Auslöser). Prüft: Tipp „bestanden“ archiviert, Rückgängig holt zurück, B + BE erst mit beiden, Frage nach künftigen Terminen,
// Hinweiskarte „Archivierte mit künftigen Terminen“, Altbestand „bestanden, noch aktiv“ mit „Alle archivieren“ und Rückgängig,
// Zahlung bei Archivierten sichtbar, „Mehrere einplanen“ ohne Archivierte, Nachweis und Statistik zählen Archivierte weiter.
// Echter Browser, erfundene Daten (buero-vorfuehrung.js). Aufruf:  NODE_PATH=$(npm root -g) node scripts/archiv-auto-buero-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { bauDaten } = require("../buero-vorfuehrung.js");
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const FOTOS = process.env.FOTOS || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const d0 = new Date(); const HEUTE = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, "0")}-${String(d0.getDate()).padStart(2, "0")}`;
const KRtag = (n) => { const d = new Date(HEUTE + "T12:00:00"); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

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
let ok = 0, schlecht = 0;
function pruefe(name, bed, info) { if (bed) { ok++; console.log("ok  " + name); } else { schlecht++; console.log("FEHLER  " + name + (info ? " · " + info : "")); } }

async function oeffne({ breite = 1280, hoehe = 900, hash = "#pruefungen", vorbereiten, daten, nutzer }) {
  const d = daten || bauDaten(HEUTE);
  const session = { user: { id: nutzer || "ad-1", email: "leitung@example.org" } };
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe } });
  const page = await ctx.newPage();
  const konsole = [];
  page.on("console", (m) => { if (m.type() === "error") konsole.push(m.text()); });
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript(([dd, s, v]) => {
    window.__FAKE = { tabellen: dd.tabellen, konten: dd.konten, session: s };
    window.ZM_WARTE_MS = 500;
    if (v) (new Function("F", v))(window.__FAKE);
  }, [d, session, vorbereiten || ""]);
  await page.goto(basis + "buero.html" + hash);
  await page.waitForTimeout(400);
  const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1200 }).catch(() => null);
  if (frage) {
    await page.click(`#werListe button:has-text("Paula Muster")`);
    await page.keyboard.type("7352", { delay: 20 });
    await page.waitForTimeout(400);
  }
  await page.waitForFunction(() => { const a = document.getElementById("ansicht"); return a && !/Daten werden geladen/.test(a.textContent); }, null, { timeout: 8000 }).catch(() => {});
  // W36: Überschneidungs-Frage hier immer mit „Trotzdem speichern“ (die Vorführ-Daten haben je nach Datum Fahrstunden zur Prüfungszeit).
  // Die Frage selbst prüft scripts/pruefung-ueberschneidung-test.mjs.
  await page.evaluate(() => { if (typeof kfFrage === "function") window.kfFrage = () => Promise.resolve(true); });
  return { page, ctx, konsole };
}

const dlg = (page) => page.locator("dialog[open]").last();
const fertig = (page) => page.waitForTimeout(450);
const db = (page, f, a) => page.evaluate(f, a);
const GESTERN = KRtag(-1), VORGESTERN = KRtag(-2), PLUS3 = KRtag(3);
const VOR = `
  F.tabellen.schueler.forEach((s) => { s.reakt_bezahlt_bis = "2099-12-31"; });
  F.tabellen.pruefungstermine.length = 0;
  const FSX = F.tabellen.schueler[0].fahrschule_id, FLX = F.tabellen.schueler[0].fahrlehrer_id || "fl-1";
  const neu = (id, name, klasse, extra) => F.tabellen.schueler.push(Object.assign({ id, fahrschule_id: FSX, fahrlehrer_id: FLX, name, klasse, ausbildung: { form: "B" }, ausbildungsart: "ersterwerb", status: "aktiv", inaktiv_seit: null, reakt_status: "pruefen", reakt_bezahlt_bis: "2099-12-31", vertrag_am: "2026-01-05", theorie_bestanden_am: "2026-06-01" }, extra || {}));
  const pt = (id, sid, klasse, datum, status) => F.tabellen.pruefungstermine.push({ id, fahrschule_id: FSX, schueler_id: sid, fahrlehrer_id: FLX, art: "praxis", klasse, datum, von: "10:00", status: status || "geplant", entgelt_bezahlt: false, tuev_gutschein: false, as_portal: false, ergebnis_uebernommen: true, quelle: "buero", fenster_anzahl: 1 });
  neu("ax1", "Archiv Eins", "B"); pt("p-ax1", "ax1", "B", "${GESTERN}");
  neu("ax2", "Archiv Zwei", "B+BE"); pt("p-ax2b", "ax2", "B", "${VORGESTERN}"); pt("p-ax2be", "ax2", "BE", "${GESTERN}");
  neu("ax3", "Archiv Drei", "B"); pt("p-ax3", "ax3", "B", "${GESTERN}");
  F.tabellen.kalender_termine.push({ id: "t-ax3", fahrschule_id: FSX, fahrlehrer_id: FLX, schueler_id: "ax3", datum: "${PLUS3}", von: "08:00", bis: "09:30", art: "fahrstunde", status: "geplant", geloescht: false, payload: {} });
  neu("ax4", "Archiv Vier", "B"); pt("p-ax4", "ax4", "B", "${VORGESTERN}", "bestanden");
  neu("ax7", "Archiv Sieben", "B"); pt("p-ax7", "ax7", "B", "${VORGESTERN}", "bestanden");
  F.tabellen.kalender_termine.push({ id: "t-ax7", fahrschule_id: FSX, fahrlehrer_id: FLX, schueler_id: "ax7", datum: "${PLUS3}", von: "10:00", bis: "11:30", art: "fahrstunde", status: "geplant", geloescht: false, payload: {} });
  neu("ax5", "Archiv Fünf", "B", { inaktiv_seit: "${VORGESTERN}", zahlung_gesperrt_seit: "${VORGESTERN}T10:00:00Z", zahlung_gesperrt_grund: "Rest offen" }); pt("p-ax5", "ax5", "B", "${VORGESTERN}", "bestanden");
`;
const ergebnisAnsicht = async (page) => { await page.goto(page.url().split("#")[0] + "#pruefungen?ansicht=ergebnis"); await fertig(page); };

try {
  const { page, konsole } = await oeffne({ vorbereiten: VOR });
  await ergebnisAnsicht(page);
  const sz = (id) => db(page, (i) => { const s = window.__FAKE.tabellen.schueler.find((x) => x.id === i); return { d: s.inaktiv_seit || null, m: s.archiv_auto_pt || null }; }, id);

  // 1. Tippen „bestanden“ archiviert; keine Frage ohne künftige Termine; Rückgängig holt zurück
  await page.click('[data-eja="p-ax1"]'); await fertig(page);
  let z = await sz("ax1");
  pruefe("1a Tipp „bestanden“: Schüler liegt im Archiv mit dem Prüfungsdatum, Merker auf der Prüfung", z.d === GESTERN && z.m === "p-ax1", JSON.stringify(z));
  pruefe("1b keine Frage „ins Archiv legen?“ (und keine Termine, also auch keine Terminfrage)", (await page.locator("dialog[open]").count()) === 0);
  await page.click('[data-erueck="p-ax1"]'); await fertig(page);
  z = await sz("ax1");
  pruefe("1c Rückgängig: Schüler wieder aktiv, Merker weg", z.d === null && z.m === null, JSON.stringify(z));
  await page.click('[data-eja="p-ax1"]'); await fertig(page);
  pruefe("1d wieder „bestanden“: wieder im Archiv", (await sz("ax1")).d === GESTERN);

  // 2. B + BE: erst mit beiden Prüfungen
  await page.click('[data-eja="p-ax2b"]'); await fertig(page);
  pruefe("2a B + BE: nur B bestanden → aktiv", (await sz("ax2")).d === null);
  await page.click('[data-eja="p-ax2be"]'); await fertig(page);
  pruefe("2b B + BE: auch BE bestanden → archiviert, Datum der letzten Prüfung", (await sz("ax2")).d === GESTERN);

  // 3. künftige Termine: nach dem Archivieren fragen, nie von selbst absagen
  await page.click('[data-eja="p-ax3"]'); await fertig(page);
  const frage = (await page.locator("dialog[open]").count()) ? await dlg(page).innerText() : "";
  pruefe("3a Frage „künftigen Termin auch absagen?“ nach dem Archivieren, mit „liegt jetzt im Archiv“", /Termin auch absagen/.test(frage) && /liegt jetzt im Archiv/.test(frage), frage.slice(0, 160));
  pruefe("3b Termin ist noch nicht abgesagt (nie automatisch)", (await db(page, () => window.__FAKE.tabellen.kalender_termine.find((t) => t.id === "t-ax3").geloescht)) === false);
  await dlg(page).locator("[data-nein]").click(); await fertig(page);
  pruefe("3c „Termine lassen“: Termin bleibt, Schüler bleibt archiviert", (await db(page, () => window.__FAKE.tabellen.kalender_termine.find((t) => t.id === "t-ax3").geloescht)) === false && (await sz("ax3")).d === GESTERN);
  await page.goto(page.url().split("#")[0] + "#pruefungen?ansicht=kommend"); await fertig(page);
  const karte = await page.locator("[data-archivtermine]").count() ? await page.locator("[data-archivtermine]").innerText() : "";
  pruefe("3d Hinweiskarte „1 Archivierter hat noch künftige Termine“ mit Namen", /1 Archivierter hat noch künftige Termine/.test(karte) && /Archiv Drei/.test(karte), karte.slice(0, 200));
  if (FOTOS) { await page.evaluate(() => { document.querySelectorAll("details.pt-hinweis-karte").forEach((d) => { d.open = true; }); });
    await page.waitForSelector("[data-archivalt]", { timeout: 4000 }).catch(() => null); await fertig(page);
    for (const [name, b, h, dunkel] of [["pc-hell", 1366, 900, false], ["pc-dunkel", 1366, 900, true], ["handy-hell", 412, 900, false]]) {
      await page.setViewportSize({ width: b, height: h }); await page.emulateMedia({ colorScheme: dunkel ? "dark" : "light" }); await page.waitForTimeout(300);
      await page.evaluate(() => { document.querySelectorAll("details.pt-hinweis-karte").forEach((d) => { d.open = true; }); });
      await page.screenshot({ path: join(FOTOS, "archiv-" + name + ".png"), fullPage: false });
    }
    await page.setViewportSize({ width: 1280, height: 900 }); await page.emulateMedia({ colorScheme: "light" }); }
  await page.locator('[data-aterm="ax3"]').click(); await page.waitForSelector("dialog[open]"); await dlg(page).locator("footer button[value=ok]").click(); await fertig(page);
  pruefe("3e Karte: „Termine absagen“ sagt den Termin ab (mit Rückgängig-Hinweis)", (await db(page, () => window.__FAKE.tabellen.kalender_termine.find((t) => t.id === "t-ax3").geloescht)) === true && (await page.locator(".toast-undo").count()) === 1);
  await page.evaluate(() => undoAblaufen()); await fertig(page);

  // 4. Altbestand: bestanden, noch aktiv
  await page.goto(page.url().split("#")[0] + "#pruefungen?ansicht=kommend"); await fertig(page);
  await page.waitForSelector("[data-archivalt]", { timeout: 4000 }).catch(() => null);
  const alt = await page.locator("[data-archivalt]").count() ? await page.locator("[data-archivalt]").textContent() : "";
  pruefe("4a Liste „bestanden und noch aktiv“ zeigt Archiv Vier, nicht die schon Archivierten", /Archiv Vier/.test(alt) && !/Archiv Eins|Archiv Fünf/.test(alt), alt.slice(0, 200));
  pruefe("4a2 Zeile mit künftigem Termin zeigt „hat noch 1 künftigen Termin“", /Archiv Sieben[^]*hat noch 1 künftigen Termin/.test(alt), alt.slice(0, 300));
  pruefe("4b nichts wurde automatisch geändert (Altbestand bleibt aktiv bis zum Knopf)", (await sz("ax4")).d === null);
  if (!(await page.waitForSelector("[data-aaalle]", { timeout: 8000 }).catch(() => null))) console.log("DEBUG Karte weg: box=" + JSON.stringify(await page.evaluate(() => [document.getElementById("archivAltBox") && document.getElementById("archivAltBox").innerHTML.slice(0, 200), ARCHIV_ALT.laedt, ARCHIV_ALT.liste && ARCHIV_ALT.liste.length, location.hash])));
  await page.locator("[data-aaalle]").click(); await page.waitForSelector("dialog[open]"); await dlg(page).locator("footer button[value=ok]").click(); await fertig(page);
  z = await sz("ax4");
  pruefe("4c „Alle archivieren“ mit Bestätigung: Archiv Vier liegt im Archiv", z.d === VORGESTERN, JSON.stringify(z));
  pruefe("4c2 „Alle archivieren“ lässt den Schüler mit künftigem Termin aus (bleibt aktiv, einzeln archivierbar)", (await sz("ax7")).d === null);
  pruefe("4d Rückgängig-Hinweis da", (await page.locator(".toast-undo").count()) === 1);
  await page.click(".toast-undo [data-undo]"); await fertig(page);
  pruefe("4e Rückgängig: wieder aktiv", (await sz("ax4")).d === null);
  await page.evaluate(() => undoAblaufen());

  // 5. Zahlung bei Archivierten sichtbar
  const zb = await db(page, () => { const s = S.schueler.find((x) => x.id === "ax5"); return { block: zahlBlockHTML(s), pill: zahlungPill(s), stand: akteZahlStand(s), kopf: akteStatus(s) }; });
  pruefe("5a Archivierter mit Zahlungsvermerk: Block zeigt den Vermerk und „Bezahlt“", /Zahlung offen seit/.test(zb.block) && /data-zbezahlt/.test(zb.block), zb.block.slice(0, 200));
  pruefe("5b Pille „Zahlung offen“ und Status in der Akte; nicht „Keine Zahlung ausstehend“", /Zahlung offen/.test(zb.pill) && /Zahlung offen/.test(zb.kopf) && !/Zahlung ausstehend/.test(zb.kopf) && !/Keine Zahlung ausstehend/.test(zb.stand));
  const zb2 = await db(page, () => zahlungKnoepfe(S.schueler.find((x) => x.id === "ax1")));
  pruefe("5c Archivierter ohne Vermerk: „Zahlung offen“ lässt sich vermerken", /data-zsperre/.test(zb2), zb2);
  // Bearbeiten-Fenster eines Archivierten zeigt den Zahlungsblock
  await db(page, () => schuelerDialog("ax5")); await page.waitForTimeout(300);
  pruefe("5d Bearbeiten-Fenster: Zahlungsblock bei Archivierten sichtbar", (await page.locator("dialog[open] #zahlBlock").count()) === 1);
  await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  while ((await page.locator("dialog[open]").count()) > 0) { await page.keyboard.press("Escape"); await page.waitForTimeout(200); }

  // 6. „Mehrere einplanen“ ohne Archivierte
  const gr = await db(page, () => ptSchuelerGruppen().map((e) => e.s.id));
  pruefe("6 „Mehrere einplanen“: Archivierte (ax1, ax2, ax3, ax5) fehlen", !["ax1", "ax2", "ax3", "ax5"].some((i) => gr.includes(i)), gr.join());

  // 7. Nachweis und Statistik zählen Archivierte weiter
  await db(page, () => { location.hash = akteLink("ax1", "nachweis"); }); await page.waitForSelector("#akteNachweis .nw-kacheln", { timeout: 5000 }).catch(() => null);
  pruefe("7a Ausbildungsnachweis eines Archivierten öffnet sich", (await page.locator("#akteNachweis .nw-kacheln").count()) > 0);
  const zahlen = await db(page, () => ({ ergebnisse: pruefErgebnisse("praxis").filter((e) => ["ax1", "ax2", "ax3"].includes(e.schueler_id)).length, anm: S.schueler.filter((s) => ["ax1", "ax2", "ax3"].includes(s.id)).filter((s) => schuelerPasst(s, zahlenFilter())).length }));
  pruefe("7b Statistik/Quote: Prüfungen der Archivierten zählen (ax1 1, ax2 2, ax3 1 = 4) und sie bleiben in der Zählung", zahlen.ergebnisse === 4 && zahlen.anm === 3, JSON.stringify(zahlen));

  // 9. Spalte archiv_auto_pt fehlt (Migration noch nicht da): das select liefert einen Fehler → alte Frage „ins Archiv legen?“
  await page.goto(page.url().split("#")[0] + "#pruefungen?ansicht=ergebnis"); await fertig(page);
  await db(page, () => { S.schueler.push(Object.assign({}, S.schueler.find((x) => x.id === "ax4"), { id: "ax6", name: "Archiv Sechs", inaktiv_seit: null })); S.pruefungstermine.push(Object.assign({}, S.pruefungstermine.find((p) => p.id === "p-ax4"), { id: "p-ax6", schueler_id: "ax6", status: "bestanden", datum: KR.todayISO() })); });
  await db(page, () => { const orig = supa.from.bind(supa); window.__origFrom = orig; supa.from = (n) => { const q = orig(n); if (n === "schueler") { const s0 = q.select.bind(q); q.select = (c) => { if (/archiv_auto_pt/.test(c)) return { in: () => Promise.resolve({ data: null, error: { message: "column schueler.archiv_auto_pt does not exist" } }) }; return s0(c); }; } return q; }; });
  await db(page, () => { archivNachPruefung(["ax6"], { nachBestanden: true }); }); await page.waitForTimeout(600);
  const fa9 = (await page.locator("dialog[open]").count()) ? await dlg(page).innerText() : "";
  pruefe("9 Spalte fehlt → alte Frage „ins Archiv legen?“ kommt", /ins Archiv legen/.test(fa9), fa9.slice(0, 120));
  await db(page, () => { supa.from = window.__origFrom; });
  while ((await page.locator("dialog[open]").count()) > 0) { await page.keyboard.press("Escape"); await page.waitForTimeout(200); }

  pruefe("8 keine Konsolenfehler", konsole.filter((k) => !/brightsky|Failed to load resource|net::ERR/.test(k)).length === 0, konsole.join(" | ").slice(0, 300));
} catch (e) { schlecht++; console.log("FEHLER  Abbruch: " + (e && e.stack ? e.stack.split("\n").slice(0, 3).join(" ") : e)); }
await browser.close(); server.close();
console.log(`\nArchiv-Auto (Büro): ${ok} ok, ${schlecht} Fehler`);
process.exit(schlecht ? 1 : 0);
