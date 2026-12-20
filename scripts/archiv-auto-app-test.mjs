// R1/T2 App: „bestanden“ (s.passed) erst bei der LETZTEN Pflichtklasse (B + BE, C + CE), und das App-Archiv zeigt auch Schüler,
// die das Büro archiviert hat (inaktiv_seit). Echter Browser, Attrappe statt Datenbank (buero-vorfuehrung.js), erfundene Namen.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/archiv-auto-app-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { bauDaten } = require("../buero-vorfuehrung.js");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try { const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""); const d = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad)); res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(d); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const fake = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const heute = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
let ok = 0, schlecht = 0;
function pruefe(name, bed, info) { if (bed) { ok++; console.log("ok  " + name); } else { schlecht++; console.log("FEHLER  " + name + (info ? " · " + info : "")); } }

const daten = bauDaten(heute);
daten.tabellen.snapshots = [{ user_id: "fl-1", data: null, updated_at: new Date().toISOString() }];
const ctx = await browser.newContext({ viewport: { width: 412, height: 800 }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
const page = await ctx.newPage();
const fehler = [];
page.on("pageerror", (e) => fehler.push(String(e)));
page.on("dialog", (d) => d.accept());
await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
await page.addInitScript((d) => { if (!window.__FAKE_GESETZT) { window.__FAKE = { tabellen: JSON.parse(d.tabellen), konten: d.konten, session: { user: { id: "fl-1", email: "anton@example.org" } } }; window.__FAKE_GESETZT = true; } }, { tabellen: JSON.stringify(daten.tabellen), konten: daten.konten });
await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 });
await page.waitForFunction(() => typeof _authUser !== "undefined" && _authUser && document.getElementById("loginOverlay").classList.contains("hidden"), null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(1500);

// passedFuerAlle: Regeln
const r = await page.evaluate(() => {
  const mk = (id, form, klasseBuero, lkwWeg) => ({ id, name: "T " + id, form, klasseBuero, lkwWeg });
  const ex = (sid, klasse) => ({ id: "e-" + sid + klasse, sid, result: "pass", date: "2026-12-01", klasse });
  const alt = DB.exams; DB.exams = [];
  const out = {};
  const s1 = mk("x1", "B"); out.einzel = passedFuerAlle(s1, ex("x1", "B"));
  const s2 = mk("x2", "B", "B+BE"); const eB = ex("x2", "B"); DB.exams = [eB];
  out.bbeNurB = passedFuerAlle(s2, eB);
  const eBE = ex("x2", "BE"); DB.exams = [eB, eBE]; out.bbeBeide = passedFuerAlle(s2, eBE);
  const eOhne = ex("x2", ""); DB.exams = [eOhne]; out.bbeOhneKlasse = passedFuerAlle(s2, eOhne);
  const s3 = mk("x3", "CE", "CE", "C+CE"); const eCE = ex("x3", "CE"); DB.exams = [eCE]; out.ceNurCE = passedFuerAlle(s3, eCE);
  const eC = ex("x3", "C"); DB.exams = [eC, eCE]; out.ceBeide = passedFuerAlle(s3, eCE);
  const s4 = mk("x4", "CE", "CE", "C"); const eCE4 = ex("x4", "CE"); DB.exams = [eCE4]; out.ceVonC = passedFuerAlle(s4, eCE4);
  DB.exams = alt;
  return out;
});
pruefe("A1 eine Klasse: bestanden wie bisher", r.einzel === true, JSON.stringify(r));
pruefe("A2 B + BE: nur B bestanden → noch nicht „passed“", r.bbeNurB === false);
pruefe("A3 B + BE: B und BE bestanden → „passed“", r.bbeBeide === true);
pruefe("A4 B + BE: Prüfung ohne Klasse zählt nicht", r.bbeOhneKlasse === false);
pruefe("A5 CE zusammen mit C: nur CE → noch nicht; C und CE → ja", r.ceNurCE === false && r.ceBeide === true);
pruefe("A6 CE nach C (Weg „von C nach CE“): CE genügt", r.ceVonC === true);

// commitExamResult: B + BE, erste Prüfung (B) bestanden → Schüler bleibt in „Meine Schüler“
const c = await page.evaluate(async (h) => {
  const s = DB.students.find((x) => !x.passed && !istArchiviert(x) && !isDummyStudent(x));
  s.klasseBuero = "B+BE"; s.form = "B";
  _pt.eigene.push({ id: "pt-t2", schueler_id: s.id, fahrlehrer_id: "fl-1", art: "praxis", klasse: "B", datum: h, von: "09:00", status: "geplant" });
  const ptRowVor = _ptRowFuer(s.id, h);
  commitExamResult(s, { result: "pass", date: h, pruefer: "" });
  return { id: s.id, passed: s.passed || null, hatKlasse: !!ptRowVor && ptRowVor.klasse === "B", exKlasse: (DB.exams.find((e) => e.sid === s.id && e.result === "pass") || {}).klasse || null };
}, heute);
pruefe("B1 B + BE: erste bestandene Klasse (B) setzt „passed“ nicht (Schüler bleibt aktiv)", c.passed === null && c.exKlasse === "B", JSON.stringify(c));

// Archiv der App zeigt auch Büro-Archivierte
const a = await page.evaluate(() => {
  const s = DB.students.find((x) => !x.passed && !istArchiviert(x) && !x.ausgeblendetAm && x.name);
  _schuelerFristen[s.id] = Object.assign({}, _schuelerFristen[s.id] || {}, { inaktiv_seit: "2026-12-10" });
  routeArchive();
  const t = document.getElementById("view").innerText;
  return { name: s.name, t, imArchiv: imArchivVon(s), datum: archivDatumVon(s) };
});
pruefe("C1 App-Archiv zeigt den vom Büro archivierten Schüler („im Archiv seit“)", a.imArchiv && a.datum === "2026-12-10" && a.t.includes(a.name) && /im Archiv seit/.test(a.t), a.t.slice(0, 200));
const rs = await page.evaluate(() => { const s = DB.students.find((x) => imArchivVon(x) && !x.passed); openReactivateSheet(s, () => {}); const h = document.body.innerText; return { zurueck: /Zurückholen geht im Büro/.test(h), einfach: !!document.getElementById("reactNormal"), inakt: (_schuelerFristen[s.id] || {}).inaktiv_seit || null }; });
pruefe("C2 App: Büro-Archivierte „Reaktivieren“ zeigt „Zurückholen geht im Büro“, kein „Einfach reaktivieren“", rs.zurueck && !rs.einfach && !!rs.inakt, JSON.stringify(rs));
pruefe("D keine Seitenfehler", fehler.length === 0, fehler.join(" | ").slice(0, 300));
await browser.close(); server.close();
console.log(`\nArchiv-Auto (App): ${ok} ok, ${schlecht} Fehler`);
process.exit(schlecht ? 1 : 0);
