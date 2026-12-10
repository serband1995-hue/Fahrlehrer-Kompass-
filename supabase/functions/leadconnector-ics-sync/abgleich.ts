// Abgleich Google-Kalender "Fahrschule Boost" (LeadConnector) -> public_bookings -> Kompass-Kalender.
// Reine Logik ohne Supabase: index.ts reicht eine kleine Datenbank-Schnittstelle (DbPort) herein,
// scripts/lc-abgleich-test.mjs eine nachgebaute im Speicher. So laesst sich jeder Fall ohne Netz pruefen.
//
// Fehlerbehebung 10.12.2026 (Befund: Werkstatt Termin-Abgleich):
//  1. Absagen laufen VOR den Neuanlagen. Vorher scheiterte eine neue Buchung auf einem gerade frei
//     gewordenen Platz am Doppelbuchungs-Schutz (public_bookings_no_double_booking).
//  2. Die Sperre "zu viele Absagen auf einmal" greift nur noch, wenn der Feed wirklich einbricht
//     (mehr als 10 verschiedene Eintraege UND mehr als die Haelfte der laufenden). Vorher blockierte
//     schon die 11. echte Absage dauerhaft alle Absagen.
//  3. Kontroll-Bericht: Quelle gegen kalender_termine (nicht nur public_bookings). Ein Termin, dessen
//     Buchung storniert ist, der im Kompass aber wieder aktiv steht (z. B. altes Geraet hat ihn
//     zurueckgeschrieben), wird erneut zum Loeschen an die App gegeben (cancel_synced = false).
//     Die App legt ihn in den Papierkorb (Rueckweg bleibt). Nur ab heute, nur LeadConnector-Buchungen
//     (keine Mail: die App schickt fuer LeadConnector-Termine nie eine Absage), hoechstens 10 je Lauf.
//  4. Jeder Lauf schreibt eine Zeile in lc_abgleich_log (nur Zahlen und gekuerzte Kennungen).

import { berlinTeile, parseDT, plusTage, sperrzeiten, type RohEvent } from "./ics.ts";

export const VORLAUF_TAGE = 150;          // wie weit in die Zukunft Eintraege uebernommen werden
export const MAX_STORNOS_PRO_LAUF = 10;   // ab hier zusaetzlich die Haelfte-Regel (Feed-Einbruch)
export const MAX_HEILEN_PRO_LAUF = 10;    // wieder aufgetauchte Termine je Lauf
// Geheilt werden nur Absagen ab diesem Zeitpunkt. Aeltere Faelle (Altbestand) werden nur gemeldet - die
// entscheidet Serband (Richter W47). Beim Einspielen auf den Einspiel-Zeitpunkt setzen.
export const HEILEN_AB = "2026-12-10T18:05:00Z";
export const GEDAECHTNIS_TAGE = 160;      // so lange merkt sich der Abgleich jede Heilung (Fenster 150 Tage + Puffer)
export const NICHT_UEBERNOMMEN_NACH_MIN = 60; // so lange darf eine Buchung auf die App warten, bevor sie zaehlt
export const BUCHUNGSLINK = /\/widget\/(?:booking|cancel-booking)\/([A-Za-z0-9]+)/;
const FELDER = ["datum", "von", "bis", "schueler_name", "schueler_telefon", "schueler_email", "subtyp", "fahrzeug_typ", "fahrzeug", "art", "block_typ"];

export const fensterEnde = (heute: string) => plusTage(heute, VORLAUF_TAGE);

export type Soll = { key: string; basis: string; sperre: boolean; satz: Record<string, unknown> };

// ---------------------------------------------------------------- Soll aus dem Feed
export function sollBauen(alle: RohEvent[], zuordnungen: any[], heute: string, bisDatum: string, fehler: string[]) {
  const zuMap = new Map(zuordnungen.map((z: any) => [z.kalender_id, z]));
  // Sperrzeiten gehoeren dem Fahrlehrer dieses Kalenders - eindeutig nur, wenn es genau einen gibt.
  const fahrlehrerIds = [...new Set(zuordnungen.map((z: any) => z.fahrlehrer_id))];
  const sperrFahrlehrer = fahrlehrerIds.length === 1 ? fahrlehrerIds[0] : null;
  const soll: Soll[] = [];
  const imFeed = new Set<string>(); // Schluessel aller gueltigen Eintraege im Feed
  let uebersprungen = 0, buchungenImFeed = 0;

  for (const ev of alle) {
    const kalM = ev.description.match(BUCHUNGSLINK);
    if (!kalM || !ev.uid) continue;
    if (ev.status !== "CANCELLED") { imFeed.add(ev.uid); buchungenImFeed++; }
    const start = parseDT(ev.dtstart);
    if (!start || start.zeit === null || start.datum < heute || start.datum > bisDatum || ev.status === "CANCELLED") continue;
    const zu: any = zuMap.get(kalM[1]);
    if (!zu) { uebersprungen++; continue; }
    const ende = ev.dtend ? parseDT(ev.dtend) : null;
    let bis = ende?.zeit ?? "";
    if (!bis) {
      const [h, m] = start.zeit.split(":").map(Number);
      const ges = h * 60 + m + 90;
      bis = `${String(Math.floor(ges / 60) % 24).padStart(2, "0")}:${String(ges % 60).padStart(2, "0")}`;
    }
    const tel = ev.description.match(/Phone:-\s*([^\n]+)/);
    const mail = ev.description.match(/Email:-\s*([^\n]+)/);
    soll.push({
      key: ev.uid, basis: ev.uid, sperre: false,
      satz: {
        fahrlehrer_id: zu.fahrlehrer_id, fahrzeug_typ: zu.fahrzeug_typ, fahrzeug: zu.fahrzeug ?? null,
        subtyp: /\bPP\b/.test(ev.summary) ? "sonder" : (zu.subtyp ?? "uebung"),
        art: null, block_typ: null, datum: start.datum, von: start.zeit, bis,
        schueler_name: ev.summary.replace(/\s*\bPP\b\s*$/, "").trim() || "Online-Buchung (LeadConnector)",
        schueler_telefon: tel ? tel[1].trim() : null, schueler_email: mail ? mail[1].trim() : null,
        status: "bestaetigt", lc_termin_id: ev.uid, reminder_sent: true,
      },
    });
  }

  const sperren = sperrzeiten(alle.filter((ev) => !BUCHUNGSLINK.test(ev.description)), heute, bisDatum, fehler);
  if (sperren.length && !sperrFahrlehrer) {
    fehler.push("Sperrzeiten nicht zuordenbar: lc_zuordnung enthaelt nicht genau einen Fahrlehrer");
  } else {
    for (const s of sperren) {
      imFeed.add(s.key);
      soll.push({
        key: s.key, basis: s.basis, sperre: true,
        satz: {
          fahrlehrer_id: sperrFahrlehrer, fahrzeug_typ: null, fahrzeug: null, subtyp: "uebung",
          art: s.art, block_typ: s.block_typ, datum: s.datum, von: s.von, bis: s.bis,
          schueler_name: s.titel.slice(0, 100), schueler_telefon: null, schueler_email: null,
          status: "bestaetigt", lc_termin_id: s.key, reminder_sent: true,
        },
      });
    }
  }
  return { soll, imFeed, uebersprungen, fahrlehrerIds, buchungenImFeed };
}

// ---------------------------------------------------------------- Absagen
// laufende: bestaetigte Google-Eintraege ab heute im Fenster. Gibt zurueck, was storniert wird, oder warum nichts.
// feedEintraege: Anzahl aller Eintraege im Feed (auch abgesagte). 0 = Feed kaputt oder leer.
// buchungenImFeed: erkannte Buchungen (mit Buchungslink) im Feed. 0 bei >= 3 laufenden Buchungen = Feed ohne Buchungen -> verdaechtig.
export function stornosPlanen(laufende: any[], imFeed: Set<string>, feedEintraege: number = imFeed.size, buchungenImFeed: number = -1) {
  const zuStornieren = laufende.filter((b) => !imFeed.has(b.lc_termin_id));
  const basis = (b: any) => String(b.lc_termin_id).split("|")[0];
  const betroffen = new Set(zuStornieren.map(basis));
  const alleBasis = new Set(laufende.map(basis));
  if (!zuStornieren.length) return { stornos: [] as any[], blockiert: null as string | null };
  if (feedEintraege === 0) return { stornos: [], blockiert: `Feed leer - ${betroffen.size} Eintraege nicht storniert` };
  const laufendeBuchungen = laufende.filter((b) => !b.art).length;
  if (buchungenImFeed === 0 && laufendeBuchungen >= 3) return { stornos: [], blockiert: `Feed ohne eine einzige Buchung - ${laufendeBuchungen} Buchungen nicht storniert` };
  if (betroffen.size > MAX_STORNOS_PRO_LAUF && betroffen.size * 2 > alleBasis.size) {
    return { stornos: [], blockiert: `${betroffen.size} von ${alleBasis.size} Eintraegen auf einmal verschwunden - Feed wirkt unvollstaendig, nichts storniert` };
  }
  return { stornos: zuStornieren, blockiert: null };
}

// ---------------------------------------------------------------- Neu / Aendern / Verschieben
export function aenderungenPlanen(soll: Soll[], vorhandenMap: Map<string, any>) {
  const neue: Soll[] = [];
  const updates: { id: string; aenderung: Record<string, unknown> }[] = [];
  const ersetzen: { id: string; key: string; warStorniert: boolean }[] = [];
  for (const s of soll) {
    const alt = vorhandenMap.get(s.key);
    if (!alt) { neue.push(s); continue; }
    const zeitGeaendert = alt.datum !== s.satz.datum || alt.von !== s.satz.von || alt.bis !== s.satz.bis;
    if (alt.status === "storniert" || (alt.merged && zeitGeaendert)) {
      // Alte Zeile unter anderer Kennung als storniert ablegen (loescht den uebernommenen Termin in der App),
      // dann als neue Zeile anlegen (erscheint in der App am neuen Termin). Die App kennt keine Verschiebung.
      ersetzen.push({ id: alt.id, key: s.key, warStorniert: alt.status === "storniert" });
      neue.push(s);
      continue;
    }
    const aenderung: Record<string, unknown> = {};
    for (const k of FELDER) if ((alt[k] ?? null) !== (s.satz[k] ?? null)) aenderung[k] = s.satz[k];
    if (Object.keys(aenderung).length) updates.push({ id: alt.id, aenderung });
  }
  return { neue, updates, ersetzen };
}

// ---------------------------------------------------------------- Kontrolle Quelle <-> Kompass
// Nur ein unberuehrter, kuenftiger Fahrstunden-Termin genau zur Zeit der Buchung darf wieder entfernt werden.
// Nie: von Hand verknuepft, unterschrieben, Nichterscheinen/Dauer eingetragen, Pruefung/Fahrcheck/Sperre, begonnen.
export function heilenErlaubt(r: any, t: any, heute: string, jetztZeit: string): boolean {
  const p = (t && t.payload) || {};
  if (p.onlineVerknuepft || p.signed || p.signaturUngueltig || p.noshow || p.tatsaechlicheDauer != null) return false;
  if (t.art && t.art !== "fahrstunde" && t.art !== "sonder") return false;
  if (t.status && t.status !== "geplant") return false;
  if (String(t.datum) !== String(r.datum) || t.von !== r.von) return false;
  if (String(t.datum) < heute || (String(t.datum) === heute && String(t.von || "") <= jetztZeit)) return false;
  return true;
}

// pb: public_bookings der Google-Eintraege ab heute (alle Status), kt: Map Termin-ID -> kalender_termine-Zeile.
// schonGeheilt: Buchungs-IDs, die in den letzten GEDAECHTNIS_TAGE schon einmal geheilt wurden - nie ein zweites Mal
// (holt jemand den Termin bewusst zurueck, arbeitet der Abgleich nicht dagegen; es bleibt bei der Meldung).
// jetztZeit: Berlin-Uhrzeit "HH:MM" - geheilt werden nur Termine, die noch nicht begonnen haben.
export function kontrolle(soll: Soll[], pb: any[], kt: Map<string, any>, heute: string, jetztMs: number, schonGeheilt: Set<string> = new Set(), jetztZeit = "23:59") {
  const z = { quelle: soll.length, passt: 0, wartet: 0, fehlt_buchung: 0, nicht_uebernommen: 0, fehlt_im_kompass: 0,
    zeit_abweichend: 0, dauer_abweichend: 0, zu_viel: 0 };
  const details: { art: string; id: string; datum: string; von: string }[] = [];
  const heilen: string[] = [];
  const notiz = (art: string, k: string, datum: any, von: any) => { if (details.length < 50) details.push({ art, id: String(k).slice(0, 8), datum: String(datum), von: String(von ?? "") }); };
  const aktivNachKey = new Map<string, any>();
  for (const r of pb) if (r.status === "bestaetigt" && r.lc_termin_id) aktivNachKey.set(r.lc_termin_id, r);
  const aktiv = (t: any) => t && !t.geloescht && !t.admin_entfernt_am && t.status !== "abgebrochen";

  for (const s of soll) {
    const r = aktivNachKey.get(s.key);
    if (!r) { z.fehlt_buchung++; notiz("fehlt_buchung", s.key, s.satz.datum, s.satz.von); continue; }
    if (!r.merged) {
      const alterMin = r.created_at ? (jetztMs - Date.parse(r.created_at)) / 60000 : 0;
      if (alterMin > NICHT_UEBERNOMMEN_NACH_MIN) { z.nicht_uebernommen++; notiz("nicht_uebernommen", s.key, r.datum, r.von); } else z.wartet++;
      continue;
    }
    const t = r.merged_lesson_id ? kt.get(r.merged_lesson_id) : null;
    if (!aktiv(t)) { z.fehlt_im_kompass++; notiz("fehlt_im_kompass", s.key, r.datum, r.von); continue; }
    if (String(t.datum) !== String(s.satz.datum) || t.von !== s.satz.von) { z.zeit_abweichend++; notiz("zeit_abweichend", s.key, s.satz.datum, s.satz.von); continue; }
    if (t.bis !== s.satz.bis) { z.dauer_abweichend++; notiz("dauer_abweichend", s.key, s.satz.datum, s.satz.von); continue; }
    z.passt++;
  }
  // Zu viel: Buchung storniert und an die App gemeldet, Termin steht aber (wieder) aktiv im Kompass.
  for (const r of pb) {
    if (r.status !== "storniert" || !r.merged || !r.merged_lesson_id || r.datum < heute) continue;
    const t = kt.get(r.merged_lesson_id);
    if (!aktiv(t)) continue;
    // Gleicher Termin inzwischen an eine andere, aktive Buchung gehaengt (Verschiebung zurueck) -> kein Fehler.
    if (pb.some((x) => x.status === "bestaetigt" && x.merged_lesson_id === r.merged_lesson_id)) continue;
    if (!r.cancel_synced) {
      // Absage liegt fuer die App bereit, wurde aber noch nicht abgeholt.
      const alterMin = r.storniert_at ? (jetztMs - Date.parse(r.storniert_at)) / 60000 : 0;
      if (alterMin <= NICHT_UEBERNOMMEN_NACH_MIN) { z.wartet++; continue; }
    }
    z.zu_viel++; notiz("zu_viel", r.lc_termin_id, r.datum, r.von);
    if (r.cancel_synced && r.storniert_at && Date.parse(r.storniert_at) >= Date.parse(HEILEN_AB) && heilenErlaubt(r, t, heute, jetztZeit) && !schonGeheilt.has(r.id) && heilen.length < MAX_HEILEN_PRO_LAUF) heilen.push(r.id);
  }
  const abweichungen = z.fehlt_buchung + z.nicht_uebernommen + z.fehlt_im_kompass + z.zeit_abweichend + z.dauer_abweichend + z.zu_viel;
  return { zahlen: z, abweichungen, details, heilen };
}

// ---------------------------------------------------------------- Ein ganzer Lauf
export interface DbPort {
  zuordnungen(): Promise<any[]>;
  pbNachKeys(keys: string[]): Promise<any[]>;
  pbLaufende(heute: string, bis: string): Promise<any[]>;          // status bestaetigt, Google-Kennung, im Fenster
  pbStornieren(ids: string[], jetztIso: string): Promise<string | null>;
  pbAendern(id: string, patch: Record<string, unknown>): Promise<string | null>;
  pbAnlegen(saetze: Record<string, unknown>[]): Promise<string | null>; // Fehlertext oder null; ganz oder gar nicht
  pbKontrolle(heute: string, bis: string): Promise<any[]>;          // alle Status, Google-Kennung, im Fenster
  ktNachIds(ids: string[]): Promise<any[]>;
  pbHeilen(ids: string[]): Promise<string | null>;                  // cancel_synced = false
  logSchreiben(zeile: Record<string, unknown>): Promise<void>;
  schonGeheilt(): Promise<string[] | null>;                          // Buchungs-IDs aus details.geheilt (GEDAECHTNIS_TAGE); null = unbekannt
}

// trocken = true: nur lesen (fuer ?preview=1). Alle Zaehler zeigen dann, was ein echter Lauf tun WUERDE.
export async function abgleichLauf(db: DbPort, alle: RohEvent[], jetzt: Date, heute: string, trocken = false) {
  if (trocken) db = { ...db, pbStornieren: async () => null, pbAendern: async () => null, pbAnlegen: async () => null, pbHeilen: async () => null, logSchreiben: async () => {} };
  const bisDatum = fensterEnde(heute);
  const jetztIso = jetzt.toISOString();
  const fehler: string[] = [];
  const zuordnungen = await db.zuordnungen();
  const { soll, imFeed, uebersprungen, fahrlehrerIds, buchungenImFeed } = sollBauen(alle, zuordnungen, heute, bisDatum, fehler);
  const meldungen = { neu: [] as any[], verschoben: [] as any[], storniert: [] as any[] };
  let angelegt = 0, aktualisiert = 0, verschoben = 0, storniert = 0;

  // 1) Absagen zuerst - macht Plaetze frei, bevor neue Buchungen kommen.
  const laufende = await db.pbLaufende(heute, bisDatum);
  const { stornos, blockiert } = stornosPlanen(laufende, imFeed, alle.length, buchungenImFeed);
  if (blockiert) fehler.push(blockiert);
  if (stornos.length) {
    const e = await db.pbStornieren(stornos.map((b) => b.id), jetztIso);
    if (e) fehler.push(e);
    else { storniert = stornos.length; for (const b of stornos) if (!b.art) meldungen.storniert.push(b); }
  }

  // 2) Neu / Aendern / Verschieben
  const vorhandenMap = new Map<string, any>();
  const keys = soll.map((s) => s.key);
  for (let i = 0; i < keys.length; i += 200) for (const r of await db.pbNachKeys(keys.slice(i, i + 200))) vorhandenMap.set(r.lc_termin_id, r);
  const { neue, updates, ersetzen } = aenderungenPlanen(soll, vorhandenMap);
  const ersetzt = new Set<string>();
  const nichtNeu = new Set<string>();
  for (const x of ersetzen) {
    const patch: Record<string, unknown> = { lc_termin_id: `${x.key}#ersetzt-${jetzt.getTime()}`, status: "storniert" };
    if (!x.warStorniert) patch.storniert_at = jetztIso;
    const e = await db.pbAendern(x.id, patch);
    if (e) { fehler.push(e); nichtNeu.add(x.key); continue; }
    if (!x.warStorniert) ersetzt.add(x.key);
  }
  for (const u of updates) { const e = await db.pbAendern(u.id, u.aenderung); if (e) fehler.push(e); else aktualisiert++; }
  const anzulegen = neue.filter((s) => !nichtNeu.has(s.key));
  for (let i = 0; i < anzulegen.length; i += 40) {
    let teil = anzulegen.slice(i, i + 40);
    if (await db.pbAnlegen(teil.map((s) => s.satz))) {
      // Ein einzelner Konflikt soll nicht den ganzen Block kosten: einzeln versuchen.
      const ok: Soll[] = [];
      for (const s of teil) { const e1 = await db.pbAnlegen([s.satz]); if (e1) fehler.push(`${String(s.key).slice(0, 8)} ${s.satz.datum} ${s.satz.von}: ${e1}`); else ok.push(s); }
      teil = ok;
    }
    for (const s of teil) {
      const war = ersetzt.has(s.key);
      if (war) verschoben++; else angelegt++;
      if (!s.sperre) (war ? meldungen.verschoben : meldungen.neu).push(s.satz);
    }
  }

  // 3) Kontrolle gegen den Kompass-Kalender und Heilen wieder aufgetauchter Termine
  // Lesefehler (DbPort wirft) -> keine Kontrolle in diesem Lauf, statt falschem Alarm oder falschem Heilen.
  let k: ReturnType<typeof kontrolle> | null = null;
  let geheilt = 0;
  const geheiltIds: string[] = [];
  try {
    const pbK = await db.pbKontrolle(heute, bisDatum);
    const ids = [...new Set(pbK.map((r) => r.merged_lesson_id).filter(Boolean))] as string[];
    const kt = new Map<string, any>();
    for (let i = 0; i < ids.length; i += 200) for (const t of await db.ktNachIds(ids.slice(i, i + 200))) kt.set(t.id, t);
    const schonListe = await db.schonGeheilt();
    k = kontrolle(soll, pbK, kt, heute, jetzt.getTime(), new Set(schonListe || []), berlinTeile(jetzt).zeit);
    if (schonListe === null) k.heilen = []; // ohne Gedaechtnis kein Heilen (sonst Gegenarbeiten moeglich)
  } catch (e) {
    fehler.push(`Kontrolle ausgelassen: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200));
  }
  if (k && k.heilen.length) { const e = await db.pbHeilen(k.heilen); if (e) fehler.push(e); else { geheilt = k.heilen.length; geheiltIds.push(...k.heilen); } }

  const abweichungen = k ? k.abweichungen : null;
  const ergebnis = { angelegt, aktualisiert, verschoben, storniert, uebersprungen, geheilt, abweichungen, kontrolle: k ? k.zahlen : null, fehler };
  await db.logSchreiben({
    fahrlehrer_ids: fahrlehrerIds, abweichungen: abweichungen ?? 0,
    zahlen: { ...(k ? k.zahlen : { kontrolle_ausgelassen: 1 }), angelegt, aktualisiert, verschoben, storniert, uebersprungen, geheilt, fehler: fehler.length, blockiert: blockiert ? 1 : 0 },
    details: { abweichungen: k ? k.details : [], geheilt: geheiltIds, fehler: fehler.slice(0, 10).map((f) => f.slice(0, 200)) },
  });
  return { ergebnis, meldungen };
}
