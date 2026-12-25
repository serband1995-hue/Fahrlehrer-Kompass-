// S1 (v218) „Storniert“ im Büro, im echten Browser mit erfundenen Daten (Attrappe, buero-vorfuehrung.js).
// Prüft: Fenster „Stunde löschen“ (Ja, Nein, unterschrieben, ohne Antwort, Doppeltipp, frische Unterschrift aus der App), Listen „Storniert“ und
// Papierkorb getrennt, Zurückholen (Doppelbelegung, Online-Buchung), endgültig nur Leitung in zwei Schritten, Mehrfach-Absage und Archiv,
// Datenbank ohne die Spalte, Druck, Rechnungsentwurf, Schülerkonto, Handy 360 px.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/storniert-buero-test.mjs [ordner-fuer-fotos]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { bauDaten } = require("../buero-vorfuehrung.js");
const RK = require("../rechnung-kern.js");
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const FOTOS = process.argv[2] || null;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
let probleme = 0, ok = 0;
const pruef = (bed, t) => { if (bed) ok++; else { probleme++; console.log("FEHLER:", t); } };
const gleich = (t, ist, soll) => pruef(JSON.stringify(ist) === JSON.stringify(soll), t + ": " + JSON.stringify(ist) + " statt " + JSON.stringify(soll));
// Ein Abbruch zählt als Fehler, die übrigen Abschnitte laufen weiter
async function abschnitt(name, fn) { try { await fn(); } catch (e) { pruef(false, `Abschnitt „${name}“ abgebrochen: ${String(e.message || e).split("\n").slice(0, 3).join(" ")}`); } }

/* ---------- 1) Rechnung: reine Rechnung ---------- */
await abschnitt("1) Rechnung: reine Rechnung", async () => {
  const z = (art, datum, menge, o) => Object.assign({ art, datum, menge }, o), p = (quelle, menge) => ({ quelle, menge, text: "Fahrstunde" });
  const konto = { leistungen: [z("fahrstunde", "2026-12-01", 2), z("fahrstunde", "2026-12-03", 2, { ausfall: true })] };
  const weg = (...posten) => RK.weggefallen({ posten }, konto).map((w) => [w.datum, w.menge, w.da]);
  gleich("Rechnung: Fahrt noch da", weg(p("fahrstunde|2026-12-01", 2)), []);
  gleich("Rechnung: Fahrt weg", weg(p("fahrstunde|2026-12-02", 2)), [["2026-12-02", 2, 0]]);
  gleich("Rechnung: eine von zwei Fahrten am Tag weg", weg(p("fahrstunde|2026-12-01", 4)), [["2026-12-01", 4, 2]]);
  gleich("Rechnung: aus der Fahrt wurde ein berechneter Ausfall", weg(p("fahrstunde|2026-12-03", 2)), []);
  gleich("Rechnung: Paket, Grundbetrag und freie Zeilen nie", weg(p("paket|2026-01-01|X", 1), p("grundbetrag", 1), { menge: 1, text: "frei" }), []);
});

/* ---------- Browser ---------- */
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "buero.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const basis = `http://127.0.0.1:${server.address().port}/`;
const fake = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
if (FOTOS) await mkdir(FOTOS, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

const HEUTE = new Date().toLocaleDateString("sv-SE"); // die Uhr steht im Browser auf 14:00 dieses Tages und läuft weiter
const tag = (n) => { const d = new Date(HEUTE + "T12:00:00"); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };
const de = (iso) => iso.split("-").reverse().join(".");
const SID = "st-s1", FL = "fl-1", BILD = "data:image/png;base64,iVBORw0KGgo=";
function testDaten() {
  const d = bauDaten(HEUTE), T = d.tabellen;
  const vorlage = T.schueler.find((s) => !s.inaktiv_seit && s.fahrlehrer_id === FL);
  T.schueler.push(Object.assign(JSON.parse(JSON.stringify(vorlage)), { id: SID, name: "Mia Muster", kundennummer: 9001, inaktiv_seit: null, vertrag_am: tag(-60), strasse: "Beispielstraße 5", plz: "12345", ort: "Musterstadt" }));
  const t = (id, n, o) => T.kalender_termine.push(Object.assign({ id, fahrschule_id: "fs-test-1", fahrlehrer_id: FL, schueler_id: SID, datum: tag(n), von: "05:00", bis: "06:30", art: "fahrstunde", status: "geplant", geloescht: false, payload: {}, aktualisiert_am: "2026-01-01T00:00:00.000Z", buero_fc_status: "abgegeben" }, o));
  t("ja", -3, { payload: { fc: 1, note: "Autobahn" } }); t("nein", -2); t("sig", -4, { payload: { signed: true, signatureSnap: BILD } });
  t("lauf", 0, { von: "13:30", bis: "15:00", payload: { onlineBookingId: "pb-lauf" } }); t("plan", 3); t("plan2", 4); t("plansig", 5, { payload: { signed: true, signatureSnap: BILD } });
  t("ausfall", -5, { status: "nicht erschienen", payload: { status: "nicht erschienen" } });
  const st = (id, n, o) => t(id, n, Object.assign({ geloescht: true, geloescht_am: tag(-1) + "T10:00:00Z", storniert_am: tag(-1) + "T10:00:00Z", payload: { storno: { grund: "Doppelt eingetragen", stattgefunden: true } } }, o));
  st("st-doppelt", -30); t("st-neu", -30, { von: "06:00", bis: "07:00", schueler_id: vorlage.id });
  st("st-auto", -31, { payload: { storno: { grund: "ohne Grund", automatisch: true } } });
  st("st-weg", -32, { payload: { onlineBookingId: "pb-weg", storno: { grund: "<b>x</b>", stattgefunden: true } } }); st("st-da", -33, { payload: { onlineBookingId: "pb-da", storno: { grund: "Falsch eingetragen", stattgefunden: true } } });
  st("st-akte", -34, { schueler_id: "gibt-es-nicht-mehr" });
  t("korb", -2, { von: "09:00", bis: "09:45", geloescht: true, geloescht_am: tag(-1) + "T10:00:00Z", payload: { storno: { grund: "Ausgefallen", stattgefunden: false } } });
  const bu = (id, status, termin) => ({ id, fahrschule_id: "fs-test-1", fahrlehrer_id: FL, datum: tag(-33), von: "05:00", bis: "06:30", status, merged_lesson_id: termin, schueler_email: "mia@example.org" });
  T.public_bookings = (T.public_bookings || []).concat([bu("pb-lauf", "bestaetigt", "lauf"), bu("pb-weg", "storniert", "st-weg"), bu("pb-da", "bestaetigt", "st-da")]);
  return d;
}
async function oeffne({ breite = 1366, hoehe = 860, nutzer = "bu-1", hash = `#akte?id=${SID}&reiter=nachweis`, ohneSpalte = false, extra = null }) {
  const d = testDaten();
  if (ohneSpalte) d.tabellen.kalender_termine = d.tabellen.kalender_termine.filter((t) => !t.storniert_am);
  if (extra) extra(d.tabellen);
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, locale: "de-DE", hasTouch: breite < 500 });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  await page.clock.install({ time: new Date(HEUTE + "T14:00:00") });
  const konsole = [];
  page.on("console", (m) => { if (m.type() === "error" && !/\/logos\/[^/]+\.png/.test((m.location() || {}).url || "")) konsole.push(m.text()); });
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript(([t, k, u, ohne]) => {
    window.__RECHNUNGEN_TEST = true; window.print = () => {};
    window.__FAKE = { tabellen: t, konten: k, session: { user: { id: u, email: u + "@example.org" } } };
    if (ohne) window.__FAKE.spaltenFehlen = { kalender_termine: ["storniert_am"] };
  }, [d.tabellen, d.konten, nutzer, ohneSpalte]);
  await page.goto(basis + "buero.html#schueler");
  await page.waitForTimeout(400);
  const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1500 }).catch(() => null);
  if (frage) { await page.click('#werListe button:has-text("Paula Muster")'); await page.keyboard.type("7352", { delay: 20 }); }
  await page.waitForTimeout(700);
  if (!hash.startsWith("#schueler")) { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(600); }
  return { page, ctx, konsole };
}
const top = (page) => page.locator("dialog[open]").last();
const zeile = (page, id) => page.evaluate((i) => window.__FAKE.tabellen.kalender_termine.find((t) => t.id === i) || null, id);
const logLeer = (page) => page.evaluate(() => { window.__FAKE.log.length = 0; });
const schreiben = (page) => page.evaluate(() => window.__FAKE.log.filter((l) => l.tabelle === "kalender_termine" && l.art !== "select").map((l) => ({ art: l.art, n: l.anzahl, werte: l.werte })));
const mails = (page) => page.evaluate(() => [window.__FAKE.log.filter((l) => l.function).length, JSON.parse(localStorage.getItem("buero-offene-absagen") || "[]").length]);
const meldung = (page) => page.evaluate(() => (document.getElementById("toast").textContent + " " + [...document.querySelectorAll("dialog[open] .dialog-meldung")].map((e) => e.textContent).join(" ")).trim());
const foto = async (page, name) => { if (FOTOS) { await page.waitForTimeout(300); await page.screenshot({ path: join(FOTOS, name + ".png") }); } };
const zu = async (page) => { await top(page).locator("header [data-schliessen]").click(); await page.waitForTimeout(400); };
const loeschen = async (page, id) => { await page.waitForTimeout(550); await page.locator(`#akteNachweis [data-nwloeschen="${id}"]`).click(); await page.waitForTimeout(300); };
const kasten = async (page, k) => { const d = page.locator(`#akteNachweis [data-nwkasten="${k}"]`); return (await d.count()) ? { titel: (await d.locator("summary").innerText()).trim(), text: await d.evaluate((e) => e.textContent) } : null; };

/* ---------- 2) Fenster: Ja, Nein, unterschrieben, ohne Antwort ---------- */
await abschnitt("2) Fenster: Ja, Nein, unterschrieben, ohne Antwort", async () => {
  const { page, ctx, konsole } = await oeffne({});
  await page.waitForSelector("#akteNachweis .nw-zeile");
  // Ohne Antwort, ohne Grund, Fenster zu: nichts geschrieben
  await logLeer(page); await loeschen(page, "ja");
  gleich("Fenster heißt „Stunde löschen“", await top(page).locator("h2").innerText(), "Stunde löschen");
  const kopf = (await top(page).locator(".nw-loeschen").innerText()).replace(/\s+/g, " ");
  pruef(kopf.includes("Mia Muster") && kopf.includes(de(tag(-3)) + ", 05:00–06:30 Uhr") && /Hat die Stunde stattgefunden\?/.test(kopf), "Name, Datum, Zeit oder Frage fehlt: " + kopf);
  gleich("keine Vorauswahl, noch keine Gründe", [await top(page).locator("input:checked").count(), await top(page).locator("[data-nwgruende]").isVisible()], [0, false]);
  await top(page).locator("button[value=ok]").click(); await page.waitForTimeout(200);
  pruef(/Bitte Ja oder Nein auswählen/.test(await meldung(page)) && await page.locator("dialog[open]").count() === 1, "ohne Antwort: keine Meldung: " + await meldung(page));
  await top(page).locator("label:has(input[value=ja])").click();
  const gesperrt = await top(page).locator("[data-nwgruende] input").evaluateAll((l) => l.map((x) => x.disabled));
  pruef(gesperrt.length === 3 && gesperrt.every(Boolean), "Doppeltipp: Gründe sind nach der Antwort nicht gesperrt " + JSON.stringify(gesperrt));
  await page.waitForTimeout(750);
  pruef((await top(page).locator("[data-nwgruende] input:disabled").count()) === 0, "Gründe bleiben gesperrt");
  gleich("Gründe bei Ja", await top(page).locator("[data-nwgruende] label").evaluateAll((l) => l.map((x) => x.textContent.trim())), ["Doppelt eingetragen", "Falsch eingetragen", "Anderer Grund"]);
  pruef(/zählt nicht mehr mit. Gespeichert bleibt sie als „storniert“/.test(await top(page).innerText()) && /ändere lieber den Termin/.test(await top(page).innerText()), "Text bei Ja fehlt");
  await foto(page, "loeschen-ja-1366");
  await top(page).locator("button[value=ok]").click(); await page.waitForTimeout(200);
  pruef(/Bitte einen Grund auswählen/.test(await meldung(page)), "ohne Grund: keine Meldung");
  await top(page).locator("label:has-text('Anderer Grund')").click();
  pruef(await top(page).locator("input[name=grundtext]").isVisible() && /keine Namen/.test(await top(page).innerText()) && await top(page).locator("input[name=grundtext]").getAttribute("maxlength") === "120", "freier Grund: Feld, Hinweis oder Grenze fehlt");
  await top(page).locator("input[name=grundtext]").fill("   "); await top(page).locator("button[value=ok]").click(); await page.waitForTimeout(200);
  pruef(/Bitte den Grund eintragen/.test(await meldung(page)), "leerer freier Grund wird angenommen");
  await zu(page);
  gleich("ohne Antwort oder Grund wird nichts geschrieben", [await schreiben(page), (await zeile(page, "ja")).geloescht], [[], false]);
  // Ja. Im PIN-Fenster stand zuletzt jemand anderes („Wechseln“, dann zurück): Der Vermerk nennt trotzdem die angemeldete Person
  await page.evaluate(() => { PIN.person = { id: "x", name: "Mia Falsch" }; });
  await loeschen(page, "ja"); await top(page).locator("label:has(input[value=ja])").click(); await page.waitForTimeout(700);
  await top(page).locator("label:has-text('Doppelt eingetragen')").click(); await top(page).locator("button[value=ok]").click(); await page.waitForTimeout(600);
  const s1 = await schreiben(page);
  gleich("Ja: ein Schreiben, genau diese Felder", [s1.length, s1[0] && s1[0].n, s1[0] && Object.keys(s1[0].werte).sort()], [1, 1, ["aktualisiert_am", "geloescht", "payload"]]);
  const p1 = s1[0].werte.payload;
  gleich("Ja: Inhalt", [s1[0].werte.geloescht, p1.fc, p1.note, p1.korrekturGrund, p1.storno.grund, p1.storno.stattgefunden, p1.storno.von, !isNaN(Date.parse(p1.storno.am)), Object.keys(p1.storno).sort()], [true, 1, "Autobahn", "Doppelt eingetragen", "Doppelt eingetragen", true, "Paula Muster", true, ["am", "grund", "stattgefunden", "von"]]);
  pruef(!!(await zeile(page, "ja")).storniert_am, "Ja: nicht storniert");
  gleich("Ja: steht unter Storniert, nicht im Papierkorb", [(await kasten(page, "storniert")).titel, (await kasten(page, "storniert")).text.includes(de(tag(-3))), (await kasten(page, "papierkorb")).titel, await page.locator('#akteNachweis [data-nwloeschen="ja"]').count()], ["Storniert (5)", true, "Papierkorb (1)", 0]);
  pruef(/storniert/.test(await page.locator(".toast-undo .toast-text").innerText()) && (await kasten(page, "verlauf")).text.includes("Grund: „Doppelt eingetragen“"), "Ja: Hinweis oder Grund im Verlauf fehlt");
  // Rückgängig: nur geloescht zurück, payload wird nicht mitgeschickt
  await logLeer(page); await page.click(".toast-undo [data-undo]"); await page.waitForTimeout(600);
  const s2 = await schreiben(page);
  gleich("Rückgängig schreibt nur geloescht=false", [s2.length, Object.keys(s2[0].werte).sort(), s2[0].werte.geloescht], [1, ["aktualisiert_am", "geloescht"], false]);
  gleich("Rückgängig: Stunde wieder da, Vermerk weg", [await page.locator('#akteNachweis [data-nwloeschen="ja"]').count(), (await zeile(page, "ja")).storniert_am, "storno" in (await zeile(page, "ja")).payload], [1, null, false]);
  // Nein mit freiem Grund (samt HTML)
  await logLeer(page); await loeschen(page, "nein"); await top(page).locator("label:has(input[value=nein])").click(); await page.waitForTimeout(700);
  gleich("Gründe bei Nein", await top(page).locator("[data-nwgruende] label").evaluateAll((l) => l.map((x) => x.textContent.trim())), ["Schüler hat abgesagt", "Ausgefallen", "Falsch eingetragen", "Anderer Grund"]);
  pruef(/7 Tage/.test(await top(page).innerText()) && !/storniert/.test(await top(page).innerText()), "Text bei Nein falsch");
  await top(page).locator("label:has-text('Anderer Grund')").click(); await top(page).locator("input[name=grundtext]").fill("<img src=x> Auto kaputt");
  await top(page).locator("button[value=ok]").click(); await page.waitForTimeout(600);
  const s3 = await schreiben(page);
  gleich("Nein: Inhalt", [s3.length, s3[0].werte.payload.storno.grund, s3[0].werte.payload.storno.stattgefunden, (await zeile(page, "nein")).storniert_am], [1, "<img src=x> Auto kaputt", false, null]);
  gleich("Nein: im Papierkorb, Grund als Text", [(await kasten(page, "papierkorb")).titel, (await kasten(page, "papierkorb")).text.includes("<img src=x> Auto kaputt"), (await kasten(page, "storniert")).titel, await page.locator("#akteNachweis img[src=x]").count()], ["Papierkorb (2)", true, "Storniert (4)", 0]);
  // unterschrieben: keine Frage, Hinweis, Grund Pflicht, Unterschrift bleibt
  await logLeer(page); await loeschen(page, "sig");
  gleich("unterschrieben: keine Frage, Gründe gleich da", [await top(page).locator("input[name=stattgefunden]").count(), await top(page).locator("[data-nwgruende] label").count(), /Der Schüler hat unterschrieben. Die Stunde bleibt deshalb als „storniert“ gespeichert/.test(await top(page).innerText())], [0, 3, true]);
  await top(page).locator("button[value=ok]").click(); await page.waitForTimeout(200);
  gleich("unterschrieben: ohne Grund nichts", await schreiben(page), []);
  await top(page).locator("label:has-text('Falsch eingetragen')").click(); await top(page).locator("button[value=ok]").click(); await page.waitForTimeout(600);
  const sig = await zeile(page, "sig");
  gleich("unterschrieben: storniert, Unterschrift erhalten", [sig.geloescht, !!sig.storniert_am, sig.payload.signed, sig.payload.signatureSnap, sig.payload.storno.stattgefunden], [true, true, true, BILD, true]);
  // laufende Stunde, online gebucht: Frage, keine Absage-Mail
  await logLeer(page); await page.evaluate(() => { terminDialog("lauf"); }); await page.waitForTimeout(400);
  pruef(await page.locator("[data-mamit]").count() === 0, "laufende Stunde: „Weitere Termine mit absagen“ steht da");
  await page.check("dialog input[name=absagen]"); await top(page).locator("button[value=ok]").click(); await page.waitForTimeout(700);
  pruef(await top(page).locator("input[name=stattgefunden]").count() === 2, "laufende Stunde im Termin-Fenster: keine Frage");
  gleich("laufende Stunde: vor der Antwort nichts geschrieben", await schreiben(page), []);
  await top(page).locator("label:has(input[value=ja])").click(); await page.waitForTimeout(700); await top(page).locator("label:has-text('Falsch eingetragen')").click(); await top(page).locator("button[value=ok]").click();
  await page.waitForTimeout(8000);
  gleich("laufende Stunde: storniert, keine Absage-Mail, kein Merker", [!!(await zeile(page, "lauf")).storniert_am, await mails(page)], [true, [0, 0]]);
  // Ausfall: ohne Frage, wie vorher
  await logLeer(page); await page.evaluate(() => { nwLoeschen(S.termine.find((t) => t.id === "ausfall"), () => {}); }); await page.waitForTimeout(500);
  gleich("Ausfall: sofort, nur geloescht", [await page.locator("dialog[open]").count(), (await schreiben(page)).map((s) => Object.keys(s.werte).sort())], [0, [["aktualisiert_am", "geloescht"]]]);
  gleich("Konsole Fenster", konsole, []);
  await ctx.close();
});

/* ---------- 3) Frische Unterschrift und fremde Änderung gehen nicht verloren ---------- */
await abschnitt("3) Frische Unterschrift und fremde Änderung gehen nicht verloren", async () => {
  const { page, ctx, konsole } = await oeffne({});
  await page.waitForSelector("#akteNachweis .nw-zeile");
  const waehle = async (id) => { await loeschen(page, id); await top(page).locator("label:has(input[value=nein])").click(); await page.waitForTimeout(700); await top(page).locator("label:has-text('Ausgefallen')").click(); };
  // Während das Fenster offen ist, unterschreibt der Schüler in der App
  await waehle("ja");
  await page.evaluate((b) => { const t = window.__FAKE.tabellen.kalender_termine.find((x) => x.id === "ja"); Object.assign(t.payload, { signed: true, signatureSnap: b }); t.aktualisiert_am = "2026-02-02T00:00:00.000Z"; window.__FAKE.log.length = 0; }, BILD);
  await top(page).locator("button[value=ok]").click(); await page.waitForTimeout(700);
  gleich("frische Unterschrift: nichts gelöscht, Hinweis", [(await zeile(page, "ja")).geloescht, (await zeile(page, "ja")).payload.signatureSnap, await schreiben(page), /inzwischen geändert/.test(await meldung(page))], [false, BILD, [], true]);
  await page.waitForTimeout(500); await loeschen(page, "ja");
  pruef(await top(page).locator("input[name=stattgefunden]").count() === 0 && /hat unterschrieben/.test(await top(page).innerText()), "nach der Unterschrift kommt noch die alte Frage");
  await zu(page);
  // Genau zwischen Lesen und Schreiben ändert die App die Stunde: die Bedingung auf aktualisiert_am greift
  await waehle("nein");
  await page.evaluate((b) => { const alt = window.nwFrisch; window.nwFrisch = async (id) => { const r = await alt(id); const t = window.__FAKE.tabellen.kalender_termine.find((x) => x.id === id); t.payload = { signed: true, signatureSnap: b }; t.aktualisiert_am = "2026-03-03T00:00:00.000Z"; window.nwFrisch = alt; return r; }; }, BILD);
  await top(page).locator("button[value=ok]").click(); await page.waitForTimeout(600);
  gleich("Änderung zwischen Lesen und Schreiben: nichts überschrieben, Fenster bleibt", [(await zeile(page, "nein")).geloescht, (await zeile(page, "nein")).payload.signatureSnap, await page.locator("dialog[open] .nw-loeschen").count(), /Nicht gelöscht/.test(await meldung(page))], [false, BILD, 1, true]);
  await zu(page);
  gleich("Konsole Frische", konsole, []);
  await ctx.close();
});

/* ---------- 4) Listen, Zurückholen (Büro) ---------- */
await abschnitt("4) Listen, Zurückholen (Büro)", async () => {
  const { page, ctx, konsole } = await oeffne({});
  await page.waitForSelector("#akteNachweis .nw-zeile");
  const st = await kasten(page, "storniert"), pk = await kasten(page, "papierkorb");
  gleich("Akte: Storniert (4) steht vor Papierkorb (1)", [await page.locator("#akteNachweis details").evaluateAll((l) => l.map((e) => e.dataset.nwkasten)), st.titel, pk.titel], [["storniert", "papierkorb", "verlauf"], "Storniert (4)", "Papierkorb (1)"]);
  pruef(/zählen nirgends mit/.test(st.text) && /fünf Jahre/.test(st.text) && /Grund: „Doppelt eingetragen“/.test(st.text) && /ohne Angabe\. Deshalb behalten/.test(st.text) && /Gelöscht am \d\d\.\d\d\.\d{4}/.test(st.text) && st.text.includes("<b>x</b>"), "Akte: Text der Liste falsch: " + st.text.slice(0, 400));
  pruef(!/endgültig gelöscht/.test(st.text) && /Ausgefallen/.test(pk.text), "Akte: Storniertes nennt eine 7-Tage-Frist oder Papierkorb falsch");
  // Sonderfahrt eben storniert: Der Nachweis fordert nicht auf, sie nachzutragen, solange die App das Kästchen noch nicht freigemacht hat
  gleich("Kästchen einer stornierten Fahrt gilt nicht als „ohne Termin abgehakt“", await page.evaluate(() => { const d = NW.stand["st-s1"], x = { ausbildung: { plan: { sonder: { ueberland: [{ iso: "2026-01-05", tid: "st-doppelt" }, { iso: "2026-01-05", tid: "fremd" }, { iso: "2026-01-06" }] } } } }; return nwStand(x, d).planIst.ueberland; }), 2);
  gleich("Büro sieht „Endgültig löschen“ nicht", [await page.locator("#akteNachweis [data-stweg]").count(), await page.locator("#akteNachweis [data-stzurueck]").count()], [0, 4]);
  await page.locator('#akteNachweis [data-nwkasten="storniert"] summary').click(); await foto(page, "akte-storniert-1366");
  const zurueck = async (id) => { await logLeer(page); await page.locator(`#akteNachweis [data-stzurueck="${id}"]`).click(); await page.waitForTimeout(600); return [(await zeile(page, id)).geloescht, (await schreiben(page)).length, await meldung(page)]; };
  let r = await zurueck("st-doppelt"); pruef(r[0] === true && r[1] === 0 && /schon ein anderer Termin/.test(r[2]), "Zurückholen trotz Doppelbelegung in der Vergangenheit: " + JSON.stringify(r));
  r = await zurueck("st-weg"); pruef(r[0] === true && r[1] === 0 && /Online-Buchung gilt nicht mehr/.test(r[2]), "Zurückholen trotz abgesagter Online-Buchung: " + JSON.stringify(r));
  r = await zurueck("st-da"); pruef(r[0] === false && r[1] === 1 && /wiederhergestellt/.test(r[2]), "Online gebucht und bestätigt kommt nicht zurück: " + JSON.stringify(r));
  r = await zurueck("st-auto"); pruef(r[0] === false && r[1] === 1, "Storniertes kommt nicht zurück: " + JSON.stringify(r));
  gleich("nach dem Zurückholen: Kasten offen, zwei übrig", [(await kasten(page, "storniert")).titel, await page.locator('#akteNachweis [data-nwkasten="storniert"]').evaluate((e) => e.open), await page.locator('#akteNachweis [data-nwloeschen="st-auto"]').count()], ["Storniert (2)", true, 1]);
  // gemerkter Stand (sofort sichtbar, bevor neu geladen wird): Storniertes nicht im Papierkorb
  gleich("gemerkter Stand trennt Storniert und Papierkorb", await page.evaluate(() => { const t = S.termine.find((x) => x.id === "ja"), c = NW.stand["st-s1"], da = (l) => l.some((x) => x.id === "ja");
    nwMerken(Object.assign({}, t, { geloescht: true, storniert_am: "x" })); const r = [da(c.storniert), da(c.papierkorb), da(c.aktiv)]; nwMerken(t); return r.concat(da(c.storniert), da(c.aktiv)); }), [true, false, false, false, true]);
  // Druck: nichts Storniertes
  const [popup] = await Promise.all([page.waitForEvent("popup"), page.click("#akteNwDruck")]); await popup.waitForLoadState();
  const druck = await popup.evaluate(() => document.body.textContent);
  gleich("Druck ohne Storniertes", [druck.includes(de(tag(-30))), /storniert/i.test(druck), druck.includes(de(tag(-3)))], [false, false, true]);
  await popup.close();
  // Kalender: lädt erst beim Aufklappen
  await logLeer(page); await page.evaluate(() => { location.hash = "#kalender"; }); await page.waitForTimeout(900);
  const abfragen = () => page.evaluate(() => window.__FAKE.log.filter((l) => l.tabelle === "kalender_termine" && l.art === "select").length);
  gleich("Kalender: Storniert unter dem Papierkorb, zu", [await page.locator("#buPapierkorb + #buStorniert").count(), (await page.locator("#stKarte summary").innerText()).trim()], [1, "Storniert, zum Ansehen öffnen"]);
  const vor = await abfragen(); await page.locator("#stKarte summary").click(); await page.waitForTimeout(600);
  gleich("Kalender: lädt erst beim Aufklappen, genau einmal", [await abfragen() - vor, (await page.locator("#stKarte summary").innerText()).trim()], [1, "Storniert (3)"]);
  const kt = await page.locator("#stKarte").innerText();
  pruef(/Schüler gelöscht/.test(kt) && /Mia Muster/.test(kt) && await page.locator("#stKarte [data-stweg]").count() === 0, "Kalender: Zeilen falsch: " + kt.slice(0, 300));
  await page.locator("#pkKarte summary").click(); await page.waitForTimeout(300);
  gleich("Kalender-Papierkorb ohne Storniertes", [await page.locator('#pkKarte [data-pkweg="korb"]').count(), await page.locator('#pkKarte [data-pkweg^="st-"]').count()], [1, 0]);
  await foto(page, "kalender-storniert-1366");
  await page.locator('#stKarte [data-stzurueck="st-akte"]').click(); await page.waitForTimeout(700);
  gleich("Kalender: Stunde ohne Akte kommt zurück", [(await zeile(page, "st-akte")).geloescht, (await page.locator("#stKarte summary").innerText()).trim()], [false, "Storniert (2)"]);
  gleich("Konsole Listen", konsole, []);
  await ctx.close();
});
// Viel Storniertes verdrängt den Papierkorb nicht; höchstens 300 Zeilen mit Hinweis
await abschnitt("Viel Storniertes verdrängt den Papierkorb nicht; höchsten", async () => {
  const { page, ctx } = await oeffne({ hash: "#kalender", extra: (T) => { for (let i = 0; i < 320; i++) T.kalender_termine.push({ id: "v" + i, fahrschule_id: "fs-test-1", fahrlehrer_id: FL, schueler_id: SID, datum: tag(-40), von: "05:00", bis: "05:45", art: "fahrstunde", geloescht: true, storniert_am: tag(-1) + "T10:00:00Z", geloescht_am: tag(-1) + "T10:00:00Z", payload: {}, aktualisiert_am: new Date(Date.parse(HEUTE + "T09:00:00Z") + i).toISOString() }); } });
  await page.locator("#pkKarte summary").click(); await page.locator("#stKarte summary").click(); await page.waitForTimeout(700);
  gleich("320 Stornierte: Papierkorb zeigt weiter seinen Eintrag, Liste 300+ mit Hinweis", [await page.locator('#pkKarte [data-pkweg="korb"]').count(), (await page.locator("#stKarte summary").innerText()).trim(), /300 neuesten/.test(await page.locator("#stKarte").innerText())], [1, "Storniert (300+)", true]);
  await ctx.close();
});

/* ---------- 5) Endgültig löschen: nur Leitung und Super-Admin, zwei Schritte ---------- */
for (const nutzer of ["ad-1", "sa-1"]) await abschnitt("Endgültig " + nutzer, async () => {
  const { page, ctx, konsole } = await oeffne({ nutzer });
  await page.waitForSelector("#akteNachweis .nw-zeile");
  const rpc = () => page.evaluate(() => window.__FAKE.log.filter((l) => l.rpc === "stornierte_endgueltig_loeschen").map((l) => l.args));
  await page.locator('#akteNachweis [data-nwkasten="storniert"] summary').click();
  pruef(await page.locator("#akteNachweis [data-stweg]").count() === 4, nutzer + ": „Endgültig löschen“ fehlt");
  await page.click('#akteNachweis [data-stweg="st-doppelt"]'); await page.waitForTimeout(300);
  gleich(nutzer + ": Schritt 1", [/muss eigentlich fünf Jahre gespeichert bleiben/.test(await top(page).innerText()), await top(page).locator("fieldset label").evaluateAll((l) => l.map((x) => x.textContent.trim())), await top(page).locator("input:checked").count()], [true, ["Doppelt eingetragen", "Falsch eingetragen", "Hat nicht stattgefunden", "Nur zum Testen angelegt"], 0]);
  await foto(page, "endgueltig-1-" + nutzer);
  await top(page).locator("button[value=ok]").click(); await page.waitForTimeout(250);
  pruef(await page.locator("dialog[open]").count() === 1 && /Bitte einen Grund auswählen/.test(await meldung(page)), nutzer + ": ohne Grund geht es weiter");
  await top(page).locator("label:has-text('Hat nicht stattgefunden')").click(); await top(page).locator("button[value=ok]").click(); await page.waitForTimeout(300);
  gleich(nutzer + ": Schritt 2", [await top(page).locator("h2").innerText(), /lässt sich nicht zurücknehmen/.test(await top(page).innerText()), await top(page).locator("footer .haupt").innerText(), await rpc()], ["Wirklich für immer löschen?", true, "Nein, behalten", []]);
  await foto(page, "endgueltig-2-" + nutzer);
  await top(page).locator("footer .haupt").click(); await page.waitForTimeout(400);
  gleich(nutzer + ": „Nein, behalten“ löscht nichts", [await rpc(), !!(await zeile(page, "st-doppelt"))], [[], true]);
  // leere Antwort = ehrliche Meldung
  const durch = async (id) => { await page.click(`#akteNachweis [data-stweg="${id}"]`); await page.waitForTimeout(250); await top(page).locator("label:has-text('Hat nicht stattgefunden')").click(); await top(page).locator("button[value=ok]").click(); await page.waitForTimeout(250); await top(page).locator("button:has-text('Ja, für immer löschen')").click(); await page.waitForTimeout(600); };
  await page.evaluate(() => { const f = window.__FAKE.rpcs.stornierte_endgueltig_loeschen; window.__FAKE.rpcs.stornierte_endgueltig_loeschen = () => { window.__FAKE.rpcs.stornierte_endgueltig_loeschen = f; return []; }; });
  await durch("st-doppelt");
  pruef(/^Nicht gelöscht/.test(await meldung(page)) && !!(await zeile(page, "st-doppelt")), nutzer + ": leere Antwort wird als Erfolg gemeldet: " + await meldung(page));
  await logLeer(page); await durch("st-doppelt");
  gleich(nutzer + ": gelöscht mit Kennung und festem Grund", [await rpc(), await zeile(page, "st-doppelt"), (await kasten(page, "storniert")).titel, await meldung(page)], [[{ p_ids: ["st-doppelt"], p_grund: "Hat nicht stattgefunden" }], null, "Storniert (3)", "Endgültig gelöscht"]);
  gleich("Konsole " + nutzer, konsole, []);
  await ctx.close();
});

/* ---------- 6) Mehrere auf einmal und Archiv ---------- */
await abschnitt("6) Mehrere auf einmal und Archiv", async () => {
  const { page, ctx, konsole } = await oeffne({ hash: "#kalender" });
  await page.evaluate(() => { maOeffnen("plan"); }); await page.waitForTimeout(400);
  const hin = (id) => page.evaluate((i) => { const e = document.querySelector(`[data-maid="${i}"]`); return e ? [e.disabled, (e.closest("label").querySelector(".ma-hinweis") || {}).textContent || ""] : null; }, id);
  for (let i = 0; i < 2 && !(await hin("plansig")); i++) { await page.click("[data-mamehr]"); await page.waitForTimeout(150); }
  gleich("Mehrfach: unterschrieben gesperrt mit richtigem Text", await hin("plansig"), [true, "Unterschrieben, bitte einzeln löschen"]);
  await zu(page);
  await page.evaluate(() => { maOeffnen(null); }); await page.waitForTimeout(400);
  gleich("Mehrfach: laufende Stunde gesperrt mit richtigem Text", await hin("lauf"), [true, "Hat schon begonnen, bitte einzeln löschen"]);
  await zu(page);
  // beginnt zwischen Auswahl und Absage: nicht mitnehmen, ehrlich melden
  await logLeer(page);
  const erg = await page.evaluate(async () => { const e = {}; await sageTermineAb(S.termine.filter((t) => ["plan", "lauf"].includes(t.id)), (ab, nicht, g) => `${ab} ab, ${nicht} nicht (${g})`, e); return [e.ab, e.nicht, document.querySelector(".toast-undo .toast-text").textContent]; });
  gleich("sageTermineAb lässt die begonnene Stunde stehen", [erg, (await zeile(page, "lauf")).geloescht, (await zeile(page, "plan")).geloescht], [[["plan"], ["lauf"], "1 ab, 1 nicht (Hat schon begonnen, bitte einzeln löschen)"], false, true]);
  const nur = await page.evaluate(async () => [await sageTermineAb(S.termine.filter((t) => t.id === "lauf"), "x"), document.getElementById("toast").textContent]);
  gleich("nur eine begonnene Stunde: nichts abgesagt", [nur, (await zeile(page, "lauf")).geloescht], [[false, "Nicht abgesagt: Hat schon begonnen, bitte einzeln löschen"], false]);
  // Hinweis „Archivierte haben noch künftige Termine“: auch wer nur eine künftige unterschriebene Stunde hat, zählt; eine laufende nicht
  gleich("Archiv-Hinweis zählt künftige unterschriebene Stunden", await page.evaluate(() => { const alt = S.termine, s = S.schueler.find((x) => x.id === "st-s1"), n = (id) => { S.termine = alt.filter((t) => t.id === id); return archivAltTermine(s); }; const r = [n("plansig"), n("lauf"), n("plan2")]; S.termine = alt; return r; }), [1, 0, 1]);
  await page.evaluate(() => { window.__p = insArchiv("st-s1"); }); await page.waitForTimeout(400);
  await top(page).locator("button:has-text('Ja, ins Archiv')").click(); await page.waitForTimeout(500);
  const at = await top(page).innerText();
  pruef(/1 künftigen Termin auch absagen/.test(at) && /2 Stunden haben schon begonnen oder sind unterschrieben. Sie bleiben stehen/.test(at), "Archiv: Frage zählt laufende oder unterschriebene Stunden mit: " + at.slice(0, 500));
  await top(page).locator("button[value=ok]").click(); await page.waitForTimeout(700);
  gleich("Archiv: nur der geplante Termin ist weg", [(await zeile(page, "plan2")).geloescht, (await zeile(page, "lauf")).geloescht, (await zeile(page, "plansig")).geloescht], [true, false, false]);
  gleich("Konsole Mehrere", konsole, []);
  await ctx.close();
});

/* ---------- 7) Datenbank ohne die Spalte: wie vorher ---------- */
await abschnitt("7) Datenbank ohne die Spalte: wie vorher", async () => {
  const { page, ctx, konsole } = await oeffne({ ohneSpalte: true });
  await page.waitForSelector("#akteNachweis .nw-zeile");
  gleich("ohne Spalte: kein Kasten Storniert, Papierkorb da", [await kasten(page, "storniert"), (await kasten(page, "papierkorb")).titel], [null, "Papierkorb (1)"]);
  await logLeer(page); await loeschen(page, "ja");
  gleich("ohne Spalte: löscht sofort und schreibt nur geloescht", [await page.locator("dialog[open]").count(), (await schreiben(page)).map((s) => Object.keys(s.werte).sort()), (await kasten(page, "papierkorb")).titel], [0, [["aktualisiert_am", "geloescht"]], "Papierkorb (2)"]);
  await loeschen(page, "sig");
  gleich("ohne Spalte: unterschrieben fragt wie vorher", await top(page).locator("h2").innerText(), "Unterschriebene Stunde löschen?");
  await top(page).locator("footer button:has-text('Abbrechen')").click(); await page.waitForTimeout(300);
  await page.evaluate(() => { location.hash = "#kalender"; }); await page.waitForTimeout(700); await page.locator("#pkKarte summary").click(); await page.waitForTimeout(500);
  gleich("ohne Spalte: Kalender-Papierkorb lädt, kein Storniert", [await page.locator('#pkKarte [data-pkweg="korb"]').count(), await page.locator("#buStorniert").count(), /auch gefahrene und unterschriebene/.test(await page.locator("#pkKarte").innerText())], [1, 0, true]);
  gleich("Konsole ohne Spalte", konsole, []);
  await ctx.close();
});
// Alte kompass-rechnen.js aus dem Zwischenspeicher: kein Absturz
await abschnitt("Alte kompass-rechnen.js aus dem Zwischenspeicher: kein Ab", async () => {
  const { page, ctx, konsole } = await oeffne({});
  await page.waitForSelector("#akteNachweis .nw-zeile");
  await page.evaluate(() => { delete KR.loeschFrage; delete KR.LOESCH_GRUENDE; delete KR.STORNO_WEG_GRUENDE; });
  await loeschen(page, "ja");
  gleich("alte Rechen-Datei: löscht wie vorher", [await page.locator("dialog[open]").count(), (await page.evaluate(() => S.termine.some((t) => t.id === "ja")))], [0, false]);
  gleich("Konsole alte Datei", konsole, []);
  await ctx.close();
});

/* ---------- 8) Rechnungsentwurf mit gelöschter Fahrt, Schülerkonto ---------- */
await abschnitt("8) Rechnungsentwurf mit gelöschter Fahrt, Schülerkonto", async () => {
  const posten = (n, menge) => ({ quelle: "fahrstunde|" + tag(n), datum: tag(n), art: "fahrstunde", text: "Fahrstunde (45 Min.)", menge, einzel_cent: 6000, cent: 6000 * menge });
  const { page, ctx, konsole } = await oeffne({ nutzer: "ad-1", hash: "#zahlungen", extra: (T) => {
    T.rechnung_einstellungen = [{ fahrschule_id: "fs-test-1", daten: { ust_modus: "regel", ust_satz: "19", praefix: "RE" } }];
    T.fahrschule_einstellungen = (T.fahrschule_einstellungen || []).concat([{ fahrschule_id: "fs-test-1", schluessel: "beleg.fahrschule", wert: { name: "Muster", anschrift: "Schulweg 1\n12345 Musterstadt", steuernummer: "12/345/6789" } }]);
    T.rechnungen = [["re-gut", posten(-3, 2)], ["re-weg", posten(-30, 2)]].map(([id, p]) => ({ id, fahrschule_id: "fs-test-1", schueler_id: SID, status: "entwurf", art: "rechnung", nummer: null, geloescht_am: null, geaendert_am: "x", leistung_von: p.datum, leistung_bis: p.datum, empfaenger: { name: "Mia Muster", anschrift: "Beispielstraße 5\n12345 Musterstadt" }, posten: [p] }));
  } });
  const frage = async (id) => { await page.evaluate((i) => { reAusstellen([i]); }, id); await page.waitForSelector("dialog[open]"); await page.waitForTimeout(300); return [await top(page).innerText(), await top(page).locator("input[name=trotzdem]").count()]; };
  let r = await frage("re-gut"); pruef(r[1] === 0 && !/passt nicht mehr/.test(r[0]), "Rechnung: Warnung, obwohl die Fahrt da ist: " + r[0]); await zu(page);
  r = await frage("re-weg");
  pruef(r[1] === 1 && r[0].includes("vom " + de(tag(-30))) && /Fahrt passt nicht mehr zum Konto/.test(r[0]) && /gelöscht, storniert, verschoben oder ohne Fahrcheck\)\. Bitte den Entwurf prüfen/.test(r[0]), "Rechnung: keine Warnung bei stornierter Fahrt: " + r[0]);
  await foto(page, "rechnung-weg-1366"); await zu(page);
  // am Handy eben gelöscht: das Büro hat die Stunde noch im Speicher, geprüft wird frisch
  await page.evaluate(() => { const t = window.__FAKE.tabellen.kalender_termine.find((x) => x.id === "ja"); t.geloescht = true; t.storniert_am = "x"; });
  r = await frage("re-gut"); pruef(r[1] === 1 && await page.evaluate(() => S.termine.some((t) => t.id === "ja")), "Rechnung: eben am Handy gelöschte Fahrt nicht bemerkt: " + r[0]); await zu(page);
  // Schülerkonto: der gemerkte Verlauf wird beim Löschen und Zurückholen geleert, eine alte Ladung schreibt sich nicht zurück
  const k = await page.evaluate(async () => {
    KONTO_VOLL["st-s1"] = { stand: "ok", voll: { termine: [], tafel: [] }, am: Date.now() };
    nwMerken(Object.assign({}, S.termine.find((t) => t.id === "nein"), { geloescht: true, storniert_am: "x" })); const a = !!KONTO_VOLL["st-s1"];
    kontoVollHolen("st-s1"); nwMerken(Object.assign({}, window.__FAKE.tabellen.kalender_termine.find((t) => t.id === "nein"))); await new Promise((r) => setTimeout(r, 300)); return [a, !!KONTO_VOLL["st-s1"]]; });
  gleich("Schülerkonto: Zwischenspeicher geleert, alte Ladung verworfen", k, [false, false]);
  gleich("Konsole Rechnung", konsole, []);
  await ctx.close();
});

/* ---------- 9) Handy 360 px ---------- */
await abschnitt("9) Handy 360 px", async () => {
  const { page, ctx, konsole } = await oeffne({ breite: 360, hoehe: 780, nutzer: "ad-1" });
  await page.waitForSelector("#akteNachweis .nw-zeile");
  const breit = () => page.evaluate(() => { const d = [...document.querySelectorAll("dialog[open]")].pop(), i = d ? d.querySelector(".dialog-inhalt") : document.documentElement; return [document.documentElement.scrollWidth <= innerWidth, i.scrollWidth <= i.clientWidth + 1]; });
  const klein = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent.trim()), sel);
  await page.locator('#akteNachweis [data-nwkasten="storniert"] summary').click(); await page.locator("#akteNachweis [data-stzurueck]").first().scrollIntoViewIfNeeded();
  gleich("360 px: Liste", [await breit(), await klein("#akteNachweis .st-zeile button, #akteNachweis details summary")], [[true, true], []]); await foto(page, "akte-storniert-360");
  await loeschen(page, "ja"); await top(page).locator("label:has(input[value=ja])").tap(); await page.waitForTimeout(700); await top(page).locator("label:has-text('Anderer Grund')").tap(); await page.waitForTimeout(200);
  gleich("360 px: Fenster", [await breit(), await klein("dialog[open] .nw-wahl label, dialog[open] footer button, dialog[open] input[type=text]")], [[true, true], []]); await foto(page, "loeschen-360");
  await zu(page);
  await page.locator('#akteNachweis [data-stweg="st-auto"]').click(); await page.waitForTimeout(300);
  gleich("360 px: endgültig", [await breit(), await klein("dialog[open] .nw-wahl label, dialog[open] footer button")], [[true, true], []]); await foto(page, "endgueltig-360");
  gleich("Konsole 360", konsole, []);
  await ctx.close();
});

await browser.close(); server.close();
console.log(`Storniert im Büro: ${ok} Prüfungen bestanden, ${probleme} Fehler`);
process.exit(probleme ? 1 : 0);
