-- Runde 4, Teil B: Preisrunde (🗣 Serband 23.12.2026: „Ab nächstes Jahr sollen unsere Preise erhöht werden also so intelligent bauen
--   das man die Preise überall jederzeit anpassen kann.“)
-- 1. fahrschule_preise.runde_id: alle Zeilen einer Preisrunde gehören zusammen (ein geplanter Einzelpreis hat seine eigene Runde).
--    Neue Einheit 'flat' = einmal bezahlen, beliebig oft nutzen (Simulator-Flat).
-- 2. Eigene Preise in Paket-Vorlagen bekommen ein „gültig ab“ und einen Verlauf: posten[].preis_ab = [{ab, cent, runde}].
--    Vor dem ersten Eintrag gilt preis_cent_fest. Verkaufte Pakete (schueler_pakete) sind feste Kopien und kennen das Feld nicht.
-- 3. preisrunde_speichern: Preisliste und Pakete in EINEM Schritt (ganz oder gar nicht). Läuft mit den Rechten des Aufrufers.
-- 4. preisrunde_zurueck: nimmt eine Runde zurück, solange ihr Tag noch nicht da ist (Büro, Leitung, Super-Admin der Fahrschule).
-- Bestehende Verträge und verkaufte Pakete werden nie angefasst.
-- Idempotent. Rückweg: supabase/rueckweg/20261223_r4_b_01_rueckweg.sql

alter table public.fahrschule_preise add column if not exists runde_id uuid;
create index if not exists fahrschule_preise_runde on public.fahrschule_preise (fahrschule_id, runde_id) where runde_id is not null;
alter table public.fahrschule_preise drop constraint if exists fahrschule_preise_einheit_check;
alter table public.fahrschule_preise add constraint fahrschule_preise_einheit_check check (einheit in ('pauschal','45min','fahrt','paket','flat'));

-- Verlauf eines eigenen Preises: Liste aus {ab: Datum, cent: ganze Zahl, runde: uuid oder null}
create or replace function public.paket_preis_ab_ok(p jsonb)
 returns boolean language plpgsql immutable set search_path to 'public'
as $function$
declare e jsonb;
begin
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 40 then return false; end if;
  for e in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(e) <> 'object' then return false; end if;
    if exists (select 1 from jsonb_object_keys(e) k where k not in ('ab','cent','runde')) then return false; end if;
    if jsonb_typeof(e->'ab') is distinct from 'string' or (e->>'ab') !~ '^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$' then return false; end if;
    if jsonb_typeof(e->'cent') is distinct from 'number' or (e->>'cent')::numeric <> trunc((e->>'cent')::numeric)
       or (e->>'cent')::numeric not between 0 and 10000000 then return false; end if;
    if e ? 'runde' and jsonb_typeof(e->'runde') <> 'null' and (jsonb_typeof(e->'runde') <> 'string' or length(e->>'runde') <> 36) then return false; end if;
  end loop;
  return true;
end $function$;

create or replace function public.paket_posten_ok(p jsonb, fest boolean)
 returns boolean language plpgsql immutable set search_path to 'public'
as $function$
declare e jsonb; preis jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 30 then return false; end if;
  for e in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(e) <> 'object' then return false; end if;
    -- nur bekannte Felder (kein Ballast im Vertrag); preis_ab nur in Vorlagen
    if exists (select 1 from jsonb_object_keys(e) k where k not in ('art','bezeichnung','anzahl','preis_cent_fest','preis_cent') and (fest or k <> 'preis_ab')) then return false; end if;
    if coalesce(e->>'art', '') not in ('grundbetrag','lernapp','fahrstunde','sonderfahrt','simulator','pruefung_praxis','sonstiges') then return false; end if;
    if jsonb_typeof(e->'bezeichnung') is distinct from 'string' or length(btrim(e->>'bezeichnung')) not between 1 and 120 then return false; end if;
    if jsonb_typeof(e->'anzahl') is distinct from 'number' or (e->>'anzahl')::numeric <> trunc((e->>'anzahl')::numeric)
       or (e->>'anzahl')::numeric not between 1 and 999 then return false; end if;
    preis := case when fest then e->'preis_cent' else e->'preis_cent_fest' end;
    if preis is null or jsonb_typeof(preis) = 'null' then
      if fest then return false; end if;
      if e ? 'preis_ab' then return false; end if; -- ohne eigenen Preis gilt die Preisliste, die hat ihren eigenen Verlauf
    elsif jsonb_typeof(preis) <> 'number' or preis::text::numeric <> trunc(preis::text::numeric)
          or preis::text::numeric not between 0 and 10000000 then return false;
    end if;
    if e ? 'preis_ab' and not public.paket_preis_ab_ok(e->'preis_ab') then return false; end if;
  end loop;
  return true;
end $function$;

/* p_preise: [{art, klasse, bezeichnung, einheit, inhalt, paket_id, betrag_cent}]
   p_pakete: [{id, stand, posten: [{i, cent}]}] – i = Stelle des Postens (ab 0), stand = aktualisiert_am, das der Bildschirm kannte
   p_stand:  angelegt_am der neuesten Preiszeile, die der Bildschirm kannte (null = Liste war leer)
   p_anzahl: Zahl der Preiszeilen, die der Bildschirm kannte (fällt auf, wenn inzwischen eine geplante Runde zurückgenommen wurde) */
create or replace function public.preisrunde_speichern(p_fahrschule uuid, p_ab date, p_stand timestamptz, p_anzahl integer, p_preise jsonb, p_pakete jsonb)
 returns uuid language plpgsql security invoker set search_path to 'public'
as $function$
declare
  runde uuid := gen_random_uuid();
  pk jsonb; aend jsonb; vorlage public.fahrschule_pakete; neu jsonb; e jsonb; i integer; n integer := 0; m integer;
begin
  if not coalesce(public.zm_darf(p_fahrschule), false) then
    raise exception 'Preise ändern nur Büro und Leitung.' using errcode = '42501';
  end if;
  if p_ab is null or p_ab <= (now() at time zone 'Europe/Berlin')::date then
    raise exception 'Eine Preisrunde gilt frühestens ab morgen.' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_preise, '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_pakete, '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_preise, '[]'::jsonb)) > 1000 or jsonb_array_length(coalesce(p_pakete, '[]'::jsonb)) > 200 then
    raise exception 'Die Preisrunde ist nicht lesbar.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('preisrunde|' || p_fahrschule::text, 0)); -- zwei Büros gleichzeitig: nacheinander
  if exists (select 1 from public.fahrschule_preise p where p.fahrschule_id = p_fahrschule and (p_stand is null or p.angelegt_am > p_stand))
     or (select count(*) from public.fahrschule_preise p where p.fahrschule_id = p_fahrschule) is distinct from coalesce(p_anzahl, 0)::bigint then
    raise exception 'Die Preisliste wurde inzwischen geändert. Bitte die Seite neu laden und noch einmal rechnen.' using errcode = '40001';
  end if;

  insert into public.fahrschule_preise (fahrschule_id, art, klasse, bezeichnung, einheit, inhalt, paket_id, betrag_cent, gueltig_ab, runde_id)
  select p_fahrschule, r.art, r.klasse, r.bezeichnung, coalesce(r.einheit, 'pauschal'), r.inhalt, r.paket_id, r.betrag_cent, p_ab, runde
    from jsonb_to_recordset(coalesce(p_preise, '[]'::jsonb)) as r(art text, klasse text, bezeichnung text, einheit text, inhalt text, paket_id uuid, betrag_cent integer)
   where r.betrag_cent is not null; -- „entfällt“ geht nur einzeln, nie in einer Runde
  get diagnostics n = row_count;
  if n <> jsonb_array_length(coalesce(p_preise, '[]'::jsonb)) then raise exception 'Bei einem Preis fehlt der Betrag.' using errcode = '22023'; end if;

  for pk in select value from jsonb_array_elements(coalesce(p_pakete, '[]'::jsonb)) loop
    select * into vorlage from public.fahrschule_pakete where id = (pk->>'id')::uuid and fahrschule_id = p_fahrschule for update;
    if not found then raise exception 'Ein Paket wurde nicht gefunden.' using errcode = '22023'; end if;
    if vorlage.aktualisiert_am is distinct from (pk->>'stand')::timestamptz then
      raise exception 'Das Paket „%“ wurde inzwischen geändert. Bitte die Seite neu laden und noch einmal rechnen.', vorlage.name using errcode = '40001';
    end if;
    neu := vorlage.posten;
    for aend in select value from jsonb_array_elements(pk->'posten') loop
      i := (aend->>'i')::integer;
      e := neu->i;
      if i < 0 or e is null or jsonb_typeof(coalesce(e->'preis_cent_fest', 'null'::jsonb)) = 'null' or aend->>'cent' is null then
        raise exception 'Das Paket „%“ passt nicht zur Preisrunde.', vorlage.name using errcode = '22023';
      end if;
      neu := jsonb_set(neu, array[i::text], e || jsonb_build_object('preis_ab', coalesce(e->'preis_ab', '[]'::jsonb)
               || jsonb_build_array(jsonb_build_object('ab', to_char(p_ab, 'YYYY-MM-DD'), 'cent', (aend->>'cent')::integer, 'runde', runde))));
      n := n + 1;
    end loop;
    update public.fahrschule_pakete set posten = neu where id = vorlage.id;
    get diagnostics m = row_count;
    if m <> 1 then raise exception 'Das Paket „%“ durfte nicht geändert werden.', vorlage.name using errcode = '42501'; end if;
  end loop;
  if n = 0 then raise exception 'Es ändert sich kein Preis.' using errcode = '22023'; end if;
  return runde;
end $function$;

/* Schutz vor alten, noch offenen Büro-Seiten: Sie kennen preis_ab nicht und schicken einen Posten ohne diesen Schlüssel zurück. Dann gilt:
   gleicher Grundpreis → der ganze Verlauf bleibt; geänderter Preis → nur die geplanten späteren Preise bleiben. Neue Seiten schicken
   preis_ab immer mit ([] = ausdrücklich kein Verlauf). */
create or replace function public.paket_verlauf_behalten() returns trigger
 language plpgsql set search_path to 'public'
as $function$
declare neu jsonb; heute text := to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM-DD');
begin
  if new.posten is not distinct from old.posten or old.posten::text not like '%"preis_ab"%' or jsonb_typeof(new.posten) is distinct from 'array' then return new; end if;
  with n as (select t.e, t.nr, row_number() over (partition by t.e->>'art', lower(btrim(t.e->>'bezeichnung')) order by t.nr) k from jsonb_array_elements(new.posten) with ordinality t(e, nr)),
       o as (select t.e, row_number() over (partition by t.e->>'art', lower(btrim(t.e->>'bezeichnung')) order by t.nr) k from jsonb_array_elements(old.posten) with ordinality t(e, nr))
  select jsonb_agg(case when jsonb_typeof(n.e) = 'object' and not (n.e ? 'preis_ab') and jsonb_typeof(n.e->'preis_cent_fest') = 'number' and r.rest is not null
                        then n.e || jsonb_build_object('preis_ab', r.rest) else n.e end order by n.nr)
    into neu
    from n
    left join o on o.e->>'art' = n.e->>'art' and lower(btrim(o.e->>'bezeichnung')) = lower(btrim(n.e->>'bezeichnung')) and o.k = n.k
    left join lateral (select jsonb_agg(x.w order by x.pos) as rest
                         from jsonb_array_elements(case when jsonb_typeof(o.e->'preis_ab') = 'array' then o.e->'preis_ab' else '[]'::jsonb end) with ordinality x(w, pos)
                        where o.e->'preis_cent_fest' = n.e->'preis_cent_fest' or x.w->>'ab' > heute) r on true;
  new.posten := coalesce(neu, new.posten);
  return new;
end $function$;
drop trigger if exists paket_verlauf_behalten on public.fahrschule_pakete;
create trigger paket_verlauf_behalten before update of posten on public.fahrschule_pakete for each row execute function public.paket_verlauf_behalten();

-- Zurücknehmen, solange der Tag noch nicht da ist. Rückgabe: Zahl der zurückgenommenen Preise (Preisliste + Paket-Posten).
create or replace function public.preisrunde_zurueck(p_fahrschule uuid, p_runde uuid)
 returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare heute date := (now() at time zone 'Europe/Berlin')::date; n integer := 0; k integer := 0; ab date; v record; neu jsonb;
begin
  if not coalesce(public.zm_darf(p_fahrschule), false) then
    raise exception 'Preise ändern nur Büro und Leitung.' using errcode = '42501';
  end if;
  if p_runde is null then raise exception 'Diese Preisrunde gibt es nicht.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('preisrunde|' || p_fahrschule::text, 0));
  select min(t.ab) into ab from (
    select p.gueltig_ab as ab from public.fahrschule_preise p where p.fahrschule_id = p_fahrschule and p.runde_id = p_runde
    union all
    select (x->>'ab')::date from public.fahrschule_pakete f, jsonb_array_elements(f.posten) e, jsonb_array_elements(coalesce(e->'preis_ab', '[]'::jsonb)) x
     where f.fahrschule_id = p_fahrschule and x->>'runde' = p_runde::text) t;
  if ab is null then raise exception 'Diese Preisrunde gibt es nicht mehr.' using errcode = '22023'; end if;
  if ab <= heute then raise exception 'Diese Preise gelten schon seit dem %. Zurücknehmen geht nur vorher; bitte einen neuen Preis eintragen.', to_char(ab, 'DD.MM.YYYY') using errcode = '22023'; end if;

  delete from public.fahrschule_preise where fahrschule_id = p_fahrschule and runde_id = p_runde and gueltig_ab > heute;
  get diagnostics n = row_count;
  for v in select f.id, f.posten from public.fahrschule_pakete f where f.fahrschule_id = p_fahrschule and f.posten::text like '%' || p_runde::text || '%' for update loop
    select k + count(*) into k from jsonb_array_elements(v.posten) e, jsonb_array_elements(coalesce(e->'preis_ab', '[]'::jsonb)) x where x->>'runde' = p_runde::text;
    select jsonb_agg(case when not (t.e ? 'preis_ab') then t.e
             when r.rest is null then jsonb_set(t.e, '{preis_ab}', '[]'::jsonb) -- leer statt weg: sonst setzt paket_verlauf_behalten den alten Verlauf wieder ein
             else jsonb_set(t.e, '{preis_ab}', r.rest) end order by t.nr)
      into neu
      from jsonb_array_elements(v.posten) with ordinality t(e, nr)
      left join lateral (select jsonb_agg(x.w order by x.pos) as rest from jsonb_array_elements(coalesce(t.e->'preis_ab', '[]'::jsonb)) with ordinality x(w, pos)
                          where x.w->>'runde' is distinct from p_runde::text) r on true;
    update public.fahrschule_pakete set posten = neu where id = v.id;
  end loop;
  insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter)
  values (p_fahrschule, 'fahrschule_preise', p_runde::text, 'preisrunde', 'gültig ab ' || to_char(ab, 'DD.MM.YYYY') || ', ' || (n + k) || ' Preise', 'zurückgenommen', auth.uid(), nullif(coalesce(public.buero_bearbeiter(), ''), ''));
  return n + k;
end $function$;

revoke all on function public.preisrunde_speichern(uuid, date, timestamptz, integer, jsonb, jsonb) from public, anon;
revoke all on function public.preisrunde_zurueck(uuid, uuid) from public, anon;
grant execute on function public.preisrunde_speichern(uuid, date, timestamptz, integer, jsonb, jsonb) to authenticated;
grant execute on function public.preisrunde_zurueck(uuid, uuid) to authenticated;
notify pgrst, 'reload schema';

select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'fahrschule_preise' and column_name = 'runde_id') = 1 as spalte_da,
       public.paket_posten_ok('[{"art":"fahrstunde","bezeichnung":"x","anzahl":1,"preis_cent_fest":100,"preis_ab":[{"ab":"2027-01-01","cent":120,"runde":null}]}]'::jsonb, false) as verlauf_erlaubt,
       not public.paket_posten_ok('[{"art":"fahrstunde","bezeichnung":"x","anzahl":1,"preis_cent":100,"preis_ab":[]}]'::jsonb, true) as verkauf_ohne_verlauf,
       to_regprocedure('public.preisrunde_speichern(uuid,date,timestamptz,integer,jsonb,jsonb)') is not null as speichern_da,
       to_regprocedure('public.preisrunde_zurueck(uuid,uuid)') is not null as zurueck_da;
