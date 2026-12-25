# Mehrere Termine absagen (W43, v174)

🗣 Serband, 02.12.2026: „Ich möchte die Möglichkeit haben, viele Termine hintereinander abzusagen … Hauptsache so, dass es schnell zu finden ist.“
Typischer Fall (Annahme der Hauptsitzung): Fahrlehrer krank oder Auto kaputt, ein oder mehrere Tage fallen aus.

## 1. Bestand: so läuft die Absage EINES Termins heute (aus dem Code gelesen)

### App (`index.html`)
| Was | Wo | Was passiert |
|---|---|---|
| **„Termin löschen“** im Termin-Fenster (noch nicht begonnen, nicht unterschrieben) | `openEventSheet` → `deleteLessonMitRueckgaengig` → `_lessonEntfernen` → `_loeschenMitRueckgaengig` | Termin sofort aus `DB.lessons`, `save()`. Kein Grund, keine Rückfrage. Hinweis mit **Rückgängig** (Dauer aus den Einstellungen, Vorgabe 6 s). Sonderfahrt-Kästchen werden frei (`_sfFreigeben`), bei Rückgängig wieder belegt. |
| Online gebucht (`onlineBookingId`) | `_absageMerken` / `_absageSenden` | Merker in `localStorage` (`kompass-absage-offen`). **Erst nach Ablauf des Rückgängig** `_notifyOnlineBookingChange(id,"cancelled")` → Server-Funktion `public-booking?action=teacher_update` schickt dem Schüler die Absage-Mail. Kommt der Termin aus LeadConnector oder dem Google-Kalender: nur ein Hinweis „dort ebenfalls absagen“, keine Mail. Wird die App vorher geschlossen: `_absagenNachholen` beim nächsten Abgleich. |
| Nicht online gebucht | – | **Der Schüler bekommt keine Nachricht.** |
| Begonnene oder unterschriebene Stunde (`_loeschtMitGrund`, seit v218) | „Stunde löschen“ → `openStornoSheet` → `stornoLesson` | Fenster „Hat die Stunde stattgefunden?“ Ja/Nein, dann ein Grund (Knopf oder Freitext). Ja: bleibt auf dem Server als „storniert“ gespeichert. Nein: 7 Tage im Papierkorb. Unterschrieben: keine Frage, nur der Grund, bleibt als „storniert“. Ab Beginn keine Absage-Mail; künftige unterschriebene Stunde: Mail an online Buchende ja. |
| „Abgebrochen“ | Termin-Fenster | Status `abgebrochen`, Mail sofort, **kein** Rückgängig. Gedacht für eine angefangene Stunde, nicht für Absagen. |
| Prüfung aus der Prüfungstafel (`_ptIstSpiegel`) | – | Kein Löschen im Kalender; „Ändern unter Prüfungen“ (`PT.absagen`). |
| Sperrzeit (`art: block`) | Termin-Fenster | Ganztags: eigenes Fenster; mit Uhrzeit: „Termin löschen“. Keine Schülertermine. |
| Verdienst / UE | `countRange`, Lohn | Gelöschte Termine fehlen einfach in `DB.lessons` → zählen nicht mehr. Keine eigene Ausfall-Abrechnung beim Löschen (die gibt es nur bei „Nicht erschienen“ / „Zeit verschenkt“). |
| Abgleich / Büro | Brücke `_syncTermineBridge`; Gesamtansicht `_fsBaseline`-Diff | Eigene Ansicht: Löschung geht beim nächsten Abgleich in `kalender_termine` (Papierkorb). Gesamtansicht der Leitung: Diff-Speichern schreibt die Löschung. |
| Offline | – | Löschen geht offline (lokal), Übertragung beim nächsten Abgleich. Die Absage-Mail braucht Netz (siehe offene Punkte). |
| Akademie-Brücke (Lernschleife) | – | Hängt **nicht** am Löschen von Terminen (kein Aufruf gefunden). |
| Rechte | Kalender | Wer den Termin im Kalender sieht und öffnen kann, kann ihn löschen: Fahrlehrer (eigene), Leitung-fährt-selbst (eigene; in der Gesamtansicht auch fremde), Leitung und Super-Admin in der Gesamtansicht (gefiltert). Büro arbeitet nur auf der Büro-Seite. Fremde Termine bei gewähltem Auto (W34) sind nur Anzeige. |

### Büro (`buero.js`)
| Was | Wo | Was passiert |
|---|---|---|
| Häkchen **„Termin absagen (löschen)“** im Termin-Fenster | `terminDialog` → `sageTermineAb([t])` | Ein `update` auf `kalender_termine` (`geloescht: true`), Hinweis mit Rückgängig (Vorgabe 6 s), danach im Papierkorb. Kein Grund. |
| Online gebucht | `merkeAbsagen` / `sendeAbsagen` | Mail erst nach Ablauf des Rückgängig (`nachAblauf`), Merker überlebt Neuladen (`buero-offene-absagen`). |
| Begonnene oder unterschriebene Stunde (`nwEinzeln`, seit v218) | `nwLoeschen` | Fenster „Stunde löschen“: „Hat die Stunde stattgefunden?“ Ja/Nein und Pflicht-Grund. Ja oder unterschrieben: bleibt als „storniert“ gespeichert. Nein: 7 Tage im Papierkorb. Keine Absage-Mail. |
| Prüfung aus der Prüfungstafel (Spiegel) | – | Im Termin-Fenster kein Häkchen; Absage über „Prüfungen“. |
| Mehrere auf einmal | `sageTermineAb` | Konnte schon eine Liste (beim Archivieren eines Schülers). |
| Fahrlehrer-App | – | Sieht die Absage innerhalb einer Minute. |
| Rechte | Büro-Seite | Büro, Leitung, Super-Admin (Fahrlehrer kommt nicht hinein); die Datenbank (RLS) entscheidet je Zeile. |
| Offline | – | `update` scheitert → „Nicht abgesagt: …“, nichts geändert. |

## 2. Lösung

**Zwei Einstiege, in App und Büro gleich:**
1. Im Termin-Fenster unter „Termin löschen“ (App) bzw. unter dem Häkchen „Termin absagen“ (Büro): **„Weitere Termine mit absagen …“**. Öffnet die Auswahl, der Termin ist schon angehakt (Büro: sein Fahrlehrer ist vorgewählt). Nicht bei Unterschriebenen, Vergangenen, Sperrzeiten, Prüfungen aus der Tafel.
2. **„⋯“** oben im Kalender (App: neben Suche/Filter; Büro: in der Kalender-Kopfzeile rechts neben dem Datum; im Seitenkopf war kein Platz, dort muss bei 1024 px alles in eine Zeile passen (K18)) → **„Mehrere Termine absagen“**. Ohne Vorauswahl.

**Auswahl:** Woche des Ausgangstermins bzw. des angezeigten Tags, ab jetzt, nach Tagen gruppiert; „Nächste Woche dazu nehmen“ verlängert. Je Termin: Haken, Uhrzeit, Schüler, Art (Büro zusätzlich Fahrlehrer und Auto), „online gebucht“. Schnellwahl: **Ganzer Tag**, **Rest des Tages ab …** (ab Ausgangstermin bzw. ab jetzt), **Diese Woche**, **Alle**, **Keinen**, je Tag **Alle am Tag**. Büro: Eingrenzen auf **Fahrlehrer** oder **Auto**. Unten fest: **„N Termine absagen“**.
- Angeboten wird nur, was der Kalender gerade zeigt (gleicher Filter) und was man einzeln löschen/absagen könnte.
- Unterschriebene und schon begonnene Stunden stehen ausgegraut da (App: „Unterschrieben, bitte einzeln löschen“ oder „Hat schon begonnen, bitte einzeln löschen“). Sie brauchen eine Antwort und einen Grund und laufen über das Fenster „Stunde löschen“. Beginnt eine Stunde erst zwischen Auswahl und Absage, bleibt sie stehen und wird im Ergebnis genannt.
- Prüfungen (Kalender-Art „Prüfung“) nie in der Schnellwahl; einzeln anhakbar mit Warnhinweis. Prüfungen aus der Prüfungstafel und Sperrzeiten gar nicht.
- **Kein Grund:** Die Einzel-Absage kennt keinen Grund (nur das Löschen begonnener oder unterschriebener Stunden).

**Bestätigung:** „12 Termine am Do 03.12. und Fr 04.12. absagen?“ mit den Folgen wie bei der Einzel-Absage: verschwinden, zählen nicht mehr (kein Verdienst/Lohn, keine UE); online gebuchte bekommen nach dem Rückgängig eine Mail (LeadConnector/Google: nur Hinweis); die anderen Schüler bekommen keine Nachricht; Sonderfahrt-Kästchen werden frei (App); Papierkorb (Büro); Rückgängig-Zeit; offline-Hinweis (App).

**Ausführen = derselbe Weg wie einzeln:**
- App: für jeden Termin `deleteLessonMitRueckgaengig` (Schleife). Die Rückgängig-Hinweise fasst `toastUndo` zu einem zusammen („12 Termine abgesagt“); ein Tipp holt alle zurück; Mails gehen erst nach dem gemeinsamen Ablauf.
- Büro: einmal `sageTermineAb(auswahl)` – das ist genau die Funktion des Häkchens. Sie bekam nur zwei optionale Zusätze (Text als Funktion, Ergebnis-Objekt), bestehende Aufrufe unverändert.
- **Ergebnis:** „12 Termine abgesagt“ bzw. „10 abgesagt, 2 nicht (Grund)“. Ein Fehler bei einem Termin stoppt die anderen nicht. Doppel-Tipp: Sperre (App `_maLaeuft` + Knopf aus; Büro `laeuft` im Dialog + `maLaeuft`).
- **Rückgängig** wie bei der Einzel-Absage.
- **Offline:** wie die Einzel-Absage (App: geht, Übertragung später; Büro: geht nicht, Meldung).

## 3. Tests
- `scripts/mehrfach-absage-test.mjs` (CI, Job „Rollen und Zugänge“): A1–A11 App, B1–B11 Büro – Einstiege, Schnellwahl, Bestätigung, genau die gewählten abgesagt und alle anderen unverändert, feldgleich mit Einzel-Absagen, Teilfehler, Doppel-Tipp, Prüfung/Spiegel/Sperrzeit, Filter, Zurück-Taste, Handy dunkel.
- `scripts/rollen-test.mjs`: R38 (App-Kalender „⋯“ je Rolle, eigener Termin absagbar), R39 (Büro „⋯“ für Büro, Leitung, Super-Admin).
- Bilder: `kontrolle-bilder/mehrfach-absage/` (`MA_BILDER=kontrolle-bilder/mehrfach-absage`).

## 4. Offene Punkte
- ❓ **Absage-Mail ohne Netz (App, schon vorher so):** `_absageSenden` vergisst den Merker, bevor die Mail sicher raus ist. Ist das Handy beim Ablauf des Rückgängig offline, kann die Mail ausbleiben. Die Bestätigung sagt das offline offen. Reparatur wäre ein eigener kleiner Auftrag (Merker erst nach Erfolg löschen, wie im Büro).
- **Leerer Kalender (Schutzsperre, gab es schon vorher):** Der Abgleich überträgt das Löschen nicht, wenn der eigene Kalender danach ganz leer ist (`_syncTabelle`, „lokaler Bestand leer – Löschung übersprungen“). Die Mehrfach-Absage fängt das jetzt ab („Das geht so nicht“, Test A11). Die Einzel-Löschung der allerletzten Fahrstunde kommt seit v218 an (`_stornoNachholen` schreibt sie mit ihrem Merker); für andere Termin-Arten gilt das Problem weiterhin. Gegenstück: Sagt das Büro alle Termine eines Fahrlehrers ab, der keine vergangenen hat, entfernt die App sie womöglich nicht (`index.html` Abruf, „lokal wird nichts entfernt“) – ❓ nur im Code gelesen, nicht nachgestellt.
- Kann: Beim Bestätigen werden die gewählten Termine nicht erneut gegen den neuesten Stand geprüft (wurde einer inzwischen vom Büro verschoben, wird der verschobene abgesagt). Gelaufene/unterschriebene sind trotzdem geschützt.
- Büro: sehr große Absagen gehen in Stücken zu 100. Liste in App und Büro höchstens 12 Wochen.
- Kann: Grund für Absagen (z. B. „Fahrlehrer krank“) gibt es heute nirgends; bräuchte ein Feld oder die Spur im Papierkorb.
- Kann: Schüler automatisch benachrichtigen (SMS/Mail an alle, nicht nur online Buchende) gibt es nicht.
