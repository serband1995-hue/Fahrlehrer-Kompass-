-- Rückweg zu 20261225_t5_01_testfahrt_orte.sql. ACHTUNG: löscht alle gespeicherten Orte, Nachweise bleiben.
-- Vorher pruefungs_testfahrt_ort_tage() auf 0 stellen und die App lassen, wie sie ist: Eine App vor v221 räumt Orte und Linie, die noch im Handy liegen, nicht mehr weg. Muss VOR dem Rückweg von t1_01 laufen (die Orte hängen an den Testfahrten). Zweimal ausführbar.
begin;
set local lock_timeout = '5s';
do $$ begin
  if to_regprocedure('public.pruefungs_testfahrt_regeln()') is null then raise exception 'T5: 20261224_t1_01 fehlt, hier gibt es nichts zurückzunehmen'; end if;
end $$;
do $$ begin if to_regnamespace('cron') is not null then perform cron.unschedule(jobid) from cron.job where jobname = 'pruefungs-testfahrt-orte-aufraeumen'; end if; end $$;
do $w24$
begin
  if to_regprocedure('public.w24_ausgenommen()') is null then return; end if;
  execute format('create or replace function public.w24_ausgenommen() returns text[] language sql immutable set search_path to ''public'' as %L',
    format('select %L::text[]', array(select x from unnest(public.w24_ausgenommen()) x where x <> 'pruefungs_testfahrt_orte')));
end $w24$;

create or replace function public.pruefungs_testfahrt_stand() returns jsonb
 language sql stable security definer set search_path to 'public'
as $function$ select jsonb_build_object('an', public.pruefungs_testfahrt_fuer_alle() or coalesce(public.is_super_admin(auth.uid()), false), 'regeln', public.pruefungs_testfahrt_regeln(), 'jahre', public.pruefungs_testfahrt_jahre()) $function$;
revoke all on function public.pruefungs_testfahrt_stand() from public, anon, authenticated;
grant execute on function public.pruefungs_testfahrt_stand() to authenticated;

drop function if exists public.pruefungs_testfahrt_orte_speichern(uuid, jsonb);
drop function if exists public.pruefungs_testfahrt_orte_lesen(uuid);
drop function if exists public.pruefungs_testfahrt_orte_loeschen(uuid);
drop function if exists public.pruefungs_testfahrt_orte_aufraeumen();
drop function if exists public.pruefungs_testfahrt_ort_darf(public.pruefungs_testfahrten);
drop function if exists public.pruefungs_testfahrt_ort_schueler_da(public.pruefungs_testfahrten);
drop function if exists public.pruefungs_testfahrt_ort_bis(timestamptz);
drop table if exists public.pruefungs_testfahrt_orte;
drop function if exists public.pruefungs_testfahrt_ort_tage();
commit;
notify pgrst, 'reload schema';
