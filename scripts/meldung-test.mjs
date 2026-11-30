// W33 (P1.6): Englische Server-/Supabase-Texte werden zu einfachen deutschen Sätzen; deutsche Texte bleiben.
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const K = require("../kompass-meldung.js");
let fehler = 0, n = 0;
const leise = console.warn; console.warn = () => {};
function gleich(ist, soll, was) { n++; if (ist !== soll) { fehler++; leise(`FEHLER ${was}\n  ist:  ${ist}\n  soll: ${soll}`); } }
function enthaelt(ist, teil, was) { n++; if (!String(ist).includes(teil)) { fehler++; leise(`FEHLER ${was}\n  ist: ${ist}\n  soll enthalten: ${teil}`); } }
function keinEnglisch(ist, was) { n++; if (/[a-z]{3,} (to|of|the|is|key|value|row)\b|fetch|JWT|violates|duplicate|constraint|security/i.test(ist)) { fehler++; leise(`FEHLER ${was}: noch Englisch: ${ist}`); } }
const faelle = [
  [{ message: "JWT expired", code: "PGRST301" }, "Anmeldung abgelaufen"],
  [{ message: "new row violates row-level security policy for table \"schueler\"", code: "42501" }, "Berechtigung"],
  [new TypeError("Failed to fetch"), "Keine Verbindung"],
  [{ message: "TypeError: Load failed" }, "Keine Verbindung"],
  [{ message: "duplicate key value violates unique constraint \"zahlungsbelege_ein_storno\"", code: "23505" }, "gibt es schon"],
  [{ message: "insert or update on table \"x\" violates foreign key constraint \"x_fkey\"", code: "23503" }, "zusammen"],
  [{ message: "null value in column \"name\" of relation \"schueler\" violates not-null constraint", code: "23502" }, "Pflichtangabe"],
  [{ message: "invalid input syntax for type date: \"31.02\"", code: "22007" }, "Format"],
  [{ message: "canceling statement due to statement timeout", code: "57014" }, "zu lange"],
  [{ message: "Could not find the function public.x(p) in the schema cache", code: "PGRST202" }, "noch nicht bereit"],
  [{ message: "relation \"public.x\" does not exist", code: "42P01" }, "noch nicht bereit"],
  [{ message: "Invalid login credentials", status: 400 }, "Passwort stimmt nicht"],
  [{ message: "Password should be at least 8 characters." }, "mindestens 8 Zeichen"],
  [{ message: "Edge Function returned a non-2xx status code", name: "FunctionsHttpError" }, "Server-Dienst"],
  [{ message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" }, "nicht gefunden"],
  [{ message: "", code: "503" }, "Server hat gerade ein Problem"],
  [{ message: "Something unexpected happened" }, "nicht geklappt"],
  [null, "nicht geklappt"],
];
for (const [f, teil] of faelle) { const t = K.text(f); enthaelt(t, teil, "text " + JSON.stringify(f && (f.message || f.code))); keinEnglisch(t, "text"); }
// Deutsche Texte (eigene Server-Meldungen) bleiben unverändert
for (const d of ["Zahlung ausstehend – erst „Bezahlt“ eintragen.", "Dieses Zeitfenster ist gerade schon vergeben worden.", "Nur das Büro darf Theorie bestanden eintragen"]) {
  gleich(K.text({ message: d, code: "P0001" }), d, "deutsch bleibt: " + d);
  gleich(K.inText("Nicht gespeichert: " + d), "Nicht gespeichert: " + d, "inText deutsch bleibt");
}
// Anzeigetexte: deutscher Anfang bleibt, englischer Teil wird ersetzt
gleich(K.inText("Fehler: Failed to fetch"), "Fehler: Keine Verbindung zum Server. Bitte das Internet prüfen und gleich nochmal versuchen.", "inText Fehler:");
enthaelt(K.inText("Nicht gespeichert: duplicate key value violates unique constraint \"x\""), "Nicht gespeichert: Diesen Eintrag gibt es schon", "inText Nicht gespeichert");
gleich(K.inText("Liste nicht geladen (JWT expired). Nochmal"), "Liste nicht geladen (Anmeldung abgelaufen. Bitte einmal ab- und wieder anmelden (mit Internet)). Nochmal", "inText Klammer");
gleich(K.inText("Max Muster: Zahlung ausstehend vermerkt"), "Max Muster: Zahlung ausstehend vermerkt", "inText normale Meldung bleibt");
gleich(K.inText("3 Termine übertragen ✓"), "3 Termine übertragen ✓", "inText Erfolg bleibt");
gleich(K.inText("Rechnung 503 gespeichert"), "Rechnung 503 gespeichert", "Zahl im Text ist kein Fehlercode");
keinEnglisch(K.inText("Abmelden auf allen Geräten fehlgeschlagen: Auth session missing!"), "inText Auth");
gleich(K.inText(""), "", "leer");
// Prüf-Team W33: deutsche Server-Meldung mit Fehlercode bleibt; Namen in Erfolgsmeldungen lösen nichts aus
gleich(K.text({ message: "Ein Beleg kann nicht geändert oder gelöscht werden. Bitte stornieren (Gegenbeleg).", code: "42501" }), "Ein Beleg kann nicht geändert oder gelöscht werden. Bitte stornieren (Gegenbeleg).", "deutsch mit 42501 bleibt");
gleich(K.text({ message: "Dieser Termin ist schon belegt", code: "23505" }), "Dieser Termin ist schon belegt", "deutsch mit 23505 bleibt");
enthaelt(K.text({ message: "", code: "42501" }), "Berechtigung", "nur Code ohne Text");
gleich(K.inText("Mail an max@timeout.de gesendet"), "Mail an max@timeout.de gesendet", "Erfolg mit Wert bleibt");
gleich(K.inText("Gespeichert: gilt ab Timeout"), "Gespeichert: gilt ab Timeout", "Erfolg mit Doppelpunkt bleibt");
gleich(K.inText("Failed to fetch"), "Keine Verbindung zum Server. Bitte das Internet prüfen und gleich nochmal versuchen.", "ganz englisch wird übersetzt");
gleich(K.inText("Lisa Not Allowed gespeichert"), "Lisa Not Allowed gespeichert", "Name mit Muster bleibt");
gleich(K.inText("Der Schüler Relation Müller wurde gespeichert"), "Der Schüler Relation Müller wurde gespeichert", "Name mit englischem Wort bleibt");
gleich(K.inText("Nicht gespeichert: Ein Beleg kann nicht geändert werden."), "Nicht gespeichert: Ein Beleg kann nicht geändert werden.", "deutscher Grund nach Präfix bleibt");
gleich(K.inText("Fehler (TypeError): Failed to fetch"), "Fehler: Keine Verbindung zum Server. Bitte das Internet prüfen und gleich nochmal versuchen.", "Klassenname in Klammern weg");
gleich(K.inText("Fehler: Error: JWT expired"), "Fehler: Anmeldung abgelaufen. Bitte einmal ab- und wieder anmelden (mit Internet).", "Error: davor weg");
gleich(K.inText("Fehler (AbortError): abgebrochen"), "Fehler: abgebrochen", "Klassenname auch ohne englischen Text weg");
// W36: Erfolgssätze mit erstellt/entfernt/storniert/zugeordnet bleiben, auch wenn ein Name ein Muster trifft
gleich(K.inText("Beleg Nr. Timeout erstellt ✓"), "Beleg Nr. Timeout erstellt ✓", "erstellt bleibt");
gleich(K.inText("„Not Found“ entfernt"), "„Not Found“ entfernt", "entfernt bleibt");
gleich(K.inText("Paket „Timeout“ storniert"), "Paket „Timeout“ storniert", "storniert bleibt");
gleich(K.inText("Paket „Not Found“ zugeordnet"), "Paket „Not Found“ zugeordnet", "zugeordnet bleibt");
gleich(K.inText("Fehler: Failed to fetch"), "Fehler: Keine Verbindung zum Server. Bitte das Internet prüfen und gleich nochmal versuchen.", "echter Fehler weiter übersetzt");
// Original landet in der Konsole
let konsole = 0; console.warn = () => { konsole++; }; K.text({ message: "JWT expired" }); console.warn = () => {};
n++; if (konsole !== 1) { fehler++; leise("FEHLER: Original nicht in der Konsole"); }
console.warn = leise;
console.log(fehler ? `meldung-test: ${fehler} von ${n} Prüfungen FEHLGESCHLAGEN` : `meldung-test: alle ${n} Prüfungen grün`);
process.exit(fehler ? 1 : 0);
