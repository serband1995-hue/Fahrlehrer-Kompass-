-- Rückweg zu 20261224_t2_01_pruefungsreife_bestaetigung.sql. Bricht ab, solange es Bestätigungen gibt (Aufbewahrung): erst sichern, dann bewusst von Hand löschen.
begin;
do $$ declare n integer; begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'pruefungs_testfahrten' and column_name = 'ausbildung_ende') then
    raise exception 'Zuerst den Rückweg von Teil 3 ausführen (20261224_t3_01_rueckweg.sql).'; end if;
  if to_regclass('public.pruefungsreife_bestaetigungen') is null then return; end if;
  execute 'select count(*) from public.pruefungsreife_bestaetigungen' into n;
  if n > 0 then raise exception 'Es gibt % Bestätigungen. Bitte zuerst sichern.', n; end if;
end $$;
do $w24$
begin
  if to_regprocedure('public.w24_tabellen_liste()') is null or to_regprocedure('public.w24_privat_tabellen()') is null then return; end if;
  execute regexp_replace(pg_get_functiondef('public.w24_tabellen_liste()'::regprocedure), '\(92, ''pruefungsreife_bestaetigungen'', ''fs'', ''fahrschule_id'', ''anhaengen''\),\s*', '');
  execute format('create or replace function public.w24_privat_tabellen() returns text[] language sql immutable set search_path to ''public'' as %L',
    format('select %L::text[]', array(select x from unnest(public.w24_privat_tabellen()) x where x <> 'pruefungsreife_bestaetigungen')));
  if to_regprocedure('public.w24_backup_inhalt(uuid)') is not null then
    execute regexp_replace(pg_get_functiondef('public.w24_backup_inhalt(uuid)'::regprocedure), '  if tab \? ''pruefungsreife_bestaetigungen'' then.*?end if; -- T2\n', ''); end if;
end $w24$;
drop function if exists public.pruefungsreife_bestaetigen(uuid, boolean, jsonb);
drop function if exists public.pruefungsreife_zurueckziehen(uuid, text);
drop function if exists public.pruefungsreife_darf(uuid);
drop table if exists public.pruefungsreife_bestaetigungen;
drop function if exists public.pruefungsreife_fest();
-- Aufräumen wieder wie in Teil 1
create or replace function public.pruefungs_testfahrten_aufraeumen() returns integer
 language plpgsql security definer set search_path to 'public'
as $function$
declare n integer;
begin
  delete from public.pruefungs_testfahrten t
   where (t.ende at time zone 'Europe/Berlin' < date_trunc('year', now() at time zone 'Europe/Berlin') - make_interval(years => public.pruefungs_testfahrt_jahre())
          and not exists (select 1 from public.schueler s where s.id = t.schueler_id and s.status = 'aktiv'))
      or (t.ergebnis = 'runde' and not exists (select 1 from public.schueler s where s.id = t.schueler_id));
  get diagnostics n = row_count; return n;
end $function$;
commit;
notify pgrst, 'reload schema';
