// Verkehrstafel-Test (W39, Phase 0): der ganze Ablauf der Tafel, wie am Handy/Tablet mit dem Finger.
// Läuft bei 360×640, 412×860, 820×1180, 1180×820 und 1280×800 (Touch an), ohne Datenbank und ohne Netz.
// Je Größe: Tafel aus dem Ausbildungsplan öffnen („Zur Verkehrstafel“, Vorschlag einfügen), leeren, zwei Bänder kreuzen
// (automatische Kreuzung), Schild setzen, Auto setzen, verschieben, drehen, Größe ändern, duplizieren, löschen,
// Rückgängig/Wiederholen, Stift und Radierer, Vorlage (Szene) laden, Tafelbild speichern und wieder laden,
// fahrschulweite Bibliothek (Attrappe), PNG-Export startet. Keine JS-Fehler, keine Fehler in der Konsole.
// Teil A (ohne Browser) prüft das Datenformat der Tafelbilder (alte Bilder ohne Version, Version 2), sobald es die Datei gibt.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/verkehrstafel-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
let gut = 0, bad = 0;
const pruefe = (n, bed, info) => { if (bed) { gut++; console.log("ok  " + n); } else { bad++; console.log("FEHLER  " + n + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 400) : "")); } };

/* ===== Teil A: Datenformat (verkehrstafel-format.js) ===== */
const FORMAT_DATEI = join(ROOT, "verkehrstafel-format.js");
if (existsSync(FORMAT_DATEI)) {
  const TF = require(FORMAT_DATEI);
  // Alte Tafelbilder im heutigen Format (bis v170), aus dem Code abgeleitet, keine echten Daten.
  const ALT_GERAET = { id: 1764500000000, name: "Kreuzung mit Auto", ts: "01.12.2026",
    objects: [{ id: 1, type: "band_h", x: 200, y: 300, scale: 1, rot: 0, cfg: { spurL: 1, spurR: 1, mitte: "gestrichelt", halt: false, pfeile: false } },
      { id: 2, type: "band_v", x: 180, y: 320, scale: 1, rot: 0, cfg: { spurL: 1, spurR: 1, mitte: "gestrichelt", halt: false, pfeile: false } },
      { id: 3, type: "vz205", x: 120, y: 260, scale: 0.8, rot: 0 }, { id: 4, type: "auto_b", x: 211, y: 420, scale: 1, rot: 0, props: { bl: true }, order: 1 }],
    strokes: [{ color: "#E8451F", width: 6, erase: false, pts: [[10, 10], [40, 30]] }, { color: "#E8451F", width: 36, erase: true, pts: [[20, 20]] }],
    marks: [{ id: 5, t: "arrow", x1: 10, y1: 10, x2: 90, y2: 10, color: "#2F7DD1", width: 6 }] };
  const ALT_OHNE_MARKS = { id: 1764400000000, name: "Sehr altes Bild", ts: "20.10.2026", objects: [{ id: 7, type: "kreuzung", x: 200, y: 200, scale: 1.4, rot: 0 }], strokes: [] }; // vor den Markierungen
  const ALT_CLOUD = { objects: [{ id: 2, type: "kreisverkehr4", x: 200, y: 300, scale: 0.7, rot: 0 }], strokes: [], marks: [] }; // daten aus fahrschule_tafelbilder
  const vorher = JSON.stringify([ALT_GERAET, ALT_OHNE_MARKS, ALT_CLOUD]);
  const a = TF.lesen(ALT_GERAET), b = TF.lesen(ALT_OHNE_MARKS), c = TF.lesen(ALT_CLOUD);
  pruefe("A1 Version heißt 2", TF.VERSION === 2);
  pruefe("A2 altes Bild öffnet: Objekte, Striche, Markierungen gleich", a.ok && JSON.stringify(a.daten.objects) === JSON.stringify(ALT_GERAET.objects) && JSON.stringify(a.daten.strokes) === JSON.stringify(ALT_GERAET.strokes) && JSON.stringify(a.daten.marks) === JSON.stringify(ALT_GERAET.marks), a);
  pruefe("A3 altes Bild ohne Markierungen öffnet (leere Liste)", b.ok && b.daten.marks.length === 0 && b.daten.objects.length === 1 && b.daten.objects[0].type === "kreuzung", b);
  pruefe("A4 Bibliotheks-Daten ohne Version öffnen", c.ok && c.daten.objects[0].type === "kreisverkehr4", c);
  pruefe("A5 Lesen ändert die alten Bilder NICHT (kein Umschreiben)", JSON.stringify([ALT_GERAET, ALT_OHNE_MARKS, ALT_CLOUD]) === vorher && !("v" in ALT_GERAET));
  pruefe("A6 gelesene Daten sind Kopien (Ändern wirkt nicht aufs Original)", (a.daten.objects[0].x = 999, ALT_GERAET.objects[0].x === 200));
  pruefe("A7 erkannte Version: alt = 1, neu = 2", a.version === 1 && TF.lesen({ v: 2, objects: [], strokes: [], marks: [] }).version === 2);
  const neu = TF.schreiben({ objects: ALT_GERAET.objects, strokes: ALT_GERAET.strokes, marks: ALT_GERAET.marks });
  pruefe("A8 Speichern schreibt v: 2 und Kopien", neu.v === 2 && neu.objects !== ALT_GERAET.objects && JSON.stringify(neu.objects) === JSON.stringify(ALT_GERAET.objects), neu);
  const rund = TF.lesen(JSON.parse(JSON.stringify(neu)));
  pruefe("A9 v2 hin und zurück ohne Verlust", rund.ok && JSON.stringify(rund.daten) === JSON.stringify({ objects: neu.objects, strokes: neu.strokes, marks: neu.marks }), rund);
  const zukunft = TF.lesen({ v: 3, objects: [{ id: 1, type: "neu" }], strokes: [], marks: [] });
  pruefe("A10 Bild aus neuerer App-Version: nicht öffnen, Hinweis", !zukunft.ok && zukunft.grund === "neuer" && /aktualisier/i.test(zukunft.text || ""), zukunft);
  pruefe("A11 kaputte Einträge: kein Absturz, leere Tafel statt Fehler", (() => { try { const r = [TF.lesen(null), TF.lesen({ objects: "x", strokes: null })]; return r[0].ok === false && r[1].ok && r[1].daten.objects.length === 0 && r[1].daten.strokes.length === 0; } catch (e) { return false; } })());
  pruefe("A12 Version als Text ('2') zählt wie 2", TF.lesen({ v: "2", objects: [], strokes: [], marks: [] }).version === 2);
} else {
  console.log("(Teil A übersprungen: verkehrstafel-format.js gibt es noch nicht)");
}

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

const GROESSEN = [
  { name: "360×640", width: 360, height: 640, isMobile: true },
  { name: "412×860", width: 412, height: 860, isMobile: true },
  { name: "820×1180", width: 820, height: 1180, isMobile: true },
  { name: "1180×820", width: 1180, height: 820, isMobile: true },
  { name: "1280×800", width: 1280, height: 800, isMobile: false },
];
const nurGroesse = process.env.TAFEL_GROESSE; // z. B. TAFEL_GROESSE=360 zum schnellen Nachstellen

for (const g of GROESSEN) {
  if (nurGroesse && !g.name.startsWith(nurGroesse)) continue;
  const t = (n) => `${g.name}: ${n}`;
  const ctx = await browser.newContext({ viewport: { width: g.width, height: g.height }, isMobile: g.isMobile, hasTouch: true, acceptDownloads: true });
  const page = await ctx.newPage();
  const jsFehler = [], konsole = [];
  page.on("pageerror", (e) => jsFehler.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR_FAILED|ERR_BLOCKED/i.test(m.text())) konsole.push(m.text()); });
  let promptAntwort = "Test Kreuzung";
  page.on("dialog", (d) => (d.type() === "prompt" ? d.accept(promptAntwort) : d.accept()));
  await page.route("**/*", (rt) => (rt.request().url().startsWith(basis) ? rt.continue() : rt.abort()));
  const cdp = await ctx.newCDPSession(page);
  await page.goto(basis + "index.html", { waitUntil: "load" });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    ensureAusbildungsplaene(); ensureDB();
    const c = DB.ausbildungsplaene.find((p) => p.standard) || DB.ausbildungsplaene[0];
    const plan = newPlan(); plan.ampeln = Object.assign(plan.ampeln || {}, { l_kreisel: "rot" });
    DB.students.push({ id: "t1", name: "Erfundene Testperson", form: "B", created: Date.now(), plan, planId: c.id, planSnapshot: JSON.parse(JSON.stringify(c.stufen)), telefon: "0123" });
    DB.boards = [];
    // Attrappe für die fahrschulweite Bibliothek (nur fahrschule_tafelbilder, im Speicher)
    _authUser = { id: "u-test", email: "beispiel@example.org" };
    _authProfile = { id: "u-test", name: "Test Lehrer", rolle: "fahrlehrer", fahrschule_id: "fs-A", aktiv: true };
    const T = (window.__T = { zeilen: [], gesendet: [] });
    class Abf {
      constructor(tab) { this.tab = tab; this.art = "select"; }
      select() { return this; } order() { return this; } limit() { return this; } eq() { return this; }
      insert(z) { this.art = "insert"; this.d = z; return this; }
      then(ok, nein) { return Promise.resolve(this.los()).then(ok, nein); }
      los() {
        if (this.tab !== "fahrschule_tafelbilder") return { data: [], error: null };
        if (this.art === "insert") { T.gesendet.push(JSON.parse(JSON.stringify(this.d))); const z = Object.assign({ id: "tb-" + T.zeilen.length, erstellt_am: "2026-12-02" }, JSON.parse(JSON.stringify(this.d))); T.zeilen.unshift(z); return { data: [z], error: null }; }
        return { data: JSON.parse(JSON.stringify(T.zeilen)), error: null };
      }
    }
    getSupa = () => ({ from: (tab) => new Abf(tab) });
  });
  const warte = (ms = 120) => page.waitForTimeout(ms);
  const zustand = () => page.evaluate(() => ({ n: DRAW.objects.length, typen: DRAW.objects.map((o) => o.type), sel: DRAW.selId, tool: DRAW.tool, strokes: DRAW.strokes.length, drawer: !!DRAW.drawerOpen }));
  const brett = () => page.evaluate(() => { const r = document.getElementById("board").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const tippe = async (sel) => { await page.locator(sel).first().tap(); await warte(); };
  const touch = async (pts, schritte = 8) => {
    const [x0, y0] = pts[0];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y: y0, id: 1 }] });
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      for (let s = 1; s <= schritte; s++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: ax + (bx - ax) * s / schritte, y: ay + (by - ay) * s / schritte, id: 1 }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await warte(400); // sonst hält Chromium den nächsten Tipp für einen Doppeltipp und schickt kein click
  };
  const welt = async (wx, wy) => { const b = await brett(); return [b.x + wx, b.y + wy]; };
  const fabMenu = async (knopf) => { await tippe("#drawFab"); pruefeStill(await page.evaluate(() => document.getElementById("drawFabMenu").classList.contains("open"))); await tippe(knopf); };
  let stillFehler = 0; const pruefeStill = (b) => { if (!b) stillFehler++; };
  const schubladeOffen = () => page.evaluate(() => !!DRAW.drawerOpen);
  // Schublade zu: ✕ antippen; ist es verdeckt (bekannt seit v170: Aktionsleiste über dem ✕ am Handy), auf die freie Tafel links tippen
  const hinweise = new Set();
  const schliessen = async () => {
    const frei = await page.evaluate(() => { const x = document.getElementById("tdClose"), r = x.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && (e === x || x.contains(e)); });
    if (frei) { await tippe("#tdClose"); return; }
    if (!hinweise.has("x")) { hinweise.add("x"); console.log(`HINWEIS ${g.name}: ✕ der Schublade ist von der Aktionsleiste verdeckt (Fehler von heute, Phase 1)`); }
    const b = await brett(); await touch([[b.x + 20, b.y + b.h * 0.55]]);
  };
  const werkzeuge = async (tab) => { if (!(await schubladeOffen())) await fabMenu("#dbHandle"); if (tab) { await tippe(`#tdTabs .td-tab[data-tab="${tab}"]`); } };
  // Schilder, Autos usw. lassen die Schublade offen (mehrere setzen); danach mit ✕ schließen, damit die Tafel wieder Finger annimmt
  const objekt = async (kat, typ) => { await werkzeuge("objekte"); await tippe(`#objTabs .obj-tab[data-cat="${kat}"]`); await tippe(`#objGrid .mag-item[data-obj="${typ}"]`); if (await schubladeOffen()) await schliessen(); };
  // Bekannt seit v170: nach dem Laden aus der Bibliothek öffnet „Mehr“ wieder die Bibliothek – dann mit ← zurück
  const mehr = async (id) => { await werkzeuge("mehr"); if (await page.$("#sharedBack")) await tippe("#sharedBack"); await tippe("#" + id); };

  // 1. Aus dem Ausbildungsplan: „Zur Verkehrstafel“, Vorschlag zum letzten Fehler einfügen (Vorlage)
  await page.evaluate(() => routePlan("t1")); await warte(300);
  { const k = page.getByRole("button", { name: /Zur Verkehrstafel/ }); await k.evaluate((e) => e.scrollIntoView({ block: "center" })); await warte(200); await k.tap(); await warte(500); }
  pruefe(t("1 „Zur Verkehrstafel“ öffnet die Tafel"), await page.evaluate(() => !!document.getElementById("board") && document.getElementById("tbTitle").textContent === "Verkehrstafel"));
  const brett0 = await brett();
  pruefe(t("2 Tafel füllt den Bildschirm (Canvas ≥ 85 % breit)"), brett0.w >= g.width * 0.85 && brett0.h > 200, brett0);
  pruefe(t("3 Vorschlag zum letzten Fehler (Kreisverkehr) wird gezeigt"), await page.evaluate(() => /Kreisverkehr/.test((document.getElementById("drawSuggest") || {}).textContent || "")));
  await tippe("#drawSuggestGo"); await warte(200);
  // Bekannt seit v170: am Handy liegt der untere Teil des Punkt-Menüs („Werkzeuge“) unter der Reiterleiste.
  // Wie ein Nutzer schieben wir den orangen Punkt zuerst nach oben (er ist frei verschiebbar). Phase 1 ersetzt den Punkt.
  { const verdeckt = await page.evaluate(() => { const t = document.getElementById("tabbar"), m = document.getElementById("drawFabMenu"); m.classList.add("open"); const r = m.getBoundingClientRect(), tr = t ? t.getBoundingClientRect() : null; m.classList.remove("open"); return !!tr && getComputedStyle(t).display !== "none" && r.bottom > tr.top + 1; });
    if (verdeckt) console.log(`HINWEIS ${g.name}: Punkt-Menü ragt in der Startlage unter die Reiterleiste (Fehler von heute, Phase 1)`);
    const f = await page.evaluate(() => { const r = document.getElementById("drawFab").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    const b = await brett(); await touch([f, [f[0], b.y + 150]]);
    pruefe(t("4a orangen Punkt nach oben geschoben (Menü bleibt zu)"), await page.evaluate(() => !document.getElementById("drawFabMenu").classList.contains("open"))); }
  { const z = await zustand(); pruefe(t("4 Vorlage aus dem Vorschlag eingefügt (Kreisverkehr mit Schildern)"), z.typen.includes("kreisverkehr4") && z.typen.filter((x) => x === "vz215").length >= 2 && !(await page.$("#drawSuggest")), z); }

  // 2. Leeren (Rückfrage bestätigt), dann zwei Bänder: automatische Kreuzung
  await mehr("mClear"); await warte();
  pruefe(t("5 Tafel leeren"), (await zustand()).n === 0);
  await objekt("strassen", "band_h");
  { const z = await zustand(); pruefe(t("6 Querstraße (Band) gesetzt, Schublade zu"), z.n === 1 && z.typen[0] === "band_h" && !z.drawer, z); }
  await objekt("strassen", "band_v");
  const kreuz = await page.evaluate(() => {
    const h = DRAW.objects.find((o) => o.type === "band_h"), v = DRAW.objects.find((o) => o.type === "band_v");
    DRAW.selId = null; render();
    const d = _dpr, px = (x, y) => Array.from(_ctx.getImageData(Math.round(x * d), Math.round(y * d), 1, 1).data);
    return { sh: kreuzSpannen(h).length, sv: kreuzSpannen(v).length, mitte: px(v.x, h.y), cx: v.x, cy: h.y };
  });
  pruefe(t("7 zwei Bänder kreuzen sich automatisch (je eine Kreuzung)"), kreuz.sh === 1 && kreuz.sv === 1, kreuz);
  pruefe(t("8 Kreuzungsmitte ist Asphalt (Mittellinie dort unterbrochen)"), Math.abs(kreuz.mitte[0] - 0x4a) < 12 && Math.abs(kreuz.mitte[1] - 0x4e) < 12 && Math.abs(kreuz.mitte[2] - 0x57) < 12, kreuz.mitte);

  // 3. Schild und Auto
  await objekt("schilder", "vz205");
  { const z = await zustand(); pruefe(t("9 Schild „Vorfahrt gewähren“ gesetzt und gewählt"), z.typen.includes("vz205") && z.n === 3, z); }
  await objekt("fahrzeuge", "auto_b");
  const auto0 = await page.evaluate(() => { const o = DRAW.objects.find((x) => x.type === "auto_b"); return { id: o.id, x: o.x, y: o.y, rot: o.rot || 0, scale: o.scale || 1, sel: DRAW.selId === o.id }; });
  pruefe(t("10 Auto gesetzt und gewählt, Aktionsleiste sichtbar"), auto0.sel && (await page.evaluate(() => !document.getElementById("objCtrl").hidden)), auto0);
  // verschieben (Finger auf der Automitte, etwas unterhalb der Lenk-Zone)
  await touch([await welt(auto0.x, auto0.y + 12), await welt(auto0.x + 70, auto0.y + 52)]);
  const auto1 = await page.evaluate((id) => { const o = DRAW.objects.find((x) => x.id === id); return { x: o.x, y: o.y }; }, auto0.id);
  pruefe(t("11 Auto mit dem Finger verschoben"), Math.abs(auto1.x - auto0.x - 70) < 3 && Math.abs(auto1.y - auto0.y - 40) < 3, { auto0, auto1 });
  // drehen per Knopf
  await tippe('#objCtrl [data-mc="rot"]');
  const rot1 = await page.evaluate((id) => DRAW.objects.find((x) => x.id === id).rot, auto0.id);
  pruefe(t("12 Auto um 90° gedreht"), Math.abs(rot1 - Math.PI / 2) < 1e-6, rot1);
  // drehen am Griff (oben am Auto)
  { const gr = await page.evaluate((id) => { const o = DRAW.objects.find((x) => x.id === id), wh = objWH(o); return { a: worldOf(o, 0, -(wh.h / 2 + 24)), m: [o.x, o.y] }; }, auto0.id);
    await touch([await welt(gr.a[0], gr.a[1]), await welt(gr.m[0], gr.m[1] - 90)]);
    const r2 = await page.evaluate((id) => DRAW.objects.find((x) => x.id === id).rot, auto0.id);
    pruefe(t("13 Auto am Drehgriff gedreht (zeigt nach oben)"), Math.abs(Math.atan2(Math.sin(r2), Math.cos(r2))) < 0.05, r2); }
  // Größe am Griff (Ecke unten rechts)
  { const gr = await page.evaluate((id) => { const o = DRAW.objects.find((x) => x.id === id), wh = objWH(o); return { a: worldOf(o, wh.w / 2 + 4, wh.h / 2 + 4), m: [o.x, o.y], s: o.scale || 1 }; }, auto0.id);
    const ziel = [gr.m[0] + (gr.a[0] - gr.m[0]) * 1.5, gr.m[1] + (gr.a[1] - gr.m[1]) * 1.5];
    await touch([await welt(gr.a[0], gr.a[1]), await welt(ziel[0], ziel[1])]);
    const s2 = await page.evaluate((id) => DRAW.objects.find((x) => x.id === id).scale, auto0.id);
    pruefe(t("14 Größe am Eckgriff geändert (≈ 1,5-fach)"), Math.abs(s2 / gr.s - 1.5) < 0.12, { vorher: gr.s, nachher: s2 }); }
  // duplizieren, löschen
  await tippe('#objCtrl [data-mc="dup"]');
  { const z = await zustand(); pruefe(t("15 Auto dupliziert"), z.typen.filter((x) => x === "auto_b").length === 2 && z.n === 5, z); }
  await tippe('#objCtrl [data-mc="del"]');
  { const z = await zustand(); pruefe(t("16 Kopie gelöscht, nichts gewählt, Aktionsleiste weg"), z.n === 4 && z.sel === null && (await page.evaluate(() => document.getElementById("objCtrl").hidden)), z); }

  // 4. Rückgängig / Wiederholen
  await fabMenu("#dbUndo");
  pruefe(t("17 Rückgängig holt die gelöschte Kopie zurück"), (await zustand()).n === 5);
  await fabMenu("#dbUndo");
  pruefe(t("18 noch einmal Rückgängig: Kopie wieder weg (Duplizieren zurück)"), (await zustand()).n === 4);
  await fabMenu("#dbRedo");
  pruefe(t("19 Wiederholen: Kopie wieder da"), (await zustand()).n === 5);
  await fabMenu("#dbRedo");
  pruefe(t("20 Wiederholen: Löschen wieder ausgeführt"), (await zustand()).n === 4);

  // 5. Stift und Radierer (am Rand, wo kein Objekt ist – der Stift zeichnet ohnehin über allem)
  await fabMenu("#dbPen");
  pruefe(t("21 Stift gewählt"), (await zustand()).tool === "pen");
  const b1 = await brett(), sy = Math.round(b1.h * 0.12), sx0 = Math.round(b1.w * 0.08), sx1 = Math.round(b1.w * 0.32);
  await touch([await welt(sx0, sy), await welt(sx1, sy)]);
  const strichDa = () => page.evaluate(([x, y]) => _sCtx.getImageData(Math.round(x * _dpr), Math.round(y * _dpr), 1, 1).data[3], [Math.round((sx0 + sx1) / 2), sy]);
  { const z = await zustand(); pruefe(t("22 Strich gezeichnet"), z.strokes === 1 && (await strichDa()) > 200, { z, alpha: await strichDa() }); }
  await fabMenu("#dbErase");
  pruefe(t("23 Radierer gewählt"), (await zustand()).tool === "erase");
  await touch([await welt(sx0 - 10, sy), await welt(sx1 + 10, sy)]);
  pruefe(t("24 Radierer löscht den Strich"), (await zustand()).strokes === 2 && (await strichDa()) === 0, await strichDa());
  await fabMenu("#dbSelect");
  pruefe(t("25 zurück zur Auswahl"), (await zustand()).tool === "select");

  // 6. Tafelbild speichern, leeren, wieder laden
  const vorSpeichern = await page.evaluate(() => JSON.stringify({ o: DRAW.objects, s: DRAW.strokes, m: DRAW.marks }));
  promptAntwort = "Test Kreuzung";
  await mehr("mSave"); await warte();
  const gespeichert = await page.evaluate(() => (DB.boards || []).map((b) => ({ name: b.name, n: (b.objects || []).length, v: b.v })));
  pruefe(t("26 Tafelbild gespeichert (Name aus der Eingabe)"), gespeichert.length === 1 && gespeichert[0].name === "Test Kreuzung" && gespeichert[0].n === 4, gespeichert);
  await mehr("mClear"); await warte();
  pruefe(t("27 geleert vor dem Laden"), (await zustand()).n === 0);
  await mehr("mLoad"); await warte();
  pruefe(t("28 Liste der gespeicherten Tafelbilder zeigt das Bild"), await page.evaluate(() => /Test Kreuzung/.test(document.getElementById("loadList").textContent)));
  await tippe("#loadList .tb-load");
  { const nach = await page.evaluate(() => JSON.stringify({ o: DRAW.objects, s: DRAW.strokes, m: DRAW.marks }));
    pruefe(t("29 Tafelbild wieder geladen, genau wie vorher"), nach === vorSpeichern, { vor: vorSpeichern.slice(0, 120), nach: nach.slice(0, 120) }); }

  // 6b. Altes Tafelbild (Format bis v170, ohne Version) öffnet unverändert und wird nicht umgeschrieben
  if (await page.evaluate(() => typeof TafelFormat !== "undefined")) {
    const gespeichertV = await page.evaluate(() => DB.boards[0].v);
    pruefe(t("29a neu gespeichertes Bild hat Version 2"), gespeichertV === 2, gespeichertV);
    const altJson = await page.evaluate(() => {
      const alt = { id: 1764500000000, name: "Altes Bild", ts: "01.11.2026", objects: [{ id: 1, type: "band_h", x: 200, y: 300, scale: 1, rot: 0, cfg: { spurL: 1, spurR: 1, mitte: "gestrichelt", halt: false, pfeile: false } }, { id: 2, type: "auto_o", x: 120, y: 300, scale: 1, rot: Math.PI / 2 }], strokes: [{ color: "#2F7DD1", width: 6, erase: false, pts: [[10, 10], [60, 40]] }] };
      DB.boards.push(alt); save(); return JSON.stringify(alt);
    });
    await mehr("mLoad"); await warte();
    await tippe('#loadList .tb-load[data-load="1764500000000"]');
    const nach = await page.evaluate(() => ({ typen: DRAW.objects.map((o) => o.type).join(","), strokes: DRAW.strokes.length, marks: DRAW.marks.length, gespeichert: JSON.stringify(DB.boards.find((b) => b.id === 1764500000000)) }));
    pruefe(t("29b altes Bild ohne Version öffnet (Straße, Auto, Strich)"), nach.typen === "band_h,auto_o" && nach.strokes === 1 && nach.marks === 0, nach);
    pruefe(t("29c altes Bild bleibt im Speicher unverändert (kein v, nichts umgeschrieben)"), nach.gespeichert === altJson, nach.gespeichert);
    await page.evaluate(() => DB.boards.push({ id: 1764600000000, name: "Zukunft", ts: "01.01.2027", v: 9, objects: [{ id: 1, type: "neu" }], strokes: [] }));
    const vorZukunft = await page.evaluate(() => DRAW.objects.length);
    await page.evaluate(() => loadBoard(1764600000000)); await warte();
    pruefe(t("29d Bild aus neuerer Version öffnet nicht, Hinweis „aktualisieren“"), (await page.evaluate(() => DRAW.objects.length)) === vorZukunft && /aktualisier/i.test(await page.evaluate(() => document.getElementById("toast").textContent)));
    await page.evaluate(() => { DB.boards = DB.boards.filter((b) => b.id < 1764600000000 || b.id > 1764600000000); });
  }

  // 7. Vorlage (Szene) aus der Schublade
  await werkzeuge("objekte"); await tippe('#objTabs .obj-tab[data-cat="szenen"]'); await tippe('#objGrid .mag-item[data-preset="vorfahrt"]'); await warte();
  { const z = await zustand(), soll = await page.evaluate(() => PRESETS.vorfahrt.items.map((i) => i.t).join(","));
    pruefe(t("30 Szene „Vorfahrtstraße“ ersetzt die Tafel"), z.typen.join(",") === soll && z.typen.includes("vz306"), { z, soll }); }

  // 8. Fahrschulweite Bibliothek (Attrappe): teilen und laden
  promptAntwort = "Geteilte Vorfahrt";
  await mehr("mSharedLib"); await warte(300);
  await tippe("#sharedPush"); await warte(300);
  const gesendet = await page.evaluate(() => window.__T.gesendet[0] || null);
  if (await page.evaluate(() => typeof TafelFormat !== "undefined")) pruefe(t("31a Bibliothek: geteiltes Bild hat Version 2"), gesendet && gesendet.daten && gesendet.daten.v === 2);
  pruefe(t("31 Bibliothek: Tafel geteilt (Objekte gesendet)"), gesendet && gesendet.name === "Geteilte Vorfahrt" && gesendet.daten && gesendet.daten.objects.length > 3, gesendet && { name: gesendet.name, keys: Object.keys(gesendet.daten || {}) });
  const geteilteTypen = await page.evaluate(() => DRAW.objects.map((o) => o.type).join(","));
  await page.evaluate(() => { DRAW.objects = []; render(); });
  await tippe("#sharedList .tb-load[data-sload]"); await warte();
  pruefe(t("32 Bibliothek: geteiltes Tafelbild geladen"), (await page.evaluate(() => DRAW.objects.map((o) => o.type).join(","))) === geteilteTypen);

  // 9. PNG-Export startet
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 5000 }).catch(() => null), mehr("mExport")]);
  pruefe(t("33 PNG-Export startet (Datei Tafel_….png)"), !!dl && /^Tafel_[\d-]+\.png$/.test(dl.suggestedFilename()), dl && dl.suggestedFilename());

  // 10. Zurück aus der Tafel, keine Fehler
  await tippe("#drawBack"); await warte(300);
  pruefe(t("34 Zurück verlässt die Tafel"), await page.evaluate(() => !document.getElementById("board")));
  // 11. Seitenverlauf (Fund Prüf-Team W39): Zurück-Taste und Pfeil oben führen zur Seite davor
  const titel = () => page.evaluate(() => document.getElementById("tbTitle").textContent.trim());
  const zurPlanTafel = async () => { await page.evaluate(() => routePlan("t1")); await warte(300); const k = page.getByRole("button", { name: /Zur Verkehrstafel/ }); await k.evaluate((e) => e.scrollIntoView({ block: "center" })); await warte(200); await k.tap(); await warte(500); };
  await zurPlanTafel();
  pruefe(t("34a Pfeil oben ist auf der Tafel sichtbar"), await page.evaluate(() => { const b = document.getElementById("navBackBtn"); return !!b && b.offsetParent !== null && getComputedStyle(b).visibility !== "hidden"; }));
  await page.evaluate(() => history.back()); await warte(500);
  pruefe(t("34b Zurück-Taste aus der Tafel → Ausbildungsplan"), (await titel()) === "Ausbildungsplan" && !(await page.$("#board")), await titel());
  await zurPlanTafel();
  await tippe("#navBackBtn"); await warte(400);
  pruefe(t("34c Pfeil oben aus der Tafel → Ausbildungsplan"), (await titel()) === "Ausbildungsplan" && !(await page.$("#board")), await titel());
  await page.evaluate(() => routeHome()); await warte(300);
  const vorTitel = await titel();
  await page.evaluate(() => routeDraw()); await warte(400);
  pruefe(t("34d Tafel über das Menü steht im Verlauf"), await page.evaluate(() => _navStack.length > 0 && _navStack[_navStack.length - 1].name === "routeDraw"));
  await page.evaluate(() => history.back()); await warte(500);
  pruefe(t("34e Zurück-Taste nach Menü-Weg → Seite davor"), (await titel()) === vorTitel && !(await page.$("#board")), [vorTitel, await titel()]);
  pruefe(t("35 FAB-Menü ging jedes Mal auf"), stillFehler === 0, stillFehler);
  pruefe(t("36 keine JS-Fehler"), jsFehler.length === 0, jsFehler);
  pruefe(t("37 keine Fehler in der Konsole"), konsole.length === 0, konsole);
  await ctx.close();
}

await browser.close();
server.close();
console.log(`\n${gut} ok, ${bad} Fehler`);
process.exit(bad ? 1 : 0);
