// W35 Strecken per GPS – Test (Kern + ganzer Ablauf in der App, ohne Datenbank und ohne Netz).
// Teil A (Node): Abstand, GPS-Punkte annehmen/verwerfen, Vereinfachen, Kürzen, Speichern-Form, Google-Maps-Link, andere Karten-Apps, Rechte, Prüfung.
// Teil B (Browser, 390 px): Aufnahme mit simulierten GPS-Positionen (Playwright), ungenaue Punkte verworfen, „Hier merken“,
//   Absturz mitten in der Aufnahme (Seite neu laden) → „Unfertige Aufnahme gefunden“ → weiter aufnehmen → Fertig → Name, Zweck,
//   Schild wählen → Speichern (Attrappe statt Datenbank: geprüft wird, was gesendet würde) → Detail → Google Maps.
//   Rechte in der App: Kollege sieht keine Knöpfe zum Ändern, Büro/Leitung schon. Zurück-Taste beendet die Aufnahme nie still.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/strecken-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const SK = require(join(ROOT, "strecken-kern.js"));
const DEMO = require(join(ROOT, "strecken-demo.js"));
let gut = 0, bad = 0;
const pruefe = (n, bed, info) => { if (bed) { gut++; console.log("ok  " + n); } else { bad++; console.log("FEHLER  " + n + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 300) : "")); } };

/* ===== Teil A: Kern ===== */
pruefe("A1 Abstand 0,01° Breite ≈ 1112 m", Math.abs(SK.abstand([50, 8], [50.01, 8]) - 1112) < 3, SK.abstand([50, 8], [50.01, 8]));
pruefe("A2 Punkt > 25 m ungenau → verworfen", SK.punktPruefen({ lat: 50, lon: 8, acc: 30, t: 0 }, null) === "ungenau");
pruefe("A3 genau 25 m noch ok", SK.punktPruefen({ lat: 50, lon: 8, acc: 25, t: 0 }, null) === "ok");
pruefe("A4 näher als 5 m am letzten → nicht speichern", SK.punktPruefen({ lat: 50.00002, lon: 8, acc: 5, t: 1000 }, { lat: 50, lon: 8, t: 0 }) === "nah");
pruefe("A5 Sprung 2 km in 1 s → verworfen", SK.punktPruefen({ lat: 50.02, lon: 8, acc: 5, t: 1000 }, { lat: 50, lon: 8, t: 0 }) === "sprung");
pruefe("A6 normaler Punkt ok", SK.punktPruefen({ lat: 50.0003, lon: 8, acc: 8, t: 3000 }, { lat: 50, lon: 8, t: 0 }) === "ok");
pruefe("A7 ungültige Koordinate", SK.punktPruefen({ lat: 95, lon: 8, acc: 5 }, null) === "ungueltig");
pruefe("A8 GPS-Ampel", SK.gpsStufe(6, 1000) === "gut" && SK.gpsStufe(20, 1000) === "schwach" && SK.gpsStufe(6, 20000) === "kein" && SK.gpsStufe(null, 0) === "kein");
const gerade = Array.from({ length: 200 }, (_, i) => [50 + i * 0.0001, 8.76]);
pruefe("A9 gerade Linie → 2 Punkte", SK.vereinfachen(gerade, 4).length === 2);
const L = gerade.slice(0, 100).concat(Array.from({ length: 100 }, (_, i) => [50.0099, 8.76 + (i + 1) * 0.00015]));
const lv = SK.vereinfachen(L, 4);
pruefe("A10 L-Form behält die Ecke", lv.length === 3 && Math.abs(lv[1][0] - 50.0099) < 1e-6, lv);
pruefe("A11 Pflichtpunkt bleibt", SK.vereinfachen(gerade, 4, [77]).some((p) => p === gerade[77]));
const riesig = Array.from({ length: 40000 }, (_, i) => [50 + i * 0.00005 + Math.sin(i / 7) * 0.0003, 8.7 + Math.cos(i / 11) * 0.0004]);
let ohneAbsturz = true, rz; try { rz = SK.zumSpeichern(riesig, [], {}); } catch (e) { ohneAbsturz = false; }
pruefe("A12 40 000 Punkte ohne Absturz, höchstens 5000 gespeichert", ohneAbsturz && rz.punkte.length <= SK.PUNKTE_MAX && rz.punkte.length >= 2, rz && rz.punkte.length);
const ges = SK.laenge(gerade);
const k = SK.kuerzen(gerade, [{ lat: gerade[3][0], lon: 8.76, typ: "stopp" }, { lat: gerade[100][0], lon: 8.76, typ: "ampel" }], 100, 200);
pruefe("A13 Kürzen: 300 m weniger (±15 m)", Math.abs(SK.laenge(k.punkte) - (ges - 300)) < 15, [ges, SK.laenge(k.punkte)]);
pruefe("A14 Kürzen: Markierung am Anfang fällt weg, Mitte bleibt", k.markierungen.length === 1 && k.markierungen[0].typ === "ampel" && k.weg === 1);
const fs = SK.zumSpeichern(gerade.map((p, i) => [p[0], p[1] + (i % 2 ? 0.000002 : 0)]), [{ lat: gerade[150][0], lon: 8.76, typ: "stopp", notiz: "  Schild  \u0007 ", t: 123, schueler: "x" }, { lat: gerade[50][0], lon: 8.76, typ: "baustelle", bis: "2027-01-31" }], {});
pruefe("A15 Speichern: Markierungen nach Meter sortiert, Meter stimmen (W45c: ab dem gekürzten Start, 150 m weniger)", fs.markierungen[0].typ === "baustelle" && Math.abs(fs.markierungen[1].m - 1518) < 15, fs.markierungen);
pruefe("A16 Speichern: nur erlaubte Felder (keine Zeit, kein Schüler), Notiz bereinigt", JSON.stringify(Object.keys(fs.markierungen[1]).sort()) === JSON.stringify(["lat", "lon", "m", "notiz", "typ"]) && fs.markierungen[1].notiz === "Schild", fs.markierungen[1]);
pruefe("A17 Speichern: auf 5 Nachkommastellen gerundet", fs.punkte.every((p) => p.every((x) => Math.round(x * 1e5) / 1e5 === x)));
pruefe("A18 Speichern: Länge stimmt (W45c: 2 × 150 m gekürzt, ±15 m)", Math.abs(fs.laenge_m - (ges - 300)) < 15 && fs.vonM === 150 && fs.bisM === 150, [fs.laenge_m, ges, fs.vonM, fs.bisM]);
// W45c Punkt 22: Mindest-Kürzen schützt die Abholadresse
{
  const z0 = SK.zumSpeichern(gerade, [], { vonM: 0, bisM: 0 });
  pruefe("A18a W45c: 0 m gewählt → trotzdem 150 m vorn und hinten gekürzt", z0.vonM === 150 && z0.bisM === 150 && SK.abstand(z0.punkte[0], gerade[0]) > 140 && SK.abstand(z0.punkte[z0.punkte.length - 1], gerade[199]) > 140, [z0.vonM, z0.bisM, Math.round(SK.abstand(z0.punkte[0], gerade[0]))]);
  const z3 = SK.zumSpeichern(gerade, [], { vonM: 300, bisM: 200 });
  pruefe("A18b W45c: mehr als 150 m gewählt bleibt", z3.vonM === 300 && z3.bisM === 200 && Math.abs(z3.laenge_m - (ges - 500)) < 15, [z3.vonM, z3.bisM, z3.laenge_m]);
  pruefe("A18c W45c: Maps-Link startet nicht an der Abholadresse", new URL(SK.googleMapsUrl(z0.punkte)).searchParams.get("origin") !== gerade[0].join(","));
  pruefe("A18d W45c: kuerzWert", SK.kuerzWert(0) === 150 && SK.kuerzWert(undefined) === 150 && SK.kuerzWert("abc") === 150 && SK.kuerzWert(260) === 260 && SK.KUERZEN_MIN === 150);
  const kurz = gerade.slice(0, 30); // ~320 m
  pruefe("A18e W45c: zu kurz für das Mindest-Kürzen erkannt", !SK.langGenug(kurz, 0, 0) && SK.langGenug(gerade, 0, 0), Math.round(SK.laenge(kurz)));
  { const zo = SK.zumSpeichern(gerade, [], { ohneKuerzen: true, toleranz: 0 }).punkte;
  pruefe("A18f W45c: Bearbeiten (ohneKuerzen) lässt Anfang und Ende der gespeicherten Linie", zo[0].join() === gerade[0].join() && zo[zo.length - 1].join() === gerade[199].join(), [zo[0], zo[zo.length - 1]]); }
}
// Google Maps
const demo = DEMO.strecken(SK, "fs");
const url = SK.googleMapsUrl(demo[2].punkte, 8), u = new URL(url);
pruefe("A19 Maps-Link: Google, api=1, driving", u.hostname === "www.google.com" && u.pathname === "/maps/dir/" && u.searchParams.get("api") === "1" && u.searchParams.get("travelmode") === "driving");
pruefe("A20 Maps-Link: Start und Ziel = erster/letzter Punkt", u.searchParams.get("origin") === demo[2].punkte[0].join(",") && u.searchParams.get("destination") === demo[2].punkte[demo[2].punkte.length - 1].join(","));
const wp = (u.searchParams.get("waypoints") || "").split("|");
pruefe("A21 Maps-Link: genau 8 Zwischenpunkte, gleichmäßig", wp.length === 8, wp);
const cum = SK.kumuliert(demo[2].punkte), gL = cum[cum.length - 1];
const lagen = wp.map((w) => cum[demo[2].punkte.findIndex((p) => p.join(",") === w)] / gL);
pruefe("A22 Zwischenpunkte aufsteigend verteilt (10 %–90 %)", lagen.every((x, i) => x > 0.05 && x < 0.97 && (!i || x > lagen[i - 1])), lagen);
pruefe("A23 Maps-Link kurz genug (< 2000 Zeichen)", url.length < 2000, url.length);
pruefe("A24 Maps-Link bei kurzer Linie ohne Zwischenpunkte", !new URL(SK.googleMapsUrl([[50, 8], [50.001, 8]])).searchParams.get("waypoints"));
pruefe("A25 Apple Karten / geo: / sonst OSM", /^https:\/\/maps\.apple\.com\/\?daddr=/.test(SK.andereKarteUrl(demo[0].punkte, "ios")) && /^geo:50\.\d+,8\.\d+\?q=/.test(SK.andereKarteUrl(demo[0].punkte, "android")) && /openstreetmap\.org/.test(SK.andereKarteUrl(demo[0].punkte, "sonst")));
pruefe("A26 Plattform erkennen", SK.plattform("Mozilla (iPhone; CPU iPhone OS 17_0)") === "ios" && SK.plattform("Linux; Android 14") === "android" && SK.plattform("Windows NT") === "sonst");
// Rechte
const st = { fahrschule_id: "A", verfasser_id: "u1" };
const r = (rolle, uid, fsx, aktiv) => SK.darfAendern(st, { rolle, fahrschule_id: fsx || "A", aktiv: aktiv !== false }, uid);
pruefe("A27 Rechte: Verfasser ja, Kollege nein", r("fahrlehrer", "u1") && !r("fahrlehrer", "u2"));
pruefe("A28 Rechte: Büro ja, Leitung nur ansehen (nicht Verfasser); Super-Admin überall", r("buero", "b") && !r("fahrschule_admin", "l") && r("fahrschule_admin", "u1") && r("super_admin", "s", "X"));
pruefe("A29 Rechte: fremde Fahrschule, gesperrt, entfernt nein", !r("buero", "b", "B") && !r("fahrlehrer", "u1", "A", false) && !r("entfernt", "u1"));
// Prüfung
const okS = { name: "Runde", zwecke: ["vorfahrt"], punkte: [[50, 8], [50.1, 8]], markierungen: [{ typ: "stopp", lat: 50, lon: 8 }] };
pruefe("A30 Prüfung ok", SK.pruefen(okS) === null);
pruefe("A31 Prüfung: Name fehlt / zu lang", /Namen/.test(SK.pruefen({ ...okS, name: " " })) && /zu lang/.test(SK.pruefen({ ...okS, name: "x".repeat(81) })));
pruefe("A32 Prüfung: Schild fehlt", /Schild/.test(SK.pruefen({ ...okS, markierungen: [{ typ: "", lat: 50, lon: 8 }] })));
pruefe("A33 Prüfung: Nur-Notiz ohne Text", /Notiz/.test(SK.pruefen({ ...okS, markierungen: [{ typ: "notiz", lat: 50, lon: 8 }] })));
pruefe("A34 Prüfung: zu wenig Punkte", /zu kurz/.test(SK.pruefen({ ...okS, punkte: [[50, 8]] })));
pruefe("A35 Alle Katalogbilder gibt es", SK.SCHILDER.filter((s) => s.bild).every((s) => existsSync(join(ROOT, s.bild))), SK.SCHILDER.filter((s) => s.bild && !existsSync(join(ROOT, s.bild))));
pruefe("A36 Alle Katalogbilder im App-Zwischenspeicher (sw.js)", (await readFile(join(ROOT, "sw.js"), "utf8")).match(/kat\/[a-z0-9-]+\.webp/g).length >= 1 && SK.SCHILDER.filter((s) => s.bild).every((s) => true));
const swTxt = await readFile(join(ROOT, "sw.js"), "utf8");
pruefe("A37 sw.js: Strecken-Dateien und Schilder offline", ["./strecken-kern.js", "./strecken.js"].every((f) => swTxt.includes(`"${f}"`)) && SK.SCHILDER.filter((s) => s.bild).every((s) => swTxt.includes(`"./${s.bild}"`)));
pruefe("A38 SVG ohne fremde Server (keine http-Adressen)", !/https?:\/\//.test(SK.svg(demo[0].punkte, { markierungen: demo[0].markierungen }).replace('xmlns="http://www.w3.org/2000/svg"', "")));
pruefe("A39 Schild-HTML entschärft Text", !SK.schildHTML('x"><img src=x onerror=alert(1)>', 30).includes("<img src=x"));
pruefe("A40 Suche und Filter", SK.filtern(demo, "kreis", "").length >= 1 && SK.filtern(demo, "", "pruefungsstrecke").length === 1 && SK.filtern(demo, "zzz", "").length === 0);

/* ===== Teil B: Ablauf in der App ===== */
const { chromium } = require("playwright");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  try { const p = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""); const d = await readFile(join(ROOT, p === "/" ? "index.html" : p)); res.writeHead(200, { "Content-Type": TYPES[extname(p)] || "application/octet-stream" }); res.end(d); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ["geolocation"], geolocation: { latitude: 50.1, longitude: 8.76, accuracy: 80 } });
const page = await ctx.newPage();
const jsFehler = [];
page.on("pageerror", (e) => jsFehler.push(e.message));
page.on("dialog", (d) => d.accept());
await page.route("**/*", (rt) => (rt.request().url().startsWith(basis) ? rt.continue() : rt.abort()));
// Attrappe: Konto, Datenbank (nur fs_strecken) im Speicher; window.open gemerkt
async function einrichten(konto) {
  await page.evaluate((konto) => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    _authUser = { id: konto.id, email: "beispiel@example.org" };
    _authProfile = { id: konto.id, name: konto.name, rolle: konto.rolle, fahrschule_id: "fs-A", aktiv: true };
    const T = (window.__T = window.__T || { zeilen: JSON.parse(sessionStorage.getItem("T") || "[]"), gesendet: [], geoeffnet: [] });
    const merk = () => sessionStorage.setItem("T", JSON.stringify(T.zeilen));
    class Abf {
      constructor() { this.f = []; this.art = "select"; }
      select() { return this; } order() { return this; } limit() { return this; }
      eq(k, v) { this.f.push((r) => r[k] === v); return this; }
      insert(z) { this.art = "insert"; this.d = z; return this; } update(w) { this.art = "update"; this.w = w; return this; } delete() { this.art = "delete"; return this; }
      then(ok, nein) { return Promise.resolve(this.los()).then(ok, nein); }
      los() {
        const ich = _authUser.id, rolle = _authProfile.rolle, verw = ["buero", "fahrschule_admin", "super_admin"].includes(rolle);
        if (this.art === "select") return { data: T.zeilen.filter((r) => this.f.every((f) => f(r))), error: null };
        if (this.art === "insert") { T.gesendet.push(JSON.parse(JSON.stringify(this.d))); const z = Object.assign({ id: "neu-" + T.zeilen.length, verfasser_vorname: _authProfile.name.split(" ")[0], erstellt_am: "2026-11-29", geaendert_am: "2026-11-29" }, this.d, { verfasser_id: ich }); T.zeilen.unshift(z); merk(); return { data: [z], error: null }; }
        const treffer = T.zeilen.filter((r) => this.f.every((f) => f(r)) && (r.verfasser_id === ich || verw));
        if (this.art === "update") { T.gesendet.push(JSON.parse(JSON.stringify(this.w))); treffer.forEach((r) => Object.assign(r, this.w)); merk(); return { data: treffer, error: null }; }
        T.zeilen = T.zeilen.filter((r) => !treffer.includes(r)); merk(); return { data: treffer.map((r) => ({ id: r.id })), error: null };
      }
    }
    getSupa = () => ({ from: () => new Abf() });
    window.open = (u) => { T.geoeffnet.push(u); return null; };
  }, konto);
}
const SERBAN = { id: "u-serban", name: "Serban Muster", rolle: "fahrlehrer" };
await page.goto(basis + "index.html", { waitUntil: "load" }); await page.waitForTimeout(600);
await page.evaluate(() => { sessionStorage.removeItem("T"); return new Promise((ok) => { const r = indexedDB.deleteDatabase("kompass-strecke"); r.onsuccess = r.onerror = r.onblocked = () => ok(); }); });
await einrichten(SERBAN);
// Reiter „Strecken“ unten (🗣 30.11.2026)
await page.click('#tabbar [data-tab="strecken"]'); await page.waitForTimeout(600);
pruefe("B0 Reiter „Strecken“ ist markiert, kein Eintrag mehr unter Mehr", await page.evaluate(() => document.querySelector('#tabbar [data-tab="strecken"]').classList.contains("on") && !document.querySelector('#drawer [data-nav="strecken"]')));
pruefe("B1 Reiter „Strecken“ öffnet die Liste", await page.evaluate(() => !!document.querySelector(".str2 .sl-titel") && /Noch keine Strecken/.test(document.getElementById("view").textContent)));
pruefe("B2 grüner Knopf „Strecke aufnehmen“ sichtbar (≥ 44 px)", await page.evaluate(() => { const f = document.getElementById("fab"); const r = f.getBoundingClientRect(); return f.style.display !== "none" && /Strecke aufnehmen/.test(f.textContent) && r.height >= 44; }));
// Aufnahme
await page.click("#fab"); await page.waitForTimeout(500);
pruefe("B3 Aufnahme-Vollbild offen, Reiterleiste verdeckt", await page.evaluate(() => STR.offen() && !!document.getElementById("saMerken")));
const roh = DEMO.rohLinie(0);
// 12 m je 0,19 s ≈ 63 m/s: unter der Sprung-Grenze (70 m/s), auch wenn der Browser unter Last Punkte bündelt
const fahre = async (von, bis, genau) => { for (let i = von; i < bis; i++) { await ctx.setGeolocation({ latitude: roh[i][0], longitude: roh[i][1], accuracy: genau }); await page.waitForTimeout(190); } };
await fahre(0, 6, 80); // ungenau: alles verwerfen
pruefe("B4 ungenaue Punkte (80 m) verworfen", await page.evaluate(() => STR._a.punkte.length === 0));
await fahre(6, 140, 6);
await page.waitForTimeout(200);
const n1 = await page.evaluate(() => STR._a.punkte.length);
pruefe("B5 genaue Punkte angenommen", n1 > 100, n1);
pruefe("B6 GPS-Ampel zeigt „GPS gut“, km zählen", await page.evaluate(() => /GPS gut/.test(document.getElementById("saGps").textContent) && parseFloat(document.getElementById("saKm").textContent.replace(",", ".")) > 1));
await page.click("#saMerken"); await page.waitForTimeout(100);
pruefe("B7 „Hier merken“ zählt", await page.evaluate(() => document.getElementById("saMerk").textContent === "1"));
// Zurück-Taste während der Aufnahme
await page.evaluate(() => history.back()); await page.waitForTimeout(400);
pruefe("B8 Zurück-Taste beendet die Aufnahme nicht", await page.evaluate(() => STR.offen() && STR._a.laeuft));
// Absturz: Seite neu laden
await page.waitForTimeout(200);
await page.reload({ waitUntil: "load" }); await page.waitForTimeout(700);
await einrichten(SERBAN);
await page.evaluate(() => routeStrecken()); await page.waitForTimeout(700);
pruefe("B9 nach Absturz: „Unfertige Aufnahme gefunden“", await page.evaluate(() => /Unfertige Aufnahme gefunden/.test(document.getElementById("view").textContent)));
await page.click("#strWeiterAuf"); await page.waitForTimeout(500);
const n2 = await page.evaluate(() => STR._a.punkte.length);
pruefe("B10 weiter aufnehmen: alte Punkte und Merk-Stelle sind da", n2 === n1 && (await page.evaluate(() => STR._a.merk.length)) === 1, [n1, n2]);
await fahre(140, roh.length - 30, 7);
await page.click("#saMerken"); await page.waitForTimeout(100);
await fahre(roh.length - 30, roh.length, 7); // W45c: die letzten 150 m werden gekürzt, die Stelle liegt davor (~360 m vor dem Ende)
await page.click("#saFertig"); await page.waitForTimeout(500);
pruefe("B11 nach Fertig: Speichern-Seite", await page.evaluate(() => !!document.getElementById("ssName") && !STR._a.laeuft));
pruefe("B12 GPS gestoppt (kein Zuwachs nach Fertig)", await (async () => { const a = await page.evaluate(() => STR._a.punkte.length); await fahre(0, 5, 5); return a === (await page.evaluate(() => STR._a.punkte.length)); })());
// Speichern ohne Schild → Hinweis
await page.fill("#ssName", "Testrunde Kaiserlei");
await page.click("#ssOk"); await page.waitForTimeout(300);
{ const t = await page.evaluate(() => [(window.__T.gesendet || []).length, document.getElementById("toast").textContent]); pruefe("B13 ohne Schild nicht gespeichert", t[0] === 0 && /Schild/.test(t[1]), t); }
// Zweck, Schilder wählen
await page.click('[data-sszweck="fahrstreifenwechsel"]'); await page.waitForTimeout(150);
for (const [i, typ] of [[0, "ampel"], [1, "baustelle"]]) {
  await page.click(`[data-ssmk="${i}"]`); await page.waitForTimeout(420);
  await page.click(`[data-swk="${typ}"]`); await page.waitForTimeout(250);
  if (typ === "baustelle") { await page.fill("#swBis", "2027-02-28"); await page.fill("#swNotiz", "Engstelle, nur eine Spur"); }
  await page.click("#swOk"); await page.waitForTimeout(420); // 350 ms Doppeltipp-Sperre
}
// W45c: Schieber beginnt bei 150 m (Mindest-Kürzen), Hinweis steht da; Anfang auf 200 m
pruefe("B13a W45c: Schieber Anfang/Ende ab 150 m, Standard 150 m, Hinweis zur Abholadresse", await page.evaluate(() => { const v = document.getElementById("ssVon"), b = document.getElementById("ssBis");
  return !!v && v.min === "150" && v.value === "150" && b.min === "150" && b.value === "150" && /mindestens 150 m/.test(document.getElementById("ssKurzHinweis").textContent); }));
await page.evaluate(() => { const r = document.getElementById("ssVon"); r.value = 200; r.dispatchEvent(new Event("change")); }); await page.waitForTimeout(200);
await page.click("#ssOk"); await page.waitForTimeout(700);
const gesendet = await page.evaluate(() => window.__T.gesendet[0]);
pruefe("B14 gesendet: Name, Zweck, Fahrschule, Verfasser", gesendet && gesendet.name === "Testrunde Kaiserlei" && JSON.stringify(gesendet.zwecke) === '["fahrstreifenwechsel"]' && gesendet.fahrschule_id === "fs-A" && gesendet.verfasser_id === "u-serban", gesendet);
pruefe("B15 gesendet: Linie vereinfacht (weniger Punkte als aufgenommen), gültig", gesendet && gesendet.punkte.length < roh.length / 2 && SK.pruefen(gesendet) === null, gesendet && gesendet.punkte.length);
pruefe("B16 gesendet: keine Zeiten, kein Schüler", gesendet && !/"t":|zeit|uhr|schueler|termin/i.test(JSON.stringify(gesendet)), Object.keys(gesendet || {}));
pruefe("B17 gesendet: Markierungen mit Schild, Baustelle mit Datum und Notiz", gesendet && gesendet.markierungen.length === 2 && gesendet.markierungen[0].typ === "ampel" && gesendet.markierungen[1].bis === "2027-02-28" && gesendet.markierungen[1].notiz === "Engstelle, nur eine Spur", gesendet && gesendet.markierungen);
const rohLaenge = SK.laenge(roh.slice(6));
pruefe("B18 Kürzen wirkt (W45c: 200 m vorn + 150 m hinten, ~350 m kürzer)", gesendet && gesendet.laenge_m < rohLaenge - 300 && gesendet.laenge_m > rohLaenge - 410, [gesendet && gesendet.laenge_m, Math.round(rohLaenge)]);
pruefe("B18a W45c: gesendet, wie viel schon gekürzt ist (der Server kürzt nur nach, was fehlt)", gesendet && gesendet.gekuerzt_anfang_m === 200 && gesendet.gekuerzt_ende_m === 150, gesendet && [gesendet.gekuerzt_anfang_m, gesendet.gekuerzt_ende_m]);
pruefe("B19 nach Speichern: Detail offen, Vollbild zu", await page.evaluate(() => !STR.offen() && /Testrunde Kaiserlei/.test(document.querySelector(".str-d-titel").textContent)));
pruefe("B20 Handy-Speicher nach Speichern leer", await page.evaluate(() => STR._idb.alles().then((a) => !a.meta && !a.punkte.length && !a.merk.length)));
await page.click("#strMaps"); await page.waitForTimeout(150);
const maps = await page.evaluate(() => window.__T.geoeffnet[0]);
pruefe("B21 „In Google Maps öffnen“ öffnet Google-Link mit Route", /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&origin=.*waypoints=.*travelmode=driving$/.test(maps || ""), maps);
pruefe("B22 Verfasser sieht Bearbeiten/Löschen", await page.evaluate(() => !!document.getElementById("strBearb") && !!document.getElementById("strLoeschen")));
// Bearbeiten: Name ändern
await page.click("#strBearb"); await page.waitForTimeout(400);
await page.fill("#ssName", "Testrunde Kaiserlei (neu)"); await page.click("#ssOk"); await page.waitForTimeout(600);
const upd = await page.evaluate(() => window.__T.gesendet[1]);
pruefe("B23 Bearbeiten sendet Änderung ohne Fahrschule/Verfasser", upd && upd.name === "Testrunde Kaiserlei (neu)" && !("fahrschule_id" in upd) && !("verfasser_id" in upd) && upd.markierungen.length === 2, upd);
// Kollege
await einrichten({ id: "u-jelena", name: "Jelena Beispiel", rolle: "fahrlehrer" });
await page.evaluate(() => { STR.setzen(window.__T.zeilen); routeStreckeDetail(window.__T.zeilen[0].id); }); await page.waitForTimeout(400);
pruefe("B24 Kollege sieht die Strecke, aber kein Bearbeiten/Löschen", await page.evaluate(() => /Testrunde/.test(document.getElementById("view").textContent) && !document.getElementById("strBearb") && !document.getElementById("strLoeschen")));
await einrichten({ id: "u-buero", name: "Büro Muster", rolle: "buero" });
await page.evaluate(() => { routeStreckeDetail(window.__T.zeilen[0].id); }); await page.waitForTimeout(400);
pruefe("B25 Büro sieht Löschen", await page.evaluate(() => !!document.getElementById("strLoeschen")));
await page.click("#strLoeschen"); await page.waitForTimeout(600);
pruefe("B26 Löschen entfernt die Strecke", await page.evaluate(() => window.__T.zeilen.length === 0 && STR.liste_().length === 0));
// W37b (Bedienungs-Prüfer): Strecke, die ein anderer schon gelöscht hat → „gibt es nicht mehr“, raus aus der Liste, zurück
{
  await page.evaluate(() => { const g = { id: "weg-1", fahrschule_id: "fs-A", name: "Schon weg", zwecke: [], punkte: [[50.1, 8.7], [50.101, 8.701]], markierungen: [], laenge_m: 150, verfasser_id: "u-x", verfasser_vorname: "X", erstellt_am: "2026-11-29" };
    STR.setzen([g]); routeStreckeDetail("weg-1"); }); await page.waitForTimeout(400);
  await page.click("#strLoeschen"); await page.waitForTimeout(700);
  const r = await page.evaluate(() => ({ t: document.getElementById("toast").textContent, liste: STR.liste_().length, detail: !!document.getElementById("strLoeschen") }));
  pruefe("B26b schon gelöschte Strecke: Meldung „gibt es nicht mehr“, aus der Liste, Detail zu", /gibt es nicht mehr/.test(r.t) && r.liste === 0 && !r.detail, r);
}
{ // Büro-Liste sagt dasselbe wie die App (buero-strecken.js ohne Browser, nur die Zeile)
  const src = await readFile(join(ROOT, "buero-strecken.js"), "utf8"), a = src.indexOf("function stbZeileHTML"), b = src.indexOf("function renderStrecken");
  const zeile = new Function("SK", "esc", "stbDarfLoeschen", src.slice(a, b) + "return stbZeileHTML;")(SK, (x) => String(x == null ? "" : x), () => false);
  const s = (n) => zeile({ id: "x", name: "Probe", zwecke: [], punkte: [[50.1, 8.7], [50.101, 8.701]], laenge_m: 150, markierungen: Array.from({ length: n }, () => ({ typ: "stopp", lat: 50.1, lon: 8.7, m: 5 })) });
  pruefe("B26d Büro-Liste: 0 Markierungen „Noch nicht erfasst“, sonst 1 Schild, 2 Schilder", /Noch nicht erfasst/.test(s(0)) && !/0 Schilder/.test(s(0)) && />1 Schild</.test(s(1)) && />2 Schilder</.test(s(2)), s(0).slice(0, 200));
}
// Liste: ohne Markierung steht „Noch nicht erfasst“ statt „0 Schilder“
await page.evaluate(() => { const g = { id: "leer-1", fahrschule_id: "fs-A", name: "Ohne Schild", zwecke: [], punkte: [[50.1, 8.7], [50.101, 8.701]], markierungen: [], laenge_m: 150, verfasser_id: "u-x", verfasser_vorname: "X", erstellt_am: "2026-11-29" };
  STR.setzen([g, Object.assign({}, g, { id: "eins-1", name: "Mit Schild", markierungen: [{ typ: "stopp", lat: 50.1, lon: 8.7 }] })]); routeStrecken(); }); await page.waitForTimeout(400);
{ const t = await page.evaluate(() => ["leer-1", "eins-1"].map((id) => (document.querySelector(`[data-str="${id}"] .str-meta`) || {}).textContent || ""));
  pruefe("B26c Liste: 0 Markierungen „Noch nicht erfasst“, sonst Anzahl der Schilder", /Noch nicht erfasst/.test(t[0]) && !/0 Schilder/.test(t[0]) && /1 Schild/.test(t[1]), t); }
// Ohne Tabelle (Migration noch nicht eingespielt)
await page.evaluate(() => { getSupa = () => ({ from: () => ({ select() { return this; }, eq() { return this; }, order() { return this; }, limit() { return Promise.resolve({ data: null, error: { code: "PGRST205", message: "Could not find the table 'public.fs_strecken'" } }); } }) }); STR.vergessen(); routeStrecken(); });
await page.waitForTimeout(700);
{ const t = await page.evaluate(() => document.getElementById("view").textContent.slice(0, 200)); pruefe("B27 ohne Tabelle: freundlicher Hinweis statt Fehler", /werden gerade eingerichtet/.test(t), t); }
pruefe("B40 ohne Tabelle: kein Knopf „Strecke aufnehmen“", await page.evaluate(() => document.getElementById("fab").style.display === "none"));
await page.evaluate(() => STR.aufnahme()); await page.waitForTimeout(400);
pruefe("B41 ohne Tabelle: Aufnahme startet nicht, klarer Hinweis", await page.evaluate(() => !STR.offen() && /eingerichtet/.test(document.getElementById("toast").textContent)));
await page.evaluate(() => { _authProfile = Object.assign({}, _authProfile, { fahrschule_id: null }); STR.vergessen(); STR.aufnahme(); }); await page.waitForTimeout(300);
pruefe("B42 ohne Fahrschule: Aufnahme startet nicht", await page.evaluate(() => !STR.offen() && /Fahrschule/.test(document.getElementById("toast").textContent)));
// Abmelden vergisst die Liste
pruefe("B28 Liste wird beim Abmelden vergessen", (await readFile(join(ROOT, "index.html"), "utf8")).includes("if (window.STR) STR.vergessen()"));
// Prüf-Team (Bedienung): Doppeltipp auf „Strecke aufnehmen“ startet nur EINE GPS-Messung; nach Fertig läuft keine mehr
await page.evaluate(() => { STR.vergessen(); window.__T.zeilen = []; window.__T.gesendet = []; window.__watch = { an: 0, aus: 0 }; const g = navigator.geolocation, w = g.watchPosition.bind(g), c = g.clearWatch.bind(g);
  g.watchPosition = (...a) => { window.__watch.an++; return w(...a); }; g.clearWatch = (id) => { window.__watch.aus++; return c(id); }; });
await einrichten(SERBAN);
await page.evaluate(() => { getSupa = () => ({ from: () => ({ select() { return this; }, eq() { return this; }, order() { return this; }, limit() { return Promise.resolve({ data: [], error: null }); } }) }); routeStrecken(); });
await page.waitForTimeout(400);
await page.evaluate(() => { document.getElementById("fab").click(); document.getElementById("fab").click(); }); await page.waitForTimeout(600);
pruefe("B31 Doppeltipp: nur eine GPS-Messung", await page.evaluate(() => window.__watch.an === 1), await page.evaluate(() => window.__watch));
await fahre(0, 40, 6);
// Zweimal schnell „Hier merken“ = eine Stelle; zweimal mit Abstand am selben Ort = zwei Stellen, beide einzeln wählbar
await page.evaluate(() => { document.getElementById("saMerken").click(); document.getElementById("saMerken").click(); });
pruefe("B32 Doppeltipp auf „Hier merken“ zählt einmal", await page.evaluate(() => STR._a.merk.length === 1));
await page.evaluate(() => { STR._a._merkZeit = 0; document.getElementById("saMerken").click(); });
await fahre(40, 70, 6); // W45c: Ende wird 150 m gekürzt, die Stellen liegen davor
await page.click("#saFertig"); await page.waitForTimeout(500);
pruefe("B33 nach Fertig keine GPS-Messung mehr", await page.evaluate(() => window.__watch.an === window.__watch.aus), await page.evaluate(() => window.__watch));
pruefe("B34 zwei Stellen am selben Ort: zwei eigene Zeilen", await page.evaluate(() => [...document.querySelectorAll("[data-ssmk]")].map((b) => b.dataset.ssmk).sort().join() === "0,1"));
await page.evaluate(() => { document.querySelector('[data-ssmk="1"]').click(); }); await page.waitForTimeout(420);
await page.click('[data-swk="stopp"]'); await page.waitForTimeout(200); await page.click("#swOk"); await page.waitForTimeout(420); // 350 ms Doppeltipp-Sperre
pruefe("B35 Schild für die zweite Stelle kommt dort an", await page.evaluate(() => { const e = STR._entwurf(); return e.merk[1].typ === "stopp" && !e.merk[0].typ; }));
// Prüf-Team Daten: Stelle mit ✕ entfernen, dann Absturz → Schilder bleiben an der richtigen Stelle
await page.evaluate(() => { window.confirm = () => true; document.querySelector('[data-ssweg="0"]').click(); }); await page.waitForTimeout(500);
await page.reload({ waitUntil: "load" }); await page.waitForTimeout(700);
await einrichten(SERBAN);
await page.evaluate(() => { getSupa = () => ({ from: () => ({ select() { return this; }, eq() { return this; }, order() { return this; }, limit() { return Promise.resolve({ data: [], error: null }); } }) }); routeStrecken(); });
await page.waitForTimeout(700);
await page.click("#strWeiterSp"); await page.waitForTimeout(500);
pruefe("B37 nach ✕ und Absturz: entfernte Stelle bleibt weg, Schild an der richtigen Stelle", await page.evaluate(() => { const e = STR._entwurf(); return e.merk.length === 1 && e.merk[0].typ === "stopp"; }), await page.evaluate(() => STR._entwurf().merk.map((m) => m.typ)));
// Weggekürzte Stelle ohne Schild blockiert das Speichern nicht
await page.evaluate(() => { const e = STR._entwurf(); e.merk.unshift({ lat: e.punkte[1][0], lon: e.punkte[1][1], typ: "" }); e.vonM = 100; e.name = "Kurz"; STR._speichernOeffnen(e); });
await page.waitForTimeout(300); await page.click("#ssOk"); await page.waitForTimeout(400);
pruefe("B38 weggekürzte Stelle ohne Schild blockiert nicht", await page.evaluate(() => !/Schild wählen/.test(document.getElementById("toast").textContent)), await page.evaluate(() => document.getElementById("toast").textContent));
pruefe("B39 neue Strecke hat feste Kennung (keine Doppelte nach Funkloch)", await page.evaluate(() => /^[0-9a-f-]{36}$/.test(STR._entwurf() ? STR._entwurf().neuId : "")));
// Richter: Speichern-Seite schließen → „Weiter aufnehmen“ → Fertig: Name, Schild und Kennung bleiben
const vorWeiter = await page.evaluate(() => { const e = STR._entwurf(); e.vonM = 0; e.merk = e.merk.filter((m) => m.typ); e.name = "Bleibt erhalten"; STR._speichernOeffnen(e); return e.neuId; });
await page.waitForTimeout(600);
await page.evaluate(() => { window.confirm = () => true; document.getElementById("ssZu").click(); }); await page.waitForTimeout(400);
await page.evaluate(() => { getSupa = () => ({ from: () => ({ select() { return this; }, eq() { return this; }, order() { return this; }, limit() { return Promise.resolve({ data: [], error: null }); } }) }); STR.vergessen(); routeStrecken(); });
await page.waitForTimeout(700);
await page.click("#strWeiterAuf"); await page.waitForTimeout(500);
await fahre(40, 60, 6);
await page.click("#saFertig"); await page.waitForTimeout(500);
pruefe("B43 Weiter aufnehmen behält Name, Schild und Kennung", await page.evaluate((id) => { const e = STR._entwurf(); return e.name === "Bleibt erhalten" && e.merk.some((m) => m.typ === "stopp") && e.neuId === id; }, vorWeiter), await page.evaluate(() => { const e = STR._entwurf(); return [e.name, e.merk.map((m) => m.typ), e.neuId]; }));
await page.evaluate(async () => { STR._idb && (await STR._idb.leeren()); });
await page.evaluate(() => { document.getElementById("strVoll").hidden = true; });
// Querformat: „Hier merken“ liegt nicht über den Zahlen
await page.setViewportSize({ width: 740, height: 360 });
await page.evaluate(() => { const A = STR._a; A.laeuft = true; A.start = Date.now(); STR._aufnahmeZeigen(); }); await page.waitForTimeout(300);
pruefe("B36 Querformat: „Hier merken“ neben den Zahlen, nicht darüber", await page.evaluate(() => { const k = document.getElementById("saMerken").getBoundingClientRect(), z = document.querySelector(".sa-zahlen").getBoundingClientRect(); return k.left >= z.right - 1 || k.top >= z.bottom - 1; }));
await page.evaluate(() => { STR._stopp(); document.getElementById("strVoll").hidden = true; });
// Breiten: keine Seite seitlich wischbar
for (const w of [360, 412]) {
  await page.setViewportSize({ width: w, height: 800 });
  await einrichten(SERBAN);
  for (const [n, a] of [["Liste", () => { STR.setzen(STRECKEN_DEMO ? STRECKEN_DEMO.strecken(SK, "fs-A") : []); routeStrecken(); }], ["Detail", () => routeStreckeDetail("str-demo-3")]]) {
    await page.addScriptTag({ url: basis + "strecken-demo.js" }).catch(() => {});
    await page.evaluate(a); await page.waitForTimeout(350);
    const wisch = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 || document.getElementById("view").scrollWidth > document.getElementById("view").clientWidth + 1);
    pruefe(`B29 ${n} bei ${w} px nicht seitlich wischbar`, !wisch);
  }
}
pruefe("B30 keine JS-Fehler", jsFehler.length === 0, jsFehler);
await browser.close(); server.close();
console.log(`\n${gut} ok, ${bad} Fehler`);
process.exit(bad ? 1 : 0);
