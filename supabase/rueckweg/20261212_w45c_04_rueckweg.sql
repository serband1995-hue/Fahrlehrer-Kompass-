-- Rückweg zu supabase/migrations/20261212_w45c_04_konfig_merge.sql
-- Nimmt die Funktion heraus. Das Büro speichert danach wieder wie vorher (lesen, ergänzen, ganz schreiben). Daten bleiben.
begin;
drop function if exists public.fahrschule_konfig_setzen(uuid, jsonb);
commit;
