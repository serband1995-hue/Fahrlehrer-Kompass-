// W46 (06.12.2026): Datenverlust im Abgleich App <-> Büro – Brücke überschreibt keine Büro-Änderung, belebt Gelöschtes nicht wieder,
// löscht keinen inzwischen vom Büro geänderten Termin. Harness aus w28-abgleich-test.mjs.
// Black-Box: geprüft wird nur, was auf dem (nachgebauten) Server und in DB ankommt.
// Die Datenbank wird nicht angesprochen: getSupa() wird durch eine Attrappe im Arbeitsspeicher ersetzt.
// Die 4-Sekunden-Verzögerung der Sync-Brücken läuft über page.clock, der Test wartet nicht in Echtzeit.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/w46-abgleich-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = process.env.APP_ROOT || join(fileURLToPath(new URL(".", import.meta.url)), ".."); // APP_ROOT: anderen Stand der App prüfen
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" });
    res.end(await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad)));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}); // GitHub: eigener Browser, hier: vorinstalliert
const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } });
const page = await ctx.newPage();
let konsole = [];
page.on("pageerror", (e) => konsole.push(String(e)));
page.on("dialog", (d) => d.accept().catch(() => {}));
await page.route(/vendor\/supabase-js|fonts\.(googleapis|gstatic)/, (r) => r.abort());
// Feste Zeit, Dienstagvormittag: Mit der echten Uhr sprang der vorgestellte Tag kurz vor Mitternacht mitten im Test um, und der Lauf wurde rot.
await page.clock.install({ time: new Date("2026-12-15T10:00:00") });
await page.goto(basis + "index.html");
await page.waitForTimeout(1200);

/* ---------- Attrappe für Supabase (läuft im Browser) ---------- */
function attrappeEinbauen() {
  const C = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  const T = {};
  ["schueler", "kalender_termine", "kalender_pruefungen", "snapshots", "schueler_privat", "schueler_verschiebungen",
    "schueler_notizen", "schueler_notiz_gelesen", "profiles", "fahrschul_fristen", "public_bookings"].forEach((n) => { T[n] = []; });
  const stats = { inflight: 0, upserts: {}, upsertAufrufe: {}, updates: {}, inserts: {} };
  const fake = { T, stats, deckel: 1000 };
  const zaehle = (o, t, n) => { o[t] = (o[t] || 0) + n; };
  const tab = (n) => (T[n] = T[n] || []);
  const proj = (r, cols) => {
    if (!cols || cols === "*" || /[()]/.test(cols)) return C(r);
    const o = {}; cols.split(",").map((c) => c.trim()).filter(Boolean).forEach((c) => { o[c] = C(r[c]); }); return o;
  };
  function ausfuehren(q) {
    const rows = tab(q.table);
    const passt = (r) => q.filters.every((f) => f(r));
    const err = (code, message) => ({ data: null, error: { code, message } });
    const liefere = (liste, cols) => {
      const data = liste.map((r) => proj(r, cols));
      if (q.mode === "single") return data.length === 1 ? { data: data[0], error: null } : err("PGRST116", "Die Abfrage lieferte " + data.length + " Zeilen");
      if (q.mode === "maybe") return data.length > 1 ? err("PGRST116", "mehrere Zeilen") : { data: data[0] || null, error: null };
      return { data, error: null };
    };
    if (q.op === "select") {
      let l = rows.filter(passt);
      if (q.order) { const { c, asc } = q.order; l = l.slice().sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1)); }
      let max = fake.deckel;
      if (q.lim != null) max = Math.min(max, q.lim);
      if (q.range) { l = l.slice(q.range[0]); max = Math.min(max, q.range[1] - q.range[0] + 1); }
      return liefere(l.slice(0, max), q.cols);
    }
    if (q.op === "upsert" || q.op === "insert") {
      const keys = ((q.opts && q.opts.onConflict) || "id").split(",").map((k) => k.trim());
      const betroffen = [];
      const arbeit = [];
      for (const raw of q.payload) {
        const row = C(raw);
        Object.keys(row).forEach((k) => { if (row[k] === undefined) delete row[k]; });
        const alt = q.op === "upsert" ? rows.find((r) => keys.every((k) => r[k] === row[k])) : null;
        if (alt && alt.fahrlehrer_id && row.fahrlehrer_id && alt.fahrlehrer_id !== row.fahrlehrer_id) {
          return err("42501", "new row violates row-level security policy for table \"" + q.table + "\"");
        }
        arbeit.push([alt, row]);
      }
      if (q.op === "upsert") { zaehle(stats.upserts, q.table, q.payload.length); zaehle(stats.upsertAufrufe, q.table, 1); }
      else zaehle(stats.inserts, q.table, q.payload.length);
      for (const [alt, row] of arbeit) {
        if (q.table === "snapshots") row.updated_at = new Date().toISOString(); // Trigger: Serverzeit
        if (["schueler", "kalender_termine", "kalender_pruefungen"].includes(q.table) && row.aktualisiert_am === undefined) row.aktualisiert_am = new Date().toISOString();
        if (alt) { Object.assign(alt, row); betroffen.push(alt); } else { rows.push(row); betroffen.push(row); }
      }
      return q.retSel ? liefere(betroffen, q.retCols) : { data: null, error: null };
    }
    if (q.op === "update") {
      // W14b: Test-Haken – „jemand ändert die Zeile genau jetzt“ (einmalig) und „kein Recht“ (Zeile wird nie getroffen)
      if (fake.vorUpdate) { const h = fake.vorUpdate; fake.vorUpdate = null; h(q, T); }
      const l = rows.filter(passt).filter((r) => !(fake.gesperrt || []).includes(r.id));
      zaehle(stats.updates, q.table, l.length);
      const patch = C(q.payload);
      if (["schueler", "kalender_termine", "kalender_pruefungen"].includes(q.table) && patch.aktualisiert_am === undefined) patch.aktualisiert_am = new Date().toISOString();
      l.forEach((r) => Object.assign(r, patch));
      if (fake.nachUpdate) fake.nachUpdate(l); // W14b: wie ein BEFORE-UPDATE-Trigger, der die Zeile noch ändert
      return q.retSel ? liefere(l, q.retCols) : { data: null, error: null };
    }
    return err("XX000", "unbekannte Operation");
  }
  function bauer(table) {
    const q = { table, op: "select", filters: [], cols: "*", order: null, range: null, lim: null, mode: "many", payload: null, opts: null, retSel: false, retCols: "*" };
    const b = {
      select(c) { if (q.op === "select") q.cols = c || "*"; else { q.retSel = true; q.retCols = c || "*"; } return b; },
      eq(c, v) { q.filters.push((r) => r[c] === v); return b; },
      neq(c, v) { q.filters.push((r) => r[c] !== v); return b; },
      in(c, a) { q.filters.push((r) => (a || []).includes(r[c])); return b; },
      is(c, v) { q.filters.push((r) => (r[c] === undefined ? null : r[c]) === v); return b; },
      or() { return b; },
      order(c, o) { q.order = { c, asc: !o || o.ascending !== false }; return b; },
      range(a, z) { q.range = [a, z]; return b; },
      limit(n) { q.lim = n; return b; },
      single() { q.mode = "single"; return b; },
      maybeSingle() { q.mode = "maybe"; return b; },
      upsert(rows, o) { q.op = "upsert"; q.payload = Array.isArray(rows) ? rows : [rows]; q.opts = o || {}; return b; },
      insert(rows) { q.op = "insert"; q.payload = Array.isArray(rows) ? rows : [rows]; return b; },
      update(o) { q.op = "update"; q.payload = o; return b; },
      then(ok, fail) {
        stats.inflight++;
        return Promise.resolve().then(() => ausfuehren(q)).finally(() => { stats.inflight--; }).then(ok, fail);
      },
    };
    return b;
  }
  fake.client = {
    from: bauer,
    rpc(name, args) {
      let data = null;
      if (name === "termine_endgueltig_weg") { if (window.__wegFehler) { const error = window.__wegFehler; return { then(ok, fail) { return Promise.resolve({ data: null, error }).then(ok, fail); } }; } data = (args.p_ids || []).filter((id) => (window.__weg || []).includes(id)); }
      if (name === "termine_nicht_mehr_meine") data = [];
      else if (name === "schueler_uebergabe_historie") data = { fahrstunden: [], pruefungen: [] };
      return { then(ok, fail) { return Promise.resolve({ data, error: null }).then(ok, fail); } };
    },
    auth: { getSession: async () => ({ data: { session: { user: { id: "fl-1" } } }, error: null }) },
  };
  window.__fake = fake;
  window.getSupa = () => fake.client;
  window.__toasts = [];
  if (!window.__toastOrig) window.__toastOrig = window.toast;
  window.toast = (m) => { window.__toasts.push(String(m)); try { window.__toastOrig(m); } catch (e) {} };
}

function grundzustand(opts) {
  ["_schuelerSyncDebounce", "_termineSyncDebounce", "_pruefungenSyncDebounce", "_saveSyncDebounce"].forEach((n) => {
    try { clearTimeout(eval(n)); } catch (e) {}
  });
  if (opts.speicher) ["serband-abgleich-v1", STORE_KEY, "serband-sync-stamp", "serband-db-defekt"].forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} });
  _authUser = { id: "fl-1" };
  _authProfile = { id: "fl-1", fahrschule_id: "fs-1", rolle: null };
  _pullOk = true;
  // Wie nach dem Login: die Abrufe sind gelaufen, die Brücken dürfen schreiben.
  try { _termineAbgerufen = true; _schuelerAbgerufen = true; _sitzungHatteDaten = false; } catch (e) {}
  try { _fsAgg = null; _fsPersonalBackup = null; } catch (e) {}
  try { _schuelerAbrufLaeuft = false; _schuelerFristen = {}; _bueroNotizen = {}; } catch (e) {}
  if (opts.db) DB = { students: [], lessons: [], exams: [], termine: [] };
}

/* ---------- Hilfen im Test ---------- */
async function lauf(ms = 4500) { // lässt die 4-s-Brücken laufen und wartet, bis die Attrappe ruhig ist
  await page.clock.runFor(ms);
  await page.waitForTimeout(120);
  await page.waitForFunction(() => !window.__fake || window.__fake.stats.inflight === 0);
  await page.waitForTimeout(60);
}
async function neu({ speicher = true, db = true } = {}) {
  try { await lauf(); } catch (e) {}
  await page.evaluate(attrappeEinbauen);
  await page.evaluate(`(${grundzustand.toString()})(${JSON.stringify({ speicher, db })})`);
  konsole = [];
}
const speichern = () => page.evaluate(() => save());
const bruecke = async () => { await speichern(); await lauf(); };
const tabelle = (n) => page.evaluate((t) => JSON.parse(JSON.stringify(window.__fake.T[t])), n);
const zeile = async (n, id) => (await tabelle(n)).find((r) => r.id === id);
const setzeTabelle = (n, rows) => page.evaluate(([t, r]) => { window.__fake.T[t] = r; }, [n, rows]);
const aendereZeile = (n, id, patch) => page.evaluate(([t, i, p]) => {
  const r = window.__fake.T[t].find((x) => x.id === i);
  if (!r) throw new Error("Zeile fehlt: " + i);
  if (p.aktualisiert_am === "+1s") p.aktualisiert_am = new Date(Date.now() + 1000).toISOString();
  Object.assign(r, p);
}, [n, id, patch]);
const zaehler = (art, t) => page.evaluate(([a, tt]) => window.__fake.stats[a][tt] || 0, [art, t]);
const zaehlerNull = () => page.evaluate(() => { const s = window.__fake.stats; s.upserts = {}; s.upsertAufrufe = {}; s.updates = {}; s.inserts = {}; });
const dbIds = (feld) => page.evaluate((f) => (DB[f] || []).map((x) => x.id), feld);
const ruf = (code) => page.evaluate(code);

const termin = (id, extra = {}) => Object.assign({ id, sid: null, date: "2026-11-03", von: "09:00", bis: "10:30", art: "fahrstunde", status: "geplant" }, extra);
const serverTermin = (id, extra = {}) => Object.assign({
  id, fahrschule_id: "fs-1", fahrlehrer_id: "fl-1", schueler_id: null, datum: "2026-11-04", von: "13:00", bis: "14:30",
  art: "fahrstunde", fahrzeug: null, status: "geplant", geloescht: false, payload: {}, aktualisiert_am: "2026-10-09T08:00:00.000Z",
}, extra);
const serverSchueler = (id, name, extra = {}) => Object.assign({
  id, fahrschule_id: "fs-1", fahrlehrer_id: "fl-1", name, telefon: "0151 0000000", status: "aktiv", ausbildung: {}, bogen_ausgefuellt: false,
  aktualisiert_am: "2026-10-09T08:00:00.000Z",
}, extra);
const setzeLokal = (feld, liste) => page.evaluate(([f, l]) => { DB[f] = l; }, [feld, liste]);

/* ===================== W46: Brücke überschreibt Büro nicht mehr (Fund 3 und 5) ===================== */
const faelle = [];
const fall = (name, fn) => faelle.push({ name, fn });
const lokalMit = (liste) => setzeLokal("lessons", liste);
const rufMit = (fn, arg) => page.evaluate(fn, arg);
const hinweise = () => ruf(() => window.__toasts.slice());
const lokal = (id) => rufMit((i) => { const l = (DB.lessons || []).find((x) => x.id === i); return l ? JSON.parse(JSON.stringify(l)) : null; }, id);
const lokalP = (id) => rufMit((i) => { const l = (DB.exams || []).find((x) => x.id === i); return l ? JSON.parse(JSON.stringify(l)) : null; }, id);
const aendereLokal = (id, p) => rufMit(([i, pp]) => { Object.assign(DB.lessons.find((x) => x.id === i), pp); }, [id, p]);
const pruefung = (id, extra = {}) => Object.assign({ id, sid: "S1", date: "2026-12-01", result: null, pruefer: "", attempt: 1, note: "" }, extra);

fall("3a Büro verschiebt, Handy ändert offline denselben Termin: Server behält Büro-Zeit, Handy übernimmt sie, Hinweis", async (f) => {
  await neu();
  await lokalMit([termin("X1"), termin("T1")]);
  await bruecke(); // beide kennen T1
  await aendereZeile("kalender_termine", "T1", { von: "15:00", bis: "16:30", aktualisiert_am: "+1s" }); // Büro verschiebt
  await aendereLokal("T1", { notiz: "offline geschrieben" }); // Handy ändert (offline), dann wieder Netz
  await bruecke();
  const z = await zeile("kalender_termine", "T1");
  if (z.von !== "15:00") f("Server-Zeile überschrieben: von=" + z.von + " (Büro-Verschiebung rückgängig gemacht)");
  const l = await lokal("T1");
  if (!l || l.von !== "15:00") f("Handy zeigt nicht den Büro-Stand: von=" + (l && l.von));
  if (!(await hinweise()).some((t) => /Büro|geändert/i.test(t))) f("kein Hinweis an den Fahrlehrer");
  await bruecke(); // kein Hin und Her
  const z2 = await zeile("kalender_termine", "T1");
  if (z2.von !== "15:00") f("zweiter Lauf überschreibt: von=" + z2.von);
});
fall("3b Büro löscht, Handy ändert offline: bleibt gelöscht, verschwindet auf dem Handy", async (f) => {
  await neu();
  await lokalMit([termin("X1"), termin("T2")]);
  await bruecke();
  await aendereZeile("kalender_termine", "T2", { geloescht: true, aktualisiert_am: "+1s" });
  await aendereLokal("T2", { notiz: "offline" });
  await bruecke();
  const z = await zeile("kalender_termine", "T2");
  if (z.geloescht !== true) f("gelöschter Termin wiederbelebt (geloescht=" + z.geloescht + ")");
  await ruf(() => pullTermineZuweisungen()); await lauf();
  if (await lokal("T2")) f("T2 nach dem Abruf noch auf dem Handy");
  const z2 = await zeile("kalender_termine", "T2");
  if (z2.geloescht !== true) f("nach dem Abruf wiederbelebt");
});
fall("3c Büro storniert (Papierkorb mit Storno-Vermerk), Handy ändert offline: Storno bleibt", async (f) => {
  await neu();
  await lokalMit([termin("X1"), termin("T3")]);
  await bruecke();
  await aendereZeile("kalender_termine", "T3", { geloescht: true, payload: { storno: { am: "2026-11-02", grund: "krank" } }, aktualisiert_am: "+1s" });
  await aendereLokal("T3", { status: "erledigt" });
  await bruecke();
  const z = await zeile("kalender_termine", "T3");
  if (z.geloescht !== true || !z.payload || !z.payload.storno) f("Storno weg: " + JSON.stringify({ g: z.geloescht, p: z.payload }));
});
fall("3d Eigene Löschung, danach Rückgängig: Termin ist wieder aktiv (kein Rückschritt)", async (f) => {
  await neu();
  await lokalMit([termin("X1"), termin("T4")]);
  await bruecke();
  const kopie = await lokal("T4");
  await lokalMit([termin("X1")]);
  await bruecke(); // Handy löscht T4 auf dem Server
  if ((await zeile("kalender_termine", "T4")).geloescht !== true) f("Vorbedingung: T4 nicht gelöscht");
  await rufMit((k) => { DB.lessons.push(k); }, kopie); // „Rückgängig“
  await bruecke();
  const z = await zeile("kalender_termine", "T4");
  if (z.geloescht !== false) f("Rückgängig nach eigener Löschung kommt nicht an (geloescht=" + z.geloescht + ")");
});
fall("3e Normalfall: nur das Handy ändert – geht hoch, kein Hinweis", async (f) => {
  await neu();
  await lokalMit([termin("X1"), termin("T5")]);
  await bruecke();
  await aendereLokal("T5", { von: "11:00", bis: "12:30" });
  await bruecke();
  const z = await zeile("kalender_termine", "T5");
  if (z.von !== "11:00") f("eigene Änderung nicht hochgeladen: von=" + z.von);
  if ((await hinweise()).some((t) => /Büro.*geändert|inzwischen/i.test(t))) f("falscher Konflikt-Hinweis: " + (await hinweise()).join(" | "));
});
fall("3f Unterschrift offline, Büro ändert eine Notiz: Unterschrift geht trotzdem hoch", async (f) => {
  await neu();
  await lokalMit([termin("X1"), termin("T6")]);
  await bruecke();
  await aendereZeile("kalender_termine", "T6", { payload: { notiz: "Büro" }, aktualisiert_am: "+1s" });
  await aendereLokal("T6", { signed: true, signedAt: "2026-11-03", signatureSnap: "data:image/png;base64,AAA" });
  await bruecke();
  const z = await zeile("kalender_termine", "T6");
  if (!z.payload || z.payload.signed !== true) f("Unterschrift ging verloren: " + JSON.stringify(z.payload));
});
fall("3g Prüfung: Büro löscht, Handy ändert offline: bleibt gelöscht, im Sync-Fenster sichtbar", async (f) => {
  await neu();
  await setzeLokal("exams", [pruefung("P1"), pruefung("P0")]);
  await bruecke();
  await aendereZeile("kalender_pruefungen", "P1", { geloescht: true, aktualisiert_am: "+1s" });
  await ruf(() => { DB.exams.find((e) => e.id === "P1").note = "offline"; });
  await bruecke();
  const z = await zeile("kalender_pruefungen", "P1");
  if (z.geloescht !== true) f("gelöschte Prüfung wiederbelebt");
});
fall("3h Prüfung: Büro korrigiert Ergebnis, Handy ändert Notiz offline: Büro-Ergebnis bleibt", async (f) => {
  await neu();
  await setzeLokal("exams", [pruefung("P2", { result: "fail" }), pruefung("P0")]);
  await bruecke();
  await aendereZeile("kalender_pruefungen", "P2", { result: "pass", payload: { buero_korrektur_am: "2026-11-02T10:00:00Z", note: "" }, aktualisiert_am: "+1s" });
  await ruf(() => { DB.exams.find((e) => e.id === "P2").note = "offline"; });
  await bruecke();
  const z = await zeile("kalender_pruefungen", "P2");
  if (z.result !== "pass") f("Büro-Korrektur überschrieben: result=" + z.result);
});
fall("5a Handy löscht offline, Büro hat den Termin inzwischen verschoben: nicht gelöscht, kommt zurück, Hinweis", async (f) => {
  await neu();
  await lokalMit([termin("X1"), termin("T7")]);
  await bruecke();
  await aendereZeile("kalender_termine", "T7", { von: "16:00", bis: "17:30", aktualisiert_am: "+1s" });
  await lokalMit([termin("X1")]); // offline gelöscht
  await bruecke();
  const z = await zeile("kalender_termine", "T7");
  if (z.geloescht) f("vom Büro geänderter Termin gelöscht");
  await ruf(() => pullTermineZuweisungen()); await lauf();
  const l = await lokal("T7");
  if (!l || l.von !== "16:00") f("Termin kommt nicht mit Büro-Stand zurück: " + JSON.stringify(l && { von: l.von }));
  if (!(await hinweise()).some((t) => /Büro|geändert/i.test(t))) f("kein Hinweis");
});
fall("5b Handy löscht, Büro hat nichts geändert: gelöscht (kein Rückschritt)", async (f) => {
  await neu();
  await lokalMit([termin("X1"), termin("T8")]);
  await bruecke();
  await lokalMit([termin("X1")]);
  await bruecke();
  const z = await zeile("kalender_termine", "T8");
  if (z.geloescht !== true) f("eigene Löschung kommt nicht an");
});

fall("6 Sync-Punkt: Brücke bricht ab, ohne zu senden (anderes Konto im Speicher) – nicht grün", async (f) => {
  await neu();
  await lokalMit([termin("X1"), termin("T9")]);
  await bruecke();
  const ergebnis = await ruf(async () => {
    const alt = localStorage.getItem(OWNER_KEY); localStorage.setItem(OWNER_KEY, "fremd");
    const kan = ["schueler", "termine", "pruefungen"];
    try {
      DB.lessons.find((l) => l.id === "T9").von = "07:00";
      _syncSchuelerBridge(0); _syncTermineBridge(0); _syncPruefungenBridge(0);
      return kan;
    } finally { window.__ownerAlt = alt; }
  }).catch(() => null);
  await page.clock.runFor(100); await page.waitForTimeout(150);
  const zust = await ruf(() => { const K = SYNC._intern().K; const o = {}; ["schueler", "termine", "pruefungen"].forEach((k) => { o[k] = { fehler: K[k].fehler && K[k].fehler.text, offen: K[k].offen }; }); if (window.__ownerAlt !== undefined) { if (window.__ownerAlt === null) localStorage.removeItem(OWNER_KEY); else localStorage.setItem(OWNER_KEY, window.__ownerAlt); } return o; });
  ["schueler", "termine", "pruefungen"].forEach((k) => { if (!zust[k].fehler) f(k + ": gilt als angekommen, obwohl nichts gesendet wurde " + JSON.stringify(zust[k])); });
  const z = await zeile("kalender_termine", "T9");
  if (z.von === "07:00") f("Vorbedingung verletzt: Brücke hat doch gesendet");
});

/* ---------- Fund 1 und 7: Speicher voll / ohne gemeinsamen Stand, mit echtem Neustart der Seite ---------- */
function vollMachen() {
  if (!window.__vollOrig) {
    const orig = Storage.prototype.setItem; window.__vollOrig = orig;
    // Wie ein voller Gerätespeicher: große Einträge (der ganze Stand, die Basis, Kopien) scheitern, kleine (Gedächtnis, Zeitstempel) nicht –
    // genau die gefährliche Mischung.
    Storage.prototype.setItem = function (k, v) {
      if (window.__voll && (k === "serband-app-v1" || k === "serband-snapbasis-v1" || String(v).length > 5000)) { const e = new Error("QuotaExceededError"); e.name = "QuotaExceededError"; throw e; }
      return orig.call(this, k, v);
    };
  }
  window.__voll = true;
}
async function sauber() {
  await neu();
  await ruf(() => { ["serband-snapbasis-v1", "kompass-speicher-voll-v1", "kompass-ungesendet-v1", "kompass-vor-cloud-v1", "kompass-konflikte-v1", "kompass-tab-v1"].forEach((k) => localStorage.removeItem(k)); window.__voll = false; window.__fake.T.snapshots = []; _basisRam = null; _stempelRam = null; });
}
async function neustart({ voll = false, ohneBasis = false } = {}) {
  await lauf();
  const T = await ruf(() => JSON.parse(JSON.stringify(window.__fake.T)));
  await page.reload(); await page.waitForTimeout(1200); // (der volle Speicher bleibt bis zum Entladen voll – auch pagehide schreibt nichts)
  if (ohneBasis) await ruf(() => { localStorage.removeItem("serband-snapbasis-v1"); });
  await page.evaluate(attrappeEinbauen);
  await rufMit((t) => { Object.assign(window.__fake.T, t); }, T);
  if (voll) await page.evaluate(vollMachen);
  await page.evaluate(`(${grundzustand.toString()})(${JSON.stringify({ speicher: false, db: false })})`);
  await ruf(() => { _pullOk = false; _termineAbgerufen = false; _schuelerAbgerufen = false; });
  if (process.env.W46_DEBUG) console.log("  nach Neustart lokal:", await ruf(() => ({ voll: localStorage.getItem("kompass-speicher-voll-v1"), unges: localStorage.getItem("kompass-ungesendet-v1"), ids: (DB.lessons || []).map((l) => l.id), stamp: localStorage.getItem("serband-sync-stamp"), basis: !!localStorage.getItem("serband-snapbasis-v1"), mem: Object.keys(JSON.parse(localStorage.getItem("serband-abgleich-v1") || "{}").termine || {}), cloud: window.__fake.T.snapshots[0] && window.__fake.T.snapshots[0].updated_at })));
  await ruf(async () => { await pullFromCloud(); });
  if (process.env.W46_DEBUG) console.log("  nach pullFromCloud:", await ruf(() => ({ ids: (DB.lessons || []).map((l) => l.id), pullOk: _pullOk })));
  await ruf(async () => { await pullTermineZuweisungen(); });
  await speichern(); await lauf(); await lauf();
}
const cloudIds = () => ruf(() => { const r = window.__fake.T.snapshots[0]; return r ? (r.data.lessons || []).map((l) => l.id) : []; });

for (const voll of [false, true]) fall("1" + (voll ? "b" : "a") + " Speicher voll: neuer Termin geht hoch, nach Neustart (Speicher " + (voll ? "weiter voll" : "wieder frei") + ") geht nichts verloren", async (f) => {
  await sauber();
  await lokalMit([termin("X1"), termin("L1")]);
  await speichern(); await lauf(); // Cloud und Büro kennen X1, L1
  await page.evaluate(vollMachen);
  await ruf(() => { DB.lessons.push({ id: "L2", sid: null, date: "2026-11-05", von: "08:00", bis: "09:30", art: "fahrstunde", status: "geplant" }); });
  await speichern(); await lauf();
  if (!(await zeile("kalender_termine", "L2"))) f("Vorbedingung: L2 nicht beim Büro angekommen");
  if (!(await cloudIds()).includes("L2")) f("Vorbedingung: L2 nicht in der Cloud");
  await neustart({ voll });
  const z = await zeile("kalender_termine", "L2");
  if (!z || z.geloescht) f("L2 beim Büro gelöscht: " + JSON.stringify(z && z.geloescht));
  if (!(await cloudIds()).includes("L2")) f("L2 in der Cloud überschrieben (alter Stand hochgeladen): " + (await cloudIds()));
  if (!(await dbIds("lessons")).includes("L2")) f("L2 nach dem Neustart nicht auf dem Handy: " + (await dbIds("lessons")));
});
fall("7a Ohne gemeinsamen Stand: ungesendete Änderung bleibt, neuer Stand vom anderen Gerät kommt dazu, Kopie gesichert", async (f) => {
  await sauber();
  await lokalMit([termin("X1"), termin("L1")]);
  await speichern(); await lauf();
  // offline: neuer Termin L4, Hochladen klappt nicht (Cloud noch nicht gelesen)
  await ruf(() => { _pullOk = false; DB.lessons.push({ id: "L4", sid: null, date: "2026-11-06", von: "08:00", bis: "09:30", art: "fahrstunde", status: "geplant" }); save(); });
  // anderes Gerät speichert inzwischen L3
  await ruf(() => { const r = window.__fake.T.snapshots[0]; r.data.lessons.push({ id: "L3", sid: null, date: "2026-11-07", von: "08:00", bis: "09:30", art: "fahrstunde", status: "geplant" }); r.updated_at = new Date(Date.now() + 60000).toISOString(); });
  await neustart({ ohneBasis: true });
  const ids = await dbIds("lessons");
  if (!ids.includes("L4")) f("ungesendeter Termin L4 vom Cloud-Stand ersetzt: " + ids);
  if (!ids.includes("L3")) f("L3 vom anderen Gerät fehlt: " + ids);
  if (!(await cloudIds()).includes("L4")) f("L4 nicht in der Cloud: " + (await cloudIds()));
  const kopie = await ruf(() => localStorage.getItem("kompass-vor-cloud-v1"));
  if (process.env.W46_DEBUG) console.log("  voll-Merker:", await ruf(() => localStorage.getItem("kompass-speicher-voll-v1")));
  if (!kopie || !/L4/.test(kopie)) f("keine Kopie des Gerätestands vor dem Zusammenführen");
});
fall("7b Ohne gemeinsamen Stand, nichts ungesendet: Cloud gilt wie bisher (auf dem anderen Gerät gelöscht bleibt gelöscht)", async (f) => {
  await sauber();
  await lokalMit([termin("X1"), termin("L1"), termin("L5", { von: "12:00", bis: "13:30" })]);
  await speichern(); await lauf();
  await aendereZeile("kalender_termine", "L5", { geloescht: true, aktualisiert_am: "+1s" }); // das andere Gerät hat L5 gelöscht (Brücke)
  await ruf(() => { const r = window.__fake.T.snapshots[0]; r.data.lessons = r.data.lessons.filter((l) => l.id !== "L5"); r.updated_at = new Date(Date.now() + 60000).toISOString(); });
  await neustart({ ohneBasis: true });
  const ids = await dbIds("lessons");
  if (ids.includes("L5")) f("auf dem anderen Gerät gelöschter Termin L5 ist wieder da: " + ids);
});

fall("2 Zwei Fenster (App + Browser): ein Termin aus dem einen Fenster geht durch das andere nicht verloren – oder es gibt einen klaren Hinweis", async (f) => {
  await sauber();
  await lokalMit([termin("X1"), termin("L1")]);
  await speichern(); await lauf();
  const B = await ctx.newPage();
  B.on("pageerror", (e) => konsole.push("B: " + String(e)));
  await B.route(/vendor\/supabase-js|fonts\.(googleapis|gstatic)/, (r) => r.abort());
  await B.goto(basis + "index.html"); await B.waitForTimeout(1200);
  await B.evaluate(attrappeEinbauen);
  await B.evaluate(`(${grundzustand.toString()})(${JSON.stringify({ speicher: false, db: false })})`);
  // Fenster A (das zuerst offene) legt einen Termin an
  await ruf(() => { DB.lessons.push({ id: "L2", sid: null, date: "2026-11-08", von: "08:00", bis: "09:30", art: "fahrstunde", status: "geplant" }); save(); });
  await page.waitForTimeout(100);
  const hinweisA = await ruf(() => { const e = document.getElementById("w46TabHinweis"); return !!(e && e.getBoundingClientRect().height > 0); });
  // Fenster B (alter Stand im Arbeitsspeicher) ändert etwas anderes und speichert
  await B.evaluate(() => { DB.lessons.find((l) => l.id === "L1").notiz = "aus B"; save(); });
  const gespeichert = await ruf(() => JSON.parse(localStorage.getItem(STORE_KEY) || "{}").lessons.map((l) => l.id));
  if (!gespeichert.includes("L2") && !hinweisA) f("L2 aus Fenster A ist im Gerätespeicher überschrieben, ohne Hinweis in A: " + gespeichert);
  if (gespeichert.includes("L2") && hinweisA) f("Hinweis in A, obwohl gespeichert");
  const hinweisB = await B.evaluate(() => { const e = document.getElementById("w46TabHinweis"); return !!(e && e.getBoundingClientRect().height > 0); });
  if (hinweisB) f("Hinweis im aktiven Fenster B");
  if (!gespeichert.includes("L1") || !(JSON.parse(await ruf(() => localStorage.getItem(STORE_KEY))).lessons.find((l) => l.id === "L1") || {}).notiz) f("Speichern im aktiven Fenster B klappt nicht");
  await B.close();
  // Zurück in A: „Hier nutzen“ lädt neu und übernimmt
  if (hinweisA) {
    await ruf(() => document.querySelector("#w46TabHinweis button").click());
    await page.waitForTimeout(1500);
    const ids = await ruf(() => (DB.lessons || []).map((l) => l.id));
    if (!ids.includes("L1")) f("nach „Hier nutzen“ fehlt der Stand: " + ids);
    await page.evaluate(attrappeEinbauen);
  }
});

fall("2b Zwei Fenster, Büro ohne eigenen Stand: kein Hinweisbalken, kein Neuladen; mit offenem Blatt beim Zurückkommen Hinweis statt Neuladen", async (f) => {
  await sauber();
  await ruf(() => { _authProfile = { id: "fl-1", fahrschule_id: "fs-1", rolle: "buero" }; window.__marke = 1; });
  const B = await ctx.newPage();
  await B.route(/vendor\/supabase-js|fonts\.(googleapis|gstatic)/, (r) => r.abort());
  await B.goto(basis + "index.html"); await B.waitForTimeout(1200);
  await ruf(() => { _tabHinweis(); document.dispatchEvent(new Event("visibilitychange")); });
  await page.waitForTimeout(400);
  const r1 = await ruf(() => ({ balken: !!document.getElementById("w46TabHinweis"), marke: window.__marke }));
  if (r1.balken) f("Büro: Hinweisbalken");
  if (r1.marke !== 1) f("Büro: Fenster wurde neu geladen");
  // Fahrlehrer mit offenem Blatt: anderes Fenster übernimmt, Rückkehr → Hinweis statt Neuladen
  await ruf(() => { _authProfile = { id: "fl-1", fahrschule_id: "fs-1", rolle: null }; openSheet("<div>Test</div>"); });
  await B.reload(); await B.waitForTimeout(800);
  await ruf(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(400);
  const r2 = await ruf(() => ({ balken: !!document.getElementById("w46TabHinweis"), marke: window.__marke }));
  if (r2.marke !== 1) f("offenes Blatt: Fenster wurde neu geladen (Eingabe weg)");
  if (!r2.balken) f("offenes Blatt: kein Hinweis");
  await B.close();
  await ruf(() => { try { closeSheet(); } catch (e) {} const h = document.getElementById("w46TabHinweis"); if (h) h.remove(); _tabUebernehmen(); });
});

fall("P1 Prüf-Team: Büro korrigiert Ergebnis, Handy übernimmt es (Büro-Korrektur) – kein dauerhafter Sync-Fehler", async (f) => {
  await neu();
  await setzeLokal("exams", [pruefung("P3", { result: "fail" }), pruefung("P0")]);
  await bruecke();
  await aendereZeile("kalender_pruefungen", "P3", { result: "pass", payload: { buero_korrektur_am: "2026-11-02T10:00:00Z", note: "" }, aktualisiert_am: "+1s" });
  await ruf(() => { const e = DB.exams.find((x) => x.id === "P3"); e.result = "pass"; e.bueroKorrekturAm = "2026-11-02T10:00:00Z"; }); // wie _ptBueroErgebnisse
  await bruecke(); await bruecke();
  const abg = await ruf(() => Object.keys(SYNC._intern().S.abgelehnt).filter((k) => /P3/.test(k)));
  if (abg.length) f("P3 bleibt im Sync-Fenster als nicht angekommen: " + abg);
  if ((await hinweise()).some((t) => /Prüfung/.test(t))) f("Konflikt-Hinweis zur Prüfung, obwohl Ergebnis gleich");
});
fall("P2 Prüf-Team: Büro-Stand übernommen, lokales Zusatzfeld fällt weg – kein Hin und Her im Abruf", async (f) => {
  await neu();
  await lokalMit([termin("X1"), termin("T10")]);
  await bruecke();
  await aendereZeile("kalender_termine", "T10", { von: "15:00", bis: "16:30", aktualisiert_am: "+1s" });
  await aendereLokal("T10", { notiz: "nur offline" });
  await bruecke();
  await ruf(() => { window.__toasts = []; });
  for (let i = 0; i < 3; i++) { await ruf(() => pullTermineZuweisungen()); await lauf(); }
  const t = await hinweise();
  if (t.some((x) => /aktualisiert/.test(x))) f("Abruf übernimmt den Termin immer wieder: " + t.join(" | "));
  const l = await lokal("T10");
  if (l && l.notiz) f("Zusatzfeld nur auf dem Handy stehen geblieben");
});
fall("P3 Prüf-Team: Termin wurde einem anderen Fahrlehrer gegeben (Leitung sieht die Zeile) – nicht zurückgeholt", async (f) => {
  await neu();
  await lokalMit([termin("X1"), termin("T11")]);
  await bruecke();
  await aendereZeile("kalender_termine", "T11", { fahrlehrer_id: "fl-2", aktualisiert_am: "+1s" });
  await ruf(() => { window.__fake.T.kalender_termine.find((r) => r.id === "T11").fahrlehrer_id = "fl-2"; });
  await aendereLokal("T11", { notiz: "offline" });
  await bruecke();
  const z = await zeile("kalender_termine", "T11");
  if (z.fahrlehrer_id !== "fl-2") f("Termin auf sich zurückgeschrieben: fahrlehrer_id=" + z.fahrlehrer_id);
});

fall("R1 Richter: nur Durchfallgründe an einer hochgeladenen Prüfung nachgetragen – kommen beim Büro an", async (f) => {
  await neu();
  await setzeLokal("exams", [pruefung("P4", { result: "fail", faults: [] }), pruefung("P0")]);
  await bruecke();
  await ruf(() => { DB.exams.find((x) => x.id === "P4").faults = ["vorfahrt"]; });
  await bruecke();
  const z = await zeile("kalender_pruefungen", "P4");
  if (!z.payload || !Array.isArray(z.payload.faults) || !z.payload.faults.includes("vorfahrt")) f("Durchfallgründe nicht beim Büro: " + JSON.stringify(z.payload));
});
fall("R2 Richter: erst Konflikt gemeldet, dann übernimmt das Handy die Büro-Korrektur – roter Eintrag verschwindet", async (f) => {
  await neu();
  await setzeLokal("exams", [pruefung("P5", { result: "fail" }), pruefung("P0")]);
  await bruecke();
  await aendereZeile("kalender_pruefungen", "P5", { result: "pass", payload: { buero_korrektur_am: "2026-11-02T10:00:00Z", note: "" }, aktualisiert_am: "+1s" });
  await ruf(() => { DB.exams.find((x) => x.id === "P5").note = "offline"; });
  await bruecke(); // Konflikt (Ergebnis verschieden)
  const vorher = await ruf(() => Object.keys(SYNC._intern().S.abgelehnt).filter((k) => /P5/.test(k)).length);
  if (!vorher) f("Vorbedingung: Konflikt nicht gemeldet");
  await ruf(() => { const e = DB.exams.find((x) => x.id === "P5"); e.result = "pass"; e.bueroKorrekturAm = "2026-11-02T10:00:00Z"; });
  await bruecke(); await bruecke();
  const nachher = await ruf(() => Object.keys(SYNC._intern().S.abgelehnt).filter((k) => /P5/.test(k)));
  if (nachher.length) f("roter Eintrag bleibt: " + nachher);
  const z = await zeile("kalender_pruefungen", "P5");
  if (z.result !== "pass") f("Büro-Ergebnis überschrieben: " + z.result);
});

fall("P7a Termin offline geändert, inzwischen endgültig gelöscht: kommt NICHT zurück, verschwindet am Handy", async (f) => {
  await neu(); await setzeLokal("lessons", [termin("W1"), termin("W2", { von: "12:00", bis: "13:30" })]); await bruecke();
  await ruf(() => { window.__weg = ["W1"]; window.__wegFehler = null; const T = window.__fake.T; T.kalender_termine = T.kalender_termine.filter((r) => r.id !== "W1"); DB.lessons.find((x) => x.id === "W1").note = "im Funkloch"; });
  await bruecke();
  if (await zeile("kalender_termine", "W1")) f("endgültig Gelöschtes wieder angelegt");
  if (await ruf(() => DB.lessons.some((x) => x.id === "W1"))) f("liegt noch am Handy");
  if (!(await zeile("kalender_termine", "W2"))) f("anderer Termin verschwunden");
});
fall("P7b dasselbe mit frischer Unterschrift: bleibt gelöscht (ohne Ausnahme)", async (f) => {
  await neu(); await setzeLokal("lessons", [termin("W3"), termin("W4", { von: "12:00", bis: "13:30" })]); await bruecke();
  await ruf(() => { window.__weg = ["W3"]; const T = window.__fake.T; T.kalender_termine = T.kalender_termine.filter((r) => r.id !== "W3"); DB.lessons.find((x) => x.id === "W3").signed = true; });
  await bruecke();
  if (await zeile("kalender_termine", "W3")) f("wieder angelegt");
});
fall("P7c fehlt auf dem Server, aber nicht endgültig gelöscht; und neuer Termin: wird wie bisher hochgeladen", async (f) => {
  await neu(); await setzeLokal("lessons", [termin("W5"), termin("W6", { von: "12:00", bis: "13:30" })]); await bruecke();
  await ruf(() => { window.__weg = []; const T = window.__fake.T; T.kalender_termine = T.kalender_termine.filter((r) => r.id !== "W5"); DB.lessons.find((x) => x.id === "W5").note = "geändert"; });
  await bruecke();
  if (!(await zeile("kalender_termine", "W5"))) f("nicht hochgeladen");
});
fall("P7e Backup eingespielt (ohne Gedächtnis und Zeitstempel): endgültig Gelöschtes kommt nicht zurück, Neues schon", async (f) => {
  await neu(); await ruf(() => { window.__weg = ["W9"]; window.__wegFehler = null; });
  await setzeLokal("lessons", [termin("W9"), termin("W10", { von: "12:00", bis: "13:30" })]); await bruecke();
  if (await zeile("kalender_termine", "W9")) f("aus dem Backup wieder angelegt");
  if (await ruf(() => DB.lessons.some((x) => x.id === "W9"))) f("steht noch am Handy");
  if (!(await zeile("kalender_termine", "W10"))) f("neuer Termin nicht hochgeladen");
});
fall("P7f Geist aus dem Cloud-Stand eines anderen Geräts: der Abruf entfernt ihn", async (f) => {
  await neu(); await setzeLokal("lessons", [termin("W12", { von: "12:00", bis: "13:30" })]); await bruecke();
  await ruf(() => { window.__weg = ["W11"]; DB.lessons.push({ ...DB.lessons[0], id: "W11", _syncedAt: undefined }); return pullTermineZuweisungen(); });
  if (await ruf(() => DB.lessons.some((x) => x.id === "W11"))) f("Geist bleibt im Kalender");
  if (!(await ruf(() => DB.lessons.some((x) => x.id === "W12")))) f("anderer Termin weg");
  await ruf(() => { window.__weg = []; });
});
fall("P7d Abfrage scheitert (Netz): nichts schreiben, nichts verlieren; Funktion fehlt (alte Datenbank): wie bisher", async (f) => {
  await neu(); await setzeLokal("lessons", [termin("W7"), termin("W8", { von: "12:00", bis: "13:30" })]); await bruecke();
  await ruf(() => { window.__weg = ["W7"]; window.__wegFehler = { code: "", message: "Failed to fetch" }; const T = window.__fake.T; T.kalender_termine = T.kalender_termine.filter((r) => r.id !== "W7"); DB.lessons.find((x) => x.id === "W7").note = "x"; });
  await bruecke();
  if (await zeile("kalender_termine", "W7")) f("trotz Lesefehler geschrieben");
  if (!(await ruf(() => DB.lessons.some((x) => x.id === "W7")))) f("trotz Lesefehler am Handy entfernt");
  await ruf(() => { window.__wegFehler = { code: "PGRST202", message: "Could not find the function" }; });
  await bruecke();
  if (!(await zeile("kalender_termine", "W7"))) f("ohne Funktion nicht hochgeladen");
  await ruf(() => { window.__wegFehler = null; window.__weg = []; });
});

let rot = 0;
for (const { name, fn } of faelle) {
  const probleme = [];
  try { await fn((t) => probleme.push(t)); } catch (e) { probleme.push("Testfehler: " + String(e.message || e).split("\n")[0]); }
  if (konsole.length) probleme.push("JS-Fehler: " + konsole.join(" | "));
  if (probleme.length) { rot++; console.log("ROT   " + name); probleme.forEach((p) => console.log("        - " + p)); }
  else console.log("GRÜN  " + name);
}
await browser.close(); server.close();
console.log(rot ? `❌ ${rot} Fall/Fälle rot` : `✅ W46-Abgleich: alle ${faelle.length} Fälle grün`);
process.exit(rot ? 1 : 0);
