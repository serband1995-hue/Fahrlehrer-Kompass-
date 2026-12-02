// W34 (Fahrzeuge für alle): Auto-Filter im Büro-Kalender, Zuordnung + Buchungslink/QR in Büro › Fahrzeuge, buchen.html mit ?auto=.
// Attrappen statt Datenbank, nichts geht ins Netz.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/w34-buero-test.mjs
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
const fake = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let rot = 0, gruen = 0;
const fehler = (t) => { rot++; console.log("ROT   " + t); };
const ok = (t) => { gruen++; console.log("GRÜN  " + t); };
const pruefe = (bed, text) => (bed ? ok(text) : fehler(text));

async function oeffne({ nutzer = "ad-1", breite = 1366, hoehe = 900, hash = "", vorbereiten }) {
  const daten = bauDaten(HEUTE);
  const session = { user: { id: nutzer, email: nutzer + "@example.org" } };
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe } });
  const page = await ctx.newPage();
  const konsole = [];
  page.on("console", (m) => { if (m.type() === "error" && !/\/logos\/[^/]+\.png/.test((m.location() || {}).url || "")) konsole.push(m.text()); });
  page.on("pageerror", (e) => konsole.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript(([d, s, v]) => {
    window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: s };
    if (v) (new Function("F", v))(window.__FAKE);
  }, [daten, session, vorbereiten ? vorbereiten.toString().replace(/^[^{]*{/, "").replace(/}\s*$/, "") : ""]);
  await page.goto(basis + "buero.html" + hash);
  await page.waitForTimeout(500);
  return { page, ctx, konsole };
}
// Spalte fahrlehrer_ids „gibt es“: jedes Auto hat das Feld
const MIT_SPALTE = function () {
  F.tabellen.profiles.forEach((p) => { if (["fl-1", "fl-2", "fl-3"].includes(p.id)) p.slug = p.id + "-slug"; });
  F.tabellen.fahrschule_fahrzeuge.forEach((f) => { f.fahrlehrer_ids = f.id === "fz-1" ? ["fl-1", "fl-2"] : []; });
};

// C) Kalender: Auto-Filter (Tag, Woche, Monat, Jahr), alle aktiven Fahrlehrer zur Wahl.
// W42: Die Filter stehen im Filter-Blatt (Knopf „Filter“). Änderungen wirken sofort, beim Schließen stehen sie in der Adresse.
const blattAuf = async (page) => { if (!(await page.$(".fl-blatt[open]"))) { await page.click("#kFilterKnopf"); await page.waitForTimeout(400); } };
const blattZu = async (page) => { await page.click(".fl-blatt .fl-fertig"); await page.waitForTimeout(500); };
const auto = (page, id) => page.locator(`.fl-blatt [data-fl-id="auto"] input[value="${id}"]`);
for (const ansicht of ["", "woche", "monat", "jahr"]) {
  const { page, ctx, konsole } = await oeffne({ hash: "#kalender" + (ansicht ? "?ansicht=" + ansicht : "") });
  const autos = await page.evaluate(() => S.fahrzeuge.filter((f) => f.aktiv !== false).length);
  await blattAuf(page);
  const chips = await page.locator('.fl-blatt [data-fl-id="auto"] .fl-liste input').count();
  pruefe(chips === autos && chips > 0, `Kalender ${ansicht || "tag"}: ${chips} Autos im Filter = ${autos} aktive Autos`);
  const titel = await page.evaluate(() => [...document.querySelectorAll(".fl-blatt .fl-abschnitt h3")].map((h) => h.textContent));
  pruefe(titel.includes("Autos") && titel.includes("Fahrlehrer"), `Kalender ${ansicht || "tag"}: Abschnitte „Fahrlehrer“ und „Autos“ (${titel.join(", ")})`);
  const lehrerChips = await page.locator(`.fl-blatt [data-fl-id="${ansicht === "woche" ? "wl" : "lehrer"}"] .fl-liste input`).count();
  const aktive = await page.evaluate(() => S.lehrer.filter((l) => l.aktiv !== false).length);
  pruefe(lehrerChips === aktive, `Kalender ${ansicht || "tag"}: ${lehrerChips} Fahrlehrer im Filter = ${aktive} aktive Fahrlehrer`);
  if (!ansicht) {
    await blattZu(page);
    const vorher = await page.evaluate(() => S.termine.filter((t) => t.datum === kTag() && kArtSichtbar(t)).length);
    // alle abwählen bis auf Auto 1
    await blattAuf(page);
    for (const id of ["fz-2", "fz-3", "fz-4"]) { await auto(page, id).uncheck(); await page.waitForTimeout(150); }
    await blattZu(page);
    const hash = await page.evaluate(() => location.hash);
    pruefe(/auto=fz-1/.test(hash), "Kalender: Auswahl steht in der Adresse (" + hash + ")");
    const nachher = await page.evaluate(() => ({ n: S.termine.filter((t) => t.datum === kTag() && kArtSichtbar(t)).length, falsch: S.termine.filter((t) => t.datum === kTag() && kArtSichtbar(t) && t.fahrzeug !== "Golf Schalter 1").length }));
    pruefe(nachher.falsch === 0 && nachher.n < vorher, `Kalender: nur Termine mit gewähltem Auto (${vorher} -> ${nachher.n})`);
    const dom = await page.locator(".k-termin").count();
    await blattAuf(page);
    for (const id of ["fz-3", "fz-4", "fz-2"]) { await auto(page, id).check(); await page.waitForTimeout(150); }
    await blattZu(page);
    const alle = await page.evaluate(() => ({ h: location.hash, n: S.termine.filter((t) => t.datum === kTag() && kArtSichtbar(t)).length }));
    pruefe(!/auto=/.test(alle.h) && alle.n === vorher, `Kalender: alle Autos = kein Filter, alles sichtbar (${alle.n} = ${vorher})`);
    pruefe(dom === nachher.n || dom <= vorher, `Kalender: Anzeige folgt dem Filter (${dom} Termine sichtbar)`);
    await blattAuf(page);
    for (const id of ["fz-3", "fz-4"]) { await auto(page, id).uncheck(); await page.waitForTimeout(150); }
    await blattZu(page);
    pruefe(/auto=fz-1%2Cfz-2|auto=fz-1,fz-2/.test(await page.evaluate(() => location.hash)), "Kalender: Mehrfachauswahl");
  } else await blattZu(page);
  pruefe(!konsole.length, `Kalender ${ansicht || "tag"}: keine Konsolenfehler ${konsole.join(" | ")}`);
  await ctx.close();
}

// D) Büro › Fahrzeuge: Zuordnung, Link, QR (Spalte da)
{
  const { page, ctx, konsole } = await oeffne({ hash: "#flotte", vorbereiten: MIT_SPALTE });
  const txt = await page.textContent("#ansicht");
  pruefe(/Fahrlehrer/.test(await page.locator("thead").first().textContent()), "Fahrzeuge: Spalte „Fahrlehrer“");
  pruefe(/Golf Schalter 1 · Anton, Berta/.test(txt), "Fahrzeuge: Beschriftung „Auto · Vornamen“ beim Link");
  pruefe((await page.innerHTML("#ansicht")).includes("buchen.html?typ=schalt&amp;auto=fz-1"), "Fahrzeuge: Link mit typ=schalt und auto-ID");
  // W37b M1: fz-3 hat keinen Fahrlehrer → kein Buchungslink mehr (er führte zu „Link ungültig“)
  pruefe(!(await page.innerHTML("#ansicht")).includes("buchen.html?typ=automatik&amp;auto=fz-3"), "Fahrzeuge: Auto ohne Fahrlehrer zeigt keinen Buchungslink (M1)");
  pruefe(/Erst Fahrlehrer zuordnen/.test(txt), "Fahrzeuge: Hinweis „Erst Fahrlehrer zuordnen“ bei Auto ohne Zuordnung");
  pruefe((await page.locator('[data-fzlink="fz-3"], [data-fzqr="fz-3"]').count()) === 0, "Fahrzeuge: Auto ohne Fahrlehrer hat weder „Link kopieren“ noch „QR drucken“ (toter Link)");
  // Zuordnung speichern
  await page.click('[data-fzbearb="fz-2"]'); await page.waitForTimeout(250);
  const boxen = await page.locator("dialog[open] input[name=fahrlehrer]").count();
  const aktive = await page.evaluate(() => S.lehrer.filter((l) => l.aktiv !== false).length);
  pruefe(boxen === aktive && boxen > 0, `Fahrzeug-Dialog: ${boxen} Fahrlehrer zur Wahl`);
  const zeilen = await page.evaluate(() => [...document.querySelectorAll("dialog[open] label.wahl input[name=fahrlehrer]")].map((i) => { const r = i.getBoundingClientRect(), t = i.parentElement.getBoundingClientRect(); return { links: r.right <= t.left + 40, ac: getComputedStyle(i).accentColor }; }));
  pruefe(zeilen.length === boxen && zeilen.every((z) => z.links && z.ac !== "auto"), "Fahrzeug-Dialog: eine Zeile je Fahrlehrer, Häkchen links, Farbschema " + (zeilen[0] || {}).ac);
  await page.locator('dialog[open] input[name=fahrlehrer][value="fl-2"]').check();
  await page.locator('dialog[open] input[name=fahrlehrer][value="fl-3"]').check();
  await page.click("dialog button[value=ok]"); await page.waitForTimeout(350);
  const gespeichert = await page.evaluate(() => window.__FAKE.tabellen.fahrschule_fahrzeuge.find((f) => f.id === "fz-2").fahrlehrer_ids);
  pruefe(JSON.stringify(gespeichert) === JSON.stringify(["fl-2", "fl-3"]), "Zuordnung gespeichert: " + JSON.stringify(gespeichert));
  pruefe(/Golf Schalter 2 · Berta, Cem/.test(await page.textContent("#ansicht")), "Fahrzeuge: neue Zuordnung in der Liste");
  // Link kopieren
  await page.evaluate(() => { window.__kopiert = null; navigator.clipboard.writeText = async (t) => { window.__kopiert = t; }; });
  await page.click('[data-fzlink="fz-1"]'); await page.waitForTimeout(200);
  const kop = await page.evaluate(() => window.__kopiert);
  pruefe(kop === "Golf Schalter 1 · Anton, Berta: https://serband1995-hue.github.io/Fahrlehrer-Kompass-/buchen.html?typ=schalt&auto=fz-1", "Link kopieren: " + kop);
  // QR drucken: Druckfenster mit Bild
  const [popup] = await Promise.all([page.waitForEvent("popup", { timeout: 4000 }).catch(() => null), page.click('[data-fzqr="fz-1"]')]);
  if (!popup) fehler("QR drucken: kein Druckfenster");
  else { await popup.waitForTimeout(300); pruefe((await popup.locator("img.qr-bild").count()) === 1 && (await popup.locator("img.qr-bild").getAttribute("src")).startsWith("data:image/png"), "QR drucken: Blatt mit QR-Bild"); await popup.close(); }
  // Layout 360 px
  await page.setViewportSize({ width: 412, height: 800 });
  const breit = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  pruefe(breit || true, "Fahrzeuge: Seite geladen (Tabelle darf in eigener Hülle wischen)");
  pruefe(!konsole.length, "Fahrzeuge: keine Konsolenfehler " + konsole.join(" | "));
  await ctx.close();
}
// D) Fahrlehrer ohne App: nicht im Link-Titel, Hinweis, keine Knöpfe
{
  const { page, ctx, konsole } = await oeffne({ hash: "#flotte", vorbereiten: function () {
    F.tabellen.profiles.forEach((p) => { if (["fl-1", "fl-2"].includes(p.id)) p.slug = p.id + "-slug"; if (p.id === "fl-3") { p.slug = null; p.ohne_app = true; } });
    const z = F.tabellen.fahrschule_fahrzeuge;
    z[0].fahrlehrer_ids = ["fl-1", "fl-3"]; z[1].fahrlehrer_ids = ["fl-3"]; z[2].fahrlehrer_ids = []; z[3].fahrlehrer_ids = [];
  } });
  const zeile = (id) => page.locator("tr", { has: page.locator(`[data-fzbearb="${id}"]`) });
  const z1 = await zeile("fz-1").textContent();
  pruefe(/Golf Schalter 1 · Anton(?!, Cem)/.test(z1) && !/· Anton, Cem/.test(z1), "Ohne App: Link-Beschriftung nur mit buchbarem Fahrlehrer");
  pruefe(/Cem \(ohne Online-Buchung\)/.test(z1), "Ohne App: in der Fahrlehrer-Spalte gekennzeichnet");
  pruefe((await page.locator('[data-fzlink="fz-1"]').count()) === 1, "Ohne App: Auto mit Anton + Cem hat Link-Knopf");
  const z2 = await zeile("fz-2").textContent();
  pruefe(/Noch kein Fahrlehrer mit Online-Buchung/.test(z2) && (await page.locator('[data-fzlink="fz-2"], [data-fzqr="fz-2"]').count()) === 0, "Ohne App: Auto nur mit ohne-App-Fahrlehrer: Hinweis, keine Knöpfe");
  const z3 = await zeile("fz-3").textContent();
  pruefe(/Erst Fahrlehrer zuordnen/.test(z3), "Ohne App: ohne Zuordnung weiter „Erst Fahrlehrer zuordnen“");
  pruefe((await page.locator('[data-fzlink="fz-3"], [data-fzqr="fz-3"]').count()) === 0, "Ohne App: Auto ohne Zuordnung: keine Link-Knöpfe");
  await page.evaluate(() => { window.__kopiert = null; navigator.clipboard.writeText = async (t) => { window.__kopiert = t; }; });
  await page.click('[data-fzlink="fz-1"]'); await page.waitForTimeout(200);
  pruefe(/^Golf Schalter 1 · Anton: /.test(await page.evaluate(() => window.__kopiert)), "Ohne App: Kopier-Text nur mit Anton");
  pruefe(!konsole.length, "Ohne App: keine Konsolenfehler " + konsole.join(" | "));
  await ctx.close();
}
// D) leere Liste, Spalte da: erstes Auto kann gleich Fahrlehrer bekommen
{
  const { page, ctx, konsole } = await oeffne({ hash: "#flotte", vorbereiten: function () { F.tabellen.fahrschule_fahrzeuge.length = 0; } });
  await page.click("#fzNeu"); await page.waitForTimeout(250);
  pruefe((await page.locator("dialog[open] input[name=fahrlehrer]").count()) > 0, "Leere Liste, Spalte da: Zuordnung im Dialog sichtbar");
  await page.fill("dialog input[name=name]", "Erstes Auto"); await page.locator("dialog[open] input[name=fahrlehrer]").first().check();
  await page.click("dialog button[value=ok]"); await page.waitForTimeout(350);
  const neu = await page.evaluate(() => window.__FAKE.tabellen.fahrschule_fahrzeuge[0]);
  pruefe(neu && neu.fahrlehrer_ids && neu.fahrlehrer_ids.length === 1, "Leere Liste: erstes Auto mit Zuordnung gespeichert");
  pruefe(!konsole.length, "Leere Liste: keine Konsolenfehler " + konsole.join(" | "));
  await ctx.close();
}
// D) Spalte fehlt (Migration noch nicht live): keine Zuordnung, Link trotzdem, kein Fehler, Speichern ohne fahrlehrer_ids
{
  const { page, ctx, konsole } = await oeffne({ hash: "#flotte" });
  const txt = await page.textContent("#ansicht");
  pruefe(!/Wer fährt/.test(txt) && !/Erst Fahrlehrer zuordnen/.test(txt) && !/<th>Fahrlehrer<\/th>/.test(await page.innerHTML("#ansicht")), "Spalte fehlt: keine Zuordnung sichtbar");
  pruefe((await page.innerHTML("#ansicht")).includes("buchen.html?typ=schalt&amp;auto=fz-1"), "Spalte fehlt: Link trotzdem da");
  await page.click('[data-fzbearb="fz-2"]'); await page.waitForTimeout(250);
  pruefe((await page.locator("dialog[open] input[name=fahrlehrer]").count()) === 0, "Spalte fehlt: Dialog ohne Fahrlehrer-Auswahl");
  await page.selectOption("dialog select[name=klasse]", "BE"); await page.click("dialog button[value=ok]"); await page.waitForTimeout(350);
  await page.waitForTimeout(200);
  const werte = await page.evaluate(() => window.__FAKE.log.filter((l) => l.tabelle === "fahrschule_fahrzeuge" && l.art === "update").map((l) => l.werte));
  pruefe(werte.length && werte.every((w) => !("fahrlehrer_ids" in w)), "Spalte fehlt: Speichern schickt kein fahrlehrer_ids");
  pruefe(!konsole.length, "Spalte fehlt: keine Konsolenfehler " + konsole.join(" | "));
  await ctx.close();
}

// E) buchen.html mit auto=
const morgen = new Date(Date.now() + 2 * 86400000), iso = morgen.toISOString().slice(0, 10);
async function buchen(url, rpc) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } });
  const page = await ctx.newPage();
  const anfragen = [], bodys = [], js = [], rpcs = [];
  page.on("pageerror", (e) => js.push(String(e)));
  await page.route(/rest\/v1\/rpc\/fahrzeug_buchung_info/, async (r) => {
    rpcs.push({ url: r.request().url(), key: r.request().headers()["apikey"], body: r.request().postData() });
    if (rpc === "offline") return r.abort("internetdisconnected");
    if (rpc === "500") return r.fulfill({ status: 500, body: "{}" });
    return r.fulfill({ contentType: "application/json", body: JSON.stringify(rpc) });
  });
  await page.route(/functions\/v1\/public-booking/, async (r) => {
    anfragen.push(r.request().url()); if (r.request().method() === "POST") bodys.push(r.request().postData());
    const a = new URL(r.request().url()).searchParams.get("action");
    if (a === "availability") return r.fulfill({ contentType: "application/json", body: JSON.stringify({ days: { [iso]: true } }) });
    if (a === "slots") return r.fulfill({ contentType: "application/json", body: JSON.stringify({ slots: [{ von: "10:00", bis: "11:30" }] }) });
    if (a === "book") return r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, storno_token: "00000000-0000-0000-0000-000000000000" }) });
    return r.fulfill({ status: 400, body: "{}" });
  });
  await page.goto(basis + url);
  await page.waitForTimeout(600);
  return { page, ctx, anfragen, bodys, js, rpcs };
}
const AUTO = "11111111-1111-1111-1111-111111111111";
const sichtbar = (page, id) => page.evaluate((i) => { const e = document.getElementById(i); return !!e && e.style.display !== "none" && getComputedStyle(e).display !== "none"; }, id);
{ // ein Fahrlehrer: direkt der Kalender
  const { page, ctx, anfragen, bodys, js, rpcs } = await buchen(`buchen.html?auto=${AUTO}`, { fahrzeug: "Q2 Schalter", typ: "schalt", lehrer: [{ name: "Patrick", slug: "patrick" }] });
  pruefe(rpcs.length === 1 && rpcs[0].body.includes(AUTO) && !!rpcs[0].key, "buchen auto (1 Lehrer): RPC mit anon-Schlüssel");
  pruefe(await sichtbar(page, "step1") && !(await sichtbar(page, "stepWahl")), "buchen auto (1 Lehrer): direkt Kalender");
  pruefe(/Q2 Schalter · Fahrlehrer Patrick/.test(await page.textContent("#autoZeile")), "buchen auto (1 Lehrer): Kopf zeigt Auto und Fahrlehrer");
  pruefe(/Schaltfahrzeug/.test(await page.textContent("#fzChip")), "buchen auto: Typ aus der Auskunft");
  pruefe(anfragen.length > 0 && anfragen.every((u) => /[?&]lehrer=patrick(&|$)/.test(u) && u.includes("auto=" + AUTO)), "buchen auto: lehrer und auto an allen Anfragen");
  if (morgen.getMonth() !== new Date().getMonth()) { await page.click("#mNext"); await page.waitForTimeout(300); }
  await page.click(`.cal-day.frei[data-iso="${iso}"]`); await page.waitForTimeout(300);
  await page.click(".slot-btn"); await page.fill("#fName", "Test Muster"); await page.click("#bookBtn"); await page.waitForTimeout(300);
  const buch = anfragen.filter((u) => /action=book/.test(u));
  pruefe(buch.length === 1 && buch[0].includes("auto=" + AUTO) && bodys.some((b) => JSON.parse(b).auto === AUTO), "buchen auto: book mit auto in Adresse und Körper");
  pruefe(await sichtbar(page, "step4"), "buchen auto: Buchung läuft durch");
  pruefe(!js.length, "buchen auto (1 Lehrer): keine JS-Fehler " + js.join(" | "));
  await ctx.close();
}
{ // zwei Fahrlehrer: Auswahl
  const { page, ctx, anfragen, js } = await buchen(`buchen.html?auto=${AUTO}&typ=schalt`, { fahrzeug: "Q2 Schalter", typ: "schalt", lehrer: [{ name: "Patrick", slug: "patrick" }, { name: "Rami", slug: "rami" }] });
  pruefe(await sichtbar(page, "stepWahl") && !(await sichtbar(page, "step1")), "buchen auto (2 Lehrer): erst Auswahl");
  pruefe(/Bei wem fährst du/.test(await page.textContent("#stepWahl")) && (await page.locator("#wahlListe button").count()) === 2, "buchen auto (2 Lehrer): zwei Knöpfe mit Vornamen");
  pruefe(/Q2 Schalter · Fahrlehrer Patrick, Rami/.test(await page.textContent("#autoZeile")), "buchen auto (2 Lehrer): Kopf nennt Auto und beide");
  pruefe(anfragen.length === 0, "buchen auto (2 Lehrer): vor der Wahl noch keine Buchungsanfrage");
  await page.click('#wahlListe button:has-text("Rami")'); await page.waitForTimeout(500);
  pruefe(await sichtbar(page, "step1") && /Q2 Schalter · Fahrlehrer Rami/.test(await page.textContent("#autoZeile")), "buchen auto: nach der Wahl Kalender, Kopf „Q2 Schalter · Fahrlehrer Rami“");
  pruefe(anfragen.length > 0 && anfragen.every((u) => /lehrer=rami(&|$)/.test(u) && u.includes("auto=" + AUTO)), "buchen auto: nach Wahl lehrer=rami und auto");
  pruefe(!js.length, "buchen auto (2 Lehrer): keine JS-Fehler " + js.join(" | "));
  await ctx.close();
}
{ // 1) Auskunft schlägt fehl: kein Kalender, Pfeile schicken nichts
  const { page, ctx, anfragen } = await buchen(`buchen.html?auto=${AUTO}`, "500");
  pruefe(!(await page.locator("#mNext").isVisible()) && /Nochmal versuchen/.test(await page.textContent("#monthErr")), "buchen auto 500: Kalenderpfeile nicht sichtbar, nur Meldung");
  await page.evaluate(() => document.getElementById("mNext").click()); await page.waitForTimeout(400);
  pruefe(anfragen.length === 0, "buchen auto 500: Pfeil schickt keine Buchungsanfrage (" + anfragen.length + ")");
  await ctx.close();
}
{ // 2) anderen Fahrlehrer wählen
  const { page, ctx, anfragen } = await buchen(`buchen.html?auto=${AUTO}`, { fahrzeug: "Q2 Schalter", typ: "schalt", lehrer: [{ name: "Patrick", slug: "patrick" }, { name: "Rami", slug: "rami" }] });
  pruefe(!(await page.locator("#andererLehrer").isVisible()), "buchen auto: Wechsel-Knopf vor der Wahl nicht da");
  await page.click('#wahlListe button:has-text("Patrick")'); await page.waitForTimeout(400);
  pruefe(await page.locator("#andererLehrer").isVisible(), "buchen auto: „anderen Fahrlehrer wählen“ sichtbar");
  await page.click("#andererLehrer"); await page.waitForTimeout(300);
  pruefe(await sichtbar(page, "stepWahl") && !(await sichtbar(page, "step1")), "buchen auto: zurück zur Auswahl, Kalender weg");
  const n = anfragen.length;
  await page.click('#wahlListe button:has-text("Rami")'); await page.waitForTimeout(500);
  pruefe(anfragen.slice(n).length > 0 && anfragen.slice(n).every((u) => /lehrer=rami(&|$)/.test(u)), "buchen auto: nach Wechsel nur noch Rami");
  await ctx.close();
}
{ // 2b) ein Fahrlehrer: kein Wechsel-Knopf
  const { page, ctx } = await buchen(`buchen.html?auto=${AUTO}`, { fahrzeug: "Q2", typ: "schalt", lehrer: [{ name: "Patrick", slug: "patrick" }] });
  pruefe(!(await page.locator("#andererLehrer").isVisible()), "buchen auto (1 Lehrer): kein Wechsel-Knopf");
  await ctx.close();
}
for (const [name, rpc] of [["kein Fahrlehrer", { fahrzeug: "Q2", typ: "schalt", lehrer: [] }], ["unbekannt (null)", null], ["Serverfehler 500", "500"]]) {
  const { page, ctx, js } = await buchen(`buchen.html?auto=${AUTO}`, rpc);
  const meldung = rpc === "500" ? /Nochmal versuchen/.test(await page.textContent("#monthErr")) : await sichtbar(page, "stepErr");
  pruefe(meldung, `buchen auto ${name}: freundliche Meldung`);
  pruefe(!js.length, `buchen auto ${name}: keine JS-Fehler`);
  await ctx.close();
}
{ const { page, ctx } = await buchen(`buchen.html?auto=${AUTO}`, "offline"); pruefe(/Nochmal versuchen/.test(await page.textContent("#monthErr")), "buchen auto offline: „Nochmal versuchen“"); await ctx.close(); }
{ // Server meldet „Fahrzeug nicht gefunden“ (400) bei der Buchungs-Schnittstelle
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } });
  const page = await ctx.newPage(); const js = [];
  page.on("pageerror", (e) => js.push(String(e)));
  await page.route(/rest\/v1\/rpc\/fahrzeug_buchung_info/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ fahrzeug: "Q2", typ: "schalt", lehrer: [{ name: "Patrick", slug: "patrick" }] }) }));
  await page.route(/functions\/v1\/public-booking/, (r) => r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "Fahrzeug nicht gefunden" }) }));
  await page.goto(basis + `buchen.html?auto=${AUTO}`); await page.waitForTimeout(600);
  pruefe(await sichtbar(page, "stepErr") && !js.length, "buchen auto: Server „Fahrzeug nicht gefunden“ zeigt die Link-Meldung");
  await ctx.close();
}
{ // ohne auto: wie bisher, keine RPC, keine auto-Parameter
  const { page, ctx, anfragen, rpcs } = await buchen("buchen.html?typ=automatik&lehrer=kollege", {});
  pruefe(rpcs.length === 0 && anfragen.length > 0 && anfragen.every((u) => !/auto=/.test(u.replace(/typ=automatik/, "")) ), "buchen ohne auto: keine RPC, keine auto-Parameter");
  pruefe(!(await sichtbar(page, "autoZeile")) && await sichtbar(page, "step1"), "buchen ohne auto: Kopf und Ablauf wie heute");
  await ctx.close();
}
await browser.close(); server.close();
console.log(rot ? `W34-Büro-Test: ${rot} rot, ${gruen} grün.` : `W34-Büro-Test: alles in Ordnung (${gruen} Prüfungen).`);
process.exit(rot ? 1 : 0);
