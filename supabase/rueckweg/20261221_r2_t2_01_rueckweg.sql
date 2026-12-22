-- Rückweg zu supabase/migrations/20261221_r2_t2_01_anmeldung.sql
-- ACHTUNG: löscht alle Anmeldungen, Verträge und Unterschriften (Daten gehen verloren). Vorher bei Bedarf sichern.
-- Bereits abgelegte Vertrags-PDFs in schueler_dokumente (Team T4) bleiben bestehen.
begin;
do $cron$ begin if to_regnamespace('cron') is not null then perform cron.unschedule(jobid) from cron.job where jobname = 'anmeldung_ip_aufraeumen'; end if; end $cron$;
drop function if exists public.anmeldung_vertrag_zurueckziehen(uuid);
drop function if exists public.anmeldung_vertrag_vorbereiten(uuid);
drop table if exists public.anmelde_vertraege;
drop function if exists public.anmeldung_papierkorb_leeren(integer);
drop function if exists public.anmeldung_ip_aufraeumen();
drop trigger if exists trg_anmeldungen_schutz on public.anmeldungen;
drop function if exists public.anmeldungen_schutz();
drop table if exists public.anmeldungen;
drop function if exists public.anmeldung_link_erneuern(uuid);
drop function if exists public.anmeldung_link_schalten(uuid, boolean);
drop function if exists public.anmeldung_link_holen(uuid);
drop table if exists public.anmelde_links;
drop function if exists public.vertrag_fuer_alle();
commit;
