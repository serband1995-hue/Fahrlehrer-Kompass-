-- Rückweg zu 20261223_r4_c_01_vertrag.sql. Bricht ab, solange es unterschriebene Verträge gibt (die dürfen nie still verschwinden).
do $$ begin
  if to_regclass('public.ausbildungsvertraege') is not null and exists (select 1 from public.ausbildungsvertraege where status = 'unterschrieben') then
    raise exception 'Es gibt unterschriebene Verträge: erst sichern.';
  end if;
end $$;
drop trigger if exists trg_vertrag_entwuerfe_weg on public.schueler;
drop function if exists public.vertrag_entwuerfe_weg();
drop function if exists public.vertrag_unterschrift_zurueck(uuid);
drop function if exists public.vertrag_unterschrieben(uuid, date, boolean);
drop function if exists public.vertrag_anlegen(text, text, jsonb);
drop table if exists public.ausbildungsvertraege;
drop function if exists public.ausbildungsvertrag_fest();
drop table if exists public.schueler_vertragsdaten;
drop function if exists public.vertragsdaten_schutz();
drop table if exists public.fahrschule_briefkopf;
notify pgrst, 'reload schema';
