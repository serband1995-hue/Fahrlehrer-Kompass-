# Musterverträge

Alles ist erfunden: Fahrschule, Logo, Preise, Personen und Behörden. Die Dateien sind ein Vorabstand: **noch nicht geprüft, nicht für echte Verträge.**

| Datei | Inhalt |
|---|---|
| `1-vertrag-klasse-b-einzelpreise-zum-ausdrucken.pdf` | Klasse B, volljährig, Einzelpreise, Unterschrift in der Fahrschule (ein Blatt, Vorder- und Rückseite) |
| `1b-derselbe-vertrag-fuer-zu-hause-mit-widerrufsbelehrung.pdf` | Wie 1, aber der Schüler nimmt den Vertrag mit nach Hause: mit Widerrufsrecht, Belehrung und Formular |
| `2-vertrag-b197-paket-minderjaehrig-am-handy-unterschrieben.pdf` | B197 mit Paket, 17 Jahre, Mutter unterschreibt mit, Unterschrift am Handy, dazu Widerrufsbelehrung und Protokoll |
| `3-…` und `4-…` | Bestätigung der Fahrschule für die Führerscheinstelle mit Checkliste |

Neu erzeugen: `node scripts/vertrag-muster.mjs`. Echte Firmendaten gehören nicht in dieses öffentliche Repo. Der Text steht in `supabase/functions/public-anmeldung/ausbildungsvertrag.ts`, gezeichnet wird mit `pdf.ts`.
