// Ausbildungsvertrag (ENTWURF, Runde 2 / T2). Der Text ist eine Vorlage, KEIN geprüfter Rechtstext: vor dem Echtbetrieb vom Anwalt prüfen lassen.
// Eine Quelle für die Anzeige auf anmelden.html (Edge Function liefert den Text) und für das PDF. Die Angaben stammen aus dem Stand, den das Büro beim
// Vorbereiten eingefroren hat (anmelde_vertraege.inhalt), nicht aus der (später änderbaren) Anmeldung.
import type { Block } from "./pdf.ts";

export const TEXT_VERSION = "entwurf-2026-12-21";
export const ENTWURF_HINWEIS = "Entwurf – vom Anwalt prüfen lassen";

export type VertragInhalt = {
  vorname: string; nachname: string; geburtsdatum: string; strasse: string; plz: string; ort: string; klasse: string; vorbesitz: string[];
  fahrschule_name: string; fahrschule_anschrift: string;
};
const KLASSEN_NAME: Record<string, string> = { B: "B (Schaltwagen)", B78: "B78 (Automatik)", B197: "B197 (Schaltkompetenz)", BE: "BE", "B+BE": "B und BE", C1: "C1", C1E: "C1E", C: "C", CE: "CE", BKF: "BKF (Berufskraftfahrer)" };
export function datumDE(iso: string): string { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? `${m[3]}.${m[2]}.${m[1]}` : iso || ""; }
// 2026-12-21T14:05:00Z → „21.12.2026, 15:05 Uhr“ (Europe/Berlin)
export function zeitDE(iso: string): string {
  const d = new Date(iso); if (isNaN(d.getTime())) return "";
  const t = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const g = (k: string) => t.find((p) => p.type === k)?.value || "";
  return `${g("day")}.${g("month")}.${g("year")}, ${g("hour")}:${g("minute")} Uhr`;
}
export const klassenName = (k: string) => KLASSEN_NAME[k] || k;
export const anschrift = (i: VertragInhalt) => `${i.strasse}, ${i.plz} ${i.ort}`;
export const schuelerName = (i: VertragInhalt) => `${i.vorname} ${i.nachname}`;

// Abschnitte des Vertrags (ohne Unterschriften)
export function vertragBloecke(i: VertragInhalt, mitEltern: boolean): Block[] {
  const fs = i.fahrschule_name || "die Fahrschule";
  const b: Block[] = [
    { art: "titel", text: "Ausbildungsvertrag" },
    { art: "hinweis", text: ENTWURF_HINWEIS + ". Dies ist eine Vorlage ohne Rechtsprüfung." },
    { art: "ueberschrift", text: "§ 1 Vertragsparteien" },
    { art: "zeile", label: "Fahrschule", wert: [i.fahrschule_name, i.fahrschule_anschrift].filter(Boolean).join(", ") || "(Angaben der Fahrschule fehlen)" },
    { art: "zeile", label: "Fahrschüler/in", wert: schuelerName(i) },
    { art: "zeile", label: "Geboren am", wert: datumDE(i.geburtsdatum) },
    { art: "zeile", label: "Anschrift", wert: anschrift(i) },
    { art: "ueberschrift", text: "§ 2 Gegenstand" },
    { art: "absatz", text: `${fs} bildet die Fahrschülerin / den Fahrschüler für die Fahrerlaubnisklasse ${klassenName(i.klasse)} aus (theoretischer und praktischer Unterricht nach den geltenden Vorschriften).` + (i.vorbesitz.length ? ` Bereits vorhandene Klassen: ${i.vorbesitz.join(", ")}.` : "") },
    { art: "ueberschrift", text: "§ 3 Pflichten der Fahrschule" },
    { art: "absatz", text: "Die Fahrschule führt die Ausbildung mit geeigneten Fahrlehrern, einem verkehrssicheren Ausbildungsfahrzeug und dem vorgeschriebenen Unterricht durch. Sie führt den Ausbildungsnachweis und meldet die Fahrschülerin / den Fahrschüler zu den Prüfungen an, sobald die Ausbildung dafür ausreicht." },
    { art: "ueberschrift", text: "§ 4 Pflichten der Fahrschülerin / des Fahrschülers" },
    { art: "absatz", text: "Die Fahrschülerin / der Fahrschüler erscheint pünktlich und fahrtüchtig zu den vereinbarten Terminen, bringt den Personalausweis oder Pass sowie die geforderten Nachweise (zum Beispiel Sehtest und Erste-Hilfe-Bescheinigung) mit und folgt den Anweisungen der Fahrlehrer." },
    { art: "ueberschrift", text: "§ 5 Entgelt" },
    { art: "absatz", text: "Das Entgelt richtet sich nach der Preisliste der Fahrschule, die vor der Unterschrift ausgehändigt wurde. Zahlungsweise und Fälligkeit stehen in der Preisliste. [Vom Anwalt zu ergänzen: Anmeldegebühr, Grundbetrag, Preis je Fahrstunde.]" },
    { art: "ueberschrift", text: "§ 6 Termine und Absage" },
    { art: "absatz", text: "Für jeden Termin gilt die Absagefrist, die die Fahrschule bei der Terminvereinbarung nennt. Bis dahin ist die Absage kostenfrei. Bei späterer Absage oder Nichterscheinen kann die Fahrschule die Stunde berechnen. [Vom Anwalt zu prüfen.]" },
    { art: "ueberschrift", text: "§ 7 Laufzeit und Kündigung" },
    { art: "absatz", text: "Der Vertrag endet mit bestandener praktischer Prüfung. Beide Seiten können ihn kündigen. [Vom Anwalt zu ergänzen: Fristen und Folgen der Kündigung.]" },
    { art: "ueberschrift", text: "§ 8 Datenschutz" },
    { art: "absatz", text: "Die Fahrschule verarbeitet die Daten der Fahrschülerin / des Fahrschülers nur, um die Ausbildung durchzuführen, abzurechnen und gesetzliche Pflichten zu erfüllen. Mehr steht in der Datenschutzerklärung der Fahrschule." },
  ];
  if (mitEltern) b.push(
    { art: "ueberschrift", text: "§ 9 Minderjährige" },
    { art: "absatz", text: "Die Fahrschülerin / der Fahrschüler ist unter 18 Jahre alt. Der Vertrag gilt erst, wenn auch ein gesetzlicher Vertreter (zum Beispiel ein Elternteil) unterschrieben hat." },
  );
  b.push(
    { art: "ueberschrift", text: `§ ${mitEltern ? 10 : 9} Schlussbestimmungen` },
    { art: "absatz", text: "Änderungen und Ergänzungen bedürfen der Textform. Ist eine Bestimmung unwirksam, bleibt der Rest des Vertrags wirksam." },
  );
  return b;
}

export type Unterschrift = { rolle: string; name: string; zeitIso: string | null; jpeg: Uint8Array | null };
export function unterschriftBloecke(u: Unterschrift[]): Block[] {
  const b: Block[] = [{ art: "ueberschrift", text: "Unterschriften" }];
  for (const x of u) b.push({ art: "unterschrift", rolle: x.rolle, name: x.name, zeit: x.zeitIso ? "Unterschrieben am " + zeitDE(x.zeitIso) : "Noch nicht unterschrieben", jpeg: x.jpeg });
  return b;
}
