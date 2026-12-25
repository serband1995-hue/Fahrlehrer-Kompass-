// Mehrfach-Absage (W43, 🗣 Serband 02.12.2026: „viele Termine hintereinander absagen … Hauptsache so, dass es schnell zu finden ist“).
// Regel: Jeder gewählte Termin geht GENAU den Weg der Einzel-Absage (App: „Termin löschen“ = deleteLessonMitRueckgaengig,
//        Büro: Häkchen „Termin absagen“ = sageTermineAb). Doku: docs/mehrfach-absage.md
// App (Handy 360 px, Attrappe im Arbeitsspeicher, nur erfundene „Muster“-Namen):
//   A1 „⋯“ im Kalender-Kopf → Auswahl; angeboten nur kommende, absagbare Termine (keine Sperrzeit, nichts Vergangenes), unterschriebene gesperrt
//   A2 Schnellwahl (Ganzer Tag, Alle am Tag, Alle, Keinen) ohne Prüfung und ohne Unterschriebene; Prüfung einzeln mit Warnung
//   A3 Bestätigung nennt Zahl, Tag und Folgen (online gebucht → E-Mail nach Rückgängig, andere keine Nachricht)
//   A4 Ausführen mit Doppel-Tipp: genau die gewählten weg, alle anderen unverändert, ein Rückgängig-Hinweis „N Termine abgesagt“
//   A5 Rückgängig holt alle zurück, keine Absage-Mail; ohne Rückgängig genau eine Mail je online gebuchtem Termin, erst nach Ablauf
//   A6 Ergebnis feldgleich mit N Einzel-Absagen über „Termin löschen“ (Termine, Schüler, Merker, Mails)
//   A7 Einstieg aus „Termin löschen“: Knopf „Weitere Termine mit absagen“, Ausgangstermin angehakt; nicht bei Unterschriebenen/Vergangenen
//   A8 Teilfehler: ein Termin ist inzwischen weg → „2 abgesagt, 1 nicht (…)“, die anderen trotzdem abgesagt
//   A9 Zurück-Taste schließt die Auswahl; keine JS-Fehler, kein Browser-Dialog
// Büro (PC 1366 px, Attrappe buero-vorfuehrung.js):
//   B1 „⋯“ → Menü → Auswahl; Schnellwahl „Ganzer Tag“, Bestätigung, danach genau die gewählten geloescht, alle anderen unverändert
//   B2 Rückgängig holt alle zurück          B3 Einstieg aus dem Termin-Fenster: Ausgangstermin angehakt, Fahrlehrer vorgewählt
//   B4 feldgleich mit der Einzel-Absage (Häkchen „Termin absagen“)   B5 Teilfehler   B6 Doppel-Tipp   B7 Prüfung/Spiegel/Sperrzeit
//   B8 Filter Fahrlehrer/Auto   B9 Zurück-Taste schließt die Auswahl   B10 Handy 412 px: nichts zu breit   B11 keine Fehler in der Konsole
// Bilder (optional): MA_BILDER=kontrolle-bilder/mehrfach-absage
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/mehrfach-absage-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { bauDaten } = require("../buero-vorfuehrung.js");
const ROOT = process.env.KOMPASS_ROOT || join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const basis = `http://127.0.0.1:${server.address().port}/`;
const fakeBuero = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

let fehler = 0, ok = 0;
async function pruefe(id, text, fn) {
  let r; try { r = await fn(); } catch (e) { r = "Ausnahme: " + String(e.message || e).split("\n")[0]; }
  if (Array.isArray(r)) r = r.length ? r.join("; ") : undefined;
  if (r === undefined || r === null || r === true) { ok++; console.log(`ok  ${id} ${text}`); } else { fehler++; console.log(`FEHLER  ${id} ${text}: ${r}`); }
}
const warte = (p, ms = 300) => p.waitForTimeout(ms);
const FS = "fs-muster";

// ---------- App mit Attrappe ----------
async function starteApp(prof, tabellen, { breite = 360, hoehe = 780, dunkel = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE", deviceScaleFactor: 2 });
  await ctx.addInitScript((d) => { try { localStorage.setItem("serband-theme", d ? "dark" : "light"); } catch (e) {} }, dunkel);
  const page = await ctx.newPage(); const js = [];
  page.on("pageerror", (e) => js.push(e.message));
  page.on("dialog", (d) => { js.push("Dialog: " + d.message().slice(0, 60)); d.dismiss().catch(() => {}); });
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 }); await warte(page, 600);
  await page.evaluate(async ({ prof, FS, tabellen }) => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    window.__schreib = []; window.__rpc = []; window.__T = tabellen;
    const user = { id: "u-ich", email: "ich@example.org" };
    const profil = () => Object.assign({ id: "u-ich", name: "Ich Muster", email: user.email, fahrschule_id: FS, aktiv: true, agb_akzeptiert_version: typeof AGB_VERSION !== "undefined" ? AGB_VERSION : "1.0" }, prof);
    const kopie = (x) => JSON.parse(JSON.stringify(x));
    function laufen(s) {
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
      let betroffen = [];
      if (s.art === "update") { betroffen = rows.filter((r) => s.filt.every((f) => f(r))); betroffen.forEach((r) => Object.assign(r, kopie(s.werte))); }
      else if (s.art === "delete") { betroffen = rows.filter((r) => s.filt.every((f) => f(r))); T[s.tab] = rows.filter((r) => !betroffen.includes(r)); }
      else {
        const liste = Array.isArray(s.werte) ? s.werte : [s.werte];
        for (const w of liste) {
          const alt = s.art === "upsert" ? rows.find((r) => r.id === w.id) : null;
          if (alt) { Object.assign(alt, kopie(w)); betroffen.push(alt); } else { const n = kopie(w); rows.push(n); betroffen.push(n); }
        }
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
    const supa = { from: baue, rpc: async (n, a) => { window.__rpc.push(n); return { data: n === "termine_nicht_mehr_meine" ? [] : null, error: null }; }, auth, functions: { invoke: async () => ({ data: {}, error: null }) }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} };
    window.getSupa = () => supa;
    try { localStorage.clear(); localStorage.setItem(OWNER_KEY, user.id); } catch (e) {}
    _dbEigentuemer = user.id;
    ensureDB(); DB.students = []; DB.lessons = []; DB.exams = [];
    _authUser = user;
    window.__abs = [];
    window._notifyOnlineBookingChange = (id, typ) => { window.__abs.push([id, typ]); };
    window._onlineBuchungMelden = async (id, typ) => { window.__abs.push([id, typ]); return true; }; // W45: Absagen laufen über diesen Weg (mit Ergebnis)
    await afterLogin(user);
  }, { prof, FS, tabellen });
  await warte(page, 1000);
  await page.evaluate(() => { for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) { e.classList.add("hidden"); e.style.display = "none"; } } document.getElementById("bueroNotizPopup")?.remove(); });
  return { ctx, page, js };
}
const BILDER = process.env.MA_BILDER ? resolve(ROOT, process.env.MA_BILDER) : null; // relativ zum Repo oder absolut
if (BILDER) await mkdir(BILDER, { recursive: true });
const bild = async (page, name) => { if (BILDER) await page.screenshot({ path: join(BILDER, name + ".png") }); };
const ausbildungJS = () => { ensureAusbildungsplaene(); const c = DB.ausbildungsplaene.find((x) => x.standard) || DB.ausbildungsplaene[0];
  return { form: "B", created: Date.now(), plan: newPlan(), planId: c.id, planSnapshot: JSON.parse(JSON.stringify(c.stufen)), todos: [] }; };
const tagJS = (n) => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };

// ================= App =================
const A = await starteApp({ rolle: "fahrlehrer" }, { public_bookings: [{ id: "ob-b", merged_lesson_id: "ma-b", status: "bestaetigt", schueler_email: "max@test.invalid" }] }); // W45: E-Mail-Hinweis kommt aus public_bookings
const p = A.page;
await p.evaluate(({ ausb, m }) => {
  const a = eval("(" + ausb + ")")(); window.__tag = eval("(" + m + ")");
  DB.students = [Object.assign({ id: "sm1", name: "Erika Muster", telefon: "" }, JSON.parse(JSON.stringify(a))), Object.assign({ id: "sm2", name: "Max Muster", telefon: "" }, JSON.parse(JSON.stringify(a)))];
  _pullOk = true; _termineAbgerufen = true;
}, { ausb: ausbildungJS.toString(), m: tagJS.toString() });
// Erfundene Termine: morgen a (08:00), b (10:00, online gebucht), c Prüfung (12:00), d unterschrieben (14:00), f Sperrzeit (16:00);
// übermorgen e; gestern g (vorbei)
const GRUND = [
  { id: "ma-a", sid: "sm1", date: 1, von: "08:00", bis: "09:30" },
  { id: "ma-b", sid: "sm2", date: 1, von: "10:00", bis: "11:30", onlineBookingId: "ob-b" },
  { id: "ma-c", sid: "sm2", date: 1, von: "12:00", bis: "13:00", art: "pruefung" },
  { id: "ma-d", sid: "sm1", date: 1, von: "14:00", bis: "15:30", signed: true, signatureSnap: "data:image/png;base64,AAAA", signedAt: "2026-11-20" },
  { id: "ma-f", sid: null, date: 1, von: "16:00", bis: "17:00", art: "block", note: "Werkstatt" },
  { id: "ma-e", sid: "sm1", date: 2, von: "10:00", bis: "11:30" },
  { id: "ma-g", sid: "sm1", date: -1, von: "10:00", bis: "11:30" },
];
const setzeTermine = () => p.evaluate((liste) => {
  DB.lessons = liste.map((o) => { const l = Object.assign({ sid: null, von: "10:00", bis: "11:30", art: "fahrstunde", name: "", status: "geplant", note: "", fc: null }, o); l.date = window.__tag(o.date); return l; });
  save(); try { localStorage.removeItem("kompass-absage-offen"); } catch (e) {} window.__abs = [];
}, GRUND);
const MORGEN = await p.evaluate(() => window.__tag(1));
const lokal = () => p.evaluate(() => (DB.lessons || []).map((l) => l.id).sort());
const toastText = () => p.evaluate(() => { const t = document.getElementById("toast"); return t && t.classList.contains("show") ? ((t.querySelector(".ut-txt") || t).textContent || "") : ""; });
const toastWeg = () => p.waitForFunction(() => { const t = document.getElementById("toast"); return !t || !t.classList.contains("show"); }, null, { timeout: 12000 }).catch(() => {});
const dialoge = () => A.js.filter((x) => /^Dialog/.test(x)).length;
const angeboten = () => p.evaluate(() => [...document.querySelectorAll("[data-maid]")].map((c) => c.dataset.maid + (c.disabled ? "!" : "") + (c.checked ? "*" : "")).sort());
const gewaehlt = () => p.evaluate(() => [...document.querySelectorAll("[data-maid]:checked")].map((c) => c.dataset.maid).sort());
const oeffneUeberMenue = async () => {
  await p.evaluate((m) => { closeSheet(); routeKalender("tag", m); }, MORGEN); await warte(p, 400);
  await p.click("#calMehr"); await warte(p, 350);
  await p.click("#cmAbsagen"); await warte(p, 650); // Absage-Knopf ist nach dem Öffnen 0,6 s gegen Doppel-Tipp gesperrt
};
const ebenso = (x, y) => JSON.stringify(x) === JSON.stringify(y);
// ma-e (übermorgen) wird angeboten, wenn er im Auswahl-Zeitraum liegt: Woche des angezeigten Tags,
// am Wochenende (Sa/So) bis Ende der nächsten Woche (wie openMehrfachAbsage). Sonst schlägt der Test samstags fehl.
const eWoche = await p.evaluate(() => { const ref = window.__tag(1); const ws = isoWeekStart(ref); return window.__tag(2) <= addDays(ws, weekdayMon0(ref) >= 5 ? 13 : 6); });

await pruefe("A1", "„⋯“ im Kalender-Kopf (≥ 44 px) → „Mehrere Termine absagen“; angeboten: kommende Termine, Unterschriebene gesperrt, keine Sperrzeit, nichts Vergangenes", async () => {
  const f = []; await setzeTermine();
  await p.evaluate((m) => routeKalender("tag", m), MORGEN); await warte(p, 400);
  const k = await p.evaluate(() => { const b = document.getElementById("calMehr"); const r = b && b.getBoundingClientRect(); return r ? [r.width, r.height, r.right <= innerWidth] : null; });
  if (!k) return "kein „⋯“"; if (k[0] < 44 || k[1] < 44) f.push("„⋯“ " + k[0] + "×" + k[1]); if (!k[2]) f.push("„⋯“ ragt rechts hinaus");
  await bild(p, "app-1-kalenderkopf");
  await p.click("#calMehr"); await warte(p, 350); await bild(p, "app-2-menue");
  await p.click("#cmAbsagen"); await warte(p, 400);
  const t = await p.textContent("#sheet .sheet-h"); if (t !== "Mehrere Termine absagen") f.push("Titel " + t);
  const a = await angeboten();
  const soll = ["ma-a", "ma-b", "ma-c", "ma-d!"].concat(eWoche ? ["ma-e"] : []).sort();
  if (!ebenso(a, soll)) f.push("angeboten " + a.join(",") + " statt " + soll.join(","));
  if (await p.evaluate(() => !document.getElementById("maWeiter").disabled)) f.push("Absage-Knopf ohne Auswahl aktiv");
  // S1: je Fall ein eigener Text (laufende Stunde: storniert-app-test S12)
  const h = await p.evaluate(() => [...document.querySelectorAll("[data-maid]:disabled")].map((c) => (c.closest("label").querySelector(".ma-hinweis") || {}).textContent)); if (h.length !== 1 || h[0] !== "Unterschrieben, bitte einzeln löschen") f.push("Hinweis an gesperrter Zeile: " + h);
  return f;
});

await pruefe("A2", "Schnellwahl ohne Prüfung und Unterschriebene; „Alle am Tag“ schaltet um; Prüfung einzeln mit Warnung; Knopf zeigt die Zahl", async () => {
  const f = [];
  await p.click('[data-maschnell="tag"]'); await warte(p, 150);
  if (!ebenso(await gewaehlt(), ["ma-a", "ma-b"])) f.push("Ganzer Tag: " + (await gewaehlt()).join(","));
  if ((await p.textContent("#maWeiter")).trim() !== "2 Termine absagen") f.push("Knopf: " + (await p.textContent("#maWeiter")));
  await p.click('[data-maschnell="keine"]'); await warte(p, 150);
  if ((await gewaehlt()).length) f.push("Keinen: " + (await gewaehlt()).join(","));
  await p.click('[data-maschnell="alle"]'); await warte(p, 150);
  if (!ebenso(await gewaehlt(), ["ma-a", "ma-b"].concat(eWoche ? ["ma-e"] : []).sort())) f.push("Alle: " + (await gewaehlt()).join(","));
  await p.click(`[data-matag="${MORGEN}"]`); await warte(p, 150); // alle des Tages drin → Tag abwählen
  if (!ebenso(await gewaehlt(), eWoche ? ["ma-e"] : [])) f.push("Alle am Tag (aus): " + (await gewaehlt()).join(","));
  await p.click(`[data-matag="${MORGEN}"]`); await warte(p, 150);
  if (!ebenso(await gewaehlt(), ["ma-a", "ma-b"].concat(eWoche ? ["ma-e"] : []).sort())) f.push("Alle am Tag (an): " + (await gewaehlt()).join(","));
  if (await p.evaluate(() => !document.getElementById("maPrWarn").hidden)) f.push("Prüfungs-Warnung ohne Prüfung");
  await p.click('[data-maid="ma-c"]'); await warte(p, 150);
  if (await p.evaluate(() => document.getElementById("maPrWarn").hidden)) f.push("keine Warnung bei angehakter Prüfung");
  await p.click('[data-maid="ma-c"]'); await p.click('[data-maschnell="tag"]'); await warte(p, 150);
  await bild(p, "app-3-auswahl");
  return f;
});

await pruefe("A3", "Bestätigung: „2 Termine am <Tag> absagen?“ mit Folgen (1 online → E-Mail nach Rückgängig, andere keine Nachricht, Rückgängig-Zeit)", async () => {
  const f = [];
  await p.click("#maWeiter"); await warte(p, 400);
  const t = await p.textContent("#sheet .sheet-h");
  const tag = await p.evaluate(() => deWeekday(window.__tag(1)) + " " + isoDE(window.__tag(1)).slice(0, 6));
  if (t !== `2 Termine am ${tag} absagen?`) f.push("Titel: " + t);
  const li = await p.evaluate(() => [...document.querySelectorAll(".ma-folgen li")].map((x) => x.textContent).join(" | "));
  if (!/kein Verdienst, keine UE/.test(li)) f.push("Folge Verdienst/UE fehlt");
  if (!/1 Schüler hat online gebucht und bekommt nach dem Rückgängig eine Absage-E-Mail/.test(li)) f.push("Folge online fehlt: " + li);
  if (!/Die anderen Schüler bekommen keine Nachricht/.test(li)) f.push("Folge „keine Nachricht“ fehlt");
  if (!/6 Sekunden lang kannst du alles mit „Rückgängig“/.test(li)) f.push("Rückgängig-Zeit fehlt");
  if ((await p.textContent("#maJa")).trim() !== "2 Termine absagen") f.push("Knopf: " + (await p.textContent("#maJa")));
  await bild(p, "app-4-bestaetigung");
  // „Zurück“ führt zur Auswahl mit derselben Wahl
  await p.click("#maZurueck"); await warte(p, 400);
  if ((await p.textContent("#sheet .sheet-h")) !== "Mehrere Termine absagen") f.push("Zurück landet nicht in der Auswahl");
  if (!ebenso(await gewaehlt(), ["ma-a", "ma-b"])) f.push("Wahl nach Zurück: " + (await gewaehlt()).join(","));
  return f;
});

let vorher = null;
await pruefe("A4", "Ausführen mit Doppel-Tipp: genau a und b weg, alle anderen unverändert, ein Hinweis „2 Termine abgesagt“ mit Rückgängig", async () => {
  const f = [];
  vorher = await p.evaluate(() => JSON.stringify(DB.lessons));
  // Doppel-Tipp an derselben Stelle: der zweite Tipp trifft „absagen“ in der Bestätigung → darf nichts tun
  const sprung = await p.evaluate(async () => { document.getElementById("maWeiter").click(); await new Promise((r) => setTimeout(r, 150)); const j = document.getElementById("maJa"); if (j) j.click(); return [!!j, DB.lessons.length]; });
  if (!sprung[0]) f.push("Bestätigung nicht offen"); if (sprung[1] !== 7) f.push("Doppel-Tipp überspringt die Bestätigung (" + sprung[1] + " Termine übrig)");
  await p.dblclick("#maJa"); await warte(p, 400);
  const da = await lokal();
  if (!ebenso(da, ["ma-c", "ma-d", "ma-e", "ma-f", "ma-g"])) f.push("noch da: " + da.join(","));
  // _syncedAt setzt der Abgleich im Hintergrund (nicht die Absage), daher nicht verglichen
  const rest = await p.evaluate((v) => { const ohne = (l) => { const c = Object.assign({}, l); delete c._syncedAt; return c; };
    const alt = JSON.parse(v).filter((l) => !["ma-a", "ma-b"].includes(l.id)).map(ohne); const neu = DB.lessons.filter((l) => !["ma-a", "ma-b"].includes(l.id)).map(ohne); if (JSON.stringify(alt) === JSON.stringify(neu)) return true;
    return alt.map((x, i) => { const y = neu.find((n) => n.id === x.id); return y ? x.id + ":" + Object.keys(Object.assign({}, x, y)).filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k])).join("/") : x.id + " fehlt"; }).join(" "); }, vorher);
  if (rest !== true) f.push("andere Termine verändert: " + rest);
  if ((await toastText()) !== "2 Termine abgesagt") f.push("Hinweis: " + (await toastText()));
  const u = await p.evaluate(() => { const t = document.getElementById("toast"); return t._undos ? t._undos.length : 0; });
  if (u !== 2) f.push(u + " Rückgängig-Einträge statt 2 (doppelt ausgeführt?)");
  if (await p.evaluate(() => window.__abs.length)) f.push("Absage-Mail sofort verschickt");
  await bild(p, "app-5-ergebnis");
  if (dialoge()) f.push("Browser-Dialog erschienen");
  return f;
});

await pruefe("A5", "Rückgängig holt beide zurück (keine Mail); erneut ohne Rückgängig: genau eine Mail für den online gebuchten Termin, erst nach Ablauf", async () => {
  const f = [];
  await p.click("#toast .ut-btn"); await warte(p, 400);
  if (!ebenso(await lokal(), ["ma-a", "ma-b", "ma-c", "ma-d", "ma-e", "ma-f", "ma-g"])) f.push("nach Rückgängig: " + (await lokal()).join(","));
  await warte(p, 7500);
  if (await p.evaluate(() => window.__abs.length)) f.push("Mail trotz Rückgängig: " + JSON.stringify(await p.evaluate(() => window.__abs)));
  await oeffneUeberMenue(); await p.click('[data-maschnell="tag"]'); await p.click("#maWeiter"); await warte(p, 300); await p.click("#maJa"); await warte(p, 300);
  if (await p.evaluate(() => window.__abs.length)) f.push("Mail vor Ablauf");
  await toastWeg(); await warte(p, 1500);
  const abs = await p.evaluate(() => window.__abs);
  if (!ebenso(abs, [["ma-b", "cancelled"]])) f.push("Mails: " + JSON.stringify(abs));
  return f;
});

await pruefe("A6", "feldgleich mit zwei Einzel-Absagen über „Termin löschen“ (Termine, Schüler, Merker, Mails)", async () => {
  const f = [];
  const stand = () => p.evaluate(() => ({ lessons: JSON.stringify(DB.lessons), students: JSON.stringify(DB.students), absage: (JSON.parse(localStorage.getItem("kompass-absage-offen") || "[]")).map((x) => x.id).sort(), abs: window.__abs.slice() }));
  // Mehrfach
  await toastWeg(); await setzeTermine();
  await oeffneUeberMenue(); await p.click('[data-maschnell="tag"]'); await p.click("#maWeiter"); await warte(p, 300); await p.click("#maJa"); await warte(p, 300);
  const m1 = await stand(); await toastWeg(); await warte(p, 1500); const m2 = await stand();
  // Einzeln
  await setzeTermine();
  for (const id of ["ma-a", "ma-b"]) { await p.evaluate((id) => { closeSheet(); openEventSheet("lesson", id, ""); }, id); await warte(p, 300); await p.click("#esDelete"); await warte(p, 300); }
  const e1 = await stand(); await toastWeg(); await warte(p, 1500); const e2 = await stand();
  for (const k of ["lessons", "students", "absage"]) if (!ebenso(m1[k], e1[k])) f.push("sofort unterschiedlich: " + k);
  for (const k of ["lessons", "students", "absage", "abs"]) if (!ebenso(m2[k], e2[k])) f.push("nach Ablauf unterschiedlich: " + k + " " + JSON.stringify(m2[k]).slice(0, 80) + " / " + JSON.stringify(e2[k]).slice(0, 80));
  return f;
});

await pruefe("A7", "Einstieg aus „Termin löschen“: „Weitere Termine mit absagen“, Ausgangstermin angehakt; nicht bei Unterschriebenen, Vergangenen, Sperrzeit", async () => {
  const f = []; await toastWeg(); await setzeTermine();
  const knopf = async (id) => { await p.evaluate((id) => { closeSheet(); openEventSheet("lesson", id, ""); }, id); await warte(p, 300); return p.evaluate(() => !!document.getElementById("esMehrAbsagen")); };
  for (const id of ["ma-d", "ma-g", "ma-f"]) if (await knopf(id)) f.push("Knopf bei " + id);
  if (!(await knopf("ma-e"))) return f.concat("kein Knopf bei künftigem Termin");
  await p.evaluate(() => document.getElementById("esMehrAbsagen").scrollIntoView({ block: "center" })); await warte(p, 200);
  await bild(p, "app-6-einstieg-termin");
  await p.click("#esMehrAbsagen"); await warte(p, 650);
  if (!ebenso(await gewaehlt(), ["ma-e"])) f.push("angehakt: " + (await gewaehlt()).join(","));
  if ((await p.textContent("#maWeiter")).trim() !== "1 Termin absagen") f.push("Knopf: " + (await p.textContent("#maWeiter")));
  // Liste zeigt die Woche des Ausgangstermins
  const tage = await p.evaluate(() => [[...document.querySelectorAll(".ma-tag span")].map((x) => x.textContent), isoDE(window.__tag(2)).slice(0, 6)]);
  if (!tage[0].some((t) => t.includes(tage[1]))) f.push("Tag des Ausgangstermins fehlt: " + tage[0].join("/"));
  return f;
});

await pruefe("A8", "Teilfehler: ein gewählter Termin ist inzwischen weg → „2 abgesagt, 1 nicht (nicht mehr da)“, die anderen trotzdem abgesagt", async () => {
  const f = []; await p.evaluate(() => closeSheet()); await toastWeg(); await setzeTermine();
  await oeffneUeberMenue(); await p.click('[data-maschnell="tag"]'); await p.click('[data-maid="ma-c"]'); await p.click("#maWeiter"); await warte(p, 300);
  await p.evaluate(() => { DB.lessons = DB.lessons.filter((l) => l.id !== "ma-b"); save(); }); // z. B. vom Abgleich entfernt
  await p.click("#maJa"); await warte(p, 400);
  if (!ebenso(await lokal(), ["ma-d", "ma-e", "ma-f", "ma-g"])) f.push("noch da: " + (await lokal()).join(","));
  if ((await toastText()) !== "2 abgesagt, 1 nicht (nicht mehr da)") f.push("Hinweis: " + (await toastText()));
  return f;
});

await pruefe("A11", "Kalender wäre danach ganz leer: nicht absagen, klarer Hinweis (Abgleich überträgt einen leeren Kalender nicht)", async () => {
  const f = []; await p.evaluate(() => closeSheet()); await toastWeg();
  await p.evaluate(() => { DB.lessons = DB.lessons.length ? [] : []; ["ma-a", "ma-e"].forEach((id, i) => DB.lessons.push({ id, sid: "sm1", date: window.__tag(1), von: i ? "12:00" : "08:00", bis: i ? "13:30" : "09:30", art: "fahrstunde", name: "", status: "geplant", note: "", fc: null })); save(); });
  await oeffneUeberMenue(); await p.click('[data-maschnell="alle"]'); await p.click("#maWeiter"); await warte(p, 400);
  const t = await p.textContent("#sheet .sheet-h"); if (t !== "Das geht so nicht") f.push("Titel: " + t);
  if (await p.evaluate(() => !!document.getElementById("maJa"))) f.push("Absage-Knopf trotzdem da");
  if ((await lokal()).length !== 2) f.push("Termine gelöscht: " + (await lokal()).join(","));
  await p.click("#maZurueck"); await warte(p, 300);
  if ((await p.textContent("#sheet .sheet-h")) !== "Mehrere Termine absagen") f.push("Zurück führt nicht zur Auswahl");
  await p.click('[data-maid="ma-e"]'); await p.click("#maWeiter"); await warte(p, 300); await p.click("#maJa"); await warte(p, 300);
  if (!ebenso(await lokal(), ["ma-e"])) f.push("mit einem stehenden Termin: " + (await lokal()).join(","));
  return f;
});

await pruefe("A9", "Zurück-Taste schließt die Auswahl; keine JS-Fehler, kein Browser-Dialog", async () => {
  const f = []; await toastWeg(); await setzeTermine();
  await p.evaluate((m) => { closeSheet(); routeKalender("tag", m); }, MORGEN); await warte(p, 300);
  await p.evaluate(() => openMehrfachAbsage(null)); await warte(p, 650);
  await p.click('[data-maschnell="tag"]');
  await p.evaluate(() => window.dispatchEvent(new PopStateEvent("popstate"))); await warte(p, 500);
  if (await p.evaluate(() => sheetOffen() && /Mehrere Termine/.test(document.querySelector("#sheet .sheet-h").textContent))) f.push("Auswahl noch offen");
  if (!ebenso(await lokal(), ["ma-a", "ma-b", "ma-c", "ma-d", "ma-e", "ma-f", "ma-g"])) f.push("Zurück hat etwas abgesagt");
  if (dialoge()) f.push(dialoge() + " Browser-Dialog(e)");
  const js = A.js.filter((x) => !/^Dialog/.test(x)); if (js.length) f.push("JS: " + js.join(" | "));
  return f;
});

// Bilder: dunkel und quer (nur Ansicht)
if (BILDER) {
  for (const [name, o] of [["app-7-auswahl-dunkel-412", { breite: 412, hoehe: 915, dunkel: true }], ["app-8-auswahl-quer", { breite: 740, hoehe: 360 }]]) {
    const X = await starteApp({ rolle: "fahrlehrer" }, {}, o);
    await X.page.evaluate(({ m, g }) => { const tag = eval("(" + m + ")"); DB.students = [{ id: "sm1", name: "Erika Muster", telefon: "", hist: [] }];
      DB.lessons = g.map((o) => Object.assign({ sid: "sm1", art: "fahrstunde", name: "", status: "geplant", note: "", fc: null }, o, { date: tag(o.date) })); save(); routeKalender("tag", tag(1)); openMehrfachAbsage(null); }, { m: tagJS.toString(), g: GRUND.filter((x) => x.id !== "ma-f") });
    await warte(X.page, 500); await X.page.click('[data-maschnell="tag"]'); await warte(X.page, 200); await bild(X.page, name);
    const breit = await X.page.evaluate(() => document.getElementById("sheet").scrollWidth - document.getElementById("sheet").clientWidth);
    await pruefe("A10", `${name}: Auswahl ohne seitliches Wischen`, () => (breit > 0 ? breit + " px zu breit" : null));
    await X.ctx.close();
  }
}
await A.ctx.close();

// ================= Büro =================
const HEUTE = new Date().toISOString().slice(0, 10);
const TEST_PIN = { "Paula Muster": "7352" };
async function oeffneBuero({ breite = 1366, hoehe = 860, dunkel = false, hash = "" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: dunkel ? "dark" : "light", deviceScaleFactor: 1 });
  const page = await ctx.newPage(); const konsole = [];
  page.on("console", (m) => { if (m.type() === "error" && !/\/logos\/[^/]+\.png/.test((m.location() || {}).url || "")) konsole.push(m.text()); });
  page.on("pageerror", (e) => konsole.push(String(e)));
  page.on("dialog", (d) => { konsole.push("Dialog: " + d.message().slice(0, 60)); d.dismiss().catch(() => {}); });
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fakeBuero }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript(([d, s]) => { window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: s }; }, [bauDaten(HEUTE), { user: { id: "bu-1", email: "buero@example.org" } }]);
  await page.goto(basis + "buero.html#kalender"); await warte(page, 500);
  const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1500 }).catch(() => null);
  if (frage) { await page.click('#werListe button:has-text("Paula Muster")'); await page.keyboard.type(TEST_PIN["Paula Muster"], { delay: 20 }); await warte(page, 300); }
  if (hash) { await page.evaluate((h) => { location.hash = h; }, hash); await warte(page, 600); }
  return { ctx, page, konsole };
}
const B = await oeffneBuero({ hash: "#kalender?tag=" + (await (async () => { const d = new Date(Date.now() + 864e5); return d.toISOString().slice(0, 10); })()) });
const q = B.page;
const BMORGEN = await q.evaluate(() => kTag());
const zeilen = () => q.evaluate(() => JSON.stringify(window.__FAKE.tabellen.kalender_termine.map((t) => Object.assign({}, t, { aktualisiert_am: undefined }))));
const oben = () => q.locator("dialog[open]").last();
const bGewaehlt = () => q.evaluate(() => [...document.querySelectorAll("dialog[open] [data-maid]:checked")].map((c) => c.dataset.maid).sort());
// Erwartung „Ganzer Tag“ nach denselben Regeln aus den Rohdaten (kommend, keine Sperrzeit/Prüfung/Spiegel, nicht unterschrieben)
const sollTag = (tag) => q.evaluate((tag) => S.termine.filter((t) => t.datum === tag && !t.geloescht && t.art !== "block" && t.art !== "pruefung" && !pruefungZuSpiegel(t) && maAbsagbar(t) && !maGesperrt(t) && kArtSichtbar(t)).map((t) => t.id).sort(), tag);
const bOeffneMenue = async () => { await q.click("#kMehr"); await warte(q, 200); await q.click("[data-mamenue]"); await warte(q, 600); };

await pruefe("B1", "„⋯“ (≥ 44 px) → Menü → Auswahl; „Ganzer Tag“, Bestätigung, danach genau die gewählten abgesagt, alle anderen unverändert", async () => {
  const f = [];
  const k = await q.evaluate(() => { const r = document.getElementById("kMehr").getBoundingClientRect(); return [r.width, r.height]; });
  if (k[0] < 44 || k[1] < 44) f.push("„⋯“ " + k.join("×"));
  await bild(q, "buero-1-kalender");
  await q.click("#kMehr"); await warte(q, 200); await bild(q, "buero-2-menue");
  await q.click("[data-mamenue]"); await warte(q, 600);
  if ((await oben().locator("h2").textContent()) !== "Mehrere Termine absagen") f.push("Titel falsch");
  if ((await bGewaehlt()).length) f.push("ohne Vorauswahl erwartet: " + (await bGewaehlt()).join(","));
  if (!(await q.evaluate(() => document.querySelector("dialog[open] footer button[value=ok]").disabled))) f.push("Absage-Knopf ohne Auswahl aktiv");
  await q.click('dialog[open] [data-maschnell="tag"]'); await warte(q, 200);
  const soll = await sollTag(BMORGEN), ist = await bGewaehlt();
  if (!soll.length) f.push("Testdaten: keine Termine morgen");
  if (!ebenso(soll, ist)) f.push(`gewählt ${ist.length}, erwartet ${soll.length}`);
  const knopf = (await oben().locator("footer button[value=ok]").textContent()).trim();
  if (knopf !== `${soll.length} Termine absagen`) f.push("Knopf: " + knopf);
  await bild(q, "buero-3-auswahl");
  const vorher = JSON.parse(await zeilen());
  await oben().locator("footer button[value=ok]").click(); await warte(q, 300);
  const titel = await oben().locator("h2").textContent();
  const tag = await q.evaluate((t) => maTagText(t), BMORGEN);
  if (titel !== `${soll.length} Termine am ${tag} absagen?`) f.push("Bestätigung: " + titel);
  const text = await oben().locator(".dialog-inhalt").textContent();
  if (!/kein Verdienst, keine UE/.test(text) || !/Rückgängig/.test(text) || !/keine Nachricht\. Bitte selbst Bescheid sagen/.test(text) || !/Papierkorb/.test(text)) f.push("Folgen unvollständig: " + text.slice(0, 160));
  await bild(q, "buero-4-bestaetigung");
  await oben().locator("footer button[value=ok]").click(); await warte(q, 600);
  const nach = JSON.parse(await zeilen());
  const ab = nach.filter((t) => t.geloescht && !vorher.find((v) => v.id === t.id).geloescht).map((t) => t.id).sort();
  if (!ebenso(ab, soll)) f.push(`abgesagt ${ab.length} statt ${soll.length}`);
  const anders = nach.filter((t) => !soll.includes(t.id) && JSON.stringify(t) !== JSON.stringify(vorher.find((v) => v.id === t.id)));
  if (anders.length) f.push(anders.length + " andere Termine verändert");
  const toast = await q.locator(".toast-undo .toast-text").textContent().catch(() => "");
  if (toast !== `${soll.length} Termine abgesagt`) f.push("Hinweis: " + toast);
  if (await q.locator("dialog[open]").count()) f.push("Fenster noch offen");
  await bild(q, "buero-5-ergebnis");
  return f;
});

await pruefe("B2", "Rückgängig holt alle zurück", async () => {
  await q.click(".toast-undo [data-undo]"); await warte(q, 600);
  const n = await q.evaluate((tag) => window.__FAKE.tabellen.kalender_termine.filter((t) => t.datum === tag && t.geloescht).length, BMORGEN);
  return n ? n + " Termine noch abgesagt" : null;
});

let einzelId = null, mehrId = null;
await pruefe("B3", "Einstieg aus dem Termin-Fenster: Knopf „Weitere Termine mit absagen“, Ausgangstermin angehakt, sein Fahrlehrer vorgewählt", async () => {
  const f = [];
  const ids = await sollTag(BMORGEN); einzelId = ids[0]; mehrId = ids[1];
  await q.evaluate((id) => terminDialog(id), mehrId); await warte(q, 300);
  if (!(await q.locator("dialog[open] [data-mamit]").count())) return "kein Knopf im Termin-Fenster";
  await bild(q, "buero-6-einstieg-termin");
  await q.click("dialog[open] [data-mamit]"); await warte(q, 600);
  if (!ebenso(await bGewaehlt(), [mehrId])) f.push("angehakt: " + (await bGewaehlt()).join(","));
  const fl = await q.evaluate((id) => [document.querySelector("dialog[open] [data-mafl]").value, S.termine.find((t) => t.id === id).fahrlehrer_id], mehrId);
  if (fl[0] !== fl[1]) f.push("Fahrlehrer nicht vorgewählt");
  const fremd = await q.evaluate(() => [...document.querySelectorAll("dialog[open] [data-maid]")].map((c) => S.termine.find((t) => t.id === c.dataset.maid).fahrlehrer_id));
  if (fremd.some((x) => x !== fl[1])) f.push("andere Fahrlehrer in der Liste");
  return f;
});

await pruefe("B4", "feldgleich: Mehrfach-Absage ändert an der Zeile dieselben Felder wie das Häkchen „Termin absagen“", async () => {
  const f = [];
  const vorher = JSON.parse(await q.evaluate(() => JSON.stringify(window.__FAKE.tabellen.kalender_termine)));
  await oben().locator("footer button[value=ok]").click(); await warte(q, 300); // Auswahl → Bestätigung
  await oben().locator("footer button[value=ok]").click(); await warte(q, 600); // ausführen
  await q.waitForTimeout(200);
  // Einzel-Absage über das Häkchen
  await q.evaluate((id) => terminDialog(id), einzelId); await warte(q, 300);
  await q.check('dialog[open] input[name="absagen"]'); await oben().locator("footer button[value=ok]").click(); await warte(q, 600);
  const nach = JSON.parse(await q.evaluate(() => JSON.stringify(window.__FAKE.tabellen.kalender_termine)));
  const diff = (id) => { const a = vorher.find((t) => t.id === id), b = nach.find((t) => t.id === id); return Object.keys(Object.assign({}, a, b)).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort(); };
  const dm = diff(mehrId), de = diff(einzelId);
  if (!ebenso(dm, de)) f.push(`Mehrfach ändert ${dm.join(",")}, einzeln ${de.join(",")}`);
  if (!nach.find((t) => t.id === mehrId).geloescht || !nach.find((t) => t.id === einzelId).geloescht) f.push("nicht beide abgesagt");
  const merk = await q.evaluate(() => (JSON.parse(localStorage.getItem("buero-offene-absagen") || "[]")).map((x) => x.id));
  // beide Wege merken die Absage-Mail gleich (für online gebuchte; hier die IDs der zuletzt laufenden Absage)
  if (!merk.includes(einzelId)) f.push("Einzel-Absage ohne Merker");
  return f;
});

await pruefe("B5", "Teilfehler: ein Termin ist inzwischen weg → „N abgesagt, 1 nicht (…)“, die anderen trotzdem", async () => {
  const f = [];
  await q.evaluate(() => { document.querySelectorAll(".toast-undo").forEach((x) => x.remove()); });
  const tag2 = await q.evaluate(() => KR.addDaysISO(kTag(), 1));
  await q.evaluate((t) => { location.hash = "#kalender?tag=" + t; }, tag2); await warte(q, 500);
  await bOeffneMenue(); await q.click('dialog[open] [data-maschnell="tag"]'); await warte(q, 150);
  const ids = await bGewaehlt(); if (ids.length < 3) return "Testdaten: zu wenige Termine";
  await oben().locator("footer button[value=ok]").click(); await warte(q, 300);
  await q.evaluate((id) => { const T = window.__FAKE.tabellen; T.kalender_termine = T.kalender_termine.filter((t) => t.id !== id); }, ids[0]);
  await oben().locator("footer button[value=ok]").click(); await warte(q, 600);
  const toast = await q.locator(".toast-undo .toast-text").textContent().catch(() => "");
  if (toast !== `${ids.length - 1} abgesagt, 1 nicht (keine Berechtigung oder schon weg)`) f.push("Hinweis: " + toast);
  const n = await q.evaluate((ids) => window.__FAKE.tabellen.kalender_termine.filter((t) => ids.includes(t.id) && t.geloescht).length, ids);
  if (n !== ids.length - 1) f.push(n + " abgesagt statt " + (ids.length - 1));
  return f;
});

await pruefe("B6", "Doppel-Tipp: Auswahl und Bestätigung öffnen sich nur einmal, nur ein Rückgängig-Hinweis", async () => {
  const f = [];
  await q.evaluate(() => { document.querySelectorAll(".toast-undo").forEach((x) => x.remove()); });
  const tag3 = await q.evaluate(() => KR.addDaysISO(kTag(), 1));
  await q.evaluate((t) => { location.hash = "#kalender?tag=" + t; }, tag3); await warte(q, 500);
  await q.click("#kMehr"); await warte(q, 150); await q.dblclick("[data-mamenue]").catch(() => {}); await warte(q, 600);
  if ((await q.locator("dialog[open]").count()) !== 1) f.push((await q.locator("dialog[open]").count()) + " Fenster nach Doppelklick im Menü");
  await q.click('dialog[open] [data-maschnell="tag"]');
  await oben().locator("footer button[value=ok]").dblclick(); await warte(q, 400);
  if ((await q.locator("dialog[open]").count()) !== 2) f.push((await q.locator("dialog[open]").count()) + " Fenster nach Doppelklick auf „absagen“");
  await oben().locator("footer button[value=ok]").dblclick(); await warte(q, 700);
  if (await q.locator("dialog[open]").count()) f.push("Fenster bleibt offen");
  if ((await q.locator(".toast-undo").count()) !== 1) f.push((await q.locator(".toast-undo").count()) + " Rückgängig-Hinweise");
  return f;
});

await pruefe("B7", "Prüfungen nie in der Schnellwahl (einzeln mit Warnung), Spiegel aus der Prüfungstafel und Sperrzeiten gar nicht", async () => {
  const f = [];
  await q.evaluate(() => { document.querySelectorAll(".toast-undo").forEach((x) => x.remove()); });
  const tag4 = await q.evaluate(() => KR.addDaysISO(kTag(), 1));
  await q.evaluate((tag) => {
    const neu = [
      { id: "w43-pr", art: "pruefung", von: "06:00", bis: "07:00", payload: {} },
      { id: "w43-sp", art: "pruefung", von: "06:10", bis: "07:00", payload: { pruefungstermin_id: "pt-w43" } },
      { id: "w43-bl", art: "block", von: "06:20", bis: "07:00", payload: {} },
    ].map((x) => Object.assign({ fahrschule_id: S.fsId, fahrlehrer_id: "fl-1", schueler_id: "s1", datum: tag, status: "geplant", geloescht: false, fahrzeug: "" }, x));
    window.__FAKE.tabellen.kalender_termine.push(...JSON.parse(JSON.stringify(neu))); S.termine.push(...neu);
    location.hash = "#kalender?tag=" + tag;
  }, tag4); await warte(q, 500);
  await bOeffneMenue();
  const ids = await q.evaluate(() => [...document.querySelectorAll("dialog[open] [data-maid]")].map((c) => c.dataset.maid));
  if (!ids.includes("w43-pr")) f.push("Prüfung (Kalender) nicht angeboten");
  if (ids.includes("w43-sp")) f.push("Spiegel aus der Prüfungstafel angeboten");
  if (ids.includes("w43-bl")) f.push("Sperrzeit angeboten");
  await q.click('dialog[open] [data-maschnell="alle"]'); await warte(q, 150);
  if ((await bGewaehlt()).includes("w43-pr")) f.push("Prüfung in der Schnellwahl");
  if (await q.isVisible("dialog[open] [data-maprwarn]")) f.push("Warnung ohne Prüfung");
  await q.check('dialog[open] [data-maid="w43-pr"]'); await warte(q, 100);
  if (!(await q.isVisible("dialog[open] [data-maprwarn]"))) f.push("keine Warnung bei Prüfung");
  return f;
});

await pruefe("B8", "Filter Fahrlehrer und Auto grenzen die Liste ein, Auswahl außerhalb fällt weg", async () => {
  const f = [];
  await q.selectOption("dialog[open] [data-mafl]", "fl-2"); await warte(q, 200);
  const fl = await q.evaluate(() => [...document.querySelectorAll("dialog[open] [data-maid]")].map((c) => S.termine.find((t) => t.id === c.dataset.maid).fahrlehrer_id));
  if (!fl.length || fl.some((x) => x !== "fl-2")) f.push("Fahrlehrer-Filter: " + [...new Set(fl)].join(","));
  if ((await bGewaehlt()).some((id) => !fl.length)) f.push("Auswahl bleibt");
  await q.selectOption("dialog[open] [data-mafl]", ""); await warte(q, 150);
  const auto = await q.evaluate(() => document.querySelector("dialog[open] [data-maauto] option:nth-child(2)").value);
  await q.selectOption("dialog[open] [data-maauto]", auto); await warte(q, 200);
  const fz = await q.evaluate(() => [...document.querySelectorAll("dialog[open] [data-maid]")].map((c) => S.termine.find((t) => t.id === c.dataset.maid).fahrzeug));
  if (!fz.length || fz.some((x) => x !== auto)) f.push("Auto-Filter: " + [...new Set(fz)].join(","));
  return f;
});

await pruefe("B9", "Zurück-Taste schließt die Auswahl, nichts abgesagt", async () => {
  const vor = await zeilen();
  await q.goBack(); await warte(q, 500);
  const f = [];
  if (await q.locator("dialog[open]").count()) f.push("Auswahl noch offen");
  if ((await zeilen()) !== vor) f.push("Zeilen verändert");
  return f;
});

await pruefe("B10", "Handy 412 px und dunkel: Auswahl ohne seitliches Wischen, Knopf unten sichtbar", async () => {
  const H = await oeffneBuero({ breite: 412, hoehe: 915, dunkel: true, hash: "#kalender?tag=" + BMORGEN });
  await H.page.click("#kMehr"); await warte(H.page, 200);
  // Menü ganz im Fenster (Richter W43: bei 412 px lag es links außerhalb)
  const menue = await H.page.evaluate(() => { const r = document.querySelector(".ma-menue").getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), innerWidth]; });
  await H.page.click("[data-mamenue]"); await warte(H.page, 650);
  await H.page.click('dialog[open] [data-maschnell="tag"]'); await warte(H.page, 150);
  await bild(H.page, "buero-7-handy-dunkel");
  const r = await H.page.evaluate(() => { const d = document.querySelector("dialog[open]"); const k = d.querySelector("footer button[value=ok]").getBoundingClientRect();
    return { breit: Math.max(document.documentElement.scrollWidth - innerWidth, d.scrollWidth - d.clientWidth), unten: k.bottom <= innerHeight && k.height >= 44 }; });
  await H.ctx.close();
  const f = []; if (r.breit > 0) f.push(r.breit + " px zu breit"); if (!r.unten) f.push("Knopf unten nicht sichtbar/zu klein");
  if (menue[0] < 0 || menue[1] > menue[2]) f.push("Menü „⋯“ ragt aus dem Fenster: " + menue.join("/"));
  return f.concat(H.konsole);
});

await pruefe("B12", "niedriges Fenster (Handy quer 915×412): Doppelklick auf „absagen“ öffnet nur die Bestätigung, sagt nichts ab", async () => {
  const H = await oeffneBuero({ breite: 915, hoehe: 412, hash: "#kalender?tag=" + BMORGEN });
  await H.page.click("#kMehr"); await warte(H.page, 200); await H.page.click("[data-mamenue]"); await warte(H.page, 650);
  await H.page.click('dialog[open] [data-maschnell="tag"]'); await warte(H.page, 150);
  const vor = await H.page.evaluate(() => window.__FAKE.tabellen.kalender_termine.filter((t) => t.geloescht).length);
  await H.page.locator("dialog[open] footer button[value=ok]").last().dblclick(); await warte(H.page, 500);
  const r = await H.page.evaluate(() => ({ offen: document.querySelectorAll("dialog[open]").length, weg: window.__FAKE.tabellen.kalender_termine.filter((t) => t.geloescht).length }));
  await H.ctx.close();
  const f = []; if (r.weg !== vor) f.push((r.weg - vor) + " Termine ohne Bestätigung abgesagt"); if (r.offen !== 2) f.push(r.offen + " Fenster offen statt 2 (Auswahl + Bestätigung)");
  return f.concat(H.konsole);
});

await pruefe("B11", "Büro: keine Fehler in der Konsole, kein Browser-Dialog", () => B.konsole);
await B.ctx.close();

// ---------- R2n M2/M3: Übernahme von Online-Buchungen in der App (echte pullPublicBookings) ----------
const C = await starteApp({ rolle: "fahrlehrer" }, { public_bookings: [] });
const pull = (termine, buchung, schueler) => C.page.evaluate(async ({ termine, buchung, schueler }) => {
  const d = new Date(Date.now() + 2 * 864e5), tag = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  DB.students = schueler; DB.lessons = termine.map((t) => Object.assign({ date: tag, von: "09:30", bis: "11:00", art: "fahrstunde", status: "geplant", name: "", note: "" }, t));
  window.__T.public_bookings = [Object.assign({ id: "r2n-b", fahrlehrer_id: "u-ich", status: "bestaetigt", merged: false, art: null, subtyp: "uebung", fahrzeug_typ: "schalt", datum: tag, von: "09:30", bis: "11:00", schueler_name: "Gina Gewinner", schueler_telefon: null, created_at: new Date().toISOString() }, buchung)];
  await pullPublicBookings();
  return { tag, vermerk: window.__T.public_bookings[0].merged_lesson_id, termine: DB.lessons.map((l) => ({ id: l.id, sid: l.sid || null, name: l.name || "", bid: l.onlineBookingId || null })) };
}, { termine, buchung, schueler });
const GINA = { id: "g", name: "Gina Gewinner", telefon: "" }, OTTO = { id: "o", name: "Otto Original", telefon: "" };
await pruefe("R1", "M2: Zur selben Zeit steht die Stunde eines ANDEREN Schülers → die Buchung bekommt einen eigenen Termin", async () => {
  const r = await pull([{ id: "alt", sid: "o" }], {}, [GINA, OTTO]);
  const alt = r.termine.find((t) => t.id === "alt"), neu = r.termine.filter((t) => t.id !== "alt");
  return !alt.bid && neu.length === 1 && neu[0].sid === "g" && neu[0].bid === "r2n-b" && r.vermerk === neu[0].id ? null : JSON.stringify(r);
});
await pruefe("R2", "M2: Termin desselben Schülers oder ohne Schüler → wird verknüpft, kein zweiter Termin", async () => {
  const f = [];
  for (const sid of ["g", null]) { const r = await pull([{ id: "alt", sid }], {}, [GINA, OTTO]); if (r.termine.length !== 1 || r.termine[0].bid !== "r2n-b" || r.vermerk !== "alt" || r.termine[0].sid !== "g") f.push(sid + ": " + JSON.stringify(r)); }
  return f;
});
await pruefe("R2b", "Termin nur mit Namen: anderer Name → eigener Termin; Schüler nicht eindeutig, aber gemeinsamer Namensteil → verknüpft; ganz anderer Schüler → eigener Termin", async () => {
  const f = [];
  let r = await pull([{ id: "alt", sid: null, name: "Otto Original" }], {}, [GINA, OTTO]); if (r.termine.length !== 2 || r.termine.find((t) => t.id === "alt").bid) f.push("nur Name: " + JSON.stringify(r));
  const MAXI = { id: "m", name: "Maximilian Muster", telefon: "" };
  r = await pull([{ id: "alt", sid: "m" }], { schueler_name: "Max Muster" }, [MAXI, OTTO]); if (r.termine.length !== 1 || r.vermerk !== "alt") f.push("Namensteil: " + JSON.stringify(r));
  for (const [da, bucht] of [["Anna Müller", "Ben Müller"], ["Anna von Berg", "Ben von Stein"]]) { r = await pull([{ id: "alt", sid: "x" }], { schueler_name: bucht }, [{ id: "x", name: da, telefon: "" }]); if (r.termine.length !== 2) f.push(bucht + " an " + da + ": " + JSON.stringify(r)); }
  r = await pull([{ id: "alt", sid: "o" }], { schueler_name: "Max Muster" }, [MAXI, OTTO]); if (r.termine.length !== 2) f.push("fremd: " + JSON.stringify(r));
  return f;
});
await pruefe("R3", "M3: schueler_id der Buchung gilt, auch wenn der Schüler einem Kollegen gehört (Name bleibt sichtbar)", async () => {
  const r = await pull([], { schueler_id: "fremd-1" }, [OTTO]);
  return r.termine.length === 1 && r.termine[0].sid === "fremd-1" && r.termine[0].name === "Gina Gewinner" ? null : JSON.stringify(r);
});
await pruefe("R4", "M3: Kalender, Termin-Fenster, Start und Statistik zeigen den Termin mit fremdem Schüler ohne Absturz", async () => {
  const f = [];
  const r = await pull([], { schueler_id: "fremd-1" }, [OTTO]);
  await C.page.evaluate((tag) => routeKalender("tag", tag), r.tag); await warte(C.page, 400);
  if (!/Gina Gewinner/.test(await C.page.textContent("#view"))) f.push("Name fehlt im Kalender");
  await C.page.evaluate((id) => openEventSheet("lesson", id, "fremd-1"), r.termine[0].id); await warte(C.page, 400);
  const kopf = await C.page.textContent("#sheet .sheet-h"); if (kopf !== "Gina Gewinner") f.push("Fenster-Titel " + kopf);
  await C.page.evaluate(() => { closeSheet(); routeKalender("woche"); }); await warte(C.page, 300);
  await C.page.evaluate(() => routeKalender("monat")); await warte(C.page, 300);
  await C.page.evaluate(() => { routeHome(); }); await warte(C.page, 300);
  await C.page.evaluate(() => { routeStats("cur"); }); await warte(C.page, 300);
  return f.concat(C.js);
});
await C.ctx.close();

await browser.close(); server.close();
console.log(`\n${ok} ok, ${fehler} Fehler`);
process.exit(fehler ? 1 : 0);
