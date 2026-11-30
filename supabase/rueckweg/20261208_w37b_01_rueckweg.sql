-- Rückweg zu 20261208_w37b_01_auto_link_leitung.sql: fahrzeug_buchung_info wieder wie in W34 (jede Leitung zählt).
begin;
create or replace function public.fahrzeug_buchung_info(p_fahrzeug uuid)
 returns jsonb
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select jsonb_build_object(
           'fahrzeug', f.name,
           'typ', f.typ,
           'lehrer', coalesce((
             select jsonb_agg(jsonb_build_object('name', split_part(coalesce(nullif(btrim(p.name), ''), 'Fahrlehrer'), ' ', 1), 'slug', p.slug) order by p.name)
               from public.profiles p
              where p.id = any (f.fahrlehrer_ids)
                and p.fahrschule_id = f.fahrschule_id
                and coalesce(p.aktiv, true)
                and not coalesce(p.ohne_app, false) -- ohne App kein Kalender-Stand: online buchen geht bei ihnen nicht
                and coalesce(p.rolle, '') in ('fahrlehrer', 'fahrschule_admin', 'super_admin')
                and nullif(btrim(p.slug), '') is not null), '[]'::jsonb))
    from public.fahrschule_fahrzeuge f
   where f.id = p_fahrzeug and coalesce(f.aktiv, true)
$function$;
revoke all on function public.fahrzeug_buchung_info(uuid) from public;
grant execute on function public.fahrzeug_buchung_info(uuid) to anon, authenticated;
commit;
