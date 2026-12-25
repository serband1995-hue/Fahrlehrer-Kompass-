// Prüft, dass kompass-rechnen.js genau so rechnet wie index.html.
// Aufruf:  node scripts/rechnen-test.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const require = createRequire(import.meta.url);
const KR = require(join(ROOT, "kompass-rechnen.js"));
const html = readFileSync(join(ROOT, "index.html"), "utf8");

function holeFunktion(name) {
  const start = html.indexOf("function " + name + "(");
  if (start < 0) throw new Error("Funktion fehlt in index.html: " + name);
  let tiefe = 0, i = html.indexOf("{", start);
  for (; i < html.length; i++) {
    if (html[i] === "{") tiefe++;
    else if (html[i] === "}") { tiefe--; if (tiefe === 0) break; }
  }
  return html.slice(start, i + 1);
}
const artenZeile = html.match(/const FS_BUERO_ARTEN=\[[^\]]*\];/)[0];
const original = new Function(artenZeile + holeFunktion("hm2min") + holeFunktion("ueOf") + holeFunktion("ueRund") + "return {ueOf, ueRund};")();

let fehler = 0, faelle = 0;
function gleich(name, a, b) {
  faelle++;
  if (a !== b) { fehler++; console.log("ABWEICHUNG", name, "index.html:", a, "kompass-rechnen.js:", b); }
}

const arten = ["fahrstunde", "sonder", "nacht", "pruefung", "theorie", "schalt", "block", "beratung", "ersthilfe", "vortest", "simulator", "unbekannt", undefined];
const zeiten = [[null, null], ["08:00", "08:45"], ["08:00", "09:30"], ["08:00", "10:15"], ["10:00", "09:00"], ["07:15", "07:30"], ["18:00", "21:00"], ["23:00", "01:00"], ["09:00", "09:00"]];
const dauern = [undefined, 0, 45, 90, 30, -5, "90"];
for (const art of arten) for (const [von, bis] of zeiten) for (const d of dauern) {
  gleich(`ueOf(${art},${von},${bis},${d})`, original.ueOf(art, von, bis, d), KR.ueOf(art, von, bis, d));
}

// W38: Theorie mit Ende vor Beginn (oder gleich) zählt den Standard, nie negativ
gleich("Theorie 23:00–01:00 = Standard 4 UE", 4, KR.ueOf("theorie", "23:00", "01:00"));
gleich("Theorie 23:00–01:00 index.html = Standard 4 UE", 4, original.ueOf("theorie", "23:00", "01:00"));
gleich("Theorie 10:00–09:00 = Standard 4 UE", 4, KR.ueOf("theorie", "10:00", "09:00"));
gleich("Theorie 09:00–09:00 = Standard 4 UE", 4, KR.ueOf("theorie", "09:00", "09:00"));
gleich("Theorie 08:00–09:30 = 2 UE", 2, KR.ueOf("theorie", "08:00", "09:30"));
for (const art of arten) for (const [von, bis] of zeiten) gleich(`ueOf(${art},${von},${bis}) nie negativ`, true, original.ueOf(art, von, bis) >= 0 && KR.ueOf(art, von, bis) >= 0);

// W45b: über Mitternacht zählt die echte Dauer (Nachtfahrt 23:00–00:00 = 1,33 UE, nicht 2), bis 6 Stunden
gleich("W45b Nacht 23:00–00:00 = 1,33 UE", 1.33, KR.ueOf("nacht", "23:00", "00:00"));
gleich("W45b Nacht 23:00–00:00 index.html = 1,33 UE", 1.33, original.ueOf("nacht", "23:00", "00:00"));
gleich("W45b Nacht 22:30–00:00 = 2 UE", 2, KR.ueOf("nacht", "22:30", "00:00"));
gleich("W45b Fahrstunde 23:30–00:15 = 1 UE", 1, original.ueOf("fahrstunde", "23:30", "00:15"));
gleich("W45b Tippfehler 10:00–09:00 = Standard 2 UE", 2, original.ueOf("fahrstunde", "10:00", "09:00"));
// W45b: Kommazahlen-Summen runden (150 × 1,78 = 266,99999… darf den Bonus ab 267 nicht verlieren)
{
  let s = 0; for (let i = 0; i < 150; i++) s += 1.78;
  gleich("W45b Summe ungerundet ist nicht 267 (Ausgangsfehler)", true, s !== 267);
  gleich("W45b ueRund(150 × 1,78) = 267", 267, KR.ueRund(s));
  gleich("W45b ueRund index.html = KR", original.ueRund(s), KR.ueRund(s));
  let t = 0; for (let i = 0; i < 30; i++) t += 0.33;
  gleich("W45b ueRund(30 × 0,33) = 9,9", 9.9, original.ueRund(t));
  for (const x of [0, 1.005, 2.675, -1.5, 266.999, null, undefined, "3,5"]) gleich(`W45b ueRund(${x}) gleich`, original.ueRund(x), KR.ueRund(x));
  // gehaltAusUE vergleicht nach dem Runden
  const g = new Function("DB", holeFunktion("ueRund") + holeFunktion("gehaltAusUE") + "return gehaltAusUE;")({ verdienst: { fixum: 1000, fixUE: 140, proUE: 10, bonusUE: 267, bonus: 300 } });
  gleich("W45b Bonus bei 150 × 1,78 UE", 1000 + Math.round((267 - 140) * 10) + 300, g(s));
}
// Sonderfahrten nach Anlage 4: Büro (KR.sonderSoll) = App (SONDER_SOLL, LKW_WEGE, sonderWerte ohne Vorbesitz)
{
  const soll = new Function(html.match(/const SONDER_SOLL=\{[^\n]*\};/)[0] + html.match(/const LKW_WEGE=\{[\s\S]*?\n\};/)[0] + "return {SONDER_SOLL, LKW_WEGE};")();
  for (const f of ["B", "B197", "Automatik", "BE", "C1", "C1E", "C", "CE"]) {
    const wege = soll.LKW_WEGE[f] ? soll.LKW_WEGE[f].map((w) => w[0]).concat([undefined]) : [undefined];
    for (const w of wege) {
      const app = soll.LKW_WEGE[f] ? (soll.LKW_WEGE[f].find((x) => x[0] === w) || soll.LKW_WEGE[f][0])[2] : soll.SONDER_SOLL[f] || soll.SONDER_SOLL.B;
      gleich(`sonderSoll(${f},${w})`, app.join("/"), KR.sonderSoll(f, w).join("/"));
    }
  }
}

// Datumsregeln (für Fristen und Reaktivierung)
const datum = [
  ["2025-10-08", 12, "2026-10-08"],
  ["2024-02-29", 12, "2025-02-28"],
  ["2025-01-31", 1, "2025-02-28"],
  ["2025-03-31", -1, "2025-02-28"],
  ["2025-12-15", 24, "2027-12-15"],
];
for (const [von, m, soll] of datum) gleich(`addMonthsISO(${von},${m})`, soll, KR.addMonthsISO(von, m));
gleich("daysBetweenISO Sommerzeit", 1, KR.daysBetweenISO("2026-03-28", "2026-03-29"));
gleich("daysBetweenISO rückwärts", -30, KR.daysBetweenISO("2026-10-31", "2026-10-01"));
gleich("addDaysISO Jahreswechsel", "2027-01-02", KR.addDaysISO("2026-12-31", 2));
// Theorie-Soll (§ 4 FahrschAusbO, Anlage 2.8): Erweiterung = Grundstoff 6, Auffrischung ohne Pflicht-Theorie
gleich("Theorie-Soll B Ersterwerb", 12, KR.theorieSoll({ klasse: "B" }).teile[0].soll);
gleich("Theorie-Soll B Erweiterung ohne Vorbesitz", 6, KR.theorieSoll({ klasse: "B", ausbildungsart: "erweiterung" }).teile[0].soll);
gleich("Theorie-Soll Auffrischung", false, KR.theorieSoll({ klasse: "B", ausbildungsart: "auffrischung" }).pflicht);

// Fristen: Reaktivierung und Theorie
const H = "2026-10-08";
const fall = (s) => KR.reaktInfo(s, H);
gleich("Reakt ohne Datum", "ohne_datum", fall({ reakt_status: "pruefen" }).stufe);
gleich("Reakt befreit", "befreit", fall({ reakt_status: "befreit", vertrag_am: "2020-01-01" }).stufe);
gleich("Reakt Vertrag vor 13 Monaten, ungeprüft", "pruefen_faellig", fall({ reakt_status: "pruefen", vertrag_am: "2025-09-08" }).stufe);
gleich("Reakt Vertrag vor 13 Monaten, bezahlt-Status ohne Datum", "gesperrt", fall({ reakt_status: "bezahlt", vertrag_am: "2025-09-08" }).stufe);
gleich("Reakt fällig heute = nicht gesperrt", "bald", fall({ reakt_status: "bezahlt", vertrag_am: "2025-10-08" }).stufe);
gleich("Reakt fällig gestern = gesperrt", true, fall({ reakt_status: "bezahlt", vertrag_am: "2025-10-07" }).gesperrt);
gleich("Reakt fällig in 30 Tagen", "bald", fall({ reakt_status: "bezahlt", reakt_bezahlt_bis: "2026-11-07" }).stufe);
gleich("Reakt fällig in 31 Tagen", "demnaechst", fall({ reakt_status: "bezahlt", reakt_bezahlt_bis: "2026-11-08" }).stufe);
gleich("Reakt fällig in 61 Tagen", "ok", fall({ reakt_status: "bezahlt", reakt_bezahlt_bis: "2026-12-08" }).stufe);
gleich("Reakt bezahlt_bis hat Vorrang", "2027-05-01", KR.reaktFaellig({ reakt_status: "bezahlt", vertrag_am: "2025-01-01", reakt_bezahlt_bis: "2027-05-01" }));
gleich("Zahlung: +12 Monate ab Fälligkeit", "2026-09-08", KR.reaktNachZahlung({ reakt_status: "pruefen", vertrag_am: "2024-09-08" }));
gleich("Zahlung bei 2 Jahren Rückstand bleibt überfällig", "gesperrt", fall({ reakt_status: "bezahlt", reakt_bezahlt_bis: KR.reaktNachZahlung({ vertrag_am: "2023-09-08" }) }).stufe);
gleich("Schaltjahr-Vertrag", "2025-02-28", KR.reaktFaellig({ reakt_status: "bezahlt", vertrag_am: "2024-02-29" }));
// W15: Regel der Fahrschule (entfällt/0 € heute oder am Vertragstag = keine Sperre; Monate). Ohne Regel wie oben.
gleich("W15 ohne gesetzte Regel: keine", null, KR.holeReaktRegel());
const RG = (frei, monate) => ({ monate: monate || 12, frei });
const gesperrtAlt = { reakt_status: "bezahlt", vertrag_am: "2025-09-08" };
gleich("W15 Regel ohne freie Zeit = wie vorher", "gesperrt", KR.reaktInfo(gesperrtAlt, H, RG([])).stufe);
gleich("W15 entfällt heute (offen) → entfaellt", "entfaellt", KR.reaktInfo(gesperrtAlt, H, RG([{ ab: "2026-10-01", bis: null }])).stufe);
gleich("W15 entfällt heute → nicht gesperrt", false, KR.reaktInfo(gesperrtAlt, H, RG([{ ab: "2026-10-01", bis: null }])).gesperrt);
gleich("W15 entfällt heute, Zeitraum endet heute", "entfaellt", KR.reaktInfo(gesperrtAlt, H, RG([{ ab: "2026-01-01", bis: H }])).stufe);
gleich("W15 entfiel bis gestern, Vertrag davor → gesperrt", "gesperrt", KR.reaktInfo(gesperrtAlt, H, RG([{ ab: "2026-01-01", bis: "2026-10-07" }])).stufe);
gleich("W15 entfiel am Vertragstag → entfaellt", "entfaellt", KR.reaktInfo(gesperrtAlt, H, RG([{ ab: "2025-09-01", bis: "2025-09-30" }])).stufe);
gleich("W15 entfiel erst nach dem Vertrag (vorbei) → gesperrt", "gesperrt", KR.reaktInfo(gesperrtAlt, H, RG([{ ab: "2025-09-09", bis: "2026-01-01" }])).stufe);
gleich("W15 entfällt erst morgen → heute noch gesperrt", "gesperrt", KR.reaktInfo(gesperrtAlt, H, RG([{ ab: "2026-10-09", bis: null }])).stufe);
gleich("W15 befreit bleibt befreit", "befreit", KR.reaktInfo({ reakt_status: "befreit", vertrag_am: "2025-01-01" }, H, RG([{ ab: "2026-01-01", bis: null }])).stufe);
gleich("W15 entfällt heute ohne Vertragsdatum → entfaellt", "entfaellt", KR.reaktInfo({ reakt_status: "pruefen" }, H, RG([{ ab: "2026-01-01", bis: null }])).stufe);
gleich("W15 ungeprüft + entfällt → entfaellt", "entfaellt", KR.reaktInfo({ reakt_status: "pruefen", vertrag_am: "2025-09-08" }, H, RG([{ ab: "2026-01-01", bis: null }])).stufe);
gleich("W15 18 Monate: Fälligkeit", "2027-03-08", KR.reaktFaellig({ reakt_status: "bezahlt", vertrag_am: "2025-09-08" }, RG([], 18)));
gleich("W15 18 Monate: nach Zahlung", "2028-09-08", KR.reaktNachZahlung({ reakt_status: "bezahlt", vertrag_am: "2025-09-08" }, RG([], 18)));
gleich("W15 18 Monate: nicht mehr gesperrt", "ok", KR.reaktInfo(gesperrtAlt, H, RG([], 18)).stufe);
gleich("W15 unsinnige Monate → 12", 12, KR.reaktMonate({ monate: 0, frei: [] }));
gleich("W15 kaputte Zeiträume werden ignoriert", false, KR.reaktFreiAm({ monate: 12, frei: [{ ab: "x" }, null, { ab: "2026-13" }] }, H));
// gesetzte Regel gilt für alle Aufrufe ohne drittes Argument; null = alte Regel
KR.setzeReaktRegel(RG([{ ab: "2026-10-01", bis: null }]));
gleich("W15 gesetzte Regel greift ohne Argument", "entfaellt", KR.reaktInfo(gesperrtAlt, H).stufe);
gleich("W15 Argument null geht vor (alte Regel)", "gesperrt", KR.reaktInfo(gesperrtAlt, H, null).stufe);
KR.setzeReaktRegel(null);
gleich("W15 Regel zurückgesetzt", "gesperrt", KR.reaktInfo(gesperrtAlt, H).stufe);
// Regel aus Zeilen der Preisliste (gleich wie reakt_regel in der Datenbank; scripts/reakt-sql-test.mjs vergleicht beide)
const PZ = (ab, cent, zeit, extra) => Object.assign({ art: "reaktivierung", klasse: null, bezeichnung: "Reaktivierung", gueltig_ab: ab, betrag_cent: cent, angelegt_am: zeit || ab + "T10:00:00Z" }, extra || {});
gleich("W15 Preise: nichts = nie frei", JSON.stringify([]), JSON.stringify(KR.reaktRegelAusPreisen([]).frei));
gleich("W15 Preise: 240 dann entfällt", JSON.stringify([{ ab: "2026-11-24", bis: null }]), JSON.stringify(KR.reaktRegelAusPreisen([PZ("2026-05-02", 24000), PZ("2026-11-24", null)]).frei));
gleich("W15 Preise: entfällt, dann wieder 240", JSON.stringify([{ ab: "2026-01-01", bis: "2026-06-30" }]), JSON.stringify(KR.reaktRegelAusPreisen([PZ("2026-07-01", 24000), PZ("2026-01-01", null)]).frei));
gleich("W15 Preise: 0 € ist frei", JSON.stringify([{ ab: "2026-03-01", bis: null }]), JSON.stringify(KR.reaktRegelAusPreisen([PZ("2026-01-01", 24000), PZ("2026-03-01", 0)]).frei));
gleich("W15 Preise: gleicher Tag, später angelegt gilt", JSON.stringify([]), JSON.stringify(KR.reaktRegelAusPreisen([PZ("2026-03-01", null, "2026-03-01T08:00:00Z"), PZ("2026-03-01", 24000, "2026-03-01T09:00:00Z")]).frei));
gleich("W15 Preise: andere Arten zählen nicht", JSON.stringify([]), JSON.stringify(KR.reaktRegelAusPreisen([PZ("2026-03-01", null, null, { art: "grundbetrag" })]).frei));
const th = (s) => KR.theorieInfo(s, H);
gleich("Theorie ohne Datum", "ohne_datum", th({}).stufe);
gleich("Theorie Unterricht vor 11 Monaten", "bald", th({ theorie_abgeschlossen_am: "2025-11-01" }).stufe);
gleich("Theorie Unterricht vor 13 Monaten", "abgelaufen", th({ theorie_abgeschlossen_am: "2025-09-01" }).stufe);
gleich("Theorie bestanden verlängert", "ok", th({ theorie_abgeschlossen_am: "2025-09-01", theorie_bestanden_am: "2026-08-01" }).stufe);
gleich("Theorie Ablauf nach Prüfung", "2027-08-01", th({ theorie_abgeschlossen_am: "2025-09-01", theorie_bestanden_am: "2026-08-01" }).ablauf);

// Fahrchecks
const T = (o) => Object.assign({ art: "fahrstunde", von: "08:00", bis: "09:30", datum: "2026-10-05" }, o);
gleich("FC 90 Min", 2, KR.fcErhalten(T({})));
gleich("FC 45 Min", 1, KR.fcErhalten(T({ bis: "08:45" })));
gleich("FC 135 Min", 3, KR.fcErhalten(T({ bis: "10:15" })));
gleich("FC v1", 1, KR.fcErhalten(T({ fc: "v1" })));
gleich("FC v1 bei 45 Min", 0, KR.fcErhalten(T({ fc: "v1", bis: "08:45" })));
gleich("FC v2", 0, KR.fcErhalten(T({ fc: "v2" })));
gleich("FC geschenkt", 0, KR.fcErhalten(T({ fc: "geschenkt" })));
gleich("FC eins_ok = 1 weniger im Umschlag", 1, KR.fcErhalten(T({ fc: "eins_ok" })));
gleich("FC Prüfung zählt nicht", 0, KR.fcErhalten(T({ art: "pruefung" })));
gleich("FC Theorie zählt nicht", 0, KR.fcErhalten(T({ art: "theorie" })));
gleich("FC nicht erschienen", 0, KR.fcErhalten(T({ status: "nicht erschienen" })));
gleich("FC Sonderfahrt", 2, KR.fcErhalten(T({ art: "sonder" })));
gleich("Zeitraum 1.–15.", "2026-10-01|2026-10-15", KR.fcZeitraum("2026-10-15").join("|"));
gleich("Zeitraum 16.–Ende", "2026-10-16|2026-10-31", KR.fcZeitraum("2026-10-16").join("|"));
gleich("Zeitraum Februar", "2027-02-16|2027-02-28", KR.fcZeitraum("2027-02-20").join("|"));
gleich("Vorzeitraum", "2026-09-16|2026-09-30", KR.fcVorZeitraum("2026-10-01").join("|"));
const z = KR.fcSoll([
  T({ id: "a" }), T({ id: "b", fc: "v1", datum: "2026-10-06" }), T({ id: "c", datum: "2026-10-20" }),
  T({ id: "d", datum: "2026-09-28", fc: "nachgereicht", nachAm: "2026-10-03" }), T({ id: "e", datum: "2026-10-14" }),
], "2026-10-01", "2026-10-15", "2026-10-10");
gleich("FC-Soll Zeitraum (ohne Zukunft, mit nachgereicht)", 5, z.soll);
gleich("FC fehlend", 1, z.fehlend.length);
// W45b: abgebrochene / nicht erschienene Termine sind weder Soll noch „fehlend“ (auch nicht nachgereicht)
{
  const z2 = KR.fcSoll([T({ id: "x1", status: "abgebrochen" }), T({ id: "x2", status: "nicht erschienen" }), T({ id: "x3", status: "abgebrochen", fc: "nachgereicht", nachAm: "2026-10-08" }), T({ id: "x4" })], "2026-10-01", "2026-10-15", "2026-10-10");
  gleich("W45b FC-Soll ohne Ausfälle", 2, z2.soll);
  gleich("W45b FC fehlend ohne Ausfälle", 0, z2.fehlend.length);
  gleich("W45b FC Posten ohne Ausfälle", "x4", z2.posten.map((p) => p.id).join(","));
}

// Führerscheinantrag: 12 Monate, nach bestandener Theorie ab Prüfung
const ai = (s) => { const r = KR.antragInfo(s, H); return r.stufe + "|" + r.ablauf + "|" + r.grund; };
gleich("Antrag ohne Datum", "ohne_datum|null|null", ai({}));
gleich("Antrag gültig", "ok|" + KR.addMonthsISO(KR.addDaysISO(H, -30), 12) + "|antrag", ai({ antrag_am: KR.addDaysISO(H, -30) }));
gleich("Antrag läuft bald ab", "bald|" + KR.addMonthsISO(KR.addDaysISO(H, -330), 12) + "|antrag", ai({ antrag_am: KR.addDaysISO(H, -330) }));
gleich("Antrag abgelaufen", "abgelaufen|" + KR.addMonthsISO(KR.addDaysISO(H, -400), 12) + "|antrag", ai({ antrag_am: KR.addDaysISO(H, -400) }));
gleich("Antrag verlängert durch bestandene Theorie", "ok|" + KR.addMonthsISO(KR.addDaysISO(H, -20), 12) + "|theorie", ai({ antrag_am: KR.addDaysISO(H, -400), theorie_bestanden_am: KR.addDaysISO(H, -20) }));
// Fahrcheck-Zettel: 12 Monate ab Datum der Stunde
const gv = (d, h) => { const g = KR.fcGueltigkeit(d, h); return g.stufe + "|" + g.bis; };
gleich("FC gültig bis", "2027-10-06", KR.fcGueltigBis("2026-10-06"));
gleich("FC gültig bis (29. Februar)", "2025-02-28", KR.fcGueltigBis("2024-02-29"));
gleich("FC gültig", "ok|2027-10-06", gv("2026-10-06", "2026-10-10"));
gleich("FC läuft bald ab (60 Tage)", "bald|2026-12-09", gv("2025-12-09", "2026-10-10"));
gleich("FC letzter gültiger Tag", "bald|2026-10-10", gv("2025-10-10", "2026-10-10"));
gleich("FC einen Tag zu spät", "verfallen|2026-10-09", gv("2025-10-09", "2026-10-10"));

// Aufteilung
const a1 = KR.aufteilung(100, { fahrlehrer: 15, fahrschule: 45, plattform: 20, akademie: 20 });
gleich("Aufteilung 100 €", "15|45|20|20", [a1.fahrlehrer, a1.fahrschule, a1.plattform, a1.akademie].join("|"));
const a2 = KR.aufteilung(99, { fahrlehrer: 33.3, fahrschule: 33.4, plattform: 33.3, akademie: 0 });
gleich("Aufteilung Summe bleibt Betrag", 99, a2.fahrlehrer + a2.fahrschule + a2.plattform + a2.akademie);
gleich("Aufteilung ≠ 100 % abgelehnt", null, KR.aufteilung(100, { fahrlehrer: 50, fahrschule: 40, plattform: 0, akademie: 0 }));
gleich("Aufteilung fehlt", null, KR.aufteilung(100, null));
// W45b: Rest auf Cent (49,90 € gab 13.899999999999999)
{
  const a3 = KR.aufteilung(49.9, { fahrlehrer: 15, fahrschule: 45, plattform: 20, akademie: 20 });
  gleich("W45b Aufteilung 49,90 € Fahrschule auf Cent (22 + Rest 0,90)", 22.9, a3.fahrschule);
  gleich("W45b Aufteilung 49,90 € Summe", 49.9, Math.round((a3.fahrlehrer + a3.fahrschule + a3.plattform + a3.akademie) * 100) / 100);
  for (const b of [0.01, 1.99, 13.9, 49.9, 99.99, 129.95, 1234.56]) {
    const x = KR.aufteilung(b, { fahrlehrer: 33.3, fahrschule: 33.4, plattform: 33.3, akademie: 0 });
    gleich(`W45b Aufteilung ${b} € Fahrschule hat höchstens 2 Nachkommastellen`, true, Math.round(x.fahrschule * 100) / 100 === x.fahrschule);
  }
}

// Wartet auf Theorie: endet, wenn das Büro „Theorie bestanden“ eingetragen hat (T1)
gleich("wartetInfo theorie ohne Büro", "theorie", KR.wartetInfo({ theorieWait: "2026-10-01T10:00:00Z" }, {}));
gleich("wartetInfo theorie mit Büro bestanden", "", KR.wartetInfo({ theorieWait: "2026-10-01T10:00:00Z" }, { theorieBestanden: true }));

// v220: Text und Version der Nutzungsbedingungen stehen genau einmal, in nutzungsbedingungen.js. App und Büro lesen beide von dort.
const agb = (() => { const w = {}; new Function("window", readFileSync(join(ROOT, "nutzungsbedingungen.js"), "utf8"))(w); return w.KOMPASS_AGB || {}; })();
gleich("Nutzungsbedingungen: Felder", "html,version", Object.keys(agb).sort().join());
gleich("Nutzungsbedingungen: Version im Text = Version", agb.version, (String(agb.html).match(/Version ([\d.]+)</) || [])[1]);
gleich("Nutzungsbedingungen: 17 Paragrafen", 17, (String(agb.html).match(/<h3>§\d+ /g) || []).length);
const bueroJs = readFileSync(join(ROOT, "buero.js"), "utf8");
gleich("keine eigene AGB-Version in index.html und buero.js", 0, [html, bueroJs].filter((c) => /AGB_VERSION\s*=\s*["'`]/.test(c)).length);
gleich("kein zweiter AGB-Text in index.html und buero.js", 0, [html, bueroJs].filter((c) => c.includes("Gegenstand und Charakter der App")).length);
gleich("index.html lädt nutzungsbedingungen.js vor dem Hauptskript", true, html.indexOf('<script src="nutzungsbedingungen.js"></script>') > 0 && html.indexOf('<script src="nutzungsbedingungen.js"></script>') < html.indexOf("const AGB_VERSION"));

// W17 (🗣 Serband 26.11.2026): nur volle 45 Minuten zählen als Fahrcheck (Fahrstunde, Sonder- und Nachtfahrt gleich)
const zeit = (min) => { const b = 10 * 60 + min; return { von: "10:00", bis: String(Math.floor(b / 60)).padStart(2, "0") + ":" + String(b % 60).padStart(2, "0") }; };
for (const [min, soll] of [[0, 0], [44, 0], [45, 1], [68, 1], [80, 1], [89, 1], [90, 2], [134, 2], [135, 3], [180, 4]]) {
  gleich(`einheitenGeld(${min})`, soll, KR.einheitenGeld(min));
  for (const art of ["fahrstunde", "sonder", "nacht"]) gleich(`fcGebucht ${art} ${min} Min`, soll, KR.fcGebucht({ art, ...zeit(min) }));
}
gleich("fcGebucht Nachtfahrt über Mitternacht 22:30–00:00", 2, KR.fcGebucht({ art: "nacht", von: "22:30", bis: "00:00" }));
gleich("fcGebucht über Mitternacht 23:30–00:50 (80 Min)", 1, KR.fcGebucht({ art: "nacht", von: "23:30", bis: "00:50" }));
gleich("fcErhalten 80 Min ohne Vermerk", 1, KR.fcErhalten({ art: "fahrstunde", von: "10:00", bis: "11:20", status: "geplant" }));
gleich("fcErhalten 80 Min v1", 0, KR.fcErhalten({ art: "fahrstunde", von: "10:00", bis: "11:20", status: "geplant", fc: "v1" }));
gleich("fcVomBuero 80 Min, Büro wählt 2", 1, KR.fcVomBuero({ art: "fahrstunde", von: "10:00", bis: "11:20", status: "geplant", bueroFcAnzahl: 2 }));
gleich("Geld und Nachweis gleiche Regel (80)", KR.einheitenNachweis(80, 45), KR.einheitenGeld(80));
// W45c Punkt 26: Reaktivierung nach Zahlung vom Vertragstag aus (kein Wandern 31.08. → 28.02. → 28.08.)
{
  const R6 = { monate: 6, frei: [] };
  gleich("W45c 31.08. + 6 = 28.02.", "2027-02-28", KR.reaktFaellig({ reakt_status: "pruefen", vertrag_am: "2026-08-31" }, R6));
  gleich("W45c nach Zahlung: 31.08. (nicht 28.08.)", "2027-08-31", KR.reaktNachZahlung({ reakt_status: "pruefen", vertrag_am: "2026-08-31" }, R6));
  gleich("W45c zweite Zahlung: 29.02.2028 (Schaltjahr, nicht 28.02.)", "2028-02-29", KR.reaktNachZahlung({ reakt_status: "bezahlt", vertrag_am: "2026-08-31", reakt_bezahlt_bis: "2027-08-31" }, R6));
  gleich("W45c dritte Zahlung: 31.08.2028", "2028-08-31", KR.reaktNachZahlung({ reakt_status: "bezahlt", vertrag_am: "2026-08-31", reakt_bezahlt_bis: "2028-02-29" }, R6));
  gleich("W45c 12 Monate ab 29.02.: 28.02. → 29.02.2028", "2028-02-29", KR.reaktNachZahlung({ reakt_status: "bezahlt", vertrag_am: "2024-02-29", reakt_bezahlt_bis: "2027-02-28" }, { monate: 12, frei: [] }));
  gleich("W45c Datum von Hand (nicht auf dem Raster): + Monate wie bisher", "2027-09-15", KR.reaktNachZahlung({ reakt_status: "bezahlt", vertrag_am: "2026-08-31", reakt_bezahlt_bis: "2027-03-15" }, R6));
  gleich("W45c ohne Vertrag: + Monate wie bisher", "2027-09-30", KR.reaktNachZahlung({ reakt_status: "bezahlt", reakt_bezahlt_bis: "2027-03-30" }, R6));
}

// R2 T5 Schülerkonto: Leistungen − Zahlungen = offen (KR.kontoRechnen, KR.kontoSumme). Nur Vorführ-/Testwerte.
{
  const HEUTE = "2026-12-21";
  const fs = (d, von, bis, x) => Object.assign({ art: "fahrstunde", datum: d, von, bis, status: "geplant", bueroFc: "abgegeben", bueroFcAnzahl: null, fc: null }, x || {});
  const preisListe = (art) => ({ grundbetrag: 39000, fahrstunde: 5500, sonderfahrt: 6500, pruefung_praxis: 18000 })[art];
  const rechne = (o) => KR.kontoRechnen(Object.assign({ heute: HEUTE, jetztMin: 600, preis: preisListe }, o));
  const beleg = (n, datum, betrag, zweck, x) => Object.assign({ id: "b" + n, nummer: n, datum, betrag, zweck: zweck || "Fahrstunden", storno_von: null }, x || {});
  // 1. nur Zahlungen, keine Leistung: Guthaben, nichts abgezogen oder erfunden
  let k = rechne({ belege: [beleg(1, "2026-02-01", 100)] });
  gleich("Konto nur Zahlung: Leistungen 0", 0, k.leistungCent); gleich("Konto nur Zahlung: bezahlt 10000", 10000, k.bezahltCent);
  gleich("Konto nur Zahlung: offen -10000", -10000, k.offenCent); gleich("Konto nur Zahlung: Status guthaben", "guthaben", k.status);
  // 2. gar nichts: leer
  gleich("Konto leer: Status", "leer", rechne({}).status);
  // 3. Überzahlung mit Paket (Paketpreis ist feste Kopie, Preisliste ändert nichts)
  const paket = { name: "Boost", verkauft_am: "2026-01-10T09:00:00Z", gesamt_cent: 100000, posten: [{ art: "fahrstunde", bezeichnung: "Übungsstunden", anzahl: 5, preis_cent: 5500 }, { art: "grundbetrag", bezeichnung: "Grundbetrag", anzahl: 1, preis_cent: 72500 }] };
  k = rechne({ paket, vertragAm: "2026-01-10", preis: () => 99999, belege: [beleg(1, "2026-01-10", 1200)] });
  gleich("Konto Paket: Leistung = Paketpreis", 100000, k.leistungCent); gleich("Konto Überzahlung: offen -20000", -20000, k.offenCent);
  gleich("Konto Überzahlung: Status", "guthaben", k.status); gleich("Konto Paket: eine Zeile, Datum vom Verkauf", "2026-01-10", k.leistungen[0].datum);
  // 4. Paket, mehr gefahren als im Paket: nur der Rest kommt nach Preisliste dazu (5 im Paket, 7 gefahren = 2 mehr)
  const sieben = [1, 2, 3, 4, 5, 6, 7].map((i) => fs("2026-02-0" + i, "10:00", "10:45"));
  k = rechne({ paket, vertragAm: "2026-01-10", termine: sieben, belege: [beleg(1, "2026-01-10", 1000)] });
  gleich("Konto Paket+Mehr: 2 Stunden über das Paket", 2, k.leistungen.filter((z) => z.ueberPaket).reduce((a, z) => a + z.menge, 0));
  gleich("Konto Paket+Mehr: Leistung 100000 + 11000", 111000, k.leistungCent); gleich("Konto Paket+Mehr: offen 11000", 11000, k.offenCent);
  gleich("Konto Paket+Mehr: Status offen", "offen", k.status);
  // 5. ohne Paket: Grundbetrag + abgehakte Fahrstunden; 90 Minuten = 2 × 45; Preis am Vertragsdatum
  k = rechne({ vertragAm: "2026-01-05", termine: [fs("2026-02-01", "10:00", "10:45"), fs("2026-02-02", "10:00", "11:30")], belege: [beleg(1, "2026-01-05", 390, "Grundbetrag")] });
  gleich("Konto ohne Paket: Grundbetrag + 3 × 55", 39000 + 16500, k.leistungCent); gleich("Konto ohne Paket: offen 16500", 16500, k.offenCent);
  gleich("Konto ohne Paket: Preis gefragt am Vertragstag", "2026-01-05", (() => { let tag = ""; rechne({ vertragAm: "2026-01-05", termine: [fs("2026-02-01", "10:00", "10:45")], preis: (a, b, d) => { tag = d; return 100; } }); return tag; })());
  // 5b. Grundbetrag laut unterschriebenem Vertrag (Umschreibung) geht vor der Preisliste; 0 = ohne Grundbetrag, null = Preisliste; ein Paket enthält ihn schon
  k = rechne({ vertragAm: "2026-01-05", grundCent: 19900 }); gleich("Konto Grundbetrag laut Vertrag", "19900|laut Ausbildungsvertrag", k.leistungCent + "|" + k.leistungen[0].detail);
  k = rechne({ vertragAm: "2026-01-05", grundCent: 0, grundbetragPflicht: true }); gleich("Konto Vertrag ohne Grundbetrag: entfällt, vollständig", "0|true|false", k.leistungCent + "|" + k.leistungen[0].entfaellt + "|" + k.unvollstaendig);
  gleich("Konto ohne Betrag im Vertrag: Preisliste", 39000, rechne({ vertragAm: "2026-01-05", grundCent: null }).leistungCent);
  gleich("Konto Paket: Grundbetrag laut Vertrag zählt nicht extra", 100000, rechne({ paket, vertragAm: "2026-01-10", grundCent: 19900 }).leistungCent);
  // 6. stornierte, abgesagte und noch nicht abgehakte Termine zählen nicht (wie im Paket)
  k = rechne({ termine: [fs("2026-02-01", "10:00", "10:45", { status: "abgesagt" }), fs("2026-02-02", "10:00", "10:45", { status: "nicht erschienen" }), fs("2026-02-03", "10:00", "10:45", { status: "abgebrochen" }), fs("2026-02-04", "10:00", "10:45", { status: "geplatzt" }), fs("2026-02-05", "10:00", "10:45", { bueroFc: "offen" }), fs("2026-12-30", "10:00", "10:45")] });
  gleich("Konto Termine ohne Zählung: Leistung 0", 0, k.leistungCent); gleich("Konto Termine ohne Zählung: Status leer", "leer", k.status);
  gleich("Konto: Hinweis auf fehlenden Haken", 1, k.hinweise.length); gleich("Konto: Hinweis ohne „Paket“-Wort bei Konto ohne Paket", false, /im Paket/.test(k.hinweise[0]));
  // 7. Storno-Gegenbeleg: beide stehen in der Liste, Summe netto
  k = rechne({ vertragAm: "2026-01-05", belege: [beleg(1, "2026-01-05", 390, "Grundbetrag"), beleg(2, "2026-01-06", -390, "Grundbetrag", { storno_von: "b1" })] });
  gleich("Konto Storno: 2 Zeilen", 2, k.zahlungen.length); gleich("Konto Storno: bezahlt netto 0", 0, k.bezahltCent); gleich("Konto Storno: Gegenbeleg erkannt", true, k.zahlungen[1].storno);
  gleich("Konto Storno: offen = Grundbetrag", 39000, k.offenCent);
  // 8. Preis fehlt: nie als 0 € gerechnet, Konto unvollständig; „entfällt“ (null) zählt 0 €
  k = rechne({ termine: [fs("2026-02-01", "10:00", "10:45")], preis: () => undefined });
  gleich("Konto Preis fehlt: unvollständig", true, k.unvollstaendig); gleich("Konto Preis fehlt: Betrag nicht erfunden", null, k.leistungen[0].cent); gleich("Konto Preis fehlt: Summe 0, nicht geraten", 0, k.leistungCent);
  k = rechne({ termine: [fs("2026-02-01", "10:00", "10:45")], preis: () => null });
  gleich("Konto Preis entfällt: 0 € und vollständig", "0|false", k.leistungCent + "|" + k.unvollstaendig);
  // 9. Sonderfahrten nach Art, Prüfung nur einmal (Kalendertermin und Ergebnis liegen bis 3 Tage auseinander)
  k = rechne({ termine: [fs("2026-02-01", "10:00", "10:45", { art: "sonder", sonderArt: "ueberland" }), fs("2026-03-01", "09:00", "10:30", { art: "pruefung" })], pruefDaten: ["2026-03-02", "2026-04-20"] });
  gleich("Konto Sonderfahrt + 2 Prüfungen (3-Tage-Regel)", 6500 + 2 * 18000, k.leistungCent);
  gleich("Konto Prüfungstage wie paketPruefZahl", KR.paketQuelleAusTerminen([fs("2026-03-01", "09:00", "10:30", { art: "pruefung" })], HEUTE, 600, { pruefDaten: ["2026-03-02", "2026-04-20"] }).pruefungen, KR.kontoPruefTage(["2026-03-01", "2026-03-02", "2026-04-20"]).length);
  // 10. Reaktivierung ist eine eigene Leistung: der Beleg zählt nicht gegen die Ausbildung, steht aber extra
  k = rechne({ vertragAm: "2026-01-05", belege: [beleg(1, "2026-01-05", 390, "Grundbetrag"), beleg(2, "2026-06-01", 50, "Reaktivierung")] });
  gleich("Konto Reaktivierung: bezahlt ohne Reaktivierung", 39000, k.bezahltCent); gleich("Konto Reaktivierung: extra 5000", 5000, k.reaktCent);
  // 11. Cent-genau, kein Gleitkomma-Rest (19,90 + 0,10)
  k = rechne({ belege: [beleg(1, "2026-02-01", 19.9), beleg(2, "2026-02-02", 0.1)] });
  gleich("Konto Cent genau: 19,90 + 0,10 = 2000", 2000, k.bezahltCent);
  // 12. Summe: nur wer schuldet, Guthaben extra, fehlende Preise gezählt
  const ks = [{ offenCent: 1000, unvollstaendig: false }, { offenCent: 2500, unvollstaendig: true }, { offenCent: -700, unvollstaendig: false }, { offenCent: 0, unvollstaendig: false }];
  const sm = KR.kontoSumme(ks);
  gleich("Konto Summe: offen 3500 bei 2 Schülern", "3500|2", sm.offenCent + "|" + sm.anzahl); gleich("Konto Summe: Guthaben 700 bei 1", "700|1", sm.guthabenCent + "|" + sm.guthabenAnzahl);
  gleich("Konto Summe: 1 unvollständig", 1, sm.unvollstaendig); gleich("Konto Summe: leere Liste", "0|0", (() => { const l = KR.kontoSumme([]); return l.offenCent + "|" + l.anzahl; })());
  // 14. Reparatur (Runde 2): Storno einer Reaktivierung erbt die Art vom Original (der Gegenbeleg trägt nur den freien Grund)
  k = rechne({ vertragAm: "2026-01-05", belege: [beleg(1, "2026-01-05", 390, "Grundbetrag"), beleg(2, "2026-06-01", 100, "Reaktivierung"), beleg(3, "2026-06-02", -100, "falscher Betrag", { storno_von: "b2" })] });
  gleich("Konto Storno Reaktivierung: Offen bleibt 0 (nicht +100)", 0, k.offenCent); gleich("Konto Storno Reaktivierung: Gegenbeleg gilt als Reaktivierung", "Reaktivierung", k.zahlungen[2].fremd); gleich("Konto Storno Reaktivierung: Summe extra 0", 0, k.reaktCent);
  // 15. Belegzwecke ohne Leistung in dieser Rechnung zählen nicht als Zahlung (kein falsches Guthaben), Hinweis stattdessen
  k = rechne({ vertragAm: "2026-01-05", belege: [beleg(1, "2026-01-05", 390, "Grundbetrag"), beleg(2, "2026-02-01", 49, "Lernapp"), beleg(3, "2026-02-02", 180, "Vorstellung zur theoretischen Prüfung")] });
  gleich("Konto Lernapp/Theorie: bezahlt nur Grundbetrag", 39000, k.bezahltCent); gleich("Konto Lernapp/Theorie: kein Guthaben", "ausgeglichen", k.status);
  gleich("Konto Lernapp/Theorie: extra aufgeführt", "4900|18000", (k.fremd.Lernapp || 0) + "|" + (k.fremd["Theorieprüfung"] || 0));
  const mitApp = Object.assign({}, paket, { posten: paket.posten.concat([{ art: "lernapp", bezeichnung: "Lernapp", anzahl: 1, preis_cent: 0 }]) });
  k = rechne({ paket: mitApp, vertragAm: "2026-01-10", belege: [beleg(1, "2026-01-10", 1000, "Paket"), beleg(2, "2026-01-11", 0.01, "Lernapp")] });
  gleich("Konto Lernapp im Paket: zählt als Zahlung", 100001, k.bezahltCent);
  k = rechne({ vertragAm: "2026-01-05", belege: [beleg(1, "2026-01-05", 390, "Anzahlung auf alles")] });
  gleich("Konto freier Zweck: zählt als Zahlung", 39000, k.bezahltCent);
  // 16. Ohne Vertragsdatum und ohne Paket: Grundbetrag nicht still weglassen, Konto unvollständig mit Hinweis
  k = rechne({ grundbetragPflicht: true, termine: [fs("2026-02-01", "10:00", "10:45")] });
  gleich("Konto ohne Vertragsdatum: unvollständig", true, k.unvollstaendig); gleich("Konto ohne Vertragsdatum: Hinweis", true, k.hinweise.some((h) => /Vertragsdatum fehlt/.test(h)));
  gleich("Konto ohne Vertragsdatum: Fahrstunde zählt weiter", 5500, k.leistungCent);
  k = rechne({ grundbetragPflicht: true }); gleich("Konto ohne Vertragsdatum und ohne alles: leer, kein Alarm", "leer", k.status);
  k = rechne({ grundbetragPflicht: false, termine: [fs("2026-02-01", "10:00", "10:45")] }); gleich("Konto ohne Grundbetrag in der Preisliste: nicht unvollständig", false, k.unvollstaendig);
  // 17. Preis vor dem ersten gueltig_ab: Rückfall auf den frühesten Preis, gekennzeichnet
  k = rechne({ vertragAm: "2025-01-01", preis: (a) => (a === "grundbetrag" ? { cent: 30000, einheit: "pauschal", angenommenAb: "2025-06-01" } : preisListe(a)) });
  gleich("Konto angenommener Preis: gerechnet", 30000, k.leistungCent); gleich("Konto angenommener Preis: gekennzeichnet", "2025-06-01", k.angenommen[0]);
  gleich("Konto angenommener Preis: Hinweis mit Datum", true, k.hinweise.some((h) => /01\.06\.2025 angenommen/.test(h))); gleich("Konto angenommener Preis: Summe zählt ihn", 1, KR.kontoSumme([k]).angenommen);
  // 18. Konto, dessen Vertrag älter ist als die geladenen Termine: nie Guthaben
  k = rechne({ vertragAm: "2025-01-01", termineAb: "2025-11-21", belege: [beleg(1, "2025-02-01", 900, "Fahrstunden")], preis: () => undefined });
  gleich("Konto teilweise: Status unklar statt Guthaben", "unklar|true", k.status + "|" + k.teilweise);
  gleich("Konto teilweise: zählt nicht als Guthaben in der Summe", "0|1", KR.kontoSumme([k]).guthabenAnzahl + "|" + KR.kontoSumme([k]).teilweise);
  k = rechne({ vertragAm: "2025-01-01", termineAb: "2025-11-21", belege: [beleg(1, "2025-02-01", 100, "Fahrstunden")], preis: preisListe });
  gleich("Konto teilweise mit Schuld: bleibt offen (mindestens)", "offen", k.status);
  k = rechne({ vertragAm: "2026-06-01", termineAb: "2025-11-21", belege: [beleg(1, "2026-06-02", 900, "Fahrstunden")], preis: () => undefined });
  gleich("Konto Vertrag jünger als die Termine: normales Guthaben", "guthaben", k.status);
  // 19. Preis-Einheit: „je Fahrt“ zählt je Termin, nicht je 45 Minuten; Fahrcheck-Zahl bei 90 Minuten
  const son = (x) => fs("2026-02-01", "10:00", "11:30", Object.assign({ art: "sonder", sonderArt: "ueberland" }, x));
  k = rechne({ termine: [son()], preis: (a) => (a === "sonderfahrt" ? { cent: 6500, einheit: "fahrt" } : undefined) });
  gleich("Konto Einheit je Fahrt: 90 Minuten = 1 × 65 €", "6500|1", k.leistungCent + "|" + k.leistungen[0].menge);
  k = rechne({ termine: [son()], preis: (a) => (a === "sonderfahrt" ? { cent: 6500, einheit: "45min" } : undefined) });
  gleich("Konto Einheit je 45 Minuten: 90 Minuten = 2 × 65 €", "13000|2", k.leistungCent + "|" + k.leistungen[0].menge);
  k = rechne({ termine: [fs("2026-02-01", "10:00", "11:30", { bueroFcAnzahl: 1 })] });
  gleich("Konto 90 Min., Büro hat 1 Fahrcheck abgehakt: 1 Einheit (wie im Paket)", 5500, k.leistungCent);
  k = rechne({ termine: [fs("2026-02-01", "10:00", "11:30", { bueroFcAnzahl: 2 })] }); gleich("Konto 90 Min., 2 Fahrchecks: 2 Einheiten", 11000, k.leistungCent);
  k = rechne({ termine: [fs("2026-02-01", "10:00", "11:30")] }); gleich("Konto 90 Min. ohne gewählte Zahl: 2 Einheiten", 11000, k.leistungCent);
  // 20. Storniertes Paket zählt nicht (der Verkauf erlaubt nur ein aktives Paket je Schüler: Index schueler_pakete_ein_aktives)
  k = rechne({ paket: Object.assign({}, paket, { storniert_am: "2026-02-01T10:00:00Z" }), vertragAm: "2026-01-10" });
  gleich("Konto storniertes Paket: keine Paket-Leistung", 0, k.leistungen.filter((z) => z.art === "paket").length);
  // 21. Richter B1: unvollständiges Konto zeigt nie „Guthaben“
  k = rechne({ grundbetragPflicht: true, termine: [fs("2026-02-01", "10:00", "10:45")], belege: [beleg(1, "2026-02-01", 390, "Grundbetrag")] });
  gleich("Konto ohne Vertragsdatum und 390 € bezahlt: unklar statt Guthaben", "unklar", k.status); gleich("Konto ohne Vertragsdatum: nicht in der Guthaben-Summe", 0, KR.kontoSumme([k]).guthabenAnzahl);
  k = rechne({ grundbetragPflicht: true, termineAb: "2025-11-21", termine: [fs("2026-02-01", "10:00", "10:45")] }); gleich("Konto ohne Vertragsdatum mit geladenem Zeitraum: teilweise", true, k.teilweise);
  k = rechne({ vertragAm: "2026-01-05", termine: [fs("2026-02-01", "10:00", "10:45")], preis: (a) => (a === "grundbetrag" ? 39000 : undefined), belege: [beleg(1, "2026-01-05", 500, "Fahrstunden")] });
  gleich("Konto Fahrstundenpreis fehlt, 500 € bezahlt (Leistung 390 €): unklar statt Guthaben 110 €", "unklar", k.status); gleich("Konto unvollständig: kein Guthaben in der Summe", 0, KR.kontoSumme([k]).guthabenCent);
  k = rechne({ vertragAm: "2026-01-05", belege: [beleg(1, "2026-01-05", 500, "Fahrstunden")] }); gleich("Konto vollständig mit Überzahlung bleibt Guthaben", "guthaben", k.status);
  // 22. Richter B2: Simulator ohne Paket – Beleg zählt, wenn es eine Simulator-Leistung gibt, sonst eigene Leistung
  const sim = fs("2026-02-01", "10:00", "10:45", { art: "simulator" });
  k = rechne({ vertragAm: "2026-01-05", termine: [sim], preis: (a) => (a === "simulator" ? 4900 : a === "grundbetrag" ? 39000 : undefined), belege: [beleg(1, "2026-01-05", 390, "Grundbetrag"), beleg(2, "2026-02-01", 49, "Simulator")] });
  gleich("Konto Simulator-Termin + Simulator-Beleg: kein doppeltes Offen", 0, k.offenCent);
  k = rechne({ vertragAm: "2026-01-05", belege: [beleg(1, "2026-01-05", 390, "Grundbetrag"), beleg(2, "2026-02-01", 49, "Simulator")] }); gleich("Konto Simulator-Beleg ohne Simulator-Leistung: eigene Leistung", 4900, k.fremd.Simulator);
  k = rechne({ paket: Object.assign({}, paket, { posten: paket.posten.concat([{ art: "pruefung_theorie", bezeichnung: "Theorie", anzahl: 1, preis_cent: 0 }]) }), belege: [beleg(1, "2026-01-10", 1000, "Paket"), beleg(2, "2026-01-11", 180, "Vorstellung zur theoretischen Prüfung")] });
  // Richter 23.12. (R4 A): Posten mit 0 € und Paket schon ganz bezahlt → die Zahlung ist eine eigene Leistung, kein Guthaben (vorher 118000)
  gleich("Konto Theorieprüfung mit 0 € im bezahlten Paket: eigene Leistung, kein Guthaben", "100000|18000|ausgeglichen", [k.bezahltCent, k.fremdCent, k.status].join("|"));
  // 23. Richter: Freitext zählt nur bei genauem Treffer als eigene Leistung
  k = rechne({ vertragAm: "2026-01-05", belege: [beleg(1, "2026-01-05", 439, "Grundbetrag und Lernapp"), beleg(2, "2026-01-06", 10, "Lernapp ")] });
  gleich("Konto „Grundbetrag und Lernapp“ zählt mit, „Lernapp“ genau nicht", "43900|1000", k.bezahltCent + "|" + (k.fremd.Lernapp || 0));
  // 24. Paket: die Rechnung beginnt mit dem Verkauf
  k = rechne({ paket, vertragAm: "2025-01-01" }); gleich("Konto Paket: Beginn = Vertragsdatum, wenn es vor dem Verkauf liegt", "2025-01-01", k.startTag);
  k = rechne({ paket, vertragAm: "2025-01-01", termineAb: "2025-12-01", belege: [{ id: 1, betrag: 99999, zweck: "Paket", datum: "2026-01-11" }] }); gleich("Konto: alter Vertrag, neues Paket, nur 400 Tage geladen: unklar statt Guthaben", "unklar|true", k.status + "|" + k.teilweise);
  k = rechne({ belege: [{ id: 1, betrag: 150, zweck: "Reaktivierung 2026", datum: "2026-01-11" }] }); gleich("Konto: Freitext „Reaktivierung 2026“ zählt nicht als Zahlung", "0|false", k.bezahltCent + "|" + (k.status === "guthaben"));
  // R2n K3: nur „Reaktivierung“ (auch mit Jahr/Datum) ist eine eigene Leistung; „Reaktivierung und Fahrstunden“ zählt gegen die Ausbildung
  { const bez = (zweck) => rechne({ belege: [{ id: 1, betrag: 150, zweck, datum: "2026-01-11" }] }).bezahltCent;
    gleich("Konto K3: nur Reaktivierung, auch mit Jahr oder Datum", "0,0,0,0,0,0,0,0,0,0,0,0", ["Reaktivierung der Ausbildung", "Reaktivierung Rate 1", "Reaktivierungsgebühr", "Reaktivierung bezahlt", "Reaktivierung Januar 2026", "Reaktivierung bis 11.01.2026", "Reaktivierung", " reaktivierung 2026", "Reaktivierung 11.01.2026", "Reaktivierung (2026)", "Reaktivierung 2026-01-11", "Reaktivierung, 01/2026"].map(bez).join(","));
    gleich("Konto K3: „Reaktivierung und Fahrstunden“ u. Ä. zählen mit", "15000,15000,15000", ["Reaktivierung und Fahrstunden", "Reaktivierung + Grundbetrag", "Reaktivierung 2026 und 2 Fahrstunden"].map(bez).join(",")); }
  // 12b. Nicht erschienen, vom Fahrlehrer berechnet (Serband 22.12.2026: „Ja, Schüler zahlt“)
  { const ns = (noshow, x) => fs("2026-02-02", "10:00", "11:30", Object.assign({ status: "nicht erschienen", noshow, bueroFc: "offen" }, x || {}));
    const uhr = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
    const fahrt = (d) => fs(d, "10:00", "11:30"), je = rechne({ termine: [fahrt("2026-02-01")] }).leistungCent / 2;
    const summe = (...t) => rechne({ termine: t }).leistungCent;
    gleich("Ausfall: 1 Einheit, beide, kulant, ohne Vermerk", [je, 2 * je, 0, 0].join(","), [summe(ns("1")), summe(ns("2")), summe(ns(null)), summe(ns(undefined))].join(","));
    gleich("Ausfall: 1 Einheit ist immer genau eine, beide = so viel wie gefahren (45, 60, 80, 90, 135, 180 Min.)", [45, 60, 80, 90, 135, 180].map((m) => je + "/" + je * Math.floor(m / 45)).join(","),
      [45, 60, 80, 90, 135, 180].map((m) => { const bis = uhr(600 + m); return summe(ns("1", { bis })) + "/" + summe(ns("2", { bis })); }).join(","));
    gleich("Ausfall kostet nie mehr als die gefahrene Stunde", "", [45, 60, 80, 90, 100, 135, 180].filter((m) => { const bis = uhr(600 + m); return summe(ns("2", { bis })) !== summe(fs("2026-02-02", "10:00", bis)); }).join(","));
    gleich("Ausfall: Sonderfahrt ohne Art → Preis der Fahrstunde mit Hinweis", 1, rechne({ termine: [ns("1", { art: "sonder" })] }).hinweise.filter((h) => /ohne Art/.test(h)).length);
    gleich("Ausfall: zählt sofort, auch vor dem Terminende und für morgen (zu spät abgesagt); Vermerk ohne „nicht erschienen“ zählt nicht doppelt", [2 * je, 2 * je, 2 * je].join(","), [summe(ns("2", { datum: "2099-01-01" })), summe(ns("2", { datum: HEUTE, von: "09:30", bis: "11:00" })), summe(ns("2", { status: "geplant", bueroFc: "abgegeben" }))].join(","));
    const k1 = rechne({ termine: [ns("2")] }); gleich("Ausfall: eigene Zeile, kein Hinweis auf fehlenden Haken", "1|true|Nicht erschienen oder zu spät abgesagt: Fahrstunde (45 Min.)|0", [k1.leistungen.length, k1.leistungen[0].ausfall, k1.leistungen[0].text, k1.hinweise.length].join("|"));
    const paket = { name: "P", verkauft_am: "2026-01-01", gesamt_cent: 100000, posten: [{ art: "fahrstunde", bezeichnung: "Übungsfahrstunde", anzahl: 2, preis_cent: 1 }] };
    const kp = rechne({ paket, termine: [ns("2"), fahrt("2026-02-03")] }); 
    // Regel vom 23.12.2026 (🗣 Serband: Fahrchecks abgeben, zuerst aus dem Paket, sonst kaufen) ersetzt „zählt nicht ins Paket“ vom 22.12.
    gleich("Ausfall: 2 Fahrchecks aus dem Paket (Paket damit leer), die Fahrt danach geht darüber hinaus", (100000 + 2 * je) + "|2|undefined", kp.leistungCent + "|" + kp.leistungen.length + "|" + kp.leistungen[1].ausfall);
    gleich("Ausfall: Hinweis nennt die Fahrchecks aus dem Paket", 1, kp.hinweise.filter((h) => /2 Fahrchecks, zuerst aus dem Paket/.test(h)).length);
    const gross = Object.assign({}, paket, { posten: [Object.assign({}, paket.posten[0], { anzahl: 10 })] }), kg = rechne({ paket: gross, termine: [ns("2"), ns("1", { datum: "2026-02-04" }), fahrt("2026-02-03")] });
    gleich("Ausfall: Paket reicht → nichts zu zahlen", "100000|1", kg.leistungCent + "|" + kg.leistungen.length);
    const kl = rechne({ paket: Object.assign({}, paket, { posten: [Object.assign({}, paket.posten[0], { anzahl: 1 })] }), termine: [ns("2")] });
    gleich("Ausfall: Paket reicht nur für 1 von 2 → 1 kaufen", "1|true|Nicht erschienen oder zu spät abgesagt: Fahrstunde (45 Min.), über das Paket hinaus|" + je, [kl.leistungen[1].menge, kl.leistungen[1].ausfall, kl.leistungen[1].text, kl.leistungen[1].cent].join("|"));
    const storn = rechne({ paket: Object.assign({}, gross, { storniert_am: "2026-02-01" }), termine: [ns("2")] }); gleich("Ausfall: storniertes Paket gibt nichts", 2 * je, storn.leistungCent);
    const zaehl = (l) => KR.paketQuelleAusTerminen(l, HEUTE, 600, null), qz = zaehl([ns("2"), ns("1", { art: "sonder", sonderArt: "autobahn" }), ns("2", { art: "nacht" }), ns("1", { art: "sonder" }), ns(null), ns("2", { datum: "2099-01-01" }), ns("2", { status: "abgebrochen" })]);
    gleich("Ausfall: Paket-Zähler nach Art, ohne Haken, auch vor dem Termin; kulant und abgebrochen nie", "5|0|1|2|8|0|0", [qz.fahrstunden, qz.sonder.ueberland, qz.sonder.autobahn, qz.sonder.nacht, qz.ausfall, qz.ohneHaken, qz.ohneArt].join("|"));
    gleich("Ausfall: Hinweis am Paket", 1, KR.paketHinweise(qz).filter((h) => /Davon 8 Fahrchecks/.test(h)).length); gleich("Ohne Ausfall kein Hinweis", 0, KR.paketHinweise(zaehl([fahrt("2026-02-03")])).length);
    const al = KR.fcAusfall([ns("2"), ns("1", { art: "sonder" }), ns("2", { art: "nacht" }), ns("1"), ns(null)]);
    gleich("Ausfall: gleiche Zahl für „Übrige Fahrchecks“", "4|4|6|0", [al.length, KR.fcTopf([{ art: "paket", anzahl: 10, am: "2026-01-01" }], {}, null, al).uebrig, KR.fcTopf([], {}, 10, al).ausfall, KR.fcTopf([], {}, null, al).hatPaket ? 1 : 0].join("|"));
    // Kästchen des Ausfalls noch belegt (Gesamtansicht mit tid, alte Verknüpfung ohne tid): nie doppelt; fremde Kästchen zählen weiter
    const sf = (x) => KR.fcAusfall([ns("2", Object.assign({ id: "T1", art: "sonder", srcSonder: "s:autobahn:0", srcSonderIdx: [0, 1] }, x))]), box = (iso, tid) => Object.assign({ iso }, tid ? { tid } : {});
    const topf = (kasten, a) => KR.fcTopf([{ art: "paket", anzahl: 10, am: "2026-01-01" }], { sonder: { autobahn: kasten, nacht: [box("2026-02-02")] } }, null, a).uebrig;
    gleich("Ausfall: belegte Kästchen nicht doppelt (tid | alt ohne tid | von Hand an anderem Tag | anderer Termin)", "7|7|6|6", [topf([box("2026-02-02", "T1"), box("2026-02-02", "T1")], sf()), topf([box("2026-02-02"), box("2026-02-02")], sf()), topf([box("2026-02-01")], sf()), topf([box("2026-02-02", "T9")], sf())].join("|"));
    { let s = 7; const zuf = (n) => (s = (s * 1103515245 + 12345) % 2147483648) % n; let falsch = 0; // Zufall: Paket-Zähler und Konto ziehen immer gleich viel ab
      for (let i = 0; i < 300; i++) { const an = zuf(8), l = Array.from({ length: zuf(6) }, (_, j) => { const d = "2026-02-" + String(10 + j); return zuf(2) ? ns(["1", "2", null][zuf(3)], { datum: d, bis: uhr(600 + 45 * (1 + zuf(3))) }) : fahrt(d); });
        const v = KR.paketVerbrauch([{ art: "fahrstunde", anzahl: an }], zaehl(l))[0], ko = rechne({ paket: Object.assign({}, paket, { posten: [Object.assign({}, paket.posten[0], { anzahl: an })] }), termine: l });
        if (v.mehr !== ko.leistungen.slice(1).reduce((a, z) => a + z.menge, 0)) falsch++; }
      gleich("Ausfall: „mehr als im Paket“ = einzeln berechnet (300 Zufallsfälle)", 0, falsch); }
    const drittel = KR.kontoRechnen({ heute: HEUTE, jetztMin: 600, termine: [ns("1", { bis: "12:15" })], preis: () => ({ cent: 10000, einheit: "fahrt" }) }).leistungen[0]; gleich("Ausfall: Preis je Fahrt, 1 von 3 → Menge mit 2 Stellen (passt in die Rechnung)", "0.33|3300", drittel.menge + "|" + drittel.cent);
    const proFahrt = KR.kontoRechnen({ heute: HEUTE, jetztMin: 600, termine: [ns("1"), ns("2", { datum: "2026-02-04" })], preis: () => ({ cent: 10000, einheit: "fahrt" }) }); gleich("Ausfall: Preis je Fahrt → halb und ganz", "5000,10000", proFahrt.leistungen.map((z) => z.cent).join(","));
    // Preisrunde und Ausfall zusammen: Der Preis des Ausfalls richtet sich wie jede Fahrt nach dem Vertragsdatum, ohne Vertrag nach dem Tag der Anlage (preisTag)
    { const nachTag = (x) => KR.kontoRechnen(Object.assign({ heute: HEUTE, jetztMin: 600, termine: [ns("1"), fahrt("2026-02-03")], preis: (art, bez, tag) => (art === "grundbetrag" ? undefined : tag < "2026-02-01" ? 6000 : 7000) }, x || {})).leistungen.filter((z) => z.art !== "grundbetrag").map((z) => z.cent).join(",");
      gleich("Ausfall nach einer Preiserhöhung: alter Vertrag alter Preis, ohne Vertrag Preis vom Tag der Anlage, sonst Tag des Termins", "6000,12000|6000,12000|7000,14000", [nachTag({ vertragAm: "2026-01-10" }), nachTag({ preisTag: "2026-01-12" }), nachTag()].join("|")); }
    const ohne = KR.kontoRechnen({ heute: HEUTE, jetztMin: 600, termine: [ns("1")], preis: () => undefined }); gleich("Ausfall: ohne Preis nie still 0 €", true, ohne.unvollstaendig); }
  // 12b. Theorieprüfung steckt im Paket als „Sonstiges“: die Zahlung dafür zählt zum Paket; ohne sie im Paket bleibt sie eine eigene Leistung
  { const mitTheorie = (bez) => KR.kontoRechnen({ heute: HEUTE, jetztMin: 600, paket: { name: "P", verkauft_am: "2026-01-02", gesamt_cent: 100000, posten: [{ art: "sonstiges", bezeichnung: bez, anzahl: 1, preis_cent: 12900 }] }, belege: [{ id: "t1", nummer: 1, datum: "2026-01-03", betrag: 129, zweck: "Vorstellung zur theoretischen Prüfung" }] });
    const a = mitTheorie(" Vorstellung zur theoretischen Prüfung"), b = mitTheorie("Testfahrt");
    gleich("Theorieprüfung im Paket: Zahlung zählt", "12900,0,87100", [a.bezahltCent, a.fremdCent, a.offenCent].join()); gleich("Theorieprüfung nicht im Paket: eigene Leistung", "0,12900,100000", [b.bezahltCent, b.fremdCent, b.offenCent].join()); }
  // 12c. Wiederholte Theorieprüfung: nur bis zum Preis im Paket und nur solange etwas offen ist, sonst eigene Leistung (nie falsches Guthaben)
  { const T = "Vorstellung zur theoretischen Prüfung", rechneT = (belege) => { const r = KR.kontoRechnen({ heute: HEUTE, jetztMin: 600, paket: { name: "P", verkauft_am: "2026-01-02", gesamt_cent: 100000, posten: [{ art: "sonstiges", bezeichnung: T, anzahl: 1, preis_cent: 12900 }] }, belege: belege.map(([betrag, zweck, storno_von], i) => ({ id: "t" + i, nummer: i + 1, datum: "2026-01-0" + (i + 3), betrag, zweck, storno_von })) }); return [r.bezahltCent, r.fremdCent, r.offenCent, r.status].join(); };
    gleich("Theorie: Paket ganz bezahlt, Wiederholung 25 €: kein Guthaben", "100000,2500,0,ausgeglichen", rechneT([[1000, "Paket"], [25, T]]));
    gleich("Theorie: Erstprüfung zählt, Wiederholung nicht", "100000,12900,0,ausgeglichen", rechneT([[871, "Paket"], [129, T], [129, T]]));
    gleich("Theorie: noch viel offen, trotzdem höchstens der Preis im Paket", "12900,12900,87100,offen", rechneT([[129, T], [129, T]]));
    gleich("Theorie: stornierte Zahlung hebt sich auf, die neue zählt", "12900,0,87100,offen", rechneT([[129, T], [-129, "Tippfehler", "t0"], [129, T]])); }
  // 13. Reihenfolge der Leistungen nach Datum, Eingabe wird nicht verändert
  const eingabe = [fs("2026-03-01", "10:00", "10:45"), fs("2026-02-01", "10:00", "10:45")];
  k = rechne({ termine: eingabe });
  gleich("Konto sortiert nach Datum", "2026-02-01", k.leistungen[0].datum); gleich("Konto ändert die Eingabe nicht", "2026-03-01", eingabe[0].datum);
}

// S1: Frage beim Löschen „Hat die Stunde stattgefunden?“ (gleiche Regel wie 20261225_s1_01_storniert.sql). Zeile der Datenbank und Termin der App.
{ const n = new Date(2026, 11, 25, 10, 30), f = (o) => KR.loeschFrage(o, n);
  gleich("S1 gestern gefahren (App)", "frage", f({ date: "2026-12-24", von: "10:00", sid: "a" }));
  gleich("S1 läuft gerade (Büro)", "frage", f({ datum: "2026-12-25", von: "10:30", bis: "12:00", schueler_id: "a", payload: {} }));
  gleich("S1 beginnt in einer Minute", "", f({ datum: "2026-12-25", von: "10:31", schueler_id: "a" }));
  gleich("S1 heute ohne gültige Uhrzeit: im Zweifel fragen", "frage", f({ datum: "2026-12-25", von: "", schueler_id: "a" }));
  gleich("S1 Theorie", "", f({ datum: "2026-12-24", art: "theorie", schueler_id: "a" }));
  gleich("S1 ohne Schüler", "", f({ datum: "2026-12-24", von: "10:00" }));
  gleich("S1 nur Name (online gebucht)", "frage", f({ datum: "2026-12-24", payload: { name: "x" } }));
  gleich("S1 künftig unterschrieben", "unterschrieben", f({ date: "2026-12-30", signed: true }));
  gleich("S1 Unterschrift ungültig", "unterschrieben", f({ datum: "2026-12-30", payload: { signaturUngueltig: { am: "x" } } }));
  gleich("S1 Ausfall", "", f({ date: "2026-12-20", sid: "a", status: "nicht erschienen" }));
  const sql = readFileSync(new URL("../supabase/migrations/20261225_s1_01_storniert.sql", import.meta.url), "utf8");
  gleich("S1 feste Gründe wie in der Datenbank", KR.STORNO_WEG_GRUENDE.join("|"), [...sql.match(/p_grund not in \(([^)]*)\)/)[1].matchAll(/'([^']*)'/g)].map((m) => m[1]).join("|")); }

console.log(fehler ? `Rechen-Test: ${fehler} von ${faelle} Fällen weichen ab.` : `Rechen-Test: alle ${faelle} Fälle gleich.`);
process.exit(fehler ? 1 : 0);
