-- Rückweg zu 20261223_r4_c_02_unterschrift.sql. Bricht ab, solange es digital unterschriebene Verträge gibt (die dürfen nie still verschwinden).
-- Danach 20261223_r4_c_01_vertrag.sql noch einmal einspielen: das stellt vertrag_anlegen, vertrag_unterschrieben und ausbildungsvertrag_fest auf den Stand von C1.
do $$ begin
  if exists (select 1 from public.ausbildungsvertraege where status = 'unterschrieben' and weg <> 'papier') then
    raise exception 'Es gibt digital unterschriebene Verträge: erst sichern.';
  end if;
end $$;
delete from public.ausbildungsvertraege where weg <> 'papier'; -- offene und ersetzte Links (ihre Dateien kommen dabei auf die Lösch-Liste)
drop trigger if exists vertrag_datei_merken on public.ausbildungsvertraege;
drop function if exists public.vertrag_datei_merken();
drop function if exists public.vertrag_digital_starten(text, text, jsonb, text, text, text, text);
drop function if exists public.vertrag_link_neu(uuid);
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
alter table public.ausbildungsvertraege drop column if exists akte_datum, drop column if exists pruefsumme, drop column if exists dokument_id, drop column if exists kopie_an, drop column if exists kopie_am,
  drop column if exists widerrufen_am, drop column if exists widerruf_name, drop column if exists widerruf_email;
notify pgrst, 'reload schema';
