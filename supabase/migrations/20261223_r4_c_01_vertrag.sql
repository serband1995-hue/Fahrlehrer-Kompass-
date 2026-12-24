-- Runde 4, Teil C1 (23.12.2026): Ausbildungsvertrag aus der Schülerakte.
-- 🗣 Serband: „einen fertigen Ausbildungsvertrag als Vorlage erstellen der sofort ausgedruckt werden kann wenn alle Daten eingetragen wurden mit Logo“
-- 1. fahrschule_briefkopf:     Firmendaten, Logo, AGB-Text je Fahrschule (nichts davon steht fest im Code)
-- 2. schueler_vertragsdaten:   Vor-/Nachname, Geburtsdatum und -ort, Eltern, BF17, vereinbarte Reaktivierung. Eigene Tabelle, weil Fahrlehrer
--                              diese Angaben nicht brauchen (Datensparsamkeit): lesen und schreiben nur Büro, Leitung, Super-Admin.
-- 3. ausbildungsvertraege:     jeder gedruckte/unterschriebene Vertrag als feste Kopie (inhalt). Preise und Text ändern sich danach nie.
-- Wiederholbar. Rückweg: supabase/rueckweg/20261223_r4_c_01_rueckweg.sql
begin;
-- Ist die Handy-Unterschrift (r4_c_02) schon eingespielt, würde dieses Skript ihre Schutzregeln durch die älteren ersetzen: dann abbrechen
do $schutz$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ausbildungsvertraege' and column_name = 'pruefsumme') then
    raise exception 'r4_c_02 ist schon eingespielt. Erst dessen Rückweg ausführen, dann dieses Skript und danach r4_c_02.';
  end if;
end $schutz$;

-- ===== 1. Briefkopf =====
create table if not exists public.fahrschule_briefkopf (
  fahrschule_id uuid primary key references public.fahrschulen(id) on delete cascade,
  name text not null default '' check (length(name) <= 160),
  vertreten text not null default '' check (length(vertreten) <= 160),
  strasse text not null default '' check (length(strasse) <= 120),
  plz text not null default '' check (plz = '' or plz ~ '^[0-9]{5}$'),
  ort text not null default '' check (length(ort) <= 80),
  register text not null default '' check (length(register) <= 120),
  telefon text not null default '' check (length(telefon) <= 40),
  email text not null default '' check (length(email) <= 200),
  ustid text not null default '' check (length(ustid) <= 40),
  aufsicht text not null default '' check (length(aufsicht) <= 160),
  farbe text not null default '' check (farbe = '' or farbe ~ '^#[0-9A-Fa-f]{6}$'),
  logo text check (logo is null or (logo ~ '^data:image/jpeg;base64,' and length(logo) <= 300000)),
  agb_url text not null default '' check (length(agb_url) <= 200),
  datenschutz_url text not null default '' check (length(datenschutz_url) <= 200),
  agb_text text not null default '' check (length(agb_text) <= 60000),
  agb_stand date,
  preise_fest_monate integer not null default 6 check (preise_fest_monate between 1 and 36),
  abrechnung_tage integer not null default 3 check (abrechnung_tage between 0 and 60),
  theorie_wieder_prozent integer not null default 0 check (theorie_wieder_prozent between 0 and 50), -- weiterer Theorieunterricht nach nicht bestandener Prüfung, in % des Grundbetrags; 0 = steht nicht im Vertrag
  preise_hinweis text not null default '' check (length(preise_hinweis) <= 200),
  -- Führerscheinstellen für die Bestätigung mit Checkliste: [{name, plz, termin, antrag, stempelfeld}]
  behoerden jsonb not null default '[]'::jsonb check (jsonb_typeof(behoerden) = 'array' and jsonb_array_length(behoerden) <= 20 and length(behoerden::text) <= 20000),
  pruefort text not null default '' check (length(pruefort) <= 80),
  pruefstelle text not null default '' check (length(pruefstelle) <= 80),
  geaendert_am timestamptz not null default now(),
  geaendert_von uuid default auth.uid()
);
alter table public.fahrschule_briefkopf enable row level security;
revoke all on public.fahrschule_briefkopf from anon, authenticated;
grant select, insert, update on public.fahrschule_briefkopf to authenticated;
drop policy if exists "Briefkopf Buero Leitung" on public.fahrschule_briefkopf;
create policy "Briefkopf Buero Leitung" on public.fahrschule_briefkopf for all to authenticated
  using (public.zm_darf(fahrschule_id)) with check (public.zm_darf(fahrschule_id));

create or replace function public.briefkopf_stempel() returns trigger
 language plpgsql set search_path to 'public'
as $function$ begin new.geaendert_am := now(); new.geaendert_von := auth.uid(); return new; end $function$;
drop trigger if exists trg_briefkopf_stempel on public.fahrschule_briefkopf;
create trigger trg_briefkopf_stempel before insert or update on public.fahrschule_briefkopf for each row execute function public.briefkopf_stempel();

-- ===== 2. Vertragsdaten je Schüler =====
create table if not exists public.schueler_vertragsdaten (
  schueler_id text primary key references public.schueler(id) on delete cascade,
  fahrschule_id uuid not null references public.fahrschulen(id) on delete cascade,
  vorname text not null default '' check (length(vorname) <= 60),
  nachname text not null default '' check (length(nachname) <= 60),
  geburtsdatum date check (geburtsdatum is null or geburtsdatum between date '1900-01-01' and date '2100-01-01'),
  geburtsort text not null default '' check (length(geburtsort) <= 80),
  eltern text[] not null default '{}' check (cardinality(eltern) <= 2 and length(array_to_string(eltern, '')) <= 200),
  bf17 boolean not null default false,
  reakt_cent integer check (reakt_cent is null or reakt_cent between 0 and 10000000), -- vereinbarter Betrag; null = Preisliste
  reakt_am date,
  reakt_mit text not null default '' check (length(reakt_mit) <= 100),                 -- mit wem vereinbart
  geaendert_am timestamptz not null default now(),
  grund_cent integer check (grund_cent is null or grund_cent between 0 and 10000000), -- Grundbetrag laut unterschriebenem Vertrag (Umschreibung, Auffrischung …); 0 = ohne; null = Preisliste oder Paket
  geaendert_von uuid default auth.uid(),
  constraint sv_reakt check (reakt_cent is null or reakt_am is not null)
);
alter table public.schueler_vertragsdaten add column if not exists grund_cent integer check (grund_cent is null or grund_cent between 0 and 10000000);
create index if not exists sv_fs on public.schueler_vertragsdaten (fahrschule_id);
alter table public.schueler_vertragsdaten enable row level security;
revoke all on public.schueler_vertragsdaten from anon, authenticated;
grant select, insert, update on public.schueler_vertragsdaten to authenticated;
drop policy if exists "Vertragsdaten Buero Leitung" on public.schueler_vertragsdaten;
create policy "Vertragsdaten Buero Leitung" on public.schueler_vertragsdaten for all to authenticated
  using (public.zm_darf(fahrschule_id)) with check (public.zm_darf(fahrschule_id));

create or replace function public.vertragsdaten_schutz() returns trigger
 language plpgsql security definer set search_path to 'public'
as $function$
declare fs uuid; a text; n text;
begin
  select s.fahrschule_id into fs from public.schueler s where s.id = new.schueler_id;
  if fs is null or fs <> new.fahrschule_id then raise exception 'Schüler gehört nicht zu dieser Fahrschule' using errcode = '22023'; end if;
  if tg_op = 'UPDATE' and new.schueler_id <> old.schueler_id then raise exception 'Vertragsdaten gehören fest zu einem Schüler' using errcode = '22023'; end if;
  new.geaendert_am := now(); new.geaendert_von := auth.uid();
  if new.reakt_cent is null then new.reakt_am := null; new.reakt_mit := ''; end if;
  -- Absprachen über Geld stehen im Protokoll (wer, wann, alt, neu)
  a := case when tg_op = 'UPDATE' and old.reakt_cent is not null then (old.reakt_cent / 100.0)::numeric(12,2)::text || ' € am ' || to_char(old.reakt_am, 'DD.MM.YYYY') || coalesce(', mit ' || nullif(old.reakt_mit, ''), '') end;
  n := case when new.reakt_cent is not null then (new.reakt_cent / 100.0)::numeric(12,2)::text || ' € am ' || to_char(new.reakt_am, 'DD.MM.YYYY') || coalesce(', mit ' || nullif(new.reakt_mit, ''), '') end;
  if a is distinct from n then
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter)
    values (new.fahrschule_id, 'schueler_vertragsdaten', new.schueler_id, 'reaktivierung_vereinbart', a, n, auth.uid(), nullif(coalesce(public.buero_bearbeiter(), ''), ''));
  end if;
  if (case when tg_op = 'UPDATE' then old.grund_cent end) is distinct from new.grund_cent then
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter)
    values (new.fahrschule_id, 'schueler_vertragsdaten', new.schueler_id, 'grundbetrag_vertrag', case when tg_op = 'UPDATE' then (old.grund_cent / 100.0)::numeric(12,2)::text || ' €' end,
            (new.grund_cent / 100.0)::numeric(12,2)::text || ' €', auth.uid(), nullif(coalesce(public.buero_bearbeiter(), ''), ''));
  end if;
  return new;
end $function$;
drop trigger if exists trg_vertragsdaten_schutz on public.schueler_vertragsdaten;
create trigger trg_vertragsdaten_schutz before insert or update on public.schueler_vertragsdaten for each row execute function public.vertragsdaten_schutz();

-- ===== 3. Verträge =====
create table if not exists public.ausbildungsvertraege (
  id uuid primary key default gen_random_uuid(),
  fahrschule_id uuid not null references public.fahrschulen(id) on delete restrict,
  schueler_id text not null,                      -- bewusst ohne Fremdschlüssel: ein unterschriebener Vertrag überlebt das Löschen des Schülers
  status text not null default 'gedruckt' check (status in ('gedruckt', 'unterschrieben', 'ersetzt')),
  weg text not null default 'papier' check (weg in ('papier')), -- C2 ergänzt „tablet“ und „online“
  fassung text not null check (length(fassung) between 1 and 40),
  vertrag_am date not null,                       -- Datum auf dem Vertrag
  inhalt jsonb not null check (jsonb_typeof(inhalt) = 'object' and length(inhalt::text) <= 500000),
  unterschrieben_am date,
  vorher jsonb,                                   -- gedruckt: Absprache zur Reaktivierung beim Drucken; unterschrieben: Stand der Akte davor (für Rückgängig), darin „druck“ = die Absprache beim Drucken
  bearbeiter text,
  erstellt_am timestamptz not null default now(),
  erstellt_von uuid default auth.uid(),
  constraint av_unterschrieben check ((status = 'unterschrieben') <= (unterschrieben_am is not null))
);
create index if not exists av_schueler on public.ausbildungsvertraege (fahrschule_id, schueler_id, erstellt_am desc);
create unique index if not exists av_ein_offener on public.ausbildungsvertraege (schueler_id) where status = 'gedruckt';
alter table public.ausbildungsvertraege enable row level security;
revoke all on public.ausbildungsvertraege from anon, authenticated;
grant select on public.ausbildungsvertraege to authenticated; -- schreiben nur über die Funktionen unten
drop policy if exists "Ausbildungsvertraege lesen" on public.ausbildungsvertraege;
create policy "Ausbildungsvertraege lesen" on public.ausbildungsvertraege for select to authenticated using (public.zm_darf(fahrschule_id));

create or replace function public.ausbildungsvertrag_fest() returns trigger
 language plpgsql set search_path to 'public'
as $function$
begin
  if new.id is distinct from old.id or new.fahrschule_id is distinct from old.fahrschule_id or new.schueler_id is distinct from old.schueler_id or new.fassung is distinct from old.fassung
     or new.vertrag_am is distinct from old.vertrag_am or new.inhalt is distinct from old.inhalt or new.weg is distinct from old.weg
     or new.erstellt_am is distinct from old.erstellt_am or new.erstellt_von is distinct from old.erstellt_von then
    raise exception 'Ein Vertrag kann nicht mehr geändert werden. Bitte einen neuen machen.' using errcode = '22023';
  end if;
  return new;
end $function$;
drop trigger if exists trg_ausbildungsvertrag_fest on public.ausbildungsvertraege;
create trigger trg_ausbildungsvertrag_fest before update on public.ausbildungsvertraege for each row execute function public.ausbildungsvertrag_fest();

-- Neuer Vertrag als feste Kopie. Ein noch nicht unterschriebener Vertrag desselben Schülers wird dabei ersetzt.
create or replace function public.vertrag_anlegen(p_schueler text, p_fassung text, p_inhalt jsonb)
 returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare s public.schueler; d public.schueler_vertragsdaten; neu uuid; tag date;
begin
  select * into s from public.schueler where id = p_schueler for update;
  if not found or not coalesce(public.zm_darf(s.fahrschule_id), false) then raise exception 'Verträge macht nur das Büro oder die Leitung.' using errcode = '42501'; end if;
  if jsonb_typeof(p_inhalt) is distinct from 'object' or jsonb_typeof(p_inhalt->'firma') is distinct from 'object' or jsonb_typeof(p_inhalt->'schueler') is distinct from 'object'
     or jsonb_typeof(p_inhalt->'regeln') is distinct from 'object' or jsonb_typeof(p_inhalt->'posten') is distinct from 'array' or coalesce(p_inhalt->>'datum', '') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'Der Vertrag ist nicht vollständig.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_inhalt->'grund_cent') = 'number' and (p_inhalt->>'grund_cent')::numeric not between 0 and 10000000 then raise exception 'Bitte den Grundbetrag prüfen.' using errcode = '22023'; end if;
  tag := (p_inhalt->>'datum')::date;
  if tag > (now() at time zone 'Europe/Berlin')::date + 31 then raise exception 'Das Vertragsdatum liegt zu weit in der Zukunft.' using errcode = '22023'; end if;
  update public.ausbildungsvertraege set status = 'ersetzt' where schueler_id = p_schueler and status = 'gedruckt';
  -- vorher = Absprache zur Reaktivierung beim Drucken: so ist beim Unterschreiben klar, ob danach noch etwas anderes vereinbart wurde
  select * into d from public.schueler_vertragsdaten where schueler_id = p_schueler;
  insert into public.ausbildungsvertraege (fahrschule_id, schueler_id, fassung, vertrag_am, inhalt, bearbeiter, vorher)
  values (s.fahrschule_id, p_schueler, p_fassung, tag, p_inhalt, nullif(coalesce(public.buero_bearbeiter(), ''), ''),
          jsonb_build_object('reakt_cent', d.reakt_cent, 'reakt_am', d.reakt_am, 'reakt_mit', coalesce(d.reakt_mit, ''))) returning id into neu;
  return neu;
end $function$;

/* Papier ist unterschrieben zurück: Vertrag gilt. Die Akte bekommt Vertragsdatum, Grundbetrag und vereinbarte Reaktivierung aus genau diesem Vertrag.
   Steht in der Akte schon ein ANDERES Vertragsdatum (davon hängen Preise und Fristen ab), entscheidet p_akte_datum:
   'fragen' = nichts eintragen und zurückmelden, 'ersetzen' = Datum aus dem Vertrag, 'behalten' = Datum der Akte bleibt. */
create or replace function public.vertrag_unterschrieben(p_vertrag uuid, p_am date, p_akte_datum text default 'fragen')
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare v public.ausbildungsvertraege; s public.schueler; d public.schueler_vertragsdaten; cent integer; grund integer; spaeter boolean;
begin
  perform 1 from public.schueler where id = (select schueler_id from public.ausbildungsvertraege where id = p_vertrag) for update; -- immer erst der Schüler, dann der Vertrag (wie vertrag_anlegen): kein gegenseitiges Warten
  select * into v from public.ausbildungsvertraege where id = p_vertrag for update;
  if not found or not coalesce(public.zm_darf(v.fahrschule_id), false) then raise exception 'Verträge macht nur das Büro oder die Leitung.' using errcode = '42501'; end if;
  if v.status <> 'gedruckt' then raise exception 'Dieser Vertrag ist schon %.', case v.status when 'ersetzt' then 'durch einen neuen ersetzt' else 'als unterschrieben eingetragen' end using errcode = '22023'; end if;
  if p_am is null or p_am > (now() at time zone 'Europe/Berlin')::date or p_am < v.vertrag_am - 31 then raise exception 'Bitte das Datum der Unterschrift prüfen.' using errcode = '22023'; end if;
  select * into s from public.schueler where id = v.schueler_id for update;
  if not found or s.fahrschule_id <> v.fahrschule_id then raise exception 'Den Schüler gibt es nicht mehr.' using errcode = '22023'; end if;
  select * into d from public.schueler_vertragsdaten where schueler_id = v.schueler_id;
  if s.vertrag_am is not null and s.vertrag_am <> v.vertrag_am and coalesce(p_akte_datum, '') not in ('ersetzen', 'behalten') then
    return jsonb_build_object('ok', false, 'grund', 'anderes_datum', 'akte', s.vertrag_am, 'vertrag', v.vertrag_am);
  end if;
  cent := case when jsonb_typeof(v.inhalt->'regeln'->'reaktivierung_cent') = 'number' then (v.inhalt->'regeln'->>'reaktivierung_cent')::numeric::integer end;
  grund := case when jsonb_typeof(v.inhalt->'grund_cent') = 'number' then (v.inhalt->>'grund_cent')::numeric::integer end;
  -- nach dem Drucken noch etwas anderes vereinbart: die spätere Absprache gilt weiter (Vertrag: „… oder den Betrag, den Sie im Einzelfall mit uns vereinbaren“)
  spaeter := d.reakt_cent is not null and d.reakt_mit <> 'Ausbildungsvertrag' and v.vorher is not null
             and (d.reakt_cent, d.reakt_am, d.reakt_mit) is distinct from ((v.vorher->>'reakt_cent')::integer, (v.vorher->>'reakt_am')::date, coalesce(v.vorher->>'reakt_mit', ''));
  update public.ausbildungsvertraege set status = 'unterschrieben', unterschrieben_am = p_am,
         vorher = jsonb_build_object('vertrag_am', s.vertrag_am, 'reakt_cent', d.reakt_cent, 'reakt_am', d.reakt_am, 'reakt_mit', d.reakt_mit, 'grund_cent', d.grund_cent, 'druck', v.vorher) where id = v.id;
  if s.vertrag_am is null or p_akte_datum = 'ersetzen' then update public.schueler set vertrag_am = v.vertrag_am where id = s.id and vertrag_am is distinct from v.vertrag_am; end if;
  if cent is not null and not spaeter then
    insert into public.schueler_vertragsdaten (schueler_id, fahrschule_id, reakt_cent, reakt_am, reakt_mit) values (s.id, s.fahrschule_id, cent, v.vertrag_am, 'Ausbildungsvertrag')
    on conflict (schueler_id) do update set reakt_cent = excluded.reakt_cent, reakt_am = excluded.reakt_am, reakt_mit = excluded.reakt_mit;
  end if;
  -- Das Schülerkonto rechnet mit dem Grundbetrag des Vertrags, nicht mit dem normalen der Klasse (Umschreibung!). Vertrag mit Paket: null, der Grundbetrag steckt im Paket.
  if grund is distinct from d.grund_cent then
    insert into public.schueler_vertragsdaten (schueler_id, fahrschule_id, grund_cent) values (s.id, s.fahrschule_id, grund)
    on conflict (schueler_id) do update set grund_cent = excluded.grund_cent;
  end if;
  return jsonb_build_object('ok', true, 'absprache_bleibt', case when spaeter and d.reakt_cent is distinct from cent then d.reakt_cent end);
end $function$;

-- Rückgängig (falscher Schüler, vertippt): der Vertrag ist wieder nur gedruckt, die Akte bekommt ihren alten Stand, sofern dort inzwischen niemand etwas anderes eingetragen hat
create or replace function public.vertrag_unterschrift_zurueck(p_vertrag uuid)
 returns boolean language plpgsql security definer set search_path to 'public'
as $function$
declare v public.ausbildungsvertraege;
begin
  perform 1 from public.schueler where id = (select schueler_id from public.ausbildungsvertraege where id = p_vertrag) for update; -- immer erst der Schüler, dann der Vertrag (wie vertrag_anlegen): kein gegenseitiges Warten
  select * into v from public.ausbildungsvertraege where id = p_vertrag for update;
  if not found or not coalesce(public.zm_darf(v.fahrschule_id), false) then raise exception 'Verträge macht nur das Büro oder die Leitung.' using errcode = '42501'; end if;
  if v.status <> 'unterschrieben' or v.weg <> 'papier' then raise exception 'Das geht nur bei einem Papiervertrag, der als unterschrieben eingetragen ist.' using errcode = '22023'; end if;
  if exists (select 1 from public.ausbildungsvertraege where schueler_id = v.schueler_id and status in ('gedruckt', 'offen')) then raise exception 'Es gibt schon einen neueren Vertrag.' using errcode = '22023'; end if;
  if exists (select 1 from public.ausbildungsvertraege where schueler_id = v.schueler_id and status = 'unterschrieben' and erstellt_am > v.erstellt_am) then raise exception 'Es gibt schon einen neueren unterschriebenen Vertrag. Bitte zuerst den neueren zurücknehmen.' using errcode = '22023'; end if;
  update public.ausbildungsvertraege set status = 'gedruckt', unterschrieben_am = null, vorher = v.vorher->'druck' where id = v.id;
  update public.schueler set vertrag_am = (v.vorher->>'vertrag_am')::date where id = v.schueler_id and vertrag_am = v.vertrag_am; -- „behalten“: das Datum der Akte ist ein anderes, dann passiert hier nichts
  update public.schueler_vertragsdaten set reakt_cent = (v.vorher->>'reakt_cent')::integer, reakt_am = (v.vorher->>'reakt_am')::date, reakt_mit = coalesce(v.vorher->>'reakt_mit', '')
   where schueler_id = v.schueler_id and reakt_mit = 'Ausbildungsvertrag' and reakt_am = v.vertrag_am;
  update public.schueler_vertragsdaten set grund_cent = (v.vorher->>'grund_cent')::integer where schueler_id = v.schueler_id and grund_cent is distinct from (v.vorher->>'grund_cent')::integer;
  return true;
end $function$;

-- Schüler gelöscht: nicht unterschriebene Verträge gehen mit (keine Daten ohne Grund behalten), unterschriebene bleiben
create or replace function public.vertrag_entwuerfe_weg() returns trigger
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  delete from public.ausbildungsvertraege where schueler_id = old.id and status <> 'unterschrieben';
  return old;
end $function$;
drop trigger if exists trg_vertrag_entwuerfe_weg on public.schueler;
create trigger trg_vertrag_entwuerfe_weg after delete on public.schueler for each row execute function public.vertrag_entwuerfe_weg();

revoke all on function public.vertrag_anlegen(text, text, jsonb), public.vertrag_unterschrieben(uuid, date, text), public.vertrag_unterschrift_zurueck(uuid),
  public.briefkopf_stempel(), public.vertragsdaten_schutz(), public.ausbildungsvertrag_fest(), public.vertrag_entwuerfe_weg() from public, anon;
grant execute on function public.vertrag_anlegen(text, text, jsonb), public.vertrag_unterschrieben(uuid, date, text), public.vertrag_unterschrift_zurueck(uuid) to authenticated;

-- ===== Sicherung (W24): sonst werden die Tabellen zwar gesichert, aber nie zurückgeholt. Verträge nur anhängen, nie ändern oder löschen. =====
do $w24$
declare d text; dazu text := '';
begin
  if to_regprocedure('public.w24_tabellen_liste()') is null then raise notice 'R4_C: w24_tabellen_liste fehlt'; return; end if;
  d := pg_get_functiondef('public.w24_tabellen_liste()'::regprocedure);
  if strpos(d, '''fahrschule_briefkopf''') = 0 then dazu := dazu || E'(21, ''fahrschule_briefkopf'', ''fs'', ''fahrschule_id'', ''voll''),\n    '; end if;
  if strpos(d, '''schueler_vertragsdaten''') = 0 then dazu := dazu || E'(53, ''schueler_vertragsdaten'', ''fs'', ''fahrschule_id'', ''voll''),\n    '; end if;
  if strpos(d, '''ausbildungsvertraege''') = 0 then dazu := dazu || E'(92, ''ausbildungsvertraege'', ''fs'', ''fahrschule_id'', ''anhaengen''),\n    '; end if;
  if dazu = '' then return; end if;
  if d !~* '\mvalues\s*\(' then raise exception 'R4_C: w24_tabellen_liste hat eine unerwartete Form'; end if;
  execute regexp_replace(d, '\mvalues\s*\(', E'values\n    ' || dazu || '(', 'i');
end $w24$;
commit;
notify pgrst, 'reload schema';

select to_regclass('public.fahrschule_briefkopf') is not null as briefkopf, to_regclass('public.schueler_vertragsdaten') is not null as vertragsdaten,
       to_regclass('public.ausbildungsvertraege') is not null as vertraege, to_regprocedure('public.vertrag_anlegen(text,text,jsonb)') is not null as anlegen;
