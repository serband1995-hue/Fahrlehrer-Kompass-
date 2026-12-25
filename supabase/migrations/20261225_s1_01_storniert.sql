-- S1 (25.12.2026): Gefahrene und unterschriebene Fahrstunden bleiben beim Löschen als „storniert“ gespeichert
-- (Aufbewahrung § 31 Abs. 3 FahrlG). 🗣 Serband: „Ja, so bauen“.
--   * geloescht bleibt true (zählt nirgends), dazu das Kennzeichen storniert_am. Das setzt nur der Server.
--   * Antwort und Grund stehen in payload.storno: {grund, am, von, stattgefunden}. Ohne Antwort: im Zweifel behalten.
--   * Nur geplante Termine, Ausfälle und „hat nicht stattgefunden“ sind wie bisher nach 7 Tagen weg.
-- Rückweg: nur App und Büro auf die alte Fassung. Diese Datei BLEIBT eingespielt, alte Fassungen laufen damit.
-- Wer K7 (20261123_k7_01) oder P7 (20261222_p7_01) je erneut einspielt, muss danach diese Datei noch einmal einspielen,
-- sonst löscht der nächste Nachtlauf alles Stornierte.
begin;
set local lock_timeout = '5s';
do $$ begin
  if to_regprocedure('public.termine_endgueltig_weg(text[])') is null or to_regprocedure('public.sd_leitung(uuid)') is null then raise exception 'S1: zuerst P7 und R2/T4 einspielen'; end if;
  if to_regclass('public.theorie_teilnahme') is null then raise exception 'S1: Theorie-Tabelle fehlt'; end if;
end $$;

-- 1. Kennzeichen (leer erlaubt, ohne Vorgabe: alte Sicherungen kennen die Spalte nicht). Setzt nur der Server.
alter table public.kalender_termine add column if not exists storniert_am timestamptz;
create index if not exists kalender_termine_storniert_idx on public.kalender_termine (fahrschule_id, datum desc, id) where storniert_am is not null;

-- 2. Die Regel, an einer Stelle. p_am = Zeitpunkt des Löschens
create or replace function public.termin_ist_gefahren(t public.kalender_termine, p_am timestamptz) returns boolean
 language sql stable set search_path to 'public' as $f$
  select coalesce(coalesce(t.art, 'fahrstunde') in ('fahrstunde', 'sonder', 'nacht', 'schalt')
     and (coalesce(btrim(t.schueler_id), '') <> '' or coalesce(btrim(t.payload->>'name'), '') <> '')
     and coalesce(t.status, '') not in ('abgebrochen', 'nicht erschienen')
     and coalesce(t.payload->>'status', '') not in ('abgebrochen', 'nicht erschienen')
     and (t.datum < b.jetzt::date
          or (t.datum = b.jetzt::date and coalesce(case when t.von ~ '^([01]?\d|2[0-3]):[0-5]\d$' then t.von::time end <= b.jetzt::time, true))), false)
    from (select coalesce(p_am, now()) at time zone 'Europe/Berlin' as jetzt) b;
$f$;
create or replace function public.termin_muss_bleiben(t public.kalender_termine, p_am timestamptz) returns boolean
 language sql stable set search_path to 'public' as $f$
  select t.storniert_am is not null
      or coalesce(t.payload->>'signed', '') = 'true' or coalesce(jsonb_typeof(t.payload->'signaturUngueltig') = 'object', false)
      or (public.termin_ist_gefahren(t, p_am) and coalesce(t.payload->'storno'->>'stattgefunden', '') <> 'false');
$f$;

-- 3. Papierkorb-Auslöser (ersetzt die Fassung aus K7)
create or replace function public.termin_papierkorb() returns trigger
 language plpgsql security definer set search_path to 'public' as $f$
declare war boolean := false; g text;
begin
  if tg_op = 'UPDATE' then war := coalesce(old.geloescht, false); end if;
  if coalesce(new.geloescht, false) then
    if war then
      new.geloescht_am := coalesce(old.geloescht_am, now());
      -- Storniertes ist fest: Datum, Schüler, Inhalt bleiben. Sonst ließe sich die Frist mit einem alten Datum aushebeln.
      -- fahrzeug_id bleibt frei (wird beim Löschen eines Autos vom Fremdschlüssel geleert).
      if old.storniert_am is not null then
        new.datum := old.datum; new.von := old.von; new.bis := old.bis; new.art := old.art; new.status := old.status;
        new.schueler_id := old.schueler_id; new.fahrschule_id := old.fahrschule_id; new.fahrlehrer_id := old.fahrlehrer_id; new.payload := old.payload;
        new.id := old.id; new.admin_entfernt_am := old.admin_entfernt_am; -- sonst wäre sie für alle versteckt
      end if;
      if jsonb_typeof(old.payload->'storno') = 'object' then new.payload := coalesce(new.payload, '{}'::jsonb) || jsonb_build_object('storno', old.payload->'storno'); end if;
      new.storniert_am := coalesce(old.storniert_am, case when public.termin_muss_bleiben(old, old.geloescht_am) then new.geloescht_am end);
    else
      new.geloescht_am := now(); new.storniert_am := null;
      if public.termin_muss_bleiben(new, now()) then new.storniert_am := now();
      elsif tg_op = 'UPDATE' then
        -- im selben Schritt verschoben oder Unterschrift weggelassen; oder früher einmal unterschrieben
        if (public.termin_muss_bleiben(old, now()) and (coalesce(new.payload->'storno'->>'stattgefunden', '') <> 'false' or coalesce(old.payload->>'signed', '') = 'true' or jsonb_typeof(old.payload->'signaturUngueltig') = 'object'))
           or exists (select 1 from public.aenderungsprotokoll a where a.tabelle = 'kalender_termine' and a.datensatz_id = new.id and a.feld = 'signed' and 'true' in (a.alt, a.neu)) then new.storniert_am := now(); end if;
      end if;
    end if;
    if jsonb_typeof(new.payload->'storno') is distinct from 'object' and (new.storniert_am is not null or (not war and public.termin_ist_nachweis(new))) then
      g := nullif(left(coalesce(new.payload->>'korrekturGrund', ''), 300), '');
      new.payload := coalesce(new.payload, '{}'::jsonb) || jsonb_build_object('storno', jsonb_build_object('am', now(), 'grund', coalesce(g, 'ohne Grund'), 'automatisch', true));
    end if;
  else
    -- Zurückholen: Büro (Vermerk kommt in der Zeile mit) oder „Rückgängig“ in den ersten 24 Stunden
    -- (auch wenn das Handy so lange kein Netz hatte). Sonst still beim Alten lassen
    -- (altes Gerät, eingespieltes Backup): Ein Fehler würde das Hochladen aller anderen Termine stören.
    if war and old.storniert_am is not null and old.storniert_am < now() - interval '24 hours' and jsonb_typeof(new.payload->'storno') is distinct from 'object' then return old; end if;
    new.geloescht_am := null; new.storniert_am := null;
    if new.payload ? 'storno' then new.payload := new.payload - 'storno'; end if;
  end if;
  return new;
end $f$;

-- 4. Riegel: Kein DELETE nimmt so eine Stunde mit. Ausfiltern statt Fehler, damit kein Sammel-Lauf abbricht.
create or replace function public.termin_storno_riegel() returns trigger
 language plpgsql security definer set search_path to 'public' as $f$
begin
  if coalesce(current_setting('kompass.storno_weg', true), '') <> '1' and public.termin_muss_bleiben(old, coalesce(old.geloescht_am, now())) then
    raise warning 'Stunde % bleibt gespeichert (Aufbewahrung).', old.id; return null; end if;
  return old;
end $f$;
drop trigger if exists trg_termin_storno_riegel on public.kalender_termine;
create trigger trg_termin_storno_riegel before delete on public.kalender_termine for each row execute function public.termin_storno_riegel();

-- 5. Papierkorb: wie P7, aber ohne die Stunden, die bleiben
create or replace function public.papierkorb_leeren() returns integer
 language plpgsql security definer set search_path to 'public' as $f$
declare fs uuid; n integer := 0; r record;
begin
  if auth.uid() is not null then
    if not (is_buero(auth.uid()) or is_fahrschule_admin(auth.uid()) or is_super_admin(auth.uid())) then return 0; end if;
    fs := my_fahrschule_id(); if fs is null then return 0; end if;
  end if;
  -- Zweites Netz: aus einer alten Sicherung zurückgekommen, noch ohne Kennzeichen (dort sind die Auslöser aus)
  begin
    update public.kalender_termine t set geloescht = true
     where t.geloescht and t.storniert_am is null and t.admin_entfernt_am is null and (fs is null or t.fahrschule_id = fs) and public.termin_muss_bleiben(t, t.geloescht_am);
  exception when others then raise warning 'S1: Kennzeichen nicht nachgetragen: %', sqlerrm; end;
  for r in
    select t.id, t.fahrschule_id, t.datum, t.von, t.bis, t.art from public.kalender_termine t
     where t.geloescht and t.geloescht_am < now() - interval '7 days' and (fs is null or t.fahrschule_id = fs)
       and t.storniert_am is null and not public.termin_muss_bleiben(t, t.geloescht_am)
     limit 5000
  loop
    begin
      delete from public.kalender_termine where id = r.id and geloescht and geloescht_am < now() - interval '7 days';
      if not found then continue; end if;
      if r.fahrschule_id is not null then
        insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
        values (r.fahrschule_id, 'kalender_termine', r.id, 'endgueltig_geloescht', coalesce(r.datum::text, '') || ' ' || coalesce(r.von, '') || '–' || coalesce(r.bis, ''), r.art, auth.uid(), null, 'Papierkorb nach 7 Tagen geleert');
      end if;
      n := n + 1;
    exception when foreign_key_violation then null;
    end;
  end loop;
  return n;
end $f$;

create or replace function public.termine_endgueltig_loeschen(p_ids text[]) returns text[]
 language plpgsql security definer set search_path to 'public' as $f$
declare weg text[];
begin
  if auth.uid() is null then raise exception 'Bitte anmelden' using errcode = '42501'; end if;
  if coalesce(cardinality(p_ids), 0) > 1000 then raise exception 'Höchstens 1000 Termine auf einmal' using errcode = '22023'; end if;
  with d as (
    delete from public.kalender_termine t
     where t.id = any(p_ids) and t.geloescht and public.zm_darf(t.fahrschule_id) and t.admin_entfernt_am is null and not public.termin_muss_bleiben(t, t.geloescht_am)
    returning t.id, t.fahrschule_id, t.datum, t.von, t.bis, t.art
  ), p as (
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    select d.fahrschule_id, 'kalender_termine', d.id, 'endgueltig_geloescht', coalesce(d.datum::text, '') || ' ' || coalesce(d.von, '') || '–' || coalesce(d.bis, ''), d.art, auth.uid(), public.buero_bearbeiter(), 'Von Hand endgültig gelöscht' from d
  ) select coalesce(array_agg(d.id), '{}') into weg from d;
  return weg;
end $f$;

-- 6. Storniertes endgültig löschen. Kern (nur intern) + von Hand (Leitung) + Frist
create or replace function public.stornierte_weg(p_ids text[], p_grund text) returns text[]
 language plpgsql security definer set search_path to 'public' as $f$
declare weg text[];
begin
  perform set_config('kompass.storno_weg', '1', true);
  with d as (delete from public.kalender_termine t where t.id = any(p_ids) returning t.id, t.fahrschule_id, t.datum, t.von, t.bis, t.art
  ), p as (
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    select d.fahrschule_id, 'kalender_termine', d.id, 'endgueltig_geloescht', coalesce(d.datum::text, '') || ' ' || coalesce(d.von, '') || '–' || coalesce(d.bis, ''), d.art, auth.uid(),
           case when auth.uid() is not null then public.buero_bearbeiter() end, p_grund from d
  ) select coalesce(array_agg(d.id), '{}') into weg from d;
  perform set_config('kompass.storno_weg', '', true);
  -- Spur ohne Schülerdaten: Schüler-Kennungen und freie Texte aus dem früheren Verlauf leeren; wer und wann bleibt
  update public.aenderungsprotokoll set alt = null, neu = null where tabelle = 'kalender_termine' and datensatz_id = any(weg) and feld = 'schueler_id';
  update public.aenderungsprotokoll set grund = null where tabelle = 'kalender_termine' and datensatz_id = any(weg) and feld <> 'endgueltig_geloescht' and grund is not null;
  return weg;
end $f$;

create or replace function public.stornierte_endgueltig_loeschen(p_ids text[], p_grund text) returns text[]
 language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null then raise exception 'Bitte anmelden' using errcode = '42501'; end if;
  if coalesce(cardinality(p_ids), 0) not between 1 and 100 then raise exception 'Bitte 1 bis 100 Stunden auswählen' using errcode = '22023'; end if;
  if p_grund is null or p_grund not in ('Doppelt eingetragen', 'Falsch eingetragen', 'Hat nicht stattgefunden', 'Nur zum Testen angelegt') then
    raise exception 'Bitte einen Grund auswählen' using errcode = '22023'; end if;
  if exists (select 1 from public.kalender_termine t where t.id = any(p_ids) and not public.sd_leitung(t.fahrschule_id)) then
    raise exception 'Das darf nur die Leitung' using errcode = '42501'; end if;
  return public.stornierte_weg(array(select t.id from public.kalender_termine t where t.id = any(p_ids) and t.geloescht and t.storniert_am is not null and t.admin_entfernt_am is null for update), 'Vor Ablauf gelöscht: ' || p_grund);
end $f$;

-- Frist § 31 Abs. 3 FahrlG: 5 Jahre nach Ende des Jahres, in dem der Unterricht hier abgeschlossen wurde. Solange der Schüler hier aktiv ist: nie.
-- Ohne Akte (gelöscht, gewechselt) zählt die letzte Fahrstunde oder Theorie an dieser Fahrschule; die Termine bleiben dort ja stehen.
create or replace function public.storno_frist_vorbei(t public.kalender_termine, p_heute date) returns boolean
 language sql stable security definer set search_path to 'public' as $f$
  select not exists (select 1 from public.schueler s where s.id = t.schueler_id and s.fahrschule_id = t.fahrschule_id and s.status is distinct from 'geloescht' and s.inaktiv_seit is null)
     and coalesce(greatest(t.datum,
           (select max(x.datum) from public.kalender_termine x where x.schueler_id = t.schueler_id and x.fahrschule_id = t.fahrschule_id and x.datum <= p_heute),
           (select max(h.datum) from public.theorie_teilnahme h where h.schueler_id = t.schueler_id and h.fahrschule_id = t.fahrschule_id and h.entfernt_am is null and h.datum <= p_heute),
           (select greatest(case when s.praxis_bestanden_am <= p_heute then s.praxis_bestanden_am end, s.inaktiv_seit) from public.schueler s where s.id = t.schueler_id and s.fahrschule_id = t.fahrschule_id))
         < make_date(extract(year from p_heute)::int - 5, 1, 1), false);
$f$;
create or replace function public.stornierte_aufraeumen(p_heute date default (now() at time zone 'Europe/Berlin')::date) returns integer
 language plpgsql security definer set search_path to 'public' as $f$
begin
  return cardinality(public.stornierte_weg(array(select t.id from public.kalender_termine t
    where ((t.geloescht and t.storniert_am is not null and t.storniert_am < now() - interval '7 days') or t.admin_entfernt_am < now() - interval '7 days')
      and t.datum < make_date(extract(year from p_heute)::int - 5, 1, 1) -- schneller Vorfilter, die Regel steht in storno_frist_vorbei
      and public.storno_frist_vorbei(t, p_heute) limit 5000), 'Aufbewahrung vorbei (5 Jahre)'));
end $f$;

create or replace function public.papierkorb_rest_leeren() returns jsonb
 language plpgsql security definer set search_path to 'public' as $f$
declare d integer; a integer; ff integer; fe integer; t integer; s integer; grenze timestamptz := now() - interval '7 days';
begin
  delete from public.schueler_dokumente where geloescht_am < grenze; get diagnostics d = row_count;
  delete from public.anmeldungen where status = 'abgelehnt' and geloescht_am < grenze; get diagnostics a = row_count;
  delete from public.fahrzeug_fristen where geloescht_am < grenze; get diagnostics ff = row_count;
  delete from public.fahrzeug_eintraege where geloescht_am < grenze; get diagnostics fe = row_count;
  with w as (
    delete from public.kalender_termine k where k.admin_entfernt_am < grenze and not public.termin_muss_bleiben(k, now()) returning k.id, k.fahrschule_id, k.datum, k.von, k.bis, k.art
  ), p as (
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    select w.fahrschule_id, 'kalender_termine', w.id, 'endgueltig_geloescht', coalesce(w.datum::text, '') || ' ' || coalesce(w.von, '') || '–' || coalesce(w.bis, ''), w.art, null, null, 'Von der Leitung entfernt, nach 7 Tagen gelöscht' from w where w.fahrschule_id is not null
  ) select count(*) into t from w;
  begin s := public.stornierte_aufraeumen(); exception when others then s := -1; raise warning 'S1: Fristlauf: %', sqlerrm; end;
  return jsonb_build_object('dokumente', d, 'anmeldungen', a, 'fristen', ff, 'eintraege', fe, 'entfernte_termine', t, 'stornierte', s);
end $f$;

-- 7. Handy: Auch stornierte Stunden soll es wegräumen (nach der Rückgängig-Zeit von 24 Stunden). Wirkt ohne neue App-Version.
create or replace function public.termine_endgueltig_weg(p_ids text[]) returns text[]
 language sql stable security definer set search_path to 'public' as $f$
  select coalesce(array_agg(distinct x.id), '{}') from (
    select a.datensatz_id as id from public.aenderungsprotokoll a
     where a.tabelle = 'kalender_termine' and a.feld = 'endgueltig_geloescht' and a.datensatz_id = any(p_ids) and a.fahrschule_id = public.my_fahrschule_id() and auth.uid() is not null
       and not exists (select 1 from public.kalender_termine t where t.id = a.datensatz_id)
    union all
    select k.id from public.kalender_termine k
     where k.id = any(p_ids) and k.fahrschule_id = public.my_fahrschule_id() and auth.uid() is not null and k.storniert_am < now() - interval '24 hours') x;
$f$;

-- 8. Rechte
revoke all on function public.termin_ist_gefahren(public.kalender_termine, timestamptz), public.termin_muss_bleiben(public.kalender_termine, timestamptz), public.termin_papierkorb(), public.termin_storno_riegel(),
  public.stornierte_weg(text[], text), public.storno_frist_vorbei(public.kalender_termine, date), public.stornierte_aufraeumen(date), public.papierkorb_rest_leeren() from public, anon, authenticated;
revoke all on function public.stornierte_endgueltig_loeschen(text[], text), public.papierkorb_leeren(), public.termine_endgueltig_loeschen(text[]), public.termine_endgueltig_weg(text[]) from public, anon;
grant execute on function public.stornierte_endgueltig_loeschen(text[], text), public.papierkorb_leeren(), public.termine_endgueltig_loeschen(text[]), public.termine_endgueltig_weg(text[]) to authenticated;

-- 9. Was jetzt schon im Papierkorb liegt, gleich kennzeichnen (Beginn vor dem Löschen, Schüler, kein Ausfall; oder unterschrieben)
update public.kalender_termine t set geloescht = true where t.geloescht and t.storniert_am is null and t.admin_entfernt_am is null and public.termin_muss_bleiben(t, t.geloescht_am);
commit;
notify pgrst, 'reload schema';
select (select count(*) from public.kalender_termine where storniert_am is not null) as storniert,
       (select count(*) from public.kalender_termine t where t.geloescht and t.storniert_am is null and t.admin_entfernt_am is null and public.termin_muss_bleiben(t, t.geloescht_am)) as muss_0_sein,
       has_function_privilege('anon', 'public.stornierte_endgueltig_loeschen(text[],text)', 'execute') as anon_false,
       has_function_privilege('authenticated', 'public.stornierte_weg(text[],text)', 'execute') as kern_false,
       (select count(*) from pg_trigger where tgrelid = 'public.kalender_termine'::regclass and tgname in ('trg_termin_storno_riegel', 'trg_termin_zy_papierkorb')) as ausloeser_2;
