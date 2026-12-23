// Terminregeln der Online-Buchung je Fahrschule (Runde 1, Team T3).
// Reine Funktionen ohne Datenbank und ohne Uhr, damit sie mit Node getestet werden können (scripts/terminregeln-test.mjs).
// Gespeichert werden die Regeln in fahrschule_einstellungen, Schlüssel 'fahrstunden.buchung' (Büro: Einstellungen, Thema „Online-Buchung“).
// Fehlt der Eintrag oder ist ein Wert ungültig, gilt wie bisher: keine Mindest-Vorlaufzeit, Absage bis 24 Std. vorher,
// keine Einschränkung der Zeiten (nur die feste Grenze von 24 Monaten voraus bleibt).

export const SCHLUESSEL = "fahrstunden.buchung";
export const TAGE = ["so", "mo", "di", "mi", "do", "fr", "sa"] as const; // getUTCDay(): 0 = Sonntag
export type Fenster = Record<string, { von: string; bis: string } | null>;
export type Regeln = {
  vorlauf_min_std: number; // mindestens so viele Stunden vor dem Termin muss gebucht werden (0 = bis zum Beginn, wie bisher)
  vorlauf_max_tage: number; // höchstens so viele Tage im Voraus (0 = keine eigene Grenze)
  absage_std: number; // Schüler dürfen bis so viele Stunden vor dem Termin selbst absagen (Standard 24)
  absage_ab: "termin" | "tag"; // gezählt ab Beginn des Termins (Standard) oder ab Beginn des Termintags (0 Uhr)
  fenster: Fenster | null; // erlaubte Buchungszeiten je Wochentag; null = keine Einschränkung
};
export const STANDARD: Regeln = { vorlauf_min_std: 0, vorlauf_max_tage: 0, absage_std: 24, absage_ab: "termin", fenster: null };
export const GRENZEN = { vorlauf_min_std: [0, 720], vorlauf_max_tage: [0, 730], absage_std: [0, 720] } as const;

const RE_ZEIT = /^([01]\d|2[0-3]):[0-5]\d$/;
function ganzeZahl(v: unknown, min: number, max: number, std: number): number {
  const t = typeof v === "number" ? (Number.isInteger(v) ? String(v) : "") : v;
  if (typeof t !== "string" || !/^[0-9]{1,6}$/.test(t)) return std;
  const n = parseInt(t, 10);
  return n >= min && n <= max ? n : std;
}
function minuten(z: string): number { return Number(z.slice(0, 2)) * 60 + Number(z.slice(3, 5)); }

// Lesen: nie werfen. Ungültige Einzelwerte fallen auf den Standard zurück.
export function leseRegeln(wert: unknown): Regeln {
  const o = wert && typeof wert === "object" && !Array.isArray(wert) ? (wert as Record<string, unknown>) : {};
  const r: Regeln = {
    vorlauf_min_std: ganzeZahl(o.vorlauf_min_std, ...GRENZEN.vorlauf_min_std, STANDARD.vorlauf_min_std),
    vorlauf_max_tage: ganzeZahl(o.vorlauf_max_tage, ...GRENZEN.vorlauf_max_tage, STANDARD.vorlauf_max_tage),
    absage_std: ganzeZahl(o.absage_std, ...GRENZEN.absage_std, STANDARD.absage_std),
    absage_ab: o.absage_ab === "tag" ? "tag" : "termin",
    fenster: null,
  };
  const f = o.fenster;
  if (f && typeof f === "object" && !Array.isArray(f)) {
    const neu: Fenster = {};
    let gueltig = false;
    for (const tag of TAGE) {
      const e = (f as Record<string, unknown>)[tag];
      if (e && typeof e === "object" && typeof (e as any).von === "string" && typeof (e as any).bis === "string"
        && RE_ZEIT.test((e as any).von) && RE_ZEIT.test((e as any).bis) && minuten((e as any).von) < minuten((e as any).bis)) {
        neu[tag] = { von: (e as any).von, bis: (e as any).bis }; gueltig = true;
      } else neu[tag] = null; // nicht eingetragen oder ungültig = an diesem Tag nicht buchbar
    }
    if (gueltig) r.fenster = neu; // lauter ungültige Tage würden sonst alles sperren: dann gilt keine Einschränkung
  }
  return r;
}

function tageZwischen(heuteISO: string, datum: string): number {
  return Math.round((Date.parse(datum + "T00:00:00Z") - Date.parse(heuteISO + "T00:00:00Z")) / 86400000);
}

export type Grund = "zu_kurzfristig" | "zu_weit" | "ausserhalb";
// Darf dieser Termin online gebucht werden? null = ja, sonst der Grund.
export function buchungsGrund(r: Regeln, datum: string, von: string, bis: string, beginnMs: number, jetztMs: number, heuteISO: string): Grund | null {
  if (r.vorlauf_min_std > 0 && beginnMs - jetztMs < r.vorlauf_min_std * 3600000) return "zu_kurzfristig";
  if (r.vorlauf_max_tage > 0 && tageZwischen(heuteISO, datum) > r.vorlauf_max_tage) return "zu_weit";
  if (r.fenster) {
    const tag = TAGE[new Date(datum + "T00:00:00Z").getUTCDay()];
    const f = r.fenster[tag];
    if (!f || minuten(von) < minuten(f.von) || minuten(bis) > minuten(f.bis)) return "ausserhalb";
  }
  return null;
}

// Freie Zeiten eines Tages nach den Regeln filtern (beginnMs rechnet die Ortszeit um, kommt von der Edge Function)
export function filtereSlots<T extends { von: string; bis: string }>(r: Regeln, datum: string, slots: T[], beginnMs: (datum: string, zeit: string) => number, jetztMs: number, heuteISO: string): T[] {
  return slots.filter((s) => buchungsGrund(r, datum, s.von, s.bis, beginnMs(datum, s.von), jetztMs, heuteISO) === null);
}

// Satz für die Schüler (einfache Worte)
export function grundText(g: Grund, r: Regeln): string {
  if (g === "zu_kurzfristig") return `Dieser Termin ist zu kurzfristig. Online kannst du mindestens ${stundenText(r.vorlauf_min_std)} vor dem Termin buchen. Bitte wähle einen späteren Termin oder ruf kurz in der Fahrschule an.`;
  if (g === "zu_weit") return `Dieser Termin liegt zu weit in der Zukunft. Online kannst du höchstens ${r.vorlauf_max_tage} ${r.vorlauf_max_tage === 1 ? "Tag" : "Tage"} im Voraus buchen. Bitte wähle einen früheren Termin.`;
  return "Zu dieser Uhrzeit kann man online nicht buchen. Bitte wähle eine der angezeigten Zeiten oder ruf kurz in der Fahrschule an.";
}
export function stundenText(n: number): string { return n === 1 ? "1 Stunde" : `${n} Stunden`; }

// Letzter Moment für die Absage durch den Schüler.
//   „termin“: Beginn des Termins minus absage_std Stunden.
//   „tag“:    0 Uhr am Termintag minus absage_std Stunden, z. B. 48 Std., Termin Dienstag 14 Uhr → Samstag, 24 Uhr.
// tag/uhr = derselbe Moment als Kalendertag und Uhrzeit (nur bei „tag“). Gerechnet wird mit Kalendertagen, damit Anzeige und Prüfung auch
// bei der Zeitumstellung gleich bleiben. beginnMs(datum, zeit) rechnet die Ortszeit um (kommt von der Edge Function).
export type Frist = { ms: number; tag: string | null; uhr: string | null };
function tagePlus(iso: string, n: number): string { return new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10); }
export function absageFrist(r: Regeln, datum: string, von: string, beginnMs: (datum: string, zeit: string) => number): Frist {
  if (r.absage_ab !== "tag") return { ms: beginnMs(datum, von) - r.absage_std * 3600000, tag: null, uhr: null };
  const tag = tagePlus(datum, -Math.floor(r.absage_std / 24) - 1), rest = r.absage_std % 24;
  if (rest === 0) return { ms: beginnMs(tagePlus(tag, 1), "00:00"), tag, uhr: "23:59" }; // gezeigt wird 23:59 Uhr, weil „24:00 Uhr“ leicht falsch gelesen wird
  const uhr = String(24 - rest).padStart(2, "0") + ":00";
  return { ms: beginnMs(tag, uhr), tag, uhr };
}
export function absageErlaubt(f: Frist, jetztMs: number): boolean { return jetztMs <= f.ms; }

// Was dem Schüler beim Buchen zugesagt wurde (steht in der Buchung, public_bookings.absage_std/absage_ab).
// Buchungen ohne diese Angabe sind älter: Ihre Mail zählte immer ab Beginn des Termins.
export function zusageAusBuchung(b: { absage_std?: unknown; absage_ab?: unknown }, aktuell: Regeln): Regeln {
  const std = b.absage_std, da = typeof std === "number" && Number.isInteger(std) && std >= GRENZEN.absage_std[0] && std <= GRENZEN.absage_std[1];
  return { ...aktuell, absage_std: da ? std as number : aktuell.absage_std, absage_ab: da && b.absage_ab === "tag" ? "tag" : "termin" };
}
// Es gilt immer die für den Schüler günstigere Frist: eine spätere Verschärfung trifft alte Buchungen nicht, eine Lockerung hilft allen.
export function geltendeAbsage(b: { absage_std?: unknown; absage_ab?: unknown; datum: string; von: string }, aktuell: Regeln, beginnMs: (datum: string, zeit: string) => number): { regeln: Regeln; frist: Frist } {
  const zusage = zusageAusBuchung(b, aktuell);
  const fz = absageFrist(zusage, b.datum, b.von, beginnMs), fa = absageFrist(aktuell, b.datum, b.von, beginnMs);
  return fa.ms > fz.ms ? { regeln: aktuell, frist: fa } : { regeln: zusage, frist: fz };
}
export function absageZuSpaetText(r: Regeln): string {
  const wann = r.absage_std > 0 ? "innerhalb von " + stundenText(r.absage_std) + (r.absage_ab === "tag" ? " vor Beginn des Termintags" : " vor dem Termin") : r.absage_ab === "tag" ? "am Tag des Termins" : "jetzt";
  return `Eine Online-Stornierung ist ${wann} nicht mehr möglich. Bitte melde dich direkt telefonisch bei deinem Fahrlehrer. Die Fahrstunde wird in diesem Fall trotzdem berechnet — das ist eine feste Regel der Fahrschule.`;
}

// Was die Buchungsseite anzeigen darf (keine internen Werte)
export function regelnFuerSeite(r: Regeln): Regeln { return { vorlauf_min_std: r.vorlauf_min_std, vorlauf_max_tage: r.vorlauf_max_tage, absage_std: r.absage_std, absage_ab: r.absage_ab, fenster: r.fenster }; }
