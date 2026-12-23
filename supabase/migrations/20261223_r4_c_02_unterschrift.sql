-- Runde 4, Teil C2 (23.12.2026): Ausbildungsvertrag am Handy oder Tablet unterschreiben. Setzt 20261223_r4_c_01_vertrag.sql voraus.
-- 🗣 Serband: „Er kann unterschrieben werden vor Ort oder per online Unterschrift also so dass der Kunde aufm Handy unterschreiben kann digital.“
-- Ablauf: Das Büro unterschreibt zuerst selbst (Name und Unterschrift, nichts Gespeichertes), dann bekommen Schüler und bei Minderjährigen die im Vertrag
-- genannten Eltern je einen eigenen Link (nach Hause 14 Tage gültig, in der Fahrschule nur am selben Tag). Mit der letzten Unterschrift gilt der Vertrag und ist zu.
-- weg: vor_ort = in der Fahrschule unterschrieben, online = Link nach Hause (Fernabsatz: Widerrufsbelehrung und Widerruf über denselben Link).
-- Links stehen nur als Prüfsumme (Hash) in der Datenbank. Schreiben nur über die Funktionen hier; Unterschrift und Widerruf nur über den Server (service_role).
-- Noch nicht für alle: wie bei der Online-Anmeldung gilt der Schalter vertrag_fuer_alle(); solange er aus ist, nur Super-Admin.
-- Wiederholbar. Rückweg: supabase/rueckweg/20261223_r4_c_02_rueckweg.sql
begin;

-- ===== 1. Vertrag: neuer Stand „offen“, Prüfsumme, abgelegtes PDF, Widerruf =====
alter table public.ausbildungsvertraege drop constraint if exists ausbildungsvertraege_status_check;
alter table public.ausbildungsvertraege add constraint ausbildungsvertraege_status_check check (status in ('gedruckt', 'offen', 'unterschrieben', 'ersetzt'));
alter table public.ausbildungsvertraege drop constraint if exists ausbildungsvertraege_weg_check;
alter table public.ausbildungsvertraege add constraint ausbildungsvertraege_weg_check check (weg in ('papier', 'vor_ort', 'online'));
alter table public.ausbildungsvertraege add column if not exists akte_datum text check (akte_datum in ('ersetzen', 'behalten'));
alter table public.ausbildungsvertraege add column if not exists pruefsumme text check (pruefsumme ~ '^[0-9a-f]{64}$');   -- SHA-256 des PDF ohne Unterschriften, wie vor dem Unterschreiben gezeigt
alter table public.ausbildungsvertraege add column if not exists dokument_id uuid;                                       -- schueler_dokumente.id, bewusst ohne Fremdschlüssel
alter table public.ausbildungsvertraege add column if not exists kopie_an text check (length(kopie_an) <= 200);             -- '' = keine E-Mail-Adresse im Vertrag
alter table public.ausbildungsvertraege add column if not exists kopie_am timestamptz;
alter table public.ausbildungsvertraege add column if not exists widerrufen_am timestamptz;
alter table public.ausbildungsvertraege add column if not exists widerruf_name text check (length(widerruf_name) <= 120);
alter table public.ausbildungsvertraege add column if not exists widerruf_email text check (length(widerruf_email) <= 200);
alter table public.ausbildungsvertraege add column if not exists widerruf_bestaetigt_am timestamptz;                      -- Eingangsbestätigung ging per E-Mail raus (leer = nachholen)
alter table public.ausbildungsvertraege add column if not exists pdf_summe text check (pdf_summe ~ '^[0-9a-f]{64}$');     -- SHA-256 des fertigen PDF mit Unterschriften: eine ausgetauschte Datei fällt auf
drop index if exists public.av_ein_offener;
create unique index av_ein_offener on public.ausbildungsvertraege (schueler_id) where status in ('gedruckt', 'offen');

create or replace function public.ausbildungsvertrag_fest() returns trigger
 language plpgsql set search_path to 'public'
as $function$
begin
  if new.id is distinct from old.id or new.fahrschule_id is distinct from old.fahrschule_id or new.schueler_id is distinct from old.schueler_id or new.fassung is distinct from old.fassung
     or new.vertrag_am is distinct from old.vertrag_am or new.inhalt is distinct from old.inhalt or new.weg is distinct from old.weg
     or new.erstellt_am is distinct from old.erstellt_am or new.erstellt_von is distinct from old.erstellt_von
     or (old.pruefsumme is not null and new.pruefsumme is distinct from old.pruefsumme)
     or (old.pdf_summe is not null and new.pdf_summe is distinct from old.pdf_summe)
     or (old.widerrufen_am is not null and (new.widerrufen_am, new.widerruf_name, new.widerruf_email) is distinct from (old.widerrufen_am, old.widerruf_name, old.widerruf_email))
     or (old.weg <> 'papier' and old.status = 'unterschrieben' and (new.status <> 'unterschrieben' or new.unterschrieben_am is distinct from old.unterschrieben_am)) then
    raise exception 'Ein Vertrag kann nicht mehr geändert werden. Bitte einen neuen machen.' using errcode = '22023';
  end if;
  return new;
end $function$;

-- Das PDF ohne Unterschriften (Beweis, liegt ab der ersten Unterschrift im Speicher) hat keine eigene Dokument-Zeile: Wird der Vertrag gelöscht (mit dem Schüler),
-- kommt die Datei auf dieselbe Merkliste wie gelöschte Dokumente (Edge-Funktion dokumente-aufraeumen).
create or replace function public.vertrag_datei_merken() returns trigger
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  insert into public.sd_datei_muell (pfad) values (old.fahrschule_id || '/' || old.schueler_id || '/' || old.id || '-ohne-unterschrift.pdf') on conflict (pfad) do nothing;
  return null;
end $function$;
drop trigger if exists vertrag_datei_merken on public.ausbildungsvertraege;
create trigger vertrag_datei_merken after delete on public.ausbildungsvertraege for each row when (old.weg <> 'papier') execute function public.vertrag_datei_merken();

-- Diese Datei hat keine Dokument-Zeile und zählte beim Löschen als Rest: Sie ist der Beweis, was unterschrieben wurde. Über die Seite löscht sie niemand.
create or replace function public.sd_datei_loeschbar(p text) returns boolean
 language sql stable security definer set search_path to 'public'
as $function$
  select public.sd_pfad_fs(p) is not null and public.zm_darf(public.sd_pfad_fs(p)) and p !~ '-ohne-unterschrift[.]pdf$'
    and (not exists (select 1 from public.schueler_dokumente d where d.pfad = p)
         or (public.sd_leitung(public.sd_pfad_fs(p)) and exists (select 1 from public.schueler_dokumente d where d.pfad = p and d.geloescht_am is not null)));
$function$;

-- ===== 2. Unterschriften =====
create table if not exists public.vertrag_unterschriften (
  id uuid primary key default gen_random_uuid(),
  vertrag_id uuid not null references public.ausbildungsvertraege(id) on delete cascade,
  fahrschule_id uuid not null references public.fahrschulen(id) on delete restrict,
  rolle text not null check (rolle in ('fahrschule', 'schueler', 'eltern')),
  nr smallint not null default 1 check (nr between 1 and 2),   -- zweiter Elternteil = 2
  name text not null check (length(btrim(name)) between 2 and 120),
  link_hash text unique check (link_hash ~ '^[0-9a-f]{64}$'),
  gueltig_bis timestamptz,
  bild text check (bild is null or (bild ~ '^data:image/jpeg;base64,' and length(bild) <= 400000)),
  am timestamptz,
  sofort_beginn boolean,                                        -- nur online: Ausbildung soll vor Ende der 14 Tage beginnen (Schüler, bei Minderjährigen die Eltern)
  constraint vu_ganz check ((bild is null) = (am is null)),
  unique (vertrag_id, rolle, nr)
);
alter table public.vertrag_unterschriften enable row level security;
revoke all on public.vertrag_unterschriften from anon, authenticated;
grant select on public.vertrag_unterschriften to authenticated;
drop policy if exists "Vertragsunterschriften lesen" on public.vertrag_unterschriften;
create policy "Vertragsunterschriften lesen" on public.vertrag_unterschriften for select to authenticated using (public.zm_darf(fahrschule_id));

create or replace function public.vertrag_unterschrift_fest() returns trigger
 language plpgsql set search_path to 'public'
as $function$
begin
  if old.bild is not null or new.id <> old.id or new.vertrag_id <> old.vertrag_id or new.fahrschule_id <> old.fahrschule_id or new.rolle <> old.rolle or new.nr <> old.nr or new.name <> old.name then
    raise exception 'Eine Unterschrift kann nicht mehr geändert werden.' using errcode = '22023';
  end if;
  return new;
end $function$;
drop trigger if exists trg_vertrag_unterschrift_fest on public.vertrag_unterschriften;
create trigger trg_vertrag_unterschrift_fest before update on public.vertrag_unterschriften for each row execute function public.vertrag_unterschrift_fest();

-- ===== 3. Gemeinsame Bausteine (nur intern) =====
-- Vertrag als feste Kopie anlegen. Ein gedruckter, noch nicht unterschriebener Vertrag desselben Schülers wird dabei ersetzt.
create or replace function public.vertrag_neu(p_schueler text, p_fassung text, p_inhalt jsonb, p_weg text, p_akte_datum text)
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
  -- Links sind draußen, vielleicht hat schon jemand unterschrieben: nie still ersetzen (altes offenes Büro, zweiter PC)
  if exists (select 1 from public.ausbildungsvertraege where schueler_id = p_schueler and status = 'offen') then
    raise exception 'Für diesen Schüler läuft schon eine Unterschrift am Handy. Bitte im Reiter „Vertrag“ nachsehen und sie dort zuerst abbrechen.' using errcode = '22023';
  end if;
  update public.ausbildungsvertraege set status = 'ersetzt' where schueler_id = p_schueler and status = 'gedruckt';
  select * into d from public.schueler_vertragsdaten where schueler_id = p_schueler;
  insert into public.ausbildungsvertraege (fahrschule_id, schueler_id, fassung, vertrag_am, inhalt, bearbeiter, weg, status, akte_datum, vorher)
  values (s.fahrschule_id, p_schueler, p_fassung, tag, p_inhalt, nullif(coalesce(public.buero_bearbeiter(), ''), ''), p_weg, case when p_weg = 'papier' then 'gedruckt' else 'offen' end, p_akte_datum,
          jsonb_build_object('reakt_cent', d.reakt_cent, 'reakt_am', d.reakt_am, 'reakt_mit', coalesce(d.reakt_mit, ''))) returning id into neu; -- vorher: wie in C1
  return neu;
end $function$;

create or replace function public.vertrag_anlegen(p_schueler text, p_fassung text, p_inhalt jsonb)
 returns uuid language sql security definer set search_path to 'public'
as $function$ select public.vertrag_neu(p_schueler, p_fassung, p_inhalt, 'papier', null) $function$;

-- Ergebnis: Betrag einer Absprache, die nach dem Erstellen vereinbart wurde und deshalb weiter gilt (sonst null).
-- Unterschriebener Vertrag → Akte: Vertragsdatum, Grundbetrag (für das Schülerkonto) und vereinbarte Reaktivierung. Ein anderes Datum in der Akte wird nur mit „ersetzen“ überschrieben.
create or replace function public.vertrag_in_akte(p_vertrag uuid, p_am date, p_akte_datum text)
 returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare v public.ausbildungsvertraege; s public.schueler; d public.schueler_vertragsdaten; cent integer; grund integer; spaeter boolean;
begin
  perform 1 from public.schueler where id = (select schueler_id from public.ausbildungsvertraege where id = p_vertrag) for update; -- immer erst der Schüler, dann der Vertrag
  select * into v from public.ausbildungsvertraege where id = p_vertrag for update;
  select * into s from public.schueler where id = v.schueler_id for update;
  if not found or s.fahrschule_id <> v.fahrschule_id then raise exception 'Den Schüler gibt es nicht mehr.' using errcode = '22023'; end if;
  select * into d from public.schueler_vertragsdaten where schueler_id = v.schueler_id;
  cent := case when jsonb_typeof(v.inhalt->'regeln'->'reaktivierung_cent') = 'number' then (v.inhalt->'regeln'->>'reaktivierung_cent')::numeric::integer end;
  grund := case when jsonb_typeof(v.inhalt->'grund_cent') = 'number' then (v.inhalt->>'grund_cent')::numeric::integer end;
  spaeter := d.reakt_cent is not null and d.reakt_mit <> 'Ausbildungsvertrag' and v.vorher is not null
             and (d.reakt_cent, d.reakt_am, d.reakt_mit) is distinct from ((v.vorher->>'reakt_cent')::integer, (v.vorher->>'reakt_am')::date, coalesce(v.vorher->>'reakt_mit', ''));
  update public.ausbildungsvertraege set status = 'unterschrieben', unterschrieben_am = p_am,
         vorher = jsonb_build_object('vertrag_am', s.vertrag_am, 'reakt_cent', d.reakt_cent, 'reakt_am', d.reakt_am, 'reakt_mit', d.reakt_mit, 'grund_cent', d.grund_cent, 'druck', v.vorher) where id = v.id;
  if s.vertrag_am is null or p_akte_datum = 'ersetzen' then update public.schueler set vertrag_am = v.vertrag_am where id = s.id and vertrag_am is distinct from v.vertrag_am; end if;
  if cent is not null and not spaeter then
    insert into public.schueler_vertragsdaten (schueler_id, fahrschule_id, reakt_cent, reakt_am, reakt_mit) values (s.id, s.fahrschule_id, cent, v.vertrag_am, 'Ausbildungsvertrag')
    on conflict (schueler_id) do update set reakt_cent = excluded.reakt_cent, reakt_am = excluded.reakt_am, reakt_mit = excluded.reakt_mit;
  end if;
  if grund is distinct from d.grund_cent then
    insert into public.schueler_vertragsdaten (schueler_id, fahrschule_id, grund_cent) values (s.id, s.fahrschule_id, grund)
    on conflict (schueler_id) do update set grund_cent = excluded.grund_cent;
  end if;
  return case when spaeter and d.reakt_cent is distinct from cent then d.reakt_cent end;
end $function$;

create or replace function public.vertrag_unterschrieben(p_vertrag uuid, p_am date, p_akte_datum text default 'fragen')
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare v public.ausbildungsvertraege; akte date;
begin
  perform 1 from public.schueler where id = (select schueler_id from public.ausbildungsvertraege where id = p_vertrag) for update; -- immer erst der Schüler, dann der Vertrag
  select * into v from public.ausbildungsvertraege where id = p_vertrag for update;
  if not found or not coalesce(public.zm_darf(v.fahrschule_id), false) then raise exception 'Verträge macht nur das Büro oder die Leitung.' using errcode = '42501'; end if;
  if v.status <> 'gedruckt' then raise exception 'Dieser Vertrag ist schon %.', case v.status when 'ersetzt' then 'durch einen neuen ersetzt' when 'offen' then 'als Link unterwegs' else 'als unterschrieben eingetragen' end using errcode = '22023'; end if;
  if p_am is null or p_am > (now() at time zone 'Europe/Berlin')::date or p_am < v.vertrag_am - 31 then raise exception 'Bitte das Datum der Unterschrift prüfen.' using errcode = '22023'; end if;
  select vertrag_am into akte from public.schueler where id = v.schueler_id for update;
  if akte is not null and akte <> v.vertrag_am and coalesce(p_akte_datum, '') not in ('ersetzen', 'behalten') then
    return jsonb_build_object('ok', false, 'grund', 'anderes_datum', 'akte', akte, 'vertrag', v.vertrag_am);
  end if;
  return jsonb_build_object('ok', true, 'absprache_bleibt', public.vertrag_in_akte(v.id, p_am, p_akte_datum));
end $function$;

-- ===== 4. Büro: Unterschrift am Gerät starten, neuer Link, abbrechen =====
-- „vor_ort“ nur bis Mitternacht: Zu Hause unterschrieben wäre es Fernabsatz, dann fehlten Belehrung und Widerruf.
create or replace function public.vertrag_link_bis(p_weg text) returns timestamptz
 language sql stable set search_path to 'public'
as $function$ select case when p_weg = 'online' then now() + interval '14 days' else ((now() at time zone 'Europe/Berlin')::date + time '23:59:59') at time zone 'Europe/Berlin' end $function$;

create or replace function public.vertrag_digital_starten(p_schueler text, p_fassung text, p_inhalt jsonb, p_weg text, p_name text, p_unterschrift text, p_akte_datum text default 'fragen')
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare s public.schueler; vid uuid; tag date; geb date; minder boolean; e jsonb; n integer := 0; t text; links jsonb := '[]'::jsonb; bis timestamptz := public.vertrag_link_bis(p_weg); schueler_name text;
begin
  select * into s from public.schueler where id = p_schueler for update;
  if not found or not coalesce(public.zm_darf(s.fahrschule_id), false) then raise exception 'Verträge macht nur das Büro oder die Leitung.' using errcode = '42501'; end if;
  if not (public.vertrag_fuer_alle() or public.is_super_admin(auth.uid())) then raise exception 'Die Unterschrift am Handy ist noch nicht freigegeben.' using errcode = '42501'; end if;
  if s.inaktiv_seit is not null then raise exception 'Der Schüler ist im Archiv. Bitte zuerst in der Akte wieder auf „Aktiv“ stellen.' using errcode = '22023'; end if; -- der Link wäre für den Kunden tot (unterschrift.ts, standVon)
  if coalesce(p_weg, '') not in ('vor_ort', 'online') or coalesce(p_inhalt->>'weg', '') <> p_weg then raise exception 'Bitte wählen, wo unterschrieben wird.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 2 and 120 then raise exception 'Bitte den Namen für die Fahrschule eintragen.' using errcode = '22023'; end if;
  if coalesce(p_unterschrift, '') !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$' or length(p_unterschrift) > 400000 then raise exception 'Bitte für die Fahrschule unterschreiben.' using errcode = '22023'; end if;
  if coalesce(p_inhalt->>'datum', '') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(p_inhalt->'schueler'->>'geburtsdatum', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Der Vertrag ist nicht vollständig.' using errcode = '22023'; end if;
  tag := (p_inhalt->>'datum')::date; geb := (p_inhalt->'schueler'->>'geburtsdatum')::date;
  -- Es zählt das Alter heute, am Tag der Unterschrift (so rechnet auch das Büro), nicht ein zurückliegendes Vertragsdatum
  minder := geb > ((now() at time zone 'Europe/Berlin')::date - interval '18 years')::date;
  if minder and (jsonb_typeof(p_inhalt->'eltern') is distinct from 'array' or jsonb_array_length(p_inhalt->'eltern') not between 1 and 2 or (p_inhalt->>'minderjaehrig') is distinct from 'true') then
    raise exception 'Der Schüler ist noch nicht 18. Bitte die Eltern eintragen.' using errcode = '22023';
  elsif not minder and (p_inhalt->>'minderjaehrig') is not distinct from 'true' then
    raise exception 'Der Schüler ist inzwischen 18. Bitte das Fenster schließen und den Vertrag neu machen.' using errcode = '22023';
  end if;
  if s.vertrag_am is not null and s.vertrag_am <> tag and coalesce(p_akte_datum, '') not in ('ersetzen', 'behalten') then
    return jsonb_build_object('ok', false, 'grund', 'anderes_datum', 'akte', s.vertrag_am, 'vertrag', tag);
  end if;
  vid := public.vertrag_neu(p_schueler, p_fassung, p_inhalt, p_weg, case when p_akte_datum in ('ersetzen', 'behalten') then p_akte_datum end);
  insert into public.vertrag_unterschriften (vertrag_id, fahrschule_id, rolle, name, bild, am) values (vid, s.fahrschule_id, 'fahrschule', btrim(p_name), p_unterschrift, now());
  schueler_name := btrim(coalesce(p_inhalt->'schueler'->>'vorname', '') || ' ' || coalesce(p_inhalt->'schueler'->>'nachname', ''));
  t := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.vertrag_unterschriften (vertrag_id, fahrschule_id, rolle, name, link_hash, gueltig_bis) values (vid, s.fahrschule_id, 'schueler', schueler_name, encode(sha256(convert_to(t, 'utf8')), 'hex'), bis);
  links := links || jsonb_build_object('rolle', 'schueler', 'nr', 1, 'name', schueler_name, 'token', t, 'bis', bis);
  if minder then
    for e in select * from jsonb_array_elements(p_inhalt->'eltern') loop
      n := n + 1; t := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
      insert into public.vertrag_unterschriften (vertrag_id, fahrschule_id, rolle, nr, name, link_hash, gueltig_bis) values (vid, s.fahrschule_id, 'eltern', n, btrim(e #>> '{}'), encode(sha256(convert_to(t, 'utf8')), 'hex'), bis);
      links := links || jsonb_build_object('rolle', 'eltern', 'nr', n, 'name', btrim(e #>> '{}'), 'token', t, 'bis', bis);
    end loop;
  end if;
  return jsonb_build_object('ok', true, 'vertrag', vid, 'links', links);
end $function$;

-- Der Link steht nirgends im Klartext. Verloren oder abgelaufen: ein neuer, der alte ist sofort tot.
create or replace function public.vertrag_link_neu(p_unterschrift uuid)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare u public.vertrag_unterschriften; v public.ausbildungsvertraege; t text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); bis timestamptz;
begin
  select * into u from public.vertrag_unterschriften where id = p_unterschrift;
  if not found or not coalesce(public.zm_darf(u.fahrschule_id), false) then raise exception 'Verträge macht nur das Büro oder die Leitung.' using errcode = '42501'; end if;
  perform 1 from public.schueler where id = (select schueler_id from public.ausbildungsvertraege where id = u.vertrag_id) for update; -- immer erst der Schüler, dann der Vertrag
  select * into v from public.ausbildungsvertraege where id = u.vertrag_id for update;
  select * into u from public.vertrag_unterschriften where id = p_unterschrift for update;
  if v.status <> 'offen' or u.bild is not null or u.rolle = 'fahrschule' then raise exception 'Hier wartet keine Unterschrift mehr.' using errcode = '22023'; end if;
  if exists (select 1 from public.schueler where id = v.schueler_id and inaktiv_seit is not null) then raise exception 'Der Schüler ist im Archiv. Bitte zuerst in der Akte wieder auf „Aktiv“ stellen.' using errcode = '22023'; end if;
  bis := public.vertrag_link_bis(v.weg);
  update public.vertrag_unterschriften set link_hash = encode(sha256(convert_to(t, 'utf8')), 'hex'), gueltig_bis = bis where id = u.id;
  return jsonb_build_object('rolle', u.rolle, 'nr', u.nr, 'name', u.name, 'token', t, 'bis', bis);
end $function$;

create or replace function public.vertrag_abbrechen(p_vertrag uuid)
 returns boolean language plpgsql security definer set search_path to 'public'
as $function$
declare v public.ausbildungsvertraege;
begin
  perform 1 from public.schueler where id = (select schueler_id from public.ausbildungsvertraege where id = p_vertrag) for update; -- immer erst der Schüler, dann der Vertrag
  select * into v from public.ausbildungsvertraege where id = p_vertrag for update;
  if not found or not coalesce(public.zm_darf(v.fahrschule_id), false) then raise exception 'Verträge macht nur das Büro oder die Leitung.' using errcode = '42501'; end if;
  if v.status <> 'offen' then raise exception 'Dieser Vertrag wartet nicht mehr auf Unterschriften.' using errcode = '22023'; end if;
  update public.ausbildungsvertraege set status = 'ersetzt' where id = v.id;
  return true;
end $function$;

-- ===== 5. Nur Server (Edge-Funktion public-anmeldung) =====
-- Antwort: { ok, fertig, vertrag } oder { ok:false, grund: fehlt | zu | abgelaufen | schon | geaendert }
create or replace function public.vertrag_unterschrift_speichern(p_hash text, p_bild text, p_sofort boolean, p_pruefsumme text)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare u public.vertrag_unterschriften; v public.ausbildungsvertraege; fertig boolean;
begin
  select * into u from public.vertrag_unterschriften where link_hash = p_hash;
  if not found then return jsonb_build_object('ok', false, 'grund', 'fehlt'); end if;
  if coalesce(p_pruefsumme, '') !~ '^[0-9a-f]{64}$' or p_bild is null then raise exception 'Prüfsumme oder Unterschrift fehlt.' using errcode = '22023'; end if;
  perform 1 from public.schueler where id = (select schueler_id from public.ausbildungsvertraege where id = u.vertrag_id) for update; -- gleiche Reihenfolge wie vertrag_neu: erst Schüler, dann Vertrag (kein gegenseitiges Warten)
  select * into v from public.ausbildungsvertraege where id = u.vertrag_id for update; -- zwei gleichzeitige Unterschriften nacheinander: genau eine schließt den Vertrag
  select * into u from public.vertrag_unterschriften where link_hash = p_hash for update;
  if not found then return jsonb_build_object('ok', false, 'grund', 'fehlt'); end if;
  if u.bild is not null then return jsonb_build_object('ok', false, 'grund', 'schon'); end if;
  if v.status <> 'offen' then return jsonb_build_object('ok', false, 'grund', 'zu'); end if;
  if u.gueltig_bis < now() then return jsonb_build_object('ok', false, 'grund', 'abgelaufen'); end if;
  if v.pruefsumme is not null and v.pruefsumme is distinct from p_pruefsumme then return jsonb_build_object('ok', false, 'grund', 'geaendert'); end if;
  if v.pruefsumme is null then update public.ausbildungsvertraege set pruefsumme = p_pruefsumme where id = v.id; end if;
  update public.vertrag_unterschriften set bild = p_bild, am = now(), sofort_beginn = case when v.weg = 'online' and u.rolle = case when v.inhalt->>'minderjaehrig' = 'true' then 'eltern' else 'schueler' end then coalesce(p_sofort, false) end where id = u.id;
  fertig := not exists (select 1 from public.vertrag_unterschriften where vertrag_id = v.id and bild is null);
  if fertig then
    perform public.vertrag_in_akte(v.id, (now() at time zone 'Europe/Berlin')::date, v.akte_datum);
    -- Im Verlauf stünde sonst „Büro“: hier hat niemand vom Büro etwas eingetragen
    update public.aenderungsprotokoll set bearbeiter = 'Unterschrift am Handy' where datensatz_id = v.schueler_id and tabelle in ('schueler', 'schueler_vertragsdaten') and geaendert_am = now() and geaendert_von is null and bearbeiter is null;
  end if;
  return jsonb_build_object('ok', true, 'fertig', fertig, 'vertrag', v.id);
end $function$;

-- Widerruf über denselben Link (§ 356a BGB). Nur bei „online“, bis 21 Tage nach der letzten Unterschrift: lieber etwas länger annehmen, ob er rechtzeitig war, prüft die Fahrschule.
-- Auch schon vorher möglich, wenn man selbst unterschrieben hat und noch jemand fehlt (z. B. ein Elternteil): dann kann niemand mehr unterschreiben, der Vertrag kommt nicht zustande.
-- Der Vertrag bleibt gespeichert, die Akte wird nicht von selbst geändert (vielleicht gab es schon Stunden). Das Büro bekommt eine Aufgabe.
create or replace function public.vertrag_widerrufen(p_hash text, p_name text, p_email text)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare u public.vertrag_unterschriften; v public.ausbildungsvertraege; jetzt timestamptz := now(); zu_frueh boolean;
begin
  select * into u from public.vertrag_unterschriften where link_hash = p_hash;
  if not found then return jsonb_build_object('ok', false, 'grund', 'fehlt'); end if;
  perform 1 from public.schueler where id = (select schueler_id from public.ausbildungsvertraege where id = u.vertrag_id) for update; -- gleiche Reihenfolge wie beim Unterschreiben
  select * into v from public.ausbildungsvertraege where id = u.vertrag_id for update;
  if v.widerrufen_am is not null then return jsonb_build_object('ok', true, 'schon', true, 'am', v.widerrufen_am, 'vertrag', v.id); end if;
  zu_frueh := v.status = 'offen' and u.bild is not null;
  if v.weg <> 'online' or not (v.status = 'unterschrieben' or zu_frueh) then return jsonb_build_object('ok', false, 'grund', 'zu'); end if;
  if not zu_frueh and (jetzt at time zone 'Europe/Berlin')::date > v.unterschrieben_am + 21 then return jsonb_build_object('ok', false, 'grund', 'frist'); end if;
  update public.ausbildungsvertraege set status = case when zu_frueh then 'ersetzt' else status end, widerrufen_am = jetzt, widerruf_name = left(btrim(p_name), 120), widerruf_email = left(btrim(p_email), 200) where id = v.id;
  begin
    insert into public.schueler_aufgaben (fahrschule_id, schueler_id, text, heute, faellig_am)
    values (v.fahrschule_id, v.schueler_id, 'Vertrag widerrufen am ' || to_char(jetzt at time zone 'Europe/Berlin', 'DD.MM.YYYY HH24:MI') || ' Uhr' || case when zu_frueh then ', bevor alle unterschrieben hatten. Der Vertrag gilt nicht.' else '. Bitte prüfen und Geld zurückzahlen.' end, true, (jetzt at time zone 'Europe/Berlin')::date);
  exception when others then raise warning 'Aufgabe zum Widerruf: %', sqlerrm; end; -- der Widerruf gilt auch, wenn die Aufgabe nicht angelegt werden kann
  return jsonb_build_object('ok', true, 'schon', false, 'am', jetzt, 'vertrag', v.id);
end $function$;

-- Schüler gelöscht: Entwürfe gehen mit, ein Widerruf bleibt als Nachweis (auch wenn er vor der letzten Unterschrift kam und der Vertrag als „ersetzt“ dasteht)
create or replace function public.vertrag_entwuerfe_weg() returns trigger
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  delete from public.ausbildungsvertraege where schueler_id = old.id and status <> 'unterschrieben' and widerrufen_am is null;
  return old;
end $function$;

revoke all on function public.vertrag_link_bis(text), public.vertrag_neu(text, text, jsonb, text, text), public.vertrag_in_akte(uuid, date, text), public.vertrag_unterschrift_fest(), public.vertrag_datei_merken(),
  public.vertrag_digital_starten(text, text, jsonb, text, text, text, text), public.vertrag_link_neu(uuid), public.vertrag_abbrechen(uuid),
  public.vertrag_unterschrift_speichern(text, text, boolean, text), public.vertrag_widerrufen(text, text, text) from public, anon, authenticated;
grant execute on function public.vertrag_digital_starten(text, text, jsonb, text, text, text, text), public.vertrag_link_neu(uuid), public.vertrag_abbrechen(uuid) to authenticated;
grant execute on function public.vertrag_unterschrift_speichern(text, text, boolean, text), public.vertrag_widerrufen(text, text, text) to service_role;

-- ===== Sicherung (W24): Unterschriften nur anhängen, nach den Verträgen =====
do $w24$
declare d text; privat text[];
begin
  if to_regprocedure('public.w24_tabellen_liste()') is null or to_regprocedure('public.w24_privat_tabellen()') is null then raise notice 'R4_C2: Sicherung (W24) fehlt'; return; end if;
  d := pg_get_functiondef('public.w24_tabellen_liste()'::regprocedure);
  -- Unterschriftsbilder und Schlüssel der Links gehören in den geschützten Teil der Sicherung (nicht ins „Herunterladen“ des Büros)
  select array_agg(distinct x order by x) into privat from unnest(public.w24_privat_tabellen() || array['vertrag_unterschriften']) x;
  execute format('create or replace function public.w24_privat_tabellen() returns text[] language sql immutable set search_path to ''public'' as %L', format('select %L::text[]', privat));
  if strpos(d, '''vertrag_unterschriften''') > 0 then return; end if;
  if d !~* '\mvalues\s*\(' then raise exception 'R4_C2: w24_tabellen_liste hat eine unerwartete Form'; end if;
  execute regexp_replace(d, '\mvalues\s*\(', E'values\n    (93, ''vertrag_unterschriften'', ''fs'', ''fahrschule_id'', ''anhaengen''),\n    (', 'i');
end $w24$;
commit;
notify pgrst, 'reload schema';

select to_regclass('public.vertrag_unterschriften') is not null as unterschriften, to_regprocedure('public.vertrag_digital_starten(text,text,jsonb,text,text,text,text)') is not null as starten,
       has_function_privilege('authenticated', 'public.vertrag_unterschrift_speichern(text,text,boolean,text)', 'execute') as muss_false_sein;
