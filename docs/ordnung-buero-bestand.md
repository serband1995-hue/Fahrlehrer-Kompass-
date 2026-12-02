# W41 – Ordnung Büro: Bestand, Befund, Vorschlag

Stand: main 484a0c1 (v172), 02.12.2026. **Nur Analyse.** In der App ist nichts geändert.
Bilder: `kontrolle-bilder/ordnung-buero/`. Attrappen: `entwuerfe/ordnung-buero/`. Messwerte: `docs/ordnung-buero/messwerte-buero.json` und `css-zahlen.json`.
So entstanden die Zahlen: `docs/ordnung-buero/aufnahme-buero.mjs` (Büro-Vorführung, 26 Ansichten × 3 Größen, dazu Variante mit 10 Fahrlehrern und 8 Autos), `aufnahme-app.mjs` (App-Filterstellen, Attrappe wie in `w34-app-test.mjs`), `css-zaehlen.py`.
Alle Daten sind erfunden.

Gemessen wurde im Browser mit `getComputedStyle`. Als „Kasten“ zählt alles mit Rahmen, Schatten oder eigenem Hintergrund, mit Radius ab 6 px und mindestens 120 × 36 px. Knöpfe, Felder und Tabellenzellen zählen nicht als Kasten.
„Kopf“ heißt: die Höhe in px vom Anfang der Ansicht bis zur ersten Tabelle, zum Kalender oder zur Liste. So viel muss man scrollen, bevor man Inhalt sieht.

## 1. Bestand je Ansicht (Desktop 1440 px, Vorführ-Daten)

| Ansicht | Kästen | Kasten-Stile | Schriftgrößen | Gewichte | Knopf-Stile / Knöpfe | Abstände zwischen Kästen (px) | Raster | Kopf bis Inhalt (px) Desktop / Handy |
|---|---|---|---|---|---|---|---|---|
| Heute | 9 | 4 | 7 | 3 | 5 / 23 | 8, 22 | ja | 83 / – |
| Kalender Tag | 1 | 1 | 6 | 3 | 10 / 45 | – | ja | **524 / 1283** |
| Kalender Tag (10 FL, 8 Autos) | 1 | 1 | 6 | 3 | 10 / 54 | – | ja | **619 / 1521** |
| Kalender Woche | 1 | 1 | 6 | 3 | 10 / 53 | – | ja | 534 / 1199 |
| Kalender Monat (10/8) | 1 | 1 | 6 | 3 | 9 / 73 | – | ja | 581 / 1438 |
| Kalender Jahr | 13 | 2 | 6 | 4 | 10 / 394 | 16 | ja | 486 / – |
| Urlaub / Schichtplan / Wer hat Platz | 1–4 | 1–2 | 3–6 | 3–4 | 3 / 4–17 | – | teils | – |
| Schüler | 1 | 1 | 3 | 3 | 5 / 73 | – | nein | 289 / 441 |
| Prüfungen | 6 | **3** | **7** | 4 | **11** / 33 | 22 | ja | 233 / 534 |
| Fristen | 6 | 2 | 4 | 3 | 4 / 46 | 22 | ja | 560 / 1136 |
| Zahlungen (Preise, Pakete, Belege, Verkäufe) | 1–6 | 1–2 | 3–6 | 3 | 3–6 / 5–13 | 22 | teils | – |
| Fahrcheck | 5 | 2 | 5 | 3 | 4 / 10 | 22 | ja | 370 / 763 |
| Statistik | 8 | 1 | 5 | 3 | 2 / 5 | – | ja | **712** / 1174 |
| Durchfallgründe / Verschiebungen | 1–4 | 1–2 | 4–6 | 3 | 2–3 / 3–4 | – | teils | 164–589 |
| Fahrlehrer & Büro | 3 | 1 | 4 | 3 | 4 / 37 | 22 | nein | 83 / – |
| Fahrzeuge (8 Autos) | 1 | 1 | 5 | 3 | 2 / 33 | – | nein | 83 / – |
| Strecken | 7 | 2 | 6 | **5** | 6 / 28 | 8 | ja | – |
| Neuigkeiten, Einstellungen, Backups | 1–2 | 1–2 | 3–4 | 2–3 | 0–1 | – | nein | – |

Zur Lesart:
- Die einzelnen Ansichten sind nicht wild, meist 1–3 Kasten-Stile. Das Unruhige entsteht **zwischen** den Ansichten und in den Kopfbereichen.
- Es gibt zwei fast gleiche Karten: `.karte` mit Innenabstand 26/28 px und `.kachel` mit 24/26 px. Abstände zwischen Kästen sind 8, 16 oder 22 px.
- Prüfungen ist am uneinheitlichsten: 11 Knopf-Stile auf einer Seite (Höhe 34/36/44 px, Radius 10 px/50 %/999 px).

### CSS-Zahlen (grob per Skript, ein Maß für „kreuz und quer“)

| Datei | border-radius | box-shadow | font-size | font-weight | padding | margin | gap | Farben (hex/rgb, ohne Variablen) |
|---|---|---|---|---|---|---|---|---|
| buero.css | 21 | 14 | **35** | 7 | **87** | 68 | 36 | **110** |
| buero*.js (CSS im Code) | 8 | 2 | 24 | 6 | 42 | 38 | 18 | 41 |
| index.html (App, zum Vergleich) | 39 | 88 | 46 | 8 | 219 | 141 | 27 | 445 |

Das Büro hat schon Variablen (`--r` 14, `--r-klein` 10, `--schatten`, 526 Aufrufe von `var(--…)`). Es fehlen aber **Variablen für Abstände und Schriftgrößen**. Deshalb gibt es 35 Schriftgrößen und 87 Innenabstände. Mit Regeln wären es etwa 5 und 6.

## 2. Alle Filter (Büro und App)

| # | Wo | Wofür | Bauteil | Einträge (Vorführung → 10 FL/8 Autos) | Zeilen bei 1440 / 1180 / 412 px | CSS-Baustein |
|---|---|---|---|---|---|---|
| B1 | Büro Kalender Tag/Monat/Jahr | Fahrlehrer | **Haken-Chips, alle sichtbar** | 5 → 10 | 2→3 / 2→3 / 4→**7** | `.chips.k-lehrer-chips` + `.chip` |
| B2 | Büro Kalender Woche | Fahrlehrer | **Auswahlliste** (nur einer) | 5 → 10 | 1 | `.filterzeile` + `select.suche` |
| B3 | Büro Kalender alle | Auto | Haken-Chips | 4 → 8 | 2→3 / 2→3 / 5→**7** | `.chips.k-auto-chips` |
| B4 | Büro Kalender alle | Terminart | Aufklappbereich mit 13 Chips | 13 | 3 / 4 / **9** | `details.k-art-filter` |
| B5 | Büro Kalender alle | Zeit, Datum, Schülersuche | Knopfreihe + Datumsfeld + Suche | – | 1 / 1 / 3 | `.filterzeile` |
| B6 | Büro Schüler | Klasse, Notiz, Fahrlehrer, Suche | 3 Auswahllisten + Suche, darunter der Knopf „+ Schüler“ | 11/4/6 | 3 Zeilen (Suche abgeschnitten) | `.karte-kopf .knopfreihe` |
| B7 | Büro Schüler | Aktiv/Warteliste/Archiv | Reiter | 4 | 1 / 1 / 2 | `.tabs` |
| B8 | Büro Prüfungen | Ansicht | Reiter + Sortierliste | 5 | 1 / 1 / 3 | `.tabs`, `.filterzeile` |
| B9 | Büro Fristen | Ansicht | Reiter, 7 Stück | 7 | **2** / 2 / 4 | `.tabs` |
| B10 | Büro Fahrcheck | Fahrlehrer, Zeitraum, Status, Suche | 3 Auswahllisten + Suche | 5/14/4 | **2** / 2 / 4 | `.filterzeile` + `select.suche` |
| B11 | Büro Fahrcheck „Alle Stunden“ | Fahrlehrer, Art, Typ, Status | 4 Auswahllisten + Suche | – | ❓ nicht fotografiert | `.filterzeile` |
| B12 | Büro Statistik | Zeitraum, Klasse, Fahrlehrer | 3 Auswahllisten, verschieden breit (174/224/203 px) | 3/11/5 | 1 / 2 / 4 | `.filterzeile` (ohne Karte) |
| B13 | Büro Durchfallgründe | Zeitraum, Fahrlehrer | 2 Auswahllisten mit Beschriftung | – | 1 | `.aw-filter` (eigener Stil) |
| B14 | Büro Belege | Zeitraum/Art | Filterzeile | 2 | 1 | `.filterzeile` |
| B15 | Büro Fahrlehrer & Büro, Fahrzeuge | – | **kein Filter, keine Suche** | 10 / 8 Zeilen | – | – |
| A1 | App Kalender | Art (Alle/Fahrstunden/Prüfungen/Theorie) | Chip-Reihe | 4 | 1 | `.cal-fchip` |
| A2 | App Kalender | Fahrzeug, Fahrlehrer (Kollegen) | Knopf → **Blatt von unten**, ein Knopf je Zeile, Einfachwahl | 8 / 10 | ein langer Stapel (Bild) | `.fblatt` + `.es-act` |
| A3 | App Schüler (**Vorbild, gefällt Serband**) | Klasse, Farbtyp, ohne Telefon | Knopf mit Punkt → Blatt mit Überschriften, **Mehrfachwahl**, Zähler „x von y“ | 11 / 3 | – | `.fblatt` + `.es-act`, Punkt `#homeFilterBtn` |
| A4 | App Leitung (Gesamtansicht) | Fahrlehrer | Schublade am Rand (`fs-filter-drawer`) | – | ❓ ohne Datenbank nicht zu öffnen, nicht fotografiert | `.fs-filter-*` |
| A5 | App Leitung, Kalender gesamt | Fahrlehrer, Fahrzeug | 2 Auswahllisten (Inline-Stil) | – | ❓ nicht fotografiert | Inline-Stil |
| A6 | App Prüfungen | Ansicht | Reiter-Knöpfe 2×2 | 4 | – | eigene Knöpfe |
| A7 | App Strecken | – | kein Filter (Liste leer in der Attrappe) | – | – | – |

**Dasselbe Ziel, verschiedenes Aussehen:**
- **Fahrlehrer wählen gibt es in 7 Formen:** Haken-Chips (B1), Einfach-Auswahlliste (B2, B6, B10, B12), beschriftete Liste (B13), Blatt mit einem Knopf je Zeile (A2), Schublade (A4), Inline-Liste (A5).
- **Auto wählen gibt es in 3 Formen:** Chips (B3), Blatt (A2), Liste (A5).
- **Ansicht umschalten gibt es in 3 Formen:** Reiter-Pillen `.tabs` (Büro), Kalender-Ansichten als Pillen, und in der App ein Ansichts-Knopf mit Pfeil (`cal-viewbtn`) bzw. 2×2-Knöpfe.
- Die Auswahllisten sind 174–305 px breit, je nach Seite verschieden.

## 3. Befund: die schlimmsten Stellen

| # | Stelle | Was stört | Bild |
|---|---|---|---|
| 1 | **Büro Kalender, Kopf** | 6 Bedienzeilen in 4 Stilen (Reiter, Knopfreihe, Datum, Suche, Fahrlehrer-Chips, Auto-Chips, Terminarten). Vor dem ersten Termin liegen **524 px**, mit 10 Fahrlehrern und 8 Autos **619 px**. Bei 1440×900 sieht man kaum eine Stunde Kalender. | `kalender-tag-10fl-8autos-desktop.png` |
| 2 | Büro Kalender, Fahrlehrer- und Auto-Chips | Alles ist schwarz und angehakt, „alle“ sieht aus wie „alle einzeln gewählt“. Der Zustand ist nicht ablesbar. Bei 10/8 bricht es auf 3+3 Zeilen um, am iPad auf 3+3, am Handy auf **7+7 Zeilen** | `kalender-tag-10fl-8autos-ipad.png`, `-handy.png` |
| 3 | Büro Kalender, Terminarten | Der aufgeklappte Bereich hat 13 Chips in 3 Zeilen (am Handy 9) plus einen Hilfetext. Die Chips sehen anders aus als die Chips darüber (weiß statt schwarz). | wie 1 |
| 4 | Büro Kalender Woche vs. Tag | Fahrlehrer ist in der Woche eine **Auswahlliste**, im Tag **Chips**. Für dieselbe Sache gibt es zwei Bauteile. | `kalender-woche-desktop.png` |
| 5 | **Büro Kalender am Handy** | **1283 px** (bei 10/8 **1521 px**) Bedienung vor dem Kalender. Das sind fast zwei volle Bildschirme. | `kalender-tag-handy.png` |
| 6 | Büro Fahrcheck, Filterzeile | Suche, 2 Listen, dann bricht die 3. Liste allein auf Zeile 2 um. Die Breiten sind ungleich. Drei Kacheln oben plus eine Karte darunter ergibt 2 getrennte Blöcke. | `fahrcheck-10fl-8autos-desktop.png` |
| 7 | Büro Schüler, Kopf | 3 Listen, dann die Suche auf eigener Zeile und **abgeschnitten** („Bewerber-/Ku“), dann „+ Schüler anlegen“ auf einer dritten Zeile. Hier liegt das echte Kreuz-und-quer. | `schueler-desktop.png` |
| 8 | Büro Statistik | Die Filter stehen ohne Karte frei über den Kacheln. Danach kommen 4 Kacheln und eine einzelne **5. Kachel allein in der zweiten Reihe**. 712 px bis zum ersten Diagramm. | `statistik-desktop.png` |
| 9 | Büro Fristen | 6 Kacheln (4 + 2 allein), dann 7 Reiter in 2 Zeilen, dann eine Suche auf eigener Zeile. 560 px bis zur Tabelle. | `fristen-desktop.png` |
| 10 | Büro Fahrlehrer & Büro | **5 Knöpfe untereinander je Zeile** (Akte, Einladung, Passwort, Bearbeiten, Löschen). Jede Zeile ist ~230 px hoch, bei 10 Fahrlehrern sind das über 2000 px. Es gibt keine Suche. | `team-desktop.png` |
| 11 | Büro Fahrzeuge | Der Autoname steht doppelt (Spalte „Fahrzeug“ und noch einmal über dem Buchungslink). Je Zeile gibt es 4 Knöpfe in 2 Gruppen. Bei 8 Autos ist die Seite 1350 px lang. | `fahrzeuge-10fl-8autos-desktop.png` |
| 12 | Büro Prüfungen | 11 Knopf-Stile auf einer Seite. Die Werkzeugkarte (Reiter + 3 Knöpfe + Legende) ist eine eigene Karte zwischen den Kacheln und der Tabelle. Der Hinweis „Zeile ziehen …“ steht frei zwischen zwei Karten. | `pruefungen-desktop.png` |
| 13 | Büro Heute | „Löschen“ steht mitten in der Zeile, zwischen „Bearbeiten“ und „Erledigt“. Das ist ein Fehlklick-Risiko, und 3 gleich starke Knöpfe je Aufgabe sind zu laut. | `heute-desktop.png` |
| 14 | App Kalender-Filter | Ein Knopf je Zeile über die ganze Breite: 8 Autos + 10 Fahrlehrer ergeben eine sehr lange Liste und nur Einfachwahl. Der Schülerfilter daneben ist dichter und erlaubt Mehrfachwahl. | `app-kalender-filter-offen-handy.png` vs. `app-schueler-filter-offen-handy.png` |

### Was sich zusammenlegen lässt

- **Kennzahl-Kacheln → ein Kennzahlen-Streifen.** Betrifft Fahrcheck (3), Prüfungen (3), Fristen (6), Statistik (5).
  - Heute: einzelne Kacheln mit großem Innenabstand, bei 5 oder 6 Stück eine verwaiste Kachel allein in der zweiten Reihe.
  - Nachher: eine Karte mit Feldern nebeneinander, die durch feine Linien getrennt sind. Spart je Seite etwa 150–200 px, und es bleibt nie eine Kachel allein stehen. Bild: `vergleich-fahrcheck-desktop.png`.
- **Kalender: 6 Bedienzeilen → 2.** Zeile 1: Ansicht (Segment), ← Heute →, Datum, Titel. Zeile 2: Suche + Filterleiste (Fahrlehrer ▾, Auto ▾, Terminart ▾, Zurücksetzen). Der Hinweis „In eine freie Stelle klicken …“ wird ein Tooltip oder einmalig gezeigt.
- **Prüfungen: Werkzeugkarte + freier Hinweis + Tabelle → eine Karte.** Kopf: Reiter + Knöpfe. Die Legende geht in die Tabellen-Überschrift.
- **Fristen: Reiter + Suche → eine Filterleiste.** Die 7 Reiter werden ein Segment für die 3 häufigsten plus „Mehr ▾“, oder eine Auswahl „Ansicht ▾“.
- **Statistik:** Die Filter wandern in den Seitenkopf (rechts neben „Monatsbericht“) oder in eine Filterleiste über dem Kennzahlen-Streifen.
- **Fahrlehrer & Büro:** Je Zeile ein Hauptknopf („Akte & Klassen“) und „⋯“ für den Rest. Löschen steht im Menü, getrennt und rot. Bild: `vergleich-team-desktop.png`.
- **Fahrzeuge:** Den doppelten Namen streichen. „Link kopieren · QR · Bearbeiten“ kommen in „⋯“, damit die Zeile einzeilig wird.

## 4. Vorschlag (noch nicht bauen)

### 4.1 Ein gemeinsamer Filter-Baustein („Filterleiste“)

Vorbild ist der Schülerfilter der App. Daraus übernommen:
- klare Überschriften je Gruppe,
- Mehrfachwahl,
- Zähler „x von y“,
- ein Punkt oder eine Zahl am Knopf, wenn ein Filter aktiv ist,
- „Fertig“ unten.

Zwei echte Richtungen:

**Richtung A – Auswahl-Knöpfe in einer Zeile (empfohlen für das Büro am PC und iPad).**
- `[Suche] [Fahrlehrer ▾ 3 von 10] [Auto ▾ alle] [Terminart ▾ alle] Zurücksetzen`
- Ein Klick öffnet ein kleines Aufklappfeld mit: Suche, „Alle · Keinen“, Haken-Liste (Mehrfachwahl), „Fertig“.
- Ein aktiver Filter ist grün umrandet. Der Wert steht im Knopf („3 von 10“, nicht „gefiltert“). Darunter stehen die gewählten Einträge als kleine Marken mit ✕.
- Bleibt **immer eine Zeile**, egal ob 4 oder 40 Fahrlehrer.
- Bilder: `entwurf-kalender-nachher-a-desktop.png`, `-ipad.png`, zugeklappt `entwurf-kalender-nachher-a-zu-*.png`, Vergleich `vergleich-kalender-a-desktop.png`.

**Richtung B – ein Knopf „Filter (1)“ + Schublade von rechts (wie der App-Schülerfilter).**
- Alle Gruppen als Knopf-Raster mit Überschriften, unten „Zurücksetzen · Fertig“. Aktive Filter stehen als Marken neben dem Knopf.
- Vorteil: genau wie in der App, kann **ein** Baustein für beide sein. Am Handy ist das das Blatt von unten.
- Nachteil am PC: zwei Klicks mehr, und man sieht die Wahl nicht, während man filtert.
- Bild: `entwurf-kalender-nachher-b-desktop.png` / `-ipad.png`.

**Empfehlung:** Richtung A für das Büro ab 900 px. Unter 900 px (Handy) wird **derselbe Baustein** automatisch zu Richtung B (Blatt von unten, wie der App-Schülerfilter).
- Für die App: Den Kalender-Filter (A2) auf die Form des Schülerfilters (A3) bringen, also Mehrfachwahl, Knöpfe im Raster statt einer pro Zeile, Zähler. Das ist ein Baustein `filter.js` + `filter.css`, den Büro und App beide laden.
- Risiko: Die Adresse (`#kalender?lehrer=…&auto=…`) und die gemerkten Terminarten (localStorage) müssen gleich bleiben. Die Tests `buero-test`, `w34-app-test` und `rollen-test` prüfen das teilweise.

### 4.2 Design-Regeln Büro (feste Werte, Entwurf in `entwuerfe/ordnung-buero/bausteine.css`)

| Baustein | Regel |
|---|---|
| Abstände | nur 4 · 8 · 12 · 16 · 24 · 32 px (`--a1 … --a6`). Zwischen Karten immer 16 px, in der Karte 24 px. |
| Radius | 10 px für Feld, Knopf und Aufklappfeld · 14 px für Karte · 999 px nur für Marke. Kein 12, 22 oder 50 % mehr (außer runden Haken-Symbolen). |
| Schatten | genau 2: `--schatten` für Karten, `--schatten-auf` für Aufklappfelder und Schublade. |
| Schrift | 13 (klein, Marke, Hinweis) · 15 (Bedienung, Tabelle) · 17 (Text) · 22 (Kartentitel) · 28 (Seitentitel). Gewichte 500/600/700. |
| Karte | eine Art: weiß, 1 px `--line-soft`, Radius 14, Innenabstand 24. Kein `.kachel` mit 24/26 mehr. Varianten nur „flach“ (Tabelle bis zum Rand) und ein farbiger Rand für Warnung. |
| Abschnitt | Kopf der Karte = Titel links, Bedienung rechts, ein Strich darunter. |
| Filterleiste | siehe 4.1. Immer oben in der Karte, die sie filtert, nie frei zwischen Karten. |
| Knopf | Höhe 40 (in Tabellen 36, Tippfläche über das Polster ≥ 44), 3 Arten: Haupt (grün, höchstens 1 je Bereich), Normal (weiß), Leise (ohne Rahmen). Gefährliche Aktionen nur im „⋯“-Menü oder im Fenster. |
| Ansicht umschalten | Segment (graue Schiene, weißer aktiver Teil) statt Pillen-Reiter, damit Reiter und Filter-Marken nicht gleich aussehen. |
| Marke | 28 px hoch, Radius 999, Farben nur grau/gelb/grün/rot. |
| Kennzahlen | ein Streifen mit Feldern, keine Einzelkacheln. |
| Tabelle | Kopfzeile 12 px Versalien, Zeilen 12/16 px Innenabstand, je Zeile höchstens 2 sichtbare Knöpfe + „⋯“. |

Ehrlich gesagt: Die Werte sind gesetzt, nicht erforscht. Sie liegen nah an dem, was schon am häufigsten vorkommt (gap 8 px ×42, Radius 10 ×31, Schrift 14/15 px). Das Segment statt Pillen ist eine Geschmacksfrage. Darüber sollte Serband entscheiden.

### 4.3 Reihenfolge des Umbaus

1. **Schritt 1 – Filterleiste + Kalender (M, ca. 1 Werkstatt).** Baustein `filter.js`/`.css`, dann Büro-Kalender (Tag/Woche/Monat/Jahr) mit derselben Leiste. Die Woche kann damit auch Mehrfachwahl, oder sie bleibt bewusst bei einem Fahrlehrer. Dazu ein Test: Kopf bis Inhalt ≤ 200 px bei 1440 und ≤ 500 px bei 412, bei 10 FL und 8 Autos eine Zeile.
2. **Schritt 2 – Variablen und Seitenköpfe (M).** Abstands- und Schriftvariablen in `buero.css`, `.kachel` in `.karte` aufgehen lassen. Kennzahlen-Streifen für Fahrcheck, Prüfungen, Fristen, Statistik. Filterleiste für Schüler, Fahrcheck, Statistik, Fristen, Durchfallgründe.
3. **Schritt 3 – Zeilen-Knöpfe und App (S–M).** „⋯“-Menü in Fahrlehrer & Büro, Fahrzeuge, Heute (Löschen raus aus der Mitte). Danach der App-Kalenderfilter im Stil des Schülerfilters, mit demselben Baustein.

Jeder Schritt braucht: Versionserhöhung, Neuigkeiten-Eintrag, `/pruefen`, `buero-test`, `rollen-test`, `handy-test`.

## 5. Werkzeuge (Recherche, nichts installiert)

| Werkzeug | Bringt hier | Kosten / Abhängigkeit | Daten nach außen | Lizenz | Passt? |
|---|---|---|---|---|---|
| Anthropic-Skill `frontend-design` ([Quelle](https://github.com/anthropics/skills/tree/main/skills/frontend-design)) | Regeln für auffällige neue Gestaltung. Zum Vereinheitlichen bringt er wenig. | 0 €, nur Text, etwas Kontingent | nein | eigene Lizenzdatei, nicht gelesen ❓ | bedingt |
| `design-review`-Agent (OneRedOak/claude-code-workflows, [Quelle](https://github.com/OneRedOak/claude-code-workflows)) | Design-Prüfung per Browser. Das deckt der eigene `design-kritiker` schon ab. | 0 €, braucht Playwright-MCP, Kontingent je Lauf | ❓ Inhalt nur teilweise gelesen | MIT | bedingt / nicht nötig |
| Playwright-MCP ([Quelle](https://github.com/microsoft/playwright-mcp)) | Claude steuert den Browser live. Die eigenen Skripte machen das schon (siehe diese Analyse). | 0 €, neue Abhängigkeit über npx | laut Seite nein | Apache-2.0 | nicht nötig |
| Chrome-DevTools-MCP ([Quelle](https://github.com/ChromeDevTools/chrome-devtools-mcp)) | Messungen | npx-Abhängigkeit | **ja**, Nutzungsstatistik an Google ist standardmäßig an | Apache-2.0 | nein |
| Figma-MCP ([Quelle](https://github.com/figma/mcp-server-guide)) | Nur mit Figma-Entwürfen. Die gibt es hier nicht. | Figma-Konto, Gratis-Plan sehr begrenzt | **ja** (Figma-Server) | Figma-Bedingungen | nein |
| Playwright-Bildvergleich (`toHaveScreenshot` oder eigener Pixelvergleich in den Node-Tests) | Sichert den Umbau ab, weil jede ungewollte Änderung auffällt | 0 €. `@playwright/test` ist hier ❓ nicht geprüft. Ein eigener Vergleich mit dem vorhandenen Playwright geht ohne neue Abhängigkeit. | nein | Apache-2.0 | ja |
| `@axe-core/playwright` ([Quelle](https://github.com/dequelabs/axe-core-npm)) | Barrierefreiheit (Beschriftungen, Rollen) automatisch | 0 €, **neue Test-Abhängigkeit** | laut Repo nein ❓ | MPL-2.0 | bedingt, nur nach Absprache |
| stylelint + `stylelint-declaration-strict-value` | Erzwingt Variablen statt freier Werte | 0 €, 2 neue Test-Abhängigkeiten. CSS in `index.html` bräuchte extra Aufwand. | nein | MIT | bedingt |
| Lighthouse CI, BackstopJS, pa11y | doppelt zu Vorhandenem | neue Abhängigkeiten | ❓ | – | nein |

**Empfehlung: keine Installation nötig.** Höchstens zwei Dinge, beide ohne neue Abhängigkeit:
1. **Eigenes kleines Prüfskript „nur erlaubte Werte“** (`scripts/design-regeln-test.mjs`). Es liest `buero.css` und die Büro-JS-Dateien und meldet Radien, Abstände und Schriftgrößen außerhalb der Liste aus 4.2. Das ersetzt stylelint, ohne Paket. Es läuft im GitHub-Check, anfangs nur als Warnung, weil der Bestand noch sehr viele Abweichungen hat (siehe CSS-Zahlen).
2. **Bildvergleich** in den vorhandenen Node-Tests (Vorher-Bilder je Ansicht ablegen und vergleichen), nur während des Umbaus.
- Später nach Absprache: axe-core als Test-Abhängigkeit.

## 6. Nicht geprüft (❓)

- App-Leitung: Fahrlehrer-Schublade (A4) und Kalender-Gesamtansicht (A5) ließen sich ohne Datenbank nicht öffnen. Kein Bild.
- Fahrcheck „Alle Fahrcheck-Stunden“ (B11), Fenster und Dialoge (Termin, Schüler) wurden nicht vermessen.
- Dunkler Modus wurde nicht angesehen.
- Bei Strecken sind in der App-Attrappe keine Daten vorhanden. Das Büro zeigt die Demo-Strecken.
- Die Kopfhöhen hängen von den Vorführ-Daten ab (z. B. 5 echte Fahrlehrer in der Vorführung).
- Die Attrappen sind statisch, ohne Bedienung, nur hell und nur für PC und iPad gezeichnet, nicht für das Handy.
