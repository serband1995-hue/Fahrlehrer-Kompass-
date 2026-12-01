-- W37b S5 (Nachkontrolle v167): Leitung ohne „fährt selbst“ bleibt über den Auto-Link buchbar.
-- Fehler: fahrzeug_buchung_info (W34) und die Edge Function public-booking ließen jede fahrschule_admin zu, das Büro zeigt
-- sie aber nicht (nur mit profiles.faehrt_selbst). Jetzt dieselbe Regel wie fs_kollegen / Urlaub (W14):
--   Fahrlehrer, Super-Admin, oder Leitung (fahrschule_admin) NUR mit faehrt_selbst = true.
-- Nur die eine Funktion wird ersetzt (gleiche Signatur, gleiche Rechte). Einmal ausführbar und wiederholbar.
-- Rückweg: supabase/rueckweg/20261208_w37b_01_rueckweg.sql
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
                and (p.rolle in ('fahrlehrer', 'super_admin') or (p.rolle = 'fahrschule_admin' and coalesce(p.faehrt_selbst, false))) -- Leitung nur, wenn sie selbst fährt
                and nullif(btrim(p.slug), '') is not null), '[]'::jsonb))
    from public.fahrschule_fahrzeuge f
   where f.id = p_fahrzeug and coalesce(f.aktiv, true)
$function$;
revoke all on function public.fahrzeug_buchung_info(uuid) from public;
grant execute on function public.fahrzeug_buchung_info(uuid) to anon, authenticated;

commit;

-- Prüf-Abfrage: 1 Funktion, Text enthält faehrt_selbst
select count(*) as funktion, bool_and(pg_get_functiondef(oid) like '%faehrt_selbst%') as regel_drin
  from pg_proc where pronamespace = 'public'::regnamespace and proname = 'fahrzeug_buchung_info';
