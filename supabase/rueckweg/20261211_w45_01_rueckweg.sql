-- Rückweg zu 20261211_w45_01_buchung.sql: fahrzeug_buchung_info wie W37b, Aufräum-Funktion weg, Spalten weg.
-- VORHER: offene Nachhol-Mails prüfen (select id, datum from public.public_bookings where absage_mail_offen) – sie gehen mit der Spalte verloren.
-- Vorher die alte Edge Function public-booking deployen (die neue fällt ohne die Spalten zwar zurück, verliert aber die Grenzen).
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
                and not coalesce(p.ohne_app, false)
                and (p.rolle in ('fahrlehrer', 'super_admin') or (p.rolle = 'fahrschule_admin' and coalesce(p.faehrt_selbst, false)))
                and nullif(btrim(p.slug), '') is not null), '[]'::jsonb))
    from public.fahrschule_fahrzeuge f
   where f.id = p_fahrzeug and coalesce(f.aktiv, true)
$function$;
revoke all on function public.fahrzeug_buchung_info(uuid) from public;
grant execute on function public.fahrzeug_buchung_info(uuid) to anon, authenticated;
drop function if exists public.buchung_ip_hash_aufraeumen();
drop index if exists public.public_bookings_kontakt_email_offen;
drop index if exists public.public_bookings_kontakt_telefon_offen;
drop index if exists public.public_bookings_ip_zeit;
drop index if exists public.public_bookings_absage_offen;
alter table public.public_bookings drop column if exists kontakt_email;
alter table public.public_bookings drop column if exists kontakt_telefon;
alter table public.public_bookings drop column if exists ip_hash;
alter table public.public_bookings drop column if exists absage_mail_offen;
commit;
