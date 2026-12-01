-- Rückweg zu 20261208_w37b_02_strecken_leitung_ansehen.sql: Leitung darf wieder alle Strecken ihrer Fahrschule ändern/löschen.
begin;
create or replace function public.fs_strecken_darf_verwalten()
 returns boolean language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(exists (select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true)
                          and p.rolle in ('buero', 'fahrschule_admin', 'super_admin')), false)
$function$;
revoke execute on function public.fs_strecken_darf_verwalten() from public, anon;
grant execute on function public.fs_strecken_darf_verwalten() to authenticated;
commit;
