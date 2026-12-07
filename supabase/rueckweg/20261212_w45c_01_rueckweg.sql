-- Rückweg zu supabase/migrations/20261212_w45c_01_strecken_kuerzen.sql
-- Schutz-Trigger wieder wie W35 (ohne Mindest-Kürzen, Linie beim Ändern wieder änderbar), Hilfsfunktion und Spalten weg.
-- Schon gekürzte Strecken bleiben gekürzt (das Weggekürzte wurde nie gespeichert). Die App läuft weiter: sie kürzt selbst je
-- 150 m und speichert ohne die Spalten gekuerzt_* (zweiter Versuch), sobald diese fehlen.
begin;

create or replace function public.fs_strecken_schutz()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare m jsonb; z jsonb;
begin
  for z in select * from jsonb_array_elements(new.zwecke) loop
    if jsonb_typeof(z) <> 'string' or length(z #>> '{}') not between 1 and 40 then raise exception 'Zwecke: nur kurze Texte.'; end if;
  end loop;
  for m in select * from jsonb_array_elements(new.markierungen) loop
    if jsonb_typeof(m) <> 'object' or coalesce(jsonb_typeof(m->'lat'), '') <> 'number' or coalesce(jsonb_typeof(m->'lon'), '') <> 'number'
       or abs((m->>'lat')::numeric) > 90 or abs((m->>'lon')::numeric) > 180
       or (m ? 'm' and coalesce(jsonb_typeof(m->'m'), '') <> 'number')
       or coalesce(m->>'typ', '') !~ '^[a-z0-9_]{1,40}$' then
      raise exception 'Markierung ungültig.';
    end if;
    if length(coalesce(m->>'notiz', '')) > 140 then raise exception 'Notiz zu lang (höchstens 140 Zeichen).'; end if;
    if m ? 'bis' and (m->>'bis') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Datum der Markierung ungültig.'; end if;
    -- Nur bekannte Felder (keine Uhrzeiten, keine Schüler o. ä. in den Markierungen)
    if exists (select 1 from jsonb_object_keys(m) k where k not in ('typ', 'lat', 'lon', 'm', 'notiz', 'bis')) then
      raise exception 'Markierung mit unbekanntem Feld.';
    end if;
  end loop;
  if exists (select 1 from jsonb_array_elements(new.punkte) p
              where jsonb_typeof(p) <> 'array' or jsonb_array_length(p) <> 2
                 or jsonb_typeof(p->0) <> 'number' or jsonb_typeof(p->1) <> 'number'
                 or abs((p->>0)::numeric) > 90 or abs((p->>1)::numeric) > 180) then
    raise exception 'GPS-Punkte ungültig.';
  end if;
  new.name := btrim(new.name);
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.verfasser_id := auth.uid(); end if;
    select nullif(split_part(btrim(coalesce(p.name, '')), ' ', 1), '') into new.verfasser_vorname
      from public.profiles p where p.id = new.verfasser_id;
    new.erstellt_am := current_date; new.geaendert_am := current_date;
    return new;
  end if;
  if new.fahrschule_id is distinct from old.fahrschule_id or new.verfasser_id is distinct from old.verfasser_id
     or new.erstellt_am is distinct from old.erstellt_am then
    raise exception 'Fahrschule, Verfasser und Datum einer Strecke bleiben unverändert.';
  end if;
  new.verfasser_vorname := old.verfasser_vorname;
  new.geaendert_am := current_date;
  return new;
end;
$function$;
drop trigger if exists trg_fs_strecken_schutz on public.fs_strecken;
create trigger trg_fs_strecken_schutz before insert or update on public.fs_strecken
  for each row execute function public.fs_strecken_schutz();
revoke execute on function public.fs_strecken_schutz() from public, anon;
drop function if exists public.fs_strecken_kuerzen(jsonb, jsonb, numeric, numeric);
alter table public.fs_strecken drop column if exists gekuerzt_anfang_m;
alter table public.fs_strecken drop column if exists gekuerzt_ende_m;

commit;
