// Ausbildungsvertrag (Runde 4, C): eine Quelle für Ausdruck, Handy-Anzeige und PDF. Kein Name und kein Preis einer Fahrschule steht hier im Code:
// alles kommt aus dem eingefrorenen Stand (Firmendaten und Logo aus den Einstellungen, Preise aus der Preisliste am Vertragstag).
// Der Text ist NICHT anwaltlich geprüft. Wer ihn ändert, erhöht VERTRAG_FASSUNG: unterschriebene Verträge behalten ihre Fassung.
import type { Block, Dok, Feld, TabZeile } from "./pdf.ts";
import { datumDE, zeitDE } from "./vertrag.ts";
import { jpegAusDataUrl } from "./regeln.ts";

export const VERTRAG_FASSUNG = "2026-12-23-3";

export type Firma = {
  name: string; vertreten: string; strasse: string; plz: string; ort: string; register: string; telefon: string; email: string; ustid: string; aufsicht: string;
  farbe?: string; logo?: Uint8Array | null; agb_url: string; datenschutz_url: string; preise_hinweis: string;
};
export type Person = { vorname: string; nachname: string; geburtsdatum: string; geburtsort: string; strasse: string; plz: string; ort: string; telefon: string; email: string };
export type Posten = { bezeichnung: string; anzahl: number; einheit: string; preis_cent: number };
export type Regeln = {
  absage_std: number; absage_ab: "termin" | "tag"; preise_fest_monate: number; laufzeit_monate: number; reaktivierung_cent: number | null; // null = es gibt keine Reaktivierung
  abrechnung_tage: number;             // so viele Tage vor der praktischen Prüfung muss alles bezahlt sein
};
export type Vertrag = {
  datum: string; firma: Firma; schueler: Person; eltern: string[]; minderjaehrig: boolean; klasse: string; klasse_name: string; vorbesitz: string[]; bf17: boolean;
  paket: { name: string } | null; posten: Posten[]; bei_bedarf: Posten[]; gebuehren: Posten[]; regeln: Regeln;
  agb?: { text: string; stand: string } | null; // AGB-Text als Anlage; ohne Text nur der Verweis auf die Adresse
  leer?: boolean;                      // leeres Formular zum Ausfüllen von Hand
  weg: "vor_ort" | "zuhause" | "online"; // zuhause = Papier mitgenommen, online = Unterschrift per Link: beides außerhalb der Fahrschule, dann mit Widerrufsbelehrung
};
export type Signatur = { rolle: "fahrschule" | "schueler" | "eltern"; name: string; zeitIso: string; jpeg: Uint8Array; weg: string; sofort?: boolean }; // sofort: beim Unterschreiben angekreuzt, dass die Ausbildung vor Ende der 14 Tage beginnt

const STRICH = "_".repeat(27); // leeres Formular: Linie zum Ausfüllen
export function euro(cent: number): string {
  const n = Math.round(cent), g = String(Math.floor(Math.abs(n) / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${n < 0 ? "-" : ""}${g},${String(Math.abs(n) % 100).padStart(2, "0")} €`;
}
export const summe = (p: Posten[]) => p.reduce((a, x) => a + Math.round(x.anzahl * x.preis_cent), 0);
const person = (p: Person) => `${p.vorname} ${p.nachname}`.trim();
const leer = (t: unknown) => !String(t ?? "").trim();
const agbText = (v: Vertrag) => (v.agb && !leer(v.agb.text) ? v.agb.text : "");

const mitWiderruf = (v: Vertrag) => v.weg !== "vor_ort";

// Kyrillisch, Griechisch, Arabisch: Das PDF kann das nicht drucken, und im Ausweis steht der Name auch lateinisch
const nichtLatein = (...t: string[]) => t.some((x) => /(?!\p{Script=Latin})\p{L}/u.test(x || ""));
// Wunsch „sofort beginnen“: der Schüler, bei Minderjährigen alle Eltern
const sofortBeginn = (v: Vertrag, sig: Signatur[]) => { const wer = sig.filter((x) => x.rolle === (v.minderjaehrig ? "eltern" : "schueler")); return wer.length > 0 && wer.every((x) => x.sofort === true); };

// Was fehlt noch, bevor gedruckt werden darf? Leere Liste = der Knopf „Vertrag drucken“ geht an.
export function fehlt(v: Vertrag): string[] {
  const f: string[] = [], s = v.schueler, a = v.firma;
  if (leer(a.name) || leer(a.strasse) || leer(a.plz) || leer(a.ort)) f.push("Name und Anschrift der Fahrschule (Einstellungen)");
  if (mitWiderruf(v) && leer(a.email)) f.push("E-Mail der Fahrschule für den Widerruf (Einstellungen)");
  if (v.leer) return f; // leeres Formular: den Rest trägt man von Hand ein
  if (leer(s.vorname) || leer(s.nachname)) f.push("Vor- und Nachname");
  if (nichtLatein(s.vorname, s.nachname, s.geburtsort, s.strasse, s.ort, ...v.eltern)) f.push("Namen und Anschrift in lateinischen Buchstaben (wie im Ausweis)");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.geburtsdatum || "")) f.push("Geburtsdatum");
  if (leer(s.strasse) || leer(s.plz) || leer(s.ort)) f.push("Anschrift");
  if (leer(s.telefon) && leer(s.email)) f.push("Telefon oder E-Mail");
  if (v.weg === "online" && leer(s.email)) f.push("E-Mail (für die Unterschrift am Handy)");
  if (leer(v.klasse)) f.push("Führerscheinklasse");
  if (!(v.agb && !leer(v.agb.text)) && leer(a.agb_url)) f.push("AGB der Fahrschule (Einstellungen)");
  if (!v.posten.length || v.posten.some((p) => !(p.preis_cent >= 0) || !(p.anzahl > 0))) f.push("Preise für diese Klasse oder ein Paket");
  if (v.minderjaehrig && !v.eltern.some((e) => !leer(e))) f.push("Name eines Elternteils");
  return f;
}

export function absageSatz(r: Regeln): string {
  if (!(r.absage_std > 0)) return "Einen vereinbarten Termin können Sie bis zu seinem Beginn kostenlos absagen oder verschieben.";
  if (r.absage_ab !== "tag") return `Einen vereinbarten Termin können Sie bis ${r.absage_std} Stunden vor Beginn kostenlos absagen oder verschieben.`;
  const tage = r.absage_std / 24, wt = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
  const bsp = Number.isInteger(tage) && tage < 6 ? ` Beispiel: Ein Termin am Freitag lässt sich bis ${wt[(5 - tage - 1 + 7) % 7]}, 23:59 Uhr, kostenlos absagen.` : "";
  return `Einen vereinbarten Termin können Sie bis ${r.absage_std} Stunden vor Beginn des Termintags (0 Uhr) kostenlos absagen oder verschieben.${bsp}`;
}

function preisTabelle(v: Vertrag): Block {
  const z: TabZeile[] = [], paket = !!v.paket;
  if (v.leer && !v.posten.length) return { art: "tabelle", kopf: ["Leistung", "Einheit", "Preis"], breiten: [300, 110, 80], rechts: [false, false, false], zeilen: Array.from({ length: 10 }, () => ({ z: [" ", " ", " "] })) };
  if (paket) {
    for (const p of v.posten) z.push({ z: [p.bezeichnung, `${p.anzahl} ×`, euro(p.preis_cent), euro(p.anzahl * p.preis_cent)] });
    z.push({ z: [`Paketpreis „${v.paket!.name}“`, "", "", euro(summe(v.posten))], fett: true });
  } else for (const p of v.posten) z.push({ z: [p.bezeichnung, p.einheit, euro(p.preis_cent)] });
  const reihe = (p: Posten): TabZeile => ({ z: paket ? [p.bezeichnung, p.einheit, euro(p.preis_cent), ""] : [p.bezeichnung, p.einheit, euro(p.preis_cent)] });
  if (v.bei_bedarf.length) { z.push({ z: [paket ? "Nicht im Paket enthalten, nur bei Bedarf" : "Nur bei Bedarf"], gruppe: true }); v.bei_bedarf.forEach((p) => z.push(reihe(p))); }
  if (v.gebuehren.length) { z.push({ z: ["Gebühren der Prüfstelle, kommen zu unseren Preisen dazu"], gruppe: true }); v.gebuehren.forEach((p) => z.push(reihe(p))); }
  return paket
    ? { art: "tabelle", kopf: ["Leistung", "Anzahl", "Einzelpreis", "Betrag"], breiten: [270, 70, 75, 75], rechts: [false, false, true, true], zeilen: z }
    : { art: "tabelle", kopf: ["Leistung", "Einheit", "Preis"], breiten: [300, 110, 80], rechts: [false, false, true], zeilen: z };
}

function briefkopf(a: Firma): Block {
  return { art: "kopf", logo: a.logo || null, name: a.name, zeilen: [
    `${a.strasse}, ${a.plz} ${a.ort}`, [a.vertreten, a.register].filter(Boolean).join(" · "),
    [a.telefon && `Telefon ${a.telefon}`, a.email].filter(Boolean).join(" · "), a.ustid && `USt-IdNr. ${a.ustid}`,
  ].filter(Boolean) as string[] };
}

// Der Vertragstext ohne Unterschriften. Genau dieser Teil bekommt bei der Unterschrift am Handy die Prüfsumme.
export function vertragBloeckeNeu(v: Vertrag): Block[] {
  const a = v.firma, s = v.schueler, r = v.regeln, eltern = v.eltern.filter((e) => !leer(e));
  const b: Block[] = [
    briefkopf(a),
    { art: "titel", text: "Ausbildungsvertrag" },
    { art: "untertitel", text: `Führerschein Klasse ${v.klasse_name || "____________"}`, rechts: `Vertragsdatum: ${v.leer ? "______________" : datumDE(v.datum)}` },
    { art: "abstand", hoehe: 4 },
    { art: "parteien", weit: v.leer, spalten: [
      { titel: "Fahrschule (wir)", zeilen: [["", a.name], ["", a.strasse], ["", `${a.plz} ${a.ort}`], ["", a.vertreten], ["", a.aufsicht ? `Aufsicht: ${a.aufsicht}` : ""]].filter((z) => z[1]) as [string, string][] },
      { titel: "Fahrschülerin / Fahrschüler (Sie)", zeilen: [...(v.leer ? ["Name", "Geboren am", "Geburtsort", "Straße", "PLZ, Ort", "Telefon", "E-Mail", "Eltern"].map((l) => [l, STRICH]) : [["Name", person(s)], ["Geboren", datumDE(s.geburtsdatum) + (s.geburtsort ? ` in ${s.geburtsort}` : "")], ["Anschrift", `${s.strasse}, ${s.plz} ${s.ort}`], ["Telefon", s.telefon], ["E-Mail", s.email],
        ...(v.minderjaehrig ? [["Eltern", eltern.join(", ")]] : [])])].filter((z) => z[1]) as [string, string][] },
    ] },
    { art: "ueberschrift", text: "1. Ausbildung" },
    { art: "absatz", text: `Wir bilden Sie für den Führerschein der Klasse ${v.klasse_name || "____________"} aus.${v.bf17 ? " Sie nehmen am Begleiteten Fahren ab 17 teil." : ""}${v.vorbesitz.length ? ` Diese Klassen haben Sie schon: ${v.vorbesitz.join(", ")}.` : ""} Die Ausbildung besteht aus Theorieunterricht und Fahrstunden nach dem Fahrlehrergesetz und der Fahrschüler-Ausbildungsordnung.` },
    ...(v.leer ? [{ art: "haken", text: "Begleitetes Fahren ab 17" }, { art: "absatz", text: `Diese Klassen haben Sie schon: ${"_".repeat(44)}` }] as Block[] : []),
    { art: "absatz", text: "Wie viele Übungsfahrstunden Sie brauchen, hängt von Ihrem Fortschritt ab. Dass Sie die Prüfungen bestehen, können wir nicht zusagen." },
    { art: "ueberschrift", text: v.paket ? `2. Paket und Preise` : "2. Preise" },
    preisTabelle(v),
    { art: "klein", text: [a.preise_hinweis, v.paket ? "" : "Eine Fahrstunde dauert 45 Minuten.", "Für die Prüfstelle gilt die Gebühr, die am Prüfungstag amtlich festgelegt ist. Die Gebühren der Führerscheinstelle zahlen Sie direkt dort."].filter(Boolean).join(" ") },
    { art: "ueberschrift", text: "3. Bezahlung" },
    { art: "absatz", text: `Unsere Preise sind nach Vertragsschluss und vor der jeweiligen Leistung zu bezahlen. Vor der praktischen Prüfung bekommen Sie eine Abrechnung. Offene Beträge müssen ${r.abrechnung_tage === 0 ? "vor der Prüfung" : r.abrechnung_tage === 1 ? "spätestens am Tag vor der Prüfung" : `spätestens ${r.abrechnung_tage} Tage vor dem Prüfungstag`} bezahlt sein, sonst dürfen wir die Vorstellung zur Prüfung verschieben.` },
    { art: "absatz", text: `Die Preise aus diesem Vertrag gelten ${r.preise_fest_monate === 1 ? "einen Monat" : r.preise_fest_monate + " Monate"} ab Vertragsschluss. Danach dürfen wir für Leistungen, die noch nicht bezahlt sind, die dann gültige Preisliste anwenden. Das teilen wir Ihnen vorher in Textform mit.` },
    { art: "ueberschrift", text: "4. Termine und Absage" },
    { art: "absatz", text: `${absageSatz(r)} Bei späterer Absage oder wenn Sie nicht erscheinen, dürfen wir den vollen Preis des Termins berechnen. Haben Sie ein Paket, ziehen wir den Termin zuerst davon ab. Sie können nachweisen, dass uns kein oder ein geringerer Schaden entstanden ist.` },
    { art: "absatz", text: "Beginnt eine Fahrstunde wegen unseres Fahrlehrers zu spät oder unterbricht er sie, holen wir die Zeit nach oder schreiben sie Ihnen gut." },
    { art: "ueberschrift", text: "5. Dauer, Reaktivierung und Kündigung" },
    { art: "absatz", text: "Der Vertrag endet, wenn Sie die praktische Prüfung bestanden haben." },
    ...(r.reaktivierung_cent != null ? [{ art: "absatz", text: `Haben Sie die Ausbildung ${r.laufzeit_monate} Monate nach Vertragsschluss noch nicht abgeschlossen, führen wir sie mit einer Reaktivierung weiter. Die Reaktivierung kostet ${v.leer && !r.reaktivierung_cent ? "____________ €" : euro(r.reaktivierung_cent)} oder den Betrag, den Sie im Einzelfall mit uns vereinbaren. Das gilt nach jeweils ${r.laufzeit_monate} weiteren Monaten erneut. Ein neuer Grundbetrag fällt dann nicht an.` } as Block] : []),
    { art: "absatz", text: "Sie und wir können den Vertrag jederzeit in Textform kündigen, zum Beispiel per E-Mail oder Brief. Was dann zu bezahlen ist, steht in unseren AGB. Auch hier können Sie einen geringeren Schaden nachweisen." },
    { art: "ueberschrift", text: "6. Prüfung und Führerscheinstelle" },
    { art: "absatz", text: "Wir melden Sie zur Prüfung an, wenn die vorgeschriebene Ausbildung abgeschlossen ist und wir überzeugt sind, dass Sie so weit sind." },
    { art: "absatz", text: "Den Antrag auf den Führerschein stellen Sie selbst bei der Führerscheinstelle Ihres Wohnorts. Dieser Vertrag ersetzt den Antrag nicht. Auf die Fristen der Behörde achten Sie selbst." },
    { art: "ueberschrift", text: "7. Datenschutz" },
    { art: "absatz", text: `Wir nutzen Ihre Daten, um Sie auszubilden, abzurechnen und gesetzliche Pflichten zu erfüllen (Art. 6 Abs. 1 Buchst. b und c DSGVO). Soweit es dafür nötig ist, geben wir sie an die Führerscheinstelle, die Prüfstelle und unsere Dienstleister weiter. Sie haben das Recht auf Auskunft, Berichtigung und Löschung und können sich bei der Datenschutzaufsicht beschweren.${leer(a.datenschutz_url) ? "" : ` Mehr dazu: ${a.datenschutz_url}`}` },
    { art: "ueberschrift", text: mitWiderruf(v) ? "8. AGB und Widerruf" : "8. AGB" },
    { art: "absatz", text: `Es gelten unsere Allgemeinen Geschäftsbedingungen (AGB)${agbText(v) ? ` in der beigefügten Fassung${v.agb!.stand ? ` vom ${datumDE(v.agb!.stand)}` : ""}${a.agb_url ? `, auch zu finden unter ${a.agb_url}` : ""}` : `. Sie stehen unter ${a.agb_url}`}. Steht in diesem Vertrag etwas anderes, gilt der Vertrag.` },
    mitWiderruf(v)
      ? { art: "absatz", text: `${v.weg === "online" ? "Weil Sie diesen Vertrag online schließen" : "Weil Sie diesen Vertrag nicht in den Räumen der Fahrschule unterschreiben"}, können Sie ihn 14 Tage lang ohne Angabe von Gründen widerrufen. Die Widerrufsbelehrung mit Formular ist als Anlage beigefügt.` }
      : { art: "absatz", text: "Dieser Vertrag wird in den Räumen der Fahrschule geschlossen. Ein gesetzliches Widerrufsrecht besteht dafür nicht." },
    { art: "ueberschrift", text: "9. Sonstiges" },
    { art: "absatz", text: "Absprachen, die von diesem Vertrag abweichen, halten wir in Textform fest. Ist eine Regelung unwirksam, bleibt der übrige Vertrag gültig. An Verfahren vor einer Verbraucherschlichtungsstelle nehmen wir nicht teil." },
  ];
  if (v.leer) b.push({ art: "ueberschrift", text: "10. Wenn Sie noch nicht 18 sind" }, { art: "absatz", text: "Dann gilt der Vertrag erst, wenn Ihre gesetzlichen Vertreter zugestimmt haben. Unterschreibt nur ein Elternteil, erklärt er damit, dass er allein sorgeberechtigt ist oder der andere zugestimmt hat." });
  else if (v.minderjaehrig) b.push({ art: "ueberschrift", text: "10. Zustimmung der Eltern" }, { art: "absatz", text: "Sie sind noch nicht 18 Jahre alt. Der Vertrag gilt erst, wenn Ihre gesetzlichen Vertreter zugestimmt haben. Unterschreibt nur ein Elternteil, erklärt er damit, dass er allein sorgeberechtigt ist oder der andere zugestimmt hat." });
  return b;
}

export function unterschriftFelder(v: Vertrag, sig: Signatur[]): Block[] {
  const von = (rolle: Signatur["rolle"], i = 0) => sig.filter((x) => x.rolle === rolle)[i] || null;
  const feld = (rolle: string, name: string, x: Signatur | null, stempel = false): Feld => ({ rolle, name: x ? x.name : name, ortDatum: x ? `am ${zeitDE(x.zeitIso)}` : "Ort, Datum:", jpeg: x ? x.jpeg : null, stempel: stempel && !x });
  const felder: Feld[] = [feld("Fahrschülerin / Fahrschüler", v.leer ? "" : person(v.schueler), von("schueler")), feld("Für die Fahrschule", v.firma.name, von("fahrschule"), true)];
  if (v.leer) felder.splice(1, 0, feld("Gesetzliche Vertretung (unter 18)", "", null));
  else if (v.minderjaehrig) {
    const e = v.eltern.filter((x) => !leer(x));
    e.forEach((n, i) => felder.splice(e.length === 1 ? 1 : felder.length, 0, feld(`Gesetzliche Vertretung${e.length > 1 ? ` ${i + 1}` : ""}`, n, von("eltern", i))));
  }
  const digital = sig.length > 0, reihen = Math.ceil(felder.length / (felder.length === 3 ? 3 : 2));
  return [
    { art: "platz", hoehe: 70 + (mitWiderruf(v) ? 30 : 0) + reihen * 102 }, // Überschrift, Häkchen und alle Unterschriften auf einer Seite: nie ein loses Unterschriften-Blatt
    { art: "ueberschrift", text: "Bestätigung und Unterschriften" },
    { art: "haken", an: digital, text: "Ich habe die AGB und die Datenschutzhinweise vor der Unterschrift bekommen." },
    ...(mitWiderruf(v) ? [{ art: "haken", an: sofortBeginn(v, sig), text: "Ich möchte, dass die Ausbildung schon vor Ende der 14 Tage beginnt.", klein: "Widerrufe ich danach, bezahle ich die Leistungen, die ich bis dahin bekommen habe." } as Block] : []),
    { art: "abstand", hoehe: 6 },
    { art: "felder", felder },
  ];
}

// AGB als Anlage: Zeilen, die mit „§“ oder „1.“ beginnen und kurz sind, werden Überschriften, der Rest Fließtext
function agbBloecke(v: Vertrag): Block[] {
  const t = agbText(v); if (!t) return [];
  const b: Block[] = [{ art: "seite" }, { art: "titel", text: "Anlage: Allgemeine Geschäftsbedingungen" }, { art: "untertitel", text: v.firma.name, rechts: v.agb!.stand ? `Stand: ${datumDE(v.agb!.stand)}` : "" }];
  for (const roh of t.split(/\r?\n/)) { const z = roh.trim(); if (z) b.push(z.length <= 90 && /^(§\s*\d+|\d{1,2}\.)\s/.test(z) && !/[.;:]$/.test(z) ? { art: "ueberschrift", text: z } : { art: "klein", text: z }); }
  return b;
}

/* Gespeicherter oder vom Büro geschickter Stand (JSON) → Vertrag. Alles wird geprüft und gekürzt: ein falsches Feld wird leer, nie ein Absturz.
   Der Stand ist eingefroren (ausbildungsvertraege.inhalt): derselbe Stand ergibt immer denselben Vertrag. */
export function leseVertrag(j: unknown): Vertrag {
  const o = (x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? x as Record<string, unknown> : {});
  const t = (x: unknown, n = 160) => (typeof x === "string" ? x.replace(/\p{Cc}+/gu, " ").trim().slice(0, n) : "");
  const z = (x: unknown, min: number, max: number, std: number) => (typeof x === "number" && Number.isFinite(x) && x >= min && x <= max ? x : std);
  const tag = (x: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(t(x)) ? t(x) : "");
  const l = (x: unknown, n: number) => (Array.isArray(x) ? x.slice(0, n) : []);
  const posten = (x: unknown): Posten[] => l(x, 40).map(o).map((p) => ({ bezeichnung: t(p.bezeichnung), einheit: t(p.einheit, 40), anzahl: z(p.anzahl, 0, 999, 0), preis_cent: Math.round(z(p.preis_cent, 0, 10000000, -1)) })).filter((p) => p.bezeichnung);
  const v = o(j), a = o(v.firma), s = o(v.schueler), r = o(v.regeln), pk = o(v.paket), agb = o(v.agb), wort = (k: Record<string, unknown>, f: string, n = 160) => t(k[f], n);
  return {
    datum: tag(v.datum), klasse: t(v.klasse, 20), klasse_name: t(v.klasse_name, 80) || t(v.klasse, 20), minderjaehrig: v.minderjaehrig === true, bf17: v.bf17 === true, leer: v.leer === true, weg: v.weg === "online" || v.weg === "zuhause" ? v.weg : "vor_ort",
    eltern: l(v.eltern, 2).map((e) => t(e, 100)).filter(Boolean), vorbesitz: l(v.vorbesitz, 16).map((e) => t(e, 5)).filter(Boolean),
    firma: { name: wort(a, "name"), vertreten: wort(a, "vertreten"), strasse: wort(a, "strasse"), plz: wort(a, "plz", 10), ort: wort(a, "ort", 80), register: wort(a, "register"), telefon: wort(a, "telefon", 40), email: wort(a, "email", 200), ustid: wort(a, "ustid", 40), aufsicht: wort(a, "aufsicht"),
      farbe: /^#[0-9a-f]{6}$/i.test(t(a.farbe)) ? t(a.farbe) : undefined, logo: jpegAusDataUrl(a.logo), agb_url: wort(a, "agb_url", 200), datenschutz_url: wort(a, "datenschutz_url", 200), preise_hinweis: wort(a, "preise_hinweis", 200) },
    schueler: { vorname: wort(s, "vorname", 60), nachname: wort(s, "nachname", 60), geburtsdatum: tag(s.geburtsdatum), geburtsort: wort(s, "geburtsort", 80), strasse: wort(s, "strasse", 120), plz: wort(s, "plz", 10), ort: wort(s, "ort", 80), telefon: wort(s, "telefon", 40), email: wort(s, "email", 200) },
    paket: t(pk.name) ? { name: t(pk.name) } : null, posten: posten(v.posten), bei_bedarf: posten(v.bei_bedarf), gebuehren: posten(v.gebuehren),
    regeln: { absage_std: z(r.absage_std, 0, 720, 24), absage_ab: r.absage_ab === "tag" ? "tag" : "termin", preise_fest_monate: z(r.preise_fest_monate, 1, 36, 6), laufzeit_monate: z(r.laufzeit_monate, 1, 60, 12),
      reaktivierung_cent: r.reaktivierung_cent == null ? null : Math.round(z(r.reaktivierung_cent, 0, 10000000, 0)), abrechnung_tage: z(r.abrechnung_tage, 0, 60, 3) },
    agb: typeof agb.text === "string" && agb.text.trim() ? { text: agb.text.replace(/[^\P{Cc}\n\r]+/gu, " ").slice(0, 60000), stand: tag(agb.stand) } : null,
  };
}

// Gesetzliches Muster (Anlagen 1 und 2 zu Art. 246a EGBGB), mit den Daten der Fahrschule ausgefüllt
function widerrufBloecke(v: Vertrag): Block[] {
  const a = v.firma, an = `${a.name}, ${a.strasse}, ${a.plz} ${a.ort}${leer(a.telefon) ? "" : `, Telefon ${a.telefon}`}, E-Mail ${a.email}`;
  return [
    { art: "seite" }, { art: "titel", text: "Anlage: Widerrufsbelehrung" },
    { art: "ueberschrift", text: "Widerrufsrecht" },
    { art: "absatz", text: "Sie haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen. Die Widerrufsfrist beträgt vierzehn Tage ab dem Tag des Vertragsabschlusses." },
    { art: "absatz", text: `Um Ihr Widerrufsrecht auszuüben, müssen Sie uns (${an}) mittels einer eindeutigen Erklärung (z. B. ein mit der Post versandter Brief oder eine E-Mail) über Ihren Entschluss, diesen Vertrag zu widerrufen, informieren. Sie können dafür das beigefügte Muster-Widerrufsformular verwenden, das jedoch nicht vorgeschrieben ist.` },
    // Widerrufsfunktion (§ 356a BGB, seit 19.06.2026): Schaltfläche auf der Seite hinter dem persönlichen Link
    ...(v.weg === "online" ? [{ art: "absatz", text: "Sie können Ihr Widerrufsrecht auch online ausüben: über die Schaltfläche „Vertrag widerrufen“ auf der Seite, die Sie mit Ihrem persönlichen Link zur Unterschrift öffnen. Wenn Sie diese Online-Funktion nutzen, senden wir Ihnen unverzüglich per E-Mail eine Eingangsbestätigung mit dem Inhalt Ihrer Widerrufserklärung sowie dem Datum und der Uhrzeit ihres Eingangs." } as Block] : []),
    { art: "absatz", text: "Zur Wahrung der Widerrufsfrist reicht es aus, dass Sie die Mitteilung über die Ausübung des Widerrufsrechts vor Ablauf der Widerrufsfrist absenden." },
    { art: "ueberschrift", text: "Folgen des Widerrufs" },
    { art: "absatz", text: "Wenn Sie diesen Vertrag widerrufen, haben wir Ihnen alle Zahlungen, die wir von Ihnen erhalten haben, unverzüglich und spätestens binnen vierzehn Tagen ab dem Tag zurückzuzahlen, an dem die Mitteilung über Ihren Widerruf dieses Vertrags bei uns eingegangen ist. Für diese Rückzahlung verwenden wir dasselbe Zahlungsmittel, das Sie bei der ursprünglichen Transaktion eingesetzt haben, es sei denn, mit Ihnen wurde ausdrücklich etwas anderes vereinbart; in keinem Fall werden Ihnen wegen dieser Rückzahlung Entgelte berechnet." },
    { art: "absatz", text: "Haben Sie verlangt, dass die Dienstleistungen während der Widerrufsfrist beginnen sollen, so haben Sie uns einen angemessenen Betrag zu zahlen, der dem Anteil der bis zu dem Zeitpunkt, zu dem Sie uns von der Ausübung des Widerrufsrechts hinsichtlich dieses Vertrags unterrichten, bereits erbrachten Dienstleistungen im Vergleich zum Gesamtumfang der im Vertrag vorgesehenen Dienstleistungen entspricht." },
    { art: "ueberschrift", text: "Muster-Widerrufsformular" },
    { art: "klein", text: "Wenn Sie den Vertrag widerrufen wollen, füllen Sie bitte dieses Formular aus und senden Sie es zurück." },
    { art: "absatz", text: `An ${an}` },
    { art: "absatz", text: "Hiermit widerrufe(n) ich/wir den von mir/uns abgeschlossenen Vertrag über die Erbringung der folgenden Dienstleistung: Fahrschulausbildung" },
    ...["Bestellt am:", "Name des/der Verbraucher(s):", "Anschrift des/der Verbraucher(s):", "Datum und Unterschrift (nur bei Mitteilung auf Papier):"].map((t) => ({ art: "absatz", text: `${t} ${"_".repeat(t.length > 40 ? 32 : 48)}` } as Block)),
  ];
}

export type Protokoll = { pruefsumme: string; sig: Signatur[]; kopie_an: string };
function protokollBloecke(v: Vertrag, p: Protokoll): Block[] {
  const rolle = { fahrschule: "Fahrschule", schueler: "Fahrschülerin / Fahrschüler", eltern: "Gesetzliche Vertretung" };
  return [
    { art: "seite" }, { art: "titel", text: "Protokoll der Unterschriften" },
    { art: "absatz", text: "Dieser Vertrag wurde elektronisch unterschrieben (einfache elektronische Signatur nach der eIDAS-Verordnung). Nach der letzten Unterschrift kann er nicht mehr geändert werden." },
    { art: "tabelle", kopf: ["Wer", "Name", "Wann", "Wie"], breiten: [130, 110, 120, 125], rechts: [false, false, false, false], zeilen: p.sig.map((x) => ({ z: [rolle[x.rolle], x.name, zeitDE(x.zeitIso), x.weg] })) },
    { art: "zeile", label: "Vertragstext", wert: `Fassung ${VERTRAG_FASSUNG}` },
    { art: "zeile", label: "Prüfsumme (SHA-256)", wert: p.pruefsumme },
    { art: "zeile", label: "Kopie per E-Mail", wert: p.kopie_an },
    { art: "abstand", hoehe: 6 },
    { art: "klein", text: "Die Prüfsumme gehört zum Vertragstext ohne Unterschriften und Protokoll, so wie er vor der Unterschrift angezeigt wurde. Ändert sich daran ein Zeichen, passt die Prüfsumme nicht mehr." },
  ];
}

const FUSS = (v: Vertrag, was: string, quer?: string) => `${was}${v.leer ? "" : " · " + person(v.schueler)} · Fassung ${VERTRAG_FASSUNG}${quer ? " · " + quer : ""}`;
// Was vor der Unterschrift angezeigt wird (davon die Prüfsumme)
// Gleicher Stand → gleiche Bytes (kein Datum, kein Zufall im PDF): sonst wäre die Prüfsumme wertlos.
export function vertragOhneUnterschrift(v: Vertrag, muster?: { quer: string; hinweis: string }): Dok {
  const b = vertragBloeckeNeu(v);
  if (muster) b.splice(1, 0, { art: "hinweis", text: muster.hinweis });
  return { titel: `Ausbildungsvertrag ${person(v.schueler)}`, fuss: FUSS(v, "Ausbildungsvertrag", muster?.quer), farbe: v.firma.farbe, dicht: true, quer: muster?.quer, blocks: [...b, ...agbBloecke(v), ...(mitWiderruf(v) ? widerrufBloecke(v) : [])] };
}
export function vertragDok(v: Vertrag, protokoll: Protokoll | null, muster?: { quer: string; hinweis: string }): Dok {
  const b = vertragBloeckeNeu(v);
  if (muster) b.splice(1, 0, { art: "hinweis", text: muster.hinweis });
  return {
    titel: `Ausbildungsvertrag ${v.leer ? "Formular" : person(v.schueler)}`, fuss: FUSS(v, "Ausbildungsvertrag", muster?.quer), farbe: v.firma.farbe, dicht: true, quer: muster?.quer,
    blocks: [...b, ...unterschriftFelder(v, protokoll ? protokoll.sig : []), ...agbBloecke(v), ...(mitWiderruf(v) ? widerrufBloecke(v) : []), ...(protokoll ? protokollBloecke(v, protokoll) : [])],
  };
}

// ===== Führerscheinstelle: Bestätigung der Fahrschule und Checkliste =====
export type Behoerde = { name: string; antrag: string; termin: string; stempelfeld: boolean };
export function leseBehoerde(j: unknown): Behoerde {
  const o = (j && typeof j === "object" ? j : {}) as Record<string, unknown>, t = (x: unknown) => typeof x === "string" ? x.trim().slice(0, 200) : "";
  return { name: t(o.name) || "Führerscheinstelle an Ihrem Wohnsitz", antrag: t(o.antrag), termin: t(o.termin), stempelfeld: o.stempelfeld === true };
}
export function behoerdeDok(v: Vertrag, bh: Behoerde, pruefort: string, pruefstelle: string, muster?: { quer: string; hinweis: string }): Dok {
  const s = v.schueler, a = v.firma;
  const unterlagen: [string, string?][] = [
    ["Personalausweis oder Reisepass", "Beim Reisepass zusätzlich eine aktuelle Meldebescheinigung. Ohne EU-Staatsangehörigkeit auch der Aufenthaltstitel."],
    ["Biometrisches Passfoto, 35 × 45 mm", "Ohne Kopfbedeckung, möglichst neu."],
    ["Sehtest-Bescheinigung", "Vom Optiker oder Augenarzt."],
    ["Bescheinigung über den Erste-Hilfe-Kurs", "Schulung in Erster Hilfe, 9 Unterrichtseinheiten."],
    ["Antrag auf Erteilung einer Fahrerlaubnis, ausgefüllt und unterschrieben", bh.stempelfeld ? "Wichtig: Auf dem Antrag ist ein Feld für den Stempel der Fahrschule. Bitte vorher bei uns stempeln lassen." : "Vorher bei der Behörde fragen, ob ein Stempel der Fahrschule nötig ist."],
    ["Diese Bestätigung der Fahrschule"],
    ["Geld oder Karte für die Gebühr"],
  ];
  if (v.bf17) unterlagen.splice(5, 0, ["Beiblätter für das Begleitete Fahren ab 17", "Mit den Daten und Unterschriften der Begleitpersonen und der Eltern sowie Kopien ihrer Führerscheine."]);
  const b: Block[] = [
    briefkopf(a),
    { art: "titel", text: "Bestätigung der Fahrschule" },
    { art: "untertitel", text: `Zur Vorlage bei: ${bh.name}`, rechts: `Datum: ${datumDE(v.datum)}` },
    { art: "abstand", hoehe: 14 },
    { art: "absatz", text: `Wir bestätigen, dass diese Person bei uns für die Ausbildung angemeldet ist. Der Ausbildungsvertrag wurde am ${datumDE(v.datum)} geschlossen.` },
    { art: "abstand", hoehe: 4 },
    { art: "parteien", spalten: [
      { titel: "Person", zeilen: [["Name", person(s)], ["Geboren", datumDE(s.geburtsdatum) + (s.geburtsort ? ` in ${s.geburtsort}` : "")], ["Anschrift", `${s.strasse}, ${s.plz} ${s.ort}`]] },
      { titel: "Ausbildung", zeilen: ([["Klasse", v.klasse_name || v.klasse], ["BF17", v.bf17 ? "Ja, Begleitetes Fahren ab 17" : ""], ["Prüfort", pruefort], ["Prüfstelle", pruefstelle]] as [string, string][]).filter((z) => z[1]) },
    ] },
    { art: "abstand", hoehe: 10 },
    { art: "felder", felder: [{ rolle: "Fahrschule", name: a.name, ortDatum: "Ort, Datum:", jpeg: null, stempel: true }] },
    { art: "klein", text: "Diese Bestätigung ersetzt nicht den amtlichen Antrag." },
    { art: "seite" },
    { art: "titel", text: "Checkliste für die Führerscheinstelle" },
    { art: "untertitel", text: `${person(s)} · Klasse ${v.klasse_name || v.klasse}` },
    { art: "ueberschrift", text: "Das nehmen Sie mit" },
    ...unterlagen.map(([text, klein]) => ({ art: "haken", an: false, text, klein } as Block)),
    { art: "ueberschrift", text: "Hierhin gehen Sie" },
    { art: "zeile", label: "Zuständig", wert: bh.name },
    ...(bh.termin ? [{ art: "zeile", label: "Termin buchen", wert: bh.termin } as Block] : []),
    ...(bh.antrag ? [{ art: "zeile", label: "Antrag", wert: bh.antrag } as Block] : []),
    { art: "abstand", hoehe: 6 },
    { art: "klein", text: "Zuständig ist die Führerscheinstelle an Ihrem Hauptwohnsitz. Was dort genau verlangt wird, kann sich ändern. Fragen Sie im Zweifel vorher nach." },
    { art: "ueberschrift", text: "So geht es weiter" },
    { art: "absatz", text: "Die Behörde prüft den Antrag und schickt den Prüfauftrag an die Prüfstelle. Erst dann können wir Sie zur Prüfung anmelden. Stellen Sie den Antrag deshalb möglichst früh." },
  ];
  if (muster) b.splice(1, 0, { art: "hinweis", text: muster.hinweis });
  return { titel: `Bestätigung Führerscheinstelle ${person(s)}`, fuss: FUSS(v, "Bestätigung der Fahrschule", muster?.quer), farbe: a.farbe, quer: muster?.quer, blocks: b };
}
