# Plan: Pakete und übrige Fahrchecks in der Schülerakte (Werkstatt 10.12.2026)

Stand: **gebaut (v181)**. Serband hat im Chat (10.12.) entschieden: Quelle sind die vorhandenen Kästchen im Ausbildungsplan, kein Kalender, kein Büro-Haken, keine neue Tabelle (OMNIA `e-2026-12-10-fahrchecks` beantwortet).

## Umsetzung (10.12.)
- Ausbildungsplan › Fahrstunden: statt 30 leerer Kästchen nur die eingetragenen und ein **Plus** (heutiges Datum, 2 Fahrchecks). Neben dem Kalender **„45“** (`min: 45`, 1 Fahrcheck). Kalender, FC bleiben. Antippen entfernt mit Rückgängig. Doppeltipp-Schutz.
- Sonderfahrt-Kästchen zählen je 1.
- `KR.fcTopf(konto, plan, basisBuero)`: Paket (letztes gewähltes) + weitere Pakete + Korrekturen − Kästchen. Ab 20 % Rest bernstein, bei 0 rot, darunter nur mit Bestätigung.
- `fcKonto` in der Akte (jsonb `ausbildung`) als Objekt mit eigener Kennung je Eintrag: zwei Geräte gleichzeitig verlieren nichts (Drei-Wege-Abgleich Feld für Feld).
- Akte: Zeile „Paket · Übrige Fahrchecks: N“ unter dem Namen und im Plan; Antippen = Stand, weiteres Paket, Korrektur mit Grund, Verlauf. Klasse als „Klasse B · Ändern“.
- Formular Anlegen/Bearbeiten: Paket (Vorlagen der Fahrschule oder eigenes) + Zahl der Fahrchecks.
- Büro-Akte: dieselbe Zahl, nur lesen.
- Tests: `scripts/fahrcheck-test.mjs` (Rechnung), `scripts/fahrcheck-ui-test.mjs` (Bedienung 360/412/768/1280 px), beide in der GitHub-Prüfung.

---
Ursprünglicher Plan (überholt, zur Nachvollziehbarkeit):
Vorschau (Musterdaten): https://claude.ai/artifact/1G9k3SStMvGYH6b5DJvLcK

## Was es schon gibt (✅ im Code und in der Datenbank geprüft)
- `fahrschule_pakete` (Vorlagen mit Posten) und `schueler_pakete` (verkaufte feste Kopie, ein aktives je Schüler, nie löschen, nur stornieren). Verkauf nur Büro/Leitung/Super-Admin (Migration `20261124_paket_01_baukasten.sql`).
- Live (10.12.): Boost hat die Vorlagen „Turboboost“, „Boost-Paket B“, „Boost-Paket B197“, „Einzelabrechnung (ohne Paket)“, **alle ohne Posten**. Noch kein Paket verkauft, kein Schüler mit `paket_id`.
- App: `paketCard` (index.html) zeigt je Posten „x von y“. Gezählt wird **abgeleitet aus den Terminen** (`KR.paketQuelleAusTerminen`, `kompass-rechnen.js`), je volle 45 Min. ein Fahrcheck (W17), **nur mit Büro-Haken** (🗣 24.11.).
- 🗣 24.11.: 1 Sonderfahrt = 1 Fahrcheck = 45 Min.; Paketwechsel: alles ab Beginn zählt.
- Fahrlehrer sieht per Zugriffsregel nur eigene Termine → in der App ist die Zählung heute bei Schülern mit mehreren Fahrlehrern unvollständig.

## Kernentscheidung Bauweise (Claude, kein Serband-Thema)
Serbands Auftrag sagt „Buchung je Fahrt mit eindeutiger Referenz“. Besser und sicherer: **nicht buchen, sondern rechnen.**
Übrig = Paket-Fahrchecks + weitere Pakete + Korrekturen − Fahrchecks aus allen gültigen Terminen des Schülers.
- Die Termin-ID ist die eindeutige Referenz. Ändern, Löschen, Absagen, Doppelspeichern, zwei Geräte gleichzeitig: die Zahl stimmt von selbst, ein doppelter Abzug ist unmöglich.
- Funktioniert offline (Termine liegen zuerst im Gerät) und für jeden Eintragsweg (Kalender, Mehrfach-Termine, Online-Buchung, Büro). Keine zweite Fahrstundenverwaltung.
- Gespeichert werden nur Ereignisse, die keine Termine sind: Paket (gibt es), **weiteres Paket** und **Korrektur** (neu, mit Grund, Wer, Wann; nur anhängen, nie ändern).

## Ablauf (nach Freigabe)
1. `kompass-rechnen.js`: `KR.fahrcheckTopf(paket, extras, termine, opt)` → {gesamt, verbraucht, geplant, uebrig, wenig}. Ein Topf = Summe der Posten `fahrstunde` + `sonderfahrt` (+ weitere nach Antwort). Gleich in App und Büro.
2. Migration (Datei + Rückweg, einspielen erst nach „Einspielen“):
   - Tabelle `schueler_fahrcheck_buchungen` (art: `nachkauf` | `korrektur`, anzahl ±, grund, paket_name, erstellt_am/von vom Server). Nur insert, kein update/delete.
   - Funktion `fahrcheck_termine(schueler)` (security definer): nur art/datum/von/bis/status der Termine eines Schülers, den der Aufrufer sehen darf → richtige Zahl auch für Fahrlehrer.
   - Je nach Antwort: Fahrlehrer darf für eigene Schüler Paket wählen (über Funktion, nicht offene Schreibregel).
   - Posten-Art `pruefung_theorie` (Theorie-Vorstellung steht in beiden Paketen, fehlt in der Liste); B197-Testfahrt als `sonstiges`.
   - Negativ nur mit bewusster Bestätigung: der Termin wird nie gesperrt (Büro, Online-Buchung), die App fragt bei 0 einmal nach; „mehr gefahren als gekauft“ wird angezeigt.
3. App (index.html): dezente Zeile unter dem Namen statt großer Karte; „Klasse B · Ändern“ statt der Klassen-Pills; Paketwahl in Anlegen/Bearbeiten; kleiner Knopf „45 Min.“; Korrigieren mit Grund; Verlauf eingeklappt. Ohne Migration: Zeile bleibt weg, nichts bricht.
4. Büro: gleiche Zahl in der Akte, Korrektur und weiteres Paket.
5. Vorlagen „Boost-Paket B“ und „B197“ befüllt das Büro im vorhandenen Baukasten (Zahlen aus Serbands Screenshots). Turboboost und #2 bleiben leer, nichts erfinden.

## Tests
- `scripts/fahrcheck-test.mjs`: die 14 Fälle aus dem Auftrag (u. a. 40→38→37→36, 12 Sonder = −12, 90→45 = +1, Löschen gutschreiben, Doppelspeichern einmal, Bestand 0, Korrektur 28→30, weiteres Paket, Klassenwechsel ohne Wirkung, zwei Geräte gleichzeitig).
- `rollen-test.mjs` erweitern (Fahrlehrer, Leitung, Büro sehen dieselbe Zahl), `handy-test.mjs` 360/412 px, Tablet, Desktop.
- Prüf-Team Stufe A (Schülerdaten, Rechte) + Fable-Richter.

## Offene Fragen an Serband (OMNIA)
(a) ein Topf ✅ 🗣. (b) Testfahrt B197 zählt? Vorschlag nein. (c) Abzug sofort beim Eintragen (Vorschlag) oder erst mit Büro-Haken (Regel 24.11.). (d) Wer wählt Paket und korrigiert: Fahrlehrer für eigene Schüler + Büro + Leitung (Vorschlag).
