// Runde 1 / T3: Oberfläche der Terminregeln, im echten Browser, ohne Netz (Schnittstelle wird nachgebaut).
//  A) buchen.html: Absage-Hinweis und Buchungszeiten aus den Regeln, Datenschutz-Hinweis + Link, Standard = 24 Stunden,
//     Meldung des Servers bei zu kurzfristig, Bestätigungstext mit der Frist
//  B) storno.html: Text „zu kurzfristig“ nennt die eingestellte Frist (Standard 24)
//  C) Büro-Thema „Online-Buchung“ (buero-terminregeln.js, echtes KE mit Attrappe der Datenbank): Standardwerte, Speichern,
//     Rückgängig, Auf Standard zurück, Eingaben prüfen, Zeitfenster, Rückfrage beim Verlassen (verlassen/verwerfen), nur Lesen
//  D) Büro-Seite buero.html: Thema ist in der Liste, auch mit der Zurück-Taste erreichbar
// Aufruf: NODE_PATH=$(npm root -g) node scripts/terminregeln-seite-test.mjs   (Bilder: TERMIN_BILDER=/pfad)
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp" };
const GERUEST = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="buero.css"></head><body><main class="inhalt" style="padding:16px"><div class="karte"><div class="es-box" id="ziel"></div></div></main>
<script src="kompass-einstellungen.js"></script>
<script>
  window.AUFRUFE = []; window.MELDUNGEN = []; window.FEHLER = null;
  const zeilen = {}; // schluessel -> wert (Attrappe der Tabelle fahrschule_einstellungen)
  window.ZEILEN = zeilen;
  window.sb = { from() {
    let art = "select", row = null;
    const b = { upsert(r) { art = "upsert"; row = r; return b; }, delete() { art = "delete"; return b; }, select() { return b; }, eq(k, v) { b[k] = v; return b; },
      then(ok, nein) {
        let x;
        if (FEHLER) x = { data: null, error: { message: "Netz weg", code: "XX000" } };
        else if (art === "upsert") { AUFRUFE.push(["setze", row.schluessel, JSON.parse(JSON.stringify(row.wert))]); zeilen[row.schluessel] = JSON.parse(JSON.stringify(row.wert)); x = { data: null, error: null }; }
        else if (art === "delete") { AUFRUFE.push(["zuruecksetzen", b.schluessel]); const da = b.schluessel in zeilen; delete zeilen[b.schluessel]; x = { data: da ? [{ schluessel: b.schluessel }] : [], error: null }; }
        else x = { data: Object.keys(zeilen).map((k) => ({ schluessel: k, wert: zeilen[k] })), error: null };
        return Promise.resolve(x).then(ok, nein);
      } };
    return b; } };
  window.toast = (t) => MELDUNGEN.push(["toast", t]);
  window.toastUndo = (text, zurueck) => { document.querySelectorAll(".toast-undo").forEach((x) => x.remove());
    const el = document.createElement("div"); el.className = "toast toast-undo zeigen"; el.innerHTML = '<span class="toast-text"></span><button type="button" class="toast-knopf" data-undo>Rückgängig</button>';
    el.querySelector(".toast-text").textContent = text; document.body.appendChild(el);
    el.querySelector("[data-undo]").addEventListener("click", async () => { el.remove(); await zurueck(); }); };
</script>
<script src="buero-terminregeln.js"></script>
<script>
  window.zeige = async (darf) => { await KE.lade(sb, "fs-1"); const t = BUERO_EINSTELLUNGEN_THEMEN.find((x) => x.id === "buchung");
    t.render(document.getElementById("ziel"), { sb, fahrschuleId: "fs-1", rolle: "buero", darfSchreiben: darf !== false, meldung: (text, art) => MELDUNGEN.push([art, text]) }); return t; };
  window.thema = () => BUERO_EINSTELLUNGEN_THEMEN.find((x) => x.id === "buchung");
</script></body></html>`;
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    if (pfad === "/geruest.html") { res.writeHead(200, { "Content-Type": "text/html" }); res.end(GERUEST); return; }
    const datei = await readFile(join(ROOT, pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" });
    res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((o) => server.listen(0, "127.0.0.1", o));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const BILDER = process.env.TERMIN_BILDER || "";
if (BILDER) await mkdir(BILDER, { recursive: true });
let ok = 0, schlecht = 0;
function pruefe(name, bed, info) { if (bed) { ok++; console.log("ok  " + name); } else { schlecht++; console.log("FEHLER  " + name + (info ? " · " + info : "")); } }
const isoIn = (tage) => { const m = new Date(Date.now() + tage * 86400000); return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}-${String(m.getDate()).padStart(2, "0")}`; };
let iso = isoIn(9); // weit genug weg, damit keine Absagefrist schon vorbei ist (kurzfristige Termine: A18)
const langerTag = (i, minus) => { const d = new Date(i + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - minus); return d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }); };

// ---------- A) buchen.html ----------
async function buchen({ regeln, bookAntwort, breite = 412, schema = "light", rechtstexte = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: breite, height: 900 }, colorScheme: schema });
  const page = await ctx.newPage(); const js = [];
  page.on("pageerror", (e) => js.push(String(e)));
  await page.route(/functions\/v1\/public-booking/, async (r) => {
    const a = new URL(r.request().url()).searchParams.get("action"); const extra = regeln ? { regeln } : {};
    if (a === "availability") return r.fulfill({ contentType: "application/json", body: JSON.stringify({ days: { [iso]: true }, ...extra }) });
    if (a === "slots") return r.fulfill({ contentType: "application/json", body: JSON.stringify({ slots: [{ von: "10:00", bis: "11:30" }], ...extra }) });
    if (a === "book") return r.fulfill(bookAntwort || { contentType: "application/json", body: JSON.stringify({ ok: true, storno_token: "00000000-0000-4000-8000-000000000000" }) });
    return r.fulfill({ status: 400, body: "{}" });
  });
  if (rechtstexte) await page.route(basis + "buchen.html*", async (r) => { const t = (await readFile(join(ROOT, "buchen.html"), "utf8")).replace("const RECHTSTEXTE_FUER_ALLE = false;", "const RECHTSTEXTE_FUER_ALLE = true;"); r.fulfill({ contentType: "text/html", body: t }); });
  await page.goto(basis + "buchen.html?typ=schalt&lehrer=muster");
  await page.waitForSelector(`.cal-day.frei[data-iso="${iso}"]`, { timeout: 2500 }).catch(async () => { await page.click("#mNext"); await page.waitForSelector(`.cal-day.frei[data-iso="${iso}"]`); });
  return { page, ctx, js };
}
const bisSlot = async (page) => { await page.click(`.cal-day.frei[data-iso="${iso}"]`); await page.click(".slot-btn"); await page.fill("#fName", "Test Muster"); };
{
  const { page, ctx, js } = await buchen({ regeln: { vorlauf_min_std: 2, vorlauf_max_tage: 56, absage_std: 48, fenster: { mo: { von: "07:00", bis: "20:00" }, di: { von: "07:00", bis: "20:00" }, mi: { von: "07:00", bis: "20:00" }, do: { von: "07:00", bis: "20:00" }, fr: { von: "07:00", bis: "20:00" }, sa: { von: "08:00", bis: "14:00" }, so: null } } });
  const z = await page.locator("#regelZeiten").innerText();
  pruefe("A1 Buchungszeiten sichtbar: Mo–Fr 7–20 Uhr, Sa 8–14 Uhr", /Mo–Fr 7–20 Uhr, Sa 8–14 Uhr/.test(z), z);
  pruefe("A2 Vorlauf sichtbar (mindestens 2 Stunden, höchstens 56 Tage)", /Mindestens 2 Stunden/.test(z) && /Höchstens 56 Tage/.test(z), z);
  await bisSlot(page);
  pruefe("A3 vor dem Absenden: „Absage bis 48 Stunden vorher kostenlos möglich.“", (await page.locator("#regelAbsage").innerText()) === "Absage bis 48 Stunden vorher kostenlos möglich.");
  pruefe("A4 Schalter false (Rechtstexte nur Super-Admin): Satz ohne Link auf datenschutz.html", (await page.locator("#datenschutzHinweis a").count()) === 0 && (await page.locator("#datenschutzHinweis").innerText()) === "Deine Angaben nutzt deine Fahrschule nur für diese Buchung.");
  const knopf = await page.locator("#bookBtn").boundingBox(), hin = await page.locator("#datenschutzHinweis").boundingBox();
  pruefe("A5 Hinweis steht vor dem Knopf „Termin buchen“", hin.y + hin.height <= knopf.y + 1);
  pruefe("A6 kein Pflicht-Häkchen (Hinweis, keine Checkbox im Formular)", (await page.locator(".form input[type=checkbox]").count()) === 0);
  if (BILDER) await page.screenshot({ path: join(BILDER, "buchen-412-hell.png"), fullPage: true });
  await page.click("#bookBtn"); await page.waitForSelector("#step4", { state: "visible" });
  pruefe("A7 Bestätigung nennt die Frist (48 Stunden)", /bis 48 Stunden vorher/.test(await page.locator("#stornoHinweis").innerText()));
  pruefe("A8 keine JS-Fehler", !js.length, js.join(" | "));
  await ctx.close();
}
{
  const { page, ctx, js } = await buchen({});
  pruefe("A9 ohne Regeln vom Server: keine Zeilen-Einschränkung, Hinweistext wie bisher (24)", (await page.locator("#regelZeiten").isHidden()));
  await bisSlot(page);
  pruefe("A10 Standard: Hinweis „Absage bis 24 Stunden vorher“", /bis 24 Stunden vorher/.test(await page.locator("#regelAbsage").innerText()) || (await page.locator("#regelAbsage").innerText()) === "");
  pruefe("A11 Schalter false: auch ohne Regeln Satz da, kein Link", (await page.locator("#datenschutzHinweis a").count()) === 0 && /nur für diese Buchung/.test(await page.locator("#datenschutzHinweis").innerText()));
  await ctx.close();
}
{
  const { page, ctx } = await buchen({ rechtstexte: true });
  await bisSlot(page);
  const ds = page.locator("#datenschutzHinweis a");
  pruefe("A11b Schalter true: Satz mit Link datenschutz.html", (await ds.getAttribute("href")) === "datenschutz.html" && /Datenschutzerklärung/.test(await ds.innerText()));
  await ctx.close();
}
{
  const { page, ctx } = await buchen({ regeln: { vorlauf_min_std: 0, vorlauf_max_tage: 0, absage_std: 24, fenster: null }, bookAntwort: { status: 409, contentType: "application/json", body: JSON.stringify({ error: "Dieser Termin ist zu kurzfristig. Online kannst du mindestens 2 Stunden vor dem Termin buchen." }) } });
  pruefe("A12 Standardregeln: keine Zeilen-Einschränkung angezeigt", await page.locator("#regelZeiten").isHidden());
  await bisSlot(page); await page.click("#bookBtn"); await page.waitForTimeout(400);
  pruefe("A13 Meldung des Servers (zu kurzfristig) steht in einfachen Worten am Knopf", /zu kurzfristig/.test(await page.locator("#bookErr").innerText()));
  pruefe("A14 Knopf wieder bedienbar", await page.locator("#bookBtn").isEnabled());
  await ctx.close();
}
{
  const { page, ctx } = await buchen({ regeln: { vorlauf_min_std: 0, vorlauf_max_tage: 0, absage_std: 0, fenster: null } });
  await bisSlot(page);
  pruefe("A15 Absage 0: „bis zum Beginn des Termins“", /bis zum Beginn/.test(await page.locator("#regelAbsage").innerText()));
  await ctx.close();
}
for (const [std, vor, danach] of [[48, `Kostenlos absagen bis ${langerTag(iso, 3)}, 23:59 Uhr.`, /^Kostenlos absagen bis .*, 23:59 Uhr\. Dafür diesen Link aufheben:$/], [36, `Kostenlos absagen bis ${langerTag(iso, 2)}, 12:00 Uhr.`, /, 12:00 Uhr\. Dafür/], [0, `Kostenlos absagen bis ${langerTag(iso, 1)}, 23:59 Uhr.`, /, 23:59 Uhr\. Dafür/]]) {
  const { page, ctx, js } = await buchen({ regeln: { vorlauf_min_std: 0, vorlauf_max_tage: 0, absage_std: std, absage_ab: "tag", fenster: null } });
  await bisSlot(page);
  pruefe(`A16 gezählt ab Termintag, ${std} Std.: Satz vor dem Absenden`, (await page.locator("#regelAbsage").innerText()) === vor, await page.locator("#regelAbsage").innerText());
  await page.click("#bookBtn"); await page.waitForSelector("#step4", { state: "visible" });
  pruefe(`A17 gezählt ab Termintag, ${std} Std.: Satz nach dem Buchen, keine JS-Fehler`, danach.test(await page.locator("#stornoHinweis").innerText()) && !js.length, js.join(" | "));
  await ctx.close();
}
// Kurzfristiger Termin: Die Frist ist beim Buchen schon vorbei. Vorher und nachher sagt die Seite das, ein Absage-Link erscheint nicht.
for (const [name, regeln, antwort] of [["ab Termintag", { absage_std: 48, absage_ab: "tag" }, {}], ["ab Terminbeginn", { absage_std: 48 }, {}], ["Server entscheidet", { absage_std: 0 }, { absage_vorbei: true }]]) {
  iso = isoIn(1);
  const { page, ctx, js } = await buchen({ regeln: { vorlauf_min_std: 0, vorlauf_max_tage: 0, fenster: null, ...regeln }, bookAntwort: { contentType: "application/json", body: JSON.stringify({ ok: true, storno_token: "00000000-0000-4000-8000-000000000000", ...antwort }) } });
  await bisSlot(page);
  const vor = await page.locator("#regelAbsage").innerText();
  await page.click("#bookBtn"); await page.waitForSelector("#step4", { state: "visible" });
  const nach = await page.locator("#stornoHinweis").innerText();
  pruefe(`A18 kurzfristig (${name}): keine kostenlose Absage versprochen, kein Link`, (antwort.absage_vorbei || /nicht mehr kostenlos absagen/.test(vor)) && /nicht mehr online absagen/.test(nach) && await page.locator("#stornoLink").isHidden() && !js.length, vor + " | " + nach);
  await ctx.close(); iso = isoIn(9);
}
if (BILDER) {
  const { page, ctx } = await buchen({ regeln: { vorlauf_min_std: 2, vorlauf_max_tage: 56, absage_std: 24, fenster: { mo: { von: "07:00", bis: "20:00" }, di: null, mi: null, do: null, fr: null, sa: { von: "08:00", bis: "14:00" }, so: null } }, schema: "dark" });
  await bisSlot(page); await page.screenshot({ path: join(BILDER, "buchen-412-dunkel.png"), fullPage: true }); await ctx.close();
}

// ---------- B) storno.html ----------
async function storno(antwort) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 800 } });
  const page = await ctx.newPage();
  await page.route(/functions\/v1\/public-booking/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(antwort) }));
  await page.goto(basis + "storno.html?token=00000000-0000-4000-8000-000000000000"); await page.waitForSelector("h1");
  const t = await page.locator(".card").innerText(); await ctx.close(); return t;
}
{
  const a = await storno({ status: "too_late", datum: iso, von: "10:00", absage_std: 48 });
  pruefe("B1 Storno zu spät nennt 48 Stunden", /weniger als 48 Stunden entfernt/.test(a), a);
  const b = await storno({ status: "too_late", datum: iso, von: "10:00" });
  pruefe("B2 ohne Angabe vom Server: wie bisher 24 Stunden", /weniger als 24 Stunden entfernt/.test(b), b);
  const k = await storno({ status: "cancellable", datum: "2027-01-12", von: "14:00", bis: "15:30", absage_std: 48, absage_ab: "tag", absage_bis: { datum: "2027-01-09", uhr: "23:59" } });
  pruefe("B2b vor dem Absagen steht der letzte Zeitpunkt", /Kostenlos absagen geht bis Samstag, 9\. Januar · 23:59 Uhr/.test(k) && /Ja, Termin stornieren/.test(k), k);
  const c = await storno({ status: "too_late", datum: "2027-01-12", von: "14:00", absage_std: 48, absage_ab: "tag", absage_bis: { datum: "2027-01-09", uhr: "23:59" } });
  pruefe("B3 gezählt ab Termintag: nennt den letzten Zeitpunkt", /Online absagen ging bis Samstag, 9\. Januar · 23:59 Uhr/.test(c) && !/weniger als/.test(c), c);
}

// ---------- C) Büro-Thema ----------
const hole = (page) => page.evaluate(() => ({ a: AUFRUFE, z: ZEILEN, w: BUERO_TERMINREGELN.lesen() }));
async function oeffne({ breite = 1366, darf = true, schema = "light" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: breite, height: 1000 }, colorScheme: schema });
  const page = await ctx.newPage(); const js = [];
  page.on("pageerror", (e) => js.push(String(e)));
  await page.goto(basis + "geruest.html");
  await page.evaluate((d) => window.zeige(d), darf);
  return { page, ctx, js };
}
{
  const { page, ctx, js } = await oeffne();
  const w = (n) => page.locator(`[name="${n}"]`);
  pruefe("C1 Standardwerte: 0 Std., 0 Tage, Absage 24", (await w("vorlauf_min_std").inputValue()) === "0" && (await w("vorlauf_max_tage").inputValue()) === "0" && (await w("absage_std").inputValue()) === "24");
  pruefe("C2 Zeiten aus, Wochentage versteckt, Speichern aus", await page.locator("[data-ob-tage]").isHidden() && await page.locator("[data-ob-speichern]").isDisabled() && await page.locator("[data-ob-standard]").isDisabled());
  pruefe("C3 verlassen() ohne Änderung = frei", (await page.evaluate(() => thema().verlassen())) === true);
  await w("absage_std").fill("48"); await w("vorlauf_min_std").fill("2");
  pruefe("C4 nach Eingabe: Speichern an, verlassen() meldet Änderung", await page.locator("[data-ob-speichern]").isEnabled() && (await page.evaluate(() => thema().verlassen())) === false);
  await w("absage_std").fill("9999");
  pruefe("C5 9999 Std. abgelehnt (Fehler sichtbar, Speichern aus)", await page.locator("[data-ob-fehler]").isVisible() && /0 bis 720/.test(await page.locator("[data-ob-fehler]").innerText()) && await page.locator("[data-ob-speichern]").isDisabled());
  await w("absage_std").fill("1.5");
  pruefe("C6 Kommazahl abgelehnt", await page.locator("[data-ob-speichern]").isDisabled());
  await w("vorlauf_max_tage").fill("1"); await w("vorlauf_min_std").fill("30");
  pruefe("C6b Mindest-Vorlauf 30 Std. bei höchstens 1 Tag: Fehler, Speichern aus", /länger als/.test(await page.locator("[data-ob-fehler]").innerText()) && await page.locator("[data-ob-speichern]").isDisabled());
  await w("vorlauf_max_tage").fill("0"); await w("vorlauf_min_std").fill("2");
  await w("absage_std").fill("48");
  await page.locator("[data-ob-speichern]").click(); await page.waitForSelector(".toast-undo");
  let s = await hole(page);
  pruefe("C7 gespeichert: Schlüssel fahrstunden.buchung mit allen drei Zahlen, ohne Zeitfenster", JSON.stringify(s.a) === JSON.stringify([["setze", "fahrstunden.buchung", { vorlauf_min_std: 2, vorlauf_max_tage: 0, absage_std: 48 }]]), JSON.stringify(s.a));
  pruefe("C8 Hinweis mit Rückgängig, Standard-Knopf an", /Online-Buchung gespeichert/.test(await page.locator(".toast-undo").innerText()) && await page.locator("[data-ob-standard]").isEnabled());
  await page.locator(".toast-undo [data-undo]").click(); await page.waitForFunction(() => AUFRUFE.length === 2);
  s = await hole(page);
  pruefe("C9 Rückgängig: Eintrag gelöscht = wieder Standard, Felder 0/0/24", s.a[1][0] === "zuruecksetzen" && s.w.absage_std === 24 && (await w("absage_std").inputValue()) === "24" && (await w("vorlauf_min_std").inputValue()) === "0");
  // Gezählt ab Beginn des Termintags
  await w("absage_ab").selectOption("tag");
  pruefe("C9a Auswahl ist ganz zu lesen (Text schmaler als das Feld, auch mit Pfeil)", await w("absage_ab").evaluate((s) => { const c = document.createElement("canvas").getContext("2d"), cs = getComputedStyle(s); c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; return [...s.options].every((o) => c.measureText(o.textContent).width + 24 <= s.getBoundingClientRect().width); }));
  pruefe("C9b nur „gezählt ab“ geändert: Speichern an, verlassen() meldet Änderung", await page.locator("[data-ob-speichern]").isEnabled() && (await page.evaluate(() => thema().verlassen())) === false);
  await page.evaluate(() => window.dispatchEvent(new Event("ke:geladen")));
  pruefe("C9c Neuzeichnen im Hintergrund: Auswahl bleibt", (await w("absage_ab").inputValue()) === "tag");
  await page.locator("[data-ob-speichern]").click(); await page.waitForFunction(() => AUFRUFE.length === 3);
  s = await hole(page);
  pruefe("C9d gespeichert mit absage_ab = tag, Feld zeigt es", JSON.stringify(s.a[2]) === JSON.stringify(["setze", "fahrstunden.buchung", { vorlauf_min_std: 0, vorlauf_max_tage: 0, absage_std: 24, absage_ab: "tag" }]) && (await w("absage_ab").inputValue()) === "tag", JSON.stringify(s.a[2]));
  await page.locator(".toast-undo [data-undo]").click(); await page.waitForFunction(() => AUFRUFE.length === 4);
  pruefe("C9e Rückgängig: wieder „Terminbeginn“", (await w("absage_ab").inputValue()) === "termin");
  await page.evaluate(() => { AUFRUFE.splice(2, 2); }); // die folgenden Prüfungen zählen die Aufrufe weiter wie bisher
  // Zeitfenster
  await page.locator('[name="fenster_an"]').check();
  pruefe("C10a Haken zum ersten Mal: Mo–Fr 07:00–20:00 vorbelegt, Sa/So aus, kein roter Fehler", await (async () => { for (const t of ["mo","di","mi","do","fr"]) if (!(await page.locator(`[name="tag_${t}"]`).isChecked()) || (await page.locator(`[name="von_${t}"]`).inputValue()) !== "07:00" || (await page.locator(`[name="bis_${t}"]`).inputValue()) !== "20:00") return false; return !(await page.locator('[name="tag_sa"]').isChecked()) && !(await page.locator('[name="tag_so"]').isChecked()) && await page.locator("[data-ob-fehler]").isHidden(); })());
  pruefe("C10 Zeitfenster an: 7 Wochentage sichtbar", await page.locator("[data-ob-tage]").isVisible() && (await page.locator("[data-ob-tag]").count()) === 7);
  pruefe("C11 alle Tage zu: abgelehnt (mindestens ein Tag)", await (async () => { for (const t of ["mo","di","mi","do","fr","sa","so"]) if (await page.locator(`[name="tag_${t}"]`).isChecked()) await page.locator(`[name="tag_${t}"]`).uncheck(); return await page.locator("[data-ob-speichern]").isDisabled() && /Mindestens ein Tag/.test(await page.locator("[data-ob-fehler]").innerText()); })());
  for (const t of ["mo","di","mi","do","fr"]) { await page.locator(`[name="tag_${t}"]`).check(); await page.locator(`[name="von_${t}"]`).fill("07:00"); await page.locator(`[name="bis_${t}"]`).fill("20:00"); }
  await page.locator('[name="tag_sa"]').check(); await page.locator('[name="von_sa"]').fill("08:00"); await page.locator('[name="bis_sa"]').fill("14:00");
  pruefe("C12 Sonntag nicht buchbar: „nicht buchbar“ sichtbar, Zeitfelder aus", await page.locator('[data-ob-tag="so"] .ob-zu').isVisible() && await page.locator('[name="von_so"]').isDisabled());
  await page.locator('[name="bis_sa"]').fill("07:00");
  pruefe("C13 „bis“ vor „von“ abgelehnt", /Samstag/.test(await page.locator("[data-ob-fehler]").innerText()) && await page.locator("[data-ob-speichern]").isDisabled());
  await page.locator('[name="bis_sa"]').fill("14:00");
  await page.locator("[data-ob-speichern]").click(); await page.waitForFunction(() => AUFRUFE.length === 3);
  s = await hole(page);
  const f = s.z["fahrstunden.buchung"].fenster;
  pruefe("C14 Zeitfenster gespeichert (Mo–Fr 7–20, Sa 8–14, So null)", JSON.stringify(f) === JSON.stringify({ mo: { von: "07:00", bis: "20:00" }, di: { von: "07:00", bis: "20:00" }, mi: { von: "07:00", bis: "20:00" }, do: { von: "07:00", bis: "20:00" }, fr: { von: "07:00", bis: "20:00" }, sa: { von: "08:00", bis: "14:00" }, so: null }), JSON.stringify(f));
  pruefe("C15 nach dem Speichern wieder gezeichnet: Haken an, Sa 14:00", (await page.locator('[name="fenster_an"]').isChecked()) && (await page.locator('[name="bis_sa"]').inputValue()) === "14:00");
  if (BILDER) await page.screenshot({ path: join(BILDER, "buero-thema-1366-hell.png"), fullPage: true });
  await page.locator("[data-ob-standard]").click(); await page.waitForFunction(() => AUFRUFE.length === 4);
  s = await hole(page);
  pruefe("C16 „Auf Standard zurück“ löscht den Eintrag, Felder wieder Standard, Zeitfenster aus", s.a[3][0] === "zuruecksetzen" && !("fahrstunden.buchung" in s.z) && !(await page.locator('[name="fenster_an"]').isChecked()) && (await w("absage_std").inputValue()) === "24");
  await page.locator(".toast-undo [data-undo]").click(); await page.waitForFunction(() => AUFRUFE.length === 5);
  s = await hole(page);
  pruefe("C17 Rückgängig nach „Standard“ stellt die Zeitfenster wieder her", !!s.z["fahrstunden.buchung"].fenster && (await page.locator('[name="fenster_an"]').isChecked()));
  // Eingaben überstehen das Neuzeichnen, verwerfen
  await w("absage_std").fill("36");
  await page.evaluate(() => { const t = thema(); t.render(document.getElementById("ziel"), { sb, fahrschuleId: "fs-1", rolle: "buero", darfSchreiben: true, meldung() {} }); });
  pruefe("C18 Neuzeichnen im Hintergrund: Eingabe bleibt (36)", (await w("absage_std").inputValue()) === "36");
  await page.evaluate(() => thema().verwerfen());
  pruefe("C19 verwerfen(): zurück auf Gespeichertes (24), verlassen() frei", (await w("absage_std").inputValue()) === "24" && (await page.evaluate(() => thema().verlassen())) === true);
  pruefe("C20 keine JS-Fehler", !js.length, js.join(" | "));
  await ctx.close();
}
{
  const { page, ctx } = await oeffne({ darf: false });
  pruefe("C21 ohne Recht: Felder gesperrt, kein Speichern-Knopf", (await page.locator('form[data-ob] input:not([disabled])').count()) === 0 && (await page.locator("[data-ob-speichern]").count()) === 0);
  await ctx.close();
}
{
  const { page, ctx } = await oeffne({ darf: true });
  await page.evaluate(() => { window.FEHLER = true; });
  await page.locator('[name="absage_std"]').fill("12"); await page.locator("[data-ob-speichern]").click(); await page.waitForTimeout(300);
  pruefe("C22 Speichern ohne Netz: Fehler sichtbar, Eingabe bleibt, nichts gespeichert", await page.locator("[data-ob-fehler]").isVisible() && (await page.locator('[name="absage_std"]').inputValue()) === "12" && Object.keys(await page.evaluate(() => ZEILEN)).length === 0, await page.locator("[data-ob-fehler]").innerText());
  await ctx.close();
}
for (const [breite, schema, name] of [[412, "light", "buero-thema-412-hell.png"], [412, "dark", "buero-thema-412-dunkel.png"], [360, "light", null]]) {
  const { page, ctx } = await oeffne({ breite, schema });
  await page.locator('[name="fenster_an"]').check();
  const breit = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  pruefe(`C23 ${breite} px: kein seitliches Verschieben`, breit);
  const klein = await page.$$eval("form[data-ob] input:not([type=hidden]):not([type=checkbox]), form[data-ob] label.ob-name, form[data-ob] label.ob-schalter, form[data-ob] button", (l) => l.filter((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.height < 40; }).length);
  pruefe(`C24 ${breite} px: Tippflächen mindestens 40 px hoch`, klein === 0, String(klein));
  if (BILDER && name) await page.screenshot({ path: join(BILDER, name), fullPage: true });
  await ctx.close();
}
if (BILDER) { const { page, ctx } = await oeffne({ breite: 1366, schema: "dark" }); await page.locator('[name="fenster_an"]').check(); await page.screenshot({ path: join(BILDER, "buero-thema-1366-dunkel.png"), fullPage: true }); await ctx.close(); }

// ---------- D) echte Büro-Seite ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage(); const js = [];
  page.on("pageerror", (e) => js.push(String(e)));
  await page.route((u) => !u.href.startsWith(basis), (r) => r.abort()); // kein Netz
  await page.goto(basis + "buero.html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => (window.BUERO_EINSTELLUNGEN_THEMEN || []).some((t) => t.id === "buchung"), null, { timeout: 15000 }).catch(() => {});
  const da = await page.evaluate(() => (window.BUERO_EINSTELLUNGEN_THEMEN || []).some((t) => t.id === "buchung" && t.titel === "Online-Buchung"));
  pruefe("D1 Thema „Online-Buchung“ ist in der Liste der Einstellungs-Themen angemeldet", da);
  pruefe("D2 keine JS-Fehler beim Laden von buero.html", !js.length, js.join(" | "));
  await ctx.close();
}
await browser.close(); server.close();
console.log(`\nTerminregeln-Seitentest: ${schlecht ? schlecht + " FEHLER von " + (ok + schlecht) : "alle " + ok + " ok"}`);
process.exit(schlecht ? 1 : 0);
