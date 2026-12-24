-- Rückweg zu 20261224_t1_01_pruefungstestfahrt.sql. ACHTUNG: löscht alle Prüfungstestfahrten samt unterschriebener Nachweise.
-- Gibt es schon unterschriebene Nachweise, bricht er ab: erst sichern (Aufbewahrung 5 Jahre), dann bewusst von Hand löschen.
begin;
do $$ declare n integer; begin
  if to_regclass('public.pruefungs_testfahrten') is null then return; end if;
  execute 'select count(*) from public.pruefungs_testfahrten where ergebnis = ''reif''' into n;
  if n > 0 then raise exception 'Es gibt % unterschriebene Nachweise. Bitte zuerst sichern.', n; end if;
end $$;
do $$ begin if to_regnamespace('cron') is not null then perform cron.unschedule(jobid) from cron.job where jobname = 'pruefungs-testfahrten-aufraeumen'; end if; end $$;
do $w24$
begin
  if to_regprocedure('public.w24_tabellen_liste()') is null or to_regprocedure('public.w24_privat_tabellen()') is null then return; end if;
  execute regexp_replace(pg_get_functiondef('public.w24_tabellen_liste()'::regprocedure), '\(91, ''pruefungs_testfahrten'', ''fs'', ''fahrschule_id'', ''anhaengen''\),\s*', '');
  execute format('create or replace function public.w24_privat_tabellen() returns text[] language sql immutable set search_path to ''public'' as %L',
    format('select %L::text[]', array(select x from unnest(public.w24_privat_tabellen()) x where x <> 'pruefungs_testfahrten')));
  execute regexp_replace(replace(pg_get_functiondef('public.w24_backup_inhalt(uuid)'::regprocedure), ', ''pruefungs_testfahrten''] loop', '] loop'), '  if tab \? ''pruefungs_testfahrten'' then.*?end if; -- T1\n', '');
end $w24$;
drop trigger if exists trg_ptf_schueler_weg on public.schueler;
drop function if exists public.pruefungs_testfahrt_schueler_weg();
drop table if exists public.pruefungs_testfahrten;
drop function if exists public.pruefungs_testfahrt_fest();
drop function if exists public.pruefungs_testfahrt_speichern(jsonb);
drop function if exists public.pruefungs_testfahrt_loeschen(uuid);
drop function if exists public.pruefungs_testfahrten_aufraeumen();
drop function if exists public.pruefungs_testfahrt_stand();
drop function if exists public.pruefungs_testfahrt_lesbar(uuid, uuid, text);
drop function if exists public.pruefungs_testfahrt_regeln();
drop function if exists public.pruefungs_testfahrt_jahre();
drop function if exists public.pruefungs_testfahrt_fuer_alle();
commit;
notify pgrst, 'reload schema';
