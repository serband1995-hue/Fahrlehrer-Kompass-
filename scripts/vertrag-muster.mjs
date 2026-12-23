// Erzeugt die Musterverträge in docs/vertrag-muster/ (nur erfundene Personen) aus demselben Code, der später die echten Verträge baut.
// Aufruf: node scripts/vertrag-muster.mjs   (Preise und Firmendaten: Stand Preisliste Fahrschule Boost, 23.12.2026)
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import * as mod from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), ".."), FN = join(ROOT, "supabase/functions/public-anmeldung"), ZIEL = join(ROOT, "docs/vertrag-muster");
const dir = mkdtempSync(join(tmpdir(), "vertrag-"));
for (const n of ["pdf", "vertrag", "regeln", "ausbildungsvertrag"]) writeFileSync(join(dir, n + ".mjs"), mod.stripTypeScriptTypes(readFileSync(join(FN, n + ".ts"), "utf8").replace(/from "\.\/(\w+)\.ts"/g, 'from "./$1.mjs"'), { mode: "strip" }));
const { baueDokument } = await import(pathToFileURL(join(dir, "pdf.mjs")).href);
const A = await import(pathToFileURL(join(dir, "ausbildungsvertrag.mjs")).href);
const bild = (n) => new Uint8Array(readFileSync(join(ZIEL, "quelle", n + ".jpg")));

const firma = {
  name: "Fahrschule Boost und Bildungszentrum GmbH", vertreten: "Geschäftsführer: Murat Türk", strasse: "Berliner Straße 2", plz: "63065", ort: "Offenbach am Main",
  register: "HRB 58209", telefon: "069 366 056 70", email: "info@fahrschule-boost.de", ustid: "DE457319001", aufsicht: "Regierungspräsidium Darmstadt", farbe: "#E53400", logo: bild("boost-logo"),
  agb_url: "fahrschule-boost.de/agb", datenschutz_url: "fahrschule-boost.de/datenschutz", preise_hinweis: "Alle Preise inklusive Mehrwertsteuer.",
};
const regeln = { absage_std: 48, absage_ab: "tag", preise_fest_monate: 6, laufzeit_monate: 12, reaktivierung_cent: 24000, abrechnung_tage: 3 };
const p = (bezeichnung, preis_cent, einheit = "einmalig", anzahl = 1) => ({ bezeichnung, preis_cent, einheit, anzahl });
const gebuehren = [p("Theorieprüfung", 2499, "je Prüfung"), p("Praktische Prüfung Pkw", 12983, "je Prüfung")];
const M45 = "je 45 Minuten";
const einzel = {
  datum: "2026-12-23", firma, minderjaehrig: false, eltern: [], klasse: "B", klasse_name: "B (Schaltwagen)", vorbesitz: [], bf17: false, weg: "vor_ort",
  schueler: { vorname: "Max", nachname: "Mustermann", geburtsdatum: "2001-04-12", geburtsort: "Musterstadt", strasse: "Musterstraße 1", plz: "63065", ort: "Offenbach am Main", telefon: "0170 0000000", email: "max@example.org" },
  paket: null, regeln, gebuehren,
  posten: [p("Grundbetrag mit Theorieunterricht", 34900), p("Übungsfahrstunde", 6000, M45), p("Überlandfahrt (5 vorgeschrieben)", 7000, M45), p("Autobahnfahrt (4 vorgeschrieben)", 7000, M45), p("Fahrt bei Dämmerung oder Dunkelheit (3 vorgeschrieben)", 7000, M45),
    p("Vorstellung zur Theorieprüfung", 13900, "je Prüfung"), p("Vorstellung zur praktischen Prüfung", 17900, "je Prüfung")],
  bei_bedarf: [p("Weiterer Theorieunterricht nach nicht bestandener Theorieprüfung (50 % des Grundbetrags)", 17450), p("Reaktivierung nach 12 Monaten (siehe Punkt 5)", 24000)],
};
const paket = {
  ...einzel, minderjaehrig: true, eltern: ["Petra Musterfrau"], klasse: "B197", klasse_name: "B197 (Automatik und Schaltung)", bf17: true, weg: "online",
  schueler: { vorname: "Lena", nachname: "Musterfrau", geburtsdatum: "2009-09-03", geburtsort: "Musterstadt", strasse: "Beispielweg 7", plz: "63128", ort: "Dietzenbach", telefon: "0170 0000001", email: "lena@example.org" },
  paket: { name: "Boost-Paket B197" },
  posten: [p("Grundbetrag mit Theorie-Intensivkurs", 29900), p("Übungsfahrstunde Schaltung (45 Min.)", 5700, "", 10), p("Übungsfahrstunde Automatik (45 Min.)", 5700, "", 8), p("Überlandfahrt (45 Min.)", 6700, "", 5), p("Autobahnfahrt (45 Min.)", 6700, "", 4),
    p("Fahrt bei Dämmerung oder Dunkelheit (45 Min.)", 6700, "", 3), p("Testfahrt B197 (15 Min.)", 5900), p("Vorstellung zur Theorieprüfung", 12900), p("Vorstellung zur praktischen Prüfung", 14900)],
  bei_bedarf: [p("Weitere Übungsfahrstunde (45 Min.)", 6000, "je Fahrt"), p("Weitere Vorstellung zur Theorieprüfung", 13900, "je Prüfung"), p("Weitere Vorstellung zur praktischen Prüfung", 17900, "je Prüfung"),
    p("Weiterer Theorieunterricht nach nicht bestandener Theorieprüfung (50 % des Grundbetrags)", 14950, "einmalig"), p("Reaktivierung nach 12 Monaten (siehe Punkt 5)", 24000, "einmalig")],
};
const muster = { quer: "MUSTER", hinweis: "MUSTER mit erfundener Person. Noch nicht geprüft und nicht für echte Verträge." };
for (const v of [einzel, paket]) { const f = A.fehlt(v); if (f.length) throw new Error("Muster unvollständig: " + f.join(", ")); }
if (A.summe(paket.posten) !== 246600) throw new Error("Paketsumme stimmt nicht: " + A.summe(paket.posten));

const kern = baueDokument(A.vertragOhneUnterschrift(paket));
const protokoll = { pruefsumme: createHash("sha256").update(kern).digest("hex"), kopie_an: "lena@example.org", sig: [
  { rolle: "schueler", name: "Lena Musterfrau", zeitIso: "2026-12-23T16:04:00Z", jpeg: bild("zug-1"), weg: "Link per E-Mail" },
  { rolle: "eltern", name: "Petra Musterfrau", zeitIso: "2026-12-23T18:21:00Z", jpeg: bild("zug-2"), weg: "Eigener Link per E-Mail" },
  { rolle: "fahrschule", name: "Erika Beispiel (Büro)", zeitIso: "2026-12-24T09:10:00Z", jpeg: bild("zug-3"), weg: "Im Büro angemeldet" },
] };
const of = { name: "Führerscheinstelle Stadt Offenbach am Main", termin: "tevis.ekom21.de/off", antrag: "Bekommen Sie bei der Führerscheinstelle.", stempelfeld: false };
const kof = { name: "Führerscheinstelle Kreis Offenbach (Dietzenbach)", termin: "tevis.ekom21.de/lkoff", antrag: "Formular auf fahrschule-boost.de/downloads (Offenbach-Kreis)", stempelfeld: true };
const raus = (n, dok) => { writeFileSync(join(ZIEL, n), baueDokument(dok)); console.log("geschrieben:", n); };
raus("1-vertrag-klasse-b-einzelpreise-zum-ausdrucken.pdf", A.vertragDok(einzel, null, muster));
raus("2-vertrag-b197-paket-minderjaehrig-am-handy-unterschrieben.pdf", A.vertragDok(paket, protokoll, muster));
raus("3-bestaetigung-fuehrerscheinstelle-stadt-offenbach.pdf", A.behoerdeDok(einzel, of, "Offenbach am Main", "TÜV Hessen", muster));
raus("4-bestaetigung-fuehrerscheinstelle-kreis-offenbach-bf17.pdf", A.behoerdeDok(paket, kof, "Offenbach am Main", "TÜV Hessen", muster));
