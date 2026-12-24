// Prüfungstestfahrt Teil 1 (App): Rechnen, ganzer Ablauf am Handy, ohne Internet, Absturz, Rechte, Größen und Zurück-Taste.
// Datenbank ist eine Attrappe (die echte prüft scripts/pruefungstestfahrt-sql-test.mjs). Nur erfundene Namen, kein Netz.
// Aufruf: NODE_PATH=$(npm root -g) node scripts/pruefungstestfahrt-test.mjs     Bilder dazu: PTF_BILDER=/ordner
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url), ROOT = join(fileURLToPath(new URL(".", import.meta.url)), ".."), TK = require(join(ROOT, "testfahrt-kern.js")), { chromium } = require("playwright");
let gut = 0, bad = 0;
const ok = (n, w, info) => { if (w === true) { gut++; console.log("ok   " + n); } else { bad++; console.log("FEHLER " + n + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 400) : "")); } };
process.on("unhandledRejection", (e) => { console.log("ABBRUCH: " + String((e && e.message) || e).slice(0, 700)); process.exit(1); });

/* ===== A: Rechnen ===== */
const E = [{ s: 100, k: "beo" }, { s: 110, k: "beo" }, { s: 900, k: "pos", e: true }, { s: 1000, k: "gut" }, { s: 2000, k: "stop" }];
ok("A1 Klassen: B, B197 und Automatik zählen als B, BE eigen, Lkw noch nicht", ["B", "B197", "Automatik", undefined].every((f) => TK.klasse(f) === "B") && TK.klasse("BE") === "BE" && ["C", "CE", "C1", "C1E"].every((f) => TK.klasse(f) === null));
ok("A2 Dauer kommt vom Server, sonst Vorgabe 50/25", TK.regel({ B: { gesamt: 40, fahrzeit: 20 } }, "B").gesamt === 40 && TK.regel(null, "B").gesamt === 50 && TK.regel({ B: { gesamt: 0 } }, "B").fahrzeit === 25);
ok("A3 Uhr ohne Pausen, höchstens 4 Stunden", TK.gefahren({ gefahren: 60, seit: 1000 }, 61000) === 120 && TK.gefahren({ gefahren: 60, seit: null }, 9e9) === 60 && TK.gefahren({ gefahren: 0, seit: 0.1 }, 9e10) === 14400 && TK.uhr(1476) === "24:36");
ok("A4 Zählen und Text", TK.zahlenText(E) === "2 leicht, 1 erheblich, 1 Eingriff, 1 mal gut gemacht" && TK.zahlenText([]) === "Keine Fehler", TK.zahlenText(E));
ok("A5 Schwerpunkt: erheblich zählt dreifach, Gleichstand das Letzte, Lob nie", TK.schwerpunkt(E) === "pos" && TK.schwerpunkt([{ s: 1, k: "beo" }, { s: 2, k: "tem" }]) === "tem" && TK.schwerpunkt([{ s: 1, k: "gut" }]) === null);
{ const viele = Array.from({ length: 40 }, (_, i) => ({ s: i * 70, k: ["beo", "pos", "tem", "gut"][i % 4], ...(i === 21 ? { e: true } : {}) })).concat([{ s: 2990, k: "stop" }]), r = TK.stationen(viele, 3000), t = r.drauf.map((x) => x.t);
  ok("A6 Straße: höchstens 9 Schilder, Eingriff und Erhebliches bleiben, Rest gezählt", r.drauf.length === 9 && r.drauf.some((x) => x.k === "stop") && r.drauf.some((x) => x.e) && r.weitere + r.drauf.reduce((n, x) => n + x.n, 0) === 41, r);
  ok("A7 Straße: der Reihe nach mit Abstand, nichts neben der Straße", t.every((x, i) => x >= 0.05 && x <= 0.94 && (!i || x - t[i - 1] >= 0.1)), t); }
ok("A8 Straße: gleiches Schild kurz hintereinander wird eins mit Zahl", TK.stationen(E, 3000).drauf[0].n === 2);
{ const j = 1e9, o = { seit: j - 3600e3, gefahren: 0, zuletzt: j - 1800e3, phase: "fahrt" };
  ok("A9 App war aus: unter 15 Minuten egal, darüber gefragt", TK.ausfall({ ...o, zuletzt: j - 800e3 }, j) === 0 && TK.ausfall(o, j) === 1800);
  ok("A10 „weitergefahren“ zählt, „Pause“ nicht, nach 4 Stunden ist Schluss", TK.gefahren(TK.nachAusfall(o, j, true), j) === 3600 && TK.gefahren(TK.nachAusfall(o, j, false), j) === 1800 && TK.nachAusfall({ ...o, zuletzt: j - 15000e3, seit: j - 16000e3 }, j, true).phase === "auswertung"); }
ok("A11 abgelehnt oder nur kein Netz", TK.abgelehnt({ code: "22023" }) && !TK.abgelehnt({ code: "" }) && !TK.abgelehnt({ code: "PGRST301" }) && !TK.abgelehnt({ message: "Failed to fetch" }));
{ const sw = await readFile(join(ROOT, "sw.js"), "utf8"); ok("A12 alles für ohne Internet im Zwischenspeicher", ["testfahrt-kern.js", "testfahrt.js", "kompass-unterschrift.js", "fonts/barlow-latin-700-normal.woff2"].every((f) => sw.includes(`"./${f}"`))); }

/* ===== B: Ablauf ===== */
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (q, a) => { try { const p = normalize(decodeURIComponent(q.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""), d = await readFile(join(ROOT, p === "/" ? "index.html" : p)); a.writeHead(200, { "Content-Type": TYPES[extname(p)] || "application/octet-stream" }); a.end(d); } catch { a.writeHead(404); a.end(); } });
await new Promise((r) => server.listen(0, "127.0.0.1", r)); const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const BILDER = process.env.PTF_BILDER, jsFehler = []; let page, dialoge = [], ja = true;
const bild = async (n) => { if (BILDER) { await page.waitForTimeout(350); await page.screenshot({ path: join(BILDER, n + ".png") }); } };
async function neu(b, h, hell = true) {
  if (page) await page.context().close();
  const c = await browser.newContext({ viewport: { width: b, height: h }, isMobile: true, hasTouch: true, locale: "de-DE", timezoneId: "Europe/Berlin", serviceWorkers: "block" }); page = await c.newPage(); page.setDefaultTimeout(6000); dialoge = []; ja = true;
  page.on("pageerror", (e) => jsFehler.push(e.message)); page.on("dialog", (d) => { dialoge.push(d.message()); ja ? d.accept() : d.dismiss(); });
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort())); await page.goto(basis + "index.html", { waitUntil: "load" }); await page.waitForTimeout(400); await einrichten({}, hell);
}
const einrichten = (x = {}, hell = true) => page.evaluate(({ x, hell }) => {
  for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
  if (window.TF) TF.sperreMs = 0; // die Sperre gegen Doppeltipps prüft Teil E eigens
  document.body.classList.toggle("light", hell); const uid = x.uid || "u1";
  _authUser = { id: uid, email: "beispiel@example.org" }; _authProfile = { id: uid, name: "Max Beispiel", rolle: x.rolle || "super_admin", fahrschule_id: "fs", aktiv: true };
  const S = (window.__S = Object.assign({ an: true, jahre: 5, regeln: { B: { gesamt: 50, fahrzeit: 25 }, BE: { gesamt: 50, fahrzeit: 25 } }, netz: true, ablehnen: null, fehlt: false, rufe: [] }, window.__S || {}, { zeilen: JSON.parse(sessionStorage.getItem("S") || "[]") }, x.server || {}));
  const merk = () => sessionStorage.setItem("S", JSON.stringify(S.zeilen)), kein = { data: null, error: { message: "Failed to fetch", code: "" } };
  const abfrage = (t) => { const f = []; let eins = false; const q = { select: () => q, order: () => q, limit: () => q, in: () => q, neq: () => q, eq: (k, v) => (f.push([k, v]), q), maybeSingle: () => ((eins = true), q), then: (a, b) => Promise.resolve(!S.netz || (S.listeWeg && t === "pruefungs_testfahrten") ? kein : { data: t === "pruefungs_testfahrten" ? ((l) => (eins ? l[0] || null : l))(S.zeilen.filter((z) => f.every(([k, v]) => z[k] === v))) : eins ? null : [], error: null }).then(a, b) }; return q; };
  getSupa = () => ({ from: abfrage, auth: { signOut: async () => ({}) }, rpc: async (n, a) => {
    S.rufe.push(n); if (!S.netz) return kein; if (S.fehlt) return { data: null, error: { code: "PGRST202", message: "not found" } };
    if (n === "pruefungs_testfahrt_stand") return { data: { an: S.an, regeln: S.regeln, jahre: S.jahre }, error: null };
    if (n === "pruefungs_testfahrt_speichern") { if (S.ablehnen) return { data: null, error: { code: S.code || "22023", message: S.ablehnen } }; if (S.nurListeWeg) S.listeWeg = true; const p = JSON.parse(JSON.stringify(a.p)); if (!S.zeilen.some((z) => z.id === p.id)) S.zeilen.push(Object.assign(p, { schueler_name: "Mia Muster", fahrlehrer_id: uid, fahrlehrer_name: "Max Beispiel", soll_min: 50, fahrzeit_min: 25 })); merk(); return { data: { ok: true }, error: null }; }
    if (n === "pruefungs_testfahrt_loeschen") { S.zeilen = S.zeilen.filter((z) => z.id !== a.p_id); merk(); return { data: true, error: null }; }
    return { data: null, error: null }; } });
  if (!DB.students.some((s) => s.id === "s1")) { for (const [id, name, form] of [["s1", "Mia Muster", "B"], ["s2", "Ben Beispiel", "CE"], ["s3", "Alexandra-Katharina von Musterhausen-Beispielstein", "B197"]]) { const s = { id, name, form, hist: [], angelegt: "2026-01-01" }; DB.students.push(s); ensure(s); } }
}, { x, hell });
const text = (s) => page.evaluate((s) => { const e = document.querySelector(s); return e && e.offsetParent !== null ? e.innerText : e && getComputedStyle(e).position === "fixed" && !e.hidden ? e.innerText : ""; }, s);
const tipp = async (s) => { await page.click(s); await page.waitForTimeout(60); }, schild = (k) => tipp(`#tfVoll [data-k="${k}"]`);
const fahrt = () => page.evaluate(() => JSON.parse(localStorage.getItem("kompass-testfahrt-v1") || "null")), offen = () => page.evaluate(() => (JSON.parse(localStorage.getItem("kompass-testfahrt-offen-v1") || "null") || { liste: [] }).liste);
// Uhr vorstellen: Beginn, Lauf und Einträge liegen dann „min“ Minuten früher
const vor = (min) => page.evaluate((min) => { const o = JSON.parse(localStorage.getItem("kompass-testfahrt-v1")); o.seit -= min * 60000; o.beginn = new Date(new Date(o.beginn).getTime() - min * 60000).toISOString(); localStorage.setItem("kompass-testfahrt-v1", JSON.stringify(o)); }, min);
const seite = async (sid = "s1") => { await page.evaluate((s) => { routeHome(); routeDetail(s); }, sid); await page.waitForTimeout(250); }, oeffnen = async (sid = "s1") => { await seite(sid); await tipp(`#tfKarte button`); await page.waitForTimeout(200); };
const malen = async (k) => { await page.locator("#tfSig" + k).scrollIntoViewIfNeeded(); const b = await page.locator("#tfSig" + k).boundingBox(); await page.mouse.move(b.x + 30, b.y + 70); await page.mouse.down(); for (const [x, y] of [[60, 30], [90, 95], [130, 40], [180, 80], [230, 50]]) await page.mouse.move(b.x + x, b.y + y, { steps: 4 }); await page.mouse.up(); };
const passt = () => page.evaluate(() => { const d = document.getElementById("tfVoll"), b = innerWidth, h = innerHeight, f = []; if (document.documentElement.scrollWidth > b + 1 || d.scrollWidth > b + 1) f.push("zu breit"); d.querySelectorAll("button").forEach((x) => { if (x.hidden) return; const r = x.getBoundingClientRect(); if (!x.closest(".tf-roll") && (r.left < -1 || r.right > b + 1 || r.top < -1 || r.bottom > h + 1)) f.push((x.id || x.dataset.k) + " außerhalb"); if (r.height < 44 || r.width < 44) f.push((x.id || x.dataset.k || x.textContent) + " zu klein " + Math.round(r.width) + "x" + Math.round(r.height)); });
  const l = d.querySelector(".tf-letzt"); if (l && l.scrollWidth > l.clientWidth + 1) f.push("Leiste: Text ragt in die Knöpfe");
  d.querySelectorAll(".tf-schild").forEach((x) => { const t = x.querySelector(".tf-tafel"), z = t.getBoundingClientRect(), s = x.querySelector("svg").getBoundingClientRect(), q = x.getBoundingClientRect(); if (t.scrollWidth > t.clientWidth + 1) f.push(t.textContent + " abgeschnitten"); if (s.height < 34) f.push(t.textContent + " Bild " + Math.round(s.height)); if (z.bottom > q.bottom + 1.5 || s.top < q.top - 1.5) f.push(t.textContent + " ragt heraus"); }); return f; });

// ---- Wer sieht es?
await neu(360, 740);
await seite(); ok("B1 Karte in der Schülerakte, wenn der Server es erlaubt", /Prüfungstestfahrt/.test(await text("#tfKarte")) && /Noch keine/.test(await text("#tfKarte")));
await seite("s2"); ok("B2 Lkw-Klasse: keine Karte", !(await page.$("#tfKarte")));
await page.evaluate(() => { TF.vergessen(); __S.an = false; _authProfile.rolle = "fahrlehrer"; }); await seite(); ok("B3 Schalter aus: ein Fahrlehrer sieht nichts", (await text("#tfKarte")) === "" && (await page.evaluate(() => !TF.an())));
await page.evaluate(() => { TF.vergessen(); __S.fehlt = true; _authProfile.rolle = "super_admin"; }); await seite(); ok("B4 Datenbank noch ohne Funktion: auch der Super-Admin sieht nichts, kein Fehler", (await text("#tfKarte")) === "");
await page.evaluate(() => { TF.vergessen(); __S.fehlt = false; __S.an = true; });

// ---- Start und Schilderwald
await oeffnen(); const s0 = await text("#view"); await bild("1-start");
ok("B5 Startseite: Stand, Vorbereitung, Knopf", /Noch nicht prüfungsreif/.test(s0) && /50 Minuten, davon 25 reine Fahrzeit/.test(s0) && /Kein Standort/.test(s0) && /Testfahrt starten/.test(s0), s0);
await tipp("#tfStart"); ok("B6 Schilderwald offen, sieben Schilder, Uhr läuft", (await page.locator("#tfVoll [data-k]").count()) === 7 && /^0:0\d$/.test(await text("#tfUhr")) && (await passt()).length === 0, await passt());
await schild("beo"); ok("B7 ein Tipp = ein Eintrag, leicht; Zurück und „War erheblich“ da", /Beobachtung/.test(await text("#tfLetzt")) && /leicht/.test(await text("#tfLetzt")) && /War erheblich/.test(await text("#tfSchwer")) && (await fahrt()).eintraege.length === 1);
await page.evaluate(() => { const b = document.querySelector('#tfVoll [data-k="pos"]'); b.click(); b.click(); }); ok("B8 Doppeltipp zählt einmal", (await fahrt()).eintraege.length === 2);
await tipp("#tfSchwer"); ok("B9 „War erheblich“ gilt für den letzten Eintrag und lässt sich zurücknehmen", (await fahrt()).eintraege[1].e === true && /War leicht/.test(await text("#tfSchwer"))); await tipp("#tfSchwer"); ok("B9b … wieder leicht", (await fahrt()).eintraege[1].e === undefined);
await tipp("#tfZurueck"); ok("B10 Zurück nimmt genau den letzten weg", (await fahrt()).eintraege.map((x) => x.k).join() === "beo" && /Position gelöscht/.test(await text("#tfLetzt")) && !(await page.isVisible("#tfZurueck")));
await schild("gut"); ok("B11 Lob und Eingriff haben keine Schwere", !(await page.isVisible("#tfSchwer"))); await schild("stop"); ok("B11b …", !(await page.isVisible("#tfSchwer")));
await page.evaluate(() => history.back()); await page.waitForTimeout(300); ok("B12 Zurück-Taste beendet die Fahrt nicht", await page.evaluate(() => TF.offen() && TF.laeuft()));
await bild("2-fahrt");

// ---- Absturz
await page.reload({ waitUntil: "load" }); await page.waitForTimeout(400); await einrichten(); await page.evaluate(() => TF.standLaden(true)); await page.evaluate(() => routeDashboard()); await page.waitForTimeout(150);
ok("B13 nach Absturz: „Heute“ zeigt die laufende Fahrt", /Prüfungstestfahrt mit Mia fortsetzen/.test(await text("#tfHeute")), await text("#tfHeute")); await tipp("#tfHeute button"); ok("B14 alles noch da", (await fahrt()).eintraege.length === 3 && (await page.isVisible("#tfUhr")));
await page.evaluate(() => { const o = JSON.parse(localStorage.getItem("kompass-testfahrt-v1")); o.seit -= 40 * 60000; o.beginn = new Date(o.seit).toISOString(); o.zuletzt = Date.now() - 20 * 60000; localStorage.setItem("kompass-testfahrt-v1", JSON.stringify(o)); }); await page.waitForTimeout(1200);
ok("B15 App war 20 Minuten zu: fragt nach", /20 Minuten zu/.test(await text("#tfVoll")), await text("#tfVoll")); await bild("3-frage"); await tipp('#tfVoll [data-ja=""]'); ok("B16 Pause zählt nicht mit", /^20:0\d$/.test(await text("#tfUhr")), await text("#tfUhr"));

// ---- Auswertung, zu kurz, weiterfahren
await schild("tem"); await tipp("#tfEnde"); const a0 = await text("#tfVoll");
ok("B17 Auswertung: Straße, Zahlen, was fehlt", /Deine Strecke/.test(a0) && /2 leicht, 1 Eingriff, 1 mal gut gemacht/.test(a0) && /20 von 50 Minuten/.test(a0), a0);
await tipp("#tfReif"); ok("B18 „Prüfungsreif“ geht nicht vor 50 Minuten", /fehlen noch 30 Minuten/.test(await text("#tfHinweis")) && !(await page.$("#tfSigL")), await text("#tfHinweis"));
await tipp("#tfZu"); ok("B19 später entscheiden: Startseite zeigt es", /Noch nicht entschieden/.test(await text("#view")) && /auswerten/.test(await text("#tfStart"))); await tipp("#tfStart");
await tipp("#tfWeiter"); ok("B20 weiterfahren: Uhr zählt ab 20 Minuten weiter", /^20:0\d$/.test(await text("#tfUhr"))); await vor(31); await page.waitForTimeout(1100); ok("B21 50 Minuten erreicht wird angezeigt", /50 Min\. erreicht/.test(await text("#tfVon")) && /^51:/.test(await text("#tfUhr")), await text("#tfUhr"));
await schild("beo"); await tipp("#tfSchwer"); await schild("ver"); await tipp("#tfEnde"); await bild("4-strasse"); ok("B22 Schwerpunkt ist der Bereich mit dem erheblichen Fehler", /Hier noch aufpassen: Beobachtung/.test(await text("#tfVoll")) && /Doch noch weiterfahren/.test(await text("#tfWeiter")));
await tipp("#tfStellen"); await bild("5-stellen"); await tipp('#tfVoll [data-weg="5"]'); ok("B23 Stelle löschen", (await fahrt()).eintraege.length === 5); await tipp('#tfVoll [data-schwer="0"]'); ok("B24 Schwere ändern", (await fahrt()).eintraege[0].e === true); await tipp('#tfVoll [data-schwer="0"]');
await page.evaluate(() => history.back()); await page.waitForTimeout(250); ok("B25 Zurück-Taste führt zur Straße", /Deine Strecke/.test(await text("#tfVoll")));

// ---- Nachweis ohne Internet
await tipp("#tfReif"); const n0 = await text("#tfVoll"); await bild("6-nachweis"); ok("B26 Nachweis: Angaben und ehrlicher Hinweis auf erheblichen Fehler und Eingriff", /einen erheblichen Fehler und einen Eingriff/.test(n0) && /Entschieden von/.test(n0) && /5 Jahre/.test(n0) && /Überland/.test(n0), n0);
await tipp("#tfSpeichern"); ok("B27 sagt genau, was fehlt", /Haken bei der Fahrzeit, Haken bei den Pflichtfahrten, Unterschrift Fahrlehrer, Unterschrift Schüler/.test(await text("#tfHinweis")), await text("#tfHinweis"));
await page.check("#tfFz"); await page.check("#tfPf"); await malen("L"); await malen("S"); ja = false; await page.evaluate(() => history.back()); await page.waitForTimeout(250); ok("B28 Haken und Unterschriften gehen nicht aus Versehen verloren", dialoge.some((d) => /Haken und Unterschriften/.test(d)) && (await page.isVisible("#tfSpeichern"))); ja = true;
await bild("7-unterschrieben"); await page.evaluate(() => { __S.netz = false; }); await tipp("#tfSpeichern"); await page.waitForTimeout(300); const w0 = await text("#view");
ok("B29 ohne Internet: im Handy, Seite zeigt „Wird übertragen“", (await offen()).length === 1 && !(await fahrt()) && /Wird übertragen/.test(w0) && /Prüfungsreif/.test(w0), w0);
ok("B30 Kennzeichen „Prüfungsreif“ erst, wenn der Server den Nachweis hat", await page.evaluate(() => !DB.students.find((s) => s.id === "s1").pruefungsreifManuell));
ok("B31 Abmelden warnt vor dem Verlust", (await page.evaluate(() => TF.vorAbmelden(500))) === true);
await page.evaluate(() => { __S.netz = true; window.dispatchEvent(new Event("online")); }); await page.waitForTimeout(400); const z = await page.evaluate(() => __S.zeilen);
ok("B32 Internet wieder da: übertragen, genau einmal", (await offen()).length === 0 && z.length === 1 && !/Wird übertragen/.test(await text("#view"))); ok("B32b … jetzt ist der Schüler gekennzeichnet", await page.evaluate(() => DB.students.find((s) => s.id === "s1").pruefungsreifManuell === true));
ok("B33 gesendet: nur erlaubte Angaben, kein Name, kein Ort", Object.keys(z[0]).filter((k) => !["schueler_name", "fahrlehrer_id", "fahrlehrer_name", "soll_min", "fahrzeit_min"].includes(k)).sort().join() === "beginn,dauer_s,eintraege,ende,ergebnis,fahrten,fahrzeit_ok,id,klasse,schueler_id,unterschrift_lehrer,unterschrift_schueler" && z[0].eintraege.every((x) => Object.keys(x).every((k) => ["s", "k", "e"].includes(k)) && x.s <= z[0].dauer_s) && z[0].dauer_s >= 3000 && z[0].unterschrift_lehrer.startsWith("data:image/jpeg;base64,"), z[0].eintraege);
await bild("8-startseite-danach"); await tipp("[data-tf]"); await page.waitForTimeout(250); const v0 = await text("#view"); await bild("9-ansehen"); ok("B34 Nachweis ansehen: beide Unterschriften, nicht löschbar", (await page.locator("#tfBilder img").count()) === 2 && /Fest gespeichert/.test(v0) && !(await page.$("#tfLoeschen")), v0);
await page.evaluate(() => navZurueck()); await page.waitForTimeout(150); ok("B35 Zurück führt zur Übersicht", /Prüfungsreif/.test(await text(".tf-seite")) && !!(await page.$("[data-tf]"))); await oeffnen(); await page.evaluate(() => navZurueck()); await page.waitForTimeout(250); ok("B36 … und zur Akte, Karte zeigt den Stand", /Prüfungsreif seit/.test(await text("#tfKarte")), await text("#tfKarte"));

// ---- Noch eine Runde, Löschen, Ablehnung
await page.evaluate(() => { __S.zeilen = []; TF.vergessen(); }); await oeffnen(); await tipp("#tfStart"); await schild("bed"); await vor(12); await tipp("#tfEnde"); await tipp("#tfRunde"); await page.waitForTimeout(250);
ok("B37 „Noch eine Runde“ speichert ohne Unterschrift", await page.evaluate(() => __S.zeilen.length === 1 && __S.zeilen[0].ergebnis === "runde" && !("unterschrift_lehrer" in __S.zeilen[0]))); ok("B38 Startseite: noch nicht prüfungsreif", /Noch nicht prüfungsreif/.test(await text("#view")) && /noch eine Runde/.test(await text("#view")));
await tipp("[data-tf]"); await page.waitForTimeout(200); await bild("10-runde"); await tipp("#tfLoeschen"); await page.waitForTimeout(250); ok("B39 löschen: weg und zurück zur Übersicht", (await page.evaluate(() => __S.zeilen.length)) === 0 && !(await page.$("[data-tf]")) && !!(await page.$("#tfStart")));
await page.evaluate(() => { __S.ablehnen = "Bitte die Uhrzeit am Handy prüfen."; }); await tipp("#tfStart"); await vor(5); await tipp("#tfEnde"); await tipp("#tfRunde"); await page.waitForTimeout(250); ok("B40 Server lehnt ab: Grund steht da, nichts verschwindet", /Nicht gespeichert: Bitte die Uhrzeit/.test(await text("#view")) && (await offen()).length === 1);
await page.evaluate(() => routeDashboard()); await page.waitForTimeout(100); ok("B41 „Heute“ weist darauf hin und führt direkt zur Fahrt", /wurde nicht gespeichert/.test(await text("#tfHeute"))); await tipp("#tfHeute button"); await page.evaluate(() => { __S.ablehnen = null; }); await tipp("#tfNochmal"); await page.waitForTimeout(300); ok("B42 „Jetzt senden“ klappt danach", (await offen()).length === 0 && (await page.evaluate(() => __S.zeilen.length)) === 1, [await offen(), await page.evaluate(() => [__S.zeilen.length, __S.rufe.slice(-6)]), dialoge.slice(-2)]);
// ---- Verwerfen, anderer Schüler, anderes Konto, Handy voll
await oeffnen(); await tipp("#tfStart"); await schild("beo"); await page.evaluate(() => TF.start("s3")); ok("B43 zweite Fahrt überschreibt die erste nicht", (await fahrt()).sid === "s1"); await tipp("#tfEnde"); await tipp("#tfStellen"); ja = false; await tipp("#tfVerwerfen"); ok("B44 Verwerfen fragt", !!(await fahrt())); ja = true; await tipp("#tfVerwerfen"); ok("B45 verworfen", !(await fahrt()) && !!(await page.$("#tfStart")));
await tipp("#tfStart"); await einrichten({ uid: "u2" }); ok("B46 anderes Konto sieht die Fahrt nicht", await page.evaluate(() => !TF.laeuft())); await einrichten({}); ok("B47 eigenes wieder schon", await page.evaluate(() => TF.laeuft("s1")));
await page.evaluate(() => { const s = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === "kompass-testfahrt-offen-v1") throw new Error("voll"); return s.call(this, k, v); }; __S.netz = false; }); await tipp("#tfEnde"); await tipp("#tfRunde"); await page.waitForTimeout(200); ok("B48 Handy voll und kein Internet: bleibt offen, sagt es", !!(await fahrt()) && /Speicher im Handy ist voll/.test(await text("#tfHinweis"))); await page.evaluate(() => { __S.netz = true; }); await tipp("#tfRunde"); await page.waitForTimeout(250); ok("B49 mit Internet klappt es trotzdem", !(await fahrt()) && (await page.evaluate(() => __S.zeilen.length)) === 2, [await fahrt(), await offen(), await page.evaluate(() => [__S.zeilen.length, __S.rufe.slice(-6)])]);
await page.evaluate(() => { TF.vergessen(); }); ok("B50 Abmelden räumt alles vom Handy", await page.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith("kompass-testfahrt"))));

// ---- E: Funde des Prüf-Teams
await neu(360, 740); const lauf = async (min, k = ["beo"]) => { await tipp("#tfStart"); for (const x of k) await schild(x); await vor(min); await tipp("#tfEnde"); };
await page.evaluate(() => { __S.zeilen = []; }); await oeffnen(); await lauf(5); await page.evaluate(() => { __S.ablehnen = "Dieser Schüler gehört nicht zu deiner Fahrschule."; __S.code = "42501"; }); await tipp("#tfRunde"); await page.waitForTimeout(200);
await page.evaluate(() => { DB.students = DB.students.filter((s) => s.id !== "s1"); routeDashboard(); }); await page.waitForTimeout(100); await tipp("#tfHeute button"); ok("E1 abgelehnt und Schüler nicht mehr da: ansehen, senden und löschen gehen", !!(await page.$("#tfNochmal")) && !!(await page.$("#tfLoeschen"))); await tipp("#tfLoeschen"); await page.waitForTimeout(100); ok("E1b … gelöscht, Hinweis auf „Heute“ weg", (await offen()).length === 0 && (await text("#tfHeute")) === "" && !!(await page.$("#tfHeute")));
await einrichten({}); await page.evaluate(() => { __S.ablehnen = "Den Schüler gibt es im Büro (noch) nicht."; __S.code = "P0002"; }); await oeffnen(); await lauf(5); await tipp("#tfRunde"); await page.waitForTimeout(200); await page.evaluate(() => { __S.ablehnen = null; __S.nurListeWeg = true; window.dispatchEvent(new Event("online")); }); await page.waitForTimeout(300);
ok("E2 Schüler noch nicht beim Server: später von selbst noch einmal", (await offen()).length === 0 && (await page.evaluate(() => __S.zeilen.length)) === 1); ok("E3 gespeichert, aber Nachladen scheitert: Fahrt bleibt sichtbar", (await page.locator("[data-tf]").count()) === 1 && /noch eine Runde/.test(await text("#view")));
await page.evaluate(() => { __S.nurListeWeg = __S.listeWeg = false; __S.zeilen = []; }); await lauf(55); await tipp("#tfReif"); await page.check("#tfFz"); await page.check("#tfPf"); await malen("L"); await malen("S"); await page.evaluate(() => { __S.ablehnen = "Abgelehnt."; __S.code = "22023"; }); await tipp("#tfSpeichern"); await page.waitForTimeout(200); ok("E4 Nachweis abgelehnt: Schüler wird nicht als prüfungsreif markiert", await page.evaluate(() => !DB.students.find((s) => s.id === "s1").pruefungsreifManuell)); await page.evaluate(() => { __S.ablehnen = null; localStorage.removeItem("kompass-testfahrt-offen-v1"); routeTestfahrt("s1"); });
await lauf(5, ["beo", "pos"]); await tipp("#tfStellen"); await page.evaluate(() => localStorage.removeItem("kompass-testfahrt-v1")); await tipp('#tfVoll [data-schwer="0"]'); ok("E5 in einem zweiten Fenster schon entschieden: Fahrt entsteht nicht neu", !(await fahrt()) && !(await page.evaluate(() => TF.offen())));
await page.evaluate(() => routeTestfahrt("s1")); await tipp("#tfStart"); await page.evaluate(() => { const o = JSON.parse(localStorage.getItem("kompass-testfahrt-v1")); o.gefahren = 3000; localStorage.setItem("kompass-testfahrt-v1", JSON.stringify(o)); }); await tipp("#tfEnde"); { const o = await fahrt(); ok("E6 Uhr unterwegs verstellt: Ende passt immer zur gefahrenen Zeit", (new Date(o.ende) - new Date(o.beginn)) / 1000 >= o.gefahren, o); } await tipp("#tfStellen"); await tipp("#tfVerwerfen");
await page.evaluate(() => { TF.sperreMs = 550; }); const doppelt = async (s) => { const b = await page.locator(s).boundingBox(), x = b.x + b.width * 0.25, y = b.y + b.height / 2; await page.touchscreen.tap(x, y); await page.waitForTimeout(150); await page.touchscreen.tap(x, y); await page.waitForTimeout(650); };
await page.waitForTimeout(600); await doppelt("#tfStart"); ok("E7 Doppeltipp auf Starten trägt nichts ein", (await fahrt()).eintraege.length === 0 && (await page.isVisible("#tfUhr"))); for (const k of ["beo", "pos", "tem"]) await schild(k);
await doppelt("#tfEnde"); ok("E8 Doppeltipp auf Beenden entscheidet nichts", !!(await fahrt()) && (await page.isVisible("#tfRunde"))); await tipp("#tfStellen"); await page.waitForTimeout(600); await doppelt('#tfVoll [data-weg="0"]'); ok("E9 Doppeltipp auf Löschen löscht nur eine Stelle", (await fahrt()).eintraege.length === 2);
ok("E10 Tastatur bleibt im Vollbild", await page.evaluate(() => document.getElementById("view").inert && document.getElementById("tfVoll").contains(document.activeElement))); await tipp("#tfZu"); await page.waitForTimeout(600); await doppelt("#tfRunde"); ok("E11 Doppeltipp auf „Noch eine Runde“ bleibt beim Schüler", !!(await page.$("#view .tf-seite[data-sid]")) && (await page.evaluate(() => !document.getElementById("view").inert)));
await page.evaluate(() => { TF.sperreMs = 0; });
// ---- Größen, dunkel, langer Name
for (const [b, h] of [[320, 568], [360, 640], [412, 915], [740, 360], [568, 320], [820, 1180]]) {
  await neu(b, h, b !== 412); await oeffnen("s3"); const b197 = b !== 360 || /nicht die B197-Testfahrt/.test(await text("#view")), breit = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1); if (b === 412) await bild("d1-start-dunkel");
  await tipp("#tfStart"); for (const k of ["beo", "pos", "tem", "ver", "bed", "gut", "stop", "ver"]) await schild(k); const p1 = await passt(); await bild(`g-${b}x${h}-fahrt`); await vor(52); await tipp("#tfEnde"); const p2 = (await passt()).concat(await page.evaluate(() => { const s = document.querySelector(".tf-strasse").getBoundingClientRect(), n = document.querySelector(".tf-titel").getBoundingClientRect(), l = document.getElementById("tfStellen").getBoundingClientRect(), f = document.querySelector(".tf-fuss").getBoundingClientRect(), a = []; if (s.top < n.bottom - 1 && s.left < n.right) a.push("Straße liegt über dem Namen"); if (s.bottom > f.top + 1) a.push("Straße abgeschnitten"); if (innerHeight >= 568 && l.bottom > f.top + 1) a.push("Alle Stellen nicht zu sehen"); return a; })); await bild(`g-${b}x${h}-strasse`); await tipp("#tfStellen"); const p3 = await passt(); if (b === 320) await bild("g-320-stellen"); await tipp("#tfZu"); await tipp("#tfReif"); const p4 = await passt(); await page.evaluate(() => TF.zurueck()); await tipp("#tfZu");
  ok(`C ${b}×${h}: alles sichtbar, nichts abgeschnitten, Tippflächen ab 44`, b197 && breit && !p1.length && !p2.length && !p3.length && !p4.length, { b197, breit, p1, p2, p3, p4 });
}
ok("D keine JS-Fehler", jsFehler.length === 0, jsFehler);
await browser.close(); server.close(); console.log(`\n${gut} von ${gut + bad} Prüfpunkten grün`); process.exit(bad ? 1 : 0);
