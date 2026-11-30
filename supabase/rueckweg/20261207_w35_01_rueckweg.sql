-- Rückweg zu 20261207_w35_01_strecken.sql (W35 Strecken per GPS).
-- ACHTUNG: löscht alle gespeicherten Strecken aller Fahrschulen endgültig.
-- Vorher sichern, z. B.: select * from public.fs_strecken;
-- Die App zeigt danach unter Mehr › Strecken „werden gerade eingerichtet“ (Tabelle fehlt), sonst läuft alles wie vorher.
drop table if exists public.fs_strecken;
drop function if exists public.fs_strecken_schutz();
drop function if exists public.fs_strecken_darf_verwalten();
drop function if exists public.fs_strecken_meine_fahrschule();
