/* Kompass Büro – eigene Seite für Büro und Fahrschul-Leitung (PC).
   Eigene Anmeldung (v220): Das Büro hat seine eigene Sitzung auf diesem Gerät. E-Mail und Passwort sind dieselben wie in der App,
   aber anmelden und abmelden gilt immer nur für eine Seite. Vom Büro führt kein Weg in die App.
   Die Fahrschul-Tabellen sind dieselben wie in der Gesamtansicht der App (index.html).
   Rechte: Die Datenbank (RLS) entscheidet, was gelesen und geschrieben werden darf;
   die Seite blendet zusätzlich aus, was eine Rolle nicht braucht. */
"use strict";

const SUPA_URL = "https://oectrvkjunntzsggyhxv.supabase.co";
const SUPA_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9lY3RydmtqdW5udHpzZ2d5aHh2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI1ODkyMjYsImV4cCI6MjA5ODE2NTIyNn0.8zmIzvyKh9x_WvykSO9LJczhff_eztl3rSycqmlPHPY";
// Nutzungsbedingungen: Text und Version stehen nur in nutzungsbedingungen.js (App und Büro laden dieselbe Datei).
function agbVersion() { return (window.KOMPASS_AGB && KOMPASS_AGB.version) || null; }
let agbLadung = null;
// Fehlt die Datei (alte buero.html aus dem Zwischenspeicher, Netz weg): einmal nachladen, höchstens 8 Sekunden → true/false
function agbLaden() {
  if (agbVersion()) return Promise.resolve(true);
  if (!agbLadung) agbLadung = new Promise((ok) => {
    const sk = document.createElement("script");
    let uhr = null;
    const fertig = () => { clearTimeout(uhr); const da = !!agbVersion(); if (!da) agbLadung = null; ok(da); };
    uhr = setTimeout(fertig, 8000);
    sk.onload = sk.onerror = fertig; sk.src = "nutzungsbedingungen.js";
    document.head.appendChild(sk);
  });
  return agbLadung;
}
// ROLLEN = Zugangsliste (Rechte-Prüfung, NICHT ändern). ROLLEN_ANZEIGE = nur, was auf dem Bildschirm steht: der Super-Admin zeigt kein Etikett (W26).
const ROLLEN = { super_admin: "Super-Admin", fahrschule_admin: "Fahrschul-Leitung", buero: "Büro" };
const ROLLEN_ANZEIGE = { fahrschule_admin: "Fahrschul-Leitung", buero: "Büro" };
const NEU_LADEN_MS = 120000;
// Bis zu 10 Minuten nach einem Update kann der Browser noch die alte kompass-rechnen.js haben: dann neue Regeln still ersetzen
if (!KR.theorieFristInfo) KR.theorieFristInfo = () => ({ stufe: "ohne_datum", ablauf: null, tage: null });
if (!KR.umschreibInfo) KR.umschreibInfo = () => ({ stufe: "kein", bis: null, tage: null, drittstaat: false });
if (!KR.EU_EWR) KR.EU_EWR = [];
// W15: alte kompass-rechnen.js ohne Regel der Reaktivierung → alte Regel (12 Monate, „entfällt“ zählt nicht)
if (!KR.setzeReaktRegel) { KR.setzeReaktRegel = () => null; KR.holeReaktRegel = () => null; KR.reaktMonate = () => 12; KR.reaktFreiAm = () => false; }
if (!KR.DRITTSTAATEN) KR.DRITTSTAATEN = [];
// W15 S3: alte kompass-rechnen.js ohne einstellbare Fristen → die festen Zahlen von vorher
if (!KR.holeFristen) { const alt = { reaktivierung: { monate: 12, bald_tage: 30, vorwarn_tage: 60 }, theorie: { monate: 12, bald_tage: 30, vorwarn_tage: 60 }, antrag: { monate: 12, bald_tage: 60 }, fc_zettel: { monate: 12, bald_tage: 60 }, behoerde: { bald_tage: 30, vorwarn_tage: 60 }, umschreiber: { bald_tage: 30 }, fahrlehrer: { bald_tage: 90 } }; KR.setzeFristen = () => alt; KR.holeFristen = () => alt; }
// Eingestellte Fristen der Fahrschule (Thema „Fristen“ in den Einstellungen; ohne Einstellung = Standard)
function fristWerte() { return KR.holeFristen(); }
if (!KR.fahrlehrerFristen) { KR.fahrlehrerFristen = () => []; KR.ausbildungsKlassen = () => []; }
if (!KR.sonderSoll) KR.sonderSoll = () => [0, 0, 0];
// W13 PR 2: Länge einer Sonderfahrt-Einheit (fahrschule_einstellungen, Schlüssel fahrstunden.sonderfahrt, Feld minuten; Vorgabe 45,
// erlaubt 30–90), gelesen über KE (W11, lädt in ladeDaten). Sonst nur über KR.sonderMinuten() lesen. Einstellung: W11 „Fahrstunden & Kalender“.
window.addEventListener("ke:geladen", () => { if (KR.setzeSonderMinuten) KR.setzeSonderMinuten(window.KE && KE.zahl ? KE.zahl("fahrstunden.sonderfahrt", "minuten", 45, 30, 90) : null); });
// W13 PR 2: alte kompass-rechnen.js ohne Sonderfahrt-Einheit → fest 45 Minuten wie bisher
if (!KR.sonderMinuten) { KR.sonderMinuten = () => 45; KR.setzeSonderMinuten = () => 45; KR.sonderEinheitenAusMinuten = (m) => (m > 0 ? Math.floor(m / 45) : 0); }
if (!KR.terminEndeMin) KR.terminEndeMin = (v, b) => KR.hm2min(b || "0:00");
if (!KR.terminMinuten) KR.terminMinuten = (v, b) => (v && b ? Math.max(0, KR.hm2min(b) - KR.hm2min(v)) : 0);
// W13: alte kompass-rechnen.js zählt das Paket noch ohne Fahrcheck-Haken → in der Akte keine Zahlen, nur „neu laden“ (Richter)
const KR_OHNE_HAKEN = !KR.fcFuersBuero || !KR.fcVomBuero;
if (!KR.fcFuersBuero) KR.fcFuersBuero = KR.fcErhalten;
if (!KR.fcVomBuero) KR.fcVomBuero = KR.fcFuersBuero;
if (!KR.paketHinweise) KR.paketHinweise = () => [];
if (!KR.theorieSoll) { KR.theorieSoll = () => ({ pflicht: false, grund: "Seite bitte neu laden", teile: [] }); KR.theorieStand = (soll) => ({ pflicht: false, grund: soll.grund, teile: [], ist: 0, soll: 0, fertig: false }); }

const ARTEN = {
  fahrstunde: "Fahrstunde", nacht: "Nachtfahrt", sonder: "Sonderfahrt", pruefung: "Prüfung", theorie: "Theorie",
  schalt: "Schaltkompetenz", block: "Blockiert", vortest: "Vortest", simulator: "Simulator", beratung: "Beratungsgespräch vor Ort", mpu: "MPU-Termin", ersthilfe: "Erste Hilfe"
};
// W28: Termine, die nur das Büro sieht (nicht in der App, nicht in Lohn, UE, Fahrcheck, Statistik, Nachweis, Monatsbericht).
// Eigene Liste wie KR.NUR_BUERO_ARTEN, damit auch ein älteres kompass-rechnen.js aus dem Zwischenspeicher passt.
const NUR_BUERO_ARTEN = ["vortest", "simulator", "beratung", "mpu"];
function nurBueroArt(art) { return NUR_BUERO_ARTEN.includes(art); }

// Gemeinsamer Büro-Zugang: Jede Anfrage an die Datenbank trägt den Sitzungsschlüssel der Person, die sich mit
// ihrer PIN angemeldet hat (Kopfzeile x-buero-sitzung). Die Datenbank prüft ihn und schreibt den Namen ins
// Änderungsprotokoll, in Notizen, Aufgaben und Fahrcheck-Quittungen. Einen frei getippten Namen gibt es nicht mehr.
function bueroFetch(url, opts) {
  const o = Object.assign({}, opts || {});
  let tok = S.sitzung && S.sitzung.token;
  if (String(url).includes("/rpc/buero_sitzung_beenden")) tok = S.endet; // nie der Schlüssel der Person, die inzwischen arbeitet
  if (tok && String(url).includes("/rest/v1/")) { const h = new Headers(o.headers || {}); h.set("x-buero-sitzung", tok); o.headers = h; }
  return fetch(url, o);
}
/* ---------- Eigene Sitzung des Büros (v220) ----------
   Der Name darf nicht nach „sb-…-auth-token“ aussehen: solche Einträge löscht die App beim Abmelden. */
const BA = {
  sitzung: "kompass-buero-anmeldung",               // Sitzung des Büros (schreibt die Supabase-Bibliothek)
  alt: "sb-oectrvkjunntzsggyhxv-auth-token",        // bis v219 gemeinsame Anmeldung, seitdem nur noch die der App
  neuesPw: "buero-neues-passwort",                  // { id, t }: über einen Passwort-Link angemeldet, neues Passwort fehlt noch
  umgezogen: "buero-anmeldung-umgezogen",           // "1": die alte Anmeldung ist erledigt (umgezogen oder neu angemeldet)
};
const PW_LINK_GILT_MS = 24 * 3600 * 1000;
// Die Vorführung läuft unter derselben Adresse: Sie fasst diese Einträge nie an, sonst meldete sie das echte Büro am selben PC ab.
const ANMELDE_SPEICHER = {
  lies(k) { if (window.BUERO_VORFUEHRUNG) return null; try { return localStorage.getItem(k); } catch (e) { return null; } },
  schreib(k, v) { if (window.BUERO_VORFUEHRUNG) return false; try { localStorage.setItem(k, v); return localStorage.getItem(k) === v; } catch (e) { return false; } },
  weg(...liste) { if (window.BUERO_VORFUEHRUNG) return; for (const k of liste) { try { localStorage.removeItem(k); } catch (e) { /* ohne Speicher gibt es nichts zu löschen */ } } },
  sitzungWeg(k) { this.weg(k, k + "-user", k + "-code-verifier"); },
};
function sitzungsKonto(text) { try { const j = JSON.parse(text || "null"); return (j && j.user && j.user.id) || null; } catch (e) { return null; } }
function schluesselInhalt(jwt) { try { return JSON.parse(atob(String(jwt).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) || {}; } catch (e) { return {}; } }
/* Link aus der Mail („Passwort vergessen“, Einladung): Supabase hängt den Zugangsschlüssel oder einen Fehler hinter das #.
   Hier ganz am Anfang herausnehmen, bevor der Verlauf (buNeuerEintrag) und die Bereiche die Adresse lesen. So steht der Schlüssel
   weder in der Adresse noch im Verlauf. #kalender, #termin=… und #akte?… bleiben unberührt. */
function pwLinkLesen(hash) {
  const roh = String(hash || "").replace(/^#/, "");
  if (window.BUERO_VORFUEHRUNG || !roh || roh.includes("?")) return null;
  if (/^(error|error_code|error_description)=/.test(roh)) return { fehler: true };
  const p = new URLSearchParams(roh), at = p.get("access_token"), rt = p.get("refresh_token");
  return at && rt ? { at, rt, id: schluesselInhalt(at).sub || null } : null;
}
const PW_LINK = pwLinkLesen(location.hash);
if (PW_LINK) history.replaceState(null, "", location.pathname + location.search);
// Link in ein schon offenes Büro eingefügt: Der Browser lädt dann nicht von selbst neu, also hier (der Start oben übernimmt ihn)
window.addEventListener("hashchange", (e) => { if (pwLinkLesen(location.hash)) { e.stopImmediatePropagation(); location.reload(); } });
// detectSessionInUrl aus: Den Link wertet nur init() aus, sonst liefen Bibliothek und Seite um die Wette
const supa = window.supabase.createClient(SUPA_URL, SUPA_KEY, { auth: { storageKey: BA.sitzung, detectSessionInUrl: false }, global: { fetch: (url, opts) => bueroFetch(url, opts) } });
const S = {
  user: null, profil: null, fsId: null, fs: null, schulen: [],
  lehrer: [], team: [], schueler: [], termine: [], pruefungen: [], pruefungstermine: [], pruefungstage: [], ptFehlt: false, fcAbgaben: [], verkaeufe: [], provisionen: [], fahrzeuge: [], pakete: [],
  geladenAm: null, ladeNr: 0, wer: "", notizen: [], gelesen: [], aufgaben: [], personen: [], sitzung: null, endet: null, theorie: []
};

/* ---------- Hilfen ---------- */
const $ = (id) => document.getElementById(id);
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
// ISO-Datum (2026-10-08) → 08.10.2026; ein schon deutsches Datum (10.08.2026) bleibt, wie es ist
function datumDE(iso) {
  if (!iso) return "";
  const t = String(iso).trim();
  if (/^\d{1,2}\.\d{1,2}\.\d{2,4}$/.test(t)) return t;
  const m = t.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : t;
}
function zahlDE(n, stellen = 0) { return Number(n || 0).toLocaleString("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: stellen }); }
function euro(n) { return Number(n || 0).toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }); }
let _toastTimer = null;
function toast(text, fehler = false) {
  if (window.KMELD) text = KMELD.inText(text); // W33: englische Server-Fehler als einfacher deutscher Satz (Original in der Konsole)
  const t = $("toast");
  t.textContent = text;
  t.classList.toggle("fehler", !!fehler);
  t.classList.add("zeigen");
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => t.classList.remove("zeigen"), fehler ? 6000 : 3000);
  // Ein offenes Fenster liegt über dem Toast: Fehler zusätzlich im obersten Fenster direkt über den Knöpfen zeigen
  const offen = [...document.querySelectorAll("dialog[open]")].pop();
  if (fehler && offen) {
    let m = offen.querySelector(".dialog-meldung");
    if (!m) { m = document.createElement("p"); m.className = "dialog-meldung"; m.setAttribute("role", "alert"); const fuss = offen.querySelector("footer"); if (fuss) fuss.before(m); else offen.appendChild(m); }
    m.textContent = text;
  }
}
/* ---------- Rückgängig-Hinweis (einheitlich für alles, was man versehentlich antippen kann) ----------
   toastUndo(text, rueckgaengig, { ms, nachAblauf }): zeigt den Hinweis mit dem Knopf „Rückgängig“.
   - Knopf: rueckgaengig() läuft, nachAblauf() läuft NICHT.
   - Zeit um (Standard 6 s, einstellbar), neuer Rückgängig-Hinweis oder Seite wird verlassen: nachAblauf() läuft (z. B. die Absage-Mail).
   - PIN-Fenster geht auf (Sperren, Leerlauf, Wechseln): zählt wie „Zeit um“, über der Sperre steht nie ein „Rückgängig“.
   Der Hinweis hängt im obersten offenen Fenster (sonst läge er unter dem Fenster) und zieht beim Schließen um. */
const UNDO = { offen: null, laeuft: null }; // laeuft = nachAblauf(), das gerade arbeitet (z. B. eine Mail)
// W11 S3: wie lange der Hinweis steht (Einstellung rueckgaengig.sekunden, 4–30, Vorgabe 6); ohne KE 6 s
function undoMs() { try { return (window.KE && KE.zahl ? KE.zahl("rueckgaengig.sekunden", "sekunden", 6, 4, 30) : 6) * 1000; } catch (e) { return 6000; } }
// W45: mehr als 5 Termine auf einmal → mindestens 15 s zum Rückgängigmachen (gleiche Regel wie in der App)
function undoMsFuer(n) { return n > 5 ? Math.max(undoMs(), 15000) : undoMs(); }
function undoPlatzieren() {
  const u = UNDO.offen;
  if (!u) return;
  const ziel = [...document.querySelectorAll("dialog[open]")].pop() || document.body;
  // Fenster am Handy: als eigene Zeile über den Knöpfen, dort verdeckt der Hinweis nichts (ohne Fenster hängt er am body)
  const fuss = ziel !== document.body && (istHandy() || ziel.classList.contains("h-gespraech")) ? ziel.querySelector("form>footer") : null;
  if (fuss) fuss.before(u.el); else if (u.el.parentNode !== ziel) ziel.appendChild(u.el);
}
function undoAblaufen(ev) {
  const keepalive = !!(ev && ev.type === "pagehide");
  const u = UNDO.offen;
  if (!u) return;
  UNDO.offen = null;
  clearTimeout(u.timer);
  u.el.remove();
  if (u.nachAblauf) {
    try {
      const alle = UNDO.laeuft = Promise.allSettled([UNDO.laeuft, u.nachAblauf(keepalive)]).then(() => { if (UNDO.laeuft === alle) UNDO.laeuft = null; });
    } catch (e) { /* Zusatz, die Änderung selbst ist gespeichert */ }
  }
}
// Das PIN-Fenster geht auf: Hinweise mit Knöpfen (und Schülernamen) sind weg, Wartendes läuft sofort los, genau einmal
function undoVorSperre() {
  undoAblaufen();
  if (typeof zmKarteZu === "function") zmKarteZu();
}
// Mails tragen den Sitzungsschlüssel der Person, die sie ausgelöst hat: Die Sitzung endet in der Datenbank erst, wenn sie durch sind (höchstens 10 Sekunden)
function undoFertig(ms) { return UNDO.laeuft ? Promise.race([UNDO.laeuft, new Promise((ok) => setTimeout(ok, ms || 10000))]) : null; }
function toastUndo(text, rueckgaengig, optionen) {
  if (window.KMELD) text = KMELD.inText(text); // W33
  const o = optionen || {};
  undoAblaufen(); // ein früherer Hinweis ist damit endgültig
  if (typeof zmKarteZu === "function") zmKarteZu(); // W15c: die Karte „Zahlungsaufforderung senden“ steht am selben Ort, nie übereinander
  const el = document.createElement("div");
  el.className = "toast toast-undo zeigen";
  el.setAttribute("role", "status");
  el.innerHTML = `<span class="toast-text"></span><button type="button" class="toast-knopf" data-undo>Rückgängig</button>`;
  el.querySelector(".toast-text").textContent = text;
  const gesperrt = !$("wer").hidden; // inzwischen gesperrt, das Speichern kam erst danach zurück: nicht mehr anbieten
  const u = UNDO.offen = { el, ids: o.ids || null, nachAblauf: o.nachAblauf || null, timer: setTimeout(undoAblaufen, gesperrt ? 0 : o.ms || undoMs()) };
  el.querySelector("[data-undo]").addEventListener("click", async (e) => {
    if (UNDO.offen !== u) return;
    e.target.disabled = true;
    UNDO.offen = null; clearTimeout(u.timer); el.remove();
    try { await rueckgaengig(); } catch (err) { toast("Rückgängig ging nicht: " + (err && err.message ? dbFehlerText(err) : "Fehler"), true); }
  });
  if (!gesperrt) undoPlatzieren();
  return u;
}
window.addEventListener("pagehide", undoAblaufen); // die Absage-Mail wird dabei mit keepalive versucht, sonst holt sie der nächste Start nach
function setStatus(art, text) {
  const s = $("status");
  s.classList.remove("ok", "warn", "fehler", "gekappt");
  if (art) s.classList.add(art);
  $("statusText").textContent = text;
  s.title = text; // bis 1400 px steht nur der Punkt (oder gekürzter Text): der ganze Text im Tooltip
}
// supabase-js wirft nicht, sondern liefert {error}: hier wird daraus ein echter Fehler
function pruefe(res, was) {
  if (res && res.error) throw new Error((was ? was + ": " : "") + res.error.message);
  return res ? res.data : null;
}
function lehrerName(id) {
  // Gelöschte Fahrlehrer (Rolle „entfernt“) stehen nicht mehr in S.lehrer, ihr Name bleibt für alte Termine über S.team sichtbar
  const l = S.lehrer.find((x) => x.id === id) || (id ? (S.team || []).find((x) => x.id === id) : null);
  return l ? (l.name || (l.rolle === "entfernt" ? "Ehemaliger Fahrlehrer" : l.email)) : "ohne Fahrlehrer";
}
function schuelerName(id) {
  const s = S.schueler.find((x) => x.id === id);
  return s ? s.name : "";
}
function istAdmin() { return S.profil && (S.profil.rolle === "fahrschule_admin" || S.profil.rolle === "super_admin"); }

/* ---------- Bereiche ---------- */
// schritt = Bauplan-Schritt, in dem der Bereich fertig wird (nur Hinweis, solange er noch fehlt)
// Werkstatt 11 Schritt 1 (🗣 Serband): flache Leiste mit 8 Hauptpunkten, darunter (kleiner) Team, Fahrzeuge, Neuigkeiten.
// eltern = Unterseite ohne eigenen Leistenpunkt (leiste: false): in der Leiste ist der Elternpunkt markiert.
const NAV_ICON = (inner) => `<svg class="nav-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const ICONS = {
  heute: NAV_ICON('<path d="M4 11l8-7 8 7"/><path d="M6 10v9h12v-9"/><path d="M10 19v-5h4v5"/>'),
  kalender: NAV_ICON('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
  schueler: NAV_ICON('<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.6 3-6 7-6s7 2.4 7 6"/>'),
  pruefungen: NAV_ICON('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M12 13v4M8.5 20h7M8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3"/>'),
  fristen: NAV_ICON('<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 9h6M9 13h6M9 17h3"/>'),
  zahlungen: NAV_ICON('<path d="M17 7.5A6 6 0 1 0 17 16.5"/><path d="M5 10.5h8M5 13.5h8"/>'),
  fahrchecks: NAV_ICON('<path d="M4 7h10M4 12h8M4 17h6"/><path d="M14 16l2.5 2.5L21 13"/>'),
  zahlen: NAV_ICON('<path d="M4 20h16"/><path d="M7 20v-6M12 20V6M17 20v-9"/>'),
  team: NAV_ICON('<circle cx="9" cy="9" r="3"/><path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/><path d="M16 6.5a3 3 0 0 1 0 5.5M17.5 14.5c2 .6 3 2.3 3 4.5"/>'),
  flotte: NAV_ICON('<path d="M4 15v-3l2-5h12l2 5v3z"/><path d="M4 12h16"/><circle cx="8" cy="17" r="1.6"/><circle cx="16" cy="17" r="1.6"/>'),
  urlaub: NAV_ICON('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>'),
  schichtplan: NAV_ICON('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9.5h16M4 14.5h16M9.5 4v16M14.5 4v16"/>'),
  backups: NAV_ICON('<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v4.5h-4.5"/><path d="M12 8.5V12l2.5 1.5"/>'),
  einstellungen: NAV_ICON('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  strecken: NAV_ICON('<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8 18h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7"/>'),
  anmeldungen: NAV_ICON('<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 8h6M9 12h6"/><path d="M9.5 16.5l1.8 1.8 3.4-3.4"/>'),
  arbeitszeit: NAV_ICON('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>'),
  neuigkeiten: NAV_ICON('<rect x="4" y="4.5" width="16" height="15" rx="2"/><path d="M8 9h8M8 12.5h8M8 16h5"/>'), // Ohne KI-Look: Blatt mit Zeilen statt Funkel-Stern
};
const BEREICHE = [
  // Am Handy zeichnet buero-handy.js die Seite (Posteingang), am PC bleibt sie wie sie ist
  { id: "heute", titel: "Heute", render: () => istHandy() ? BHandy.heute() : (window.BZeit ? BZeit.karte() : "") + (window.BAnmeldung ? BAnmeldung.hinweis() : "") + renderHeute(), nachher: (z) => { bindeHeute(z); if (window.BZeit) BZeit.binde(z); if (istHandy()) BHandy.heuteBinden(z); }, zahl: () => fuerMich().filter((a) => aufgabeStufe(a) !== "spaeter" || !a.faellig_am).length || "" },
  { id: "kalender", titel: "Kalender", render: () => kHandy() ? BHandy.kalender() : renderKalender(), nachher: (z) => kHandy() ? BHandy.kalenderBinden(z) : bindeKalender(z) },
  { id: "schueler", titel: "Schüler", render: () => slHandy() ? BHandy.schueler() : (window.BAnmeldung ? BAnmeldung.hinweis() : "") + renderSchueler(), nachher: (z) => slHandy() ? BHandy.schuelerBinden(z) : bindeSchueler(z), zahl: () => aktiveSchueler().filter((x) => !x.fahrlehrer_id).length || "" },
  // 🗣 18.12.2026: Schüler-Akte als eigene Seite (Unterseite von „Schüler“, Reiter in der Seite, kein Eintrag in der Leiste)
  // R2 T2: Online-Anmeldung (buero-anmeldung.js): neue Anmeldungen ansehen, ändern, ablehnen, in die Schülerliste übernehmen
  { id: "anmeldungen", titel: "Anmeldungen", leiste: false, eltern: "schueler", wenn: () => !!window.BAnmeldung && BAnmeldung.sichtbar(), render: (...a) => BAnmeldung.render(...a), nachher: (...a) => BAnmeldung.binde(...a) },
  // R3 T2 (buero-aufgaben.js): alle Aufgaben mit Filtern und Papierkorb (Unterseite von „Heute“, Einstieg über die Kachel)
  { id: "aufgaben", titel: "Aufgaben", leiste: false, eltern: "heute", wenn: () => typeof renderAufgaben === "function" && S.aufgabenNeu !== false, render: (...a) => renderAufgaben(...a), nachher: (...a) => bindeAufgabenSeite(...a) },
  { id: "akte", titel: "Schüler-Akte", leiste: false, eltern: "schueler", render: renderAkte, nachher: bindeAkte },
  { id: "pruefungen", titel: "Prüfungen", render: renderPruefungen, nachher: bindePruefungen, zahl: () => zaehlePruefungen().handeln || "" },
  { id: "fristen", titel: "Fristen", render: renderFristen, nachher: bindeFristen, zahl: () => zaehleFristen().handeln || "" },
  { id: "zahlungen", titel: "Zahlungen", render: () => { const r = zahlungenReiter(); return r === "verkaeufe" ? zahlungsReiter("verkaeufe") + renderVerkaeufe() : zahlungsReiter(r) + renderPreisSeite(); }, nachher: (...a) => zahlungenReiter() === "verkaeufe" ? bindeVerkaeufe(...a) : bindePreisSeite(...a), zahl: () => offeneVerkaeufe() || "" },
  { id: "fahrchecks", titel: "Fahrcheck", render: renderFahrchecks, nachher: bindeFahrchecks, zahl: () => fcOffeneAbgaben().length || "" },
  { id: "zahlen", titel: "Statistik", render: () => renderZahlen() + (istHandy() && !fristenParam("liste") ? heuteDiagramme() : ""), nachher: bindeZahlen }, // Handy: die beiden Diagramme von „Heute“ stehen hier
  // W20 Teil 4 (buero-auswertung.js): Durchfallgründe und Verschiebungs-Verlauf als Unterseiten der Statistik
  { id: "fehler", titel: "Durchfallgründe", leiste: false, eltern: "zahlen", wenn: () => typeof renderFehler === "function" && typeof vwLaden === "function", render: (...a) => renderFehler(...a), nachher: (...a) => bindeFehler(...a) },
  { id: "verlauf", titel: "Verschiebungen", leiste: false, eltern: "zahlen", wenn: () => typeof renderVerlauf === "function" && typeof vwLaden === "function", render: (...a) => renderVerlauf(...a), nachher: (...a) => bindeVerlauf(...a) },
  { id: "team", titel: "Fahrlehrer & Büro", neben: true, render: renderTeam, nachher: bindeTeam },
  { id: "flotte", titel: "Autos", neben: true, render: renderFlotte, nachher: bindeFlotte, zahl: () => fahrzeugKonflikte().length + (istHandy() ? BHandy.autoFristen() : 0) || "" },
  // Werkstatt 16 liefert buero-verwaltung.js: die drei Punkte erscheinen nur, wenn die Funktionen da sind (sonst fällt die Adresse auf Heute zurück)
  { id: "urlaub", titel: "Urlaub", leiste: false, eltern: "kalender", wenn: () => typeof renderUrlaub === "function", render: (...a) => planReiter("urlaub") + renderUrlaub(...a), nachher: (...a) => typeof bindeUrlaub === "function" && bindeUrlaub(...a) },
  { id: "schichtplan", titel: "Schichtplan", leiste: false, eltern: "kalender", wenn: () => typeof renderSchichtplan === "function", render: (...a) => planReiter("schichtplan") + renderSchichtplan(...a), nachher: (...a) => typeof bindeSchichtplan === "function" && bindeSchichtplan(...a) },
  // R2/T3 (buero-nachbesetzung.js): frei gewordene Termine anbieten, Angebote verfolgen. Nur Büro, Leitung, Super-Admin.
  { id: "angebote", titel: "Angebote", leiste: false, eltern: "kalender", wenn: () => typeof renderAngebote === "function" && nbDarf(), render: (...a) => renderAngebote(...a), nachher: (...a) => bindeAngebote(...a) },
  // R3 T3 (buero-zeit.js): Arbeitszeit je Person, nur wenn die Leitung sie eingeschaltet hat
  { id: "arbeitszeit", titel: "Zeiterfassung", neben: true, wenn: () => !!window.BZeit && BZeit.sichtbar(), render: () => BZeit.render(), nachher: (z) => BZeit.nachher(z) },
  // W16 Teil 2 (mit W11 abgestimmt): Backups auch für das Büro, wie in der App und laut Datenbank (is_buero darf sichern und lesen)
  { id: "backups", titel: "Backups", leiste: false, eltern: "einstellungen", wenn: () => typeof renderBackups === "function", render: (...a) => renderBackups(...a), nachher: (...a) => typeof bindeBackups === "function" && bindeBackups(...a) },
  // W35: Strecken per GPS (buero-strecken.js): lesen, Google Maps, löschen (Büro/Leitung). Aufnehmen nur in der App.
  { id: "strecken", titel: "Strecken", neben: true, wenn: () => typeof renderStrecken === "function", render: (...a) => renderStrecken(...a), nachher: (...a) => bindeStrecken(...a) },
  { id: "neuigkeiten", titel: "Neuigkeiten", neben: true, render: renderNeuigkeiten },
  // Werkstatt 11 Schritt 2: Einstellungen nach Themen (buero-einstellungen.js), ganz unten in der Leiste; für Büro, Leitung und Super-Admin
  { id: "einstellungen", titel: "Einstellungen", neben: true, wenn: () => typeof renderEinstellungenSeite === "function" && !!(S.profil && ["buero", "fahrschule_admin", "super_admin"].includes(S.profil.rolle)), render: (...a) => renderEinstellungenSeite(...a), nachher: (...a) => typeof bindeEinstellungenSeite === "function" && bindeEinstellungenSeite(...a) },
  // Unterseiten: per Adresse erreichbar, in der Leiste ist der Elternpunkt markiert
  { id: "auslastung", titel: "Wer hat Platz?", leiste: false, eltern: "kalender", render: (...a) => planReiter("auslastung") + renderAuslastung(...a) },
  // K9: Preisliste steht in buero-preise.js (lädt vor buero.js; Aufruf über Pfeil, damit die Reihenfolge egal ist); Werkstatt 13: Reiter „Preise | Pakete“ in buero-pakete.js
  { id: "preise", titel: "Preise & Pakete", leiste: false, eltern: "zahlungen", render: (...a) => zahlungsReiter(preisReiter()) + renderPreisSeite(...a), nachher: (...a) => bindePreisSeite(...a) },
  { id: "verkaeufe", titel: "Verkäufe & Provision", leiste: false, eltern: "zahlungen", render: () => zahlungsReiter("verkaeufe") + renderVerkaeufe(), nachher: bindeVerkaeufe },
  // W19 Teil 2: Zahlungsbelege (buero-belege.js), nur Büro, Leitung, Super-Admin
  // R2 T5: Schülerkonten (buero-konto.js): wer schuldet noch etwas; nur Büro, Leitung, Super-Admin
  { id: "konto", titel: "Konten", leiste: false, eltern: "zahlungen", wenn: () => typeof renderKonto === "function" && typeof kontoDa === "function" && kontoDa(), render: () => renderKonto(), nachher: (...a) => bindeKonto(...a) },
  // R3 T1: Rechnungen (buero-rechnungen.js), Schalter RECHNUNGEN_LIVE; nur Büro, Leitung, Super-Admin
  { id: "rechnungen", titel: "Rechnungen", leiste: false, eltern: "zahlungen", wenn: () => typeof reDa === "function" && reDa(), render: () => renderRechnungen(), nachher: (...a) => bindeRechnungen(...a) },
  { id: "belege", titel: "Belege", leiste: false, eltern: "zahlungen", wenn: () => typeof renderBelege === "function" && typeof belegDarf === "function" && belegDarf(), render: () => zahlungsReiter("belege") + renderBelege(), nachher: (...a) => bindeBelege(...a) },
  // Handy: Das Menü selbst (.seite) ist hier die Seite, buero-handy.js zeigt es darunter. Am PC gibt es den Bereich nicht (Rückfall auf „Heute“).
  { id: "mehr", titel: "Mehr", leiste: false, wenn: () => istHandy(), render: () => "" },
];
// Reiterzeile der Seite „Zahlungen“ (auch auf #preise und #verkaeufe): EINE Zeile „Preise · Pakete · Verkäufe & Provision“.
// „Pakete“ gibt es nur mit der Paket-Datenbank (bkDa in buero-pakete.js).
function offeneVerkaeufe() { return S.verkaeufe.filter((v) => v.status === "empfohlen").length; }
// #zahlungen legt den Reiter EINMAL beim Öffnen fest (Verkäufe, wenn dort etwas wartet, sonst Preise) und schreibt ihn in die Adresse
// (#zahlungen?reiter=verkaeufe|preise|pakete, nur ersetzt, kein neuer Verlaufseintrag). Danach hängt die Wahl nur noch am Hash:
// Speichern oder Nachladen springen nie auf einen anderen Reiter, und „‹ Zurück“ führt auf den Reiter, den man verlassen hat.
function zahlungenReiter() {
  const m = location.hash.match(/[?&]reiter=([a-z]+)/);
  return m ? (m[1] === "verkaeufe" ? "verkaeufe" : m[1] === "pakete" && typeof bkReiter === "function" ? bkReiter() : "preise") : "preise";
}
function zahlungenFestlegen() {
  if (!S.geladenAm || /[?&]reiter=/.test(location.hash)) return;
  history.replaceState(null, "", "#zahlungen?reiter=" + (offeneVerkaeufe() > 0 ? "verkaeufe" : "preise"));
}
function zahlungsReiter(aktiv) {
  const pakete = typeof bkDa === "function" && bkDa();
  const tab = (h, id, t) => `<a class="tab" href="${h}"${aktiv === id ? ' aria-current="page"' : ""}>${t}</a>`;
  return `<div class="tabs zahl-reiter" role="tablist" aria-label="Zahlungen">${tab("#preise", "preise", "Preise")}${pakete ? tab("#preise?reiter=pakete", "pakete", "Pakete") : ""}${typeof belegDarf === "function" && belegDarf() ? tab("#belege", "belege", "Belege") : ""}${typeof reDa === "function" && reDa() ? tab("#rechnungen", "rechnungen", "Rechnungen") : ""}${tab("#verkaeufe", "verkaeufe", "Verkäufe &amp; Provision" + (offeneVerkaeufe() ? ` <span class="zahl">${offeneVerkaeufe()}</span>` : ""))}</div>`;
}
function preisReiter() { return typeof bkReiter === "function" ? bkReiter() : "preise"; }
function aktuellerBereich() {
  const id = (location.hash || "#heute").slice(1).split("?")[0];
  return BEREICHE.find((b) => b.id === id && (!b.wenn || b.wenn())) || BEREICHE[0];
}
function zeichneNav() {
  const aktiv = aktuellerBereich();
  const aktivId = aktiv.eltern || aktiv.id;
  const punkt = (b) => {
    const z = b.zahl && S.geladenAm ? b.zahl() : "";
    return `<a class="nav-punkt" href="#${b.id}"${b.id === aktivId ? ' aria-current="page"' : ""}>${ICONS[b.id] || ""}<span class="nav-text">${esc(b.titel)}</span>${z ? `<span class="zahl">${z}</span>` : ""}</a>`;
  };
  const sicht = BEREICHE.filter((b) => b.leiste !== false && (!b.wenn || b.wenn()));
  const html = `<div class="nav-haupt">${sicht.filter((b) => !b.neben).map(punkt).join("")}</div><div class="nav-neben">${sicht.filter((b) => b.neben).map(punkt).join("")}</div>`;
  const nav = $("nav"), alt = [...nav.querySelectorAll(".nav-punkt")];
  if (alt.length === sicht.length && alt.every((a, i) => a.getAttribute("href") === "#" + sicht[i].id)) {
    // gleiche Punkte: nur Markierung und Zähler nachziehen (Übergänge laufen weich, nichts flackert)
    const tmp = document.createElement("div"); tmp.innerHTML = html;
    const neu = [...tmp.querySelectorAll(".nav-punkt")];
    alt.forEach((a, i) => {
      if (neu[i].hasAttribute("aria-current")) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
      const za = a.querySelector(".zahl"), zn = neu[i].querySelector(".zahl");
      if (za && zn) { if (za.textContent !== zn.textContent) za.textContent = zn.textContent; }
      else if (za) za.remove(); else if (zn) a.appendChild(zn);
    });
  } else nav.innerHTML = html;
  if (window.BHandy) BHandy.nav(aktivId); // Leiste unten und Zusatztexte in „Mehr“
}
// Planung zum Kalender in einer Reihe: Wer hat Platz? · Urlaub · Schichtplan (wie die Reiter bei Zahlungen)
function planReiter(aktiv) {
  const da = (id) => { const x = BEREICHE.find((y) => y.id === id); return !!x && (!x.wenn || x.wenn()); };
  const tab = (id, t) => da(id) ? `<a class="tab" href="#${id}"${aktiv === id ? ' aria-current="page"' : ""}>${t}</a>` : "";
  const t = tab("auslastung", "Wer hat Platz?") + tab("urlaub", "Urlaub") + tab("schichtplan", "Schichtplan");
  return (da("urlaub") || da("schichtplan")) ? `<div class="tabs zahl-reiter plan-reiter" role="tablist" aria-label="Planung">${t}</div>` : "";
}
// Kalender-Knöpfe im Seitenkopf: „Wer hat Platz?“ und „+ Termin“ (Fahrlehrer, Tag und nächste volle Stunde vorbelegt)
function kopfAktionenZeichnen(b) {
  const k = $("kopfAktionen"); if (!k) return;
  // Urlaub und Schichtplan gehören zum Kalender (eigene Unterseiten, kein eigener Leistenpunkt: die Leiste passt so auf jeden PC-Bildschirm)
  const da = (id) => { const x = BEREICHE.find((y) => y.id === id); return !!x && (!x.wenn || x.wenn()); };
  const html = b.id === "kalender" && S.geladenAm ? `<a class="knopf" id="kPlatz" href="#auslastung">Wer hat Platz?</a>${da("urlaub") ? `<a class="knopf" id="kUrlaub" href="#urlaub">Urlaub</a>` : ""}<button type="button" class="knopf haupt" id="kNeuTermin">+ Termin</button>`
    : b.id === "zahlen" && S.geladenAm && typeof luMonatsberichtDialog === "function" ? `<button type="button" class="knopf haupt" id="kMonatsbericht">Monatsbericht (PDF)</button>` : "";
  if (k.innerHTML !== html) k.innerHTML = html;
  k.hidden = !html;
}
function kNeuTerminVorgabe() {
  const aktive = S.lehrer.filter((l) => l.aktiv !== false);
  const gew = kGewaehlteLehrer().filter((id) => aktive.some((l) => l.id === id));
  const wl = kParam("wl");
  const lehrer = (kAnsicht() === "woche" && aktive.some((l) => l.id === wl) ? wl : "") || gew[0] || (aktive[0] || {}).id || "";
  const h = new Date().getHours() + 1;
  const von = h * 60 >= K_START && h * 60 < K_ENDE ? KR.pad2(h) + ":00" : "08:00";
  return { fahrlehrer_id: lehrer, datum: kTag(), von };
}
document.addEventListener("click", (e) => {
  if (e.target.closest("#kNeuTermin") && !document.querySelector("dialog[open]")) terminDialog(null, kNeuTerminVorgabe()); // kein zweiter Termin-Dialog bei Doppelklick
});
function zeichne() {
  wartIndex = null; // Warteliste neu rechnen (Termine können sich geändert haben)
  let b = aktuellerBereich();
  if (b.id === "zahlungen") zahlungenFestlegen();
  $("titel").textContent = b.titel;
  if ($("menueKnopf")) $("menueKnopf").innerHTML = `<span>Menü: ${esc(b.titel)}</span><span class="pfeil" aria-hidden="true"></span>`;
  document.body.dataset.bereich = b.id;
  $("drucken").hidden = b.id === "team"; // Zugangsliste wird nicht gedruckt
  document.title = b.titel + " – Kompass Büro";
  zeichneNav();
  kopfAktionenZeichnen(b);
  if (window.BHandy) BHandy.kopf(b); // „Noch 10 offen“ und das Datum
  if (typeof luGlockeAuffrischen === "function") luGlockeAuffrischen(); // W16 Teil 3: Zähler der Glocke
  const ziel = $("ansicht");
  if (!S.geladenAm) { ziel.innerHTML = istHandy() && S.ladeFehlerGemeldet ? `<p class="leer">Keine Verbindung. Bitte neu laden.</p>` : `<p class="leer">Daten werden geladen …</p>`; return; }
  // K2/K4 (🗣 22.11.2026): Zeichnet sich derselbe Bereich neu (Speichern, Schalter, Auffrischen), bleiben
  // aufgeklappte Listen offen und die Seite an derselben Stelle. Ein Bereichswechsel springt wie bisher (hashchange).
  // „gleich“ = derselbe Bereich mit derselben Unter-Ansicht, Fahrschule und Person (sonst gilt er als neu)
  let pers = ""; try { pers = (PIN && PIN.person && PIN.person.id) || ""; } catch (e) {}
  const kontext = [b.id, location.hash, S.fsId || "", pers].join("|");
  const gleich = ziel.dataset.kontext === kontext;
  // Schüler-Akte: Steht dort ein angefangener Text (oder der Cursor in einem Feld), baut das Neuladen die Seite nicht neu auf; sie wird nachgeholt (focusout, Fenster zu)
  if (b.id === "akte" && gleich && akteEntwurfOffen(ziel)) { akteNachholen = true; return; }
  akteNachholen = false;
  // Schüler am Handy: Steht die Seite schon da, wird nur die Liste neu gefüllt (das Suchfeld bleibt samt Cursor und Tastatur stehen)
  if (b.id === "schueler" && slHandy() && BHandy.schuelerNeu(ziel)) { ziel.dataset.kontext = kontext; ziel.dataset.seite = b.id + "|" + location.hash; return; }
  if (b.id === "kalender" && kHandy() && BHandy.kalenderNeu(ziel)) { ziel.dataset.kontext = kontext; ziel.dataset.seite = b.id + "|" + location.hash; return; } // Kalender am Handy ebenso
  const klapp = gleich ? klappZustand(ziel) : null, y = window.scrollY;
  ziel.innerHTML = b.render ? b.render() : renderBald(b);
  ziel.dataset.kontext = kontext;
  // Seitenwechsel: Inhalt blendet ein (nur bei neuer Seite, nicht beim Auffrischen derselben)
  // Nur beim Wechsel von einer Seite zu einer anderen; nicht beim ersten Zeichnen nach dem Laden (sonst bewegt sich der Inhalt, während man schon tippt)
  // und nicht, wenn nur Person oder Fahrschule wechseln (derselbe Bereich mit derselben Adresse)
  // Einstellungen: der Themenwechsel blendet nur das Thema ein (buero-einstellungen.js), nicht die ganze Seite
  const seitenKey = b.id + "|" + (b.id === "einstellungen" ? "" : location.hash);
  ziel.dataset.seite = seitenKey;
  if (b.nachher) b.nachher(ziel);
  if (typeof BExport !== "undefined") BExport.dekoriere(ziel); // R1 T4: „Als CSV“ an Tabellen mit data-csv
  if (gleich) { klappWieder(ziel, klapp); window.scrollTo(0, y); }
}
// Schlüssel einer Klapp-Liste: Text der Überschrift ohne Zahlen (die Anzahl in Klammern ändert sich beim Speichern)
function klappSchluessel(sum) { return (sum.textContent || "").replace(/\d+/g, "#").replace(/\s+/g, " ").trim(); }
// Gleich lautende Listen (z. B. dreimal „Als Tabelle“) bekommen eine laufende Nummer, damit keine verwechselt wird
function klappListe(ziel) {
  const zahl = new Map();
  return [...ziel.querySelectorAll("details > summary")].map((s) => { const k = klappSchluessel(s); const n = (zahl.get(k) || 0) + 1; zahl.set(k, n); return [k + "§" + n, s.parentElement]; });
}
function klappZustand(ziel) { return new Map(klappListe(ziel).map(([k, d]) => [k, d.open])); }
function klappWieder(ziel, m) {
  if (!m || !m.size) return;
  klappListe(ziel).forEach(([k, d]) => { if (m.has(k)) d.open = m.get(k); });
}
/* K10 (🗣 22.11.2026): „Auf jeder Seite ein Knopf, der eine Seite zurückspringt.“ Eigener Verlauf der besuchten Bereiche:
   jeder Eintrag merkt sich die Stelle (scrollY) und die aufgeklappten Listen. „‹ Zurück“ oben links und die Zurück-Taste
   des Browsers/Handys führen genau dorthin zurück. Der Knopf erscheint, sobald es eine vorige Seite gibt. */
// Jede Seite im Browser-Verlauf trägt eine laufende Nummer (history.state.buNr). So erkennt der Verlauf ein echtes Zurück
// sicher – auch wenn Filter/Suche die Adresse ändern (replaceState) oder man über das Menü auf eine frühere Seite tippt.
const buVerlauf = []; let buUnbekannt = false; /* Sprung (Zurück/Vor) auf eine Seite, die diese Sitzung nicht kennt, z. B. nach F5 */ let buNrZaehler = Date.now(); // Startwert = Uhrzeit: nach F5 sind neue Nummern größer als alte (Richtung eines Sprungs bleibt erkennbar)
let buKalenderZuletzt = "";
const _buReplace = history.replaceState.bind(history), _buPush = history.pushState.bind(history);
function buNr() { return history.state && typeof history.state.buNr === "number" ? history.state.buNr : null; }
function buNeuerEintrag(ausLeiste) {
  const nr = ++buNrZaehler;
  try { _buReplace(Object.assign({}, history.state || {}, { buNr: nr }), "", location.href); } catch (e) {}
  buVerlauf.push({ nr, hash: location.hash || "", leiste: ausLeiste !== false }); if (buVerlauf.length > 30) buVerlauf.shift();
}
// Filter/Suche ersetzen die Adresse: Nummer behalten, gemerkten Hash nachziehen
history.replaceState = function (st, t, u) {
  const nr = buNr(); const r = _buReplace(nr != null && !(st && st.fenster != null) ? Object.assign({}, st || {}, { buNr: nr }) : st, t, u);
  const e = buVerlauf.find((x) => x.nr === nr); if (e) e.hash = location.hash || "";
  return r;
};
// Blättern (←/→) legt eine neue Seite an; Fenster-Einträge ({fenster}) zählen nicht als Seite
history.pushState = function (st, t, u) {
  const alt = buVerlauf.find((x) => x.nr === buNr()); if (alt) { alt.y = window.scrollY; try { alt.klapp = klappZustand($("ansicht")); } catch (e) {} }
  const r = _buPush(st, t, u);
  if (!(st && st.fenster != null)) { buNeuerEintrag(alt ? alt.leiste : true); buLetzteNr = buNr(); buZurueckKnopf(); }
  return r;
};
buNeuerEintrag(); // die Startseite
// „‹ Zurück“ nur auf Unterseiten (Bereich mit eltern) und wenn man aus einer Seite heraus (Link, nicht über die Leiste) woanders hingekommen ist; auf den Leistenpunkten sonst nie
let buLeisteKlick = false;
document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest("#nav a, .h-leiste a")) { buLeisteKlick = true; setTimeout(() => { buLeisteKlick = false; }, 150); } }, true);
function buZurueckKnopf() {
  const k = $("kopfZurueck"); if (!k) return;
  const i = buVerlauf.findIndex((x) => x.nr === buNr());
  k.hidden = i < 1 || !(aktuellerBereich().eltern || !buVerlauf[i].leiste);
}
window.addEventListener("hashchange", () => {
  // Zurück-Taste (oder Link) wechselt die Seite: offene Fenster ohne Eingaben schließen, damit nichts über der falschen Seite stehen bleibt
  document.querySelectorAll("dialog[open]").forEach((d) => { if (!d.dataset.festhalten && !hatEingabe(d)) { d._verlauf = false; d.close(); } });
  // Stelle der Seite merken, die man gerade verlässt (der Inhalt steht noch); sie ist die zuletzt aktive Nummer
  const alt = buVerlauf.find((x) => x.nr === buLetzteNr);
  if (alt) { alt.y = window.scrollY; try { alt.klapp = klappZustand($("ansicht")); } catch (e) {} }
  let ziel = null;
  const nr = buNr(); const i = nr != null ? buVerlauf.findIndex((x) => x.nr === nr) : -1;
  buUnbekannt = nr != null && i < 0; // trägt der Eintrag eine Nummer, die nur eine frühere Sitzung kennt (F5), kennt niemand die Richtung des Sprungs
  if (i >= 0) { ziel = buVerlauf[i]; buVerlauf.length = i + 1; } // echtes Zurück (oder Vor) auf eine bekannte Seite
  else {
    // Startseite ohne Adresse („“) und „#heute“ sind dieselbe Seite: dann keine neue Seite, sonst führte Zurück auf dieselbe
    const norm = (h) => (h && h !== "#" ? h : "#" + BEREICHE[0].id);
    if (alt && norm(alt.hash) === norm(location.hash)) { try { _buReplace(Object.assign({}, history.state || {}, { buNr: alt.nr }), "", location.href); } catch (e) {} alt.hash = location.hash; ziel = null; }
    else {
      // Kalender über das Menü: mit dem zuletzt gezeigten Tag/Monat weiter (Blättern ist keine eigene Seite)
      if (location.hash === "#kalender" && buKalenderZuletzt) { try { _buReplace(history.state, "", "#kalender?" + buKalenderZuletzt); } catch (e) {} }
      buNeuerEintrag(buLeisteKlick); buLeisteKlick = false; // neue Seite (Menü, Link)
    }
  }
  zeichne(); $("ansicht").focus({ preventScroll: true });
  menueOffen(false); // immer zu, auch wenn das Gerät inzwischen gedreht wurde (am PC ohne sichtbare Wirkung)
  if (ziel && ziel.klapp) { try { klappWieder($("ansicht"), ziel.klapp); } catch (e) {} }
  if (ziel && typeof ziel.y === "number") { const yy = ziel.y; window.scrollTo(0, yy); setTimeout(() => { if (window.scrollY < yy - 2) window.scrollTo(0, yy); }, 150); }
  else if (istSchmal() && !istHandy()) springeZumTitel(); else { window.scrollTo(0, 0); if (kHandy()) BHandy.kalenderVonVorn(); } // Handy: heute gleich zur Jetzt-Linie
  buLetzteNr = buNr(); buZurueckKnopf();
});
let buLetzteNr = buNr();
window.addEventListener("popstate", () => { setTimeout(() => { if (buNr() != null) { buLetzteNr = buNr(); buZurueckKnopf(); } }, 0); });
if ($("kopfZurueck")) $("kopfZurueck").addEventListener("click", () => { if (buVerlauf.length > 1) history.back(); });

/* Handy und kleines Tablet (bis 900 px): Das Menü ist ein Block zum Aufklappen, beim Start zu.
   Nach dem Tipp auf einen Bereich klappt es zu und die Seite springt zum Titel des Bereichs. */
function istSchmal() { return window.matchMedia("screen and (max-width:900px)").matches; } // „screen“: sonst schlägt der Wert beim Drucken am PC um
// Neue Handy-Ansicht (buero-handy.js) an? Sonst (Datei fehlt noch im Zwischenspeicher) gilt am Handy das alte Aufklapp-Menü.
// Beim Drucken gilt weiter, was vorher galt: Ein Nachladen im Hintergrund zeichnet sonst am Handy die PC-Fassung.
function istHandy() { return document.documentElement.classList.contains("h-an") && (window.matchMedia("print").matches ? BHandy.an() : istSchmal()); }
// Schülerliste am Handy: nur, wenn buero-handy.js und buero-handy.css beide neu genug sind. Sonst steht dort weiter die Tabelle vom PC
function slHandy() { return istHandy() && typeof BHandy.schuelerDa === "function" && BHandy.schuelerDa(); }
// Kalender am Handy: ebenso. Beim Drucken steht für den Ausdruck kurz die gewohnte Kalender-Seite da
function kHandy() { return istHandy() && typeof BHandy.kalenderDa === "function" && BHandy.kalenderDa(); }
function menueOffen(an) {
  document.body.classList.toggle("menue-offen", !!an);
  if ($("menueKnopf")) $("menueKnopf").setAttribute("aria-expanded", an ? "true" : "false");
  if (an) { const akt = document.querySelector('.nav-punkt[aria-current="page"]'); if (akt && akt.scrollIntoView) akt.scrollIntoView({ block: "nearest" }); }
}
function springeZumTitel() {
  const st = $("rollenStreifen");
  const oben = st && !st.hidden && getComputedStyle(st).position === "sticky" ? st.getBoundingClientRect().height : 0;
  window.scrollTo(0, Math.max(0, $("titel").getBoundingClientRect().top + window.scrollY - oben - 8));
}
// Schutz: Kommt buero.html noch alt aus dem Zwischenspeicher (ohne den Knopf), darf die Seite nicht stehen bleiben
if ($("menueKnopf")) $("menueKnopf").addEventListener("click", () => menueOffen(!document.body.classList.contains("menue-offen")));
// Escape klappt das offene Menü zu (nur wenn kein Fenster offen ist, das Escape selbst braucht)
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !document.body.classList.contains("menue-offen") || document.querySelector("dialog[open]")) return;
  menueOffen(false); if ($("menueKnopf")) $("menueKnopf").focus();
});
document.addEventListener("click", (e) => {
  const a = e.target.closest(".nav-punkt");
  if (!a || !istSchmal()) return;
  // gleicher Bereich: es gibt kein hashchange, also hier zuklappen und zum Titel springen
  if (a.getAttribute("href") === location.hash) { menueOffen(false); springeZumTitel(); }
});
if (window.BHandy) BHandy.start(); // schneller Rückweg: diese Zeile auskommentieren, dann gelten wieder das alte Menü und die alte Seite „Heute“
/* Tabellen bis 900 px: die Namensspalte (Schüler, sonst Name, sonst Fahrlehrer) bekommt eine Mindestbreite und bricht nicht mitten im Wort.
   Die Spalte wird hier einmal je Tabelle markiert; die Regeln dazu stehen in buero.css (nur bis 900 px wirksam). */
function markiereNamensspalten() {
  document.querySelectorAll("table.tabelle").forEach((t) => {
    if (t.dataset.namen == null) {
      const koepfe = [...t.querySelectorAll(":scope > thead > tr > th")].map((th) => (th.firstChild ? th.firstChild.textContent : "").trim());
      let i = -1;
      for (const k of ["Schüler", "Name", "Fahrlehrer"]) { i = koepfe.indexOf(k); if (i >= 0) break; }
      t.dataset.namen = i < 0 ? "" : String(i + 1);
    }
    const n = t.dataset.namen;
    if (!n) return;
    t.querySelectorAll(`:scope > thead > tr > th:nth-child(${n}):not(.namenspalte), :scope > tbody > tr > td:nth-child(${n}):not(.namenspalte):not([colspan])`).forEach((z) => z.classList.add("namenspalte"));
  });
}
let namenGeplant = false;
new MutationObserver(() => {
  if (namenGeplant) return;
  namenGeplant = true;
  requestAnimationFrame(() => { namenGeplant = false; markiereNamensspalten(); });
}).observe(document.body, { childList: true, subtree: true });

/* ---------- Neuigkeiten (K11, 🗣 22.11.2026): Zeitstrahl aller Updates, Daten in neuigkeiten.js (gemeinsam mit der App) ---------- */
function neuListe() { return Array.isArray(window.KOMPASS_NEU) ? window.KOMPASS_NEU : []; }
function renderNeuigkeiten() {
  const liste = neuListe();
  if (!liste.length) return `<div class="karte"><p class="leer">Noch keine Einträge.</p></div>`;
  return `<div class="karte"><p class="leise" style="margin-top:0">Was sich in jedem Update geändert hat. Neuestes oben.</p>
    <ol class="nz-zs">${liste.map((e, i) => `<li class="nz-e${i === 0 ? " nz-jetzt" : ""}">
      <div class="nz-kopf">${esc(datumDE(e.datum || ""))}${i === 0 ? ' <span class="nz-tag">Aktuell</span>' : ""}</div>
      <div class="nz-titel">${esc(e.kurz || "")}</div>
      ${(e.punkte || []).length ? `<ul class="nz-p">${e.punkte.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}
      <div class="nz-ver">Version ${esc(e.version || "")}</div></li>`).join("")}</ol></div>`;
}
// Nach einem Update einmal kurz zeigen, was neu ist (verschwindet von selbst, nichts zu bestätigen). Erster Besuch: still merken.
let _neuGeplant = false; // verhindert einen zweiten Hinweis, wenn die Daten in den 2,5 s noch einmal laden
function zeigeNeuNachUpdate() {
  const neu = neuListe()[0]; if (!neu || _neuGeplant) return;
  try {
    const alt = localStorage.getItem("buero-neu-gesehen");
    if (!alt) { localStorage.setItem("buero-neu-gesehen", neu.version); return; }
    if (alt === neu.version) return;
    // etwas später, damit andere Meldungen nach dem Laden (Absagen, Aufgaben) ihn nicht sofort überschreiben;
    // erst beim Zeigen merken, damit er nicht verloren geht, wenn die Seite vorher zugeht
    _neuGeplant = true;
    setTimeout(() => { toast(neu.kurz || "Kompass wurde aktualisiert."); try { localStorage.setItem("buero-neu-gesehen", neu.version); } catch (e) {} }, 2500);
  } catch (e) { /* ohne Speicher kein Hinweis */ }
}

function renderBald(b) {
  return `<div class="karte"><h2>${esc(b.titel)}</h2>
    <p class="leise">Dieser Bereich wird gerade gebaut. Bis dahin bitte die Fahrschul-Leitung fragen.</p></div>`;
}

/* ---------- W47: Termin-Abgleich Buchungskalender (LeadConnector/Google) ↔ Kompass ----------
   Die Edge-Funktion leadconnector-ics-sync schreibt alle 5 Minuten eine Zeile in lc_abgleich_log (nur Zahlen).
   Hier nur die neueste Zeile: Abweichungen > 0 → gelbe Aufgabe; kein Lauf seit 30 Minuten → rote Aufgabe.
   Tabelle fehlt oder keine Leserechte → null, keine Zeile. */
async function lcAbgleichLaden() {
  try {
    const { data, error } = await supa.from("lc_abgleich_log").select("lauf_am, abweichungen, zahlen").order("lauf_am", { ascending: false }).limit(1);
    if (!error) S.lcAbgleich = data && data[0] ? data[0] : null;
    else if (/does not exist|schema cache|42P01|PGRST205/i.test(String(error.code || "") + " " + String(error.message || ""))) S.lcAbgleich = null; // Tabelle fehlt
    // sonst (kurzer Netzfehler): letzten Stand behalten
  } catch (e) { /* letzten Stand behalten */ }
}
function lcAbgleichZeile(jetztMs = Date.now()) {
  const a = S.lcAbgleich; if (!a) return "";
  const lauf = new Date(a.lauf_am), alterMin = (jetztMs - lauf.getTime()) / 60000;
  if (isNaN(alterMin)) return "";
  const uhr = lauf.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  if (alterMin > 30) return `<a class="aufgabe rot" href="#kalender">Abgleich mit dem Buchungskalender läuft nicht (letzter Lauf ${esc(uhr)} Uhr): Termine aus LeadConnector kommen gerade nicht an</a>`;
  const n = Number(a.abweichungen) || 0; if (!n) return "";
  const z = a.zahlen || {};
  const teile = [[z.fehlt_buchung, "nicht übernommen"], [z.nicht_uebernommen, "warten auf die App"], [z.fehlt_im_kompass, "im Kompass gelöscht"],
    [z.zeit_abweichend, "andere Uhrzeit"], [z.dauer_abweichend, "andere Dauer"], [z.zu_viel, "im Kompass zu viel"]]
    .filter(([x]) => Number(x) > 0).map(([x, t]) => `${Number(x)} ${t}`);
  return `<a class="aufgabe gelb" href="#kalender"><b>${n}</b> Termin${n === 1 ? "" : "e"} aus dem Buchungskalender ${n === 1 ? "passt" : "passen"} nicht zum Kompass${teile.length ? ": " + esc(teile.join(", ")) : ""} (Stand ${esc(uhr)} Uhr)</a>`;
}

/* ---------- Heute ---------- */
/* ---------- Kennzahlen oben auf „Heute“ (Runde 1, Richtung B; Bausteine: buero-diagramm.js) ---------- */
const KZ_WOCHEN = 12;
function kzFahrt(t) { return KR.FAHR_ARTEN.includes(t.art) && !["abgebrochen", "nicht erschienen", "abgesagt"].includes(t.status); }
function kzSchuelerAm(tag) { return S.schueler.filter((x) => String(x.erstellt_am || "").slice(0, 10) <= tag && (!x.inaktiv_seit || String(x.inaktiv_seit).slice(0, 10) > tag)).length; }
function kzStandTeile() {
  const d = wartDaten(), z = { theorie: 0, praxis: 0, pruefung: 0, warte: 0 };
  for (const x of aktiveSchueler()) {
    if (wartetArt(x)) z.warte++; else if (d.pruef[x.id]) z.pruefung++; else if (x.theorie_bestanden_am) z.praxis++; else z.theorie++;
  }
  return z;
}
function kalenderwoche(iso) { // ISO-Kalenderwoche
  const d = KR.parseISO(iso), t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), tag = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - tag);
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}
/* Zahlen für „Heute“, einmal gerechnet: PC-Kacheln (heuteKacheln), Diagramme (heuteDiagramme) und die Zahlenzeile am Handy nehmen dieselben Werte.
   aktiv, fahrHeute (UE), prDiese (heute bis Sonntag), offen (Zahlung ausstehend), dazu die Vorwoche und die Reihen für die Kurven */
function heuteZahlen() {
  const heute = KR.todayISO(), woche0 = montagVon(heute);
  const wocheN = (i) => KR.addDaysISO(woche0, -7 * i); // i = 0 diese Woche, 1 Vorwoche, ...
  const jeTag = {}, jeWocheFahrt = {}, ue1 = (n) => Math.round(n * 10) / 10;
  const ab = wocheN(KZ_WOCHEN - 1), memo = {}, mv = (d) => memo[d] || (memo[d] = montagVon(d)); // nur die letzten 12 Wochen zählen, Montag je Datum nur einmal rechnen
  for (const t of S.termine) if (t.datum >= ab && kzFahrt(t)) { const u = KR.ueOf(t.art, t.von, t.bis); jeTag[t.datum] = (jeTag[t.datum] || 0) + u; const m = mv(t.datum); jeWocheFahrt[m] = (jeWocheFahrt[m] || 0) + u; }
  const prWoche = {}, sonntag = KR.addDaysISO(woche0, 6);
  for (const p of S.pruefungstermine) if (p.datum >= KR.addDaysISO(ab, 0) && p.status !== "abgesagt") { const m = mv(p.datum); prWoche[m] = (prWoche[m] || 0) + 1; }
  const prBis = (von, bis) => S.pruefungstermine.filter((p) => p.status !== "abgesagt" && p.datum >= von && p.datum <= bis).length; // Kachel = von heute bis Sonntag, nicht abgesagt
  const aktiv = aktiveSchueler().length, aktivVor = kzSchuelerAm(KR.addDaysISO(heute, -7));
  const fahrHeute = ue1(jeTag[heute] || 0), fahrVor = ue1(jeTag[KR.addDaysISO(heute, -7)] || 0);
  const prDiese = prBis(heute, sonntag), prVor = prBis(KR.addDaysISO(heute, -7), KR.addDaysISO(sonntag, -7)); // Vorwoche: derselbe Ausschnitt (heute bis Sonntag, eine Woche früher)
  const offen = S.schueler.filter(bueroGesperrt).length;
  const neuGesperrt = S.schueler.filter((x) => bueroGesperrt(x) && zahlungSperre(x) && zahlungSperre(x).seit > KR.addDaysISO(heute, -7)).length;
  return { heute, wocheN, ue1, aktiv, aktivVor, fahrHeute, fahrVor, prDiese, prVor, offen, neuGesperrt, jeTag, jeWocheFahrt, prWoche };
}
const kzReihe = (n, f) => Array.from({ length: n }, (_, k) => f(n - 1 - k)); // älteste zuerst, letzter Wert = jetzt
function kennzahlenHeute() { const z = heuteZahlen(); return heuteKacheln(z) + heuteDiagramme(z); }
function heuteKacheln(z) {
  const { heute, wocheN, ue1, aktiv, aktivVor, fahrHeute, fahrVor, prDiese, prVor, offen, neuGesperrt, jeTag, prWoche } = z, reihe = kzReihe;
  const sy = {
    schueler: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.5-3.4 2.7-5 5.5-5s5 1.6 5.5 5"/><circle cx="17.5" cy="9" r="2.4"/><path d="M16.5 14.2c2.4-.3 4 1.2 4.5 4.3"/>',
    fahrt: '<path d="M4 15.5V12l1.8-4.5h12.4L20 12v3.5"/><path d="M3.5 15.5h17V18h-17z"/>',
    pruefung: '<path d="M6 21V4"/><path d="M6 5h11l-2.2 3.5L17 12H6"/>',
    euro: '<path d="M17 7.5A6 6 0 1 0 17 16.5"/><path d="M5 10.5h8M5 13.5h8"/>',
  };
  return bdKachelReihe(
    bdKachel({ id: "schueler", href: "#schueler", symbol: sy.schueler, name: "Aktive Schüler", hinweis: "Der Vergleich mit der Vorwoche ist eine Näherung: er rechnet aus Anlegedatum und Archiv-Datum zurück.", wert: zahlDE(aktiv), wandel: bdWandel(aktiv, aktivVor), spark: bdMini(reihe(8, (i) => kzSchuelerAm(KR.addDaysISO(heute, -7 * i))), { titel: "Aktive Schüler, letzte 8 Wochen" }) }) +
    bdKachel({ id: "fahrstunden", href: "#kalender", symbol: sy.fahrt, name: "Fahrstunden heute (UE)", hinweis: "Gefahrene und geplante Fahrstunden, in Unterrichtseinheiten (UE).", wert: zahlDE(fahrHeute, fahrHeute % 1 ? 1 : 0), wandel: bdWandel(fahrHeute, fahrVor), spark: bdMini(reihe(14, (i) => ue1(jeTag[KR.addDaysISO(heute, -i)] || 0)), { titel: "Fahrstunden (UE) je Tag, letzte 14 Tage" }) }) +
    bdKachel({ id: "pruefungen", href: "#pruefungen?ansicht=kommend", symbol: sy.pruefung, name: "Prüfungen bis Sonntag", wert: zahlDE(prDiese), wandel: bdWandel(prDiese, prVor), spark: bdMini(reihe(8, (i) => prWoche[wocheN(i)] || 0), { titel: "Prüfungen je Woche, letzte 8 Wochen" }) }) +
    bdKachel({ id: "zahlungen", href: "#fristen", symbol: sy.euro, name: "Zahlung offen / Reaktivierung", wert: zahlDE(offen), wandel: `<span class="wandel gleich"><span class="wandel-text">neu seit 7 Tagen: ${neuGesperrt}</span></span>`, hinweis: "Schüler mit Zahlung ausstehend oder überfälliger Reaktivierung. „Neu“ zählt, was seit 7 Tagen als „Zahlung ausstehend“ eingetragen wurde." }) +
    (typeof agKachel === "function" ? agKachel() : "") + // R3 T2
    (typeof kontoKachel === "function" ? kontoKachel() : "") // R2 T5: „Offen gesamt“ (Euro), eigene Rechnung, nicht dasselbe wie die Kachel davor
  );
}
// Kurve „Fahrstunden je Woche“ und Ring „Schüler nach Stand“ (am PC unter den Kacheln von „Heute“)
function heuteDiagramme(z) {
  const { wocheN, ue1, jeWocheFahrt } = z || heuteZahlen(), reihe = kzReihe;
  const wochen = reihe(KZ_WOCHEN, (i) => ue1(jeWocheFahrt[wocheN(i)] || 0));
  const beschr = reihe(KZ_WOCHEN, (i) => "KW " + String(kalenderwoche(wocheN(i))).padStart(2, "0"));
  const st = kzStandTeile();
  return `<div class="kz-diagramme">
    <div class="karte"><div class="karte-kopf"><h2>Fahrstunden je Woche</h2><span class="karte-unter" title="Gefahrene und geplante Fahrstunden, in UE">gefahrene und geplante UE, letzte ${KZ_WOCHEN} Wochen</span></div>${bdKurve(wochen, { beschriftung: beschr, hinweise: beschr.map((b, i) => i === KZ_WOCHEN - 1 ? b + " (laufende Woche)" : b), titel: "Fahrstunden (UE) je Woche, letzte 12 Wochen", einheit: "UE" })}</div>
    <div class="karte"><div class="karte-kopf"><h2>Schüler nach Stand</h2></div>${bdDonut([
      { name: "Theorie offen", wert: st.theorie, href: "#schueler" }, { name: "Praxis", wert: st.praxis, href: "#schueler" },
      { name: "Praxisprüfung geplant", wert: st.pruefung, href: "#pruefungen?ansicht=kommend" }, { name: "Wartet", wert: st.warte, href: "#schueler?sicht=warte" }], { titel: "Aktive Schüler nach Stand", mitte: "Schüler" })}</div>
  </div>`;
}
/* „Fristen und Warnungen“: EINE Liste für PC und Handy, neue Warnungen hier ergänzen (dann stehen sie auf beiden).
   Je Eintrag { html, handy }. html = Zeile am PC. handy (freiwillig) = { gruppe, titel, satz, zahl, seit }, alles reiner Text: beim Einsetzen esc() benutzen.
     gruppe: "rot" = Überfällig, "gelb" = Heute dran, "hinweis" = weitere Hinweise. Die Farbe am PC kann eine andere sein.
     zahl: nur, wenn die Anzahl nicht schon im Satz steht. seit: „JJJJ-MM-TT“ oder leer.
   Ohne handy zeigt das Handy den Text aus html. Ziel und data-luliste liest es immer aus html. */
function heuteWarnungen() {
  const heute = KR.todayISO(), f = zaehleFristen(), liste = [];
  const w = (html, handy) => liste.push({ html, handy: handy || null });
  const ohneLehrer = aktiveSchueler().filter((s) => !s.fahrlehrer_id).length;
  if (f.gesperrt) w(`<a class="aufgabe rot" href="#fristen"><b>${f.gesperrt}</b> Reaktivierung${f.gesperrt === 1 ? "" : "en"} überfällig, ${euro((f.gesperrtSumme || 0))} offen</a>`, { gruppe: "rot", titel: f.gesperrt === 1 ? "Reaktivierung" : "Reaktivierungen", satz: `${f.gesperrt} überfällig, ${euro(f.gesperrtSumme || 0)} offen`, seit: f.gesperrtSeit });
  if (f.pruefen) w(`<a class="aufgabe gelb" href="#fristen"><b>${f.pruefen}</b> Schüler mit möglicher Reaktivierung: in ClickClickDrive prüfen</a>`, { gruppe: "hinweis", zahl: f.pruefen, titel: f.pruefen === 1 ? "Mögliche Reaktivierung" : "Mögliche Reaktivierungen", satz: "in ClickClickDrive prüfen" });
  if (f.bald) w(`<a class="aufgabe gelb" href="#fristen"><b>${f.bald}</b> Reaktivierung${f.bald === 1 ? "" : "en"} in den nächsten ${fristWerte().reaktivierung.bald_tage} Tagen fällig</a>`, { gruppe: "hinweis", zahl: f.bald, titel: f.bald === 1 ? "Reaktivierung bald" : "Reaktivierungen bald", satz: `in den nächsten ${fristWerte().reaktivierung.bald_tage} Tagen fällig` });
  if (f.theorie) w(`<a class="aufgabe gelb" href="#fristen?ansicht=theorie"><b>${f.theorie}</b> Theorie läuft in ${fristWerte().theorie.vorwarn_tage} Tagen ab oder ist abgelaufen</a>`, { gruppe: "hinweis", zahl: f.theorie, titel: "Theorie", satz: `läuft in ${fristWerte().theorie.vorwarn_tage} Tagen ab oder ist abgelaufen` });
  const pz = zaehlePruefungen();
  if (pz.ohneErgebnis) w(`<a class="aufgabe rot" href="#pruefungen?ansicht=ergebnis"><b>${pz.ohneErgebnis}</b> Prüfung${pz.ohneErgebnis === 1 ? "" : "en"} ohne Ergebnis eingetragen</a>`, { gruppe: "gelb", titel: pz.ohneErgebnis === 1 ? "Prüfung" : "Prüfungen", satz: `${pz.ohneErgebnis} ohne Ergebnis` });
  if (pz.appNeu) w(`<a class="aufgabe gelb" href="#pruefungen?ansicht=ergebnis"><b>${pz.appNeu}</b> Prüfungsergebnis${pz.appNeu === 1 ? "" : "se"} aus der App: in die Akte übernehmen</a>`, { gruppe: "gelb", titel: pz.appNeu === 1 ? "Ergebnis aus der App" : "Ergebnisse aus der App", satz: `${pz.appNeu} in die Akte übernehmen` });
  if (pz.offeneHaken) w(`<a class="aufgabe gelb" href="#pruefungen"><b>${pz.offeneHaken}</b> Prüfung${pz.offeneHaken === 1 ? "" : "en"} in den nächsten 14 Tagen mit offenen Haken (Entgelt, TÜV, AS-Portal)</a>`, { gruppe: "hinweis", zahl: pz.offeneHaken, titel: pz.offeneHaken === 1 ? "Prüfung mit offenen Haken" : "Prüfungen mit offenen Haken", satz: "Entgelt, TÜV oder AS-Portal fehlt" });
  const fcOffen = fcOffeneAbgaben();
  if (fcOffen.length) w(`<a class="aufgabe gelb" href="#fahrchecks?z=vor"><b>${fcOffen.length}</b> Fahrcheck-Abgabe${fcOffen.length === 1 ? "" : "n"} für ${esc(datumDE(fcOffen[0].von))}–${esc(datumDE(fcOffen[0].bis))} noch nicht bestätigt</a>`, { gruppe: "hinweis", zahl: fcOffen.length, titel: "Fahrcheck", satz: `${fcOffen.length === 1 ? "Abgabe" : "Abgaben"} ${datumDE(fcOffen[0].von)} bis ${datumDE(fcOffen[0].bis)} nicht bestätigt` });
  const neuVerk = S.verkaeufe.filter((v) => v.status === "empfohlen").length;
  if (neuVerk) w(`<a class="aufgabe" href="#verkaeufe"><b>${neuVerk}</b> neue Empfehlung${neuVerk === 1 ? "" : "en"} (Akademie/Simulator): Zugang ausgeben, Zahlung eintragen</a>`, { gruppe: "hinweis", zahl: neuVerk, titel: neuVerk === 1 ? "Neue Empfehlung" : "Neue Empfehlungen", satz: "Zugang ausgeben, Zahlung eintragen" });
  const ungelesen = S.notizen.filter((n) => !n.erledigt_am && !S.gelesen.some((g) => g.notiz_id === n.id) && aktiveSchueler().some((x) => x.id === n.schueler_id));
  if (ungelesen.length) w(`<a class="aufgabe gelb" href="#schueler?notiz=ungelesen"><b>${ungelesen.length}</b> Notiz${ungelesen.length === 1 ? "" : "en"} an Fahrlehrer noch nicht gelesen</a>`, { gruppe: "hinweis", zahl: ungelesen.length, titel: ungelesen.length === 1 ? "Notiz an Fahrlehrer" : "Notizen an Fahrlehrer", satz: "noch nicht gelesen" });
  const beiGesperrten = aktiveSchueler().filter((x) => x.fahrlehrer_id && (S.lehrer.find((l) => l.id === x.fahrlehrer_id) || {}).aktiv === false).length;
  if (beiGesperrten) w(`<a class="aufgabe rot" href="#schueler"><b>${beiGesperrten}</b> Schüler ${beiGesperrten === 1 ? "gehört" : "gehören"} zu einem gesperrten Fahrlehrer: neu zuweisen (Bereich „Auslastung“ zeigt, wer Platz hat)</a>`, { gruppe: "gelb", titel: "Gesperrter Fahrlehrer", satz: `${beiGesperrten} Schüler neu zuweisen` });
  if (ohneLehrer) w(`<a class="aufgabe rot" href="#schueler?lehrer=ohne"><b>${ohneLehrer}</b> ${ohneLehrer === 1 ? "Schüler hat" : "Schüler haben"} noch keinen Fahrlehrer</a>`, { gruppe: "gelb", titel: "Ohne Fahrlehrer", satz: `${ohneLehrer} Schüler` });
  if (f.antragAb) w(`<a class="aufgabe rot" href="#fristen?ansicht=antrag"><b>${f.antragAb}</b> ${f.antragAb === 1 ? "Führerscheinantrag" : "Führerscheinanträge"} abgelaufen: neu stellen</a>`, { gruppe: "rot", titel: f.antragAb === 1 ? "Führerscheinantrag" : "Führerscheinanträge", satz: `${f.antragAb} abgelaufen, neu stellen`, seit: f.antragAbSeit });
  if (f.antragBald) w(`<a class="aufgabe gelb" href="#fristen?ansicht=antrag"><b>${f.antragBald}</b> ${f.antragBald === 1 ? "Führerscheinantrag läuft" : "Führerscheinanträge laufen"} in den nächsten ${fristWerte().antrag.bald_tage} Tagen ab</a>`, { gruppe: "hinweis", zahl: f.antragBald, titel: f.antragBald === 1 ? "Führerscheinantrag" : "Führerscheinanträge", satz: `${f.antragBald === 1 ? "läuft" : "laufen"} in den nächsten ${fristWerte().antrag.bald_tage} Tagen ab` });
  if (f.fristAb) w(`<a class="aufgabe rot" href="#fristen?ansicht=antrag"><b>${f.fristAb}</b> ${f.fristAb === 1 ? "Schüler hat" : "Schüler haben"} die Theorie-Frist der Behörde überschritten</a>`, { gruppe: "rot", titel: "Theorie-Frist der Behörde", satz: `${f.fristAb} Schüler ${f.fristAb === 1 ? "hat" : "haben"} sie überschritten` });
  if (f.fristBald) w(`<a class="aufgabe gelb" href="#fristen?ansicht=antrag"><b>${f.fristBald}</b> Theorie-Frist${f.fristBald === 1 ? " läuft" : "en laufen"} in ${fristWerte().behoerde.bald_tage} Tagen ab</a>`, { gruppe: "hinweis", zahl: f.fristBald, titel: "Theorie-Frist der Behörde", satz: `läuft in ${fristWerte().behoerde.bald_tage} Tagen ab` });
  if (f.umPruefen) w(`<a class="aufgabe gelb" href="#fristen?ansicht=umschreiber"><b>${f.umPruefen}</b> Umschreiber: Land oder „Wohnsitz seit“ prüfen (sonst keine 6-Monats-Warnung)</a>`, { gruppe: "hinweis", zahl: f.umPruefen, titel: "Umschreiber", satz: "Land oder „Wohnsitz seit“ prüfen" });
  if (f.umAb) w(`<a class="aufgabe rot" href="#fristen?ansicht=umschreiber"><b>${f.umAb}</b> Umschreiber: ausländischer Führerschein gilt nicht mehr (darf nicht selbst fahren)</a>`, { gruppe: "rot", titel: "Umschreiber", satz: `${f.umAb} ${f.umAb === 1 ? "darf" : "dürfen"} nicht mehr selbst fahren` });
  if (f.umBald) w(`<a class="aufgabe gelb" href="#fristen?ansicht=umschreiber"><b>${f.umBald}</b> Umschreiber: ausländischer Führerschein gilt nur noch bis zu ${fristWerte().umschreiber.bald_tage} Tage</a>`, { gruppe: "hinweis", zahl: f.umBald, titel: "Umschreiber", satz: `Führerschein gilt nur noch bis zu ${fristWerte().umschreiber.bald_tage} Tage` });
  // Fristen der Fahrlehrer (eigener Führerschein, Schlüsselzahl 95, Fortbildung): eine Zeile je Fahrlehrer
  for (const l of S.lehrer.filter((y) => y.aktiv !== false)) {
    const fr = KR.fahrlehrerFristen(l, heute).filter((x) => x.stufe !== "ok"); if (!fr.length) continue;
    const weg = fr.filter((x) => x.stufe === "abgelaufen");
    w(`<a class="aufgabe ${weg.length ? "rot" : "gelb"}" href="#team"><span class="fl-name">${esc(l.name || l.email)}</span>: ${fr.map((x) => `${esc(x.titel)} ${x.stufe === "abgelaufen" ? "abgelaufen seit" : "läuft ab am"} ${esc(datumDE(x.bis))}`).join(", ")}</a>`,
      { gruppe: weg.length ? "rot" : "hinweis", titel: l.name || l.email, satz: fr.map((x) => x.titel + (x.stufe === "abgelaufen" ? " abgelaufen" : " bis " + datumDE(x.bis))).join(", "), seit: weg.map((x) => x.bis).sort()[0] });
  }
  const lcZeile = lcAbgleichZeile(); if (lcZeile) w(lcZeile, lcZeile.startsWith('<a class="aufgabe rot"') ? { gruppe: "rot", titel: "Buchungskalender", satz: "Termine kommen gerade nicht an" }
    : { gruppe: "gelb", titel: "Buchungskalender", satz: `${Number(S.lcAbgleich.abweichungen)} ${Number(S.lcAbgleich.abweichungen) === 1 ? "Termin passt" : "Termine passen"} nicht zum Kompass` });
  if (f.ohneDatum) w(`<a class="aufgabe" href="#fristen?ansicht=ohne"><b>${f.ohneDatum}</b> Schüler ohne Vertragsdatum</a>`, { gruppe: "hinweis", zahl: f.ohneDatum, titel: "Vertragsdatum fehlt", satz: "in der Akte eintragen" });
  if (typeof luHeuteHinweise === "function") for (const z of luHeuteHinweise()) w(z); // W16 Teil 3: Erste Hilfe unbezahlt, lange ohne Fahrstunde
  return liste;
}
// „Von dir an andere vergeben, noch offen“ und „Kürzlich erledigt, 7 Tage“ (PC und Handy)
function aufgabenVonMir() { return S.sitzung ? sortiereAufgaben(offeneAufgabenAlle().filter((a) => a.von_person_id === S.sitzung.id && (a.fuer_profil_id || (a.fuer_person_id && a.fuer_person_id !== S.sitzung.id)))) : []; }
function aufgabenKuerzlich(alleZeigen) {
  const grenze7 = KR.addDaysISO(KR.todayISO(), -7), sichtbar = aufgabeSichtbar();
  return S.aufgaben.filter((a) => a.erledigt_am && String(a.erledigt_am).slice(0, 10) >= grenze7 && sichtbar(a)
    && (alleZeigen || !S.sitzung || (!a.fuer_person_id && !a.fuer_profil_id) || a.fuer_person_id === S.sitzung.id || a.von_person_id === S.sitzung.id))
    .sort((a, b) => String(b.erledigt_am).localeCompare(String(a.erledigt_am))).slice(0, 15);
}
function renderHeute() {
  const heute = KR.todayISO();
  const termineHeute = S.termine
    .filter((t) => t.datum === heute && t.art !== "block")
    .sort((a, b) => String(a.von || "").localeCompare(String(b.von || "")));
  const zeilen = termineHeute.map((t) => `<tr>
      <td class="zeitspalte">${esc(t.von || "")}${t.bis ? "–" + esc(t.bis) : ""}</td>
      <td>${esc(lehrerName(t.fahrlehrer_id))}</td>
      <td>${esc(schuelerName(t.schueler_id) || t.interessent_name || "")}</td>
      <td><span class="marke-pill">${esc(ARTEN[t.art] || t.art || "")}</span></td>
      <td>${esc(terminAutoName(t))}</td>
    </tr>`).join("");
  const liste = `<div class="karte"><div class="karte-kopf"><h2>Termine heute, ${esc(datumDE(heute))}</h2></div>
    ${termineHeute.length ? `<table class="tabelle"><thead><tr><th>Zeit</th><th>Fahrlehrer</th><th>Schüler</th><th>Art</th><th>Fahrzeug</th></tr></thead><tbody>${zeilen}</tbody></table>`
      : `<p class="leer">Heute stehen keine Termine im Kalender.</p>`}</div>`;
  // 1) Für dich: Aufgaben an mich (oder an alle), Überfälliges und Dringendes zuerst
  const alleZeigen = fristenParam("alle") === "1";
  const fuer = alleZeigen ? sortiereAufgaben(offeneAufgabenAlle()) : fuerMich();
  // Aufgaben mit späterem Datum erscheinen erst an dem Tag (alle sieht man unter „Alle offenen“)
  const zeigen = fuer.filter((a) => alleZeigen || aufgabeStufe(a) !== "spaeter" || !a.faellig_am);
  const spaeter = fuer.length - zeigen.length;
  const vonMir = aufgabenVonMir();
  const hallo = S.sitzung ? `Hallo ${esc(S.sitzung.name)}` : "Aufgaben";
  const kuerzlich = aufgabenKuerzlich(alleZeigen);
  const fuerKarte = `<div class="karte fuer-dich"><div class="karte-kopf"><h2>${hallo}${S.sitzung ? " – für dich" : ""} (${zeigen.length})</h2>
      <div class="knopfreihe"><div class="tabs klein" role="tablist"><a class="tab" href="#heute"${alleZeigen ? "" : ' aria-current="page"'}>${S.sitzung ? "Für mich" : "Wichtig"}</a><a class="tab" href="#heute?alle=1"${alleZeigen ? ' aria-current="page"' : ""}>Alle offenen</a></div>
      <button class="knopf haupt" id="agNeu" type="button">+ Aufgabe</button></div></div>
    ${zeigen.length ? `<ul class="notizliste">${zeigen.map((a) => aufgabeZeile(a, true)).join("")}</ul>` : `<p class="leer">Keine offene Aufgabe. Sehr gut.</p>`}
    ${spaeter ? `<p class="leise klein"><a href="#heute?alle=1">${spaeter} ${spaeter === 1 ? "Aufgabe" : "Aufgaben"} mit späterem Datum anzeigen</a></p>` : ""}
    ${kuerzlich.length ? `<details class="von-mir"><summary>Kürzlich erledigt, 7 Tage (${kuerzlich.length})</summary><ul class="notizliste">${kuerzlich.map((a) => `<li class="notiz aufgabe-zeile erledigt"><div>${a.schueler_id ? `<b>${esc(schuelerName(a.schueler_id) || "Schüler")}:</b> ` : ""}<span class="notiz-text">${esc(a.text)}</span></div>
      <div class="unter">${esc(aufgabeWerAn(a))}, erledigt ${esc(datumDE(String(a.erledigt_am).slice(0, 10)))}${a.erledigt_bearbeiter ? " von " + esc(a.erledigt_bearbeiter) : ""}</div>
      <div class="notiz-aktion"><button type="button" class="knopf klein" data-hagoeffnen="${esc(a.id)}">Wieder öffnen</button></div></li>`).join("")}</ul></details>` : ""}
    ${vonMir.length ? `<details class="von-mir"><summary>Von dir an andere vergeben, noch offen (${vonMir.length})</summary><ul class="notizliste">${vonMir.map((a) => aufgabeZeile(a, true)).join("")}</ul></details>` : ""}
    <p class="leise klein legende"><span class="leg-teil"><span class="punkt-rot"></span> rot = überfällig oder dringend</span><span class="leg-teil"><span class="punkt-orange"></span> orange = heute fällig</span><span class="leg-teil"><span class="punkt-grau"></span> grau = später</span></p></div>`;
  const aufgaben = heuteWarnungen().map((x) => x.html);
  const todo = `<div class="karte"><div class="karte-kopf"><h2>Fristen und Warnungen</h2></div>${aufgaben.length ? `<div class="aufgaben">${aufgaben.join("")}</div>` : `<p class="leer">Gerade ist nichts offen.</p>`}</div>`;
  return kennzahlenHeute() + fuerKarte + todo + (typeof fpHeuteHTML === "function" ? fpHeuteHTML() : "") + liste; // W44: fällige Fristen der Autos
}

/* ---------- Fristen & Reaktivierung ---------- */
const AUSBILDUNGSARTEN = { ersterwerb: "Ersterwerb", fahrschulwechsel: "Fahrschulwechsel", umschreibung: "Umschreibung", neuerteilung: "Neuerteilung", auffrischung: "Auffrischung", erweiterung: "Erweiterung" };
// Ältere Einträge heißen „neu“: gleich wie Ersterwerb behandeln
function artKey(v) { return !v || v === "neu" ? "ersterwerb" : v; }
function artName(v) { return AUSBILDUNGSARTEN[artKey(v)] || v; }
function artOptionen(gewaehlt) {
  return Object.entries(AUSBILDUNGSARTEN).map(([k, v]) => `<option value="${k}"${artKey(gewaehlt) === k ? " selected" : ""}>${v}</option>`).join("");
}
const KLASSEN = [["B", "B (Schalter)"], ["B78", "B78 (Automatik)"], ["B197", "B197 (Schaltkompetenz)"], ["BE", "BE"], ["B+BE", "B + BE"], ["C1", "C1"], ["C1E", "C1E"], ["C", "C"], ["CE", "CE"], ["BKF", "BKF"]];
function klassenOptionen(gewaehlt) {
  const liste = KLASSEN.slice();
  if (gewaehlt && !liste.some(([k]) => k === gewaehlt)) liste.push([gewaehlt, gewaehlt]);
  return `<option value="">–</option>` + liste.map(([k, n]) => `<option value="${esc(k)}"${gewaehlt === k ? " selected" : ""}>${esc(n)}</option>`).join("");
}
// Standardbetrag der Reaktivierung: 240 € (Vorgabe des Büros, 09.10.2026); einstellbar durch den Super-Admin, im Einzelfall je Zahlung änderbar
const REAKT_STANDARD = 240;
// K9: steht die Reaktivierung in der Preisliste, gilt der Preis vom Vertragsdatum des Schülers (alte Verträge behalten ihren Preis),
// ohne Schüler der Preis von heute; vor dem ersten Eintrag (oder ohne Preisliste) der alte Betrag aus den Einstellungen
function reaktBetragAlt() {
  const k = (S.fs && S.fs.konfiguration) || {};
  return Number(k.reaktivierungBetrag) > 0 ? Number(k.reaktivierungBetrag) : REAKT_STANDARD;
}
// Tag, dessen Preise für diesen Schüler gelten: Vertragsdatum; fehlt es, der Tag, an dem er angelegt wurde. Ohne diesen Rückfall träfe eine
// Preiserhöhung alle Schüler ohne Vertragsdatum sofort, obwohl bestehende Verträge ihren Preis behalten.
function schuelerPreisTag(s) {
  const v = String((s && s.vertrag_am) || "").slice(0, 10);
  if (v) return v;
  const e = s && s.erstellt_am ? new Date(s.erstellt_am) : null;
  return e && !isNaN(e) ? e.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }) : "";
}
function reaktBetrag(s) {
  const vd = s && typeof vdVon === "function" ? vdVon(s.id) : null; // R4 C: im Vertrag oder danach vereinbart geht vor der Preisliste
  if (vd && vd.reakt_cent != null) return vd.reakt_cent / 100;
  const tag = schuelerPreisTag(s) || KR.todayISO();
  let p = typeof preisAm === "function" ? preisAm("reaktivierung", null, null, tag) : undefined;
  if (p == null && s && !s.vertrag_am && S.preise) { // ohne Vertragsdatum: angelegt vor dem ersten Eintrag → der früheste Preis; damals „entfällt“ → der von heute (wie die Sperre)
    const erster = S.preise.filter((r) => r.art === "reaktivierung" && !r.klasse).sort(prOrdnen)[0];
    p = preisAm("reaktivierung", null, null, p === undefined && erster && erster.gueltig_ab <= KR.todayISO() ? erster.gueltig_ab : KR.todayISO());
  }
  // Prüf-Team K9: 0 € (Aktion) und „entfällt“ gelten wie eingetragen; nur ohne Eintrag (undefined) der alte Betrag
  return p === undefined ? reaktBetragAlt() : (p || 0);
}
// „entfällt“ statt „0 €“, wenn die Reaktivierung in der Preisliste heute entfällt (Prüf-Team Bedienung)
function reaktHeuteText() { return typeof preisAm === "function" && preisAm("reaktivierung", null, null, KR.todayISO()) === null ? "entfällt" : euro(reaktBetrag()); }
function reaktInPreisliste() { return typeof preisAm === "function" && preisAm("reaktivierung", null, null, "9999-12-31") !== undefined; }
/* K8 (🗣 23.11.): Zahlung ausstehend. Gesperrt = Reaktivierung überfällig (wie KR.reaktInfo) ODER das Büro hat „Zahlung ausstehend“ gedrückt
   (schueler.zahlung_gesperrt_seit/_grund). Gesperrte bekommen keine neuen künftigen Termine; bestehende bleiben. Keine automatische Sperre. */
const ZAHLUNG_MELDUNG = "Zahlung ausstehend – erst „Bezahlt“ eintragen.";
const ZAHLUNG_GRUENDE = ["Reaktivierung", "Rechnung offen"];
function zahlungSperre(s) { return s && s.zahlung_gesperrt_seit ? { seit: String(s.zahlung_gesperrt_seit).slice(0, 10), grund: String(s.zahlung_gesperrt_grund || "").trim() } : null; }
function bueroGesperrt(s) { return !!s && istAktiv(s) && (!!zahlungSperre(s) || !!KR.reaktInfo(s).gesperrt); } // Archiv: keine Sperre (wie der Server)
// Betrag der Reaktivierung je Schüler: kommt seit K9 aus reaktBetrag(s) (Preisliste zum Vertragsdatum)
function reaktBetragFuer(s) { return reaktBetrag(s); }
// Fehler der Datenbank verständlich: Sperre (P0001) und noch fehlende Spalten (Migration nicht eingespielt)
function dbFehlerText(err) {
  const m = (err && err.message) || "";
  if (/zahlung_gesperrt/.test(m) && /column|schema cache|does not exist|Could not find/i.test(m)) return "Datenbank noch nicht bereit (Zahlungssperre). Bitte später noch einmal versuchen.";
  if (/Zahlung ausstehend/.test(m)) return ZAHLUNG_MELDUNG;
  return window.KMELD ? KMELD.text(err) : m; // W33: englische Server-Texte als einfacher deutscher Satz (Original in der Konsole)
}
function zahlungPill(s) {
  const z = zahlungSperre(s);
  if (z && !istAktiv(s)) return `<span class="marke-pill rot" data-zahlungpill title="Zahlung offen seit ${esc(datumDE(z.seit))}${z.grund ? ": " + esc(z.grund) : ""} (Schüler im Archiv)">Zahlung offen</span>`; // R1/T2: auch im Archiv zeigen
  if (z) return `<span class="marke-pill rot" data-zahlungpill title="Zahlung ausstehend seit ${esc(datumDE(z.seit))}${z.grund ? ": " + esc(z.grund) : ""}">Zahlung ausstehend</span>`;
  return s && istAktiv(s) && KR.reaktInfo(s).gesperrt ? `<span class="marke-pill rot" data-zahlungpill title="Reaktivierung überfällig, Zahlung ausstehend">Reaktivierung offen</span>` : "";
}
async function setzeZahlungSperre(id, seit, grund, text, vorher, nachher) {
  const s = S.schueler.find((x) => x.id === id);
  if (!s) return false;
  const alt = vorher || { seit: s.zahlung_gesperrt_seit || null, grund: s.zahlung_gesperrt_grund || null };
  const res = await supa.from("schueler").update({ zahlung_gesperrt_seit: seit, zahlung_gesperrt_grund: grund }).eq("id", id).select("*");
  if (res.error) { toast("Nicht gespeichert: " + dbFehlerText(res.error), true); return false; }
  if (!res.data || !res.data.length) { toast("Nicht gespeichert: keine Berechtigung für diesen Schüler", true); return false; }
  if (!!res.data[0].zahlung_gesperrt_seit !== !!seit) { toast("Nicht gespeichert: Nur Büro und Leitung dürfen die Zahlung vermerken.", true); return false; }
  Object.assign(s, res.data[0]);
  zeichne();
  if (!vorher) toastUndo(text, async () => { await setzeZahlungSperre(id, alt.seit, alt.grund, "", alt); if (nachher) nachher(); toast("Zurückgenommen"); });
  return true;
}
// Dialog: kurzer Grund (freiwillig, Vorschläge zum Antippen), Knopf sperrt sofort, danach „Rückgängig“ (kein Bestätigen-Fenster)
function zahlungAusstehendDialog(id, nachher) {
  const s = S.schueler.find((x) => x.id === id);
  if (!s) return;
  const body = `<p>Für <b>${esc(s.name)}</b> werden keine neuen Termine mehr angelegt, bis „Bezahlt“ eingetragen ist. Bestehende Termine bleiben.</p>
    <div class="formular"><div class="voll zahl-gruende">${ZAHLUNG_GRUENDE.map((g) => `<button type="button" class="knopf klein" data-zgrund="${esc(g)}">${esc(g)}</button>`).join("")}</div>
    <label class="voll">Grund (freiwillig)<input type="text" name="grund" maxlength="120" placeholder="z. B. Rechnung offen"></label></div>`;
  const dlg = oeffneDialog(`Zahlung ausstehend: ${s.name}`, body, async (form) => {
    const grund = form.grund.value.trim() || null;
    const ok = await setzeZahlungSperre(id, new Date().toISOString(), grund, `${s.name}: Zahlung ausstehend vermerkt`, null, nachher);
    if (ok && nachher) nachher();
    return ok;
  }, "Zahlung ausstehend");
  dlg.querySelectorAll("[data-zgrund]").forEach((b) => b.addEventListener("click", () => { dlg.querySelector("input[name=grund]").value = b.dataset.zgrund; }));
}
async function zahlungBezahlt(id, nachher) {
  const s = S.schueler.find((x) => x.id === id);
  if (!s) return;
  const ok = await setzeZahlungSperre(id, null, null, `${s.name}: Bezahlt eingetragen`, null, nachher);
  if (ok && nachher) nachher();
}
// Block in der Schüler-Akte und die Knöpfe in Listen
function zahlungKnoepfe(s, o) {
  if (!s) return "";
  const z = zahlungSperre(s), bezahlt = `<button class="knopf klein haupt" data-zbezahlt="${esc(s.id)}" type="button">Bezahlt</button>`;
  if (!istAktiv(s)) return z ? bezahlt : `<button class="knopf klein" data-zsperre="${esc(s.id)}" type="button">Zahlung offen</button>`; // Archiv: Vermerk setzen und löschen können (R1/T2: Geld geht nicht verloren)
  const r = KR.reaktInfo(s);
  const reakt = r.gesperrt && !(o && o.ohneReakt) ? `<button class="knopf klein haupt" data-zreakt="${esc(s.id)}" type="button">Reaktivierung bezahlt${o && o.kurz ? "" : ` (${esc(euro(reaktBetragFuer(s)))})`}</button>` : "";
  if (z) return bezahlt + reakt;
  if (r.gesperrt) return reakt; // nur Reaktivierung überfällig: die Handlung ist „Reaktivierung bezahlt“
  return `<button class="knopf klein" data-zsperre="${esc(s.id)}" type="button">Zahlung offen</button>`;
}
function zahlBlockHTML(x) {
  const z = zahlungSperre(x), r = istAktiv(x) ? KR.reaktInfo(x) : { gesperrt: false };
  let t = "";
  if (z && istAktiv(x)) t += `<p class="fl-warnung abgelaufen" data-zahlungtext>Zahlung ausstehend seit ${esc(datumDE(z.seit))}${z.grund ? ": " + esc(z.grund) : ""}. Keine neuen Termine, bis „Bezahlt“ eingetragen ist.</p>`;
  else if (z) t += `<p class="fl-warnung" data-zahlungtext>Zahlung offen seit ${esc(datumDE(z.seit))}${z.grund ? ": " + esc(z.grund) : ""}. Der Schüler ist im Archiv, der Vermerk sperrt nichts. Mit „Bezahlt“ wird er gelöscht.</p>`;
  if (r.gesperrt) t += `<p class="fl-warnung abgelaufen" data-zahlungtext>Zahlung ausstehend: Reaktivierung überfällig seit ${esc(datumDE(r.faellig))}. Keine neuen Termine, bis sie bezahlt ist.</p>`;
  return `${t}<div class="knopfreihe">${zahlungKnoepfe(x)}</div>`;
}
function bindeZahlBlock(dlg, id) {
  const block = dlg.querySelector("#zahlBlock");
  if (!block) return;
  const neu = () => { const x = S.schueler.find((y) => y.id === id); if (x) { block.innerHTML = zahlBlockHTML(x); bind(); } if (typeof zmNeuZeichnen === "function") zmNeuZeichnen(id); }; // Werkstatt 11: Mail-Knöpfe hängen an der Sperre
  const bind = () => {
    block.querySelectorAll("[data-zsperre]").forEach((b) => b.addEventListener("click", () => zahlungAusstehendDialog(id, neu)));
    block.querySelectorAll("[data-zbezahlt]").forEach((b) => b.addEventListener("click", () => zahlungBezahlt(id, neu)));
    block.querySelectorAll("[data-zreakt]").forEach((b) => b.addEventListener("click", () => zahlungErhalten(id, neu)));
  };
  bind();
}
function bindeZahlKnoepfe(ziel) {
  ziel.querySelectorAll("[data-zsperre]").forEach((b) => b.addEventListener("click", () => zahlungAusstehendDialog(b.dataset.zsperre)));
  ziel.querySelectorAll("[data-zbezahlt]").forEach((b) => b.addEventListener("click", () => zahlungBezahlt(b.dataset.zbezahlt)));
  ziel.querySelectorAll("[data-zreakt]").forEach((b) => b.addEventListener("click", () => zahlungErhalten(b.dataset.zreakt)));
}
// Wer im Büro bedient: Namen für „Wer bist du?“ (einstellbar durch den Super-Admin)
const PERSONEN_STANDARD = []; // keine festen Namen im Code: Büro-Personen kommen aus der Datenbank oder aus konfiguration.bueroPersonen
function bueroPersonen() {
  const akt = aktivePersonen().map((p) => p.name);
  if (akt.length) return akt;
  const k = (S.fs && S.fs.konfiguration) || {};
  const l = Array.isArray(k.bueroPersonen) ? k.bueroPersonen.map((x) => String(x).trim()).filter(Boolean) : [];
  return l.length ? l : PERSONEN_STANDARD;
}
// Inaktive Schüler (z. B. bestanden): zählen nicht bei Fristen, Reaktivierung und Auswahllisten
function istAktiv(x) { return !x.inaktiv_seit; }
function aktiveSchueler() { return S.schueler.filter(istAktiv); }
/* Warteliste: Der Fahrlehrer hat „wartet auf Theorie“ oder „Praxis-Warteliste“ gesetzt und es gibt weder neue Fahrstunden noch einen
   Prüfungstermin. Wartende zählen nicht in der Auslastung. Die Regel steht in kompass-rechnen.js (wartetInfo), die App nutzt dieselbe. */
const WARTE_TEXT = { theorie: "wartet auf Theorie", nach_theorie: "Theorie bestanden, wartet auf Fahrstunden", praxis: "wartet auf Praxisprüfung" };
let wartIndex = null;
function wartDaten() {
  if (wartIndex) return wartIndex;
  const heute = KR.todayISO(), fahr = {}, pruef = {};
  for (const t of S.termine) {
    if (!t.schueler_id) continue;
    if (KR.FAHR_ARTEN.includes(t.art) && t.status !== "abgebrochen" && t.status !== "nicht erschienen") { const z = t.datum + "T" + (t.von || "23:59"); if (!fahr[t.schueler_id] || z > fahr[t.schueler_id]) fahr[t.schueler_id] = z; }
    if (t.art === "pruefung" && t.datum >= heute && t.status !== "abgesagt") pruef[t.schueler_id] = true;
  }
  for (const p of S.pruefungstermine) if (p.art === "praxis" && p.datum >= heute && !["abgesagt", "bestanden", "nicht_bestanden"].includes(p.status)) pruef[p.schueler_id] = true;
  wartIndex = { fahr, pruef };
  return wartIndex;
}
function wartetArt(x) {
  if (!istAktiv(x)) return "";
  const d = wartDaten();
  return KR.wartetInfo(x.ausbildung || {}, { pruefungstermin: !!d.pruef[x.id], fahrstundeNach: (iso) => !!d.fahr[x.id] && d.fahr[x.id] > iso, theorieBestanden: !!x.theorie_bestanden_am });
}
function arbeitendeSchueler() { return aktiveSchueler().filter((x) => !wartetArt(x)); }
function wartendeSchueler() { return aktiveSchueler().filter((x) => wartetArt(x)); }
// Vertragsdatum fehlt (Reaktivierung lässt sich nicht berechnen). Auch wenn sie heute entfällt (Fable-Hinweis W15):
// ändert sich die Preisliste, braucht das Büro das Datum wieder.
function ohneVertragsdatum(s, r) { return r.stufe === "ohne_datum" || (r.stufe === "entfaellt" && !!s && s.reakt_status !== "befreit" && !KR.reaktFaellig(s)); }
function zaehleFristen() {
  const heute = KR.todayISO();
  const z = { gesperrt: 0, pruefen: 0, bald: 0, theorie: 0, ohneDatum: 0, handeln: 0, antragAb: 0, antragBald: 0, fristAb: 0, fristBald: 0, umAb: 0, umBald: 0, umPruefen: 0, gesperrtSeit: "", antragAbSeit: "" };
  const frueher = (alt, neu) => !neu || (alt && alt <= neu) ? alt : neu; // ältestes Datum für „seit“
  for (const s of aktiveSchueler()) {
    const r = KR.reaktInfo(s, heute), t = KR.theorieInfo(s, heute);
    if (r.stufe === "gesperrt") { z.gesperrt++; z.gesperrtSumme = (z.gesperrtSumme || 0) + reaktBetrag(s); z.gesperrtSeit = frueher(z.gesperrtSeit, r.faellig); }
    else if (r.stufe === "pruefen_faellig") z.pruefen++;
    else if (r.stufe === "bald") z.bald++;
    if (ohneVertragsdatum(s, r)) z.ohneDatum++;
    if (t.stufe === "abgelaufen" || t.stufe === "bald" || t.stufe === "demnaechst") z.theorie++;
    const a = KR.antragInfo(s, heute);
    if (a.stufe === "abgelaufen") { z.antragAb++; z.antragAbSeit = frueher(z.antragAbSeit, a.ablauf); }
    else if (a.stufe === "bald") z.antragBald++;
    const tf = KR.theorieFristInfo(s, heute), u = KR.umschreibInfo(s, heute);
    if (tf.stufe === "abgelaufen") z.fristAb++; else if (tf.stufe === "bald") z.fristBald++;
    if (u.stufe === "abgelaufen") z.umAb++; else if (u.stufe === "bald") z.umBald++; else if (u.stufe === "land_pruefen" || u.stufe === "ohne_datum") z.umPruefen++;
  }
  z.manuell = aktiveSchueler().filter((s) => zahlungSperre(s) && KR.reaktInfo(s, heute).stufe !== "gesperrt" && KR.reaktInfo(s, heute).stufe !== "pruefen_faellig").length;
  z.handeln = z.manuell + z.gesperrt + z.pruefen + z.antragAb + z.fristAb + z.umAb + z.umBald;
  z.laeuftAb = laeuftBaldListe(heute).length; // W15: Reiter „Läuft bald ab“ (#fristen?ansicht=bald)
  return z;
}
const REAKT_TEXT = {
  gesperrt: ["rot", "überfällig, gesperrt"], pruefen_faellig: ["rot", "fällig, in CCD prüfen"], bald: ["gelb", "bald fällig"],
  get demnaechst() { return ["blau", `in ${fristWerte().reaktivierung.vorwarn_tage} Tagen`]; }, ok: ["gruen", "bezahlt"], befreit: ["", "befreit"], ohne_datum: ["", "Vertragsdatum fehlt"],
  entfaellt: ["", "entfällt"] // W15: laut Preisliste heute oder am Vertragstag frei – keine Fälligkeit, keine Sperre
};
/* W15: Regel der Reaktivierung vom Server (rpc reakt_regel, dieselbe Regel wie die Sperre in der Datenbank, ohne Preise).
   Fehlt die Funktion (Datenbank-Update noch nicht da): alte Regel (12 Monate, „entfällt“ zählt nicht) – wie der Server dann auch.
   Ein kurzer Ladefehler behält die zuletzt geladene Regel. */
function reaktRegelFehlt(err) { return !!err && (["PGRST202", "42883"].includes(err.code) || /could not find the function|does not exist|rpc fehlt/i.test(String(err.message || ""))); }
function uebernimmReaktRegel(res) {
  if (res && !res.error) { KR.setzeReaktRegel(res.data || null); S.reaktRegelGeladen = true; return; }
  if (!S.reaktRegelGeladen || reaktRegelFehlt(res && res.error)) { KR.setzeReaktRegel(null); S.reaktRegelGeladen = false; }
}
function holeReaktRegel(fsId) {
  try { return Promise.resolve(supa.rpc("reakt_regel", { p_fs: fsId })).then((r) => r, (e) => ({ data: null, error: e || { message: "Netz" } })); }
  catch (e) { return Promise.resolve({ data: null, error: e }); }
}
// Nach einer Änderung der Reaktivierung in der Preisliste: Regel sofort neu holen (der Server sperrt sofort nach der neuen Liste)
async function ladeReaktRegelNeu() {
  const fsId = S.fsId, res = await holeReaktRegel(fsId);
  if (fsId !== S.fsId) return;
  uebernimmReaktRegel(res);
  zeichne();
}
// „fällig 12 Monate nach Vertragsabschluss und dann jährlich“ – mit den Monaten der Regel
function reaktRegelText() {
  const m = KR.reaktMonate();
  return `fällig ${m} Monate nach Vertragsabschluss und dann ${m === 12 ? "jährlich" : "alle " + m + " Monate"}`;
}
// Stufe „ok“ heißt: nichts fällig; „bezahlt“ steht nur bei Schülern, deren Zahlung das Büro eingetragen hat
function reaktText(s, r) {
  if (r.stufe === "ok" && s.reakt_status !== "bezahlt") return ["gruen", "nichts fällig"];
  return REAKT_TEXT[r.stufe];
}
const THEORIE_TEXT = { abgelaufen: ["rot", "abgelaufen"], bald: ["gelb", "läuft bald ab"], get demnaechst() { return ["blau", `in ${fristWerte().theorie.vorwarn_tage} Tagen`]; }, ok: ["gruen", "gültig"], ohne_datum: ["", "–"] };
function fristenParam(name) {
  const m = location.hash.match(new RegExp("[?&]" + name + "=([^&]*)"));
  if (!m) return "";
  try { return decodeURIComponent(m[1].replace(/\+/g, " ")); } catch (e) { return ""; } // URLSearchParams schreibt Leerzeichen als „+“; kaputte Adresse ignorieren
}
const FRISTEN_ANSICHTEN = [["handeln", "Handlungsbedarf"], ["bald", "Läuft bald ab"], ["alle", "Alle Schüler"], ["ohne", "Ohne Vertragsdatum"], ["theorie", "Theorie-Fristen"], ["antrag", "Antrag & Frist"], ["umschreiber", "Umschreiber"]];
const FRIST_TEXT = { abgelaufen: ["rot", "Behörden-Frist Theorie abgelaufen"], bald: ["gelb", "Behörden-Frist Theorie bald"], get demnaechst() { return ["blau", `Behörden-Frist Theorie in ${fristWerte().behoerde.vorwarn_tage} Tagen`]; }, ok: ["gruen", "Behörden-Frist Theorie ok"], erledigt: ["gruen", "Theorie bestanden"], ohne_datum: ["", "–"] };
const UMSCHREIB_TEXT = { abgelaufen: ["rot", "darf nicht mehr fahren"], bald: ["gelb", "darf bald nicht mehr fahren"], ok: ["gruen", "darf fahren"], ohne_datum: ["gelb", "Wohnsitz-Datum fehlt"], eu: ["gruen", "EU/EWR, keine Frist"], kein: ["", "Führerschein fehlt"], land_pruefen: ["gelb", "Land prüfen"] };
const ANTRAG_TEXT = { abgelaufen: ["rot", "abgelaufen, neu stellen"], bald: ["gelb", "läuft bald ab"], ok: ["gruen", "gültig"], ohne_datum: ["", "Antragsdatum fehlt"] };
const REAKT_RANG = { gesperrt: 0, pruefen_faellig: 1, bald: 2, demnaechst: 3, ohne_datum: 4, ok: 5, befreit: 6, entfaellt: 7 };
/* W15 S2 (🗣 Serband 24.11.2026: „Es soll angezeigt werden, bei wem was abläuft“): alles, was bald abläuft, in EINER Liste
   nach Datum – Schüler und Fahrlehrer. Nur, was noch nicht abgelaufen ist (Abgelaufenes steht unter „Handlungsbedarf“).
   Gleiche Regeln und Warnzeiten wie die anderen Reiter (W15 S3: aus den Einstellungen, Thema „Fristen“; Standard:
   Reaktivierung, Theorie und Theorie-Frist der Behörde 30/60 Tage, Führerscheinantrag 60, Umschreiber 30, Fahrlehrer 90).
   stufe: die der Frist selbst – bald (gelb, innerhalb der Warnzeit) | demnaechst (blau, innerhalb der Vorwarnung). */
function laeuftBaldListe(heute) {
  heute = heute || KR.todayISO();
  const liste = [];
  const dazu = (o) => { if (o.datum && typeof o.tage === "number" && o.tage >= 0) liste.push(Object.assign(o, { datum: String(o.datum).slice(0, 10), stufe: o.stufe === "demnaechst" ? "demnaechst" : "bald" })); };
  for (const s of aktiveSchueler()) {
    const r = KR.reaktInfo(s, heute), t = KR.theorieInfo(s, heute), a = KR.antragInfo(s, heute), tf = KR.theorieFristInfo(s, heute), u = KR.umschreibInfo(s, heute);
    const wer = () => ({ wer: "schueler", id: s.id, name: s.name, unter: lehrerName(s.fahrlehrer_id) });
    if (r.stufe === "bald" || r.stufe === "demnaechst") dazu(Object.assign(wer(), { art: "reaktivierung", was: "Reaktivierung wird fällig", datum: r.faellig, tage: r.tage, stufe: r.stufe }));
    if (t.stufe === "bald" || t.stufe === "demnaechst") dazu(Object.assign(wer(), { art: "theorie", was: t.grund === "praxis" ? "Theorieprüfung läuft ab (Praxisprüfung bis dahin)" : "Theorieunterricht läuft ab", datum: t.ablauf, tage: t.tage, stufe: t.stufe }));
    if (a.stufe === "bald") dazu(Object.assign(wer(), { art: "antrag", was: "Führerscheinantrag läuft ab", datum: a.ablauf, tage: a.tage }));
    if (tf.stufe === "bald" || tf.stufe === "demnaechst") dazu(Object.assign(wer(), { art: "behoerde", was: "Theorieprüfung bestehen bis (Frist der Behörde)", datum: tf.ablauf, tage: tf.tage, stufe: tf.stufe }));
    if (u.stufe === "bald") dazu(Object.assign(wer(), { art: "umschreiber", was: "Ausländischer Führerschein gilt nur noch bis", datum: u.bis, tage: u.tage }));
  }
  for (const l of S.lehrer.filter((y) => y.aktiv !== false)) {
    for (const x of KR.fahrlehrerFristen(l, heute)) if (x.stufe === "bald") dazu({ wer: "fahrlehrer", id: l.id, name: l.name || l.email, unter: "Fahrlehrer", art: "fahrlehrer", frist: x.key, was: x.titel + " läuft ab", datum: x.bis, tage: x.tage });
  }
  return liste.sort((x, y) => x.datum.localeCompare(y.datum) || String(x.name || "").localeCompare(String(y.name || ""), "de") || x.art.localeCompare(y.art));
}
// W15 S4: Reaktivierung in „Läuft bald ab“ – Knopf „Erinnern“ (Zweitknopf, kurz: passt auch am Handy quer; öffnet die Akte mit dem Mail-Formular) und
// der Haken der letzten Erinnerung im aktuellen Modus (Test/Echt), damit niemand doppelt erinnert
// W15 S5: dazu Theorie, Antrag, Behörden-Frist und Umschreiber (Erinnerung ohne Zahlung, Akte → „Erinnerung per Mail“)
const BALD_OHNE_ZAHLUNG = ["theorie", "antrag", "behoerde", "umschreiber"];
function baldErinnernKnopf(x) {
  if (x.wer !== "schueler") return "";
  const s = S.schueler.find((y) => y.id === x.id);
  if (x.art === "reaktivierung") return typeof zmErinnernKann === "function" && zmErinnernKann(s) ? `<button class="knopf klein" type="button" data-balderinnern="${esc(x.id)}" data-baldart="reaktivierung" aria-label="Erinnerung per Mail schicken" title="Erinnerung per Mail schicken">Erinnern</button>` : "";
  if (BALD_OHNE_ZAHLUNG.includes(x.art) && typeof emKann === "function" && emKann(s, x.art)) return `<button class="knopf klein" type="button" data-balderinnern="${esc(x.id)}" data-baldart="${esc(x.art)}" aria-label="Erinnerung per Mail schicken" title="Erinnerung per Mail schicken">Erinnern</button>`;
  return "";
}
function baldErinnert(x) {
  if (x.wer !== "schueler" || typeof zmDarf !== "function" || !zmDarf()) return "";
  if (BALD_OHNE_ZAHLUNG.includes(x.art) && typeof emLetzte === "function") {
    const e = emLetzte(x.id, x.art);
    return e ? `<div class="unter" data-balderinnert>✓ erinnert am ${esc(datumDE(String(e.gesendet_am || e.angelegt_am || "").slice(0, 10)))}${e.modus === "test" ? " (Test)" : ""}</div>` : "";
  }
  if (x.art !== "reaktivierung" || typeof zmLetzte !== "function") return "";
  const m = zmLetzte(x.id, "reaktivierung");
  return m ? `<div class="unter" data-balderinnert>✓ erinnert am ${esc(datumDE(String(m.gesendet_am || m.angelegt_am || "").slice(0, 10)))}${m.modus === "test" ? " (Test)" : ""}</div>` : "";
}
function noch(tage) { return tage === 0 ? "heute" : tage === 1 ? "morgen" : `in ${tage} Tagen`; }
function renderFristen() {
  const heute = KR.todayISO();
  const ansicht = FRISTEN_ANSICHTEN.some(([id]) => id === fristenParam("ansicht")) ? fristenParam("ansicht") : "handeln";
  const suche = (fristenParam("suche") || "").trim().toLowerCase();
  const f = zaehleFristen();
  const kacheln = `<div class="kacheln">
    <div class="kachel${f.gesperrt ? " rot" : ""}"><div class="wert">${euro((f.gesperrtSumme || 0))}</div><div class="name">offen: ${f.gesperrt} Reaktivierung${f.gesperrt === 1 ? "" : "en"} überfällig</div></div>
    <div class="kachel${f.pruefen ? " rot" : ""}"><div class="wert">${f.pruefen}</div><div class="name">fällig, noch nicht geprüft</div></div>
    <div class="kachel${f.bald ? " gold" : ""}"><div class="wert">${f.bald}</div><div class="name">in ${fristWerte().reaktivierung.bald_tage} Tagen fällig</div></div>
    <div class="kachel"><div class="wert">${f.ohneDatum}</div><div class="name">ohne Vertragsdatum</div></div>
    <div class="kachel${f.antragAb ? " rot" : (f.antragBald ? " gold" : "")}"><div class="wert">${f.antragAb + f.antragBald}</div><div class="name">Führerscheinanträge abgelaufen oder bald (${f.antragAb} abgelaufen)</div></div>
    <a class="kachel" href="#fristen?ansicht=bald" data-kachelbald><div class="wert">${f.laeuftAb}</div><div class="name">läuft bald ab, ansehen</div></a>
    ${f.fristAb + f.fristBald + f.umAb + f.umBald ? `<a class="kachel${f.fristAb || f.umAb ? " rot" : " gold"}" href="#fristen?ansicht=${f.fristAb + f.fristBald ? "antrag" : "umschreiber"}"><div class="wert">${f.fristAb + f.fristBald + f.umAb + f.umBald}</div><div class="name">Theorie-Frist oder Umschreiber-Frist abgelaufen oder bald</div></a>` : ""}
  </div>`;
  let liste = aktiveSchueler().map((s) => ({ s, r: KR.reaktInfo(s, heute), t: KR.theorieInfo(s, heute), a: KR.antragInfo(s, heute), tf: KR.theorieFristInfo(s, heute), u: KR.umschreibInfo(s, heute) }));
  if (ansicht === "handeln") liste = liste.filter((x) => ["gesperrt", "pruefen_faellig", "bald"].includes(x.r.stufe) || ["abgelaufen", "bald"].includes(x.t.stufe) || x.a.stufe === "abgelaufen"
    || ["abgelaufen", "bald"].includes(x.tf.stufe) || x.u.stufe === "bald" || x.u.stufe === "abgelaufen" || !!zahlungSperre(x.s));
  const ohneAntrag = liste.filter((x) => x.a.stufe === "ohne_datum").length;
  if (ansicht === "antrag") liste = liste.filter((x) => x.a.stufe !== "ohne_datum" || !["ohne_datum", "erledigt"].includes(x.tf.stufe));
  if (ansicht === "umschreiber") liste = liste.filter((x) => istUmschreiber(x.s));
  if (ansicht === "ohne") liste = liste.filter((x) => ohneVertragsdatum(x.s, x.r));
  if (ansicht === "theorie") liste = liste.filter((x) => x.t.stufe !== "ohne_datum");
  if (suche) liste = liste.filter((x) => (x.s.name || "").toLowerCase().includes(suche) || (x.s.telefon || "").replace(/\s/g, "").includes(suche.replace(/\s/g, ""))
    || (x.s.bewerbernummer || "").toLowerCase().replace(/\s/g, "").includes(suche.replace(/\s/g, "")));
  const ANTRAG_RANG = { abgelaufen: 0, bald: 1, ok: 2, ohne_datum: 3 };
  if (ansicht === "theorie") liste.sort((a, b) => (a.t.tage ?? 99999) - (b.t.tage ?? 99999));
  else if (ansicht === "umschreiber") liste.sort((a, b) => (a.u.tage ?? 99999) - (b.u.tage ?? 99999) || String(a.s.name).localeCompare(String(b.s.name), "de"));
  else if (ansicht === "antrag") liste.sort((a, b) => (ANTRAG_RANG[a.a.stufe] - ANTRAG_RANG[b.a.stufe]) || ((a.a.tage ?? 99999) - (b.a.tage ?? 99999)) || String(a.s.name).localeCompare(String(b.s.name), "de"));
  else liste.sort((a, b) => (REAKT_RANG[a.r.stufe] - REAKT_RANG[b.r.stufe]) || ((a.r.tage ?? 99999) - (b.r.tage ?? 99999)) || String(a.s.name).localeCompare(String(b.s.name), "de"));
  const tabs = FRISTEN_ANSICHTEN.map(([id, name]) => `<a class="tab" href="#fristen?ansicht=${id}"${id === ansicht ? ' aria-current="page"' : ""}>${name}</a>`).join("");
  const antragZeilen = ansicht !== "antrag" ? "" : liste.map(({ s, a, tf }) => {
    const [af, at] = ANTRAG_TEXT[a.stufe], [ff, ft] = FRIST_TEXT[tf.stufe];
    return `<tr>
      <td><b>${esc(s.name)}</b><div class="unter">${esc(artName(s.ausbildungsart))}${s.klasse ? ", " + esc(s.klasse) : ""}</div><div class="unter nur-unter">${esc(lehrerName(s.fahrlehrer_id))}</div></td>
      <td class="nur-sehr-breit">${esc(lehrerName(s.fahrlehrer_id))}</td>
      <td class="zeitspalte">${s.antrag_am ? esc(datumDE(s.antrag_am)) : '<span class="leise">fehlt</span>'}</td>
      <td class="zeitspalte">${a.ablauf ? esc(datumDE(a.ablauf)) : "–"}${a.grund === "theorie" ? '<div class="unter">verlängert durch Theorie</div>' : ""}</td>
      <td><span class="marke-pill ${af}">${at}</span>${s.theorie_frist_bis ? `<div class="unter"><span class="marke-pill ${ff}">${ft}</span> ${esc(datumDE(s.theorie_frist_bis))}</div>` : ""}</td>
      <td class="aktionen"><div class="aktionen-box">${a.stufe === "abgelaufen" || a.stufe === "bald" ? `<button class="knopf klein haupt" data-antragneu="${esc(s.id)}" type="button">Neu eingereicht</button>` : ""}${typeof agFristKnopf !== "function" ? "" : a.stufe === "abgelaufen" || a.stufe === "bald" ? agFristKnopf("antrag", "schueler", s.id, String(a.ablauf).slice(0, 10), a.stufe === "bald" ? "Führerscheinantrag läuft ab" : "Führerscheinantrag abgelaufen") : ""}<button class="knopf klein" data-fristen="${esc(s.id)}" type="button">Bearbeiten</button></div></td>
    </tr>`;
  }).join("");
  const baldListe = ansicht !== "bald" ? [] : laeuftBaldListe(heute).filter((x) => !suche || String(x.name || "").toLowerCase().includes(suche)
    || (x.wer === "schueler" && (() => { const s = S.schueler.find((y) => y.id === x.id) || {}; return (s.telefon || "").replace(/\s/g, "").includes(suche.replace(/\s/g, "")) || (s.bewerbernummer || "").toLowerCase().replace(/\s/g, "").includes(suche.replace(/\s/g, "")); })()));
  // Am Handy wird jede Zeile eine Karte (buero.css, [data-baldliste]): Name und „Noch“ oben, darunter Was und Datum, Knopf über die ganze Breite
  const baldZeilen = baldListe.map((x) => `<tr data-bald="${esc(x.art)}">
      <td class="bald-wer"><b>${esc(x.name || "–")}</b><div class="unter">${esc(x.unter || "")}</div></td>
      <td class="bald-was">${esc(x.was)}${baldErinnert(x)}</td>
      <td class="zeitspalte bald-am">${esc(datumDE(x.datum))}</td>
      <td class="bald-noch"><span class="marke-pill ${x.stufe === "bald" ? "gelb" : "blau"}">${esc(noch(x.tage))}</span></td>
      <td class="aktionen bald-akte"><div class="aktionen-box">${baldErinnernKnopf(x)}<button class="knopf klein" type="button" data-baldakte="${esc(x.id)}" data-baldwer="${esc(x.wer)}">Akte öffnen</button>${typeof agFristKnopf === "function" ? agFristKnopf(x.frist ? x.art + "." + x.frist : x.art, x.wer, x.id, x.datum, x.was) : ""}</div></td>
    </tr>`).join("");
  const umschreibZeilen = ansicht !== "umschreiber" ? "" : liste.map(({ s, u }) => {
    const [uf, ut] = UMSCHREIB_TEXT[u.stufe];
    const laender = [...new Set((s.auslands_fs || []).map((f) => f.land).filter(Boolean))];
    return `<tr>
      <td><b>${esc(s.name)}</b><div class="unter">${esc(lehrerName(s.fahrlehrer_id))}</div></td>
      <td>${laender.length ? esc(laender.join(", ")) : '<span class="leise">fehlt</span>'}${u.drittstaat ? '<div class="unter">außerhalb der EU</div>' : ""}</td>
      <td class="zeitspalte nur-breit">${s.wohnsitz_de_seit ? esc(datumDE(s.wohnsitz_de_seit)) : '<span class="leise">–</span>'}</td>
      <td><span class="marke-pill ${uf}">${ut}</span>${u.bis ? `<div class="unter">${u.tage < 0 ? "seit " : "bis "}${esc(datumDE(u.bis))}</div>` : ""}</td>
      <td class="nur-breit">${s.uebersetzung_vorhanden ? '<span class="marke-pill gruen">liegt vor</span>' : '<span class="leise">nein</span>'}</td>
      <td class="aktionen"><div class="aktionen-box">${typeof agFristKnopf !== "function" ? "" : u.stufe === "abgelaufen" || u.stufe === "bald" ? agFristKnopf("umschreiber", "schueler", s.id, String(u.bis).slice(0, 10), u.stufe === "bald" ? "Ausländischer Führerschein läuft aus" : "Ausländischer Führerschein gilt nicht mehr") : ""}<button class="knopf klein" data-umschueler="${esc(s.id)}" type="button">Bearbeiten</button></div></td>
    </tr>`;
  }).join("");
  const zeilen = liste.map(({ s, r, t, a, tf, u }) => {
    const [rf, rt] = reaktText(s, r);
    const [tfarbe, tt] = THEORIE_TEXT[t.stufe];
    const rDatum = r.faellig ? `<div class="unter">${r.tage < 0 ? "seit " + datumDE(r.faellig) : "am " + datumDE(r.faellig)}</div>`
      : r.stufe === "entfaellt" && ohneVertragsdatum(s, r) ? '<div class="unter" data-ohnedatum>Vertragsdatum fehlt</div>' : ""; // W15 S3: Grund, warum er unter „Ohne Vertragsdatum“ steht
    const tDatum = t.ablauf ? `<div class="unter">${t.tage < 0 ? "seit " : "bis "}${datumDE(t.ablauf)}${t.grund === "praxis" ? " (Praxisprüfung)" : ""}</div>` : "";
    let zahlen = (r.stufe === "gesperrt" || r.stufe === "pruefen_faellig" || r.stufe === "bald")
      ? `<button class="knopf klein haupt" data-zahlung="${esc(s.id)}" type="button">${euro(reaktBetrag(s))} erhalten</button>` : "";
    if (r.stufe === "pruefen_faellig") zahlen += `<button class="knopf klein" data-nichtbezahlt="${esc(s.id)}" type="button">Nicht bezahlt</button>`;
    zahlen += zahlungKnoepfe(s, { ohneReakt: true }); // „… erhalten“ steht schon da
    return `<tr>
      <td><b>${esc(s.name)}</b><div class="unter">${esc(artName(s.ausbildungsart))}${s.klasse ? ", " + esc(s.klasse) : ""}<span class="nur-schmal">, Vertrag ${s.vertrag_am ? esc(datumDE(s.vertrag_am)) : "fehlt"}</span></div>${zahlungSperre(s) ? `<div class="unter">${zahlungPill(s)}${zahlungSperre(s).grund ? " " + esc(zahlungSperre(s).grund) : ""}, seit ${esc(datumDE(zahlungSperre(s).seit))}</div>` : ""}</td>
      <td>${esc(lehrerName(s.fahrlehrer_id))}</td>
      <td class="zeitspalte nur-breit">${s.vertrag_am ? esc(datumDE(s.vertrag_am)) : '<span class="leise">fehlt</span>'}</td>
      <td><span class="marke-pill ${rf}">${rt}</span>${rDatum}</td>
      <td><span class="marke-pill ${tfarbe}">${tt}</span>${tDatum}${tf.stufe === "abgelaufen" || tf.stufe === "bald" ? `<div class="unter"><span class="marke-pill ${FRIST_TEXT[tf.stufe][0]}">${FRIST_TEXT[tf.stufe][1]}</span> ${esc(datumDE(tf.ablauf))}</div>` : ""}${u.stufe === "abgelaufen" || u.stufe === "bald" ? `<div class="unter"><span class="marke-pill ${UMSCHREIB_TEXT[u.stufe][0]}">Umschreiber: ${UMSCHREIB_TEXT[u.stufe][1]}</span></div>` : ""}${a.stufe === "abgelaufen" || a.stufe === "bald" ? `<div class="unter"><span class="marke-pill ${ANTRAG_TEXT[a.stufe][0]}">Antrag ${a.stufe === "abgelaufen" ? "abgelaufen" : "bis " + esc(datumDE(a.ablauf))}</span></div>` : ""}</td>
      <td class="aktionen"><div class="aktionen-box">${zahlen}${typeof agFristAusZeile === "function" ? agFristAusZeile({ s, r, t, a, tf, u }) : ""}<button class="knopf klein" data-fristen="${esc(s.id)}" type="button">Bearbeiten</button></div></td>
    </tr>`;
  }).join("");
  return kacheln + `<div class="karte">
    <div class="karte-kopf"><div class="tabs">${tabs}</div>
      <input type="search" class="suche" id="fristenSuche" placeholder="Name, Telefon, Bewerbernr." value="${esc(fristenParam("suche"))}" aria-label="Schüler suchen"></div>
    ${ansicht === "antrag" ? (liste.length ? `<table class="tabelle"><thead><tr><th>Schüler</th><th class="nur-sehr-breit">Fahrlehrer</th><th>Eingereicht</th><th>Gültig bis</th><th>Status</th><th></th></tr></thead><tbody>${antragZeilen}</tbody></table><p class="leise klein">Der Führerscheinantrag bei der Führerscheinstelle gilt ${fristWerte().antrag.monate} Monate. Nach bestandener Theorieprüfung gilt er 12 Monate ab dem Prüfungsdatum (§ 18 FeV). Danach muss er neu gestellt werden: „Neu eingereicht“ setzt das heutige Datum. ${ohneAntrag} aktive Schüler haben noch kein Antragsdatum (im Fenster „Bearbeiten“ eintragen).</p>` : `<p class="leer">Keine Schüler.</p>`) : ""}
    ${ansicht === "umschreiber" ? (liste.length ? `<table class="tabelle"><thead><tr><th>Schüler</th><th>Land</th><th class="nur-breit">Wohnsitz seit</th><th>Führerschein</th><th class="nur-breit">Übersetzung</th><th></th></tr></thead><tbody>${umschreibZeilen}</tbody></table>
      <p class="leise klein">Führerscheine aus Ländern außerhalb der EU/des EWR gelten in Deutschland nur 6 Monate ab Wohnsitz (§ 29 FeV). Danach darf der Schüler nicht mehr selbst fahren, bis der deutsche Führerschein da ist. Verlängern kann die Behörde nur, wenn er höchstens 12 Monate in Deutschland bleibt, bei Umschreibern also meist nicht.</p>` : `<p class="leer">Keine Umschreiber.</p>`) : ""}
    ${ansicht === "bald" ? (baldListe.length ? `<table class="tabelle" data-baldliste><thead><tr><th>Wer</th><th>Was</th><th>Am</th><th>Noch</th><th></th></tr></thead><tbody>${baldZeilen}</tbody></table>`
      : `<p class="leer">${suche ? "Keine Treffer." : "In den nächsten Wochen läuft nichts ab."}</p>`)
      + `<p class="leise klein">Hier steht, was in den nächsten Wochen abläuft. Schon Abgelaufenes steht unter „Handlungsbedarf“.</p>` : ""}
    ${ansicht === "antrag" || ansicht === "umschreiber" || ansicht === "bald" ? "" : liste.length ? `<table class="tabelle"><thead><tr><th>Schüler</th><th>Fahrlehrer</th><th class="nur-breit">Vertrag</th><th>Reaktivierung</th><th>Theorie</th><th></th></tr></thead><tbody>${zeilen}</tbody></table>`
      : `<p class="leer">${ansicht === "handeln" ? "Kein Handlungsbedarf. Sehr gut." : "Keine Schüler in dieser Ansicht."}</p>`}
    ${ansicht === "ohne" ? `<p class="leise klein" data-ohnehinweis>Hier stehen alle ohne Vertragsdatum, auch wenn die Reaktivierung gerade entfällt. Ändert sich die Preisliste, braucht das Büro das Datum wieder.</p>` : ""}
    <p class="leise klein" data-reaktregel>${KR.reaktFreiAm(undefined, heute)
      ? "Reaktivierung entfällt laut Preisliste. Deshalb wird niemand gesperrt und nichts wird fällig."
      : `Reaktivierung: ${reaktInPreisliste() ? `${reaktHeuteText()} für neue Verträge (alte Verträge zahlen den Preis ihres Vertragsdatums)` : euro(reaktBetrag())}, ${reaktRegelText()}. „Gesperrt“ heißt: keine weiteren Leistungen, bis bezahlt ist.`} Jede Änderung wird mit Name und Uhrzeit protokolliert.</p>
  </div>${typeof zmEinstellungenHTML === "function" && S.profil && ["buero", "fahrschule_admin", "super_admin"].includes(S.profil.rolle) ? `<p class="leise klein nicht-drucken" id="fristenEinstHinweis">Die Zahlungsdaten für die Mails an Schüler stehen jetzt in den Einstellungen: <a href="#einstellungen?thema=zahlungen">Zahlungsdaten in den Einstellungen</a>.</p>` : ""}`; // Werkstatt 11 Schritt 2: Formulare sind nach #einstellungen umgezogen
}
function bindeFristen(ziel) {
  if (typeof agBindeFristen === "function") agBindeFristen(ziel);
  const suche = ziel.querySelector("#fristenSuche");
  if (suche) {
    let t = null;
    suche.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const ansicht = FRISTEN_ANSICHTEN.some(([id]) => id === fristenParam("ansicht")) ? fristenParam("ansicht") : "handeln";
        history.replaceState(null, "", `#fristen?ansicht=${ansicht}${suche.value ? "&suche=" + encodeURIComponent(suche.value) : ""}`);
        zeichne();
        const neu = $("fristenSuche"); if (neu) { neu.focus(); neu.setSelectionRange(neu.value.length, neu.value.length); }
      }, 250);
    });
  }
  ziel.querySelectorAll("[data-zahlung]").forEach((b) => b.addEventListener("click", () => zahlungErhalten(b.dataset.zahlung)));
  bindeZahlKnoepfe(ziel);
  ziel.querySelectorAll("[data-nichtbezahlt]").forEach((b) => b.addEventListener("click", () => nichtBezahlt(b.dataset.nichtbezahlt)));
  ziel.querySelectorAll("[data-fristen]").forEach((b) => b.addEventListener("click", () => fristenDialog(b.dataset.fristen)));
  ziel.querySelectorAll("[data-baldakte]").forEach((b) => b.addEventListener("click", () => (b.dataset.baldwer === "fahrlehrer" ? fahrlehrerAkte(b.dataset.baldakte) : schuelerDialog(b.dataset.baldakte))));
  ziel.querySelectorAll("[data-balderinnern]").forEach((b) => b.addEventListener("click", () => (b.dataset.baldart === "reaktivierung" ? zmErinnern(b.dataset.balderinnern) : emErinnern(b.dataset.balderinnern, b.dataset.baldart))));
  ziel.querySelectorAll("[data-umschueler]").forEach((b) => b.addEventListener("click", () => schuelerDialog(b.dataset.umschueler)));
  ziel.querySelectorAll("[data-antragneu]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true;
    if (!(await speichereSchueler(b.dataset.antragneu, { antrag_am: KR.todayISO() }, "Antrag als neu eingereicht eingetragen ✓"))) b.disabled = false;
  }));
}
async function speichereSchueler(id, werte, meldung) {
  const res = await supa.from("schueler").update(werte).eq("id", id).select("id");
  if (res.error || !res.data || !res.data.length) {
    toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung für diesen Schüler"), true);
    return false;
  }
  const s = S.schueler.find((x) => x.id === id);
  if (s) Object.assign(s, werte);
  toast(meldung || "Gespeichert");
  zeichne();
  return true;
}
/* ---------- W14: Akte sicher speichern (Datenverlust, Hauptsitzung 24.11.2026) ----------
   Ein Fenster zeigt den Stand beim Öffnen (basis). Früher gingen beim Speichern ALLE Felder mit diesem Stand zur Datenbank:
   War das Fenster länger offen (oder beim PIN-Wechsel geparkt), überschrieb das Büro still, was Fahrlehrer-App oder ein
   anderer PC inzwischen geändert hatten. Jetzt: nur die im Fenster geänderten Felder; direkt davor der frische Stand.
   Hat jemand anderes DASSELBE Feld inzwischen geändert, bleibt sein neuer Stand und das Fenster zeigt den Unterschied
   (Knopf „Meine Eingabe nehmen“). Geschrieben wird nur, solange das Feld noch so ist wie gerade gelesen. */
function aktenWert(x, k) { return k === "sehhilfe" ? sehhilfeVon(x) : (x && x[k] !== undefined ? x[k] : null); }
function akteNorm(k, v) {
  if (k === "ausbildungsart") return artKey(v);
  if (k === "reakt_status") return v || "pruefen";
  if (k === "inaktiv_seit") return v ? "archiv" : null; // im Archiv ist im Archiv, egal seit wann
  return v;
}
function akteGleich(a, b, k) { return gleicherWert(akteNorm(k, a), akteNorm(k, b), k); }
// Felder, die nur zusammen gelten: ist eines woanders geändert, wird keines davon von hier geschrieben
const AKTE_GRUPPEN = [["reakt_status", "reakt_bezahlt_bis", "reakt_notiz"]];
// nurPruefen: Felder, die hier nur geprüft und nicht geschrieben werden (Fahrlehrerwechsel macht verschiebeSchueler)
// Ergebnis: { ok, leer, konflikte: [{k, frisch, mein}], frei: {k: wert}, zeile } – ok=false: Meldung ist schon gezeigt
// W26: Kundennummer (nur vom Server vergeben) und Anschrift. Spalten können in der Datenbank noch fehlen.
const ADRESS_FELDER = ["strasse", "plz", "ort"];
function adresseSpalteFehlt(err) { const m = String((err && (err.message || err.code)) || ""); return /strasse|plz|\bort\b|kundennummer/i.test(m) && /column|schema cache|PGRST204|does not exist|Could not find/i.test(m); }
function kundennummerSpalteDa() { return S.schueler.some((x) => x && "kundennummer" in x); }
function kundennummerAnzeige(x) { return x && x.kundennummer ? KR.kundennummerText(x.kundennummer) : ""; }
async function speichereAkteSicher(id, basis, werte, nurPruefen) {
  const pruefen = new Set(nurPruefen || []), geaendert = {};
  for (const k of Object.keys(werte)) if (!akteGleich(werte[k], aktenWert(basis, k), k)) geaendert[k] = werte[k];
  const erg = { ok: true, leer: !Object.keys(geaendert).length, konflikte: [], frei: {}, zeile: null };
  if (erg.leer) return erg;
  let vorher = null, ohneBedingung = false;
  for (let versuch = 0; versuch < 4; versuch++) {
    const f = await supa.from("schueler").select("*").eq("id", id).maybeSingle();
    if (f.error || !f.data) { toast("Nicht gespeichert: " + (f.error ? dbFehlerText(f.error) : "Schüler nicht gefunden"), true); return { ok: false }; }
    const frisch = f.data, senden = {}, konflikte = [], frei = {};
    for (const [k, mein] of Object.entries(geaendert)) {
      const jetzt = aktenWert(frisch, k);
      if (akteGleich(jetzt, mein, k)) continue; // steht schon so da
      if (!akteGleich(jetzt, aktenWert(basis, k), k)) { konflikte.push({ k, frisch: jetzt, mein }); continue; } // woanders geändert
      if (pruefen.has(k)) frei[k] = mein; else senden[k] = mein;
    }
    // Zusammengehörende Felder (Prüf-Team W14): kein gemischter Stand aus zwei Quellen
    const halte = (k) => { if (k in senden) { konflikte.push({ k, frisch: aktenWert(frisch, k), mein: senden[k] }); delete senden[k]; } };
    for (const gruppe of AKTE_GRUPPEN) {
      const woanders = gruppe.filter((k) => !akteGleich(aktenWert(frisch, k), aktenWert(basis, k), k));
      if (!woanders.length || !gruppe.some((k) => k in senden || konflikte.some((c) => c.k === k))) continue;
      gruppe.forEach(halte);
      // auch zeigen, was woanders an der Gruppe geändert wurde (das Fenster zeigt danach den neuen Stand)
      for (const k of woanders) if (k in werte && !konflikte.some((c) => c.k === k)) konflikte.push({ k, frisch: aktenWert(frisch, k), mein: werte[k], nurInfo: true });
    }
    const ab = "theorie_abgeschlossen_am" in senden ? senden.theorie_abgeschlossen_am : frisch.theorie_abgeschlossen_am;
    const be = "theorie_bestanden_am" in senden ? senden.theorie_bestanden_am : frisch.theorie_bestanden_am;
    if (ab && be && be < ab) { halte("theorie_bestanden_am"); halte("theorie_abgeschlossen_am"); } // Prüfung nicht vor dem Unterricht
    if (!Object.keys(senden).length) return Object.assign(erg, { konflikte, frei, zeile: frisch });
    // Kamen beim letzten Versuch 0 Zeilen zurück, obwohl sich die Felder nicht geändert haben, passt die Bedingung nicht
    // (z. B. Schreibweise in der Datenbank): dann nur noch nach der Nummer schreiben, sonst bliebe die Akte unspeicherbar
    if (vorher && Object.keys(senden).every((k) => JSON.stringify(vorher[k]) === JSON.stringify(frisch[k]))) ohneBedingung = true;
    let q = supa.from("schueler").update(senden).eq("id", id);
    if (!ohneBedingung) for (const k of Object.keys(senden)) {
      const roh = frisch[k];
      if (roh == null) q = q.is(k, null); else if (typeof roh !== "object") q = q.eq(k, roh); // Listen/jsonb: ohne Bedingung
    }
    const res = await q.select("*");
    if (res.error && adresseSpalteFehlt(res.error) && ADRESS_FELDER.some((k) => k in geaendert)) {
      // W26: Adress-Spalten noch nicht in der Datenbank: Rest speichern, Adresse nicht (verständliche Meldung)
      ADRESS_FELDER.forEach((k) => { delete geaendert[k]; });
      erg.adresseFehlt = true;
      toast("Datenbank noch nicht bereit (Adresse). Die Anschrift ist nicht gespeichert, alles andere schon.", true);
      if (!Object.keys(geaendert).length) return Object.assign(erg, { leer: true, zeile: frisch });
      continue;
    }
    if (res.error) { toast("Nicht gespeichert: " + dbFehlerText(res.error), true); return { ok: false }; }
    if (res.data && res.data.length) return Object.assign(erg, { konflikte, frei, zeile: res.data[0] });
    if (ohneBedingung) break; // auch nur nach der Nummer nichts geschrieben: keine Berechtigung
    vorher = frisch; // jemand war schneller (oder Bedingung passt nicht): frisch lesen und noch einmal prüfen
  }
  toast("Nicht gespeichert: keine Berechtigung für diesen Schüler", true);
  return { ok: false };
}
const AKTE_FELD_NAMEN = { name: "Name", telefon: "Telefon", email: "E-Mail", paket_id: "Paket", buero_notiz: "Interne Notiz", buero_todo: "To-do / aktueller Stand", fahrlehrer_id: "Fahrlehrer", inaktiv_seit: "Aktiv / Archiv",
  eltern_email: "E-Mail Eltern", zahlungsmail_an: "Zahlungs-Mails an", strasse: "Straße und Hausnummer", plz: "PLZ", ort: "Ort" };
const ZAHLUNGSMAIL_AN = [["beide", "Schüler und Eltern"], ["eltern", "nur Eltern"], ["schueler", "nur Schüler"]];
function akteFeldName(k) { return AKTE_FELD_NAMEN[k] || FELD_NAMEN[k] || k; }
function akteWertText(k, v) {
  if (k === "inaktiv_seit") return v ? "im Archiv" : "aktiv";
  if (k === "reakt_status") return { pruefen: "noch nicht geprüft", bezahlt: "bezahlt", befreit: "befreit" }[v || "pruefen"] || String(v);
  if (k === "zahlungsmail_an") return (ZAHLUNGSMAIL_AN.find(([w]) => w === (v || "beide")) || [, String(v)])[1];
  if (v == null || v === "" || (Array.isArray(v) && !v.length)) return "leer";
  if (k === "paket_id") return paketName(v) || "anderes Paket";
  if (k === "fahrlehrer_id") return lehrerName(v);
  if (k === "ausbildungsart") return artName(v);
  if (k === "auslands_fs") return v.map((f) => [f.land, f.klasse].filter(Boolean).join(" ") || "Führerschein").join(", ");
  if (typeof v === "boolean") return v ? "ja" : "nein";
  if (Array.isArray(v)) return v.join(", ");
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return datumDE(v);
  return String(v);
}
// Ein Feld im Fenster auf einen Wert setzen (Akte und Fristen-Fenster)
function akteFeldSetzen(dlg, k, v) {
  const f = dlg.querySelector("form"), feld = (n) => f.querySelector(`[name="${n}"]`);
  const melde = (e) => { if (e) e.dispatchEvent(new Event("change", { bubbles: true })); };
  if (k === "vorbesitz") { f.querySelectorAll("input[name=vorbesitz]").forEach((i) => { i.checked = Array.isArray(v) && v.includes(i.value); }); return; }
  if (k === "uebersetzung_vorhanden") { const i = feld(k); if (i) i.checked = !!v; return; }
  if (k === "auslands_fs") { const l = dlg.querySelector("#afsListe"); if (l) l.innerHTML = (Array.isArray(v) && v.length ? v : [{}]).map(afsZeileHTML).join(""); return; }
  if (k === "inaktiv_seit") { const i = feld("aktiv"); if (i) { i.checked = !v; melde(i); } return; }
  if (k === "b197_testfahrt_am") { const c = feld("testfahrt"), d = feld("testfahrt_am"); if (c) c.checked = !!v; if (d) d.value = v || ""; return; }
  if (k === "reakt_status") { f.querySelectorAll("input[name=reakt_status]").forEach((r) => { r.checked = r.value === (v || "pruefen"); if (r.checked) melde(r); }); return; }
  if (k === "zahlungsmail_an") { f.querySelectorAll("input[name=zahlungsmail_an]").forEach((r) => { r.checked = r.value === (v || "beide"); }); return; }
  if (k === "eltern_email") { const i = feld(k); if (i) { i.value = v || ""; i.dispatchEvent(new Event("input", { bubbles: true })); } return; }
  if (k === "sehhilfe") {
    const s = feld(k); if (!s) return;
    if (v == null && !s.querySelector('option[value=""]')) s.insertAdjacentHTML("afterbegin", '<option value="">noch nicht bekannt</option>');
    s.value = v === true ? "ja" : v === false ? "nein" : ""; return;
  }
  if (k === "ausbildungsart") v = artKey(v);
  const e = feld(k); if (!e) return;
  if (e.tagName === "SELECT" && v != null && v !== "" && ![...e.options].some((o) => o.value === String(v))) e.insertAdjacentHTML("beforeend", `<option value="${esc(String(v))}">${esc(akteWertText(k, v))}</option>`);
  e.value = v == null ? "" : String(v);
  if (e.tagName === "SELECT") melde(e);
}
// Gelber Hinweis oben im Fenster: was woanders geändert wurde. Die Felder zeigen danach den neuen Stand.
function akteKonfliktZeigen(dlg, konflikte) {
  const alt = dlg.querySelector("[data-aktekonflikt]"); if (alt) alt.remove();
  if (!konflikte.length) return;
  konflikte.forEach((c) => akteFeldSetzen(dlg, c.k, c.frisch));
  delete dlg.dataset.geaendert; // alles andere ist gespeichert: Schließen verliert nichts
  const box = document.createElement("div");
  box.className = "akte-konflikt voll"; box.dataset.aktekonflikt = ""; box.setAttribute("role", "alert");
  box.innerHTML = `<b>Nicht alles gespeichert</b>
    <p>Während das Fenster offen war, hat jemand anderes (Fahrlehrer-App oder anderer PC) ${konflikte.length === 1 ? "dieses Feld" : "diese Felder"} geändert. Gespeichert ist alles außer:</p>
    <ul>${konflikte.map((c, i) => c.nurInfo ? `<li data-konfliktfeld="${esc(c.k)}"><span><b>${esc(akteFeldName(c.k))}:</b> jetzt „${esc(akteWertText(c.k, c.frisch))}“ (woanders geändert, gehört dazu)</span></li>`
      : `<li data-konfliktfeld="${esc(c.k)}"><span><b>${esc(akteFeldName(c.k))}:</b> jetzt „${esc(akteWertText(c.k, c.frisch))}“, <b>deine Eingabe „${esc(akteWertText(c.k, c.mein))}“</b> (nicht gespeichert)</span>
      <button type="button" class="knopf klein" data-meinenehmen="${i}">Meine Eingabe nehmen</button></li>`).join("")}</ul>
    <p class="klein">Passt der neue Wert, ist nichts mehr zu tun. Sonst „Meine Eingabe nehmen“ und dann „Speichern“.</p>`;
  box.querySelectorAll("[data-meinenehmen]").forEach((b) => b.addEventListener("click", () => {
    const c = konflikte[Number(b.dataset.meinenehmen)];
    akteFeldSetzen(dlg, c.k, c.mein);
    dlg.dataset.geaendert = "1";
    b.closest("li").innerHTML = `<span><b>${esc(akteFeldName(c.k))}:</b> deine Eingabe steht wieder im Feld. Zum Übernehmen „Speichern“ tippen.</span>`;
  }));
  const inhalt = dlg.querySelector(".dialog-inhalt");
  inhalt.prepend(box);
  inhalt.scrollTop = 0;
}
// Konflikt, Fenster bleibt offen: Felder, die hier niemand angefasst hat, auf den neuen Stand bringen. Sonst gälte ein
// alter Wert im Feld beim nächsten Speichern als „geändert“ und überschriebe den neuen (Prüfer Büro, W14).
const AKTE_FELDER = ["name", "telefon", "email", "paket_id", "ausbildungsart", "klasse", "vertrag_am", "buero_notiz", "buero_todo", "bewerbernummer", "theorie_frist_bis",
  "sehhilfe", "vorbesitz", "auslands_fs", "wohnsitz_de_seit", "uebersetzung_vorhanden", "b197_testfahrt_am", "inaktiv_seit", "fahrlehrer_id", "strasse", "plz", "ort"];
function akteFensterAuffrischen(dlg, altBasis, werte, zeile, konflikte, felder) {
  if (!zeile) return;
  const kk = new Set(konflikte.map((c) => c.k));
  for (const k of felder) {
    if (kk.has(k)) continue; // zeigt akteKonfliktZeigen
    const vorher = aktenWert(altBasis, k), jetzt = aktenWert(zeile, k);
    if (akteGleich(vorher, jetzt, k)) continue; // nichts Neues
    if (k in werte && !akteGleich(werte[k], vorher, k)) continue; // hier geändert (und gespeichert oder schon so da)
    akteFeldSetzen(dlg, k, jetzt);
  }
}
// Nach dem Speichern: Stand im Speicher der Seite und im Fenster (basis) auf den Server-Stand bringen
function akteNachziehen(id, basis, zeile) {
  if (!zeile) return;
  const s = S.schueler.find((y) => y.id === id);
  if (s) Object.assign(s, zeile);
  if (basis && basis !== s) Object.assign(basis, zeile);
}
async function zahlungErhalten(id, nachher) {
  const s = S.schueler.find((x) => x.id === id);
  if (!s) return;
  const neu = KR.reaktNachZahlung(s);
  if (!neu) { fristenDialog(id); return; }
  const personen = bueroPersonen();
  const body = `<p>Reaktivierung von <b>${esc(s.name)}</b>. Die nächste ist dann am <b>${esc(datumDE(neu))}</b> fällig. Bitte die Zahlung auch in ClickClickDrive vermerken.</p>
    <div class="formular">
      <label>Bezahlter Betrag in €<input type="number" name="betrag" min="0" max="9999" step="0.01" inputmode="decimal" required value="${reaktBetrag(s)}"></label>
      <label>Bezahlt am<input type="date" name="am" required value="${esc(KR.todayISO())}"></label>
      <label class="voll">Nach Absprache mit (nur nötig, wenn der Betrag vom Standard ${euro(reaktBetrag(s))} abweicht)
        <select name="absprache"><option value="">– keine Absprache –</option>${personen.map((n) => `<option>${esc(n)}</option>`).join("")}</select></label>
      <label class="voll">Notiz (z. B. Sonderangebot)<input type="text" name="notiz" maxlength="150"></label>
    </div>`;
  oeffneDialog(`Reaktivierung bezahlt: ${s.name}`, body, async (form) => {
    const betrag = Number(String(form.betrag.value).replace(",", "."));
    if (!isFinite(betrag) || betrag < 0) { toast("Bitte einen gültigen Betrag eintragen.", true); return false; }
    const abspr = form.absprache.value, notiz = form.notiz.value.trim();
    if (Math.abs(betrag - reaktBetrag(s)) > 0.005 && !abspr && !notiz) { toast(`Der Betrag weicht von ${euro(reaktBetrag(s))} ab. Bitte „Nach Absprache mit“ oder eine Notiz eintragen.`, true); return false; }
    const text = `Bezahlt ${euro(betrag)} am ${datumDE(form.am.value)}${abspr ? " · nach Absprache mit " + abspr : ""}${notiz ? " · " + notiz : ""}`;
    const ok = await speichereSchueler(id, { reakt_status: "bezahlt", reakt_bezahlt_bis: neu, reakt_betrag: betrag, reakt_notiz: text }, `Gespeichert. Nächste Reaktivierung am ${datumDE(neu)}.`);
    if (ok && nachher) nachher();
    return ok;
  }, "Als bezahlt eintragen");
}
// Geprüft, nicht bezahlt: Fälligkeit bleibt in der Vergangenheit -> Schüler ist gesperrt
async function nichtBezahlt(id) {
  const s = S.schueler.find((x) => x.id === id);
  const f = s && KR.reaktFaellig(s);
  if (!f) return;
  const ok = await bestaetige(`${s.name}: Reaktivierung nicht bezahlt?`,
    `Dann ist ${s.name} ab sofort gesperrt (keine weiteren Leistungen), bis ${euro(reaktBetrag(s))} bezahlt sind.`, "Ja, sperren");
  if (!ok) return;
  await speichereSchueler(id, { reakt_status: "bezahlt", reakt_bezahlt_bis: f }, `${s.name} ist gesperrt, bis die Reaktivierung bezahlt ist.`);
}
function fristenDialog(id) {
  const s = S.schueler.find((x) => x.id === id);
  if (!s) return;
  const basisS = JSON.parse(JSON.stringify(s)); // W14 (Fable B1): Vergleichsstand vom Öffnen, unabhängig von S.schueler
  const r = KR.reaktInfo(s);
  const body = `
    <div class="formular">
      <label>Vertrag abgeschlossen am<input type="date" name="vertrag_am" value="${esc(s.vertrag_am || "")}"></label>
      <label>Ausbildungsart<select name="ausbildungsart">${artOptionen(s.ausbildungsart)}</select></label>
      <label>Klasse<select name="klasse">${klassenOptionen(s.klasse)}</select></label>
      <fieldset class="voll"><legend>Reaktivierung</legend>
        <label class="wahl"><input type="radio" name="reakt_status" value="pruefen"${(s.reakt_status || "pruefen") === "pruefen" ? " checked" : ""}> noch nicht geprüft</label>
        <label class="wahl"><input type="radio" name="reakt_status" value="bezahlt"${s.reakt_status === "bezahlt" ? " checked" : ""}> geprüft: bezahlt bis zur nächsten Fälligkeit</label>
        <label class="wahl"><input type="radio" name="reakt_status" value="befreit"${s.reakt_status === "befreit" ? " checked" : ""}> befreit (keine Reaktivierung)</label>
      </fieldset>
      <label>Nächste Reaktivierung fällig am (nur bei „bezahlt“)<input type="date" name="reakt_bezahlt_bis" value="${esc(s.reakt_bezahlt_bis || r.faellig || "")}"${s.reakt_status === "bezahlt" ? "" : " disabled"}></label>
      <label>Notiz (z. B. Grund für „befreit“)<input type="text" name="reakt_notiz" maxlength="200" value="${esc(s.reakt_notiz || "")}"></label>
      <label>Führerscheinantrag eingereicht am<span class="feld-mit-knopf"><input type="date" name="antrag_am" value="${esc(s.antrag_am || "")}"><button type="button" class="knopf klein" id="antragHeute">heute</button></span></label>
      <label>Theorie-Frist bis (laut Behörde)<input type="date" name="theorie_frist_bis" value="${esc(s.theorie_frist_bis || "")}"></label>
      <label>Theorieunterricht abgeschlossen am<input type="date" name="theorie_abgeschlossen_am" value="${esc(s.theorie_abgeschlossen_am || "")}"></label>
      <label>Theorieprüfung bestanden am<input type="date" name="theorie_bestanden_am" value="${esc(s.theorie_bestanden_am || "")}"></label>
    </div>
    <div class="protokoll" id="protokoll"><p class="leise klein">Verlauf wird geladen …</p></div>`;
  const fdlg = oeffneDialog(`Fristen: ${s.name}`, body, async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    const werte = {
      vertrag_am: d.vertrag_am || null,
      ausbildungsart: d.ausbildungsart || "ersterwerb",
      klasse: d.klasse || null,
      reakt_status: d.reakt_status || "pruefen",
      reakt_bezahlt_bis: d.reakt_status === "bezahlt" ? (d.reakt_bezahlt_bis || null) : (basisS.reakt_bezahlt_bis || null),
      reakt_notiz: (d.reakt_notiz || "").trim() || null,
      theorie_abgeschlossen_am: d.theorie_abgeschlossen_am || null,
      theorie_bestanden_am: d.theorie_bestanden_am || null,
      antrag_am: d.antrag_am || null,
      theorie_frist_bis: d.theorie_frist_bis || null,
    };
    if (werte.reakt_status === "bezahlt" && !werte.reakt_bezahlt_bis) { toast("Bitte das Datum der nächsten Fälligkeit eintragen.", true); return false; }
    if (werte.reakt_status === "befreit" && !werte.reakt_notiz) { toast("Bitte einen Grund für „befreit“ eintragen.", true); return false; }
    if (werte.theorie_bestanden_am && werte.theorie_abgeschlossen_am && werte.theorie_bestanden_am < werte.theorie_abgeschlossen_am) {
      toast("Die Theorieprüfung kann nicht vor dem Abschluss des Unterrichts liegen.", true); return false;
    }
    // W14: nur Geändertes, nichts überschreiben, was App (z. B. Theorie bestanden) oder anderer PC inzwischen geändert haben
    const erg = await speichereAkteSicher(id, basisS, werte);
    if (!erg.ok) return false;
    const altBasis = Object.assign({}, basisS);
    akteNachziehen(id, basisS, erg.zeile);
    zeichne();
    if (erg.konflikte.length) { akteFensterAuffrischen(fdlg, altBasis, werte, erg.zeile, erg.konflikte, Object.keys(werte)); akteKonfliktZeigen(fdlg, erg.konflikte); return false; } // der gelbe Kasten im Fenster erklärt alles
    toast(erg.leer ? "Nichts geändert" : "Gespeichert");
    return true;
  });
  fdlg.querySelector("#antragHeute").addEventListener("click", () => { fdlg.querySelector("input[name=antrag_am]").value = KR.todayISO(); });
  const faellig = fdlg.querySelector("input[name=reakt_bezahlt_bis]");
  fdlg.querySelectorAll("input[name=reakt_status]").forEach((r) => r.addEventListener("change", () => { faellig.disabled = r.value !== "bezahlt" || !r.checked; }));
  ladeProtokoll("schueler", id);
}
const FELD_NAMEN = { vertrag_am: "Vertragsdatum", klasse: "Klasse", ausbildungsart: "Ausbildungsart", reakt_status: "Reaktivierung", reakt_bezahlt_bis: "fällig am", reakt_notiz: "Notiz", theorie_abgeschlossen_am: "Theorie abgeschlossen", theorie_bestanden_am: "Theorieprüfung bestanden", praxis_bestanden_am: "Praxisprüfung bestanden", antrag_am: "Führerscheinantrag eingereicht", reakt_betrag: "Reaktivierung bezahlt (€)", b197_testfahrt_am: "B197 Testfahrt abgegeben", inaktiv_seit: "Inaktiv seit",
  bewerbernummer: "Bewerbernummer", theorie_frist_bis: "Theorie-Frist", sehhilfe: "Sehhilfe", vorbesitz: "Vorbesitz", auslands_fs: "Ausländischer Führerschein",
  wohnsitz_de_seit: "Wohnsitz in Deutschland seit", uebersetzung_vorhanden: "Übersetzung liegt vor",
  fahrlehrerlaubnis: "Fahrlehrerlaubnis", klassen: "Ausbildungsklassen", fuehrerschein_klassen: "Eigener Führerschein", fuehrerschein_c_bis: "Führerschein C/CE bis",
  fuehrerschein_d_bis: "Führerschein D bis", sz95_bis: "Schlüsselzahl 95 bis", fortbildung_bis: "Fortbildung bis", fahrlehrer_zusatz: "Weitere Erlaubnisse",
  reaktivierung_vereinbart: "Reaktivierung vereinbart", // R4 C: Absprache oder Ausbildungsvertrag
  grundbetrag_vertrag: "Grundbetrag laut Vertrag",
  paket: "Paket" }; // Werkstatt 13: Verkauf, Wechsel und Storno eines Pakets (Spur aus schueler_pakete)
async function ladeProtokoll(tabelle, id) {
  const ziel = $("protokoll");
  // W14: zum Schüler gehören auch die Eltern-Angaben (eigene Tabelle)
  const res = await supa.from("aenderungsprotokoll").select("*").in("tabelle", tabelle === "schueler" ? ["schueler", "schueler_eltern", "schueler_vertragsdaten"] : [tabelle]).eq("datensatz_id", id).order("geaendert_am", { ascending: false }).limit(20);
  if (!ziel || !ziel.isConnected) return;
  if (res.error) { ziel.innerHTML = ""; return; }
  const zeilen = (res.data || []).map((p) => {
    // Gemeinsames Büro-Konto ohne PIN (z. B. aus der Fahrschul-Ansicht der App): kein Name bekannt
    const wer = p.bearbeiter || (teamPerson(p.geaendert_von) || {}).name || (p.geaendert_von === S.user.id ? (werNoetig() ? "Büro (ohne PIN)" : "du") : "Büro");
    const wann = new Date(p.geaendert_am).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" });
    const wert = (v) => {
      if (p.feld === "auslands_fs") return v ? "(Angaben)" : "–"; // Führerscheinnummern nicht im Verlauf ausschreiben
      if (p.tabelle === "schueler_eltern" && p.feld === "mail_an") return v ? akteWertText("zahlungsmail_an", v) : "–";
      if (v === "true") return "ja"; if (v === "false") return "nein";
      if (/^\{.*\}$/.test(v || "")) return v.slice(1, -1).split(",").join(", ") || "–";
      return /^\d{4}-\d\d-\d\d$/.test(v || "") ? datumDE(v) : (v || "–");
    };
    const feld = p.tabelle === "schueler_eltern" ? ({ email: "E-Mail Eltern", mail_an: "Zahlungs-Mails an" }[p.feld] || p.feld) : (FELD_NAMEN[p.feld] || p.feld);
    return `<li>${esc(wann)}, ${esc(wer)}: ${esc(feld)} ${esc(wert(p.alt))} → ${esc(wert(p.neu))}</li>`;
  }).join("");
  const mehr = (res.data || []).length >= 20 ? `<p class="leise klein">Gezeigt werden höchstens die letzten 20 Änderungen.</p>` : ""; // W33: sichtbar statt still
  ziel.innerHTML = zeilen ? `<h3>Verlauf</h3><ul>${zeilen}</ul>${mehr}` : `<p class="leise klein">Noch keine Änderungen protokolliert.</p>`;
}

/* ---------- Prüfungstafel ---------- */
const P_STATUS = { geplant: ["", "geplant"], bestanden: ["gruen", "bestanden"], nicht_bestanden: ["rot", "nicht bestanden"], abgesagt: ["", "abgesagt"] };
/* W17 (HS7/Serband 26.11.2026): nach „nicht bestanden“ den frühesten Wiederholungstag zeigen (nur Anzeige, nichts gespeichert).
   § 18 Abs. 1 Satz 2 FeV (gemeinsame Vorschrift für theoretische und praktische Prüfung): „Eine nicht bestandene Prüfung darf
   nicht vor Ablauf eines angemessenen Zeitraums, in der Regel mindestens zwei Wochen, wiederholt werden.“
   Bei Täuschung kann die Behörde bis zu neun Monate festlegen (Satz 3) – das steht im Bescheid, nicht hier. */
const WIEDERHOLUNG_TAGE = 14;
function wiederholungHinweis(p) {
  if (!p || p.status !== "nicht_bestanden" || !p.datum) return "";
  const ab = KR.addDaysISO(p.datum, WIEDERHOLUNG_TAGE);
  if (ab <= KR.todayISO()) return ""; // Frist vorbei: kein Hinweis mehr nötig
  return `<span class="leise klein wiederholung-hinweis" data-wiederholung="${esc(ab)}">Wiederholung in der Regel frühestens ab ${esc(datumDE(ab))}</span>`;
}
const HAKEN = [
  ["entgelt_bezahlt", "blau", "Vorstellungsentgelt bezahlt"],
  ["tuev_gutschein", "rot", "TÜV-Gutschein gekauft"],
  ["as_portal", "gruen", "Letzte Stunde im AS-Portal eingetragen"],
];
// W21: Ergebnis kam aus der App, die Akte im Büro ist noch nicht nachgezogen (Server: ergebnis_uebernommen = false)
function ergAppOffen(p) { return (p.status === "bestanden" || p.status === "nicht_bestanden") && p.ergebnis_uebernommen === false; }
function zaehlePruefungen() {
  const heute = KR.todayISO(), bis14 = KR.addDaysISO(heute, 14);
  const z = { ohneErgebnis: 0, offeneHaken: 0, woche: 0, handeln: 0, appNeu: 0 };
  for (const p of S.pruefungstermine) {
    if (ergAppOffen(p)) z.appNeu++;
    if (p.status !== "geplant") continue;
    if (p.datum < heute) z.ohneErgebnis++;
    else if (p.datum <= bis14 && HAKEN.some(([k]) => !p[k])) z.offeneHaken++;
    if (p.datum >= heute && p.datum <= KR.addDaysISO(heute, 6)) z.woche++;
  }
  z.handeln = z.ohneErgebnis + z.offeneHaken + z.appNeu;
  return z;
}
function wochentag(iso) { return KR.parseISO(iso).toLocaleDateString("de-DE", { weekday: "long" }); }
function hakenHTML(p, gross) {
  return `<div class="haken-reihe${gross ? " gross" : ""}">${HAKEN.map(([k, farbe, titel]) =>
    `<button type="button" class="haken ${farbe}${p[k] ? " an" : ""}" data-haken="${k}" data-id="${esc(p.id)}" aria-pressed="${p[k] ? "true" : "false"}" title="${titel}" aria-label="${titel}"${p.status !== "geplant" ? " disabled" : ""}>✓</button>`).join("")}</div>`;
}
const P_ANSICHTEN = [["tage", "Tage"], ["kommend", "Kommende"], ["ergebnis", "Ergebnisse eintragen"], ["vergangen", "Vergangene"], ["alle", "Alle"]];
// Prüfungen von heute und davor ohne Ergebnis (plus die eben eingetragenen, damit „Rückgängig“ sichtbar bleibt)
// Ergebnis, das der Fahrlehrer in der App eingetragen hat (gleicher Schüler, gleicher Tag): „bestanden“, „nicht_bestanden“ oder ""
function appErgebnis(sid, datum) {
  const e = S.pruefungen.find((x) => x.schueler_id === sid && x.datum === datum && x.result);
  if (!e) return "";
  return e.result === "pass" || e.result === "bestanden" ? "bestanden" : e.result === "fail" || e.result === "nicht_bestanden" ? "nicht_bestanden" : "";
}
function ergebnisOffen() {
  const heute = KR.todayISO();
  return S.pruefungstermine.filter((p) => ergAppOffen(p) || (p.datum <= heute && (p.status === "geplant" || ERGEBNIS_RUECK[p.id])));
}
function renderErgebnisListe(art, suche) {
  let l = ergebnisOffen();
  if (art !== "alle") l = l.filter((p) => p.art === art);
  if (suche) l = l.filter((p) => String((S.schueler.find((x) => x.id === p.schueler_id) || {}).name || "").toLowerCase().includes(suche));
  l.sort((a, b) => (b.datum + (a.von || "")).localeCompare(a.datum + (b.von || "")));
  if (!l.length) return `<p class="leer">Alle Prüfungen bis heute haben ein Ergebnis. Sehr gut.</p>`;
  const heute = KR.todayISO(), tage = {};
  for (const p of l) (tage[p.datum] = tage[p.datum] || []).push(p);
  const zeile = (p) => {
    const s = S.schueler.find((x) => x.id === p.schueler_id) || {};
    const r = ERGEBNIS_RUECK[p.id];
    const ausApp = p.status === "geplant" && p.art === "praxis" ? appErgebnis(p.schueler_id, p.datum) : "";
    const ergebnis = ergAppOffen(p)
      ? `<span class="marke-pill ${p.status === "bestanden" ? "gruen" : "rot"}">${p.status === "bestanden" ? "✓ bestanden" : "✗ nicht bestanden"}</span> <span class="leise klein">Ergebnis aus der App</span><button class="knopf klein haupt" data-eueb="${esc(p.id)}" type="button">In die Akte übernehmen</button>`
      : p.status === "geplant"
      ? `${ausApp ? `<span class="leise klein">In der App: ${ausApp === "bestanden" ? "✓ bestanden" : "✗ nicht bestanden"}</span> ` : ""}<button class="knopf ergebnis-ja" data-eja="${esc(p.id)}" type="button">✓ Bestanden</button><button class="knopf ergebnis-nein" data-enein="${esc(p.id)}" type="button">✗ Nicht bestanden</button>`
      : `<span class="marke-pill ${p.status === "bestanden" ? "gruen" : "rot"}">${p.status === "bestanden" ? "✓ bestanden" : "✗ nicht bestanden"}</span>${wiederholungHinweis(p)}${r ? `<button class="knopf klein" data-erueck="${esc(p.id)}" type="button">Rückgängig</button>` : ""}${p.status === "bestanden" && p.art === "praxis" && istAktiv(s) ? `<button class="knopf klein" data-earchiv="${esc(s.id)}" type="button">Ins Archiv</button>` : ""}`;
    return `<tr class="${ptStatusKlasse(p).trim()}"><td class="zeitspalte">${esc(ptZeitText(p))}</td>
      <td><span class="marke-pill ${p.art === "praxis" ? "gruen" : "blau"}">${p.art === "praxis" ? "Praxis" : "Theorie"}</span>${p.klasse ? ` <span class="leise klein">${esc(p.klasse)}</span>` : ""}</td>
      <td><b>${esc(s.name || "(Schüler gelöscht)")}</b></td><td>${esc(p.fahrlehrer_id ? lehrerName(p.fahrlehrer_id) : "–")}</td>
      <td class="aktionen"><div class="ergebnis-knoepfe">${ergebnis}</div></td></tr>`;
  };
  return `<p class="leise">Für jede Prüfung einmal tippen. Das Ergebnis steht danach sofort in der Akte des Schülers und beim Fahrlehrer in der App.</p>` +
    Object.keys(tage).map((d) => `<h3 class="tag-titel${d === heute ? " heute" : ""}">${d === heute ? "Heute" : esc(wochentag(d))}, ${esc(datumDE(d))}</h3>
    <table class="tabelle ptabelle ergebnis-tabelle" data-csv="Pruefungsergebnisse" data-csv-tag="${esc(wochentag(d))}, ${esc(datumDE(d))}"><colgroup><col class="c-zeit"><col class="c-art"><col><col class="c-lehrer"><col class="c-ergebnis"></colgroup>
    <thead><tr><th>Zeit</th><th>Art</th><th>Schüler</th><th>Fahrlehrer</th><th>Ergebnis</th></tr></thead><tbody>${tage[d].map(zeile).join("")}</tbody></table>`).join("");
}
// Link innerhalb der Prüfungstafel; Suche, Datum und Sortierung bleiben beim Wechsel der Reiter erhalten
function pLink(aender) {
  const p = new URLSearchParams((location.hash.split("?")[1]) || "");
  p.delete("gross");
  for (const [k, v] of Object.entries(aender)) { if (v) p.set(k, v); else p.delete(k); }
  const q = p.toString();
  return "#pruefungen" + (q ? "?" + q : "");
}
// Eine Zeile oben in der Prüfungstafel: Ergebnisse aus der App, die noch in die Akte müssen
function ergAppHinweisHTML() {
  const l = S.pruefungstermine.filter(ergAppOffen).sort((a, b) => (a.datum + (a.von || "")).localeCompare(b.datum + (b.von || "")));
  if (!l.length) return "";
  return `<details class="karte pt-hinweis-karte" data-ergapphinweis><summary class="karte-kopf"><h2>${l.length} Ergebnis${l.length === 1 ? "" : "se"} aus der App – in die Akte übernehmen</h2><button class="knopf klein haupt" data-eueball type="button">Alle übernehmen</button></summary>
    <ul class="pt-liste">${l.map((p) => { const s = S.schueler.find((x) => x.id === p.schueler_id) || {}; return `<li><span><b>${esc(s.name || "(Schüler gelöscht)")}</b>, ${esc(datumDE(p.datum))}, ${p.art === "praxis" ? "Praxis" : "Theorie"} <span class="marke-pill ${p.status === "bestanden" ? "gruen" : "rot"}">${p.status === "bestanden" ? "bestanden" : "nicht bestanden"}</span></span><button class="knopf klein" data-eueb="${esc(p.id)}" type="button">In die Akte übernehmen</button></li>`; }).join("")}</ul></details>`;
}
// Ergebnis aus der App in die Akte übernehmen (Datum bestanden, Reaktivierung befreit, Aufgabe „Neuen Termin planen“) und merken
async function uebernimmAppErgebnis(id) {
  const p = S.pruefungstermine.find((x) => x.id === id);
  if (!p || !ergAppOffen(p)) return null;
  // Richter W21 B4: Was steht schon in der Akte? Wurde „bestanden“ früher übernommen und der Fahrlehrer ändert auf „nicht bestanden“,
  // muss das Datum (und die Befreiung von der Reaktivierung) wieder weg – uebertrageErgebnis räumt nur bei alt = „bestanden“ ab.
  const sx = S.schueler.find((x) => x.id === p.schueler_id) || {};
  const feld = p.art === "theorie" ? "theorie_bestanden_am" : "praxis_bestanden_am";
  const alt = sx[feld] && sx[feld] === p.datum ? "bestanden" : "geplant";
  if (alt === p.status) { const g0 = await speicherePruefung(id, { ergebnis_uebernommen: true }); return g0 || null; }
  await uebertrageErgebnis(p, p.status, alt);
  const g = await speicherePruefung(id, { ergebnis_uebernommen: true });
  return g || null;
}
async function uebernimmAppErgebnisse(ids, einzeln) {
  const archiv = [];
  let n = 0;
  for (const id of ids) {
    const p = S.pruefungstermine.find((x) => x.id === id);
    const g = await uebernimmAppErgebnis(id);
    if (!g) continue;
    n++;
    if (p && g.art === "praxis") archiv.push(p.schueler_id);
  }
  if (n) toast(n === 1 ? "Ergebnis in die Akte übernommen" : `${n} Ergebnisse in die Akte übernommen`);
  zeichne();
  await archivNachPruefung(archiv, { nachBestanden: true }); // R1/T2: Server archiviert selbst; nur bei neuem Archiv nach künftigen Terminen fragen
}
function renderPruefungen() {
  const heute = KR.todayISO();
  const gross = fristenParam("gross") === "1";
  // Großansicht (Küche): immer nur die kommenden 14 Tage, alle Arten, ohne Suchfilter
  const ansichten = P_ANSICHTEN.filter(([id]) => id !== "tage" || ptAktiv()); // W21: „Tage“ nur mit Prüfungstagen (Migration da)
  const standardAnsicht = ptAktiv() ? "tage" : "kommend";
  const ansicht = gross ? "kommend" : (ansichten.some(([id]) => id === fristenParam("ansicht")) ? fristenParam("ansicht") : standardAnsicht);
  const art = gross ? "alle" : (["praxis", "theorie"].includes(fristenParam("art")) ? fristenParam("art") : "alle");
  const suche = (fristenParam("suche") || "").trim().toLowerCase();
  const datumOk = (d) => /^\d{4}-\d\d-\d\d$/.test(d) ? d : "";
  const vonF = datumOk(fristenParam("von")), bisF = datumOk(fristenParam("bis"));
  const sortierung = fristenParam("sort") === "auf" || fristenParam("sort") === "ab" ? fristenParam("sort") : (ansicht === "vergangen" ? "ab" : "auf");
  document.body.classList.toggle("kiosk", gross);
  let liste = S.pruefungstermine.slice();
  if (art !== "alle") liste = liste.filter((p) => p.art === art);
  const offen = liste.filter((p) => p.status === "geplant" && p.datum < heute);
  if (ansicht === "kommend") liste = liste.filter((p) => p.datum >= heute && p.status !== "abgesagt");
  else if (ansicht === "vergangen") liste = liste.filter((p) => p.datum < heute || p.status !== "geplant");
  if (!gross) {
    if (vonF) liste = liste.filter((p) => p.datum >= vonF);
    if (bisF) liste = liste.filter((p) => p.datum <= bisF);
    if (suche) liste = liste.filter((p) => {
      const s = S.schueler.find((x) => x.id === p.schueler_id) || {};
      return [s.name, p.fahrlehrer_id ? lehrerName(p.fahrlehrer_id) : "", p.notiz, p.klasse, datumDE(p.datum)].some((t) => String(t || "").toLowerCase().includes(suche));
    });
  }
  if (gross) liste = liste.filter((p) => p.datum <= KR.addDaysISO(heute, 13));
  liste.sort((a, b) => (a.datum + (a.von || "")).localeCompare(b.datum + (b.von || "")) * (sortierung === "ab" && !gross ? -1 : 1));
  const z = zaehlePruefungen();
  const nachTag = {};
  for (const p of liste) (nachTag[p.datum] = nachTag[p.datum] || []).push(p);
  const tage = Object.keys(nachTag);
  const zeile = (p) => {
    const s = S.schueler.find((x) => x.id === p.schueler_id) || {};
    const [sf, st] = P_STATUS[p.status] || P_STATUS.geplant;
    const aktion = p.status === "geplant"
      ? (p.datum <= heute ? `<button class="knopf klein haupt" data-ergebnis="${esc(p.id)}" type="button">Ergebnis</button>` : "")
      : `<span class="marke-pill ${sf}">${st}</span>${wiederholungHinweis(p) ? " " + wiederholungHinweis(p) : ""}`;
    return `<tr class="${p.status === "geplant" && p.datum < heute ? "warnzeile" : ""}${ptStatusKlasse(p)}">
      <td class="zeitspalte">${esc(ptZeitText(p))}</td>
      <td><span class="marke-pill ${p.art === "praxis" ? "gruen" : "blau"}">${p.art === "praxis" ? "Praxis" : "Theorie"}</span>${p.klasse ? ` <span class="leise klein">${esc(p.klasse)}</span>` : ""}</td>
      <td><b>${esc(s.name || "(Schüler gelöscht)")}</b>${p.status !== "geplant" ? `<div class="nur-druck">${esc(sf === "gruen" ? "Ergebnis: " : "Status: ")}${esc(st)}</div>` : ""}${p.notiz ? `<div class="unter">${esc(p.notiz)}</div>` : ""}</td>
      <td>${esc(p.fahrlehrer_id ? lehrerName(p.fahrlehrer_id) : "–")}</td>
      <td>${hakenHTML(p, gross)}</td>
      ${gross ? "" : `<td class="aktionen"><div class="aktionen-box">${aktion}<button class="knopf klein" data-pbearb="${esc(p.id)}" type="button">Bearbeiten</button></div></td>`}
    </tr>`;
  };
  const tabellen = tage.map((d) => `<h3 class="tag-titel${d === heute ? " heute" : ""}">${d === heute ? "Heute" : esc(wochentag(d))}, ${esc(datumDE(d))}</h3>
    <table class="tabelle ptabelle" data-csv="Pruefungen" data-csv-tag="${esc(wochentag(d))}, ${esc(datumDE(d))}"><colgroup><col class="c-zeit"><col class="c-art"><col><col class="c-lehrer"><col class="c-haken">${gross ? "" : '<col class="c-akt">'}</colgroup><thead><tr><th>Zeit</th><th>Art</th><th>Schüler</th><th>Fahrlehrer</th><th>Entgelt, TÜV, AS</th>${gross ? "" : "<th></th>"}</tr></thead>
    <tbody>${nachTag[d].map(zeile).join("")}</tbody></table>`).join("");
  const legende = `<div class="legende">${HAKEN.map(([, f, t]) => `<span><span class="haken ${f} an mini">✓</span> ${t}</span>`).join("")}</div>`;
  if (gross) {
    return `<div class="kiosk-kopf"><h2>Prüfungen der nächsten 14 Tage</h2><a class="knopf" href="#pruefungen">Großansicht beenden</a></div>${legende}
      ${tabellen || `<p class="leer">Keine Prüfungen in den nächsten 14 Tagen.</p>`}`;
  }
  const nErg = ergebnisOffen().filter((p) => p.status === "geplant" || ergAppOffen(p)).length;
  const tabs = ansichten.map(([id, n]) => `<a class="tab" href="${pLink({ ansicht: id === standardAnsicht ? "" : id, frueher: "" })}"${id === ansicht ? ' aria-current="page"' : ""}>${n}${id === "ergebnis" && nErg ? ` (${nErg})` : ""}</a>`).join("");
  const arten = [["alle", "Alle"], ["praxis", "Praxis"], ["theorie", "Theorie"]].map(([id, n]) => `<a class="tab" href="${pLink({ art: id === "alle" ? "" : id })}"${id === art ? ' aria-current="page"' : ""}>${n}</a>`).join("");
  const filterAktiv = suche || vonF || bisF;
  const filterZeile = `<div class="filterzeile">
      <input type="search" class="suche" id="pSuche" placeholder="Name oder Datum suchen" value="${esc(fristenParam("suche"))}" aria-label="Prüfungen suchen">
      <label class="feld-klein">von <input type="date" class="suche" id="pVon" value="${esc(vonF)}"></label>
      <label class="feld-klein">bis <input type="date" class="suche" id="pBis" value="${esc(bisF)}"></label>
      <select class="suche" id="pSort" aria-label="Sortierung"><option value="auf"${sortierung === "auf" ? " selected" : ""}>Datum: älteste zuerst</option><option value="ab"${sortierung === "ab" ? " selected" : ""}>Datum: neueste zuerst</option></select>
      ${filterAktiv ? `<a class="knopf klein" href="${pLink({ suche: "", von: "", bis: "" })}">Filter löschen</a>` : ""}
    </div>`;
  const warn = offen.length && (ansicht === "kommend" || ansicht === "tage") && !filterAktiv
    ? `<div class="karte warnkarte"><div class="karte-kopf"><h2>${offen.length} Prüfung${offen.length === 1 ? "" : "en"} ohne Ergebnis</h2><a class="knopf haupt" href="#pruefungen?ansicht=ergebnis">Ergebnisse eintragen</a></div><table class="tabelle ptabelle"><colgroup><col class="c-zeit breit"><col class="c-art"><col><col class="c-lehrer"><col class="c-haken"><col class="c-akt"></colgroup><tbody>${offen.map((p) => zeile(p).replace("<td class=\"zeitspalte\">", `<td class="zeitspalte">${esc(datumDE(p.datum))} `)).join("")}</tbody></table></div>` : "";
  const tageAnsicht = ansicht === "tage";
  const appHinweis = ansicht !== "ergebnis" ? ergAppHinweisHTML() : "";
  const zahlHinweis = ptAktiv() && !filterAktiv && typeof ptZahlungsHinweisHTML === "function" ? ptZahlungsHinweisHTML() : ""; // W21 Hinweis D
  return `<div class="kacheln">
      <div class="kachel"><div class="wert">${z.woche}</div><div class="name">Prüfungen in den nächsten 7 Tagen</div></div>
      <div class="kachel${z.offeneHaken ? " gold" : ""}"><div class="wert">${z.offeneHaken}</div><div class="name">mit offenen Haken (14 Tage)</div></div>
      <div class="kachel${z.ohneErgebnis ? " rot" : ""}"><div class="wert">${z.ohneErgebnis}</div><div class="name">ohne Ergebnis</div></div>
    </div>${appHinweis}${archivTermineHinweisHTML()}<div id="archivAltBox">${archivAltHTML()}</div>${zahlHinweis}${warn}
    <div class="karte">
      <div class="karte-kopf"><div class="tabs">${tabs}${tageAnsicht ? "" : `<span class="trenner"></span>${arten}`}</div>
        <div class="knopfreihe"><a class="knopf" href="#pruefungen?gross=1">Großansicht für die Küche</a>${ptAktiv() ? `<button class="knopf" id="ptNeu" type="button">+ Prüfungstag</button>` : ""}<button class="knopf haupt" id="pNeu" type="button">+ Prüfung planen</button></div></div>
      ${tageAnsicht ? "" : filterZeile}
      ${ansicht === "ergebnis" || tageAnsicht ? "" : legende}
      ${tageAnsicht ? `${legende}<div class="legende pt-farben"><span><span class="marke-pill gelb">ausstehend</span></span><span><span class="marke-pill gruen">bestanden</span></span><span><span class="marke-pill rot">nicht bestanden</span></span></div>` : (ansicht === "ergebnis" ? renderErgebnisListe(art, suche) : tabellen || `<p class="leer">${filterAktiv ? "Keine Prüfung passt zu dieser Suche." : (ansicht === "kommend" ? "Keine kommenden Prüfungen geplant." : "Noch keine Prüfungen in dieser Ansicht.")}</p>`)}
    </div>${tageAnsicht ? ptTageHTML(fristenParam("frueher") === "1") : ""}`;
}
function bindePruefungen(ziel) {
  const ps = ziel.querySelector("#pSuche");
  if (ps) {
    let t = null;
    ps.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(() => {
        setzeFilter("pruefungen", { suche: ps.value.trim() });
        const n = $("pSuche"); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
      }, 250);
    });
    ziel.querySelector("#pVon").addEventListener("change", (e) => setzeFilter("pruefungen", { von: e.target.value }));
    ziel.querySelector("#pBis").addEventListener("change", (e) => setzeFilter("pruefungen", { bis: e.target.value }));
    ziel.querySelector("#pSort").addEventListener("change", (e) => setzeFilter("pruefungen", { sort: e.target.value }));
  }
  const neu = ziel.querySelector("#pNeu");
  if (neu) neu.addEventListener("click", () => pruefungDialog(null));
  ziel.querySelectorAll("[data-haken]").forEach((b) => b.addEventListener("click", () => setzeHaken(b.dataset.id, b.dataset.haken)));
  ziel.querySelectorAll("[data-pbearb]").forEach((b) => b.addEventListener("click", () => pruefungDialog(b.dataset.pbearb)));
  ziel.querySelectorAll("[data-ergebnis]").forEach((b) => b.addEventListener("click", () => ergebnisDialog(b.dataset.ergebnis)));
  const tippe = async (b, id, neu) => {
    b.closest(".ergebnis-knoepfe").querySelectorAll("button").forEach((x) => { x.disabled = true; });
    const erg = await setzeErgebnis(id, neu);
    if (erg) toast(neu === "bestanden" ? "✓ Bestanden eingetragen" : "✗ Nicht bestanden eingetragen" + (erg.aufgabeNeu ? ", Aufgabe „Neuen Termin planen“ angelegt" : ""));
    zeichne();
    const pr0 = S.pruefungstermine.find((x) => x.id === id);
    if (erg && pr0 && pr0.art === "praxis") await archivNachPruefung([pr0.schueler_id], { nachBestanden: neu === "bestanden" });
  };
  ziel.querySelectorAll("[data-eja]").forEach((b) => b.addEventListener("click", () => tippe(b, b.dataset.eja, "bestanden")));
  ziel.querySelectorAll("[data-enein]").forEach((b) => b.addEventListener("click", () => tippe(b, b.dataset.enein, "nicht_bestanden")));
  ziel.querySelectorAll("[data-eueb]").forEach((b) => b.addEventListener("click", () => { b.disabled = true; uebernimmAppErgebnisse([b.dataset.eueb]); }));
  ziel.querySelectorAll("[data-eueball]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); b.disabled = true; uebernimmAppErgebnisse(S.pruefungstermine.filter(ergAppOffen).map((p) => p.id)); }));
  ziel.querySelectorAll("[data-erueck]").forEach((b) => b.addEventListener("click", () => { b.disabled = true; ergebnisRueckgaengig(b.dataset.erueck); }));
  ziel.querySelectorAll("[data-earchiv]").forEach((b) => b.addEventListener("click", () => insArchiv(b.dataset.earchiv)));
  bindeArchivHinweise(ziel); // R1/T2 (Archivierte mit künftigen Terminen)
  archivAltBinden(ziel);     // R1/T2 (Altbestand „bestanden, noch aktiv“)
  if (typeof ptBinde === "function") ptBinde(ziel); // W21: Prüfungstage (Ziehen, Fenster, Mehrere einplanen …)
}
window.addEventListener("hashchange", () => { if (aktuellerBereich().id !== "pruefungen") document.body.classList.remove("kiosk"); });
async function speicherePruefung(id, werte) {
  werte.aktualisiert_am = new Date().toISOString();
  const res = await supa.from("pruefungstermine").update(werte).eq("id", id).select("*");
  if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? (typeof ptFehler === "function" ? ptFehler(res.error) : dbFehlerText(res.error)) : "keine Berechtigung"), true); return null; }
  const i = S.pruefungstermine.findIndex((x) => x.id === id);
  if (i >= 0) S.pruefungstermine[i] = res.data[0];
  return res.data[0];
}
async function setzeHaken(id, feld) {
  const p = S.pruefungstermine.find((x) => x.id === id);
  if (!p) return;
  if (await speicherePruefung(id, { [feld]: !p[feld] })) zeichne();
}
// Praxisprüfung mit Fahrlehrer und Uhrzeit steht als Termin auch in dessen Kalender (2 UE, wie jede Prüfung)
function kalenderZeile(p) {
  const ende = Math.min(KR.hm2min(p.von) + 90, 23 * 60 + 59);
  const bis = KR.pad2(Math.floor(ende / 60)) + ":" + KR.pad2(ende % 60);
  return {
    fahrschule_id: S.fsId, fahrlehrer_id: p.fahrlehrer_id, schueler_id: p.schueler_id, datum: p.datum, von: p.von, bis,
    art: "pruefung", status: "geplant", geloescht: false, payload: { note: "Praxisprüfung (vom Büro geplant)" }, aktualisiert_am: new Date().toISOString(),
  };
}
// W21: Den Kalender-Eintrag des Fahrlehrers legt und zieht der SERVER nach (Trigger auf pruefungstermine). Hier nur der Hinweis, falls das nicht klappte.
async function abgleichKalender(p) {
  if (S.ptFehlt) return abgleichKalenderAlt(p); // alte Datenbank ohne Migration: Büro schreibt den Kalender-Eintrag wie bisher selbst
  window.buKalenderFehler = "";
  return ptKalenderHinweis(p);
}
async function abgleichKalenderAlt(p) {
  const soll = p.art === "praxis" && p.fahrlehrer_id && p.von && p.status !== "abgesagt";
  try {
    if (p.kalender_termin_id && !soll) {
      pruefe(await supa.from("kalender_termine").update({ geloescht: true, aktualisiert_am: new Date().toISOString() }).eq("id", p.kalender_termin_id), "Kalender");
      await speicherePruefung(p.id, { kalender_termin_id: null });
    } else if (p.kalender_termin_id && soll) {
      pruefe(await supa.from("kalender_termine").update(kalenderZeile(p)).eq("id", p.kalender_termin_id), "Kalender");
    } else if (soll) {
      const tid = "pt" + crypto.randomUUID().replace(/-/g, "").slice(0, 20);
      pruefe(await supa.from("kalender_termine").insert(Object.assign({ id: tid, erstellt_von: S.user.id }, kalenderZeile(p))), "Kalender");
      await speicherePruefung(p.id, { kalender_termin_id: tid });
    }
  } catch (e) {
    console.error(e);
    const t = "Prüfung gespeichert, aber nicht im Kalender des Fahrlehrers: " + dbFehlerText(e);
    window.buKalenderFehler = t; // die Karte „Zahlungsaufforderung“ zeigt den Hinweis selbst (sonst läge er unter der Karte)
    toast(t, true);
    return false;
  }
  return true;
}
function schuelerOptionen(gewaehlt, filter) {
  return S.schueler.filter((x) => (istAktiv(x) && (!filter || filter(x))) || x.id === gewaehlt).sort((a, b) => String(a.name).localeCompare(String(b.name), "de"))
    .map((s) => `<option value="${esc(s.id)}"${s.id === gewaehlt ? " selected" : ""}>${esc(s.name)}${s.fahrlehrer_id ? ", " + esc(lehrerName(s.fahrlehrer_id)) : ""}</option>`).join("");
}
// Form in der Fahrlehrer-App aus der Klasse (Lkw-Klassen bleiben, was sie sind; B78 heißt in der App „Automatik“)
function formAusKlasse(k) {
  if (k === "B78") return "Automatik";
  return ["B197", "BE", "C1", "C1E", "C", "CE"].includes(k) ? k : "B";
}
// Unterrichtet der Fahrlehrer diese Klasse? Ohne eingetragene Klassen: unbekannt (null).
// Fahrlehrerlaubnis BE deckt B mit ab, CE deckt C1, C1E und C ab (FahrlG § 1); „C1E“ auch C1, „C“ auch C1.
function lehrtKlasse(l, k) {
  const ks = (l && l.klassen) || [];
  if (!ks.length || !k) return null;
  const deckt = { B: ["B", "B78", "B197"], BE: ["BE", "B+BE", "B", "B78", "B197"], C1: ["C1"], C1E: ["C1E", "C1"], C: ["C", "C1"], CE: ["CE", "C", "C1E", "C1"], BKF: ["BKF"] };
  return ks.some((x) => (deckt[x] || [x]).includes(k));
}
function lehrerOptionen(gewaehlt, mitAuslastung, klasse) {
  let l2 = S.lehrer.filter((l) => l.aktiv !== false || l.id === gewaehlt);
  if (mitAuslastung) { const rang = auslastungListe().map((x) => x.l.id); l2 = l2.slice().sort((a, b) => (rang.indexOf(a.id) + 1 || 999) - (rang.indexOf(b.id) + 1 || 999)); }
  // Wer die Klasse unterrichtet, steht oben; wer sie sicher nicht unterrichtet, unten mit Hinweis
  if (klasse) l2 = l2.slice().sort((a, b) => (lehrtKlasse(a, klasse) === false) - (lehrtKlasse(b, klasse) === false));
  // Der bisherige Fahrlehrer fehlt in der Liste (z. B. Leitung, die nicht mehr fährt): trotzdem zeigen, sonst wechselte Speichern still auf „kein Fahrlehrer“
  const fehlt = gewaehlt && !l2.some((l) => l.id === gewaehlt) ? `<option value="${esc(gewaehlt)}" selected>${esc(lehrerName(gewaehlt))}</option>` : "";
  return `<option value="">– kein Fahrlehrer –</option>` + fehlt + l2.map((l) => `<option value="${esc(l.id)}"${l.id === gewaehlt ? " selected" : ""}>${esc(l.name || l.email)}${mitAuslastung ? esc(auslastungKurz(l.id)) : ""}${klasse && lehrtKlasse(l, klasse) === false ? ` (nicht ${esc(klasse)})` : ""}</option>`).join("");
}
function pruefungDialog(id) {
  const p = id ? S.pruefungstermine.find((x) => x.id === id) : { art: "praxis", datum: KR.addDaysISO(KR.todayISO(), 7), status: "geplant" };
  if (!p) return;
  const body = `<div class="formular">
      <label class="voll">Schüler<select name="schueler_id" required>${id ? "" : '<option value="">– bitte wählen –</option>'}${schuelerOptionen(p.schueler_id)}</select></label>
      <p class="voll warnhinweis" id="pTheorieHinweis" aria-live="polite"></p>
      <label>Art<select name="art"><option value="praxis"${p.art === "praxis" ? " selected" : ""}>Praxisprüfung</option><option value="theorie"${p.art === "theorie" ? " selected" : ""}>Theorieprüfung</option></select></label>
      <label>Klasse<select name="klasse">${klassenOptionen(p.klasse)}</select></label>
      ${ptZeitFeldHTML(p, id)}
      <label data-pt="frei">Datum<input type="date" name="datum" required value="${esc(p.datum || "")}"></label>
      <label data-pt="frei">Uhrzeit<input type="time" name="von" value="${esc(p.von || "")}"></label>
      <label>Fahrlehrer<select name="fahrlehrer_id">${lehrerOptionen(p.fahrlehrer_id, false, p.klasse)}</select></label>
      <label>Prüfer (nur Initialen)<input type="text" name="pruefer" maxlength="10" value="${esc(p.pruefer || "")}"></label>
      <fieldset class="voll"><legend>Haken</legend>${HAKEN.map(([k, , t]) => `<label class="wahl"><input type="checkbox" name="${k}"${p[k] ? " checked" : ""}> ${t}</label>`).join("")}</fieldset>
      <label class="voll">Notiz<input type="text" name="notiz" maxlength="200" value="${esc(p.notiz || "")}"></label>
      ${id && p.status === "geplant" ? `<label class="voll wahl"><input type="checkbox" name="absagen"> Prüfung absagen</label>` : ""}
      ${id && p.status !== "geplant" ? `<label class="voll">Ergebnis korrigieren<select name="status">${Object.entries(P_STATUS).map(([k, v]) => `<option value="${k}"${k === p.status ? " selected" : ""}>${v[1]}</option>`).join("")}</select></label>
        <p class="leise klein voll">Eine Korrektur ändert auch die Akte des Schülers (Datum „bestanden“). Wird eine bestandene Praxisprüfung zurückgenommen, bitte die Reaktivierung unter „Fristen“ prüfen.</p>` : ""}
    </div>
    <p class="leise klein">Praxisprüfungen mit Fahrlehrer und Uhrzeit erscheinen automatisch im Kalender des Fahrlehrers.</p>`;
  const dlg = oeffneDialog(id ? "Prüfung bearbeiten" : "Prüfung planen", body, async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    if (!d.schueler_id) { toast("Bitte einen Schüler wählen.", true); return false; }
    // W21: Zeitfenster an einem Prüfungstag statt freier Uhrzeit (Datum und Uhrzeit ergeben sich aus Tag und Fenster)
    const pz = ptZeitFeldAuswerten(d, p, id);
    if (pz && pz.fehler) { toast(pz.fehler, true); return false; }
    if (pz && pz.tag) { d.datum = pz.datum; d.von = pz.von; }
    if (pz && (pz.tauschen || pz.unveraendert)) { d.datum = p.datum; d.von = p.von ? PT.hm(p.von) : ""; }
    if (!d.datum) { toast("Bitte ein Datum eintragen.", true); return false; }
    { // K8: Zahlung ausstehend – keine neue künftige Praxisprüfung im Kalender des Fahrlehrers
      const sx = S.schueler.find((x) => x.id === d.schueler_id);
      const neuImKalender = !id || !p.kalender_termin_id || d.datum !== p.datum;
      if (d.art === "praxis" && d.datum >= KR.todayISO() && d.fahrlehrer_id && d.von && neuImKalender && sx && bueroGesperrt(sx)) { toast(ZAHLUNG_MELDUNG, true); return false; }
    }
    // W16 Teil 3: Urlaub des Fahrlehrers auch bei Praxisprüfungen (neu, oder Tag/Fahrlehrer geändert; nicht beim Absagen)
    if (typeof vwUrlaubWarnen === "function" && d.art === "praxis" && d.fahrlehrer_id && !d.absagen
      && (!id || d.datum !== p.datum || d.fahrlehrer_id !== (p.fahrlehrer_id || "") || p.art !== "praxis")
      && !(await vwUrlaubWarnen(d.fahrlehrer_id, d.datum))) return false;
    // W36: Überschneidung mit Fahrstunden (gleicher Fahrlehrer oder Schüler) – nur wenn Zeit, Tag, Fahrlehrer oder Schüler sich ändern
    if (typeof ptKfFrage === "function" && d.art === "praxis" && !d.absagen && (d.status || p.status || "geplant") === "geplant") {
      const fl = d.fahrlehrer_id || null, basis = Object.assign({}, p, { id: id || null, schueler_id: d.schueler_id, klasse: d.klasse || null });
      let pr = null, anders = !id || fl !== (p.fahrlehrer_id || null) || d.schueler_id !== p.schueler_id || p.status !== "geplant";
      if (pz && pz.tauschen) {
        const q = S.pruefungstermine.find((x) => x.id === pz.tauschen), tP = p.pruefungstag_id ? ptTag(p.pruefungstag_id) : null, tQ = q && q.pruefungstag_id ? ptTag(q.pruefungstag_id) : null;
        if (q) { pr = [ptKfAus(basis, tQ, q.fenster, q.datum, q.von, fl), ptKfAus(q, tP, p.fenster, p.datum, p.von)]; anders = true; }
      } else if (pz && pz.tag) {
        pr = [ptKfAus(Object.assign(basis, { fenster_anzahl: pz.anzahl }), pz.tag, pz.fenster, null, null, fl)];
        anders = anders || p.pruefungstag_id !== pz.tag.id || p.fenster !== pz.fenster;
      } else if (!(pz && pz.unveraendert) && d.datum && d.von) {
        pr = [ptKfAus(Object.assign(basis, { fenster_anzahl: 1 }), null, null, d.datum, d.von, fl)];
        anders = anders || d.datum !== p.datum || d.von !== (p.von ? PT.hm(p.von) : "") || !!p.pruefungstag_id;
      } else if (pz && pz.unveraendert && anders) pr = [ptKfJetzt(basis, fl)];
      if (pr && anders && !(await ptKfFrage(pr))) return false;
    }
    const werte = {
      schueler_id: d.schueler_id, art: d.art, klasse: d.klasse || null, datum: d.datum, von: d.von || null,
      fahrlehrer_id: d.fahrlehrer_id || null, pruefer: (d.pruefer || "").trim() || null, notiz: (d.notiz || "").trim() || null,
      entgelt_bezahlt: !!d.entgelt_bezahlt, tuev_gutschein: !!d.tuev_gutschein, as_portal: !!d.as_portal,
    };
    if (d.absagen) werte.status = "abgesagt";
    else if (id && d.status && d.status !== p.status) werte.status = d.status;
    const zw = ptZeitWerte(pz, p, id); // W21: statt Datum/Uhrzeit Prüfungstag + Fenster (der Server rechnet Datum und Uhrzeit)
    if (zw) { (zw.weg || []).forEach((k) => delete werte[k]); Object.assign(werte, zw.setze || {}); if (zw.neu) werte.quelle = "buero"; }
    if (id && pz && pz.tauschen) {
      try { await PT.tauschen(supa, id, pz.tauschen); } catch (e) { toast(ptFehler(e), true); return false; }
      await ptNeuLaden(true);
    }
    let gespeichert;
    if (id) gespeichert = await speicherePruefung(id, werte);
    else {
      const res = await supa.from("pruefungstermine").insert(Object.assign({ fahrschule_id: S.fsId, status: "geplant" }, werte)).select("*");
      if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? ptFehler(res.error) : "keine Berechtigung"), true); return false; }
      gespeichert = res.data[0];
      S.pruefungstermine.push(gespeichert);
    }
    if (!gespeichert) return false;
    if (id && werte.status && werte.status !== p.status) await uebertrageErgebnis(gespeichert, werte.status, p.status, p);
    else if (id && gespeichert.status === "bestanden" && gespeichert.datum !== p.datum) {
      // Datum einer bestandenen Prüfung korrigiert: Datum in der Akte mitziehen (nur wenn es von dieser Prüfung stammt)
      const sx = S.schueler.find((x) => x.id === gespeichert.schueler_id), feld = gespeichert.art === "theorie" ? "theorie_bestanden_am" : "praxis_bestanden_am";
      if (sx && sx[feld] === p.datum) {
        const neuW = { [feld]: gespeichert.datum };
        if (gespeichert.art === "praxis" && sx.reakt_notiz === `Praxisprüfung bestanden am ${datumDE(p.datum)}`) neuW.reakt_notiz = `Praxisprüfung bestanden am ${datumDE(gespeichert.datum)}`;
        const res = await supa.from("schueler").update(neuW).eq("id", sx.id).select("id");
        if (!res.error && res.data && res.data.length) Object.assign(sx, neuW);
      }
    }
    window.buKalenderFehler = "";
    const kalenderOk = await abgleichKalender(gespeichert);
    if (zw || (pz && pz.tauschen) || (id && p.pruefungstag_id)) await ptNeuLaden(true); // W21: Server hat Zeiten/Tag nachgezogen
    zeichne();
    // W15c: neue Prüfung → Karte mit „Zahlungsaufforderung senden“ (ein Tipp, nie automatisch); sonst wie bisher
    const karte = !id && !d.absagen && typeof zmNachPruefung === "function" && zmNachPruefung(gespeichert, kalenderOk ? "" : window.buKalenderFehler);
    if (kalenderOk && !karte) toast(d.absagen ? "Prüfung abgesagt" : "Prüfung gespeichert");
    // R1/T2: Status, Klasse oder Schüler geändert: Archiv-Stand frisch holen (nach der Karte/dem Schließen)
    if (gespeichert.art === "praxis" || (id && p.art === "praxis")) setTimeout(() => archivNachPruefung([gespeichert.schueler_id, id ? p.schueler_id : null], { nachBestanden: gespeichert.status === "bestanden" && !!(werte.status || !id) }), 150);
    return true;
  });
  // Theorieprüfung: Hinweis, wenn der Theorieunterricht laut Anwesenheit noch nicht vollständig ist
  const thHinweis = () => {
    const el = dlg.querySelector("#pTheorieHinweis"); if (!el) return;
    const sx = S.schueler.find((x) => x.id === dlg.querySelector("select[name=schueler_id]").value);
    const st = sx && (!id || p.status === "geplant") && dlg.querySelector("select[name=art]").value === "theorie" && theorieOffen(sx) ? theorieStandVon(sx) : null;
    el.textContent = st ? `Hinweis: Laut Anwesenheit in der App hat der Schüler erst ${st.ist} von ${st.soll} Pflicht-Lektionen besucht.` : "";
  };
  dlg.querySelector("select[name=art]").addEventListener("change", thHinweis);
  dlg.querySelector("select[name=schueler_id]").addEventListener("change", thHinweis);
  thHinweis();
  ptZeitFeldBinden(dlg, p, id);
  // Neuer Schüler gewählt: Fahrlehrer und Klasse vom Schüler vorschlagen
  const sel = dlg.querySelector("select[name=schueler_id]");
  sel.addEventListener("change", () => {
    const s = S.schueler.find((x) => x.id === sel.value);
    if (!s) return;
    if (s.fahrlehrer_id) dlg.querySelector("select[name=fahrlehrer_id]").value = s.fahrlehrer_id;
    if (s.klasse) dlg.querySelector("select[name=klasse]").value = s.klasse;
  });
}
/* Prüfungsergebnis → Schülerakte (🗣 Serband 13.10.2026: Haken setzen, landet automatisch beim Schüler)
   Theorie bestanden → theorie_bestanden_am, Praxis bestanden → praxis_bestanden_am + Reaktivierung entfällt.
   Nicht bestanden → Aufgabe „Neuen Termin planen“ für alle im Büro. Alles lässt sich rückgängig machen. */
const ERGEBNIS_RUECK = {}; // pruefung_id -> { status, schueler: {…vorher}, aufgabeId }
// vorher = die Prüfung vor dem Speichern (Datum/Art können im selben Fenster mitgeändert worden sein)
async function uebertrageErgebnis(p, neu, alt, vorher) {
  const s = S.schueler.find((x) => x.id === p.schueler_id);
  if (!s) return {};
  const feld = p.art === "theorie" ? "theorie_bestanden_am" : "praxis_bestanden_am";
  const werte = {};
  if (neu === "bestanden") {
    werte[feld] = p.datum;
    if (p.art === "praxis" && s.reakt_status !== "befreit") Object.assign(werte, { reakt_status: "befreit", reakt_notiz: `Praxisprüfung bestanden am ${datumDE(p.datum)}` });
  } else if (alt === "bestanden") {
    const v = vorher || p, vFeld = v.art === "theorie" ? "theorie_bestanden_am" : "praxis_bestanden_am";
    if (s[vFeld] === v.datum) werte[vFeld] = null; // Korrektur: Datum wieder weg
    // Befreiung von der Reaktivierung, die nur durch diese Prüfung kam, wieder aufheben
    if (v.art === "praxis" && s.reakt_status === "befreit" && s.reakt_notiz === `Praxisprüfung bestanden am ${datumDE(v.datum)}`) Object.assign(werte, { reakt_status: "pruefen", reakt_notiz: null });
  }
  const alteWerte = {};
  for (const k of Object.keys(werte)) alteWerte[k] = s[k] == null ? null : s[k];
  if (Object.keys(werte).length) {
    const res = await supa.from("schueler").update(werte).eq("id", s.id).select("id");
    if (res.error || !res.data || !res.data.length) toast("Ergebnis steht auf der Tafel, aber nicht in der Akte: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true);
    else Object.assign(s, werte);
  }
  let aufgabeId = null;
  const text = `Neuen Termin für die ${p.art === "praxis" ? "Praxis" : "Theorie"}prüfung planen: ${s.name}`;
  const offenGleich = S.aufgaben.filter((a) => a.schueler_id === s.id && !a.erledigt_am && a.text === text);
  // Korrektur auf „bestanden“: die Aufgabe „Neuen Termin planen“ ist erledigt
  if (neu === "bestanden") for (const a of offenGleich) await aendereAufgabe(a.id, { erledigt_am: new Date().toISOString(), erledigt_von: S.user.id, heute: false });
  if (neu === "nicht_bestanden" && alt !== "nicht_bestanden" && !offenGleich.length) {
    const res = await supa.from("schueler_aufgaben").insert({ fahrschule_id: S.fsId, schueler_id: s.id, text, heute: false, faellig_am: KR.addDaysISO(KR.todayISO(), 3), erstellt_von: S.user.id }).select("*");
    if (!res.error && res.data && res.data.length) { S.aufgaben.unshift(res.data[0]); aufgabeId = res.data[0].id; }
  }
  return { vorher: alteWerte, aufgabeId };
}
async function setzeErgebnis(id, neu) {
  const p = S.pruefungstermine.find((x) => x.id === id);
  if (!p || p.status === neu) return false;
  const alt = p.status;
  const gespeichert = await speicherePruefung(id, { status: neu });
  if (!gespeichert) return false;
  const r = await uebertrageErgebnis(gespeichert, neu, alt);
  ERGEBNIS_RUECK[id] = { status: alt, schueler: r.vorher || {}, aufgabeId: r.aufgabeId };
  return { aufgabeNeu: !!r.aufgabeId };
}
async function ergebnisRueckgaengig(id) {
  const r = ERGEBNIS_RUECK[id], p = S.pruefungstermine.find((x) => x.id === id);
  if (!r || !p) return;
  if (!(await speicherePruefung(id, { status: r.status }))) return;
  const s = S.schueler.find((x) => x.id === p.schueler_id);
  if (s && Object.keys(r.schueler).length) {
    const res = await supa.from("schueler").update(r.schueler).eq("id", s.id).select("id");
    if (!res.error && res.data && res.data.length) Object.assign(s, r.schueler);
  }
  if (r.aufgabeId) {
    const res = await supa.from("schueler_aufgaben").delete().eq("id", r.aufgabeId).select("id");
    if (!res.error) S.aufgaben = S.aufgaben.filter((a) => a.id !== r.aufgabeId);
  }
  delete ERGEBNIS_RUECK[id];
  toast("Rückgängig gemacht");
  zeichne();
  if (p.art === "praxis") await archivNachPruefung([p.schueler_id]); // R1/T2: der Server holt den Schüler aus dem Archiv zurück, wenn er wegen dieser Prüfung drin war
}
// R1/T2: Nach bestandener (letzter) Praxisprüfung legt der Server den Schüler selbst ins Archiv (Auslöser archiv_auto_pruefen, Merker
// schueler.archiv_auto_pt). Hier: Stand der betroffenen Schüler frisch holen (auch bei „zurück auf geplant“) und, wenn der Schüler gerade
// archiviert wurde und noch künftige Termine hat, die Frage „auch absagen?“ stellen. Termine werden nie automatisch abgesagt.
// Läuft der Auslöser noch nicht (Migration fehlt), gilt die alte Frage „ins Archiv legen?“.
async function archivNachPruefung(sids, opt) {
  const ids = Array.from(new Set((sids || []).filter(Boolean)));
  if (!ids.length) return;
  const vorher = {};
  ids.forEach((id) => { const s = S.schueler.find((x) => x.id === id); if (s) vorher[id] = istAktiv(s); });
  let res = null;
  try { res = await supa.from("schueler").select("id, inaktiv_seit, archiv_auto_pt").in("id", ids); } catch (e) { res = null; }
  const serverOk = !!res && !res.error && Array.isArray(res.data);
  const neu = [];
  if (serverOk) for (const z of res.data) {
    const s = S.schueler.find((x) => x.id === z.id);
    if (!s) continue;
    s.inaktiv_seit = z.inaktiv_seit || null; s.archiv_auto_pt = z.archiv_auto_pt || null;
    if (vorher[z.id] && !istAktiv(s)) neu.push(s);
  }
  zeichne();
  for (const s of neu) {
    const absagen = await frageKuenftigeTermine(s, { bereitsArchiviert: true });
    if (!absagen || !absagen.length) continue;
    await sageTermineAb(absagen, archivAbsageText(s.name));
  }
  if (opt && opt.altFrage === false) return; // Spalte/Auslöser fehlt (serverOk false) oder hat nicht archiviert: alte Frage unten
  // Server hat nicht archiviert, obwohl alle Pflichtklassen bestanden sind (Auslöser fehlt): alte Frage
  for (const id of ids) {
    const s = S.schueler.find((x) => x.id === id);
    if (!s || !istAktiv(s) || !vorher[id]) continue;
    const st = KR.archivStand(s, S.pruefungstermine.filter((p) => p.schueler_id === id));
    if (st.ok && !s.archiv_auto_pt && opt && opt.nachBestanden) await insArchiv(id); // R1/T2: ohne Migration gilt die alte Frage
  }
}
/* R1/T2: Archiv nach bestandener Prüfung – Hinweise im Bereich „Prüfungen“
   (1) Archivierte (vom Server automatisch, zum Beispiel nach einem Ergebnis aus der App) mit noch künftigen Terminen: Liste, absagen oder so lassen.
   (2) Altbestand: noch aktive Schüler, die schon alle Pflichtklassen bestanden haben: Liste mit „Alle archivieren“ (mit Bestätigung und Rückgängig).
   Es wird nichts automatisch abgesagt und nichts automatisch im Altbestand geändert. */
function archivTermineHinweisHTML() {
  const l = S.schueler.filter((s) => !istAktiv(s) && s.archiv_auto_pt).map((s) => ({ s, n: archivAltTermine(s) })).filter((e) => e.n);
  if (!l.length) return "";
  return `<details class="karte pt-hinweis-karte" data-archivtermine open><summary class="karte-kopf"><h2>${l.length === 1 ? "1 Archivierter hat" : l.length + " Archivierte haben"} noch künftige Termine</h2></summary>
    <ul class="pt-liste">${l.map(({ s, n }) => `<li><span><b>${esc(s.name)}</b>, ${n} künftige${n === 1 ? "r Termin" : " Termine"}, seit ${esc(datumDE(s.inaktiv_seit))} im Archiv</span> <span class="knopfreihe"><button class="knopf klein haupt" data-aterm="${esc(s.id)}" type="button">Termine absagen</button><button class="knopf klein" data-alassen="${esc(s.id)}" type="button">So lassen</button></span></li>`).join("")}</ul></details>`;
}
let ARCHIV_ALT = { zeit: 0, liste: null, laedt: false };
// S1: künftige unterschriebene Stunden (ab morgen) mitzählen: Sie bleiben beim Absagen stehen, das Büro soll sie aber sehen
function archivAltTermine(s) { return kuenftigeTermineVon(s.id).length + kuenftigeTermineVon(s.id, true).filter((t) => t.datum > KR.todayISO()).length + kuenftigePruefungenVon(s.id).length; }
function archivAltHTML() {
  const l = (ARCHIV_ALT.liste || []).filter((e) => istAktiv(e.s));
  if (!l.length) return "";
  return `<details class="karte pt-hinweis-karte" data-archivalt><summary class="karte-kopf"><h2>${l.length} Schüler ${l.length === 1 ? "hat" : "haben"} bestanden und ${l.length === 1 ? "ist" : "sind"} noch aktiv</h2><button class="knopf klein haupt" data-aaalle type="button">Alle archivieren</button></summary>
    <ul class="pt-liste">${l.map((e) => `<li><span><b>${esc(e.s.name)}</b>, ${esc(klasseVon(e.s) || "")}, letzte Prüfung am ${esc(datumDE(e.datum))}${archivAltTermine(e.s) ? `, <span class="marke-pill gelb" data-aaterm>hat noch ${archivAltTermine(e.s)} künftige${archivAltTermine(e.s) === 1 ? "n Termin" : " Termine"}</span>` : ""}</span><button class="knopf klein" data-aaein="${esc(e.s.id)}" type="button">Ins Archiv</button></li>`).join("")}</ul>
    <p class="leise klein">Nur wenn alle Pflichtklassen bestanden sind (B + BE und C + CE: beide Prüfungen). Neue Prüfungen archivieren selbst, das hier ist der Altbestand.</p></details>`;
}
async function archivAltLaden(frisch) {
  if (ARCHIV_ALT.laedt || (!frisch && ARCHIV_ALT.liste && Date.now() - ARCHIV_ALT.zeit < 60000)) return false;
  ARCHIV_ALT.laedt = true;
  try {
    const res = await alleSeiten(() => supa.from("pruefungstermine").select("id, schueler_id, art, klasse, status, datum").eq("fahrschule_id", S.fsId).eq("art", "praxis").eq("status", "bestanden").order("datum").order("id"));
    if (!res || res.error || !res.data) return false;
    const nach = {};
    res.data.forEach((p) => { (nach[p.schueler_id] = nach[p.schueler_id] || []).push(p); });
    const heute = KR.todayISO(), l = [];
    for (const s of S.schueler) {
      if (!istAktiv(s) || !nach[s.id]) continue;
      const st = KR.archivStand(s, nach[s.id]);
      if (st.ok) l.push({ s, datum: st.datum > heute ? heute : st.datum });
    }
    l.sort((a, b) => String(a.s.name).localeCompare(String(b.s.name), "de"));
    ARCHIV_ALT.liste = l; ARCHIV_ALT.zeit = Date.now();
    return true;
  } catch (e) { return false; } finally { ARCHIV_ALT.laedt = false; }
}
async function archivAltSetzen(eintraege, wert) {
  const getan = [];
  for (const e of eintraege) {
    const res = await supa.from("schueler").update({ inaktiv_seit: wert === null ? null : e.datum }).eq("id", e.s.id).select("id");
    if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung für diesen Schüler"), true); continue; }
    e.s.inaktiv_seit = wert === null ? null : e.datum; e.s.archiv_auto_pt = null;
    getan.push(e);
  }
  ARCHIV_ALT.zeit = 0;
  return getan;
}
async function archivAltArchivieren(eintraege, alle) {
  if (!eintraege.length) { if (alle) toast("Alle haben noch künftige Termine, bitte einzeln archivieren."); return; }
  const uebersprungen = alle ? (ARCHIV_ALT.liste || []).filter((e) => istAktiv(e.s) && archivAltTermine(e.s)).length : 0;
  const text = eintraege.length === 1 ? `${eintraege[0].s.name} ins Archiv legen?` : `${eintraege.length} Schüler ins Archiv legen?`;
  if (!(await bestaetige(text, (uebersprungen ? `${uebersprungen} mit künftigen Terminen ${uebersprungen === 1 ? "bleibt" : "bleiben"} aktiv, ${uebersprungen === 1 ? "er lässt" : "sie lassen"} sich einzeln archivieren. ` : "") + "Sie haben die Prüfung bestanden. Archivierte stehen im Reiter „Archiv“, sind überall ausgeblendet und zählen nicht mehr bei Fristen, Reaktivierung und Auslastung. Termine bleiben, wie sie sind. Du kannst das gleich mit „Rückgängig“ zurücknehmen.", eintraege.length === 1 ? "Ja, ins Archiv" : "Ja, alle archivieren"))) return;
  const getan = await archivAltSetzen(eintraege, "archiv");
  zeichne();
  if (!getan.length) return;
  toastUndo(getan.length === 1 ? `${getan[0].s.name} liegt jetzt im Archiv.` : `${getan.length} Schüler liegen jetzt im Archiv.`, async () => { await archivAltSetzen(getan, null); zeichne(); toast("Zurückgenommen"); }, { ms: undoMsFuer(getan.length) });
}
function bindeArchivHinweise(ziel) {
  ziel.querySelectorAll("[data-aterm]").forEach((b) => b.addEventListener("click", async () => {
    const s = S.schueler.find((x) => x.id === b.dataset.aterm);
    if (!s) return;
    const absagen = await frageKuenftigeTermine(s, { bereitsArchiviert: true });
    if (absagen && absagen.length) await sageTermineAb(absagen, archivAbsageText(s.name));
    else if (absagen) { /* „Termine lassen“ gewählt: Hinweis bleibt, bis „So lassen“ gedrückt wird */ }
  }));
  ziel.querySelectorAll("[data-alassen]").forEach((b) => b.addEventListener("click", async () => {
    const id = b.dataset.alassen, s = S.schueler.find((x) => x.id === id);
    if (!s) return;
    const alt = s.archiv_auto_pt;
    if (await speichereSchueler(id, { archiv_auto_pt: null }, `${s.name}: Termine bleiben, Hinweis weg`)) toastUndo(`${s.name}: Termine bleiben, Hinweis weg`, async () => { await speichereSchueler(id, { archiv_auto_pt: alt }, "Zurückgenommen"); });
  }));
  ziel.querySelectorAll("[data-aaalle]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); archivAltArchivieren((ARCHIV_ALT.liste || []).filter((e) => istAktiv(e.s) && !archivAltTermine(e.s)), true); })); // mit künftigen Terminen: nur einzeln
  ziel.querySelectorAll("[data-aaein]").forEach((b) => b.addEventListener("click", () => archivAltArchivieren((ARCHIV_ALT.liste || []).filter((e) => e.s.id === b.dataset.aaein))));
}
function archivAltBinden(ziel) {
  const box = ziel.querySelector("#archivAltBox");
  if (!box) return;
  archivAltLaden().then((neu) => { const b = document.getElementById("archivAltBox"); if (neu && b) { b.innerHTML = archivAltHTML(); bindeArchivHinweise(b); } });
}
async function insArchiv(sid) {
  const s = S.schueler.find((x) => x.id === sid);
  if (!s || !istAktiv(s)) return;
  if (await bestaetige(`${s.name} ins Archiv legen?`, "Der Schüler hat bestanden. Archivierte Schüler stehen im Reiter „Archiv“, sind überall ausgeblendet und zählen nicht mehr bei Fristen, Reaktivierung und Auslastung. Du kannst das jederzeit rückgängig machen.", "Ja, ins Archiv")) {
    const absagen = await frageKuenftigeTermine(s);
    if (absagen === null) return;
    if (!(await speichereSchueler(s.id, { inaktiv_seit: KR.todayISO() }, `${s.name} liegt jetzt im Archiv.`)) || !absagen.length) return;
    await sageTermineAb(absagen, archivAbsageText(s.name));
  }
}
// Akte: alle Prüfungen des Schülers (Tafel und App), gleicher Tag und gleiche Art nur einmal
function pruefungenAkteHTML(sid) {
  const x = S.schueler.find((y) => y.id === sid) || {};
  const map = {};
  for (const e of S.pruefungen) {
    if (e.schueler_id !== sid || !e.datum) continue;
    const ok = e.result === "pass" || e.result === "bestanden", nein = e.result === "fail" || e.result === "nicht_bestanden";
    map["praxis|" + e.datum] = { art: "praxis", datum: e.datum, status: ok ? "bestanden" : nein ? "nicht_bestanden" : "geplant", quelle: "App" };
  }
  for (const p of S.pruefungstermine) {
    if (p.schueler_id !== sid || p.status === "abgesagt") continue;
    const app = map[p.art + "|" + p.datum];
    // Tafel noch „geplant“, aber der Fahrlehrer hat in der App schon ein Ergebnis: das Ergebnis zeigen
    const status = p.status === "geplant" && app && app.status !== "geplant" ? app.status : p.status;
    map[p.art + "|" + p.datum] = { art: p.art, datum: p.datum, status, zeit: p.von ? ptZeitText(p) : "", lehrer: p.fahrlehrer_id, pruefer: p.pruefer, quelle: status !== p.status ? "App (Tafel noch offen)" : "Tafel" };
  }
  const l = Object.values(map).sort((a, b) => b.datum.localeCompare(a.datum));
  const versuche = (art) => l.filter((e) => e.art === art && e.status !== "geplant").length;
  const kopf = [x.theorie_bestanden_am ? `<span class="marke-pill gruen">✓ Theorie bestanden ${esc(datumDE(x.theorie_bestanden_am))}</span>` : "",
    x.praxis_bestanden_am ? `<span class="marke-pill gruen">✓ Praxis bestanden ${esc(datumDE(x.praxis_bestanden_am))}</span>` : ""].join(" ");
  const kurz = (n) => String(n || "").split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase() + ".").join(""); // Prüfer nur mit Initialen
  return `<h3>Prüfungen</h3>${kopf ? `<p>${kopf}</p>` : ""}
    ${l.length ? `<ul class="pruef-akte">${l.map((e) => {
      const [f, t] = P_STATUS[e.status] || P_STATUS.geplant;
      return `<li><span class="marke-pill ${e.art === "praxis" ? "gruen" : "blau"}">${e.art === "praxis" ? "Praxis" : "Theorie"}</span> ${esc(datumDE(e.datum))}${e.zeit ? " " + esc(e.zeit) : ""} <span class="marke-pill ${f}">${esc(t)}</span><span class="leise klein">${e.lehrer ? esc(lehrerName(e.lehrer)) + ", " : ""}${e.pruefer ? "Prüfer " + esc(kurz(e.pruefer)) + ", " : ""}${e.quelle}</span></li>`;
    }).join("")}</ul><p class="leise klein">Versuche: Theorie ${versuche("theorie")}, Praxis ${versuche("praxis")}.</p>` : `<p class="leise klein">Noch keine Prüfung eingetragen.</p>`}`;
}
function ergebnisDialog(id) {
  const p = S.pruefungstermine.find((x) => x.id === id);
  if (!p) return;
  const s = S.schueler.find((x) => x.id === p.schueler_id) || {};
  const body = `<p>${p.art === "praxis" ? "Praxisprüfung" : "Theorieprüfung"} von <b>${esc(s.name || "")}</b> am ${esc(datumDE(p.datum))}.</p>
    <div class="formular"><fieldset class="voll"><legend>Ergebnis</legend>
      <label class="wahl"><input type="radio" name="ergebnis" value="bestanden"> bestanden</label>
      <label class="wahl"><input type="radio" name="ergebnis" value="nicht_bestanden"> nicht bestanden</label>
    </fieldset></div>
    <p class="leise klein">${p.art === "theorie" ? "Bei „bestanden“ wird das Datum in der Akte eingetragen: Ab dann hat er 12 Monate für die Praxisprüfung." : "Bei „bestanden“ steht das Datum in der Akte und die Reaktivierung entfällt."} Bei „nicht bestanden“ entsteht die Aufgabe „Neuen Termin planen“.</p>`;
  oeffneDialog("Ergebnis eintragen", body, async (form) => {
    const e = new FormData(form).get("ergebnis");
    if (!e) { toast("Bitte bestanden oder nicht bestanden wählen.", true); return false; }
    if (!(await setzeErgebnis(id, e))) return false;
    toast(e === "bestanden" ? "Glückwunsch! Ergebnis gespeichert." : "Ergebnis gespeichert");
    zeichne();
    if (p.art === "praxis") setTimeout(() => archivNachPruefung([p.schueler_id], { nachBestanden: e === "bestanden" }), 150); // nach dem Schließen fragen
    return true;
  }, "Speichern");
}

/* ---------- Auslastung je Fahrlehrer ---------- */
// Regel (Serband und Büro, 09.10.2026): 12 UE am Tag, 5 Tage = 60 UE pro Woche. „Voll“ ist ein Fahrlehrer erst, wenn er
// demselben Schüler in der Woche nicht mehr zwei Termine (je 90 Minuten) geben kann.
const UE_PRO_WOCHE_STANDARD = 60, UE_PRO_TAG = 12;
function ueProWoche() {
  const k = (S.fs && S.fs.konfiguration) || {};
  return Number(k.ueProWoche) > 0 ? Number(k.ueProWoche) : UE_PRO_WOCHE_STANDARD;
}
function montagVon(iso) { const wt = (KR.parseISO(iso).getDay() + 6) % 7; return KR.addDaysISO(iso, -wt); }
function auslastungWoche(lehrerId, montag) {
  const bis = KR.addDaysISO(montag, 6);
  let belegt = 0, gesperrt = 0;
  const blockTag = {};
  for (const t of S.termine) {
    if (t.fahrlehrer_id !== lehrerId || t.datum < montag || t.datum > bis || !t.von || !t.bis) continue;
    const ue = Math.max(KR.hm2min(t.bis) - KR.hm2min(t.von), 0) / 45;
    if (t.art === "block") { const wt = (KR.parseISO(t.datum).getDay() + 6) % 7; if (wt < 5) blockTag[t.datum] = (blockTag[t.datum] || 0) + ue; }
    else belegt += ue;
  }
  for (const d of Object.keys(blockTag)) gesperrt += Math.min(blockTag[d], UE_PRO_TAG); // je Tag höchstens 12 UE; nur Montag bis Freitag
  const kapazitaet = Math.max(ueProWoche() - gesperrt, 0);
  const frei = Math.max(kapazitaet - belegt, 0);
  const termine = Math.floor(frei / 2 + 1e-9); // freie 90-Minuten-Termine
  return {
    montag, belegt: Math.round(belegt * 10) / 10, kapazitaet: Math.round(kapazitaet * 10) / 10,
    pct: kapazitaet > 0 ? Math.round(belegt / kapazitaet * 100) : 100,
    freieTermine: termine, platz: Math.floor(termine / 2), voll: termine < 2,
  };
}
function auslastungListe() {
  const heute = KR.todayISO(), diese = montagVon(heute), naechste = KR.addDaysISO(diese, 7);
  const zahl = {};
  const wartet = {};
  for (const x of aktiveSchueler()) if (x.fahrlehrer_id) { if (wartetArt(x)) wartet[x.fahrlehrer_id] = (wartet[x.fahrlehrer_id] || 0) + 1; else zahl[x.fahrlehrer_id] = (zahl[x.fahrlehrer_id] || 0) + 1; }
  return S.lehrer.filter((l) => l.aktiv !== false).map((l) => ({ l, schueler: zahl[l.id] || 0, wartend: wartet[l.id] || 0, diese: auslastungWoche(l.id, diese), naechste: auslastungWoche(l.id, naechste) }))
    .sort((a, b) => (b.naechste.freieTermine - a.naechste.freieTermine) || (a.schueler - b.schueler));
}
function auslastungAmpel(w) {
  if (w.voll) return ["rot", "voll"];
  if (w.pct >= 80) return ["gelb", "fast voll"];
  return ["gruen", "hat Platz"];
}
function auslastungBalken(w) {
  const f = auslastungAmpel(w)[0];
  return `<span class="stand"><span class="stand-spur"><span class="stand-balken ausl-${f}" style="width:${Math.min(w.pct, 100)}%"></span></span><span class="stand-zahl">${w.pct} %</span></span>`;
}
// Kurztext für Auswahllisten („Fahrlehrer zuweisen“)
function auslastungKurz(lehrerId) {
  const x = auslastungListe().find((y) => y.l.id === lehrerId);
  if (!x) return "";
  return `, nächste Woche ${x.naechste.pct} %${x.naechste.voll ? " (voll)" : `, Platz für ${x.naechste.platz}`}`;
}
function renderAuslastung() {
  const liste = auslastungListe();
  const heute = KR.todayISO(), diese = montagVon(heute), naechste = KR.addDaysISO(diese, 7);
  const ohne = aktiveSchueler().filter((x) => !x.fahrlehrer_id).length;
  const frei = liste.filter((x) => !x.naechste.voll);
  const empfehlung = frei.length
    ? `<div class="kachel gruen"><div class="wert">${esc(frei[0].l.name || frei[0].l.email)}</div><div class="name">Nächster Schüler zu: hat nächste Woche noch ${frei[0].naechste.freieTermine} freie Termine (Platz für ${frei[0].naechste.platz} neue Schüler)</div></div>`
    : `<div class="kachel rot"><div class="wert">Alle voll</div><div class="name">Kein Fahrlehrer hat nächste Woche zwei freie Termine</div></div>`;
  const zeilen = liste.map((x) => {
    const [af, at] = auslastungAmpel(x.naechste);
    return `<tr>
      <td><b>${esc(x.l.name || x.l.email)}</b><div class="unter">${x.schueler} aktive Schüler${x.wartend ? `, ${x.wartend} auf der Warteliste (zählen nicht)` : ""}</div></td>
      <td>${auslastungBalken(x.diese)}<div class="unter">${x.diese.belegt} von ${x.diese.kapazitaet} UE</div></td>
      <td>${auslastungBalken(x.naechste)}<div class="unter">${x.naechste.belegt} von ${x.naechste.kapazitaet} UE</div></td>
      <td class="zahlspalte nur-sehr-breit">${x.naechste.freieTermine}</td>
      <td class="zahlspalte nur-sehr-breit">${x.naechste.platz}</td>
      <td><span class="marke-pill ${af}">${at}</span><div class="unter nur-unter">${x.naechste.freieTermine} freie Termine, Platz für ${x.naechste.platz}</div></td>
    </tr>`;
  }).join("");
  return `<div class="kacheln">
      <div class="kachel"><div class="wert">${liste.length}</div><div class="name">Fahrlehrer</div></div>
      ${empfehlung}
      <div class="kachel${ohne ? " rot" : ""}"><div class="wert">${ohne}</div><div class="name">Schüler ohne Fahrlehrer</div></div>
    </div>
    <div class="karte">
      <div class="karte-kopf"><h2>Wer hat noch Platz?</h2><a class="knopf" href="#schueler?lehrer=ohne">Schüler ohne Fahrlehrer zeigen</a></div>
      <table class="tabelle"><thead><tr><th>Fahrlehrer</th><th>Diese Woche<div class="th-unter">ab ${esc(datumDE(diese).slice(0, 6))}</div></th><th>Nächste Woche<div class="th-unter">ab ${esc(datumDE(naechste).slice(0, 6))}</div></th><th class="zahlspalte nur-sehr-breit">Freie Termine</th><th class="zahlspalte nur-sehr-breit">Platz für neue Schüler</th><th>Ergebnis</th></tr></thead><tbody>${zeilen || `<tr><td colspan="6" class="leer">Keine Fahrlehrer.</td></tr>`}</tbody></table>
      <p class="leise klein">So wird gerechnet: ${ueProWoche()} UE pro Woche (Standard: 12 UE am Tag, 5 Tage). Blockierte Zeiten (Montag bis Freitag, höchstens 12 UE am Tag) zählen nicht zur Kapazität. Ein Termin dauert 90 Minuten = 2 UE. <b>Voll</b> ist ein Fahrlehrer, wenn er einem Schüler nicht mehr zwei Termine in der Woche geben kann. Ein neuer Schüler braucht zwei Termine pro Woche. Schüler auf der Warteliste (wartet auf Theorie oder Praxisprüfung, ohne neue Fahrstunden oder Prüfungstermin) und archivierte Schüler werden nicht mitgezählt. Die Liste ist so sortiert, dass der Fahrlehrer mit den meisten freien Terminen oben steht.</p>
    </div>`;
}

/* ---------- Schüler ---------- */
const FARBTYP = { rot: ["Rot", "#D64534"], gelb: ["Gelb", "#E0A32E"], gruen: ["Grün", "#3FAE6B"], blau: ["Blau", "#2F7DD1"] };
function farbPunkt(a) {
  const f = a && FARBTYP[a.profil];
  return f ? `<span class="farbpunkt" style="background:${f[1]}" title="Farbprofil ${f[0]}" aria-label="Farbprofil ${f[0]}"></span>` : `<span class="farbpunkt ohne" title="kein Farbprofil"></span>`;
}
function standHTML(a, x) {
  const p = a && typeof a.standPct === "number" ? Math.max(0, Math.min(100, Math.round(a.standPct))) : null;
  if (p == null) return '<span class="leise">–</span>';
  // W22: Umschreiber gerade im Büro geändert, die App des Fahrlehrers hat den Stand noch nicht neu berechnet → keine alte Zahl zeigen
  // Nur wenn eine Fahrlehrer-App den Stand nachliefern kann (Fahrlehrer mit App); sonst stünde der Text dauerhaft
  const fl = x && x.fahrlehrer_id ? teamPerson(x.fahrlehrer_id) : null;
  if (x && fl && !fl.ohne_app && istUmschreiber(x) !== !!a.umschreiber) return '<span class="leise klein" title="Sonderfahrten zählen jetzt anders. Die Zahl kommt mit dem nächsten Abgleich der Fahrlehrer-App.">wird neu berechnet</span>';
  return `<span class="stand"><span class="stand-spur"><span class="stand-balken" style="width:${p}%"></span></span><span class="stand-zahl">${p} %</span></span>`;
}
function paketName(id) { const p = S.pakete.find((x) => x.id === id); return p ? p.name : ""; }
function neueSchuelerId() { return "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
let slCsvListe = { liste: [], sicht: "aktiv" }; // R1 T4: die gerade gezeigte Liste (mit Filtern) für „Als CSV“
/* Eine Auswahl für zwei Ansichten: die Tabelle am PC (renderSchueler) und die Zeilen am Handy (buero-handy.js).
   schuelerWahl(): was in der Adresse steht. w (freiwillig) geht vor, das ist am Handy die Wahl im offenen Filter-Blatt.
   schuelerFiltern(): die passenden Schüler, nach Namen sortiert. „hinweis“ gibt es nur am Handy, der PC beachtet es nicht. */
function schuelerWahl(w) {
  const p = (n) => (w && n in w ? w[n] : fristenParam(n)) || "";
  return { lehrer: p("lehrer"), suche: p("suche").trim().toLowerCase(), sicht: ["inaktiv", "warte", "alle"].includes(p("sicht")) ? p("sicht") : "aktiv", klasse: p("klasse"),
    notiz: ["offen", "ungelesen", "theorie"].includes(p("notiz")) ? p("notiz") : "", hinweis: p("hinweis") === "1" };
}
function schuelerFiltern({ lehrer, suche, sicht, klasse, notiz, hinweis }) {
  let liste = S.schueler.filter((x) => sicht === "alle" || (sicht === "inaktiv" ? !istAktiv(x) : sicht === "warte" ? !!wartetArt(x) : istAktiv(x) && !wartetArt(x)));
  if (klasse) liste = liste.filter((x) => klasseVon(x) === klasse);
  if (notiz === "theorie") liste = liste.filter(theorieOffen);
  else if (notiz) liste = liste.filter((x) => { const o = offeneNotizen(x.id); return notiz === "offen" ? o.length > 0 : o.some((n) => !S.gelesen.some((g) => g.notiz_id === n.id)); });
  if (lehrer === "ohne") liste = liste.filter((x) => !x.fahrlehrer_id);
  else if (lehrer) liste = liste.filter((x) => x.fahrlehrer_id === lehrer);
  if (suche) liste = liste.filter((x) => schuelerTreffer(x, suche));
  if (hinweis) { const d = hinweisDaten(); liste = liste.filter((x) => schuelerHinweis(x, d)); }
  return liste.sort((a, b) => String(a.name).localeCompare(String(b.name), "de"));
}
// Wo die Suche etwas findet: "name", "kundennummer", "telefon", "bewerbernummer" oder "" (suche klein geschrieben, ohne Rand)
function schuelerTreffer(x, suche) {
  const kn = suche.replace(/^k[-\s]?/, "").replace(/^0+(?=\d)/, ""), eng = suche.replace(/\s/g, "");
  return (x.name || "").toLowerCase().includes(suche) ? "name"
    : /^\d+$/.test(kn) && x.kundennummer && (String(x.kundennummer) === kn || kundennummerAnzeige(x).toLowerCase().includes(suche)) ? "kundennummer"
    : (x.telefon || "").replace(/\s/g, "").includes(eng) ? "telefon"
    : (x.bewerbernummer || "").toLowerCase().replace(/\s/g, "").includes(eng) ? "bewerbernummer" : "";
}
function schuelerZahlen() { const warte = wartendeSchueler().length, da = aktiveSchueler().length; return { aktiv: da - warte, warte, inaktiv: S.schueler.length - da }; }
/* Der eine Hinweis je Schüler (Handy-Liste): das Dringendste zuerst, der erste Treffer gilt. Liefert { stufe: "rot" | "gelb" | "", text } oder null.
   Hier wird nichts gerechnet: gleiche Stufen und Regeln wie heuteWarnungen(), zaehleFristen() und zaehlePruefungen(). Eine neue Warnung zu einem Schüler hier ergänzen.
   Nicht dabei, weil es schon woanders steht: „ohne Fahrlehrer“ (zweite Zeile und eigener Filter), Erste Hilfe und lange ohne Fahrstunde (eigenes Fenster auf „Heute“).
   Die Zeile hat keine Spaltenüberschrift: Der Text muss selbst sagen, worum es geht („Reaktivierung bald“, nicht „bald fällig“).
   Texte kurz halten: Bei 360 px muss daneben der Name des Fahrlehrers passen. d = hinweisDaten(), für eine ganze Liste nur einmal holen. */
function hinweisDaten() {
  const d = { heute: KR.todayISO(), aufgabe: {}, pruefung: {}, gelesen: new Set(S.gelesen.map((g) => g.notiz_id)), notizen: {}, gesperrt: new Set(S.lehrer.filter((l) => l.aktiv === false).map((l) => l.id)) };
  const bis14 = KR.addDaysISO(d.heute, 14), merke = (wo, id, rang) => { if (id && !(wo[id] <= rang)) wo[id] = rang; };
  for (const a of fuerMich()) { // 0 überfällig, 1 dringend, 2 heute. Aufgaben für andere Personen zählen nicht, wie auf „Heute“
    const st = aufgabeStufe(a), ueber = (a.faellig_am && a.faellig_am < d.heute) || (typeof agUeberfaellig === "function" && agUeberfaellig(a));
    if (st !== "spaeter") merke(d.aufgabe, a.schueler_id, st === "heute" ? 2 : ueber ? 0 : 1);
  }
  for (const p of S.pruefungstermine) { // 0 Ergebnis fehlt, 1 Ergebnis aus der App, 2 offene Haken
    if (ergAppOffen(p)) merke(d.pruefung, p.schueler_id, 1);
    if (p.status === "geplant" && (p.datum < d.heute || (p.datum <= bis14 && HAKEN.some(([k]) => !p[k])))) merke(d.pruefung, p.schueler_id, p.datum < d.heute ? 0 : 2);
  }
  for (const n of S.notizen) if (!n.erledigt_am) (d.notizen[n.schueler_id] = d.notizen[n.schueler_id] || []).push(n);
  return d;
}
function schuelerHinweis(x, d = hinweisDaten()) {
  const h = (stufe, text) => ({ stufe, text }), heute = d.heute;
  if (!istAktiv(x)) return zahlungSperre(x) ? h("rot", "Zahlung offen") : null; // Archiv: alles andere ist vorbei
  const r = KR.reaktInfo(x, heute), t = KR.theorieInfo(x, heute).stufe, a = KR.antragInfo(x, heute).stufe, f = KR.theorieFristInfo(x, heute).stufe, u = KR.umschreibInfo(x, heute).stufe;
  const ag = d.aufgabe[x.id], pr = d.pruefung[x.id], nz = d.notizen[x.id] || [];
  if (zahlungSperre(x)) return h("rot", "Zahlung ausstehend");
  if (r.stufe === "gesperrt") return h("rot", "Reaktivierung fällig"); // „überfällig“ passt bei 360 px nicht neben „ohne Fahrlehrer“
  if (f === "abgelaufen") return h("rot", "Theorie-Frist vorbei");
  if (a === "abgelaufen") return h("rot", "Antrag abgelaufen");
  if (u === "abgelaufen") return h("rot", "Führerschein abgelaufen");
  if (t === "abgelaufen") return h("rot", "Theorie abgelaufen");
  if (ag === 0 || ag === 1) return h("rot", ag ? "Aufgabe dringend" : "Aufgabe überfällig");
  if (nz.some((n) => n.art === "stopp")) return h("rot", "Stopp-Notiz");
  if (pr === 0 || pr === 1) return h("gelb", pr ? "Ergebnis übernehmen" : "Ergebnis fehlt");
  if (x.fahrlehrer_id && d.gesperrt.has(x.fahrlehrer_id)) return h("gelb", "Fahrlehrer gesperrt");
  if (ag === 2) return h("gelb", "Aufgabe heute");
  if (r.stufe === "pruefen_faellig") return h("gelb", "Reaktivierung prüfen");
  if (r.stufe === "bald") return h("gelb", "Reaktivierung bald");
  if (f === "bald") return h("gelb", "Theorie-Frist bald");
  if (a === "bald") return h("gelb", "Antrag läuft ab");
  if (u === "bald") return h("gelb", "Führerschein läuft ab");
  if (u === "land_pruefen" || u === "ohne_datum") return h("gelb", UMSCHREIB_TEXT[u][1]);
  if (t === "bald" || t === "demnaechst") return h("gelb", "Theorie läuft ab");
  if (pr === 2) return h("gelb", "Prüfung vorbereiten");
  if (nz.some((n) => !d.gelesen.has(n.id))) return h("gelb", "Notiz ungelesen");
  return ohneVertragsdatum(x, r) ? h("", REAKT_TEXT.ohne_datum[1]) : null;
}
function renderSchueler() {
  const w = schuelerWahl(), { lehrer: lehrerFilter, sicht, klasse: klasseF, notiz: notizF } = w, n = schuelerZahlen();
  const liste = schuelerFiltern(Object.assign({}, w, { hinweis: false }));
  const heute = KR.todayISO();
  const naechster = {};
  for (const t of S.termine) if (t.datum >= heute && t.schueler_id && (!naechster[t.schueler_id] || t.datum < naechster[t.schueler_id])) naechster[t.schueler_id] = t.datum;
  const zeilen = liste.map((x) => {
    const r = KR.reaktInfo(x, heute);
    const [rf, rt] = reaktText(x, r);
    const a = x.ausbildung || {};
    const theo = typeof a.theoriePct === "number" ? Math.round(a.theoriePct) + " %" : "–";
    const b197 = x.klasse === "B197";
    const testfahrt = b197 ? (x.b197_testfahrt_am ? `<span class="marke-pill gruen">Testfahrt ✓ ${esc(datumDE(x.b197_testfahrt_am).slice(0, 6))}</span>` : `<span class="marke-pill gelb">Testfahrt offen</span>`) : "";
    return `<tr${istAktiv(x) ? "" : ' class="inaktivzeile"'}>
      <td><div class="name-zeile">${farbPunkt(a)}<a class="name-link" href="${akteLink(x.id)}"><b>${esc(x.name)}</b></a></div><div class="unter">${kundennummerAnzeige(x) ? `<span class="kundennr">${esc(kundennummerAnzeige(x))}</span> ` : ""}${istAktiv(x) ? "" : `im Archiv seit ${esc(datumDE(x.inaktiv_seit))}, `}${ausgeblendetAm(x) ? `<span class="hinweis-ausgeblendet-klein">vom Fahrlehrer ausgeblendet am ${esc(datumDE(ausgeblendetAm(x).slice(0, 10)))}</span>, ` : ""}${wartetArt(x) ? `<span class="marke-pill gelb">${esc(WARTE_TEXT[wartetArt(x)])}</span> ` : ""}${(istAktiv(x) && bueroGesperrt(x)) || zahlungSperre(x) ? zahlungPill(x) + " " : ""}${esc(x.telefon || "")}${x.email ? ", " + esc(x.email) : ""}</div><div class="unter nur-unter">${esc(klasseVon(x))}, ${esc(artName(x.ausbildungsart))}${bkListenPaket(x)}</div></td>
      <td>${x.fahrlehrer_id ? esc(lehrerName(x.fahrlehrer_id)) : '<span class="marke-pill rot">ohne Fahrlehrer</span>'}</td>
      <td class="nur-sehr-breit">${esc(klasseVon(x))}<div class="unter">${esc(artName(x.ausbildungsart))}${bkListenPaket(x)}${a.beginn ? `, seit <span class="datum">${esc(datumDE(a.beginn))}</span>` : ""}</div></td>
      <td>${standHTML(a, x)}<div class="unter">Theorie ${esc(theo)}</div></td>
      <td class="nur-sehr-breit">${naechster[x.id] ? esc(datumDE(naechster[x.id])) : '<span class="leise">–</span>'}</td>
      <td>${istAktiv(x) ? `<span class="marke-pill ${rf}">${rt}</span>` : '<span class="leise">–</span>'}${testfahrt ? `<div class="unter">${testfahrt}</div>` : ""}${notizPill(x.id)}${aufgabePill(x.id)}</td>
      <td class="aktionen"><div class="aktionen-box">${b197 && !x.b197_testfahrt_am && istAktiv(x) ? `<button class="knopf klein" data-testfahrt="${esc(x.id)}" type="button">Testfahrt ✓</button>` : ""}${zahlungKnoepfe(x, { kurz: true })}${typeof belegDarf === "function" && belegDarf() ? `<button class="knopf klein" data-sbeleg="${esc(x.id)}" type="button" title="Zahlungsbeleg (Quittung) erstellen">Beleg</button>` : ""}${typeof punkteAn === "function" && punkteDarf() && punkteAn() ? `<button class="knopf klein" data-spunkte="${esc(x.id)}" type="button" title="Punktekonto des Schülers">Punkte</button>` : ""}<a class="knopf klein" data-snachweis="${esc(x.id)}" href="${akteLink(x.id, "nachweis")}" title="Ausbildungsnachweis: Fahrstunden, Unterschriften, Druck">Nachweis</a><button class="knopf klein" data-sbearb="${esc(x.id)}" type="button">Bearbeiten</button></div></td>
    </tr>`;
  }).join("");
  const lehrerOpt = `<option value="">Alle Fahrlehrer</option><option value="ohne"${lehrerFilter === "ohne" ? " selected" : ""}>Ohne Fahrlehrer</option>` +
    S.lehrer.map((l) => `<option value="${esc(l.id)}"${l.id === lehrerFilter ? " selected" : ""}>${esc(l.name || l.email)}</option>`).join("");
  const sichtTabs = [["aktiv", `Aktiv (${n.aktiv})`], ["warte", `Warteliste (${n.warte})`], ["inaktiv", `Archiv (${n.inaktiv})`], ["alle", "Alle"]]
    .map(([id, t]) => `<a class="tab" href="${linkMit("schueler", { sicht: id === "aktiv" ? "" : id })}"${id === sicht ? ' aria-current="page"' : ""}>${esc(t)}</a>`).join("");
  const klassenFilter = `<select class="suche" id="sKlasse" aria-label="Klasse filtern"><option value="">Alle Klassen</option>${KLASSEN.map(([k, n]) => `<option value="${k}"${k === klasseF ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
  slCsvListe = { liste, sicht };
  return `<div class="karte schueler-karte">
    <div class="sl-oben"><div class="tabs">${sichtTabs}</div><div class="sl-knoepfe">${typeof BImport !== "undefined" && BImport.darfImport() ? '<button class="knopf" id="sImport" type="button">CSV importieren</button>' : ""}${typeof BExport !== "undefined" ? '<button class="knopf" id="sCsv" type="button">Als CSV</button>' : ""}<button class="knopf haupt" id="sNeu" type="button">+ Schüler anlegen</button></div></div>
    <div class="karte-kopf">
      <div class="knopfreihe">${klassenFilter}<select class="suche" id="sNotiz" aria-label="Notizen filtern"><option value="">Alle Notizen</option><option value="offen"${notizF === "offen" ? " selected" : ""}>Mit offener Notiz</option><option value="ungelesen"${notizF === "ungelesen" ? " selected" : ""}>Notiz noch nicht gelesen</option><option value="theorie"${notizF === "theorie" ? " selected" : ""}>Theorie noch nicht vollständig</option></select><select class="suche" id="sLehrer" aria-label="Fahrlehrer filtern">${lehrerOpt}</select>
        <input type="search" class="suche" id="sSuche" placeholder="Name, Telefon, Bewerber-/Kundennr." value="${esc(fristenParam("suche"))}" aria-label="Schüler suchen"></div>
    </div>
    <p class="leise klein" data-zahl-schueler>${liste.length} Schüler${sicht === "inaktiv" ? " (Archiv: bestanden oder nicht mehr dabei; überall ausgeblendet, zählen nicht bei Fristen, Reaktivierung und Auslastung)" : ""}${sicht === "warte" ? " (warten auf Theorie oder Praxisprüfung; zählen nicht in der Auslastung. Wer auf die Praxisprüfung wartet, ist wieder aktiv, sobald eine neue Fahrstunde oder ein Prüfungstermin im Kalender steht. Die Pause „wartet auf Theorie“ hebt der Fahrlehrer in seiner App auf. Prüfungstermine, die ein Fahrlehrer nur in seiner App einträgt, sieht das Büro erst, wenn sie im Kalender stehen.)" : ""}</p>
    ${liste.length ? `<table class="tabelle schuelertab"><thead><tr><th>Schüler</th><th>Fahrlehrer</th><th class="nur-sehr-breit">Klasse</th><th>Ausbildungsstand</th><th class="nur-sehr-breit">Nächster Termin</th><th>Reaktivierung</th><th></th></tr></thead><tbody>${zeilen}</tbody></table>` : `<p class="leer">${sicht === "inaktiv" ? "Das Archiv ist leer." : sicht === "warte" ? "Niemand steht auf der Warteliste." : "Keine Schüler gefunden."}</p>`}
  </div>`;
}
function notizPill(sid) {
  const o = offeneNotizen(sid);
  if (!o.length) return "";
  const stopp = o.some((n) => n.art === "stopp");
  const ungelesen = o.some((n) => !S.gelesen.some((g) => g.notiz_id === n.id));
  return `<div class="unter"><span class="marke-pill ${stopp ? "rot" : "gelb"}">${stopp ? "Stopp-Notiz" : "Notiz"}${ungelesen ? ", ungelesen" : ", gelesen"}</span></div>`;
}
function linkMit(bereich, aender) {
  const p = new URLSearchParams((location.hash.split("?")[1]) || "");
  for (const [k, v] of Object.entries(aender)) { if (v) p.set(k, v); else p.delete(k); }
  const q = p.toString();
  return "#" + bereich + (q ? "?" + q : "");
}
// Klasse eines Schülers; ältere Einträge ohne Klasse: aus der Form in der Fahrlehrer-App („Automatik“ = B78)
function klasseVon(x) {
  if (x.klasse) return x.klasse;
  const f = (x.ausbildung || {}).form || "";
  return f === "Automatik" ? "B78" : f;
}
function setzeFilter(bereich, werte, neuerEintrag) {
  if (bereich === "verkaeufe" && /^#zahlungen/.test(location.hash)) bereich = "zahlungen"; // Filter im Reiter „Verkäufe“ bleiben auf der Seite Zahlungen
  const p = new URLSearchParams((location.hash.split("?")[1]) || "");
  for (const [k, v] of Object.entries(werte)) { if (v) p.set(k, v); else p.delete(k); }
  const q = p.toString();
  // K10 (🗣 22.11.): Blättern (←/→) ist keine neue Seite – Adresse nur ersetzen. „‹ Zurück“ und die Zurück-Taste führen
  // sofort zum vorigen Bereich; kommt man wieder, zeigt der Kalender den zuletzt gezeigten Tag/Monat.
  history.replaceState(null, "", "#" + bereich + (q ? "?" + q : ""));
  if (bereich === "kalender") buKalenderZuletzt = q; // beim Wiederkommen über das Menü denselben Tag/Monat zeigen
  zeichne();
}
// Geburtsdatum an einer Stelle: erst die Vertragsdaten (Büro, R4 C), dann ausbildung (App)
function schuelerGeb(x) {
  const vd = typeof vdVon === "function" ? vdVon(x.id) : null;
  return String((vd || {}).geburtsdatum || (x.ausbildung || {}).geburtsdatum || x.geburtsdatum || "").slice(0, 10);
}
// R1 T4: Schülerliste als CSV (Excel-tauglich), genau die gezeigte Auswahl mit allen Filtern, nur Felder, die das Büro ohnehin sieht
function schuelerCsv() {
  const { liste, sicht } = slCsvListe;
  const mitKn = kundennummerSpalteDa(), mitAdr = schuelerSpalteDa("strasse");
  const kopf = [mitKn && "Kundennummer", "Name", "Telefon", "E-Mail", "Geburtsdatum", mitAdr && "Straße", mitAdr && "PLZ", mitAdr && "Ort", "Klasse", "Fahrlehrer", "Ausbildungsart", "Bewerbernummer", "Vertrag am", "Stand"].filter(Boolean);
  const stand = (x) => (!istAktiv(x) ? "Archiv" : wartetArt(x) ? "Warteliste" : "Aktiv");
  const zeilen = liste.map((x) => [mitKn && kundennummerAnzeige(x), x.name, x.telefon, x.email, BExport.datumDE(schuelerGeb(x)), mitAdr && x.strasse, mitAdr && x.plz, mitAdr && x.ort, klasseVon(x), x.fahrlehrer_id ? lehrerName(x.fahrlehrer_id) : "", artName(x.ausbildungsart), x.bewerbernummer, BExport.datumDE(x.vertrag_am), stand(x)]
    .filter((_, i) => [mitKn, true, true, true, true, mitAdr, mitAdr, mitAdr, true, true, true, true, true, true][i]));
  BExport.herunterladen("schueler-" + (sicht === "alle" ? "alle" : sicht), BExport.csvText(kopf, zeilen));
}
function bindeTestfahrt(ziel) { // Schülerliste und (am Handy) Akte
  ziel.querySelectorAll("[data-testfahrt]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true;
    if (!(await speichereSchueler(b.dataset.testfahrt, { b197_testfahrt_am: KR.todayISO() }, "Testfahrt als abgegeben eingetragen ✓"))) b.disabled = false;
  }));
}
function bindeSchueler(ziel) {
  ziel.querySelector("#sNeu").addEventListener("click", () => schuelerDialog(null));
  { const sicht = fristenParam("sicht"), suche = fristenParam("suche"); if (window.BTF && (sicht === "inaktiv" || (sicht === "alle" && suche))) BTF.ohneAkte(ziel.querySelector(".schueler-karte"), { suche, nurTreffer: sicht === "alle" }); } // Prüfungstestfahrt, Teil 3: Nachweise ohne Akte
  const imp = ziel.querySelector("#sImport"); if (imp) imp.addEventListener("click", () => BImport.importDialog());
  const csv = ziel.querySelector("#sCsv"); if (csv) csv.addEventListener("click", () => schuelerCsv());
  ziel.querySelector("#sLehrer").addEventListener("change", (e) => setzeFilter("schueler", { lehrer: e.target.value }));
  ziel.querySelector("#sNotiz").addEventListener("change", (e) => setzeFilter("schueler", { notiz: e.target.value }));
  ziel.querySelector("#sKlasse").addEventListener("change", (e) => setzeFilter("schueler", { klasse: e.target.value }));
  bindeTestfahrt(ziel);
  const su = ziel.querySelector("#sSuche");
  let t = null;
  su.addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(() => { setzeFilter("schueler", { suche: su.value }); const n = $("sSuche"); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250);
  });
  bindeZahlKnoepfe(ziel);
  ziel.querySelectorAll("[data-sbearb]").forEach((b) => b.addEventListener("click", () => schuelerDialog(b.dataset.sbearb)));
  ziel.querySelectorAll("[data-sbeleg]").forEach((b) => b.addEventListener("click", () => belegDialog(b.dataset.sbeleg))); // W19 Teil 2
  ziel.querySelectorAll("[data-spunkte]").forEach((b) => b.addEventListener("click", () => punkteDialog(b.dataset.spunkte))); // W19 Teil 3
}
/* ---------- Schüler-Akte als eigene Seite (🗣 Serband 18.12.2026) ----------
   „Wenn ich auf den Schüler drücke, öffnet sich eine neue Seite mit allem, was zu ihm gehört.“
   Adresse: #akte?id=<Schüler>&reiter=uebersicht|nachweis|pruefungen|zahlungen|notizen. Oben Kopf mit Name und Eckdaten, darunter die Reiter.
   Ein Reiterwechsel ersetzt nur die Adresse (kein neuer Verlaufseintrag): Zurück führt zur Liste, nicht durch jeden Reiter.
   Bearbeiten öffnet weiter das Fenster (schuelerDialog); die Seite zeigt danach den neuen Stand. */
const AKTE_REITER = [["uebersicht", "Übersicht"], ["nachweis", "Ausbildungsnachweis"], ["pruefungen", "Prüfungen"], ["zahlungen", "Zahlungen"], ["konto", "Konto"], ["vertrag", "Vertrag"], ["dokumente", "Dokumente"], ["notizen", "Notizen"]];
let akteNachholen = false, akteBelegLaedt = false;
function akteId() { return fristenParam("id"); }
function akteReiter() { const r = fristenParam("reiter"); return AKTE_REITER.some((t) => t[0] === r) ? r : "uebersicht"; }
function akteLink(id, reiter) { return "#akte?id=" + encodeURIComponent(id) + (reiter && reiter !== "uebersicht" ? "&reiter=" + reiter : ""); }
// Paar = [Bezeichnung, Wert, roh?, wichtig?]. Leere Zusatzfelder entfallen; leere wichtige Felder zeigen „nicht eingetragen“ (nie „undefined“)
function akteDl(paare) {
  return `<dl class="akte-dl">${paare.filter(Boolean).map(([k, v, roh, wichtig]) => {
    const leer = v == null || String(v).trim() === "";
    if (leer && !wichtig) return "";
    return `<div><dt>${esc(k)}</dt><dd>${leer ? '<span class="leise">nicht eingetragen</span>' : roh ? v : esc(String(v))}</dd></div>`;
  }).join("")}</dl>`;
}
function aktePunkt(farbe, text) { return `<span class="status-punkt${farbe ? " " + farbe : ""}" aria-hidden="true"></span>${esc(text)}`; }
function akteStatus(x) {
  const l = [];
  if (!istAktiv(x)) l.push(["", "Im Archiv seit " + datumDE(x.inaktiv_seit)]);
  else { const w = wartetArt(x); l.push(w ? ["gelb", WARTE_TEXT[w]] : ["gruen", "Aktiv"]); }
  if (istAktiv(x) && !x.fahrlehrer_id) l.push(["rot", "Ohne Fahrlehrer"]);
  const h = istHandy() ? schuelerHinweis(x) : null; // Handy: derselbe Hinweis wie in der Schülerliste, er nennt bei der Reaktivierung den Grund der Sperre
  if (istAktiv(x) && bueroGesperrt(x) && (!h || zahlungSperre(x))) l.push(["rot", "Zahlung ausstehend"]);
  else if (!istAktiv(x) && zahlungSperre(x)) l.push(["rot", "Zahlung offen"]);
  if (h && !l.some(([, t]) => t === h.text)) l.push([h.stufe, h.text]);
  return `<ul class="akte-status" aria-label="Status">${l.map(([f, t]) => `<li>${aktePunkt(f, t)}</li>`).join("")}</ul>`;
}
function akteKopf(x, reiter) {
  const kn = kundennummerAnzeige(x);
  const eck = [kn && "Kundennummer " + kn, klasseVon(x) && "Klasse " + klasseVon(x), x.ausbildungsart && artName(x.ausbildungsart), x.fahrlehrer_id && "Fahrlehrer " + lehrerName(x.fahrlehrer_id), x.vertrag_am && "Vertrag seit " + datumDE(x.vertrag_am)].filter(Boolean);
  const offeneN = offeneNotizen(x.id).length + S.aufgaben.filter((a) => a.schueler_id === x.id && !a.erledigt_am).length;
  const tabs = AKTE_REITER.filter(([k]) => (k !== "konto" || (typeof kontoDa === "function" && kontoDa())) && (k !== "vertrag" || (window.BVertrag && BVertrag.da()))).map(([k, t]) => `<a class="tab" href="${akteLink(x.id, k)}" data-akte-reiter="${k}"${k === reiter ? ' aria-current="page"' : ""}>${esc(t)}${k === "notizen" && offeneN ? ` <span class="zahl">${offeneN}</span>` : ""}</a>`).join("");
  const ausg = ausgeblendetAm(x);
  return `<header class="akte-kopf">
      <div class="akte-wer">
        <div class="akte-titelzeile"><h2 class="akte-name">${esc(x.name || "Ohne Namen")}</h2>${akteStatus(x)}</div>
        <p class="akte-eck">${esc(eck.join(", "))}</p>
        ${ausg ? `<p class="hinweis-ausgeblendet">Vom Fahrlehrer ausgeblendet am ${esc(datumDE(ausg.slice(0, 10)))}. Im Büro bleibt der Schüler ganz normal.</p>` : ""}
      </div>
      <div class="akte-aktionen"><button type="button" class="knopf" id="akteBearb">Bearbeiten</button><a class="knopf haupt" href="${akteLink(x.id, "nachweis")}" data-akte-reiter="nachweis">Ausbildungsnachweis</a></div>
    </header>
    <nav class="tabs akte-tabs" aria-label="Bereiche der Schüler-Akte">${tabs}</nav>`;
}
function akteNaechsteTermine(sid) {
  const heute = KR.todayISO(), jetzt = new Date().getHours() * 60 + new Date().getMinutes();
  return S.termine.filter((t) => t.schueler_id === sid && !t.geloescht && t.datum && (t.datum > heute || (t.datum === heute && (!t.bis || KR.hm2min(t.bis) > jetzt))))
    .sort((a, b) => (a.datum + (a.von || "")).localeCompare(b.datum + (b.von || ""))).slice(0, 3);
}
// Rechts auf der Übersicht und im Reiter „Zahlungen“: Zahlungsstand mit den Knöpfen (wie im Fenster, gleiche Funktionen)
function akteZahlStand(x) {
  const reakt = akteReaktZeile(x);
  return `<div class="akte-zahlstand">${bueroGesperrt(x) || zahlungSperre(x) ? "" : `<p class="akte-ok">${aktePunkt("gruen", "Keine Zahlung ausstehend")}</p>`}${reakt ? `<p class="akte-reakt">Reaktivierung: ${reakt[1]}</p>` : ""}<div id="zahlBlock">${zahlBlockHTML(x)}</div></div>`;
}
function akteReaktZeile(x) {
  if (!istAktiv(x)) return null;
  const r = KR.reaktInfo(x), [f, t] = reaktText(x, r);
  return ["Reaktivierung", `<span class="marke-pill ${f}">${t}</span>${r.faellig && r.stufe !== "ok" ? ` <span class="leise klein">fällig ${esc(datumDE(r.faellig))}</span>` : ""}`, true];
}
function aktePaketKurz(x) {
  const v = typeof bkAktivesPaket === "function" ? bkAktivesPaket(x.id) : null;
  if (v) {
    const p = typeof bkPosten === "function" ? bkPosten(v) : [];
    const preis = v.gesamt_cent != null && typeof prEuro === "function" ? prEuro(v.gesamt_cent) : "";
    return `<div class="akte-paket"><div class="akte-paket-kopf"><b>${esc(v.name)}</b>${preis ? `<span class="akte-preis">${esc(preis)}</span>` : ""}</div>${p.length ? `<p class="leise klein">${esc(bkKurz(p))}</p>` : ""}</div>`;
  }
  return x.paket_id && paketName(x.paket_id) ? `<div class="akte-paket"><div class="akte-paket-kopf"><b>${esc(paketName(x.paket_id))}</b></div><p class="leise klein">Zugeordnet, ohne verkauften Preis</p></div>` : "";
}
// Belege laden (einmal), danach die Seite neu zeichnen; ein Fehler löst keine Schleife aus
function akteBelegeHolen() {
  if (typeof belegeLaden !== "function" || typeof belegDarf !== "function" || !belegDarf() || akteBelegLaedt) return;
  if (S.belege && S.belegeFs === S.fsId) return;
  if (S.belegeFehlt || (S.belegeFehler && Date.now() - (S.belegeFehlerAm || 0) < 30000)) return;
  akteBelegLaedt = true;
  belegeLaden().finally(() => { akteBelegLaedt = false; if (document.body.dataset.bereich === "akte") zeichne(); });
}
function akteBelegeVon(sid) { return (S.belege || []).filter((b) => b.schueler_id === sid).sort((a, b) => Number(b.nummer) - Number(a.nummer)); }
function akteBelegZeile(b) {
  const storno = typeof belegStorniert === "function" ? belegStorniert(b) : null;
  return `<li><span><b>Nr. ${esc(String(b.nummer))}</b>, ${esc(datumDE(b.datum))}, ${esc(b.zweck || "")}</span><span class="akte-betrag${Number(b.betrag) < 0 ? " minus" : ""}">${esc(belegEuro(b.betrag))}</span>${b.storno_von ? ` <span class="marke-pill rot">Storno</span>` : storno ? ` <span class="marke-pill">storniert</span>` : ""}</li>`;
}
function akteZahlPanel(x) {
  const darf = typeof belegDarf === "function" && belegDarf();
  let belege = "";
  if (darf) {
    akteBelegeHolen();
    const l = akteBelegeVon(x.id);
    belege = `<h4>Letzte Belege</h4>` + (!S.belege ? (S.belegeFehlt ? `<p class="leise klein">Belege sind noch nicht eingerichtet.</p>` : S.belegeFehler ? `<p class="leise klein">Belege gerade nicht abrufbar.</p>` : `<p class="leise klein">Belege werden geladen …</p>`)
      : l.length ? `<ul class="akte-belege">${l.slice(0, 3).map(akteBelegZeile).join("")}</ul>` : `<p class="leise klein">Noch kein Beleg für diesen Schüler.</p>`);
  }
  return `<aside class="akte-zahlung" aria-label="Zahlungen">
      <h3>Zahlungen</h3>
      ${akteZahlStand(x)}
      ${aktePaketKurz(x) ? `<h4>Paket</h4>${aktePaketKurz(x)}` : ""}
      ${belege}
      <div class="knopfreihe akte-zahl-knoepfe">${darf && typeof belegDialog === "function" ? `<button type="button" class="knopf" data-akte-beleg>Beleg erstellen</button>` : ""}${istHandy() && typeof punkteAn === "function" && punkteDarf() && punkteAn() ? `<button type="button" class="knopf" data-spunkte="${esc(x.id)}">Punkte</button>` : ""}<a class="knopf" href="${akteLink(x.id, "zahlungen")}" data-akte-reiter="zahlungen">Alle Zahlungen</a></div>
    </aside>`;
}
// Ausbildungsstand: die Kennzahlen des Ausbildungsnachweises als Kacheln (aus dem gemerkten Stand, sonst ruhig „lädt …“), dazu was noch offen ist
let akteNwFehler = {}, akteNwLaeuft = {};
function akteStandKarte(x) {
  const a = x.ausbildung || {}, id = x.id;
  let kennzahlen = "";
  if (typeof nwStand === "function" && typeof nwKachelnHTML === "function") {
    if (typeof nwPruefeSchluessel === "function") nwPruefeSchluessel();
    const d = NW.stand[id];
    // Stand älter als das letzte Laden der Seite: sofort zeigen, still neu laden, danach einmal neu zeichnen (neuer Stand ist jünger: keine Schleife)
    // Richter R3 (18.12.2026): nach einem Fehler 30 s Pause und nicht neu zeichnen (die alten Kacheln bleiben stehen), sonst Endlosschleife
    if (d && d.geladenAm < (S.geladenAm ? S.geladenAm.getTime() : 0) && !akteNwLaeuft[id] && !(akteNwFehler[id] && Date.now() - akteNwFehler[id] < 30000)) {
      akteNwLaeuft[id] = true;
      nwLadenGeteilt(id).then((r) => { akteNwLaeuft[id] = false; if (r.fehler) { akteNwFehler[id] = Date.now(); return; } if (document.body.dataset.bereich === "akte" && akteId() === id) zeichne(); });
    }
    if (d) {
      const st = nwStand(x, d);
      kennzahlen = nwKachelnHTML(x, st) + (st.fehlt.length ? `<div class="nw-fehlt"><b>Noch offen</b><ul>${st.fehlt.slice(0, 4).map((f) => `<li${f.dringend ? ' class="dringend"' : ""}>${esc(f.t)}</li>`).join("")}${st.fehlt.length > 4 ? `<li>und ${st.fehlt.length - 4} weitere</li>` : ""}</ul></div>` : `<p class="nw-fehlt gut"><b>Alles da.</b></p>`);
    } else if (akteNwFehler[id] && Date.now() - akteNwFehler[id] < 30000) kennzahlen = `<p class="leise klein">Die Fahrstunden konnten gerade nicht geladen werden.</p>`;
    else {
      kennzahlen = `<p class="leise klein">Fahrstunden werden geladen …</p>`;
      nwLadenGeteilt(id).then((r) => { if (r.fehler) akteNwFehler[id] = Date.now(); if (document.body.dataset.bereich === "akte" && akteId() === id) zeichne(); });
    }
  }
  const tt = akteNaechsteTermine(id);
  const stand = akteDl([typeof a.standPct === "number" && ["Ausbildungsstand Fahrlehrer-App", standHTML(a, x), true], typeof a.theoriePct === "number" && ["Theorie (App)", Math.round(a.theoriePct) + " %"],
    ["Nächste Termine", tt.length ? `<ul class="akte-termine">${tt.map((t) => `<li>${esc(datumDE(t.datum))}, ${esc(t.von || "")}${t.bis ? "–" + esc(t.bis) : ""}, ${esc(ARTEN[t.art] || t.art || "Termin")}${t.fahrlehrer_id ? ", " + esc(lehrerName(t.fahrlehrer_id)) : ""}</li>`).join("")}</ul>` : "Keine kommenden Termine", true, true]]);
  return `<section class="karte akte-karte"><div class="karte-kopf"><h3>Ausbildungsstand</h3><a class="knopf klein" href="${akteLink(id, "nachweis")}" data-akte-reiter="nachweis">Zum Ausbildungsnachweis</a></div>${kennzahlen}${stand}${fcBueroHTML(x)}${sonderZaehlerHTML(x)}</section>`;
}
function akteUebersicht(x) {
  const a = x.ausbildung || {}, id = x.id;
  const adr = schuelerSpalteDa("strasse") ? KR.adresseZeilen({ strasse: x.strasse, plz: x.plz, ort: x.ort }).join(", ") : undefined;
  const tel = x.telefon ? `<a href="tel:${esc(String(x.telefon).replace(/[^+\d]/g, ""))}">${esc(x.telefon)}</a>` : "";
  const mail = x.email ? `<a href="mailto:${esc(x.email)}">${esc(x.email)}</a>` : "";
  const elternMail = S.eltern ? ((S.eltern[id] || {}).email || "") : undefined;
  const persoenlich = akteDl([["Name", x.name, false, true], adr !== undefined && ["Anschrift", adr, false, true], ["Telefon", tel, true, true], ["E-Mail", mail, true, true],
    elternMail !== undefined && ["E-Mail Eltern", elternMail], kundennummerSpalteDa() && ["Kundennummer", kundennummerAnzeige(x)], ["Bewerbernummer (Rücklaufnummer)", x.bewerbernummer]]);
  const sh = sehhilfeVon(x), vb = Array.isArray(x.vorbesitz) ? x.vorbesitz : [];
  const paket = (typeof bkAktivesPaket === "function" && bkAktivesPaket(id)) || null;
  const afs = Array.isArray(x.auslands_fs) ? x.auslands_fs.filter((f) => f && (f.land || f.klasse)).map((f) => [f.land, f.klasse].filter(Boolean).join(" ")).join(", ") : "";
  const turbo = typeof luIstTurbo === "function" && typeof luSerienDialog === "function" && luIstTurbo(x);
  const vertrag = akteDl([["Klasse", klasseVon(x), false, true], ["Ausbildungsart", x.ausbildungsart ? artName(x.ausbildungsart) : ""],
    ["Fahrlehrer", x.fahrlehrer_id ? lehrerName(x.fahrlehrer_id) : '<span class="marke-pill rot">ohne Fahrlehrer</span>', !x.fahrlehrer_id],
    ["Paket", paket ? paket.name : x.paket_id ? paketName(x.paket_id) : ""], ["Vertrag am", datumDE(x.vertrag_am), false, true], ["Beginn der Ausbildung", datumDE(a.beginn)],
    ["Status", !istAktiv(x) ? "Im Archiv seit " + datumDE(x.inaktiv_seit) : "Aktiv"],
    istHandy() && FARBTYP[a.profil] && ["Farbprofil", FARBTYP[a.profil][0]],
    klasseVon(x) === "B197" && ["B197-Testfahrt", x.b197_testfahrt_am ? "abgegeben am " + datumDE(x.b197_testfahrt_am) : "offen"],
    ["Theorie-Frist bis (Behörde)", datumDE(x.theorie_frist_bis), false, true], ["Sehhilfe", sh == null ? "" : sh ? "ja" : "nein"], ["Vorbesitz", vb.join(", ")],
    istUmschreiber(x) && ["Wohnsitz in Deutschland seit", datumDE(x.wohnsitz_de_seit)], istUmschreiber(x) && ["Ausländischer Führerschein", afs]]);
  // Am Handy hat die Schülerliste keine Knöpfe: „Testfahrt“ steht dann hier, „Punkte“ bei den Zahlungen
  const testfahrt = istHandy() && x.klasse === "B197" && !x.b197_testfahrt_am && istAktiv(x) ? `<div class="knopfreihe akte-serie"><button type="button" class="knopf" data-testfahrt="${esc(id)}">B197-Testfahrt heute abgegeben</button></div>` : "";
  const ak = `<section class="karte akte-karte akte-akademie" id="akteAk">${akademieZugangHTML()}<div hidden><input name="name" value="${esc(x.name || "")}"><input name="telefon" value="${esc(x.telefon || "")}"><input name="email" value="${esc(x.email || "")}"><input name="klasse" value="${esc(klasseVon(x) || "")}"></div></section>`;
  return `<div class="akte-zwei">
      <div class="akte-haupt">
        <section class="karte akte-karte"><h3>Persönliche Angaben</h3>${persoenlich}</section>
        <section class="karte akte-karte"><h3>Vertrag und Ausbildung</h3>${vertrag}${testfahrt}${turbo ? `<div class="knopfreihe akte-serie"><button type="button" class="knopf klein" data-akte-serie>Serientermine anlegen</button><span class="leise klein">Mehrere Termine auf einmal</span></div>` : ""}</section>
        ${akteStandKarte(x)}
        ${ak}
      </div>
      ${akteZahlPanel(x)}
    </div>`;
}
function aktePruefungen(x) {
  return `<div class="akte-spalte"><section class="karte akte-karte">${pruefungenAkteHTML(x.id)}</section>${window.BTF ? BTF.slot(x) : ""}<section class="karte akte-karte">${theorieAkteHTML(x.id)}</section></div>`;
}
function akteZahlungen(x) {
  const id = x.id, darf = typeof belegDarf === "function" && belegDarf();
  const v = typeof bkAktivesPaket === "function" ? bkAktivesPaket(id) : null;
  let paket = "";
  if (v) {
    const p = typeof bkPosten === "function" ? bkPosten(v) : [];
    const zeilen = p.map((e) => { const c = e.preis_cent != null ? e.preis_cent : (typeof bkEinzelCent === "function" ? bkEinzelCent(e, v.klasse) : null); const n = Number(e.anzahl) || 0;
      return `<tr><td class="r">${n}</td><td>${esc(e.bezeichnung || "")}</td><td class="r">${c == null ? '<span class="leise">–</span>' : esc(prEuro(c))}</td><td class="r">${c == null ? '<span class="leise">–</span>' : esc(prEuro(c * n))}</td></tr>`; }).join("");
    paket = `<section class="karte akte-karte"><h3>Paket</h3>
      <p class="akte-paket-kopf"><b>${esc(v.name)}</b>${v.klasse ? `, Klasse ${esc(v.klasse)}` : ""}${v.verkauft_am ? `, verkauft am ${esc(datumDE(String(v.verkauft_am).slice(0, 10)))}` : ""}</p>
      ${zeilen ? `<div class="tabellen-kasten"><table class="tabelle akte-tab"><thead><tr><th class="r">Anzahl</th><th>Posten</th><th class="r">Einzelpreis</th><th class="r">Summe</th></tr></thead><tbody>${zeilen}</tbody><tfoot><tr><td colspan="3"><b>Gesamtpreis</b></td><td class="r"><b>${v.gesamt_cent != null ? esc(prEuro(v.gesamt_cent)) : "–"}</b></td></tr></tfoot></table></div>` : `<p class="leise klein">Noch keine Posten.</p>`}</section>`;
  } else if (x.paket_id && paketName(x.paket_id)) paket = `<section class="karte akte-karte"><h3>Paket</h3><p>${esc(paketName(x.paket_id))}</p><p class="leise klein">Zugeordnet, ohne verkauften Preis.</p></section>`;
  else paket = `<section class="karte akte-karte"><h3>Paket</h3><p class="leise">Kein Paket verkauft.</p></section>`;
  let belege = "";
  if (darf) {
    akteBelegeHolen();
    const l = akteBelegeVon(id);
    belege = `<section class="karte akte-karte"><div class="karte-kopf"><h3>Belege</h3>${typeof belegDialog === "function" ? `<button type="button" class="knopf" data-akte-beleg>Beleg erstellen</button>` : ""}</div>` +
      (!S.belege ? `<p class="leise">${S.belegeFehlt ? "Belege sind noch nicht eingerichtet." : S.belegeFehler ? "Belege gerade nicht abrufbar." : "Belege werden geladen …"}</p>`
        : l.length ? `<div class="tabellen-kasten"><table class="tabelle akte-tab"><thead><tr><th>Nr.</th><th>Datum</th><th>Wofür</th><th class="r">Betrag</th><th></th></tr></thead><tbody>${l.map((b) => `<tr><td>${esc(String(b.nummer))}</td><td>${esc(datumDE(b.datum))}</td><td>${esc(b.zweck || "")}${b.storno_von ? ` <span class="marke-pill rot">Storno</span>` : typeof belegStorniert === "function" && belegStorniert(b) ? ` <span class="marke-pill">storniert</span>` : ""}</td><td class="r">${esc(belegEuro(b.betrag))}</td><td class="r"><button type="button" class="knopf klein" data-akte-belegdruck="${esc(b.id)}">Drucken</button></td></tr>`).join("")}</tbody></table></div>`
        : `<p class="leise">Noch kein Beleg für diesen Schüler.</p>`) + `</section>`;
  }
  // Die Mail-Blöcke gibt es nur einmal im Dokument (sie werden über die Schüler-Nummer gefunden): ist ein Fenster offen (z. B. „Bearbeiten“), zeigt es sie
  const fensterOffen = !!document.querySelector("dialog[open]");
  const mails = !fensterOffen ? `${typeof zmBlockHTML === "function" ? zmBlockHTML(id) : ""}${typeof emBlockHTML === "function" ? emBlockHTML(id) : ""}` : "";
  return `<div class="akte-zwei">
      <div class="akte-haupt">${paket}${belege}</div>
      <aside class="akte-zahlung" aria-label="Zahlungsstand"><h3>Zahlungsstand</h3>${akteZahlStand(x)}${mails ? `<div class="formular akte-mails">${mails}</div>` : document.querySelector("dialog[open] #zmBlock:not([hidden]), dialog[open] #emBlock") ? `<p class="leise klein">Die Mail-Knöpfe stehen im offenen Fenster.</p>` : ""}</aside>
    </div>`;
}
function akteNotizen(x) {
  const todo = schuelerSpalteDa("buero_todo") ? x.buero_todo : undefined;
  return `<div class="akte-zwei">
      <div class="akte-haupt">
        <section class="karte akte-karte"><div class="formular akte-block"><div class="voll" id="notizBlock" data-entwurf>${notizBlockHTML(x.id, x.fahrlehrer_id)}</div></div></section>
        <section class="karte akte-karte"><div class="formular akte-block"><div class="voll" id="aufgabenBlock" data-entwurf>${aufgabenBlockHTML(x.id)}</div></div></section>
      </div>
      <aside class="akte-zahlung akte-intern" aria-label="Interne Angaben"><h3>Nur fürs Büro</h3>
        ${akteDl([["Interne Notiz", x.buero_notiz], todo !== undefined && ["To-do, aktueller Stand", todo]])}
        <p class="leise klein">Der Fahrlehrer sieht diese Angaben nicht. Ändern geht über „Bearbeiten“.</p>
      </aside>
    </div>`;
}
function renderAkte() {
  const x = S.schueler.find((y) => y.id === akteId());
  if (!x) return `<div class="karte"><p class="leer">Schüler nicht gefunden. Er gehört vielleicht zu einer anderen Fahrschule oder wurde entfernt.</p><p><a class="knopf haupt" href="#schueler">Zur Schülerliste</a></p></div>`;
  const r = akteReiter();
  const inhalt = r === "nachweis" ? `<section class="karte akte-karte akte-nachweis"><div class="karte-kopf"><h3>Ausbildungsnachweis</h3><div class="akte-nw-aktion"><span id="akteTeil"></span><button type="button" class="knopf haupt" id="akteNwDruck">Nachweis erstellen</button></div></div><div id="akteNachweis" data-entwurf></div></section>`
    : r === "pruefungen" ? aktePruefungen(x) : r === "zahlungen" ? akteZahlungen(x) : r === "konto" && typeof kontoAkte === "function" ? kontoAkte(x) : r === "vertrag" && window.BVertrag && BVertrag.da() ? BVertrag.akteVertrag(x) : r === "dokumente" && typeof akteDokumente === "function" ? akteDokumente(x) : r === "notizen" ? akteNotizen(x) : akteUebersicht(x);
  return akteKopf(x, r) + `<div class="akte-reiter" id="akteReiter" role="region" aria-label="${esc(AKTE_REITER.find((t) => t[0] === r)[1])}">${inhalt}</div>`;
}
function bindeAkte(ziel) {
  const x = S.schueler.find((y) => y.id === akteId());
  if (!x) return;
  const id = x.id, r = akteReiter();
  document.title = `${x.name || "Schüler"} – Schüler-Akte – Kompass Büro`;
  // Reiterwechsel: Adresse nur ersetzen (Zurück-Taste = Liste), mittlerer Klick und Strg-Klick öffnen normal in einem neuen Tab
  ziel.querySelectorAll("[data-akte-reiter]").forEach((a) => a.addEventListener("click", (e) => {
    if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const h = a.getAttribute("href");
    if (h === location.hash) return;
    history.replaceState(null, "", h); zeichne();
    const t = ziel.querySelector(".akte-tabs"); if (t && t.getBoundingClientRect().top < 0) t.scrollIntoView({ block: "start" });
    const neuTab = ziel.querySelector('.akte-tabs [aria-current="page"]'); if (neuTab && e.detail === 0) neuTab.focus({ preventScroll: true }); // Tastatur: Fokus bleibt in der Reiterleiste
  }));
  // Fenster aus der Akte: die Mail-Blöcke der Seite zuerst entfernen (es gibt sie nur einmal im Dokument; im Fenster stehen sie auch)
  const vorFenster = () => ziel.querySelectorAll("#zmBlock, #emBlock").forEach((e) => e.remove());
  { const nav = ziel.querySelector(".akte-tabs"), akt = nav && nav.querySelector('[aria-current="page"]'); if (akt) nav.scrollLeft = Math.max(0, akt.offsetLeft - (nav.clientWidth - akt.offsetWidth) / 2); } // Handy: aktiven Reiter in die Mitte der Leiste
  const b = ziel.querySelector("#akteBearb"); if (b) b.addEventListener("click", () => { vorFenster(); schuelerDialog(id); });
  ziel.querySelectorAll("[data-akte-serie]").forEach((k) => k.addEventListener("click", () => luSerienDialog(id)));
  bindeTestfahrt(ziel);
  ziel.querySelectorAll("[data-spunkte]").forEach((k) => k.addEventListener("click", () => punkteDialog(id)));
  if (ziel.querySelector("#akteAk")) bindeAkademieZugang(ziel.querySelector("#akteAk"), x);
  const zb = ziel.querySelector("#zahlBlock"); if (zb) bindeZahlBlock(ziel, id);
  ziel.querySelectorAll("[data-akte-beleg]").forEach((k) => k.addEventListener("click", () => { vorFenster(); belegDialog(id); }));
  ziel.querySelectorAll("[data-akte-belegdruck]").forEach((k) => k.addEventListener("click", () => { const bl = (S.belege || []).find((y) => y.id === k.dataset.akteBelegdruck); if (bl) belegDrucken(bl); }));
  if (r === "nachweis" && typeof nwInhalt === "function") {
    const nw = nwInhalt(ziel.querySelector("#akteNachweis"), id, { teilZiel: ziel.querySelector("#akteTeil"), knopf: ziel.querySelector("#akteNwDruck") });
    ziel.querySelector("#akteNwDruck").addEventListener("click", () => nw.drucken());
  } else if (r === "nachweis") ziel.querySelector("#akteNachweis").innerHTML = `<p class="leise">Der Ausbildungsnachweis wird noch geladen. Bitte die Seite neu laden.</p>`;
  if (r === "zahlungen") { if (typeof zmBindeBlock === "function") zmBindeBlock(ziel, id); if (typeof emBindeBlock === "function") emBindeBlock(ziel, id); }
  if (r === "konto" && typeof kontoBinde === "function") kontoBinde(ziel, x); // R2 T5
  if (r === "dokumente" && typeof bindeAkteDokumente === "function") bindeAkteDokumente(ziel, x); // R2 T4
  if (r === "vertrag" && window.BVertrag && BVertrag.da()) BVertrag.bindeAkteVertrag(ziel, x); // R4 C
  if (r === "pruefungen" && window.BTF) BTF.binde(ziel, x); // Prüfungstestfahrt, Teil 2
  if (r === "notizen") {
    bindeNotizBlock(ziel, id, x.fahrlehrer_id); bindeAufgabenBlock(ziel, id);
    const m = AKTE_ENTWURF[id]; // Entwurf, der beim Weg per Browser-Zurück gerettet wurde
    if (m) { delete AKTE_ENTWURF[id]; // Text einer anderen Person wird verworfen
     let da = false;
     for (const [feld, wert] of [["#nzText", m.nz], ["#agText", m.ag], ["#agNotiz", m.agn], ["#agDatum", m.agd], ["#agUhr", m.agu]]) { const f = ziel.querySelector(feld); if (f && wert && m.wer === (typeof nwSchluessel === "function" ? nwSchluessel() : "")) { f.value = wert; da = true; } }
     if (da && "agf" in m) { const f = ziel.querySelector("#agFuer"); if (f && [...f.options].some((o) => o.value === m.agf)) f.value = m.agf; }
     if (da && m.agdr) { const f = ziel.querySelector("#agDringend"); if (f) f.checked = true; }
     if (da) toast("Dein angefangener Text ist wieder da."); }
  }
}
// Angefangener Text (Notiz, Aufgabe) auf der Akte-Seite: Reiter, „‹ Zurück“, Menü und Links fragen erst („Eingaben verwerfen?“), wie bei Fenstern.
// Browser-Zurück lässt sich nicht aufhalten: dann wird der Text gerettet und kommt beim nächsten Öffnen der Notizen wieder.
const AKTE_ENTWURF = {};
function akteEntwurfText() { return document.body.dataset.bereich === "akte" && [...$("ansicht").querySelectorAll("textarea")].some((t) => t.value.trim()); }
function akteEntwurfRetten() {
  const z = $("ansicht"), m = /[?&]id=([^&]*)/.exec(z.dataset.kontext || "");
  if (!m || !String(z.dataset.kontext).startsWith("akte|")) return;
  const wert = (id) => { const f = z.querySelector(id); return f ? f.value.trim() : ""; };
  const sid = decodeURIComponent(m[1]), e = { nz: wert("#nzText"), ag: wert("#agText"), agn: wert("#agNotiz"), agd: wert("#agDatum"), agu: wert("#agUhr") };
  const fuer = z.querySelector("#agFuer"), dr = z.querySelector("#agDringend");
  if (Object.values(e).some(Boolean) && (e.ag || e.agn)) { if (fuer) e.agf = fuer.value; if (dr) e.agdr = dr.checked; } // „Für wen?“/„Dringend“ nur mit angefangener Aufgabe
  if (Object.values(e).some((w) => typeof w === "string" && w)) AKTE_ENTWURF[sid] = Object.assign(e, { wer: typeof nwSchluessel === "function" ? nwSchluessel() : "" });
}
document.addEventListener("click", (e) => {
  if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !akteEntwurfText()) return;
  const a = e.target.closest && e.target.closest("#kopfZurueck, #nav a, .h-leiste a, #ansicht a[href^='#']");
  if (!a) return;
  const h = a.getAttribute("href");
  if (h === "#" || (h && h === location.hash)) return;
  e.preventDefault(); e.stopPropagation(); // erst fragen, dann den Klick wiederholen
  bestaetige("Eingaben verwerfen?", "Was du eingegeben hast, ist noch nicht gespeichert und geht verloren.", "Ja, verwerfen", "Weiter bearbeiten", true).then((ok) => {
    if (!ok) return;
    $("ansicht").querySelectorAll("textarea").forEach((t) => { t.value = ""; });
    a.click();
  });
}, true);
for (const ev of ["popstate", "hashchange"]) window.addEventListener(ev, () => { if (document.body.dataset.bereich === "akte") akteEntwurfRetten(); }, true); // popstate kommt vor hashchange: dann steht der Text noch im Feld
// Angefangene Eingabe oder Cursor in einem Feld: die Seite wird dann nicht neu aufgebaut (das 2-Minuten-Laden darf nichts wegnehmen)
function akteEntwurfOffen(ziel) {
  const ae = document.activeElement;
  if (ae && ziel.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return true;
  if (typeof dokEntwurfOffen === "function" && dokEntwurfOffen(ziel)) return true; // R2 T4: gewählte Dateien oder laufender Upload gehen nicht verloren
  return [...ziel.querySelectorAll("textarea, #agUhr, #agDatum")].some((t) => t.value.trim());
}
// Nach dem Schließen eines Fensters (Bearbeiten, Beleg, Fahrstunde …) und wenn der Cursor ein Feld verlässt: nachholen, was übersprungen wurde
document.addEventListener("close", (e) => { if (e.target && e.target.tagName === "DIALOG" && document.body.dataset.bereich === "akte") setTimeout(() => { if (document.body.dataset.bereich === "akte") zeichne(); }, 0); }, true);
document.addEventListener("focusout", () => { if (akteNachholen) setTimeout(() => { if (akteNachholen && document.body.dataset.bereich === "akte") zeichne(); }, 150); });
/* ---------- Notizen ans Team (Fahrlehrer bekommt sie als Popup, bis er „Gelesen“ tippt) ---------- */
function offeneNotizen(sid) { return S.notizen.filter((n) => n.schueler_id === sid && !n.erledigt_am); }
function notizGelesenText(n) {
  const g = S.gelesen.filter((x) => x.notiz_id === n.id);
  if (!g.length) return `<span class="marke-pill gelb">noch nicht gelesen</span>`;
  return `<span class="marke-pill gruen">gelesen von ${esc(g.map((x) => lehrerName(x.fahrlehrer_id)).join(", "))}, ${esc(new Date(g[0].gelesen_am).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))}</span>`;
}
function notizZeit(n) { return new Date(n.erstellt_am).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); }
function notizBlockHTML(sid, fahrlehrerId) {
  const alle = S.notizen.filter((n) => n.schueler_id === sid);
  const offen = alle.filter((n) => !n.erledigt_am), erledigt = alle.filter((n) => n.erledigt_am);
  const zeile = (n) => `<li class="notiz ${n.art === "stopp" ? "stopp" : ""}">
      <div><span class="marke-pill ${n.art === "stopp" ? "rot" : "gelb"}">${n.art === "stopp" ? "Stopp" : "Info"}</span> <span class="notiz-text">${esc(n.text)}</span></div>
      <div class="unter">${esc(n.bearbeiter || "Büro")}, ${esc(notizZeit(n))}${n.erledigt_am ? `, erledigt${n.erledigt_bearbeiter ? " von " + esc(n.erledigt_bearbeiter) : ""}` : ""}</div>
      <div class="notiz-aktion">${n.erledigt_am ? "" : notizGelesenText(n)}<button type="button" class="knopf klein" data-notizbearb="${esc(n.id)}">Bearbeiten</button><button type="button" class="knopf klein" data-notizweg="${esc(n.id)}">Löschen</button>${n.erledigt_am ? `<button type="button" class="knopf klein" data-notizoeffnen="${esc(n.id)}">Wieder öffnen</button>` : `<button type="button" class="knopf klein" data-notizerledigt="${esc(n.id)}">Erledigt</button>`}</div></li>`;
  return `<h3>Notiz an den Fahrlehrer</h3>
    ${fahrlehrerId ? "" : `<p class="leise klein">Dieser Schüler hat noch keinen Fahrlehrer. Die Notiz erscheint, sobald einer zugeteilt ist.</p>`}
    <div class="notiz-neu">
      <select class="suche" id="nzArt" aria-label="Art der Notiz"><option value="info">Info</option><option value="stopp">Stopp: keine Fahrstunden anbieten</option></select>
      <textarea id="nzText" rows="2" maxlength="500" placeholder="z. B. Reaktivierung offen, bitte keine Fahrstunden anbieten" aria-label="Text der Notiz"></textarea>
      <button type="button" class="knopf haupt" id="nzSenden">An Fahrlehrer senden</button>
    </div>
    ${offen.length ? `<ul class="notizliste">${offen.map(zeile).join("")}</ul>` : `<p class="leise klein">Keine offene Notiz.</p>`}
    ${erledigt.length ? `<details><summary>Erledigt (${erledigt.length})</summary><ul class="notizliste">${erledigt.slice(0, 20).map(zeile).join("")}</ul></details>` : ""}
    <p class="leise klein">Nur kurze Arbeitsanweisungen. Keine Gesundheits- oder Privatdaten. Der Fahrlehrer sieht die Notiz innerhalb einer Minute als Meldung und danach im Schülerblatt.</p>`;
}
// Gelesene Zeile für ein erneutes Einfügen (Rückgängig nach Löschen): abgeleitete Namensfelder weglassen, die setzt die Datenbank selbst
function zeileFuerInsert(z) {
  const o = {};
  for (const [k, v] of Object.entries(z)) if (!/bearbeiter$/.test(k)) o[k] = v;
  return o;
}
// Fahrlehrer soll die geänderte/wieder geöffnete Notiz wieder als neu sehen: Gelesen-Zeilen weg (neue ID würde den Rückgängig-Weg und die Historie zerreißen)
async function notizUngelesen(id, spaet) {
  const res = await supa.from("schueler_notiz_gelesen").delete().eq("notiz_id", id).select("notiz_id");
  if (res.error) {
    const t = "Notiz gespeichert, aber der Fahrlehrer bekommt keinen neuen Hinweis (" + res.error.message + "). Bitte ihm Bescheid geben.";
    if (spaet) setTimeout(() => toast(t, true), 120); else toast(t, true); // spät: erst nach dem Schließen des Bearbeiten-Fensters, damit die Meldung im Schüler-Fenster steht
    return false;
  }
  // Hatte schon jemand gelesen und wurde trotzdem keine Zeile entfernt, fehlt das Löschrecht: ehrlich melden statt still „ungelesen“ zeigen
  const hatte = S.gelesen.some((g) => g.notiz_id === id);
  if (hatte && !(res.data && res.data.length)) {
    S.gelesen = S.gelesen.filter((g) => g.notiz_id !== id); // in der Datenbank steht keine Marke mehr (z. B. von einem zweiten Büro-Gerät entfernt): Anzeige angleichen
    const t = "Notiz gespeichert, aber der Fahrlehrer bekommt keinen neuen Hinweis. Bitte ihm Bescheid geben.";
    if (spaet) setTimeout(() => toast(t, true), 120); else toast(t, true);
    return false;
  }
  S.gelesen = S.gelesen.filter((g) => g.notiz_id !== id);
  return true;
}
async function aendereNotiz(id, werte) {
  const res = await supa.from("schueler_notizen").update(werte).eq("id", id).select("*");
  if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
  const n = S.notizen.find((x) => x.id === id);
  if (n) Object.assign(n, res.data[0], { bearbeiter: res.data[0].bearbeiter || n.bearbeiter || null, erledigt_bearbeiter: "erledigt_am" in werte && !werte.erledigt_am ? null : (res.data[0].erledigt_bearbeiter || n.erledigt_bearbeiter || null) });
  return true;
}
function bindeNotizBlock(dlg, sid, fahrlehrerId) {
  const block = dlg.querySelector("#notizBlock");
  const neu = () => { block.innerHTML = notizBlockHTML(sid, fahrlehrerId); bind(); zeichne(); };
  const bind = () => {
    block.querySelector("#nzSenden").addEventListener("click", async (e) => {
      const text = block.querySelector("#nzText").value.trim();
      if (!text) { toast("Bitte einen Text eintragen.", true); return; }
      e.target.disabled = true;
      const res = await supa.from("schueler_notizen").insert({ fahrschule_id: S.fsId, schueler_id: sid, text, art: block.querySelector("#nzArt").value, erstellt_von: S.user.id }).select("*");
      if (res.error || !res.data || !res.data.length) { toast("Notiz nicht gesendet: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); e.target.disabled = false; return; }
      S.notizen.unshift(Object.assign({}, res.data[0], { bearbeiter: res.data[0].bearbeiter || null }));
      toast("Notiz gesendet. Der Fahrlehrer sieht sie innerhalb einer Minute.");
      neu();
    });
    block.querySelectorAll("[data-notizerledigt]").forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      const jetzt = new Date().toISOString();
      const res = await supa.from("schueler_notizen").update({ erledigt_am: jetzt, erledigt_von: S.user.id }).eq("id", b.dataset.notizerledigt).select("*");
      if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); b.disabled = false; return; }
      const n = S.notizen.find((x) => x.id === b.dataset.notizerledigt);
      if (n) Object.assign(n, res.data[0], { erledigt_bearbeiter: res.data[0].erledigt_bearbeiter || null });
      neu();
      toastUndo("Notiz erledigt", async () => {
        if (await aendereNotiz(b.dataset.notizerledigt, { erledigt_am: null, erledigt_von: null })) { toast("Notiz ist wieder offen"); neu(); }
      });
    }));
    block.querySelectorAll("[data-notizoeffnen]").forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      if (await aendereNotiz(b.dataset.notizoeffnen, { erledigt_am: null, erledigt_von: null })) { if (await notizUngelesen(b.dataset.notizoeffnen)) toast("Notiz ist wieder offen. Der Fahrlehrer sieht sie wieder als neu."); neu(); } else b.disabled = false;
    }));
    block.querySelectorAll("[data-notizbearb]").forEach((b) => b.addEventListener("click", () => {
      const n = S.notizen.find((x) => x.id === b.dataset.notizbearb);
      if (!n) return;
      oeffneDialog("Notiz bearbeiten", `<div class="formular">
          <label class="voll">Art<select name="art"><option value="info"${n.art === "stopp" ? "" : " selected"}>Info</option><option value="stopp"${n.art === "stopp" ? " selected" : ""}>Stopp: keine Fahrstunden anbieten</option></select></label>
          <label class="voll">Text<textarea name="text" rows="3" maxlength="500" required>${esc(n.text || "")}</textarea></label></div>
          <p class="leise klein">Der Fahrlehrer sieht die geänderte Notiz beim nächsten Laden. Keine Gesundheits- oder Privatdaten.</p>`, async (form) => {
        const text = form.text.value.trim();
        if (!text) { toast("Bitte einen Text eintragen.", true); return false; }
        if (text === n.text && form.art.value === n.art) return true;
        if (!(await aendereNotiz(n.id, { text, art: form.art.value }))) return false;
        if (await notizUngelesen(n.id, true)) toast("Notiz geändert. Der Fahrlehrer sieht sie wieder als neu.");
        neu();
        return true;
      });
    }));
    block.querySelectorAll("[data-notizweg]").forEach((b) => b.addEventListener("click", async () => {
      const n = S.notizen.find((x) => x.id === b.dataset.notizweg);
      if (!n) return; // K7: ohne Rückfrage, mit Rückgängig
      const res = await supa.from("schueler_notizen").delete().eq("id", n.id).select("id");
      if (res.error || !res.data || !res.data.length) { toast("Nicht gelöscht: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return; }
      S.notizen = S.notizen.filter((x) => x.id !== n.id);
      neu();
      toastUndo("Notiz gelöscht", async () => {
        const r = await supa.from("schueler_notizen").insert(zeileFuerInsert(n)).select("*");
        if (r.error || !r.data || !r.data.length) { toast("Rückgängig ging nicht: " + (r.error ? dbFehlerText(r.error) : "keine Berechtigung"), true); return; }
        S.notizen.unshift(Object.assign({}, r.data[0], { bearbeiter: r.data[0].bearbeiter || n.bearbeiter || null }));
        toast("Notiz ist wieder da"); neu();
      });
    }));
  };
  bind();
}
/* ---------- Aufgaben je Schüler (intern; Fahrlehrer sehen nur die ihnen zugewiesenen, R3 T2) ---------- */
function offeneAufgaben(sid) { return S.aufgaben.filter((a) => a.schueler_id === sid && !a.erledigt_am); }
// „Heute zu tun“: ausdrücklich so markiert, oder das Fälligkeitsdatum ist heute oder früher
function heuteAufgaben() {
  return offeneAufgabenAlle().filter((a) => aufgabeStufe(a) !== "spaeter");
}
// Offene Aufgaben: ohne Schüler (Büro untereinander) oder zu einem aktiven Schüler; Fahrlehrer-Aufgaben auch bei archiviertem Schüler
// (der Fahrlehrer sieht sie weiter in der App, also muss das Büro sie auch sehen)
function aufgabeSichtbar() {
  const aktive = new Set(aktiveSchueler().map((x) => x.id)), alle = new Set(S.schueler.map((x) => x.id));
  return (a) => !a.schueler_id || aktive.has(a.schueler_id) || (!!a.fuer_profil_id && alle.has(a.schueler_id));
}
function offeneAufgabenAlle() {
  const sichtbar = aufgabeSichtbar();
  return S.aufgaben.filter((a) => !a.erledigt_am && sichtbar(a));
}
// Farbe = Dringlichkeit: rot = überfällig oder dringend, orange = heute, grau = später (🗣 Serband 13.10.2026: rot nur dafür)
function aufgabeStufe(a) {
  const h = KR.todayISO();
  if (a.dringend || (a.faellig_am && a.faellig_am < h) || (typeof agUeberfaellig === "function" && agUeberfaellig(a))) return "rot";
  if (a.heute || a.faellig_am === h) return "heute";
  return "spaeter";
}
const STUFE_RANG = { rot: 0, heute: 1, spaeter: 2 };
function sortiereAufgaben(l) {
  return l.slice().sort((a, b) => (STUFE_RANG[aufgabeStufe(a)] - STUFE_RANG[aufgabeStufe(b)])
    || String(a.faellig_am || "9999").localeCompare(String(b.faellig_am || "9999"))
    || String(b.erstellt_am || "").localeCompare(String(a.erstellt_am || "")));
}
// Für mich: an mich oder an alle. Ohne PIN-Sitzung (Leitung, Super-Admin) sieht man alle offenen.
function fuerMich() {
  const ich = S.sitzung && S.sitzung.id;
  const ichProfil = S.user && S.user.id;
  return sortiereAufgaben(offeneAufgabenAlle().filter((a) => a.fuer_profil_id ? a.fuer_profil_id === ichProfil : (!ich || !a.fuer_person_id || a.fuer_person_id === ich)));
}
function personName(id) { const p = (S.personen || []).find((x) => x.id === id); return p ? p.name : ""; }
function aufgabeWerAn(a) {
  const von = personName(a.von_person_id) || a.bearbeiter || "Büro";
  const an = a.fuer_profil_id ? lehrerName(a.fuer_profil_id) : a.fuer_person_id ? personName(a.fuer_person_id) || "?" : "alle";
  return `${von} → ${an}`;
}
function aufgabeFaellig(a) {
  const h = KR.todayISO();
  const um = a.faellig_um ? `, ${String(a.faellig_um).slice(0, 5)} Uhr` : "";
  const faellig = a.faellig_am ? (a.faellig_am < h ? `überfällig seit ${datumDE(a.faellig_am)}` : a.faellig_am === h ? (typeof agUeberfaellig === "function" && agUeberfaellig(a) ? "überfällig seit heute" : "heute fällig") : `fällig ${datumDE(a.faellig_am)}`) + um : (a.heute ? "heute" : "");
  return faellig;
}
function aufgabeZeile(a, mitSchueler) {
  const st = aufgabeStufe(a), faellig = aufgabeFaellig(a);
  const gelesen = a.fuer_person_id && S.sitzung && a.von_person_id === S.sitzung.id && a.fuer_person_id !== S.sitzung.id
    ? (a.gelesen_am ? ', <span class="gelesen">✓ gelesen</span>' : ", noch nicht gelesen") : "";
  return `<li class="notiz aufgabe-zeile ${st}">
      <div>${a.dringend ? '<span class="marke-pill rot">dringend</span> ' : ""}${mitSchueler === "text" && a.schueler_id ? `<b>${esc(schuelerName(a.schueler_id) || "Schüler")}:</b> ` : mitSchueler && a.schueler_id ? `<button type="button" class="knopf klein" data-hagschueler="${esc(a.schueler_id)}">${esc(schuelerName(a.schueler_id) || "Schüler")}</button> ` : ""}<span class="notiz-text">${esc(a.text)}</span></div>${a.notiz ? `
      <div class="unter">${esc(a.notiz)}</div>` : ""}
      <div class="unter">${faellig ? `<b class="faellig">${esc(faellig)}</b>, ` : ""}${esc(aufgabeWerAn(a))}, ${esc(notizZeit(a))}${gelesen}</div>
      <div class="notiz-aktion"><button type="button" class="knopf klein" data-hagerledigt="${esc(a.id)}">Erledigt</button><button type="button" class="knopf klein" data-hagbearb="${esc(a.id)}">Bearbeiten</button><button type="button" class="knopf klein ag-loesch" data-hagweg="${esc(a.id)}">Löschen</button></div></li>`;
}
// Neue Aufgabe (auch ohne Schüler, an eine Kollegin oder an alle)
function aufgabeDialog(vorgabe) {
  const v = vorgabe || {};
  const personen = aktivePersonen().filter((p) => !S.sitzung || p.id !== S.sitzung.id);
  const ich = S.sitzung ? `<option value="${esc(S.sitzung.id)}">mich selbst</option>` : "";
  const zusatz = typeof agFuerOptionen === "function";
  const schuelerOpt = `<option value="">– kein Schüler –</option>` + aktiveSchueler().slice().sort((a, b) => String(a.name).localeCompare(String(b.name), "de"))
    .map((x) => `<option value="${esc(x.id)}"${x.id === v.schueler_id ? " selected" : ""}>${esc(x.name)}</option>`).join("");
  oeffneDialog("Neue Aufgabe", `<div class="formular">
      <label class="voll">Was ist zu tun?<textarea name="text" rows="3" maxlength="500" required placeholder="z. B. Rechnung Werkstatt anrufen, Unterlagen von … nachfordern">${esc(v.text || "")}</textarea></label>
      <label>Für wen?<select name="fuer"><option value="">alle im Büro</option>${ich}${zusatz ? agFuerOptionen(v, personen) : personen.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></label>
      <label>Fällig am (optional)<input type="date" name="faellig" value="${esc(v.faellig_am || "")}"></label>
      ${zusatz ? agZusatzFelder({}) : ""}
      <label class="voll">Schüler (optional)<select name="schueler">${schuelerOpt}</select></label>
      <label class="voll login-zeig"><input type="checkbox" name="dringend"> Dringend (wird rot angezeigt)</label></div>
      <p class="leise klein">Keine Gesundheits- oder Privatdaten. ${S.aufgabenNeu ? "Büro-Personen sehen die Aufgabe nach ihrer PIN, Fahrlehrer in der App unter To-Dos." : "Die Person sieht die Aufgabe nach ihrer PIN sofort."}</p>`, async (form) => {
    const text = form.text.value.trim();
    if (!text) { toast("Bitte eintragen, was zu tun ist.", true); return false; }
    const zeile = { fahrschule_id: S.fsId, schueler_id: form.schueler.value || null, text, heute: false, faellig_am: form.faellig.value || null,
      fuer_person_id: form.fuer.value || null, dringend: form.dringend.checked, erstellt_von: S.user.id };
    if (zusatz) { Object.assign(zeile, agFuerWerte(form.fuer.value), agZusatzWerte(form, zeile.faellig_am)); if (agAn() && v.frist_schluessel) zeile.frist_schluessel = v.frist_schluessel; }
    const res = await supa.from("schueler_aufgaben").insert(zeile).select("*");
    if (res.error || !res.data || !res.data.length) { toast("Aufgabe nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
    S.aufgaben.unshift(res.data[0]);
    toast(zeile.fuer_profil_id ? `Aufgabe an ${lehrerName(zeile.fuer_profil_id)} geschickt` : zeile.fuer_person_id && (!S.sitzung || zeile.fuer_person_id !== S.sitzung.id) ? `Aufgabe an ${personName(zeile.fuer_person_id)} geschickt` : "Aufgabe gespeichert");
    zeichne();
    return true;
  }, "Aufgabe speichern");
}
// Nach der PIN (und beim Neuladen der Daten): neue Aufgaben, die an mich gehen, einmal anzeigen
async function zeigeNeueAufgaben() {
  if (!S.sitzung || !$("wer").hidden || document.querySelector("dialog[open]")) return;
  const neu = sortiereAufgaben(offeneAufgabenAlle().filter((a) => a.fuer_person_id === S.sitzung.id && !a.gelesen_am && a.von_person_id !== S.sitzung.id));
  if (!neu.length) return;
  const ids = neu.map((a) => a.id);
  oeffneDialog(neu.length === 1 ? "Neue Aufgabe für dich" : `${neu.length} neue Aufgaben für dich`,
    `<ul class="notizliste">${neu.map((a) => aufgabeZeile(a, "text")).join("")}</ul>`, async () => {
      const res = await supa.from("schueler_aufgaben").update({ gelesen_am: new Date().toISOString() }).in("id", ids).select("id,gelesen_am");
      if (res.error) toast("„Gelesen“ nicht gespeichert, der Hinweis kommt beim nächsten Laden wieder: " + res.error.message, true);
      for (const r of (res.data || [])) { const a = S.aufgaben.find((x) => x.id === r.id); if (a) a.gelesen_am = r.gelesen_am; }
      zeichne();
      return true;
    }, "Gelesen", { festhalten: true });
  const dlg = document.querySelector("dialog[open]");
  if (dlg) dlg.querySelectorAll(".notiz-aktion").forEach((x) => x.remove()); // Erledigen geht danach auf der Startseite
}
function aufgabePill(sid) {
  const o = offeneAufgaben(sid);
  if (!o.length) return "";
  const h = KR.todayISO(), heute = o.some((a) => a.heute || (a.faellig_am && a.faellig_am <= h));
  return `<div class="unter"><span class="marke-pill ${heute ? "gelb" : ""}">${o.length === 1 ? "Aufgabe offen" : o.length + " Aufgaben offen"}${heute ? ", heute" : ""}</span></div>`;
}
function aufgabenBlockHTML(sid) {
  const alle = S.aufgaben.filter((a) => a.schueler_id === sid), heute = KR.todayISO();
  const offen = alle.filter((a) => !a.erledigt_am), erledigt = alle.filter((a) => a.erledigt_am);
  const zeile = (a) => {
    const st = a.erledigt_am ? "" : aufgabeStufe(a);
    return `<li class="notiz aufgabe-zeile ${st}">
      <div>${a.dringend && !a.erledigt_am ? '<span class="marke-pill rot">dringend</span> ' : ""}${st === "heute" ? `<span class="marke-pill orange">Heute zu tun</span> ` : ""}<span class="notiz-text">${esc(a.text)}</span></div>
      ${a.notiz ? `<div class="unter">${esc(a.notiz)}</div>` : ""}<div class="unter">${!a.erledigt_am && aufgabeFaellig(a) ? `<b class="faellig">${esc(aufgabeFaellig(a))}</b>, ` : ""}${esc(aufgabeWerAn(a))}, ${esc(notizZeit(a))}${a.erledigt_am ? `, erledigt ${esc(datumDE(String(a.erledigt_am).slice(0, 10)))}${a.erledigt_bearbeiter ? " von " + esc(a.erledigt_bearbeiter) : ""}` : ""}</div>
      ${a.erledigt_am ? `<div class="notiz-aktion"><button type="button" class="knopf klein" data-agoeffnen="${esc(a.id)}">Wieder öffnen</button><button type="button" class="knopf klein" data-agbearb="${esc(a.id)}">Bearbeiten</button><button type="button" class="knopf klein ag-loesch" data-agweg="${esc(a.id)}">Löschen</button></div>` : `<div class="notiz-aktion"><button type="button" class="knopf klein" data-agerledigt="${esc(a.id)}">Erledigt</button><button type="button" class="knopf klein" data-agbearb="${esc(a.id)}">Bearbeiten</button>${a.heute || aufgabeStufe(a) === "spaeter" ? `<button type="button" class="knopf klein" data-agheute="${esc(a.id)}">${a.heute ? "Nicht mehr heute" : "Heute zu tun"}</button>` : ""}<button type="button" class="knopf klein ag-loesch" data-agweg="${esc(a.id)}">Löschen</button></div>`}</li>`;
  };
  return `<h3>${S.aufgabenNeu ? "Aufgaben (Büro und Fahrlehrer)" : "Interne Aufgaben (nur Büro)"}</h3>
    <div class="notiz-neu">
      <textarea id="agText" rows="2" maxlength="500" placeholder="z. B. Unterlagen nachfordern, Mutter zurückrufen" aria-label="Text der Aufgabe"></textarea>
      ${S.aufgabenNeu ? `<textarea id="agNotiz" rows="2" maxlength="2000" placeholder="Notiz (optional)" aria-label="Notiz zur Aufgabe"></textarea>` : ""}
      <div class="ag-zeile"><label class="datum-klein">Fällig am (optional)<input type="date" id="agDatum"></label>
      ${S.aufgabenNeu ? `<label class="datum-klein">Uhrzeit<input type="time" id="agUhr"></label>` : ""}
      <label class="datum-klein">Für wen?<select id="agFuer"><option value="">alle im Büro</option>${typeof agFuerOptionen === "function" ? agFuerOptionen({ fuer_person_id: S.sitzung && S.sitzung.id }, aktivePersonen()) : aktivePersonen().map((p) => `<option value="${esc(p.id)}"${S.sitzung && p.id === S.sitzung.id ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
      <label class="login-zeig"><input type="checkbox" id="agDringend"> Dringend</label></div>
      <div class="knopfreihe"><button type="button" class="knopf haupt" id="agSpeichern">Aufgabe speichern</button><button type="button" class="knopf" id="agHeute">Heute zu tun</button></div>
    </div>
    ${offen.length ? `<ul class="notizliste">${offen.map(zeile).join("")}</ul>` : `<p class="leise klein">Keine offene Aufgabe.</p>`}
    ${erledigt.length ? `<details><summary>Erledigt (${erledigt.length})</summary><ul class="notizliste">${erledigt.slice(0, 20).map(zeile).join("")}</ul></details>` : ""}
    <p class="leise klein">Offene Aufgaben stehen bei der gewählten Person auf der Startseite „Heute“${S.aufgabenNeu ? ", bei Fahrlehrern in der App unter To-Dos" : ""} (rot = überfällig oder dringend, orange = heute). Keine Gesundheits- oder Privatdaten.</p>`;
}
async function aendereAufgabe(id, werte, hinweis) {
  const res = await supa.from("schueler_aufgaben").update(werte).eq("id", id).select("*");
  if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
  const a = S.aufgaben.find((x) => x.id === id);
  if (a) Object.assign(a, res.data[0]);
  if (hinweis) toast(hinweis);
  return true;
}
// Aufgabe erledigen mit 6 Sekunden „Rückgängig“ (stellt auch „heute“ wieder her)
// Am Handy steht „Rückgängig“ auch noch im nächsten Gespräch: Dann sagt der Name, welche Aufgabe gemeint ist
function aufgabeWessen(a) { const n = istHandy() && a ? schuelerName(a.schueler_id) : ""; return n ? n + ": " : ""; }
async function erledigeAufgabe(id, nachher) {
  const a = S.aufgaben.find((x) => x.id === id);
  const warHeute = !!(a && a.heute);
  if (!(await aendereAufgabe(id, { erledigt_am: new Date().toISOString(), erledigt_von: S.user.id, heute: false }))) return false;
  nachher();
  toastUndo(aufgabeWessen(a) + "Aufgabe erledigt ✓", async () => {
    if (await aendereAufgabe(id, { erledigt_am: null, erledigt_von: null, heute: warHeute }, "Aufgabe ist wieder offen")) nachher();
  });
  return true;
}
async function loescheAufgabe(id, nachher) {
  const a = S.aufgaben.find((x) => x.id === id);
  if (!a) return false; // K7: ohne Rückfrage, mit Rückgängig
  // hat die Zeile die Spalte, gibt es den Papierkorb, auch wenn die Prüfung beim Laden (kurzer Fehler) noch offen ist
  if (typeof agInKorb === "function" && (agAn() || "geloescht_am" in a)) { // R3 T2: in den Papierkorb (7 Tage) statt sofort weg
    if (!(await agInKorb(id))) return false;
    nachher();
    toastUndo(aufgabeWessen(a) + "Aufgabe gelöscht", async () => { if (await agWiederherstellen(id)) nachher(); });
    return true;
  }
  const res = await supa.from("schueler_aufgaben").delete().eq("id", id).select("id");
  if (res.error || !res.data || !res.data.length) { toast("Nicht gelöscht: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
  S.aufgaben = S.aufgaben.filter((x) => x.id !== id);
  nachher();
  toastUndo(aufgabeWessen(a) + "Aufgabe gelöscht", async () => {
    const r = await supa.from("schueler_aufgaben").insert(zeileFuerInsert(a)).select("*");
    if (r.error || !r.data || !r.data.length) { toast("Rückgängig ging nicht: " + (r.error ? dbFehlerText(r.error) : "keine Berechtigung"), true); return; }
    S.aufgaben.unshift(r.data[0]);
    toast("Aufgabe ist wieder da"); nachher();
  });
  return true;
}
// Aufgabe ändern: Text, Person, Datum (und „dringend“)
function bearbeiteAufgabe(id, nachher) {
  const a = S.aufgaben.find((x) => x.id === id);
  if (!a) return;
  const personen = aktivePersonen();
  const zusatz = typeof agFuerOptionen === "function";
  const opt = (zusatz ? agFuerOptionen(a, personen) : personen.map((p) => `<option value="${esc(p.id)}"${p.id === a.fuer_person_id ? " selected" : ""}>${esc(p.name)}</option>`).join(""))
    + (a.fuer_person_id && !personen.some((p) => p.id === a.fuer_person_id) ? `<option value="${esc(a.fuer_person_id)}" selected>${esc(personName(a.fuer_person_id) || "(ausgetreten)")}</option>` : "");
  oeffneDialog("Aufgabe bearbeiten", `<div class="formular">
      <label class="voll">Was ist zu tun?<textarea name="text" rows="3" maxlength="500" required>${esc(a.text || "")}</textarea></label>
      <label>Für wen?<select name="fuer"><option value="">alle im Büro</option>${opt}</select></label>
      <label>Fällig am (optional)<input type="date" name="faellig" value="${esc(a.faellig_am || "")}"></label>
      ${zusatz ? agZusatzFelder(a) : ""}
      <label class="voll login-zeig"><input type="checkbox" name="dringend"${a.dringend ? " checked" : ""}> Dringend (wird rot angezeigt)</label></div>
      <p class="leise klein">Keine Gesundheits- oder Privatdaten.</p>`, async (form) => {
    const text = form.text.value.trim();
    if (!text) { toast("Bitte eintragen, was zu tun ist.", true); return false; }
    const werte = { text, fuer_person_id: form.fuer.value || null, faellig_am: form.faellig.value || null, dringend: form.dringend.checked };
    if (zusatz) Object.assign(werte, agFuerWerte(form.fuer.value), agZusatzWerte(form, werte.faellig_am));
    const vorher = (k) => k === "dringend" ? !!a.dringend : k === "faellig_um" ? (agUhr(a) || null) : k === "text" ? a.text : (a[k] || null);
    if (Object.keys(werte).every((k) => werte[k] === vorher(k))) return true;
    // Neue Person: die Aufgabe ist für sie wieder ungelesen
    if (werte.fuer_person_id !== (a.fuer_person_id || null)) werte.gelesen_am = null;
    if (!(await aendereAufgabe(id, werte, "Aufgabe geändert"))) return false;
    nachher();
    return true;
  });
}
function bindeAufgabenBlock(dlg, sid) {
  const block = dlg.querySelector("#aufgabenBlock");
  const neu = () => { block.innerHTML = aufgabenBlockHTML(sid); bind(); zeichne(); };
  const anlegen = async (heute, knopf) => {
    const text = block.querySelector("#agText").value.trim();
    if (!text) { toast("Bitte einen Text eintragen.", true); return; }
    knopf.disabled = true;
    const faellig = block.querySelector("#agDatum").value || null;
    const zeile = { fahrschule_id: S.fsId, schueler_id: sid, text, heute, faellig_am: faellig, erstellt_von: S.user.id,
      fuer_person_id: block.querySelector("#agFuer").value || null, dringend: block.querySelector("#agDringend").checked };
    if (typeof agFuerWerte === "function" && agAn()) Object.assign(zeile, agFuerWerte(block.querySelector("#agFuer").value),
      { notiz: block.querySelector("#agNotiz").value.trim() || null, faellig_um: faellig && block.querySelector("#agUhr").value ? block.querySelector("#agUhr").value : null });
    const res = await supa.from("schueler_aufgaben").insert(zeile).select("*");
    if (res.error || !res.data || !res.data.length) { toast("Aufgabe nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); knopf.disabled = false; return; }
    S.aufgaben.unshift(res.data[0]);
    toast(heute ? "Aufgabe steht jetzt unter „Heute“." : "Aufgabe gespeichert.");
    neu();
  };
  const bind = () => {
    block.querySelector("#agDatum").addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); }); // Enter soll nicht das ganze Schüler-Fenster absenden
    block.querySelector("#agSpeichern").addEventListener("click", (e) => anlegen(false, e.target));
    block.querySelector("#agHeute").addEventListener("click", (e) => anlegen(true, e.target));
    block.querySelectorAll("[data-agheute]").forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      const a = S.aufgaben.find((x) => x.id === b.dataset.agheute);
      if (await aendereAufgabe(b.dataset.agheute, { heute: !(a && a.heute) })) neu(); else b.disabled = false;
    }));
    block.querySelectorAll("[data-agoeffnen]").forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      if (await aendereAufgabe(b.dataset.agoeffnen, { erledigt_am: null, erledigt_von: null }, "Aufgabe wieder offen")) neu(); else b.disabled = false;
    }));
    block.querySelectorAll("[data-agerledigt]").forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      if (!(await erledigeAufgabe(b.dataset.agerledigt, neu))) b.disabled = false;
    }));
    block.querySelectorAll("[data-agbearb]").forEach((b) => b.addEventListener("click", () => bearbeiteAufgabe(b.dataset.agbearb, neu)));
    block.querySelectorAll("[data-agweg]").forEach((b) => b.addEventListener("click", () => loescheAufgabe(b.dataset.agweg, neu)));
  };
  bind();
}
function bindeHeute(ziel) {
  const neu = ziel.querySelector("#agNeu");
  if (neu) neu.addEventListener("click", () => aufgabeDialog());
  ziel.querySelectorAll("[data-hagerledigt]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true;
    if (!(await erledigeAufgabe(b.dataset.hagerledigt, zeichne))) b.disabled = false;
  }));
  ziel.querySelectorAll("[data-hagbearb]").forEach((b) => b.addEventListener("click", () => bearbeiteAufgabe(b.dataset.hagbearb, zeichne)));
  ziel.querySelectorAll("[data-hagweg]").forEach((b) => b.addEventListener("click", () => loescheAufgabe(b.dataset.hagweg, zeichne)));
  ziel.querySelectorAll("[data-hagoeffnen]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true;
    if (await aendereAufgabe(b.dataset.hagoeffnen, { erledigt_am: null, erledigt_von: null }, "Aufgabe wieder offen")) zeichne(); else b.disabled = false;
  }));
  ziel.querySelectorAll("[data-hagschueler]").forEach((b) => b.addEventListener("click", () => schuelerDialog(b.dataset.hagschueler)));
}
/* ---------- Behörde, Vorbesitz, Umschreiber (🗣 Serband 14.10.2026) ----------
   Spalten in schueler: sichtbar nur für Büro, Leitung und den eigenen Fahrlehrer (Regeln der Tabelle). */
const VORBESITZ_KLASSEN = ["AM", "A1", "A2", "A", "B", "BE", "C1", "C1E", "C", "CE", "D1", "D1E", "D", "DE", "L", "T"];
const LAENDER = KR.EU_EWR.concat(KR.DRITTSTAATEN).sort((a, b) => a.localeCompare(b, "de"));
// W22: Das Büro ist die einzige Quelle (Spalte ausbildungsart). ausbildung.umschreiber ist nur das Echo der Fahrlehrer-App
// (hinkt bis zum nächsten Abgleich hinterher) und zählt hier nicht – sonst könnte das Büro einen Schüler nicht abschalten.
function istUmschreiber(x) { return artKey(x.ausbildungsart) === "umschreibung"; }
function sehhilfeVon(x) { return x.sehhilfe != null ? x.sehhilfe : (x.ausbildung && x.ausbildung.sehhilfe ? true : null); }
function afsZeileHTML(f) {
  f = f || {};
  return `<div class="afs-zeile">
      <label>Land<input type="text" data-afs="land" maxlength="60" list="laenderListe" value="${esc(f.land || "")}"></label>
      <label>Klasse<input type="text" data-afs="klasse" maxlength="20" value="${esc(f.klasse || "")}" placeholder="z. B. B"></label>
      <label>Datum der Lizenz<input type="date" data-afs="erteilt_am" value="${esc(f.erteilt_am || "")}"></label>
      <label>Führerscheinnummer<input type="text" data-afs="nummer" maxlength="40" value="${esc(f.nummer || "")}" autocomplete="off"></label>
      <label>Ausstellende Behörde<input type="text" data-afs="behoerde" maxlength="100" value="${esc(f.behoerde || "")}"></label>
      <button type="button" class="knopf klein afs-weg" data-afsweg aria-label="Diesen Führerschein entfernen">Entfernen</button>
    </div>`;
}
function behoerdeHTML(x) {
  const sh = sehhilfeVon(x), vb = x.vorbesitz || [];
  const afs = Array.isArray(x.auslands_fs) && x.auslands_fs.length ? x.auslands_fs : [{}];
  return `<fieldset class="voll raster-feld"><legend>Behörde</legend>
      <label>Bewerbernummer (Rücklaufnummer)<input type="text" name="bewerbernummer" maxlength="40" autocomplete="off" value="${esc(x.bewerbernummer || "")}"></label>
      <label>Theorie-Frist bis (laut Behörde)<input type="date" name="theorie_frist_bis" value="${esc(x.theorie_frist_bis || "")}"></label>
      <label>Sehhilfe (Schlüsselzahl 01)<select name="sehhilfe">${sh == null ? '<option value="" selected>noch nicht bekannt</option>' : ""}<option value="ja"${sh === true ? " selected" : ""}>ja</option><option value="nein"${sh === false ? " selected" : ""}>nein</option></select></label>
      <div class="voll"><div class="feld-titel">Vorbesitz (Klassen, die er schon hat)</div>
        <div class="vorbesitz-wahl">${VORBESITZ_KLASSEN.map((k) => `<label class="wahl"><input type="checkbox" name="vorbesitz" value="${k}"${vb.includes(k) ? " checked" : ""}> ${k}</label>`).join("")}</div></div>
    </fieldset>
    <fieldset class="voll raster-feld" id="umschreiberFeld"${istUmschreiber(x) ? "" : " hidden"}><legend>Umschreiber: ausländischer Führerschein</legend>
      <div class="voll" id="afsListe">${afs.map(afsZeileHTML).join("")}</div>
      <div class="voll"><button type="button" class="knopf klein" id="afsNeu">+ weiteren Führerschein</button></div>
      <label>Wohnsitz in Deutschland seit<input type="date" name="wohnsitz_de_seit" value="${esc(x.wohnsitz_de_seit || "")}"></label>
      <label class="wahl"><input type="checkbox" name="uebersetzung_vorhanden"${x.uebersetzung_vorhanden ? " checked" : ""}> Übersetzung liegt vor</label>
      <p class="voll leise klein" id="afsHinweis" aria-live="polite"></p>
      <datalist id="laenderListe">${LAENDER.map((l) => `<option value="${esc(l)}">`).join("")}</datalist>
    </fieldset>`;
}
// Lesen aus dem Fenster: nur ausgefüllte Führerscheine
function afsAusFenster(dlg) {
  return [...dlg.querySelectorAll(".afs-zeile")].map((z) => {
    const f = {};
    z.querySelectorAll("[data-afs]").forEach((i) => { const v = i.value.trim(); if (v) f[i.dataset.afs] = v; });
    return f;
  }).filter((f) => Object.keys(f).length);
}
function umschreibText(info) {
  if (info.stufe === "eu") return "EU/EWR-Führerschein: gilt in Deutschland weiter, keine 6-Monats-Frist.";
  if (info.stufe === "land_pruefen") return "Land nicht erkannt: Bitte die Schreibweise prüfen oder das Land aus der Liste wählen (davon hängt die 6-Monats-Frist ab).";
  if (info.stufe === "ohne_datum") return "Führerschein aus einem Land außerhalb der EU: Er darf nur 6 Monate ab Wohnsitz in Deutschland damit fahren. Bitte „Wohnsitz seit“ eintragen.";
  if (info.stufe === "abgelaufen") return `Achtung: Der ausländische Führerschein gilt in Deutschland seit ${datumDE(info.bis)} nicht mehr. Er darf nicht mehr selbst fahren.`;
  if (info.stufe === "bald" || info.stufe === "ok") return `Führerschein aus einem Land außerhalb der EU: Er darf damit nur noch bis ${datumDE(info.bis)} fahren (verlängern kann die Behörde nur bei einem Aufenthalt von höchstens 12 Monaten).`;
  return "";
}
function bindeBehoerde(dlg, x) {
  const liste = dlg.querySelector("#afsListe"), hinweis = dlg.querySelector("#afsHinweis");
  const art = dlg.querySelector("select[name=ausbildungsart]");
  const neuRechnen = () => {
    const info = KR.umschreibInfo({ ausbildungsart: art.value, ausbildung: x.ausbildung, auslands_fs: afsAusFenster(dlg), wohnsitz_de_seit: dlg.querySelector("input[name=wohnsitz_de_seit]").value || null });
    hinweis.textContent = umschreibText(info);
    hinweis.classList.toggle("warnung", info.stufe === "abgelaufen" || info.stufe === "bald" || info.stufe === "land_pruefen");
    hinweis.classList.toggle("rot", info.stufe === "abgelaufen");
  };
  art.addEventListener("change", () => { dlg.querySelector("#umschreiberFeld").hidden = art.value !== "umschreibung"; neuRechnen(); });
  dlg.querySelector("#afsNeu").addEventListener("click", () => {
    if (liste.querySelectorAll(".afs-zeile").length >= 5) { toast("Höchstens 5 Führerscheine.", true); return; }
    liste.insertAdjacentHTML("beforeend", afsZeileHTML({})); liste.lastElementChild.querySelector("input").focus();
  });
  liste.addEventListener("click", (e) => {
    const b = e.target.closest("[data-afsweg]"); if (!b) return;
    const z = b.closest(".afs-zeile");
    if (liste.querySelectorAll(".afs-zeile").length > 1) z.remove(); else z.querySelectorAll("input").forEach((i) => { i.value = ""; });
    neuRechnen();
  });
  dlg.querySelector("#umschreiberFeld").addEventListener("input", neuRechnen);
  neuRechnen();
}
// Werte aus dem Fenster; Umschreiber-Felder nur, wenn „Umschreibung“ gewählt ist (sonst bleiben alte Angaben stehen)
// „Unverändert?“ für Behörde-Felder: Reihenfolge der Schlüssel egal (die Datenbank sortiert jsonb um), leere Werte wie
// fehlend. Bei der Sehhilfe ist „nein“ (false) nicht dasselbe wie „noch nicht bekannt“ (null).
function gleicherWert(a, b, k) {
  const nz = (v) => (v == null || v === "" || (v === false && k !== "sehhilfe") || (Array.isArray(v) && !v.length) ? null : v);
  const s = (v) => JSON.stringify(nz(v), (kk, w) => (w && typeof w === "object" && !Array.isArray(w))
    ? Object.keys(w).sort().reduce((o, q) => { if (w[q] != null && w[q] !== "") o[q] = w[q]; return o; }, {}) : w);
  return s(a) === s(b);
}
function behoerdeWerte(form, dlg, d) {
  const w = {
    bewerbernummer: (d.bewerbernummer || "").trim() || null,
    theorie_frist_bis: d.theorie_frist_bis || null,
    sehhilfe: d.sehhilfe === "ja" ? true : d.sehhilfe === "nein" ? false : null,
    vorbesitz: (() => { const v = [...form.querySelectorAll("input[name=vorbesitz]:checked")].map((i) => i.value); return v.length ? v : null; })(),
  };
  if (d.ausbildungsart === "umschreibung" || !dlg.querySelector("#umschreiberFeld").hidden) {
    const afs = afsAusFenster(dlg);
    w.auslands_fs = afs.length ? afs : null;
    w.wohnsitz_de_seit = d.wohnsitz_de_seit || null;
    w.uebersetzung_vorhanden = !!d.uebersetzung_vorhanden;
  }
  return w;
}
/* ---------- Theorie-Besuch (🗣 Serband 14.10.2026): eingetragen vom Fahrlehrer im Theorie-Termin der App ---------- */
function theorieStandVon(x) {
  const soll = KR.theorieSoll({ klasse: klasseVon(x) || "B", weg: (x.ausbildung || {}).lkwWeg || null, vorbesitz: x.vorbesitz || [],
    ausbildungsart: istUmschreiber(x) ? "umschreibung" : x.ausbildungsart });
  const zeilen = (S.theorie || []).filter((t) => t.schueler_id === x.id);
  // erfasst = es gibt schon Anwesenheiten (Altbestand ohne Einträge soll keinen Alarm auslösen)
  return Object.assign(KR.theorieStand(soll, zeilen.map((t) => String(t.lektion))), { erfasst: zeilen.length > 0, geladen: S.theorie !== null, bestanden: !!x.theorie_bestanden_am });
}
// Theorie noch offen: Pflicht, schon erfasst, nicht vollständig, Prüfung noch nicht bestanden
function theorieOffen(x) { const st = theorieStandVon(x); return st.geladen && st.pflicht && st.erfasst && !st.fertig && !st.bestanden;
}
function theorieAkteHTML(id) {
  const x = S.schueler.find((y) => y.id === id); if (!x) return "";
  const st = theorieStandVon(x);
  if (!st.geladen) return `<h3>Theorieunterricht</h3><p class="leise klein">Anwesenheit konnte nicht geladen werden. Bitte später neu laden.</p>`;
  if (!st.pflicht) return `<h3>Theorieunterricht</h3><p class="leise klein">${esc(st.grund)}.</p>`;
  const besuche = S.theorie.filter((t) => t.schueler_id === id).sort((a, b) => String(b.datum).localeCompare(String(a.datum)));
  const pill = st.fertig ? `<span class="marke-pill gruen">${st.ist}/${st.soll} ✓ vollständig</span>` : st.bestanden ? `<span class="marke-pill gruen">Theorieprüfung bestanden</span>` : `<span class="marke-pill">${st.ist}/${st.soll}</span>`;
  return `<h3>Theorieunterricht ${pill}</h3>
    ${st.erfasst ? `<ul class="theorie-teile">${st.teile.map((t) => `<li><b>${esc(t.titel)}</b> ${t.ist}/${t.soll}${t.ist >= t.soll ? " ✓" : t.fehlt && t.fehlt.length ? `, <span class="fehlt">fehlt: ${t.fehlt.map(esc).join(", ")}</span>` : ""}</li>`).join("")}</ul>` : ""}
    ${besuche.length ? `<details><summary>Besuchte Lektionen (${new Set(besuche.map((b) => String(b.lektion))).size})</summary><ul class="besuch-liste">${besuche.map((b) => `<li>Lektion ${esc(b.lektion)}, ${esc(datumDE(b.datum))} <span class="leise">(${esc(b.bearbeiter || "Fahrlehrer")})</span></li>`).join("")}</ul></details>` : `<p class="leise klein">Noch keine Anwesenheit erfasst. Der Fahrlehrer tippt sie im Theorie-Termin der App an.</p>`}`;
}
// Anwesenheitsliste eines Tages zum Drucken (eigenes Fenster, weil der Druck offene Fenster ausblendet)
// Lektionen sortieren (1–14, C1–C10, CE1–CE4) und zur Gruppe des Termins filtern (Klasse B, Lkw C, Lkw CE)
function lektGruppe(l) { const m = String(l).match(/^(CE|C)?\d+$/); return m ? (m[1] || "B") : ""; }
function lektOrd(l) { const m = String(l).match(/^(CE|C)?(\d+)$/); return m ? { "": 0, C: 100, CE: 200 }[m[1] || ""] + Number(m[2]) : 999; }
function anwesenheitZeilen(datum, lektion) {
  const g = lektion != null && lektion !== "" ? lektGruppe(lektion) : "";
  return (S.theorie || []).filter((t) => t.datum === datum && (!g || lektGruppe(t.lektion) === g));
}
function druckeAnwesenheit(datum, lektion, termin) {
  const zeilen = anwesenheitZeilen(datum, lektion);
  const lekt = [...new Set(zeilen.map((t) => String(t.lektion)))].sort((a, b) => lektOrd(a) - lektOrd(b));
  const namen = [...new Set(zeilen.map((t) => t.schueler_id))].map((sid) => S.schueler.find((x) => x.id === sid)).filter(Boolean).sort((a, b) => String(a.name).localeCompare(String(b.name), "de"));
  const kopfInfo = [termin && termin.fahrlehrer_id ? "Fahrlehrer: " + lehrerName(termin.fahrlehrer_id) : "", `${namen.length} Teilnehmer`, lekt.map((l) => `Lektion ${l}`).join(" + ")].filter(Boolean).join(" · ");
  const body = `<table><thead><tr><th class="r">#</th><th>Name</th><th>Klasse</th>${lekt.map((l) => `<th>Lektion ${esc(l)}</th>`).join("")}</tr></thead><tbody>
    ${namen.map((x, i) => `<tr><td class="r">${i + 1}</td><td>${esc(x.name)}</td><td>${esc(klasseVon(x) || "")}</td>${lekt.map((l) => `<td>${zeilen.some((t) => t.schueler_id === x.id && String(t.lektion) === l) ? "✓" : ""}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${3 + lekt.length}">Keine Teilnehmer erfasst.</td></tr>`}
    </tbody></table><div class="dunterschrift"><div>Unterschrift Fahrlehrer</div></div>`;
  const html = DRUCK.dokument({ titel: "Anwesenheit Theorieunterricht", fenstertitel: "Anwesenheit " + datumDE(datum), untertitel: `${datumDE(datum)}${termin && termin.von ? " · " + termin.von + "–" + (termin.bis || "") : ""} · ${kopfInfo}`,
    fahrschule: (S.fs && S.fs.name) || "", logo: DRUCK.logoUrl(S.fs && S.fs.slug), body, quer: lekt.length > 5, leiste: true, fussTitel: "Anwesenheit " + datumDE(datum) });
  DRUCK.fenster("Anwesenheit", html, { blockiert: "Bitte Pop-ups für den Druck erlauben." });
}
/* Sonderfahrten für Fahrlehrer ohne App (Gabriel): Zähler aus dem Kalender, Soll nach Anlage 4 (KR.sonderSoll) */
const SONDER_ARTEN = [["ueberland", "Überland"], ["autobahn", "Autobahn"], ["nacht", "Dämmerung/Nacht"]];
function lkwWegBuero(x) { const form = formAusKlasse(klasseVon(x) || "B"); return (x.ausbildung || {}).lkwWeg || KR.lkwWegAusVorbesitz(form, x.vorbesitz || []); }
function lkwKlassenWahl(x) {
  const k = klasseVon(x), w = lkwWegBuero(x);
  if (k === "CE") return w === "C+CE" ? ["C", "CE"] : ["CE"];
  if (k === "C1E") return w === "C1+C1E" ? ["C1", "C1E"] : ["C1E"];
  return ["C", "C1"].includes(k) ? [k] : null;
}
/* Übrige Fahrchecks (Werkstatt 10.12.2026): gleiche Rechnung wie in der App (KR.fcTopf). Quelle: Kästchen im Ausbildungsplan der App
   (ausbildung.plan) und Paket/Nachkauf/Korrektur aus ausbildung.fcKonto; ein hier verkauftes Paket gilt, solange in der App keins gewählt ist.
   Dazu berechnete Ausfälle aus dem Kalender (KR.fcAusfall). Im Büro nur lesen: Paket, Nachkauf und Korrektur trägt der Fahrlehrer in der App ein. Ohne Paket: nichts. */
function fcBueroHTML(x) {
  if (!x || !KR.fcTopf) return "";
  const a = x.ausbildung || {}, liste = KR.fcKontoListe(a.fcKonto);
  const vk = typeof bkAktivesPaket === "function" ? bkAktivesPaket(x.id) : null;
  const eigen = liste.some((e) => e.art === "paket" || e.art === "ohne");
  const voll = typeof KONTO_VOLL !== "undefined" && KONTO_VOLL[x.id] && KONTO_VOLL[x.id].stand === "ok" ? KONTO_VOLL[x.id].voll : null;
  const aus = KR.fcAusfall && typeof bkVerbrauchTermine === "function" ? KR.fcAusfall(bkVerbrauchTermine(x, voll).termine) : [];
  const t = KR.fcTopf(a.fcKonto, a.plan, vk && !eigen ? KR.fcPaketGroesse(vk.posten) : null, aus);
  if (!t.hatPaket) return "";
  const name = t.name || (vk && !eigen ? vk.name : "") || "Paket";
  const z = (n) => (n < 0 ? "−" : "") + Math.abs(n).toLocaleString("de-DE");
  const st = t.uebrig < 0 ? `${z(-t.uebrig)} mehr verbraucht als gekauft` : t.leer ? "Alle verbraucht, nachkaufen" : t.wenig ? "Bald nachkaufen" : "";
  const farbe = t.leer ? " fc-leer" : t.wenig ? " fc-wenig" : "";
  return `<p class="fc-buero${farbe}" data-fc-buero><span>${esc(name)}</span>, Übrige Fahrchecks: <b>${z(t.uebrig)}</b>${st ? `, ${esc(st)}` : ""}
    <span class="leise klein" style="display:block;">${z(t.verbraucht)} von ${z(t.gesamt)} verbraucht (Fahrstunden ${z(t.fahrstunden)}, Sonderfahrten ${z(t.sonder)}${t.ausfall ? `, nicht erschienen oder zu spät abgesagt ${z(t.ausfall)}` : ""}). Eingetragen in der App.</span></p>`;
}
function sonderZaehlerHTML(x) {
  const fl = S.lehrer.find((l) => l.id === x.fahrlehrer_id);
  if (!fl || !fl.ohne_app || istUmschreiber(x)) return "";
  if (!["B", "B197", "B78", "BE", "C1", "C1E", "C", "CE"].includes(klasseVon(x) || "B")) return ""; // Soll nur für diese Klassen hinterlegt
  const soll = KR.sonderSoll(formAusKlasse(klasseVon(x) || "B"), lkwWegBuero(x)), heute = KR.todayISO(), ist = { ueberland: 0, autobahn: 0, nacht: 0 };
  const jetztMin = new Date().getHours() * 60 + new Date().getMinutes();
  let ohneArt = 0;
  for (const t of S.termine) {
    if (t.schueler_id !== x.id || !t.datum || t.datum > heute || !t.von || !t.bis) continue;
    if (t.datum === heute && KR.terminEndeMin(t.von, t.bis) > jetztMin) continue; // heutige Stunde zählt erst, wenn sie vorbei ist (über Mitternacht: morgen)
    const st = (t.payload || {}).status || t.status; if (st === "abgebrochen" || st === "nicht erschienen") continue;
    const a = t.art === "nacht" ? "nacht" : t.art === "sonder" ? ((t.payload || {}).sonderArt || "") : "";
    if (ist[a] != null) ist[a] += KR.sonderEinheitenAusMinuten(KR.terminMinuten(t.von, t.bis)); // W13: Einheit je Fahrschule, über Mitternacht zählt mit
    else if (t.art === "sonder") ohneArt++;
  }
  return `<h3>Sonderfahrten (aus dem Kalender, je ${KR.sonderMinuten()} Minuten)</h3><p>${SONDER_ARTEN.map(([k, n], i) => `<span class="marke-pill${ist[k] >= soll[i] ? " gruen" : ""}">${n} ${ist[k]}/${soll[i]}</span>`).join(" ")}</p>
    ${ohneArt ? `<p class="fl-warnung bald">${ohneArt} ${ohneArt === 1 ? "Sonderfahrt" : "Sonderfahrten"} ohne Art – bitte im Termin Überland, Autobahn oder Nacht wählen.</p>` : ""}
    <p class="leise klein">${esc(lehrerName(x.fahrlehrer_id))} nutzt keine App: Bitte bei jeder Sonderfahrt im Termin die Art wählen. Dieser Zähler sieht nur die Termine im Büro-Kalender.</p>`;
}
function anwesenheitTerminHTML(t) {
  if (!S.theorie) return `<div class="voll anwesenheit"><h3>Anwesenheit</h3><p class="leise klein">Anwesenheit konnte nicht geladen werden.</p></div>`;
  const zeilen = anwesenheitZeilen(t.datum, (t.payload || {}).lektion);
  const namen = [...new Set(zeilen.map((x) => x.schueler_id))].map((sid) => (S.schueler.find((y) => y.id === sid) || {}).name).filter(Boolean).sort((a, b) => a.localeCompare(b, "de"));
  const lekt = [...new Set(zeilen.map((x) => String(x.lektion)))].sort((a, b) => lektOrd(a) - lektOrd(b));
  return `<div class="voll anwesenheit"><h3>Anwesenheit, ${namen.length} Teilnehmer${lekt.length ? ", Lektion " + lekt.map(esc).join(" + ") : ""}</h3>
    ${namen.length ? `<ul class="anw-namen">${namen.map((n) => `<li>${esc(n)}</li>`).join("")}</ul><button type="button" class="knopf" data-anwdruck="${esc(t.datum)}">Anwesenheitsliste drucken</button>` : `<p class="leise klein">Noch niemand eingetragen. Der Fahrlehrer tippt die Anwesenheit im Theorie-Termin der App an.</p>`}</div>`;
}
// Der Fahrlehrer hat den Schüler in seiner App „gelöscht“ (nur bei ihm ausgeblendet). Im Büro bleibt alles wie es ist.
function ausgeblendetAm(x) { const a = x && x.ausbildung; return a && a.ausgeblendetAm ? String(a.ausgeblendetAm) : ""; }
// K3: Knopf „Akademie-Zugang anlegen“. Schnittstelle (mit der Akademie abgesprochen, wörtlich): localStorage
// „fa_vorbelegung_v1“ = {name, telefon, email, klasse, sprache, zeit}; danach die Akademie-Verwaltung öffnen.
// Beide Apps liegen unter derselben Adresse (github.io), teilen also den Browser-Speicher. Die Akademie liest den
// Eintrag erst nach dem Login beim Öffnen von „Schüler anlegen“, nur wenn er jünger als 5 Minuten ist, und löscht ihn.
const AKADEMIE_ADMIN_URL = "https://serband1995-hue.github.io/Fahr-Akademie-/#admin";
const AKADEMIE_KLASSEN = ["B", "BE", "C", "CE"];
const AKADEMIE_SPRACHEN = [["de", "Deutsch"], ["tr", "Türkçe"], ["en", "English"], ["ar", "العربية"], ["es", "Español"], ["ru", "Русский"], ["sr", "Srpski"], ["ckb", "کوردی (سۆرانی)"], ["kmr", "Kurdî (Kurmancî)"], ["hi", "हिन्दी"], ["ur", "اردو"], ["vi", "Tiếng Việt"], ["rif", "Tarifit"], ["fa", "فارسی"], ["ps", "پښتو"], ["el", "Ελληνικά"], ["am", "አማርኛ"], ["ti", "ትግርኛ"], ["ro", "Română"], ["pl", "Polski"], ["hr", "Hrvatski"], ["bs", "Bosanski"], ["sq", "Shqip"], ["uk", "Українська"], ["bg", "Български"], ["mk", "Македонски"], ["bn", "বাংলা"], ["it", "Italiano"], ["pt", "Português"], ["hu", "Magyar"]];
function akademieZugangHTML() {
  return `<div class="voll akademie-zugang" data-entwurf><h3>Fahr-Akademie</h3>
    <div class="akademie-zeile"><label>Sprache des Schülers<select id="akSprache">${AKADEMIE_SPRACHEN.map(([c, n]) => `<option value="${esc(c)}">${esc(n)}</option>`).join("")}</select></label>
    <button type="button" class="knopf" id="akZugangKnopf">Akademie-Zugang anlegen</button></div>
    <p class="akademie-meldung" id="akMeldung" role="status" hidden></p>
    <p class="leise klein">Öffnet die Akademie-Verwaltung. Dort anmelden und „Schüler anlegen“ tippen: Name, Telefon, E-Mail und Klasse sind 5 Minuten lang schon eingetragen.</p></div>`;
}
// Felder der Akte zuerst (auch ungespeichert); was die Fahrlehrer-App nur in „ausbildung“ ablegt (E-Mail, Form), als Ersatz.
// B78 (Automatik) und B197 sind eine B-Ausbildung: in der Akademie „B“. Andere Klassen kennt die Akademie nicht: leer.
function akademieVorbelegung(form, sprache, x) {
  const wert = (n) => ((form.querySelector(`[name=${n}]`) || {}).value || "").trim();
  const aus = (x && x.ausbildung) || {};
  let klasse = (wert("klasse") || (x ? klasseVon(x) : "") || "").toUpperCase();
  if (klasse === "B78" || klasse === "B197") klasse = "B";
  return { name: wert("name"), telefon: wert("telefon"), email: wert("email") || String(aus.email || "").trim(),
    klasse: AKADEMIE_KLASSEN.includes(klasse) ? klasse : "",
    sprache: AKADEMIE_SPRACHEN.some(([c]) => c === sprache) ? sprache : "de",
    zeit: new Date().toISOString() };
}
// Nicht abgeholte Vorbelegung (Pop-up gesperrt, Akademie nie geöffnet) nach 5 Minuten löschen: Name und Nummer
// sollen nicht im Browser des Büro-PCs liegen bleiben. Läuft auch beim Start der Büro-Seite.
function akademieVorbelegungAufraeumen() {
  try {
    const roh = localStorage.getItem("fa_vorbelegung_v1"); if (roh === null) return;
    let z = NaN; try { const d = JSON.parse(roh); z = typeof d.zeit === "number" ? d.zeit : Date.parse(d.zeit); } catch (e) { /* kaputt: weg */ }
    if (!isFinite(z) || Date.now() - z >= 5 * 60 * 1000) localStorage.removeItem("fa_vorbelegung_v1");
  } catch (e) { /* Speicher gesperrt: nichts zu tun */ }
}
akademieVorbelegungAufraeumen();
function bindeAkademieZugang(dlg, x) {
  const knopf = dlg.querySelector("#akZugangKnopf"); if (!knopf) return;
  // Meldungen stehen im Block selbst: das Fenster liegt über dem Toast der Seite
  const melde = (text, fehler) => {
    toast(text);
    const m = dlg.querySelector("#akMeldung"); if (m) { m.textContent = window.KMELD ? KMELD.inText(text) : text; m.hidden = false; m.classList.toggle("fehler", !!fehler); }
    if (!fehler) { const alt = dlg.querySelector(".dialog-meldung"); if (alt) alt.remove(); } // alter Hinweis (z. B. Telefon fehlt) ist erledigt
  };
  knopf.addEventListener("click", () => {
    if (knopf.disabled) return;
    const v = akademieVorbelegung(dlg, dlg.querySelector("#akSprache").value, x);
    if (!v.name) { melde("Bitte zuerst einen Namen eintragen.", true); return; }
    if (!v.telefon) { melde("Für den Akademie-Zugang braucht der Schüler eine Telefonnummer (sie ist sein Login).", true); dlg.querySelector("[name=telefon]").focus(); return; }
    try { localStorage.setItem("fa_vorbelegung_v1", JSON.stringify(v)); setTimeout(akademieVorbelegungAufraeumen, 5 * 60 * 1000 + 1000); }
    catch (e) { melde("Der Browser lässt das Speichern nicht zu. Bitte die Daten in der Akademie von Hand eintragen.", true); return; }
    // Ohne „noopener“ im Aufruf, denn dann liefert window.open immer null und ein gesperrtes Fenster wäre nicht erkennbar
    const fenster = window.open(AKADEMIE_ADMIN_URL, "_blank");
    if (fenster) try { fenster.opener = null; } catch (e) { /* egal */ }
    if (!fenster) { melde("Pop-up gesperrt: Bitte Pop-ups für diese Seite erlauben oder die Akademie-Verwaltung selbst öffnen. Die Daten liegen 5 Minuten bereit.", true); return; }
    knopf.disabled = true; setTimeout(() => { knopf.disabled = false; }, 1500); // Doppeltipp öffnet die Akademie nicht zweimal (nur nach Erfolg)
    melde(`Akademie geöffnet ✓ Die Daten liegen 5 Minuten bereit.${v.klasse ? "" : " Klasse dort bitte selbst wählen."}${x && v.telefon.replace(/\D/g, "") !== String(x.telefon || "").replace(/\D/g, "") ? " Die Telefonnummer ist neu: bitte die Akte auch speichern." : ""}`);
  });
}
/* ---------- W14 Eltern-Mail: E-Mail der Eltern/Erziehungsberechtigten und an wen die Zahlungs-Mail geht ----------
   Eigene Tabelle schueler_eltern (nur Büro, Leitung, Super-Admin). S.eltern: {schueler_id: Zeile}; null = Tabelle fehlt. */
function elternTabelleFehlt(err) { return !!err && (["42P01", "PGRST205"].includes(err.code) || err.status === 404 || /does not exist|could not find the table/i.test(String(err.message || ""))); }
function elternFelderHTML(x) {
  if (!S.eltern) return S.elternFehler ? `<p class="voll fl-warnung bald" data-elternfehler>Eltern-Angaben konnten nicht geladen werden. Bitte die Seite neu laden.</p>` : "";
  const e = (x.id && S.eltern[x.id]) || {}, an = e.mail_an || "beide";
  return `<div class="voll eltern-block" data-elternblock>
      <label>E-Mail Eltern (optional)<input type="email" name="eltern_email" maxlength="200" autocomplete="off" value="${esc(e.email || "")}"><span class="leise klein">Auch Erziehungsberechtigte. Nur das Büro sieht sie.</span></label>
      ${S.elternFehler ? `<p class="fl-warnung bald" data-elternfehler>Eltern-Angaben konnten nicht geladen werden. Bitte die Seite neu laden.</p>` : ""}
      <div class="eltern-wahl" id="elternWahl" role="radiogroup" aria-label="Zahlungs-Mails gehen an"${e.email ? "" : " hidden"}><div class="feld-titel">Zahlungs-Mails gehen an</div>
        ${ZAHLUNGSMAIL_AN.map(([v, t]) => `<label class="wahl"><input type="radio" name="zahlungsmail_an" value="${v}"${an === v ? " checked" : ""}> ${t}</label>`).join("")}</div>
    </div>`;
}
function bindeElternFelder(dlg) {
  const i = dlg.querySelector("input[name=eltern_email]"), w = dlg.querySelector("#elternWahl");
  if (i && w) i.addEventListener("input", () => { w.hidden = !i.value.trim(); });
}
function elternBasisVon(id) { return S.eltern ? Object.assign({ email: null, mail_an: "beide" }, (id && S.eltern[id]) || {}) : null; }
const ELTERN_NORM = { email: (v) => String(v || "").trim().toLowerCase() || null, mail_an: (v) => (["schueler", "eltern", "beide"].includes(v) ? v : "beide") };
const ELTERN_FELD = { email: "eltern_email", mail_an: "zahlungsmail_an" };
// Wie speichereAkteSicher: nur Geändertes; hat jemand anderes dasselbe inzwischen geändert, bleibt sein Stand (Konflikt)
async function speichereElternSicher(sid, basis, neu) {
  const geaendert = {};
  for (const k of ["email", "mail_an"]) if (ELTERN_NORM[k](neu[k]) !== ELTERN_NORM[k](basis[k])) geaendert[k] = ELTERN_NORM[k](neu[k]);
  if (!ELTERN_NORM.email(neu.email) && !ELTERN_NORM.email(basis.email)) delete geaendert.mail_an; // ohne Adresse ist die Wahl egal
  if (!Object.keys(geaendert).length) return { ok: true, leer: true, konflikte: [] };
  const f = await supa.from("schueler_eltern").select("*").eq("schueler_id", sid).maybeSingle();
  if (f.error) { toast("E-Mail der Eltern nicht gespeichert: " + dbFehlerText(f.error), true); return { ok: false }; }
  const frisch = Object.assign({ email: null, mail_an: "beide" }, f.data || {}), senden = {}, konflikte = [];
  for (const [k, mein] of Object.entries(geaendert)) {
    const jetzt = ELTERN_NORM[k](frisch[k]);
    if (jetzt === mein) continue;
    if (jetzt !== ELTERN_NORM[k](basis[k])) { konflikte.push({ k: ELTERN_FELD[k], frisch: k === "email" ? frisch.email : frisch.mail_an, mein }); continue; }
    senden[k] = mein;
  }
  if (!Object.keys(senden).length) return { ok: true, konflikte, frisch, zeile: frisch };
  const zeile = Object.assign({ schueler_id: sid, fahrschule_id: S.fsId, email: frisch.email, mail_an: ELTERN_NORM.mail_an(frisch.mail_an) }, senden);
  const res = await supa.from("schueler_eltern").upsert(zeile, { onConflict: "schueler_id" }).select("*");
  if (res.error || !res.data || !res.data.length) { toast("E-Mail der Eltern nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return { ok: false }; }
  if (S.eltern) S.eltern[sid] = res.data[0];
  return { ok: true, konflikte, frisch, zeile: res.data[0] };
}
// Konflikt, Fenster bleibt offen: Eltern-Felder, die hier niemand angefasst hat, auf den neuen Stand; Basis vorrücken
function elternNachKonflikt(dlg, basis, neu, erg) {
  if (!basis || !erg || !erg.frisch) return;
  const kk = new Set((erg.konflikte || []).map((c) => c.k));
  for (const k of ["email", "mail_an"]) {
    const vorher = ELTERN_NORM[k](basis[k]), jetzt = ELTERN_NORM[k](erg.frisch[k]);
    if (!kk.has(ELTERN_FELD[k]) && vorher !== jetzt && ELTERN_NORM[k](neu[k]) === vorher) akteFeldSetzen(dlg, ELTERN_FELD[k], erg.frisch[k]);
  }
  Object.assign(basis, { email: (erg.zeile || erg.frisch).email || null, mail_an: (erg.zeile || erg.frisch).mail_an || "beide" });
}
// W26: feste Anzeige der Kundennummer (nie bearbeitbar, nie gesendet). Ohne Spalte in der Datenbank: nichts.
function kundennummerFeld(x, id) {
  if (!id || !kundennummerSpalteDa()) return "";
  const k = kundennummerAnzeige(x);
  return `<p class="kundennr-kopf" data-kundennummer>Kundennummer: <b>${k ? esc(k) : "wird vergeben"}</b></p>`;
}
// vorgabe (nur beim Anlegen, R2 T2 „Neue Anmeldung übernehmen“): { werte: Vorbelegung der Felder, geburtsdatum, nachAnlegen(zeile) }. Gespeichert wird genauso wie sonst.
function schuelerDialog(id, vorgabe) {
  const x = id ? S.schueler.find((y) => y.id === id) : Object.assign({ ausbildungsart: "ersterwerb", klasse: "B", vertrag_am: KR.todayISO() }, vorgabe && vorgabe.werte);
  if (!x) return;
  // Werkstatt 13: „Normale Anmeldung“ oder Paket verkaufen (buero-pakete.js). Ohne neue Datenbank: die alte Paket-Auswahl
  const mitVerkauf = typeof bkVerkaufDa === "function" && bkVerkaufDa();
  let bkAnm = null;
  // W14 (Fable B1): Vergleichsstand ist eine KOPIE vom Öffnen. Das Objekt in S.schueler ändern auch andere Knöpfe im Fenster
  // (z. B. „Zahlung ausstehend“ kopiert die ganze frische Zeile hinein) – dann gälte ein alter Wert im Feld als „von mir geändert“.
  const basisX = id ? JSON.parse(JSON.stringify(x)) : x;
  const body = `${ausgeblendetAm(x) ? `<p class="hinweis-ausgeblendet" id="ausgeblendetHinweis">Vom Fahrlehrer ausgeblendet am ${esc(datumDE(ausgeblendetAm(x).slice(0, 10)))}. Im Büro bleibt der Schüler ganz normal.</p>` : ""}${kundennummerFeld(x, id)}<div class="formular">
      ${id ? `<div class="voll nw-akte nw-akte-oben"><button type="button" class="knopf" id="nwOeffnen">Ausbildungsnachweis</button><span class="leise klein">Fahrstunden, Unterschriften und Druck</span></div>` : ""}
      <label class="voll">Name<input type="text" name="name" required maxlength="100" value="${esc(x.name || "")}"></label>
      ${schuelerSpalteDa("strasse") ? `<label class="voll">Straße und Hausnummer<input type="text" name="strasse" maxlength="120" autocomplete="off" value="${esc(x.strasse || "")}"></label>
      <label>PLZ<input type="text" name="plz" maxlength="5" inputmode="numeric" pattern="[0-9]{5}" autocomplete="off" value="${esc(x.plz || "")}"></label>
      <label>Ort<input type="text" name="ort" maxlength="80" autocomplete="off" value="${esc(x.ort || "")}"></label>` : ""}
      <label>Telefon (Login für die Fahr-Akademie)<input type="tel" name="telefon" maxlength="40" value="${esc(x.telefon || "")}"></label>
      <label>E-Mail<input type="email" name="email" maxlength="200" value="${esc(x.email || "")}"></label>
      ${elternFelderHTML(x)}
      <label>Fahrlehrer (passende Klasse und viel Platz zuerst)<select name="fahrlehrer_id">${lehrerOptionen(x.fahrlehrer_id, true, klasseVon(x) || "B")}</select></label>
      ${mitVerkauf ? "" : `<label>Paket<select name="paket_id"><option value="">– ohne Paket –</option>${S.pakete.filter((p) => p.aktiv !== false || p.id === x.paket_id).map((p) => `<option value="${esc(p.id)}"${p.id === x.paket_id ? " selected" : ""}>${esc(p.name)}</option>`).join("")}${x.paket_id && !S.pakete.some((p) => p.id === x.paket_id) ? `<option value="${esc(x.paket_id)}" selected>(Paket nicht mehr in der Liste)</option>` : ""}</select></label>`}
      <label>Ausbildungsart<select name="ausbildungsart">${artOptionen(x.ausbildungsart)}</select></label>
      <label>Klasse<select name="klasse">${klassenOptionen(x.klasse)}</select></label>
      <label>Vertrag abgeschlossen am<input type="date" name="vertrag_am" value="${esc(x.vertrag_am || "")}"></label>
      ${mitVerkauf ? bkAnmeldungHTML() : ""}
      ${behoerdeHTML(x)}
      <div class="voll b197-feld" id="b197Feld"${x.klasse === "B197" ? "" : " hidden"}>
        <label class="wahl"><input type="checkbox" name="testfahrt"${x.b197_testfahrt_am ? " checked" : ""}> B197: Testfahrt abgegeben</label>
        <label class="datum-klein">am<input type="date" name="testfahrt_am" value="${esc(x.b197_testfahrt_am || "")}"></label>
      </div>
      ${id ? `<div class="voll schalter-zeile"><label class="schalter"><input type="checkbox" name="aktiv" role="switch"${istAktiv(x) ? " checked" : ""}><span class="schalter-bahn" aria-hidden="true"></span><span class="schalter-text"><b id="aktivText">${istAktiv(x) ? "Aktiv" : "Im Archiv"}</b><span class="leise klein"> Archiv heißt: bestanden oder nicht mehr dabei. Der Schüler verschwindet überall (auch aus der Fahrlehrer-App) und zählt nicht bei Fristen, Reaktivierung und Auslastung. Jederzeit zurückholbar.</span></span></label></div>` : ""}
      ${id ? `<div class="voll zahl-block" id="zahlBlock">${zahlBlockHTML(x)}</div>` : ""}
      ${id ? akademieZugangHTML() : ""}
      ${id && typeof luIstTurbo === "function" && luIstTurbo(x) ? `<div class="voll nw-akte"><button type="button" class="knopf klein" data-luserie="${esc(id)}">Serientermine anlegen</button><span class="leise klein">Mehrere Termine auf einmal</span></div>` : ""}
      ${id ? `<div class="voll">${pruefungenAkteHTML(id)}</div>` : ""}
      ${id && typeof zmBlockHTML === "function" ? zmBlockHTML(id) : ""}
      ${id && typeof emBlockHTML === "function" ? emBlockHTML(id) : ""}
      ${id ? `<div class="voll">${theorieAkteHTML(id)}</div>` : ""}
      ${id && fcBueroHTML(x) ? `<div class="voll">${fcBueroHTML(x)}</div>` : ""}
      ${id && sonderZaehlerHTML(x) ? `<div class="voll">${sonderZaehlerHTML(x)}</div>` : ""}
      ${id ? `<div class="voll" id="notizBlock" data-entwurf>${notizBlockHTML(id, x.fahrlehrer_id)}</div>` : ""}
      <label class="voll">Interne Notiz (nur Büro, der Fahrlehrer sieht sie nicht)<input type="text" name="buero_notiz" maxlength="500" value="${esc(x.buero_notiz || "")}"></label>
      ${schuelerSpalteDa("buero_todo") ? `<label class="voll">To-do / aktueller Stand (nur Büro, wie in der App)<textarea name="buero_todo" rows="2" maxlength="1000">${esc(x.buero_todo || "")}</textarea></label>` : ""}
      ${id ? `<div class="voll" id="aufgabenBlock" data-entwurf>${aufgabenBlockHTML(id)}</div>` : ""}
    </div>
    <p class="leise klein">Umschreiber brauchen keine Sonderfahrten. Ein neuer Schüler mit Fahrlehrer erscheint innerhalb einer Minute in dessen App.</p>`;
  const elternBasis = elternBasisVon(id); // W14: Stand der Eltern-Angaben beim Öffnen (null = Tabelle fehlt)
  const dlg = oeffneDialog(id ? `Schüler: ${x.name}` : "Schüler anlegen", body, async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    const elternNeu = { email: d.eltern_email, mail_an: d.zahlungsmail_an };
    const name = (d.name || "").trim();
    if (!name) { toast("Bitte einen Namen eintragen.", true); return false; }
    const paketFehler = bkAnm ? bkAnm.pruefen() : "";
    if (paketFehler) { toast(paketFehler, true); return false; }
    const offeneAufgabe = form.querySelector("#agText");
    if (offeneAufgabe && offeneAufgabe.value.trim()) { toast("Die Aufgabe ist noch nicht gespeichert. Bitte „Aufgabe speichern“ oder „Heute zu tun“ tippen oder den Text löschen.", true); return false; }
    const offenerText = form.querySelector("#nzText");
    if (offenerText && offenerText.value.trim()) { toast("Die Notiz ist noch nicht gesendet. Bitte „An Fahrlehrer senden“ tippen oder den Text löschen.", true); return false; }
    const doppelt = d.telefon && S.schueler.find((y) => y.id !== id && y.telefon && y.telefon.replace(/\D/g, "").slice(-9) === d.telefon.replace(/\D/g, "").slice(-9));
    if (doppelt && !id && !(vorgabe && vorgabe.dublettenGefragt) && !(await bestaetige("Telefonnummer gibt es schon", `${doppelt.name} hat dieselbe Telefonnummer. Trotzdem neu anlegen?`, "Ja, anlegen"))) return false;
    if (!KR.plzOk(d.plz)) { const pf = form.querySelector("[name=plz]"); if (pf) { pf.setCustomValidity("Bitte 5 Ziffern eintragen."); pf.reportValidity(); pf.focus(); pf.addEventListener("input", () => pf.setCustomValidity(""), { once: true }); } toast("Die PLZ hat 5 Ziffern.", true); return false; }
    const werte = {
      name, telefon: (d.telefon || "").trim() || null, email: (d.email || "").trim() || null,
      paket_id: d.paket_id || null, ausbildungsart: d.ausbildungsart || "ersterwerb", klasse: d.klasse || null, vertrag_am: d.vertrag_am || null,
      buero_notiz: (d.buero_notiz || "").trim() || null,
    };
    if (schuelerSpalteDa("buero_todo")) werte.buero_todo = (d.buero_todo || "").trim() || null; // W16 Teil 3: wie fsDetailExtrasSpeichern in der App
    if ("strasse" in d) Object.assign(werte, KR.adresseNorm({ strasse: d.strasse, plz: d.plz, ort: d.ort })); // W26: Anschrift, leer = null
    Object.assign(werte, behoerdeWerte(form, dlg, d));
    if (bkAnm) bkAnm.werte(werte); // Paket setzt die Datenbank beim Verkauf (schueler.paket_id), nicht das Formular
    // Bestehende Akte: gesendet wird nur, was im Fenster geändert wurde (speichereAkteSicher, W14)
    const ohneLand = [...dlg.querySelectorAll(".afs-zeile")].find((z) => [...z.querySelectorAll("[data-afs]")].some((i) => i.value.trim()) && !z.querySelector('[data-afs="land"]').value.trim());
    if (ohneLand && !dlg.querySelector("#umschreiberFeld").hidden) {
      const feld = ohneLand.querySelector('[data-afs="land"]');
      feld.setCustomValidity("Bitte das Land eintragen, das den Führerschein ausgestellt hat."); feld.reportValidity(); feld.focus();
      feld.addEventListener("input", () => feld.setCustomValidity(""), { once: true });
      return false;
    }
    const neuerLehrer = d.fahrlehrer_id || null;
    // B197-Testfahrt: Haken setzen = Datum (heute, wenn leer); Haken weg oder andere Klasse = leer
    werte.b197_testfahrt_am = werte.klasse === "B197" && d.testfahrt ? (d.testfahrt_am || basisX.b197_testfahrt_am || KR.todayISO()) : null;
    if (id) werte.inaktiv_seit = d.aktiv ? null : (basisX.inaktiv_seit || KR.todayISO());
    if (!id) {
      const neueId = neueSchuelerId();
      const zeile = Object.assign({ id: neueId, fahrschule_id: S.fsId, fahrlehrer_id: neuerLehrer, status: "aktiv", erstellt_von: S.user.id,
        ausbildung: Object.assign({ form: formAusKlasse(werte.klasse), umschreiber: werte.ausbildungsart === "umschreibung" },
          werte.ausbildungsart === "umschreibung" ? { umschreiberVomBuero: { am: new Date().toISOString(), vorherApp: false } } : {}) }, werte);
      if (vorgabe && vorgabe.geburtsdatum) zeile.ausbildung.geburtsdatum = vorgabe.geburtsdatum; // wie im CSV-Import (Schülerliste liest ausbildung.geburtsdatum)
      if (vorgabe && typeof vorgabe.vorAnlegen === "function" && (await vorgabe.vorAnlegen()) === false) return false; // z. B. Anmeldung inzwischen übernommen: nichts anlegen
      let res = await supa.from("schueler").insert(zeile).select("*");
      if (res.error && adresseSpalteFehlt(res.error) && ADRESS_FELDER.some((k) => k in zeile)) {
        ADRESS_FELDER.forEach((k) => { delete zeile[k]; });
        toast("Datenbank noch nicht bereit (Adresse). Der Schüler wird ohne Anschrift angelegt.", true);
        res = await supa.from("schueler").insert(zeile).select("*");
      }
      if (res.error || !res.data || !res.data.length) { toast("Nicht angelegt: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
      S.schueler.push(res.data[0]);
      if (vorgabe && typeof vorgabe.nachAnlegen === "function") { try { await vorgabe.nachAnlegen(res.data[0]); } catch (e) { toast("Der Schüler ist angelegt, aber die Anmeldung konnte nicht abgehakt werden. Bitte in „Anmeldungen“ prüfen.", true); } }
      const elt = elternBasis ? await speichereElternSicher(neueId, elternBasis, elternNeu) : { ok: true };
      if (!elt.ok) toast(`${name} ist angelegt, aber die E-Mail der Eltern ist nicht gespeichert. Bitte in der Akte nachtragen.`, true); // Fenster zu: sonst legte ein zweites Speichern den Schüler doppelt an
      else toast(`${name} angelegt${neuerLehrer ? " und " + lehrerName(neuerLehrer) + " zugeordnet" : " (noch ohne Fahrlehrer)"}`);
      zeichne();
      if (bkAnm) await bkAnm.nachSpeichern(neueId);
      return true;
    }
    // Umschreiber: zählt nur die Spalte ausbildungsart; die Fahrlehrer-App folgt ihr selbst (W22). Nicht ins jsonb schreiben,
    // sonst überschreibt der nächste Abgleich des Fahrlehrers den Wert; ausbildung.umschreiber ist nur ihr Echo.
    const wirdArchiviert = istAktiv(basisX) && !!werte.inaktiv_seit;
    let absagen = [];
    if (wirdArchiviert) { absagen = await frageKuenftigeTermine(x); if (absagen === null) return false; } // Abbrechen: Fenster bleibt offen
    // W14: nur Geändertes senden; was App oder anderer PC inzwischen am selben Feld geändert haben, bleibt stehen.
    // Den Fahrlehrer wechselt verschiebeSchueler (Termine, Übergabe-Eintrag), aber nur, wenn ihn niemand inzwischen verschoben hat.
    const basisLehrer = basisX.fahrlehrer_id || null;
    const werteAlle = Object.assign({}, werte, { fahrlehrer_id: neuerLehrer });
    const erg = await speichereAkteSicher(id, basisX, werteAlle, ["fahrlehrer_id"]);
    if (!erg.ok) return false;
    const altBasis = Object.assign({}, basisX);
    akteNachziehen(id, basisX, erg.zeile);
    const elt = elternBasis ? await speichereElternSicher(id, elternBasis, elternNeu) : { ok: true, leer: true, konflikte: [] };
    const archiviert = wirdArchiviert && !erg.konflikte.some((c) => c.k === "inaktiv_seit");
    // bei Konflikt erklärt der Kasten; scheitert die Eltern-Adresse, steht deren Meldung.
    // Nur ein Paket verkauft, storniert oder zugeordnet: kein „Nichts geändert“, die Meldung dazu kommt von nachSpeichern (Richter W13)
    if (elt.ok && !erg.konflikte.length && !(elt.konflikte || []).length && !(erg.leer && elt.leer && bkAnm && bkAnm.tutWas())) toast(erg.leer && elt.leer ? "Nichts geändert" : archiviert ? `${name} liegt jetzt im Archiv.` : "Gespeichert");
    zeichne();
    if ("fahrlehrer_id" in erg.frei) await verschiebeSchueler(Object.assign({}, basisX, { fahrlehrer_id: basisLehrer }), neuerLehrer);
    if (absagen.length && archiviert) await sageTermineAb(absagen, archivAbsageText(name));
    if (bkAnm) {
      await bkAnm.nachSpeichern(id, erg.konflikte); // Werkstatt 13: Verkauf oder Storno des Pakets (merkt sich den Stand, bleibt das Fenster offen)
      // Hinweis Fable (W14): Verkauf, Storno und Zuordnung schreiben paket_id an der Akte vorbei. Die Basis des offenen Fensters
      // nachziehen, sonst gälte beim nächsten Speichern der eigene Verkauf als „woanders geändert“
      const jetzt = S.schueler.find((y) => y.id === id);
      if (jetzt) basisX.paket_id = jetzt.paket_id;
    }
    const konflikte = erg.konflikte.concat(elt.konflikte || []);
    if (konflikte.length) {
      akteFensterAuffrischen(dlg, altBasis, werteAlle, erg.zeile, erg.konflikte, AKTE_FELDER);
      elternNachKonflikt(dlg, elternBasis, elternNeu, elt);
      akteKonfliktZeigen(dlg, konflikte); // der gelbe Kasten im Fenster erklärt alles
      return false; // Fenster bleibt offen und zeigt den Unterschied
    }
    if (!elt.ok) { elternNachKonflikt(dlg, elternBasis, elternNeu, null); return false; } // Eltern-Adresse nicht gespeichert: Fenster bleibt offen (Meldung steht)
    return true;
  });
  if (mitVerkauf) bkAnm = bkAnmeldungBinden(dlg, x, id);
  if (id) bindeZahlBlock(dlg, id);
  if (id) bindeNotizBlock(dlg, id, x.fahrlehrer_id);
  if (id) bindeAufgabenBlock(dlg, id);
  if (id && typeof zmBindeBlock === "function") zmBindeBlock(dlg, id); // Werkstatt 11
  if (id && typeof emBindeBlock === "function") emBindeBlock(dlg, id); // W15 S5
  if (id && typeof nachweisDialog === "function") dlg.querySelector("#nwOeffnen").addEventListener("click", () => nachweisDialog(id));
  else if (id) dlg.querySelector("#nwOeffnen").closest(".nw-akte").hidden = true; // ganzer Block weg, kein leerer Rahmen (Bedienungs-Prüfer 18.12.)
  bindeBehoerde(dlg, x);
  const klasseSel = dlg.querySelector("select[name=klasse]"), testBox = dlg.querySelector("input[name=testfahrt]"), testDat = dlg.querySelector("input[name=testfahrt_am]");
  klasseSel.addEventListener("change", () => {
    dlg.querySelector("#b197Feld").hidden = klasseSel.value !== "B197";
    const fl = dlg.querySelector("select[name=fahrlehrer_id]"), wahl = fl.value;
    fl.innerHTML = lehrerOptionen(wahl, true, klasseSel.value);
  });
  testBox.addEventListener("change", () => { if (testBox.checked && !testDat.value) testDat.value = KR.todayISO(); if (!testBox.checked) testDat.value = ""; });
  const aktivBox = dlg.querySelector("input[name=aktiv]");
  if (aktivBox) aktivBox.addEventListener("change", () => { dlg.querySelector("#aktivText").textContent = aktivBox.checked ? "Aktiv" : "Im Archiv"; });
  if (id) bindeAkademieZugang(dlg, x);
  bindeElternFelder(dlg);
  return dlg;
}
// Wie schuelerVerschieben in index.html: erst künftige Termine (auf Wunsch), dann Schüler, dann Übergabe-Eintrag
async function verschiebeSchueler(x, neuerLehrer) {
  const alter = x.fahrlehrer_id || null;
  const heute = KR.todayISO();
  if (alter && neuerLehrer) {
    const kuenftig = S.termine.filter((t) => t.schueler_id === x.id && t.fahrlehrer_id === alter && t.datum >= heute);
    // W16 Teil 3: liegen mitzunehmende Termine im Urlaub des neuen Fahrlehrers, vorher warnen; „Abbrechen“ lässt sie beim alten Fahrlehrer
    const imUrlaub = kuenftig.length && typeof vwUrlaubAm === "function" && (await Promise.all(kuenftig.map((t) => vwUrlaubAm(neuerLehrer, t.datum)))).some(Boolean);
    const mitnehmen = kuenftig.length && (imUrlaub
      ? await vwUrlaubWarnen(neuerLehrer, kuenftig.map((t) => t.datum), `${kuenftig.length === 1 ? "1 künftiger Termin" : kuenftig.length + " künftige Termine"} von ${x.name} liegen noch bei ${lehrerName(alter)}. Trotzdem übertragen? Bei „Abbrechen“ bleiben sie bei ${lehrerName(alter)}.`, "Trotzdem übertragen")
      : await bestaetige("Künftige Termine mitnehmen?", `${kuenftig.length} künftige Termine von ${x.name} liegen noch bei ${lehrerName(alter)}. Zu ${lehrerName(neuerLehrer)} übertragen?`, "Ja, übertragen"));
    if (mitnehmen) {
      // W21: Prüfungs-Einträge im Kalender bestimmt die Prüfungstafel – dort den Fahrlehrer ändern, der Server zieht den Kalender nach
      const spiegel = kuenftig.filter((t) => typeof pruefungZuSpiegel === "function" && pruefungZuSpiegel(t));
      const normal = kuenftig.filter((t) => !spiegel.includes(t));
      if (normal.length) {
        const res = await supa.from("kalender_termine").update({ fahrlehrer_id: neuerLehrer, aktualisiert_am: new Date().toISOString() }).in("id", normal.map((t) => t.id)).select("id");
        if (res.error) toast("Termine nicht übertragen: " + dbFehlerText(res.error), true);
        else normal.forEach((t) => { t.fahrlehrer_id = neuerLehrer; });
      }
      for (const t of spiegel) {
        const p = pruefungZuSpiegel(t);
        if (p && p.status === "geplant" && neuerLehrer) { const z = await speicherePruefung(p.id, { fahrlehrer_id: neuerLehrer }); if (z) t.fahrlehrer_id = neuerLehrer; }
      }
    }
  }
  if (!(await speichereSchueler(x.id, { fahrlehrer_id: neuerLehrer }, neuerLehrer ? `${x.name} ist jetzt bei ${lehrerName(neuerLehrer)}` : `${x.name} ist jetzt ohne Fahrlehrer`))) return;
  const v = await supa.from("schueler_verschiebungen").insert({ schueler_id: x.id, von_fahrlehrer_id: alter, zu_fahrlehrer_id: neuerLehrer, verschoben_von: S.user.id, fahrschule_id: S.fsId });
  if (v.error) { console.warn("Verschiebung nicht protokolliert:", v.error.message); toast("Der Hinweis an die Fahrlehrer zur Übergabe ging nicht raus: " + dbFehlerText(v.error), true); }
}

/* ---------- Kalender: Tag, Woche, Monat, Jahr ---------- */
let K_START = 7 * 60, K_ENDE = 21 * 60; const K_PX = 1.15; // Pixel pro Minute
// Normal 07–21 Uhr; liegt ein Termin davor oder danach, wird der Bereich erweitert (nichts darf unsichtbar bleiben)
function kBereichSetzen(termine) {
  let a = 7 * 60, e = 21 * 60;
  for (const t of termine) {
    if (!t.von || !t.bis) continue;
    a = Math.min(a, Math.floor(KR.hm2min(t.von) / 60) * 60);
    e = Math.max(e, Math.ceil(KR.hm2min(t.bis) / 60) * 60);
  }
  K_START = a; K_ENDE = Math.min(e, 24 * 60);
}
const K_FARBEN = { fahrstunde: "#6a6a74", nacht: "#5a7da8", sonder: "#5a7da8", pruefung: "#c9a227", theorie: "#9b7dc4", schalt: "#c4607d", block: "#88939a", vortest: "#d68a3e", simulator: "#3ea6a0", beratung: "#7a8fd6", mpu: "#a0705a", ersthilfe: "#d65a5a" };
const K_ANSICHTEN = [["tag", "Tag"], ["woche", "Woche"], ["monat", "Monat"], ["jahr", "Jahr"]];
const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const WOCHENTAGE_KURZ = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
function kAnsicht() { const a = fristenParam("ansicht"); return K_ANSICHTEN.some(([id]) => id === a) ? a : "tag"; }
function kTag() { const t = fristenParam("tag"); return /^\d{4}-\d\d-\d\d$/.test(t) && KR.dateISO(KR.parseISO(t)) === t ? t : KR.todayISO(); }
// W42: Solange das Filter-Blatt offen ist, gelten seine Werte (kEntwurf) vor der Adresse. Beim Schließen kommen sie in die Adresse
// (ein Schritt, ohne Seitenwechsel). So bleibt der Verlaufseintrag des Blatts sauber und die Zurück-Taste schließt nur das Blatt.
let kEntwurf = null;
function kParam(name) { return kEntwurf && Object.prototype.hasOwnProperty.call(kEntwurf, name) ? kEntwurf[name] : fristenParam(name); }
function kGewaehlteLehrer() { return (kParam("lehrer") || "").split(",").filter(Boolean); }
// P1.4a (W25): Überschneidungs-Warnung mit dem gemeinsamen Prüf-Baustein KR.terminKonflikte (kompass-rechnen.js, auch in der App).
// Nur ein Hinweis („Abbrechen“ ist der Hauptknopf), nichts wird gesperrt. Fahrzeug über den Namen (Groß/Klein, Leerzeichen egal).
function kfForm(t) {
  return { id: t.id, datum: t.datum, von: t.von, bis: t.bis, art: t.art, status: (t.payload && t.payload.status) || t.status || "geplant",
    fahrlehrer: t.fahrlehrer_id || null, schueler: t.schueler_id || "", fahrzeug: terminAutoName(t), geloescht: !!t.geloescht }; // W44: Auto über die Verbindung, sonst Text
}
// Ältere kompass-rechnen.js aus einem Zwischenspeicher (ohne den Baustein): keine Rückfrage, kein Zeichen, volle Breite
function kfDa() { return typeof KR !== "undefined" && !!KR.terminKonflikte && !!KR.konfliktIds && !!KR.spaltenLayout; }
function kfFinde(neue) {
  if (!kfDa()) return [];
  const alle = S.termine.map(kfForm), out = [], schon = new Set();
  for (const n of [].concat(neue || [])) {
    if (!n || n.art === "block") continue;
    for (const k of KR.terminKonflikte(kfForm(n), alle)) { if (schon.has(k.t.id)) continue; schon.add(k.t.id); out.push(k); }
  }
  return out;
}
function kfName(t) {
  const n = schuelerName(t.schueler) || (t.art === "block" ? "Blockiert" : ARTEN[t.art] || "");
  return n + (t.fahrlehrer ? " bei " + lehrerName(t.fahrlehrer) : "");
}
// true = speichern. Mehrere Tage (Serie): mit Datum.
function kfFrage(konflikte) {
  if (!konflikte || !konflikte.length) return Promise.resolve(true);
  const mitDatum = new Set(konflikte.map((k) => k.t.datum)).size > 1;
  return bestaetige("⇄ Überschneidung", "Zur gleichen Zeit ist schon etwas eingetragen:\n" + KR.konfliktText(konflikte, kfName, mitDatum) + "\n\nTrotzdem speichern?", "Trotzdem speichern", "Abbrechen", true);
}
// Ids aller Termine eines Tages mit Überschneidung (Warnzeichen im Kalender); gilt für einen Zeichenvorgang
let kfTagCache = null;
function kfIdsAmTag(datum) {
  if (!kfTagCache) { kfTagCache = new Map(); setTimeout(() => { kfTagCache = null; }, 0); }
  if (!kfDa()) return new Set();
  if (!kfTagCache.has(datum)) kfTagCache.set(datum, KR.konfliktIds(S.termine.filter((t) => t.datum === datum).map(kfForm)));
  return kfTagCache.get(datum);
}
// P1.4b (W25): überlappende Termine in einer Kalenderspalte nebeneinander (Blocktage bleiben volle Breite)
function kSpaltenBloecke(eigene) {
  const lay = !kfDa() ? new Map() : KR.spaltenLayout(eigene.filter((t) => t.art !== "block"));
  return eigene.map((t) => kTerminBlock(t, lay.get(t.id))).join("");
}
// Was ein Block zeigt, gleich für PC und Handy: Name, Zahlung ausstehend, Überschneidung
function kTerminInfo(t) {
  return { name: schuelerName(t.schueler_id) || t.interessent_name || (t.payload && t.payload.note) || ARTEN[t.art] || "",
    gesperrt: t.schueler_id && bueroGesperrt(S.schueler.find((x) => x.id === t.schueler_id)),
    kf: t.art !== "block" && kfIdsAmTag(t.datum).has(t.id) };
}
function kTerminBlock(t, sp) {
  const a = Math.max(KR.hm2min(t.von), K_START), b = Math.min(KR.hm2min(t.bis), K_ENDE);
  if (b <= a) return "";
  const { name: sn, gesperrt, kf } = kTerminInfo(t);
  const spStil = sp && sp.spalten > 1 ? `left:calc(${(sp.spalte * 100 / sp.spalten).toFixed(3)}% + 2px);right:auto;width:calc(${(100 / sp.spalten).toFixed(3)}% - 4px);` : "";
  return `<button type="button" class="k-termin${t.art === "block" ? " block" : ""}${gesperrt ? " gesperrt" : ""}${kf ? " kf-ueber" : ""}${spStil ? " k-schmal" : ""}" data-termin="${esc(t.id)}"${gesperrt ? ' title="Zahlung ausstehend" data-zahlung-hinweis' : kf ? ' title="Überschneidung: gleicher Fahrlehrer, Schüler oder Fahrzeug zur gleichen Zeit"' : ""} style="top:${(a - K_START) * K_PX}px;height:${Math.max((b - a) * K_PX - 2, 22)}px;${spStil}--farbe:${K_FARBEN[t.art] || "#6a6a74"}">
        ${kf && spStil ? '<span class="kf-zeichen kf-ecke" aria-label="Überschneidung">⇄</span>' : ""}<span class="k-zeit">${kf && !spStil ? '<span class="kf-zeichen" aria-label="Überschneidung">⇄</span>' : ""}${esc(t.von)}${spStil ? "" : "–" + esc(t.bis)}</span><span class="k-name">${esc(sn)}</span>${gesperrt ? `<span class="k-fz k-zahlung">Zahlung ausstehend</span>` : ""}${terminAutoName(t) ? `<span class="k-fz">${esc(terminAutoName(t))}</span>` : ""}</button>`;
}
function kStundenAchse() {
  const stunden = [];
  for (let m = K_START; m < K_ENDE; m += 60) stunden.push(`<div class="k-stunde" style="top:${(m - K_START) * K_PX}px">${KR.pad2(m / 60)}:00</div>`);
  return `<div class="k-achse" style="height:${(K_ENDE - K_START) * K_PX}px">${stunden.join("")}</div>`;
}
// Anzahl Termine und Unterrichtseinheiten je Tag für die gewählten Fahrlehrer (für Monat und Jahr)
function kTageSummen(von, bis, lehrerIds) {
  const m = {};
  const ids = new Set(lehrerIds);
  for (const t of S.termine) {
    if (t.datum < von || t.datum > bis || t.art === "block" || !ids.has(t.fahrlehrer_id) || !kArtSichtbar(t)) continue;
    const e = (m[t.datum] = m[t.datum] || { n: 0, ue: 0 });
    e.n++;
    if (t.von && t.bis && !nurBueroArt(t.art)) e.ue += Math.max(KR.hm2min(t.bis) - KR.hm2min(t.von), 0) / 45; // W28: Büro-Termine sind keine UE
  }
  return m;
}
// Stufe 0–4 nach Auslastung des Tages (12 UE je Fahrlehrer und Tag)
function kHitze(e, anzahlLehrer) {
  if (!e || !e.n) return 0;
  const r = e.ue / (12 * Math.max(anzahlLehrer, 1));
  return r < 0.34 ? 1 : (r < 0.67 ? 2 : (r < 0.95 ? 3 : 4));
}
function kSuchErgebnis() {
  const q = (fristenParam("ksuche") || "").trim().toLowerCase();
  if (!q) return "";
  const heute = KR.todayISO();
  const alleTreffer = aktiveSchueler().filter((x) => (x.name || "").toLowerCase().includes(q));
  const treffer = alleTreffer.slice(0, 8);
  if (!treffer.length) return `<div class="k-suche-erg"><p class="leer">Kein Schüler mit „${esc(fristenParam("ksuche"))}“ gefunden.</p></div>`;
  const zeilen = treffer.map((x) => {
    const eigene = S.termine.filter((t) => t.schueler_id === x.id && t.art !== "block").sort((a, b) => (a.datum + (a.von || "")).localeCompare(b.datum + (b.von || "")));
    const kommend = eigene.filter((t) => t.datum >= heute).slice(0, 4), davor = eigene.filter((t) => t.datum < heute).slice(-1);
    const knopf = (t) => `<button type="button" class="knopf klein" data-ksprung="${esc(t.datum)}">${esc(datumDE(t.datum))} ${esc(t.von || "")}</button>`;
    return `<li><b>${esc(x.name)}</b> <span class="leise klein">${esc(lehrerName(x.fahrlehrer_id))}</span>
      <div class="k-sprung">${davor.length ? `<span class="leise klein">zuletzt</span> ${davor.map(knopf).join("")}` : ""} ${kommend.length ? `<span class="leise klein">als Nächstes</span> ${kommend.map(knopf).join("")}` : '<span class="leise klein">keine künftigen Termine</span>'}</div></li>`;
  }).join("");
  return `<div class="k-suche-erg"><ul>${zeilen}</ul>${alleTreffer.length > 8 ? `<p class="leise klein">${alleTreffer.length - 8} weitere Treffer: bitte genauer suchen.</p>` : ""}</div>`;
}
function kopfKalender(ansicht, tag, titel, schritt) {
  const tabs = K_ANSICHTEN.map(([id, n]) => `<a class="tab" href="${linkMit("kalender", { ansicht: id === "tag" ? "" : id })}"${id === ansicht ? ' aria-current="page"' : ""}>${n}</a>`).join("");
  // W42 (Ordnung im Büro, Schritt 1): oben eine Kopfzeile (Ansicht, Blättern, Datum, Titel), darunter genau eine Filterzeile
  return `<div class="k-kopfzeile">
      <div class="tabs k-ansichten">${tabs}</div>
      <div class="k-blaettern nicht-drucken"><button class="knopf" data-ktag="${schritt(-1)}" type="button" aria-label="Zurück">←</button>
        <button class="knopf" data-ktag="${KR.todayISO()}" type="button">Heute</button>
        <button class="knopf" data-ktag="${schritt(1)}" type="button" aria-label="Weiter">→</button>
        <input type="date" class="suche k-datum" id="kDatum" value="${esc(tag)}" aria-label="Zu Datum springen" title="Zu Datum springen">
        <button type="button" class="knopf" id="kMehr" aria-haspopup="menu" aria-expanded="false" aria-label="Mehr: mehrere Termine absagen" title="Mehr">⋯</button></div>
      <h2 class="k-titel">${esc(titel)}</h2>
    </div>
    ${kFilterZeile(ansicht)}
    ${kArtAktiv().includes(K_ART_KEINE) ? '<p class="leer k-alle-aus">Alle Terminarten sind ausgeblendet. Unter „Filter“ wieder auswählen.</p>' : ""}
    ${kAutoWahl().length && !S.fahrzeuge.some((f) => f.aktiv !== false && kAutoWahl().includes(f.id)) && S.fahrzeuge.some((f) => f.aktiv !== false) ? '<p class="leer k-alle-aus">Kein Auto gewählt: Es werden keine Termine gezeigt. Unter „Filter“ wieder auswählen.</p>' : ""}
    ${kSuchErgebnis()}`;
}
const K_HINWEIS_ANLEGEN = `<p class="leise klein k-hinweis">In eine freie Stelle klicken, um einen Termin anzulegen. Auf einen Termin klicken, um ihn zu verschieben oder abzusagen.</p>`;
// Am Handy steht im Spaltenkopf nur der Vorname (ohne „Fahrlehrer“/„Fahrlehrerin“ davor)
function kVorname(l) {
  const n = String(l.name || l.email || "").replace(/^Fahrlehrer(in)?\s+/i, "").trim();
  return n.split(/\s+/)[0] || n;
}
// W28 Teil 3: Terminarten im Büro-Kalender ein-/ausblenden. Mehrfachauswahl, wirkt sofort, ändert keine Termine.
// Nichts gewählt = alle Arten. Gemerkt je PC (localStorage; ohne Speicher gilt „alle“).
const K_ART_SPEICHER = "buero-kalender-arten";
// W42: „Keinen“ im Filter-Blatt = keine Art zeigen. Gespeichert als ["-keine-"] (alte Werte bleiben gültig; ältere Stände lesen es als „alle“).
const K_ART_KEINE = "-keine-";
const kArtGueltig = (x) => typeof x === "string" && (ARTEN[x] || x === K_ART_KEINE);
function kArtWahl() {
  try { const a = JSON.parse(localStorage.getItem(K_ART_SPEICHER) || "[]"); return Array.isArray(a) ? a.filter(kArtGueltig) : []; } catch (e) { return []; }
}
function kArtWahlSetzen(liste) { try { if (liste.length) localStorage.setItem(K_ART_SPEICHER, JSON.stringify(liste)); else localStorage.removeItem(K_ART_SPEICHER); } catch (e) { /* ohne Speicher: gilt nur bis zum Neuzeichnen */ } kArtWahlFluechtig = liste; }
let kArtWahlFluechtig = null; // falls localStorage gesperrt ist: Auswahl bis zum Neuladen der Seite
function kArtAktiv() { const g = kArtWahl(); return g.length ? g : (kArtWahlFluechtig || []).filter(kArtGueltig); }
// W34: Auto-Filter. In der Adresse als „auto=<id>,<id>“ (wie „lehrer“); nichts = alle Autos; „keiner“ = kein Auto.
// W44 (Fuhrpark Phase 0): Auto eines Termins – zuerst die feste Verbindung (fahrzeug_id), sonst der Text im Termin.
function fzAlle() { return S.fahrzeuge.concat(S.fahrzeugeWeg || []); }
// Spalte fahrzeug_id vorhanden? Nur „ja“, wenn ein geladener Termin sie zeigt: Bei leerem Kalender wird sie nicht mitgeschickt
// (die Datenbank trägt die Verbindung dann selbst aus dem Namen ein); so scheitert auf einer alten Datenbank kein Speichern.
function fzSpalteDa() { return S.termine.some((x) => x && "fahrzeug_id" in x); }
function terminAuto(t) { return KR.terminAuto ? KR.terminAuto(t, fzAlle()) : null; }
function terminAutoName(t) { return KR.terminAutoName ? KR.terminAutoName(t, fzAlle()) : String((t && t.fahrzeug) || "").trim(); }
function kAutoWahl() { return (kParam("auto") || "").split(",").filter(Boolean); }
function kAutoName(f) { return String(f.name || f.bezeichnung || "").trim(); }
function kAutoSichtbar(t) {
  const w = kAutoWahl();
  if (!w.length) return true;
  const norm = (n) => (KR.fahrzeugNorm ? KR.fahrzeugNorm(n) : String(n == null ? "" : n).trim().toLowerCase().replace(/\s+/g, " "));
  const f = terminAuto(t);
  if (f) return w.includes(f.id);
  const namen = S.fahrzeuge.filter((x) => w.includes(x.id)).map((x) => norm(kAutoName(x))); // z. B. zwei Autos mit gleichem Namen
  return !!t.fahrzeug && namen.includes(norm(t.fahrzeug));
}
function kArtSichtbar(t) { const w = kArtAktiv(); return (!w.length || w.includes(t.art)) && kAutoSichtbar(t); }
// W42: Fahrlehrer, den die Woche zeigt (gewählt, sonst der erste gewählte, sonst der erste aktive)
function kWocheLehrer() {
  const aktive = S.lehrer.filter((l) => l.aktiv !== false);
  const wahl = kParam("wl") || kGewaehlteLehrer()[0] || (aktive[0] || {}).id;
  return aktive.find((x) => x.id === wahl) || aktive[0] || null;
}
/* ---------- W42: Filterzeile und Filter-Blatt des Kalenders (Baustein filterleiste.js) ----------
   Gleiche Werte wie vorher: lehrer/auto/wl in der Adresse, Terminarten in localStorage. */
function kFilterStand(ansicht) {
  const aktive = S.lehrer.filter((l) => l.aktiv !== false);
  const autos = S.fahrzeuge.filter((f) => f.aktiv !== false);
  const marken = [], beschr = [];
  let anzahl = 0;
  const lName = (l) => l.name || l.email || "";
  if (ansicht === "woche") {
    const l = kWocheLehrer(), wl = kParam("wl");
    const gesetzt = !!(wl && l && l.id === wl);
    if (l) { marken.push({ id: "wl", text: "Fahrlehrer: " + lName(l), wegbar: gesetzt }); beschr.push(lName(l)); }
    if (gesetzt) anzahl++;
  } else {
    const g = kGewaehlteLehrer();
    if (g.length) {
      const ids = aktive.filter((l) => g.includes(l.id));
      marken.push({ id: "lehrer", text: !ids.length ? "Fahrlehrer: keiner" : ids.length === 1 ? "Fahrlehrer: " + lName(ids[0]) : `Fahrlehrer: ${ids.length} von ${aktive.length}` });
      beschr.push("Fahrlehrer: " + (ids.map(lName).join(", ") || "keiner"));
      anzahl++;
    }
  }
  const aw = kAutoWahl();
  if (aw.length && autos.length) {
    const ids = autos.filter((f) => aw.includes(f.id));
    marken.push({ id: "auto", text: !ids.length ? "Auto: keins" : ids.length === 1 ? "Auto: " + kAutoName(ids[0]) : `Autos: ${ids.length} von ${autos.length}` });
    beschr.push("Autos: " + (ids.map(kAutoName).join(", ") || "keins"));
    anzahl++;
  }
  const art = kArtAktiv();
  if (art.length) {
    const ks = art.filter((k) => ARTEN[k]), alle = Object.keys(ARTEN).length;
    marken.push({ id: "arten", text: !ks.length ? "Terminart: keine" : ks.length === 1 ? "Terminart: " + ARTEN[ks[0]] : `Terminarten: ${ks.length} von ${alle}` });
    beschr.push("Terminarten: " + (ks.map((k) => ARTEN[k]).join(", ") || "keine"));
    anzahl++;
  }
  return { marken, anzahl, beschr };
}
function kFilterZeile(ansicht) {
  const st = kFilterStand(ansicht);
  const suche = `<input type="search" class="suche" id="kSuche" placeholder="Schüler suchen" value="${esc(fristenParam("ksuche"))}" aria-label="Schüler im Kalender suchen">`;
  return window.Filterleiste ? Filterleiste.zeileHTML({ knopfId: "kFilterKnopf", anzahl: st.anzahl, marken: st.marken, vorne: suche, zuruecksetzen: st.anzahl > 0 })
    : `<div class="filterzeile">${suche}</div>`;
}
function kFilterAbschnitte() {
  const ansicht = kAnsicht();
  const aktive = S.lehrer.filter((l) => l.aktiv !== false);
  const autos = S.fahrzeuge.filter((f) => f.aktiv !== false);
  const ab = [];
  const lehrerEintraege = aktive.map((l) => ({ wert: l.id, text: l.name || l.email }));
  if (ansicht === "woche") {
    const l = kWocheLehrer();
    ab.push({ id: "wl", titel: "Fahrlehrer", mehrfach: false, hinweis: "Die Woche zeigt einen Fahrlehrer.", eintraege: lehrerEintraege, gewaehlt: l ? [l.id] : [] });
  } else {
    const g = kGewaehlteLehrer();
    ab.push({ id: "lehrer", titel: "Fahrlehrer", eintraege: lehrerEintraege, gewaehlt: aktive.filter((l) => !g.length || g.includes(l.id)).map((l) => l.id) });
  }
  if (autos.length) {
    const w = kAutoWahl();
    ab.push({ id: "auto", titel: "Autos", eintraege: autos.map((f) => ({ wert: f.id, text: kAutoName(f) })), gewaehlt: autos.filter((f) => !w.length || w.includes(f.id)).map((f) => f.id) });
  }
  const art = kArtAktiv();
  ab.push({ id: "arten", titel: "Terminarten", eintraege: Object.entries(ARTEN).map(([k, n]) => ({ wert: k, text: n, farbe: K_FARBEN[k] || "#6a6a74", zusatz: nurBueroArt(k) ? "(nur Büro)" : "" })),
    gewaehlt: Object.keys(ARTEN).filter((k) => !art.length || art.includes(k)) });
  return ab;
}
// Eine Änderung im Blatt: sofort zeigen (Arten sofort gemerkt wie bisher, Adress-Werte erst beim Schließen in die Adresse)
function kFilterAenderung(id, werte, a) {
  const n = a.eintraege.length;
  if (id === "arten") kArtWahlSetzen(werte.length === n ? [] : (werte.length ? werte : [K_ART_KEINE]));
  else if (id === "wl") { kEntwurf = kEntwurf || {}; kEntwurf.wl = werte[0] || ""; }
  else { kEntwurf = kEntwurf || {}; kEntwurf[id] = werte.length === n ? "" : (werte.join(",") || "keiner"); }
  zeichne();
}
let kSucheTimer = null;
function kFilterOeffnen() {
  if (!window.Filterleiste) return;
  // Noch nicht übernommene Schülersuche jetzt übernehmen (sonst ersetzt sie später den Verlaufseintrag des Blatts)
  if (kSucheTimer) { clearTimeout(kSucheTimer); kSucheTimer = null; const su = $("kSuche"); if (su) setzeFilter("kalender", { ksuche: su.value.trim() }); }
  kEntwurf = {};
  const hashBeimOeffnen = location.hash;
  Filterleiste.oeffnen({
    titel: "Filter",
    abschnitte: kFilterAbschnitte,
    aenderung: kFilterAenderung,
    zuruecksetzen: () => { kEntwurf = { lehrer: "", auto: "", wl: "" }; kArtWahlSetzen([]); zeichne(); },
    fokus: () => $("kFilterKnopf"),
    zu: (grund) => {
      const e = kEntwurf; kEntwurf = null;
      // Von außen geschlossen und die Adresse hat sich inzwischen geändert (Link, Seitenwechsel): die neue Adresse gilt
      const verwerfen = grund === "fremd" && location.hash !== hashBeimOeffnen;
      if (!verwerfen && e && Object.keys(e).length && aktuellerBereich().id === "kalender") setzeFilter("kalender", e); else zeichne();
    },
  });
}
function kFilterWeg(id) {
  if (id === "arten") { kArtWahlSetzen([]); zeichne(); }
  else setzeFilter("kalender", { [id]: "" });
  const k = $("kFilterKnopf"); if (k) k.focus();
}
function kFilterZuruecksetzen() {
  kArtWahlSetzen([]);
  setzeFilter("kalender", { lehrer: "", auto: "", wl: "" });
  const k = $("kFilterKnopf"); if (k) k.focus();
}
// W28 Teil 4: Link je Termin (nur Büro, nur nach Anmeldung: der Link enthält nur die Nummer des Termins, keine Namen)
const K_LINK_RE = /^#termin=([A-Za-z0-9_-]{1,80})$/;
let kLinkOffen = null;
try { const m0 = location.hash.match(K_LINK_RE); if (m0) sessionStorage.setItem("buero-termin-link", m0[1]); } catch (e) { const m0 = location.hash.match(K_LINK_RE); if (m0) kLinkOffen = m0[1]; }
function kTerminLink(id) { return location.origin + location.pathname + "#termin=" + encodeURIComponent(id); }
async function kLinkKopieren(id) {
  const url = kTerminLink(id);
  try { await navigator.clipboard.writeText(url); toast("Link kopiert. Er öffnet den Termin nur nach Anmeldung im Büro."); }
  catch (e) { window.prompt("Link zum Termin (kopieren mit Strg+C):", url); }
}
function kLinkVormerken() {
  const m = location.hash.match(K_LINK_RE);
  if (!m) return false;
  try { sessionStorage.setItem("buero-termin-link", m[1]); } catch (e) { kLinkOffen = m[1]; }
  return true;
}
let kLinkLaeuft = false;
async function kLinkEinloesen() {
  let id = kLinkOffen;
  try { id = sessionStorage.getItem("buero-termin-link") || id; } catch (e) { /* egal */ }
  if (!id || kLinkLaeuft) return;
  // erst, wenn die Daten da sind und keine PIN-Abfrage davor steht
  if (!S.geladenAm || !S.fsId || ($("wer") && !$("wer").hidden)) { setTimeout(kLinkEinloesen, 500); return; }
  kLinkLaeuft = true;
  try { sessionStorage.removeItem("buero-termin-link"); } catch (e) { /* egal */ }
  kLinkOffen = null;
  try {
    let t = S.termine.find((x) => x.id === id && !x.geloescht);
    let alt = false;
    if (!t) { // älter als die geladenen Tage? Einmal nachfragen (die Datenbank zeigt nur Termine der eigenen Fahrschule)
      const r = await supa.from("kalender_termine").select("id,datum,von,fahrlehrer_id,art,geloescht").eq("id", id).eq("fahrschule_id", S.fsId).maybeSingle();
      if (r.error) { // Netz weg o. Ä.: nicht „gibt es nicht mehr“ sagen, Link für den nächsten Versuch behalten
        try { sessionStorage.setItem("buero-termin-link", id); } catch (e) { kLinkOffen = id; }
        toast("Termin konnte gerade nicht geladen werden. Bitte gleich noch einmal „Neu laden“ drücken.", true);
        return;
      }
      if (r.data && !r.data.geloescht) { t = r.data; alt = true; }
    }
    if (!t) { try { history.replaceState(history.state, "", "#kalender"); } catch (e) {} zeichne(); bestaetige("Termin nicht gefunden", "Termin gibt es nicht mehr. Er wurde abgesagt oder gelöscht, oder er gehört zu einer anderen Fahrschule.", "OK"); return; }
    location.replace("#kalender?" + new URLSearchParams({ tag: t.datum }).toString()); // Tagesansicht, alle Fahrlehrer
    setTimeout(() => {
      if (alt) { bestaetige("Termin liegt weiter zurück", `Der Termin vom ${datumDE(t.datum)} liegt vor den Tagen, die das Büro lädt. Hier ist der Tag, öffnen lässt er sich hier nicht. Gefahrene Stunden stehen im Ausbildungsnachweis des Schülers.`, "OK"); return; }
      if (!kArtSichtbar(t)) toast(`Hinweis: „${ARTEN[t.art] || t.art}“ ist im Filter ausgeblendet. Der Termin ist trotzdem geöffnet.`);
      terminDialog(id);
    }, 120);
  } finally { kLinkLaeuft = false; }
}
window.addEventListener("hashchange", () => { if (kLinkVormerken()) kLinkEinloesen(); });
// Auswahl für PC und Handy: gewählte Fahrlehrer, Termine eines Tages, Termine eines Fahrlehrers in einer Woche, Nummer der Woche
function kLehrerListe() {
  const gewaehlt = kGewaehlteLehrer();
  return (gewaehlt.length ? S.lehrer.filter((l) => gewaehlt.includes(l.id)) : S.lehrer).filter((l) => l.aktiv !== false);
}
function kTermineAm(tag) { return S.termine.filter((t) => t.datum === tag && kArtSichtbar(t)); }
function kTermineWoche(l, montag) { const sonntag = KR.addDaysISO(montag, 6); return S.termine.filter((t) => l && t.fahrlehrer_id === l.id && t.datum >= montag && t.datum <= sonntag && kArtSichtbar(t)); }
function kWochenNr(montag) { const d = KR.parseISO(montag); const t = new Date(d.getTime()); t.setDate(t.getDate() + 3); const j = new Date(t.getFullYear(), 0, 4); return 1 + Math.round(((t - j) / 86400000 - 3 + ((j.getDay() + 6) % 7)) / 7); }
function renderKalender() {
  const ansicht = kAnsicht(), tag = kTag();
  if (ansicht === "woche") return kalenderWoche(tag);
  if (ansicht === "monat") return kalenderMonat(tag);
  if (ansicht === "jahr") return kalenderJahr(tag);
  const lehrer = kLehrerListe();
  const termine = kTermineAm(tag);
  kBereichSetzen(termine);
  const hoehe = (K_ENDE - K_START) * K_PX;
  const spalten = lehrer.map((l) => {
    const eigene = termine.filter((t) => t.fahrlehrer_id === l.id && t.von && t.bis);
    return `<div class="k-spalte"><div class="k-kopf"><span class="k-lname" title="${esc(l.name || l.email)}"><span class="k-voll">${esc(l.name || l.email)}</span><span class="k-kurz">${esc(kVorname(l))}</span></span><span class="k-anz">${eigene.filter((t) => t.art !== "block").length} Termine</span></div>
      <div class="k-flaeche" data-lehrer="${esc(l.id)}" data-datum="${esc(tag)}" style="height:${hoehe}px">${kSpaltenBloecke(eigene)}</div></div>`;
  }).join("");
  const wtag = KR.parseISO(tag).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return `<div class="karte">
    ${kopfKalender("tag", tag, wtag, (n) => KR.addDaysISO(tag, n))}
    <div class="kalender">${kStundenAchse()}<div class="k-spalten" style="--spalten:${Math.max(lehrer.length, 1)}">${spalten || '<p class="leer">Kein Fahrlehrer gewählt.</p>'}</div></div>
    ${spalten ? K_HINWEIS_ANLEGEN : ""}
  </div>`;
}
function kalenderWoche(tag) {
  const montag = montagVon(tag), sonntag = KR.addDaysISO(montag, 6);
  const l = kWocheLehrer();
  kBereichSetzen(kTermineWoche(l, montag));
  const hoehe = (K_ENDE - K_START) * K_PX;
  const heute = KR.todayISO();
  const spalten = l ? Array.from({ length: 7 }, (_, i) => {
    const d = KR.addDaysISO(montag, i);
    const eigene = S.termine.filter((t) => t.fahrlehrer_id === l.id && t.datum === d && t.von && t.bis && kArtSichtbar(t));
    return `<div class="k-spalte${d === heute ? " heute" : ""}"><div class="k-kopf"><span class="k-lname">${WOCHENTAGE_KURZ[i]} ${esc(datumDE(d).slice(0, 6))}</span><span class="k-anz">${eigene.filter((t) => t.art !== "block").length} Termine</span></div>
      <div class="k-flaeche" data-lehrer="${esc(l.id)}" data-datum="${esc(d)}" style="height:${hoehe}px">${kSpaltenBloecke(eigene)}</div></div>`;
  }).join("") : "";
  const titel = `Woche ${kWochenNr(montag)}: ${datumDE(montag).slice(0, 6)}–${datumDE(sonntag)}`;
  return `<div class="karte">
    ${kopfKalender("woche", tag, titel, (n) => KR.addDaysISO(tag, 7 * n))}
    <div class="kalender">${kStundenAchse()}<div class="k-spalten" style="--spalten:7">${spalten || '<p class="leer">Kein Fahrlehrer vorhanden.</p>'}</div></div>
    ${K_HINWEIS_ANLEGEN}
  </div>`;
}
function kalenderMonat(tag) {
  const j = KR.parseISO(tag).getFullYear(), m = KR.parseISO(tag).getMonth();
  const erster = KR.dateISO(new Date(j, m, 1)), letzter = KR.dateISO(new Date(j, m + 1, 0));
  const start = montagVon(erster), ende = KR.addDaysISO(montagVon(letzter), 6);
  const lehrer = kLehrerListe();
  const summen = kTageSummen(start, ende, lehrer.map((l) => l.id));
  const heute = KR.todayISO();
  const zellen = [];
  for (let d = start; d <= ende; d = KR.addDaysISO(d, 1)) {
    const e = summen[d], h = kHitze(e, lehrer.length);
    const wt = (KR.parseISO(d).getDay() + 6) % 7;
    zellen.push(`<button type="button" class="m-tag h${h}${d.slice(0, 7) !== erster.slice(0, 7) ? " fremd" : ""}${d === heute ? " heute" : ""}${wt >= 5 ? " we" : ""}" data-ksprung="${esc(d)}" aria-label="${esc(datumDE(d))}: ${e ? e.n : 0} Termine">
      <span class="m-nr">${Number(d.slice(8))}</span>${e ? `<span class="m-anz">${e.n} Termine</span><span class="m-ue">${Math.round(e.ue * 10) / 10} UE</span>` : ""}</button>`);
  }
  return `<div class="karte">
    ${kopfKalender("monat", tag, `${MONATE[m]} ${j}`, (n) => KR.addMonthsISO(tag, n))}
    <div class="monat"><div class="m-kopf">${WOCHENTAGE_KURZ.map((w) => `<span>${w}</span>`).join("")}</div><div class="m-raster">${zellen.join("")}</div></div>
    <p class="leise klein">Farbe = Auslastung des Tages (12 UE je Fahrlehrer). Auf einen Tag klicken, um ihn zu öffnen.</p>
  </div>`;
}
function kalenderJahr(tag) {
  const j = KR.parseISO(tag).getFullYear();
  const lehrer = kLehrerListe();
  const summen = kTageSummen(`${j}-01-01`, `${j}-12-31`, lehrer.map((l) => l.id));
  const heute = KR.todayISO();
  const frueh = S.termine.reduce((a, t) => (t.datum && t.datum < a ? t.datum : a), heute);
  const monate = MONATE.map((name, m) => {
    const erster = KR.dateISO(new Date(j, m, 1)), letzter = KR.dateISO(new Date(j, m + 1, 0));
    const start = montagVon(erster), ende = KR.addDaysISO(montagVon(letzter), 6);
    const zellen = [];
    for (let d = start; d <= ende; d = KR.addDaysISO(d, 1)) {
      if (d.slice(0, 7) !== erster.slice(0, 7)) { zellen.push('<span class="j-leer"></span>'); continue; }
      const e = summen[d];
      zellen.push(`<button type="button" class="j-tag h${kHitze(e, lehrer.length)}${d === heute ? " heute" : ""}" data-ksprung="${esc(d)}" title="${esc(datumDE(d))}: ${e ? e.n : 0} Termine" aria-label="${esc(datumDE(d))}: ${e ? e.n : 0} Termine">${Number(d.slice(8))}</button>`);
    }
    return `<div class="j-monat"><a class="j-titel" href="${linkMit("kalender", { ansicht: "monat", tag: erster })}">${name}</a><div class="j-kopf">${WOCHENTAGE_KURZ.map((w) => `<span>${w.slice(0, 1)}</span>`).join("")}</div><div class="j-raster">${zellen.join("")}</div></div>`;
  }).join("");
  return `<div class="karte">
    ${kopfKalender("jahr", tag, String(j), (n) => KR.addMonthsISO(tag, 12 * n))}
    <div class="jahr">${monate}</div>
    <p class="leise klein">Farbe = Auslastung des Tages. Auf einen Tag klicken, um ihn zu öffnen; auf einen Monat klicken, um ihn groß zu sehen. Termine sind ab dem ${esc(datumDE(frueh))} geladen.</p>
  </div>`;
}
function bindeKalender(ziel) {
  if (typeof pkZeigen === "function") pkZeigen(ziel); // K7: Papierkorb der Fahrschule (buero-nachweis.js)
  ziel.querySelectorAll("[data-ktag]").forEach((b) => b.addEventListener("click", () => setzeFilter("kalender", { tag: b.dataset.ktag }, true)));
  ziel.querySelectorAll("[data-ksprung]").forEach((b) => b.addEventListener("click", () => { location.hash = linkMit("kalender", { ansicht: "", tag: b.dataset.ksprung }); }));
  ziel.querySelector("#kDatum").addEventListener("change", (e) => e.target.value && setzeFilter("kalender", { tag: e.target.value }));
  const su = ziel.querySelector("#kSuche");
  su.addEventListener("input", () => {
    clearTimeout(kSucheTimer);
    kSucheTimer = setTimeout(() => { kSucheTimer = null; setzeFilter("kalender", { ksuche: su.value.trim() }); const n = $("kSuche"); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250);
  });
  // W42: Filterzeile (Knopf „Filter“, Marken mit ✕, Zurücksetzen); das Blatt selbst liegt außerhalb der Ansicht und bleibt beim Neuzeichnen offen
  if (window.Filterleiste) Filterleiste.zeileBinden(ziel.querySelector("[data-fl-zeile]"), { oeffnen: kFilterOeffnen, weg: kFilterWeg, zuruecksetzen: kFilterZuruecksetzen });
  ziel.querySelectorAll("[data-termin]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); terminDialog(b.dataset.termin); }));
  ziel.querySelectorAll(".k-flaeche").forEach((f) => f.addEventListener("click", (e) => {
    if (e.target === f) kFreieStelle(f, e.clientY, K_PX);
  }));
}
// Tipp in eine freie Stelle: neuer Termin mit Fahrlehrer, Tag und Uhrzeit der Stelle (px = Pixel pro Minute)
function kFreieStelle(f, clientY, px) {
  const y = clientY - f.getBoundingClientRect().top;
  const min = Math.round((K_START + y / px) / 15) * 15;
  terminDialog(null, { fahrlehrer_id: f.dataset.lehrer, datum: f.dataset.datum || kTag(), von: KR.pad2(Math.floor(min / 60)) + ":" + KR.pad2(min % 60) });
}
// K8: Wäre das ein neuer künftiger Termin (neu, anderer Schüler, anderes Datum) für einen gesperrten Schüler? Wie die Datenbank: nur Fahrstunde, Sonder, Nacht, Schalt, Prüfung
function umschreiberSchueler(sid) { const x = sid && S.schueler.find((y) => y.id === sid); return !!(x && istUmschreiber(x)); }
// W22: Sonderfahrten sind im Büro „Sonderfahrt“ und „Nachtfahrt“. Gesperrt für Umschreiber, außer es ist schon dieselbe
// Sonderfahrt desselben Schülers (bestehender Termin bleibt bearbeitbar; ein Schülertausch zählt als neu).
const SF_TERMIN_ARTEN = ["sonder", "nacht"];
const AUSFALL_STATUS = ["nicht erschienen", "abgebrochen"];
function umschreiberSfGesperrt(t, art, sid) {
  if (!SF_TERMIN_ARTEN.includes(art) || !umschreiberSchueler(sid)) return false;
  return !(t && t.id && SF_TERMIN_ARTEN.includes(t.art) && t.schueler_id === sid); // nur ein schon gespeicherter Termin
}
function neuerTerminGesperrt(t, id, d) {
  if (!d.schueler_id || !["fahrstunde", "sonder", "nacht", "schalt", "pruefung"].includes(d.art) || d.datum < KR.todayISO()) return false;
  if (id && t.schueler_id === d.schueler_id && t.datum === d.datum) return false;
  return bueroGesperrt(S.schueler.find((x) => x.id === d.schueler_id));
}
function zahlHinweisZeigen(dlg, an) { const h = dlg.querySelector("#zahlHinweis"); if (h) { h.textContent = ZAHLUNG_MELDUNG; h.hidden = !an; } }
function plusMinuten(hm, n) { const m = Math.min(KR.hm2min(hm) + n, 23 * 60 + 59); return KR.pad2(Math.floor(m / 60)) + ":" + KR.pad2(m % 60); }
// W16 Teil 3: Hat die Tabelle schueler diese Spalte? (select("*") liefert alle Spalten; ohne geladene Schüler: annehmen, ja)
function schuelerSpalteDa(k) { return !S.schueler.length || S.schueler.some((x) => x && k in x); }
// Hat die Datenbank diese Spalte? (steht in mindestens einem geladenen Termin; select("*") liefert alle Spalten)
function terminSpalteDa(k) { return !S.termine.length || S.termine.some((x) => x && k in x); }
// W21: Kalenderzeile, die der Server aus einer Prüfung spiegelt (Datum, Zeit, Personen und „gelöscht“ bestimmt nur die Prüfung)
function pruefungZuSpiegel(t) {
  if (!t || t.art !== "pruefung") return null;
  const pid = t.payload && t.payload.pruefungstermin_id;
  const p = S.pruefungstermine.find((x) => (pid && x.id === pid) || x.kalender_termin_id === t.id);
  return p || (pid ? { id: pid } : null);
}
function terminDialog(id, vorgabe) {
  const t = id ? S.termine.find((x) => x.id === id) : Object.assign({ art: "fahrstunde" }, vorgabe, { bis: plusMinuten(vorgabe.von, 90) });
  if (!t) return;
  // W44: Die Auswahl nennt Autos der Büro-Liste (Wert „id:…“). Gespeichert wird beides: die Verbindung (fahrzeug_id) und der Name
  // als Text (für alte App-Versionen). Steht im Termin ein Text, den die Liste nicht kennt, bleibt er als eigene Zeile wählbar.
  const fzJetzt = terminAuto(t);
  const fzListe = S.fahrzeuge.filter((f) => kAutoName(f) && (f.status !== "verkauft" || f === fzJetzt)).concat(fzJetzt && !S.fahrzeuge.includes(fzJetzt) ? [fzJetzt] : []);
  const fzNurText = !fzJetzt && String(t.fahrzeug || "").trim() ? String(t.fahrzeug) : "";
  const fzOptionen = fzListe.map((f) => `<option value="id:${esc(f.id)}"${fzJetzt === f ? " selected" : ""}>${esc(kAutoName(f))}${f.aktiv === false ? " (entfernt)" : ""}</option>`).join("")
    + (fzNurText ? `<option value="text" selected>${esc(fzNurText)} (${fzListe.some((f) => KR.fahrzeugNorm(kAutoName(f)) === KR.fahrzeugNorm(fzNurText)) ? "Name gibt es mehrfach, bitte Auto wählen" : "nicht in der Autoliste"})</option>` : "");
  const fzWahl = (wert) => { // → { name, id } wie es gespeichert wird
    if (wert === "text") return { name: fzNurText || null, id: t.fahrzeug_id || null }; // Auto nicht geladen: eine vorhandene Verbindung nicht anfassen
    const f = String(wert || "").startsWith("id:") ? fzListe.find((x) => "id:" + x.id === wert) : null;
    if (!f) return { name: null, id: null };
    return { name: f === fzJetzt && String(t.fahrzeug || "").trim() ? t.fahrzeug : kAutoName(f), id: f.id }; // gleiches Auto: Text im Termin bleibt
  };
  const fzWerte = (w) => Object.assign({ fahrzeug: w.name }, fzSpalteDa() ? { fahrzeug_id: w.id } : {});
  const spiegel = id && pruefungZuSpiegel(t);
  const ausfall = id && t.schueler_id && AUSFALL_STATUS.includes((t.payload || {}).status || t.status) ? (t.payload || {}).status || t.status : "";
  const body = `<div class="formular">
      ${ausfall ? `<p class="voll leise klein" data-ausfall-hinweis>Dieser Termin ist „${esc(ausfall)}“. Trägst du eine neue Zeit ein, entsteht ein neuer Termin. Der alte bleibt stehen.</p>` : ""}
      ${spiegel ? `<p class="voll fl-warnung bald" id="spiegelHinweis">Diese Prüfung bitte unter „Prüfungen“ ändern. Datum, Uhrzeit, Personen und Absagen kommen von dort. <button class="knopf klein" type="button" data-zurtafel>Zur Prüfungstafel</button></p>` : ""}
      <label class="voll">Schüler<select name="schueler_id"><option value="">– ohne Schüler –</option>${schuelerOptionen(t.schueler_id)}</select></label>
      <label>Art<select name="art">${Object.entries(ARTEN).map(([k, v]) => `<option value="${k}"${t.art === k ? " selected" : ""}>${v}</option>`).join("")}</select></label>
      <label>Fahrlehrer<select name="fahrlehrer_id" required>${lehrerAuswahl(t.fahrlehrer_id).map((l) => `<option value="${esc(l.id)}"${l.id === t.fahrlehrer_id ? " selected" : ""}>${esc(l.name || l.email)}</option>`).join("")}</select></label>
      <p class="voll fl-hinweis-nb leise klein" id="nurBueroHinweis" hidden>Nur im Büro: Dieser Termin erscheint nicht in der App des Fahrlehrers und zählt nicht für Lohn, UE oder Statistik. In seiner App wirkt diese Zeit frei.</p>
      <label>Datum<input type="date" name="datum" required value="${esc(t.datum || "")}"></label>
      <label>Fahrzeug<select name="fahrzeug"><option value="">–</option>${fzOptionen}</select></label>
      <label>Von<input type="time" name="von" required value="${esc(t.von || "")}"></label>
      <label>Bis<input type="time" name="bis" required value="${esc(t.bis || "")}"></label>
      <div class="voll raster-zwei" id="beratungFeld" hidden>
        <label>Interessent: Name<input type="text" name="interessent_name" maxlength="80" autocomplete="off" placeholder="Wer hat angefragt?" value="${esc(t.interessent_name || "")}"></label>
        <label>Interessent: Telefon<input type="tel" name="interessent_telefon" maxlength="30" autocomplete="off" placeholder="für den Rückruf" value="${esc(t.interessent_telefon || "")}"></label>
      </div>
      <label class="voll wahl gross-wahl" id="kursBezahltFeld" hidden><input type="checkbox" name="kurs_bezahlt"${t.kurs_bezahlt ? " checked" : ""}> Kurs bezahlt</label>
      <p class="voll fl-warnung bald" id="umSfHinweis" hidden>Umschreiber: keine Sonderfahrten. Bitte eine andere Art wählen.</p>
      <div class="voll raster-zwei" id="ohneAppFeld" hidden>
        <label id="sonderArtFeld">Art der Sonderfahrt<select name="sonderArt"><option value="">– bitte wählen –</option>${SONDER_ARTEN.map(([k, n]) => `<option value="${k}"${(t.payload || {}).sonderArt === k ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        <label id="lkwKlasseFeld">Klasse dieser Stunde<select name="lkwKlasse"></select></label>
        <p class="voll leise klein">Fahrlehrer ohne App: Das Büro trägt hier ein, was die App sonst selbst zählt (Sonderfahrten nach Anlage 4).</p>
      </div>
      ${id && !ausfall && (t.payload || {}).signed ? `<p class="voll fl-warnung bald">Diese Stunde ist vom Schüler unterschrieben. Ändern Sie Datum, Uhrzeit, Art oder Schüler, muss er neu unterschreiben. Korrekturen mit Grund: Schüler öffnen → „Ausbildungsnachweis“.</p>` : ""}
      <p class="voll fl-warnung abgelaufen" id="zahlHinweis" hidden>${ZAHLUNG_MELDUNG}</p>
      ${id && !spiegel ? `<label class="voll wahl"><input type="checkbox" name="absagen"> Termin absagen (löschen)</label>` : ""}
      ${id && !spiegel && typeof maOeffnen === "function" && maAbsagbar(t) && !maGesperrt(t) ? `<p class="voll ma-einstieg"><button type="button" class="knopf gefahr" data-mamit>Weitere Termine mit absagen …</button> <span class="leise klein">Mehrere auf einmal, z. B. bei Krankheit oder Autoausfall</span></p>` : ""}
      ${id && t.art === "theorie" ? anwesenheitTerminHTML(t) : ""}
    </div>
    <p class="leise klein" id="appHinweis">Der Fahrlehrer sieht die Änderung innerhalb einer Minute in seiner App.${id && !ausfall && t.payload && t.payload.onlineBookingId ? " Online gebuchte Termine: Der Schüler bekommt eine E-Mail." : ""}</p>
    ${id ? `<p class="k-link-zeile"><button class="knopf klein" type="button" data-klink>Link kopieren</button> <span class="leise klein">öffnet diesen Termin im Büro (nur nach Anmeldung)</span></p>` : ""}`;
  const amBeimOeffnen = id ? (t.aktualisiert_am || null) : null; // W46: Stand beim Öffnen (Vorbedingung beim Speichern)
  // W46 (Prüfer Büro): Inhalt beim Öffnen – hat eine andere Büro-Aktion nur die Zeit verschoben (Fahrlehrerwechsel, Rückgängig), ist das kein Konflikt
  const W46_SP = ["schueler_id", "art", "fahrlehrer_id", "datum", "von", "bis", "fahrzeug", "fahrzeug_id", "kurs_bezahlt", "interessent_name", "interessent_telefon", "payload", "geloescht"];
  const w46Inhalt = (z) => JSON.stringify(W46_SP.map((k) => (z && z[k] !== undefined ? z[k] : null)));
  const inhaltBeimOeffnen = id ? w46Inhalt(t) : null;
  const tdlg = oeffneDialog(id ? "Termin bearbeiten" : "Termin anlegen", body, async (form) => {
    if (spiegel) { // nur das Fahrzeug gehört dem Kalender; alles andere lässt der Server nicht zu
      const w = fzWahl(form.querySelector("select[name=fahrzeug]").value);
      if ((t.fahrzeug || null) === w.name && (!fzSpalteDa() || (t.fahrzeug_id || null) === w.id)) return true;
      if (w.name && (fzJetzt ? fzJetzt.id : null) !== w.id && !(await kfFrage(kfFinde(Object.assign({}, t, { fahrzeug: w.name, fahrzeug_id: w.id }))))) return false; // W25: Fahrzeug schon belegt?
      const r = await supa.from("kalender_termine").update(Object.assign(fzWerte(w), { aktualisiert_am: new Date().toISOString() })).eq("id", id).select("*");
      if (r.error || !r.data || !r.data.length) { toast("Nicht gespeichert: " + (r.error ? dbFehlerText(r.error) : "keine Berechtigung"), true); return false; }
      Object.assign(t, r.data[0]); toast("Fahrzeug gespeichert"); zeichne(); return true;
    }
    const d = Object.fromEntries(new FormData(form).entries());
    const fzNeu = fzWahl(d.fahrzeug); d.fahrzeug = fzNeu.name || ""; // W44: ab hier ist d.fahrzeug wieder der Name
    if (!d.fahrlehrer_id || !d.datum || !d.von || !d.bis) { toast("Bitte Fahrlehrer, Datum und Uhrzeit eintragen.", true); return false; }
    if (KR.hm2min(d.bis) <= KR.hm2min(d.von)) { toast("„Bis“ muss nach „Von“ liegen.", true); return false; }
    const jetzt = new Date().toISOString();
    if (d.absagen) {
      // K7: ohne Rückfrage (mit Rückgängig). S1: schon begonnen oder unterschrieben → einzeln, mit Frage und Grund, ohne Absage-Mail (buero-nachweis.js)
      if (typeof nwEinzeln === "function" && nwEinzeln(t)) { setTimeout(() => nwLoeschen(t, () => {}), 0); return true; }
      return sageTermineAb([t], "Termin abgesagt");
    }
    // Ausfall verschoben (wie in der App, _ausfallNeu): der alte Termin bleibt „nicht erschienen“/„abgebrochen“ stehen, die neue Zeit wird ein neuer Termin.
    // Ab hier gelten dafür dieselben Prüfungen wie beim Neuanlegen (Zahlung, Stopp, Umschreiber, Überschneidung).
    const altStatus = id ? (t.payload || {}).status || t.status : "", uhr = new Date();
    const alsNeu = !!id && !!t.schueler_id && AUSFALL_STATUS.includes(altStatus) && (d.datum !== t.datum || d.von !== t.von)
      && (d.datum > KR.todayISO() || (d.datum === KR.todayISO() && KR.hm2min(d.bis) > uhr.getHours() * 60 + uhr.getMinutes()));
    // K8: gesperrter Schüler (Zahlung ausstehend): kein neuer künftiger Termin, kein „Trotzdem“ (bestehende Termine bleiben, die Datenbank prüft ebenso)
    if (neuerTerminGesperrt(t, alsNeu ? null : id, d)) { zahlHinweisZeigen(tdlg, true); toast(ZAHLUNG_MELDUNG, true); return false; }
    // W28: Eine gefahrene, unterschriebene oder schon abgerechnete Stunde wird keine Büro-Art (sie verschwände beim Fahrlehrer und aus Lohn/Nachweis)
    if (id && nurBueroArt(d.art) && !nurBueroArt(t.art) && ["fahrstunde", "sonder", "nacht", "schalt", "pruefung", "theorie"].includes(t.art || "fahrstunde")
      && ((t.datum || "") <= KR.todayISO() || (t.payload || {}).signed || t.buero_fc_status === "abgegeben" || (typeof nwIstNachweis === "function" && nwIstNachweis(t)))) {
      toast("Diese Stunde ist schon gefahren oder abgerechnet. Sie kann kein Büro-Termin werden. Bitte einen neuen Termin anlegen.", true); return false;
    }
    // W22: Umschreiber machen keine Sonderfahrten (eine schon eingetragene bleibt bearbeitbar)
    if (umschreiberSfGesperrt(alsNeu ? null : t, d.art, d.schueler_id)) { toast("Umschreiber: keine Sonderfahrten. Bitte eine andere Art wählen.", true); return false; }
    // Stopp-Notiz: Büro vor dem Buchen warnen (wie in der Fahrlehrer-App)
    if ((!id || alsNeu) && d.schueler_id && ["fahrstunde", "sonder", "nacht", "schalt"].includes(d.art)) {
      const sch = S.schueler.find((x) => x.id === d.schueler_id) || {};
      const stopp = offeneNotizen(d.schueler_id).filter((n) => n.art === "stopp");
      if (stopp.length && !(await bestaetige("Achtung bei " + (sch.name || "diesem Schüler"), "Stopp-Notiz: " + stopp.map((n) => n.text).join(" / ") + ". Trotzdem buchen?", "Trotzdem buchen"))) return false;
    }
    // P1.4a (W25): Überschneidung – gleicher Fahrlehrer, Schüler oder Fahrzeug (gemeinsamer Baustein mit der App).
    // Beim Bearbeiten nur fragen, wenn sich Zeit, Tag, Personen oder Fahrzeug ändern (sonst störte eine alte Überschneidung jedes Speichern).
    const geaendert = !id || ["datum", "von", "bis", "fahrlehrer_id", "schueler_id", "fahrzeug", "art"].some((k) => (t[k] || "") !== (d[k] || "")) || (fzJetzt ? fzJetzt.id : null) !== fzNeu.id;
    if (geaendert && !(await kfFrage(kfFinde(Object.assign({}, t, { id: id || null, schueler_id: d.schueler_id || null, art: d.art, fahrlehrer_id: d.fahrlehrer_id, datum: d.datum, von: d.von, bis: d.bis, fahrzeug: d.fahrzeug || null, fahrzeug_id: fzNeu.id }, alsNeu ? { status: "geplant", payload: {} } : {}))))) return false;
    // W16 Teil 2: Urlaub des Fahrlehrers (buero-verwaltung.js) – in der App sind diese Tage blockiert; hier eine Warnung, wenn Tag oder Fahrlehrer neu sind
    // vorsichtig: „Abbrechen“ ist der Hauptknopf (Design-Kritiker: nicht aus Gewohnheit speichern)
    if (typeof vwUrlaubWarnen === "function" && (!id || t.datum !== d.datum || t.fahrlehrer_id !== d.fahrlehrer_id)
      && !(await vwUrlaubWarnen(d.fahrlehrer_id, d.datum))) return false;
    const werte = { schueler_id: d.schueler_id || null, art: d.art, fahrlehrer_id: d.fahrlehrer_id, datum: d.datum, von: d.von, bis: d.bis, fahrzeug: d.fahrzeug || null, aktualisiert_am: jetzt };
    if (fzSpalteDa() && (!id || (t.fahrzeug_id || null) !== fzNeu.id)) werte.fahrzeug_id = fzNeu.id; // W44: Verbindung zum Auto mitschreiben
    // W16 Teil 3: Büro-Spalten wie in der App (kalender_termine.kurs_bezahlt, interessent_name, interessent_telefon), nur bei der passenden Art
    // und nur, wenn die Datenbank die Spalte hat (sie steht in den geladenen Terminen); die App lässt diese Spalten beim Abgleich stehen.
    // Nur, was im Fenster geändert wurde: sonst überschriebe ein altes Fenster einen neueren Wert von einem anderen Gerät.
    const buero = (k, v) => { const alt = typeof v === "boolean" ? !!t[k] : (t[k] == null ? null : t[k]); if (terminSpalteDa(k) && (!id || v !== alt)) werte[k] = v; };
    if (d.art === "ersthilfe") buero("kurs_bezahlt", !!d.kurs_bezahlt);
    if (d.art === "beratung") { buero("interessent_name", (d.interessent_name || "").trim() || null); buero("interessent_telefon", (d.interessent_telefon || "").trim() || null); }
    // Fahrlehrer ohne App: Sonderfahrt-Art und Klasse der Stunde im payload (die App eines Fahrlehrers mit App führt das selbst)
    if (!tdlg.querySelector("#ohneAppFeld").hidden) {
      const zus = {};
      if (!tdlg.querySelector("#sonderArtFeld").hidden) zus.sonderArt = d.sonderArt;
      if (!tdlg.querySelector("#lkwKlasseFeld").hidden) zus.lkwKlasse = d.lkwKlasse;
      const neuester = id ? (S.termine.find((y) => y.id === id) || t) : t; // inzwischen neu geladen? dann dessen payload (Unterschrift, Fahrcheck …)
      werte.payload = Object.assign({}, neuester.payload || {}, zus);
    }
    if (alsNeu) {
      if (fzSpalteDa()) werte.fahrzeug_id = fzNeu.id;
      // vom Ausfall nur die Art der Sonderfahrt (Fahrlehrer ohne App, eben gewählt) und die Lkw-Klasse mitnehmen, nie Status, Vermerk oder Unterschrift
      const pl = {}, wp = werte.payload || {}, klasse = wp.lkwKlasse || (d.schueler_id === t.schueler_id && (t.payload || {}).lkwKlasse);
      if (wp.sonderArt) pl.sonderArt = wp.sonderArt;
      if (klasse) pl.lkwKlasse = klasse;
      werte.payload = pl;
      // Ist es noch derselbe Ausfall? Hat die App ihn inzwischen zurückgesetzt, verschoben oder gelöscht, entstünden sonst zwei Termine (wie W46)
      const frisch = await supa.from("kalender_termine").select("*").eq("id", id);
      if (frisch.error) { toast("Nicht gespeichert: " + dbFehlerText(frisch.error), true); return false; }
      const z = (frisch.data || [])[0];
      if (!z || z.geloescht || ((z.payload || {}).status || z.status) !== altStatus || z.datum !== t.datum || z.von !== t.von) {
        if (z) { Object.assign(t, z); try { zeichne(); } catch (e) {} }
        toast(z && !z.geloescht ? "Dieser Termin wurde inzwischen geändert. Bitte das Fenster schließen und neu öffnen." : "Diesen Termin gibt es nicht mehr. Bitte einen neuen Termin anlegen.", true); return false;
      }
    }
    if (id && !alsNeu) {
      // W46: Vorbedingung auf den Stand beim Öffnen – hat die App oder ein anderer Büro-PC den Termin inzwischen geändert, nicht still überschreiben
      let q = supa.from("kalender_termine").update(werte).eq("id", id);
      if (amBeimOeffnen) q = q.eq("aktualisiert_am", amBeimOeffnen);
      let res = await q.select("*");
      if (!res.error && amBeimOeffnen && (!res.data || !res.data.length)) {
        const neu = await supa.from("kalender_termine").select("*").eq("id", id);
        const z = !neu.error && neu.data && neu.data.length ? neu.data[0] : null;
        if (z && z.aktualisiert_am !== amBeimOeffnen) {
          // Nur die Zeit ist anders (Inhalt wie beim Öffnen): einmal mit der neuen Zeit als Vorbedingung speichern
          if (w46Inhalt(z) === inhaltBeimOeffnen) res = await supa.from("kalender_termine").update(werte).eq("id", id).eq("aktualisiert_am", z.aktualisiert_am).select("*");
          // Richter W46 B3: den frisch gelesenen Stand übernehmen – sonst zeigte „neu öffnen“ wieder den alten und scheiterte erneut
          if (res.error || !res.data || !res.data.length) { Object.assign(t, z); try { zeichne(); } catch (e) {} toast("Dieser Termin wurde inzwischen geändert. Bitte das Fenster schließen und neu öffnen.", true); return false; }
        }
      }
      if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
      const zeitGeaendert = d.datum !== t.datum || d.von !== t.von || d.bis !== t.bis;
      Object.assign(t, res.data[0]);
      if (zeitGeaendert) onlineBuchungMelden(id, "changed", { new_date: d.datum, new_von: d.von, new_bis: d.bis });
    } else {
      const zeile = Object.assign({ id: "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), fahrschule_id: S.fsId, status: "geplant", geloescht: false, payload: {}, erstellt_von: S.user.id }, werte);
      const res = await supa.from("kalender_termine").insert(zeile).select("*");
      if (res.error || !res.data || !res.data.length) { toast("Nicht angelegt: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
      S.termine.push(res.data[0]);
    }
    toast(alsNeu ? `Neuer Termin angelegt. Der alte bleibt „${altStatus}“.${(t.payload || {}).onlineBookingId ? " Bitte dem Schüler selbst Bescheid geben." : ""}` : "Termin gespeichert"); zeichne(); return true;
  });
  if (spiegel) {
    tdlg.querySelectorAll("select,input").forEach((el) => { if (el.name !== "fahrzeug") el.disabled = true; });
    tdlg.querySelector("[data-zurtafel]").addEventListener("click", () => { tdlg.close(); location.hash = "#pruefungen"; });
  }
  // Felder für Fahrlehrer ohne App ein- und ausblenden
  const ohneAppNeu = () => {
    const fl = teamPerson(tdlg.querySelector("select[name=fahrlehrer_id]").value) || {};
    const art = tdlg.querySelector("select[name=art]").value;
    const sx = S.schueler.find((x) => x.id === tdlg.querySelector("select[name=schueler_id]").value);
    const kl = sx ? lkwKlassenWahl(sx) : null;
    const zeigeSonder = art === "sonder", zeigeKl = !!kl && ["fahrstunde", "sonder", "nacht"].includes(art);
    tdlg.querySelector("#ohneAppFeld").hidden = !fl.ohne_app || (!zeigeSonder && !zeigeKl);
    tdlg.querySelector("#appHinweis").hidden = !!fl.ohne_app || nurBueroArt(art); // W28: Büro-Termine kommen nicht in die App
    tdlg.querySelector("#sonderArtFeld").hidden = !zeigeSonder;
    tdlg.querySelector("#umSfHinweis").hidden = !umschreiberSfGesperrt(t, art, sx ? sx.id : "");
    tdlg.querySelector("#lkwKlasseFeld").hidden = !zeigeKl;
    if (kl) { const sel = tdlg.querySelector("select[name=lkwKlasse]"), alt = sel.value || (t.payload || {}).lkwKlasse; sel.innerHTML = kl.map((k) => `<option${k === alt ? " selected" : ""}>${k}</option>`).join(""); }
  };
  ["fahrlehrer_id", "art", "schueler_id"].forEach((n) => tdlg.querySelector(`select[name=${n}]`).addEventListener("change", ohneAppNeu));
  ohneAppNeu();
  // W16 Teil 3: Felder je Art (Beratung: Interessent; Erste Hilfe: bezahlt). Ohne Spalte in der Datenbank kein Feld.
  const artFelder = () => {
    const art = tdlg.querySelector("select[name=art]").value;
    tdlg.querySelector("#nurBueroHinweis").hidden = !nurBueroArt(art);
    tdlg.querySelector("#beratungFeld").hidden = art !== "beratung" || !terminSpalteDa("interessent_name");
    tdlg.querySelector("#kursBezahltFeld").hidden = art !== "ersthilfe" || !terminSpalteDa("kurs_bezahlt");
  };
  tdlg.querySelector("select[name=art]").addEventListener("change", artFelder);
  artFelder();
  const kl = tdlg.querySelector("[data-klink]");
  if (kl) kl.addEventListener("click", () => kLinkKopieren(id));
  // Hinweis „Zahlung ausstehend“: bei neuem Termin als Sperre, bei bestehendem Termin nur zur Information
  const zahlNeu = () => {
    const sx = S.schueler.find((x) => x.id === tdlg.querySelector("select[name=schueler_id]").value);
    const h = tdlg.querySelector("#zahlHinweis");
    const gesperrt = !!sx && bueroGesperrt(sx);
    h.textContent = id && sx && sx.id === t.schueler_id ? "Zahlung ausstehend. Dieser Termin bleibt; neue Termine sind erst nach „Bezahlt“ möglich." : ZAHLUNG_MELDUNG;
    h.hidden = !gesperrt;
  };
  tdlg.querySelector("select[name=schueler_id]").addEventListener("change", zahlNeu);
  zahlNeu();
  const mit = tdlg.querySelector("[data-mamit]"); // W43: Mehrfach-Absage, dieser Termin ist schon angehakt
  if (mit) mit.addEventListener("click", async () => {
    // Bedienung W43: nicht gespeicherte Änderungen nicht stumm verwerfen
    if (tdlg.dataset.geaendert && !(await bestaetige("Änderungen verwerfen?", "Die Änderungen an diesem Termin sind noch nicht gespeichert.", "Verwerfen", "Zurück", true))) return;
    tdlg.close(); maOeffnen(t.id);
  });
  const druck = tdlg.querySelector("[data-anwdruck]");
  if (druck) druck.addEventListener("click", () => druckeAnwesenheit(druck.dataset.anwdruck, (t.payload || {}).lektion, t));
}
// Hinweis nach dem Archivieren mit Absagen; nennt auch, was nicht dabei war
function archivAbsageText(name) { return (ab, nicht, grund) => `${name} liegt im Archiv, ${ab === 1 ? "1 Termin" : ab + " Termine"} abgesagt${nicht ? `, ${nicht} nicht (${grund || "keine Berechtigung oder schon weg"})` : ""}`; }
// Termine absagen (geloescht: true). 6 Sekunden „Rückgängig“; die Absage-Mail an Online-Buchende geht erst nach Ablauf raus
// W43: text darf eine Funktion (abgesagt, nicht) sein; erg (optional) bekommt { ab: [ids], nicht: [ids], fehler }
async function sageTermineAb(termine, text, erg) {
  const txt = (ab, nicht, grund) => (typeof text === "function" ? text(ab, nicht, grund) : text);
  // W21: Spiegelzeilen (und Prüfungen aus der Archiv-Frage) sagt man über die Prüfung ab; der Server zieht den Kalender nach
  const prf = {};
  for (const t of termine) { if (t._pruefung) prf[t.id] = t; else { const sp = pruefungZuSpiegel(t); if (sp) prf[sp.id] = sp; } }
  termine = termine.filter((t) => !t._pruefung && !pruefungZuSpiegel(t));
  // S1: Begonnene und unterschriebene Stunden nie gemeinsam und nie mit Absage-Mail (z. B. hat eine zwischen Auswahl und Absage begonnen)
  const einzeln = typeof nwEinzeln === "function" ? termine.filter((t) => nwEinzeln(t)) : [];
  termine = termine.filter((t) => !einzeln.includes(t));
  let nPr = 0;
  for (const id of Object.keys(prf)) {
    const g = await speicherePruefung(id, { status: "abgesagt" });
    if (!g) continue;
    nPr++;
    if (g.kalender_termin_id) S.termine = S.termine.filter((x) => x.id !== g.kalender_termin_id);
  }
  const einzelnText = !einzeln.length ? "" : einzeln.length === 1 ? NW_EINZELN[nwEinzeln(einzeln[0])] : "schon begonnen oder unterschrieben, bitte einzeln löschen";
  if (!termine.length) {
    if (erg && einzeln.length) { erg.fehler = ""; erg.grund = einzelnText; erg.ab = []; erg.nicht = einzeln.map((t) => t.id); }
    if (nPr) { zeichne(); toast(txt(nPr, einzeln.length, einzelnText)); } else if (einzeln.length) toast("Nicht abgesagt: " + einzelnText, true);
    return nPr > 0;
  }
  // W43: in Stücken zu 100 (lange Adresse bei sehr vielen Terminen); ein fehlgeschlagenes Stück zählt als „nicht abgesagt“
  const res = { data: [], error: null };
  for (let i = 0; i < termine.length; i += 100) {
    const r = await supa.from("kalender_termine").update({ geloescht: true, aktualisiert_am: new Date().toISOString() }).in("id", termine.slice(i, i + 100).map((t) => t.id)).select("id");
    if (r.error) { if (!res.error) res.error = r.error; continue; }
    res.data.push(...(r.data || []));
  }
  // W45: Grund für „nicht abgesagt“ – bei Netz-/Serverfehler dessen Text, nicht „keine Berechtigung“
  const teilFehler = res.error;
  const grund = teilFehler ? dbFehlerText(teilFehler) : einzeln.length ? einzelnText : "keine Berechtigung oder schon weg";
  termine = termine.concat(einzeln); // ab hier zählen sie als „nicht abgesagt“
  if (res.data.length) res.error = null; // Teilerfolg: die übrigen erscheinen als „nicht“
  if (res.error || !res.data || !res.data.length) { if (erg) { erg.fehler = res.error ? dbFehlerText(res.error) : ""; erg.grund = grund; erg.ab = []; erg.nicht = termine.map((t) => t.id); } toast("Nicht abgesagt: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
  const weg = new Set(res.data.map((r) => r.id));
  const echt = termine.filter((t) => weg.has(t.id));
  if (erg) { erg.ab = echt.map((t) => t.id); erg.nicht = termine.filter((t) => !weg.has(t.id)).map((t) => t.id); erg.grund = grund; }
  S.termine = S.termine.filter((x) => !weg.has(x.id));
  if (typeof PK !== "undefined") PK.zeit = 0; // K7: Papierkorb neu laden
  zeichne();
  toastUndo(txt(echt.length, termine.length - echt.length, grund), async () => {
    const r = { data: [], error: null };
    for (let i = 0; i < echt.length; i += 100) {
      const x = await supa.from("kalender_termine").update({ geloescht: false, aktualisiert_am: new Date().toISOString() }).in("id", echt.slice(i, i + 100).map((t) => t.id)).select("id");
      if (x.error) r.error = x.error; else r.data.push(...(x.data || []));
    }
    if (!r.data.length) { toast("Rückgängig ging nicht: " + (r.error ? dbFehlerText(r.error) : "keine Berechtigung"), true); return; }
    const zurueck = new Set(r.data.map((x) => x.id)), wieder = echt.filter((t) => zurueck.has(t.id));
    vergissAbsagen(wieder.map((t) => t.id)); // nicht zurückgeholte bleiben abgesagt, ihre Absage-Mail bleibt vorgemerkt
    for (const t of wieder) if (!S.termine.some((x) => x.id === t.id)) S.termine.push(t);
    if (wieder.length < echt.length) toast(`${wieder.length} wieder da, ${echt.length - wieder.length} nicht: ` + (r.error ? dbFehlerText(r.error) : "keine Berechtigung"), true);
    else toast(echt.length === 1 ? "Termin ist wieder da" : `${echt.length} Termine sind wieder da`);
    zeichne();
  }, { ids: echt.map((t) => t.id), ms: undoMsFuer(echt.length), nachAblauf: (ka) => sendeAbsagen(echt.map((t) => t.id), ka) });
  merkeAbsagen(echt.map((t) => t.id));
  return true;
}
// Offene Absage-Mails überleben Neuladen und Schließen: Termin-IDs in localStorage, bis die Mail raus ist (die Function prüft status = bestätigt, doppelt geht nichts raus)
const ABSAGE_KEY = "buero-offene-absagen";
function absagenLesen() { try { const l = JSON.parse(localStorage.getItem(ABSAGE_KEY) || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
function absagenSchreiben(l) { try { if (l.length) localStorage.setItem(ABSAGE_KEY, JSON.stringify(l)); else localStorage.removeItem(ABSAGE_KEY); } catch (e) { /* ohne Speicher weiter */ } }
function merkeAbsagen(ids) { const l = absagenLesen(); for (const id of ids) if (!l.some((x) => x.id === id)) l.push({ id, t: Date.now() }); absagenSchreiben(l); }
function vergissAbsagen(ids) { absagenSchreiben(absagenLesen().filter((x) => !ids.includes(x.id))); }
const ABSAGE_LAEUFT = new Set();
// W45: vor dem Senden prüfen, ob der Termin noch abgesagt ist (aus dem Papierkorb zurückgeholt → keine Mail, Merker weg).
// Lesefehler/kein Netz → Merker bleibt, der nächste Start holt es nach. Zeile weg (endgültig gelöscht) → zählt als abgesagt.
async function absageNochGueltig(id) {
  const { data, error } = await supa.from("kalender_termine").select("id, geloescht").eq("id", id).limit(1);
  if (error) return null;
  const z = (data || [])[0];
  return !z || z.geloescht === true;
}
async function sendeAbsagen(ids, keepalive) {
  for (const id of ids) {
    if (ABSAGE_LAEUFT.has(id)) continue;
    ABSAGE_LAEUFT.add(id);
    try {
      const m = absagenLesen().find((x) => x.id === id);
      if (m && Date.now() - m.t > 14 * 86400000) { vergissAbsagen([id]); continue; } // W45: nach 14 Tagen nicht mehr nachschicken
      const gueltig = await absageNochGueltig(id).catch(() => null);
      if (gueltig === false) { vergissAbsagen([id]); continue; }
      if (gueltig === null) continue;
      if (await onlineBuchungMelden(id, "cancelled", null, keepalive)) vergissAbsagen([id]);
    } finally { ABSAGE_LAEUFT.delete(id); }
  }
}
// Beim Start: Absagen nachholen, die vor dem Schließen nicht mehr rausgingen (Rückgängig entfernt den Merker sofort)
function holeAbsagenNach() {
  const l = absagenLesen().filter((x) => !(UNDO.offen && UNDO.offen.ids && UNDO.offen.ids.includes(x.id)));
  if (l.length) sendeAbsagen(l.map((x) => x.id));
}
// Künftige Termine eines Schülers (heute noch nicht vorbei oder später), ohne Sperrzeiten. S1: ohne schon begonnene und unterschriebene
// Stunden, die löscht man einzeln. auchEinzeln = genau diese
function kuenftigeTermineVon(sid, auchEinzeln) {
  const heute = KR.todayISO(), jetzt = KR.pad2(new Date().getHours()) + ":" + KR.pad2(new Date().getMinutes());
  return S.termine.filter((t) => t.schueler_id === sid && t.art !== "block" && !pruefungZuSpiegel(t) && (t.datum > heute || (t.datum === heute && (!t.bis || t.bis > jetzt)))
    && (typeof nwEinzeln !== "function" || !!nwEinzeln(t) === !!auchEinzeln));
}
// Schüler wird archiviert: künftige Termine auch absagen? Ergebnis: null = abgebrochen, sonst die abzusagenden Termine (leer = keine)
// Künftige, noch nicht gelaufene Prüfungen eines Schülers (sie ersetzen ihre Spiegelzeilen im Kalender)
function kuenftigePruefungenVon(sid) {
  const heute = KR.todayISO(), jetzt = KR.pad2(new Date().getHours()) + ":" + KR.pad2(new Date().getMinutes());
  return S.pruefungstermine.filter((p) => p.schueler_id === sid && p.status === "geplant" && (p.datum > heute || (p.datum === heute && (!p.von || String(p.von).slice(0, 5) > jetzt))))
    .map((p) => Object.assign({}, p, { _pruefung: true }));
}
async function frageKuenftigeTermine(x, opt) {
  const pr = kuenftigePruefungenVon(x.id);
  const l = kuenftigeTermineVon(x.id).concat(pr), einzeln = kuenftigeTermineVon(x.id, true);
  const rest = !einzeln.length ? "" : einzeln.length === 1 ? `Die Stunde am ${datumDE(einzeln[0].datum)} um ${einzeln[0].von} Uhr hat schon begonnen oder ist unterschrieben. Sie bleibt stehen, bitte einzeln löschen.` : `${einzeln.length} Stunden haben schon begonnen oder sind unterschrieben. Sie bleiben stehen, bitte einzeln löschen.`;
  if (!l.length) { if (einzeln.some((t) => t.datum > KR.todayISO())) await bestaetige("Noch im Kalender", rest, "Verstanden", "Schließen"); return []; } // eine gerade laufende Stunde ist keinen Hinweis wert
  const nT = l.length - pr.length;
  const zahlText = (nT ? (nT === 1 ? "1 künftigen Termin" : nT + " künftige Termine") : "") + (nT && pr.length ? " und " : "") + (pr.length ? (pr.length === 1 ? "1 Prüfung" : pr.length + " Prüfungen") : "");
  const w = await frageDrei(`${zahlText} auch absagen?`,
    `${opt && opt.bereitsArchiviert ? `${x.name} liegt jetzt im Archiv (bestanden). ` : ""}${x.name} hat noch ${zahlText} (der nächste am ${datumDE(l.map((t) => t.datum).sort()[0])}). Wenn du sie absagst, verschwinden sie beim Fahrlehrer, und online gebuchte Schüler bekommen eine E-Mail. Du kannst die Absage ${Math.round(undoMsFuer(l.length) / 1000)} Sekunden lang rückgängig machen.${rest ? " " + rest : ""}`,
    l.length === 1 ? "Ja, Termin absagen" : "Ja, alle absagen", opt && opt.bereitsArchiviert ? "Nein, Termine lassen" : "Nein, nur archivieren", opt && opt.bereitsArchiviert ? "Später" : "Abbrechen");
  if (w === null) return null;
  return w === "ja" ? l : [];
}

// Online gebuchte Termine: Schüler per E-Mail informieren (wie in index.html, läuft im Hintergrund)
// Gibt true zurück, wenn nichts mehr zu tun ist (gesendet oder keine Online-Buchung), false bei Fehler (später nochmal)
// W45: Lesefehler (kein Netz, abgebrochen beim Schließen der Seite) = „später nochmal“ (false), nicht „keine Buchung“;
// erledigt nur nach Antwort 2xx des Servers oder sicher keiner offenen Online-Buchung.
async function onlineBuchungMelden(lessonId, type, zeit, keepalive) {
  try {
    const { data: liste, error } = await supa.from("public_bookings").select("id, lc_termin_id, art").eq("merged_lesson_id", lessonId).eq("status", "bestaetigt").limit(1);
    if (error) return false;
    const data = (liste || [])[0];
    if (!data) return true;
    if (data.art || data.lc_termin_id) { toast("Hinweis: Termin stammt aus Auda/Google-Kalender, bitte dort ebenfalls ändern."); return true; }
    const { data: sd } = await supa.auth.getSession();
    const token = sd && sd.session && sd.session.access_token;
    if (!token) return false;
    const r = await fetch(SUPA_URL + "/functions/v1/public-booking?action=teacher_update", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, keepalive: !!keepalive,
      body: JSON.stringify(Object.assign({ merged_lesson_id: lessonId, type }, zeit || {})),
    });
    // dauerhafte Ablehnung (400/403/404 …) nicht endlos wiederholen; 401/408/429/5xx = später nochmal (gleich wie die App)
    return !!(r && (r.ok || (r.status >= 400 && r.status < 500 && ![401, 408, 429].includes(r.status))));
  } catch (e) { return false; /* Benachrichtigung ist Zusatz, die Änderung selbst ist gespeichert; Merker bleibt */ }
}

/* ---------- Fahrchecks ---------- */
// Termin aus der Datenbank in die Form, die KR.fcSoll erwartet (Vermerke stehen im payload)
function fcTermin(t) {
  const p = t.payload || {};
  return { id: t.id, datum: t.datum, von: t.von, bis: t.bis, art: t.art, status: p.status || t.status, fc: p.fc || null, nachAm: p.nachAm || null, schueler_id: t.schueler_id };
}
// W19 „Lohn folgt Fahrcheck-Abgabe“: Lohn-Stand einer Stunde, dieselbe Regel wie die App (KR.lohnStand). Nur vergangene Stunden.
function lohnVon(t) {
  if (!KR.lohnStand) return null;
  return KR.lohnStand(Object.assign({}, fcTermin(t), { bueroFc: t.buero_fc_status || "offen", bueroFcAnzahl: t.buero_fc_anzahl == null ? null : t.buero_fc_anzahl, bueroFcNachAm: t.buero_fc_nachgereicht_am || null }), { regelAktiv: true });
}
// Schon vorbei? Wie die App: heute zählt eine Stunde ab ihrem Ende (über Mitternacht: erst morgen)
function lohnVorbei(t) {
  const heute = KR.todayISO();
  if (t.datum < heute) return true;
  if (t.datum > heute || !t.von || !t.bis) return false;
  const d = new Date();
  return KR.terminEndeMin(t.von, t.bis) <= d.getHours() * 60 + d.getMinutes();
}
// Stunden eines Fahrlehrers ab dem Stichtag, deren Lohn noch wartet (Büro hat nicht bestätigt) oder fehlt (Fahrcheck fehlt)
function lohnOffen(lehrerId) {
  const r = { wartet: 0, fehlt: 0 };
  if (!KR.lohnStand) return r;
  for (const t of S.termine) {
    if (t.fahrlehrer_id !== lehrerId || !t.datum || t.datum < KR.LOHN_FC_AB || !lohnVorbei(t)) continue;
    const ls = lohnVon(t);
    if (ls && ls.stand === "wartet") r.wartet++; else if (ls && ls.stand === "fehlt") r.fehlt++;
  }
  return r;
}
function fcFuerLehrer(lehrerId, von, bis) {
  return KR.fcSoll(S.termine.filter((t) => t.fahrlehrer_id === lehrerId).map(fcTermin), von, bis);
}
function letzteQuittung(lehrerId, von) {
  return S.fcAbgaben.find((q) => q.fahrlehrer_id === lehrerId && q.zeitraum_von === von) || null;
}
// Abgeschlossener letzter Zeitraum: welche Fahrlehrer haben Fahrchecks, aber noch keine Quittung?
function fcOffeneAbgaben() {
  if (!S.geladenAm) return [];
  const [von, bis] = KR.fcVorZeitraum(KR.fcZeitraum(KR.todayISO())[0]);
  return lehrerMitEhemaligen((id) => fcFuerLehrer(id, von, bis).soll > 0).filter((l) => !letzteQuittung(l.id, von) && fcFuerLehrer(l.id, von, bis).soll > 0).map((l) => ({ lehrer: l, von, bis }));
}
// Gewählter Abgabe-Zeitraum: jetzt | vor | Startdatum eines früheren Halbmonats (JJJJ-MM-TT)
function fcPeriode() {
  const jetzt = KR.fcZeitraum(KR.todayISO());
  const z = fristenParam("z");
  if (z === "vor") return KR.fcVorZeitraum(jetzt[0]);
  if (/^\d{4}-\d\d-\d\d$/.test(z)) return KR.fcZeitraum(z);
  return jetzt;
}
function fcPeriodenOptionen(gewaehlt) {
  let [von, bis] = KR.fcZeitraum(KR.todayISO());
  let html = "";
  for (let i = 0; i < 14; i++) {
    const wert = i === 0 ? "jetzt" : (i === 1 ? "vor" : von);
    const name = `${i === 0 ? "Aktuell" : (i === 1 ? "Letzter Zeitraum" : "Früher")}, ${datumDE(von).slice(0, 6)}–${datumDE(bis)}`;
    html += `<option value="${wert}"${wert === gewaehlt || (gewaehlt === von && i > 1) ? " selected" : ""}>${esc(name)}</option>`;
    [von, bis] = KR.fcVorZeitraum(von);
  }
  return html;
}
const FC_ANSICHTEN = [["abgaben", "Abgaben je Fahrlehrer"], ["stunden", "Alle Fahrcheck-Stunden"]];
function fcTabs(aktiv) {
  return FC_ANSICHTEN.map(([id, n]) => `<a class="tab" href="#fahrchecks${id === "abgaben" ? "" : "?ansicht=" + id}"${id === aktiv ? ' aria-current="page"' : ""}>${esc(n)}</a>`).join("");
}
function lehrerFilterOptionen(gewaehlt, alleText) {
  return `<option value="">${esc(alleText)}</option>` + S.lehrer.filter((l) => l.aktiv !== false || l.id === gewaehlt).map((l) => `<option value="${esc(l.id)}"${l.id === gewaehlt ? " selected" : ""}>${esc(l.name || l.email)}</option>`).join("");
}
function renderFahrchecks() {
  if (fristenParam("ansicht") === "stunden") return renderFcStunden();
  const [von, bis] = fcPeriode();
  const laeuft = bis >= KR.todayISO();
  const lehrerF = fristenParam("lehrer");
  const statusF = ["ohne", "fehlend", "ok"].includes(fristenParam("status")) ? fristenParam("status") : "";
  const suche = (fristenParam("suche") || "").trim().toLowerCase();
  let summeSoll = 0, summeIst = 0, offen = 0;
  const zeilen = lehrerMitEhemaligen((id) => fcFuerLehrer(id, von, bis).soll > 0 || !!letzteQuittung(id, von)).filter((l) => (!lehrerF || l.id === lehrerF) && (!suche || (l.name || l.email || "").toLowerCase().includes(suche))).map((l) => {
    const r = fcFuerLehrer(l.id, von, bis);
    const q = letzteQuittung(l.id, von);
    summeSoll += r.soll;
    if (q) summeIst += q.ist; else if (r.soll) offen++;
    const vermerkt = r.fehlend.reduce((a, p) => a + p.fehlt, 0);
    const lo = lohnOffen(l.id);
    const istOk = q && q.ist >= q.soll;
    if (statusF === "ohne" && (q || !r.soll)) return "";
    if (statusF === "fehlend" && !(q && !istOk)) return "";
    if (statusF === "ok" && !istOk) return "";
    const status = q
      ? (istOk ? `<span class="marke-pill gruen">✓ ${q.ist} von ${q.soll}</span>` : `<span class="marke-pill rot">${q.ist} von ${q.soll}</span>`) + `<div class="unter">bestätigt ${esc(new Date(q.bestaetigt_am).toLocaleDateString("de-DE"))}</div>`
      : (r.soll ? `<span class="marke-pill${laeuft ? "" : " gelb"}">${laeuft ? "Zeitraum läuft" : "noch nicht abgegeben"}</span>` : `<span class="leise">–</span>`);
    return `<tr>
      <td><b>${esc(l.name || l.email)}</b></td>
      <td class="zahlspalte"><b>${r.soll}</b></td>
      <td class="zahlspalte nur-breit">${vermerkt ? `<span class="marke-pill gelb">${vermerkt}</span>` : "–"}</td>
      <td>${status}${lo.wartet || lo.fehlt ? `<div class="unter">Lohn: ${lo.wartet ? `<span class="marke-pill gelb" title="Gefahren, Fahrchecks noch nicht bestätigt">${lo.wartet} Std. warten auf Büro</span> ` : ""}${lo.fehlt ? `<span class="marke-pill rot" title="Fahrcheck fehlt – kein Lohn, bis nachgereicht">${lo.fehlt} Std. Fahrcheck fehlt</span>` : ""}</div>` : ""}</td>
      <td class="aktionen"><div class="aktionen-box">
        ${r.soll || q ? `<button class="knopf klein${q ? "" : " haupt"}" data-fcabgabe="${esc(l.id)}" type="button">${q ? "Neu erfassen" : "Abgabe erfassen"}</button>` : ""}
        <a class="knopf klein" href="#fahrchecks?ansicht=stunden&lehrer=${esc(l.id)}&von=${esc(von)}&bis=${esc(bis)}">Stunden</a></div></td>
    </tr>`;
  }).join("");
  return `<div class="kacheln">
      <div class="kachel"><div class="wert">${summeSoll}</div><div class="name">Fahrchecks erwartet (${esc(datumDE(von))}–${esc(datumDE(bis))})</div></div>
      <div class="kachel gruen"><div class="wert">${summeIst}</div><div class="name">davon bestätigt abgegeben</div></div>
      <div class="kachel${offen && !laeuft ? " gold" : ""}"><div class="wert">${offen}</div><div class="name">Fahrlehrer ohne Quittung</div></div>
    </div>
    <div class="karte">
      <div class="karte-kopf"><div class="tabs">${fcTabs("abgaben")}</div></div>
      <div class="filterzeile">
        <input type="search" class="suche" id="fcSuche" placeholder="Fahrlehrer suchen" value="${esc(fristenParam("suche"))}" aria-label="Fahrlehrer suchen">
        <select class="suche" id="fcLehrer" aria-label="Fahrlehrer">${lehrerFilterOptionen(lehrerF, "Alle Fahrlehrer")}</select>
        <select class="suche" id="fcZeitraum" aria-label="Zeitraum">${fcPeriodenOptionen(fristenParam("z") || "jetzt")}</select>
        <select class="suche" id="fcStatus" aria-label="Abgabe-Status">
          <option value="">Alle Abgaben</option><option value="ohne"${statusF === "ohne" ? " selected" : ""}>Noch ohne Quittung</option>
          <option value="fehlend"${statusF === "fehlend" ? " selected" : ""}>Mit fehlenden Fahrchecks</option><option value="ok"${statusF === "ok" ? " selected" : ""}>Vollständig abgegeben</option></select>
      </div>
      <table class="tabelle"><thead><tr><th>Fahrlehrer</th><th class="zahlspalte">Erwartet</th><th class="zahlspalte nur-breit">Als fehlend vermerkt</th><th>Abgabe</th><th></th></tr></thead><tbody>${zeilen || `<tr><td colspan="5" class="leer">Nichts gefunden.</td></tr>`}</tbody></table>
      <p class="leise klein">So geht's: Umschlag des Fahrlehrers zählen, „Abgabe erfassen“, Zahl eintippen. Stimmt sie, ist alles mit einem Klick erledigt. Auch frühere Zeiträume lassen sich nachtragen (Zeitraum oben wählen). Jede Abgabe ist eine Quittung, die nicht geändert werden kann. Stimmt etwas nicht, wird sie neu erfasst; die alte bleibt als Verlauf stehen. Der Fahrlehrer sieht sie in seiner App.</p>
      <p class="leise klein"><b>Lohn:</b> Ab ${esc(datumDE(KR.LOHN_FC_AB || "2026-12-01"))} zählt der Lohn einer Fahrstunde erst, wenn hier ihre Fahrchecks als abgegeben bestätigt sind. Unter „Abgabe“ steht je Fahrlehrer, wie viele Stunden darauf warten (alle Zeiträume ab diesem Tag).</p>
    </div>
    ${renderFcVerlauf()}`;
}

/* ----- Alle Fahrcheck-Stunden: suchen, filtern, ändern, nachtragen ----- */
const FC_TYP = {
  ok: ["gruen", "Alle FC erhalten"], eins: ["gelb", "1 FC fehlt"], zwei: ["rot", "2 FC fehlen"],
  geschenkt: ["", "geschenkt"], offen: ["gelb", "FC noch offen"], nachgereicht: ["blau", "nachgereicht"], keine: ["", "keine FC"],
};
function fcTyp(ft) {
  if (!KR.fcGebucht(ft)) return "keine";
  if (ft.status === "abgebrochen" || ft.status === "nicht erschienen") return "keine";
  if (ft.fc === "v1" || ft.fc === "halb_bewusst" || ft.fc === "eins_ok") return "eins";
  if (ft.fc === "v2") return "zwei";
  if (ft.fc === "geschenkt") return "geschenkt";
  if (ft.fc === "offen") return "offen";
  if (ft.fc === "nachgereicht") return "nachgereicht";
  return "ok";
}
const FC_BUERO = { offen: ["", "noch nicht geprüft"], abgegeben: ["gruen", "abgegeben"], fehlt: ["rot", "fehlt"] };
const FC_MAX_ZEILEN = 300;
function fcStundenListe() {
  const heute = KR.todayISO();
  const [vorVon] = KR.fcVorZeitraum(KR.fcZeitraum(heute)[0]);
  const fruehester = S.termine.reduce((m, t) => (t.datum && t.datum < m ? t.datum : m), heute);
  let von = /^\d{4}-\d\d-\d\d$/.test(fristenParam("von")) ? fristenParam("von") : vorVon;
  if (["bald", "verfallen"].includes(fristenParam("gueltig")) && !fristenParam("von")) von = fruehester; // Gültigkeit betrifft auch ältere Stunden
  if (von < fruehester) von = fruehester; // „alle geladenen“: nicht ab 2000 anzeigen, sondern ab dem ersten vorhandenen Termin
  const bis = /^\d{4}-\d\d-\d\d$/.test(fristenParam("bis")) ? fristenParam("bis") : heute;
  const lehrerF = fristenParam("lehrer");
  const artF = ["fahrstunde", "sonder", "nacht"].includes(fristenParam("art")) ? fristenParam("art") : "";
  const typF = FC_TYP[fristenParam("typ")] ? fristenParam("typ") : "";
  const statusF = FC_BUERO[fristenParam("status")] ? fristenParam("status") : "";
  const gueltigF = ["bald", "verfallen"].includes(fristenParam("gueltig")) ? fristenParam("gueltig") : "";
  const suche = (fristenParam("suche") || "").trim().toLowerCase();
  const richtung = fristenParam("sort") === "auf" ? 1 : -1;
  const alle = [];
  for (const t of S.termine) {
    if (!["fahrstunde", "sonder", "nacht"].includes(t.art) || t.datum < von || t.datum > bis) continue;
    const ft = fcTermin(t);
    const gebucht = KR.fcGebucht(ft);
    if (!gebucht) continue;
    const typ = fcTyp(ft);
    const buero = t.buero_fc_status || "offen";
    if (lehrerF && t.fahrlehrer_id !== lehrerF) continue;
    if (artF && t.art !== artF) continue;
    if (typF && typ !== typF) continue;
    if (statusF && buero !== statusF) continue;
    const erwartet = KR.fcErhalten(ft);
    const g = erwartet ? KR.fcGueltigkeit(t.datum) : { stufe: "ok", bis: KR.fcGueltigBis(t.datum), tage: null };
    if (gueltigF && g.stufe !== gueltigF) continue;
    if (suche) {
      const hay = [schuelerName(t.schueler_id), lehrerName(t.fahrlehrer_id), datumDE(t.datum), t.interessent_name].join(" ").toLowerCase();
      if (!hay.includes(suche)) continue;
    }
    alle.push({ t, ft, gebucht, erwartet, typ, buero, g });
  }
  alle.sort((x, y) => (x.t.datum + (x.t.von || "")).localeCompare(y.t.datum + (y.t.von || "")) * richtung);
  return { alle, von, bis, lehrerF, artF, typF, statusF, gueltigF, suche, richtung };
}
function renderFcStunden() {
  const f = fcStundenListe();
  const zaehl = { erwartet: 0, abgegeben: 0, fehlt: 0, offen: 0 };
  for (const x of f.alle) {
    if (!x.erwartet) continue;
    zaehl.erwartet += x.erwartet;
    if (x.buero === "abgegeben") zaehl.abgegeben += x.erwartet; else if (x.buero === "fehlt") zaehl.fehlt += x.erwartet; else zaehl.offen += x.erwartet;
  }
  const sicht = f.alle.slice(0, FC_MAX_ZEILEN);
  const nVerfallen = f.alle.filter((x) => x.g.stufe === "verfallen").length, nBald = f.alle.filter((x) => x.g.stufe === "bald").length;
  const zeilen = sicht.map(({ t, ft, gebucht, erwartet, typ, buero, g }) => {
    const [tf, tn] = FC_TYP[typ], [bf, bn] = FC_BUERO[buero];
    // Knöpfe, sobald das Büro Fahrchecks bekommen soll, auch für nachgereichte: Am Haken hängt das Paket (🗣 Serband 24.11.2026).
    // Ab 2 gebuchten Fahrchecks wählt das Büro die Zahl („2 abgegeben“ / „1 abgegeben“, 🗣 Serband 25.11.2026), auch gegen den
    // Vermerk des Fahrlehrers. Ohne Spalte buero_fc_anzahl (alte Datenbank) nur „Abgegeben“ wie bisher.
    const mitZahl = fcAnzahlDa() && gebucht > 1 && !fcAusgefallen(ft), erw = KR.fcFuersBuero(ft), jetzt = fcGezaehlt(t, ft);
    const ls = t.datum >= (KR.LOHN_FC_AB || "9999") && lohnVorbei(t) ? lohnVon(t) : null;
    const abKnoepfe = mitZahl
      ? Array.from({ length: gebucht }, (_, i) => gebucht - i).filter((n) => !(buero === "abgegeben" && jetzt === n))
        .map((n) => `<button class="knopf klein${n === erw && buero !== "abgegeben" ? " haupt" : ""}" data-fcstatus="abgegeben" data-anzahl="${n}" data-id="${esc(t.id)}" type="button">${n} abgegeben</button>`).join("")
      : buero !== "abgegeben" ? `<button class="knopf klein haupt" data-fcstatus="abgegeben" data-id="${esc(t.id)}" type="button">Abgegeben</button>` : "";
    const knoepfe = erw || mitZahl ? [
      abKnoepfe,
      buero !== "fehlt" ? `<button class="knopf klein" data-fcstatus="fehlt" data-id="${esc(t.id)}" type="button">Fehlt</button>` : "",
      buero === "fehlt" || (ls && ls.stand === "fehlt") ? `<button class="knopf klein" data-fcnach="${esc(t.id)}" type="button">Nachgereicht</button>` : "",
    ].join("") : ls && ls.stand === "fehlt" ? `<button class="knopf klein" data-fcnach="${esc(t.id)}" type="button">Nachgereicht</button>` : ""; // W19: auch 45 Min mit „vergessen“ (sonst kein Weg zum Lohn)
    return `<tr>
      <td class="zeitspalte">${esc(datumDE(t.datum))}<div class="unter">${esc(t.von || "")}${t.bis ? "–" + esc(t.bis) : ""}</div>${erwartet ? (g.stufe === "verfallen" ? `<div><span class="marke-pill rot">verfallen ${esc(datumDE(g.bis))}</span></div>` : `<div class="unter">gültig bis ${esc(datumDE(g.bis))}</div>${g.stufe === "bald" ? `<div><span class="marke-pill gelb">läuft bald ab</span></div>` : ""}`) : ""}</td>
      <td><b>${esc(schuelerName(t.schueler_id) || t.interessent_name || "–")}</b><div class="unter nur-unter">${esc(lehrerName(t.fahrlehrer_id))}, ${esc(ARTEN[t.art] || t.art)}</div></td>
      <td class="nur-sehr-breit">${esc(lehrerName(t.fahrlehrer_id))}</td>
      <td class="nur-sehr-breit"><span class="marke-pill">${esc(ARTEN[t.art] || t.art)}</span></td>
      <td class="zahlspalte"><b>${buero === "abgegeben" ? jetzt : erw}</b><span class="leise"> von ${gebucht}</span></td>
      <td><span class="marke-pill ${tf}">${esc(tn)}</span></td>
      <td>${erw || buero === "abgegeben" ? `<span class="marke-pill ${bf}">${esc(bn)}</span>${buero === "abgegeben" && t.buero_fc_anzahl != null && gebucht > 1 && !fcAusgefallen(ft) ? `<div class="unter">${jetzt} von ${gebucht} vom Büro gezählt</div>` : ""}${t.buero_fc_nachgereicht_am ? `<div class="unter">nachgereicht ${esc(datumDE(t.buero_fc_nachgereicht_am))}</div>` : ""}` : `<span class="leise">–</span>`}${ls ? `<div class="unter">Lohn: ${ls.stand === "zaehlt" ? "zählt" : ls.stand === "wartet" ? "wartet auf Büro" : ls.stand === "fehlt" ? "Fahrcheck fehlt" : "keiner (geschenkt)"}</div>` : ""}</td>
      <td class="aktionen"><div class="aktionen-box">${knoepfe}<button class="knopf klein" data-fcbearb="${esc(t.id)}" type="button">Ändern</button></div></td>
    </tr>`;
  }).join("");
  const filterAktiv = f.lehrerF || f.artF || f.typF || f.statusF || f.gueltigF || f.suche || fristenParam("von") || fristenParam("bis");
  const opt = (obj, gew, alle) => `<option value="">${esc(alle)}</option>` + Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === gew ? " selected" : ""}>${esc(v[1])}</option>`).join("");
  return `<div class="kacheln">
      <div class="kachel"><div class="wert">${zaehl.erwartet}</div><div class="name">Fahrchecks erwartet (${esc(datumDE(f.von))}–${esc(datumDE(f.bis))})</div></div>
      <div class="kachel gruen"><div class="wert">${zaehl.abgegeben}</div><div class="name">als abgegeben markiert</div></div>
      <div class="kachel${zaehl.fehlt ? " rot" : ""}"><div class="wert">${zaehl.fehlt}</div><div class="name">als fehlend markiert</div></div>
      <div class="kachel"><div class="wert">${zaehl.offen}</div><div class="name">noch nicht geprüft</div></div>
    </div>
    <div class="karte">
      <div class="karte-kopf"><div class="tabs">${fcTabs("stunden")}</div></div>
      <div class="filterzeile">
        <input type="search" class="suche" id="fcSuche" placeholder="Name oder Datum suchen" value="${esc(fristenParam("suche"))}" aria-label="Fahrchecks suchen">
        <select class="suche" id="fcLehrer" aria-label="Fahrlehrer">${lehrerFilterOptionen(f.lehrerF, "Alle Fahrlehrer")}</select>
        <select class="suche" id="fcArt" aria-label="Stundenart"><option value="">Alle Stundenarten</option>${["fahrstunde", "sonder", "nacht"].map((k) => `<option value="${k}"${k === f.artF ? " selected" : ""}>${esc(ARTEN[k])}</option>`).join("")}</select>
        <select class="suche" id="fcTyp" aria-label="Fahrcheck-Vermerk">${opt(FC_TYP, f.typF, "Alle Fahrcheck-Typen")}</select>
        <select class="suche" id="fcStatus" aria-label="Status im Büro">${opt(FC_BUERO, f.statusF, "Jeder Status")}</select>
        <select class="suche" id="fcGueltig" aria-label="Gültigkeit"><option value="">Jede Gültigkeit</option><option value="bald"${f.gueltigF === "bald" ? " selected" : ""}>Läuft in ${fristWerte().fc_zettel.bald_tage} Tagen ab</option><option value="verfallen"${f.gueltigF === "verfallen" ? " selected" : ""}>Verfallen (älter als ${fristWerte().fc_zettel.monate} Monate)</option></select>
        <label class="feld-klein">von <input type="date" class="suche" id="fcVon" value="${esc(f.von)}"></label>
        <label class="feld-klein">bis <input type="date" class="suche" id="fcBis" value="${esc(f.bis)}"></label>
        <select class="suche" id="fcSort" aria-label="Sortierung"><option value="ab"${f.richtung < 0 ? " selected" : ""}>Neueste zuerst</option><option value="auf"${f.richtung > 0 ? " selected" : ""}>Älteste zuerst</option></select>
        ${filterAktiv ? `<a class="knopf klein" href="#fahrchecks?ansicht=stunden">Filter löschen</a>` : ""}
        <a class="knopf klein" href="#fahrchecks?ansicht=stunden&von=2000-01-01">Alle geladenen Monate</a>
      </div>
      <table class="tabelle"><thead><tr><th>Datum</th><th>Schüler</th><th class="nur-sehr-breit">Fahrlehrer</th><th class="nur-sehr-breit">Art</th><th class="zahlspalte">FC</th><th>Vermerk</th><th>Status Büro</th><th></th></tr></thead>
      <tbody>${zeilen || `<tr><td colspan="8" class="leer">${filterAktiv ? "Keine Stunde passt zu diesem Filter." : "Keine Fahrstunden in diesem Zeitraum."}</td></tr>`}</tbody></table>
      ${f.alle.length > FC_MAX_ZEILEN ? `<p class="leise klein">Angezeigt: die ersten ${FC_MAX_ZEILEN} von ${f.alle.length}. Bitte oben weiter eingrenzen.</p>` : `<p class="leise klein">${f.alle.length} Stunde${f.alle.length === 1 ? "" : "n"}.</p>`}
      <p class="leise klein">Fahrcheck-Zettel (Übungs-, Sonder- und Testfahrten) sind <b>${fristWerte().fc_zettel.monate} Monate</b> ab dem Datum der Stunde gültig. In dieser Liste: <b>${nVerfallen}</b> verfallen, <b>${nBald}</b> laufen in den nächsten ${fristWerte().fc_zettel.bald_tage} Tagen ab.</p>
      <p class="leise klein">„Vermerk Fahrlehrer“ trägt der Fahrlehrer selbst in seiner App ein (z. B. 1 FC vergessen). „Status Büro“ ist deine Kontrolle: abgegeben, fehlt oder noch nicht geprüft. Beides wird zusammen gezählt.</p>
    </div>`;
}
// Status einer Stunde im Büro setzen (ohne aktualisiert_am: sonst überschreibt die Fahrlehrer-App ihre eigenen Vermerke)
// Gibt es die Spalte buero_fc_anzahl schon (Migration 20261125_w13_01)? Das Büro lädt Termine mit select("*").
function fcAnzahlDa() { return (S.termine || []).some((t) => t && "buero_fc_anzahl" in t); }
function fcAusgefallen(ft) { return ft.status === "abgebrochen" || ft.status === "nicht erschienen"; }
// Fahrchecks, die mit Haken zählen: die vom Büro gewählte Zahl, sonst der Vermerk des Fahrlehrers
function fcGezaehlt(t, ft) { return KR.fcVomBuero(Object.assign({}, ft, { bueroFcAnzahl: t.buero_fc_anzahl == null ? null : t.buero_fc_anzahl })); }
// anzahl: vom Büro gewählte Zahl (nur mit „abgegeben“); sonst wird sie geleert. Ohne Spalte (alte Datenbank) bleibt sie weg.
async function fcSetzeStatus(id, status, nachAm, anzahl) {
  const upd = { buero_fc_status: status };
  if (nachAm !== undefined) upd.buero_fc_nachgereicht_am = nachAm || null;
  if (fcAnzahlDa()) upd.buero_fc_anzahl = status === "abgegeben" && anzahl != null ? anzahl : null;
  if (status !== "abgegeben") upd.buero_fc_nachgereicht_am = null; // „fehlt“/„offen“ und zugleich „nachgereicht am …“ passt nicht (Bedienung)
  const res = await supa.from("kalender_termine").update(upd).eq("id", id).select("id");
  if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
  const t = S.termine.find((x) => x.id === id);
  if (t) { Object.assign(t, upd); }
  return true;
}
function pLinkFc(aender) {
  const p = new URLSearchParams((location.hash.split("?")[1]) || "");
  for (const [k, v] of Object.entries(aender)) { if (v) p.set(k, v); else p.delete(k); }
  return "#fahrchecks?" + p.toString();
}
function bindeFcFilter(ziel) {
  const sende = (w) => setzeFilter("fahrchecks", w);
  const su = ziel.querySelector("#fcSuche");
  if (su) {
    let t = null;
    su.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(() => { sende({ suche: su.value.trim() }); const n = $("fcSuche"); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250);
    });
  }
  const wahl = [["#fcLehrer", "lehrer"], ["#fcArt", "art"], ["#fcTyp", "typ"], ["#fcStatus", "status"], ["#fcGueltig", "gueltig"], ["#fcSort", "sort"], ["#fcVon", "von"], ["#fcBis", "bis"], ["#fcZeitraum", "z"]];
  for (const [sel, name] of wahl) {
    const e = ziel.querySelector(sel);
    if (e) e.addEventListener("change", () => sende({ [name]: name === "z" && e.value === "jetzt" ? "" : e.value }));
  }
}
function renderFcVerlauf() {
  const lehrerF = fristenParam("lehrer");
  const gefiltert = lehrerF ? S.fcAbgaben.filter((q) => q.fahrlehrer_id === lehrerF) : S.fcAbgaben;
  const liste = gefiltert.slice(0, fristenParam("alle") === "1" || lehrerF ? 200 : 15);
  if (!liste.length) return "";
  return `<div class="karte"><h2>${lehrerF ? "Quittungen von " + esc(lehrerName(lehrerF)) : "Letzte Quittungen"}</h2><table class="tabelle"><thead><tr><th>Zeitraum</th><th>Fahrlehrer</th><th class="zahlspalte">Ergebnis</th><th>Bestätigt</th><th>Notiz</th></tr></thead><tbody>${liste.map((q) => `<tr>
    <td class="zeitspalte">${esc(datumDE(q.zeitraum_von))}–${esc(datumDE(q.zeitraum_bis))}</td>
    <td>${esc(lehrerName(q.fahrlehrer_id))}</td>
    <td class="zahlspalte">${q.ist >= q.soll ? `<span class="marke-pill gruen">${q.ist} von ${q.soll}</span>` : `<span class="marke-pill rot">${q.ist} von ${q.soll}</span>`}</td>
    <td>${esc(new Date(q.bestaetigt_am).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }))}</td>
    <td>${esc(q.notiz || "")}</td></tr>`).join("")}</tbody></table>${!lehrerF && gefiltert.length > 15 && fristenParam("alle") !== "1" ? `<p class="leise klein"><a href="${pLinkFc({ alle: "1" })}">Alle ${gefiltert.length} Quittungen anzeigen</a></p>` : ""}</div>`;
}
// Nach einem Klick in der Stundenliste neu zeichnen, ohne dass die (am Handy waagrecht gewischte) Tabelle nach links springt
function fcNeuZeichnen() {
  const vorher = [...document.querySelectorAll("#ansicht .tabelle")].map((t) => t.scrollLeft);
  zeichne();
  document.querySelectorAll("#ansicht .tabelle").forEach((t, i) => { if (vorher[i]) t.scrollLeft = vorher[i]; });
}
function bindeFahrchecks(ziel) {
  bindeFcFilter(ziel);
  ziel.querySelectorAll("[data-fcabgabe]").forEach((b) => b.addEventListener("click", () => fcAbgabeDialog(b.dataset.fcabgabe)));
  ziel.querySelectorAll("[data-fcstatus]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true;
    const n = b.dataset.anzahl ? Number(b.dataset.anzahl) : null;
    if (await fcSetzeStatus(b.dataset.id, b.dataset.fcstatus, undefined, n)) { toast(b.dataset.fcstatus === "abgegeben" ? (n ? `${n} Fahrcheck${n === 1 ? "" : "s"} als abgegeben markiert ✓` : "Als abgegeben markiert ✓") : "Als fehlend markiert"); fcNeuZeichnen(); } else b.disabled = false;
  }));
  ziel.querySelectorAll("[data-fcnach]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true;
    // Nachgereicht vom Büro: alle gebuchten Fahrchecks sind jetzt da
    const t = S.termine.find((x) => x.id === b.dataset.fcnach), voll = t ? KR.fcGebucht(fcTermin(t)) : null;
    if (await fcSetzeStatus(b.dataset.fcnach, "abgegeben", KR.todayISO(), voll)) { toast("Als nachgereicht eingetragen ✓"); fcNeuZeichnen(); } else b.disabled = false;
  }));
  ziel.querySelectorAll("[data-fcbearb]").forEach((b) => b.addEventListener("click", () => fcStundeDialog(b.dataset.fcbearb)));
}
function fcStundeDialog(id) {
  const t = S.termine.find((x) => x.id === id);
  if (!t) return;
  const ft = fcTermin(t);
  const typ = fcTyp(ft);
  const status = t.buero_fc_status || "offen";
  const body = `<p><b>${esc(schuelerName(t.schueler_id) || t.interessent_name || "–")}</b>, ${esc(datumDE(t.datum))} ${esc(t.von || "")}${t.bis ? "–" + esc(t.bis) : ""}<br>
      <span class="leise">${esc(lehrerName(t.fahrlehrer_id))}, ${esc(ARTEN[t.art] || t.art)}, erwartet ${KR.fcErhalten(ft)} von ${KR.fcGebucht(ft)} Fahrcheck${KR.fcGebucht(ft) === 1 ? "" : "s"}, Vermerk des Fahrlehrers: ${esc(FC_TYP[typ][1])}</span></p>
    <div class="formular">
      <label>Status im Büro
        <select name="status">${Object.entries(FC_BUERO).map(([k, v]) => `<option value="${k}"${k === status ? " selected" : ""}>${esc(v[1])}</option>`).join("")}</select></label>
      <label>Nachgereicht am (leer = nicht nachgereicht)
        <input type="date" name="nach" value="${esc(t.buero_fc_nachgereicht_am || "")}"></label>
      ${fcAnzahlDa() && KR.fcGebucht(ft) >= 1 && !fcAusgefallen(ft) ? `<label>Abgegeben (nur bei „abgegeben“)
        <select name="anzahl"><option value="">wie vom Fahrlehrer vermerkt (${KR.fcFuersBuero(ft)})</option>${Array.from({ length: KR.fcGebucht(ft) }, (_, i) => KR.fcGebucht(ft) - i).map((n) => `<option value="${n}"${t.buero_fc_anzahl === n ? " selected" : ""}>${n} Fahrcheck${n === 1 ? "" : "s"}</option>`).join("")}</select></label>` : ""}
    </div>
    <p class="leise klein">Den Vermerk des Fahrlehrers (z. B. „1 FC vergessen“) ändert nur er selbst in seiner App; sonst würde seine Eingabe beim nächsten Abgleich überschrieben.</p>`;
  oeffneDialog("Fahrcheck ändern", body, async (form) => {
    const nach = form.nach.value;
    if (nach && !/^\d{4}-\d\d-\d\d$/.test(nach)) { toast("Bitte ein gültiges Datum wählen.", true); return false; }
    const anzahl = form.anzahl && form.anzahl.value !== "" ? Number(form.anzahl.value) : null;
    if (!(await fcSetzeStatus(id, form.status.value, nach || null, anzahl))) return false;
    toast("Gespeichert ✓");
    zeichne();
    return true;
  });
}
function fcAbgabeDialog(lehrerId) {
  const [von, bis] = fcPeriode();
  const r = fcFuerLehrer(lehrerId, von, bis);
  const zeilen = r.posten.map((p) => `<tr>
      <td class="zeitspalte">${esc(datumDE(p.datum))} ${esc(p.von || "")}</td>
      <td>${esc(schuelerName(p.sid) || "–")}${p.fc === "nachgereicht" ? ' <span class="marke-pill blau">nachgereicht</span>' : ""}${p.fehlt ? ` <span class="marke-pill gelb">${p.fehlt} vom Fahrlehrer als fehlend vermerkt</span>` : ""}</td>
      <td class="zahlspalte"><b>${p.n}</b></td>
      <td>${p.n ? `<label class="wahl"><input type="checkbox" name="fehlt" value="${esc(p.id)}"> fehlt</label>` : ""}</td></tr>`).join("");
  const body = `<p><b>${esc(lehrerName(lehrerId))}</b>, Zeitraum ${esc(datumDE(von))}–${esc(datumDE(bis))}</p>
    <div class="soll-ist">
      <div><div class="leise">Erwartet</div><div class="gross-zahl">${r.soll}</div></div>
      <label><div class="leise">Gezählt im Umschlag</div><input type="number" name="ist" min="0" max="999" inputmode="numeric" class="gross-eingabe" required></label>
      <div id="fcErgebnis" class="fc-ergebnis"></div>
    </div>
    <details${r.posten.length > 20 ? "" : " open"}><summary>Stunden im Zeitraum (${r.posten.length})</summary>
      <table class="tabelle"><thead><tr><th>Datum</th><th>Schüler</th><th class="zahlspalte">FC</th><th></th></tr></thead><tbody>${zeilen}</tbody></table></details>
    <div class="formular" style="margin-top:12px"><label class="voll">Notiz (optional)<input type="text" name="notiz" maxlength="200"></label></div>`;
  const dlg = oeffneDialog("Fahrcheck-Abgabe erfassen", body, async (form) => {
    const ist = Number(form.ist.value);
    if (form.ist.value === "" || !Number.isInteger(ist) || ist < 0) { toast("Bitte die gezählte Zahl eintragen.", true); return false; }
    const fehlend = [...form.querySelectorAll("input[name=fehlt]:checked")].map((c) => c.value);
    if (ist < r.soll && !fehlend.length && !(await bestaetige("Es fehlen Fahrchecks", `Es fehlen ${r.soll - ist}. Ohne Angabe, bei welchen Stunden, weiß der Fahrlehrer nicht, was fehlt. Trotzdem speichern?`, "Trotzdem speichern"))) return false;
    const res = await supa.from("fc_abgaben").insert({ fahrschule_id: S.fsId, fahrlehrer_id: lehrerId, zeitraum_von: von, zeitraum_bis: bis, soll: r.soll, ist, fehlend, notiz: (form.notiz.value || "").trim() || null, bestaetigt_von: S.user.id }).select("*");
    if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
    S.fcAbgaben.unshift(res.data[0]);
    // Büro-Status je Termin setzen: angekreuzt = fehlt, Rest = abgegeben. Nachgereichte im Soll (n > 0) auch: Erst mit dem Haken
    // zählt die Stunde im Paket (🗣 Serband 24.11.2026). Dieselbe Stunde kann zweimal in der Liste stehen (gefahren und nachgereicht).
    const ids = [...new Set(r.posten.filter((p) => p.n).map((p) => p.id))];
    const ok = ids.filter((id) => !fehlend.includes(id));
    // Bewusst ohne aktualisiert_am: sonst hält die Fahrlehrer-App die Zeile für neuer und überschreibt
    // ihre eigenen, vielleicht noch nicht hochgeladenen Fahrcheck-Vermerke.
    // W19 (Lohn folgt Fahrcheck-Abgabe): die bestätigte Zahl je Stunde mitschreiben (buero_fc_anzahl). Sonst zählte eine Stunde mit
    // „1 FC vergessen“, die später als nachgereicht vermerkt wird, schon voll, bevor der Fahrcheck im Büro ist.
    // Dieselbe Stunde zweimal (gefahren und nachgereicht): die größere Zahl. Ohne Spalte (alte Datenbank) wie bisher.
    const nJe = {};
    r.posten.forEach((p) => { if (p.n && ok.includes(p.id)) nJe[p.id] = Math.max(nJe[p.id] || 0, p.n); });
    // Prüfer Büro: eine vorher einzeln gewählte größere Zahl („2 abgegeben“) nicht wieder verkleinern
    S.termine.forEach((t) => { if (nJe[t.id] && t.buero_fc_status === "abgegeben" && t.buero_fc_anzahl != null) nJe[t.id] = Math.max(nJe[t.id], Number(t.buero_fc_anzahl) || 0); });
    const gruppen = {};
    ok.forEach((id) => { const k = fcAnzahlDa() ? String(nJe[id]) : "-"; (gruppen[k] = gruppen[k] || []).push(id); });
    let a = { error: null };
    const geschrieben = new Set(); // Prüfer Daten: nur wirklich gespeicherte Gruppen gleich in die Anzeige
    for (const [k, gIds] of Object.entries(gruppen)) {
      const upd = k === "-" ? { buero_fc_status: "abgegeben" } : { buero_fc_status: "abgegeben", buero_fc_anzahl: Number(k) };
      const x = await supa.from("kalender_termine").update(upd).in("id", gIds);
      if (x.error) { a = x; break; }
      gIds.forEach((id) => geschrieben.add(id));
    }
    // „fehlt“ ohne altes Nachreich-Datum, wie beim Knopf „Fehlt“ (fcSetzeStatus); die Zahl leert der Trigger
    const b = fehlend.length ? await supa.from("kalender_termine").update({ buero_fc_status: "fehlt", buero_fc_nachgereicht_am: null }).in("id", fehlend) : { error: null };
    if (a.error || b.error) toast("Quittung gespeichert, aber der Status einzelner Stunden nicht: " + (a.error || b.error).message, true);
    else toast(ist >= r.soll ? `Abgabe bestätigt: ${ist} von ${r.soll} ✓` : `Abgabe gespeichert: ${r.soll - ist} Fahrcheck${r.soll - ist === 1 ? "" : "s"} fehlen`);
    // Richter W13 (Kann 1): „fehlt“ leert in der Datenbank die Zahl (Trigger) und das Nachreich-Datum (Update oben), hier gleich mit
    S.termine.forEach((t) => { if (geschrieben.has(t.id)) { t.buero_fc_status = "abgegeben"; if (fcAnzahlDa() && nJe[t.id]) t.buero_fc_anzahl = nJe[t.id]; } if (fehlend.includes(t.id)) { t.buero_fc_status = "fehlt"; if ("buero_fc_anzahl" in t) t.buero_fc_anzahl = null; t.buero_fc_nachgereicht_am = null; } });
    zeichne();
    return true;
  }, "Abgabe bestätigen");
  const feld = dlg.querySelector("input[name=ist]");
  const zeig = () => {
    const e = dlg.querySelector("#fcErgebnis");
    if (feld.value === "") { e.textContent = ""; e.className = "fc-ergebnis"; return; }
    const ist = Number(feld.value);
    if (ist === r.soll) { e.textContent = "✓ Stimmt genau"; e.className = "fc-ergebnis gut"; }
    else if (ist < r.soll) { e.textContent = `Es fehlen ${r.soll - ist}. Bitte unten die Stunden ankreuzen.`; e.className = "fc-ergebnis schlecht"; dlg.querySelector("details").open = true; }
    else { e.textContent = `${ist - r.soll} mehr als erwartet (z. B. nachgereicht). Bitte in der Notiz vermerken.`; e.className = "fc-ergebnis schlecht"; }
  };
  feld.addEventListener("input", zeig);
  feld.focus();
}

/* ---------- Verkäufe & Provision ---------- */
const V_TYP = { akademie: "Fahr-Akademie", simulator: "Simulator-Flat" };
const V_STATUS = { empfohlen: ["gelb", "empfohlen"], zugangsdaten_ausgegeben: ["blau", "Zugang ausgegeben"], bezahlt: ["gruen", "bezahlt"], storniert: ["", "storniert"] };
function vkKonfig() { return ((S.fs && S.fs.konfiguration) || {}).akademieVermittlung || {}; }
function vkVorschlag(typ) {
  // Eine Stelle für Preise: Steht Simulator oder Lernapp genau einmal in der Preisliste, gilt dieser Preis (auch nach einer Preisrunde)
  if (S.preise && typeof prPositionen === "function") {
    const pos = [...prPositionen().values()].filter((z) => z[0].art === (typ === "simulator" ? "simulator" : "lernapp"));
    const z = pos.length === 1 ? prZeileAm(pos[0], KR.todayISO()) : null;
    if (z && z.betrag_cent != null && (typ !== "simulator" || z.einheit === "flat")) // verkauft wird die Flat, nie der Preis einer Sitzung
      return z.betrag_cent / 100;
  }
  const c = vkKonfig();
  const b = typ === "simulator" ? c.betragSimulator : c.betragAkademie;
  return b != null && b !== "" ? Number(b) : (typ === "akademie" ? 100 : 149); // Akademie 100 € (Serband 08.10.2026), Simulator-Flat 149 € (Webseite)
}
// Werkstatt 12: Ein Verkauf durch das Büro (oder ein alter Eintrag ohne Fahrlehrer) zählt nie als Provision für eine Person.
// Die Datenbank verlangt eine Fahrlehrer-ID; darum steht dort die ID des Büro-Nutzers und aufteilung.keine_provision = true.
function istKeineProvision(e) { return !!e && (!e.fahrlehrer_id || !!(e.aufteilung && e.aufteilung.keine_provision === true)); }
function vkLehrerId(e) { return istKeineProvision(e) ? null : e.fahrlehrer_id; }
// W45b: Monat nach Berliner Zeit (ein Zeitstempel „…-11-30T23:30:00Z“ ist schon der 1. Dezember). Reines Datum bleibt, wie es ist.
const _monatBerlin = (() => { try { return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit" }); } catch (e) { return null; } })();
function monatVon(iso) {
  const s = String(iso || "");
  if (!/T\d/.test(s) || !_monatBerlin) return s.slice(0, 7);
  const d = new Date(s);
  if (isNaN(d.getTime())) return s.slice(0, 7);
  const t = _monatBerlin.formatToParts(d), j = (t.find((x) => x.type === "year") || {}).value, m = (t.find((x) => x.type === "month") || {}).value;
  return j && m ? j + "-" + m : s.slice(0, 7);
}
// Wann bezahlt: bezahlt_am (W45b, setzt die Datenbank selbst), sonst wie bisher aktualisiert_am (ohne die neue Spalte)
function vkBezahltAm(v) { return (v && (v.bezahlt_am || v.aktualisiert_am || v.erstellt_am)) || ""; }
function renderVerkaeufe() {
  const monat = /^\d{4}-\d\d$/.test(fristenParam("monat")) ? fristenParam("monat") : KR.todayISO().slice(0, 7);
  const lehrerF = fristenParam("lehrer");
  const statusF = fristenParam("status");
  let liste = S.verkaeufe.filter((v) => monatVon(v.erstellt_am) === monat || (v.status === "bezahlt" && monatVon(vkBezahltAm(v)) === monat) || (v.status !== "bezahlt" && v.status !== "storniert"));
  if (lehrerF) liste = liste.filter((v) => vkLehrerId(v) === lehrerF);
  if (statusF) liste = liste.filter((v) => v.status === statusF);
  const bezahltMonat = S.verkaeufe.filter((v) => v.status === "bezahlt" && monatVon(vkBezahltAm(v)) === monat);
  const umsatz = bezahltMonat.reduce((a, v) => a + Number(v.betrag || 0), 0);
  const provOffen = S.provisionen.filter((p) => p.status === "offen");
  const offenSumme = provOffen.reduce((a, p) => a + Number(p.betrag || 0), 0);
  const monate = [...new Set([KR.todayISO().slice(0, 7), ...S.verkaeufe.map((v) => monatVon(v.erstellt_am)), ...S.verkaeufe.filter((v) => v.status === "bezahlt").map((v) => monatVon(vkBezahltAm(v)))])].sort().reverse().slice(0, 12);
  const monatName = (m) => KR.parseISO(m + "-01").toLocaleDateString("de-DE", { month: "long", year: "numeric" });
  const zeilen = liste.map((v) => {
    const [sf, st] = V_STATUS[v.status] || ["", v.status];
    const anteil = v.aufteilung && v.aufteilung.fahrlehrer != null ? euro(v.aufteilung.fahrlehrer) : "–";
    const knoepfe = [];
    if (v.status === "empfohlen") knoepfe.push(`<button class="knopf klein" data-vzugang="${esc(v.id)}" type="button">Zugang ausgegeben</button>`);
    if (v.status !== "bezahlt" && v.status !== "storniert") knoepfe.push(`<button class="knopf klein haupt" data-vbezahlt="${esc(v.id)}" type="button">Bezahlt</button>`);
    if (v.status === "storniert") knoepfe.push(`<button class="knopf klein" data-vwieder="${esc(v.id)}" type="button">Wieder öffnen</button>`);
    if (v.status !== "storniert") knoepfe.push(`<button class="knopf klein" data-vstorno="${esc(v.id)}" type="button">${v.status === "bezahlt" ? "Zurücknehmen" : "Stornieren"}</button>`);
    return `<tr>
      <td><b>${esc(v.schueler_name || schuelerName(v.schueler_id))}</b><div class="unter">${esc(datumDE(String(v.erstellt_am).slice(0, 10)))}, ${istKeineProvision(v) ? "Büro (keine Provision)" : "von " + esc(v.fahrlehrer_name || lehrerName(v.fahrlehrer_id))}</div></td>
      <td><span class="marke-pill ${v.typ === "simulator" ? "blau" : "gruen"}">${esc(V_TYP[v.typ] || v.typ)}</span></td>
      <td><span class="marke-pill ${sf}">${esc(st)}</span></td>
      <td class="zahlspalte">${v.betrag != null ? euro(v.betrag) : "–"}</td>
      <td class="zahlspalte nur-breit">${anteil}</td>
      <td class="aktionen"><div class="aktionen-box">${knoepfe.join("")}</div></td></tr>`;
  }).join("");
  const provProLehrer = {};
  for (const p of provOffen) provProLehrer[p.fahrlehrer_id] = (provProLehrer[p.fahrlehrer_id] || 0) + Number(p.betrag || 0);
  const provZeilen = Object.entries(provProLehrer).map(([id, sum]) => `<tr><td><b>${esc(lehrerName(id))}</b></td>
    <td class="zahlspalte">${S.provisionen.filter((p) => p.status === "offen" && p.fahrlehrer_id === id).length}</td><td class="zahlspalte"><b>${euro(sum)}</b></td>
    <td class="aktionen"><div class="aktionen-box"><button class="knopf klein" data-pausz="${esc(id)}" type="button">Als ausgezahlt markieren</button></div></td></tr>`).join("");
  const c = vkKonfig();
  const splitText = KR.aufteilung(100, c.splitKollege)
    ? (istAdmin() ? `Aufteilung je Verkauf: Fahrlehrer ${c.splitKollege.fahrlehrer} %, Fahrschule ${c.splitKollege.fahrschule} %, Plattform ${c.splitKollege.plattform} %, Akademie ${c.splitKollege.akademie} %.`
      : `Provision für den vermittelnden Fahrlehrer: ${c.splitKollege.fahrlehrer} % des Betrags.`)
    : "Die Aufteilung (Fahrlehrer, Fahrschule, Betreiber) ist noch nicht festgelegt. Bis dahin wird nur der Betrag gespeichert, ohne Provision.";
  const sel = (id, opts) => `<select class="suche" id="${id}">${opts}</select>`;
  return `<div class="kacheln">
      <div class="kachel gruen"><div class="wert">${bezahltMonat.length}</div><div class="name">verkauft (bezahlt) im ${esc(monatName(monat))}</div></div>
      <div class="kachel"><div class="wert">${euro(umsatz)}</div><div class="name">Umsatz Akademie & Simulator</div></div>
      <div class="kachel gold"><div class="wert">${euro(offenSumme)}</div><div class="name">Provision an Fahrlehrer offen</div></div>
      <div class="kachel${S.verkaeufe.filter((v) => v.status === "empfohlen").length ? " rot" : ""}"><div class="wert">${S.verkaeufe.filter((v) => v.status === "empfohlen").length}</div><div class="name">neue Empfehlungen</div></div>
    </div>
    <div class="karte">
      <div class="karte-kopf"><div class="knopfreihe">
        ${sel("vMonat", monate.map((m) => `<option value="${m}"${m === monat ? " selected" : ""}>${esc(monatName(m))}</option>`).join(""))}
        ${sel("vLehrer", `<option value="">Alle Fahrlehrer</option>` + S.lehrer.map((l) => `<option value="${esc(l.id)}"${l.id === lehrerF ? " selected" : ""}>${esc(l.name || l.email)}</option>`).join(""))}
        ${sel("vStatus", `<option value="">Alle Stände</option>` + Object.entries(V_STATUS).map(([k, [, n]]) => `<option value="${k}"${k === statusF ? " selected" : ""}>${n}</option>`).join(""))}
      </div><button class="knopf haupt" id="vNeu" type="button">+ Verkauf erfassen</button></div>
      <p class="leise klein">Fahrlehrer empfehlen in ihrer App („Akademie empfehlen“, „Simulator empfehlen“). Hier sieht das Büro, von wem es kam, gibt den Zugang aus und trägt die Zahlung ein. Bei „bezahlt“ wird die Provision des Fahrlehrers automatisch gebucht. Verkäufe durch das Büro bringen keine Provision.</p>
      ${liste.length ? `<table class="tabelle" data-csv="Verkaeufe"><thead><tr><th>Schüler</th><th>Was</th><th>Stand</th><th class="zahlspalte">Betrag</th><th class="zahlspalte nur-breit">Provision</th><th></th></tr></thead><tbody>${zeilen}</tbody></table>` : `<p class="leer">Keine Verkäufe in dieser Auswahl.</p>`}
      <p class="leise klein">${esc(splitText)}</p>
    </div>
    <div class="karte"><div class="karte-kopf"><h2>Offene Provisionen der Fahrlehrer</h2>${typeof luProvisionDialog === "function" ? '<button class="knopf" id="pvNeu" type="button">+ Provision von Hand</button>' : ""}</div>
      ${provZeilen ? `<table class="tabelle" data-csv="Offene Provisionen"><thead><tr><th>Fahrlehrer</th><th class="zahlspalte">Einträge</th><th class="zahlspalte">Summe</th><th></th></tr></thead><tbody>${provZeilen}</tbody></table>` : `<p class="leer">Keine offenen Provisionen.</p>`}
    </div>`;
}
function bindeVerkaeufe(ziel) {
  ziel.querySelector("#vMonat").addEventListener("change", (e) => setzeFilter("verkaeufe", { monat: e.target.value }));
  ziel.querySelector("#vLehrer").addEventListener("change", (e) => setzeFilter("verkaeufe", { lehrer: e.target.value }));
  ziel.querySelector("#vStatus").addEventListener("change", (e) => setzeFilter("verkaeufe", { status: e.target.value }));
  ziel.querySelector("#vNeu").addEventListener("click", verkaufNeuDialog);
  ziel.querySelectorAll("[data-vzugang]").forEach((b) => b.addEventListener("click", () => verkaufStatus(b.dataset.vzugang, { status: "zugangsdaten_ausgegeben" }, "Zugang als ausgegeben vermerkt")));
  ziel.querySelectorAll("[data-vbezahlt]").forEach((b) => b.addEventListener("click", () => verkaufBezahltDialog(b.dataset.vbezahlt)));
  ziel.querySelectorAll("[data-vwieder]").forEach((b) => b.addEventListener("click", () => verkaufWiederOeffnen(b.dataset.vwieder)));
  ziel.querySelectorAll("[data-vstorno]").forEach((b) => b.addEventListener("click", () => verkaufStorno(b.dataset.vstorno)));
  ziel.querySelectorAll("[data-pausz]").forEach((b) => b.addEventListener("click", () => provisionAusgezahlt(b.dataset.pausz)));
}
async function verkaufStatus(id, werte, meldung) {
  werte.aktualisiert_am = new Date().toISOString();
  const res = await supa.from("fahrschule_empfehlungen").update(werte).eq("id", id).select("*");
  if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return null; }
  const i = S.verkaeufe.findIndex((v) => v.id === id);
  if (i >= 0) S.verkaeufe[i] = res.data[0];
  if (meldung) { toast(meldung); zeichne(); }
  return res.data[0];
}
function verkaufBezahltDialog(id) {
  const v = S.verkaeufe.find((x) => x.id === id);
  if (!v) return;
  const split = vkKonfig().splitKollege;
  const body = `<p>${esc(V_TYP[v.typ] || v.typ)} für <b>${esc(v.schueler_name || schuelerName(v.schueler_id))}</b>${istKeineProvision(v) ? "" : ", vermittelt von " + esc(v.fahrlehrer_name || lehrerName(v.fahrlehrer_id))}.</p>
    <div class="formular"><label>Bezahlter Betrag (€)<input type="number" name="betrag" min="0" step="1" value="${vkVorschlag(v.typ)}" required></label></div>
    <div id="vSplit" class="split"></div>`;
  const dlg = oeffneDialog("Zahlung eintragen", body, async (form) => {
    const betrag = Number(form.betrag.value);
    if (!(betrag >= 0) || form.betrag.value === "") { toast("Bitte den Betrag eintragen.", true); return false; }
    const keine = istKeineProvision(v);
    const auf = keine ? { keine_provision: true } : KR.aufteilung(betrag, split);
    const neu = await verkaufStatus(id, { status: "bezahlt", betrag, aufteilung: auf });
    if (!neu) return false;
    // Je bezahltem Verkauf mit Provision genau eine nicht stornierte Provision (B1). Die Tabelle provisionen kennt den
    // Verkauf nicht – darum zählen: so bekommt auch ein zweiter Verkauf gleicher Art seine Provision, und nach
    // „Zurücknehmen → Wieder öffnen → Bezahlt“ wird sie neu gebucht (die alte ist storniert).
    let gebucht = false, fehler = false;
    if (auf && auf.fahrlehrer > 0) {
      // Frisch vom Server: ein zweiter Büro-PC könnte dieselbe Zahlung gerade gebucht haben
      try {
        const fr = await supa.from("provisionen").select("*").eq("schueler_id", v.schueler_id).eq("typ", v.typ).eq("fahrlehrer_id", v.fahrlehrer_id);
        if (!fr.error && Array.isArray(fr.data)) { const ids = new Set(fr.data.map((p) => p.id)); S.provisionen = fr.data.concat(S.provisionen.filter((p) => !ids.has(p.id) && !(p.schueler_id === v.schueler_id && p.typ === v.typ && p.fahrlehrer_id === v.fahrlehrer_id))); }
      } catch (e) {}
      const gleich = (x) => !!x.schueler_id && x.schueler_id === v.schueler_id && x.typ === v.typ && x.fahrlehrer_id === v.fahrlehrer_id;
      const bezahlt = S.verkaeufe.filter((x) => gleich(x) && x.status === "bezahlt" && x.aufteilung && Number(x.aufteilung.fahrlehrer) > 0).length;
      const gueltig = S.provisionen.filter((p) => gleich(p) && p.status !== "storniert").length;
      if (gueltig < bezahlt) {
        const res = await supa.from("provisionen").insert({ fahrlehrer_id: v.fahrlehrer_id, fahrschule_id: S.fsId, typ: v.typ, schueler_id: v.schueler_id, betrag: auf.fahrlehrer, status: "offen" }).select("*");
        if (res.error || !res.data || !res.data.length) { fehler = true; toast("Zahlung gespeichert, Provision aber nicht: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); }
        else { S.provisionen.unshift(res.data[0]); gebucht = true; }
      }
    }
    if (v.typ === "simulator" && v.schueler_id) await supa.from("schueler").update({ hat_simulator: true }).eq("id", v.schueler_id);
    if (!fehler) toast(gebucht ? `Bezahlt. Provision ${euro(auf.fahrlehrer)} für ${lehrerName(v.fahrlehrer_id)} gebucht.`
      : (!istKeineProvision(v) && auf && auf.fahrlehrer > 0 ? "Bezahlt eingetragen. Die Provision dafür ist schon gebucht." : "Bezahlt eingetragen"));
    zeichne();
    return true;
  }, "Bezahlt speichern");
  const feld = dlg.querySelector("input[name=betrag]");
  const zeig = () => {
    const box = dlg.querySelector("#vSplit");
    if (istKeineProvision(v)) { box.innerHTML = `<p class="leise klein">Direktverkauf durch das Büro: keine Provision.</p>`; return; }
    const a = KR.aufteilung(Number(feld.value || 0), split);
    box.innerHTML = a ? `<table class="tabelle"><tbody>
        <tr><td>${esc(v.fahrlehrer_name || lehrerName(v.fahrlehrer_id))} (Provision)</td><td class="zahlspalte"><b>${euro(a.fahrlehrer)}</b></td></tr>
        <tr><td>Fahrschule</td><td class="zahlspalte">${euro(a.fahrschule)}</td></tr>
        ${istAdmin() ? `<tr><td>Plattform</td><td class="zahlspalte">${euro(a.plattform)}</td></tr><tr><td>Akademie</td><td class="zahlspalte">${euro(a.akademie)}</td></tr>` : ""}
      </tbody></table>` : `<p class="leise klein">Aufteilung noch nicht festgelegt: Betrag wird gespeichert, Provision nicht.</p>`;
  };
  feld.addEventListener("input", zeig);
  zeig();
}
async function verkaufStorno(id) {
  const v = S.verkaeufe.find((x) => x.id === id);
  if (!v) return;
  const war = v.status === "bezahlt";
  if (!(await bestaetige(war ? "Zahlung zurücknehmen?" : "Empfehlung stornieren?", war ? "Betrag und Aufteilung werden zurückgesetzt. Eine schon gebuchte Provision bitte bei „Offene Provisionen“ prüfen." : "Die Empfehlung wird als storniert markiert.", "Ja"))) return;
  const neu = await verkaufStatus(id, { status: "storniert", betrag: null, aufteilung: istKeineProvision(v) ? { keine_provision: true } : null }, war ? "Zurückgenommen" : "Storniert");
  if (!neu) return;
  // Nur eine bezahlte Zahlung hat eine Provision. Davon fällt genau EINE noch nicht ausgezahlte weg (bei zwei
  // Verkäufen gleicher Art bleibt die andere stehen); ist keine mehr offen, aber schon ausgezahlt, wird das gemeldet.
  if (!war || !v.aufteilung || !(Number(v.aufteilung.fahrlehrer) > 0)) return;
  const passend = S.provisionen.filter((p) => !!p.schueler_id && p.schueler_id === v.schueler_id && p.typ === v.typ && p.fahrlehrer_id === v.fahrlehrer_id);
  const offen = passend.filter((p) => p.status === "offen");
  const eine = offen.find((p) => Number(p.betrag) === Number(v.aufteilung.fahrlehrer)) || offen[0];
  if (eine) {
    const res = await supa.from("provisionen").update({ status: "storniert" }).eq("id", eine.id).select("id");
    if (res.error || !res.data || !res.data.length) toast("Zahlung zurückgenommen, Provision aber nicht: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true);
    else { eine.status = "storniert"; zeichne(); }
  } else if (passend.some((p) => p.status === "ausgezahlt")) toast("Achtung: Die Provision wurde schon ausgezahlt und muss mit dem Fahrlehrer geklärt werden.", true);
}
async function verkaufWiederOeffnen(id) {
  await verkaufStatus(id, { status: "empfohlen" }, "Wieder geöffnet");
}
async function provisionAusgezahlt(lehrerId) {
  const offen = S.provisionen.filter((p) => p.status === "offen" && p.fahrlehrer_id === lehrerId);
  const summe = offen.reduce((a, p) => a + Number(p.betrag || 0), 0);
  if (!(await bestaetige("Provision ausgezahlt?", `${euro(summe)} an ${lehrerName(lehrerId)} (${offen.length === 1 ? "1 Eintrag" : offen.length + " Einträge"}) als ausgezahlt markieren?`, "Ja, ausgezahlt"))) return;
  // W45b: nur Zeilen, die in der Datenbank noch „offen“ sind (ein zweiter Büro-PC kann eine inzwischen storniert haben);
  // Betrag und Anzahl aus den Zeilen, die wirklich geändert wurden.
  const res = await supa.from("provisionen").update({ status: "ausgezahlt" }).in("id", offen.map((p) => p.id)).eq("status", "offen").select("id,betrag,status");
  if (res.error) { toast("Nicht gespeichert: " + dbFehlerText(res.error), true); return; }
  const geaendert = new Set((res.data || []).map((r) => r.id));
  const betroffen = offen.filter((p) => geaendert.has(p.id));
  const istSumme = (res.data || []).reduce((a, r) => a + Number(r.betrag || 0), 0);
  betroffen.forEach((p) => { p.status = "ausgezahlt"; });
  zeichne();
  if (!betroffen.length) { toast("Nichts geändert: Diese Provisionen sind nicht mehr offen. Bitte Seite neu laden.", true); return; }
  const anders = betroffen.length !== offen.length;
  toastUndo(`${euro(istSumme)} als ausgezahlt vermerkt${anders ? ` (${betroffen.length} von ${offen.length}, der Rest war nicht mehr offen)` : ""}`, async () => {
    const r = await supa.from("provisionen").update({ status: "offen" }).in("id", betroffen.map((p) => p.id)).eq("status", "ausgezahlt").select("id");
    if (r.error) { toast("Rückgängig ging nicht: " + dbFehlerText(r.error), true); return; }
    const zurueck = new Set((r.data || []).map((x) => x.id));
    betroffen.forEach((p) => { if (zurueck.has(p.id)) p.status = "offen"; });
    toast(zurueck.size === betroffen.length ? "Wieder offen" : `${zurueck.size} von ${betroffen.length} wieder offen`, zurueck.size !== betroffen.length); zeichne();
  });
}
function verkaufNeuDialog() {
  const body = `<div class="formular">
      <label class="voll">Schüler<select name="schueler_id" required><option value="">– bitte wählen –</option>${schuelerOptionen("")}</select></label>
      <label>Was<select name="typ"><option value="akademie">Fahr-Akademie</option><option value="simulator">Simulator-Flat</option></select></label>
      <label>Verkauft von<select name="fahrlehrer_id"><option value="">Büro (keine Provision)</option>${S.lehrer.map((l) => `<option value="${esc(l.id)}">${esc(l.name || l.email)}</option>`).join("")}</select></label>
    </div>`;
  oeffneDialog("Verkauf erfassen", body, async (form) => {
    const d = Object.fromEntries(new FormData(form).entries());
    if (!d.schueler_id) { toast("Bitte einen Schüler wählen.", true); return false; }
    const doppelt = S.verkaeufe.find((v) => v.schueler_id === d.schueler_id && v.typ === d.typ && v.status !== "storniert");
    if (doppelt && !(await bestaetige("Schon vorhanden", `Für diesen Schüler gibt es schon einen Eintrag (${(V_STATUS[doppelt.status] || ["", doppelt.status])[1]}). Trotzdem neu anlegen?`, "Ja"))) return false;
    // „Büro (keine Provision)“: die Datenbank verlangt eine Fahrlehrer-ID (NOT NULL). Darum die eigene ID des angemeldeten
    // Büro-Nutzers und sein Profilname; das Kennzeichen in aufteilung sorgt dafür, dass nie eine Provision daraus wird.
    const keine = !d.fahrlehrer_id;
    const eigenId = S.user && S.user.id;
    if (keine && !eigenId) { toast("Nicht angemeldet. Bitte neu anmelden.", true); return false; }
    const res = await supa.from("fahrschule_empfehlungen").insert({
      fahrschule_id: S.fsId, schueler_id: d.schueler_id, schueler_name: schuelerName(d.schueler_id), typ: d.typ, status: "empfohlen",
      fahrlehrer_id: keine ? eigenId : d.fahrlehrer_id,
      fahrlehrer_name: keine ? ((S.profil && S.profil.name) || (S.user && S.user.email) || "Büro") : lehrerName(d.fahrlehrer_id),
      ...(keine ? { aufteilung: { keine_provision: true } } : {}),
    }).select("*");
    if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
    S.verkaeufe.unshift(res.data[0]);
    toast("Verkauf erfasst"); zeichne(); return true;
  });
}

/* ---------- Zahlen (für die Fahrschul-Leitung) ---------- */
function letzteMonate(n) {
  const out = [], d = KR.parseISO(KR.todayISO().slice(0, 7) + "-01");
  for (let i = n - 1; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); out.push(KR.dateISO(x).slice(0, 7)); }
  return out;
}
function monatKurz(m) { return KR.parseISO(m + "-01").toLocaleDateString("de-DE", { month: "short" }).replace(".", ""); }
// Praxis-Ergebnisse aus beiden Quellen (Fahrlehrer-App und Prüfungstafel), je Schüler und Tag nur einmal
function praxisErgebnisse() {
  const map = {};
  for (const e of S.pruefungen) {
    if ((e.payload || {}).b197) continue; // B197-Schaltkompetenz ist keine Praxisprüfung (wie in der App)
    const ok = e.result === "pass" || e.result === "bestanden", nein = e.result === "fail" || e.result === "nicht_bestanden";
    if ((ok || nein) && e.datum) map[e.schueler_id + "|" + e.datum] = { datum: e.datum, ok };
  }
  for (const p of S.pruefungstermine) {
    if (p.art !== "praxis" || (p.status !== "bestanden" && p.status !== "nicht_bestanden")) continue;
    map[p.schueler_id + "|" + p.datum] = { datum: p.datum, ok: p.status === "bestanden" };
  }
  return Object.values(map);
}
function saeulenSVG(punkte, opt) {
  // punkte: [{x, wert, text, tip}] – eine Reihe, eine Farbe, Grundlinie bei 0
  const B = 720, H = 240, unten = 28, oben = 22, max = Math.max(opt.max || 0, ...punkte.map((p) => p.wert || 0), 1);
  const breite = B / punkte.length, balken = Math.min(breite * 0.6, 44);
  const y = (v) => H - unten - (v / max) * (H - unten - oben);
  const fmt = (v) => (opt.max === 100 ? Math.round(v) + " %" : String(Math.round(v * 10) / 10).replace(".", ","));
  const linien = [0, 0.5, 1].map((f) => `<line x1="0" x2="${B}" y1="${y(max * f)}" y2="${y(max * f)}" class="d-gitter"/>${f ? `<text x="2" y="${y(max * f) - 4}" class="d-skala">${fmt(max * f)}</text>` : ""}`).join("");
  const saeulen = punkte.map((p, i) => {
    const cx = breite * i + breite / 2;
    const hoch = p.wert == null ? 0 : Math.max(H - unten - y(p.wert), p.wert > 0 ? 3 : 0);
    const rect = !p.wert ? "" : `<path class="d-balken" d="M${cx - balken / 2},${H - unten} v${-Math.max(hoch - 4, 0)} q0,-4 4,-4 h${balken - 8} q4,0 4,4 v${Math.max(hoch - 4, 0)} z"/>`;
    const label = p.zeigen && p.wert != null ? `<text x="${cx}" y="${y(p.wert) - 7}" class="d-wert">${esc(p.text)}</text>` : "";
    return `<g class="d-punkt${p.link ? " klickbar" : ""}" tabindex="0" data-tip="${esc(p.tip)}"${p.link ? ` data-link="${esc(p.link)}" role="link"` : ""}><rect x="${breite * i}" y="0" width="${breite}" height="${H}" fill="transparent"/>${rect}${label}<text x="${cx}" y="${H - 8}" class="d-achse">${esc(p.x)}</text></g>`;
  }).join("");
  return `<svg viewBox="0 0 ${B} ${H}" class="diagramm" role="img" aria-label="${esc(opt.titel)}">${linien}${saeulen}</svg>`;
}
function balkenListe(zeilen, max) {
  max = Math.max(max || 0, ...zeilen.map((z) => z.wert), 1);
  return `<div class="hbalken">${zeilen.map((z) => `<div class="hb-zeile${z.link ? " klickbar" : ""}" data-tip="${esc(z.tip)}" tabindex="0"${z.link ? ` data-link="${esc(z.link)}" role="link"` : ""}>
    <span class="hb-name">${esc(z.name)}</span><span class="hb-spur"><span class="hb-balken" style="width:${(z.wert / max) * 100}%"></span></span><span class="hb-wert">${esc(z.text)}</span></div>`).join("")}</div>`;
}
function tabelleAus(kopf, zeilen, csvName) {
  return `<details class="als-tabelle"><summary>Als Tabelle</summary><table class="tabelle"${csvName ? ` data-csv="${esc(csvName)}"` : ""}><thead><tr>${kopf.map((k, i) => `<th${i ? ' class="zahlspalte"' : ""}>${esc(k)}</th>`).join("")}</tr></thead><tbody>${zeilen.map((z) => `<tr>${z.map((v, i) => `<td${i ? ' class="zahlspalte"' : ""}>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></details>`;
}
/* Zahlen: jeder Balken und jede Kachel ist anklickbar und führt zu einer Detailseite
   (🗣 Serband 13.10.2026: „wer hat bestanden, wer nicht, in welchem Zeitraum“). Filter: Zeitraum, Klasse, Fahrlehrer. */
const DATEN_TAGE = 400; // so weit zurück werden Termine und Prüfungstafel geladen
function zahlenFilter() {
  const zr = /^\d{4}$/.test(fristenParam("zr") || "") ? fristenParam("zr") : "12";
  return { zr, klasse: fristenParam("klasse") || "", lehrer: fristenParam("lehrer") || "" };
}
function zahlenMonate(zr) {
  if (zr === "12") return letzteMonate(12);
  return Array.from({ length: 12 }, (_, i) => `${zr}-${String(i + 1).padStart(2, "0")}`);
}
function zLink(werte) {
  const f = zahlenFilter(), p = new URLSearchParams();
  const alle = Object.assign({ zr: f.zr === "12" ? "" : f.zr, klasse: f.klasse, lehrer: f.lehrer }, werte);
  for (const [k, v] of Object.entries(alle)) if (v) p.set(k, v);
  const q = p.toString();
  return "#zahlen" + (q ? "?" + q : "");
}
// Monat der Anmeldung: Vertragsdatum, sonst Ausbildungsbeginn aus der Fahrlehrer-App (TT.MM.JJJJ).
// Nicht der Tag der Eingabe im Kompass: beim ersten Übertragen wären sonst alle im selben Monat.
function anmeldeDatum(x) {
  if (x.vertrag_am) return String(x.vertrag_am).slice(0, 10);
  const b = x.ausbildung && String(x.ausbildung.beginn || "").match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  return b ? `${b[3]}-${b[2].padStart(2, "0")}-${b[1].padStart(2, "0")}` : "";
}
function schuelerPasst(x, f) {
  return (!f.klasse || klasseVon(x) === f.klasse) && (!f.lehrer || x.fahrlehrer_id === f.lehrer);
}
// Termin passt zum Filter: Fahrlehrer des Termins, Klasse über den Schüler (Interessenten nur ohne Klassenfilter)
function terminPasst(t, f) {
  if (f.lehrer && t.fahrlehrer_id !== f.lehrer) return false;
  if (!f.klasse) return true;
  const x = t.schueler_id && S.schueler.find((y) => y.id === t.schueler_id);
  return !!x && klasseVon(x) === f.klasse;
}
// Prüfungsergebnisse (Praxis: App und Tafel, Theorie: Tafel), je Schüler, Art und Tag nur einmal
function pruefErgebnisse(art) {
  const map = {};
  if (art === "praxis") for (const e of S.pruefungen) {
    if ((e.payload || {}).b197) continue; // B197-Schaltkompetenz ist keine Praxisprüfung (wie in der App)
    const ok = e.result === "pass" || e.result === "bestanden", nein = e.result === "fail" || e.result === "nicht_bestanden";
    if ((ok || nein) && e.datum) map[e.schueler_id + "|" + e.datum] = { datum: e.datum, ok, schueler_id: e.schueler_id, fahrlehrer_id: e.fahrlehrer_id || null, klasse: null, pruefer: String(e.pruefer || (e.payload || {}).pruefer || "").trim() || null, quelle: "App" };
  }
  for (const p of S.pruefungstermine) {
    if (p.art !== art || (p.status !== "bestanden" && p.status !== "nicht_bestanden")) continue;
    const alt = map[p.schueler_id + "|" + p.datum]; // W16 Teil 3: Prüfer-Name aus der App behalten (die Tafel hat nur Initialen)
    map[p.schueler_id + "|" + p.datum] = { datum: p.datum, ok: p.status === "bestanden", schueler_id: p.schueler_id, fahrlehrer_id: p.fahrlehrer_id, klasse: p.klasse, pruefer: (alt && alt.pruefer) || p.pruefer, quelle: "Tafel" };
  }
  return Object.values(map);
}
function ergebnisPasst(e, f) {
  const x = S.schueler.find((y) => y.id === e.schueler_id) || {};
  return (!f.klasse || (e.klasse || klasseVon(x)) === f.klasse) && (!f.lehrer || (e.fahrlehrer_id || x.fahrlehrer_id) === f.lehrer);
}
function initialen(n) { return String(n || "").split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase() + ".").join(""); }
function monatLang(m) { return KR.parseISO(m + "-01").toLocaleDateString("de-DE", { month: "long", year: "numeric" }); }
function zeitraumText(von, bis) { return von === bis ? monatLang(von) : `${monatLang(von)} bis ${monatLang(bis)}`; }

function renderZahlen() {
  if (fristenParam("liste")) return renderZahlenListe();
  const heute = KR.todayISO(), f = zahlenFilter(), monate = zahlenMonate(f.zr);
  const dieser = f.zr === "12" ? monate[11] : (monate.includes(heute.slice(0, 7)) ? heute.slice(0, 7) : monate[11]);
  const vorher = monate[monate.indexOf(dieser) - 1];
  const anm = {};
  let ohneDatum = 0;
  for (const x of S.schueler) {
    if (!schuelerPasst(x, f)) continue;
    const d = anmeldeDatum(x);
    if (d) anm[d.slice(0, 7)] = (anm[d.slice(0, 7)] || 0) + 1; else ohneDatum++;
  }
  const quoteVon = (art) => {
    const q = {};
    for (const e of pruefErgebnisse(art)) { if (!ergebnisPasst(e, f)) continue; const m = e.datum.slice(0, 7); q[m] = q[m] || { ok: 0, n: 0 }; q[m].n++; if (e.ok) q[m].ok++; }
    return q;
  };
  const quote = quoteVon("praxis"), quoteT = quoteVon("theorie");
  const letzte3 = monate.slice(Math.max(0, monate.indexOf(dieser) - 2), monate.indexOf(dieser) + 1);
  const summe = (q, ms) => ms.reduce((a, m) => ({ ok: a.ok + ((q[m] || {}).ok || 0), n: a.n + ((q[m] || {}).n || 0) }), { ok: 0, n: 0 });
  const q3 = summe(quote, letzte3), t3 = summe(quoteT, letzte3);
  const ue = {}, ueGesamt = { v: 0 };
  ueJeFahrlehrer(S.termine.filter((t) => t.datum && t.datum.slice(0, 7) === dieser && t.datum <= heute && terminPasst(t, f)), (fl, u) => { ue[fl] = (ue[fl] || 0) + u; ueGesamt.v += u; });
  const fr = zaehleFristen();
  const provOffen = S.provisionen.filter((p) => p.status === "offen").reduce((a, p) => a + Number(p.betrag || 0), 0);
  const fcFehlt = S.fcAbgaben.filter((q) => q.ist < q.soll).reduce((a, q) => a + (q.soll - q.ist), 0);
  const verkaufMonat = S.verkaeufe.filter((v) => v.status === "bezahlt" && monatVon(vkBezahltAm(v)) === dieser); // W45b: wie Seite „Verkäufe“ und Monatsbericht
  const diff = (anm[dieser] || 0) - (anm[vorher] || 0);
  const bereich3 = letzte3[0] + ".." + letzte3[letzte3.length - 1];
  const kacheln = `<div class="kacheln">
    <a class="kachel" href="${zLink({ liste: "anmeldungen", monat: dieser })}"><div class="wert">${anm[dieser] || 0}</div><div class="name">Anmeldungen im ${esc(monatKurz(dieser))}${vorher ? ` <span class="leise">(${diff >= 0 ? "+" : ""}${diff} zum Vormonat)</span>` : ""}</div></a>
    <a class="kachel gruen" href="${zLink({ liste: "praxis", monat: bereich3 })}"><div class="wert">${q3.n ? Math.round(q3.ok / q3.n * 100) + " %" : "–"}</div><div class="name">Bestehensquote Praxis, 3 Monate (${q3.ok} von ${q3.n})</div></a>
    <a class="kachel gruen" href="${zLink({ liste: "theorie", monat: bereich3 })}"><div class="wert">${t3.n ? Math.round(t3.ok / t3.n * 100) + " %" : "–"}</div><div class="name">Bestehensquote Theorie, 3 Monate (${t3.ok} von ${t3.n})</div></a>
    <a class="kachel" href="${zLink({ liste: "ue", monat: dieser })}"><div class="wert">${zahlDE(ueGesamt.v)}</div><div class="name">Unterrichtseinheiten im ${esc(monatKurz(dieser))}${dieser === heute.slice(0, 7) ? " (bis heute)" : ""}</div></a>
    <a class="kachel${fr.gesperrt ? " rot" : ""}" href="#fristen"><div class="wert">${euro((fr.gesperrtSumme || 0))}</div><div class="name">offene Reaktivierungen</div></a>
  </div>`;
  const anmPunkte = monate.map((m) => ({ x: monatKurz(m), wert: anm[m] || 0, text: String(anm[m] || 0), zeigen: m === dieser || m === vorher, tip: `${monatKurz(m)}: ${anm[m] || 0} Anmeldungen, anklicken für die Namen`, link: zLink({ liste: "anmeldungen", monat: m }) }));
  const qp = (q, art) => monate.map((m) => { const v = q[m]; return { x: monatKurz(m), wert: v ? Math.round(v.ok / v.n * 100) : null, text: v ? Math.round(v.ok / v.n * 100) + " %" : "", zeigen: !!v && letzte3.includes(m), tip: v ? `${monatKurz(m)}: ${Math.round(v.ok / v.n * 100)} % (${v.ok} von ${v.n} bestanden), anklicken für die Namen` : `${monatKurz(m)}: keine Prüfungen`, link: v ? zLink({ liste: art, monat: m }) : "" }; });
  const lehrerZeilen = lehrerMitEhemaligen((id) => (ue[id] || 0) > 0).filter((l) => !f.lehrer || l.id === f.lehrer).map((l) => ({ name: l.name || l.email, wert: ue[l.id] || 0, text: zahlDE(ue[l.id] || 0, 0) + " UE", tip: `${l.name || l.email}: ${zahlDE(ue[l.id] || 0, 1)} Unterrichtseinheiten, anklicken für die Termine`, link: zLink({ liste: "ue", monat: dieser, lehrer: l.id }) })).sort((a, b) => b.wert - a.wert);
  const hinweis = S.lehrer.length <= 1 ? `<p class="leise klein">Hinweis: Zahlen sind nur so vollständig wie die Daten im Kompass. Solange nicht alle Fahrlehrer den Kompass nutzen, fehlen ihre Stunden.</p>` : "";
  // Termine und Prüfungstafel werden nur für ~400 Tage geladen: ältere Jahre nicht anbieten, angeschnittene mit Hinweis
  const grenze = KR.addDaysISO(heute, -DATEN_TAGE);
  const jahre = [heute.slice(0, 4), String(Number(heute.slice(0, 4)) - 1), String(Number(heute.slice(0, 4)) - 2)].filter((j) => `${j}-12-31` >= grenze);
  const angeschnitten = f.zr !== "12" && `${f.zr}-01-01` < grenze;
  const filterZeile = `<div class="filterzeile nicht-drucken">
      <select class="suche" id="zZr" aria-label="Zeitraum"><option value="12">Letzte 12 Monate</option>${jahre.map((j) => `<option value="${j}"${f.zr === j ? " selected" : ""}>Jahr ${j}</option>`).join("")}</select>
      <select class="suche" id="zKlasse" aria-label="Klasse"><option value="">Alle Klassen</option>${KLASSEN.map(([k, n]) => `<option value="${k}"${k === f.klasse ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>
      <select class="suche" id="zLehrer" aria-label="Fahrlehrer"><option value="">Alle Fahrlehrer</option>${S.lehrer.map((l) => `<option value="${esc(l.id)}"${l.id === f.lehrer ? " selected" : ""}>${esc(l.name || l.email)}</option>`).join("")}</select>
      ${f.zr !== "12" || f.klasse || f.lehrer ? `<a class="knopf klein" href="#zahlen">Filter löschen</a>` : ""}
      <span class="leise klein">Tipp: Jeden Balken und jede Kachel kann man anklicken.</span></div>
    ${angeschnitten ? `<p class="leise klein">Für ${esc(f.zr)} sind Termine, Unterrichtseinheiten und die Prüfungstafel erst ab ${esc(datumDE(grenze))} geladen. Zahlen davor sind unvollständig.</p>` : ""}`;
  return filterZeile + kacheln + `<div class="raster zwei">
    <div class="karte"><h2>Anmeldungen je Monat</h2>${saeulenSVG(anmPunkte, { titel: "Anmeldungen je Monat" })}
      ${ohneDatum ? `<p class="leise klein">${ohneDatum} Schüler ohne Vertragsdatum oder Ausbildungsbeginn sind nicht mitgezählt.</p>` : ""}
      ${tabelleAus(["Monat", "Anmeldungen"], monate.map((m) => [monatKurz(m) + " " + m.slice(0, 4), anm[m] || 0]), "Statistik Anmeldungen")}</div>
    <div class="karte"><h2>Bestehensquote Praxis</h2>${saeulenSVG(qp(quote, "praxis"), { titel: "Bestehensquote Praxisprüfung je Monat in Prozent", max: 100 })}
      ${tabelleAus(["Monat", "Bestanden", "Prüfungen", "Quote"], monate.map((m) => { const v = quote[m] || { ok: 0, n: 0 }; return [monatKurz(m) + " " + m.slice(0, 4), v.ok, v.n, v.n ? Math.round(v.ok / v.n * 100) + " %" : "–"]; }), "Statistik Praxispruefungen")}</div>
  </div>
  <div class="raster zwei">
    <div class="karte"><h2>Bestehensquote Theorie</h2>${saeulenSVG(qp(quoteT, "theorie"), { titel: "Bestehensquote Theorieprüfung je Monat in Prozent", max: 100 })}
      ${tabelleAus(["Monat", "Bestanden", "Prüfungen", "Quote"], monate.map((m) => { const v = quoteT[m] || { ok: 0, n: 0 }; return [monatKurz(m) + " " + m.slice(0, 4), v.ok, v.n, v.n ? Math.round(v.ok / v.n * 100) + " %" : "–"]; }), "Statistik Theoriepruefungen")}
      <p class="leise klein">Theorie zählt nur, was auf der Prüfungstafel ein Ergebnis hat.</p></div>
    <div class="karte"><h2>Auslastung der Fahrlehrer im ${esc(monatKurz(dieser))}</h2>${balkenListe(lehrerZeilen)}${hinweis}</div>
  </div>
  <div class="karte"><h2>Offenes Geld und Verkäufe</h2>
      <table class="tabelle"><tbody>
        <tr><td><a href="#fristen">Reaktivierungen überfällig</a> (${fr.gesperrt})</td><td class="zahlspalte"><b>${euro((fr.gesperrtSumme || 0))}</b></td></tr>
        <tr><td><a href="#fristen">Reaktivierung fällig, noch nicht geprüft</a></td><td class="zahlspalte">${fr.pruefen} Schüler</td></tr>
        <tr><td><a href="#fahrchecks">Fahrchecks fehlend laut Quittungen</a></td><td class="zahlspalte">${fcFehlt}</td></tr>
        <tr><td><a href="#verkaeufe">Provision an Fahrlehrer offen</a></td><td class="zahlspalte">${euro(provOffen)}</td></tr>
        <tr><td><a href="#verkaeufe">Akademie & Simulator verkauft im ${esc(monatKurz(dieser))}</a></td><td class="zahlspalte">${verkaufMonat.length}, ${euro(verkaufMonat.reduce((a, v) => a + Number(v.betrag || 0), 0))}</td></tr>
      </tbody></table></div>
  ${typeof luZahlenZusatz === "function" ? luZahlenZusatz(f, monate) : ""}
  ${typeof awStatistikKarte === "function" ? awStatistikKarte() : ""}
  <div id="tip" class="tip" hidden></div>`;
}
// Detailseite hinter einem Balken oder einer Kachel
function renderZahlenListe() {
  const f = zahlenFilter(), liste = fristenParam("liste"), roh = fristenParam("monat") || "";
  const raw = /^\d{4}-(0[1-9]|1[0-2])(\.\.\d{4}-(0[1-9]|1[0-2]))?$/.test(roh) ? roh : KR.todayISO().slice(0, 7);
  const [von, bis] = raw.includes("..") ? raw.split("..") : [raw, raw];
  const imZeitraum = (d) => d && d.slice(0, 7) >= von && d.slice(0, 7) <= bis;
  const zurueck = `<a class="knopf nicht-drucken" href="${zLink({ liste: "", monat: "" })}">Zurück zur Statistik</a>`;
  const filterText = [f.zr && f.zr !== "12" ? "Jahr " + f.zr : "", f.klasse ? "Klasse " + f.klasse : "", f.lehrer ? lehrerName(f.lehrer) : ""].filter(Boolean).join(", ");
  const kopf = (titel, zusatz) => `<div class="karte"><div class="karte-kopf"><h2>${esc(titel)}</h2>${zurueck}</div>
    <p class="leise">${esc(zeitraumText(von, bis))}${filterText ? ", " + esc(filterText) : ""}</p>${zusatz || ""}`;
  const name = (sid) => { const x = S.schueler.find((y) => y.id === sid); return x ? `<button type="button" class="textknopf namenknopf" data-zschueler="${esc(sid)}">${esc(x.name)}</button>` : "(Schüler gelöscht)"; };
  if (liste === "anmeldungen") {
    const l = S.schueler.filter((x) => schuelerPasst(x, f) && imZeitraum(anmeldeDatum(x))).sort((a, b) => anmeldeDatum(a).localeCompare(anmeldeDatum(b)));
    const nachArt = {};
    for (const x of l) nachArt[artName(x.ausbildungsart)] = (nachArt[artName(x.ausbildungsart)] || 0) + 1;
    return kopf(`Anmeldungen (${l.length})`, `<p>${Object.entries(nachArt).map(([k, v]) => `<span class="marke-pill">${esc(k)}: ${v}</span>`).join(" ")}</p>`) +
      (l.length ? `<table class="tabelle" data-csv="Anmeldungen"><thead><tr><th>Datum</th><th>Schüler</th><th>Klasse</th><th>Ausbildungsart</th><th>Fahrlehrer</th><th>Paket</th><th>Stand</th></tr></thead><tbody>${l.map((x) => `<tr>
        <td class="zeitspalte">${esc(datumDE(anmeldeDatum(x)))}</td><td>${name(x.id)}</td><td>${esc(klasseVon(x))}</td><td>${esc(artName(x.ausbildungsart))}</td>
        <td>${esc(x.fahrlehrer_id ? lehrerName(x.fahrlehrer_id) : "–")}</td><td>${esc((bkAktivesPaket(x.id) || {}).name || (x.paket_id ? paketName(x.paket_id) : "–"))}</td>
        <td>${istAktiv(x) ? (x.praxis_bestanden_am ? '<span class="marke-pill gruen">bestanden</span>' : '<span class="marke-pill">aktiv</span>') : '<span class="marke-pill">Archiv</span>'}</td></tr>`).join("")}</tbody></table>` : `<p class="leer">Keine Anmeldungen in diesem Zeitraum.</p>`) + "</div>";
  }
  if (liste === "praxis" || liste === "theorie") {
    const l = pruefErgebnisse(liste).filter((e) => ergebnisPasst(e, f) && imZeitraum(e.datum)).sort((a, b) => a.datum.localeCompare(b.datum));
    const ok = l.filter((e) => e.ok).length, nein = l.length - ok;
    const jeLehrer = {};
    for (const e of l) { const x = S.schueler.find((y) => y.id === e.schueler_id) || {}; const k = e.fahrlehrer_id || x.fahrlehrer_id || ""; jeLehrer[k] = jeLehrer[k] || { ok: 0, n: 0 }; jeLehrer[k].n++; if (e.ok) jeLehrer[k].ok++; }
    const lehrerTab = Object.entries(jeLehrer).map(([k, v]) => [k ? lehrerName(k) : "ohne Fahrlehrer", v.ok, v.n - v.ok, v.n ? Math.round(v.ok / v.n * 100) + " %" : "–"]);
    return kopf(`${liste === "praxis" ? "Praxisprüfungen" : "Theorieprüfungen"} (${l.length})`,
      `<div class="kacheln"><div class="kachel gruen"><div class="wert">${ok}</div><div class="name">bestanden</div></div><div class="kachel${nein ? " rot" : ""}"><div class="wert">${nein}</div><div class="name">nicht bestanden</div></div><div class="kachel"><div class="wert">${l.length ? Math.round(ok / l.length * 100) + " %" : "–"}</div><div class="name">Bestehensquote</div></div></div>`) +
      (l.length ? `<table class="tabelle" data-csv="${liste === "praxis" ? "Praxispruefungen" : "Theoriepruefungen"}"><thead><tr><th>Datum</th><th>Schüler</th><th>Klasse</th><th>Fahrlehrer</th><th>Prüfer</th><th>Ergebnis</th></tr></thead><tbody>${l.map((e) => { const x = S.schueler.find((y) => y.id === e.schueler_id) || {}; return `<tr>
        <td class="zeitspalte">${esc(datumDE(e.datum))}</td><td>${name(e.schueler_id)}</td><td>${esc(e.klasse || klasseVon(x))}</td><td>${esc((e.fahrlehrer_id || x.fahrlehrer_id) ? lehrerName(e.fahrlehrer_id || x.fahrlehrer_id) : "–")}</td>
        <td>${esc(initialen(e.pruefer) || "–")}</td><td>${e.ok ? '<span class="marke-pill gruen">✓ bestanden</span>' : '<span class="marke-pill rot">✗ nicht bestanden</span>'}</td></tr>`; }).join("")}</tbody></table>
        <h3 class="abstand-oben">Je Fahrlehrer</h3><table class="tabelle" data-csv="Pruefungen je Fahrlehrer"><thead><tr><th>Fahrlehrer</th><th class="zahlspalte">bestanden</th><th class="zahlspalte">nicht bestanden</th><th class="zahlspalte">Quote</th></tr></thead><tbody>${lehrerTab.map((z) => `<tr><td>${esc(z[0])}</td><td class="zahlspalte">${z[1]}</td><td class="zahlspalte">${z[2]}</td><td class="zahlspalte">${z[3]}</td></tr>`).join("")}</tbody></table>` : `<p class="leer">Keine Prüfungen mit Ergebnis in diesem Zeitraum.</p>`) + "</div>";
  }
  if (liste === "ue") {
    const heute = KR.todayISO();
    const l = S.termine.filter((t) => imZeitraum(t.datum) && t.datum <= heute && t.art !== "block" && !nurBueroArt(t.art) && terminPasst(t, f)).sort((a, b) => (a.datum + (a.von || "")).localeCompare(b.datum + (b.von || "")));
    let summe = 0;
    const gezaehlt = new Set();
    const zeilen = l.map((t) => {
      let u = 0, doppelt = false;
      const k = t.art === "pruefung" && t.schueler_id ? t.schueler_id + "|" + t.datum : "";
      const abgebrochen = ((t.payload || {}).status || t.status) === "abgebrochen"; // zählt nicht, belegt also auch nicht den Tag
      if (k && gezaehlt.has(k)) doppelt = true; else { if (k && !abgebrochen) gezaehlt.add(k); ueJeFahrlehrer([t], (fl, x) => { u += x; }); }
      summe += u; return `<tr>
      <td class="zeitspalte">${esc(datumDE(t.datum))} ${esc(t.von || "")}</td><td>${esc(lehrerName(t.fahrlehrer_id))}</td><td>${t.schueler_id ? name(t.schueler_id) : esc(t.interessent_name || "")}</td>
      <td><span class="marke-pill">${esc(ARTEN[t.art] || t.art || "")}</span></td><td class="zahlspalte">${zahlDE(u, 1)}${doppelt ? ' <span class="leise klein">(zählt nicht doppelt)</span>' : ""}</td></tr>`; }).join("");
    return kopf(`Unterrichtseinheiten (${zahlDE(summe, 1)} UE)`, `<p class="leise klein">Gefahren bis heute, ohne Blocker und abgebrochene Termine. Jede Prüfung zählt einmal je Schüler und Tag.</p>`) +
      (l.length ? `<table class="tabelle" data-csv="Unterrichtseinheiten"><thead><tr><th>Datum</th><th>Fahrlehrer</th><th>Schüler</th><th>Art</th><th class="zahlspalte">UE</th></tr></thead><tbody>${zeilen}</tbody></table>` : `<p class="leer">Keine Termine in diesem Zeitraum.</p>`) + "</div>";
  }
  return kopf("Unbekannte Liste") + "</div>";
}
function bindeZahlen(ziel) {
  const tip = ziel.querySelector("#tip");
  if (tip) {
    const zeig = (el, x, y) => { tip.textContent = el.dataset.tip; tip.hidden = false; tip.style.left = x + 14 + "px"; tip.style.top = y + 14 + "px"; };
    ziel.querySelectorAll("[data-tip]").forEach((el) => {
      el.addEventListener("mousemove", (e) => zeig(el, e.clientX, e.clientY));
      el.addEventListener("mouseleave", () => { tip.hidden = true; });
      el.addEventListener("focus", () => { const r = el.getBoundingClientRect(); zeig(el, r.left, r.top); });
      el.addEventListener("blur", () => { tip.hidden = true; });
    });
  }
  // Balken anklicken (Maus oder Enter) → Detailseite
  ziel.querySelectorAll("[data-link]").forEach((el) => {
    const geh = () => { if (el.dataset.link) location.hash = el.dataset.link; };
    el.addEventListener("click", geh);
    el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); geh(); } });
  });
  const zr = ziel.querySelector("#zZr");
  if (zr) {
    zr.addEventListener("change", (e) => setzeFilter("zahlen", { zr: e.target.value === "12" ? "" : e.target.value }));
    ziel.querySelector("#zKlasse").addEventListener("change", (e) => setzeFilter("zahlen", { klasse: e.target.value }));
    ziel.querySelector("#zLehrer").addEventListener("change", (e) => setzeFilter("zahlen", { lehrer: e.target.value }));
  }
  ziel.querySelectorAll("[data-zschueler]").forEach((b) => b.addEventListener("click", () => schuelerDialog(b.dataset.zschueler)));
}

/* ---------- Fahrlehrer & Büro ---------- */
async function adminFunktion(body) {
  const { data: sd } = await supa.auth.getSession();
  const token = sd && sd.session ? sd.session.access_token : null;
  // Büro-Person mit Verwalten-Recht: die PIN-Sitzung geht mit, die Funktion prüft sie
  const { data, error } = await supa.functions.invoke("admin-create-account", { body: Object.assign({}, body, { requester_token: token, buero_sitzung: S.sitzung ? S.sitzung.token : undefined }) });
  if (error) {
    // Die Funktion schickt bei Fehlern eine Erklärung mit; sonst stünde hier nur „non-2xx status code“
    let text = error.message;
    try { const b = await error.context.json(); if (b && b.error) text = b.error; } catch (e) { /* keine Erklärung */ }
    throw new Error(text);
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}
// UE wie in der Fahrlehrer-App: ohne Blocker und abgebrochene Termine, "nicht erschienen" nach Vermerk
// (halb/voll/nichts), jede Prüfung nur einmal je Schüler und Tag.
function ueJeFahrlehrer(termine, add) {
  const pruef = new Set();
  for (const t of termine) {
    if (t.art === "block" || nurBueroArt(t.art)) continue; // W28: Büro-Termine zählen nie als UE
    const p = t.payload || {}, status = p.status || t.status;
    if (status === "abgebrochen") continue;
    if (t.art === "pruefung" && t.schueler_id) { const k = t.schueler_id + "|" + t.datum; if (pruef.has(k)) continue; pruef.add(k); }
    let u = KR.ueOf(t.art, t.von, t.bis, p.tatsaechlicheDauer);
    if (status === "nicht erschienen") u = p.noshow === "2" ? u : p.noshow === "1" ? u / 2 : 0;
    add(t.fahrlehrer_id, u);
  }
}
function renderTeam() {
  const heute = KR.todayISO(), monat = heute.slice(0, 7);
  const ue = {}, schuelerZahl = {};
  ueJeFahrlehrer(S.termine.filter((t) => t.datum && t.datum.slice(0, 7) === monat && t.datum <= heute), (fl, u) => { ue[fl] = (ue[fl] || 0) + u; });
  for (const x of aktiveSchueler()) if (x.fahrlehrer_id) schuelerZahl[x.fahrlehrer_id] = (schuelerZahl[x.fahrlehrer_id] || 0) + 1;
  const admin = istAdmin();
  const zeile = (p, mitZahlen) => `<tr>
      <td>${mitZahlen ? `<button type="button" class="textknopf" data-flakte="${esc(p.id)}"><b>${esc(p.name || "–")}</b></button>` : `<b>${esc(p.name || "–")}</b>`}<div class="unter">${p.ohne_app ? "ohne App, das Büro trägt alles ein" : esc(p.email || "")}</div>${mitZahlen ? flFristPills(p) : ""}</td>
      <td>${p.rolle === "super_admin" ? "–" : esc(ROLLEN_ANZEIGE[p.rolle] || (p.rolle === "fahrlehrer" ? "Fahrlehrer" : p.rolle))}${mitZahlen ? `<div class="unter">${(p.fahrlehrerlaubnis || []).length ? "Fahrlehrerlaubnis " + p.fahrlehrerlaubnis.map((k) => `<span class="marke-pill">${esc(k)}</span>`).join(" ") : (p.klassen || []).length ? (p.klassen || []).map((k) => `<span class="marke-pill">${esc(k)}</span>`).join(" ") : "Klassen nicht eingetragen"}</div>` : ""}</td>
      ${mitZahlen ? `<td class="zahlspalte">${schuelerZahl[p.id] || 0}</td><td class="zahlspalte">${zahlDE(ue[p.id] || 0)}</td>` : ""}
      <td>${p.aktiv === false ? '<span class="marke-pill rot">gesperrt</span>' : p.ohne_app ? '<span class="marke-pill">ohne App</span>' : '<span class="marke-pill gruen">aktiv</span>'}</td>
      <td class="aktionen"><div class="aktionen-box">${mitZahlen ? `<button class="knopf klein" data-flakte="${esc(p.id)}" type="button">${darfPersonenVerwalten() ? "Akte & Klassen" : "Akte"}</button>` : ""}${mitZahlen && p.slug && typeof luBuchungsDialog === "function" ? `<button class="knopf klein" data-buchlink="${esc(p.id)}" type="button">Buchungslinks</button>` : ""}${admin && p.rolle !== "super_admin" && p.id !== S.user.id ? `${p.ohne_app ? "" : `<button class="knopf klein" data-einladung="${esc(p.id)}" type="button">Einladung senden</button><button class="knopf klein" data-pwreset="${esc(p.id)}" type="button">Neues Passwort</button>`}
        ${S.profil.rolle === "super_admin" ? `<button class="knopf klein" data-sperren="${esc(p.id)}" type="button">${p.aktiv === false ? "Freischalten" : "Sperren"}</button>` : ""}` : ""}${darfZugangAendern(p) ? `<button class="knopf klein" data-zbearb="${esc(p.id)}" type="button">Bearbeiten</button><button class="knopf klein gefahr" data-zloesch="${esc(p.id)}" type="button">Löschen</button>` : ""}</div></td></tr>`;
  const lehrer = S.lehrer;
  const buero = S.team.filter((p) => p.rolle === "buero" || p.rolle === "fahrschule_admin");
  return `<div class="karte"><div class="karte-kopf"><h2>Fahrlehrer (${lehrer.length})</h2>${admin || darfPersonenVerwalten() ? '<button class="knopf haupt" id="tNeuFl" type="button">+ Fahrlehrer anlegen</button>' : ""}</div>
      <table class="tabelle"><thead><tr><th>Name</th><th>Rolle</th><th class="zahlspalte">Schüler</th><th class="zahlspalte">UE im Monat</th><th>Zugang</th><th></th></tr></thead><tbody>${lehrer.map((p) => zeile(p, true)).join("")}</tbody></table></div>
    <div class="karte"><div class="karte-kopf"><h2>Büro und Leitung</h2>${admin ? `<button class="knopf" id="tNeuBu" type="button">+ ${S.profil.rolle === "super_admin" ? "Büro- oder Leitungs-Zugang" : "Büro-Zugang"} anlegen</button>` : ""}</div>
      ${buero.length ? `<table class="tabelle"><thead><tr><th>Name</th><th>Rolle</th><th>Zugang</th><th></th></tr></thead><tbody>${buero.map((p) => zeile(p, false)).join("")}</tbody></table>` : `<p class="leer">Keine weiteren Zugänge sichtbar.</p>`}
      ${admin ? "" : `<p class="leise klein">Zugänge anlegen, sperren und Passwörter zurücksetzen darf die Fahrschul-Leitung.</p>`}</div>
    ${renderPersonen()}`;
}
/* Büro-Personen mit PIN (gemeinsames Büro-Konto): anlegen, ändern, PIN zurücksetzen, ausgetreten */
function personStatus(p) {
  if (p.aktiv === false) return '<span class="marke-pill">ausgetreten</span>';
  if (p.gesperrt_bis && new Date(p.gesperrt_bis).getTime() > Date.now()) return `<span class="marke-pill rot">gesperrt bis ${esc(zeitHM(p.gesperrt_bis))}</span>`;
  if (p.hat_pin) return '<span class="marke-pill gruen">PIN aktiv</span>';
  return pinFrei(p) ? `<span class="marke-pill gelb">wartet auf PIN bis ${esc(zeitHM(p.pin_frei_bis))}</span>` : '<span class="marke-pill">PIN nicht freigegeben</span>';
}
function renderPersonen() {
  const darf = darfPersonenVerwalten();
  const aktiv = aktivePersonen(), weg = (S.personen || []).filter((p) => p.aktiv === false);
  const zeile = (p) => `<tr>
      <td><b>${esc(p.name)}</b>${S.sitzung && S.sitzung.id === p.id ? ' <span class="leise klein">(du)</span>' : ""}</td>
      <td>${esc(p.telefon || "–")}</td>
      <td>${personStatus(p)}</td>
      <td>${p.darf_verwalten ? "darf verwalten" : '<span class="leise">–</span>'}</td>
      <td class="aktionen"><div class="aktionen-box">${darf ? (p.aktiv === false
        ? `<button class="knopf klein" data-pzurueck="${esc(p.id)}" type="button">Zurückholen</button>`
        : `<button class="knopf klein" data-pbearb="${esc(p.id)}" type="button">Bearbeiten</button><button class="knopf klein" data-preset="${esc(p.id)}" type="button">${p.hat_pin ? "PIN zurücksetzen" : "PIN freigeben"}</button>`) : ""}</div></td></tr>`;
  return `<div class="karte"><div class="karte-kopf"><h2>Büro-Personen und PIN (${aktiv.length})</h2>${darf ? '<button class="knopf" id="pNeu" type="button">+ Person</button>' : ""}</div>
      <p class="leise klein">Alle im Büro nutzen das gemeinsame Konto. Wer gerade bedient, tippt seinen Namen an und gibt seine eigene 4-stellige PIN ein. Neue Person oder PIN vergessen: ${esc(verwalterNamen())} drückt „PIN freigeben“ bzw. „PIN zurücksetzen“. Danach hat die Person 24 Stunden Zeit, selbst eine neue PIN festzulegen.</p>
      ${S.personen.length ? `<table class="tabelle"><thead><tr><th>Name</th><th>Telefon</th><th>PIN</th><th>Rechte</th><th></th></tr></thead><tbody>${aktiv.concat(weg).map(zeile).join("")}</tbody></table>` : `<p class="leer">Noch keine Büro-Personen angelegt.</p>`}
      ${darf ? "" : `<p class="leise klein">Personen anlegen und PINs zurücksetzen: ${esc(verwalterNamen())}.</p>`}</div>`;
}
const PERSON_FEHLER = { doppelt: "Diesen Namen gibt es schon.", name: "Bitte einen Namen eintragen (höchstens 30 Zeichen).", telefon: "Die Telefonnummer ist zu lang.", keine_berechtigung: "Dafür fehlt die Berechtigung. Bitte zuerst mit deiner PIN anmelden.", unbekannt: "Diese Person gibt es nicht mehr." };
async function personRpc(name, args) {
  const { data, error } = await supa.rpc(name, args);
  if (error) throw error;
  if (data && data.fehler) throw new Error(PERSON_FEHLER[data.fehler] || data.fehler);
  return data;
}
function personDialog(id) {
  const p = id ? (S.personen || []).find((x) => x.id === id) : { name: "", telefon: "", darf_verwalten: false };
  if (!p) return;
  const chef = istAdmin();
  oeffneDialog(id ? `${p.name} bearbeiten` : "Büro-Person anlegen", `<div class="formular">
      <label>Vorname<input type="text" name="name" maxlength="30" required value="${esc(p.name)}"></label>
      <label>Telefon (nur zum Erkennen)<input type="tel" name="telefon" maxlength="30" value="${esc(p.telefon || "")}"></label>
      ${chef ? `<label class="voll login-zeig"><input type="checkbox" name="verwalten"${p.darf_verwalten ? " checked" : ""}> Darf Personen anlegen und PINs zurücksetzen</label>` : ""}</div>
      ${id ? `<div class="knopfreihe"><button class="knopf" type="button" id="pAustritt">Ist ausgetreten</button></div>` : `<p class="leise klein">Danach „PIN freigeben“ drücken, wenn die Person da ist: Sie legt ihre PIN dann selbst fest.</p>`}`, async (form) => {
    try {
      await personRpc("buero_person_speichern", { p_id: id || null, p_fahrschule: S.fsId, p_name: form.name.value, p_telefon: form.telefon.value, p_darf_verwalten: form.verwalten ? form.verwalten.checked : null, p_aktiv: true });
      await ladePersonen(); toast(id ? "Gespeichert" : "Person angelegt"); zeichne(); return true;
    } catch (e) { toast("Nicht gespeichert: " + dbFehlerText(e), true); return false; }
  }, id ? "Speichern" : "Anlegen");
  const aus = document.querySelector("dialog[open] #pAustritt");
  if (aus) aus.addEventListener("click", async () => {
    document.querySelector("dialog[open]").close();
    if (!(await bestaetige("Ausgetreten?", `${p.name} kann sich dann nicht mehr mit der eigenen PIN anmelden. Zurückholen geht jederzeit. Das gemeinsame Büro-Passwort gilt weiter: Die Leitung setzt es unter „Fahrlehrer & Büro“ neu.`, "Ja, ausgetreten"))) return;
    try { await personRpc("buero_person_speichern", { p_id: p.id, p_fahrschule: S.fsId, p_name: p.name, p_telefon: p.telefon, p_darf_verwalten: null, p_aktiv: false }); }
    catch (e) { toast("Nicht gespeichert: " + dbFehlerText(e), true); return; }
    await ladePersonen(); toast("Gespeichert"); zeichne();
    if (S.sitzung && S.sitzung.id === p.id) { vergissSitzung(); zeigeWer(); }
  });
}
function bindePersonen(ziel) {
  const neu = ziel.querySelector("#pNeu");
  if (neu) neu.addEventListener("click", () => personDialog(null));
  ziel.querySelectorAll("[data-pbearb]").forEach((b) => b.addEventListener("click", () => personDialog(b.dataset.pbearb)));
  ziel.querySelectorAll("[data-pzurueck]").forEach((b) => b.addEventListener("click", async () => {
    const p = (S.personen || []).find((x) => x.id === b.dataset.pzurueck);
    if (!p) return;
    try { await personRpc("buero_person_speichern", { p_id: p.id, p_fahrschule: S.fsId, p_name: p.name, p_telefon: p.telefon, p_darf_verwalten: null, p_aktiv: true }); }
    catch (e) { toast("Nicht gespeichert: " + dbFehlerText(e), true); return; }
    await ladePersonen(); toast(`${p.name} ist wieder dabei`); zeichne();
  }));
  ziel.querySelectorAll("[data-preset]").forEach((b) => b.addEventListener("click", async () => {
    const p = (S.personen || []).find((x) => x.id === b.dataset.preset);
    if (!p) return;
    const titel = p.hat_pin ? `PIN von ${p.name} zurücksetzen?` : `PIN für ${p.name} freigeben?`;
    if (!(await bestaetige(titel, `${p.hat_pin ? `Die alte PIN von ${p.name} gilt dann nicht mehr. ` : ""}${p.name} hat danach 24 Stunden Zeit, auf den eigenen Namen zu tippen und selbst eine neue PIN festzulegen. Wer zuerst auf den Namen tippt, legt die PIN fest. Bitte nur machen, wenn ${p.name} die PIN heute selbst festlegt.`, p.hat_pin ? "Ja, zurücksetzen" : "Ja, freigeben"))) return;
    try { await personRpc("buero_pin_zuruecksetzen", { p_person: p.id }); }
    catch (e) { toast("Nicht möglich: " + dbFehlerText(e), true); return; }
    await ladePersonen(); toast(`${p.name} kann jetzt 24 Stunden lang eine neue PIN festlegen`); zeichne();
    if (S.sitzung && S.sitzung.id === p.id) { vergissSitzung(); zeigeWer(); }
  }));
}
function bindeTeam(ziel) {
  const fl = ziel.querySelector("#tNeuFl"), bu = ziel.querySelector("#tNeuBu");
  if (fl) fl.addEventListener("click", () => zugangDialog("fahrlehrer"));
  ziel.querySelectorAll("[data-flakte]").forEach((b) => b.addEventListener("click", () => fahrlehrerAkte(b.dataset.flakte)));
  if (bu) bu.addEventListener("click", () => zugangDialog("buero"));
  ziel.querySelectorAll("[data-pwreset]").forEach((b) => b.addEventListener("click", () => passwortNeu(b.dataset.pwreset)));
  ziel.querySelectorAll("[data-einladung]").forEach((b) => b.addEventListener("click", () => einladungSenden(b.dataset.einladung)));
  ziel.querySelectorAll("[data-sperren]").forEach((b) => b.addEventListener("click", () => zugangSperren(b.dataset.sperren)));
  ziel.querySelectorAll("[data-zbearb]").forEach((b) => b.addEventListener("click", () => zugangBearbeiten(b.dataset.zbearb)));
  ziel.querySelectorAll("[data-zloesch]").forEach((b) => b.addEventListener("click", () => zugangLoeschen(b.dataset.zloesch)));
  bindePersonen(ziel);
}
/* ---------- Fahrlehrer-Akte (🗣 Serband 14.10.2026): Kennzahlen, Fahrlehrerlaubnis, eigener Führerschein, Fristen ---------- */
const FS_KLASSEN = ["AM", "A1", "A2", "A", "B", "BE", "C1", "C1E", "C", "CE", "D1", "D1E", "D", "DE", "L", "T"];
const FL_ZUSATZ = [["ASF", "Seminarerlaubnis ASF"], ["FES", "Seminarerlaubnis FES"], ["AUSBILDUNG", "Ausbildungsfahrlehrer"], ["BKF", "BKF-Weiterbildung"], ["ANWAERTER", "Fahrlehreranwärter"]];
function flFristPills(p) {
  const f = KR.fahrlehrerFristen(p).filter((x) => x.stufe !== "ok");
  return f.length ? `<div class="unter">${f.map((x) => `<span class="fl-frist ${x.stufe}">${esc(x.titel)} ${x.stufe === "abgelaufen" ? "abgelaufen" : "bis " + esc(datumDE(x.bis))}</span>`).join("")}</div>` : "";
}
function fahrlehrerAkte(id) {
  const p = teamPerson(id); if (!p) return;
  const darf = darfPersonenVerwalten(), heute = KR.todayISO(), monat = heute.slice(0, 7);
  const meine = aktiveSchueler().filter((x) => x.fahrlehrer_id === id);
  const warte = meine.filter((x) => wartetArt(x)).length;
  let ue = 0; ueJeFahrlehrer(S.termine.filter((t) => t.fahrlehrer_id === id && t.datum && t.datum.slice(0, 7) === monat && t.datum <= heute), (fl, u) => { ue += u; });
  const vor12 = KR.addDaysISO(heute, -365);
  const erg = pruefErgebnisse("praxis").filter((e) => e.datum >= vor12 && (e.fahrlehrer_id || (S.schueler.find((x) => x.id === e.schueler_id) || {}).fahrlehrer_id) === id);
  const ok = erg.filter((e) => e.ok).length;
  const naechste = S.pruefungstermine.filter((x) => x.fahrlehrer_id === id && x.art === "praxis" && x.datum >= heute && x.status === "geplant").length;
  const fk = p.fuehrerschein_klassen || [], zs = p.fahrlehrer_zusatz || [];
  // Altbestand: nur Klassen eingetragen, noch keine Fahrlehrerlaubnis → aus den Klassen vorschlagen, damit Speichern nichts wegnimmt
  // (A, CE und DE gibt es nur zusätzlich zu BE, FahrlG § 1)
  const altKl = p.klassen || [], hat = (liste) => altKl.some((k) => liste.includes(k));
  const vorschlag = !(p.fahrlehrerlaubnis || []).length && altKl.length;
  const fl = vorschlag ? ["BE", "A", "CE", "DE"].filter((k) => ({ BE: hat(["B", "BE", "A", "C1", "C1E", "C", "CE", "D1", "D1E", "D", "DE"]), A: hat(["A"]), CE: hat(["C1", "C1E", "C", "CE"]), DE: hat(["D1", "D1E", "D", "DE"]) })[k]) : (p.fahrlehrerlaubnis || []);
  const dis = darf ? "" : " disabled";
  const fristen = KR.fahrlehrerFristen(p);
  const body = `<div class="kacheln fl-kacheln">
      <div class="kachel"><div class="wert">${meine.length - warte}</div><div class="name">Schüler aktiv</div></div>
      <div class="kachel"><div class="wert">${warte}</div><div class="name">auf der Warteliste</div></div>
      <div class="kachel"><div class="wert">${zahlDE(ue)}</div><div class="name">UE im ${esc(monatKurz(monat))}</div></div>
      <div class="kachel${erg.length ? " gruen" : ""}"><div class="wert">${erg.length ? Math.round(ok / erg.length * 100) + " %" : "–"}</div><div class="name">Praxis bestanden, 12 Monate (${ok} von ${erg.length})</div></div>
      <div class="kachel"><div class="wert">${naechste}</div><div class="name">Praxisprüfungen geplant</div></div>
    </div>
    ${fristen.filter((x) => x.stufe !== "ok").map((x) => `<p class="fl-warnung ${x.stufe}">${x.stufe === "abgelaufen" ? "Abgelaufen" : "Läuft bald ab"}: ${esc(x.titel)} ${x.stufe === "abgelaufen" ? "seit" : "am"} ${esc(datumDE(x.bis))}</p>`).join("")}
    <div class="formular">
      <fieldset class="voll"><legend>Fahrlehrerlaubnis (was er ausbilden darf)</legend>
        ${["BE", "A", "CE", "DE"].map((k) => `<label class="wahl"><input type="checkbox" name="fl" value="${k}"${fl.includes(k) ? " checked" : ""}${dis}> ${k}</label>`).join("")}
        <p class="leise klein voll" id="flDarf">Darf ausbilden: ${esc(KR.ausbildungsKlassen(fl).join(", ") || "noch nichts eingetragen")}</p>
        ${vorschlag ? `<p class="leise klein voll">Vorschlag aus den bisher eingetragenen Klassen (${esc(altKl.join(", "))}). Bitte prüfen${darf ? " und speichern" : ""}.</p>` : ""}</fieldset>
      <fieldset class="voll"><legend>Eigener Führerschein</legend>
        <div class="vorbesitz-wahl">${FS_KLASSEN.map((k) => `<label class="wahl"><input type="checkbox" name="fk" value="${k}"${fk.includes(k) ? " checked" : ""}${dis}> ${k}</label>`).join("")}</div></fieldset>
      ${[["fuehrerschein_c_bis", "Führerschein C/CE gültig bis"], ["fuehrerschein_d_bis", "Führerschein D gültig bis"], ["sz95_bis", "Schlüsselzahl 95 gültig bis"], ["fortbildung_bis", "Fortbildung (FahrlG § 53) fällig bis"]]
        .map(([k, t]) => `<label>${t}<input type="date" name="${k}" min="2000-01-01" max="2100-12-31" value="${esc(String(p[k] || "").slice(0, 10))}"${dis}></label>`).join("")}
      <fieldset class="voll"><legend>Weitere Erlaubnisse</legend>
        ${FL_ZUSATZ.map(([k, t]) => `<label class="wahl"><input type="checkbox" name="zs" value="${k}"${zs.includes(k) ? " checked" : ""}${dis}> ${esc(t)}</label>`).join("")}</fieldset>
    </div>
    <p class="leise klein">${darf ? "Die Klassen bestimmen, welche Schüler ihm zugeteilt werden und welche Klassen er in der App eintragen kann (Lkw nur mit Fahrlehrerlaubnis CE). Warnung " + fristWerte().fahrlehrer.bald_tage + " Tage vor Ablauf." : `Ändern dürfen ${esc(verwalterNamen())} (nach PIN) und die Leitung.`}</p>
    <div class="protokoll" id="protokoll"><p class="leise klein">Verlauf wird geladen …</p></div>`;
  const dlg = oeffneDialog(`Fahrlehrer: ${p.name || p.email}`, body, async (form) => {
    if (!darf) return true;
    const werte = (n) => [...form.querySelectorAll(`input[name=${n}]:checked`)].map((i) => i.value);
    const daten = { fahrlehrerlaubnis: werte("fl"), fuehrerschein_klassen: werte("fk"), fahrlehrer_zusatz: werte("zs"),
      fuehrerschein_c_bis: form.fuehrerschein_c_bis.value || null, fuehrerschein_d_bis: form.fuehrerschein_d_bis.value || null,
      sz95_bis: form.sz95_bis.value || null, fortbildung_bis: form.fortbildung_bis.value || null };
    if (daten.fahrlehrerlaubnis.some((k) => k !== "BE") && !daten.fahrlehrerlaubnis.includes("BE")) { toast("A, CE und DE gibt es nur zusätzlich zur Fahrlehrerlaubnis BE (FahrlG § 1).", true); return false; }
    const { data, error } = await supa.rpc("buero_fahrlehrer_akte", { p_id: id, p_daten: daten });
    if (error || (data && data.fehler)) { toast("Nicht gespeichert: " + (error ? error.message : data.fehler === "keine_berechtigung" ? "keine Berechtigung" : data.fehler === "datum" ? "ein Datum ist ungültig" : data.fehler), true); return false; }
    const kl = (data && data.klassen) || KR.ausbildungsKlassen(daten.fahrlehrerlaubnis);
    for (const l of [S.team, S.lehrer]) { const x = l.find((y) => y.id === id); if (x) Object.assign(x, daten, { klassen: kl }); }
    toast("Fahrlehrer-Akte gespeichert"); zeichne(); return true;
  }, darf ? "Speichern" : "Schließen");
  if (!darf) { const ab = dlg.querySelector("footer [data-schliessen]"); if (ab) ab.remove(); } // nur lesen: ein Knopf „Schließen“ genügt
  dlg.querySelectorAll("input[name=fl]").forEach((i) => i.addEventListener("change", () => {
    const fl2 = [...dlg.querySelectorAll("input[name=fl]:checked")].map((x) => x.value);
    dlg.querySelector("#flDarf").textContent = "Darf ausbilden: " + (KR.ausbildungsKlassen(fl2).join(", ") || "noch nichts eingetragen");
  }));
  ladeProtokoll("profiles", id);
}
function teamPerson(id) { return S.team.find((p) => p.id === id) || S.lehrer.find((p) => p.id === id); }
// Gelöschte oder zum Büro gewechselte Fahrlehrer stehen nicht mehr in S.lehrer. Für Auswertungen (Fahrcheck, Statistik)
// kommen sie dazu, solange sie im Zeitraum noch Daten haben, damit nichts verschwindet.
function ehemaligName(p) {
  const name = p.name || (p.rolle === "entfernt" ? "Ehemaliger Fahrlehrer" : p.email) || "Ehemaliger Fahrlehrer"; // Platzhalter-E-Mail nie zeigen
  return name + (p.rolle === "entfernt" ? " (gelöscht)" : (p.rolle === "super_admin" ? "" : " (jetzt " + (ROLLEN_ANZEIGE[p.rolle] || p.rolle) + ")"));
}
function lehrerMitEhemaligen(hatDaten) {
  const da = new Set(S.lehrer.map((l) => l.id));
  return S.lehrer.concat((S.team || []).filter((p) => !da.has(p.id) && p.rolle !== "super_admin" && hatDaten(p.id)).map((p) => Object.assign({}, p, { name: ehemaligName(p) })));
}
// Fahrlehrer-Auswahl im Termin: ein alter Termin eines Ehemaligen behält ihn (sonst spränge die Auswahl still auf den ersten)
function lehrerAuswahl(gewaehlt) {
  if (!gewaehlt || S.lehrer.some((l) => l.id === gewaehlt)) return S.lehrer;
  const p = teamPerson(gewaehlt);
  return [p ? Object.assign({}, p, { name: ehemaligName(p) }) : { id: gewaehlt, name: "(nicht mehr da)" }].concat(S.lehrer);
}
function zeigePasswort(email, passwort) {
  let versucht = false;
  oeffneDialog("Zugangsdaten", `<p>Bitte jetzt weitergeben. Das Passwort wird <b>nur dieses eine Mal</b> angezeigt.</p>
    <div class="formular"><label class="voll">E-Mail<input type="text" readonly value="${esc(email)}"></label>
    <label class="voll">Passwort<input type="text" readonly value="${esc(passwort)}" id="pwFeld"></label></div>`, async () => {
    if (versucht) return true;
    try { await navigator.clipboard.writeText(`E-Mail: ${email}\nPasswort: ${passwort}`); toast("Kopiert"); } catch (e) {
      versucht = true; toast("Kopieren ging nicht, bitte abschreiben. Dann noch einmal „Schließen“.", true);
      document.querySelector("dialog[open] footer button[value=ok]").textContent = "Schließen";
      return false;
    }
    return true;
  }, "Kopieren und schließen", { festhalten: true });
}
const LEHR_KLASSEN = ["B", "BE", "C1", "C1E", "C", "CE"];
function klassenHaken(gewaehlt) {
  return `<fieldset class="voll klassen-wahl"><legend>Klassen, die er/sie unterrichtet</legend>${LEHR_KLASSEN.map((k) => `<label class="wahl"><input type="checkbox" name="kl" value="${k}"${(gewaehlt || []).includes(k) ? " checked" : ""}> ${k}</label>`).join("")}</fieldset>`;
}
function zugangDialog(rolle) {
  // Super-Admin kann auch die Fahrschul-Leitung (Inhaber, Prokuristin) anlegen
  const wahl = rolle === "buero" && S.profil.rolle === "super_admin"
    ? `<label class="voll">Rolle<select name="rolle"><option value="buero">Büro</option><option value="fahrschule_admin">Fahrschul-Leitung (Inhaber, Prokura)</option></select></label>` : "";
  const fl = rolle === "fahrlehrer";
  const dlg = oeffneDialog(rolle === "buero" ? "Zugang für Büro oder Leitung anlegen" : "Fahrlehrer anlegen", `<div class="formular">
      <label class="voll">Name<input type="text" name="name" maxlength="100"${fl ? " required" : ""}></label>
      ${fl ? `<label class="voll login-zeig"><input type="checkbox" name="ohneapp"> Ohne App: Fahrlehrer nutzt den Kompass nicht, das Büro trägt alles ein (keine E-Mail nötig)</label>` : ""}
      <label class="voll" id="zMail">E-Mail<input type="email" name="email"${fl ? "" : " required"}></label>${wahl}
      ${fl ? klassenHaken(["B"]) : ""}</div>
      <p class="leise klein" id="zHinweis">Die Person bekommt automatisch eine E-Mail mit Link zum Festlegen ihres Passworts und mit einer kurzen Anleitung. Du musst nichts weitergeben.</p>`, async (form) => {
    if (form.rolle) rolle = form.rolle.value;
    const ohneApp = !!(form.ohneapp && form.ohneapp.checked);
    const email = form.email.value.trim(), name = form.name.value.trim();
    if (!ohneApp && !email) { toast("Bitte eine E-Mail eintragen.", true); return false; }
    if (ohneApp && !name) { toast("Bitte einen Namen eintragen.", true); return false; }
    const klassen = fl ? [...form.querySelectorAll("input[name=kl]:checked")].map((x) => x.value) : [];
    try {
      const res = await adminFunktion({ action: "create_account", email: ohneApp ? undefined : email, name, rolle, fahrschule_id: S.fsId, ohne_app: ohneApp, klassen, einladung_senden: true });
      if (ohneApp) toast(`${name} ist angelegt (ohne App). Er steht jetzt überall in den Listen.`);
      else if (res.mail_gesendet) toast(`Zugang angelegt. Die Einladung ist per E-Mail an ${res.email || email} unterwegs.`);
      else setTimeout(() => { toast("Die E-Mail ging nicht raus. Bitte das Passwort selbst weitergeben.", true); zeigePasswort(res.email || email, res.passwort); }, 50);
      ladeDaten();
      return true;
    } catch (e) { toast("Nicht angelegt: " + dbFehlerText(e), true); return false; }
  }, "Anlegen");
  const oa = dlg.querySelector("input[name=ohneapp]");
  if (oa) oa.addEventListener("change", () => { dlg.querySelector("#zMail").hidden = oa.checked; dlg.querySelector("#zHinweis").hidden = oa.checked; });
}
async function passwortNeu(id) {
  const p = teamPerson(id);
  if (!p || !(await bestaetige("Neues Passwort?", `Für ${p.name || p.email} wird ein neues Passwort erzeugt. Das alte gilt dann nicht mehr.`, "Ja, neues Passwort"))) return;
  try { const res = await adminFunktion({ action: "reset_password", target_user_id: id }); zeigePasswort(res.email || p.email, res.passwort); }
  catch (e) { toast("Nicht möglich: " + dbFehlerText(e), true); }
}
async function einladungSenden(id) {
  const p = teamPerson(id);
  if (!p || !(await bestaetige("Einladung senden?", `${p.name || p.email} bekommt eine E-Mail mit einem neuen Link zum Festlegen des Passworts.`, "Ja, senden"))) return;
  try { const res = await adminFunktion({ action: "send_invite", target_user_id: id }); toast(`Einladung an ${res.email} verschickt.`); }
  catch (e) { toast("Nicht verschickt: " + dbFehlerText(e), true); }
}
async function zugangSperren(id) {
  const p = teamPerson(id);
  if (!p) return;
  const sperren = p.aktiv !== false;
  // Die Datenbank lässt „aktiv“ nur den Betreiber (Super-Admin) ändern. Der Leitung das vorher klar sagen statt einer Fehlermeldung danach.
  if (!S.profil || S.profil.rolle !== "super_admin") { toast(sperren ? "Sperren kann nur der Betreiber. Wer aufhört: „Löschen“ drücken." : "Freischalten kann im Moment nur der Betreiber.", true); return; }
  if (!(await bestaetige(sperren ? "Zugang sperren?" : "Zugang freischalten?", sperren ? `${p.name || p.email} kann die App beim nächsten Start nicht mehr öffnen. Ist sie gerade offen, läuft sie bis dahin weiter. Bei Austritt zusätzlich „Neues Passwort“ drücken.` : `${p.name || p.email} kann sich wieder anmelden.`, sperren ? "Ja, sperren" : "Ja, freischalten"))) return;
  const res = await supa.from("profiles").update({ aktiv: !sperren }).eq("id", id).select("id");
  if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return; }
  for (const l of [S.team, S.lehrer]) { const x = l.find((y) => y.id === id); if (x) x.aktiv = !sperren; }
  toast(sperren ? "Gesperrt" : "Freigeschaltet"); zeichne();
}

/* ---------- Zugang bearbeiten / löschen (🗣 Serband 21.11.2026) ----------
   Die Server-Funktion prüft die Rechte noch einmal (update_account / delete_account). Hier nur, wer die Knöpfe sieht:
   Leitung: Fahrlehrer und Büro der eigenen Fahrschule. Betreiber: auch Leitung. Büro mit Verwalten-Recht (PIN): nur Fahrlehrer, ohne Rollenwechsel. */
function darfZugangAendern(p) {
  if (!p || !S.profil || p.rolle === "super_admin" || p.rolle === "entfernt" || p.id === S.user.id) return false;
  if (S.profil.rolle === "super_admin") return true;
  if (S.profil.rolle === "fahrschule_admin") return ["fahrlehrer", "buero"].includes(p.rolle);
  return p.rolle === "fahrlehrer" && darfPersonenVerwalten();
}
function zugangBearbeiten(id) {
  const p = teamPerson(id);
  if (!p || !darfZugangAendern(p)) return;
  const flErlaubnis = (p.fahrlehrerlaubnis || []).length > 0, betreiber = S.profil.rolle === "super_admin";
  // Unterrichtet selbst: Fahrlehrer und die Leitung mit „fährt selbst“
  const lehrt = (r, f) => r === "fahrlehrer" || (r === "fahrschule_admin" && f);
  const lehrtVorher = lehrt(p.rolle, p.faehrt_selbst === true);
  const rollen = [["fahrlehrer", "Fahrlehrer"], ["buero", "Büro"]].concat(betreiber ? [["fahrschule_admin", "Fahrschul-Leitung"]] : []);
  const rolleWahl = istAdmin()
    ? `<label class="voll">Rolle<select name="rolle">${rollen.map(([w, t]) => `<option value="${w}"${w === p.rolle ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>` : "";
  const faehrtTeil = betreiber ? `<label class="voll login-zeig" id="zbFaehrtZeile"${p.rolle === "fahrschule_admin" ? "" : " hidden"}><input type="checkbox" name="faehrt"${p.faehrt_selbst ? " checked" : ""}> Fährt selbst (eigene Schüler in der App, ganze Fahrschule in der App unter Einstellungen, Startseite)</label>` : "";
  const klassenTeil = flErlaubnis
    ? `<p class="leise klein voll" id="zbKlassen">Klassen: ${esc((p.klassen || []).join(", ") || "–")}. Sie kommen aus der Fahrlehrerlaubnis, ändern unter „Akte &amp; Klassen“.</p>`
    : `<div class="voll" id="zbKlassen"${lehrtVorher ? "" : " hidden"}>${klassenHaken(p.klassen || [])}</div>`;
  const dlg = oeffneDialog(`${p.name || p.email} bearbeiten`, `<div class="formular">
      <label class="voll">Name<input type="text" name="name" maxlength="100" required value="${esc(p.name || "")}"></label>
      ${rolleWahl}
      ${faehrtTeil}
      ${klassenTeil}
      ${p.ohne_app ? `<label class="voll">E-Mail für einen App-Zugang (freiwillig)<input type="email" name="email" placeholder="leer lassen = weiter ohne App"></label>
        <p class="leise klein voll">Mit E-Mail bekommt ${esc(p.name || "die Person")} eine Einladung und kann die App dann selbst nutzen.</p>` : ""}
      <p class="leise klein voll" id="zbRolleHinweis" hidden>So hat die Person keine eigenen Schüler mehr. Vorher alle Schüler und künftigen Termine einem anderen Fahrlehrer geben.</p>
    </div>`, async (form) => {
    const body = { action: "update_account", target_user_id: id, name: form.name.value.trim() };
    if (!body.name) { toast("Bitte einen Namen eintragen.", true); return false; }
    if (form.rolle) body.rolle = form.rolle.value;
    const rolle = form.rolle ? form.rolle.value : p.rolle;
    if (form.faehrt && rolle === "fahrschule_admin") body.faehrt_selbst = form.faehrt.checked;
    const faehrt = rolle === "fahrschule_admin" && (form.faehrt ? form.faehrt.checked : p.faehrt_selbst === true);
    if (!flErlaubnis && lehrt(rolle, faehrt)) body.klassen = [...form.querySelectorAll("input[name=kl]:checked")].map((x) => x.value);
    const mail = form.email ? form.email.value.trim() : "";
    if (mail) { body.email = mail; body.einladung_senden = true; }
    try {
      const res = await adminFunktion(body);
      if (res.passwort) setTimeout(() => { toast("Die E-Mail ging nicht raus. Bitte das Passwort selbst weitergeben.", true); zeigePasswort(res.email, res.passwort); }, 50);
      else toast(res.mail_gesendet ? `Gespeichert. Die Einladung ist an ${res.email} unterwegs.` : res.geaendert === false ? "Nichts geändert" : "Gespeichert");
      ladeDaten();
      return true;
    } catch (e) { toast("Nicht gespeichert: " + dbFehlerText(e), true); return false; }
  }, "Speichern");
  const sel = dlg.querySelector("select[name=rolle]"), box = dlg.querySelector("input[name=faehrt]");
  const umschalten = () => {
    const rolle = sel ? sel.value : p.rolle;
    const faehrt = rolle === "fahrschule_admin" && (box ? box.checked : p.faehrt_selbst === true);
    const z = dlg.querySelector("#zbFaehrtZeile"); if (z) z.hidden = rolle !== "fahrschule_admin";
    const k = dlg.querySelector("#zbKlassen"); if (k && !flErlaubnis) k.hidden = !lehrt(rolle, faehrt);
    dlg.querySelector("#zbRolleHinweis").hidden = !(lehrtVorher && !lehrt(rolle, faehrt));
  };
  if (sel) sel.addEventListener("change", umschalten);
  if (box) box.addEventListener("change", umschalten);
}
async function zugangLoeschen(id) {
  const p = teamPerson(id);
  if (!p || !darfZugangAendern(p)) return;
  const name = p.name || p.email || "Dieser Zugang";
  let check;
  try { check = await adminFunktion({ action: "check_delete", target_user_id: id }); }
  catch (e) { toast("Nicht möglich: " + dbFehlerText(e), true); return; }
  if (!check.ok) {
    oeffneDialog("Noch nicht löschen", `<p>${esc(check.hinweis || "Es ist noch etwas offen.")}</p>`, async () => true, "Verstanden", { festhalten: true });
    return;
  }
  if (!(await bestaetige(`${name} löschen?`, `${p.rolle === "buero" ? "Achtung: Das ist das gemeinsame Büro-Konto. Danach kommt niemand im Büro mehr hinein, auch nicht mit PIN. " : ""}${name} kann sich danach nicht mehr anmelden und verschwindet aus den Listen. Gefahrene Stunden, Verlauf und Abrechnungen bleiben erhalten. Die E-Mail-Adresse wird frei. Rückgängig machen geht nur über den Betreiber.`, `Ja, ${name} löschen`, "Abbrechen", true))) return;
  try {
    const res = await adminFunktion({ action: "delete_account", target_user_id: id });
    toast(`${name} ist gelöscht.${res.hinweis ? " " + res.hinweis : ""}`);
    ladeDaten();
  } catch (e) { toast("Nicht gelöscht: " + dbFehlerText(e), true); }
}

/* ---------- Fahrzeuge ---------- */
// Doppelt belegte Fahrzeuge in den nächsten 14 Tagen (gleiches Fahrzeug, überschneidende Zeit)
function fahrzeugKonflikteAlle() {
  const heute = KR.todayISO(), bis = KR.addDaysISO(heute, 14), out = [];
  const nach = {};
  for (const t of S.termine) {
    const name = terminAutoName(t); // W44: verbundenes Auto zuerst, sonst der Text
    if (!name || !t.von || !t.bis || t.art === "block" || t.datum < heute || t.datum > bis) continue;
    // Gesamtprüfung (K1): dieselbe Regel wie die Überschneidungs-Warnung (W25) – Name ohne Groß/Klein und Leerzeichen, abgesagte/abgebrochene zählen nicht
    if (kfDa() && !KR.terminZaehltFuerKonflikt(kfForm(t))) continue;
    const auto = terminAuto(t);
    const fz = auto ? "id:" + auto.id : (kfDa() ? KR.fahrzeugNorm(name) : name);
    (nach[t.datum + "|" + fz] = nach[t.datum + "|" + fz] || []).push(t);
  }
  for (const liste of Object.values(nach)) {
    liste.sort((a, b) => a.von.localeCompare(b.von));
    for (let i = 0; i < liste.length; i++) for (let j = i + 1; j < liste.length; j++) {
      if (KR.hm2min(liste[j].von) < KR.hm2min(liste[i].bis)) out.push([liste[i], liste[j]]);
    }
  }
  return out;
}
// K18 (🗣 23.11.2026): „Gesehen“. Schlüssel = beide Termine als „id|datum|von|bis|fahrzeug“, sortiert, mit „#“ verbunden.
// Ändert sich ein Termin (Zeit, Tag, Fahrzeug), ändert sich der Schlüssel und die Warnung kommt wieder.
// W44 Phase 1: Der Schlüssel nennt das Auto über die feste Verbindung (fahrzeug_id), nicht mehr über den Text: „Gesehen“ bleibt so auch
// nach einer Umbenennung gesehen. Termine ohne Verbindung behalten den Text. konfSchluesselAlt = Form bis v175 (nur Text):
// was damit schon als gesehen markiert wurde, gilt weiter.
function konfSchluessel(a, b) {
  const f = (t) => [t.id, t.datum, t.von, t.bis, t.fahrzeug_id || t.fahrzeug].join("|");
  return [f(a), f(b)].sort().join("#");
}
function konfSchluesselAlt(a, b) {
  const f = (t) => [t.id, t.datum, t.von, t.bis, t.fahrzeug].join("|");
  return [f(a), f(b)].sort().join("#");
}
function konfTabelleFehlt(err) { return !!err && (["42P01", "PGRST205"].includes(err.code) || err.status === 404 || /does not exist|could not find the table|not found/i.test(String(err.message || ""))); }
function konfGesehenSet() { return new Set((S.konfGesehen || []).map((x) => x.schluessel)); }
function fahrzeugKonflikte() {
  const alle = fahrzeugKonflikteAlle();
  if (!S.konfGesehen || !S.konfGesehen.length) return alle;
  const g = konfGesehenSet();
  return alle.filter(([a, b]) => !g.has(konfSchluessel(a, b)) && !g.has(konfSchluesselAlt(a, b)));
}
function konfGesehenListe() {
  if (!S.konfGesehen || !S.konfGesehen.length) return [];
  const g = new Map(S.konfGesehen.map((x) => [x.schluessel, x]));
  return fahrzeugKonflikteAlle().map(([a, b]) => ({ a, b, eintrag: g.get(konfSchluessel(a, b)) || g.get(konfSchluesselAlt(a, b)) })).filter((x) => x.eintrag);
}
// W34: Zuordnung „Wer fährt das Auto?“ und Buchungslink je Auto (https://…/buchen.html?typ=…&auto=<id>)
const FZ_BUCHUNG_URL = "https://serband1995-hue.github.io/Fahrlehrer-Kompass-/buchen.html";
// Spalte fahrlehrer_ids da? (Migration W34 noch nicht live: dann keine Zuordnung, nur der Link)
// Probe nur bei leerer Liste (sonst sieht man es an den Zeilen); Fehler still = Spalte fehlt
async function fzSpalteProbe() {
  if (S.fzSpalte != null || S.fahrzeuge.length || (S.fahrzeugeWeg || []).length || !S.fsId) return;
  try {
    const r = await supa.from("fahrschule_fahrzeuge").select("fahrlehrer_ids").eq("fahrschule_id", S.fsId).limit(1);
    S.fzSpalte = !r.error;
  } catch (e) { S.fzSpalte = false; }
  if (S.fzSpalte && /^#flotte/.test(location.hash)) zeichne();
}
function fzHatZuordnung() { return S.fzSpalte === true || S.fahrzeuge.concat(S.fahrzeugeWeg || []).some((f) => f && Object.prototype.hasOwnProperty.call(f, "fahrlehrer_ids")); }
function fzTypKurz(f) { const t = String(f.typ || "").toLowerCase(); return t === "automatik" ? "automatik" : (["schalt", "schalter"].includes(t) ? "schalt" : null); }
function fzLehrerListe(f) { return (Array.isArray(f.fahrlehrer_ids) ? f.fahrlehrer_ids : []).map((id) => S.lehrer.find((l) => l.id === id)).filter((l) => l && l.aktiv !== false); }
// Online buchbar: aktiv, mit Link-Namen (slug), nicht „ohne App“ (die haben keinen Kalender-Stand für die Online-Buchung)
function fzBuchbar(l) { return !!l && l.aktiv !== false && !!String(l.slug || "").trim() && !l.ohne_app; }
function fzVornamen(f) { return fzLehrerListe(f).filter(fzBuchbar).map(kVorname).join(", "); }
// Spalte „Fahrlehrer“: alle Zugeordneten, nicht buchbare klein/grau gekennzeichnet
function fzLehrerSpalte(f) { return fzLehrerListe(f).map((l) => fzBuchbar(l) ? esc(kVorname(l)) : `<span class="leise klein">${esc(kVorname(l))} (ohne Online-Buchung)</span>`).join(", "); }
function fzLink(f) { const t = fzTypKurz(f); return t ? `${FZ_BUCHUNG_URL}?typ=${t}&auto=${encodeURIComponent(f.id)}` : null; }
// Kurzform für die Tabelle (eine Zeile); die ganze Adresse steht im title und beim Kopieren
function fzLinkKurz(f) { const l = fzLink(f) || ""; const k = l.replace(/^https?:\/\/[^/]+\/[^/]+\//, ""); return k.length > 34 ? k.slice(0, 33) + "…" : k; }
// „Q2 Schalter · Patrick, Rami“: damit man sieht, welcher Link zu wem gehört. Bleibt mit „ · “ (Ohne KI-Look): der Text wird kopiert und weitergegeben, und das Komma trennt schon die Vornamen
function fzBeschriftung(f) { const v = fzVornamen(f); return (f.name || f.bezeichnung || "") + (v ? " · " + v : ""); }
async function fzLinkKopieren(f) {
  const link = fzLink(f); if (!link) return;
  const text = `${fzBeschriftung(f)}: ${link}`;
  try { await navigator.clipboard.writeText(text); toast("Link kopiert: " + fzBeschriftung(f)); }
  catch (e) { window.prompt("Link zum Auto (kopieren mit Strg+C):", text); }
}
function fzQrDrucken(f) {
  const link = fzLink(f);
  const q = link && typeof luQrMatrix === "function" ? luQrMatrix(link) : null;
  if (!q) { toast("Der QR-Code kann hier nicht erzeugt werden. Bitte den Link kopieren.", true); return; }
  const c = document.createElement("canvas"); c.width = 1200; c.height = 1500; const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, 1200, 1500); x.fillStyle = "#111"; x.textAlign = "center";
  const passend = (text, start, breite) => { let gr = start; do { x.font = `bold ${gr}px system-ui, sans-serif`; gr -= 4; } while (gr >= 28 && x.measureText(text).width > breite); };
  x.font = "bold 92px system-ui, sans-serif"; x.fillText("Fahrstunde buchen", 600, 130);
  passend(f.name || f.bezeichnung || "", 84, 1100); x.fillText(f.name || f.bezeichnung || "", 600, 235, 1100);
  const v = fzVornamen(f);
  x.fillStyle = "#111"; passend(v ? "Fahrlehrer: " + v : "", 64, 1100); if (v) x.fillText("Fahrlehrer: " + v, 600, 315, 1100);
  luQrMalen(x, q, 120, 360, 960);
  x.font = "44px system-ui, sans-serif"; x.fillText("QR-Code mit der Handy-Kamera scannen", 600, 1400);
  const bild = c.toDataURL("image/png");
  const body = `<div class="qr-blatt"><img class="qr-bild" src="${bild}" alt="QR-Code zum Buchen: ${esc(fzBeschriftung(f))}"></div>`;
  const html = DRUCK.dokument({ titel: "", fenstertitel: "QR-Code Auto: " + fzBeschriftung(f) + ((S.fs && S.fs.name) ? " – " + S.fs.name : ""), fussTitel: "Buchungs-QR " + fzBeschriftung(f), fahrschule: (S.fs && S.fs.name) || "", logo: DRUCK.logoUrl(S.fs && S.fs.slug), body, leiste: true,
    extraCss: ".qr-blatt{text-align:center;break-inside:avoid}.qr-bild{width:min(100%,150mm);height:auto}" });
  DRUCK.fenster("Buchungs-QR", html, { auto: false, blockiert: "Bitte Pop-ups für das Drucken erlauben." });
}
// Termine je Auto in den nächsten 7 Tagen (W44: über die feste Verbindung, sonst über den Namen)
function fzNutzung() {
  const heute = KR.todayISO(), bis = KR.addDaysISO(heute, 6), nutzung = {};
  for (const t of S.termine) if ((t.fahrzeug || t.fahrzeug_id) && t.datum >= heute && t.datum <= bis && t.art !== "block" && !t.geloescht) { const a = terminAuto(t); if (a) nutzung[a.id] = (nutzung[a.id] || 0) + 1; }
  return nutzung;
}
// W44: Tabelle der Autos. Mit geladenem Fuhrpark: Ampel je Auto, dringend zuerst, Suche und Filter (buero-fuhrpark.js); sonst wie bisher.
function fzTabelleHTML() {
  const nutzung = fzNutzung();
  const admin = istAdmin() || darfPersonenVerwalten();
  const typName = FZ_TYPEN;
  const zuord = fzHatZuordnung();
  const fp = typeof fpBereit === "function" && fpBereit();
  const { liste, treffer } = typeof fpSicht === "function" ? fpSicht() : { liste: S.fahrzeuge, treffer: null };
  if (!S.fahrzeuge.length) return `<p class="leer">Noch keine Autos eingetragen.</p>`;
  if (!liste.length) return `<p class="leer">Kein Auto passt zu Suche und Filter.</p>`;
  return `<table class="tabelle fp-tab"><thead><tr>${fp ? "<th>Auto und Stand</th>" : "<th>Auto</th><th>Typ</th>"}${zuord ? "<th>Fahrlehrer</th>" : ""}<th class="zahlspalte">Termine in 7 Tagen</th><th>Buchungslink</th><th></th></tr></thead><tbody>${liste.map((f) => { const typHTML = `${esc(typName[String(f.typ || "").toLowerCase()] || f.typ || "")}${f.klasse ? ` <span class="marke-pill">${esc(f.klasse)}</span>` : ""}`; // mit Fuhrpark stehen Art und Stand unter dem Namen (eine Spalte weniger als früher)
        const z = fp ? FP.zeileBuero(f, treffer && treffer.get(f.id) ? treffer.get(f.id).treffer : null, typHTML) : null; return `<tr${z ? ` class="${z.stufe}"` : ""}>
        ${z ? `<td>${z.name}${z.stand}</td>` : `<td><b>${esc(f.name || f.bezeichnung || "")}</b></td><td>${typHTML}</td>`}${zuord ? `<td class="fz-lehrer">${fzLehrerSpalte(f) || '<span class="leise">–</span>'}</td>` : ""}<td class="zahlspalte">${nutzung[f.id] || 0}</td>
        <td class="fz-link">${f.status === "verkauft" ? '<span class="leise klein">Verkauft: kein Buchungslink mehr</span>' : !fzLink(f) ? '<span class="leise klein">Nur für Pkw (Schaltung, Automatik)</span>' : (zuord && fzLehrerListe(f).length && !fzLehrerListe(f).some(fzBuchbar)) ? `<div class="fz-link-name"><b>${esc(f.name || f.bezeichnung || "")}</b></div><div class="leise klein">Noch kein Fahrlehrer mit Online-Buchung (ohne App)</div>` : (zuord && !fzLehrerListe(f).length) ? `<div class="fz-link-name"><b>${esc(f.name || f.bezeichnung || "")}</b></div><div class="leise klein fz-ohne-lehrer">Erst Fahrlehrer zuordnen (Bearbeiten), dann gibt es einen Buchungslink</div>` : `<div class="fz-link-name"><b>${esc(fzBeschriftung(f))}</b></div><div class="leise klein fz-link-url" title="${esc(fzLink(f))}">${esc(fzLinkKurz(f))}</div><div class="knopfreihe"><button class="knopf klein" data-fzlink="${esc(f.id)}" type="button">Link kopieren</button><button class="knopf klein" data-fzqr="${esc(f.id)}" type="button">QR drucken</button></div>`}</td>
        <td class="aktionen"><div class="aktionen-box">${admin ? `<button class="knopf klein" data-fzbearb="${esc(f.id)}" type="button">Bearbeiten</button><button class="knopf klein" data-fzweg="${esc(f.id)}" type="button">Entfernen</button>` : ""}</div></td></tr>`; }).join("")}</tbody></table>`;
}
function renderFlotte() {
  const konf = fahrzeugKonflikte(), gesehenListe = konfGesehenListe();
  const admin = istAdmin() || darfPersonenVerwalten();
  const typName = FZ_TYPEN;
  const fp = typeof fpBereit === "function" && fpBereit();
  const bild = fp ? FP.zusammenfassung(S.fahrzeuge).text : "";
  const fehlt = typeof fpDa === "function" && fpDa() && FP.stand().geladen && FP.stand().fehlt;
  return `${konf.length ? `<div class="karte warnkarte"><h2>${konf.length} Doppelbelegung${konf.length === 1 ? "" : "en"} in den nächsten 14 Tagen</h2><table class="tabelle konf-tab"><tbody>${konf.map(([a, b]) => `<tr>
      <td class="zeitspalte">${esc(datumDE(a.datum))}</td><td><b>${esc(terminAutoName(a))}</b></td>
      <td>${esc(a.von)}–${esc(a.bis)} ${esc(lehrerName(a.fahrlehrer_id))}</td><td>${esc(b.von)}–${esc(b.bis)} ${esc(lehrerName(b.fahrlehrer_id))}</td>${S.konfGesehen ? `<td class="aktionen"><div class="aktionen-box"><button class="knopf" type="button" data-konfgesehen="${esc(konfSchluessel(a, b))}">Gesehen</button></div></td>` : ""}</tr>`).join("")}</tbody></table></div>` : ""}
    ${gesehenListe.length ? `<details class="fz-weg fz-gesehen"><summary>${gesehenListe.length} als gesehen markiert</summary><table class="tabelle konf-tab"><tbody>${gesehenListe.map(({ a, b, eintrag }) => `<tr>
      <td class="zeitspalte">${esc(datumDE(a.datum))}</td><td><b>${esc(terminAutoName(a))}</b></td>
      <td>${esc(a.von)}–${esc(a.bis)} ${esc(lehrerName(a.fahrlehrer_id))}<br>${esc(b.von)}–${esc(b.bis)} ${esc(lehrerName(b.fahrlehrer_id))}</td>
      <td class="leise">${esc(eintrag.bearbeiter || "Büro")}${eintrag.gesehen_am ? ", " + esc(datumDE(String(eintrag.gesehen_am).slice(0, 10))) : ""}</td>
      <td class="aktionen"><div class="aktionen-box"><button class="knopf" type="button" data-konfwieder="${esc(eintrag.id)}">Wieder anzeigen</button></div></td></tr>`).join("")}</tbody></table></details>` : ""}
    ${typeof fpLeisteHTML === "function" && S.fahrzeuge.length ? fpLeisteHTML() : ""}
    <div class="karte"><div class="karte-kopf"><div><h2>Alle Autos (${S.fahrzeuge.length})</h2>${bild ? `<p class="fp-zahl">${esc(bild)}</p>` : ""}</div>${admin ? '<button class="knopf haupt" id="fzNeu" type="button">+ Auto</button>' : ""}</div>
      ${!fehlt && typeof fpFehler === "function" && fpFehler() ? `<p class="fp-meldung" id="fpFehler">${esc(fpFehler())} Die Liste der Autos geht wie bisher. <button type="button" class="knopf" id="fpNochmal">Noch einmal versuchen</button></p>` : ""}
      ${fehlt ? `<p class="fp-meldung">Fristen, Verlauf und Mängel werden gerade eingerichtet. Die Liste der Autos geht wie bisher.</p>` : ""}
      ${fp ? `<p class="fp-hinweis fp-legende">Rot: Frist überfällig oder Auto ausgefallen. Gelb: Frist in den nächsten 30 Tagen, offener Mangel oder Werkstatt. Ein Tipp auf den Namen öffnet die Akte.</p>` : ""}
      <div id="fpTabelle">${fzTabelleHTML()}</div>
      ${(S.fahrzeugeWeg || []).length ? `<details class="fz-weg"><summary>Entfernte Fahrzeuge (${S.fahrzeugeWeg.length})</summary><table class="tabelle"><tbody>${S.fahrzeugeWeg.map((f) => `<tr>
        <td><b>${esc(f.name || f.bezeichnung || "")}</b></td><td>${esc(typName[String(f.typ || "").toLowerCase()] || f.typ || "")}${f.klasse ? ` <span class="marke-pill">${esc(f.klasse)}</span>` : ""}</td>
        <td class="aktionen"><div class="aktionen-box">${admin ? `<button class="knopf klein" data-fzzurueck="${esc(f.id)}" type="button">Zurückholen</button>` : ""}</div></td></tr>`).join("")}</tbody></table></details>` : ""}
      ${admin ? "" : `<p class="leise klein">Fahrzeuge anlegen und entfernen dürfen die Fahrschul-Leitung und ${esc(verwalterNamen())}.</p>`}</div>`;
}
// Fahrzeug-Arten (Pkw wie bisher, dazu Lkw, Transporter C1 und Anhänger je Klasse)
const FZ_TYPEN = { schalt: "Schaltung", schalter: "Schaltung", automatik: "Automatik", lkw: "Lkw", transporter: "Transporter", anhaenger: "Anhänger" };
const FZ_KLASSE_VORSCHLAG = { schalt: "B", automatik: "B", lkw: "C", transporter: "C1", anhaenger: "BE" };
function fzGleicherName(name, ohneId) {
  const n = String(name || "").trim().toLowerCase();
  return S.fahrzeuge.find((x) => x.id !== ohneId && String(x.name || x.bezeichnung || "").trim().toLowerCase() === n) || null;
}
// Fahrzeug anlegen (f leer) oder ändern (f gesetzt)
function fahrzeugDialog(f) {
  const typen = [["schalt", "Pkw Schaltung"], ["automatik", "Pkw Automatik"], ["lkw", "Lkw (C)"], ["transporter", "Transporter (C1)"], ["anhaenger", "Anhänger"]];
  const zuordnen = fzHatZuordnung();
  // W44: Kennzeichen, Marke/Modell, Stand und Notiz – nur wenn die Datenbank die Spalten schon hat
  const mehr = fzAlle().some((x) => x && "status" in x) || (typeof fpBereit === "function" && fpBereit());
  const stand = (f && f.status) || "faehrt";
  const typAlt = f ? (String(f.typ || "").toLowerCase() === "schalter" ? "schalt" : String(f.typ || "").toLowerCase()) : "schalt";
  const dlg = oeffneDialog(f ? "Fahrzeug bearbeiten" : "Fahrzeug anlegen", `<div class="formular">
      <label class="voll">Bezeichnung (z. B. „Golf Schalter“)<input type="text" name="name" required maxlength="60" value="${esc(f ? (f.name || f.bezeichnung || "") : "")}"></label>
      <label>Art<select name="typ">${typen.map(([k, n]) => `<option value="${k}"${k === typAlt ? " selected" : ""}>${n}</option>`).join("")}</select></label>
      <label>Für Klasse<select name="klasse">${["B", "BE", "C1", "C1E", "C", "CE"].map((k) => `<option value="${k}"${f && f.klasse === k ? " selected" : ""}>${k}</option>`).join("")}</select></label>
      ${mehr ? `<label>Kennzeichen<input type="text" name="kennzeichen" maxlength="15" autocomplete="off" value="${esc(f ? (f.kennzeichen || "") : "")}"></label>
      <label>Marke und Modell<input type="text" name="marke_modell" maxlength="60" autocomplete="off" placeholder="z. B. VW Golf 8" value="${esc(f ? (f.marke_modell || "") : "")}"></label>
      <label class="voll">Stand<select name="status">${[["faehrt", "im Einsatz"], ["werkstatt", "in der Werkstatt"], ["ausgefallen", "ausgefallen"], ["verkauft", "verkauft (Verlauf bleibt erhalten)"]].map(([k, n]) => `<option value="${k}"${k === stand ? " selected" : ""}>${n}</option>`).join("")}</select></label>
      <label class="voll">Notiz zum Auto<input type="text" name="notiz" maxlength="300" autocomplete="off" placeholder="z. B. Zweitschlüssel liegt im Büro" value="${esc(f ? (f.notiz || "") : "")}"></label>` : ""}
      ${zuordnen ? `<fieldset class="voll fz-zuordnung"><legend>Wer fährt das Auto?</legend>${S.lehrer.filter((l) => l.aktiv !== false).map((l) => `<label class="wahl"><input type="checkbox" name="fahrlehrer" value="${esc(l.id)}"${f && Array.isArray(f.fahrlehrer_ids) && f.fahrlehrer_ids.includes(l.id) ? " checked" : ""}> ${esc(l.name || l.email)}</label>`).join("")}<p class="leise klein">Schüler, die den Link dieses Autos öffnen, buchen bei diesen Fahrlehrern.</p></fieldset>` : ""}</div>
      <p class="leise klein">Anhänger: die Klasse wählen, für die er gebraucht wird (BE, C1E oder CE).${f ? " Bei einer Umbenennung wirst du gefragt, ob künftige Termine mitgehen." : ""}</p>`, async (form) => {
    const name = form.name.value.trim();
    if (!name) { toast("Bitte eine Bezeichnung eintragen.", true); return false; }
    // W44: Zusatzfelder; das Getriebe folgt der Art (Pkw Schaltung/Automatik), andere Arten haben keins
    const zusatz = mehr ? { kennzeichen: form.kennzeichen.value.trim().toUpperCase() || null, marke_modell: form.marke_modell.value.trim() || null, notiz: form.notiz.value.trim() || null,
      getriebe: form.typ.value === "schalt" ? "schalter" : form.typ.value === "automatik" ? "automatik" : null } : {};
    // Stand nur mitschicken, wenn er hier geändert wurde: sonst überschriebe ein altes Fenster einen Ausfall, den die App eben gemeldet hat
    if (mehr && (!f || form.status.value !== stand)) zusatz.status = form.status.value;
    const gleich = fzGleicherName(name, f && f.id);
    if (gleich && !(await bestaetige("Name gibt es schon", `Ein Fahrzeug „${gleich.name || gleich.bezeichnung}“ ist schon in der Liste. Trotzdem ${f ? "so benennen" : "neu anlegen"}?`, f ? "Ja, so benennen" : "Ja, anlegen"))) return false;
    if (f) {
      const alt = f.name || f.bezeichnung || "";
      const heute = KR.todayISO();
      // W44: Fest verbundene künftige Termine (fahrzeug_id) benennt die Datenbank von selbst mit. Gefragt wird nur noch für Termine,
      // die das Auto nur als Text tragen.
      const verbunden = (t) => fzSpalteDa() && t.fahrzeug_id === f.id;
      // Termine, die fest an einem (anderen) Auto hängen, bleiben außen vor: sonst wanderten bei zwei gleichnamigen Autos fremde Termine mit
      const betroffen = name !== alt ? S.termine.filter((t) => t.fahrzeug === alt && !(fzSpalteDa() && t.fahrzeug_id) && t.datum >= heute && !t.geloescht) : [];
      let umbenennen = false;
      if (betroffen.length) {
        const w = await frageDrei(`${betroffen.length === 1 ? "1 künftigen Termin" : betroffen.length + " künftige Termine"} auch umbenennen?`,
          `„${alt}“ steht noch in ${betroffen.length === 1 ? "1 künftigen Termin" : betroffen.length + " künftigen Terminen"}. Mit dem neuen Namen „${name}“ stimmen Nutzung und Doppelbelegung auch dort. Vergangene Termine bleiben unverändert.`,
          "Ja, umbenennen", "Nein, nur das Fahrzeug", "Abbrechen");
        if (w === null) return false;
        umbenennen = w === "ja";
      }
      const werte = Object.assign({ name, typ: form.typ.value, klasse: form.klasse.value }, zusatz);
      if (zuordnen) werte.fahrlehrer_ids = [...form.querySelectorAll("input[name=fahrlehrer]:checked")].map((x) => x.value);
      const res = await supa.from("fahrschule_fahrzeuge").update(werte).eq("id", f.id).select("*");
      if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
      Object.assign(f, res.data[0]);
      if (name !== alt) S.termine.forEach((t) => { if (verbunden(t) && t.datum >= heute && !t.geloescht && !t.admin_entfernt_am) t.fahrzeug = name; }); // wie in der Datenbank
      let hinweis = "Fahrzeug geändert";
      if (umbenennen) {
        let abfrage = supa.from("kalender_termine").update({ fahrzeug: name, aktualisiert_am: new Date().toISOString() }).eq("fahrschule_id", S.fsId).eq("fahrzeug", alt).gte("datum", heute).eq("geloescht", false);
        if (fzSpalteDa()) abfrage = abfrage.is("fahrzeug_id", null); // nur reine Text-Termine (W44)
        if (terminSpalteDa("admin_entfernt_am")) abfrage = abfrage.is("admin_entfernt_am", null); // von der Leitung entfernte Termine lässt die Datenbank nicht ändern
        const r = await abfrage.select("*");
        if (r.error) toast("Fahrzeug geändert, die Termine aber nicht: " + dbFehlerText(r.error), true);
        else { const ids = new Set((r.data || []).map((x) => x.id)); const neu = new Map((r.data || []).map((x) => [x.id, x])); S.termine.forEach((t) => { if (ids.has(t.id)) { t.fahrzeug = name; if ("fahrzeug_id" in neu.get(t.id)) t.fahrzeug_id = neu.get(t.id).fahrzeug_id; } }); /* die Datenbank verbindet dabei mit dem Auto */ hinweis = `Fahrzeug geändert, ${ids.size} künftige Termine umbenannt`; }
      }
      toast(hinweis); zeichne(); if (typeof FP !== "undefined") FP.akteZeichnen(); return true;
    }
    const neuWerte = Object.assign({ fahrschule_id: S.fsId, name, typ: form.typ.value, klasse: form.klasse.value, aktiv: true }, zusatz);
    if (zuordnen) neuWerte.fahrlehrer_ids = [...form.querySelectorAll("input[name=fahrlehrer]:checked")].map((x) => x.value);
    const res = await supa.from("fahrschule_fahrzeuge").insert(neuWerte).select("*");
    if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
    S.fahrzeuge.push(res.data[0]); toast("Fahrzeug angelegt"); zeichne(); return true;
  }, f ? "Speichern" : "Anlegen");
  const typ = dlg.querySelector("select[name=typ]"), kl = dlg.querySelector("select[name=klasse]");
  typ.addEventListener("change", () => { kl.value = FZ_KLASSE_VORSCHLAG[typ.value] || "B"; });
}
async function konfGesehenSetzen(schluessel) {
  const res = await supa.from("fahrzeug_konflikt_gesehen").insert({ fahrschule_id: S.fsId, schluessel }).select("*");
  if (res.error && konfTabelleFehlt(res.error)) { S.konfGesehen = null; zeichne(); return; }
  if (res.error && res.error.code === "23505") { // schon von jemand anderem als gesehen markiert: frisch laden statt Fehler
    const neu = await alleSeiten(() => supa.from("fahrzeug_konflikt_gesehen").select("*").eq("fahrschule_id", S.fsId).order("gesehen_am", { ascending: false }).order("id"), 1000, GEKAPPT_MAX); // W33
    if (!neu.error && Array.isArray(neu.data)) S.konfGesehen = neu.data;
    zeichne(); toast("Schon als gesehen markiert"); return;
  }
  if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return; }
  const z = res.data[0];
  S.konfGesehen = (S.konfGesehen || []).concat(z);
  zeichne();
  toastUndo("Doppelbelegung als gesehen markiert", async () => { await konfGesehenLoeschen(z.id, "Wieder in der Warnung"); });
}
async function konfGesehenLoeschen(id, text) {
  const res = await supa.from("fahrzeug_konflikt_gesehen").delete().eq("id", id).select("id");
  if (!res.error && res.data && !res.data.length) { // schon von jemand anderem zurückgenommen: wie Erfolg
    S.konfGesehen = (S.konfGesehen || []).filter((x) => x.id !== id); zeichne(); if (text) toast(text); return;
  }
  if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return; }
  S.konfGesehen = (S.konfGesehen || []).filter((x) => x.id !== id);
  zeichne();
  if (text) toast(text);
}
let konfBusy = false;
function bindeFlotte(ziel, nurTabelle) {
  if (!nurTabelle && typeof fpLeisteBinden === "function") fpLeisteBinden(ziel); // W44: Suche und Filter
  const fpNochmal = ziel.querySelector("#fpNochmal");
  if (fpNochmal) fpNochmal.addEventListener("click", async () => { fpNochmal.disabled = true; await fpLaden(); zeichne(); });
  // Sperre: Doppeltipp darf keine zweite Zeile erwischen (die nächste rückt sonst unter den Finger)
  const konfSperre = async (fn) => {
    if (konfBusy) return;
    konfBusy = true;
    ziel.querySelectorAll("[data-konfgesehen],[data-konfwieder]").forEach((x) => { x.disabled = true; });
    try { await fn(); } finally {
      ziel.querySelectorAll("[data-konfgesehen],[data-konfwieder]").forEach((x) => { x.disabled = false; });
      setTimeout(() => { konfBusy = false; }, 800);
    }
  };
  ziel.querySelectorAll("[data-konfgesehen]").forEach((b) => b.addEventListener("click", () => konfSperre(() => konfGesehenSetzen(b.dataset.konfgesehen))));
  ziel.querySelectorAll("[data-konfwieder]").forEach((b) => b.addEventListener("click", () => konfSperre(() => konfGesehenLoeschen(b.dataset.konfwieder, "Wieder in der Warnung"))));
  ziel.querySelectorAll("[data-fzlink]").forEach((b) => b.addEventListener("click", () => { const f = S.fahrzeuge.find((x) => x.id === b.dataset.fzlink); if (f) fzLinkKopieren(f); }));
  ziel.querySelectorAll("[data-fzqr]").forEach((b) => b.addEventListener("click", () => { const f = S.fahrzeuge.find((x) => x.id === b.dataset.fzqr); if (f) fzQrDrucken(f); }));
  const neu = ziel.querySelector("#fzNeu");
  if (neu) neu.addEventListener("click", () => fahrzeugDialog(null));
  ziel.querySelectorAll("[data-fzbearb]").forEach((b) => b.addEventListener("click", () => {
    const f = S.fahrzeuge.find((x) => x.id === b.dataset.fzbearb);
    if (f) fahrzeugDialog(f);
  }));
  ziel.querySelectorAll("[data-fzweg]").forEach((b) => b.addEventListener("click", async () => {
    const f = S.fahrzeuge.find((x) => x.id === b.dataset.fzweg);
    if (!f) return; // K7: ohne Rückfrage, Rückgängig und „Entfernte Fahrzeuge“
    const res = await supa.from("fahrschule_fahrzeuge").update({ aktiv: false }).eq("id", f.id).select("id");
    if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return; }
    S.fahrzeuge = S.fahrzeuge.filter((x) => x.id !== f.id); S.fahrzeugeWeg = (S.fahrzeugeWeg || []).concat(Object.assign(f, { aktiv: false }));
    zeichne();
    toastUndo("Fahrzeug entfernt", async () => { if (await fahrzeugZurueck(f.id)) toast("Fahrzeug ist wieder da"); });
  }));
  ziel.querySelectorAll("[data-fzzurueck]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true;
    const f = (S.fahrzeugeWeg || []).find((x) => x.id === b.dataset.fzzurueck);
    if (f && fzGleicherName(f.name || f.bezeichnung, f.id) && !(await bestaetige("Name gibt es schon", `Ein Fahrzeug „${f.name || f.bezeichnung}“ ist schon in der Liste. Trotzdem zurückholen?`, "Ja, zurückholen"))) { b.disabled = false; return; }
    if (await fahrzeugZurueck(b.dataset.fzzurueck)) toast("Fahrzeug ist wieder da"); else b.disabled = false;
  }));
}
async function fahrzeugZurueck(id) {
  const f = (S.fahrzeugeWeg || []).find((x) => x.id === id);
  if (!f) return false;
  const res = await supa.from("fahrschule_fahrzeuge").update({ aktiv: true }).eq("id", id).select("id");
  if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
  S.fahrzeugeWeg = S.fahrzeugeWeg.filter((x) => x.id !== id);
  f.aktiv = true;
  if (!S.fahrzeuge.some((x) => x.id === id)) S.fahrzeuge.push(f);
  zeichne();
  return true;
}

/* ---------- Dialoge ----------
   Jedes Fenster bekommt beim Öffnen einen eigenen Verlaufseintrag (history.pushState): Die Zurück-Taste des Browsers
   schließt dann nur das oberste Fenster, nicht die Seite. Hat das Fenster Eingaben, wird vorher gefragt.
   Schließt man es anders (✕, Speichern, Abbrechen), nimmt es seinen Eintrag wieder zurück.
   Beim Sperren (PIN) werden Fenster mit Eingaben nur versteckt und nach der PIN derselben Person wieder gezeigt. */
const FENSTER = [];   // offene Fenster, das oberste zuletzt
const GEPARKT = [];   // Fenster mit Eingaben, die beim Sperren nur versteckt wurden: { dlg, wer }
let fensterZaehler = 0, ignorierePop = 0, ignoriereTimer = null, rueckSchritte = 0, rueckTimer = null;
function verlaufPush(dlg) {
  try { history.pushState({ fenster: dlg._nr }, ""); dlg._verlauf = true; } catch (e) { dlg._verlauf = false; }
}
// Eigenen Verlaufseintrag zurücknehmen, ohne die Seite zu wechseln. Mehrere Fenster, die zugleich zugehen, werden ein einziger Schritt.
function verlaufZurueck(dlg) {
  if (!dlg._verlauf) return;
  dlg._verlauf = false;
  rueckSchritte++;
  clearTimeout(rueckTimer);
  rueckTimer = setTimeout(() => {
    const n = rueckSchritte; rueckSchritte = 0;
    if (!(history.state && history.state.fenster != null)) return; // wir stehen schon nicht mehr auf einem Fenster-Eintrag
    ignorierePop++;
    clearTimeout(ignoriereTimer);
    ignoriereTimer = setTimeout(() => { ignorierePop = 0; }, 1500);
    history.go(-n);
  }, 0);
}
// Eingaben, die verloren gingen: etwas im Formular geändert, oder ein angefangener (noch nicht gesendeter) Text in Notiz-/Aufgaben-Block
// (die Blöcke speichern sich selbst; nur ihr Entwurfstext zählt)
function hatEingabe(d) {
  return !!d.dataset.geaendert || [...d.querySelectorAll("[data-entwurf] textarea")].some((t) => t.value.trim());
}
function hatEingaben() {
  return (typeof akteEntwurfText === "function" && akteEntwurfText()) || FENSTER.concat(GEPARKT.map((g) => g.dlg)).some((d) => hatEingabe(d) && !d.dataset.festhalten);
}
// Nutzer will ein Fenster schließen (✕, Abbrechen, Esc, Zurück-Taste): bei Eingaben erst fragen
async function versucheSchliessen(dlg) {
  if (!dlg.open) return true;
  if (dlg.dataset.festhalten) return false;
  if (hatEingabe(dlg)) {
    if (dlg._fragt) return false;
    dlg._fragt = true;
    let ok = false;
    const f = dlg._frage || ["Eingaben verwerfen?", "Was du eingegeben hast, ist noch nicht gespeichert und geht verloren.", "Ja, verwerfen", "Weiter bearbeiten"]; // _frage: eigener Text, z. B. nach dem Import
    try { ok = await bestaetige(f[0], f[1], f[2], f[3], true); } finally { dlg._fragt = false; }
    if (!ok) return false;
  }
  if (dlg.open) dlg.close();
  return true;
}
// Sperre/Leerlauf: alle Fenster zu, aber Eingaben bleiben im Hintergrund erhalten
function parkeFenster() {
  const offen = [...document.querySelectorAll("dialog[open]")].reverse();
  for (const d of offen) {
    if (d._parken || (hatEingabe(d) && !d.dataset.festhalten)) d._geparkt = true; // _parken: Fenster, dessen Inhalt es nur jetzt gibt (Links zur Unterschrift)
    d.close();
  }
}
function stelleFensterWieder() {
  const liste = GEPARKT.splice(0).sort((a, b) => a.dlg._nr - b.dlg._nr);
  if (!liste.length) return;
  const ich = (S.sitzung && S.sitzung.id) || null;
  let da = 0;
  for (const g of liste) {
    if (g.wer !== ich) { g.dlg.remove(); continue; } // eine andere Person hat sich angemeldet: fremde Eingaben nicht zeigen
    FENSTER.push(g.dlg); verlaufPush(g.dlg); g.dlg.showModal(); da++;
  }
  if (da) toast(da === 1 ? "Dein Fenster mit den Eingaben ist wieder da." : "Deine Fenster mit den Eingaben sind wieder da.");
}
function verwirfGeparkt() { GEPARKT.splice(0).forEach((g) => g.dlg.remove()); }
window.addEventListener("popstate", async () => {
  if (ignorierePop > 0) { ignorierePop--; return; }
  const oben = FENSTER[FENSTER.length - 1];
  if (!oben) return; // gewöhnliche Navigation
  oben._verlauf = false; // dieser Eintrag ist gerade verbraucht
  if (oben.dataset.festhalten || (hatEingabe(oben) && oben.open)) {
    // bleibt vorerst offen: Eintrag wieder hinlegen, dann bei Eingaben fragen
    verlaufPush(oben);
    if (!oben.dataset.festhalten) await versucheSchliessen(oben);
    return;
  }
  if (oben.open) oben.close();
});
window.addEventListener("beforeunload", (e) => {
  if (hatEingaben()) { e.preventDefault(); e.returnValue = ""; }
});
// Nach dem Neuladen steht noch ein Fenster-Eintrag im Verlauf: einmal zurück, damit „Zurück“ nicht ins Leere läuft
if (history.state && history.state.fenster != null) { ignorierePop++; setTimeout(() => { ignorierePop = 0; }, 1500); try { history.back(); } catch (e) { /* egal */ } }

/* Weiches Schließen: Das echte Fenster verschwindet wie bisher sofort (keine doppelten IDs, keine Kollision mit einem sofort neu
   geöffneten Fenster). Eine Kopie blendet dabei in 180 ms aus. Sie liegt in einem geschlossenen Schatten-Baum (für Skripte, Tests und
   Vorlese-Programme unsichtbar), ist inert und fängt keine Klicks. Bei „weniger Bewegung“ gibt es sie nicht. */
let GEIST_CSS;
function geistCss() {
  if (GEIST_CSS !== undefined) return GEIST_CSS;
  GEIST_CSS = null;
  try {
    let t = "";
    for (const sh of document.styleSheets) { try { for (const r of sh.cssRules) t += r.cssText + "\n"; } catch (e) {} }
    const b = new CSSStyleSheet(); b.replaceSync(t); GEIST_CSS = b;
  } catch (e) { GEIST_CSS = null; }
  return GEIST_CSS;
}
function geistMachen(dlg) {
  try {
    if (window.matchMedia("(prefers-reduced-motion:reduce)").matches || !dlg.open) return;
    const css = geistCss(); if (!css || !document.body.animate) return;
    const r = dlg.getBoundingClientRect(); if (r.width < 10 || r.height < 10) return;
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true"); host.inert = true;
    host.style.cssText = "position:fixed;inset:0;z-index:2147483000;pointer-events:none;font:16px/1.5 'Plus Jakarta Sans',system-ui,sans-serif;color:var(--txt);";
    const root = host.attachShadow({ mode: "closed" });
    root.adoptedStyleSheets = [css];
    const kopie = dlg.cloneNode(true);
    // aktuelle Eingaben statt der Anfangswerte zeigen (cloneNode kopiert nur Attribute)
    const vor = dlg.querySelectorAll("input,textarea,select"), nach = kopie.querySelectorAll("input,textarea,select");
    vor.forEach((o, i) => {
      const c = nach[i]; if (!c) return;
      if (o.tagName === "TEXTAREA") c.textContent = o.value;
      else if (o.tagName === "SELECT") [...c.options].forEach((op, k) => { if (o.options[k] && o.options[k].selected) op.setAttribute("selected", ""); else op.removeAttribute("selected"); });
      else if (o.type === "checkbox" || o.type === "radio") { if (o.checked) c.setAttribute("checked", ""); else c.removeAttribute("checked"); }
      else c.setAttribute("value", o.value);
    });
    kopie.querySelectorAll("[id],[name],[for],[autofocus]").forEach((e) => { e.removeAttribute("id"); e.removeAttribute("name"); e.removeAttribute("for"); e.removeAttribute("autofocus"); });
    const grund = document.createElement("div"); grund.className = "geist-grund";
    const box = document.createElement("div"); box.className = "dialog geist" + (dlg.classList.contains("h-gespraech") ? " h-gespraech" : ""); box.innerHTML = kopie.innerHTML;
    box.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;margin:0;max-height:none;`;
    root.append(grund, box);
    document.body.appendChild(host);
    const t = { duration: 180, easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" };
    box.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(6px)" }], t);
    const a = grund.animate([{ opacity: 1 }, { opacity: 0 }], t);
    a.onfinish = () => host.remove();
    setTimeout(() => host.remove(), 400);
  } catch (e) {}
}
function oeffneDialog(titel, inhalt, speichern, knopfText, optionen) {
  const o = optionen || {};
  const dlg = document.createElement("dialog");
  dlg.className = "dialog";
  dlg._nr = ++fensterZaehler;
  dlg.innerHTML = `<form method="dialog" class="dialog-form">
      <header><h2>${esc(titel)}</h2>${o.festhalten ? "" : '<button class="knopf klein" type="button" data-schliessen aria-label="Schließen">✕</button>'}</header>
      <div class="dialog-inhalt">${inhalt}</div>
      <footer>${o.festhalten ? "" : `<button class="knopf" type="button" data-schliessen>${esc(o.abbrechenText || "Abbrechen")}</button>`}<button class="knopf haupt" value="ok" type="submit">${esc(knopfText || "Speichern")}</button></footer>
    </form>`;
  document.body.appendChild(dlg);
  const schliesseEcht = dlg.close.bind(dlg);
  dlg.close = (...a) => { if (!dlg._geparkt) geistMachen(dlg); schliesseEcht(...a); };
  const form = dlg.querySelector("form");
  // Abbrechen und ✕ sind keine Absende-Knöpfe: Enter speichert, und das Schließen klappt auch bei leeren Pflichtfeldern
  dlg.querySelectorAll("[data-schliessen]").forEach((b) => b.addEventListener("click", () => versucheSchliessen(dlg)));
  let laeuft = false;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (laeuft) return; // Doppelklick oder zweimal Enter: nur einmal speichern
    laeuft = true;
    const alteMeldung = dlg.querySelector(".dialog-meldung"); if (alteMeldung) alteMeldung.remove();
    const knopf = dlg.querySelector("footer button[value=ok]");
    try { if ((await speichern(form)) !== false) dlg.close(); } finally { knopf.disabled = false; laeuft = false; }
  });
  dlg.addEventListener("close", () => {
    const i = FENSTER.indexOf(dlg); if (i >= 0) FENSTER.splice(i, 1);
    verlaufZurueck(dlg);
    undoPlatzieren();
    if (dlg._geparkt) { dlg._geparkt = false; GEPARKT.push({ dlg, wer: (S.sitzung && S.sitzung.id) || S.zuletztWer || null }); return; }
    dlg.remove();
  });
  // Immer schließbar: Abbrechen, ✕ (ohne Pflichtfeld-Prüfung), Esc, und ein Klick neben das Fenster (nur solange nichts eingegeben wurde).
  // Mit Eingaben fragen ✕, Abbrechen, Esc und Zurück-Taste vorher „Eingaben verwerfen?“.
  form.addEventListener("input", (e) => { if (!e.target.closest("[data-entwurf]")) dlg.dataset.geaendert = "1"; });
  if (o.festhalten) dlg.dataset.festhalten = "1";
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); if (!o.festhalten) versucheSchliessen(dlg); }); // Zugangsdaten: nicht versehentlich wegklicken
  dlg.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); if (!o.festhalten) versucheSchliessen(dlg); } });
  // Doppelklick auf den Öffnen-Knopf: der zweite Klick landet neben dem Fenster und darf es nicht gleich wieder schließen
  if (!o.festhalten) dlg.addEventListener("mousedown", (e) => { if (e.target === dlg && !hatEingabe(dlg) && !dlg.dataset.festhalten && e.detail < 2) dlg.close(); });
  FENSTER.push(dlg);
  verlaufPush(dlg);
  dlg.showModal();
  undoPlatzieren();
  const erstes = dlg.querySelector(".dialog-inhalt input, .dialog-inhalt select");
  if (erstes) erstes.focus();
  return dlg;
}
function bestaetige(titel, text, jaText, neinText, vorsichtig) {
  return new Promise((ok) => {
    let ergebnis = false;
    const dlg = oeffneDialog(titel, `<p style="white-space:pre-line">${esc(text)}</p>`, () => { ergebnis = true; }, jaText || "Ja", neinText ? { abbrechenText: neinText } : undefined);
    // vorsichtig: die zerstörende Antwort ist nicht der Hauptknopf, „Nein“ hat den Fokus (Enter verwirft nichts)
    if (vorsichtig) {
      const ja = dlg.querySelector("footer .haupt");
      const nein = [...dlg.querySelectorAll("footer button")].find((b) => b !== ja && b.textContent.trim() === (neinText || "").trim());
      if (ja) ja.classList.remove("haupt");
      if (nein) { nein.classList.add("haupt"); setTimeout(() => nein.focus(), 0); }
    }
    dlg.addEventListener("close", () => ok(ergebnis));
  });
}
// Drei Wege: „ja“, „nein“ oder null (abgebrochen: ✕, Esc, Abbrechen, Zurück)
function frageDrei(titel, text, jaText, neinText, abbrechenText) {
  return new Promise((ok) => {
    let ergebnis = null;
    const dlg = oeffneDialog(titel, `<p>${esc(text)}</p>`, () => { ergebnis = "ja"; }, jaText, { abbrechenText: abbrechenText || "Abbrechen" });
    const fuss = dlg.querySelector("footer .haupt");
    const nein = document.createElement("button");
    nein.type = "button"; nein.className = "knopf"; nein.textContent = neinText; nein.dataset.nein = "1";
    nein.addEventListener("click", () => { ergebnis = "nein"; dlg.close(); });
    fuss.before(nein);
    dlg.addEventListener("close", () => ok(ergebnis));
  });
}

/* ---------- Daten ---------- */
// Supabase liefert höchstens 1000 Zeilen je Abfrage: seitenweise laden, damit nie still etwas fehlt
// W33 (P1.5): max = gewollte Obergrenze (die neuesten max Zeilen). Wird sie erreicht, steht mehr: true im Ergebnis –
// dann sagt die Seite sichtbar „es gibt mehr“ (gekapptHinweis), statt still abzuschneiden.
async function alleSeiten(abfrage, seite = 1000, max = 50000) {
  const alle = [];
  const ziel = max + 1; // eine Zeile mehr holen: nur dann gibt es wirklich mehr (bei genau max kein Hinweis)
  for (let von = 0; von < ziel; von += seite) {
    const n = Math.min(seite, ziel - von);
    const res = await abfrage().range(von, von + n - 1);
    if (res.error) return res;
    alle.push(...(res.data || []));
    if (!res.data || res.data.length < n) break;
  }
  const mehr = alle.length > max;
  if (mehr) alle.length = max;
  return { data: alle, error: null, mehr };
}
// W33 (P1.5): Listen, die nur bis zu einer Obergrenze geladen werden. Einmal je Sitzung sichtbar melden, dazu im Stand-Hinweis.
const GEKAPPT_NAMEN = { notizen: "Notizen", aufgaben: "Aufgaben", zahlungsMails: "Zahlungsmails", konfGesehen: "gesehene Fahrzeug-Überschneidungen", erinnerungsMails: "Erinnerungsmails" };
function gekapptHinweis(ergebnisse) {
  const namen = Object.keys(ergebnisse).filter((k) => ergebnisse[k] && ergebnisse[k].mehr).map((k) => GEKAPPT_NAMEN[k] || k);
  S.gekappt = namen;
  if (!namen.length) return "";
  const text = "Sehr viele Einträge: Bei " + namen.join(", ") + " sind nur die neuesten " + GEKAPPT_MAX.toLocaleString("de-DE") + " geladen, ältere fehlen hier.";
  if (!S.gekapptGemeldet) { S.gekapptGemeldet = true; console.warn("[Kompass] Obergrenze erreicht:", namen.join(", ")); toast(text); }
  return text;
}
const GEKAPPT_MAX = 5000;
async function ladeDaten() {
  const nr = ++S.ladeNr;
  const fsId = S.fsId;
  const zmT0 = Date.now(); // Werkstatt 11: ein Eintrag, der nach Ladebeginn entsteht, darf nicht verloren gehen
  setStatus("", "lade …");
  if (window.KE) { KE.lade(supa, fsId); if (KR.setzeSonderMinuten) KR.setzeSonderMinuten(KE.zahl("fahrstunden.sonderfahrt", "minuten", 45, 30, 90)); } // W11: Einstellungen der Fahrschule (wirft nie); W13: Einheit sofort aus dem Gemerkten
  try {
    const [fs, lehrer, schueler, termine, pruefungen, fahrzeuge, pakete, pTermine, fcAbg, verk, prov, team, notizen, gelesen, aufgaben, personen, theorie, fahrzeugeWeg, preise, zahlungsdaten, zahlungsMails, konfGes, verkauft, eltern, erinnerungsMails, reaktRegel, ptTage, aufgabenSpalten, vertragsdaten] = await Promise.all([
      supa.from("fahrschulen").select("*").eq("id", fsId).single(),
      // Fahrlehrer: auch die Leitung, die selbst fährt (faehrt_selbst), nicht die reine Leitung
      supa.from("profiles").select("*").eq("fahrschule_id", fsId).in("rolle", ["fahrlehrer", "super_admin", "fahrschule_admin"]).order("name"),
      alleSeiten(() => supa.from("schueler").select("*").eq("fahrschule_id", fsId).neq("status", "geloescht").order("name").order("id")),   // W33: seitenweise (sonst still höchstens 1000 Schüler)
      alleSeiten(() => supa.from("kalender_termine").select("*").eq("fahrschule_id", fsId).eq("geloescht", false).gte("datum", KR.addDaysISO(KR.todayISO(), -DATEN_TAGE)).order("datum").order("id")),
      // seitenweise (sonst schneidet die Datenbank bei 1000 Zeilen still ab – Durchfallgründe/Statistik würden fehlen)
      alleSeiten(() => supa.from("kalender_pruefungen").select("*").eq("fahrschule_id", fsId).eq("geloescht", false).order("id")),
      supa.from("fahrschule_fahrzeuge").select("*").eq("fahrschule_id", fsId).eq("aktiv", true).order("erstellt_am"),
      supa.from("fahrschule_pakete").select("*").eq("fahrschule_id", fsId),
      alleSeiten(() => supa.from("pruefungstermine").select("*").eq("fahrschule_id", fsId).gte("datum", KR.addDaysISO(KR.todayISO(), -DATEN_TAGE)).order("datum").order("von").order("id")),
      alleSeiten(() => supa.from("fc_abgaben").select("*").eq("fahrschule_id", fsId).gte("zeitraum_von", KR.addDaysISO(KR.todayISO(), -200)).order("bestaetigt_am", { ascending: false }).order("id")),
      // W33: Verkäufe und Provisionen vollständig (Summen und Lohn rechnen damit; .limit(2000) wurde still bei 1000 abgeschnitten)
      alleSeiten(() => supa.from("fahrschule_empfehlungen").select("*").eq("fahrschule_id", fsId).order("erstellt_am", { ascending: false }).order("id")),
      alleSeiten(() => supa.from("provisionen").select("*").eq("fahrschule_id", fsId).order("erstellt_am", { ascending: false }).order("id")),
      supa.from("profiles").select("*").eq("fahrschule_id", fsId).order("name"),
      alleSeiten(() => supa.from("schueler_notizen").select("*").eq("fahrschule_id", fsId).order("erstellt_am", { ascending: false }).order("id"), 1000, GEKAPPT_MAX),
      // W33: Gelesen-Marken vollständig – fehlt eine, erscheint eine alte Notiz wieder als ungelesen
      alleSeiten(() => supa.from("schueler_notiz_gelesen").select("*").order("notiz_id").order("fahrlehrer_id")),
      alleSeiten(() => supa.from("schueler_aufgaben").select("*").eq("fahrschule_id", fsId).order("erstellt_am", { ascending: false }).order("id"), 1000, GEKAPPT_MAX),
      supa.from("buero_personen").select("id,name,telefon,hat_pin,pin_neu_noetig,pin_frei_bis,darf_verwalten,aktiv,gesperrt_bis").eq("fahrschule_id", fsId).order("name"),
      alleSeiten(() => supa.from("theorie_teilnahme").select("id,schueler_id,lektion,datum,bearbeiter").eq("fahrschule_id", fsId).is("entfernt_am", null).order("datum").order("id")).catch(() => null),
      supa.from("fahrschule_fahrzeuge").select("*").eq("fahrschule_id", fsId).eq("aktiv", false).order("erstellt_am"),
      alleSeiten(() => supa.from("fahrschule_preise").select("*").eq("fahrschule_id", fsId).order("gueltig_ab").order("angelegt_am").order("id")),   // K9; fehlt die Tabelle → null. Seitenweise: nach etwa 12 Preisrunden wären es über 1000 Zeilen, und die neuesten Preise fehlten still
      supa.from("fahrschule_zahlungsdaten").select("*").eq("fahrschule_id", fsId).maybeSingle(),   // Werkstatt 11 (Zahlungsmail); fehlt die Tabelle → Abschnitt „noch nicht eingerichtet“
      alleSeiten(() => supa.from("zahlungs_mails").select("*").eq("fahrschule_id", fsId).order("angelegt_am", { ascending: false }).order("id"), 1000, GEKAPPT_MAX),
      alleSeiten(() => supa.from("fahrzeug_konflikt_gesehen").select("*").eq("fahrschule_id", fsId).order("gesehen_am", { ascending: false }).order("id"), 1000, GEKAPPT_MAX),   // K18; fehlt die Tabelle → null, kein „Gesehen“-Knopf
      alleSeiten(() => supa.from("schueler_pakete").select("*").eq("fahrschule_id", fsId).is("storniert_am", null).order("id")),   // Werkstatt 13: aktive verkaufte Pakete; fehlt die Tabelle → null
      alleSeiten(() => supa.from("schueler_eltern").select("*").eq("fahrschule_id", fsId).order("schueler_id")),   // W14 Eltern-Mail; fehlt die Tabelle → kein Eltern-Feld
      alleSeiten(() => supa.from("erinnerungs_mails").select("*").eq("fahrschule_id", fsId).order("angelegt_am", { ascending: false }).order("id"), 1000, GEKAPPT_MAX),   // W15 S5; fehlt die Tabelle → keine Erinnerungs-Knöpfe
      holeReaktRegel(fsId),   // W15: Regel der Reaktivierung (entfällt, Monate); fehlt die Funktion → alte Regel
      typeof ptLaden === "function" ? ptLaden(fsId) : null,   // W21: Prüfungstage (Fenster); null = Migration fehlt → alte Tafel
      supa.from("schueler_aufgaben").select("geloescht_am,fuer_profil_id").limit(1),   // R3 T2: gibt es die neuen Spalten schon?
      typeof vdHolen === "function" ? vdHolen(fsId) : null,   // R4 C: Angaben für den Ausbildungsvertrag; fehlt die Tabelle → kein Reiter „Vertrag“
    ]);
    if (nr !== S.ladeNr) return; // inzwischen wurde neu geladen oder die Fahrschule gewechselt
    S.fs = pruefe(fs, "Fahrschule");
    S.lehrer = (pruefe(lehrer, "Fahrlehrer") || []).filter((p) => p.rolle !== "fahrschule_admin" || p.faehrt_selbst === true);
    S.schueler = pruefe(schueler, "Schüler") || [];
    S.termine = pruefe(termine, "Termine") || [];
    S.pruefungen = pruefe(pruefungen, "Prüfungen") || [];
    S.fahrzeuge = pruefe(fahrzeuge, "Fahrzeuge") || [];
    S.fahrzeugeWeg = (fahrzeugeWeg && !fahrzeugeWeg.error && fahrzeugeWeg.data) || [];   // entfernte Fahrzeuge: Zusatz, zum Zurückholen
    fzSpalteProbe(); // W34: nur wenn die Liste leer ist: gibt es die Spalte fahrlehrer_ids schon? (still, ohne Warten)
    S.pakete = pruefe(pakete, "Pakete") || [];
    S.pruefungstermine = pruefe(pTermine, "Prüfungstafel") || [];
    S.pruefungstage = ptTage || []; S.ptFehlt = !ptTage; // W21
    S.fcAbgaben = pruefe(fcAbg, "Fahrcheck-Abgaben") || [];
    S.verkaeufe = pruefe(verk, "Verkäufe") || [];
    S.provisionen = pruefe(prov, "Provisionen") || [];
    S.team = pruefe(team, "Team") || [];
    S.notizen = (notizen && !notizen.error && notizen.data) || [];   // Notizen sind Zusatz: Fehler ignorieren
    S.notizenFehler = !notizen || !!notizen.error;   // dann darf am Handy nicht „Kein Hinweis offen“ oder „Alles erledigt“ dastehen
    S.gelesen = (gelesen && !gelesen.error && gelesen.data) || [];
    const agAlle = (aufgaben && !aufgaben.error && aufgaben.data) || [];   // Aufgaben sind Zusatz: Fehler ignorieren
    S.aufgabenFehler = !aufgaben || !!aufgaben.error;   // dann darf am Handy nicht „Alles erledigt“ dastehen
    S.aufgaben = agAlle.filter((a) => !a.geloescht_am);
    S.aufgabenKorb = agAlle.filter((a) => a.geloescht_am);   // R3 T2: Papierkorb
    // fehlen die Spalten (alte Datenbank): false; ein anderer Ladefehler behält den letzten Stand
    if (aufgabenSpalten && !aufgabenSpalten.error) S.aufgabenNeu = true;
    else if (aufgabenSpalten && /geloescht_am|fuer_profil_id|42703|does not exist/i.test(String(aufgabenSpalten.error.message || "") + aufgabenSpalten.error.code)) S.aufgabenNeu = false;
    else if (agAlle.length && "geloescht_am" in agAlle[0]) S.aufgabenNeu = true; // Prüfung kurz fehlgeschlagen: die Zeilen zeigen es selbst
    if (personen && !personen.error) S.personen = personen.data || [];
    S.theorie = theorie && !theorie.error ? (theorie.data || []) : null;   // null = nicht geladen: dann „Stand unbekannt“ statt 0/14
    // K9: null = Preisliste (noch) nicht da → alter Reaktivierungsbetrag. Ein kurzer Ladefehler behält den letzten Stand (Prüf-Team).
    if (preise && !preise.error) S.preise = preise.data || [];
    else if (!(S.preise && S.preise.length) || (typeof prTabelleFehlt !== "function" || prTabelleFehlt(preise && preise.error))) S.preise = null;
    // null = Tabelle fehlt (alte Datenbank): ohne „Gesehen“, Warnung wie bisher. Anderer Ladefehler: letzten Stand behalten
    S.konfGesehen = konfGes && !konfGes.error ? (konfGes.data || []) : (konfGes && konfGes.error && !konfTabelleFehlt(konfGes.error) ? S.konfGesehen : null);
    if (typeof zmLaden === "function") zmLaden(zahlungsdaten, zahlungsMails, zmT0); // Werkstatt 11: Fehler tolerant
    if (typeof emLaden === "function") emLaden(erinnerungsMails); // W15 S5: Spur der Erinnerungen; fehlt die Tabelle → keine Knöpfe
    uebernimmReaktRegel(reaktRegel); // W15: vor dem Zeichnen, damit Sperre und Fristen der Regel des Servers folgen
    // Werkstatt 13: null = Tabelle fehlt (alte Datenbank) → alte Paket-Auswahl im Schüler-Fenster. Anderer Ladefehler: letzten Stand behalten
    if (typeof vdUebernehmen === "function") vdUebernehmen(vertragsdaten); // R4 C: vor dem Zeichnen, reaktBetrag braucht die Absprachen
    S.verkauft = verkauft && !verkauft.error ? (verkauft.data || []) : (verkauft && verkauft.error && !prTabelleFehlt(verkauft.error) ? S.verkauft : null);
    // W14: Eltern-Adressen je Schüler. null = Tabelle fehlt (alte Datenbank): Feld nicht zeigen. Anderer Ladefehler: letzten Stand behalten
    if (eltern && !eltern.error) { S.eltern = {}; S.elternFehler = false; (eltern.data || []).forEach((e) => { S.eltern[e.schueler_id] = e; }); }
    else if (eltern && eltern.error && elternTabelleFehlt(eltern.error)) { S.eltern = null; S.elternFehler = false; }
    else { S.elternFehler = true; if (!S.eltern) S.eltern = null; } // Ladefehler: Echt-Versand sperren (Empfänger unklar)
    S.geladenAm = new Date();
    $("schulName").textContent = S.fs ? S.fs.name : "";
    $("schulName").title = S.fs ? S.fs.name : ""; // W16 Teil 3: Name kann gekürzt sein (Glocke daneben)
    S.ladeFehlerGemeldet = false; // W23: nach einem Fehler wieder melden
    setStatus("ok", "Stand " + S.geladenAm.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }));
    const gekappt = gekapptHinweis({ notizen, aufgaben, zahlungsMails, konfGesehen: konfGes, erinnerungsMails }); // W33: sichtbar statt still abgeschnitten
    if (gekappt) setStatus("warn", "Stand " + S.geladenAm.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + ", nicht alles geladen"), $("status").classList.add("gekappt"); // W36 (E3): sichtbar, nicht nur im Tooltip
    $("status").title = "Daten von " + S.geladenAm.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr. Wird alle 2 Minuten neu geladen." + (gekappt ? " " + gekappt : "");
    if (typeof fpLaden === "function") await fpLaden(); // W44: Fristen, Verlauf, Mängel der Autos (Zusatz, Fehler bleiben still)
    if (window.BZeit) await BZeit.laden(); // R3 T3: Zeiterfassung (an? eigene laufende Zeit)
    await lcAbgleichLaden(); // W47: Stand des Termin-Abgleichs mit dem Buchungskalender (Zusatz, Fehler bleiben still)
    zeichne();
    if (typeof bkPruefeSpalten === "function") bkPruefeSpalten(); // Werkstatt 13: alte Datenbank ohne Vorlagen erkennen
    pruefeSitzungNoch(); // alle 2 Minuten mit: PIN zurückgesetzt oder Person ausgetreten → neu anmelden
    holeAbsagenNach();
    zeigeNeueAufgaben(); // neue Aufgabe von einer Kollegin erscheint ohne Neuladen
    zeigeNeuNachUpdate();
  } catch (e) {
    if (nr !== S.ladeNr) return;
    console.error(e);
    // W23 (R561): nicht still alte Daten zeigen – sagen, von wann sie sind. Der Hinweis kommt einmal je Störung, nicht alle 2 Minuten.
    const hm = S.geladenAm ? S.geladenAm.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : null;
    setStatus("fehler", hm ? "Nicht aktuell, Stand " + hm : "keine Verbindung");
    $("status").title = hm ? "Neu laden hat nicht geklappt (keine Verbindung?). Angezeigt wird der Stand von " + hm + " Uhr. Es wird alle 2 Minuten erneut versucht." : "Daten konnten nicht geladen werden (keine Verbindung?).";
    if (!S.ladeFehlerGemeldet) {
      S.ladeFehlerGemeldet = true;
      toast(hm ? "Daten nicht aktuell: Neu laden hat nicht geklappt. Du siehst den Stand von " + hm + " Uhr. Bitte Internet prüfen – es wird alle 2 Minuten erneut versucht." : "Daten konnten nicht geladen werden. Bitte Internet prüfen und " + (istHandy() ? "oben auf den runden Pfeil tippen." : "„Aktualisieren“ drücken."), true);
    }
    zeichne();
  }
}

/* ---------- Wer bedient gerade? (gemeinsamer Büro-Zugang mit PIN je Person) ----------
   Das Büro meldet sich einmal mit dem gemeinsamen Konto an. Danach tippt jede Person ihren Namen an
   und gibt ihre eigene 4-stellige PIN ein. Die Datenbank prüft die PIN und gibt einen Sitzungsschlüssel aus;
   nur damit steht der Name im Protokoll (Kopfzeile x-buero-sitzung). Beim ersten Mal (oder nach dem
   Zurücksetzen) legt die Person ihre PIN selbst fest. Leitung und Super-Admin haben eigene Konten: keine PIN. */
const WER_LEERLAUF_MS = 20 * 60 * 1000;
let letzteAktion = Date.now();
const PIN = { person: null, modus: "", eingabe: "", erste: "", abbrechbar: false, beschaeftigt: false };
function werNoetig() { return !!(S.profil && S.profil.rolle === "buero"); }
function aktivePersonen() { return (S.personen || []).filter((p) => p.aktiv !== false); }
function darfPersonenVerwalten() { return istAdmin() || !!(S.sitzung && S.sitzung.verwalten); }
function verwalterNamen(ohneId) {
  // W29: kein fester Personenname im Code. Der Betreiber (Super-Admin) kommt aus den geladenen Profilen, dazu die Büro-Personen mit Verwalten-Recht.
  const betreiber = [...(S.team || []), S.profil].filter((p, i, a) => p && p.rolle === "super_admin" && p.aktiv !== false && p.name && a.findIndex((q) => q && q.id === p.id) === i).map((p) => p.name);
  const n = aktivePersonen().filter((p) => p.darf_verwalten && p.id !== ohneId && p.name).map((p) => p.name);
  const alle = [...new Set([...betreiber, ...n])];
  return (alle.length ? alle : ["die Verwaltung"]).join(", ").replace(/, ([^,]*)$/, " oder $1");
}
// Gleiche Regel wie in der Datenbank: keine 0000, 1234, 9876, 1212, 1122
function pinZuEinfach(p) {
  if (!/^[0-9]{4}$/.test(p)) return true;
  const d = p.split("").map(Number);
  if (d.every((x) => x === d[0])) return true;
  let auf = true, ab = true;
  for (let i = 0; i < 3; i++) { if (d[i + 1] !== (d[i] + 1) % 10) auf = false; if (d[i + 1] !== (d[i] + 9) % 10) ab = false; }
  return auf || ab || (d[0] === d[2] && d[1] === d[3]) || (d[0] === d[1] && d[2] === d[3]);
}
async function ladePersonen() {
  if (!S.fsId) return;
  const res = await supa.from("buero_personen").select("id,name,telefon,hat_pin,pin_neu_noetig,pin_frei_bis,darf_verwalten,aktiv,gesperrt_bis").eq("fahrschule_id", S.fsId).order("name");
  if (!res.error) S.personen = res.data || [];
  return !res.error;
}
// Unten links steht die Person, die gerade bedient (nicht der Name des gemeinsamen Kontos)
function zeigeWerAnzeige() {
  $("werAnzeige").textContent = S.werAnzeige || "";
  $("werZeile").hidden = !S.sitzung;
  if (werNoetig()) {
    $("nutzerName").textContent = S.sitzung ? S.werAnzeige : "Bitte anmelden"; $("nutzerName").title = $("nutzerName").textContent;
    $("nutzerRolle").textContent = "Büro";
  }
  $("kopfWer").hidden = !S.sitzung;
  $("kopfWer").textContent = S.sitzung ? "Sperren" : "";
  if (!$("app").hidden) zeigeRollenStreifen();
}
function setzeSitzung(r) {
  S.sitzung = { token: r.token, id: r.id, name: r.name, verwalten: !!r.darf_verwalten };
  S.werAnzeige = String(r.name || "").slice(0, 30);
  S.wer = S.werAnzeige;
  try { sessionStorage.setItem("buero-sitzung", JSON.stringify(Object.assign({}, S.sitzung, { t: Date.now() }))); } catch (e) { /* ohne Speicher weiter */ }
  letzteAktion = Date.now();
  zeigeWerAnzeige();
}
function vergissSitzung() {
  if (S.sitzung) S.zuletztWer = S.sitzung.id; // für Fenster mit Eingaben, die beim Sperren nur versteckt werden
  S.sitzung = null; S.wer = ""; S.werAnzeige = "";
  try { sessionStorage.removeItem("buero-sitzung"); sessionStorage.removeItem("buero-wer"); } catch (e) { /* egal */ }
  zeigeWerAnzeige();
}
// Sitzung in der Datenbank beenden (Sperren, Wechsel, Leerlauf, Abmelden)
// Zuerst sperren, dann der Datenbank Bescheid geben (auch wenn die Leitung langsam ist, ist der Platz sofort zu)
const ENDEN = new Set(); // Schlüssel, deren Ende noch auf eine Mail wartet
let endeLaeuft = Promise.resolve();
async function beendeSitzung() {
  const alt = S.sitzung;
  vergissSitzung();
  if (!alt || !alt.token) return;
  ENDEN.add(alt.token);
  const mail = undoFertig(); if (mail) await mail; // eine Mail von eben läuft noch mit dieser Sitzung
  return beendeSchluessel(alt.token);
}
// Jeder Schlüssel genau einmal und einer nach dem anderen: bueroFetch schickt den mit, der in S.endet steht
function beendeSchluessel(token) {
  if (ENDEN.delete(token)) endeLaeuft = endeLaeuft.then(() => { S.endet = token; return Promise.race([supa.rpc("buero_sitzung_beenden"), new Promise((ok) => setTimeout(ok, 5000))]); })
    .catch(() => { /* läuft spätestens nach 12 Stunden ab */ }).then(() => { S.endet = null; });
  return endeLaeuft;
}
// Ganz abmelden: Die Seite lädt gleich neu, danach endet nichts mehr. Eine laufende Mail bekommt nur einen kurzen Vorsprung
async function beendeAlle() {
  beendeSitzung();
  await undoFertig(1500);
  [...ENDEN].forEach(beendeSchluessel);
  return endeLaeuft;
}
// PIN-Fenster zeigen/verstecken. Solange es offen ist, ist die Seite dahinter nicht bedienbar (auch nicht per Tab)
// und ohne Anmeldung stark verwischt (Schülerdaten, viele minderjährig).
function werZeigen(an) {
  if (an) undoVorSperre();
  $("wer").hidden = !an;
  $("app").inert = !!an;
  $("wer").classList.toggle("ohne-sitzung", !S.sitzung);
  if (!an) stelleFensterWieder();
}
function pinFrei(p) { return !p.hat_pin && p.pin_frei_bis && new Date(p.pin_frei_bis).getTime() > Date.now(); }
function zeitHM(iso) { return new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }); }
async function zeigeWer(abbrechbar, neuLaden) {
  parkeFenster(); // ein offenes Fenster würde das Overlay verdecken; Eingaben bleiben versteckt erhalten und kommen nach der PIN zurück
  PIN.abbrechbar = !!(abbrechbar && S.sitzung);
  $("werZu").hidden = !PIN.abbrechbar;
  $("werNamen").hidden = false; $("werPin").hidden = true;
  werZeigen(true);
  let geladen = true;
  if (neuLaden || !(S.personen || []).length) geladen = await ladePersonen(); // Fehler: alte Liste bleibt
  const liste = aktivePersonen();
  const jetzt = Date.now();
  werAuswegZeigen(liste, geladen);
  $("werListe").innerHTML = liste.length ? liste.map((p) => {
    const gesperrt = p.gesperrt_bis && new Date(p.gesperrt_bis).getTime() > jetzt;
    const unter = gesperrt ? `gesperrt bis ${esc(zeitHM(p.gesperrt_bis))}` : (p.hat_pin ? "" : (pinFrei(p) ? "neu: PIN festlegen" : "PIN noch nicht freigegeben"));
    return `<button type="button" class="knopf gross${gesperrt ? " gesperrt" : ""}" data-wer="${esc(p.id)}">${esc(p.name)}${unter ? `<small>${unter}</small>` : ""}</button>`;
  }).join("") : "";
}
// W16 Teil 3 (Lücke 7): Kann sich gerade niemand anmelden (keine Person, keine PIN und keine Freigabe, oder keine Verbindung),
// sagt ein Kasten, wer helfen kann und wie, mit „Nochmal prüfen“. Die PIN wird nie umgangen; „ganz abmelden“ steht darunter.
function werAuswegZeigen(liste, geladen) {
  const box = $("werAusweg"); if (!box) return;
  const kann = liste.some((p) => p.hat_pin || pinFrei(p));
  let titel = "", text = "";
  if (!geladen) { titel = "Keine Verbindung"; text = "Die Namen konnten nicht geladen werden. Bitte Internet prüfen und auf „Nochmal prüfen“ tippen."; }
  else if (!liste.length) { titel = "Noch keine Büro-Personen"; text = "Bitte die Fahrschul-Leitung bitten, unter „Fahrlehrer & Büro“ eine Person anzulegen und die PIN freizugeben."; }
  else if (!kann) { titel = "Gerade kann sich niemand anmelden"; text = `Niemand hat eine PIN. Bitte ${verwalterNamen()} um „PIN freigeben“ bitten; die Fahrschul-Leitung kann das auch.`; }
  box.hidden = !titel;
  if (!titel) { box.innerHTML = ""; return; }
  box.innerHTML = `<b>${esc(titel)}</b><button type="button" class="knopf" id="werNochmal">Nochmal prüfen</button><p>${esc(text)}</p>`;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("#werNochmal"); if (!b || b.disabled) return;
  b.disabled = true; b.textContent = "Prüfe …";
  await zeigeWer(PIN.abbrechbar, true);
});
function pinText() {
  const name = PIN.person ? PIN.person.name : "";
  const t = {
    anmelden: [`Hallo ${name}`, "Gib deine 4-stellige PIN ein."],
    festlegen1: [`${name}: eigene PIN festlegen`, "Schritt 1 von 2: Denk dir 4 Ziffern aus, die nur du kennst. Nicht 1234, 0000 und nicht deine Telefonnummer."],
    festlegen2: [`${name}: eigene PIN festlegen`, "Schritt 2 von 2: Bitte dieselbe PIN noch einmal eingeben."],
    aendern1: ["Neue PIN festlegen", "Schritt 1 von 2: Denk dir 4 neue Ziffern aus, die nur du kennst."],
    aendern2: ["Neue PIN festlegen", "Schritt 2 von 2: Bitte dieselbe PIN noch einmal eingeben."],
  }[PIN.modus];
  $("pinTitel").textContent = t[0];
  $("pinHinweis").textContent = t[1];
  $("pinZurueck").textContent = PIN.modus.startsWith("aendern") ? (PIN.abbrechbar ? "Abbrechen" : "") : "Zurück";
  $("pinZurueck").disabled = !$("pinZurueck").textContent;
}
function zeigePin(modus, fehlerText, gesperrt) {
  PIN.modus = modus; PIN.eingabe = ""; PIN.ab = Date.now() + 400; // der zweite Klick eines Doppelklicks zählt nicht als Ziffer
  $("werPin").classList.toggle("pin-gesperrt", !!gesperrt);
  if (modus === "festlegen1" || modus === "aendern1") PIN.erste = "";
  $("werNamen").hidden = true; $("werPin").hidden = false; werZeigen(true);
  $("werZu").hidden = true;
  pinText();
  $("pinFehler").textContent = fehlerText || "";
  zeichnePunkte();
  const k = $("pinFeld").querySelector("[data-ziffer='5']");
  if (k) k.focus();
}
function zeichnePunkte() {
  $("pinPunkte").querySelectorAll("span").forEach((sp, i) => sp.classList.toggle("voll", i < PIN.eingabe.length));
}
function pinWackeln(text) {
  $("pinFehler").textContent = window.KMELD ? KMELD.inText(text) : text;
  const p = $("pinPunkte");
  p.classList.remove("wackeln"); void p.offsetWidth; p.classList.add("wackeln");
  PIN.eingabe = ""; zeichnePunkte();
}
function pinBeschaeftigt(an) {
  PIN.beschaeftigt = an;
  $("pinFeld").querySelectorAll("button").forEach((b) => { b.disabled = an || (b.id === "pinZurueck" && !b.textContent); });
}
async function pinZiffer(z) {
  if (PIN.beschaeftigt || PIN.eingabe.length >= 4 || $("werPin").classList.contains("pin-gesperrt")) return;
  PIN.eingabe += z; zeichnePunkte();
  $("pinFehler").textContent = "";
  if (PIN.eingabe.length === 4) await pinFertig(PIN.eingabe);
}
async function pinFertig(pin) {
  if (PIN.modus === "festlegen1" || PIN.modus === "aendern1") {
    if (pinZuEinfach(pin)) { pinWackeln("Diese PIN ist zu leicht zu erraten. Bitte eine andere nehmen."); return; }
    PIN.erste = pin;
    zeigePin(PIN.modus === "festlegen1" ? "festlegen2" : "aendern2");
    PIN.erste = pin;
    return;
  }
  if ((PIN.modus === "festlegen2" || PIN.modus === "aendern2") && pin !== PIN.erste) {
    zeigePin(PIN.modus === "festlegen2" ? "festlegen1" : "aendern1", "Die beiden Eingaben waren verschieden. Bitte noch einmal von vorn.");
    return;
  }
  pinBeschaeftigt(true);
  try {
    if (PIN.modus === "aendern2") {
      const { data, error } = await supa.rpc("buero_pin_aendern", { p_neu: pin });
      if (error) throw error;
      if (data && data.fehler) {
        const t = { zu_einfach: "Diese PIN ist zu leicht zu erraten.", gleich: "Das ist deine bisherige PIN. Bitte eine neue nehmen.", keine_sitzung: "Deine Anmeldung ist abgelaufen. Bitte neu anmelden." }[data.fehler] || "Nicht gespeichert.";
        if (data.fehler === "keine_sitzung") { vergissSitzung(); pinBeschaeftigt(false); zeigeWer(); toast(t, true); return; }
        pinBeschaeftigt(false); zeigePin("aendern1", t); return;
      }
      pinBeschaeftigt(false);
      werZeigen(false); letzteAktion = Date.now();
      toast("Deine neue PIN ist gespeichert ✓ An anderen PCs musst du dich neu anmelden.");
      return;
    }
    // anmelden oder erste PIN festlegen (die Datenbank speichert sie beim ersten Mal)
    const { data, error } = await supa.rpc("buero_pin_anmelden", { p_person: PIN.person.id, p_pin: pin, p_erste: PIN.modus === "festlegen2" });
    if (error) throw error;
    pinBeschaeftigt(false);
    if (data && data.fehler) {
      if (data.fehler === "falsch") { pinWackeln(`PIN stimmt nicht. Noch ${data.rest} Versuch${data.rest === 1 ? "" : "e"}.`); return; }
      if (data.fehler === "gesperrt") {
        await ladePersonen();
        zeigePin("anmelden", sperrText(data.bis), true);
        return;
      }
      if (data.fehler === "zu_einfach") { zeigePin("festlegen1", "Diese PIN ist zu leicht zu erraten. Bitte eine andere nehmen."); return; }
      // Die Liste war veraltet (PIN inzwischen gesetzt, zurückgesetzt oder Freigabe abgelaufen)
      if (["keine_pin", "hat_pin", "nicht_freigegeben"].includes(data.fehler)) {
        await ladePersonen();
        const p = aktivePersonen().find((x) => x.id === PIN.person.id) || PIN.person;
        PIN.person = p;
        if (p.hat_pin) { zeigePin("anmelden", "Für dich ist schon eine PIN gespeichert. Bitte diese eingeben."); return; }
        if (pinFrei(p)) { zeigePin("festlegen1", "Bitte zuerst eine eigene PIN festlegen."); return; }
        zeigePin("anmelden", `Deine PIN ist nicht (mehr) freigegeben. Bitte ${verwalterNamen(p.id)} fragen: „PIN freigeben“.`, true);
        return;
      }
      pinWackeln("Anmelden ging nicht. Bitte die Seite neu laden.");
      return;
    }
    // Die alte Sitzung dieses Tabs beenden, auch bei derselben Person (W20: bis zu 5 Sitzungen je Person; eine liegengebliebene
    // würde sonst 12 Stunden einen Platz belegen). Im Hintergrund: Wartet eine Mail, arbeitet die neue Person trotzdem sofort.
    if (S.sitzung) beendeSitzung();
    setzeSitzung(data);
    if (data.erste_pin) { PIN.person.hat_pin = true; toast("Deine PIN ist gespeichert ✓ Ab jetzt meldest du dich damit an."); }
    if (data.pin_neu_noetig) { PIN.abbrechbar = false; zeigePin("aendern1"); return; }
    werZeigen(false);
    zeichne();
    zeigeNeueAufgaben();
  } catch (e) {
    console.error(e);
    pinBeschaeftigt(false);
    pinWackeln("Keine Verbindung. Bitte Internet prüfen.");
  }
}
function sperrText(bis) {
  return `Zu viele falsche Versuche: gesperrt bis ${zeitHM(bis)} Uhr. PIN vergessen? Bitte ${verwalterNamen(PIN.person && PIN.person.id)} fragen.`;
}
function pinZurueck() {
  if (PIN.beschaeftigt) return;
  if (PIN.modus.startsWith("aendern")) { if (PIN.abbrechbar) { werZeigen(false); letzteAktion = Date.now(); } return; }
  zeigeWer(PIN.abbrechbar);
}
async function starteWer() {
  if (!werNoetig()) return;
  let alt = null;
  try { alt = JSON.parse(sessionStorage.getItem("buero-sitzung") || "null"); } catch (e) { /* neu fragen */ }
  if (alt && alt.token && Date.now() - alt.t < WER_LEERLAUF_MS) {
    S.sitzung = alt; // damit die Prüfung den Schlüssel mitschickt
    try {
      const { data, error } = await supa.rpc("buero_sitzung_pruefen");
      if (error) throw error;
      if (data && data.gueltig) {
        setzeSitzung({ token: alt.token, id: data.id, name: data.name, darf_verwalten: data.darf_verwalten });
        if (data.pin_neu_noetig) { PIN.person = { id: data.id, name: data.name }; PIN.abbrechbar = false; zeigePin("aendern1"); }
        return;
      }
    } catch (e) {
      // Keine Verbindung: Anmeldung behalten, die Datenbank prüft beim Speichern ohnehin
      setzeSitzung({ token: alt.token, id: alt.id, name: alt.name, darf_verwalten: alt.verwalten });
      return;
    }
  }
  // W20: einen verworfenen Schlüssel (Leerlauf abgelaufen) auch in der Datenbank beenden – sonst belegt er bis zu 12 Stunden
  // einen der 5 Plätze der Person. beendeSitzung vergisst ihn hier sofort und meldet ihn mit seinem Schlüssel ab.
  if (alt && alt.token) { S.sitzung = alt; beendeSitzung(); } else vergissSitzung();
  zeigeWer();
}
$("werListe").addEventListener("click", (e) => {
  const b = e.target.closest("[data-wer]");
  if (!b || e.detail > 1) return;
  const p = aktivePersonen().find((x) => x.id === b.dataset.wer);
  if (!p) return;
  PIN.person = p;
  if (p.gesperrt_bis && new Date(p.gesperrt_bis).getTime() > Date.now()) {
    zeigePin("anmelden", sperrText(p.gesperrt_bis), true);
    return;
  }
  if (!p.hat_pin && !pinFrei(p)) {
    zeigePin("anmelden", `${p.name} hat noch keine PIN. Bitte ${verwalterNamen(p.id)} fragen: „PIN freigeben“ unter Fahrlehrer & Büro. Danach hier eine eigene PIN festlegen.`, true);
    return;
  }
  zeigePin(p.hat_pin ? "anmelden" : "festlegen1");
});
async function pruefeSitzungNoch() {
  if (!werNoetig() || !S.sitzung || (!$("wer").hidden && !PIN.abbrechbar)) return;
  const tok = S.sitzung.token; // nur auf die Antwort zu DIESEM Schlüssel hören (inzwischen neu angemeldet → Antwort veraltet)
  try {
    const { data, error } = await supa.rpc("buero_sitzung_pruefen");
    if (!S.sitzung || S.sitzung.token !== tok) return;
    if (!error && data && data.gueltig === false) { vergissSitzung(); zeigeWer(); toast("Du bist hier abgemeldet (z. B. neue PIN oder Anmeldung an zu vielen PCs). Bitte neu mit deiner PIN anmelden.", true); }
  } catch (e) { /* ohne Verbindung: später erneut */ }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) pruefeSitzungNoch(); });
// W20: Eine Person kann an mehreren PCs angemeldet sein. Ändert sie an einem PC die PIN, endet sie an den anderen –
// das soll ein offen stehender PC bald merken, nicht erst beim nächsten Tab-Wechsel (nur, solange der Tab sichtbar ist).
setInterval(() => { if (!document.hidden) pruefeSitzungNoch(); }, 60000);
$("pinFeld").addEventListener("click", (e) => { const b = e.target.closest("[data-ziffer]"); if (b && Date.now() >= (PIN.ab || 0)) pinZiffer(b.dataset.ziffer); });
$("pinLoeschen").addEventListener("click", () => { if (PIN.beschaeftigt) return; PIN.eingabe = PIN.eingabe.slice(0, -1); zeichnePunkte(); });
$("pinZurueck").addEventListener("click", pinZurueck);
$("werWechseln").addEventListener("click", () => zeigeWer(true));
// Sperren und Leerlauf: zuerst Wartendes auslösen (noch als diese Person), dann die Sitzung beenden
function sperren() { undoVorSperre(); beendeSitzung(); zeigeWer(); }
$("werSperren").addEventListener("click", sperren);
$("kopfWer").addEventListener("click", sperren);
$("werPinAendern").addEventListener("click", () => { if (!S.sitzung) return; PIN.person = { id: S.sitzung.id, name: S.sitzung.name }; PIN.abbrechbar = true; zeigePin("aendern1"); });
$("werZu").addEventListener("click", () => { werZeigen(false); letzteAktion = Date.now(); });
document.addEventListener("keydown", (e) => {
  if ($("wer").hidden) return;
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (!$("werPin").hidden) {
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); pinZiffer(e.key); return; }
    if (e.key === "Backspace") { e.preventDefault(); if (!PIN.beschaeftigt) { PIN.eingabe = PIN.eingabe.slice(0, -1); zeichnePunkte(); } return; }
    if (e.key === "Escape") { e.preventDefault(); pinZurueck(); return; }
  } else if (e.key === "Escape" && PIN.abbrechbar) { werZeigen(false); letzteAktion = Date.now(); }
});
let gemerktAm = 0;
for (const ev of ["pointerdown", "keydown"]) document.addEventListener(ev, () => {
  letzteAktion = Date.now();
  if (S.sitzung && letzteAktion - gemerktAm > 30000) {
    gemerktAm = letzteAktion;
    try { sessionStorage.setItem("buero-sitzung", JSON.stringify(Object.assign({}, S.sitzung, { t: letzteAktion }))); } catch (e) { /* egal */ }
  }
}, { passive: true });
setInterval(async () => {
  // Auch wenn „Wechseln“ oder „PIN ändern“ offen geblieben ist: nach 20 Minuten ohne Klick ist die Sitzung zu Ende
  if (werNoetig() && S.sitzung && ($("wer").hidden || PIN.abbrechbar) && Date.now() - letzteAktion > WER_LEERLAUF_MS) sperren();
}, 30000);

/* ---------- Anmeldung ---------- */
function zeigeNur(id) {
  for (const x of ["login", "neuPasswort", "agb", "hinweis", "app"]) if ($(x)) $(x).hidden = x !== id;
  if (id !== "app") { const el = $("rollenStreifen"); if (el) el.hidden = true; document.body.classList.remove("mit-streifen"); } else zeigeRollenStreifen();
}
// Streifen oben: Super-Admin (alle Rechte), Fahrschul-Leitung oder Büro (mit dem Namen, der gerade bedient)
const KRONE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z"/><rect x="5" y="20" width="14" height="2" rx="1"/></svg>';
function zeigeRollenStreifen() {
  const el = $("rollenStreifen");
  if (!el || !S.profil || !ROLLEN[S.profil.rolle]) return;
  const rolle = S.profil.rolle;
  let kopf = "", zusatz = "";
  if (rolle === "super_admin") { // W26: kein Rollen-Etikett für den Super-Admin (Rechte bleiben)
    el.hidden = true; el.className = "rollen-streifen"; el.innerHTML = "";
    document.body.classList.remove("mit-streifen");
    return;
  } else if (rolle === "fahrschule_admin") {
    kopf = "<span>Fahrschul-Leitung</span>";
  } else {
    kopf = "<span>Büro</span>";
    zusatz = S.werAnzeige ? "bedient gerade: " + S.werAnzeige : "";
  }
  el.className = "rollen-streifen " + (rolle === "super_admin" ? "rs-super" : rolle === "fahrschule_admin" ? "rs-leitung" : "rs-buero");
  el.innerHTML = kopf + (zusatz ? `<span class="rs-zusatz">, ${esc(zusatz)}</span>` : "");
  el.hidden = false;
  document.body.classList.add("mit-streifen");
}
function zeigeHinweis(titel, text, knoepfe) {
  $("hinweisTitel").textContent = titel;
  $("hinweisText").textContent = text;
  $("hinweisKnoepfe").innerHTML = knoepfe || `<button class="knopf haupt" type="button" data-abmelden>Abmelden</button>`;
  zeigeNur("hinweis");
}
// Nur diese Büro-Sitzung beenden: höchstens 4 s auf den Server warten, dann ist sie auf diesem Gerät in jedem Fall weg.
// Reihenfolge: erst die Sitzung, dann der Merker. Andersherum käme man über einen Passwort-Link ohne neues Passwort ins Büro.
// Die Anmeldung der App bleibt unberührt.
async function bueroSitzungBeenden() {
  S.meldetAb = true; // dieser Tab meldet selbst ab: sitzungWeg() soll nicht dazwischengehen
  try { await Promise.race([supa.auth.signOut({ scope: "local" }), new Promise((r) => setTimeout(r, 4000))]); } catch (e) { /* unten in jedem Fall weg */ }
  ANMELDE_SPEICHER.sitzungWeg(BA.sitzung);
  ANMELDE_SPEICHER.weg(BA.neuesPw);
}
async function abmelden() {
  S.meldetAb = true;
  ANMELDE_SPEICHER.schreib(BA.umgezogen, "1"); // wer sich bewusst abmeldet, den holt die frühere gemeinsame Anmeldung nicht gleich wieder herein
  verwirfGeparkt(); // sonst fragt der Browser beim Neuladen nach versteckten Eingaben
  try { sessionStorage.removeItem("kompass-weiterleitung"); } catch (e) { /* egal */ } // Rest aus Fassungen bis v219
  if (window.KE) KE.leeren(); // W11: Einstellungen dieser Fahrschule nicht auf dem Gerät lassen
  if (KR.setzeFristen) KR.setzeFristen(null); // W15 PR 3: Fristen wieder Standard
  // Erst die PIN-Sitzung auf dem Server beenden (höchstens 3 s warten), dann lokal abmelden: sonst ginge der Aufruf ohne Anmeldung raus.
  try { await Promise.race([beendeAlle(), new Promise((r) => setTimeout(r, 3000))]); } catch (e) { /* egal */ }
  await bueroSitzungBeenden();
  location.hash = "";
  location.reload();
}
// Gesperrter Zugang, deaktivierte Fahrschule: überall abmelden (App und Büro, alle Geräte). Im Hintergrund, die Meldung bleibt stehen.
// Ohne Netz bleibt die Sitzung liegen, der nächste Start versucht es wieder und zeigt dieselbe Meldung.
function ueberallAbmelden() {
  S.meldetAb = true;
  supa.auth.signOut({ scope: "global" }).catch((e) => console.warn(e));
}
// Für wen steht diese Seite gerade? Angemeldet im Büro, oder im Fenster „Neues Passwort“ (dort ist S.user noch leer)
function fensterKonto() { return (S.user && S.user.id) || S.pwKonto || null; }
// Die Büro-Sitzung ist weg oder gehört jetzt einem anderen Konto (anderer Tab, „Von allen Geräten abmelden“ in der App):
// neu laden, sonst steht das Büro mit altem Stand da und jedes Speichern scheitert.
function sitzungWeg() {
  if (!fensterKonto() || S.meldetAb || S.sitzungWeg) return;
  S.sitzungWeg = true;
  try { sessionStorage.removeItem("buero-sitzung"); } catch (e) { /* egal */ }
  // Bei offenen Eingaben, auch hinter der PIN-Sperre versteckten, fragt der Browser nach. Bleibt man auf der Seite, sagt der Hinweis, was los ist.
  setTimeout(() => toast("Du bist abgemeldet. Bitte die Seite neu laden und neu anmelden.", true), 1500);
  location.reload();
}
if (!window.BUERO_VORFUEHRUNG) {
  window.addEventListener("storage", (e) => {
    if (e.key !== BA.sitzung && e.key !== null) return;
    if (fensterKonto() && sitzungsKonto(ANMELDE_SPEICHER.lies(BA.sitzung)) !== fensterKonto()) sitzungWeg();
  });
  supa.auth.onAuthStateChange((ereignis) => { if (ereignis === "SIGNED_OUT") setTimeout(sitzungWeg, 0); });
}
document.addEventListener("click", (e) => { if (e.target.closest("[data-abmelden]")) abmelden(); });

async function starte(user) {
  S.user = user;
  let profil;
  try {
    profil = pruefe(await supa.from("profiles").select("*").eq("id", user.id).single(), "Profil");
  } catch (e) {
    console.error(e);
    zeigeHinweis("Keine Verbindung", "Das Profil konnte nicht geladen werden. Bitte Internet prüfen und die Seite neu laden.",
      `<button class="knopf haupt" type="button" onclick="location.reload()">Neu laden</button><button class="knopf" type="button" data-abmelden>Abmelden</button>`); // W16 3 B: ohne App-Link immer ein Ausweg
    return;
  }
  S.profil = profil;
  if (!profil || profil.aktiv === false) {
    zeigeHinweis("Zugang gesperrt", "Dein Zugang ist aktuell gesperrt. Bitte wende dich an die Fahrschul-Leitung oder an die Verwaltung.");
    if (profil && profil.aktiv === false) ueberallAbmelden();
    return;
  }
  if (!ROLLEN[profil.rolle]) {
    zeigeHinweis("Kein Zugang", "Diese Seite ist nur für das Büro und die Fahrschul-Leitung. Mit deinem Zugang kommst du hier nicht hinein. Fahrlehrer arbeiten in der Kompass-App.");
    return;
  }
  altAufraeumen(user, profil);
  if (!(await agbLaden())) {
    // Ohne den Text kann niemand bestätigen. Wer schon einmal bestätigt hat, soll deshalb nicht vor der Tür stehen.
    if (!profil.agb_akzeptiert_version) {
      zeigeHinweis("Keine Verbindung", "Die Nutzungsbedingungen konnten nicht geladen werden. Bitte Internet prüfen und die Seite neu laden.",
        `<button class="knopf haupt" type="button" onclick="location.reload()">Neu laden</button><button class="knopf" type="button" data-abmelden>Abmelden</button>`);
      return;
    }
  } else if (profil.agb_akzeptiert_version !== agbVersion()) { zeigeAgb(user); return; }
  // Fahrschule wählen: Büro und Leitung immer die eigene; Super-Admin kann wechseln
  if (profil.rolle === "super_admin") {
    try {
      S.schulen = pruefe(await supa.from("fahrschulen").select("id,name,aktiv").order("name"), "Fahrschulen") || [];
    } catch (e) { console.error(e); S.schulen = []; }
    let gemerkt = null;
    try { gemerkt = localStorage.getItem("buero-fahrschule"); } catch (e) { /* ohne Speicher weiter */ }
    S.fsId = (S.schulen.find((s) => s.id === gemerkt) || S.schulen.find((s) => s.id === profil.fahrschule_id) || S.schulen[0] || {}).id || profil.fahrschule_id;
    $("schulWahl").innerHTML = S.schulen.map((s) => `<option value="${esc(s.id)}"${s.id === S.fsId ? " selected" : ""}>${esc(s.name)}${s.aktiv === false ? " (gesperrt)" : ""}</option>`).join("");
    $("schulWahlWrap").hidden = S.schulen.length < 2;
  } else {
    S.fsId = profil.fahrschule_id;
    if (!S.fsId) { zeigeHinweis("Keine Fahrschule", "Deinem Zugang ist keine Fahrschule zugeordnet. Bitte wende dich an die Verwaltung."); return; }
    const fsRow = (await supa.from("fahrschulen").select("aktiv,name").eq("id", S.fsId).maybeSingle()).data;
    if (fsRow && fsRow.aktiv === false) {
      zeigeHinweis("Fahrschule deaktiviert", `${fsRow.name || "Diese Fahrschule"} ist aktuell deaktiviert. Bitte wende dich an die Fahrschul-Leitung.`);
      ueberallAbmelden();
      return;
    }
  }
  if (window.BUERO_VORFUEHRUNG) { $("vorfuehrung").hidden = false; document.title = "Vorführung – Kompass Büro"; }
  $("nutzerName").textContent = profil.name || user.email; $("nutzerName").title = $("nutzerName").textContent;
  $("nutzerRolle").textContent = ROLLEN_ANZEIGE[profil.rolle] || "";
  zeigeWerAnzeige();
  zeigeNur("app");
  zeichne();
  starteWer();
  await ladeDaten();
  setInterval(() => { if (!document.hidden) ladeDaten(); }, NEU_LADEN_MS);
  kLinkEinloesen(); // W28: Link zu einem Termin (#termin=…) erst nach Anmeldung und Laden öffnen
}

$("schulWahl").addEventListener("change", async (e) => {
  const neueFs = e.target.value;
  if (window.BVertrag && BVertrag.ungespeichert() && !(await bestaetige("Änderungen verwerfen?", "Unter „Vertrag & Briefkopf“ ist noch etwas nicht gespeichert.", "Ja, verwerfen", "Weiter bearbeiten", true))) { e.target.value = S.fsId; return; }
  S.fsId = neueFs;
  if (typeof fpFilterLeeren === "function") fpFilterLeeren(); // W44: Suche und Filter der Seite „Autos“ gehören zur alten Fahrschule
  try { localStorage.setItem("buero-fahrschule", S.fsId); } catch (err) { /* egal */ }
  S.geladenAm = null;
  S.bkFehlt = false; S.verkauft = null; // Werkstatt 13: neue Fahrschule, Paket-Spalten und verkaufte Pakete neu prüfen
  if (window.BVertrag) BVertrag.leeren(); // R4 C: Vertragsdaten und Briefkopf gehören zur Fahrschule
  S.preise = null; // K9 (Fable B1): Preise der vorigen Fahrschule nie in der neuen zeigen oder behalten
  KR.setzeReaktRegel(null); S.reaktRegelGeladen = false; // W15: Regel der vorigen Fahrschule nicht mitnehmen
  KR.setzeSonderMinuten(null); // W13 PR 2: Sonderfahrt-Einheit der vorigen Fahrschule nicht mitnehmen
  if (typeof zmKarteZu === "function") zmKarteZu(); // W15c: Karte der vorigen Fahrschule weg
  if (KR.setzeFristen) KR.setzeFristen(null); // W15 PR 3: Fristen der vorigen Fahrschule nicht mitnehmen (die neuen kommen mit KE, Ereignis ke:geladen)
  S.konfGesehen = null; // K18: „gesehen“-Vermerke gehören zur Fahrschule
  if (typeof zmLeeren === "function") zmLeeren(); // Werkstatt 11: Zahlungsdaten und Mail-Spur der vorigen Fahrschule weg
  S.eltern = null; S.elternFehler = false; // W14: Eltern-Adressen gehören zur Fahrschule
  S.erinnerungsMails = null; if (typeof EM !== "undefined") { EM.lokal = []; EM.laeuft.clear(); } // W15 S5: Spur gehört zur Fahrschule
  zeigeRollenStreifen();
  zeichne();
  ladeDaten();
});
$("abmelden").addEventListener("click", abmelden);
$("neuLaden").addEventListener("click", () => ladeDaten());
// Drucken: Kopf mit Fahrschule, Bereich, Datum, Person und den aktiven Filtern
function fuelleDruckKopf() {
  const b = aktuellerBereich();
  const teile = [];
  const tab = document.querySelector("#ansicht .tab[aria-current=page]");
  if (tab) teile.push(tab.textContent.trim());
  document.querySelectorAll("#ansicht .filterzeile select, #ansicht .karte-kopf select").forEach((sel) => { if (sel.value && sel.selectedOptions[0] && !/Sort$/.test(sel.id)) teile.push(sel.selectedOptions[0].textContent.trim()); });
  if (b.id === "kalender" && S.geladenAm) teile.push(...kFilterStand(kAnsicht()).beschr); // W42: aktive Kalender-Filter (Fahrlehrer, Autos, Terminarten)
  document.querySelectorAll("#ansicht .filterzeile input[type=search], #ansicht .karte-kopf input[type=search]").forEach((i) => { if (i.value.trim()) teile.push("Suche: „" + i.value.trim() + "“"); });
  document.querySelectorAll("#ansicht .filterzeile input[type=date]:not(#kDatum)").forEach((i) => { if (i.value) teile.push((i.closest("label") ? i.closest("label").textContent.trim().split(/\s+/)[0] + " " : "") + datumDE(i.value)); });
  if (window.BHandy && BHandy.schuelerDruck) teile.push(...BHandy.schuelerDruck()); // Schülerliste am Handy: Die Filterzeile selbst wird nicht gedruckt
  const jetzt = new Date().toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
  const unter = `gedruckt am ${jetzt}${S.werAnzeige || (S.profil && S.profil.name) ? " von " + (S.werAnzeige || S.profil.name) : ""}${teile.length ? " · " + teile.join(" · ") : ""}`;
  const logo = window.DRUCK ? DRUCK.logoUrl(S.fs && S.fs.slug) : "";
  const kopf = $("druckKopf");
  kopf.innerHTML = window.DRUCK ? DRUCK.kopf({ fahrschule: (S.fs && S.fs.name) || "", logo, titel: b.titel, untertitel: unter })
    : `<b>${esc(b.titel)}</b><span>${esc((S.fs && S.fs.name) || "")} · ${esc(unter)}</span>`;
  kopf.querySelectorAll("img").forEach((i) => i.addEventListener("error", () => i.remove())); // Logo fehlt: keine Lücke
  document.documentElement.classList.toggle("druck-quer", druckQuer());
}
// Querformat nur, wo es gebraucht wird: Kalender und Raster (Urlaub, Schichtplan, Platz-Übersicht) stellt buero.css per body[data-bereich]
// ein; hier kommen Tabellen mit vielen Spalten dazu. Gezählt wird, was im Druck sichtbar bleibt (ohne leere Köpfe und
// „nur-schmal/nur-unter“-Spalten). Alles andere: A4 hoch.
const DRUCK_QUER_SPALTEN = 7;
function druckQuer() {
  return [...document.querySelectorAll("#ansicht table")].some((t) => {
    const kopf = t.tHead && t.tHead.rows[0]; if (!kopf) return false;
    const n = [...kopf.cells].filter((c) => c.textContent.trim() && !c.classList.contains("nur-schmal") && !c.classList.contains("nur-unter")).length;
    return n >= DRUCK_QUER_SPALTEN;
  });
}
window.addEventListener("beforeprint", fuelleDruckKopf);
$("drucken").addEventListener("click", () => {
  fuelleDruckKopf();
  // Logo erst fertig laden lassen (höchstens ~1,5 s), sonst fehlt es beim ersten Druck
  const bilder = [...$("druckKopf").querySelectorAll("img")];
  (window.DRUCK && bilder.length ? DRUCK.bereit({ images: bilder }) : Promise.resolve()).then(() => window.print());
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && S.geladenAm && Date.now() - S.geladenAm.getTime() > NEU_LADEN_MS) ladeDaten();
});

function loginFehlerText(error) {
  const m = String((error && error.message) || "");
  if (/quota/i.test(((error && error.name) || "") + m)) return "Der Speicher dieses Browsers ist voll. Bitte das Büro in einem anderen Browser öffnen.";
  if (/invalid login/i.test(m)) return "E-Mail oder Passwort stimmt nicht. Bitte prüfen oder unten auf „Passwort vergessen?“ tippen.";
  if (/not confirmed/i.test(m)) return "Die E-Mail-Adresse ist noch nicht bestätigt. Bitte den Link in der E-Mail anklicken.";
  if (/rate limit|too many/i.test(m)) return "Zu viele Versuche. Bitte ein paar Minuten warten.";
  if (/fetch|network/i.test(m)) return "Keine Internetverbindung.";
  return "Anmeldung fehlgeschlagen: " + (window.KMELD ? KMELD.text(error) : m);
}
// Meldung unter dem Formular: ohne Text leer, gut = grün
function loginMeldung(text, gut) { const m = $("loginFehler"); m.textContent = text || ""; m.classList.toggle("ok", !!gut); }
$("loginZeig").addEventListener("change", (e) => { $("loginPw").type = e.target.checked ? "text" : "password"; });
$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const knopf = $("loginKnopf");
  loginMeldung("");
  knopf.disabled = true; knopf.textContent = "Anmelden …";
  let data = null, error = null;
  try { ({ data, error } = await supa.auth.signInWithPassword({ email: $("loginMail").value.trim(), password: $("loginPw").value })); } catch (err) { error = err; } // z. B. Speicher voll
  knopf.disabled = false; knopf.textContent = "Anmelden";
  if (error) {
    loginMeldung(loginFehlerText(error));
    return;
  }
  ANMELDE_SPEICHER.weg(BA.neuesPw); // wer sein Passwort kennt, muss kein neues festlegen
  starte(data.user);
});

/* ---------- Passwort vergessen, neues Passwort, Nutzungsbedingungen (v220: alles im Büro) ---------- */
const TEXT_LINK_ALT = "Der Link ist abgelaufen oder wurde schon benutzt. Trage deine E-Mail ein und tippe auf „Passwort vergessen?“, dann bekommst du einen neuen.";
const NEU_LADEN_KNOPF = `<button class="knopf haupt" type="button" onclick="location.reload()">Neu laden</button>`;
// Bis zu 10 Minuten nach einem Update hat der Browser noch die alte buero.html: alte Links zur App weg, fehlende Teile ergänzen
(function alteSeiteAnpassen() {
  if ($("zurApp")) $("zurApp").remove();
  document.querySelectorAll('#login a[href^="index.html"]').forEach((a) => (a.closest(".login-wechsel") || a).remove());
  if (!$("loginVergessen")) $("loginKnopf").insertAdjacentHTML("afterend", `<button type="button" class="textknopf" id="loginVergessen">Passwort vergessen?</button>`);
  if (!$("loginNeu")) { const p = document.createElement("p"); p.id = "loginNeu"; p.className = "login-neu"; p.hidden = true; $("login").querySelector("h1").after(p); }
})();
function zeigeLogin(text) {
  // Einmal erklären, warum man sich neu anmelden muss: solange die frühere gemeinsame Anmeldung hier liegt und noch keine eigene geklappt hat
  const neu = !!ANMELDE_SPEICHER.lies(BA.alt) && !ANMELDE_SPEICHER.lies(BA.umgezogen);
  $("loginNeu").textContent = neu ? "Neu: Das Büro hat jetzt eine eigene Anmeldung. Bitte melde dich einmal neu an. E-Mail und Passwort bleiben gleich." : "";
  $("loginNeu").hidden = !neu;
  loginMeldung(text || "");
  S.pwKonto = null;
  zeigeNur("login");
  if (text) $("loginFehler").scrollIntoView({ block: "center" }); // auf kleinen Bildschirmen stand der Satz sonst unter dem Rand
}
// Antwort kam gar nicht an (kein Internet) – oder der Server ist gerade nicht erreichbar
function keineAntwort(e) { return !!e && !e.status && (e.name === "AuthRetryableFetchError" || /fetch|network|load failed/i.test(String(e.message || ""))); }
function netzFehler(e) { return keineAntwort(e) || (!!e && (e.name === "AuthRetryableFetchError" || e.status >= 500 || e.status === 429)); }
$("loginVergessen").addEventListener("click", async () => {
  const knopf = $("loginVergessen"), mail = $("loginMail").value.trim();
  if (knopf.disabled) return;
  if (!mail) { loginMeldung("Bitte zuerst oben deine E-Mail-Adresse eintragen, dann auf „Passwort vergessen?“ tippen."); $("loginMail").focus(); return; }
  loginMeldung("");
  knopf.disabled = true; knopf.textContent = "Wird gesendet …";
  let f = null;
  try { f = (await supa.auth.resetPasswordForEmail(mail, { redirectTo: new URL("buero.html", location.href).href.split(/[?#]/)[0] })).error; } catch (e) { f = e; }
  knopf.disabled = false; knopf.textContent = "Passwort vergessen?";
  if (keineAntwort(f)) { loginMeldung("Keine Internetverbindung. Bitte später nochmal auf „Passwort vergessen?“ tippen."); return; }
  if (f && /^(validation_failed|email_address_invalid)$/.test(f.code || "")) { loginMeldung("Die E-Mail-Adresse stimmt so nicht. Bitte prüfen."); return; }
  // Immer derselbe Satz, auch bei „zu viele Anfragen“ oder einem Fehler beim Versand: Beides kommt nur bei Adressen, die es gibt,
  // eine eigene Meldung würde das verraten.
  if (f) console.warn("Passwort vergessen:", f.message || f);
  loginMeldung("Wenn es zu dieser E-Mail einen Zugang gibt, bekommst du gleich eine Mail. Schau auch im Spam-Ordner nach. Kommt nach ein paar Minuten nichts an, versuche es noch einmal.", true);
});
// Eigenes Fenster statt Büro (neues Passwort, Nutzungsbedingungen): gleicher Rahmen wie die Anmeldung, selbst gebaut
function fensterVorDemBuero(id, klasse, html) {
  if ($(id)) $(id).remove();
  const el = document.createElement("div");
  el.id = id; el.className = "login"; el.hidden = true;
  el.innerHTML = `<form class="login-karte ${klasse}" novalidate>${html}</form>`;
  $("hinweis").after(el);
  return el.querySelector("form");
}
function zeigeNeuesPasswort(user) {
  S.pwKonto = user.id;
  const form = fensterVorDemBuero("neuPasswort", "", `
    <img src="icon-192.png" alt="" class="login-logo">
    <h1>Neues Passwort festlegen</h1>
    <p class="leise npw-konto">Für: ${esc(user.email || "")}</p>
    <input type="email" name="konto" autocomplete="username" value="${esc(user.email || "")}" hidden>
    <label>Neues Passwort<input type="password" id="npwNeu" autocomplete="new-password" placeholder="mind. 6 Zeichen"></label>
    <label>Wiederholen<input type="password" id="npwWdh" autocomplete="new-password"></label>
    <label class="login-zeig"><input type="checkbox" id="npwZeig"> Passwort anzeigen</label>
    <p class="fehler" id="npwFehler" role="alert"></p>
    <button type="submit" class="knopf haupt gross" id="npwKnopf">Speichern</button>
    <button type="button" class="knopf" data-abmelden>Abmelden</button>`);
  $("npwZeig").addEventListener("change", (e) => { $("npwNeu").type = $("npwWdh").type = e.target.checked ? "text" : "password"; });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const a = $("npwNeu").value, b = $("npwWdh").value, knopf = $("npwKnopf"), melde = (t) => { $("npwFehler").textContent = t; };
    if (knopf.disabled) return;
    if (a.length < 6) { melde("Mindestens 6 Zeichen"); return; } // gleiche Regeln wie in der App
    if (a !== b) { melde("Passwörter stimmen nicht überein"); return; }
    // Die Bibliothek ändert das Passwort des Kontos, dessen Sitzung gerade im Speicher liegt. Hat sich in einem anderen Tab
    // inzwischen jemand anders angemeldet, bekäme sonst dieses Konto das neue Passwort.
    const jetzt = sitzungsKonto(ANMELDE_SPEICHER.lies(BA.sitzung));
    if (jetzt && jetzt !== user.id) { sitzungWeg(); return; }
    melde(""); knopf.disabled = true; knopf.textContent = "Speichert …";
    let f = null, konto = null;
    try { const r = await supa.auth.updateUser({ password: a }); f = r.error; konto = r.data && r.data.user && r.data.user.id; } catch (err) { f = err; }
    knopf.disabled = false; knopf.textContent = "Speichern";
    if (f && (f.status === 401 || f.status === 403 || f.name === "AuthSessionMissingError" || /session missing/i.test(f.message || ""))) {
      await bueroSitzungBeenden(); S.meldetAb = false;
      zeigeLogin(TEXT_LINK_ALT);
      return;
    }
    if (f) { melde("Passwort nicht gespeichert: " + (window.KMELD ? KMELD.text(f) : f.message)); return; }
    if (konto && konto !== user.id) { sitzungWeg(); return; } // doch ein anderes Konto: nie unter falschem Namen weiterarbeiten
    ANMELDE_SPEICHER.weg(BA.neuesPw); // erst jetzt: vorher führte Neuladen am neuen Passwort vorbei
    S.pwKonto = null;
    $("neuPasswort").remove(); // das Passwort nicht in der Seite stehen lassen
    toast("Dein neues Passwort ist gespeichert."); // stimmt auch, wenn danach „Kein Zugang“ steht
    starte(user);
  });
  zeigeNur("neuPasswort");
  $("npwNeu").focus();
}
function zeigeAgb(user) {
  const form = fensterVorDemBuero("agb", "agb-karte", `
    <h1>Nutzungsbedingungen</h1>
    <p class="leise">Bitte einmal lesen und bestätigen, bevor es losgeht.</p>
    <div class="agb-text" id="agbText" tabindex="0" role="region" aria-label="Text der Nutzungsbedingungen">${KOMPASS_AGB.html}</div>
    <p class="leise klein agb-tipp" id="agbTipp">Bitte bis zum Ende scrollen.</p>
    <label class="login-zeig agb-haken"><input type="checkbox" id="agbHaken"> <span>Ich habe die Nutzungsbedingungen &amp; den Haftungsausschluss gelesen und stimme zu.</span></label>
    <p class="fehler" id="agbFehler" role="alert"></p>
    <button type="submit" class="knopf haupt gross" id="agbKnopf" disabled>Bestätigen &amp; weiter</button>
    <button type="button" class="knopf" data-abmelden>Abmelden</button>`);
  zeigeNur("agb");
  window.scrollTo(0, 0);
  const box = $("agbText"), knopf = $("agbKnopf");
  let unten = box.scrollHeight <= box.clientHeight + 8, laeuft = false; // gleiche Regel wie in der App (showAgbGate)
  const stand = () => { knopf.disabled = laeuft || !(unten && $("agbHaken").checked); $("agbTipp").hidden = unten; };
  box.addEventListener("scroll", () => { if (box.scrollTop + box.clientHeight >= box.scrollHeight - 24) { unten = true; stand(); } });
  $("agbHaken").addEventListener("change", stand);
  stand();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (knopf.disabled) return;
    laeuft = true; stand(); knopf.textContent = "Speichert …"; $("agbFehler").textContent = "";
    const version = agbVersion();
    let ok = false;
    try {
      const { data, error } = await supa.from("profiles").update({ agb_akzeptiert_version: version, agb_akzeptiert_am: new Date().toISOString() }).eq("id", user.id).select("id,agb_akzeptiert_version");
      if (error) console.warn(error);
      // Nur wenn die Datenbank genau diese eine Zeile mit der neuen Version zurückgibt, ist es wirklich gespeichert
      ok = !error && Array.isArray(data) && data.length === 1 && data[0].agb_akzeptiert_version === version;
    } catch (err) { console.warn(err); }
    if (ok) { starte(user); return; } // liest das Profil frisch und prüft alles noch einmal
    laeuft = false; stand(); knopf.textContent = "Bestätigen & weiter";
    $("agbFehler").textContent = "Nicht gespeichert. Bitte Internet prüfen und noch einmal auf „Bestätigen & weiter“ tippen.";
  });
}

/* Als App installieren (Chrome/Edge am PC): eigenes Fenster, Symbol auf dem Desktop und in der Taskleiste.
   Die Anmeldung bleibt gespeichert; man muss sich nur nach „Abmelden“ neu anmelden. */
let _installEvent = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); _installEvent = e; $("installieren").hidden = false; });
window.addEventListener("appinstalled", () => { $("installieren").hidden = true; toast("Kompass Büro ist jetzt als App installiert"); });
$("installieren").addEventListener("click", async () => {
  if (!_installEvent) return;
  _installEvent.prompt();
  await _installEvent.userChoice.catch(() => null);
  _installEvent = null;
  $("installieren").hidden = true;
});
if ("serviceWorker" in navigator && !window.BUERO_VORFUEHRUNG) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("./sw.js").catch(() => {}); });
}

/* ---------- Start ---------- */
/* Büro-Konten nutzen die App nicht: Ihre frühere gemeinsame Anmeldung zieht einmal hierher um, sie müssen sich nicht neu anmelden.
   Umziehen, nie kopieren: Zwei Seiten mit demselben Erneuerungs-Schlüssel melden sich gegenseitig ab.
   Ergebnis: "ja" (umgezogen), "netz" (gerade nicht prüfbar, nächstes Mal wieder), "nein" (Anmeldeseite) */
async function altUebernehmen() {
  const SP = ANMELDE_SPEICHER;
  if (window.BUERO_VORFUEHRUNG || PW_LINK) return "nein";
  if (SP.lies(BA.sitzung)) return "ja"; // ein anderer Büro-Tab, der gleichzeitig startet, war schneller
  if (SP.lies(BA.umgezogen) || !SP.lies(BA.alt)) return "nein";
  // Eigener kleiner Zugang nur hierfür: erneuert die Sitzung bei Bedarf noch unter dem alten Namen
  const alt = window.supabase.createClient(SUPA_URL, SUPA_KEY, { auth: { storageKey: BA.alt, detectSessionInUrl: false, autoRefreshToken: false } });
  const { data, error } = await alt.auth.getSession();
  if (error) return SP.lies(BA.sitzung) ? "ja" : netzFehler(error) ? "netz" : "nein";
  const sitzung = data && data.session, uid = sitzung && sitzung.user && sitzung.user.id;
  if (!uid) return SP.lies(BA.sitzung) ? "ja" : "nein";
  // Nur wer sich mit Passwort angemeldet hat. Sonst käme man mit einem Passwort-Link, der in der App gelandet ist, ohne neues Passwort ins Büro.
  const wege = schluesselInhalt(sitzung.access_token).amr;
  if (!Array.isArray(wege) || !wege.some((w) => (w && w.method ? w.method : w) === "password")) return "nein";
  const p = await alt.from("profiles").select("rolle").eq("id", uid).single();
  if (p.error) return !p.status || p.status >= 500 ? "netz" : "nein";
  if (!p.data || p.data.rolle !== "buero") return "nein"; // Leitung, Super-Admin und Fahrlehrer brauchen die Anmeldung in der App
  // Ab hier ohne Warten, damit kein anderer Tab dazwischenkommt
  const text = SP.lies(BA.alt);
  if (!text) return SP.lies(BA.sitzung) ? "ja" : "nein"; // inzwischen umgezogen
  if (sitzungsKonto(text) !== uid) return "nein";
  if (!SP.schreib(BA.sitzung, text)) { SP.weg(BA.sitzung); return "nein"; } // Speicher voll: alles bleibt beim Alten
  SP.sitzungWeg(BA.alt);
  SP.schreib(BA.umgezogen, "1");
  return "ja";
}
// Nach einer Anmeldung von Hand: Am Büro-PC bliebe sonst die frühere Anmeldung desselben Büro-Kontos liegen. Einmal je Browser.
// Bei Leitung und Super-Admin nie löschen, das ist ihre Anmeldung in der App.
function altAufraeumen(user, profil) {
  const SP = ANMELDE_SPEICHER;
  if (SP.lies(BA.umgezogen)) return;
  if (profil.rolle === "buero" && sitzungsKonto(SP.lies(BA.alt)) === user.id) SP.sitzungWeg(BA.alt);
  SP.schreib(BA.umgezogen, "1");
}
// Link aus der Mail: anmelden, aber nur das Fenster für das neue Passwort zeigen (bei jeder Art von Link)
let pwLauf = 0, pwFertig = false;
const PW_MERKER_VORHER = PW_LINK ? ANMELDE_SPEICHER.lies(BA.neuesPw) : null; // schon offene Pflicht zum neuen Passwort (früherer Link)
async function pwLinkEinloesen() {
  const nr = ++pwLauf;
  // Zuerst der Merker, dann die Sitzung: So gibt es keinen Moment mit Sitzung, aber ohne die Pflicht zum neuen Passwort
  if (!PW_LINK.id) { zeigeLogin(TEXT_LINK_ALT); return; }
  if (!ANMELDE_SPEICHER.schreib(BA.neuesPw, JSON.stringify({ id: PW_LINK.id, t: Date.now() }))) {
    zeigeHinweis("Speicher voll", "Der Speicher dieses Browsers ist voll oder gesperrt. Bitte öffne den Link aus der Mail in einem anderen Browser.", NEU_LADEN_KNOPF);
    return;
  }
  const ohneNetz = () => {
    if (nr !== pwLauf || pwFertig) return;
    zeigeHinweis("Keine Verbindung", "Der Link konnte nicht geprüft werden. Bitte Internet prüfen.", `<button class="knopf haupt" type="button" id="pwNochmal">Nochmal versuchen</button>`);
    $("pwNochmal").addEventListener("click", (e) => { e.target.disabled = true; pwLinkEinloesen(); });
  };
  const uhr = setTimeout(ohneNetz, 10000);
  let r;
  try { r = await supa.auth.setSession({ access_token: PW_LINK.at, refresh_token: PW_LINK.rt }); } catch (e) { r = { error: e }; }
  clearTimeout(uhr);
  if (pwFertig) return;
  const user = r.data && (r.data.user || (r.data.session && r.data.session.user));
  if (!r.error && user) {
    pwFertig = true;
    ANMELDE_SPEICHER.schreib(BA.neuesPw, JSON.stringify({ id: user.id, t: Date.now() })); // ein zweiter Büro-Tab kann den Merker inzwischen weggeräumt haben
    zeigeNeuesPasswort(user); return;
  }
  if (nr !== pwLauf) return; // ein neuer Versuch läuft schon
  if (netzFehler(r.error)) { ohneNetz(); return; }
  // Ein ungültiger Link hebt die Pflicht aus einem früheren Link nicht auf
  if (!(PW_MERKER_VORHER && ANMELDE_SPEICHER.schreib(BA.neuesPw, PW_MERKER_VORHER))) ANMELDE_SPEICHER.weg(BA.neuesPw);
  zeigeLogin(TEXT_LINK_ALT);
}
// Angemeldet über einen Passwort-Link, aber noch kein neues Passwort? Neuladen führt nicht daran vorbei, nach einem Tag ist Schluss.
function pwOffen(user) {
  let m = null;
  const roh = ANMELDE_SPEICHER.lies(BA.neuesPw);
  if (!roh) return "nein";
  try { m = JSON.parse(roh); } catch (e) { return "alt"; }
  if (!m || !m.id) return "alt";
  if (m.id !== user.id) return "nein"; // gehört zu einem anderen Konto
  const alter = Date.now() - Number(m.t);
  return alter >= -60000 && alter < PW_LINK_GILT_MS ? "offen" : "alt";
}
(async function init() {
  if (PW_LINK && PW_LINK.fehler) { zeigeLogin(TEXT_LINK_ALT); return; } // eine vorhandene Sitzung bleibt, „Neu laden“ führt wieder hinein
  if (PW_LINK) { pwLinkEinloesen(); return; }
  // Ohne Netz wartet die Bibliothek bei abgelaufenem Schlüssel gut 25 Sekunden. So lange keine leere Seite zeigen und danach nicht
  // die Anmeldung: Man ist ja noch angemeldet. Kommt die Antwort doch noch, geht es normal weiter.
  const ohneNetz = () => zeigeHinweis("Keine Verbindung", "Bitte Internet prüfen und die Seite neu laden.", NEU_LADEN_KNOPF);
  const uhr = setTimeout(ohneNetz, navigator.onLine === false ? 500 : 10000);
  let data = null, error = null, netz = false;
  try {
    ({ data, error } = await supa.auth.getSession());
    if (!(data && data.session) && !error) {
      const um = await altUebernehmen();
      if (um === "ja") ({ data, error } = await supa.auth.getSession());
      netz = um === "netz";
    }
  } catch (e) { console.error(e); error = e; }
  clearTimeout(uhr);
  const user = data && data.session && data.session.user;
  if (user) {
    const pw = pwOffen(user);
    if (pw === "offen") zeigeNeuesPasswort(user);
    else if (pw === "alt") { await bueroSitzungBeenden(); S.meldetAb = false; zeigeLogin(TEXT_LINK_ALT); }
    else starte(user);
  } else if (netz || netzFehler(error)) ohneNetz();
  else if (ANMELDE_SPEICHER.lies(BA.neuesPw)) { ANMELDE_SPEICHER.weg(BA.neuesPw); zeigeLogin(TEXT_LINK_ALT); } // Link ohne Netz geöffnet und dann neu geladen: der Schlüssel ist weg
  else zeigeLogin();
})();
