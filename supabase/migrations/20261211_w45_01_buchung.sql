-- W45 (Fehlersuche 06.12.2026, 🗣 Serband „Ja alles reparieren“): Online-Buchung absichern.
-- 1) public_bookings bekommt vier Spalten (alle dürfen leer sein, alte Zeilen bleiben unverändert):
--    kontakt_email   – E-Mail klein geschrieben (Grenze „3 offene Termine je Kontakt“ jetzt über ALLE Fahrlehrer)
--    kontakt_telefon – Telefon nur Ziffern, +49 → 0 (gleiche Grenze)
--    ip_hash         – Schlüssel-Hash der IP (HMAC in der Edge Function, nie die IP selbst) für „höchstens 8/Stunde, 20/Tag je Anschluss“
--    absage_mail_offen – Absage-Mail an den Schüler ging nicht raus; der stündliche Lauf send_reminders holt sie nach
--    Indizes nur für die Zählungen. Kein Recht für anon/authenticated dazu (Schreiben macht nur die Edge Function mit Service-Key).
-- 2) fahrzeug_buchung_info: Autos mit Fuhrpark-Status „verkauft“ (W44) sind nicht mehr buchbar (wie „entfernt“);
--    Fahrlehrer einer abgeschalteten Fahrschule (fahrschulen.aktiv = false) werden nicht mehr angeboten – gleiche Regel wie
--    getFahrlehrerId in public-booking. „ausgefallen“ bleibt buchbar (meist vorübergehend).
-- 3) ip_hash wird nach 30 Tagen geleert (Datensparsamkeit): eigene Funktion, läuft beim stündlichen send_reminders nicht mit –
--    darum hier als einmaliger Aufruf + Hinweis; die Hauptsitzung kann sie per pg_cron täglich einplanen (siehe unten, auskommentiert).
-- Reihenfolge: ERST diese Migration, DANN die Edge Function public-booking neu deployen. Die neue Edge Function läuft auch
-- ohne diese Migration (fällt auf das alte Verhalten zurück), die Migration schadet der alten Edge Function nicht.
-- Einmal ausführbar und wiederholbar. Rückweg: supabase/rueckweg/20261211_w45_01_rueckweg.sql
begin;

alter table public.public_bookings add column if not exists kontakt_email text;
alter table public.public_bookings add column if not exists kontakt_telefon text;
alter table public.public_bookings add column if not exists ip_hash text;
alter table public.public_bookings add column if not exists absage_mail_offen boolean not null default false;

create index if not exists public_bookings_kontakt_email_offen on public.public_bookings (kontakt_email) where status = 'bestaetigt' and kontakt_email is not null;
create index if not exists public_bookings_kontakt_telefon_offen on public.public_bookings (kontakt_telefon) where status = 'bestaetigt' and kontakt_telefon is not null;
create index if not exists public_bookings_ip_zeit on public.public_bookings (ip_hash, created_at) where ip_hash is not null;
create index if not exists public_bookings_absage_offen on public.public_bookings (datum) where absage_mail_offen;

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
     and coalesce(f.status, 'faehrt') <> 'verkauft' -- W45: verkauft = nicht mehr buchbar
     and not exists (select 1 from public.fahrschulen s where s.id = f.fahrschule_id and s.aktiv = false) -- W45: abgeschaltete Fahrschule
$function$;
revoke all on function public.fahrzeug_buchung_info(uuid) from public;
grant execute on function public.fahrzeug_buchung_info(uuid) to anon, authenticated;

-- IP-Schlüssel nach 30 Tagen leeren (nur Service-Rolle / Cron)
create or replace function public.buchung_ip_hash_aufraeumen()
 returns integer
 language sql
 security definer
 set search_path to 'public'
as $function$
  with x as (update public.public_bookings set ip_hash = null where ip_hash is not null and created_at < now() - interval '30 days' returning 1)
  select count(*)::int from x
$function$;
revoke all on function public.buchung_ip_hash_aufraeumen() from public, anon, authenticated;

commit;

select public.buchung_ip_hash_aufraeumen() as geleert;
-- Optional (pg_cron, falls eingeschaltet): select cron.schedule('buchung-ip-aufraeumen', '17 3 * * *', 'select public.buchung_ip_hash_aufraeumen()');

-- Prüf-Abfrage: 4 Spalten, Funktion kennt „verkauft“
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'public_bookings'
          and column_name in ('kontakt_email', 'kontakt_telefon', 'ip_hash', 'absage_mail_offen')) as spalten,
       (select bool_and(pg_get_functiondef(oid) like '%verkauft%') from pg_proc where pronamespace = 'public'::regnamespace and proname = 'fahrzeug_buchung_info') as verkauft_regel;
