-- Rückweg zu 20261222_r2n_01_buchung_ueberlappung.sql. Wiederholbar.
-- ACHTUNG: entfernt auch public_bookings.schueler_id (welcher Schüler ein Angebot angenommen hat; schon übernommene Termine bleiben unberührt).
-- Die neue Edge Function public-booking läuft auch ohne die Spalte.
begin;
drop trigger if exists trg_buchung_ueberlappung on public.public_bookings;
drop function if exists public.buchung_ueberlappung_sperre();
drop policy if exists "Super Admin liest Buchungen" on public.public_bookings;
alter table public.public_bookings drop column if exists schueler_id;
commit;
