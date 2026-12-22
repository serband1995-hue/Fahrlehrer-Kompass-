-- R3 T1 (22.12.2026): Rechnungen im Büro. NICHT live angewendet; der Lead spielt sie nach der Abnahme ein. Idempotent.
-- Rückweg: supabase/rueckweg/20261222_r3_t1_01_rueckweg.sql (ausgestellte Rechnungen werden NIE gelöscht: Aufbewahrungspflicht).
-- Voraussetzung: fahrschule_einstellung() (20261125_einst_01, Kopf 'beleg.fahrschule'), zm_darf (20261124_zm_01), buero_bearbeiter().
--
-- * rechnung_einstellungen  je Fahrschule: Nummern-Präfix, Umsatzsteuer (regel/klein/frei), Texte, Bank, DATEV-Konten.
-- * rechnung_zaehler        Nummernkreis je Fahrschule und Jahr, lückenlos (Zeilensperre, Nummer und Rechnung in EINER Transaktion).
-- * rechnungen              Entwurf -> Ausstellen (nur rechnung_ausstellen). Ausgestellt: kein UPDATE, kein DELETE, für niemanden.
--                           Storno nur als Storno-Rechnung (rechnung_stornieren): eigene Nummer, verweist aufs Original, negative Beträge.
--                           Entwürfe: Papierkorb (geloescht_am), nach 7 Tagen endgültig weg.
-- Rechte: Büro, Leitung (eigene Fahrschule), Super-Admin (zm_darf). Fahrlehrer und anon: nichts.
-- Die Sicherung (w24) erfasst die neuen Tabellen als „entdeckt“: sie werden gesichert, aber nie zurückgeschrieben.

create table if not exists public.rechnung_einstellungen (
  fahrschule_id uuid primary key references public.fahrschulen(id) on delete cascade,
  daten jsonb not null default '{}'::jsonb check (jsonb_typeof(daten) = 'object' and length(daten::text) <= 8000),
  geaendert_am timestamptz not null default now()
);
alter table public.rechnung_einstellungen enable row level security;
drop policy if exists "Rechnungseinstellungen Buero Leitung" on public.rechnung_einstellungen;
create policy "Rechnungseinstellungen Buero Leitung" on public.rechnung_einstellungen for all to authenticated
  using (public.zm_darf(fahrschule_id)) with check (public.zm_darf(fahrschule_id));
revoke all on public.rechnung_einstellungen from anon, authenticated;
grant select, insert, update on public.rechnung_einstellungen to authenticated;

create table if not exists public.rechnung_zaehler (
  fahrschule_id uuid not null references public.fahrschulen(id) on delete restrict,
  jahr integer not null,
  letzte integer not null default 0 check (letzte >= 0),
  primary key (fahrschule_id, jahr)
);
alter table public.rechnung_zaehler enable row level security;
revoke all on public.rechnung_zaehler from anon, authenticated;

create table if not exists public.rechnungen (
  id uuid primary key default gen_random_uuid(),
  fahrschule_id uuid not null references public.fahrschulen(id) on delete restrict,
  schueler_id text,                      -- bewusst ohne Fremdschlüssel: die Rechnung bleibt, auch wenn der Schüler gelöscht wird
  art text not null default 'rechnung' check (art in ('rechnung','storno')),
  status text not null default 'entwurf' check (status in ('entwurf','ausgestellt')),
  nummer text,
  jahr integer,
  lfd integer,
  datum date,
  leistung_von date,
  leistung_bis date,
  empfaenger jsonb not null default '{}'::jsonb check (jsonb_typeof(empfaenger) = 'object' and length(empfaenger::text) <= 1000),
  posten jsonb not null default '[]'::jsonb check (jsonb_typeof(posten) = 'array' and jsonb_array_length(posten) <= 500),
  zahlungstext text not null default '' check (length(zahlungstext) <= 600),
  aussteller jsonb,
  steuer jsonb,
  netto_cent bigint,
  steuer_cent bigint,
  brutto_cent bigint,
  storno_von uuid references public.rechnungen(id) on delete restrict,
  storno_nummer text,
  storno_datum date,
  grund text,
  erstellt_am timestamptz not null default now(),
  erstellt_von uuid default auth.uid(),
  ausgestellt_am timestamptz,
  ausgestellt_von uuid,
  bearbeiter text,
  geloescht_am timestamptz,
  geaendert_am timestamptz not null default now(), -- Stand des Entwurfs; nur der Server setzt ihn (Ausstellen prüft ihn)
  constraint rechnungen_stand check (
    (status = 'entwurf' and nummer is null and lfd is null and art = 'rechnung' and storno_von is null)
    or (status = 'ausgestellt' and nummer is not null and lfd is not null and jahr is not null and datum is not null
        and brutto_cent is not null and geloescht_am is null and (art = 'storno') = (storno_von is not null)))
);
create unique index if not exists rechnungen_nummer on public.rechnungen (fahrschule_id, nummer) where nummer is not null;
create unique index if not exists rechnungen_lfd on public.rechnungen (fahrschule_id, jahr, lfd) where lfd is not null;
create unique index if not exists rechnungen_ein_storno on public.rechnungen (storno_von) where storno_von is not null;
create index if not exists rechnungen_fs_schueler on public.rechnungen (fahrschule_id, schueler_id);
alter table public.rechnungen enable row level security;

drop policy if exists "Rechnungen lesen Buero Leitung" on public.rechnungen;
create policy "Rechnungen lesen Buero Leitung" on public.rechnungen for select to authenticated using (public.zm_darf(fahrschule_id));
drop policy if exists "Rechnungsentwurf anlegen Buero Leitung" on public.rechnungen;
create policy "Rechnungsentwurf anlegen Buero Leitung" on public.rechnungen for insert to authenticated
  with check (public.zm_darf(fahrschule_id) and status = 'entwurf');
drop policy if exists "Rechnungsentwurf aendern Buero Leitung" on public.rechnungen;
create policy "Rechnungsentwurf aendern Buero Leitung" on public.rechnungen for update to authenticated
  using (public.zm_darf(fahrschule_id) and status = 'entwurf') with check (public.zm_darf(fahrschule_id) and status = 'entwurf');
drop policy if exists "Rechnungsentwurf endgueltig loeschen" on public.rechnungen;
create policy "Rechnungsentwurf endgueltig loeschen" on public.rechnungen for delete to authenticated
  using (public.zm_darf(fahrschule_id) and status = 'entwurf' and geloescht_am is not null);

revoke all on public.rechnungen from anon, authenticated;
grant select, delete on public.rechnungen to authenticated;
-- Der Client darf nur diese Spalten setzen: Nummer, Status, Beträge, Aussteller und Steuer kommen ausschließlich vom Server
grant insert (fahrschule_id, schueler_id, leistung_von, leistung_bis, empfaenger, posten, zahlungstext) on public.rechnungen to authenticated;
grant update (leistung_von, leistung_bis, empfaenger, posten, zahlungstext, geloescht_am) on public.rechnungen to authenticated;

-- Schutz (bewusst NICHT security definer: current_user zeigt, ob der Aufruf direkt vom Client kommt)
create or replace function public.rechnungen_schutz()
 returns trigger language plpgsql set search_path to 'public'
as $function$
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'Rechnungen können nicht geleert werden (Aufbewahrungspflicht).' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    if old.status <> 'entwurf' then
      raise exception 'Eine ausgestellte Rechnung kann nicht gelöscht werden (Aufbewahrungspflicht). Bitte stornieren.' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if old.status <> 'entwurf' then
      raise exception 'Eine ausgestellte Rechnung kann nicht geändert werden. Bitte stornieren.' using errcode = '42501';
    end if;
    if new.fahrschule_id is distinct from old.fahrschule_id or new.schueler_id is distinct from old.schueler_id or new.id is distinct from old.id then
      raise exception 'Schüler und Fahrschule eines Entwurfs bleiben fest.' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'UPDATE' then new.geaendert_am := clock_timestamp(); end if;
  if current_user in ('authenticated', 'anon') then
    if new.status <> 'entwurf' or new.nummer is not null or new.lfd is not null or new.storno_von is not null then
      raise exception 'Ausstellen geht nur über „Ausstellen“.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;
drop trigger if exists rechnungen_schutz on public.rechnungen;
create trigger rechnungen_schutz before insert or update or delete on public.rechnungen
  for each row execute function public.rechnungen_schutz();
drop trigger if exists rechnungen_schutz_leeren on public.rechnungen;
create trigger rechnungen_schutz_leeren before truncate on public.rechnungen
  for each statement execute function public.rechnungen_schutz();

-- Nächste Nummer (Zeilensperre bis zum Ende der Transaktion; bricht sie ab, wird auch der Zähler zurückgerollt: keine Lücke)
create or replace function public.rechnung_nummer_nehmen(p_fs uuid, p_jahr integer)
 returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare n integer;
begin
  insert into public.rechnung_zaehler (fahrschule_id, jahr, letzte) values (p_fs, p_jahr, 0) on conflict (fahrschule_id, jahr) do nothing;
  update public.rechnung_zaehler set letzte = letzte + 1 where fahrschule_id = p_fs and jahr = p_jahr returning letzte into n;
  return n;
end $function$;
revoke all on function public.rechnung_nummer_nehmen(uuid, integer) from public, anon, authenticated;

create or replace function public.rechnung_nummer_text(p_praefix text, p_jahr integer, p_lfd integer)
 returns text language sql immutable set search_path to 'public'
as $function$
  select coalesce(nullif(left(regexp_replace(upper(coalesce(p_praefix, '')), '[^A-Z0-9-]', '', 'g'), 10), ''), 'RE')
         || '-' || p_jahr::text || '-' || case when p_lfd < 10000 then lpad(p_lfd::text, 4, '0') else p_lfd::text end;
$function$;

-- p_stand = geaendert_am des Entwurfs, den der Mensch bestätigt hat; ohne ihn oder bei anderem Stand wird nicht ausgestellt
drop function if exists public.rechnung_ausstellen(uuid);
create or replace function public.rechnung_ausstellen(p_id uuid, p_stand timestamptz default null)
 returns public.rechnungen language plpgsql security definer set search_path to 'public'
as $function$
declare
  r public.rechnungen;
  e jsonb;
  kopf jsonb;
  st jsonb;
  modus text;
  satz numeric := 0;
  hinweis text := '';
  p jsonb;
  neu jsonb := '[]'::jsonb;
  menge numeric;
  einzel bigint;
  c bigint;
  brutto bigint := 0;
  netto bigint;
  heute date := (now() at time zone 'Europe/Berlin')::date;
  jahr_ integer;
  n integer;
begin
  select * into r from public.rechnungen where id = p_id for update;
  if not found or not public.zm_darf(r.fahrschule_id) then raise exception 'Rechnung nicht gefunden oder keine Berechtigung' using errcode = '42501'; end if;
  if r.status <> 'entwurf' then raise exception 'Diese Rechnung ist schon ausgestellt' using errcode = '22023'; end if;
  if r.geloescht_am is not null then raise exception 'Der Entwurf liegt im Papierkorb' using errcode = '22023'; end if;
  if p_stand is null then raise exception 'Bitte die Seite neu laden und noch einmal ausstellen' using errcode = '22023'; end if;
  if r.geaendert_am is distinct from p_stand then raise exception 'Der Entwurf wurde inzwischen geändert. Bitte neu ansehen und noch einmal ausstellen.' using errcode = '22023'; end if;

  select daten into e from public.rechnung_einstellungen where fahrschule_id = r.fahrschule_id;
  e := coalesce(e, '{}'::jsonb);
  kopf := coalesce(public.fahrschule_einstellung(r.fahrschule_id, 'beleg.fahrschule'), '{}'::jsonb);
  if coalesce(btrim(kopf ->> 'name'), '') = '' then
    kopf := kopf || jsonb_build_object('name', coalesce((select name from public.fahrschulen where id = r.fahrschule_id), ''));
  end if;
  if coalesce(btrim(kopf ->> 'name'), '') = '' or coalesce(btrim(kopf ->> 'anschrift'), '') = '' then
    raise exception 'Name und Anschrift der Fahrschule fehlen' using errcode = '22023';
  end if;
  if coalesce(btrim(kopf ->> 'steuernummer'), '') = '' and coalesce(btrim(kopf ->> 'ustid'), '') = '' then
    raise exception 'Steuernummer oder USt-IdNr. der Fahrschule fehlt' using errcode = '22023';
  end if;
  kopf := kopf || jsonb_build_object('iban', coalesce(e ->> 'iban', ''), 'bank', coalesce(e ->> 'bank', ''));

  modus := coalesce(e ->> 'ust_modus', '');
  if modus = 'regel' then
    begin satz := replace(coalesce(e ->> 'ust_satz', ''), ',', '.')::numeric; exception when others then satz := 0; end;
    if not (satz > 0 and satz < 100) then raise exception 'Steuersatz fehlt' using errcode = '22023'; end if;
  elsif modus = 'klein' then
    hinweis := coalesce(nullif(btrim(e ->> 'hinweis_klein'), ''), 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet (Kleinunternehmer).');
  elsif modus = 'frei' then
    hinweis := btrim(coalesce(e ->> 'hinweis_frei', ''));
    if hinweis = '' then raise exception 'Hinweistext zur Steuerbefreiung fehlt' using errcode = '22023'; end if;
  else
    raise exception 'Die Umsatzsteuer-Einstellung für Rechnungen fehlt' using errcode = '22023';
  end if;
  st := jsonb_build_object('modus', modus, 'satz', satz, 'hinweis', hinweis);

  if coalesce(btrim(r.empfaenger ->> 'name'), '') = '' or coalesce(btrim(r.empfaenger ->> 'anschrift'), '') = '' then
    raise exception 'Name und Anschrift des Empfängers fehlen' using errcode = '22023';
  end if;
  if r.leistung_von is null or r.leistung_bis is null or r.leistung_von > r.leistung_bis then
    raise exception 'Leistungszeitraum fehlt' using errcode = '22023';
  end if;
  if jsonb_array_length(r.posten) = 0 then raise exception 'Die Rechnung hat keine Position' using errcode = '22023'; end if;
  -- Beträge rechnet der Server aus Menge und Einzelpreis (was der Client als Summe schickt, zählt nicht)
  for p in select value from jsonb_array_elements(r.posten) loop
    if jsonb_typeof(p) <> 'object' or coalesce(btrim(p ->> 'text'), '') = '' then raise exception 'Eine Position hat keinen Text' using errcode = '22023'; end if;
    begin menge := (p ->> 'menge')::numeric; einzel := (p ->> 'einzel_cent')::bigint;
    exception when others then raise exception 'Menge oder Preis einer Position ist ungültig' using errcode = '22023'; end;
    if menge is null or einzel is null or menge <= 0 or menge > 10000 or abs(einzel) > 10000000 then
      raise exception 'Menge oder Preis einer Position ist ungültig' using errcode = '22023';
    end if;
    c := round(menge * einzel);
    brutto := brutto + c;
    neu := neu || jsonb_build_array(p || jsonb_build_object('cent', c));
  end loop;
  if brutto <= 0 then raise exception 'Der Rechnungsbetrag muss größer als 0 sein' using errcode = '22023'; end if;
  netto := case when modus = 'regel' then round(brutto * 100 / (100 + satz)) else brutto end;

  jahr_ := extract(year from heute)::integer;
  n := public.rechnung_nummer_nehmen(r.fahrschule_id, jahr_);
  update public.rechnungen set
    status = 'ausgestellt', jahr = jahr_, lfd = n, nummer = public.rechnung_nummer_text(e ->> 'praefix', jahr_, n), datum = heute,
    posten = neu, aussteller = kopf, steuer = st, brutto_cent = brutto, netto_cent = netto, steuer_cent = brutto - netto,
    ausgestellt_am = now(), ausgestellt_von = auth.uid(), bearbeiter = nullif(coalesce(public.buero_bearbeiter(), ''), '')
  where id = r.id returning * into r;
  return r;
end $function$;
revoke all on function public.rechnung_ausstellen(uuid, timestamptz) from public, anon;
grant execute on function public.rechnung_ausstellen(uuid, timestamptz) to authenticated;

create or replace function public.rechnung_stornieren(p_id uuid, p_grund text)
 returns public.rechnungen language plpgsql security definer set search_path to 'public'
as $function$
declare
  o public.rechnungen;
  r public.rechnungen;
  e jsonb;
  neu jsonb;
  heute date := (now() at time zone 'Europe/Berlin')::date;
  jahr_ integer;
  n integer;
begin
  select * into o from public.rechnungen where id = p_id for update;
  if not found or not public.zm_darf(o.fahrschule_id) then raise exception 'Rechnung nicht gefunden oder keine Berechtigung' using errcode = '42501'; end if;
  if o.status <> 'ausgestellt' or o.art <> 'rechnung' then raise exception 'Nur eine ausgestellte Rechnung kann storniert werden' using errcode = '22023'; end if;
  if exists (select 1 from public.rechnungen where storno_von = o.id) then raise exception 'Diese Rechnung ist schon storniert' using errcode = '22023'; end if;
  if coalesce(btrim(p_grund), '') = '' then raise exception 'Bitte einen Grund angeben' using errcode = '22023'; end if;
  select daten into e from public.rechnung_einstellungen where fahrschule_id = o.fahrschule_id;
  select coalesce(jsonb_agg(x || jsonb_build_object('einzel_cent', -((x ->> 'einzel_cent')::bigint), 'cent', -((x ->> 'cent')::bigint)) order by i), '[]'::jsonb)
    into neu from jsonb_array_elements(o.posten) with ordinality as t(x, i);
  jahr_ := extract(year from heute)::integer;
  n := public.rechnung_nummer_nehmen(o.fahrschule_id, jahr_);
  insert into public.rechnungen (fahrschule_id, schueler_id, art, status, nummer, jahr, lfd, datum, leistung_von, leistung_bis, empfaenger, posten, zahlungstext,
      aussteller, steuer, netto_cent, steuer_cent, brutto_cent, storno_von, storno_nummer, storno_datum, grund, ausgestellt_am, ausgestellt_von, bearbeiter)
    values (o.fahrschule_id, o.schueler_id, 'storno', 'ausgestellt', public.rechnung_nummer_text(e ->> 'praefix', jahr_, n), jahr_, n, heute,
      o.leistung_von, o.leistung_bis, o.empfaenger, neu, '', o.aussteller, o.steuer, -o.netto_cent, -o.steuer_cent, -o.brutto_cent,
      o.id, o.nummer, o.datum, left(btrim(p_grund), 200), now(), auth.uid(), nullif(coalesce(public.buero_bearbeiter(), ''), ''))
    returning * into r;
  return r;
end $function$;
revoke all on function public.rechnung_stornieren(uuid, text) from public, anon;
grant execute on function public.rechnung_stornieren(uuid, text) to authenticated;

-- Entwürfe im Papierkorb: nach 7 Tagen endgültig weg (ausgestellte Rechnungen sind davon nie betroffen)
create or replace function public.rechnung_papierkorb_leeren()
 returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare n integer;
begin
  delete from public.rechnungen where status = 'entwurf' and geloescht_am < now() - interval '7 days';
  get diagnostics n = row_count;
  return n;
end $function$;
revoke all on function public.rechnung_papierkorb_leeren() from public, anon, authenticated;

do $plan$
begin
  if to_regnamespace('cron') is null then raise notice 'R3 T1: pg_cron fehlt – Papierkorb leert das Büro beim Öffnen'; return; end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'rechnung-papierkorb-leeren';
  perform cron.schedule('rechnung-papierkorb-leeren', '41 3 * * *', 'select public.rechnung_papierkorb_leeren()');
end $plan$;

-- Prüf-Abfrage (erwartet: tabellen=3, rls=true, client_nummer=false, anon_stellt_aus=false)
select
  (select count(*) from pg_tables where schemaname = 'public' and tablename in ('rechnungen','rechnung_zaehler','rechnung_einstellungen')) as tabellen,
  (select bool_and(relrowsecurity) from pg_class where oid in ('public.rechnungen'::regclass, 'public.rechnung_zaehler'::regclass, 'public.rechnung_einstellungen'::regclass)) as rls,
  has_column_privilege('authenticated', 'public.rechnungen', 'nummer', 'update') as client_nummer,
  has_function_privilege('anon', 'public.rechnung_ausstellen(uuid, timestamptz)', 'execute') as anon_stellt_aus;
