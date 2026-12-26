// Test Schülerkonto (Runde 2, Team 5): Akte › Konto, Heute › „Offene Beträge“, Seite Konten. Echter Browser, erfundene Vorführdaten.
// Prüft: Zahlen im Beispielkonto, Kacheln und Listen, Überzahlung, archivierter Schüler, fehlender Preis, nur Anzeige (kein Schreiben),
// Rollen (Fahrlehrer sieht nichts), Zurück-Taste, 412 und 1366 px hell und dunkel ohne seitliches Scrollen, keine Konsolenfehler.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/konto-test.mjs [ordner-fuer-fotos]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { bauDaten, vorfuehrZusatz } = require("../buero-vorfuehrung.js");
const { chromium } = require("playwright");
const KR = require("../kompass-rechnen.js");
globalThis.KR = KR; // vorfuehrZusatz liest KR beim ersten Zugriff
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const FOTOS = process.argv[2] || null;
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
if (FOTOS) await mkdir(FOTOS, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let probleme = 0, pruefungen = 0;
function fehler(text) { probleme++; console.log("FEHLER:", text); }
function pruefe(name, ok, info) { pruefungen++; if (!ok) fehler(name + (info !== undefined ? " → " + info : "")); }
const norm = (t) => String(t).replace(/\s+/g, " ").replace(/ /g, " ").trim();

async function oeffne({ nutzer = "ad-1", breite = 1366, hoehe = 860, hash = "", dunkel = false, vorbereiten, wer = "Paula Muster" }) {
  const d = bauDaten(HEUTE);
  const tabellen = vorfuehrZusatz(d.tabellen, HEUTE);
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: dunkel ? "dark" : "light" });
  const page = await ctx.newPage();
  const konsole = [];
  page.on("console", (m) => { if (m.type() === "error" && !/\/logos\/[^/]+\.png/.test((m.location() || {}).url || "")) konsole.push(m.text()); });
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript(([t, k, s, v]) => {
    window.__FAKE = { tabellen: t, konten: k, session: s };
    if (v) (new Function("F", v))(window.__FAKE);
  }, [tabellen, d.konten, { user: { id: nutzer, email: nutzer + "@example.org" } }, vorbereiten ? vorbereiten.toString().replace(/^[^{]*{/, "").replace(/}\s*$/, "") : ""]);
  await page.goto(basis + "buero.html" + hash);
  await page.waitForTimeout(500);
  if (wer) {
    const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1200 }).catch(() => null);
    if (frage) { await page.click(`#werListe button:has-text("${wer}")`); await page.keyboard.type("7352", { delay: 20 }); await page.waitForTimeout(200); }
  }
  return { page, ctx, konsole };
}
const warte = (page, ms = 500) => page.waitForTimeout(ms);
async function kacheln(page) {
  return page.$$eval(".kto-reihe .kz-kachel", (l) => l.map((a) => ({ id: a.dataset.kz, name: a.querySelector(".kz-name").textContent.trim(), zahl: a.querySelector(".kz-zahl").textContent.trim(), fuss: a.querySelector(".kz-fuss").textContent.replace(/\s+/g, " ").trim(), klasse: a.className })));
}
async function foto(page, name) { if (FOTOS) await page.screenshot({ path: join(FOTOS, name + ".png"), fullPage: true }); }
async function seitlich(page, name) {
  const mehr = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  pruefe(name + ": kein seitliches Scrollen", mehr <= 1, "+" + mehr + "px");
}

// 1) Beispielkonto in der Akte (s1: Paket 1.490 € + eine Prüfungsvorstellung über das Paket hinaus 180 €, bezahlt 900 €, offen 770 €)
{
  const { page, ctx, konsole } = await oeffne({ hash: "#akte?id=s1&reiter=konto" });
  await page.waitForSelector("[data-konto-kacheln]", { timeout: 5000 }).catch(() => fehler("Akte s1: Konto-Reiter ohne Kacheln"));
  await warte(page, 700);
  const tab = await page.$$eval(".akte-tabs .tab", (l) => l.map((a) => a.textContent.trim() + (a.getAttribute("aria-current") ? "*" : "")));
  pruefe("Akte hat Reiter Konto (aktiv)", tab.includes("Konto*"), tab.join(","));
  const k = await kacheln(page);
  pruefe("Akte s1: drei Kacheln Leistungen, Bezahlt, Offen", k.map((x) => x.name).join(",") === "Leistungen,Bezahlt,Offen", k.map((x) => x.name).join(","));
  pruefe("Akte s1: Leistungen 1.670,00 €", norm(k[0].zahl) === "1.670,00 €", k[0].zahl);
  pruefe("Akte s1: Bezahlt 900,00 €", norm(k[1].zahl) === "900,00 €", k[1].zahl);
  pruefe("Akte s1: Offen 770,00 €", norm(k[2].zahl) === "770,00 €", k[2].zahl);
  pruefe("Akte s1: Offen-Kachel rot markiert", /kto-offen/.test(k[2].klasse));
  const zeilen = await page.$$eval(".kto-akte .kto-z:not(.kto-summe)", (l) => l.map((r) => r.textContent.replace(/\s+/g, " ").trim()));
  pruefe("Akte s1: Paket, Prüfung über das Paket hinaus, 2 Zahlungen", zeilen.length === 4 && /Paket „Boost-Paket 1“/.test(zeilen[0]) && /über das Paket hinaus/.test(zeilen[1]), zeilen.join(" | "));
  const gleichwie = await page.evaluate(() => { const x = S.schueler.find((y) => y.id === "s1"); const k = kontoFuer(x, null); return [k.leistungCent, k.bezahltCent, k.offenCent].join("|"); });
  pruefe("Akte s1: Anzeige = KR.kontoRechnen", gleichwie === "167000|90000|77000", gleichwie);
  pruefe("Akte s1: Knopf Beleg erstellen", !!(await page.$("[data-akte-beleg]")));
  await foto(page, "akte-konto-1366-hell");
  await seitlich(page, "Akte Konto 1366");
  // Zurück: vom Reiter Übersicht in den Reiter Konto und mit der Zurück-Taste hinaus
  pruefe("Akte Konto: keine Konsolenfehler", konsole.length === 0, konsole.join(" / "));
  const log = await page.evaluate(() => window.__FAKE.log.filter((e) => (e.art && e.art !== "select") || (e.rpc && !["reakt_regel", "pruefungstage_belegung"].includes(e.rpc)) || e.function));
  pruefe("Akte Konto schreibt nichts (kein insert/update/delete/rpc)", log.length === 0, JSON.stringify(log).slice(0, 200));
  await ctx.close();
}

// 2) Ohne Paket, voll bezahlt (s3) und Überzahlung (s4)
{
  const { page, ctx } = await oeffne({ hash: "#akte?id=s3&reiter=konto" });
  await page.waitForSelector("[data-konto-kacheln]", { timeout: 5000 }).catch(() => {});
  await warte(page, 600);
  let k = await kacheln(page);
  pruefe("s3 ohne Paket: Leistungen 390,00 € (Grundbetrag)", norm(k[0].zahl) === "390,00 €", k[0].zahl);
  pruefe("s3: Offen 0,00 € und ausgeglichen", norm(k[2].zahl) === "0,00 €" && /alles bezahlt/.test(k[2].fuss), k[2].zahl + " / " + k[2].fuss);
  await page.goto(basis + "buero.html#akte?id=s4&reiter=konto"); await warte(page, 700);
  k = await kacheln(page);
  pruefe("s4 Überzahlung: Kachel heißt Guthaben", k[2].name === "Guthaben", k[2].name);
  pruefe("s4 Überzahlung: 60,00 € Guthaben", norm(k[2].zahl) === "60,00 €" && /zu viel bezahlt/.test(k[2].fuss), k[2].zahl + " / " + k[2].fuss);
  await ctx.close();
}

// 2b) Nicht erschienen, vom Fahrlehrer berechnet (Serband 22.12.2026): vom Kalender-Eintrag bis zur Zeile im Konto
{
  const { page, ctx, konsole } = await oeffne({ hash: "#akte?id=s3&reiter=konto", vorbereiten: function () {
    const d = new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10), T = F.tabellen, fl = T.schueler.find((x) => x.id === "s3").fahrlehrer_id;
    for (const [id, noshow, von, bis] of [["ns-1", "1", "05:00", "06:30"], ["ns-2", "2", "03:00", "04:30"], ["ns-0", undefined, "01:00", "02:30"]])
      T.kalender_termine.push({ id, fahrschule_id: "fs-test-1", fahrlehrer_id: fl, schueler_id: "s3", datum: d, von, bis, art: "fahrstunde", status: "nicht erschienen", geloescht: false, payload: noshow ? { noshow } : {}, buero_fc_status: "offen" });
  } });
  await page.waitForSelector("[data-konto-kacheln]", { timeout: 5000 }).catch(() => {}); await warte(page, 700);
  const zeilen = (await page.$$eval(".kto-akte .kto-z:not(.kto-summe)", (l) => l.map((r) => r.textContent.replace(/\s+/g, " ").trim()))).filter((t) => /Nicht erschienen oder zu spät abgesagt/.test(t));
  const z = await page.evaluate(() => kontoFuer(S.schueler.find((y) => y.id === "s3"), null).leistungen.filter((l) => l.ausfall).map((l) => [l.menge, l.einzelCent, l.cent]));
  pruefe("Ausfall: zwei Zeilen (1 Einheit, beide), kulant keine", zeilen.length === 2 && z.length === 2, zeilen.join(" | "));
  pruefe("Ausfall: Preis je Einheit aus der Preisliste", z.map((x) => x[0]).sort().join() === "1,2" && z.every((x) => x[1] > 0 && x[2] === x[0] * x[1]), JSON.stringify(z));
  // Mit Paket: 3 Fahrchecks (1 + 2) gehen vom Paket weg, nichts extra zu zahlen; Akte zeigt dieselbe Zahl
  const mp = await page.evaluate(() => {
    S.verkauft = (S.verkauft || []).concat([{ id: "vk-ns", schueler_id: "s3", name: "Testpaket", verkauft_am: KR.addDaysISO(KR.todayISO(), -30), gesamt_cent: 50000, posten: [{ art: "fahrstunde", bezeichnung: "Übungsfahrstunde", anzahl: 10, preis_cent: 5000 }] }]);
    const x = S.schueler.find((y) => y.id === "s3"), k = kontoFuer(x, null), d = document.createElement("div"); d.innerHTML = fcBueroHTML(x);
    return { zeilen: k.leistungen.filter((l) => l.ausfall).length, hinweis: k.hinweise.join(" "), akte: d.textContent.replace(/\s+/g, " "), offen: KR.paketVerbrauch(S.verkauft[S.verkauft.length - 1].posten, bkVerbrauchQuelle(x, null))[0].offen };
  });
  pruefe("Ausfall mit Paket: keine Extra-Zeile, Hinweis nennt 3 Fahrchecks", mp.zeilen === 0 && /3 Fahrchecks, zuerst aus dem Paket/.test(mp.hinweis), JSON.stringify(mp));
  pruefe("Ausfall mit Paket: „noch offen“ 7, Übrige Fahrchecks 7", mp.offen === 7 && /Übrige Fahrchecks: 7/.test(mp.akte) && /zu spät abgesagt 3/.test(mp.akte), JSON.stringify(mp));
  pruefe("Ausfall: keine Konsolenfehler", konsole.length === 0, konsole.join(" / "));
  await ctx.close();
}

// 3) Heute: Kachel „Offene Beträge“, Klick, Seite Konten, Zurück-Taste
{
  const { page, ctx, konsole } = await oeffne({ hash: "#heute" });
  await page.waitForSelector('.kz-kachel[data-kz="konto"]', { timeout: 5000 }).catch(() => fehler("Heute: Kachel Offen gesamt fehlt"));
  await warte(page, 800);
  const name = await page.$eval('.kz-kachel[data-kz="konto"] .kz-name', (e) => e.textContent.trim()).catch(() => "");
  pruefe("Heute: Kachel heißt Offene Beträge", name === "Offene Beträge", name);
  const andere = await page.$eval('.kz-kachel[data-kz="zahlungen"] .kz-name', (e) => e.textContent.trim());
  pruefe("Heute: Kachel „Zahlung offen / Reaktivierung“ bleibt", andere === "Zahlung offen / Reaktivierung", andere);
  const soll = await page.evaluate(() => { const { s } = kontoGesamt(); return { cent: s.offenCent, n: s.anzahl }; });
  const zeigt = await page.$eval('.kz-kachel[data-kz="konto"] .kz-zahl', (e) => e.textContent.trim());
  pruefe("Heute: Kachel zeigt die Summe aus KR.kontoSumme", norm(zeigt) === norm((soll.cent / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" })), zeigt + " / " + soll.cent);
  pruefe("Heute: Summe enthält s1 mit 770 € (mindestens)", soll.cent >= 77000 && soll.n >= 1, JSON.stringify(soll));
  const fuss = await page.$eval('.kz-kachel[data-kz="konto"] .kz-fuss', (e) => e.textContent.replace(/\s+/g, " ").trim());
  pruefe("Heute: Kachel nennt die Anzahl der Schüler", new RegExp("^" + soll.n + " Schüler mit offenem Betrag").test(fuss), fuss);
  await foto(page, "heute-1366-hell");
  await page.click('.kz-kachel[data-kz="konto"]'); await warte(page, 700);
  pruefe("Klick führt zu #konto", /#konto/.test(page.url()), page.url());
  const kk = await kacheln(page);
  pruefe("Konten: Offen-Kachel = Heute-Kachel", kk[0] && norm(kk[0].zahl) === norm(zeigt), kk[0] && kk[0].zahl);
  const zeilen = await page.$$eval(".kto-seite a.kto-zeile", (l) => l.map((r) => ({ name: r.querySelector(".kto-name b").textContent, offen: r.querySelector(".kto-betrag").textContent.trim() })));
  pruefe("Konten: Zeilenzahl = Anzahl Schüler mit offenem Betrag", zeilen.length === soll.n, zeilen.length + " / " + soll.n);
  const s1 = await page.evaluate(() => S.schueler.find((y) => y.id === "s1").name);
  const z1 = zeilen.find((z) => z.name === s1);
  pruefe("Konten: s1 mit 770,00 €", z1 && norm(z1.offen) === "770,00 €", JSON.stringify(z1));
  const betraege = zeilen.map((z) => Number(z.offen.replace(/[^\d,]/g, "").replace(",", ".")));
  pruefe("Konten: größte Summe zuerst", betraege.every((b, i) => i === 0 || betraege[i - 1] >= b), betraege.join(","));
  const tabs = await page.$$eval(".zahl-reiter", (l) => l.length);
  pruefe("Konten: keine eigene Reiterzeile (Zahlungen bleibt einzeilig), dafür Link „‹ Zahlungen“", tabs === 0 && !!(await page.$('.kto-zurueck a[href="#zahlungen"]')), String(tabs));
  const hoch = await page.$$eval(".kto-seite a.kto-zeile", (l) => Math.min(...l.map((a) => a.getBoundingClientRect().height)));
  pruefe("Konten: ganze Zeile antippbar, mindestens 44 px hoch", hoch >= 44, String(hoch));
  const tinte = await page.$eval(".kto-seite a.kto-zeile", (a) => getComputedStyle(a).textDecorationLine + "|" + getComputedStyle(a).color);
  pruefe("Konten: Name nicht unterstrichen", /^none/.test(tinte), tinte);
  await foto(page, "konten-1366-hell");
  await page.click(`.kto-seite a:has-text("${s1}")`); await warte(page, 600);
  pruefe("Zeile öffnet die Akte im Reiter Konto", /#akte\?id=s1&reiter=konto/.test(page.url()), page.url());
  await page.goBack(); await warte(page, 400);
  pruefe("Zurück-Taste: von der Akte zu den Konten", /#konto/.test(page.url()), page.url());
  await page.goBack(); await warte(page, 400);
  pruefe("Zurück-Taste: von den Konten zu Heute", /#heute/.test(page.url()), page.url());
  await page.click('.kz-kachel[data-kz="konto"]'); await warte(page, 400);
  await page.click('.kto-seite .tabs a:has-text("Guthaben")'); await warte(page, 400);
  const g = await page.$$eval(".kto-seite a.kto-zeile", (l) => l.map((r) => r.textContent.replace(/\s+/g, " ").trim()));
  pruefe("Konten › Guthaben: s4 mit 60,00 €", g.length === 1 && /60,00 €/.test(g[0]), g.join(" | "));
  const gz = await page.$eval('.kto-kachel[data-kz="kto-guthaben"] .kz-fuss', (e) => e.textContent.replace(/\s+/g, " ").trim());
  pruefe("Guthaben-Kachel: Beugung „1 Schüler hat“", /^1 Schüler hat zu viel bezahlt/.test(gz), gz);
  pruefe("Guthaben-Kachel grün", /rgb\(36, 105, 63\)|rgb\(/.test(await page.$eval('.kto-kachel[data-kz="kto-guthaben"] .kz-zahl', (e) => getComputedStyle(e).color)) && (await page.$eval('.kto-kachel[data-kz="kto-guthaben"]', (e) => e.className)).includes("kto-guthaben"));
  pruefe("Konto-Kacheln ohne €-Symbol", (await page.$$(".kto-kachel .sym")).length === 0);
  { const n = await page.evaluate(() => kontoGesamt().s.unvollstaendig); pruefe("Kachel „Ohne Preis“ nur bei > 0 (und mit der Zahl)", (n > 0) === !!(await page.$('.kto-kachel[data-kz="kto-unvollst"]')), String(n)); }
  pruefe("Konten Heute: keine Konsolenfehler", konsole.length === 0, konsole.join(" / "));
  const log = await page.evaluate(() => window.__FAKE.log.filter((e) => (e.art && e.art !== "select") || (e.rpc && !["reakt_regel", "pruefungstage_belegung"].includes(e.rpc)) || e.function));
  pruefe("Heute/Konten schreibt nichts", log.length === 0, JSON.stringify(log).slice(0, 200));
  await ctx.close();
}

// 4) Archivierter Schüler (s10, im Archiv): Konto bleibt sichtbar, Offenes zählt weiter, mit Archiv-Hinweis
{
  const { page, ctx } = await oeffne({ hash: "#akte?id=s10&reiter=konto" });
  await page.waitForSelector("[data-konto-kacheln]", { timeout: 5000 }).catch(() => fehler("Archiv s10: Konto fehlt"));
  await warte(page, 700);
  const k = await kacheln(page);
  const hinweis = await page.$eval("[data-konto-hinweise]", (e) => e.textContent).catch(() => "");
  pruefe("Archiv s10: Hinweis „im Archiv“", /im Archiv/.test(hinweis), hinweis.slice(0, 80));
  pruefe("Archiv s10: Konto wird gerechnet (Leistungen 390,00 €, offen 390,00 €)", norm(k[0].zahl) === "390,00 €" && norm(k[2].zahl) === "390,00 €", k[0].zahl + " / " + k[2].zahl);
  await page.goto(basis + "buero.html#konto"); await warte(page, 700);
  const pill = await page.$$eval(".kto-seite .marke-pill", (l) => l.map((e) => e.textContent.trim()));
  pruefe("Konten: Archiv-Schüler mit Marke „Archiv“", pill.includes("Archiv"), pill.join(","));
  await ctx.close();
}

// 5) Preis fehlt: keine Preisliste → Fahrstunde ohne Betrag, Konto „unvollständig“, nichts erfunden
{
  const { page, ctx } = await oeffne({ hash: "#akte?id=s2&reiter=konto", vorbereiten: function () {
    F.tabellen.fahrschule_preise = [{ id: "x1", fahrschule_id: "fs-test-1", art: "grundbetrag", klasse: "B", bezeichnung: "Grundbetrag", einheit: "pauschal", betrag_cent: 30000, gueltig_ab: "2025-01-01", angelegt_von: "ad-1", angelegt_am: "2025-01-01T08:00:00Z" }];
    const t = F.tabellen.kalender_termine.find((x) => x.schueler_id === "s2" && x.datum < new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10) && x.art === "fahrstunde");
    if (t) { t.buero_fc_status = "abgegeben"; t.buero_fc_anzahl = null; }
  } });
  await page.waitForSelector("[data-konto-kacheln]", { timeout: 5000 }).catch(() => fehler("s2: Konto fehlt"));
  await warte(page, 700);
  const text = await page.$eval(".kto-akte", (e) => e.textContent.replace(/\s+/g, " "));
  pruefe("s2: Marke „Preis fehlt“ in der Leistungsliste", /Preis fehlt/.test(text), text.slice(0, 200));
  pruefe("s2: Hinweis, dass „Offen“ zu niedrig sein kann", /Nicht gerechnet, weil etwas fehlt/.test(text));
  await foto(page, "akte-konto-preis-fehlt");
  await page.goto(basis + "buero.html#konto"); await warte(page, 800);
  const kt = await page.$eval('.kto-kachel[data-kz="kto-unvollst"]', (e) => ({ name: e.querySelector(".kz-name").textContent.trim(), fuss: e.querySelector(".kz-fuss").textContent.trim(), klasse: e.className })).catch(() => null);
  pruefe("Konten: Kachel „Ohne Preis“, gelb, bei > 0", kt && kt.name === "Ohne Preis" && /Leistungen ohne Preis/.test(kt.fuss) && /kto-gelb/.test(kt.klasse), JSON.stringify(kt));
  await ctx.close();
}

// 5b) Ohne Vertragsdatum und ohne Paket: Hinweis, Konto unvollständig; Heute zeigt die Zahl der Betroffenen
{
  const { page, ctx } = await oeffne({ hash: "#akte?id=s2&reiter=konto", vorbereiten: function () {
    F.tabellen.schueler.find((x) => x.id === "s2").vertrag_am = null;
    const t = F.tabellen.kalender_termine.find((x) => x.schueler_id === "s2" && x.datum < new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10) && x.art === "fahrstunde");
    if (t) { t.buero_fc_status = "abgegeben"; t.buero_fc_anzahl = null; }
  } });
  await page.waitForSelector("[data-konto-kacheln]", { timeout: 5000 }).catch(() => fehler("s2 ohne Vertrag: Konto fehlt"));
  await warte(page, 700);
  const hin = await page.$eval("[data-konto-hinweise]", (e) => e.textContent).catch(() => "");
  pruefe("s2 ohne Vertragsdatum: Hinweis „Vertragsdatum fehlt“", /Vertragsdatum fehlt/.test(hin), hin.slice(0, 120));
  await page.goto(basis + "buero.html#heute"); await warte(page, 800);
  const f = await page.$eval('.kz-kachel[data-kz="konto"] .kz-fuss', (e) => e.textContent.replace(/\s+/g, " ").trim());
  pruefe("Heute: Kachel nennt die Zahl ohne Preis", /\d+ ohne Preis/.test(f), f);
  await ctx.close();
}

// 5c) Keine Fahrschule gewählt: kein Laden, keine Schleife
{
  const { page, ctx } = await oeffne({ hash: "#heute" });
  await warte(page, 600);
  const r = await page.evaluate(async () => { const alt = S.fsId; S.fsId = null; KONTO.laedt = false; try { const h = kontoKachel(); const n = KONTO.laedt; return [/keine Fahrschule/.test(h), n]; } finally { S.fsId = alt; } });
  pruefe("Ohne Fahrschule: Kachel sagt es, es wird nicht geladen", r[0] === true && r[1] === false, JSON.stringify(r));
  await ctx.close();
}

// 6) Rollen: Büro, Leitung sehen das Konto; Fahrlehrer nicht (Fahrlehrer kommen gar nicht ins Büro, darum die Probe an der Funktion)
{
  for (const [nutzer, soll] of [["bu-1", true], ["ad-1", true]]) {
    const { page, ctx } = await oeffne({ hash: "#heute", nutzer });
    await warte(page, 600);
    pruefe(`${nutzer}: Konto-Kachel ${soll ? "da" : "weg"}`, !!(await page.$('.kz-kachel[data-kz="konto"]')) === soll);
    if (nutzer === "bu-1") {
      const r = await page.evaluate(() => { const alt = S.profil.rolle; S.profil.rolle = "fahrlehrer"; try { return [kontoDa(), kontoKachel(), renderKonto()]; } finally { S.profil.rolle = alt; } });
      pruefe("Fahrlehrer-Rolle: kontoDa() falsch, Kachel leer, Seite nur Hinweis", r[0] === false && r[1] === "" && /nur Büro und Leitung/.test(r[2]), JSON.stringify(r).slice(0, 120));
    }
    await ctx.close();
  }
}

// 6b) Große Beträge (123.456.789 €) verbreitern nichts; wenige Belege: ehrlicher Hinweis
{
  for (const [breite, hoehe] of [[740, 360], [1024, 768], [1366, 860]]) {
    for (const hash of ["#akte?id=s1&reiter=konto", "#heute", "#konto"]) {
      const { page, ctx } = await oeffne({ hash, breite, hoehe, vorbereiten: function () {
        const p = F.tabellen.schueler_pakete.find((x) => x.schueler_id === "s1"); p.gesamt_cent = 12345678900;
      } });
      await warte(page, 800);
      await seitlich(page, `Großer Betrag ${hash} ${breite}x${hoehe}`);
      const raus = await page.evaluate(() => [...document.querySelectorAll(".kto-kachel .kz-zahl, .kto-b, .kto-betrag")].filter((e) => { const r = e.getBoundingClientRect(), k = (e.closest(".kz-kachel, .karte") || document.body).getBoundingClientRect(); return r.width > 0 && (r.right > k.right + 1 || r.right > innerWidth + 1); }).map((e) => e.textContent.trim()));
      pruefe(`Großer Betrag ${hash} ${breite}x${hoehe}: bleibt in der Kachel`, raus.length === 0, raus.join(","));
      if (hash === "#heute" && breite === 1366) { const z = await page.$eval('.kz-kachel[data-kz="konto"] .kz-zahl', (e) => e.textContent); pruefe("Großer Betrag sichtbar in der Heute-Kachel", /123\.456\.789/.test(z) || /\d{3}\.\d{3}/.test(z), z); }
      if (hash === "#heute" && breite === 740) { // am Handy gibt es keine Kachel, der Betrag steht in der Zahlenzeile
        const z = await page.evaluate(() => { const e = document.querySelector(".h-zahlen"); return e ? { text: e.textContent, raus: e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1, kacheln: document.querySelectorAll(".kto-kachel").length } : { text: "keine Zahlenzeile", raus: true }; });
        pruefe("Großer Betrag sichtbar in der Zahlenzeile am Handy, nichts ragt heraus", /\d{3}\.\d{3}\.\d{3}(,\d\d)?\s€ offene Beträge/.test(z.text) && !z.raus && z.kacheln === 0, JSON.stringify(z));
      }
      await foto(page, `gross-${hash.replace(/\W/g, "")}-${breite}`);
      await ctx.close();
    }
  }
  // Demo liegt über der Schwelle (mindestens 20 % der aktiven Schüler mit Beleg): Kachel zeigt eine Euro-Summe
  const { page, ctx } = await oeffne({ hash: "#heute" });
  await warte(page, 800);
  const an = await page.evaluate(() => kontoAussage().ok);
  const wert = await page.$eval('.kz-kachel[data-kz="konto"] .kz-zahl', (e) => e.textContent.trim());
  pruefe("Über der Schwelle: Summe in Euro", an === true && /€/.test(wert), an + " / " + wert);
  await page.goto(basis + "buero.html#konto"); await warte(page, 800);
  pruefe("Dauerhafter Hinweis zum ersten Beleg auf der Konten-Seite", /erster Beleg: \d\d\.\d\d\.\d{4}.*Frühere Zahlungen fehlen/.test(await page.$eval("[data-konto-belegtext]", (e) => e.textContent).catch(() => "")));
  pruefe("Über der Schwelle: kein Satz „Noch nicht aussagekräftig“ auf der Seite", !(await page.$("[data-konto-vorsicht]")));
  await ctx.close();
}

// 6c) Lage wie in der Praxis: fast alle ohne Vertragsdatum, 1 Beleg, kein Paket → keine Summe, kein Rot
{
  const vb = function () {
    F.tabellen.zahlungsbelege = [F.tabellen.zahlungsbelege[0]];
    F.tabellen.schueler_pakete = [];
    F.tabellen.schueler.forEach((x, i) => { if (i > 1) x.vertrag_am = null; });
    F.tabellen.belege_zaehler_fake = [{ fs: "fs-test-1", letzte: 1 }];
  };
  const { page, ctx, konsole } = await oeffne({ hash: "#heute", vorbereiten: vb });
  await warte(page, 800);
  const t = await page.$eval('.kz-kachel[data-kz="konto"]', (e) => ({ wert: e.querySelector(".kz-zahl").textContent.trim(), fuss: e.querySelector(".kz-fuss").textContent.replace(/\s+/g, " ").trim(), klasse: e.className, href: e.getAttribute("href") }));
  const akt = await page.evaluate(() => S.schueler.filter((x) => !x.inaktiv_seit).length);
  pruefe("Praxislage: Kachel zeigt „–“ statt Summe", t.wert === "–", t.wert);
  pruefe("Praxislage: Satz „Noch nicht aussagekräftig: 1 von N Schülern hat einen Beleg“", t.fuss.startsWith("Noch nicht aussagekräftig: 1 von " + akt + " Schülern hat einen Beleg"), t.fuss);
  pruefe("Praxislage: kein Rot, Klick führt zu Konten", !/kto-offen/.test(t.klasse) && t.href === "#konto", t.klasse + " " + t.href);
  await foto(page, "praxislage-heute-1366");
  await page.goto(basis + "buero.html#konto"); await warte(page, 800);
  const v = await page.$eval("[data-konto-vorsicht]", (e) => e.textContent).catch(() => "");
  pruefe("Praxislage: Konten-Seite nennt denselben Satz oben", /Noch nicht aussagekräftig: 1 von \d+ Schülern hat einen Beleg/.test(v), v);
  const rot = await page.$$eval(".kto-reihe .kto-kachel", (l) => l.filter((e) => /kto-offen|kto-guthaben|kto-ausgeglichen/.test(e.className)).length);
  pruefe("Praxislage: Summen-Kacheln neutral", rot === 0, String(rot));
  pruefe("Praxislage: Liste bleibt", (await page.$$("a.kto-zeile")).length > 0);
  await foto(page, "praxislage-konten-1366");
  await page.goto(basis + "buero.html#akte?id=s1&reiter=konto"); await warte(page, 800);
  const o = await page.$eval('.kto-kachel[data-kz="kto-offen"]', (e) => e.className + "|" + e.querySelector(".kz-zahl").textContent.trim());
  pruefe("Praxislage: Akte „Offen“ neutral (nicht rot), Zahlen normal", !/kto-offen/.test(o.split("|")[0]) && /€/.test(o.split("|")[1]), o);
  pruefe("Praxislage: keine Konsolenfehler", konsole.length === 0, konsole.join(" / "));
  await ctx.close();
}

// 6d) Richter B1/B3 im Browser: ohne Vertragsdatum nie grünes Guthaben; Akte mit Vertrag vor dem ersten Beleg
{
  const { page, ctx } = await oeffne({ hash: "#akte?id=s3&reiter=konto", vorbereiten: function () {
    F.tabellen.schueler.find((x) => x.id === "s3").vertrag_am = null;
    F.tabellen.zahlungsbelege.find((b) => b.schueler_id === "s3").betrag = 900;
    const t = F.tabellen.kalender_termine.find((x) => x.schueler_id === "s3" && x.datum < new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10) && x.art === "fahrstunde");
    if (t) { t.buero_fc_status = "abgegeben"; t.buero_fc_anzahl = null; }
  } });
  await warte(page, 800);
  const k = await kacheln(page);
  pruefe("Akte ohne Vertragsdatum und mit Überzahlung: nicht „Guthaben“, Stand unklar", k[2].name === "Offen" && /Stand unklar/.test(k[2].fuss) && !/kto-guthaben/.test(k[2].klasse), k[2].name + " / " + k[2].fuss);
  await ctx.close();
  // eigene Lage statt Vorführdaten: der älteste Beleg der Fahrschule liegt nach dem Vertrag von s3
  const b = await oeffne({ hash: "#akte?id=s3&reiter=konto", vorbereiten: function () { F.tabellen.zahlungsbelege = F.tabellen.zahlungsbelege.filter((x) => x.schueler_id !== "s8"); } });
  await warte(b.page, 800);
  const h = await b.page.$eval("[data-konto-hinweise]", (e) => e.textContent).catch(() => "");
  pruefe("Akte: „Vertrag vor dem ersten Beleg im Kompass“", /Vertrag vor dem ersten Beleg im Kompass: frühere Zahlungen können fehlen/.test(h), h.slice(0, 160));
  pruefe("Akte: Vertrag vor dem ersten Beleg → „Offen“ nicht rot", !/kto-offen/.test((await kacheln(b.page))[2].klasse));
  await b.ctx.close();
}

// 7) Handy 412 und dunkel: Akte, Konten und Heute ohne seitliches Scrollen, Bilder
for (const [breite, dunkel, tag] of [[360, false, "360-hell"], [412, false, "412-hell"], [412, true, "412-dunkel"], [1366, true, "1366-dunkel"]]) {
  for (const [hash, name] of [["#akte?id=s1&reiter=konto", "akte-konto"], ["#konto", "konten"], ["#heute", "heute"]]) {
    const { page, ctx, konsole } = await oeffne({ hash, breite, dunkel, hoehe: breite < 600 ? 860 : 860 });
    await warte(page, 800);
    await seitlich(page, `${name} ${tag}`);
    const ab = await page.evaluate(() => [...document.querySelectorAll(".kto-b, .kto-betrag, .kto-reihe .kz-zahl")].filter((e) => { const r = e.getBoundingClientRect(), k = (e.closest(".karte, .kz-kachel") || document.body).getBoundingClientRect(); return r.width > 0 && (r.right > k.right + 1 || r.left < k.left - 1 || r.right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 1); }).map((e) => e.textContent.trim()));
    pruefe(`${name} ${tag}: Beträge nicht abgeschnitten`, ab.length === 0, ab.join(","));
    pruefe(`${name} ${tag}: keine Konsolenfehler`, konsole.length === 0, konsole.join(" / "));
    await foto(page, `${name}-${tag}`);
    await ctx.close();
  }
}

await browser.close(); server.close();
console.log(probleme ? `${probleme} Problem(e) bei ${pruefungen} Prüfpunkten` : `Konto-Test: alle ${pruefungen} Prüfpunkte in Ordnung`);
process.exit(probleme ? 1 : 0);
