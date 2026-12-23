# Musterverträge

Alle Personen sind erfunden. Die Dateien sind ein Vorabstand: **noch nicht geprüft, nicht für echte Verträge.**

| Datei | Inhalt |
|---|---|
| `1-vertrag-klasse-b-einzelpreise-zum-ausdrucken.pdf` | Klasse B, volljährig, Einzelpreise, Unterschrift in der Fahrschule (ein Blatt, Vorder- und Rückseite) |
| `2-vertrag-b197-paket-minderjaehrig-am-handy-unterschrieben.pdf` | B197 mit Paket, 17 Jahre, Mutter unterschreibt mit, Unterschrift am Handy, dazu Widerrufsbelehrung und Protokoll |
| `3-…` und `4-…` | Bestätigung der Fahrschule für die Führerscheinstelle mit Checkliste |

Neu erzeugen: `node scripts/vertrag-muster.mjs`. Der Text steht in `supabase/functions/public-anmeldung/ausbildungsvertrag.ts`, gezeichnet wird mit `pdf.ts`.
