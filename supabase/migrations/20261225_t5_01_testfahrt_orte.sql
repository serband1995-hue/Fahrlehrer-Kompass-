-- Prüfungstestfahrt, Teil 5 (25.12.2026): Ort je angetippter Stelle, getrennt vom Nachweis und nur 30 Tage lang. App: testfahrt.js, testfahrt-gps.js, testfahrt-gps-kern.js.
-- Projekt: oectrvkjunntzsggyhxv (Kompass). NIE im Akademie-Projekt ausführen. Wiederholbar. Rückweg: supabase/rueckweg/20261225_t5_01_rueckweg.sql
-- Braucht 20261224_t1_01, 20261224_t3_01 und 20261225_t4_01. Neu gefasst wird nur pruefungs_testfahrt_stand() (dazu ort_tage), sonst kommt nur Neues hinzu.
-- Wird 20261224_t1_01 noch einmal eingespielt: danach t2_01, t3_01, t4_01 und diese Datei (sonst fehlt der App ort_tage und GPS bleibt aus).
-- Auf den Server kommen nur die Orte der Stellen, nie die gefahrene Linie. Der Nachweis (pruefungs_testfahrten) bleibt unberührt und enthält nie einen Ort.
-- Wer sieht Orte: Fahrlehrer der Fahrt, jetziger Fahrlehrer des Schülers, Super-Admin. Leitung und Büro NICHT (Leitung nur, wenn sie selbst einer der beiden Fahrlehrer ist).
-- Solange pruefungs_testfahrt_fuer_alle() aus ist: nur Super-Admin. Der Schalter bleibt unberührt.
-- Gelöscht wird dreifach: täglich um 03:53, bei jedem Speichern, und Lesen zeigt Abgelaufenes nie. Schüler gelöscht oder gewechselt: sofort unsichtbar, spätestens in der Nacht gelöscht.
-- Bewusst ohne Auslöser auf schueler und ohne Zugriffsregel: An die Tabelle kommt niemand direkt, nur über die Funktionen unten („RLS ohne Policy“ ist gewollt).
-- Wird t1_01, t4_01 oder t5_01 noch einmal eingespielt: danach IMMER auch 20261225_t6_01 (nach t4_01 allein lehnt der Server Fahrten mit Fehlerpunkten ab, obwohl die App sie anbietet).
begin;
set local lock_timeout = '5s'; -- lieber abbrechen und noch einmal, als alle warten lassen
do $$ begin
  if to_regclass('public.pruefungs_testfahrten') is null then raise exception 'T5: zuerst 20261224_t1_01 einspielen'; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'pruefungs_testfahrten' and column_name = 'ausbildung_ende') then
    raise exception 'T5: zuerst 20261224_t2_01 und 20261224_t3_01 einspielen'; end if;
  if strpos(pg_get_functiondef('public.pruefungs_testfahrt_speichern(jsonb)'::regprocedure), '''ort''') = 0 then raise exception 'T5: zuerst 20261225_t4_01 einspielen'; end if;
end $$;

-- EINZIGE Stelle der Frist, in Tagen ab Ende der Fahrt. 0 = Orte aus.
create or replace function public.pruefungs_testfahrt_ort_tage() returns integer language sql immutable set search_path to 'public' as $$ select 30 $$;

-- Eine Zeile je Fahrt. Bewusst KEINE Spalten für Schüler, Fahrschule, Lehrer, Name oder Zeit.
create table if not exists public.pruefungs_testfahrt_orte (
  testfahrt_id uuid primary key references public.pruefungs_testfahrten(id) on delete cascade,
  orte jsonb not null check (jsonb_typeof(orte) = 'array' and jsonb_array_length(orte) <= 300)  -- [{n, lat, lon}]; [] = von Hand gelöscht
);
alter table public.pruefungs_testfahrt_orte enable row level security;
revoke all on public.pruefungs_testfahrt_orte from public, anon, authenticated;

-- Für die App: darf dieses Konto, welche Dauer gilt gerade, und wie lange gibt es Orte? (Fassung aus Teil 1, dazu ort_tage und fuer_alle)
create or replace function public.pruefungs_testfahrt_stand() returns jsonb
 language sql stable security definer set search_path to 'public'
as $function$ select jsonb_build_object('an', public.pruefungs_testfahrt_fuer_alle() or coalesce(public.is_super_admin(auth.uid()), false), 'regeln', public.pruefungs_testfahrt_regeln(), 'jahre', public.pruefungs_testfahrt_jahre(), 'ort_tage', public.pruefungs_testfahrt_ort_tage(), 'fuer_alle', public.pruefungs_testfahrt_fuer_alle()) $function$;

-- Wer darf die Orte dieser Fahrt sehen? EINZIGE Stelle dafür. Nicht zm_darf oder pruefungs_testfahrt_lesbar nehmen: Beide lassen Büro und Leitung zu.
create or replace function public.pruefungs_testfahrt_ort_darf(t public.pruefungs_testfahrten) returns boolean
 language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(public.is_super_admin(auth.uid()), false) or (public.pruefungs_testfahrt_fuer_alle() and exists (
    select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true) and p.fahrschule_id = t.fahrschule_id and p.rolle in ('fahrlehrer', 'fahrschule_admin')
       and (p.id = t.fahrlehrer_id or exists (select 1 from public.schueler s where s.id = t.schueler_id and s.fahrschule_id = t.fahrschule_id and s.fahrlehrer_id = p.id))));
$function$;

-- Zeigt und behält Orte nur, solange es den Schüler in der Fahrschule der Fahrt noch gibt. Eine Stelle für Speichern, Lesen und Aufräumen.
create or replace function public.pruefungs_testfahrt_ort_schueler_da(t public.pruefungs_testfahrten) returns boolean
 language sql stable security definer set search_path to 'public'
as $function$ select exists (select 1 from public.schueler s where s.id = t.schueler_id and s.fahrschule_id = t.fahrschule_id and s.status is distinct from 'geloescht') $function$;

-- Ab diesem Zeitpunkt sind die Orte der Fahrt weg. In Stunden gerechnet, damit die Zeitumstellung nichts verschiebt (die App rechnet genauso).
create or replace function public.pruefungs_testfahrt_ort_bis(p_ende timestamptz) returns timestamptz
 language sql stable set search_path to 'public'
as $function$ select case when public.pruefungs_testfahrt_ort_tage() > 0 then p_ende + make_interval(hours => 24 * public.pruefungs_testfahrt_ort_tage()) else '-infinity'::timestamptz end $function$;

create or replace function public.pruefungs_testfahrt_orte_aufraeumen() returns integer
 language plpgsql security definer set search_path to 'public'
as $function$
declare n integer;
begin
  delete from public.pruefungs_testfahrt_orte o where not exists (
    select 1 from public.pruefungs_testfahrten t where t.id = o.testfahrt_id and public.pruefungs_testfahrt_ort_bis(t.ende) >= now() and public.pruefungs_testfahrt_ort_schueler_da(t));
  get diagnostics n = row_count; return n;
end $function$;

-- Orte einer schon gespeicherten Fahrt, einmalig. In Fehlertexten steht nie ein Ort.
create or replace function public.pruefungs_testfahrt_orte_speichern(p_id uuid, p_orte jsonb) returns jsonb
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  ich public.profiles; t public.pruefungs_testfahrten; x jsonb; stellen text[]; gesehen text[] := '{}'; sauber jsonb := '[]'; n integer; gut boolean;
  ungueltig constant text := 'Die Orte der Fahrt sind ungültig.';
begin
  select * into ich from public.profiles where id = auth.uid() and coalesce(aktiv, true) and rolle in ('fahrlehrer', 'fahrschule_admin', 'super_admin');
  if not found then raise exception 'Prüfungstestfahrten speichert nur der Fahrlehrer.' using errcode = '42501'; end if;
  if not (public.pruefungs_testfahrt_fuer_alle() or ich.rolle = 'super_admin') then raise exception 'Die Prüfungstestfahrt ist noch nicht freigegeben.' using errcode = '42501'; end if;

  select * into t from public.pruefungs_testfahrten where id = p_id for key share; -- wird sie gerade gelöscht, warten
  if not found then
    if exists (select 1 from public.aenderungsprotokoll a where a.tabelle = 'pruefungs_testfahrten' and a.datensatz_id = p_id::text and a.feld = 'endgueltig_geloescht') then
      return jsonb_build_object('ok', true, 'neu', false, 'grund', 'geloescht'); end if;
    -- eigener Code: Der Nachweis kann noch unterwegs sein, die App versucht es dann später wieder
    raise exception 'Die Testfahrt ist noch nicht gespeichert.' using errcode = 'P0002';
  end if;
  if t.fahrlehrer_id <> ich.id then raise exception 'Das ist nicht deine Testfahrt.' using errcode = '42501'; end if;
  if public.pruefungs_testfahrt_ort_bis(t.ende) < now() then return jsonb_build_object('ok', true, 'neu', false, 'grund', 'abgelaufen'); end if; -- ab Fahrtende, nie ab Hochladen
  if not public.pruefungs_testfahrt_ort_schueler_da(t) then return jsonb_build_object('ok', true, 'neu', false, 'grund', 'schueler_weg'); end if;

  if jsonb_typeof(p_orte) is distinct from 'array' then raise exception '%', ungueltig using errcode = '22023'; end if;
  if jsonb_array_length(p_orte) not between 1 and 300 then raise exception '%', ungueltig using errcode = '22023'; end if;
  select coalesce(array_agg(e.v ->> 'n'), '{}') into stellen from jsonb_array_elements(t.eintraege) e(v) where e.v ->> 'k' = 'ort';
  for x in select * from jsonb_array_elements(p_orte) loop
    -- Schritt für Schritt (case), damit nie ein Text in eine Zahl gewandelt wird und in der Meldung landet
    gut := case when jsonb_typeof(x) <> 'object' then false
                when (select count(*) from jsonb_object_keys(x)) <> 3 or not x ?& array['n', 'lat', 'lon'] then false
                when jsonb_typeof(x -> 'n') <> 'number' or jsonb_typeof(x -> 'lat') <> 'number' or jsonb_typeof(x -> 'lon') <> 'number' then false
                when (x ->> 'n') !~ '^([1-9][0-9]?|[12][0-9]{2}|300)$' then false
                when (x ->> 'n') = any (gesehen) or not (x ->> 'n') = any (stellen) then false
                else (x ->> 'lat')::numeric between -90 and 90 and (x ->> 'lon')::numeric between -180 and 180 end;
    if not gut then raise exception '%', ungueltig using errcode = '22023'; end if;
    gesehen := gesehen || (x ->> 'n');
    sauber := sauber || jsonb_build_object('n', x -> 'n', 'lat', round((x ->> 'lat')::numeric, 5), 'lon', round((x ->> 'lon')::numeric, 5));
  end loop;

  insert into public.pruefungs_testfahrt_orte (testfahrt_id, orte) values (t.id, sauber) on conflict (testfahrt_id) do nothing; -- auch nach „von Hand gelöscht“ kommt nichts nach
  get diagnostics n = row_count;
  perform public.pruefungs_testfahrt_orte_aufraeumen();
  return jsonb_build_object('ok', true, 'neu', n > 0);
end $function$;

-- stand: da | leer | abgelaufen | gesperrt. „gesperrt“ ist eine Antwort für alles (unbekannt, kein Recht, Schalter aus) und verrät nichts.
create or replace function public.pruefungs_testfahrt_orte_lesen(p_id uuid) returns jsonb
 language plpgsql stable security definer set search_path to 'public'
as $function$
declare t public.pruefungs_testfahrten; tage constant integer := public.pruefungs_testfahrt_ort_tage(); v_bis timestamptz; v_orte jsonb;
begin
  select * into t from public.pruefungs_testfahrten where id = p_id;
  if not found or not public.pruefungs_testfahrt_ort_darf(t) then return jsonb_build_object('stand', 'gesperrt', 'tage', tage); end if;
  v_bis := public.pruefungs_testfahrt_ort_bis(t.ende);
  if v_bis < now() then return jsonb_build_object('stand', 'abgelaufen', 'tage', tage, 'bis', case when tage > 0 then v_bis end, 'orte', '[]'::jsonb); end if;
  -- dieselbe Bedingung wie im Aufräumen: Lesen zeigt nie, was das Aufräumen löschen würde
  if public.pruefungs_testfahrt_ort_schueler_da(t) then select o.orte into v_orte from public.pruefungs_testfahrt_orte o where o.testfahrt_id = t.id; end if;
  v_orte := coalesce(v_orte, '[]'::jsonb);
  return jsonb_build_object('stand', case when v_orte = '[]'::jsonb then 'leer' else 'da' end, 'tage', tage, 'bis', v_bis, 'orte', v_orte);
end $function$;

-- Vorzeitig löschen: Fahrlehrer der Fahrt und Super-Admin. Die leere Liste bleibt als Sperre stehen, damit ein wartendes Handy nichts nachlegt. Der Nachweis bleibt.
create or replace function public.pruefungs_testfahrt_orte_loeschen(p_id uuid) returns boolean
 language plpgsql security definer set search_path to 'public'
as $function$
declare t public.pruefungs_testfahrten;
begin
  select * into t from public.pruefungs_testfahrten where id = p_id for key share;
  if not found then return false; end if;
  if not (public.pruefungs_testfahrt_ort_darf(t) and (t.fahrlehrer_id = auth.uid() or coalesce(public.is_super_admin(auth.uid()), false))) then
    raise exception 'Die Orte dieser Testfahrt darfst du nicht löschen.' using errcode = '42501'; end if;
  insert into public.pruefungs_testfahrt_orte (testfahrt_id, orte) values (t.id, '[]') on conflict (testfahrt_id) do update set orte = '[]';
  return true;
end $function$;

revoke all on function public.pruefungs_testfahrt_ort_tage(), public.pruefungs_testfahrt_stand(), public.pruefungs_testfahrt_ort_darf(public.pruefungs_testfahrten), public.pruefungs_testfahrt_ort_schueler_da(public.pruefungs_testfahrten),
  public.pruefungs_testfahrt_ort_bis(timestamptz), public.pruefungs_testfahrt_orte_aufraeumen(), public.pruefungs_testfahrt_orte_speichern(uuid, jsonb), public.pruefungs_testfahrt_orte_lesen(uuid), public.pruefungs_testfahrt_orte_loeschen(uuid)
  from public, anon, authenticated;
grant execute on function public.pruefungs_testfahrt_stand(), public.pruefungs_testfahrt_orte_speichern(uuid, jsonb), public.pruefungs_testfahrt_orte_lesen(uuid), public.pruefungs_testfahrt_orte_loeschen(uuid) to authenticated;

do $cron$
begin
  if to_regnamespace('cron') is null then raise notice 'T5: pg_cron fehlt – kein Zeitplan'; return; end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'pruefungs-testfahrt-orte-aufraeumen';
  perform cron.schedule('pruefungs-testfahrt-orte-aufraeumen', '53 3 * * *', 'select public.pruefungs_testfahrt_orte_aufraeumen()');
end $cron$;

-- ===== Sicherung (W24): Orte bewusst NICHT sichern, sonst lebten sie dort länger als 30 Tage =====
do $w24$
begin
  if to_regprocedure('public.w24_ausgenommen()') is null then raise notice 'T5: Sicherung (W24) fehlt'; return; end if;
  if 'pruefungs_testfahrt_orte' = any (public.w24_ausgenommen()) then return; end if;
  execute format('create or replace function public.w24_ausgenommen() returns text[] language sql immutable set search_path to ''public'' as %L',
    format('select %L::text[]', (select array_agg(distinct x order by x) from unnest(public.w24_ausgenommen() || array['pruefungs_testfahrt_orte']) x)));
end $w24$;
commit;
notify pgrst, 'reload schema';

-- Prüf-Abfrage (von hier bis zum Ende zusammen ausführen; die beiden Helfer gelten nur für diese Verbindung). zeitplan und sicherung_aus MÜSSEN true sein.
create or replace function pg_temp.t5_zeitplan() returns boolean language plpgsql as $$ declare r boolean; begin
  if to_regclass('cron.job') is null then return false; end if;
  execute 'select exists (select 1 from cron.job where jobname = ''pruefungs-testfahrt-orte-aufraeumen'')' into r; return r; end $$;
create or replace function pg_temp.t5_sicherung_aus() returns boolean language plpgsql as $$ declare r boolean; begin
  if to_regprocedure('public.w24_ausgenommen()') is null then return false; end if;
  execute 'select ''pruefungs_testfahrt_orte'' = any (public.w24_ausgenommen())' into r; return r; end $$;
select (public.pruefungs_testfahrt_stand() ->> 'ort_tage')::integer as ort_tage,
       has_function_privilege('authenticated', 'public.pruefungs_testfahrt_orte_lesen(uuid)', 'execute') as app_darf_lesen,
       has_function_privilege('anon', 'public.pruefungs_testfahrt_orte_lesen(uuid)', 'execute') as anon_false,
       (select relrowsecurity from pg_class where oid = 'public.pruefungs_testfahrt_orte'::regclass) and not has_table_privilege('authenticated', 'public.pruefungs_testfahrt_orte', 'select') as tabelle_zu,
       pg_temp.t5_sicherung_aus() as sicherung_aus, pg_temp.t5_zeitplan() as zeitplan, public.pruefungs_testfahrt_fuer_alle() as fuer_alle;
