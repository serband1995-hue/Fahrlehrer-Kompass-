// W36: Kaltstart ohne Netz. Die App war einmal online (Daten im Gerät, Service Worker hat alles zwischengespeichert),
// dann wird sie ohne Internet neu geöffnet. Kundennummer und Anschrift kommen nur vom Server und fehlen dann.
// Erwartet: kein JS-Fehler, kein leerer Bildschirm, Schülerliste und Akte gehen, Akte-Druck ohne Kundennummer/Anschrift-Zeilen.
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
pruefe("K8 keine JS-Fehler beim Kaltstart ohne Netz", fehler.length === 0, fehler.join(" | ").slice(0, 400));

// ---------- 3. Netz wieder da: Kundennummer kommt zurück ----------
netz = true;
await ctx.setOffline(false);
await page.evaluate(() => sessionStorage.removeItem("__ohneNetz"));
await page.reload({ waitUntil: "load", timeout: 20000 });
await page.waitForFunction(() => typeof _kundenNrInfo === "function" && (_kundenNrInfo("s4") || {}).text === "K-00042", null, { timeout: 15000 }).catch(() => {});
pruefe("K9 wieder online: Kundennummer wieder da", await page.evaluate(() => typeof _kundenNrInfo === "function" && (_kundenNrInfo("s4") || {}).text === "K-00042"));
await ctx.close();

console.log(`\nKaltstart-offline-Test: ${ok} ok, ${schlecht} Fehler`);
await browser.close(); server.close();
process.exit(schlecht ? 1 : 0);
