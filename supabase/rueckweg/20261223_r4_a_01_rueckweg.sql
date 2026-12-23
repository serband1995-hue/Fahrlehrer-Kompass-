-- Rückweg zu 20261223_r4_a_01_absage_zusage.sql.
-- Vorher die alte Fassung von public-booking deployen (die neue läuft auch ohne die Spalten, dann ohne gemerkte Zusage).
-- Achtung: Danach gilt für alle Buchungen wieder die aktuelle Einstellung, und Serientermine gehen nur beim Paket „Turboboost“.
begin;
alter table public.public_bookings drop constraint if exists public_bookings_absage_ok;
alter table public.public_bookings drop column if exists absage_std;
alter table public.public_bookings drop column if exists absage_ab;
alter table public.fahrschule_pakete drop column if exists serientermine;
commit;
notify pgrst, 'reload schema';
