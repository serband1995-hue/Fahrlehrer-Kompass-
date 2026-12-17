# Ohne KI-Look: Befund Büro-Seite und Leitungsseiten (17.12.2026)

Nur gelesen, nichts geändert. Grundlage: dieselbe Liste wie bei der Fahrlehrer-Ansicht (#201, #202).
Gezählt mit einem Suchlauf über den Code (Kommentare ausgenommen, wo es ging), dazu Bildschirmfotos der Vorführung (`buero.html?vorfuehrung`-Daten) bei 1280×800 und 412×915.

Schwere: **hoch** = fällt auf jeder Seite auf. **mittel** = fällt auf einzelnen Seiten auf. **niedrig** = selten oder kaum sichtbar.

## A. Büro-Seite (buero.html, buero.css, buero.js, buero-*.js, filterleiste.*)

| # | Muster | Fundstellen (Datei:Zeile, Beispiele) | Anzahl | Schwere | Vorschlag |
|---|---|---|---|---|---|
| 1 | Modische Serifenschrift | buero.css:52 (alle h1–h3 „Source Serif 4“), :89 Marke, :161 Kachelzahlen, :308 große Zahl, :1075; Fließtext „Barlow“ (:51) | 2 Schriften, ~8 Regeln | **hoch** | Eine Schrift: Manrope wie die App (liegt schon in fonts/). Druck und Belege behalten ihre Schrift. |
| 2 | „ · “ als Trenner | buero.js 85 (z. B. Schülerzeile „CE · Ersterwerb · Turboboost“, Heute „Reaktivierungen überfällig · 480 € offen“, Legende), luecken 11, nachweis 14, pruefungstage 13, pakete 10, zahlungsmail 9, Kopf „Vorführung · erfundene Daten · …“ | ~165 | **hoch** | In der Anzeige Komma. Texte an Schüler, WhatsApp-/Mail-Texte und Belege bleiben. |
| 3 | Versal-Labels mit Sperrung | buero.css:172 Tabellenköpfe (SCHÜLER, FAHRLEHRER …), :509, :1095, :390; buero-verwaltung.js:37/39; buero-belege.js:224 (Beleg, bleibt) | 5 Regeln | **hoch** | Satzschreibung, keine Sperrung, Farbe gedämpft. |
| 4 | Pfeile an Knöpfen | „Zur Fahrschul-Ansicht ›“ (buero.html:109), „‹ Zurück“ (:125), „← Name“ (:167), buero.js 52 Stellen (z. B. „weiter →“, Kalender „← →“), pakete 6, nachweis 7, punkte 6, luecken 8 | ~100 | mittel | Pfeil hinter Text weg. Reine Blätter-Knöpfe im Kalender (← Heute →) bleiben als Symbol. |
| 5 | Karten für alles, Schatten | buero.css 21× box-shadow, Kennzahl-Kacheln einzeln (Prüfungen, Zahlungen, Statistik: 4–5 weiße Kacheln mit Rand und Schatten) | 21 | mittel | Kennzahlen als eine Zeile in einem Block mit Haarlinien. Kein Schatten außer an Aufklapp-Feldern. |
| 6 | Farbige linke Ränder | buero.css:289, 436, 630, 790 (Prüfung ohne Ergebnis, Fristen-Zeilen, Hinweise); buero-fristen.js:55; buero-vorlagen.js:60 | 6 | mittel | Farbpunkt vor dem Text. Kalender-Kacheln behalten ihre Terminfarbe (wie in der App). |
| 7 | Emojis als Symbole | 🔒 Sperren (buero.html:113, buero.js:5647, verwaltung:375), ⚠ in Kalender-Kachel (buero.js:2975, nachweis:161, zahlungsmail:430), 📌 (buero.js:2282), ⚡ Turbo (pakete:45/271/283) | ~12 sichtbar | mittel | Wort oder vorhandenes SVG-Symbol (Schloss). ✓ ✕ bleiben (wie App). 🍀🚗🎂🎉🏆 in buero-luecken.js stehen in WhatsApp-Texten an Schüler: bleiben. |
| 8 | Pulsierende Punkte, Einblenden | buero.css:405–444 (3 @keyframes: Lade-Puls, Status-Punkt, Einblenden) | 3 | niedrig | Lade-Anzeige darf sich bewegen; Status-Punkt still, kein Einblenden. |
| 9 | Glas / Blur | buero.css:427 backdrop-filter, filterleiste.css:37–42 (Schublade, Hintergrund) | 4 | niedrig | Deckende Fläche statt Unschärfe. |
| 10 | Verläufe | buero.css:98–101 (Zur-App-Knopf, Kopfband) und 4 weitere | 8 | niedrig | Einfarbig. |
| 11 | Kursiv | buero.css:718 | 1 | niedrig | Normal. |
| 12 | Sparkles | Neuigkeiten-Symbol in der Leiste ist ein Stern-Funke (buero.js:190) | 1 | niedrig | Schlichtes Zeitungs-Symbol. |
| 13 | Creme, Körnung, Gradient-Text, 01/02-Nummern, Pills über Überschriften, drei Icon-Karten, erfundene Zahlen, Einblenden beim Scrollen | – | 0 | – | Nichts gefunden. |
| 14 | „ruhig/echt“-Copy, Zwei-Wort-Sätze | buero-zahlungsmail.js (meist in Kommentaren und Mail-Texten an Schüler), buero.js Hinweise („Sehr gut.“) | wenige sichtbar | niedrig | Nur Anzeige-Texte ohne Schülerbezug glätten, Mail-Texte bleiben. |

## B. Leitungs- und Super-Admin-Seiten in der App (index.html, ca. Zeilen 6845–8994)

Die App-weiten Regeln aus #201/#202 greifen hier schon: Manrope, keine Versal-Labels, kein Einblenden, Karten ohne Schatten.
Übrig sind die Texte und Symbole in diesen Seiten:

| # | Muster | Fundstellen (Beispiele) | Anzahl | Schwere | Vorschlag |
|---|---|---|---|---|---|
| 1 | Emojis als Symbole | Start: 📅 Kalender, 📋 Empfehlungen, ⚙️; Verwaltung: 💰 🚗 🗓️ 🏖️ 💾 📘; Detail: 🏫 🔑 👥 📦 🔍; Statistik: 📊 🏆 📉 🔀 💤; Kontrolle: ✅ ❌ 🚑 | ~67 (ohne ✓) | **hoch** | Wort oder vorhandenes ICN-Symbol. ✓ ✕ bleiben. |
| 2 | „ · “ als Trenner | Kopf „3 Fahrlehrer · 12 aktive Schüler · 4 Termine heute“, „Statistik · Quote“, Listen | ~29 | mittel | Komma. |
| 3 | Pfeile an Knöpfen | „Zur Büro-Seite ›“, „… →“ in Verwaltung, Detail, Provisionen | ~36 | mittel | Weg. Chevron am Ende von Listenzeilen bleibt (wie App). |
| 4 | Hochzählende Zahlen | Start-Kacheln (`data-count`, countUp von 0) | 6 | mittel | Zahl sofort zeigen. |
| 5 | Kursiver grauer Untertitel | `.hero-tag` kursiv (index.html:2436) | 1 | niedrig | Normal. |
| 6 | Farbstreifen | Kalender der Fahrschule (8805, Terminfarbe) | 1 | – | Bleibt (Kalenderraster). |

## C. Geteilte Dateien (Büro und App)

| Datei | Fund | Vorschlag |
|---|---|---|
| fuhrpark.css | Versal-Label mit Sperrung (:58), 4 farbige linke Ränder (:22, :62), 8 Schatten, Serifen (:99, :146) | wie Büro |
| fuhrpark.js, fuhrpark-kern.js | 17 Trenner „ · “, 11 Pfeile | Komma, Pfeile weg |
| filterleiste.css | Glas/Blur in der Schublade | deckend |

## Plan

1. **PR Büro Teil 1:** eine Schrift, Labels, Trenner, Pfeile, Puls/Glas/Verlauf, Farbpunkte (buero.css, buero.html, buero*.js, filterleiste, fuhrpark*).
2. **PR Büro Teil 2:** Kennzahl-Kacheln als Zeilen, weniger Kästen und Schatten, Emojis, Verdeckt-Suche (1280, 1024, 768, 412).
3. **PR Leitung:** Emojis, Trenner, Pfeile, Hochzählen, kursiver Untertitel in den routeFahrschule*-Seiten.

Nicht geändert: Daten, Rechte, Texte an Schüler (WhatsApp, Mail), Belege, Quittungen, Druck.
