// Rollen-Test (🗣 Serband 21.11.2026: „sorge dafür, dass solche Fehler nicht nochmal vorkommen“).
// Anlass: Jelena (Leitung und Fahrlehrerin) fand in der App keinen Weg, Schüler anzulegen, und bekam nicht
// ihre eigene Fahrlehrer-Ansicht. Dieser Test spielt JEDE Rolle vom Start der App bis zum gespeicherten Schüler durch:
//   Fahrlehrer · Leitung (reine) · Leitung, die selbst fährt · Büro · Super-Admin · gesperrt · gelöscht
// über den echten Anmeldeweg (afterLogin), am Handy hoch (360) und quer (740×360)
// Je Rolle wird geprüft:
//   (1) die richtige Startansicht (eigene Fahrlehrer-Ansicht oder Gesamtansicht der Fahrschule)
//   (2) der Umschalter in die Gesamtübersicht ist genau bei Betreiber und Leitung-fährt-selbst da
//   (3) auf dem Reiter „Schüler“ gibt es einen sichtbaren Knopf zum Anlegen (mind. 44 px hoch)
//   (4) ein neuer Schüler wird wirklich in die Datenbank geschrieben – in der eigenen Ansicht beim eigenen Fahrlehrer
//   (5) keine JS-Fehler
//   (6) K8 „Zahlung ausstehend“ (23.11.2026): R12 Hinweis am bestehenden Termin + Sperre für neue Termine, keine Büro-Knöpfe in der App;
//       R13 Büro-Seite: Büro, Leitung, Super-Admin sehen die Knöpfe, ein Fahrlehrer kommt nicht hinein
//   (7) Paket-Baukasten (Werkstatt 13, 24.11.2026): R19 Büro, Leitung und Super-Admin legen einen Schüler mit Paket an (Verkauf beim Speichern)
//   (8) v220 (🗣 Serband 25.12.2026) App und Büro sind getrennt, jedes mit eigener Anmeldung, kein Weg dazwischen:
//       Büro in der App sieht nur die Hinweis-Seite mit der Adresse (R20, R27), Fahrlehrer im Büro „Kein Zugang“ (R13),
//       nirgends ein Knopf, Link oder Sprung zur anderen Seite (R16, R23, R37), ein alter Startseiten-Wert „buero“ zählt nicht (R21, R22),
//       Passwort-Link je Rolle ohne Sprung (R22, R26), abgelaufener Link mit Text (R22)
//   (9) W17 (🗣 Serband 26.11.2026): Gesamtübersicht nur Leitung und Super-Admin. W16: Leitung, die selbst fährt, und Super-Admin mit
//       Fahrschule wählen ihre Startansicht in den Einstellungen (R6–R8, R24); kein Streifen und kein Umschalter (R2)
//  (10) v220: Super-Admin ohne eigene Fahrschule kommt aus einer fremden Fahrschule zurück (R50); Nutzungsbedingungen: erst weiter,
//       wenn die Datenbank die Zustimmung wirklich gespeichert hat (R51); Abmelden sichert vorher alles (R25, R26)
//       App und Büro zusammen in einem Browser, jede Rolle mit echter Bibliothek und echten Formularen (R52): anmelden, abmelden je Seite,
//       alle Geräte, Passwort-Link, gesperrt, Nutzungsbedingungen, alte Einladung, zwei Konten nebeneinander, Rolle geändert
//  (11) S1 (🗣 Serband 25.12.2026, „Storniert“): gelaufene Stunde mit „Ja“ löschen (R12); Büro-Seite: „Storniert“ mit Wiederherstellen für
//       Büro, Leitung und Super-Admin, „Endgültig löschen“ nur für Leitung (auch die selbst fährt) und Super-Admin (R49)
//  (12) Büro am Handy (25.12.2026, weiße Ansicht mit Leiste unten, R53): je Rolle Leiste, „Mehr“ mit jedem Punkt vom PC-Menü, Sperren und
//       Wechseln nur beim Büro-Konto, Leiste hinter der PIN gesperrt, über Leiste und Plus bis zum gespeicherten Schüler, ihn über Suche und „Mit Hinweis“ finden und die Akte öffnen.
//       Seit 28.12.2026 dazu der Kalender: Tag wählen, in eine freie Stelle tippen oder Kreis und Plus, Termin speichern, mit richtigem Tag, Fahrlehrer und Uhrzeit
// Die App läuft lokal mit einer Attrappe statt Datenbank (kein Netz, erfundene Namen „Muster“).
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/rollen-test.mjs        (auch in der GitHub-Prüfung)
// Gegenprobe: ROLLEN_SEITE=/tmp/alt/index.html … (alter Stand muss bei „Leitung fährt selbst“ durchfallen)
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
    const start = pfad === "/" || pfad === "/index.html";
    // ROLLEN_SEITE=/pfad/index.html prüft eine andere Fassung (Gegenprobe gegen einen alten Stand)
    const datei = await readFile(start && process.env.ROLLEN_SEITE ? process.env.ROLLEN_SEITE : join(ROOT, start ? "index.html" : pfad));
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
const warte = (page, ms = 250) => page.waitForTimeout(ms);

const FS = "fs-muster";
// wahl: Startansichten in den Einstellungen (erste = Vorgabe; leer = keine Wahl). nurHinweis: die App zeigt nur den Hinweis auf das Büro.
// kurz: nur Start, Menü und Startseite prüfen (Sonderfälle). nurHoch: nur am Handy hoch.
const ROLLEN = [
  { n: "Fahrlehrer", prof: { rolle: "fahrlehrer" }, eigen: true, wahl: [] },
  { n: "Fahrlehrer ohne App", prof: { rolle: "fahrlehrer", ohne_app: true }, eigen: true, wahl: [], kurz: true, nurHoch: true },
  // K12/K17: Kennzeichen „fährt selbst“ bei einem Fahrlehrer (falsch gesetzt) gibt keine Leitungs-Rechte
  { n: "Fahrlehrer mit faehrt_selbst", prof: { rolle: "fahrlehrer", faehrt_selbst: true }, eigen: true, wahl: [] },
  { n: "Leitung", prof: { rolle: "fahrschule_admin" }, eigen: false, wahl: [] },
  { n: "Leitung fährt selbst", prof: { rolle: "fahrschule_admin", faehrt_selbst: true }, eigen: true, wahl: ["eigen", "gesamt"] },
  { n: "Büro", prof: { rolle: "buero" }, nurHinweis: true },
  { n: "Super-Admin", prof: { rolle: "super_admin" }, eigen: true, wahl: ["eigen", "gesamt"] },
  // Super-Admin ohne Fahrschule: keine „Fahrschule“ als Startseite (die Schul-Wahl bleibt im Büro)
  { n: "Super-Admin ohne Fahrschule", prof: { rolle: "super_admin", fahrschule_id: null }, eigen: true, wahl: [], kurz: true, nurHoch: true },
  // Unbekannte oder leere Rolle: nie weiterleiten, keine Wahl (W13: keine Schleifen)
  { n: "Unbekannte Rolle", prof: { rolle: "" }, eigen: true, wahl: [], kurz: true, nurHoch: true },
  // Gesperrter oder gelöschter Zugang (Fable 21.11.): kommt gar nicht erst hinein
  { n: "Gesperrt", prof: { rolle: "fahrlehrer", aktiv: false }, gesperrt: true },
  { n: "Gelöscht", prof: { rolle: "entfernt", aktiv: false }, gesperrt: true },
];
const GROESSEN = [{ n: "360", w: 360, h: 780 }, { n: "quer", w: 740, h: 360 }];

// Startet die App mit der Attrappe über den echten Anmeldeweg. behalte: gemerkte Startseite (Gerätespeicher) nicht löschen.
// vorher: Code, der vor afterLogin läuft (z. B. Passwort-Link offen). Gibt die Adresse danach zurück (sie muss die App bleiben).
async function starteApp(page, prof, { behalte = false, vorher = "" } = {}) {
  try {
    await page.evaluate(async ({ prof, FS, behalte, vorher }) => {
      for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
      window.__schreib = [];
      const user = { id: "u-ich", email: "ich@example.org" };
      const antwort = (tab, art, einzeln) => {
        if (tab === "fahrschulen" && einzeln) return { data: { id: FS, name: "Fahrschule Muster", aktiv: true, konfiguration: {} }, error: null };
        if (tab === "profiles" && einzeln) return { data: Object.assign({ id: "u-ich", name: "Ich Muster", email: user.email, fahrschule_id: FS, aktiv: true, agb_akzeptiert_version: typeof AGB_VERSION !== "undefined" ? AGB_VERSION : "1.0" }, prof), error: null };
        if (tab === "profiles") return { data: [{ id: "u-ich", name: "Ich Muster", fahrschule_id: FS, aktiv: true, ...prof }, { id: "u-anna", name: "Anna Muster", rolle: "fahrlehrer", fahrschule_id: FS, aktiv: true }], error: null };
        // R3 T2: eine Büro-Aufgabe für mich, eine für die Kollegin (R46)
        if (tab === "schueler_aufgaben" && !einzeln) return { data: [{ id: "ag-ich", fahrschule_id: FS, text: "Auto tanken Muster", fuer_profil_id: "u-ich", faellig_am: "2099-01-05", faellig_um: "09:30:00", notiz: "https://example.org/" + "x".repeat(200) }, { id: "ag-alt", fahrschule_id: FS, text: "y".repeat(120), fuer_profil_id: "u-ich", faellig_am: "2020-01-05", dringend: true }, { id: "ag-anna", fahrschule_id: FS, text: "Nur fuer Anna Muster", fuer_profil_id: "u-anna" }], error: null };
        // W34: ein geteiltes Auto der Fahrschule (für R28)
        if (tab === "fahrschule_fahrzeuge" && !einzeln) return { data: [{ id: "fz-q2", fahrschule_id: FS, name: "Q2 Muster", typ: "schalt", aktiv: true, fahrlehrer_ids: ["u-ich", "u-anna"] }], error: null };
        return { data: einzeln ? null : [], error: null, count: 0 };
      };
      // W34: Kollegen und Belegung (fremder Termin mit Schülerfeldern, die die App NIE zeigen darf)
      const heuteIso = (() => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); })();
      const rpcAntwort = (name) => name === "fs_kollegen" ? [{ id: "u-anna", name: "Anna Muster", klassen: ["B"] }]
        : name === "kalender_abo_status" ? { darf: true, aktiv: false }
        : name === "pruefungs_testfahrt_stand" ? { an: prof.rolle === "super_admin", regeln: null } // wie der Server bei ausgeschaltetem Schalter
        : name === "fs_fahrzeug_belegung" ? [{ id: "fremd-1", datum: heuteIso, von: "10:00", bis: "11:30", art: "fahrstunde", fahrzeug: "Q2 Muster", fahrlehrer_id: "u-anna", fahrlehrer_name: "Anna Muster", eigen: false, schueler_name: "GEHEIM Schüler", payload: { note: "GEHEIM" } }] : null;
      const baue = (tab) => {
        const st = { tab, art: "select", einzeln: false, werte: null };
        const q = new Proxy(function () {}, {
          get: (_t, k) => {
            if (k === "then") return (ok, nein) => {
              if (st.art !== "select") window.__schreib.push({ tab: st.tab, art: st.art, werte: st.werte });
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
      const auth = { getUser: async () => ({ data: { user }, error: null }), getSession: async () => ({ data: { session: { user, access_token: "x" } }, error: null }), signOut: async () => ({ error: null }), updateUser: async () => ({ data: { user }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) };
      const supa = { from: baue, rpc: async (name) => ({ data: rpcAntwort(name), error: null }), auth, functions: { invoke: async () => ({ data: {}, error: null }) }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} };
      window.getSupa = () => supa;
      // Gerätespeicher gehört diesem Konto (wie nach einer echten Anmeldung), sonst startet die App zum Schutz neu
      try { const ks = localStorage.getItem("kompass-startseite"); localStorage.clear(); if (behalte && ks) localStorage.setItem("kompass-startseite", ks); localStorage.setItem(OWNER_KEY, user.id); } catch (e) {}
      _dbEigentuemer = user.id;
      ensureDB(); DB.students = []; DB.lessons = []; DB.exams = [];
      if (vorher) (0, eval)(vorher);
      // Der echte Anmeldeweg der App (Profil laden, Sperre, Fahrschule, Menü, Startansicht) – keine Abkürzung
      _authUser = user;
      await afterLogin(user);
    }, { prof, FS, behalte, vorher });
  } catch (e) {
    // Weiterleitung mitten im Aufruf: die Seite ist weg, das ist hier gewollt (W16)
    if (!/context was destroyed|navigation|Target closed|closed/i.test(String(e.message || e))) throw e;
  }
  await warte(page, 800);
  return page.url();
}
const aufBuero = (url) => /buero\.html/.test(url);
// v220: Hinweis-Seite für das Büro in der App (Texte wie im Auftrag)
const hinweisPruefen = (page, { gespeichert = false } = {}) => page.evaluate(async ({ adresse, gespeichert }) => {
  const f = [], h = document.getElementById("bueroHinweis"); if (!h || getComputedStyle(h).display === "none") return "kein Hinweis";
  if (document.querySelectorAll("#bueroHinweis").length !== 1) f.push("mehrere Hinweis-Seiten");
  if (_fsAgg || (await _fsEnterAggMode("fs-muster")) !== false) f.push("Gesamtansicht offen");
  if (document.getElementById("agbGate")) f.push("Nutzungsbedingungen davor");
  const a = document.getElementById("bhAdresse"), b = document.getElementById("bhAbmelden"), p = document.getElementById("bhPasswort");
  if (document.getElementById("bhOeffnen")) f.push("alter Knopf „Büro-Seite öffnen“");
  if (!a || a.href !== adresse || a.textContent.trim() !== adresse) f.push("Adresse: " + (a && a.href + " / " + a.textContent));
  if (!b || b.textContent.trim() !== "Abmelden") f.push("„Abmelden“ fehlt");
  for (const k of [a, b]) if (k && k.getBoundingClientRect().height < 47.5) f.push(k.id + " nur " + Math.round(k.getBoundingClientRect().height) + " px hoch");
  if (!/Dein Zugang ist für das Büro/.test(h.textContent)) f.push("Text fehlt");
  if ((!!p && !p.hidden && p.textContent === "Dein neues Passwort ist gespeichert.") !== gespeichert) f.push("Zeile „gespeichert“: " + (p && !p.hidden ? p.textContent : "nicht da"));
  if (document.documentElement.scrollWidth > innerWidth + 1) f.push("seitlich verschiebbar");
  return f;
}, { adresse: basis + "buero.html", gespeichert });
// v220: Gibt es irgendwo auf der sichtbaren Seite, im Menü oder in einem Fenster einen Weg ins Büro?
const BUERO_WEGE = () => [...document.querySelectorAll("a[href],button,[onclick]")].filter((e) => /buero\.html|ZurBuero/.test((e.getAttribute("href") || "") + (e.getAttribute("onclick") || "")) || /^zur büro-seite|büro-seite (am pc )?öffnen/i.test(e.textContent.trim()) || e.matches('[data-ks-start="buero"],#h2Buero,#fsBueroLink')).map((e) => e.textContent.trim().slice(0, 40) || e.outerHTML.slice(0, 60));

for (const R of ROLLEN) {
  for (const g of R.gesperrt || R.nurHoch ? GROESSEN.slice(0, 1) : GROESSEN) {
    const ctx = await browser.newContext({ viewport: { width: g.w, height: g.h }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
    const page = await ctx.newPage();
    const jsFehler = [];
    page.on("pageerror", (e) => jsFehler.push(e.message));
    let dialogZahl = 0; // K7: Löschen/Stornieren darf keinen Dialog öffnen
    page.on("dialog", (d) => { dialogZahl++; d.dismiss().catch(() => {}); });
    if (process.env.ROLLEN_DEBUG) page.on("console", (m) => { if (m.type() === "warning" || m.type() === "error") console.log("  konsole:", m.text().slice(0, 200)); });
    await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
    await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 });
    await warte(page, 600);
    const P = `[${R.n} ${g.n}]`;
    const url = await starteApp(page, R.prof);
    await pruefe("R20", `${P} bleibt in der App (keine Weiterleitung)`, () => (aufBuero(url) ? "zur Büro-Seite weitergeleitet" : null));
    // v220: Das Büro arbeitet auf seiner eigenen Seite. In der App sieht es nur die Hinweis-Seite mit der Adresse.
    if (R.nurHinweis) {
      await pruefe("R20", `${P} nur die Hinweis-Seite: Adresse des Büros, „Abmelden“, kein Knopf „Büro-Seite öffnen“`, () => hinweisPruefen(page));
      await pruefe("R16", `${P} auch per Funktion weder Gesamtansicht noch Büro-Seite`, async () => { const agg = await page.evaluate(async () => (await _fsEnterAggMode("fs-muster")) || !!_fsAgg); return agg ? "Gesamtansicht offen" : aufBuero(page.url()) ? "Büro-Seite" : null; });
      await pruefe("R5", `${P} keine JS-Fehler`, () => jsFehler);
      await ctx.close();
      continue;
    }
    // Die Anmeldemaske ist hier nicht Gegenstand (sie wird über die Attrappe übersprungen)
    const maskeWeg = () => page.evaluate(() => { for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) { e.classList.add("hidden"); e.style.display = "none"; } } });
    if (R.gesperrt) {
      await pruefe("R0", `${P} kommt nicht hinein, sieht die Sperr-Meldung`, () => page.evaluate(() => {
        const err = (document.getElementById("loErr") || {}).textContent || "";
        return !_authUser && /gesperrt/i.test(err) ? null : "angemeldet=" + !!_authUser + " Meldung: " + String(err).slice(0, 80);
      }));
      await pruefe("R5", `${P} keine JS-Fehler`, () => jsFehler);
      await ctx.close();
      continue;
    }
    await maskeWeg();
    // K10 (Fable 22.11.): direkt nach der Anmeldung kein Zurück-Pfeil (es gibt keine vorige Seite) – in jeder Rolle
    const pfeilStart = await page.evaluate(() => { const b = document.getElementById("navBackBtn"); return !!b && !b.hidden; });
    await pruefe("R10", `${P} beim Start kein Zurück-Pfeil (keine tote Taste)`, async () => (pfeilStart ? "Pfeil sichtbar, Stapel: " + (await page.evaluate(() => _navStack.map((x) => x.name + (x.agg ? "*" : "")).join(" > "))) : null));

    await pruefe("R1", `${P} Startansicht: ${R.eigen ? "eigene Fahrlehrer-Ansicht" : "Gesamtansicht der Fahrschule"}`, () => page.evaluate(() => (_fsAgg ? "gesamt" : "eigen")).then((v) => (v === (R.eigen ? "eigen" : "gesamt") ? null : "ist " + v)));
    // W16: kein Umschalter im Menü und kein Streifen oben mehr; gewechselt wird nur in den Einstellungen (Startseite)
    await pruefe("R2", `${P} kein Umschalter im Menü, kein Streifen oben`, () => page.evaluate(() => {
      const f = [];
      if (/Admin-Gesamtübersicht|Zu meiner Fahrlehrer-Ansicht/.test(document.querySelector(".drawer-nav").textContent)) f.push("Umschalter im Menü");
      if (document.querySelector('#drawer [data-nav="__fstoggle"], #drawer [data-nav="fs_exit"]')) f.push("Umschalt-Knopf im Menü");
      const st = document.getElementById("saStreifen"); if (st && !st.hidden) f.push("Streifen oben sichtbar");
      return f;
    }));
    // R3 T4: Kalender-Abo in den Einstellungen nur in der eigenen Ansicht bei Fahrlehrer, Super-Admin und Leitung, die selbst fährt
    const aboSoll = R.eigen && R.prof.fahrschule_id !== null && (R.prof.rolle === "fahrlehrer" || R.prof.rolle === "super_admin" || (R.prof.rolle === "fahrschule_admin" && R.prof.faehrt_selbst === true));
    await pruefe("R38", `${P} Einstellungen: Kalender-Abo ${aboSoll ? "da" : "nicht da"}`, () => page.evaluate(async (soll) => {
      routeSettings();
      // auf die Status-Antwort warten statt fester 200 ms (unter Last zu knapp); soll er fehlen, 800 ms lang nicht auftauchen
      const sicht = () => { const k = document.getElementById("kalAboKasten"); return !!k && !k.hidden; };
      for (let t = 0; t < (soll ? 3000 : 800) && !sicht(); t += 50) await new Promise((r) => setTimeout(r, 50));
      const da = sicht();
      routeDashboard();
      return da === soll ? null : "ist " + (da ? "da" : "nicht da");
    }, aboSoll));
    // v220: weder auf „Heute“ noch in den Einstellungen oder im Menü ein Weg ins Büro
    await pruefe("R37", `${P} Startseite, Einstellungen und Menü: kein Weg ins Büro`, async () => {
      const f = [];
      for (const s of ["routeDashboard()", "routeSettings()"]) { await page.evaluate((s) => (0, eval)(s), s); await warte(page, 250); f.push(...(await page.evaluate(BUERO_WEGE)).map((x) => s + ": " + x)); }
      await page.evaluate(() => routeDashboard()); return f;
    });
    // T5 Rechtstexte (Entwürfe): Links in den App-Einstellungen vorläufig nur für den Super-Admin
    await pruefe("R45", `${P} Rechtstexte-Links in den Einstellungen: ${R.prof.rolle === "super_admin" ? "sichtbar" : "nicht sichtbar"}`, () => page.evaluate((super_) => {
      if (_fsAgg) return null;
      routeSettings();
      const da = !!document.querySelector('#rechtsLinks a[href="datenschutz.html"]');
      return da === super_ ? null : da ? "Links sichtbar, obwohl nicht Super-Admin" : "Links fehlen für den Super-Admin";
    }, R.prof.rolle === "super_admin"));
    // W16: Startseite in den Einstellungen (in der Gesamtansicht über „Einstellungen“ im Menü)
    const startseite = () => page.evaluate(async () => {
      if (_fsAgg) {
        openDrawer(); const b = document.querySelector('#drawer [data-nav="settings"]');
        if (!b) { closeDrawer(); return { keinMenue: true, werte: [], an: [], minH: 0, agg: true }; }
        b.click(); await new Promise((r) => setTimeout(r, 450));
      } else routeSettings();
      const k = [...document.querySelectorAll("#ksStartKasten [data-ks-start]")];
      return { werte: k.map((b) => b.dataset.ksStart), an: k.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.ksStart),
        minH: k.length ? Math.min(...k.map((b) => b.getBoundingClientRect().height)) : 0, agg: !!_fsAgg };
    });
    await maskeWeg();
    const sw = await startseite();
    await pruefe("R6", `${P} Einstellungen › Startseite: ${R.wahl.length ? R.wahl.join(" / ") : "keine Wahl"}`, () => {
      const f = [];
      if (sw.keinMenue && R.wahl.length) f.push("„Einstellungen“ fehlt im Menü der Gesamtansicht");
      if (sw.werte.join() !== R.wahl.join()) f.push("Wahl: " + (sw.werte.join(" / ") || "keine"));
      if (R.wahl.length && sw.an.join() !== R.wahl[0]) f.push("markiert: " + (sw.an.join() || "nichts"));
      if (R.wahl.length && sw.minH < 43.5) f.push("Knopf nur " + Math.round(sw.minH) + " px hoch");
      return f;
    });
    // Verlauf wie nach dem Start (die Prüfung oben hat nur nachgesehen; sonst führte ein späteres Zurück in die Einstellungen)
    await page.evaluate(() => { try { _navStack.length = 0; if (_fsAgg) routeFahrschuleDashboard(); else routeDashboard(); } catch (e) {} });

    // K12/K17/K13 (Werkstatt 12): Gesamtübersicht nur für Leitung, Super-Admin; Abmelden unter „Mehr“
    const darfGesamt = ["fahrschule_admin", "super_admin"].includes(R.prof.rolle); // W17: Büro nie (nur Büro-Seite)
    const gesamtWeg = !R.eigen || R.wahl.includes("gesamt"); // W16: Weg in die Gesamtübersicht = Startseite in den Einstellungen
    const sichtbar = (sel) => page.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => !e.closest("#loginOverlay") && getComputedStyle(e).display !== "none" && !e.closest("[hidden]")).length, sel);
    const GESAMT_SEL = '#drawer [data-nav="__fstoggle"], #drawer [data-nav="fs_dash"], #drawer [data-nav="fs_exit"], #saStreifen:not([hidden])';
    await maskeWeg();
    await pruefe("R15", `${P} Weg in die Gesamtübersicht ${gesamtWeg ? "da (Startseite)" : darfGesamt ? "–" : "nicht da"}`, async () => {
      const n = await sichtbar(GESAMT_SEL);
      const menueText = await page.evaluate(() => (document.querySelector(".drawer-nav") || {}).textContent || "");
      const f = [];
      if (gesamtWeg && !sw.agg && !sw.werte.includes("gesamt")) f.push("kein Weg in die Gesamtübersicht");
      if (!darfGesamt && (n || /Übersicht|Büro/.test(menueText))) f.push("Fahrlehrer sieht Gesamtübersicht/Büro im Menü: " + menueText.replace(/\s+/g, " ").slice(0, 120));
      return f;
    });
    // v220 (Fund): Ein Super-Admin ohne eigene Fahrschule hat keine Startseiten-Wahl. Aus einer fremden Fahrschule kommt er über die Einstellungen zurück.
    if (R.prof.rolle === "super_admin" && R.prof.fahrschule_id === null) await pruefe("R50", `${P} fremde Fahrschule öffnen, über Menü › Einstellungen zurück in die eigene Ansicht`, async () => {
      await page.evaluate(() => _fsEnterAggMode("fs-muster")); await warte(page, 600);
      if (!(await page.evaluate(() => !!_fsAgg))) return "Fahrschule nicht offen";
      const f = await page.evaluate(BUERO_WEGE);
      await page.evaluate(() => openDrawer()); await warte(page, 350);
      await page.click('#drawer [data-nav="settings"]', { timeout: 5000 }).catch(() => f.push("„Einstellungen“ fehlt im Menü")); await warte(page, 500);
      const h = await page.evaluate(() => { const b = document.getElementById("fsZurEigenen"); return b ? b.getBoundingClientRect().height : 0; }); if (h < 43.5) f.push("Knopf „Zu meiner Fahrlehrer-Ansicht“: " + h + " px");
      await page.click("#fsZurEigenen", { timeout: 4000 }).catch(() => {}); await warte(page, 700);
      if (await page.evaluate(() => !!_fsAgg)) f.push("sitzt in der fremden Fahrschule fest");
      return f;
    });
    if (R.kurz) {
      await pruefe("R5", `${P} keine JS-Fehler`, () => jsFehler);
      await ctx.close();
      continue;
    }
    await pruefe("R16", `${P} Büro-Seite nirgends${darfGesamt ? ", auch nicht in der Gesamtansicht und ihrem Menü" : "; Gesamtansicht nicht per Funktion"}`, async () => {
      const f = [];
      if (!darfGesamt) {
        const r = await page.evaluate(async () => { const a = await _fsEnterAggMode("fs-muster"); return { a, agg: !!_fsAgg }; });
        if (r.a !== false || r.agg) f.push("Gesamtansicht per Funktion geöffnet");
        f.push(...(await page.evaluate(BUERO_WEGE)));
      } else {
        await page.evaluate(async () => { if (!_fsAgg) await _fsEnterAggMode((_authProfile && _authProfile.fahrschule_id) || "fs-muster"); }); await warte(page, 600);
        if (!(await page.evaluate(() => !!_fsAgg && !!document.querySelector('#drawer [data-nav="fs_kalender"]')))) f.push("Gesamtansicht nicht offen");
        f.push(...(await page.evaluate(BUERO_WEGE)));
        await page.evaluate(async () => { if (_hatAdminUmschalter() && _fsAgg) await _fsExitAggMode(); }); await warte(page, 500);
      }
      if (aufBuero(page.url())) f.push("zur Büro-Seite gesprungen");
      return f;
    });
    // W14 (24.11.2026): Urlaub trägt die Gesamtansicht per Blatt ein (Person aus der Liste), gespeichert mit Fahrlehrer-ID
    if (darfGesamt) await pruefe("R19", `${P} W14 Urlaub eintragen: Person aus der Liste, mit Fahrlehrer-ID, ohne Eingabefenster`, async () => {
      const f = [];
      await page.evaluate(async () => { if (!_fsAgg) await _fsEnterAggMode((_authProfile && _authProfile.fahrschule_id) || "fs-muster"); }); await warte(page, 600);
      const vorher = dialogZahl;
      await page.evaluate(() => { window.__schreib = []; routeFahrschuleUrlaub(); fsUrlaubHinzufuegen(); }); await warte(page, 500);
      const opt = await page.evaluate(() => [...document.querySelectorAll("#urWer option")].map((o) => o.value));
      if (!opt.includes("u-anna")) f.push("Fahrlehrerin fehlt in der Auswahl: " + opt.join(","));
      const knopf = await page.evaluate(() => { const b = document.getElementById("urSpeichern"); const r = b && b.getBoundingClientRect(); return r ? r.height : 0; });
      if (knopf < 43.5) f.push("Knopf „Eintragen“ nur " + knopf + " px hoch");
      await page.evaluate(() => { const w = document.getElementById("urWer"); w.value = "u-anna"; w.dispatchEvent(new Event("change")); document.getElementById("urSpeichern").click(); }); await warte(page, 600);
      const ins = await page.evaluate(() => window.__schreib.filter((x) => x.tab === "fahrschule_urlaub" && x.art === "insert").map((x) => x.werte));
      if (ins.length !== 1 || ins[0].fahrlehrer_id !== "u-anna" || ins[0].mitarbeiter_name !== "Anna Muster") f.push("Eintrag falsch: " + JSON.stringify(ins));
      if (dialogZahl !== vorher) f.push("Eingabefenster (prompt) geöffnet");
      await page.evaluate(async () => { try { closeSheet(); } catch (e) {} if (_hatAdminUmschalter() && _fsAgg) await _fsExitAggMode(); }); await warte(page, 500);
      return f;
    });
    if (!darfGesamt) {
      await pruefe("R17", `${P} #fs_dash und eingeschleuster Menüpunkt öffnen nichts`, async () => {
        const f = [];
        const vorher = await page.evaluate(() => (view.firstElementChild || {}).className + "|" + $("#tbTitle").textContent);
        await page.evaluate(() => { location.hash = "#fs_dash"; routeFahrschuleDashboard(); routeFahrschuleLehrer(); routeFahrschuleFahrzeuge(); routeFahrschuleStatistik(); });
        await page.evaluate(() => { const b = document.createElement("button"); b.className = "nav-item"; b.dataset.nav = "fs_dash"; b.id = "fakeFs"; document.querySelector(".drawer-nav").appendChild(b); b.click(); }); await warte(page, 500);
        const nachher = await page.evaluate(() => (view.firstElementChild || {}).className + "|" + $("#tbTitle").textContent + "|" + !!_fsAgg);
        if (/true$/.test(nachher)) f.push("Gesamtansicht offen");
        if (nachher.replace(/\|(true|false)$/, "") !== vorher) f.push("Ansicht hat gewechselt: " + vorher + " → " + nachher);
        await page.evaluate(() => { document.getElementById("fakeFs")?.remove(); location.hash = ""; });
        return f;
      });
    }
    await pruefe("R18", `${P} „Abmelden“ ganz unten unter „Mehr“, nicht in den Einstellungen`, async () => {
      const f = [];
      await page.evaluate(() => openDrawer()); await warte(page, 600);
      const d = await page.evaluate(() => {
        const b = document.getElementById("drawerLogoutBtn"), nav = document.querySelector(".drawer-nav");
        const r = b ? b.getBoundingClientRect() : null, nr = nav.getBoundingClientRect();
        const frei = r && r.width > 0 && r.top >= 0 && r.bottom <= innerHeight + 1 && (() => { const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e && (e === b || b.contains(e)); })();
        const o = { da: !!r && r.height > 0, frei: !!frei, unterNav: !!r && r.top >= nr.bottom - 1, nachNav: !!b && !!(nav.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING), imNav: !!nav.querySelector("[onclick*='doLogout']"), h: r ? Math.round(r.height) : 0 };
        closeDrawer(); routeSettings();
        o.einst = /Abmelden/.test(view.textContent) || !!view.querySelector("[onclick*='doLogout']");
        return o;
      });
      if (!d.da) f.push("Abmelden im Menü nicht sichtbar");
      else { if (!d.frei) f.push("Abmelden verdeckt oder außerhalb des Bildschirms"); if (!d.nachNav || !d.unterNav) f.push("Abmelden steht nicht unter den Menüpunkten"); if (d.h < 43.5) f.push("nur " + d.h + " px hoch"); }
      if (d.imNav) f.push("Abmelden doppelt im Menü");
      if (d.einst) f.push("Abmelden steht noch in den Einstellungen");
      return f;
    });
    await page.evaluate(() => { try { routeDashboard(); } catch (e) {} });

    // R3 T2: To-Dos zeigt die eigenen Büro-Aufgaben (nie die der Kollegin), abhaken speichert; Zurück bleibt ein Schritt
    await pruefe("R46", `${P} To-Dos „Vom Büro“: eigene Aufgabe sichtbar und abhakbar`, async () => {
      if (await page.evaluate(() => _fsAgg)) return null;
      await page.evaluate(() => { window.__schreib = []; routeTodos(); }); await warte(page, 400);
      const d = await page.evaluate(() => ({ t: view.textContent, n: _navStack.filter((x) => x.name === "routeTodos").length, h: (document.querySelector("[data-bacheck]") || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height }));
      const f = [];
      if (!/Vom Büro/.test(d.t) || !/Auto tanken Muster/.test(d.t) || !/05\.01\.2099, 09:30 Uhr/.test(d.t)) f.push("Aufgabe fehlt");
      if (/Nur fuer Anna/.test(d.t)) f.push("fremde Aufgabe sichtbar");
      if (!/dringend · überfällig seit 05\.01\.2020/.test(d.t)) f.push("Überfällig/dringend fehlt");
      const m = await page.evaluate(() => {
        const b = document.querySelector("[data-bacheck='ag-ich']"); b.scrollIntoView({ block: "center" });
        const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        return { breit: view.scrollWidth <= view.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth,
          tipp: [[-21, 0], [21, 0], [0, -21], [0, 21]].every(([dx, dy]) => document.elementFromPoint(x + dx, y + dy) === b),
          zaehler: document.querySelector("[data-tt='global'] .pt-cnt").textContent };
      });
      if (!m.breit) f.push("seitliches Wischen bei langer Notiz");
      if (!m.tipp) f.push("Haken kleiner als 44 px Tippfläche");
      if (m.zaehler !== "2") f.push("Zähler Allgemein: " + m.zaehler);
      if (d.n !== 1) f.push("Verlauf: " + d.n + "× To-Dos");
      await page.click("[data-bacheck='ag-ich']"); await warte(page, 400);
      const w = await page.evaluate(() => ({ s: window.__schreib.filter((x) => x.tab === "schueler_aufgaben" && x.art === "update").map((x) => Object.keys(x.werte).sort().join()), an: !!document.querySelector("[data-bacheck='ag-ich'].on"), n: _navStack.filter((x) => x.name === "routeTodos").length }));
      if (w.s.join("|") !== "erledigt_am,erledigt_von" || !w.an) f.push("Abhaken: " + JSON.stringify(w));
      if (w.n !== 1) f.push("Abhaken legt Zurück-Schritte an");
      const k = await page.evaluate(() => { routeDashboard(); const e = document.querySelector("[data-k='todos'] .h2-k-w"); const w = e ? e.textContent : null; routeTodos(); return w; });
      if (k !== null && k !== "1") f.push("Kachel To-dos: " + k);
      return f;
    });
    await page.evaluate(() => { try { _bueroAufgaben = []; routeDashboard(); } catch (e) {} });

    // Reiter „Schüler“: Knopf zum Anlegen sichtbar
    await page.evaluate(() => tabGo("schueler")); await warte(page, 400);
    // Ein Knopf zählt nur, wenn er ganz zu sehen ist und nichts darüber liegt (Mitte und beide Enden wirklich antippbar)
    const knopf = await page.evaluate(() => {
      const frei = (b) => {
        const r = b.getBoundingClientRect();
        if (getComputedStyle(b).display === "none" || r.height <= 0 || r.top < 0 || r.bottom > innerHeight + 1) return false;
        return [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 6, r.top + r.height / 2], [r.right - 6, r.top + r.height / 2]].every(([x, y]) => { const e = document.elementFromPoint(x, y); return e && (e === b || b.contains(e)); });
      };
      const kand = [document.getElementById("emptyAdd"), document.getElementById("fab")].filter(Boolean);
      const b = kand.find(frei); if (!b) return { keiner: kand.filter((x) => getComputedStyle(x).display !== "none").map((x) => x.id).join(",") || "–" };
      return { id: b.id, h: Math.round(b.getBoundingClientRect().height) };
    });
    await pruefe("R3", `${P} Reiter „Schüler“ hat einen freien, antippbaren Knopf zum Anlegen`, () => (knopf.keiner ? "kein Knopf frei (verdeckt oder außerhalb): " + knopf.keiner : knopf.h < 43.5 ? `nur ${knopf.h} px hoch` : null));

    // Schüler anlegen und speichern
    if (knopf && knopf.id) {
      await maskeWeg();
      await page.click("#" + knopf.id, { timeout: 5000 }); await warte(page, 400);
      await page.fill("#f_name", "Rollen Muster");
      await page.evaluate(() => { window.__schreib = []; });
      await page.click("#saveBtn"); await warte(page, 300);
      await page.evaluate(() => { try { closeSheet(); } catch (e) {} });
      // Eigene Ansicht: Abgleich nach ~4 s; Gesamtansicht: Speichern nach kurzer Pause
      await page.waitForFunction(() => window.__schreib.some((x) => x.tab === "schueler" && x.art === "upsert"), null, { timeout: 15000 }).catch(() => {});
      await pruefe("R4", `${P} neuer Schüler landet in der Datenbank${R.eigen ? " beim eigenen Fahrlehrer" : ""}`, () => page.evaluate((eigen) => {
        const z = window.__schreib.filter((x) => x.tab === "schueler" && x.art === "upsert").flatMap((x) => (Array.isArray(x.werte) ? x.werte : [x.werte]));
        const s = z.find((r) => r && r.name === "Rollen Muster");
        if (!s) return "nicht geschrieben (" + window.__schreib.map((x) => x.tab + ":" + x.art).join(", ") + ")";
        if (eigen && s.fahrlehrer_id !== "u-ich") return "falscher Fahrlehrer: " + s.fahrlehrer_id;
        return null;
      }, R.eigen));
      // Prüfungstestfahrt (24.12.2026): solange der Schalter aus ist, nur beim Super-Admin in der eigenen Ansicht
      if (R.eigen) await pruefe("R48", `${P} Prüfungstestfahrt in der Schülerakte: ${R.prof.rolle === "super_admin" ? "sichtbar" : "nicht da"}`, () => page.evaluate(async (soll) => {
        const s = DB.students.find((x) => x.name === "Rollen Muster"); if (!s) return "Schüler fehlt"; const titel = document.getElementById("tbTitle").textContent; routeDetail(s.id); await new Promise((o) => setTimeout(o, 400));
        const k = document.getElementById("tfKarte"), da = !!k && !k.hidden && k.getBoundingClientRect().height >= 44; if (/Schüler/.test(titel)) routeHome(); return da === soll ? null : `sichtbar: ${da}`;
      }, R.prof.rolle === "super_admin"));
      // Lernstand (Stufe D): solange der Schalter aus ist, nur beim Super-Admin. Für alle anderen bleiben Akte, Fokus und Nachricht genau wie bisher.
      if (R.eigen) await pruefe("R48b", `${P} Lernstand der Testfahrt: ${R.prof.rolle === "super_admin" ? "erreichbar" : "nirgends zu sehen, Fokus und Nachricht wie bisher"}`, () => page.evaluate(async (soll) => {
        const s = DB.students.find((x) => x.name === "Rollen Muster"); if (!s) return "Schüler fehlt"; const f = [], titel = () => document.getElementById("tbTitle").textContent, vorher = titel(), pause = (ms = 300) => new Promise((o) => setTimeout(o, ms)), alt = s.next;
        try {
          routeTestfahrtStand(s.id); await pause(); if (soll) return titel() === "Lernstand" && document.querySelector(".tls-seite") ? null : "Seite fehlt: " + titel();
          if (titel() !== "Schülerdatei") f.push("Seite „" + titel() + "“ statt der Akte"); if (document.querySelector(".tls-seite,.tls-kurz,#tfLernstand,#fokusWeg")) f.push("Teile des Lernstands sichtbar");
          if (TLS.kurz(s.id) !== "") f.push("Zeile „Üben“ hat Text"); if ("nextLs" in s) f.push("Merker am Schüler");
          // Ein älterer Fokus: gleiche Anzeige, kein neuer Knopf, steht weiter in der Nachricht
          s.next = "Muster-Fokus"; routeDetail(s.id); await pause(); if (!/Muster-Fokus/.test(document.querySelector(".akte-blick").innerText) || document.getElementById("fokusWeg")) f.push("Akte mit älterem Fokus verändert");
          const id = stufenFor(s)[0].items[0].id, kopie = JSON.parse(JSON.stringify(s)); kopie.plan.ampeln[id] = "gruen"; kopie.plan.ampelnZeit = { [id]: new Date().toISOString() }; if (!/Muster-Fokus/.test(stundenProtokollText(kopie, todayISO()) || "")) f.push("Nachricht ohne den älteren Fokus");
          // Ein Fokus aus dem Lernstand (Schalter ging wieder aus): „Entfernen“ bleibt da und wirkt, sonst käme er nie mehr weg
          if (TF.an()) f.push("Schalter ist an, der Fall prüft nichts"); s.next = s.nextLs = "Muster-Lernstand"; routeDetail(s.id); await pause(); const weg = document.getElementById("fokusWeg");
          if (!weg || weg.getBoundingClientRect().height < 47.5) f.push("Fokus aus dem Lernstand: „Entfernen“ fehlt"); else { weg.click(); await pause(650); if (DB.students.find((x) => x.id === s.id).next || /Muster-Lernstand/.test(document.querySelector(".akte-blick").innerText) || document.getElementById("fokusWeg")) f.push("„Entfernen“ wirkt nicht"); }
          return f.length ? f.join("; ") : null;
        } finally { delete s.nextLs; { const t = document.getElementById("toast"); clearTimeout(t._t); t._undos = null; t.className = "toast"; t.innerHTML = ""; } if (alt === undefined) delete s.next; else s.next = alt; if (/Schüler/.test(vorher)) routeHome(); }
      }, R.prof.rolle === "super_admin"));
    }
    // K3 (22.11.2026): Menüpunkt „Buchungs-QR fürs Auto“ nur mit eigenem Buchungslink und nur in der eigenen Ansicht
    // R30 (W34, 🗣 Serband 29.11.2026): Kalender-Filter mit allen Autos und Fahrlehrern; fremde Termine nur Zeit/Auto/Fahrlehrer
    await maskeWeg();
    const w34 = await page.evaluate(async () => {
      try { closeSheet(); } catch (e) {}
      const f = [];
      if (_fsAgg) {
        routeKalender(); await new Promise((k) => setTimeout(k, 400));
        const fz = [...document.querySelectorAll("[data-fsfz]")].map((x) => x.dataset.fsfz), fl = [...document.querySelectorAll("[data-fslehrer]")].length;
        if (!fz.includes("Q2 Muster")) f.push("Gesamtansicht: Auto fehlt im Filter (" + fz.join("/") + ")");
        if (fl < 1) f.push("Gesamtansicht: keine Fahrlehrer im Filter");
        try { _fsFilterWeg(); } catch (e) {}
        return f;
      }
      _calFzFilter = null; _calLehrerFilter = null; routeKalender("tag", todayISO()); openCalFilterSheet(); await new Promise((k) => setTimeout(k, 700));
      const fz = [...document.querySelectorAll("[data-fzf]")].map((x) => x.dataset.fzf), fl = [...document.querySelectorAll("[data-flf]")].map((x) => x.textContent.trim());
      if (!fz.includes("Q2 Muster")) f.push("Auto der Fahrschule fehlt im Filter (" + fz.join("/") + ")");
      if (!fl.includes("Anna Muster")) f.push("Kollegin fehlt im Filter (" + fl.join("/") + ")");
      try { closeSheet(); } catch (e) {}
      _calFzFilter = "Q2 Muster"; routeKalender("tag", todayISO()); await new Promise((k) => setTimeout(k, 900));
      const fremd = [...document.querySelectorAll(".cw-fremd,.ct-fremd")];
      if (!fremd.length) f.push("fremder Termin mit dem Auto nicht zu sehen");
      if (/GEHEIM/.test(document.body.innerText)) f.push("Schülerdaten eines fremden Termins sichtbar");
      if ((DB.lessons || []).some((l) => l.id === "fremd-1" || /GEHEIM/.test(JSON.stringify(l)))) f.push("fremder Termin in den eigenen Daten");
      _calFzFilter = null; _calLehrerFilter = null;
      return f;
    });
    await pruefe("R30", `${P} Kalender: alle Autos + Fahrlehrer im Filter, fremde Termine ohne Schülerdaten, nicht in eigenen Daten`, () => (w34.length ? w34.join("; ") : null));
    // R38 (W43, 🗣 Serband 02.12.2026: „viele Termine hintereinander absagen … schnell zu finden“): „⋯“ im Kalender-Kopf
    // für jede Rolle mit App-Kalender (eigene Ansicht und Gesamtansicht), ≥ 44 px, öffnet „Mehrere Termine absagen“.
    // In der eigenen Ansicht wird ein eigener künftiger Termin angeboten und lässt sich absagen (gleicher Weg wie „Termin löschen“).
    await maskeWeg();
    const w43 = await page.evaluate(async () => {
      const f = []; try { closeSheet(); } catch (e) {}
      const morgen = addDays(todayISO(), 1);
      // zwei Termine: einer wird abgesagt, einer bleibt (ein ganz leerer Kalender wird absichtlich nicht abgesagt, siehe W43 „Das geht so nicht“)
      if (!_fsAgg) { ["w43-r", "w43-bleibt"].forEach((id, i) => DB.lessons.push({ id, sid: null, name: "", date: morgen, von: i ? "14:00" : "10:00", bis: i ? "15:30" : "11:30", art: "fahrstunde", status: "geplant", note: "", fc: null })); save(); }
      routeKalender("tag", morgen); await new Promise((k) => setTimeout(k, 400));
      const k = document.getElementById("calMehr"); const r = k && k.getBoundingClientRect();
      if (!k || !r.height) return ["kein „⋯“ im Kalender-Kopf"];
      if (r.height < 43.5 || r.width < 43.5) f.push(`„⋯“ nur ${Math.round(r.width)}×${Math.round(r.height)} px`);
      k.click(); await new Promise((x) => setTimeout(x, 300));
      const e = document.getElementById("cmAbsagen"); if (!e) return f.concat("Menü ohne „Mehrere Termine absagen“");
      e.click(); await new Promise((x) => setTimeout(x, 700)); // Absage-Knopf ist nach dem Öffnen 0,6 s gegen Doppel-Tipp gesperrt
      const h = (document.querySelector("#sheet .sheet-h") || {}).textContent || "";
      if (h !== "Mehrere Termine absagen") f.push("Auswahl öffnet nicht (" + h + ")");
      if (_fsAgg && _fsKeineAuswahl() && !document.getElementById("maFsFilter")) f.push("Gesamtansicht ohne Auswahl: kein Knopf „Fahrlehrer oder Auto wählen“");
      if (!_fsAgg) {
        const c = document.querySelector('[data-maid="w43-r"]'); if (!c) f.push("eigener künftiger Termin nicht angeboten");
        else { c.click(); document.getElementById("maWeiter").click(); await new Promise((x) => setTimeout(x, 700)); document.getElementById("maJa").click(); await new Promise((x) => setTimeout(x, 300));
          if ((DB.lessons || []).some((l) => l.id === "w43-r")) f.push("Termin nach dem Absagen noch da");
          if (!(DB.lessons || []).some((l) => l.id === "w43-bleibt")) f.push("nicht gewählter Termin weg");
          DB.lessons = DB.lessons.filter((l) => l.id !== "w43-bleibt"); save(); }
      }
      try { closeSheet(); } catch (e) {}
      return f;
    });
    await pruefe("R38", `${P} Kalender „⋯“ → „Mehrere Termine absagen“ (W43)`, () => (w43.length ? w43.join("; ") : null));
    // R29 (W34, 🗣 Serband 29.11.2026): Prüfungsseite hat den grünen Plus-Knopf wie Schüler/Kalender, er öffnet „Prüfungstermin“
    await maskeWeg();
    await page.evaluate(() => { try { closeSheet(); } catch (e) {} window._pruefTab = "termine"; tabGo("pruefungen"); }); await warte(page, 400);
    const pfWait = await page.evaluate(() => { window._pruefTab = "wait"; routePruefungen(); const sichtbar = getComputedStyle(document.getElementById("fab")).display !== "none"; window._pruefTab = "termine"; routePruefungen(); return sichtbar; });
    await pruefe("R29", `${P} Prüfungsseite, Reiter „Wartet auf Theorie“: kein Plus-Knopf (dort „+ Schüler“)`, () => (pfWait ? "Plus-Knopf sichtbar" : null));
    const pf = await page.evaluate(() => {
      const b = document.getElementById("fab"); if (!b || getComputedStyle(b).display === "none") return { fehler: "kein Plus-Knopf" };
      const r = b.getBoundingClientRect();
      const frei = r.height > 0 && r.top >= 0 && r.bottom <= innerHeight + 1 && [[r.left + r.width / 2, r.top + r.height / 2]].every(([x, y]) => { const e = document.elementFromPoint(x, y); return e && (e === b || b.contains(e)); });
      if (!frei) return { fehler: "Plus-Knopf verdeckt oder außerhalb" };
      b.click();
      const h = document.querySelector(".sheet-h"); const t = h ? h.textContent.trim() : "";
      const ok = (t === "Prüfungstermin" && !!document.getElementById("ntSave")) || t === "Neuer Prüfungstag"; // alte Tafel oder neue Prüfungstage
      try { closeSheet(); } catch (e) {}
      return ok ? { h: Math.round(r.height), aria: b.getAttribute("aria-label") } : { fehler: "öffnet „" + t + "“" };
    });
    await pruefe("R29", `${P} Prüfungsseite: grüner Plus-Knopf frei, öffnet „Prüfungstermin“ oder „Neuer Prüfungstag“`, () => (pf.fehler || (pf.h < 43.5 ? `nur ${pf.h} px hoch` : !/^Neuer Prüfungs(termin|tag)$/.test(pf.aria || "") ? "Beschriftung " + pf.aria : null)));
    await page.evaluate(() => { try { routeDashboard(); } catch (e) {} }); await warte(page, 200);
    // (Fahrlehrer, fahrende Leitung, Super-Admin); Leitung ohne Fahren und Büro haben ihn nie.
    await maskeWeg();
    const bq = await page.evaluate(() => {
      document.getElementById("bueroNotizPopup")?.remove();
      const blick = () => { openDrawer(); const b = [...document.querySelectorAll('#drawer [data-nav="buchqr"]')].filter((x) => getComputedStyle(x).display !== "none" && x.getBoundingClientRect().height > 0).length; closeDrawer(); return b; };
      const alt = _authProfile.slug; _authProfile.slug = null; const ohne = blick();
      _authProfile.slug = "ich-muster"; const mit = blick(); _authProfile.slug = alt;
      return { ohne, mit };
    });
    await pruefe("R9", `${P} Menüpunkt „Buchungs-QR fürs Auto“: ohne Buchungslink weg, mit Link ${R.eigen ? "sichtbar" : "nicht da"}`, () => {
      const f = [];
      if (bq.ohne) f.push("ohne Link sichtbar");
      if (R.eigen && bq.mit !== 1) f.push(`mit Link ${bq.mit}× sichtbar statt 1×`);
      if (!R.eigen && bq.mit) f.push("mit Link sichtbar, obwohl Gesamtansicht");
      return f.length ? f : null;
    });
    // W35 (🗣 Serband 29.11.2026): Strecken für alle Fahrlehrer der Fahrschule. Mehr › Strecken öffnet die Liste;
    // in der eigenen Ansicht (mit Fahrschule) gibt es den Knopf „Strecke aufnehmen“, in der Gesamtansicht nur ansehen.
    {
      await maskeWeg();
      const st = await page.evaluate(async () => {
        document.getElementById("bueroNotizPopup")?.remove();
        // 🗣 30.11.2026: eigener Reiter unten (nicht mehr unter „Mehr“); Beschriftung ganz sichtbar, nichts über den Rand
        const b = document.querySelector('#tabbar [data-tab="strecken"]'); const rb = b && b.getBoundingClientRect(), t = b && b.querySelector("span:last-child");
        const sichtbar = !!b && rb.height > 0 && rb.right <= document.documentElement.clientWidth + 1 && t.scrollWidth <= t.clientWidth + 1;
        if (b) b.click(); await new Promise((r) => setTimeout(r, 700));
        const f = document.getElementById("fab"), r = f.getBoundingClientRect(), mitte = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { sichtbar, seite: !!document.querySelector(".str2 .sl-titel"), text: (document.getElementById("view").textContent || "").replace(/\s+/g, " ").slice(0, 160),
          fab: f.style.display !== "none" && /Strecke aufnehmen/.test(f.textContent), h: r.height, frei: !!mitte && f.contains(mitte), agg: !!_fsAgg, fs: !!(_authProfile && _authProfile.fahrschule_id) };
      });
      await pruefe("R30", `${P} Reiter „Strecken“ öffnet die Liste${st.agg || !st.fs ? " (nur ansehen)" : ", Knopf „Strecke aufnehmen“ frei"}`, () => {
        const f = [];
        if (!st.sichtbar) f.push("Reiter fehlt oder abgeschnitten"); if (!st.seite) f.push("Seite nicht offen: " + st.text);
        if (!st.agg && st.fs) { if (!st.fab) f.push("kein Knopf „Strecke aufnehmen“"); else if (st.h < 43.5) f.push(`Knopf nur ${st.h} px`); else if (!st.frei) f.push("Knopf verdeckt"); }
        else if (st.fab) f.push("Aufnahme-Knopf in der Gesamtansicht/ohne Fahrschule");
        return f;
      });
      // W37b S1 (🗣 Serband 30.11.2026 „nur ansehen“): Bearbeiten/Löschen nur für den Verfasser, Büro, Super-Admin; Leitung (und Gesamtansicht) nur ansehen
      const kn = await page.evaluate(async () => {
        const uid = (_authUser && _authUser.id) || "u-test", fsid = (_authProfile && _authProfile.fahrschule_id) || "fs-x";
        const mk = (id, vf) => ({ id, fahrschule_id: fsid, name: "Testrunde " + id, zwecke: [], punkte: [[50, 8], [50.001, 8.001]], markierungen: [], laenge_m: 150, verfasser_id: vf, verfasser_vorname: "X", erstellt_am: "2026-11-30" });
        try { STR.setzen([mk("t-eigen", uid), mk("t-fremd", "anderer-" + uid)]); } catch (e) { return { fehler: String(e) }; }
        const aus = {};
        for (const id of ["t-eigen", "t-fremd"]) { routeStreckeDetail(id); await new Promise((r) => setTimeout(r, 300)); aus[id] = !!document.getElementById("strBearb") && !!document.getElementById("strLoeschen"); }
        return aus;
      });
      await pruefe("R30b", `${P} Strecke ansehen: „Bearbeiten/Löschen“ nur für Verfasser, Büro, Super-Admin`, () => {
        if (kn.fehler) return kn.fehler;
        const rolle = R.prof.rolle, verwalter = rolle === "buero" || rolle === "super_admin";
        const sollEigen = !st.agg, sollFremd = !st.agg && verwalter;
        const f = [];
        if (kn["t-eigen"] !== sollEigen) f.push(`eigene Strecke: Knöpfe ${kn["t-eigen"]} statt ${sollEigen}`);
        if (kn["t-fremd"] !== sollFremd) f.push(`fremde Strecke: Knöpfe ${kn["t-fremd"]} statt ${sollFremd}`);
        return f;
      });
      // Stufe C1 „Strecke nachfahren“: ausgeliefert nur für den Super-Admin mit Fahrschule. Nach der Freigabe (SF.FREI) dazu Fahrlehrer
      // und Leitung, die selbst fährt. Nie: Büro, Leitung, Gesamtansicht, ohne Fahrschule. „Hier merken“ nur, wo man die Strecke bearbeiten darf.
      const nf = await page.evaluate(async () => {
        if (!window.SF) return { fehler: "strecken-fuehrung.js fehlt" };
        const uid = (_authUser && _authUser.id) || "u-test", fsid = (_authProfile && _authProfile.fahrschule_id) || "fs-x", punkte = Array.from({ length: 11 }, (_, i) => [50 + i * 0.001, 8]), geo = Object.getOwnPropertyDescriptor(Navigator.prototype, "geolocation"), aus = { zuerst: SF.FREI, darf: SF.darf() };
        const mk = (id, vf) => ({ id, fahrschule_id: fsid, name: "Testrunde " + id, zwecke: [], punkte, markierungen: [], laenge_m: 1112, verfasser_id: vf, verfasser_vorname: "X", erstellt_am: "2026-11-30" });
        let an = 0; Object.defineProperty(Navigator.prototype, "geolocation", { configurable: true, get: () => ({ watchPosition: () => { an++; return an; }, clearWatch: () => { an--; }, getCurrentPosition: () => {} }) });
        try {
          STR.setzen([mk("n-eigen", uid), mk("n-fremd", "anderer-" + uid)]);
          for (const frei of [false, true]) for (const id of ["n-eigen", "n-fremd"]) {
            SF.FREI = frei; routeStreckeDetail(id); await new Promise((r) => setTimeout(r, 60)); const k = document.getElementById("strNachfahren"), a = { da: !!k, merken: null };
            if (k) { k.click(); const los = document.getElementById("sfLos"); if (los) los.click(); a.offen = SF.offen(); a.gps = an; a.merken = !!document.getElementById("sfMerken"); SF.vergessen(); a.danach = an; } else a.direkt = SF.start(STR.liste_().find((s) => s.id === id));
            aus[(frei ? "frei " : "zu ") + id] = a;
          }
        } catch (e) { aus.fehler = String(e); } finally { SF.vergessen(); SF.FREI = false; Object.defineProperty(Navigator.prototype, "geolocation", geo); }
        return aus;
      });
      await pruefe("R30c", `${P} Strecke nachfahren: jetzt nur Super-Admin mit Fahrschule, nach der Freigabe nur wer fährt`, () => {
        if (nf.fehler) return nf.fehler;
        const rolle = R.prof.rolle, sup = rolle === "super_admin", mit = !st.agg && st.fs, f = [];
        const soll = { zu: mit && sup, frei: mit && (sup || rolle === "fahrlehrer" || (rolle === "fahrschule_admin" && R.prof.faehrt_selbst === true)) };
        if (nf.zuerst !== false) f.push("SF.FREI ist nicht false"); if (nf.darf !== soll.zu) f.push(`SF.darf ${nf.darf} statt ${soll.zu}`);
        for (const art of ["zu", "frei"]) for (const id of ["n-eigen", "n-fremd"]) {
          const a = nf[art + " " + id], n = `${art === "frei" ? "nach der Freigabe" : "jetzt"}, ${id}`;
          if (a.da !== soll[art]) { f.push(`${n}: Knopf ${a.da} statt ${soll[art]}`); continue; }
          if (!a.da) { if (a.direkt !== false) f.push(`${n}: direkter Aufruf startet`); continue; }
          if (!a.offen || a.gps !== 1 || a.danach !== 0) f.push(`${n}: offen ${a.offen}, GPS ${a.gps}, danach ${a.danach}`);
          if (a.merken !== (id === "n-eigen" || sup)) f.push(`${n}: „Hier merken“ ${a.merken}`);
        }
        return f;
      });
      await page.evaluate(() => { try { routeDashboard(); } catch (e) {} }); await warte(page, 200);
    }
    // W16: Leitung, die selbst fährt, und Super-Admin wechseln über die Startseite in den Einstellungen (statt Streifen und Menü)
    if (R.wahl.includes("eigen") && R.wahl.includes("gesamt")) {
      await maskeWeg();
      // Abbruch: Fahrschule nicht erreichbar → es bleibt die eigene Ansicht. Eine alte startseite.js (Zwischenspeicher) böte noch „buero“ an: tut nichts
      await page.evaluate(() => { try { closeSheet(); } catch (e) {} routeSettings(); }); await warte(page, 300);
      await pruefe("R24", `${P} „buero“ aus einer alten startseite.js: Wechsel abgelehnt, alte Startseite bleibt, kein Sprung`, async () => {
        const r = await page.evaluate(async () => ({ antwort: await _startseiteWechseln("buero"), w: KS_START.lesen(_authProfile), setzen: KS_START.setzen(_authProfile, "buero"), gehe: KS_START.gehe("buero"), weiter: KS_START.weiter("buero"), an: [...document.querySelectorAll('#ksStartKasten [aria-pressed="true"]')].map((b) => b.dataset.ksStart).join(), agg: !!_fsAgg })); await warte(page, 300);
        return !aufBuero(page.url()) && r.antwort === false && r.w === "eigen" && r.setzen === false && r.gehe === false && r.weiter === false && r.an === "eigen" && !r.agg ? null : JSON.stringify(r) + page.url();
      });
      // R25 (Daten-Prüfer): Schüler anlegen und sofort abmelden. Mit offenen Löschungen wartet das Abmelden auf die Brücken (_eigenesSichern):
      // der Schüler ist oben, bevor die Daten vom Gerät gelöscht werden.
      if (g.n === "360") {
        await maskeWeg();
        await page.evaluate(() => { try { closeSheet(); } catch (e) {} routeSchuelerForm(null); }); await warte(page, 400);
        await page.fill("#f_name", "Bruecke Muster");
        await page.evaluate(() => { window.__schreib = []; });
        await page.click("#saveBtn"); await warte(page, 150);
        await pruefe("R25", `${P} neuer Schüler, sofort sichern (wie beim Abmelden): erst fertig, wenn er hochgeladen ist`, () => page.evaluate(async () => {
          try { closeSheet(); } catch (e) {}
          const ok = await _eigenesSichern(8000); const da = window.__schreib.some((x) => x.tab === "schueler" && x.art === "upsert" && JSON.stringify(x.werte).includes("Bruecke Muster"));
          return ok !== true ? "nicht gesichert: " + ok : da ? null : "Schüler noch nicht auf dem Server";
        }));
      }
      await page.evaluate(() => routeSettings()); await warte(page, 300);
      await page.click('#ksStartKasten [data-ks-start="gesamt"]', { timeout: 5000 }).catch(() => {}); await warte(page, 1000);
      await pruefe("R7", `${P} Startseite „Fahrschule“ antippen → ganze Fahrschule, gemerkt`, () => page.evaluate(() => {
        const f = [];
        if (!_fsAgg) f.push("nicht in der Gesamtansicht");
        if (KS_START.lesen(_authProfile) !== "gesamt") f.push("gemerkt: " + KS_START.lesen(_authProfile));
        if (/Zu meiner Fahrlehrer-Ansicht|Admin-Gesamtübersicht/.test(document.querySelector(".drawer-nav").textContent)) f.push("Umschalter im Menü der Gesamtansicht");
        // Super-Admin: Admin-Panel auch in den Einstellungen der Gesamtansicht (ohne die Startseite umzustellen)
        if (isSuperAdmin()) { routeSettings(); if (!view.querySelector('[onclick="openAdminPanel()"]')) f.push("Admin-Panel fehlt in den Einstellungen der Gesamtansicht"); }
        return f;
      }));
      await page.evaluate(() => openDrawer()); await warte(page, 350);
      await page.click('#drawer [data-nav="settings"]', { timeout: 5000 }).catch(() => {}); await warte(page, 600);
      await page.click('#ksStartKasten [data-ks-start="eigen"]', { timeout: 5000 }).catch(() => {}); await warte(page, 1000);
      await pruefe("R8", `${P} Gesamtansicht › Menü › Einstellungen › „Fahrlehrer-Ansicht“ → zurück zu den eigenen Schülern, gemerkt`, () => page.evaluate(() => (!_fsAgg && KS_START.lesen(_authProfile) === "eigen" ? null : "ist " + (_fsAgg ? "gesamt" : "eigen") + ", gemerkt " + KS_START.lesen(_authProfile))));
      await pruefe("R11", `${P} nach dem Umschalten nur Zurück-Einträge der aktuellen Ansicht (kein toter Pfeil)`, () => page.evaluate(() => { const a = !!_fsAgg; const fremd = _navStack.filter((x) => x.agg !== undefined && x.agg !== a).length; return fremd ? fremd + " Einträge der anderen Ansicht" : null; }));
    }
    // K7/S1 (25.12.2026): eine gelaufene Stunde löscht man in der eigenen Ansicht über das Fenster „Stunde löschen“ (Frage, Grund), ohne Dialog.
    // Mit „Ja“ geht sie als gelöschte Zeile mit Antwort und Grund an den Server (der behält sie als „storniert“, siehe storniert-sql-test)
    if (R.eigen) {
      await maskeWeg();
      await pruefe("R12", `${P} gelaufene Stunde: „Stunde löschen“ statt „Termin löschen“, Frage „Hat die Stunde stattgefunden?“ mit Ja, Grund wählen, ohne Dialog`, async () => {
        const f = []; const d0 = dialogZahl;
        await page.evaluate(() => {
          closeSheet(); clearTimeout(_termineSyncDebounce); // sonst lädt der wartende Abgleich die Stunde je nach Tempo vorher hoch (die Attrappe merkt sich keine Zeilen)
          ensureAusbildungsplaene(); const c = DB.ausbildungsplaene.find((x) => x.standard) || DB.ausbildungsplaene[0];
          const g = new Date(Date.now() - 864e5), iso = g.getFullYear() + "-" + String(g.getMonth() + 1).padStart(2, "0") + "-" + String(g.getDate()).padStart(2, "0");
          DB.students = [{ id: "stk1", name: "Storno Muster", form: "B", created: Date.now(), plan: newPlan(), planId: c.id, planSnapshot: JSON.parse(JSON.stringify(c.stufen)), telefon: "", todos: [] }];
          DB.lessons = [{ id: "stl1", sid: "stk1", date: iso, von: "10:00", bis: "11:30", art: "fahrstunde", name: "", status: "geplant", note: "", fc: null }];
          openEventSheet("lesson", "stl1", "stk1");
        });
        await warte(page, 350);
        const k = await page.evaluate(() => (document.getElementById("esDelete") || {}).textContent);
        if ((k || "").trim() !== "Stunde löschen") f.push("Knopf heißt „" + (k || "").trim() + "“");
        await page.click("#esDelete", { timeout: 4000 }); await warte(page, 450);
        if (await page.evaluate(() => !document.getElementById("stoFrage") || document.querySelectorAll('[data-stogrund], [data-stoantwort][aria-pressed="true"]').length)) f.push("Frage fehlt oder schon beantwortet");
        await page.click('[data-stoantwort="ja"]', { timeout: 4000 });
        const so = await page.evaluate(() => ({ g: document.querySelectorAll("[data-stogrund]").length, t: !!document.getElementById("stoText"), noch: DB.lessons.some((l) => l.id === "stl1") }));
        if (so.g !== 2 || !so.t) f.push("Storno-Fenster unvollständig (" + so.g + " Grund-Knöpfe)");
        if (!so.noch) f.push("Stunde schon vor der Grund-Wahl weg");
        await page.click('#stoGruende button:text-is("Falsch eingetragen")', { timeout: 4000 }); await warte(page, 400);
        const nach = await page.evaluate(() => { let o = {}; try { o = JSON.parse(localStorage.getItem("kompass-storno-offen") || "{}"); } catch (e) {} return { weg: !DB.lessons.some((l) => l.id === "stl1"), grund: o.stl1 && o.stl1.grund, ja: o.stl1 && o.stl1.stattgefunden }; });
        if (!nach.weg) f.push("Stunde nach dem Stornieren noch da");
        if (nach.grund !== "Falsch eingetragen") f.push("Grund nicht gemerkt: " + nach.grund);
        if (nach.ja !== true) f.push("Antwort „Ja“ nicht gemerkt");
        const beimServer = await page.evaluate(async () => { const n = window.__schreib.length; await _stornoNachholen();
          return window.__schreib.slice(n).filter((x) => x.tab === "kalender_termine").map((x) => { const w = x.werte || {}, v = (w.payload || {}).storno || {}; return [x.art, w.id, w.schueler_id, w.geloescht, v.grund, v.stattgefunden]; }); });
        if (JSON.stringify(beimServer) !== JSON.stringify([["insert", "stl1", "stk1", true, "Falsch eingetragen", true]])) f.push("falsch übertragen: " + JSON.stringify(beimServer));
        if (dialogZahl !== d0) f.push("Dialog erschienen");
        return f;
      });
    }
    // K8 (23.11.2026): „Zahlung ausstehend“. Fahrlehrer und Leitung sehen am bestehenden künftigen Termin einen Hinweis und
    // können für den Schüler keinen neuen Termin anlegen; die Büro-Knöpfe gibt es in der App nirgends.
    await maskeWeg();
    const k8 = await page.evaluate(() => {
      try { closeSheet(); } catch (e) {}
      // nächster Werktag: der App-Kalender hat bewusst keinen Sonntag (sonst schlug R14 jeden Samstag fehl, W28)
      let iso = KR.addDaysISO(todayISO(), 1); if (weekdayMon0(iso) === 6) iso = KR.addDaysISO(iso, 1);
      ensureAusbildungsplaene();
      const c = DB.ausbildungsplaene.find((p) => p.standard) || DB.ausbildungsplaene[0];
      const mk = (id, name) => { const st = { id, name, form: "B", created: Date.now(), plan: newPlan(), planId: c.id, planSnapshot: JSON.parse(JSON.stringify(c.stufen)), telefon: "" }; ensure(st); return st; };
      DB.students = [mk("s-zahl", "Zahl Muster"), mk("s-frei", "Frei Muster")];
      const fl = _fsAgg ? { _fahrlehrerId: "u-anna", _fahrlehrerName: "Anna Muster" } : {};
      DB.lessons = [Object.assign({ id: "L-zahl", date: iso, von: "09:00", bis: "10:30", art: "fahrstunde", sid: "s-zahl", name: "", status: "geplant", note: "", fc: null }, fl),
        Object.assign({ id: "L-frei", date: iso, von: "11:00", bis: "12:30", art: "fahrstunde", sid: "s-frei", name: "", status: "geplant", note: "", fc: null }, fl)];
      _merkeFristen([{ id: "s-zahl", zahlung_gesperrt_seit: "2026-11-20T09:00:00Z", zahlung_gesperrt_grund: "Rechnung offen" }]);
      if (_fsAgg) _fsCalLehrerFilter = ["u-anna"];
      _calView = "woche"; _calDate = iso; routeKalender();
      const ev = (id) => { const e = document.querySelector(`[data-evedit^="lesson|${id}|"]`); return e ? e.querySelector("[data-zahlung-hinweis]") !== null : null; };
      const r = { gesperrt: _zahlungGesperrt("s-zahl"), frei: _zahlungGesperrt("s-frei"), hinweisZahl: ev("L-zahl"), hinweisFrei: ev("L-frei"),
        stoppZahl: _zahlungStopp("s-zahl", iso, "fahrstunde"), stoppFrei: _zahlungStopp("s-frei", iso, "fahrstunde"), toast: document.getElementById("toast").textContent + " | " + ((document.getElementById("toastNeben") || {}).textContent || ""), // W45: läuft ein Rückgängig, steht die Meldung im zweiten Feld
        buero: document.querySelectorAll("[data-zsperre],[data-zbezahlt],[data-zreakt],[data-zahlungpill]").length };
      return r;
    });
    await pruefe("R14", `${P} K8: Hinweis „Zahlung ausstehend“ am Termin des gesperrten Schülers, neuer Termin geblockt, keine Büro-Knöpfe in der App`, () => {
      const f = [];
      if (!k8.gesperrt || k8.frei) f.push(`Sperre: gesperrt=${k8.gesperrt} frei=${k8.frei}`);
      if (k8.hinweisZahl !== true) f.push("kein Hinweis am Termin (" + k8.hinweisZahl + ")");
      if (k8.hinweisFrei !== false) f.push("Hinweis am freien Schüler (" + k8.hinweisFrei + ")");
      if (k8.stoppZahl !== true || !/Zahlung ausstehend/.test(k8.toast)) f.push("neuer Termin nicht geblockt: " + k8.stoppZahl + " · " + k8.toast);
      if (k8.stoppFrei !== false) f.push("freier Schüler geblockt");
      if (k8.buero) f.push(k8.buero + " Büro-Knöpfe in der App");
      return f;
    });
    // W16: Die Startseite bleibt nach einem Neustart (je Gerät und Konto); ein Wert, der nicht zur Rolle passt, gilt nicht.
    // v220: das früher wählbare „buero“ ist so ein Wert, bei jeder Rolle: Vorgabe, kein Sprung, keine Schleife.
    if (g.n === "360") {
      for (const w of [...R.wahl.slice(1), ...(R.eigen ? [] : ["eigen"]), "buero"]) {
        await page.evaluate((w) => { localStorage.setItem("kompass-startseite", JSON.stringify({ "u-ich": w })); sessionStorage.clear(); }, w);
        await page.reload({ waitUntil: "load" }); await warte(page, 600);
        let seiten = 0; const zaehle = (q) => { if (q.isNavigationRequest()) seiten++; }; page.on("request", zaehle);
        const u = await starteApp(page, R.prof, { behalte: true });
        const erwartet = R.wahl.includes(w) ? w : R.eigen ? "eigen" : "gesamt";
        if (w === "buero") await warte(page, 1500); page.off("request", zaehle);
        const ist = aufBuero(u) || aufBuero(page.url()) ? "buero" : await page.evaluate(() => (_fsAgg ? "gesamt" : "eigen"));
        await pruefe("R21", `${P} Startseite „${w}“ gemerkt → nach Neustart ${erwartet === "gesamt" ? "Gesamtansicht" : "eigene Ansicht"}${w === "buero" ? ", kein Seitenwechsel" : ""}`, () => (ist !== erwartet ? "ist " + ist : seiten ? seiten + " Seitenwechsel" : null));
      }
    }
    await pruefe("R5", `${P} keine JS-Fehler`, () => jsFehler);
    await ctx.close();
  }
}

// R22 (v220): Passwort-Link je Rolle ohne Sprung, alte Merker ohne Wirkung, abgelaufener Link, Offline-Start. Mit der echten Bibliothek: trennung-app-test
{
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await ctx.newPage();
  const jsFehler = [];
  page.on("pageerror", (e) => jsFehler.push(e.message));
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  const neu = async (rest = "") => { await page.goto("about:blank"); await page.goto(basis + "index.html" + rest, { waitUntil: "load", timeout: 20000 }); await warte(page, 600); };
  // Alte Merker aus der Zeit vor v220: Startseite „buero“, Weiterleitung und Hinweis von der Büro-Seite
  const alteMerker = (nach) => page.evaluate((nach) => { localStorage.setItem("kompass-startseite", JSON.stringify({ "u-ich": "buero" })); sessionStorage.clear();
    if (nach) { sessionStorage.setItem("kompass-weiterleitung", JSON.stringify({ nach, t: Date.now() })); sessionStorage.setItem("kompass-start-hinweis", JSON.stringify({ t: Date.now(), id: "u-ich", text: "Startseite auf diesem Gerät: Fahrlehrer-Ansicht." })); } }, nach);
  const FAELLE = [["Leitung", { rolle: "fahrschule_admin" }, "gesamt"], ["Leitung fährt selbst", { rolle: "fahrschule_admin", faehrt_selbst: true }, "eigen"], ["Super-Admin", { rolle: "super_admin" }, "eigen"], ["Fahrlehrer", { rolle: "fahrlehrer" }, "eigen"], ["Büro", { rolle: "buero" }, "hinweis"]];
  for (const [n, prof, soll] of FAELLE) {
    const id = n === "Büro" ? "R27" : "R22";
    for (const nach of ["app", "buero"]) {
      await neu(); await alteMerker(nach);
      const u = await starteApp(page, prof, { behalte: true }); await warte(page, 900);
      await pruefe(id, `[${n}] alte Merker (Weiterleitung „${nach}“, Startseite „buero“) → kein Sprung, ${soll === "hinweis" ? "Hinweis-Seite" : soll === "gesamt" ? "Gesamtansicht" : "eigene Ansicht"}, kein Hinweis zur Startseite`, async () => {
        if (aufBuero(u) || aufBuero(page.url())) return "zur Büro-Seite gesprungen";
        const r = await page.evaluate(() => ({ a: document.getElementById("bueroHinweis") ? "hinweis" : _fsAgg ? "gesamt" : "eigen", t: document.getElementById("toast").textContent }));
        return r.a !== soll ? "ist " + r.a : /Startseite auf diesem Gerät/.test(r.t) ? "Hinweis: " + r.t : soll === "hinweis" ? hinweisPruefen(page) : null;
      });
    }
    // Passwort-Link: Fenster liegt obenauf (beim Büro über dem Hinweis), danach bleibt die Seite
    await page.evaluate(() => { try { closeSheet(); } catch (e) {} _openNeuesPasswortSheet(); }); await warte(page, 500);
    const oben = await page.evaluate(() => { const b = document.getElementById("npwSave"); if (!b) return "kein Fenster"; const r = b.getBoundingClientRect();
      const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e && b.contains(e) ? null : "Knopf „Speichern“ verdeckt"; });
    await pruefe(id, `[${n}] Passwort-Link: Fenster fürs neue Passwort liegt frei obenauf`, () => oben);
    if (!oben) {
      await page.fill("#npwNeu", "Muster-1234"); await page.fill("#npwWdh", "Muster-1234"); await page.click("#npwSave"); await warte(page, 2500);
      await pruefe(id, `[${n}] nach dem neuen Passwort: bleibt in der App${soll === "hinweis" ? ", Hinweis-Seite sagt „gespeichert“" : ""}`, () => (aufBuero(page.url()) ? "zur Büro-Seite gesprungen" : soll === "hinweis" ? hinweisPruefen(page, { gespeichert: true }) : page.evaluate(() => (/Passwort geändert/.test(document.getElementById("toast").textContent) && !document.getElementById("sheet").classList.contains("open") ? null : "Hinweis: " + document.getElementById("toast").textContent))));
    }
  }
  // Abgelaufener Link ohne Sitzung (vor allem alte Einladungen): Satz statt stummer Anmeldeseite
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await neu("#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid"); await page.waitForFunction(() => document.getElementById("loErr").classList.contains("show"), null, { timeout: 12000 }).catch(() => {});
  await pruefe("R22", "abgelaufener Link ohne Anmeldung → „Der Link ist abgelaufen …“, Anmeldeseite sichtbar", () => page.evaluate(() => { const t = document.getElementById("loErr").textContent; return /^Der Link ist abgelaufen oder wurde schon benutzt\./.test(t) && !document.getElementById("loginOverlay").classList.contains("hidden") ? null : "Meldung: " + t; }));
  // Offline-Start der PWA mit einem Büro-Profil im Zwischenspeicher: nur der Hinweis
  await neu();
  const off = await page.evaluate(async () => {
    localStorage.clear();
    localStorage.setItem("sb-oectrvkjunntzsggyhxv-auth-token", JSON.stringify({ refresh_token: "x", user: { id: "u-off", email: "off@example.org" } }));
    localStorage.setItem(OWNER_KEY, "u-off");
    localStorage.setItem("kompass-profil-cache", JSON.stringify({ id: "u-off", rolle: "buero", aktiv: true }));
    window._bioVerifyOnUnlock = async () => true;
    const ok = await _tryOfflineSession();
    return { ok, ziel: _startZiel(), hinweis: !!document.getElementById("bueroHinweis") };
  });
  await warte(page, 800);
  await pruefe("R22", "[Büro im Zwischenspeicher] Offline-Start: nur der Hinweis, kein Sprung", () => (off.ok && off.ziel === null && off.hinweis && !aufBuero(page.url()) ? null : JSON.stringify(off) + " " + page.url()));
  await pruefe("R5", "[R22] keine JS-Fehler", () => jsFehler);
  await ctx.close();
}

// R51 (v220): Nutzungsbedingungen. Weiter geht es erst, wenn die Datenbank die Zustimmung wirklich gespeichert hat.
{
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await ctx.newPage(); const jsFehler = [];
  page.on("pageerror", (e) => jsFehler.push(e.message));
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 }); await warte(page, 600);
  await starteApp(page, { rolle: "fahrlehrer", agb_akzeptiert_version: null }, { vorher: `
    const s = getSupa(), f0 = s.from; window.__agb = null;
    s.from = (tab) => { const q = f0(tab); return tab !== "profiles" ? q : new Proxy(q, { get: (t, k) => k !== "update" ? t[k] : (w) => { const a = { eq: () => a, select: () => a, then: (ok, no) => Promise.resolve(window.__agb(w)).then(ok, no) }; return a; } }); };` });
  const versuch = async (code) => { await page.evaluate((c) => { window.__agb = (0, eval)(c); const b = document.getElementById("agbScrollBox"); b.scrollTop = b.scrollHeight; b.dispatchEvent(new Event("scroll")); const h = document.getElementById("agbCheck"); if (!h.checked) h.click(); }, code); await page.click("#agbAcceptBtn", { timeout: 4000 }); await warte(page, 700);
    return page.evaluate(() => ({ da: !!document.getElementById("agbGate"), t: (document.getElementById("agbFehler") || {}).textContent, frei: !(document.getElementById("agbAcceptBtn") || {}).disabled })); };
  for (const [fall, code] of [["Datenbank meldet einen Fehler", '() => ({ data: null, error: { message: "permission denied" } })'], ["keine Zeile gespeichert", "() => ({ data: [], error: null })"]])
    await pruefe("R51", `Nutzungsbedingungen, ${fall}: Fenster bleibt mit Meldung, Knopf wieder frei`, async () => { const r = await versuch(code); return r.da && r.frei && /^Nicht gespeichert\. Bitte Internet prüfen/.test(r.t) ? null : JSON.stringify(r); });
  await pruefe("R51", "Nutzungsbedingungen gespeichert: weiter in die eigene Ansicht", async () => { const r = await versuch('(w) => ({ data: [Object.assign({ id: "u-ich" }, w)], error: null })'); return !r.da && (await page.evaluate(() => _authProfile.agb_akzeptiert_version === AGB_VERSION && !_fsAgg)) ? null : JSON.stringify(r); });
  await pruefe("R5", "[R51] keine JS-Fehler", () => jsFehler);
  await ctx.close();
}

// R26 (W16, Richter): eigener Stand (Leitung, die selbst fährt). Früher sicherte der Sprung ins Büro vorher alles; seit v220 braucht das nur
// noch das Abmelden (mit offenen Löschungen wartet es auf Stand, Brücken und Fragebogen-Kopie und fragt, wenn etwas nicht ankam).
{
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await ctx.newPage();
  const jsFehler = []; let fragen = [];
  page.on("pageerror", (e) => jsFehler.push(e.message));
  page.on("dialog", (d) => { fragen.push(d.message()); d.dismiss().catch(() => {}); });
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  const FAEHRT = { rolle: "fahrschule_admin", faehrt_selbst: true };
  // bogen: Fragebogen-Kopie langsam (ms) oder ohne Netz ("netz")
  const lauf = async (bogen) => {
    fragen = [];
    await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 }); await warte(page, 600);
    await starteApp(page, FAEHRT); await warte(page, 900);
    await page.evaluate(({ bogen }) => {
      const s = getSupa(), f0 = s.from; window.__schreib = []; window.__weg = null;
      s.from = (tab) => { const q = f0(tab); if (tab !== "schueler_privat") return q;
        return new Proxy(q, { get: (t, k) => k !== "upsert" ? t[k] : (w, o) => ({ then: (ok, no) => new Promise((r) => setTimeout(r, bogen === "netz" ? 300 : bogen)).then(() => bogen === "netz" ? { data: null, error: { message: "Failed to fetch" } } : q.upsert(w, o)).then(ok, no) }) }); };
      s.auth.signOut = async (o) => { window.__weg = { scope: o && o.scope, privat: window.__schreib.some((x) => x.tab === "schueler_privat" && x.art === "upsert") }; sessionStorage.setItem("test-weg", JSON.stringify(window.__weg)); return { error: null }; };
      window._stornoLaden = () => ({ "alt-1": 1 }); // offene Löschung: dann wartet das Abmelden auf alles
      DB.students.push({ id: "s-bogen-1", name: "Bogen Muster", bogen: { a: 1 } }); save();
      doLogout();
    }, { bogen });
    await page.waitForFunction(() => sessionStorage.getItem("test-weg"), null, { timeout: bogen === "netz" ? 8000 : 12000 }).catch(() => {}); await warte(page, 800);
    const w = await page.evaluate(() => { const w = JSON.parse(sessionStorage.getItem("test-weg") || "null"); sessionStorage.removeItem("test-weg"); return w; }); return w;
  };
  let r = await lauf(1500);
  await pruefe("R26", "[Leitung fährt selbst] Abmelden, Fragebogen-Kopie langsam → erst nach ihr abgemeldet, nur auf diesem Gerät (scope local), ohne Rückfrage", () => (r && r.privat && r.scope === "local" && !fragen.length ? null : JSON.stringify(r) + " " + fragen.join(" | ")));
  r = await lauf("netz");
  await pruefe("R26", "[Leitung fährt selbst] Abmelden, Fragebogen-Kopie ohne Netz → Rückfrage, bei „Nein“ bleibt die Anmeldung", () => (!r && fragen.length === 1 && /konnte gerade nicht in der Cloud gesichert werden/.test(fragen[0]) ? null : JSON.stringify(r) + " " + fragen.join(" | ")));
  await pruefe("R5", "[R26] keine JS-Fehler", () => jsFehler);
  await ctx.close();
}

// R13 (K8): Büro-Seite je Rolle. Büro, Leitung und Super-Admin sehen „Zahlung ausstehend“ bei den Schülern, ein Fahrlehrer kommt nicht hinein.
{
  const { bauDaten } = require("../buero-vorfuehrung.js");
  const fake = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
  const bServer = createServer(async (req, res) => {
    try { const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""); const datei = await readFile(join(ROOT, pfad === "/" ? "buero.html" : pfad)); res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(datei); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise((ok) => bServer.listen(0, "127.0.0.1", ok));
  const bBasis = `http://127.0.0.1:${bServer.address().port}/`;
  // v220: Fahrlehrer sehen „Kein Zugang“ und „Abmelden“. person = PIN-Person des Büros (mit/ohne Verwalten-Recht). alt: Merker aus der Zeit vor v220
  const BUERO_ROLLEN = [{ n: "Büro", id: "bu-1", knoepfe: true }, { n: "Büro, PIN-Person mit Verwalten-Recht", id: "bu-1", knoepfe: true, person: ["Mia Muster", "5917"], nurKnopf: true },
    { n: "Leitung", id: "ad-1", knoepfe: true }, { n: "Super-Admin", id: "sa-1", knoepfe: true },
    { n: "Leitung fährt selbst", id: "ad-2", knoepfe: true, nurKnopf: true },
    { n: "Fahrlehrer", id: "fl-x", knoepfe: false }, { n: "Fahrlehrer ohne App", id: "fl-4", knoepfe: false }, { n: "Fahrlehrer mit alten Merkern", id: "fl-x", knoepfe: false, alt: true }];
  async function oeffne(B, handy) { // handy: [Breite, Höhe] mit Fingerbedienung, startet auf „Heute“; sonst PC, startet bei den Schülern
    const ctx = await browser.newContext(handy ? { viewport: { width: handy[0], height: handy[1] }, isMobile: true, hasTouch: true } : { viewport: { width: 1366, height: 860 } });
    const page = await ctx.newPage();
    const konsole = [];
    page.on("pageerror", (e) => konsole.push(String(e)));
    const geladen = []; page.on("request", (q) => { if (/startseite\.js/.test(q.url()) || q.isNavigationRequest()) geladen.push(q.url().replace(bBasis, "").split("#")[0]); });
    await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
    const daten = bauDaten(new Date().toISOString().slice(0, 10));
    await page.addInitScript(([d, ses, alt]) => {
      window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: ses };
      const sa = d.tabellen.schueler.find((x) => x.status === "aktiv" && !x.inaktiv_seit); if (sa) { sa.zahlung_gesperrt_seit = new Date().toISOString(); sa.zahlung_gesperrt_grund = "Rechnung offen"; }
      // Werkstatt 13: eine Vorlage mit festem Preis, damit „Schüler anlegen mit Paket“ ohne Preisliste geht
      d.tabellen.fahrschule_pakete.push({ id: "p-rolle", fahrschule_id: d.tabellen.fahrschulen[0].id, name: "Rollen-Paket", reihenfolge: 9, aktiv: true, klasse: "B", posten: [{ art: "grundbetrag", bezeichnung: "Grundbetrag", anzahl: 1, preis_cent_fest: 30000 }] });
      d.tabellen.schueler_pakete = [];
      // R2 T2: eine neue Online-Anmeldung (Büro › Anmeldungen)
      d.tabellen.anmeldungen = [{ id: "an-r1", fahrschule_id: d.tabellen.fahrschulen[0].id, status: "neu", vorname: "Rolle", nachname: "Anmeldung", geburtsdatum: "2001-02-03", telefon: "0151 7770001", email: "rolle@example.org", strasse: "Weg 9", plz: "12345", ort: "Musterstadt", klasse: "B", vorbesitz: [], nachricht: null, datenschutz_am: "2026-12-20T08:00:00Z", eingegangen_am: "2026-12-20T08:00:00Z", geaendert_am: "2026-12-20T08:00:00Z", geloescht_am: null, schueler_id: null, uebernommen_am: null }];
      d.tabellen.anmelde_links = []; d.tabellen.anmelde_vertraege = [];
      // S1: zwei stornierte Stunden (R49)
      if (sa) for (const [id, von, bis] of [["st-r1", "05:00", "05:45"], ["st-r2", "06:00", "06:45"]]) d.tabellen.kalender_termine.push({ id, fahrschule_id: sa.fahrschule_id, fahrlehrer_id: sa.fahrlehrer_id, schueler_id: sa.id, datum: "2026-01-05", von, bis, art: "fahrstunde", status: "geplant", geloescht: true,
        geloescht_am: "2026-01-06T10:00:00Z", storniert_am: "2026-01-06T10:00:00Z", aktualisiert_am: "2026-01-06T10:00:00Z", payload: { storno: { grund: "Doppelt eingetragen", stattgefunden: true } } });
      // v220: Merker aus der Zeit davor (Startseite „eigen“, eben von der App geschickt) dürfen nichts mehr auslösen
      if (alt) try { sessionStorage.setItem("kompass-weiterleitung", JSON.stringify({ nach: "app", t: Date.now() - 60000 })); localStorage.setItem("kompass-startseite", JSON.stringify({ [ses.user.id]: "eigen" })); } catch (e) {}
      d.tabellen.profiles.push({ id: "ad-2", name: "Leitung Fährt Muster", email: "ad-2@example.org", rolle: "fahrschule_admin", faehrt_selbst: true, fahrschule_id: d.tabellen.fahrschulen[0].id, aktiv: true, agb_akzeptiert_version: "1.0" });
    }, [daten, { user: { id: B.id, email: B.id + "@example.org" } }, !B.knoepfe && !!B.alt || !!B.nurKnopf]);
    await page.goto(bBasis + "buero.html" + (handy ? "#heute" : "#schueler"));
    await warte(page, 700);
    return { ctx, page, konsole, geladen };
  }
  // v220: Auf der sichtbaren Büro-Seite darf nichts zur App führen (Link, Knopf, Formular)
  const wegeZurApp = (page) => page.evaluate(() => [...document.querySelectorAll("a[href],button,form,[onclick]")].filter((e) => /(^|\/)index\.html/.test((e.getAttribute("href") || "") + " " + (e.getAttribute("onclick") || "") + " " + (e.getAttribute("action") || "")) || e.matches("[data-ks-start]") || (e.id === "zurApp" && !e.hidden) || /zur (fahrlehrer|fahrschul)-ansicht|zur fahrlehrer-anmeldung/i.test(e.textContent)).map((e) => (e.textContent.trim() || e.outerHTML).slice(0, 50)));
  async function pinWahl(page, B) {
    const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1200 }).catch(() => null);
    const [pName, pPin] = B.person || ["Paula Muster", "7352"];
    if (frage) { await page.click(`#werListe button:has-text("${pName}")`); await page.keyboard.type(pPin, { delay: 20 }); await warte(page, 500); }
  }
  const menuePC = {}; // Menüpunkte am PC je Rolle
  for (const B of BUERO_ROLLEN) {
    const { ctx, page, konsole, geladen } = await oeffne(B);
    if (!B.knoepfe) {
      await page.waitForSelector("#hinweis:not([hidden])", { timeout: 6000 }).catch(() => {}); await warte(page, 3000);
      await pruefe("R13", `[${B.n}] Büro-Seite: „Kein Zugang“, genau ein Knopf „Abmelden“, bleibt stehen, kein Weg zur App`, async () => {
        const r = await page.evaluate(() => { const h = document.getElementById("hinweis"), sicht = (e) => !e.hidden && e.getClientRects().length > 0; return { t: document.getElementById("hinweisTitel").textContent.trim(), text: h.textContent.replace(/\s+/g, " "), k: [...h.querySelectorAll("a,button")].filter(sicht).map((b) => b.textContent.trim()), app: !document.getElementById("app").hidden }; });
        return [...(r.t === "Kein Zugang" ? [] : ["Titel: " + r.t]), ...(/Fahrlehrer arbeiten in der Kompass-App\./.test(r.text) ? [] : ["Text: " + r.text.slice(0, 120)]), ...(r.k.join() === "Abmelden" ? [] : ["Knöpfe: " + r.k.join(" / ")]), ...(r.app ? ["Büro offen"] : []), ...(geladen.join() === "buero.html" ? [] : ["geladen: " + geladen.join()]), ...(await wegeZurApp(page)), ...konsole];
      });
      await ctx.close();
      continue;
    }
    await pinWahl(page, B);
    menuePC[B.n] = await page.$$eval("#nav .nav-punkt", (l) => l.filter((a) => a.checkVisibility()).map((a) => a.getAttribute("href"))); // Maßstab für R53
    // T5 Rechtstexte (Entwürfe): Büro › Einstellungen › Rechtliches nur für den Super-Admin
    await pruefe("R45", `[${B.n}] Büro › Einstellungen › Rechtliches: ${B.id === "sa-1" ? "sichtbar" : "nicht sichtbar"}`, async () => {
      const hash0 = await page.evaluate(() => location.hash);
      await page.evaluate(() => { location.hash = "#einstellungen?thema=rechtliches"; }); await warte(page, 900);
      const da = await page.evaluate(() => [...document.querySelectorAll('#ansicht a[href="datenschutz.html#von=buero"], #ansicht a[href="impressum.html#von=buero"]')].filter((e) => e.getClientRects().length > 0).length);
      await page.evaluate((h) => { location.hash = h || "#heute"; }, hash0); await warte(page, 900);
      return (B.id === "sa-1") === (da > 0) ? null : da ? "Links sichtbar, obwohl nicht Super-Admin" : "Links fehlen für den Super-Admin";
    });
    // R2 T4 Dokumente am Schüler: Büro, Leitung und Super-Admin sehen in der Akte den Reiter und das Upload-Formular; „Endgültig löschen“ nur Leitung/Super-Admin;
    // ein Fahrlehrer kommt gar nicht auf die Büro-Seite (R13) und hat auch per Rolle kein Formular (Datenbank: siehe scripts/dokumente-sql-test.mjs)
    await pruefe("R46", `[${B.n}] Büro-Seite: Akte › Dokumente ${B.id === "bu-1" ? "(Büro: ohne endgültig löschen)" : "(mit endgültig löschen)"}`, async () => {
      const hash0 = await page.evaluate(() => location.hash);
      const fs0 = await page.evaluate(() => S.fsId);
      const r = await page.evaluate(async (fs) => {
        const sid = S.schueler[0].id;
        window.DOK = window.DOK || {};
        DOK[sid] = { fs, liste: [{ id: "rt-1", fahrschule_id: fs, schueler_id: sid, art: "sonstiges", dateiname: "Test.pdf", mime: "application/pdf", groesse: 1000, pfad: fs + "/" + sid + "/rt-1.pdf", erstellt_am: new Date().toISOString(), erstellt_von: null, geloescht_am: new Date().toISOString() }], am: Date.now() };
        location.hash = "#akte?id=" + encodeURIComponent(sid) + "&reiter=dokumente"; await new Promise((ok) => setTimeout(ok, 900));
        return { tab: !!document.querySelector('.akte-tabs [data-akte-reiter="dokumente"]'), form: !!document.getElementById("dokForm"), endg: document.querySelectorAll("[data-dok-endgueltig]").length, zur: document.querySelectorAll("[data-dok-zurueck]").length };
      }, fs0);
      await page.evaluate((h) => { location.hash = h || "#heute"; }, hash0); await warte(page, 700);
      const f = [];
      if (!r.tab) f.push("Reiter fehlt"); if (!r.form) f.push("Upload-Formular fehlt"); if (r.zur !== 1) f.push("Wiederherstellen fehlt");
      if ((B.id === "bu-1") !== (r.endg === 0)) f.push(B.id === "bu-1" ? "Büro sieht „Endgültig löschen“" : "Leitung/Super-Admin ohne „Endgültig löschen“");
      return f;
    });
    // R2 T2: Online-Anmeldung. Büro, Leitung und Super-Admin sehen „Anmeldungen“ (Zähler 1) und übernehmen mit einem Klick; der Vertrags-Teil (Entwurf) nur der Super-Admin
    await pruefe("R47", `[${B.n}] Büro › Anmeldungen (unter Schüler, kein eigener Leistenpunkt), Zähler 1, Übernehmen mit einem Klick legt den Schüler an, Vertrag ${B.id === "sa-1" ? "sichtbar (nur Super-Admin)" : "nicht sichtbar"}`, async () => {
      const hash0 = await page.evaluate(() => location.hash);
      await page.evaluate(() => { location.hash = "#anmeldungen"; }); await warte(page, 1200);
      const nav = await page.evaluate(() => ({ punkt: !!document.querySelector('#nav a[href="#anmeldungen"]'), n: BAnmeldung._stand.liste.filter((a) => a.status === "neu").length, hinweis: !!document.querySelector("#ansicht h1, #ansicht") }));
      const f = []; if (nav.punkt || nav.n !== 1) f.push("Leiste/Zähler: " + JSON.stringify(nav));
      await page.click('[data-an-ansehen="an-r1"]'); await page.waitForSelector("dialog[open]"); await warte(page, 200);
      const vertrag = await page.locator("dialog[open] #anVertrag").count(); if ((vertrag === 1) !== (B.id === "sa-1")) f.push("Vertrag-Teil: " + vertrag);
      await page.keyboard.press("Escape"); await warte(page, 200); if (await page.locator("dialog[open]").count()) await page.click("dialog[open] [data-schliessen]");
      const vorher = (await page.evaluate(() => window.__FAKE.tabellen.schueler.length));
      await page.click('[data-an-uebernehmen="an-r1"]'); await warte(page, 1400);
      const nach = await page.evaluate(() => ({ n: window.__FAKE.tabellen.schueler.length, s: window.__FAKE.tabellen.schueler.find((x) => x.name === "Rolle Anmeldung"), a: window.__FAKE.tabellen.anmeldungen[0].status }));
      if (nach.n !== vorher + 1 || !nach.s || nach.a !== "uebernommen") f.push(`Übernahme: ${nach.n}/${vorher + 1}, ${nach.a}, Dialog offen: ${await page.locator("dialog[open]").count()}`);
      else if (!nach.s.fahrschule_id || (nach.s.ausbildung || {}).geburtsdatum !== "2001-02-03") f.push("Schüler unvollständig");
      await page.evaluate((h) => { location.hash = h || "#heute"; }, hash0); await warte(page, 700);
      return f;
    });
    // S1 (25.12.2026): „Storniert“ in der Akte und im Kalender. Büro, Leitung (auch die selbst fährt) und Super-Admin holen zurück;
    // endgültig löschen nur Leitung und Super-Admin, das Büro auch mit Verwalten-Recht nicht (der Server lehnt es ab: storniert-sql-test)
    const weg49 = B.id !== "bu-1";
    await pruefe("R49", `[${B.n}] Büro-Seite: „Storniert“ mit „Wiederherstellen“, ${weg49 ? "mit" : "ohne"} „Endgültig löschen“`, async () => {
      const f = [], hash0 = await page.evaluate(() => location.hash);
      const zahl = (k) => page.evaluate((k) => { const e = document.querySelector(k); return e ? { titel: e.querySelector("summary").textContent.trim(), z: e.querySelectorAll("[data-stzurueck]").length, w: e.querySelectorAll("[data-stweg]").length } : null; }, k);
      const zeile = (id) => page.evaluate((id) => { const t = window.__FAKE.tabellen.kalender_termine.find((x) => x.id === id); return t ? { g: t.geloescht, s: !!t.storniert_am } : null; }, id);
      const soll = JSON.stringify({ titel: "Storniert (2)", z: 2, w: weg49 ? 2 : 0 });
      await page.evaluate(() => { location.hash = "#kalender"; }); await page.waitForSelector("#stKarte summary", { timeout: 5000 });
      await page.click("#stKarte summary"); await page.waitForSelector("#stKarte [data-stzurueck]", { timeout: 5000 });
      const kal = JSON.stringify(await zahl("#stKarte")); if (kal !== soll) f.push("Kalender: " + kal);
      await page.evaluate(() => { location.hash = "#akte?id=" + encodeURIComponent(window.__FAKE.tabellen.kalender_termine.find((x) => x.id === "st-r1").schueler_id) + "&reiter=nachweis"; });
      const kasten = '#akteNachweis [data-nwkasten="storniert"]'; await page.waitForSelector(kasten + " summary", { timeout: 5000 });
      const akte = JSON.stringify(await zahl(kasten)); if (akte !== soll) f.push("Akte: " + akte);
      await page.click(kasten + " summary"); await page.click(kasten + ' [data-stzurueck="st-r1"]', { timeout: 4000 }); await warte(page, 500);
      const r1 = await zeile("st-r1"); if (!r1 || r1.g || r1.s) f.push("Wiederherstellen wirkt nicht: " + JSON.stringify(r1));
      if (weg49) {
        await page.click(kasten + ' [data-stweg="st-r2"]', { timeout: 4000 });
        await page.click('dialog[open] label:has-text("Doppelt eingetragen")', { timeout: 4000 }); await page.click('dialog[open] button:text-is("Weiter")', { timeout: 4000 });
        await page.click('dialog[open] button:text-is("Ja, für immer löschen")', { timeout: 4000 }); await warte(page, 500);
        if (await zeile("st-r2")) f.push("Endgültig löschen wirkt nicht");
      }
      if (await page.locator("dialog[open]").count()) f.push("Fenster bleibt offen");
      await page.evaluate((h) => { location.hash = h || "#heute"; }, hash0); await warte(page, 700);
      return f;
    });
    // v220: kein Knopf und kein Link zur App, am PC und am Handy; startseite.js lädt das Büro gar nicht mehr
    for (const [gw, gh] of [[1366, 860], [360, 740], [740, 360]]) {
      await page.setViewportSize({ width: gw, height: gh }); await warte(page, 200);
      await pruefe("R37", `[${B.n} ${gw}×${gh}] Büro-Seite: kein Weg zur App`, () => wegeZurApp(page));
    }
    await pruefe("R37", `[${B.n}] Büro-Seite: ein Seitenaufruf, startseite.js nicht geladen${B.nurKnopf ? ", alte Merker ohne Wirkung" : ""}`, () => (geladen.join() === "buero.html" ? null : geladen.join()));
    await page.setViewportSize({ width: 1366, height: 860 }); await warte(page, 200);
    if (B.nurKnopf) { await pruefe("R5", `[${B.n}] Büro-Seite keine JS-Fehler`, () => konsole); await ctx.close(); continue; }
    const r = await page.evaluate(() => ({ sperre: document.querySelectorAll("[data-zsperre]").length, bezahlt: document.querySelectorAll("[data-zbezahlt]").length, pill: document.querySelectorAll("[data-zahlungpill]").length, app: !!document.getElementById("app") && !document.getElementById("app").hidden }));
    if (B.knoepfe) await pruefe("R31", `[${B.n}] Büro-Seite: Menüpunkt „Strecken“ öffnet die Liste`, async () => {
      const a = await page.evaluate(async () => { const l = document.querySelector('#nav a[href="#strecken"]'); if (!l) return "kein Menüpunkt"; location.hash = "#strecken"; await new Promise((r) => setTimeout(r, 900));
        const t = document.getElementById("ansicht").textContent; location.hash = "#schueler"; await new Promise((r) => setTimeout(r, 500)); return /Strecken|Noch keine Strecken/.test(t) ? null : "Seite leer: " + t.slice(0, 120); });
      return a;
    });
    await pruefe("R13", `[${B.n}] Büro-Seite: Knöpfe „Zahlung ausstehend“ / „Bezahlt“ ${B.knoepfe ? "sichtbar" : "nicht da (kein Zugang)"}`, () => {
      const f = [];
      if (B.knoepfe) { if (!r.app) f.push("Seite nicht offen"); if (!r.sperre) f.push("kein Knopf „Zahlung ausstehend“"); if (!r.bezahlt) f.push("kein Knopf „Bezahlt“ beim gesperrten Schüler"); if (!r.pill) f.push("keine Pill"); }
      else if (r.sperre || r.bezahlt || r.pill) f.push(`Fahrlehrer sieht Knöpfe (${r.sperre}/${r.bezahlt}/${r.pill})`);
      return f.concat(konsole);
    });
    // R39 (W43): Büro-Kalender „⋯“ → „Mehrere Termine absagen“ für Büro, Leitung und Super-Admin (Fahrlehrer kommt nicht hinein, R13)
    if (B.knoepfe) {
      const m = await page.evaluate(async () => {
        location.hash = "#kalender"; await new Promise((r) => setTimeout(r, 700));
        const k = document.getElementById("kMehr"); const r = k && k.getBoundingClientRect();
        if (!k || !r.height) return "kein „⋯“ im Kalender-Kopf";
        if (r.height < 43.5 || r.width < 43.5) return `„⋯“ nur ${Math.round(r.width)}×${Math.round(r.height)} px`;
        k.click(); await new Promise((x) => setTimeout(x, 200));
        const e = document.querySelector("[data-mamenue]"); if (!e) return "Menü ohne Eintrag";
        e.click(); await new Promise((x) => setTimeout(x, 300));
        const d = [...document.querySelectorAll("dialog[open]")].pop();
        const t = d && d.querySelector("h2").textContent;
        if (t !== "Mehrere Termine absagen") return "Auswahl öffnet nicht: " + t;
        d.close(); location.hash = "#schueler"; await new Promise((x) => setTimeout(x, 400));
        return null;
      });
      await pruefe("R39", `[${B.n}] Büro-Kalender „⋯“ → „Mehrere Termine absagen“ (W43)`, () => m);
    }
    // R40 (R2/T3, Nachbesetzung bei Absage): Büro, Leitung und Super-Admin kommen über „⋯“ im Kalender zur Seite „Angebote“ (Kennzahlen, Liste);
    // das Einstellungs-Thema „Nachbesetzung“ ist da und die Automatik ist AUS. Fahrlehrer kommen nie auf die Büro-Seite (R13).
    if (B.knoepfe) {
      const m = await page.evaluate(async () => {
        location.hash = "#kalender"; await new Promise((r) => setTimeout(r, 700));
        document.getElementById("kMehr").click(); await new Promise((x) => setTimeout(x, 200));
        const e = document.querySelector('[data-mamenue="angebote"]'); if (!e) return "Menü ohne „Freie Termine anbieten“";
        e.click(); await new Promise((x) => setTimeout(x, 900));
        if (location.hash !== "#angebote") return "Adresse: " + location.hash;
        const t = document.getElementById("titel").textContent; if (t !== "Angebote") return "Titel: " + t;
        if (document.querySelectorAll("#ansicht .kz-kachel").length !== 4) return "Kennzahlen: " + document.querySelectorAll("#ansicht .kz-kachel").length;
        if (document.querySelectorAll("#ansicht .plan-reiter a.tab").length > 3) return "„Angebote“ steht in der Plan-Reiterzeile";
        const kern = window.BUERO_NACHBESETZUNG && window.BUERO_NACHBESETZUNG.lesen(); if (!kern || kern.automatik !== false) return "Automatik nicht aus";
        location.hash = "#schueler"; await new Promise((x) => setTimeout(x, 400));
        return null;
      });
      await pruefe("R40", `[${B.n}] Büro-Kalender „⋯“ → „Freie Termine anbieten“ → Seite „Angebote“ (Automatik aus)`, () => (m ? m : konsole.length ? konsole : null));
    }
    // R19 (Werkstatt 13): Schüler anlegen mit Paket – Büro, Leitung und Super-Admin verkaufen es beim Speichern (feste Kopie)
    if (B.knoepfe) {
      const v = await page.evaluate(async () => {
        schuelerDialog(null); await new Promise((r) => setTimeout(r, 150));
        const d = [...document.querySelectorAll("dialog[open]")].pop();
        const sel = d.querySelector("[data-bk-wahl]"); if (!sel) return { fehler: "keine Auswahl „Anmeldung“" };
        d.querySelector('input[name="name"]').value = "Rolf Rollentest";
        sel.value = "v:p-rolle"; sel.dispatchEvent(new Event("change", { bubbles: true }));
        d.querySelector("footer button[value=ok]").click(); await new Promise((r) => setTimeout(r, 600));
        const s = window.__FAKE.tabellen.schueler.find((x) => x.name === "Rolf Rollentest");
        const p = s && (window.__FAKE.tabellen.schueler_pakete || []).find((x) => x.schueler_id === s.id && !x.storniert_am);
        return { schueler: !!s, paket: p ? p.gesamt_cent : null, paketId: s ? s.paket_id : null, offen: document.querySelectorAll("dialog[open]").length };
      });
      await pruefe("R19", `[${B.n}] Schüler anlegen mit Paket: gespeichert, Paket verkauft (300 €), Fenster zu`, () => {
        if (v.fehler) return v.fehler;
        const f = [];
        if (!v.schueler) f.push("Schüler nicht angelegt");
        if (v.paket !== 30000) f.push("Paket nicht verkauft: " + v.paket);
        if (v.paketId !== "p-rolle") f.push("paket_id: " + v.paketId);
        if (v.offen) f.push("Fenster noch offen");
        return f.concat(konsole);
      });
    }
    // v220: „Darstellung“ hat keine Startseiten-Wahl mehr, bei keiner Rolle; auch der alte Link auf das Thema geht weiter
    if (B.knoepfe) {
      await page.evaluate(() => { location.hash = "#einstellungen?thema=darstellung"; }); await warte(page, 900);
      await pruefe("R23", `[${B.n}] Einstellungen › Darstellung: Hell/Dunkel da, keine Startseiten-Wahl, kein Weg zur App`, async () => { const t = await page.evaluate(() => document.getElementById("ansicht").textContent); return [...(/Hell oder dunkel/.test(t) ? [] : ["Thema leer: " + t.slice(0, 100)]), ...(/Startseite auf diesem Gerät|Das Büro arbeitet nur/.test(t) ? ["alter Text zur Startseite"] : []), ...(await wegeZurApp(page))]; });
    }
    await ctx.close();
  }
  // R53 (25.12.2026): Büro am Handy. Jede Rolle mit echten Tipps vom Start über die Leiste bis zum gespeicherten Schüler, hoch und quer.
  const L = (id) => `.h-leiste a[href="#${id}"]`, PLUS = ".h-leiste [data-hneu]";
  // Was liegt an der Stelle der Leiste wirklich oben? (Mitte jedes Punkts, wie ein Finger)
  const leisteOben = (page) => page.evaluate(() => [...document.querySelectorAll(".h-leiste > a, .h-leiste > button")].map((e) => { const r = e.getBoundingClientRect(), o = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { t: (e.children[1] || e).textContent.trim(), frei: !!o && e.contains(o), h: Math.round(r.height), b: Math.round(r.width), drin: r.top >= 0 && r.bottom <= innerHeight + 1 }; }));
  const zeilen = (page) => page.$$eval("#sListe a.h-kontakt", (l) => l.map((a) => ({ id: a.getAttribute("href").replace("#akte?id=", ""), name: a.querySelector(".h-name").textContent, zwei: a.querySelector(".h-zwei>span").textContent, hinweis: (a.querySelector(".h-hinweis") || { textContent: "" }).textContent })));
  for (const B of BUERO_ROLLEN.filter((x) => !x.alt)) for (const [w, h] of B.knoepfe ? [[360, 780], [740, 360]] : [[360, 780]]) {
    const P = `[${B.n} ${w}×${h}]`, { ctx, page, konsole } = await oeffne(B, [w, h]), buero = B.id === "bu-1";
    if (!B.knoepfe) {
      await page.waitForSelector("#hinweis:not([hidden])", { timeout: 6000 }).catch(() => {});
      await pruefe("R53", `${P} Büro am Handy: „Kein Zugang“, keine Leiste zu sehen`, async () => [...((await page.textContent("#hinweisTitel")).trim() === "Kein Zugang" ? [] : ["Titel falsch"]), ...((await leisteOben(page)).some((x) => x.frei || x.h) ? ["Leiste sichtbar"] : []), ...konsole]);
      await ctx.close(); continue;
    }
    const gesperrt = async () => { // PIN-Seite offen: Leiste liegt darunter und ist auch mit der Tabulator-Taste nicht erreichbar
      await page.waitForSelector("#wer:not([hidden])", { timeout: 4000 }).catch(() => {});
      const f = [], l = await leisteOben(page);
      if (!(await page.isVisible("#wer"))) f.push("PIN-Seite fehlt"); if (l.some((x) => x.frei)) f.push("Leiste liegt über der PIN-Seite");
      if (!(await page.evaluate(() => { const e = document.querySelector(".h-leiste"); return !!e && !!e.closest("[inert]"); }))) f.push("Leiste nicht gesperrt");
      return f;
    };
    if (buero) await pruefe("R53", `${P} vor der PIN: Leiste gesperrt`, gesperrt);
    await pinWahl(page, B);
    await pruefe("R53", `${P} Leiste unten: Heute, Schüler, Plus, Kalender, Mehr, jeder Punkt frei und mindestens 44 px`, async () => {
      const l = await leisteOben(page), f = l.filter((x) => !x.frei || !x.drin || x.h < 43.5 || x.b < 43.5).map((x) => JSON.stringify(x));
      if (l.map((x) => x.t).join() !== "Heute,Schüler,Aufgabe,Kalender,Mehr") f.push("Punkte: " + l.map((x) => x.t).join());
      if (await page.isVisible("#menueKnopf")) f.push("altes Menü sichtbar"); return f;
    });
    await pruefe("R53", `${P} „Mehr“: zusammen mit der Leiste jeder Menüpunkt vom PC, „Abmelden“${buero ? ", Sperren, Wechseln, PIN ändern" : B.id === "sa-1" ? ", Fahrschule wählen" : ""}`, async () => {
      await page.tap(L("mehr"), { timeout: 4000 }); await warte(page, 400);
      const r = await page.evaluate(() => ({ da: [...document.querySelectorAll("#nav .nav-punkt, .h-leiste a")].filter((a) => a.checkVisibility() && a.getAttribute("href") !== "#mehr").map((a) => a.getAttribute("href")), klein: [...document.querySelectorAll(".seite a, .seite button, .seite select")].filter((e) => e.checkVisibility() && e.getBoundingClientRect().height < 43.5).map((e) => e.id || e.textContent.trim()),
        k: ["werSperren", "werWechseln", "werPinAendern", "abmelden"].filter((id) => document.getElementById(id).checkVisibility()).join(), wahl: document.getElementById("schulWahl").checkVisibility(), schulen: S.schulen.length, titel: document.getElementById("titel").textContent }));
      const f = r.klein.map((x) => "unter 44 px: " + x), soll = menuePC[B.n] || [];
      if (soll.length < 13 || r.da.slice().sort().join() !== soll.slice().sort().join()) f.push(`Punkte am Handy ${r.da.join(" ")}, am PC ${soll.join(" ")}`);
      if (r.k !== (buero ? "werSperren,werWechseln,werPinAendern,abmelden" : "abmelden")) f.push("Knöpfe: " + r.k);
      if (r.wahl !== (B.id === "sa-1" && r.schulen > 1)) f.push("Fahrschul-Auswahl: " + r.wahl); if (r.titel !== "Mehr") f.push("Titel: " + r.titel);
      return f;
    });
    const name = "Hanno Handytest";
    await pruefe("R53", `${P} Leiste › Schüler › Plus: Schüler anlegen, gespeichert bei der eigenen Fahrschule, steht in der Liste`, async () => {
      const f = [], zahl = () => page.evaluate(() => window.__FAKE.tabellen.schueler.length), vorher = await zahl();
      await page.tap(L("schueler"), { timeout: 4000 }); await warte(page, 400);
      const da = await zeilen(page); if (!da.length || (await page.textContent("#titel")) !== `${da.length} Schüler` || (await page.getAttribute(L("schueler"), "aria-current")) !== "page") f.push(`nicht bei den Schülern: ${await page.textContent("#titel")}, ${da.length} Zeilen`);
      if ((await page.textContent("[data-hneutext]")) !== "Neu") f.push("Plus heißt " + (await page.textContent("[data-hneutext]")));
      await page.tap(PLUS, { timeout: 4000 }); await page.waitForSelector("dialog[open]", { timeout: 4000 });
      if ((await page.textContent("dialog[open] h2")) !== "Schüler anlegen") f.push("Fenster: " + (await page.textContent("dialog[open] h2")));
      if ((await leisteOben(page)).some((x) => x.frei)) f.push("Leiste liegt über dem Fenster");
      await page.tap('dialog[open] input[name="name"]', { timeout: 4000 }); await page.keyboard.type(name);
      await page.tap("dialog[open] footer button[value=ok]", { timeout: 4000 }); await page.waitForSelector("dialog[open]", { state: "detached", timeout: 5000 }).catch(() => f.push("Fenster bleibt offen")); await warte(page, 500);
      const r = await page.evaluate((n) => ({ x: window.__FAKE.tabellen.schueler.filter((y) => y.name === n), fs: S.fsId }), name), nun = await zeilen(page);
      if (r.x.length !== 1 || (await zahl()) !== vorher + 1) f.push(`gespeichert: ${r.x.length}`); else if (!r.fs || r.x[0].fahrschule_id !== r.fs) f.push("falsche Fahrschule: " + r.x[0].fahrschule_id);
      if (nun.filter((z) => z.name === name).length !== 1 || nun.length !== da.length + 1 || (await page.textContent("#titel")) !== `${nun.length} Schüler`) f.push(`steht nicht genau einmal in der Liste (${da.length}, danach ${nun.length} Zeilen, Titel ${await page.textContent("#titel")})`); if ((await leisteOben(page)).some((x) => !x.frei)) f.push("Leiste danach nicht frei");
      return f;
    });
    await pruefe("R53", `${P} Schüler finden: Suche öffnet die Akte, dort Vertragsdatum löschen, danach steht der Hinweis in der Liste und „Mit Hinweis“ führt auch hin`, async () => {
      const f = [], tippe = async (wo) => { await page.tap(wo, { timeout: 4000 }); await warte(page, 700); }, soll = (ist, s, was) => { if (JSON.stringify(ist) !== JSON.stringify(s)) f.push(`${was}: ${JSON.stringify(ist)}`); };
      const id = await page.evaluate((n) => window.__FAKE.tabellen.schueler.find((x) => x.name === n).id, name), zeile = `#sListe a.h-kontakt[href="#akte?id=${id}"]`, inAkte = () => page.evaluate(() => [location.hash, document.querySelectorAll(".akte-tabs").length, document.getElementById("app").textContent.includes("Hanno Handytest")]);
      const er = (hinweis) => [{ id, name, zwei: "ohne Fahrlehrer", hinweis }];
      await tippe("#sSuche"); await page.keyboard.type("hanno hand"); await warte(page, 600); soll(await zeilen(page), er(""), "Suche"); soll(await page.textContent("#titel"), "1 Schüler", "Titel bei der Suche");
      await tippe('[data-hsl="hinweis"]'); soll(await zeilen(page), [], "ohne Hinweis trotzdem unter „Mit Hinweis“"); await tippe('[data-hsl=""]');
      await tippe(zeile); soll(await inAkte(), ["#akte?id=" + id, 1, true], "Tipp auf die Zeile");
      await tippe("#akteBearb"); await page.fill('dialog[open] input[name="vertrag_am"]', ""); await tippe("dialog[open] footer button[value=ok]"); if (await page.locator("dialog[open]").count()) f.push("Fenster bleibt offen");
      soll(await page.evaluate((i) => window.__FAKE.tabellen.schueler.find((x) => x.id === i).vertrag_am, id), null, "Vertragsdatum gespeichert");
      await page.goBack(); await warte(page, 700); soll([await page.inputValue("#sSuche"), await zeilen(page)], ["hanno hand", er("Vertragsdatum fehlt")], "Zurück zur Suche");
      await tippe(L("schueler")); soll(await page.inputValue("#sSuche"), "", "Leiste leert die Suche"); const alle = await zeilen(page), farben = await page.evaluate(() => [...document.querySelectorAll("#sListe a.h-kontakt .h-kreis")].map((k) => (k.className.match(/rot|gelb/) || ["grau"])[0]));
      await tippe('[data-hsl="hinweis"]'); const mit = await zeilen(page); soll(mit, ["rot", "gelb", "grau"].flatMap((f) => alle.filter((z, i) => z.hinweis && farben[i] === f)), "„Mit Hinweis“: erst rot, dann gelb, dann grau, darin nach Namen"); soll(mit.filter((z) => z.id === id), er("Vertragsdatum fehlt"), "unter „Mit Hinweis“"); soll(await page.textContent("#titel"), `${mit.length} Schüler`, "Titel bei „Mit Hinweis“"); if (mit.length >= alle.length) f.push("„Mit Hinweis“ filtert nichts");
      await tippe(zeile); soll(await inAkte(), ["#akte?id=" + id, 1, true], "Tipp auf die Zeile unter „Mit Hinweis“"); return f;
    });
    await pruefe("R53", `${P} Plus im Kalender: „Termin anlegen“, auf „Heute“: „Neue Aufgabe“, die danach im Eingang steht`, async () => {
      const f = [], plus = async (wohin, wort) => { await page.tap(L(wohin), { timeout: 4000 }); await warte(page, 500); const t = await page.textContent("[data-hneutext]"); if (t !== wort) f.push(`Plus heißt ${t}`);
        await page.tap(PLUS, { timeout: 4000 }); await page.waitForSelector("dialog[open]", { timeout: 4000 }); return page.textContent("dialog[open] h2"); };
      const t = await plus("kalender", "Termin"); if (t !== "Termin anlegen") f.push("Kalender öffnet: " + t);
      await page.tap("dialog[open] header [data-schliessen]", { timeout: 4000 }); await page.waitForSelector("dialog[open]", { state: "detached", timeout: 4000 }); await warte(page, 300);
      const a = await plus("heute", "Aufgabe"); if (a !== "Neue Aufgabe") f.push("Heute öffnet: " + a);
      await page.fill('dialog[open] textarea[name="text"]', "Handytest Aufgabe"); await page.tap("dialog[open] footer button[value=ok]", { timeout: 4000 });
      await page.waitForSelector("dialog[open]", { state: "detached", timeout: 5000 }).catch(() => f.push("Fenster bleibt offen")); await warte(page, 500);
      if (!(await page.locator("#ansicht .h-zeile", { hasText: "Handytest Aufgabe" }).count())) f.push("Aufgabe fehlt im Eingang"); return f;
    });
    await pruefe("R53", `${P} Kalender: Tag wählen, in eine freie Stelle tippen und über Kreis und Plus: beide Termine gespeichert, mit richtigem Tag, Fahrlehrer und Uhrzeit`, async () => {
      const f = [], tippe = async (wo) => { await page.tap(wo, { timeout: 4000 }); await warte(page, 700); }, soll = (ist, s, was) => { if (JSON.stringify(ist) !== JSON.stringify(s)) f.push(`${was}: ${JSON.stringify(ist)}`); };
      const sid = await page.evaluate((n) => window.__FAKE.tabellen.schueler.find((x) => x.name === n).id, name), ids = () => page.evaluate(() => window.__FAKE.tabellen.kalender_termine.map((t) => t.id)), vorher = await ids();
      const felder = () => page.evaluate(() => ["fahrlehrer_id", "datum", "von", "bis"].map((n) => document.querySelector(`dialog[open] [name="${n}"]`).value));
      const speichern = async (was) => { // Schüler wählen, speichern: genau eine neue Zeile in der Datenbank
        const alt = await ids(); await page.selectOption('dialog[open] [name="schueler_id"]', sid); await page.tap("dialog[open] footer button[value=ok]", { timeout: 4000 }); await page.waitForSelector("dialog[open]", { state: "detached", timeout: 5000 }).catch(() => f.push(was + ": Fenster bleibt offen")); await warte(page, 700);
        return page.evaluate(([alt, sid]) => { const n = window.__FAKE.tabellen.kalender_termine.filter((t) => !alt.includes(t.id)); return n.map((t) => [t.fahrlehrer_id, t.datum, t.von, t.bis, t.art, t.schueler_id === sid, t.fahrschule_id === S.fsId, !!document.querySelector(`.k-flaeche[data-lehrer="${t.fahrlehrer_id}"][data-datum="${t.datum}"] [data-termin="${t.id}"]`)]); }, [alt, sid]); };
      await tippe(L("kalender")); await tippe('[aria-label="Nächste Woche"]'); await tippe(".kh-woche button:nth-child(4)"); const tag = await page.getAttribute(".kh-woche button:nth-child(4)", "data-khtag"), wann = new Date(tag + "T12:00:00"), tage = Math.round((wann - new Date()) / 86400000);
      if (wann.getDay() !== 4 || tage < 3 || tage > 11) f.push(`falscher Tag: ${tag}`); soll(await page.textContent("#titel"), wann.toLocaleDateString("de-DE", { day: "numeric", month: "long", ...(wann.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) }), "Titel");
      // Freie Stelle bei Cem um 18:30 Uhr: gemessen an den Stunden-Linien, halb zwischen 18 und 19 Uhr
      const o = await page.evaluate(() => { const l = (h) => [...document.querySelectorAll(".kh-stunde")].find((e) => e.textContent === h).getBoundingClientRect().top, s = document.querySelector('.k-flaeche[data-lehrer="fl-3"]'), r = document.getElementById("khRollt"); r.scrollLeft += s.getBoundingClientRect().left - r.getBoundingClientRect().left; scrollBy(0, (l("18") + l("19")) / 2 - innerHeight * .65); const b = s.getBoundingClientRect(); return { x: b.left + b.width / 2, y: (l("18") + l("19")) / 2 }; });
      await warte(page, 400); await page.touchscreen.tap(o.x, o.y); await page.waitForSelector("dialog[open]", { timeout: 4000 }); await warte(page, 300); soll([await page.textContent("dialog[open] h2"), await felder()], ["Termin anlegen", ["fl-3", tag, "18:30", "20:00"]], "Fenster, freie Stelle");
      soll(await speichern("freie Stelle"), [["fl-3", tag, "18:30", "20:00", "fahrstunde", true, true, true]], "gespeichert, freie Stelle"); soll(await page.textContent("#khInhalt .k-spalte:has([data-lehrer=\"fl-3\"]) .k-termin:last-of-type .k-name"), "Hanno", "Name im Block");
      await page.evaluate(() => scrollTo(0, 0)); await warte(page, 300); await tippe('[data-khtag]:nth-child(5)'); const tag2 = await page.getAttribute(".kh-woche button:nth-child(5)", "data-khtag"); await tippe('[data-khl="fl-4"]'); soll(await page.$$eval("#khInhalt .k-flaeche", (l) => l.map((x) => x.dataset.lehrer)), ["fl-4"], "Kreis");
      await tippe(PLUS); const v = await felder(); soll(v.slice(0, 2), ["fl-4", tag2], "Plus übernimmt Fahrlehrer und Tag"); await page.fill('dialog[open] [name="von"]', "19:15"); await page.fill('dialog[open] [name="bis"]', "20:45"); soll(await speichern("Plus"), [["fl-4", tag2, "19:15", "20:45", "fahrstunde", true, true, true]], "gespeichert, Plus");
      if ((await ids()).length !== vorher.length + 2) f.push("falsche Zahl neuer Termine"); await tippe("[data-khalle]"); return f;
    });
    if (buero) await pruefe("R53", `${P} Schloss oben sperrt sofort, auch die Leiste; mit der PIN geht es weiter`, async () => {
      await page.tap("#kopfWer", { timeout: 4000 }); const f = await gesperrt();
      await pinWahl(page, B); if ((await leisteOben(page)).some((x) => !x.frei)) f.push("nach der PIN Leiste nicht frei"); return f;
    });
    await pruefe("R37", `${P} Büro am Handy: kein Weg zur App`, () => wegeZurApp(page));
    await pruefe("R5", `${P} Büro am Handy: keine JS-Fehler`, () => konsole);
    await ctx.close();
  }
  bServer.close();
}

// ───────── W44 Fuhrpark: Bereich „Autos“ je Rolle (sehen, anlegen, löschen, fremdes Auto) ─────────
// 🗣 Serband 03.12.2026: Fahrlehrer hat seine Autos ganz, fremde nur mit Name und Stand; Büro, Leitung und Super-Admin alle.
// Attrappe mit denselben Regeln wie die Migration (buero-vorfuehrung.js › fuhrparkRegel). Keine Schülerdaten.
{
  const { createRequire } = await import("node:module");
  const { createServer } = await import("node:http");
  const { starteFuhrparkApp } = await import("./fuhrpark-hilfe.mjs");
  const { bauDaten } = createRequire(import.meta.url)("../buero-vorfuehrung.js");
  const fakeText = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
  const HEUTE = new Date().toISOString().slice(0, 10);
  const tab = (page, t) => page.evaluate((x) => JSON.parse(JSON.stringify(window.__FAKE.tabellen[x] || [])), t);
  // direkt an der Datenbank (ohne Bildschirm): wird ein Eintrag am Auto angenommen?
  const schreibe = (page, auto) => page.evaluate(async (a) => { const c = getSupa(); const r = await c.from("fahrzeug_eintraege").insert({ fahrzeug_id: a, fahrschule_id: "fs-test-1", art: "notiz", text: "Rollen-Probe " + a }).select("id"); return r.error ? "abgewiesen" : "gespeichert"; }, auto);

  // a) App
  const APP = [
    { n: "Fahrlehrer", nutzer: "fl-1", rolle: "fahrlehrer", eigene: ["fz-1"], alles: false },
    { n: "Fahrlehrer mit faehrt_selbst", nutzer: "fl-1", rolle: "fahrlehrer", profil: { faehrt_selbst: true }, eigene: ["fz-1"], alles: false },
    { n: "Leitung fährt selbst", nutzer: "ad-1", rolle: "fahrschule_admin", profil: { faehrt_selbst: true }, eigene: ["fz-1", "fz-2", "fz-3", "fz-4"], alles: true },
    { n: "Super-Admin", nutzer: "sa-1", rolle: "super_admin", eigene: ["fz-1", "fz-2", "fz-3", "fz-4"], alles: true },
  ];
  for (const A of APP) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } }); const page = await ctx.newPage();
    const js = []; page.on("pageerror", (e) => js.push(String(e)));
    await starteFuhrparkApp(page, { basis, fake: fakeText, bauDaten, heute: HEUTE, nutzer: A.nutzer, rolle: A.rolle, profil: A.profil || {} });
    await page.evaluate(() => routeAutos()); await page.waitForSelector("#fpSeite"); await warte(page, 800);
    await pruefe("R44a", `[${A.n}] App › Autos sehen: Karten mit Knöpfen nur für die Autos, die die Rolle bearbeiten darf`, async () => {
      const karten = await page.evaluate(() => [...document.querySelectorAll("#fpSeite .fp-karte [data-fp-auto].fp-karte-kopf")].map((k) => k.dataset.fpAuto).sort());
      const andere = await page.locator("#fpSeite .fp-andere li").count(), knopfFremd = await page.locator("#fpSeite .fp-andere button, #fpSeite .fp-andere [data-fp-auto]").count();
      return (JSON.stringify(karten) === JSON.stringify(A.eigene) && andere === 4 - A.eigene.length && knopfFremd === 0) || `Karten ${karten}, andere ${andere}, Knöpfe an fremden ${knopfFremd}`;
    });
    await pruefe("R44b", `[${A.n}] App › Mangel am eigenen Auto anlegen`, async () => {
      await page.click('#fpSeite .fp-karte [data-fp-tun="mangel"]'); await page.waitForSelector("#sheet.open #fpForm"); await warte(page, 350);
      await page.fill('#fpForm [name="text"]', "Rollen-Mangel " + A.n); await page.click("#fpFormOk"); await warte(page, 700);
      const e = (await tab(page, "fahrzeug_eintraege")).find((x) => x.text === "Rollen-Mangel " + A.n);
      return (e && e.art === "mangel" && e.mangel_status === "offen" && e.verfasser === A.nutzer) || `Eintrag: ${JSON.stringify(e)}`;
    });
    await pruefe("R44c", `[${A.n}] App › eigenen Eintrag löschen (Papierkorb) und zurückholen`, async () => {
      const e = (await tab(page, "fahrzeug_eintraege")).find((x) => x.text === "Rollen-Mangel " + A.n);
      await page.evaluate(([i]) => routeAutoAkte(i, "verlauf"), [e.fahrzeug_id]); await page.waitForSelector("#fpAkte"); await warte(page, 500);
      await page.click(`#fpAkte [data-fp-eintrag="${e.id}"]`); await page.waitForSelector("#sheet.open #fpForm"); await warte(page, 350);
      await page.click("#fpFormWeg"); await warte(page, 700);
      const weg = !!(await tab(page, "fahrzeug_eintraege")).find((x) => x.id === e.id).geloescht_am;
      await page.locator("#toast [data-undo], #toast button, #toast .toast-undo-btn").first().click(); await warte(page, 700);
      const da = !(await tab(page, "fahrzeug_eintraege")).find((x) => x.id === e.id).geloescht_am;
      return (weg && da) || `gelöscht ${weg}, zurückgeholt ${da}`;
    });
    await pruefe("R44d", `[${A.n}] App › Auto eines Kollegen (fz-2): ${A.alles ? "ganze Akte, Eintrag erlaubt, fremder Eintrag löschbar" : "nur Name und Stand, Eintrag abgewiesen"}`, async () => {
      await page.evaluate(() => routeAutoAkte("fz-2", "ueberblick")); await page.waitForSelector("#fpAkte"); await warte(page, 500);
      const t = await page.textContent("#fpAkte"), bedien = await page.locator("#fpAkte .fp-reiter, #fpAkte [data-fp-tun], #fpAkte [data-fp-erledigt]").count();
      const fremdeFristen = await page.evaluate(() => FP.stand().fristen.filter((f) => f.fahrzeug_id === "fz-2").length);
      const ins = await schreibe(page, "fz-2");
      if (!A.alles) return (/Dieses Auto fährst du nicht/.test(t) && bedien === 0 && !/XX-KO/.test(t) && fremdeFristen === 0 && ins === "abgewiesen") || `Bedienteile ${bedien}, Fristen ${fremdeFristen}, Schreiben ${ins}`;
      // Leitung/Super-Admin: Eintrag eines Fahrlehrers (fe-1 an fz-1) ändern und löschen dürfen
      await page.evaluate(() => routeAutoAkte("fz-1", "verlauf")); await page.waitForSelector("#fpAkte"); await warte(page, 500);
      const fremdLoeschbar = await page.locator('#fpAkte [data-fp-eintrag="fe-1"]').count();
      return (bedien > 0 && ins === "gespeichert" && fremdLoeschbar === 1) || `Bedienteile ${bedien}, Schreiben ${ins}, fremder Eintrag änderbar ${fremdLoeschbar}`;
    });
    await pruefe("R44e", `[${A.n}] App › Führerscheinkontrolle und Verursacher: ${A.alles ? "sichtbar" : "nicht lesbar"}`, async () => {
      const r = await page.evaluate(async () => { const c = getSupa(); const f = await c.from("fahrzeug_fristen").select("id,art"), v = await c.from("fahrzeug_eintrag_verursacher").select("eintrag_id"); return [(f.data || []).filter((x) => x.art === "fuehrerscheinkontrolle").length, (v.data || []).length]; });
      return (A.alles ? r[0] > 0 && r[1] > 0 : r[0] === 0 && r[1] === 0) || `Führerscheinkontrollen ${r[0]}, Verursacher ${r[1]}`;
    });
    await pruefe("R44f", `[${A.n}] App › Autos: keine JS-Fehler`, () => js.length === 0 || js);
    await ctx.close();
  }

  // b) Büro-Seite
  const bServer = createServer(async (req, res) => {
    try { const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""); const datei = await readFile(join(ROOT, pfad === "/" ? "buero.html" : pfad)); res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(datei); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise((ok) => bServer.listen(0, "127.0.0.1", ok));
  const bBasis = `http://127.0.0.1:${bServer.address().port}/`;
  // verwalten: darf Autos anlegen/ändern und endgültig aufräumen. Büro ohne Verwalten-Recht: liest alles, schreibt Einträge an jedem Auto.
  const BUERO = [
    { n: "Büro ohne Verwalten-Recht", id: "bu-1", person: ["Paula Muster", "7352"], verwalten: false },
    { n: "Büro, PIN-Person mit Verwalten-Recht", id: "bu-1", person: ["Mia Muster", "5917"], verwalten: true },
    { n: "Leitung", id: "ad-1", verwalten: true }, { n: "Super-Admin", id: "sa-1", verwalten: true },
  ];
  for (const B of BUERO) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } }); const page = await ctx.newPage();
    const js = []; page.on("pageerror", (e) => js.push(String(e)));
    await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fakeText }));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
    await page.addInitScript(([d, ses]) => { window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: ses }; }, [bauDaten(HEUTE), { user: { id: B.id, email: B.id + "@example.org" } }]);
    await page.goto(bBasis + "buero.html#flotte"); await warte(page, 700);
    const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1200 }).catch(() => null);
    if (frage && B.person) { await page.click(`#werListe button:has-text("${B.person[0]}")`); await page.keyboard.type(B.person[1], { delay: 20 }); await warte(page, 600); }
    await page.evaluate(() => { location.hash = "#flotte"; }); await warte(page, 600);
    await pruefe("R44g", `[${B.n}] Büro › Autos sehen: alle vier Autos mit Ampel, Akte mit vier Reitern`, async () => {
      const autos = await page.locator("#fpTabelle [data-fp-auto]").count();
      await page.click('#fpTabelle [data-fp-auto="fz-2"]'); await page.waitForSelector(".fp-akte[open]"); await warte(page, 400);
      const reiter = await page.locator(".fp-akte .fp-reiter button").count();
      return (autos >= 4 && reiter === 4) || `Autos ${autos}, Reiter ${reiter}`;
    });
    await pruefe("R44h", `[${B.n}] Büro › Mangel an einem beliebigen Auto anlegen, löschen (Papierkorb), zurückholen`, async () => {
      await page.click('.fp-akte [data-fp-reiter="maengel"]'); await warte(page, 200);
      await page.click('.fp-akte [data-fp-tun="mangel"]'); await page.waitForSelector("dialog[open] .fp-form");
      const f = page.locator("dialog[open].dialog").last();
      await f.locator('[name="text"]').fill("Büro-Rollen-Mangel"); await f.locator("footer button[value=ok]").click(); await warte(page, 600);
      const e = (await tab(page, "fahrzeug_eintraege")).find((x) => x.text === "Büro-Rollen-Mangel");
      if (!e || e.fahrzeug_id !== "fz-2") return `nicht gespeichert: ${JSON.stringify(e)}`;
      const r = await page.evaluate(async (id) => { const a = await supa.from("fahrzeug_eintraege").update({ geloescht_am: new Date().toISOString() }).eq("id", id).select("id"); const b = await supa.from("fahrzeug_eintraege").update({ geloescht_am: null }).eq("id", id).select("id"); return [!a.error && (a.data || []).length, !b.error && (b.data || []).length]; }, e.id);
      return (r[0] === 1 && r[1] === 1) || `löschen ${r[0]}, zurückholen ${r[1]}`;
    });
    await pruefe("R44i", `[${B.n}] Büro › Führerscheinkontrolle und Verursacher lesbar; fremden Eintrag (fe-1) löschen: ${B.verwalten ? "erlaubt" : "nicht erlaubt"}`, async () => {
      const r = await page.evaluate(async () => { const f = await supa.from("fahrzeug_fristen").select("id,art"), v = await supa.from("fahrzeug_eintrag_verursacher").select("eintrag_id"); const w = await supa.from("fahrzeug_eintraege").update({ geloescht_am: new Date().toISOString() }).eq("id", "fe-1").select("id"); return [(f.data || []).some((x) => x.art === "fuehrerscheinkontrolle"), (v.data || []).length > 0, !w.error && (w.data || []).length === 1]; });
      return (r[0] && r[1] && r[2] === B.verwalten) || `Führerscheinkontrolle ${r[0]}, Verursacher ${r[1]}, fremden Eintrag gelöscht ${r[2]}`;
    });
    await pruefe("R44k", `[${B.n}] Büro › Führerscheinkontrolle „Erledigt“: ${B.verwalten ? "Knopf da" : "kein Knopf (die Datenbank ließe es nicht zu)"}`, async () => {
      await page.evaluate(() => fpAkteOeffnen("fz-1", "fristen")); await page.waitForSelector(".fp-akte[open]"); await warte(page, 400);
      const zeile = await page.locator('.fp-akte [data-fp-zeile="ff-5"]').count(), knopf = await page.locator('.fp-akte [data-fp-erledigt="ff-5"]').count(), andere = await page.locator('.fp-akte [data-fp-erledigt="ff-1"]').count();
      return (zeile === 1 && andere === 1 && knopf === (B.verwalten ? 1 : 0)) || `Zeile ${zeile}, Knopf ${knopf}, Knopf an der HU ${andere}`;
    });
    await pruefe("R44j", `[${B.n}] Büro › „Auto anlegen“ und „Bearbeiten“: ${B.verwalten ? "da" : "nicht da"}; keine JS-Fehler`, async () => {
      const knopf = await page.evaluate(() => [...document.querySelectorAll("#ansicht button, .fp-akte button")].filter((b) => /Auto anlegen|Neues Auto|Bearbeiten/.test(b.textContent) && b.offsetParent !== null).length);
      return ((B.verwalten ? knopf > 0 : knopf === 0) && js.length === 0) || `Knöpfe ${knopf}, JS ${js}`;
    });
    await ctx.close();
  }
  bServer.close();
}


// R52 (v220, 🗣 Serband 25.12.2026: Büro und App „getrennt voneinander“): App und Büro ZUSAMMEN, jede Rolle, beide Seiten in einem Browser.
// Anders als oben mit der echten Supabase-Bibliothek und den echten Anmelde-Formularen: Nur so zeigt sich, welche Sitzung wo liegt und was
// ein Abmelden beendet. Den Anmeldedienst und die Tabellen spielt der Test nach, nichts verlässt den Rechner. Einzelfälle der Seiten:
// trennung-app-test.mjs und trennung-buero-test.mjs.
{
  const { bauDaten } = require("../buero-vorfuehrung.js");
  const APP = "sb-oectrvkjunntzsggyhxv-auth-token", BUERO = "kompass-buero-anmeldung";
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const KOPF = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
  const wartAuf = async (fn, ms = 12000) => { const ende = Date.now() + ms; let v; do { v = await fn().catch(() => null); if (v) return v; await new Promise((r) => setTimeout(r, 120)); } while (Date.now() < ende); return v; };
  // app: was die App zeigt. buero: was das Büro zeigt. zieht: die Anmeldung aus der App zieht einmal ins Büro um (nur reine Büro-Konten)
  const KONTEN = [
    { n: "Fahrlehrer", id: "fl-x", app: "eigen", buero: "Kein Zugang" },
    { n: "Fahrlehrer ohne App", id: "fl-4", app: "eigen", buero: "Kein Zugang" },
    { n: "Leitung", id: "ad-1", app: "gesamt", buero: "app" },
    { n: "Leitung fährt selbst", id: "ad-2", app: "eigen", buero: "app" },
    { n: "Büro", id: "bu-1", app: "hinweis", buero: "app", zieht: true },
    { n: "Super-Admin", id: "sa-1", app: "eigen", buero: "app" },
    { n: "Super-Admin ohne Fahrschule", id: "sa-2", app: "eigen", buero: "app" },
  ];
  async function welt() {
    const daten = bauDaten(new Date().toISOString().slice(0, 10)), t = daten.tabellen;
    t.profiles.push({ id: "ad-2", name: "Leitung Fährt Muster", email: "ad-2@example.org", rolle: "fahrschule_admin", faehrt_selbst: true, fahrschule_id: daten.FS, aktiv: true, agb_akzeptiert_version: "1.0" },
      { id: "sa-2", name: "Betrieb Ohne Muster", email: "sa-2@example.org", rolle: "super_admin", fahrschule_id: null, aktiv: true, agb_akzeptiert_version: "1.0" });
    const W = { js: [], abmeldungen: [], agb: 0 }, sitzungen = {}, passwort = {}; let nr = 0;
    W.profil = (id) => t.profiles.find((p) => p.id === id);
    const nutzer = (id) => ({ id, aud: "authenticated", role: "authenticated", email: W.profil(id).email, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });
    const neueSitzung = (id, weg) => {
      const sid = "sid-" + ++nr, exp = Math.floor(Date.now() / 1000) + 3600; sitzungen[sid] = { id, weg };
      return { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: id, role: "authenticated", session_id: sid, exp, amr: [{ method: weg, timestamp: 1 }] })}.${b64({ x: nr })}`, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "rt-" + sid, user: nutzer(id) };
    };
    // Teil nach „#“, wie ihn der Link aus einer Passwort-Mail mitbringt
    W.link = (id) => { const s = neueSitzung(id, "otp"); return `#access_token=${s.access_token}&expires_at=${s.expires_at}&expires_in=3600&refresh_token=${s.refresh_token}&token_type=bearer&type=recovery`; };
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", timezoneId: "Europe/Berlin", locale: "de-DE" });
    await ctx.route("**/*", async (route) => {
      const q = route.request(), u = new URL(q.url()), m = q.method();
      if (q.url().startsWith(basis) || /^(data|blob):/.test(q.url())) return route.continue();
      if (u.hostname !== "oectrvkjunntzsggyhxv.supabase.co") return route.abort();
      const antwort = (status, k) => route.fulfill({ status, headers: { "content-type": "application/json", ...KOPF }, body: k === undefined ? "" : JSON.stringify(k) });
      if (m === "OPTIONS") return antwort(200);
      let k = {}; try { k = JSON.parse(q.postData() || "{}"); } catch { /* leer */ }
      let sid = null; try { sid = JSON.parse(Buffer.from(q.headers().authorization.replace("Bearer ", "").split(".")[1], "base64url").toString()).session_id; } catch { /* ohne Anmeldung */ }
      const wer = sitzungen[sid];
      if (u.pathname === "/auth/v1/token") {
        if (u.searchParams.get("grant_type") === "password") { const p = t.profiles.find((x) => x.email === k.email); return p && k.password === (passwort[p.id] || "test1234") ? antwort(200, neueSitzung(p.id, "password")) : antwort(400, { error_code: "invalid_credentials", msg: "Invalid login credentials" }); }
        const a = String(k.refresh_token).replace("rt-", ""), s = sitzungen[a]; if (!s) return antwort(400, { error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" });
        delete sitzungen[a]; return antwort(200, neueSitzung(s.id, s.weg));
      }
      if (u.pathname === "/auth/v1/user") { if (!wer) return antwort(403, { error_code: "bad_jwt", msg: "invalid JWT" }); if (m === "PUT") passwort[wer.id] = k.password; return antwort(200, nutzer(wer.id)); }
      if (u.pathname === "/auth/v1/logout") {
        const art = u.searchParams.get("scope"); W.abmeldungen.push(art); if (!wer) return antwort(403, { error_code: "session_not_found", msg: "Session not found" });
        for (const x of Object.keys(sitzungen)) if (x === sid || (art === "global" && sitzungen[x].id === wer.id)) delete sitzungen[x];
        return antwort(204);
      }
      if (!u.pathname.startsWith("/rest/v1/") || u.pathname.includes("/rpc/")) return antwort(200, null);
      if (!wer) return antwort(401, { code: "42501", message: "permission denied" }); // ohne Anmeldung gibt es nichts zu lesen
      const name = u.pathname.slice(9);
      const z = (t[name] || []).filter((r) => [...u.searchParams].every(([s, v]) => !/^eq\./.test(v) || !(s in r) || String(r[s]) === v.slice(3)));
      if (m === "PATCH") { z.forEach((r) => Object.assign(r, k)); if (name === "profiles" && k.agb_akzeptiert_version) W.agb++; } else if (m !== "GET" && m !== "HEAD") return antwort(201, []);
      return /vnd\.pgrst\.object/.test(q.headers().accept || "") ? (z.length === 1 ? antwort(200, z[0]) : antwort(406, { code: "PGRST116", message: "no rows" })) : antwort(200, z);
    });
    W.oeffne = async (pfad) => { const p = await ctx.newPage(); p.on("pageerror", (e) => W.js.push(String(e).slice(0, 160))); p.on("dialog", (d) => d.accept().catch(() => {})); await p.goto(basis + pfad, { waitUntil: "load" }); return p; };
    W.zu = () => ctx.close();
    return W;
  }
  const appBild = (p) => p.evaluate(() => { const lo = document.getElementById("loginOverlay"), an = (id) => { const e = document.getElementById(id); return !!e && getComputedStyle(e).display !== "none"; };
    return an("agbGate") ? "agb" : an("bueroHinweis") ? "hinweis" : !lo.classList.contains("hidden") ? "anmeldung" : !_authUser || !_authProfile ? "lädt" : _fsAgg ? "gesamt" : "eigen"; });
  const bueroBild = (p) => p.evaluate(() => { const da = ["login", "neuPasswort", "agb", "hinweis", "app"].filter((id) => { const e = document.getElementById(id); return e && !e.hidden && e.getBoundingClientRect().height > 0; }); return da.join() === "hinweis" ? document.getElementById("hinweisTitel").textContent : da.join(); });
  const zeigt = async (bild, p, soll, wo) => { await wartAuf(async () => (await bild(p)) === soll); const ist = await bild(p).catch(() => "?"); return ist === soll ? [] : [`${wo} zeigt „${ist}“ statt „${soll}“`]; };
  const appZeigt = (p, soll) => zeigt(appBild, p, soll, "App"), bueroZeigt = (p, soll) => zeigt(bueroBild, p, soll, "Büro");
  const wem = (p, k) => p.evaluate((x) => { try { return JSON.parse(localStorage.getItem(x)).user.id; } catch (e) { return null; } }, k);
  const liegt = async (p, app, buero) => { const a = await wem(p, APP), b = await wem(p, BUERO); return a === app && b === buero ? [] : [`gespeichert: App ${a}, Büro ${b} (erwartet ${app}, ${buero})`]; };
  const appAnmelden = async (p, mail, pw = "test1234") => { const f = await appZeigt(p, "anmeldung"); await p.fill("#loEmail", mail); await p.fill("#loPass", pw); await p.click("#loBtn"); return f; };
  const bueroAnmelden = async (p, mail, pw = "test1234") => { const f = await bueroZeigt(p, "login"); await p.fill("#loginMail", mail); await p.fill("#loginPw", pw); await p.click("#loginKnopf"); return f; };
  const appAbmelden = async (p, o) => { await p.evaluate((o) => { window._eigenesSichern = async () => true; window.pushToCloud = async () => true; doLogout(o); }, o || {}).catch(() => {}); return appZeigt(p, "anmeldung"); };
  // im Büro liegt nach dem Start die Frage „Wer bedient gerade?“ über dem Knopf, darum direkt auslösen
  const bueroAbmelden = async (p) => { await p.evaluate(() => (document.querySelector("#hinweis:not([hidden]) [data-abmelden]") || document.getElementById("abmelden")).click()).catch(() => {}); return bueroZeigt(p, "login"); };

  for (const K of KONTEN) {
    const W = await welt(), mail = W.profil(K.id).email, app = await W.oeffne("index.html");
    let buero;
    await pruefe("R52", `[${K.n}] App: Anmelden mit Formular → ${K.app === "hinweis" ? "Hinweis-Seite" : K.app === "gesamt" ? "Gesamtansicht" : "eigene Ansicht"}, keine Büro-Sitzung`, async () => [...(await appAnmelden(app, mail)), ...(await appZeigt(app, K.app)), ...(await liegt(app, K.id, null))]);
    if (K.zieht) {
      await pruefe("R52", `[${K.n}] Adresse auf der Hinweis-Seite antippen: Büro öffnet ohne neue Anmeldung, in der App ist sie danach weg`, async () => { await app.click("#bhAdresse"); await app.waitForURL(/buero\.html$/); buero = app; return [...(await bueroZeigt(buero, "app")), ...(await liegt(buero, null, K.id))]; });
    } else {
      buero = await W.oeffne("buero.html");
      await pruefe("R52", `[${K.n}] Büro daneben: fragt nach der Anmeldung (mit Satz „Neu“), nach dem Anmelden ${K.buero === "app" ? "offen" : "„Kein Zugang“"}, App-Sitzung bleibt`, async () => {
        const f = await bueroZeigt(buero, "login"); if (!/^Neu: Das Büro hat jetzt eine eigene Anmeldung/.test(await buero.textContent("#loginNeu"))) f.push("Satz „Neu“ fehlt");
        f.push(...(await liegt(buero, K.id, null)), ...(await bueroAnmelden(buero, mail)), ...(await bueroZeigt(buero, K.buero)), ...(await liegt(buero, K.id, K.id))); return f;
      });
    }
    const app2 = K.zieht ? await W.oeffne("index.html") : app;
    if (K.zieht) await pruefe("R52", `[${K.n}] App danach: fragt nach der Anmeldung, dann wieder nur die Hinweis-Seite`, async () => [...(await appAnmelden(app2, mail)), ...(await appZeigt(app2, "hinweis")), ...(await liegt(app2, K.id, K.id))]);
    await pruefe("R52", `[${K.n}] Abmelden in der App: Büro bleibt ${K.buero === "app" ? "offen" : "bei „Kein Zugang“"}, auch nach dem Neuladen`, async () => { W.abmeldungen.length = 0; const f = [...(await appAbmelden(app2)), ...(await liegt(app2, null, K.id))]; await buero.reload(); f.push(...(await bueroZeigt(buero, K.buero))); if (W.abmeldungen.join() !== "local") f.push("Umfang " + W.abmeldungen.join()); return f; });
    await pruefe("R52", `[${K.n}] Abmelden im Büro: App bleibt angemeldet, auch nach dem Neuladen`, async () => { const f = [...(await appAnmelden(app2, mail)), ...(await appZeigt(app2, K.app))]; W.abmeldungen.length = 0; f.push(...(await bueroAbmelden(buero)), ...(await liegt(buero, K.id, null))); await app2.reload(); f.push(...(await appZeigt(app2, K.app))); if (W.abmeldungen.join() !== "local") f.push("Umfang " + W.abmeldungen.join()); return f; });
    await pruefe("R52", `[${K.n}] „Von allen Geräten abmelden“ in der App: offenes Büro zeigt die Anmeldung, beide Sitzungen weg`, async () => { const f = [...(await bueroAnmelden(buero, mail)), ...(await bueroZeigt(buero, K.buero))]; W.abmeldungen.length = 0; f.push(...(await appAbmelden(app2, { alleGeraete: true })), ...(await bueroZeigt(buero, "login")), ...(await liegt(app2, null, null))); if (W.abmeldungen[0] !== "global") f.push("Umfang " + W.abmeldungen.join()); return f; });
    await pruefe("R52", `[${K.n}] Passwort-Link im Büro: erst das neue Passwort, dann ${K.buero === "app" ? "das Büro" : "„Kein Zugang“"}; es gilt auch in der App`, async () => {
      await buero.goto("about:blank"); await buero.goto(basis + "buero.html" + W.link(K.id), { waitUntil: "load" });
      const f = await bueroZeigt(buero, "neuPasswort"); if (/access_token/.test(buero.url())) f.push("Schlüssel steht noch in der Adresse");
      await buero.fill("#npwNeu", "neu-Muster-1"); await buero.fill("#npwWdh", "neu-Muster-1"); await buero.click("#npwKnopf");
      f.push(...(await bueroZeigt(buero, K.buero)), ...(await appAnmelden(app2, mail, "neu-Muster-1")), ...(await appZeigt(app2, K.app)), ...(await liegt(app2, K.id, K.id))); return f;
    });
    await pruefe("R52", `[${K.n}] Zugang gesperrt: beide Seiten sagen es, beide Sitzungen weg`, async () => {
      W.profil(K.id).aktiv = false; await app2.reload();
      const f = await appZeigt(app2, "anmeldung"); if (!(await wartAuf(async () => /Zugang ist aktuell gesperrt/.test(await app2.textContent("#loErr"))))) f.push("App ohne Meldung");
      f.push(...(await liegt(app2, null, null)), ...(await bueroAnmelden(buero, mail, "neu-Muster-1")), ...(await bueroZeigt(buero, "Zugang gesperrt"))); await warte(buero, 1500);
      f.push(...(await bueroZeigt(buero, "Zugang gesperrt")), ...(await liegt(buero, null, null))); return f;
    });
    await pruefe("R5", `[R52 ${K.n}] keine JS-Fehler auf beiden Seiten`, () => W.js);
    await W.zu();
  }

  // Nutzungsbedingungen gelten für beide Seiten: einmal bestätigt, fragt die andere nicht noch einmal
  const bestaetigen = (p, [kasten, haken, knopf]) => p.evaluate(([k, h, b]) => { const e = document.querySelector(k); e.scrollTop = e.scrollHeight; e.dispatchEvent(new Event("scroll")); document.querySelector(h).click(); document.querySelector(b).click(); }, [kasten, haken, knopf]);
  const APP_AGB = ["#agbScrollBox", "#agbCheck", "#agbAcceptBtn"], BUERO_AGB = ["#agbText", "#agbHaken", "#agbKnopf"];
  for (const K of KONTEN.filter((x) => ["ad-1", "ad-2", "sa-1"].includes(x.id))) for (const zuerst of ["App", "Büro"]) {
    const W = await welt(), P = W.profil(K.id); P.agb_akzeptiert_version = null;
    const app = await W.oeffne("index.html"), buero = await W.oeffne("buero.html");
    await pruefe("R52", `[${K.n}] Nutzungsbedingungen ${zuerst === "App" ? "in der App" : "im Büro"} bestätigt: die andere Seite fragt nicht noch einmal`, async () => {
      const inApp = async (offen) => [...(await appAnmelden(app, P.email)), ...(offen ? await appZeigt(app, "agb") : []), ...(offen ? (await bestaetigen(app, APP_AGB), []) : []), ...(await appZeigt(app, K.app))];
      const inBuero = async (offen) => [...(await bueroAnmelden(buero, P.email)), ...(offen ? await bueroZeigt(buero, "agb") : []), ...(offen ? (await bestaetigen(buero, BUERO_AGB), []) : []), ...(await bueroZeigt(buero, "app"))];
      const f = zuerst === "App" ? [...(await inApp(true)), ...(await inBuero(false))] : [...(await inBuero(true)), ...(await inApp(false))];
      return W.agb === 1 && P.agb_akzeptiert_version === "1.0" ? f.concat(W.js) : [...f, `${W.agb} mal gespeichert, Version ${P.agb_akzeptiert_version}`];
    });
    await W.zu();
  }
  {
    // Alte Einladung: Der Link führt ein neues Büro-Konto in die App. Passwort dort, Nutzungsbedingungen erst im Büro.
    const W = await welt(), P = W.profil("agb-1"), app = await W.oeffne("index.html" + W.link("agb-1"));
    await pruefe("R52", "[Büro, alte Einladung] Passwort in der App festlegen, Hinweis-Seite, im Büro anmelden (kein Weg am Passwort vorbei), Nutzungsbedingungen dort, Büro offen", async () => {
      const f = await appZeigt(app, "hinweis"); await app.waitForSelector("#npwSave", { timeout: 8000 });
      const vorbei = await W.oeffne("buero.html"); f.push(...(await bueroZeigt(vorbei, "login")).map((x) => "ohne neues Passwort: " + x)); await vorbei.close();
      await app.fill("#npwNeu", "neu-Muster-2"); await app.fill("#npwWdh", "neu-Muster-2"); await app.click("#npwSave");
      if (!(await wartAuf(() => app.isVisible("#bhPasswort")))) f.push("Zeile „gespeichert“ fehlt");
      await app.click("#bhAdresse"); await app.waitForURL(/buero\.html$/);
      f.push(...(await bueroAnmelden(app, P.email, "neu-Muster-2")), ...(await bueroZeigt(app, "agb"))); await bestaetigen(app, BUERO_AGB);
      return [...f, ...(await bueroZeigt(app, "app")), ...(await liegt(app, null, "agb-1")), ...W.js];
    });
    await W.zu();
  }
  {
    // Fahrlehrer mit Büro-Aufgaben: eigenes Konto in der App, daneben das gemeinsame Büro-Konto. Früher warf eins das andere hinaus.
    const W = await welt(), app = await W.oeffne("index.html"), buero = await W.oeffne("buero.html");
    await pruefe("R52", "[Fahrlehrer mit Büro-Aufgaben] App mit eigenem Konto, Büro mit Büro-Konto: beide gleichzeitig, auch „alle Geräte“ trifft nur das eigene Konto", async () => {
      const f = [...(await appAnmelden(app, W.profil("fl-x").email)), ...(await appZeigt(app, "eigen")), ...(await bueroAnmelden(buero, W.profil("bu-1").email)), ...(await bueroZeigt(buero, "app")), ...(await liegt(app, "fl-x", "bu-1"))];
      await app.reload(); f.push(...(await appZeigt(app, "eigen")), ...(await appAbmelden(app, { alleGeraete: true })), ...(await liegt(app, null, "bu-1"))); await buero.reload();
      return [...f, ...(await bueroZeigt(buero, "app")), ...W.js];
    });
    await pruefe("R52", "[Rolle geändert] Büro wird Fahrlehrer: Büro „Kein Zugang“, App eigene Ansicht; Fahrlehrer wird Büro: App nur Hinweis, Büro offen", async () => {
      W.profil("bu-1").rolle = "fahrlehrer"; W.profil("fl-x").rolle = "buero"; await buero.reload();
      const f = [...(await bueroZeigt(buero, "Kein Zugang")), ...(await bueroAbmelden(buero)), ...(await appAnmelden(app, W.profil("bu-1").email)), ...(await appZeigt(app, "eigen")), ...(await appAbmelden(app)), ...(await appAnmelden(app, W.profil("fl-x").email)), ...(await appZeigt(app, "hinweis"))];
      return [...f, ...(await bueroAnmelden(buero, W.profil("fl-x").email)), ...(await bueroZeigt(buero, "app")), ...W.js];
    });
    await W.zu();
  }
}

await browser.close();
server.close();
console.log(`\nRollen-Test: ${okZahl} ok, ${fehlerZahl} Fehler`);
process.exit(fehlerZahl ? 1 : 0);
