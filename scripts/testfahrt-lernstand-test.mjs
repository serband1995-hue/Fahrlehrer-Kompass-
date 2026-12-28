// Prüfungstestfahrt, Stufe D: Seite „Lernstand“, Zeile „Üben: …“ in der Akte und Übernahme in „Nächster Fokus“ (Bauvertrag D, D1 bis D21; D18 steht in kaltstart-offline-test.mjs).
// Echter Browser, Server ist eine Attrappe, kein Netz, nur erfundene Namen und Orte. Wichtige Knöpfe werden mit dem Finger angetippt (page.tap), nicht per Skript.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/testfahrt-lernstand-test.mjs [D5,D6]     BILDER=/ordner schreibt Bilder zum Ansehen.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { readFileSync, readdirSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url), ROOT = join(fileURLToPath(new URL(".", import.meta.url)), ".."), { chromium } = require("playwright");
const NUR = (process.argv[2] || "").split(",").filter(Boolean), BILDER = process.env.BILDER || ""; if (BILDER) await mkdir(BILDER, { recursive: true });
let gut = 0, bad = 0; const jsFehler = [];
const ok = (n, w, info) => { if (w === true) { gut++; console.log("ok   " + n); } else { bad++; console.log("FEHLER " + n + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 700) : "")); } };
const teil = async (n, f) => { if (NUR.length && !NUR.includes(n)) return; try { await f(); } catch (x) { bad++; console.log(`FEHLER ${n} abgebrochen: ${String((x && x.stack) || x).slice(0, 700)}`); } };
const lies = (f) => readFileSync(join(ROOT, f), "utf8"), gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ===== Quelltext ===== */
await teil("Q", async () => {
  // Das CSS hängt bei jedem Nutzer in der Seite: Kein Klassenname darf anderswo vorkommen. Einzige Ausnahme: die Zeile auf der Karte (tls-kurz) in testfahrt.js
  const q = lies("testfahrt-lernstand.js"), css = q.slice(q.indexOf("css.textContent = `") + 19, q.lastIndexOf("`;")), klassen = [...new Set([...q.matchAll(/(tls-[a-z-]*[a-z])/g)].map((m) => m[1]))];
  const andere = Object.fromEntries(readdirSync(ROOT).filter((f) => /\.(html|js|css)$/.test(f) && f !== "testfahrt-lernstand.js").map((f) => [f, lies(f)]));
  const treffer = Object.entries(andere).flatMap(([f, t]) => [...t.matchAll(/(?<![\w-])tls-[\w-]+/g)].map((m) => f + ":" + m[0]));
  ok("Q1 Klassennamen gehören nur dem Lernstand", klassen.length > 20 && gleich(treffer, ["testfahrt.js:tls-kurz"]), treffer);
  const regeln = css.replace(/\{[^{}]*\}/g, "\n").split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
  ok("Q2 jede Regel beginnt mit einer eigenen Klasse", regeln.length > 30 && regeln.every((r) => /^\.tls-/.test(r)), regeln.filter((r) => !/^\.tls-/.test(r)));
  const ohne = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1"), k = ohne(q) + ohne(lies("testfahrt-lernstand-kern.js"));
  const funde = [/localStorage/, /sessionStorage/, /indexedDB/i, /fetch\(/, /\.rpc\(/, /getSupa/, /\bsave\(/, /examReadiness/, /data-sid/, /TF\.(senden|start|weiter|vergessen)/].filter((r) => r.test(k)).map(String);
  ok("Q3 schreibt nichts selbst, kein Netz, kein Speicher, kein data-sid", !funde.length, funde);
  const i = lies("index.html"), sw = lies("sw.js"), wo = (s) => i.indexOf(`<script src="${s}">`);
  ok("Q4 Skripte in der richtigen Reihenfolge und im Zwischenspeicher", wo("testfahrt-katalog.js") > 0 && wo("testfahrt-lernstand-kern.js") > wo("testfahrt-katalog.js") && wo("testfahrt-lernstand.js") > wo("testfahrt.js") && /"\.\/testfahrt-lernstand-kern\.js"/.test(sw) && /"\.\/testfahrt-lernstand\.js"/.test(sw));
});

/* ===== Erfundene Fahrten ===== */
const am = (tag) => `2026-12-${tag}T12:00:00.000Z`; let nr = 0;
const F = (tag, eintraege, x) => Object.assign({ id: `f${++nr}-${tag}`, schueler_id: "s1", schueler_name: "Mia Muster", fahrlehrer_id: "u1", fahrlehrer_name: "Max Beispiel", klasse: "B", beginn: am(tag), ende: am(tag).replace("12:00", "12:51"), dauer_s: 3060, soll_min: 50, fahrzeit_min: 25, ergebnis: "runde", fahrten: null, gespeichert_am: am(tag), eintraege }, x);
const O = (n, o) => ({ s: n * 60, k: "ort", o, n }), X = (k, z, x) => Object.assign({ s: (z || 1) * 60 + 5, k }, z ? { z } : {}, x);
const f2 = F("20", [O(1, "rechts_vor_links"), X("beo", 1, { f: ["schulterblick"] }), O(2, "zebrastreifen"), X("stop", 2), O(3, "stopp"), X("gut", 3), O(4, "kreisverkehr"), O(5, "merken"), X("tem", 5)]);
const f3 = F("22", [O(1, "zebrastreifen"), X("gut", 1), O(2, "rechts_vor_links"), X("beo", 2)]), f4 = F("24", [O(1, "zebrastreifen"), X("gut", 1)]);
const ALT = F("10", [{ s: 5, k: "beo" }, { s: 9, k: "beo" }, { s: 12, k: "tem", e: true }, { s: 20, k: "gut" }]);
const OHNE = F("03", [O(1, "ampel"), O(2, "stopp"), { s: 3, k: "stop" }, { s: 4, k: "stop" }], { dauer_s: 0 });
const mk = (typ, i) => ({ typ, lat: 50 + i * 0.001, lon: 8.7, m: i * 100 }), S = (id, m, x) => Object.assign({ id, name: "Musterrunde " + id, laenge_m: 5200, markierungen: m, zwecke: ["innerorts"], punkte: [[50, 8.7], [50.02, 8.7]], fahrschule_id: "fs", verfasser_id: "u1", verfasser_vorname: "Max", erstellt_am: am("01"), geaendert_am: am("01") }, x);
const LANG = "Alexandra-Katharina von Musterhausen-Beispielstein";

/* ===== Server und Browser ===== */
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
let tausch = {}; // Datei -> Funktion(Text) oder null (fehlt): gemischte Fassungen aus dem Zwischenspeicher
const server = createServer(async (q, a) => { try { const p = normalize(decodeURIComponent(q.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""), n = p === "/" ? "index.html" : p.replace(/^\//, ""); let d = await readFile(join(ROOT, n)); if (n in tausch) { if (!tausch[n]) throw 0; const alt = d.toString("utf8"), neu = tausch[n](alt); if (alt === neu) console.log("FEHLER Testaufbau: " + n + " unverändert"); d = neu; } a.writeHead(200, { "Content-Type": TYPES[extname(n)] || "application/octet-stream" }); a.end(d); } catch { a.writeHead(404); a.end(); } });
await new Promise((r) => server.listen(0, "127.0.0.1", r)); const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let page, dialoge = [], ja = true, was = "";
async function neu(x = {}) {
  if (page) await page.context().close(); const c = await browser.newContext({ viewport: { width: x.b || 360, height: x.h || 640 }, deviceScaleFactor: BILDER ? 2 : 1, isMobile: true, hasTouch: true, locale: "de-DE", timezoneId: "Europe/Berlin", serviceWorkers: "block" });
  page = await c.newPage(); page.setDefaultTimeout(7000); dialoge = []; ja = true; page.on("pageerror", (e) => jsFehler.push(was + " " + e.message)); page.on("dialog", (d) => { dialoge.push(d.message()); (ja ? d.accept() : d.dismiss()).catch(() => {}); });
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort())); await page.goto(basis + "index.html", { waitUntil: "load" }); await page.waitForTimeout(350); await konto(x);
  if (x.gross) await page.addStyleTag({ content: "html{-webkit-text-size-adjust:200%!important;text-size-adjust:200%!important}" });
  if (x.breit) await page.addStyleTag({ content: '#view#view#view *:not(svg):not(svg *){font-family:"DejaVu Sans",Verdana,sans-serif!important}' });
}
const konto = (x) => page.evaluate(({ x, LANG }) => {
  for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; } if (window.TF) TF.sperreMs = 0;
  document.body.classList.toggle("light", x.hell !== false); const uid = x.uid || "u1"; _authUser = { id: uid, email: "muster@example.org" }; _authProfile = { id: uid, name: "Max Beispiel", rolle: x.rolle || "super_admin", fahrschule_id: "fs", aktiv: true };
  const S = (window.__S = Object.assign({ an: true, netz: true, zeilen: [], strecken: [], rufe: [], warte: {} }, window.__S || {}, x.server || {})), kein = { data: null, error: { message: "Failed to fetch", code: "" } };
  const kopie = (o) => JSON.parse(JSON.stringify(o));
  getSupa = () => ({ auth: { signOut: async () => ({}), getSession: async () => ({ data: { session: null } }) },
    from: (t) => { const f = []; let art = "lesen"; const q = new Proxy({}, { get: (_, n) => n === "then" ? (a, b) => (async () => {
        const sid = (f.find((y) => y[0] === "schueler_id") || [])[1]; if (art !== "lesen") S.rufe.push(t + ":" + art); if (t === "pruefungs_testfahrten" && S.warte[sid]) await new Promise((r) => (S.warte[sid] = r)); if (!S.netz) return kein;
        return { data: kopie((t === "pruefungs_testfahrten" ? S.zeilen : t === "fs_strecken" ? S.strecken : []).filter((z) => f.every(([k, v]) => z[k] === v))), error: null }; })().then(a, b)
      : (...a) => { if (n === "eq") f.push(a); if (["insert", "update", "upsert", "delete"].includes(n)) art = n; return q; } }); return q; },
    rpc: async (n) => { S.rufe.push(n); if (!S.netz) return kein; return n === "pruefungs_testfahrt_stand" ? { data: { an: S.an, jahre: 5, regeln: { B: { gesamt: 50, fahrzeit: 25 }, BE: { gesamt: 50, fahrzeit: 25 } }, ...(S.ortTage ? { ort_tage: S.ortTage } : {}), punkte: S.punkte || 0 }, error: null } : { data: [], error: null }; } });
  window.open = (u) => { (S.offen = S.offen || []).push(u); return null; };
  if (!DB.students.some((s) => s.id === "s1")) for (const [id, name, form, mehr] of [["s1", x.name || "Mia Muster", x.form || "B", x.schueler || {}], ["s2", "Ben Muster", "B", {}], ["s3", LANG, "B197", {}]]) { const s = { id, name, form, hist: [], angelegt: "2026-01-01", telefon: "0170 0000000", ...mehr }; DB.students.push(s); ensure(s); }
}, { x, LANG });
const ev = (f, a) => page.evaluate(f, a), warte = (ms = 250) => page.waitForTimeout(ms);
const text = (s = "#view") => ev((s) => { const x = document.querySelector(s); return x ? x.innerText.replace(/\u00a0/g, " ").replace(/[ \t]*\n\s*/g, "\n") : ""; }, s);
const tipp = async (s) => { await page.locator(s).first().tap(); await warte(120); };
const da = (s) => page.locator(s).count(), ruhe = () => warte(650); // so lange zählt nach Übernehmen, Entfernen und Rückgängig kein Tipp
const bild = async (n, ganz = true) => { if (!BILDER) return; await warte(420); if (!ganz) { await page.screenshot({ path: join(BILDER, n + ".png") }); return; }
  const v = page.viewportSize(), h = await ev(() => { const b = document.querySelector("#view > .view-inner"), t = document.getElementById("view").getBoundingClientRect().top; return Math.ceil(b.scrollHeight + t + 100); }); if (h > v.height) await page.setViewportSize({ width: v.width, height: h }); await warte(80); await page.screenshot({ path: join(BILDER, n + ".png") }); await page.setViewportSize(v); };
// Wie im Alltag: Akte, Karte antippen, „Lernstand“ antippen
const akte = async (sid = "s1") => { await ev((s) => { routeHome(); routeDetail(s); }, sid); await warte(300); };
const lernstand = async (sid = "s1") => { await akte(sid); await tipp("#tfKarte button"); await warte(200); await tipp("#tfLernstand"); await warte(200); };
const next = (sid = "s1") => ev((s) => DB.students.find((x) => x.id === s).next, sid), VERBOTEN = /%|\bprozent\b|\bprüfungsreif\b|\bbereit\b|\bdurchgefallen\b/i;
const titel = () => ev(() => document.getElementById("tbTitle").textContent);

await teil("D1", async () => { was = "D1"; await neu({}); await akte(); ok("D1 keine Fahrt: keine Zeile „Üben“ auf der Karte", !(await da(".tls-kurz")) && /Noch keine/.test(await text("#tfKarte")));
  await tipp("#tfKarte button"); await warte(); ok("D1 keine Fahrt: Zeile „Lernstand“ fehlt", !(await da("#tfLernstand")));
  await ev(() => routeTestfahrtStand("s1")); await warte(); const t = await text(); await bild("d1-keine-fahrt");
  ok("D1 direkt geöffnet: leerer Zustand, nur Sonderfahrten und Theorie", /Noch keine Testfahrt in dieser Klasse\. Danach siehst du hier, was ihr üben könnt\./.test(t) && /Überland\n0 von 5/.test(t) && /Theorie\nnoch offen/.test(t) && !/Eingriffe|Passende|Situationen|Als Nächstes|Letzte Testfahrt/.test(t) && (t.match(/Ausbildung/g) || []).length === 1, t);
  await tipp("#tlsFahrt"); ok("D1 „Zur Testfahrt“ führt zur Testfahrt", (await titel()) === "Testfahrt"); });

await teil("D2", async () => { was = "D2"; await neu({ server: { zeilen: [f2] } }); await akte(); ok("D2 Karte in der Akte nennt, was zu üben ist", (await text(".tls-kurz")) === "Üben: Zebrastreifen und Rechts vor links", await text("#tfKarte")); await bild("d2-akte", false);
  await tipp("#tfKarte button"); await warte(); await bild("d2-testfahrt");
  ok("D2 Testfahrt-Seite: „Lernstand“ steht als Zeile im obersten Kasten, darunter „Üben: …“", /\nLernstand\nÜben: Zebrastreifen und Rechts vor links$/.test((await text("#tfKopf")).trim()) && !!(await da("#tfKopf > #tfLernstand")), await text("#tfKopf")); await tipp("#tfLernstand"); await warte(); const t = await text(); await bild("d2-eine-fahrt");
  ok("D2 beide Vorschläge mit Grund, „Aus einer Fahrt“", (await titel()) === "Lernstand" && /Als Nächstes üben\nZebrastreifen\nEingriff am 20\.12\.\nRechts vor links\nFehler am 20\.12\.\nSchulterblick fehlt\nAus einer Fahrt\. Du entscheidest\.\nAls nächsten Fokus nehmen/.test(t), t);
  ok("D2 unten bleibt „Schüler“ markiert", (await ev(() => document.querySelector("#tabbar .tab-i.on").dataset.tab)) === "schueler");
  ok("D2 Fakten, Eingriffe zuerst", /Letzte Testfahrt\nEingriffe\n1\nErhebliche Fehler\nkeine\nDauer\n51 von 50 Minuten\nStellen\n4 bewertet, 1 nicht bewertet\nAusbildung\nÜberland/.test(t) && !/Die Entscheidung triffst du/.test(t), t);
  await tipp(".tls-klappe[data-k=sit] summary"); await tipp(".tls-klappe[data-k=fehler] summary"); const u = await text(".tls-mehr"); await bild("d2-klappen");
  ok("D2 alle Situationen und Fehler, keine Verlaufszeichen bei einer Fahrt", /Zebrastreifen\nEinmal mit Eingriff/.test(u) && /STOP-Schild\nEinmal sicher/.test(u) && !/Kreisverkehr/.test(u) && /Schulterblick fehlt, einmal/.test(u) && /Nach Bereich\nBeobachtung\neinmal\nTempo\neinmal/.test(u) && !(await da(".tls-verlauf")) && !/Noch nie/.test(await text()), u); });

await teil("D3", async () => { was = "D3"; await neu({ server: { zeilen: [f3, f2] } }); await lernstand(); let t = await text(); await tipp(".tls-klappe[data-k=sit] summary"); await bild("d3-zwei-fahrten");
  ok("D3 zwei Fahrten: einmal sicher reicht nicht", /Eingriff am 20\.12\., danach einmal sicher/.test(t) && /Fehler in 2 von 2 Fahrten, zuletzt am 22\.12\.\nSchulterblick fehlt/.test(t) && /Aus 2 Fahrten\. Du entscheidest/.test(t) && /Eingriffe\nkeine, zusammen 1 in 2 Fahrten\nErhebliche Fehler\nkeine\nDauer/.test(t), t);
  ok("D3 Verlauf als Zeichen mit Text zum Vorlesen", (await page.locator(".tls-verlauf").first().getAttribute("aria-label")) === "20.12. Eingriff, 22.12. sicher" && (await da(".tls-verlauf svg")) === 4);
  ok("D3 die Zeichen stehen unter dem Text und beginnen genau dort, wo er beginnt", await ev(() => [...document.querySelectorAll(".tls-verlauf")].every((v) => { const t = v.previousElementSibling.getBoundingClientRect(), z = v.querySelector("svg").getBoundingClientRect(); return z.top >= t.bottom && Math.abs(z.left - t.left) < 1; })));
  await ev((f) => { __S.zeilen.unshift(f); return TF.listeLaden("s1").then(() => TLS.auffrischen()); }, f4); t = await text(".tls-ueben");
  ok("D3 zweimal hintereinander sicher: Zebrastreifen fällt weg, die Klappe bleibt offen", !/Zebrastreifen/.test(t) && /Rechts vor links\nFehler in den letzten 2 Fahrten mit dieser Stelle, zuletzt am 22\.12\./.test(t) && (await ev(() => document.querySelector(".tls-klappe[data-k=sit]").open)), t); });

await teil("D4", async () => { was = "D4"; await neu({ server: { zeilen: [ALT] } }); await lernstand(); const t = await text(); await tipp(".tls-klappe[data-k=fehler] summary"); await bild("d4-alte-fahrt");
  ok("D4 alte Fahrt: Bereiche statt Situationen, kein leerer Kasten", /Tempo\nErheblicher Fehler am 10\.12\.\nBeobachtung\n2 Fehler am 10\.12\./.test(t) && /Stellen\nkeine angetippt/.test(t) && !/Alle Situationen|Passende Strecke/.test(t) && (await ev(() => [...document.querySelectorAll(".tls-seite .tf-kasten")].every((k) => k.innerText.trim().length > 5))), t); });

await teil("D5", async () => { was = "D5"; await neu({ server: { zeilen: [OHNE] } }); await lernstand(); let t = await text(".tls-ueben"); await bild("d5-eingriff-ohne-schild");
  ok("D5 zwei Eingriffe ohne Schild, kein Vorschlag, kein Fokus-Knopf", t.trim() === "Als Nächstes üben\n2 Eingriffe ohne Schild am 03.12.", t);
  const zeile = await ev(() => { const b = document.querySelector("[data-fahrt]"), r = b.getBoundingClientRect(), k = b.parentElement.getBoundingClientRect(), s = b.querySelector("span"); return { name: b.getAttribute("aria-label"), knopf: b.tagName, breit: Math.round(k.width - r.width), hoch: r.height, zeilen: Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight)), pfeil: b.querySelectorAll("svg").length }; });
  ok("D5 die ganze Zeile ist ein Knopf mit Pfeil, mindestens 48 hoch, einzeilig bei 360, mit Namen zum Vorlesen", zeile.knopf === "BUTTON" && zeile.name === "2 Eingriffe ohne Schild am 03.12., Fahrt ansehen" && zeile.breit === 32 && zeile.hoch >= 48 && zeile.zeilen === 1 && zeile.pfeil === 1, zeile);
  await tipp("[data-fahrt]"); ok("D5 ein Tipp öffnet genau diese Fahrt", (await titel()) === "Testfahrt ansehen" && gleich(await ev(() => _navStack[_navStack.length - 1].args), [OHNE.id]));
  // M3: Der Eingriff liegt in der vorletzten Fahrt, die letzte war ruhig
  const ruhig = F("05", [O(1, "ampel"), X("gut", 1)]), spaeter = F("07", [O(1, "ampel"), X("gut", 1)]); await neu({ server: { zeilen: [ruhig, OHNE] } }); await lernstand(); t = await text(".tls-ueben");
  ok("D5 auch aus der vorletzten Fahrt, nie „Gerade fällt nichts auf“", /2 Eingriffe ohne Schild am 03\.12\./.test(t) && !/fällt nichts auf|Noch keine Stelle/.test(t), t); await tipp("[data-fahrt]"); ok("D5 und öffnet die vorletzte", gleich(await ev(() => _navStack[_navStack.length - 1].args), [OHNE.id]));
  await neu({ server: { zeilen: [f2, OHNE] } }); await lernstand(); t = await text(".tls-ueben"); await bild("d5-gemischt"); ok("D5 der Hinweis steht vor den Vorschlägen", /üben\n2 Eingriffe ohne Schild am 03\.12\.\nZebrastreifen/.test(t), t);
  await neu({ server: { zeilen: [spaeter, ruhig, OHNE] } }); await lernstand(); ok("D5 drei Fahrten später: „Gerade fällt nichts auf.“", (await text(".tls-ueben")).trim() === "Als Nächstes üben\nGerade fällt nichts auf."); await bild("d5-ruhig");
  await neu({ server: { zeilen: [F("08", [O(1, "ampel"), O(2, "stopp")])] } }); await lernstand(); ok("D5 nichts bewertet: „Noch keine Stelle bewertet.“", (await text(".tls-ueben")).trim() === "Als Nächstes üben\nNoch keine Stelle bewertet."); });

const REST = () => ev(() => { const { next, nextLs, ...r } = DB.students.find((x) => x.id === "s1"); return JSON.stringify([r, DB.lessons, DB.exams]); });
await teil("D6", async () => { was = "D6"; await neu({ server: { zeilen: [f2] } }); const vorher = await REST(), autom = await ev(() => _fokusAnzeige(autoNext(DB.students[0]).text)); await lernstand();
  await tipp("#tlsNehmen"); ok("D6 ein Tipp schreibt beide Namen in die Akte", (await next()) === "Zebrastreifen und Rechts vor links" && /Steht jetzt in der Akte/.test(await text("#toast")) && /Steht in der Akte\nEntfernen/.test(await text(".tls-ueben")) && !(await da("#tlsNehmen")) && !dialoge.length, await text(".tls-ueben")); await bild("d6-uebernommen");
  ok("D6 Ampeln, Sonderfahrten, Termine und Historie Zeichen für Zeichen gleich", (await REST()) === vorher); ok("D6 liegt auch im Speicher", await ev(() => JSON.parse(localStorage.getItem(STORE_KEY)).students.find((x) => x.id === "s1").next === "Zebrastreifen und Rechts vor links"));
  ok("D6 Schülerliste zeigt den Text", await ev(() => { routeHome(); return document.querySelector("#view").innerText.includes("Zebrastreifen und Rechts vor links"); }));
  ok("D6 „Heute“ zeigt ihn bei der laufenden Stunde", await ev(() => { const j = new Date(), hm = (d) => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"), h = j.getHours(); DB.lessons.push({ id: "l1", sid: "s1", date: todayISO(), von: h ? hm(new Date(j - 6e5)) : "00:00", bis: h < 23 ? hm(new Date(+j + 36e5)) : "23:59", art: "fahrstunde", status: "geplant" }); routeDashboard(); const t = document.querySelector("#view").innerText; DB.lessons = DB.lessons.filter((l) => l.id !== "l1"); return t.includes("Fokus: Zebrastreifen und Rechts vor links"); }));
  await ev(() => { __S.zeilen = []; }); await ev(() => TF.listeLaden("s1")); await akte(); await bild("d6-akte", false); // die Fahrt gibt es nicht mehr
  ok("D6 Akte zeigt ihn unter „Nächster Fokus“, „Entfernen“ geht auch ohne Fahrt", /Nächster Fokus\nZebrastreifen und Rechts vor links\nEntfernen/i.test(await text(".akte-blick")), await text(".akte-blick"));
  await ev(() => { _toastZurueck(); const t = document.getElementById("toast"); clearTimeout(t._t); t._undos = null; t.className = "toast"; t.innerHTML = ""; }); await ruhe(); await tipp("#fokusWeg"); const t = await text(".akte-blick"); ok("D6 entfernt: automatischer Fokus wieder da, kein Knopf mehr", t.includes(autom) && !/Entfernen/.test(t) && !(await next()), t);
  await ruhe(); await tipp("#toast .ut-btn"); ok("D6 Rückgängig holt ihn in der Akte zurück", (await next()) === "Zebrastreifen und Rechts vor links" && /Entfernen/.test(await text(".akte-blick")));
  await ev(() => { DB.students[0].next = "Autobahn üben"; delete DB.students[0].nextLs; save(); }); await akte(); ok("D6 ein älterer, von Hand gesetzter Fokus: Akte wie bisher, ohne neuen Knopf", /Autobahn üben/.test(await text(".akte-blick")) && !(await da("#fokusWeg")));
  await ev(() => { const s = DB.students[0]; s.next = s.nextLs = "Ampel"; _fsAgg = { fahrschuleId: "fs", lehrer: [] }; }); ok("D6 Gesamtansicht: kein „Entfernen“, und Schreiben geht dort nicht", await ev(() => { try { routeDetail("s1"); return !document.getElementById("fokusWeg") && fokusSetzen("s1", "", "x") === false && DB.students[0].next === "Ampel"; } finally { _fsAgg = null; } })); });

await teil("D7", async () => { was = "D7"; await neu({ server: { zeilen: [f2] }, schueler: { next: "Ampel · Stadt" } }); await lernstand(); const NEU = "Zebrastreifen und Rechts vor links";
  ok("D7 vorhandener Text wird genannt", /In der Akte steht: Ampel, Stadt\nAus der Akte entfernen/.test(await text(".tls-ueben")), await text(".tls-ueben")); await bild("d7-anderer-fokus");
  ja = false; await tipp("#tlsNehmen"); ok("D7 Nein lässt ihn stehen", (await next()) === "Ampel · Stadt" && gleich(dialoge, ["In der Akte steht: „Ampel, Stadt“. Ersetzen?"]), dialoge);
  ja = true; await tipp("#tlsNehmen"); ok("D7 Ja ersetzt", (await next()) === NEU); await ruhe(); await tipp("#toast .ut-btn"); ok("D7 Rückgängig holt genau den alten zurück", await ev(() => DB.students[0].next === "Ampel · Stadt" && !("nextLs" in DB.students[0])) && /In der Akte steht: Ampel/.test(await text(".tls-ueben")));
  await ruhe(); await tipp("#tlsWeg"); ok("D7 Entfernen bringt den automatischen Fokus zurück", !(await next()) && (await ev(() => autoNext(DB.students[0]).auto)) && !/Akte steht/.test(await text(".tls-ueben")));
  await ev(() => { DB.students[0].next = "Von anderswo"; }); await ruhe(); await tipp("#toast .ut-btn"); ok("D7 Rückgängig überschreibt nichts Neueres", (await next()) === "Von anderswo");
  await ev(() => { DB.students[0].next = ""; TLS.auffrischen(); }); await warte(400); await tipp("#tlsNehmen"); await ruhe(); await ev(() => { _authUser = { id: "u9" }; }); await tipp("#toast .ut-btn"); ok("D7 Rückgängig gilt nicht für ein anderes Konto", (await next()) === NEU);
  // Der Abgleich ersetzt Objekte: geschrieben wird immer in den Schüler, der jetzt gilt
  await neu({ server: { zeilen: [f2] } }); await lernstand(); await ev(() => { DB.students[0] = JSON.parse(JSON.stringify(DB.students[0])); }); await tipp("#tlsNehmen"); ok("D7 nach einem Abgleich trifft es den richtigen Datensatz", (await next()) === NEU); });

// Zwei echte, schnelle Tipps an derselben Stelle. Dazwischen wird nachgesehen, was jetzt unter dem Finger liegt: Sonst bewiese der Test nichts.
const doppelt = async (s, anteil) => { await ev((s) => document.querySelector(s).scrollIntoView({ block: "center" }), s); await warte(80); const r = await page.locator(s).boundingBox(), x = r.x + r.width * anteil, y = r.y + r.height / 2;
  await page.touchscreen.tap(x, y); await warte(90); const unter = await ev(([x, y]) => { const k = document.elementFromPoint(x, y).closest("button,a"); return k ? k.id || k.textContent.trim() : ""; }, [x, y]); await page.touchscreen.tap(x, y); await warte(200); return unter; };
await teil("D23", async () => { const NEU = "Zebrastreifen und Rechts vor links";
  for (const [b, h] of [[360, 640], [412, 915]]) { was = "D23 " + b; await neu({ b, h, server: { zeilen: [f2] } }); await lernstand();
    let u = await doppelt("#tlsNehmen", 0.9); ok(`D23 ${b}: Doppeltipp auf „Als nächsten Fokus nehmen“ lässt den Fokus stehen`, u === "tlsWeg" && (await next()) === NEU, [u, await next()]);
    await ruhe(); u = await doppelt("#tlsWeg", 0.5); ok(`D23 ${b}: Doppeltipp auf „Entfernen“ nimmt ihn nicht gleich wieder`, u === "tlsNehmen" && !(await next()), [u, await next()]);
    await ruhe(); await tipp("#tlsNehmen"); await ruhe(); await tipp("#tlsWeg"); ok(`D23 ${b}: mit etwas Abstand geht Entfernen sofort`, !(await next())); await ruhe(); await tipp("#tlsNehmen"); await ruhe(); await akte();
    await ev(() => { window.__tipps = []; document.querySelector("#view").addEventListener("click", (x) => { const k = x.target.closest("button,a"); __tipps.push(k ? k.id || k.textContent.trim() : "daneben"); }); });
    u = await doppelt("#fokusWeg", 0.3); const f = await ev(() => ({ tipps: __tipps, offen: document.getElementById("sheet").classList.contains("open"), fenster: (__S.offen || []).length }));
    ok(`D23 ${b}: Akte, Doppeltipp auf „Entfernen“ löst darunter nichts aus`, u === "shareStandBtn" && !(await next()) && f.tipps.length === 1 && !f.offen && !f.fenster && (await titel()) === "Schülerdatei", [u, f]); }
  // Wer keinen Fokus aus dem Lernstand hat, merkt nichts davon: Der erste Tipp zählt sofort
  was = "D23 ohne"; await neu({ schueler: { next: "Autobahn üben" }, server: { zeilen: [f2] } }); await akte(); ok("D23 ohne Fokus aus dem Lernstand gibt es keine Sperre", await ev(() => { let n = 0; document.querySelector("#view").addEventListener("click", () => n++); const b = document.querySelector("#view .akte-blick"); b.click(); b.click(); return n === 2 && _fokusRuheBis === 0; })); });

await teil("D24", async () => { was = "D24"; const NEU = "Zebrastreifen und Rechts vor links"; await neu({ server: { zeilen: [f2] } });
  await ev(() => { for (let i = 0; i < 25; i++) { const s = { id: "m" + i, name: "Mia Beispiel " + i, form: "B", hist: [], angelegt: "2026-01-01", telefon: "0170 0000000" }; DB.students.push(s); ensure(s); } }); const auto = await ev(() => _fokusAnzeige(autoNext(DB.students[0]).text));
  const los = async (wohin) => { await ev(() => fokusSetzen("s1", "", "")); await ruhe(); await lernstand(); await tipp("#tlsNehmen"); await ruhe(); await ev(wohin); await warte(300); };
  const sub = () => ev(() => document.querySelector('#view .s-card[data-id="s1"] .sr-sub').textContent);
  await los(() => { _homeFormFilter = ["B"]; routeHome(); const i = document.getElementById("studentSearch"); i.value = "mia"; i.dispatchEvent(new Event("input")); view.scrollTop = 140; }); const y = await ev(() => view.scrollTop), vorher = await sub();
  await tipp("#toast .ut-btn"); const n = await ev(() => ({ y: view.scrollTop, suche: document.getElementById("studentSearch").value, filter: !!document.querySelector("#homeFilterBtn .cal-filter-badge"), ben: getComputedStyle(document.querySelector('.s-card[data-id="s2"]')).display })), nachher = await sub();
  ok("D24 Rückgängig in der Schülerliste: die Zeile zeigt sofort den alten Fokus", vorher.includes(NEU) && nachher.includes(auto) && !nachher.includes(NEU) && !(await next()), [vorher, nachher]);
  ok("D24 … Rollstand, Suche und Filter bleiben", y > 50 && n.y === y && n.suche === "mia" && n.filter && n.ben === "none", [y, n]);
  ok("D24 … genau wie frisch gezeichnet", await ev(() => { const k = () => { const x = document.querySelector('#view .s-card[data-id="s1"] .sr-sub'); return x.className + "|" + x.textContent; }, a = k(); routeHome(); return a === k(); })); await ev(() => { _homeFormFilter = []; });
  await los(() => { const j = new Date(), hm = (d) => String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"), h = j.getHours(); DB.lessons.push({ id: "l1", sid: "s1", date: todayISO(), von: h ? hm(new Date(j - 6e5)) : "00:00", bis: h < 23 ? hm(new Date(+j + 36e5)) : "23:59", art: "fahrstunde", status: "geplant" }); routeDashboard(); view.scrollTop = 40; });
  const v = await text(".h2-jetzt-fokus"), y2 = await ev(() => view.scrollTop); await tipp("#toast .ut-btn"); ok("D24 Rückgängig auf „Heute“: ebenso", v === "Fokus: " + NEU && (await text(".h2-jetzt-fokus")) === "Fokus: " + auto && (await ev(() => view.scrollTop)) === y2, [v, await text(".h2-jetzt-fokus"), y2]); });

await teil("D8", async () => { was = "D8"; await neu({ server: { zeilen: [f2] } });
  const r = await ev(() => { const s = DB.students[0], alle = stufenFor(s).flatMap((x) => x.items), id = alle[0].id; s.plan.ampeln[id] = "gruen"; s.plan.ampelnZeit[id] = new Date().toISOString(); const T = () => stundenProtokollText(s, todayISO()), ohne = T(); s.next = "Autobahn üben"; const alt = T(); s.next = ""; fokusSetzen("s1", "Zebrastreifen und Rechts vor links", "x"); const neu = T(), nach = DB.students[0].next; sendeStundenProtokoll(s, todayISO()); return { ohne, alt, neu, nach, url: decodeURIComponent(__S.offen.pop()) }; });
  ok("D8 die Nachricht an den Schüler enthält den übernommenen Text nicht, sondern den automatischen", r.neu === r.ohne && !/Zebrastreifen|Rechts vor links|Fehler|Eingriff/.test(r.neu) && /Nächste Stunde/.test(r.neu) && !/Zebrastreifen/.test(r.url) && r.nach === "Zebrastreifen und Rechts vor links", r);
  ok("D8 ein älterer, von Hand gesetzter Fokus steht weiter in der Nachricht", /Autobahn üben/.test(r.alt)); });

await teil("D9", async () => { was = "D9"; await neu({ server: { zeilen: [f2] } }); await lernstand(); await ev(() => localStorage.setItem(_TAB_KEY, "anderes")); await tipp("#tlsNehmen");
  ok("D9 zweites Fenster: nichts geschrieben, keine Erfolgsmeldung, dafür der Hinweis", !(await next()) && !/Steht jetzt/.test(await text("#toast")) && !!(await da("#w46TabHinweis"))); });

await teil("D10", async () => { was = "D10"; const be = F("21", [O(1, "ampel"), X("gut", 1)], { klasse: "BE" }), mal5 = Array.from({ length: 9 }, () => ({ d: "01.12.", iso: "2026-12-01" }));
  await neu({ form: "BE", server: { zeilen: [be, f2] } }); await ev((m) => { DB.students[0].plan.sonder.nacht = m; }, mal5); await lernstand(); const t = await text(".tls-fakten"), soll = await ev(() => sonderDefFuer(DB.students[0]).map((d) => d.label.replace("fahrt", "") + "\n" + (d.key === "nacht" ? d.soll : 0) + " von " + d.soll).join("\n")), b = await ev(() => sonderDefFuer({ form: "B" }).map((d) => d.soll).join());
  ok("D10 Klasse BE: eigenes Soll, höchstens bis zum Soll gezählt, Eingriffe zuerst", t.includes(soll) && soll.match(/\d+(?=\n|$)/g).join() !== b && /Letzte Testfahrt\nEingriffe\nkeine\n/.test(t), [t, soll]); ok("D10 Fahrt in der anderen Klasse wird genannt", /Eine Fahrt in einer anderen Klasse zählt hier nicht mit\./.test(await text()));
  await neu({ schueler: { umschreiber: true }, server: { zeilen: [f2] } }); await lernstand(); ok("D10 Umschreiber: entfallen", /Sonderfahrten\nUmschreiber, entfallen/.test(await text(".tls-fakten")) && !/Überland/.test(await text(".tls-fakten"))); });

const STR1 = [S("a", [mk("zebrastreifen", 1), mk("zebrastreifen", 1.1), mk("zebrastreifen", 5)]), S("b", [mk("rechts_vor_links", 1), mk("zebrastreifen", 3)]), S("c", [mk("ampel", 1)])];
await teil("D12", async () => { was = "D12"; await neu({ server: { zeilen: [f2], strecken: STR1 } }); await lernstand(); let t = await text(".tls-strecken"); await bild("d12-strecke");
  ok("D12 passt: beste zuerst, eine Alternative", /Passende Strecke\nMusterrunde b\nZebrastreifen 1 Mal, Rechts vor links 1 Mal\n5,2 km\nOder\nMusterrunde a\nZebrastreifen 2 Mal\. Ohne Rechts vor links\n5,2 km\nNach den Schildern/.test(t), t);
  await tipp('[data-strecke="a"]'); ok("D12 Tippen öffnet genau diese Strecke", gleich(await ev(() => { const l = _navStack[_navStack.length - 1]; return [l.name, l.args]; }), ["routeStreckeDetail", ["a"]]) && /Musterrunde a/.test(await text()));
  const stand = async (strecken, zeilen = [f2]) => { await neu({ server: { zeilen, strecken } }); await lernstand(); return text(".tls-strecken"); };
  t = await stand([STR1[0]]); ok("D12 nur eins dabei: was fehlt, steht einmal da", /Zebrastreifen 2 Mal\n/.test(t) && /Auf keiner Strecke: Rechts vor links/.test(t) && !/Oder|Ohne/.test(t), t);
  t = await stand(Array.from({ length: 5 }, (_, i) => S("x" + i, []))); await bild("d12-keine-schilder"); ok("D12 fünf Strecken ohne Schilder", /Auf euren 5 Strecken sind noch keine Schilder eingetragen\. Mit Schildern steht hier die passende Strecke\.\nStrecken öffnen/.test(t), t);
  await tipp("#tlsStrecken"); ok("D12 „Strecken öffnen“ geht", (await ev(() => _navStack[_navStack.length - 1].name)) === "routeStrecken");
  t = await stand([S("x", [mk("notiz", 1)])]); ok("D12 eine Strecke ohne Schilder", /Auf eurer Strecke sind noch keine Schilder/.test(t), t); t = await stand([]); ok("D12 keine Strecke", /Noch keine Strecke angelegt\.\nStrecken öffnen/.test(t), t);
  // Ohne Antwort vom Server behauptet die Seite nicht, es gebe keine Strecke. Treffer aus dem Handy zeigt sie weiter.
  const ohneNetz = async (strecken) => { await neu({ server: { zeilen: [f2], strecken } }); await lernstand(); await ev(() => { __S.netz = false; const jetzt = Date.now; Date.now = () => jetzt() + 60000; return STR.laden(); }); await ev(() => routeTestfahrtStand("s1")); await warte(); return text(".tls-strecken"); };
  for (const [n, l] of [["keine Strecke", []], ["keine Schilder", [S("x", [])]], ["nichts Passendes", [STR1[2]]]]) { t = await ohneNetz(l); ok(`D12 ohne Netz, im Handy ${n}: der Kasten fehlt`, t === "", t); }
  t = await ohneNetz(STR1); ok("D12 ohne Netz: passende Strecken aus dem Handy bleiben", /Musterrunde b/.test(t), t);
  await neu({ server: { zeilen: [f2], strecken: [] } }); await ev(() => { STR.setzen([]); STR.laden = () => new Promise((r) => { window.__fertig = r; }); }); await lernstand(); const vor = await text(".tls-strecken"); await ev(() => __fertig(true)); await warte(); ok("D12 noch keine Antwort: kein Kasten, danach steht er da", vor === "" && /Noch keine Strecke angelegt/.test(await text(".tls-strecken")), vor);
  t = await stand([STR1[2]]); ok("D12 nichts Passendes", /Auf keiner Strecke gibt es: Zebrastreifen, Rechts vor links\.\nStrecken öffnen/.test(t), t);
  t = await stand(STR1, [F("20", [O(1, "einparken"), X("pos", 1)])]); ok("D12 kein Schild möglich: der Kasten fehlt, der Vorschlag bleibt", t === "" && !(await da(".tls-strecken")) && /Einparken/.test(await text(".tls-ueben")), t);
  t = await stand(STR1, [ALT]); ok("D12 nur Bereiche: Kasten fehlt", t === "", t); });

await teil("D13", async () => { was = "D13"; for (const rolle of ["fahrlehrer", "fahrschule_admin", "buero"]) { await neu({ rolle, server: { zeilen: [f2], an: false } }); await akte(); const k = await ev(() => { const x = document.getElementById("tfKarte"); return !!x && !x.hidden; }); await ev(() => routeTestfahrtStand("s1")); await warte();
    ok(`D13 Schalter aus, ${rolle}: keine Karte, die Seite führt zur Akte, kein „Entfernen“`, !k && (await titel()) === "Schülerdatei" && !(await da(".tls-seite,#fokusWeg,.tls-kurz"))); }
  await neu({ server: { zeilen: [f2] } }); await lernstand(); ok("D13 wo die Testfahrt sichtbar ist, ist es auch der Lernstand", !!(await da(".tls-seite"))); await ev(() => { __S.an = false; return TF.standLaden(true); }); await ev(() => routeTestfahrtStand("s1")); await warte(); ok("D13 Schalter geht aus: zurück zur Akte", (await titel()) === "Schülerdatei"); });

await teil("D14", async () => { was = "D14"; await neu({ server: { zeilen: [f2, OHNE], strecken: STR1 } }); await lernstand(); await tipp(".tls-klappe[data-k=sit] summary"); await ev(() => { view.scrollTop = 150; }); const y = await ev(() => view.scrollTop); await ev(() => document.querySelector("[data-fahrt]").click()); await warte(); const t1 = await titel(); // nur hier per Skript: ein Tipp würde vorher rollen
  const z = async () => { await ev(() => history.back()); await warte(450); return titel(); }; const t2 = await z(), y2 = await ev(() => view.scrollTop), auf = await ev(() => document.querySelector(".tls-klappe[data-k=sit]").open), t3 = await z(), t4 = await z();
  ok("D14 Zurück-Taste: denselben Weg zurück, Stelle und Klappe bleiben", gleich([t1, t2, t3, t4], ["Testfahrt ansehen", "Lernstand", "Testfahrt", "Schülerdatei"]) && y === 150 && Math.abs(y2 - y) < 3 && auf, [t1, t2, t3, t4, y, y2, auf]); });

await teil("D15", async () => { was = "D15"; await neu({ server: { zeilen: [f2] } }); await lernstand(); await ev(() => { document.querySelector(".tls-seite").dataset.probe = "1"; view.scrollTop = 60; }); const y = await ev(() => view.scrollTop);
  // Eine wartende Fahrt kommt beim Server an: testfahrt.js zeichnet alles neu, was offen ist
  await ev((p) => { localStorage.setItem("kompass-testfahrt-offen-v1", JSON.stringify({ uid: "u1", liste: [{ p, name: "Mia Muster", lehrer: "Max Beispiel", soll: { gesamt: 50, fahrzeit: 25 } }] })); TLS.auffrischen(); }, Object.assign({}, f3, { id: "warte1" }));
  ok("D15 wartende Fahrt zählt mit und wird genannt", /Eine Fahrt wartet noch auf Internet und zählt schon mit\./.test(await text()) && /Aus 2 Fahrten/.test(await text()), await text());
  await ev(async (f) => { __S.zeilen.unshift(f); await TF.senden(true); }, Object.assign({}, f3, { id: "warte1" })); await warte();
  ok("D15 Abruf im Hintergrund: der Lernstand bleibt stehen, mit neuem Stand, an derselben Stelle", (await titel()) === "Lernstand" && (await ev(() => !!document.querySelector(".tls-seite[data-probe]") && !document.querySelector("#tfStart"))) && !/wartet noch/.test(await text()) && /Aus 2 Fahrten/.test(await text()) && Math.abs((await ev(() => view.scrollTop)) - y) < 3); });

await teil("D16", async () => { was = "D16"; const ben = Object.assign({}, f3, { id: "ben1", schueler_id: "s2", schueler_name: "Ben Muster" }); await neu({ server: { zeilen: [f2, ben] } }); await ev(async () => { await TF.standLaden(); await TF.listeLaden("s1"); await TF.listeLaden("s2"); });
  await ev((f) => { __S.warte.s1 = true; __S.zeilen.push(f); routeTestfahrtStand("s1"); }, F("26", [O(1, "ampel"), X("stop", 1)])); await warte(150); await ev(() => routeTestfahrtStand("s2")); await warte(150); await ev(() => { const r = __S.warte.s1; delete __S.warte.s1; r(); }); await warte();
  ok("D16 schneller Schülerwechsel: die späte Antwort zeichnet nichts vom vorigen", /^Ben Muster/.test(await text()) && !/Ampel/.test(await text(".tls-ueben")), await text());
  await ev(() => { __S.warte.s1 = true; routeTestfahrtStand("s1"); }); await warte(150); const vorher = await text(); await ev((f) => { __S.zeilen.push(f); _authUser = { id: "u9" }; const r = __S.warte.s1; delete __S.warte.s1; r(); }, F("27", [O(1, "umkehren"), X("stop", 1)])); await warte();
  ok("D16 Kontowechsel: die späte Antwort zeichnet nichts", (await text()) === vorher && !/Umkehren/i.test(vorher)); ok("D16 TF.vergessen räumt auch hier auf, ohne Kreis", await ev(() => { _authUser = { id: "u1" }; let n = 0; const alt = TLS.vergessen; TLS.vergessen = () => { n++; alt(); }; TF.vergessen(); TLS.vergessen = alt; return n === 1; })); });

await teil("D17", async () => { was = "D17"; const lauf = async (t) => { tausch = t; await neu({ server: { zeilen: [f2], strecken: STR1 } }); await akte(); const r = { kurz: await da(".tls-kurz") }; await tipp("#tfKarte button"); await warte(); r.zeile = await da("#tfLernstand"); r.liste = await da("[data-tf]"); r.seite = await ev(() => { if (typeof routeTestfahrtStand !== "function") return "keine Route"; routeTestfahrtStand("s1"); return document.getElementById("tbTitle").textContent; }); await warte(); r.text = await text(); return r; };
  const weg = (r) => r.kurz === 0 && r.zeile === 0 && r.liste === 1;
  for (const f of ["testfahrt-lernstand-kern.js", "testfahrt-lernstand.js"]) { const r = await lauf({ [f]: null }); ok(`D17 ohne ${f}: Zeilen fehlen, die Route führt zur Testfahrt`, weg(r) && r.seite === "Testfahrt", r); }
  let r = await lauf({ "testfahrt.js": (t) => t.replace("TF.fahrten = ", "TF.altesFeld = ") }); ok("D17 alte testfahrt.js: der Lernstand meldet sich nicht an", weg(r) && r.seite === "Testfahrt", r);
  r = await lauf({ "index.html": (t) => t.replace("function routeTestfahrtStand(", "function altesTestfahrtStand(") }); ok("D17 Route fehlt: Zeile fehlt", r.zeile === 0 && r.seite === "keine Route", r);
  r = await lauf({ "index.html": (t) => t.replace("function fokusSetzen(", "function altesFokusSetzen(") }); ok("D17 alte index.html ohne Schreibweg: gar kein Lernstand", weg(r) && r.seite === "Testfahrt", r);
  r = await lauf({ "testfahrt-katalog.js": null }); ok("D17 ohne Katalog: Seite geht, Fehlerpunkte fehlen, Bereiche stehen da", r.zeile === 1 && r.seite === "Lernstand" && !/Schulterblick|neu laden/.test(r.text) && /Häufigste Fehler/.test(r.text), r); await tipp(".tls-klappe[data-k=fehler] summary"); ok("D17 … Bereiche", (await text(".tls-klappe[data-k=fehler] > div")).trim() === "Nach Bereich\nBeobachtung\neinmal\nTempo\neinmal");
  r = await lauf({ "strecken.js": null }); ok("D17 ohne Strecken: Kasten fehlt, Rest geht", r.seite === "Lernstand" && !/Passende Strecke/.test(r.text) && /Als Nächstes üben/.test(r.text), r); tausch = {}; jsFehler.splice(0, jsFehler.length, ...jsFehler.filter((x) => !/^D17/.test(x) || /TLS|TL\b|lernstand/i.test(x))); });

await teil("D19", async () => { was = "D19"; await neu({ server: { zeilen: [f3, f2], strecken: STR1 } }); await lernstand(); const liste = () => ev(() => JSON.stringify([__S.zeilen, JSON.parse(localStorage.getItem("kompass-testfahrt-liste-v1")).je])), v = await liste(); await tipp("#tlsNehmen"); await ruhe(); await tipp("#tlsWeg"); await ruhe(); await tipp("#toast .ut-btn"); await ruhe(); await tipp(".tls-klappe[data-k=sit] summary"); await ev(() => routeTestfahrtStand("s1")); await warte();
  const rufe = await ev(() => __S.rufe); ok("D19 Fahrten vorher und nachher gleich, kein Aufruf zum Speichern oder Löschen", (await liste()) === v && !rufe.some((x) => /speichern|loeschen|pruefungs_testfahrten:/.test(x)), rufe); });

await teil("D18", async () => { was = "D18"; await neu({ server: { zeilen: [f2] } }); await lernstand(); ok("D18 mit Internet: kein Hinweis auf alten Stand", !/Stand aus dem Handy/.test(await text())); await ev(() => { __S.netz = false; }); await ev(() => routeTestfahrtStand("s1")); await warte(); ok("D18 Verbindung weg: „Stand aus dem Handy“, Vorschläge da", /Stand aus dem Handy/.test(await text()) && /Zebrastreifen/.test(await text())); await ev(() => { __S.netz = true; }); await ev(() => routeTestfahrtStand("s1")); await warte(); ok("D18 wieder da: Hinweis weg", !/Stand aus dem Handy/.test(await text())); });

/* ===== Größen: alles offen, längster Name, alle Teile ===== */
const VIEL = [F("26", [O(1, "fahrstreifenwechsel"), X("beo", 1, { e: true, f: ["schulterblick", "kreuzung_spaet"] }), O(2, "gefahrbremsung"), X("stop", 2), O(3, "merken"), X("stop", 3), O(4, "vorfahrtstrasse"), X("ver", 4), O(5, "ampel")]), F("23", [O(1, "fahrstreifenwechsel"), X("beo", 1, { e: true, f: ["schulterblick"] }), O(2, "gefahrbremsung"), X("stop", 2), { s: 3, k: "stop" }, { s: 4, k: "stop" }]), ...["18", "15", "12", "09"].map((t) => F(t, [O(1, "fahrstreifenwechsel"), X("gut", 1), O(2, "vorfahrtstrasse"), X("pos", 2, { f: ["sichtlinie"] })]))].map((f) => Object.assign(f, { schueler_id: "s3" }));
const passt = () => ev(() => { const f = [], b = innerWidth, v = document.getElementById("view"); if (document.documentElement.scrollWidth > b + 1 || v.scrollWidth > v.clientWidth + 1) f.push("rollt seitlich " + v.scrollWidth + "/" + v.clientWidth);
  for (const x of document.querySelectorAll("#view .tf-seite *, #tfKarte *, .akte-blick *")) { if (x.closest("svg") || !x.getClientRects().length) continue; const r = x.getBoundingClientRect(), n = (x.id || x.className || x.tagName) + " „" + x.textContent.trim().slice(0, 25) + "“"; if (r.left < -1 || r.right > b + 1) f.push(n + " ragt heraus"); if (x.scrollWidth > x.clientWidth + 1 && x.clientWidth && getComputedStyle(x).display !== "inline") f.push(n + " zu breit"); }
  for (const x of document.querySelectorAll("#view .tls-seite button, .tls-seite summary, #tfLernstand, #fokusWeg, #tfKarte button")) { const r = x.getBoundingClientRect(); if (r.height < 47.5 || r.width < 48) f.push((x.id || x.textContent.trim()) + " zu klein " + Math.round(r.width) + "x" + Math.round(r.height)); }
  const t = [...document.querySelectorAll(".tls-seite button,.tls-seite summary")].map((x) => x.getBoundingClientRect()); t.forEach((p, i) => t.slice(i + 1).forEach((q) => { if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) f.push("zwei Tippflächen übereinander"); })); return f; });
await teil("D20", async () => { for (const [b, h, art] of [[360, 640, {}], [360, 640, { hell: false }], [360, 640, { breit: 1 }], [360, 640, { gross: 1 }], [360, 640, { gross: 1, breit: 1 }], [320, 568, {}], [412, 915, {}], [412, 915, { hell: false, breit: 1 }], [740, 360, {}], [640, 360, { hell: false }], [740, 360, { gross: 1, breit: 1 }], [768, 1024, {}], [768, 1024, { hell: false }]]) {
  const n = `${b}x${h}${art.hell === false ? " dunkel" : ""}${art.gross ? " groß" : ""}${art.breit ? " breit" : ""}`, d = "d20-" + n.replace(/ /g, "-").replace("ß", "ss"); was = "D20 " + n; const f = [];
  await neu({ b, h, ...art, server: { zeilen: VIEL, strecken: [S("lang", [mk("ampel", 1), mk("vorfahrtstrasse", 3)], { name: "Musterstrecke am alten Güterbahnhof mit Donaudampfschifffahrtsgesellschaftsplatz" })] } }); await ev(() => { const s = DB.students[2]; s.next = s.nextLs = "Fahrstreifenwechsel und Vorfahrtstraße"; }); await akte("s3"); f.push(...(await passt())); await tipp("#tfKarte button"); await warte(); f.push(...(await passt())); await tipp("#tfLernstand"); await warte(); if (art.breit && !/^"?DejaVu/.test(await ev(() => getComputedStyle(document.querySelector(".tls-text b")).fontFamily))) f.push("breite Ersatzschrift greift nicht");
  for (const k of ["sit", "fehler"]) await tipp(`.tls-klappe[data-k=${k}] summary`); f.push(...(await passt())); await bild(d); ok(`D20 ${n}: nichts ragt heraus, nichts rollt seitlich, Tippflächen groß genug`, !f.length, [...new Set(f)].slice(0, 6)); } });

await teil("D11", async () => { was = "D11"; const f = []; for (const [sid, zeilen] of [["s1", []], ["s1", [f2]], ["s1", [f3, f2]], ["s1", [OHNE]], ["s1", [ALT]], ["s3", VIEL], ["s1", [F("20", f2.eintraege, { ergebnis: "reif" })]]]) { await neu({ server: { zeilen, strecken: STR1 } }); await akte(sid); const k = await text(".tls-kurz"); await ev((s) => routeTestfahrtStand(s), sid); await warte(); await ev(() => document.querySelectorAll(".tls-klappe").forEach((x) => { x.open = true; })); const t = k + "\n" + (await text()) + (await ev(() => [...document.querySelectorAll(".tls-seite [aria-label]")].map((x) => x.getAttribute("aria-label")).join(" "))); if (VERBOTEN.test(t) || t.length < 60) f.push(t.match(VERBOTEN)); if (/ [–—] | · /.test(t)) f.push("Strich oder Punkt als Trenner: " + t); }
  ok("D11 nirgends ein Urteil, ein Prozentwert oder ein Trennpunkt", !f.length, f);
  await neu({ server: { zeilen: [F("20", f2.eintraege, { ergebnis: "reif" })] } }); await akte(); ok("D11 Ergebnis „reif“: auf der Karte keine Zeile „Üben“", !(await da(".tls-kurz")) && /Prüfungsreif seit/.test(await text("#tfKarte"))); await ev(() => routeHome()); ok("D11 Schülerliste: nichts Neues", !/Üben:|Lernstand/.test(await text())); });

await teil("D22", async () => { was = "D22"; await neu({ server: { zeilen: [f2] } }); await akte(); await tipp("#tfKarte button"); await warte(); await tipp("#tfStart"); await tipp('#tfVoll [data-o="stopp"]'); await tipp("#tfPause"); await tipp("#tfZu"); await akte(); ok("D22 läuft gerade eine Testfahrt mit diesem Schüler: keine Zeile „Üben“", !(await da(".tls-kurz")) && /Pause/.test(await text("#tfKarte")), await text("#tfKarte")); });

await teil("D21", async () => { was = "D21"; const B = '<b class="boese">x</b>'; await neu({ name: "Mia " + B, schueler: { next: B }, server: { zeilen: [F("20", [O(1, "zebrastreifen"), X("stop", 1), O(2, "ampel"), X("beo", 2, { f: [B, "schulterblick"] })], { id: 'f"><b class="boese">' }), F("19", [{ s: 1, k: "stop" }], { id: '"><b class="boese">' })], strecken: [S("a", [mk("zebrastreifen", 1)], { name: "Runde " + B })] } });
  await akte(); await tipp("#tfKarte button"); await warte(); await tipp("#tfLernstand"); await warte(); await ev(() => document.querySelectorAll(".tls-klappe").forEach((x) => { x.open = true; })); const t = await text(); ok("D21 kaputte Namen stehen als Text da", !(await da(".boese")) && t.includes("Mia " + B) && t.includes("Runde " + B) && t.includes("In der Akte steht: " + B) && !/neu laden/.test(t), t); });

ok("Z keine JS-Fehler", !jsFehler.length, jsFehler);
await browser.close(); server.close(); console.log(`\nLernstand-Test: ${gut} ok, ${bad} Fehler`); process.exit(bad ? 1 : 0);
