# Nachbesetzung bei Absage (Runde 2, Team T3)

Wird ein Fahrstunden-Termin frei, kann das Büro ihn per Knopf passenden Schülern anbieten. Wer zuerst bestätigt, bekommt ihn.

## Ablauf
1. Termin wird abgesagt (Schüler über den Storno-Link, Büro oder Fahrlehrer). Er liegt im Papierkorb.
2. Büro: Kalender, „⋯“, **Freie Termine anbieten** (Seite `#angebote`, Reiter „Angebote“) oder im Papierkorb **Freien Termin anbieten**.
3. Das Fenster zeigt die passenden Schüler. Einzelne abwählen, höchstens 10. Erst „An N Schüler mailen“ schickt etwas (ohne Mail-Haken: „Links für N Schüler erzeugen“, die Links stehen nur einmal im Ergebnis-Fenster).
4. Jeder Schüler bekommt einen persönlichen Link (`angebot.html?token=…`). Beim Öffnen wird nichts gebucht; erst der Knopf „Ja, diesen Termin nehmen“ bucht.
5. Der Server entscheidet „wer zuerst“ (Datenbank-Funktion `nachbesetzung_annehmen` sperrt das Angebot). Alle anderen sehen „Schon vergeben“.
6. Der Gewinner bekommt die normale Buchungs-Mail mit Storno-Link. Die Buchung steht in `public_bookings` und kommt wie jede Online-Buchung in den Kalender.

## Wer passt
Aktiv, wartet nicht auf die Theorie, und weniger als 2 Fahrstunden in den nächsten 14 Tagen; „Theorie bestanden, wartet auf Fahrstunden“ immer. Gleicher Fahrlehrer zuerst; andere Fahrlehrer der Fahrschule nur mit dem Haken „Auch Schüler anderer Fahrlehrer“. Regel: `nachbesetzung-kern.js` (Büro) und `supabase/functions/public-booking/nachbesetzung.ts` (Server), gleich, `scripts/nachbesetzung-test.mjs` prüft die Gleichheit.

## Regeln der Fahrschule (R1) gelten
Vorlauf, „höchstens im Voraus“ und erlaubte Zeiten (Einstellungen › Online-Buchung) gelten beim Anbieten UND beim Bestätigen. Das Angebot läuft ab bei Terminbeginn minus Vorlauf. Die Absagefrist der neuen Buchung ist die eingestellte (Storno-Link in der Bestätigungs-Mail).

## Automatik (Standard AUS)
Einstellungen › **Nachbesetzung**. Wenn an, bekommen nach der Absage einer **online gebuchten** Stunde **durch den Schüler** (nie bei Absage durch Büro oder Fahrlehrer) bis zu 10 passende Schüler des Fahrlehrers (aktiv, mit E-Mail) ohne Rückfrage die Angebots-Mail. Alle anderen Absagen bietet das Büro selbst per Knopf an. Aus = es wird nie ungefragt gesendet.

## Zurücknehmen
Angebot **zurückziehen** (Link zeigt „nicht mehr verfügbar“), mit „Rückgängig“ oder **Wieder öffnen**, solange die Frist läuft. Eine gesendete Mail lässt sich nicht zurückholen.

## Technik
- Migration `supabase/migrations/20261221_r2_t3_01_nachbesetzung.sql` (Rückweg `supabase/rueckweg/20261221_r2_t3_01_rueckweg.sql`), Test `scripts/nachbesetzung-sql-test.mjs` (PGlite).
- Edge Function `public-booking`: neue Aktionen `offer_info` (GET), `offer_accept` (POST), `offer_create` (POST, angemeldet); `send_reminders` ruft zusätzlich `nachbesetzung_aufraeumen`. Alte Aktionen unverändert.
- Reihenfolge beim Einspielen: erst Migration, dann Edge Function.
- Nachbesserung: Migration `supabase/migrations/20261222_r2n_01_buchung_ueberlappung.sql` (Sperre gegen überlappende Online-Buchungen, Spalte `public_bookings.schueler_id`, Lese-Regel Super-Admin; Rückweg `supabase/rueckweg/20261222_r2n_01_rueckweg.sql`). Erst diese Migration, dann `public-booking` und `public-anmeldung` neu deployen.

## Bekannte Lücke
- **Geteiltes Auto (W34, `?auto=`)**: Das Angebot prüft die Zeit im Kalender des Fahrlehrers, Online-Buchungen und die Theorie-Woche der Arbeitszeiten, aber NICHT, ob ein Kollege dasselbe geteilte Auto fährt. Der Termin hat im Angebot kein festes Auto. Das Büro sieht Doppelbelegungen eines Autos wie bisher in „Autos“. Grund: dafür bräuchte das Angebot ein festes Auto (`fahrzeug_id`), das die Buchungsseite nicht kennt.
- Die Seite „Angebote“ steht nicht in der Reiterzeile „Wer hat Platz / Urlaub / Schichtplan“ (die bleibt dreiteilig). Zugang: Kalender „⋯“ › Freie Termine anbieten, Papierkorb, und „‹ Zurück zum Kalender“ auf der Seite.
