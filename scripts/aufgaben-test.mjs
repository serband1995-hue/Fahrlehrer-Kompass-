// R3 T2: Aufgaben im Büro. Kachel, Seite #aufgaben mit Filtern, Anlegen (Fahrlehrer, Uhrzeit, Notiz), Bearbeiten, Erledigen,
// Papierkorb, Aufgabe aus einer Frist (nicht doppelt), Akte, Zurück-Taste, alte Datenbank. Attrappe statt Datenbank, erfundene Daten.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/aufgaben-test.mjs [Ordner für Fotos]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const FOTOS = process.argv[2] || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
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
let probleme = 0;
const ok = (b, t) => { if (b) console.log("ok ", t); else { probleme++; console.log("FEHLER:", t); } };

async function oeffne({ breite = 1366, hoehe = 860, hash = "#heute", ohneSpalten = false }) {
  const HEUTE = new Date().toLocaleDateString("sv-SE");
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe } });
  const page = await ctx.newPage();
  const konsole = [];
  page.on("console", (m) => { if (m.type() === "error" && !/\/logos\//.test((m.location() || {}).url || "")) konsole.push(m.text()); });
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  // die Testdaten der Attrappe selbst bauen (bauDaten steckt im Skript)
  await page.addInitScript(([h, alt]) => {
    let daten;
    Object.defineProperty(window, "__FAKE", { configurable: true, get() {
      if (!daten) { const d = bauDaten(h); daten = { tabellen: d.tabellen, konten: d.konten, session: { user: { id: "bu-1", email: "bu-1@example.org" } } };
        const g = (() => { const x = new Date(h + "T12:00:00"); x.setDate(x.getDate() - 2); return x.toLocaleDateString("sv-SE"); })();
        const z = (id, text, mehr) => Object.assign({ id, fahrschule_id: "fs-test-1", schueler_id: null, text, heute: false, faellig_am: null, fuer_person_id: null, von_person_id: "bp-1", dringend: false, erstellt_am: new Date().toISOString() }, mehr);
        daten.tabellen.schueler_aufgaben = [z("ag-1", "Zurückrufen wegen Termin Muster", { schueler_id: "s3", faellig_am: g }), z("ag-2", "Ordner sortieren Muster"), z("ag-3", "Nur für Noah Muster", { fuer_person_id: "bp-2", faellig_am: h }),
          z("ag-4", "https://example.org/" + "a".repeat(200), { notiz: "https://example.org/" + "b".repeat(300), schueler_id: "s3" })];
        if (alt) daten.spaltenFehlen = { schueler_aufgaben: ["geloescht_am"] }; }
      return daten;
    }, set(v) { daten = v; } });
  }, [HEUTE, ohneSpalten]);
  await page.goto(basis + "buero.html" + hash);
  const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 4000 }).catch(() => null);
  if (frage) { await page.click(`#werListe button:has-text("Paula Muster")`); await page.keyboard.type("7352", { delay: 20 }); }
  await page.waitForFunction(() => typeof S !== "undefined" && !!S.geladenAm);
  await page.waitForTimeout(300);
  return { page, ctx, konsole, HEUTE };
}
const tab = (page) => page.evaluate(() => window.__FAKE.tabellen.schueler_aufgaben);
const offenZu = async (page) => { for (let i = 0; i < 4; i++) { if (!(await page.$("dialog[open]"))) return; await page.waitForTimeout(200); } };
const foto = async (page, n) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, n + ".png"), fullPage: true }); };

{
  const { page, ctx, konsole, HEUTE } = await oeffne({});
  ok(await page.evaluate(() => S.aufgabenNeu === true), "neue Spalten erkannt");
  const kachel = await page.textContent("[data-kz=aufgaben]");
  ok(/Aufgaben offen/.test(kachel) && /heute fällig: \d+ · überfällig: \d+/.test(kachel), "Kachel: offen / heute / überfällig");
  await foto(page, "heute");
  await page.click("[data-kz=aufgaben]"); await page.waitForTimeout(200);
  ok(await page.evaluate(() => location.hash === "#aufgaben?f=alle" && $("titel").textContent === "Aufgaben"), "Kachel öffnet die Liste");
  const zahl = async () => page.locator("[data-agseite] .aufgabe-zeile").count();
  const alle = await zahl();
  ok(alle === Number((kachel.match(/Aufgaben offen\s*(\d+)/) || [])[1]), "Liste „Alle“ so lang wie die Kachel-Zahl");
  await page.click('a.tab:text("Überfällig")'); await page.waitForTimeout(150);
  ok((await zahl()) >= 1 && (await zahl()) < alle, "Filter überfällig");

  // Zurück-Taste schließt das Fenster, nicht die Seite
  await page.click("#agNeu"); await page.waitForSelector("dialog[open]");
  await page.goBack(); await page.waitForTimeout(300);
  ok(!(await page.$("dialog[open]")) && (await page.evaluate(() => location.hash.startsWith("#aufgaben"))), "Zurück schließt nur das Fenster");

  // Neue Aufgabe an einen Fahrlehrer mit Uhrzeit und Notiz
  await page.click("#agNeu");
  const fl = await page.evaluate(() => agLehrer()[0]);
  await page.fill('dialog [name="text"]', "Winterreifen holen Muster");
  await page.selectOption('dialog [name="fuer"]', "p:" + fl.id);
  await page.fill('dialog [name="faellig"]', HEUTE);
  await page.fill('dialog [name="uhr"]', "23:59");
  await page.fill('dialog [name="notiz"]', "Bei der Werkstatt Muster");
  await foto(page, "neu");
  await page.click("dialog footer button[value=ok]"); await offenZu(page);
  let a = (await tab(page)).find((x) => x.text === "Winterreifen holen Muster");
  ok(a && a.fuer_profil_id === fl.id && !a.fuer_person_id && a.faellig_um === "23:59" && a.notiz === "Bei der Werkstatt Muster", "an Fahrlehrer mit Uhrzeit und Notiz gespeichert");
  await page.click('a.tab:text("Meine")'); await page.waitForTimeout(150);
  ok(!/Winterreifen/.test(await page.textContent("[data-agseite]")), "„Meine“ zeigt Fahrlehrer-Aufgabe nicht");
  await page.click('a.tab:text("Alle")'); await page.waitForTimeout(150);
  const zeile = page.locator(".aufgabe-zeile", { hasText: "Winterreifen" });
  ok(/23:59 Uhr/.test(await zeile.textContent()) && (await zeile.textContent()).includes(fl.name), "Zeile zeigt Uhrzeit und Fahrlehrer");

  // Bearbeiten
  await zeile.locator("[data-hagbearb]").click();
  await page.fill('dialog [name="text"]', "Sommerreifen holen Muster");
  await page.fill('dialog [name="uhr"]', "");
  await page.click("dialog footer button[value=ok]"); await offenZu(page);
  a = (await tab(page)).find((x) => x.id === a.id);
  ok(a.text === "Sommerreifen holen Muster" && a.faellig_um === null && a.fuer_profil_id === fl.id, "bearbeiten speichert, Zuständigkeit bleibt");

  // Erledigen, Liste „Erledigt“, wieder öffnen
  await page.locator(".aufgabe-zeile", { hasText: "Sommerreifen" }).locator("[data-hagerledigt]").click(); await page.waitForTimeout(250);
  ok(!!(await tab(page)).find((x) => x.id === a.id).erledigt_am, "erledigt");
  await page.click('a.tab:text("Erledigt")'); await page.waitForTimeout(150);
  const er = page.locator(".aufgabe-zeile", { hasText: "Sommerreifen" });
  ok(/erledigt \d\d\.\d\d\.\d{4}/.test(await er.textContent()), "Erledigt-Liste mit Datum");
  await er.locator("[data-hagoeffnen]").click(); await page.waitForTimeout(250);
  ok(!(await tab(page)).find((x) => x.id === a.id).erledigt_am, "wieder offen");

  // Löschen → Papierkorb → wiederherstellen → endgültig
  await page.click('a.tab:text("Alle")'); await page.waitForTimeout(150);
  await page.locator(".aufgabe-zeile", { hasText: "Sommerreifen" }).locator("[data-hagweg]").click(); await page.waitForTimeout(300);
  ok(!!(await tab(page)).find((x) => x.id === a.id).geloescht_am && /Papierkorb \(1\)/.test(await page.textContent("#agKorb summary")), "Löschen legt in den Papierkorb");
  await page.click("#agKorb summary");
  await page.click(`[data-agzurueck="${a.id}"]`); await page.waitForTimeout(300);
  ok(!(await tab(page)).find((x) => x.id === a.id).geloescht_am, "wiederhergestellt");
  await page.locator(".aufgabe-zeile", { hasText: "Sommerreifen" }).locator("[data-hagweg]").click(); await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.getElementById("agKorb").open) && /wird in 7 Tagen endgültig gelöscht/.test(await page.textContent("#agKorb")), "Papierkorb bleibt offen und zeigt die Resttage");
  await page.check("#agKorb [data-pkalle]"); await page.click('#agKorb [data-pkviele="zurueck"]'); await page.waitForTimeout(300);
  ok(!(await tab(page)).find((x) => x.id === a.id).geloescht_am, "mehrere zusammen wiederhergestellt");
  await page.locator(".aufgabe-zeile", { hasText: "Sommerreifen" }).locator("[data-hagweg]").click(); await page.waitForTimeout(300);
  await page.click(`[data-agendg="${a.id}"]`);
  await page.click("dialog footer button[value=ok]"); await page.waitForTimeout(300);
  ok(!(await tab(page)).some((x) => x.id === a.id), "endgültig gelöscht");

  // Aufgabe aus einer Frist, kein zweiter Knopf, Frist bleibt
  await page.evaluate(() => { location.hash = "#fristen"; }); await page.waitForTimeout(300);
  const knopf = page.locator("#ansicht [data-agfrist]").first();
  ok((await knopf.count()) === 1, "Fristen: Knopf „Als Aufgabe“");
  const schl = await knopf.getAttribute("data-agfrist");
  const zeilenVor = await page.locator("#ansicht table tbody tr").count();
  await knopf.click();
  ok((await page.inputValue('dialog [name="text"]')).includes(":") && (await page.inputValue('dialog [name="schueler"]')) !== "", "Fenster vorausgefüllt mit Schüler");
  await page.click("dialog footer button[value=ok]"); await offenZu(page); await page.waitForTimeout(200);
  ok((await tab(page)).some((x) => x.frist_schluessel === schl), "Aufgabe merkt sich die Frist");
  ok((await page.locator(`#ansicht [data-agfrist="${schl}"]`).count()) === 0 && (await page.locator(`#ansicht [data-agfristda="${schl}"]`).count()) === 1, "nicht doppelt: statt Knopf „Aufgabe offen“");
  ok((await page.locator("#ansicht table tbody tr").count()) === zeilenVor, "Fristen-Liste unverändert (Aufgabe ist keine Frist)");
  await foto(page, "fristen");
  await page.evaluate(() => { location.hash = "#fristen?ansicht=bald"; }); await page.waitForTimeout(300);
  ok((await page.locator("#ansicht [data-baldliste] [data-agfrist], #ansicht [data-baldliste] [data-agfristda]").count()) >= 1, "„Läuft bald ab“ hat den Knopf");

  // Akte: offene Aufgaben zum Schüler, neue mit Fahrlehrer
  await page.evaluate(() => { location.hash = "#akte?id=s3&reiter=notizen"; }); await page.waitForTimeout(400);
  ok(/Zurückrufen wegen Termin/.test(await page.textContent("#aufgabenBlock")), "Akte zeigt offene Aufgaben");
  await page.fill("#agText", "Passfoto nachreichen Muster");
  await page.fill("#agNotiz", "bis Freitag");
  await page.selectOption("#agFuer", "p:" + fl.id);
  await page.click("#agSpeichern"); await page.waitForTimeout(300);
  ok((await tab(page)).some((x) => x.schueler_id === "s3" && x.fuer_profil_id === fl.id && x.notiz === "bis Freitag"), "Aufgabe aus der Akte gespeichert");
  // angefangene Notiz und Uhrzeit: nach Browser-Zurück wieder da
  await page.fill("#agText", "Halb fertig Muster"); await page.fill("#agNotiz", "angefangene Notiz"); await page.fill("#agDatum", HEUTE); await page.fill("#agUhr", "14:15");
  await page.goBack(); await page.waitForTimeout(300);
  await page.goForward(); await page.waitForTimeout(400);
  ok((await page.inputValue("#agNotiz")) === "angefangene Notiz" && (await page.inputValue("#agUhr")) === "14:15" && (await page.inputValue("#agDatum")) === HEUTE, "Akte: Notiz und Uhrzeit nach Zurück wieder da");
  await page.evaluate(() => $("ansicht").querySelectorAll("textarea, #agUhr, #agDatum").forEach((f) => { f.value = ""; }));
  // archivierter Schüler: die Aufgabe des Fahrlehrers bleibt im Büro sichtbar
  ok(await page.evaluate((id) => { const s = S.schueler.find((x) => x.id === "s3"), alt = aktiveSchueler; const n = offeneAufgabenAlle(); window.aktiveSchueler = () => alt().filter((x) => x !== s);
    const m = offeneAufgabenAlle(); window.aktiveSchueler = alt; return m.some((a) => a.schueler_id === "s3" && a.fuer_profil_id === id) && !m.some((a) => a.id === "ag-4") && n.some((a) => a.id === "ag-4"); }, fl.id), "archivierter Schüler: Fahrlehrer-Aufgabe bleibt");
  // Fahrlehrer-Frist: Fahrlehrer vorbelegt, je Frist-Art ein eigener Knopf
  await page.evaluate(([id, h]) => { const l = S.lehrer.find((x) => x.id === id); l.fortbildung_bis = KR.addDaysISO(h, 10); l.sz95_bis = KR.addDaysISO(h, 10); location.hash = "#fristen?ansicht=bald"; }, [fl.id, HEUTE]);
  await page.waitForTimeout(400);
  const fk = page.locator(`#ansicht [data-agwer="fahrlehrer"][data-agid="${fl.id}"]`);
  const vorher = await fk.count();
  await fk.first().click();
  ok((await page.inputValue('dialog [name="fuer"]')) === "p:" + fl.id, "Fahrlehrer-Frist: Fahrlehrer vorbelegt");
  await page.click("dialog footer button[value=ok]"); await offenZu(page); await page.waitForTimeout(300);
  ok(vorher >= 2 && (await fk.count()) === vorher - 1, "nur diese Frist-Art ist „Aufgabe offen“");
  // Prüfung beim Laden noch offen: Löschen geht trotzdem in den Papierkorb
  await page.evaluate(async () => { const a = S.aufgaben.find((x) => x.id === "ag-2"); a.geloescht_am = null; const merk = S.aufgabenNeu; S.aufgabenNeu = undefined; await loescheAufgabe("ag-2", () => {}); S.aufgabenNeu = merk; });
  ok(!!((await tab(page)).find((x) => x.id === "ag-2") || {}).geloescht_am, "Löschen nie sofort endgültig");
  ok(!konsole.length, "keine Konsolenfehler " + konsole.join(" | "));
  await ctx.close();
}
// Handy: nichts ragt über den Rand
for (const breite of [360, 412]) {
  const { page, ctx, konsole } = await oeffne({ breite, hoehe: 800, hash: "#aufgaben?f=alle" });
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${breite} px: kein seitliches Wischen (auch mit langem Link)`);
  const klein = await page.evaluate(() => [...document.querySelectorAll("#ansicht .aufgabe-zeile .knopf, #ansicht [data-agseite] .tab, #agNeu, #agKorb summary")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent.trim()));
  ok(!klein.length, `${breite} px: Knöpfe mindestens 44 px ${klein.join()}`);
  await page.evaluate(() => { location.hash = "#akte?id=s3&reiter=notizen"; }); await page.waitForTimeout(400);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${breite} px: Akte ohne seitliches Wischen`);
  await page.evaluate(() => { location.hash = "#aufgaben?f=alle"; }); await page.waitForTimeout(300);
  await page.click("#agNeu"); await page.waitForSelector("dialog[open]");
  ok(await page.evaluate(() => document.querySelector("dialog[open] .dialog-inhalt").scrollWidth <= document.querySelector("dialog[open] .dialog-inhalt").clientWidth + 1), `${breite} px: Fenster passt`);
  await foto(page, "handy-neu-" + breite);
  await page.goBack(); await page.waitForTimeout(300);
  await foto(page, "handy-" + breite);
  ok(!konsole.length, `${breite} px: keine Konsolenfehler ` + konsole.join(" | "));
  await ctx.close();
}
// Alte Datenbank (Migration fehlt): alles wie vorher
{
  const { page, ctx, konsole } = await oeffne({ ohneSpalten: true });
  ok(await page.evaluate(() => S.aufgabenNeu === false), "alte Datenbank erkannt");
  ok((await page.locator("[data-kz=aufgaben]").count()) === 0, "keine Kachel");
  await page.click("#agNeu");
  ok((await page.locator('dialog [name="notiz"], dialog [name="uhr"], dialog optgroup').count()) === 0, "Fenster wie vorher");
  await page.fill('dialog [name="text"]', "Alt Muster"); await page.click("dialog footer button[value=ok]"); await offenZu(page);
  const a = (await tab(page)).find((x) => x.text === "Alt Muster");
  ok(a && !("fuer_profil_id" in a) && !("notiz" in a), "speichert ohne neue Spalten");
  await page.locator(".aufgabe-zeile", { hasText: "Alt Muster" }).locator("[data-hagweg]").click(); await page.waitForTimeout(300);
  ok(!(await tab(page)).some((x) => x.text === "Alt Muster"), "Löschen wie vorher");
  await page.evaluate(() => { location.hash = "#fristen"; }); await page.waitForTimeout(300);
  ok((await page.locator("#ansicht [data-agfrist]").count()) === 0, "kein Frist-Knopf");
  await page.evaluate(() => { location.hash = "#aufgaben"; }); await page.waitForTimeout(300);
  ok(await page.evaluate(() => $("titel").textContent === "Heute"), "Seite „Aufgaben“ gibt es nicht");
  ok(!konsole.length, "keine Konsolenfehler " + konsole.join(" | "));
  await ctx.close();
}
await browser.close();
server.close();
console.log(probleme ? `${probleme} Fehler` : "Aufgaben-Test: alles in Ordnung");
process.exit(probleme ? 1 : 0);
