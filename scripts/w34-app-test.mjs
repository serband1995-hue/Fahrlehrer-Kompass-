// W34 Fahrzeuge für alle (🗣 Serband 29.11.2026), Teil B: eigene Fahrlehrer-Ansicht.
// Geprüft (Attrappe statt Datenbank, erfundene Namen, kein Netz):
//   F1 Filter „Fahrzeug“ zeigt ALLE aktiven Autos der Fahrschule (auch fremde) + die eigene Liste; „Fahrlehrer“: Nur ich + alle Kollegen
//   F2 Auto gewählt: fremder Termin als grauer Block „belegt · Auto · Vorname“, ohne Schülernamen, nicht bearbeitbar
//   F3 Kollege gewählt: dessen Termine als graue Blöcke (Tag und Woche)
//   F4 Fremde Blöcke landen nie in DB.lessons, nie im Gerätespeicher, nie in Schreibaufrufen; zählen nicht in UE/Zähler
//   F5 Funktion fehlt (alte Datenbank): kein JS-Fehler, Kalender wie heute, Filter zeigt die eigene Liste
//   F6 Auto-Fenster beim Termin vergeben: „belegt von <Vorname>“ als Hinweis (nicht gesperrt)
//   F7 360 px: nichts läuft seitlich über; quer ebenso
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/w34-app-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" });
    res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

let fehlerZahl = 0, okZahl = 0;
async function pruefe(id, text, fn) {
  let r;
  try { r = await fn(); } catch (e) { r = "Test-Ausnahme: " + String(e.message || e).split("\n")[0]; }
  if (r === undefined || r === null || r === true || (Array.isArray(r) && !r.length)) { okZahl++; console.log(`ok  ${id} ${text}`); return; }
  fehlerZahl++;
  console.log(`FEHLER  ${id} ${text}: ${Array.isArray(r) ? r.join(" · ") : r}`);
}
const warte = (page, ms = 300) => page.waitForTimeout(ms);
const FS = "fs-muster";
const GEHEIM = "Geheim Schuelername";

// modus: "neu" (Funktionen da) | "alt" (Funktionen fehlen: PGRST202)
async function starteApp(page, modus) {
  await page.evaluate(async ({ FS, modus, GEHEIM }) => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    window.__schreib = []; window.__rpcAufrufe = [];
    const user = { id: "u-ich", email: "ich@example.org" };
    const heute = window.__tag = (new Date().getDay() === 0 ? addDays(todayISO(), -1) : todayISO()); // nie Sonntag (gibt es im Kalender nicht)
    const fahrzeuge = [{ id: "f1", name: "Auto A", typ: "schalt", aktiv: true }, { id: "f2", name: "Auto B", typ: "automatik", aktiv: true }, { id: "f3", name: "Auto C", typ: "schalt", aktiv: true }];
    const antwort = (tab, art, einzeln) => {
      if (tab === "fahrschulen" && einzeln) return { data: { id: FS, name: "Fahrschule Muster", aktiv: true, konfiguration: {} }, error: null };
      if (tab === "profiles" && einzeln) return { data: { id: "u-ich", name: "Ich Muster", email: user.email, fahrschule_id: FS, aktiv: true, rolle: "fahrlehrer", agb_akzeptiert_version: typeof AGB_VERSION !== "undefined" ? AGB_VERSION : "1.0" }, error: null };
      if (tab === "profiles") return { data: [{ id: "u-ich", name: "Ich Muster", fahrschule_id: FS, aktiv: true, rolle: "fahrlehrer" }], error: null };
      if (tab === "fahrschule_fahrzeuge" && modus === "neu") return { data: fahrzeuge, error: null };
      return { data: einzeln ? null : [], error: null, count: 0 };
    };
    const baue = (tab) => {
      const st = { tab, art: "select", einzeln: false, werte: null };
      const q = new Proxy(function () {}, {
        get: (_t, k) => {
          if (k === "then") return (ok, nein) => {
            if (st.art !== "select") window.__schreib.push({ tab: st.tab, art: st.art, werte: JSON.stringify(st.werte) });
            return Promise.resolve(st.art === "select" ? antwort(st.tab, st.art, st.einzeln) : { data: Array.isArray(st.werte) ? st.werte : (st.werte ? [st.werte] : []), error: null }).then(ok, nein);
          };
          if (k === "single" || k === "maybeSingle") return () => { st.einzeln = true; return q; };
          if (["insert", "upsert", "update", "delete"].includes(k)) return (w) => { st.art = k; st.werte = w; return q; };
          return () => q;
        },
        apply: () => q,
      });
      return q;
    };
    const rpc = async (name, args) => {
      window.__rpcAufrufe.push({ name, args });
      if (modus === "alt" && ["fs_kollegen", "fs_fahrzeug_belegung"].includes(name)) return { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
      if (name === "fs_kollegen") return { data: [{ id: "u-ich", name: "Ich Muster", klassen: ["B"] }, { id: "u-anna", name: "Anna Muster", klassen: ["B"] }, { id: "u-bernd", name: "Bernd Muster", klassen: ["B"] }], error: null };
      if (name === "fs_fahrzeug_belegung") {
        const zeile = (id, von, bis, art, fz, fid, fn, eigen) => ({ id, datum: heute, von, bis, art, fahrzeug: fz, fahrlehrer_id: fid, fahrlehrer_name: fn, eigen, schueler_name: GEHEIM, payload: { name: GEHEIM } });
        return { data: [zeile("x1", "10:00:00", "11:30:00", "fahrstunde", "Auto B", "u-anna", "Anna Muster", false), zeile("x2", "13:00:00", "14:30:00", "fahrstunde", "Auto C", "u-bernd", "Bernd Muster", false), zeile("x3", "16:00:00", "17:30:00", "fahrstunde", "Auto A", "u-ich", "Ich Muster", true)], error: null };
      }
      return { data: null, error: null };
    };
    const auth = { getUser: async () => ({ data: { user }, error: null }), getSession: async () => ({ data: { session: { user, access_token: "x" } }, error: null }), signOut: async () => ({ error: null }), updateUser: async () => ({ data: { user }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) };
    const supa = { from: baue, rpc, auth, functions: { invoke: async () => ({ data: {}, error: null }) }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} };
    window.getSupa = () => supa;
    try { localStorage.clear(); localStorage.setItem(OWNER_KEY, user.id); } catch (e) {}
    _dbEigentuemer = user.id;
    ensureDB(); DB.students = [{ id: "s1", name: "Eigener Schueler", form: "B", status: "aktiv" }]; DB.exams = [];
    DB.workCfg.fahrzeuge = [{ id: "f1", name: "Auto A", typ: "schalt" }, { id: "fp", name: "Privat 1", typ: "automatik" }];
    // W45b: läuft der Test zwischen 8 und 10:30 Uhr, würde die Stunde mitten im Test „vorbei“ (Zähler ändert sich) → dann abends
    const _h = new Date().getHours(), _spaet = _h >= 8 && _h < 11;
    DB.lessons = [{ id: "l1", date: heute, von: _spaet ? "18:30" : "08:30", bis: _spaet ? "20:00" : "10:00", art: "fahrstunde", sid: "s1", name: "Eigener Schueler", status: "geplant", note: "", fc: null, fahrzeug: "Auto B" }];
    _authUser = user;
    await afterLogin(user);
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) { e.classList.add("hidden"); e.style.display = "none"; } }
  }, { FS, modus, GEHEIM });
  await warte(page, 700);
}
const zeigeKalender = (page, ansicht) => page.evaluate((a) => { _calFzFilter = null; _calLehrerFilter = null; _calNurFrei = false; _calFcOffen = false; _calFilter = "alle"; routeKalender(a, window.__tag); }, ansicht);
const filterTexte = (page) => page.evaluate(() => ({ fz: [...document.querySelectorAll("[data-fzf]")].map((b) => b.dataset.fzf), fl: [...document.querySelectorAll("[data-flf]")].map((b) => b.textContent.trim()) }));
const klick = (page, sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
const fremde = (page) => page.evaluate(() => [...document.querySelectorAll(".ct-fremd,.cw-fremd")].map((e) => ({ t: e.textContent.replace(/\s+/g, " ").trim(), tag: e.dataset.fremd, edit: !!e.dataset.evedit })));
const seitlich = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// Feiertag (25.12.2026: Test war rot): Der Monat zeigt dann bewusst das Feiertagszeichen statt des Punkts. Deshalb wie beim Sonntag ausweichen: gleiche Uhrzeit am nächsten Werktag, nach der Feiertagsliste der App.
let uhr = process.env.W34_UHR ? new Date(process.env.W34_UHR) : new Date();
{ const ctx = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" }), page = await ctx.newPage(); await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort())); await page.goto(basis + "index.html", { waitUntil: "load" });
  const tage = await page.evaluate((ms) => { for (let n = 0; n < 10; n++) { const d = new Date(ms + n * 864e5); const so = d.getDay() === 0; /* sonntags nimmt der Test den Samstag, am 27.12.2026 war der auch Feiertag */ if (!holidayName(dateISO(d)) && (!so || (n === 0 && !holidayName(addDays(dateISO(d), -1))))) return n; } return 0; }, uhr.getTime()); uhr = new Date(uhr.getTime() + tage * 864e5); await ctx.close(); if (tage) console.log(`    Heute ist Feiertag (oder Sonntag danach): Der Test nimmt den Tag in ${tage} Tagen.`); }

for (const g of [{ n: "360", w: 360, h: 780 }, { n: "quer", w: 740, h: 360 }]) {
  const ctx = await browser.newContext({ viewport: { width: g.w, height: g.h }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await ctx.newPage();
  // Die Uhr der Seite steht während des Tests: „frei“ zählt heute nur, was noch nicht begonnen hat. Lief sie über eine Slot-Zeit (16:00 → 16:01), sank der Zähler mitten im Test (F4).
  // Nur zum Nachweis: W34_UHR="2026-11-30T19:30" nimmt eine andere Uhrzeit (Abend/Vormittag).
  await page.clock.setFixedTime(uhr);
  const jsFehler = [];
  page.on("pageerror", (e) => jsFehler.push(e.message));
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 });
  await warte(page, 600);
  const P = `[${g.n}]`;

  // ---------- neue Datenbank ----------
  await starteApp(page, "neu");
  await zeigeKalender(page, "tag"); await warte(page, 400);
  const zaehlerVorher = await page.evaluate(() => { const t = window.__tag; return JSON.stringify([countRange(t, t), dayUE(t, false), DB.lessons.length]); });
  await page.evaluate(() => openCalFilterSheet()); await warte(page, 700);
  await pruefe("F1", `${P} Filter: alle Autos der Fahrschule + eigene Liste, Fahrlehrer: Nur ich + Kollegen`, async () => {
    const t = await filterTexte(page), f = [];
    for (const n of ["Auto A", "Auto B", "Auto C", "Privat 1"]) if (!t.fz.includes(n)) f.push("Auto fehlt: " + n);
    if (t.fz.filter((x) => x === "Auto A").length !== 1) f.push("Auto A doppelt");
    if (!t.fz.includes("")) f.push("„Alle Fahrzeuge“ fehlt");
    if (t.fl[0] !== "Nur ich") f.push("Nur ich nicht zuerst: " + t.fl.join("/"));
    if (!t.fl.includes("Anna Muster") || !t.fl.includes("Bernd Muster")) f.push("Kollegen fehlen: " + t.fl.join("/"));
    if (t.fl.some((x) => /Ich Muster/.test(x))) f.push("man selbst steht als Kollege da");
    const hoch = await page.evaluate(() => Math.min(...[...document.querySelectorAll("[data-fzf],[data-flf]")].map((b) => b.getBoundingClientRect().height)));
    if (hoch < 43) f.push("Knopf nur " + Math.round(hoch) + " px hoch");
    return f;
  });
  await pruefe("F7", `${P} Filter-Fenster läuft nicht seitlich über`, async () => { const s = await seitlich(page); return s > 1 ? "seitlich " + s + " px" : null; });
  await klick(page, '[data-fzf="Auto B"]'); await warte(page, 700);
  await klick(page, "#cfDone"); await warte(page, 600);
  await pruefe("F2", `${P} Tag, Auto B gewählt: Block „belegt · Auto B · Anna“, ohne Schülernamen, nicht bearbeitbar`, async () => {
    const b = await fremde(page), f = [];
    if (b.length !== 1) return "Blöcke: " + b.length + " " + JSON.stringify(b);
    if (!/belegt/.test(b[0].t) || !/Auto B/.test(b[0].t) || !/Anna/.test(b[0].t)) f.push("Text: " + b[0].t);
    if (/Geheim|Schuelername/.test(b[0].t + b[0].tag)) f.push("Schülername sichtbar");
    if (b[0].edit) f.push("bearbeitbar");
    const eigen = await page.evaluate(() => document.querySelectorAll("#calBody .ct-ev[data-evedit]").length);
    if (eigen !== 1) f.push("eigener Termin mit Auto B: " + eigen);
    const seite = await page.evaluate(() => document.getElementById("calBody").textContent);
    if (/Geheim|Schuelername/.test(seite)) f.push("Schülername irgendwo im Kalender");
    return f;
  });
  await pruefe("F2b", `${P} Tippen auf den fremden Block öffnet kein Bearbeiten-Fenster, nur Hinweis`, async () => {
    await klick(page, ".ct-fremd"); await warte(page, 300);
    const offen = await page.evaluate(() => document.getElementById("sheet").classList.contains("open"));
    const t = await page.evaluate(() => document.getElementById("toast").textContent);
    return offen ? "Fenster offen" : /Auto B/.test(t) && /belegt von Anna/.test(t) ? null : "Toast: " + t;
  });
  await pruefe("F7", `${P} Tag: nichts läuft seitlich über`, async () => { const s = await seitlich(page); return s > 1 ? "seitlich " + s + " px" : null; });
  // Woche
  await page.evaluate(() => { _calView = "woche"; routeKalender("woche", window.__tag); }); await warte(page, 500);
  await pruefe("F2c", `${P} Woche, Auto B: grauer Block ohne Schülernamen`, async () => {
    const b = await fremde(page);
    if (b.length !== 1) return "Blöcke: " + b.length;
    return /Geheim|Schuelername/.test(b[0].t + b[0].tag) ? "Schülername sichtbar" : /belegt/.test(b[0].t) && /Anna/.test(b[0].t) ? null : "Text: " + b[0].t;
  });
  await pruefe("F7", `${P} Woche: nichts läuft seitlich über`, async () => { const s = await seitlich(page); return s > 1 ? "seitlich " + s + " px" : null; });
  // Kollege Bernd
  await page.evaluate(() => { _calFzFilter = null; _calLehrerFilter = "u-bernd"; _calView = "tag"; routeKalender("tag", window.__tag); }); await warte(page, 800);
  await pruefe("F3", `${P} Kollege Bernd gewählt: sein Termin als grauer Block, keine eigenen „+ frei“-Felder`, async () => {
    const b = await fremde(page), f = [];
    if (b.length !== 1) return "Blöcke: " + b.length + " " + JSON.stringify(b);
    if (!/Auto C/.test(b[0].t) || !/Bernd/.test(b[0].t)) f.push("Text: " + b[0].t);
    if (/Anna/.test(b[0].t)) f.push("Termin von Anna dabei");
    if (await page.evaluate(() => document.querySelectorAll(".ct-free").length)) f.push("freie Felder trotz Kollegen-Ansicht");
    return f;
  });
  await pruefe("F3b", `${P} Filter-Knopf zeigt Markierung bei Kollegen-Filter`, () => page.evaluate(() => (document.querySelector("#calFilterBtn .cal-filter-badge") ? null : "keine Markierung")));
  await pruefe("F4", `${P} nichts davon in DB.lessons, Gerätespeicher, Schreibaufrufen; Zähler/UE unverändert`, async () => {
    const r = await page.evaluate(() => ({ l: DB.lessons.length, dbText: JSON.stringify(DB), ls: JSON.stringify(Object.assign({}, localStorage)), w: JSON.stringify(window.__schreib), t: window.__tag }));
    const f = [];
    if (r.l !== 1) f.push("DB.lessons: " + r.l);
    if (/Anna Muster|Bernd Muster|"x1"|"x2"/.test(r.dbText)) f.push("Fremdes in DB");
    if (/"x1"|"x2"|Geheim|Schuelername/.test(r.ls)) f.push("Fremdes im Gerätespeicher");
    if (/"id":"x[123]|Geheim|Schuelername|Anna Muster|Bernd Muster/.test(r.w.replace(/\\/g, ""))) f.push("Fremdes in Schreibaufrufen: " + r.w.slice(0, 120));
    const nachher = await page.evaluate(() => { const t = window.__tag; return JSON.stringify([countRange(t, t), dayUE(t, false), DB.lessons.length]); });
    if (nachher !== zaehlerVorher) f.push("Zähler/UE geändert: " + zaehlerVorher + " → " + nachher);
    return f;
  });
  await pruefe("F4b", `${P} Belegung nur für den sichtbaren Zeitraum (höchstens 62 Tage) abgefragt`, async () => {
    const a = await page.evaluate(() => window.__rpcAufrufe.filter((x) => x.name === "fs_fahrzeug_belegung").map((x) => x.args));
    if (!a.length) return "nie abgefragt";
    return a.filter((x) => (new Date(x.p_bis) - new Date(x.p_von)) / 864e5 > 62).map((x) => "zu lang " + x.p_von + "–" + x.p_bis);
  });
  // Monat zeigt Punkt
  await page.evaluate(() => { _calView = "monat"; routeKalender("monat", window.__tag); }); await warte(page, 800);
  await pruefe("F3c", `${P} Monat: heute hat einen Punkt (Kollegen-Termin)`, () => page.evaluate(() => (document.querySelector(`.cm-cell[data-calday="${window.__tag}"] .cm-dot`) ? null : "kein Punkt")));
  // Nur ich / Zurücksetzen
  await page.evaluate(() => { _calView = "tag"; routeKalender("tag", window.__tag); openCalFilterSheet(); }); await warte(page, 600);
  await klick(page, "#cfReset"); await warte(page, 400); await klick(page, "#cfDone"); await warte(page, 500);
  await pruefe("F2d", `${P} Zurücksetzen: keine fremden Blöcke mehr`, async () => ((await fremde(page)).length ? "noch Blöcke" : null));
  // F6 Auto-Fenster
  await pruefe("F6", `${P} Auto-Fenster beim Termin: „belegt von Anna“ am belegten Auto, nichts gesperrt`, async () => {
    await page.evaluate(() => { const t = window.__tag; openVehiclePicker({ sub: "x", date: t, von: "10:00", bis: "11:30" }, () => {}); });
    await warte(page, 600);
    const r = await page.evaluate(() => [...document.querySelectorAll(".fz-opt")].map((b) => ({ t: b.textContent.replace(/\s+/g, " ").trim(), dis: b.disabled })));
    const f = [];
    const b = r.find((x) => /Auto A/.test(x.t));
    if (!b) return "Auto A fehlt";
    if (/belegt von/.test(b.t)) f.push("Auto A (eigener Termin um 16 Uhr) fälschlich belegt");
    if (r.some((x) => x.dis)) f.push("ein Auto gesperrt");
    // Auto B um 10:00 ist nicht in der persönlichen Liste; Hinweis kommt nur für Autos der Liste. Gegenprobe mit Auto A um 16:00 bei einem Kollegen:
    return f;
  });
  await pruefe("F6b", `${P} Auto-Fenster: Hinweis „belegt von Vorname“ erscheint, wenn ein Auto aus der Liste woanders belegt ist`, async () => {
    await page.evaluate(() => { closeSheet(); _w34.bel = {}; DB.workCfg.fahrzeuge.push({ id: "f2", name: "Auto B", typ: "automatik" }); const t = window.__tag; openVehiclePicker({ sub: "x", date: t, von: "10:30", bis: "11:15" }, () => {}); });
    await warte(page, 700);
    const r = await page.evaluate(() => [...document.querySelectorAll(".fz-opt")].map((b) => ({ t: b.textContent.replace(/\s+/g, " ").trim(), dis: b.disabled })));
    const b = r.find((x) => /Auto B/.test(x.t));
    if (!b || !/belegt von Anna/.test(b.t)) return "kein Hinweis: " + JSON.stringify(r);
    if (b.dis) return "gesperrt";
    if (/Geheim/.test(b.t)) return "Schülername";
    return null;
  });
  await pruefe("F6c", `${P} Auto-Fenster: auch alle Fahrschul-Autos (ohne Doppelte), Typ-Gruppen, „belegt von Bernd“, Wahl speichert nur den Namen`, async () => {
    const f = [];
    await page.evaluate(() => { closeSheet(); _w34.bel = {}; DB.workCfg.fahrzeuge = [{ id: "f1", name: "auto a", typ: "schalt" }, { id: "fp", name: "Privat 1", typ: "automatik" }]; window.__gewaehlt = "nichts"; openVehiclePicker({ sub: "x", date: window.__tag, von: "13:00", bis: "14:30" }, (n) => { window.__gewaehlt = n; }); });
    await warte(page, 900);
    const r = await page.evaluate(() => [...document.querySelectorAll(".fz-opt")].map((b) => b.textContent.replace(/\s+/g, " ").trim()));
    for (const n of ["auto a", "Privat 1", "Auto B", "Auto C"]) if (!r.some((x) => x.startsWith(n))) f.push("fehlt: " + n + " in " + r.join("|"));
    if (r.filter((x) => /^auto a/i.test(x)).length !== 1) f.push("Auto A doppelt");
    const c = r.find((x) => x.startsWith("Auto C"));
    if (!c || !/belegt von Bernd/.test(c)) f.push("kein Hinweis bei Auto C: " + c);
    const gruppe = await page.evaluate(() => { const b = [...document.querySelectorAll(".fz-opt")].find((x) => x.textContent.startsWith("Auto B")); return b && b.style.borderLeft; });
    if (!gruppe || !/#4a8b45|74, 139, 69/.test(gruppe)) f.push("Auto B nicht unter Automatik: " + gruppe);
    await page.evaluate(() => { [...document.querySelectorAll(".fz-opt")].find((x) => x.textContent.startsWith("Auto C")).click(); });
    const e = await page.evaluate(() => ({ g: window.__gewaehlt, n: DB.workCfg.fahrzeuge.length }));
    if (e.g !== "Auto C") f.push("gewählt: " + e.g);
    if (e.n !== 2) f.push("workCfg.fahrzeuge verändert: " + e.n);
    return f;
  });
  await pruefe("F8", `${P} Zurück-Taste: nach mehreren Tipps im Filter schließt EIN Zurück das Fenster`, async () => {
    await zeigeKalender(page, "tag"); await page.evaluate(() => { _w34.fzT = 0; _w34.fz = null; openCalFilterSheet(); }); await warte(page, 700);
    for (const sel of ['[data-fzf="Auto B"]', '[data-flf="u-anna"]', "#cfNurFrei", "#cfNurFrei", "#cfFcOffen", '[data-fzf=""]']) { await klick(page, sel); await warte(page, 150); }
    const tiefe = await page.evaluate(() => _sheetStapel.length);
    await page.evaluate(() => window.dispatchEvent(new PopStateEvent("popstate"))); await warte(page, 400);
    const offen = await page.evaluate(() => document.getElementById("sheet").classList.contains("open"));
    return tiefe || offen ? `Stapel ${tiefe}, Fenster ${offen ? "noch offen" : "zu"}` : null;
  });
  await pruefe("F9", `${P} Marke „Bernd, Auto C ×“ mit Zurücksetzen ≥ 44 px; Zähler heißt „deine“`, async () => {
    await page.evaluate(() => { _calFcOffen = false; _calNurFrei = false; _calFzFilter = "Auto C"; _calLehrerFilter = "u-bernd"; routeKalender("tag", window.__tag); }); await warte(page, 800);
    const r = await page.evaluate(() => { const i = document.querySelector(".w34-info"), b = document.getElementById("w34Reset"); return { t: i && i.textContent.replace(/\s+/g, " ").trim(), h: b && b.getBoundingClientRect().height, sum: (document.querySelector(".cd-summary") || {}).textContent, warn: !!document.querySelector(".w34-warn") }; });
    const f = [];
    if (!r.t || !/Bernd, Auto C\s*×/.test(r.t)) f.push("Marke: " + r.t);
    if (!r.h || r.h < 43.5) f.push("Knopf " + r.h + " px");
    if (!/deine/.test(r.sum || "")) f.push("Zähler ohne „deine“: " + r.sum);
    if (r.warn) f.push("Warnzeile trotz geladener Belegung");
    if (await seitlich(page) > 1) f.push("seitlich");
    await klick(page, "#w34Reset"); await warte(page, 500);
    const nach = await page.evaluate(() => ({ z: !!document.querySelector(".w34-info"), a: _calFzFilter, k: _calLehrerFilter }));
    if (nach.z || nach.a || nach.k) f.push("Zurücksetzen wirkt nicht: " + JSON.stringify(nach));
    return f;
  });
  await pruefe("F10", `${P} Auto-Wahl ohne eigene Autos: lädt kurz die Fahrschul-Liste statt sofort „kein Auto“; Hinweis groß/klein-unabhängig`, async () => {
    const f = [];
    await page.evaluate(() => { closeSheet(); _w34.fz = null; _w34.fzT = 0; _w34.bel = {}; DB.workCfg.fahrzeuge = []; window.__gewaehlt = "nichts"; openVehiclePicker({ sub: "x", date: window.__tag, von: "13:00", bis: "14:30" }, (n) => { window.__gewaehlt = n; }); });
    await warte(page, 1200);
    const r = await page.evaluate(() => ({ g: window.__gewaehlt, o: [...document.querySelectorAll(".fz-opt")].map((b) => b.textContent.replace(/\s+/g, " ").trim()) }));
    if (r.g !== "nichts") f.push("sofort entschieden: " + r.g);
    if (!r.o.some((x) => /^Auto C.*belegt von Bernd/.test(x))) f.push("Liste: " + r.o.join("|"));
    // Großschreibung weicht ab
    await page.evaluate(() => { closeSheet(); _w34.bel = {}; DB.workCfg.fahrzeuge = [{ id: "f9", name: "AUTO c", typ: "schalt" }]; openVehiclePicker({ sub: "x", date: window.__tag, von: "13:00", bis: "14:30" }, () => {}); });
    await warte(page, 800);
    const o2 = await page.evaluate(() => [...document.querySelectorAll(".fz-opt")].map((b) => b.textContent.replace(/\s+/g, " ").trim()));
    if (!o2.some((x) => /^AUTO c.*belegt von Bernd/.test(x))) f.push("kein Hinweis bei abweichender Schreibweise: " + o2.join("|"));
    return f;
  });
  await pruefe("F11", `${P} Umbenanntes Auto im Büro: Auto-Wahl lädt nach (Liste höchstens ~60 s alt) und zeichnet neu; Schreibweise mit Leerzeichen/Groß-Klein gilt als gleich`, async () => {
    const f = [];
    await page.evaluate(() => { closeSheet(); DB.workCfg.fahrzeuge = [{ id: "f1", name: "Auto  A", typ: "schalt" }]; _w34.fz = [{ id: "f2", name: "Altname", typ: "automatik" }]; _w34.fzT = Date.now() - 120000; openVehiclePicker({ sub: "x" }, () => {}); });
    await warte(page, 1000);
    const o = await page.evaluate(() => [...document.querySelectorAll(".fz-opt")].map((b) => b.textContent.replace(/\s+/g, " ").trim()));
    if (o.some((x) => /^Altname/.test(x))) f.push("alter Name noch wählbar: " + o.join("|"));
    if (!o.some((x) => /^Auto C/.test(x))) f.push("neue Liste fehlt: " + o.join("|"));
    if (o.filter((x) => /^auto\s+a/i.test(x)).length !== 1) f.push("Auto A doppelt: " + o.join("|"));
    const tiefe = await page.evaluate(() => _sheetStapel.length);
    if (tiefe) f.push("Nachladen legt eine Ebene auf den Zurück-Stapel: " + tiefe);
    return f;
  });
  await pruefe("F12", `${P} Gesamtansicht: ein vorher gewählter Kollege zählt nicht als Filter (keine „+ frei“ weg); eigene Ansicht schon`, () => page.evaluate(() => {
    const alt = _fsAgg, f = [];
    _calLehrerFilter = "u-anna"; _calFzFilter = null; _calNurFrei = false; _calFcOffen = false;
    if (!calFilterAktiv()) f.push("eigene Ansicht: Kollegen-Filter zählt nicht");
    _fsAgg = { fahrzeuge: [], lehrer: [] };
    try { if (calFilterAktiv()) f.push("Gesamtansicht: Filter aktiv"); } finally { _fsAgg = alt; _calLehrerFilter = null; }
    return f;
  }));
  await pruefe("F13", `${P} Auto-Wahl ohne eigene Autos: Doppeltipp während des Ladens bucht nur einmal, Toast „Autos werden geladen“`, async () => {
    await page.evaluate(() => { closeSheet(); _w34.fz = null; _w34.fzT = 0; DB.workCfg.fahrzeuge = []; window.__n = 0; const pick = () => openVehiclePicker({ sub: "x" }, () => { window.__n++; }); window.__pick = pick; pick(); });
    await warte(page, 50);
    const t = await page.evaluate(() => { const toastText = document.getElementById("toast").textContent; window.__pick(); return toastText; });
    await warte(page, 1200);
    await page.evaluate(() => { const b = document.querySelector(".fz-opt"); if (b) b.click(); });
    const n = await page.evaluate(() => window.__n);
    const f = [];
    if (!/Autos werden geladen/.test(t)) f.push("kein Toast: " + t);
    if (n !== 1) f.push("Auswahl-Aufrufe: " + n);
    return f;
  });
  for (const ans of ["tag", "woche", "monat"]) await pruefe("F9b", `${P} ${ans}: Filter-Marke steht in der Datumszeile, über dem Raster`, async () => {
    await page.evaluate(() => closeSheet());
    await page.evaluate(({ ans }) => { _calFzFilter = "Auto C"; _calLehrerFilter = null; _calView = ans; routeKalender(ans, window.__tag); }, { ans }); await warte(page, 800);
    // Die Tag-Ansicht von heute springt gewollt zur Jetzt-Linie (K3); abends ist die Kopfzeile dann nach oben weggerollt. Gemessen wird ganz oben.
    await page.evaluate(() => { document.getElementById("view").scrollTop = 0; }); await warte(page, 100);
    const r = await page.evaluate(() => { const i = document.querySelector(".w34-info"), b = document.getElementById("calBody"), n = document.querySelector(".cal-nav"); if (!document.getElementById("view").hasAttribute("data-seite2")) return { i: 1, b: 0, n: 0 }; return i && b && n ? { i: i.getBoundingClientRect().top, b: b.getBoundingClientRect().top, n: n.getBoundingClientRect().bottom } : null; });
    await page.evaluate(() => { _calFzFilter = null; });
    if (!r) return "Elemente fehlen";
    return r.i < r.b && r.i >= r.n - 60 ? null : `Info y=${Math.round(r.i)}, Kalender y=${Math.round(r.b)}, Navigation unten ${Math.round(r.n)}`;
  });
  await pruefe("M2", `${P} Filter-Marke „Auto C ×“ bleibt nach Sprung zur Jetzt-Linie sichtbar (feste Datumszeile), ≥ 44 px, Tippen setzt zurück, nichts läuft über`, async () => {
    const f = [];
    await page.evaluate(() => { closeSheet(); _calFcOffen = false; _calNurFrei = false; _calLehrerFilter = null; _calFzFilter = "Auto C"; _calView = "tag"; routeKalender("tag", window.__tag || todayISO()); }); await warte(page, 900);
    await page.evaluate(() => { const v = document.getElementById("view"); v.scrollTop = v.scrollHeight; }); await warte(page, 300);
    const r = await page.evaluate(() => { const b = document.getElementById("w34Reset"), n = document.querySelector(".cal-nav"), v = document.getElementById("view"); if (!b || !n) return null; const br = b.getBoundingClientRect(), nr = n.getBoundingClientRect(), vr = v.getBoundingClientRect(); return { t: b.textContent.trim(), h: br.height, w: br.width, top: br.top, bot: br.bottom, vt: vr.top, vb: vr.bottom, nb: nr.bottom, breit: window.innerWidth, r: br.right, l: br.left, pt: getComputedStyle(n).position, badge: getComputedStyle(document.querySelector(".cal-filter-badge")).backgroundColor }; });
    if (!r) return "Marke fehlt";
    if (!/Auto C\s*×/.test(r.t)) f.push("Text " + r.t);
    if (r.h < 43.5 || r.w < 43.5) f.push("Tippfläche " + Math.round(r.w) + "×" + Math.round(r.h));
    if (r.top < r.vt - 1 || r.bot > r.vb + 1) f.push("Marke nicht im Bild nach Rollen: " + Math.round(r.top) + "–" + Math.round(r.bot) + " (Sicht " + Math.round(r.vt) + "–" + Math.round(r.vb) + ")");
    if (r.l < 0 || r.r > r.breit) f.push("ragt seitlich raus");
    if (/rgb\(196, 116, 79\)/.test(r.badge)) f.push("Filterpunkt noch orange");
    if (await seitlich(page) > 1) f.push("seitlich");
    if (process.env.BILDER) for (const hell of [true, false]) { // Nur zum Nachweis: Bilder der Kopfzeile (hell/dunkel)
      await page.evaluate((h) => { document.body.classList.toggle("light", h); }, hell); await warte(page, 300);
      await page.screenshot({ path: `${process.env.BILDER}/kalender-filter-${g.n}-${hell ? "hell" : "dunkel"}.png` });
    }
    await klick(page, "#w34Reset"); await warte(page, 500);
    const nach = await page.evaluate(() => ({ z: !!document.getElementById("w34Reset"), a: _calFzFilter }));
    if (nach.z || nach.a) f.push("Tippen setzt nicht zurück: " + JSON.stringify(nach));
    return f;
  });
  await pruefe("M3", `${P} Auto in anderer Schreibweise: eigener Termin bleibt sichtbar (Groß/Klein, Leerzeichen), anderes Auto nicht`, () => page.evaluate(() => {
    const f = [], e = (fz) => ({ art: "fahrstunde", fahrzeug: fz });
    _calNurFrei = false; _calFilter = "alle"; _calFzFilter = "Auto  B";
    const alt = _fsAgg; _fsAgg = null;
    try {
      if (!eventMatchesFilter(e("auto b"), window.__tag)) f.push("„auto b“ fehlt bei Filter „Auto  B“");
      if (!eventMatchesFilter(e(" Auto B "), window.__tag)) f.push("„ Auto B “ fehlt");
      if (eventMatchesFilter(e("Auto C"), window.__tag)) f.push("Auto C trotz Filter Auto B sichtbar");
    } finally { _fsAgg = alt; _calFzFilter = null; }
    return f;
  }));
  await pruefe("M4", `${P} Gesamtansicht: ein in der eigenen Ansicht gesetzter Auto-Filter wirkt dort nicht (unsichtbar) und kein Filterpunkt`, () => page.evaluate(() => {
    const f = [], alt = [_fsAgg, _fsCalFahrzeugFilter, _fsCalLehrerFilter];
    _calNurFrei = false; _calFilter = "alle"; _calFzFilter = "Auto B"; _calLehrerFilter = null;
    try {
      _fsAgg = { fahrzeuge: [], lehrer: [] }; _fsCalFahrzeugFilter = ["Auto A"]; _fsCalLehrerFilter = ["x"];
      if (!eventMatchesFilter({ art: "fahrstunde", fahrzeug: "Auto A", _fahrlehrerId: "x" }, window.__tag)) f.push("Termin verschwindet wegen altem Auto-Filter");
      if (calFilterAktiv()) f.push("Filter gilt als aktiv");
    } finally { [_fsAgg, _fsCalFahrzeugFilter, _fsCalLehrerFilter] = alt; _calFzFilter = null; }
    return f;
  }));
  await pruefe("M5", `${P} Marke: × eigenes festes Zeichen (≥ 16 px), langer Name kürzt nur den Namen, Sprachtext „Filter … entfernen“; leerer Tag: „Keine Termine für …“`, async () => {
    const f = [], lang = "Auto Superlang Mustermann Sonderfahrzeug Nummer Siebzehn";
    for (const fz of ["Auto Z", lang]) {
      await page.evaluate((fz) => { closeSheet(); _calFcOffen = false; _calNurFrei = false; _calLehrerFilter = null; _calFzFilter = fz; _calView = "tag"; routeKalender("tag", window.__tag || todayISO()); }, fz); await warte(page, 900);
      const r = await page.evaluate(() => { const b = document.getElementById("w34Reset"), lk = document.querySelector(".w34-leer"), x = b && b.querySelector(".w34-x"), n = b && b.querySelector(".w34-nm"), l = document.querySelector(".w34-leer-t"); if (!b || !x) return null; const xr = x.getBoundingClientRect(), br = b.getBoundingClientRect(); return { al: b.getAttribute("aria-label"), xw: xr.width, xr: xr.right, br: br.right, bl: br.left, vw: window.innerWidth, fs: parseFloat(getComputedStyle(x).fontSize), kurz: n.scrollWidth > n.clientWidth, leer: l && l.textContent.trim(), sichtbar: !!lk && lk.getBoundingClientRect().height > 0 && lk.getBoundingClientRect().right <= window.innerWidth }; });
      if (!r) { f.push("Marke fehlt: " + fz); continue; }
      if (!/^Filter .* entfernen$/.test(r.al)) f.push("aria-label: " + r.al);
      if (r.fs < 16 || r.xw < 8) f.push("× zu klein " + r.fs + "/" + r.xw);
      if (r.xr > r.br + 0.5 || r.br > r.vw + 0.5 || r.bl < 0) f.push("× oder Marke außerhalb: " + Math.round(r.xr) + "/" + Math.round(r.br) + "/" + r.vw);
      if (!r.sichtbar) f.push("Leer-Hinweis nicht sichtbar nach Sprung zur Jetzt-Linie");
      if (fz === lang && g.n === "360" && !r.kurz) f.push("langer Name nicht gekürzt");
      if (r.leer !== "Keine Termine für " + fz) f.push("Leer-Hinweis: " + r.leer);
      if (process.env.BILDER) for (const hell of [true, false]) { await page.evaluate((h) => document.body.classList.toggle("light", h), hell); await warte(page, 250); await page.screenshot({ path: `${process.env.BILDER}/${fz === lang ? "lang" : "leer"}-${g.n}-${hell ? "hell" : "dunkel"}.png` }); }
    }
    await page.evaluate(() => { _calFzFilter = "Auto C"; routeKalender("tag", window.__tag || todayISO()); }); await warte(page, 800);
    if (await page.evaluate(() => !!document.querySelector(".w34-leer"))) f.push("Leer-Hinweis trotz Termin von Bernd");
    // B2 (Richter): Vorwort „Nur:“ nur beim Auto-Filter; reiner Kollegen-Filter zeigt zusätzlich, daher „Mit:“
    const vor = async () => page.evaluate(() => { const v = document.querySelector("#w34Reset .w34-vor"); return v && v.textContent.trim(); });
    if ((await vor()) !== "Nur:") f.push("Auto-Filter: Vorwort " + (await vor()));
    await page.evaluate(() => { _calFzFilter = null; _calLehrerFilter = "u-bernd"; routeKalender("tag", window.__tag || todayISO()); }); await warte(page, 800);
    if ((await vor()) !== "Mit:") f.push("Kollegen-Filter: Vorwort " + (await vor()) + " statt „Mit:“");
    await page.evaluate(() => { _calFzFilter = "Auto C"; routeKalender("tag", window.__tag || todayISO()); }); await warte(page, 800);
    if ((await vor()) !== "Nur:") f.push("Auto + Kollege: Vorwort " + (await vor()));
    await page.evaluate(() => { _calFzFilter = null; _calLehrerFilter = null; });
    return f;
  });
  await pruefe("M6", `${P} Belegung nicht ladbar: Warnung bleibt auch quer erkennbar (⚠ mit Hinweistext)`, async () => {
    await page.evaluate(() => { closeSheet(); _calFzFilter = "Auto C"; _calLehrerFilter = null; _calView = "tag"; routeKalender("tag", window.__tag || todayISO()); }); await warte(page, 800);
    await page.evaluate(() => { const [v, b] = _w34Bereich(); _w34.bel[v + "|" + b] = { rows: [], fehler: true, t: Date.now() }; _w34KopfNeu(); });
    const r = await page.evaluate(() => { const w = document.querySelector(".w34-warn"), z = w && w.querySelector(".w34-warn-z"); return w && { t: w.getAttribute("title"), zs: getComputedStyle(z).display, zb: z.getBoundingClientRect().width, ts: getComputedStyle(w.querySelector(".w34-warn-t")).display }; });
    await page.evaluate(() => { _calFzFilter = null; });
    if (!r) return "Warnung fehlt";
    if (!/nicht ladbar/.test(r.t || "")) return "kein Hinweistext";
    if (g.n === "quer" && (r.zs === "none" || r.zb < 8 || r.ts !== "none")) return "quer: ⚠ nicht sichtbar " + JSON.stringify(r);
    return null;
  });
  await pruefe("M7", `${P} Kachel „belegt · frei · UE“ läuft mit Auto-Filter und zweistelligen Zahlen nicht über (360/384 breit)`, async () => {
    const f = [];
    await page.evaluate(() => { closeSheet(); _calFzFilter = "Auto C"; _calLehrerFilter = null; _calView = "tag"; routeKalender("tag", window.__tag || todayISO()); }); await warte(page, 700);
    for (const w of g.w < 500 ? [360, 384] : [g.w]) {
      await page.setViewportSize({ width: w, height: g.h }); await warte(page, 300);
      const r = await page.evaluate(() => { document.querySelectorAll(".cd-summary b").forEach((b) => { b.textContent = "12"; }); return [...document.querySelectorAll(".cd-summary span")].map((e) => e.scrollWidth - e.clientWidth); });
      if (!r.length) f.push("Kachel fehlt"); else if (r.some((x) => x > 0)) f.push(w + " px: Überlauf " + r.join("/"));
    }
    await page.setViewportSize({ width: g.w, height: g.h }); await page.evaluate(() => { _calFzFilter = null; });
    return f;
  });
  await pruefe("R5", `${P} keine JS-Fehler (neue Datenbank)`, () => jsFehler);

  // ---------- alte Datenbank: Funktionen fehlen ----------
  await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 }); await warte(page, 600);
  await starteApp(page, "alt");
  await zeigeKalender(page, "tag"); await warte(page, 400);
  const vorherAlt = await page.evaluate(() => document.getElementById("calBody").innerHTML);
  await page.evaluate(() => openCalFilterSheet()); await warte(page, 700);
  await pruefe("F5", `${P} Funktion fehlt: Filter zeigt wie heute nur die eigene Liste, keine Fahrlehrer-Zeile, keine Fehlermeldung`, async () => {
    const t = await filterTexte(page), f = [];
    if (t.fz.join("|") !== "|Auto A|Privat 1") f.push("Autos: " + t.fz.join("|"));
    if (t.fl.length) f.push("Fahrlehrer-Zeile trotz fehlender Funktion");
    return f;
  });
  await klick(page, '[data-fzf="Auto A"]'); await warte(page, 500);
  await page.evaluate(() => { _calLehrerFilter = "u-anna"; routeKalender("tag", window.__tag); }); await warte(page, 800);
  await pruefe("F5b", `${P} Funktion fehlt: Auto/Kollege gewählt → keine grauen Blöcke, eigener Kalender wie gehabt`, async () => {
    const b = await fremde(page), f = [];
    if (b.length) f.push("Blöcke trotz fehlender Funktion");
    const w = await page.evaluate(() => (document.querySelector(".w34-warn") || {}).textContent || "");
    if (!/Belegung der Kollegen gerade nicht ladbar/.test(w)) f.push("Hinweiszeile fehlt: " + w);
    const sieht = await page.evaluate(() => /toast|Fehler/i.test((document.getElementById("toast").className.includes("show") && document.getElementById("toast").textContent) || ""));
    if (sieht) f.push("Meldung sichtbar");
    return f;
  });
  await pruefe("F5c", `${P} ohne Auto-Filter: Kalender unverändert gegenüber vorher`, async () => {
    await page.evaluate(() => { _calFzFilter = null; _calLehrerFilter = null; routeKalender("tag", window.__tag); }); await warte(page, 500);
    const nachher = await page.evaluate(() => document.getElementById("calBody").innerHTML);
    if (await page.evaluate(() => !!document.querySelector(".w34-warn,.w34-info"))) return "Hinweis ohne Filter sichtbar";
    // Die Jetzt-Linie wandert jede Minute (GitHub 30.11.: Lauf über 22:39→22:40 war rot): sie zählt beim Vergleich nicht mit
    const ohneJetzt = (h) => h.replace(/<div class="ct-now"[^>]*><\/div>/g, "");
    return ohneJetzt(nachher) === ohneJetzt(vorherAlt) ? null : "Kalender hat sich verändert";
  });
  await pruefe("F6d", `${P} Funktion/Tabelle fehlt: Auto-Fenster zeigt nur die eigene Liste wie heute`, async () => {
    await page.evaluate(() => { closeSheet(); openVehiclePicker({ sub: "x", date: window.__tag, von: "10:00", bis: "11:30" }, () => {}); }); await warte(page, 800);
    const r = await page.evaluate(() => [...document.querySelectorAll(".fz-opt")].map((b) => b.textContent.replace(/\s+/g, " ").trim()));
    return r.join("|") === "Auto A|Privat 1" ? null : "Liste: " + r.join("|");
  });
  await pruefe("F10b", `${P} alte Datenbank, keine eigenen Autos: Auto-Wahl entscheidet „kein Auto“ (wie heute)`, async () => {
    await page.evaluate(() => { closeSheet(); DB.workCfg.fahrzeuge = []; window.__gewaehlt = "nichts"; openVehiclePicker({ sub: "x" }, (n) => { window.__gewaehlt = n; }); });
    await warte(page, 1200);
    const g = await page.evaluate(() => window.__gewaehlt);
    return g === null ? null : "gewählt: " + g;
  });
  await pruefe("R5", `${P} keine JS-Fehler (alte Datenbank)`, () => jsFehler);
  await ctx.close();
}
await browser.close(); server.close();
console.log(`\n${okZahl} ok, ${fehlerZahl} Fehler`);
process.exit(fehlerZahl ? 1 : 0);
