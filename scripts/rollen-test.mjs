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
//   (8) W16 Büro und Fahrlehrer trennen (🗣 Serband 24.11.2026): Büro öffnet die App → buero.html (R20), Fahrlehrer öffnet buero.html → App (R13),
//       Leitung und Super-Admin wählen die Startseite nur in den Einstellungen (R6–R8, R21), kein Streifen und kein Umschalter mehr (R2),
//       keine Weiterleitungs-Schleife, Passwort-Link und Offline-Start ohne Weiterleitung (R22),
//       Startseite Büro mit eigenem Stand: erst alles oben, nie während einer Eingabe, auch nach dem neuen Passwort (R26)
//   (9) W17 (🗣 Serband 26.11.2026): Gesamtübersicht nur Leitung und Super-Admin; kommt das Büro nicht zur Büro-Seite,
//       sieht es nur einen Hinweis mit Knopf „Büro-Seite öffnen“, nie die Gesamtansicht (R27)
//       Teil 2 (25.11.2026): Büro nur noch auf der Büro-Seite (R20), dort kein Weg in die App; Leitung und Super-Admin
//       wählen die Startseite auf der Büro-Seite unter Einstellungen › Darstellung & Start (R23)
//  (10) W37 (🗣 Serband 30.11.2026: „Das ist versteckt … muss bitte sofort sichtbar sein“): Büro-Seite zeigt Super-Admin, Leitung und
//       Leitung fährt selbst immer den Knopf „Zur Fahrlehrer-/Fahrschul-Ansicht“ (360/412 hoch, quer, PC), das Büro (mit und ohne
//       Verwalten-Recht der PIN-Person) nie; ein Tipp merkt die Startseite des Geräts und wechselt; die App schickt nicht zurück,
//       auch nicht nach Ablauf der Schleifen-Sperre; App „Heute“ zeigt „Zur Büro-Seite“ (R37)
//  (11) S1 (🗣 Serband 25.12.2026, „Storniert“): gelaufene Stunde mit „Ja“ löschen (R12); Büro-Seite: „Storniert“ mit Wiederherstellen für
//       Büro, Leitung und Super-Admin, „Endgültig löschen“ nur für Leitung (auch die selbst fährt) und Super-Admin (R49)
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
// W16: Schalter in startseite.js – erst wenn auf der Büro-Seite nichts mehr fehlt, was das Büro in der App nutzt, hat es nur noch diese Seite (Teil 3)
const NUR_BUERO = /BUERO_NUR_BUEROSEITE\s*=\s*true/.test(await readFile(join(ROOT, "startseite.js"), "utf8"));
// wahl: Startseiten in den Einstellungen (erste = Vorgabe). zumBuero: die App leitet gleich zu buero.html weiter (W16).
// kurz: nur Start, Menü und Startseite prüfen (Sonderfälle). nurHoch: nur am Handy hoch.
const ROLLEN = [
  { n: "Fahrlehrer", prof: { rolle: "fahrlehrer" }, eigen: true, wahl: [] },
  { n: "Fahrlehrer ohne App", prof: { rolle: "fahrlehrer", ohne_app: true }, eigen: true, wahl: [], kurz: true, nurHoch: true },
  // K12/K17: Kennzeichen „fährt selbst“ bei einem Fahrlehrer (falsch gesetzt) gibt keine Leitungs-Rechte
  { n: "Fahrlehrer mit faehrt_selbst", prof: { rolle: "fahrlehrer", faehrt_selbst: true }, eigen: true, wahl: [] },
  { n: "Leitung", prof: { rolle: "fahrschule_admin" }, eigen: false, wahl: ["gesamt", "buero"] },
  { n: "Leitung fährt selbst", prof: { rolle: "fahrschule_admin", faehrt_selbst: true }, eigen: true, wahl: ["eigen", "gesamt", "buero"] },
  NUR_BUERO ? { n: "Büro", prof: { rolle: "buero" }, zumBuero: true } : { n: "Büro", prof: { rolle: "buero" }, eigen: false, wahl: [] },
  { n: "Super-Admin", prof: { rolle: "super_admin" }, eigen: true, wahl: ["eigen", "gesamt", "buero"] },
  // Super-Admin ohne Fahrschule: keine „Fahrschule“ als Startseite (die Schul-Wahl bleibt im Büro)
  { n: "Super-Admin ohne Fahrschule", prof: { rolle: "super_admin", fahrschule_id: null }, eigen: true, wahl: ["eigen", "buero"], kurz: true, nurHoch: true },
  // Unbekannte oder leere Rolle: nie weiterleiten, keine Wahl (W13: keine Schleifen)
  { n: "Unbekannte Rolle", prof: { rolle: "" }, eigen: true, wahl: [], kurz: true, nurHoch: true },
  // Gesperrter oder gelöschter Zugang (Fable 21.11.): kommt gar nicht erst hinein
  { n: "Gesperrt", prof: { rolle: "fahrlehrer", aktiv: false }, gesperrt: true },
  { n: "Gelöscht", prof: { rolle: "entfernt", aktiv: false }, gesperrt: true },
];
const GROESSEN = [{ n: "360", w: 360, h: 780 }, { n: "quer", w: 740, h: 360 }];

// Startet die App mit der Attrappe über den echten Anmeldeweg. behalte: gemerkte Startseite (Gerätespeicher) nicht löschen.
// vorher: Code, der vor afterLogin läuft (z. B. Passwort-Link offen). Leitet die App weiter, gibt das die Adresse zurück.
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

for (const R of ROLLEN) {
  for (const g of R.gesperrt || R.nurHoch || R.zumBuero ? GROESSEN.slice(0, 1) : GROESSEN) {
    const ctx = await browser.newContext({ viewport: { width: g.w, height: g.h }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
    const page = await ctx.newPage();
    const jsFehler = [];
    // Fehler zählen nur in der App; nach einer gewollten Weiterleitung lädt buero.html hier ohne Datenbank (W16)
    page.on("pageerror", (e) => { if (!aufBuero(page.url())) jsFehler.push(e.message); });
    let dialogZahl = 0; // K7: Löschen/Stornieren darf keinen Dialog öffnen
    page.on("dialog", (d) => { dialogZahl++; d.dismiss().catch(() => {}); });
    if (process.env.ROLLEN_DEBUG) page.on("console", (m) => { if (m.type() === "warning" || m.type() === "error") console.log("  konsole:", m.text().slice(0, 200)); });
    await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
    await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 });
    await warte(page, 600);
    const P = `[${R.n} ${g.n}]`;
    const url = await starteApp(page, R.prof);
    // W16: Das Büro arbeitet nur auf der Büro-Seite. Die App schickt es nach der Anmeldung gleich dorthin.
    if (R.zumBuero) {
      await pruefe("R20", `${P} App leitet nach der Anmeldung zur Büro-Seite weiter`, () => (aufBuero(url) ? null : "bleibt auf " + url));
      await pruefe("R5", `${P} keine JS-Fehler`, () => jsFehler);
      await ctx.close();
      continue;
    }
    await pruefe("R20", `${P} bleibt in der App (keine Weiterleitung)`, () => (aufBuero(url) ? "zur Büro-Seite weitergeleitet" : null));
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
    // W37: auf „Heute“ der eigenen Ansicht oben der Knopf „Zur Büro-Seite“, genau bei denen, die auch die Büro-Seite haben
    if (!R.zumBuero) {
      const hbSoll = !!(R.wahl && R.wahl.includes("buero") && R.wahl.includes("eigen"));
      await pruefe("R37", `${P} „Heute“: Knopf „Zur Büro-Seite“ ${hbSoll ? "sichtbar" : "nicht da"}`, () => page.evaluate((soll) => {
        if (_fsAgg) return soll ? "Gesamtansicht statt Heute" : null;
        routeDashboard();
        const b = document.getElementById("h2Buero");
        const r = b && b.getBoundingClientRect();
        const da = !!(r && r.height > 0);
        if (!soll) return da ? "Knopf sichtbar" : null;
        if (!da) return "Knopf fehlt";
        const f = [];
        if (r.height < 43.5) f.push("nur " + Math.round(r.height) + " px hoch");
        if (r.left < 0 || r.right > innerWidth + 0.5) f.push("ragt über den Rand");
        if (r.top > innerHeight) f.push("erst nach Scrollen sichtbar");
        if (!/Zur Büro-Seite/.test(b.textContent)) f.push("Text: " + b.textContent);
        return f;
      }, hbSoll));
    }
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

    // K12/K17/K13 (Werkstatt 12): Gesamtübersicht und Büro-Seite nur für Büro, Leitung, Super-Admin; Abmelden unter „Mehr“
    const darfGesamt = ["fahrschule_admin", "super_admin"].includes(R.prof.rolle); // W17: Büro nie (nur Büro-Seite)
    const gesamtWeg = !R.eigen || R.wahl.includes("gesamt"); // W16: Weg in die Gesamtübersicht = Startseite in den Einstellungen
    const sichtbar = (sel) => page.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => !e.closest("#loginOverlay") && getComputedStyle(e).display !== "none" && !e.closest("[hidden]")).length, sel);
    const GESAMT_SEL = '#drawer [data-nav="__fstoggle"], #drawer [data-nav="fs_dash"], #drawer [data-nav="fs_exit"], #saStreifen:not([hidden])';
    const BUERO_SEL = '#drawer a[href="buero.html"], a.fs-buero-link, #fsBueroLink';
    await maskeWeg();
    await pruefe("R15", `${P} Weg in die Gesamtübersicht ${gesamtWeg ? "da (Startseite)" : darfGesamt ? "–" : "nicht da"}`, async () => {
      const n = await sichtbar(GESAMT_SEL);
      const menueText = await page.evaluate(() => (document.querySelector(".drawer-nav") || {}).textContent || "");
      const f = [];
      if (gesamtWeg && !sw.agg && !sw.werte.includes("gesamt")) f.push("kein Weg in die Gesamtübersicht");
      if (!darfGesamt && (n || /Übersicht|Büro/.test(menueText))) f.push("Fahrlehrer sieht Gesamtübersicht/Büro im Menü: " + menueText.replace(/\s+/g, " ").slice(0, 120));
      return f;
    });
    if (R.kurz) {
      await pruefe("R5", `${P} keine JS-Fehler`, () => jsFehler);
      await ctx.close();
      continue;
    }
    await pruefe("R16", `${P} Knopf „Büro“ (Büro-Seite) ${darfGesamt ? "erreichbar" : "nirgends"}`, async () => {
      const f = [];
      if (!darfGesamt) {
        if (await sichtbar(BUERO_SEL)) f.push("Büro-Knopf sichtbar");
        const r = await page.evaluate(async () => { const a = await _fsEnterAggMode("fs-muster"); try { await _fsZurBueroSeite(null); } catch (e) {} return { a, agg: !!_fsAgg, href: location.pathname }; });
        if (r.a !== false || r.agg) f.push("Gesamtansicht per Funktion geöffnet");
        if (/buero\.html/.test(r.href)) f.push("Büro-Seite per Funktion geöffnet");
        if (await sichtbar(BUERO_SEL)) f.push("Büro-Knopf nach Versuch sichtbar");
      } else {
        await page.evaluate(async () => { if (!_fsAgg) await _fsEnterAggMode((_authProfile && _authProfile.fahrschule_id) || "fs-muster"); }); await warte(page, 600);
        const d = await page.evaluate(() => { openDrawer(); const n = document.querySelectorAll('#drawer a[href="buero.html"]').length; closeDrawer(); return { n, dash: !!document.getElementById("fsBueroLink") }; });
        if (!d.n) f.push("Büro-Seite am PC fehlt im Menü");
        if (!d.dash) f.push("„Zur Büro-Seite“ fehlt auf der Übersicht");
        await page.evaluate(async () => { if (_hatAdminUmschalter() && _fsAgg) await _fsExitAggMode(); }); await warte(page, 500);
      }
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
      await page.evaluate(() => { try { routeDashboard(); } catch (e) {} }); await warte(page, 200);
    }
    // W16: Leitung, die selbst fährt, und Super-Admin wechseln über die Startseite in den Einstellungen (statt Streifen und Menü)
    if (R.wahl.includes("eigen") && R.wahl.includes("gesamt")) {
      await maskeWeg();
      // Abbruch (z. B. ungespeicherte Eingabe, „Seite verlassen?“ verneint) → die alte Startseite bleibt, keine Weiterleitung
      await page.evaluate(() => { try { closeSheet(); } catch (e) {} routeSettings(); window.__svo = window._seiteVerlassenOk; window._seiteVerlassenOk = () => false; }); await warte(page, 300);
      await page.click('#ksStartKasten [data-ks-start="buero"]', { timeout: 5000 }).catch(() => {}); await warte(page, 700);
      await pruefe("R24", `${P} Wechsel abgebrochen → alte Startseite bleibt, keine Weiterleitung`, () => page.evaluate(() => {
        const f = [];
        if (/buero\.html/.test(location.pathname)) f.push("doch weitergeleitet");
        if (KS_START.lesen(_authProfile) !== "eigen") f.push("gemerkt: " + KS_START.lesen(_authProfile));
        const an = [...document.querySelectorAll('#ksStartKasten [aria-pressed="true"]')].map((b) => b.dataset.ksStart).join();
        if (an !== "eigen") f.push("markiert: " + an);
        window._seiteVerlassenOk = window.__svo;
        return f;
      }));
      // R25 (Daten-Prüfer): Schüler anlegen und sofort „Büro-Seite“ wählen → der Schüler ist oben, bevor die Seite wechselt
      if (g.n === "360") {
        await maskeWeg();
        await page.evaluate(() => { try { closeSheet(); } catch (e) {} routeSchuelerForm(null); }); await warte(page, 400);
        await page.fill("#f_name", "Bruecke Muster");
        await page.evaluate(() => { window.__schreib = []; });
        await page.click("#saveBtn"); await warte(page, 150);
        await page.evaluate(() => { try { closeSheet(); } catch (e) {} window.__gehe = null; window.__geheAlt = KS_START.gehe;
          KS_START.gehe = (n) => { window.__gehe = { n, schueler: window.__schreib.some((x) => x.tab === "schueler" && x.art === "upsert" && JSON.stringify(x.werte).includes("Bruecke Muster")) }; };
          routeSettings(); });
        await warte(page, 200);
        await page.click('#ksStartKasten [data-ks-start="buero"]', { timeout: 5000 }).catch(() => {});
        await page.waitForFunction(() => window.__gehe, null, { timeout: 12000 }).catch(() => {});
        await pruefe("R25", `${P} neuer Schüler, sofort „Büro-Seite“: erst hochgeladen, dann gewechselt`, () => page.evaluate(() => {
          const g = window.__gehe; KS_START.gehe = window.__geheAlt; KS_START.setzen(_authProfile, "eigen");
          return !g ? "nicht gewechselt" : g.n !== "buero" ? "Ziel " + g.n : g.schueler ? null : "Schüler beim Wechsel noch nicht auf dem Server";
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
    // W16: Die Startseite bleibt nach einem Neustart (je Gerät und Konto); ein Wert, der nicht zur Rolle passt, gilt nicht
    if (R.wahl.length > 1 && g.n === "360") {
      const faelle = R.wahl.slice(1).concat(R.eigen ? [] : ["eigen"]).sort((x, y) => (x === "buero") - (y === "buero"));
      for (const w of faelle) {
        await page.evaluate((w) => { localStorage.setItem("kompass-startseite", JSON.stringify({ "u-ich": w })); sessionStorage.clear(); }, w);
        await page.reload({ waitUntil: "load" }); await warte(page, 600);
        const u = await starteApp(page, R.prof, { behalte: true });
        const erwartet = R.wahl.includes(w) ? w : R.wahl[0];
        const ist = aufBuero(u) ? "buero" : await page.evaluate(() => (_fsAgg ? "gesamt" : "eigen"));
        await pruefe("R21", `${P} Startseite „${w}“ gemerkt → nach Neustart ${erwartet === "buero" ? "Büro-Seite" : erwartet === "gesamt" ? "Gesamtansicht" : "eigene Ansicht"}`, () => (ist === erwartet ? null : "ist " + ist));
      }
    }
    await pruefe("R5", `${P} keine JS-Fehler`, () => jsFehler);
    await ctx.close();
  }
}

// R22 (W16): keine Weiterleitungs-Schleife, Passwort-Link, Offline-Start
{
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await ctx.newPage();
  const jsFehler = [];
  page.on("pageerror", (e) => { if (!aufBuero(page.url())) jsFehler.push(e.message); });
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  const neu = async () => { await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 }); await warte(page, 600); };
  // Leitung mit der Startseite „Büro-Seite“ (dieselbe Weiterleitung wie später für die Rolle Büro)
  const LEITUNG = { rolle: "fahrschule_admin" };
  const merkeBuero = () => page.evaluate(() => localStorage.setItem("kompass-startseite", JSON.stringify({ "u-ich": "buero" })));
  // a) Die Büro-Seite hat in diesem Tab eben erst hierher geschickt → die App leitet nicht zurück (wie früher: Gesamtansicht)
  await neu();
  await merkeBuero();
  await page.evaluate(() => sessionStorage.setItem("kompass-weiterleitung", JSON.stringify({ nach: "app", t: Date.now() })));
  let u = await starteApp(page, LEITUNG, { behalte: true });
  await pruefe("R22", "[Leitung, Startseite Büro] eben von der Büro-Seite gekommen → keine Schleife, App zeigt die Gesamtansicht", async () => (aufBuero(u) ? "wieder weitergeleitet" : (await page.evaluate(() => !!_fsAgg)) ? null : "keine Gesamtansicht"));
  // b) Passwort-Link offen → erst das neue Passwort, dann zur Büro-Seite
  await neu();
  await merkeBuero();
  await page.evaluate(() => sessionStorage.clear());
  u = await starteApp(page, LEITUNG, { behalte: true, vorher: "_startWeiterWartet = true;" });
  await pruefe("R22", "[Leitung, Startseite Büro] Passwort-Link offen → bleibt, bis das neue Passwort gespeichert ist", () => (aufBuero(u) ? "zu früh weitergeleitet" : null));
  if (!aufBuero(u)) {
    await page.evaluate(() => { try { closeSheet(); } catch (e) {} _openNeuesPasswortSheet(); }); await warte(page, 400);
    await page.fill("#npwNeu", "Muster-1234"); await page.fill("#npwWdh", "Muster-1234");
    await page.click("#npwSave");
    const weiter = await page.waitForURL(/buero\.html/, { timeout: 8000 }).then(() => true).catch(() => false);
    await pruefe("R22", "[Leitung, Startseite Büro] nach dem neuen Passwort → Büro-Seite", () => (weiter ? null : "bleibt auf " + page.url()));
  }
  // d) Bedienungs-Prüfer: nach dem Sprung zur Büro-Seite führt „Zurück“ in die App, und die darf nicht wieder wegschicken
  await neu();
  await merkeBuero();
  await page.evaluate(() => { sessionStorage.clear(); history.pushState({ w16: 1 }, ""); }); // ein Eintrag davor wie in der echten App
  u = await starteApp(page, LEITUNG, { behalte: true });
  if (aufBuero(u)) {
    await page.goBack({ waitUntil: "load" }).catch(() => {}); await warte(page, 500);
    const art = await page.evaluate(() => { try { return performance.getEntriesByType("navigation")[0].type; } catch (e) { return "?"; } }).catch(() => "?");
    // Neu geladen (kein Zwischenspeicher des Browsers): die App meldet sich an wie beim echten Start
    const u2 = art === "back_forward" && !aufBuero(page.url()) ? await starteApp(page, LEITUNG, { behalte: true }) : page.url();
    await warte(page, 600);
    await pruefe("R22", "[Leitung, Startseite Büro] Zurück von der Büro-Seite → bleibt in der App (keine Schleife)", () => (!aufBuero(u2) && !aufBuero(page.url()) ? null : "wieder zur Büro-Seite (" + art + ")"));
  } else await pruefe("R22", "[Leitung, Startseite Büro] Weiterleitung für den Zurück-Test", () => "nicht weitergeleitet: " + u);
  // e) W17 (🗣 Serband 26.11.2026: Gesamtübersicht nur Leitung und Super-Admin): Das Büro kommt nicht weiter
  //    (eben von der Büro-Seite gekommen oder Passwort-Link offen) → keine Gesamtansicht, nur Hinweis mit Knopf
  const BUERO = { rolle: "buero" };
  for (const [fall, vorher] of [["eben von der Büro-Seite gekommen", ""], ["Passwort-Link offen", "_startWeiterWartet = true;"]]) {
    await neu();
    await page.evaluate((f) => { sessionStorage.clear(); if (f) sessionStorage.setItem("kompass-weiterleitung", JSON.stringify({ nach: "app", t: Date.now() })); }, !vorher);
    u = await starteApp(page, BUERO, { behalte: true, vorher });
    await pruefe("R27", `[Büro, ${fall}] keine Gesamtansicht, Hinweis mit Knopf „Büro-Seite öffnen“`, async () => {
      if (aufBuero(u)) return "weitergeleitet (Fall nicht nachgestellt)";
      const r = await page.evaluate(async () => {
        const h = document.getElementById("bueroHinweis"), a = document.getElementById("bhOeffnen");
        const ra = a && a.getBoundingClientRect(), rb = (document.getElementById("bhAbmelden") || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect();
        const versuch = await _fsEnterAggMode("fs-muster");
        return { agg: !!_fsAgg, versuch, sichtbar: !!h && getComputedStyle(h).display !== "none", href: a && a.getAttribute("href"), hA: ra ? ra.height : 0, hB: rb.height,
          breit: document.documentElement.scrollWidth <= innerWidth + 1, text: (h || {}).textContent || "" };
      });
      const f = [];
      if (r.agg || r.versuch !== false) f.push("Gesamtansicht offen");
      if (!r.sichtbar) f.push("kein Hinweis");
      if (r.href !== "buero.html") f.push("Knopf führt zu " + r.href);
      if (r.hA < 43.5 || r.hB < 43.5) f.push(`Knöpfe zu klein (${Math.round(r.hA)}/${Math.round(r.hB)} px)`);
      if (!r.breit) f.push("seitlich verschiebbar");
      if (!/Büro-Seite öffnen/.test(r.text)) f.push("Knopftext fehlt");
      return f;
    });
    // W20: _bleibtText (Hinweis „Du bleibst hier, weil du gerade etwas eingibst“): Büro bekommt den Büro-Zweig, alle anderen den Einstellungs-Zweig
    await pruefe("R28", `[Büro, ${fall}] Text „Du bleibst …“: Büro → „App neu öffnen“ (keine Einstellung), Leitung → „Einstellungen › Startseite“`, () => page.evaluate(() => {
      const f = [], alt = _authProfile, b = _bleibtText();
      if (!_authProfile || _authProfile.rolle !== "buero") f.push("Rolle ist nicht Büro: " + (_authProfile && _authProfile.rolle));
      if (!/App neu öffnen/.test(b) || !/Büro-Seite/.test(b)) f.push("Büro-Text: " + b);
      if (/Einstellungen/.test(b)) f.push("Büro-Text nennt Einstellungen (hat das Büro nicht): " + b);
      try { _authProfile = Object.assign({}, alt, { rolle: "fahrschule_admin" }); const l = _bleibtText(); if (!/Einstellungen › Startseite/.test(l)) f.push("Leitung-Text: " + l); }
      finally { _authProfile = alt; }
      return f;
    }));
    if (vorher && !aufBuero(u)) {
      // Das Fenster fürs neue Passwort liegt über dem Hinweis; danach geht es zur Büro-Seite
      await page.evaluate(() => { try { closeSheet(); } catch (e) {} _openNeuesPasswortSheet(); }); await warte(page, 500);
      const oben = await page.evaluate(() => { const b = document.getElementById("npwSave"); if (!b) return "kein Fenster"; const r = b.getBoundingClientRect();
        const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e && b.contains(e) ? null : "Knopf „Speichern“ verdeckt"; });
      await pruefe("R27", "[Büro, Passwort-Link offen] Fenster fürs neue Passwort liegt über dem Hinweis", () => oben);
      if (!oben) {
        await page.fill("#npwNeu", "Muster-1234"); await page.fill("#npwWdh", "Muster-1234"); await page.click("#npwSave");
        const weiter = await page.waitForURL(/buero\.html/, { timeout: 8000 }).then(() => true).catch(() => false);
        await pruefe("R27", "[Büro, Passwort-Link offen] nach dem neuen Passwort → Büro-Seite", () => (weiter ? null : "bleibt auf " + page.url()));
      }
    }
  }
  // c) Offline-Start der PWA: die Rolle ist unbekannt → nie weiterleiten
  await neu();
  const off = await page.evaluate(async () => {
    localStorage.clear();
    localStorage.setItem("sb-oectrvkjunntzsggyhxv-auth-token", JSON.stringify({ refresh_token: "x", user: { id: "u-off", email: "off@example.org" } }));
    localStorage.setItem(OWNER_KEY, "u-off");
    localStorage.setItem("kompass-profil-cache", JSON.stringify({ id: "u-off", rolle: "buero", aktiv: true }));
    window._bioVerifyOnUnlock = async () => true;
    const ok = await _tryOfflineSession();
    return { ok, ziel: _startZiel() };
  });
  await warte(page, 800);
  await pruefe("R22", "[Büro im Zwischenspeicher] Offline-Start: Rolle unbekannt → keine Weiterleitung", () => (off.ok && off.ziel === null && !aufBuero(page.url()) ? null : JSON.stringify(off) + " " + page.url()));
  await pruefe("R5", "[R22] keine JS-Fehler", () => jsFehler);
  await ctx.close();
}

// R26 (W16, Richter): Startseite „Büro-Seite“ mit eigenem Stand (Leitung, die selbst fährt). Erst alles hochladen
// (auch die Fragebogen-Kopie), nie wegschicken, während jemand etwas eingibt; nach dem neuen Passwort derselbe Weg.
{
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await ctx.newPage();
  const jsFehler = [];
  page.on("pageerror", (e) => { if (!aufBuero(page.url())) jsFehler.push(e.message); });
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  const FAEHRT = { rolle: "fahrschule_admin", faehrt_selbst: true };
  // Vor dem Anmelden: Startseite merken, Weiterleitung nur aufzeichnen (die Seite bleibt zum Nachsehen), Hinweise mitschreiben.
  // pushMs: eigener Stand kommt langsam an. bogen: Fragebogen-Kopie langsam (ms) oder ohne Netz ("netz").
  const lauf = async ({ pushMs = 0, bogen = 0, tippen = false, pw = false } = {}) => {
    await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 }); await warte(page, 600);
    await page.evaluate(() => { sessionStorage.clear(); localStorage.setItem("kompass-startseite", JSON.stringify({ "u-ich": "buero" })); });
    const vorher = `
      window.__toasts = []; const t0 = toast; toast = (m, ...a) => { window.__toasts.push(String(m)); return t0(m, ...a); };
      window.__push = 0; const p0 = pushToCloud; pushToCloud = (...a) => { window.__push++; return new Promise((r) => setTimeout(() => r(p0(...a)), ${pushMs})); };
      window.__weiter = null; KS_START.weiter = (n) => { window.__weiter = { n, push: window.__push, privat: window.__schreib.some((x) => x.tab === "schueler_privat" && x.art === "upsert") }; return true; };
      DB.students.push({ id: "s-bogen-1", name: "Bogen Muster", bogen: { a: 1 } });
      const s = getSupa(), f0 = s.from;
      s.from = (tab) => { const q = f0(tab); if (tab !== "schueler_privat" || !${JSON.stringify(bogen)}) return q;
        return new Proxy(q, { get: (t, k) => k !== "upsert" ? t[k] : (w, o) => ({ then: (ok, no) => new Promise((r) => setTimeout(r, ${typeof bogen === "number" ? bogen : 300}))
          .then(() => ${JSON.stringify(bogen)} === "netz" ? { data: null, error: { message: "Failed to fetch" } } : q.upsert(w, o)).then(ok, no) }) }); };
      ${pw ? "_startWeiterWartet = true;" : ""}
      ${tippen ? `setTimeout(() => { try { closeSheet(); } catch (e) {} routeSchuelerForm(null);
        setTimeout(() => { const f = document.getElementById("f_name"); if (f) { f.focus(); f.value = "Tipp Muster"; f.dispatchEvent(new Event("input", { bubbles: true })); } }, 150); }, 300);` : ""}`;
    await starteApp(page, FAEHRT, { behalte: true, vorher });
    await warte(page, 600);
    return page.evaluate(() => ({ weiter: window.__weiter, toasts: window.__toasts, name: (document.getElementById("f_name") || {}).value || "", geaendert: _seiteGeaendert }));
  };
  let r = await lauf({ pushMs: 300 });
  await pruefe("R26", "[Leitung fährt selbst, Startseite Büro] Start ohne Eingabe → eigener Stand oben, dann Büro-Seite", () => (r.weiter && r.weiter.n === "buero" && r.weiter.push >= 1 ? null : JSON.stringify(r)));
  r = await lauf({ pushMs: 1500, tippen: true });
  await pruefe("R26", "[Leitung fährt selbst, Startseite Büro] während des Sicherns etwas eingetippt → bleibt in der App, Eingabe da, Hinweis", () => {
    const f = [];
    if (r.weiter) f.push("doch weggeschickt");
    if (r.name !== "Tipp Muster" || !r.geaendert) f.push("Eingabe weg: " + JSON.stringify(r.name));
    if (!r.toasts.some((t) => /weil du gerade etwas eingibst/.test(t))) f.push("kein Hinweis: " + r.toasts.join(" | "));
    return f;
  });
  r = await lauf({ bogen: 1500 });
  await pruefe("R26", "[Leitung fährt selbst, Startseite Büro] Fragebogen-Kopie langsam → erst nach ihr zur Büro-Seite", () => (r.weiter && r.weiter.privat ? null : JSON.stringify(r)));
  r = await lauf({ bogen: "netz" });
  await pruefe("R26", "[Leitung fährt selbst, Startseite Büro] Fragebogen-Kopie ohne Netz → bleibt in der App mit Hinweis", () => (!r.weiter && r.toasts.some((t) => /Nicht alles gesichert/.test(t)) ? null : JSON.stringify(r)));
  r = await lauf({ pw: true });
  await pruefe("R26", "[Leitung fährt selbst, Startseite Büro] Passwort-Link offen → noch nicht weg", () => (r.weiter ? "zu früh weggeschickt" : null));
  await page.evaluate(() => { try { closeSheet(); } catch (e) {} _openNeuesPasswortSheet(); window.__push = 0; }); await warte(page, 400);
  await page.fill("#npwNeu", "Muster-1234"); await page.fill("#npwWdh", "Muster-1234");
  await page.click("#npwSave");
  await page.waitForFunction(() => window.__weiter, null, { timeout: 12000 }).catch(() => {});
  const nachPw = await page.evaluate(() => window.__weiter);
  await pruefe("R26", "[Leitung fährt selbst, Startseite Büro] nach dem neuen Passwort: erst gesichert, dann Büro-Seite", () => (nachPw && nachPw.n === "buero" && nachPw.push >= 1 ? null : JSON.stringify(nachPw)));
  await pruefe("R5", "[R26] keine JS-Fehler", () => jsFehler);
  await ctx.close();
}

// R37 (W37): Wechsel hin und zurück ohne Schleife
{
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
  const page = await ctx.newPage();
  const jsFehler = [];
  page.on("pageerror", (e) => { if (!aufBuero(page.url())) jsFehler.push(e.message); });
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
  await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
  const neu = async () => { await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 }); await warte(page, 600); };
  const SA = { rolle: "super_admin" };
  // a) Von der Büro-Seite per Knopf gekommen (Startseite jetzt „eigen“), die Schleifen-Sperre ist schon abgelaufen (Neuladen nach 30 s)
  await neu();
  await page.evaluate(() => { localStorage.setItem("kompass-startseite", JSON.stringify({ "u-ich": "eigen" }));
    sessionStorage.setItem("kompass-weiterleitung", JSON.stringify({ nach: "app", t: Date.now() - 30000 }));
    sessionStorage.setItem("kompass-start-hinweis", JSON.stringify({ t: Date.now(), id: "u-ich", text: "Startseite auf diesem Gerät: Fahrlehrer-Ansicht." })); });
  let u = await starteApp(page, SA, { behalte: true });
  await warte(page, 900);
  await pruefe("R37", "[Super-Admin, per Knopf von der Büro-Seite] bleibt in der App, auch nach Ablauf der Schleifen-Sperre", async () => (aufBuero(u) || aufBuero(page.url()) ? "wieder zur Büro-Seite" : (await page.evaluate(() => !_fsAgg)) ? null : "nicht die Fahrlehrer-Ansicht"));
  await pruefe("R37", "[Super-Admin] Hinweis „Startseite auf diesem Gerät: Fahrlehrer-Ansicht“ erscheint einmal", () => page.evaluate(() => {
    const t = document.getElementById("toast").textContent; const rest = sessionStorage.getItem("kompass-start-hinweis");
    return /Startseite auf diesem Gerät: Fahrlehrer-Ansicht/.test(t) && !rest ? null : "Toast: " + t + " · Merker: " + rest; }));
  // b) Zurück zur Büro-Seite mit einem Tipp auf „Heute“: erst gesichert, dann buero.html; die Startseite des Geräts bleibt die App
  await page.evaluate(() => { _navStack.length = 0; routeDashboard(); });
  await page.click("#h2Buero", { timeout: 4000 }).catch(() => {});
  const weg = await page.waitForURL(/buero\.html/, { timeout: 12000 }).then(() => true).catch(() => false);
  const st = await page.evaluate(() => ({ ks: JSON.parse(localStorage.getItem("kompass-startseite") || "{}")["u-ich"], w: JSON.parse(sessionStorage.getItem("kompass-weiterleitung") || "null") })).catch(() => ({}));
  await pruefe("R37", "[Super-Admin] „Zur Büro-Seite“ → Büro-Seite, Startseite bleibt „eigen“", () => (weg && st.ks === "eigen" && st.w && st.w.nach === "buero" ? null : `weg: ${weg}, ${JSON.stringify(st)}`));
  // c) Ein Fahrlehrer bekommt den Hinweis-Merker nie zu sehen und hat keinen Knopf (KS_START.appZiel)
  await neu();
  const z = await page.evaluate(() => ["fahrlehrer", "buero", "fahrschule_admin", "super_admin"].map((r) => KS_START.appZiel({ id: "x", rolle: r, aktiv: true, fahrschule_id: "f", faehrt_selbst: false }))
    .concat([KS_START.appZiel({ id: "y", rolle: "fahrschule_admin", faehrt_selbst: true, aktiv: true, fahrschule_id: null }), KS_START.appZiel({ id: "z", rolle: "super_admin", aktiv: true, fahrschule_id: null })]));
  await pruefe("R37", "appZiel: Fahrlehrer –, Büro –, Leitung Fahrschul-Ansicht, Super-Admin Fahrlehrer-Ansicht; Leitung ohne Fahrschule –, Super-Admin ohne Fahrschule Fahrlehrer-Ansicht", () => (z.join() === ",,gesamt,eigen,,eigen" ? null : JSON.stringify(z)));
  const behalten = await page.evaluate(() => { const p = { id: "sa-g", rolle: "super_admin", aktiv: true, fahrschule_id: "f" };
    localStorage.setItem("kompass-startseite", JSON.stringify({ "sa-g": "gesamt" })); const a = KS_START.appZiel(p);
    localStorage.setItem("kompass-startseite", JSON.stringify({ "sa-g": "buero" })); return a + "," + KS_START.appZiel(p); });
  await pruefe("R37", "Super-Admin mit Startseite „Fahrschule“ behält sie (Knopf „Zur Fahrschul-Ansicht“), mit „Büro-Seite“ → Fahrlehrer-Ansicht", () => (behalten === "gesamt,eigen" ? null : behalten));
  const fremd = await page.evaluate(() => { sessionStorage.setItem("kompass-start-hinweis", JSON.stringify({ t: Date.now(), id: "anderes-konto", text: "x" })); return KS_START.hinweisNehmen({ id: "u-ich" }); });
  await pruefe("R37", "Hinweis eines anderen Kontos wird nicht gezeigt", () => (fremd === null ? null : "gezeigt: " + fremd));
  await pruefe("R5", "[R37] keine JS-Fehler", () => jsFehler);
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
  // W16: wahl = Startseiten unter Einstellungen › Darstellung & Start; Fahrlehrer werden gleich zur App geschickt, außer die App hat sie eben erst hergeschickt (schleife)
  // W37: zurApp = Text des Knopfs „Zur …-Ansicht“ (leer = kein Knopf); person = PIN-Person des Büros (mit/ohne Verwalten-Recht)
  const BUERO_ROLLEN = [{ n: "Büro", id: "bu-1", knoepfe: true, wahl: [], zurApp: "" }, { n: "Büro, PIN-Person mit Verwalten-Recht", id: "bu-1", knoepfe: true, wahl: [], zurApp: "", person: ["Mia Muster", "5917"], nurKnopf: true },
    { n: "Leitung", id: "ad-1", knoepfe: true, wahl: ["gesamt", "buero"], zurApp: "Zur Fahrschul-Ansicht" }, { n: "Super-Admin", id: "sa-1", knoepfe: true, wahl: ["eigen", "gesamt", "buero"], zurApp: "Zur Fahrlehrer-Ansicht" },
    { n: "Leitung fährt selbst", id: "ad-2", knoepfe: true, wahl: ["eigen", "gesamt", "buero"], zurApp: "Zur Fahrlehrer-Ansicht", nurKnopf: true },
    { n: "Fahrlehrer", id: "fl-x", knoepfe: false }, { n: "Fahrlehrer ohne App", id: "fl-4", knoepfe: false }, { n: "Fahrlehrer, eben von der App geschickt", id: "fl-x", knoepfe: false, schleife: true }];
  async function oeffne(B, { altStart = null } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const page = await ctx.newPage();
    const konsole = [];
    page.on("pageerror", (e) => konsole.push(String(e)));
    // W37 (Richter B1): alter Zwischenspeicher – neue buero.js mit alter startseite.js (ohne appZiel/zurApp)
    if (altStart) await page.route("**/startseite.js", (r) => r.fulfill({ contentType: "text/javascript", body: altStart }));
    await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
    const daten = bauDaten(new Date().toISOString().slice(0, 10));
    await page.addInitScript(([d, ses, schleife]) => {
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
      if (schleife) try { sessionStorage.setItem("kompass-weiterleitung", JSON.stringify({ nach: "buero", t: Date.now() })); } catch (e) {}
      d.tabellen.profiles.push({ id: "ad-2", name: "Leitung Fährt Muster", email: "ad-2@example.org", rolle: "fahrschule_admin", faehrt_selbst: true, fahrschule_id: d.tabellen.fahrschulen[0].id, aktiv: true, agb_akzeptiert_version: "1.0" });
    }, [daten, { user: { id: B.id, email: B.id + "@example.org" } }, !!B.schleife]);
    // Was die Büro-Seite der App mitgibt, wird festgehalten, sobald die App aufgeht. Danach startet sie auf einem frischen Gerät einmal neu
    // (erste Anmeldung) und verbraucht den Hinweis: ein Lesen danach träfe zufällig vor oder mitten in diesen Neustart.
    await page.addInitScript((id) => { if (!/index\.html/.test(location.pathname) || sessionStorage.getItem("test-ankunft")) return; const j = (s, k) => JSON.parse(s.getItem(k) || "null");
      sessionStorage.setItem("test-ankunft", JSON.stringify({ ks: (j(localStorage, "kompass-startseite") || {})[id] || null, w: j(sessionStorage, "kompass-weiterleitung"), h: j(sessionStorage, "kompass-start-hinweis") })); }, B.id);
    await page.goto(bBasis + "buero.html#schueler");
    await warte(page, 700);
    return { ctx, page, konsole };
  }
  async function ankunft(page) {
    for (let i = 0; i < 20; i++) { try { return await page.evaluate(() => JSON.parse(sessionStorage.getItem("test-ankunft") || "{}")); } catch (e) { if (!/context was destroyed|navigation/i.test(e.message)) throw e; await warte(page, 150); } }
    return {};
  }
  async function pinWahl(page, B) {
    const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1200 }).catch(() => null);
    const [pName, pPin] = B.person || ["Paula Muster", "7352"];
    if (frage) { await page.click(`#werListe button:has-text("${pName}")`); await page.keyboard.type(pPin, { delay: 20 }); await warte(page, 500); }
  }
  for (const B of BUERO_ROLLEN) {
    const { ctx, page, konsole } = await oeffne(B);
    if (!B.knoepfe) {
      const weg = await page.waitForURL(/index\.html/, { timeout: 4000 }).then(() => true).catch(() => false);
      if (B.schleife) await pruefe("R13", `[${B.n}] Büro-Seite: keine Schleife, Hinweis „Nur für das Büro“ bleibt`, async () => (weg ? "wieder zur App geschickt" : /Nur für das Büro/.test(await page.textContent("#hinweisTitel").catch(() => "")) ? null : "kein Hinweis"));
      else await pruefe("R13", `[${B.n}] Büro-Seite leitet sofort zur App weiter`, () => (weg ? null : "bleibt auf " + page.url()));
      await ctx.close();
      continue;
    }
    await pinWahl(page, B);
    // T5 Rechtstexte (Entwürfe): Büro › Einstellungen › Rechtliches nur für den Super-Admin
    await pruefe("R45", `[${B.n}] Büro › Einstellungen › Rechtliches: ${B.id === "sa-1" ? "sichtbar" : "nicht sichtbar"}`, async () => {
      const hash0 = await page.evaluate(() => location.hash);
      await page.evaluate(() => { location.hash = "#einstellungen?thema=rechtliches"; }); await warte(page, 900);
      const da = await page.evaluate(() => [...document.querySelectorAll('#ansicht a[href="datenschutz.html"], #ansicht a[href="impressum.html"]')].filter((e) => e.getClientRects().length > 0).length);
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
    // W37: Knopf „Zur Fahrlehrer-Ansicht“ ohne Menü sichtbar, am PC und am Handy (360/412 hoch, quer)
    const knopfMass = () => page.evaluate(() => { const b = document.getElementById("zurApp"); const r = b && b.getBoundingClientRect();
      return r && r.height > 0 && getComputedStyle(b).display !== "none" ? { h: r.height, l: r.left, r: r.right, t: r.top, b: r.bottom, w: innerWidth, vh: innerHeight, text: document.getElementById("zurAppText").textContent.trim() } : null; });
    for (const [gw, gh] of [[1366, 860], [360, 740], [412, 915], [740, 360]]) {
      await page.setViewportSize({ width: gw, height: gh }); await warte(page, 200);
      const m = await knopfMass();
      await pruefe("R37", `[${B.n} ${gw}×${gh}] Büro-Seite: Knopf zur App ${B.zurApp ? "„" + B.zurApp + "“ sofort sichtbar" : "nicht da"}`, () => {
        if (!B.zurApp) return m ? "Knopf sichtbar: " + m.text : null;
        if (!m) return "Knopf fehlt";
        const f = [];
        if (m.text !== B.zurApp) f.push("Text: " + m.text);
        if (m.h < 43.5) f.push("nur " + Math.round(m.h) + " px hoch");
        if (m.l < 0 || m.r > m.w + 0.5) f.push("ragt über den Rand");
        if (m.b > m.vh) f.push("erst nach Scrollen sichtbar");
        return f;
      });
    }
    await page.setViewportSize({ width: 1366, height: 860 }); await warte(page, 200);
    if (B.nurKnopf) { await pruefe("R5", `[${B.n}] Büro-Seite (W37) keine JS-Fehler`, () => konsole); await ctx.close(); continue; }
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
    // W16 Teil 2: Leitung und Super-Admin wählen die Startseite unter Einstellungen › Darstellung & Start (🗣 Serband: nur in den
    // Einstellungen), ohne Link zur App in der Leiste. Das Büro hat dort keine Wahl; seit W16 Teil 3 B hat es auch keinen Link zur App mehr (Schalter BUERO_NUR_BUEROSEITE).
    if (B.knoepfe) {
      await page.evaluate(() => { location.hash = "#einstellungen?thema=darstellung"; }); await warte(page, 900);
      const st = await page.evaluate(() => {
        const sichtbar = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
        const k = [...document.querySelectorAll("[data-ks-start]")].filter(sichtbar);
        return { appLinks: [...new Set(document.querySelectorAll('#app a[href="index.html"], #app a[href="./index.html"], #startWahl'))].filter(sichtbar).length,
          werte: k.map((b) => b.dataset.ksStart), an: k.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.ksStart),
          minH: k.length ? Math.min(...k.map((b) => b.getBoundingClientRect().height)) : 0 };
      });
      const linkSoll = !B.wahl.length && !NUR_BUERO ? 1 : 0; // nur das Büro, und nur solange der Schalter aus ist
      await pruefe("R23", `[${B.n}] Büro-Seite: ${B.wahl.length ? "Startseite " + B.wahl.join(" / ") + " unter Einstellungen › Darstellung & Start, kein weiterer Link zur App (Knopf: R37)" : linkSoll ? "keine Startseiten-Wahl, Link zur App wie bisher" : "keine Startseiten-Wahl, kein Weg in die App"}`, () => {
        const f = [];
        if (st.appLinks !== linkSoll) f.push(st.appLinks + " Link(s) zur App in der Seite statt " + linkSoll);
        if (st.werte.join() !== B.wahl.join()) f.push("Wahl: " + (st.werte.join(" / ") || "keine"));
        if (B.wahl.length && st.an.join() !== B.wahl[0]) f.push("markiert: " + (st.an.join() || "nichts"));
        if (B.wahl.length && st.minH < 43.5) f.push("Knopf nur " + Math.round(st.minH) + " px hoch");
        return f;
      });
      if (B.wahl.length) {
        await page.click(`[data-ks-start="${B.wahl[0]}"]`, { timeout: 5000 }).catch(() => {});
        const weg = await page.waitForURL(/index\.html/, { timeout: 5000 }).then(() => true).catch(() => false);
        let gemerkt = (await ankunft(page)).ks;
        // … und die App lässt die Wahl nach ihrem Start stehen
        await warte(page, 900); const spaeter = await page.evaluate((id) => (JSON.parse(localStorage.getItem("kompass-startseite") || "{}")[id] || null), B.id).catch((e) => "nicht lesbar: " + e.message.slice(0, 60)); if (spaeter !== gemerkt) gemerkt = `${gemerkt}, danach ${spaeter}`;
        await pruefe("R23", `[${B.n}] Einstellungen: „${B.wahl[0]}“ antippen → zur App, gemerkt`, () => (weg && gemerkt === B.wahl[0] ? null : `zur App: ${weg}, gemerkt: ${gemerkt}`));
      }
    }
    await ctx.close();
  }
  // W37 (Richter B1): neue buero.js + alte startseite.js (Stand v167, ohne appZiel) → Seite startet trotzdem, nur ohne Knopf
  {
    // Stand v167 nachbilden: die neuen Teile aus der Schnittstelle entfernen (alles andere bleibt gleich)
    const alt = (await readFile(join(ROOT, "startseite.js"), "utf8")).replace("appZiel: appZiel, appTitel: appTitel, zurApp: zurApp, hinweisNehmen: hinweisNehmen, HINWEIS_KEY: HINWEIS_KEY, ", "");
    for (const B of BUERO_ROLLEN.filter((x) => x.knoepfe && !x.person)) {
      const { ctx, page, konsole } = await oeffne(B, { altStart: alt });
      await pinWahl(page, B);
      const r = await page.evaluate(() => ({ app: !document.getElementById("app").hidden, knopf: !!document.getElementById("zurApp") && !document.getElementById("zurApp").hidden, alt: typeof KS_START.appZiel }));
      await pruefe("R37", `[${B.n}] alter Zwischenspeicher (startseite.js ohne appZiel): Büro-Seite startet, kein Knopf, keine JS-Fehler`, () => (r.alt === "undefined" && r.app && !r.knopf && !konsole.length ? null : JSON.stringify(r) + " " + konsole.join(" | ")));
      await ctx.close();
    }
  }
  // W37: Tipp auf „Zur …-Ansicht“ (je Rolle mit Knopf; die Startseite war vorher „Büro-Seite“)
  for (const B of BUERO_ROLLEN.filter((x) => x.zurApp)) {
    const { ctx, page, konsole } = await oeffne(B);
    await pinWahl(page, B);
    await page.evaluate((id) => { const m = JSON.parse(localStorage.getItem("kompass-startseite") || "{}"); m[id] = "buero"; localStorage.setItem("kompass-startseite", JSON.stringify(m)); }, B.id);
    if (!B.nurKnopf) { // offenes Fenster mit Eingabe: nicht wechseln, Hinweis
      const blieb = await page.evaluate(async () => { schuelerDialog(null); await new Promise((r) => setTimeout(r, 150)); const d = [...document.querySelectorAll("dialog[open]")].pop();
        d.dataset.geaendert = "1";
        document.getElementById("zurApp").click(); await new Promise((r) => setTimeout(r, 400));
        const t = document.getElementById("toast").textContent;
        const r = /buero\.html/.test(location.pathname) && /Erst das offene Fenster/.test(t) ? null : "Pfad " + location.pathname + " · " + t;
        delete d.dataset.geaendert; d.close(); return r; }).catch((e) => "Seite gewechselt: " + e.message);
      await pruefe("R37", `[${B.n}] offenes Fenster mit Eingabe: kein Wechsel, Hinweis`, () => blieb);
      await warte(page, 300);
    }
    await page.click("#zurApp", { timeout: 4000 }).catch(() => {});
    const weg = await page.waitForURL(/index\.html/, { timeout: 5000 }).then(() => true).catch(() => false);
    const st = await ankunft(page);
    const zielSoll = B.zurApp === "Zur Fahrschul-Ansicht" ? "gesamt" : "eigen";
    await pruefe("R37", `[${B.n}] Tipp → App, Startseite „${zielSoll}“ gemerkt, Hinweis für die App`, () => (weg && st.ks === zielSoll && st.w && st.w.nach === "app" && st.h && /Startseite auf diesem Gerät/.test(st.h.text) ? null : `weg: ${weg}, ${JSON.stringify(st)}`));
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


await browser.close();
server.close();
console.log(`\nRollen-Test: ${okZahl} ok, ${fehlerZahl} Fehler`);
process.exit(fehlerZahl ? 1 : 0);
