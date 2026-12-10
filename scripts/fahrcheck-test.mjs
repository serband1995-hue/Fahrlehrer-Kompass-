// Fahrcheck-Topf (Werkstatt 10.12.2026): die Fälle aus Serbands Auftrag, nur Rechnung (KR.fcTopf).
// Aufruf: node scripts/fahrcheck-test.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const KR = createRequire(import.meta.url)(join(ROOT, "kompass-rechnen.js"));
let ok = 0, fehl = 0;
const gleich = (was, ist, soll) => { if (ist === soll) ok++; else { fehl++; console.log("✗", was, "ist", ist, "soll", soll); } };

const leer = () => ({ stunden: {}, sonder: { ueberland: [], autobahn: [], nacht: [] } });
const tag = (iso) => ({ d: iso.slice(8, 10) + "." + iso.slice(5, 7) + "." + iso.slice(2, 4), iso });
const paket = (n, name = "Paket") => [{ art: "paket", anzahl: n, name, am: "2026-12-10T10:00:00Z" }];
const rest = (konto, plan) => KR.fcTopf(konto, plan).uebrig;

// 1 Anlegen mit Paket: 40
let plan = leer(), konto = paket(40);
gleich("1 Anlegen", rest(konto, plan), 40);
// 2 Übungsfahrt 90 Min. (Plus): 40 → 38
plan.stunden[1] = tag("2026-12-10");
gleich("2 90 Min.", rest(konto, plan), 38);
// 3 45 Min.: → 37
plan.stunden[2] = Object.assign(tag("2026-12-10"), { min: 45 });
gleich("3 45 Min.", rest(konto, plan), 37);
// 4 Sonderfahrt: → 36
plan.sonder.ueberland[0] = tag("2026-12-11");
gleich("4 Sonderfahrt", rest(konto, plan), 36);
// 5 alle 12 Sonderfahrten = −12
{ const p = leer(); for (let i = 0; i < 5; i++) p.sonder.ueberland[i] = tag("2026-12-01"); for (let i = 0; i < 4; i++) p.sonder.autobahn[i] = tag("2026-12-02"); for (let i = 0; i < 3; i++) p.sonder.nacht[i] = tag("2026-12-03");
  gleich("5 12 Sonderfahrten", rest(paket(40), p), 28); }
// 6 Korrektur 90 → 45: +1
plan.stunden[1].min = 45;
gleich("6 90→45", rest(konto, plan), 37);
plan.stunden[1].min = undefined; // zurück auf 90
gleich("6b 45→90", rest(konto, plan), 36);
// 7 Löschen schreibt gut
delete plan.stunden[1];
gleich("7 Löschen", rest(konto, plan), 38);
// 8 Doppelspeichern: dieselben Daten zweimal gerechnet ändern nichts (gerechnet, nicht gebucht)
const z1 = rest(konto, plan), z2 = rest(konto, JSON.parse(JSON.stringify(plan)));
gleich("8 Doppelspeichern", z1 === z2 && z2 === 38, true);
// 9 Bestand 0: genau aufgebraucht → leer, nicht „wenig“
{ const p = leer(); for (let i = 1; i <= 5; i++) p.stunden[i] = tag("2026-12-0" + i); const t = KR.fcTopf(paket(10), p);
  gleich("9 Bestand 0", t.uebrig, 0); gleich("9 leer", t.leer, true); gleich("9 nicht wenig", t.wenig, false);
  p.stunden[6] = tag("2026-12-06"); gleich("9b drüber (nach Bestätigung)", KR.fcTopf(paket(10), p).uebrig, -2); }
// 10 manuelle Korrektur 28 → 30 (+2, mit Grund), Verlauf bleibt
{ const p = leer(); for (let i = 1; i <= 6; i++) p.stunden[i] = tag("2026-11-2" + i); // 12 verbraucht → 28
  const k = paket(40); gleich("10 vorher", rest(k, p), 28);
  k.push({ art: "korrektur", anzahl: 2, grund: "Test", am: "2026-12-10T11:00:00Z" }); gleich("10 Korrektur", rest(k, p), 30);
  k.push({ art: "korrektur", anzahl: -1, grund: "Test", am: "2026-12-10T11:01:00Z" }); gleich("10 Korrektur runter", rest(k, p), 29); }
// 11 weiteres Paket (Nachkauf) und Paketwechsel ohne Verlust der Historie
{ const k = paket(22, "Boost-Paket B"); k.push({ art: "nachkauf", anzahl: 10, name: "10 Fahrchecks", am: "2026-12-11" });
  const t = KR.fcTopf(k, leer()); gleich("11 Nachkauf", t.gesamt, 32); gleich("11 Name", t.name, "Boost-Paket B");
  k.push({ art: "paket", anzahl: 30, name: "Boost-Paket B197", am: "2026-12-12" });
  gleich("11b Wechsel ersetzt nur die Basis", KR.fcTopf(k, leer()).gesamt, 40); gleich("11b Verlauf bleibt", k.length, 3); }
// 12 Klassenwechsel ohne Nebenwirkung: Klasse steht nicht in der Rechnung
{ const s = { form: "B", plan: leer(), fcKonto: paket(22) }; s.plan.stunden[1] = tag("2026-12-10");
  const vor = rest(s.fcKonto, s.plan); s.form = "B197"; gleich("12 Klassenwechsel", rest(s.fcKonto, s.plan), vor); }
// 13b Parallel im Konto: zwei Geräte buchen je eine Korrektur, als Objekt zusammengeführt bleiben beide
{ const a = { p1: { art: "paket", anzahl: 40, am: "2026-12-10T09:00:00Z" }, k1: { art: "korrektur", anzahl: 1, am: "2026-12-10T10:00:00Z" } };
  const b = { p1: a.p1, k2: { art: "korrektur", anzahl: 2, am: "2026-12-10T10:00:01Z" } };
  gleich("13b Parallel Konto", KR.fcTopf(Object.assign({}, a, b), leer()).gesamt, 43);
  gleich("13c Reihenfolge nach am", KR.fcKontoListe({ z: { art: "paket", anzahl: 1, am: "2026-01-02" }, a: { art: "paket", anzahl: 2, am: "2026-01-03" } })[1].anzahl, 2); }
// 13 Parallel: zwei Geräte tragen je ein Kästchen ein; nach dem Zusammenführen zählt jedes Kästchen genau einmal
{ const a = leer(), b = leer(); a.stunden[1] = tag("2026-12-10"); b.stunden[1] = tag("2026-12-10"); b.stunden[2] = tag("2026-12-10");
  const zusammen = { stunden: Object.assign({}, a.stunden, b.stunden), sonder: a.sonder };
  gleich("13 Parallel", rest(paket(40), zusammen), 36); }
// Paketgröße aus dem Baukasten: Boost B = 10 + 12, B197 = 10 + 12 + 8, Testfahrt/Prüfungen zählen nicht
gleich("Boost B", KR.fcPaketGroesse([{ art: "grundbetrag", anzahl: 1 }, { art: "fahrstunde", anzahl: 10 }, { art: "sonderfahrt", anzahl: 5 }, { art: "sonderfahrt", anzahl: 4 }, { art: "sonderfahrt", anzahl: 3 }, { art: "pruefung_praxis", anzahl: 1 }]), 22);
gleich("B197", KR.fcPaketGroesse([{ art: "fahrstunde", anzahl: 10 }, { art: "sonderfahrt", anzahl: 12 }, { art: "sonstiges", anzahl: 1, bezeichnung: "Testfahrt B197" }, { art: "fahrstunde", anzahl: 8 }]), 30);
// Ohne Paket: nichts anzeigen; im Büro verkauftes Paket als Basis
gleich("ohne Paket", KR.fcTopf([], leer()).hatPaket, false);
gleich("Büro-Paket", KR.fcTopf([], leer(), 22).uebrig, 22);
gleich("Büro-Paket ohne Fahrchecks zählt nicht", KR.fcTopf([], leer(), 0).hatPaket, false);
gleich("Akte-Paket geht vor", KR.fcTopf(paket(30), leer(), 22).gesamt, 30);
// Wenig: ab 10 % Rest
{ const p = leer(); for (let i = 1; i <= 10; i++) p.stunden[i] = tag("2026-12-01"); gleich("wenig bei 2 von 22", KR.fcTopf(paket(22), p).wenig, true);
  delete p.stunden[10]; gleich("wenig bei 4 von 22 (20 %)", KR.fcTopf(paket(22), p).wenig, true);
  delete p.stunden[9]; gleich("nicht wenig bei 6 von 22", KR.fcTopf(paket(22), p).wenig, false); }
// „Kein Paket“ blendet aus; ein neues Paket behält Nachkäufe/Korrekturen (wie ein Paketwechsel)
{ const k = paket(22); k.push({ art: "nachkauf", anzahl: 5, am: "2026-12-11" }); k.push({ art: "ohne", am: "2026-12-12" }); gleich("ohne Paket danach", KR.fcTopf(k, leer()).hatPaket, false);
  k.push({ art: "paket", anzahl: 10, name: "Neu", am: "2026-12-13" }); gleich("neues Paket nach ohne behält Nachkauf", KR.fcTopf(k, leer()).gesamt, 15); }
// Kaputte Daten werfen nicht
gleich("kaputt", KR.fcTopf([null, 5, { art: "korrektur", anzahl: "x" }], { stunden: { 1: null, 2: {} }, sonder: { x: "y" } }).uebrig, 0);

console.log(fehl ? `✗ ${fehl} Fehler, ${ok} ok` : `✓ Fahrcheck-Topf: ${ok} Prüfungen ok`);
process.exit(fehl ? 1 : 0);
