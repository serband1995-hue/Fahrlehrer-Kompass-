-- Rückweg zu 20261225_t6_01_testfahrt_punkte.sql: pruefungs_testfahrt_speichern(jsonb) wieder wie in 20261225_t4_01, pruefungs_testfahrt_stand() wieder wie in 20261225_t5_01.
-- Gespeicherte Fahrten bleiben unverändert, auch die mit Fehlerpunkten. Zweimal ausführbar. Reihenfolge beim Rückbau: t6, dann t5, dann t4.
-- MEIST BESSER, „Schnell aus“: nur den Block pruefungs_testfahrt_stand() unten ausführen (samt revoke und grant dafür), speichern so lassen. Dann bietet die App nichts Neues mehr an, wartende Fahrten gehen aber noch durch.
-- VORHER: Zuerst jede noch nicht entschiedene Fahrt entscheiden und warten, bis alles übertragen ist. Sonst lässt die zurückgenommene App Stellen mit neuem Schild beim Senden weg
--   (ihr altes TK.sauber kennt es nicht), und die Fehler stehen ohne Stelle da. Dann die App zurücknehmen.
-- Fahrten, die noch im Handy warten und Fehlerpunkte, Korrekturzüge oder ein neues Schild enthalten, lehnt der Server danach ab. Sie bleiben im Handy und gehen erst nach erneutem Einspielen über „Jetzt senden“.
-- FRIST: Der Server nimmt Fahrten nur 60 Tage nach ihrem Beginn an. Warten noch solche Fahrten, muss t6_01 vorher wieder eingespielt sein, sonst sind sie nicht mehr zu speichern.
begin;
set local lock_timeout = '5s';
do $$ begin
  if to_regprocedure('public.pruefungs_testfahrt_speichern(jsonb)') is null then raise exception 'T6: 20261224_t1_01 fehlt, hier gibt es nichts zurückzunehmen'; end if;
  if to_regprocedure('public.pruefungs_testfahrt_ort_tage()') is null then raise exception 'T6: 20261225_t5_01 fehlt oder ist schon zurückgenommen (Reihenfolge: t6, t5, t4)'; end if;
end $$;

create or replace function public.pruefungs_testfahrt_speichern(p jsonb) returns jsonb
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  ich public.profiles; s public.schueler; da public.pruefungs_testfahrten; regel jsonb; x jsonb;
  v_id uuid; v_von timestamptz; v_bis timestamptz; v_s integer; v_erg text; v_reif boolean;
  orte jsonb := '{}'::jsonb;  -- Nummer der Stelle -> Sekunde
  ungueltig constant text := 'Die Einträge der Fahrt sind ungültig.';
  -- feste Liste, nur erweitern, nie umbenennen (wie TK.ORTE in testfahrt-kern.js)
  schilder constant text[] := array['rechts_vor_links', 'stopp', 'vorfahrt_achten', 'anlieger_frei', 'einbahnstrasse', 'merken', 'vorfahrtstrasse', 'kreisverkehr', 'ampel',
    'zebrastreifen', 'tempo30', 'spielstrasse', 'fahrradstrasse', 'engstelle', 'bahnuebergang', 'abbiegen_links', 'fahrstreifenwechsel', 'einparken'];
  ganz constant text := '^([1-9][0-9]?|[12][0-9]{2}|300)$';  -- ganze Zahl 1 bis 300
  bild constant text := '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$';
begin
  select * into ich from public.profiles where id = auth.uid() and coalesce(aktiv, true) and rolle in ('fahrlehrer', 'fahrschule_admin', 'super_admin');
  if not found then raise exception 'Prüfungstestfahrten speichert nur der Fahrlehrer.' using errcode = '42501'; end if;
  if not (public.pruefungs_testfahrt_fuer_alle() or ich.rolle = 'super_admin') then raise exception 'Die Prüfungstestfahrt ist noch nicht freigegeben.' using errcode = '42501'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Die Prüfungstestfahrt ist nicht vollständig.' using errcode = '22023'; end if;
  begin
    v_id := (p ->> 'id')::uuid; v_von := (p ->> 'beginn')::timestamptz; v_bis := (p ->> 'ende')::timestamptz; v_s := (p ->> 'dauer_s')::integer;
  exception when others then raise exception 'Die Prüfungstestfahrt ist nicht vollständig.' using errcode = '22023'; end;
  v_erg := p ->> 'ergebnis'; v_reif := v_erg = 'reif';
  if v_id is null or v_von is null or v_bis is null or v_s is null or coalesce(v_erg, '') not in ('runde', 'reif') then
    raise exception 'Die Prüfungstestfahrt ist nicht vollständig.' using errcode = '22023'; end if;

  -- Nochmal gesendet (Antwort kam nicht an): nichts doppelt
  select * into da from public.pruefungs_testfahrten where id = v_id;
  if found then
    if da.fahrlehrer_id <> ich.id or da.schueler_id is distinct from p ->> 'schueler_id' or da.ergebnis <> v_erg then raise exception 'Diese Prüfungstestfahrt gibt es schon.' using errcode = '22023'; end if;
    return jsonb_build_object('ok', true, 'id', v_id, 'neu', false);
  end if;
  -- gelöscht und danach von einem zweiten Gerät noch einmal gesendet: bleibt gelöscht
  if exists (select 1 from public.aenderungsprotokoll a where a.tabelle = 'pruefungs_testfahrten' and a.datensatz_id = v_id::text and a.feld = 'endgueltig_geloescht') then
    return jsonb_build_object('ok', true, 'id', v_id, 'neu', false, 'geloescht', true); end if;

  select * into s from public.schueler where id = p ->> 'schueler_id';
  -- eigener Code: Der Schüler kann offline neu angelegt und noch unterwegs sein, die App versucht es dann später wieder
  if not found then raise exception 'Den Schüler gibt es im Büro (noch) nicht.' using errcode = 'P0002'; end if;
  -- Vertretung ist erlaubt: jeder Fahrlehrer derselben Fahrschule
  if s.fahrschule_id is null or (ich.rolle <> 'super_admin' and s.fahrschule_id is distinct from ich.fahrschule_id) then raise exception 'Dieser Schüler gehört nicht zu deiner Fahrschule.' using errcode = '42501'; end if;
  regel := public.pruefungs_testfahrt_regeln() -> (p ->> 'klasse');
  if regel is null then raise exception 'Für diese Klasse gibt es die Prüfungstestfahrt noch nicht.' using errcode = '22023'; end if;
  if v_bis <= v_von or v_bis > now() + interval '10 minutes' or v_von < now() - interval '60 days' or v_s < 0 or v_s > 14400 or v_s > extract(epoch from v_bis - v_von) + 5 then
    raise exception 'Bitte die Uhrzeit am Handy prüfen.' using errcode = '22007'; end if;

  if jsonb_typeof(p -> 'eintraege') is distinct from 'array' or jsonb_array_length(p -> 'eintraege') > 300 then raise exception 'Die Einträge der Fahrt sind ungültig.' using errcode = '22023'; end if;
  for x in select * from jsonb_array_elements(p -> 'eintraege') loop
    if jsonb_typeof(x) <> 'object' or jsonb_typeof(x -> 's') is distinct from 'number' or (x ->> 's')::numeric not between 0 and v_s + 5
       or coalesce(x ->> 'k', '') not in ('beo', 'pos', 'tem', 'ver', 'bed', 'gut', 'stop', 'ort') then
      raise exception '%', ungueltig using errcode = '22023'; end if;
    if x ->> 'k' = 'ort' then
      -- Stelle: Schild und eigene Nummer, weder Schwere noch Bezug
      if jsonb_typeof(x -> 'o') is distinct from 'string' or not (x ->> 'o') = any (schilder)
         or jsonb_typeof(x -> 'n') is distinct from 'number' or (x ->> 'n') !~ ganz
         or exists (select 1 from jsonb_object_keys(x) k where k not in ('s', 'k', 'o', 'n'))
         or orte ? (x ->> 'n') then
        raise exception '%', ungueltig using errcode = '22023'; end if;
      orte := orte || jsonb_build_object(x ->> 'n', x -> 's');
    else
      if (x ? 'e' and (jsonb_typeof(x -> 'e') <> 'boolean' or x ->> 'k' in ('gut', 'stop')))
         or (x ? 'z' and (jsonb_typeof(x -> 'z') <> 'number' or (x ->> 'z') !~ ganz))
         or exists (select 1 from jsonb_object_keys(x) k where k not in ('s', 'k', 'e', 'z')) then
        raise exception '%', ungueltig using errcode = '22023'; end if;
    end if;
  end loop;
  -- Bezug: die Stelle steht in derselben Liste und liegt nicht später
  if exists (select 1 from jsonb_array_elements(p -> 'eintraege') e(v)
              where e.v ? 'z' and (not orte ? (e.v ->> 'z') or (orte ->> (e.v ->> 'z'))::numeric > (e.v ->> 's')::numeric)) then
    raise exception '%', ungueltig using errcode = '22023'; end if;

  if v_reif then
    if v_s < (regel ->> 'gesamt')::integer * 60 then raise exception 'Die Testfahrt muss mindestens % Minuten dauern.', regel ->> 'gesamt' using errcode = '22023'; end if;
    if p -> 'fahrzeit_ok' is distinct from 'true'::jsonb then raise exception 'Bitte die reine Fahrzeit bestätigen.' using errcode = '22023'; end if;
    if coalesce(p ->> 'fahrten', '') not in ('ja', 'entfaellt') then raise exception 'Bitte bestätigen, dass Überland, Autobahn und Dunkelheit gefahren sind.' using errcode = '22023'; end if;
    if coalesce(p ->> 'unterschrift_lehrer', '') !~ bild or coalesce(p ->> 'unterschrift_schueler', '') !~ bild
       or length(p ->> 'unterschrift_lehrer') > 200000 or length(p ->> 'unterschrift_schueler') > 200000 then raise exception 'Es fehlt eine Unterschrift.' using errcode = '22023'; end if;
  end if;

  insert into public.pruefungs_testfahrten (id, fahrschule_id, schueler_id, schueler_name, fahrlehrer_id, fahrlehrer_name, klasse, beginn, ende, dauer_s, soll_min, fahrzeit_min, eintraege, ergebnis,
      fahrzeit_ok, fahrten, unterschrift_lehrer, unterschrift_schueler)
  values (v_id, s.fahrschule_id, s.id, coalesce(nullif(btrim(s.name), ''), 'Ohne Namen'), ich.id, coalesce(nullif(btrim(ich.name), ''), 'Fahrlehrer'), p ->> 'klasse', v_von, v_bis, v_s,
      (regel ->> 'gesamt')::integer, (regel ->> 'fahrzeit')::integer, p -> 'eintraege', v_erg, v_reif, case when v_reif then p ->> 'fahrten' end,
      case when v_reif then p ->> 'unterschrift_lehrer' end, case when v_reif then p ->> 'unterschrift_schueler' end)
  on conflict (id) do nothing;
  return jsonb_build_object('ok', true, 'id', v_id, 'neu', true);
end $function$;

create or replace function public.pruefungs_testfahrt_stand() returns jsonb
 language sql stable security definer set search_path to 'public'
as $function$ select jsonb_build_object('an', public.pruefungs_testfahrt_fuer_alle() or coalesce(public.is_super_admin(auth.uid()), false), 'regeln', public.pruefungs_testfahrt_regeln(), 'jahre', public.pruefungs_testfahrt_jahre(), 'ort_tage', public.pruefungs_testfahrt_ort_tage(), 'fuer_alle', public.pruefungs_testfahrt_fuer_alle()) $function$;

revoke all on function public.pruefungs_testfahrt_speichern(jsonb), public.pruefungs_testfahrt_stand() from public, anon, authenticated;
grant execute on function public.pruefungs_testfahrt_speichern(jsonb), public.pruefungs_testfahrt_stand() to authenticated;
commit;
notify pgrst, 'reload schema';
