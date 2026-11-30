// W36: Prüfung zuordnen, verschieben, tauschen, Fahrlehrer ändern – dieselbe Überschneidungs-Frage wie bei Terminen (App und Büro).
// Gefragt wird nur bei echter Überschneidung (gleicher Fahrlehrer oder Schüler); der Kalender-Spiegel derselben Prüfung zählt nie.
// Echter Browser, Attrappe statt Datenbank (buero-vorfuehrung.js), erfundene Namen. Es wird nichts verschickt.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/pruefung-ueberschneidung-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { bauDaten } = require("../buero-vorfuehrung.js");
const PT = require("../kompass-pruefungstage.js");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try { const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""); const d = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad)); res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(d); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const fake = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const heute = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
const addTage = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
let ok = 0, schlecht = 0;
function pruefe(name, bed, info) { if (bed) { ok++; console.log("ok  " + name); } else { schlecht++; console.log("FEHLER  " + name + (info ? " · " + info : "")); } }
const warte = (p, ms = 300) => p.waitForTimeout(ms);

// ---------- Teil 0: Rechen-Bausteine (ohne Browser) ----------
const TAG = { id: "x", datum: "2026-12-04", start: "08:00", fenster_zahl: 9 };
let z = PT.zeitraum(TAG, 2, 1, null, null, "B");
pruefe("Z1 Fenster 2 (B): 09:50–10:45", z.datum === "2026-12-04" && z.von === "09:50" && z.bis === "10:45", JSON.stringify(z));
z = PT.zeitraum(TAG, 2, 2, null, null, "CE");
pruefe("Z2 Lkw: 85 Minuten wie der Kalender-Spiegel (09:50–11:15)", z.von === "09:50" && z.bis === "11:15", JSON.stringify(z));
z = PT.zeitraum(null, null, 1, "2026-12-05", "10:00:00", "B");
pruefe("Z3 freie Uhrzeit: 10:00–10:55", z.datum === "2026-12-05" && z.von === "10:00" && z.bis === "10:55", JSON.stringify(z));
const v = PT.planVorschau(TAG, [{ id: 1, fenster: 0, fenster_anzahl: 1, status: "geplant" }], [{ id: "a", klasse: "B" }, { id: "b", klasse: "CE" }, { id: "c", klasse: "B" }]);
pruefe("Z4 Vorschau „Mehrere“: gleiche Reihenfolge wie beim Einteilen (1, 2+3, 4)", JSON.stringify(v.map((x) => [x.sid, x.fenster, x.anzahl])) === JSON.stringify([["a", 1, 1], ["b", 2, 2], ["c", 4, 1]]), JSON.stringify(v));

// Testdaten: Prüfungstag von Anton (fl-1) in 4 Tagen, eine Prüfung (Elias, s4) im Fenster 0, Fahrstunde Antons mit Ben (s8) 09:00–10:30
const T4 = addTage(heute, 4);
const daten = bauDaten(heute);
const FS = daten.tabellen.fahrschulen[0].id;
daten.tabellen.snapshots = [{ user_id: "fl-1", data: null, updated_at: new Date().toISOString() }];
// an diesem Tag nur die Termine dieses Tests (die Vorführ-Daten haben sonst zufällige Fahrstunden)
daten.tabellen.kalender_termine = daten.tabellen.kalender_termine.filter((t) => t.datum !== T4);
daten.tabellen.pruefungstermine = daten.tabellen.pruefungstermine.filter((t) => t.datum !== T4);
daten.tabellen.pruefungstage = [{ id: "pg-ue", fahrschule_id: FS, datum: T4, start: "08:00", fenster_zahl: 9, pruefer: "UE", erstellt_von: "fl-1", geloescht: false }];
daten.tabellen.pruefungstermine.push({ id: "pt-ue", fahrschule_id: FS, schueler_id: "s4", fahrlehrer_id: "fl-1", art: "praxis", klasse: "B", pruefungstag_id: "pg-ue", fenster: 0, fenster_anzahl: 1, datum: T4, von: "08:00", status: "geplant", entgelt_bezahlt: true, tuev_gutschein: false, as_portal: false, quelle: "app", kalender_termin_id: "kt-ue" });
daten.tabellen.kalender_termine.push({ id: "fs-ue", fahrschule_id: FS, fahrlehrer_id: "fl-1", schueler_id: "s8", datum: T4, von: "09:00", bis: "10:30", art: "fahrstunde", status: "geplant", geloescht: false, payload: {} });
// Spiegel der Prüfung selbst (so legt ihn der Server an): darf nie eine Frage auslösen
daten.tabellen.kalender_termine.push({ id: "kt-ue", fahrschule_id: FS, fahrlehrer_id: "fl-1", schueler_id: "s4", datum: T4, von: "08:00", bis: "08:55", art: "pruefung", status: "geplant", geloescht: false, payload: { note: "Praxisprüfung", pruefungstermin_id: "pt-ue" } });

// ---------- Teil 1: App ----------
{
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await ctx.newPage();
  const fehler = [];
  page.on("pageerror", (e) => fehler.push(String(e)));
  page.on("dialog", (d) => d.accept());
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript((d) => { if (!window.__FAKE_GESETZT) { window.__FAKE = { tabellen: JSON.parse(d.tabellen), konten: d.konten, session: { user: { id: "fl-1", email: "anton@example.org" } } }; window.__FAKE_GESETZT = true; } }, { tabellen: JSON.stringify(daten.tabellen), konten: daten.konten });
  await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 });
  await page.waitForFunction(() => typeof _authUser !== "undefined" && _authUser && document.getElementById("loginOverlay").classList.contains("hidden"), null, { timeout: 20000 }).catch(() => {});
  await page.waitForFunction(() => typeof _pt !== "undefined" && _pt.geladen, null, { timeout: 15000 }).catch(() => {});
  await warte(page, 1200);

  // Bausteine mit eigenen Kalenderdaten (DB.lessons wird danach zurückgesetzt)
  const r = await page.evaluate(async (T4) => {
    const alt = DB.lessons, altFrage = window._kfFrage, out = {};
    let gefragt = null;
    window._kfFrage = (k, weiter, abbruch) => { gefragt = k; abbruch(); };
    const frage = async (pr) => { gefragt = null; const erg = await _ptKfFrage(pr); return { erg, n: gefragt ? gefragt.length : 0, gruende: gefragt ? gefragt.map((k) => k.gruende.join("+")).join(",") : "" }; };
    DB.lessons = [
      { id: "l1", date: T4, von: "09:00", bis: "10:30", art: "fahrstunde", sid: "sX", status: "geplant" },
      { id: "kt-a", date: T4, von: "09:50", bis: "10:45", art: "pruefung", sid: "sA", pruefungstermin_id: "pa", status: "geplant" },
      { id: "l2", date: T4, von: "13:00", bis: "14:30", art: "fahrstunde", sid: "sB", status: "abgesagt" },
    ];
    const tag = { id: "g", datum: T4, start: "08:00", fenster_zahl: 9 };
    out.ueber = await frage([Object.assign({ id: "pa", kt: "kt-a", sid: "sA" }, PT.zeitraum(tag, 2, 1, null, null, "B"))]);
    out.frei = await frage([Object.assign({ id: "pa", kt: "kt-a", sid: "sA" }, PT.zeitraum(tag, 6, 1, null, null, "B"))]);
    out.abgesagt = await frage([Object.assign({ sid: "sC" }, PT.zeitraum(null, null, 1, T4, "13:30", "B"))]);
    DB.lessons = [{ id: "kt-a", date: T4, von: "09:50", bis: "10:45", art: "pruefung", sid: "sA", pruefungstermin_id: "pa", status: "geplant" }];
    out.spiegel = await frage([Object.assign({ id: "pa", kt: "kt-a", sid: "sA" }, PT.zeitraum(tag, 2, 1, null, null, "B"))]);
    out.andererSchueler = await frage([Object.assign({ id: "pb", sid: "sB" }, PT.zeitraum(tag, 2, 1, null, null, "B"))]);
    DB.lessons = alt; window._kfFrage = altFrage;
    return out;
  }, T4);
  pruefe("A1 Fahrstunde zur gleichen Zeit (gleicher Fahrlehrer): Frage, Abbrechen hält an", r.ueber.erg === false && r.ueber.n === 1 && /fahrlehrer/.test(r.ueber.gruende), JSON.stringify(r.ueber));
  pruefe("A2 freie Zeit: keine Frage", r.frei.erg === true && r.frei.n === 0, JSON.stringify(r.frei));
  pruefe("A3 abgesagte Fahrstunde zählt nicht", r.abgesagt.erg === true && r.abgesagt.n === 0, JSON.stringify(r.abgesagt));
  pruefe("A4 eigener Kalender-Spiegel der Prüfung: keine unnötige Frage", r.spiegel.erg === true && r.spiegel.n === 0, JSON.stringify(r.spiegel));
  pruefe("A5 andere Prüfung desselben Fahrlehrers im selben Fenster: Frage", r.andererSchueler.erg === false && r.andererSchueler.n === 1, JSON.stringify(r.andererSchueler));

  // Echter Ablauf: Verschieben in Fenster 2 (Fahrstunde 09:00–10:30) → Fenster „⚠ Überschneidung“, Abbrechen ändert nichts
  const tab = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__FAKE.tabellen.pruefungstermine.find((x) => x.id === "pt-ue"))));
  pruefe("A6 Prüfung und Tag in der App geladen", await page.evaluate(() => !!_pt.eigene.find((r) => r.id === "pt-ue") && !!_pt.tage.find((t) => t.id === "pg-ue")));
  await page.evaluate(() => { ptVerschiebenNach("pt-ue", "pg-ue", 2); }); await warte(page, 500);
  const blatt = await page.evaluate(() => { const s = document.getElementById("sheet"); return s && s.classList.contains("open") ? s.innerText : ""; });
  pruefe("A7 Verschieben auf belegte Zeit: Rückfrage „Überschneidung“ mit der Fahrstunde", /Überschneidung/.test(blatt) && /09:00–10:30/.test(blatt) && /gleicher Fahrlehrer/.test(blatt), blatt.slice(0, 200));
  await page.click("#kfNein"); await warte(page, 500);
  pruefe("A8 Abbrechen: Prüfung bleibt im Fenster 0", (await tab()).fenster === 0, JSON.stringify(await tab()));
  await page.evaluate(() => { ptVerschiebenNach("pt-ue", "pg-ue", 2); }); await warte(page, 500);
  await page.click("#kfJa"); await warte(page, 1200);
  pruefe("A9 „Speichern“: Prüfung steht im Fenster 2", (await tab()).fenster === 2, JSON.stringify(await tab()));
  // Zurück auf Fenster 6: frei, also ohne Frage
  await page.evaluate(() => { ptVerschiebenNach("pt-ue", "pg-ue", 6); }); await warte(page, 1200);
  const offen = await page.evaluate(() => { const s = document.getElementById("sheet"); return s && s.classList.contains("open") ? s.innerText : ""; });
  pruefe("A10 freies Fenster: ohne Frage verschoben", (await tab()).fenster === 6 && !/Überschneidung/.test(offen), JSON.stringify(await tab()));
  // Prüf-Team W36: Fahrstunde 07:30–09:00 dazu, dann überschneiden die Fenster 0 und 1
  await page.evaluate((T4) => { DB.lessons.push({ id: "fs-ue2", date: T4, von: "07:30", bis: "09:00", art: "fahrstunde", sid: "s16", status: "geplant" }); }, T4);
  const offenText = () => page.evaluate(() => { const s = document.getElementById("sheet"); return s && s.classList.contains("open") ? s.innerText : ""; });
  // A12 „Mehrere einteilen“: Zurück-Taste in der Frage → Knopf „Einteilen“ wieder bedienbar
  await page.evaluate(() => { _pruefTab = "termine"; routePruefungen(); }); await warte(page, 400);
  await page.evaluate(() => ptMehrereSheet("pg-ue")); await warte(page, 400);
  await page.locator("#sheet .pt-chk input").first().check(); await warte(page, 200);
  await page.click("#pmGo"); await warte(page, 500);
  const fr12 = await offenText();
  await page.evaluate(() => history.back()); await warte(page, 600);
  const go12 = await page.evaluate(() => { const g = document.getElementById("pmGo"); return g ? { aus: g.disabled, text: g.textContent } : null; });
  pruefe("A12 Mehrere: Frage kommt, nach Zurück ist „Einteilen“ wieder bedienbar", /Überschneidung/.test(fr12) && go12 && !go12.aus, JSON.stringify(go12) + " " + fr12.slice(0, 60));
  await page.evaluate(() => closeSheet()); await warte(page, 300);
  // A13 „Speichern“ in der Frage, Schreiben scheitert (kein Netz) → Frage-Blatt weg, Prüfung unverändert
  const vorher = (await tab()).fenster;
  await page.evaluate(() => { window.__altAendern = PT.aendern; PT.aendern = async () => { throw new TypeError("Failed to fetch"); }; ptVerschiebenSheet("pt-ue"); }); await warte(page, 400);
  await page.evaluate(() => { ptVerschiebenNach("pt-ue", "pg-ue", 1); }); await warte(page, 500);
  const fr13 = await offenText();
  await page.click("#kfJa"); await warte(page, 800);
  const nach13 = await offenText();
  await page.evaluate(() => { PT.aendern = window.__altAendern; closeSheet(); }); await warte(page, 300);
  pruefe("A13 Schreiben scheitert nach „Trotzdem speichern“: Frage-Blatt weg, Prüfung unverändert", /Überschneidung/.test(fr13) && !/Überschneidung/.test(nach13) && (await tab()).fenster === vorher, nach13.slice(0, 80));
  // A14 Tauschen-Modus: Frage mit Abbrechen beenden → Tausch-Hinweis ist weg
  await page.evaluate(() => { _ptTausch = "pt-ue"; _ptNeuZeichnen(); }); await warte(page, 300);
  const mitHinweis = await page.evaluate(() => !!document.querySelector(".pt-tausch"));
  await page.evaluate(() => { ptVerschiebenNach("pt-ue", "pg-ue", 1); }); await warte(page, 500);
  await page.click("#kfNein"); await warte(page, 500);
  pruefe("A14 Tauschen + Abbrechen in der Frage: Tausch-Hinweis verschwindet", mitHinweis && !(await page.evaluate(() => !!document.querySelector(".pt-tausch") || _ptTausch)), "");
  pruefe("A11 keine JS-Fehler", fehler.length === 0, fehler.join(" | ").slice(0, 300));
  await ctx.close();
}

// ---------- Teil 2: Büro ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const fehler = [];
  page.on("pageerror", (e) => fehler.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") fehler.push(m.text()); });
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript((d) => { window.__FAKE = { tabellen: JSON.parse(d.tabellen), konten: d.konten, session: { user: { id: "ad-1", email: "leitung@example.org" } } };
    window.__FAKE.tabellen.schueler.forEach((s) => { s.reakt_bezahlt_bis = "2099-12-31"; }); }, { tabellen: JSON.stringify(daten.tabellen), konten: daten.konten });
  await page.goto(basis + "buero.html#pruefungen");
  await warte(page, 400);
  const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1200 }).catch(() => null);
  if (frage) { await page.click(`#werListe button:has-text("Paula Muster")`); await page.keyboard.type("7352", { delay: 20 }); await warte(page, 400); }
  await page.waitForFunction(() => typeof S !== "undefined" && S.pruefungstermine && S.pruefungstermine.some((p) => p.id === "pt-ue"), null, { timeout: 8000 }).catch(() => {});

  const r = await page.evaluate(async (T4) => {
    const alt = S.termine, altFrage = window.kfFrage, out = {};
    let gefragt = null;
    window.kfFrage = (k) => { gefragt = k; return Promise.resolve(!k.length); };
    const frage = async (pr) => { gefragt = null; const erg = await ptKfFrage(pr); return { erg, n: gefragt ? gefragt.length : 0, gruende: gefragt ? gefragt.map((k) => k.gruende.join("+")).join(",") : "" }; };
    const tag = { id: "g", datum: T4, start: "08:00", fenster_zahl: 9 };
    S.termine = [
      { id: "b1", datum: T4, von: "09:00", bis: "10:30", art: "fahrstunde", fahrlehrer_id: "fl-1", schueler_id: "sX", status: "geplant", geloescht: false, payload: {} },
      { id: "kt-a", datum: T4, von: "09:50", bis: "10:45", art: "pruefung", fahrlehrer_id: "fl-1", schueler_id: "sA", status: "geplant", geloescht: false, payload: { pruefungstermin_id: "pa" } },
      { id: "b2", datum: T4, von: "09:00", bis: "10:30", art: "fahrstunde", fahrlehrer_id: "fl-2", schueler_id: "sY", status: "geplant", geloescht: false, payload: {} },
    ];
    out.ueber = await frage([Object.assign({ id: "pa", kt: "kt-a", schueler_id: "sA", fahrlehrer_id: "fl-1" }, PT.zeitraum(tag, 2, 1, null, null, "B"))]);
    out.andererLehrer = await frage([Object.assign({ id: "pc", schueler_id: "sC", fahrlehrer_id: "fl-3" }, PT.zeitraum(tag, 2, 1, null, null, "B"))]);
    out.wechsel = await frage([Object.assign({ id: "pc", schueler_id: "sC", fahrlehrer_id: "fl-2" }, PT.zeitraum(tag, 2, 1, null, null, "B"))]);
    S.termine = [S.termine[1]];
    out.spiegel = await frage([Object.assign({ id: "pa", kt: "kt-a", schueler_id: "sA", fahrlehrer_id: "fl-1" }, PT.zeitraum(tag, 2, 1, null, null, "B"))]);
    S.termine = alt; window.kfFrage = altFrage;
    return out;
  }, T4);
  pruefe("B1 Büro: Fahrstunde des Fahrlehrers zur gleichen Zeit → Frage", r.ueber.erg === false && r.ueber.n === 1 && /fahrlehrer/.test(r.ueber.gruende), JSON.stringify(r.ueber));
  pruefe("B2 Büro: anderer Fahrlehrer, anderer Schüler → keine Frage", r.andererLehrer.erg === true && r.andererLehrer.n === 0, JSON.stringify(r.andererLehrer));
  pruefe("B3 Büro: Fahrlehrer wechseln auf einen, der gerade fährt → Frage", r.wechsel.erg === false && r.wechsel.n === 1, JSON.stringify(r.wechsel));
  pruefe("B4 Büro: eigener Kalender-Spiegel → keine unnötige Frage", r.spiegel.erg === true && r.spiegel.n === 0, JSON.stringify(r.spiegel));

  // Echter Ablauf: Ziehen auf Fenster 2 → Bestätigung „Überschneidung“, Abbrechen ändert nichts; Fenster 6 ohne Frage
  const tab = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__FAKE.tabellen.pruefungstermine.find((x) => x.id === "pt-ue"))));
  const lauf = page.evaluate(() => ptAblegen("pt-ue", "pg-ue", 2));
  await warte(page, 500);
  const d = page.locator("dialog[open]").last();
  const txt = await d.innerText().catch(() => "");
  pruefe("B5 Büro: Verschieben auf belegte Zeit fragt „Überschneidung“", /Überschneidung/.test(txt) && /09:00–10:30/.test(txt), txt.slice(0, 200));
  await d.locator("footer button:not([value=ok])").first().click().catch(() => {});
  await lauf.catch(() => {}); await warte(page, 400);
  pruefe("B6 Büro: Abbrechen → Prüfung bleibt im Fenster 0", (await tab()).fenster === 0, JSON.stringify(await tab()));
  await page.evaluate(() => ptAblegen("pt-ue", "pg-ue", 6)); await warte(page, 600);
  pruefe("B7 Büro: freies Fenster → ohne Frage verschoben", (await tab()).fenster === 6 && (await page.locator("dialog[open]").count()) === 0, JSON.stringify(await tab()));
  pruefe("B8 Büro: keine JS-Fehler", fehler.length === 0, fehler.join(" | ").slice(0, 300));
  await ctx.close();
}

console.log(`\nPrüfung-Überschneidung-Test: ${ok} ok, ${schlecht} Fehler`);
await browser.close(); server.close();
process.exit(schlecht ? 1 : 0);
