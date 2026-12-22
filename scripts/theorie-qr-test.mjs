// R3/T5: Theorie-Anwesenheit per QR-Code im Browser. Fahrlehrer (App) und Schüler (anwesenheit.html), Datenbank als Attrappe.
// Nur erfundene Testdaten. Die Datenbank-Regeln selbst prüft theorie-qr-sql-test.mjs.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/theorie-qr-test.mjs        (BILDER=<Ordner> legt Bildschirmfotos ab)
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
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
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let fehler = 0;
async function pruefe(id, text, fn) {
  let r;
  try { r = await fn(); } catch (e) { r = "Test-Ausnahme: " + String(e.message || e).split("\n")[0]; }
  if (r === undefined || r === null || r === true || (Array.isArray(r) && !r.length)) { console.log(`ok  ${id} ${text}`); return; }
  fehler++;
  console.log(`FEHLER  ${id} ${text}: ${Array.isArray(r) ? r.join(" · ") : r}`);
}
const jsFehler = [];
const bild = (page, n) => (process.env.BILDER ? page.screenshot({ path: join(process.env.BILDER, n + ".png") }) : null);
async function neueSeite(breite = 360, hoehe = 780) {
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE", serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => jsFehler.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.addInitScript(() => { try { localStorage.setItem("serband-akte-klapp", JSON.stringify({ ausbildung: 1, empfehlungen: 1, daten: 1 })); } catch (e) {} });
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  return page;
}
const passt = (page) => page.evaluate(() => {
  const s = document.querySelector("#sheet.open") || document.documentElement;
  return document.documentElement.scrollWidth <= innerWidth + 1 && s.scrollWidth <= s.clientWidth + 1 ? true : "seitlich wischbar";
});

/* ===== Fahrlehrer ===== */
async function app(migration) {
  const page = await neueSeite();
  await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 });
  await page.waitForTimeout(600);
  await page.evaluate((migration) => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    ensureAusbildungsplaene(); ensureDB();
    const c = DB.ausbildungsplaene.find((p) => p.standard) || DB.ausbildungsplaene[0];
    DB.students = [{ id: "b1", name: "Bea Erfunden", form: "B", created: Date.now(), plan: newPlan(), planId: c.id, planSnapshot: JSON.parse(JSON.stringify(c.stufen)), telefon: "" }];
    DB.lessons = []; DB.termine = []; DB.exams = [];
    _authUser = { id: "me", email: "me@example.org" }; _authProfile = { id: "me", fahrschule_id: "fs-x", rolle: "fahrlehrer" };
    _schuelerFristen.b1 = { vorbesitz: [] }; _theorieBesuch = { b1: [] };
    save();
    const liste = [{ id: "b1", name: "Bea Erfunden", klasse: "B", fahrlehrer_id: "me" }, { id: "b2", name: "Bruno Erfunden", klasse: "B", fahrlehrer_id: "x" }];
    window.__rpc = []; window.__da = ["b1"]; window.__zustand = "offen"; window.__code = "aaaaaaaaaa";
    window.getSupa = () => ({ rpc: async (name, args) => {
      window.__rpc.push({ name, args: JSON.parse(JSON.stringify(args || {})) });
      if (name.startsWith("theorie_qr_") && !migration) return { data: null, error: { code: "PGRST202", message: "fehlt" } };
      const d = (data) => ({ data, error: null });
      if (name === "theorie_schuelerliste") return d(liste);
      if (name === "theorie_teilnahme_tag") return d([]);
      if (name === "theorie_qr_sitzung_aktiv") return d({ ok: true, sitzung: null });
      if (name === "theorie_qr_starten") return d({ ok: true, sitzung: "00000000-0000-4000-8000-000000000001" });
      if (name === "theorie_qr_stand") return d({ ok: true, zustand: window.__zustand, lektionen: ["1", "2"], ab: new Date().toISOString(), bis: new Date(Date.now() + 1800000).toISOString(),
        code: window.__zustand === "offen" ? window.__code : null, rest: 20, anwesend: window.__da.map((id) => ({ id, name: liste.find((x) => x.id === id).name })) });
      if (name === "theorie_qr_manuell") { window.__da = window.__da.filter((x) => x !== args.p_schueler); if (args.p_an) window.__da.push(args.p_schueler); return d({ ok: true }); }
      if (name === "theorie_qr_beenden") return d({ ok: true });
      if (name === "theorie_qr_ausweis") return d({ ok: true, schluessel: (args.p_neu ? "c" : "b").repeat(64) });
      return d([]);
    }, from: () => ({ select: () => ({ in: () => ({ is: () => ({ order: () => ({ range: async () => ({ data: [], error: null }) }) }) }) }) }) });
  }, migration);
  return page;
}
const oeffneAnwesenheit = async (page) => { await page.evaluate(() => openTheorieAnwesenheit({ date: KR.todayISO(), von: "18:00", bis: "19:30", lektion: "1", art: "theorie" })); await page.waitForTimeout(500); };

{
  const page = await app(false);
  await oeffneAnwesenheit(page);
  await pruefe("A1", "ohne Migration: Anwesenheit wie vorher, kein QR-Knopf, kein Fehler", () => page.evaluate(() => !!document.querySelector("#taSpeichern") && !document.querySelector("#taQR")));
  await page.evaluate(() => { closeSheet(); routeDetail("b1"); }); await page.waitForTimeout(300);
  await pruefe("A2", "ohne Migration: kein Ausweis-Knopf in der Akte", () => page.evaluate(() => !!document.querySelector(".theorie-besuch") && !document.querySelector('[data-tb="ausweis"]')));
  await page.context().close();
}
{
  const page = await app(true);
  await oeffneAnwesenheit(page);
  await pruefe("B1", "mit Migration: Knopf „Mit QR-Code erfassen“", () => page.evaluate(() => !!document.querySelector("#taQR") || "fehlt"));
  await page.click("#taQR"); await page.waitForTimeout(200); await bild(page, "1-start");
  await pruefe("B2", "Start: Lektionen vorgewählt, Beginn aus dem Termin, 15/30 Minuten, passt bei 360 px", async () => {
    const r = await page.evaluate(() => [[...document.querySelectorAll("#tqLekt .pill.sel")].map((b) => b.dataset.k).join("+"), $("#tqBeginn").value, $("#tqVor").value, $("#tqNach").value].join(" "));
    return (r === "1 18:00 15 30" || r === "1+2 18:00 15 30") ? passt(page) : r;
  });
  await page.click("#tqLos"); await page.waitForTimeout(600); await bild(page, "2-code");
  await pruefe("B3", "Großer Code mit Anzahl, ohne einen einzigen Namen", () => page.evaluate(() => {
    const t = $("#sheet").textContent, b = $("#tqBild"), f = [];
    const start = window.__rpc.find((x) => x.name === "theorie_qr_starten");
    if (!start || start.args.p_vor !== 15 || start.args.p_nach !== 30 || !start.args.p_beginn) f.push("Start-Aufruf falsch");
    if (b.hidden || !b.src.startsWith("data:image") || b.getBoundingClientRect().width < 200) f.push("QR fehlt/klein");
    if (!t.includes("1 anwesend")) f.push("Anzahl fehlt");
    if (/Erfunden|Bea|Bruno/.test(t)) f.push("Name auf der Anzeige");
    return f;
  }));
  await pruefe("B4", "Code wechselt, sobald der Server einen neuen liefert", async () => {
    const alt = await page.$eval("#tqBild", (e) => e.src);
    await page.evaluate(() => { window.__code = "bbbbbbbbbb"; }); await page.waitForTimeout(4600);
    return (await page.$eval("#tqBild", (e) => e.src)) !== alt || "Bild unverändert";
  });
  await page.click("#tqNamen"); await page.waitForTimeout(300); await bild(page, "3-namen");
  await pruefe("B5", "Namen ansehen: Haken bei den Anwesenden; nachtragen und entfernen wirken", async () => {
    const vor = await page.$$eval("#tqListe input", (l) => l.map((i) => i.value + ":" + i.checked).join());
    if (vor !== "b1:true,b2:false") return vor;
    await page.click('#tqListe input[value="b2"]'); await page.waitForTimeout(150);
    await page.click('#tqListe input[value="b1"]'); await page.waitForTimeout(150);
    const r = await page.evaluate(() => [window.__da.join(), $("#tqNamenZahl").textContent, window.__rpc.filter((x) => x.name === "theorie_qr_manuell").map((x) => x.args.p_schueler + x.args.p_an).join()].join("|"));
    return r === "b2|1 anwesend|b2true,b1false" ? passt(page) : r;
  });
  await pruefe("B6", "Zurück-Taste: Namen → Code → Fenster zu, App bleibt", async () => {
    await page.goBack(); await page.waitForTimeout(600);
    if (!(await page.evaluate(() => $("#sheet").classList.contains("open") && !!document.querySelector("#tqLive") && !document.querySelector("#tqListe")))) return "erstes Zurück führt nicht zum Code";
    await page.goBack(); await page.waitForTimeout(600);
    return page.evaluate(() => (!$("#sheet").classList.contains("open") && location.pathname.endsWith("index.html")) || "zweites Zurück schließt nicht");
  });
  await pruefe("B7", "Fenster zu: keine Abfragen mehr", async () => {
    await page.waitForTimeout(4500);
    const n = await page.evaluate(() => window.__rpc.filter((x) => x.name === "theorie_qr_stand").length);
    await page.waitForTimeout(4500);
    return (await page.evaluate(() => window.__rpc.filter((x) => x.name === "theorie_qr_stand").length)) === n || "fragt weiter";
  });
  await oeffneAnwesenheit(page); await page.click("#taQR"); await page.click("#tqLos"); await page.waitForTimeout(500);
  await page.evaluate(() => { window.__zustand = "vorbei"; }); await page.waitForTimeout(4600);
  await pruefe("B8", "Zeitfenster vorbei: kein Code mehr", () => page.evaluate(() => ($("#tqBild").hidden && $("#sheet").textContent.includes("Das Zeitfenster ist vorbei")) || $("#sheet").textContent));
  await page.click("#tqEinrichten"); await page.waitForTimeout(300);
  await page.click('#tqListe [data-id="b2"]'); await page.waitForTimeout(300); await bild(page, "4-ausweis");
  await pruefe("B9", "Handy einrichten: persönlicher Code für den gewählten Schüler", () => page.evaluate(() =>
    (!!$("#tqAusweisBild") && $("#sheet").textContent.includes("Bruno Erfunden") && window.__rpc.some((x) => x.name === "theorie_qr_ausweis" && x.args.p_schueler === "b2" && !x.args.p_neu)) || $("#sheet").textContent));
  await page.click("#tqNeu"); await page.waitForTimeout(300);
  await pruefe("B10", "Neuer Ausweis (Handy verloren)", () => page.evaluate(() => window.__rpc.some((x) => x.name === "theorie_qr_ausweis" && x.args.p_neu) || "kein Aufruf"));
  await page.evaluate(() => { closeSheet(); }); await page.waitForTimeout(300);
  await oeffneAnwesenheit(page); await page.click("#taQR"); await page.click("#tqLos"); await page.waitForTimeout(500);
  await page.click("#tqEnde"); await page.waitForTimeout(300);
  await pruefe("B11", "Beenden schließt und meldet beim Server ab", () => page.evaluate(() => (!$("#sheet").classList.contains("open") && window.__rpc.some((x) => x.name === "theorie_qr_beenden")) || "nicht beendet"));
  await page.evaluate(() => routeDetail("b1")); await page.waitForTimeout(400);
  await pruefe("B12", "Akte: Knopf „QR-Ausweis fürs Handy“ öffnet den Ausweis", async () => {
    await page.click('[data-tb="ausweis"]'); await page.waitForTimeout(300);
    return page.evaluate(() => !!$("#tqAusweisBild") || "kein Ausweis");
  });
  await page.context().close();
}

/* ===== Schüler ===== */
{
  const page = await neueSeite();
  const aufrufe = []; let antwort = { ok: true, schon: false, vorname: "<b>Bea</b>", lektionen: ["1", "2"] };
  await page.route("**/rest/v1/rpc/theorie_qr_einchecken", (r) => {
    if (r.request().method() !== "POST") return r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
    aufrufe.push(r.request().postDataJSON());
    return antwort ? r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(antwort) }) : r.abort();
  });
  const S = "00000000-0000-4000-8000-000000000001", K = "a".repeat(64);
  const geh = async (hash) => { await page.goto(basis + "anwesenheit.html?n=" + Math.random() + "#" + hash, { waitUntil: "load" }); await page.waitForTimeout(350); };
  const text = () => page.evaluate(() => document.getElementById("karte").textContent);
  await geh(`s=${S}&c=abcdefabcd`);
  await pruefe("C1", "ohne Ausweis: Erklärung, kein Aufruf", async () => ((await text()).includes("noch nicht eingerichtet") && !aufrufe.length) || (await text()));
  await bild(page, "5-ohne-ausweis");
  await geh("k=" + K);
  await pruefe("C2", "Ausweis einrichten: gemerkt, aus der Adresszeile entfernt", () => page.evaluate((K) => (localStorage.getItem("tq-ausweis") === K && !location.hash && document.body.textContent.includes("Dein Handy ist eingerichtet")) || location.href, K));
  await geh(`s=${S}&c=abcdefabcd`);
  await pruefe("C3", "Scannen trägt ein; Vorname nur als Text; passt bei 360 px", async () => {
    const a = aufrufe[0];
    if (!a || a.p_sitzung !== S || a.p_code !== "abcdefabcd" || a.p_schluessel !== K || !/^[0-9a-f]{32}$/.test(a.p_geraet)) return JSON.stringify(a);
    const t = await text();
    if (!t.includes("Du bist eingetragen") || !t.includes("<b>Bea</b>, Lektion 1 + Lektion 2")) return t;
    return passt(page);
  });
  await bild(page, "6-eingetragen");
  for (const [f, soll] of [["code_alt", "abgelaufen"], ["vorbei", "Zu spät"], ["zu_frueh", "Noch zu früh"], ["handy", "schon jemand anderes"], ["entfernt", "Fahrlehrer"], ["ausweis", "Ausweis gilt nicht"]]) {
    antwort = { fehler: f }; await geh(`s=${S}&c=abcdefabcd`);
    await pruefe("C4", "Meldung bei " + f, async () => (await text()).includes(soll) || (await text()));
  }
  antwort = null; await geh(`s=${S}&c=abcdefabcd`);
  await pruefe("C5", "ohne Netz: „Nochmal versuchen“, danach eingetragen", async () => {
    if (!(await text()).includes("Keine Verbindung")) return await text();
    antwort = { ok: true, schon: true, vorname: "Bea", lektionen: ["1"] };
    await page.click("#nochmal"); await page.waitForTimeout(300);
    return (await text()).includes("schon eingetragen") || (await text());
  });
  await pruefe("C6", "gleiches Handy bleibt gleich; Ausweis lässt sich entfernen", async () => {
    if (new Set(aufrufe.map((a) => a.p_geraet)).size !== 1) return "Kennung wechselt";
    await page.click("#vergessen");
    return page.evaluate(() => localStorage.getItem("tq-ausweis") === null || "noch da");
  });
  await page.context().close();
}
await pruefe("Z", "keine JavaScript-Fehler", () => jsFehler);
await browser.close(); server.close();
console.log(fehler ? `${fehler} Fehler` : "Alles gut.");
process.exit(fehler ? 1 : 0);
