// Ausbildungsvertrag am Handy unterschreiben (Runde 4, C2): Server-Seite (supabase/functions/public-anmeldung: unterschrift.ts), ohne Netz und ohne echte Datenbank.
// Die Attrappe verhält sich wie Migration 20261223_r4_c_02_unterschrift.sql (RPCs, eindeutige Nummern, Storage mit upsert). Resend ist nachgebaut. Nur Musterdaten.
// Aufruf: node scripts/vertrag-unterschrift-test.mjs   (braucht pdftotext; Sicht-Probe: VERTRAG_PDF_AUS=/pfad/fertig.pdf)
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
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
const dir = mkdtempSync(join(tmpdir(), "unterschrift-"));
for (const n of ["regeln", "pdf", "vertrag", "ausbildungsvertrag", "unterschrift", "index"]) {
  let q = readFileSync(join(FN, n + ".ts"), "utf8");
  q = q.replace(/^import \{ createClient \} from .*$/m, "const { createClient } = globalThis.__supa;").replace(/from "\.\/(\w+)\.ts"/g, 'from "./$1.mjs"');
  writeFileSync(join(dir, (n === "index" ? "fn" : n) + ".mjs"), strip(q));
}
const lade = (n) => import(pathToFileURL(join(dir, n + ".mjs")).href);
const A = await lade("ausbildungsvertrag"), P = await lade("pdf");

let bad = 0, anzahl = 0;
const ok = (name, e, i) => { anzahl++; const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", name, "erwartet", a, "ist", b); } else console.log("ok ", name); };
const sha = (x) => createHash("sha256").update(x).digest("hex");
const SIG = "data:image/jpeg;base64," + readFileSync(join(ROOT, "scripts/anmeldung-unterschrift.b64"), "utf8").trim().replace(/^data:image\/jpeg;base64,/, "");
const TAG = 86400000;

const FS = "11111111-1111-4111-8111-111111111111", FS2 = "22222222-2222-4222-8222-222222222222";
const BU = "aaaaaaaa-0000-4000-8000-000000000001", FL = "aaaaaaaa-0000-4000-8000-000000000002", BUB = "aaaaaaaa-0000-4000-8000-000000000005";
const V = "bbbbbbbb-0000-4000-8000-000000000001";
const TS = "a1".repeat(32), TE = "b2".repeat(32), TE2 = "c3".repeat(32);
let T, S, MAILS, resendOk, LOG = [];
const berlinTag = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date(ms));
let versatz = 0; const echt = Date.now.bind(Date); Date.now = () => echt() + versatz;
const RealDate = Date; globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(Date.now()); } static now() { return echt() + versatz; } };
const jetzt = () => new Date().toISOString();

const posten = (bezeichnung, preis_cent, einheit = "einmalig") => ({ bezeichnung, preis_cent, einheit, anzahl: 1 });
const INHALT = (o = {}) => ({
  datum: "2026-12-23", weg: "online", klasse: "B", klasse_name: "B (Schaltwagen)", vorbesitz: [], bf17: false, minderjaehrig: false, eltern: [],
  firma: { name: "Fahrschule Muster", strasse: "Musterweg 1", plz: "12345", ort: "Musterstadt", telefon: "000 0000", email: "info@example.org", agb_url: "www.example.org/agb", datenschutz_url: "www.example.org/ds", logo: SIG },
  schueler: { vorname: "Mia", nachname: "Muster", geburtsdatum: "2000-05-17", strasse: "Weg 2", plz: "12345", ort: "Musterstadt", telefon: "000 111", email: "mia@example.org" },
  posten: [posten("Grundbetrag", 34900), posten("Übungsfahrstunde", 6000, "je 45 Minuten")], bei_bedarf: [], gebuehren: [posten("Theorieprüfung", 2499, "je Prüfung")],
  regeln: { absage_std: 48, absage_ab: "tag", preise_fest_monate: 6, laufzeit_monate: 12, reaktivierung_cent: 24000, abrechnung_tage: 3 }, ...o,
});
const MINDER = (o = {}) => INHALT({ minderjaehrig: true, eltern: ["Erika Muster", "Emil Muster"], ...o });

// Ausgangslage wie nach vertrag_digital_starten: Büro hat unterschrieben, je Person ein Link
function neu(inhalt = INHALT(), extra = {}) {
  versatz = 0; MAILS = []; resendOk = true;
  const links = [["schueler", 1, "Mia Muster", TS], ...(inhalt.minderjaehrig ? inhalt.eltern.map((n, i) => ["eltern", i + 1, n, [TE, TE2][i]]) : [])];
  T = {
    fahrschulen: [{ id: FS }], schueler: [{ id: "s1", fahrschule_id: FS, status: "aktiv", inaktiv_seit: null }],
    profiles: [{ id: BU, rolle: "buero", aktiv: true, fahrschule_id: FS }, { id: FL, rolle: "fahrlehrer", aktiv: true, fahrschule_id: FS }, { id: BUB, rolle: "buero", aktiv: true, fahrschule_id: FS2 }],
    ausbildungsvertraege: [{ id: V, fahrschule_id: FS, schueler_id: "s1", status: "offen", weg: inhalt.weg, fassung: A.VERTRAG_FASSUNG, inhalt, pruefsumme: null, dokument_id: null, pdf_summe: null, kopie_an: null, kopie_am: null, unterschrieben_am: null, widerrufen_am: null, widerruf_bestaetigt_am: null, ...extra }],
    vertrag_unterschriften: [{ id: "u0", vertrag_id: V, rolle: "fahrschule", nr: 1, name: "Erika Beispiel", link_hash: null, gueltig_bis: null, bild: SIG, am: jetzt(), sofort_beginn: null },
      ...links.map(([rolle, nr, name, tok], i) => ({ id: "u" + (i + 1), vertrag_id: V, rolle, nr, name, link_hash: sha(tok), gueltig_bis: new Date(Date.now() + 14 * TAG).toISOString(), bild: null, am: null, sofort_beginn: null }))],
    schueler_dokumente: [], aufgaben: [],
  };
  S = { dateien: {}, fehlerUpload: null, vorRpc: null };
}
const vertrag = () => T.ausbildungsvertraege[0];
const zeile = (rolle, nr = 1) => T.vertrag_unterschriften.find((x) => x.rolle === rolle && x.nr === nr);

function builder(tab) {
  const f = []; let einzel = false, ins = null, upd = null, mitSelect = false;
  const b = {
    select() { if (upd || ins) mitSelect = true; return b; },
    eq(k, v) { f.push((r) => r[k] === v); return b; },
    is(k, v) { f.push((r) => (r[k] ?? null) === v); return b; },
    lt(k, v) { f.push((r) => r[k] != null && String(r[k]) < String(v)); return b; },
    maybeSingle() { einzel = true; return b; }, insert(z) { ins = z; return b; }, update(z) { upd = z; return b; },
    then(okF, nein) {
      return new Promise((res) => setImmediate(res)).then(() => { // wie ein echter Aufruf: dazwischen kommt der andere dran
        if (ins) {
          if (T[tab].some((r) => r.id === ins.id || (ins.pfad && r.pfad === ins.pfad))) return { data: null, error: { code: "23505" } };
          T[tab].push({ geloescht_am: null, ...ins }); return { data: null, error: null };
        }
        const rows = (T[tab] || []).filter((r) => f.every((g) => g(r)));
        if (upd) { rows.forEach((r) => Object.assign(r, upd)); return { data: mitSelect ? rows.map((r) => ({ id: r.id })) : null, error: null }; }
        const kopie = rows.map((r) => ({ ...r }));
        return { data: einzel ? kopie[0] || null : kopie, error: null };
      }).then(okF, nein);
    },
  };
  return b;
}
// Nachbau der SQL-Funktionen aus 20261223_r4_c_02
function rpc(name, p) {
  if (name === "get_decrypted_secret") return "re_attrappe";
  const u = T.vertrag_unterschriften.find((x) => x.link_hash === p.p_hash);
  if (!u) return { ok: false, grund: "fehlt" };
  const v = T.ausbildungsvertraege.find((x) => x.id === u.vertrag_id);
  if (name === "vertrag_unterschrift_speichern") {
    if (!/^[0-9a-f]{64}$/.test(p.p_pruefsumme || "") || !p.p_bild) throw new Error("22023");
    if (u.bild) return { ok: false, grund: "schon" };
    if (v.status !== "offen") return { ok: false, grund: "zu" };
    if (Date.parse(u.gueltig_bis) < Date.now()) return { ok: false, grund: "abgelaufen" };
    if (v.pruefsumme && v.pruefsumme !== p.p_pruefsumme) return { ok: false, grund: "geaendert" };
    v.pruefsumme ||= p.p_pruefsumme;
    Object.assign(u, { bild: p.p_bild, am: jetzt(), sofort_beginn: v.weg === "online" && u.rolle === (v.inhalt.minderjaehrig ? "eltern" : "schueler") ? !!p.p_sofort : null });
    const fertig = T.vertrag_unterschriften.every((x) => x.vertrag_id !== v.id || x.bild);
    if (fertig) Object.assign(v, { status: "unterschrieben", unterschrieben_am: berlinTag(Date.now()) });
    return { ok: true, fertig, vertrag: v.id };
  }
  if (name === "vertrag_widerrufen") {
    if (v.widerrufen_am) return { ok: true, schon: true, am: v.widerrufen_am, vertrag: v.id };
    const frueh = v.status === "offen" && !!u.bild; // selbst unterschrieben, die Eltern noch nicht
    if (v.weg !== "online" || !(v.status === "unterschrieben" || frueh)) return { ok: false, grund: "zu" };
    if (!frueh && berlinTag(Date.now()) > new RealDate(Date.parse(v.unterschrieben_am) + 21 * TAG).toISOString().slice(0, 10)) return { ok: false, grund: "frist" };
    Object.assign(v, { status: frueh ? "ersetzt" : v.status, widerrufen_am: jetzt(), widerruf_name: p.p_name.trim().slice(0, 120), widerruf_email: p.p_email.trim() });
    T.aufgaben.push(v.schueler_id);
    return { ok: true, schon: false, am: v.widerrufen_am, vertrag: v.id };
  }
  throw new Error("unbekannt " + name);
}
const JWT = { "jwt-bu": BU, "jwt-fl": FL, "jwt-bub": BUB };
globalThis.__supa = { createClient: () => ({
  from: builder,
  rpc: async (n, p) => { if (S.vorRpc && n !== "get_decrypted_secret") { S.vorRpc(); S.vorRpc = null; } return { data: rpc(n, p), error: null }; },
  auth: { getUser: async (t) => (JWT[t] ? { data: { user: { id: JWT[t] } }, error: null } : { data: null, error: { message: "bad" } }) },
  storage: { from: (bucket) => ({
    upload: async (pfad, bytes, o) => { const k = bucket + "/" + pfad; if (S.fehlerUpload && S.fehlerUpload(pfad)) return { error: { message: "weg" } }; if (S.dateien[k] && !o.upsert) return { error: { message: "The resource already exists" } }; S.dateien[k] = bytes.slice(); return { error: null }; },
    download: async (pfad) => { const d = S.dateien[bucket + "/" + pfad]; return d ? { data: new Blob([d]), error: null } : { data: null, error: { message: "nicht da" } }; },
  }) },
}) };
globalThis.fetch = async (url, o) => {
  if (url !== "https://api.resend.com/emails") throw new Error("unerwartetes Netz: " + url);
  if (!resendOk) return new Response('{"message":"interner-resend-text"}', { status: 500 });
  MAILS.push(JSON.parse(o.body)); return new Response('{"id":"x"}', { status: 200 });
};
let handler;
globalThis.Deno = { env: { get: (k) => (k === "SUPABASE_SERVICE_ROLE_KEY" ? "service-test-schluessel" : "x") }, serve: (fn) => { handler = fn; } };
console.warn = (...a) => LOG.push(a.join(" ")); console.error = (...a) => LOG.push(a.join(" "));
neu();
await lade("fn");
const ANTWORTEN = [];
const rufe = async (body, jwt) => { const r = await handler(new Request("https://x/public-anmeldung", { method: "POST", body: JSON.stringify(body), headers: jwt ? { authorization: "Bearer " + jwt } : {} })); const t = await r.text(); ANTWORTEN.push(t); return { status: r.status, data: JSON.parse(t) }; };
const av = (action, u, extra = {}) => rufe({ action: "av_" + action, u, ...extra });
const laden = async (u = TS) => (await av("laden", u)).data;
const sign = async (u = TS, extra = {}) => av("unterschreiben", u, { unterschrift: SIG, gelesen: true, pruefsumme: (await laden(u)).pruefsumme ?? vertrag().pruefsumme, ...extra });
const bytes = (r) => Buffer.from(r.data.pdf_base64 || "", "base64");
const text = (b) => { const d = join(dir, "t.pdf"); writeFileSync(d, b); return execFileSync("pdftotext", ["-layout", d, "-"], { encoding: "utf8" }); };
const kernDatei = () => S.dateien[`schueler-dokumente/${FS}/s1/${V}-ohne-unterschrift.pdf`];
const dokDatei = (d = T.schueler_dokumente[0]) => S.dateien["schueler-dokumente/" + d.pfad];
const pfadeFertig = () => Object.keys(S.dateien).filter((k) => !k.endsWith("-ohne-unterschrift.pdf"));

// ---------- 1) Laden und Prüfsumme ----------
ok("unbekannter, kaputter oder fehlender Link → 404", [404, 404, 404, 404], [(await av("laden", "0".repeat(64))).status, (await av("laden", "zz")).status, (await av("laden", undefined)).status, (await av("unterschreiben", "0".repeat(64))).status]);
{ const d = await laden();
  ok("laden offen: Grunddaten", ["offen", "schueler", "Mia Muster", "Fahrschule Muster", "online", "Mia Muster", "B (Schaltwagen)", true], [d.stand, d.rolle, d.name, d.fahrschule, d.weg, d.schueler, d.klasse, d.sofort_frage]);
  ok("laden offen: ENTWURF, Link-Ablauf, andere (ohne sich selbst)", [true, true, [{ name: "Erika Beispiel", rolle: "fahrschule", da: true }]], [/ENTWURF/.test(d.entwurf), d.bis === zeile("schueler").gueltig_bis, d.andere]);
  ok("laden offen: Logo als eigenes Feld, keine Bytes in den Blöcken", [true, true, true], [d.logo === SIG, d.bloecke.find((b) => b.art === "kopf").logo === null, JSON.stringify(d.bloecke).length < 30000]);
  ok("laden offen: Übersicht 3 bis 8 Zeilen mit Preisen, Prüfgebühren, Laufzeit", [true, true, true, true], [d.uebersicht.length >= 3 && d.uebersicht.length <= 8, d.uebersicht.some((z) => /349,00 €/.test(z)), d.uebersicht.some((z) => /Prüfgebühren.*24,99 €/.test(z)), d.uebersicht.some((z) => /Laufzeit.*240,00 €/.test(z))]);
  const a = await av("ansehen", TS);
  ok("ansehen: PDF mit genau der Prüfsumme", [200, true, true], [a.status, sha(bytes(a)) === d.pruefsumme, /\.pdf$/.test(a.data.dateiname)]);
  versatz = 3 * TAG; const spaeter = await laden(); versatz = 0;
  ok("gleicher Stand → gleiche Bytes (auch Tage später, auch bei anderer Feldreihenfolge)", [true, true], [spaeter.pruefsumme === d.pruefsumme, await (async () => { vertrag().inhalt = Object.fromEntries(Object.entries(vertrag().inhalt).reverse()); return (await laden()).pruefsumme === d.pruefsumme; })()]);
  const t = text(bytes(a));
  ok("Belehrung nennt die Widerrufsfunktion", true, /auch online\s+ausüben/.test(t.replace(/\s+/g, " ")) && /Vertrag widerrufen/.test(t));
  ok("Querschrift ist im angezeigten PDF", true, /ENTWURF/.test(t)); }

// ---------- 2) Unterschreiben: Prüfungen ----------
neu();
ok("ohne Haken → 400", 400, (await sign(TS, { gelesen: false })).status);
ok("keine oder unlesbare Unterschrift → 400", [400, 400], [(await sign(TS, { unterschrift: "data:image/png;base64,AAAA" })).status, (await sign(TS, { unterschrift: "data:image/jpeg;base64,/9j/" + "A".repeat(200) })).status]);
ok("falsche oder fehlende Prüfsumme → 409 geaendert", [409, "geaendert", "geaendert"], await (async () => { const a = await sign(TS, { pruefsumme: "f".repeat(64) }), b = await sign(TS, { pruefsumme: undefined }); return [a.status, a.data.grund, b.data.grund]; })());
ok("Ablage des Beweisstücks scheitert → 500, NICHT unterschrieben", [500, null, null], await (async () => { S.fehlerUpload = () => true; const r = await sign(); S.fehlerUpload = null; return [r.status, zeile("schueler").bild, vertrag().pruefsumme]; })());
ok("Rest eines gescheiterten Versuchs stört nicht (noch niemand hat unterschrieben)", 200, await (async () => { S.dateien[`schueler-dokumente/${FS}/s1/${V}-ohne-unterschrift.pdf`] = new Uint8Array([1]); return (await sign()).status; })());

// ---------- 3) Ein Erwachsener, online ----------
{ const d = T.schueler_dokumente[0];
  ok("fertig: Vertrag unterschrieben, Beweisstück mit Prüfsumme abgelegt", ["unterschrieben", true], [vertrag().status, sha(kernDatei()) === vertrag().pruefsumme]);
  ok("fertig: genau ein Dokument art=vertrag, dokument_id gesetzt", [1, "vertrag", "application/pdf", true, true], [T.schueler_dokumente.length, d.art, d.mime, vertrag().dokument_id === d.id, d.groesse === dokDatei().length]);
  const m = MAILS[0];
  ok("Mail: eine, an die Adresse aus dem Vertrag, Antwort an die Fahrschule, Betreff ohne Namen", [1, ["mia@example.org"], "info@example.org", "Dein Ausbildungsvertrag", "Fahrschule Muster <termine@fahr-akademie.info>"], [MAILS.length, m.to, m.reply_to, m.subject, m.from]);
  ok("Mail: Anhang ist das abgelegte PDF, Link des Schülers steht drin", [true, true], [Buffer.from(m.attachments[0].content, "base64").equals(Buffer.from(dokDatei())), m.text.includes("vertrag.html?u=" + TS) && m.html.includes(`<a href="https://serband1995-hue.github.io/Fahrlehrer-Kompass-/vertrag.html?u=${TS}">`)]);
  ok("Mail gemerkt (kopie_an, kopie_am)", ["mia@example.org", true], [vertrag().kopie_an, !!vertrag().kopie_am]);
  const t = text(dokDatei());
  ok("PDF: Protokoll mit Prüfsumme, Weg, „wird gesendet an“", [true, true, true, true], [/Protokoll der Unterschriften/.test(t), t.includes(vertrag().pruefsumme), /Eigener Link/.test(t) && /Im Büro/.test(t), /Kopie per E-Mail\s+wird gesendet an mia@example\.org/.test(t)]); }
ok("Wiederholung nach Netzabbruch → 409 schon, nichts doppelt", [409, "schon", 1, 1], await (async () => { const r = await sign(); return [r.status, r.data.grund, T.schueler_dokumente.length, MAILS.length]; })());
{ const d = await laden();
  ok("laden fertig: nur Stand, keine Vertragsdaten", ["fertig", false, false, false, true, true], [d.stand, "bloecke" in d, "schueler" in d, JSON.stringify(d).includes("Weg 2"), d.kopie, d.widerrufen_am === null]);
  ok("widerruf_bis = 21 Tage nach der letzten Unterschrift", berlinTag(Date.now() + 21 * TAG), d.widerruf_bis);
  const k = await av("kopie", TS);
  ok("av_kopie = das abgelegte PDF", [200, true], [k.status, bytes(k).equals(Buffer.from(dokDatei()))]);
  ok("ansehen nach der Unterschrift → 409", 409, (await av("ansehen", TS)).status);
  ok("Dokument im Papierkorb: Kopie wird byte-gleich neu gebaut", true, await (async () => { T.schueler_dokumente[0].geloescht_am = jetzt(); const r = await av("kopie", TS); T.schueler_dokumente[0].geloescht_am = null; return bytes(r).equals(Buffer.from(dokDatei())); })());
  versatz = 31 * TAG;
  ok("nach 30 Tagen kein Download mehr (410), laden sagt kopie:false", [410, false, null], [(await av("kopie", TS)).status, (await laden()).kopie, (await laden()).widerruf_bis]);
  versatz = 0; }

// ---------- 4) Ankreuzfeld „früher beginnen“ nur, wenn gewählt ----------
const kreuze = (b) => (b.toString("latin1").match(/ l [\d.]+ [\d.]+ l S\n/g) || []).length;
{ neu(); await sign(TS, { sofort_beginn: false }); const ohne = kreuze(Buffer.from(dokDatei()));
  neu(); await sign(TS, { sofort_beginn: true }); const mit = kreuze(Buffer.from(dokDatei()));
  ok("Haken „Beginn vor Ende der 14 Tage“ steht nur im PDF, wenn gewählt", [1, true], [mit - ohne, zeile("schueler").sofort_beginn]); }

// ---------- 5) Minderjährig, zwei Eltern ----------
neu(MINDER());
{ const r = await sign(TS);
  ok("Schüler zuerst: nicht fertig, andere mit Stand, keine Mail, nichts in der Akte", [200, false, null, [true, false, false], 0, 0], [r.status, r.data.fertig, r.data.mail, r.data.andere.map((a) => a.da), MAILS.length, T.schueler_dokumente.length]);
  const d = await laden(TS);
  ok("laden schon: nur andere, keine Vertragsdaten", ["schon", 3, false, false, false], [d.stand, d.andere.length, "bloecke" in d, "pruefsumme" in d, JSON.stringify(d).includes("Weg 2")]);
  ok("ansehen nach eigener Unterschrift → 409", 409, (await av("ansehen", TS)).status);
  ok("Kopie erst, wenn alle da sind", 409, (await av("kopie", TS)).status);
  const e = await laden(TE);
  ok("Elternteil: offen, Rolle eltern, die Sofort-Frage bekommen bei Minderjährigen die Eltern", ["offen", "eltern", "Erika Muster", true, vertrag().pruefsumme], [e.stand, e.rolle, e.name, e.sofort_frage, e.pruefsumme]);
  const [a, b] = await Promise.all([sign(TE), sign(TE2)]);
  ok("zwei gleichzeitige letzte Unterschriften: beide ok, genau eine schließt ab", [200, 200, 1], [a.status, b.status, [a, b].filter((x) => x.data.fertig).length]);
  ok("genau ein Dokument, eine Datei, eine Mail", [1, 1, 1], [T.schueler_dokumente.length, pfadeFertig().length, MAILS.length]);
  ok("Eltern zuletzt: kein Link (Token) in der Mail, aber der Hinweis auf den Weg", [false, true], [[TS, TE, TE2].some((t) => JSON.stringify(MAILS[0]).includes(t)), /Link, den du zum Unterschreiben bekommen hast/.test(MAILS[0].text)]);
  const t = text(dokDatei());
  ok("PDF: beide Eltern mit Namen", [true, true, true], [/Gesetzliche Vertretung 1/.test(t), /Erika Muster/.test(t), /Emil Muster/.test(t)]);
  ok("Elternteil darf die Kopie laden", 200, (await av("kopie", TE2)).status);
  if (process.env.VERTRAG_PDF_AUS) writeFileSync(process.env.VERTRAG_PDF_AUS, dokDatei()); }

{ const kreuz = async (e1, e2, kind) => { neu(MINDER()); await sign(TS, { sofort_beginn: kind }); await sign(TE, { sofort_beginn: e1 }); await sign(TE2, { sofort_beginn: e2 }); return kreuze(Buffer.from(dokDatei())); };
  const ohne = await kreuz(false, false, false);
  ok("Minderjährig: der Haken „sofort beginnen“ steht nur, wenn alle Eltern zustimmen, nie allein vom Kind", [0, 0, 1], [await kreuz(false, false, true) - ohne, await kreuz(true, false, true) - ohne, await kreuz(true, true, false) - ohne]); }
ok("Name in fremder Schrift: fehlt, statt als „????“ gedruckt; polnisch und türkisch gehen", [true, false], [A.fehlt(A.leseVertrag(INHALT({ schueler: { ...INHALT().schueler, nachname: "Иванов" } }))).some((x) => /lateinischen/.test(x)), A.fehlt(A.leseVertrag(INHALT({ schueler: { ...INHALT().schueler, nachname: "Łukasiewicz-Çağlar" } }))).some((x) => /lateinischen/.test(x))]);

// ---------- 6) Stände, in denen nicht (mehr) unterschrieben wird ----------
const stand = async (vor, inhalt) => { neu(inhalt); const d0 = await laden(); await vor(); const d = await laden(); const r = await av("unterschreiben", TS, { unterschrift: SIG, gelesen: true, pruefsumme: d0.pruefsumme }); return [d.stand, "bloecke" in d, r.status, r.data.grund, zeile("schueler").bild]; };
ok("Link abgelaufen", ["abgelaufen", false, 410, "abgelaufen", null], await stand(() => { zeile("schueler").gueltig_bis = new Date(Date.now() - 1000).toISOString(); }));
ok("Vertrag ersetzt / abgebrochen", ["zu", false, 409, "zu", null], await stand(() => { vertrag().status = "ersetzt"; }));
ok("Schüler im Archiv", ["zu", false, 409, "zu", null], await stand(() => { T.schueler[0].inaktiv_seit = "2026-12-01"; }));
ok("Schüler gelöscht", ["zu", false, 409, "zu", null], await stand(() => { T.schueler[0].status = "geloescht"; }));
ok("Schüler ganz weg", ["zu", false, 409, "zu", null], await stand(() => { T.schueler = []; }));
ok("Textfassung inzwischen geändert", ["zu", false, 409, "zu", null], await stand(() => { vertrag().fassung = "alt"; }));
ok("gespeicherte Prüfsumme passt nicht mehr zum Text", ["zu", false, 409, "zu", null], await stand(() => { vertrag().pruefsumme = "e".repeat(64); }));
ok("Vertrag samt Links gelöscht → 404", 404, await (async () => { neu(); T.vertrag_unterschriften = []; return (await av("laden", TS)).status; })());
ok("zwischen Prüfen und Speichern schon unterschrieben (Datenbank sagt „schon“)", [409, "schon"], await (async () => { neu(); const p = (await laden()).pruefsumme; S.vorRpc = () => { Object.assign(zeile("schueler"), { bild: SIG, am: jetzt() }); }; const r = await av("unterschreiben", TS, { unterschrift: SIG, gelesen: true, pruefsumme: p }); return [r.status, r.data.grund]; })());

// ---------- 7) Ablage oder Mail scheitern, das Büro holt nach ----------
const ablegen = (jwt = "jwt-bu", id = V) => rufe({ action: "av_ablegen", vertrag_id: id }, jwt);
neu();
ok("Mail scheitert: Unterschrift gilt, mail=fehler, nichts von Resend im Browser", [200, true, "fehler", null, null, false], await (async () => { resendOk = false; const r = await sign(); return [r.status, r.data.fertig, r.data.mail, vertrag().kopie_am, vertrag().kopie_an, JSON.stringify(r.data).includes("interner-resend-text")]; })());
ok("Büro holt die Kopie nach (ohne Link), Ablage nicht doppelt", [200, "gesendet", 1, 1, false], await (async () => { resendOk = true; const r = await ablegen(); return [r.status, r.data.mail, MAILS.length, T.schueler_dokumente.length, JSON.stringify(MAILS).includes(TS)]; })());
ok("noch einmal: keine zweite Mail, kein zweites Dokument", ["gesendet", 1, 1], await (async () => { const r = await ablegen(); return [r.data.mail, MAILS.length, T.schueler_dokumente.length]; })());
neu();
ok("Ablage scheitert: Unterschrift gilt, Mail geht trotzdem", [200, true, "gesendet", 0, null], await (async () => { S.fehlerUpload = (p) => !p.endsWith("-ohne-unterschrift.pdf"); const r = await sign(); return [r.status, r.data.fertig, r.data.mail, T.schueler_dokumente.length, vertrag().dokument_id]; })());
ok("Ablage fehlt weiter → 409 mit Grund", [409, "ablage_fehlt"], await (async () => { const r = await ablegen(); return [r.status, r.data.grund]; })());
ok("zwei gleichzeitige Nachholer: genau ein Dokument, keine zweite Mail", [200, 200, 1, 1, 1], await (async () => { S.fehlerUpload = null; const [a, b] = await Promise.all([ablegen(), ablegen()]); return [a.status, b.status, T.schueler_dokumente.length, pfadeFertig().length, MAILS.length]; })());
ok("Dokument im Papierkorb → neues, wieder nur eines auch bei zwei Aufrufen", [2, 2, true], await (async () => { T.schueler_dokumente[0].geloescht_am = jetzt(); await Promise.all([ablegen(), ablegen()]); return [T.schueler_dokumente.length, pfadeFertig().length, vertrag().dokument_id === T.schueler_dokumente[1].id]; })());
neu();
ok("Mail gleichzeitig nachholen: nur eine", 1, await (async () => { resendOk = false; await sign(); resendOk = true; await Promise.all([ablegen(), ablegen()]); return MAILS.length; })());
ok("Schüler gelöscht: keine Ablage in fremde Akte, klare Meldung", [409, "kein_schueler"], await (async () => { neu(); S.fehlerUpload = (p) => !p.endsWith("-ohne-unterschrift.pdf"); await sign(); S.fehlerUpload = null; T.schueler = []; const r = await ablegen(); return [r.status, r.data.grund]; })());
neu(INHALT({ weg: "vor_ort", schueler: { ...INHALT().schueler, email: "" } }));
ok("vor Ort ohne E-Mail: keine_adresse (für das Büro gemerkt), Protokoll sagt das, kein Widerrufsteil", ["keine_adresse", 0, true, false, false, ""], await (async () => { const d = await laden(); const r = await sign(); const t = text(dokDatei()); return [r.data.mail, MAILS.length, /keine E-Mail-Adresse hinterlegt/.test(t), /Widerrufsbelehrung/.test(t), d.sofort_frage, vertrag().kopie_an]; })());

// ---------- 8) Widerruf ----------
const wider = (extra = {}, u = TS) => av("widerruf", u, { name: "Mia Muster", email: "mia@example.org", bestaetigt: true, ...extra });
neu();
ok("Widerruf vor dem Vertrag → 409 zu", [409, "zu"], await (async () => { const r = await wider(); return [r.status, r.data.grund]; })());
await sign(); MAILS = [];
ok("Widerruf: Angaben fehlen → 400", [400, 400, 400, 400], [(await wider({ bestaetigt: false })).status, (await wider({ name: "M" })).status, (await wider({ name: "x".repeat(121) })).status, (await wider({ email: "kein" })).status]);
{ const r = await wider({ name: 'Mia <img src=x> "M" https://boese.example' });
  ok("Widerruf angenommen", [200, true, false, "gesendet"], [r.status, r.data.ok, r.data.schon, r.data.mail]);
  const [k, f] = MAILS;
  ok("Eingangsbestätigung: an die angegebene Adresse, Datum und Uhrzeit, Erklärung", [["mia@example.org"], true, true], [k.to, /eingegangen/.test(k.text) && /\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2} Uhr/.test(k.text), /Ich widerrufe den Ausbildungsvertrag vom 23\.12\.2026/.test(k.text)]);
  ok("Mail an die Fahrschule, Antwort an den Kunden", [["info@example.org"], "mia@example.org", true], [f.to, f.reply_to, /Mia Muster/.test(f.text)]);
  ok("Eingaben sind HTML-sicher und werden nicht anklickbar", [false, true, false], [k.html.includes("<img"), k.html.includes("&lt;img"), k.html.includes('href="https://boese')]);
  ok("keine Aussage zur Wirksamkeit", false, /wirksam/.test(k.text));
  const zwei = await wider();
  ok("zweiter Klick: schon, gleiche Zeit, keine zweite Mail", [true, true, 2, 1], [zwei.data.schon, zwei.data.am === r.data.am, MAILS.length, T.aufgaben.length]);
  const d = await laden();
  ok("laden widerrufen: Zeit, kein Widerrufsknopf, keine Vertragsdaten", ["widerrufen", true, null, false], [d.stand, d.widerrufen_am === r.data.am, d.widerruf_bis, "bloecke" in d]);
  ok("Kopie auch nach dem Widerruf", 200, (await av("kopie", TS)).status); }
{ neu(); await sign(); MAILS = []; resendOk = false; const r = await wider(); const l1 = (await laden()).bestaetigt, b1 = (await ablegen()).data.mail;
  ok("Widerruf-Mail scheitert: Widerruf gilt, aber ehrlich „fehler“, auch beim Nachholen im Büro", [true, "fehler", false, "fehler", null], [r.data.ok, r.data.mail, l1, b1, vertrag().widerruf_bestaetigt_am]);
  resendOk = true; MAILS = []; const n = await av("widerruf", TS, { bestaetigt: true, name: "Wer Anders", email: "boese@example.org" });
  ok("Noch einmal schicken: an die beim Widerruf eingetragene Adresse, mit der ersten Uhrzeit, Fahrschule nicht noch einmal", [true, "gesendet", r.data.am, 1, ["mia@example.org"], true], [n.data.schon, n.data.mail, n.data.am, MAILS.length, MAILS[0].to, (await laden()).bestaetigt]);
  await wider(); await ablegen(); ok("Danach keine weitere Mail", 1, MAILS.length); }
{ neu(); await sign(); resendOk = false; await wider(); await wider(); resendOk = true; MAILS = []; const b = await ablegen(); ok("Büro holt die Bestätigung nach", ["gesendet", 1, ["mia@example.org"]], [b.data.mail, MAILS.length, MAILS[0].to]); }
{ neu(MINDER()); await sign(TS); const r = await wider(); const k = await laden(), e = await laden(TE);
  ok("Früher Widerruf (Eltern fehlen noch): gilt, neu geladen gibt es keine Kopie, der Eltern-Link unterschreibt nichts mehr", [200, "widerrufen", false, 409, "widerrufen", false, 409], [r.status, k.stand, k.kopie, (await av("kopie", TS)).status, e.stand, e.kopie, (await sign(TE)).status]); }
ok("Widerruf nach 21 Tagen → 409 frist", [409, "frist"], await (async () => { neu(); await sign(); versatz = 23 * TAG; const r = await wider(); versatz = 0; return [r.status, r.data.grund]; })());
ok("vor Ort unterschrieben: kein Widerruf über die Seite", [409, "zu", null], await (async () => { neu(INHALT({ weg: "vor_ort" })); await sign(); const r = await wider(); return [r.status, r.data.grund, (await laden()).widerruf_bis]; })());

// ---------- 9) Büro ----------
const pdf = (jwt = "jwt-bu") => rufe({ action: "av_pdf", vertrag_id: V }, jwt);
neu();
ok("av_pdf offen: Querschrift NOCH NICHT UNTERSCHRIEBEN, kein Protokoll", [200, true, false], await (async () => { const r = await pdf(); const t = text(bytes(r)); return [r.status, /NOCH NICHT UNTERSCHRIEBEN/.test(t), /Protokoll der Unterschriften/.test(t)]; })());
ok("av_ablegen vor der letzten Unterschrift → 409", 409, (await ablegen()).status);
await sign();
ok("av_pdf unterschrieben: das abgelegte Original", [200, true], await (async () => { const r = await pdf(); return [r.status, bytes(r).equals(Buffer.from(dokDatei()))]; })());
ok("Abgelegtes PDF ausgetauscht: fällt auf, geliefert wird wieder das echte", [true, false, true], await (async () => { const p = "schueler-dokumente/" + T.schueler_dokumente[0].pfad, echt = S.dateien[p]; const d0 = Buffer.from(dokDatei()); S.dateien[p] = Buffer.from("%PDF-falsch"); const r = await pdf(); S.dateien[p] = echt; return [/^[0-9a-f]{64}$/.test(vertrag().pdf_summe), bytes(r).toString("latin1").includes("falsch"), bytes(r).equals(d0)]; })());
ok("… auch nach späterer Textänderung", [200, true], await (async () => { vertrag().fassung = "alt"; const r = await pdf(); vertrag().fassung = A.VERTRAG_FASSUNG; return [r.status, bytes(r).equals(Buffer.from(dokDatei()))]; })());
ok("… ohne Original und mit anderem Text: lieber nichts als ein falsches Dokument", [409, "fassung"], await (async () => { T.schueler_dokumente[0].geloescht_am = jetzt(); vertrag().fassung = "alt"; const r = await pdf(); vertrag().fassung = A.VERTRAG_FASSUNG; T.schueler_dokumente[0].geloescht_am = null; return [r.status, r.data.grund]; })());
ok("Büro: ohne Anmeldung, Fahrlehrer, fremde Fahrschule", [403, 403, 404, 403, 403, 404], [(await pdf(null)).status, (await pdf("jwt-fl")).status, (await pdf("jwt-bub")).status, (await ablegen(null)).status, (await ablegen("jwt-fl")).status, (await ablegen("jwt-bub")).status]);
ok("av_ablegen: Papiervertrag → 409, Unsinn → 404", [409, 404, 404], await (async () => { const a = (await ablegen("jwt-bu", "x")).status, b = (await ablegen("jwt-bu", null)).status; vertrag().weg = "papier"; const c = (await ablegen()).status; return [c, a, b]; })());

// ---------- 10) Datenschutz ----------
const alles = ANTWORTEN.join("\n") + LOG.join("\n");
ok("kein Token und kein Hash in Antworten oder Protokollen", false, [TS, TE, TE2].some((t) => alles.includes(t) || alles.includes(sha(t))));
ok("Protokolle ohne Namen und E-Mail", false, /Muster|@example/.test(LOG.join("\n")));
ok("lange Querschrift bleibt auf der Seite", true, P.breite("NOCH NICHT UNTERSCHRIEBEN", Math.floor(700 / P.breite("NOCH NICHT UNTERSCHRIEBEN", 1, true)), true) <= 700);

console.log(bad ? `\n${bad} Abweichung(en) von ${anzahl}` : `\nAlles in Ordnung (${anzahl})`);
process.exit(bad ? 1 : 0);
