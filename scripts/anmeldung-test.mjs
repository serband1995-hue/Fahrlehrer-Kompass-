// Runde 2 / T2: Online-Anmeldung, Logik der Edge Function supabase/functions/public-anmeldung (ohne Netz, mit Attrappe statt Datenbank).
// Prüft: Eingabeprüfung (nur die Felder der Schülerliste, Längenlimits, Alter), Honigtopf, Zeitsperre, Ratenbegrenzung, Link aus/an, Dubletten-Schutz,
// Vertrag (Schüler-Link, Eltern-Link nur bei unter 18, Ablauf nach 14 Tagen, doppelte/falsche Unterschrift), PDF (mit pdftotext gelesen),
// Ablage als art='vertrag' (Pfad <fahrschule>/<schüler>/<uuid>.pdf, nie doppelt), Büro-Rechte der PDF-Aktionen.
// Aufruf: NODE_PATH=$(npm root -g) node scripts/anmeldung-test.mjs
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const FN = join(ROOT, "supabase/functions/public-anmeldung");
const mod = await import("node:module");
const strip = (q) => typeof mod.stripTypeScriptTypes === "function" ? mod.stripTypeScriptTypes(q, { mode: "strip" })
  : require("typescript").transpileModule(q, { compilerOptions: { module: require("typescript").ModuleKind.ESNext, target: require("typescript").ScriptTarget.ES2022 } }).outputText;
const dir = mkdtempSync(join(tmpdir(), "anmeldung-"));
for (const n of ["regeln", "pdf", "vertrag", "ausbildungsvertrag", "unterschrift", "index"]) {
  let q = readFileSync(join(FN, n + ".ts"), "utf8");
  q = q.replace(/^import \{ createClient \} from .*$/m, "const { createClient } = globalThis.__supa;").replace(/from "\.\/(\w+)\.ts"/g, 'from "./$1.mjs"');
  writeFileSync(join(dir, (n === "index" ? "fn" : n) + ".mjs"), strip(q));
}
// Der Import in fn.mjs zeigt auf ./index.mjs? Nein: „regeln“, „pdf“, „vertrag“ sind richtig benannt, index heißt fn.mjs
const R = await import(pathToFileURL(join(dir, "regeln.mjs")).href);
const P = await import(pathToFileURL(join(dir, "pdf.mjs")).href);
const SIG = "data:image/jpeg;base64," + readFileSync(join(ROOT, "scripts/anmeldung-unterschrift.b64"), "utf8").trim();

let bad = 0;
const ok = (name, e, i) => { const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", name, "erwartet", a, "ist", b); } else console.log("ok ", name); };

// ---------- 1) reine Regeln ----------
const HEUTE = "2026-12-21";
const gut = { vorname: "  Mia ", nachname: "Muster", geburtsdatum: "2008-05-17", telefon: "0151 2345678", email: "mia@example.org", strasse: "Weg 1", plz: "12345", ort: "Musterstadt", klasse: "B", vorbesitz: ["AM", "AM", "B"], nachricht: "Hallo\n\n\n\nWelt", datenschutz: true, extra: "wird verworfen", rolle: "super_admin" };
const pr = R.pruefeAnmeldung(gut, HEUTE);
ok("gültige Anmeldung: nur die erlaubten Felder, getrimmt, Vorbesitz ohne Doppelte", { ok: true, keys: ["email", "geburtsdatum", "klasse", "nachname", "nachricht", "ort", "plz", "strasse", "telefon", "vorbesitz", "vorname"], vor: "Mia", vb: ["AM", "B"], msg: "Hallo\n\nWelt" },
  { ok: pr.ok, keys: Object.keys(pr.daten).sort(), vor: pr.daten.vorname, vb: pr.daten.vorbesitz, msg: pr.daten.nachricht });
const fehl = (aender) => { const r = R.pruefeAnmeldung({ ...gut, ...aender }, HEUTE); return r.ok ? "ok" : r.feld; };
ok("Vorname leer", "vorname", fehl({ vorname: "   " }));
ok("Nachname zu lang (61)", "nachname", fehl({ nachname: "x".repeat(61) }));
ok("Name aus Steuerzeichen = leer", "vorname", fehl({ vorname: "\u0000\u200B" }));
ok("Geburtsdatum Müll", "geburtsdatum", fehl({ geburtsdatum: "2008-02-30" }));
ok("Geburtsdatum in der Zukunft", "geburtsdatum", fehl({ geburtsdatum: "2027-01-01" }));
ok("Unter 14 abgewiesen", "geburtsdatum", fehl({ geburtsdatum: "2013-01-01" }));
ok("Über 110 abgewiesen", "geburtsdatum", fehl({ geburtsdatum: "1900-01-01" }));
ok("Telefon: Buchstaben", "telefon", fehl({ telefon: "abc12345" }));
ok("Telefon: zu kurz", "telefon", fehl({ telefon: "12345" }));
ok("Telefon: +49 mit Klammern erlaubt", "ok", fehl({ telefon: "+49 (151) 234-5678" }));
ok("E-Mail ohne Punkt", "email", fehl({ email: "mia@example" }));
ok("E-Mail mit Komma", "email", fehl({ email: "a@b.de,c@d.de" }));
ok("E-Mail zu lang", "email", fehl({ email: "a".repeat(200) + "@b.de" }));
ok("PLZ mit 4 Ziffern", "plz", fehl({ plz: "1234" }));
ok("PLZ als Zahl (Typ falsch)", "plz", fehl({ plz: 12345 }));
ok("Straße leer", "strasse", fehl({ strasse: "" }));
ok("Ort zu lang", "ort", fehl({ ort: "o".repeat(81) }));
ok("Klasse unbekannt", "klasse", fehl({ klasse: "Z" }));
ok("Klasse B+BE gültig", "ok", fehl({ klasse: "B+BE" }));
ok("Vorbesitz unbekannt", "vorbesitz", fehl({ vorbesitz: ["XX"] }));
ok("Vorbesitz kein Array → leer (kein Fehler)", [], R.pruefeAnmeldung({ ...gut, vorbesitz: "B" }, HEUTE).daten.vorbesitz);
ok("Nachricht zu lang (1001)", "nachricht", fehl({ nachricht: "x".repeat(1001) }));
ok("Nachricht leer → null", null, R.pruefeAnmeldung({ ...gut, nachricht: "  " }, HEUTE).daten.nachricht);
ok("Datenschutz-Haken fehlt (false, Text 'true', fehlt)", ["datenschutz", "datenschutz", "datenschutz"], [fehl({ datenschutz: false }), fehl({ datenschutz: "true" }), fehl({ datenschutz: undefined })]);
ok("Body kein Objekt → Fehler, kein Absturz", false, R.pruefeAnmeldung(null, HEUTE).ok);
ok("Alter: 17 Jahre 364 Tage = minderjährig, genau 18 = volljährig", [true, false], [R.istMinderjaehrig("2009-12-22", HEUTE), R.istMinderjaehrig("2008-12-21", HEUTE)]);
ok("Honigtopf", [true, false, false], [R.honigtopfGefuellt({ webseite: "http://x" }), R.honigtopfGefuellt({ webseite: "  " }), R.honigtopfGefuellt({})]);
ok("Link-Schlüssel nur Hex 32–64", [true, false, false, false], [R.linkSchluesselOk("a".repeat(64)), R.linkSchluesselOk("A".repeat(64)), R.linkSchluesselOk("a".repeat(31)), R.linkSchluesselOk(5)]);
const z0 = await R.zeitMarke("geheim", 1000000, "a".repeat(64));
ok("Zeitsperre: nach 2 s zu schnell, nach 4 s ok, nach 7 h zu alt", ["zu_schnell", null, "zu_alt"], [await R.zeitPruefen("geheim", 1002000, "a".repeat(64), z0.ts, z0.sig), await R.zeitPruefen("geheim", 1004000, "a".repeat(64), z0.ts, z0.sig), await R.zeitPruefen("geheim", 1000000 + 7 * 3600000, "a".repeat(64), z0.ts, z0.sig)]);
ok("Zeitsperre: Zeit verändert, fremder Link, falsches Geheimnis, fehlt", ["gefaelscht", "gefaelscht", "gefaelscht", "fehlt"], [await R.zeitPruefen("geheim", 1900000, "a".repeat(64), 500000, z0.sig), await R.zeitPruefen("geheim", 1900000, "b".repeat(64), z0.ts, z0.sig), await R.zeitPruefen("anders", 1900000, "a".repeat(64), z0.ts, z0.sig), await R.zeitPruefen("geheim", 1900000, "a".repeat(64), undefined, undefined)]);
ok("Raten: Grenzen", [null, "ip", "ip", "fs", "mail"], [R.ratenGrund({ ip_stunde: 19, ip_tag: 39, fahrschule_stunde: 39, gleiche_mail_tag: 2 }),
  /Gerät/.test(R.ratenGrund({ ip_stunde: 20, ip_tag: 0, fahrschule_stunde: 0, gleiche_mail_tag: 0 })) ? "ip" : "?", /Gerät/.test(R.ratenGrund({ ip_stunde: 0, ip_tag: 40, fahrschule_stunde: 0, gleiche_mail_tag: 0 })) ? "ip" : "?",
  /Gerade sind sehr viele/.test(R.ratenGrund({ ip_stunde: 0, ip_tag: 0, fahrschule_stunde: 40, gleiche_mail_tag: 0 })) ? "fs" : "?", /E-Mail-Adresse/.test(R.ratenGrund({ ip_stunde: 0, ip_tag: 0, fahrschule_stunde: 0, gleiche_mail_tag: 3 })) ? "mail" : "?"]);
ok("Schalter VERTRAG_FUER_ALLE ist aus", false, R.VERTRAG_FUER_ALLE);
ok("Unterschrift: echtes JPEG ok, Text/PNG/Müll nicht", [true, false, false, false], [!!R.jpegAusDataUrl(SIG), !!R.jpegAusDataUrl("data:image/png;base64,AAAA"), !!R.jpegAusDataUrl("data:image/jpeg;base64," + "A".repeat(200)), !!R.jpegAusDataUrl("data:image/jpeg;base64," + "A".repeat(400000))]);

// ---------- 2) PDF-Schreiber ----------
const sigBytes = R.jpegAusDataUrl(SIG);
ok("JPEG-Größe gelesen", { w: 240, h: 80, komp: 3 }, P.jpegInfo(sigBytes));
ok("WinAnsi: Umlaute, ß, €, Gedankenstrich; Unbekanntes → ?", "\u00E4\u00F6\u00FC\u00DF\u0080\u0096?", P.winAnsi("äöüß€–😀"));
ok("Umbruch: lange Zeile bricht um, nichts geht verloren", true, (() => { const t = "Wort ".repeat(80).trim(); const z = P.umbrechen(t, 10, 200); return z.length > 3 && z.join(" ") === t && z.every((l) => P.breite(l, 10) <= 200); })());
ok("Umbruch: überlanges Wort wird getrennt", true, P.umbrechen("x".repeat(500), 10, 100).every((l) => P.breite(l, 10) <= 100));
const pdfProbe = P.baueDokument({ titel: "Test", fuss: "Fuß", blocks: [{ art: "titel", text: "Äpfel für 5 € – Übung" }, { art: "absatz", text: "Zeile ".repeat(900) }, { art: "unterschrift", rolle: "Fahrschüler/in", name: "Mia Muster", zeit: "Unterschrieben am 21.12.2026, 15:05 Uhr", jpeg: sigBytes }] });
const pdfDatei = join(dir, "probe.pdf"); writeFileSync(pdfDatei, pdfProbe);
const haupt = String.fromCharCode(...pdfProbe.slice(0, 8));
ok("PDF: Kopf und Ende", ["%PDF-1.4", "%%EOF\n"], [haupt.slice(0, 8), String.fromCharCode(...pdfProbe.slice(-6))]);
let txt = "";
try { txt = execFileSync("pdftotext", ["-layout", pdfDatei, "-"], { encoding: "utf8" }); } catch (e) { txt = "FEHLER " + e.message; }
ok("PDF mit pdftotext lesbar: Umlaute, €, mehrere Seiten, Fuß", [true, true, true], [/Äpfel für 5 € – Übung/.test(txt), (txt.match(/Seite \d+ von \d+/g) || []).length >= 2, /Mia Muster/.test(txt)]);
try { const info = execFileSync("pdfinfo", [pdfDatei], { encoding: "utf8" }); ok("PDF: pdfinfo ohne Fehler, Größe A4", true, /Page size:\s+595 x 842/.test(info)); } catch (e) { ok("PDF: pdfinfo", "läuft", String(e.message).slice(0, 80)); }
try { execFileSync("pdftoppm", ["-r", "40", "-png", "-f", "1", "-l", "1", pdfDatei, join(dir, "seite")]); ok("PDF: Seite lässt sich zeichnen (Bild eingebettet)", true, existsSync(join(dir, "seite-1.png")) || existsSync(join(dir, "seite-01.png"))); } catch (e) { ok("PDF: zeichnen", "läuft", String(e.message).slice(0, 80)); }

// ---------- 3) Server-Funktion mit Attrappe ----------
const FS = "11111111-1111-4111-8111-111111111111", FS2 = "22222222-2222-4222-8222-222222222222";
const TOK = "a1".repeat(32), TOK_AUS = "b2".repeat(32), TOK_FS2 = "c3".repeat(32);
const BU = "aaaaaaaa-0000-4000-8000-000000000001", FL = "aaaaaaaa-0000-4000-8000-000000000002", SA = "aaaaaaaa-0000-4000-8000-000000000003", BUB = "aaaaaaaa-0000-4000-8000-000000000005";
let T, storage;
const sha = (t) => createHash("sha256").update(t).digest("hex");
function neu() {
  T = {
    anmelde_links: [{ fahrschule_id: FS, aktiv: true, token: TOK }, { fahrschule_id: FS2, aktiv: false, token: TOK_AUS }],
    fahrschulen: [{ id: FS, name: "Fahrschule Muster", aktiv: true }, { id: FS2, name: "Fahrschule Aus", aktiv: true }],
    anmeldungen: [], anmelde_vertraege: [], schueler_dokumente: [], schueler: [{ id: "s-test-1", fahrschule_id: FS }, { id: "s-fertig", fahrschule_id: FS }, { id: "s-fremd", fahrschule_id: FS2 }, { id: "s-neu", fahrschule_id: FS }],
    profiles: [{ id: BU, rolle: "buero", aktiv: true, fahrschule_id: FS }, { id: FL, rolle: "fahrlehrer", aktiv: true, fahrschule_id: FS }, { id: SA, rolle: "super_admin", aktiv: true, fahrschule_id: null }, { id: BUB, rolle: "buero", aktiv: true, fahrschule_id: FS2 }],
  };
  storage = { dateien: {}, fehler: false };
}
function builder(tab) {
  const f = []; let einzel = null, kopf = false, ins = null, upd = null, mitSelect = false, grenze = Infinity, del = false;
  const b = {
    select(c, o) { if (o && o.head) kopf = true; if (upd || ins) mitSelect = true; return b; },
    eq(k, v) { f.push((r) => (r[k] ?? null) === v); return b; },
    is(k, v) { f.push((r) => (r[k] ?? null) === v); return b; },
    gte(k, v) { f.push((r) => String(r[k]) >= String(v)); return b; },
    limit(n) { grenze = n; return b; }, single() { einzel = "s"; return b; }, maybeSingle() { einzel = "m"; return b; },
    insert(z) { ins = z; return b; }, update(z) { upd = z; return b; }, delete() { del = true; return b; },
    then(okF, nein) {
      const fertig = (x) => Promise.resolve(x).then(okF, nein);
      if (ins) {
        let z; if (tab === "anmeldungen") T[tab].push(z = { id: "an" + (T[tab].length + 1), eingegangen_am: new Date().toISOString(), geaendert_am: new Date().toISOString(), ...ins }); else T[tab].push(z = { ...ins });
        if (storage.nachInsert && tab === "anmeldungen") storage.nachInsert(z); // Wettlauf: andere Anfragen kommen gleichzeitig dazu
        return fertig({ data: mitSelect ? (einzel ? z : [z]) : null, error: storage.dbFehler === tab ? { code: "23514", message: "x" } : null });
      }
      if (del) { T[tab] = T[tab].filter((r) => !f.every((g) => g(r))); return fertig({ data: null, error: null }); }
      if (kopf && storage.zaehlFehler) return fertig({ count: null, error: { message: "db weg" } });
      if (upd && storage.vorUpdate) storage.vorUpdate(tab);
      let rows = (T[tab] || []).filter((r) => f.every((g) => g(r))).slice(0, grenze);
      if (upd) { rows.forEach((r) => Object.assign(r, upd)); return fertig({ data: mitSelect ? rows.map((r) => ({ id: r.id })) : null, error: null }); }
      if (kopf) return fertig({ count: rows.length, error: null });
      return fertig({ data: einzel ? rows[0] || null : rows, error: null });
    },
  };
  return b;
}
const JWT = { "jwt-bu": BU, "jwt-fl": FL, "jwt-sa": SA, "jwt-bub": BUB };
neu();
globalThis.__supa = { createClient: () => ({
  from: builder, rpc: async () => ({ data: null, error: null }),
  auth: { getUser: async (t) => (JWT[t] ? { data: { user: { id: JWT[t] } }, error: null } : { data: null, error: { message: "bad" } }) },
  storage: { from: (bucket) => ({
    upload: async (pfad, bytes) => { if (storage.fehler) return { error: { message: "fehlt" } }; storage.dateien[bucket + "/" + pfad] = bytes; return { error: null }; },
    remove: async (liste) => { liste.forEach((p) => delete storage.dateien[bucket + "/" + p]); return { error: null }; },
  }) },
}) };
let handler;
globalThis.Deno = { env: { get: (k) => (k === "SUPABASE_SERVICE_ROLE_KEY" ? "service-test-schluessel" : "x") }, serve: (fn) => { handler = fn; } };
console.warn = () => {}; console.error = () => {};
const vorher = Date.now; let versatz = 0; Date.now = () => vorher() + versatz;
await import(pathToFileURL(join(dir, "fn.mjs")).href);
const rufe = async (body, kopf = {}) => { const r = await handler(new Request("https://x/public-anmeldung", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: kopf })); return { status: r.status, data: await r.json() }; };
const FORM = { vorname: "Mia", nachname: "Muster", geburtsdatum: "2000-05-17", telefon: "0151 2345678", email: "Mia@Example.org", strasse: "Weg 1", plz: "12345", ort: "Musterstadt", klasse: "B", vorbesitz: ["AM"], nachricht: "Hallo", datenschutz: true };
const info = async (t = TOK) => rufe({ action: "info", t });
const senden = async (extra = {}, warte = 5000, t = TOK, kopf = { "cf-connecting-ip": "203.0.113.7" }) => {
  const i = await info(t); if (i.status !== 200) return i;
  versatz += warte;
  return rufe({ action: "senden", t, ts: i.data.ts, sig: i.data.sig, ...FORM, ...extra }, kopf);
};

ok("OPTIONS (CORS) und GET", [200, 405], [(await handler(new Request("https://x", { method: "OPTIONS" }))).status, (await handler(new Request("https://x", { method: "GET" }))).status]);
ok("Müll als Body → 400, kein Absturz", [400, 400], [(await rufe("kein json")).status, (await rufe("[1]")).status]);
ok("zu großer Body → 413", 413, (await rufe(JSON.stringify({ action: "x", t: "y".repeat(800000) }))).status);
ok("Unbekannte Aktion", 400, (await rufe({ action: "loesche_alles" })).status);
{ const r = await info(); ok("info: Name der Fahrschule + Zeitmarke, Vertrag aus", [200, "Fahrschule Muster", true, false], [r.status, r.data.fahrschule, typeof r.data.ts === "number" && r.data.sig.length === 32, r.data.vertrag]); }
ok("info: ausgeschalteter Link → 404 (kein Hinweis, ob es ihn gibt)", [404, 404, 404], [(await info(TOK_AUS)).status, (await info("d4".repeat(32))).status, (await info("kaputt")).status]);
ok("info: Fahrschule gesperrt → 404", 404, await (async () => { T.fahrschulen[0].aktiv = false; const s = (await info()).status; T.fahrschulen[0].aktiv = true; return s; })());

// Speichern
{ const r = await senden();
  ok("senden: gespeichert, Antwort ok", [200, true, 1], [r.status, r.data.ok, T.anmeldungen.length]);
  const a = T.anmeldungen[0];
  ok("gespeicherte Felder: nur die erlaubten, Fahrschule vom Link, E-Mail klein, Status neu", { fs: FS, status: "neu", email: "mia@example.org", keys: ["datenschutz_am", "email", "fahrschule_id", "geburtsdatum", "ip_hash", "klasse", "nachname", "nachricht", "ort", "plz", "status", "strasse", "telefon", "vorbesitz", "vorname"] },
    { fs: a.fahrschule_id, status: a.status, email: a.email, keys: Object.keys(a).filter((k) => k !== "id" && k !== "eingegangen_am" && k !== "geaendert_am").sort() });
  ok("IP wird nie im Klartext gespeichert (nur 32 Zeichen Hash)", true, /^[0-9a-f]{32}$/.test(a.ip_hash) && !JSON.stringify(a).includes("203.0.113.7")); }
ok("Doppeltippen (sofort nochmal, gleiche Angaben): gleiche Antwort, nichts geändert, eine Zeile", ["200", '{"ok":true}', 1, "Weg 1"], await (async () => { const r = await senden({ strasse: "Weg 77" }, 4500); return [String(r.status), JSON.stringify(r.data), T.anmeldungen.length, T.anmeldungen[0].strasse]; })());
ok("Dieselbe Person später nochmal (Name, E-Mail, Geburtsdatum, Telefon gleich): die NEUEN Angaben gelten, eine Zeile, gleiche Antwort", [200, '{"ok":true}', 1, "Weg 99"], await (async () => { const r = await senden({ strasse: "Weg 99" }, 25000); return [r.status, JSON.stringify(r.data), T.anmeldungen.length, T.anmeldungen[0].strasse]; })());
ok("Fremder mit gleichem Namen und gleicher E-Mail, aber anderem Telefon/Geburtsdatum: überschreibt NICHT, zweite Zeile, gleiche Antwort", [200, '{"ok":true}', 2, "Weg 99", "0170 7776666"], await (async () => { const r = await senden({ telefon: "0170 7776666", geburtsdatum: "1999-09-09", strasse: "Fremdweg 1" }, 25000, TOK, { "cf-connecting-ip": "198.51.100.77" }); return [r.status, JSON.stringify(r.data), T.anmeldungen.length, T.anmeldungen[0].strasse, T.anmeldungen[1].telefon]; })());
ok("Dublette einer übernommenen Anmeldung ist keine Dublette (neue Zeile)", 3, await (async () => { T.anmeldungen[0].status = "uebernommen"; await senden({ strasse: "Weg 5" }, 25000, TOK, { "cf-connecting-ip": "198.51.100.78" }); const n = T.anmeldungen.length; T.anmeldungen[0].status = "neu"; return n; })());
neu();
ok("Datenbank-Zählfehler: Anmeldung wird abgelehnt (503, bitte später), nichts gespeichert (Grenze fällt nicht weg)", [503, 0], await (async () => { const i = await info(); versatz += 5000; storage.zaehlFehler = true; const r = await rufe({ action: "senden", t: TOK, ts: i.data.ts, sig: i.data.sig, ...FORM }, { "cf-connecting-ip": "203.0.113.9" }); storage.zaehlFehler = false; return [r.status, T.anmeldungen.length]; })());
ok("Fahrschule kommt vom Link, nicht aus dem Body (fahrschule_id im Body wird ignoriert)", FS, await (async () => { neu(); await senden({ fahrschule_id: FS2, status: "uebernommen", schueler_id: "x" }); return T.anmeldungen[0].fahrschule_id + (T.anmeldungen[0].schueler_id ? "!" : ""); })());
neu();
ok("Honigtopf gefüllt → gleiche Antwort wie ein Erfolg (200, ok), nichts gespeichert", [200, true, 0], await (async () => { const r = await senden({ webseite: "http://spam.example" }); return [r.status, r.data.ok === true && !r.data.error, T.anmeldungen.length]; })());
ok("Zeitsperre: sofort abgeschickt → 400 „zu_schnell“, nichts gespeichert", ["zu_schnell", 0], await (async () => { const r = await senden({}, 0); return [r.data.zeit, T.anmeldungen.length]; })());
ok("Zeitsperre: gefälschte Zeitmarke → 400", "gefaelscht", await (async () => { const i = await info(); versatz += 9000; const r = await rufe({ action: "senden", t: TOK, ts: i.data.ts - 100000, sig: i.data.sig, ...FORM }); return r.data.zeit; })());
ok("Zeitsperre: ohne Zeitmarke → 400", "fehlt", await (async () => { const r = await rufe({ action: "senden", t: TOK, ...FORM }); return r.data.zeit; })());
ok("Zeitmarke eines anderen Links gilt nicht", 404, await (async () => { const i = await info(); const r = await rufe({ action: "senden", t: TOK_AUS, ts: i.data.ts, sig: i.data.sig, ...FORM }); return r.status; })());
ok("Link aus → 404, nichts gespeichert", [404, 0], await (async () => { const i = await info(); T.anmelde_links[0].aktiv = false; versatz += 6000; const r = await rufe({ action: "senden", t: TOK, ts: i.data.ts, sig: i.data.sig, ...FORM }); T.anmelde_links[0].aktiv = true; return [r.status, T.anmeldungen.length]; })());
ok("Prüffehler → 400 mit Feld, nichts gespeichert", [400, "plz", 0], await (async () => { const r = await senden({ plz: "12" }); return [r.status, r.data.feld, T.anmeldungen.length]; })());
ok("Datenschutz-Haken fehlt → 400", [400, "datenschutz"], await (async () => { const r = await senden({ datenschutz: false }); return [r.status, r.data.feld]; })());
// Ratenbegrenzung: gleiche IP, verschiedene Personen
neu();
{ const st = []; for (let i = 0; i < 22; i++) st.push((await senden({ vorname: "P" + i, email: `p${i}@example.org` })).status);
  ok("Rate je Gerät (M5): 20 Anmeldungen je Stunde aus einem WLAN, die 21. und 22. → 429", [...Array(20).fill(200), 429, 429], st);
  ok("… gespeichert sind nur 20", 20, T.anmeldungen.length);
  ok("… ein anderes Gerät darf weiter", 200, (await senden({ vorname: "Anderer", email: "x@example.org" }, 5000, TOK, { "cf-connecting-ip": "198.51.100.9" })).status); }
neu();
ok("Rate je Fahrschule: ab 40 pro Stunde → 429", 429, await (async () => { for (let i = 0; i < 40; i++) T.anmeldungen.push({ id: "x" + i, fahrschule_id: FS, email: "q" + i + "@e.de", eingegangen_am: new Date().toISOString(), status: "neu" }); return (await senden({}, 5000, TOK, {})).status; })());
neu();
ok("Rate je E-Mail: dieselbe Adresse mit anderen Namen, ab der 4. am Tag → 429", [200, 200, 200, 429], await (async () => { const s = []; for (let i = 0; i < 4; i++) s.push((await senden({ vorname: "N" + i, email: "gleich@example.org" }, 5000, TOK, { "cf-connecting-ip": "10.0." + i + ".1" })).status); return s; })());
neu();
ok("Datenbankfehler beim Speichern → 500 mit freundlichem Text", [500, true], await (async () => { storage.dbFehler = "anmeldungen"; const r = await senden(); storage.dbFehler = null; return [r.status, /schiefgelaufen/.test(r.data.error)]; })());

// ---------- 4) Vertrag ----------
neu();
const TS = "e5".repeat(32), TE = "f6".repeat(32);
const inhalt = { vorname: "Jule", nachname: "Jäger", geburtsdatum: "2010-03-04", strasse: "Weg 2", plz: "12345", ort: "Musterstadt", klasse: "B", vorbesitz: ["AM"], fahrschule_name: "Fahrschule Muster", fahrschule_anschrift: "Musterstraße 1, 12345 Musterstadt" };
const vertragRow = (extra = {}) => ({ id: "v1", anmeldung_id: "11111111-aaaa-4aaa-8aaa-111111111111", fahrschule_id: FS, status: "offen", text_version: "entwurf-2026-12-21", inhalt, eltern_noetig: true,
  token_schueler_hash: sha(TS), token_eltern_hash: sha(TE), eltern_bis: new Date(Date.now() + 14 * 864e5).toISOString(),
  schueler_unterschrift: null, schueler_unterschrieben_am: null, eltern_name: null, eltern_unterschrift: null, eltern_unterschrieben_am: null, dokument_id: null, pdf_am: null, ...extra });
const AID = "11111111-aaaa-4aaa-8aaa-111111111111";
T.anmelde_vertraege.push(vertragRow());
T.anmeldungen.push({ id: AID, fahrschule_id: FS, status: "neu", schueler_id: null });
const laden = (v) => rufe({ action: "vertrag_laden", v });
{ const s = await laden(TS), e = await laden(TE);
  ok("vertrag_laden: Schüler-Link und Eltern-Link erkennen ihre Rolle", [200, "schueler", "eltern", true, "Jule Jäger"], [s.status, s.data.rolle, e.data.rolle, s.data.eltern_noetig, s.data.name]);
  ok("vertrag_laden: Text mit „Entwurf“-Hinweis, § 9 Minderjährige, Angaben eingesetzt", [true, true, true], [s.data.entwurf === "Entwurf – vom Anwalt prüfen lassen" && s.data.bloecke.some((b) => b.art === "hinweis" && /Entwurf – vom Anwalt prüfen lassen/.test(b.text)), s.data.bloecke.some((b) => /Minderjährige/.test(b.text || "")), s.data.bloecke.some((b) => b.art === "zeile" && /Weg 2, 12345 Musterstadt/.test(b.wert))]); }
ok("vertrag_laden: unbekannter oder kaputter Schlüssel → 404", [404, 404], [(await laden("00".repeat(32))).status, (await laden("zz")).status]);
ok("Erwachsener: Vertrag ohne Eltern-Teil (kein § 9)", true, await (async () => { const T2 = "ab".repeat(32); T.anmeldungen.push({ id: "x2", fahrschule_id: FS, status: "neu" }); T.anmelde_vertraege.push(vertragRow({ id: "v2", anmeldung_id: "x2", eltern_noetig: false, token_schueler_hash: sha(T2), token_eltern_hash: null, eltern_bis: null })); const r = await laden(T2); return r.data.bloecke.every((b) => !/Minderjährige/.test(b.text || "")) && r.data.eltern_noetig === false; })());
const unter = (v, extra = {}) => rufe({ action: "vertrag_unterschreiben", v, unterschrift: SIG, bestaetigt: true, ...extra });
ok("Unterschrift ohne Haken „gelesen“ → 400", 400, (await unter(TS, { bestaetigt: false })).status);
ok("Unterschrift ungültig (kein JPEG) → 400", 400, (await unter(TS, { unterschrift: "data:image/png;base64,AAAA" })).status);
ok("Eltern ohne Namen → 400", 400, (await unter(TE)).status);
ok("Unterschrift: wird der Link zwischen Lesen und Speichern erneuert (neuer Hash), wird nichts gespeichert (409)", [409, null], await (async () => { const alt = T.anmelde_vertraege[0].token_schueler_hash; storage.vorUpdate = (tab) => { if (tab === "anmelde_vertraege") { T.anmelde_vertraege[0].token_schueler_hash = "9".repeat(64); storage.vorUpdate = null; } }; const r = await unter(TS); storage.vorUpdate = null; T.anmelde_vertraege[0].token_schueler_hash = alt; return [r.status, T.anmelde_vertraege[0].schueler_unterschrift]; })());
{ const r = await unter(TS);
  ok("Schüler unterschreibt: gespeichert, noch nicht fertig, wartet auf die Eltern", [200, false, "eltern", true], [r.status, r.data.fertig, r.data.wartet_auf, !!T.anmelde_vertraege[0].schueler_unterschrift]);
  ok("Zeitstempel gesetzt, Status noch offen", [true, "offen"], [!!T.anmelde_vertraege[0].schueler_unterschrieben_am, T.anmelde_vertraege[0].status]); }
ok("Zweite Unterschrift desselben Menschen → 409", 409, (await unter(TS)).status);
ok("Eltern-Link abgelaufen (nach 14 Tagen) → 410, nichts gespeichert", [410, null], await (async () => { T.anmelde_vertraege[0].eltern_bis = new Date(Date.now() - 1000).toISOString(); const r = await unter(TE, { name: "Elke Jäger" }); T.anmelde_vertraege[0].eltern_bis = new Date(Date.now() + 864e5).toISOString(); return [r.status, T.anmelde_vertraege[0].eltern_unterschrift]; })());
ok("vertrag_laden zeigt „abgelaufen“ für den Eltern-Link", true, await (async () => { T.anmelde_vertraege[0].eltern_bis = new Date(Date.now() - 1000).toISOString(); const a = (await laden(TE)).data.abgelaufen; T.anmelde_vertraege[0].eltern_bis = new Date(Date.now() + 864e5).toISOString(); return a; })());
{ const r = await unter(TE, { name: "Elke Jäger" });
  ok("Eltern unterschreiben: Vertrag gilt (alle nötigen Unterschriften da)", [200, true, "unterschrieben", "Elke Jäger"], [r.status, r.data.fertig, T.anmelde_vertraege[0].status, T.anmelde_vertraege[0].eltern_name]);
  ok("Noch nicht übernommen → PDF noch nicht abgelegt, aber Vertrag gilt", [false, 0, 0], [r.data.pdf_abgelegt, T.schueler_dokumente.length, Object.keys(storage.dateien).length]); }
ok("Nach Abschluss: weitere Unterschrift → 409", 409, (await unter(TE, { name: "X Y" })).status);
// Büro-Aktionen
const bu = (action, jwt, id = AID) => rufe({ action, anmeldung_id: id }, jwt ? { authorization: "Bearer " + jwt } : {});
ok("Büro-Aktion ohne Anmeldung → 401, falsches Token → 401", [401, 401], [(await bu("vertrag_pdf", null)).status, (await bu("vertrag_pdf", "falsch")).status]);
ok("Fahrlehrer → 403", 403, (await bu("vertrag_pdf", "jwt-fl")).status);
ok("Büro einer anderen Fahrschule → 404", 404, (await bu("vertrag_pdf", "jwt-bub")).status);
ok("kaputte Anmelde-Nummer → 401", 401, (await bu("vertrag_pdf", "jwt-bu", "x")).status);
let pdfb;
{ const r = await bu("vertrag_pdf", "jwt-bu"); pdfb = Buffer.from(r.data.pdf_base64 || "", "base64");
  ok("vertrag_pdf (Büro): PDF zum Herunterladen, Dateiname mit Namen", [200, "Ausbildungsvertrag-Jule-Jäger.pdf", "%PDF-1.4"], [r.status, r.data.dateiname, pdfb.toString("latin1", 0, 8)]); }
{ writeFileSync(join(dir, "vertrag.pdf"), pdfb); if (process.env.ANMELDUNG_PDF_AUS) writeFileSync(process.env.ANMELDUNG_PDF_AUS, pdfb); // Sicht-Probe: ANMELDUNG_PDF_AUS=/pfad/vertrag.pdf
  const t = execFileSync("pdftotext", ["-layout", join(dir, "vertrag.pdf"), "-"], { encoding: "utf8" });
  ok("Vertrags-PDF: Entwurf-Hinweis, Fahrschule, Schüler, Klasse, Eltern-Abschnitt", [true, true, true, true, true], [/Entwurf – vom Anwalt prüfen lassen/.test(t), /Fahrschule Muster, Musterstraße 1, 12345 Musterstadt/.test(t), /Jule Jäger/.test(t) && /04\.03\.2010/.test(t), /Fahrerlaubnisklasse B \(Schaltwagen\)/.test(t), /Gesetzlicher Vertreter/.test(t) && /Elke Jäger/.test(t)]);
  ok("Vertrags-PDF: beide Zeitstempel (Europe/Berlin) und Seitenzahl", [2, true], [(t.match(/Unterschrieben am \d{2}\.\d{2}\.\d{4}, \d{2}:\d{2} Uhr/g) || []).length, /Seite 1 von \d/.test(t)]);
  const bilder = execFileSync("pdfimages", ["-list", join(dir, "vertrag.pdf")], { encoding: "utf8" }).trim().split("\n").length - 2;
  ok("Vertrags-PDF: beide Unterschriften als Bild eingebettet", 2, bilder); }
ok("vertrag_ablegen: Anmeldung noch nicht übernommen → 409 mit Hinweis", [409, "noch_nicht_uebernommen"], await (async () => { const r = await bu("vertrag_ablegen", "jwt-bu"); return [r.status, r.data.grund]; })());
T.anmeldungen[0].schueler_id = "s-test-1";
{ const r = await bu("vertrag_ablegen", "jwt-bu"); const d = T.schueler_dokumente[0];
  ok("vertrag_ablegen: Zeile in schueler_dokumente (art 'vertrag', PDF, Größe, Pfad)", [200, 1, "vertrag", "application/pdf", true, true], [r.status, T.schueler_dokumente.length, d && d.art, d && d.mime, d && /^[0-9a-f-]{36}$/.test(d.id) && d.pfad === `${FS}/s-test-1/${d.id}.pdf`, d && d.groesse === storage.dateien["schueler-dokumente/" + d.pfad].length]);
  ok("… mit Fahrschule, Schüler, Dateiname und wer es ablegte", [FS, "s-test-1", "Ausbildungsvertrag-Jule-Jäger.pdf", BU], [d.fahrschule_id, d.schueler_id, d.dateiname, d.erstellt_von]);
  ok("… Vertrag merkt sich Dokument und Zeit", [d.id, true], [T.anmelde_vertraege[0].dokument_id, !!T.anmelde_vertraege[0].pdf_am]); }
ok("nochmal ablegen → kein zweites Dokument", [200, true, 1, 1], await (async () => { const r = await bu("vertrag_ablegen", "jwt-sa"); return [r.status, r.data.schon, T.schueler_dokumente.length, Object.keys(storage.dateien).length]; })());
ok("Dokument im Papierkorb → erneutes Ablegen legt ein neues an", 2, await (async () => { T.schueler_dokumente[0].geloescht_am = "2026-12-21"; await bu("vertrag_ablegen", "jwt-bu"); return T.schueler_dokumente.length; })());
ok("Ablage (Bucket) fehlt → 409 mit Hinweis, Vertrag bleibt gültig, nichts halb gespeichert", [409, "ablage_fehlt", 2, "unterschrieben"], await (async () => { T.anmelde_vertraege[0].dokument_id = null; storage.fehler = true; const r = await bu("vertrag_ablegen", "jwt-bu"); storage.fehler = false; return [r.status, r.data.grund, T.schueler_dokumente.length, T.anmelde_vertraege[0].status]; })());
ok("Tabelle schueler_dokumente fehlt → Datei wird wieder entfernt", 0, await (async () => { storage.dateien = {}; T.anmelde_vertraege[0].dokument_id = null; storage.dbFehler = "schueler_dokumente"; await bu("vertrag_ablegen", "jwt-bu"); storage.dbFehler = null; return Object.keys(storage.dateien).length; })());
ok("Vertrag noch nicht fertig → PDF 409", 409, await (async () => { T.anmelde_vertraege.push(vertragRow({ id: "v3", anmeldung_id: "22222222-aaaa-4aaa-8aaa-222222222222" })); return (await bu("vertrag_pdf", "jwt-bu", "22222222-aaaa-4aaa-8aaa-222222222222")).status; })());
// Übernahme VOR der Unterschrift: PDF wird gleich beim Abschluss abgelegt
ok("Schüler schon übernommen, dann Unterschrift (Erwachsener): PDF wird gleich abgelegt", [true, "s-fertig"], await (async () => {
  const T4 = "99".repeat(32); T.anmeldungen.push({ id: "33333333-aaaa-4aaa-8aaa-333333333333", fahrschule_id: FS, schueler_id: "s-fertig", status: "uebernommen" });
  T.anmelde_vertraege.push(vertragRow({ id: "v4", anmeldung_id: "33333333-aaaa-4aaa-8aaa-333333333333", eltern_noetig: false, token_schueler_hash: sha(T4), token_eltern_hash: null, eltern_bis: null }));
  const r = await unter(T4); const d = T.schueler_dokumente.find((x) => x.schueler_id === "s-fertig"); return [r.data.pdf_abgelegt === true && r.data.fertig === true, d && d.schueler_id]; })());

// ---------- 5) Nachbesserungen (Prüfer-Funde) ----------
ok("PDF-Schrift: Ł, ę, ś werden L, e, s statt ?; Š/ž bleiben; Kyrillisch bleibt ?", ["Lukasz Walesa s \u008A\u009E", "?"], [P.winAnsi("Łukasz Wałęsa ś Šž"), P.winAnsi("Ж")]);
neu();
ok("Wettlauf: gleichzeitige Anfragen von einem Gerät: die eigene Zeile wird zurückgenommen, 429", [429, 20], await (async () => {
  storage.nachInsert = (z) => { for (let i = 0; i < 20; i++) T.anmeldungen.push({ id: "w" + i, fahrschule_id: FS, ip_hash: z.ip_hash, email: "w" + i + "@e.de", eingegangen_am: new Date().toISOString(), status: "neu" }); };
  const r = await senden(); storage.nachInsert = null; return [r.status, T.anmeldungen.length]; })());
neu();
ok("Ohne erkennbare IP: strengere Grenze je Fahrschule (10 je Stunde), mit IP weiter möglich", [429, 200], await (async () => {
  for (let i = 0; i < 10; i++) T.anmeldungen.push({ id: "o" + i, fahrschule_id: FS, email: "o" + i + "@e.de", eingegangen_am: new Date().toISOString(), status: "neu" });
  const a = await senden({}, 5000, TOK, {}); const b = await senden({ vorname: "Mit", email: "mit@e.de" }); return [a.status, b.status]; })());

// Vertrag: Links nach Abschluss/Ablauf/Papierkorb ohne Daten, Unterschrift gesperrt
neu();
const mitAnm = (id, status = "neu", sid = null) => { T.anmeldungen.push({ id, fahrschule_id: FS, status, schueler_id: sid, geloescht_am: status === "abgelehnt" ? "2026-12-01" : null }); };
{ const TK = "71".repeat(32), TK2 = "72".repeat(32), TK3 = "73".repeat(32);
  mitAnm("an-fertig", "uebernommen", "s-neu"); mitAnm("an-weg", "abgelehnt"); mitAnm("an-alt");
  T.anmelde_vertraege.push(vertragRow({ id: "vf", anmeldung_id: "an-fertig", status: "unterschrieben", eltern_noetig: false, token_schueler_hash: sha(TK), token_eltern_hash: null, eltern_bis: null, schueler_unterschrift: SIG, schueler_unterschrieben_am: new Date().toISOString() }));
  T.anmelde_vertraege.push(vertragRow({ id: "vw", anmeldung_id: "an-weg", eltern_noetig: false, token_schueler_hash: sha(TK2), token_eltern_hash: null, eltern_bis: null }));
  T.anmelde_vertraege.push(vertragRow({ id: "va", anmeldung_id: "an-alt", token_schueler_hash: sha(TK3), token_eltern_hash: sha("81".repeat(32)), eltern_bis: new Date(Date.now() - 1000).toISOString(), schueler_unterschrift: SIG, schueler_unterschrieben_am: new Date().toISOString() }));
  const f = (await laden(TK)).data, a = (await laden("81".repeat(32))).data;
  ok("Fertiger Vertrag: der Link zeigt nur noch „fertig“, keine Vertragsdaten (Name, Anschrift, Text)", [true, false, false, false], [f.fertig === true, "bloecke" in f, "name" in f, JSON.stringify(f).includes("Weg 2")]);
  ok("Abgelaufener Eltern-Link: nur „abgelaufen“, keine Vertragsdaten", [true, false, false], [a.abgelaufen === true, "bloecke" in a, JSON.stringify(a).includes("Jäger")]);
  ok("Anmeldung im Papierkorb: Link liefert 404, Unterschrift wird mit 410 abgewiesen und nichts gespeichert", [404, 410, null], [(await laden(TK2)).status, (await unter(TK2)).status, T.anmelde_vertraege.find((x) => x.id === "vw").schueler_unterschrift]); }

// Ablage: nur einmal, nur in die eigene Fahrschule, neuer Schüler = neues Dokument, Status wird nachgeholt
neu();
{ const A1 = "44444444-aaaa-4aaa-8aaa-444444444444", A2 = "55555555-aaaa-4aaa-8aaa-555555555555", A3 = "66666666-aaaa-4aaa-8aaa-666666666666";
  const fertigRow = (id, an, extra = {}) => vertragRow({ id, anmeldung_id: an, status: "unterschrieben", eltern_noetig: false, token_eltern_hash: null, eltern_bis: null, schueler_unterschrift: SIG, schueler_unterschrieben_am: new Date().toISOString(), ...extra });
  T.anmeldungen.push({ id: A1, fahrschule_id: FS, status: "uebernommen", schueler_id: "s-test-1" }, { id: A2, fahrschule_id: FS, status: "uebernommen", schueler_id: "s-fremd" }, { id: A3, fahrschule_id: FS, status: "uebernommen", schueler_id: "s-neu" });
  T.anmelde_vertraege.push(fertigRow("v1", A1, { token_schueler_hash: sha("a0".repeat(32)) }), fertigRow("v2", A2, { token_schueler_hash: sha("a1".repeat(32)) }), fertigRow("v3", A3, { token_schueler_hash: sha("a2".repeat(32)), status: "offen" }));
  const [r1, r2] = await Promise.all([bu("vertrag_ablegen", "jwt-bu", A1), bu("vertrag_ablegen", "jwt-sa", A1)]);
  ok("Zweimal gleichzeitig ablegen: genau ein Dokument, eine Datei", [1, 1, true], [T.schueler_dokumente.length, Object.keys(storage.dateien).length, [r1.status, r2.status].includes(200)]);
  const r3 = await bu("vertrag_ablegen", "jwt-bu", A2);
  ok("Schüler einer fremden Fahrschule: nichts abgelegt (409 schueler_falsch)", [409, "schueler_falsch", 1], [r3.status, r3.data.grund, T.schueler_dokumente.length]);
  const r4 = await bu("vertrag_ablegen", "jwt-bu", A3);
  ok("Status „offen“ trotz beider Unterschriften wird beim Ablegen nachgeholt", [200, "unterschrieben", 2], [r4.status, T.anmelde_vertraege.find((x) => x.id === "v3").status, T.schueler_dokumente.length]);
  T.anmeldungen.find((x) => x.id === A1).schueler_id = "s-neu"; // „Zurück auf neu“ und anderer Schüler: das alte Dokument gehört dem früheren Schüler
  const r5 = await bu("vertrag_ablegen", "jwt-bu", A1);
  ok("Dokument des früheren Schülers zählt nicht: für den neuen Schüler wird ein eigenes abgelegt", [200, false, 3, "s-neu"], [r5.status, !!r5.data.schon, T.schueler_dokumente.length, T.schueler_dokumente[T.schueler_dokumente.length - 1].schueler_id]); }
// ---------- Ausbildungsvertrag drucken (av_pdf, Runde 4 C): nur Büro und Leitung der eigenen Fahrschule, speichert nichts ----------
{
  neu(); const { VERTRAG_FASSUNG } = await import(pathToFileURL(join(dir, "ausbildungsvertrag.mjs")).href);
  const p1 = { bezeichnung: "Grundbetrag", einheit: "einmalig", anzahl: 1, preis_cent: 34900 };
  const inhalt = { datum: "2026-12-23", weg: "vor_ort", firma: { name: "Fahrschule Muster", strasse: "Weg 1", plz: "12345", ort: "Musterstadt", agb_url: "www.example.org/agb" }, klasse: "B", klasse_name: "B", vorbesitz: [], schueler: { vorname: "Mia", nachname: "Muster", geburtsdatum: "2000-05-17", strasse: "Weg 1", plz: "12345", ort: "Musterstadt", telefon: "1" },
    eltern: [], posten: [p1], bei_bedarf: [], gebuehren: [], regeln: { absage_std: 48, absage_ab: "tag", preise_fest_monate: 6, laufzeit_monate: 12, reaktivierung_cent: 24000, abrechnung_tage: 3 } };
  const V1 = "00000000-0000-4000-8000-000000000001", V2 = "00000000-0000-4000-8000-000000000002", V3 = "00000000-0000-4000-8000-000000000003";
  T.ausbildungsvertraege = [{ id: V1, fahrschule_id: FS, status: "unterschrieben", fassung: VERTRAG_FASSUNG, inhalt }, { id: V2, fahrschule_id: FS2, fassung: VERTRAG_FASSUNG, inhalt }, { id: V3, fahrschule_id: FS, status: "unterschrieben", fassung: "alt", inhalt }];
  const av = async (jwt, b) => { const r = await rufe(Object.assign({ action: "av_pdf" }, b), jwt ? { Authorization: "Bearer " + jwt } : {}); return Object.assign([r.status], { d: r.data }); };
  ok("av_pdf: ohne Anmeldung, Fahrlehrer, fremde Fahrschule → kein Vertrag", [403, 403, 404], [(await av("", { vertrag_id: V1 }))[0], (await av("jwt-fl", { vertrag_id: V1 }))[0], (await av("jwt-bu", { vertrag_id: V2 }))[0]]);
  const g = await av("jwt-bu", { vertrag_id: V1 }), roh = Buffer.from(g.d.pdf_base64 || "", "base64").toString("latin1");
  ok("av_pdf: Büro bekommt das PDF mit Namen", [200, "%PDF-", "Ausbildungsvertrag Muster Mia.pdf"], [g[0], roh.slice(0, 5), g.d.dateiname]);
  ok("av_pdf: Super-Admin darf jede Fahrschule", 200, (await av("jwt-sa", { vertrag_id: V2 }))[0]);
  ok("av_pdf: ältere Textfassung wird nicht mit neuem Text nachgedruckt", [409, "fassung"], await (async () => { const r = await av("jwt-bu", { vertrag_id: V3 }); return [r[0], r.d.grund]; })());
  ok("av_pdf: Angaben fehlen → 422 mit Liste", [422, ["Geburtsdatum", "Anschrift"]], await (async () => { const r = await av("jwt-bu", { inhalt: { ...inhalt, schueler: { ...inhalt.schueler, geburtsdatum: "", ort: "" } } }); return [r[0], r.d.fehlt]; })());
  ok("av_pdf: leeres Formular braucht nur die Fahrschule", [200, "Ausbildungsvertrag Formular.pdf"], await (async () => { const r = await av("jwt-bu", { inhalt: { leer: true, firma: inhalt.firma } }); return [r[0], r.d.dateiname]; })());
  ok("av_pdf: Bestätigung für die Führerscheinstelle, auch bei älterer Textfassung; ohne Behörde neutral", [200, "Führerscheinstelle Muster Mia.pdf", 200, 422], await (async () => { const r = await av("jwt-bu", { vertrag_id: V3, behoerde: { name: "Amt", stempelfeld: "x" }, pruefort: 5 }), q = await av("jwt-bu", { vertrag_id: V1, behoerde: {} }), l = await av("jwt-bu", { inhalt: { leer: true, firma: inhalt.firma }, behoerde: {} }); return [r[0], r.d.dateiname, q[0], l[0]]; })());
  ok("av_pdf: Führerscheinstelle nur mit unterschriebenem Vertrag", [409, 422], await (async () => { T.ausbildungsvertraege[0].status = "gedruckt"; const r = await av("jwt-bu", { vertrag_id: V1, behoerde: {} }); T.ausbildungsvertraege[0].status = "unterschrieben"; const o = await av("jwt-bu", { inhalt, behoerde: {} }); return [r[0], o[0]]; })());
  ok("av_pdf: Unsinn stürzt nicht ab", [422, 422, 404], [(await av("jwt-bu", { inhalt: null }))[0], (await av("jwt-bu", { inhalt: { firma: 5, posten: "x", regeln: [] } }))[0], (await av("jwt-bu", { vertrag_id: 5 }))[0]]);
  // Aufdruck und Schalter gehören zusammen: nicht freigegeben = „ENTWURF“ quer über und unten auf JEDER Seite, freigegeben = nirgends
  for (const [was, b] of [["Vertrag", { inhalt }], ["Vertrag für zu Hause", { inhalt: { ...inhalt, weg: "zuhause", firma: { ...inhalt.firma, email: "buero@example.org" } } }], ["leeres Formular", { inhalt: { leer: true, firma: inhalt.firma } }], ["Führerscheinstelle", { vertrag_id: V1, behoerde: {} }]]) {
    const r = await av("jwt-bu", b), q = Buffer.from(r.d.pdf_base64 || "", "base64").toString("latin1"), n = (m) => q.split(m).length - 1;
    const seiten = n("/Type /Page /Parent"), soll = r.d.freigegeben === true ? 0 : seiten;
    ok("av_pdf: ENTWURF auf jeder Seite, solange nicht freigegeben: " + was, [200, "boolean", true, soll, soll], [r[0], typeof r.d.freigegeben, seiten >= 2, n("(ENTWURF) Tj"), (q.match(/\([^\n]* ENTWURF\) Tj/g) || []).length]);
  }
  ok("av_pdf: hat nichts gespeichert", [3, 0, 0], [T.ausbildungsvertraege.length, T.schueler_dokumente.length, Object.keys(storage.dateien).length]);
}
Date.now = vorher;
console.log(bad ? `\n${bad} Abweichung(en)` : "\nAlles in Ordnung");
process.exit(bad ? 1 : 0);
