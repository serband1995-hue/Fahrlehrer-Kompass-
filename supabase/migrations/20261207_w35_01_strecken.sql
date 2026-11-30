-- W35 Strecken per GPS (🗣 Serband 29.11.2026): Übungsstrecken je Fahrschule, für alle Fahrlehrer sichtbar.
--   „Die ganzen Strecken müssen für alle Fahrlehrer sichtbar sein, sodass sie, wenn neue Fahrlehrer eingestellt werden,
--    direkt damit arbeiten können.“ App: strecken.js (Mehr › Strecken), Büro: buero-strecken.js.
--
-- Tabelle fs_strecken: Name, Zwecke (Liste von Schlüsseln), Linie (punkte: [[lat, lon], …], vereinfacht, ≤ 5000),
--   Markierungen ([{typ, lat, lon, m, notiz?, bis?}], ≤ 200), Länge in m, Verfasser (id und Vorname vom Server),
--   Erstell- und Änderungsdatum OHNE Uhrzeit.
-- Datenschutz: kein Schülerbezug, kein Termin, keine Uhrzeiten (nur Datum), keine Auswertung je Fahrlehrer (keine Sicht, keine Funktion).
-- Rechte (RLS):
--   lesen:            alle aktiven Konten derselben Fahrschule (Fahrlehrer, Leitung, Büro; nicht gesperrt/„entfernt“), Super-Admin alle
--   anlegen:          jedes aktive Konto der Fahrschule, nur für die eigene Fahrschule und nur als sich selbst (Verfasser)
--   ändern/löschen:   Verfasser, Büro, Leitung derselben Fahrschule; Super-Admin alle
--   anon:             nichts
-- Der Server setzt Verfasser, Vorname und Datum (nicht fälschbar); Fahrschule, Verfasser und Erstelldatum bleiben beim Ändern fest.
-- Einmal ausführbar und wiederholbar (if not exists / create or replace / drop … if exists).
-- Rückweg: supabase/rueckweg/20261207_w35_01_rueckweg.sql

-- Hilfsfunktionen (eigene, damit die Migration nicht von anderen abhängt)
create or replace function public.fs_strecken_meine_fahrschule()
 returns uuid language sql stable security definer set search_path to 'public'
as $function$
  select p.fahrschule_id from public.profiles p
   where p.id = auth.uid() and coalesce(p.aktiv, true) and coalesce(p.rolle, '') not in ('entfernt', '')
$function$;

create or replace function public.fs_strecken_darf_verwalten()
 returns boolean language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(exists (select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true)
                          and p.rolle in ('buero', 'fahrschule_admin', 'super_admin')), false)
$function$;

create table if not exists public.fs_strecken (
  id uuid primary key default gen_random_uuid(),
  fahrschule_id uuid not null references public.fahrschulen(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  zwecke jsonb not null default '[]'::jsonb check (jsonb_typeof(zwecke) = 'array' and jsonb_array_length(zwecke) <= 20),
  punkte jsonb not null check (jsonb_typeof(punkte) = 'array' and jsonb_array_length(punkte) between 2 and 5000),
  markierungen jsonb not null default '[]'::jsonb check (jsonb_typeof(markierungen) = 'array' and jsonb_array_length(markierungen) <= 200),
  laenge_m integer not null default 0 check (laenge_m between 0 and 1000000),
  verfasser_id uuid default auth.uid(),
  verfasser_vorname text,
  erstellt_am date not null default current_date,
  geaendert_am date not null default current_date
);
create index if not exists fs_strecken_fs on public.fs_strecken (fahrschule_id, erstellt_am desc);
alter table public.fs_strecken enable row level security;

-- Tabellenrechte: anon nichts, authenticated nur über RLS
revoke all on public.fs_strecken from public, anon;
grant select, insert, update, delete on public.fs_strecken to authenticated;

drop policy if exists "Strecken lesen Fahrschule" on public.fs_strecken;
create policy "Strecken lesen Fahrschule" on public.fs_strecken for select to authenticated
  using (fahrschule_id = public.fs_strecken_meine_fahrschule() or public.is_super_admin(auth.uid()));
drop policy if exists "Strecken anlegen Fahrschule" on public.fs_strecken;
create policy "Strecken anlegen Fahrschule" on public.fs_strecken for insert to authenticated
  with check ((fahrschule_id = public.fs_strecken_meine_fahrschule() or public.is_super_admin(auth.uid())) and verfasser_id = auth.uid());
drop policy if exists "Strecken aendern Verfasser oder Buero" on public.fs_strecken;
create policy "Strecken aendern Verfasser oder Buero" on public.fs_strecken for update to authenticated
  using ((fahrschule_id = public.fs_strecken_meine_fahrschule() and (verfasser_id = auth.uid() or public.fs_strecken_darf_verwalten()))
         or public.is_super_admin(auth.uid()))
  with check (fahrschule_id = public.fs_strecken_meine_fahrschule() or public.is_super_admin(auth.uid()));
drop policy if exists "Strecken loeschen Verfasser oder Buero" on public.fs_strecken;
create policy "Strecken loeschen Verfasser oder Buero" on public.fs_strecken for delete to authenticated
  using ((fahrschule_id = public.fs_strecken_meine_fahrschule() and (verfasser_id = auth.uid() or public.fs_strecken_darf_verwalten()))
         or public.is_super_admin(auth.uid()));

-- Schutz: Verfasser, Vorname und Datum vom Server; Fahrschule, Verfasser und Erstelldatum bleiben; Markierungen prüfen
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

-- Ausführrechte der Hilfsfunktionen: nur angemeldete Konten (der Trigger läuft ohnehin als Besitzer)
revoke execute on function public.fs_strecken_meine_fahrschule() from public, anon;
revoke execute on function public.fs_strecken_darf_verwalten() from public, anon;
revoke execute on function public.fs_strecken_schutz() from public, anon;
grant execute on function public.fs_strecken_meine_fahrschule() to authenticated;
grant execute on function public.fs_strecken_darf_verwalten() to authenticated;

-- Prüf-Abfrage (Ergebnis nach dem Einspielen ansehen): 1 Tabelle, RLS an, 4 Regeln, 1 Trigger, anon ohne Rechte
select
  (select count(*) from pg_tables where schemaname = 'public' and tablename = 'fs_strecken') as tabellen,
  (select relrowsecurity from pg_class where oid = 'public.fs_strecken'::regclass) as rls,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'fs_strecken') as regeln,
  (select count(*) from pg_trigger where tgrelid = 'public.fs_strecken'::regclass and not tgisinternal) as trigger,
  (select count(*) from information_schema.role_table_grants where table_name = 'fs_strecken' and grantee = 'anon') as anon_rechte;
