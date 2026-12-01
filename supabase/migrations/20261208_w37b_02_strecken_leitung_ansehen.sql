-- W37b S1 (🗣 Serband 30.11.2026, „Nein, nur ansehen“): Die Leitung sieht Strecken nur an.
-- Ändern/Löschen dürfen: wer die Strecke aufgenommen hat (Verfasser, auch eine Leitung bei ihren eigenen), Büro, Super-Admin.
-- Nur fs_strecken_darf_verwalten() wird ersetzt (ohne 'fahrschule_admin'); die Regeln der Tabelle bleiben, sie rufen die Funktion auf.
-- Einmal ausführbar und wiederholbar. Rückweg: supabase/rueckweg/20261208_w37b_02_rueckweg.sql
begin;
create or replace function public.fs_strecken_darf_verwalten()
 returns boolean language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(exists (select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true)
                          and p.rolle in ('buero', 'super_admin')), false)
$function$;
revoke execute on function public.fs_strecken_darf_verwalten() from public, anon;
grant execute on function public.fs_strecken_darf_verwalten() to authenticated;
commit;

-- Prüf-Abfrage: 1 Funktion, ohne Leitung
select count(*) as funktion, bool_and(pg_get_functiondef(oid) not like '%fahrschule_admin%') as ohne_leitung
  from pg_proc where pronamespace = 'public'::regnamespace and proname = 'fs_strecken_darf_verwalten';
