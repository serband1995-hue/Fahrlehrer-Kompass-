// W41 Bestandsanalyse App: Filterstellen der Fahrlehrer-App fotografieren (erfundene Daten, Attrappe statt Datenbank, kein Netz).
// Start der App wie scripts/w34-app-test.mjs (starteApp), aber mit 10 Fahrlehrern und 8 Autos.
// Aufruf: NODE_PATH=$(npm root -g) node docs/ordnung-buero/aufnahme-app.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const BILDER = join(ROOT, "kontrolle-bilder", "ordnung-buero");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try { const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad)); res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
const warte = (page, ms = 300) => page.waitForTimeout(ms);
const FS = "fs-muster", GEHEIM = "Erfundener Name";
async function starteApp(page, modus) {
  await page.evaluate(async ({ FS, modus, GEHEIM }) => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    window.__schreib = []; window.__rpcAufrufe = [];
    const user = { id: "u-ich", email: "ich@example.org" };
    const heute = window.__tag = (new Date().getDay() === 0 ? addDays(todayISO(), -1) : todayISO()); // nie Sonntag (gibt es im Kalender nicht)
    const fahrzeuge = ["Golf Schalter 1","Golf Schalter 2","Golf Automatik 1","Golf Automatik 2","Polo Automatik 2","Golf Schalter 3","Transporter BE","Motorrad A2"].map((n,i)=>({ id: "f"+i, name: n, typ: "schalt", aktiv: true }));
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
      if (name === "fs_kollegen") return { data: [{ id: "u-ich", name: "Ich Muster", klassen: ["B"] }].concat(["Anton","Berta","Cem","Dario","Elif","Franz","Greta","Hakan","Ida"].map((n,i)=>({ id: "u-k"+i, name: n+" Muster", klassen: ["B"] }))), error: null };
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
    ensureDB(); DB.students = ["Lena","Ben","Nora","Karl","Emil","Maja","Oskar","Hanna"].map((n,i)=>({ id: "s"+i, name: n+" Beispiel", form: i%3?"B":"B197", status: "aktiv", profil: ["rot","gelb","gruen"][i%3] })); DB.students.forEach((x)=>{ try { ensure(x); } catch (e) {} }); DB.exams = [];
    DB.workCfg.fahrzeuge = [{ id: "f0", name: "Golf Schalter 1", typ: "schalt" }];
    DB.lessons = [{ id: "l1", date: heute, von: "08:30", bis: "10:00", art: "fahrstunde", sid: "s1", name: "Eigener Schueler", status: "geplant", note: "", fc: null, fahrzeug: "Auto B" }];
    _authUser = user;
    await afterLogin(user);
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) { e.classList.add("hidden"); e.style.display = "none"; } }
  }, { FS, modus, GEHEIM });
  await warte(page, 700);
}

const fotos = [];
for (const [gname, w, h, dsf] of [["handy", 412, 860, 2], ["ipad", 1180, 820, 1]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, isMobile: gname === "handy", hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await ctx.newPage();
  const fehler = []; page.on("pageerror", (e) => fehler.push(e.message)); page.on("dialog", (d) => d.dismiss().catch(() => {}));
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 }); await warte(page, 600);
  await starteApp(page, "neu");
  const foto = async (n) => { const p = join(BILDER, `app-${n}-${gname}.png`); await page.screenshot({ path: p }); fotos.push(p); };
  const ev = async (code, ms = 600) => { try { await page.evaluate(code); } catch (e) { fehler.push(n + ": " + e.message); } await warte(page, ms); };
  await ev(`_calFzFilter=null;_calLehrerFilter=null;_calFilter="alle";routeKalender("tag", window.__tag)`); await foto("kalender-tag");
  await ev(`openCalFilterSheet()`, 800); await foto("kalender-filter-offen");
  await ev(`try{closeSheet()}catch(e){}; routeHome()`); await foto("schueler");
  await ev(`openHomeFilterSheet()`, 800); await foto("schueler-filter-offen");
  await ev(`try{closeSheet()}catch(e){}; routePruefungen()`); await foto("pruefungen");
  await ev(`routeStrecken()`, 900); await foto("strecken");
  // Leitung: Fahrlehrer-Schublade (Gesamtansicht) – nur wenn sie sich ohne Datenbank öffnen lässt
  await ev(`_authProfile=Object.assign({},_authProfile||{},{rolle:"fahrschule_admin"}); _fsAgg={}; try{_fsSetDrawer(true)}catch(e){}; routeHome()`, 900); await foto("leitung-schublade");
  console.log(gname, "JS-Fehler:", fehler.slice(0, 4));
  await ctx.close();
}
console.log(fotos.length, "Fotos"); await browser.close(); server.close();
