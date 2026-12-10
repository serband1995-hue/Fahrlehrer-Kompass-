-- Rückweg zu 20261213_w47_01_lc_abgleich_log.sql: Log-Tabelle entfernen.
-- Danach schreibt leadconnector-ics-sync ihr Log ins Leere (kein Fehler für den Abgleich selbst).
-- Edge-Code zurück: Ordner supabase/rueckweg/leadconnector-ics-sync-v8 (gesicherte Live-Fassung v8) als leadconnector-ics-sync deployen.
begin;
drop policy if exists "LC Abgleich lesen" on public.lc_abgleich_log;
drop table if exists public.lc_abgleich_log;
commit;
