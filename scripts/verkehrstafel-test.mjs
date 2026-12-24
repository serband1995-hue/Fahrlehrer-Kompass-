// Verkehrstafel-Test (W39, Phase 0; W40, Phase 1: neue Bedienung „Inspektor“): der ganze Ablauf der Tafel, wie am Handy/Tablet mit dem Finger.
// W40: Leiste oben, Bibliothek rechts (Handy: Blatt), Objekt-Bereich, feste Straßen mit Schloss, Vorlagen ersetzen mit Rückgängig,
// alle Straßen-Vorlagen und Szenen, Suche, Schilder in Kategorien, Zoom, Ziehen aus der Leiste, Funktionsliste von v171,
// die drei alten Fehler (Menü unter der Reiterleiste, ✕ verdeckt, „Mehr“ öffnet nach dem Laden die Bibliothek).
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
  pruefe("A1 lesbar bis Version 3, Grundversion 2", TF.VERSION === 3 && TF.BASIS === 2);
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
  const zukunft = TF.lesen({ v: 4, objects: [{ id: 1, type: "neu" }], strokes: [], marks: [] });
  pruefe("A10 Bild aus neuerer App-Version: nicht öffnen, Hinweis", !zukunft.ok && zukunft.grund === "neuer" && /aktualisier/i.test(zukunft.text || ""), zukunft);
  pruefe("A11 kaputte Einträge: kein Absturz, leere Tafel statt Fehler", (() => { try { const r = [TF.lesen(null), TF.lesen({ objects: "x", strokes: null })]; return r[0].ok === false && r[1].ok && r[1].daten.objects.length === 0 && r[1].daten.strokes.length === 0; } catch (e) { return false; } })());
  pruefe("A12 Version als Text ('2') zählt wie 2", TF.lesen({ v: "2", objects: [], strokes: [], marks: [] }).version === 2);
  // W40: Version 3 nur für Bilder mit neuen Bausteinen (Straßen-Vorlagen), damit v171 „bitte aktualisieren“ zeigt statt abzustürzen
  const mitVorlage = { objects: [{ id: 1, type: "lay_einbahn", x: 0, y: 0, scale: 1, rot: 0, fest: true }, { id: 2, type: "auto_o", x: 31, y: 200, rot: 0 }], strokes: [], marks: [] };
  const w3 = TF.schreiben(mitVorlage);
  pruefe("A13 Bild mit Straßen-Vorlage wird als Version 3 gespeichert", w3.v === 3 && w3.objects[0].fest === true, w3.v);
  pruefe("A14 Bild ohne neue Bausteine bleibt Version 2 (auch nach Neu-Speichern eines v2-Bilds)", TF.schreiben(TF.lesen(neu).daten).v === 2 && TF.schreiben({ objects: [{ type: "band_h", fest: true }] }).v === 2);
  const v3vorher = JSON.stringify(w3), r3 = TF.lesen(w3);
  pruefe("A15 v3 öffnet in v172, Lesen ändert nichts", r3.ok && r3.version === 3 && JSON.stringify(w3) === v3vorher && r3.daten.objects[0].type === "lay_einbahn");
  pruefe("A16 Vorlage entfernt → wieder Version 2", TF.schreiben({ objects: r3.daten.objects.filter((o) => !/^lay_/.test(o.type)) }).v === 2);
  // So reagiert v171: ihr lesen() lehnt alles über Version 2 mit „aktualisieren“ ab (dieselbe Regel wie A10, dort mit VERSION 2)
  pruefe("A17 Regel von v171: Version 3 > 2 → nicht öffnen, Hinweis", (() => { const v171 = (b) => (TF.versionVon(b) > 2 ? { ok: false, grund: "neuer" } : { ok: true }); return v171(w3).ok === false && v171(TF.schreiben({ objects: [] })).ok === true; })());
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
    if (pts.length > 1) { const [ex, ey] = pts[pts.length - 1]; await page.waitForTimeout(90); await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: ex, y: ey, id: 1 }] }); await page.waitForTimeout(90); } // Finger kurz ruhig: sonst „wirft“ Chromium den Wisch und schluckt den nächsten Tipp
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await warte(400); // sonst hält Chromium den nächsten Tipp für einen Doppeltipp und schickt kein click
  };
  // Welt → Bildschirm (die Ansicht kann gezoomt oder bei offener Bibliothek am Tablet verschoben sein)
  const welt = async (wx, wy) => { const b = await brett(); const v = await page.evaluate(() => _view); return [b.x + wx * v.scale + v.x, b.y + wy * v.scale + v.y]; };
  const schmal = await page.evaluate(() => window.innerWidth < 700);
  const leisteOffen = () => page.evaluate(() => !!DRAW.drawerOpen);
  // Frei antippbar? (nichts liegt darüber – so wurden die alten Fehler „verdeckt“ gefunden)
  const frei = (sel) => page.evaluate((sel) => { const x = document.querySelector(sel); if (!x || x.offsetParent === null) return false; const r = x.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && (e === x || x.contains(e)); }, sel);
  // Ein Fenster gleitet nach closeSheet noch etwa 0,26 s nach unten und liegt so lange über den Knöpfen. Warten, bis es wirklich weg ist, statt fester Zeit
  // (24.12.2026: auf einem langsamen GitHub-Rechner reichten 0,2 s nicht). Nach 3 s geht es weiter: Bleibt es stehen, meldet frei() es wie bisher als verdeckt.
  const blattWeg = async () => { await page.waitForFunction(() => { const b = document.getElementById("sheet"), d = document.getElementById("sheetScrim"); return (!b || b.getBoundingClientRect().top >= window.innerHeight - 1) && (!d || getComputedStyle(d).pointerEvents === "none"); }, null, { timeout: 3000 }).catch(() => console.log(`HINWEIS ${g.name}: Fenster ist nach 3 s noch nicht weg`)); };
  let verdeckt = 0;
  const tippeFrei = async (sel) => { if (!(await frei(sel))) { verdeckt++; console.log(`HINWEIS ${g.name}: ${sel} ist verdeckt oder unsichtbar`); } await tippe(sel); };
  const leiste = async (tab) => { if (!(await leisteOffen())) await tippeFrei("#tvLeisteKnopf"); if (tab) await tippeFrei(`#tdTabs .td-tab[data-tab="${tab}"]`); };
  const schliessen = async () => { if (await leisteOffen()) await tippeFrei("#tdClose"); };
  // Ein Element aus der Leiste setzen; am Handy danach das Blatt schließen, damit die Tafel wieder frei ist
  const objekt = async (tab, typ) => { await leiste(tab); const k = page.locator(`#tdBody [data-obj="${typ}"]`).first(); await k.scrollIntoViewIfNeeded(); await k.tap(); await warte(); if (schmal) await schliessen(); };
  const mehr = async (id) => { await leiste("mehr"); if (await page.$("#sharedBack")) { console.log(`HINWEIS ${g.name}: „Mehr“ zeigt noch die Bibliothek`); await tippe("#sharedBack"); } const k = page.locator("#" + id); await k.scrollIntoViewIfNeeded(); await k.tap(); await warte(); };
  // Knopf im Objekt-Bereich: in der Leiste (Tablet, Leiste offen) oder als Leiste auf der Tafel
  const aktion = async (mc) => { const sel = (await page.evaluate(() => !document.getElementById("tvInsp").hidden)) ? `#tvInsp [data-mc="${mc}"]` : `#objCtrl [data-mc="${mc}"]`; await tippeFrei(sel); };
  const leer = (wx, wy) => page.evaluate(([x, y]) => !hitObject(x, y), [wx, wy]);

  // 1. Aus dem Ausbildungsplan: „Zur Verkehrstafel“, Vorschlag zum letzten Fehler einfügen (Vorlage)
  await page.evaluate(() => routePlan("t1")); await warte(300);
  { const k = page.getByRole("button", { name: /Zur Verkehrstafel/ }); await k.evaluate((e) => e.scrollIntoView({ block: "center" })); await warte(200); await k.tap(); await warte(500); }
  pruefe(t("1 „Zur Verkehrstafel“ öffnet die Tafel"), await page.evaluate(() => !!document.getElementById("board") && document.getElementById("tbTitle").textContent === "Verkehrstafel"));
  const brett0 = await brett();
  pruefe(t("2 Tafel füllt die Breite (Canvas ≥ 85 % breit) und endet über der Reiterleiste"), brett0.w >= g.width * 0.85 && brett0.h > 200 && (await page.evaluate(() => { const t = document.querySelector(".tabbar"), b = document.getElementById("board").getBoundingClientRect(); return !t || getComputedStyle(t).display === "none" || b.bottom <= t.getBoundingClientRect().top + 1; })), brett0);
  pruefe(t("2a kein schwebender Punkt, kein Punkt-Menü mehr"), await page.evaluate(() => !document.getElementById("drawFab") && !document.getElementById("drawFabMenu")));
  pruefe(t("2b Leiste oben: Zurück, Auswahl, Stift, Radierer, Rückgängig, Wiederholen, Bibliothek frei antippbar"), (await Promise.all(["#drawBack", "#dbSelect", "#dbPen", "#dbErase", "#dbUndo", "#dbRedo", "#tvLeisteKnopf"].map(frei))).every(Boolean));
  pruefe(t("2c Tippflächen oben mindestens 44 px"), await page.evaluate(() => ["#drawBack", "#dbSelect", "#dbPen", "#dbErase", "#dbUndo", "#dbRedo", "#tvLeisteKnopf"].every((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.width >= 43.5 && r.height >= 39.5; })));
  pruefe(t("3 Vorschlag zum letzten Fehler (Kreisverkehr) wird gezeigt"), await page.evaluate(() => /Kreisverkehr/.test((document.getElementById("drawSuggest") || {}).textContent || "")));
  await tippe("#drawSuggestGo"); await warte(200);
  { const z = await zustand(); pruefe(t("4 Vorlage aus dem Vorschlag eingefügt (neuer Kreisverkehr mit Schildern)"), z.typen.includes("lay_kreisel4") && z.typen.filter((x) => x === "vz215").length >= 2 && !(await page.$("#drawSuggest")), z); }
  pruefe(t("4a Straße der Szene ist fest, Schloss „Straße bearbeiten“ sichtbar"), await page.evaluate(() => DRAW.objects.find((o) => o.type === "lay_kreisel4").fest === true && !document.getElementById("tvSchloss").hidden && /Straße bearbeiten/.test(document.getElementById("tvSchloss").textContent)));

  // 2. Leeren (Rückfrage bestätigt), dann zwei Bänder: automatische Kreuzung
  await mehr("mClear"); await warte();
  pruefe(t("5 Tafel leeren"), (await zustand()).n === 0);
  await objekt("strassen", "band_h");
  { const z = await zustand(); pruefe(t("6 Querstraße (Band) gesetzt, fest und noch gewählt"), z.n === 1 && z.typen[0] === "band_h" && z.sel !== null && (await page.evaluate(() => DRAW.objects[0].fest === true)), z); }
  await objekt("strassen", "band_v");
  const kreuz = await page.evaluate(() => {
    const h = DRAW.objects.find((o) => o.type === "band_h"), v = DRAW.objects.find((o) => o.type === "band_v");
    DRAW.selId = null; render();
    const d = _dpr, px = (x, y) => Array.from(_ctx.getImageData(Math.round((x * _view.scale + _view.x) * d), Math.round((y * _view.scale + _view.y) * d), 1, 1).data);
    return { sh: kreuzSpannen(h).length, sv: kreuzSpannen(v).length, mitte: px(v.x, h.y), cx: v.x, cy: h.y, soll: TafelStrassen.farben(false).asph };
  });
  pruefe(t("7 zwei Bänder kreuzen sich automatisch (je eine Kreuzung)"), kreuz.sh === 1 && kreuz.sv === 1, kreuz);
  { const hex = kreuz.soll.slice(1).match(/../g).map((x) => parseInt(x, 16)); pruefe(t("8 Kreuzungsmitte ist Asphalt (Mittellinie dort unterbrochen)"), hex.every((v, i) => Math.abs(kreuz.mitte[i] - v) < 12), kreuz.mitte); }

  // 2b. Feste Straße: Tippen wählt nichts, Ziehen verschiebt nichts; Schloss öffnet, Rückgängig
  { const b = await brett(); const pt = await page.evaluate(() => { const h = DRAW.objects.find((o) => o.type === "band_h"), v = DRAW.objects.find((o) => o.type === "band_v"); return { x: Math.max(40, v.x - 160), y: h.y, hy: h.y }; });
    await touch([await welt(pt.x, pt.y)]);
    pruefe(t("8a Tippen auf die feste Straße wählt nichts aus"), (await zustand()).sel === null);
    await touch([await welt(pt.x, pt.y), await welt(pt.x, pt.y + 90)]);
    pruefe(t("8b Ziehen auf der festen Straße verschiebt sie nicht"), (await page.evaluate(() => DRAW.objects.find((o) => o.type === "band_h").y)) === pt.hy);
    await tippeFrei("#tvSchloss");
    pruefe(t("8c Schloss offen: „Straße fertig“"), await page.evaluate(() => DRAW.strassenFrei === true && /Straße fertig/.test(document.getElementById("tvSchloss").textContent)));
    await touch([await welt(pt.x, pt.y), await welt(pt.x, pt.y + 60)]);
    const y2 = await page.evaluate(() => DRAW.objects.find((o) => o.type === "band_h").y);
    pruefe(t("8d mit offenem Schloss lässt sich die Straße verschieben"), Math.abs(y2 - pt.hy - 60) < 3, { vor: pt.hy, nach: y2 });
    await tippe("#dbUndo");
    pruefe(t("8e Rückgängig holt die alte Lage zurück"), (await page.evaluate(() => DRAW.objects.find((o) => o.type === "band_h").y)) === pt.hy);
    await tippeFrei("#tvSchloss");
    pruefe(t("8f Schloss wieder zu, nichts gewählt"), await page.evaluate(() => DRAW.strassenFrei === false && DRAW.selId === null)); }

  // 3. Schild und Auto
  // Tablet: Mitte des freien Teils neben der offenen Leiste; Handy: das Blatt geht beim Setzen zu, Mitte der ganzen Tafel
  await leiste("schilder"); let mitte9 = await page.evaluate(() => sichtMitte()); await objekt("schilder", "vz205"); if (schmal) mitte9 = await page.evaluate(() => sichtMitte());
  { const z = await zustand(); pruefe(t("9 Schild „Vorfahrt gewähren“ gesetzt und gewählt"), z.typen.includes("vz205") && z.n === 3, z);
    const lage = await page.evaluate((c) => { const o = DRAW.objects.find((x) => x.type === "vz205"); return Math.hypot(o.x - c[0], o.y - c[1]); }, mitte9);
    pruefe(t("9a Antippen setzt das Schild in die Mitte des freien Bereichs"), lage < 2, lage); }
  await objekt("fahrzeuge", "auto_b");
  const auto0 = await page.evaluate(() => { const o = DRAW.objects.find((x) => x.type === "auto_b"); return { id: o.id, x: o.x, y: o.y, rot: o.rot || 0, scale: o.scale || 1, sel: DRAW.selId === o.id }; });
  pruefe(t("10 Auto gesetzt und gewählt, Objekt-Bereich sichtbar"), auto0.sel && (await page.evaluate(() => !document.getElementById("objCtrl").hidden || !document.getElementById("tvInsp").hidden)), auto0);
  pruefe(t("10a neues Auto ist eine detaillierte Zeichnung (nicht die alte)"), await page.evaluate(() => !!window.TafelFahrzeuge && OBJ_BY_TYPE.auto_b.svg === TafelFahrzeuge.auto("#2F7DD1") && OBJ_IMG.auto_b.complete && OBJ_IMG.auto_b.naturalWidth > 0));
  // verschieben (Finger auf der Automitte, etwas unterhalb der Lenk-Zone)
  await touch([await welt(auto0.x, auto0.y + 12), await welt(auto0.x + 70, auto0.y + 52)]);
  const auto1 = await page.evaluate((id) => { const o = DRAW.objects.find((x) => x.id === id); return { x: o.x, y: o.y }; }, auto0.id);
  pruefe(t("11 Auto mit dem Finger verschoben"), Math.abs(auto1.x - auto0.x - 70) < 3 && Math.abs(auto1.y - auto0.y - 40) < 3, { auto0, auto1 });
  await aktion("rot");
  const rot1 = await page.evaluate((id) => DRAW.objects.find((x) => x.id === id).rot, auto0.id);
  pruefe(t("12 Auto um 90° gedreht"), Math.abs(rot1 - Math.PI / 2) < 1e-6, rot1);
  await aktion("rotL");
  pruefe(t("12a 15° zurückgedreht (Knopf)"), Math.abs((await page.evaluate((id) => DRAW.objects.find((x) => x.id === id).rot, auto0.id)) - Math.PI * 5 / 12) < 1e-6);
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
    pruefe(t("14 Größe am Eckgriff geändert (≈ 1,5-fach)"), Math.abs(s2 / gr.s - 1.5) < 0.12, { vorher: gr.s, nachher: s2 });
    await aktion("gr");
    const s3 = await page.evaluate((id) => DRAW.objects.find((x) => x.id === id).scale, auto0.id);
    pruefe(t("14a Größer-Knopf (+15 %)"), Math.abs(s3 / s2 - 1.15) < 0.01, { s2, s3 }); }
  // nach vorn / nach hinten
  await aktion("hin");
  pruefe(t("14b „Nach hinten“ legt das Auto an den Anfang der Reihenfolge"), (await page.evaluate((id) => DRAW.objects[0].id === id, auto0.id)));
  await aktion("vor");
  pruefe(t("14c „Nach vorn“ legt es ans Ende"), (await page.evaluate((id) => DRAW.objects[DRAW.objects.length - 1].id === id, auto0.id)));
  // Lichter: Blinker links über den Objekt-Bereich
  await aktion("props"); await warte(250);
  pruefe(t("14d Lichter-Blatt: Blinker, Bremslicht, toter Winkel"), await page.evaluate(() => ["bl", "br", "bk", "tw"].every((k) => !!document.querySelector(`#sheet [data-pk="${k}"]`))));
  await tippe('#sheet [data-pk="bl"]'); await tippe("#prOk"); await blattWeg(); await warte(300);
  pruefe(t("14e Blinker links an"), await page.evaluate((id) => !!DRAW.objects.find((x) => x.id === id).props.bl, auto0.id));
  // duplizieren, löschen
  await aktion("dup");
  { const z = await zustand(); pruefe(t("15 Auto dupliziert"), z.typen.filter((x) => x === "auto_b").length === 2 && z.n === 5, z); }
  // Fehler von v170: am Handy lag die Aktionsleiste über dem ✕ – jetzt muss das ✕ frei sein, auch mit gewähltem Objekt
  await leiste("fahrzeuge");
  pruefe(t("15a Bibliothek offen + Objekt gewählt: ✕ ist frei antippbar"), await frei("#tdClose"));
  await schliessen();
  pruefe(t("15b ✕ schließt die Bibliothek"), !(await leisteOffen()) || !schmal);
  await aktion("del");
  { const z = await zustand(); pruefe(t("16 Kopie gelöscht, nichts gewählt, Objekt-Bereich weg"), z.n === 4 && z.sel === null && (await page.evaluate(() => document.getElementById("objCtrl").hidden && document.getElementById("tvInsp").hidden)), z); }

  // 4. Rückgängig / Wiederholen
  await tippeFrei("#dbUndo");
  pruefe(t("17 Rückgängig holt die gelöschte Kopie zurück"), (await zustand()).n === 5);
  await tippeFrei("#dbUndo");
  pruefe(t("18 noch einmal Rückgängig: Kopie wieder weg (Duplizieren zurück)"), (await zustand()).n === 4);
  await tippeFrei("#dbRedo");
  pruefe(t("19 Wiederholen: Kopie wieder da"), (await zustand()).n === 5);
  await tippeFrei("#dbRedo");
  pruefe(t("20 Wiederholen: Löschen wieder ausgeführt"), (await zustand()).n === 4);

  // 5. Stift und Radierer (am Rand, wo kein Objekt ist – der Stift zeichnet ohnehin über allem)
  await tippeFrei("#dbPen");
  pruefe(t("21 Stift gewählt"), (await zustand()).tool === "pen");
  await tippeFrei("#dbPen");
  pruefe(t("21a zweites Tippen auf Stift: Farbe und Stärke"), await page.evaluate(() => !document.getElementById("tvStiftPop").hidden && document.querySelectorAll("#tvStiftPop .sw").length === 6 && document.querySelectorAll("#tvStiftPop .ws").length === 3));
  await tippe('#tvStiftPop .sw[data-col="#2F7DD1"]');
  pruefe(t("21b Stiftfarbe gewählt (Punkt am Stift zeigt sie)"), await page.evaluate(() => DRAW.color === "#2F7DD1" && getComputedStyle(document.getElementById("tvStiftFarbe")).backgroundColor === "rgb(47, 125, 209)"));
  const b1 = await brett(), v1 = await page.evaluate(() => _view), sy = Math.round(b1.h * 0.12), sx0 = Math.round(b1.w * 0.08 - v1.x), sx1 = Math.round(b1.w * 0.32 - v1.x); // Weltpunkte im sichtbaren linken Teil
  await touch([await welt(sx0, sy), await welt(sx1, sy)]);
  pruefe(t("21c Tippen auf die Tafel schließt die Stift-Auswahl"), await page.evaluate(() => document.getElementById("tvStiftPop").hidden));
  const strichDa = () => page.evaluate(([x, y]) => _sCtx.getImageData(Math.round(x * _dpr), Math.round(y * _dpr), 1, 1).data[3], [Math.round((sx0 + sx1) / 2), sy]);
  { const z = await zustand(); pruefe(t("22 Strich gezeichnet"), z.strokes === 1 && (await strichDa()) > 200, { z, alpha: await strichDa() }); }
  await tippeFrei("#dbErase");
  pruefe(t("23 Radierer gewählt"), (await zustand()).tool === "erase");
  await touch([await welt(sx0 - 10, sy), await welt(sx1 + 10, sy)]);
  pruefe(t("24 Radierer löscht den Strich"), (await zustand()).strokes === 2 && (await strichDa()) === 0, await strichDa());
  await tippeFrei("#dbErase"); await warte(250);
  pruefe(t("24a zweites Tippen auf Radierer: Einstellungen"), await page.evaluate(() => !!document.getElementById("erClearStrokes") && !!document.getElementById("erStroke")));
  await page.evaluate(() => closeSheet()); await blattWeg(); await warte(250);
  await tippeFrei("#dbSelect");
  pruefe(t("25 zurück zur Auswahl"), (await zustand()).tool === "select");

  // 5b. Zoom: Knöpfe und Mausrad
  await tippeFrei("#tvZoomGr");
  pruefe(t("25a Zoom + vergrößert (125 %)"), await page.evaluate(() => Math.abs(_view.scale - 1.25) < 1e-6 && /125/.test(document.getElementById("tvZoomWert").textContent)));
  await tippeFrei("#tvZoomKl");
  pruefe(t("25b Zoom − zurück auf 100 %"), await page.evaluate(() => _view.scale === 1));
  { const b = await brett(); await page.mouse.move(b.x + b.w * 0.3, b.y + b.h * 0.4); await page.mouse.wheel(0, -300); await warte(150);
    pruefe(t("25c Mausrad zoomt hinein"), await page.evaluate(() => _view.scale > 1.2)); await page.evaluate(() => { _view = { scale: 1, x: 0, y: 0 }; render(); }); }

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
    pruefe(t("29 Tafelbild wieder geladen, genau wie vorher (mit „fest“)"), nach === vorSpeichern && /"fest":true/.test(nach), { vor: vorSpeichern.slice(0, 120), nach: nach.slice(0, 120) }); }

  // 6b. Altes Tafelbild (Format bis v170, ohne Version) öffnet unverändert und wird nicht umgeschrieben
  if (await page.evaluate(() => typeof TafelFormat !== "undefined")) {
    const gespeichertV = await page.evaluate(() => DB.boards[0].v);
    pruefe(t("29a neu gespeichertes Bild hat Version 2"), gespeichertV === 2, gespeichertV);
    const altJson = await page.evaluate(() => {
      const alt = { id: 1764500000000, name: "Altes Bild", ts: "01.11.2026", objects: [{ id: 1, type: "band_h", x: 200, y: 300, scale: 1, rot: 0, cfg: { spurL: 1, spurR: 1, mitte: "gestrichelt", halt: false, pfeile: false } }, { id: 2, type: "auto_o", x: 120, y: 300, scale: 1, rot: Math.PI / 2 }, { id: 3, type: "kreisverkehr4", x: 300, y: 200, scale: 0.5, rot: 0 }], strokes: [{ color: "#2F7DD1", width: 6, erase: false, pts: [[10, 10], [60, 40]] }] };
      DB.boards.push(alt); save(); return JSON.stringify(alt);
    });
    await mehr("mLoad"); await warte();
    await tippe('#loadList .tb-load[data-load="1764500000000"]');
    const nach = await page.evaluate(() => ({ typen: DRAW.objects.map((o) => o.type).join(","), strokes: DRAW.strokes.length, marks: DRAW.marks.length, gespeichert: JSON.stringify(DB.boards.find((b) => b.id === 1764500000000)) }));
    pruefe(t("29b altes Bild ohne Version öffnet (Straße, Auto, alter Kreisel, Strich)"), nach.typen === "band_h,auto_o,kreisverkehr4" && nach.strokes === 1 && nach.marks === 0, nach);
    pruefe(t("29c altes Bild bleibt im Speicher unverändert (kein v, kein fest, nichts umgeschrieben)"), nach.gespeichert === altJson, nach.gespeichert);
    // alte Straße ohne „fest“ bleibt wie früher verschiebbar
    { const p0 = await page.evaluate(() => { const o = DRAW.objects.find((x) => x.type === "band_h"); return { x: 30, y: o.y }; });
      pruefe(t("29c2 alte Straße (ohne „fest“) lässt sich wie früher antippen"), await page.evaluate(([x, y]) => { const o = hitObject(x, y); return !!o && o.type === "band_h"; }, [p0.x, p0.y])); }
    await page.evaluate(() => DB.boards.push({ id: 1764600000000, name: "Zukunft", ts: "01.01.2027", v: 9, objects: [{ id: 1, type: "neu" }], strokes: [] }));
    const vorZukunft = await page.evaluate(() => DRAW.objects.length);
    await page.evaluate(() => loadBoard(1764600000000)); await warte();
    pruefe(t("29d Bild aus neuerer Version öffnet nicht, Hinweis „aktualisieren“"), (await page.evaluate(() => DRAW.objects.length)) === vorZukunft && /aktualisier/i.test(await page.evaluate(() => document.getElementById("toast").textContent)));
    await page.evaluate(() => { DB.boards = DB.boards.filter((b) => b.id < 1764600000000 || b.id > 1764600000000); });
    // Unbekannter Objekt-Typ in einem v2-Bild (z. B. aus einer späteren Phase): kein Absturz
    pruefe(t("29e unbekannter Objekt-Typ: Tafel zeichnet einen Platzhalter, kein Fehler"), await page.evaluate(() => { try { DRAW.objects.push({ id: 999, type: "gibt_es_nicht", x: 40, y: 40 }); DRAW.objects.push({ id: 998, type: "ohne_lage" }); render(); hitObject(40, 40); drawOrder(); DRAW.objects.splice(-2); render(); return true; } catch (e) { return e.message; } }) === true);
  }

  // 7. Straßen-Vorlage ersetzt nur die Straße (eigene Autos bleiben), Rückgängig holt die alte Straße zurück
  await objekt("fahrzeuge", "auto_g"); await page.evaluate(() => { DRAW.selId = null; render(); });
  const vorVorlage = await page.evaluate(() => DRAW.objects.map((o) => o.type).join(","));
  await leiste("strassen"); { const k = page.locator('#tdBody [data-lay="einbahn"]'); await k.scrollIntoViewIfNeeded(); await k.tap(); await warte(); }
  { const z = await zustand(); pruefe(t("30 Straßen-Vorlage „Einbahnstraße“ ersetzt die alte Straße, Auto bleibt"), z.typen.includes("lay_einbahn") && !z.typen.includes("band_h") && !z.typen.includes("kreisverkehr4") && z.typen.includes("auto_o") && z.typen.includes("auto_g"), z); }
  await tippeFrei("#dbUndo");
  pruefe(t("30a Rückgängig: alte Straße wieder da, Vorlage weg"), (await page.evaluate(() => DRAW.objects.map((o) => o.type).join(","))) === vorVorlage);
  if (schmal) await schliessen();
  // Szene mit eigenen Sachen auf der Tafel: Rückfrage „Ersetzen?“ / „Dazulegen“
  await leiste("szenen"); { const k = page.locator('#tdBody [data-preset="sz_kreisel2"]'); await k.scrollIntoViewIfNeeded(); await k.tap(); await warte(300); }
  pruefe(t("30b eigene Sachen auf der Tafel: Rückfrage „Ersetzen?“ mit „Dazulegen“"), await page.evaluate(() => !!document.getElementById("szErsetzen") && !!document.getElementById("szDazu")));
  await tippe("#szDazu"); await warte(300);
  { const z = await zustand(); pruefe(t("30c „Dazulegen“: Szene da, eigene Autos bleiben, alte Straße weg"), z.typen.includes("lay_kreisel2") && z.typen.includes("auto_g") && !z.typen.includes("band_h") && z.strokes >= 1, z); }
  await tippeFrei("#dbUndo");
  pruefe(t("30d Rückgängig nach „Dazulegen“: alter Stand"), (await page.evaluate(() => DRAW.objects.map((o) => o.type).join(","))) === vorVorlage);
  await leiste("szenen"); { const k = page.locator('#tdBody [data-preset="vorfahrt"]'); await k.scrollIntoViewIfNeeded(); await k.tap(); await warte(300); }
  await tippe("#szErsetzen"); await warte(300);
  { const z = await zustand(), soll = await page.evaluate(() => PRESETS.vorfahrt.items.map((i) => i.t).join(","));
    pruefe(t("30e „Ersetzen“: Szene „Vorfahrtstraße“ ersetzt die ganze Tafel (auch Striche)"), z.typen.join(",") === soll && z.typen.includes("vz306") && z.strokes === 0, { z, soll }); }
  pruefe(t("30f Straßen der Szene sind fest, Autos nicht"), await page.evaluate(() => DRAW.objects.filter((o) => o.type.startsWith("band")).every((o) => o.fest) && DRAW.objects.filter((o) => o.type.startsWith("auto")).every((o) => !o.fest)));
  // Jede Straßen-Vorlage und jede Szene lädt ohne Fehler und zeichnet etwas
  { const r = await page.evaluate(() => { const fehler = [], leerBild = [];
      const bild = () => { DRAW.selId = null; render(); const d = _ctx.getImageData(Math.round(_W * _dpr / 3), Math.round(_H * _dpr / 2), 1, 1).data; return d[0] + "," + d[1] + "," + d[2]; };
      Object.keys(TafelStrassen.VORLAGEN).forEach((k) => { try { placeLayout(k); if (!DRAW.objects.some((o) => o.type === "lay_" + k)) fehler.push(k + ": fehlt"); if (bild() === "246,244,239") leerBild.push(k); } catch (e) { fehler.push(k + ": " + e.message); } });
      Object.keys(PRESETS).forEach((k) => { try { placePreset(k, "ersetzen"); const n = PRESETS[k].items.filter((i) => OBJ_BY_TYPE[i.t]).length + (PRESETS[k].lay ? 1 : 0); if (DRAW.objects.length !== n) fehler.push(k + ": " + DRAW.objects.length + "≠" + n); bild(); } catch (e) { fehler.push(k + ": " + e.message); } });
      return { fehler, leerBild, lay: Object.keys(TafelStrassen.VORLAGEN).length, sz: Object.keys(PRESETS).length, neu: Object.keys(PRESETS).filter((k) => PRESETS[k].lay).length }; });
    pruefe(t("30g alle Straßen-Vorlagen und Szenen laden ohne Fehler und füllen das Bild"), r.fehler.length === 0 && r.leerBild.length === 0 && r.lay >= 21 && r.sz >= 33, r);
    pruefe(t("30h mindestens 15 neue Straßen-Vorlagen und neue Szenen mit Schildern"), r.lay - 1 >= 15 && r.neu >= 15, r); }
  // Fund Richter: am Hochformat drehen die Szenen; jedes Schild/Fahrzeug muss ganz im freien Bild liegen,
  // Z 220 zeigt in Fahrtrichtung der Einbahnstraße, Z 215 hängt unter Z 205
  { const r = await page.evaluate(() => { const raus = [], fehler = [];
      Object.keys(PRESETS).filter((k) => PRESETS[k].lay).forEach((k) => { placePreset(k, "ersetzen"); const f = freiBereich();
        DRAW.objects.filter((o) => !istFlaeche(o)).forEach((o) => { const wh = objWH(o), c = Math.abs(Math.cos(o.rot || 0)), sn = Math.abs(Math.sin(o.rot || 0));
          const hw = (wh.w * c + wh.h * sn) / 2, hh = (wh.w * sn + wh.h * c) / 2, x = o.x * _view.scale + _view.x, y = o.y * _view.scale + _view.y;
          if (x - hw < -1 || y - hh < -1 || x + hw > f.w + 1 || y + hh > f.h + 1) raus.push(k + ":" + o.type); });
        if (k === "sz_einbahn") { const z = DRAW.objects.find((o) => o.type === "vz220"), a = DRAW.objects.find((o) => o.type === "auto_o"); const d = Math.abs(Math.sin(((z.rot + Math.PI / 2) - a.rot) / 2)); if (d > 0.01) fehler.push("Z 220 Richtung " + z.rot + " / Auto " + a.rot); }
        if (k === "sz_kreisel2") { const L = DRAW.objects.filter((o) => o.type === "vz205" || o.type === "vz215"); for (let i = 0; i < L.length; i += 2) if (!(L[i].type === "vz205" && L[i + 1].type === "vz215" && Math.abs(L[i].x - L[i + 1].x) < 0.5 && L[i + 1].y > L[i].y)) fehler.push("Z 205 nicht über Z 215"); } });
      return { raus, fehler }; });
    pruefe(t("30k alle Schilder und Fahrzeuge der neuen Szenen liegen ganz im Bild; Z 220 in Fahrtrichtung; Z 205 über Z 215"), r.raus.length === 0 && r.fehler.length === 0, r); }
  await page.evaluate(() => placePreset("vorfahrt", "ersetzen")); await warte();
  await page.evaluate(() => placePreset("vorfahrt", "ersetzen")); await warte();

  // 7a. Tafelbild mit Straßen-Vorlage speichern: Version 3; wieder laden: gleich
  { promptAntwort = "Mit Vorlage"; await page.evaluate(() => placePreset("sz_einbahn", "ersetzen")); await warte();
    const vor = await page.evaluate(() => JSON.stringify(DRAW.objects));
    await mehr("mSave"); await warte();
    const b = await page.evaluate(() => { const x = DB.boards.find((q) => q.name === "Mit Vorlage"); return x && { v: x.v, id: x.id }; });
    pruefe(t("30i Tafelbild mit Straßen-Vorlage wird als Version 3 gespeichert"), !!b && b.v === 3, b);
    await page.evaluate(() => { DRAW.objects = []; render(); });
    await page.evaluate((id) => loadBoard(id), b && b.id); await warte();
    pruefe(t("30j v3-Bild öffnet in v172 unverändert"), (await page.evaluate(() => JSON.stringify(DRAW.objects))) === vor);
    await page.evaluate(() => { DB.boards = DB.boards.filter((q) => q.name !== "Mit Vorlage"); placePreset("vorfahrt", "ersetzen"); }); await warte(); if (schmal) await schliessen(); }

  // 7b. Bibliothek: Reiter, Suche, Schilder in Kategorien
  await leiste("schilder");
  { const r = await page.evaluate(() => ({ gruppen: [...document.querySelectorAll("#tdBody .tv-gruppe span")].map((x) => x.textContent), z205: !!document.querySelector('#tdBody [data-obj="vz205"]'), nummer: /Z 205/.test(document.querySelector('#tdBody [data-obj="vz205"]').textContent), reiter: [...document.querySelectorAll("#tdTabs .td-tab")].map((x) => x.textContent.trim()) }));
    pruefe(t("31a Schilder in Kategorien (Vorfahrt, Verbote/Vorschriften, Gefahr, Richtzeichen) mit Nummer"), JSON.stringify(r.gruppen.slice(-5)) === JSON.stringify(["Vorfahrt", "Verbote und Vorschriften", "Gefahrzeichen", "Richtzeichen", "Ampeln"]) && r.z205 && r.nummer, r);
    pruefe(t("31b Reiter: Straßen, Schilder, Fahrzeuge & Personen, Szenen, Mehr"), JSON.stringify(r.reiter) === JSON.stringify(["Straßen", "Schilder", "Fahrzeuge & Personen", "Szenen", "Mehr"]), r.reiter); }
  await page.locator("#tvSuche").fill("306"); await warte(200);
  pruefe(t("31c Suche nach „306“ findet Vorfahrtstraße"), await page.evaluate(() => !!document.querySelector('#tdBody [data-obj="vz306"]') && !document.querySelector('#tdBody [data-obj="vz205"]')));
  await page.locator("#tvSuche").fill("kreisverkehr"); await warte(200);
  pruefe(t("31d Suche „kreisverkehr“ findet Schild, Vorlagen und Szenen"), await page.evaluate(() => !!document.querySelector('#tdBody [data-obj="vz215"]') && !!document.querySelector('#tdBody [data-lay="kreisel4"]') && !!document.querySelector('#tdBody [data-preset="kreisel"]')));
  await page.locator("#tvSuche").fill(""); await warte(150);
  if (schmal) await schliessen();
  // Ziehen aus der Leiste auf die Tafel (nur breite Leiste, mit der Maus)
  if (!schmal) {
    await leiste("fahrzeuge");
    const q = await page.evaluate(() => { const k = document.querySelector('#tdBody [data-obj="bus"]'); k.scrollIntoView({ block: "center" }); const r = k.getBoundingClientRect(); const b = document.getElementById("board").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, zx: b.left + 120, zy: b.top + 140 }; });
    const vorher = (await zustand()).n;
    await page.mouse.move(q.x, q.y); await page.mouse.down(); for (let i = 1; i <= 12; i++) await page.mouse.move(q.x + (q.zx - q.x) * i / 12, q.y + (q.zy - q.y) * i / 12); await page.mouse.up(); await warte(200);
    const bus = await page.evaluate(() => { const o = DRAW.objects.find((x) => x.type === "bus"); return o && { x: o.x, y: o.y, sx: o.x * _view.scale + _view.x, sy: o.y * _view.scale + _view.y }; });
    pruefe(t("31e Bus aus der Leiste auf die Tafel gezogen (landet an der Stelle)"), !!bus && (await zustand()).n === vorher + 1 && Math.abs(bus.sx - 120) < 3 && Math.abs(bus.sy - 140) < 3, bus);
  }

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
  // Fehler von v170: danach öffnete „Mehr“ wieder die Bibliothek statt der Liste
  await leiste("mehr");
  pruefe(t("32a nach dem Laden zeigt „Mehr“ wieder die Liste (nicht die Bibliothek)"), await page.evaluate(() => !!document.getElementById("mSave") && !document.getElementById("sharedBack")));

  // 8b. Funktionsliste von v171: alles weiter erreichbar
  { const r = await page.evaluate(() => ({ mehr: ["mLern", "mQuiz", "mAnim", "mFilme", "mReihen", "mNight", "mSave", "mLoad", "mSharedLib", "mExport", "mShare", "mClear"].filter((id) => !document.getElementById(id)),
      stift: ["pen", "arrow", "text", "mass"].filter((k) => !document.querySelector(`#tvStiftInline [data-tool="${k}"]`)), farben: document.querySelectorAll("#tvStiftInline .sw").length, staerken: document.querySelectorAll("#tvStiftInline .ws").length }));
    pruefe(t("33a Funktionsliste „Mehr“: Lernszenen, Quiz, Aufnahme, Filme, Reihenfolge, Tag/Nacht, Speichern, Laden, Bibliothek, PNG, Teilen, Leeren, Stift"), r.mehr.length === 0 && r.stift.length === 0 && r.farben === 6 && r.staerken === 3, r); }
  await tippe("#mNight"); await warte();
  pruefe(t("33b Tag / Nacht schaltet um"), await page.evaluate(() => DRAW.night === true)); await page.evaluate(() => { DRAW.night = false; render(); });
  await mehr("mReihen");
  pruefe(t("33c Reihenfolge 1·2·3 an"), await page.evaluate(() => DRAW.orderMode === true)); await page.evaluate(() => { DRAW.orderMode = false; });
  await mehr("mAnim");
  pruefe(t("33d Aufnahme: Filmleiste mit ● erscheint und ist frei"), await page.evaluate(() => document.getElementById("filmBar").classList.contains("on")) && (await frei("#fmRec")) && (await frei("#fmOff")));
  await tippe("#fmOff");
  // Ampelphase und Straße einstellen (Eigenschaften je Objekt)
  await page.evaluate(() => { const o = { id: DRAW.seq++, type: "ampel", x: 80, y: 80, scale: 1, rot: 0 }; DRAW.objects.push(o); DRAW.selId = o.id; render(); }); await warte();
  await aktion("props"); await warte(250);
  pruefe(t("33e Ampelphase einstellbar (Rot, Rot-Gelb, Gelb, Grün)"), await page.evaluate(() => ["rot", "rotgelb", "gelb", "gruen"].every((k) => !!document.querySelector(`#sheet [data-ph="${k}"]`))));
  await page.evaluate(() => closeSheet()); await blattWeg(); await warte(200);
  await page.evaluate(() => { DRAW.strassenFrei = true; DRAW.selId = DRAW.objects.find((o) => o.type === "band_h").id; render(); }); await warte();
  await aktion("props"); await warte(250);
  pruefe(t("33f Straße einstellen (Spuren, Radweg, Gehweg) erreichbar"), await page.evaluate(() => !!document.getElementById("bdOk") && !!document.querySelector("#sheet [data-sl]")));
  await page.evaluate(() => { closeSheet(); DRAW.strassenFrei = false; DRAW.selId = null; render(); }); await blattWeg(); await warte(200);
  if (schmal) await schliessen();

  // 8c. Vollbild: Reiterleiste der App weg, Tafel wird höher; wieder aus
  { const h0 = (await brett()).h;
    if (schmal) await mehr("mVollbild"); else await tippeFrei("#tvVollbild");
    await warte(300);
    const r = await page.evaluate(() => ({ an: document.body.classList.contains("tv-vollbild"), tab: getComputedStyle(document.querySelector(".tabbar")).display }));
    const h1 = (await brett()).h;
    pruefe(t("33h Vollbild blendet die Reiterleiste aus, die Tafel wird höher"), r.an && r.tab === "none" && h1 > h0 + 20, { r, h0, h1 });
    if (schmal) await mehr("mVollbild"); else await tippeFrei("#tvVollbild");
    await warte(300);
    pruefe(t("33i Vollbild wieder aus: Reiterleiste da"), await page.evaluate(() => !document.body.classList.contains("tv-vollbild") && getComputedStyle(document.querySelector(".tabbar")).display !== "none")); }
  if (schmal) await schliessen();

  // 9. PNG-Export startet
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 5000 }).catch(() => null), mehr("mExport")]);
  pruefe(t("33 PNG-Export startet (Datei Tafel_….png)"), !!dl && /^Tafel_[\d-]+\.png$/.test(dl.suggestedFilename()), dl && dl.suggestedFilename());
  // Fehler von v170: Menü/Leiste unter der Reiterleiste der App
  pruefe(t("33g nichts der Tafel liegt unter der Reiterleiste (Bibliothek, Zoom, Schloss, Filmleiste)"), await page.evaluate(() => { const t = document.querySelector(".tabbar"); if (!t || getComputedStyle(t).display === "none") return true; const top = t.getBoundingClientRect().top; return ["#tafelDrawer", ".tv-unten", "#filmBar"].every((s) => { const e = document.querySelector(s); return !e || e.getBoundingClientRect().bottom <= top + 1; }); }));
  if (schmal) await schliessen();

  // 10. Zurück aus der Tafel, keine Fehler
  await tippe("#drawBack"); await warte(300);
  pruefe(t("34 Zurück verlässt die Tafel"), await page.evaluate(() => !document.getElementById("board")));
  // 11. Seitenverlauf (Fund Prüf-Team W39): Zurück-Taste und Pfeil oben führen zur Seite davor
  const titel = () => page.evaluate(() => document.getElementById("tbTitle").textContent.trim());
  const zurPlanTafel = async () => { await page.evaluate(() => routePlan("t1")); await warte(300); const k = page.getByRole("button", { name: /Zur Verkehrstafel/ }); await k.evaluate((e) => e.scrollIntoView({ block: "center" })); await warte(200); await k.tap(); await warte(500); };
  await zurPlanTafel();
  pruefe(t("34a nur EINE Kopfzeile: App-Kopf aus, Zurück in der Werkzeugleiste"), await page.evaluate(() => { const k = document.querySelector(".topbar"); return (!k || getComputedStyle(k).display === "none") && document.getElementById("drawBack").offsetParent !== null; }));
  await page.evaluate(() => history.back()); await warte(500);
  pruefe(t("34b Zurück-Taste aus der Tafel → Ausbildungsplan"), (await titel()) === "Ausbildungsplan" && !(await page.$("#board")), await titel());
  await zurPlanTafel();
  await tippe("#drawBack"); await warte(400);
  pruefe(t("34c „Zurück“ der Werkzeugleiste → Ausbildungsplan (Seitenverlauf)"), (await titel()) === "Ausbildungsplan" && !(await page.$("#board")), await titel());
  await page.evaluate(() => routeHome()); await warte(300);
  const vorTitel = await titel();
  await page.evaluate(() => routeDraw()); await warte(400);
  pruefe(t("34d Tafel über das Menü steht im Verlauf"), await page.evaluate(() => _navStack.length > 0 && _navStack[_navStack.length - 1].name === "routeDraw"));
  await page.evaluate(() => history.back()); await warte(500);
  pruefe(t("34e Zurück-Taste nach Menü-Weg → Seite davor"), (await titel()) === vorTitel && !(await page.$("#board")), [vorTitel, await titel()]);
  pruefe(t("34f nach dem Verlassen ist der App-Kopf wieder da"), await page.evaluate(() => getComputedStyle(document.querySelector(".topbar")).display !== "none"));
  pruefe(t("35 alle Knöpfe waren frei antippbar (nichts verdeckt)"), verdeckt === 0, verdeckt);
  // blattWeg() wartet auf das Fenster; damit ein träge schließendes Fenster trotzdem auffällt, hier die Dauer selbst prüfen (unabhängig vom Rechner)
  { const ms = await page.evaluate(() => Math.max(...getComputedStyle(document.getElementById("sheet")).transitionDuration.split(",").map((d) => parseFloat(d) * (/ms$/.test(d.trim()) ? 1 : 1000))));
    pruefe(t("35a Fenster schließen in höchstens 0,3 s"), ms > 0 && ms <= 300, ms); }
  pruefe(t("36 keine JS-Fehler"), jsFehler.length === 0, jsFehler);
  pruefe(t("37 keine Fehler in der Konsole"), konsole.length === 0, konsole);
  await ctx.close();
}

await browser.close();
server.close();
console.log(`\n${gut} ok, ${bad} Fehler`);
process.exit(bad ? 1 : 0);
