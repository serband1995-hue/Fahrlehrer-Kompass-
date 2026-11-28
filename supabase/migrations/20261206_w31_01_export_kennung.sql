-- W31 (28.11.2026) · Lernschleife Teil 1: der Schüler-Export an die Fahr-Akademie liefert zusätzlich die feste Kennung
-- des Schülers im Kompass (kompass_schueler_id = schueler.id). Spezifikation: Akademie werkzeuge/schnittstelle-kompass-v2.md §2, §7.4.
-- Keine neuen Personendaten: die Kennung ist eine zufällige Zeichenfolge ohne Bedeutung. Gleiche Zeilen wie bisher
-- (nur Schüler in Ausbildung von Fahrschulen mit akademie_export = true).
-- Die Spalte wird hinten angehängt (create or replace view darf nur hinten ergänzen); Rechte bleiben (nur service_role).
-- Danach Edge Function kompass-schueler-export (Repo-Fassung W31) ausliefern. Vorher ausgeliefert würde sie nur Fehler liefern.
-- Rückweg: supabase/rueckweg/20261206_w31_01_rueckweg.sql (erst die Funktion zurück auf Version 5, dann die Sicht).

create or replace view public.v_akademie_schueler_export
with (security_invoker = on) as
select name, telefon, email, klasse, id as kompass_schueler_id
  from public.v_akademie_export_schueler
 where in_ausbildung;

revoke all on public.v_akademie_schueler_export from public, anon, authenticated;
grant select on public.v_akademie_schueler_export to service_role;
