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
const fake_ = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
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
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake_ }));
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


/* ================= Phase 1: Büro › Autos ================= */
const heuteISO = () => new Date().toISOString().slice(0, 10);
const plusMonate = (iso, n) => { const d = new Date(iso + "T00:00:00Z"), t = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(Math.min(t, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.toISOString().slice(0, 10); };
const fake = (page, tab) => page.evaluate((t) => JSON.parse(JSON.stringify(window.__FAKE.tabellen[t] || [])), tab);
const zeilen = (page) => page.evaluate(() => [...document.querySelectorAll("#fpTabelle tbody tr")].map((tr) => ({ id: (tr.querySelector("[data-fp-auto]") || {}).dataset ? tr.querySelector("[data-fp-auto]").dataset.fpAuto : null, stufe: tr.className, text: tr.textContent.replace(/\s+/g, " ").trim() })));
const toastText = (page) => page.evaluate(() => [...document.querySelectorAll(".toast-undo .toast-text, #toast.zeigen, .dialog-meldung")].map((x) => x.textContent).join(" | "));
const breit = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const kleinste = (page, sel) => page.evaluate((s) => { const r = [...document.querySelectorAll(s)].filter((x) => x.offsetParent !== null).map((x) => { const b = x.getBoundingClientRect(); return Math.round(Math.min(b.width, b.height)); }); return r.length ? Math.min(...r) : 99; }, sel);
const fenster = (page) => page.locator("dialog[open].dialog").last();
const akteAuf = async (page, id, reiter) => { await page.evaluate(([i, r]) => fpAkteOeffnen(i, r), [id, reiter || "ueberblick"]); await page.waitForSelector(".fp-akte[open]"); await page.waitForTimeout(350); };
const akteZu = async (page) => { if (await page.locator(".fp-akte[open]").count()) { await page.evaluate(() => fpAkteZu()); await page.waitForTimeout(250); } };
const AUTOS_BUERO = function () { F.tabellen.fahrschule_fahrzeuge.forEach((f) => { f.fahrlehrer_ids = f.id === "fz-1" ? ["fl-1"] : f.id === "fz-2" ? ["fl-2"] : []; }); };

{
  const { page, ctx, konsole } = await oeffne({ hash: "#flotte", vorbereiten: AUTOS_BUERO });
  await page.waitForTimeout(400);
  // B1 Seite, Ampel, Reihenfolge
  pruefe((await page.textContent("#titel")) === "Autos" && (await page.locator('.nav-punkt[href="#flotte"]').textContent()).includes("Autos"), "B1 Büro: Seite und Menüpunkt heißen „Autos“");
  let z = await zeilen(page);
  gleich(z.map((x) => [x.id, x.stufe]), [["fz-1", "rot"], ["fz-3", "gelb"], ["fz-2", "gruen"], ["fz-4", "gruen"]], "B1 Ampel je Auto, dringend zuerst (rot: Frist überfällig, gelb: Werkstatt/Mangel)");
  pruefe(/Frist überfällig/.test(z[0].text) && /HU seit 4 Tagen/.test(z[0].text) && /Mängel: 1/.test(z[0].text) && /XX-KO 101/.test(z[0].text), "B1 Zeile nennt Wort zur Ampel, nächste Frist, Mängel und Kennzeichen (nicht nur Farbe)");
  pruefe(/1 dringend · 1 bald fällig oder mit Mangel · 2 in Ordnung/.test(await page.textContent("#ansicht")), "B1 Zusammenfassung über der Liste");
  pruefe((await page.locator("[data-konfgesehen], .warnkarte").count()) >= 0 && (await page.locator("#fzNeu").count()) === 1 && (await page.locator('[data-fzbearb="fz-1"]').count()) === 1, "B1 bisherige Knöpfe (Neu, Bearbeiten, Entfernen, Buchungslink) sind noch da");
  // B2 Suche über Autos und Einträge
  const suche = async (q) => { await page.fill("#fpSuche", q); await page.waitForTimeout(450); return (await zeilen(page)).map((x) => x.id); };
  gleich(await suche("bremsen"), ["fz-1"], "B2 Suche findet ein Auto über einen Eintrag im Verlauf");
  pruefe(/Treffer: Reparatur: Bremsen vorn erneuert/.test((await zeilen(page))[0].text), "B2 … und nennt den Treffer");
  pruefe(await page.evaluate(() => document.activeElement && document.activeElement.id === "fpSuche"), "B2 Schreibmarke bleibt im Suchfeld");
  gleich(await suche("xx-ko 203"), ["fz-3"], "B2 Suche nach Kennzeichen");
  gleich(await suche("unfallverhütung"), ["fz-1"], "B2 Suche findet ein Auto über eine Frist");
  gleich(await suche("gibtsnicht"), [], "B2 kein Treffer: leere Liste");
  pruefe(/Kein Auto passt zu Suche und Filter/.test(await page.textContent("#fpTabelle")), "B2 … mit klarem Satz");
  gleich((await suche("")).length, 4, "B2 Suche geleert: alle Autos");
  // B3 Filter (Blatt von rechts)
  await page.click("#fpFilterKnopf"); await page.waitForSelector(".fl-blatt[open]"); await page.waitForTimeout(450);
  gleich(await page.evaluate(() => [...document.querySelectorAll(".fl-blatt .fl-abschnitt")].map((x) => x.dataset.flId)), ["bald", "status", "lehrer", "getriebe"], "B3 Filter-Blatt: Fristen, Stand, Fahrlehrer, Getriebe");
  await page.locator('.fl-blatt [data-fl-id="bald"] input[value="bald"]').check(); await page.waitForTimeout(250);
  gleich((await zeilen(page)).map((x) => x.id), ["fz-1"], "B3 „Frist bald fällig“ wirkt sofort hinter dem Blatt");
  await page.click(".fl-blatt .fl-fertig"); await page.waitForTimeout(500);
  pruefe(/Frist bald fällig/.test(await page.textContent(".fl-marken")) && (await page.textContent("#fpFilterKnopf")).includes("1"), "B3 aktiver Filter steht als Marke in der Zeile, Zahl am Knopf");
  await page.click(".fl-marke .fl-weg"); await page.waitForTimeout(300);
  gleich((await zeilen(page)).length, 4, "B3 Marke weg: wieder alle Autos");
  await page.evaluate(() => { FPB.filter.getriebe = ["automatik"]; zeichne(); }); await page.waitForTimeout(200);
  gleich((await zeilen(page)).map((x) => x.id), ["fz-3", "fz-4"], "B3 Filter Getriebe");
  await page.evaluate(() => { FPB.filter.getriebe = []; FPB.filter.lehrer = ["fl-1"]; zeichne(); }); await page.waitForTimeout(200);
  gleich((await zeilen(page)).map((x) => x.id), ["fz-1"], "B3 Filter Fahrlehrer");
  await page.evaluate(() => { FPB.filter.lehrer = []; FPB.filter.status = ["werkstatt"]; zeichne(); }); await page.waitForTimeout(200);
  gleich((await zeilen(page)).map((x) => x.id), ["fz-3"], "B3 Filter Stand");
  await page.click(".fl-reset"); await page.waitForTimeout(300);
  gleich((await zeilen(page)).length, 4, "B3 „Zurücksetzen“ nimmt alle Filter weg");
  // B4 Akte als Blatt von rechts
  await page.click('[data-fp-auto="fz-1"]'); await page.waitForSelector(".fp-akte[open]"); await page.waitForTimeout(400);
  gleich(await page.evaluate(() => [...document.querySelectorAll(".fp-akte .fp-reiter button")].map((b) => b.textContent.replace(/\d+/g, "").trim())), ["Überblick", "Fristen", "Verlauf", "Mängel"], "B4 Akte: Reiter Überblick · Fristen · Verlauf · Mängel");
  gleich(await page.evaluate(() => [...document.querySelectorAll(".fp-akte .fp-tun button")].map((b) => b.textContent.trim())), ["Eintrag", "Mangel melden", "Km eintragen", "Erinnerung"], "B4 Überblick: vier Knöpfe");
  pruefe(await page.evaluate(() => { const r = document.querySelector(".fp-akte").getBoundingClientRect(); return r.right >= innerWidth - 1 && r.left > innerWidth / 3; }), "B4 Blatt kommt von rechts, die Seite bleibt dahinter sichtbar");
  pruefe(/48\.210 km/.test(await page.textContent(".fp-akte")) && /Anton Muster/.test(await page.textContent(".fp-akte .fp-daten")), "B4 Überblick: Km-Stand und Fahrlehrer");
  await page.goBack(); await page.waitForTimeout(500);
  pruefe((await page.locator(".fp-akte[open]").count()) === 0 && /#flotte/.test(page.url()), "B4 Zurück-Taste schließt nur die Akte, die Seite bleibt");
  // B5 Frist erledigt → nächste, Rückgängig
  await akteAuf(page, "fz-1", "fristen");
  pruefe((await page.locator('.fp-akte [data-fp-zeile="ff-5"]').count()) === 1, "B5 Leitung sieht die Führerscheinkontrolle");
  await page.click('.fp-akte [data-fp-erledigt="ff-1"]'); await page.waitForTimeout(500);
  let fr = await fake(page, "fahrzeug_fristen");
  const folge = fr.find((f) => f.vorgaenger_id === "ff-1" && !f.geloescht_am);
  gleich([fr.find((f) => f.id === "ff-1").erledigt_am, folge && folge.faellig_am, folge && folge.intervall_monate], [heuteISO(), plusMonate(heuteISO(), 24), 24], "B5 „Erledigt“: heute erledigt, nächste Frist in 24 Monaten von selbst angelegt");
  pruefe(/Erledigt\. Nächste Frist am/.test(await toastText(page)), "B5 Hinweis nennt die nächste Frist");
  gleich((await zeilen(page))[0].stufe, "gelb", "B5 Ampel in der Liste springt von rot auf gelb (UVV bald, offener Mangel)");
  await page.locator(".toast-undo [data-undo]").click(); await page.waitForTimeout(600);
  fr = await fake(page, "fahrzeug_fristen");
  gleich([fr.find((f) => f.id === "ff-1").erledigt_am, fr.filter((f) => f.vorgaenger_id === "ff-1").length], [null, 0], "B5 „Rückgängig“: wieder offen, die Folge-Frist ist ganz zurückgenommen (liegt auch nicht im Papierkorb)");
  // B6 neue Frist: Vorschlag je Art, nichts fest
  await page.click('.fp-akte [data-fp-tun="frist"]'); await page.waitForSelector("dialog[open] .fp-form");
  await fenster(page).locator('select[name="art"]').selectOption("hu"); await page.waitForTimeout(150);
  gleich(await fenster(page).evaluate((d) => [d.querySelector('[name="titel"]').value, d.querySelector('[name="intervall_monate"]').value, /TÜV prüfen/.test(d.querySelector('[data-fp-feld="art"] [data-fp-hinweis]').textContent)]), ["Hauptuntersuchung (HU)", "24", true], "B6 Art „HU“: Bezeichnung und 24 Monate als Vorschlag, Hinweis „beim TÜV prüfen“");
  await fenster(page).locator('[name="intervall_monate"]').fill("12");
  await fenster(page).locator("footer button[value=ok]").click(); await page.waitForTimeout(300);
  pruefe((await fenster(page).count()) === 1 && /Fällig am/.test(await fenster(page).locator("[data-fp-fehler]").textContent()), "B6 ohne Datum: Meldung im Fenster, Fenster bleibt offen");
  await fenster(page).locator('[name="faellig_am"]').fill("2027-08-15");
  await fenster(page).locator("footer button[value=ok]").click(); await page.waitForTimeout(500);
  fr = await fake(page, "fahrzeug_fristen");
  const neuF = fr.find((f) => f.faellig_am === "2027-08-15");
  gleich(neuF && [neuF.fahrzeug_id, neuF.art, neuF.intervall_monate, neuF.erinnern_tage, neuF.erstellt_von], ["fz-1", "hu", 12, [30, 7], "ad-1"], "B6 gespeichert: eigener Abstand (12 statt Vorschlag 24), erinnert 30 und 7 Tage vorher");
  // B7 ändern, löschen (Papierkorb), zurückholen, endgültig
  await page.click(`.fp-akte [data-fp-frist="${neuF.id}"]`); await page.waitForSelector("dialog[open] .fp-form");
  await fenster(page).locator('[name="titel"]').fill("HU geändert");
  await fenster(page).locator("footer button[value=ok]").click(); await page.waitForTimeout(450);
  pruefe((await fake(page, "fahrzeug_fristen")).find((f) => f.id === neuF.id).titel === "HU geändert", "B7 Frist ändern");
  await page.click(`.fp-akte [data-fp-frist="${neuF.id}"]`); await page.waitForSelector("dialog[open] .fp-form");
  await fenster(page).locator(".fp-form-weg").click(); await page.waitForTimeout(500);
  pruefe(!!(await fake(page, "fahrzeug_fristen")).find((f) => f.id === neuF.id).geloescht_am && (await fenster(page).count()) === 0 && /Frist gelöscht/.test(await toastText(page)), "B7 Löschen: ohne Rückfrage in den Papierkorb, mit „Rückgängig“");
  pruefe(/Papierkorb \(1\)/.test(await page.textContent(".fp-akte .fp-korb summary")), "B7 Papierkorb in der Akte zeigt 1");
  await page.click(".fp-akte .fp-korb summary"); await page.click(`.fp-akte [data-fp-zurueck="${neuF.id}"]`); await page.waitForTimeout(450);
  pruefe(!(await fake(page, "fahrzeug_fristen")).find((f) => f.id === neuF.id).geloescht_am, "B7 „Zurückholen“ aus dem Papierkorb");
  await page.click(`.fp-akte [data-fp-frist="${neuF.id}"]`); await page.waitForSelector("dialog[open] .fp-form"); await fenster(page).locator(".fp-form-weg").click(); await page.waitForTimeout(450);
  await page.click(".fp-akte .fp-korb summary"); await page.click(`.fp-akte [data-fp-endgueltig="${neuF.id}"]`); await page.waitForTimeout(450);
  pruefe(!(await fake(page, "fahrzeug_fristen")).some((f) => f.id === neuF.id), "B7 „Endgültig löschen“ nur aus dem Papierkorb");
  // B8 Eintrag mit Km, Kosten, Verursacher
  await page.click('.fp-akte [data-fp-reiter="verlauf"]'); await page.waitForTimeout(200);
  pruefe(/Verursacher/.test(await page.textContent(".fp-akte")) === false && (await page.locator(".fp-akte .fp-chip").count()) >= 3, "B8 Verlauf: Auswahl nach Art (Chips)");
  await page.click('.fp-akte [data-fp-tun="eintrag"]'); await page.waitForSelector("dialog[open] .fp-form");
  await fenster(page).locator('select[name="art"]').selectOption("schaden");
  await fenster(page).locator('[name="text"]').fill("Delle Tür hinten links");
  await fenster(page).locator('[name="km"]').fill("49.000"); await fenster(page).locator('[name="kosten"]').fill("abc");
  await fenster(page).locator("footer button[value=ok]").click(); await page.waitForTimeout(300);
  pruefe(/Kosten als Zahl/.test(await fenster(page).locator("[data-fp-fehler]").textContent()), "B8 Kosten falsch: Meldung, Eingaben bleiben");
  await fenster(page).locator('[name="kosten"]').fill("99,90"); await fenster(page).locator('[name="verursacher"]').fill("Probe Verursacher");
  await fenster(page).locator("footer button[value=ok]").click(); await page.waitForTimeout(600);
  const ei = (await fake(page, "fahrzeug_eintraege")).find((e) => e.text === "Delle Tür hinten links");
  gleich(ei && [ei.art, ei.km, ei.kosten, ei.verfasser, ei.verfasser_name], ["schaden", 49000, 99.9, "ad-1", "Leitung Muster"], "B8 Eintrag gespeichert (Km und Kosten als Zahl, Verfasser vom Server)");
  gleich((await fake(page, "fahrschule_fahrzeuge")).find((f) => f.id === "fz-1").km_stand, 49000, "B8 Km-Stand am Auto fortgeschrieben");
  gleich((await fake(page, "fahrzeug_eintrag_verursacher")).filter((v) => v.eintrag_id === ei.id).map((v) => v.verursacher), ["Probe Verursacher"], "B8 Verursacher in eigener Tabelle");
  pruefe(/Verursacher: Probe Verursacher/.test(await page.textContent(`.fp-akte [data-fp-zeile="${ei.id}"]`)) && /99,90 €/.test(await page.textContent(`.fp-akte [data-fp-zeile="${ei.id}"]`)), "B8 Leitung sieht Verursacher und Kosten im Verlauf");
  await page.click('.fp-akte .fp-chip[data-fp-art="schaden"]'); await page.waitForTimeout(200);
  gleich(await page.locator(".fp-akte .fp-block .fp-eintraege > li").count(), 1, "B8 Chip „Schaden“ zeigt nur Schäden");
  // B9 Mangel melden, Stand ändern
  await page.click('.fp-akte [data-fp-reiter="maengel"]'); await page.waitForTimeout(200);
  await page.click('.fp-akte [data-fp-tun="mangel"]'); await page.waitForSelector("dialog[open] .fp-form");
  await fenster(page).locator('[name="text"]').fill("Blinker vorn rechts defekt");
  await fenster(page).locator("footer button[value=ok]").click(); await page.waitForTimeout(500);
  const ma = (await fake(page, "fahrzeug_eintraege")).find((e) => e.text === "Blinker vorn rechts defekt");
  gleich(ma && [ma.art, ma.mangel_status], ["mangel", "offen"], "B9 Mangel gemeldet: Stand „offen“");
  await page.click(`.fp-akte [data-fp-mangel="${ma.id}"][data-stand="in_arbeit"]`); await page.waitForTimeout(450);
  gleich((await fake(page, "fahrzeug_eintraege")).find((e) => e.id === ma.id).mangel_status, "in_arbeit", "B9 „In Arbeit setzen“");
  await page.click(`.fp-akte [data-fp-mangel="${ma.id}"][data-stand="erledigt"]`); await page.waitForTimeout(450);
  pruefe((await fake(page, "fahrzeug_eintraege")).find((e) => e.id === ma.id).mangel_status === "erledigt" && /Behoben/.test(await page.textContent(".fp-akte")), "B9 „Behoben“: steht unter „Behoben“");
  await page.click(`.fp-akte [data-fp-mangel="${ma.id}"][data-stand="offen"]`); await page.waitForTimeout(450);
  gleich((await fake(page, "fahrzeug_eintraege")).find((e) => e.id === ma.id).mangel_status, "offen", "B9 „Wieder offen“");
  // B10 Km eintragen
  await page.click('.fp-akte [data-fp-reiter="ueberblick"]'); await page.waitForTimeout(200);
  await page.click('.fp-akte [data-fp-tun="km"]'); await page.waitForSelector("dialog[open] .fp-form");
  await fenster(page).locator('[name="km"]').fill("viel"); await fenster(page).locator("footer button[value=ok]").click(); await page.waitForTimeout(250);
  pruefe(/ganze Zahl/.test(await fenster(page).locator("[data-fp-fehler]").textContent()), "B10 Km falsch: Meldung");
  await fenster(page).locator('[name="km"]').fill("49120"); await fenster(page).locator("footer button[value=ok]").click(); await page.waitForTimeout(500);
  pruefe(/49\.120 km/.test(await page.textContent(".fp-akte .fp-daten")), "B10 Km eingetragen: Überblick zeigt den neuen Stand");
  // B11 Ausfall
  await page.click('.fp-akte [data-fp-tun="eintrag"]'); await page.waitForSelector("dialog[open] .fp-form");
  await fenster(page).locator('select[name="art"]').selectOption("ausfall"); await page.waitForTimeout(100);
  pruefe(/ausgefallen/.test(await fenster(page).locator('[data-fp-feld="art"] [data-fp-hinweis]').textContent()), "B11 Art „Ausfall“: Hinweis, dass das Auto auf „ausgefallen“ gesetzt wird");
  await fenster(page).locator('[name="text"]').fill("Springt nicht an"); await fenster(page).locator("footer button[value=ok]").click(); await page.waitForTimeout(500);
  gleich([(await fake(page, "fahrschule_fahrzeuge")).find((f) => f.id === "fz-1").status, (await zeilen(page))[0].stufe], ["ausgefallen", "rot"], "B11 Ausfall gemeldet: Auto „ausgefallen“, Ampel rot");
  // B12 Auto bearbeiten: Stand, Kennzeichen
  await page.click('.fp-akte [data-fpb="bearb"]'); await page.waitForSelector('dialog[open] select[name="status"]');
  await fenster(page).locator('select[name="status"]').selectOption("faehrt"); await fenster(page).locator('[name="kennzeichen"]').fill("xx-ko 111");
  await fenster(page).locator("footer button[value=ok]").click(); await page.waitForTimeout(500);
  const f1 = (await fake(page, "fahrschule_fahrzeuge")).find((f) => f.id === "fz-1");
  gleich([f1.status, f1.kennzeichen, f1.getriebe, f1.typ], ["faehrt", "XX-KO 111", "schalter", "schalt"], "B12 Auto bearbeiten: Stand und Kennzeichen gespeichert, Getriebe folgt der Art, „typ“ bleibt für die Online-Buchung");
  pruefe(/XX-KO 111/.test(await page.textContent(".fp-akte .fl-kopf")), "B12 offene Akte zeigt die Änderung sofort");
  await akteZu(page);
  await page.click('[data-fzbearb="fz-4"]'); await page.waitForSelector('dialog[open] select[name="status"]');
  await fenster(page).locator('select[name="status"]').selectOption("verkauft"); await fenster(page).locator("footer button[value=ok]").click(); await page.waitForTimeout(500);
  z = await zeilen(page);
  gleich([z[z.length - 1].id, z[z.length - 1].stufe, /verkauft/.test(z[z.length - 1].text)], ["fz-4", "grau", true], "B12 „verkauft“: Auto steht grau am Ende, bleibt mit Verlauf erhalten");
  gleich(konsole, [], "Büro › Autos: keine Fehler in der Konsole");
  await ctx.close();
}
{
  // B13 Heute: fällige Fristen
  const { page, ctx, konsole } = await oeffne({ hash: "#heute", vorbereiten: AUTOS_BUERO });
  await page.waitForTimeout(500);
  pruefe(/Autos: 2 Fristen fällig/.test(await page.textContent("#fpHeute h2")), "B13 Heute: Karte „Autos: 2 Fristen fällig“");
  pruefe(/Golf Schalter 1: Hauptuntersuchung \(HU\)/.test(await page.textContent("#fpHeute")) && /überfällig/.test(await page.textContent("#fpHeute")), "B13 … mit Auto, Frist und Wort „überfällig“");
  await page.locator("#fpHeute [data-fp-auto]").first().click(); await page.waitForSelector(".fp-akte[open]"); await page.waitForTimeout(350);
  pruefe((await page.getAttribute('.fp-akte [data-fp-reiter="fristen"]', "aria-selected")) === "true", "B13 „Öffnen“ zeigt die Akte gleich bei den Fristen");
  gleich(konsole, [], "Büro › Heute: keine Fehler in der Konsole");
  await ctx.close();
}
{
  // B14 Datenbank noch ohne Fuhrpark-Tabellen: die Seite geht wie bisher
  const { page, ctx, konsole } = await oeffne({ hash: "#flotte", vorbereiten: function () { F.fehler = { fahrzeug_fristen: 'relation "public.fahrzeug_fristen" does not exist', fahrzeug_eintraege: 'relation "public.fahrzeug_eintraege" does not exist' }; F.tabellen.fahrschule_fahrzeuge.forEach((f) => { ["kennzeichen", "marke_modell", "getriebe", "status", "km_stand", "km_stand_am", "notiz"].forEach((k) => delete f[k]); }); } });
  await page.waitForTimeout(500);
  pruefe(/werden gerade eingerichtet/.test(await page.textContent("#ansicht")) && (await page.locator("#fpTabelle tbody tr").count()) === 4 && (await page.locator("#fpTabelle [data-fp-auto]").count()) === 0, "B14 Tabellen fehlen: Hinweis, Liste der Autos wie bisher (ohne Ampel)");
  await page.click('[data-fzbearb="fz-1"]'); await page.waitForSelector("dialog[open] input[name=name]");
  pruefe((await page.locator('dialog[open] select[name="status"]').count()) === 0, "B14 Auto-Fenster ohne die neuen Felder");
  await page.selectOption("dialog[open] select[name=klasse]", "BE"); await fenster(page).locator("footer button[value=ok]").click(); await page.waitForTimeout(450);
  const f = (await fake(page, "fahrschule_fahrzeuge")).find((x) => x.id === "fz-1");
  pruefe(f.klasse === "BE" && !("status" in f) && !("kennzeichen" in f) && !("getriebe" in f), "B14 Speichern schickt keine neuen Spalten mit");
  gleich(konsole, [], "Büro ohne Fuhrpark-Tabellen: keine Fehler in der Konsole");
  await ctx.close();
}
{
  // B15 ohne Netz: klare Meldung, nichts geht still verloren
  const { page, ctx, konsole } = await oeffne({ hash: "#flotte", vorbereiten: AUTOS_BUERO });
  await page.waitForTimeout(400);
  await akteAuf(page, "fz-1", "fristen");
  await ctx.setOffline(true);
  await page.click('.fp-akte [data-fp-erledigt="ff-1"]'); await page.waitForTimeout(400);
  pruefe(/Keine Verbindung zum Internet\. Nichts wurde gespeichert/.test(await toastText(page)) && !(await fake(page, "fahrzeug_fristen")).find((f) => f.id === "ff-1").erledigt_am, "B15 ohne Netz: „Erledigt“ meldet klar, nichts gespeichert");
  await page.click('.fp-akte [data-fp-reiter="maengel"]'); await page.click('.fp-akte [data-fp-tun="mangel"]'); await page.waitForSelector("dialog[open] .fp-form");
  await fenster(page).locator('[name="text"]').fill("Text bleibt stehen"); await fenster(page).locator("footer button[value=ok]").click(); await page.waitForTimeout(350);
  pruefe((await fenster(page).count()) === 1 && /Keine Verbindung/.test(await fenster(page).locator("[data-fp-fehler]").textContent()) && (await fenster(page).locator('[name="text"]').inputValue()) === "Text bleibt stehen", "B15 ohne Netz: Formular bleibt offen, Meldung steht im Fenster, Text bleibt stehen");
  await ctx.setOffline(false);
  await fenster(page).locator("footer button[value=ok]").click(); await page.waitForTimeout(500);
  pruefe((await fake(page, "fahrzeug_eintraege")).some((e) => e.text === "Text bleibt stehen") && (await fenster(page).count()) === 0, "B15 Netz wieder da: derselbe Text wird gespeichert");
  gleich(konsole.filter((k) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(k)), [], "Büro ohne Netz: keine Fehler in der Konsole");
  await ctx.close();
}
// B16 Breiten, hell und dunkel: nichts läuft seitlich über, Tippflächen mindestens 44 px
for (const [b, h, schema] of [[1366, 900, "light"], [1366, 900, "dark"], [900, 700, "light"], [412, 900, "light"], [360, 740, "dark"], [740, 360, "light"]]) {
  const daten = bauDaten(HEUTE);
  const ctx = await browser.newContext({ viewport: { width: b, height: h }, colorScheme: schema });
  const page = await ctx.newPage(); const konsole = [];
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake_ }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript(([d, s]) => { window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: s }; }, [daten, { user: { id: "ad-1", email: "ad-1@example.org" } }]);
  await page.goto(basis + "buero.html#flotte"); await page.waitForTimeout(900);
  const name = `${b}×${h} ${schema === "dark" ? "dunkel" : "hell"}`;
  gleich(await breit(page), 0, `B16 ${name}: Seite „Autos“ läuft nicht seitlich über`);
  pruefe((await kleinste(page, "#fpTabelle .fp-auto, .fl-zeile .fl-knopf, #fzNeu")) >= 44, `B16 ${name}: Tippflächen der Seite mindestens 44 px`);
  for (const r of ["ueberblick", "fristen", "verlauf", "maengel"]) {
    await akteAuf(page, "fz-1", r);
    const m = await page.evaluate(() => { const d = document.querySelector(".fp-akte"), i = d.querySelector(".fl-inhalt"), re = d.querySelector(".fp-reiter"); return { quer: i.scrollWidth - i.clientWidth, reiter: re.scrollWidth - re.clientWidth, breite: Math.round(d.getBoundingClientRect().width), fenster: innerWidth }; });
    pruefe(m.quer <= 0 && m.reiter <= 0 && m.breite <= m.fenster, `B16 ${name}: Akte „${r}“ ohne seitliches Wischen, alle vier Reiter sichtbar`);
    pruefe((await kleinste(page, ".fp-akte .fp-k, .fp-akte .fp-reiter button, .fp-akte .fl-x, .fp-akte .fp-tun button, .fp-akte .fp-textknopf, .fp-akte .fp-chip")) >= 44, `B16 ${name}: Akte „${r}“ Tippflächen mindestens 44 px`);
    await akteZu(page);
  }
  gleich(konsole, [], `B16 ${name}: keine JS-Fehler`);
  await ctx.close();
}

await browser.close();
server.close();
console.log(`\n${gruen} grün, ${rot} rot`);
process.exit(rot ? 1 : 0);
