-- Rückweg zu 20261207_w34_01_fahrzeuge.sql: Funktionen weg, Spalte weg (Zuordnung Auto ↔ Fahrlehrer geht dabei verloren).
begin;
drop function if exists public.fahrzeug_buchung_info(uuid);
drop function if exists public.fs_fahrzeug_belegung(date, date);
alter table public.fahrschule_fahrzeuge drop column if exists fahrlehrer_ids;
commit;
