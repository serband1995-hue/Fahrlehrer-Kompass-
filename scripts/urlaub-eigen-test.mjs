// Urlaub vom Büro in der EIGENEN Ansicht des Fahrlehrers (25.12.2026). Vorher sah ihn nur die Gesamtansicht der Leitung.
// Ohne Netz, mit Attrappe (sie wertet .eq() aus) und erfundenen Namen „Muster“:
//   E1 Tag, Woche und Monat zeigen den Urlaub · E2 nichts frei, keine Lücke, keine Kapazität · E3 zählt nie als UE oder Termin
//   E4 nie in DB.lessons, nie im Gerätespeicher-Stand, nie zurück in die Cloud · E5 eigener Urlaub: nichts doppelt (eigene und Gesamtansicht)
//   E6 gebuchte Stunde im Urlaub bleibt, neue Stunde warnt · E7 Antippen erklärt, kein Löschen · E8 fremder/ohne ID sperrt nicht
//   E9 ohne Netz bleibt er, gelöscht verschwindet er, anderes Konto sieht ihn nicht, Abmelden räumt auf
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/urlaub-eigen-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = process.env.APP_ROOT || join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try { const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const inhalt = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad)); res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(inhalt);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let rot = 0, gruen = 0;
async function pruefe(id, text, fn) {
  let r; try { r = await fn(); } catch (e) { r = ["Ausnahme: " + String(e.message || e).split("\n")[0]]; }
  if (!r.length) { gruen++; console.log(`ok  ${id} ${text}`); } else { rot++; console.log(`FEHLER  ${id} ${text}: ${r.join(" · ")}`); }
}
const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, timezoneId: "Europe/Berlin", locale: "de-DE", serviceWorkers: "block", deviceScaleFactor: process.env.BILDER ? 2 : 1 });
const page = await ctx.newPage(); page.setDefaultTimeout(5000);
const js = []; page.on("pageerror", (e) => js.push(e.message)); page.on("dialog", (d) => d.dismiss().catch(() => {}));
await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
await page.goto(basis + "index.html", { waitUntil: "load" });
await page.waitForTimeout(500);
const D = await page.evaluate(() => {
  for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
  const user = { id: "fl-anna", email: "anna@example.org" };
  window.__T = {}; window.__schreib = []; window.__kaputt = false;
  const baue = (tab) => { const f = []; let schreibt = null, einzeln = false;
    const q = new Proxy(function () {}, { get: (_t, k) => {
      if (k === "then") return (ok, nein) => { if (schreibt) { window.__schreib.push({ tab, was: schreibt }); return Promise.resolve({ data: [], error: null }).then(ok, nein); }
        if (window.__kaputt) return Promise.resolve({ data: null, error: { message: "Failed to fetch" } }).then(ok, nein);
        const z = (window.__T[tab] || []).filter((r) => f.every((g) => g(r))); return Promise.resolve({ data: einzeln ? z[0] || null : z, error: null }).then(ok, nein); };
      if (k === "eq") return (s, v) => { f.push((r) => !(s in r) || r[s] === v); return q; };
      if (k === "single" || k === "maybeSingle") return () => { einzeln = true; return q; };
      if (["insert", "upsert", "update", "delete"].includes(k)) return (w) => { schreibt = [k, JSON.parse(JSON.stringify(w || null))]; return q; };
      return () => q; } }); return q; };
  const supa = { from: baue, rpc: async () => ({ data: null, error: null }), auth: { getSession: async () => ({ data: { session: { user } }, error: null }), getUser: async () => ({ data: { user }, error: null }), signOut: async () => ({ error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    functions: { invoke: async () => ({ data: {}, error: null }) }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} };
  window.getSupa = () => supa;
  localStorage.clear(); localStorage.setItem(OWNER_KEY, user.id); _dbEigentuemer = user.id; ensureDB();
  DB.students = [{ id: "s1", name: "Max Muster", ausbildung: {} }]; DB.lessons = []; DB.exams = []; DB.termine = [];
  DB.workCfg = Object.assign({}, DB.workCfg, { blockMin: 90, vorMittag: { von: "08:00", bis: "12:30" }, nachMittag: { von: "13:00", bis: "17:30" }, theorieWoche: null, pausen: [], axis: { von: "08:00", bis: "20:00" } }); ensureDB();
  _authUser = user; _authProfile = { id: user.id, rolle: "fahrlehrer", fahrschule_id: "fs-muster", name: "Anna Muster" };
  let d = addDays(todayISO(), 8 - ((parseISO(todayISO()).getDay() + 6) % 7) + 7); while ([0, 1, 2].some((i) => isHoliday(addDays(d, i)))) d = addDays(d, 7);
  return { di: d, mi: addDays(d, 1), dofr: addDays(d, 2), heute: todayISO() }; // Dienstag bis Donnerstag in 1–2 Wochen
});
const U = (o = {}) => ({ id: "u1", fahrschule_id: "fs-muster", fahrlehrer_id: "fl-anna", mitarbeiter_name: "Anna Muster", von: D.di, bis: D.dofr, ...o });
const setze = (urlaub, lessons) => page.evaluate(async ({ u, l }) => { window.__T.fahrschule_urlaub = u; if (l) DB.lessons = l; try { closeSheet(); } catch (e) {} if (typeof ladeBueroUrlaub === "function") await ladeBueroUrlaub(); }, { u: urlaub, l: lessons });
const zeig = async (ansicht, tag) => { await page.evaluate(({ a, t }) => { _calView = a; _calDate = t; routeKalender(); }, { a: ansicht, t: tag }); await page.waitForTimeout(150); return page.evaluate(() => document.querySelector("#calBody").innerText); };
const stunde = (o = {}) => ({ id: "l1", sid: "s1", date: D.mi, von: "09:30", bis: "11:00", art: "fahrstunde", status: "geplant", ...o });
const ganzerTag = (date, o = {}) => ({ id: "b-" + date, sid: null, date, von: "00:00", bis: "23:59", art: "block", name: "Urlaub", blockTyp: "urlaub", blockGruppe: "g1", status: "geplant", ...o });

await pruefe("E0", "Gegenprobe ohne Urlaub: der Tag hat freie Zeiten", async () => { await setze([], []); return (await page.evaluate((t) => dayFreeSlots(t).length, D.mi)) > 0 ? [] : ["schon vorher nichts frei"]; });
await pruefe("E1", "Tag, Woche und Monat zeigen den Urlaub (erster, mittlerer, letzter Tag)", async () => {
  await setze([U()], []); const f = [];
  for (const t of [D.di, D.mi, D.dofr]) { const x = await zeig("tag", t); if (!/Urlaub/.test(x)) f.push("Tag " + t + " ohne Urlaub"); if (/\+ vergeben/.test(x)) f.push("Tag " + t + " bietet freie Zeit");
    const lage = await page.evaluate(() => { const b = document.querySelector('#calBody [data-evedit^="urlaub|"]'), g = document.querySelector("#calBody .ct-hour"); return b && g ? b.getBoundingClientRect().top - g.getBoundingClientRect().top : null; });
    if (lage === null || lage < -2) f.push("Tag " + t + ": Block ragt über den Kalenderkopf (" + lage + ")"); }
  if (process.env.BILDER) await page.screenshot({ path: join(process.env.BILDER, "urlaub-tag.png") });
  if (((await zeig("woche", D.mi)).match(/Urlaub/g) || []).length < 3) f.push("Woche zeigt nicht drei Urlaubstage");
  if (process.env.BILDER) await page.screenshot({ path: join(process.env.BILDER, "urlaub-woche.png") });
  await zeig("monat", D.mi); if (!(await page.evaluate((t) => !!document.querySelector(`[data-calday="${t}"] .cm-dot`), D.mi))) f.push("Monat ohne Punkt");
  return f; });
await pruefe("E2", "Nichts frei, keine Kapazität an Urlaubstagen; Tag danach wieder frei", async () => {
  const r = await page.evaluate(({ a, b }) => [dayFreeSlots(a).length, daySlotsVerfuegbar(a).length, dayFreeSlots(b).length], { a: D.mi, b: await page.evaluate((t) => { let d = addDays(t, 1); while (!daySlots(d).length || isHoliday(d)) d = addDays(d, 1); return d; }, D.dofr) });
  return r[0] === 0 && r[1] === 0 && r[2] > 0 ? [] : ["frei/verfügbar/danach: " + r.join("/")]; });
await pruefe("E3", "Zählt nie als UE, Verdienst oder Termin", async () => {
  const r = await page.evaluate(({ a, b }) => { const u = ueRange(a, b), c = countRange(a, b); return [u.total, u.fcCounted, dayUE(a, false), c.planned, c.plannedUE, nextLessonEvents(5).length]; }, { a: D.di, b: D.dofr });
  return r.every((x) => x === 0) ? [] : ["Zahlen: " + r.join("/")]; });
await pruefe("E4", "Nie in DB.lessons, im gespeicherten Stand oder zurück in die Cloud", async () => {
  await setze([U()], [stunde()]);
  await page.evaluate(async () => { _pullOk = true; _termineAbgerufen = true; window.__schreib = []; save(); await _syncTermineBridge(); try { await pushToCloud(); } catch (e) {} });
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => ({ les: DB.lessons.map((l) => l.id).join(), lokal: localStorage.getItem("serband-app-v1") || "", raus: JSON.stringify(window.__schreib) }));
  const f = []; if (r.les !== "l1") f.push("DB.lessons: " + r.les); if (/urlaub_/.test(r.lokal)) f.push("im Gerätestand"); if (/urlaub_|fahrschule_urlaub/.test(r.raus)) f.push("in die Cloud geschrieben"); return f; });
await pruefe("E5", "Eigener Urlaub am selben Tag: kein doppelter Eintrag (eigene Ansicht und Gesamtansicht)", async () => {
  await setze([U(), U({ id: "u9", von: D.mi, bis: D.mi })], [ganzerTag(D.di)]); const f = [];
  const r = await page.evaluate((T) => T.map((t) => dayEvents(t).filter((e) => e.art === "block").length), [D.di, D.mi, D.dofr]);
  if (r.join() !== "1,1,1") f.push("eigene Ansicht: " + r.join());
  const g = await page.evaluate(async ({ di, mi, dofr }) => { const alt = { s: DB.students, l: DB.lessons, x: DB.exams };
    Object.assign(window.__T, { fahrschulen: [{ id: "fs-muster", name: "Fahrschule Muster" }], profiles: [{ id: "fl-anna", name: "Anna Muster", rolle: "fahrlehrer", fahrschule_id: "fs-muster", aktiv: true }],
      kalender_termine: [{ id: "b1", fahrschule_id: "fs-muster", fahrlehrer_id: "fl-anna", datum: di, von: "00:00", bis: "23:59", art: "block", status: "geplant", geloescht: false, payload: { name: "Urlaub", blockTyp: "urlaub" } }] });
    await _fsLoadAggData("fs-muster"); const n = [di, mi, dofr].map((t) => dayEvents(t).filter((e) => e.art === "block").length);
    // Leitung löscht die eigene Sperre: der Büro-Urlaub muss sofort sichtbar sein, nach „Rückgängig“ wieder nur einmal
    const weg = DB.lessons.find((l) => l.id === "b1"); DB.lessons = DB.lessons.filter((l) => l !== weg); routeKalender("tag", di); n.push(dayEvents(di).filter((e) => e.art === "block").length);
    DB.lessons.push(weg); routeKalender("tag", di); n.push(dayEvents(di).filter((e) => e.art === "block").length);
    document.getElementById("fsCalTiles")?.remove(); _fsAgg = null; _fsBaseline = null; DB.students = alt.s; DB.lessons = alt.l; DB.exams = alt.x; window.__T.kalender_termine = []; return n; }, D);
  if (g.join() !== "1,1,1,1,1") f.push("Gesamtansicht: " + g.join()); return f; });
await pruefe("E6", "Gebuchte Stunde im Urlaub bleibt sichtbar mit Warnzeichen, neue Stunde fragt nach", async () => {
  await setze([U()], [stunde()]); const f = []; const x = await zeig("tag", D.mi);
  if (!/Max/.test(x)) f.push("Stunde fehlt"); if (!/⚠/.test(x)) f.push("kein Warnzeichen"); if (!/Urlaub, ganzer Tag gesperrt/.test(x)) f.push("Urlaub steht nicht oben");
  if (process.env.BILDER) await page.screenshot({ path: join(process.env.BILDER, "urlaub-stunde.png") });
  const k = await page.evaluate((t) => _kfFinde([{ date: t, von: "13:00", bis: "14:30", art: "fahrstunde", sid: "s1" }]).map((y) => _kfName(y.t)), D.di);
  if (k.join() !== "Urlaub") f.push("Rückfrage: " + (k.join() || "keine"));
  if ((await page.evaluate(() => DB.lessons.map((l) => l.id + l.status).join())) !== "l1geplant") f.push("Stunde verändert"); return f; });
await pruefe("E7", "Antippen erklärt den Urlaub, ohne Löschen oder Bearbeiten", async () => {
  await setze([U()], []); await zeig("tag", D.mi); await page.click('#calBody [data-evedit^="urlaub|"]'); await page.waitForTimeout(250);
  if (process.env.BILDER) await page.screenshot({ path: join(process.env.BILDER, "urlaub-blatt.png") });
  const t = await page.evaluate(() => document.getElementById("sheet").innerText); await page.evaluate(() => closeSheet());
  return /Urlaub/.test(t) && /Büro/.test(t) && !/löschen$|bearbeiten/im.test(t) ? [] : ["Blatt: " + t.replace(/\s+/g, " ")]; });
await pruefe("E8", "Urlaub eines Kollegen, ohne ID oder einer anderen Fahrschule sperrt nicht", async () => {
  await setze([U({ fahrlehrer_id: "fl-ben" }), U({ id: "u2", fahrlehrer_id: null }), U({ id: "u3", fahrschule_id: "fs-andere" })], []);
  return (await page.evaluate((t) => dayFreeSlots(t).length, D.mi)) > 0 ? [] : ["gesperrt"]; });
await pruefe("E9", "Ohne Netz bleibt der Urlaub, gelöscht verschwindet er, anderes Konto sieht ihn nicht, Abmelden räumt auf", async () => {
  const f = [], frei = () => page.evaluate((t) => dayFreeSlots(t).length, D.mi);
  await setze([U()], []); await page.evaluate(async () => { window.__kaputt = true; await ladeBueroUrlaub(); window.__kaputt = false; });
  if (await frei()) f.push("bei Netzfehler verschwunden");
  await page.evaluate(() => { _bueroUrlaub = null; }); if (await frei()) f.push("nach Neustart ohne Netz verschwunden");
  const andere = await page.evaluate((t) => { const u = _authUser; _authUser = { id: "fl-ben" }; const n = dayFreeSlots(t).length; _authUser = u; return n; }, D.mi); if (!andere) f.push("anderes Konto sieht fremden Urlaub");
  await setze([]); if (!(await frei())) f.push("gelöschter Urlaub sperrt weiter");
  await setze([U()]); if (!(await page.evaluate(() => { const da = localStorage.getItem("kompass-buero-urlaub-v1") !== null; _lokaleNutzerdatenLoeschen(); return da && localStorage.getItem("kompass-buero-urlaub-v1") === null; }))) f.push("Abmelden lässt den Urlaub auf dem Gerät");
  return f; });
await pruefe("E11", "Urlaub kommt an, während ein Fenster offen ist: nach dem Schließen zeichnet der Kalender neu", async () => {
  await setze([], []); await zeig("tag", D.mi);
  await page.evaluate(async (u) => { openSheet("<p>offen</p>"); window.__T.fahrschule_urlaub = [u]; await ladeBueroUrlaub(); }, U());
  const vorher = await page.evaluate(() => /Urlaub/.test(document.querySelector("#calBody").innerText)); await page.evaluate(() => closeSheet()); await page.waitForTimeout(1500);
  const nachher = await page.evaluate(() => /Urlaub/.test(document.querySelector("#calBody").innerText)); return !vorher && nachher ? [] : ["vorher/nachher: " + vorher + "/" + nachher]; });
await pruefe("E10", "keine JS-Fehler", async () => js);
await browser.close(); server.close();
console.log(rot ? `\n${rot} FEHLER, ${gruen} ok` : `\nAlles grün (${gruen} Fälle)`);
process.exit(rot ? 1 : 0);
