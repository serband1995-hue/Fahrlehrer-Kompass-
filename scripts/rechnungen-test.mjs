// R3 T1: Rechnungen im Büro. Teil 1: Rechen-Bausteine (rechnung-kern.js, ohne Browser). Teil 2: echter Browser, erfundene Vorführdaten
// (Datenbank nachgestellt; die echten Datenbank-Regeln prüft rechnungen-sql-test.mjs). Prüft: Schalter aus = nichts sichtbar und keine
// Abfrage, Einstellungen, Rechnungslauf, Entwurf bearbeiten (Zurück-Taste), Ausstellen, keine doppelte Abrechnung, Storno, PDF,
// DATEV, Papierkorb, Akte, Rollen, 360 px, keine Konsolenfehler.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/rechnungen-test.mjs [ordner-fuer-fotos]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { bauDaten, vorfuehrZusatz } = require("../buero-vorfuehrung.js");
const { chromium } = require("playwright");
const KR = require("../kompass-rechnen.js");
const RK = require("../rechnung-kern.js");
globalThis.KR = KR;
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const FOTOS = process.argv[2] || null;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const HEUTE = new Date().toLocaleDateString("sv-SE");
const JAHR = HEUTE.slice(0, 4);
let probleme = 0, pruefungen = 0;
function fehler(text) { probleme++; console.log("FEHLER:", text); }
function pruefe(name, ok, info) { pruefungen++; if (!ok) fehler(name + (info !== undefined ? " → " + info : "")); }
const gleich = (name, ist, soll) => pruefe(name, JSON.stringify(ist) === JSON.stringify(soll), JSON.stringify(ist) + " statt " + JSON.stringify(soll));

/* ---------- 1) Kern ---------- */
{
  const z = (art, datum, menge, einzel, o = {}) => Object.assign({ art, datum, menge, einzelCent: einzel, cent: einzel * menge, text: art, fehlt: false, entfaellt: false }, o);
  const konto = { leistungen: [z("grundbetrag", "2026-01-02", 1, 39000), z("fahrstunde", "2026-02-01", 2, 5500), z("fahrstunde", "2026-02-01", 1, 5500), z("fahrstunde", "2026-03-01", 2, 5500),
    z("nacht", "2026-03-02", 1, null, { fehlt: true }), z("ueberland", "2026-03-02", 1, 0, { entfaellt: true })] };
  const r = (id, o) => Object.assign({ id, schueler_id: "s", status: "ausgestellt", art: "rechnung", nummer: id, posten: [] }, o);
  let o = RK.offenePosten(konto, [], "s", {});
  gleich("Kern: alles offen, ohne Preis/entfällt nicht dabei", [o.posten.length, o.posten.reduce((a, p) => a + p.cent, 0), o.ohnePreis.length], [4, 39000 + 5 * 5500, 1]);
  const alt = r("R1", { posten: [{ quelle: "grundbetrag", menge: 1 }, { quelle: "fahrstunde|2026-02-01", menge: 2 }] });
  o = RK.offenePosten(konto, [alt], "s", {});
  gleich("Kern: berechnete Menge je Tag abgezogen", o.posten.map((p) => [p.quelle, p.menge]), [["fahrstunde|2026-02-01", 1], ["fahrstunde|2026-03-01", 2]]);
  o = RK.offenePosten(konto, [alt, r("S1", { art: "storno", storno_von: "R1" })], "s", {});
  gleich("Kern: stornierte Rechnung gibt die Leistungen wieder frei", o.posten.length, 4);
  o = RK.offenePosten(konto, [r("E", { status: "entwurf", posten: alt.posten })], "s", {});
  gleich("Kern: Entwurf sperrt auch", o.posten.length, 2);
  o = RK.offenePosten(konto, [r("E", { status: "entwurf", geloescht_am: "x", posten: alt.posten })], "s", {});
  gleich("Kern: Entwurf im Papierkorb sperrt nicht", o.posten.length, 4);
  gleich("Kern: anderer Schüler unberührt", RK.offenePosten(konto, [r("R2", { schueler_id: "t", posten: alt.posten })], "s", {}).posten.length, 4);
  gleich("Kern: Zeitraum", RK.offenePosten(konto, [], "s", { von: "2026-02-15", bis: "2026-03-15" }).posten.length, 1);
  const entwurf = r("E2", { status: "entwurf", posten: [{ quelle: "grundbetrag", menge: 1, text: "Grundbetrag" }] });
  gleich("Kern: doppelt berechnet wird gemeldet", RK.doppelt(entwurf, konto, [alt, entwurf]).map((d) => d.nummern), [["R1"]]);
  gleich("Kern: nicht doppelt", RK.doppelt(entwurf, konto, [entwurf]).length, 0);
  gleich("Kern: Steuer 19 %", RK.summen([{ menge: 1, einzel_cent: 11900 }], { modus: "regel", satz: 19 }), { brutto_cent: 11900, netto_cent: 10000, steuer_cent: 1900, satz: 19 });
  gleich("Kern: Kleinunternehmer ohne Steuer", RK.summen([{ menge: 1, einzel_cent: 11900 }], { modus: "klein", satz: 19 }).steuer_cent, 0);
  gleich("Kern: ohne Einstellung fehlt Umsatzsteuer", RK.fehlendes({ empfaenger: { name: "a", anschrift: "b" }, leistung_von: "2026-01-01", leistung_bis: "2026-01-01", posten: [{ menge: 1, einzel_cent: 1 }] }, { anschrift: "x", steuernummer: "1" }, {}), ["Umsatzsteuer-Einstellung für Rechnungen"]);
  const d = RK.datevCsv([
    { status: "ausgestellt", art: "rechnung", datum: "2026-03-05", nummer: "RE-2026-0001", brutto_cent: 11900, steuer: { modus: "regel" }, empfaenger: { name: "=Müller; Ä" } },
    { status: "ausgestellt", art: "storno", datum: "2026-03-06", nummer: "RE-2026-0002", storno_nummer: "RE-2026-0001", brutto_cent: -11900, steuer: { modus: "regel" }, empfaenger: { name: "Müller" } },
    { status: "ausgestellt", art: "rechnung", datum: "2026-03-07", nummer: "RE-2026-0003", brutto_cent: 100, steuer: { modus: "frei" }, empfaenger: { name: "B" } },
    { status: "entwurf", datum: "2026-03-07", brutto_cent: 5 },
    { status: "ausgestellt", art: "rechnung", datum: "2026-04-01", nummer: "RE-2026-0004", brutto_cent: 1, steuer: {}, empfaenger: {} },
  ], { von: "2026-03-01", bis: "2026-03-31", datev: { berater: "1234", mandant: "56" }, jetzt: new Date(2026, 3, 1, 12, 0, 0) });
  const zl = d.text.split("\r\n");
  gleich("DATEV: Anzahl (Entwurf und April nicht dabei)", d.anzahl, 3);
  pruefe("DATEV: Kopfzeile EXTF 700/21 mit Beraternummer und Zeitraum", zl[0].startsWith('"EXTF";700;21;"Buchungsstapel";13;20260401120000000;;"RE";"";"";1234;56;20260101;4;20260301;20260331;') && zl[0].split(";").length === 31, zl[0]);
  gleich("DATEV: Spaltenzeile", zl[1], RK.DATEV_SPALTEN.join(";"));
  gleich("DATEV: Rechnung (Soll, Debitor an Erlös 8400, TTMM)", zl[2], '119,00;"S";"EUR";;;"";10000;8400;"";0503;"RE-2026-0001";"";;"Müller Ä"');
  gleich("DATEV: Storno als Haben mit Bezug", zl[3], '119,00;"H";"EUR";;;"";10000;8400;"";0603;"RE-2026-0002";"RE-2026-0001";;"Storno Müller"');
  pruefe("DATEV: steuerfrei auf 8100", zl[4].includes(";10000;8100;"), zl[4]);
  gleich("Kern: halbe Cent weg von null, ohne Gleitkomma-Fehler", [RK.cent(1.5, 4501), RK.cent(0.29, 50), RK.cent(0.29, -50), RK.summen([{ menge: 0.29, einzel_cent: 50 }], {}).brutto_cent], [6752, 15, -15, 15]);
  {
    const paket = { art: "paket", datum: "2026-04-01", menge: 1, einzelCent: 100000, text: "Paket „X“" };
    const kp = { leistungen: [paket] }, qp = RK.quelle(paket);
    const neu = (posten) => ({ id: "n", schueler_id: "s", status: "entwurf", posten });
    const einzelAlt = r("R9", { posten: [{ quelle: "grundbetrag", menge: 1 }, { quelle: "fahrstunde|2026-02-01", menge: 2 }] });
    const paketAlt = r("R8", { posten: [{ quelle: qp, menge: 1 }] });
    gleich("Kern: Grundbetrag/Stunden berechnet, dann Paket → Warnung", RK.ueberschneidung(neu([{ quelle: qp, menge: 1, text: "Paket" }]), kp, [einzelAlt]).map((d) => d.nummern), [["R9"]]);
    gleich("Kern: Paket berechnet, dann storniert → Einzelleistungen warnen", RK.ueberschneidung(neu([{ quelle: "grundbetrag", menge: 1 }, { quelle: "fahrstunde|2026-02-01", menge: 1, text: "Fahrstunde" }]), konto, [paketAlt]).length, 2);
    gleich("Kern: Paket neu verkauft → Warnung", RK.ueberschneidung(neu([{ quelle: "paket|2026-05-01|Paket „Y“", menge: 1, text: "Y" }]), { leistungen: [] }, [paketAlt]).length, 1);
    gleich("Kern: über das Paket hinaus ist erlaubt", RK.ueberschneidung(neu([{ quelle: "fahrstunde|2026-05-01", menge: 1, text: "Fahrstunde, über das Paket hinaus" }]), kp, [paketAlt]).length, 0);
    // Nicht erschienen oder zu spät abgesagt: eigene Quelle, nie zweimal. Seit 23.12.2026 wird der Ausfall zuerst aus dem Paket genommen,
    // darum gelten gegenüber dem Paket dieselben Regeln wie für eine Fahrt (erlaubt nur „über das Paket hinaus“)
    { const aus = { datum: "2026-05-01", art: "fahrstunde", text: "Nicht erschienen oder zu spät abgesagt: Fahrstunde (45 Min.)", menge: 2, einzelCent: 5500, cent: 11000, ausfall: true }, fahrt = { ...aus, text: "Fahrstunde (45 Min.)", ausfall: undefined }, qa = RK.quelle(aus);
      gleich("Kern: Ausfall hat eine eigene Quelle", [qa, RK.quelle(fahrt)], ["ausfall|fahrstunde|2026-05-01", "fahrstunde|2026-05-01"]);
      const k = { leistungen: [paket, aus] }, altA = { ...einzelAlt, posten: [{ quelle: qa, menge: 2 }] };
      gleich("Kern: Ausfall über das berechnete Paket hinaus warnt nicht", RK.ueberschneidung(neu([{ quelle: qa, menge: 2, text: aus.text + ", über das Paket hinaus" }]), k, [paketAlt]).length, 0);
      gleich("Kern: Ausfall, der im berechneten Paket steckt → Warnung", RK.ueberschneidung(neu([{ quelle: qa, menge: 2, text: aus.text }]), k, [paketAlt]).length, 1);
      gleich("Kern: berechneter Ausfall, dann Paket → Warnung", RK.ueberschneidung(neu([{ quelle: qp, menge: 1, text: "Paket" }]), k, [altA]).length, 1);
      gleich("Kern: derselbe Ausfall ein zweites Mal → Warnung", RK.doppelt(neu([{ quelle: qa, menge: 2, text: aus.text }]), k, [altA]).length, 1);
      const altF = { ...einzelAlt, posten: [{ quelle: RK.quelle(fahrt), menge: 2 }] };
      gleich("Kern: Fahrt berechnet, dann „nicht erschienen“ → Warnung", RK.doppelt(neu([{ quelle: qa, menge: 2, text: aus.text }]), { leistungen: [aus] }, [altF]).length, 1);
      gleich("Kern: Ausfall berechnet, dann doch gefahren → Warnung", RK.doppelt(neu([{ quelle: RK.quelle(fahrt), menge: 2, text: "F" }]), { leistungen: [fahrt] }, [altA]).length, 1);
      gleich("Kern: Fahrt und echter Ausfall am selben Tag → keine Warnung", RK.doppelt(neu([{ quelle: qa, menge: 2, text: aus.text }]), { leistungen: [aus, fahrt] }, [altF]).length, 0);
      const o = RK.offenePosten({ leistungen: [aus, fahrt] }, [], neu([]).schueler_id, {}); gleich("Kern: Ausfall und Fahrt am selben Tag stehen beide im Entwurf", o.posten.map((p) => p.cent), [11000, 11000]); }
    gleich("Kern: stornierte Rechnung warnt nicht", RK.ueberschneidung(neu([{ quelle: qp, menge: 1 }]), kp, [einzelAlt, r("S9", { art: "storno", storno_von: "R9" })]).length, 0);
  }
  gleich("DATEV: ANSI-Zeichen", [...RK.cp1252("Ä€–Ł☺")], [0xc4, 0x80, 0x96, 0x4c, 0x3f]);
}

/* ---------- 2) Browser ---------- */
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

// Nachgestellte Datenbank-Funktionen (wie die Migration, vereinfacht)
function rpcAttrappe(F) {
  const T = () => F.tabellen.rechnungen;
  const einst = () => ((F.tabellen.rechnung_einstellungen || [])[0] || {}).daten || {};
  const kopf = () => ((F.tabellen.fahrschule_einstellungen || []).find((x) => x.schluessel === "beleg.fahrschule") || {}).wert || {};
  const naechste = () => { F.zaehler = (F.zaehler || 0) + 1; return "RE-" + new Date().getFullYear() + "-" + String(F.zaehler).padStart(4, "0"); };
  F.rpcs = F.rpcs || {};
  F.rpcs.rechnung_ausstellen = ({ p_id, p_stand }) => {
    const r = T().find((x) => x.id === p_id);
    if (!r || r.status !== "entwurf") throw new Error("Diese Rechnung ist schon ausgestellt");
    if ((r.geaendert_am || null) !== (p_stand || null)) throw new Error("Der Entwurf wurde inzwischen geändert");
    r.posten.forEach((p) => { p.cent = Math.round(p.menge * p.einzel_cent); });
    const e = einst(), satz = e.ust_modus === "regel" ? Number(e.ust_satz) : 0;
    const brutto = r.posten.reduce((a, p) => a + Math.round(p.menge * p.einzel_cent), 0), netto = satz ? Math.round(brutto * 100 / (100 + satz)) : brutto;
    Object.assign(r, { status: "ausgestellt", nummer: naechste(), lfd: F.zaehler, jahr: new Date().getFullYear(), datum: new Date().toLocaleDateString("sv-SE"), aussteller: Object.assign({}, kopf(), { name: kopf().name || "Fahrschule Muster" }), steuer: { modus: e.ust_modus, satz, hinweis: e.ust_modus === "klein" ? "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet (Kleinunternehmer)." : "" }, brutto_cent: brutto, netto_cent: netto, steuer_cent: brutto - netto });
    return JSON.parse(JSON.stringify(r));
  };
  F.rpcs.rechnung_stornieren = ({ p_id, p_grund }) => {
    const o = T().find((x) => x.id === p_id);
    if (T().some((x) => x.storno_von === p_id)) throw new Error("Diese Rechnung ist schon storniert");
    const r = Object.assign(JSON.parse(JSON.stringify(o)), { id: "st-" + p_id, art: "storno", nummer: naechste(), lfd: F.zaehler, storno_von: p_id, storno_nummer: o.nummer, storno_datum: o.datum, grund: p_grund, zahlungstext: "", brutto_cent: -o.brutto_cent, netto_cent: -o.netto_cent, steuer_cent: -o.steuer_cent, posten: o.posten.map((p) => Object.assign({}, p, { einzel_cent: -p.einzel_cent, cent: -p.cent })) });
    T().push(r);
    return JSON.parse(JSON.stringify(r));
  };
}

async function oeffne({ an = true, nutzer = "ad-1", breite = 1366, hoehe = 860, hash = "", einstellungen = true, fehlt = false, wer = "Paula Muster" }) {
  const d = bauDaten(HEUTE);
  const tabellen = vorfuehrZusatz(d.tabellen, HEUTE);
  tabellen.rechnungen = [];
  tabellen.rechnung_einstellungen = einstellungen ? [{ fahrschule_id: "fs-test-1", daten: { ust_modus: "regel", ust_satz: "19", praefix: "RE" } }] : [];
  tabellen.fahrschule_einstellungen = (tabellen.fahrschule_einstellungen || []).concat([{ fahrschule_id: "fs-test-1", schluessel: "beleg.fahrschule", wert: { name: "", anschrift: "Schulweg 1\n12345 Musterstadt", steuernummer: "12/345/6789", ustid: "" } }]);
  for (const s of tabellen.schueler) Object.assign(s, { strasse: "Beispielstraße 5", plz: "12345", ort: "Musterstadt" });
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, acceptDownloads: true, locale: "de-DE" });
  const page = await ctx.newPage();
  const konsole = [];
  page.on("console", (m) => { if (m.type() === "error" && !/\/logos\/[^/]+\.png/.test((m.location() || {}).url || "")) konsole.push(m.text()); });
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript(([t, k, s, an, fehlt, rpc]) => {
    window.__RECHNUNGEN_TEST = an;
    window.print = () => {};
    window.__FAKE = { tabellen: t, konten: k, session: s };
    if (fehlt) window.__FAKE.fehler = { rechnungen: 'relation "public.rechnungen" does not exist', rechnung_einstellungen: 'relation "public.rechnung_einstellungen" does not exist' };
    (0, eval)("(" + rpc + ")")(window.__FAKE);
  }, [tabellen, d.konten, { user: { id: nutzer, email: nutzer + "@example.org" } }, an, fehlt, rpcAttrappe.toString()]);
  await page.goto(basis + "buero.html" + hash);
  await page.waitForTimeout(500);
  if (wer) {
    const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1200 }).catch(() => null);
    if (frage) { await page.click(`#werListe button:has-text("${wer}")`); await page.keyboard.type("7352", { delay: 20 }); await page.waitForTimeout(200); }
  }
  return { page, ctx, konsole };
}
// Ein Fenster nimmt beim Schließen seinen Eintrag im Verlauf zurück (buero.js, verlaufZurueck), einen Augenblick später: erst danach weiter.
const fensterZu = (page) => page.waitForFunction(() => !document.querySelector("dialog[open]") && !(history.state && history.state.fenster != null));
const warte = (page, ms = 500) => page.waitForTimeout(ms);
const gehe = async (page, hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await warte(page, 500); };
const daten = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__FAKE.tabellen.rechnungen)));
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, " ").trim()).catch(() => "");
const zugriffe = (page) => page.evaluate(() => window.__FAKE.log.filter((e) => /rechnung/.test(e.tabelle || e.rpc || "")).length);
async function seitlich(page, name) {
  const mehr = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  pruefe(name + ": kein seitliches Scrollen", mehr <= 1, "+" + mehr + "px");
}
const foto = async (page, name) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, name + ".png"), fullPage: true }); };
const bestaetige = async (page, knopf) => { await page.click(`dialog[open] footer button:has-text("${knopf}")`); await warte(page, 600); };
const druck = (page) => page.evaluate(() => { const f = document.getElementById("rechnungDruckRahmen"); return f ? f.contentDocument.body.textContent.replace(/\s+/g, " ") : ""; });

// Schalter aus (Auslieferung): nichts sichtbar, keine Abfrage
{
  const { page, ctx, konsole } = await oeffne({ an: false, hash: "#zahlungen" });
  await warte(page, 600);
  pruefe("aus: kein Reiter Rechnungen", !(await page.$('a[href="#rechnungen"]')));
  await gehe(page, "#rechnungen");
  pruefe("aus: #rechnungen fällt auf Heute zurück", (await text(page, "#titel")) === "Heute", await text(page, "#titel"));
  await gehe(page, "#akte?id=s1&reiter=konto"); await warte(page, 400);
  pruefe("aus: keine Rechnungs-Karte in der Akte", !(await page.$(".re-akte")));
  await gehe(page, "#einstellungen");
  pruefe("aus: kein Einstellungs-Thema Rechnungen", !(await page.$('a[href*="thema=rechnungen"]')));
  gleich("aus: keine Abfrage zu Rechnungen", await zugriffe(page), 0);
  gleich("aus: keine Konsolenfehler", konsole, []);
  await ctx.close();
}
// Schalter in der ausgelieferten Datei ist aus
pruefe("Auslieferung: RECHNUNGEN_LIVE = false", /const RECHNUNGEN_LIVE = false;/.test(await readFile(join(ROOT, "buero-rechnungen.js"), "utf8")));

// Datenbank noch nicht bereit
{
  const { page, ctx, konsole } = await oeffne({ fehlt: true, hash: "#rechnungen" });
  await warte(page, 800);
  pruefe("ohne Migration: Hinweis statt Fehler", /Datenbank noch nicht bereit/.test(await text(page, "#ansicht")), await text(page, "#ansicht"));
  await gehe(page, "#akte?id=s1&reiter=konto"); await warte(page, 600);
  pruefe("ohne Migration: Konto bleibt, keine Rechnungs-Karte", !!(await page.$("[data-konto-kacheln]")) && !(await page.$(".re-akte")));
  gleich("ohne Migration: keine Konsolenfehler", konsole, []);
  await ctx.close();
}

// Rollen: Fahrlehrer kommt nicht an die Rechnungen
{
  const { page, ctx } = await oeffne({ nutzer: "fl-1", hash: "#rechnungen", wer: null });
  await warte(page, 800);
  pruefe("Fahrlehrer: keine Rechnungsseite", !(await page.$(".re-seite")) && !(await page.$('a[href="#rechnungen"]')));
  gleich("Fahrlehrer: keine Abfrage zu Rechnungen", await zugriffe(page), 0);
  await ctx.close();
}

// Einstellungen
{
  const { page, ctx, konsole } = await oeffne({ einstellungen: false, hash: "#rechnungen" });
  await warte(page, 800);
  pruefe("ohne Einstellung: Hinweis, was fehlt", /Umsatzsteuer-Einstellung/.test(await text(page, "[data-re-fehlt]")));
  await page.click('[data-re-fehlt] a[href="#einstellungen?thema=rechnungen"]'); await warte(page, 700);
  await page.selectOption('#reEinst [name="ust_modus"]', "frei");
  await page.click('#reEinst button[type="submit"]'); await warte(page, 300);
  pruefe("steuerfrei ohne Hinweistext wird nicht gespeichert", (await page.evaluate(() => window.__FAKE.tabellen.rechnung_einstellungen.length)) === 0);
  await page.selectOption('#reEinst [name="ust_modus"]', "klein");
  await page.fill('#reEinst [name="praefix"]', "fa");
  await page.click('#reEinst button[type="submit"]'); await warte(page, 500);
  gleich("Einstellungen gespeichert", await page.evaluate(() => { const d = window.__FAKE.tabellen.rechnung_einstellungen[0].daten; return [d.ust_modus, d.praefix, d.datev.konto_regel]; }), ["klein", "FA", "8400"]);
  await foto(page, "rechnung-einstellungen");
  gleich("Einstellungen: keine Konsolenfehler", konsole, []);
  await ctx.close();
}

// Ablauf: Lauf → Entwürfe → bearbeiten → ausstellen → PDF → Storno → DATEV
{
  const { page, ctx, konsole } = await oeffne({ hash: "#zahlungen" });
  await warte(page, 800);
  await page.click('.zahl-reiter a[href="#rechnungen"]'); await warte(page, 800);
  await page.click('.re-seite .tabs a:has-text("Rechnungslauf")'); await warte(page, 900);
  const kand = await page.$$eval("[data-re-kandidat]", (l) => l.map((e) => e.dataset.reKandidat));
  pruefe("Lauf: Schüler mit offenen Leistungen", kand.includes("s1") && kand.includes("s3"), kand.join(","));
  await foto(page, "rechnung-lauf");
  await page.check('[data-re-lauf="s1"]'); await warte(page, 300);
  await page.check('[data-re-lauf="s3"]'); await warte(page, 300);
  await page.click('[data-re="erzeugen"]'); await warte(page, 1500);
  let d = await daten(page);
  gleich("zwei Entwürfe, ohne Nummer", d.map((r) => [r.schueler_id, r.status, r.nummer]).sort(), [["s1", "entwurf", null], ["s3", "entwurf", null]]);
  const konto = await page.evaluate(() => { const k = kontoFuer(S.schueler.find((x) => x.id === "s1"), null); return k.leistungCent; });
  const s1 = d.find((r) => r.schueler_id === "s1");
  gleich("Entwurf s1: Positionen = Leistungen aus dem Konto", s1.posten.reduce((a, p) => a + p.cent, 0), konto);
  gleich("Entwurf s1: Empfänger aus dem Schüler", s1.empfaenger.anschrift, "Beispielstraße 5\n12345 Musterstadt");
  pruefe("danach auf Entwürfe", /ansicht=entwuerfe/.test(page.url()), page.url());

  // Bearbeiten: Zurück-Taste schließt nur das Fenster (mit Eingaben erst fragen)
  await page.click(`[data-re-zeile="${s1.id}"] [data-re="bearbeiten"]`); await warte(page, 500);
  await page.goBack(); await warte(page, 500);
  pruefe("Zurück schließt das Fenster, nicht die Seite", !(await page.$("dialog[open]")) && /#rechnungen/.test(page.url()), page.url());
  await page.click(`[data-re-zeile="${s1.id}"] [data-re="bearbeiten"]`); await warte(page, 500);
  await page.click("[data-re-pos-neu]");
  await page.locator("dialog[open] [data-re-pos]").last().locator('[data-f="text"]').fill("Lehrmaterial");
  await page.locator("dialog[open] [data-re-pos]").last().locator('[data-f="einzel"]').fill("12,50");
  await page.goBack(); await warte(page, 600);
  pruefe("Zurück mit Eingaben: erst fragen", /Eingaben verwerfen/.test(await text(page, "dialog[open]:last-of-type")));
  await bestaetige(page, "Weiter bearbeiten");
  pruefe("Summe läuft mit", (await text(page, "dialog[open] .re-summe")).includes(((konto + 1250) / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 })), await text(page, "dialog[open] .re-summe"));
  await foto(page, "rechnung-entwurf");
  await bestaetige(page, "Speichern");
  d = await daten(page);
  gleich("Entwurf gespeichert", d.find((r) => r.id === s1.id).posten.at(-1).cent, 1250);

  await page.click(`[data-re-zeile="${s1.id}"] [data-re="pdf"]`); await warte(page, 700);
  pruefe("Vorschau als Entwurf gekennzeichnet", /ENTWURF, keine gültige Rechnung/.test(await druck(page)));

  // Gesammelt ausstellen
  await page.check('[data-re="alle"]'); await warte(page, 400);
  await page.click('[data-re="sammel"]'); await warte(page, 1200);
  pruefe("Sicherheitsfrage vor dem Ausstellen", /2 Rechnungen/.test(await text(page, "dialog[open]")), await text(page, "dialog[open]"));
  await bestaetige(page, "Ja, ausstellen"); await warte(page, 600);
  d = await daten(page);
  gleich("beide ausgestellt mit fortlaufender Nummer", d.map((r) => r.nummer).sort(), [`RE-${JAHR}-0001`, `RE-${JAHR}-0002`]);
  await gehe(page, "#rechnungen?ansicht=liste");
  pruefe("ausgestellt: kein Bearbeiten, kein Löschen", !(await page.$('.re-seite [data-re="bearbeiten"]')) && !(await page.$('.re-seite [data-re="korb"]')));
  await foto(page, "rechnung-liste");
  const r1 = d.find((r) => r.schueler_id === "s1");
  await page.click(`[data-re-zeile="${r1.id}"] [data-re="pdf"]`); await warte(page, 700);
  const pdf = await druck(page);
  for (const [name, muster] of [["Name der Fahrschule", /Fahrschule/], ["Anschrift Fahrschule", /Schulweg 1/], ["Steuernummer", /12\/345\/6789/], ["Empfänger", /Beispielstraße 5/], ["Nummer", new RegExp(r1.nummer)],
    ["Rechnungsdatum", /Rechnungsdatum/], ["Leistungszeitraum", /Leistungszeitraum\s*\d{2}\.\d{2}\.\d{4}/], ["Menge und Leistung", /Menge/], ["netto", /Entgelt \(netto\)/], ["Steuersatz und Betrag", /Umsatzsteuer 19 %/]]) pruefe("PDF: " + name, muster.test(pdf), pdf.slice(0, 300));
  if (FOTOS) { const html = await page.evaluate((id) => reHTML(reFinde(id)), r1.id); const p2 = await ctx.newPage(); await p2.setContent(html); await p2.screenshot({ path: join(FOTOS, "rechnung-pdf.png"), fullPage: true }); await p2.close(); }

  // Nichts doppelt
  await gehe(page, "#rechnungen?ansicht=lauf"); await warte(page, 500);
  const kand2 = await page.$$eval("[data-re-kandidat]", (l) => l.map((e) => e.dataset.reKandidat));
  pruefe("abgerechnete Leistungen werden nicht noch einmal angeboten", !kand2.includes("s1") && !kand2.includes("s3"), kand2.join(","));

  // Storno
  await gehe(page, "#rechnungen?ansicht=liste");
  await page.click(`[data-re-zeile="${r1.id}"] [data-re="storno"]`); await warte(page, 400);
  await page.fill('dialog[open] [name="grund"]', "falscher Betrag");
  await bestaetige(page, "Stornieren");
  d = await daten(page);
  const st = d.find((r) => r.art === "storno");
  gleich("Storno-Rechnung mit eigener Nummer und negativem Betrag", [st && st.nummer, st && st.brutto_cent, st && st.storno_von], [`RE-${JAHR}-0003`, -r1.brutto_cent || -(konto + 1250), r1.id]);
  pruefe("Original bleibt und ist als storniert markiert, ohne zweiten Storno-Knopf", /storniert \(/.test(await text(page, `[data-re-zeile="${r1.id}"]`)) && !(await page.$(`[data-re-zeile="${r1.id}"] [data-re="storno"]`)));
  await page.click(`[data-re-zeile="${st.id}"] [data-re="pdf"]`); await warte(page, 700);
  pruefe("PDF Storno: Titel, Bezug, Grund", /Storno-Rechnung/.test(await druck(page)) && new RegExp("Storno zu\\s*" + r1.nummer).test(await druck(page)) && /falscher Betrag/.test(await druck(page)));
  await gehe(page, "#rechnungen?ansicht=lauf"); await warte(page, 500);
  pruefe("nach Storno wieder abrechenbar", !!(await page.$('[data-re-kandidat="s1"]')));

  // DATEV
  await gehe(page, "#rechnungen?ansicht=export");
  await page.click('[data-re="datev"]'); await warte(page, 400);
  pruefe("DATEV: Hinweis bei fehlender Berater-/Mandantennummer", /Beraternummer oder Mandantennummer fehlt/.test(await text(page, "dialog[open]")), await text(page, "dialog[open]"));
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click('dialog[open] footer button:has-text("Trotzdem herunterladen")')]);
  const inhalt = (await readFile(await dl.path())).toString("latin1").trim().split("\r\n");
  pruefe("DATEV-Datei: Name und 3 Buchungen", /^EXTF_Buchungsstapel_.*\.csv$/.test(dl.suggestedFilename()) && inhalt.length === 5 && inhalt[0].startsWith('"EXTF"'), dl.suggestedFilename() + " / " + inhalt.length);

  // Akte
  await fensterZu(page); await gehe(page, "#akte?id=s1&reiter=konto"); await warte(page, 700);
  pruefe("Akte s1: Rechnung und Storno sichtbar", (await page.$$(".re-akte [data-re-zeile]")).length === 2);
  await page.click('.re-akte [data-re="neu-entwurf"]'); await warte(page, 1200);
  pruefe("Akte: Entwurf erstellen öffnet ihn", /Entwurf bearbeiten/.test(await text(page, "dialog[open]")), await text(page, "dialog[open]"));
  await bestaetige(page, "Abbrechen");
  await foto(page, "rechnung-akte");

  // Papierkorb
  await gehe(page, "#rechnungen?ansicht=entwuerfe");
  const eid = (await daten(page)).find((r) => r.status === "entwurf").id;
  await page.click(`[data-re-zeile="${eid}"] [data-re="korb"]`); await warte(page, 600);
  pruefe("Löschen legt in den Papierkorb", !!(await daten(page)).find((r) => r.id === eid).geloescht_am && /Papierkorb \(1\)/.test(await text(page, ".re-korb summary")));
  await page.click(".re-korb summary"); await warte(page, 200);
  pruefe("Papierkorb nennt die 7 Tage", /in 7 Tagen/.test(await text(page, ".re-korb")), await text(page, ".re-korb"));
  await page.click('[data-re="zurueck"]'); await warte(page, 600);
  gleich("Wiederherstellen", (await daten(page)).find((r) => r.id === eid).geloescht_am, null);
  await page.click(`[data-re-zeile="${eid}"] [data-re="korb"]`); await warte(page, 600);
  if (!(await page.$(".re-korb[open]"))) await page.click(".re-korb summary");
  await page.click('[data-re="weg"]'); await warte(page, 400);
  await bestaetige(page, "Ja, endgültig löschen");
  gleich("endgültig weg, ausgestellte bleiben", [(await daten(page)).some((r) => r.id === eid), (await daten(page)).length], [false, 3]);
  gleich("Ablauf: keine Konsolenfehler", konsole, []);
  await ctx.close();
}

// Doppelt im Stapel, Wettlauf, Lauf-Meldung, fehlende Pakete, Suchfeld, 7 %
{
  const { page, ctx, konsole } = await oeffne({ hash: "#rechnungen?ansicht=lauf" });
  await warte(page, 1200);
  pruefe("Lauf: Betrag ist beschriftet", /noch nicht berechnet/.test(await text(page, '[data-re-kandidat="s1"]')));
  await page.check('[data-re-lauf="s1"]'); await warte(page, 300);
  await page.click('[data-re="erzeugen"]'); await warte(page, 1500);
  pruefe("Meldung: 1 Entwurf erstellt", /^1 Entwurf erstellt/.test(await text(page, "#toast")), await text(page, "#toast"));
  const e1 = (await daten(page))[0];
  await page.click(`[data-re-zeile="${e1.id}"] [data-re="korb"]`); await warte(page, 600);
  await gehe(page, "#rechnungen?ansicht=lauf");
  await page.check('[data-re-lauf="s1"]'); await warte(page, 300);
  await page.click('[data-re="erzeugen"]'); await warte(page, 1500);
  await page.click(".re-korb summary"); await warte(page, 200);
  await page.click('[data-re="zurueck"]'); await warte(page, 600);
  await page.check('[data-re="alle"]'); await warte(page, 400);
  await page.click('[data-re="sammel"]'); await warte(page, 1200);
  pruefe("Stapel: doppelte Entwürfe werden gewarnt", /Bereits mit diesem Stapel berechnet/.test(await text(page, "dialog[open]")), await text(page, "dialog[open]"));
  await bestaetige(page, "Ja, ausstellen");
  pruefe("ohne Haken wird nicht ausgestellt", (await daten(page)).every((r) => r.status === "entwurf") && !!(await page.$("dialog[open] .re-trotzdem")));
  await bestaetige(page, "Nein");
  pruefe("Nein schließt ohne Rückfrage", !(await page.$("dialog[open]")));
  // Wettlauf: nach der Frage ändert jemand den Entwurf
  await page.click(`[data-re-zeile="${e1.id}"] [data-re="ausstellen"]`); await warte(page, 1200);
  await page.evaluate((id) => { window.__FAKE.tabellen.rechnungen.find((r) => r.id === id).geaendert_am = "2099-01-01T00:00:00Z"; }, e1.id);
  await bestaetige(page, "Ja, ausstellen");
  gleich("inzwischen geändert: bleibt Entwurf", (await daten(page)).find((r) => r.id === e1.id).status, "entwurf");

  // Suchfeld behält den Fokus beim Nachladen
  await gehe(page, "#rechnungen?ansicht=liste");
  await page.focus("#reSuche");
  await page.evaluate(() => { RE.am = 0; reHolen("rechnungen"); }); await warte(page, 800);
  gleich("Suchfeld behält den Fokus", await page.evaluate(() => document.activeElement && document.activeElement.id), "reSuche");

  // Ausgestellt mit 7 %: PDF druckt den gespeicherten Betrag, DATEV warnt vor 8400
  await page.evaluate(([h]) => {
    window.__FAKE.tabellen.rechnungen.push({ id: "r7", fahrschule_id: "fs-test-1", schueler_id: "s2", art: "rechnung", status: "ausgestellt", nummer: "RE-7", jahr: +h.slice(0, 4), lfd: 1, datum: h, steuer: { modus: "regel", satz: 7 }, brutto_cent: 4321, netto_cent: 4038, steuer_cent: 283, empfaenger: { name: "Test" }, aussteller: {}, posten: [{ text: "a", menge: 1, einzel_cent: 100, cent: 4321 }] });
    RE.am = 0;
  }, [HEUTE]);
  await gehe(page, "#rechnungen?ansicht=export");
  await page.evaluate(() => reLaden(true).then(zeichne)); await warte(page, 600);
  gleich("PDF: gespeicherter Betrag je Position", await page.evaluate(() => (reHTML(reFinde("r7")).match(/43,21/g) || []).length >= 2), true);
  await page.click('[data-re="datev"]'); await warte(page, 400);
  pruefe("DATEV: 7 % nicht still auf 8400", /7 % Umsatzsteuer würden auf Konto 8400/.test(await text(page, "dialog[open]")), await text(page, "dialog[open]"));
  await bestaetige(page, "Abbrechen");

  // Verkaufte Pakete nicht geladen: kein Entwurf
  const vorher = (await daten(page)).length;
  await page.evaluate(async () => { S.verkauft = null; await reEntwuerfeErzeugen(["s3"], { von: "", bis: KR.todayISO() }); }); await warte(page, 600);
  gleich("ohne verkaufte Pakete kein Entwurf", (await daten(page)).length, vorher);
  pruefe("Meldung bleibt stehen", /nicht geladen/.test(await text(page, "[data-re-hinweise]")));
  await warte(page, 6500);
  pruefe("Meldung auch nach 6 s noch da", !!(await page.$("[data-re-hinweise]")));
  gleich("Zusätze: keine Konsolenfehler", konsole, []);
  await ctx.close();
}

// Handy 360 px
{
  const { page, ctx, konsole } = await oeffne({ breite: 360, hoehe: 740, hash: "#rechnungen?ansicht=lauf" });
  await warte(page, 1200);
  await seitlich(page, "Lauf 360");
  await foto(page, "rechnung-360-lauf");
  await page.check('[data-re-lauf="s1"]'); await warte(page, 300);
  await page.click('[data-re="erzeugen"]'); await warte(page, 1500);
  await seitlich(page, "Entwürfe 360");
  await page.click('[data-re="bearbeiten"]'); await warte(page, 500);
  const breit = await page.$eval("dialog[open] .dialog-inhalt", (e) => e.scrollWidth - e.clientWidth);
  pruefe("Entwurf-Fenster 360: kein seitliches Scrollen", breit <= 1, "+" + breit);
  await foto(page, "rechnung-360-entwurf");
  await bestaetige(page, "Abbrechen");
  await gehe(page, "#einstellungen?thema=rechnungen"); await warte(page, 500);
  await seitlich(page, "Einstellungen 360");
  gleich("Handy: keine Konsolenfehler", konsole, []);
  await ctx.close();
}

await browser.close(); server.close();
console.log(probleme ? `\n${probleme} von ${pruefungen} Prüfungen mit Fehler` : `\nAlle ${pruefungen} Prüfungen in Ordnung.`);
process.exit(probleme ? 1 : 0);
