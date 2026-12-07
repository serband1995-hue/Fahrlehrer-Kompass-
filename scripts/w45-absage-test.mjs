// W45: Absage-Mail darf nicht still verloren gehen (App index.html und Büro buero.js) – ohne Browser.
// Die betroffenen Funktionen werden aus den Dateien gelesen und mit Attrappen (Datenbank, Server) ausgeführt.
// Prüft App: Lesefehler/kein Netz/Server-Fehler → Merker bleibt; erst 2xx oder „keine Buchung“ löscht ihn;
//   zurückgeholter Termin (Papierkorb, auch vom Büro) → keine Mail, Merker weg; Löschung noch nicht übertragen → warten;
//   Gesamtansicht: Mail nur, wenn der Termin in der Datenbank wirklich gelöscht ist; ohne Fahrschule: Termin fehlt → senden.
// Prüft Büro: Lesefehler → false (Merker bleibt), Fetch-Fehler → false, 2xx → true, Termin zurückgeholt → keine Mail.
// Aufruf: node scripts/w45-absage-test.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
function holeFunktion(quelle, name) {
  const m = new RegExp("(async\\s+)?function\\s+" + name + "\\s*\\(").exec(quelle);
  if (!m) throw new Error("Funktion fehlt: " + name);
  let i = quelle.indexOf("{", m.index), tiefe = 0, j = i;
  for (; j < quelle.length; j++) { const c = quelle[j]; if (c === "{") tiefe++; else if (c === "}" && --tiefe === 0) break; }
  return quelle.slice(m.index, j + 1);
}
let bad = 0, n = 0;
const ok = (name, e, i) => { n++; const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", name, "erwartet", a, "ist", b); } else console.log("ok ", name); };

// ---------- App ----------
const app = readFileSync(join(ROOT, "index.html"), "utf8");
const appCode = ["_onlineBuchungMelden", "_lessonAktiv", "_absagePruefen", "_absageSenden", "_absagenLesen", "_absagenSchreiben", "_absageMerken", "_absageVergessen"].map((f) => holeFunktion(app, f)).join("\n")
  + "\nconst _absageLaeuft=new Set(); const _ABSAGE_KEY='kompass-absage-offen';";
function appWelt(o) {
  const speicher = {}, aufrufe = [];
  const tab = (name) => {
    const f = [];
    const q = { select() { return q; }, eq(k, v) { f.push((r) => r[k] === v); return q; }, limit() { return q; }, maybeSingle() { return q; },
      then(ok) { if (o.fehler && o.fehler[name]) return Promise.resolve({ data: null, error: { message: "kaputt" } }).then(ok);
        return Promise.resolve({ data: (o.tabellen[name] || []).filter((r) => f.every((g) => g(r))), error: null }).then(ok); } };
    return q;
  };
  const ctx = {
    DB: { lessons: o.lessons || [] }, _authUser: { id: "u1" }, _authProfile: { fahrschule_id: o.mitFs === false ? null : "fs1" }, _fsAgg: !!o.agg,
    SUPA_URL: "https://x", toast() {}, console, Date, JSON, Set, Promise, isNaN, String,
    setTimeout: () => 0,
    localStorage: { getItem: (k) => (k in speicher ? speicher[k] : null), setItem: (k, v) => { speicher[k] = String(v); }, removeItem: (k) => { delete speicher[k]; } },
    getSupa: () => ({ from: tab, auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) } }),
    fetch: async (url, opt) => { aufrufe.push(JSON.parse(opt.body)); if (o.netz === false) throw new Error("offline"); return { ok: o.serverOk !== false && !o.status, status: o.status || (o.serverOk === false ? 500 : 200) }; },
  };
  vm.createContext(ctx);
  vm.runInContext(appCode, ctx);
  return { ctx, aufrufe, merker: () => JSON.parse(speicher["kompass-absage-offen"] || "[]").map((x) => x.id) };
}
const buchung = { public_bookings: [{ merged_lesson_id: "L1", status: "bestaetigt" }] };
const alt = Date.now() - 60000;
async function fall(name, o, erwartetMails, erwartetMerker) {
  const w = appWelt(o);
  w.ctx.localStorage.setItem("kompass-absage-offen", JSON.stringify([{ id: "L1", t: o.t || alt, uid: "u1" }]));
  await w.ctx._absageSenden("L1");
  ok("App: " + name, [erwartetMails, erwartetMerker], [w.aufrufe.length, w.merker().length]);
}
const geloescht = { kalender_termine: [{ id: "L1", geloescht: true, aktualisiert_am: new Date().toISOString() }] };
await fall("gelöscht, Server 2xx → 1 Mail, Merker weg", { tabellen: { ...buchung, ...geloescht } }, 1, 0);
await fall("Lesefehler public_bookings → keine Mail, Merker bleibt", { tabellen: { ...buchung, ...geloescht }, fehler: { public_bookings: 1 } }, 0, 1);
await fall("kein Netz beim Senden → Merker bleibt", { tabellen: { ...buchung, ...geloescht }, netz: false }, 1, 1);
await fall("Server antwortet mit Fehler → Merker bleibt", { tabellen: { ...buchung, ...geloescht }, serverOk: false }, 1, 1);
await fall("Server lehnt dauerhaft ab (403) → nicht endlos wiederholen, Merker weg", { tabellen: { ...buchung, ...geloescht }, status: 403 }, 1, 0);
await fall("Anmeldung abgelaufen (401) → Merker bleibt", { tabellen: { ...buchung, ...geloescht }, status: 401 }, 1, 1);
await fall("zu viele Anfragen (429) → Merker bleibt", { tabellen: { ...buchung, ...geloescht }, status: 429 }, 1, 1);
await fall("sicher keine offene Buchung → keine Mail, Merker weg", { tabellen: { ...geloescht } }, 0, 0);
await fall("aus dem Papierkorb zurückgeholt (Zeile nicht gelöscht) → keine Mail, Merker wartet (verfällt nach 14 Tagen)",
  { tabellen: { ...buchung, kalender_termine: [{ id: "L1", geloescht: false, aktualisiert_am: new Date().toISOString() }] } }, 0, 1);
await fall("Löschung noch nicht übertragen (Zeile alt, Termin lokal weg) → warten, Merker bleibt",
  { tabellen: { ...buchung, kalender_termine: [{ id: "L1", geloescht: false, aktualisiert_am: new Date(alt - 3600000).toISOString() }] } }, 0, 1);
await fall("Termin lokal wieder da (Rückgängig) → keine Mail, Merker weg",
  { lessons: [{ id: "L1", status: "geplant" }], tabellen: { ...buchung, kalender_termine: [{ id: "L1", geloescht: false, aktualisiert_am: new Date(alt - 3600000).toISOString() }] } }, 0, 0);
await fall("abgebrochen (Status in der Datenbank) → Mail", { lessons: [{ id: "L1", status: "abgebrochen" }], tabellen: { ...buchung, kalender_termine: [{ id: "L1", geloescht: false, status: "abgebrochen", aktualisiert_am: new Date().toISOString() }] } }, 1, 0);
await fall("Kalender nicht lesbar → warten", { tabellen: { ...buchung }, fehler: { kalender_termine: 1 } }, 0, 1);
await fall("Gesamtansicht: Löschen nicht in der Datenbank angekommen → keine Mail", { agg: true, tabellen: { ...buchung, kalender_termine: [{ id: "L1", geloescht: false, aktualisiert_am: new Date(alt - 3600000).toISOString() }] } }, 0, 1);
await fall("Gesamtansicht: wirklich gelöscht → Mail", { agg: true, tabellen: { ...buchung, ...geloescht } }, 1, 0);
await fall("ohne Fahrschule: Termin fehlt im Kalender → Mail", { mitFs: false, tabellen: { ...buchung } }, 1, 0);
await fall("ohne Fahrschule: Termin wieder da → keine Mail", { mitFs: false, lessons: [{ id: "L1" }], tabellen: { ...buchung } }, 0, 0);
await fall("nach 14 Tagen nie übertragen → Merker weg ohne Mail", { t: Date.now() - 15 * 86400000, tabellen: { ...buchung, kalender_termine: [{ id: "L1", geloescht: false, aktualisiert_am: new Date(Date.now() - 20 * 86400000).toISOString() }] } }, 0, 0);
{ const w = appWelt({ tabellen: { ...buchung, ...geloescht } }); await w.ctx._absageSenden("L1"); ok("App: ohne Merker (schon erledigt/Rückgängig) → nichts", 0, w.aufrufe.length); }

// ---------- Büro ----------
const buero = readFileSync(join(ROOT, "buero.js"), "utf8");
const bCode = ["onlineBuchungMelden", "absageNochGueltig", "sendeAbsagen", "absagenLesen", "absagenSchreiben", "merkeAbsagen", "vergissAbsagen"].map((f) => holeFunktion(buero, f)).join("\n")
  + "\nconst ABSAGE_LAEUFT=new Set(); const ABSAGE_KEY='buero-offene-absagen';";
async function bFall(name, o, erwartetMails, erwartetMerker) {
  const speicher = {}, aufrufe = [];
  const tab = (nm) => { const f = []; const q = { select() { return q; }, eq(k, v) { f.push((r) => r[k] === v); return q; }, limit() { return q; }, maybeSingle() { return q; },
    then(ok) { if (o.fehler && o.fehler[nm]) return Promise.resolve({ data: null, error: { message: "Failed to fetch" } }).then(ok); return Promise.resolve({ data: (o.tabellen[nm] || []).filter((r) => f.every((g) => g(r))), error: null }).then(ok); } }; return q; };
  const ctx = { console, JSON, Set, Promise, Date, String, Array, SUPA_URL: "https://x", toast() {},
    localStorage: { getItem: (k) => (k in speicher ? speicher[k] : null), setItem: (k, v) => { speicher[k] = String(v); }, removeItem: (k) => { delete speicher[k]; } },
    supa: { from: tab, auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) } },
    fetch: async (url, opt) => { aufrufe.push(JSON.parse(opt.body)); if (o.netz === false) throw new Error("offline"); return { ok: o.serverOk !== false && !o.status, status: o.status || (o.serverOk === false ? 500 : 200) }; } };
  vm.createContext(ctx); vm.runInContext(bCode, ctx);
  ctx.merkeAbsagen(["L1"]);
  await ctx.sendeAbsagen(["L1"], o.keepalive);
  ok("Büro: " + name, [erwartetMails, erwartetMerker], [aufrufe.length, ctx.absagenLesen().length]);
}
await bFall("gelöscht, 2xx → Mail, Merker weg", { tabellen: { ...buchung, ...geloescht } }, 1, 0);
await bFall("Lesefehler public_bookings (kein Netz) → Merker bleibt (vorher: weg, Mail verloren)", { tabellen: { ...buchung, ...geloescht }, fehler: { public_bookings: 1 } }, 0, 1);
await bFall("Seite wird verlassen, Abfrage abgebrochen → Merker bleibt", { tabellen: { ...buchung, ...geloescht }, fehler: { kalender_termine: 1 }, keepalive: true }, 0, 1);
await bFall("Server-Fehler → Merker bleibt", { tabellen: { ...buchung, ...geloescht }, serverOk: false }, 1, 1);
await bFall("Termin aus dem Papierkorb zurückgeholt → keine Mail, Merker weg", { tabellen: { ...buchung, kalender_termine: [{ id: "L1", geloescht: false }] } }, 0, 0);
await bFall("Server lehnt dauerhaft ab (403) → Merker weg", { tabellen: { ...buchung, ...geloescht }, status: 403 }, 1, 0);
await bFall("Server 503 → Merker bleibt", { tabellen: { ...buchung, ...geloescht }, status: 503 }, 1, 1);
await bFall("Termin endgültig gelöscht (keine Zeile) → Mail", { tabellen: { ...buchung } }, 1, 0);

console.log(bad ? `\nW45-Absage-Test: ${bad} von ${n} abweichend` : `\nW45-Absage-Test: alle ${n} ok`);
process.exit(bad ? 1 : 0);
