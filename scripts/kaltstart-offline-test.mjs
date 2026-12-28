// W36: Kaltstart ohne Netz. Die App war einmal online (Daten im Gerät, Service Worker hat alles zwischengespeichert),
// dann wird sie ohne Internet neu geöffnet. Kundennummer und Anschrift kommen nur vom Server und fehlen dann.
// Erwartet: kein JS-Fehler, kein leerer Bildschirm, Schülerliste und Akte gehen, Akte-Druck ohne Kundennummer/Anschrift-Zeilen.
// L1 (Prüfungstestfahrt A3): Der Server hat online „punkte: 1“ gemeldet. Nach dem Kaltstart ohne Netz gibt es die Fehlerlisten, den Zähler und die eigenen Tasten trotzdem.
// D18 (Stufe D): Der Lernstand geht nach dem Kaltstart ohne Netz, mit dem Stand aus dem Handy; „Als nächsten Fokus nehmen“ auch.
// Echter Browser, Attrappe statt Datenbank (buero-vorfuehrung.js), erfundene Namen. Es wird nichts verschickt.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/kaltstart-offline-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { bauDaten } = require("../buero-vorfuehrung.js");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
let netz = true; // false: der Test-Server antwortet nicht mehr (wie ohne Internet; nur der Service Worker liefert)
const server = createServer(async (req, res) => {
  if (!netz) { req.socket.destroy(); return; }
  try { const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""); const d = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad)); res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(d); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const fake = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
// Ohne Netz: jede Abfrage an die Datenbank antwortet wie supabase-js ohne Verbindung ({ error: "Failed to fetch" }), die Anmeldung kommt aus dem Gerät
const OHNE_NETZ = `;(function(){ const o = window.supabase.createClient; window.supabase.createClient = function(){ const c = o.apply(this, arguments);
  if (!window.__OHNE_NETZ) return c;
  const fehler = { data: null, error: { message: "TypeError: Failed to fetch" } };
  const kette = () => { const p = Promise.resolve(fehler); const k = new Proxy(function(){}, { get: (t, n) => n === "then" ? p.then.bind(p) : n === "catch" ? p.catch.bind(p) : n === "finally" ? p.finally.bind(p) : () => k, apply: () => k }); return k; };
  c.from = () => kette(); c.rpc = async () => fehler; c.functions = { invoke: async () => fehler };
  return c; }; })();`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const heute = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
let ok = 0, schlecht = 0;
function pruefe(name, bed, info) { if (bed) { ok++; console.log("ok  " + name); } else { schlecht++; console.log("FEHLER  " + name + (info ? " · " + info : "")); } }
const warte = (p, ms = 300) => p.waitForTimeout(ms);

const daten = bauDaten(heute);
daten.tabellen.snapshots = [{ user_id: "fl-1", data: null, updated_at: new Date().toISOString() }];
// Ein Schüler mit Kundennummer und Anschrift (online sichtbar, offline nicht vorhanden)
const s4 = daten.tabellen.schueler.find((s) => s.id === "s4");
Object.assign(s4, { kundennummer: 42, strasse: "Musterweg 1", plz: "12345", ort: "Musterstadt" });
daten.tabellen.schueler.forEach((s) => { if (!("kundennummer" in s)) Object.assign(s, { kundennummer: null, strasse: null, plz: null, ort: null }); });

// Lernstand: eine erfundene Testfahrt, die online geladen wurde
daten.tabellen.pruefungs_testfahrten = [{ id: "tf-muster-1", schueler_id: "s4", schueler_name: "Elias Muster", fahrlehrer_id: "fl-1", fahrlehrer_name: "Anton Muster", klasse: "B", beginn: "2026-12-20T12:00:00.000Z", ende: "2026-12-20T12:51:00.000Z", dauer_s: 3060, soll_min: 50, fahrzeit_min: 25, ergebnis: "runde", fahrten: null, gespeichert_am: "2026-12-20T12:52:00.000Z",
  eintraege: [{ s: 60, k: "ort", o: "zebrastreifen", n: 1 }, { s: 65, k: "stop", z: 1 }, { s: 120, k: "ort", o: "ampel", n: 2 }, { s: 125, k: "beo", z: 2, f: ["schulterblick"] }] }];

const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE", serviceWorkers: "allow" });
const page = await ctx.newPage();
const fehler = [];
page.on("pageerror", (e) => fehler.push(String(e)));
page.on("dialog", (d) => d.accept());
await ctx.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake + OHNE_NETZ }));
await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
await ctx.addInitScript((d) => {
  if (sessionStorage.getItem("__ohneNetz") === "1") window.__OHNE_NETZ = true;
  window.__FAKE = { tabellen: JSON.parse(d.tabellen), konten: d.konten, session: { user: { id: "fl-1", email: "anton@example.org" } } };
  // Prüfungstestfahrt: der Server kann Fehlerpunkte (punkte: 1); gesendete Fahrten landen in __TF_GESENDET
  window.__TF_GESENDET = [];
  window.__FAKE.rpcs = { pruefungs_testfahrt_stand: () => ({ an: true, regeln: { B: { gesamt: 50, fahrzeit: 25 } }, jahre: 5, punkte: 1 }), pruefungsreife_stand: () => [], pruefungs_testfahrt_speichern: (a) => { window.__TF_GESENDET.push(a.p); return { ok: true, id: a.p.id, neu: true }; } };
}, { tabellen: JSON.stringify(daten.tabellen), konten: daten.konten });

// ---------- 1. Online: anmelden, Daten holen, Service Worker füllt den Zwischenspeicher ----------
await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 });
await page.waitForFunction(() => typeof _authUser !== "undefined" && _authUser && document.getElementById("loginOverlay").classList.contains("hidden"), null, { timeout: 20000 }).catch(() => {});
await warte(page, 1500);
const sw = await page.evaluate(async () => { try { const r = await navigator.serviceWorker.ready; return !!r.active; } catch (e) { return false; } });
pruefe("K1 Service Worker aktiv", sw);
await page.waitForFunction(async () => { const k = await caches.keys(); for (const n of k) { const c = await caches.open(n); if (await c.match("./index.html") || await c.match("index.html")) return true; } return false; }, null, { timeout: 20000 }).catch(() => {});
const online = await page.evaluate(() => { const s = DB.students.find((x) => x.id === "s4"); return { n: DB.students.length, kn: typeof _kundenNrInfo === "function" && s ? (_kundenNrInfo("s4") || {}).text : null }; });
pruefe("K2 online: Schüler da, Kundennummer K-00042 sichtbar", online.n > 3 && online.kn === "K-00042", JSON.stringify(online));
// Wie im Alltag: Der Stand kommt beim Öffnen der App oder der Akte von selbst, der Test fragt ihn nicht eigens ab
await page.evaluate(() => routeDetail("s4"));
await page.waitForFunction(() => { try { return JSON.parse(localStorage.getItem("kompass-testfahrt-liste-v1")).punkte === 1; } catch (e) { return false; } }, null, { timeout: 8000 }).catch(() => {});
pruefe("L1 online: der Stand „punkte: 1“ liegt im Handy", await page.evaluate(() => (JSON.parse(localStorage.getItem("kompass-testfahrt-liste-v1") || "{}")).punkte === 1));
await page.evaluate(() => { try { save(); } catch (e) {} });
await warte(page, 600);

// ---------- 2. Ohne Netz neu öffnen (Kaltstart) ----------
netz = false;
await ctx.setOffline(true);
// So legt supabase-js die Anmeldung im Gerät ab (die Attrappe tut das nicht): ohne sie gäbe es offline keinen Zugang
await page.evaluate(() => { sessionStorage.setItem("__ohneNetz", "1"); localStorage.setItem("sb-test-auth-token", JSON.stringify({ access_token: "x", refresh_token: "r", expires_at: 1, user: { id: "fl-1", email: "anton@example.org" } })); });
fehler.length = 0;
await page.reload({ waitUntil: "load", timeout: 20000 }).catch((e) => fehler.push("reload: " + e.message));
await warte(page, 3000);
const stand = await page.evaluate(() => ({
  ohneNetz: !!window.__OHNE_NETZ,
  login: !document.getElementById("loginOverlay").classList.contains("hidden"),
  view: (document.querySelector("#view") || {}).textContent ? document.querySelector("#view").textContent.replace(/\s+/g, " ").trim().length : 0,
  n: (typeof DB !== "undefined" && DB.students || []).length, akteS4: typeof DB !== "undefined" && !!DB.students.find((x) => x.id === "s4"),
  online: navigator.onLine, sitz: typeof _gespeicherteSupabaseSitzung === "function" ? JSON.stringify(_gespeicherteSupabaseSitzung()) : "-", owner: typeof _lokalerDatenEigentuemer === "function" ? _lokalerDatenEigentuemer() : "-",

}));
pruefe("K3 Kaltstart ohne Netz: App öffnet aus dem Zwischenspeicher, Daten aus dem Gerät", stand.ohneNetz && stand.n > 3, JSON.stringify(stand));
pruefe("K4 kein leerer Bildschirm", stand.view > 50 || stand.login, JSON.stringify(stand));
// Schülerliste und Akte des Schülers mit (online) Kundennummer/Anschrift
await page.evaluate(() => { try { routeHome(); } catch (e) { window.__err = String(e); } });
await warte(page, 600);
const liste = await page.evaluate(() => ({ txt: document.querySelector("#view").textContent, err: window.__err || "" }));
pruefe("K5 Startseite offline sichtbar, ohne Kundennummer und ohne Fehler", liste.txt.replace(/\s+/g, " ").trim().length > 50 && !/K-000|undefined/.test(liste.txt) && !liste.err, liste.err || liste.txt.slice(0, 120));
await page.evaluate(() => { try { routeDetail("s4"); } catch (e) { window.__err = String(e); } });
await warte(page, 800);
const akte = await page.evaluate(() => ({ txt: document.querySelector("#view").textContent.replace(/\s+/g, " "), err: window.__err || "" }));
pruefe("K6 Akte offline: öffnet, Name da, keine Kundennummer, keine leere Anschrift-Karte mit „undefined“", /Elias Muster/.test(akte.txt) && !/K-000|undefined|null/.test(akte.txt) && !akte.err, akte.err || akte.txt.slice(0, 160));
// Akte drucken: Kopf ohne Kundennummer/Anschrift-Zeilen, kein Platzhalter
const druck = await page.evaluate(() => {
  let html = ""; const alt = DRUCK.fenster; DRUCK.fenster = (t, h) => { html = h; };
  try { printGesamtakte(DB.students.find((x) => x.id === "s4")); } catch (e) { html = "FEHLER " + e; }
  DRUCK.fenster = alt; return html;
});
pruefe("K7 Akte-Druck offline: geht, ohne Kundennummer/Straße/PLZ-Zeilen", druck.length > 500 && !/FEHLER|Kundennummer|Straße:|PLZ und Ort|undefined/.test(druck), druck.slice(0, 160));
// ---------- D18: Lernstand nach dem Kaltstart ohne Netz ----------
try {
  await page.evaluate(() => routeDetail("s4")); await warte(page, 600); await page.tap("#tfKarte button"); await warte(page, 600); await page.tap("#tfLernstand"); await warte(page, 900);
  const t = await page.evaluate(() => document.querySelector("#view").innerText.replace(/\s+/g, " "));
  pruefe("D18a Lernstand ohne Netz: Seite da, „Stand aus dem Handy“, Vorschläge mit Grund", /Stand aus dem Handy/.test(t) && /Zebrastreifen Eingriff am 20\.12\. Ampel Fehler am 20\.12\. Schulterblick fehlt/.test(t), t.slice(0, 300));
  await page.tap("#tlsNehmen"); await warte(page, 700);
  pruefe("D18b Übernehmen geht ohne Netz und liegt im Gerät", await page.evaluate(() => { const s = JSON.parse(localStorage.getItem(STORE_KEY)).students.find((x) => x.id === "s4"); return s.next === "Zebrastreifen und Ampel" && /Steht in der Akte/.test(document.querySelector("#view").innerText); }));
  await page.tap("#tlsWeg"); await warte(page, 300); pruefe("D18c Entfernen auch", await page.evaluate(() => !DB.students.find((x) => x.id === "s4").next));
} catch (e) { pruefe("D18 Lernstand nach dem Kaltstart", false, String(e).slice(0, 300)); }
// ---------- L1: Prüfungstestfahrt nach dem Kaltstart ohne Netz ----------
const tipp = async (s) => { await warte(page, 600); await page.click(s, { timeout: 6000 }); await warte(page, 100); }; // 600 ms: die Sperre gegen Doppeltipps bleibt an wie in echt
const codes = () => page.evaluate(() => [...document.querySelectorAll("#tfVoll [data-punkt]")].map((b) => b.dataset.code));
try {
  const lage = await page.evaluate(() => ({ katalog: !!(window.TK && TK.punktFeld), an: !!(window.TF && TF.an()), ohneNetz: !!window.__OHNE_NETZ }));
  pruefe("L1a Katalog-Datei kommt aus dem Zwischenspeicher, die App weiß noch, dass der Server es kann", lage.katalog && lage.an && lage.ohneNetz, JSON.stringify(lage));
  await page.evaluate(() => { localStorage.setItem("kompass-testfahrt-tasten-v1", JSON.stringify({ "fl-1": ["umkehren", "stopp", "merken", "autobahn", "ampel", "gefahrbremsung"] })); routeTestfahrt("s4"); });
  pruefe("L1b Eingang zu den Schnelltasten ist da", await page.isVisible("#tfTasten"));
  await tipp("#tfStart");
  const tasten = await page.evaluate(() => [...document.querySelectorAll("#tfVoll [data-o]")].map((b) => b.dataset.o + (b.querySelector("svg") ? "" : " ohne Bild")).join());
  pruefe("L1c Fahrt startet ohne Netz mit den eigenen Tasten", tasten === "umkehren,stopp,merken,autobahn,ampel,gefahrbremsung", tasten);
  const bild = await page.evaluate(async () => { const i = document.querySelector('#tfVoll [data-o="autobahn"] image'); const r = await fetch(i.getAttribute("href")).catch(() => null); return !!r && r.ok; });
  pruefe("L1d Autobahnschild kommt aus dem Zwischenspeicher", bild);
  await tipp('#tfVoll [data-o="stopp"]'); await tipp('#tfVoll [data-o="merken"]'); await tipp("#tfPause"); await tipp("#tfEnde"); await tipp("#tfStellen");
  await tipp('#tfVoll [data-auf="0"]'); const stopp = await codes(), soll = await page.evaluate(() => [TK.PUNKTLISTEN.stopp, TK.PUNKTLISTEN.einparken]);
  pruefe("L1e Fehlerliste zum STOP-Schild ist da", stopp.length > 0 && stopp.join() === soll[0].join(), stopp.join());
  await tipp('#tfVoll [data-punkt="0"][data-code="haltlinie"]');
  const i = await page.evaluate(() => JSON.parse(localStorage.getItem("kompass-testfahrt-v1")).eintraege.findIndex((x) => x.o === "merken"));
  await tipp(`#tfVoll [data-auf="${i}"]`); await page.selectOption(`#tfVoll [data-schild="${i}"]`, "einparken"); await warte(page, 100); const park = await codes(); await tipp(`#tfVoll [data-zug="${i}"][data-schritt="1"]`);
  pruefe("L1f „Hier merken“ wird Einparken: Liste und Zähler", park.join() === soll[1].join() && /1 Korrekturzug/.test(await page.evaluate(() => document.querySelector("#tfVoll .tf-zug").textContent)), park.join());
  await tipp("#tfZu"); await tipp("#tfRunde"); await warte(page, 400);
  const w = await page.evaluate(() => ((JSON.parse(localStorage.getItem("kompass-testfahrt-offen-v1") || "{}").liste || [])[0] || { p: {} }).p.eintraege || []);
  pruefe("L1g entschieden ohne Netz: die Fahrt wartet mit Punkt und Zahl", w.some((x) => x.k === "pos" && (x.f || []).join() === "haltlinie" && x.z === 1) && w.some((x) => x.o === "einparken" && x.kz === 1) && !w.some((x) => "neu" in x || "gemerkt" in x), JSON.stringify(w));
} catch (e) { pruefe("L1 Prüfungstestfahrt nach dem Kaltstart: Ablauf bis zum Ende", false, String(e).slice(0, 300)); }
pruefe("K8 keine JS-Fehler beim Kaltstart ohne Netz", fehler.length === 0, fehler.join(" | ").slice(0, 400));

// ---------- 3. Netz wieder da: Kundennummer kommt zurück ----------
netz = true;
await ctx.setOffline(false);
await page.evaluate(() => sessionStorage.removeItem("__ohneNetz"));
await page.reload({ waitUntil: "load", timeout: 20000 });
await page.waitForFunction(() => typeof _kundenNrInfo === "function" && (_kundenNrInfo("s4") || {}).text === "K-00042", null, { timeout: 15000 }).catch(() => {});
pruefe("K9 wieder online: Kundennummer wieder da", await page.evaluate(() => typeof _kundenNrInfo === "function" && (_kundenNrInfo("s4") || {}).text === "K-00042"));
await page.waitForFunction(() => window.__TF_GESENDET.length > 0, null, { timeout: 10000 }).catch(() => {});
const an = await page.evaluate(() => ({ g: window.__TF_GESENDET.map((p) => p.eintraege), offen: localStorage.getItem("kompass-testfahrt-offen-v1") }));
pruefe("L1h wieder online: die Fahrt geht von selbst raus, mit Punkt und Zahl, genau einmal", an.g.length === 1 && !an.offen && an.g[0].some((x) => (x.f || []).join() === "haltlinie") && an.g[0].some((x) => x.kz === 1), JSON.stringify(an).slice(0, 300));
await ctx.close();

console.log(`\nKaltstart-offline-Test: ${ok} ok, ${schlecht} Fehler`);
await browser.close(); server.close();
process.exit(schlecht ? 1 : 0);
