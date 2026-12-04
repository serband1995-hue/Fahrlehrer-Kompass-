// W44 Fuhrpark. Phase 0: Termin ↔ Auto im Büro (feste Verbindung fahrzeug_id + Text). Attrappen statt Datenbank, nichts geht ins Netz.
// Prüft: Termin-Fenster wählt aus der Autoliste und speichert BEIDES (id + Name); gleicher Wagen → Text bleibt; unbekannter Text
// bleibt wählbar und geht nicht verloren; „–“ leert beides; Lesen über die Verbindung (Anzeige, Überschneidung, Doppelbelegung K18,
// Auto-Filter, Mehrfach-Absage); alte Datenbank ohne Spalte: es wird nur der Text geschrieben.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/fuhrpark-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { bauDaten } = require("../buero-vorfuehrung.js");
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const HEUTE = new Date().toISOString().slice(0, 10);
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
let rot = 0, gruen = 0;
const fehler = (t) => { rot++; console.log("ROT   " + t); };
const ok = (t) => { gruen++; console.log("GRÜN  " + t); };
const pruefe = (bed, text) => (bed ? ok(text) : fehler(text));
const gleich = (ist, soll, text) => pruefe(JSON.stringify(ist) === JSON.stringify(soll), text + (JSON.stringify(ist) === JSON.stringify(soll) ? "" : ` (ist ${JSON.stringify(ist)}, soll ${JSON.stringify(soll)})`));

async function oeffne({ nutzer = "ad-1", breite = 1366, hoehe = 900, hash = "", vorbereiten }) {
  const daten = bauDaten(HEUTE);
  const session = { user: { id: nutzer, email: nutzer + "@example.org" } };
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe } });
  const page = await ctx.newPage();
  const konsole = [];
  page.on("console", (m) => { if (m.type() === "error" && !/\/logos\/[^/]+\.png/.test((m.location() || {}).url || "")) konsole.push(m.text()); });
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript(([d, s, v]) => {
    window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: s };
    if (v) (new Function("F", v))(window.__FAKE);
  }, [daten, session, vorbereiten ? vorbereiten.toString().replace(/^[^{]*{/, "").replace(/}\s*$/, "") : ""]);
  await page.goto(basis + "buero.html" + hash);
  await page.waitForTimeout(600);
  return { page, ctx, konsole };
}

/* ================= Phase 0: Termin ↔ Auto ================= */
// Testtermine abends (20 Uhr), damit sie mit den Vorführ-Terminen nichts zu tun haben. Keine Schüler.
const TERMINE = function () {
  const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const T = F.tabellen.kalender_termine, b = { fahrschule_id: T[0].fahrschule_id, schueler_id: null, art: "fahrstunde", status: "geplant", geloescht: false, payload: {}, buero_fc_status: "offen" };
  const neu = [
    { id: "w1", fahrlehrer_id: "fl-1", datum: d(8), von: "20:00", bis: "21:00", fahrzeug: "Golf Schalter 1" },      // alter Termin: nur Text, Name passt genau
    { id: "w2", fahrlehrer_id: "fl-2", datum: d(8), von: "20:00", bis: "21:00", fahrzeug: "Privatwagen Muster" },   // Text, den die Autoliste nicht kennt
    { id: "w3", fahrlehrer_id: "fl-3", datum: d(8), von: "20:00", bis: "21:00", fahrzeug: "Alter Name", fahrzeug_id: "fz-2" }, // verbunden, Auto wurde umbenannt
    { id: "w4", fahrlehrer_id: "fl-1", datum: d(9), von: "20:00", bis: "21:00", fahrzeug: "Alter Name", fahrzeug_id: "fz-2" },
    { id: "w5", fahrlehrer_id: "fl-2", datum: d(9), von: "20:30", bis: "21:30", fahrzeug: "golf  schalter 2" },     // gleiches Auto, nur über den Namen
    { id: "w6", fahrlehrer_id: "fl-3", datum: d(9), von: "20:00", bis: "21:00", fahrzeug: null },
  ];
  if (F.mitSpalte !== false) { T.forEach((t) => { t.fahrzeug_id = null; }); neu.forEach((t) => { if (!("fahrzeug_id" in t)) t.fahrzeug_id = null; }); }
  else neu.forEach((t) => { delete t.fahrzeug_id; });
  neu.forEach((t) => T.push(Object.assign({}, b, t)));
};
const OHNE_SPALTE = new Function("F", "F.mitSpalte = false;" + TERMINE.toString().replace(/^[^{]*{/, "").replace(/}\s*$/, ""));
const zeile = (page, id) => page.evaluate((i) => { const r = window.__FAKE.tabellen.kalender_termine.find((x) => x.id === i); return r ? { fahrzeug: r.fahrzeug == null ? null : r.fahrzeug, fahrzeug_id: "fahrzeug_id" in r ? r.fahrzeug_id : "(keine Spalte)" } : null; }, id);
const dialogAuf = async (page, id) => { await page.evaluate((i) => terminDialog(i), id); await page.waitForSelector("dialog[open] select[name=fahrzeug]"); };
const wahl = (page) => page.evaluate(() => { const s = document.querySelector("dialog[open] select[name=fahrzeug]"); return { wert: s.value, text: s.selectedOptions[0].textContent, optionen: [...s.options].map((o) => o.value) }; });
const speichern = async (page) => {
  await page.click("dialog[open]:last-of-type footer button[value=ok]");
  await page.waitForTimeout(350);
  // Rückfrage „Überschneidung“ (gleiches Auto zur gleichen Zeit): bewusst trotzdem speichern
  const frage = page.locator("dialog[open]", { hasText: "Trotzdem speichern?" }).locator("footer button[value=ok]");
  if (await frage.count()) { await frage.click(); await page.waitForTimeout(350); }
};

{
  const { page, ctx, konsole } = await oeffne({ hash: "#kalender", vorbereiten: TERMINE });
  // Lesen: Verbindung zuerst, sonst Text
  gleich(await page.evaluate(() => ["w1", "w2", "w3", "w6"].map((i) => terminAutoName(S.termine.find((t) => t.id === i)))), ["Golf Schalter 1", "Privatwagen Muster", "Golf Schalter 2", ""], "Lesen: verbundener Termin zeigt den aktuellen Autonamen, sonst den Text");
  gleich(await page.evaluate(() => ["w1", "w2", "w3", "w5"].map((i) => { const f = terminAuto(S.termine.find((t) => t.id === i)); return f ? f.id : null; })), ["fz-1", null, "fz-2", "fz-2"], "Lesen: Auto über Verbindung oder eindeutigen Namen; unbekannter Text bleibt Text");
  pruefe(await page.evaluate(() => fahrzeugKonflikteAlle().some(([a, b]) => [a.id, b.id].sort().join() === "w4,w5")), "Doppelbelegung (K18): verbundener Termin mit altem Text + Termin mit Namen = gleiches Auto");
  pruefe(await page.evaluate(() => kfFinde(S.termine.find((t) => t.id === "w5")).some((k) => k.t.id === "w4" && k.gruende.includes("fahrzeug"))), "Überschneidungs-Warnung (W25): erkennt das gleiche Auto über die Verbindung");
  gleich(await page.evaluate(() => { const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); return maKandidaten({ von: d(8), bis: d(9), lehrer: "", lehrerMenge: null, auto: "Golf Schalter 2" }).map((t) => t.id).filter((i) => /^w/.test(i)).sort(); }), ["w3", "w4", "w5"], "Mehrfach-Absage (W43): Auto-Auswahl findet auch verbundene Termine mit altem Text");
  await page.evaluate(() => { location.hash = "#kalender?auto=fz-2"; }); await page.waitForTimeout(400);
  gleich(await page.evaluate(() => ["w1", "w3", "w5"].map((i) => kAutoSichtbar(S.termine.find((t) => t.id === i)))), [false, true, true], "Auto-Filter im Kalender (W34): über die Verbindung, sonst über den Namen");
  await page.evaluate(() => { location.hash = "#kalender"; }); await page.waitForTimeout(300);

  // Termin-Fenster: Auswahl aus der Autoliste
  await dialogAuf(page, "w1");
  let w = await wahl(page);
  gleich([w.wert, w.text], ["id:fz-1", "Golf Schalter 1"], "Fenster: alter Termin mit passendem Namen → dieses Auto ist gewählt");
  gleich(w.optionen, ["", "id:fz-1", "id:fz-2", "id:fz-3", "id:fz-4"], "Fenster: zur Wahl stehen „–“ und die Autos der Liste");
  await speichern(page);
  gleich(await zeile(page, "w1"), { fahrzeug: "Golf Schalter 1", fahrzeug_id: "fz-1" }, "Speichern ohne Änderung: Verbindung wird nachgetragen, Text bleibt");
  await dialogAuf(page, "w1");
  await page.selectOption("dialog[open] select[name=fahrzeug]", "id:fz-3");
  await speichern(page);
  gleich(await zeile(page, "w1"), { fahrzeug: "Golf Automatik 1", fahrzeug_id: "fz-3" }, "Auto gewechselt: BEIDES gespeichert (Verbindung und Name)");

  await dialogAuf(page, "w2");
  w = await wahl(page);
  gleich([w.wert, w.text], ["text", "Privatwagen Muster (nicht in der Autoliste)"], "Fenster: unbekannter Text steht als eigene Zeile da und ist gewählt");
  await page.fill("dialog[open] input[name=bis]", "21:15");
  await speichern(page);
  gleich(await zeile(page, "w2"), { fahrzeug: "Privatwagen Muster", fahrzeug_id: null }, "Zeit geändert: der unbekannte Text bleibt Text (geht nicht verloren)");
  pruefe(await page.evaluate(() => window.__FAKE.tabellen.kalender_termine.find((x) => x.id === "w2").bis === "21:15"), "… und die Zeit ist gespeichert");

  await dialogAuf(page, "w3");
  w = await wahl(page);
  gleich([w.wert, w.text], ["id:fz-2", "Golf Schalter 2"], "Fenster: verbundener Termin zeigt das Auto mit aktuellem Namen");
  await page.fill("dialog[open] input[name=bis]", "21:15");
  await speichern(page);
  gleich(await zeile(page, "w3"), { fahrzeug: "Alter Name", fahrzeug_id: "fz-2" }, "Gleiches Auto, nur Zeit geändert: Text im Termin bleibt, Verbindung bleibt");
  await dialogAuf(page, "w3");
  await page.selectOption("dialog[open] select[name=fahrzeug]", "");
  await speichern(page);
  gleich(await zeile(page, "w3"), { fahrzeug: null, fahrzeug_id: null }, "„–“ gewählt: beides leer");

  await dialogAuf(page, "w6");
  await page.selectOption("dialog[open] select[name=fahrzeug]", "id:fz-4");
  await speichern(page);
  gleich(await zeile(page, "w6"), { fahrzeug: "Golf Automatik 2", fahrzeug_id: "fz-4" }, "Termin ohne Auto bekommt eines: beides gespeichert");

  // neuer Termin
  const vorher = await page.evaluate(() => window.__FAKE.tabellen.kalender_termine.length);
  await page.evaluate(() => { const d = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10); terminDialog(null, { fahrlehrer_id: "fl-1", datum: d, von: "20:00" }); });
  await page.waitForSelector("dialog[open] select[name=fahrzeug]");
  await page.selectOption("dialog[open] select[name=fahrzeug]", "id:fz-2");
  await speichern(page);
  const neu = await page.evaluate((n) => { const T = window.__FAKE.tabellen.kalender_termine; return T.length === n + 1 ? { fahrzeug: T[T.length - 1].fahrzeug, fahrzeug_id: T[T.length - 1].fahrzeug_id } : null; }, vorher);
  gleich(neu, { fahrzeug: "Golf Schalter 2", fahrzeug_id: "fz-2" }, "Neuer Termin: beides gespeichert");
  // entferntes Auto bleibt im Termin wählbar
  await page.evaluate(() => { const f = S.fahrzeuge.find((x) => x.id === "fz-4"); S.fahrzeuge = S.fahrzeuge.filter((x) => x !== f); f.aktiv = false; S.fahrzeugeWeg = (S.fahrzeugeWeg || []).concat(f); });
  await dialogAuf(page, "w6");
  w = await wahl(page);
  gleich([w.wert, w.text], ["id:fz-4", "Golf Automatik 2 (entfernt)"], "Fenster: entferntes Auto bleibt im Termin stehen (als „entfernt“)");
  await page.fill("dialog[open] input[name=bis]", "21:15");
  await speichern(page);
  gleich(await zeile(page, "w6"), { fahrzeug: "Golf Automatik 2", fahrzeug_id: "fz-4" }, "… und bleibt beim Speichern erhalten");
  // Auto umbenennen: fest verbundene künftige Termine gehen von selbst mit (wie in der Datenbank), gefragt wird nur für reine Text-Termine
  await page.evaluate(() => fahrzeugDialog(S.fahrzeuge.find((x) => x.id === "fz-2")));
  await page.waitForSelector("dialog[open] input[name=name]");
  await page.fill("dialog[open] input[name=name]", "Golf S2 neu");
  await page.click("dialog[open]:last-of-type footer button[value=ok]"); await page.waitForTimeout(400);
  const frage = await page.evaluate(() => { const d = [...document.querySelectorAll("dialog[open]")].pop(); return d ? d.textContent : ""; });
  pruefe(/künftige[n]? Termin/.test(frage) && /Nein, nur das Fahrzeug/.test(frage), "Umbenennen: Frage kommt nur noch für Termine, die das Auto als Text tragen");
  await page.locator("dialog[open] button", { hasText: "Nein, nur das Fahrzeug" }).click(); await page.waitForTimeout(500);
  gleich(await page.evaluate(() => { const t = S.termine.find((x) => x.id === "w4"); return [t.fahrzeug, t.fahrzeug_id, terminAutoName(t)]; }), ["Golf S2 neu", "fz-2", "Golf S2 neu"], "Umbenennen: verbundener künftiger Termin trägt sofort den neuen Namen");
  pruefe(await page.evaluate(() => S.termine.some((t) => t.fahrzeug === "Golf Schalter 2" && !t.fahrzeug_id)), "Umbenennen mit „Nein“: reine Text-Termine behalten den alten Text");
  // Zwei Autos heißen gleich: „Ja, umbenennen“ darf die Termine des ANDEREN Autos nicht mitnehmen (Fund Prüf-Team)
  await page.evaluate(() => {
    const d = new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10), fs = S.fsId;
    const zwilling = { id: "fz-9", fahrschule_id: fs, name: "Golf Schalter 1", typ: "schalt", aktiv: true, erstellt_am: "2026-02-01" };
    window.__FAKE.tabellen.fahrschule_fahrzeuge.push(zwilling); S.fahrzeuge.push(zwilling);
    const b = { fahrschule_id: fs, schueler_id: null, art: "fahrstunde", status: "geplant", geloescht: false, payload: {}, buero_fc_status: "offen", datum: d, von: "22:00", bis: "22:45" };
    [{ id: "z1", fahrlehrer_id: "fl-1", fahrzeug: "Golf Schalter 1", fahrzeug_id: "fz-9" }, { id: "z2", fahrlehrer_id: "fl-2", fahrzeug: "Golf Schalter 1", fahrzeug_id: null }].forEach((t) => { const z = Object.assign({}, b, t); window.__FAKE.tabellen.kalender_termine.push(z); S.termine.push(Object.assign({}, z)); });
  });
  await page.evaluate(() => fahrzeugDialog(S.fahrzeuge.find((x) => x.id === "fz-1")));
  await page.waitForSelector("dialog[open] input[name=name]");
  await page.fill("dialog[open] input[name=name]", "Golf S1 neu");
  await page.click("dialog[open]:last-of-type footer button[value=ok]"); await page.waitForTimeout(400);
  await page.locator("dialog[open] button", { hasText: "Ja, umbenennen" }).click(); await page.waitForTimeout(600);
  gleich(await zeile(page, "z1"), { fahrzeug: "Golf Schalter 1", fahrzeug_id: "fz-9" }, "Gleichnamiges zweites Auto: sein verbundener Termin bleibt unberührt");
  gleich((await zeile(page, "z2")).fahrzeug, "Golf S1 neu", "… der reine Text-Termin wird wie gewünscht umbenannt");
  pruefe(await page.evaluate(() => document.querySelectorAll("dialog[open]").length === 0), "… Fenster zu");
  gleich(konsole, [], "Büro mit Spalte: keine Fehler in der Konsole");
  await ctx.close();
}
{
  // alte Datenbank (Spalte fahrzeug_id fehlt noch): nur der Text wird geschrieben, nichts bricht
  const { page, ctx, konsole } = await oeffne({ hash: "#kalender", vorbereiten: OHNE_SPALTE });
  pruefe(await page.evaluate(() => !fzSpalteDa()), "Ohne Spalte: das Büro erkennt die alte Datenbank");
  await dialogAuf(page, "w1");
  gleich((await wahl(page)).wert, "id:fz-1", "Ohne Spalte: Auswahl wie gewohnt (über den Namen)");
  await page.selectOption("dialog[open] select[name=fahrzeug]", "id:fz-3");
  await speichern(page);
  gleich(await zeile(page, "w1"), { fahrzeug: "Golf Automatik 1", fahrzeug_id: "(keine Spalte)" }, "Ohne Spalte: nur der Name wird gespeichert");
  await dialogAuf(page, "w2");
  await page.fill("dialog[open] input[name=bis]", "21:15");
  await speichern(page);
  gleich(await zeile(page, "w2"), { fahrzeug: "Privatwagen Muster", fahrzeug_id: "(keine Spalte)" }, "Ohne Spalte: unbekannter Text bleibt");
  pruefe(await page.evaluate(() => fahrzeugKonflikteAlle().length >= 0 && document.querySelectorAll("dialog[open]").length === 0), "Ohne Spalte: Fenster zu, Doppelbelegung rechnet");
  gleich(konsole, [], "Büro ohne Spalte: keine Fehler in der Konsole");
  await ctx.close();
}

await browser.close();
server.close();
console.log(`\n${gruen} grün, ${rot} rot`);
process.exit(rot ? 1 : 0);
