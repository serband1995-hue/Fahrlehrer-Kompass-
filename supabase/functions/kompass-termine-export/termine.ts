// Reine Rechenlogik (ohne Datenbank), damit sie getestet werden kann: werkzeuge/edge-functions/pruefe-termine.mjs
// Aus den kommenden, geplanten Praxisprüfungen und den aktiven Schülern wird je Schüler der FRÜHESTE Termin (W45c; vorher je Telefonnummer).
export type Pruefung = { schueler_id: string | null; datum: string };
export type Schueler = { id: string; telefon: string | null; status: string | null; name?: string | null };

export function berlinHeute(jetzt = new Date()): string {
  // sv-SE liefert JJJJ-MM-TT
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(jetzt);
}

// Gleiche Nummer bei mehreren aktiven Schülern (Geschwister, Familie). Seit W45c (07.12.2026) nur noch zur Auskunft:
// die Einträge tragen jetzt kompass_schueler_id und name, die Akademie unterscheidet Geschwister selbst.
export function mehrdeutigeNummern(schueler: Schueler[]): Set<string> {
  const z = new Map<string, number>();
  for (const s of schueler) { if (s && s.status === "aktiv" && s.telefon) { const t = String(s.telefon).replace(/\(0\)/g, "").replace(/[\s\-\/().]/g, ""); z.set(t, (z.get(t) || 0) + 1); } }
  return new Set(Array.from(z.entries()).filter(([, n]) => n > 1).map(([t]) => t));
}
// W45c: Name fuer die Akademie (leer -> Feld name faellt im Eintrag weg). Zusaetze in Klammern fallen weg ("Lena Beispiel (Mutter)" -> "Lena Beispiel"), auch eine
// nicht geschlossene Klammer bis zum Ende; danach Rand-Leerzeichen weg und mehrere Leerzeichen zu einem.
export function nameKurz(n: string | null | undefined): string {
  return String(n ?? "").replace(/\([^()]*\)/g, " ").replace(/\(.*$/, " ").replace(/\)/g, " ").replace(/\s+/g, " ").trim();
}
export type TerminEintrag = { telefon: string; datum: string; kompass_schueler_id: string; name?: string };
// Name nur mitschicken, wenn nach dem Abschneiden etwas bleibt ("(Mutter)" allein -> kein Feld name statt "")
function mitName<T extends object>(e: T, roh: string | null | undefined): T & { name?: string } { const n = nameKurz(roh); return n ? Object.assign(e, { name: n }) : e; }
// W45c (07.12.2026): je SCHUELER (nicht mehr je Telefonnummer) der frueheste geplante Termin ab heute. Geschwister mit
// derselben Nummer kommen beide (eigene kompass_schueler_id). Alte Felder telefon und datum bleiben (rueckwaertsvertraeglich);
// ohne Telefon kein Eintrag (wie bisher). Der vierte Parameter wird nicht mehr genutzt (alte Aufrufer bleiben gueltig).
export function termineBauen(pruefungen: Pruefung[], schueler: Schueler[], heute: string, _ausgeschlossen?: Set<string>): TerminEintrag[] {
  const nachId = new Map<string, Schueler>();
  schueler.forEach((s) => { if (s && s.id && !nachId.has(String(s.id))) nachId.set(String(s.id), s); });
  const frueh = new Map<string, TerminEintrag>();
  for (const p of pruefungen) {
    if (!p || !p.schueler_id || !/^\d{4}-\d{2}-\d{2}$/.test(String(p.datum))) continue;
    if (String(p.datum) < heute) continue;
    const id = String(p.schueler_id);
    const s = nachId.get(id);
    if (!s || s.status !== "aktiv") continue;
    const tel = String(s.telefon || "").trim();
    if (!tel) continue;
    const alt = frueh.get(id);
    if (!alt || String(p.datum) < alt.datum) frueh.set(id, mitName({ telefon: tel, datum: String(p.datum), kompass_schueler_id: id }, s.name));
  }
  return Array.from(frueh.values());
}

// v4 (Akademie, 25.11.2026): die JUENGSTE bestandene Praxispruefung im Zeitraum [ab, heute], je Klasse.
// W45c (07.12.2026): je SCHUELER und Klasse (vorher je Telefonnummer und Klasse; Geschwister mit derselben Nummer wurden
// ganz weggelassen). Jetzt kommen beide, jeweils mit kompass_schueler_id und name. alle = Schueler im Export (Sicht
// v_akademie_export_schueler, ohne Filter in_ausbildung). klasse: aus der Pruefung, sonst die Klasse des Schuelers, sonst null.
export type BestandenPruefung = { schueler_id: string | null; datum: string; klasse?: string | null };
export type ExportSchueler = { id: string; telefon: string | null; klasse?: string | null; name?: string | null };
export type BestandenEintrag = { telefon: string; datum: string; klasse: string | null; kompass_schueler_id: string; name?: string };
// +49 / 0049 am Anfang gilt wie 0 (gleiche Nummer in zwei Schreibweisen). Seit W45c nur noch Hilfsfunktion (Tests).
export function telefonNorm(t: string): string { return String(t || "").replace(/\(0\)/g, "").replace(/[\s\-\/().]/g, "").replace(/^(\+|00)490?/, "0"); }
// Klasse fuer die Akademie vereinheitlichen (26.11.2026). Die Akademie kennt B, BE, B96, B197, Automatik (Pkw) und
// C, CE, C1, C1E (Lkw). Werte, die Tafel (buero.js KLASSEN) und App (index.html FORMS) wirklich anbieten:
//   Tafel: B, B78, B197, BE, B+BE, C1, C1E, C, CE, BKF   App: B, BE, B197, Automatik, C1, C1E, C, CE
// Regeln: Gross/klein und Leerzeichen egal. B mit Schluesselzahl -> B (ausser B96, B197). Automatik -> B (wie B78).
// Kombination mit "+" (auch "/" oder ","): Lkw-Klasse gewinnt (CE vor C vor C1E vor C1), sonst BE vor B96 vor B197 vor B.
// Alles andere (BKF, A, AM ...) bleibt roh (nur ohne Leerzeichen am Rand).
const LKW_RANG = ["CE", "C", "C1E", "C1"];
const PKW_RANG = ["BE", "B96", "B197", "B"];
function klasseTeil(t: string): string {
  const u = t.replace(/\s+/g, "").toUpperCase();
  if (u === "AUTOMATIK") return "B";
  const m = /^B(\d+)$/.exec(u);
  if (m && m[1] !== "96" && m[1] !== "197") return "B";
  return u;
}
export function klasseNorm(k: string | null | undefined): string | null {
  const roh = String(k ?? "").trim();
  if (!roh) return null;
  const teile = roh.split(/[+\/,]/).map(klasseTeil).filter((t) => t);
  const bekannt = teile.filter((t) => LKW_RANG.includes(t) || PKW_RANG.includes(t));
  if (!teile.length || bekannt.length !== teile.length) return roh;   // unbekannt (BKF, A, AM ...): roh lassen
  for (const r of LKW_RANG) if (bekannt.includes(r)) return r;
  for (const r of PKW_RANG) if (bekannt.includes(r)) return r;
  return roh;
}
export function bestandenBauen(pruefungen: BestandenPruefung[], alle: ExportSchueler[], ab: string, heute: string): BestandenEintrag[] {
  const nachId = new Map<string, ExportSchueler>();
  for (const s of alle) {
    if (!s || !s.id || nachId.has(String(s.id))) continue;   // doppelt geladene Zeile (Seitenwechsel) nur einmal
    nachId.set(String(s.id), s);
  }
  const best = new Map<string, BestandenEintrag>();
  for (const p of pruefungen) {
    if (!p || !p.schueler_id || !/^\d{4}-\d{2}-\d{2}$/.test(String(p.datum))) continue;
    if (String(p.datum) < ab || String(p.datum) > heute) continue;
    const id = String(p.schueler_id);
    const s = nachId.get(id);
    if (!s) continue;                                   // nicht im Export (andere Fahrschule, inaktiv, geloescht)
    const tel = String(s.telefon || "").trim();
    if (!telefonNorm(tel)) continue;                   // ohne Nummer kein Eintrag (telefon bleibt Pflichtfeld fuer alte Leser)
    const k = klasseNorm(p.klasse) || klasseNorm(s.klasse) || "";   // vereinheitlicht VOR dem Schluessel: B78 und B fallen zusammen
    const schluessel = id + "|" + k.toUpperCase();     // je Schueler UND Klasse (B und CE = zwei Eintraege)
    const alt = best.get(schluessel);
    if (alt && alt.datum >= String(p.datum)) continue;  // juengste je Kombination gewinnt
    best.set(schluessel, mitName({ telefon: tel, datum: String(p.datum), klasse: k || null, kompass_schueler_id: id }, s.name));
  }
  return Array.from(best.values());
}

// v4.1 (26.11.2026): zweite Quelle. Die Fahrlehrer-App schreibt Pruefungsergebnisse nie in pruefungstermine, sondern in
// kalender_pruefungen (schueler_id, datum, result 'pass'/'fail', payload.b197, geloescht). Ohne Klasse: bestandenBauen nimmt
// dann die Klasse des Schuelers aus der Sicht. Wie buero.js pruefErgebnisse: B197-Schaltkompetenz zaehlt nicht, und ein
// App-Eintrag am selben Tag wie ein Tafel-Eintrag desselben Schuelers wird uebersprungen. Unbekannte Werte -> Eintrag weg.
export type AppPruefung = { schueler_id?: unknown; datum?: unknown; result?: unknown; payload?: unknown; geloescht?: unknown };
export function appBestanden(zeilen: AppPruefung[], tafel: BestandenPruefung[]): BestandenPruefung[] {
  const schonDa = new Set<string>();
  for (const t of tafel) if (t && t.schueler_id) schonDa.add(String(t.schueler_id) + "|" + String(t.datum).slice(0, 10));
  const aus: BestandenPruefung[] = [];
  for (const z of zeilen || []) {
    if (!z || typeof z !== "object") continue;
    if (z.result !== "pass" && z.result !== "bestanden") continue;
    if (z.geloescht !== false && z.geloescht !== null && z.geloescht !== undefined) continue;   // nur sicher nicht geloescht
    const pl = z.payload;
    if (pl !== null && pl !== undefined && (typeof pl !== "object" || Array.isArray(pl))) continue;
    const b197 = pl ? (pl as Record<string, unknown>).b197 : undefined;
    if (b197 !== undefined && b197 !== null && b197 !== false && b197 !== "false") continue;   // B197 oder unbekannt
    if (typeof z.schueler_id !== "string" || !z.schueler_id) continue;
    const roh = typeof z.datum === "string" ? z.datum : "";
    const m = /^(\d{4}-\d{2}-\d{2})(?:$|[T ])/.exec(roh);
    if (!m) continue;
    if (schonDa.has(z.schueler_id + "|" + m[1])) continue;   // dieselbe Pruefung steht schon auf der Tafel
    schonDa.add(z.schueler_id + "|" + m[1]);
    aus.push({ schueler_id: z.schueler_id, datum: m[1], klasse: null });
  }
  return aus;
}
