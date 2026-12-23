-- Rückweg zu 20261223_r4_c_02_unterschrift.sql. Bricht ab, solange es digital unterschriebene oder widerrufene Verträge gibt (die dürfen nie still verschwinden).
-- Danach 20261223_r4_c_01_vertrag.sql noch einmal einspielen: das stellt vertrag_anlegen, vertrag_unterschrieben und ausbildungsvertrag_fest auf den Stand von C1.
do $$ begin
  if exists (select 1 from public.ausbildungsvertraege where weg <> 'papier' and (status = 'unterschrieben' or widerrufen_am is not null)) then
    raise exception 'Es gibt digital unterschriebene oder widerrufene Verträge: erst sichern.';
  end if;
end $$;
begin; -- alles oder nichts
delete from public.ausbildungsvertraege where weg <> 'papier'; -- offene und ersetzte Links (ihre Dateien kommen dabei auf die Lösch-Liste)
drop trigger if exists vertrag_datei_merken on public.ausbildungsvertraege;
drop function if exists public.vertrag_datei_merken();
drop function if exists public.vertrag_digital_starten(text, text, jsonb, text, text, text, text);
drop function if exists public.vertrag_link_neu(uuid);
drop function if exists public.vertrag_link_bis(text);
drop function if exists public.vertrag_abbrechen(uuid);
drop function if exists public.vertrag_unterschrift_speichern(text, text, boolean, text);
drop function if exists public.vertrag_widerrufen(text, text, text);
drop function if exists public.vertrag_anlegen(text, text, jsonb);
drop function if exists public.vertrag_unterschrieben(uuid, date, text);
drop function if exists public.vertrag_neu(text, text, jsonb, text, text);
drop function if exists public.vertrag_in_akte(uuid, date, text);
drop trigger if exists trg_ausbildungsvertrag_fest on public.ausbildungsvertraege;
drop table if exists public.vertrag_unterschriften;
drop function if exists public.vertrag_unterschrift_fest();
drop index if exists public.av_ein_offener;
create unique index av_ein_offener on public.ausbildungsvertraege (schueler_id) where status = 'gedruckt';
alter table public.ausbildungsvertraege drop constraint if exists ausbildungsvertraege_status_check, drop constraint if exists ausbildungsvertraege_weg_check;
alter table public.ausbildungsvertraege add constraint ausbildungsvertraege_status_check check (status in ('gedruckt', 'unterschrieben', 'ersetzt')), add constraint ausbildungsvertraege_weg_check check (weg in ('papier'));
create or replace function public.vertrag_entwuerfe_weg() returns trigger -- wie in C1: sonst ließe sich ohne die Spalte widerrufen_am kein Schüler mehr löschen
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  delete from public.ausbildungsvertraege where schueler_id = old.id and status <> 'unterschrieben';
  return old;
end $function$;
alter table public.ausbildungsvertraege drop column if exists akte_datum, drop column if exists pruefsumme, drop column if exists dokument_id, drop column if exists kopie_an, drop column if exists kopie_am,
  drop column if exists widerruf_bestaetigt_am, drop column if exists pdf_summe, drop column if exists widerrufen_am, drop column if exists widerruf_name, drop column if exists widerruf_email;
create or replace function public.sd_datei_loeschbar(p text) returns boolean
 language sql stable security definer set search_path to 'public'
as $function$
  select public.sd_pfad_fs(p) is not null and public.zm_darf(public.sd_pfad_fs(p))
    and (not exists (select 1 from public.schueler_dokumente d where d.pfad = p)
         or (public.sd_leitung(public.sd_pfad_fs(p)) and exists (select 1 from public.schueler_dokumente d where d.pfad = p and d.geloescht_am is not null)));
$function$;
do $w24$
begin
  if to_regprocedure('public.w24_tabellen_liste()') is null or to_regprocedure('public.w24_privat_tabellen()') is null then return; end if;
  execute regexp_replace(pg_get_functiondef('public.w24_tabellen_liste()'::regprocedure), '\(93, ''vertrag_unterschriften'', ''fs'', ''fahrschule_id'', ''anhaengen''\),\s*', '');
  execute format('create or replace function public.w24_privat_tabellen() returns text[] language sql immutable set search_path to ''public'' as %L',
    format('select %L::text[]', array(select x from unnest(public.w24_privat_tabellen()) x where x <> 'vertrag_unterschriften')));
end $w24$;
commit;
notify pgrst, 'reload schema';
