-- Rückweg zu 20261222_r3_t1_01_rechnungen.sql
-- Schnellster Rückweg ohne Datenbank: in buero-rechnungen.js RECHNUNGEN_LIVE = false (dann ist nichts sichtbar).
-- Sind schon Rechnungen ausgestellt, wird NICHTS gelöscht (Aufbewahrungspflicht § 147 AO / § 14b UStG): das Skript bricht ab.
do $r$
begin
  if to_regclass('public.rechnungen') is not null then
    if exists (select 1 from public.rechnungen where status = 'ausgestellt') then
      raise exception 'Es gibt ausgestellte Rechnungen: Tabellen bleiben (Aufbewahrungspflicht). Nur die Oberfläche abschalten.';
    end if;
  end if;
  if to_regnamespace('cron') is not null then perform cron.unschedule(jobid) from cron.job where jobname = 'rechnung-papierkorb-leeren'; end if;
end $r$;
drop function if exists public.rechnung_papierkorb_leeren();
drop function if exists public.rechnung_stornieren(uuid, text);
drop function if exists public.rechnung_ausstellen(uuid, timestamptz);
drop function if exists public.rechnung_ausstellen(uuid);
drop table if exists public.rechnungen;
drop function if exists public.rechnung_nummer_text(text, integer, integer);
drop function if exists public.rechnung_nummer_nehmen(uuid, integer);
drop function if exists public.rechnungen_schutz();
drop table if exists public.rechnung_zaehler;
drop table if exists public.rechnung_einstellungen;
