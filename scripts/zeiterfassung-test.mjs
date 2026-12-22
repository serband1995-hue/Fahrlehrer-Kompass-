// R3 T3 Zeiterfassung: Büro (Leitung und Büro-Person mit PIN) und App (Fahrlehrer am Handy).
// Attrappe statt Datenbank (buero-vorfuehrung.js), nichts geht ins Netz, nur erfundene Namen.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/zeiterfassung-test.mjs     (Bilder: FOTOS=kontrolle-bilder/zeit …)
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
process.env.TZ = "Europe/Berlin"; // Testzeiten wie im Browser (deutsche Ortszeit), auch auf dem GitHub-Rechner (UTC)
const require = createRequire(import.meta.url);
const { bauDaten } = require("../buero-vorfuehrung.js");
const ZK = require("../zeit-kern.js");
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const HEUTE = ZK.tagVon(Date.now());
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" });
    res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const fake = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const FOTOS = process.env.FOTOS ? join(ROOT, process.env.FOTOS) : null;
if (FOTOS) await mkdir(FOTOS, { recursive: true });
const foto = async (page, name) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, name + ".png"), fullPage: true }); };
let rot = 0, gruen = 0;
const pruefe = (bed, text) => { if (bed) { gruen++; console.log("GRÜN  " + text); } else { rot++; console.log("ROT   " + text); } };
const warte = (page, ms = 500) => page.waitForTimeout(ms);
const tab = (page, name) => page.evaluate((n) => JSON.parse(JSON.stringify(window.__FAKE.tabellen[n] || [])), name);
const AN = { arbeitszeit_einstellungen: [{ fahrschule_id: "fs-test-1", aktiv: true }] };
const gestern = ZK.tagPlus(HEUTE, -1);
const eintrag = (id, art, pid, name, datum, von, bis) => ({ id, fahrschule_id: "fs-test-1", person_art: art, person_id: pid, person_name: name, datum,
  beginn: ZK.zeitpunkt(datum, von), ende: bis ? ZK.zeitpunkt(datum, bis) : null, pausen: [], grund: null, nachtraeglich: false, geaendert_am: "2026-01-01T00:00:00Z", geloescht_am: null });

async function kontext(breite, hoehe) {
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, timezoneId: "Europe/Berlin", locale: "de-DE", serviceWorkers: "block", acceptDownloads: true });
  const page = await ctx.newPage();
  const konsole = [];
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.route(/supabase\.co/, (r) => r.abort());
  return { ctx, page, konsole };
}

/* ---------- Büro-Seite ---------- */
async function buero({ nutzer = "ad-1", extra = {}, breite = 1366, hash = "", pin = null }) {
  const { ctx, page, konsole } = await kontext(breite, 900);
  const daten = bauDaten(HEUTE);
  Object.assign(daten.tabellen, extra);
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.addInitScript(([d, s]) => { window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: s }; }, [daten, { user: { id: nutzer, email: nutzer + "@example.org" } }]);
  await page.goto(basis + "buero.html" + hash);
  await warte(page, 900);
  if (pin) {
    await page.click(`#werListe button:has-text("${pin[0]}")`);
    await page.keyboard.type(pin[1], { delay: 20 });
    await warte(page, 900);
  }
  return { ctx, page, konsole };
}
const geheZu = async (page, hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await warte(page, 700); };
const navHat = (page) => page.evaluate(() => [...document.querySelectorAll("nav a")].some((a) => a.getAttribute("href") === "#arbeitszeit"));

console.log("Rechnen");
{
  const vor = ZK.tagPlus(HEUTE, -3);
  const offen = eintrag("o", "profil", "x", "X", vor, "08:00", null), zu = eintrag("g", "profil", "x", "X", vor, "05:00", "07:00");
  const t = ZK.tag([zu, offen]), m = ZK.monat([offen]);
  pruefe(t.arbeit === 120 && t.pause === 0 && t.offen, "vergessener Eintrag zählt nicht als Arbeitszeit, bleibt „offen“");
  pruefe(m.arbeit === 0 && m.anzahlTage === 0 && m.offen === 1 && m.tage.length === 1, "Monat: nur offener Tag zählt nicht mit (wie im Export)");
  const sek = eintrag("s", "profil", "x", "X", vor, "08:00", "16:00");
  sek.beginn = new Date(Date.parse(sek.beginn) + 50000).toISOString(); sek.ende = new Date(Date.parse(sek.ende) + 10000).toISOString();
  pruefe(ZK.tag([sek]).arbeit === 480, "Sekunden: 08:00–16:00 ergibt 8:00");
  const f = (b, e) => ZK.ausFormular({ datum: vor, beginn: b, ende: e, pausen: [] });
  pruefe(f("08:00", "07:00").frage === "Über Mitternacht, 23:00 Std. Richtig?", "Ende vor Beginn: Rückfrage");
  pruefe(!f("22:00", "04:00").frage && !!f("22:00", "04:00").ende && !f("06:00", "20:00").frage, "kurze Nachtschicht und langer Tag ohne Rückfrage");
}

console.log("Büro: ausgeschaltet");
{
  const { ctx, page, konsole } = await buero({});
  pruefe(!(await navHat(page)), "kein Menüpunkt „Arbeitszeit“");
  pruefe((await page.locator(".zeit-karte").count()) === 0, "keine Stempel-Karte auf „Heute“");
  await geheZu(page, "#einstellungen?thema=zeiterfassung");
  await warte(page);
  pruefe((await page.locator("[data-zeitschalter]").innerText().catch(() => "")) === "Einschalten", "Einstellungen: Schalter steht auf „Einschalten“");
  await page.click("[data-zeitschalter]");
  await warte(page, 900);
  pruefe((await tab(page, "arbeitszeit_einstellungen"))[0]?.aktiv === true, "Einschalten speichert");
  pruefe(await navHat(page), "Menüpunkt erscheint sofort");
  await page.click("[data-zeitschalter]");
  await warte(page, 900);
  pruefe(!(await navHat(page)), "Ausschalten: Menüpunkt wieder weg");
  pruefe(!konsole.length, "keine JS-Fehler " + konsole.join(" | "));
  await ctx.close();
}

console.log("Büro: Leitung");
{
  const extra = Object.assign({}, AN, { arbeitszeiten: [eintrag("z-fl1", "profil", "fl-1", "Anton Muster", gestern, "08:00", "16:00")] });
  const { ctx, page, konsole } = await buero({ extra });
  await page.click('.zeit-karte [data-bzeit="beginn"]');
  await warte(page, 900);
  let z = (await tab(page, "arbeitszeiten")).find((x) => x.person_id === "ad-1");
  pruefe(!!z && !z.ende && z.person_art === "profil", "Leitung stempelt „Beginn“ für sich");
  pruefe((await page.locator(".zeit-karte").innerText()).includes("Im Dienst seit"), "Status „Im Dienst seit“ sichtbar");
  await page.click('.zeit-karte [data-bzeit="pause"]'); await warte(page, 900);
  await page.click('.zeit-karte [data-bzeit="weiter"]'); await warte(page, 900);
  await page.click('.zeit-karte [data-bzeit="ende"]'); await warte(page, 900);
  z = (await tab(page, "arbeitszeiten")).find((x) => x.person_id === "ad-1");
  pruefe(!!z.ende && z.pausen.length === 1 && !!z.pausen[0].bis, "Pause und Ende gespeichert");

  const monat = ZK.monatVon(gestern);
  await geheZu(page, `#arbeitszeit?monat=${monat}`);
  let t = await page.locator("#ansicht").innerText();
  pruefe(t.includes("Anton Muster") && t.includes("Mia Muster") && /8:00/.test(t), "Monatsübersicht: alle Personen mit Summe");
  await foto(page, "buero-uebersicht");
  await page.click('#bzInhalt a:has-text("Anton Muster")');
  await warte(page, 700);
  pruefe((await page.locator("#bzSumme").innerText()).includes("8:00"), "Ansicht je Person mit Summe");
  await page.click("[data-bzaendern]");
  await warte(page);
  await page.fill('dialog[open] input[name="ende"]', "17:00");
  await page.fill('dialog[open] input[name="grund"]', "Länger geblieben");
  await page.click("dialog[open] footer button[value=ok]");
  await warte(page, 900);
  z = (await tab(page, "arbeitszeiten")).find((x) => x.id === "z-fl1");
  pruefe(ZK.uhr(z.ende) === "17:00" && z.nachtraeglich, "Leitung ändert fremde Zeit, als nachträglich markiert");
  await page.click("[data-bzaendern]");
  await warte(page, 800);
  pruefe((await page.locator("#bzProtokoll").innerText()).includes("Länger geblieben"), "Änderungsprotokoll mit Grund sichtbar");
  await foto(page, "buero-aendern");
  await page.goBack(); await warte(page, 700);
  pruefe((await page.locator("dialog[open]").count()) === 0 && (await page.url()).includes("person=profil:fl-1"), "Zurück-Taste schließt nur das Fenster");
  await page.click("[data-bzaendern]"); await warte(page);
  await page.click("dialog[open] [data-pneu]");
  await page.setViewportSize({ width: 360, height: 780 }); await warte(page);
  pruefe((await page.evaluate(() => { const d = document.querySelector("dialog[open] .dialog-inhalt"); return d.scrollWidth - d.clientWidth; })) <= 1, "Fenster mit Pause passt auf 360 px");
  await foto(page, "buero-aendern-360");
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.click("dialog[open] footer [data-schliessen]"); await warte(page);
  await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page); // „Eingaben verwerfen?“ Ja
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#bzCsv")]);
  const csv = await readFile(await dl.path(), "utf8");
  pruefe(csv.includes("Anton Muster") || /anton/i.test(dl.suggestedFilename()), "CSV-Datei je Person und Monat (" + dl.suggestedFilename() + ")");
  pruefe(csv.includes("08:00") && csv.includes("17:00"), "CSV enthält Beginn und Ende");
  const [druck] = await Promise.all([ctx.waitForEvent("page"), page.click("#bzDruck")]);
  await warte(druck, 500);
  pruefe((await druck.locator("body").innerText()).includes("Arbeitszeitnachweis"), "Druckansicht „Arbeitszeitnachweis“");
  await druck.close();
  // Papierkorb
  await page.click("[data-bzaendern]"); await warte(page);
  await page.click("dialog[open] [data-weg]"); await warte(page, 900);
  pruefe(!!(await tab(page, "arbeitszeiten")).find((x) => x.id === "z-fl1").geloescht_am, "Löschen legt in den Papierkorb");
  await page.click("#bzInhalt summary"); await page.click("[data-bzzurueck]"); await warte(page, 900);
  pruefe(!(await tab(page, "arbeitszeiten")).find((x) => x.id === "z-fl1").geloescht_am, "Wiederherstellen holt zurück");
  await page.goBack(); await warte(page, 700);
  pruefe((await page.url()).includes("#arbeitszeit") && !(await page.url()).includes("person="), "Zurück führt zur Übersicht");
  pruefe(!konsole.length, "keine JS-Fehler " + konsole.join(" | "));
  await ctx.close();
}

console.log("Büro: Büro-Person mit PIN (Handy)");
{
  const extra = Object.assign({}, AN, { arbeitszeiten: [eintrag("z-fl1", "profil", "fl-1", "Anton Muster", gestern, "08:00", "16:00"), eintrag("z-offen", "buero", "bp-3", "Paula Muster", gestern, "07:00", null)] });
  const { ctx, page, konsole } = await buero({ nutzer: "bu-1", extra, breite: 360, pin: ["Paula Muster", "7352"] });
  let t = await page.locator(".zeit-karte").innerText().catch(() => "");
  pruefe(t.includes("Nicht ausgestempelt"), "Vergessen auszustempeln: Hinweis am nächsten Tag");
  await foto(page, "buero-handy-heute");
  await page.click('.zeit-karte [data-bzeit="nachtragen-offen"]'); await warte(page);
  await page.fill('dialog[open] input[name="ende"]', "15:30");
  await page.click("dialog[open] footer button[value=ok]"); await warte(page, 900);
  pruefe(ZK.uhr((await tab(page, "arbeitszeiten")).find((x) => x.id === "z-offen").ende) === "15:30", "Ende nachgetragen");
  await geheZu(page, `#arbeitszeit?monat=${ZK.monatVon(gestern)}&person=profil:fl-1`);
  pruefe((await page.locator("[data-bzaendern]").count()) === 0 && (await page.locator("#bzNeu").count()) === 0, "fremde Zeiten: nur ansehen, nicht ändern");
  await geheZu(page, `#arbeitszeit?monat=${ZK.monatVon(gestern)}&person=buero:bp-3`);
  pruefe((await page.locator("[data-bzaendern]").count()) === 1, "eigene Zeiten: ändern möglich");
  const breit = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  pruefe(breit <= 1, "360 px: nichts ragt seitlich hinaus (" + breit + ")");
  await geheZu(page, "#einstellungen?thema=zeiterfassung");
  pruefe((await page.locator("[data-zeitschalter]").count()) === 0, "Büro kann die Zeiterfassung nicht ein- oder ausschalten");
  pruefe(!konsole.length, "keine JS-Fehler " + konsole.join(" | "));
  await ctx.close();
}

console.log("Büro: Leitung am Handy");
for (const breite of [360, 412]) {
  const weg = Object.assign(eintrag("z-weg", "profil", "fl-1", "Anton Muster", gestern, "17:00", "18:00"), { geloescht_am: new Date().toISOString() });
  const mitPause = Object.assign(eintrag("z-fl1", "profil", "fl-1", "Anton Muster", gestern, "08:00", "16:00"), { pausen: [{ von: ZK.zeitpunkt(gestern, "12:00"), bis: ZK.zeitpunkt(gestern, "12:30") }] });
  const { ctx, page, konsole } = await buero({ extra: Object.assign({}, AN, { arbeitszeiten: [mitPause, weg] }), breite });
  const klein = () => page.evaluate(() => [...document.querySelectorAll(".zeit-seite .knopf, .zeit-seite .textknopf, .zeit-seite summary, dialog[open] .knopf")]
    .filter((e) => e.offsetParent).map((e) => [e.textContent.trim(), Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]).filter((x) => x[1] < 44 || x[2] < 44));
  const wischt = () => page.evaluate(() => [document.documentElement, ...document.querySelectorAll(".zeit-karten")].some((e) => e.scrollWidth - e.clientWidth > 1));
  await geheZu(page, `#arbeitszeit?monat=${ZK.monatVon(gestern)}`);
  pruefe(!(await wischt()), breite + " px: Monatsübersicht ohne seitliches Wischen");
  pruefe((await page.locator(".zeit-karten tr", { hasText: "Anton Muster" }).locator("td.zk-std").isVisible()) && (await page.locator("#bzInhalt").innerText()).includes("7:30"), breite + " px: Name und Stunden sichtbar");
  pruefe((await page.locator("#bzInhalt").innerText()).includes("im Papierkorb: 1"), "Leitung sieht, wo etwas im Papierkorb liegt");
  let k = await klein(); pruefe(!k.length, breite + " px: Übersicht Tippflächen ≥ 44 " + JSON.stringify(k));
  await foto(page, "buero-uebersicht-" + breite);
  await geheZu(page, `#arbeitszeit?monat=${ZK.monatVon(gestern)}&person=profil:fl-1`);
  await page.click("#bzInhalt summary");
  pruefe(!(await wischt()), breite + " px: Personenseite ohne seitliches Wischen");
  pruefe((await page.locator("#bzInhalt").innerText()).includes("nach 2 Jahren endgültig entfernt"), "Papierkorb nennt 2 Jahre");
  k = await klein(); pruefe(!k.length, breite + " px: Personenseite Tippflächen ≥ 44 " + JSON.stringify(k));
  await foto(page, "buero-person-" + breite);
  await page.click("[data-bzaendern]"); await warte(page);
  await page.click("dialog[open] [data-pneu]");
  k = await klein(); pruefe(!k.length, breite + " px: Fenster Tippflächen ≥ 44 " + JSON.stringify(k));
  pruefe(!konsole.length, "keine JS-Fehler " + konsole.join(" | "));
  await ctx.close();
}

console.log("Büro: Nachtrag über Mitternacht und Grund");
{
  const vor = ZK.tagPlus(HEUTE, -3);
  const extra = Object.assign({}, AN, { arbeitszeiten: [Object.assign(eintrag("z-g", "profil", "fl-1", "Anton Muster", vor, "08:00", "10:00"), { grund: "früher" })] });
  const { ctx, page, konsole } = await buero({ extra });
  await geheZu(page, `#arbeitszeit?monat=${ZK.monatVon(vor)}&person=profil:fl-1`);
  await page.click("[data-bzaendern]"); await warte(page);
  await page.fill('dialog[open] input[name="ende"]', "07:00");
  await page.click("dialog[open] footer button[value=ok]"); await warte(page);
  pruefe((await page.locator("dialog[open]").last().innerText()).includes("Über Mitternacht, 23:00 Std. Richtig?"), "Rückfrage vor dem Speichern");
  await page.locator("dialog[open]").last().locator("footer [data-schliessen]").last().click(); await warte(page, 700);
  const lies = async () => (await tab(page, "arbeitszeiten")).find((x) => x.id === "z-g");
  pruefe(ZK.uhr((await lies()).ende) === "10:00" && (await page.locator("dialog[open]").count()) === 1, "„Nein“: nichts gespeichert, Fenster bleibt");
  await page.click("dialog[open] footer button[value=ok]"); await warte(page);
  await page.locator("dialog[open]").last().locator("button[value=ok]").click(); await warte(page, 900);
  const z = await lies();
  pruefe(ZK.uhr(z.ende) === "07:00" && z.grund === "früher", "„Ja“ speichert; leeres Grund-Feld lässt den alten Grund stehen");
  pruefe(!konsole.length, "keine JS-Fehler " + konsole.join(" | "));
  await ctx.close();
}

/* ---------- App (Fahrlehrer) ---------- */
async function app(extra, breite = 360, hoehe = 780) {
  const { ctx, page, konsole } = await kontext(breite, hoehe);
  const daten = bauDaten(HEUTE);
  Object.assign(daten.tabellen, extra);
  await page.addInitScript(([d]) => { window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: { user: { id: "fl-1", email: "anton@example.org" } } }; }, [daten]);
  await page.goto(basis + "index.html");
  await warte(page, 1200);
  await page.addScriptTag({ content: fake });
  await page.evaluate(async () => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    const supa = window.supabase.createClient(), user = window.__FAKE.session.user;
    window.getSupa = () => supa;
    localStorage.clear(); localStorage.setItem(OWNER_KEY, user.id); _dbEigentuemer = user.id;
    ensureDB(); DB.students = []; DB.lessons = []; DB.exams = [];
    _authUser = user;
    await afterLogin(user);
  });
  await warte(page, 1500);
  return { ctx, page, konsole };
}
const menuSichtbar = (page) => page.evaluate(() => { const b = document.querySelector('.nav-item[data-nav="zeit"]'); return !!b && getComputedStyle(b).display !== "none"; });

console.log("App: ausgeschaltet");
{
  const { ctx, page, konsole } = await app({});
  pruefe(!(await menuSichtbar(page)), "kein Menüpunkt „Zeiterfassung“");
  pruefe(!(await page.locator("#zeitKarte").isVisible().catch(() => false)), "keine Stempel-Karte auf „Heute“");
  pruefe(!konsole.length, "keine JS-Fehler " + konsole.join(" | "));
  await ctx.close();
}

console.log("App: eingeschaltet, Fahrlehrer am Handy");
{
  const extra = Object.assign({}, AN, { arbeitszeiten: [eintrag("z-ich", "profil", "fl-1", "Anton Muster", gestern, "08:00", "15:00"), eintrag("z-fremd", "profil", "fl-2", "Berta Muster", gestern, "09:00", "17:00")] });
  const { ctx, page, konsole } = await app(extra);
  pruefe(await menuSichtbar(page), "Menüpunkt „Zeiterfassung“ da");
  pruefe(await page.locator("#zeitKarte").isVisible(), "Stempel-Karte auf „Heute“");
  await page.click('#zeitKarte [data-zeit="beginn"]'); await warte(page, 900);
  let z = (await tab(page, "arbeitszeiten")).find((x) => x.person_id === "fl-1" && !x.ende);
  pruefe(!!z, "Beginn mit einem Tipp");
  pruefe((await page.locator("#zeitKarte").innerText()).includes("Im Dienst seit"), "laufender Status sichtbar");
  pruefe((await page.locator('#zeitKarte [data-stand="gruen"] .h2-live').count()) === 1, "laufend: fett mit grünem Punkt");
  await foto(page, "app-heute");
  await page.click('#zeitKarte [data-zeit="pause"]'); await warte(page, 900);
  pruefe((await page.locator("#zeitKarte").innerText()).includes("Pause seit"), "Pause läuft");
  pruefe((await page.locator('#zeitKarte [data-stand="gelb"]').count()) === 1, "Pause: gelb");
  await page.click('#zeitKarte [data-zeit="weiter"]'); await warte(page, 900);
  await page.click('#zeitKarte [data-zeit="ende"]'); await warte(page, 900);
  z = (await tab(page, "arbeitszeiten")).find((x) => x.id === z.id);
  pruefe(!!z.ende && z.pausen.length === 1 && !z.nachtraeglich, "Ende gespeichert, normales Stempeln gilt nicht als nachträglich");

  await page.click('#zeitKarte [data-zeit="seite"]'); await warte(page, 1200);
  pruefe((await page.locator("#tbTitle").innerText()) === "Zeiterfassung", "Seite „Zeiterfassung“ offen");
  if (ZK.monatVon(gestern) !== ZK.monatVon(HEUTE)) { await page.click("#zeitZurueckM"); await warte(page, 800); }
  let t = await page.locator("#zeitSeite").innerText();
  pruefe(t.includes("08:00–15:00") && !t.includes("09:00–17:00"), "nur die eigenen Zeiten");
  await foto(page, "app-seite");
  await page.click('[data-zeile="z-ich"]'); await warte(page);
  await page.fill("#zfEnde", "16:00"); await page.click("#zfOk"); await warte(page, 900);
  pruefe(ZK.uhr((await tab(page, "arbeitszeiten")).find((x) => x.id === "z-ich").ende) === "16:00", "eigene Zeit korrigiert");
  await page.click('[data-zeile="z-ich"]'); await warte(page, 900);
  pruefe((await page.locator("#zfProtokoll").innerText()).length > 10, "Änderungsprotokoll sichtbar");
  await foto(page, "app-aendern");
  await page.goBack(); await warte(page, 700);
  pruefe(!(await page.evaluate(() => sheetOffen())) && (await page.locator("#zeitSeite").count()) === 1, "Zurück-Taste schließt nur das Blatt");
  const breit = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  pruefe(breit <= 1, "360 px: nichts ragt seitlich hinaus (" + breit + ")");
  await page.goBack(); await warte(page, 900);
  pruefe((await page.locator("#zeitSeite").count()) === 0 && page.url().startsWith(basis), "Zurück führt zu „Heute“, App bleibt offen");
  pruefe(!konsole.length, "keine JS-Fehler " + konsole.join(" | "));
  await ctx.close();
}

console.log("App: vergessen, einziger Eintrag, online, Schalter aus");
{
  const extra = Object.assign({}, AN, { arbeitszeiten: [eintrag("z-alt", "profil", "fl-1", "Anton Muster", ZK.tagPlus(HEUTE, -2), "08:00", null)] });
  const { ctx, page, konsole } = await app(extra);
  pruefe((await page.locator('#zeitKarte [data-stand="rot"]').innerText().catch(() => "")).includes("Nicht ausgestempelt"), "vergessen: rot");
  const setze = (fn) => page.evaluate(fn);
  await setze(() => { window.__FAKE.tabellen.arbeitszeiten.length = 0; window.dispatchEvent(new Event("online")); });
  await warte(page, 900);
  pruefe((await page.locator("#zeitKarte").innerText()).includes("Noch nicht gestempelt"), "online: Karte lädt neu");
  await page.click('#zeitKarte [data-zeit="beginn"]'); await warte(page, 900);
  await page.click('#zeitKarte [data-zeit="ende"]'); await warte(page, 900);
  await page.click('#zeitKarte [data-zeit="seite"]'); await warte(page, 1200);
  await page.click("[data-zeile]"); await warte(page);
  await page.click("#zfWeg"); await warte(page, 900);
  pruefe((await page.locator("#zeitKarte").innerText()).includes("Noch nicht gestempelt"), "einzigen Eintrag gelöscht: „Noch nicht gestempelt“");
  await setze(() => { window.__FAKE.tabellen.arbeitszeit_einstellungen[0].aktiv = false; });
  const n = (await tab(page, "arbeitszeiten")).length;
  await page.click('#zeitKarte [data-zeit="beginn"]'); await warte(page, 900);
  pruefe((await tab(page, "arbeitszeiten")).length === n && !(await menuSichtbar(page)), "inzwischen ausgeschaltet: kein Stempel, Menüpunkt weg");
  pruefe(await page.evaluate(() => document.querySelector('.nav-item[data-nav="zeit"]').hidden), "Menüpunkt trägt „hidden“");
  pruefe(!konsole.length, "keine JS-Fehler " + konsole.join(" | "));
  await ctx.close();
}

await browser.close();
server.close();
console.log(`\n${gruen} grün, ${rot} rot`);
process.exit(rot ? 1 : 0);
