-- Rückweg zu 20261223_r4_b_01_preisrunde.sql
-- Vorher prüfen: Gibt es Preise mit Einheit 'flat' oder Pakete mit preis_ab, bricht der Rückweg ab, statt Preise still zu verlieren.
drop trigger if exists paket_verlauf_behalten on public.fahrschule_pakete;
drop function if exists public.paket_verlauf_behalten();
update public.fahrschule_pakete f set posten = (select jsonb_agg(case when t.e->'preis_ab' = '[]'::jsonb then t.e - 'preis_ab' else t.e end order by t.nr) from jsonb_array_elements(f.posten) with ordinality t(e, nr))
 where f.posten::text like '%"preis_ab": []%'; -- leere Verläufe sind kein Preis
do $$ begin
  if exists (select 1 from public.fahrschule_preise where einheit = 'flat') then raise exception 'Es gibt Preise mit Einheit „flat“: erst ändern.'; end if;
  if exists (select 1 from public.fahrschule_pakete where posten::text like '%"preis_ab"%') then raise exception 'Es gibt Paketpreise mit „gültig ab“: erst zurücknehmen oder übernehmen.'; end if;
end $$;
drop function if exists public.preisrunde_speichern(uuid, date, timestamptz, integer, jsonb, jsonb);
drop function if exists public.preisrunde_zurueck(uuid, uuid);
create or replace function public.paket_posten_ok(p jsonb, fest boolean)
 returns boolean language plpgsql immutable set search_path to 'public'
as $function$
declare e jsonb; preis jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 30 then return false; end if;
  for e in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(e) <> 'object' then return false; end if;
    if exists (select 1 from jsonb_object_keys(e) k where k not in ('art','bezeichnung','anzahl','preis_cent_fest','preis_cent')) then return false; end if;
    if coalesce(e->>'art', '') not in ('grundbetrag','lernapp','fahrstunde','sonderfahrt','simulator','pruefung_praxis','sonstiges') then return false; end if;
    if jsonb_typeof(e->'bezeichnung') is distinct from 'string' or length(btrim(e->>'bezeichnung')) not between 1 and 120 then return false; end if;
    if jsonb_typeof(e->'anzahl') is distinct from 'number' or (e->>'anzahl')::numeric <> trunc((e->>'anzahl')::numeric)
       or (e->>'anzahl')::numeric not between 1 and 999 then return false; end if;
    preis := case when fest then e->'preis_cent' else e->'preis_cent_fest' end;
    if preis is null or jsonb_typeof(preis) = 'null' then
      if fest then return false; end if;
    elsif jsonb_typeof(preis) <> 'number' or preis::text::numeric <> trunc(preis::text::numeric)
          or preis::text::numeric not between 0 and 10000000 then return false;
    end if;
  end loop;
  return true;
end $function$;
drop function if exists public.paket_preis_ab_ok(jsonb);
alter table public.fahrschule_preise drop constraint if exists fahrschule_preise_einheit_check;
alter table public.fahrschule_preise add constraint fahrschule_preise_einheit_check check (einheit in ('pauschal','45min','fahrt','paket'));
drop index if exists public.fahrschule_preise_runde;
alter table public.fahrschule_preise drop column if exists runde_id;
notify pgrst, 'reload schema';
