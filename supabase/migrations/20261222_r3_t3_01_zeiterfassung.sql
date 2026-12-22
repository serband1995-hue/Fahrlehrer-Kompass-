-- R3 T3 (22.12.2026) · Arbeitszeiterfassung je Person (Fahrlehrer, Leitung, Büro-Person).
-- NICHT live angewendet; der Lead spielt sie nach der Abnahme ein. Braucht zm_darf, k5_meine_fahrschule,
-- buero_sitzung_zeile, buero_bearbeiter (alle live).
--
-- Rückbau (entfernt ALLE erfassten Zeiten und das Protokoll, vorher sichern):
--   select cron.unschedule(jobid) from cron.job where jobname = 'arbeitszeit-papierkorb-leeren';
--   drop table if exists public.arbeitszeit_protokoll, public.arbeitszeiten, public.arbeitszeit_einstellungen;
--   drop function if exists public.az_leitung(uuid), public.az_eigen(uuid, text, uuid), public.az_darf_lesen(uuid, text, uuid),
--     public.az_darf_schreiben(uuid, text, uuid), public.az_pruefen(), public.az_protokollieren(), public.arbeitszeit_papierkorb_leeren();
-- Ohne Rückbau reicht „Zeiterfassung aus“ (Büro › Einstellungen › Zeiterfassung): App und Büro sind dann wie vorher.
--
-- Wer darf was:
--   * Person: eigene Zeiten lesen, stempeln, nachtragen, ändern, in den Papierkorb legen, wiederherstellen.
--     Fahrlehrer/Leitung = Konto (person_art 'profil'), Büro-Person = PIN-Sitzung (person_art 'buero').
--   * Büro (Rolle buero) und Leitung: alle Zeiten der eigenen Fahrschule lesen.
--   * Fremde Einträge ändern/nachtragen/löschen: nur Leitung und Super-Admin.
--   * anon: nichts. Endgültig löschen: nur der Zeitplan, erst 2 Jahre nach dem Löschen (Aufbewahrung, § 16 ArbZG). Das Protokoll bleibt.
-- Sicherung (W24): die drei Tabellen kommen in w24_tabellen_liste (Abschnitt 7); der Rückbau darf sie dort stehen lassen (fehlende Tabellen überspringt W24).

-- ===== 1. Tabellen =====
create table if not exists public.arbeitszeit_einstellungen (
  fahrschule_id uuid primary key references public.fahrschulen(id) on delete cascade,
  aktiv boolean not null default false,
  geaendert_am timestamptz not null default now()
);

create table if not exists public.arbeitszeiten (
  id uuid primary key default gen_random_uuid(),
  fahrschule_id uuid not null references public.fahrschulen(id) on delete restrict,
  person_art text not null check (person_art in ('profil','buero')),
  person_id uuid not null,
  person_name text,
  datum date not null,                          -- Tag des Beginns (Europe/Berlin), setzt der Auslöser
  beginn timestamptz not null,
  ende timestamptz,                             -- null = läuft noch
  pausen jsonb not null default '[]'::jsonb,    -- [{"von": ts, "bis": ts|null}]
  grund text,                                   -- freiwillige Begründung einer Korrektur
  nachtraeglich boolean not null default false, -- wurde nachgetragen oder geändert (setzt der Auslöser)
  erstellt_am timestamptz not null default now(),
  geaendert_am timestamptz not null default now(),
  geloescht_am timestamptz,                     -- null = aktiv, sonst ausgeblendet (Papierkorb, nach 2 Jahren endgültig weg)
  aenderung_spaet boolean not null default false, -- Merker je Zeile fürs Protokoll, setzt IMMER der Auslöser
  constraint az_ende check (ende is null or (ende > beginn and ende - beginn <= interval '24 hours')),
  constraint az_grund check (grund is null or length(grund) <= 300),
  constraint az_pausen check (jsonb_typeof(pausen) = 'array' and jsonb_array_length(pausen) <= 20)
);
alter table public.arbeitszeiten add column if not exists aenderung_spaet boolean not null default false;
create index if not exists az_fs_datum on public.arbeitszeiten (fahrschule_id, datum);
create index if not exists az_person_datum on public.arbeitszeiten (person_art, person_id, datum);
create unique index if not exists az_eine_offen on public.arbeitszeiten (person_art, person_id) where ende is null and geloescht_am is null;

create table if not exists public.arbeitszeit_protokoll (
  id bigint generated always as identity primary key,
  fahrschule_id uuid not null,
  zeit_id uuid not null,           -- ohne Fremdschlüssel: bleibt nach dem endgültigen Löschen
  person_art text not null,
  person_id uuid not null,
  person_name text,
  datum date,
  aktion text not null check (aktion in ('stempel','korrektur','nachtrag','geloescht','wiederhergestellt','endgueltig_geloescht')),
  alt jsonb,
  neu jsonb,
  grund text,
  geaendert_von uuid,
  geaendert_von_name text,
  geaendert_am timestamptz not null default now()
);
create index if not exists azp_fs_zeit on public.arbeitszeit_protokoll (fahrschule_id, zeit_id, geaendert_am);

-- ===== 2. Rechte-Hilfen =====
create or replace function public.az_leitung(fs uuid) returns boolean
 language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(public.zm_darf(fs) and (public.is_super_admin(auth.uid()) or public.is_fahrschule_admin(auth.uid())), false);
$function$;

-- „Gehört der Eintrag mir?“ Büro-Konto: nur die Person, deren PIN-Sitzung die Anfrage trägt.
create or replace function public.az_eigen(fs uuid, art text, pid uuid) returns boolean
 language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(fs is not null and fs = public.k5_meine_fahrschule() and (
      (art = 'profil' and pid = auth.uid() and not public.is_buero(auth.uid()))
      or (art = 'buero' and public.is_buero(auth.uid()) and exists (
            select 1 from public.buero_sitzung_zeile() s where s.person_id = pid and s.fahrschule_id = fs))
    ), false);
$function$;

create or replace function public.az_darf_lesen(fs uuid, art text, pid uuid) returns boolean
 language sql stable security definer set search_path to 'public'
as $function$
  select public.zm_darf(fs) or public.az_eigen(fs, art, pid);
$function$;

create or replace function public.az_darf_schreiben(fs uuid, art text, pid uuid) returns boolean
 language sql stable security definer set search_path to 'public'
as $function$
  select public.az_eigen(fs, art, pid) or public.az_leitung(fs);
$function$;

revoke all on function public.az_leitung(uuid), public.az_eigen(uuid, text, uuid), public.az_darf_lesen(uuid, text, uuid), public.az_darf_schreiben(uuid, text, uuid) from public, anon;
grant execute on function public.az_leitung(uuid), public.az_eigen(uuid, text, uuid), public.az_darf_lesen(uuid, text, uuid), public.az_darf_schreiben(uuid, text, uuid) to authenticated;

-- ===== 3. Prüfen vor dem Speichern =====
create or replace function public.az_pruefen() returns trigger
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  n text;
  p jsonb;
  v timestamptz;
  b timestamptz;
  letzte timestamptz;
  offen boolean := false;
  jetzt timestamptz := now();
  alt_punkte text[] := '{}';
  neu_punkte text[] := '{}';
  neu_alt boolean;
begin
  -- Rechte zuerst prüfen: sonst verrät der Überschneidungs-Fehler fremde Zeiten.
  if auth.uid() is not null and not public.az_darf_schreiben(new.fahrschule_id, new.person_art, new.person_id) then
    raise exception 'Dafür fehlt die Berechtigung' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.fahrschule_id is distinct from old.fahrschule_id
       or new.person_art is distinct from old.person_art or new.person_id is distinct from old.person_id then
      raise exception 'Person und Fahrschule eines Eintrags lassen sich nicht ändern' using errcode = '42501';
    end if;
    new.erstellt_am := old.erstellt_am;
    new.person_name := old.person_name;
    if old.geloescht_am is not null and new.geloescht_am is not null
       and (new.beginn, new.ende, new.pausen) is distinct from (old.beginn, old.ende, old.pausen) then
      raise exception 'Der Eintrag liegt im Papierkorb. Erst wiederherstellen.' using errcode = '22023';
    end if;
  else
    new.erstellt_am := jetzt;
    new.geloescht_am := null;
    if new.person_art = 'profil' then
      select pr.name into n from public.profiles pr
       where pr.id = new.person_id and pr.fahrschule_id = new.fahrschule_id and coalesce(pr.rolle, '') not in ('buero', 'entfernt', '');
    else
      select bp.name into n from public.buero_personen bp where bp.id = new.person_id and bp.fahrschule_id = new.fahrschule_id;
    end if;
    if not found then raise exception 'Diese Person gehört nicht zur Fahrschule' using errcode = '42501'; end if;
    new.person_name := left(n, 80);
  end if;
  new.geaendert_am := clock_timestamp();
  new.datum := (new.beginn at time zone 'Europe/Berlin')::date;
  if new.geloescht_am is not null then
    if tg_op = 'UPDATE' and old.geloescht_am is null then new.geloescht_am := jetzt; else new.geloescht_am := old.geloescht_am; end if;
  end if;

  if new.beginn > jetzt + interval '5 minutes' or coalesce(new.ende, jetzt) > jetzt + interval '5 minutes' then
    raise exception 'Zeiten in der Zukunft sind nicht möglich' using errcode = '22023';
  end if;
  letzte := new.beginn;
  for p in select value from jsonb_array_elements(new.pausen) loop
    if offen then raise exception 'Nur die letzte Pause darf noch laufen' using errcode = '22023'; end if;
    v := (p->>'von')::timestamptz;
    b := (p->>'bis')::timestamptz;
    if v is null or v < letzte or v > jetzt + interval '5 minutes' then raise exception 'Die Pausenzeiten passen nicht zur Arbeitszeit' using errcode = '22023'; end if;
    if b is null then
      if new.ende is not null then raise exception 'Bei beendeter Arbeitszeit braucht jede Pause ein Ende' using errcode = '22023'; end if;
      offen := true;
    else
      if b <= v or b > coalesce(new.ende, jetzt + interval '5 minutes') then raise exception 'Die Pausenzeiten passen nicht zur Arbeitszeit' using errcode = '22023'; end if;
      letzte := b;
    end if;
  end loop;
  if new.ende is not null and offen is false and letzte > new.ende then
    raise exception 'Die Pausenzeiten passen nicht zur Arbeitszeit' using errcode = '22023';
  end if;

  if new.geloescht_am is null and exists (
      select 1 from public.arbeitszeiten a
       where a.person_art = new.person_art and a.person_id = new.person_id and a.id <> new.id and a.geloescht_am is null
         and a.beginn < coalesce(new.ende, greatest(jetzt, new.beginn + interval '1 second'))
         and new.beginn < coalesce(a.ende, greatest(jetzt, a.beginn + interval '1 second'))) then
    raise exception 'Überschneidet sich mit einem anderen Eintrag' using errcode = '23P01';
  end if;

  -- Stempeln = nur neue Zeitpunkte „jetzt“. Alles andere (früher gesetzt, geändert, entfernt) ist nachträglich.
  neu_punkte := array['b' || extract(epoch from new.beginn)::text];
  if new.ende is not null then neu_punkte := neu_punkte || ('e' || extract(epoch from new.ende)::text); end if;
  select neu_punkte || coalesce(array_agg(x.t), '{}') into neu_punkte from (
    select 'v' || extract(epoch from (e->>'von')::timestamptz)::text as t from jsonb_array_elements(new.pausen) e
    union all
    select 's' || extract(epoch from (e->>'bis')::timestamptz)::text from jsonb_array_elements(new.pausen) e where e->>'bis' is not null) x;
  if tg_op = 'UPDATE' then
    alt_punkte := array['b' || extract(epoch from old.beginn)::text];
    if old.ende is not null then alt_punkte := alt_punkte || ('e' || extract(epoch from old.ende)::text); end if;
    select alt_punkte || coalesce(array_agg(x.t), '{}') into alt_punkte from (
      select 'v' || extract(epoch from (e->>'von')::timestamptz)::text as t from jsonb_array_elements(old.pausen) e
      union all
      select 's' || extract(epoch from (e->>'bis')::timestamptz)::text from jsonb_array_elements(old.pausen) e where e->>'bis' is not null) x;
  end if;
  select exists(select 1 from unnest(neu_punkte) t
                 where not (t = any(alt_punkte)) and to_timestamp(substr(t, 2)::double precision) < jetzt - interval '15 minutes')
    into neu_alt;
  if neu_alt or not (alt_punkte <@ neu_punkte) then
    new.nachtraeglich := true;
  else
    new.nachtraeglich := case when tg_op = 'UPDATE' then old.nachtraeglich else false end;
  end if;
  -- Merker je Zeile für das Protokoll: war DIESE Änderung nachträglich? (nicht set_config: beim Sammel-Speichern
  -- laufen alle AFTER-Auslöser erst nach der letzten Zeile)
  new.aenderung_spaet := neu_alt or not (alt_punkte <@ neu_punkte);
  return new;
end $function$;
revoke all on function public.az_pruefen() from public, anon, authenticated;

-- ===== 4. Protokoll: jede Änderung (wer, wann, alt, neu) =====
create or replace function public.az_protokollieren() returns trigger
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  aktion text;
  alt jsonb;
  neu jsonb;
  spaet boolean := new.aenderung_spaet;
  neuer_grund text := new.grund;
  wer text := public.buero_bearbeiter();
begin
  neu := jsonb_build_object('beginn', new.beginn, 'ende', new.ende, 'pausen', new.pausen);
  if tg_op = 'INSERT' then
    aktion := case when spaet then 'nachtrag' else 'stempel' end;
  else
    alt := jsonb_build_object('beginn', old.beginn, 'ende', old.ende, 'pausen', old.pausen);
    if old.geloescht_am is null and new.geloescht_am is not null then aktion := 'geloescht';
    elsif old.geloescht_am is not null and new.geloescht_am is null then aktion := 'wiederhergestellt';
    elsif alt = neu and new.grund is not distinct from old.grund then return null;
    else aktion := case when spaet or alt = neu then 'korrektur' else 'stempel' end;
    end if;
    -- eine alte Begründung nicht an eine spätere Änderung hängen
    if new.grund is not distinct from old.grund then neuer_grund := null; end if;
  end if;
  insert into public.arbeitszeit_protokoll (fahrschule_id, zeit_id, person_art, person_id, person_name, datum, aktion, alt, neu, grund, geaendert_von, geaendert_von_name)
  values (new.fahrschule_id, new.id, new.person_art, new.person_id, new.person_name, new.datum, aktion, alt, neu,
          case when aktion in ('korrektur','nachtrag') then neuer_grund end, auth.uid(), wer);
  return null;
end $function$;
revoke all on function public.az_protokollieren() from public, anon, authenticated;

drop trigger if exists az_pruefen on public.arbeitszeiten;
create trigger az_pruefen before insert or update on public.arbeitszeiten for each row execute function public.az_pruefen();
drop trigger if exists az_protokollieren on public.arbeitszeiten;
create trigger az_protokollieren after insert or update on public.arbeitszeiten for each row execute function public.az_protokollieren();

-- ===== 5. Zugriffsregeln =====
alter table public.arbeitszeit_einstellungen enable row level security;
alter table public.arbeitszeiten enable row level security;
alter table public.arbeitszeit_protokoll enable row level security;
revoke all on public.arbeitszeit_einstellungen, public.arbeitszeiten, public.arbeitszeit_protokoll from public, anon, authenticated;
grant select, insert, update on public.arbeitszeit_einstellungen to authenticated;
grant select, insert, update on public.arbeitszeiten to authenticated;
grant select on public.arbeitszeit_protokoll to authenticated;

drop policy if exists "Zeiterfassung Schalter lesen" on public.arbeitszeit_einstellungen;
create policy "Zeiterfassung Schalter lesen" on public.arbeitszeit_einstellungen for select to authenticated
  using (fahrschule_id = public.k5_meine_fahrschule() or public.is_super_admin(auth.uid()));
drop policy if exists "Zeiterfassung Schalter anlegen Leitung" on public.arbeitszeit_einstellungen;
create policy "Zeiterfassung Schalter anlegen Leitung" on public.arbeitszeit_einstellungen for insert to authenticated
  with check (public.az_leitung(fahrschule_id));
drop policy if exists "Zeiterfassung Schalter aendern Leitung" on public.arbeitszeit_einstellungen;
create policy "Zeiterfassung Schalter aendern Leitung" on public.arbeitszeit_einstellungen for update to authenticated
  using (public.az_leitung(fahrschule_id)) with check (public.az_leitung(fahrschule_id));

drop policy if exists "Arbeitszeit lesen" on public.arbeitszeiten;
create policy "Arbeitszeit lesen" on public.arbeitszeiten for select to authenticated
  using (public.az_darf_lesen(fahrschule_id, person_art, person_id));
drop policy if exists "Arbeitszeit anlegen" on public.arbeitszeiten;
create policy "Arbeitszeit anlegen" on public.arbeitszeiten for insert to authenticated
  with check (public.az_darf_schreiben(fahrschule_id, person_art, person_id));
drop policy if exists "Arbeitszeit aendern" on public.arbeitszeiten;
create policy "Arbeitszeit aendern" on public.arbeitszeiten for update to authenticated
  using (public.az_darf_schreiben(fahrschule_id, person_art, person_id))
  with check (public.az_darf_schreiben(fahrschule_id, person_art, person_id));
-- kein DELETE: nur Papierkorb (geloescht_am)

drop policy if exists "Arbeitszeit Protokoll lesen" on public.arbeitszeit_protokoll;
create policy "Arbeitszeit Protokoll lesen" on public.arbeitszeit_protokoll for select to authenticated
  using (public.az_darf_lesen(fahrschule_id, person_art, person_id));

-- ===== 6. Gelöschte Zeiten nach 2 Jahren endgültig entfernen (nur Zeitplan; das Protokoll bleibt) =====
create or replace function public.arbeitszeit_papierkorb_leeren()
 returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare n integer;
begin
  with weg as (
    delete from public.arbeitszeiten where geloescht_am < now() - interval '2 years'
    returning *
  ), p as (
    insert into public.arbeitszeit_protokoll (fahrschule_id, zeit_id, person_art, person_id, person_name, datum, aktion, alt)
    select fahrschule_id, id, person_art, person_id, person_name, datum, 'endgueltig_geloescht',
           jsonb_build_object('beginn', beginn, 'ende', ende, 'pausen', pausen) from weg
  ) select count(*) into n from weg;
  return n;
end $function$;
revoke all on function public.arbeitszeit_papierkorb_leeren() from public, anon, authenticated;

do $plan$
begin
  if to_regnamespace('cron') is null then raise notice 'R3_T3: pg_cron fehlt – kein Zeitplan'; return; end if;
  perform cron.schedule('arbeitszeit-papierkorb-leeren', '41 3 * * *', 'select public.arbeitszeit_papierkorb_leeren()');
end $plan$;

-- ===== 7. Sicherung (W24): die drei Tabellen gehören wiederherstellbar in die Sicherung =====
-- Ergänzt nur die fehlenden Zeilen in der vorhandenen Liste (wird NICHT ersetzt). Zeiten und Protokoll: „anhaengen“
-- (eine Rücksicherung ergänzt Fehlendes, ändert und löscht nie), der Schalter: „voll“.
do $w24$
declare d text; dazu text := '';
begin
  if to_regprocedure('public.w24_tabellen_liste()') is null then raise notice 'R3_T3: w24_tabellen_liste fehlt'; return; end if;
  d := pg_get_functiondef('public.w24_tabellen_liste()'::regprocedure);
  if strpos(d, '''arbeitszeit_einstellungen''') = 0 then dazu := dazu || E'(23, ''arbeitszeit_einstellungen'', ''fs'', ''fahrschule_id'', ''voll''),\n    '; end if;
  if strpos(d, '''arbeitszeiten''') = 0 then dazu := dazu || E'(96, ''arbeitszeiten'', ''fs'', ''fahrschule_id'', ''anhaengen''),\n    '; end if;
  if strpos(d, '''arbeitszeit_protokoll''') = 0 then dazu := dazu || E'(97, ''arbeitszeit_protokoll'', ''fs'', ''fahrschule_id'', ''anhaengen''),\n    '; end if;
  if dazu = '' then return; end if;
  if d !~* '\mvalues\s*\(' then raise exception 'R3_T3: w24_tabellen_liste hat eine unerwartete Form'; end if;
  execute regexp_replace(d, '\mvalues\s*\(', E'values\n    ' || dazu || '(', 'i');
end $w24$;
