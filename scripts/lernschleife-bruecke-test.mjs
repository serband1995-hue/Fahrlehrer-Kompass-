// W31 Lernschleife: Regeln der Akademie-Brücke (trigger-akademie-push / -fortschritt / -videos) mit Mocks statt echter Akademie.
// Prüft Zuständigkeit, neuen Auftrag (Felder, Grenzen, Fehlercodes), alten Tipp (unverändert), Fortschritt (alt/neu),
// Video-Liste (nur erlaubte Felder), 1:1-Durchreichen von Status und Antwort, Netzfehler -> 502/504.
// Aufruf: node --experimental-strip-types scripts/lernschleife-bruecke-test.mjs
import { bearbeitePush, bearbeiteFortschritt, bearbeiteVideos, akademieRufer, zustaendig, nummernGleich, satzBereinigen, fristGueltig, GRUENDE } from "../supabase/functions/_shared/akademie-bruecke.ts";
let ok = 0, fehler = 0;
const pruefe = (id, text, r) => { if (r === true) { ok++; console.log(`ok  ${id} ${text}`); } else { fehler++; console.log(`FEHLER  ${id} ${text}: ${r}`); } };
const j = (x) => JSON.stringify(x);
const FS = "fs-1", FS2 = "fs-2";
const PROFILE = {
  fl: { id: "u-fl", name: "Fahr Lehrer", slug: "serband", aktiv: true, rolle: "fahrlehrer", fahrschule_id: FS },
  fl2: { id: "u-fl2", name: "Anderer", slug: "anderer", aktiv: true, rolle: "fahrlehrer", fahrschule_id: FS },
  leitung: { id: "u-lt", name: "Leitung", slug: "leitung", aktiv: true, rolle: "fahrschule_admin", fahrschule_id: FS, faehrt_selbst: false },
  buero: { id: "u-bu", name: "Büro", slug: null, aktiv: true, rolle: "buero", fahrschule_id: FS },
  fremd: { id: "u-fr", name: "Fremd", slug: "fremd", aktiv: true, rolle: "fahrschule_admin", fahrschule_id: FS2 },
  gesperrt: { id: "u-ge", name: "X", slug: "x", aktiv: false, rolle: "fahrlehrer", fahrschule_id: FS },
  ohneFs: { id: "u-of", name: "Y", slug: "y", aktiv: true, rolle: "fahrlehrer", fahrschule_id: null },
};
const SCHUELER = {
  "s-1": { id: "s-1", name: "Lena Beispiel", telefon: "0151 23456789", fahrschule_id: FS, fahrlehrer_id: "u-fl", status: "aktiv" },
  "s-ohne-tel": { id: "s-ohne-tel", name: "Tom Muster", telefon: null, fahrschule_id: FS, fahrlehrer_id: "u-fl", status: "aktiv" },
  "s-weg": { id: "s-weg", name: "Weg", telefon: "0151 1111", fahrschule_id: FS, fahrlehrer_id: "u-fl", status: "geloescht" },
  "s-fs2": { id: "s-fs2", name: "Fremd Schueler", telefon: "0151 2222", fahrschule_id: FS2, fahrlehrer_id: "u-fr", status: "aktiv" },
  "s-lt": { id: "s-lt", name: "Leitung Schueler", telefon: "0151 3333", fahrschule_id: FS, fahrlehrer_id: "u-lt", status: "aktiv" },
};
function deps(wer, antwort = { status: 200, body: { ok: true, auftrag_id: "a1", wiederholt: false, status: "offen", zuordnung: "eindeutig", push_gesendet_an: 1 } }, extra = {}) {
  const rufe = [];
  const d = {
    rufe,
    nutzerId: async (t) => (t === "gut" && wer ? PROFILE[wer].id : null),
    profil: async (id) => ({ data: Object.values(PROFILE).find((p) => p.id === id) || null, error: false }),
    schueler: async (id) => ({ data: SCHUELER[id] || null, error: false }),
    schuelerMitTelefon: async (fs, tel) => ({ data: Object.values(SCHUELER).filter((s) => s.fahrschule_id === fs && nummernGleich(s.telefon, tel)), error: false }),
    akademie: async (name, payload) => { rufe.push({ name, payload }); return typeof antwort === "function" ? antwort(name, payload) : antwort; },
    heute: () => "2026-11-28",
    ...extra,
  };
  return d;
}
const A = (o = {}) => ({ idempotenz_schluessel: "kmp-7f3c2a9e-1b4d-4e8a-9c11-2f6b0d5e8a01", kompass_schueler_id: "s-1", video_id: "vid_1", grund: "vorfahrt_unsicher", ...o });

// --- Zuständigkeit ---
pruefe("Z1", "eigener Fahrlehrer darf", zustaendig(PROFILE.fl, SCHUELER["s-1"], "auftrag") === null || "nein");
pruefe("Z2", "anderer Fahrlehrer derselben Schule darf keinen Auftrag", zustaendig(PROFILE.fl2, SCHUELER["s-1"], "auftrag") === "nicht_zustaendig" || "darf");
pruefe("Z3", "Leitung derselben Schule darf", zustaendig(PROFILE.leitung, SCHUELER["s-1"], "auftrag") === null || "nein");
pruefe("Z4", "Büro derselben Schule darf", zustaendig(PROFILE.buero, SCHUELER["s-1"], "auftrag") === null || "nein");
pruefe("Z5", "Leitung einer anderen Schule darf nicht", zustaendig(PROFILE.fremd, SCHUELER["s-1"], "auftrag") === "nicht_zustaendig" || "darf");
pruefe("Z6", "gelöschter Schüler: nicht zuständig", zustaendig(PROFILE.fl, SCHUELER["s-weg"], "auftrag") === "nicht_zustaendig" || "darf");
pruefe("Z7", "Schüler nicht in der Cloud: eigener Code schueler_unbekannt (App versucht es später)", zustaendig(PROFILE.fl, null, "auftrag") === "schueler_unbekannt" || "falsch");
pruefe("Z8", "Stand lesen: jeder der Schule, aber nicht fremde Schule", zustaendig(PROFILE.fl2, SCHUELER["s-1"], "lesen") === null && zustaendig(PROFILE.fremd, SCHUELER["s-1"], "lesen") === "nicht_zustaendig" || "falsch");
pruefe("Z9", "Leitung, die selbst fährt, für eigenen Schüler", zustaendig({ ...PROFILE.leitung, faehrt_selbst: true }, SCHUELER["s-lt"], "auftrag") === null || "nein");

pruefe("Z10", "Super-Admin derselben Schule darf", zustaendig({ ...PROFILE.fl, id: "u-sa", rolle: "super_admin" }, SCHUELER["s-1"], "auftrag") === null || "nein");
pruefe("Z11", "Rolle „entfernt“ darf nichts, auch nicht für frühere eigene Schüler", zustaendig({ ...PROFILE.fl, rolle: "entfernt" }, SCHUELER["s-1"], "auftrag") === "nicht_zustaendig" && zustaendig({ ...PROFILE.fl, rolle: "entfernt" }, SCHUELER["s-1"], "lesen") === "nicht_zustaendig" || "darf");

// --- Anmeldung ---
{
  let r = await bearbeitePush("", A(), deps("fl")); pruefe("L1", "ohne Anmeldung 401 nicht_eingeloggt", r.status === 401 && r.body.error === "nicht_eingeloggt" || j(r));
  r = await bearbeitePush("gut", A(), deps("gesperrt")); pruefe("L2", "gesperrt 403", r.status === 403 && r.body.error === "konto_gesperrt" || j(r));
  r = await bearbeitePush("gut", A(), deps("ohneFs")); pruefe("L3", "ohne Fahrschule 403", r.status === 403 && r.body.error === "keine_fahrschule" || j(r));
  const d = deps("fl", null, { profil: async () => ({ data: null, error: true }) });
  r = await bearbeitePush("gut", A(), d); pruefe("L4", "Profil nicht lesbar 500", r.status === 500 && r.body.error === "profil_nicht_lesbar" || j(r));
}

// --- Auftrag: Erfolg und Inhalt ---
{
  const d = deps("fl");
  const r = await bearbeitePush("gut", A({ satz: "Bitte\nfrüher\t schauen.", faellig_am: "2026-12-03", name: "Gefälscht", telefon: "0000", fahrlehrer_slug: "boese" }), d);
  pruefe("A1", "200 und Antwort 1:1", r.status === 200 && j(r.body) === j({ ok: true, auftrag_id: "a1", wiederholt: false, status: "offen", zuordnung: "eindeutig", push_gesendet_an: 1 }) || j(r));
  const p = d.rufe[0]?.payload || {};
  pruefe("A2", "an academy-send-notification", d.rufe[0]?.name === "academy-send-notification" || j(d.rufe));
  pruefe("A3", "Name, Telefon, Kennung aus der Datenbank, Kürzel aus dem Profil (Anfrage-Werte ignoriert)", p.name === "Lena Beispiel" && p.telefon === "0151 23456789" && p.kompass_schueler_id === "s-1" && p.fahrlehrer_slug === "serband" || j(p));
  pruefe("A4", "Satz ohne Umbrüche/Tabs", p.satz === "Bitte früher schauen." || j(p.satz));
  pruefe("A5", "genau die Felder der Spezifikation", j(Object.keys(p).sort()) === j(["faellig_am", "fahrlehrer_slug", "grund", "idempotenz_schluessel", "kompass_schueler_id", "name", "satz", "telefon", "video_id"]) || j(Object.keys(p)));
  pruefe("A6", "Schlüssel unverändert durchgereicht", p.idempotenz_schluessel === A().idempotenz_schluessel || p.idempotenz_schluessel);
}
{
  const d = deps("fl");
  await bearbeitePush("gut", A({ video_id: undefined, tag_id: "kreisverkehr", grund: "kreisverkehr", kompass_schueler_id: "s-ohne-tel" }), d);
  const p = d.rufe[0]?.payload || {};
  pruefe("A7", "Thema statt Video, ohne Telefon: kein telefon-Feld, kein satz/faellig_am", p.tag_id === "kreisverkehr" && !("video_id" in p) && !("telefon" in p) && !("satz" in p) && !("faellig_am" in p) || j(p));
}
{
  const d = deps("buero");
  const r = await bearbeitePush("gut", A(), d);
  pruefe("A8", "Büro ohne Kürzel: fahrlehrer_unbekannt, nichts an die Akademie", r.status === 400 && r.body.error === "fahrlehrer_unbekannt" && d.rufe.length === 0 || j(r));
  const d2 = deps("leitung");
  await bearbeitePush("gut", A(), d2);
  pruefe("A9", "Leitung schickt ihr eigenes Kürzel (nie das des Schüler-Fahrlehrers)", d2.rufe[0]?.payload?.fahrlehrer_slug === "leitung" || j(d2.rufe));
}

// --- Auftrag: Fehler vor der Akademie ---
const faelle = [
  ["F1", "kein Schlüssel, aber grund", { idempotenz_schluessel: undefined }, 400, "idempotenz_schluessel_fehlt"],
  ["F2", "Schlüssel zu kurz", { idempotenz_schluessel: "kmp-1" }, 400, "idempotenz_schluessel_ungueltig"],
  ["F3", "Schlüssel mit Leerzeichen", { idempotenz_schluessel: "kmp 12345678" }, 400, "idempotenz_schluessel_ungueltig"],
  ["F4", "keine Kennung", { kompass_schueler_id: "" }, 400, "kennung_fehlt"],
  ["F5", "Kennung mit Sonderzeichen", { kompass_schueler_id: "s-1'; drop" }, 400, "kennung_ungueltig"],
  ["F6", "fremder Schüler (andere Schule)", { kompass_schueler_id: "s-fs2" }, 403, "nicht_zustaendig"],
  ["F7", "Schüler nicht in der Cloud", { kompass_schueler_id: "s-gibtsnicht" }, 404, "schueler_unbekannt"],
  ["F8", "Video und Thema zugleich", { tag_id: "vorfahrt" }, 400, "video_oder_thema"],
  ["F9", "weder Video noch Thema", { video_id: undefined }, 400, "video_oder_thema"],
  ["F10", "Video-id mit Leerzeichen", { video_id: "vid 1" }, 400, "video_oder_thema"],
  ["F11", "Grund unbekannt", { grund: "schlecht" }, 400, "grund_unbekannt"],
  ["F12", "Satz 141 Zeichen", { satz: "x".repeat(141) }, 400, "satz_zu_lang"],
  ["F13", "sonstiges ohne Satz", { grund: "sonstiges", satz: " \n " }, 400, "satz_fehlt"],
  ["F14", "Frist gestern", { faellig_am: "2026-11-27" }, 400, "faellig_am_ungueltig"],
  ["F15", "Frist heute+181", { faellig_am: "2027-05-28" }, 400, "faellig_am_ungueltig"],
  ["F16", "Frist kein Datum", { faellig_am: "2026-02-30" }, 400, "faellig_am_ungueltig"],
];
for (const [id, text, o, st, code] of faelle) {
  const d = deps("fl");
  const r = await bearbeitePush("gut", A(o), d);
  pruefe(id, text + " -> " + st + " " + code + ", nichts an die Akademie", r.status === st && r.body.error === code && d.rufe.length === 0 || j(r) + " rufe=" + d.rufe.length);
}
{
  const d = deps("fl2"); const r = await bearbeitePush("gut", A(), d);
  pruefe("F17", "anderer Fahrlehrer derselben Schule: 403 nicht_zustaendig", r.status === 403 && r.body.error === "nicht_zustaendig" && d.rufe.length === 0 || j(r));
}
{
  let d = deps("fl"); let r = await bearbeitePush("gut", A({ satz: "😀".repeat(140) }), d);
  pruefe("G1", "140 Emoji = 140 Zeichen: erlaubt", r.status === 200 && d.rufe.length === 1 || j(r));
  d = deps("fl"); r = await bearbeitePush("gut", A({ faellig_am: "2027-05-27" }), d);
  pruefe("G2", "Frist heute+180: erlaubt", r.status === 200 || j(r));
  d = deps("fl"); r = await bearbeitePush("gut", A({ faellig_am: "2026-11-28" }), d);
  pruefe("G3", "Frist heute: erlaubt", r.status === 200 || j(r));
  d = deps("fl"); r = await bearbeitePush("gut", A({ grund: "sonstiges", satz: "Hinweis" }), d);
  pruefe("G4", "sonstiges mit Satz: erlaubt", r.status === 200 || j(r));
  pruefe("G5", "alle 14 Gründe bekannt", GRUENDE.length === 14 || GRUENDE.length);
}

// --- Akademie-Antworten 1:1 ---
for (const [st, body] of [[403, { ok: false, error: "fahrlehrer_stimmt_nicht" }], [409, { ok: false, error: "zuordnung_unklar", grund: "telefon_mehrdeutig" }],
  [409, { ok: false, error: "zu_viele_offene_auftraege" }], [500, { ok: false, error: "datenbankfehler" }], [200, { ok: true, wiederholt: true, auftrag_id: "a1", hinweis: "schon_angelegt" }],
  [200, { ok: true, geparkt: true, grund: "kein_zugang", zuordnung: "geparkt" }]]) {
  const r = await bearbeitePush("gut", A(), deps("fl", { status: st, body }));
  pruefe("D-" + st + "-" + (body.error || body.hinweis || body.grund), "Status und Antwort durchgereicht", r.status === st && j(r.body) === j(body) || j(r));
}

// --- alter Tipp: unverändert ---
{
  const d = deps("fl", { status: 429, body: { ok: false, error: "cooldown_aktiv" } });
  const r = await bearbeitePush("gut", { telefon: "0151 23456789", tag_id: "vorfahrt", stufe: "grundstufe", nachricht: "frei", name: "x" }, d);
  pruefe("T1", "429 cooldown durchgereicht", r.status === 429 && r.body.error === "cooldown_aktiv" || j(r));
  pruefe("T2", "genau die alten fünf Felder (kein nachricht, kein name, keine Kennung)", j(d.rufe[0]?.payload) === j({ telefon: "0151 23456789", tag_id: "vorfahrt", stufe: "grundstufe", ausgeloest_von: "Fahr Lehrer", fahrlehrer_slug: "serband" }) || j(d.rufe[0]?.payload));
  let r2 = await bearbeitePush("gut", { tag_id: "vorfahrt" }, deps("fl"));
  pruefe("T3", "ohne Telefon 400 telefon_fehlt", r2.status === 400 && r2.body.error === "telefon_fehlt" || j(r2));
  const d3 = deps("fl2");
  r2 = await bearbeitePush("gut", { telefon: "0151 23456789", tag_id: "vorfahrt" }, d3);
  pruefe("T4", "W45: alter Tipp ohne Kennung prüft jetzt die Zuständigkeit (Kollege, nicht sein Schüler → 403, nichts an die Akademie)", r2.status === 403 && r2.body.error === "nicht_zustaendig" && d3.rufe.length === 0 || j(r2));
  { const d = deps("fl"); const r = await bearbeitePush("gut", { telefon: "+49 151 2345-6789", tag_id: "vorfahrt" }, d);
    pruefe("T4b", "W45: eigener Schüler, Nummer anders geschrieben → erlaubt, Nummer wie gesendet", r.status === 200 && d.rufe[0]?.payload?.telefon === "+49 151 2345-6789" || j(r)); }
  { const d = deps("fl"); const r = await bearbeitePush("gut", { telefon: "0151 2222", tag_id: "vorfahrt" }, d);
    pruefe("T4c", "W45: Nummer eines Schülers einer anderen Fahrschule → 403, nichts an die Akademie", r.status === 403 && d.rufe.length === 0 || j(r)); }
  { const d = deps("fl"); const r = await bearbeitePush("gut", { telefon: "0170 999999", tag_id: "vorfahrt" }, d);
    pruefe("T4d", "W45: unbekannte Nummer → 403 (gleiche Antwort, verrät nichts)", r.status === 403 && r.body.error === "nicht_zustaendig" && d.rufe.length === 0 || j(r)); }
  { const d = deps("leitung"); const r = await bearbeitePush("gut", { telefon: "0151 23456789", tag_id: "vorfahrt" }, d);
    pruefe("T4e", "W45: Leitung derselben Fahrschule darf", r.status === 200 && d.rufe.length === 1 || j(r)); }
  { const d = deps("fl"); const r = await bearbeitePush("gut", { telefon: "0151 1111", tag_id: "vorfahrt" }, d);
    pruefe("T4f", "W45: gelöschter Schüler → 403", r.status === 403 || j(r)); }
  { const d = deps("fl", undefined, { schuelerMitTelefon: async () => ({ data: null, error: true }) }); const r = await bearbeitePush("gut", { telefon: "0151 23456789", tag_id: "vorfahrt" }, d);
    pruefe("T4g", "W45: Schüler nicht lesbar → 500, nichts an die Akademie", r.status === 500 && d.rufe.length === 0 || j(r)); }
  const d4 = deps("fl");
  await bearbeitePush("gut", { telefon: "0151 23456789", tag_id: "vorfahrt", kompass_schueler_id: "s-1" }, d4);
  pruefe("T5", "alter Tipp mit Kennung: Kennung und Name aus der Datenbank dazu", d4.rufe[0]?.payload?.kompass_schueler_id === "s-1" && d4.rufe[0]?.payload?.name === "Lena Beispiel" || j(d4.rufe[0]?.payload));
  r2 = await bearbeitePush("gut", { telefon: "0151 23456789", tag_id: "vorfahrt", kompass_schueler_id: "s-1" }, deps("fl2"));
  pruefe("T6", "alter Tipp mit Kennung eines fremden Schülers: 403", r2.status === 403 && r2.body.error === "nicht_zustaendig" || j(r2));
  r2 = await bearbeitePush("gut", null, deps("fl"));
  pruefe("T7", "kein JSON: wie bisher telefon_fehlt", r2.status === 400 && r2.body.error === "telefon_fehlt" || j(r2));
}

// --- Fortschritt ---
{
  const d = deps("fl", { status: 200, body: { ok: true, fortschritt: { gesehen: 1, gesamt: 2 } } });
  let r = await bearbeiteFortschritt("gut", { telefon: "0151 23456789" }, d);
  pruefe("P1", "alter Weg: nur {telefon}", r.status === 200 && j(d.rufe[0]) === j({ name: "academy-get-fortschritt", payload: { telefon: "0151 23456789" } }) || j(d.rufe));
  const antwort = { ok: true, fortschritt: { gesehen: 12, gesamt: 42 }, auftraege_moeglich: true, auftraege: [{ id: "a1", status: "angesehen", faellig_am: "2026-12-03" }] };
  const d2 = deps("fl", { status: 200, body: antwort });
  r = await bearbeiteFortschritt("gut", { kompass_schueler_id: "s-1", telefon: "999", name: "Falsch" }, d2);
  pruefe("P2", "neu: Kennung, Telefon, Name aus DB, Kürzel aus Profil", j(d2.rufe[0]?.payload) === j({ kompass_schueler_id: "s-1", telefon: "0151 23456789", name: "Lena Beispiel", fahrlehrer_slug: "serband" }) || j(d2.rufe[0]?.payload));
  pruefe("P3", "Aufträge und auftraege_moeglich durchgereicht", j(r.body) === j(antwort) && r.status === 200 || j(r));
  r = await bearbeiteFortschritt("gut", { kompass_schueler_id: "s-fs2" }, deps("fl"));
  pruefe("P4", "fremde Schule: 403", r.status === 403 && r.body.error === "nicht_zustaendig" || j(r));
  const d3 = deps("buero", { status: 200, body: { ok: true } });
  await bearbeiteFortschritt("gut", { kompass_schueler_id: "s-1" }, d3);
  pruefe("P5", "Büro ohne Kürzel: ohne fahrlehrer_slug (alte Antwort)", !("fahrlehrer_slug" in (d3.rufe[0]?.payload || {})) && d3.rufe.length === 1 || j(d3.rufe));
  r = await bearbeiteFortschritt("gut", { kompass_schueler_id: "s-1" }, deps("fl", { status: 409, body: { ok: false, error: "zuordnung_unklar", grund: "name_passt_nicht" } }));
  pruefe("P6", "409 durchgereicht", r.status === 409 && r.body.grund === "name_passt_nicht" || j(r));
  r = await bearbeiteFortschritt("gut", {}, deps("fl"));
  pruefe("P7", "weder Telefon noch Kennung: 400 telefon_fehlt", r.status === 400 && r.body.error === "telefon_fehlt" || j(r));
  { const dd = deps("fl"); const rr = await bearbeiteFortschritt("gut", { telefon: "0151 2222" }, dd);
    pruefe("P1b", "W45: alter Weg mit Nummer eines Schülers einer anderen Fahrschule → 403, nichts an die Akademie", rr.status === 403 && dd.rufe.length === 0 || j(rr)); }
  { const dd = deps("fl2", { status: 200, body: { ok: true } }); const rr = await bearbeiteFortschritt("gut", { telefon: "0151 23456789" }, dd);
    pruefe("P1c", "W45: alter Weg, Kollege derselben Fahrschule darf lesen (wie mit Kennung)", rr.status === 200 && dd.rufe.length === 1 || j(rr)); }
  { const dd = deps("fl"); const rr = await bearbeiteFortschritt("gut", { telefon: "0170 999999" }, dd);
    pruefe("P1d", "W45: alter Weg, unbekannte Nummer → 403", rr.status === 403 && dd.rufe.length === 0 || j(rr)); }
  r = await bearbeiteFortschritt("", { telefon: "0151 1234" }, deps("fl"));
  pruefe("P8", "ohne Anmeldung 401", r.status === 401 || j(r));
}

// --- Video-Liste ---
{
  const roh = { ok: true, videos: [{ id: "vid_1", titel: "Rechts vor links", reihenfolge: 3, tag_ids: ["vorfahrt", "bad id!"], bunny_id: "geheim", url: "https://x" }, { id: "bad id", titel: "x" }],
    themen: [{ id: "vorfahrt", label: "Vorfahrt", stufe: "grundstufe", fahrzeug: "pkw", intern: 1 }], extra: "weg" };
  const d = deps("fl", { status: 200, body: roh });
  let r = await bearbeiteVideos("gut", d);
  pruefe("V1", "an academy-video-liste mit {}", d.rufe[0]?.name === "academy-video-liste" && j(d.rufe[0]?.payload) === "{}" || j(d.rufe));
  pruefe("V2", "nur id/titel/reihenfolge/tag_ids und Themen-Felder; kaputte ids weg", j(r.body) === j({ ok: true, videos: [{ id: "vid_1", titel: "Rechts vor links", reihenfolge: 3, tag_ids: ["vorfahrt"] }], themen: [{ id: "vorfahrt", label: "Vorfahrt", stufe: "grundstufe", fahrzeug: "pkw" }] }) || j(r.body));
  r = await bearbeiteVideos("", deps("fl"));
  pruefe("V3", "nur für Angemeldete", r.status === 401 || j(r));
  r = await bearbeiteVideos("gut", deps("gesperrt"));
  pruefe("V4", "nicht für gesperrte Konten", r.status === 403 || j(r));
  r = await bearbeiteVideos("gut", deps("fl", { status: 500, body: { ok: false, error: "zu_viele_zeilen" } }));
  pruefe("V5", "Fehler der Akademie durchgereicht", r.status === 500 && r.body.error === "zu_viele_zeilen" || j(r));
}

// --- Netz (akademieRufer) ---
{
  let gesehen = null;
  const rufer = akademieRufer("https://akademie.test", async () => "geheim-1234567890", async (url, opt) => { gesehen = { url, opt }; return new Response(JSON.stringify({ ok: false, error: "fahrlehrer_unbekannt" }), { status: 400 }); });
  let r = await rufer("academy-send-notification", { a: 1 });
  pruefe("N1", "Adresse, Kopf x-bridge-secret, Status 1:1", gesehen.url === "https://akademie.test/functions/v1/academy-send-notification" && gesehen.opt.headers["x-bridge-secret"] === "geheim-1234567890" && r.status === 400 && r.body.error === "fahrlehrer_unbekannt" || j(r));
  r = await akademieRufer("https://a", async () => "g", async () => { throw new TypeError("fetch failed"); })("x", {});
  pruefe("N2", "Netz weg: 502 akademie_nicht_erreichbar", r.status === 502 && r.body.error === "akademie_nicht_erreichbar" || j(r));
  const halt = setTimeout(() => {}, 2000); // AbortSignal.timeout hält Node nicht wach
  r = await akademieRufer("https://a", async () => "g", (u, o) => new Promise((_, rej) => o.signal.addEventListener("abort", () => rej(o.signal.reason))), 30)("x", {});
  clearTimeout(halt);
  pruefe("N3", "Zeitüberschreitung: 504", r.status === 504 && r.body.error === "akademie_zeitueberschreitung" || j(r));
  r = await akademieRufer("https://a", async () => null, async () => new Response("{}"))("x", {});
  pruefe("N4", "kein Geheimnis: 500 secret_nicht_konfiguriert", r.status === 500 && r.body.error === "secret_nicht_konfiguriert" || j(r));
  r = await akademieRufer("https://a", async () => "g", async () => new Response("<html>", { status: 502 }))("x", {});
  pruefe("N5", "keine JSON-Antwort: Status bleibt, Fehler ungueltige_antwort_von_akademie", r.status === 502 && r.body.error === "ungueltige_antwort_von_akademie" || j(r));
}
{
  const d = deps("fl", { status: 200, body: { ok: true, videos: [{ id: "v", titel: "t", reihenfolge: null, tag_ids: [] }], themen: [] } });
  const r = await bearbeiteVideos("gut", d);
  pruefe("V6", "reihenfolge null bleibt null", r.body.videos[0].reihenfolge === null || j(r.body));
}
pruefe("S1", "satzBereinigen: Steuerzeichen", satzBereinigen("a\u0000b\u2028c  d") === "a b c d" || satzBereinigen("a\u0000b\u2028c  d"));
pruefe("S2", "fristGueltig: Schaltjahr-Unsinn abgewiesen", fristGueltig("2027-02-29", "2026-11-28") === false || "angenommen");

console.log(`\n${ok} ok, ${fehler} Fehler`);
process.exit(fehler ? 1 : 0);
