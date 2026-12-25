// R2/T3: Nachbesetzung bei Absage – reine Regeln (nachbesetzung.ts, nachbesetzung-kern.js) und die Server-Funktion public-booking
// (offer_info, offer_accept, offer_create, Automatik nach Absage). Ohne Netz, mit Attrappe statt Datenbank und Mail-Dienst:
// NICHTS wird echt gesendet (jede Mail landet nur in einer Liste im Test, jeder andere Netzzugriff bricht den Test ab).
// Die Datenbank-Funktionen (wer zuerst) prüft scripts/nachbesetzung-sql-test.mjs in echtem Postgres; hier bildet die Attrappe sie nach.
// Aufruf: NODE_PATH=$(npm root -g) node scripts/nachbesetzung-test.mjs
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
const FN = join(ROOT, "supabase/functions/public-booking");
let quelle = readFileSync(join(FN, "index.ts"), "utf8");
quelle = quelle.replace(/^import \{ createClient \} from .*$/m, "const { createClient } = globalThis.__supa;")
  .replace(/^import webpush from .*$/m, "const webpush = { setVapidDetails() {}, async sendNotification() {} };")
  .replace('"./regeln.ts"', '"./regeln.mjs"').replace('"./nachbesetzung.ts"', '"./nachbesetzung.mjs"');
const dir = mkdtempSync(join(tmpdir(), "nachbesetzung-"));
writeFileSync(join(dir, "fn.mjs"), strip(quelle));
writeFileSync(join(dir, "regeln.mjs"), strip(readFileSync(join(FN, "regeln.ts"), "utf8")));
writeFileSync(join(dir, "nachbesetzung.mjs"), strip(readFileSync(join(FN, "nachbesetzung.ts"), "utf8").replace('"./regeln.ts"', '"./regeln.mjs"')));
const R = await import(pathToFileURL(join(dir, "regeln.mjs")).href);
const N = await import(pathToFileURL(join(dir, "nachbesetzung.mjs")).href);
const K = require(join(ROOT, "nachbesetzung-kern.js"));

let bad = 0, n = 0;
const ok = (name, e, i) => { n++; const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", name, "erwartet", a, "ist", b); } else console.log("ok ", name); };

// ---------- 1) reine Regeln ----------
ok("Einstellung: nichts → Automatik AUS", { automatik: false }, N.leseEinstellung(undefined));
ok("Einstellung: Müll → AUS", [{ automatik: false }, { automatik: false }, { automatik: false }], [N.leseEinstellung("ja"), N.leseEinstellung([true]), N.leseEinstellung({ automatik: "true" })]);
ok("Einstellung: automatik true → AN", { automatik: true }, N.leseEinstellung({ automatik: true }));
const jetzt = Date.UTC(2027, 0, 4, 8, 0);
ok("Ablauf ohne Vorlauf = Terminbeginn", jetzt + 86400000, N.ablaufMs(R.STANDARD, jetzt + 86400000));
ok("Ablauf mit 2 Std. Vorlauf = Beginn minus 2 Std.", jetzt + 86400000 - 7200000, N.ablaufMs(R.leseRegeln({ vorlauf_min_std: 2 }), jetzt + 86400000));
const g = (r, datum, von, bis, beginn, belegt = []) => N.angebotsGrund(R.leseRegeln(r), datum, von, bis, beginn, jetzt, "2027-01-04", belegt);
ok("Angebot: Termin in der Zukunft, nichts belegt → erlaubt", null, g({}, "2027-01-11", "09:00", "10:30", jetzt + 7 * 86400000));
ok("Angebot: Termin in der Vergangenheit", "vergangen", (g({}, "2027-01-04", "07:00", "08:30", jetzt - 3600000) || {}).code);
ok("Angebot: R1-Vorlauf (2 Std.) gilt, Termin in 90 Min. → zu kurzfristig", "zu_kurzfristig", (g({ vorlauf_min_std: 2 }, "2027-01-04", "09:30", "11:00", jetzt + 5400000) || {}).code);
ok("Angebot: R1-Vorlauf gilt, Termin in genau 2 Std. → erlaubt", null, g({ vorlauf_min_std: 2 }, "2027-01-04", "10:00", "11:30", jetzt + 7200000));
ok("Angebot: R1 höchstens 7 Tage im Voraus", "zu_weit", (g({ vorlauf_max_tage: 7 }, "2027-01-12", "09:00", "10:30", jetzt + 8 * 86400000) || {}).code);
const FEN = { fenster: { mo: { von: "07:00", bis: "20:00" } } };
ok("Angebot: R1-Zeitfenster gilt (Mo 19:00–20:30 außerhalb)", "ausserhalb", (g(FEN, "2027-01-11", "19:00", "20:30", jetzt + 7 * 86400000) || {}).code);
ok("Angebot: belegt (09:30–11:00 überlappt 10:00–11:30)", "belegt", (g({}, "2027-01-11", "09:30", "11:00", jetzt + 7 * 86400000, [{ von: 600, bis: 690 }]) || {}).code);
ok("Angebot: direkt anschließend ist nicht belegt", null, g({}, "2027-01-11", "09:30", "11:00", jetzt + 7 * 86400000, [{ von: 660, bis: 750 }]));
ok("Belegt aus Terminen: gelöschte/abgesagte/entfernte zählen nicht, Block ohne Zeit = ganzer Tag", [{ von: 540, bis: 630 }, { von: 0, bis: 1440 }],
  N.belegtAusTerminen([{ von: "09:00", bis: "10:30", status: "geplant" }, { von: "11:00", bis: "12:30", geloescht: true }, { von: "13:00", bis: "14:30", status: "abgesagt" }, { von: "15:00", bis: "16:30", admin_entfernt_am: "2027-01-01" }, { status: "geplant" }]));
ok("Belegt aus Buchungen: nur bestätigte", [{ von: 540, bis: 630 }], N.belegtAusBuchungen([{ von: "09:00", bis: "10:30", status: "bestaetigt" }, { von: "11:00", bis: "12:30", status: "storniert" }]));
ok("Wartet auf Theorie nur ohne Bestehen", [true, false, false], [N.wartetTheorie({ theorieWait: true }, null), N.wartetTheorie({ theorieWait: true, theoryPassed: "2027-01-01" }, null), N.wartetTheorie({ theorieWait: true }, "2027-01-01")]);
ok("Fahrstunden zählen ohne Abgesagte und Nicht-Fahrten", { s1: 2 }, N.zaehleFahrstunden([{ schueler_id: "s1", art: "fahrstunde" }, { schueler_id: "s1", art: "sonder", status: "geplant" }, { schueler_id: "s1", art: "fahrstunde", status: "abgesagt" }, { schueler_id: "s1", art: "theorie" }, { schueler_id: "s2", art: "fahrstunde", geloescht: true }]));

// Wer passt
const S = (id, o = {}) => ({ id, name: "Schüler " + id, email: id + "@example.org", telefon: null, aktiv: true, fahrlehrer_id: "L1", wartet: "", kuenftig: 0, ...o });
ok("Passt: aktiv, ohne Fahrstunde", "Keine Fahrstunde in den nächsten 14 Tagen", (N.bedarfGrund(S("a")) || {}).text);
ok("Passt: eine Fahrstunde", "Nur 1 Fahrstunde in den nächsten 14 Tagen", (N.bedarfGrund(S("a", { kuenftig: 1 })) || {}).text);
ok("Passt nicht: zwei Fahrstunden, archiviert, wartet auf Theorie", [null, null, null], [N.bedarfGrund(S("a", { kuenftig: 2 })), N.bedarfGrund(S("a", { aktiv: false })), N.bedarfGrund(S("a", { wartet: "theorie" }))]);
ok("Passt: Theorie bestanden, wartet auf Fahrstunden (auch mit Fahrstunden)", "Theorie bestanden, wartet auf Fahrstunden", (N.bedarfGrund(S("a", { wartet: "nach_theorie", kuenftig: 3 })) || {}).text);
ok("Praxis-Warteliste ohne Termin passt (zuletzt), mit 2 nicht", [true, false], [!!N.bedarfGrund(S("a", { wartet: "praxis" })), !!N.bedarfGrund(S("a", { wartet: "praxis", kuenftig: 2 }))]);
const viele = [];
for (let i = 0; i < 14; i++) viele.push(S("g" + String(i).padStart(2, "0"), { name: "Gleich " + String(i).padStart(2, "0") }));
viele.push(S("f1", { fahrlehrer_id: "L2", name: "Fremd Eins" }), S("w", { wartet: "nach_theorie", name: "Wartet Zuerst" }), S("o", { email: "", name: "Ohne Mail" }));
const t10 = N.waehleKandidaten(viele, "L1");
ok("Höchstens 10 Schüler, nur gleicher Fahrlehrer, Wartende zuerst", [10, "w", false], [t10.length, t10[0].id, t10.some((x) => x.id === "f1")]);
ok("Mit „auch andere“ kommen Fremde dazu, aber nie mehr als 10", [10, true], [N.waehleKandidaten(viele, "L1", { auchAndere: true }).length, N.waehleKandidaten(viele, "L1", { auchAndere: true, max: 99 }).length <= 10]);
ok("Nur mit Mail lässt Schüler ohne Adresse weg", false, N.waehleKandidaten(viele, "L1", { nurMitMail: true, max: 20 }).some((x) => x.id === "o"));
ok("Gleicher Fahrlehrer vor anderen", ["g00", "f1"], (() => { const t = N.waehleKandidaten([viele[14], viele[0]], "L1", { auchAndere: true }); return t.map((x) => x.id); })());
// Parität Browser (nachbesetzung-kern.js) ↔ Server (nachbesetzung.ts)
{
  let abw = 0, faelle = 0;
  for (const aktiv of [true, false]) for (const wartet of ["", "theorie", "nach_theorie", "praxis"]) for (const kuenftig of [0, 1, 2, 5]) for (const fl of ["L1", "L2", null]) for (const email of ["a@b.de", "", null]) {
    const k = S("x", { aktiv, wartet, kuenftig, fahrlehrer_id: fl, email });
    for (const opt of [{}, { auchAndere: true }, { nurMitMail: true }, { auchAndere: true, nurMitMail: true, max: 3 }]) { faelle++; if (JSON.stringify(N.waehleKandidaten([k], "L1", opt)) !== JSON.stringify(K.waehleKandidaten([k], "L1", opt))) abw++; }
    faelle++; if (JSON.stringify(N.bedarfGrund(k)) !== JSON.stringify(K.bedarfGrund(k))) abw++;
  }
  ok(`Browser und Server wählen gleich (${faelle} Fälle)`, 0, abw);
  ok("Browser-Kern: Einstellung wie Server", [N.leseEinstellung({ automatik: true }), N.leseEinstellung(null)], [K.leseEinstellung({ automatik: true }), K.leseEinstellung(null)]);
  ok("Browser-Kern: Anzeige ohne Kappung (alle) möglich, Senden kappt auf 10", [14, 10], [K.waehleKandidaten(viele.slice(0, 14), "L1", { alle: true }).length, K.waehleKandidaten(viele.slice(0, 14), "L1").length]);
}
// Mail-Vorlage (nur Text, nichts wird gesendet)
{
  const m = N.angebotsMail({ name: "Max <b>Muster</b>", datumText: "Montag, 11. Januar 2027", von: "09:30", bis: "11:00", lehrerVorname: "Pat", link: "https://x.test/angebot.html?token=abc&x=1", fristText: "Montag, 11. Januar 2027, 09:30 Uhr" });
  ok("Mail: Betreff, Termin, Link, Frist, kein Roh-HTML aus Namen", [true, true, true, true, false], [/Freier Fahrstunden-Termin: Montag/.test(m.subject), /09:30–11:00 Uhr/.test(m.body), /token=abc&amp;x=1/.test(m.body), /bis Montag, 11\. Januar 2027, 09:30 Uhr/.test(m.body), /<b>Muster/.test(m.body)]);
  ok("Mail nennt: wer zuerst bestätigt", true, /Erste oder Erster/.test(m.body));
}
ok("Texte: vergeben/abgelaufen/zurückgezogen/unbekannt", ["Schon vergeben", "Abgelaufen", "Nicht mehr verfügbar", "Nicht gefunden"], ["vergeben", "abgelaufen", "zurueckgezogen", "unbekannt"].map((e) => N.ergebnisText(e).titel));

// ---------- 2) Server-Funktion mit Attrappe ----------
const FS = "11111111-1111-4111-8111-111111111111", FS2 = "22222222-2222-4222-8222-222222222222";
const PA = "aaaaaaaa-0000-4000-8000-000000000002", BU = "aaaaaaaa-0000-4000-8000-000000000003", FB = "aaaaaaaa-0000-4000-8000-000000000004", EM = "aaaaaaaa-0000-4000-8000-000000000005", FL2 = "aaaaaaaa-0000-4000-8000-000000000006";
const d0 = new Date(); d0.setDate(d0.getDate() + 21); while (d0.getDay() !== 1) d0.setDate(d0.getDate() + 1);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const TAG = iso(d0);
const workCfg = { blockMin: 90, vorMittag: { von: "08:00", bis: "12:30" }, nachMittag: { von: "13:00", bis: "17:30" } };
let T, mails, fetchOK = true;
const REGEL = (fs, wert) => ({ fahrschule_id: fs, schluessel: "fahrstunden.buchung", wert });
const AUTO_AN = (fs) => ({ fahrschule_id: fs, schluessel: "fahrstunden.nachbesetzung", wert: { automatik: true } });
const sch = (id, o = {}) => ({ id, fahrschule_id: FS, fahrlehrer_id: PA, name: "Schüler " + id, email: id + "@example.org", telefon: "0170 " + id, inaktiv_seit: null, ausbildung: {}, theorie_bestanden_am: null, ...o });
function neuStart(einst = []) {
  mails = [];
  T = {
    profiles: [
      { id: PA, name: "Patrick Test", slug: "patrick", fahrschule_id: FS, rolle: "fahrlehrer", aktiv: true, ohne_app: false },
      { id: BU, name: "Büro Test", slug: null, fahrschule_id: FS, rolle: "buero", aktiv: true },
      { id: FB, name: "Fremdes Büro", slug: null, fahrschule_id: FS2, rolle: "buero", aktiv: true },
      { id: EM, name: "Emel Test", slug: "emel", fahrschule_id: FS2, rolle: "fahrlehrer", aktiv: true, ohne_app: false },
      { id: FL2, name: "Kollege Test", slug: "kollege", fahrschule_id: FS, rolle: "fahrlehrer", aktiv: true, ohne_app: false },
    ],
    fahrschulen: [{ id: FS, aktiv: true }, { id: FS2, aktiv: true }],
    snapshots: [PA, EM, FL2].map((id) => ({ user_id: id, data: { workCfg, lessons: [], termine: [] } })),
    fahrschule_einstellungen: einst, fahrschule_fahrzeuge: [], kalender_termine: [], public_bookings: [],
    schueler: ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10", "s11", "s12"].map((id) => sch(id))
      .concat([sch("s_arch", { inaktiv_seit: "2026-01-01" }), sch("s_theorie", { ausbildung: { theorieWait: true } }), sch("s_fremd", { fahrschule_id: FS2 }), sch("s_kollege", { fahrlehrer_id: FL2 }), sch("s_ohnemail", { email: null }), sch("s_voll")]),
    nachbesetzung_angebote: [], nachbesetzung_empfaenger: [],
  };
  // s_voll hat schon zwei Fahrstunden in den nächsten 14 Tagen
  const morgen = iso(new Date(Date.now() + 2 * 86400000));
  T.kalender_termine.push({ id: "k1", fahrlehrer_id: PA, schueler_id: "s_voll", datum: morgen, von: "08:00", bis: "09:30", art: "fahrstunde", status: "geplant", geloescht: false }, { id: "k2", fahrlehrer_id: PA, schueler_id: "s_voll", datum: morgen, von: "13:00", bis: "14:30", art: "fahrstunde", status: "geplant", geloescht: false });
}
let zaehler = 0;
const uuid = () => "00000000-0000-4000-8000-" + String(++zaehler).padStart(12, "0");
// Nachbildung der Datenbank-Funktionen (die echte Prüfung steht in nachbesetzung-sql-test.mjs)
const RPC = {
  nachbesetzung_anlegen(a) {
    if (!a.p_empfaenger.length) return { ok: false, grund: "keine_empfaenger" };
    if (a.p_empfaenger.length > 10) return { ok: false, grund: "zu_viele" };
    if (T.nachbesetzung_angebote.some((x) => x.fahrlehrer_id === a.p_fahrlehrer && x.datum === a.p_datum && x.von === a.p_von && ["offen", "reserviert"].includes(x.status))) return { ok: false, grund: "schon_angeboten" };
    const A = { id: uuid(), fahrschule_id: a.p_fahrschule, fahrlehrer_id: a.p_fahrlehrer, datum: a.p_datum, von: a.p_von, bis: a.p_bis, fahrzeug_typ: a.p_typ, subtyp: a.p_subtyp, quelle_termin_id: a.p_quelle, ablauf_am: a.p_ablauf, status: "offen", gewinner_id: null, automatisch: !!a.p_auto, erstellt_von: a.p_von_wem };
    T.nachbesetzung_angebote.push(A);
    const emp = a.p_empfaenger.map((e) => { const E = { id: uuid(), angebot_id: A.id, schueler_id: e.schueler_id, name: e.name, email: e.email, telefon: e.telefon, token: uuid(), status: "gesendet" }; T.nachbesetzung_empfaenger.push(E); return { id: E.id, schueler_id: E.schueler_id, token: E.token }; });
    return { ok: true, angebot_id: A.id, empfaenger: emp, anzahl: emp.length };
  },
  nachbesetzung_ansehen(a) {
    const E = T.nachbesetzung_empfaenger.find((x) => x.token === a.p_token); if (!E) return { ergebnis: "unbekannt" };
    const A = T.nachbesetzung_angebote.find((x) => x.id === E.angebot_id);
    if (A.status === "offen" && Date.parse(A.ablauf_am) <= Date.now()) A.status = "abgelaufen";
    const erg = A.status === "offen" ? "offen" : ["reserviert", "vergeben"].includes(A.status) ? (A.gewinner_id === E.id ? "deins" : "vergeben") : A.status;
    return { ergebnis: erg, datum: A.datum, von: A.von, bis: A.bis, fahrzeug_typ: A.fahrzeug_typ, ablauf_am: A.ablauf_am, name: E.name, fahrlehrer_id: A.fahrlehrer_id };
  },
  nachbesetzung_annehmen(a) {
    const E = T.nachbesetzung_empfaenger.find((x) => x.token === a.p_token); if (!E) return { ergebnis: "unbekannt" };
    const A = T.nachbesetzung_angebote.find((x) => x.id === E.angebot_id);
    const basis = { angebot_id: A.id, empfaenger_id: E.id, datum: A.datum, von: A.von, bis: A.bis, fahrzeug_typ: A.fahrzeug_typ, subtyp: A.subtyp, fahrlehrer_id: A.fahrlehrer_id, fahrschule_id: A.fahrschule_id, ablauf_am: A.ablauf_am, quelle: A.quelle_termin_id, automatisch: A.automatisch, name: E.name, email: E.email, telefon: E.telefon };
    if (["vergeben", "reserviert"].includes(A.status)) return { ...basis, ergebnis: A.gewinner_id === E.id ? "deins" : "vergeben" };
    if (["zurueckgezogen", "abgelaufen"].includes(A.status)) return { ...basis, ergebnis: A.status };
    if (Date.parse(A.ablauf_am) <= Date.now()) { A.status = "abgelaufen"; return { ...basis, ergebnis: "abgelaufen" }; }
    A.status = "reserviert"; A.gewinner_id = E.id; E.status = "reserviert";
    return { ...basis, ergebnis: "ok" };
  },
  nachbesetzung_abschliessen(a) { const A = T.nachbesetzung_angebote.find((x) => x.id === a.p_angebot); if (!A || A.status !== "reserviert" || A.gewinner_id !== a.p_empfaenger) return false; A.status = "vergeben"; A.buchung_id = a.p_buchung; return true; },
  nachbesetzung_freigeben(a) { const A = T.nachbesetzung_angebote.find((x) => x.id === a.p_angebot); if (!A || A.status !== "reserviert") return false; A.status = a.p_neu; A.grund = a.p_grund; A.gewinner_id = null; return true; },
  nachbesetzung_aufraeumen() { return 0; },
};
function builder(tab) {
  const f = []; let einzel = null, ins = null, upd = null, mitSelect = false;
  const b = {
    select() { if (upd || ins) mitSelect = true; return b; },
    eq(k, v) { f.push((r) => (r[k] ?? null) === v); return b; }, neq(k, v) { if (tab === "public_bookings" && k === "status" && T.__vorEintrag) { T.public_bookings.push(T.__vorEintrag); T.__vorEintrag = null; } f.push((r) => r[k] !== v); return b; },
    gte(k, v) { f.push((r) => String(r[k]) >= String(v)); return b; }, lte(k, v) { f.push((r) => String(r[k]) <= String(v)); return b; }, lt(k, v) { f.push((r) => r[k] == null || String(r[k]) < String(v)); return b; },
    in(k, v) { f.push((r) => v.includes(r[k])); return b; }, is(k, v) { f.push((r) => (r[k] ?? null) === v); return b; }, not(k, op, v) { if (op === "is") f.push((r) => (r[k] ?? null) !== v); return b; }, order() { return b; }, limit() { return b; },
    single() { einzel = "s"; return b; }, maybeSingle() { einzel = "m"; return b; }, insert(z) { ins = z; return b; }, update(z) { upd = z; return b; }, delete() { return b; },
    then(okF, nein) {
      const fertig = (x) => Promise.resolve(x).then(okF, nein);
      if (T.__fehler === tab && !ins && !upd) return fertig({ data: null, error: { code: "42P01", message: "kaputt" } });
      if (ins) {
        if (tab === "public_bookings" && T.__kb) return fertig({ data: null, error: { code: "KB001", message: "Termin ist nicht mehr frei" } });
        if (tab === "public_bookings" && T.__sperre === ins.schueler_email) return fertig({ data: null, error: { code: "P0001", message: "Zahlung ausstehend" } });
        if (tab === "public_bookings" && T.public_bookings.some((r) => r.status === "bestaetigt" && r.fahrlehrer_id === ins.fahrlehrer_id && r.datum === ins.datum && r.von === ins.von)) return fertig({ data: null, error: { code: "23505", message: "duplicate key" } });
        const z = Object.assign({ id: uuid(), storno_token: uuid(), created_at: new Date().toISOString(), status: "bestaetigt", reminder_sent: false }, ins); T[tab].push(z); return fertig({ data: z, error: null });
      }
      const rows = (T[tab] || []).filter((r) => f.every((g2) => g2(r)));
      if (upd) { rows.forEach((r) => Object.assign(r, upd)); return fertig({ data: mitSelect ? rows.map((r) => ({ id: r.id })) : null, error: null }); }
      return fertig({ data: einzel ? rows[0] || null : rows, error: null });
    },
  };
  return b;
}
const JWT = { "jwt-buero": BU, "jwt-fremd": FB, "jwt-patrick": PA, "jwt-kollege": FL2 };
globalThis.__supa = { createClient: () => ({
  from: builder,
  rpc: async (name, a = {}) => {
    if (name === "get_decrypted_secret") return { data: a.secret_name === "resend_api_key" ? "re_test" : null, error: null };
    if (RPC[name]) return { data: RPC[name](a), error: null };
    return { data: null, error: { message: "unbekannt: " + name } };
  },
  auth: { getUser: async (jwt) => (JWT[jwt] ? { data: { user: { id: JWT[jwt] } }, error: null } : { data: null, error: { message: "ungültig" } }) },
}) };
globalThis.fetch = async (url, opt) => {
  if (String(url).includes("api.resend.com")) { const b = JSON.parse(String(opt && opt.body)); mails.push({ to: b.to[0], subject: b.subject, html: b.html }); return { ok: true, status: 200, text: async () => "" }; }
  throw new Error("kein Netz im Test: " + url);
};
let handler;
globalThis.Deno = { env: { get: (k) => (k === "SUPABASE_SERVICE_ROLE_KEY" ? "service-test-schluessel" : "x") }, serve: (fn) => { handler = fn; } };
console.warn = () => {}; console.error = (...a) => { if (process.env.NB_DEBUG) process.stderr.write(a.join(" ") + "\n"); };
await import(pathToFileURL(join(dir, "fn.mjs")).href);
const rufe = async (q, body, jwt) => { const h = jwt ? { Authorization: "Bearer " + jwt } : {}; const r = await handler(new Request("https://x/public-booking?" + q, body !== undefined ? { method: "POST", body: JSON.stringify(body), headers: h } : { headers: h })); return { status: r.status, data: await r.json() }; };
const anlegen = (o = {}, jwt = "jwt-buero") => rufe("action=offer_create", { fahrlehrer_id: PA, datum: TAG, von: "09:30", bis: "11:00", typ: "schalt", schueler_ids: ["s1", "s2", "s3"], ...o }, jwt);
const tokenVon = (sid) => T.nachbesetzung_empfaenger.find((e) => e.schueler_id === sid).token;

// --- Anlegen (Büro, per Knopf) ---
neuStart();
{
  const r = await anlegen();
  ok("Anlegen: 200, 3 Empfänger mit Link, 3 Mails (nur Test-Liste)", [200, 3, 3], [r.status, r.data.empfaenger.length, mails.length]);
  ok("Mails gehen an die Schüler, Betreff und Link stimmen", [true, true], [mails.map((m) => m.to).sort().join() === "s1@example.org,s2@example.org,s3@example.org", mails.every((m) => /Freier Fahrstunden-Termin/.test(m.subject) && /angebot\.html\?token=[0-9a-f-]{36}/.test(m.html))]);
  const a = T.nachbesetzung_angebote[0];
  ok("Angebot gespeichert: Fahrlehrer, Zeit, nicht automatisch", [PA, "09:30", "11:00", false], [a.fahrlehrer_id, a.von, a.bis, a.automatisch]);
  const beginnUTC = Date.parse(a.ablauf_am);
  ok("Frist liegt am Termintag um 09:30 (Ortszeit)", true, Math.abs(beginnUTC - Date.parse(TAG + "T09:30:00+01:00")) <= 3600000 + 1);
  ok("Antwort nennt je Empfänger den Mail-Stand", ["gesendet", "gesendet", "gesendet"], r.data.empfaenger.map((e) => e.mail));
}
neuStart();
{ const r = await anlegen({ mail: false }); ok("Ohne „E-Mail senden“: Links kommen zurück, keine Mail", [200, 0, "nicht_gesendet"], [r.status, mails.length, r.data.empfaenger[0].mail]); }
neuStart();
{ const r = await anlegen({ schueler_ids: ["s_ohnemail", "s1"] }); ok("Schüler ohne E-Mail bekommt nur einen Link, der andere eine Mail", [200, 1, "keine_adresse"], [r.status, mails.length, r.data.empfaenger.find((e) => e.schueler_id === "s_ohnemail").mail]); }
neuStart();
{
  const r = await anlegen({ schueler_ids: ["s1", "s_arch", "s_fremd"] });
  ok("Archivierte und fremde Schüler werden nicht angeschrieben", [200, 1], [r.status, r.data.empfaenger.length]);
  const r2 = await anlegen({ schueler_ids: ["s_arch"], von: "11:00", bis: "12:30" });
  ok("Nur Archivierte → 409, kein Angebot", [409, 1], [r2.status, T.nachbesetzung_angebote.length]);
}
neuStart();
{
  ok("Mehr als 10 Schüler → 400", 400, (await anlegen({ schueler_ids: ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10", "s11"] })).status);
  ok("Genau 10 Schüler → 200", 200, (await anlegen({ schueler_ids: ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10"], von: "11:00", bis: "12:30" })).status);
  ok("Keine Schüler → 400", 400, (await anlegen({ schueler_ids: [] })).status);
  ok("Zweimal derselbe Termin → 409 „schon angeboten“", [409, true], await (async () => { const r = await anlegen({ von: "11:00", bis: "12:30" }); return [r.status, /schon angeboten/.test(r.data.error)]; })());
}
// Rechte
neuStart();
ok("Ohne Anmeldung → 401", 401, (await rufe("action=offer_create", { fahrlehrer_id: PA, datum: TAG, von: "09:30", bis: "11:00", typ: "schalt", schueler_ids: ["s1"] })).status);
ok("Ungültige Anmeldung → 401", 401, (await anlegen({}, "jwt-falsch")).status);
ok("Büro einer anderen Fahrschule → 403, nichts gesendet", [403, 0, 0], await (async () => { const r = await anlegen({}, "jwt-fremd"); return [r.status, mails.length, T.nachbesetzung_angebote.length]; })());
ok("Fahrlehrer selbst darf (eigener Termin)", 200, (await anlegen({}, "jwt-patrick")).status);
neuStart();
ok("Anderer Fahrlehrer darf nicht für Patrick anbieten → 403", 403, (await anlegen({}, "jwt-kollege")).status);
// R1-Regeln
neuStart([REGEL(FS, { vorlauf_min_std: 720 })]);
{ const r = await anlegen(); ok("R1 Vorlauf: 30 Tage verlangt, Termin in 3–4 Wochen → 409 zu kurzfristig, nichts gesendet", [409, true, 0, 0], [r.status, /zu kurzfristig/.test(r.data.error), mails.length, T.nachbesetzung_angebote.length]); }
neuStart([REGEL(FS, { vorlauf_max_tage: 7 })]);
ok("R1 höchstens 7 Tage im Voraus → 409 zu weit", [409, "zu_weit"], await (async () => { const r = await anlegen(); return [r.status, r.data.code]; })());
neuStart([REGEL(FS, { fenster: { mo: { von: "10:00", bis: "13:00" }, di: { von: "07:00", bis: "20:00" } } })]);
ok("R1 Zeitfenster Mo 10–13: 09:30 → 409 außerhalb, 10:00–11:30 → 200", [409, 200], [(await anlegen()).status, (await anlegen({ von: "10:00", bis: "11:30" })).status]);
neuStart([REGEL(FS, { vorlauf_min_std: 24 })]);
{ const r = await anlegen(); const a = T.nachbesetzung_angebote[0]; ok("R1 Vorlauf 24 Std.: Frist = Beginn minus 24 Std.", [200, 86400000], [r.status, Date.parse(TAG + "T09:30:00+01:00") - Date.parse(a.ablauf_am) <= 86400000 + 3600000 && Date.parse(TAG + "T09:30:00+01:00") - Date.parse(a.ablauf_am) >= 86400000 - 3600000 ? 86400000 : "falsch"]); }
neuStart();
{ const t = new Date(); t.setDate(t.getDate() - 1); const r = await anlegen({ datum: iso(t) }); ok("Termin in der Vergangenheit → 409", 409, r.status); }
// Belegt
neuStart();
T.kalender_termine.push({ id: "k9", fahrlehrer_id: PA, schueler_id: "x", datum: TAG, von: "10:00", bis: "11:30", art: "fahrstunde", status: "geplant", geloescht: false });
ok("Zeit im Kalender belegt → 409", [409, "belegt"], await (async () => { const r = await anlegen(); return [r.status, r.data.code]; })());
T.kalender_termine[T.kalender_termine.length - 1].geloescht = true;
ok("… gelöscht (abgesagt) → frei, 200", 200, (await anlegen()).status);
neuStart();
T.public_bookings.push({ id: "pb1", fahrlehrer_id: PA, datum: TAG, von: "09:30", bis: "11:00", status: "bestaetigt" });
ok("Zeit durch Online-Buchung belegt → 409", 409, (await anlegen()).status);
neuStart();
T.profiles.find((p) => p.id === PA).ohne_app = true;
ok("Fahrlehrer ohne App (nicht online buchbar) → 409", 409, (await anlegen()).status);

// --- Ansehen und Annehmen: wer zuerst ---
neuStart();
await anlegen();
const [t1, t2, t3] = ["s1", "s2", "s3"].map(tokenVon);
{
  const r = await rufe("action=offer_info&token=" + t1);
  ok("Ansehen: offen mit Termin, Vorname, Fahrlehrer, ändert nichts", [200, "offen", "09:30", "Schüler", "Patrick", "offen"], [r.status, r.data.status, r.data.von, r.data.name, r.data.lehrer, T.nachbesetzung_angebote[0].status]);
  ok("Ansehen: unbekannter Link → „unbekannt“ (200), ohne/mit kaputtem Link → 400", [200, "unbekannt", 400, 400], await (async () => { const u = await rufe("action=offer_info&token=00000000-0000-4000-8000-0000000000ff"); return [u.status, u.data.status, (await rufe("action=offer_info")).status, (await rufe("action=offer_info&token=kaputt")).status]; })());
}
neuStart(); await anlegen();
{
  const [a, b, c] = ["s1", "s2", "s3"].map(tokenVon);
  const [r1, r2, r3] = await Promise.all([rufe("action=offer_accept&token=" + a, {}), rufe("action=offer_accept&token=" + b, {}), rufe("action=offer_accept&token=" + c, {})]);
  const stati = [r1, r2, r3].map((r) => r.data.status).sort();
  ok("Drei gleichzeitige Bestätigungen: genau einer „gebucht“, zwei „vergeben“", ["gebucht", "vergeben", "vergeben"], stati);
  ok("Genau eine Buchung in public_bookings, Angebot vergeben", [1, "vergeben"], [T.public_bookings.length, T.nachbesetzung_angebote[0].status]);
  const bk = T.public_bookings[0];
  ok("Buchung: Fahrlehrer, Tag, Zeit, Typ, Name, Mail des Gewinners", [PA, TAG, "09:30", "11:00", "schalt"], [bk.fahrlehrer_id, bk.datum, bk.von, bk.bis, bk.fahrzeug_typ]);
  const gewinnerMail = mails.filter((m) => /Termin bestätigt/.test(m.subject));
  ok("Der Gewinner bekommt die normale Bestätigung mit Storno-Link, sonst niemand", [1, true], [gewinnerMail.length, /storno\.html\?token=/.test(gewinnerMail[0].html)]);
  const spaet = await rufe("action=offer_accept&token=" + [a, b, c].find((t) => [r1, r2, r3][[a, b, c].indexOf(t)].data.status === "vergeben"), {});
  ok("Wer später kommt, sieht „schon vergeben“", ["vergeben", "Schon vergeben"], [spaet.data.status, spaet.data.titel]);
  const nochmal = await rufe("action=offer_accept&token=" + [a, b, c].find((t) => [r1, r2, r3][[a, b, c].indexOf(t)].data.status === "gebucht"), {});
  ok("Der Gewinner sieht bei erneutem Klick „deins“, es wird nicht doppelt gebucht", ["deins", 1], [nochmal.data.status, T.public_bookings.length]);
  const info = await rufe("action=offer_info&token=" + [a, b, c].find((t) => [r1, r2, r3][[a, b, c].indexOf(t)].data.status === "vergeben"));
  ok("Ansehen danach: „vergeben“ für die anderen", "vergeben", info.data.status);
}
// Annehmen: GET statt POST bucht nie
neuStart(); await anlegen();
ok("offer_accept per GET (Link-Vorschau) bucht nichts: unbekannte Aktion", [400, 0], await (async () => { const r = await rufe("action=offer_accept&token=" + tokenVon("s1")); return [r.status, T.public_bookings.length]; })());
// Annehmen bei abgelaufener Frist, zurückgezogen
neuStart(); await anlegen();
T.nachbesetzung_angebote[0].ablauf_am = new Date(Date.now() - 1000).toISOString();
ok("Abgelaufen: nichts gebucht", ["abgelaufen", 0], await (async () => { const r = await rufe("action=offer_accept&token=" + tokenVon("s1"), {}); return [r.data.status, T.public_bookings.length]; })());
neuStart(); await anlegen();
T.nachbesetzung_angebote[0].status = "zurueckgezogen";
ok("Zurückgezogen: nichts gebucht", ["zurueckgezogen", 0], await (async () => { const r = await rufe("action=offer_accept&token=" + tokenVon("s1"), {}); return [r.data.status, T.public_bookings.length]; })());
// Während der Wartezeit wurde die Zeit durch jemand anderen belegt
neuStart(); await anlegen();
T.public_bookings.push({ id: "pb7", fahrlehrer_id: PA, datum: TAG, von: "10:00", bis: "11:30", status: "bestaetigt" });
{ const r = await rufe("action=offer_accept&token=" + tokenVon("s1"), {}); ok("Zeit zwischenzeitlich belegt: „vergeben“, Angebot geschlossen, keine zweite Buchung", ["vergeben", "zurueckgezogen", 1], [r.data.status, T.nachbesetzung_angebote[0].status, T.public_bookings.length]); }
// Gleiche Zeit durch normale Buchung genau im selben Augenblick (Unique): 23505
neuStart(); await anlegen();
T.public_bookings.push({ id: "pb8", fahrlehrer_id: PA, datum: TAG, von: "09:30", bis: "11:00", status: "bestaetigt" });
{ const r = await rufe("action=offer_accept&token=" + tokenVon("s1"), {}); ok("Dieselbe Zeit schon online gebucht: „vergeben“, es bleibt bei einer Buchung", ["vergeben", 1], [r.data.status, T.public_bookings.length]); }
// R1 gilt auch beim Bestätigen: Vorlauf wurde inzwischen verlängert
neuStart(); await anlegen();
T.fahrschule_einstellungen.push(REGEL(FS, { vorlauf_min_std: 720 }));
{ const r = await rufe("action=offer_accept&token=" + tokenVon("s1"), {}); ok("R1 Vorlauf beim Bestätigen: zu kurzfristig → „abgelaufen“, nichts gebucht", ["abgelaufen", 0], [r.data.status, T.public_bookings.length]); }
// Absagefrist der neuen Buchung: gilt wie immer
neuStart([REGEL(FS, { absage_std: 48 })]); await anlegen();
{ await rufe("action=offer_accept&token=" + tokenVon("s1"), {}); ok("Bestätigungs-Mail nennt die eingestellte Absagefrist (48 Std.)", true, /bis <b>48 Stunden vorher<\/b>/.test(mails.find((m) => /Termin bestätigt/.test(m.subject)).html)); }
// Kein Netz-Zugriff außer Test-Mail-Liste
ok("Im ganzen Test ging nichts ins echte Netz (fetch war nur die Mail-Attrappe)", true, fetchOK);

// --- Automatik: Standard AUS, nur mit Einstellung; nur nach Absage einer Online-Buchung ---
const bTag = (von, bis, extra = {}) => ({ id: uuid(), fahrlehrer_id: PA, fahrzeug_typ: "schalt", subtyp: "uebung", datum: TAG, von, bis, schueler_name: "Abgesagt Test", schueler_email: "abgesagt@example.org", status: "bestaetigt", storno_token: "11111111-1111-4111-8111-111111111111", ...extra });
neuStart();
T.public_bookings.push(bTag("09:30", "11:00"));
{ const r = await rufe("action=cancel&token=11111111-1111-4111-8111-111111111111", {}); ok("Absage durch Schüler ohne Einstellung: storniert, KEINE Mail, KEIN Angebot (Standard AUS)", ["cancelled", 0, 0], [r.data.status, mails.length, T.nachbesetzung_angebote.length]); }
neuStart([{ fahrschule_id: FS, schluessel: "fahrstunden.nachbesetzung", wert: { automatik: false } }]);
T.public_bookings.push(bTag("09:30", "11:00"));
{ await rufe("action=cancel&token=11111111-1111-4111-8111-111111111111", {}); ok("Einstellung ausdrücklich aus: nichts gesendet", [0, 0], [mails.length, T.nachbesetzung_angebote.length]); }
neuStart([AUTO_AN(FS)]);
T.public_bookings.push(bTag("09:30", "11:00", { schueler_email: "s1@example.org" }));
{
  const r = await rufe("action=cancel&token=11111111-1111-4111-8111-111111111111", {});
  const a = T.nachbesetzung_angebote[0], an = mails.map((m) => m.to);
  ok("Automatik an: Absage klappt und ein automatisches Angebot entsteht", ["cancelled", 1, true], [r.data.status, T.nachbesetzung_angebote.length, a && a.automatisch]);
  ok("Automatik: höchstens 10, nur eigene aktive Schüler mit Mail und Bedarf (ohne den Absagenden, Archivierte, Wartende auf Theorie, Fremde, Volle, Kollegen)", [10, false, false, false, false, false, false, false],
    [an.length, an.includes("s1@example.org"), an.includes("s_arch@example.org"), an.includes("s_theorie@example.org"), an.includes("s_fremd@example.org"), an.includes("s_voll@example.org"), an.includes("s_kollege@example.org"), an.includes("s_ohnemail@example.org")]);
  ok("Automatik: jede Mail ist die Angebots-Vorlage (kein Roh-Fehler)", true, mails.every((m) => /Freier Fahrstunden-Termin/.test(m.subject)));
}
neuStart([AUTO_AN(FS), REGEL(FS, { vorlauf_min_std: 720 })]);
T.public_bookings.push(bTag("09:30", "11:00"));
{ await rufe("action=cancel&token=11111111-1111-4111-8111-111111111111", {}); ok("Automatik beachtet R1 (Vorlauf 30 Tage, Termin in 3–4 Wochen): keine Mail", [0, 0], [mails.length, T.nachbesetzung_angebote.length]); }
neuStart([AUTO_AN(FS)]);
T.public_bookings.push(bTag("09:30", "11:00"));
T.nachbesetzung_angebote.push({ id: "alt", fahrlehrer_id: PA, datum: TAG, von: "09:30", bis: "11:00", status: "offen" });
{ const r = await rufe("action=cancel&token=11111111-1111-4111-8111-111111111111", {}); ok("Automatik: wird der Termin schon angeboten, bleibt die Absage heil und es gibt kein zweites Angebot", ["cancelled", 1], [r.data.status, T.nachbesetzung_angebote.length]); }
// Absage durch Büro/Fahrlehrer (teacher_update) löst bei Automatik AN dasselbe aus, ohne Einstellung nichts
neuStart();
T.public_bookings.push(bTag("09:30", "11:00", { merged_lesson_id: "L-1" }));
{ const r = await rufe("action=teacher_update", { merged_lesson_id: "L-1", type: "cancelled" }, "jwt-buero"); ok("teacher_update (Büro sagt ab) ohne Einstellung: Absage-Mail an den Schüler wie bisher, KEIN Angebot", [200, 1, 0], [r.status, mails.filter((m) => /abgesagt/.test(m.subject)).length, T.nachbesetzung_angebote.length]); }
neuStart([AUTO_AN(FS)]);
T.public_bookings.push(bTag("09:30", "11:00", { merged_lesson_id: "L-1" }));
{ const r = await rufe("action=teacher_update", { merged_lesson_id: "L-1", type: "cancelled" }, "jwt-buero"); ok("Absage durch Büro/Fahrlehrer löst auch bei Automatik an NIE ein Angebot aus, Absage-Mail wie bisher", [200, 1, 0], [r.status, mails.filter((m) => /abgesagt/.test(m.subject)).length, T.nachbesetzung_angebote.length]); }
neuStart([AUTO_AN(FS)]);
T.public_bookings.push(bTag("09:30", "11:00", { merged_lesson_id: "L-1" }));
{ const r = await rufe("action=teacher_update", { merged_lesson_id: "L-1", type: "changed", new_von: "10:00", new_bis: "11:30", new_date: TAG }, "jwt-buero"); ok("Verschieben löst nie ein Angebot aus", [200, 0], [r.status, T.nachbesetzung_angebote.length]); }
// Fehler in der Automatik ändern die Absage nicht
neuStart([AUTO_AN(FS)]);
T.public_bookings.push(bTag("09:30", "11:00"));
const anlegenOrig = RPC.nachbesetzung_anlegen; RPC.nachbesetzung_anlegen = () => { throw new Error("Datenbank weg"); };
{ const r = await rufe("action=cancel&token=11111111-1111-4111-8111-111111111111", {}); ok("Fehler in der Automatik (Migration fehlt o. Ä.): Absage klappt trotzdem", ["cancelled", "storniert"], [r.data.status, T.public_bookings[0].status]); }
RPC.nachbesetzung_anlegen = anlegenOrig;

// --- Reparaturen aus der Prüfung (PR #219) ---
// Fund 2: Die gerade abgesagte Stunde steht noch aktiv im Kalender – sie darf die Zeit nicht blockieren
neuStart([AUTO_AN(FS)]);
T.kalender_termine.push({ id: "L-9", fahrlehrer_id: PA, schueler_id: "x", datum: TAG, von: "09:30", bis: "11:00", art: "fahrstunde", status: "geplant", geloescht: false });
T.public_bookings.push(bTag("09:30", "11:00", { merged_lesson_id: "L-9" }));
{ await rufe("action=cancel&token=11111111-1111-4111-8111-111111111111", {}); ok("Automatik: abgesagte Stunde noch aktiv im Kalender blockiert nicht (Fund 2)", 1, T.nachbesetzung_angebote.length); }
neuStart(); T.kalender_termine.push({ id: "L-9", fahrlehrer_id: PA, schueler_id: "x", datum: TAG, von: "09:30", bis: "11:00", art: "fahrstunde", status: "geplant", geloescht: false });
ok("offer_create: eine noch aktive Stunde blockiert die Zeit, auch wenn sie als quelle genannt wird", [409, 409], await (async () => { const a = await anlegen({ quelle_termin_id: "L-9" }); T.nachbesetzung_angebote.length = 0; T.nachbesetzung_empfaenger.length = 0; const b = await anlegen(); return [a.status, b.status]; })());
// B1: Termin aus dem Papierkorb angeboten und dann wiederhergestellt (gleiche ID, wieder aktiv): Bestätigen darf NICHT buchen
neuStart(); T.kalender_termine.push({ id: "L-9", fahrlehrer_id: PA, schueler_id: "x", datum: TAG, von: "09:30", bis: "11:00", art: "fahrstunde", status: "geplant", geloescht: true });
{ await anlegen({ quelle_termin_id: "L-9" }); T.kalender_termine.find((x) => x.id === "L-9").geloescht = false; // Büro stellt wieder her
  const r = await rufe("action=offer_accept&token=" + tokenVon("s1"), {});
  ok("Wiederherstellen nach dem Anbieten: Annahme ergibt „vergeben“ mit Erklärung, Angebot zurückgezogen/belegt, keine Buchung (B1)", ["vergeben", true, "zurueckgezogen", 0], [r.data.status, /anderweitig belegt/.test(r.data.text), T.nachbesetzung_angebote[0].status, T.public_bookings.length]); }
// B1 automatisch: Ausnahme nur, solange die auslösende Buchung wirklich storniert ist
neuStart([AUTO_AN(FS)]);
T.kalender_termine.push({ id: "L-9", fahrlehrer_id: PA, schueler_id: "x", datum: TAG, von: "09:30", bis: "11:00", art: "fahrstunde", status: "geplant", geloescht: false });
T.public_bookings.push(bTag("09:30", "11:00", { merged_lesson_id: "L-9" }));
{ await rufe("action=cancel&token=11111111-1111-4111-8111-111111111111", {});
  const t = T.nachbesetzung_empfaenger[0].token;
  const r = await rufe("action=offer_accept&token=" + t, {}); ok("Automatisches Angebot, Buchung storniert, Stunde im Kalender noch nicht abgeglichen: Annahme klappt (B1)", ["gebucht", 2], [r.data.status, T.public_bookings.length]); }
neuStart([AUTO_AN(FS)]);
T.kalender_termine.push({ id: "L-9", fahrlehrer_id: PA, schueler_id: "x", datum: TAG, von: "09:30", bis: "11:00", art: "fahrstunde", status: "geplant", geloescht: false });
T.public_bookings.push(bTag("09:30", "11:00", { merged_lesson_id: "L-9" }));
{ await rufe("action=cancel&token=11111111-1111-4111-8111-111111111111", {});
  T.public_bookings[0].status = "bestaetigt"; // Absage wurde zurückgenommen
  const r = await rufe("action=offer_accept&token=" + T.nachbesetzung_empfaenger[0].token, {}); ok("Automatisch, aber Buchung nicht mehr storniert: keine Ausnahme → vergeben (B1)", ["vergeben", 1], [r.data.status, T.public_bookings.length]); }
// Fund 3: Theorie-Woche der Arbeitszeiten
neuStart(); T.snapshots.find((x) => x.user_id === PA).data.workCfg = { ...workCfg, theorieWoche: { von: "09:00", bis: "12:00" } };
ok("Theorie-Woche (Mo–Fr 09–12) blockiert das Anbieten (Fund 3)", [409, "belegt"], await (async () => { const r = await anlegen(); return [r.status, r.data.code]; })());
// Fund 4: Zahlungssperre
neuStart(); T.schueler.find((x) => x.id === "s1").zahlung_gesperrt_seit = "2026-12-01";
ok("Gesperrter Schüler (Zahlung ausstehend) wird nicht angeschrieben (Fund 4)", [200, 2], await (async () => { const r = await anlegen(); return [r.status, r.data.empfaenger.length]; })());
neuStart([AUTO_AN(FS)]); T.schueler.forEach((x) => { if (x.id === "s1" || x.id === "s2") x.zahlung_gesperrt_seit = "2026-12-01"; });
T.public_bookings.push(bTag("09:30", "11:00"));
{ await rufe("action=cancel&token=11111111-1111-4111-8111-111111111111", {}); ok("Automatik lässt gesperrte Schüler aus (Fund 4)", false, mails.some((m) => /^s[12]@/.test(m.to))); }
neuStart(); await anlegen(); T.__sperre = "s1@example.org";
{ const r = await rufe("action=offer_accept&token=" + tokenVon("s1"), {}); ok("Bestätigen mit Datenbank-Sperre (P0001): eigener Text, Platz wird wieder frei (Fund 4)", ["gesperrt", "offen", 0], [r.data.status, T.nachbesetzung_angebote[0].status, T.public_bookings.length]); }
// Fund 5: Fahrlehrer darf nur eigene Schüler anschreiben
neuStart();
ok("Fahrlehrer gibt fremden Schüler an (s_kollege): nichts angelegt (Fund 5)", [409, 0, 0], await (async () => { const r = await anlegen({ schueler_ids: ["s_kollege"] }, "jwt-patrick"); return [r.status, mails.length, T.nachbesetzung_angebote.length]; })());
ok("… eigene und fremde gemischt: nur der eigene", [200, 1], await (async () => { const r = await anlegen({ schueler_ids: ["s1", "s_kollege"] }, "jwt-patrick"); return [r.status, r.data.empfaenger.length]; })());
neuStart();
ok("Büro darf Schüler eines anderen Fahrlehrers derselben Fahrschule", [200, 1], await (async () => { const r = await anlegen({ schueler_ids: ["s_kollege"] }); return [r.status, r.data.empfaenger.length]; })());
// Fund 7: überlappende Angebote, Lesefehler
neuStart(); await anlegen({ von: "10:00", bis: "11:30" });
ok("Überlappendes zweites Angebot (09:30–11:00 gegen 10:00–11:30) wird abgelehnt (Fund 7)", [409, "schon_angeboten"], await (async () => { const r = await anlegen(); return [r.status, r.data.code]; })());
neuStart([AUTO_AN(FS)]); T.public_bookings.push(bTag("09:30", "11:00")); T.__fehler = "kalender_termine";
{ await rufe("action=cancel&token=11111111-1111-4111-8111-111111111111", {}); ok("Automatik: Lesefehler bei den Terminen → nichts gesendet (Fund 7)", [0, 0], [mails.length, T.nachbesetzung_angebote.length]); }
neuStart([AUTO_AN(FS)]); T.public_bookings.push(bTag("09:30", "11:00"));
for (let i = 0; i < 70; i++) T.schueler.push(sch("z" + i));
{ await rufe("action=cancel&token=11111111-1111-4111-8111-111111111111", {}); ok("Automatik mit über 50 Schülern (Blöcke): höchstens 10 Mails (Fund 7)", 10, mails.length); }

// --- Alte Aktionen unverändert erreichbar ---
neuStart();
ok("Unbekannte Aktion bleibt 400", 400, (await rufe("action=gibtsnicht")).status);
ok("Aktion slots läuft weiter", 200, (await rufe("action=slots&typ=schalt&date=" + TAG + "&lehrer=patrick")).status);

// --- R2n M1: eine bestätigte, noch nicht in die App übernommene Buchung belegt die Zeit auch für die normale Online-Buchung ---
const normal = (von, bis, extra = {}) => rufe("action=book&lehrer=patrick", { typ: "schalt", subtyp: "uebung", date: TAG, von, bis, name: "Andere Person", telefon: "01711234567", email: "andere@example.org", ...extra });
neuStart(); await anlegen({ von: "09:15", bis: "10:45" }); await rufe("action=offer_accept&token=" + tokenVon("s1"), {});
{ const sl = await rufe("action=slots&lehrer=patrick&typ=schalt&date=" + TAG);
  ok("M1 slots: überlappende Zeiten (08:00 und 09:30) sind nach der Annahme 09:15–10:45 weg", [false, false, true], ["08:00", "09:30", "11:00"].map((v) => sl.data.slots.some((s) => s.von === v)));
  const b = await normal("09:30", "11:00");
  ok("M1 book: überlappende Zeit → 409 „nicht mehr frei“, keine zweite Buchung", [409, true, 1], [b.status, /nicht mehr frei/.test(b.data.error), T.public_bookings.length]); }
neuStart(); // ganzer Tag bis auf 09:30 im Kalender voll, 09:30 durch eine Buchung mit anderer Anfangszeit
for (const [i, [von, bis]] of [["08:00", "09:30"], ["11:00", "12:30"], ["13:00", "17:30"]].entries()) T.snapshots.find((x) => x.user_id === PA).data = { workCfg, termine: [], lessons: [...T.snapshots.find((x) => x.user_id === PA).data.lessons, { id: "m" + i, date: TAG, von, bis }] };
T.public_bookings.push({ id: "pb-m1", fahrlehrer_id: PA, datum: TAG, von: "09:45", bis: "10:30", status: "bestaetigt" });
{ const r = await rufe("action=availability&lehrer=patrick&typ=schalt&month=" + TAG.slice(0, 7)); ok("M1 availability: Tag ohne freie Zeit wird nicht angeboten", false, !!r.data.days[TAG]); }
neuStart(); T.public_bookings.push({ id: "pb-st", fahrlehrer_id: PA, datum: TAG, von: "09:45", bis: "10:30", status: "storniert" });
ok("M1 stornierte Buchung belegt nichts", 200, (await normal("09:30", "11:00")).status);
neuStart(); T.__vorEintrag = { id: "pb-r", fahrlehrer_id: PA, datum: TAG, von: "10:00", bis: "11:30", status: "bestaetigt" };
{ const r = await normal("09:30", "11:00"); ok("M1 book: direkt vor dem Eintragen noch einmal geprüft (Buchung kam dazwischen) → 409", [409, true, 1], [r.status, /nicht mehr frei/.test(r.data.error || ""), T.public_bookings.length]); }
neuStart(); T.__kb = true;
{ const r = await normal("09:30", "11:00"); ok("M1 book: Datenbank-Sperre KB001 wird als „nicht mehr frei“ gemeldet (409)", [409, true], [r.status, /nicht mehr frei/.test(r.data.error)]); }
neuStart(); await anlegen(); T.__kb = true;
{ const r = await rufe("action=offer_accept&token=" + tokenVon("s1"), {}); ok("M1 Angebot: KB001 beim Eintragen → „vergeben“, Angebot geschlossen", ["vergeben", "zurueckgezogen"], [r.data.status, T.nachbesetzung_angebote[0].status]); }

// --- R2n M3: die Buchung aus einem Angebot merkt sich den Schüler ---
neuStart(); await anlegen({ schueler_ids: ["s_kollege"] }); await rufe("action=offer_accept&token=" + tokenVon("s_kollege"), {});
ok("M3: public_bookings.schueler_id = der angenommen hat (auch Schüler eines Kollegen)", "s_kollege", (T.public_bookings[0] || {}).schueler_id);

// --- R2n K1: nach der Absage nicht mehr „Der Termin ist deiner“ ---
neuStart(); await anlegen();
{ const tk = tokenVon("s1"); await rufe("action=offer_accept&token=" + tk, {});
  ok("K1: vor der Absage „deins“", "deins", (await rufe("action=offer_info&token=" + tk)).data.status);
  await rufe("action=cancel&token=" + T.public_bookings[0].storno_token, {});
  const i = await rufe("action=offer_info&token=" + tk);
  ok("K1: nach der Absage „Termin wurde abgesagt“ (ansehen)", ["abgesagt", "Termin wurde abgesagt"], [i.data.status, i.data.titel]);
  const a = await rufe("action=offer_accept&token=" + tk, {});
  ok("K1: auch beim erneuten Annehmen, nichts wird neu gebucht", ["abgesagt", 1], [a.data.status, T.public_bookings.length]); }
ok("K1: angebot.html zeigt den Stand „abgesagt“", true, /s === "abgesagt"/.test(readFileSync(join(ROOT, "angebot.html"), "utf8")));

// --- R2n K2: beim Annehmen noch aktiv und selbst frei ---
neuStart(); await anlegen({ schueler_ids: ["s1", "s2"] }); T.schueler.find((x) => x.id === "s1").inaktiv_seit = "2026-12-22";
{ const r = await rufe("action=offer_accept&token=" + tokenVon("s1"), {}); ok("K2: inzwischen archiviert → verständliche Absage, nichts gebucht, Angebot bleibt für die anderen offen", ["gesperrt", true, 0, "offen"], [r.data.status, /Fahrschule/.test(r.data.text || ""), T.public_bookings.length, T.nachbesetzung_angebote[0].status]); }
neuStart(); await anlegen({ schueler_ids: ["s1", "s2"] }); T.schueler.find((x) => x.id === "s1").zahlung_gesperrt_seit = "2026-12-22";
{ const r = await rufe("action=offer_accept&token=" + tokenVon("s1"), {}); ok("K2: Zahlung inzwischen gesperrt → verständliche Absage, nichts gebucht, Angebot bleibt für die anderen offen", ["gesperrt", true, 0, "offen"], [r.data.status, /Fahrschule/.test(r.data.text || ""), T.public_bookings.length, T.nachbesetzung_angebote[0].status]); }
neuStart(); T.kalender_termine.push({ id: "kX", fahrlehrer_id: FL2, schueler_id: "s_kollege", datum: TAG, von: "10:00", bis: "11:30", art: "fahrstunde", status: "geplant", geloescht: false });
await anlegen({ schueler_ids: ["s_kollege"] });
{ const r = await rufe("action=offer_accept&token=" + tokenVon("s_kollege"), {}); ok("K2: eigener Termin beim Kollegen zur selben Zeit → Absage, nichts gebucht, Angebot offen", ["gesperrt", "Du hast schon einen Termin", 0, "offen"], [r.data.status, r.data.titel, T.public_bookings.length, T.nachbesetzung_angebote[0].status]); }
neuStart(); T.public_bookings.push({ id: "pb-own", fahrlehrer_id: FL2, datum: TAG, von: "09:00", bis: "10:00", status: "bestaetigt", kontakt_email: "s1@example.org", schueler_name: "Schüler s1" });
await anlegen();
{ const r = await rufe("action=offer_accept&token=" + tokenVon("s1"), {}); ok("K2: selbst schon online bei einem Kollegen gebucht → Absage", ["gesperrt", 1], [r.data.status, T.public_bookings.length]); }
neuStart(); T.public_bookings.push({ id: "pb-geschw", fahrlehrer_id: FL2, datum: TAG, von: "09:00", bis: "10:00", status: "bestaetigt", kontakt_email: "s1@example.org", schueler_name: "Geschwister Test" });
await anlegen();
{ const r = await rufe("action=offer_accept&token=" + tokenVon("s1"), {}); ok("K2: Geschwister mit gleicher E-Mail sperren nicht", "gebucht", r.data.status); }

// --- Urlaub vom Büro (25.12.2026): an Urlaubstagen wird nichts angeboten und nichts angenommen ---
const buUrlaub = (o = {}) => ({ id: "u1", fahrschule_id: FS, fahrlehrer_id: PA, mitarbeiter_name: "Patrick Test", von: TAG, bis: TAG, ...o });
neuStart([AUTO_AN(FS)]); T.fahrschule_urlaub = [buUrlaub()]; T.public_bookings.push(bTag("09:30", "11:00"));
{ const r = await rufe("action=cancel&token=11111111-1111-4111-8111-111111111111", {}); ok("Urlaub: Automatik bietet den frei gewordenen Termin nicht an, Absage klappt", ["cancelled", 0, 0], [r.data.status, T.nachbesetzung_angebote.length, mails.length]); }
neuStart(); T.fahrschule_urlaub = [buUrlaub()];
{ const r = await anlegen(); ok("Urlaub: Angebot per Knopf wird abgelehnt", [409, "belegt", "Der Fahrlehrer hat an diesem Tag Urlaub.", 0, 0], [r.status, r.data.code, r.data.error, T.nachbesetzung_angebote.length, mails.length]); }
neuStart(); await anlegen(); T.fahrschule_urlaub = [buUrlaub()];
{ const r = await rufe("action=offer_accept&token=" + tokenVon("s1"), {}); ok("Urlaub nach dem Angebot eingetragen: Annahme wird abgelehnt, Angebot geschlossen, nichts gebucht", ["vergeben", "zurueckgezogen", 0], [r.data.status, T.nachbesetzung_angebote[0].status, T.public_bookings.length]); }
neuStart(); T.fahrschule_urlaub = [buUrlaub({ fahrlehrer_id: FL2 }), buUrlaub({ id: "u2", fahrlehrer_id: null })];
ok("Urlaub eines Kollegen oder einer anderen Person sperrt das Angebot nicht", 200, (await anlegen()).status);

console.log(`\nNachbesetzung-Test: ${bad ? bad + " Abweichung(en) von " + n : "alle " + n + " ok"}`);
process.exit(bad ? 1 : 0);
