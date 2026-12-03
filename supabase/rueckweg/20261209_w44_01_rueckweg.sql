-- Rückweg zu 20261209_w44_01_termin_fahrzeug_id.sql.
-- ACHTUNG Reihenfolge: zuerst Büro/App auf die Version davor (v174) zurück, dann diese Datei. Das Büro ab v175 schreibt
-- fahrzeug_id mit, solange es die Spalte in den geladenen Terminen sieht; nach dem Rückweg einmal neu laden.
-- Verloren geht nur die Verbindung Termin → Auto (fahrzeug_id). Der Text (fahrzeug) bleibt vollständig erhalten.
begin;
drop trigger if exists trg_fahrzeug_name_nachziehen on public.fahrschule_fahrzeuge;
drop function if exists public.fahrzeug_name_nachziehen();
drop trigger if exists trg_termin_d_fahrzeug on public.kalender_termine;
drop function if exists public.termin_fahrzeug_verbinden();
drop function if exists public.fahrzeug_id_aus_text(uuid, text);
drop function if exists public.fahrzeug_norm(text);

-- Belegung wie W34 (20261207_w34_01_fahrzeuge.sql), ohne fahrzeug_id
drop function if exists public.fs_fahrzeug_belegung(date, date);
create function public.fs_fahrzeug_belegung(p_von date, p_bis date)
 returns table (id text, datum date, von text, bis text, art text, fahrzeug text, fahrlehrer_id uuid, fahrlehrer_name text, eigen boolean)
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
declare fs uuid := public.k6_meine_fahrschule();
begin
  if fs is null or p_von is null or p_bis is null or p_bis < p_von or p_bis - p_von > 62 then return; end if;
  return query
  select t.id::text, t.datum::date, t.von::text, t.bis::text, coalesce(t.art, 'fahrstunde')::text, nullif(btrim(t.fahrzeug), '')::text, t.fahrlehrer_id,
         case when t.fahrlehrer_id is null then null else coalesce(nullif(btrim(p.name), ''), split_part(p.email, '@', 1), 'Fahrlehrer') end,
         (t.fahrlehrer_id = auth.uid())
    from public.kalender_termine t
    left join public.profiles p on p.id = t.fahrlehrer_id
   where t.fahrschule_id = fs
     and not coalesce(t.geloescht, false)
     and t.admin_entfernt_am is null
     and t.datum between p_von and p_bis
     and nullif(btrim(t.von), '') is not null and nullif(btrim(t.bis), '') is not null
     and not public.termin_art_nur_buero(t.art)
     and coalesce(t.status, '') not in ('abgebrochen', 'storniert', 'abgesagt')
   order by t.datum, t.von
   limit 5000;
end;
$function$;
revoke all on function public.fs_fahrzeug_belegung(date, date) from public, anon;
grant execute on function public.fs_fahrzeug_belegung(date, date) to authenticated;

drop index if exists public.kalender_termine_fahrzeug_id_idx;
alter table public.kalender_termine drop constraint if exists kalender_termine_fahrzeug_id_fkey;
alter table public.kalender_termine drop column if exists fahrzeug_id;
drop table if exists public.w44_zuordnung_lauf; -- Merkliste der einmaligen Zuordnung (scripts/sql/w44-2-zuordnung.sql), falls sie lief
commit;

-- Prüf-Abfrage: alles 0
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'kalender_termine' and column_name = 'fahrzeug_id') as spalte,
       (select count(*) from pg_trigger where tgname in ('trg_termin_d_fahrzeug', 'trg_fahrzeug_name_nachziehen')) as ausloeser,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('fahrzeug_norm', 'fahrzeug_id_aus_text', 'termin_fahrzeug_verbinden', 'fahrzeug_name_nachziehen')) as funktionen;
