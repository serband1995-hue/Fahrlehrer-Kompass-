// Storniert-Test App (S1, v218, 🗣 Serband 25.12.2026: gefahrene und unterschriebene Stunden behalten, trotzdem löschen können).
// Regel: Begonnene Stunde mit Schüler → Fenster „Hat die Stunde stattgefunden?“, danach der Grund. Unterschriebene → nur Grund.
//        Ja oder unterschrieben: bleibt auf dem Server als „storniert“. Nein: wie bisher 7 Tage im Papierkorb.
// Handy 360 px, Attrappe der Datenbank im Arbeitsspeicher (mit nachgebautem Auslöser aus 20261225_s1_01), nur erfundene „Muster“-Namen.
// Die Uhr steht auf Fr 11.12.2026, 10:30 Uhr und läuft weiter; Sprünge über page.clock.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/storniert-app-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = process.env.KOMPASS_ROOT || join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" });
    res.end(await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad)));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const NUR = (process.env.NUR || "").split(",").filter(Boolean); // z. B. NUR=S1,S8

let fehler = 0, ok = 0;
async function pruefe(id, text, fn) {
  if (NUR.length && !NUR.includes(id)) return;
  let r; try { r = await fn(); } catch (e) { r = "Ausnahme: " + String(e.message || e).split("\n")[0]; }
  if (Array.isArray(r)) r = r.length ? r.join("; ") : undefined;
  if (r === undefined || r === null || r === true) { ok++; console.log(`ok  ${id} ${text}`); } else { fehler++; console.log(`FEHLER  ${id} ${text}: ${r}`); }
}
const warte = (p, ms = 300) => p.waitForTimeout(ms);
const FS = "fs-muster", HEUTE = "2026-12-11", GESTERN = "2026-12-10", MORGEN = "2026-12-12";
const J = (x) => JSON.stringify(x);

async function starteApp(prof, tabellen, breite = 360) {
  const ctx = await browser.newContext({ viewport: { width: breite, height: 780 }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
  await ctx.addInitScript(() => { try { localStorage.setItem("serband-theme", "light"); } catch (e) {} });
  const page = await ctx.newPage(); const js = [];
  page.on("pageerror", (e) => js.push(e.message));
  page.on("dialog", (d) => { js.push("Dialog: " + d.message().slice(0, 60)); d.dismiss().catch(() => {}); });
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  await page.clock.install({ time: new Date("2026-12-11T10:30:00+01:00") });
  await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 }); await warte(page, 600);
  await page.evaluate(async ({ prof, FS, tabellen }) => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    window.__schreib = []; window.__T = tabellen; window.__offline = false; window.__endg = []; window.__lf = KR.loeschFrage;
    const user = { id: "u-ich", email: "ich@example.org" };
    const profil = () => Object.assign({ id: "u-ich", name: "Ich Muster", email: user.email, fahrschule_id: FS, aktiv: true, agb_akzeptiert_version: typeof AGB_VERSION !== "undefined" ? AGB_VERSION : "1.0" }, prof);
    const kopie = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
    // Auslöser termin_papierkorb (S1), verkürzt: Kennzeichen setzen, Zurückholen nur 24 Stunden oder mit Vermerk in der Zeile
    function ausloeser(alt, neu) {
      const jetzt = Date.now(), v = neu.payload && neu.payload.storno, war = !!(alt && alt.geloescht);
      neu.payload = Object.assign({}, neu.payload); delete neu.payload.korrekturGrund;
      if (neu.geloescht) {
        if (war) { if (alt.storniert_am) return alt; } else {
          const f = window.__lf(neu); neu.geloescht_am = new Date(jetzt).toISOString();
          neu.storniert_am = f === "unterschrieben" || (f === "frage" && !(v && v.stattgefunden === false)) ? neu.geloescht_am : null;
        }
        return neu;
      }
      if (war && alt.storniert_am && Date.parse(alt.storniert_am) < jetzt - 864e5 && !(v && typeof v === "object")) return alt;
      neu.geloescht_am = null; neu.storniert_am = null; delete neu.payload.storno; return neu;
    }
    function laufen(s) {
      if (window.__offline) return { data: null, error: { message: "TypeError: Failed to fetch" } };
      const T = window.__T; const rows = (T[s.tab] = T[s.tab] || []);
      if (s.art === "select") {
        if (s.tab === "fahrschulen") return { data: s.einzeln ? { id: FS, name: "Fahrschule Muster", aktiv: true, konfiguration: {} } : [], error: null };
        if (s.tab === "profiles") return { data: s.einzeln ? profil() : [profil(), { id: "u-anna", name: "Anna Muster", rolle: "fahrlehrer", fahrschule_id: FS, aktiv: true }], error: null };
        let l = rows.filter((r) => s.filt.every((f) => f(r)));
        if (s.bereich) l = l.slice(s.bereich[0], s.bereich[1] + 1);
        l = kopie(l);
        if (s.einzeln) return l.length ? { data: l[0], error: null } : (s.einzeln === "single" ? { data: null, error: { message: "keine Zeile" } } : { data: null, error: null });
        return { data: l, error: null, count: l.length };
      }
      const termin = s.tab === "kalender_termine"; let betroffen = [];
      const setze = (alt, w) => { const n = Object.assign({}, kopie(alt) || {}, kopie(w)); const e = termin ? ausloeser(alt, n) : n; if (alt) { if (e !== alt) { Object.keys(alt).forEach((k) => delete alt[k]); Object.assign(alt, e); } return alt; } rows.push(e); return e; };
      if (s.art === "update") betroffen = rows.filter((r) => s.filt.every((f) => f(r))).map((r) => setze(r, s.werte));
      else if (s.art === "delete") { betroffen = rows.filter((r) => s.filt.every((f) => f(r))); T[s.tab] = rows.filter((r) => !betroffen.includes(r)); }
      else for (const w0 of Array.isArray(s.werte) ? s.werte : [s.werte]) {
        const w = kopie(w0), alt = rows.find((r) => r.id === w.id);
        if (alt && s.art === "insert") return { data: null, error: { code: "23505", message: "doppelt" } };
        if (termin && alt && !w.geloescht && w.payload) delete w.payload.storno; // Upsert läuft in der Datenbank erst durch den INSERT-Auslöser
        betroffen.push(setze(alt || null, w));
      }
      window.__schreib.push({ tab: s.tab, art: s.art, werte: kopie(s.werte), ids: betroffen.map((r) => r.id) });
      return { data: s.nachher ? kopie(betroffen) : null, error: null };
    }
    const baue = (tab) => {
      const s = { tab, art: "select", filt: [], einzeln: null, werte: null, nachher: false, bereich: null };
      const q = new Proxy({}, { get: (_t, k) => {
        if (k === "then") return (ok, nein) => Promise.resolve(laufen(s)).then(ok, nein);
        if (k === "select") return () => { if (s.art !== "select") s.nachher = true; return q; };
        if (k === "eq") return (c, v) => { s.filt.push((r) => r[c] === v); return q; };
        if (k === "neq") return (c, v) => { s.filt.push((r) => r[c] !== v); return q; };
        if (k === "in") return (c, l) => { s.filt.push((r) => l.includes(r[c])); return q; };
        if (k === "gte") return (c, v) => { s.filt.push((r) => r[c] != null && r[c] >= v); return q; };
        if (k === "range") return (a, b) => { s.bereich = [a, b]; return q; };
        if (k === "single") return () => { s.einzeln = "single"; return q; };
        if (k === "maybeSingle") return () => { s.einzeln = "maybe"; return q; };
        if (["insert", "upsert", "update"].includes(k)) return (w) => { s.art = k; s.werte = w; return q; };
        if (k === "delete") return () => { s.art = "delete"; return q; };
        return () => q;
      } });
      return q;
    };
    const auth = { getUser: async () => ({ data: { user }, error: null }), getSession: async () => ({ data: { session: { user, access_token: "x" } }, error: null }), signOut: async () => ({ error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) };
    const rpc = async (n, a) => {
      if (window.__offline) return { data: null, error: { message: "TypeError: Failed to fetch" } };
      if (n === "termine_nicht_mehr_meine") return { data: [], error: null };
      if (n === "termine_endgueltig_weg") return { data: a.p_ids.filter((id) => window.__endg.includes(id) || (window.__T.kalender_termine || []).some((r) => r.id === id && r.storniert_am && Date.parse(r.storniert_am) < Date.now() - 864e5)), error: null };
      return { data: null, error: null };
    };
    const supa = { from: baue, rpc, auth, functions: { invoke: async () => ({ data: {}, error: null }) }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} };
    window.getSupa = () => supa;
    try { localStorage.clear(); localStorage.setItem(OWNER_KEY, user.id); } catch (e) {}
    _dbEigentuemer = user.id;
    ensureDB(); DB.students = []; DB.lessons = []; DB.exams = [];
    _authUser = user; window.__abs = [];
    window._notifyOnlineBookingChange = (id, typ) => { window.__abs.push([id, typ]); };
    window._onlineBuchungMelden = async (id, typ) => { window.__abs.push([id, typ]); return true; };
    await afterLogin(user);
  }, { prof, FS, tabellen });
  await warte(page, 1000);
  await page.evaluate(() => { for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) { e.classList.add("hidden"); e.style.display = "none"; } } document.getElementById("bueroNotizPopup")?.remove(); });
  return { ctx, page, js };
}
const ausbildungJS = () => { ensureAusbildungsplaene(); const c = DB.ausbildungsplaene.find((x) => x.standard) || DB.ausbildungsplaene[0];
  return { form: "B", created: Date.now(), plan: newPlan(), planId: c.id, planSnapshot: JSON.parse(JSON.stringify(c.stufen)), todos: [] }; };

// ---------- Fahrlehrer mit Fahrschule ----------
const A = await starteApp({ rolle: "fahrlehrer" }, {});
const p = A.page;
// frischer Stand: ein Schüler, eine Stunde „anker“ (damit der Kalender nie leer ist), alles schon beim Server
async function neu(stunden = [], { anker = true, hoch = true } = {}) {
  await p.evaluate(() => { closeSheet(); window.__offline = false; const t = document.getElementById("toast"); t.classList.remove("show", "undo"); t._undos = []; });
  await p.evaluate(({ ausb, stunden, anker, heute }) => {
    [_termineSyncDebounce, _schuelerSyncDebounce, _saveSyncDebounce].forEach(clearTimeout);
    ["kompass-storno-offen", "kompass-zurueck-offen", "kompass-absage-offen", "serband-abgleich-v1", "kompass-konflikte-v1"].forEach((k) => localStorage.removeItem(k));
    KR.loeschFrage = window.__lf; window.__T = {}; window.__endg = []; window.__abs.length = 0;
    DB.students = [Object.assign({ id: "sm1", name: "Erika Muster", telefon: "" }, eval("(" + ausb + ")")())];
    const l = (o) => Object.assign({ sid: "sm1", date: heute, von: "10:00", bis: "11:30", art: "fahrstunde", name: "", status: "geplant", note: "", fc: null }, o);
    DB.lessons = (anker ? [l({ id: "anker", date: "2026-12-20" })] : []).concat(stunden.map(l));
    _pullOk = true; _termineAbgerufen = true; _schuelerAbgerufen = true; save();
  }, { ausb: ausbildungJS.toString(), stunden, anker, heute: HEUTE });
  if (hoch) await bruecke();
  await p.evaluate(() => { window.__schreib.length = 0; });
}
const ruhig = async () => { for (let i = 0; i < 60; i++) { await warte(p, 50); if (await p.evaluate(() => !_brueckenLauf.size)) return; } };
const bruecke = async () => { await p.evaluate(() => _syncTermineBridge(0)); await warte(p, 60); await ruhig(); };
const abruf = () => p.evaluate(() => pullTermineZuweisungen());
const lokal = (id) => p.evaluate((id) => (DB.lessons || []).some((l) => l.id === id), id);
const merker = () => p.evaluate(() => JSON.parse(localStorage.getItem("kompass-storno-offen") || "{}"));
const zurueck = () => p.evaluate(() => JSON.parse(localStorage.getItem("kompass-zurueck-offen") || "{}"));
const zeile = (id) => p.evaluate((id) => JSON.parse(JSON.stringify((window.__T.kalender_termine || []).find((r) => r.id === id) || null)), id);
const geschrieben = (id) => p.evaluate((id) => window.__schreib.filter((x) => x.tab === "kalender_termine" && (x.ids || []).includes(id)), id);
const oeffne = async (id, q = p) => { await q.evaluate((id) => { closeSheet(); openEventSheet("lesson", id, "sm1"); }, id); await warte(q, 200); };
const loesche = async (id, q = p) => { await oeffne(id, q); await q.click("#esDelete"); await warte(q, 200); };
const antwort = (a, q = p) => q.click(`[data-stoantwort="${a}"]`);
const grund = (g, q = p) => q.click(`#stoGruende button:text-is("${g}")`); // wartet, bis die 600 ms vorbei sind
const rueckKnopf = () => p.evaluate(() => { const b = document.querySelector("#toast .ut-btn"); if (!b) return false; b.click(); return true; });
const sheetText = (q = p) => q.evaluate(() => (document.querySelector("#sheet") || {}).innerText || "");
const offen = (q = p) => q.evaluate(() => sheetOffen());
const offline = (an) => p.evaluate((an) => { window.__offline = an; }, an);
const vor = async (stunden) => { await p.clock.fastForward(stunden * 36e5); await warte(p, 100); await ruhig(); };
const uhrzurueck = () => p.clock.setSystemTime(new Date("2026-12-11T10:30:00+01:00"));
const kasten = (g = "ueberland") => p.evaluate((g) => (DB.students[0].plan.sonder[g] || []).map((o) => (o && o.iso) || null), g);
// Genau diese Felder gehen an die Datenbank – nichts mehr und nichts weniger
function vermerkPruefen(f, u, soll) {
  if (!u) { f.push("nichts geschrieben"); return; }
  const w = u.werte, v = (w.payload || {}).storno || {};
  if (w.geloescht !== true) f.push("geloescht nicht true");
  if (u.ids.length !== 1) f.push("trifft " + u.ids.length + " Zeilen");
  if (J(Object.keys(v).sort()) !== J(["am", "grund", "stattgefunden", "von"])) f.push("Felder im Vermerk: " + Object.keys(v));
  if (v.grund !== soll.grund || v.stattgefunden !== soll.stattgefunden || v.von !== "Ich Muster" || !(Date.parse(v.am) > 0)) f.push("Vermerk " + J(v));
}

await pruefe("S1", "laufende Stunde (online gebucht): Knopf „Stunde löschen“, Frage ohne Vorauswahl; Nein + Grund schreibt genau den Vermerk, keine Absage-Mail, nicht storniert", async () => {
  await neu([{ id: "a", onlineBookingId: "ob-a" }]); const f = [];
  await oeffne("a");
  if ((await p.textContent("#esDelete")).trim() !== "Stunde löschen") f.push("Knopf: " + (await p.textContent("#esDelete")));
  if (await p.$("#esMehrAbsagen")) f.push("„Weitere Termine mit absagen“ bei laufender Stunde");
  await p.click("#esDelete"); await warte(p, 200);
  const t = await sheetText();
  if (!/Stunde löschen/.test(t) || !/Erika Muster, 11\.12\.26, 10:00–11:30/.test(t) || !/Hat die Stunde stattgefunden\?/.test(t)) return ["Fenster: " + t.slice(0, 200)];
  if (await p.$('[data-stoantwort][aria-pressed="true"], [data-stogrund], #stoText')) f.push("Vorauswahl oder Gründe vor der Antwort");
  await antwort("nein");
  const n = await sheetText();
  if (!n.includes("Das Büro kann sie noch 7 Tage zurückholen. Danach ist sie für immer weg.") || !/keine Namen/.test(n)) f.push("Text bei Nein: " + n.slice(0, 300));
  const g = await p.evaluate(() => [...document.querySelectorAll("[data-stogrund]")].map((b) => b.textContent.trim())), soll = await p.evaluate(() => KR.LOESCH_GRUENDE.nein);
  if (J(g) !== J(soll)) f.push("Gründe: " + g);
  await grund("Ausgefallen"); await warte(p, 200);
  if (await lokal("a")) f.push("Stunde noch da");
  const tt = await p.evaluate(() => document.getElementById("toast").textContent); if (!/Stunde gelöscht/.test(tt) || /Absage/.test(tt)) f.push("Hinweis: " + tt);
  await bruecke();
  const alle = (await geschrieben("a")).filter((x) => x.werte.geloescht); if (alle.length !== 1) f.push(alle.length + " Löschungen geschrieben");
  vermerkPruefen(f, alle[0], { grund: "Ausgefallen", stattgefunden: false });
  const z = await zeile("a"); if (!z.geloescht || z.storniert_am) f.push("Zeile: " + J([z.geloescht, z.storniert_am]));
  await p.clock.fastForward(20000); await warte(p, 300); await bruecke(); await p.evaluate(() => _absagenNachholen()); await warte(p, 200);
  if ((await p.evaluate(() => window.__abs.length)) || (await p.evaluate(() => localStorage.getItem("kompass-absage-offen")))) f.push("Absage-Mail: " + J(await p.evaluate(() => window.__abs)));
  if ((await merker()).a) f.push("Merker bleibt liegen");
  return f;
});

await pruefe("S2", "gestrige Stunde, Ja: Texte und Gründe, genau der Vermerk, Datenbank behält sie als storniert, aus Kalender und nächstem Abruf weg", async () => {
  await uhrzurueck(); await neu([{ id: "b", date: GESTERN }]); const f = [];
  await loesche("b"); await antwort("ja"); const t = await sheetText();
  for (const s of ["Sie verschwindet aus Kalender und Akte und zählt nicht mehr mit. Gespeichert bleibt sie als „storniert“.", "Stimmt nur die Zeit oder der Schüler nicht? Dann ändere lieber den Termin."]) if (!t.includes(s)) f.push("fehlt: " + s);
  if (/7 Tage/.test(t)) f.push("Ja nennt die 7 Tage");
  const g = await p.evaluate(() => [...document.querySelectorAll("[data-stogrund]")].map((b) => b.textContent.trim())), soll = await p.evaluate(() => KR.LOESCH_GRUENDE.ja); if (J(g) !== J(soll)) f.push("Gründe: " + g);
  // Antwort ändern: die Gründe wechseln mit, getippter Text bleibt
  await p.fill("#stoText", "Kurz <b>geprüft</b>"); await antwort("nein"); await antwort("ja");
  if ((await p.inputValue("#stoText")) !== "Kurz <b>geprüft</b>") f.push("getippter Grund beim Wechsel verloren");
  if (await p.evaluate(() => document.querySelector('[data-stoantwort="nein"]').getAttribute("aria-pressed") === "true" || document.querySelector('[data-stoantwort="ja"]').getAttribute("aria-pressed") !== "true")) f.push("Auswahl falsch markiert");
  await p.click("#stoLos"); await warte(p, 200); await bruecke();
  vermerkPruefen(f, (await geschrieben("b")).find((x) => x.werte.geloescht), { grund: "Kurz <b>geprüft</b>", stattgefunden: true });
  if (!(await zeile("b")).storniert_am) f.push("nicht als storniert gekennzeichnet");
  await abruf(); if (await lokal("b")) f.push("kommt mit dem Abruf zurück");
  const h = await p.evaluate(() => DB.students[0].hist.filter((x) => x.typ === "storno").length); if (h !== 1) f.push(h + " Verlaufseinträge");
  return f;
});

await pruefe("S3", "künftige unterschriebene Stunde (online gebucht): keine Frage, Hinweis, stattgefunden:true, storniert; Absage-Mail wie bisher nach dem Rückgängig", async () => {
  await uhrzurueck(); await neu([{ id: "c", date: MORGEN, signed: true, signatureSnap: "data:image/png;base64,AAAA", signedAt: HEUTE, onlineBookingId: "ob-c" }]); const f = [];
  await loesche("c"); const t = await sheetText();
  if (await p.$("[data-stoantwort]")) f.push("wird gefragt");
  if (!t.includes("Der Schüler hat unterschrieben. Die Stunde bleibt deshalb als „storniert“ gespeichert.")) f.push("Hinweis fehlt: " + t.slice(0, 200));
  await grund("Doppelt eingetragen"); await warte(p, 200); await bruecke();
  vermerkPruefen(f, (await geschrieben("c")).find((x) => x.werte.geloescht), { grund: "Doppelt eingetragen", stattgefunden: true });
  if (!(await zeile("c")).storniert_am) f.push("nicht storniert");
  if (await p.evaluate(() => window.__abs.length)) f.push("Mail vor dem Ende des Rückgängig");
  for (let i = 0; i < 8 && !(await p.evaluate(() => window.__abs.length)); i++) { await p.clock.fastForward(4000); await warte(p, 200); }
  if (J(await p.evaluate(() => window.__abs)) !== J([["c", "cancelled"]])) f.push("Mail: " + J(await p.evaluate(() => window.__abs)));
  return f;
});

await pruefe("S4", "Fenster zu (nach Ja und getipptem Grund) ändert nichts: Stunde da, kein Merker, nichts geschrieben", async () => {
  await uhrzurueck(); await neu([{ id: "d" }]); const f = [];
  await loesche("d"); await antwort("ja"); await p.fill("#stoText", "doch nicht"); await warte(p, 700); await p.evaluate(() => document.getElementById("sheetScrim").click()); await warte(p, 300);
  if (await offen()) f.push("Fenster noch offen");
  await bruecke();
  if (!(await lokal("d"))) f.push("Stunde weg"); if (J(await merker()) !== "{}") f.push("Merker " + J(await merker()));
  if ((await geschrieben("d")).length || (await zeile("d")).geloescht) f.push("geschrieben");
  if (await p.evaluate(() => (DB.students[0].hist || []).some((h) => h.typ === "storno"))) f.push("Verlaufseintrag");
  return f;
});

await pruefe("S5", "Doppeltipp: direkt nach Nein (und direkt nach dem Öffnen bei Unterschriebenen) löscht kein Grund-Knopf und kein Enter; nach 600 ms geht es", async () => {
  await uhrzurueck(); await neu([{ id: "e" }, { id: "e2", date: MORGEN, signed: true }]); const f = [];
  // Zweiter Tipp auf „Stunde löschen“ trifft Ja oder Nein: keine Antwort
  await oeffne("e"); let a = await p.evaluate(() => { document.getElementById("esDelete").click(); const l = [...document.querySelectorAll("[data-stoantwort]")], zu = l.every((b) => b.disabled); l.forEach((b) => { b.click(); b.disabled = false; b.click(); b.disabled = true; }); return [zu, l.map((b) => b.getAttribute("aria-pressed")), !!document.querySelector("[data-stogrund]")]; });
  if (J(a) !== J([true, ["false", "false"], false])) f.push("Doppeltipp beantwortet die Frage: " + J(a));
  await warte(p, 750); if (await p.evaluate(() => [...document.querySelectorAll("[data-stoantwort]")].some((b) => b.disabled))) f.push("Ja und Nein bleiben gesperrt");
  const doppelt = () => { const b = document.querySelector("[data-stogrund]"); const gesperrt = b.disabled; b.click(); b.disabled = false; b.click(); b.disabled = gesperrt; // auch ohne graue Schaltfläche darf nichts passieren
    const t = document.getElementById("stoText"); t.value = "Tippfehler"; t.dispatchEvent(new Event("input")); t.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); const los = document.getElementById("stoLos").disabled; t.value = ""; return { gesperrt, los }; };
  let r = await p.evaluate(`(()=>{ document.querySelector('[data-stoantwort="nein"]').click(); return (${doppelt})(); })()`);
  if (!r.gesperrt || !r.los) f.push("nicht gesperrt: " + J(r));
  if (!(await lokal("e")) || J(await merker()) !== "{}" || !(await offen())) f.push("Doppeltipp hat gelöscht: " + J(await merker()));
  await warte(p, 750); if (await p.evaluate(() => document.querySelector("[data-stogrund]").disabled)) f.push("bleibt gesperrt");
  await grund("Ausgefallen"); await warte(p, 150); if (await lokal("e")) f.push("löscht nach der Sperre nicht");
  r = await p.evaluate(`(()=>{ closeSheet(); openStornoSheet("e2", ()=>{}); return (${doppelt})(); })()`);
  if (!r.gesperrt || !r.los || !(await lokal("e2"))) f.push("unterschrieben: " + J(r));
  return f;
});

await pruefe("S6", "nie hochgeladene Stunde: Ja und unterschrieben warten 20 Tage im Merker und werden dann als gelöschte Zeile angelegt; Nein lädt nichts hoch; von Hand endgültig Gelöschtes kommt nicht wieder", async () => {
  await uhrzurueck(); await neu([]); const f = [];
  await offline(true);
  await p.evaluate(({ GESTERN, MORGEN }) => { const l = (o) => Object.assign({ sid: "sm1", date: GESTERN, von: "10:00", bis: "11:30", art: "fahrstunde", name: "", status: "geplant", note: "Merkzettel", fc: null }, o);
    DB.lessons.push(l({ id: "nja" }), l({ id: "nnein" }), l({ id: "nsig", date: MORGEN, signed: true, signatureSnap: "data:image/png;base64,AAAA" }), l({ id: "nweg" })); save(); }, { GESTERN, MORGEN });
  await loesche("nja"); await antwort("ja"); await grund("Doppelt eingetragen"); await warte(p, 100);
  await loesche("nnein"); await antwort("nein"); await grund("Falsch eingetragen"); await warte(p, 100);
  await loesche("nsig"); await grund("Falsch eingetragen"); await warte(p, 100);
  await loesche("nweg"); await antwort("ja"); await grund("Falsch eingetragen"); await warte(p, 100);
  const m = await merker(); if (!m.nja.zeile || !m.nsig.zeile || m.nnein.zeile) f.push("Merker mit Zeile: " + J(Object.keys(m).map((k) => [k, !!m[k].zeile])));
  await bruecke(); await vor(20 * 24); await bruecke();
  if (!(await merker()).nja || !(await merker()).nsig) f.push("Merker nach 20 Tagen ohne Netz verfallen");
  await p.evaluate(() => { window.__schreib.length = 0; window.__endg = ["nweg"]; }); await offline(false); await bruecke();
  for (const [id, g] of [["nja", "Doppelt eingetragen"], ["nsig", "Falsch eingetragen"]]) {
    const a = await geschrieben(id); if (a.length !== 1 || a[0].art !== "insert") { f.push(id + ": " + J(a.map((x) => x.art))); continue; }
    vermerkPruefen(f, a[0], { grund: g, stattgefunden: true });
    const w = a[0].werte; if (w.id !== id || w.fahrschule_id !== FS || w.fahrlehrer_id !== "u-ich" || w.schueler_id !== "sm1" || w.datum !== (id === "nja" ? GESTERN : MORGEN) || w.von !== "10:00" || w.bis !== "11:30" || w.art !== "fahrstunde" || w.payload.note !== "Merkzettel") f.push(id + " Zeile: " + J(w));
    if (!(await zeile(id)).storniert_am) f.push(id + " nicht storniert");
  }
  if (await zeile("nnein")) f.push("Nein wurde hochgeladen"); if (await zeile("nweg")) f.push("endgültig Gelöschtes neu angelegt");
  if (J(await merker()) !== "{}") f.push("Merker übrig: " + Object.keys(await merker()));
  await abruf(); if ((await lokal("nja")) || (await lokal("nsig"))) f.push("kommt in den Kalender zurück");
  return f;
});

await pruefe("S6b", "nie hochgeladene Stunde, Ja, übertragen, danach Rückgängig: wieder aktiv, kein zweites Löschen", async () => {
  await uhrzurueck(); await neu([]); const f = [];
  await p.evaluate((d) => { DB.lessons.push({ id: "nr", sid: "sm1", date: d, von: "10:00", bis: "11:30", art: "fahrstunde", name: "", status: "geplant", note: "", fc: null }); save(); }, GESTERN);
  await loesche("nr"); await antwort("ja"); await grund("Doppelt eingetragen"); await warte(p, 100); await bruecke();
  if (!((await zeile("nr")) || {}).storniert_am) return "nicht angelegt";
  if (!(await rueckKnopf())) return "kein Rückgängig"; await warte(p, 100); await bruecke(); await bruecke(); await abruf();
  const z = await zeile("nr"); if (z.geloescht || z.storniert_am || z.payload.storno) f.push("Zeile " + J(z)); if (!(await lokal("nr"))) f.push("lokal weg");
  return f;
});

await pruefe("S7", "vor Beginn gelöscht: mit Netz genau das alte Sammel-Update; ohne Netz und erst nach Beginn übertragen geht „Nein, vor Beginn gelöscht“ mit – nicht storniert", async () => {
  await uhrzurueck(); await neu([{ id: "g1", date: MORGEN }, { id: "g2", von: "12:00", bis: "13:30" }]); const f = [];
  await oeffne("g1"); if ((await p.textContent("#esDelete")).trim() !== "Termin löschen" || !(await p.$("#esMehrAbsagen"))) f.push("künftiger Termin: Knöpfe geändert");
  await p.click("#esDelete"); await warte(p, 200); if (await offen()) f.push("künftiger Termin fragt");
  await bruecke(); let u = (await geschrieben("g1")).filter((x) => x.werte.geloescht);
  if (u.length !== 1 || J(Object.keys(u[0].werte).sort()) !== J(["aktualisiert_am", "geloescht"])) f.push("mit Netz: " + J(u.map((x) => x.werte)));
  if ((await merker()).g1) f.push("Merker g1 bleibt liegen");
  await offline(true); await loesche("g2"); await vor(3); await bruecke(); await offline(false); await bruecke();
  u = (await geschrieben("g2")).filter((x) => x.werte.geloescht); vermerkPruefen(f, u[0], { grund: "vor Beginn gelöscht", stattgefunden: false });
  const z = await zeile("g2"); if (!z.geloescht || z.storniert_am) f.push("landet als storniert: " + J([z.geloescht, z.storniert_am]));
  if (J(await merker()) !== "{}") f.push("Merker übrig");
  return f;
});

await pruefe("S8", "Rückgängig ohne Netz, erst nach 30 Stunden wieder Netz: Abruf räumt die Stunde nicht weg, sie wird aktiv, der Lösch-Merker schreibt nicht mehr", async () => {
  await uhrzurueck(); await neu([{ id: "h", date: GESTERN }]); const f = [];
  await loesche("h"); await antwort("ja"); await grund("Doppelt eingetragen"); await warte(p, 100); await bruecke();
  if (!(await zeile("h")).storniert_am) return "Vorbereitung: nicht storniert";
  await offline(true); if (!(await rueckKnopf())) return "kein Rückgängig"; await warte(p, 150);
  if (J(await merker()) !== "{}" || !(await zurueck()).h) f.push("Merker nach Rückgängig: " + J([await merker(), await zurueck()]));
  await bruecke(); await vor(30); await p.evaluate(() => { window.__schreib.length = 0; }); await offline(false);
  await abruf(); if (!(await lokal("h"))) return "Abruf hat die zurückgeholte Stunde weggeräumt";
  await bruecke();
  const u = (await geschrieben("h")).filter((x) => x.art === "update"); if (u.length !== 1 || J(Object.keys(u[0].werte).sort()) !== J(["aktualisiert_am", "geloescht"]) || u[0].werte.geloescht !== false) f.push("Zurückholen: " + J(u.map((x) => x.werte)));
  await bruecke(); await abruf(); await bruecke();
  const z = await zeile("h"); if (z.geloescht || z.storniert_am || z.payload.storno) f.push("Zeile: " + J(z)); if (!(await lokal("h"))) f.push("lokal weg");
  if ((await geschrieben("h")).some((x) => x.werte.geloescht === true)) f.push("wurde noch einmal gelöscht"); if (J(await zurueck()) !== "{}") f.push("Merker bleibt liegen");
  return f;
});

await pruefe("S8b", "Rückgängig, bevor die Löschung raus war: nichts gelöscht. Hat inzwischen das Büro gelöscht, holt „Rückgängig“ das nicht zurück", async () => {
  await uhrzurueck(); await neu([{ id: "i1", date: GESTERN }, { id: "i2", date: GESTERN, von: "14:00", bis: "15:30" }]); const f = [];
  await offline(true);
  for (const id of ["i1", "i2"]) { await loesche(id); await antwort("ja"); await grund("Doppelt eingetragen"); await warte(p, 100); await rueckKnopf(); await warte(p, 100); }
  if (J(await merker()) !== "{}") f.push("Lösch-Merker bleibt nach Rückgängig");
  await p.evaluate(() => { const r = window.__T.kalender_termine.find((x) => x.id === "i2"); r.geloescht = true; r.aktualisiert_am = new Date().toISOString(); r.payload.storno = { grund: "Büro", am: new Date(Date.now() - 6e4).toISOString(), stattgefunden: false }; });
  await offline(false); await bruecke();
  if ((await geschrieben("i1")).length || (await zeile("i1")).geloescht || !(await lokal("i1"))) f.push("i1: " + J(await geschrieben("i1")));
  if (!(await zeile("i2")).geloescht) f.push("Löschung vom Büro zurückgedreht");
  return f;
});

await pruefe("S8c", "„Rückgängig“, während das Löschen gerade übertragen wird (zwischen Lesen und Schreiben): es wird nichts mehr gelöscht", async () => {
  await uhrzurueck(); await neu([{ id: "k", date: GESTERN }]); const f = [];
  await loesche("k"); await antwort("ja"); await grund("Doppelt eingetragen"); await warte(p, 100);
  await p.evaluate(() => { const g = window.getSupa, s = g(); window.__g = g; const von = s.from.bind(s);
    window.getSupa = () => Object.assign({}, s, { from: (t) => { const q = von(t); return t !== "kalender_termine" ? q : new Proxy(q, { get: (_z, k) => (k !== "select" ? q[k] : (c) => { const r = q.select(c); if (c === "payload") document.querySelector("#toast .ut-btn")?.click(); return r; }) }); } }); });
  await bruecke(); await p.evaluate(() => { window.getSupa = window.__g; });
  if (!(await lokal("k"))) return "Rückgängig hat nicht gegriffen (Testaufbau)";
  if ((await geschrieben("k")).some((x) => x.werte.geloescht === true)) f.push("trotzdem gelöscht");
  await bruecke(); if ((await zeile("k")).geloescht) f.push("Zeile gelöscht");
  return f;
});

await pruefe("S9", "Büro storniert eine gefahrene Sonderfahrt: beide Kästchen frei; nach dem Zurückholen wieder gefüllt – auch bei alter Verknüpfung ohne Länge", async () => {
  const f = [];
  for (const alt of [false, true]) {
    await uhrzurueck(); await neu([{ id: "s" + alt, date: GESTERN, art: "sonder", srcSonder: "sm1:ueberland:0", srcSonderIdx: [0, 1] }], { hoch: false });
    await p.evaluate(({ alt, id }) => { const l = DB.lessons.find((x) => x.id === id); if (!alt) l.srcSonderMin = 90; DB.students[0].plan.sonder.ueberland = [_sfKaestchen(l), _sfKaestchen(l), { d: "01.12.26", iso: "2026-12-01" }]; save(); }, { alt, id: "s" + alt }); await bruecke(); await abruf();
    if (J(await kasten()) !== J([GESTERN, GESTERN, "2026-12-01"])) { f.push("Vorbereitung " + J(await kasten())); continue; }
    await p.evaluate((id) => { const r = window.__T.kalender_termine.find((x) => x.id === id); r.geloescht = true; r.storniert_am = r.geloescht_am = r.aktualisiert_am = new Date().toISOString(); r.payload.storno = { grund: "x", stattgefunden: true }; }, "s" + alt);
    await abruf(); if (await lokal("s" + alt)) f.push("Termin noch da");
    if (J(await kasten()) !== J([null, null, "2026-12-01"])) f.push((alt ? "alt" : "neu") + " nach Storno " + J(await kasten()));
    await p.evaluate((id) => { const r = window.__T.kalender_termine.find((x) => x.id === id); r.geloescht = false; r.storniert_am = r.geloescht_am = null; delete r.payload.storno; r.aktualisiert_am = new Date().toISOString(); }, "s" + alt);
    await abruf(); if (!(await lokal("s" + alt)) || J(await kasten()) !== J([GESTERN, GESTERN, "2026-12-01"])) f.push((alt ? "alt" : "neu") + " nach Zurückholen " + J(await kasten()));
  }
  // Endgültig weg (Handy war länger als 7 Tage ohne Netz): ebenfalls frei
  await neu([{ id: "sx", date: GESTERN, art: "sonder", srcSonder: "sm1:ueberland:0" }], { hoch: false });
  await p.evaluate(() => { const l = DB.lessons.find((x) => x.id === "sx"); l.srcSonderMin = 90; DB.students[0].plan.sonder.ueberland = [_sfKaestchen(l)]; save(); }); await bruecke(); await abruf();
  await p.evaluate(() => { window.__T.kalender_termine = window.__T.kalender_termine.filter((x) => x.id !== "sx"); window.__endg = ["sx"]; }); await abruf();
  if ((await lokal("sx")) || (await kasten())[0]) f.push("endgültig weg: " + J(await kasten()));
  return f;
});

await pruefe("S10", "Fahrcheck-Menü „Hat nicht stattgefunden“ bei laufender Stunde: kein Fenster, direkt „Nein“, keine Mail", async () => {
  await uhrzurueck(); await neu([{ id: "m", onlineBookingId: "ob-m" }]); const f = [];
  await p.evaluate(() => { openFCMenu("m"); document.querySelector("[data-fcdel]").click(); }); await warte(p, 250);
  if (await offen()) f.push("Fenster offen"); if (await lokal("m")) f.push("Stunde noch da"); await bruecke();
  vermerkPruefen(f, (await geschrieben("m")).find((x) => x.werte.geloescht), { grund: "Hat nicht stattgefunden", stattgefunden: false });
  await p.clock.fastForward(20000); await warte(p, 250); await p.evaluate(() => _absagenNachholen()); await warte(p, 150); if (await p.evaluate(() => window.__abs.length)) f.push("Mail verschickt");
  // Unterschrieben: Fenster mit Hinweis, der Server behält die Stunde ja
  await uhrzurueck(); await neu([{ id: "m2", date: GESTERN, signed: true }]); await p.evaluate(() => { openFCMenu("m2"); document.querySelector("[data-fcdel]").click(); }); await warte(p, 250);
  if (!(await lokal("m2")) || !/hat unterschrieben/.test(await sheetText()) || (await p.$("[data-stoantwort]"))) f.push("unterschrieben: kein Fenster mit Hinweis"); await p.evaluate(() => closeSheet());
  return f;
});

await pruefe("S11", "Rückgängig nach dem Anlegen in der Vergangenheit: „Nein, Anlegen zurückgenommen“. Online abgesagt: vor Beginn = Nein, danach ohne Antwort (Server behält)", async () => {
  await uhrzurueck(); await neu([{ id: "o1", von: "09:00", bis: "10:00", onlineBookingId: "b1" }, { id: "o2", von: "08:00", bis: "09:00", onlineBookingId: "b2" }]); const f = [];
  await p.evaluate((d) => commitSonderZeit(DB.students[0], "ueberland", 0, d, "14:00"), GESTERN); await warte(p, 100); await bruecke();
  const id = await p.evaluate(() => DB.lessons.find((l) => l.srcSonder).id); await rueckKnopf(); await warte(p, 100); if (await lokal(id)) f.push("Anlegen nicht zurückgenommen"); await bruecke();
  vermerkPruefen(f, (await geschrieben(id)).find((x) => x.werte.geloescht), { grund: "Anlegen zurückgenommen", stattgefunden: false });
  if (((await zeile(id)) || {}).storniert_am) f.push("zurückgenommene Buchung gilt als storniert");
  await p.evaluate((h) => { const b = (id, l, t) => ({ id, fahrlehrer_id: "u-ich", status: "storniert", merged: true, cancel_synced: false, merged_lesson_id: l, storniert_at: t, schueler_name: "Erika Muster", datum: h, von: "09:00" });
    window.__T.public_bookings = [b("b1", "o1", h + "T07:00:00Z"), b("b2", "o2", h + "T07:30:00Z")]; return pullPublicBookings(); }, HEUTE); await warte(p, 100); await bruecke(); // o1 Beginn 9:00, abgesagt 8:00 – o2 Beginn 8:00, abgesagt 8:30
  vermerkPruefen(f, (await geschrieben("o1")).find((x) => x.werte.geloescht), { grund: "online abgesagt", stattgefunden: false });
  const v2 = ((await geschrieben("o2")).find((x) => x.werte.geloescht) || { werte: {} }).werte.payload; if (!v2 || !v2.storno || "stattgefunden" in v2.storno || v2.storno.grund !== "online abgesagt") f.push("o2: " + J(v2));
  if ((await zeile("o1")).storniert_am || !(await zeile("o2")).storniert_am) f.push("storniert: " + J([(await zeile("o1")).storniert_am, (await zeile("o2")).storniert_am]));
  return f;
});

await pruefe("S12", "Mehrfach-Absage: laufende und unterschriebene Stunde gesperrt, je mit eigenem Text; beginnt eine erst zwischen Auswahl und Absage, bleibt sie und kein Fenster geht auf", async () => {
  await uhrzurueck(); await neu([{ id: "q1" }, { id: "q2", von: "12:00", bis: "13:00" }, { id: "q3", von: "14:00", bis: "15:00", signed: true }, { id: "q4", von: "16:00", bis: "17:00" }]); const f = [];
  await p.evaluate(() => { routeKalender(); openMehrfachAbsage(null); }); await warte(p, 700);
  const l = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-maid]")].map((c) => [c.dataset.maid, [c.disabled, (c.closest("label").querySelector(".ma-hinweis") || {}).textContent || ""]])));
  if (J(l.q1) !== J([true, "Hat schon begonnen, bitte einzeln löschen"]) || J(l.q2) !== J([false, ""]) || J(l.q3) !== J([true, "Unterschrieben, bitte einzeln löschen"])) f.push("Liste: " + J(l));
  await p.evaluate(() => openMehrfachAbsage("q1")); await warte(p, 100); if (await p.evaluate(() => _ma.sel.size)) f.push("laufende Stunde vorausgewählt");
  await p.clock.setSystemTime(new Date(HEUTE + "T12:10:00+01:00"));
  const r = await p.evaluate(() => _maAusfuehren(["q2", "q3", "q4"]));
  if (J(r.ok) !== J(["q4"]) || J(r.nicht) !== J([{ id: "q2", grund: "Hat schon begonnen, bitte einzeln löschen" }, { id: "q3", grund: "Unterschrieben, bitte einzeln löschen" }])) f.push(J(r));
  await warte(p, 200); if (await p.$("#stoFrage, #stoGruende")) f.push("Lösch-Fenster ging auf"); if (!/nicht abgesagt/.test(await sheetText())) f.push("Ergebnis-Fenster fehlt");
  if (!(await lokal("q2")) || !(await lokal("q3")) || (await lokal("q4"))) f.push("falsche Termine weg");
  return f;
});

await pruefe("S13", "alte kompass-rechnen.js ohne loeschFrage: wie bisher (3 alte Gründe, keine Frage, laufende geht direkt), kein Absturz", async () => {
  await uhrzurueck(); await neu([{ id: "r1", date: GESTERN }, { id: "r2" }, { id: "r3", date: MORGEN }]); const f = [];
  await p.evaluate(() => { delete KR.loeschFrage; });
  await loesche("r1"); const g = await p.evaluate(() => [...document.querySelectorAll("[data-stogrund]")].map((b) => b.textContent.trim()));
  if (await p.$("[data-stoantwort]")) f.push("fragt"); if (J(g) !== J(["Falsch eingetragen", "Doppelt eingetragen", "Hat nicht stattgefunden"])) f.push("Gründe " + g);
  await grund("Falsch eingetragen"); await warte(p, 100); await loesche("r2"); if ((await offen()) || (await lokal("r2"))) f.push("laufende Stunde anders als bisher"); await loesche("r3");
  if ((await lokal("r1")) || (await lokal("r3"))) f.push("Stunde noch da"); await bruecke();
  const v = ((await geschrieben("r1")).find((x) => x.werte.geloescht) || { werte: { payload: {} } }).werte.payload.storno; if (!v || "stattgefunden" in v || v.grund !== "Falsch eingetragen") f.push("Vermerk " + J(v));
  for (const id of ["r2", "r3"]) if (!(await zeile(id)).geloescht) f.push(id + " nicht übertragen");
  await p.evaluate(() => { KR.loeschFrage = window.__lf; }); return f;
});

await pruefe("S14", "App ohne Fahrschule: keine Frage, nichts gemerkt", async () => {
  await uhrzurueck(); await neu([{ id: "t1", date: GESTERN }, { id: "t2" }]); const f = [];
  await p.evaluate(() => { window.__fsid = _authProfile.fahrschule_id; _authProfile.fahrschule_id = null; });
  try {
    await loesche("t1"); if (await p.$("[data-stoantwort]")) f.push("fragt"); if (/Büro|storniert/.test(await sheetText())) f.push("Text nennt das Büro"); await grund("Doppelt eingetragen"); await warte(p, 100);
    await loesche("t2"); if ((await offen()) || (await lokal("t1")) || (await lokal("t2"))) f.push("nicht wie bisher"); if (J(await merker()) !== "{}") f.push("Merker " + J(await merker()));
    await rueckKnopf(); await warte(p, 100); if (J(await zurueck()) !== "{}") f.push("Rückgängig-Merker ohne Fahrschule");
  } finally { await p.evaluate(() => { _authProfile.fahrschule_id = window.__fsid; }); }
  return f;
});

await pruefe("S15", "berechneter Ausfall: weiter das Grund-Fenster ohne Frage und ohne Antwort im Vermerk", async () => {
  await uhrzurueck(); await neu([{ id: "v", date: GESTERN, status: "nicht erschienen", noshow: true, tatsaechlicheDauer: 90 }]); const f = [];
  await loesche("v"); if (await p.$("[data-stoantwort]")) f.push("fragt"); if ((await p.evaluate(() => document.querySelectorAll("[data-stogrund]").length)) !== 3) f.push("Gründe geändert");
  await grund("Falsch eingetragen"); await warte(p, 100); await bruecke();
  const v = ((await geschrieben("v")).find((x) => x.werte.geloescht) || { werte: { payload: {} } }).werte.payload.storno; if (!v || "stattgefunden" in v) f.push("Vermerk " + J(v)); if ((await zeile("v")).storniert_am) f.push("storniert");
  return f;
});

await pruefe("S16", "letzte Stunde im Kalender: das Löschen kommt mit Merker an und die Stunde nicht zurück; vom Büro geändert: bleibt und kommt zurück", async () => {
  const f = [];
  await uhrzurueck(); await neu([{ id: "w", date: GESTERN }], { anker: false }); await loesche("w"); await antwort("ja"); await grund("Doppelt eingetragen"); await warte(p, 100);
  await abruf(); if (await lokal("w")) f.push("Abruf holt sie zurück, bevor das Löschen übertragen ist"); await bruecke();
  vermerkPruefen(f, (await geschrieben("w")).find((x) => x.werte.geloescht), { grund: "Doppelt eingetragen", stattgefunden: true }); await abruf(); if (await lokal("w")) f.push("wieder da");
  await uhrzurueck(); await neu([{ id: "w2", date: GESTERN }], { anker: false }); await loesche("w2"); await antwort("ja"); await grund("Doppelt eingetragen"); await warte(p, 100);
  await p.evaluate(() => { const r = window.__T.kalender_termine.find((x) => x.id === "w2"); r.von = "13:00"; r.bis = "14:30"; r.aktualisiert_am = new Date(Date.now() + 1000).toISOString(); }); await bruecke(); await abruf();
  if ((await zeile("w2")).geloescht || !(await lokal("w2"))) f.push("Änderung vom Büro gelöscht"); if (J(await merker()) !== "{}") f.push("Merker bleibt");
  return f;
});

await pruefe("S16b", "erst Nein, dann doch Ja: nach Rückgängig (mit Netz, im Funkloch) oder nach einem Nein vom Büro bleibt die Stunde als storniert; umgekehrt gewinnt nichts", async () => {
  const f = [];
  const weg = async (id, a, g) => { await loesche(id); await antwort(a); await grund(g); await warte(p, 100); };
  const soll = async (id, was) => { const z = await zeile(id), v = (z.payload || {}).storno || {}; if (!z.geloescht || !z.storniert_am || v.stattgefunden !== true || v.grund !== "Doppelt eingetragen") f.push(was + ": " + J([z.geloescht, z.storniert_am, v])); if (J(await merker()) !== "{}") f.push(was + ": Merker übrig"); await abruf(); if (await lokal(id)) f.push(was + ": wieder im Kalender"); };
  await uhrzurueck(); await neu([{ id: "z1", date: GESTERN }]); await weg("z1", "nein", "Ausgefallen"); await bruecke(); if ((await zeile("z1")).storniert_am) return "Vorbereitung";
  await rueckKnopf(); await warte(p, 100); await weg("z1", "ja", "Doppelt eingetragen"); await bruecke(); await soll("z1", "mit Netz");
  await uhrzurueck(); await neu([{ id: "z2", date: GESTERN }]); await weg("z2", "nein", "Ausgefallen"); await bruecke(); await offline(true);
  await rueckKnopf(); await warte(p, 100); await bruecke(); await weg("z2", "ja", "Doppelt eingetragen"); await bruecke(); await vor(5); await offline(false); await bruecke(); await soll("z2", "Funkloch");
  await uhrzurueck(); await neu([{ id: "z3", date: GESTERN }, { id: "z4", date: GESTERN, von: "14:00", bis: "15:30" }]); await offline(true); await weg("z3", "ja", "Doppelt eingetragen"); await weg("z4", "nein", "Ausgefallen");
  await p.evaluate(() => { for (const id of ["z3", "z4"]) { const r = window.__T.kalender_termine.find((x) => x.id === id); r.geloescht = true; r.storniert_am = null; r.geloescht_am = r.aktualisiert_am = new Date().toISOString(); r.payload.storno = { grund: "Büro", am: r.geloescht_am, stattgefunden: false }; } window.__schreib.length = 0; });
  await offline(false); await bruecke(); await soll("z3", "Büro sagte Nein"); if ((await geschrieben("z4")).length || (await zeile("z4")).payload.storno.grund !== "Büro") f.push("zweimal Nein: Antwort vom Büro überschrieben");
  return f;
});

await pruefe("S16c", "15 Tage ohne Netz: Antwort und Grund verfallen nicht; ein vor Beginn gelöschter Termin gilt nicht als storniert", async () => {
  await uhrzurueck(); await neu([{ id: "y1", date: GESTERN }, { id: "y2", date: MORGEN }]); const f = []; await offline(true);
  await loesche("y1"); await antwort("nein"); await grund("Ausgefallen"); await warte(p, 100); await loesche("y2"); await warte(p, 100);
  await vor(15 * 24); await bruecke(); await offline(false); await bruecke();
  for (const [id, g] of [["y1", "Ausgefallen"], ["y2", "vor Beginn gelöscht"]]) { const z = await zeile(id), v = z.payload.storno || {}; if (!z.geloescht || z.storniert_am || v.grund !== g || v.stattgefunden !== false) f.push(id + ": " + J([z.geloescht, z.storniert_am, v])); }
  if (J(await merker()) !== "{}") f.push("Merker übrig"); return f;
});

await pruefe("S16e", "Stunde gehört auf dem Server inzwischen jemand anderem (Anlegen scheitert): Merker hängt nicht, fremde Zeile bleibt", async () => {
  await uhrzurueck(); await neu([{ id: "fr", date: GESTERN }], { hoch: false }); const f = [];
  await loesche("fr"); await antwort("ja"); await grund("Doppelt eingetragen"); await warte(p, 100); if (!((await merker()).fr || {}).zeile) return "Vorbereitung: keine Zeile im Merker";
  // Für diese Person unsichtbar (Lese-Regel): Das Lesen findet nichts, das Anlegen meldet „gibt es schon“
  await p.evaluate(() => { const g = window.getSupa, s = g(); window.__g = g; const von = s.from.bind(s); window.__ins = 0;
    window.getSupa = () => Object.assign({}, s, { from: (t) => { const q = von(t); return t !== "kalender_termine" ? q : new Proxy(q, { get: (_z, k) => (k !== "insert" ? q[k] : (w) => { if (w.id !== "fr") return q.insert(w); window.__ins++; return Promise.resolve({ data: null, error: { code: "23505", message: "doppelt" } }); }) }); } }); });
  await bruecke(); const n = await p.evaluate(() => { window.getSupa = window.__g; return window.__ins; });
  if (n !== 1) f.push(n + " Versuche"); if (J(await merker()) !== "{}") f.push("Merker hängt: " + J(Object.keys(await merker()))); return f;
});

await pruefe("S16d", "Büro verschiebt den Termin, während das Fenster offen ist: nichts wird gelöscht, Hinweis kommt", async () => {
  await uhrzurueck(); await neu([{ id: "o" }]); const f = [];
  await loesche("o"); await antwort("ja"); await p.evaluate((d) => { DB.lessons.find((l) => l.id === "o").date = d; }, MORGEN); await grund("Doppelt eingetragen"); await warte(p, 150);
  if (!(await lokal("o")) || J(await merker()) !== "{}") f.push("gelöscht"); if (!/gerade geändert/.test(await p.evaluate(() => document.getElementById("toast").textContent))) f.push("Hinweis fehlt"); if (await offen()) f.push("Fenster offen");
  return f;
});

for (const breite of [360, 412]) await pruefe("S17", `${breite} px: Frage, Ja, Nein und unterschrieben ohne waagrechtes Scrollen, alle Tippflächen mindestens 44 px, nichts abgeschnitten`, async () => {
  await uhrzurueck(); await p.setViewportSize({ width: breite, height: 780 }); await neu([{ id: "x1" }, { id: "x2", date: MORGEN, signed: true }]); const f = [];
  const messe = async (was) => { await warte(p, 700); const r = await p.evaluate(() => { const s = document.getElementById("sheet"), b = innerWidth; return { quer: document.documentElement.scrollWidth > b || s.scrollWidth > s.clientWidth,
    klein: [...s.querySelectorAll("button, input")].filter((e) => e.offsetParent && !e.closest(".grab") && (e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 44)).map((e) => (e.textContent || e.id).trim() + " " + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)),
    raus: [...s.querySelectorAll("button, input, p, label")].filter((e) => e.offsetParent && (e.getBoundingClientRect().right > b + 0.5 || e.getBoundingClientRect().left < -0.5 || e.scrollWidth > e.clientWidth + 1)).map((e) => (e.textContent || e.id).trim().slice(0, 30)) }; });
    if (r.quer) f.push(was + ": scrollt waagrecht"); if (r.klein.length) f.push(was + " zu klein: " + r.klein); if (r.raus.length) f.push(was + " ragt raus: " + r.raus);
    if (process.env.ST_BILDER) await p.screenshot({ path: join(process.env.ST_BILDER, `${was}-${breite}.png`) }); };
  await loesche("x1"); await messe("frage"); await antwort("ja"); await messe("ja"); await antwort("nein"); await messe("nein"); await loesche("x2"); await messe("unterschrieben");
  await p.evaluate(() => closeSheet()); await p.setViewportSize({ width: 360, height: 780 }); return f;
});

await pruefe("S18", "App (Fahrlehrer): keine JS-Fehler, kein Dialog", () => A.js);
await A.ctx.close();

// ---------- Leitung und Super-Admin, Fahrschul-Ansicht ----------
{
  const c = await browser.newContext(), q0 = await c.newPage(); await q0.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort())); await q0.goto(basis + "index.html", { waitUntil: "load" }); await warte(q0, 400);
  const ausb = await q0.evaluate((fn) => eval("(" + fn + ")")(), ausbildungJS.toString()); await c.close();
  const t = (id, o) => Object.assign({ id, fahrschule_id: FS, fahrlehrer_id: "u-anna", schueler_id: "sm1", datum: HEUTE, von: "10:00", bis: "11:30", art: "fahrstunde", fahrzeug: null, status: "geplant", geloescht: false, payload: {}, aktualisiert_am: "2026-12-01T10:00:00.000Z" }, o);
  const L = await starteApp({ rolle: "fahrschule_admin" }, { schueler: [{ id: "sm1", fahrschule_id: FS, fahrlehrer_id: "u-anna", name: "Gerda Muster", telefon: null, status: "aktiv", ausbildung: ausb }], kalender_termine: [t("g1"), t("g2", { datum: MORGEN }), t("g3", { datum: GESTERN })] });
  const q = L.page, sichern = async () => { await q.evaluate(() => _fsSyncAggJetzt()); await warte(q, 200); }, sch = (id) => q.evaluate((id) => window.__schreib.filter((x) => x.tab === "kalender_termine" && x.ids.includes(id) && x.werte.geloescht === true), id);
  await pruefe("S20", "Leitung, Gesamtansicht: laufende Stunde mit Ja, künftige wie bisher, nie hochgeladene Stunde von Anna bleibt mit Annas Kennung erhalten; Rückgängig nach dem Übertragen holt zurück", async () => {
    const f = []; if (!(await q.evaluate(() => !!_fsAgg && DB.lessons.length === 3))) return "Gesamtansicht nicht geladen";
    await loesche("g1", q); if (!(await q.$("#stoFrage"))) return "keine Frage"; await antwort("ja", q); await grund("Doppelt eingetragen", q); await warte(q, 100); await loesche("g2", q); await sichern();
    vermerkPruefen(f, (await sch("g1"))[0], { grund: "Doppelt eingetragen", stattgefunden: true });
    const u = await sch("g2"); if (u.length !== 1 || J(Object.keys(u[0].werte).sort()) !== J(["aktualisiert_am", "geloescht"])) f.push("künftige: " + J(u.map((x) => x.werte)));
    await q.evaluate((d) => { window.__offline = true; DB.lessons.push({ id: "gneu", sid: "sm1", date: d, von: "08:00", bis: "09:30", art: "fahrstunde", name: "", status: "geplant", note: "", fc: null, _fahrlehrerId: "u-anna" }); }, GESTERN);
    await loesche("gneu", q); await antwort("ja", q); await grund("Falsch eingetragen", q); await warte(q, 100); await sichern(); await q.evaluate(() => { window.__offline = false; }); await sichern();
    const n = await sch("gneu"); if (n.length !== 1 || n[0].art !== "insert" || n[0].werte.fahrlehrer_id !== "u-anna" || n[0].werte.fahrschule_id !== FS || "_fahrlehrerId" in n[0].werte.payload) f.push("nie hochgeladen: " + J(n)); else vermerkPruefen(f, n[0], { grund: "Falsch eingetragen", stattgefunden: true });
    if (await q.evaluate(() => localStorage.getItem("kompass-storno-offen"))) f.push("Merker übrig: " + (await q.evaluate(() => localStorage.getItem("kompass-storno-offen"))));
    await loesche("g3", q); await antwort("ja", q); await grund("Doppelt eingetragen", q); await warte(q, 100); await sichern(); await q.evaluate(() => { window.__endeVor = window.__T.kalender_termine.find((r) => r.id === "g3").geloescht; document.querySelector("#toast .ut-btn").click(); }); await warte(q, 150); await sichern();
    const z = await q.evaluate(() => [window.__endeVor, window.__T.kalender_termine.find((r) => r.id === "g3").geloescht, DB.lessons.some((l) => l.id === "g3"), localStorage.getItem("kompass-zurueck-offen")]); if (J(z) !== J([true, false, true, null])) f.push("Rückgängig: " + J(z));
    return f.concat(L.js);
  });
  await L.ctx.close();
}
await browser.close(); server.close();
console.log(`\n${ok} ok, ${fehler} Fehler`);
process.exit(fehler ? 1 : 0);
