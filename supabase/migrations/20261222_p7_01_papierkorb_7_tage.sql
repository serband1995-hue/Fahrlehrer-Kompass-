-- P7 (22.12.2026) · Gelöscht ist gelöscht: höchstens 7 Tage im Papierkorb, dann endgültig weg. Ohne Ausnahme.
-- Entscheidung Serband 22.12.2026: gilt für alles im Papierkorb, bei Fahrstunden auch für gefahrene und unterschriebene
-- (bisher blieben die für immer im Archiv; auf § 31 FahrlG wurde hingewiesen). Die einstellbare Frist papierkorb.tage entfällt.
-- Rückweg: supabase/rueckweg/20261222_p7_01_rueckweg.sql (endgültig Gelöschtes kommt dadurch NICHT zurück).
--
--   papierkorb_leeren()                    Termine; täglich (Zeitplan) und beim Öffnen des Büro-Kalenders (nur eigene Fahrschule)
--   termine_endgueltig_loeschen(ids)       von Hand, einzeln oder mehrere; Büro, Leitung, Super-Admin; nur was im Papierkorb liegt
--   anmeldungen_endgueltig_loeschen(ids)   dasselbe für abgelehnte Online-Anmeldungen (samt Vertrag, on delete cascade)
--   termine_endgueltig_weg(ids)            sagt einem Handy, welche seiner Termine endgültig gelöscht sind (sonst legte ein Gerät, das
--                                          länger offline war und den Termin geändert hat, ihn wieder an)
--   papierkorb_rest_leeren()               Dokumente, abgelehnte Anmeldungen, Fuhrpark, von der Leitung entfernte Termine; nur Zeitplan
--   sd_datei_muell                         Merkliste: Dateien, deren Dokument-Zeile weg ist. Die Edge Function dokumente-aufraeumen
--                                          löscht sie über die Storage-Schnittstelle (direktes SQL auf storage.objects ist gesperrt).

-- ===== 1. Termine =====
create or replace function public.papierkorb_leeren()
 returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare
  fs uuid;
  n integer := 0;
  r record;
begin
  if auth.uid() is not null then
    -- Aufruf aus der Büro-Seite: nur die eigene Fahrschule, nur Büro/Leitung/Super-Admin
    if not (is_buero(auth.uid()) or is_fahrschule_admin(auth.uid()) or is_super_admin(auth.uid())) then return 0; end if;
    fs := my_fahrschule_id();
    if fs is null then return 0; end if; -- ohne eigene Fahrschule (z. B. Super-Admin) leert nur der tägliche Zeitplan alle
  end if;
  -- Je Stunde einzeln: hängt noch etwas an einer Stunde (Fremdschlüssel), bleibt sie liegen, der Rest wird trotzdem leer
  for r in
    select t.id, t.fahrschule_id, t.datum, t.von, t.bis from public.kalender_termine t
     where t.geloescht
       and t.geloescht_am < now() - interval '7 days'
       and (fs is null or t.fahrschule_id = fs)
     limit 5000
  loop
    begin
      delete from public.kalender_termine where id = r.id and geloescht and geloescht_am < now() - interval '7 days';
      if not found then continue; end if; -- gerade eben zurückgeholt
      if r.fahrschule_id is not null then
        insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
        values (r.fahrschule_id, 'kalender_termine', r.id, 'endgueltig_geloescht',
                coalesce(r.datum::text, '') || ' ' || coalesce(r.von, '') || '–' || coalesce(r.bis, ''), null, auth.uid(), null,
                'Papierkorb nach 7 Tagen geleert');
      end if;
      n := n + 1;
    exception when foreign_key_violation then null;
    end;
  end loop;
  return n;
end $function$;
revoke all on function public.papierkorb_leeren() from public, anon;
grant execute on function public.papierkorb_leeren() to authenticated;

create or replace function public.termine_endgueltig_loeschen(p_ids text[])
 returns text[] language plpgsql security definer set search_path to 'public'
as $function$
declare weg text[];
begin
  if auth.uid() is null then raise exception 'Bitte anmelden' using errcode = '42501'; end if;
  if coalesce(cardinality(p_ids), 0) > 1000 then raise exception 'Höchstens 1000 Termine auf einmal' using errcode = '22023'; end if;
  with d as (
    delete from public.kalender_termine t
     where t.id = any(p_ids) and t.geloescht and public.zm_darf(t.fahrschule_id)
       and (to_jsonb(t)->>'admin_entfernt_am') is null
    returning t.id, t.fahrschule_id, t.datum, t.von, t.bis
  ), p as (
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    select d.fahrschule_id, 'kalender_termine', d.id, 'endgueltig_geloescht',
           coalesce(d.datum::text, '') || ' ' || coalesce(d.von, '') || '–' || coalesce(d.bis, ''), null, auth.uid(), public.buero_bearbeiter(),
           'Von Hand endgültig gelöscht'
      from d
  )
  select coalesce(array_agg(d.id), '{}') into weg from d;
  return weg;
end $function$;
revoke all on function public.termine_endgueltig_loeschen(text[]) from public, anon;
grant execute on function public.termine_endgueltig_loeschen(text[]) to authenticated;

create or replace function public.termine_endgueltig_weg(p_ids text[])
 returns text[] language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(array_agg(distinct a.datensatz_id), '{}')
    from public.aenderungsprotokoll a
   where a.tabelle = 'kalender_termine' and a.feld = 'endgueltig_geloescht' and a.datensatz_id = any(p_ids)
     and a.fahrschule_id = public.my_fahrschule_id() and auth.uid() is not null
     and not exists (select 1 from public.kalender_termine t where t.id = a.datensatz_id);
$function$;
revoke all on function public.termine_endgueltig_weg(text[]) from public, anon;
grant execute on function public.termine_endgueltig_weg(text[]) to authenticated;

-- ===== 2. Abgelehnte Online-Anmeldungen von Hand =====
create or replace function public.anmeldungen_endgueltig_loeschen(p_ids uuid[])
 returns uuid[] language plpgsql security definer set search_path to 'public'
as $function$
declare weg uuid[];
begin
  if auth.uid() is null then raise exception 'Bitte anmelden' using errcode = '42501'; end if;
  with d as (
    delete from public.anmeldungen a where a.id = any(p_ids) and a.status = 'abgelehnt' and a.geloescht_am is not null and public.zm_darf(a.fahrschule_id)
    returning a.id
  ) select coalesce(array_agg(d.id), '{}') into weg from d;
  return weg;
end $function$;
revoke all on function public.anmeldungen_endgueltig_loeschen(uuid[]) from public, anon;
grant execute on function public.anmeldungen_endgueltig_loeschen(uuid[]) to authenticated;

-- ===== 3. Dateien zu endgültig gelöschten Dokumenten =====
-- Ohne fahrschule_id/schueler_id, damit die nächtliche Sicherung die Merkliste nicht mitnimmt. Niemand außer der Service-Rolle sieht sie.
create table if not exists public.sd_datei_muell (
  pfad text primary key,
  erfasst_am timestamptz not null default now()
);
alter table public.sd_datei_muell enable row level security;
revoke all on public.sd_datei_muell from public, anon, authenticated;
grant select, delete on public.sd_datei_muell to service_role;

create or replace function public.sd_datei_merken() returns trigger
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  insert into public.sd_datei_muell (pfad) values (old.pfad) on conflict (pfad) do nothing;
  return null;
end $function$;
revoke all on function public.sd_datei_merken() from public, anon, authenticated;
drop trigger if exists sd_datei_merken on public.schueler_dokumente;
create trigger sd_datei_merken after delete on public.schueler_dokumente for each row execute function public.sd_datei_merken();

-- ===== 4. Alles andere im Papierkorb: täglich, nur Zeitplan =====
create or replace function public.papierkorb_rest_leeren()
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare d integer; a integer; ff integer; fe integer; t integer; grenze timestamptz := now() - interval '7 days';
begin
  delete from public.schueler_dokumente where geloescht_am < grenze; get diagnostics d = row_count;
  delete from public.anmeldungen where status = 'abgelehnt' and geloescht_am < grenze; get diagnostics a = row_count;
  delete from public.fahrzeug_fristen where geloescht_am < grenze; get diagnostics ff = row_count;
  delete from public.fahrzeug_eintraege where geloescht_am < grenze; get diagnostics fe = row_count;
  with w as (
    delete from public.kalender_termine k where (to_jsonb(k)->>'admin_entfernt_am')::timestamptz < grenze returning k.id, k.fahrschule_id, k.datum, k.von, k.bis
  ), p as (
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    select w.fahrschule_id, 'kalender_termine', w.id, 'endgueltig_geloescht', coalesce(w.datum::text, '') || ' ' || coalesce(w.von, '') || '–' || coalesce(w.bis, ''),
           null, null, null, 'Von der Leitung entfernt, nach 7 Tagen gelöscht' from w where w.fahrschule_id is not null
  ) select count(*) into t from w;
  return jsonb_build_object('dokumente', d, 'anmeldungen', a, 'fristen', ff, 'eintraege', fe, 'entfernte_termine', t);
end $function$;
revoke all on function public.papierkorb_rest_leeren() from public, anon, authenticated;

-- ===== 5. Zeitplan (nur wo pg_cron, pg_net und Vault da sind) =====
do $plan$
begin
  if to_regnamespace('cron') is null then raise notice 'P7: pg_cron fehlt – kein Zeitplan'; return; end if;
  -- ersetzt den alten Auftrag (30 Tage, ohne Spur)
  perform cron.unschedule(jobid) from cron.job where jobname in ('fahrstunden-endgueltig-entfernen', 'papierkorb-rest-leeren', 'dokumente-dateien-entfernen');
  perform cron.schedule('papierkorb-rest-leeren', '23 3 * * *', 'select public.papierkorb_rest_leeren()');
  if to_regnamespace('net') is null or to_regnamespace('vault') is null then raise notice 'P7: pg_net oder Vault fehlt – Dateien werden nicht aufgeräumt'; return; end if;
  if not exists (select 1 from vault.secrets where name = 'dokumente_cron_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'dokumente_cron_secret', 'P7: Zeitplan ruft dokumente-aufraeumen');
  end if;
  perform cron.schedule('dokumente-dateien-entfernen', '35 * * * *', $c$
    select net.http_post(
      url := 'https://oectrvkjunntzsggyhxv.supabase.co/functions/v1/dokumente-aufraeumen',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'dokumente_cron_secret' limit 1)))
     where exists (select 1 from public.sd_datei_muell)
  $c$);
end $plan$;

-- ===== 6. Einstellung, die es nicht mehr gibt =====
delete from public.fahrschule_einstellungen where schluessel = 'papierkorb.tage';

-- Prüf-Abfrage
select position('7 days' in pg_get_functiondef('public.papierkorb_leeren()'::regprocedure)) > 0 as sieben_tage,
       position('storno' in pg_get_functiondef('public.papierkorb_leeren()'::regprocedure)) = 0 as ohne_ausnahme,
       has_function_privilege('anon', 'public.termine_endgueltig_loeschen(text[])', 'execute') as anon_loescht,
       has_function_privilege('authenticated', 'public.papierkorb_rest_leeren()', 'execute') as rest_offen,
       (select relrowsecurity from pg_class where oid = 'public.sd_datei_muell'::regclass) as muell_rls;
