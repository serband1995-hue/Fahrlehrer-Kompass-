// R4_b: Preisrunde im Büro (buero-preisrunde.js), Paketpreise mit „gültig ab“ (buero-pakete.js), Simulator-Flat und Hinweis nach 6 Monaten
// (kompass-rechnen.js, buero-konto.js). Echter Browser mit erfundenen Daten (Attrappe). Bilder: RUNDE_BILDER=ordner
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/preisrunde-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { bauDaten } = require("../buero-vorfuehrung.js");
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const d0 = new Date(); const HEUTE = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, "0")}-${String(d0.getDate()).padStart(2, "0")}`;
function tag(n) { const d = new Date(HEUTE + "T12:00:00"); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }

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
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}); // wie die anderen Tests: in GitHub ohne festen Pfad
let ok = 0, schlecht = 0;
function pruefe(name, bed, info) { if (bed) { ok++; console.log("ok  " + name); } else { schlecht++; console.log("FEHLER  " + name + (info ? " · " + info : "")); } }
const PIN = { "Paula Muster": "7352" };

async function oeffne({ nutzer, hash = "#preise", vorbereiten, breite = 1366 }) {
  const daten = bauDaten(HEUTE);
  const session = { user: { id: nutzer, email: nutzer + "@example.org" } };
  const ctx = await browser.newContext({ viewport: { width: breite, height: 860 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const konsole = [];
  page.on("console", (m) => { if (m.type() === "error") konsole.push(m.text()); });
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript(([d, s, v]) => {
    window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: s };
    if (v) (new Function("F", v))(window.__FAKE);
  }, [daten, session, vorbereiten ? vorbereiten.toString().replace(/^[^{]*{/, "").replace(/}\s*$/, "") : ""]);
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
const KR = require("../kompass-rechnen.js"), RK = require("../rechnung-kern.js");
const BILDER = process.env.RUNDE_BILDER || "";
if (BILDER) await mkdir(BILDER, { recursive: true });
// Zwei Preise in B, einer in CE, TÜV-Gebühr (fremd), ein Paket mit eigenem Preis und einem Posten nach Liste
function daten(F) {
  const FS = F.tabellen.fahrschulen[0].id, p = (id, art, klasse, bezeichnung, einheit, betrag_cent) => ({ id, fahrschule_id: FS, art, klasse, bezeichnung, einheit, betrag_cent, gueltig_ab: "2026-01-01", angelegt_von: "ad-1", angelegt_am: "2026-01-01T10:00:00Z", runde_id: null });
  F.tabellen.fahrschule_preise = [p("p1", "fahrstunde", "B", "Übungsfahrstunde", "45min", 6000), p("p2", "grundbetrag", "B", "Grundbetrag", "pauschal", 34900), p("p3", "fahrstunde", "CE", "Übungsfahrstunde", "45min", 12000),
    p("p4", "sonstiges", null, "TÜV-Gebühr Theorie", "pauschal", 2499), p("p5", "sonstiges", null, "Lernmaterial", "pauschal", null)];
  F.tabellen.fahrschule_pakete = [{ id: "pk-1", fahrschule_id: FS, name: "Paket B", reihenfolge: 1, aktiv: true, klasse: "B", serientermine: false, aktualisiert_am: "2026-01-01T10:00:00Z", posten: [{ art: "grundbetrag", bezeichnung: "Grundbetrag", anzahl: 1, preis_cent_fest: 29900 }, { art: "fahrstunde", bezeichnung: "Übungsfahrstunde", anzahl: 10, preis_cent_fest: null }] }];
}
const naechstes = (Number(HEUTE.slice(0, 4)) + 1) + "-01-01";
const dialog = (page) => page.locator("dialog.rd-dialog");
// Ein Fenster nimmt beim Schließen seinen Eintrag im Verlauf zurück (buero.js, verlaufZurueck), einen Augenblick später. Wer vorher die Seite wechselt, landet durch diesen Schritt wieder auf der alten.
const fensterZu = (page) => page.waitForFunction(() => !document.querySelector("dialog[open]") && !(history.state && history.state.fenster != null));
const feld = (page, name) => dialog(page).locator(".rd-zeile", { hasText: name });

try {
  { // ---------- Rechnen: Runden, nie 0 €, Kommafehler
    const { page, ctx } = await oeffne({ nutzer: "bu-1", vorbereiten: daten });
    const r = await page.evaluate(() => [rdRechne(6000, "+%", 5, 100), rdRechne(34900, "+%", 5, 100), rdRechne(6700, "+%", 5, 50), rdRechne(100, "-%", 90, 1000), rdRechne(6000, "+€", 2.5, 1), rdRechne(0, "+%", 5, 100), rdRechne(6000, "+%", NaN, 100), rdRechne(7035, "+%", 10, 1), rdRechne(6000, "-€", 100, 100), rdRechne(6100, "+%", 1, 500), rdRechne(6100, "-%", 1, 1000), rdRechne(80, "-%", 5, 100)]);
    pruefe("R1 rechnen: 60→63, 349→366, 67→70,50, senken nie auf 0, +2,50 €, 0 bleibt 0, ohne Zahl bleibt alt, erhöhen senkt nie und umgekehrt", JSON.stringify(r) === "[6300,36600,7050,100,6250,0,6000,7739,100,6100,6000,80]", JSON.stringify(r));

    // ---------- Fenster
    pruefe("R2 Büro hat den Knopf „Preisrunde“", await page.locator("#prRunde").count() === 1);
    await page.click("#prRunde");
    pruefe("R3 Vorgabe: ab 1. Januar nächstes Jahr, noch ändert sich nichts", await dialog(page).locator('[name="ab"]').inputValue() === naechstes && /Noch ändert sich nichts/.test(await dialog(page).locator("[data-rd-summe]").innerText()));
    await dialog(page).locator('[name="wert"]').fill("5");
    pruefe("R4 5 %: Summe zeigt 3 Preise und 1 Paket", /3 Preise und 1 Paket ändern sich/.test(await dialog(page).locator("[data-rd-summe]").innerText()), await dialog(page).locator("[data-rd-summe]").innerText());
    pruefe("R5 TÜV-Gebühr ist nicht angehakt, „entfällt“ steht nicht da", await dialog(page).locator('[data-rd-g="fremd"] input[type=checkbox]').isChecked() === false && await feld(page, "Lernmaterial").count() === 0);
    const paketKopf = (await dialog(page).locator('[data-rd-g="pk-pk-1"] summary').innerText()).replace(/\s+/g, " ");
    pruefe("R6 Paket zeigt Gesamtpreis alt und neu, auch mit den Posten nach Preisliste (wie später die Paketkarte)", /899,00 € → 944,00 €/.test(paketKopf), paketKopf);
    await dialog(page).locator('[data-rd-g="fahrstunde"] summary .rd-g-name').click();
    const fe = feld(page, "Klasse CE").locator("[data-rd-neu]");
    pruefe("R7 Vorschlag 126,00 bei Klasse CE", await fe.inputValue() === "126,00", await fe.inputValue());
    await fe.fill("abc"); await dialog(page).locator("button[value=ok]").click(); await page.waitForTimeout(150);
    pruefe("R8 unlesbarer Preis: Fenster bleibt offen, nichts gespeichert", await dialog(page).count() === 1 && await page.evaluate(() => __FAKE.tabellen.fahrschule_preise.length) === 5);
    await fe.fill("129"); await dialog(page).locator('[name="wert"]').fill("6");
    pruefe("R9 von Hand geändert bleibt, der Rest rechnet neu", await fe.inputValue() === "129" || await fe.inputValue() === "129,00");
    await dialog(page).locator('[name="wert"]').fill("5");
    pruefe("R9a „von Hand geändert“ mit Knopf zurück zum Vorschlag", await feld(page, "Klasse CE").locator("[data-rd-hand]").isVisible() && !(await feld(page, "Klasse B").locator("[data-rd-hand]").last().isVisible()));
    await feld(page, "Klasse CE").locator("[data-rd-vorschlag]").click();
    pruefe("R9b „Vorschlag nehmen“", await fe.inputValue() === "126,00" && !(await feld(page, "Klasse CE").locator("[data-rd-hand]").isVisible()));
    pruefe("R9c Gruppe sagt, wie viel teurer", /2 Preise teurer: \+3 bis \+6 €/.test(await dialog(page).locator('[data-rd-g="fahrstunde"] summary').innerText()), await dialog(page).locator('[data-rd-g="fahrstunde"] summary').innerText());
    await fe.fill("129");
    { // Haken: ganze Fläche schaltet, klappt nicht auf; abgewählt zählt nicht, auch nicht im Paketpreis
      const gr = dialog(page).locator('[data-rd-g="grundbetrag"]'); const k = await gr.locator(".rd-haken").boundingBox();
      await page.mouse.click(k.x + 3, k.y + 3);
      pruefe("R9d Haken-Fläche mindestens 44 px, schaltet ohne aufzuklappen", k.width >= 44 && k.height >= 44 && !(await gr.locator("input[type=checkbox]").isChecked()) && !(await gr.evaluate((d) => d.open)) && /bleibt, nicht angehakt/.test(await gr.locator("summary").innerText()));
      await page.mouse.click(k.x + 3, k.y + 3);
      const fg = dialog(page).locator('[data-rd-g="fahrstunde"] input[type=checkbox]'); await fg.click();
      pruefe("R9e ohne Fahrstunden steigt das Paket nur um den eigenen Preis", /899,00 € → 914,00 €/.test((await dialog(page).locator('[data-rd-g="pk-pk-1"] summary').innerText()).replace(/\s+/g, " ")));
      await fg.click();
      pruefe("R9f Handpreis überlebt Haken aus und an", await fe.inputValue() === "129,00" || await fe.inputValue() === "129");
      await dialog(page).locator('[name="wert"]').fill("-5");
      pruefe("R9g „-5“: rot und klarer Satz", await dialog(page).locator('[name="wert"]').getAttribute("aria-invalid") === "true");
      await dialog(page).locator("button[value=ok]").click(); await page.waitForTimeout(150);
      pruefe("R9h … und nichts wird gespeichert", await dialog(page).count() === 1 && await page.evaluate(() => __FAKE.tabellen.fahrschule_preise.length) === 5);
      await dialog(page).locator('[name="wert"]').fill("5");
      await fe.fill("abc"); await dialog(page).locator('[name="ab"]').fill(tag(30)); await dialog(page).locator('[name="ab"]').dispatchEvent("change"); await dialog(page).locator('[name="ab"]').fill(naechstes); await dialog(page).locator('[name="ab"]').dispatchEvent("change");
      pruefe("R9i unlesbarer Preis bleibt beim Datumswechsel sichtbar und rot", await fe.inputValue() === "abc" && await fe.getAttribute("aria-invalid") === "true", await fe.inputValue());
      await dialog(page).locator('[data-rd-g="fahrstunde"]').evaluate((d) => { d.open = false; }); await dialog(page).locator("button[value=ok]").click(); await page.waitForTimeout(150);
      pruefe("R9j Meldung nennt die Klasse, Gruppe geht auf, Feld hat den Zeiger", /Übungsfahrstunde, Klasse CE/.test(await page.locator("body").innerText()) && await fe.evaluate((e) => document.activeElement === e));
      await fe.fill("0"); pruefe("R9k 0 € geht hier nicht", await fe.getAttribute("aria-invalid") === "true");
      await fe.fill("129");
      await dialog(page).locator('[name="art"]').selectOption("+€"); pruefe("R9l bei € wird nicht gerundet", await dialog(page).locator('[name="step"]').inputValue() === "1");
      await dialog(page).locator('[name="art"]').selectOption("+%"); pruefe("R9m bei % wieder auf ganze Euro", await dialog(page).locator('[name="step"]').inputValue() === "100");
    }
    if (BILDER) await page.screenshot({ path: join(BILDER, "runde-pc.png") });
    await dialog(page).locator("button[value=ok]").click(); await page.waitForSelector(".toast-undo");
    const s = await page.evaluate(() => ({ neu: __FAKE.tabellen.fahrschule_preise.filter((r) => r.runde_id), pk: __FAKE.tabellen.fahrschule_pakete[0].posten }));
    pruefe("R10 gespeichert: 3 Preise ab 1.1., Handpreis 129 €, Paketpreis mit gültig ab, TÜV unverändert", s.neu.length === 3 && s.neu.every((r) => r.gueltig_ab === naechstes) && s.neu.find((r) => r.klasse === "CE").betrag_cent === 12900 && s.pk[0].preis_ab[0].cent === 31400 && s.pk[0].preis_cent_fest === 29900 && !s.pk[1].preis_ab, JSON.stringify(s));
    pruefe("R11 oben steht „Geplant“ mit Zahl und Knopf, heute gelten die alten Preise", /Geplant[\s\S]*3 Preise und 1 Paket/.test(await page.locator("#ansicht").innerText()) && await page.evaluate(() => preisAm("fahrstunde", "B", "Übungsfahrstunde")) === 60 && await page.evaluate((t) => preisAm("fahrstunde", "B", "Übungsfahrstunde", t), naechstes) === 63);
    pruefe("R12 Paketpreis nach Tag: heute 299 €, ab 1.1. 314 €", JSON.stringify(await page.evaluate((t) => { const p = S.pakete[0].posten[0]; return [bkFestCent(p), bkFestCent(p, t), bkSumme(S.pakete[0].posten, "B", t).cent]; }, naechstes)) === "[29900,31400,94400]");
    pruefe("R11a Meldung nennt dieselben Zahlen", /eingetragen: 3 Preise und 1 Paket/.test(await page.locator(".toast-undo").innerText()), await page.locator(".toast-undo").innerText());
    if (BILDER) { await page.waitForTimeout(400); await page.screenshot({ path: join(BILDER, "geplant-pc.png") }); }
    await page.click("#prRunde");
    pruefe("R11b zweite Runde am selben Tag: Hinweis", await dialog(page).locator("[data-rd-schon]").isVisible() && /schon etwas geplant/.test(await dialog(page).locator("[data-rd-schon]").innerText()));
    await dialog(page).locator("button", { hasText: "Abbrechen" }).click(); await fensterZu(page);

    // ---------- Pakete-Reiter und Baukasten
    await page.evaluate(() => { location.hash = "#preise?reiter=pakete"; }); await page.waitForSelector(".bk-vorlage");
    const vt = (await page.locator(".bk-vorlage").innerText()).replace(/\s+/g, " ");
    pruefe("R13 Paket: heute 899 €, darunter der Preis ab 1.1.", /899,00 €/.test(vt) && /ab 01\.01\.\d{4}: 944,00 €/.test(vt), vt);
    await page.click("[data-bk-bearbeiten]"); const bk = page.locator("dialog.bk-dialog");
    pruefe("R14 Baukasten zeigt den heutigen Preis und den geplanten", await bk.locator('[data-bk-preis="0"]').inputValue() === "299,00" && /ab 01\.01\.\d{4}: 314,00\s€/.test(await bk.locator('[data-bk-hinweis="0"]').innerText()));
    await bk.locator('[data-bk-anzahl="1"]').fill("12"); await bk.locator("button[value=ok]").click(); await page.waitForTimeout(400);
    pruefe("R15 Anzahl ändern: der geplante Preis bleibt stehen", await page.evaluate(() => { const p = S.pakete[0].posten; return p[1].anzahl === 12 && p[0].preis_ab.length === 1 && p[0].preis_ab[0].cent === 31400; }));
    await page.waitForTimeout(600); await page.click("[data-bk-bearbeiten]"); await page.locator('dialog.bk-dialog [data-bk-preis="0"]').fill("305"); await page.locator("dialog.bk-dialog button[value=ok]").click(); await page.waitForTimeout(400);
    pruefe("R16 eigenen Preis heute ändern: alter Preis bleibt im Verlauf, der geplante auch", await page.evaluate((h) => { const p = S.pakete[0].posten[0]; return p.preis_cent_fest === 29900 && p.preis_ab.length === 2 && p.preis_ab[0].ab === h && p.preis_ab[0].cent === 30500 && bkFestCent(p) === 30500; }, HEUTE));
    const verkauf = await page.evaluate(() => bkFest(S.pakete[0].posten, "B"));
    pruefe("R17 Verkauf heute: fester Preis von heute, ohne Verlauf", verkauf.posten[0].preis_cent === 30500 && !("preis_ab" in verkauf.posten[0]) && verkauf.gesamt === 30500 + 12 * 6000, JSON.stringify(verkauf));

    // ---------- Zurücknehmen
    await page.evaluate(() => { location.hash = "#preise"; }); await page.waitForSelector("[data-rd-zurueck]");
    await page.click("[data-rd-zurueck]"); await page.locator("dialog[open] button", { hasText: "Zurücknehmen" }).last().click(); await page.waitForFunction(() => !document.querySelector("[data-rd-zurueck]"));
    pruefe("R18 Zurückgenommen: Liste wie vorher, Handänderung am Paket bleibt", await page.evaluate(() => __FAKE.tabellen.fahrschule_preise.length === 5 && __FAKE.tabellen.fahrschule_pakete[0].posten[0].preis_ab.length === 1));
    pruefe("R18a Speichern ohne Verlauf sagt der Datenbank ausdrücklich []", JSON.stringify(await page.evaluate(() => bkMitVerlauf("pk-1", { posten: [{ art: "grundbetrag", bezeichnung: "Grundbetrag", anzahl: 1, preis_cent_fest: 1 }, { art: "fahrstunde", bezeichnung: "x", anzahl: 1, preis_cent_fest: null }] }).posten.map((p) => p.preis_ab))) === "[[],null]");

    // ---------- Einzelner geplanter Preis
    await page.locator("[data-pr-aendern]").first().click(); await page.locator('dialog[open] [name="betrag"]').fill("360"); await page.locator('dialog[open] [name="ab"]').fill(tag(20)); await page.locator("dialog[open] button[value=ok]").click();
    await page.waitForSelector("[data-rd-zurueck]");
    pruefe("R19 ein geplanter Einzelpreis lässt sich auch zurücknehmen", /Grundbetrag, Klasse B: 360,00\s€/.test(await page.locator(".rd-geplant").innerText()), await page.locator(".rd-geplant").innerText());
    // veralteter Bildschirm
    await page.click("#prRunde"); await dialog(page).locator('[name="wert"]').fill("5");
    await page.evaluate(() => { __FAKE.tabellen.fahrschule_preise.push(Object.assign({}, __FAKE.tabellen.fahrschule_preise[0], { id: "neu", angelegt_am: "2099-01-01T00:00:00Z" })); });
    await dialog(page).locator("button[value=ok]").click(); await page.waitForTimeout(300);
    pruefe("R20 inzwischen hat jemand anderes Preise geändert: klare Meldung, nichts gespeichert", await dialog(page).count() === 1 && /inzwischen geändert/.test(await page.locator("body").innerText()));
    const vorher = await page.evaluate(() => __FAKE.tabellen.fahrschule_preise.length);
    await page.waitForTimeout(300); await dialog(page).locator("button[value=ok]").click(); await page.waitForFunction((n) => __FAKE.tabellen.fahrschule_preise.length > n, vorher, { timeout: 5000 }).catch(() => {});
    pruefe("R20a danach ist neu gerechnet, und Eintragen klappt", await page.evaluate((n) => __FAKE.tabellen.fahrschule_preise.length > n, vorher));
    await ctx.close();
  }
  { // Rechte und alte Datenbank
    const { page, ctx } = await oeffne({ nutzer: "bu-1", vorbereiten: function (F) { F.tabellen.fahrschule_preise = [{ id: "p1", fahrschule_id: F.tabellen.fahrschulen[0].id, art: "fahrstunde", klasse: "B", bezeichnung: "Übungsfahrstunde", einheit: "45min", betrag_cent: 6000, gueltig_ab: "2026-01-01", angelegt_am: "2026-01-01T10:00:00Z" }]; } });
    pruefe("R21 alte Datenbank (ohne runde_id): kein Knopf „Preisrunde“, Liste geht", await page.locator("#prRunde").count() === 0 && await page.locator("[data-pr-aendern]").count() === 1);
    await ctx.close();
  }
  for (const breite of [360, 740, 1024]) { // nichts abgeschnitten
    const { page, ctx, konsole } = await oeffne({ nutzer: "bu-1", vorbereiten: daten, breite });
    await page.click("#prRunde"); await dialog(page).locator('[name="wert"]').fill("5"); await dialog(page).locator('[data-rd-g="fahrstunde"] summary .rd-g-name').click();
    const m = await dialog(page).evaluate((d) => { const b = d.getBoundingClientRect(); return { raus: [...d.querySelectorAll("input,select,.rd-alt,.rd-name,button")].filter((e) => e.offsetParent && (e.getBoundingClientRect().right > b.right + 1 || e.getBoundingClientRect().left < b.left - 1)).length, quer: document.documentElement.scrollWidth - innerWidth }; });
    pruefe(`R22 ${breite} px: nichts ragt heraus, keine JS-Fehler`, m.raus === 0 && m.quer <= 0 && !konsole.length, JSON.stringify(m) + konsole.join(" | "));
    if (BILDER) await page.screenshot({ path: join(BILDER, `runde-${breite}.png`) });
    await ctx.close();
  }
  { // ---------- Schülerkonto: Simulator-Flat und Hinweis nach 6 Monaten
    const sim = (datum) => ({ art: "simulator", datum, von: "10:00", bis: "11:00", status: "geplant" });
    const flat = (art) => art === "simulator" ? { cent: 14900, einheit: "flat" } : undefined, einzeln = (art) => art === "simulator" ? { cent: 2000, einheit: "pauschal" } : undefined;
    const rechne = (o) => KR.kontoRechnen(Object.assign({ heute: "2026-12-23", jetztMin: 600, termine: [sim("2026-12-01"), sim("2026-12-05"), sim("2026-12-09")], preis: flat }, o));
    const a = rechne({});
    pruefe("F1 Flat: 3 Sitzungen, einmal 149 €", a.leistungen.length === 1 && a.leistungCent === 14900 && a.leistungen[0].text === "Simulator-Flat", JSON.stringify(a.leistungen));
    pruefe("F2 ohne Flat wie bisher je Sitzung", rechne({ preis: einzeln }).leistungCent === 6000);
    const paket = (posten) => ({ name: "P", gesamt_cent: 100000, verkauft_am: "2026-11-01", posten });
    pruefe("F3 Paket „… und Simulator-Flat“: keine Sitzung extra, auch ohne Simulator-Preis", rechne({ paket: paket([{ art: "grundbetrag", bezeichnung: "Grundbetrag inkl. Simulator-Flat", anzahl: 1 }]) }).leistungCent === 100000 && !rechne({ preis: () => undefined, paket: paket([{ art: "grundbetrag", bezeichnung: "Grundbetrag inkl. Simulator-Flat", anzahl: 1 }]) }).unvollstaendig);
    pruefe("F4 Paket mit 2 Simulator-Sitzungen, Preis je Sitzung: die dritte kostet extra (wie bisher)", rechne({ preis: einzeln, paket: paket([{ art: "simulator", bezeichnung: "Simulator", anzahl: 2 }]) }).leistungCent === 102000);
    pruefe("F5 Paket ohne Simulator: Flat einmal dazu", rechne({ paket: paket([{ art: "grundbetrag", bezeichnung: "Grundbetrag", anzahl: 1 }]) }).leistungCent === 114900);
    pruefe("F6 Rechnung: Flat hat einen Schlüssel unabhängig vom Tag (nie doppelt berechnet)", RK.quelle({ art: "simulator", datum: "2026-12-01", flat: true }) === RK.quelle({ art: "simulator", datum: "2026-12-05", flat: true }) && RK.quelle({ art: "simulator", datum: "2026-12-01" }) !== RK.quelle({ art: "simulator", datum: "2026-12-05" }));
    const { page, ctx } = await oeffne({ nutzer: "bu-1", vorbereiten: function (F) { const FS = F.tabellen.fahrschulen[0].id; F.tabellen.fahrschule_preise = [["a", 6000, "2020-01-01"], ["b", 6300, "2026-12-01"]].map(([id, c, ab]) => ({ id, fahrschule_id: FS, art: "fahrstunde", klasse: null, bezeichnung: "Übungsfahrstunde", einheit: "45min", betrag_cent: c, gueltig_ab: ab, angelegt_am: ab + "T10:00:00Z", runde_id: null })); } });
    const h = await page.evaluate(([alt, neu]) => { const x = S.schueler.find((y) => istAktiv(y)); return [[alt, ""], [neu, ""], ["", alt], ["", neu], ["", ""]].map(([v, e]) => kontoPreisHinweis(Object.assign({}, x, { vertrag_am: v, erstellt_am: e ? e + "T10:00:00Z" : null }))); }, ["2026-01-10", tag(-30)]);
    pruefe("H1 Vertrag über 6 Monate und Preise anders: Hinweis; junger Vertrag: keiner", /älter als 6 Monate/.test(h[0]) && !h[4], JSON.stringify(h));
    pruefe("H2 ohne Vertragsdatum: Hinweis, dass die Preise vom Tag des Anlegens gelten", /Vertragsdatum fehlt/.test(h[2]), JSON.stringify(h));
    const p = await page.evaluate(() => { const x = Object.assign({}, S.schueler.find((y) => istAktiv(y)), { vertrag_am: null, erstellt_am: "2026-08-14T23:30:00Z" }), f = { art: "fahrstunde", status: "geplant", von: "10:00", bis: "10:45", bueroFc: "abgegeben" };
      const k = (y) => KR.kontoRechnen(kontoEingabe(y, [Object.assign({ datum: "2026-12-05" }, f)], [], [], null, null)).leistungen.map((z) => z.cent);
      S.preise.push({ id: "pp", fahrschule_id: S.preise[0].fahrschule_id, art: "pruefung_praxis", klasse: null, bezeichnung: "Vorstellung zur praktischen Prüfung", einheit: "pauschal", betrag_cent: 10000, gueltig_ab: "2026-09-01" }, { id: "pq", fahrschule_id: S.preise[0].fahrschule_id, art: "pruefung_praxis", klasse: null, bezeichnung: "Vorstellung zur praktischen Prüfung", einheit: "pauschal", betrag_cent: 12000, gueltig_ab: "2026-12-01" });
      return [schuelerPreisTag(x), k(x), k(Object.assign({}, x, { erstellt_am: "2026-12-02T08:00:00Z" })), k(Object.assign({}, x, { vertrag_am: "2026-12-02" })), zmPruefPreis(x, "praxis", null), zmPruefPreis(Object.assign({}, x, { vertrag_am: "2026-12-02" }), "praxis", null)]; });
    pruefe("H3 Preiserhöhung am 1.12.: Schüler ohne Vertragsdatum behält 60 €, später angelegt 63 €, Zahlungsmail nimmt den Vertragspreis", JSON.stringify(p) === '["2026-08-15",[6000],[6300],[6300],100,120]', JSON.stringify(p));
    const leer = await page.evaluate(async () => { const alt = [S.preise, S.pakete], aus = []; S.preise = []; S.pakete = []; S.prRundeFs = null; aus.push(prRundeDa()); await rdSpaltenProbe(); aus.push(prRundeDa()); [S.preise, S.pakete] = alt; return aus; });
    pruefe("H4a leere Preisliste: einmal nachfragen, dann kennt die Seite „Flat“ und Preisrunden", JSON.stringify(leer) === "[false,true]", JSON.stringify(leer));
    const altHtml = await page.evaluate(() => { const g = window.rdGeplantHTML, b = window.rdBinde, d = window.prRundeDa; try { window.rdGeplantHTML = undefined; window.rdBinde = undefined; window.prRundeDa = () => false; const e = document.createElement("div"); e.innerHTML = renderPreise(); bindePreise(e); return !!e.querySelector("#prNeu") && !e.querySelector("#prRunde"); } catch (x) { return String(x); } finally { window.rdGeplantHTML = g; window.rdBinde = b; window.prRundeDa = d; } });
    pruefe("H4b altes buero.html ohne die neue Datei: Preise-Seite geht trotzdem", altHtml === true, altHtml);
    const q = await page.evaluate(() => { const fs = S.preise[0].fahrschule_id, z = (art, einheit, cent, ab) => ({ id: art + ab, fahrschule_id: fs, art, klasse: null, bezeichnung: art === "simulator" ? "Simulator" : "Reaktivierung", einheit, betrag_cent: cent, gueltig_ab: ab });
      const ohne = { vertrag_am: null, erstellt_am: "2026-08-14T10:00:00Z" }, aus = [];
      S.preise.push(z("simulator", "45min", 2000, "2026-01-01")); aus.push(vkVorschlag("simulator")); S.preise[S.preise.length - 1].einheit = "flat"; S.preise[S.preise.length - 1].betrag_cent = 15900; aus.push(vkVorschlag("simulator"));
      S.preise.push(z("reaktivierung", "pauschal", 25000, "2026-10-01")); aus.push(reaktBetrag(ohne));
      S.preise.push(z("reaktivierung", "pauschal", null, "2026-01-01")); aus.push(reaktBetrag(ohne)); aus.push(reaktBetrag({ vertrag_am: "2026-08-14" })); return aus; });
    pruefe("H4 Verkauf Simulator-Flat nimmt nie den Preis je Sitzung; Reaktivierung ohne Vertragsdatum nimmt den frühesten Preis", JSON.stringify(q) === "[149,159,250,250,0]", JSON.stringify(q));
    await ctx.close();
  }
} finally { await browser.close(); server.close(); }
console.log(`\n${ok} ok, ${schlecht} Fehler`);
process.exit(schlecht ? 1 : 0);
