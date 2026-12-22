// Fahrlehrer-Kompass – Kalender-Abo (Runde 3, Team 4): reine Logik ohne Datenbank und ohne Netz.
// index.ts gibt die Datenbank-Zugriffe als "Deps" hinein; so prüft scripts/kalender-abo-test.mjs alles in Node.
//
// Datenschutz:
//  · Nur eigene Termine des Fahrlehrers (fahrlehrer_id UND fahrschule_id aus dem Abo, nie aus der Anfrage).
//  · Keine Telefonnummern, keine Adressen, keine Notizen, keine Unterschriften: Ein Termin hat hier nur Zeit und Titel.
//    (Ein Treffpunkt ist im Kompass kein Termin-Feld; Schüleradressen gehören nicht in fremde Kalender.)
//  · Namen standardmäßig gekürzt ("Max M."); freie Texte (Grund einer Sperre) nur bei "voller Name".
//  · Abgesagte/gelöschte Termine fehlen ganz (statt STATUS:CANCELLED): Ein abonnierter Kalender ersetzt bei jedem
//    Abruf den ganzen Inhalt, weggelassene Termine verschwinden also – und es wandern weniger Daten nach außen.
//  · Nichts wird protokolliert.

export type Namen = "kurz" | "voll" | "ohne";
export type Abo = { fahrlehrer_id: string; fahrschule_id: string; namen?: string | null };
export type Profil = { id: string; fahrschule_id?: string | null; rolle?: string | null; aktiv?: boolean | null; faehrt_selbst?: boolean | null };
export type Termin = {
  id: string; datum: string; von?: string | null; bis?: string | null; art?: string | null; status?: string | null;
  schueler_id?: string | null; interessent_name?: string | null; aktualisiert_am?: string | null;
  payload?: Record<string, unknown> | null;
};
export type Pruefung = { id: string; datum: string; schueler_id?: string | null; aktualisiert_am?: string | null; payload?: Record<string, unknown> | null };

export interface Deps {
  jetzt(): Date;
  findeAbo(tokenHash: string): Promise<Abo | null>;
  ladeProfil(id: string): Promise<Profil | null>;
  fahrschuleAktiv(id: string): Promise<boolean>;
  ladeTermine(fahrlehrer: string, fahrschule: string, von: string, bis: string): Promise<Termin[]>;
  ladePruefungen(fahrlehrer: string, fahrschule: string, von: string, bis: string): Promise<Pruefung[]>;
  ladeSchuelerNamen(ids: string[], fahrschule: string): Promise<Record<string, string>>;
  merkeAbruf(fahrlehrer: string): Promise<void>;
}

export const TAGE_ZURUECK = 30;
export const TAGE_VOR = 180;
const PRUEFUNG_MIN = 55;
const ABGESAGT = ["abgebrochen", "nicht erschienen", "abgesagt", "storniert", "geplatzt"];
const NUR_BUERO = ["vortest", "simulator", "beratung", "mpu"]; // wie in App und Datenbank (W28)
// Gleiche Berechtigung wie _kalAboDarf in der App: Fahrlehrer, Super-Admin, Leitung nur wenn sie selbst fährt
const darfProfil = (p: Profil) => p.rolle === "fahrlehrer" || p.rolle === "super_admin" || (p.rolle === "fahrschule_admin" && p.faehrt_selbst === true);
const ART: Record<string, string> = {
  fahrstunde: "Fahrstunde", nacht: "Nachtfahrt", sonder: "Sonderfahrt", schalt: "Schaltkompetenz",
  theorie: "Theorie", block: "Blockiert", pruefung: "Prüfung", ersthilfe: "Erste Hilfe",
};

export const tokenOk = (t: unknown): t is string => typeof t === "string" && /^[0-9a-f]{64}$/.test(t);

export async function sha256Hex(text: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- Datum ----------
export function berlinHeute(jetzt: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(jetzt);
}
export function plusTage(iso: string, n: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const minuten = (hm: unknown): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hm ?? ""));
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return +m[1] * 60 + +m[2];
};
const kompakt = (iso: string) => iso.replace(/-/g, "");
function lokal(iso: string, min: number): string {
  if (min >= 1440) { iso = plusTage(iso, 1); min -= 1440; }
  return kompakt(iso) + "T" + String(Math.floor(min / 60)).padStart(2, "0") + String(min % 60).padStart(2, "0") + "00";
}
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

// ---------- Namen ----------
export function nameFuer(voll: unknown, art: Namen): string {
  const n = String(voll ?? "").replace(/\s+/g, " ").trim();
  if (!n || art === "ohne") return "";
  if (art === "voll") return n;
  // "Mustermann, Max" → "Max M."; sonst erster Vorname + Anfangsbuchstabe des letzten Wortes
  const komma = n.split(",");
  const teile = (komma.length > 1 ? komma[1] + " " + komma[0] : n).trim().split(" ");
  if (teile.length < 2) return teile[0] || "";
  const vor = teile[0];
  const nach = komma.length > 1 ? komma[0].trim().split(" ").pop()! : teile[teile.length - 1];
  return vor + " " + Array.from(nach)[0].toUpperCase() + ".";
}

// ---------- ICS (RFC 5545) ----------
export function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n")
    .split("")
    .filter((z) => { const c = z.charCodeAt(0); return c > 31 && c !== 127; })
    .join("");
}
// Zeilen auf höchstens 75 Oktette falten, ohne ein Zeichen (UTF-8) zu zerschneiden
export function falte(zeile: string): string {
  const enc = new TextEncoder();
  let aus = "", laenge = 0;
  for (const z of zeile) {
    const b = enc.encode(z).length;
    if (laenge + b > 75) { aus += "\r\n "; laenge = 1; }
    aus += z; laenge += b;
  }
  return aus;
}

const ZEITZONE = [
  "BEGIN:VTIMEZONE", "TZID:Europe/Berlin",
  "BEGIN:DAYLIGHT", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0200", "TZNAME:CEST", "DTSTART:19700329T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT",
  "BEGIN:STANDARD", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0100", "TZNAME:CET", "DTSTART:19701025T030000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD",
  "END:VTIMEZONE",
];

export type Ereignis = { uid: string; datum: string; von: number | null; bis: number | null; titel: string; stand: Date };

export function baueIcs(ereignisse: Ereignis[]): string {
  const z = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Fahrlehrer-Kompass//Kalender-Abo//DE", "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:Fahrschul-Termine", "X-WR-TIMEZONE:Europe/Berlin",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H", ...ZEITZONE,
  ];
  for (const e of ereignisse) {
    z.push("BEGIN:VEVENT", "UID:" + e.uid, "DTSTAMP:" + utc(e.stand));
    if (e.von === null) {
      z.push("DTSTART;VALUE=DATE:" + kompakt(e.datum), "DTEND;VALUE=DATE:" + kompakt(plusTage(e.datum, 1)));
    } else {
      const bis = e.bis === null || e.bis === e.von ? e.von + 45 : e.bis < e.von ? e.bis + 1440 : e.bis; // über Mitternacht: Ende am Folgetag (wie terminEndeMin)
      z.push("DTSTART;TZID=Europe/Berlin:" + lokal(e.datum, e.von), "DTEND;TZID=Europe/Berlin:" + lokal(e.datum, bis));
    }
    z.push("SUMMARY:" + escapeText(e.titel), "END:VEVENT");
  }
  z.push("END:VCALENDAR");
  return z.map(falte).join("\r\n") + "\r\n";
}

const text = (x: unknown) => (typeof x === "string" ? x : "");

export function ereignisseAus(termine: Termin[], pruefungen: Pruefung[], schueler: Record<string, string>, namen: Namen, jetzt: Date): Ereignis[] {
  const stand = (s: string | null | undefined) => { const d = new Date(s || ""); return isNaN(d.getTime()) ? jetzt : d; };
  const uid = (art: string, id: string) => art + "-" + String(id).replace(/[^A-Za-z0-9._-]/g, "") + "@fahrlehrer-kompass";
  const aus: Ereignis[] = [];
  const pruefungDa = new Set<string>();
  for (const t of termine) {
    const art = t.art || "fahrstunde";
    const status = text((t.payload || {}).status) || t.status || ""; // wie im Büro
    if (!t.datum || ABGESAGT.includes(status) || NUR_BUERO.includes(art)) continue;
    if (art === "pruefung" && t.schueler_id) {
      const k = t.schueler_id + "|" + t.datum;
      if (pruefungDa.has(k)) continue; // dieselbe Prüfung nicht doppelt
      pruefungDa.add(k);
    }
    const p = t.payload || {};
    let titel = ART[art] || "Termin";
    let zusatz = "";
    if (art === "block") {
      if (p.blockTyp === "urlaub") titel = "Urlaub";
      if (namen === "voll") zusatz = text(p.name).trim(); // freier Text kann Namen enthalten
    } else if (art === "theorie") {
      const l = String(p.lektion ?? "").trim();
      if (l) titel += " (Lektion " + l + ")";
    } else {
      zusatz = nameFuer((t.schueler_id && schueler[t.schueler_id]) || t.interessent_name || text(p.interessent_name) || text(p.name), namen);
    }
    let von = minuten(t.von), bis = minuten(t.bis);
    if (von === 0 && bis !== null && bis >= 1439) von = bis = null; // ganzer Tag
    aus.push({ uid: uid("t", t.id), datum: t.datum, von, bis, titel: zusatz && zusatz !== titel ? titel + " · " + zusatz : titel, stand: stand(t.aktualisiert_am) });
  }
  // Prüfungen, die (noch) keinen Kalender-Termin haben
  for (const x of pruefungen) {
    if (!x.datum || (x.schueler_id && pruefungDa.has(x.schueler_id + "|" + x.datum))) continue;
    if (x.schueler_id) pruefungDa.add(x.schueler_id + "|" + x.datum);
    const von = minuten((x.payload || {}).von) ?? 9 * 60; // wie in der App: ohne Uhrzeit 9:00
    const n = nameFuer((x.schueler_id && schueler[x.schueler_id]) || text((x.payload || {}).name), namen);
    aus.push({ uid: uid("p", x.id), datum: x.datum, von, bis: von + PRUEFUNG_MIN, titel: n ? "Prüfung · " + n : "Prüfung", stand: stand(x.aktualisiert_am) });
  }
  return aus.sort((a, b) => a.datum.localeCompare(b.datum) || (a.von ?? -1) - (b.von ?? -1));
}

// ---------- Anfrage ----------
export type Antwort = { status: number; headers: Record<string, string>; body: string };
const klartext = (status: number, body: string): Antwort => ({ status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }, body });
const NICHT_DA = () => klartext(404, "Not found"); // immer gleich: verrät nicht, ob es den Link je gab

export async function behandle(methode: string, url: string, deps: Deps): Promise<Antwort> {
  if (methode !== "GET" && methode !== "HEAD") return NICHT_DA();
  let t: string | null = null;
  try { t = new URL(url).searchParams.get("t"); } catch (_e) { return NICHT_DA(); }
  if (!tokenOk(t)) return NICHT_DA();
  try {
    const abo = await deps.findeAbo(await sha256Hex(t));
    if (!abo) return NICHT_DA();
    const p = await deps.ladeProfil(abo.fahrlehrer_id);
    if (!p || p.aktiv === false || !darfProfil(p) || p.fahrschule_id !== abo.fahrschule_id) return NICHT_DA();
    if (!(await deps.fahrschuleAktiv(abo.fahrschule_id))) return NICHT_DA();
    const jetzt = deps.jetzt();
    const heute = berlinHeute(jetzt);
    const von = plusTage(heute, -TAGE_ZURUECK), bis = plusTage(heute, TAGE_VOR);
    const [termine, pruefungen] = await Promise.all([
      deps.ladeTermine(abo.fahrlehrer_id, abo.fahrschule_id, von, bis),
      deps.ladePruefungen(abo.fahrlehrer_id, abo.fahrschule_id, von, bis),
    ]);
    const namen: Namen = abo.namen === "voll" || abo.namen === "ohne" ? abo.namen : "kurz";
    const ids = namen === "ohne" ? [] : [...new Set([...termine, ...pruefungen].map((x) => x.schueler_id).filter((x): x is string => !!x))];
    const schueler = ids.length ? await deps.ladeSchuelerNamen(ids, abo.fahrschule_id) : {};
    const ics = baueIcs(ereignisseAus(termine, pruefungen, schueler, namen, jetzt));
    try { await deps.merkeAbruf(abo.fahrlehrer_id); } catch (_e) { /* nur ein Merker */ }
    return {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="fahrschul-termine.ics"',
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex",
      },
      body: methode === "HEAD" ? "" : ics,
    };
  } catch (_e) {
    // Datenbankfehler: NIE einen leeren Kalender liefern (sonst wären die abonnierten Termine weg)
    return klartext(503, "Service unavailable");
  }
}
