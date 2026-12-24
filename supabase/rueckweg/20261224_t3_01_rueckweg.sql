-- Rückweg zu 20261224_t3_01_testfahrt_freigabe.sql (vor dem Rückweg von Teil 2 ausführen).
-- Stufe 1 geht immer: App-Funktion und Auslöser am Schüler weg. Das Aufräumen von Teil 3 bleibt und trägt fehlende Enden nachts nach.
begin;
set local lock_timeout = '5s';
drop function if exists public.pruefungsreife_stand(text);
drop trigger if exists trg_ptf_schueler_wechsel on public.schueler;
commit;
notify pgrst, 'reload schema';

-- Stufe 2: ganz zurück auf Teil 2. Bricht ab, solange ein gemerktes Ende gebraucht wird: Ohne das Datum würden Nachweise zu früh gelöscht. Dann bleibt es bei Stufe 1, das ist ein guter Stand.
begin;
do $$ declare n integer := 0; begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'pruefungs_testfahrten' and column_name = 'ausbildung_ende') then
    execute 'select count(*) from public.pruefungs_testfahrten where ausbildung_ende is not null and ergebnis = ''reif''' into n; end if;
  if n > 0 then raise exception 'Stufe 1 ist erledigt. Stufe 2 geht nicht: % Nachweise brauchen das gemerkte Ende der Ausbildung.', n; end if;
end $$;
create or replace function public.pruefungs_testfahrt_fest() returns trigger language plpgsql set search_path to 'public'
as $function$ begin raise exception 'Eine gespeicherte Prüfungstestfahrt kann nicht mehr geändert werden.' using errcode = '22023'; end $function$;
create or replace function public.pruefungs_testfahrt_schueler_weg() returns trigger
 language plpgsql security definer set search_path to 'public'
as $function$ begin delete from public.pruefungs_testfahrten where schueler_id = old.id and ergebnis = 'runde'; return null; end $function$;
create or replace function public.pruefungs_testfahrten_aufraeumen() returns integer
 language plpgsql security definer set search_path to 'public'
as $function$
declare n integer;
begin
  delete from public.pruefungs_testfahrten t
   where (greatest((t.ende at time zone 'Europe/Berlin')::date, (select max((x.ende at time zone 'Europe/Berlin')::date) from public.pruefungs_testfahrten x where x.schueler_id = t.schueler_id and x.fahrschule_id = t.fahrschule_id),
                   (select max((b.bestaetigt_am at time zone 'Europe/Berlin')::date) from public.pruefungsreife_bestaetigungen b where b.schueler_id = t.schueler_id and b.fahrschule_id = t.fahrschule_id),
                   (select case when s.praxis_bestanden_am >= (t.ende at time zone 'Europe/Berlin')::date then s.praxis_bestanden_am else s.inaktiv_seit end from public.schueler s where s.id = t.schueler_id and s.fahrschule_id = t.fahrschule_id))
            < (date_trunc('year', now() at time zone 'Europe/Berlin') - make_interval(years => public.pruefungs_testfahrt_jahre()))::date
          and not exists (select 1 from public.schueler s where s.id = t.schueler_id and s.status = 'aktiv' and s.inaktiv_seit is null))
      or (t.ergebnis = 'runde' and not exists (select 1 from public.schueler s where s.id = t.schueler_id));
  get diagnostics n = row_count; return n;
end $function$;
create or replace function public.pruefungs_testfahrt_loeschen(p_id uuid) returns boolean
 language plpgsql security definer set search_path to 'public'
as $function$
declare t public.pruefungs_testfahrten;
begin
  select * into t from public.pruefungs_testfahrten where id = p_id for update;
  if not found then return false; end if;
  if not (coalesce(public.zm_darf(t.fahrschule_id), false) or exists (select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true) and p.id = t.fahrlehrer_id and p.fahrschule_id = t.fahrschule_id and p.rolle in ('fahrlehrer', 'fahrschule_admin'))) then
    raise exception 'Diese Testfahrt darfst du nicht löschen.' using errcode = '42501'; end if;
  if t.ergebnis <> 'runde' then raise exception 'Ein unterschriebener Nachweis muss % Jahre bleiben und kann nicht gelöscht werden.', public.pruefungs_testfahrt_jahre() using errcode = '22023'; end if;
  delete from public.pruefungs_testfahrten where id = p_id;
  insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, geaendert_von, grund)
  values (t.fahrschule_id, 'pruefungs_testfahrten', p_id::text, 'endgueltig_geloescht', auth.uid(), 'Testfahrt ohne Nachweis gelöscht');
  return true;
end $function$;
drop function if exists public.pruefungs_testfahrt_hebt_auf(text, uuid, text, timestamptz);
alter table public.pruefungs_testfahrten drop column if exists ausbildung_ende;
commit;
notify pgrst, 'reload schema';
