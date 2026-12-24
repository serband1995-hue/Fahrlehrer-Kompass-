// Fahrcheck-Bedienung (Werkstatt 10.12.2026): Plus und „45“ im Ausbildungsplan, Zeile „Übrige Fahrchecks“ in der Akte,
// Klasse mit Ändern-Knopf, Paket im Formular, Blatt mit Nachkauf/Korrektur, bewusste Bestätigung bei 0.
// Nur erfundene Testdaten, keine Datenbank (alle Fremdanfragen blockiert, getSupa() ist eine Attrappe).
// Aufruf: NODE_PATH=$(npm root -g) node scripts/fahrcheck-ui-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

let ok = 0, fehl = 0;
const pruefe = async (id, text, fn) => {
  let r; try { r = await fn(); } catch (e) { r = "Ausnahme: " + String(e.message || e).split("\n")[0]; }
  if (r === undefined || r === true) { ok++; console.log(`ok  ${id} ${text}`); } else { fehl++; console.log(`FEHLER  ${id} ${text}: ${r}`); }
};
const gleich = (ist, soll) => (ist === soll ? true : `ist ${JSON.stringify(ist)}, soll ${JSON.stringify(soll)}`);

async function seite(width, height, antwortJa) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: width < 700, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await ctx.newPage();
  const jsFehler = [];
  page.on("pageerror", (e) => jsFehler.push(e.message));
  page.on("dialog", (d) => (antwortJa.wert ? d.accept() : d.dismiss()).catch(() => {}));
  await page.clock.setFixedTime(new Date("2026-12-10T10:30:00+01:00"));
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  await page.goto(basis + "index.html", { waitUntil: "load", timeout: 15000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    const leer = async () => ({ data: [], error: null });
    const q = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? undefined : k === "single" || k === "maybeSingle" ? leer : () => q), apply: () => q });
    window.getSupa = () => ({ from: () => q, rpc: leer, auth: { getUser: leer, getSession: leer }, functions: { invoke: leer } });
    try { localStorage.setItem("serband-akte-klapp", JSON.stringify({ ausbildung: 1, empfehlungen: 1, daten: 1 })); } catch (e) {}
  });
  return { ctx, page, jsFehler };
}
async function schueler(page, konto) {
  await page.evaluate((konto) => {
    try { closeSheet(); } catch (e) {}
    ensureAusbildungsplaene(); ensureDB();
    const c = DB.ausbildungsplaene.find((p) => p.standard) || DB.ausbildungsplaene[0];
    const s = { id: "t1", name: "Testschüler Eins", form: "B", created: Date.now(), plan: newPlan(), planId: c.id, planSnapshot: JSON.parse(JSON.stringify(c.stufen)), telefon: "0151 0000000" };
    if (konto) s.fcKonto = konto;
    ensure(s); DB.students = [s]; DB.lessons = []; DB.exams = []; _navStack = [];
    localStorage.setItem("serband-backup-stamp", String(Date.now()));
    routeDetail("t1");
  }, konto);
  await page.waitForTimeout(300);
}
const zahl = (page) => page.evaluate(() => { const b = document.querySelector(".fc-zeile .fcz-z b"); return b ? b.textContent : null; });
const kaestchen = (page) => page.evaluate(() => document.querySelectorAll("#stdGrid .std[data-std]").length);
const zumPlan = async (page) => { await page.evaluate(() => { routePlan("t1"); const a = document.querySelector('[data-acc="fahrstunden"]'); if (a && !a.classList.contains("open")) a.querySelector(".acc-h").click(); }); await page.waitForTimeout(250); };

const ja = { wert: false };
for (const [w, h] of [[360, 740], [412, 915], [768, 1024], [1280, 800]]) {
  const { ctx, page, jsFehler } = await seite(w, h, ja);
  const P = `${w}px`;
  await schueler(page, { p: { art: "paket", anzahl: 40, name: "Boost-Paket B", am: "2026-12-10T09:00:00Z" } });
  await pruefe(P + " A1", "Akte zeigt Paket und 40 übrig", async () => {
    const t = await page.evaluate(() => document.querySelector(".fc-zeile")?.textContent.replace(/\s+/g, " ").trim());
    return /Boost-Paket B/.test(t || "") && /Übrige Fahrchecks: 40/.test(t) ? true : t;
  });
  await pruefe(P + " A2", "Klasse als Text mit Ändern, Auswahl erst nach Tippen", async () => {
    const r = await page.evaluate(() => ({ t: document.querySelector(".klasse-zeile")?.textContent.trim(), hid: document.getElementById("dashFormPills")?.hidden }));
    if (!/Klasse B/.test(r.t || "") || r.hid !== true) return JSON.stringify(r);
    await page.click("#klasseAendernBtn"); return gleich(await page.evaluate(() => document.getElementById("dashFormPills").hidden), false);
  });
  await pruefe(P + " A3", "Klassenwechsel ändert die Fahrchecks nicht", async () => {
    await page.evaluate(() => { const b = [...document.querySelectorAll("#dashFormPills .pill")].find((x) => x.dataset.form !== "B"); b && b.click(); });
    await page.waitForTimeout(250); return gleich(await zahl(page), "40");
  });
  await zumPlan(page);
  await pruefe(P + " B1", "Plan: keine 30 leeren Kästchen, nur Plus", async () => gleich(await page.evaluate(() => [document.querySelectorAll("#stdGrid .std").length, !!document.getElementById("stdPlus")].join()), "1,true"));
  await pruefe(P + " B2", "Plus = 90 Min. → 38", async () => { await page.click("#stdPlus"); await page.waitForTimeout(150); return gleich(await zahl(page), "38"); });
  await pruefe(P + " B3", "Doppeltipp auf Plus legt nur eine Stunde an", async () => {
    await page.waitForTimeout(800); await page.click("#stdPlus"); await page.click("#stdPlus", { delay: 0 }).catch(() => {});
    await page.waitForTimeout(150); return gleich([await kaestchen(page), await zahl(page)].join(), "2,36");
  });
  await pruefe(P + " B4", "„45“ → 1 statt 2 (→ 37), Datum steht im Kästchen", async () => {
    await page.click("#stdGrid .std[data-std] .kurz >> nth=1"); await page.waitForTimeout(150);
    const d = await page.evaluate(() => document.querySelectorAll("#stdGrid .std[data-std] .d")[1].textContent);
    return d === "10.12.26" ? gleich(await zahl(page), "37") : "Datum " + d;
  });
  await pruefe(P + " B5", "Datum ändern behält „45“", async () => {
    await page.evaluate(() => { const n = document.querySelectorAll("#stdGrid .std[data-std]")[1].dataset.std; _cal = { sid: "t1", kind: "std", n, grp: null, idx: null };
      const i = document.getElementById("calPick"); i.value = "2026-12-08"; i.dispatchEvent(new Event("change")); });
    await page.waitForTimeout(150);
    return gleich(await page.evaluate(() => { const s = DB.students[0]; const k = _stdSchluessel(s.plan)[1]; return s.plan.stunden[k].min + "|" + s.plan.stunden[k].iso; }), "45|2026-12-08");
  });
  await pruefe(P + " B6", "Sonderfahrt-Kästchen = −1 (→ 36)", async () => {
    await page.evaluate(() => { const a = document.querySelector('[data-acc="sonderfahrten"]'); if (!a.classList.contains("open")) a.querySelector(".acc-h").click(); });
    await page.waitForTimeout(200); await page.click('[data-sgrid="ueberland"] .std >> nth=0'); await page.waitForTimeout(150); return gleich(await zahl(page), "36");
  });
  await pruefe(P + " B7", "Löschen schreibt gut, Rückgängig zieht wieder ab", async () => {
    await page.click("#stdGrid .std[data-std] >> nth=0", { position: { x: 30, y: 40 } }); await page.waitForTimeout(150);
    const nach = await zahl(page);
    await page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => /Rückgängig/i.test(x.textContent) && x.offsetParent); b && b.click(); });
    await page.waitForTimeout(200); return gleich(nach + "|" + (await zahl(page)), "38|36");
  });
  await pruefe(P + " B6b", "Sonderfahrt über das Kalender-Symbol: Zahl sofort richtig (90 Min. = 2 Kästchen)", async () => {
    const vor = Number(await zahl(page));
    await page.evaluate(() => { openSonderKalenderSheet("t1", "autobahn", 0); });
    await page.waitForTimeout(250);
    await page.evaluate(() => { document.getElementById("sfkDate").value = "2026-12-12"; document.getElementById("sfkTime").value = "10:00"; document.getElementById("sfkSave").click(); });
    await page.waitForTimeout(300);
    const belegt = await page.evaluate(() => DB.students[0].plan.sonder.autobahn.filter((o) => o && o.iso).length);
    return gleich(Number(await zahl(page)), vor - belegt);
  });
  await pruefe(P + " B6c", "danach Plan-Zahl = Rechnung", async () => gleich(await zahl(page), String(await page.evaluate(() => _fcTopfFuer(DB.students[0]).uebrig))));
  await page.evaluate(() => { const s = DB.students[0]; s.plan.sonder.autobahn = []; DB.lessons = DB.lessons.filter((l) => l.art !== "sonder" || l.date !== "2026-12-12"); buildSonder(s); refreshPlanRing(s); });
  await pruefe(P + " B8", "Plus passt in die Breite (keine waagrechte Scrollleiste)", async () => gleich(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true));
  // Bestand 0 und darunter
  await schueler(page, { p: { art: "paket", anzahl: 2, name: "Klein", am: "2026-12-10T09:00:00Z" } });
  await zumPlan(page);
  await pruefe(P + " C1", "Genau aufgebraucht: 0 bleibt sichtbar, rot", async () => {
    await page.click("#stdPlus"); await page.waitForTimeout(150);
    return gleich(await page.evaluate(() => { const e = document.querySelector(".fc-zeile"); return e.querySelector(".fcz-z b").textContent + "|" + e.classList.contains("leer"); }), "0|true");
  });
  await pruefe(P + " C2", "Bei 0: ohne Bestätigung keine neue Stunde", async () => {
    ja.wert = false; await page.waitForTimeout(800); await page.click("#stdPlus"); await page.waitForTimeout(150);
    return gleich((await kaestchen(page)) + "|" + (await zahl(page)), "1|0");
  });
  await pruefe(P + " C2b", "Bei 0: Sonderfahrt übers Kalender-Symbol nur mit Bestätigung", async () => {
    ja.wert = false;
    await page.evaluate(() => { openSonderKalenderSheet("t1", "nacht", 0); });
    await page.waitForTimeout(250);
    await page.evaluate(() => { document.getElementById("sfkDate").value = "2026-12-12"; document.getElementById("sfkTime").value = "18:00"; document.getElementById("sfkSave").click(); });
    await page.waitForTimeout(250);
    const r = await page.evaluate(() => DB.students[0].plan.sonder.nacht.filter((o) => o && o.iso).length);
    await page.evaluate(() => { try { closeSheet(); } catch (e) {} });
    return gleich(r, 0);
  });
  await pruefe(P + " D0", "Eingabefelder im Blatt mindestens 44 px", async () => {
    await page.evaluate(() => { _fcBlatt("t1"); }); await page.waitForTimeout(250);
    await page.click('[data-fcb="korrektur"]');
    const h = await page.evaluate(() => Math.round(document.getElementById("fcbKorrG").getBoundingClientRect().height));
    await page.evaluate(() => { try { closeSheet(); } catch (e) {} }); await page.waitForTimeout(200);
    return h >= 44 ? true : "Höhe " + h;
  });
  await pruefe(P + " C3", "Mit Bestätigung: −2 und Hinweis „mehr verbraucht als gekauft“", async () => {
    ja.wert = true; await page.waitForTimeout(800); await page.click("#stdPlus"); await page.waitForTimeout(150); ja.wert = false;
    const t = await page.evaluate(() => document.querySelector(".fc-zeile").textContent);
    return /−2/.test(t) && /mehr verbraucht als gekauft/.test(t) ? true : t.replace(/\s+/g, " ");
  });
  // Nicht erschienen oder zu spät abgesagt (🗣 Serband 23.12.2026): der Schüler gibt Fahrchecks ab, sie gehen vom Paket weg
  const termin = (l) => page.evaluate((l) => { DB.lessons = DB.lessons.filter((x) => x.id !== "ns"); DB.lessons.push(Object.assign({ id: "ns", sid: "t1", art: "fahrstunde", date: "2026-12-09", von: "10:00", bis: "11:30", status: "geplant" }, l)); openNoshowChoice("ns", () => routeDetail("t1")); }, l || {}).then(() => page.waitForTimeout(250));
  const knoepfe = () => page.evaluate(() => ["ns1", "ns2", "ns0"].map((i) => (document.getElementById(i)?.textContent || "–").replace(/, .*/, "").trim()).join("|"));
  const waehle = async (id) => { await page.click("#" + id); await page.waitForTimeout(300); };
  await schueler(page, { p: { art: "paket", anzahl: 10, name: "Boost-Paket B", am: "2026-12-08T09:00:00Z" } });
  await pruefe(P + " N1", "90 Min.: 1 Fahrcheck, 2 Fahrchecks oder kulant; 2 gewählt → 10 wird 8", async () => {
    await termin(); const k = await knoepfe(), breit = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1); await waehle("ns2");
    return gleich([k, breit, await zahl(page), await page.evaluate(() => DB.lessons.find((l) => l.id === "ns").noshow)].join(" "), "1 Fahrcheck|2 Fahrchecks|Nichts berechnen (kulant) true 8 2");
  });
  await pruefe(P + " N2", "umentschieden: 1 Fahrcheck → 9, kulant → 10 (gerechnet, nie doppelt)", async () => {
    await termin({ status: "nicht erschienen", noshow: "2" }); await waehle("ns1"); const a = await zahl(page);
    await termin({ status: "nicht erschienen", noshow: "1" }); await waehle("ns0"); return gleich(a + "|" + (await zahl(page)), "9|10");
  });
  await pruefe(P + " N3", "45 Min.: nur ein Knopf „1 Fahrcheck“; Blatt nennt die Zeile", async () => {
    await termin({ bis: "10:45" }); const k = await knoepfe(); await waehle("ns2"); const n = await zahl(page);
    const blatt = await page.evaluate(() => { const d = document.createElement("div"); d.innerHTML = _fcStandHTML(DB.students[0]); return d.textContent.replace(/\s+/g, " "); });
    return gleich([k, n, /Nicht erschienen oder zu spät abgesagt ?1/.test(blatt)].join(" "), "–|1 Fahrcheck|Nichts berechnen (kulant) 9 true");
  });
  await pruefe(P + " N4", "Sonderfahrt mit 2 Kästchen, dann nicht erschienen: Kästchen frei, trotzdem nur 2 Fahrchecks weg", async () => {
    await schueler(page, { p: { art: "paket", anzahl: 10, name: "Boost-Paket B", am: "2026-12-08T09:00:00Z" } });
    await page.evaluate(() => { openSonderKalenderSheet("t1", "autobahn", 0); }); await page.waitForTimeout(250);
    await page.evaluate(() => { document.getElementById("sfkDate").value = "2026-12-09"; document.getElementById("sfkTime").value = "10:00"; document.getElementById("sfkSave").click(); }); await page.waitForTimeout(300);
    const vor = await page.evaluate(() => _fcTopfFuer(DB.students[0]).uebrig);
    await page.evaluate(() => { openNoshowChoice(DB.lessons.find((l) => l.art === "sonder").id, () => routeDetail("t1")); }); await page.waitForTimeout(250); await waehle("ns2");
    const nach = await page.evaluate(() => ({ u: _fcTopfFuer(DB.students[0]).uebrig, k: DB.students[0].plan.sonder.autobahn.filter((o) => o && o.iso).length }));
    return gleich([vor, nach.u, nach.k].join("|"), "8|8|0");
  });
  await pruefe(P + " N5", "Gesamtansicht (Leitung): Kästchen bleiben dort belegt, trotzdem nur 2 Fahrchecks weg", async () => {
    await schueler(page, { p: { art: "paket", anzahl: 10, name: "Boost-Paket B", am: "2026-12-08T09:00:00Z" } });
    await page.evaluate(() => { openSonderKalenderSheet("t1", "autobahn", 0); }); await page.waitForTimeout(250);
    await page.evaluate(() => { document.getElementById("sfkDate").value = "2026-12-09"; document.getElementById("sfkTime").value = "10:00"; document.getElementById("sfkSave").click(); }); await page.waitForTimeout(300);
    const r = await page.evaluate(() => { const alt = _fsAgg, l = DB.lessons.find((x) => x.art === "sonder"); _fsAgg = { fahrschuleId: "fs-test" }; // ohne save(): dort gleicht die Gesamtansicht bewusst nicht ab
      l.status = "nicht erschienen"; l.noshow = "2"; const t = _fcTopfFuer(DB.students[0]), k = DB.students[0].plan.sonder.autobahn.filter((o) => o && o.iso).length; _fsAgg = alt; return [k, t.uebrig, t.sonder, t.ausfall].join("|"); });
    return gleich(r, "2|8|0|2");
  });
  await pruefe(P + " N6", "vor dem Terminende und für morgen (zu spät abgesagt): sofort abgezogen", async () => {
    await schueler(page, { p: { art: "paket", anzahl: 10, name: "Boost-Paket B", am: "2026-12-08T09:00:00Z" } });
    await termin({ date: "2026-12-10" }); await waehle("ns2"); const a = await zahl(page); await termin({ date: "2026-12-11" }); await waehle("ns1"); return gleich(a + "|" + (await zahl(page)), "8|9");
  });
  await pruefe(P + " N7", "Zeit verschenkt (45 von 90): Knopf nennt 1 Fahrcheck; Hinweis, wenn der Tag schon im Plan steht", async () => {
    await page.evaluate(() => { DB.students[0].plan.stunden[1] = { d: "09.12.26", iso: "2026-12-09" }; });
    await termin({ tatsaechlicheDauer: 45 }); const k = await knoepfe(), h = await page.evaluate(() => /schon eine Fahrstunde/.test(document.querySelector(".es-actions").parentElement.textContent)); await waehle("ns0");
    await termin({ date: "2026-12-08" }); const h2 = await page.evaluate(() => /schon eine Fahrstunde/.test(document.querySelector(".es-actions").parentElement.textContent)); await waehle("ns0");
    return gleich([k, h, h2].join(" "), "–|1 Fahrcheck|Nichts berechnen (kulant) true false");
  });
  // Verschieben nach einem Ausfall: neuer Termin, der Ausfall bleibt am alten Tag (nie „nicht erschienen“ am neuen Tag, nie doppelt berechnet)
  const verschiebe = async (l, date, von) => { await page.evaluate((l) => { DB.lessons = [Object.assign({ id: "ns", sid: "t1", art: "fahrstunde", date: "2026-12-10", von: "14:00", bis: "15:30", status: "nicht erschienen", noshow: "2" }, l)]; openEventEdit("ns"); }, l || {}); await page.waitForTimeout(250);
    await page.evaluate(([d, v]) => { document.getElementById("esDate").value = d; if (v) document.getElementById("esTime").value = v; document.getElementById("esSave").click(); }, [date, von]); await page.waitForTimeout(350);
    return page.evaluate(() => DB.lessons.map((x) => [x.date, x.von, x.bis, x.status, x.noshow || "-"].join(" ")).join(" | ") + " → " + _fcTopfFuer(DB.students[0]).uebrig); };
  await schueler(page, { p: { art: "paket", anzahl: 10, name: "Boost-Paket B", am: "2026-12-08T09:00:00Z" } });
  await pruefe(P + " V1", "Ausfall auf morgen verschoben: alter bleibt berechnet, neuer ist geplant, 2 Fahrchecks weg", async () => gleich(await verschiebe({}, "2026-12-11"), "2026-12-10 14:00 15:30 nicht erschienen 2 | 2026-12-11 14:00 15:30 geplant - → 8"));
  await pruefe(P + " V2", "gleicher Tag, spätere Uhrzeit: ebenso; abgebrochen: ebenso, kostet nichts", async () => gleich((await verschiebe({}, "2026-12-10", "17:00")) + " ; " + (await verschiebe({ status: "abgebrochen", noshow: undefined }, "2026-12-12")), "2026-12-10 14:00 15:30 nicht erschienen 2 | 2026-12-10 17:00 18:30 geplant - → 8 ; 2026-12-10 14:00 15:30 abgebrochen - | 2026-12-12 14:00 15:30 geplant - → 10"));
  await pruefe(P + " V3", "falsche Uhrzeit in der Vergangenheit berichtigt und normaler Termin verschoben: kein zweiter Termin", async () => gleich((await verschiebe({ date: "2026-12-08" }, "2026-12-09")) + " ; " + (await verschiebe({ status: "geplant", noshow: undefined }, "2026-12-11")), "2026-12-09 14:00 15:30 nicht erschienen 2 → 8 ; 2026-12-11 14:00 15:30 geplant - → 10"));
  await pruefe(P + " V4", "Sonderfahrt: neuer Termin, danach Kästchen wählbar; nur eine Notiz geändert: kein neuer Termin", async () => {
    await verschiebe({ art: "sonder", srcSonder: "t1:autobahn:0", srcSonderMin: 90 }, "2026-12-11");
    const auswahl = await page.evaluate(() => !!document.querySelector('.sf-opt[data-grp="autobahn"][data-idx="0"]:not([disabled])')); await page.click('.sf-opt[data-grp="autobahn"][data-idx="0"]'); await page.waitForTimeout(300);
    const r = await page.evaluate(() => { const n = DB.lessons.find((x) => x.id !== "ns"); return [DB.lessons.length, n.status, n.srcSonder, DB.students[0].plan.sonder.autobahn.filter((o) => o && o.tid === n.id).length, _fcTopfFuer(DB.students[0]).uebrig].join(" "); });
    const notiz = await verschiebe({ note: "x" }, "2026-12-10");
    return gleich([auswahl, r, notiz].join(" ; "), "true ; 2 geplant t1:autobahn:0 2 6 ; 2026-12-10 14:00 15:30 nicht erschienen 2 → 6");
  });
  await pruefe(P + " V5", "Zahlung ausstehend: auch am gleichen Tag kein neuer Termin (die Datenbank lehnte ihn ab)", async () => {
    const alt = await page.evaluate(() => { const a = _schuelerFristen; _schuelerFristen = Object.assign({}, a, { t1: { zahlung_gesperrt_seit: "2026-12-01" } }); return JSON.stringify(a || {}); });
    const r = await verschiebe({}, "2026-12-10", "17:00"); await page.evaluate((a) => { _schuelerFristen = JSON.parse(a); }, alt); return gleich(/geplant/.test(r) || !/nicht erschienen/.test(r) ? r : "gesperrt", "gesperrt");
  });
  await pruefe(P + " V6", "Doppeltipp auf Speichern: ein neuer Termin, keine Frage; Lkw-Klasse bleibt", async () => {
    await page.evaluate(() => { DB.lessons = [{ id: "ns", sid: "t1", art: "fahrstunde", date: "2026-12-10", von: "14:00", bis: "15:30", status: "nicht erschienen", noshow: "2", lkwKlasse: "CE" }]; openEventEdit("ns"); }); await page.waitForTimeout(250);
    const r = await page.evaluate(() => { document.getElementById("esDate").value = "2026-12-11"; const b = document.getElementById("esSave"); b.click(); b.click(); const n = DB.lessons.filter((x) => x.id !== "ns"); return [n.length, n[0].lkwKlasse, !!document.getElementById("kfJa")].join(" "); });
    return gleich(r, "1 CE false");
  });
  await page.evaluate(() => { try { closeSheet(); } catch (e) {} });
  // Blatt: Korrektur und weiteres Paket
  await schueler(page, { p: { art: "paket", anzahl: 40, name: "Boost-Paket B", am: "2026-12-10T09:00:00Z" } });
  await page.evaluate(() => { const s = DB.students[0]; for (let i = 1; i <= 6; i++) s.plan.stunden[i] = { d: "01.12.26", iso: "2026-12-01" }; routeDetail("t1"); });
  await page.waitForTimeout(250);
  await pruefe(P + " D1", "Korrektur 28 → 30 mit Grund", async () => {
    await page.click(".fc-zeile"); await page.waitForTimeout(300);
    await page.click('[data-fcb="korrektur"]'); await page.fill("#fcbKorrN", "30");
    await page.click("#fcbKorrOk"); await page.waitForTimeout(100);
    const ohne = await zahl(page);
    await page.fill("#fcbKorrG", "Test-Grund"); await page.click("#fcbKorrOk"); await page.waitForTimeout(200);
    return gleich(ohne + "|" + (await zahl(page)), "28|30");
  });
  await pruefe(P + " D2", "Weiteres Paket +10, Verlauf zeigt alle Einträge", async () => {
    await page.click('[data-fcb="nachkauf"]'); await page.fill("#fcbNachN", "10"); await page.click("#fcbNachOk"); await page.waitForTimeout(100);
    await page.click("#fcbNachOk").catch(() => {}); await page.waitForTimeout(200); // Doppeltipp: Formular ist zu, nichts doppelt
    const n = await page.evaluate(() => Object.keys(DB.students[0].fcKonto).length);
    return gleich((await zahl(page)) + "|" + n, "40|3");
  });
  // Formular: Paket wählen beim Anlegen
  await pruefe(P + " E1", "Neuer Schüler mit eigenem Paket (22) zeigt 22", async () => {
    await page.evaluate(() => { closeSheet(); DB.students = []; routeSchuelerForm(); }); await page.waitForTimeout(300);
    await page.fill("#f_name", "Testschüler Zwei");
    await page.selectOption("#f_fcPaket", "eigen"); await page.fill("#f_fcName", "Boost-Paket B"); await page.fill("#f_fcAnzahl", "22");
    await page.click("#saveBtn"); await page.waitForTimeout(400);
    await page.evaluate(() => { try { closeSheet(); } catch (e) {} });
    return gleich(await zahl(page), "22");
  });
  await pruefe(P + " E1b", "Bearbeiten ohne Änderung behält ein Paket, dessen Vorlage nicht geladen ist", async () => {
    await page.evaluate(() => { const s = DB.students[0]; s.fcKonto = { p: { art: "paket", anzahl: 22, name: "Vorlage weg", vorlage_id: "unbekannt", am: "2026-12-10T09:00:00Z" } }; routeSchuelerForm(s.id); });
    await page.waitForTimeout(300); await page.click("#saveBtn"); await page.waitForTimeout(300);
    return gleich(await page.evaluate(() => Object.keys(DB.students[0].fcKonto).length + "|" + (document.querySelector(".fc-zeile .fcz-z b") || {}).textContent), "1|22");
  });
  await pruefe(P + " E2", "Ohne Paket: keine Zeile, kein Platzhalter", async () => {
    await page.evaluate(() => { const s = DB.students[0]; delete s.fcKonto; routeDetail(s.id); }); await page.waitForTimeout(200);
    return gleich(await page.evaluate(() => document.querySelectorAll(".fc-zeile").length), 0);
  });
  await pruefe(P + " Z", "keine JS-Fehler", async () => (jsFehler.length ? jsFehler.slice(0, 3).join(" | ") : true));
  if (w === 412 && process.env.SHOT_DIR) await page.evaluate(() => { const s = DB.students[0]; s.fcKonto = { p: { art: "paket", anzahl: 22, name: "Boost-Paket B", am: "2026-12-10T09:00:00Z" } }; for (let i = 1; i <= 9; i++) s.plan.stunden[i] = { d: "01.12.26", iso: "2026-12-01" }; s.plan.stunden[3].min = 45; routeDetail(s.id); }).then(() => page.waitForTimeout(300)).then(() => page.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + "/fc-akte-412.png" : "/dev/null" }))
    .then(() => page.evaluate(() => { routePlan(DB.students[0].id); const a = document.querySelector('[data-acc="fahrstunden"]'); if (!a.classList.contains("open")) a.querySelector(".acc-h").click(); }))
    .then(() => page.waitForTimeout(300)).then(() => page.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + "/fc-plan-412.png" : "/dev/null", fullPage: false }));
  await ctx.close();
}
await browser.close(); server.close();
console.log(fehl ? `✗ ${fehl} Fehler, ${ok} ok` : `✓ Fahrcheck-Bedienung: ${ok} Prüfungen ok`);
process.exit(fehl ? 1 : 0);
