# Verkehrstafel – Funktionsliste v171 → v172 (W40, Phase 1)

Alles, was in v171 über den schwebenden Punkt (FAB), sein Menü, das Schubfach und „Mehr“ erreichbar war, und wo es ab v172 liegt.
Geprüft in `scripts/verkehrstafel-test.mjs` (Test-Nr. in Klammern), bei 360×640, 412×860, 820×1180, 1180×820, 1280×800.

| v171 (Ort) | Funktion | v172 (Ort) | Test |
|---|---|---|---|
| Punkt-Menü | Auswahl | Leiste oben „Auswahl“ | 25 |
| Punkt-Menü | Stift | Leiste oben „Stift“ | 21 |
| Punkt-Menü / Schubfach „Stift“ | Stift, Pfeil, Text, Maßband; Farbe (6); Stärke (3) | Stift nochmal tippen (Auswahl unter der Leiste) und „Mehr › Stift“ | 21a, 21b, 33a |
| Punkt-Menü | Radierer; nochmal tippen: Größe, ganze Striche, nur Zeichnungen / alles löschen | Leiste oben „Radierer“, nochmal tippen wie bisher | 23, 24, 24a |
| Punkt-Menü | Zurück / Vor | Leiste oben „Rückgängig“ / „Wiederholen“ | 17–20, 8e, 30a, 30d |
| Punkt-Menü | Lernszenen | Mehr › Lernszenen | 33a |
| Punkt-Menü | Werkzeuge (Schubfach öffnen) | Leiste oben „Bibliothek“ | 2b |
| Schubfach „Objekte“ | Zuletzt | „Zuletzt benutzt“ oben in Straßen / Schilder / Fahrzeuge & Personen | – |
| Schubfach „Objekte“ | Szenen (14) | Reiter „Szenen“ (14 bisherige + 19 neue) | 30b–30h |
| Schubfach „Objekte“ | Straßen, Markierungen, Umgebung | Reiter „Straßen“ (Vorlagen, Bauteile, Markierungen, Umgebung) | 6, 30 |
| Schubfach „Objekte“ | Schilder, Ampeln | Reiter „Schilder“ in Kategorien mit Nummer | 9, 31a |
| Schubfach „Objekte“ | Fahrzeuge, Personen | Reiter „Fahrzeuge & Personen“ | 10 |
| Mehr | Lernzielkontrolle (Quiz) | Mehr › Unterricht | 33a |
| Mehr | Aufnahme (Filmleiste ●, ▶, 💾, 🗑, ✕) | Mehr › Film › Aufnahme | 33d |
| Mehr | Meine Filme | Mehr › Film | 33a |
| Mehr | Reihenfolge 1·2·3 | Mehr › Ansicht | 33c |
| Mehr | Tag / Nacht | Mehr › Ansicht | 33b |
| Mehr | Tafelbild speichern / laden / löschen | Mehr › Tafelbild | 26–29 |
| Mehr | Fahrschulweite Bibliothek (teilen, laden, löschen) | Mehr › Tafelbild | 31, 32, 32a |
| Mehr | Als Bild exportieren (PNG) | Mehr › Tafelbild | 33 |
| Mehr | Teilen (WhatsApp etc.) | Mehr › Tafelbild | 33a |
| Mehr | Tafel leeren | Mehr › Tafelbild | 5, 27 |
| Aktionsleiste (Objekt) | 90° drehen | Objekt-Bereich „90°“ (+ neu ±15°) | 12, 12a |
| Aktionsleiste | ⚙ Lichter: Blinker l/r, Bremslicht, toter Winkel | Objekt-Bereich „Lichter und Blinker“ | 14d, 14e |
| Aktionsleiste | ⚙ Ampelphase | Objekt-Bereich „Ampelphase“ | 33e |
| Aktionsleiste | ⚙ Straße einstellen (Spuren, Mittellinie, Rad-/Gehweg, Abbiegespuren, Ende, Haltlinie, Pfeile) | Objekt-Bereich „Straße einstellen“ (bei offenem Schloss) | 33f |
| Aktionsleiste | 🎬 Aufnahme starten | Mehr › Film › Aufnahme | 33d |
| Aktionsleiste | Duplizieren, Löschen, Fertig | Objekt-Bereich | 15, 16 |
| Tafel | Verschieben, Lenken (vorn am Auto), Drehgriff, Größengriff, Pinch-Zoom | unverändert | 11, 13, 14 |
| Tafel | Straßen rasten aneinander ein | unverändert (bei offenem Schloss) | – |
| Ausbildungsplan | Vorschlag zum letzten Fehler | unverändert | 3, 4 |
| Leiste | Zurück (mit Rückfrage bei ungespeichertem Film) | Leiste oben „Zurück“ | 34 |

Neu in v172: nur eine Kopfzeile auf der Tafel, Vollbild (blendet die Reiterleiste aus; Tablet oben, Handy unter Mehr › Ansicht), Größe ±, nach vorn / nach hinten, Zoom +/− und Mausrad, Suche, Ziehen aus der Leiste (Tablet), feste Straßen mit Schloss, Ersetzen mit Rückfrage „Ersetzen / Dazulegen“.

Behobene Fehler von v170/v171 (hart im Test): Menü unter der Reiterleiste (33g), Aktionsleiste über dem ✕ (15a), „Mehr“ öffnet nach dem Laden die Bibliothek (32a).

Datenformat: Tafelbilder bleiben Version 2. Nur Bilder mit Straßen-Vorlage („lay_…“) werden als Version 3 gespeichert, damit v171 „bitte aktualisieren“ zeigt statt abzustürzen (Entscheidung der Hauptsitzung, 02.12.2026). Geräte mit v170 oder älter kennen diese Sperre nicht: dort bleibt die Tafel beim Öffnen eines solchen Bildes stehen, bis man sie verlässt (keine Daten weg); nach dem Update ist es behoben.
