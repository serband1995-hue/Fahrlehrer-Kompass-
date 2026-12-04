// W44 Fuhrpark: Rechenregeln (fuhrpark-kern.js) – Ampel, Fristen-Stand, „erledigt → nächste“, Suche, Filter, Zahl am Reiter, Rechte.
// Aufruf:  node scripts/fuhrpark-kern-test.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const K = createRequire(import.meta.url)(join(ROOT, "fuhrpark-kern.js"));
let fehler = 0, faelle = 0;
const ok = (name, bed) => { faelle++; if (!bed) { fehler++; console.log("FEHLER:", name); } };
const gl = (name, ist, soll) => { faelle++; if (JSON.stringify(ist) !== JSON.stringify(soll)) { fehler++; console.log("FEHLER:", name, "ist", JSON.stringify(ist), "soll", JSON.stringify(soll)); } };
const HEUTE = "2026-12-03";
const A = { id: "a", name: "Golf Schalter 1", typ: "Schalter", kennzeichen: "OF-KO 101", marke_modell: "VW Golf 8", status: "faehrt", fahrlehrer_ids: ["p"] };
const B = { id: "b", name: "Golf Automatik 2", typ: "automatik", getriebe: "automatik", status: "ausgefallen", fahrlehrer_ids: ["r"] };
const C = { id: "c", name: "Audi A1", typ: "schalt", status: "werkstatt", fahrlehrer_ids: [] };
const D = { id: "d", name: "Alter BMW", typ: "Automatik", status: "verkauft", fahrlehrer_ids: [] };
const E = { id: "e", name: "Transporter", typ: "transporter", fahrlehrer_ids: ["p", "r"] };
const AUTOS = [A, B, C, D, E];
const F = (o) => Object.assign({ id: "f" + Math.random(), fahrzeug_id: "a", art: "hu", titel: "HU", faellig_am: "2027-06-01", intervall_monate: 24, erinnern_tage: [30, 7], erledigt_am: null, geloescht_am: null }, o);
const Ei = (o) => Object.assign({ id: "e" + Math.random(), fahrzeug_id: "a", art: "notiz", datum: "2026-12-01", text: "x", geloescht_am: null }, o);

// Datum und Zahlen
gl("tageBis", [K.tageBis("2026-12-03", HEUTE), K.tageBis("2026-11-29", HEUTE), K.tageBis("2027-01-02", HEUTE)], [0, -4, 30]);
gl("plusMonate (Monatsende wie die Datenbank)", [K.plusMonate("2026-12-18", 24), K.plusMonate("2027-01-31", 1), K.plusMonate("2026-08-31", 6), K.plusMonate("2026-12-09", 6)], ["2028-12-18", "2027-02-28", "2027-02-28", "2027-06-09"]);
gl("zahlAus", [K.zahlAus("48.210"), K.zahlAus("48 210 km"), K.zahlAus("412,50 €"), K.zahlAus("1.234,5"), K.zahlAus("12.5"), K.zahlAus(""), isNaN(K.zahlAus("abc")), isNaN(K.zahlAus("-5"))], [48210, 48210, 412.5, 1234.5, 12.5, null, true, true]);
gl("Texte", [K.kmText(48210), K.geldText(412.5), K.datumDE("2026-12-03"), K.kmText(null)], ["48.210 km", "412,50 €", "03.12.2026", ""]);
// Getriebe aus uneinheitlicher Schreibweise
gl("Getriebe normalisiert", AUTOS.map(K.getriebe), ["schalter", "automatik", "schalter", "automatik", ""]);
// Fristen-Stand
const st = (o) => { const s = K.fristStand(F(o), HEUTE); return [s.stufe, s.wort, s.text]; };
gl("überfällig", st({ faellig_am: "2026-11-29" }), ["rot", "überfällig", "seit 4 Tagen"]);
gl("gestern", st({ faellig_am: "2026-12-02" }), ["rot", "überfällig", "seit 1 Tag"]);
gl("heute fällig = rot", st({ faellig_am: "2026-12-03" }), ["rot", "heute fällig", ""]);
gl("in 12 Tagen = bald", st({ faellig_am: "2026-12-15" }), ["gelb", "bald", "in 12 Tagen"]);
gl("genau 30 Tage = bald", st({ faellig_am: "2027-01-02" })[0], "gelb");
gl("31 Tage = in Ordnung", st({ faellig_am: "2027-01-03" }), ["gruen", "", "in 31 Tagen"]);
gl("früher erinnern (60 Tage) = bald", st({ faellig_am: "2027-01-20", erinnern_tage: [60] })[0], "gelb");
gl("kürzer erinnern ändert die 30 Tage nicht", st({ faellig_am: "2026-12-20", erinnern_tage: [7] })[0], "gelb");
gl("Monate und Jahre", [st({ faellig_am: "2027-04-01" })[2], st({ faellig_am: "2028-12-18" })[2], st({ faellig_am: "2029-12-18" })[2]], ["in 4 Monaten", "in 2 Jahren", "in 3 Jahren"]);
gl("erledigt", st({ erledigt_am: "2026-12-01", erledigt_von_name: "Büro" }), ["erledigt", "erledigt", "erledigt am 01.12.2026 von Büro"]);
gl("gelöscht zählt nicht", st({ geloescht_am: "x", faellig_am: "2020-01-01" })[0], "weg");
gl("Abstand in Worten", [K.intervallText({ intervall_monate: 24 }), K.intervallText({ intervall_monate: 12 }), K.intervallText({ intervall_monate: 6 }), K.intervallText({}), K.intervallText({ intervall_monate: 1 })], ["alle 2 Jahre", "jedes Jahr", "alle 6 Monate", "einmalig", "jeden Monat"]);
gl("erledigt → nächste: ab dem Erledigt-Datum; einmalig: keine", [K.folgeDatum(F({ intervall_monate: 24 }), "2026-12-18"), K.folgeDatum(F({ intervall_monate: null }), "2026-12-18")], ["2028-12-18", ""]);
// Listen
const FR = [F({ id: "1", faellig_am: "2026-12-15", titel: "UVV" }), F({ id: "2", faellig_am: "2026-11-29" }), F({ id: "3", faellig_am: "2026-01-01", erledigt_am: "2026-01-02" }), F({ id: "4", faellig_am: "2026-01-01", geloescht_am: "x" }), F({ id: "5", fahrzeug_id: "b", faellig_am: "2027-01-12", titel: "Inspektion" }), F({ id: "6", fahrzeug_id: "e", art: "fuehrerscheinkontrolle", titel: "", faellig_am: "2026-12-04" })];
gl("offene Fristen: nach Fälligkeit, ohne erledigte und gelöschte", K.offeneFristen(FR, "a").map((f) => f.id), ["2", "1"]);
gl("nächste Frist", K.naechsteFrist(FR, "a").id, "2");
gl("erledigte Fristen", K.erledigteFristen(FR, "a").map((f) => f.id), ["3"]);
gl("Name ohne Titel = Art", K.fristName(FR[5]), "Führerscheinkontrolle");
const EN = [Ei({ id: "m1", art: "mangel", mangel_status: "offen", text: "Wischerblatt schmiert", datum: "2026-12-01" }), Ei({ id: "m2", art: "mangel", mangel_status: "erledigt", text: "Lampe", datum: "2026-11-01" }), Ei({ id: "m3", art: "mangel", mangel_status: "in_arbeit", text: "Kratzer", datum: "2026-12-02", fahrzeug_id: "e" }),
  Ei({ id: "k1", art: "km", km: 48210, text: null, datum: "2026-12-01", erstellt_am: "2026-12-01T10:00" }), Ei({ id: "w1", art: "reparatur", text: "Bremsen vorn neu", datum: "2026-11-20", verfasser_name: "Anton" }), Ei({ id: "x", art: "mangel", mangel_status: "offen", geloescht_am: "x" })];
gl("Verlauf: neueste zuerst (gleicher Tag: zuletzt angelegt zuerst), ohne Papierkorb", K.verlauf(EN, "a").map((e) => e.id), ["k1", "m1", "w1", "m2"]);
gl("offene Mängel (offen und in Arbeit)", [K.offeneMaengel(EN, "a").map((e) => e.id), K.offeneMaengel(EN, "e").map((e) => e.id)], [["m1"], ["m3"]]);
gl("Titel eines Km-Eintrags", K.eintragTitel(EN[3]), "48.210 km");
// Ampel
const amp = (a, fr = FR, en = EN) => { const x = K.ampel(a, fr, en, HEUTE); return [x.stufe, x.wort]; };
gl("Ampel: Frist überfällig = rot", amp(A), ["rot", "Frist überfällig"]);
gl("Ampel: ausgefallen = rot (auch ohne Frist)", amp(B, [], []), ["rot", "ausgefallen"]);
gl("Ampel: Werkstatt = gelb", amp(C), ["gelb", "in der Werkstatt"]);
gl("Ampel: verkauft = grau, egal was sonst", amp(D, [F({ fahrzeug_id: "d", faellig_am: "2020-01-01" })]), ["grau", "verkauft"]);
gl("Ampel: Frist morgen und offener Mangel = rot? nein: bald + Mangel = gelb", amp(E), ["gelb", "Frist bald fällig"]);
gl("Ampel: nur offener Mangel = gelb", amp(A, [], EN), ["gelb", "offener Mangel"]);
gl("Ampel: nichts offen = grün", amp(A, [FR[2]], [EN[1]]), ["gruen", "alles in Ordnung"]);
gl("Ampel: Gründe vollständig (rot zuerst)", K.ampel(A, FR, EN, HEUTE).gruende, ["Frist überfällig", "Frist bald fällig", "offener Mangel"]);
gl("Ampel: mehrere überfällige zählen", K.ampel(A, [F({ faellig_am: "2026-01-01" }), F({ faellig_am: "2026-02-01" })], [], HEUTE).wort, "2 Fristen überfällig");
gl("Zusammenfassung", K.zusammenfassung(AUTOS, FR, EN, HEUTE), { zahlen: { rot: 2, gelb: 2, gruen: 0, grau: 1 }, text: "2 dringend · 2 bald fällig oder mit Mangel · 1 verkauft" });
gl("Reihenfolge: dringend zuerst, dann Name, verkauft zuletzt", K.sortiert(AUTOS, FR, EN, HEUTE).map((a) => a.id), ["b", "a", "c", "e", "d"]);
gl("Zahl am Reiter: alle / nur eigene Autos", [K.faelligZahl(FR, HEUTE), K.faelligZahl(FR, HEUTE, ["a"]), K.faelligZahl(FR, HEUTE, ["b"]), K.faelligZahl([], HEUTE)], [3, 2, 0, 0]);
// Suche
const su = (q) => { const m = K.suche(q, AUTOS, FR, EN); return m ? [...m.keys()] : null; };
gl("Suche leer = alles (null)", su("  "), null);
gl("Suche nach Name", su("golf"), ["a", "b"]);
gl("Suche nach Kennzeichen (Groß/Klein, Leerzeichen)", su("of-ko  101"), ["a"]);
gl("Suche nach Marke", su("vw"), ["a"]);
gl("Suche in Einträgen", su("bremsen"), ["a"]);
gl("Suche in Fristen", su("inspektion"), ["b"]);
gl("Suche: Umlaute egal", [su("fuhrerschein"), su("führerschein")], [["e"], ["e"]]);
gl("Suche: alle Wörter müssen passen", [su("golf bremsen"), su("golf inspektion"), su("audi bremsen")], [["a"], ["b"], []]);
gl("Suche: Treffer aus Einträgen werden genannt", K.suche("bremsen", AUTOS, FR, EN).get("a"), { auto: false, treffer: ["Reparatur: Bremsen vorn neu"] });
gl("Suche: gelöschte Einträge zählen nicht", su("lampe kaputt xyz"), []);
gl("Suche nach Stand", su("werkstatt"), ["c"]);
// Filter
const fi = (f) => K.filtern(AUTOS, f, FR, HEUTE).map((a) => a.id);
gl("Filter leer", fi({}), ["a", "b", "c", "d", "e"]);
gl("Filter Stand", fi({ status: ["ausgefallen", "werkstatt"] }), ["b", "c"]);
gl("Filter Stand: ohne Angabe gilt „im Einsatz“", fi({ status: ["faehrt"] }), ["a", "e"]);
gl("Filter Getriebe", [fi({ getriebe: ["automatik"] }), fi({ getriebe: ["ohne"] })], [["b", "d"], ["e"]]);
gl("Filter Fahrlehrer", [fi({ lehrer: ["p"] }), fi({ lehrer: ["ohne"] }), fi({ lehrer: ["r", "ohne"] })], [["a", "e"], ["c", "d"], ["b", "c", "d", "e"]]);
gl("Filter „Frist bald fällig“ (auch überfällig)", fi({ bald: true }), ["a", "e"]);
gl("Filter zusammen", fi({ lehrer: ["p"], bald: true, getriebe: ["schalter"] }), ["a"]);
gl("Zahl aktiver Filter", [K.filterAnzahl({}), K.filterAnzahl({ status: ["x"], bald: true, lehrer: [] })], [0, 2]);
// Rechte auf dem Bildschirm
const FL = { id: "p" }, BUERO = { id: "bu", buero: true }, CHEF = { id: "l", alles: true };
gl("mitmachen: Fahrlehrer nur am eigenen Auto, Büro überall", [K.darfMit(A, FL), K.darfMit(B, FL), K.darfMit(B, BUERO), K.darfMit(B, CHEF), K.darfMit(A, null)], [true, false, true, true, false]);
gl("Frist erledigen: am eigenen Auto jeder, die Führerscheinkontrolle nur mit vollem Recht", [K.darfFristErledigen({ art: "hu" }, A, FL), K.darfFristErledigen({ art: "hu" }, B, FL), K.darfFristErledigen({ art: "hu" }, B, BUERO), K.darfFristErledigen({ art: "fuehrerscheinkontrolle" }, B, BUERO), K.darfFristErledigen({ art: "fuehrerscheinkontrolle" }, B, CHEF)], [true, false, true, false, true]);
gl("Frist ändern: nur Eigenes oder mit vollem Recht (Folge-Frist ohne Verfasser: niemand außer Leitung/Büro mit Recht)", [K.darfFristAendern({ erstellt_von: "p" }, FL), K.darfFristAendern({ erstellt_von: "x" }, FL), K.darfFristAendern({ erstellt_von: null }, FL), K.darfFristAendern({ erstellt_von: null }, CHEF), K.darfFristAendern({ erstellt_von: "x" }, BUERO)], [true, false, false, true, false]);
gl("Eintrag ändern", [K.darfEintragAendern({ verfasser: "p" }, FL), K.darfEintragAendern({ verfasser: "r" }, FL), K.darfEintragAendern({ verfasser: "r" }, CHEF)], [true, false, true]);
gl("Frist-Arten: Führerscheinkontrolle nur mit vollem Recht", [K.fristArtenFuer(FL).includes("fuehrerscheinkontrolle"), K.fristArtenFuer(BUERO).includes("fuehrerscheinkontrolle"), K.fristArtenFuer(CHEF).includes("fuehrerscheinkontrolle"), K.fristArtenFuer(FL).length], [false, false, true, 7]);
// Nichts fest eingebaut: jede Art hat nur einen Vorschlag, HU und UVV tragen den Prüf-Hinweis
ok("HU: Vorschlag 24 Monate mit Hinweis „beim TÜV prüfen“", K.FRIST_ARTEN.hu.intervall === 24 && /TÜV prüfen/.test(K.FRIST_ARTEN.hu.hinweis));
ok("UVV: wählbar, mit Hinweis", K.FRIST_ARTEN.uvv.intervall === 12 && /prüfen/.test(K.FRIST_ARTEN.uvv.hinweis));
ok("Führerscheinkontrolle: nur Vermerk, keine Kopie", /Keine Kopie/.test(K.FRIST_ARTEN.fuehrerscheinkontrolle.hinweis));
console.log(fehler ? `❌ ${fehler} von ${faelle} Prüfungen fehlgeschlagen` : `✅ Fuhrpark-Kern: alle ${faelle} Prüfungen bestanden`);
process.exit(fehler ? 1 : 0);
