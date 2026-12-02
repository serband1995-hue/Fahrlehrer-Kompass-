# W42 – Funktionsliste Kalender-Kopf (Büro)

Stand vorher: main 484a0c1 (v172). Aufgeschrieben **vor** dem Umbau, am Ende abgehakt (✓ = vorhanden und durch den genannten Test oder Sichtprüfung bestätigt; Daten-Fehlersucher: 1680 Filter-Kombinationen alt gegen neu, 0 Abweichungen).
Ziel: Nichts geht verloren. Jede Filtermöglichkeit gibt es danach weiter, mit gleichem Ergebnis.

| # | Funktion vorher | Wo gespeichert | Wo danach | Geprüft durch | ✓ |
|---|---|---|---|---|---|
| 1 | Ansicht wählen: Tag / Woche / Monat / Jahr (Reiter) | Adresse `ansicht=` | Kopfzeile, gleiche Reiter | `buero-test` (4 Ansichten), `kalender-filter-test` | ✓ |
| 2 | Blättern ← / → und „Heute“ | Adresse `tag=` (ersetzt, kein neuer Verlaufseintrag) | Kopfzeile | `buero-test` (`[data-ktag]`), `zurueck-test` | ✓ |
| 3 | Zu Datum springen (Datumsfeld `#kDatum`) | Adresse `tag=` | Kopfzeile (Beschriftung als Hinweis/Vorlese-Text) | `buero-test` | ✓ |
| 4 | Titel (Wochentag+Datum / Woche n / Monat / Jahr) | – | Kopfzeile rechts | `buero-test` (`.k-titel`) | ✓ |
| 5 | Schüler im Kalender suchen (`#kSuche`) mit Trefferliste und Sprung-Knöpfen | Adresse `ksuche=` | Filterzeile vorne | `buero-test` | ✓ |
| 6 | Fahrlehrer zeigen (Tag/Monat/Jahr): Mehrfachwahl, alle = kein Filter, keiner = „Kein Fahrlehrer gewählt“ | Adresse `lehrer=<id>,<id>` / `keiner` / leer | Filter-Blatt, Abschnitt „Fahrlehrer“; Marke | `kalender-filter-test` | ✓ |
| 7 | Fahrlehrer der Woche (Woche): genau einer, Auswahlliste | Adresse `wl=` (sonst erster gewählter oder erster aktiver) | Filter-Blatt, Abschnitt „Fahrlehrer“ (Einfachwahl); Marke zeigt immer, wer gezeigt wird | `kalender-filter-test` | ✓ |
| 8 | Autos zeigen (alle Ansichten): Mehrfachwahl, alle = kein Filter, keins = nichts | Adresse `auto=<id>,<id>` / `keiner` / leer | Filter-Blatt, Abschnitt „Autos“; Marke | `w34-buero-test`, `kalender-filter-test` | ✓ |
| 9 | Terminarten zeigen (12 Arten, Farbpunkt, „nur Büro“): nichts gewählt = alle | `localStorage["buero-kalender-arten"]` (Liste) | Filter-Blatt, Abschnitt „Terminarten“; Marke. Alter gespeicherter Wert bleibt gültig | `w28-test`, `kalender-filter-test` | ✓ |
| 10 | „Alle Arten“ (Auswahl leeren) | localStorage wird gelöscht | „Alle“ im Abschnitt, ✕ an der Marke, „Zurücksetzen“ | `w28-test`, `kalender-filter-test` | ✓ |
| 11 | Hinweis „In eine freie Stelle klicken …“ (Tag/Woche) | – | unter dem Kalender | Sichtprüfung | ✓ |
| 12 | Hinweis Farbe/Auslastung (Monat/Jahr) | – | unverändert unter dem Raster | Sichtprüfung | ✓ |
| 13 | Drucken: Kopf nennt die aktiven Filter (bisher Fahrlehrer-Auswahl und Fahrlehrer der Woche) | – | Druckkopf aus dem Filterstand (jetzt auch Autos und Terminarten); Filterzeile und Blatt werden nicht gedruckt | `druck-test`, `w29-druck-test` | ✓ |
| 14 | Neuer Termin: Vorgabe-Fahrlehrer aus Filter/Woche | Adresse | unverändert (liest dieselben Werte) | `buero-test` | ✓ |
| 15 | Link zu einem Termin: Hinweis, wenn die Art ausgeblendet ist | localStorage | unverändert | `w28-test` | ✓ |
| 16 | Kalender über das Menü wieder öffnen: letzter Tag/Filter bleibt | `buKalenderZuletzt` | unverändert (Filter gehen weiter über `setzeFilter`) | `zurueck-test` | ✓ |

Neu dazu (kein Ersatz für etwas Altes): Knopf „Filter“ mit Zähler, Marken mit ✕, „Zurücksetzen“, „+n“ bei Platzmangel, Suche je Abschnitt ab 8 Einträgen, „Keinen“ bei Terminarten (zeigt keine Termine).

## Offen (nicht in diesem Schritt)
- Büro-Handbuch: `docs/buero-handbuch/kapitel/03-kalender.*` und `funktionen/03-kalender.md` beschreiben noch die alte Bedienung (Chips, Auswahlliste); das Bildskript nutzt die alten Selektoren. Läuft nicht in der GitHub-Prüfung. Beim nächsten Handbuch-Bau anpassen.
- Alte CSS-Regeln für `.k-art-filter`, `.k-art-chip`, `.k-auto-chips`, `.k-lehrer-chips` in `buero.css` sind jetzt ungenutzt; Aufräumen in Schritt 2.
- Kommt bei offenem Blatt ein neuer Fahrlehrer oder ein neues Auto dazu (Daten neu geladen), erscheint er erst beim nächsten Öffnen im Blatt.
- Wird das Blatt von außen geschlossen (z. B. Termin-Link), kann ein leerer Verlaufseintrag übrig bleiben: die Zurück-Taste braucht dann einen Schritt mehr (wie bei den übrigen Fenstern).
- Ändert man im offenen Blatt Fahrlehrer/Autos und lädt dann die Seite neu (statt zu schließen), sind diese Änderungen weg; Terminarten sind sofort gemerkt (wie vorher).
