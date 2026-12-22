-- R3/T5_01 (22.12.2026) · Theorie-Anwesenheit per QR-Code.
-- Idempotent. Rückweg: supabase/rueckweg/20261222_r3_t5_01_rueckweg.sql (Anwesenheiten in theorie_teilnahme bleiben erhalten).
-- Voraussetzung: theorie_teilnahme (Theorie-Besuch), theorie_darf, my_fahrschule_id, buero_bearbeiter.
--
-- Der Fahrlehrer startet im Theorieraum eine „Sitzung“ (Lektion(en), Beginn, Zeitfenster). Der QR-Code im Raum enthält die Sitzung und
-- einen Code, der alle 30 s wechselt (aus einem nur hier gespeicherten Geheimnis; der vorige Code gilt noch 30 s).
-- Der Schüler weist sich mit seinem persönlichen Schlüssel aus („Theorie-Ausweis“, einmalig auf sein Handy, der Fahrlehrer zeigt ihn als QR).
-- Ergebnis: Zeilen in der vorhandenen Tabelle theorie_teilnahme (Akte und Ausbildungsnachweis lesen sie schon). Entfernen = entfernt_am
-- (kein Löschen: Ausbildungsunterlage, jederzeit wiederherstellbar, darum kein eigener Papierkorb).
-- anon darf NUR theorie_qr_einchecken. Die vier neuen Tabellen sind für anon und authenticated vollständig zu (RLS ohne Regel, keine Rechte).
begin;

create table if not exists public.theorie_qr_ausweise (
  schueler_id text primary key references public.schueler(id) on delete cascade,
  fahrschule_id uuid not null references public.fahrschulen(id) on delete cascade,
  schluessel text not null unique check (schluessel ~ '^[0-9a-f]{64}$'),
  erstellt_am timestamptz not null default now()
);
create table if not exists public.theorie_qr_sitzungen (
  id uuid primary key default gen_random_uuid(),
  fahrschule_id uuid not null references public.fahrschulen(id) on delete cascade,
  lektionen text[] not null check (cardinality(lektionen) between 1 and 4),
  datum date not null,
  beginn timestamptz not null,
  ab timestamptz not null,
  bis timestamptz not null,
  geheim text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  erstellt_von uuid,
  bearbeiter text,
  erstellt_am timestamptz not null default now(),
  beendet_am timestamptz
);
create index if not exists theorie_qr_sitzungen_von on public.theorie_qr_sitzungen (erstellt_von, datum);
-- Je Sitzung ein Handy je Schüler (gegen „einer scannt für alle“). Nur eine zufällige Geräte-Kennung, keine Gerätedaten; nach 30 Tagen weg.
create table if not exists public.theorie_qr_checkins (
  sitzung_id uuid not null references public.theorie_qr_sitzungen(id) on delete cascade,
  schueler_id text not null references public.schueler(id) on delete cascade,
  geraet text not null,
  zeit timestamptz not null default now(),
  primary key (sitzung_id, schueler_id),
  unique (sitzung_id, geraet)
);
-- Nur Fehlversuche, für die Bremse; nach einem Tag weg
create table if not exists public.theorie_qr_versuche (
  sitzung_id uuid not null references public.theorie_qr_sitzungen(id) on delete cascade,
  schueler_id text,
  geraet text not null,
  zeit timestamptz not null default now()
);
create index if not exists theorie_qr_versuche_zeit on public.theorie_qr_versuche (sitzung_id, zeit);

alter table public.theorie_qr_ausweise enable row level security;
alter table public.theorie_qr_sitzungen enable row level security;
alter table public.theorie_qr_checkins enable row level security;
alter table public.theorie_qr_versuche enable row level security;
revoke all on public.theorie_qr_ausweise, public.theorie_qr_sitzungen, public.theorie_qr_checkins, public.theorie_qr_versuche from public, anon, authenticated;

create or replace function public.theorie_qr_code_fuer(p_geheim text, p_takt bigint) returns text
 language sql immutable set search_path to 'public' as $function$
  select left(encode(sha256(convert_to(p_geheim || ':' || p_takt::text, 'UTF8')), 'hex'), 10)
$function$;

-- Persönlicher Ausweis eines Schülers (p_neu = true: alter Schlüssel gilt nicht mehr, z. B. Handy verloren)
create or replace function public.theorie_qr_ausweis(p_schueler text, p_neu boolean default false) returns jsonb
 language plpgsql security definer set search_path to 'public' as $function$
declare fs uuid := public.my_fahrschule_id(); k text;
begin
  if fs is null or not public.theorie_darf(fs) then return jsonb_build_object('fehler', 'keine_berechtigung'); end if;
  if not exists (select 1 from public.schueler s where s.id = p_schueler and s.fahrschule_id = fs and s.status = 'aktiv' and s.inaktiv_seit is null) then
    return jsonb_build_object('fehler', 'unbekannter_schueler');
  end if;
  insert into public.theorie_qr_ausweise (schueler_id, fahrschule_id, schluessel)
    values (p_schueler, fs, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
    on conflict (schueler_id) do update set fahrschule_id = excluded.fahrschule_id,
      schluessel = case when coalesce(p_neu, false) or public.theorie_qr_ausweise.fahrschule_id <> excluded.fahrschule_id then excluded.schluessel else public.theorie_qr_ausweise.schluessel end,
      erstellt_am = case when coalesce(p_neu, false) then now() else public.theorie_qr_ausweise.erstellt_am end
    returning schluessel into k;
  return jsonb_build_object('ok', true, 'schluessel', k);
end $function$;

create or replace function public.theorie_qr_starten(p_lektionen text[], p_beginn timestamptz, p_vor integer default 15, p_nach integer default 30) returns jsonb
 language plpgsql security definer set search_path to 'public' as $function$
declare fs uuid := public.my_fahrschule_id(); l text; d date; heute date := (now() at time zone 'Europe/Berlin')::date; sid uuid; lk text[];
  v integer := least(greatest(coalesce(p_vor, 15), 0), 120); n integer := least(greatest(coalesce(p_nach, 30), 1), 240);
begin
  if fs is null or not public.theorie_darf(fs) then return jsonb_build_object('fehler', 'keine_berechtigung'); end if;
  select array_agg(distinct x) into lk from unnest(p_lektionen) x;
  if coalesce(cardinality(lk), 0) not between 1 and 4 then return jsonb_build_object('fehler', 'lektion'); end if;
  foreach l in array lk loop
    if l is null or l !~ '^(1[0-4]|[1-9]|C([1-9]|10)|CE[1-4])$' then return jsonb_build_object('fehler', 'lektion'); end if;
  end loop;
  d := (p_beginn at time zone 'Europe/Berlin')::date;
  if d is null or d < heute - 1 or d > heute then return jsonb_build_object('fehler', 'datum'); end if;
  -- aufräumen: Fehlversuche nach einem Tag, alte Sitzungen samt Geräte-Kennungen nach 30 Tagen
  delete from public.theorie_qr_versuche where zeit < now() - interval '1 day';
  delete from public.theorie_qr_sitzungen where datum < heute - 30;
  select id into sid from public.theorie_qr_sitzungen
    where fahrschule_id = fs and erstellt_von = auth.uid() and datum = d and beendet_am is null and lektionen @> lk and lektionen <@ lk
    order by erstellt_am desc limit 1;
  if sid is not null then
    -- ein laufendes Fenster wird nie verkürzt (kürzer geht nur über „beenden“)
    update public.theorie_qr_sitzungen set beginn = p_beginn, ab = least(ab, p_beginn - make_interval(mins => v)), bis = greatest(bis, p_beginn + make_interval(mins => n)) where id = sid;
  else
    insert into public.theorie_qr_sitzungen (fahrschule_id, lektionen, datum, beginn, ab, bis, erstellt_von, bearbeiter)
      values (fs, lk, d, p_beginn, p_beginn - make_interval(mins => v), p_beginn + make_interval(mins => n), auth.uid(),
        coalesce(public.buero_bearbeiter(), (select left(pr.name, 40) from public.profiles pr where pr.id = auth.uid())))
      returning id into sid;
  end if;
  return jsonb_build_object('ok', true, 'sitzung', sid);
end $function$;

-- Läuft gerade eine eigene Sitzung? (auch die Probe der App: fehlt die Funktion, bleibt die Funktion in der App unsichtbar)
create or replace function public.theorie_qr_sitzung_aktiv() returns jsonb
 language plpgsql stable security definer set search_path to 'public' as $function$
declare fs uuid := public.my_fahrschule_id(); s public.theorie_qr_sitzungen;
begin
  if fs is null or not public.theorie_darf(fs) then return jsonb_build_object('fehler', 'keine_berechtigung'); end if;
  select * into s from public.theorie_qr_sitzungen where fahrschule_id = fs and erstellt_von = auth.uid() and beendet_am is null and bis > now()
    order by erstellt_am desc limit 1;
  return jsonb_build_object('ok', true, 'sitzung', s.id, 'lektionen', to_jsonb(s.lektionen), 'datum', s.datum);
end $function$;

-- Anzeige für das Fahrlehrer-Gerät: aktueller Code, Zeitfenster, wer an dem Abend eingetragen ist
create or replace function public.theorie_qr_stand(p_sitzung uuid) returns jsonb
 language plpgsql stable security definer set search_path to 'public' as $function$
declare fs uuid := public.my_fahrschule_id(); s public.theorie_qr_sitzungen; e numeric := extract(epoch from now()); zustand text; liste jsonb;
begin
  if fs is null or not public.theorie_darf(fs) then return jsonb_build_object('fehler', 'keine_berechtigung'); end if;
  select * into s from public.theorie_qr_sitzungen where id = p_sitzung and fahrschule_id = fs;
  if s.id is null then return jsonb_build_object('fehler', 'sitzung'); end if;
  zustand := case when s.beendet_am is not null or now() > s.bis then 'vorbei' when now() < s.ab then 'zu_frueh' else 'offen' end;
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.name), '[]'::jsonb) into liste from (
    select distinct sch.id, sch.name from public.theorie_teilnahme t join public.schueler sch on sch.id = t.schueler_id
     where t.fahrschule_id = fs and t.datum = s.datum and t.lektion = any(s.lektionen) and t.entfernt_am is null) x;
  return jsonb_build_object('ok', true, 'zustand', zustand, 'lektionen', to_jsonb(s.lektionen), 'datum', s.datum, 'ab', s.ab, 'bis', s.bis,
    'code', case when zustand = 'offen' then public.theorie_qr_code_fuer(s.geheim, floor(e / 30)::bigint) end,
    'rest', 30 - (floor(e)::bigint % 30), 'anwesend', liste);
end $function$;

create or replace function public.theorie_qr_beenden(p_sitzung uuid) returns jsonb
 language plpgsql security definer set search_path to 'public' as $function$
declare fs uuid := public.my_fahrschule_id(); n integer;
begin
  if fs is null or not public.theorie_darf(fs) then return jsonb_build_object('fehler', 'keine_berechtigung'); end if;
  update public.theorie_qr_sitzungen set beendet_am = coalesce(beendet_am, now()) where id = p_sitzung and fahrschule_id = fs;
  get diagnostics n = row_count;
  return case when n = 1 then jsonb_build_object('ok', true) else jsonb_build_object('fehler', 'sitzung') end;
end $function$;

-- Von Hand nachtragen oder entfernen (ein Schüler, alle Lektionen der Sitzung)
create or replace function public.theorie_qr_manuell(p_sitzung uuid, p_schueler text, p_an boolean) returns jsonb
 language plpgsql security definer set search_path to 'public' as $function$
declare fs uuid := public.my_fahrschule_id(); s public.theorie_qr_sitzungen; wer text;
begin
  if fs is null or not public.theorie_darf(fs) then return jsonb_build_object('fehler', 'keine_berechtigung'); end if;
  select * into s from public.theorie_qr_sitzungen where id = p_sitzung and fahrschule_id = fs;
  if s.id is null then return jsonb_build_object('fehler', 'sitzung'); end if;
  if not exists (select 1 from public.schueler x where x.id = p_schueler and x.fahrschule_id = fs and x.status = 'aktiv' and x.inaktiv_seit is null) then
    return jsonb_build_object('fehler', 'unbekannter_schueler');
  end if;
  wer := coalesce(public.buero_bearbeiter(), (select left(pr.name, 40) from public.profiles pr where pr.id = auth.uid()));
  if coalesce(p_an, false) then
    insert into public.theorie_teilnahme (fahrschule_id, schueler_id, lektion, datum, fahrlehrer_id, bearbeiter)
      select fs, p_schueler, y, s.datum, auth.uid(), wer from unnest(s.lektionen) y
      on conflict (schueler_id, lektion, datum) do update set entfernt_am = null, fahrlehrer_id = excluded.fahrlehrer_id, bearbeiter = excluded.bearbeiter
        where public.theorie_teilnahme.entfernt_am is not null;
  else
    update public.theorie_teilnahme set entfernt_am = now(), bearbeiter = wer
      where fahrschule_id = fs and schueler_id = p_schueler and datum = s.datum and lektion = any(s.lektionen) and entfernt_am is null;
  end if;
  return jsonb_build_object('ok', true);
end $function$;

-- Öffentlich (anon): der Schüler checkt sich selbst ein. Gibt nie Daten anderer Schüler zurück, nur den eigenen Vornamen.
create or replace function public.theorie_qr_einchecken(p_sitzung uuid, p_code text, p_schluessel text, p_geraet text) returns jsonb
 language plpgsql security definer set search_path to 'public' as $function$
declare s public.theorie_qr_sitzungen; sch record; takt bigint := floor(extract(epoch from now()) / 30)::bigint; aktiv_n integer; weg_n integer;
begin
  if p_sitzung is null or coalesce(p_code, '') !~ '^[0-9a-f]{10}$' or coalesce(p_geraet, '') !~ '^[0-9a-f]{16,64}$' then
    return jsonb_build_object('fehler', 'code');
  end if;
  if coalesce(p_schluessel, '') !~ '^[0-9a-f]{64}$' then return jsonb_build_object('fehler', 'ausweis'); end if;
  select * into s from public.theorie_qr_sitzungen where id = p_sitzung;
  if s.id is null then return jsonb_build_object('fehler', 'code'); end if;
  if s.beendet_am is not null or now() > s.bis then return jsonb_build_object('fehler', 'vorbei'); end if;
  if now() < s.ab then return jsonb_build_object('fehler', 'zu_frueh', 'ab', s.ab); end if;

  select x.id, x.name into sch from public.theorie_qr_ausweise a join public.schueler x on x.id = a.schueler_id
    where a.schluessel = p_schluessel and a.fahrschule_id = s.fahrschule_id and x.fahrschule_id = s.fahrschule_id and x.status = 'aktiv' and x.inaktiv_seit is null;

  -- Bremse: 10 Fehlversuche je Handy bzw. Schüler und Minute. Richtige Anfragen bremst ein fremder Störer damit nicht.
  if (select count(*) from public.theorie_qr_versuche v where v.sitzung_id = s.id and v.zeit > now() - interval '1 minute'
        and (v.geraet = p_geraet or (sch.id is not null and v.schueler_id = sch.id))) >= 10 then
    return jsonb_build_object('fehler', 'zu_oft');
  end if;
  -- Ohne gültigen Ausweis höchstens 300 Protokollzeilen je Minute, danach nur noch „zu oft“. Mit gültigem Ausweis wird jeder
  -- Fehlversuch gezählt (höchstens 10 je Schüler), damit die Bremse auch während einer Flut greift.
  if sch.id is null and (select count(*) from public.theorie_qr_versuche v where v.sitzung_id = s.id and v.schueler_id is null and v.zeit > now() - interval '1 minute') >= 300 then
    return jsonb_build_object('fehler', 'zu_oft');
  end if;
  if sch.id is null or p_code not in (public.theorie_qr_code_fuer(s.geheim, takt), public.theorie_qr_code_fuer(s.geheim, takt - 1)) then
    insert into public.theorie_qr_versuche (sitzung_id, schueler_id, geraet) values (s.id, sch.id, p_geraet);
    return jsonb_build_object('fehler', case when sch.id is null then 'ausweis' else 'code_alt' end);
  end if;

  perform pg_advisory_xact_lock(hashtext(s.id::text)); -- Doppel-Tipp und gleichzeitige Scans nacheinander
  select count(*) filter (where t.entfernt_am is null), count(*) filter (where t.entfernt_am is not null) into aktiv_n, weg_n
    from public.theorie_teilnahme t where t.schueler_id = sch.id and t.datum = s.datum and t.lektion = any(s.lektionen);
  -- Vom Fahrlehrer entfernt: nicht durch erneutes Scannen zurückholen
  if weg_n > 0 then return jsonb_build_object('fehler', 'entfernt'); end if;
  if aktiv_n >= cardinality(s.lektionen) then
    return jsonb_build_object('ok', true, 'schon', true, 'vorname', split_part(btrim(sch.name), ' ', 1), 'lektionen', to_jsonb(s.lektionen));
  end if;
  if exists (select 1 from public.theorie_qr_checkins c where c.sitzung_id = s.id and c.geraet = p_geraet and c.schueler_id <> sch.id) then
    return jsonb_build_object('fehler', 'handy');
  end if;
  -- gleiche Obergrenze wie theorie_teilnahme_setzen (80 je Abend)
  if (select count(distinct t.schueler_id) from public.theorie_teilnahme t where t.fahrschule_id = s.fahrschule_id and t.datum = s.datum
        and t.lektion = any(s.lektionen) and t.entfernt_am is null and t.schueler_id <> sch.id) >= 80 then
    return jsonb_build_object('fehler', 'voll');
  end if;
  insert into public.theorie_qr_checkins (sitzung_id, schueler_id, geraet) values (s.id, sch.id, p_geraet) on conflict do nothing;
  insert into public.theorie_teilnahme (fahrschule_id, schueler_id, lektion, datum, fahrlehrer_id, bearbeiter)
    select s.fahrschule_id, sch.id, y, s.datum, s.erstellt_von, s.bearbeiter from unnest(s.lektionen) y
    on conflict (schueler_id, lektion, datum) do nothing;
  return jsonb_build_object('ok', true, 'schon', false, 'vorname', split_part(btrim(sch.name), ' ', 1), 'lektionen', to_jsonb(s.lektionen));
end $function$;

revoke all on function public.theorie_qr_code_fuer(text, bigint) from public, anon, authenticated;
revoke all on function public.theorie_qr_ausweis(text, boolean), public.theorie_qr_starten(text[], timestamptz, integer, integer), public.theorie_qr_sitzung_aktiv(),
  public.theorie_qr_stand(uuid), public.theorie_qr_beenden(uuid), public.theorie_qr_manuell(uuid, text, boolean), public.theorie_qr_einchecken(uuid, text, text, text) from public, anon;
grant execute on function public.theorie_qr_ausweis(text, boolean), public.theorie_qr_starten(text[], timestamptz, integer, integer), public.theorie_qr_sitzung_aktiv(),
  public.theorie_qr_stand(uuid), public.theorie_qr_beenden(uuid), public.theorie_qr_manuell(uuid, text, boolean) to authenticated;
grant execute on function public.theorie_qr_einchecken(uuid, text, text, text) to anon, authenticated;

-- Sicherung (W24): die vier Tabellen gehören NICHT hinein (Schlüssel und Code-Geheimnis; Geräte-Kennungen sind kurzlebig).
-- Ohne diesen Eintrag würden sie „entdeckt“ und mitgesichert. Die vorhandene Liste wird nur ergänzt.
do $do$
declare neu text[];
begin
  if to_regprocedure('public.w24_ausgenommen()') is null then return; end if;
  select public.w24_ausgenommen() || coalesce(array_agg(x), '{}') into neu
    from unnest(array['theorie_qr_ausweise', 'theorie_qr_sitzungen', 'theorie_qr_checkins', 'theorie_qr_versuche']) x
   where x <> all (public.w24_ausgenommen());
  execute format('create or replace function public.w24_ausgenommen() returns text[] language sql immutable set search_path to ''public'' as %L',
    format('select %L::text[]', neu));
end $do$;
commit;
