-- Rückweg zu 20261221_r2_t3_01_nachbesetzung.sql: Nachbesetzung bei Absage wieder entfernen.
-- ACHTUNG: löscht alle Angebote und Empfänger (Links funktionieren danach nicht mehr). Gebuchte Termine in public_bookings bleiben unberührt.
-- Die Edge Function public-booking vorher auf den alten Stand bringen (sonst melden offer_* Fehler 500, alles andere läuft weiter).
begin;
drop function if exists public.nachbesetzung_aufraeumen();
drop function if exists public.nachbesetzung_zurueckziehen(uuid, boolean);
drop function if exists public.nachbesetzung_freigeben(uuid, uuid, text, text);
drop function if exists public.nachbesetzung_abschliessen(uuid, uuid, uuid);
drop function if exists public.nachbesetzung_annehmen(uuid);
drop function if exists public.nachbesetzung_ansehen(uuid);
drop function if exists public.nachbesetzung_anlegen(uuid, uuid, date, text, text, text, text, text, timestamptz, uuid, boolean, jsonb);
drop table if exists public.nachbesetzung_empfaenger;
drop table if exists public.nachbesetzung_angebote;
-- Einstellung der Automatik (falls gesetzt) entfernen
delete from public.fahrschule_einstellungen where schluessel = 'fahrstunden.nachbesetzung';
commit;
