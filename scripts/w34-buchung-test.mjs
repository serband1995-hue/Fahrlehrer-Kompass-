// W34: Server-Funktion public-booking mit Buchungslink je Auto (?auto=) – ohne Netz, mit Attrappe statt Datenbank.
// Die Funktion (supabase/functions/public-booking/index.ts) wird mit TypeScript übersetzt und in Node geladen.
// Prüft: ohne auto unverändert; geteiltes Auto: Termin des Kollegen mit diesem Auto belegt, ohne Auto nur beim Stamm-Auto,
// Blocker/Theorie ohne Auto nicht, anderes Auto nicht, gelöschte/abgebrochene nicht; offene Online-Buchung des Kollegen belegt;
// Buchen in eine belegte Zeit abgelehnt; unbekanntes/entferntes Auto oder nicht zugeordneter Fahrlehrer → 404.
// Aufruf: NODE_PATH=$(npm root -g) node scripts/w34-buchung-test.mjs
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
let quelle = readFileSync(join(ROOT, "supabase/functions/public-booking/index.ts"), "utf8");
quelle = quelle.replace(/^import \{ createClient \} from .*$/m, "const { createClient } = globalThis.__supa;")
  .replace(/^import webpush from .*$/m, "const webpush = { setVapidDetails() {}, async sendNotification() {} };")
  .replace('"./regeln.ts"', '"./regeln.mjs"').replace('"./nachbesetzung.ts"', '"./nachbesetzung.mjs"'); // Terminregeln (T3): eigene Datei neben index.ts
// Typen entfernen: Node (ab 22.13) kann das selbst; sonst TypeScript (global installiert)
const mod = await import("node:module");
const js = typeof mod.stripTypeScriptTypes === "function" ? mod.stripTypeScriptTypes(quelle, { mode: "strip" })
  : (() => { const ts = require("typescript"); return ts.transpileModule(quelle, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText; })();

// ---- Attrappe Datenbank ----
const FS = "11111111-1111-4111-8111-111111111111";
const PA = "aaaaaaaa-0000-4000-8000-000000000002", RA = "aaaaaaaa-0000-4000-8000-000000000003", EM = "aaaaaaaa-0000-4000-8000-000000000004", CE = "aaaaaaaa-0000-4000-8000-000000000005";
const FREMD = "aaaaaaaa-0000-4000-8000-000000000009";
const LE = "aaaaaaaa-0000-4000-8000-00000000000a", LF = "aaaaaaaa-0000-4000-8000-00000000000b", QL = "bbbbbbbb-0000-4000-8000-0000000000a1";
const Q2 = "bbbbbbbb-0000-4000-8000-000000000001", A1 = "bbbbbbbb-0000-4000-8000-000000000002", CU = "bbbbbbbb-0000-4000-8000-000000000003", ALT = "bbbbbbbb-0000-4000-8000-000000000004", A3 = "bbbbbbbb-0000-4000-8000-000000000005", A4 = "bbbbbbbb-0000-4000-8000-000000000006";
// Datum: ein Werktag in der Zukunft (Montag in 3 Wochen)
const d0 = new Date(); d0.setDate(d0.getDate() + 21); while (d0.getDay() !== 1) d0.setDate(d0.getDate() + 1);
const TAG = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, "0")}-${String(d0.getDate()).padStart(2, "0")}`;
const workCfg = { blockMin: 90, vorMittag: { von: "08:00", bis: "12:30" }, nachMittag: { von: "13:00", bis: "17:30" } };
// freie Fenster je Fahrlehrer: 08:00, 09:30, 11:00, 13:00, 14:30, 16:00
const T = {
  profiles: [{ id: PA, slug: "patrick", fahrschule_id: FS, rolle: "fahrlehrer" }, { id: RA, slug: "rami", fahrschule_id: FS, rolle: "fahrlehrer" }, { id: EM, slug: "emel", fahrschule_id: FS, rolle: "fahrlehrer" }, { id: CE, slug: "cesar", fahrschule_id: FS, rolle: "fahrlehrer" }, { id: FREMD, slug: "fremd", fahrschule_id: "fremde-schule", rolle: "fahrlehrer" },
    { id: LE, slug: "leitung", fahrschule_id: FS, rolle: "fahrschule_admin", faehrt_selbst: false }, { id: LF, slug: "leitungf", fahrschule_id: FS, rolle: "fahrschule_admin", faehrt_selbst: true }],
  snapshots: [PA, RA, EM, CE, LE, LF].map((id) => ({ user_id: id, data: { workCfg, lessons: [], termine: [] } })),
  fahrschule_fahrzeuge: [
    { id: QL, name: "Leitungs-Auto", typ: "schalt", aktiv: true, fahrschule_id: FS, fahrlehrer_ids: [LE, LF] },
    { id: Q2, name: "Q2 Schalter", typ: "schalt", aktiv: true, fahrschule_id: FS, fahrlehrer_ids: [PA, RA, FREMD] }, // FREMD: falsch eingetragene fremde Kennung
    { id: A1, name: "A1 Schalter", typ: "schalt", aktiv: true, fahrschule_id: FS, fahrlehrer_ids: [EM] },
    { id: CU, name: "Cupra", typ: "automatik", aktiv: true, fahrschule_id: FS, fahrlehrer_ids: [EM] },
    { id: ALT, name: "Altes Auto", typ: "schalt", aktiv: false, fahrschule_id: FS, fahrlehrer_ids: [PA] },
    // Cesar hat zwei Schalter (A3 mit Patrick? nein: A3 nur Cesar, A4 Cesar + Patrick) → ohne Auto ist A4 nicht sein Stamm-Auto
    { id: A3, name: "A3 Schalter", typ: "schalt", aktiv: true, fahrschule_id: FS, fahrlehrer_ids: [CE] },
    { id: A4, name: "A4 Schalter", typ: "schalt", aktiv: true, fahrschule_id: FS, fahrlehrer_ids: [CE, PA] },
  ],
  kalender_termine: [
    { fahrlehrer_id: RA, fahrschule_id: FS, datum: TAG, von: "08:00", bis: "09:30", art: "fahrstunde", fahrzeug: " q2  SCHALTER", geloescht: false },   // belegt 08:00 (andere Schreibweise, doppeltes Leerzeichen)
    { fahrlehrer_id: RA, fahrschule_id: FS, datum: TAG, von: "09:30", bis: "11:00", art: "fahrstunde", fahrzeug: null, geloescht: false },            // ohne Auto, Stamm → belegt 09:30
    { fahrlehrer_id: RA, fahrschule_id: FS, datum: TAG, von: "11:00", bis: "12:30", art: "block", fahrzeug: null, geloescht: false },                 // Blocker → frei
    { fahrlehrer_id: RA, fahrschule_id: FS, datum: TAG, von: "13:00", bis: "14:30", art: "fahrstunde", fahrzeug: "A1 Schalter", geloescht: false },  // anderes Auto → frei
    { fahrlehrer_id: RA, fahrschule_id: FS, datum: TAG, von: "14:30", bis: "16:00", art: "fahrstunde", fahrzeug: "Q2 Schalter", geloescht: true },   // gelöscht → frei
    { fahrlehrer_id: RA, fahrschule_id: FS, datum: TAG, von: "16:00", bis: "17:30", art: "fahrstunde", fahrzeug: "q2 schalter ", status: "abgebrochen", geloescht: false }, // abgebrochen → frei
    { fahrlehrer_id: CE, fahrschule_id: FS, datum: TAG, von: "13:00", bis: "14:30", art: "fahrstunde", fahrzeug: null, geloescht: false },            // Cesar ohne Auto: für A4 kein Stamm → frei
    { fahrlehrer_id: CE, fahrschule_id: FS, datum: TAG, von: "14:30", bis: "16:00", art: "fahrstunde", fahrzeug: "A4 Schalter", geloescht: false },  // A4 belegt 14:30
    { fahrlehrer_id: PA, fahrschule_id: FS, datum: TAG, von: "16:00", bis: "17:30", art: "fahrstunde", fahrzeug: "Q2 Schalter", geloescht: false },
    { fahrlehrer_id: FREMD, fahrschule_id: FS, datum: TAG, von: "11:00", bis: "12:30", art: "fahrstunde", fahrzeug: null, geloescht: false },          // fremde Kennung, ohne Auto → zählt nicht
    { fahrlehrer_id: null, fahrschule_id: FS, datum: TAG, von: "13:00", bis: "14:30", art: "fahrstunde", fahrzeug: "A4 Schalter", geloescht: false },   // ohne Fahrlehrer, mit A4 → belegt A4 13:00  // Patricks eigener (in kalender_termine, nicht im Snapshot) → zählt nicht als „Kollege“
  ],
  public_bookings: [
    { id: "pbF", fahrlehrer_id: FREMD, datum: TAG, von: "11:00", bis: "12:30", fahrzeug_typ: "schalt", status: "bestaetigt", merged_lesson_id: null }, // fremde Schule → zählt nie
    { id: "pb1", fahrlehrer_id: RA, datum: TAG, von: "14:30", bis: "16:00", fahrzeug_typ: "schalt", status: "bestaetigt", merged_lesson_id: null }, // offene Buchung Rami → belegt 14:30
    { id: "pb2", fahrlehrer_id: RA, datum: TAG, von: "13:00", bis: "14:30", fahrzeug_typ: "schalt", status: "bestaetigt", merged_lesson_id: "L1" }, // schon im Kalender → nicht doppelt
  ],
};
let abfragen = [];
function builder(tab) {
  const f = []; let einzel = null, kopf = false, ins = null;
  const b = {
    select(_c, o) { if (o && o.head) kopf = true; return b; },
    eq(k, v) { f.push((r) => r[k] === v); return b; }, neq(k, v) { f.push((r) => r[k] !== v); return b; },
    gte(k, v) { f.push((r) => String(r[k]) >= String(v)); return b; }, lte(k, v) { f.push((r) => String(r[k]) <= String(v)); return b; },
    in(k, v) { f.push((r) => v.includes(r[k])); return b; }, is(k, v) { f.push((r) => (r[k] ?? null) === v); return b; },
    not() { return b; }, order() { return b; }, limit() { return b; },
    single() { einzel = "s"; return b; }, maybeSingle() { einzel = "m"; return b; },
    insert(z) { ins = z; return b; }, update() { return b; }, delete() { return b; },
    then(ok, nein) {
      abfragen.push(tab);
      if (ins) { const z = Object.assign({ id: "neu" + (T[tab].length + 1), storno_token: "00000000-0000-4000-8000-000000000000", created_at: "jetzt", status: "bestaetigt" }, ins); T[tab].push(z); return Promise.resolve({ data: z, error: null }).then(ok, nein); }
      const rows = (T[tab] || []).filter((r) => f.every((g) => g(r)));
      if (kopf) return Promise.resolve({ count: rows.length, error: null }).then(ok, nein);
      return Promise.resolve({ data: einzel ? rows[0] || null : rows, error: null }).then(ok, nein);
    },
  };
  return b;
}
globalThis.__supa = { createClient: () => ({ from: builder, rpc: async () => ({ data: null, error: null }), auth: { getUser: async () => ({ data: null }) } }) };
let handler;
globalThis.Deno = { env: { get: () => "x" }, serve: (fn) => { handler = fn; } };
const dir = mkdtempSync(join(tmpdir(), "w34-"));
writeFileSync(join(dir, "fn.mjs"), js);
{ const rq = readFileSync(join(ROOT, "supabase/functions/public-booking/regeln.ts"), "utf8");
  writeFileSync(join(dir, "regeln.mjs"), typeof mod.stripTypeScriptTypes === "function" ? mod.stripTypeScriptTypes(rq, { mode: "strip" })
    : require("typescript").transpileModule(rq, { compilerOptions: { module: require("typescript").ModuleKind.ESNext, target: require("typescript").ScriptTarget.ES2022 } }).outputText); }
{ const nq = readFileSync(join(ROOT, "supabase/functions/public-booking/nachbesetzung.ts"), "utf8").replace('"./regeln.ts"', '"./regeln.mjs"'); // R2/T3: neue Datei neben index.ts
  writeFileSync(join(dir, "nachbesetzung.mjs"), typeof mod.stripTypeScriptTypes === "function" ? mod.stripTypeScriptTypes(nq, { mode: "strip" })
    : require("typescript").transpileModule(nq, { compilerOptions: { module: require("typescript").ModuleKind.ESNext, target: require("typescript").ScriptTarget.ES2022 } }).outputText); }
await import(pathToFileURL(join(dir, "fn.mjs")).href);

let bad = 0;
const ok = (n, e, i) => { const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", n, "erwartet", a, "ist", b); } else console.log("ok ", n); };
const rufe = async (q, body) => { const r = await handler(new Request("https://x/public-booking?" + q, body ? { method: "POST", body: JSON.stringify(body) } : {})); return { status: r.status, data: await r.json() }; };
const zeiten = async (q) => { const r = await rufe("action=slots&typ=schalt&date=" + TAG + q); return r.status === 200 ? r.data.slots.map((s) => s.von) : r.status + " " + r.data.error; };
const ALLE = ["08:00", "09:30", "11:00", "13:00", "14:30", "16:00"];

ok("ohne auto: Patrick wie bisher alle Fenster", ALLE, await zeiten("&lehrer=patrick"));
abfragen = []; await zeiten("&lehrer=patrick");
ok("ohne auto: keine zusätzliche Abfrage (nur Profil + Fahrschule (W45) + Kalender-Stand + eigene Online-Buchungen (R2n) + Urlaub vom Büro + Terminregeln der Fahrschule (T3: Profil, Einstellungen))", ["profiles", "fahrschulen", "snapshots", "public_bookings", "fahrschule_urlaub", "profiles", "fahrschule_einstellungen"], abfragen);
ok("auto=Q2, Patrick: Ramis Q2-Termin, Ramis Termin ohne Auto (Stamm), Ramis offene Online-Buchung belegt", ["11:00", "13:00", "16:00"], await zeiten("&lehrer=patrick&auto=" + Q2));
ok("auto=Q2, Rami: Patricks Q2-Termin 16:00 belegt, dazu Ramis eigene bestätigte Online-Buchungen 13:00 und 14:30 (R2n M1)", ["08:00", "09:30", "11:00"], await zeiten("&lehrer=rami&auto=" + Q2));
ok("auto=A1, Emel (allein): nichts von Kollegen außer Ramis Termin mit A1 13:00", ["08:00", "09:30", "11:00", "14:30", "16:00"], await zeiten("&lehrer=emel&auto=" + A1));
ok("auto=A4, Patrick: Cesar hat zwei Schalter → Termin ohne Auto zählt nicht, mit A4 schon; Termin ohne Fahrlehrer mit A4 zählt", ["08:00", "09:30", "11:00", "16:00"], await zeiten("&lehrer=patrick&auto=" + A4));
ok("auto=A1, Patrick nicht zugeordnet → 404", "404 Fahrzeug nicht gefunden", await zeiten("&lehrer=patrick&auto=" + A1));
ok("auto entfernt → 404", "404 Fahrzeug nicht gefunden", await zeiten("&lehrer=patrick&auto=" + ALT));
ok("auto unbekannt → 404", "404 Fahrzeug nicht gefunden", await zeiten("&lehrer=patrick&auto=bbbbbbbb-0000-4000-8000-0000000000ff"));
ok("auto kein gültiges Format → 404", "404 Fahrzeug nicht gefunden", await zeiten("&lehrer=patrick&auto=abc"));

// W37b S5: Leitung nur mit „fährt selbst“ über den Auto-Link buchbar
ok("auto + Leitung ohne faehrt_selbst → 404 (W45: schon der Fahrlehrer gilt als nicht buchbar)", "404 Fahrlehrer nicht gefunden", await zeiten("&lehrer=leitung&auto=" + QL));
ok("auto + Leitung mit faehrt_selbst → Fenster", ALLE, await zeiten("&lehrer=leitungf&auto=" + QL));
ok("buchen: Leitung ohne faehrt_selbst über Auto-Link → 404", 404, (await rufe("action=book&lehrer=leitung&auto=" + QL, { typ: "schalt", subtyp: "uebung", date: TAG, von: "08:00", bis: "09:30", name: "Max Muster" })).status);

const monat = TAG.slice(0, 7);
const av = await rufe(`action=availability&typ=schalt&month=${monat}&lehrer=patrick&auto=${Q2}`);
ok("availability mit auto: Tag weiter buchbar (es bleiben Fenster)", true, !!av.data.days[TAG]);
ok("availability mit falschem auto → 404", 404, (await rufe(`action=availability&typ=schalt&month=${monat}&lehrer=patrick&auto=${A1}`)).status);

const buch = (von, bis, q, extra = {}) => rufe("action=book&lehrer=patrick" + q, Object.assign({ typ: "schalt", subtyp: "uebung", date: TAG, von, bis, name: "Max Muster" }, extra));
ok("buchen in Zeit, die Rami mit Q2 fährt → abgelehnt", 409, (await buch("08:00", "09:30", "&auto=" + Q2)).status);
ok("buchen mit auto nur im Körper → auch abgelehnt", 409, (await buch("09:30", "11:00", "", { auto: Q2 })).status);
ok("ohne auto bucht Patrick 08:00 wie bisher", 200, (await buch("08:00", "09:30", "")).status);
ok("buchen in freie Zeit mit auto → ok", 200, (await buch("11:00", "12:30", "&auto=" + Q2)).status);
ok("buchen mit falschem auto → 404", 404, (await buch("13:00", "14:30", "&auto=" + A1)).status);

console.log(bad ? `\nW34-Buchungs-Test: ${bad} Abweichung(en)` : "\nW34-Buchungs-Test: alles gleich");
process.exit(bad ? 1 : 0);
