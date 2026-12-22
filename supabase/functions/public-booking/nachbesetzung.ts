// Nachbesetzung bei Absage (Runde 2, Team T3): ein frei gewordener Fahrstunden-Termin wird passenden Schülern angeboten,
// wer zuerst bestätigt, bekommt ihn. Reine Funktionen ohne Datenbank, Uhr und Mail-Dienst, damit sie mit Node getestet werden können
// (scripts/nachbesetzung-test.mjs). Die Reihenfolge „wer zuerst“ entscheidet die Datenbank (supabase/migrations/20261221_r2_t3_01_nachbesetzung.sql),
// nicht dieser Code. Die Terminregeln der Fahrschule (Vorlauf, Zeitfenster) kommen aus regeln.ts und gelten hier genauso wie beim Buchen.
import { buchungsGrund, grundText, type Regeln } from "./regeln.ts";

export const SCHLUESSEL = "fahrstunden.nachbesetzung"; // fahrschule_einstellungen: { automatik: boolean }
export const MAX_EMPFAENGER = 10; // so viele Schüler höchstens auf einmal
export const BEDARF_GRENZE = 2; // „offener Bedarf“: weniger als 2 Fahrstunden in den nächsten 14 Tagen (so viele braucht ein Schüler pro Woche)
export const BEDARF_TAGE = 14;
export const RESERVIERUNG_SEKUNDEN = 120; // so lange darf das Buchen nach der Bestätigung dauern, danach ist der Platz wieder offen (Datenbank)

export type Einstellung = { automatik: boolean };
// Fehlt der Eintrag oder ist er kaputt: Automatik AUS (nie ungefragt senden)
export function leseEinstellung(wert: unknown): Einstellung {
  const o = wert && typeof wert === "object" && !Array.isArray(wert) ? (wert as Record<string, unknown>) : {};
  return { automatik: o.automatik === true };
}

// Ende der Frist: Terminbeginn minus der Vorlauf aus den Terminregeln (0 Std. = bis zum Beginn)
export function ablaufMs(r: Regeln, beginnMs: number): number { return beginnMs - r.vorlauf_min_std * 3600000; }

export type Grund = "vergangen" | "zu_kurzfristig" | "zu_weit" | "ausserhalb" | "belegt" | "zu_viele" | "keine_empfaenger";
export type Pruefung = { code: Grund; text: string } | null;

export type Zeitraum = { von: number; bis: number }; // Minuten seit Mitternacht
export function minuten(z: string): number { return Number(z.slice(0, 2)) * 60 + Number(z.slice(3, 5)); }
export function ueberlappt(von: string, bis: string, belegt: Zeitraum[]): boolean {
  const v = minuten(von), b = minuten(bis);
  return belegt.some((o) => v < o.bis && b > o.von);
}

// Darf dieser Termin jetzt angeboten werden? null = ja. Dieselben Regeln wie beim Buchen (Vorlauf, höchstens im Voraus, Zeitfenster).
export function angebotsGrund(r: Regeln, datum: string, von: string, bis: string, beginnMs: number, jetztMs: number, heuteISO: string, belegt: Zeitraum[]): Pruefung {
  if (beginnMs <= jetztMs) return { code: "vergangen", text: "Dieser Termin liegt in der Vergangenheit." };
  const g = buchungsGrund(r, datum, von, bis, beginnMs, jetztMs, heuteISO);
  if (g) return { code: g, text: grundText(g, r) };
  if (ueberlappt(von, bis, belegt)) return { code: "belegt", text: "Dieser Termin ist nicht mehr frei." };
  return null;
}

// ---------- Wer passt? ----------
export type Kandidat = {
  id: string; name: string; email?: string | null; telefon?: string | null;
  aktiv: boolean; fahrlehrer_id?: string | null;
  wartet?: string; // "", "theorie", "nach_theorie", "praxis" (wie KR.wartetInfo)
  kuenftig: number; // Fahrstunden in den nächsten BEDARF_TAGE Tagen
};
export type Treffer = { id: string; name: string; email: string | null; telefon: string | null; grund: string; gleicherLehrer: boolean; rang: number };

// Grund, warum dieser Schüler passt (Text), oder null = passt nicht.
export function bedarfGrund(k: Kandidat): { text: string; rang: number } | null {
  if (!k || !k.aktiv) return null;
  if (k.wartet === "theorie") return null; // wartet auf die Theorie: braucht keine Fahrstunde
  if (k.wartet === "nach_theorie") return { text: "Theorie bestanden, wartet auf Fahrstunden", rang: 0 };
  const n = Math.max(0, Math.floor(Number(k.kuenftig) || 0));
  if (n >= BEDARF_GRENZE) return null;
  if (k.wartet === "praxis") return { text: "Wartet auf die Praxisprüfung" + (n === 0 ? ", keine Fahrstunde geplant" : ""), rang: 2 };
  return { text: n === 0 ? `Keine Fahrstunde in den nächsten ${BEDARF_TAGE} Tagen` : `Nur 1 Fahrstunde in den nächsten ${BEDARF_TAGE} Tagen`, rang: n === 0 ? 1 : 3 };
}

// Passende Schüler, beste zuerst. Gleicher Fahrlehrer vor anderen; andere nur, wenn auchAndere (Büro). Höchstens max (Standard 10).
export function waehleKandidaten(liste: Kandidat[], fahrlehrerId: string, opt: { auchAndere?: boolean; max?: number; nurMitMail?: boolean } = {}): Treffer[] {
  const max = Math.max(0, Math.min(MAX_EMPFAENGER, opt.max == null ? MAX_EMPFAENGER : Math.floor(opt.max)));
  const aus: Treffer[] = [];
  for (const k of liste || []) {
    const b = bedarfGrund(k);
    if (!b) continue;
    const gleich = !!k.fahrlehrer_id && k.fahrlehrer_id === fahrlehrerId;
    if (!gleich && !opt.auchAndere) continue;
    const mail = k.email && String(k.email).trim() ? String(k.email).trim() : null;
    if (opt.nurMitMail && !mail) continue;
    aus.push({ id: k.id, name: k.name, email: mail, telefon: k.telefon ? String(k.telefon) : null, grund: b.text, gleicherLehrer: gleich, rang: b.rang });
  }
  aus.sort((a, b) => (a.gleicherLehrer === b.gleicherLehrer ? 0 : a.gleicherLehrer ? -1 : 1) || a.rang - b.rang || a.name.localeCompare(b.name, "de"));
  return aus.slice(0, max);
}

// ---------- Text für Mail und Seite ----------
export function esc(s: unknown): string {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}
export function vorname(name: string): string { return String(name || "").trim().split(/\s+/)[0] || ""; }
export function fristText(ablauf: string, fmt: (iso: string) => string): string { return fmt(ablauf.slice(0, 10)) + ", " + ablauf.slice(11, 16) + " Uhr"; }

// Vorlage der Angebots-Mail (nur Text, der Rahmen kommt aus index.ts: emailShell). Nichts wird hier gesendet.
export function angebotsMail(p: { name: string; datumText: string; von: string; bis: string; lehrerVorname: string; link: string; fristText: string }): { subject: string; titel: string; body: string } {
  const lehrer = p.lehrerVorname ? ` bei ${esc(p.lehrerVorname)}` : "";
  return {
    subject: "Freier Fahrstunden-Termin: " + p.datumText,
    titel: "Ein Termin ist frei geworden",
    body: `
      <p>Hey ${esc(vorname(p.name))},</p>
      <p>ein Fahrstunden-Termin${lehrer} ist frei geworden. Du bekommst ihn, wenn du als Erste oder Erster bestätigst:</p>
      <p style="font-size:17px;font-weight:700;">${esc(p.datumText)} · ${esc(p.von)}–${esc(p.bis)} Uhr</p>
      <p><a href="${esc(p.link)}" style="color:#3a7350;font-weight:700;">Termin ansehen und bestätigen</a><br>
      <span style="font-size:13px;color:#6a6a5f;">${esc(p.link)}</span></p>
      <p style="font-size:13px;color:#6a6a5f;background:#eee9db;padding:10px 12px;border-radius:8px;margin-top:10px;">
      Der Link gilt nur für dich und nur bis ${esc(p.fristText)}. Wenn jemand schneller war, steht dort „schon vergeben“. Du musst nichts tun, wenn du den Termin nicht möchtest.</p>`,
  };
}

export type Ergebnis = "ok" | "deins" | "vergeben" | "abgelaufen" | "zurueckgezogen" | "unbekannt" | "offen";
// Satz für die Angebots-Seite zu jedem Ergebnis der Datenbank
export function ergebnisText(e: string): { titel: string; text: string } {
  switch (e) {
    case "vergeben": return { titel: "Schon vergeben", text: "Dieser Termin hat leider schon jemand anderes bestätigt. Vielleicht klappt es beim nächsten freien Termin." };
    case "abgelaufen": return { titel: "Abgelaufen", text: "Dieses Angebot ist abgelaufen. Bitte melde dich bei deiner Fahrschule, wenn du einen Termin möchtest." };
    case "zurueckgezogen": return { titel: "Nicht mehr verfügbar", text: "Dieses Angebot wurde zurückgezogen." };
    case "deins": return { titel: "Der Termin ist deiner ✓", text: "Du hast diesen Termin schon bestätigt." };
    case "abgesagt": return { titel: "Termin wurde abgesagt", text: "Dieser Termin wurde abgesagt. Bitte melde dich bei deiner Fahrschule, wenn du einen neuen möchtest." };
    case "unbekannt": return { titel: "Nicht gefunden", text: "Diesen Link kennen wir nicht. Bitte prüfe, ob du ihn vollständig kopiert hast." };
    default: return { titel: "Termin frei", text: "" };
  }
}

// ---------- Was ist an diesem Tag belegt? ----------
const ABGESAGT = ["abgebrochen", "storniert", "abgesagt", "nicht erschienen"];
function zeitraum(von: unknown, bis: unknown): Zeitraum {
  const v = typeof von === "string" && /^\d\d:\d\d/.test(von) ? minuten(von.slice(0, 5)) : 0;
  const b = typeof bis === "string" && /^\d\d:\d\d/.test(bis) ? minuten(bis.slice(0, 5)) : 1440; // ohne Zeit: ganzer Tag (z. B. Urlaub)
  return { von: v, bis: b > v ? b : 1440 };
}
// Zeilen aus kalender_termine (eines Fahrlehrers, eines Tages). Gelöschte, entfernte und abgesagte Termine blockieren nichts.
export function belegtAusTerminen(zeilen: Array<Record<string, unknown>>): Zeitraum[] {
  return (zeilen || []).filter((t) => !t.geloescht && !t.admin_entfernt_am && !ABGESAGT.includes(String(t.status || ""))).map((t) => zeitraum(t.von, t.bis));
}
// Zeilen aus public_bookings (bestätigt)
export function belegtAusBuchungen(zeilen: Array<Record<string, unknown>>): Zeitraum[] {
  return (zeilen || []).filter((b) => b.status === "bestaetigt").map((b) => zeitraum(b.von, b.bis));
}
// Wartet der Schüler auf die Theorie (dann keine Fahrstunde anbieten)? Dieselbe Regel wie KR.wartetInfo, Zweig „theorie“
export function wartetTheorie(ausbildung: unknown, theorieBestandenAm: unknown): boolean {
  const a = ausbildung && typeof ausbildung === "object" ? (ausbildung as Record<string, unknown>) : {};
  return !!a.theorieWait && !a.theoryPassed && !theorieBestandenAm;
}
// Zählt Fahrstunden je Schüler aus Terminzeilen (kalender_termine) ohne Abgesagte
export function zaehleFahrstunden(zeilen: Array<Record<string, unknown>>): Record<string, number> {
  const n: Record<string, number> = {};
  for (const t of zeilen || []) {
    if (t.geloescht || ABGESAGT.includes(String(t.status || "")) || !["fahrstunde", "sonder", "nacht"].includes(String(t.art || "fahrstunde")) || !t.schueler_id) continue;
    n[String(t.schueler_id)] = (n[String(t.schueler_id)] || 0) + 1;
  }
  return n;
}
