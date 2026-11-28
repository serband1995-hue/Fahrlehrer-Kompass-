// W31 Lernschleife: Client-Kern lernschleife.js (ohne Oberfläche) mit Mock statt echter Akademie.
// Prüft: Idempotenz-Schlüssel (einmal erzeugt, dauerhaft gespeichert, bei Wiederholung gleich), Offline-Warteschlange
// (Netz weg / 5xx / Anmeldung abgelaufen = später erneut), Fehlercodes -> Ampel und Satz, Frist „nächste Fahrstunde“,
// Aufbereitung des Stands (überfällig).
// Aufruf: node scripts/lernschleife-test.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const L = require("../lernschleife.js");
let ok = 0, fehler = 0;
const pruefe = (id, text, r) => { if (r === true) { ok++; console.log(`ok  ${id} ${text}`); } else { fehler++; console.log(`FEHLER  ${id} ${text}: ${r}`); } };
const j = (x) => JSON.stringify(x);

function speicher(start) { const m = new Map(start ? [[L.SPEICHER_KEY, start]] : []); return { m, get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, v) }; }
let uuidNr = 0; const zufall = () => `00000000-0000-4000-8000-${String(++uuidNr).padStart(12, "0")}`;
let uhr = Date.parse("2026-11-28T10:00:00");
const jetzt = () => uhr;
// Mock-Akademie hinter der Brücke: merkt sich Schlüssel wie die Akademie (gleicher Schlüssel -> wiederholt)
function akademie(plan) {
  const gesehen = new Map(), rufe = [];
  return { rufe, senden: async (p) => {
    rufe.push(JSON.parse(JSON.stringify(p)));
    const schritt = plan.length ? plan.shift() : "ok";
    if (schritt === "netz") return { status: 0, body: null };
    if (schritt === "wurf") throw new Error("offline");
    if (typeof schritt === "object") return schritt;
    if (gesehen.has(p.idempotenz_schluessel)) return { status: 200, body: { ok: true, auftrag_id: gesehen.get(p.idempotenz_schluessel), wiederholt: true, hinweis: "schon_angelegt" } };
    const id = "auf-" + (gesehen.size + 1); gesehen.set(p.idempotenz_schluessel, id);
    return { status: 200, body: { ok: true, auftrag_id: id, wiederholt: false, status: "offen", zuordnung: "eindeutig", push_gesendet_an: 1 } };
  } };
}
const INH = { kompass_schueler_id: "s-1", video_id: "vid_1", grund: "abstand", satz: "Mehr\nAbstand", faellig_am: "2026-12-03" };

// --- Idempotenz und Warteschlange ---
{
  const sp = speicher(), ak = akademie(["netz", { status: 503, body: { ok: false, error: "datenbankfehler" } }, "wurf"]);
  const ws = L.warteschlange({ speicher: sp, senden: ak.senden, jetzt, zufall });
  const m1 = await ws.auftragGeben(INH);
  pruefe("W1", "Netz weg: gelb, „wird später geschickt“, nicht „nicht geschickt“", m1.ampel === "gelb" && /später/.test(m1.text) && !/Nicht geschickt/.test(m1.text) || j(m1));
  const gesp = JSON.parse(sp.m.get(L.SPEICHER_KEY));
  pruefe("W2", "Auftrag samt Schlüssel dauerhaft gespeichert", gesp.offen.length === 1 && gesp.offen[0].schluessel === m1.schluessel && /^kmp-[0-9a-f-]{36}$/.test(m1.schluessel) || j(gesp));
  pruefe("W3", "Satz bereinigt gespeichert und gesendet", ak.rufe[0].satz === "Mehr Abstand" || j(ak.rufe[0]));
  let r = await ws.abarbeiten();
  pruefe("W4", "vor Ablauf der Wartezeit kein neuer Versuch", r.length === 0 && ak.rufe.length === 1 || ak.rufe.length);
  uhr += 31000; r = await ws.abarbeiten();
  pruefe("W5", "503: bleibt in der Warteschlange", ws.offene().length === 1 && r[0].meldung.aktion === "wiederholen" || j(r));
  uhr += 61000; await ws.abarbeiten();
  pruefe("W6", "Ausnahme beim Senden = Netzfehler, bleibt", ws.offene().length === 1 || ws.offene().length);
  // App neu gestartet: neue Warteschlange auf demselben Speicher
  const ws2 = L.warteschlange({ speicher: sp, senden: ak.senden, jetzt, zufall });
  uhr += 10 * 60000; r = await ws2.abarbeiten();
  pruefe("W7", "nach Neustart: derselbe Schlüssel bei jedem Versuch", new Set(ak.rufe.map((x) => x.idempotenz_schluessel)).size === 1 && ak.rufe.length === 4 || j(ak.rufe.map((x) => x.idempotenz_schluessel)));
  pruefe("W8", "angekommen: grün, aus der Warteschlange, Ergebnis gemerkt", r[0].meldung.ampel === "gruen" && ws2.offene().length === 0 && ws2.ergebnisse()[0].auftrag_id === "auf-1" || j(r));
  pruefe("W9", "Ergebnis ohne Namen/Satz (nur Kennung, Ampel, Text)", !j(ws2.ergebnisse()).includes("Abstand") || j(ws2.ergebnisse()));
}
{
  // Antwort ging verloren (Akademie hat angelegt, Kompass sah Netzfehler): zweiter Versuch -> wiederholt, kein zweiter Auftrag
  const ak = akademie([]);
  const orig = ak.senden; let erst = true;
  const senden = async (p) => { const a = await orig(p); if (erst) { erst = false; return { status: 0, body: null }; } return a; };
  const ws = L.warteschlange({ speicher: speicher(), senden, jetzt, zufall });
  await ws.auftragGeben(INH); uhr += 31000; const r = await ws.abarbeiten();
  pruefe("I1", "verlorene Antwort: Wiederholung mit gleichem Schlüssel -> „ist angekommen“, ein Auftrag", r[0].meldung.ampel === "gruen" && /angekommen/.test(r[0].meldung.text) && ak.rufe.length === 2 && ak.rufe[0].idempotenz_schluessel === ak.rufe[1].idempotenz_schluessel || j(r));
}
{
  const ak = akademie(["netz"]);
  const ws = L.warteschlange({ speicher: speicher(), senden: ak.senden, jetzt, zufall });
  const a = await ws.auftragGeben(INH);
  const b = await ws.auftragGeben({ ...INH });
  pruefe("I2", "Doppeltipp mit gleichem Inhalt: kein zweiter Eintrag, gleicher Schlüssel", ws.offene().length === 0 && a.schluessel === b.schluessel && new Set(ak.rufe.map((x) => x.idempotenz_schluessel)).size === 1 || j([a, b, ws.offene()]));
  const c = await ws.auftragGeben({ ...INH, grund: "spiegel" });
  pruefe("I3", "anderer Inhalt: neuer Schlüssel", c.schluessel !== a.schluessel || "gleich");
}
{
  const ak = akademie([{ status: 409, body: { ok: false, error: "idempotenz_konflikt" } }]);
  const ws = L.warteschlange({ speicher: speicher(), senden: ak.senden, jetzt, zufall });
  const m = await ws.auftragGeben(INH);
  pruefe("I4", "idempotenz_konflikt: neuer Schlüssel und sofort erneut gesendet", ak.rufe.length === 2 && ak.rufe[0].idempotenz_schluessel !== ak.rufe[1].idempotenz_schluessel && m.ampel === "gruen" || j([m, ak.rufe.map((x) => x.idempotenz_schluessel)]));
  const ak2 = akademie([{ status: 409, body: { ok: false, error: "idempotenz_konflikt" } }, { status: 409, body: { ok: false, error: "idempotenz_konflikt" } }]);
  const ws2 = L.warteschlange({ speicher: speicher(), senden: ak2.senden, jetzt, zufall });
  const m2 = await ws2.auftragGeben(INH);
  pruefe("I5", "zweiter Konflikt: rot, keine Endlosschleife", m2.ampel === "rot" && ak2.rufe.length === 2 && ws2.offene().length === 0 || j(m2));
}
{
  const ak = akademie([{ status: 401, body: { ok: false, error: "nicht_eingeloggt" } }]);
  const ws = L.warteschlange({ speicher: speicher(), senden: ak.senden, jetzt, zufall });
  const m = await ws.auftragGeben(INH);
  pruefe("Q1", "Anmeldung abgelaufen: gelb, wartet", m.ampel === "gelb" && ws.offene().length === 1 || j(m));
  uhr += 31000; await ws.abarbeiten();
  pruefe("Q2", "nach neuer Anmeldung geht er raus", ws.offene().length === 0 || ws.offene().length);
}
{
  const ak = akademie([{ status: 400, body: { ok: false, error: "video_unbekannt" } }]);
  const ws = L.warteschlange({ speicher: speicher(), senden: ak.senden, jetzt, zufall });
  const m = await ws.auftragGeben(INH);
  pruefe("Q3", "4xx: rot, endgültig, nicht wiederholt", m.ampel === "rot" && ws.offene().length === 0 && /nicht \(mehr\)/.test(m.text) || j(m));
}
{
  const ak = akademie(Array(50).fill("netz"));
  const ws = L.warteschlange({ speicher: speicher(), senden: ak.senden, jetzt, zufall });
  await ws.auftragGeben(INH);
  for (let i = 0; i < 12; i++) { uhr += 31 * 60000; await ws.abarbeiten(); }
  const n = ak.rufe.length; uhr += 29 * 60000; await ws.abarbeiten();
  pruefe("Q4", "Wartezeit wächst bis höchstens 30 Minuten", ak.rufe.length === n || "zu früh");
  uhr += 15 * 86400000; const r = await ws.abarbeiten();
  pruefe("Q5", "nach 14 Tagen ohne Verbindung: rot, aus der Warteschlange", r[0].meldung.ampel === "rot" && ws.offene().length === 0 || j(r));
}
{
  // Speicher kaputt (privates Fenster): Auftrag geht trotzdem raus
  uhr = Date.parse("2026-11-28T10:00:00");
  const kaputt = { get: () => { throw new Error("x"); }, set: () => { throw new Error("x"); } };
  const ws = L.warteschlange({ speicher: kaputt, senden: akademie([]).senden, jetzt, zufall });
  const m = await ws.auftragGeben(INH);
  pruefe("Q6", "ohne Speicher: trotzdem gesendet, Hinweis speicher_kaputt", m.ampel === "gruen" && m.speicher_kaputt === true || j(m));
}
{
  // Speicher voll (Richter 1): set wirft, get liefert einen alten Stand -> der neue Auftrag geht trotzdem genau einmal raus
  uhr = Date.parse("2026-11-28T10:00:00");
  const alt = JSON.stringify({ offen: [], ergebnisse: [{ schluessel: "kmp-alt-0000001", kompass_schueler_id: "s-9", ampel: "gruen", text: "alt", zeit: uhr }] });
  const voll = { get: () => alt, set: () => { throw new Error("QuotaExceededError"); } };
  const ak = akademie([]);
  const ws = L.warteschlange({ speicher: voll, senden: ak.senden, jetzt, zufall });
  const m = await ws.auftragGeben(INH);
  pruefe("Q6b", "Speicher voll mit altem Stand: Auftrag einmal gesendet, grün", ak.rufe.length === 1 && m.ampel === "gruen" && m.speicher_kaputt === true || j({ rufe: ak.rufe.length, m }));
}
{
  // gleichzeitiges Abarbeiten: kein doppeltes Senden
  let offen = null; const rufe = [];
  const senden = (p) => { rufe.push(p); return new Promise((res) => { offen = () => res({ status: 200, body: { ok: true, auftrag_id: "x" } }); }); };
  const ws = L.warteschlange({ speicher: speicher(), senden, jetzt, zufall });
  const p1 = ws.auftragGeben(INH); await new Promise((r) => setTimeout(r, 5));
  const p2 = ws.abarbeiten(); offen(); await p1; await p2;
  pruefe("Q7", "zweiter Lauf wartet auf den ersten: einmal gesendet", rufe.length === 1 || rufe.length);
}
{
  const ws = L.warteschlange({ speicher: speicher(), senden: akademie([]).senden, jetzt, zufall });
  for (const [id, o, code] of [["V1", { grund: "quatsch" }, "Programm"], ["V2", { satz: "x".repeat(141) }, "140"], ["V3", { grund: "sonstiges", satz: "" }, "Satz"], ["V4", { faellig_am: "2026-11-27" }, "Frist"], ["V5", { tag_id: "x" }, "Programm"]]) {
    const m = await ws.auftragGeben({ ...INH, ...o });
    pruefe(id, "ungültig vor dem Senden abgewiesen (" + code + ")", m.ampel === "rot" && m.schluessel === null && ws.offene().length === 0 && m.text.includes(code === "Programm" ? "Fehler im Kompass" : code) || j(m));
  }
}

// --- Meldungen (Abschnitt 8) ---
const M = (st, b) => L.meldung(st, b);
const fall = [
  ["M1", 200, { ok: true, zuordnung: "eindeutig" }, "gruen", "fertig"],
  ["M2", 200, { ok: true, geparkt: true, grund: "kein_zugang", zuordnung: "geparkt" }, "gelb", "fertig"],
  ["M3", 200, { ok: true, geparkt: true, grund: "zugang_gesperrt" }, "gelb", "fertig"],
  ["M4", 200, { ok: true, wiederholt: true }, "gruen", "fertig"],
  ["M5", 200, { ok: true, hinweis: "cooldown_aktiv" }, "gruen", "fertig"],
  ["M6", 401, { ok: false, error: "unauthorized" }, "rot", "wiederholen"],
  ["M7", 400, { ok: false, error: "fahrlehrer_unbekannt" }, "rot", "fertig"],
  ["M8", 403, { ok: false, error: "schueler_ohne_fahrlehrer" }, "rot", "fertig"],
  ["M9", 403, { ok: false, error: "fahrlehrer_stimmt_nicht" }, "rot", "fertig"],
  ["M10", 409, { ok: false, error: "zuordnung_unklar", grund: "telefon_mehrdeutig" }, "rot", "fertig"],
  ["M11", 409, { ok: false, error: "zu_viele_offene_auftraege" }, "gelb", "fertig"],
  ["M12", 409, { ok: false, error: "idempotenz_konflikt" }, "gelb", "neuer_schluessel"],
  ["M13", 500, { ok: false, error: "auftrag_speichern_fehlgeschlagen" }, "gelb", "wiederholen"],
  ["M14", 504, { ok: false, error: "akademie_zeitueberschreitung" }, "gelb", "wiederholen"],
  ["M15", 0, null, "gelb", "wiederholen"],
  ["M16", 400, { ok: false, error: "faellig_am_ungueltig" }, "rot", "fertig"],
  ["M17", 404, { ok: false, error: "schueler_nicht_gefunden" }, "rot", "fertig"],
  ["M18", 403, { ok: false, error: "nicht_zustaendig" }, "rot", "fertig"],
  ["M19", 418, { ok: false, error: "ganz_neu" }, "rot", "fertig"],
  ["M20", 500, { ok: false, error: "secret_nicht_konfiguriert" }, "rot", "wiederholen"],
  ["M21", 429, { ok: false, error: "cooldown_aktiv" }, "gelb", "fertig"],
];
for (const [id, st, b, ampel, aktion] of fall) { const m = M(st, b); pruefe(id, `${st} ${b && (b.error || b.grund || "ok")} -> ${ampel}/${aktion}`, m.ampel === ampel && m.aktion === aktion && m.text.length > 5 || j(m)); }
pruefe("M22", "Meldungen ohne Fachwörter (kein „error“, „HTTP“, „Code“)", fall.every(([, st, b]) => !/error|HTTP|Code|null|undefined/.test(M(st, b).text)) || "Fachwort");
pruefe("M23", "Texte der Spezifikation", M(409, { error: "zuordnung_unklar" }).text.includes("In der Akademie nicht eindeutig zugeordnet".slice(3)) && M(400, { error: "fahrlehrer_unbekannt" }).text.includes("Akademie-Kürzel fehlt. Bitte in der Akademie hinterlegen.") || "anders");

// --- Frist: nächste Fahrstunde ---
{
  const J = new Date("2026-11-28T10:00:00");
  const ls = [
    { sid: "s-1", date: "2026-11-28", von: "09:00", art: "fahrstunde" },                 // heute schon vorbei
    { sid: "s-1", date: "2026-11-29", von: "08:00", art: "fahrstunde", status: "abgebrochen" },
    { sid: "s-1", date: "2026-11-30", von: "08:00", art: "fahrstunde", status: "nicht erschienen" },
    { sid: "s-1", date: "2026-12-01", von: "08:00", art: "pruefung" },
    { sid: "s-1", date: "2026-12-02", von: "08:00", art: "block" },
    { sid: "s-2", date: "2026-12-01", von: "08:00", art: "fahrstunde" },
    { sid: "s-1", date: "2026-12-05", von: "18:00", art: "nacht" },
    { sid: "s-1", date: "2026-12-04", von: "08:00", art: "sonder", geloescht: true },
    { sid: "s-1", date: "2026-12-09", von: "08:00", art: "fahrstunde" },
  ];
  pruefe("N1", "nächste echte Fahrt (Nachtfahrt 05.12.)", L.naechsteFahrstunde(ls, "s-1", J) === "2026-12-05" || L.naechsteFahrstunde(ls, "s-1", J));
  pruefe("N2", "heute später zählt", L.naechsteFahrstunde([{ sid: "s-1", date: "2026-11-28", von: "10:30", art: "sonder" }], "s-1", J) === "2026-11-28" || "nein");
  pruefe("N3", "nach 180 Tagen: keine Frist", L.naechsteFahrstunde([{ sid: "s-1", date: "2027-05-28", von: "10:30" }], "s-1", J) === null || "falsch");
  pruefe("N4", "genau 180 Tage: ja; Art fehlt = Fahrstunde", L.naechsteFahrstunde([{ sid: "s-1", date: "2027-05-27", von: "10:30" }], "s-1", J) === "2027-05-27" || "falsch");
  pruefe("N5", "ohne Termine: null", L.naechsteFahrstunde([], "s-1", J) === null && L.naechsteFahrstunde(null, "s-1", J) === null || "falsch");
  pruefe("N6", "Vorschlag besteht die Prüfung der Frist", L.auftragPruefen({ ...INH, faellig_am: L.naechsteFahrstunde(ls, "s-1", J) }, J) === null || "abgewiesen");
}

// --- Stand aufbereiten ---
{
  const s = L.standAufbereiten({ ok: true, auftraege_moeglich: true, auftraege: [
    { id: "a", grund: "abstand", status: "angesehen", faellig_am: "2026-11-27" },
    { id: "b", grund: "abstand", status: "erledigt", faellig_am: "2026-11-01" },
    { id: "c", grund: "kreisverkehr", status: "offen", faellig_am: "2026-11-28" },
    { id: "d", grund: "neu", status: "komisch" }] }, new Date("2026-11-28T10:00:00"));
  pruefe("S1", "überfällig nur, wenn Frist vorbei und nicht erledigt", j(s.auftraege.map((a) => a.ueberfaellig)) === j([true, false, false, false]) || j(s.auftraege));
  pruefe("S2", "angesehen heißt „Begonnen“, Unbekanntes = Offen", s.auftraege[0].status_text === "Begonnen" && s.auftraege[3].status_text === "Offen" || j(s.auftraege));
  pruefe("S3", "Knopf nur bei auftraege_moeglich true", s.auftraege_moeglich === true && L.standAufbereiten({ ok: true }).auftraege_moeglich === false || "falsch");
  pruefe("S4", "Hinweis ohne Fahrlehrer", L.standAufbereiten({ auftraege_fehler: "schueler_ohne_fahrlehrer" }).hinweis === "Erst in der Akademie einen Fahrlehrer zuordnen." || "falsch");
  pruefe("S5", "Grund-Text deutsch", s.auftraege[2].grund_text === "Kreisverkehr" || s.auftraege[2].grund_text);
}

// --- Senden über die Brücke (supabase-js-Verhalten) ---
{
  const supa = (erg) => ({ functions: { invoke: async () => erg } });
  let r = await L.sendenUeberBruecke(supa({ data: { ok: true }, error: null }))({});
  pruefe("B1", "Erfolg -> 200", r.status === 200 && r.body.ok === true || j(r));
  r = await L.sendenUeberBruecke(supa({ data: null, error: { name: "FunctionsHttpError", context: { status: 409, json: async () => ({ ok: false, error: "zu_viele_offene_auftraege" }) } } }))({});
  pruefe("B2", "4xx: Status und Antwort aus error.context", r.status === 409 && r.body.error === "zu_viele_offene_auftraege" || j(r));
  r = await L.sendenUeberBruecke(supa({ data: null, error: { name: "FunctionsFetchError", context: new TypeError("x") } }))({});
  pruefe("B3", "Netzfehler -> 0", r.status === 0 || j(r));
  r = await L.sendenUeberBruecke({ functions: { invoke: async () => { throw new Error("weg"); } } })({});
  pruefe("B4", "Ausnahme -> 0", r.status === 0 || j(r));
  let welche = null;
  await L.sendenUeberBruecke({ functions: { invoke: async (f, o) => { welche = [f, o]; return { data: {}, error: null }; } } })({ a: 1 });
  pruefe("B5", "ruft trigger-akademie-push mit dem Auftrag", welche[0] === "trigger-akademie-push" && j(welche[1].body) === j({ a: 1 }) || j(welche));
}
{
  const sp = speicher(JSON.stringify({ offen: [{ schluessel: "kmp-x" }, null, { schluessel: "kmp-yyyyyyyy", inhalt: {} }], ergebnisse: [] }));
  const ak = akademie([]);
  const ws = L.warteschlange({ speicher: sp, senden: ak.senden, jetzt, zufall });
  const r = await ws.abarbeiten();
  pruefe("K2", "kaputte Einträge im Speicher werden nie gesendet", ak.rufe.length === 0 && r.length === 0 && ws.offene().length === 0 || j(ak.rufe));
}
// --- Funde Daten-Prüfer (W31) ---
{
  uhr = Date.parse("2026-11-28T10:00:00");
  let wer = "konto-a";
  const sp = speicher(), ak = akademie(["netz"]);
  const ws = L.warteschlange({ speicher: sp, senden: ak.senden, jetzt, zufall, konto: async () => wer });
  await ws.auftragGeben(INH);
  pruefe("D1", "Eintrag gehört dem Konto", ws.offene()[0]?.konto === "konto-a" || j(ws.offene()));
  wer = "konto-b"; uhr += 31000; let r = await ws.abarbeiten();
  pruefe("D2", "anderes Konto am Gerät: fremder Auftrag wird nicht gesendet und bleibt", r.length === 0 && ak.rufe.length === 1 && ws.offene().length === 1 || j(r));
  wer = null; r = await ws.abarbeiten();
  pruefe("D3", "abgemeldet: nichts gesendet", r.length === 0 && ak.rufe.length === 1 || j(r));
  const m = await ws.auftragGeben({ ...INH, grund: "spiegel" });
  pruefe("D4", "abgemeldet Auftrag geben: rot, nichts gespeichert", m.ampel === "rot" && ws.offene().length === 1 || j(m));
  wer = "konto-a"; r = await ws.abarbeiten();
  pruefe("D5", "wieder Konto A: geht raus", r.length === 1 && r[0].meldung.ampel === "gruen" || j(r));
}
{
  uhr = Date.parse("2026-11-28T10:00:00");
  const ak = akademie(["netz", { status: 400, body: { ok: false, error: "faellig_am_ungueltig" } }]);
  const ws = L.warteschlange({ speicher: speicher(), senden: ak.senden, jetzt, zufall });
  await ws.auftragGeben({ ...INH, faellig_am: "2026-11-29" });
  uhr += 2 * 86400000; const r = await ws.abarbeiten();
  pruefe("D6", "Frist während des Wartens abgelaufen: ohne Frist mit demselben Schlüssel nochmal, kommt an", ak.rufe.length === 3 && !("faellig_am" in ak.rufe[2]) && ak.rufe[2].idempotenz_schluessel === ak.rufe[0].idempotenz_schluessel && r.pop().meldung.ampel === "gruen" && ws.offene().length === 0 || j([r, ak.rufe]));
}
{
  uhr = Date.parse("2026-11-28T10:00:00");
  const ak = akademie(Array(30).fill({ status: 404, body: { ok: false, error: "schueler_unbekannt" } }));
  const ws = L.warteschlange({ speicher: speicher(), senden: ak.senden, jetzt, zufall });
  const m = await ws.auftragGeben(INH);
  pruefe("D7", "Schüler noch nicht in der Cloud: gelb, wartet", m.ampel === "gelb" && ws.offene().length === 1 || j(m));
  uhr += 25 * 3600000; const r = await ws.abarbeiten();
  pruefe("D8", "nach 24 Stunden: rot, aus der Warteschlange", r[0].meldung.ampel === "rot" && ws.offene().length === 0 || j(r));
}
{
  // zwei Tabs: Tab A erledigt den Eintrag, während Tab B noch auf eine Netzfehler-Antwort wartet
  uhr = Date.parse("2026-11-28T10:00:00");
  const sp = speicher();
  const wsA = L.warteschlange({ speicher: sp, senden: akademie([]).senden, jetzt, zufall });
  let freigabe; const langsam = () => new Promise((res) => { freigabe = () => res({ status: 0, body: null }); });
  const wsB = L.warteschlange({ speicher: sp, senden: langsam, jetzt, zufall });
  sp.set(L.SPEICHER_KEY, JSON.stringify({ offen: [{ schluessel: "kmp-tab-0000001", inhalt: { kompass_schueler_id: "s-1", grund: "abstand", video_id: "v" }, erstellt: uhr, versuche: 0, naechster: 0 }], ergebnisse: [] }));
  const pB = wsB.abarbeiten(); await new Promise((r) => setTimeout(r, 5));
  await wsA.abarbeiten(); freigabe(); await pB;
  pruefe("D9", "erledigter Eintrag kommt in Tab B nicht wieder", wsB.offene().length === 0 || j(wsB.offene()));
}
pruefe("D10", "200 ohne ok: nochmal fragen statt wegwerfen", L.meldung(200, { komisch: 1 }).aktion === "wiederholen" || j(L.meldung(200, {})));
pruefe("D11", "404 schueler_unbekannt: wiederholen", L.meldung(404, { ok: false, error: "schueler_unbekannt" }).aktion === "wiederholen" || "nein");
pruefe("G1", "14 Gründe, gleiche Schlüssel wie der Server", L.GRUENDE.length === 14 && L.GRUENDE[13].key === "sonstiges" || L.GRUENDE.length);
pruefe("K1", "Schlüssel 8–100 Zeichen, erlaubte Zeichen", /^[A-Za-z0-9_.:\-]{8,100}$/.test(L.neuerSchluessel()) || L.neuerSchluessel());

console.log(`\n${ok} ok, ${fehler} Fehler`);
process.exit(fehler ? 1 : 0);
