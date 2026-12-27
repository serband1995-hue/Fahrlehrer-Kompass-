// Strecke nachfahren, Stufe C1 – Test am Bildschirm (Bauvertrag C, Abschnitt 10, F1 bis F12).
// Ohne Datenbank, ohne Netz, ohne echten Standort: Server, GPS, Uhr und Bildschirm-Wachhalten sind Attrappen. Orte und Namen sind erfunden.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/strecken-fuehrung-test.mjs [F4,F6]      (ohne Angabe: alles)
//          BILDER=/ordner schreibt Bilder zum Ansehen.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { readFileSync, readdirSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const SK = require(join(ROOT, "strecken-kern.js"));
const { chromium } = require("playwright");
const NUR = (process.argv[2] || "").split(",").filter(Boolean), dran = (n) => !NUR.length || NUR.includes(n);
const BILDER = process.env.BILDER || "";
if (BILDER) await mkdir(BILDER, { recursive: true });
let gut = 0, bad = 0;
const ok = (n, bed, info) => { if (bed) { gut++; console.log("ok  " + n); } else { bad++; console.log("FEHLER  " + n + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 700) : "")); } };
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const teil = async (n, f) => { if (!dran(n)) return; try { await f(); } catch (x) { bad++; console.log(`FEHLER  ${n} abgebrochen: ${String((x && x.stack) || x).slice(0, 600)}`); } };

/* ===== F12 Quelltext ===== */
await teil("F12", async () => {
  { // Das CSS hängt bei jedem Nutzer in der Seite: Kein Klassenname darf anderswo vorkommen (26.12.: „Nach der Stunde“ war sonst nicht mehr antippbar)
    const lies = (f) => readFileSync(join(ROOT, f), "utf8"), klassen = [...new Set([...lies("strecken-fuehrung.js").matchAll(/\.(nf-[a-z-]+)/g)].map((m) => m[1]))];
    const andere = readdirSync(ROOT).filter((f) => /\.(html|js)$/.test(f) && f !== "strecken-fuehrung.js").map(lies).join("\n");
    const fremd = [...lies("strecken-fuehrung.js").matchAll(/^\s*\.([a-z][a-z0-9-]*)/gm)].map((m) => m[1]).filter((k) => !k.startsWith("nf-"));
    ok("F12 Klassennamen gehören nur dem Nachfahren", klassen.length > 30 && !fremd.length && !klassen.some((k) => new RegExp(`(^|[^\\w-])${k}(?![\\w-])`).test(andere)), fremd);
  }
  const ohneKommentar = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  for (const f of ["strecken-fuehrung-kern.js", "strecken-fuehrung.js"]) {
    const t = ohneKommentar(await readFile(join(ROOT, f), "utf8"));
    const funde = [/timestamp/i, /fetch\(/, /\.rpc\(/, /sendBeacon/, /XMLHttpRequest/, /WebSocket/, /SpeechRecognition/, /getUserMedia/, /\bDB\./, /indexedDB/i, /sessionStorage/, /\bTF\.(?!offen\b)/, /supa/i, /new Date\(\)/, /performance\.now/, /console\.(log|error|info|debug)/].filter((r) => r.test(t)).map(String);
    ok(`F12 ${f}: nichts Verbotenes`, !funde.length, funde);
    ok(`F12 ${f}: Uhr nur an einer Stelle`, (t.match(/Date\.now/g) || []).length === (f === "strecken-fuehrung.js" ? 1 : 0));
    ok(`F12 ${f}: localStorage nur für das Gemerkte`, (t.match(/localStorage\.\w+\([^,)]*/g) || []).every((x) => /\(MERK$/.test(x)));
    ok(`F12 ${f}: fremde Adressen nur Google Maps`, (t.match(/https?:\/\/[^"'`\s)$]+/g) || []).every((a) => a.startsWith("https://www.google.com/maps/")));
  }
  const t = await readFile(join(ROOT, "strecken-fuehrung.js"), "utf8"); ok("F12 ausgeliefert wird mit SF.FREI = false", /SF\.FREI = false;/.test(t) && !/SF\.FREI = true/.test(ohneKommentar(t)));
  const i = await readFile(join(ROOT, "index.html"), "utf8"), sw = await readFile(join(ROOT, "sw.js"), "utf8"), wo = (s) => i.indexOf(`<script src="${s}">`);
  ok("F12 Skriptzeilen: Kern nach strecken.js, dann der Bildschirm, beide im Zwischenspeicher", wo("strecken.js") > 0 && wo("strecken-fuehrung-kern.js") > wo("strecken.js") && wo("strecken-fuehrung.js") > wo("strecken-fuehrung-kern.js") && /"\.\/strecken-fuehrung-kern\.js"/.test(sw) && /"\.\/strecken-fuehrung\.js"/.test(sw));
});

/* ===== Erfundene Strecken in Metern um einen erfundenen Ort ===== */
const LA = 50, LO = 9, KY = Math.PI / 180 * 6371008.8, KX = KY * Math.cos(LA * Math.PI / 180);
const ort = (x, y) => [Math.round((LA + y / KY) * 1e5) / 1e5, Math.round((LO + x / KX) * 1e5) / 1e5];
const weg = (ecken, s = 20) => { const aus = []; for (let i = 0; i < ecken.length - 1; i++) { const [a, b] = [ecken[i], ecken[i + 1]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / s)); for (let k = i ? 1 : 0; k <= n; k++) aus.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return aus; };
const strecke = (id, ecken, marken = [], mehr = {}) => { const punkte = (mehr.roh ? ecken : weg(ecken)).map((p) => ort(...p)); const { roh, ...rest } = mehr; return { id, fahrschule_id: "fs-A", name: "Musterrunde " + id, zwecke: ["innerorts"], punkte, laenge_m: Math.round(SK.laenge(punkte)), verfasser_id: "u-1", verfasser_vorname: "Max", erstellt_am: "2026-12-01", geaendert_am: "2026-12-01",
  markierungen: marken.map(([typ, x, y, z]) => { const [lat, lon] = ort(x, y); return Object.assign({ typ, lat, lon, m: Math.round(SK.meterBei(punkte, [lat, lon])) }, z || {}); }), ...rest }; };
const GERADE = (marken, mehr) => strecke("gerade", [[0, 0], [0, 3000]], marken, mehr);
const ZWEI = (marken) => strecke("zwei", [[0, 0], [0, 1000]], marken, { roh: true }); // nur zwei Linienpunkte
const QUADRAT = [[0, 0], [0, 300], [300, 300], [300, 0], [0, 0]];
const BLOCK = (marken) => strecke("block", QUADRAT.concat(QUADRAT.slice(1)), marken); // zweimal rundherum, 2,4 km
const WENDEN = () => strecke("wenden", [[0, 0], [0, 900], [6, 900], [6, 0]]);
const RUNDE = () => strecke("runde", [[0, 0], [0, 700], [500, 900], [1200, 900], [1200, 300], [700, 0], [700, -600], [1500, -600], [1500, 500], [1900, 900]],
  [["stopp", 0, 400, { notiz: "Haltelinie schlecht zu sehen" }], ["rechts_vor_links", 0, 640], ["baustelle", 900, 900, { bis: "2027-01-31" }], ["kreisverkehr", 1200, 400], ["vorfahrt_achten", 700, -300], ["zebrastreifen", 1500, 0]]);

/* ===== Server und Browser ===== */
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => { try { const p = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""), d = await readFile(join(ROOT, p === "/" ? "index.html" : p)); res.writeHead(200, { "Content-Type": TYPES[extname(p)] || "application/octet-stream" }); res.end(d); } catch { res.writeHead(404); res.end(); } });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASIS = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const jsFehler = [], fremd = [];
const SUPER = { rolle: "super_admin" };

async function handy(x = {}) {
  const ctx = await browser.newContext({ viewport: { width: x.b || 360, height: x.h || 640 }, deviceScaleFactor: BILDER ? 2 : 1, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "de-DE", timezoneId: "Europe/Berlin", ...(x.ruhig ? { reducedMotion: "reduce" } : {}) });
  const h = { ctx, dialoge: [], ja: true, konsole: [], netz: [] };
  await ctx.route("**/*", (r) => { const u = r.request().url(); h.netz.push(u + " " + (r.request().postData() || "")); if (!u.startsWith(BASIS)) { fremd.push(u); return r.abort(); } if (x.fehlt && u.includes("/" + x.fehlt)) return r.fulfill({ status: 404, body: "" }); return r.continue(); });
  await ctx.addInitScript(({ ohneWach, ohneGeo }) => {
    try { localStorage.setItem("kompass-startbild-version", "x"); } catch (e) {}
    const G = (window.__G = { horcher: new Map(), n: 0, an: 0, opt: null, wach: 0, wachAn: 0, takte: new Set(), zittern: [], hidden: false });
    const geo = { watchPosition: (gut, bad, opt) => { G.an++; G.opt = opt; G.horcher.set(++G.n, { gut, bad }); return G.n; }, clearWatch: (i) => { G.horcher.delete(i); }, getCurrentPosition: () => { G.einmal = (G.einmal || 0) + 1; } };
    if (ohneGeo) delete Navigator.prototype.geolocation; else Object.defineProperty(Navigator.prototype, "geolocation", { configurable: true, get: () => geo });
    Object.defineProperty(Navigator.prototype, "wakeLock", { configurable: true, get: () => ({ request: async () => { if (ohneWach) throw new Error("nein"); G.wachAn++; G.wach++; const h = []; let frei = false; return { addEventListener: (_, f) => h.push(f), release: async () => { if (frei) return; frei = true; G.wach--; h.forEach((f) => f()); } }; } }) });
    navigator.vibrate = (m) => { G.zittern.push([].concat(m).length); return true; };
    Object.defineProperty(Document.prototype, "hidden", { configurable: true, get: () => G.hidden }); Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: () => (G.hidden ? "hidden" : "visible") });
    const an = window.setInterval, aus = window.clearInterval; window.setInterval = (...a) => { const i = an(...a); G.takte.add(i); return i; }; window.clearInterval = (i) => { G.takte.delete(i); aus(i); };
  }, { ohneWach: !!x.ohneWach, ohneGeo: !!x.ohneGeo });
  const P = (h.page = await ctx.newPage()); P.setDefaultTimeout(8000);
  P.on("pageerror", (e) => jsFehler.push((x.name || "") + " " + e.message));
  P.on("console", (m) => h.konsole.push(m.text()));
  P.on("dialog", (d) => { h.dialoge.push(d.message()); (h.ja ? d.accept() : d.dismiss()).catch(() => {}); });
  h.ev = (f, a) => P.evaluate(f, a);
  h.konto = (k = SUPER) => P.evaluate(({ k, hell, gross, breit }) => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    document.body.classList.toggle("light", hell);
    if (gross && !document.getElementById("gross")) document.head.insertAdjacentHTML("beforeend", '<style id="gross">html{-webkit-text-size-adjust:130%!important;text-size-adjust:130%!important}</style>');
    // Der GitHub-Rechner hat andere, breitere Schriften
    if (breit && !document.getElementById("breit")) document.head.insertAdjacentHTML("beforeend", '<style id="breit">#sfVoll,#sfVoll *:not(svg):not(svg *),#view *{font-family:"DejaVu Sans",Verdana,sans-serif!important}</style>');
    _authUser = { id: k.id || "u-1", email: "muster@example.org" }; _authProfile = { id: k.id || "u-1", name: "Max Muster", rolle: k.rolle || "fahrlehrer", fahrschule_id: k.fs === undefined ? "fs-A" : k.fs, aktiv: k.aktiv !== false, faehrt_selbst: !!k.selbst }; _fsAgg = k.agg ? { fahrschuleId: "fs-A", lehrer: [] } : null;
    const T = (window.__T = window.__T || { zeilen: [], art: "ok", gesendet: [], offen: [] });
    class Abf {
      constructor(t) { this.t = t; this.f = []; this.art = "select"; }
      select() { return this; } order() { return this; } limit() { return this; } in() { return this; } is() { return this; } range() { return this; } eq(k, v) { this.f.push((r) => r[k] === v); return this; }
      update(w) { this.art = "update"; this.d = w; return this; } insert(w) { this.art = "insert"; this.d = w; return this; } upsert(w) { this.art = "upsert"; this.d = w; return this; } delete() { this.art = "delete"; return this; }
      then(a, b) { return this.los().then(a, b); }
      async los() {
        if (this.art !== "select") T.gesendet.push({ t: this.t, art: this.art, d: JSON.parse(JSON.stringify(this.d || null)) });
        if (T.art === "netz") throw new TypeError("Failed to fetch"); if (this.t !== "fs_strecken") return { data: [], error: null };
        const da = T.zeilen.filter((r) => this.f.every((f) => f(r)));
        if (this.art === "update") da.forEach((r) => Object.assign(r, JSON.parse(JSON.stringify(this.d)))); if (this.art === "delete") T.zeilen = T.zeilen.filter((r) => !da.includes(r));
        return { data: JSON.parse(JSON.stringify(da)), error: null };
      }
    }
    getSupa = () => ({ from: (t) => new Abf(t), rpc: async () => ({ data: null, error: null }), auth: { signOut: async () => ({}), getSession: async () => ({ data: { session: null } }) } });
    window.open = (u) => { T.offen.push(u); return null; };
    // Uhr und Fahrt
    window.__t = window.__t || 1.79e12; if (window.SF) SF._uhr = () => window.__t;
    window.__gps = (lat, lon, o = {}) => { for (const g of [...__G.horcher.values()]) g.gut({ coords: { latitude: lat, longitude: lon, accuracy: o.acc == null ? 5 : o.acc, speed: o.v === undefined ? null : o.v }, timestamp: __t + (o.versatz || 0) }); };
    window.__blick = () => { const s = (i) => { const e = document.getElementById(i); return e && !e.hidden ? e.innerText.replace(/\u00a0/g, " ").trim() : ""; }, F = SF._(); return { art: F && F.art, modus: F && F.z && F.z.modus, m: F && F.z ? F.z.m : null, g: s("sfGross"), k: s("sfLeise"), kn: [...document.querySelectorAll("#sfKnoepfe:not([hidden]) button")].map((b) => b.innerText.replace(/\u00a0/g, " ").trim()), titel: /\?$/.test(s("sfGross")) ? s("sfGross") : "", knopf: s("sfMerken"), knopfArt: ((document.getElementById("sfMerken") || {}).className || "").replace("nf-merken", "").trim(), balken: ((document.getElementById("sfLage") || {}).className || "").replace("nf-lage", "").trim(), frage: !!document.querySelector("#sfFrage:not([hidden])"), rest: s("sfRest"), kurs: F && F.sicht ? F.sicht.kurs : null, stufe: F && F.sicht ? F.sicht.stufe : null, schild: !!document.querySelector("#sfSchild:not([hidden])"), offen: SF.offen() }; };
    /* von, bis: Meter; v: m/s; sagt: "echt" (Tempo vom Handy), null (keins), "spaet" (2 s alt); quer: Meter neben der Linie; stehen: Sekunden */
    window.__fahr = (o) => {
      const l = FK.linie(o.punkte || SF._().s.punkte), log = [], v = o.v || 0, n = o.stehen || Math.ceil(Math.abs(o.bis - o.von) / v), dir = o.bis < o.von ? -1 : 1; let r = 7; const zufall = () => { r = (r * 16807) % 2147483647; return r / 2147483647 - 0.5; };
      for (let i = o.stehen ? 1 : 0; i <= n; i++) {
        __t += o.dt || 1000; const m = o.stehen ? o.von : o.von + dir * Math.min(Math.abs(o.bis - o.von), i * v), p = FK.xy(l, m), k = FK.kurs(l, m) * Math.PI / 180, q = o.quer || 0, w = o.rausch || 0;
        const x = p[0] + Math.cos(k) * q + zufall() * w, y = p[1] - Math.sin(k) * q + zufall() * w, a = l.p[0], lat = a[0] + y / 6371008.8 * 180 / Math.PI, lon = a[1] + x / (6371008.8 * Math.cos(a[0] * Math.PI / 180)) * 180 / Math.PI;
        const tempo = o.stehen ? 0 : v; (window.__tempi = window.__tempi || []).push(tempo); const spaet = __tempi[__tempi.length - 3];
        __gps(lat, lon, { v: o.sagt === null ? null : o.sagt === "spaet" ? (spaet == null ? tempo : spaet) : tempo, acc: o.acc, versatz: o.versatz }); log.push(__blick());
      }
      return log;
    };
  }, { k, hell: x.hell !== false, gross: !!x.gross, breit: !!x.breit });
  h.start = async (zeilen = [], o = {}) => {
    await P.goto(BASIS + "index.html", { waitUntil: "load" }); await warte(300); await h.konto(o.konto); await h.ev((z) => { __T.zeilen = z; }, zeilen);
    if (o.nur) return; await h.ev(() => tabGo("strecken")); await warte(120); if (zeilen.length && o.detail !== false) await h.detail(o.id || zeilen[0].id);
  };
  h.detail = async (id) => { await h.ev((id) => routeStreckeDetail(id), id); await warte(60); };
  h.tipp = async (s, ms = 400) => { await P.locator(s).first().tap(); await warte(ms); }; // 400 ms: danach ist die Sperre gegen Doppeltipps vorbei
  h.klick = (s) => h.ev((s) => document.querySelector(s).click(), s);
  h.auf = async () => { await h.klick("#strNachfahren"); await warte(20); };
  h.los = async (m) => { await h.auf(); if (m) await h.ab(m); await h.klick("#sfLos"); await warte(20); };
  h.ab = async (m) => { await h.klick('[data-sfein="1"]'); await h.ev((m) => { const s = document.getElementById("sfSchieber"); s.value = m; s.dispatchEvent(new Event("input")); }, m); };
  h.fahr = (o) => h.ev((o) => __fahr(o), o);
  h.blick = () => h.ev(() => __blick());
  h.uhr = (ms) => h.ev((ms) => { __t += ms; }, ms);
  h.takt = async (ms = 0) => { if (ms) await h.uhr(ms); await warte(1100); return h.blick(); }; // die Anzeige läuft auch ohne neue Messung weiter
  h.text = (s) => h.ev((s) => { const e = document.querySelector(s); return e && !e.hidden ? e.innerText.replace(/\u00a0/g, " ") : ""; }, s);
  h.da = (s) => h.ev((s) => { const e = document.querySelector(s); return !!e && !e.hidden; }, s);
  h.zurueck = async (ms = 450) => { await h.ev(() => history.back()); await warte(ms); };
  h.versteckt = (ja) => h.ev((ja) => { __G.hidden = ja; document.dispatchEvent(new Event("visibilitychange")); }, ja);
  h.geraet = () => h.ev(() => ({ gps: __G.horcher.size, wach: __G.wach, an: __G.an }));
  h.merk = () => h.ev(() => JSON.parse(localStorage.getItem("kompass-strecke-merk-v1") || "null"));
  h.bild = async (n) => { if (BILDER) { await warte(1000); await P.screenshot({ path: join(BILDER, n + ".png") }); } };
  h.zu = () => ctx.close();
  return h;
}
// Nichts abgeschnitten, nichts seitlich rollbar, Tippflächen groß genug. einBild: alles ohne Rollen zu sehen
const masse = (h, einBild) => h.ev((einBild) => {
  const f = [], d = document.getElementById("sfVoll"), B = document.documentElement.clientWidth, H = innerHeight; if (!d || d.hidden) return ["zu"];
  if (d.scrollWidth > B + 1 || document.documentElement.scrollWidth > B + 1) f.push("seitlich " + d.scrollWidth);
  for (const r of d.querySelectorAll(".nf-rumpf,.nf-fahrt")) { if (r.scrollWidth > r.clientWidth + 1) f.push(r.className + " seitlich"); if (einBild && r.scrollHeight > r.clientHeight + 1) f.push(r.className + " rollt um " + (r.scrollHeight - r.clientHeight)); if (r.clientHeight < 90) f.push(r.className + " nur " + r.clientHeight); }
  const roll = (x) => x.closest(".nf-rumpf,.nf-fahrt");
  for (const x of d.querySelectorAll("button,input,.nf-gross,.nf-klar,.nf-klein,.nf-rest b,.nf-gps,.nf-streifen,.nf-titel,.nf-meta,.nf-frage-t,.nf-hinweise p,.nf-nachfrage p")) {
    const r = x.getBoundingClientRect(); if (!r.width || !r.height) continue; const n = (x.id || x.className || x.tagName) + "";
    if (r.left < -0.5 || r.right > B + 0.5) f.push(n + " ragt seitlich"); if (!roll(x) && (r.top < -0.5 || r.bottom > H + 0.5)) f.push(n + " ragt hinaus");
    if (x.scrollWidth > x.clientWidth + 1 && x.tagName !== "INPUT" && getComputedStyle(x).display !== "inline") f.push(n + " Text breiter: " + x.innerText.slice(0, 30)); if (x.tagName === "BUTTON" && x.scrollHeight > x.clientHeight + 1) f.push(n + " Text höher");
    if (x.classList.contains("nf-klar") && x.scrollHeight > x.clientHeight + 2 && !x.dataset.lang) f.push("leise Zeile gekürzt: " + x.innerText.slice(0, 40));
    if ((x.tagName === "BUTTON" || x.tagName === "INPUT") && (r.height < 43.5 || r.width < 43.5)) f.push(`${n} nur ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  for (const x of d.querySelectorAll(".nf-lage,.nf-knoepfe,.nf-unten,.nf-rest")) if (x.scrollHeight > x.clientHeight + 1) f.push(x.className + " Inhalt höher");
  for (const x of d.querySelectorAll(".nf-fuss button")) if (x.getBoundingClientRect().right > B - 10) f.push(x.id + " klebt am Rand");
  for (const x of d.querySelectorAll(".nf-lage")) { const r = x.getBoundingClientRect(); for (const y of x.querySelectorAll(".nf-gross,.nf-klar")) { const q = y.getBoundingClientRect(); if (q.top < r.top - 1 || q.bottom > r.bottom + 1) f.push(y.id + " ragt aus der Zeile"); } }
  // „Hier merken“ ist ganz zu sehen oder ganz weg, nie angeschnitten; ebenso das, was im Stand zu wählen ist
  const mk = document.getElementById("sfMerken"), frage = d.querySelector("#sfFrage:not([hidden])"); if (mk && !frage) { const r = mk.getBoundingClientRect(); if (r.height && (r.bottom > H + 0.5 || r.top < 0)) f.push("Hier merken angeschnitten"); if (!r.height && !d.querySelector("#sfKnoepfe:not([hidden]) button")) f.push("Hier merken fehlt");
    for (const x of d.querySelectorAll("#sfKnoepfe:not([hidden]) button")) { const q = x.getBoundingClientRect(); if (q.bottom > H + 0.5 || (r.height && q.bottom > r.top + 0.5)) f.push("verdeckt: " + x.innerText); } }
  const k = document.getElementById("sfKarte"); if (k && k.clientHeight < 120) f.push("Karte nur " + k.clientHeight); if (k && k.firstChild && !/^M/.test(document.getElementById("sfVor").getAttribute("d"))) f.push("Karte leer");
  return f;
}, !!einBild);
const punkte = (s) => s.punkte;

/* ===== F1 Wer sieht was ===== */
await teil("F1", async () => {
  const h = await handy({ name: "F1" }), eigen = RUNDE(), fremde = strecke("fremd", [[0, 0], [0, 900]], [], { verfasser_id: "u-9" }); await h.start([eigen, fremde], { konto: {} });
  const seite = async (k, frei, id) => { await h.konto(k); await h.ev((f) => { SF.FREI = f; }, frei); await h.detail(id); const da = await h.da("#strNachfahren"); let merken = null; if (da) { await h.los(); merken = await h.da("#sfMerken"); await h.ev(() => SF.vergessen()); } return [da, merken, await h.ev(() => SF.darf())]; };
  const ROLLEN = [["Super-Admin", SUPER, 1, 1, 1], ["Fahrlehrer", {}, 0, 1, 0], ["Leitung fährt selbst", { rolle: "fahrschule_admin", selbst: true }, 0, 1, 0], ["Leitung", { rolle: "fahrschule_admin" }, 0, 0, 0], ["Leitung in der Gesamtansicht", { rolle: "fahrschule_admin", selbst: true, agg: true }, 0, 0, 0], ["Büro", { rolle: "buero" }, 0, 0, 0],
    ["Super-Admin in der Gesamtansicht", { rolle: "super_admin", agg: true }, 0, 0, 0], ["Super-Admin ohne Fahrschule", { rolle: "super_admin", fs: null }, 0, 0, 0], ["Gesperrt", { aktiv: false }, 0, 0, 0], ["Entfernt", { rolle: "entfernt" }, 0, 0, 0], ["Schüler", { rolle: "schueler" }, 0, 0, 0], ["Unbekannte Rolle", { rolle: "x" }, 0, 0, 0]];
  for (const [n, k, zu, frei, alles] of ROLLEN) {
    const a = await seite(k, false, "runde"), b = await seite(k, true, "runde"), c = await seite(k, true, "fremd");
    ok(`F1 ${n}: Nachfahren ${zu ? "ja" : "nein"}, nach der Freigabe ${frei ? "ja" : "nein"}`, a[0] === !!zu && a[2] === !!zu && b[0] === !!frei && c[0] === !!frei, [a, b, c]);
    if (frei) ok(`F1 ${n}: „Hier merken“ ${alles ? "überall" : "nur bei der eigenen Strecke"}`, b[1] === true && c[1] === !!alles, [b, c]);
  }
  await h.konto({}); await h.ev(() => { SF.FREI = false; }); await h.detail("runde"); const gesperrt = await h.ev(() => document.getElementById("view").innerHTML);
  ok("F1 ohne Freigabe startet auch kein direkter Aufruf", (await h.ev(() => SF.start(STR.liste_()[0]))) === false && !(await h.ev(() => SF.offen())));
  await h.ev(() => { window.__SF = window.SF; delete window.SF; }); await h.detail("runde"); const ohne = await h.ev(() => document.getElementById("view").innerHTML); await h.ev(() => { window.SF = window.__SF; });
  ok("F1 ohne Freigabe ist das Detail Zeichen für Zeichen wie ohne die neue Datei", gesperrt === ohne && !/achfahren/.test(ohne) && /class="str-maps" id="strMaps"/.test(ohne));
  await h.konto(); await h.detail("runde"); ok("F1 Super-Admin: Nachfahren ist der Hauptknopf, Google Maps der zweite", await h.ev(() => document.getElementById("strNachfahren").className === "str-maps" && document.getElementById("strMaps").className === "str-zweit" && document.getElementById("strNachfahren").getBoundingClientRect().height >= 48));
  { const S = [[360, 640, 1], [412, 915, 1]]; const l = strecke("hoch", [[0, 0], [0, 900], [300, 900], [300, -400]], [["stopp", 0, 400]], { name: "Prüfungsrunde Musterstadt Nord über Ring und Bahnhof" }); await h.ev((z) => { __T.zeilen.push(z); return STR.laden(true); }, l); for (const [b, hh] of S) { await h.page.setViewportSize({ width: b, height: hh }); await h.detail("hoch"); const m = await h.ev(() => { document.getElementById("view").scrollTop = 0; const r = document.getElementById("strNachfahren").getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.bottom - 6); return { unten: r.bottom, da: !!e && !!e.closest("#strNachfahren"), bild: document.querySelector(".str-nf svg").getBoundingClientRect().height }; }); ok(`F1 ${b}x${hh}, langer Name: „Nachfahren“ ohne Rollen zu sehen`, m.da && m.bild >= 150, m); await h.bild(`detail-lang-${b}`); } await h.page.setViewportSize({ width: 360, height: 640 }); await h.ev(() => { SF.darf = ((d) => () => false)(window.__darf = SF.darf); }); await h.detail("hoch"); ok("F1 ohne Nachfahren bleibt die Karte so hoch wie bisher", await h.ev(() => !document.querySelector(".str-nf") && document.querySelector(".str-feld svg").getBoundingClientRect().height > 280)); await h.ev(() => { SF.darf = window.__darf; }); await h.detail("runde"); }
  await h.bild("detail"); await h.klick("#strMaps"); ok("F1 Google Maps öffnet wie bisher", (await h.ev(() => __T.offen.pop())) === SK.googleMapsUrl(eigen.punkte, 8)); await h.zu();
});

/* ===== F2 Startseite ===== */
await teil("F2", async () => {
  const lang = "Musterstrecke mit einem sehr langen Namen <img src=x onerror=window.__boese=1>";
  const s = strecke("f2", [[0, 0], [0, 5000], [3000, 5000]], [["stopp", 0, 500], ["baustelle", 0, 4100, { bis: "2027-01-31" }], ["baustelle", 0, 4500, { bis: "2025-01-31" }], ["baustelle", 300, 5000], ["notiz", 600, 5000, { notiz: "<img src=x onerror=window.__boese=1>" }]], { name: lang });
  const h = await handy({ name: "F2" }); await h.start([s, GERADE()]); await h.auf(); const t = (await h.text("#sfVoll")).replace(/\u00a0/g, " ");
  for (const x of ["Nachfahren", lang, "8,0 km, 5 Markierungen", "Wo steigst du ein?", "Am Anfang", "Unterwegs", "Zum Einstieg mit Google Maps", "Die Linie kann etwas nach dem echten Start beginnen.", "Schilder und Hinweise zeigen", "Aus lassen, wenn der Schüler selbst erkennen soll, was kommt.", "Baustelle bei km 4,1, eingetragen bis 31.01.2027", "Baustelle bei km 5,3 eingetragen", "Handy in die Halterung. Unterwegs tippt nur der Beifahrer. Fährst du allein, tippe nur im Stand.", "Die App kennt nur diese Linie, keine Straßen und keine Sperrungen. Schilder und Verkehr gehen immer vor.", "Dein Standort bleibt im Handy und wird nicht gespeichert.", "Vorschau", "Losfahren"]) ok(`F2 Text: ${x.slice(0, 60)}`, t.includes(x), t.slice(0, 300));
  ok("F2 abgelaufene Baustelle steht nicht da", !t.includes("km 4,5") && (t.match(/Baustelle bei km/g) || []).length === 2);
  ok("F2 Einstieg: Am Anfang ist vorgewählt, kein Schieber", await h.ev(() => document.querySelector('[data-sfein="0"]').getAttribute("aria-pressed") === "true" && !document.getElementById("sfSchieber")));
  ok("F2 Schalter „Schilder“ ist zuerst aus", (await h.ev(() => document.getElementById("sfSchilder").getAttribute("aria-checked"))) === "false");
  ok("F2 noch kein Standort, kein Google, kein Wachhalten", (await h.geraet()).an === 0 && (await h.ev(() => __T.offen.length)) === 0 && (await h.geraet()).wach === 0);
  await h.klick("#sfHin"); ok("F2 Google bekommt nur das Ziel", /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=50%2C9&travelmode=driving$/.test(await h.ev(() => __T.offen.pop())));
  await h.ab(3200); ok("F2 Unterwegs: Text und Ziel folgen dem Schieber", (await h.text("#sfAb")) === "bei km 3,2"); await h.klick("#sfHin"); { const u = await h.ev(() => __T.offen.pop()), p = ort(0, 3200); ok("F2 Ziel ist die gewählte Stelle", u.includes(`destination=${p[0]}%2C${p[1]}&`) && !/origin/.test(u), u); }
  ok("F2 der Schieber endet 100 m vor dem Ende", await h.ev(() => { const m = +document.getElementById("sfSchieber").max, l = SF._().l.laenge; return m <= l - 100 && m > l - 115; }));
  ok("F2 Sperre und Kopf dahinter sind stumm", await h.ev(() => document.getElementById("view").inert && document.getElementById("tabbar").inert)); await h.klick("#sfX"); ok("F2 ✕ schließt, dahinter geht wieder alles", !(await h.ev(() => SF.offen())) && !(await h.ev(() => document.getElementById("view").inert)));
  await h.auf(); ok("F2 jedes Öffnen beginnt wieder am Anfang, Schilder aus", await h.ev(() => !document.getElementById("sfSchieber") && document.getElementById("sfSchilder").getAttribute("aria-checked") === "false")); await h.klick("#sfX");
  await h.detail("gerade"); await h.auf(); const o = await h.text("#sfVoll"); ok("F2 ohne Schilder: Text, kein Schalter", o.includes("3,0 km, noch keine Markierungen") && !o.includes("Schilder und Hinweise") && !o.includes("Baustelle")); ok("F2 der Satz zum Beifahrer steht immer da", o.includes("Unterwegs tippt nur der Beifahrer.")); await h.klick("#sfLos");
  const g = await h.ev(() => ({ n: __G.horcher.size, o: __G.opt })); ok("F2 erst „Losfahren“ fragt nach dem Standort, mit den richtigen Angaben", g.n === 1 && g.o.enableHighAccuracy === true && g.o.maximumAge === 0 && g.o.timeout === 20000, g);
  ok("F2 Name und Notiz sind nur Text", !(await h.ev(() => window.__boese))); await h.zu();
  const k = await handy({ name: "F2 kurz" }); await k.start([strecke("kurz", [[0, 0], [0, 160]])]); await k.auf(); ok("F2 ganz kurze Strecke: keine Wahl des Einstiegs", !(await k.da("[data-sfein]")) && !(await masse(k)).length); await k.zu();
  const q = await handy({ name: "F2 ohne Standort", ohneGeo: true }); await q.start([GERADE()]); await q.los(); ok("F2 Handy ohne Standort: Knopf sagt es, nichts läuft", (await q.text("#sfLos")) === "Kein Standort" && (await q.ev(() => SF._().art)) === "start"); await q.zu();
});

/* ===== F3 Größen ===== */
await teil("F3", async () => {
  const s = Object.assign(RUNDE(), { name: "Musterrunde durch das große Industriegebiet und zurück" }), B = BLOCK([["vorfahrt_achten", 0, 280, { notiz: "Hier steht das Schild hinter einem Baum, also sehr früh langsam werden und in beide Richtungen schauen, bitte." }]]);
  const GR = [[320, 568, {}], [360, 640, {}], [360, 640, { hell: false }], [360, 640, { gross: 1 }], [360, 640, { breit: 1 }], [360, 640, { gross: 1, breit: 1 }], [412, 915, {}], [412, 915, { breit: 1, hell: false }], [740, 360, {}], [640, 360, { hell: false }], [640, 360, { gross: 1, breit: 1 }], [320, 568, { gross: 1, breit: 1 }], [800, 1100, {}]];
  for (const [b, hoch, art] of GR) {
    const n = `${b}x${hoch}${art.hell === false ? " dunkel" : ""}${art.gross ? " groß" : ""}${art.breit ? " breit" : ""}`, bn = n.replace(/ /g, "-").replace("ß", "ss"), h = await handy({ name: "F3 " + n, b, h: hoch, ...art, ohneWach: true }), f = []; const pruef = async (wo, ein) => { const x = await masse(h, ein); if (x.length) f.push(wo + ": " + x.join(", ")); };
    const einBild = hoch >= 600 && !art.gross; await h.start([s, B]); await h.auf(); await pruef("Start"); await h.bild(`start-${bn}`); if (b > hoch) { const w = await h.ev(() => { const g = (x) => document.querySelector(x).getBoundingClientRect(), fuss = g(".nf-fuss").top; return { wahl: g('[data-sfein="1"]').bottom <= fuss, neben: g("#sfBild").right <= g("#sfWo").left, bild: g("#sfBild").bottom - fuss }; }); if (!w.wahl || !w.neben) f.push("Quer: Bild links, Frage rechts, ohne Rollen " + JSON.stringify(w)); } await h.ab(3200); await h.klick("#sfSchilder"); await pruef("Unterwegs"); await h.ev(() => { document.querySelector(".nf-rumpf").scrollTop = 1e5; }); await h.bild(`start2-${bn}`);
    await h.klick('[data-sfein="0"]'); await h.klick("#sfLos"); await warte(20); await pruef("Sucht GPS", einBild); await h.fahr({ von: 700, stehen: 6, quer: 700, acc: 12 }); await pruef("Fahr zum Einstieg", einBild); await h.bild(`fern-${bn}`); await h.uhr(61000); await warte(1100); await pruef("Kein GPS", einBild); await h.bild(`keingps-${bn}`);
    await h.uhr(60000); await h.fahr({ von: 0, bis: 290, v: 13.9 }); await pruef("Schild", einBild); await h.bild(`schild-${bn}`); await h.fahr({ von: 300, bis: 640, v: 13.9 }); await h.klick("#sfMerken"); await pruef("Gemerkt", einBild); await h.bild(`gemerkt-${bn}`); await h.fahr({ von: 650, bis: 1500, v: 13.9 }); await h.bild(`fahrt-${bn}`); await h.fahr({ von: 1500, bis: 1900, v: 10, quer: -150 }); await h.fahr({ von: 1900, stehen: 6, quer: -150 }); await pruef("Neben im Stand"); await h.bild(`neben-${bn}`); await h.klick("#sfMerken"); await pruef("Nicht gemerkt"); await h.bild(`nichtgemerkt-${bn}`);
    await h.klick("#sfX"); await pruef("Nachfrage"); await h.bild(`frage-${bn}`); await warte(420); await h.tipp("#sfEnde"); await pruef("Danach", einBild); await h.bild(`danach-${bn}`); await h.klick("#sfSpaeter"); ok(`F3 ${n}: gemerkte Stellen im Detail`, /1 gemerkte Stelle ohne Schild/.test(await h.text("#view")) && (await h.ev(() => ["strGemSchild", "strGemWeg"].every((i) => { const r = document.getElementById(i).getBoundingClientRect(); return r.height >= 44 && r.right <= document.documentElement.clientWidth; })))); if (b === 360 || b === 320) await h.ev(() => document.getElementById("strNachfahren").scrollIntoView({ block: "start" })), await h.bild(`detail-${bn}`);
    await h.detail("block"); await h.los(); await h.fahr({ von: 0, bis: 200, v: 10 }); await h.uhr(70000); await h.fahr({ von: 200, stehen: 5 }); await pruef("Wo bist du?"); if (!/Wo bist du/.test(await h.text("#sfGross"))) f.push("Wo bist du fehlt"); await h.bild(`wo-${bn}`); await h.ev(() => SF.vergessen()); await h.los(650); await h.fahr({ von: 100, stehen: 6 }); await pruef("Hier einsteigen?"); if ((await h.blick()).kn.length !== 3) f.push("Wahl beim Einsteigen fehlt"); await h.bild(`einsteigen-${bn}`); await h.ev(() => SF.vergessen());
    await h.auf(); await h.klick("#sfVorschau"); await warte(100); await h.ev(() => { for (let i = 0; i < 6; i++) document.getElementById("sfTempo").click(); }); await warte(1200); await pruef("Vorschau", einBild && b >= 360); await h.bild(`vorschau-${bn}`);
    ok(`F3 ${n}`, !f.length, f); await h.zu();
  }
});

/* ===== F4 Ganze Fahrt ===== */
await teil("F4", async () => {
  const s = GERADE([["stopp", 0, 1200, { notiz: "Haltelinie schlecht zu sehen" }], ["notiz", 0, 2000, { notiz: "Eng" }]]), h = await handy({ name: "F4" }); await h.start([s, BLOCK()]); s.markierungen[0].m = 0; await h.ev(() => { STR.liste_()[0].markierungen[0].m = 0; }); await h.auf(); await h.klick("#sfSchilder"); await h.klick("#sfLos"); let b = await h.blick();
  ok("F4 vor der ersten Messung: Position wird gesucht", b.g === "Position wird gesucht" && b.k === "Die Anzeige wartet.", b);
  let L = await h.fahr({ von: 0, bis: 300, v: 14, quer: 1500 }); b = L.at(-1); ok("F4 weit weg: Fahr zum Einstieg, Luftlinie, in Fahrt kein Knopf", b.g === "Fahr zum Einstieg" && b.k === "Luftlinie 1,5 km" && L.every((x) => !x.kn.length), b);
  L = await h.fahr({ von: 300, stehen: 6, quer: 1500 }); ok("F4 dort im Stand: „Mit Google Maps“", L.at(-1).kn.join() === "Mit Google Maps" && !L[0].kn.length, L.at(-1)); await h.klick("#sfKnoepfe button"); ok("F4 Google führt nur zum Einstieg", (await h.ev(() => __T.offen.pop())) === "https://www.google.com/maps/dir/?api=1&destination=50%2C9&travelmode=driving");
  await h.uhr(30000); L = await h.fahr({ von: 0, stehen: 3, quer: 100 }); ok("F4 nah dran: Gleich geht es los", L.at(-1).g === "Gleich geht es los" && L.at(-1).k === "Fahr auf der Linie in Pfeilrichtung.", L.at(-1));
  await h.uhr(20000); L = await h.fahr({ von: 0, bis: 1080, v: 14 }); b = L.at(-1); ok("F4 auf der Linie, Schilder an: „Stopp in 120 m“ trotz falsch gespeichertem Meter", b.modus === "auf" && b.g === "Stopp in 120 m" && b.k === "Haltelinie schlecht zu sehen" && b.schild, b);
  ok("F4 Gerade: die Karte dreht sich nie", new Set(L.filter((x) => x.modus === "auf").map((x) => x.kurs)).size === 1); L = await h.fahr({ von: 1080, bis: 1178, v: 7 }); ok("F4 kurz davor: „Stopp gleich“", L.at(-1).g === "Stopp gleich", L.at(-1)); L = await h.fahr({ von: 1180, bis: 1400, v: 14 }); ok("F4 danach das nächste: Notiz mit Text", L.at(-1).g === "Notiz in 600 m" && L.at(-1).k === "Eng", L.at(-1)); ok("F4 Rest-Kilometer", L.at(-1).rest === "noch 1,6 km", L.at(-1).rest);
  L = await h.fahr({ von: 1400, bis: 1800, v: 14, quer: 120 }); b = L.at(-1); ok("F4 daneben: gelber Balken, „Hier merken“ nur als Umriss; auf der Linie beides nicht", b.balken === "gelb" && b.knopfArt === "leer" && L[0].balken === "" && L[0].knopfArt === "", [L[0], b]); ok("F4 daneben: Neben der Strecke, in Fahrt kein Knopf", b.g === "Neben der Strecke" && b.k === "Fahr in Ruhe weiter. Auf der Linie geht es weiter." && L.every((x) => !x.kn.length), b);
  L = await h.fahr({ von: 1800, stehen: 6, quer: 120 }); ok("F4 daneben im Stand: zurück mit Google", L.at(-1).kn.join() === "Zurück zur Strecke mit Google Maps"); { const m = L.at(-1).m; await h.klick("#sfKnoepfe button"); const u = await h.ev(() => __T.offen.pop()), z = ort(0, m + 500); ok("F4 Ziel 500 m weiter auf der Linie", u.includes(`destination=${z[0]}%2C`), [u, z]); }
  L = await h.fahr({ von: 1800, bis: 2100, v: 14 }); ok("F4 zurück auf der Linie geht es von selbst weiter", L.at(-1).modus === "auf" && Math.abs(L.at(-1).m - 2100) < 30 && L.at(-1).g === "Auf der Strecke" && L.at(-1).k === "", L.at(-1));
  b = await h.takt(15500); ok("F4 15 s ohne Messung: Position wird gesucht", b.g === "Position wird gesucht" && (await h.text("#sfGps")) === "Kein GPS", b); b = await h.takt(46000); ok("F4 60 s: Kein GPS, kein Knopf", b.g === "Kein GPS" && b.k === "Ist der Standort am Handy an?" && !b.kn.length && b.balken === "gelb" && b.knopfArt === "leer", b);
  await h.ev(() => [...__G.horcher.values()].forEach((g) => g.bad({ code: 1 }))); b = await h.blick(); ok("F4 Standort verboten", b.g === "Standort nicht erlaubt" && b.k === "Bitte in den Handy-Einstellungen erlauben." && b.balken === "rot" && b.knopfArt === "leer" && (await h.geraet()).gps === 0, b); await h.versteckt(true); await h.versteckt(false); ok("F4 nach den Einstellungen wird neu gefragt", (await h.geraet()).gps === 1);
  await h.fahr({ von: 2150, bis: 2600, v: 14 }); L = await h.fahr({ von: 2600, bis: 1900, v: 14 }); b = L.at(-1); ok("F4 umgedreht: Andere Richtung als die Strecke", b.g === "Andere Richtung als die Strecke" && b.k === "Fahr in Ruhe weiter. Dreh nur um, wo es erlaubt ist." && b.balken === "gelb", b);
  L = await h.fahr({ von: 1900, bis: 2990, v: 14 }); b = L.at(-1); ok("F4 am Ende: Geschafft", b.g === "Geschafft" && b.k === "Die Linie endet hier." && b.rest === "Ende der Linie", b); await h.fahr({ von: 2995, stehen: 5 }); ok("F4 im Stand danach: Danach-Seite, GPS aus", /Geschafft\s+3,0 von 3,0 km gefahren/.test(await h.text("#sfVoll")) && (await h.text("#sfSpaeter")) === "Fertig" && (await h.geraet()).gps === 0 && (await h.geraet()).wach === 0, await h.text("#sfVoll")); await h.klick("#sfSpaeter");
  // Hier einsteigen, doppelte Vorbeifahrt
  await h.detail("block"); await h.los(650); await h.uhr(60000); L = await h.fahr({ von: 100, stehen: 6 }); b = L.at(-1); ok("F4 andere Stelle, zweimal vorbei: große Frage, Luftlinie klein, zwei Stellen zur Wahl", b.g === "Hier einsteigen?" && b.k === "Luftlinie 350 m zum gewählten Einstieg" && b.kn.join("|") === "bei km 0,1|bei km 1,3|Mit Google Maps" && !L[0].kn.length && L[0].g === "Fahr zum Einstieg", b);
  await h.klick('[data-sfk="1"]'); await h.uhr(1000); L = await h.fahr({ von: 1300, bis: 1700, v: 10 }); ok("F4 gewählt und losgefahren: Auf der Strecke, richtige Runde", L.at(-1).g === "Auf der Strecke" && Math.abs(L.at(-1).m - 1700) < 30 && L.every((x) => !x.kn.length), L.at(-1));
  // Rundkurs, Stand am gewählten Start: Das Ende der Linie liegt am selben Ort
  await h.ev(() => SF.vergessen()); await h.ev((z) => { __T.zeilen.push(z); return STR.laden(true); }, strecke("rund", [[0, 0], [0, 500], [500, 500], [500, 0], [0, 0]])); await h.detail("rund"); await h.los(); { const R = await h.fahr({ von: 0, stehen: 8 }); ok("F4 Stand am gewählten Start eines Rundkurses: kein „Hier einsteigen“", R.at(-1).g === "Gleich geht es los" && R.every((x) => !x.kn.length), R.at(-1)); const Q = await h.fahr({ von: 0, bis: 600, v: 10 }); ok("F4 und es geht am Anfang los", Q.at(-1).modus === "auf" && Math.abs(Q.at(-1).m - 600) < 30, Q.at(-1)); }
  // Richtungswinkel: keiner näher als 15 m an einer Ecke
  await h.ev(() => SF.vergessen()); await h.detail("block"); await h.los(); { let schief = 0, n = 0; for (let m = 0; m < 1200; m += 100) { await h.fahr({ von: m, bis: m + 90, v: 10 }); const x = await h.ev(() => { const l = SF._().l, c = l.xy.filter((_, i) => i && i < l.xy.length - 1 && Math.abs(((FK.kurs(l, l.c[i], 5, 0) - FK.kurs(l, l.c[i], 0, 5) + 540) % 360) - 180) > 30); return [...document.querySelectorAll("#sfPfeile path")].map((p) => { const [, a, b] = /translate\((\S+) (\S+)\)/.exec(p.getAttribute("transform")); return Math.min(...c.map((q) => Math.hypot(q[0] - a, q[1] + +b))); }); }); n += x.length; schief += x.filter((d) => d < 14.5).length; } ok("F4 kein Richtungswinkel an einer Ecke", n > 20 && !schief, [n, schief]); }
  // Zwei nahe Stellen mit gleichem gerundeten Kilometer: zwei Nachkommastellen
  await h.ev(() => SF.vergessen()); await h.ev((z) => { __T.zeilen.push(z); return STR.laden(true); }, strecke("eng", [[0, -60], [0, 20], [25, 20], [25, 0], [2, 0], [2, 900]])); await h.detail("eng"); await h.los(900); { const R = (await h.fahr({ von: 60, stehen: 6 })).at(-1); ok("F4 gleich gerundet: zwei Nachkommastellen", R.kn.length >= 3 && R.kn.slice(0, 2).every((x) => /^bei km \d,\d\d$/.test(x)) && R.kn[0] !== R.kn[1], R); }
  // Karte dreht über Norden ohne Rundumdrehung
  { const k = L.map((x) => x.kurs); let max = 0; for (let i = 1; i < k.length; i++) max = Math.max(max, Math.abs(k[i] - k[i - 1])); ok("F4 je Drehung höchstens ein halber Kreis", max <= 180 && max >= 25, max); } await h.ev(() => SF.vergessen());
  const nord = strecke("nord", [[0, 0], [-300, 300], [0, 600], [-300, 900]]), bogen = strecke("bogen", Array.from({ length: 40 }, (_, i) => { const w = i / 39 * 0.38; return [1500 * (1 - Math.cos(w)), 1500 * Math.sin(w)]; }), [], { roh: true }); await h.ev((z) => { __T.zeilen = z; return STR.laden(true); }, [nord, bogen]);
  await h.detail("nord"); await h.los(); L = (await h.fahr({ von: 0, bis: 1200, v: 10 })).filter((x) => x.modus === "auf"); { const k = [...new Set(L.map((x) => Math.round(x.kurs)))]; ok("F4 über Norden: von 315 auf 45 Grad über den kurzen Weg", k.length >= 3 && k.every((x, i) => !i || Math.abs(x - k[i - 1]) <= 100), k); } ok("F4 die Fahrtrichtung zeigt nach oben", await h.ev(() => Math.abs((((SF._().sicht.kurs - 315) % 360) + 360) % 360) < 26), L.at(-1).kurs); await h.ev(() => SF.vergessen());
  await h.detail("bogen"); await h.los(); L = (await h.fahr({ von: 0, bis: 520, v: 12 })).filter((x) => x.modus === "auf"); ok("F4 leicht gebogene Straße (unter 25 Grad): dreht nicht", L.length > 20 && new Set(L.map((x) => x.kurs)).size === 1, [...new Set(L.map((x) => x.kurs))]); await h.ev(() => SF.vergessen());
  // Aufgenommene Gerade: GPS wandert 2 m, zwei Halte mit kleinem Knäuel
  { let r = 11; const z = () => { r = (r * 16807) % 2147483647; return (r / 2147483647 - 0.5) * 4; }, p = []; for (let y = 0; y <= 1200; y += 12) { p.push([z(), y]); if (y === 360 || y === 804) for (let i = 0; i < 6; i++) p.push([z(), y + z()]); }
    await h.ev((z) => { __T.zeilen.push(z); return STR.laden(true); }, strecke("halte", p, [], { roh: true })); await h.detail("halte"); await h.los(); L = (await h.fahr({ von: 0, bis: 1100, v: 12 })).filter((x) => x.modus === "auf"); ok("F4 aufgenommene Gerade mit Halten: dreht nicht", L.length > 60 && new Set(L.map((x) => x.kurs)).size === 1, [...new Set(L.map((x) => Math.round(x.kurs)))]); await h.ev(() => SF.vergessen()); }
  // Uhr zurückgestellt
  await h.detail("nord"); await h.los(); await h.fahr({ von: 0, bis: 200, v: 10 }); await h.uhr(-60000); await h.takt(); L = await h.fahr({ von: 210, bis: 330, v: 10 }); ok("F4 Uhr 60 s zurück: die Anzeige geht weiter", L.at(-1).modus === "auf" && Math.abs(L.at(-1).m - 330) < 40, L.at(-1)); await h.zu();
});

/* ===== FP Nach einer langen Messpause: Wo bist du? (Entscheidung des Leads zu C1) ===== */
await teil("FP", async () => {
  const h = await handy({ name: "FP" }); await h.start([BLOCK(), GERADE(), WENDEN()]); await h.los(); await h.fahr({ von: 0, bis: 200, v: 10 }); await h.uhr(40000); let L = await h.fahr({ von: 200, stehen: 8 }); ok("FP Pause unter 60 s: keine Frage", L.every((x) => !x.kn.length), L.at(-1));
  await h.fahr({ von: 200, bis: 400, v: 10 }); await h.uhr(100000); L = await h.fahr({ von: 1500, bis: 1600, v: 10 }); ok("FP nach 100 s Pause: in Fahrt keine Frage", L.every((x) => !x.kn.length && !x.titel), L.at(-1));
  L = await h.fahr({ von: 1600, stehen: 6 }); let b = L.at(-1); ok("FP im Stand: „Wo bist du?“ mit beiden Runden", b.g === "Wo bist du?" && b.k === "Auf der Strecke" && b.kn.join("|") === "bei km 0,4|bei km 1,6", b);
  L = await h.fahr({ von: 1600, bis: 1650, v: 10 }); ok("FP beim Anfahren weg, ohne Antwort geht es weiter", !L.at(-1).kn.length && L.at(-1).modus === "auf", L.at(-1)); await h.fahr({ von: 1660, bis: 1700, v: 10 }); L = await h.fahr({ von: 1700, stehen: 6 }); ok("FP im nächsten Stand wieder da", L.at(-1).titel === "Wo bist du?", L.at(-1));
  await h.klick('[data-sfk="1"]'); await h.uhr(1000); L = await h.fahr({ von: 1700, bis: 1800, v: 10 }); ok("FP gewählt: richtige Runde", L.at(-1).modus === "auf" && Math.abs(L.at(-1).m - 1800) < 30, L.at(-1)); L = await h.fahr({ von: 1800, stehen: 6 }); ok("FP danach keine Frage mehr", !L.at(-1).kn.length && !L.at(-1).titel); L = await h.fahr({ von: 1800, bis: 2395, v: 10 }); ok("FP und kommt am Ende an", L.at(-1).modus === "ziel", L.at(-1)); await h.ev(() => SF.vergessen());
  await h.detail("gerade"); await h.los(); await h.fahr({ von: 0, bis: 500, v: 14 }); await h.uhr(100000); L = await h.fahr({ von: 900, stehen: 8 }); ok("FP nur eine Stelle möglich: keine Frage", L.every((x) => x.titel !== "Wo bist du?"), L.at(-1)); await h.ev(() => SF.vergessen());
  await h.detail("wenden"); await h.los(); await h.fahr({ von: 0, bis: 300, v: 10 }); await h.uhr(70000); await h.fahr({ von: 310, bis: 420, v: 10 }); L = await h.fahr({ von: 420, stehen: 6 }); ok("FP Hin- und Rückweg nebeneinander: Die Gegenrichtung zählt nicht, keine Frage", !L.at(-1).titel, L.at(-1)); await h.zu();
});

/* ===== F5 Hier merken ===== */
await teil("F5", async () => {
  const h = await handy({ name: "F5" }), z = ZWEI(), bl = BLOCK([["stopp", 0, 150]]); await h.start([z, bl, strecke("weit", [[0, 0], [0, 1000]], [["ampel", 60, 500]]), strecke("voll", [[0, 0], [0, 1000]], Array.from({ length: 199 }, (_, i) => ["ampel", 0, i * 5]))]); await h.los();
  const merken = async () => { await h.klick("#sfMerken"); const b = await h.blick(); return b.knopf + (b.k && b.knopfArt === "nein" ? ". " + b.k : ""); }, zit = () => h.ev(() => __G.zittern.pop());
  ok("F5 vor der ersten Position: nicht gemerkt, dreimal kurz", (await merken()) === "Nicht gemerkt. Das geht nur mit GPS und auf der Strecke." && (await zit()) === 5 && !(await h.merk()));
  await h.fahr({ von: 0, bis: 120, v: 10 }); ok("F5 gemerkt, einmal kurz", (await merken()) === "Gemerkt (1)" && (await zit()) === 1); ok("F5 Doppeltipp: schon gemerkt", (await merken()) === "Schon gemerkt (1)"); { const b = await h.blick(); ok("F5 die Antwort steht am Knopf, mit Haken, oben nichts", b.knopfArt === "ja" && b.k === "" && (await h.da("#sfMerken svg")) && (await h.text("#sfHoer")) === "Schon gemerkt (1)", b); } await h.fahr({ von: 130, bis: 400, v: 10 }); await merken(); await h.fahr({ von: 410, bis: 700, v: 10 });
  await h.uhr(4000); ok("F5 letzte Messung 4 s alt: nicht gemerkt", /^Nicht gemerkt\. Das geht nur/.test(await merken())); await h.uhr(-2000); ok("F5 2 s alt: gemerkt", (await merken()) === "Gemerkt (3)"); const m = (await h.merk())["u-1/fs-A"].zwei; ok("F5 gespeichert sind nur Meter", m.length === 3 && [120, 400, 700].every((x, i) => Math.abs(m[i] - x) <= 25) && JSON.stringify(await h.merk()) === JSON.stringify({ "u-1/fs-A": { zwei: m } }), await h.merk());
  await warte(2800); ok("F5 der Knopf heißt danach von selbst wieder „Hier merken“", (await h.blick()).knopf === "Hier merken" && (await h.blick()).k === "");
  await h.fahr({ von: 700, bis: 900, v: 10, quer: 150 }); ok("F5 neben der Strecke: nicht gemerkt", /^Nicht gemerkt\. Das geht nur/.test(await merken())); await h.fahr({ von: 700, bis: 850, v: 10 });
  await h.ev(() => { const a = Storage.prototype.setItem; window.__a = a; Storage.prototype.setItem = function (k, v) { if (/merk/.test(k)) throw new DOMException("voll", "QuotaExceededError"); return a.call(this, k, v); }; }); ok("F5 Speicher voll", (await merken()) === "Nicht gemerkt. Der Speicher im Handy ist voll." && (await h.merk())["u-1/fs-A"].zwei.length === 3); await h.ev(() => { Storage.prototype.setItem = window.__a; });
  // Danach, App-Neustart, anderes Konto
  await h.fahr({ von: 850, stehen: 5 }); await h.klick("#sfX"); await warte(420); await h.tipp("#sfEnde"); ok("F5 Danach-Seite", /Beendet\s+0,9 von 1,0 km gefahren\s+3 Stellen gemerkt\. Wähle jetzt im Stand die Schilder\./.test(await h.text("#sfVoll")), await h.text("#sfVoll")); await h.klick("#sfSpaeter");
  await h.start([z, bl]); ok("F5 nach dem Neustart noch da", /3 gemerkte Stellen ohne Schild/.test(await h.text("#view"))); await h.konto({ rolle: "super_admin", id: "u-2" }); await h.ev(() => STR.laden(true)); await h.detail("zwei"); ok("F5 anderes Konto sieht nichts davon", !/gemerkte/.test(await h.text("#view"))); await h.konto(); await h.ev(() => STR.laden(true)); await h.detail("zwei");
  // Schilder wählen und speichern
  const wahl = async (i, typ) => { await h.ev((i) => document.querySelector(`[data-ssmk="${i}"]`).click(), i); await h.ev((t) => document.querySelector(`[data-swk="${t}"]`).click(), typ); await h.ev(() => document.getElementById("swOk").click()); };
  await h.klick("#strGemSchild"); await warte(30); let t = await h.text("#strVoll"); ok("F5 Bearbeiten mit drei Stellen ohne Schild, richtige Meter", (t.match(/Schild wählen ›/g) || []).length === 3 && /120 m nach dem Start[\s\S]*400 m nach dem Start[\s\S]*700 m nach dem Start/.test(t), t);
  h.dialoge.length = 0; await h.klick("#ssZu"); ok("F5 unverändert schließen: keine Frage, Gemerktes bleibt", !h.dialoge.length && !(await h.ev(() => STR.offen())) && (await h.merk())["u-1/fs-A"].zwei.length === 3);
  await h.klick("#strGemSchild"); await wahl(0, "stopp"); await h.versteckt(true); await h.versteckt(false); ok("F5 Entwurf im Handy, solange nicht gespeichert", await h.ev(() => Object.keys(localStorage).some((k) => /entwurf/.test(k)))); await h.ev(() => __T.zeilen); const zeilen = await h.ev(() => __T.zeilen);
  await h.start(zeilen, { id: "zwei" }); await h.klick("#strGemSchild"); t = await h.text("#strVoll"); ok("F5 App neu gestartet: Entwurf wieder da, nichts doppelt", /vom letzten Mal sind wieder da/.test(t) && (t.match(/Schild wählen ›/g) || []).length === 2 && (await h.ev(() => STR._entwurf().merk.length)) === 3, t);
  await wahl(1, "ampel"); await wahl(2, "zebrastreifen"); await h.ev(() => { __T.art = "netz"; }); await h.klick("#ssOk"); await warte(80); ok("F5 ohne Netz: bleibt offen, Gemerktes bleibt", (await h.ev(() => STR.offen())) && (await h.merk())["u-1/fs-A"].zwei.length === 3); await h.ev(() => { __T.art = "ok"; }); await h.klick("#ssOk"); await warte(120);
  const g = (await h.ev(() => __T.gesendet)).filter((x) => x.t === "fs_strecken").at(-1).d; ok("F5 gespeichert: nur erlaubte Felder, richtige Meter, Gemerktes weg", g.markierungen.length === 3 && g.markierungen.every((k) => Object.keys(k).every((f) => ["typ", "lat", "lon", "m", "notiz", "bis"].includes(f))) && g.markierungen.map((k) => k.m).join() === m.join() && !(await h.merk()), [g.markierungen, await h.merk()]);
  ok("F5 danach steht das Detail da, ohne die Zeile", !/gemerkte/.test(await h.text("#view")) && (await h.da("#strNachfahren")));
  // Antwort beim Speichern verloren: Das Schild steht schon in der Strecke, die Stelle kommt nicht noch einmal
  await h.ev((z) => { __T.zeilen = z; localStorage.setItem("kompass-strecke-merk-v1", JSON.stringify({ "u-1/fs-A": { zwei: [400] } })); return STR.laden(true); }, [ZWEI()]); await h.detail("zwei"); await h.klick("#strGemSchild"); await wahl(0, "stopp");
  await h.ev(() => { const F = (window.__F = getSupa); getSupa = () => { const s = F(); return Object.assign({}, s, { from: (t) => { const q = s.from(t), los = q.los.bind(q); q.los = async () => { const r = await los(); if (q.art === "update") throw new TypeError("Failed to fetch"); return r; }; return q; } }); }; }); await h.klick("#ssOk"); await warte(120); ok("F5 Antwort verloren: Server hat das Schild, gemerkt ist die Stelle noch", (await h.ev(() => __T.zeilen[0].markierungen.length)) === 1 && !!(await h.merk()));
  await h.klick("#ssZu"); await h.ev(() => { getSupa = window.__F; }); await h.ev(() => STR.laden(true)); await h.detail("zwei"); await h.klick("#strGemSchild"); ok("F5 danach ist sie erledigt: nicht doppelt, keine Zeile mehr, ein Satz dazu", (await h.ev(() => STR._entwurf().merk.map((k) => k.typ + "@" + k.m).join())) === "stopp@400" && !/gemerkte/.test(await h.text("#view")) && !(await h.merk()) && /steht schon ein Schild/.test(await h.text("#toast"))); await h.klick("#ssZu"); await h.ev(() => STR.bearbeiten("zwei", [400, 405])); ok("F5 nur die gleiche Stelle fällt weg, 5 m weiter ist eine neue", (await h.ev(() => STR._entwurf().merk.map((k) => k.m).join())) === "400,405", await h.ev(() => STR._entwurf().merk)); await h.klick("#ssZu");
  // Im Detail verworfen: kommt nicht aus dem gemerkten Entwurf zurück, eine Stelle mit Schild bleibt
  await h.ev((z) => { __T.zeilen = z; localStorage.setItem("kompass-strecke-merk-v1", JSON.stringify({ "u-1/fs-A": { zwei: [200, 600] } })); return STR.laden(true); }, [ZWEI()]); await h.detail("zwei"); await h.klick("#strGemSchild"); await wahl(0, "stopp"); await h.versteckt(true); await h.versteckt(false); await h.start(await h.ev(() => __T.zeilen), { id: "zwei" }); await h.klick("#strGemWeg"); await h.klick("#strBearb"); { const d = await h.ev(() => STR._entwurf().merk.map((k) => (k.typ || "ohne") + "@" + k.m).join()); ok("F5 Verworfenes kommt nicht aus dem Entwurf zurück, das gewählte Schild bleibt", d === "stopp@200", d); } await h.klick("#ssZu");
  await h.ev(() => { localStorage.setItem("kompass-strecke-merk-v1", JSON.stringify({ "u-1/fs-A": { zwei: [300] } })); }); await h.detail("zwei"); await h.klick("#strGemSchild"); await h.ev(() => { const n = document.getElementById("ssName"); n.value = "Musterrunde anders"; n.dispatchEvent(new Event("input")); }); await h.versteckt(true); await h.versteckt(false); await h.start(await h.ev(() => __T.zeilen), { id: "zwei" }); await h.klick("#strGemWeg"); await h.klick("#strBearb"); { const d = await h.ev(() => [STR._entwurf().name, STR._entwurf().merk.length]); ok("F5 der übrige Entwurf bleibt dabei erhalten", d.join() === "Musterrunde anders,0", d); } await h.klick("#ssZu");
  // Zweite Runde bleibt zweite Runde
  await h.ev((z) => { __T.zeilen = z; return STR.laden(true); }, [bl]); await h.detail("block"); await h.ev(() => localStorage.setItem("kompass-strecke-merk-v1", JSON.stringify({ "u-1/fs-A": { block: [1350] } }))); await h.detail("block"); await h.klick("#strGemSchild"); await wahl(1, "stopp"); await h.klick("#ssOk"); await warte(120); const ms = async () => (await h.ev(() => __T.zeilen[0].markierungen)).map((k) => k.m).join(); ok("F5 gleiche Stelle auf der zweiten Runde", (await ms()) === "150,1350", await ms());
  await h.klick("#strBearb"); await h.ev(() => { const n = document.getElementById("ssName"); n.value = "Musterrunde neu"; n.dispatchEvent(new Event("input")); }); await h.klick("#ssOk"); await warte(120); ok("F5 nochmal bearbeitet und gespeichert: immer noch die zweite Runde", (await ms()) === "150,1350", await ms());
  // Schild 60 m neben der Linie
  const w = strecke("weit", [[0, 0], [0, 1000]], [["ampel", 60, 500]]); await h.ev((z) => { __T.zeilen = z; localStorage.setItem("kompass-strecke-merk-v1", JSON.stringify({ "u-1/fs-A": { weit: [300], geloescht: [5] }, "u-1/fs-B": { andere: [7] } })); }, [w]);
  await h.ev(() => { __T.art = "netz"; return STR.laden(true); }); ok("F5 nach einem Ladefehler ist alles noch da", !!(await h.merk())["u-1/fs-A"].geloescht); await h.ev(() => { __T.art = "ok"; return STR.laden(true); }); { const x = await h.merk(); ok("F5 gelöschte Strecke: nach dem Laden weg, andere Fahrschule bleibt", !x["u-1/fs-A"].geloescht && !!x["u-1/fs-A"].weit && !!x["u-1/fs-B"], x); }
  await h.detail("weit"); await h.klick("#strGemSchild"); await wahl(1, "stopp"); await h.klick("#ssOk"); await warte(120); ok("F5 Schild weit neben der Linie: Speichern klappt, jeder Meter ist eine Zahl", (await h.ev(() => __T.zeilen[0].markierungen)).every((k) => Number.isFinite(k.m)) && (await ms()).split(",").length === 2, await ms());
  h.ja = false; await h.ev(() => { localStorage.setItem("kompass-strecke-merk-v1", JSON.stringify({ "u-1/fs-A": { weit: [300] } })); }); await h.detail("weit"); await h.klick("#strGemWeg"); ok("F5 Verwerfen fragt nach, Nein lässt es", !!(await h.merk())); h.ja = true; await h.klick("#strGemWeg"); ok("F5 Verwerfen: weg", !(await h.merk()) && !/gemerkte/.test(await h.text("#view")));
  // 200 voll
  await h.ev((z) => { __T.zeilen = z; return STR.laden(true); }, [strecke("voll", [[0, 0], [0, 1000]], Array.from({ length: 199 }, (_, i) => ["ampel", 0, i * 5]))]); await h.detail("voll"); await h.los(); await h.fahr({ von: 0, bis: 200, v: 10 }); await merken(); await h.fahr({ von: 200, bis: 300, v: 10 }); ok("F5 200 Stellen voll", (await merken()) === "Nicht gemerkt. Mehr als 200 Stellen gehen nicht." && (await h.merk())["u-1/fs-A"].voll.length === 1); await h.ev(() => { localStorage.setItem("kompass-strecke-merk-v1", "{kaputt"); }); ok("F5 kaputter Speicher gilt als leer", (await h.ev(() => SF.gemerkt("voll").length)) === 0); await h.zu();
});

/* ===== F6 Beenden, Zurück, fremde Fenster ===== */
await teil("F6", async () => {
  const h = await handy({ name: "F6" }), G = GERADE(); await h.start([G, BLOCK()]);
  await h.los(); await h.fahr({ von: 0, bis: 400, v: 14 }); await h.fahr({ von: 400, stehen: 5 }); await warte(400); const doppelt = await h.ev(() => { const r = document.getElementById("sfX").getBoundingClientRect(); return [r.left + 22, r.top + 22]; }); await h.page.touchscreen.tap(...doppelt); await warte(60); await h.page.touchscreen.tap(...doppelt); await warte(450); let b = await h.blick(); ok("F6 Stand: ✕ fragt nach, Doppeltipp beendet nicht", b.frage && b.art === "fahrt" && /Nachfahren beenden\?\s+Weiterfahren\s+Beenden/.test(await h.text("#sfFrage")) && (await h.geraet()).gps === 1, b);
  let L = await h.fahr({ von: 400, bis: 500, v: 14 }); ok("F6 beim Anfahren verschwindet die Nachfrage von selbst", !L.at(-1).frage && L.at(-1).modus === "auf", L.at(-1));
  await h.zurueck(); b = await h.blick(); ok("F6 in Fahrt: Android-Zurück fragt nicht, nur eine leise Zeile, nichts verdeckt", !b.frage && b.k === "Endet, sobald du stehst." && b.offen, b); await h.uhr(1000); await h.klick("#sfX"); ok("F6 zweiter Tipp nach kurzer Zeit nimmt es zurück", (await h.blick()).k === ""); await warte(400);
  await h.klick("#sfX"); L = await h.fahr({ von: 510, bis: 700, v: 14 }); ok("F6 in Fahrt kommt keine Nachfrage", L.every((x) => !x.frage)); L = await h.fahr({ von: 700, stehen: 5 }); ok("F6 im nächsten Stand kommt sie", L.at(-1).frage); await h.klick("#sfWeiter"); ok("F6 „Weiterfahren“ schließt sie", !(await h.blick()).frage); await warte(400); await h.klick("#sfX"); await warte(400); await warte(420); await h.tipp("#sfEnde"); ok("F6 „Beenden“: GPS und Wachhalten aus", (await h.geraet()).gps === 0 && (await h.geraet()).wach === 0 && /Beendet/.test(await h.text("#sfVoll"))); await warte(400); await h.zurueck(); ok("F6 Zurück schließt die Danach-Seite, das Detail bleibt", !(await h.ev(() => SF.offen())) && (await h.da("#strNachfahren")));
  // Tunnel: 60 s Ausfall bei Tempo 100
  for (const [n, vor] of [["auf der Linie", { von: 0, bis: 600, v: 28 }], ["neben der Linie", { von: 600, bis: 1200, v: 28, quer: 150 }], ["bei der Suche", { von: 1500, bis: 2000, v: 28, quer: 900 }]]) { await h.los(); await h.fahr({ von: 0, bis: 300, v: 28 }); await h.fahr(vor); await h.klick("#sfX"); const seh = []; for (const ms of [5000, 11000, 45000]) seh.push(await h.takt(ms)); ok(`F6 Tunnel ${n}: keine Nachfrage, kein Knopf`, seh.every((x) => !x.frage && !x.kn.length), seh); await warte(100); await h.klick("#sfX"); ok(`F6 Tunnel ${n}: ohne GPS beendet ✕ sofort`, (await h.ev(() => !SF.offen() || SF._().art === "ende")) && (await h.geraet()).gps === 0); await h.ev(() => SF.vergessen()); }
  // Tempo-Arten und verstellte Uhr der Messung
  for (const [n, o] of [["ohne Tempo", { sagt: null }], ["Tempo 2 s verspätet", { sagt: "spaet" }], ["Messung 60 s vor", { versatz: 60000 }], ["Messung 60 s nach", { versatz: -60000 }]]) {
    await h.los(); await h.ev(() => { window.__tempi = []; }); const f = []; let a = await h.fahr({ von: 0, bis: 700, v: 14, ...o }); f.push(a.every((x) => !x.frage && !x.kn.length)); await h.klick("#sfX"); a = await h.fahr({ von: 700, stehen: 20, rausch: 2, ...o }); f.push(a.at(-1).frage); a = await h.fahr({ von: 700, bis: 1100, v: 14, ...o }); f.push(!a.at(-1).frage && a.slice(13).every((x) => !x.frage && !x.kn.length)); f.push(Math.abs(a.at(-1).m - 1100) < 40); ok(`F6 ${n}: in Fahrt nichts, im Stand die Nachfrage, beim Anfahren weg`, f.every(Boolean), f); await h.ev(() => SF.vergessen()); }
  // Notausgang: Der Stand wird nie erkannt
  await h.los(); await h.fahr({ von: 0, bis: 300, v: 14 }); await h.klick("#sfX"); await h.uhr(3000); await warte(400); await h.klick("#sfX"); ok("F6 Notausgang: Tipp nach 3 s nimmt nur zurück", !(await h.blick()).frage && (await h.blick()).k === ""); await warte(400); await h.klick("#sfX"); await h.fahr({ von: 310, bis: 480, v: 14 }); await h.klick("#sfX"); ok("F6 Notausgang: nach 10 s öffnet der nächste Tipp die Nachfrage", (await h.blick()).frage); L = await h.fahr({ von: 490, bis: 610, v: 14 }); ok("F6 so geöffnet bleibt sie 10 s, dann geht sie beim Fahren weg", L.slice(0, 8).every((x) => x.frage), L.map((x) => x.frage)); L = await h.fahr({ von: 610, bis: 700, v: 14 }); ok("F6 danach ist sie weg", !L.at(-1).frage); await h.ev(() => SF.vergessen());
  await h.los(); await h.fahr({ von: 0, bis: 300, v: 14, sagt: null }); await h.klick("#sfX"); await h.uhr(10500); await h.klick("#sfX"); await warte(420); await h.tipp("#sfEnde"); ok("F6 Notausgang: „Beenden“ geht ohne erkannten Stand", /Beendet/.test(await h.text("#sfVoll"))); await h.klick("#sfSpaeter");
  // Kurz nach der Rückkehr in die App: Zurück und ✕ beenden nicht ohne Nachfrage, erst nach 15 s ohne Messung
  for (const [n, tun] of [["✕", () => h.klick("#sfX")], ["Zurück", () => h.zurueck()]]) { await warte(400); await h.los(); await h.fahr({ von: 0, bis: 300, v: 14 }); await h.versteckt(true); await h.uhr(60000); await h.versteckt(false); await warte(400); await h.uhr(5000); await tun(); b = await h.blick(); ok(`F6 nach der Rückkehr beendet ${n} nicht ohne Nachfrage`, b.art === "fahrt" && b.g === "Position wird gesucht" && b.k === "Endet, sobald du stehst." && !b.frage, b); L = await h.fahr({ von: 320, stehen: 6 }); ok(`F6 ${n} nach der Rückkehr: im Stand kommt die Nachfrage`, L.at(-1).frage, L.at(-1)); await h.klick("#sfWeiter"); await h.versteckt(true); await h.versteckt(false); await h.takt(15100); await tun(); ok(`F6 ${n} 15 s nach der Rückkehr ohne Messung: beendet`, (await h.blick()).art === "ende"); await h.ev(() => SF.vergessen()); }
  await warte(400); await h.los(); await h.klick("#sfX"); ok("F6 gleich nach dem Losfahren ebenso", (await h.blick()).art === "fahrt"); await h.ev(() => __G.horcher.forEach((g) => g.bad({ code: 1 }))); await warte(400); await h.klick("#sfX"); ok("F6 Standort verboten: ✕ beendet sofort", !(await h.blick()).offen);
  // Doppeltipp auf „Fertig“ und ✕ trifft die Seite dahinter nicht, die Tastatur schon
  await h.ev(() => { window.__durch = []; document.body.addEventListener("click", (e) => { if (!e.target.closest("#sfVoll")) window.__durch.push(e.detail); }, true); });
  for (const [n, s, vor] of [["✕", "#sfX", async () => { await h.auf(); }], ["Fertig", "#sfSpaeter", async () => { await h.los(); await h.fahr({ von: 0, bis: 100, v: 14 }); await h.takt(15100); await h.klick("#sfX"); }]]) { await vor(); await warte(400); const o = await h.ev((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, s); await h.ev(() => { window.__durch.length = 0; }); await h.page.touchscreen.tap(...o); await warte(60); await h.page.touchscreen.tap(...o); await warte(60); ok(`F6 Doppeltipp auf ${n}: der zweite trifft nichts dahinter`, !(await h.ev(() => SF.offen())) && !(await h.ev(() => window.__durch.length)), await h.ev(() => window.__durch)); await h.ev(() => document.querySelector("#tabbar button, #tabbar a").click()); ok(`F6 ${n}: ein Klick ohne Finger geht`, (await h.ev(() => window.__durch.join())) === "0"); await warte(400); await h.page.touchscreen.tap(180, 5); await warte(60); ok(`F6 ${n}: danach geht der Finger wieder`, (await h.ev(() => window.__durch.length)) >= 1); await h.detail("gerade"); }
  // Schilder wählen: erst zu, dann bearbeiten
  await warte(400); await h.los(); await h.fahr({ von: 0, bis: 300, v: 14 }); await h.klick("#sfMerken"); await h.fahr({ von: 300, stehen: 5 }); await h.klick("#sfX"); await warte(420); await h.tipp("#sfEnde"); await h.ev(() => { const a = STR.bearbeiten; STR.bearbeiten = (...x) => { window.__zu = document.getElementById("sfVoll").hidden && !SF.offen(); return a(...x); }; }); await warte(400); await h.klick("#sfWaehlen"); ok("F6 „Schilder wählen“: Nachfahren ist zu, bevor Bearbeiten aufgeht", (await h.ev(() => window.__zu)) && (await h.ev(() => STR.offen()))); await h.zurueck(); ok("F6 Zurück schließt genau das Bearbeiten", !(await h.ev(() => STR.offen())) && (await h.da("#strNachfahren")) && !(await h.ev(() => document.getElementById("view").inert)));
  // Abmelden, Kontowechsel, Freigabe weg
  await h.los(); await h.fahr({ von: 0, bis: 200, v: 14 }); await h.ev(() => STR.vergessen()); ok("F6 Abmelden: GPS aus, Bildschirm zu, keine Position mehr im Speicher", (await h.geraet()).gps === 0 && (await h.geraet()).wach === 0 && (await h.ev(() => !SF.offen() && SF._() === null && document.getElementById("sfVoll").innerHTML === "")));
  for (const [n, k] of [["anderes Konto", { rolle: "super_admin", id: "u-2" }], ["Gesamtansicht", { rolle: "super_admin", agg: true }], ["andere Fahrschule", { rolle: "super_admin", fs: "fs-B" }], ["Rolle geändert", { rolle: "buero" }]]) { await h.konto(); await h.ev(() => STR.laden(true)); await h.detail("gerade"); await h.los(); await h.fahr({ von: 0, bis: 100, v: 14 }); await h.konto(k); await h.ev(() => __gps(50, 9)); await warte(30); ok(`F6 ${n}: hört sofort auf`, (await h.ev(() => __G.horcher.size === 0 || (__G.horcher.size, false))) || (await h.takt(), (await h.geraet()).gps === 0 && !(await h.ev(() => SF.offen())))); await warte(1100); ok(`F6 ${n}: zu und GPS aus`, (await h.geraet()).gps === 0 && !(await h.ev(() => SF.offen())) && (await h.geraet()).wach === 0); }
  await h.zu();
  // Fremde Fenster
  const f = await handy({ name: "F6 fremd" }); await f.start([G]); await f.los(); await f.fahr({ von: 0, bis: 300, v: 14 });
  await f.ev(() => { _notizWartezeit = 200; DB.students = [{ id: "s1", name: "Mia Muster" }]; _bueroNotizen = { s1: [{ id: "n1", schueler_id: "s1", text: "Bitte melden", art: "info", gelesen: false, erstellt_am: "2026-12-26T10:00:00Z", bearbeiter: "Büro" }] }; zeigeBueroNotizPopup(); toast("Erste Meldung"); toastUndo("Zwei Änderungen", () => { window.__undo = 1; }, 5000); toast("Letzte Meldung"); localStorage.setItem("kompass-tab-v1", "fremd"); _tabHinweis(); window.__bleibt = 1; }); await f.versteckt(true); await f.versteckt(false); await warte(700);
  const drueber = () => f.ev(() => { const aus = []; for (const x of [0.1, 0.5, 0.9]) for (const y of [0.02, 0.1, 0.3, 0.6, 0.95]) { const e = document.elementFromPoint(innerWidth * x, innerHeight * y); if (!e || !e.closest("#sfVoll")) aus.push(e && (e.id || e.className)); } return aus; });
  ok("F6 Büro-Nachricht, Meldung, Rückgängig, anderes Fenster, Rückkehr in die App: nichts liegt darüber, kein Neuladen", !(await drueber()).length && (await f.ev(() => window.__bleibt === 1 && !document.getElementById("bueroNotizPopup") && !document.getElementById("w46TabHinweis") && !document.getElementById("toast").classList.contains("show") && SF.offen())), await drueber());
  await f.ev(() => localStorage.setItem("serband-app-version", "alt")); await f.fahr({ von: 310, bis: 400, v: 14 }); await f.fahr({ von: 400, stehen: 5 }); await f.klick("#sfX"); await f.klick("#sfEnde"); await f.klick("#sfSpaeter"); await warte(100);
  const sicht = () => f.ev(() => { const t = document.getElementById("toast"), n = document.getElementById("toastNeben"), an = (x) => (x && x.classList.contains("show") ? x.textContent : ""); return { popup: !!document.getElementById("bueroNotizPopup"), tab: !!document.getElementById("w46TabHinweis"), t: an(t), n: an(n) }; });
  await warte(700); let si = await sicht(); ok("F6 nach dem Beenden zuerst die Büro-Nachricht und der Hinweis zum anderen Fenster, dahinter läuft keine Meldung ab", si.popup && si.tab && !si.t && !si.n, si);
  // Alles, was nacheinander gezeigt wird, der Reihe nach (bis: fertig, wenn dieser Text wieder weg ist)
  const folge = async (bis, ms = 15000) => { const seh = []; let da = false; for (let i = 0; i < ms / 50; i++) { const x = await sicht(); for (const y of [x.t, x.n]) if (y && y !== seh.at(-1) && !seh.includes(y)) seh.push(y); const jetzt = x.t.includes(bis) || x.n.includes(bis); if (da && !jetzt) break; da = da || jetzt; await warte(50); } return seh; };
  await f.ev(() => document.getElementById("bueroNotizPopup").remove()); let seh = await folge("Letzte Meldung"); ok("F6 danach alle Meldungen nacheinander: Rückgängig, die erste und die letzte", /Zwei Änderungen/.test(seh[0]) && seh.indexOf("Erste Meldung") > 0 && seh.indexOf("Letzte Meldung") > seh.indexOf("Erste Meldung"), seh);
  // Viele Meldungen: keine doppelt, vom Büro, Konflikte und Fehler nie weg, eine neue Fahrt unterbricht
  await f.ev(() => { const t = document.getElementById("toast"); t._undos = null; t.classList.remove("show", "undo"); }); await f.los();
  const alle = await f.ev(() => { toast("Vom Büro eingetragen: Mia Muster: Praxisprüfung bestanden"); toast("Fehler: Muster"); toast("Fehler: Muster"); toast("Konflikt: anderes Gerät"); for (let i = 0; i < 12; i++) toast("Kopiert " + i + " ✓"); toast("Termin nicht gespeichert"); return _toastWartet.texte.slice(); });
  ok("F6 Warteliste: höchstens 8, nichts doppelt, Büro, Fehler und Konflikt bleiben", alle.length === 8 && new Set(alle).size === 8 && ["Vom Büro eingetragen: Mia Muster: Praxisprüfung bestanden", "Fehler: Muster", "Konflikt: anderes Gerät", "Termin nicht gespeichert"].every((x) => alle.includes(x)), alle);
  const wichtig = await f.ev(() => { _toastWartet.texte.length = 0; for (let i = 0; i < 11; i++) toast("Fehler: Muster " + i); const n = _toastWartet.texte.length; _toastWartet.texte = ["Vom Büro eingetragen: Muster", "Fehler: Muster", "Konflikt: Muster"]; return n; }); ok("F6 auch über der Grenze fällt kein Fehler weg", wichtig === 11, wichtig);
  await f.ev(() => SF.vergessen()); await f.ev(() => _toastNachholen()); await warte(150); const eins = await sicht(); await f.los(); await warte(3600); const pause = await f.ev(() => _toastWartet.texte.slice()); ok("F6 neue Fahrt beim Abspielen: Die erste stand schon da, der Rest wartet wieder", eins.t === "Vom Büro eingetragen: Muster" && pause.join() === "Fehler: Muster,Konflikt: Muster" && !(await sicht()).t, [eins, pause]);
  await f.ev(() => SF.vergessen()); await f.ev(() => { _toastNachholen(); setTimeout(() => toast("Gerade getippt"), 200); }); seh = await folge("Konflikt: Muster"); ok("F6 eine neue Meldung dazwischen verdrängt keine: Die unterbrochene kommt noch einmal", seh.includes("Gerade getippt") && seh.at(-1) === "Konflikt: Muster" && (await f.ev(() => _toastWartet.texte.length)) === 0 && seh.includes("Fehler: Muster"), seh);
  await f.los(); await f.ev(() => { toast("Fehler: Muster zwei"); SF.vergessen(); _toastNachholen(); toast("Kurz ✓"); }); await warte(100); const vorn = (await f.ev(() => _toastWartet.texte.slice())).join(); await warte(2600); ok("F6 unterbrochen heißt nicht weg", vorn === "Fehler: Muster zwei" && (await sicht()).t === "Fehler: Muster zwei", [vorn, await sicht()]);
  await f.los(); await f.ev(() => { toast("Nur für Konto eins"); STR.vergessen(); }); await f.konto({ rolle: "super_admin", id: "u-2" }); await f.ev(() => _toastNachholen()); ok("F6 nach dem Abmelden sieht das nächste Konto keine alte Meldung", !/Konto eins/.test(await f.ev(() => document.body.textContent))); await f.zu();
  // „Was ist neu“ wartet
  const n = await handy({ name: "F6 neu" }); await n.start([G], { detail: false }); await n.ev(() => localStorage.setItem("serband-app-version", "alt")); await n.page.reload({ waitUntil: "load" }); await n.konto(); await n.ev((z) => { __T.zeilen = z; return STR.laden(true); }, [G]); await n.detail("gerade"); await n.los(); await warte(3600); ok("F6 „Was ist neu“ wartet während der Fahrt", (await n.ev(() => localStorage.getItem("serband-app-version"))) === "alt" && !(await n.ev(() => document.getElementById("toast").classList.contains("show")))); await n.ev(() => SF.vergessen()); await warte(1400); ok("F6 und kommt danach", (await n.ev(() => localStorage.getItem("serband-app-version") === APP_VERSION && document.getElementById("toast").classList.contains("show")))); await n.zu();
});

/* ===== F7 Hintergrund und Aufräumen, F8 kein zweites GPS ===== */
await teil("F7", async () => {
  const h = await handy({ name: "F7" }); await h.start([GERADE()]); await h.los(); await h.fahr({ von: 0, bis: 400, v: 14 }); const m = (await h.blick()).m; await h.versteckt(true); ok("F7 im Hintergrund kein GPS", (await h.geraet()).gps === 0); await h.uhr(30000); await h.versteckt(false); await warte(30); const b = await h.blick(); ok("F7 zurück: genau ein Horcher, Stand bleibt, Position wird gesucht", (await h.geraet()).gps === 1 && b.g === "Position wird gesucht" && b.m === m, b); let L = await h.fahr({ von: 700, bis: 900, v: 14 }); ok("F7 danach geht es weiter", L.at(-1).modus === "auf" && Math.abs(L.at(-1).m - 900) < 30, L.at(-1)); await h.ev(() => SF.vergessen()); await warte(500);
  const takte = await h.ev(() => __G.takte.size); for (let i = 0; i < 20; i++) { await h.los(); if (i % 3 === 1) { await h.versteckt(true); await h.versteckt(false); } if (i % 4 === 0) { await h.klick("#sfX"); if (await h.ev(() => SF.offen())) await h.ev(() => SF.vergessen()); } else await h.ev(() => SF.vergessen()); } await warte(100); const g = await h.geraet(); ok("F7 20-mal starten und beenden: 0 Horcher, 0 Uhren, kein Wachhalten", g.gps === 0 && g.wach === 0 && (await h.ev(() => __G.takte.size)) === takte, [g, takte, await h.ev(() => __G.takte.size)]); await h.zu();
  const w = await handy({ name: "F7 wach", ohneWach: true }); await w.start([GERADE()]); await w.los(); await warte(50); ok("F7 Wachhalten geht nicht: ehrlicher Satz", (await w.text("#sfWach")) === "Der Bildschirm geht vielleicht aus. Dann wartet das Nachfahren."); await w.zu();
});
await teil("F8", async () => {
  const h = await handy({ name: "F8" }); await h.start([GERADE()]); await h.ev(() => { window.__o = TF.offen; TF.offen = () => true; }); await h.klick("#strNachfahren"); ok("F8 während der Testfahrt startet nichts", !(await h.ev(() => SF.offen())) && /zuerst die Testfahrt/.test(await h.text("#toast"))); await h.ev(() => { TF.offen = window.__o; window.__o = STR.offen; STR.offen = () => true; }); await h.klick("#strNachfahren"); ok("F8 während der Aufnahme startet nichts", !(await h.ev(() => SF.offen()))); await h.ev(() => { STR.offen = window.__o; });
  await h.los(); await h.ev(() => STR.aufnahme()); await warte(100); ok("F8 beim Nachfahren startet keine Aufnahme", !(await h.ev(() => STR.offen() || STR._a.laeuft)) && (await h.geraet()).gps === 1); ok("F8 ein zweites Nachfahren startet nicht", (await h.ev(() => SF.start(STR.liste_()[0]))) === false && (await h.geraet()).gps === 1); await h.zu();
});

/* ===== F9 Vorschau ===== */
await teil("F9", async () => {
  const h = await handy({ name: "F9", ohneGeo: true }); await h.start([BLOCK([["stopp", 0, 200]]), WENDEN()]); const zeit = () => h.ev(() => { const F = SF._(); return { m: F.z.m, modus: F.z.modus, vm: F.vm, vt: F.vt }; });
  await h.auf(); await h.klick("#sfVorschau"); await warte(50); ok("F9 Vorschau ohne Standort am Handy, dauerhaft beschriftet, ohne „Hier merken“", (await h.text(".nf-streifen")) === "Vorschau, kein GPS" && !(await h.da("#sfMerken")) && !(await h.da("#sfGps")) && (await h.geraet()).wach === 0);
  const a = await zeit(); await warte(3150); const b = await zeit(); ok("F9 1x: ein Schritt je Sekunde, 13,9 m", (b.vt - a.vt) / 1000 >= 2 && (b.vt - a.vt) / 1000 <= 4 && Math.abs(b.vm - a.vm - (b.vt - a.vt) / 1000 * 13.9) < 0.1, [a, b]); await h.klick("#sfTempo"); await warte(1200); { const x = await h.blick(); ok("F9 Schilder sind in der Vorschau an", x.g.startsWith("Stopp") && x.schild, x); }
  const bisEnde = async () => { let n = 0; for (let i = 0; i < 300; i++) { const x = await h.blick(); if (x.modus === "neben" || /gesucht|GPS/.test(x.g)) n++; if (x.g === "Geschafft" && (await h.text("#sfPause")) === "Nochmal") return n; await warte(100); } return -1; };
  ok("F9 10x: doppelter Block kommt bei „Geschafft“ an, nie daneben", (await bisEnde()) === 0); await h.klick("#sfPause"); await warte(600); ok("F9 „Nochmal“ beginnt von vorn", (await zeit()).vm < 200 && (await h.text("#sfPause")) === "Pause");
  await h.klick("#sfPause"); await warte(100); const p1 = await zeit(); await h.uhr(30000); await warte(1200); const p2 = await zeit(); ok("F9 30 s Pause ändert nichts", JSON.stringify(p1) === JSON.stringify(p2) && !/gesucht/.test((await h.blick()).g)); await h.klick("#sfPause");
  const zu = async (m) => { await h.ev((m) => { const s = document.getElementById("sfSpielOrt"); s.value = m; s.dispatchEvent(new Event("input")); s.dispatchEvent(new Event("change")); if (document.getElementById("sfPause").textContent === "Pause") document.getElementById("sfPause").click(); }, m); }; const schritte = async (soll) => { const v0 = (await zeit()).vt; await h.klick("#sfPause"); for (let i = 0; i < 80; i++) { const z = await zeit(); if (z.modus === "auf") return { n: (z.vt - v0) / 1000 + 1, ab: Math.abs(z.m - z.vm), rest: (await h.blick()).rest }; await warte(30); } return { n: 99 }; };
  for (const m of [1500, 300, 900]) { await zu(m); const s = await schritte(); ok(`F9 Schieber auf ${m} m: nach höchstens 6 Schritten auf der Strecke`, s.n <= 7 && s.ab < 30, s); await h.klick("#sfPause"); }
  await h.klick("#sfX"); ok("F9 ✕ schließt sofort zur Startseite, ohne Nachfrage", (await h.ev(() => SF._().art)) === "start"); await h.klick("#sfVorschau"); await warte(400); await h.zurueck(); ok("F9 Android-Zurück ebenso", (await h.ev(() => SF._().art)) === "start"); await h.klick("#sfX"); await h.detail("wenden"); await h.auf(); await h.klick("#sfVorschau"); await h.klick("#sfTempo"); ok("F9 Wenden kommt bei „Geschafft“ an, nie daneben", (await bisEnde()) === 0); await zu(860); { const s = await schritte(); ok("F9 kurz vor der Wendestelle: höchstens 10 Schritte", s.n <= 11, s); } await h.zu();
});

/* ===== F10 Ohne Netz, halbes Update ===== */
await teil("F10", async () => {
  const h = await handy({ name: "F10" }); await h.start([RUNDE()]); await h.ev(() => { __T.art = "netz"; }); await h.auf(); await h.klick("#sfSchilder"); await h.klick("#sfLos"); let L = await h.fahr({ von: 0, bis: 250, v: 14 }); ok("F10 ohne Netz: Fahrt läuft, Schilder sichtbar", L.at(-1).g === "Stopp in 150 m", L.at(-1)); await h.ev(() => STR.setzen([])); L = await h.fahr({ von: 260, bis: 300, v: 14 }); ok("F10 die Strecke fällt aus der Liste: die Fahrt geht weiter", L.at(-1).modus === "auf"); await h.zu();
  for (const f of ["strecken-fuehrung-kern.js", "strecken-fuehrung.js"]) { const k = await handy({ name: "F10b", fehlt: f }); await k.start([RUNDE()]); ok(`F10 ${f} fehlt: Detail wie heute, Bearbeiten geht`, !(await k.da("#strNachfahren")) && (await k.ev(() => document.getElementById("strMaps").className)) === "str-maps"); await k.klick("#strBearb"); ok(`F10 ${f} fehlt: Meter beim Bearbeiten`, /400 m nach dem Start/.test(await k.text("#strVoll"))); await k.zurueck(200); ok(`F10 ${f} fehlt: Zurück geht`, !(await k.ev(() => STR.offen()))); await k.zu(); }
});

/* ===== F11 Der Standort verlässt das Handy nicht und wird nicht gespeichert ===== */
await teil("F11", async () => {
  const h = await handy({ name: "F11" }), s = GERADE([["stopp", 0, 900]]); await h.start([s]); await h.ev(() => { window.__sfehler = []; }); h.netz.length = 0; const vorher = await h.ev(() => __T.gesendet.length); await h.los(); await h.fahr({ von: 0, bis: 600, v: 14, quer: 7 }); await h.klick("#sfMerken"); await h.fahr({ von: 600, bis: 900, v: 14, quer: 137 }); await h.versteckt(true); await h.versteckt(false); await h.takt();
  // Die Messungen liegen 7 und 137 m neben der Linie: Ihre Längengrade kommen in keinem erlaubten Wert vor
  const suche = async () => h.ev(async () => {
    const teile = []; for (const sp of [localStorage, sessionStorage]) for (let i = 0; i < sp.length; i++) teile.push(sp.key(i) + "=" + sp.getItem(sp.key(i)));
    for (const d of (await indexedDB.databases())) { const db = await new Promise((g, b) => { const r = indexedDB.open(d.name); r.onsuccess = () => g(r.result); r.onerror = b; }); for (const n of db.objectStoreNames) teile.push(d.name + "/" + n + JSON.stringify(await new Promise((g) => { const r = db.transaction(n).objectStore(n).getAll(); r.onsuccess = () => g(r.result); r.onerror = () => g(null); }))); db.close(); }
    for (const c of await caches.keys()) teile.push(c + (await (await caches.open(c)).keys()).map((r) => r.url).join()); teile.push(document.cookie, location.href, JSON.stringify(history.state), JSON.stringify(__T.gesendet), JSON.stringify(__T.offen)); return teile.join("\n");
  });
  const lon = [7, 137].map((q) => String((LO + q / KX).toFixed(4))), koord = /\b50\.0\d{2,}|\b9\.00\d{2,}/; let t = await suche(); const ohneListe = t.split("\n").filter((x) => !x.startsWith("kompass-strecken-v1=")).join("\n");
  ok("F11 Gegenprobe: Die Suche findet Koordinaten, wo sie stehen dürfen", koord.test(t)); ok("F11 nichts gespeichert: kein Ort der Messungen, außerhalb der Streckenliste gar keine Koordinate", !lon.some((x) => t.includes(x)) && !koord.test(ohneListe), ohneListe.match(koord)); ok("F11 gemerkt ist nur ein Meter", /"gerade":\[\d+\]/.test(t));
  ok("F11 keine Anfrage ins Netz mit einem Ort, keine Zeile an den Server", !h.netz.some((u) => koord.test(u) || /google/.test(u)) && (await h.ev(() => __T.gesendet.length)) === vorher, h.netz); ok("F11 Konsole ohne Ort", !h.konsole.some((x) => koord.test(x)), h.konsole);
  await h.fahr({ von: 900, stehen: 6, quer: 137 }); await h.klick("#sfKnoepfe button"); const u = await h.ev(() => __T.offen.at(-1)); ok("F11 der Google-Link auf Tipp enthält nur einen Punkt der Linie", /destination=50\.\d+%2C9&/.test(u) && !/origin|9\.00/.test(u), u);
  // Eine Ausnahme mitten in der Fahrt
  h.konsole.length = 0; await h.ev(() => { window.__w = FK.weiter; FK.weiter = (l, z, f) => { throw new Error("kaputt " + f.lat + " " + f.lon); }; __gps(50.00777, 9.00777); FK.weiter = window.__w; }); await warte(50); ok("F11 Ausnahme in der Fahrt: GPS aus, Bildschirm zu, Konsole ohne Ort, ein Satz dazu", (await h.geraet()).gps === 0 && (await h.geraet()).wach === 0 && !(await h.ev(() => SF.offen())) && !h.konsole.some((x) => /777/.test(x)) && /unerwartet zu Ende/.test(await h.text("#toast")), h.konsole); ok("F11 danach ist die Seite wieder bedienbar, Gemerktes noch da", !(await h.ev(() => document.getElementById("view").inert)) && !!(await h.merk())); t = await suche(); ok("F11 auch danach nichts gespeichert", !lon.some((x) => t.includes(x)) && !t.includes("777")); await h.zu();
});

ok("keine JS-Fehler", !jsFehler.length, jsFehler);
// Das Wetter der Startseite fragt immer nach demselben festen Ort im Quelltext, nicht nach dem Standort
const wetter = "https://api.brightsky.dev/current_weather?lat=50.1006&lon=8.7665&tz=Europe/Berlin", mehr = [...new Set(fremd)].filter((u) => u !== wetter);
ok("keine Anfrage an fremde Server", !mehr.length, mehr.slice(0, 5));
await browser.close(); server.close();
console.log(`\n${gut} ok, ${bad} Fehler`);
process.exit(bad ? 1 : 0);
