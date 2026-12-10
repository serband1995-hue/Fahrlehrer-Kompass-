// Kalender-Logik fuer leadconnector-ics-sync: iCal lesen, Wiederholungen aufloesen, auf Tage verteilen.
// Bewusst ohne Abhaengigkeiten, damit sie sich lokal testen laesst (scripts/lc-abgleich-test.mjs).
// Stand: unveraendert aus der Live-Fassung v8 (10.12.2026 ins Repo uebernommen).

export type RohEvent = {
  uid: string; summary: string; description: string; status: string;
  dtstart: string; dtend: string; rrule: string; exdate: string; recurrenceId: string;
};
export type DT = { datum: string; zeit: string | null }; // zeit null = ganztaegig
export type Stueck = { datum: string; von: string; bis: string };

// Minimaler ICS-Parser: entfaltet Zeilen (RFC5545) und liest VEVENT-Bloecke. Parameter wie TZID werden
// weggelassen - der Kalender "Fahrschule Boost" steht auf Europe/Berlin.
export function parseICS(text: string): RohEvent[] {
  const entfaltet = text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "");
  const events: RohEvent[] = [];
  let cur: Record<string, string> | null = null;
  for (const roh of entfaltet.split("\n")) {
    if (roh === "BEGIN:VEVENT") { cur = {}; continue; }
    if (roh === "END:VEVENT") {
      if (cur) {
        events.push({
          uid: cur["UID"] || "", summary: cur["SUMMARY"] || "", description: cur["DESCRIPTION"] || "",
          status: (cur["STATUS"] || "").toUpperCase(), dtstart: cur["DTSTART"] || "", dtend: cur["DTEND"] || "",
          rrule: cur["RRULE"] || "", exdate: cur["EXDATE"] || "", recurrenceId: cur["RECURRENCE-ID"] || "",
        });
      }
      cur = null; continue;
    }
    if (!cur) continue;
    const i = roh.indexOf(":");
    if (i < 0) continue;
    const key = roh.slice(0, i).split(";")[0];
    const wert = roh.slice(i + 1).replace(/\\n/g, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";");
    cur[key] = (cur[key] ? cur[key] + "\n" : "") + wert;
  }
  return events;
}

const BERLIN_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
export function berlinTeile(d: Date): { datum: string; zeit: string } {
  const f = BERLIN_FMT.formatToParts(d);
  const g = (t: string) => f.find((x) => x.type === t)?.value ?? "";
  return { datum: `${g("year")}-${g("month")}-${g("day")}`, zeit: `${g("hour")}:${g("minute")}` };
}

// "20260926T100000" (Berlin), "20260926T080000Z" (UTC) oder "20260926" (ganztaegig)
export function parseDT(wert: string): DT | null {
  const w = (wert || "").trim();
  let m = w.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if (m) {
    const [, y, mo, d, h, mi, , z] = m;
    if (z) return berlinTeile(new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi)));
    return { datum: `${y}-${mo}-${d}`, zeit: `${h}:${mi}` };
  }
  m = w.match(/^(\d{4})(\d{2})(\d{2})$/);
  return m ? { datum: `${m[1]}-${m[2]}-${m[3]}`, zeit: null } : null;
}

export function plusTage(iso: string, tage: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}
export function tageZwischen(a: string, b: string): number {
  return Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000);
}
function wochentag(iso: string): number { return new Date(iso + "T12:00:00Z").getUTCDay(); } // 0 = Sonntag
const WT: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

// Startdaten aller Vorkommen im Fenster [ab, bis]. Unterstuetzt DAILY und WEEKLY (BYDAY, INTERVAL, COUNT,
// UNTIL) - das deckt "jeden Samstag" und "Mo-Fr" ab. Andere Regeln: nur das erste Vorkommen (hinweis gesetzt).
export function vorkommen(start: string, rrule: string, ausgelassen: Set<string>, ab: string, bis: string): { daten: string[]; hinweis?: string } {
  if (!rrule) return { daten: start >= ab && start <= bis ? [start] : [] };
  const r: Record<string, string> = {};
  for (const teil of rrule.split(";")) { const [k, v] = teil.split("="); if (k) r[k.toUpperCase()] = v || ""; }
  const intervall = Math.max(1, parseInt(r.INTERVAL || "1", 10) || 1);
  const anzahl = r.COUNT ? Math.max(0, parseInt(r.COUNT, 10) || 0) : Infinity;
  const bisRegel = r.UNTIL ? parseDT(r.UNTIL)?.datum : undefined;
  const ende = bisRegel && bisRegel < bis ? bisRegel : bis;
  const daten: string[] = [];
  let n = 0;
  const nimm = (d: string) => { n++; if (d >= ab && !ausgelassen.has(d)) daten.push(d); };
  if (r.FREQ === "DAILY") {
    for (let d = start, k = 0; d <= ende && n < anzahl && k < 2000; d = plusTage(d, intervall), k++) nimm(d);
    return { daten };
  }
  if (r.FREQ === "WEEKLY") {
    const tage = (r.BYDAY ? r.BYDAY.split(",").map((x) => WT[x.trim().slice(-2).toUpperCase()]).filter((x) => x !== undefined) : [wochentag(start)])
      .map((t) => (t + 6) % 7).sort((a, b) => a - b); // Montag = 0
    const montag = plusTage(start, -((wochentag(start) + 6) % 7));
    for (let w = montag, k = 0; w <= ende && n < anzahl && k < 600; w = plusTage(w, 7 * intervall), k++) {
      for (const t of tage) {
        const d = plusTage(w, t);
        if (d < start) continue;
        if (d > ende || n >= anzahl) break;
        nimm(d);
      }
    }
    return { daten };
  }
  return { daten: start >= ab && start <= bis ? [start] : [], hinweis: `Wiederholung ${r.FREQ || "?"} nicht unterstuetzt - nur erster Termin` };
}

// Einen Eintrag auf Kalendertage verteilen: ganztaegig -> 00:00-23:59 je Tag (wie "Zeit blockieren" in der App),
// ueber Mitternacht -> erster Tag bis 23:59, volle Tage dazwischen, letzter Tag ab 00:00.
export function tagesStuecke(s: DT, e: DT | null): Stueck[] {
  const out: Stueck[] = [];
  if (s.zeit === null) {
    const letzter = e && e.zeit === null ? plusTage(e.datum, -1) : s.datum;
    for (let d = s.datum, k = 0; d <= (letzter < s.datum ? s.datum : letzter) && k < 60; d = plusTage(d, 1), k++) out.push({ datum: d, von: "00:00", bis: "23:59" });
    return out;
  }
  const eDatum = e?.datum ?? s.datum;
  const eZeit = e?.zeit ?? s.zeit;
  if (eDatum <= s.datum) return [{ datum: s.datum, von: s.zeit, bis: eZeit > s.zeit ? eZeit : s.zeit }];
  out.push({ datum: s.datum, von: s.zeit, bis: "23:59" });
  for (let d = plusTage(s.datum, 1), k = 0; d < eDatum && k < 60; d = plusTage(d, 1), k++) out.push({ datum: d, von: "00:00", bis: "23:59" });
  if (eZeit > "00:00") out.push({ datum: eDatum, von: "00:00", bis: eZeit });
  return out;
}

// Sperrzeit einordnen: "Theorie" -> eigene Terminart, sonst Blockiert (Typ Urlaub oder Sonstiges).
export function sperrArt(titel: string): { art: "block" | "theorie"; block_typ: "urlaub" | "sonstiges" | null } {
  if (/theorie/i.test(titel)) return { art: "theorie", block_typ: null };
  return { art: "block", block_typ: /urlaub|ferien/i.test(titel) ? "urlaub" : "sonstiges" };
}

export type Sperre = { key: string; basis: string; titel: string; art: "block" | "theorie"; block_typ: string | null } & Stueck;

// Alle Sperrzeiten (Eintraege ohne Buchungslink) im Fenster [ab, bis], je Kalendertag ein Stueck.
// Schluessel: "<UID>|<urspruengliches Datum>|<Tag>" - bleibt gleich, solange der Eintrag nicht verschoben wird.
export function sperrzeiten(events: RohEvent[], ab: string, bis: string, hinweise: string[]): Sperre[] {
  const ersetzt = new Map<string, Set<string>>(); // UID -> Daten, die durch eine Einzelaenderung ersetzt wurden
  for (const ev of events) {
    if (!ev.recurrenceId) continue;
    const rid = parseDT(ev.recurrenceId);
    if (rid) { if (!ersetzt.has(ev.uid)) ersetzt.set(ev.uid, new Set()); ersetzt.get(ev.uid)!.add(rid.datum); }
  }
  const out: Sperre[] = [];
  for (const ev of events) {
    if (!ev.uid || ev.status === "CANCELLED") continue;
    const s = parseDT(ev.dtstart);
    if (!s) continue;
    const e = ev.dtend ? parseDT(ev.dtend) : null;
    const dauerTage = e ? tageZwischen(s.datum, e.datum) : 0;
    const titel = (ev.summary || "").trim() || "Blockiert";
    const { art, block_typ } = sperrArt(titel);
    let starts: string[];
    let basisDatum = (d: string) => d;
    if (ev.recurrenceId) {
      const rid = parseDT(ev.recurrenceId);
      starts = [s.datum];
      basisDatum = () => rid ? rid.datum : s.datum;
    } else {
      const aus = new Set<string>(ersetzt.get(ev.uid) || []);
      for (const x of (ev.exdate || "").split(/[\n,]/)) { const d = parseDT(x); if (d) aus.add(d.datum); }
      // Etwas frueher anfangen, damit mehrtaegige Eintraege, die vor heute beginnen, noch erfasst werden.
      const v = vorkommen(s.datum, ev.rrule, aus, plusTage(ab, -Math.max(0, dauerTage)), bis);
      if (v.hinweis) hinweise.push(`${titel}: ${v.hinweis}`);
      starts = v.daten;
    }
    for (const d of starts) {
      const occS: DT = { datum: d, zeit: s.zeit };
      const occE: DT | null = e ? { datum: plusTage(d, dauerTage), zeit: e.zeit } : null;
      for (const st of tagesStuecke(occS, occE)) {
        if (st.datum < ab || st.datum > bis) continue;
        out.push({ key: `${ev.uid}|${basisDatum(d)}|${st.datum}`, basis: ev.uid, titel, art, block_typ, ...st });
      }
    }
  }
  return out;
}
