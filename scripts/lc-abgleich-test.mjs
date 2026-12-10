// Termin-Abgleich LeadConnector/Google -> Kompass (10.12.2026): ganzer Lauf ohne Netz.
// Datenbank (public_bookings mit beiden Unique-Regeln, kalender_termine) und die App-Uebernahme
// (pullPublicBookings) sind im Speicher nachgebaut. Erfundene Namen und Kennungen.
// Aufruf:  node --experimental-strip-types scripts/lc-abgleich-test.mjs
import { parseICS } from "../supabase/functions/leadconnector-ics-sync/ics.ts";
import { abgleichLauf, stornosPlanen, kontrolle } from "../supabase/functions/leadconnector-ics-sync/abgleich.ts";

let ok = 0, fehler = 0;
const pruefe = (id, text, bed, info = "") => { if (bed) { ok++; console.log(`ok  ${id} ${text}`); } else { fehler++; console.log(`FEHLER  ${id} ${text} ${info}`); } };

const FL = "fl-1", KAL = "KalA";
const HEUTE = "2026-12-10";
const JETZT = new Date("2026-12-11T13:00:00Z"); // nach HEILEN_AB

// ---------- ICS bauen
const buchung = (uid, start, ende, extra = {}) => ({ uid, start, ende, summary: extra.summary || "Testschueler Eins",
  desc: `Phone:- 0170 0000000\\nEmail:- test@example.org\\nReschedule:-\\nhttps://x.example/widget/booking/${KAL}?event_id=1`, ...extra });
const sperre = (uid, start, ende, extra = {}) => ({ uid, start, ende, summary: extra.summary || "Urlaub", desc: "privat", ...extra });
function ics(evs) {
  const z = ["BEGIN:VCALENDAR"];
  for (const e of evs) {
    z.push("BEGIN:VEVENT", `UID:${e.uid}`, `SUMMARY:${e.summary}`, `DESCRIPTION:${e.desc}`);
    z.push(e.tzid ? `DTSTART;TZID=Europe/Berlin:${e.start}` : `DTSTART:${e.start}`);
    if (e.ende) z.push(e.tzid ? `DTEND;TZID=Europe/Berlin:${e.ende}` : `DTEND:${e.ende}`);
    if (e.status) z.push(`STATUS:${e.status}`);
    if (e.rrule) z.push(`RRULE:${e.rrule}`);
    if (e.exdate) z.push(`EXDATE;TZID=Europe/Berlin:${e.exdate}`);
    if (e.rid) z.push(`RECURRENCE-ID;TZID=Europe/Berlin:${e.rid}`);
    z.push("END:VEVENT");
  }
  z.push("END:VCALENDAR");
  return z.join("\r\n");
}

// ---------- Datenbank im Speicher
function neueWelt() {
  const pb = [], kt = new Map(), log = [];
  let n = 0, k = 0;
  const pbFehler = (satz, ignId) => {
    if (satz.lc_termin_id && pb.some((r) => r.id !== ignId && r.lc_termin_id === satz.lc_termin_id)) return "duplicate key value violates unique constraint \"public_bookings_lc_termin_id_uidx\"";
    if (satz.status === "bestaetigt" && pb.some((r) => r.id !== ignId && r.status === "bestaetigt" && r.fahrlehrer_id === satz.fahrlehrer_id && r.datum === satz.datum && r.von === satz.von))
      return "duplicate key value violates unique constraint \"public_bookings_no_double_booking\"";
    return null;
  };
  const db = {
    zuordnungen: async () => [{ kalender_id: KAL, fahrlehrer_id: FL, fahrzeug_typ: "schalt", subtyp: "uebung", aktiv: true }],
    pbNachKeys: async (keys) => pb.filter((r) => keys.includes(r.lc_termin_id)).map((r) => ({ ...r })),
    pbLaufende: async (ab, bis) => pb.filter((r) => r.status === "bestaetigt" && String(r.lc_termin_id).includes("@google.com") && r.datum >= ab && r.datum <= bis).map((r) => ({ ...r })),
    pbStornieren: async (ids, t) => { for (const r of pb) if (ids.includes(r.id)) Object.assign(r, { status: "storniert", storniert_at: t, cancel_synced: false }); return null; },
    pbAendern: async (id, patch) => { const r = pb.find((x) => x.id === id); const e = pbFehler({ ...r, ...patch }, id); if (e) return e; Object.assign(r, patch); return null; },
    pbAnlegen: async (saetze) => {
      const neu = [];
      for (const s of saetze) { const e = pbFehler(s) || (neu.some((x) => x.lc_termin_id === s.lc_termin_id) ? "dup" : null); if (e) return e; neu.push({ ...s, id: "pb" + (++n), merged: false, merged_lesson_id: null, cancel_synced: false, created_at: JETZT.toISOString() }); }
      pb.push(...neu); return null;
    },
    pbKontrolle: async (ab, bis) => pb.filter((r) => String(r.lc_termin_id).includes("@google.com") && !String(r.lc_termin_id).includes("#ersetzt-") && r.datum >= ab && r.datum <= bis).map((r) => ({ ...r })),
    ktNachIds: async (ids) => ids.map((i) => kt.get(i)).filter(Boolean).map((t) => ({ ...t })),
    pbHeilen: async (ids) => { for (const r of pb) if (ids.includes(r.id) && r.status === "storniert") r.cancel_synced = false; return null; },
    logSchreiben: async (z) => { log.push(z); },
    schonGeheilt: async () => log.flatMap((z) => (z.details && z.details.geheilt) || []),
  };
  // App: pullPublicBookings (vereinfacht wie index.html)
  const app = () => {
    for (const r of pb) {
      if (r.status === "bestaetigt" && !r.merged) {
        const id = "kt" + (++k);
        kt.set(id, { id, datum: r.datum, von: r.von, bis: r.bis, status: "geplant", geloescht: false, admin_entfernt_am: null, payload: { onlineBookingId: r.id } });
        r.merged = true; r.merged_lesson_id = id;
      } else if (r.status === "storniert" && r.merged && !r.cancel_synced) {
        const t = kt.get(r.merged_lesson_id); if (t) t.geloescht = true; // Papierkorb
        r.cancel_synced = true;
      }
    }
  };
  const lauf = async (evs, jetzt = JETZT, heute = HEUTE) => (await abgleichLauf(db, parseICS(ics(evs)), jetzt, heute)).ergebnis;
  const aktiveKt = () => [...kt.values()].filter((t) => !t.geloescht);
  return { pb, kt, log, db, app, lauf, aktiveKt };
}

// ---------- Faelle
{ // T1 neu + T2 doppelter Lauf
  const w = neueWelt();
  const feed = [buchung("a1@google.com", "20261215T090000Z", "20261215T103000Z")];
  const r1 = await w.lauf(feed); w.app();
  pruefe("T1", "neue Buchung landet als Termin 10:00-11:30 (Winterzeit)", r1.angelegt === 1 && w.aktiveKt().length === 1 && w.aktiveKt()[0].von === "10:00" && w.aktiveKt()[0].bis === "11:30", JSON.stringify(r1));
  const r2 = await w.lauf(feed); w.app();
  pruefe("T2", "doppelter Lauf: nichts neu, nichts geaendert, keine Dublette, 0 Abweichungen", r2.angelegt === 0 && r2.aktualisiert === 0 && r2.verschoben === 0 && w.pb.length === 1 && w.aktiveKt().length === 1 && r2.abweichungen === 0, JSON.stringify(r2));
}
{ // T3 STATUS:CANCELLED, T4 aus dem Feed verschwunden
  const w = neueWelt();
  const a = buchung("a1@google.com", "20261215T090000Z", "20261215T103000Z"), b = buchung("b1@google.com", "20261216T090000Z", "20261216T103000Z");
  await w.lauf([a, b]); w.app();
  const r = await w.lauf([{ ...a, status: "CANCELLED" }]); w.app();
  pruefe("T3/T4", "Storno (CANCELLED) und geloeschter Eintrag: beide Termine im Papierkorb", r.storniert === 2 && w.aktiveKt().length === 0 && r.abweichungen === 0, JSON.stringify(r));
}
{ // T5 verschoben, T6 Dauer geaendert
  const w = neueWelt();
  const a = buchung("a1@google.com", "20261215T090000Z", "20261215T103000Z"), b = buchung("b1@google.com", "20261216T090000Z", "20261216T103000Z");
  await w.lauf([a, b]); w.app();
  const r = await w.lauf([{ ...a, start: "20261217T130000Z", ende: "20261217T143000Z" }, { ...b, ende: "20261216T110000Z" }]); w.app();
  const akt = w.aktiveKt().map((t) => `${t.datum} ${t.von}-${t.bis}`).sort();
  pruefe("T5/T6", "Verschiebung und laengere Dauer: alter Termin weg, neuer da, keine Dublette", r.verschoben === 2 && akt.join(",") === "2026-12-16 10:00-12:00,2026-12-17 14:00-15:30" && r.abweichungen === 0, JSON.stringify(r) + " " + akt);
  const r2 = await w.lauf([{ ...a, start: "20261217T130000Z", ende: "20261217T143000Z" }, { ...b, ende: "20261216T110000Z" }]); w.app();
  pruefe("T5b", "danach doppelter Lauf ruhig", r2.verschoben === 0 && r2.angelegt === 0 && w.aktiveKt().length === 2, JSON.stringify(r2));
}
{ // T7 Platz frei und im selben Lauf neu gebucht (alter Fehler: Doppelbuchungs-Schutz)
  const w = neueWelt();
  const a = buchung("a1@google.com", "20261215T090000Z", "20261215T103000Z");
  await w.lauf([a]); w.app();
  const r = await w.lauf([buchung("c1@google.com", "20261215T090000Z", "20261215T103000Z", { summary: "Testschueler Zwei" })]); w.app();
  pruefe("T7", "Absage + Neubuchung auf denselben Platz in EINEM Lauf, ohne Fehler", r.storniert === 1 && r.angelegt === 1 && r.fehler.length === 0 && w.aktiveKt().length === 1, JSON.stringify(r));
}
{ // T8 11 echte Absagen von 40 -> werden ausgefuehrt; T9 Feed-Einbruch -> nichts
  const w = neueWelt();
  const alle = Array.from({ length: 40 }, (_, i) => buchung(`x${i}@google.com`, `202612${String(11 + (i % 18)).padStart(2, "0")}T${String(6 + Math.floor(i / 18) * 2).padStart(2, "0")}0000Z`, null));
  await w.lauf(alle); w.app();
  const r = await w.lauf(alle.slice(11)); w.app();
  pruefe("T8", "11 Absagen auf einmal (von 40) kommen an", r.storniert === 11 && w.aktiveKt().length === 29, JSON.stringify(r));
  const r2 = await w.lauf(alle.slice(11, 14)); w.app();
  pruefe("T9", "Feed-Einbruch (26 von 29 weg) -> nichts storniert, Hinweis im Log", r2.storniert === 0 && w.aktiveKt().length === 29 && r2.fehler.some((f) => /unvollstaendig/.test(f)), JSON.stringify(r2));
  const s = stornosPlanen([{ id: "1", lc_termin_id: "a@google.com" }], new Set());
  pruefe("T9b", "leerer Feed -> nichts storniert", s.stornos.length === 0 && /leer/.test(s.blockiert || ""));
}
{ // T10 Serie (Sperrzeit) mit Ausnahme und Einzelaenderung; T11 Sommerzeit
  const w = neueWelt();
  const serie = sperre("s1@google.com", "20261214T080000", "20261214T120000", { tzid: true, rrule: "FREQ=WEEKLY;BYDAY=MO;COUNT=4", exdate: "20261221T080000" });
  const einzel = sperre("s1@google.com", "20261228T090000", "20261228T130000", { tzid: true, rid: "20261228T080000" });
  const r = await w.lauf([serie, einzel]); w.app();
  const tage = w.pb.filter((x) => x.art).map((x) => `${x.datum} ${x.von}`).sort().join(",");
  pruefe("T10", "Serie Mo 4x, 21.12. ausgelassen, 28.12. einzeln verschoben", tage === "2026-12-14 08:00,2026-12-28 09:00,2027-01-04 08:00", tage);
  const r2 = await w.lauf([serie, einzel]); w.app();
  pruefe("T10b", "Serie: zweiter Lauf ohne Aenderung", r2.angelegt === 0 && r2.storniert === 0 && r2.verschoben === 0, JSON.stringify(r2));
  const w2 = neueWelt();
  await w2.lauf([buchung("w@google.com", "20270326T090000Z", "20270326T103000Z"), buchung("s@google.com", "20270329T080000Z", "20270329T093000Z"),
    buchung("t@google.com", "20270330T100000", "20270330T113000", { tzid: true })]); w2.app();
  const z = w2.pb.map((x) => `${x.datum} ${x.von}-${x.bis}`).sort().join(",");
  pruefe("T11", "Sommerzeit: 26.03. 10:00 (MEZ), 29.03. 10:00 (MESZ), Berlin-Zeit bleibt", z === "2027-03-26 10:00-11:30,2027-03-29 10:00-11:30,2027-03-30 10:00-11:30", z);
}
{ // T12 Wiederauferstehung: Termin stornierter Buchung wieder aktiv -> wird erneut entfernt
  const w = neueWelt();
  const a = buchung("a1@google.com", "20261215T090000Z", "20261215T103000Z");
  await w.lauf([a]); w.app();
  await w.lauf([]); // Feed leer -> blockiert; deshalb zweite Buchung behalten
  await w.lauf([buchung("b1@google.com", "20261216T090000Z", null)]); w.app();
  pruefe("T12a", "Absage angekommen", w.aktiveKt().length === 1);
  const tot = [...w.kt.values()].find((t) => t.geloescht); tot.geloescht = false; // altes Geraet schreibt alten Stand zurueck
  const r = await w.lauf([buchung("b1@google.com", "20261216T090000Z", null)]);
  pruefe("T12b", "Kontrolle findet den wieder aufgetauchten Termin (1 Abweichung) und gibt ihn zum Loeschen frei", r.abweichungen === 1 && r.geheilt === 1, JSON.stringify(r));
  w.app();
  const r2 = await w.lauf([buchung("b1@google.com", "20261216T090000Z", null)]);
  pruefe("T12c", "nach der App-Uebernahme: 0 Abweichungen, Termin im Papierkorb (Rueckweg)", r2.abweichungen === 0 && w.aktiveKt().length === 1 && tot.geloescht === true, JSON.stringify(r2));
  // bewusst zurueckgeholt: zweites Mal nur melden, nicht wieder entfernen (kein Gegenarbeiten)
  tot.geloescht = false;
  const r2b = await w.lauf([buchung("b1@google.com", "20261216T090000Z", null)]); w.app();
  pruefe("T12e", "derselbe Termin wird hoechstens einmal entfernt, danach nur gemeldet", r2b.abweichungen === 1 && r2b.geheilt === 0 && tot.geloescht === false, JSON.stringify(r2b));
  // verknuepfter, von Hand eingetragener Termin: nur melden, nie automatisch entfernen
  tot.payload.onlineVerknuepft = true;
  const r3 = await w.lauf([buchung("b1@google.com", "20261216T090000Z", null)]); w.app();
  pruefe("T12d", "verknuepfter Hand-Termin: gemeldet, aber nicht entfernt", r3.abweichungen === 1 && r3.geheilt === 0 && tot.geloescht === false, JSON.stringify(r3));
}
{ // T13 Vergangenheit bleibt unberuehrt; T14 im Kompass geloescht -> nur gemeldet
  const w = neueWelt();
  const alt = buchung("p1@google.com", "20261208T090000Z", "20261208T103000Z"), b = buchung("b1@google.com", "20261216T090000Z", null);
  await w.lauf([alt, b], new Date("2026-12-07T09:00:00Z"), "2026-12-07"); w.app();
  const r = await w.lauf([b]); w.app();
  pruefe("T13", "vergangener Termin, der aus dem Feed verschwindet, bleibt", r.storniert === 0 && w.aktiveKt().length === 2, JSON.stringify(r));
  [...w.kt.values()].find((t) => t.datum === "2026-12-16").geloescht = true;
  const r2 = await w.lauf([b]);
  pruefe("T14", "im Kompass geloescht, in der Quelle aktiv: als Abweichung gemeldet, nicht still zurueckgeholt", r2.abweichungen === 1 && w.log.at(-1).zahlen.fehlt_im_kompass === 1, JSON.stringify(w.log.at(-1).zahlen));
}
{ // T15 noch nicht uebernommene Buchung verschoben -> an Ort und Stelle aktualisiert
  const w = neueWelt();
  const a = buchung("a1@google.com", "20261215T090000Z", "20261215T103000Z");
  await w.lauf([a]);
  const r = await w.lauf([{ ...a, start: "20261215T110000Z", ende: "20261215T123000Z" }]); w.app();
  pruefe("T15", "vor der App-Uebernahme verschoben: eine Zeile, neue Zeit", r.aktualisiert === 1 && w.pb.length === 1 && w.aktiveKt()[0].von === "12:00", JSON.stringify(r));
}
{ // T16 Log und Fehler ohne Schuelerdaten
  const w = neueWelt();
  const a = buchung("a1@google.com", "20261215T090000Z", null, { summary: "Erika Mustermann" });
  await w.lauf([a]); w.app();
  w.aktiveKt()[0].von = "13:00"; // im Kompass verschoben
  await w.lauf([a]);
  const text = JSON.stringify(w.log);
  pruefe("T16", "Log nennt keine Namen, Telefon oder Mail", !/Mustermann|0170|example\.org/.test(text) && w.log.at(-1).zahlen.zeit_abweichend === 1, text.slice(0, 300));
}
{ // T17 Kontrolle: frisch angelegt und noch nicht uebernommen zaehlt nicht als Fehler, nach 60 Min schon
  const soll = [{ key: "a@google.com", satz: { datum: "2026-12-15", von: "10:00", bis: "11:30" } }];
  const pb = [{ id: "1", lc_termin_id: "a@google.com", status: "bestaetigt", merged: false, datum: "2026-12-15", von: "10:00", created_at: new Date(JETZT.getTime() - 10 * 60000).toISOString() }];
  const k1 = kontrolle(soll, pb, new Map(), HEUTE, JETZT.getTime());
  const k2 = kontrolle(soll, pb, new Map(), HEUTE, JETZT.getTime() + 2 * 3600000);
  pruefe("T17", "Wartezeit fuer die App: 10 Min ok, 2 Std = Abweichung", k1.abweichungen === 0 && k1.zahlen.wartet === 1 && k2.abweichungen === 1);
}

{ // T19 Heilen nie bei unterschrieben, Pruefung, begonnen, anderer Zeit; ohne Gedaechtnis gar nicht
  const { heilenErlaubt } = await import("../supabase/functions/leadconnector-ics-sync/abgleich.ts");
  const r = { datum: "2026-12-15", von: "10:00" };
  const t = (x = {}) => ({ datum: "2026-12-15", von: "10:00", art: "fahrstunde", status: "geplant", payload: {}, ...x });
  pruefe("T19", "Heilen nur fuer unberuehrte kuenftige Fahrstunde zur Buchungszeit",
    heilenErlaubt(r, t(), HEUTE, "10:00") === true
    && heilenErlaubt(r, t({ payload: { signed: true } }), HEUTE, "10:00") === false
    && heilenErlaubt(r, t({ art: "pruefung" }), HEUTE, "10:00") === false
    && heilenErlaubt(r, t({ status: "erledigt" }), HEUTE, "10:00") === false
    && heilenErlaubt(r, t({ von: "12:00" }), HEUTE, "10:00") === false
    && heilenErlaubt(r, t({ payload: { noshow: true } }), HEUTE, "10:00") === false
    && heilenErlaubt({ datum: HEUTE, von: "08:00" }, t({ datum: HEUTE, von: "08:00" }), HEUTE, "10:00") === false);
  const w = neueWelt();
  w.db.schonGeheilt = async () => null;
  await w.lauf([buchung("a1@google.com", "20261215T090000Z", null), buchung("b1@google.com", "20261216T090000Z", null)]); w.app();
  await w.lauf([buchung("b1@google.com", "20261216T090000Z", null)]); w.app();
  [...w.kt.values()].find((x) => x.geloescht).geloescht = false;
  const rr = await w.lauf([buchung("b1@google.com", "20261216T090000Z", null)]);
  pruefe("T19b", "Log-Tabelle fehlt: nur melden, nicht heilen", rr.abweichungen === 1 && rr.geheilt === 0, JSON.stringify(rr));
}
{ // T20 Feed ohne eine einzige Buchung (nur Sperrzeiten) -> Buchungen nicht stornieren; Lesefehler -> Kontrolle aus
  const w = neueWelt();
  const b = [1, 2, 3].map((i) => buchung(`b${i}@google.com`, `2026121${i + 4}T090000Z`, null));
  await w.lauf(b); w.app();
  const r = await w.lauf([sperre("u@google.com", "20261220", "20261221")]); w.app();
  pruefe("T20", "Feed nur mit Sperrzeit: 3 Buchungen bleiben", r.storniert === 0 && w.aktiveKt().filter((x) => !x.datum.startsWith("2026-12-20")).length === 3 && r.fehler.some((f) => /ohne eine einzige Buchung/.test(f)), JSON.stringify(r));
  w.db.ktNachIds = async () => { throw new Error("Netz weg"); };
  const r2 = await w.lauf(b);
  pruefe("T20b", "Lesefehler: Kontrolle ausgelassen statt falschem Alarm", r2.abweichungen === null && r2.geheilt === 0 && r2.fehler.some((f) => /Kontrolle ausgelassen/.test(f)), JSON.stringify(r2));
}
{ // T21 Altbestand (Absage vor HEILEN_AB) wird nur gemeldet; Gedaechtnis haelt auch nach 8 Tagen; Trockenlauf schreibt nichts
  const w = neueWelt();
  const a = buchung("a1@google.com", "20261222T090000Z", null), b = buchung("b1@google.com", "20261223T090000Z", null);
  await w.lauf([a, b], new Date("2026-12-09T09:00:00Z"), "2026-12-09"); w.app();
  await w.lauf([b], new Date("2026-12-09T10:00:00Z"), "2026-12-09"); w.app(); // Absage am 09.12. = Altbestand
  const tot = [...w.kt.values()].find((t) => t.geloescht); tot.geloescht = false;
  const r = await w.lauf([b]);
  pruefe("T21", "Altbestand: wieder aufgetauchter Termin gemeldet, nicht entfernt", r.abweichungen === 1 && r.geheilt === 0 && tot.geloescht === false, JSON.stringify(r));
  const w2 = neueWelt();
  await w2.lauf([a, b]); w2.app(); await w2.lauf([b]); w2.app();
  const t2 = [...w2.kt.values()].find((t) => t.geloescht); t2.geloescht = false;
  const g1 = await w2.lauf([b]); w2.app(); t2.geloescht = false;
  const g2 = await w2.lauf([b], new Date("2026-12-18T13:00:00Z"), "2026-12-18");
  pruefe("T21b", "Gedaechtnis: 8 Tage spaeter wird nicht erneut entfernt", g1.geheilt === 1 && g2.geheilt === 0 && t2.geloescht === false, JSON.stringify([g1, g2]));
  const w3 = neueWelt();
  await w3.lauf([a, b]); w3.app();
  const vorher = JSON.stringify(w3.pb), logVorher = w3.log.length;
  const v = (await abgleichLauf(w3.db, parseICS(ics([b, buchung("c1@google.com", "20261224T090000Z", null)])), JETZT, HEUTE, true)).ergebnis;
  pruefe("T21c", "Trockenlauf (preview): zaehlt 1 Absage + 1 neu, schreibt nichts", v.storniert === 1 && v.angelegt === 1 && JSON.stringify(w3.pb) === vorher && w3.log.length === logVorher, JSON.stringify(v));
}
{ // T18 Buero: Zeile auf der Startseite
  const { readFile } = await import("node:fs/promises");
  const src = await readFile(new URL("../buero.js", import.meta.url), "utf8");
  const f = src.slice(src.indexOf("function lcAbgleichZeile("), src.indexOf("/* ---------- Heute ---------- */"));
  const S = {}; const esc = (x) => String(x).replace(/</g, "&lt;");
  const zeile = new Function("S", "esc", f + "; return lcAbgleichZeile;")(S, esc);
  const t0 = Date.parse("2026-12-10T09:00:00Z");
  S.lcAbgleich = { lauf_am: "2026-12-10T08:58:00Z", abweichungen: 0, zahlen: {} };
  const leer = zeile(t0);
  S.lcAbgleich = { lauf_am: "2026-12-10T08:58:00Z", abweichungen: 3, zahlen: { zu_viel: 2, fehlt_im_kompass: 1 } };
  const gelb = zeile(t0);
  S.lcAbgleich = { lauf_am: "2026-12-10T08:00:00Z", abweichungen: 0, zahlen: {} };
  const rot = zeile(t0);
  S.lcAbgleich = null;
  pruefe("T18", "Buero: 0 = keine Zeile, 3 = gelbe Zeile mit Aufteilung, alter Lauf = rote Zeile, keine Tabelle = nichts",
    leer === "" && /aufgabe gelb/.test(gelb) && /<b>3<\/b>/.test(gelb) && /2 im Kompass zu viel/.test(gelb) && /1 im Kompass gelöscht/.test(gelb) && /aufgabe rot/.test(rot) && zeile(t0) === "", gelb + " | " + rot);
}

console.log(`\n${ok} ok, ${fehler} Fehler`);
if (fehler) process.exit(1);
