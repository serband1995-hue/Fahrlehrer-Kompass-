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
  fenster: Fenster | null; // erlaubte Buchungszeiten je Wochentag; null = keine Einschränkung
};
export const STANDARD: Regeln = { vorlauf_min_std: 0, vorlauf_max_tage: 0, absage_std: 24, fenster: null };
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

// Absage durch den Schüler: noch erlaubt, wenn der Termin mindestens absage_std Stunden entfernt ist
export function absageErlaubt(r: Regeln, stundenBis: number): boolean { return stundenBis >= r.absage_std; }
export function absageZuSpaetText(r: Regeln): string {
  const wann = r.absage_std > 0 ? "innerhalb von " + stundenText(r.absage_std) + " vor dem Termin" : "jetzt";
  return `Eine Online-Stornierung ist ${wann} nicht mehr möglich. Bitte melde dich direkt telefonisch bei deinem Fahrlehrer. Die Fahrstunde wird in diesem Fall trotzdem berechnet — das ist eine feste Regel der Fahrschule.`;
}

// Was die Buchungsseite anzeigen darf (keine internen Werte)
export function regelnFuerSeite(r: Regeln): Regeln { return { vorlauf_min_std: r.vorlauf_min_std, vorlauf_max_tage: r.vorlauf_max_tage, absage_std: r.absage_std, fenster: r.fenster }; }
