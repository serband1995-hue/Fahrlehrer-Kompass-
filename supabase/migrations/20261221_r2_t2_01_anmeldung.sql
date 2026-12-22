-- R2/T2_01 (21.12.2026) · Online-Anmeldung: Anmelde-Link je Fahrschule, Anmeldungen („Neue Anmeldung“) und Ausbildungsvertrag (ENTWURF).
-- Idempotent. Rückweg: supabase/rueckweg/20261221_r2_t2_01_rueckweg.sql
-- Voraussetzung: zm_darf(fs) (20261124_zm_01), is_super_admin/is_buero/is_fahrschule_admin, k5_meine_fahrschule, fahrschule_einstellungen (20261125_einst_01).
--
-- 1. anmelde_links: GENAU EIN Link je Fahrschule (Zufalls-Schlüssel, 64 Zeichen), standardmäßig AUS. Büro/Leitung/Super-Admin der eigenen Fahrschule
--    lesen; Anlegen, Ein/Aus und „neuer Link“ nur über die drei Funktionen unten (kein direktes Schreiben).
-- 2. anmeldungen: was ein Schüler im Formular anmelden.html ausgefüllt hat. Eingefügt wird NUR von der Edge Function public-anmeldung (Service-Rolle,
--    prüft Eingaben, Honigtopf, Zeitsperre, Ratenbegrenzung). anon hat keinen Zugriff. Büro/Leitung/Super-Admin lesen und ändern ihre Fahrschule.
--    Ablehnen = Papierkorb (status 'abgelehnt' UND geloescht_am), Wiederherstellen = zurück auf 'neu'. Es gibt kein Löschen für Clients.
-- 3. anmelde_vertraege: Ausbildungsvertrag zu einer Anmeldung, Unterschriften als JPEG-Bild, Zeitstempel, Eltern-Unterschrift bei unter 18.
--    Links (Schüler, Eltern) bestehen aus Zufalls-Schlüsseln; gespeichert wird nur der SHA-256-Hash. Eltern-Link läuft nach 14 Tagen ab.
--    Vorbereiten nur über anmeldung_vertrag_vorbereiten(): solange vertrag_fuer_alle() = false nur für den Super-Admin (Schalter VERTRAG_FUER_ALLE).
--    Unterschreiben und PDF ablegen macht ausschließlich die Edge Function (Service-Rolle).
begin;

-- ===== 0. Schalter (Gegenstück zu VERTRAG_FUER_ALLE in anmelden.html, buero-anmeldung.js und supabase/functions/public-anmeldung/regeln.ts) =====
create or replace function public.vertrag_fuer_alle() returns boolean language sql immutable as $$ select false $$;
revoke all on function public.vertrag_fuer_alle() from public, anon;
grant execute on function public.vertrag_fuer_alle() to authenticated;

-- ===== 1. Link je Fahrschule =====
create table if not exists public.anmelde_links (
  fahrschule_id uuid primary key references public.fahrschulen(id) on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  aktiv boolean not null default false,
  erstellt_am timestamptz not null default now(),
  geaendert_am timestamptz not null default now(),
  constraint anmelde_links_token check (token ~ '^[0-9a-f]{32,64}$')
);
alter table public.anmelde_links enable row level security;
revoke all on public.anmelde_links from anon, authenticated;
grant select on public.anmelde_links to authenticated;
drop policy if exists "Anmeldelink lesen Buero Leitung" on public.anmelde_links;
create policy "Anmeldelink lesen Buero Leitung" on public.anmelde_links for select to authenticated using (zm_darf(fahrschule_id));

create or replace function public.anmeldung_link_holen(p_fs uuid) returns public.anmelde_links
 language plpgsql security definer set search_path to 'public' as $function$
declare r public.anmelde_links;
begin
  if p_fs is null or not zm_darf(p_fs) then raise exception 'Keine Berechtigung' using errcode = '42501'; end if;
  insert into public.anmelde_links (fahrschule_id) values (p_fs) on conflict (fahrschule_id) do nothing;
  select * into r from public.anmelde_links where fahrschule_id = p_fs;
  return r;
end $function$;

create or replace function public.anmeldung_link_schalten(p_fs uuid, p_aktiv boolean) returns public.anmelde_links
 language plpgsql security definer set search_path to 'public' as $function$
declare r public.anmelde_links;
begin
  if p_fs is null or not zm_darf(p_fs) then raise exception 'Keine Berechtigung' using errcode = '42501'; end if;
  insert into public.anmelde_links (fahrschule_id) values (p_fs) on conflict (fahrschule_id) do nothing;
  update public.anmelde_links set aktiv = coalesce(p_aktiv, false), geaendert_am = now() where fahrschule_id = p_fs returning * into r;
  return r;
end $function$;

-- „Neuer Link“: der alte Link (und jeder QR-Code darauf) geht sofort nicht mehr. Der Link wird dabei AUS geschaltet, das Büro schaltet bewusst wieder ein.
create or replace function public.anmeldung_link_erneuern(p_fs uuid) returns public.anmelde_links
 language plpgsql security definer set search_path to 'public' as $function$
declare r public.anmelde_links;
begin
  if p_fs is null or not zm_darf(p_fs) then raise exception 'Keine Berechtigung' using errcode = '42501'; end if;
  insert into public.anmelde_links (fahrschule_id) values (p_fs) on conflict (fahrschule_id) do nothing;
  update public.anmelde_links set token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), aktiv = false, geaendert_am = now()
   where fahrschule_id = p_fs returning * into r;
  return r;
end $function$;
revoke all on function public.anmeldung_link_holen(uuid), public.anmeldung_link_schalten(uuid, boolean), public.anmeldung_link_erneuern(uuid) from public, anon;
grant execute on function public.anmeldung_link_holen(uuid), public.anmeldung_link_schalten(uuid, boolean), public.anmeldung_link_erneuern(uuid) to authenticated;

-- ===== 2. Anmeldungen =====
create table if not exists public.anmeldungen (
  id uuid primary key default gen_random_uuid(),
  fahrschule_id uuid not null references public.fahrschulen(id) on delete cascade,
  status text not null default 'neu' check (status in ('neu', 'uebernommen', 'abgelehnt')),
  vorname text not null check (length(btrim(vorname)) between 1 and 60),
  nachname text not null check (length(btrim(nachname)) between 1 and 60),
  geburtsdatum date not null check (geburtsdatum between date '1900-01-01' and date '2100-01-01'),
  telefon text not null check (length(btrim(telefon)) between 6 and 40),
  email text not null check (length(email) <= 200 and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  strasse text not null check (length(btrim(strasse)) between 1 and 120),
  plz text not null check (plz ~ '^[0-9]{5}$'),
  ort text not null check (length(btrim(ort)) between 1 and 80),
  klasse text not null check (klasse in ('B', 'B78', 'B197', 'BE', 'B+BE', 'C1', 'C1E', 'C', 'CE', 'BKF')),
  vorbesitz text[] not null default '{}' check (vorbesitz <@ array['AM','A1','A2','A','B','BE','C1','C1E','C','CE','D1','D1E','D','DE','L','T']::text[]),
  nachricht text check (nachricht is null or length(nachricht) <= 1000),
  datenschutz_am timestamptz not null,
  eingegangen_am timestamptz not null default now(),
  ip_hash text,                                   -- nur ein Schlüssel-Hash (HMAC), nie die IP; wird nach 30 Tagen geleert
  schueler_id text,                               -- gesetzt, wenn in die Schülerliste übernommen (bewusst ohne Fremdschlüssel: der Schüler kann archiviert/gelöscht werden)
  uebernommen_am timestamptz,
  geloescht_am timestamptz,                       -- Papierkorb (abgelehnt)
  geaendert_am timestamptz not null default now(),
  constraint anmeldungen_papierkorb check ((status = 'abgelehnt') = (geloescht_am is not null)),
  constraint anmeldungen_uebernommen check ((status = 'uebernommen') = (schueler_id is not null))
);
create index if not exists anmeldungen_fs_status on public.anmeldungen (fahrschule_id, status, eingegangen_am desc);
create index if not exists anmeldungen_ip on public.anmeldungen (ip_hash, eingegangen_am) where ip_hash is not null;
alter table public.anmeldungen enable row level security;
revoke all on public.anmeldungen from anon, authenticated;
-- Spaltenrechte: der IP-Schlüssel (ip_hash) ist für das Büro nicht lesbar und nicht änderbar; die Büro-Seite nennt ihre Spalten ausdrücklich
grant select (id, fahrschule_id, status, vorname, nachname, geburtsdatum, telefon, email, strasse, plz, ort, klasse, vorbesitz, nachricht, datenschutz_am, eingegangen_am, schueler_id, uebernommen_am, geloescht_am, geaendert_am) on public.anmeldungen to authenticated;
grant update (status, vorname, nachname, geburtsdatum, telefon, email, strasse, plz, ort, klasse, vorbesitz, nachricht, schueler_id, uebernommen_am, geloescht_am) on public.anmeldungen to authenticated;
drop policy if exists "Anmeldungen lesen Buero Leitung" on public.anmeldungen;
create policy "Anmeldungen lesen Buero Leitung" on public.anmeldungen for select to authenticated using (zm_darf(fahrschule_id));
drop policy if exists "Anmeldungen aendern Buero Leitung" on public.anmeldungen;
create policy "Anmeldungen aendern Buero Leitung" on public.anmeldungen for update to authenticated using (zm_darf(fahrschule_id)) with check (zm_darf(fahrschule_id));
-- kein INSERT (nur Edge Function mit Service-Rolle), kein DELETE (Papierkorb)

create or replace function public.anmeldungen_schutz() returns trigger
 language plpgsql set search_path to 'public' as $function$
begin
  -- Herkunft und Einwilligung sind fest; nur das Büro-Formular-Feld (Name, Kontakt, Klasse …) und der Status dürfen sich ändern
  new.fahrschule_id := old.fahrschule_id; new.eingegangen_am := old.eingegangen_am; new.datenschutz_am := old.datenschutz_am;
  if new.ip_hash is not null then new.ip_hash := old.ip_hash; end if; -- Wert festhalten, aber Leeren (Datensparsamkeit, anmeldung_ip_aufraeumen) bleibt erlaubt
  new.geaendert_am := now();
  return new;
end $function$;
drop trigger if exists trg_anmeldungen_schutz on public.anmeldungen;
create trigger trg_anmeldungen_schutz before update on public.anmeldungen for each row execute function public.anmeldungen_schutz();

-- IP-Schlüssel nach 30 Tagen leeren (Datensparsamkeit). Nur für die Edge Function / den Betreiber, nicht für Clients.
create or replace function public.anmeldung_ip_aufraeumen() returns integer
 language plpgsql security definer set search_path to 'public' as $function$
declare n integer;
begin
  update public.anmeldungen set ip_hash = null where ip_hash is not null and eingegangen_am < now() - interval '30 days';
  get diagnostics n = row_count;
  return n;
end $function$;
revoke all on function public.anmeldung_ip_aufraeumen() from public, anon, authenticated;

-- IP-Schlüssel täglich leeren lassen (03:41 UTC), nur wenn pg_cron da ist (wie buero_sitzungen_aufraeumen in 20261201_w20_02)
do $cron$
begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'anmeldung_ip_aufraeumen';
    perform cron.schedule('anmeldung_ip_aufraeumen', '41 3 * * *', 'select public.anmeldung_ip_aufraeumen()');
  else
    raise notice 'R2_T2: pg_cron fehlt – kein täglicher Auftrag; die Edge Function leert die IP-Schlüssel zufällig bei Anmeldungen.';
  end if;
end $cron$;

-- Vorbereitet, NICHT geplant: Löschfrist für abgelehnte Anmeldungen (Papierkorb). Die Frist legt der Betreiber fest (Vorschlag 90 Tage);
-- z. B. täglich per pg_cron: select public.anmeldung_papierkorb_leeren(90). Löscht nur 'abgelehnt' (samt Vertrag, on delete cascade). Nur Service-Rolle.
create or replace function public.anmeldung_papierkorb_leeren(p_tage integer) returns integer
 language plpgsql security definer set search_path to 'public' as $function$
declare n integer;
begin
  if p_tage is null or p_tage < 1 then raise exception 'Frist in Tagen angeben (mindestens 1)' using errcode = '22023'; end if;
  delete from public.anmeldungen where status = 'abgelehnt' and geloescht_am < now() - make_interval(days => p_tage);
  get diagnostics n = row_count;
  return n;
end $function$;
revoke all on function public.anmeldung_papierkorb_leeren(integer) from public, anon, authenticated;

-- ===== 3. Ausbildungsvertrag =====
create table if not exists public.anmelde_vertraege (
  id uuid primary key default gen_random_uuid(),
  anmeldung_id uuid not null unique references public.anmeldungen(id) on delete cascade,
  fahrschule_id uuid not null references public.fahrschulen(id) on delete cascade,
  status text not null default 'offen' check (status in ('offen', 'unterschrieben')),
  text_version text not null,
  inhalt jsonb not null,                          -- Stand der Angaben beim Vorbereiten (der Vertrag zeigt genau diesen Stand)
  eltern_noetig boolean not null default false,   -- unter 18 beim Vorbereiten
  token_schueler_hash text not null unique,
  token_eltern_hash text unique,
  eltern_bis timestamptz,
  schueler_unterschrift text check (schueler_unterschrift is null or (schueler_unterschrift ~ '^data:image/jpeg;base64,' and length(schueler_unterschrift) <= 400000)),
  schueler_unterschrieben_am timestamptz,
  eltern_name text check (eltern_name is null or length(btrim(eltern_name)) between 2 and 100),
  eltern_unterschrift text check (eltern_unterschrift is null or (eltern_unterschrift ~ '^data:image/jpeg;base64,' and length(eltern_unterschrift) <= 400000)),
  eltern_unterschrieben_am timestamptz,
  dokument_id uuid,                               -- schueler_dokumente.id (T4), bewusst ohne Fremdschlüssel
  pdf_am timestamptz,
  erstellt_am timestamptz not null default now(),
  erstellt_von uuid default auth.uid(),
  constraint anmelde_vertraege_eltern check ((eltern_noetig and token_eltern_hash is not null and eltern_bis is not null) or (not eltern_noetig)),
  constraint anmelde_vertraege_fertig check (status <> 'unterschrieben' or (schueler_unterschrift is not null and (not eltern_noetig or eltern_unterschrift is not null)))
);
alter table public.anmelde_vertraege enable row level security;
revoke all on public.anmelde_vertraege from anon, authenticated;
grant select on public.anmelde_vertraege to authenticated;
drop policy if exists "Vertraege lesen Buero Leitung" on public.anmelde_vertraege;
create policy "Vertraege lesen Buero Leitung" on public.anmelde_vertraege for select to authenticated using (zm_darf(fahrschule_id));

create or replace function public.anmeldung_vertrag_vorbereiten(p_anmeldung uuid) returns jsonb
 language plpgsql security definer set search_path to 'public' as $function$
declare
  a public.anmeldungen; v public.anmelde_vertraege;
  ts text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  te text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  minder boolean; fsname text; fsanschrift text; bis timestamptz;
begin
  select * into a from public.anmeldungen where id = p_anmeldung for update;
  if not found or not zm_darf(a.fahrschule_id) then raise exception 'Anmeldung nicht gefunden' using errcode = '42501'; end if;
  if not (public.vertrag_fuer_alle() or is_super_admin(auth.uid())) then raise exception 'Der Ausbildungsvertrag ist noch nicht freigegeben' using errcode = '42501'; end if;
  if a.status = 'abgelehnt' or a.geloescht_am is not null then raise exception 'Die Anmeldung liegt im Papierkorb' using errcode = 'P0001'; end if;
  select * into v from public.anmelde_vertraege where anmeldung_id = a.id for update;
  if found and v.status = 'unterschrieben' then raise exception 'Der Vertrag ist schon unterschrieben' using errcode = 'P0001'; end if;
  minder := a.geburtsdatum > ((now() at time zone 'Europe/Berlin')::date - interval '18 years')::date;
  bis := case when minder then now() + interval '14 days' else null end;
  select name into fsname from public.fahrschulen where id = a.fahrschule_id;
  select e.wert ->> 'anschrift' into fsanschrift from public.fahrschule_einstellungen e where e.fahrschule_id = a.fahrschule_id and e.schluessel = 'beleg.fahrschule';
  insert into public.anmelde_vertraege (anmeldung_id, fahrschule_id, status, text_version, inhalt, eltern_noetig, token_schueler_hash, token_eltern_hash, eltern_bis)
  values (a.id, a.fahrschule_id, 'offen', 'entwurf-2026-12-21', jsonb_build_object(
      'vorname', a.vorname, 'nachname', a.nachname, 'geburtsdatum', a.geburtsdatum, 'strasse', a.strasse, 'plz', a.plz, 'ort', a.ort,
      'klasse', a.klasse, 'vorbesitz', to_jsonb(a.vorbesitz), 'fahrschule_name', coalesce(fsname, ''), 'fahrschule_anschrift', coalesce(fsanschrift, '')),
    minder, encode(sha256(convert_to(ts, 'utf8')), 'hex'), case when minder then encode(sha256(convert_to(te, 'utf8')), 'hex') end, bis)
  on conflict (anmeldung_id) do update set status = 'offen', text_version = excluded.text_version, inhalt = excluded.inhalt, eltern_noetig = excluded.eltern_noetig,
    token_schueler_hash = excluded.token_schueler_hash, token_eltern_hash = excluded.token_eltern_hash, eltern_bis = excluded.eltern_bis,
    schueler_unterschrift = null, schueler_unterschrieben_am = null, eltern_name = null, eltern_unterschrift = null, eltern_unterschrieben_am = null,
    dokument_id = null, pdf_am = null, erstellt_am = now(), erstellt_von = auth.uid();
  return jsonb_build_object('schueler_token', ts, 'eltern_token', case when minder then te end, 'eltern_bis', bis, 'eltern_noetig', minder);
end $function$;

-- Vorbereiteten, noch nicht unterschriebenen Vertrag zurückziehen (Links sind sofort tot). Ein unterschriebener Vertrag bleibt fest.
create or replace function public.anmeldung_vertrag_zurueckziehen(p_anmeldung uuid) returns boolean
 language plpgsql security definer set search_path to 'public' as $function$
declare v public.anmelde_vertraege;
begin
  select * into v from public.anmelde_vertraege where anmeldung_id = p_anmeldung for update;
  if not found or not zm_darf(v.fahrschule_id) then raise exception 'Vertrag nicht gefunden' using errcode = '42501'; end if;
  if not (public.vertrag_fuer_alle() or is_super_admin(auth.uid())) then raise exception 'Der Ausbildungsvertrag ist noch nicht freigegeben' using errcode = '42501'; end if;
  if v.status = 'unterschrieben' then raise exception 'Ein unterschriebener Vertrag bleibt bestehen' using errcode = 'P0001'; end if;
  delete from public.anmelde_vertraege where id = v.id;
  return true;
end $function$;
revoke all on function public.anmeldung_vertrag_vorbereiten(uuid), public.anmeldung_vertrag_zurueckziehen(uuid) from public, anon;
grant execute on function public.anmeldung_vertrag_vorbereiten(uuid), public.anmeldung_vertrag_zurueckziehen(uuid) to authenticated;

commit;

-- Prüf-Abfrage (letzte Zeile)
select (select count(*) from pg_tables where schemaname = 'public' and tablename in ('anmelde_links', 'anmeldungen', 'anmelde_vertraege'))::int as tabellen,
       (select count(*) from pg_class where relname in ('anmelde_links', 'anmeldungen', 'anmelde_vertraege') and relrowsecurity)::int as rls,
       (select count(*) from pg_policies where schemaname = 'public' and tablename in ('anmelde_links', 'anmeldungen', 'anmelde_vertraege'))::int as policies,
       (select count(*) from pg_trigger where tgname = 'trg_anmeldungen_schutz' and not tgisinternal)::int as trigger,
       public.vertrag_fuer_alle() = false as schalter_aus;

