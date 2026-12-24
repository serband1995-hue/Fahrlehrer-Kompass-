// Runde 4, Teil C: Ausbildungsvertrag im Büro (buero-vertrag.js). Echter Browser mit erfundenen Daten; das PDF baut derselbe Code wie auf dem Server
// (supabase/functions/public-anmeldung: ausbildungsvertrag.ts, pdf.ts). Bilder: VERTRAG_BILDER=ordner
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/vertrag-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import * as mod from "node:module";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { bauDaten } = require("../buero-vorfuehrung.js");
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const d0 = new Date(); const HEUTE = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, "0")}-${String(d0.getDate()).padStart(2, "0")}`;
function tag(n) { const d = new Date(HEUTE + "T12:00:00"); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }

const server_ = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "buero.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" });
    res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server_.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server_.address().port}/`;
const fake = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}); // wie die anderen Tests: in GitHub ohne festen Pfad
let ok = 0, schlecht = 0;
function pruefe(name, bed, info) { if (bed) { ok++; console.log("ok  " + name); } else { schlecht++; console.log("FEHLER  " + name + (info ? " · " + info : "")); } }
const PIN = { "Paula Muster": "7352" };

async function oeffne({ nutzer, hash = "#schueler", vorbereiten, breite = 1366 }) {
  const daten = bauDaten(HEUTE);
  const session = { user: { id: nutzer, email: nutzer + "@example.org" } };
  const ctx = await browser.newContext({ viewport: { width: breite, height: 860 }, acceptDownloads: true, hasTouch: breite < 700 });
  ctx.on("page", (n) => n.on("download", (d) => { n.__dl = d; }));
  const page = await ctx.newPage();
  const konsole = [];
  page.on("console", (m) => { if (m.type() === "error") konsole.push(m.text()); });
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.exposeFunction("__server", (b, l) => server(b, l || []));
  await page.addInitScript(([d, s, v, morgen, jung]) => {
    window.__MORGEN = morgen; window.__JUNG = jung;
    window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: s };
    if (v) (new Function("F", v))(window.__FAKE);
  }, [daten, session, vorbereiten ? vorbereiten.toString().replace(/^[^{]*{/, "").replace(/}\s*$/, "") : "", tag(1), (Number(HEUTE.slice(0, 4)) - 17) + "-01-01"]);
  await page.goto(basis + "buero.html" + hash);
  await page.waitForTimeout(400);
  const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1200 }).catch(() => null);
  if (frage) {
    await page.click(`#werListe button:has-text("Paula Muster")`);
    await page.keyboard.type(PIN["Paula Muster"], { delay: 20 });
    await page.waitForTimeout(400);
  }
  await page.waitForFunction(() => { const a = document.getElementById("ansicht"); return a && !/Daten werden geladen/.test(a.textContent); }, null, { timeout: 8000 }).catch(() => {});
  if (process.env.PR_DEBUG) console.log("KONSOLE", konsole.join(" | "));
  return { page, ctx, konsole };
}
const BILDER = process.env.VERTRAG_BILDER || "";
if (BILDER) await mkdir(BILDER, { recursive: true });

// Server-Code laden (TypeScript ohne Typen)
const FN = join(ROOT, "supabase/functions/public-anmeldung"), dir = mkdtempSync(join(tmpdir(), "vertrag-"));
for (const n of ["pdf", "vertrag", "regeln", "ausbildungsvertrag"]) writeFileSync(join(dir, n + ".mjs"), mod.stripTypeScriptTypes(readFileSync(join(FN, n + ".ts"), "utf8").replace(/from "\.\/(\w+)\.ts"/g, 'from "./$1.mjs"')));
const { baueDokument } = await import(pathToFileURL(join(dir, "pdf.mjs")).href);
const A = await import(pathToFileURL(join(dir, "ausbildungsvertrag.mjs")).href);
// wie die Aktion av_pdf in index.ts
let amt = "";
function server(body, vertraege) {
  let inhalt = body.inhalt;
  if (body.vertrag_id) { const v = vertraege.find((x) => x.id === body.vertrag_id); if (!v) return { error: "Vertrag nicht gefunden" }; inhalt = v.inhalt; }
  const v = A.leseVertrag(inhalt), offen = A.fehlt(v);
  if (offen.length) return { error: "Es fehlt noch: " + offen.join(", "), fehlt: offen };
  if (body.behoerde) { amt = JSON.stringify(A.behoerdeDok(v, A.leseBehoerde(body.behoerde), body.pruefort, body.pruefstelle)); return { ok: true, fassung: A.VERTRAG_FASSUNG, dateiname: "Fuehrerscheinstelle.pdf", pdf_base64: Buffer.from(baueDokument(A.behoerdeDok(v, A.leseBehoerde(body.behoerde), body.pruefort, body.pruefstelle))).toString("base64") }; }
  return { ok: true, fassung: A.VERTRAG_FASSUNG, dateiname: "Ausbildungsvertrag.pdf", pdf_base64: Buffer.from(baueDokument(A.vertragDok(v, null, undefined))).toString("base64") };
}
const text = (inhalt) => JSON.stringify(A.vertragDok(A.leseVertrag(inhalt), null, undefined));

// Preisliste, Paket, Briefkopf und zwei Schüler: s1 volljährig ohne Vertrag, s2 minderjährig mit anderem Vertragsdatum
function daten(F) {
  const T = F.tabellen, FS = T.fahrschulen[0].id, p = (id, art, klasse, bezeichnung, einheit, betrag_cent) => ({ id, fahrschule_id: FS, art, klasse, bezeichnung, einheit, betrag_cent, gueltig_ab: "2026-06-01", angelegt_von: "ad-1", angelegt_am: "2026-06-01T10:00:00Z", runde_id: null });
  T.fahrschule_preise = [p("p1", "grundbetrag", "B", "Grundbetrag", "pauschal", 34900), p("p2", "fahrstunde", "B", "Übungsfahrstunde", "45min", 6000), p("p3", "sonderfahrt", "B", "Überlandfahrt", "45min", 7000), p("p4", "sonderfahrt", "B", "Autobahnfahrt", "45min", 7000),
    p("p5", "sonderfahrt", "B", "Fahrt bei Dämmerung oder Dunkelheit", "45min", 7000), p("p6", "pruefung_theorie", "B", "Vorstellung zur Theorieprüfung", "fahrt", 13900), p("p7", "pruefung_praxis", "B", "Vorstellung zur praktischen Prüfung", "fahrt", 17900),
    p("p8", "sonstiges", "B", "Umschreibung, Grundbetrag", "pauschal", 19900), p("p9", "sonstiges", null, "TÜV-Gebühr Theorie", "pauschal", 2499), p("p10", "sonstiges", null, "TÜV-Gebühr Praxis Pkw", "pauschal", 12983), p("p11", "sonstiges", null, "TÜV-Gebühr Praxis Lkw", "pauschal", 18000),
    p("p12", "sonstiges", null, "Lernmaterial online, 6 Monate", "pauschal", 6900), p("p13", "reaktivierung", null, "Reaktivierung", "pauschal", 24000), p("p14", "grundbetrag", "CE", "Grundbetrag", "pauschal", 89900),
    Object.assign(p("p15", "fahrstunde", "B", "Übungsfahrstunde", "45min", 6500), { gueltig_ab: window.__MORGEN })];
  T.fahrschule_briefkopf = [{ fahrschule_id: FS, name: "Fahrschule Muster GmbH", vertreten: "Alex Muster", strasse: "Musterstraße 1", plz: "12345", ort: "Musterstadt", telefon: "01234 567", email: "info@example.org", register: "", ustid: "", aufsicht: "", farbe: "", logo: null, agb_url: "www.example.org/agb", datenschutz_url: "", agb_text: "", agb_stand: null, preise_hinweis: "", preise_fest_monate: 6, abrechnung_tage: 3, theorie_wieder_prozent: 50, behoerden: [{ name: "Führerscheinstelle Anderswo", plz: "99", termin: "", antrag: "", stempelfeld: false }, { name: "Führerscheinstelle Musterstadt", plz: "54321, 123", termin: "www.example.org/termin", antrag: "Am Schalter", stempelfeld: true }], pruefort: "Musterstadt", pruefstelle: "TÜV", geaendert_am: "2026-01-01T10:00:00Z" }];
  T.schueler_vertragsdaten = []; T.ausbildungsvertraege = []; T.schueler_pakete = [];
  const s = (id, werte) => Object.assign(T.schueler.find((x) => x.id === id), werte);
  s("s1", { name: "Erika Maria Beispiel", klasse: "B", vorbesitz: [], ausbildungsart: "ersterwerb", vertrag_am: null, strasse: "Beispielweg 3", plz: "12345", ort: "Musterstadt", telefon: "0170 000000", email: "", ausbildung: {} });
  s("s2", { name: "Kim Jung", klasse: "B", vorbesitz: [], ausbildungsart: "ersterwerb", vertrag_am: "2026-07-01", strasse: "Weg 1", plz: "12345", ort: "Musterstadt", telefon: "0170 000001", email: "", ausbildung: { geburtsdatum: window.__JUNG } });
  F.functions = Object.assign(F.functions || {}, { "public-anmeldung": (b) => window.__server(b, T.ausbildungsvertraege) });
}
const jung = (Number(HEUTE.slice(0, 4)) - 17) + "-01-01";
async function start(o) {
  const r = await oeffne(Object.assign({ nutzer: "ad-1", vorbereiten: daten }, o));
  return r;
}
const dlg = (page) => page.locator("dialog.av-dialog");
const db = (page, f) => page.evaluate(f);
// „Vertrag machen“ und gleich wählen, wo unterschrieben wird (wo = "" lässt die Wahl offen)
const vertragAuf = async (page, wo = "papier") => { await page.click("[data-av-machen]"); await dlg(page).waitFor(); if (wo) await dlg(page).locator(`[name=av_weg][value=${wo}]`).check(); };
// Der Test-Browser hat keinen PDF-Betrachter: statt der Anzeige meldet das neue Fenster einen Download mit derselben Datei
const pdfAus = async (f) => { const d = f.__dl || await f.waitForEvent("download", { timeout: 8000 }).catch(() => null); return d ? readFileSync(await d.path()).toString("latin1") : ""; };
const warteAufDruck = (page) => page.waitForFunction(() => !document.querySelector("dialog.av-dialog"), null, { timeout: 8000 });

try {
  { // ---------- Ablauf: Angaben ergänzen, drucken, unterschreiben, zurück
    const { page, ctx, konsole } = await start({ hash: "#akte?id=s1&reiter=vertrag" });
    await page.waitForSelector("[data-av-machen]");
    pruefe("V1 ohne Vertrag: „Noch kein Vertrag“ und beide Knöpfe", /Noch kein Vertrag/.test(await page.locator(".av-seite").innerText()) && await page.locator("[data-av-leer]").count() === 1);
    pruefe("V1b Reaktivierung zeigt die Preisliste", /240,00.*Preisliste/s.test(await page.locator(".av-seite").innerText()));
    if (BILDER) await page.screenshot({ path: join(BILDER, "akte-leer.png") });
    await vertragAuf(page, "");
    pruefe("V2 Name geteilt, Hinweis zum Prüfen", await dlg(page).locator("[name=vorname]").inputValue() === "Erika Maria" && await dlg(page).locator("[name=nachname]").inputValue() === "Beispiel" && /richtig getrennt/.test(await dlg(page).innerText()));
    pruefe("V3 „Vertrag drucken“ gesperrt, es fehlen genau Geburtsdatum und der Ort der Unterschrift (nichts vorgewählt)", await dlg(page).locator("button[value=ok]").isDisabled() && await dlg(page).locator("[data-av-feld]").allInnerTexts().then((l) => l.join() === "Geburtsdatum,Wo unterschrieben wird"));
    await dlg(page).locator("[data-av-feld=av_weg]").click(); const imWeg = await page.evaluate(() => document.activeElement.name + document.activeElement.checked); await dlg(page).locator("[name=av_weg][value=papier]").check();
    pruefe("V3b „Wo unterschrieben wird“ springt zur Auswahl, ohne etwas zu wählen", imWeg === "av_wegfalse", imWeg);
    if (BILDER) await page.screenshot({ path: join(BILDER, "fenster-fehlt.png") });
    await dlg(page).locator("[data-av-feld]").click();
    pruefe("V4 Tippen auf das Fehlende springt ins Feld", await page.evaluate(() => document.activeElement.name) === "geburtsdatum");
    await dlg(page).locator("[name=geburtsdatum]").fill("2001-04-12");
    pruefe("V5 alles da: Knopf frei", await dlg(page).locator("button[value=ok]").isEnabled() && /Alles da/.test(await dlg(page).locator("[data-av-stand]").innerText()));
    await dlg(page).locator("[name=reakt]").fill("abc");
    pruefe("V6 unlesbarer Betrag sperrt wieder", await dlg(page).locator("button[value=ok]").isDisabled() && /Betrag/.test(await dlg(page).locator("[data-av-stand]").innerText()));
    await dlg(page).locator("[name=reakt]").fill("120");
    if (BILDER) await page.screenshot({ path: join(BILDER, "fenster-fertig.png") });
    const [neu] = await Promise.all([ctx.waitForEvent("page"), dlg(page).locator("button[value=ok]").click()]);
    const pdf = await pdfAus(neu); await warteAufDruck(page);
    pruefe("V7 PDF kommt im neuen Fenster an", pdf.startsWith("%PDF-") && pdf.length > 5000, pdf.slice(0, 20)); if (BILDER) writeFileSync(join(BILDER, "vertrag.pdf"), pdf, "latin1"); await neu.close();
    const v = await db(page, () => window.__FAKE.tabellen.ausbildungsvertraege[0]), i = v && v.inhalt;
    pruefe("V8 feste Kopie: Preise von heute, nicht die von morgen", !!i && i.posten.find((q) => q.bezeichnung === "Übungsfahrstunde").preis_cent === 6000 && i.posten[0].preis_cent === 34900);
    pruefe("V9 Sonderfahrten mit Pflichtzahl 5/4/3", !!i && ["Überlandfahrt (5 vorgeschrieben)", "Autobahnfahrt (4 vorgeschrieben)", "Fahrt bei Dämmerung oder Dunkelheit (3 vorgeschrieben)"].every((n) => i.posten.some((q) => q.bezeichnung === n)), JSON.stringify(i && i.posten.map((q) => q.bezeichnung)));
    pruefe("V10 Gebühren getrennt, ohne Lkw", !!i && i.gebuehren.length === 2 && !/Lkw/.test(JSON.stringify(i.gebuehren)) && !/TÜV/.test(JSON.stringify(i.posten.concat(i.bei_bedarf))));
    pruefe("V11 bei Bedarf: 50 % Theorie, Reaktivierung 120 €, Lernmaterial", !!i && i.bei_bedarf.some((q) => /50 %/.test(q.bezeichnung) && q.preis_cent === 17450) && i.bei_bedarf.some((q) => /^Reaktivierung/.test(q.bezeichnung) && q.preis_cent === 12000) && i.bei_bedarf.some((q) => /Lernmaterial/.test(q.bezeichnung)));
    pruefe("V12 Text auf dem Papier: 120,00 € oder vereinbarter Betrag", /120,00/.test(text(i)) && /im Einzelfall/.test(text(i)));
    const vd = await db(page, () => window.__FAKE.tabellen.schueler_vertragsdaten[0]);
    pruefe("V13 Vertragsdaten gespeichert, Akte (ausbildung) unberührt", vd && vd.vorname === "Erika Maria" && vd.geburtsdatum === "2001-04-12" && await db(page, () => !window.__FAKE.tabellen.schueler.find((s) => s.id === "s1").ausbildung.geburtsdatum));
    const [csvZeile, gTag] = await db(page, () => { const alt = BExport.herunterladen; let d = ""; BExport.herunterladen = (n, i) => { d = String(i); }; const v = slCsvListe; slCsvListe = { liste: S.schueler.filter((s) => s.id === "s1"), sicht: "alle" }; try { schuelerCsv(); } finally { BExport.herunterladen = alt; slCsvListe = v; } return [d, schuelerGeb(S.schueler.find((s) => s.id === "s1"))]; });
    pruefe("V13b Geburtsdatum aus dem Vertrag steht auch in der Schülerliste (CSV) und zählt für Geburtstage", /12\.04\.2001/.test(csvZeile) && gTag === "2001-04-12", csvZeile.slice(0, 300));
    pruefe("V14 erst nach der Unterschrift: Vertragsdatum und Absprache noch leer", !(await db(page, () => window.__FAKE.tabellen.schueler.find((s) => s.id === "s1").vertrag_am)) && vd.reakt_cent == null);
    await page.waitForSelector("[data-av-unterschrieben]");
    if (BILDER) await page.screenshot({ path: join(BILDER, "akte-gedruckt.png") });
    pruefe("B0 Führerscheinstelle erst nach der Unterschrift", !(await page.$("[data-av-amt]")));
    await page.click("[data-av-unterschrieben]"); await page.locator("dialog[open] button[value=ok]").click();
    await page.waitForFunction(() => /Unterschrieben am/.test(document.querySelector(".av-seite").innerText));
    await page.click("[data-av-amt]"); const a = page.locator("dialog[open]"); await a.waitFor();
    pruefe("B1 Führerscheinstelle passt zur PLZ des Schülers", await a.locator("[name=amt] option:checked").innerText() === "Führerscheinstelle Musterstadt");
    const [amtF] = await Promise.all([ctx.waitForEvent("page"), a.locator("button[value=ok]").click()]); const amtPdf = await pdfAus(amtF); await amtF.close();
    pruefe("B2 Bestätigung und Checkliste mit Behörde, Termin und Stempel-Hinweis", amtPdf.startsWith("%PDF-") && /Führerscheinstelle Musterstadt/.test(amt) && /example.org\/termin/.test(amt) && /Feld für den Stempel/.test(amt) && /Erste-Hilfe/.test(amt) && /TÜV/.test(amt));
    await page.waitForFunction(() => !document.querySelector("dialog[open]")); await page.waitForTimeout(300);
    const nach = await db(page, () => ({ s: window.__FAKE.tabellen.schueler.find((s) => s.id === "s1").vertrag_am, r: reaktBetrag(S.schueler.find((s) => s.id === "s1")), andere: reaktBetrag(S.schueler.find((s) => s.id === "s3")) }));
    pruefe("V15 unterschrieben: Vertragsdatum in der Akte, Reaktivierung 120 € nur für diesen Schüler", nach.s === HEUTE && nach.r === 120 && nach.andere === 240, JSON.stringify(nach));
    if (BILDER) await page.screenshot({ path: join(BILDER, "akte-unterschrieben.png") });
    await page.locator("button", { hasText: "Rückgängig" }).last().click();
    await page.waitForSelector("[data-av-unterschrieben]");
    pruefe("V16 Rückgängig: wieder „wartet“, Akte wie vorher", !(await db(page, () => window.__FAKE.tabellen.schueler.find((s) => s.id === "s1").vertrag_am)) && await db(page, () => reaktBetrag(S.schueler.find((s) => s.id === "s1"))) === 240);
    // Absprache später eintragen
    await page.click("[data-av-reakt]"); await page.locator("dialog[open] [name=betrag]").fill("99,50"); await page.locator("dialog[open] [name=mit]").fill("Schülerin am Telefon"); await page.locator("dialog[open] button[value=ok]").click();
    await page.waitForFunction(() => /99,50/.test(document.querySelector(".av-seite").innerText));
    pruefe("V17 spätere Absprache: Betrag, Datum und Person stehen da und gelten", await db(page, () => reaktBetrag(S.schueler.find((s) => s.id === "s1"))) === 99.5 && /Schülerin am Telefon/.test(await page.locator(".av-seite").innerText()));
    pruefe("V18 keine Fehler in der Konsole", !konsole.length, konsole.join(" | ")); await ctx.close();
  }
  { // ---------- minderjährig, Paket, anderes Vertragsdatum, Gesperrtes
    const { page, ctx } = await start({ hash: "#akte?id=s2&reiter=vertrag", breite: 360 });
    await page.evaluate(() => { S.verkauft = [{ id: "vp1", fahrschule_id: S.fsId, schueler_id: "s2", name: "Paket B", gesamt_cent: 89900, storniert_am: null, posten: [{ art: "grundbetrag", bezeichnung: "Grundbetrag", anzahl: 1, preis_cent: 29900 }, { art: "fahrstunde", bezeichnung: "Übungsfahrstunde", anzahl: 10, preis_cent: 6000 }] }]; });
    await page.waitForSelector("[data-av-machen]"); await vertragAuf(page); await dlg(page).waitFor();
    pruefe("M1 unter 18: Elternteil Pflicht, Feld sichtbar", await dlg(page).locator("[name=eltern1]").isVisible() && (await dlg(page).locator("[data-av-feld]").allInnerTexts()).join() === "Name eines Elternteils");
    pruefe("M2 Paket mit Preis steht da, keine Grundbetrag-Auswahl", /Paket „Paket B“, 899,00/.test(await dlg(page).innerText()) && await dlg(page).locator("[name=grund]").count() === 0);
    if (BILDER) { await page.waitForTimeout(400); await page.screenshot({ path: join(BILDER, "handy-1.png") }); await dlg(page).locator("[name=datum]").scrollIntoViewIfNeeded(); await page.screenshot({ path: join(BILDER, "handy-2.png") }); }
    pruefe("M3 am Handy nichts seitlich abgeschnitten", await page.evaluate(() => { const d = document.querySelector("dialog.av-dialog"); return d.scrollWidth <= d.clientWidth + 1 && [...d.querySelectorAll("footer .knopf, .av-stand")].every((k) => { const r = k.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }); }));
    await dlg(page).locator("[name=eltern1]").fill("Pat Jung"); await dlg(page).locator("[name=bf17]").check(); await dlg(page).locator("[name=datum]").fill(HEUTE);
    const [neu] = await Promise.all([ctx.waitForEvent("page"), dlg(page).locator("button[value=ok]").click()]); await warteAufDruck(page); await neu.close();
    const i = await db(page, () => window.__FAKE.tabellen.ausbildungsvertraege[0].inhalt);
    pruefe("M4 Eltern, BF17 und Paket im Vertrag; „Weitere …“ bei Bedarf", i.minderjaehrig && i.eltern[0] === "Pat Jung" && i.bf17 && i.paket.name === "Paket B" && i.posten.length === 2 && i.bei_bedarf.some((q) => q.bezeichnung === "Weitere Übungsfahrstunde"));
    await page.waitForSelector("[data-av-unterschrieben]"); await page.click("[data-av-unterschrieben]"); await page.locator("dialog[open] button[value=ok]").click();
    await page.locator("dialog[open]", { hasText: "Welches Vertragsdatum gilt" }).waitFor();
    pruefe("M5 anderes Datum in der Akte: Rückfrage", true);
    await page.keyboard.press("Escape"); await page.waitForTimeout(500);
    pruefe("M5b Rückfrage geschlossen: nichts eingetragen, das Fenster davor ist noch da", await db(page, () => window.__FAKE.tabellen.ausbildungsvertraege[0].status) === "gedruckt" && await page.locator("dialog[open]").count() === 1);
    await page.locator("dialog[open] button[value=ok]").click(); await page.locator("dialog[open]", { hasText: "Welches Vertragsdatum gilt" }).waitFor();
    await page.locator("dialog[open] button", { hasText: "behalten" }).click();
    await page.waitForFunction(() => /Unterschrieben am/.test(document.querySelector(".av-seite").innerText));
    pruefe("M6 „behalten“: Datum der Akte bleibt, Vertrag gilt", await db(page, () => window.__FAKE.tabellen.schueler.find((s) => s.id === "s2").vertrag_am) === "2026-07-01");
    await ctx.close();
  }
  { // ---------- Umschreibung: Vertrag und Schülerkonto nennen denselben Grundbetrag
    const { page, ctx } = await start({ hash: "#akte?id=s1&reiter=vertrag", vorbereiten: new Function("F", daten.toString().replace(/^[^{]*{/, "").replace(/}\s*$/, "") + ';F.tabellen.schueler.find((x) => x.id === "s1").ausbildungsart = "umschreibung";') });
    const konto = () => page.evaluate(() => { const z = kontoFuer(S.schueler.find((s) => s.id === "s1")).leistungen.find((l) => l.art === "grundbetrag"); return z ? z.cent + "|" + z.entfaellt + "|" + (z.detail || "") : "keiner"; });
    const machen = async (wahl) => {
      await page.waitForSelector("[data-av-machen]"); await vertragAuf(page); await dlg(page).waitFor(); await dlg(page).locator("[name=geburtsdatum]").fill("2001-04-12"); if (wahl) await dlg(page).locator("[name=grund]").selectOption(wahl);
      const [neu] = await Promise.all([ctx.waitForEvent("page"), dlg(page).locator("button[value=ok]").click()]); await warteAufDruck(page); await neu.close();
      await page.waitForSelector("[data-av-unterschrieben]"); await page.waitForTimeout(300); await page.click("[data-av-unterschrieben]"); await page.locator("dialog[open] button[value=ok]").click(); await page.waitForFunction(() => /Unterschrieben am/.test(document.querySelector(".av-seite").innerText) && !document.querySelector("dialog[open]")); await page.waitForTimeout(300);
      return page.evaluate(() => { const l = window.__FAKE.tabellen.ausbildungsvertraege.find((v) => v.status === "unterschrieben" && v.erstellt_am === window.__FAKE.tabellen.ausbildungsvertraege.filter((q) => q.status === "unterschrieben").map((q) => q.erstellt_am).sort().pop()).inhalt; return (l.posten.find((q) => /Grundbetrag/.test(q.bezeichnung)) || {}).preis_cent + "|" + l.grund_cent; });
    };
    const v1 = await machen(), k1 = await konto(); pruefe("U1 Umschreibung: Vertrag und Konto 199,00 €", v1 === "19900|19900" && k1 === "19900|false|laut Ausbildungsvertrag", v1 + " / " + k1);
    await page.locator("button", { hasText: "Rückgängig" }).last().click(); await page.waitForSelector("[data-av-unterschrieben]"); await page.waitForTimeout(300);
    pruefe("U2 Rückgängig: kein Betrag laut Vertrag mehr", await page.evaluate(() => vdVon("s1").grund_cent) === null, await konto());
    await ctx.close();
  }
  { // ---------- Ohne Grundbetrag
    const { page, ctx } = await start({ hash: "#akte?id=s1&reiter=vertrag" }); await page.waitForSelector("[data-av-machen]");
    await vertragAuf(page); await dlg(page).locator("[name=geburtsdatum]").fill("2001-04-12"); await dlg(page).locator("[name=grund]").selectOption("ohne");
    const [neu] = await Promise.all([ctx.waitForEvent("page"), dlg(page).locator("button[value=ok]").click()]); await warteAufDruck(page); await neu.close();
    await page.waitForSelector("[data-av-unterschrieben]"); await page.click("[data-av-unterschrieben]"); await page.locator("dialog[open] button[value=ok]").click(); await page.waitForFunction(() => /Unterschrieben am/.test(document.querySelector(".av-seite").innerText));
    const k = await page.evaluate(() => { const z = kontoFuer(S.schueler.find((s) => s.id === "s1")).leistungen.find((l) => l.art === "grundbetrag"); return z.cent + "|" + z.entfaellt; }); pruefe("U3 „Ohne Grundbetrag“: im Konto entfällt er", k === "0|true", k); await ctx.close();
  }
  { // ---------- Prüfliste im Büro = Prüfliste auf dem Server
    const { page, ctx } = await start({ hash: "#akte?id=s1&reiter=vertrag" }); await page.waitForSelector("[data-av-machen]");
    const f = { vorname: "A", nachname: "B", geburtsdatum: "2001-01-01", geburtsort: "", strasse: "W 1", plz: "12345", ort: "O", telefon: "1", email: "", eltern: [], bf17: false, klasse: "B", paket: null, datum: HEUTE, reakt: 24000 };
    const faelle = [{}, { vorname: "" }, { nachname: "" }, { geburtsdatum: "" }, { plz: "" }, { telefon: "" }, { klasse: "" }, { geburtsdatum: jung }, { geburtsdatum: jung, eltern: ["P"] }, { ort: "", telefon: "", nachname: "" }, { keinBriefkopf: 1 }, { keineAgb: 1 }];
    const js = await page.evaluate(([f, l]) => l.map((a) => { const t = BVertrag._test, x = S.schueler.find((s) => s.id === "s1"), w = Object.assign({}, f, a); w.grund = t.grundWahl(w.klasse, w.datum)[0] || null;
      const b = Object.assign({}, window.__FAKE.tabellen.fahrschule_briefkopf[0], a.keinBriefkopf ? { name: "" } : {}, a.keineAgb ? { agb_url: "" } : {}); const v = t.inhalt(x, w, b); return { v, fehlt: t.fehlt(v).map((q) => q[0]) }; }), [f, faelle]);
    const ungleich = js.map((e, n) => [n, e.fehlt.join("|"), A.fehlt(A.leseVertrag(e.v)).join("|")]).filter((e) => e[1] !== e[2]);
    pruefe("P1 Büro und Server nennen in 12 Fällen dasselbe", !ungleich.length, JSON.stringify(ungleich)); pruefe("P1b vollständig = nichts fehlt", js[0].fehlt.length === 0 && js[8].fehlt.length === 0);
    const w = await page.evaluate(() => { const t = BVertrag._test, g = (k, a) => (t.grundVorschlag(t.grundWahl(k, KR.todayISO()), a) || {}).bezeichnung; return [g("B", "ersterwerb"), g("B", "umschreibung"), g("B197", "umschreibung"), g("CE", "ersterwerb")].join("|"); });
    pruefe("P2 Grundbetrag passt zur Ausbildungsart", w === "Grundbetrag|Umschreibung, Grundbetrag|Umschreibung, Grundbetrag|Grundbetrag", w);
    const alt = await page.evaluate(() => { const t = BVertrag._test, b = { theorie_wieder_prozent: 0 }; const a = t.preise({ klasse: "B", datum: "2026-02-01", paket: null, grund: null, briefkopf: b, reakt: null }), m = t.preise({ klasse: "B", datum: window.__MORGEN, paket: null, grund: null, briefkopf: b, reakt: null }); return [a.vorher, a.posten[0].preis_cent, m.vorher, m.posten[0].preis_cent]; });
    pruefe("P3 Vertrag vor der ersten Preisliste: erste Preise mit Hinweis; Vertrag ab morgen: neue Preise", JSON.stringify(alt) === "[true,6000,false,6500]", JSON.stringify(alt));
    const lkw = await page.evaluate(() => { const t = BVertrag._test, h = KR.todayISO(), FS = S.fsId, z = (id, art, klasse, bezeichnung, betrag_cent) => S.preise.push({ id, fahrschule_id: FS, art, klasse, bezeichnung, einheit: art === "sonstiges" ? "pauschal" : "45min", betrag_cent, gueltig_ab: "2026-06-01" });
      z("l1", "fahrstunde", "CE", "Übungsfahrstunde", 9000); z("l2", "sonderfahrt", "CE", "Überlandfahrt", 9500); z("l3", "fahrstunde", null, "Übungsfahrstunde", 7000); z("l4", "sonstiges", null, "Bearbeitungsgebühr", 2500);
      const n = (o) => t.preise(Object.assign({ klasse: "CE", datum: h, paket: null, grund: null, briefkopf: {}, reakt: null }, o)), a = n({ weg: "C+CE" }), l = n({ weg: null, leer: true }), b = n({ klasse: "B", weg: null, leer: true });
      return { akte: a.posten.map((p) => p.bezeichnung).join("|"), leer: l.posten.map((p) => p.bezeichnung).join("|"), b: b.posten.some((p) => p.bezeichnung === "Überlandfahrt (5 vorgeschrieben)"), geb: a.bei_bedarf.find((p) => p.bezeichnung === "Bearbeitungsgebühr") }; });
    pruefe("P5 Lkw: Pflichtzahl nur, wenn der Vorbesitz bekannt ist (Akte 8, leeres Formular ohne Zahl); Klasse B wie gehabt", /Überlandfahrt \(8 vorgeschrieben\)/.test(lkw.akte) && /Überlandfahrt/.test(lkw.leer) && !/vorgeschrieben/.test(lkw.leer) && lkw.b, JSON.stringify(lkw));
    pruefe("P6 Preis der Klasse geht vor dem allgemeinen gleichen Namens; eigene Bearbeitungsgebühr ist „einmalig“, nicht „je Prüfung“", lkw.akte.split("|").filter((n) => n === "Übungsfahrstunde").length === 1 && lkw.geb && lkw.geb.einheit === "einmalig", JSON.stringify(lkw));
    const jungZ = await page.evaluate(() => { const t = BVertrag._test, x = S.schueler.find((s) => s.id === "s1"), h = KR.todayISO(), in10 = KR.addDaysISO(h, 10), geb = (+in10.slice(0, 4) - 18) + in10.slice(4), i = (datum) => t.inhalt(x, { vorname: "A", nachname: "B", geburtsdatum: geb, datum, eltern: ["P"], klasse: "B", paket: null, grund: null, reakt: null }, {}); return [i(in10).minderjaehrig, i(h).minderjaehrig].join(); });
    pruefe("P7 wird vor dem Vertragstag 18, ist es heute aber noch nicht: Eltern unterschreiben mit", jungZ === "true,true", jungZ);
    // zweiter PC hat dieselbe Angabe geändert: nichts überschreiben
    await vertragAuf(page); await dlg(page).waitFor();
    await page.evaluate(() => { window.__FAKE.tabellen.schueler_vertragsdaten.push({ schueler_id: "s1", fahrschule_id: S.fsId, vorname: "Andere", nachname: "", geburtsdatum: null, geburtsort: "", eltern: [], bf17: false, reakt_cent: null, reakt_am: null, reakt_mit: "" }); });
    await dlg(page).locator("[data-av-speichern]").click();
    await page.waitForFunction(() => /Jemand anderes hat/.test(document.body.innerText));
    pruefe("P4 zweiter PC: nichts wird überschrieben", await db(page, () => window.__FAKE.tabellen.schueler_vertragsdaten[0].vorname) === "Andere");
    await ctx.close();
  }
  { // ---------- Server lehnt ab / nicht erreichbar: kein Vertrag gespeichert, Fenster bleibt offen
    const { page, ctx } = await start({ hash: "#akte?id=s1&reiter=vertrag" }); await page.waitForSelector("[data-av-machen]");
    await page.evaluate(() => { window.__FAKE.functions["public-anmeldung"] = () => ({ error: "Unbekannte Aktion" }); });
    await vertragAuf(page); await dlg(page).locator("[name=geburtsdatum]").fill("2001-04-12"); await dlg(page).locator("button[value=ok]").click();
    await page.waitForFunction(() => /noch nicht bereit/.test(document.body.innerText));
    pruefe("F1 alter Server: verständliche Meldung, kein Vertrag, Fenster offen", await dlg(page).isVisible() && await db(page, () => window.__FAKE.tabellen.ausbildungsvertraege.length) === 0); await ctx.close();
  }
  { // ---------- Vertrag wird mit nach Hause genommen: Widerrufsrecht und Belehrung statt „kein Widerrufsrecht“
    const { page, ctx, konsole } = await start({ hash: "#akte?id=s1&reiter=vertrag", breite: 360 }); await page.waitForSelector("[data-av-machen]");
    await vertragAuf(page); await dlg(page).locator("[name=geburtsdatum]").fill("2001-04-12"); const zu = await dlg(page).locator("[data-av-zuhause]").isHidden();
    await dlg(page).locator("[name=av_weg][value=zuhause]").check();
    pruefe("Z1 Wahl „Zu Hause“ erklärt das Widerrufsrecht, Drucken geht", zu && await dlg(page).locator("[data-av-zuhause]").isVisible() && await page.evaluate(() => { const h = document.querySelector("dialog.av-dialog [data-av-zuhause]").getBoundingClientRect(), s = document.querySelector("dialog.av-dialog [data-av-stand]").getBoundingClientRect(); return h.bottom <= s.top + 1; }) && await dlg(page).locator("button[value=ok]").isEnabled());
    if (BILDER) { await page.screenshot({ path: join(BILDER, "zuhause-360.png") }); }
    const breit = await page.evaluate(() => { const d = document.querySelector("dialog.av-dialog .dialog-inhalt"); return d.scrollWidth - d.clientWidth; });
    pruefe("Z2 am Handy nichts abgeschnitten", breit <= 0, breit);
    const [neu] = await Promise.all([ctx.waitForEvent("page"), dlg(page).locator("button[value=ok]").click()]); const pdf = await pdfAus(neu); await warteAufDruck(page); if (BILDER) writeFileSync(join(BILDER, "zuhause.pdf"), pdf, "latin1"); await neu.close();
    const i = await db(page, () => window.__FAKE.tabellen.ausbildungsvertraege[0].inhalt), t = text(i), h = text({ ...i, weg: "vor_ort" }), o = text({ ...i, weg: "online" });
    pruefe("Z3 zu Hause: Widerrufsrecht, Belehrung, Formular und Häkchen zum Beginn, kein „kein Widerrufsrecht“, kein „online“", i.weg === "zuhause" && /nicht in den Räumen der Fahrschule unterschreiben, können Sie ihn 14 Tage/.test(t) && /Anlage: Widerrufsbelehrung/.test(t) && /Muster-Widerrufsformular/.test(t) && /vor Ende der 14 Tage beginnt/.test(t) && !/Widerrufsrecht besteht dafür nicht/.test(t) && !/online schließen|Schaltfläche/.test(t));
    pruefe("Z4 in der Fahrschule wie bisher: Satz ohne Widerrufsrecht, keine Belehrung", /Widerrufsrecht besteht dafür nicht/.test(h) && !/Widerrufsbelehrung/.test(h) && !/14 Tage/.test(h) && /online schließen/.test(o));
    pruefe("Z5 Häkchen auf Papier leer, Kontakt für den Widerruf steht da", /"haken","an":false/.test(t) && /Telefon 01234 567, E-Mail info@example\.org/.test(t));
    await page.evaluate(() => { window.__FAKE.tabellen.fahrschule_briefkopf[0].email = ""; }); await vertragAuf(page, "zuhause");
    const ohneMail = await dlg(page).locator("[data-av-feld]").allInnerTexts(); await dlg(page).locator("[name=av_weg][value=papier]").check(); const papier = await dlg(page).locator("[data-av-feld]").count();
    pruefe("Z6 ohne E-Mail der Fahrschule kein Vertrag für zu Hause (Belehrung braucht sie), in der Fahrschule schon", ohneMail.join() === "E-Mail der Fahrschule für den Widerruf (Einstellungen)" && papier === 0 && A.fehlt(A.leseVertrag({ ...i, firma: { ...i.firma, email: "" } })).join() === ohneMail.join(), ohneMail.join() + papier);
    pruefe("Z7 keine Fehler in der Konsole", !konsole.length, konsole.join(" | ")); await ctx.close();
  }
  { // ---------- leeres Formular und Einstellungen
    const { page, ctx, konsole } = await start({ hash: "#akte?id=s1&reiter=vertrag" }); await page.waitForSelector("[data-av-leer]");
    let anfrage = null; await page.exposeFunction("__merke", (b) => { anfrage = b; });
    await page.evaluate(() => { const f = window.__FAKE.functions["public-anmeldung"]; window.__FAKE.functions["public-anmeldung"] = (b) => { window.__merke(b); return f(b); }; });
    await page.click("[data-av-leer]"); const l = page.locator("dialog[open]"); await l.locator("[name=klasse]").selectOption("B");
    await l.locator("button[value=ok]").click(); await page.waitForTimeout(300); const ohneWahl = await page.locator("dialog[open]").count() === 1 && /Bitte wählen, wo unterschrieben wird/.test(await page.innerText("body")); await l.locator("[name=av_weg][value=zuhause]").check();
    pruefe("L0 leeres Formular: druckt erst nach der Wahl, wo unterschrieben wird", ohneWahl);
    const [neu] = await Promise.all([ctx.waitForEvent("page"), l.locator("button[value=ok]").click()]); const leerPdf = await pdfAus(neu); if (BILDER) writeFileSync(join(BILDER, "leer.pdf"), leerPdf, "latin1");
    pruefe("L1 leeres Formular Klasse B mit Preisen öffnet, nichts gespeichert", leerPdf.startsWith("%PDF-") && anfrage && anfrage.inhalt.leer && anfrage.inhalt.weg === "zuhause" && /Anlage: Widerrufsbelehrung/.test(text(anfrage.inhalt)) && anfrage.inhalt.posten.length > 4 && !anfrage.inhalt.schueler && await db(page, () => window.__FAKE.tabellen.ausbildungsvertraege.length) === 0); await neu.close();
    await page.waitForFunction(() => !document.querySelector("dialog[open]")); await page.waitForTimeout(300); // Fenster schließt über „Zurück“, erst danach weiter
    await page.evaluate(() => { location.hash = "#einstellungen?thema=vertrag"; }); await page.waitForSelector("form[data-av-bk]");
    if (BILDER) await page.screenshot({ path: join(BILDER, "einstellungen.png"), fullPage: true });
    const png = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 1600; c.height = 500; const g = c.getContext("2d"); g.fillStyle = "#c33"; g.fillRect(100, 100, 900, 200); return c.toDataURL("image/png").split(",")[1]; });
    await page.setInputFiles("#avLogo", { name: "logo.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") }); await page.waitForSelector(".av-logo img");
    await page.click("[data-av-bhweg='0']"); await page.click("[data-av-bhneu]"); await page.keyboard.type("Dritte Stelle"); await page.locator("[data-av-bh]").last().locator("[data-bh=stempelfeld]").check();
    await page.fill("form[data-av-bk] [name=name]", "Fahrschule Neu GmbH"); await page.click("form[data-av-bk] button[type=submit]");
    await page.waitForFunction(() => window.__FAKE.tabellen.fahrschule_briefkopf[0].name === "Fahrschule Neu GmbH");
    const logo = await db(page, () => window.__FAKE.tabellen.fahrschule_briefkopf[0].logo);
    pruefe("E1 Logo als kleines JPEG gespeichert", /^data:image\/jpeg;base64,/.test(logo || "") && logo.length < 300000);
    const bh = await db(page, () => window.__FAKE.tabellen.fahrschule_briefkopf[0].behoerden);
    pruefe("E1b Führerscheinstellen: eine entfernt, eine neu, Rest unverändert", bh.length === 2 && bh[0].name === "Führerscheinstelle Musterstadt" && bh[0].stempelfeld === true && bh[1].name === "Dritte Stelle" && bh[1].stempelfeld === true, JSON.stringify(bh));
    const v = A.leseVertrag({ leer: true, firma: { name: "X", strasse: "S", plz: "12345", ort: "O", logo }, posten: [] });
    pruefe("E2 der Server kann dieses Logo drucken", v.firma.logo && v.firma.logo.length > 500 && baueDokument(A.vertragDok(v, null, undefined)).length > 2000);
    await page.fill("form[data-av-bk] [name=ort]", "Anderswo");
    pruefe("E3 ungespeicherte Änderung wird bemerkt", await page.evaluate(() => window.BUERO_EINSTELLUNGEN_THEMEN.find((t) => t.id === "vertrag").verlassen()) === false);
    pruefe("E4 keine Fehler in der Konsole", !konsole.length, konsole.join(" | ")); await ctx.close();
  }
  { // ---------- aus der Online-Anmeldung: Namen und Geburtsdatum kommen mit, danach fehlt nichts mehr
    const { page, ctx } = await start({ hash: "#akte?id=s1&reiter=vertrag" }); await page.waitForSelector("[data-av-machen]");
    const r = await page.evaluate(async () => { const x = S.schueler.find((s) => s.id === "s1"); await BVertrag.ausAnmeldung(x, { vorname: " Erika ", nachname: "von Beispiel", geburtsdatum: "2001-04-12" }); return vdVon("s1"); });
    await vertragAuf(page); await dlg(page).waitFor();
    pruefe("O1 Angaben aus der Anmeldung stehen im Vertrag, Drucken geht sofort", r.vorname === "Erika" && await dlg(page).locator("[name=nachname]").inputValue() === "von Beispiel" && await dlg(page).locator("button[value=ok]").isEnabled() && !/richtig getrennt/.test(await dlg(page).innerText()));
    await ctx.close();
  }
  { // ---------- Papier: Überschrift, Häkchen und alle Unterschriften immer auf derselben Seite; Datenschutz-Satz ohne Adresse bricht nicht ab
    const grund = (n, eltern, o = {}) => A.leseVertrag(Object.assign({ datum: HEUTE, klasse: "B", firma: { name: "Muster", strasse: "S 1", plz: "12345", ort: "O", agb_url: "www.example.org/agb", datenschutz_url: "www.example.org/ds" }, schueler: { vorname: "Kim", nachname: "Jung", geburtsdatum: "2001-01-01", strasse: "W 1", plz: "12345", ort: "O", telefon: "1" }, regeln: { reaktivierung_cent: 24000 }, eltern, minderjaehrig: eltern.length > 0, posten: Array.from({ length: n }, (_, i) => ({ bezeichnung: "Leistung " + i, einheit: "je Stunde", anzahl: 1, preis_cent: 100 })) }, o));
    const getrennt = [];
    for (const eltern of [[], ["Petra Jung"], ["Petra Jung", "Paul Jung"]]) for (let n = 1; n <= 40; n++) {
      const seiten = Buffer.from(baueDokument(A.vertragDok(grund(n, eltern), null, undefined))).toString("latin1").split("endstream").filter((t) => /BT/.test(t));
      const mit = seiten.filter((t) => /Unterschriften\)/.test(t)), felder = seiten.filter((t) => /Gesetzliche Vertretung|die Fahrschule\)/.test(t));
      if (mit.length !== 1 || felder.length !== 1 || mit[0] !== felder[0]) getrennt.push(eltern.length + "/" + n);
    }
    pruefe("W1 Unterschriften stehen bei 1 bis 40 Preiszeilen nie auf einem losen Blatt", !getrennt.length, getrennt.join(" "));
    const ds = JSON.stringify(A.vertragDok(grund(1, []), null, undefined)), ohne = JSON.stringify(A.vertragDok(A.leseVertrag({ ...grund(1, []), firma: { name: "Muster" } }), null, undefined));
    pruefe("W2 ohne Adresse der Datenschutzhinweise endet der Satz sauber", /Mehr dazu: www\.example\.org\/ds/.test(ds) && !/Mehr dazu/.test(ohne));
    const lang = Buffer.from(baueDokument(A.vertragDok(grund(1, [], { schueler: { vorname: "Maximiliane-Alexandra Konstantina Friederike Elisabeth Anna", nachname: "von und zu Musterhausen-Beispielstadt am See im Tal", geburtsdatum: "2001-01-01", strasse: "W 1", plz: "12345", ort: "O", telefon: "1" } }), null, undefined))).toString("latin1");
    pruefe("W3 sehr langer Name im Fuß wird gekürzt", /Ausbildungsvertrag [^)]*\.\.\.\)/.test(lang));
  }
  { // ---------- Fehlt etwas in den Einstellungen: dorthin springen, Eingaben sind gespeichert. Altvertrag neutral. Gültiger Vertrag bleibt neben dem neuen sichtbar.
    const { page, ctx, konsole } = await start({ hash: "#akte?id=s2&reiter=vertrag" }); await page.waitForSelector("[data-av-machen]"); await page.evaluate(() => { window.__FAKE.tabellen.fahrschule_briefkopf[0].strasse = ""; });
    pruefe("W4 Vertrag von früher: neutral statt rot", /Vertrag vom \d\d\.\d\d\.\d{4}, nicht im Kompass gemacht/.test(await page.innerText(".av-seite")) && await page.locator(".av-seite .status-punkt.rot").count() === 0);
    await vertragAuf(page); await dlg(page).locator("[name=geburtsort]").fill("Musterdorf"); await dlg(page).locator("[data-av-feld='thema:vertrag']").first().click();
    await page.waitForSelector("form[data-av-bk]"); await page.waitForTimeout(900);
    pruefe("W5 „Es fehlt noch“ führt in die Einstellungen, Eingaben sind gespeichert", /thema=vertrag/.test(page.url()) && await page.locator("form[data-av-bk]").count() === 1 && await db(page, () => window.__FAKE.tabellen.schueler_vertragsdaten.some((d) => d.schueler_id === "s2" && d.geburtsort === "Musterdorf")), page.url());
    await page.evaluate(() => { const f = { schueler_id: "s2", fahrschule_id: S.fsId, weg: "papier", fassung: "x", bearbeiter: "" }; window.__FAKE.tabellen.ausbildungsvertraege.push({ ...f, id: "g1", status: "unterschrieben", vertrag_am: "2026-07-01", unterschrieben_am: "2026-07-02", erstellt_am: "2026-07-01T08:00:00Z" }, { ...f, id: "g2", status: "gedruckt", vertrag_am: "2026-12-01", unterschrieben_am: null, erstellt_am: "2026-12-01T08:00:00Z" }); location.hash = "#akte?id=s2&reiter=vertrag"; });
    await page.waitForSelector(".av-seite"); await page.evaluate(() => { delete BVertrag._test.V.liste.s2; zeichne(); }); await page.waitForSelector(".av-gilt");
    pruefe("W6 neuer gedruckter Vertrag: der gültige steht weiter da, mit Drucken und Führerscheinstelle", /Bis dahin gilt der Vertrag vom 01\.07\.2026/.test(await page.innerText(".av-gilt")) && await page.locator('.av-gilt [data-av-druck="g1"]').count() === 1 && await page.locator('.av-gilt [data-av-amt="g1"]').count() === 1 && await page.locator("[data-av-amt]").count() === 1);
    pruefe("W7 keine Fehler in der Konsole", !konsole.length, konsole.join(" | ")); await ctx.close();
  }
  { // ---------- Preisliste unvollständig, langsames Netz, Doppeltipp, zwei Personen
    const { page, ctx, konsole } = await start({ hash: "#akte?id=s1&reiter=vertrag" }); await page.waitForSelector("[data-av-machen]");
    await page.evaluate(() => { const k = document.querySelector("[data-av-machen]"); k.click(); k.click(); }); await dlg(page).first().waitFor(); await page.waitForTimeout(300);
    pruefe("X1 Doppeltipp öffnet nur ein Fenster", await dlg(page).count() === 1); await dlg(page).locator("[name=av_weg][value=papier]").check();
    await dlg(page).locator("[name=geburtsdatum]").fill("2001-04-12");
    await page.evaluate(() => { const f = window.__FAKE.functions["public-anmeldung"]; window.__FAKE.functions["public-anmeldung"] = (b) => new Promise((gut) => { window.__weiter = () => gut(f(b)); }); });
    const [neu] = await Promise.all([ctx.waitForEvent("page"), dlg(page).locator("button[value=ok]").click()]); await page.bringToFront(); await page.waitForFunction(() => window.__weiter);
    await page.keyboard.press("Escape"); await page.evaluate(() => history.back()); await page.waitForTimeout(500);
    pruefe("X2 während des Druckens: Knöpfe gesperrt, Esc und Zurück schließen nicht", await dlg(page).count() === 1 && /Wird erstellt/.test(await dlg(page).locator("button[value=ok]").innerText()) && await dlg(page).locator("header button, footer button").evaluateAll((l) => l.every((k) => k.disabled)));
    await page.evaluate(() => window.__weiter()); await warteAufDruck(page); await neu.close();
    pruefe("X3 danach genau ein Vertrag, Fenster zu", await db(page, () => window.__FAKE.tabellen.ausbildungsvertraege.length) === 1);
    // eine Absprache, die inzwischen jemand anderes gespeichert hat (und die schon im Hintergrund geladen wurde), wird nicht überschrieben
    await page.waitForSelector("[data-av-reakt]"); await page.waitForTimeout(300); await page.click("[data-av-reakt]"); const rk = page.locator("dialog[open]"); await rk.waitFor();
    await page.evaluate(() => { const z = window.__FAKE.tabellen.schueler_vertragsdaten.find((v) => v.schueler_id === "s1"); Object.assign(z, { reakt_cent: 5000, reakt_am: "2026-01-02", reakt_mit: "Chef" }); S.vertragsdaten = JSON.parse(JSON.stringify(window.__FAKE.tabellen.schueler_vertragsdaten)); });
    await rk.locator("[name=betrag]").fill("100,00"); await rk.locator("[name=mit]").fill("Schüler"); await rk.locator("button[value=ok]").click();
    await page.waitForFunction(() => /Jemand anderes hat/.test(document.body.innerText));
    pruefe("X4 Absprache einer zweiten Person wird nicht überschrieben", await db(page, () => window.__FAKE.tabellen.schueler_vertragsdaten[0].reakt_cent) === 5000);
    pruefe("X5 keine Fehler in der Konsole", !konsole.length, konsole.join(" | ")); await ctx.close();
  }
  { // ---------- Klasse ohne eigene Preise: nie ein Vertrag mit falschem Grundbetrag oder ohne Fahrstunde. Quer und mit offener Tastatur ist Platz.
    const { page, ctx } = await start({ hash: "#akte?id=s1&reiter=vertrag" }); await page.waitForSelector("[data-av-machen]");
    await page.evaluate(() => { const x = S.schueler.find((q) => q.id === "s1"); x.klasse = "B197"; if (x.ausbildung) x.ausbildung.form = "B197"; });
    await vertragAuf(page); await dlg(page).locator("[name=geburtsdatum]").fill("2001-04-12");
    const klasse = await dlg(page).locator(".av-preis b").innerText(), f1 = await dlg(page).locator("[data-av-feld]").allInnerTexts();
    pruefe("Y1 B197 ohne eigene Preise: Preise und Grundbetrag fehlen, „Umschreibung“ ist nicht vorgewählt", /B197/.test(klasse) && f1.join("|") === "Preise für diese Klasse oder ein Paket|Grundbetrag" && await dlg(page).locator("[name=grund]").inputValue() === "" && await dlg(page).locator("button[value=ok]").isDisabled(), klasse + " " + f1.join("|"));
    await dlg(page).locator("[name=grund]").selectOption("ohne");
    pruefe("Y2 „Ohne Grundbetrag“ ist eine bewusste Wahl", (await dlg(page).locator("[data-av-feld]").allInnerTexts()).join() === "Preise für diese Klasse oder ein Paket");
    const platz = []; for (const [b, h] of [[360, 360], [740, 360]]) { await page.setViewportSize({ width: b, height: h }); await page.waitForTimeout(200); platz.push(await page.evaluate(() => { const f = document.querySelector("dialog.av-dialog .dialog-form"); f.scrollTop = 0; const k = document.querySelector("dialog.av-dialog button[value=ok]"); const hoehe = f.clientHeight; k.scrollIntoView(); const r = k.getBoundingClientRect(); return hoehe >= innerHeight * 0.85 && r.bottom <= innerHeight && f.scrollHeight > f.clientHeight; })); if (BILDER) await page.screenshot({ path: join(BILDER, `flach-${b}.png`) }); }
    pruefe("Y3 flacher Bildschirm: das ganze Fenster rollt, „Vertrag drucken“ ist erreichbar", platz.every(Boolean), platz.join());
    await ctx.close();
  }
  { // ---------- Einstellungen: zweiter PC, Führerscheinstelle ohne Namen
    const { page, ctx, konsole } = await start({ hash: "#einstellungen?thema=vertrag" }); await page.waitForSelector("form[data-av-bk]"); const B0 = () => window.__FAKE.tabellen.fahrschule_briefkopf[0];
    const anzahl = (await db(page, B0)).behoerden.length;
    await page.click("[data-av-bhneu]"); await page.locator("[data-av-bh]").last().locator("[data-bh=plz]").fill("99999"); await page.click("form[data-av-bk] button[type=submit]");
    await page.waitForFunction(() => /Namen der Führerscheinstelle/.test(document.body.innerText));
    pruefe("Z1 Führerscheinstelle ohne Namen wird nicht still verworfen", (await db(page, B0)).behoerden.length === anzahl && await page.locator("[data-av-bh]").count() === anzahl + 1);
    await page.locator("[data-av-bhweg]").last().click();
    await page.fill("form[data-av-bk] [name=telefon]", "0999 1"); await page.evaluate(() => { Object.assign(window.__FAKE.tabellen.fahrschule_briefkopf[0], { email: "neu@example.org", geaendert_am: "2099-01-01T00:00:00Z" }); });
    await page.click("form[data-av-bk] button[type=submit]"); await page.waitForFunction(() => /Der neue Stand ist geladen/.test(document.body.innerText));
    pruefe("Z2 zweiter PC: fremde Änderung ist geladen, die eigene steht noch da, gespeichert ist noch nichts", await page.inputValue("form[data-av-bk] [name=email]") === "neu@example.org" && await page.inputValue("form[data-av-bk] [name=telefon]") === "0999 1" && (await db(page, B0)).telefon === "01234 567");
    await page.click("form[data-av-bk] button[type=submit]"); await page.waitForFunction(() => window.__FAKE.tabellen.fahrschule_briefkopf[0].telefon === "0999 1");
    pruefe("Z3 beim zweiten Speichern ist beides da", (await db(page, B0)).email === "neu@example.org"); pruefe("Z4 keine Fehler in der Konsole", !konsole.length, konsole.join(" | ")); await ctx.close();
  }
  { // ---------- Zusammenspiel mit der Akte: Betrag zum Vertragsdatum, spätere Absprache, geänderter Name, Vertrag bei den Dokumenten, Ladefehler
    const { page, ctx, konsole } = await start({ hash: "#akte?id=s2&reiter=vertrag" }); await page.waitForSelector("[data-av-machen]"); const V2 = () => window.__FAKE.tabellen.schueler_vertragsdaten.find((v) => v.schueler_id === "s2");
    const akte = await page.evaluate(() => { const alt = S.preise.find((r) => r.art === "reaktivierung"); alt.betrag_cent = 20000; S.preise.push(Object.assign({}, alt, { id: "p13b", betrag_cent: 24000, gueltig_ab: "2026-10-01" })); zeichne(); return document.querySelector(".av-seite").innerText; });
    await vertragAuf(page); await dlg(page).waitFor(); const b1 = await dlg(page).locator("[name=reakt]").inputValue();
    await dlg(page).locator("[name=datum]").fill(HEUTE); await dlg(page).locator("[name=datum]").dispatchEvent("change"); const b2 = await dlg(page).locator("[name=reakt]").inputValue();
    await dlg(page).locator("[name=reakt]").fill("99,00"); await dlg(page).locator("[name=datum]").fill("2026-07-01"); await dlg(page).locator("[name=datum]").dispatchEvent("change");
    pruefe("U1 Reaktivierung im Fenster wie in der Akte: Preis vom Vertragsdatum, folgt dem Datum, Eingetipptes bleibt", /200,00.*Preisliste/s.test(akte) && b1 === "200,00" && b2 === "240,00" && await dlg(page).locator("[name=reakt]").inputValue() === "99,00", [b1, b2].join());
    await dlg(page).locator("[name=reakt]").fill("240,00"); await dlg(page).locator("[name=eltern1]").fill("Pat Jung");
    const [neu] = await Promise.all([ctx.waitForEvent("page"), dlg(page).locator("button[value=ok]").click()]); await warteAufDruck(page); await neu.close(); await page.waitForSelector("[data-av-unterschrieben]"); await page.waitForTimeout(300);
    await page.click("[data-av-reakt]"); const rk = page.locator("dialog[open]"); await rk.waitFor(); await rk.locator("[name=betrag]").fill("99,00"); await rk.locator("[name=mit]").fill("Mutter"); await rk.locator("button[value=ok]").click(); await page.waitForFunction(() => !document.querySelector("dialog[open]")); await page.waitForTimeout(300);
    await page.click("[data-av-unterschrieben]"); await page.locator("dialog[open] button[value=ok]").click(); await page.waitForFunction(() => /spätere Absprache/.test(document.body.innerText));
    pruefe("U2 Absprache nach dem Drucken bleibt beim Unterschreiben stehen", (await db(page, V2)).reakt_cent === 9900 && (await db(page, V2)).reakt_mit === "Mutter");
    await page.evaluate(() => { const x = S.schueler.find((q) => q.id === "s2"); x.name = "Kim Neu"; x.ausbildung = Object.assign({}, x.ausbildung, { geburtsdatum: "2008-03-03" }); zeichne(); });
    await vertragAuf(page); await dlg(page).waitFor(); const vonSelbst = await dlg(page).locator("[name=geburtsdatum]").inputValue();
    pruefe("U3a Unverändertes Geburtsdatum aus der App wird nicht kopiert: eine Berichtigung kommt von selbst im Vertrag an", !(await db(page, V2)).geburtsdatum && vonSelbst === "2008-03-03", vonSelbst);
    await dlg(page).locator("button[value=abbruch], button[value=cancel], .dlg-zu, footer button:not([value=ok])").first().click(); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
    await page.evaluate(() => { for (const t of [S.vertragsdaten, window.__FAKE.tabellen.schueler_vertragsdaten]) t.find((d) => d.schueler_id === "s2").geburtsdatum = "2008-01-01"; }); // im Büro einmal anders eingetippt
    await vertragAuf(page); await dlg(page).waitFor(); const hin = await dlg(page).locator("[data-av-anders]").innerText(), vorName = await dlg(page).locator("[name=nachname]").inputValue();
    if (BILDER) await page.screenshot({ path: join(BILDER, "akte-anders.png") });
    await dlg(page).locator("[data-av-ausakte]").click();
    pruefe("U3 Name oder Geburtsdatum in der Akte geändert: Hinweis und Übernehmen", /Kim Neu, geboren am 03.03.2008/.test(hin) && vorName === "Jung" && await dlg(page).locator("[name=nachname]").inputValue() === "Neu" && await dlg(page).locator("[name=geburtsdatum]").inputValue() === "2008-03-03" && await dlg(page).locator("[data-av-anders]").isHidden(), hin);
    pruefe("U4 keine Fehler in der Konsole", !konsole.length, konsole.join(" | ")); await ctx.close();
  }
  { // ---------- Vertrag liegt schon bei den Dokumenten (Online-Anmeldung, Scan)
    const { page, ctx } = await start({ hash: "#schueler" }); await page.waitForTimeout(300);
    await page.evaluate(() => { const T = window.__FAKE.tabellen; T.schueler_dokumente = (T.schueler_dokumente || []).concat({ id: "d9", fahrschule_id: S.fsId, schueler_id: "s1", art: "vertrag", dateiname: "x.pdf", mime: "application/pdf", groesse: 1, pfad: "x", erstellt_am: "2026-11-02T10:00:00Z", geloescht_am: null }); location.hash = "#akte?id=s1&reiter=vertrag"; });
    await page.waitForFunction(() => /liegt schon bei den Dokumenten/.test((document.querySelector(".av-seite") || {}).innerText || ""), null, { timeout: 8000 });
    pruefe("U5 Vertrag bei den Dokumenten: kein „Noch kein Vertrag“, kein hervorgehobener Knopf", !/Noch kein Vertrag/.test(await page.innerText(".av-seite")) && await page.locator(".av-seite .knopf.haupt").count() === 0 && await page.locator('.av-seite a[href*="dokumente"]').count() === 1);
    const lade = await page.evaluate(async () => { S.vertragsdaten = null; window.__FAKE.fehler = { schueler_vertragsdaten: "Failed to fetch" }; await ladeDaten(); const t = document.getElementById("toast").textContent, f = S.vertragsdaten; window.__FAKE.fehler = {}; await ladeDaten(); return [t, f, Array.isArray(S.vertragsdaten)]; });
    pruefe("U6 Laden der Absprachen scheitert: Meldung statt stiller Preisliste, danach wieder da", /Vertragsdaten konnten nicht geladen werden/.test(lade[0]) && lade[1] === null && lade[2], JSON.stringify(lade)); await ctx.close();
  }
  { // ---------- alte Datenbank: kein Reiter, alles andere wie bisher
    const { page, ctx } = await start({ hash: "#akte?id=s1", vorbereiten: function (F) { F.fehler = { schueler_vertragsdaten: "Could not find the table 'public.schueler_vertragsdaten' in the schema cache" }; } }); await page.waitForSelector(".akte-tabs");
    pruefe("D1 Tabelle fehlt: kein Reiter „Vertrag“", await page.locator('[data-akte-reiter="vertrag"]').count() === 0 && await page.locator('[data-akte-reiter="dokumente"]').count() === 1); await ctx.close();
  }
} catch (e) { schlecht++; console.log("FEHLER  Abbruch: " + (e && e.stack || e)); }
await browser.close(); server_.close();
console.log(`\n${ok} ok, ${schlecht} Fehler`);
process.exit(schlecht ? 1 : 0);
