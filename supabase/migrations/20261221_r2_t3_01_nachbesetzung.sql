-- R2/T3_01 (21.12.2026) · Nachbesetzung bei Absage: ein frei gewordener Fahrstunden-Termin wird passenden Schülern angeboten,
-- wer zuerst bestätigt, bekommt ihn (alle anderen sehen „schon vergeben“).
--   * nachbesetzung_angebote   – ein frei gewordener Termin (Fahrlehrer, Datum, Zeit), Frist (ablauf_am), Stand
--                                 offen → reserviert → vergeben | zurueckgezogen | abgelaufen
--   * nachbesetzung_empfaenger – je Schüler ein einmaliger Link (token). Sieht nur der Server (Büro liest ohne token-Spalte).
-- „Wer zuerst“ entscheidet nachbesetzung_annehmen(): eine Transaktion, die die Zeile des Angebots sperrt (FOR UPDATE). Der zweite
-- Bestätiger wartet, sieht „reserviert/vergeben“ und bekommt nichts. Zusätzlich lässt ein eindeutiger Index je Angebot höchstens
-- EINEN Gewinner zu und je Fahrlehrer/Tag/Beginn höchstens ein offenes Angebot (Sicherung, falls je ein Fehler im Ablauf wäre).
-- Das Buchen selbst (Eintrag in public_bookings, Mail) macht die Edge Function public-booking NACH der Reservierung; geht es schief,
-- gibt nachbesetzung_freigeben() den Platz wieder frei. Eine Reservierung, die nicht abgeschlossen wird, gilt nach 2 Minuten nicht mehr.
-- Rechte: anon/authenticated haben KEINEN Zugriff auf die Funktionen annehmen/anlegen/… (nur die Service-Rolle = Edge Function).
-- Lesen: Angebote: Büro und Leitung der Fahrschule, der Fahrlehrer des Termins, Super-Admin; Empfänger (Namen, E-Mail) nur Büro, Leitung, Super-Admin; Schreiben nur über nachbesetzung_zurueckziehen().
-- Automatik und alle Mails sind NICHT Teil dieser Migration (Einstellung „fahrstunden.nachbesetzung“ in fahrschule_einstellungen, Standard aus).
-- Reihenfolge: ERST diese Migration, DANN die Edge Function public-booking neu deployen. Die alte Edge Function läuft ohne diese Migration weiter.
-- Einmal ausführbar und wiederholbar. Rückweg: supabase/rueckweg/20261221_r2_t3_01_rueckweg.sql
begin;

create table if not exists public.nachbesetzung_angebote (
  id uuid primary key default gen_random_uuid(),
  fahrschule_id uuid not null,
  fahrlehrer_id uuid not null,
  datum date not null,
  von text not null check (von ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  bis text not null check (bis ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  fahrzeug_typ text not null default 'schalt' check (fahrzeug_typ in ('schalt', 'automatik')),
  subtyp text not null default 'uebung' check (subtyp in ('uebung', 'sonder')),
  quelle_termin_id text,                     -- der abgesagte Termin (kalender_termine.id), nur zur Anzeige
  ablauf_am timestamptz not null,            -- Terminbeginn minus Vorlauf aus den Terminregeln
  status text not null default 'offen' check (status in ('offen', 'reserviert', 'vergeben', 'zurueckgezogen', 'abgelaufen')),
  grund text,                                -- warum zurückgezogen/geschlossen: buero | belegt | abgelaufen
  gewinner_id uuid,                          -- nachbesetzung_empfaenger.id
  reserviert_am timestamptz,
  vergeben_am timestamptz,
  buchung_id uuid,                           -- public_bookings.id der Buchung des Gewinners
  automatisch boolean not null default false,
  erstellt_von uuid,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  check (bis > von)
);
create unique index if not exists nachbesetzung_ein_offenes_angebot on public.nachbesetzung_angebote (fahrlehrer_id, datum, von) where status in ('offen', 'reserviert');
create index if not exists nachbesetzung_angebote_fs on public.nachbesetzung_angebote (fahrschule_id, erstellt_am desc);

create table if not exists public.nachbesetzung_empfaenger (
  id uuid primary key default gen_random_uuid(),
  angebot_id uuid not null references public.nachbesetzung_angebote (id) on delete cascade,
  fahrschule_id uuid not null,
  fahrlehrer_id uuid not null,               -- Fahrlehrer des Termins (für die Lese-Regel)
  schueler_id text not null,
  name text not null,
  email text,
  telefon text,
  token uuid not null unique default gen_random_uuid(),
  status text not null default 'gesendet' check (status in ('gesendet', 'reserviert', 'angenommen')),
  mail_gesendet_am timestamptz,
  mail_fehler boolean not null default false,
  erstellt_am timestamptz not null default now(),
  unique (angebot_id, schueler_id)
);
-- höchstens EIN Gewinner je Angebot (Sicherung zusätzlich zur Sperre in nachbesetzung_annehmen)
create unique index if not exists nachbesetzung_ein_gewinner on public.nachbesetzung_empfaenger (angebot_id) where status in ('reserviert', 'angenommen');
create index if not exists nachbesetzung_empfaenger_angebot on public.nachbesetzung_empfaenger (angebot_id);

-- ---------- Rechte ----------
alter table public.nachbesetzung_angebote enable row level security;
alter table public.nachbesetzung_empfaenger enable row level security;
revoke all on table public.nachbesetzung_angebote from anon, authenticated;
revoke all on table public.nachbesetzung_empfaenger from anon, authenticated;
grant select on public.nachbesetzung_angebote to authenticated;
-- die Link-Spalte (token) liest nur der Server
grant select (id, angebot_id, fahrschule_id, fahrlehrer_id, schueler_id, name, email, telefon, status, mail_gesendet_am, mail_fehler, erstellt_am) on public.nachbesetzung_empfaenger to authenticated;

drop policy if exists "Nachbesetzung Angebote lesen" on public.nachbesetzung_angebote;
create policy "Nachbesetzung Angebote lesen" on public.nachbesetzung_angebote as permissive for select to authenticated
  using (is_super_admin(auth.uid())
    or ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and fahrschule_id = my_fahrschule_id())
    or fahrlehrer_id = auth.uid());
drop policy if exists "Nachbesetzung Empfaenger lesen" on public.nachbesetzung_empfaenger;
create policy "Nachbesetzung Empfaenger lesen" on public.nachbesetzung_empfaenger as permissive for select to authenticated
  using (is_super_admin(auth.uid())
    or ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and fahrschule_id = my_fahrschule_id()));

-- ---------- Funktionen ----------
-- Angebot mit Empfängern anlegen (nur Edge Function). Höchstens 10 Empfänger. ok=false mit grund, wenn dieser Termin schon angeboten wird.
create or replace function public.nachbesetzung_anlegen(p_fahrschule uuid, p_fahrlehrer uuid, p_datum date, p_von text, p_bis text, p_typ text, p_subtyp text,
  p_quelle text, p_ablauf timestamptz, p_von_wem uuid, p_auto boolean, p_empfaenger jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  a_id uuid; e jsonb; n int := 0; ausgabe jsonb := '[]'::jsonb; e_id uuid; e_token uuid;
begin
  if p_empfaenger is null or jsonb_typeof(p_empfaenger) <> 'array' or jsonb_array_length(p_empfaenger) = 0 then
    return jsonb_build_object('ok', false, 'grund', 'keine_empfaenger');
  end if;
  if jsonb_array_length(p_empfaenger) > 10 then
    return jsonb_build_object('ok', false, 'grund', 'zu_viele');
  end if;
  begin
    insert into public.nachbesetzung_angebote (fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug_typ, subtyp, quelle_termin_id, ablauf_am, automatisch, erstellt_von)
    values (p_fahrschule, p_fahrlehrer, p_datum, p_von, p_bis, p_typ, coalesce(p_subtyp, 'uebung'), p_quelle, p_ablauf, coalesce(p_auto, false), p_von_wem)
    returning id into a_id;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'grund', 'schon_angeboten');
  end;
  for e in select value from jsonb_array_elements(p_empfaenger) loop
    begin
      insert into public.nachbesetzung_empfaenger (angebot_id, fahrschule_id, fahrlehrer_id, schueler_id, name, email, telefon)
      values (a_id, p_fahrschule, p_fahrlehrer, e->>'schueler_id', coalesce(nullif(btrim(e->>'name'), ''), 'Schüler'), nullif(btrim(e->>'email'), ''), nullif(btrim(e->>'telefon'), ''))
      returning id, token into e_id, e_token;
      ausgabe := ausgabe || jsonb_build_array(jsonb_build_object('id', e_id, 'schueler_id', e->>'schueler_id', 'token', e_token));
      n := n + 1;
    exception when unique_violation then
      null; -- derselbe Schüler zweimal in der Liste: einmal genügt
    end;
  end loop;
  return jsonb_build_object('ok', true, 'angebot_id', a_id, 'empfaenger', ausgabe, 'anzahl', n);
end
$function$;

-- Ansehen ohne etwas zu ändern (Seite angebot.html beim Öffnen). Lässt abgelaufene Angebote nebenbei auf „abgelaufen“ fallen.
create or replace function public.nachbesetzung_ansehen(p_token uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  e public.nachbesetzung_empfaenger; a public.nachbesetzung_angebote; erg text;
begin
  select * into e from public.nachbesetzung_empfaenger where token = p_token;
  if not found then return jsonb_build_object('ergebnis', 'unbekannt'); end if;
  select * into a from public.nachbesetzung_angebote where id = e.angebot_id;
  if a.status = 'offen' and a.ablauf_am <= now() then
    update public.nachbesetzung_angebote set status = 'abgelaufen', grund = 'abgelaufen', aktualisiert_am = now() where id = a.id and status = 'offen';
    a.status := 'abgelaufen';
  end if;
  if a.status = 'reserviert' and a.reserviert_am < now() - interval '2 minutes' then a.status := 'offen'; end if; -- hängende Reservierung
  erg := case when a.status = 'offen' then 'offen'
              when a.status in ('reserviert', 'vergeben') and a.gewinner_id = e.id then 'deins'
              when a.status in ('reserviert', 'vergeben') then 'vergeben'
              else a.status end;
  return jsonb_build_object('ergebnis', erg, 'datum', a.datum, 'von', a.von, 'bis', a.bis, 'fahrzeug_typ', a.fahrzeug_typ, 'ablauf_am', a.ablauf_am,
    'name', e.name, 'fahrlehrer_id', a.fahrlehrer_id);
end
$function$;

-- Bestätigung: WER ZUERST KOMMT. Sperrt das Angebot, prüft Stand und Frist und reserviert den Platz für genau diesen Empfänger.
-- ergebnis: ok (reserviert, jetzt buchen) | deins (schon dein Termin) | vergeben | abgelaufen | zurueckgezogen | unbekannt
create or replace function public.nachbesetzung_annehmen(p_token uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  e public.nachbesetzung_empfaenger; a public.nachbesetzung_angebote; basis jsonb;
begin
  select * into e from public.nachbesetzung_empfaenger where token = p_token;
  if not found then return jsonb_build_object('ergebnis', 'unbekannt'); end if;
  select * into a from public.nachbesetzung_angebote where id = e.angebot_id for update; -- hier warten alle anderen Bestätiger
  select * into e from public.nachbesetzung_empfaenger where id = e.id;
  basis := jsonb_build_object('angebot_id', a.id, 'empfaenger_id', e.id, 'datum', a.datum, 'von', a.von, 'bis', a.bis, 'fahrzeug_typ', a.fahrzeug_typ,
    'subtyp', a.subtyp, 'quelle', a.quelle_termin_id, 'automatisch', a.automatisch, 'fahrlehrer_id', a.fahrlehrer_id, 'fahrschule_id', a.fahrschule_id, 'ablauf_am', a.ablauf_am,
    'name', e.name, 'email', e.email, 'telefon', e.telefon);
  if a.status = 'reserviert' and a.reserviert_am < now() - interval '2 minutes' then
    -- die Reservierung wurde nie abgeschlossen (Edge Function abgebrochen): Platz wieder offen
    update public.nachbesetzung_empfaenger set status = 'gesendet' where id = a.gewinner_id and status = 'reserviert';
    update public.nachbesetzung_angebote set status = 'offen', gewinner_id = null, reserviert_am = null, aktualisiert_am = now() where id = a.id;
    a.status := 'offen'; a.gewinner_id := null;
  end if;
  if a.status = 'vergeben' then
    return basis || jsonb_build_object('ergebnis', case when a.gewinner_id = e.id then 'deins' else 'vergeben' end);
  elsif a.status = 'reserviert' then
    return basis || jsonb_build_object('ergebnis', case when a.gewinner_id = e.id then 'deins' else 'vergeben' end);
  elsif a.status in ('zurueckgezogen', 'abgelaufen') then
    return basis || jsonb_build_object('ergebnis', a.status);
  end if;
  if a.ablauf_am <= now() then
    update public.nachbesetzung_angebote set status = 'abgelaufen', grund = 'abgelaufen', aktualisiert_am = now() where id = a.id;
    return basis || jsonb_build_object('ergebnis', 'abgelaufen');
  end if;
  update public.nachbesetzung_angebote set status = 'reserviert', gewinner_id = e.id, reserviert_am = now(), aktualisiert_am = now() where id = a.id and status = 'offen';
  update public.nachbesetzung_empfaenger set status = 'reserviert' where id = e.id;
  return basis || jsonb_build_object('ergebnis', 'ok');
end
$function$;

-- Buchung gelungen: reserviert → vergeben (nur für den Gewinner)
create or replace function public.nachbesetzung_abschliessen(p_angebot uuid, p_empfaenger uuid, p_buchung uuid)
 returns boolean
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare n int;
begin
  update public.nachbesetzung_angebote set status = 'vergeben', vergeben_am = now(), buchung_id = p_buchung, aktualisiert_am = now()
   where id = p_angebot and status = 'reserviert' and gewinner_id = p_empfaenger;
  get diagnostics n = row_count;
  if n = 0 then return false; end if;
  update public.nachbesetzung_empfaenger set status = 'angenommen' where id = p_empfaenger;
  return true;
end
$function$;

-- Buchung misslungen: Reservierung zurücknehmen. p_neu = 'offen' (nochmal versuchen) | 'zurueckgezogen' (Termin ist nicht mehr frei) | 'abgelaufen'
create or replace function public.nachbesetzung_freigeben(p_angebot uuid, p_empfaenger uuid, p_neu text, p_grund text)
 returns boolean
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare n int;
begin
  if p_neu not in ('offen', 'zurueckgezogen', 'abgelaufen') then raise exception 'ungueltiger Stand'; end if;
  update public.nachbesetzung_angebote set status = p_neu, grund = case when p_neu = 'offen' then null else p_grund end,
         gewinner_id = null, reserviert_am = null, aktualisiert_am = now()
   where id = p_angebot and status = 'reserviert' and gewinner_id = p_empfaenger;
  get diagnostics n = row_count;
  if n = 0 then return false; end if;
  update public.nachbesetzung_empfaenger set status = 'gesendet' where id = p_empfaenger;
  return true;
end
$function$;

-- Büro/Leitung/Fahrlehrer: Angebot zurückziehen (offen → zurückgezogen) oder wieder öffnen (zurückgezogen → offen, solange die Frist läuft).
-- Ergebnis: ok | vergeben (zu spät, schon bestätigt) | laeuft (gerade wird gebucht) | abgelaufen | schon_angeboten | nichts | keine_rechte
create or replace function public.nachbesetzung_zurueckziehen(p_angebot uuid, p_wieder boolean default false)
 returns text
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare a public.nachbesetzung_angebote; darf boolean;
begin
  select * into a from public.nachbesetzung_angebote where id = p_angebot for update;
  if not found then return 'nichts'; end if;
  darf := auth.uid() is null -- Service-Rolle / SQL-Editor
    or is_super_admin(auth.uid())
    or ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and a.fahrschule_id = my_fahrschule_id())
    or a.fahrlehrer_id = auth.uid();
  if not darf then return 'keine_rechte'; end if;
  if a.status = 'reserviert' and a.reserviert_am < now() - interval '2 minutes' then -- hängende Reservierung: wieder offen
    update public.nachbesetzung_empfaenger set status = 'gesendet' where id = a.gewinner_id and status = 'reserviert';
    update public.nachbesetzung_angebote set status = 'offen', gewinner_id = null, reserviert_am = null, aktualisiert_am = now() where id = a.id;
    a.status := 'offen';
  end if;
  if not p_wieder then
    if a.status = 'offen' then
      update public.nachbesetzung_angebote set status = 'zurueckgezogen', grund = 'buero', aktualisiert_am = now() where id = a.id;
      return 'ok';
    elsif a.status = 'reserviert' then return 'laeuft';
    elsif a.status = 'vergeben' then return 'vergeben';
    end if;
    return 'nichts';
  end if;
  if a.status <> 'zurueckgezogen' then return case a.status when 'vergeben' then 'vergeben' when 'reserviert' then 'laeuft' when 'abgelaufen' then 'abgelaufen' else 'nichts' end; end if;
  if a.ablauf_am <= now() then return 'abgelaufen'; end if;
  begin
    update public.nachbesetzung_angebote set status = 'offen', grund = null, aktualisiert_am = now() where id = a.id;
  exception when unique_violation then
    return 'schon_angeboten'; -- derselbe Termin wird inzwischen mit einem anderen Angebot angeboten
  end;
  return 'ok';
end
$function$;

-- Aufräumen (stündlicher Lauf send_reminders, Service-Rolle): Frist abgelaufene Angebote schließen, Angebote älter als 90 Tage löschen
create or replace function public.nachbesetzung_aufraeumen()
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare n int; m int;
begin
  -- hängende Reservierungen (Edge Function abgebrochen) zurück auf offen, sonst blockieren sie Index, Zurückziehen und Aufräumen
  update public.nachbesetzung_empfaenger set status = 'gesendet' where status = 'reserviert' and angebot_id in (select id from public.nachbesetzung_angebote where status = 'reserviert' and reserviert_am < now() - interval '2 minutes');
  update public.nachbesetzung_angebote set status = 'offen', gewinner_id = null, reserviert_am = null, aktualisiert_am = now() where status = 'reserviert' and reserviert_am < now() - interval '2 minutes';
  update public.nachbesetzung_angebote set status = 'abgelaufen', grund = 'abgelaufen', aktualisiert_am = now() where status = 'offen' and ablauf_am <= now();
  get diagnostics n = row_count;
  delete from public.nachbesetzung_angebote where erstellt_am < now() - interval '90 days' and status <> 'reserviert';
  get diagnostics m = row_count;
  return n + m;
end
$function$;

-- Rechte der Funktionen: nur die Service-Rolle (Edge Function); zurueckziehen zusätzlich für angemeldete Nutzer (prüft die Rolle selbst)
do $$
declare f text;
begin
  foreach f in array array[
    'nachbesetzung_anlegen(uuid, uuid, date, text, text, text, text, text, timestamptz, uuid, boolean, jsonb)',
    'nachbesetzung_ansehen(uuid)', 'nachbesetzung_annehmen(uuid)', 'nachbesetzung_abschliessen(uuid, uuid, uuid)',
    'nachbesetzung_freigeben(uuid, uuid, text, text)', 'nachbesetzung_zurueckziehen(uuid, boolean)', 'nachbesetzung_aufraeumen()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
grant execute on function public.nachbesetzung_zurueckziehen(uuid, boolean) to authenticated;

commit;
