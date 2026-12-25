// Prüfungstestfahrt mit GPS (A2): ganzer Ablauf am Handy. Orte je Stelle, Linie nur im Handy, Löschen, Lücken, ohne Internet, Darstellung.
// G1, G4 und G5 laufen mit dem GPS von Chromium im Sekundentakt, der Rest im Zeitraffer: Uhr und GPS des Handys sind dort nachgestellt, die App ist überall die echte.
// Der Server ist eine Attrappe in Node (die echten Funktionen prüft scripts/testfahrt-orte-sql-test.mjs). Alle Orte erfunden (offener Atlantik), nur Namen „Muster“, kein Netz.
// Aufruf: NODE_PATH=$(npm root -g) node scripts/testfahrt-gps-test.mjs     Nur Teile: TFG_NUR=G3,D     Bilder: TFG_BILDER=/ordner
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url), ROOT = join(fileURLToPath(new URL(".", import.meta.url)), ".."), { chromium } = require("playwright");
let gut = 0, bad = 0;
const ok = (n, w, info) => { if (w === true) { gut++; console.log("ok   " + n); } else { bad++; console.log("FEHLER " + n + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 700) : "")); } };
const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const schlaf = (ms) => new Promise((r) => setTimeout(r, ms));

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const web = createServer(async (q, a) => { try { const p = normalize(decodeURIComponent(q.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""), d = await readFile(join(ROOT, p === "/" ? "index.html" : p)); a.writeHead(200, { "Content-Type": TYPES[extname(p)] || "application/octet-stream" }); a.end(d); } catch { a.writeHead(404); a.end(); } });
await new Promise((r) => web.listen(0, "127.0.0.1", r)); const BASIS = `http://127.0.0.1:${web.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

/* ===== Strecke: Punkt k liegt 14 m nördlich von k-1 ===== */
const LON = -30, lat = (k) => Math.round((10 + k * 0.000126) * 1e5) / 1e5, ort = (k) => [lat(k), LON];
const kVon = (p) => (p ? Math.round((p[0] - 10) / 0.000126) : null);
const breiten = (t) => [...new Set(String(t).match(/\b10\.0\d{2,}/g) || [])].map(Number); // jede erfundene Breite in einem Text
const linkZu = (p) => `https://www.google.com/maps/search/?api=1&query=${p[0]}%2C${p[1]}`;
const FAHRT = "kompass-testfahrt-v1", OFFEN = "kompass-testfahrt-offen-v1", ORTE = "kompass-testfahrt-orte-v1";

/* ===== Server-Attrappe in Node: merkt sich jeden Ruf der Reihe nach, überlebt Neuladen und zweites Fenster ===== */
function neuerServer(x) {
  const S = Object.assign({ ortTage: 30, netz: true, zeilen: [], orte: {}, rufe: [], verloren: 0, kaputt: false }, x), kein = { data: null, error: { message: "Failed to fetch", code: "" } }, fehler = (code, message) => ({ data: null, error: { code, message } });
  S.ruf = async (art, name, a, uid) => {
    S.rufe.push({ art, name, a, uid }); if (!S.netz) return kein;
    if (art === "from") return { data: name === "pruefungs_testfahrten" ? S.zeilen.filter((z) => a.filter.every(([k, v]) => z[k] === v)) : [], error: null };
    if (name === "pruefungs_testfahrt_stand") return { data: Object.assign({ an: true, jahre: 5, regeln: { B: { gesamt: 50, fahrzeit: 25 }, BE: { gesamt: 50, fahrzeit: 25 } } }, S.ortTage === null ? {} : { ort_tage: S.ortTage }), error: null };
    if (name === "pruefungs_testfahrt_speichern") {
      if (S.warte) await S.warte; const p = a.p, neu = !S.zeilen.some((z) => z.id === p.id); if (neu) S.zeilen.push(Object.assign({}, p, { schueler_name: "Mia Muster", fahrlehrer_id: uid, fahrlehrer_name: "Max Muster", soll_min: 50, fahrzeit_min: 25 }));
      return S.verloren-- > 0 ? kein : { data: { ok: true, neu }, error: null };
    }
    if (name === "pruefungs_testfahrt_orte_speichern") { // Regeln wie t5_01
      if (S.kaputt) throw new Error("kaputt"); const z = S.zeilen.find((y) => y.id === a.p_id); if (!z) return fehler("P0002", "Die Testfahrt ist noch nicht gespeichert.");
      const nr = z.eintraege.filter((y) => y.k === "ort").map((y) => y.n), l = a.p_orte;
      if (!Array.isArray(l) || !l.length || l.length > 300 || new Set(l.map((y) => y.n)).size !== l.length || l.some((y) => Object.keys(y).sort().join() !== "lat,lon,n" || !Object.values(y).every(Number.isFinite) || !nr.includes(y.n))) return fehler("22023", "Die Orte der Fahrt sind ungültig.");
      const neu = !(a.p_id in S.orte); if (neu) S.orte[a.p_id] = l; return S.verloren-- > 0 ? kein : { data: { ok: true, neu }, error: null };
    }
    if (name === "pruefungs_testfahrt_orte_lesen") { const l = S.orte[a.p_id] || []; return { data: { stand: l.length ? "da" : "leer", tage: 30, bis: "2027-01-24T10:00:00Z", orte: l }, error: null }; }
    if (name === "pruefungs_testfahrt_orte_loeschen") { S.orte[a.p_id] = []; return { data: true, error: null }; }
    return { data: [], error: null };
  };
  S.namen = () => S.rufe.map((r) => r.name).filter((n) => /speichern$/.test(n)).map((n) => (/orte/.test(n) ? "orte" : "nachweis"));
  S.args = (n) => S.rufe.filter((r) => r.name === "pruefungs_testfahrt_" + n).map((r) => r.a);
  return S;
}

/* ===== Läuft vor der App: nachgestellte Uhr, nachgestelltes GPS, auf Wunsch ohne IndexedDB ===== */
function vorher(x) {
  const G = (window.__gps = { an: 0, aus: 0, offen: new Map(), hoechstens: 0, id: 0 });
  if (x.echt) { // GPS von Chromium, nur mitgezählt
    const g = navigator.geolocation, w = g.watchPosition.bind(g), c = g.clearWatch.bind(g);
    g.watchPosition = (...a) => { G.an++; const id = w(...a); G.offen.set(id, a); G.hoechstens = Math.max(G.hoechstens, G.offen.size); return id; }; g.clearWatch = (id) => { G.aus++; G.offen.delete(id); return c(id); };
  } else {
    let mehr = 0, tage = Number(sessionStorage.getItem("test-uhr")) || 0; const D = Date, p = performance.now.bind(performance);
    window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + tage); } static now() { return D.now() + tage; } };
    performance.now = () => p() + mehr;
    window.__zeit = (ms) => { mehr += ms; tage += ms; sessionStorage.setItem("test-uhr", String(tage)); }; window.__tage = () => tage;
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: { watchPosition: (gut, nicht, o) => { G.an++; G.offen.set(++G.id, [gut, nicht, o]); G.hoechstens = Math.max(G.hoechstens, G.offen.size); return G.id; }, clearWatch: (id) => { G.aus++; G.offen.delete(id); } } });
    G.fix = (latitude, longitude, accuracy) => [...G.offen.values()].forEach(([f]) => f({ coords: { latitude, longitude, accuracy }, timestamp: Date.now() }));
    G.fehler = (code) => [...G.offen.values()].forEach(([, f]) => f && f({ code }));
  }
  if (x.idb === "fehlt") Object.defineProperty(window, "indexedDB", { configurable: true, value: undefined });
  if (x.idb === "fehler") IDBFactory.prototype.open = () => { const r = {}; setTimeout(() => { r.error = new DOMException("zu", "UnknownError"); if (r.onerror) r.onerror({ target: r }); }, 5); return r; };
  if (x.idb === "haengt") IDBFactory.prototype.open = () => ({});
}

const jsFehler = [], anfragen = []; // über alle Teile
/* ===== Ein Handy ===== */
async function handy(name, x = {}) {
  const S = neuerServer(x.server), ctx = await browser.newContext({ viewport: { width: x.b || 360, height: x.h || 640 }, isMobile: true, hasTouch: true, locale: "de-DE", timezoneId: "Europe/Berlin", serviceWorkers: "block", ...(x.echt && !x.verboten ? { permissions: ["geolocation"] } : {}) });
  const h = { S, ctx, dialoge: [], netz: [] }; let konto = "u1";
  await ctx.exposeFunction("__server", (art, n, a, uid) => S.ruf(art, n, JSON.parse(a), uid).then((r) => JSON.stringify(r)));
  await ctx.addInitScript(vorher, { echt: !!x.echt, idb: x.idb });
  await ctx.route("**/*", (r) => { const q = r.request(), z = { teil: name, url: q.url(), daten: q.postData() || "", ref: q.headers().referer || "" }; h.netz.push(z); anfragen.push(z); return z.url.startsWith(BASIS) ? r.continue() : r.abort(); });
  const seite = async () => { const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => jsFehler.push(name + ": " + e.message)); p.on("dialog", (d) => { h.dialoge.push(d.message()); d.accept().catch(() => {}); }); await p.goto(BASIS + "index.html", { waitUntil: "load" }); await p.waitForTimeout(350); return p; };
  h.einrichten = (p = h.page, uid = konto) => { konto = uid; return p.evaluate(({ uid, hell, gross }) => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    TF.sperreMs = 0; document.body.classList.toggle("light", hell); // die Sperre gegen Doppeltipps prüft pruefungstestfahrt-test
    if (gross) document.head.insertAdjacentHTML("beforeend", "<style>html{-webkit-text-size-adjust:130%!important;text-size-adjust:130%!important}</style>");
    _authUser = { id: uid, email: "muster@example.org" }; _authProfile = { id: uid, name: "Max Muster", rolle: "super_admin", fahrschule_id: "fs", aktiv: true };
    const ruf = (art, n, a) => __server(art, n, JSON.stringify(a === undefined ? null : a), uid).then(JSON.parse, () => { throw new TypeError("Failed to fetch"); });
    const abfrage = (t) => { const a = { filter: [], schreibt: [] }; let eins = false; const q = new Proxy({}, { get: (_, k) => k === "then" ? (j, n) => ruf("from", t, a).then((r) => (eins && r.data ? { data: r.data[0] || null, error: null } : r)).then(j, n) : (...w) => { if (k === "eq") a.filter.push(w); else if (["insert", "update", "upsert"].includes(k)) a.schreibt.push(w); else if (/ingle$/.test(k)) eins = true; return q; } }); return q; };
    getSupa = () => ({ from: abfrage, rpc: (n, a) => ruf("rpc", n, a), auth: { signOut: async () => ({}), getSession: async () => ({ data: { session: null } }) } });
    for (const [id, name, form] of [["s1", "Mia Muster", "B"], ["s2", "Alexandra-Katharina von Musterhausen-Musterstein", "BE"]]) if (!DB.students.some((s) => s.id === id)) { const s = { id, name, form, hist: [], angelegt: "2026-01-01" }; DB.students.push(s); ensure(s); }
  }, { uid, hell: x.hell !== false, gross: !!x.gross }); };
  h.fenster = async () => { const p = await seite(); await h.einrichten(p); return p; };
  h.page = await seite(); const P = h.page; await h.einrichten();
  h.ev = (f, a) => P.evaluate(f, a); h.bis = (f, a, ms = 4000) => P.waitForFunction(f, a, { timeout: ms, polling: 60 }).then(() => true, () => false);
  h.neuladen = async (uid = konto, ohne) => { await P.reload({ waitUntil: "load" }); await P.waitForTimeout(350); if (!ohne) await h.einrichten(P, uid); };
  h.tipp = async (s) => { await P.click(s); await P.waitForTimeout(30); }; h.stelle = (o) => h.tipp(`#tfVoll [data-o="${o}"]`); h.zeichen = (k) => h.tipp(`#tfVoll [data-k="${k}"]`);
  h.da = (s) => P.locator(s).count(); h.text = (s) => P.evaluate((s) => { const e = document.querySelector(s); return e && e.getClientRects().length ? e.innerText : ""; }, s);
  h.lies = (k, p = P) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), k); h.fahrt = () => h.lies(FAHRT);
  h.orte = async () => (await h.fahrt()).eintraege.filter((y) => y.k === "ort");
  // Zeitraffer: je Schritt eine Sekunde und ein GPS-Punkt
  h.fahre = (von, bis, acc = 8) => h.ev(({ l, acc }) => l.forEach(([a, b]) => { __zeit(1000); __gps.fix(a, b, acc); }), { l: Array.from({ length: bis - von + 1 }, (_, i) => [10 + (von + i) * 0.000126, LON]), acc });
  h.zeit = (ms) => h.ev((ms) => __zeit(ms), ms); h.watches = (p = P) => p.evaluate(() => __gps.offen.size);
  h.sicht = (weg) => h.ev((weg) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => weg }); Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (weg ? "hidden" : "visible") }); document.dispatchEvent(new Event("visibilitychange")); }, weg);
  // Alle Punkte der Linie, ohne die Datenbank dabei anzulegen
  h.linie = (db = "kompass-testfahrt-gps") => h.ev(async (db) => { if (!(await indexedDB.databases()).some((d) => d.name === db)) return []; return new Promise((ja, nein) => { const r = indexedDB.open(db); r.onerror = () => nein(r.error); r.onsuccess = () => { const d = r.result, s = [...d.objectStoreNames]; if (!s.length) { d.close(); ja([]); return; } const t = d.transaction(s), aus = []; s.forEach((n) => { t.objectStore(n).getAll().onsuccess = (e) => aus.push(...e.target.result); }); t.oncomplete = () => { d.close(); ja(aus); }; }; }); }, db);
  h.leer = async () => { for (let i = 0; i < 25; i++) { if (!(await h.linie()).length) return true; await schlaf(60); } return false; };
  h.start = async (sid = "s1", merken = true) => { await h.ev((s) => { routeHome(); routeDetail(s); }, sid); await h.bis(() => { const k = document.getElementById("tfKarte"); return k && !k.hidden && k.querySelector("button"); }); await h.tipp("#tfKarte button"); await P.waitForSelector("#tfStart"); if (merken) await h.tipp("#tfOrtAn"); await h.tipp("#tfStart"); };
  h.beenden = async () => { await h.tipp("#tfPause"); await h.tipp("#tfEnde"); await P.waitForSelector("#tfRunde"); };
  h.zurLinie = async () => { await h.tipp("#tfLinie"); await h.bis(() => { const b = document.getElementById("tfLinieBild"); return b && !/geladen/.test(b.textContent); }, null, 6000); };
  h.sperren = () => h.ev(() => [...document.querySelectorAll("[data-versatz]")].map((b) => (b.disabled ? "-" : b.getAttribute("aria-pressed") === "true" ? "X" : "o")).join("")); // z. B. „Xoo-“: gewählt nein, 10 s gesperrt
  h.stuecke = () => h.ev(() => document.querySelectorAll("#tfLinieBild .tf-zug").length / 2); // weißer Rand und Asphalt
  h.zu = () => ctx.close(); h.fremd = (ab = 0) => h.netz.slice(ab).filter((z) => !z.url.startsWith(BASIS)).map((z) => z.url);
  h.bild = async (n) => { if (process.env.TFG_BILDER) { await P.waitForTimeout(300); await P.screenshot({ path: join(process.env.TFG_BILDER, n + ".png") }); } };
  return h;
}
// Eigene Rechnung, unabhängig von der App: Ort „v Sekunden vor dem Tipp“, nächster Punkt desselben Abschnitts, höchstens 3 s entfernt
const vorTipp = (linie, g, v) => { const l = linie.filter((p) => p.a === g.a).map((p) => [Math.abs(p.m - (g.m - v * 1000)), p.m, p]).filter((y) => y[0] <= 3000).sort((a, b) => a[0] - b[0] || a[1] - b[1]); return l.length ? [l[0][2].lat, l[0][2].lon] : null; };
const ohneG = (l) => l.map((x) => { const y = { ...x }; delete y.g; return y; });
const TEILE = {};

/* ===== G1: ganze Fahrt mit dem GPS von Chromium, 25 Punkte im Sekundentakt ===== */
TEILE.G1 = async () => {
  const h = await handy("G1", { echt: true }), { page, S } = h; let naechste = 0, k = 0;
  const punkte = async (n) => { for (let i = 0; i < n; i++) { const jetzt = Date.now(); if (naechste > jetzt) await schlaf(naechste - jetzt); naechste = Math.max(naechste, Date.now() - 200) + 1000; await h.ctx.setGeolocation({ latitude: 10 + k * 0.000126, longitude: LON, accuracy: 6 }); k++; } await page.waitForTimeout(180); };
  await h.start(); const ab = h.netz.length; ok("G1a vor dem ersten Punkt steht „kein GPS“", (await h.text("#tfGps")).trim() === "kein GPS");
  await punkte(7); ok("G1b mit Punkten steht „GPS“", (await h.bis(() => document.getElementById("tfGps").dataset.stufe === "gut")) && (await h.text("#tfGps")).trim() === "GPS"); await h.stelle("rechts_vor_links"); const k1 = k - 1; await h.zeichen("beo");
  await punkte(7); await h.stelle("stopp"); const k2 = k - 1, waehrend = await h.ev(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  await h.tipp("#tfPause"); ok("G1c in der Pause läuft kein GPS", (await h.watches()) === 0); k += 20; await h.ctx.setGeolocation({ latitude: 10 + k * 0.000126, longitude: LON, accuracy: 6 }); await page.waitForTimeout(400); await h.tipp("#tfWeiter");
  await punkte(11); await h.stelle("vorfahrt_achten"); const k3 = k - 1; await h.beenden(); const linie = await h.linie(), l = await h.orte();
  ok("G1d jede Stelle hat sofort den Ort, an dem getippt wurde", l.length === 3 && [k1, k2, k3].every((w, i) => l[i].g.p && Math.abs(kVon(l[i].g.p) - w) <= 1), [l, k1, k2, k3]);
  ok("G1e Linie im Handy: etwa 25 Punkte in zwei Abschnitten, ohne Uhrzeit und Namen", linie.length >= 23 && linie.length <= 28 && new Set(linie.map((p) => p.a)).size === 2 && linie.every((p) => Object.keys(p).sort().join() === "a,f,lat,lon,m"), [linie.length, new Set(linie.map((p) => p.a)).size, linie[0]]);
  { const da = breiten(waehrend), stellen = [k1, k2].map((x) => l.find((y) => Math.abs(kVon(y.g.p) - x) <= 1).g.p[0]); ok("G1f die Linie steht nie im anderen Speicher der App, nur die Orte der Stellen", da.length === 2 && da.every((x) => stellen.includes(x)), [da, stellen]); }
  await h.zurLinie(); ok("G1g Bild: zwei Stücke, keine Verbindung über die Pause, drei Stellen, erste gewählt", (await h.stuecke()) === 2 && (await h.da("#tfLinieBild [data-stelle]")) === 3 && /Rechts vor links/.test(await h.text("#tfOrtFeld")) && /Lücken: Dort gab es kein GPS/.test(await h.text("#tfLinieSatz")) && /nach deiner Entscheidung gelöscht/.test(await h.text("#tfLinieSatz")), await h.text("#tfVoll")); await h.bild("g1-linie");
  { const m = await page.locator('#tfLinieBild [data-stelle="2"]').boundingBox(); await page.mouse.click(m.x + m.width / 2, m.y + m.height / 2); await page.waitForTimeout(60); } ok("G1h Tipp auf eine Stelle im Bild wählt sie", /STOP/.test(await h.text("#tfOrtFeld")) && /Minute 1/.test(await h.text("#tfOrtFeld")));
  await h.tipp("#tfNach"); ok("G1i Pfeile blättern durch die Stellen", /Vorfahrt/.test(await h.text("#tfOrtFeld")) && (await page.isDisabled("#tfNach"))); await h.tipp("#tfVor");
  const lage = () => h.ev(() => document.querySelector("#tfLinieBild .tf-gewaehlt > circle").getAttribute("cy")), vorher2 = await h.fahrt(), y0 = await lage(), g2 = (await h.orte())[1].g;
  await h.tipp('[data-versatz="5"]'); const g5 = (await h.orte())[1].g, y5 = await lage();
  ok("G1j „5 s“: Ort liegt fünf Sekunden vorher auf der Linie, die Marke rückt mit", gleich(g5.p, vorTipp(linie, g2, 5)) && g5.v === 5 && [4, 5, 6].includes(kVon(g2.p) - kVon(g5.p)) && y5 !== y0 && (await h.sperren())[2] === "X", [g2, g5, y0, y5]);
  await h.tipp('[data-versatz="2"]'); const g22 = (await h.orte())[1].g; ok("G1k danach „2 s“ zählt vom Tipp aus, nicht sieben", gleich(g22.p, vorTipp(linie, g2, 2)) && g22.m === g2.m);
  await h.tipp('[data-versatz="0"]'); ok("G1l zurück auf „nein“ ist wieder der erste Ort", gleich((await h.orte())[1].g.p, vorTipp(linie, g2, 0))); await h.tipp('[data-versatz="5"]');
  await h.tipp("#tfZu"); await page.waitForTimeout(200); await h.zurLinie(); await h.tipp("#tfNach"); ok("G1m erneutes Öffnen nimmt die Korrektur nicht zurück", (await h.sperren())[2] === "X" && gleich((await h.orte())[1].g, g5)); ok("G1n die Korrektur ändert nur den Ort", gleich(ohneG((await h.fahrt()).eintraege), ohneG(vorher2.eintraege)));
  await h.tipp("#tfZu"); const am = await h.orte(); await h.tipp("#tfRunde"); await h.bis(() => !localStorage.getItem("kompass-testfahrt-orte-v1")); for (let i = 0; i < 40 && !S.args("orte_speichern").length; i++) await schlaf(50);
  const p = S.args("speichern"), o = S.args("orte_speichern"); ok("G1o Nachweis zuerst und ohne jeden Ort", gleich(S.namen(), ["nachweis", "orte"]) && p.length === 1 && !breiten(JSON.stringify(p)).length && !/"(g|lat|lon|gps)"/.test(JSON.stringify(p)) && p[0].p.eintraege.length === 4, p);
  ok("G1p Orte: genau p_id und p_orte, je Stelle genau n, lat, lon", o.length === 1 && gleich(Object.keys(o[0]), ["p_id", "p_orte"]) && o[0].p_id === p[0].p.id && gleich(o[0].p_orte, am.map((x) => ({ n: x.n, lat: x.g.p[0], lon: x.g.p[1] }))), o);
  { const alles = breiten(JSON.stringify(S.rufe) + JSON.stringify(h.netz)), erlaubt = am.map((x) => x.g.p[0]); ok("G1q alle Anfragen zusammen: nur die drei Orte, kein Punkt der Linie", alles.length === 3 && alles.every((x) => erlaubt.includes(x)), [alles, erlaubt]); }
  ok("G1r danach ist die Linie weg, GPS aus, nichts wartet", (await h.leer()) && (await h.watches()) === 0 && !(await h.fahrt()) && !(await h.lies(OFFEN)) && !(await h.lies(ORTE)) && !breiten(await h.ev(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).length);
  await h.tipp("[data-tf]"); await h.bis(() => document.querySelectorAll("[data-karte]").length === 3); ok("G1s gespeicherte Fahrt: drei Karten-Links und die Frist", (await h.da("[data-karte]")) === 3 && /Orte sichtbar bis 24\.01\.2027/.test(await h.text("#tfOrte")) && !breiten(await h.ev(() => JSON.stringify({ ...localStorage }))).length);
  // G14 mit dem echten Tipp: erst jetzt geht etwas nach draußen
  ok("G14a während Fahrt, Auswertung und Speichern: keine Anfrage an fremde Adressen", !h.fremd(ab).length, h.fremd(ab)); const vorKarte = h.netz.length, [neu] = await Promise.all([h.ctx.waitForEvent("page"), page.click('[data-karte="2"]')]); for (let i = 0; i < 40 && !h.fremd(vorKarte).length; i++) await schlaf(50);
  const zu = h.netz.slice(vorKarte).filter((z) => !z.url.startsWith(BASIS)); ok("G14b Tipp auf „Karte“: genau die Google-Adresse mit den zwei Zahlen, ohne Herkunft", zu.length === 1 && zu[0].url === linkZu(am[1].g.p) && !zu[0].ref && !zu[0].daten, zu); await neu.close(); await h.zu();
};

/* ===== G2: dasselbe mit „Prüfungsreif“ ===== */
TEILE.G2 = async () => {
  const h = await handy("G2"), { page, S } = h; await h.start(); await h.fahre(0, 8); await h.stelle("stopp"); await h.fahre(9, 16); await h.stelle("anlieger_frei"); await h.tipp("#tfPause"); await h.tipp("#tfWeiter"); await h.fahre(17, 25); await h.stelle("merken"); await h.fahre(26, 27);
  await h.ev((k) => { const o = JSON.parse(localStorage.getItem(k)); o.seit -= 52 * 60000; o.beginn = new Date(new Date(o.beginn).getTime() - 52 * 60000).toISOString(); localStorage.setItem(k, JSON.stringify(o)); }, FAHRT); await h.beenden();
  await h.zurLinie(); await h.tipp('[data-versatz="2"]'); await h.tipp("#tfZu"); const am = await h.orte(); await h.tipp("#tfReif"); ok("G2a der Nachweis zeigt keinen Ort", !/Karte|Google|10\.00/.test(await h.text("#tfVoll")) && !(await h.da("#tfVoll a"))); ok("G2b bis zur Entscheidung bleibt die Linie", (await h.linie()).length === 28);
  await h.tipp("#tfFz"); await h.tipp("#tfPf"); for (const k of ["L", "S"]) { await page.locator("#tfSig" + k).scrollIntoViewIfNeeded(); const b = await page.locator("#tfSig" + k).boundingBox(); await page.mouse.move(b.x + 30, b.y + 70); await page.mouse.down(); for (const [x, y] of [[60, 30], [90, 95], [130, 40], [180, 80], [230, 50]]) await page.mouse.move(b.x + x, b.y + y, { steps: 3 }); await page.mouse.up(); }
  await h.tipp("#tfSpeichern"); for (let i = 0; i < 60 && !S.args("orte_speichern").length; i++) await schlaf(50); const p = S.args("speichern"), o = S.args("orte_speichern");
  ok("G2c „Prüfungsreif“: Nachweis ohne Ort, danach genau die drei Orte", gleich(S.namen(), ["nachweis", "orte"]) && p[0].p.ergebnis === "reif" && !breiten(JSON.stringify(p)).length && !/"(g|lat|lon|gps)"/.test(JSON.stringify(p)) && gleich(o[0], { p_id: p[0].p.id, p_orte: am.map((x) => ({ n: x.n, lat: x.g.p[0], lon: x.g.p[1] })) }) && kVon(am[0].g.p) === 6, [S.namen(), o, am]);
  { const alles = breiten(JSON.stringify(S.rufe) + JSON.stringify(h.netz)); ok("G2d kein Punkt der Linie im Netz", alles.length === 3 && alles.every((x) => am.some((y) => y.g.p[0] === x)), alles); } ok("G2e Linie weg, Handy leer", (await h.leer()) && !(await h.fahrt()) && !(await h.lies(ORTE))); await h.zu();
};

/* ===== G3: Wann die Linie weg ist und wann nicht ===== */
TEILE.G3 = async () => {
  const h = await handy("G3"), { S } = h; await h.start(); await h.fahre(0, 6); await h.stelle("stopp"); await h.beenden(); ok("G3a in der Auswertung ist die Linie da", (await h.linie()).length === 7);
  await h.tipp("#tfWeiter"); ok("G3b „Doch noch weiterfahren“: Linie bleibt, GPS läuft wieder", (await h.linie()).length === 7 && (await h.watches()) === 1); await h.fahre(20, 23); await h.beenden(); { const l = await h.linie(); ok("G3c … und wächst in einem neuen Abschnitt weiter", l.length === 11 && new Set(l.map((p) => p.a)).size === 2, l.length); }
  await h.tipp("#tfStellen"); await h.tipp("#tfVerwerfen"); ok("G3d Verwerfen: Linie weg, nichts gesendet", (await h.leer()) && !(await h.fahrt()) && !S.namen().length);
  const rest = (f) => h.ev((f) => new Promise((ja, nein) => { const r = indexedDB.open("kompass-testfahrt-gps", 1); r.onupgradeneeded = () => r.result.createObjectStore("punkte", { keyPath: ["f", "a", "m"] }); r.onerror = nein; r.onsuccess = () => { const d = r.result, t = d.transaction("punkte", "readwrite"); for (let i = 0; i < 5; i++) t.objectStore("punkte").put({ f, a: 1, m: i * 1000, lat: 10 + i / 1e4, lon: -30 }); t.oncomplete = () => { d.close(); ja(); }; }; }), f);
  await rest("aaaa"); await rest("zzzz"); ok("G3e (künstlicher Rest liegt da)", (await h.linie()).length === 10); await h.neuladen("u1", true); ok("G3f Neuladen räumt den Rest weg, noch vor der Anmeldung", await h.leer()); await h.einrichten();
  await rest("0000"); await rest("zzzz"); await h.start(); await h.fahre(0, 4); const id = (await h.fahrt()).id, l = await h.linie(); ok("G3g neue Fahrt: nur ihre eigene Linie bleibt", l.length === 5 && l.every((p) => p.f === id), l.map((p) => p.f)); await h.stelle("stopp"); await h.beenden();
  await h.zeit(6.9 * 864e5); await h.neuladen(); ok("G3h knapp 7 Tage nicht entschieden: Linie noch da", (await h.linie()).length === 5); await h.zeit(0.2 * 864e5); await h.neuladen(); ok("G3i nach 7 Tagen weg, Fahrt und Ort bleiben", (await h.leer()) && kVon((await h.orte())[0].g.p) === 4);
  await h.ev(() => TF.weiter()); await h.tipp("#tfLinie"); await h.bis(() => !/geladen/.test(document.getElementById("tfVoll").innerText)); ok("G3j … und das steht da, Korrektur gesperrt", /Die Linie ist nach 7 Tagen gelöscht/.test(await h.text("#tfVoll")) && (await h.sperren()) === "----", await h.text("#tfVoll")); await h.tipp("#tfZu"); await h.tipp("#tfStellen"); await h.tipp("#tfVerwerfen");
  // Abmelden mitten in der Fahrt über den echten Weg der App
  await h.start(); await h.fahre(0, 5); await h.stelle("stopp"); ok("G3k (Fahrt läuft)", (await h.linie()).length === 6); h.dialoge.length = 0; await Promise.all([h.page.waitForEvent("load", { timeout: 20000 }), h.ev(() => { doLogout(); })]); await schlaf(350);
  ok("G3l Abmelden: gefragt, danach Fahrt, Orte und Linie weg", h.dialoge.some((d) => /testfahrt ist noch nicht gespeichert/.test(d)) && (await h.leer()) && !(await h.fahrt()) && !(await h.lies(ORTE)) && !S.namen().length, [h.dialoge, await h.linie(), await h.fahrt(), await h.lies(ORTE), S.namen()]); await h.zu();
};

/* ===== G4 bis G7: schlechtes oder kein GPS ===== */
TEILE.G4 = async () => {
  const h = await handy("G4", { echt: true, verboten: true }), { S } = h; await h.start(); ok("G4a Ort abgelehnt: Ampel „GPS gesperrt“, Fahrt läuft", (await h.bis(() => document.getElementById("tfGps").dataset.stufe === "gesperrt")) && (await h.text("#tfGps")).trim() === "GPS gesperrt");
  await h.stelle("stopp"); await h.zeichen("beo"); await h.beenden(); await h.tipp("#tfLinie"); await h.bis(() => !/geladen/.test(document.getElementById("tfLinieBild").textContent)); ok("G4b Linie sagt ehrlich, dass es kein GPS gab, und was zu tun ist", (await h.text("#tfLinieBild")).trim() === "Auf dieser Fahrt gab es kein GPS. Erlaube der App den Standort, dann klappt es beim nächsten Mal." && !(await h.da("#tfMaps")) && !(await h.text("#tfOrtFeld")), await h.text("#tfVoll"));
  await h.tipp("#tfZu"); await h.tipp("#tfRunde"); await schlaf(400); ok("G4c Nachweis kommt an, Orte werden keine gesendet", gleich(S.namen(), ["nachweis"]) && S.zeilen[0].eintraege.length === 2 && !(await h.lies(ORTE)), S.namen()); await h.zu();
};
TEILE.G5 = async () => {
  const h = await handy("G5", { echt: true }), { S } = h; await h.start(); await h.ev(() => { window.__stufen = [document.getElementById("tfGps").dataset.stufe]; new MutationObserver(() => __stufen.push(document.getElementById("tfGps").dataset.stufe)).observe(document.getElementById("tfGps"), { attributes: true, childList: true }); });
  for (let k = 0; k < 17; k++) { await h.ctx.setGeolocation({ latitude: 10 + k * 0.000126, longitude: LON, accuracy: 80 }); if (k === 8) await h.stelle("stopp"); await schlaf(1000); }
  const s = await h.ev(() => [...new Set(__stufen)]); ok("G5a 80 m genau: Ampel zeigt die ganze Zeit „kein GPS“, nie „GPS schwach“", gleich(s, ["kein"]) && (await h.text("#tfGps")).trim() === "kein GPS", s); ok("G5b kein Punkt, kein Ort", !(await h.linie()).length && (await h.orte())[0].g.p === null); await h.beenden(); await h.tipp("#tfRunde"); await schlaf(400); ok("G5c nichts gesendet außer dem Nachweis", gleich(S.namen(), ["nachweis"])); await h.zu();
  const z = await handy("G5"); await z.start(); await z.fahre(0, 5); await z.bis(() => document.getElementById("tfGps").dataset.stufe === "gut"); await z.fahre(6, 22, 80); await z.bis(() => document.getElementById("tfGps").dataset.stufe !== "gut"); ok("G5d erst gut, dann 17 s ungenau: „kein GPS“", (await z.ev(() => document.getElementById("tfGps").dataset.stufe)) === "kein" && (await z.linie()).length === 6); await z.fahre(23, 24); ok("G5e wieder genau: „GPS“ kommt zurück", await z.bis(() => document.getElementById("tfGps").dataset.stufe === "gut")); await z.zu();
};
TEILE.G6 = async () => {
  const h = await handy("G6"), { S } = h; await h.start(); await h.fahre(0, 6); await h.zeit(4000); await h.stelle("merken"); await h.zeit(4000); await h.fahre(15, 16); await h.stelle("stopp"); await h.fahre(17, 20); await h.beenden(); await schlaf(150);
  const l = await h.orte(), linie = await h.linie(); ok("G6a im Tunnel getippt: kein Ort, auch später nicht erfunden", l[0].g.p === null && kVon(l[1].g.p) === 16, l); await h.zurLinie(); ok("G6b Linie hat dort eine Lücke, vorgewählt ist die erste Stelle mit Ort", (await h.stuecke()) === 2 && /STOP/.test(await h.text("#tfOrtFeld")) && (await h.da("[data-stelle]")) === 1);
  ok("G6c Korrektur in den Tunnel gesperrt, davor und danach erlaubt", (await h.sperren()) === "Xo-o", await h.sperren()); await h.tipp('[data-versatz="10"]'); ok("G6d 10 s vorher liegt vor dem Tunnel auf einem echten Punkt", gleich((await h.orte())[1].g.p, vorTipp(linie, l[1].g, 10)) && kVon((await h.orte())[1].g.p) <= 6, (await h.orte())[1]);
  await h.tipp("#tfVor"); ok("G6e Stelle ohne Ort: „Hier gab es kein GPS.“, ohne Link und Wahl", /Hier gab es kein GPS\./.test(await h.text("#tfOrtFeld")) && !(await h.da("#tfMaps")) && !(await h.da("[data-versatz]"))); await h.tipp("#tfZu"); await h.tipp("#tfRunde"); await schlaf(400); ok("G6f gesendet wird nur die Stelle mit Ort", S.args("orte_speichern").length === 1 && gleich(S.args("orte_speichern")[0].p_orte.map((x) => x.n), [2]), S.args("orte_speichern")); await h.zu();
};
TEILE.G7 = async () => {
  for (const [idb, was] of [["fehlt", "kein IndexedDB"], ["fehler", "IndexedDB geht nicht auf"], ["haengt", "IndexedDB hängt"]]) {
    const h = await handy("G7", { idb }), { S } = h; await h.start(); await h.fahre(0, 6); await h.stelle("stopp"); await h.fahre(7, 9); await h.beenden(); await h.zurLinie(); const da = (await h.stuecke()) === 1 && (await h.sperren()) === "Xoo-"; await h.tipp('[data-versatz="5"]'); await h.tipp("#tfZu"); const g = (await h.orte())[0].g; await h.tipp("#tfRunde"); for (let i = 0; i < 100 && !S.args("orte_speichern").length; i++) await schlaf(50);
    ok(`G7 ${was}: Fahrt, Linie und Korrektur gehen aus dem Arbeitsspeicher, Orte kommen an`, da && [1, 2].includes(kVon(g.p)) && gleich(S.namen(), ["nachweis", "orte"]) && gleich(S.args("orte_speichern")[0].p_orte, [{ n: 1, lat: g.p[0], lon: LON }]), [da, g, S.namen()]);
    if (idb === "fehlt") { await h.start(); await h.fahre(0, 4); await h.stelle("stopp"); await h.neuladen(); await h.ev(() => TF.weiter()); await h.stelle("merken"); await h.beenden(); await schlaf(100); const l = await h.orte(); ok("G7b nach Neuladen: alter Ort bleibt, ohne Punkt kein erfundener", kVon(l[0].g.p) === 4 && l[1].g.p === null, l); await h.zurLinie(); ok("G7c … Linie fehlt, Korrektur gesperrt", (await h.stuecke()) === 0 && (await h.sperren()) === "----", await h.sperren()); }
    await h.zu();
  }
};

/* ===== G8, G9: Lücken durch Hintergrund und Neuladen ===== */
TEILE.G8 = async () => {
  const h = await handy("G8"); await h.start(); await h.fahre(0, 8); await h.stelle("stopp"); await h.sicht(true); ok("G8a im Hintergrund läuft kein GPS", (await h.watches()) === 0); await h.fahre(9, 28); await h.sicht(false); ok("G8b zurück: genau ein neuer Watch", (await h.watches()) === 1); await h.fahre(29, 30); await h.stelle("vorfahrt_achten"); await h.fahre(31, 34); await h.beenden(); const linie = await h.linie();
  ok("G8c neuer Abschnitt, dazwischen kein Punkt", new Set(linie.map((p) => p.a)).size === 2 && linie.length === 15 && !linie.some((p) => kVon([p.lat]) > 8 && kVon([p.lat]) < 29), linie.length); await h.zurLinie(); await h.tipp("#tfNach"); ok("G8d Lücke im Bild, Korrektur über die Lücke gesperrt", (await h.stuecke()) === 2 && (await h.sperren()) === "Xo--", await h.sperren());
  await h.tipp("#tfZu"); await h.sicht(true); await h.sicht(false); ok("G8e Rückkehr in der Auswertung startet kein GPS, die Linie bleibt", (await h.watches()) === 0 && (await h.linie()).length === 15); await h.zu();
};
TEILE.G9 = async () => {
  const h = await handy("G9"), { S } = h; await h.start(); await h.fahre(0, 6); await h.stelle("stopp"); const vor = (await h.orte())[0].g; await h.neuladen(); ok("G9a Neuladen mitten in der Fahrt: Linie und Ort sind noch da", (await h.linie()).length === 7 && gleich((await h.orte())[0].g, vor)); await h.ev(() => TF.weiter()); ok("G9b weiter mit genau einem Watch", (await h.watches()) === 1); await h.fahre(12, 17); await h.stelle("vorfahrt_achten"); await h.beenden(); await h.zurLinie();
  ok("G9c Linie aus zwei Stücken, alter Ort unverändert, Korrektur im alten Abschnitt geht", (await h.stuecke()) === 2 && gleich((await h.orte())[0].g, vor) && (await h.sperren()) === "Xoo-", await h.sperren()); await h.tipp("#tfZu"); await h.tipp("#tfRunde"); await schlaf(400); ok("G9d beide Orte gesendet", gleich((S.args("orte_speichern")[0] || { p_orte: [] }).p_orte.map((x) => [x.n, kVon([x.lat])]), [[1, 6], [2, 17]]), S.args("orte_speichern")); await h.zu();
};

/* ===== G10: ohne Internet ===== */
TEILE.G10 = async () => {
  const h = await handy("G10"), { S } = h, runde = async (k) => { await h.start(); await h.fahre(k, k + 3); await h.stelle("stopp"); await h.beenden(); await h.tipp("#tfRunde"); await schlaf(150); }, warte = async (n) => { for (let i = 0; i < 60 && S.namen().length < n; i++) await schlaf(50); await schlaf(200); }, online = () => h.ev(() => dispatchEvent(new Event("online")));
  await h.start(); await h.tipp("#tfPause"); S.netz = false; await h.tipp("#tfEnde"); await h.tipp("#tfStellen"); await h.tipp("#tfVerwerfen"); await runde(0); await runde(50); const q = await h.lies(ORTE); ok("G10a offline: zwei Nachweise warten, die Orte getrennt daneben, ohne Namen und Schüler", (await h.lies(OFFEN)).liste.length === 2 && q.liste.length === 2 && q.liste.every((x) => gleich(Object.keys(x), ["id", "ende", "orte"])) && !/Muster|s1/.test(JSON.stringify(q)) && !breiten(JSON.stringify(await h.lies(OFFEN))).length && (await h.leer()), q);
  S.netz = true; S.rufe.length = 0; await online(); await warte(4); ok("G10b wieder online: erst beide Nachweise, dann beide Orte, je einmal", gleich(S.namen(), ["nachweis", "nachweis", "orte", "orte"]) && Object.keys(S.orte).length === 2 && !(await h.lies(OFFEN)) && !(await h.lies(ORTE)), S.namen()); await online(); await schlaf(200); ok("G10c danach wird nichts noch einmal gesendet", S.namen().length === 4);
  S.netz = false; await runde(100); S.netz = true; S.rufe.length = 0; S.verloren = 0; const id = (await h.lies(ORTE)).liste[0].id; S.verloren = 1; await online(); await warte(1); ok("G10d Antwort zum Nachweis verloren: Orte bleiben liegen", gleich(S.namen(), ["nachweis"]) && (await h.lies(ORTE)).liste.length === 1); S.verloren = 0; const alt = S.ruf;
  { let n = 0; S.ruf = async (a, name, ...r) => { const x = await alt(a, name, ...r); return name === "pruefungs_testfahrt_orte_speichern" && !n++ ? { data: null, error: { code: "", message: "Failed to fetch" } } : x; }; } await online(); await warte(3); ok("G10e Antwort zu den Orten verloren: Nachweis fertig, Orte warten", gleich(S.namen(), ["nachweis", "nachweis", "orte"]) && !(await h.lies(OFFEN)) && (await h.lies(ORTE)).liste.length === 1 && S.zeilen.filter((z) => z.id === id).length === 1, S.namen());
  const vorher2 = JSON.stringify(S.orte[id]); await online(); await warte(4); ok("G10f noch einmal: derselbe Inhalt, der Server behält den ersten, Handy leer", S.namen().length === 4 && gleich(...S.args("orte_speichern")) && JSON.stringify(S.orte[id]) === vorher2 && !(await h.lies(ORTE))); S.ruf = alt;
  S.kaputt = true; S.rufe.length = 0; const da = S.zeilen.length; await runde(150); await warte(2); ok("G10g Orte scheitern ganz: der Nachweis ist trotzdem gespeichert, keine Fehlermeldung", S.zeilen.length === da + 1 && !(await h.lies(OFFEN)) && (await h.lies(ORTE)).liste.length === 1 && !/wartet|Nicht gespeichert|abgelehnt|übertragen/i.test(await h.text("#view")), await h.text("#view")); S.kaputt = false; await online(); await schlaf(300); ok("G10h … und kommen später nach", !(await h.lies(ORTE)));
  S.netz = false; await runde(200); S.rufe.length = 0; await h.zeit(30 * 864e5 + 60000); await h.neuladen(); S.netz = true; await h.ev(() => TF.senden()); await schlaf(300); ok("G10i 30 Tage offline: Orte verworfen und nie gesendet, der Nachweis kommt an", gleich(S.namen(), ["nachweis"]) && !(await h.lies(ORTE)) && !(await h.lies(OFFEN)), S.namen()); await h.zu();
};

/* ===== G11 bis G13 ===== */
TEILE.G11 = async () => {
  const h = await handy("G11"), { S } = h; await h.start(); await h.fahre(0, 5); await h.stelle("stopp"); await h.tipp("#tfZurueck"); await h.fahre(6, 14); await h.stelle("stopp"); const l = await h.orte(); ok("G11a letzte Stelle gelöscht, neue bekommt die Nummer, aber nicht den alten Ort", l.length === 1 && l[0].n === 1 && kVon(l[0].g.p) === 14, l); await h.fahre(15, 20); await h.stelle("vorfahrt_achten"); await h.beenden(); await h.tipp("#tfStellen"); await h.tipp('[data-auf="0"]'); await h.tipp('[data-weg="0"]');
  await h.tipp('[data-auf="0"]'); await h.tipp("[data-ort]"); await h.bis(() => !/geladen/.test(document.getElementById("tfLinieBild").textContent)); ok("G11b „Ort auf der Linie zeigen“ führt zur richtigen Stelle, die gelöschte ist nicht mehr im Bild", /Vorfahrt/.test(await h.text("#tfOrtFeld")) && (await h.da("[data-stelle]")) === 1); await h.tipp("#tfZu"); await h.tipp("#tfZu"); await h.tipp("#tfRunde"); await schlaf(400);
  ok("G11c gesendet wird nur der Ort der verbliebenen Stelle", gleich(S.args("orte_speichern").map((a) => a.p_orte), [[{ n: 2, lat: lat(20), lon: LON }]]), S.args("orte_speichern")); await h.zu();
};
TEILE.G12 = async () => {
  for (const [was, server, merken] of [["„Orte merken“ auf Aus", {}, false], ["Server ohne ort_tage", { ortTage: null }, false], ["Frist 0", { ortTage: 0 }, false]]) {
    const h = await handy("G12", { server }), { S } = h; await h.start("s1", merken); await h.stelle("stopp"); await h.sicht(true); await h.sicht(false); await h.tipp("#tfPause"); await h.tipp("#tfWeiter"); await h.beenden(); const ohne = !(await h.da("#tfLinie")), f = await h.fahrt(); await h.tipp("#tfRunde"); await schlaf(300);
    ok(`G12 ${was}: GPS nie aufgerufen, alles wie A1`, (await h.ev(() => __gps.an)) === 0 && ohne && f.gps === false && !("g" in f.eintraege[0]) && gleich(S.namen(), ["nachweis"]) && !(await h.linie()).length, [await h.ev(() => __gps.an), f, S.namen()]); await h.zu();
  }
};
TEILE.G13 = async () => {
  const h = await handy("G13"); h.tipp = async (s) => { await h.ev((s) => document.querySelector(s).click(), s); await schlaf(40); }; /* die Aufnahme liegt im Vollbild darüber */ await h.ev(() => STR.aufnahme()); await h.bis(() => __gps.offen.size === 1); await h.fahre(100, 104); const str = () => h.ev(() => STR._a.punkte.length); ok("G13a (Strecken-Aufnahme läuft)", (await str()) === 5 && (await h.watches()) === 1, await str());
  await h.start(); for (let i = 0; i < 5; i++) await h.ev(() => TF.weiter()); ok("G13b fünfmal geöffnet: ein Watch für die Testfahrt, einer für die Strecke", (await h.watches()) === 2 && (await h.ev(() => __gps.hoechstens)) === 2); await h.fahre(105, 110); await h.stelle("stopp"); await h.beenden(); ok("G13c Ende der Testfahrt beendet nur den eigenen Watch", (await h.watches()) === 1);
  await h.tipp("#tfRunde"); await h.leer(); await h.fahre(111, 113); const im = await h.linie("kompass-strecke"); ok("G13d die Strecken-Aufnahme lief durch, ihre Datenbank ist heil, die der Testfahrt leer", (await str()) === 14 && im.filter((x) => "lat" in x).length === 14 && !(await h.linie()).length && (await h.watches()) === 1, [await str(), im.length]); await h.zu();
};

/* ===== G14: Netz und Link in der Linie ===== */
TEILE.G14 = async () => {
  const h = await handy("G14"); await h.start("s2"); const ab = h.netz.length; await h.fahre(0, 9); await h.stelle("vorfahrt_achten"); await h.beenden(); await h.zurLinie(); const g = (await h.orte())[0].g; ok("G14c Bild der Linie ist reines SVG, ohne Karte und ohne Adresse", (await h.ev(() => { const s = document.querySelector("#tfLinieBild svg").outerHTML; return !/https?:(?!\/\/www\.w3\.org)|<image[^>]+href="(?!data:|img\/|[a-z-]+\/)/.test(s); })) && !h.fremd(ab).length, h.fremd(ab));
  const vor = h.netz.length, [neu] = await Promise.all([h.ctx.waitForEvent("page"), h.page.click("#tfMaps")]); for (let i = 0; i < 40 && !h.fremd(vor).length; i++) await schlaf(50); ok("G14d „In Google Maps öffnen“: nur die zwei Zahlen, weder Name noch Schild noch Nummer", gleich(h.fremd(vor), [linkZu(g.p)]) && !/[A-Za-zÄÖÜäöü]/.test(decodeURIComponent(h.fremd(vor)[0].split("query=")[1])), h.fremd(vor)); await neu.close(); ok("G14e danach steht die Linie noch da", (await h.da("#tfLinieBild svg.tf-linienbild")) === 1 && (await h.linie()).length === 10, [await h.da("#tfLinieBild svg.tf-linienbild"), (await h.linie()).length]); await h.zu();
};

/* ===== G15: Speicher voll ===== */
TEILE.G15 = async () => {
  const h = await handy("G15"), { S } = h, sperre = (k) => h.ev((k) => { const alt = (Storage.prototype.__alt = Storage.prototype.__alt || Storage.prototype.setItem); Storage.prototype.setItem = function (n, w) { if (k.includes(n)) throw new DOMException("voll", "QuotaExceededError"); return alt.call(this, n, w); }; }, k);
  await h.start(); await h.fahre(0, 6); await h.stelle("stopp"); await h.beenden(); await sperre([ORTE]); await h.tipp("#tfRunde"); await schlaf(400); ok("G15a kein Platz für die Orte: Nachweis ist da, Orte entfallen still, Linie weg", gleich(S.namen(), ["nachweis"]) && !(await h.fahrt()) && (await h.leer()) && !(await h.lies(ORTE)), S.namen()); await sperre([]);
  await h.start(); await h.fahre(0, 6); await h.stelle("stopp"); await h.beenden(); await sperre([OFFEN]); S.netz = false; await h.tipp("#tfRunde"); await schlaf(300); ok("G15b voll und offline: nichts verloren, Fahrt und Linie bleiben, Hinweis steht da", !!(await h.fahrt()) && (await h.linie()).length === 7 && /Speicher im Handy ist voll/.test(await h.text("#tfHinweis"))); S.netz = true;
  await sperre([]); await h.ev(() => { let n = 0; for (let g = 262144; g >= 1; g = g > 1 ? g >> 1 : 0) for (;;) { try { localStorage.setItem("test-voll-" + n, "x".repeat(g)); n++; } catch (e) { break; } } }); // Handy wirklich bis zum letzten Zeichen voll
  await h.tipp("#tfRunde"); await schlaf(500); ok("G15c wirklich voll, aber online: Nachweis direkt gesendet, dann die Orte", S.zeilen.length === 2 && !(await h.fahrt()) && (await h.leer()) && gleich(S.namen().slice(-2), ["nachweis", "orte"]), S.namen()); await h.zu();
};

/* ===== G16 bis G18: zwei Fenster, Wettläufe, fremdes Konto ===== */
TEILE.G16 = async () => {
  const h = await handy("G16"), { S } = h; await h.start(); await h.fahre(0, 6); await h.stelle("stopp"); const id = (await h.fahrt()).id, t = await h.ev(() => __tage()), p2 = await h.fenster(); await p2.evaluate((t) => __zeit(t), t); await p2.evaluate(() => TF.weiter()); const k = async (s) => { await p2.click(s); await p2.waitForTimeout(40); };
  await k("#tfPause"); ok("G16a zweites Fenster macht Pause: hier ist GPS aus", (await h.bis(() => __gps.offen.size === 0)) && /Pause/.test(await h.text("#tfVoll"))); await k("#tfEnde"); await k("#tfLinie"); await p2.waitForSelector("#tfLinieBild svg"); await h.bis(() => document.getElementById("tfRunde")); await h.zurLinie(); await k("#tfZu"); await k("#tfRunde");
  ok("G16b zweites Fenster entscheidet: hier schließt sich die Ansicht, Watch aus, Linie weg", (await h.bis(() => !TF.offen())) && (await h.watches()) === 0 && (await h.watches(p2)) === 0 && (await h.leer()) && !(await h.fahrt()) && (await h.ev((id) => TG.geraet.laden(id).then((l) => l.length), id)) === 0 /* auch nicht im Arbeitsspeicher */); await schlaf(300); await h.sicht(true); await h.sicht(false); await schlaf(300); ok("G16c genau ein Nachweis und einmal Orte, keine Geisterfahrt", gleich(S.namen(), ["nachweis", "orte"]) && !(await h.fahrt()) && (await h.leer()), S.namen()); await h.zu();
};
TEILE.G17 = async () => {
  const h = await handy("G17"), { S } = h, langsam = () => h.ev(() => { const g = TG.geraet, alt = (g.__alt = g.__alt || g.laden); window.__los = []; g.laden = (id) => alt(id).then((p) => new Promise((ja) => __los.push(() => ja(p)))); }), los = () => h.ev(() => __los.splice(0).forEach((f) => f()));
  /* erste Stelle vor dem ersten Punkt: ihr Ort käme erst mit der Linie, also will die App nach dem Laden schreiben */ await h.start(); await h.stelle("merken"); await h.fahre(0, 6); await h.stelle("stopp"); await langsam(); await h.beenden(); await h.tipp("#tfLinie"); ok("G17a (Linie lädt noch)", /Linie wird geladen/.test(await h.text("#tfVoll"))); await h.tipp("#tfZu"); await h.tipp("#tfRunde"); await schlaf(200); await los(); await schlaf(300); ok("G17b entschieden, während die Linie lädt: keine Geisterfahrt, ein Nachweis, ein Ort", !(await h.fahrt()) && gleich(S.namen(), ["nachweis", "orte"]) && gleich(S.args("orte_speichern")[0].p_orte.map((x) => x.n), [2]) && !(await h.ev(() => TF.offen())), [S.namen(), await h.fahrt()]);
  // Nachweis unterwegs (Handy voll, direkter Weg), in genau dieser Zeit kommt die Linie
  await h.start(); await h.stelle("merken"); await h.fahre(20, 26); await h.stelle("stopp"); await h.beenden(); await h.ev((k) => { const alt = Storage.prototype.setItem; window.__auf = () => { Storage.prototype.setItem = alt; }; Storage.prototype.setItem = function (n, w) { if (n === k) throw new DOMException("voll", "QuotaExceededError"); return alt.call(this, n, w); }; }, OFFEN); let weiter; S.warte = new Promise((r) => { weiter = r; }); await h.tipp("#tfRunde"); await los(); await schlaf(150); weiter(); await schlaf(400); S.warte = null;
  ok("G17c Linie kommt, während gespeichert wird: Fahrt wird nicht wieder angelegt", !(await h.fahrt()) && S.args("speichern").length === 2 && (await h.leer()), S.namen()); await h.ev(() => { __auf(); TG.geraet.laden = TG.geraet.__alt; });
  await h.start(); await h.fahre(40, 52); await h.stelle("stopp"); await h.beenden(); await h.zurLinie(); await h.ev(() => { document.querySelector('[data-versatz="5"]').click(); document.getElementById("tfZu").click(); document.getElementById("tfRunde").click(); }); await schlaf(400); const o = S.args("orte_speichern").at(-1).p_orte;
  ok("G17d Korrektur direkt vor der Entscheidung zählt noch", o.length === 1 && [47, 48].includes(kVon([o[0].lat])) && S.args("speichern").length === 3 && S.args("orte_speichern").length === 3 && !(await h.fahrt()), [o, kVon([o[0].lat])]); await h.zu();
};
TEILE.G18 = async () => {
  const h = await handy("G18"), { S } = h; await h.start(); await h.tipp("#tfPause"); await h.tipp("#tfEnde"); await h.tipp("#tfStellen"); await h.tipp("#tfVerwerfen"); S.netz = false; await h.start(); await h.fahre(0, 4); await h.stelle("stopp"); await h.beenden(); await h.tipp("#tfRunde"); await schlaf(150); await h.start(); await h.fahre(30, 36); await h.stelle("vorfahrt_achten"); await h.zeichen("tem"); await h.tipp("#tfPause"); const vor = await h.fahrt(); ok("G18a (Fahrt, Linie und wartende Orte von Konto 1)", !!vor.eintraege[0].g.p && (await h.linie()).length === 7 && (await h.lies(ORTE)).liste.length === 1);
  await h.neuladen("u2"); S.netz = true; S.rufe.length = 0; await h.ev(() => { routeHome(); routeDetail("s1"); }); await schlaf(400); const nach = await h.fahrt(); ok("G18b anderes Konto: Orte in der fremden Fahrt gestrichen, sonst unverändert", !JSON.stringify(nach).includes('"g"') && gleich({ ...vor, eintraege: ohneG(vor.eintraege) }, nach), [vor, nach]); ok("G18c fremde wartende Orte weg, Linie weg, nichts davon gesendet, nichts zu sehen", !(await h.lies(ORTE)) && (await h.leer()) && !S.namen().length && !(await h.ev(() => TF.laeuft())), S.namen()); ok("G18d der wartende Nachweis von Konto 1 bleibt liegen", (await h.lies(OFFEN)).liste.length === 1);
  await h.neuladen("u1"); await h.ev(() => TF.weiter()); await h.tipp("#tfWeiter"); await h.fahre(60, 63); await h.stelle("stopp"); await h.beenden(); ok("G18e Konto 1 kommt zurück und fährt weiter: neue Stelle mit Ort, alte ohne", (await h.orte()).map((x) => (x.g ? kVon(x.g.p) : null)).join() === ",63", await h.orte());
  await h.sicht(true); await h.zeit(8 * 864e5); ok("G18f (App 8 Tage offen, Linie noch da)", (await h.linie()).length === 4); await h.sicht(false); ok("G18g Rückkehr ohne Neuladen: Linie weg, Fahrt bleibt", (await h.leer()) && (await h.fahrt()).eintraege.length === 3); await h.zu();
};

/* ===== G19: „Orte jetzt löschen“ gilt erst, wenn der Server es bestätigt hat ===== */
TEILE.G19 = async () => {
  const h = await handy("G19"), { S } = h, alt = S.ruf, kein = { data: null, error: { code: "", message: "Failed to fetch" } }, DEL = "pruefungs_testfahrt_orte_loeschen", SAVE = "pruefungs_testfahrt_orte_speichern"; let wie = null; S.ruf = (a, name, ...r) => { const weiter = () => alt(a, name, ...r); return wie ? wie(name, weiter) : weiter(); };
  const online = async () => { await h.ev(() => dispatchEvent(new Event("online"))); await schlaf(300); }, melde = () => h.ev(() => { window.__toast = []; const t = window.__t = window.__t || toast; toast = (x) => { __toast.push(x); return t(x); }; }), meldung = () => h.ev(() => __toast.join("|"));
  const runde = async (k, w) => { wie = w; await h.start(); await h.fahre(k, k + 3); await h.stelle("stopp"); await h.beenden(); await h.tipp("#tfRunde"); await schlaf(300); const id = S.zeilen.at(-1).id; await h.ev((id) => routeTestfahrtAnsehen(id), id); await schlaf(150); await melde(); return id; };
  const verloren = async (name, weiter) => { const x = await weiter(); return name === SAVE ? kein : x; };
  let id = await runde(0, verloren); ok("G19a (Antwort verloren: Server hat den Ort, das Handy glaubt noch an „wird übertragen“)", S.orte[id].length === 1 && (await h.lies(ORTE)).liste.length === 1 && /werden noch übertragen/.test(await h.text("#tfOrte")));
  await h.tipp("#tfOrteWeg"); await schlaf(200); ok("G19b Löschen geht an den Server, erst dann heißt es gelöscht", S.args("orte_loeschen").length === 1 && S.orte[id].length === 0 && (await meldung()) === "Orte gelöscht" && !(await h.lies(ORTE)) && (await h.text("#tfOrte")) === "" && !(await h.da("[data-karte]")), [S.args("orte_loeschen"), S.orte[id], await meldung()]);
  // Löschen, während das Speichern unterwegs ist, und der Löschruf scheitert
  let los; const tor = new Promise((r) => { los = r; }); id = await runde(20, async (name, weiter) => { if (name === SAVE) await tor; return name === DEL ? kein : weiter(); }); await h.tipp("#tfOrteWeg"); await schlaf(100); los(); await schlaf(300);
  ok("G19c Löschruf scheitert: nichts vorgetäuscht, der Wunsch bleibt im Handy, ohne Ort", S.orte[id].length === 1 && (await meldung()) === "Die Orte werden gelöscht, sobald Internet da ist." && gleich((await h.lies(ORTE)).liste.map((x) => [x.id, Object.keys(x)]), [[id, ["id", "ende", "weg"]]]) && /werden gelöscht, sobald Internet da ist/.test(await h.text("#tfOrte")) && !(await h.da("[data-karte]")), [await meldung(), await h.lies(ORTE), await h.text("#tfOrte")]);
  await h.neuladen(); ok("G19d … auch nach dem Neuladen", (await h.lies(ORTE)).liste.length === 1); wie = null; await online(); ok("G19e wieder Internet: am Server gelöscht, Handy leer", S.orte[id].length === 0 && !(await h.lies(ORTE)), [S.orte[id], await h.lies(ORTE)]);
  // Ohne Internet gelöscht und danach abgemeldet
  id = await runde(40, verloren); S.netz = false; await h.tipp("#tfOrteWeg"); await schlaf(200); await h.ev(() => TF.vergessen()); ok("G19f Abmelden behält nur den Löschwunsch", gleich((await h.lies(ORTE)).liste.map((x) => [x.id, x.weg, "orte" in x]), [[id, true, false]])); S.netz = true; wie = null; await online(); ok("G19g … und die nächste Anmeldung holt ihn nach", S.orte[id].length === 0 && !(await h.lies(ORTE)));
  id = await runde(60, null); wie = async (name, weiter) => (name === DEL ? { data: null, error: { code: "42501", message: "Die Orte dieser Testfahrt darfst du nicht löschen." } } : weiter()); await h.tipp("#tfOrteWeg"); await schlaf(300); ok("G19h Server lehnt ab: sein Satz, nichts bleibt hängen, die Orte stehen weiter da", (await meldung()) === "Die Orte dieser Testfahrt darfst du nicht löschen." && !(await h.lies(ORTE)) && (await h.da("[data-karte]")) === 1, await meldung());
  // Der Nachweis wartet noch: Dann war nie ein Ort unterwegs
  wie = null; S.netz = false; S.rufe.length = 0; await h.start(); await h.fahre(80, 83); await h.stelle("stopp"); await h.beenden(); await h.tipp("#tfRunde"); await schlaf(200); const w = (await h.lies(OFFEN)).liste[0].p.id; await h.ev((id) => routeTestfahrtAnsehen(id), w); await melde(); await h.tipp("#tfOrteWeg"); await schlaf(150); const m = await meldung(); S.netz = true; await online(); ok("G19i Nachweis noch im Handy: Ort sofort weg, später geht nur der Nachweis raus", m === "Orte gelöscht" && !(await h.lies(ORTE)) && !(w in S.orte) && S.zeilen.some((z) => z.id === w) && !S.args("orte_speichern").length, m); await h.zu();
};

/* ===== G20: Weiterfahren nach Tagen verlängert die alte Linie nicht ===== */
TEILE.G20 = async () => {
  const h = await handy("G20"); await h.start(); await h.fahre(0, 6); await h.stelle("stopp"); await h.beenden(); await h.zeit(6 * 864e5); await h.neuladen(); await h.ev(() => TF.weiter()); await h.tipp("#tfWeiter"); await h.fahre(50, 53); await h.stelle("merken"); await h.beenden(); ok("G20a nach 6 Tagen weitergefahren: beide Abschnitte da", (await h.linie()).length === 11, (await h.linie()).length);
  await h.sicht(true); await h.zeit(1.5 * 864e5); await h.sicht(false); await schlaf(250); const l = await h.linie(); ok("G20b am 8. Tag ist der alte Abschnitt weg, der neue bleibt", l.length === 4 && l.every((p) => kVon([p.lat]) >= 50), l.length); ok("G20c … auch im Arbeitsspeicher, die Orte der Stellen bleiben", (await h.ev((id) => TG.geraet.laden(id).then((x) => x.length), (await h.fahrt()).id)) === 4 && (await h.orte()).map((x) => kVon(x.g.p)).join() === "6,53", await h.orte()); await h.zu();
};

/* ===== G21: halbe Dateien im Zwischenspeicher ===== */
TEILE.G21 = async () => {
  const h = await handy("G21"), vor = jsFehler.length; await h.start(); await h.fahre(0, 4); await h.stelle("stopp"); await h.beenden(); await h.ctx.route("**/testfahrt-gps-kern.js*", (r) => r.abort()); await h.neuladen(); await h.ev(() => TF.weiter()); await schlaf(200);
  ok("G21a Rechenkern für GPS fehlt: Auswertung ohne toten Knopf, keine Fehler", (await h.da("#tfRunde")) === 1 && !(await h.da("#tfLinie")) && jsFehler.length === vor, jsFehler.slice(vor)); await h.tipp("#tfStellen"); await h.tipp('[data-auf="0"]'); ok("G21b … auch bei der Stelle", !(await h.da("[data-ort]"))); await h.tipp("#tfZu"); await h.tipp("#tfRunde"); await schlaf(300); ok("G21c … und die Entscheidung kommt an", gleich(h.S.namen(), ["nachweis"]) && !(await h.fahrt()) && jsFehler.length === vor, [h.S.namen(), jsFehler.slice(vor)]);
  await h.ctx.route("**/testfahrt-kern.js*", async (r) => { const a = await r.fetch(); r.fulfill({ response: a, body: (await a.text()) + "\n;delete window.TK.zuAlt; delete window.TK.wann; delete window.TK.ALTER_TAGE;" }); }); await h.neuladen("u1", true); ok("G21d älterer Rechenkern: Die Testfahrt fehlt bis zum nächsten Öffnen, die App startet ohne Fehler", (await h.ev(() => typeof TK === "object" && !window.TF && typeof routeDetail === "function")) && jsFehler.length === vor, jsFehler.slice(vor)); await h.zu();
};

/* ===== D: Darstellung ===== */
// Vollbild und Seiten: nichts ragt seitlich heraus, Tippflächen ab 48, Knöpfe im Bild; große Schrift darf in den Feldern rollen, die Knöpfe unten bleiben immer da
const masse = (gross) => { const v = document.getElementById("tfVoll"), voll = !!v && !v.hidden, d = voll ? v : document.querySelector("#view .tf-seite"), b = innerWidth, h = innerHeight, f = [], name = (x) => x.id || x.dataset.k || x.dataset.o || x.dataset.versatz || x.textContent.trim().slice(0, 20), sicht = (x) => x.getClientRects().length > 0;
  if (document.documentElement.scrollWidth > b + 1 || d.scrollWidth > d.clientWidth + 1) f.push("zu breit " + d.scrollWidth);
  d.querySelectorAll("button,select,a").forEach((x) => { if (!sicht(x)) return; const r = x.getBoundingClientRect(), rollt = !voll || x.closest(".tf-roll") || (gross && x.closest(".tf-aus,.tf-ortfeld")); if (r.width < 47.5 || r.height < 47.5) f.push(name(x) + ` zu klein ${Math.round(r.width)}x${Math.round(r.height)}`); if (r.left < -1 || r.right > b + 1 || (!rollt && (r.top < -1 || r.bottom > h + 1))) f.push(name(x) + ` außerhalb ${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}`); });
  d.querySelectorAll("*").forEach((x) => { if (x.closest("svg") || !sicht(x) || ![...x.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) return; const z = document.createRange(); z.selectNodeContents(x); const r = z.getBoundingClientRect(); if (getComputedStyle(x).textOverflow !== "ellipsis" && (r.left < -1 || r.right > b + 1)) f.push("Text ragt hinaus: " + x.textContent.trim().slice(0, 24)); if (getComputedStyle(x).overflow === "hidden" && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).textOverflow !== "ellipsis") f.push("Text abgeschnitten: " + x.textContent.trim().slice(0, 24)); });
  if (d.classList.contains("tf-fahrt")) { [d, ...d.querySelectorAll(".tf-zonen,.tf-rand,.tf-bahn,.tf-unten,.tf-kopf")].forEach((x) => { if (x.scrollHeight > x.clientHeight + 1 || x.scrollWidth > x.clientWidth + 1) f.push((x.id || x.className) + ` müsste rollen ${x.scrollHeight}/${x.clientHeight}`); });
    const a = document.getElementById("tfGps").getBoundingClientRect(), k = d.querySelector(".tf-kopf").getBoundingClientRect(); if (a.height < 10 || a.bottom > k.bottom + 1 || a.right > b) f.push("Ampel nicht ganz im Kopf"); [".tf-uhr", "#tfPause", ".tf-wer > b"].forEach((s) => { const r = d.querySelector(s).getBoundingClientRect(); if (Math.min(a.right, r.right) - Math.max(a.left, r.left) > 1 && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 1) f.push("Ampel liegt auf " + s); }); }
  if (d.classList.contains("tf-auswertung")) { const a = d.querySelector(".tf-aus"), s = d.querySelector(".tf-strasse").getBoundingClientRect(), l = document.getElementById("tfLinie").getBoundingClientRect(); if (!gross && a.scrollHeight > a.clientHeight + 1) f.push(`Auswertung rollt ${a.scrollHeight}/${a.clientHeight}`); if (s.height < 100) f.push("Straße zu flach " + Math.round(s.height)); if (Math.min(l.right, s.right) - Math.max(l.left, s.left) > 1 && Math.min(l.bottom, s.bottom) - Math.max(l.top, s.top) > 1) f.push("Zeile liegt auf der Straße"); }
  const g = document.getElementById("tfLinieBild"); if (voll && g) { const s = g.querySelector("svg"), r = s && s.getBoundingClientRect(), o = document.getElementById("tfOrtFeld").getBoundingClientRect(); if (!r || r.height < 110 || r.width < 200) f.push("Linienbild zu klein " + (r && Math.round(r.width) + "x" + Math.round(r.height))); else if (r.top < -1 || r.bottom > h + 1 || (Math.min(o.right, r.right) - Math.max(o.left, r.left) > 1 && r.bottom > o.top + 1 && r.top < o.bottom)) f.push("Linienbild verdeckt"); }
  if (!voll && document.getElementById("tfOrtAn")) { const r = document.getElementById("tfStart").getBoundingClientRect(), t = [r.top + 3, r.bottom - 3].every((y) => { const x = document.elementFromPoint(b / 2, y); return !!x && !!x.closest("#tfStart"); }); if (!t) f.push(`Startknopf ohne Rollen nicht ganz antippbar ${Math.round(r.top)} bis ${Math.round(r.bottom)}`); }
  d.querySelectorAll("[data-karte]").forEach((x) => { const mitte = (y) => { const r = y.getBoundingClientRect(); return r.top + r.height / 2; }; if (Math.abs(mitte(x) - mitte(x.closest(".tf-gk").querySelector(".tf-gt"))) > 3) f.push("Karte steht nicht in der Zeile ihrer Stelle"); });
  return f; };
const FORMEN = {};
for (const [b, hoch] of [[360, 640], [360, 740], [412, 915], [640, 360], [800, 1100]]) for (const art of ["hell", "dunkel", "groß"]) TEILE[`D ${b}x${hoch} ${art}`] = async () => {
  const gross = art === "groß", h = await handy("D", { b, h: hoch, hell: art !== "dunkel", gross }), f = {}, mess = async (n) => { const l = await h.ev(masse, gross); if (l.length) f[n] = [...new Set(l)]; await h.bild(`d-${n}-${b}x${hoch}-${art}`); }, stufe = async (s) => { if (!(await h.bis((s) => document.getElementById("tfGps").dataset.stufe === s, s))) f["Ampel " + s] = await h.text("#tfGps"); await mess("fahrt-" + s); FORMEN[s] = await h.ev(() => { const g = document.getElementById("tfGps"); return g.innerHTML.replace(/#[0-9A-Fa-f]{3,6}/g, "#") + "|" + g.textContent; }); };
  await h.ev(() => { routeHome(); routeDetail("s2"); }); await h.bis(() => { const k = document.getElementById("tfKarte"); return k && !k.hidden && k.querySelector("button"); }); await h.tipp("#tfKarte button"); await h.page.waitForSelector("#tfOrtAn"); await mess("start-aus"); await h.tipp("#tfOrtAn"); await mess("start-an"); if (b === 360 && !gross && await h.ev(() => document.querySelector(".tf-ortsatz").getBoundingClientRect().bottom > document.getElementById("tfStart").getBoundingClientRect().top)) f.satz = "Sätze zu „An“ liegen unter dem Startknopf"; await h.tipp("#tfStart");
  await stufe("kein"); await h.fahre(0, 8); await stufe("gut"); await h.stelle("vorfahrt_achten"); await h.zeichen("beo"); await h.tipp("#tfSchwer"); await h.fahre(9, 18, 20); await stufe("schwach"); await h.stelle("einbahnstrasse"); await h.ev(() => __gps.fehler(1)); await stufe("gesperrt"); await h.zeit(6000); await h.stelle("merken"); await h.beenden(); await mess("auswertung"); if (b === 360) { await h.tipp("#tfReif"); const frei = await h.ev(() => { const r = document.getElementById("tfWeiter").getBoundingClientRect(); return [r.top + 6, r.top + r.height / 2, r.bottom - 6].filter((y) => { const x = document.elementFromPoint(innerWidth / 2, y); return !!x && !!x.closest("#tfWeiter"); }).length; }); if (frei < 2) f.hinweis = `„Doch noch weiterfahren“ liegt fast ganz unter dem Hinweis (${frei} von 3)`; await h.bild(`d-hinweis-${b}x${hoch}-${art}`); } await h.zurLinie(); await mess("linie"); await h.tipp("#tfNach"); await h.tipp("#tfNach"); await mess("linie-ohne-ort"); await h.tipp("#tfZu"); await h.tipp("#tfRunde"); await h.page.waitForSelector("[data-tf]"); await schlaf(300); await h.tipp("[data-tf]"); await h.bis(() => document.querySelectorAll("[data-karte]").length === 2); if ((await h.da("[data-karte]")) !== 2) f.karte = "Links fehlen"; await mess("gespeichert"); if (process.env.TFG_BILDER) { await h.ev(() => document.querySelector("#view .tf-blatt").scrollIntoView({ block: "start" })); await h.bild(`d-karte-${b}x${hoch}-${art}`); }
  ok(`D ${b}×${hoch} ${art}: Start, Fahrt mit jeder Ampel, Auswertung, Linie, gespeicherte Fahrt`, !Object.keys(f).length, f); await h.zu();
};

/* ===== Los: höchstens drei Handys zugleich in einem Browser ===== */
const nur = (process.env.TFG_NUR || "").split(",").filter(Boolean), dran = Object.keys(TEILE).filter((n) => !nur.length || nur.some((x) => n === x || n.startsWith(x + " "))), beginn = Date.now();
await Promise.all([1, 2, 3].map(async () => { while (dran.length) { const n = dran.shift(); try { await TEILE[n](); } catch (e) { ok(n + " bricht ab", false, String((e && e.stack) || e).slice(0, 600)); } } }));
if (Object.keys(FORMEN).length) ok("D Ampel ohne Farbe unterscheidbar: vier verschiedene Bilder mit Wort, Punkt, halber Punkt und Ring verschieden", new Set(Object.values(FORMEN)).size === 4 && new Set(["gut", "schwach", "kein"].map((s) => (FORMEN[s] || "").split("</svg>")[0])).size === 3, FORMEN);
{ const google = anfragen.filter((z) => !z.url.startsWith(BASIS) && breiten(z.url + z.daten).length && !/^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=[\d.]+%2C-?[\d.]+$/.test(z.url)); ok("Z1 in keinem Teil ging ein Ort an eine fremde Adresse außer durch einen Tipp zu Google Maps", !google.length, google); }
ok("Z2 keine JS-Fehler", !jsFehler.length, jsFehler);
await browser.close(); web.close(); console.log(`\n${gut} von ${gut + bad} Prüfpunkten grün, ${Math.round((Date.now() - beginn) / 1000)} s`); process.exit(bad ? 1 : 0);
