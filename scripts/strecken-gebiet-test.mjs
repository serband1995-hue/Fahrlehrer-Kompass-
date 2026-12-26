// Gebietskarte und „Schild nachtragen“ – Test am Bildschirm (Bauvertrag B, Abschnitt 10, G1 bis G18, T1, T2, dazu N = Nachtragen).
// Ohne Datenbank und ohne Netz: Der Server ist eine Attrappe im Browser. Orte und Namen sind erfunden.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/strecken-gebiet-test.mjs [G1,G4,N]      (ohne Angabe: alles)
//          BILDER=/ordner schreibt Bilder zum Ansehen.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const SK = require(join(ROOT, "strecken-kern.js")), GK = require(join(ROOT, "strecken-gebiet-kern.js")), DEMO = require(join(ROOT, "strecken-demo.js"));
const { chromium } = require("playwright");
const NUR = (process.argv[2] || "").split(",").filter(Boolean), dran = (n) => !NUR.length || NUR.includes(n);
const BILDER = process.env.BILDER || "";
if (BILDER) await mkdir(BILDER, { recursive: true });
let gut = 0, bad = 0;
const ok = (n, bed, info) => { if (bed) { gut++; console.log("ok  " + n); } else { bad++; console.log("FEHLER  " + n + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 500) : "")); } };
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

/* ===== T: Quelltext und unveränderte Dateien ===== */
const ohneKommentar = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const VERBOTEN = [/testfahrt/i, /\bTF\./, /\bTG\./, /\bTK\./, /\bDB\./, /geolocation/, /(?<!Array)\.from\(/, /\.rpc\(/, /fetch\(/, /XMLHttpRequest/, /sendBeacon/, /localStorage/, /indexedDB/, /verfasser/];
const funde = (t) => VERBOTEN.filter((r) => r.test(t)).map(String);
if (dran("T")) {
  for (const f of ["strecken-gebiet-kern.js", "strecken-gebiet.js"]) {
    const t = ohneKommentar(await readFile(join(ROOT, f), "utf8"));
    ok(`T1 ${f}: nichts Verbotenes`, !funde(t).length, funde(t));
    const adr = (t.match(/https?:\/\/[^"'`\s)]+/g) || []).filter((a) => !a.startsWith("http://www.w3.org/"));
    ok(`T1 ${f}: einzige fremde Adresse ist der Google-Link`, adr.every((a) => a.startsWith("https://www.google.com/maps/")), adr);
  }
  ok("T1 Gegenprobe: Verbotenes schlägt an, Erlaubtes nicht", funde('s.from("x")').length === 1 && funde("DB.x").length === 1 && !funde("Array.from(a); IDB.x").length);
  let geaendert = null;
  try { const git = (...a) => execFileSync("git", ["-C", ROOT, ...a], { encoding: "utf8" }).split("\n").filter(Boolean); geaendert = git("diff", "--name-only", "HEAD").concat(git("ls-files", "--others", "--exclude-standard")); } catch (x) { /* ohne git */ }
  const tabu = /^(strecken-kern\.js|startseite\.js|buero\.html|buero\.js|buero-einstellungen\.js|buero-strecken\.js|testfahrt.*|supabase\/.*)$/;
  ok("T2 verbotene Dateien unverändert", !geaendert || !geaendert.some((f) => tabu.test(f)), geaendert);
}

/* ===== Erfundene Strecken in Metern um einen erfundenen Ort ===== */
const LA = 50, LO = 9, KY = Math.PI / 180 * 6371008.8, KX = KY * Math.cos(LA * Math.PI / 180);
const ort = (x, y) => [Math.round((LA + y / KY) * 1e6) / 1e6, Math.round((LO + x / KX) * 1e6) / 1e6];
const weg = (...ecken) => { const aus = []; for (let i = 0; i < ecken.length - 1; i++) { const [a, b] = [ecken[i], ecken[i + 1]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 20)); for (let k = i ? 1 : 0; k <= n; k++) aus.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return aus; };
const strecke = (id, ecken, marken = [], mehr = {}) => { const punkte = weg(...ecken).map((p) => ort(...p)); return { id, fahrschule_id: "fs-A", name: "Musterrunde " + id, zwecke: ["innerorts"], punkte, laenge_m: Math.round(SK.laenge(punkte)), verfasser_id: "u-1", verfasser_vorname: "Max", erstellt_am: "2026-12-01", geaendert_am: "2026-12-01",
  markierungen: marken.map(([typ, x, y, z]) => { const [lat, lon] = ort(x, y); return Object.assign({ typ, lat, lon, m: Math.round(SK.meterBei(punkte, [lat, lon])) }, z || {}); }), ...mehr }; };
const demo = () => DEMO.strecken(SK, "fs-A");

/* ===== Server und Browser ===== */
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  try {
    const p = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""); let d = await readFile(join(ROOT, p === "/" ? "index.html" : p));
    // Solange index.html die Zeilen noch nicht hat, setzt der Test sie selbst ein
    if (/index\.html$|^\/$/.test(p) && !String(d).includes("strecken-gebiet.js")) d = String(d).replace('<script src="strecken.js"></script>', '<script src="strecken.js"></script><script src="strecken-gebiet-kern.js"></script><script src="strecken-gebiet.js"></script>');
    res.writeHead(200, { "Content-Type": TYPES[extname(p)] || "application/octet-stream" }); res.end(d);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASIS = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const jsFehler = [], fremd = [];

async function handy(x = {}) {
  const ctx = await browser.newContext({ viewport: { width: x.b || 360, height: x.h || 640 }, deviceScaleFactor: x.dpr || 1, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "de-DE", timezoneId: "Europe/Berlin", ...(x.ua ? { userAgent: x.ua } : {}) });
  const h = { ctx, dialoge: [], ja: true, erwartet: !!x.erwartet };
  await ctx.route("**/*", (r) => { const u = r.request().url(); if (!u.startsWith(BASIS)) { fremd.push(u); return r.abort(); } if (x.fehlt && u.includes("/" + x.fehlt)) return r.fulfill({ status: 404, body: "" }); return r.continue(); });
  await ctx.addInitScript(({ zaehlen }) => {
    try { localStorage.setItem("kompass-startbild-version", "x"); } catch (e) {}
    window.__ro = 0; const R = window.ResizeObserver; window.ResizeObserver = class extends R { constructor(f) { super(f); this.__n = new Set(); } observe(e) { if (e.id === "gbKarte" && !this.__n.has(e)) { this.__n.add(e); window.__ro++; } super.observe(e); } disconnect() { window.__ro -= this.__n.size; this.__n.clear(); super.disconnect(); } };
    if (zaehlen) { window.__horcher = 0; for (const z of [window, document]) { const an = z.addEventListener; z.addEventListener = function (...a) { window.__horcher++; return an.apply(this, a); }; } }
  }, { zaehlen: !!x.zaehlen });
  const P = (h.page = await ctx.newPage()); P.setDefaultTimeout(8000);
  P.on("pageerror", (e) => jsFehler.push((x.name || "") + " " + e.message));
  P.on("dialog", (d) => { h.dialoge.push(d.message()); (h.ja ? d.accept() : d.dismiss()).catch(() => {}); });
  h.cdp = await ctx.newCDPSession(P);
  h.ev = (f, a) => P.evaluate(f, a);
  h.konto = (k = {}) => P.evaluate(({ k, hell, gross }) => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    document.body.classList.toggle("light", hell);
    if (gross && !document.getElementById("gross")) document.head.insertAdjacentHTML("beforeend", '<style id="gross">html{-webkit-text-size-adjust:130%!important;text-size-adjust:130%!important}</style>');
    _authUser = { id: k.id || "u-1", email: "muster@example.org" }; _authProfile = { id: k.id || "u-1", name: "Max Muster", rolle: k.rolle || "fahrlehrer", fahrschule_id: k.fs === undefined ? "fs-A" : k.fs, aktiv: true };
    const T = (window.__T = window.__T || { zeilen: [], art: "ok", ms: 0, laden: 0, gesendet: [], offen: [] });
    class Abf {
      constructor() { this.f = []; this.art = "select"; }
      select() { return this; } order() { return this; } limit(n) { this.n = n; return this; } eq(k, v) { this.f.push((r) => r[k] === v); return this; }
      insert(z) { this.art = "insert"; this.d = z; return this; } update(w) { this.art = "update"; this.d = w; return this; } delete() { this.art = "delete"; return this; }
      then(ok, nein) { return this.los().then(ok, nein); }
      async los() {
        if (this.art === "select" && this.n === 500) T.laden++;
        const art = T.art; if (T.ms) await new Promise((r) => setTimeout(r, T.ms));
        if (art === "netz") throw new TypeError("Failed to fetch"); if (art === "tabelle") return { data: null, error: { code: "PGRST205", message: "Could not find the table" } };
        const da = T.zeilen.filter((r) => this.f.every((f) => f(r)));
        if (this.art === "update") { T.gesendet.push(JSON.parse(JSON.stringify(this.d))); da.forEach((r) => Object.assign(r, JSON.parse(JSON.stringify(this.d)))); }
        if (this.art === "delete") T.zeilen = T.zeilen.filter((r) => !da.includes(r));
        return { data: JSON.parse(JSON.stringify(da)), error: null };
      }
    }
    getSupa = () => ({ from: () => new Abf(), auth: { signOut: async () => ({}), getSession: async () => ({ data: { session: null } }) } });
    window.open = (u) => { T.offen.push(u); return null; };
  }, { k, hell: x.hell !== false, gross: !!x.gross });
  h.start = async (zeilen = [], o = {}) => {
    await P.goto(BASIS + "index.html", { waitUntil: "load" }); await warte(350); await h.konto(o.konto);
    await P.evaluate(({ zeilen, o }) => { Object.assign(window.__T, { zeilen, art: o.art || "ok", ms: o.ms || 0 }); }, { zeilen, o });
    if (o.nur) return;
    await P.evaluate(() => tabGo("strecken")); await warte(o.ms || o.art ? 60 : 160);
    if (o.karte !== false) await h.karte();
  };
  h.tipp = async (s, ms = 60) => { await P.locator(s).first().tap(); await warte(ms); };
  h.karte = async () => { await h.tipp('[data-ansicht="karte"]', 120); };
  h.liste = async () => { await h.tipp('[data-ansicht="liste"]', 120); };
  h.text = (s = "#strGebiet") => P.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\u00a0/g, " ") : ""; }, s);
  h.sicht = () => P.evaluate(() => { const x = GB._(); return x && x.a ? { x: x.a.x, y: x.a.y, s: x.a.s, w: x.w, h: x.h, chip: x.chip } : null; });
  h.feld = () => P.evaluate(() => { const r = document.getElementById("gbKarte").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  h.hin = () => P.evaluate(() => { document.getElementById("gbKarte").scrollIntoView({ block: "center" }); });
  // Zeichen auf der Karte mit ihrer Mitte (relativ zur Karte); nur sichtbare
  h.zeichen = () => P.evaluate(() => { const k = document.getElementById("gbKarte").getBoundingClientRect(); return [...document.querySelectorAll("#gbKarte .gb-z")].map((z) => { const m = z.getCTM ? z.getScreenCTM() : null; return { x: m.e - k.left, y: m.f - k.top, f: m.a, n: +z.dataset.n, t: z.getAttribute("aria-label"), text: [...z.querySelectorAll("text")].filter((t) => !t.closest("symbol")).map((t) => t.textContent).join(""), ring: !!z.querySelector(".gb-ring"), use: [...z.querySelectorAll("use")].map((u) => u.getAttribute("href").slice(4)), tab: z.hasAttribute("tabindex") }; }).filter((z) => z.x >= 0 && z.y >= 0 && z.x <= k.width && z.y <= k.height); });
  h.finger = (art, pkt) => h.cdp.send("Input.dispatchTouchEvent", { type: art, touchPoints: pkt.map(([x, y], id) => ({ x, y, id })) });
  h.aufKarte = async (x, y, ms = 120) => { const k = await h.feld(); await P.touchscreen.tap(k.x + x, k.y + y); await warte(ms); };
  h.aufZeichen = async (z, ms = 260) => h.aufKarte(z.x, z.y, ms);
  h.zurueck = async (ms = 200) => { await P.evaluate(() => history.back()); await warte(ms); };
  h.blatt = () => P.evaluate(() => (document.getElementById("sheet").classList.contains("open") ? document.querySelector("#sheet .gb-blatt, #sheet").innerText : ""));
  h.gedeckt = () => P.evaluate(() => { const k = document.getElementById("gbKarte").getBoundingClientRect(), s = document.querySelector("#gbKarte .gb-ebene svg").getBoundingClientRect(); return s.left <= k.left + 1 && s.top <= k.top + 1 && s.right >= k.right - 1 && s.bottom >= k.bottom - 1; });
  h.bild = async (n) => { if (BILDER) await P.screenshot({ path: join(BILDER, n + ".png") }); };
  h.zu = () => ctx.close();
  return h;
}
const gleich = (a, b, t = 1e-6) => !!a && !!b && Math.abs(a.s / b.s - 1) < 1e-3 + t && Math.abs(a.x - b.x) * a.s < 1.5 && Math.abs(a.y - b.y) * a.s < 1.5;
const GOOGLE = /google|openstreetmap|apple/;
const teil = async (n, f) => { if (!dran(n)) return; try { await f(); } catch (x) { bad++; console.log(`FEHLER  ${n} abgebrochen: ${String(x && x.stack || x).slice(0, 500)}`); } };

/* ===== G1, G2 ===== */
await teil("G1", async () => {
  const h = await handy({ name: "G1" }); await h.start(demo(), { karte: false });
  ok("G1 Start ist die Liste, Umschalter da", await h.ev(() => !!document.getElementById("strListe") && document.querySelector('[data-ansicht="liste"]').getAttribute("aria-selected") === "true" && document.getElementById("fab").style.display !== "none"));
  await h.ev(() => { const q = document.getElementById("strSuche"); q.value = "e"; q.dispatchEvent(new Event("input")); document.querySelector('[data-zweck="innerorts"]').click(); }); await h.karte();
  const t = await h.text(); ok("G1 Karte zeigt Filterzeile", /Nur: Innerorts, Suche „e“/.test(t) && /Alle zeigen/.test(t), t);
  await h.tipp('[data-gbk="plus"]', 250); const a = await h.sicht(); await h.liste();
  ok("G1 zurück zur Liste: Zweck und Suche bleiben", await h.ev(() => document.getElementById("strSuche").value === "e" && document.querySelector('[data-zweck="innerorts"]').classList.contains("on")));
  await h.karte(); ok("G1 Ausschnitt bleibt beim Wechsel", gleich(a, await h.sicht()), [a, await h.sicht()]);
  await h.tipp('[data-gb="alle"]', 150); const t2 = await h.text(); ok("G1 „Alle zeigen“ leert Zweck und Suche", !/Nur:/.test(t2) && /6 Strecken/.test(t2), t2);
  ok("G1 Kopfzeile zeigt „Strecken“, große Überschrift nur für Vorleser", await h.ev(() => { const o = document.getElementById("tbTitle"), u = document.querySelector("#view h1"); return o.textContent === "Strecken" && !o.classList.contains("tb-doppelt") && u.getBoundingClientRect().width <= 1; }));
  await h.liste(); ok("G1 Liste: Kopfzeile wieder ohne Doppel", await h.ev(() => document.getElementById("tbTitle").classList.contains("tb-doppelt")));
  await h.zu();
});
await teil("G2", async () => {
  const vorNetz = fremd.length, h = await handy({ name: "G2" }), d = demo(); await h.start(d);
  const bau = GK.bauen(d), st = GK.stellen(bau.marken), t = await h.text();
  ok("G2 Zahlen stimmen mit dem Kern überein", bau.linien.length === 6 && t.includes(`6 Strecken, ${st.length} Stellen erfasst.`) && (await h.text(".gb-chips .str-z")).replace(/\s/g, "") === "Alle" + st.length, [t, st.length]);
  ok("G2 beide ehrlichen Sätze stehen immer da", t.includes("Wo nichts steht, weiß die App nichts. Dort können trotzdem Schilder sein.") && t.includes("Die Zeichen zeigen die Stelle nur ungefähr, nicht genau das Schild."), t);
  await h.tipp('[data-gbk="alles"]', 250);
  ok("G2 sechs Linien, kein S und kein Z", await h.ev(() => { const p = [...document.querySelectorAll("#gbKarte .gb-linien path")]; return Math.max(...p.map((x) => (x.getAttribute("d").match(/M/g) || []).length)) === 6 && ![...document.querySelectorAll("#gbKarte .gb-inhalt text")].some((x) => /[SZ]/.test(x.textContent)); }));
  ok("G2 höchstens 6 Pfade für Linien", (await h.ev(() => document.querySelectorAll("#gbKarte .gb-linien path").length)) <= 6);
  const neu = fremd.slice(vorNetz).filter((u) => GOOGLE.test(u)); ok("G2 keine Kartenanfrage", !neu.length, neu);
  await h.zu();
});

/* ===== G3 Größen ===== */
await teil("G3", async () => {
  for (const [b, hoch, art] of [[320, 568, "hell"], [360, 640, "hell"], [360, 640, "dunkel"], [360, 640, "groß"], [412, 915, "dunkel"], [568, 320, "hell"], [640, 360, "hell"], [640, 360, "dunkel"], [640, 360, "groß"], [800, 1100, "hell"]]) {
    const n = `${b}x${hoch} ${art}`, h = await handy({ name: "G3 " + n, b, h: hoch, hell: art !== "dunkel", gross: art === "groß", dpr: BILDER ? 2 : 1 }); await h.start(demo());
    const messung = () => h.ev(() => { const f = [], v = document.getElementById("view"), k = document.getElementById("gbKarte"), kopf = document.querySelector(".topbar").getBoundingClientRect(), leiste = document.getElementById("tabbar").getBoundingClientRect();
      if (v.scrollWidth > v.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1) f.push("Seite rollt seitlich");
      k.scrollIntoView({ block: "center" }); let r = k.getBoundingClientRect(); const oben = kopf.bottom, unten = leiste.top; const mitte = (oben + unten) / 2 - (r.top + r.bottom) / 2; v.scrollTop -= mitte; r = k.getBoundingClientRect();
      if (r.top < oben - 1 || r.bottom > unten + 1) f.push(`Karte verdeckt ${Math.round(r.top)}-${Math.round(r.bottom)} in ${Math.round(oben)}-${Math.round(unten)}`);
      const frei = unten - oben - r.height; if (frei < 40) f.push("nur " + Math.round(frei) + " px zum Rollen");
      const kn = [...k.querySelectorAll(".gb-k")].map((x) => x.getBoundingClientRect()); kn.forEach((x, i) => { if (x.width < 44 || x.height < 44) f.push("Knopf klein"); kn.forEach((y, j) => { if (j > i && x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom) f.push("Knöpfe überlappen"); }); });
      document.querySelectorAll("#strGebiet button, .str-ansicht button").forEach((x) => { const q = x.getBoundingClientRect(); if (q.height < 43.5) f.push("zu klein: " + x.textContent.trim() + " " + q.height); if (!x.closest(".gb-chips") && (q.left < -1 || q.right > innerWidth + 1)) f.push("abgeschnitten: " + x.textContent); if (x.scrollWidth > x.clientWidth + 1) f.push("Text zu breit: " + x.textContent.trim()); });
      if (document.getElementById("fab").style.display !== "none") f.push("schwebender Knopf"); 
      document.querySelectorAll("#gbKarte .gb-z").forEach((z) => { const m = z.getScreenCTM(); if (kn.some((q) => m.e > q.left && m.e < q.right && m.f > q.top && m.f < q.bottom)) f.push("Zeichen unter Knopf: " + z.getAttribute("aria-label")); });
      return f; });
    const f1 = await messung(), z1 = await h.zeichen(); await h.bild(`karte-${b}x${hoch}-${art}`);
    if (b === 320) ok("G3 320x568: beim Öffnen mindestens 3 Zeichen getrennt", z1.length >= 3, z1.length);
    await h.tipp('[data-gbk="alles"]', 250); const f2 = await messung(); await h.bild(`karte-alles-${b}x${hoch}-${art}`);
    ok(`G3 ${n}: Karte ganz sichtbar, nichts überlappt`, !f1.length && !f2.length, [f1, f2]);
    await h.ev(() => { const v = document.getElementById("view"); v.scrollTop = v.scrollHeight; }); await warte(80); await h.bild(`unten-${b}x${hoch}-${art}`);
    ok(`G3 ${n}: letzter Knopf liegt über der Reiterleiste`, await h.ev(() => { const x = [...document.querySelectorAll("#strGebiet button")].pop().getBoundingClientRect(); return x.bottom <= document.getElementById("tabbar").getBoundingClientRect().top; }));
    if (b === 360 || b === 640) { await h.hin(); const z = (await h.zeichen()).sort((p, q) => p.n - q.n)[0]; if (z) { await h.aufZeichen(z, 500); await h.bild(`blatt-${b}x${hoch}-${art}`); } }
    await h.zu();
  }
});

/* ===== G4 Finger ===== */
const KREUZ = () => [strecke("k1", [[-3000, 0], [3000, 0]], [["stopp", -2000, 0], ["ampel", -400, 0], ["ampel", 900, 0]]), strecke("k2", [[0, -3000], [0, 3000]], [["zebrastreifen", 0, 1500], ["kinder", 0, -1700]]), strecke("k3", [[-2500, -2500], [2500, 2500]], [["tempo30", 1500, 1500]]), strecke("k4", [[-2500, 2500], [2500, -2500]], [["kreisverkehr", -1500, 1500]])];
await teil("G4", async () => {
  const h = await handy({ name: "G4" }); await h.start(KREUZ()); await h.hin(); await h.tipp('[data-gbk="plus"]', 220); await h.tipp('[data-gbk="plus"]', 220); await h.hin();
  const k = await h.feld(), a = await h.sicht(), roll = await h.ev(() => document.getElementById("view").scrollTop), mx = k.x + k.w / 2, my = k.y + k.h / 2;
  await h.finger("touchStart", [[mx, my]]); for (let i = 1; i <= 6; i++) { await h.finger("touchMove", [[mx + i * 10, my + i * 8]]); await warte(20); }
  await warte(40); ok("G4 während des Schiebens berührt", await h.ev(() => GB.beruehrt())); await h.finger("touchEnd", []); await warte(80);
  const b = await h.sicht(); ok("G4 ein Finger schiebt 60/48 Pixel, Seite rollt nicht", Math.abs((a.x - b.x) * a.s - 60) < 2 && Math.abs((b.y - a.y) * a.s - 48) < 2 && (await h.ev(() => document.getElementById("view").scrollTop)) === roll && !(await h.ev(() => GB.beruehrt())) && !(await h.blatt()), [a, b]);
  // neben der Karte rollt die Seite
  await h.ev(() => { document.getElementById("view").scrollTop = 0; }); const y0 = await h.ev(() => Math.min(document.querySelector(".gb-text").getBoundingClientRect().top + 14, document.getElementById("tabbar").getBoundingClientRect().top - 12));
  await h.finger("touchStart", [[120, y0]]); for (let i = 1; i <= 8; i++) { await h.finger("touchMove", [[120, y0 - i * 15]]); await warte(20); } await h.finger("touchEnd", []); await warte(150);
  ok("G4 neben der Karte rollt die Seite", (await h.ev(() => document.getElementById("view").scrollTop)) > 20);
  await h.hin(); await h.tipp('[data-gbk="alles"]', 250); const q = await h.feld(), cx = q.x + 150, cy = q.y + 140;
  // Zwei Finger, dann einen heben: kein Sprung
  const c = await h.sicht(), unter = (s, x, y) => [s.x + (x - s.w / 2) / s.s, s.y - (y - s.h / 2) / s.s];
  await h.finger("touchStart", [[cx - 30, cy], [cx + 30, cy]]); for (let i = 1; i <= 6; i++) { await h.finger("touchMove", [[cx - 30 - i * 5, cy], [cx + 30 + i * 5, cy]]); await warte(20); } await warte(60);
  const d = await h.sicht(), p1 = unter(c, 150, 140), p2 = unter(d, 150, 140); ok("G4 zwei Finger verdoppeln, Ort unter der Mitte bleibt", Math.abs(d.s / c.s - 2) < 0.05 && Math.hypot(p1[0] - p2[0], p1[1] - p2[1]) * d.s < 2, [c, d, p1, p2]);
  const einer = (dx) => h.cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: cx + 60 + dx, y: cy, id: 1 }] });
  await h.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [{ x: cx - 60, y: cy, id: 0 }] }); await warte(60); /* hebt nur diesen Finger */ const e1 = await h.sicht(); await einer(10); await einer(20); await warte(60); const e2 = await h.sicht();
  ok("G4 einen Finger heben: kein Sprung, der andere schiebt weiter", gleich(d, e1) && Math.abs((e1.x - e2.x) * e1.s - 20) < 2 && e1.s === e2.s, [d, e1, e2]);
  await h.finger("touchEnd", []); await warte(100); ok("G4 danach kein Tipp ausgelöst", !(await h.blatt()));
  // eine ganze Kartenbreite in einem Zug
  await h.tipp('[data-gbk="alles"]', 220); for (let i = 0; i < 3; i++) await h.tipp('[data-gbk="plus"]', 220); await h.hin(); const r = await h.feld(); let leer = 0;
  await h.finger("touchStart", [[r.x + 4, r.y + 100]]); for (let i = 1; i <= 16; i++) { await h.finger("touchMove", [[r.x + 4 + i * 20, r.y + 100 + i * 9]]); await warte(18); if (!(await h.gedeckt())) leer++; } ok("G4 ganze Breite schieben: keine ungezeichnete Fläche", !leer, leer); await h.finger("touchEnd", []);
  leer = 0; for (let i = 0; i < 2; i++) await h.tipp('[data-gbk="plus"]', 220); await h.finger("touchStart", [[r.x + 10, r.y + 150], [r.x + 310, r.y + 150]]); for (let i = 1; i <= 14; i++) { await h.finger("touchMove", [[r.x + 10 + i * 10, r.y + 150], [r.x + 310 - i * 10, r.y + 150]]); await warte(18); if (!(await h.gedeckt())) leer++; } ok("G4 weit verkleinern: keine ungezeichnete Fläche", !leer, leer); await h.finger("touchEnd", []);
  // Tastentipp am Handy: pointercancel endet ohne Tipp
  await h.finger("touchStart", [[r.x + 100, r.y + 100]]); await h.finger("touchCancel", []); await warte(80); ok("G4 Abbruch durch das Handy: kein Tipp, nichts berührt", !(await h.blatt()) && !(await h.ev(() => GB.beruehrt())));
  await h.zu();
  // Gruppe aufziehen und halten
  const g = await handy({ name: "G4b" }); await g.start([strecke("a", [[-1500, 0], [1500, 0]], [["stopp", -60, 0], ["ampel", 60, 0]]), strecke("b", [[0, -1500], [0, 1500]])]); await g.hin(); await g.tipp('[data-gbk="alles"]', 220);
  const z = (await g.zeichen())[0], f = await g.feld(), X = f.x + z.x, Y = f.y + z.y; await g.finger("touchStart", [[X - 20, Y], [X + 20, Y]]); for (let i = 1; i <= 10; i++) { await g.finger("touchMove", [[X - 20 - i * 12, Y], [X + 20 + i * 12, Y]]); await warte(16); } await warte(220);
  const m = await g.zeichen(); ok("G4 Gruppe teilt sich vor dem Loslassen, Schilder wieder 26 px", z.n === 2 && m.length === 2 && m.every((q) => q.n === 1 && Math.abs(q.f - 1) < 0.02), [z, m]);
  const vor = await g.sicht(); for (let i = 1; i <= 4; i++) { await g.finger("touchMove", [[X - 140 + i * 10, Y], [X + 140 + i * 10, Y]]); await warte(20); } await warte(40); const nach = await g.sicht(); ok("G4 die Geste läuft danach weiter", (vor.x - nach.x) * vor.s > 30, [vor, nach]); await g.finger("touchEnd", []); await g.zu();
});

/* ===== G5 Knöpfe ===== */
await teil("G5", async () => {
  const h = await handy({ name: "G5" }), weit = KREUZ().concat(strecke("fern", [[3000, 0], [40000, 0]])); await h.start(weit); await h.hin(); await h.tipp('[data-gbk="alles"]', 250);
  const a = await h.sicht(); ok("G5 „−“ ist an der Grenze gesperrt", await h.ev(() => document.querySelector(".gb-minus").disabled && !document.querySelector(".gb-plus").disabled));
  ok("G5 „Alles“ zeigt jede Linie", await h.ev(() => { const x = GB._(); return x.daten.bau.linien.every((l) => l.xy.every(([X, Y]) => { const px = (X - x.a.x) * x.a.s + x.w / 2, py = (x.a.y - Y) * x.a.s + x.h / 2; return px >= -1 && px <= x.w + 1 && py >= -1 && py <= x.h + 1; })); }));
  await h.ev(async () => { for (let i = 0; i < 5; i++) { document.querySelector(".gb-plus").click(); await new Promise((r) => setTimeout(r, 100)); } }); await warte(250); const b = await h.sicht(); ok("G5 „+“ fünfmal im Abstand von 100 ms zählt fünfmal", Math.abs(b.s / a.s - 32) < 0.1, b.s / a.s);
  for (let i = 0; i < 6; i++) await h.ev(() => document.querySelector(".gb-plus").click()); ok("G5 „+“ ist bei der größten Stufe gesperrt", (await h.sicht()).s === 1.5 && (await h.ev(() => document.querySelector(".gb-plus").disabled)));
  ok("G5 nur drei Knöpfe auf der Karte, keine Randpfeile", (await h.ev(() => document.querySelectorAll("#gbKarte button").length)) === 3); await h.zu();
});

/* ===== G6, G7, G14 Tippen ===== */
const STADT = () => [
  strecke("s1", [[-1000, 0], [1000, 0]], [["stopp", 0, 0, { notiz: "Muster eins" }], ["stopp", 600, 0], ["stopp", 680, 0], ["stopp", 760, 0]]),
  strecke("s2", [[-1000, 4], [1000, 4]], [["stopp", 8, 4, { notiz: "Muster zwei" }], ["vorfahrt_achten", -600, 4], ["zebrastreifen", -590, 4]]),
  strecke("s3", [[-1000, -4], [1000, -4]], [["stopp", -8, -4]]),
  strecke("s4", [[0, -900], [0, -100]]), strecke("s5", [[0, 900], [0, 100]], [["baustelle", 0, 700, { bis: "2020-01-31" }]])];
await teil("G6", async () => {
  const h = await handy({ name: "G6", dpr: BILDER ? 2 : 1 }); await h.start(STADT()); await h.hin(); let z = await h.zeichen();
  const drei = z.find((q) => q.n === 3), eins = z.find((q) => /in 3 Strecken/.test(q.t)); ok("G6 Gruppe aus 3 Stopp-Stellen: Stopp-Schild mit 3", drei && drei.text === "3" && drei.use.join() === "stopp", z);
  ok("G6 einzelne Stelle aus 3 Strecken trägt keine Zahl", eins && eins.n === 1 && !eins.text, eins); await h.bild("g6-stadt");
  await h.aufZeichen(eins, 450); let b = await h.blatt(); ok("G6 Blatt: alle Einträge und Notizen, nirgends Fahrtrichtung", /In 3 Strecken eingetragen/.test(b) && ["Musterrunde s1", "Musterrunde s2", "Musterrunde s3", "Muster eins", "Muster zwei", "In Google Maps ansehen"].every((t) => b.includes(t)) && (b.match(/Strecke ›/g) || []).length === 3 && !/Fahrtrichtung/.test(b), b);
  ok("G6 gewählte Stelle hat einen Ring", (await h.zeichen()).filter((q) => q.ring).length === 1); await h.bild("g6-blatt");
  await h.zurueck(350); const s = await h.sicht(); await h.aufZeichen((await h.zeichen()).find((q) => q.n === 3), 300); z = await h.zeichen();
  ok("G6 Tipp auf Gruppe teilt sie, kein Blatt", (await h.sicht()).s > s.s && !(await h.blatt()) && z.filter((q) => q.use.includes("stopp") && q.n < 3).length >= 2, z);
  // Vorfahrt achten und Zebrastreifen 10 m auseinander: nebeneinander, Blatt öffnet sofort
  await h.tipp('[data-gbk="alles"]', 250); await h.aufZeichen((await h.zeichen()).find((q) => /Zebrastreifen/.test(q.t)), 450); b = await h.blatt(); z = (await h.zeichen()).find((q) => /Zebrastreifen/.test(q.t));
  ok("G6 unteilbare Gruppe: größte Stufe und Auswahl sofort offen", (await h.sicht()).s === 1.5 && /2 Stellen/.test(b) && /Vorfahrt achten/.test(b) && /Zebrastreifen/.test(b), b); ok("G6 beide Schilder nebeneinander, ohne Zahl", z && z.use.length === 2 && !z.text, z); await h.bild("g6-auswahl");
  await h.tipp('[data-gbst="1"]', 500); ok("G6 Auswahl öffnet die Stelle", /In 1 Strecke eingetragen/.test(await h.blatt())); await h.zurueck(350); ok("G6 Zurück zeigt erst die Auswahl", /2 Stellen/.test(await h.blatt())); await h.zurueck(350); ok("G6 dann ist das Blatt zu", !(await h.blatt()));
  // Linie und Leere
  await h.tipp('[data-gbk="alles"]', 250); const p = await h.ev(() => { const x = GB._(), [X, Y] = x.daten.bau.ebene.zu([50 - 500 / 111194.9, 9]); return [(X - x.a.x) * x.a.s + x.w / 2, (x.a.y - Y) * x.a.s + x.h / 2, (-500 - 0) * x.a.s]; });
  await h.aufKarte(p[0] + 5, p[1], 450); b = await h.blatt(); ok("G6 Tipp auf Linie nennt die Strecke", /Musterrunde s4/.test(b) && /Noch keine Schilder/.test(b) && /Strecke öffnen/.test(b) && (await h.text(".gb-kopf h2")) === "Musterrunde s4", b); ok("G6 gewählte Linie ist kräftiger", (await h.ev(() => !!document.querySelector('.gb-linien path[stroke-width="4"][stroke-dasharray="4 8"]')))); await h.bild("g6-linie"); await h.zurueck(350);
  const u = await h.ev(() => { const x = GB._(), [X, Y] = x.daten.bau.ebene.zu([50, 9 - 300 / 71474]); return [(X - x.a.x) * x.a.s + x.w / 2, (x.a.y - Y) * x.a.s + x.h / 2]; }); await h.aufKarte(u[0], u[1], 450); b = await h.blatt(); ok("G6 mehrere Linien: alle Namen", /3 Strecken liegen hier/.test(b) && /4 Schilder/.test(b), b); await h.zurueck(350);
  await h.aufKarte(p[0] + 90, p[1] + 10, 300); ok("G6 ins Leere tippen: nichts", !(await h.blatt()));
  await h.aufZeichen((await h.zeichen()).find((q) => /Baustelle/.test(q.t)), 450); ok("G6 Baustelle vorbei", /war bis 31\.01\.2020 eingetragen, vielleicht vorbei/.test(await h.blatt()), await h.blatt()); await h.zurueck(300);
  // Doppeltipp öffnet keine Strecke
  const e = await h.zeichen(), ein = e.find((q) => q.n === 1), kf = await h.feld(); await h.page.touchscreen.tap(kf.x + ein.x, kf.y + ein.y); await warte(90); await h.page.touchscreen.tap(kf.x + ein.x, kf.y + ein.y); await warte(400); ok("G6 Doppeltipp öffnet keine Strecke", await h.ev(() => !!document.getElementById("gbKarte"))); await h.zu();
  // Baustelle mit verschiedenen Daten: Datum am Eintrag
  const v = await handy({ name: "G6b" }); await v.start([strecke("x1", [[-500, 0], [500, 0]], [["baustelle", 0, 0, { bis: "2020-01-31" }], ["neues_schild", 300, 0]]), strecke("x2", [[-500, 5], [500, 5]], [["baustelle", 5, 5, { bis: "2099-01-31" }]])]); await v.hin();
  await v.aufZeichen((await v.zeichen()).find((q) => /Baustelle/.test(q.t)), 450); b = await v.blatt(); ok("G6 Baustelle mit verschiedenen Daten: Datum an jedem Eintrag, nicht im Kopf", /war bis 31\.01\.2020/.test(b) && /gilt bis 31\.01\.2099/.test(b) && !(await v.ev(() => /31\.01/.test(document.querySelector(".gb-kopf").innerText))), b); await v.zurueck(300);
  await v.aufZeichen((await v.zeichen()).find((q) => /Anderes/.test(q.t)), 450); ok("G6 unbekannter Code: „Anderes Schild“, Chip „Anderes“", /Anderes Schild/.test(await v.blatt()) && /Anderes/.test(await v.text(".gb-chips"))); await v.zu();
});
await teil("G7", async () => {
  const h = await handy({ name: "G7" }); await h.start([strecke("m1", [[-1500, 0], [1500, 0]], [["stopp", 0, 0], ["stopp", 60, 0], ["zebrastreifen", 20, 0], ["zebrastreifen", 45, 0], ["zebrastreifen", 75, 0], ["stopp", 1200, 0], ["ampel", -1200, 0]]), strecke("m2", [[0, -1500], [0, 1500]], [["stopp", 0, 1300]])]); await h.hin(); await h.tipp('[data-gbk="alles"]', 250);
  const vor = [await h.sicht(), await h.text(".gb-text"), await h.ev(() => document.querySelector(".gb-linien").outerHTML.length)]; ok("G7 gemischte Gruppe zeigt 5", (await h.zeichen()).some((q) => q.n === 5 && q.text === "5"), await h.zeichen());
  await h.tipp('[data-gbchip="stopp"]', 120); const z = await h.zeichen(); ok("G7 Chip „Stopp“: nur Stopp, Gruppe zeigt 2", z.every((q) => q.use.join() === "stopp") && z.some((q) => q.n === 2 && q.text === "2"), z);
  ok("G7 Ausschnitt, Text und Linien bleiben", gleich(vor[0], await h.sicht()) && vor[1] === (await h.text(".gb-text")) && vor[2] === (await h.ev(() => document.querySelector(".gb-linien").outerHTML.length)));
  const summe = z.reduce((s, q) => s + q.n, 0), chip = Number((await h.text('[data-gbchip="stopp"] b'))); ok("G7 Summe aller Zeichen = Zahl am Chip", summe === chip && chip === 4, [summe, chip]);
  await h.aufZeichen(z.find((q) => q.n === 2), 450); let b = await h.blatt(); if (!b) { const g = (await h.zeichen()).filter((q) => q.n === 1); ok("G7 geteilt: nur Stopp zu sehen", g.length >= 2 && g.every((q) => /^Stopp/.test(q.t)), g); } else ok("G7 Auswahl nennt nur Stopp", !/Zebra/.test(b), b); await h.zu();
});
await teil("G14", async () => {
  const boese = `<img src=x onerror="window.__boese=1">"'&`, lang = "Musterstraßenbahnhaltestellenverzeichnis".repeat(2).slice(0, 78), h = await handy({ name: "G14" });
  const a = strecke("b1", [[-500, 0], [500, 0]], [["stopp", 0, 0, { notiz: boese }], [boese, 300, 0, { notiz: lang }]], { name: boese + " x" }), b = strecke('b2"><i>', [[-500, 5], [500, 5]], [["stopp", 5, 5, { notiz: lang + lang.slice(0, 60) }]], { name: lang }); await h.start([a, b]); await h.hin();
  await h.aufZeichen((await h.zeichen()).find((q) => /Stopp/.test(q.t)), 450); const t = await h.blatt(); ok("G14 Name und Notiz stehen als Text da", t.includes(boese) && t.includes(lang), t); ok("G14 langes Wort läuft nicht über", await h.ev(() => { const s = document.getElementById("sheet"); return s.scrollWidth <= s.clientWidth + 1; })); await h.zurueck(300);
  await h.aufZeichen((await h.zeichen()).find((q) => /Anderes/.test(q.t)), 450); await h.zurueck(300); const u = await h.ev(() => { const x = GB._(), [X, Y] = x.daten.bau.linien[0].xy[4]; return [(X - x.a.x) * x.a.s + x.w / 2, (x.a.y - Y) * x.a.s + x.h / 2]; }); await h.aufKarte(u[0], u[1], 450); ok("G14 Linien-Blatt ohne Überlauf", /2 Strecken liegen hier/.test(await h.blatt()) && (await h.ev(() => { const s = document.getElementById("sheet"); return s.scrollWidth <= s.clientWidth + 1; }))); await h.zurueck(300);
  await h.liste(); await h.ev((q) => { const i = document.getElementById("strSuche"); i.value = q; i.dispatchEvent(new Event("input")); }, boese); await h.karte(); ok("G14 Suche mit Zeichen: als Text in der Filterzeile", (await h.text()).includes(boese)); ok("G14 kein Skript ausgeführt", !(await h.ev(() => window.__boese)) && !(await h.ev(() => document.querySelectorAll('#view img[src="x"], #sheet img[src="x"]').length))); await h.zu();
});

/* ===== G8 Zurück ===== */
await teil("G8", async () => {
  const h = await handy({ name: "G8" }); await h.start(STADT(), { nur: true }); await h.ev(() => { routeStats(); tabGo("strecken"); }); await warte(200); await h.karte(); await h.hin(); await h.tipp('[data-gbk="plus"]', 250); const a = await h.sicht(), eins = (await h.zeichen()).find((q) => q.n === 1);
  await h.aufZeichen(eins, 450); await h.zurueck(350); ok("G8 Zurück schließt nur das Blatt, Ring weg", !(await h.blatt()) && gleich(a, await h.sicht()) && !(await h.zeichen()).some((q) => q.ring));
  await h.aufZeichen(eins, 500); await h.page.touchscreen.tap(180, 70); await warte(350); ok("G8 Tippen daneben: Blatt zu, Ring weg", !(await h.blatt()) && !(await h.zeichen()).some((q) => q.ring));
  await h.aufZeichen(eins, 500); await h.tipp("[data-gbstr]", 300); ok("G8 „Strecke ›“ öffnet die Strecke", await h.ev(() => !!document.querySelector(".str-d-titel")) && !(await h.blatt()));
  await h.zurueck(300); ok("G8 Zurück: Karte am selben Ausschnitt", gleich(a, await h.sicht()) && !(await h.zeichen()).some((q) => q.ring), [a, await h.sicht()]);
  await h.zurueck(300); ok("G8 noch einmal Zurück: vorige Seite", await h.ev(() => !document.getElementById("strGebiet") && document.getElementById("tbTitle").textContent !== "Strecken")); await h.zu();
});

/* ===== G9 leere Lagen ===== */
await teil("G9", async () => {
  let h = await handy({ name: "G9" }); await h.start([]); let t = await h.text(); ok("G9 geladen, 0 Strecken", /^Noch keine Karte\. Nimm eine Strecke auf/.test(t) && /Strecke aufnehmen/.test(t) && !(await h.ev(() => !!document.getElementById("gbKarte"))), t); await h.zu();
  h = await handy({ name: "G9b" }); await h.start(demo(), { ms: 900, karte: false }); await h.karte(); const alle = []; for (let i = 0; i < 12; i++) { alle.push(await h.text()); await warte(110); } ok("G9 langsames Laden: erst „Strecken laden …“, nie „nicht da“, dann die Karte", /Strecken laden …/.test(alle[0]) && !alle.some((x) => /nicht da|0 Strecken/.test(x)) && /6 Strecken/.test(alle[11]), [alle[0], alle[11]]); ok("G9 nur einmal geladen", (await h.ev(() => __T.laden)) === 1, await h.ev(() => __T.laden)); await h.zu();
  h = await handy({ name: "G9c" }); await h.start(demo(), { art: "netz", ms: 300, karte: false }); await warte(500); const n0 = await h.ev(() => __T.laden); await h.karte(); ok("G9 Laden läuft: Text", /Strecken laden …/.test(await h.text()), await h.text()); await warte(700); t = await h.text(); ok("G9 Laden scheitert: Text wechselt", /Die Strecken sind gerade nicht da\. Dafür braucht die App einmal Internet\./.test(t) && /Nochmal laden/.test(t), t); await warte(900); ok("G9 höchstens ein Ladeversuch je Tippen", (await h.ev(() => __T.laden)) === n0 + 1, [n0, await h.ev(() => __T.laden)]);
  await h.tipp('[data-gb="laden"]', 60); ok("G9 „Nochmal laden“ zeigt „Strecken laden …“", /Strecken laden …/.test(await h.text())); await warte(600); ok("G9 ohne Netz: Meldung, ein Versuch", /Gerade kein Internet\./.test(await h.text("#toast")) && /nicht da/.test(await h.text()) && (await h.ev(() => __T.laden)) === n0 + 2);
  // läuft schon ein Laden, das klappt: keine Meldung
  await h.ev(() => { document.getElementById("toast").textContent = ""; __T.art = "ok"; __T.ms = 700; STR.laden(true); }); await h.tipp('[data-gb="laden"]', 1300); ok("G9 „Nochmal laden“ während eines laufenden Ladens: Karte da, keine Meldung", /6 Strecken/.test(await h.text()) && !/Internet/.test(await h.text("#toast")), [await h.text(), await h.text("#toast")]);
  await h.liste(); await h.ev(() => { const q = document.getElementById("strSuche"); q.value = "gibtesnicht"; q.dispatchEvent(new Event("input")); }); await h.karte(); t = await h.text(); ok("G9 Filter ohne Treffer", /Keine Strecke passt zu dieser Auswahl\./.test(t) && !(await h.ev(() => !!document.getElementById("gbKarte"))), t); await h.tipp('[data-gb="alle"]', 150); ok("G9 „Alle zeigen“ holt die Karte", /6 Strecken/.test(await h.text())); await h.zu();
  h = await handy({ name: "G9d" }); await h.start([Object.assign(strecke("kaputt", [[0, 0], [100, 0]]), { punkte: [] })]); ok("G9 alle Linien kaputt", /Diese Strecken lassen sich nicht zeichnen\./.test(await h.text()) && !(await h.ev(() => !!document.querySelector("#strGebiet button"))), await h.text()); await h.zu();
  h = await handy({ name: "D1k" }); await h.start([strecke("allein", [[0, 0], [900, 300]])]);
  { const r = await h.ev(() => { const b = { typ: "stopp", lat: 50, lon: 8, m: 100, notiz: "" }; const basis = { name: "Muster", zwecke: [], markierungen: [b] };
      const lauf = (meins, frisch) => { const z = STR._zusammenfuehren(basis, { name: "Muster", zwecke: [], merk: [Object.assign({ _b: 0 }, b, meins)] }, { name: "Muster", zwecke: [], markierungen: frisch }); return [z.merk.length, z.konflikt]; };
      return { geloescht: lauf({ notiz: "Muster" }, []), ruhig: lauf({}, []), normal: lauf({ notiz: "Muster" }, [b]) }; });
    ok("D1 Schild woanders gelöscht, hier geändert: bleibt, mit Hinweis; sonst kein Hinweis", JSON.stringify(r) === '{"geloescht":[1,true],"ruhig":[0,false],"normal":[1,false]}', JSON.stringify(r));
  }
  await h.zu();
  h = await handy({ name: "G9e" }); await h.start([strecke("allein", [[0, 0], [900, 300]])]); t = await h.text(); ok("G9 eine Strecke ohne Schilder: Karte „Noch keine Schilder“, ein Satz darunter, sonst nichts", (await h.text(".gb-anfang")).replace(/\n+/g, "\n") === "Noch keine Schilder\nÖffne eine eigene Strecke, tippe auf Bearbeiten und dann auf Schild nachtragen." && (await h.text(".gb-text")) === "Das ist 1 Strecke der Fahrschule von oben, ohne Straßen." && !(await h.ev(() => !!document.querySelector(".gb-chips"))) && (await h.ev(() => !!document.querySelector('.gb-linien path[stroke-width="2.5"][stroke-dasharray="3 5"]'))), t); await h.zu();
  h = await handy({ name: "G9g" }); await h.start(demo().slice(0, 5).map((s) => Object.assign(s, { markierungen: [] }))); ok("G9 fünf Strecken ohne Schilder: Zahl im Satz, Hinweis über der Zeichnung", (await h.text(".gb-text")) === "Das sind 5 Strecken der Fahrschule von oben, ohne Straßen." && (await h.ev(() => document.querySelector(".gb-anfang").getBoundingClientRect().bottom <= document.getElementById("gbKarte").getBoundingClientRect().top))); await h.zu();
  h = await handy({ name: "G9f" }); await h.start(KREUZ().concat(strecke("fern1", [[20000, 0], [26000, 0]]), strecke("fern2", [[20000, 900], [26000, 900]]))); t = await h.text(); const p1 = t.indexOf("Tippe auf „Alles“, dann siehst du das ganze Gebiet."), p2 = t.indexOf("Gestrichelt: Hier hat noch niemand Schilder eingetragen (2 Strecken)."); ok("G9 „Alles“ und „Gestrichelt“ stehen beide da, in dieser Reihenfolge", p1 > 0 && p2 > p1, t);
  await h.tipp('[data-gbk="alles"]', 250); t = await h.text(".gb-text"); ok("G9 alles im Bild: kein „Tippe auf Alles“, bei Gruppen der Satz zur Zahl", !/Tippe auf „Alles“/.test(t) && /Eine Zahl heißt: so viele Stellen\. Tippe darauf\./.test(t) === (await h.zeichen()).some((q) => q.n > 1 && q.text), t); await h.zu();
});

/* ===== G10 offline ===== */
await teil("G10", async () => {
  const h = await handy({ name: "G10" }); await h.start(demo()); await h.page.reload({ waitUntil: "load" }); await warte(350); await h.konto(); await h.ev(() => { __T.art = "netz"; tabGo("strecken"); }); await warte(150); ok("G10 nach App-Start wieder die Liste", await h.ev(() => !!document.getElementById("strListe"))); await h.karte(); await warte(200);
  ok("G10 offline mit Speicher: Karte da, „zuletzt geladene Stand“", /6 Strecken/.test(await h.text()) && /Das ist der zuletzt geladene Stand\./.test(await h.text()) && (await h.zeichen()).length > 2);
  await h.ev((d) => { __T.art = "ok"; __T.zeilen = d; tabGo("strecken"); }, demo()); await warte(350); ok("G10 nach dem Laden verschwindet der Satz", !/zuletzt geladene/.test(await h.text()) && /6 Strecken/.test(await h.text()));
  await h.page.reload({ waitUntil: "load" }); await warte(350); await h.konto(); await h.ev((d) => { __T.zeilen = d; __T.ms = 800; tabGo("strecken"); document.querySelector('[data-ansicht="karte"]').click(); }, demo()); let t = await h.text(); ok("G10 langsames Netz mit Speicher: Karte sofort", /6 Strecken/.test(t) && /zuletzt geladene/.test(t) && !/Strecken laden/.test(t), t); await warte(1100); ok("G10 danach frischer Stand", !/zuletzt geladene/.test(await h.text())); await h.zu();
  const viele = (n, lang) => Array.from({ length: n }, (_, i) => strecke("v" + i, [[(i % 25) * 200, Math.floor(i / 25) * 200], [(i % 25) * 200 + 150, Math.floor(i / 25) * 200 + 60]], i % 7 ? [] : [["ampel", (i % 25) * 200, Math.floor(i / 25) * 200]], lang ? { name: "Muster ".repeat(11), verfasser_vorname: "Muster ".repeat(70) } : {}));
  for (const n of [500, 499]) { const g = await handy({ name: "G10-" + n }); await g.start(viele(n, true)); await warte(300); t = await g.text(); ok(`G10 ${n} Strecken: Hinweis ${n === 500 ? "da" : "nicht da"}`, /500 neuesten/.test(t) === (n === 500) && t.includes(n + " Strecken"), t);
    if (n === 500) { ok("G10 Liste ist zu groß für den Handy-Speicher", (await g.ev(() => localStorage.getItem("kompass-strecken-v1"))) === null); await g.page.reload({ waitUntil: "load" }); await warte(350); await g.konto(); await g.ev(() => { __T.art = "netz"; tabGo("strecken"); }); await warte(150); await g.karte(); await warte(300); ok("G10 zu große Liste, Neustart ohne Netz: „gerade nicht da“, keine leere Karte", /Die Strecken sind gerade nicht da/.test(await g.text()) && !(await g.ev(() => !!document.getElementById("gbKarte")))); } await g.zu(); }
});

/* ===== G11 neue Daten ===== */
await teil("G11", async () => {
  const h = await handy({ name: "G11" }), neu = strecke("neu", [[-900, 300], [900, 300]], [["kinder", 0, 300]]); await h.start(STADT()); await h.hin(); await h.tipp('[data-gbk="plus"]', 250); const k = await h.feld(); let a = await h.sicht();
  const laden = (z) => h.ev((z) => { if (z) __T.zeilen = z; return STR.laden(true).then(() => { if (GB.beruehrt()) GB.danach(() => STR.liste()); else STR.liste(); }); }, z);
  await h.finger("touchStart", [[k.x + 100, k.y + 200]]); for (let i = 1; i <= 4; i++) { await h.finger("touchMove", [[k.x + 100 + i * 8, k.y + 200]]); await warte(18); } await laden(STADT().concat(neu)); ok("G11 Finger liegt: noch der alte Stand", /5 Strecken/.test(await h.text())); await h.finger("touchMove", [[k.x + 150, k.y + 200]]); await warte(60); const m = await h.sicht(); ok("G11 die Geste läuft weiter", Math.abs((a.x - m.x) * a.s - 50) < 3, [a, m]); await h.finger("touchEnd", []); await warte(200); ok("G11 nach dem Loslassen neuer Stand, Ausschnitt bleibt", /6 Strecken/.test(await h.text()) && gleich(m, await h.sicht()), [m, await h.sicht()]);
  // Blatt offen, neue Daten
  const eins = (await h.zeichen()).find((q) => /in 3 Strecken/.test(q.t)); await h.aufZeichen(eins, 450); a = await h.sicht(); const vier = strecke("0vier", [[-1000, 8], [1000, 8]], [["stopp", -12, -6]]); await laden(STADT().concat(neu, vier)); await warte(150);
  ok("G11 Blatt bleibt offen, Ring und Ausschnitt bleiben", /In 3 Strecken/.test(await h.blatt()) && (await h.zeichen()).filter((q) => q.ring && /in 4 Strecken/.test(q.t)).length === 1 && gleich(a, await h.sicht()), await h.zeichen()); await h.tipp("[data-gbstr]", 300); ok("G11 Blatt bleibt bedienbar", await h.ev(() => !!document.querySelector(".str-d-titel"))); await h.zurueck(250);
  // Tastatur-Fokus
  await h.ev(() => [...document.querySelectorAll(".gb-z[tabindex]")].find((z) => /in 4 Strecken/.test(z.getAttribute("aria-label"))).focus()); await laden(STADT().concat(neu)); await warte(100); ok("G11 Fokus bleibt auf demselben Zeichen", /Stopp, in 3 Strecken/.test(await h.ev(() => document.activeElement.getAttribute("aria-label") || "")), await h.ev(() => document.activeElement.outerHTML.slice(0, 200)));
  // Bearbeiten zweimal am selben Tag
  for (const typ of ["ampel", "tempo30"]) { await h.ev(() => routeStreckeDetail("neu")); await warte(100); await h.tipp("#strBearb", 200); await h.ev(() => document.querySelector("[data-ssmk]").click()); await warte(300); await h.ev((t) => document.querySelector(`[data-swk="${t}"]`).click(), typ); await warte(150); await h.ev(() => document.getElementById("swOk").click()); await warte(150); await h.ev(() => document.getElementById("ssOk").click()); await warte(250); await h.ev(() => tabGo("strecken")); await warte(200); const c = await h.text(".gb-chips"); ok(`G11 bearbeitet (${typ}): neuer Stand, altes Schild weg`, c.includes(SK.schild(typ).t) && !/Kinder/.test(c) && (typ !== "tempo30" || !/Ampel/.test(c)), c); }
  await h.tipp('[data-gbchip="tempo30"]', 100); a = await h.sicht(); await h.ev(() => tabGo("heute")); await warte(100); await h.ev(() => tabGo("strecken")); await warte(200); ok("G11 anderer Reiter und zurück: Gebietskarte am alten Ausschnitt", gleich(a, await h.sicht()));
  await h.ev(() => routeStreckeDetail("neu")); await warte(100); await h.tipp("#strLoeschen", 350); await h.ev(() => tabGo("strecken")); await warte(200); ok("G11 gelöscht: Strecke und Schild weg, Chip wieder „Alle“", /5 Strecken/.test(await h.text()) && !/Tempo 30/.test(await h.text(".gb-chips")) && (await h.sicht()).chip === "");
  // Nachtrag 0.2: Zweck-Filter, Zweck wird entfernt
  await h.ev(() => { __T.zeilen[0].zwecke = ["vorfahrt"]; __T.zeilen[1].zwecke = ["vorfahrt"]; }); await laden(); await h.liste(); await h.tipp('[data-zweck="vorfahrt"]', 120); await h.karte(); const v1 = await h.text(".gb-text"); await h.ev(() => { __T.zeilen[1].zwecke = ["innerorts"]; }); await laden(); await warte(100); const v2 = await h.text(".gb-text"); ok("G11 Zweck entfernt: Linie, Stellen und Zahlen dieser Strecke sind weg", /2 Strecken, 5 Stellen|2 Strecken, 6 Stellen/.test(v1) && /1 Strecke, 4 Stellen/.test(v2) && !/Zebra/.test(await h.text(".gb-chips")) && (await h.ev(() => GB._().daten.bau.linien.length)) === 1, [v1, v2]); await h.zu();
});

/* ===== G12, G13 Konten und Rollen ===== */
await teil("G12", async () => {
  const h = await handy({ name: "G12" }), fremde = strecke("f1", [[50000, 0], [51000, 0]], [["ampel", 50500, 0]], { fahrschule_id: "fs-B", name: "Andere Musterschule" }); await h.start(STADT().concat(fremde)); await h.tipp('[data-gbk="plus"]', 200); await h.tipp('[data-gbk="plus"]', 200); await h.tipp('[data-gbchip="stopp"]', 80); const a = await h.sicht();
  for (const [n, k] of [["dieselbe Fahrschule", { id: "u-2" }], ["andere Fahrschule", { id: "u-3", fs: "fs-B" }]]) { await h.ev(() => { STR.vergessen(); }); await h.konto(k); await h.ev(() => tabGo("strecken")); await warte(250); ok(`G12 ${n}: Liste ist vorn`, await h.ev(() => !!document.getElementById("strListe"))); await h.karte(); const s = await h.sicht(), x = await h.ev(() => GB._().daten.bau.linien.map((l) => l.id)); ok(`G12 ${n}: kein alter Ausschnitt, kein alter Chip, keine fremde Linie`, s.chip === "" && !gleich(a, s) && (k.fs ? x.join() === "f1" : !x.includes("f1")), [s, x]); }
  await h.zu();
});
await teil("G13", async () => {
  for (const [rolle, fs, agg] of [["fahrlehrer"], ["fahrschule_admin"], ["buero"], ["super_admin"], ["super_admin", null], ["fahrlehrer", null], ["fahrschule_admin", "fs-A", true]]) {
    const h = await handy({ name: "G13 " + rolle }); await h.start(STADT(), { nur: true, konto: { rolle, fs } }); await h.ev((agg) => { if (agg) _fsAgg = { fahrschuleId: "fs-A", fahrschule: { name: "Muster" }, lehrer: [], fahrzeuge: [], pakete: [] }; routeStrecken(); }, agg); await warte(250); const n = `${rolle}${fs === null ? " ohne Fahrschule" : ""}${agg ? " in der Gesamtansicht" : ""}`;
    if (fs === null) ok(`G13 ${n}: kein Umschalter, bisheriger Text`, await h.ev(() => !document.querySelector(".str-ansicht") && /Strecken gibt es je Fahrschule/.test(document.getElementById("view").textContent)));
    else { await h.karte(); const t = await h.text(); ok(`G13 ${n}: Karte${agg ? " ohne" : " mit"} „Strecke aufnehmen“`, /5 Strecken/.test(t) && /Strecke aufnehmen/.test(t) === !agg, t); } await h.zu();
  }
});

/* ===== G15 halb geladen ===== */
await teil("G15", async () => {
  for (const f of ["strecken-gebiet-kern.js", "strecken-gebiet.js"]) { const h = await handy({ name: "G15", fehlt: f }); await h.start(STADT(), { karte: false }); ok(`G15 ${f} fehlt: kein Umschalter, Liste wie heute`, await h.ev(() => !document.querySelector(".str-ansicht") && document.querySelectorAll("[data-str]").length === 5 && document.getElementById("fab").style.display !== "none")); await h.zu(); }
  const h = await handy({ name: "G15b" }); await h.start(STADT()); await h.ev(() => { window.__GB = GB; window.GB = undefined; STR.liste(); }); const w = await h.ev(() => !!document.getElementById("strListe") && !document.querySelector(".str-ansicht")); await h.ev(() => { window.GB = window.__GB; STR.liste(); }); ok("G15 Bedingung fällt weg: Liste, und sie bleibt es", w && (await h.ev(() => !!document.getElementById("strListe"))));
  await h.karte(); await h.ev(() => { __T.art = "tabelle"; return STR.laden(true).then(() => STR.liste()); }); await warte(200); ok("G15 Tabelle fehlt: bisheriger Text, kein Umschalter", await h.ev(() => /werden gerade eingerichtet/.test(document.getElementById("view").textContent) && !document.querySelector(".str-ansicht"))); await h.zu();
});

/* ===== G16 Tastatur ===== */
await teil("G16", async () => {
  const h = await handy({ name: "G16", dpr: BILDER ? 2 : 1 }), T = (k, ms = 260) => h.page.keyboard.press(k).then(() => warte(ms)); await h.start(STADT()); await h.hin(); await h.ev(() => document.querySelector(".gb-chips .str-z:last-child").focus()); await T("Tab", 60); ok("G16 Karte erreichbar, Fokus sichtbar", await h.ev(() => document.activeElement.id === "gbKarte" && getComputedStyle(document.activeElement).outlineStyle === "solid"));
  let a = await h.sicht(); await T("+"); await T("+"); let b = await h.sicht(); ok("G16 Plus vergrößert", Math.abs(b.s / a.s - Math.min(4, 1.5 / a.s)) < 0.05, [a.s, b.s]); await T("ArrowRight"); let c = await h.sicht(); ok("G16 Pfeil schiebt um 60 %", Math.abs((c.x - b.x) * b.s - 0.6 * b.w) < 2, [b, c]); await T("-"); ok("G16 Minus verkleinert", (await h.sicht()).s < c.s); await T("0"); ok("G16 Null zeigt alles", await h.ev(() => document.querySelector(".gb-minus").disabled));
  await T("Tab", 60); ok("G16 Zeichen mit Tabulator erreichbar, Fokus sichtbar", await h.ev(() => { const z = document.activeElement; return z.classList.contains("gb-z") && z.getAttribute("role") === "button" && getComputedStyle(z.querySelector(".gb-fokus")).opacity === "1"; })); await h.bild("g16-fokus");
  await h.ev(() => [...document.querySelectorAll(".gb-z[tabindex]")].find((z) => z.dataset.n === "1").focus()); const n = await h.ev(() => document.activeElement.getAttribute("aria-label")); await T("Enter", 400); ok("G16 Eingabe öffnet das Blatt, Fokus im Blatt", !!(await h.blatt()) && (await h.ev(() => !!document.activeElement.closest("#sheet")))); await T("Escape", 350); ok("G16 nach dem Schließen Fokus wieder am Zeichen", (await h.ev(() => document.activeElement.getAttribute("aria-label"))) === n, n);
  await T("+"); await T("+"); await T("+"); ok("G16 Zeichen außerhalb haben keinen Tabulator-Halt", await h.ev(() => { const k = document.getElementById("gbKarte").getBoundingClientRect(); return [...document.querySelectorAll(".gb-z")].every((z) => { const m = z.getScreenCTM(), drin = m.e >= k.left - 1 && m.e <= k.right + 1 && m.f >= k.top - 1 && m.f <= k.bottom + 1; return z.hasAttribute("tabindex") ? drin : true; }) && document.activeElement !== document.body; })); await h.zu();
});

/* ===== G17 Leistung ===== */
await teil("G17", async () => {
  const typen = SK.SCHILDER.map((s) => s.k).filter((k) => k !== "notiz"), gross = Array.from({ length: 200 }, (_, i) => { const x0 = (i % 20) * 700, y0 = Math.floor(i / 20) * 900, pk = Array.from({ length: 500 }, (_, j) => [x0 + j * 6, y0 + Math.sin(j / 14 + i) * 160]); const s = strecke("g" + i, [[0, 0], [20, 0]]); s.punkte = pk.map((p) => ort(...p)); s.laenge_m = 3500; s.markierungen = Array.from({ length: 10 }, (_, j) => { const [lat, lon] = ort(...pk[j * 48 + 5]); return { typ: typen[(i * 3 + j) % typen.length], lat, lon, m: j * 300 }; }); return s; });
  const h = await handy({ name: "G17", zaehlen: true }); await h.start(gross, { karte: false }); await warte(400); await h.cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const dauer = (s) => h.ev((s) => new Promise((r) => { const t = performance.now(); document.querySelector(s).click(); requestAnimationFrame(() => requestAnimationFrame(() => r(Math.round(performance.now() - t)))); }), s); const z = {};
  z.oeffnen = await dauer('[data-ansicht="karte"]'); z.alles = await dauer(".gb-alles"); for (let i = 0; i < 5; i++) z["plus" + i] = await dauer(".gb-plus"); z.minus = await dauer(".gb-minus"); z.chip = await dauer('[data-gbchip="stopp"]'); ok("G17 Öffnen und jeder Knopfdruck unter 1 Sekunde (CPU vierfach gebremst)", Object.values(z).every((x) => x < 1000), z); console.log("    Zeiten in ms: " + JSON.stringify(z)); await h.cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await h.ev(() => { window.__n = { bauen: 0, stellen: 0, json: 0 }; for (const k of ["bauen", "stellen"]) { const f = GK[k]; GK[k] = (...a) => { __n[k]++; return f(...a); }; } const j = JSON.stringify; JSON.stringify = function (...a) { __n.json++; return j.apply(this, a); }; });
  await h.ev(() => { document.querySelector(".gb-alles").click(); document.querySelector('[data-gbchip="ampel"]').click(); document.querySelector(".gb-plus").click(); }); await h.hin(); const k = await h.feld(); const j0 = await h.ev(() => __n.json); await h.finger("touchStart", [[k.x + 100, k.y + 100]]); for (let i = 1; i <= 5; i++) await h.finger("touchMove", [[k.x + 100 + i * 9, k.y + 100]]); await h.finger("touchEnd", []); await warte(80); const nn = await h.ev(() => __n); ok("G17 Chip, Zoom und Schieben: keine neue Kennung, kein neues bauen", !nn.bauen && !nn.stellen && nn.json < 100 && nn.json - j0 < 100, [nn, j0]);
  await h.ev(() => STR.laden(true).then(() => STR.liste())); await warte(150); ok("G17 neues Array mit gleichen Daten: bauen läuft nicht erneut", (await h.ev(() => __n.bauen)) === 0); ok("G17 höchstens 6 Pfade für Linien", (await h.ev(() => document.querySelectorAll(".gb-linien path").length)) <= 6);
  const vor = await h.ev(() => __horcher); await h.ev(async () => { for (let i = 0; i < 20; i++) { document.querySelector('[data-ansicht="liste"]').click(); document.querySelector('[data-ansicht="karte"]').click(); await new Promise((r) => setTimeout(r, 5)); } }); await warte(200); const nach = await h.ev(() => [__horcher, __ro]); ok("G17 20-mal hin und her: keine Horcher an Fenster oder Dokument, höchstens ein Größen-Beobachter", nach[0] === vor && nach[1] <= 1, [vor, nach]); await h.ev(() => routeStats()); await h.page.setViewportSize({ width: 412, height: 800 }); await warte(200); ok("G17 Seite verlassen: Beobachter trennt sich", (await h.ev(() => __ro)) <= 1); await h.zu();
  const d = await handy({ name: "G17 drehen" }); await d.start(STADT()); await d.hin(); await d.tipp('[data-gbk="plus"]', 220); await d.tipp('[data-gbk="plus"]', 220); const a = await d.sicht(); await d.page.setViewportSize({ width: 640, height: 360 }); await warte(250); const b = await d.sicht(); ok("G17 Drehen: Stufe bleibt, neu gezeichnet", Math.abs(a.s / b.s - 1) < 0.01 && b.w > a.w && (await d.gedeckt()), [a, b]); await d.zu();
});

/* ===== G18 Links ===== */
await teil("G18", async () => {
  const UA = { android: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36", ios: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1", sonst: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126" };
  for (const [n, ua] of Object.entries(UA)) { const v = fremd.length, h = await handy({ name: "G18 " + n, ua, h: n === "sonst" ? 500 : 640 }); let geo = ""; h.page.on("request", (r) => { if (/^geo:/.test(r.url())) geo = r.url(); }); h.cdp.on("Page.frameRequestedNavigation", (e) => { if (/^geo:/.test(e.url)) geo = e.url; }); await h.cdp.send("Page.enable"); await h.start(STADT()); await h.hin(); await h.tipp('[data-gbk="plus"]', 250); ok(`G18 ${n}: vor dem Tippen nichts an Google`, !fremd.slice(v).some((u) => GOOGLE.test(u)));
    const soll = await h.ev(() => { const x = GB._(), r = GK.rand(x.h), px = (r.links + x.w - r.rechts) / 2, py = (r.oben + x.h - r.unten) / 2; return x.daten.bau.ebene.von([x.a.x + (px - x.w / 2) / x.a.s, x.a.y - (py - x.h / 2) / x.a.s]); }); await h.tipp('[data-gb="google"]', 60); const u = await h.ev(() => __T.offen.pop() || ""), m = /^https:\/\/www\.google\.com\/maps\/@\?api=1&map_action=map&center=([\d.]+),([\d.]+)&zoom=(\d+)$/.exec(u); ok(`G18 ${n}: Google-Link trägt die Mitte der Nutzfläche`, m && Math.abs(m[1] - soll[0]) < 2e-5 && Math.abs(m[2] - soll[1]) < 2e-5 && +m[3] >= 10 && +m[3] <= 18, [u, soll]);
    await h.hin(); await h.aufZeichen((await h.zeichen()).find((q) => /in 3 Strecken/.test(q.t)), 500); const e = await h.ev(() => { const s = GB._().daten.stellen.find((q) => q.strecken === 3).eintraege[0]; return [s.lat, s.lon]; }), p = SK.runden(e[0]) + "," + SK.runden(e[1]); await h.tipp(".gb-ansehen", 200); const w = (await h.ev(() => __T.offen.pop() || "")) || geo; ok(`G18 ${n}: „In Google Maps ansehen“ führt dorthin, mit dem Ort des ersten Eintrags`, w === "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(p), [w, p]); await h.zu(); }
});

/* ===== C Befunde der Prüfer ===== */
const eigene = (marken = []) => strecke("s1", [[0, 0], [0, 800]], marken);
const bearb = async (h, id = "s1") => { await h.ev((id) => routeStreckeDetail(id), id); await warte(150); await h.tipp("#strBearb", 250); };
const nachtrag = async (h, m, typ, notiz) => { // öffnen, Stelle, Schild, Fertig
  await h.ev(() => document.getElementById("ssNachtragen").click()); await warte(400); await h.ev((m) => { const s = document.getElementById("snSchieber"); s.value = m; s.dispatchEvent(new Event("input", { bubbles: true })); }, m);
  await h.ev(() => document.getElementById("snWahl").click()); await warte(150); await h.ev((t) => document.querySelector(`[data-swk="${t}"]`).click(), typ); await warte(120); if (notiz) await h.page.fill("#swNotiz", notiz); await h.ev(() => document.getElementById("swOk").click()); await warte(150); await h.ev(() => document.getElementById("snFertig").click()); await warte(400); };
const server1 = (h) => h.ev(() => { const s = __T.zeilen.find((x) => x.id === "s1"); return { name: s.name, zwecke: s.zwecke, mk: s.markierungen.map((m) => m.typ + (m.notiz ? ":" + m.notiz : "")).sort() }; });
const woanders = (h, f) => h.ev((f) => { __T.zeilen = JSON.parse(JSON.stringify(__T.zeilen)); new Function("s", f)(__T.zeilen.find((x) => x.id === "s1")); }, f);
await teil("C1", async () => { // D1: zwei Handys
  const drei = [["ampel", 0, 200], ["kinder", 0, 400], ["tempo30", 0, 600]], h = await handy({ name: "C1" }), speichern = async () => { await h.ev(() => { document.getElementById("toast").textContent = ""; document.getElementById("ssOk").click(); }); await warte(300); return h.text("#toast"); };
  await h.start([eigene()], { karte: false }); await bearb(h); await woanders(h, 's.name="Vom Tablet"; s.zwecke=["vorfahrt"]; s.markierungen=[{typ:"ampel",lat:s.punkte[30][0],lon:s.punkte[30][1],m:600}];'); await nachtrag(h, 300, "stopp"); let m = await speichern(), s = await server1(h);
  ok("C1 anderes Handy hat geändert: Schilder beider, Name und Zwecke von dort", s.name === "Vom Tablet" && s.zwecke.join() === "vorfahrt" && s.mk.join() === "ampel,stopp" && /auch woanders geändert\. Beides ist jetzt drin/.test(m), [s, m]);
  await h.start([eigene(drei)], { karte: false }); await bearb(h); await woanders(h, 's.name="Vom Tablet"; s.markierungen[1].notiz="Muster"; s.markierungen.splice(0,1); s.markierungen.push({typ:"stopp",lat:s.punkte[5][0],lon:s.punkte[5][1],m:100});');
  await h.page.fill("#ssName", "Mein Name"); await h.ev(() => { document.querySelector('[data-ssweg="2"]').click(); document.querySelector('[data-ssmk="1"]').click(); }); await warte(150); await h.ev(() => document.querySelector('[data-swk="zebrastreifen"]').click()); await warte(100); await h.ev(() => document.getElementById("swOk").click()); await warte(100); m = await speichern(); s = await server1(h);
  ok("C1 meine Änderung und Entfernung, fremde Notiz, fremdes Entfernen und fremdes neues Schild: alles drin", s.name === "Mein Name" && s.mk.join() === "stopp,zebrastreifen:Muster" && /gilt deine Änderung/.test(m), [s, m]);
  await h.start([eigene(drei)], { karte: false }); await bearb(h); m = await speichern(); ok("C1 nichts geändert: gleiche Schilder, kein Hinweis", (await server1(h)).mk.join() === "ampel,kinder,tempo30" && /Strecke geändert/.test(m), m);
  // Antwort ging verloren: beim zweiten Speichern nichts doppelt, kein Hinweis
  await h.start([eigene()], { karte: false }); await bearb(h); await nachtrag(h, 300, "stopp"); await h.ev(() => { const s = __T.zeilen[0], m = STR._entwurf().merk[0]; __T.zeilen = [Object.assign(JSON.parse(JSON.stringify(s)), { markierungen: [{ typ: m.typ, lat: m.lat, lon: m.lon, m: m.m }] })]; }); m = await speichern(); ok("C1 Antwort ging verloren: nichts doppelt, kein Hinweis", (await server1(h)).mk.join() === "stopp" && !/woanders/.test(m), [await server1(h), m]);
  // Grenze 200 nach dem Zusammenführen
  await h.start([eigene()], { karte: false }); await bearb(h); await woanders(h, 's.markierungen=Array.from({length:200},(_,i)=>({typ:"ampel",lat:s.punkte[0][0],lon:s.punkte[0][1],m:0,notiz:"n"+i}));'); await nachtrag(h, 300, "stopp"); m = await speichern(); ok("C1 zusammen über 200: nicht gespeichert, bleibt offen, klare Meldung", (await h.ev(() => __T.gesendet.length === 0 && STR.offen())) && /Zusammen sind es 201, höchstens 200 gehen\. Entferne 1/.test(m), m);
  // Holen geht nicht
  await h.start([eigene()], { karte: false }); await bearb(h); await nachtrag(h, 300, "stopp"); await h.ev(() => { __T.art = "netz"; }); m = await speichern(); ok("C1 offline: nicht gespeichert, bleibt offen", (await h.ev(() => __T.gesendet.length === 0 && STR.offen())) && /^Kein Netz\. Deine Änderungen sind noch nicht gespeichert/.test(m), m);
  await h.ev(() => { __T.art = "ok"; __T.zeilen = []; }); m = await speichern(); ok("C1 inzwischen gelöscht: Meldung, nichts gesendet, Entwurf weg", (await h.ev(() => __T.gesendet.length === 0 && !STR.offen() && !Object.keys(localStorage).some((k) => k.startsWith("kompass-strecke-entwurf")))) && /gibt es nicht mehr/.test(m), m); await h.zu();
});
await teil("C2", async () => { // D2: Notiz mit Zeilenumbruch
  const h = await handy({ name: "C2" }), z = strecke("s1", [[0, 0], [1, 0]]); z.punkte = [ort(0, 0), ort(0, 1000), ort(150, 1000)]; await h.start([z], { karte: false }); await bearb(h); await nachtrag(h, 700, "stopp", "  Schild verdeckt\nlinks schauen "); await h.ev(() => document.getElementById("ssOk").click()); await warte(300);
  const g = await h.ev(() => __T.gesendet[0].markierungen); ok("C2 Notiz mit Zeilenumbruch: Meter bleiben 700", g.length === 1 && g[0].m === 700 && g[0].notiz === "Schild verdeckt links schauen", g); await h.zu();
});
await teil("C4", async () => { // D4: Entwurf übersteht das Ende der App
  const h = await handy({ name: "C4" }), keys = () => h.ev(() => Object.keys(localStorage).filter((k) => k.startsWith("kompass-strecke-entwurf")).length);
  const neuStart = async (k) => { const z = await h.ev(() => __T.zeilen); await h.start(z, { karte: false, konto: k }); };
  await h.start([eigene([["ampel", 0, 200]])], { karte: false }); await bearb(h); ok("C4 ohne Änderung wird nichts gemerkt", (await keys()) === 0); await nachtrag(h, 300, "stopp", "Muster"); ok("C4 Änderung wird gemerkt", (await keys()) === 1);
  await neuStart(); await bearb(h); let t = await h.text(".ss-rumpf"); ok("C4 App war weg: Schild wieder da, mit Hinweis", /Deine Änderungen vom letzten Mal sind wieder da/.test(t) && /Stopp/.test(t) && /Muster/.test(t) && (await h.ev(() => __T.gesendet.length)) === 0, t); await h.bild("c4-wieder");
  await woanders(h, 's.markierungen.push({typ:"kinder",lat:s.punkte[30][0],lon:s.punkte[30][1],m:600});'); await h.ev(() => document.getElementById("ssOk").click()); await warte(300); ok("C4 danach speichern: fremdes Schild bleibt, Entwurf weg", (await server1(h)).mk.join() === "ampel,kinder,stopp:Muster" && (await keys()) === 0, await server1(h));
  await bearb(h); await nachtrag(h, 700, "stopp"); await neuStart(); await bearb(h); await h.tipp("#ssWieder", 200); ok("C4 Knopf „Änderungen verwerfen“: alter Stand, kein Hinweis, nichts gemerkt", (await h.ev(() => STR._entwurf().merk.length)) === 3 && !(await h.ev(() => !!document.getElementById("ssWieder"))) && (await keys()) === 0);
  await nachtrag(h, 700, "stopp"); await h.tipp("#ssWeg", 200); ok("C4 Abbrechen und verwerfen: nichts gemerkt", (await keys()) === 0);
  await bearb(h); await nachtrag(h, 700, "stopp"); await neuStart(); await h.ev(() => { for (const k of Object.keys(localStorage)) if (k.startsWith("kompass-strecke-entwurf")) { const o = JSON.parse(localStorage.getItem(k)); o.zeit -= 8 * 86400000; localStorage.setItem(k, JSON.stringify(o)); } }); await h.ev(() => STR.laden(true)); ok("C4 nach 7 Tagen weg", (await keys()) === 0);
  await bearb(h); await nachtrag(h, 700, "stopp"); await neuStart({ id: "u-2", rolle: "buero" }); await bearb(h); ok("C4 anderes Konto sieht ihn nicht", !(await h.ev(() => !!document.getElementById("ssWieder"))) && (await keys()) === 1); await nachtrag(h, 600, "stopp"); await h.ev(() => STR.vergessen()); ok("C4 Abmelden nimmt ihn weg und schließt das Bearbeiten", (await keys()) === 0 && !(await h.ev(() => STR.offen())));
  await neuStart(); await bearb(h); await nachtrag(h, 700, "stopp"); await h.ev(() => { __T.zeilen = []; return STR.laden(true); }); ok("C4 Strecke gibt es nicht mehr: Entwurf weg", (await keys()) === 0); await h.ev(() => STR.vergessen());
  await h.start([eigene()], { karte: false }); await h.ev(() => { const s = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k.startsWith("kompass-strecke-entwurf")) throw new DOMException("voll", "QuotaExceededError"); return s.call(this, k, v); }; }); await bearb(h); await nachtrag(h, 700, "stopp"); await h.ev(() => document.getElementById("ssOk").click()); await warte(300); ok("C4 Speicher voll: alles läuft wie ohne Merken", (await server1(h)).mk.join() === "stopp"); await h.zu();
});
await teil("C5", async () => { // B1 bis B5, G6, G7, G8
  const h = await handy({ name: "C5" }), lang = strecke("s1", [[0, 0], [0, 7000], [7000, 7000]], Array.from({ length: 8 }, (_, i) => ["ampel", 0, 500 + i * 400])); await h.start([lang], { karte: false }); await bearb(h); const wo = () => h.text("#snWo"), wert = () => h.ev(() => +document.getElementById("snSchieber").value);
  ok("C5 „Schild nachtragen“ steht direkt unter der Vorschau", await h.ev(() => document.querySelector(".ss-rumpf .str-feld").nextElementSibling.id === "ssNachtragen"));
  await h.ev(() => { document.querySelector(".ss-rumpf").scrollTop = 60; }); await h.tipp("#ssNachtragen", 400); ok("C5 Zeile „Tippe auf die Linie oder schiebe.“", (await h.text("#snTipp")) === "Tippe auf die Linie oder schiebe."); const y = 60;
  await h.ev(() => { const s = document.getElementById("snSchieber"); s.value = 5000; s.dispatchEvent(new Event("input")); });
  ok("C5 Marker: offener Ring, Punkt in der Mitte", await h.ev(() => document.querySelectorAll('#snMarker circle[r="18"][fill="none"]').length === 2 && document.getElementById("snPunkt").getAttribute("opacity") === "1"));
  // Halten wiederholt
  await h.ev(() => { const s = document.getElementById("snSchieber"); s.value = 0; s.dispatchEvent(new Event("input")); });
  const knopf = await h.ev(() => { const r = document.querySelector('[data-sn="10"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await h.finger("touchStart", [knopf]); await warte(1200); await h.finger("touchEnd", []); await warte(150); const w1 = await wert(); await warte(400); ok("C5 10 m vor halten wiederholt und hört beim Loslassen auf", w1 >= 40 && w1 <= 120 && (await wert()) === w1, [w1, await wert()]); await h.tipp('[data-sn="10"]'); ok("C5 danach zählt ein Tipp wieder 10 m", (await wert()) === w1 + 10);
  // Näher
  await h.ev(() => { const s = document.getElementById("snSchieber"); s.value = 5000; s.dispatchEvent(new Event("input")); s.dispatchEvent(new Event("change")); }); await h.tipp("#snNah", 120);
  const mitte = () => h.ev(() => { const f = document.getElementById("snFeld").getBoundingClientRect(), m = document.getElementById("snMarker").getScreenCTM(), s = document.getElementById("snSchieber"); return { x: m.e - f.left - f.width / 2, y: m.f - f.top - f.height / 2, w: Math.min(f.width, f.height), min: +s.min, max: +s.max, v: +s.value, t: document.getElementById("snNah").textContent, welt: document.getElementById("snWelt").getAttribute("transform") }; });
  let a = await mitte(); ok("C5 „Näher“: Marker in der Mitte, Schieber reicht 600 m", Math.abs(a.x) < 1 && Math.abs(a.y) < 1 && a.max - a.min === 600 && a.v === 5000 && a.t === "Ganze Strecke", a); await h.bild("c5-naeher");
  await h.ev(() => { const s = document.getElementById("snSchieber"); s.value = 5290; s.dispatchEvent(new Event("input")); }); let b = await mitte(); ok("C5 beim Schieben geht der Ausschnitt mit, der Bereich bleibt stehen", Math.abs(b.y) < 1 && b.welt !== a.welt && b.min === a.min && (await wo()) === "5,29 km nach dem Start", b);
  await h.ev(() => document.getElementById("snSchieber").dispatchEvent(new Event("change"))); b = await mitte(); ok("C5 am Rand losgelassen: Bereich rückt nach, Stelle bleibt", b.min > a.min && b.v === 5290 && b.max - b.min === 600, b);
  const f = await h.ev(() => { const r = document.getElementById("snFeld").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, Math.min(r.width, r.height)]; }); await h.page.touchscreen.tap(f[0] + 4, f[1] - f[2] / 6); await warte(120); const w2 = await wert(); ok("C5 Tipp trifft im Ausschnitt fein (100 m weiter)", Math.abs(w2 - 5390) < 6, w2);
  // Doppeltipps, Rollstand, „Noch nicht gespeichert“
  const doppelt = async (s) => { const p = await h.ev((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, s); await h.page.touchscreen.tap(...p); await warte(60); await h.page.touchscreen.tap(...p); await warte(420); };
  await doppelt("#snWahl"); ok("C5 Doppeltipp auf „Schild wählen“: Auswahl offen, nichts gewählt", (await h.blatt()).includes("Welches Schild?") && !(await h.ev(() => !!document.querySelector("[data-swk].on")))); await h.ev(() => document.querySelector('[data-swk="stopp"]').click()); await warte(150); await h.ev(() => document.getElementById("swOk").scrollIntoView()); await doppelt("#swOk"); ok("C5 Doppeltipp auf „Übernehmen“: ein Schild, zurück im Nachtragen", (await h.ev(() => STR._entwurf().merk.length)) === 9 && !(await h.blatt()) && (await h.ev(() => !!document.getElementById("snFeld"))));
  ok("C5 danach „Noch nicht gespeichert“, „Näher“ bleibt, Punkt frei vom Schild", (await h.text("#snTipp")) === "Noch nicht gespeichert" && (await mitte()).t === "Ganze Strecke" && (await h.ev(() => document.getElementById("snPunkt").getAttribute("opacity"))) === "0"); await h.bild("c5-gesetzt");
  await h.tipp("#snNah", 120); b = await mitte(); ok("C5 „Ganze Strecke“: Schieber wieder über alles, Stelle gleich", b.min === 0 && b.max > 13900 && b.v === w2 && b.t === "Näher", b);
  const n0 = h.dialoge.length; await doppelt("#snFertig"); ok("C5 Doppeltipp auf „Fertig“: Bearbeiten bleibt offen, keine Frage", h.dialoge.length === n0 && (await h.ev(() => STR.offen() && !!document.getElementById("ssOk")))); ok("C5 Bearbeiten steht wieder an derselben Stelle", Math.abs((await h.ev(() => document.querySelector(".ss-rumpf").scrollTop)) - y) < 2, await h.ev(() => document.querySelector(".ss-rumpf").scrollTop)); await h.zu();
  const k = await handy({ name: "C5b" }); await k.start([strecke("s1", [[0, 0], [0, 300]])], { karte: false }); await bearb(k); await k.tipp("#ssNachtragen", 400); ok("C5 kurze Strecke: kein „Näher“", await k.ev(() => document.getElementById("snNah").hidden)); await k.zu();
});
await teil("C6", async () => { // B4, G2, G5
  const h = await handy({ name: "C6" }); await h.start(KREUZ()); await h.ev(() => STR._idb.meta({ phase: "aufnahme", dauer: 0, uid: "u-1" }).then(() => STR._idb.punkt({ lat: 50, lon: 9, t: 1 })).then(() => STR._idb.punkt({ lat: 50.01, lon: 9, t: 2 }))); h.ja = false; await h.tipp('[data-gb="aufnehmen"]', 500); ok("C6 unfertige Aufnahme, Abbrechen: Liste mit dem Hinweis", await h.ev(() => !!document.getElementById("strListe") && /Unfertige Aufnahme gefunden/.test(document.getElementById("view").textContent))); await h.zu();
  const g = await handy({ name: "C6b" }); await g.start(KREUZ()); await g.hin(); for (let i = 0; i < 4; i++) await g.tipp('[data-gbk="plus"]', 200); await g.tipp('[data-gbchip="kreisverkehr"]', 250); let z = await g.zeichen(); ok("C6 Schildfilter ohne Treffer im Bild: Ausschnitt springt auf die Treffer", z.length === 1 && /Kreisverkehr/.test(z[0].t), z); const s0 = await g.sicht(); await g.tipp('[data-gbchip="kreisverkehr"]', 150); ok("C6 Treffer im Bild: Ausschnitt bleibt", gleich(s0, await g.sicht())); await g.zu();
  const gr = await handy({ name: "C6 gross", h: 640, gross: true }); await gr.start(demo().slice(0, 5).map((s) => Object.assign(s, { markierungen: [] }))); ok("C6 hochkant, große Schrift: „Noch keine Schilder“ bleibt oben stehen", await gr.ev(() => document.getElementById("view").scrollTop === 0 && document.querySelector(".gb-anfang").getBoundingClientRect().top >= document.querySelector(".topbar").getBoundingClientRect().bottom)); await gr.zu();
  for (const [b, hoch, leer] of [[740, 360], [640, 360], [740, 360, true]]) { const q = await handy({ name: "C6 quer", b, h: hoch }); await q.start(demo().map((s) => (leer ? Object.assign(s, { markierungen: [] }) : s))); const sicht = () => q.ev(() => { const k = document.getElementById("gbKarte").getBoundingClientRect(), p = document.querySelector(".gb-plus").getBoundingClientRect(), o = document.querySelector(".topbar").getBoundingClientRect().bottom, u = document.getElementById("tabbar").getBoundingClientRect().top; return k.top >= o - 1 && p.bottom <= u; }); ok(`C6 ${b}x${hoch}${leer ? " leer" : ""}: Karte samt Plus und Minus gleich im Bild`, await sicht());
    await q.bild(`c6-quer-${b}${leer ? "-leer" : ""}`); await q.ev(() => { document.getElementById("view").scrollTop = 0; tabGo("heute"); tabGo("strecken"); }); await warte(250); ok(`C6 ${b}x${hoch}${leer ? " leer" : ""}: auch über den Reiter`, await sicht()); await q.zu(); }
});

/* ===== N Schild nachtragen (Nachtrag 0.1) ===== */
await teil("N", async () => {
  const gerade = () => { const s = strecke("n1", [[0, 0], [1, 0]]); s.punkte = [ort(0, 0), ort(1000, 0), ort(1000, 1000), ort(2000, 1000)].map((p) => p.map(SK.runden)); s.laenge_m = Math.round(SK.laenge(s.punkte)); return s; };
  const schleife = () => { const s = strecke("n2", [[0, 0], [1, 0]]); s.punkte = [ort(-600, 0), ort(600, 0), ort(600, 600), ort(0, 600), ort(0, -600)].map((p) => p.map(SK.runden)); s.laenge_m = Math.round(SK.laenge(s.punkte)); return s; };
  const h = await handy({ name: "N", dpr: BILDER ? 2 : 1 }); await h.start([gerade(), schleife(), strecke("n3", [[0, 0], [500, 0]], [], { verfasser_id: "u-9" })], { karte: false });
  const auf = async (id) => { await h.ev((id) => routeStreckeDetail(id), id); await warte(120); await h.tipp("#strBearb", 200); await h.tipp("#ssNachtragen", 400); };
  const wahl = async (typ, notiz) => { await h.tipp("#snWahl", 350); await h.ev((t) => document.querySelector(`[data-swk="${t}"]`).click(), typ); await warte(120); if (notiz) await h.page.fill("#swNotiz", notiz); await h.ev(() => document.getElementById("swOk").click()); await warte(350); };
  const auf_m = (m) => h.ev((m) => { const s = document.getElementById("snSchieber"); s.value = m === "ende" ? s.max : m; s.dispatchEvent(new Event("input", { bubbles: true })); }, m), wo = () => h.text("#snWo"), merk = () => h.ev(() => STR._entwurf().merk);
  const aufLinie = (punkte, p) => { let b = Infinity; const q = (z) => [(z[1] - LO) * KX, (z[0] - LA) * KY], [x, y] = q(p); for (let i = 1; i < punkte.length; i++) { const [ax, ay] = q(punkte[i - 1]), [bx, by] = q(punkte[i]), dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); b = Math.min(b, Math.hypot(x - ax - t * dx, y - ay - t * dy)); } return b; };
  await h.ev(() => routeStreckeDetail("n3")); await warte(120); ok("N ohne Recht kein Bearbeiten und kein Nachtragen", await h.ev(() => !document.getElementById("strBearb") && !document.getElementById("ssNachtragen")));
  await h.ev(() => STR._speichernOeffnen({ punkte: STR.liste_()[0].punkte.slice(), merk: [], name: "", zwecke: [], vonM: 0, bisM: 0 })); await warte(80); ok("N neue Aufnahme: kein Nachtragen", await h.ev(() => !document.getElementById("ssNachtragen"))); await h.ev(async () => { document.getElementById("strVoll").hidden = true; await STR._idb.leeren(); });
  await auf("n1"); const g = gerade(), ges = SK.laenge(g.punkte); ok("N Vollbild offen: Marker, Schieber, Knöpfe, Text", (await wo()) === "0 m nach dem Start" && (await h.ev(() => !!document.getElementById("snMarker") && document.querySelectorAll("[data-sn]").length === 2 && document.getElementById("snMaps").textContent === "Hier in Google Maps ansehen"))); await wahl("stopp"); let m = await merk(); ok("N am Anfang: Schild am ersten Punkt, zurück im selben Bild", m.length === 1 && m[0].typ === "stopp" && SK.abstand([m[0].lat, m[0].lon], g.punkte[0]) < 1.5 && (await h.ev(() => !!document.getElementById("snFeld"))) && (await wo()) === "0 m nach dem Start", m);
  await auf_m(1240); ok("N Schieber: „1,24 km nach dem Start“, rechts die ganze Länge", (await wo()) === "1,24 km nach dem Start" && (await h.text("#snGenau")) === "von 3,0 km", [await wo(), await h.text("#snGenau")]); await h.tipp('[data-sn="10"]'); await h.tipp('[data-sn="10"]'); await h.tipp('[data-sn="-10"]'); await h.tipp("#snMaps"); const u = await h.ev(() => __T.offen.pop() || ""), p0 = GK.punktBei(g.punkte, 1250); ok("N 10 m vor und zurück, Google Maps öffnet genau diesen Punkt", u === "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(p0.join(",")), [u, p0]);
  await wahl("ampel", "Muster-Ecke"); ok("N danach dieselbe Stelle", (await wo()) === "1,25 km nach dem Start", await wo()); await auf_m("ende"); await wahl("zebrastreifen"); m = await merk(); ok("N am Ende: Schild am letzten Punkt", SK.abstand([m[2].lat, m[2].lon], g.punkte[3]) < 1.5, m[2]); ok("N alle Punkte liegen auf der Linie, 5 Nachkommastellen", m.every((q) => aufLinie(g.punkte, [q.lat, q.lon]) < 1 && SK.runden(q.lat) === q.lat && SK.runden(q.lon) === q.lon)); ok("N fertige Schilder sind auf der Linie zu sehen", (await h.ev(() => document.querySelectorAll(".sn-schild").length)) === 3); await h.bild("n-hell-360");
  // Tipp auf die Linie
  const tippAuf = async (x, y) => { const q = await h.ev((p) => { const f = document.getElementById("snFeld").getBoundingClientRect(), pr = SK.projektion(STR._entwurf().punkte, f.width, f.height, 30)(p); return [f.left + pr[0], f.top + pr[1]]; }, ort(x, y)); await h.page.touchscreen.tap(q[0] + 4, q[1] + 4); await warte(120); return h.ev(() => +document.getElementById("snSchieber").value); };
  const t1 = await tippAuf(1000, 500); ok("N Tipp auf die Linie setzt den Marker dorthin", Math.abs(t1 - 1500) < 60, t1);
  // Android-Zurück: Schildwahl, Nachtragen, Bearbeiten
  await h.tipp("#snWahl", 350); await h.zurueck(350); ok("N Zurück schließt zuerst die Schildwahl", !(await h.blatt()) && (await h.ev(() => !!document.getElementById("snFeld"))) && (await merk()).length === 3); await h.zurueck(200); ok("N Zurück schließt dann das Nachtragen, Schilder bleiben im Entwurf", await h.ev(() => !document.getElementById("snFeld") && document.querySelectorAll("[data-ssmk]").length === 3)); ok("N noch nichts gesendet", (await h.ev(() => __T.gesendet.length)) === 0);
  h.ja = false; const n0 = h.dialoge.length; await h.zurueck(200); ok("N Zurück mit ungespeicherten Schildern fragt nach, Nein bleibt", h.dialoge.length === n0 + 1 && /noch nicht gespeichert/.test(h.dialoge[n0]) && (await h.ev(() => STR.offen())) && (await merk()).length === 3, h.dialoge); await h.tipp("#ssWeg", 150); ok("N Abbrechen fragt auch nach", h.dialoge.length === n0 + 2 && (await h.ev(() => STR.offen()))); h.ja = true; await h.tipp("#ssWeg", 200); ok("N Verwerfen lässt die Strecke unverändert", !(await h.ev(() => STR.offen())) && (await h.ev(() => __T.gesendet.length === 0 && STR.liste_().find((s) => s.id === "n1").markierungen.length === 0)));
  const n1 = h.dialoge.length; await h.tipp("#strBearb", 200); await h.zurueck(200); ok("N ohne Änderung keine Nachfrage", h.dialoge.length === n1 && !(await h.ev(() => STR.offen())));
  // Speichern, neu öffnen, gleiche Stelle; auf dem geraden Stück liegt kein Linienpunkt in der Nähe
  await h.tipp("#strBearb", 200); await h.tipp("#ssNachtragen", 400); await auf_m(1700); await wahl("ampel"); await auf_m(1400); await wahl("stopp"); await h.tipp("#snFertig", 400); ok("N Liste beim Bearbeiten: richtige Reihenfolge und Meter", /1[\s\S]*Stopp[\s\S]*1,4 km nach dem Start[\s\S]*2[\s\S]*Ampel[\s\S]*1,7 km nach dem Start/.test(await h.text(".ss-rumpf")), await h.text(".ss-rumpf"));
  // offline
  await h.ev(() => { __T.art = "netz"; }); await h.tipp("#ssOk", 300); ok("N offline: Meldung sagt ehrlich „nicht gespeichert“, alles bleibt offen", /Kein Netz\. Deine Änderungen sind noch nicht gespeichert/.test(await h.text("#toast")) && (await h.ev(() => STR.offen())) && (await merk()).length === 2, await h.text("#toast")); await h.ev(() => { __T.art = "ok"; }); await h.tipp("#ssOk", 400);
  const ges1 = await h.ev(() => __T.gesendet[0]); ok("N gespeichert: dieselbe Zeile wie bisher, Meter genau", ges1 && Object.keys(ges1).sort().join() === "laenge_m,markierungen,name,punkte,zwecke" && ges1.markierungen.map((q) => q.typ + q.m).join() === "stopp1400,ampel1700" && JSON.stringify(ges1.punkte) === JSON.stringify(g.punkte) && ges1.markierungen.every((q) => Object.keys(q).sort().join() === "lat,lon,m,typ"), ges1); await h.tipp("#strBearb", 200); await h.tipp("#ssOk", 400); const ges2 = await h.ev(() => __T.gesendet[1]); ok("N neu öffnen und speichern: gleiche Stellen", JSON.stringify(ges2.markierungen) === JSON.stringify(ges1.markierungen), ges2.markierungen);
  await h.ev(() => tabGo("strecken")); await warte(200); await h.karte(); ok("N das Schild erscheint in der Gebietskarte", /Stopp/.test(await h.text(".gb-chips"))); await h.liste();
  // Schleife und Kreuzung
  await auf("n2"); const L2 = SK.laenge(schleife().punkte), k = await tippAuf(0, 0), aeste = [600, 1200 + 600 + 600 + 600]; ok("N Kreuzung: Tipp nimmt einen der beiden Äste", aeste.some((a) => Math.abs(a - k) < 40), k); await auf_m(3000); await wahl("stopp"); await auf_m(600); await wahl("stopp"); await h.bild("n-kreuzung"); await h.tipp("#snFertig", 400); await h.tipp("#ssOk", 400); const kr = await h.ev(() => __T.gesendet[2].markierungen); ok("N Kreuzung: der Schieber entscheidet, beide Meter bleiben", kr.map((q) => q.m).join() === "600,3000" && SK.abstand([kr[0].lat, kr[0].lon], [kr[1].lat, kr[1].lon]) < 4, [kr, L2]); await h.tipp("#strBearb", 200); ok("N Kreuzung neu geöffnet: 600 m und 3,0 km", /600 m nach dem Start[\s\S]*3,0 km nach dem Start/.test(await h.text(".ss-rumpf")), await h.text(".ss-rumpf")); await h.tipp("#ssZu", 200);
  // 200 Stellen voll
  await h.ev(() => { const s = __T.zeilen.find((x) => x.id === "n1"); s.markierungen = Array.from({ length: 199 }, (_, i) => ({ typ: "ampel", lat: s.punkte[0][0], lon: s.punkte[0][1], m: 0, notiz: "n" + i })); return STR.laden(true); }); await auf("n1"); await auf_m(500); await wahl("stopp"); ok("N 200 Stellen: danach ist Schluss", (await merk()).length === 200 && (await h.ev(() => document.getElementById("snWahl").disabled)) && /Mehr als 200 Stellen/.test(await h.text("#strVoll"))); await h.tipp("#snFertig", 250); ok("N 200 Stellen: Knopf gesperrt mit Grund", await h.ev(() => document.getElementById("ssNachtragen").disabled && /Mehr als 200 Stellen/.test(document.querySelector(".ss-rumpf").textContent))); await h.zu();
  // Größen
  for (const [b, hoch, art] of [[320, 568, "hell"], [360, 640, "hell"], [360, 640, "dunkel"], [360, 640, "groß"], [640, 360, "hell"], [640, 360, "dunkel"], [640, 360, "groß"], [568, 320, "hell"], [800, 1100, "hell"]]) {
    const q = await handy({ name: `N ${b}x${hoch} ${art}`, b, h: hoch, hell: art !== "dunkel", gross: art === "groß", dpr: BILDER ? 2 : 1 }); await q.start(demo().map((s) => Object.assign(s, { verfasser_id: "u-1" })), { karte: false }); await q.ev(() => routeStreckeDetail("str-demo-3")); await warte(100); await q.tipp("#strBearb", 250); await q.ev(() => document.getElementById("ssNachtragen").scrollIntoView({ block: "center" })); await q.bild(`n-bearbeiten-${b}x${hoch}-${art}`); await q.tipp("#ssNachtragen", 250); await q.ev(() => { const s = document.getElementById("snSchieber"); s.value = 2600; s.dispatchEvent(new Event("input")); }); await warte(150); await q.bild(`n-${b}x${hoch}-${art}`);
    const f = await q.ev((gross) => { const f = [], v = document.getElementById("strVoll"), l = document.getElementById("snFeld").getBoundingClientRect(); if (v.scrollWidth > innerWidth + 1) f.push("seitlich"); if (l.height < 130) f.push("Linie nur " + l.height); v.querySelectorAll("button,input").forEach((x) => { const r = x.getBoundingClientRect(); if (r.height < 43.5) f.push("klein " + (x.id || x.textContent) + r.height); if (r.left < 0 || r.right > innerWidth + 1) f.push("abgeschnitten " + (x.id || x.textContent)); if (!(gross && x.closest(".sn-bedien")) && r.bottom > innerHeight + 1) f.push("unter dem Rand " + (x.id || x.textContent)); if (x.scrollWidth > x.clientWidth + 1) f.push("Text zu breit " + x.textContent); }); const be = document.querySelector(".sn-bedien"); if (!gross && be.scrollHeight > be.clientHeight + 1) f.push("Bedienung rollt"); return f; }, art === "groß"); ok(`N ${b}x${hoch} ${art}: alles da, nichts abgeschnitten`, !f.length, f); await q.zu();
  }
});

ok("keine JS-Fehler", !jsFehler.length, jsFehler);
await browser.close(); server.close();
console.log(`\n${gut} ok, ${bad} Fehler`);
process.exit(bad ? 1 : 0);
