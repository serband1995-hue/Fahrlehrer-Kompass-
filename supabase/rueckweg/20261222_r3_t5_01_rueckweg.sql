-- Rückweg zu 20261222_r3_t5_01_theorie_qr.sql. Entfernt nur die QR-Funktion; die erfassten Anwesenheiten (theorie_teilnahme) bleiben.
begin;
drop function if exists public.theorie_qr_einchecken(uuid, text, text, text);
drop function if exists public.theorie_qr_manuell(uuid, text, boolean);
drop function if exists public.theorie_qr_beenden(uuid);
drop function if exists public.theorie_qr_stand(uuid);
drop function if exists public.theorie_qr_sitzung_aktiv();
drop function if exists public.theorie_qr_starten(text[], timestamptz, integer, integer);
drop function if exists public.theorie_qr_ausweis(text, boolean);
drop function if exists public.theorie_qr_code_fuer(text, bigint);
drop table if exists public.theorie_qr_versuche, public.theorie_qr_checkins, public.theorie_qr_sitzungen, public.theorie_qr_ausweise;
-- Die vier Namen in w24_ausgenommen() dürfen stehen bleiben (es gibt die Tabellen dann nicht mehr).
commit;
