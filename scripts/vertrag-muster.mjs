// Erzeugt die Musterverträge in docs/vertrag-muster/ aus demselben Code, der später die echten Verträge baut.
// Alles darin ist erfunden: Fahrschule, Logo, Preise, Personen und Behörden. Das Repo ist öffentlich, echte Firmendaten gehören nicht hinein.
// Aufruf: node scripts/vertrag-muster.mjs
// Mit den Daten einer echten Fahrschule nur außerhalb des Repos: node scripts/vertrag-muster.mjs <daten.mjs> <zielordner>   (daten.mjs exportiert firma, einzel, paket, behoerden, ort, pruefstelle; alles freiwillig)
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import * as mod from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), ".."), FN = join(ROOT, "supabase/functions/public-anmeldung"), QUELLE = join(ROOT, "docs/vertrag-muster/quelle"), ZIEL = process.argv[3] || join(ROOT, "docs/vertrag-muster");
const eigen = process.argv[2] ? await import(pathToFileURL(process.argv[2]).href) : {};
if (process.argv[2] && (!process.argv[3] || resolve(ZIEL).startsWith(resolve(ROOT)))) throw new Error("Eigene Daten nur mit einem Zielordner außerhalb des Repos.");
const dir = mkdtempSync(join(tmpdir(), "vertrag-"));
for (const n of ["pdf", "vertrag", "regeln", "ausbildungsvertrag"]) writeFileSync(join(dir, n + ".mjs"), mod.stripTypeScriptTypes(readFileSync(join(FN, n + ".ts"), "utf8").replace(/from "\.\/(\w+)\.ts"/g, 'from "./$1.mjs"'), { mode: "strip" }));
const { baueDokument } = await import(pathToFileURL(join(dir, "pdf.mjs")).href);
const A = await import(pathToFileURL(join(dir, "ausbildungsvertrag.mjs")).href);
const bild = (n) => new Uint8Array(readFileSync(join(QUELLE, n + ".jpg")));

const firma = {
  name: "Fahrschule Musterstadt GmbH", vertreten: "Geschäftsführung: Alex Beispiel", strasse: "Beispielallee 10", plz: "12345", ort: "Musterstadt",
  register: "HRB 00000", telefon: "01234 567890", email: "info@fahrschule.example", ustid: "DE000000000", aufsicht: "Bezirksregierung Musterland", farbe: "#1F5FA8", logo: bild("muster-logo"),
  agb_url: "www.fahrschule.example/agb", datenschutz_url: "www.fahrschule.example/datenschutz", preise_hinweis: "Alle Preise inklusive Mehrwertsteuer.", ...eigen.firma,
};
const regeln = { absage_std: 48, absage_ab: "tag", preise_fest_monate: 6, laufzeit_monate: 12, reaktivierung_cent: 20000, abrechnung_tage: 3 };
const p = (bezeichnung, preis_cent, einheit = "einmalig", anzahl = 1) => ({ bezeichnung, preis_cent, einheit, anzahl });
const gebuehren = [p("Theorieprüfung", 2499, "je Prüfung"), p("Praktische Prüfung Pkw", 12983, "je Prüfung")];
const M45 = "je 45 Minuten";
const einzel = {
  datum: "2026-12-23", firma, minderjaehrig: false, eltern: [], klasse: "B", klasse_name: "B (Schaltwagen)", vorbesitz: [], bf17: false, weg: "vor_ort",
  schueler: { vorname: "Max", nachname: "Mustermann", geburtsdatum: "2001-04-12", geburtsort: "Musterstadt", strasse: "Musterstraße 1", plz: "12345", ort: "Musterstadt", telefon: "0170 0000000", email: "max@example.org" },
  paket: null, regeln, gebuehren,
  posten: [p("Grundbetrag mit Theorieunterricht", 40000), p("Übungsfahrstunde", 6500, M45), p("Überlandfahrt (5 vorgeschrieben)", 7500, M45), p("Autobahnfahrt (4 vorgeschrieben)", 7500, M45), p("Fahrt bei Dämmerung oder Dunkelheit (3 vorgeschrieben)", 7500, M45),
    p("Vorstellung zur Theorieprüfung", 10000, "je Prüfung"), p("Vorstellung zur praktischen Prüfung", 20000, "je Prüfung")],
  bei_bedarf: [p("Weiterer Theorieunterricht nach nicht bestandener Theorieprüfung (50 % des Grundbetrags)", 20000), p("Reaktivierung nach 12 Monaten (siehe Punkt 5)", 20000)],
};
const paket = {
  ...einzel, minderjaehrig: true, eltern: ["Petra Musterfrau"], klasse: "B197", klasse_name: "B197 (Automatik und Schaltung)", bf17: true, weg: "online",
  schueler: { vorname: "Lena", nachname: "Musterfrau", geburtsdatum: "2009-09-03", geburtsort: "Musterstadt", strasse: "Beispielweg 7", plz: "12346", ort: "Beispieldorf", telefon: "0170 0000001", email: "lena@example.org" },
  paket: { name: "Komplett-Paket B197" },
  posten: [p("Grundbetrag mit Theorie-Intensivkurs", 35000), p("Übungsfahrstunde Schaltung (45 Min.)", 6000, "", 10), p("Übungsfahrstunde Automatik (45 Min.)", 6000, "", 8), p("Überlandfahrt (45 Min.)", 7000, "", 5), p("Autobahnfahrt (45 Min.)", 7000, "", 4),
    p("Fahrt bei Dämmerung oder Dunkelheit (45 Min.)", 7000, "", 3), p("Testfahrt B197 (15 Min.)", 5000), p("Vorstellung zur Theorieprüfung", 9000), p("Vorstellung zur praktischen Prüfung", 18000)],
  bei_bedarf: [p("Weitere Übungsfahrstunde (45 Min.)", 6500, "je Fahrt"), p("Weitere Vorstellung zur Theorieprüfung", 10000, "je Prüfung"), p("Weitere Vorstellung zur praktischen Prüfung", 20000, "je Prüfung"),
    p("Weiterer Theorieunterricht nach nicht bestandener Theorieprüfung (50 % des Grundbetrags)", 17500, "einmalig"), p("Reaktivierung nach 12 Monaten (siehe Punkt 5)", 20000, "einmalig")],
};
Object.assign(einzel, eigen.einzel); Object.assign(paket, eigen.paket);
const muster = { quer: "MUSTER", hinweis: "MUSTER mit erfundener Person. Noch nicht geprüft und nicht für echte Verträge." };
for (const v of [einzel, paket]) { const f = A.fehlt(v); if (f.length) throw new Error("Muster unvollständig: " + f.join(", ")); }
if (!eigen.paket && A.summe(paket.posten) !== 259000) throw new Error("Paketsumme stimmt nicht: " + A.summe(paket.posten));

const kern = baueDokument(A.vertragOhneUnterschrift(paket));
const protokoll = { pruefsumme: createHash("sha256").update(kern).digest("hex"), kopie_an: "lena@example.org", sig: [
  // wie im echten Ablauf (unterschrift.ts): zuerst die Fahrschule, dann jede Person über ihren eigenen Link
  { rolle: "fahrschule", name: "Erika Beispiel", zeitIso: "2026-12-23T14:40:00Z", jpeg: bild("zug-3"), weg: "Im Büro" },
  { rolle: "schueler", name: "Lena Musterfrau", zeitIso: "2026-12-23T16:04:00Z", jpeg: bild("zug-1"), weg: "Eigener Link", sofort: true },
  { rolle: "eltern", name: "Petra Musterfrau", zeitIso: "2026-12-23T18:21:00Z", jpeg: bild("zug-2"), weg: "Eigener Link", sofort: true },
] };
const [stadt, kreis] = eigen.behoerden || [
  { name: "Führerscheinstelle Stadt Musterstadt", termin: "termine.musterstadt.example", antrag: "Bekommen Sie bei der Führerscheinstelle.", stempelfeld: false },
  { name: "Führerscheinstelle Landkreis Muster (Beispieldorf)", termin: "termine.landkreis-muster.example", antrag: "Formular auf www.fahrschule.example/downloads", stempelfeld: true },
], ORT = eigen.ort || "Musterstadt", STELLE = eigen.pruefstelle || "TÜV Musterland";
const raus = (n, dok) => { writeFileSync(join(ZIEL, n), baueDokument(dok)); console.log("geschrieben:", n); };
raus("1-vertrag-klasse-b-einzelpreise-zum-ausdrucken.pdf", A.vertragDok(einzel, null, muster));
raus("1b-derselbe-vertrag-fuer-zu-hause-mit-widerrufsbelehrung.pdf", A.vertragDok({ ...einzel, weg: "zuhause" }, null, muster));
raus("2-vertrag-b197-paket-minderjaehrig-am-handy-unterschrieben.pdf", A.vertragDok(paket, protokoll, muster));
raus("3-bestaetigung-fuehrerscheinstelle-stadt.pdf", A.behoerdeDok(einzel, stadt, ORT, STELLE, muster));
raus("4-bestaetigung-fuehrerscheinstelle-landkreis-bf17.pdf", A.behoerdeDok(paket, kreis, ORT, STELLE, muster));
