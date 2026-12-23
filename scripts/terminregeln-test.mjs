// Runde 1 / T3: Terminregeln der Online-Buchung je Fahrschule (supabase/functions/public-booking/regeln.ts + index.ts).
// Ohne Netz, mit Attrappe statt Datenbank und Mail-Dienst. Prüft:
//  * reine Regeln: Standard = heutiges Verhalten (Absage 24 Std., nichts gesperrt), ungültige Werte fallen auf den Standard
//  * Buchungsvorlauf (zu kurzfristig / zu weit im Voraus) für Tage, Zeiten und Buchen
//  * erlaubte Buchungs-Zeitfenster je Wochentag
//  * Absagefrist der Schüler (Standard 24 Std., einstellbar, 0 = bis zum Beginn)
//  * Regeln gelten je Fahrschule; fehlende Tabelle / Lesefehler = Standard (Abwärtskompatibel)
//  * Antwort enthält die Regeln für die Buchungsseite
// Aufruf: NODE_PATH=$(npm root -g) node scripts/terminregeln-test.mjs
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const mod = await import("node:module");
const strip = (q) => typeof mod.stripTypeScriptTypes === "function" ? mod.stripTypeScriptTypes(q, { mode: "strip" })
  : require("typescript").transpileModule(q, { compilerOptions: { module: require("typescript").ModuleKind.ESNext, target: require("typescript").ScriptTarget.ES2022 } }).outputText;
let quelle = readFileSync(join(ROOT, "supabase/functions/public-booking/index.ts"), "utf8");
quelle = quelle.replace(/^import \{ createClient \} from .*$/m, "const { createClient } = globalThis.__supa;")
  .replace(/^import webpush from .*$/m, "const webpush = { setVapidDetails() {}, async sendNotification() {} };")
  .replace('"./regeln.ts"', '"./regeln.mjs"').replace('"./nachbesetzung.ts"', '"./nachbesetzung.mjs"');
const dir = mkdtempSync(join(tmpdir(), "terminregeln-"));
writeFileSync(join(dir, "fn.mjs"), strip(quelle));
writeFileSync(join(dir, "regeln.mjs"), strip(readFileSync(join(ROOT, "supabase/functions/public-booking/regeln.ts"), "utf8")));
writeFileSync(join(dir, "nachbesetzung.mjs"), strip(readFileSync(join(ROOT, "supabase/functions/public-booking/nachbesetzung.ts"), "utf8").replace('"./regeln.ts"', '"./regeln.mjs"'))); // R2/T3: neue Datei neben index.ts
const R = await import(pathToFileURL(join(dir, "regeln.mjs")).href);

let bad = 0, n = 0;
const ok = (name, e, i) => { n++; const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", name, "erwartet", a, "ist", b); } else console.log("ok ", name); };

// ---------- 1) reine Regeln ----------
ok("Standard: nichts eingestellt", { vorlauf_min_std: 0, vorlauf_max_tage: 0, absage_std: 24, absage_ab: "termin", fenster: null }, R.leseRegeln(undefined));
ok("Standard: leeres Objekt", R.STANDARD, R.leseRegeln({}));
ok("Standard: Müll (Text, Liste)", [R.STANDARD, R.STANDARD], [R.leseRegeln("x"), R.leseRegeln([1])]);
ok("gültige Zahlen werden gelesen", [2, 56, 48], (({ vorlauf_min_std, vorlauf_max_tage, absage_std }) => [vorlauf_min_std, vorlauf_max_tage, absage_std])(R.leseRegeln({ vorlauf_min_std: 2, vorlauf_max_tage: "56", absage_std: 48 })));
ok("ungültige Zahlen → Standard (negativ, Komma, zu groß, Text)", [0, 0, 24], (({ vorlauf_min_std, vorlauf_max_tage, absage_std }) => [vorlauf_min_std, vorlauf_max_tage, absage_std])(R.leseRegeln({ vorlauf_min_std: -1, vorlauf_max_tage: 1.5, absage_std: 9999 })));
ok("Absage 0 ist erlaubt (bis zum Beginn)", 0, R.leseRegeln({ absage_std: 0 }).absage_std);
const fen = R.leseRegeln({ fenster: { mo: { von: "07:00", bis: "20:00" }, sa: { von: "08:00", bis: "14:00" } } }).fenster;
ok("Zeitfenster: genannte Tage, andere Tage zu", [{ von: "07:00", bis: "20:00" }, { von: "08:00", bis: "14:00" }, null, null], [fen.mo, fen.sa, fen.so, fen.di]);
ok("Zeitfenster nur mit ungültigen Tagen → keine Einschränkung (kein Aussperren)", null, R.leseRegeln({ fenster: { mo: { von: "20:00", bis: "07:00" }, di: { von: "7", bis: "9" } } }).fenster);
const jetzt = Date.UTC(2027, 0, 4, 8, 0); // Montag
const g = (r, datum, von, bis, beginn, heute = "2027-01-04") => R.buchungsGrund(R.leseRegeln(r), datum, von, bis, beginn, jetzt, heute);
ok("Standard lässt alles zu (auch eine Minute später)", null, g({}, "2027-01-04", "08:01", "09:31", jetzt + 60000));
ok("zu kurzfristig: 2 Std. verlangt, Termin in 90 Min.", "zu_kurzfristig", g({ vorlauf_min_std: 2 }, "2027-01-04", "09:30", "11:00", jetzt + 5400000));
ok("2 Std. verlangt, Termin in genau 2 Std. → erlaubt", null, g({ vorlauf_min_std: 2 }, "2027-01-04", "10:00", "11:30", jetzt + 7200000));
ok("zu weit: höchstens 7 Tage, Termin in 8 Tagen", "zu_weit", g({ vorlauf_max_tage: 7 }, "2027-01-12", "09:00", "10:30", jetzt + 8 * 86400000));
ok("7 Tage: Termin in genau 7 Tagen → erlaubt", null, g({ vorlauf_max_tage: 7 }, "2027-01-11", "09:00", "10:30", jetzt + 7 * 86400000));
const FEN = { fenster: { mo: { von: "07:00", bis: "20:00" }, di: { von: "07:00", bis: "20:00" }, sa: { von: "08:00", bis: "14:00" } } };
ok("Fenster: Montag 09:00–10:30 → erlaubt", null, g(FEN, "2027-01-04", "09:00", "10:30", jetzt + 1e8));
ok("Fenster: Montag 19:00–20:30 → außerhalb (Ende nach 20:00)", "ausserhalb", g(FEN, "2027-01-04", "19:00", "20:30", jetzt + 1e8));
ok("Fenster: Montag 19:00–20:00 → erlaubt (genau am Rand)", null, g(FEN, "2027-01-04", "18:30", "20:00", jetzt + 1e8));
ok("Fenster: Samstag 13:00–14:30 → außerhalb", "ausserhalb", g(FEN, "2027-01-09", "13:00", "14:30", jetzt + 1e8));
ok("Fenster: Sonntag nicht eingetragen → zu", "ausserhalb", g(FEN, "2027-01-10", "09:00", "10:30", jetzt + 1e8));
// Ortszeit → Zeitpunkt für die reinen Regeln (Sommerzeit 2027: 28.03. bis 31.10.)
const ortMs = (datum, zeit) => { const soll = Date.parse(`${datum}T${zeit}:00Z`); let u = soll; for (let i = 0; i < 2; i++) { const p = Object.fromEntries(new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(u)).map((x) => [x.type, x.value])); u -= Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - soll; } return u; };
const erl = (regel, stundenBis) => { const b = ortMs("2027-01-12", "14:00"); return R.absageErlaubt(R.absageFrist(R.leseRegeln(regel), "2027-01-12", "14:00", ortMs), b - stundenBis * 3600000); };
ok("Absage: Standard 24 Std.: 23,9 Std. → nein, 24 Std. → ja", [false, true], [erl({}, 23.9), erl({}, 24)]);
ok("Absage: 0 → noch 0,1 Std. vorher ja, schon vorbei nein", [true, false], [erl({ absage_std: 0 }, 0.1), erl({ absage_std: 0 }, -1)]);
// Gezählt ab Beginn des Termintags (Boost-AGB): 48 Std., Termin Dienstag 12.01. 14 Uhr → Samstag 09.01., 24 Uhr
const TAGREGEL = { absage_std: 48, absage_ab: "tag" };
const frist = (regel, datum, von) => { const f = R.absageFrist(R.leseRegeln(regel), datum, von, ortMs); return [f.tag, f.uhr, new Date(f.ms).toISOString()]; };
ok("Ab Termintag, 48 Std.: Dienstag 14 Uhr → Samstag 24 Uhr", ["2027-01-09", "23:59", "2027-01-09T23:00:00.000Z"], frist(TAGREGEL, "2027-01-12", "14:00"));
ok("Ab Termintag: Uhrzeit des Termins spielt keine Rolle", frist(TAGREGEL, "2027-01-12", "07:00"), frist(TAGREGEL, "2027-01-12", "20:00"));
ok("Ab Termintag, 12 Std.: Vortag 12 Uhr", ["2027-01-11", "12:00", "2027-01-11T11:00:00.000Z"], frist({ absage_std: 12, absage_ab: "tag" }, "2027-01-12", "14:00"));
ok("Ab Termintag, 0 Std.: Vortag 24 Uhr", ["2027-01-11", "23:59"], frist({ absage_std: 0, absage_ab: "tag" }, "2027-01-12", "14:00").slice(0, 2));
ok("Ab Termintag über die Zeitumstellung (28.03.): Kalendertag und Uhrzeit bleiben gleich", ["2027-03-26", "23:59", "2027-03-26T23:00:00.000Z"], frist(TAGREGEL, "2027-03-29", "09:00"));
ok("Ab Termintag: 1 Sekunde vor Ablauf ja, 1 Sekunde danach nein", [true, false], [-1000, 1000].map((d) => R.absageErlaubt(R.absageFrist(R.leseRegeln(TAGREGEL), "2027-01-12", "14:00", ortMs), Date.parse("2027-01-09T23:00:00Z") + d)));
ok("Unbekannter Wert bei „gezählt ab“ → ab Termin", ["termin", "termin", "tag"], [{ absage_ab: "woche" }, { absage_ab: 1 }, { absage_ab: "tag" }].map((r) => R.leseRegeln(r).absage_ab));
// Zusage in der Buchung: es gilt die für den Schüler günstigere Frist
const gilt = (b, regel) => { const r = R.geltendeAbsage({ datum: "2027-01-12", von: "14:00", ...b }, R.leseRegeln(regel), ortMs).regeln; return [r.absage_std, r.absage_ab]; };
ok("24 Std. zugesagt, Einstellung jetzt 48 ab Termintag → weiter 24 ab Termin", [24, "termin"], gilt({ absage_std: 24, absage_ab: "termin" }, TAGREGEL));
ok("48 ab Termintag zugesagt, Einstellung jetzt 24 → die lockerere gilt", [24, "termin"], gilt({ absage_std: 48, absage_ab: "tag" }, { absage_std: 24 }));
ok("Gleiche Zusage und Einstellung", [48, "tag"], gilt({ absage_std: 48, absage_ab: "tag" }, TAGREGEL));
ok("Ohne Zusage (ältere Buchung): Einstellung, gezählt ab Termin", [48, "termin"], gilt({}, TAGREGEL));
ok("Kaputte Zusage → wie ohne Zusage", [[48, "termin"], [48, "termin"]], [gilt({ absage_std: "24", absage_ab: "tag" }, TAGREGEL), gilt({ absage_std: 9999, absage_ab: "tag" }, TAGREGEL)]);
ok("Text Absage zu spät, ab Termintag", true, /innerhalb von 48 Stunden vor Beginn des Termintags nicht mehr/.test(R.absageZuSpaetText(R.leseRegeln(TAGREGEL))));
ok("Text Absage zu spät nennt die Frist", true, /innerhalb von 48 Stunden/.test(R.absageZuSpaetText(R.leseRegeln({ absage_std: 48 }))));
ok("Text Absage zu spät, Standard = bisheriger Wortlaut", "Eine Online-Stornierung ist innerhalb von 24 Stunden vor dem Termin nicht mehr möglich. Bitte melde dich direkt telefonisch bei deinem Fahrlehrer. Die Fahrstunde wird in diesem Fall trotzdem berechnet — das ist eine feste Regel der Fahrschule.", R.absageZuSpaetText(R.STANDARD));

// ---------- 2) Server-Funktion mit Attrappe ----------
const FS = "11111111-1111-4111-8111-111111111111", FS2 = "22222222-2222-4222-8222-222222222222";
const PA = "aaaaaaaa-0000-4000-8000-000000000002", EM = "aaaaaaaa-0000-4000-8000-000000000004";
const d0 = new Date(); d0.setDate(d0.getDate() + 21); while (d0.getDay() !== 1) d0.setDate(d0.getDate() + 1);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const TAG = iso(d0); // ein Montag in 3 bis 4 Wochen
const workCfg = { blockMin: 90, vorMittag: { von: "08:00", bis: "12:30" }, nachMittag: { von: "13:00", bis: "17:30" } };
const ALLE = ["08:00", "09:30", "11:00", "13:00", "14:30", "16:00"];
let T, fehlerTab = null, ohneSpalten = [];
const REGEL = (fs, wert) => ({ fahrschule_id: fs, schluessel: "fahrstunden.buchung", wert });
function neuStart(regeln = []) {
  T = {
    profiles: [{ id: PA, slug: "patrick", fahrschule_id: FS, rolle: "fahrlehrer", aktiv: true }, { id: EM, slug: "emel", fahrschule_id: FS2, rolle: "fahrlehrer", aktiv: true }],
    fahrschulen: [{ id: FS, aktiv: true }, { id: FS2, aktiv: true }],
    snapshots: [PA, EM].map((id) => ({ user_id: id, data: { workCfg, lessons: [], termine: [] } })),
    fahrschule_einstellungen: regeln, fahrschule_fahrzeuge: [], kalender_termine: [], public_bookings: [],
  };
}
function builder(tab) {
  const f = []; let einzel = null, kopf = false, ins = null, upd = null, mitSelect = false;
  const b = {
    select(c, o) { if (o && o.head) kopf = true; if (upd || ins) mitSelect = true; return b; },
    eq(k, v) { f.push((r) => (r[k] ?? null) === v); return b; }, neq(k, v) { f.push((r) => r[k] !== v); return b; },
    gte(k, v) { f.push((r) => String(r[k]) >= String(v)); return b; }, lte(k, v) { f.push((r) => String(r[k]) <= String(v)); return b; }, lt(k, v) { f.push((r) => r[k] == null || String(r[k]) < String(v)); return b; },
    in(k, v) { f.push((r) => v.includes(r[k])); return b; }, is(k, v) { f.push((r) => (r[k] ?? null) === v); return b; }, not() { return b; }, order() { return b; }, limit() { return b; },
    single() { einzel = "s"; return b; }, maybeSingle() { einzel = "m"; return b; }, insert(z) { ins = z; return b; }, update(z) { upd = z; return b; }, delete() { return b; },
    then(okF, nein) {
      const fertig = (x) => Promise.resolve(x).then(okF, nein);
      if (fehlerTab === tab) return fertig({ data: null, count: null, error: { code: "42P01", message: "relation does not exist" } });
      if (ins && ohneSpalten.some((s) => s in ins)) return fertig({ data: null, error: { code: "PGRST204", message: "column not found" } });
      if (ins) { const z = Object.assign({ id: "pb" + (T[tab].length + 1), storno_token: "00000000-0000-4000-8000-00000000000" + T[tab].length, created_at: new Date().toISOString(), status: "bestaetigt", reminder_sent: false }, ins); T[tab].push(z); return fertig({ data: z, error: null }); }
      let rows = (T[tab] || []).filter((r) => f.every((g2) => g2(r)));
      if (upd) { rows.forEach((r) => Object.assign(r, upd)); return fertig({ data: mitSelect ? rows.map((r) => ({ id: r.id })) : null, error: null }); }
      if (kopf) return fertig({ count: rows.length, error: null });
      return fertig({ data: einzel ? rows[0] || null : rows, error: null });
    },
  };
  return b;
}
neuStart();
globalThis.__supa = { createClient: () => ({ from: builder, rpc: async (_n, a = {}) => ({ data: a.secret_name === "resend_api_key" ? "re_test" : null, error: null }), auth: { getUser: async () => ({ data: null, error: null }) } }) };
let mailText = "";
globalThis.fetch = async (url, opt) => { if (String(url).includes("resend")) { mailText = String(opt && opt.body); return { ok: true, status: 200, text: async () => "" }; } throw new Error("kein Netz im Test: " + url); };
let handler;
globalThis.Deno = { env: { get: (k) => (k === "SUPABASE_SERVICE_ROLE_KEY" ? "service-test-schluessel" : "x") }, serve: (fn) => { handler = fn; } };
console.warn = () => {}; console.error = () => {};
await import(pathToFileURL(join(dir, "fn.mjs")).href);
const rufe = async (q, body) => { const r = await handler(new Request("https://x/public-booking?" + q, body ? { method: "POST", body: JSON.stringify(body) } : {})); return { status: r.status, data: await r.json() }; };
const slots = async (lehrer = "patrick") => { const r = await rufe("action=slots&typ=schalt&date=" + TAG + "&lehrer=" + lehrer); return r.status === 200 ? r.data.slots.map((s) => s.von) : r.status + " " + r.data.error; };
const tage = async () => { const r = await rufe(`action=availability&typ=schalt&month=${TAG.slice(0, 7)}&lehrer=patrick`); return r.data.days && r.data.days[TAG] === true; };
const buche = (von, bis, lehrer = "patrick") => rufe("action=book&lehrer=" + lehrer, { typ: "schalt", subtyp: "uebung", date: TAG, von, bis, name: "Max Test" });
const FENSTERZEIT = { "08:00": "09:30", "09:30": "11:00", "11:00": "12:30", "13:00": "14:30", "14:30": "16:00", "16:00": "17:30" };

// Standard = heutiges Verhalten
ok("Standard (kein Eintrag): alle Zeiten, Tag buchbar", [ALLE, true], [await slots(), await tage()]);
{ const r = await rufe("action=slots&typ=schalt&date=" + TAG + "&lehrer=patrick"); ok("Antwort enthält die Regeln (Standard 24 Std.) für die Buchungsseite", [24, null], [r.data.regeln.absage_std, r.data.regeln.fenster]); }
fehlerTab = "fahrschule_einstellungen";
ok("Tabelle fehlt/Lesefehler → Standard, nichts bricht", [ALLE, true], [await slots(), await tage()]);
ok("… und Buchen klappt dann wie bisher", 200, (await buche("08:00", "09:30")).status);
fehlerTab = null;

// Vorlauf
neuStart([REGEL(FS, { vorlauf_min_std: 720 })]);
ok("Vorlauf: 30 Tage verlangt, Termin in 3–4 Wochen → keine Zeiten, Tag nicht buchbar", [[], false], [await slots(), await tage()]);
{ const r = await buche("08:00", "09:30"); ok("Buchen zu kurzfristig → 409, einfache Worte, nichts gespeichert", [409, true, 0], [r.status, /zu kurzfristig[\s\S]*mindestens 720 Stunden/.test(r.data.error), T.public_bookings.length]); }
neuStart([REGEL(FS, { vorlauf_min_std: 2 })]);
ok("Vorlauf 2 Std.: Termin in Wochen → alles frei", ALLE, await slots());
neuStart([REGEL(FS, { vorlauf_max_tage: 7 })]);
ok("Höchstens 7 Tage im Voraus: Termin in 3–4 Wochen → keine Zeiten, Tag nicht buchbar", [[], false], [await slots(), await tage()]);
{ const r = await buche("08:00", "09:30"); ok("Buchen zu weit im Voraus → 409, einfache Worte", [409, true, 0], [r.status, /zu weit in der Zukunft[\s\S]*höchstens 7 Tage/.test(r.data.error), T.public_bookings.length]); }
neuStart([REGEL(FS, { vorlauf_max_tage: 60 })]);
ok("Höchstens 60 Tage: Termin in 3–4 Wochen → alles frei, Buchen klappt", [ALLE, 200], [await slots(), (await buche("08:00", "09:30")).status]);

// Zeitfenster (Montag 09:00–13:00)
const MO = { fenster: { mo: { von: "09:00", bis: "13:00" }, di: { von: "07:00", bis: "20:00" }, mi: { von: "07:00", bis: "20:00" }, do: { von: "07:00", bis: "20:00" }, fr: { von: "07:00", bis: "20:00" }, sa: { von: "08:00", bis: "14:00" }, so: null } };
neuStart([REGEL(FS, MO)]);
ok("Zeitfenster Mo 09–13: nur Zeiten, die ganz hineinpassen", ["09:30", "11:00"], await slots());
{ const r = await buche("08:00", "09:30"); ok("Buchen 08:00 (außerhalb) → 409, einfache Worte, nichts gespeichert", [409, true, 0], [r.status, /Uhrzeit kann man online nicht buchen/.test(r.data.error), T.public_bookings.length]); }
{ const r = await buche("13:00", "14:30"); ok("Buchen 13:00–14:30 (Ende nach 13:00) → 409", 409, r.status); }
ok("Buchen 09:30 (im Fenster) → gespeichert", [200, 1], [(await buche("09:30", "11:00")).status, T.public_bookings.length]);
neuStart([REGEL(FS, { fenster: { ...MO.fenster, mo: null } })]);
ok("Montag gesperrt → keine Zeiten, Tag nicht buchbar", [[], false], [await slots(), await tage()]);

// Bestätigungsmail nennt die Frist (0 = bis zum Beginn, nie „0 Stunden“)
for (const [std, soll] of [[48, /bis <b>48 Stunden vorher<\/b>/], [0, /zum Beginn des Termins/]]) {
  neuStart([REGEL(FS, { absage_std: std })]); mailText = "";
  await rufe("action=book&lehrer=patrick", { typ: "schalt", subtyp: "uebung", date: TAG, von: "08:00", bis: "09:30", name: "Max Test", email: "max@example.com" });
  ok(`Mail bei Absagefrist ${std}: Wortlaut passt, kein „0 Stunden“`, [true, false], [soll.test(mailText), /0 Stunden/.test(mailText)]);
}

// Zusage beim Buchen: steht in der Zeile und in der Mail
neuStart([REGEL(FS, { absage_std: 48, absage_ab: "tag" })]); mailText = "";
await rufe("action=book&lehrer=patrick", { typ: "schalt", subtyp: "uebung", date: TAG, von: "08:00", bis: "09:30", name: "Max Test", email: "max@example.com" });
{ const z = T.public_bookings[0] || {}; ok("Buchen: zugesagte Frist steht in der Buchung", [48, "tag"], [z.absage_std, z.absage_ab]);
  ok("Mail ab Termintag nennt Tag und Uhrzeit (Montag → Freitag 24 Uhr), kein „vorher“", [true, false], [/bis <b>Freitag, [^<]*, 23:59 Uhr<\/b> hier möglich/.test(mailText), /48 Stunden vorher/.test(mailText)]); }
neuStart([REGEL(FS, { absage_std: 720 })]); mailText = "";
await rufe("action=book&lehrer=patrick", { typ: "schalt", subtyp: "uebung", date: TAG, von: "08:00", bis: "09:30", name: "Max Test", email: "max@example.com" });
ok("Mail bei schon abgelaufener Frist: kein Absage-Link, Hinweis auf Anruf", [false, true], [/storno\.html/.test(mailText), /Weil der Termin so bald ist, ist eine Online-Stornierung nicht mehr möglich/.test(mailText)]);
neuStart([REGEL(FS, { absage_std: 48 })]); ohneSpalten = ["absage_std"];
ok("Datenbank ohne die neuen Spalten: Buchen geht wie vorher", [200, 1, false], await (async () => { const r = await buche("08:00", "09:30"); return [r.status, T.public_bookings.length, "absage_std" in (T.public_bookings[0] || {})]; })());
neuStart([REGEL(FS, { absage_std: 48 })]); ohneSpalten = ["absage_std", "kontakt_email"];
ok("Noch ältere Datenbank (auch ohne Kontakt-Spalten): Buchen geht wie vorher", [200, 1, false], await (async () => { const r = await buche("08:00", "09:30"); return [r.status, T.public_bookings.length, "kontakt_email" in (T.public_bookings[0] || {})]; })());
ohneSpalten = [];

// Je Fahrschule
neuStart([REGEL(FS2, { vorlauf_max_tage: 7 })]);
ok("Regel einer anderen Fahrschule gilt nicht (Patrick frei, Emel gesperrt)", [ALLE, []], [await slots("patrick"), await slots("emel")]);

// Absagefrist
const berlin = (ms) => { const p = Object.fromEntries(new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return { datum: `${p.year}-${p.month}-${p.day}`, von: `${p.hour}:${p.minute}` }; };
const mitBuchung = (regeln, stundenBis) => { neuStart(regeln); const t = berlin(Date.now() + stundenBis * 3600000); T.public_bookings.push({ id: "x1", storno_token: "00000000-0000-4000-8000-0000000000aa", fahrlehrer_id: PA, datum: t.datum, von: t.von, bis: t.von, status: "bestaetigt", schueler_name: "Max" }); };
const absage = (post = false) => rufe("action=cancel&token=00000000-0000-4000-8000-0000000000aa", post ? {} : null);
mitBuchung([], 30);
{ const r = await absage(); ok("Absage Standard: Termin in 30 Std. → möglich, meldet 24", ["cancellable", 24], [r.data.status, r.data.absage_std]); }
mitBuchung([], 20);
{ const r = await absage(); ok("Absage Standard: Termin in 20 Std. → zu spät, Text mit 24 Stunden", ["too_late", true, 24], [r.data.status, /innerhalb von 24 Stunden/.test(r.data.message), r.data.absage_std]); }
mitBuchung([REGEL(FS, { absage_std: 48 })], 30);
{ const r = await absage(); ok("Absage 48 Std.: Termin in 30 Std. → zu spät, Text mit 48 Stunden", ["too_late", true, 48], [r.data.status, /innerhalb von 48 Stunden/.test(r.data.message), r.data.absage_std]); }
mitBuchung([REGEL(FS, { absage_std: 48 })], 60);
{ const r = await absage(true); ok("Absage 48 Std.: Termin in 60 Std. → storniert", ["cancelled", "storniert"], [r.data.status, T.public_bookings[0].status]); }
mitBuchung([REGEL(FS, { absage_std: 12 })], 20);
{ const r = await absage(); ok("Absage 12 Std.: Termin in 20 Std. → möglich", "cancellable", r.data.status); }
mitBuchung([REGEL(FS, { absage_std: 0 })], 1);
{ const r = await absage(); ok("Absage 0 Std.: Termin in 1 Std. → möglich", "cancellable", r.data.status); }
mitBuchung([REGEL(FS, { absage_std: "kaputt" })], 20);
{ const r = await absage(); ok("Absage mit kaputtem Wert → Standard 24 Std.", ["too_late", 24], [r.data.status, r.data.absage_std]); }
mitBuchung([REGEL(FS2, { absage_std: 1 })], 20);
{ const r = await absage(); ok("Absage: Regel einer anderen Fahrschule gilt nicht", "too_late", r.data.status); }
const zusage = (std, ab) => Object.assign(T.public_bookings[0], { absage_std: std, absage_ab: ab });
mitBuchung([REGEL(FS, { absage_std: 48, absage_ab: "tag" })], 30); zusage(24, "termin");
{ const r = await absage(true); ok("24 Std. zugesagt, jetzt 48 ab Termintag: Termin in 30 Std. → storniert", ["cancelled", "storniert"], [r.data.status, T.public_bookings[0].status]); }
mitBuchung([REGEL(FS, { absage_std: 48, absage_ab: "tag" })], 20); zusage(24, "termin");
{ const r = await absage(); ok("24 Std. zugesagt: Termin in 20 Std. → zu spät, nennt 24", ["too_late", 24, "termin", null], [r.data.status, r.data.absage_std, r.data.absage_ab, r.data.absage_bis]); }
mitBuchung([REGEL(FS, { absage_std: 48, absage_ab: "tag" })], 47); zusage(48, "tag"); T.public_bookings[0].von = "23:59";
{ const r = await absage(); ok("48 ab Termintag zugesagt: am zweiten Tag vorher → zu spät, mit letztem Zeitpunkt", ["too_late", "23:59", true], [r.data.status, r.data.absage_bis && r.data.absage_bis.uhr, !!r.data.absage_bis && r.data.absage_bis.datum < T.public_bookings[0].datum]); }
mitBuchung([REGEL(FS, { absage_std: 48, absage_ab: "tag" })], 80); zusage(48, "tag");
{ const r = await absage(); ok("48 ab Termintag zugesagt: Termin in 80 Std. → möglich", ["cancellable", "tag"], [r.data.status, r.data.absage_ab]); }
fehlerTab = "fahrschule_einstellungen"; mitBuchung([], 20); fehlerTab = "fahrschule_einstellungen";
{ const r = await absage(); ok("Absage: Tabelle fehlt → Standard 24 Std.", ["too_late", 24], [r.data.status, r.data.absage_std]); }
fehlerTab = null;

console.log(`\nTerminregeln-Test: ${bad ? bad + " Abweichung(en) von " + n : "alle " + n + " ok"}`);
process.exit(bad ? 1 : 0);
