-- W45c_02 (07.12.2026) · Prüfungen: Rechte beim Ändern, Weitergeben nimmt alle geplanten Prüfungen mit, Fensterzahl.
--
-- Teil A – pruefungstermine ÄNDERN durch Fahrlehrer (Fund 23, ergänzt W45_03 Teil A „Anlegen“):
--   Vorher („Pruefungstermine Fahrlehrer eigene aendern“, W21): WITH CHECK prüfte nur, ob der Schüler zur Fahrschule gehört.
--   Ein Fahrlehrer konnte an seiner eigenen Prüfung schueler_id auf einen Kollegen-Schüler umschreiben.
--   Jetzt: (1) Ändern darf ein Fahrlehrer eine Prüfung, wenn er ihr Prüfungs-Fahrlehrer ist (fahrlehrer_id = ich), auch beim
--              Schüler eines Kollegen: das Büro kann je Prüfung einen anderen Fahrlehrer wählen (buero-pruefungstage.js), der
--              dann Ergebnis, Absage und Verschieben einträgt (Prüfer App/Büro, W45c). Die Regel ist damit wieder wie W21
--              (Schüler aus der eigenen Fahrschule); geschützt wird über (2). Anlegen bleibt eigene Regel (W45_03: nur eigene Schüler).
--          (2) Auslöser pt_schueler_fest: schueler_id und fahrlehrer_id ändern nur Büro, Leitung (auch fährt selbst) und
--              Super-Admin. fahrlehrer_id außerdem innerhalb der Weitergabe (kompass.weitergabe = '1': schueler_weitergeben,
--              Auslöser schueler_pruefungen_mitnehmen). Server-Funktionen ohne Anmeldung (auth.uid() leer) bleiben frei.
--              Die App ändert beides als Fahrlehrer nie (kompass-pruefungstage.js).
--   Büro/Leitung: unverändert alles in der eigenen Fahrschule („Pruefungstermine Buero Admin“).
--
-- Teil B – schueler_weitergeben (Fund 25): stellte nur Kalender-Termine um; geplante Prüfungen ohne Kalender-Spiegel
--   (Zahlungssperre, Theorie, Kalender-Fehler) blieben beim alten Fahrlehrer. Jetzt gehen alle geplanten Prüfungen ab heute
--   mit (gleiche Zeitregel wie die Termine). Antwort zusätzlich 'pruefungen' (Anzahl). Text sonst wie K6 (20261122_k6_01).
--   Dazu Auslöser trg_schueler_pruefungen_mit: ändern Büro/Leitung schueler.fahrlehrer_id direkt, gehen die künftigen
--   geplanten Prüfungen des bisherigen Fahrlehrers ebenso mit.
--
-- Teil C – Prüfungstag: fenster_zahl nicht unter ein belegtes Fenster (Fund 26). Neuer Fehler 'W21:fenster_zahl_belegt'
--   (App/Büro: kompass-pruefungstage.js fehlerText). Nachziehen überspringt abgesagte Prüfungen in weggefallenen Fenstern.
--   Funktionstexte sonst wie W21 (20261203_w21_01).
--
-- App und Büro laufen auch ohne diese Migration (sie nutzen nichts Neues; der neue Fehlertext greift erst danach).
-- Zweimal einspielbar (drop … if exists / create or replace). Rückweg: supabase/rueckweg/20261212_w45c_02_rueckweg.sql
begin;

-- ---------- Teil A ----------
drop policy if exists "Pruefungstermine Fahrlehrer eigene aendern" on public.pruefungstermine;
create policy "Pruefungstermine Fahrlehrer eigene aendern" on public.pruefungstermine as permissive for update to authenticated
  using (fahrlehrer_id = auth.uid())
  with check (fahrlehrer_id = auth.uid() and fahrschule_id = my_fahrschule_id()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.rolle = 'fahrlehrer' and p.aktiv)
    and exists (select 1 from public.schueler s where s.id::text = schueler_id::text and s.fahrschule_id = my_fahrschule_id()));

create or replace function public.pt_schueler_fest()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if auth.uid() is null or is_buero(auth.uid()) or is_fahrschule_admin(auth.uid()) or is_super_admin(auth.uid()) then
    return new;
  end if;
  if new.schueler_id is distinct from old.schueler_id then
    raise exception 'W45c:schueler_fest' using errcode = 'P0001', hint = 'Den Schüler einer Prüfung kann nur das Büro ändern.';
  end if;
  if new.fahrlehrer_id is distinct from old.fahrlehrer_id and coalesce(current_setting('kompass.weitergabe', true), '') <> '1' then
    raise exception 'W45c:fahrlehrer_fest' using errcode = 'P0001', hint = 'Den Fahrlehrer einer Prüfung kann nur das Büro ändern.';
  end if;
  return new;
end $function$;
revoke all on function public.pt_schueler_fest() from public, anon;
-- Name mit „a“: läuft vor trg_pt_schutz (Auslöser gleicher Art laufen nach Namen)
drop trigger if exists trg_pt_a_schueler_fest on public.pruefungstermine;
create trigger trg_pt_a_schueler_fest before update of schueler_id, fahrlehrer_id on public.pruefungstermine
  for each row execute function public.pt_schueler_fest();

-- ---------- Teil B ----------
create or replace function public.schueler_weitergeben(p_schueler text, p_an uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare fs uuid := k6_meine_fahrschule(); s public.schueler; ziel public.profiles; alt uuid; n integer := 0; np integer := 0;
  h_tag text := to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM-DD');
  h_zeit text := to_char(now() at time zone 'Europe/Berlin', 'HH24:MI');
begin
  if fs is null or auth.uid() is null then return jsonb_build_object('fehler', 'keine_fahrschule'); end if;
  select * into s from public.schueler where id::text = p_schueler and fahrschule_id = fs and status = 'aktiv' for update;
  if s.id is null then return jsonb_build_object('fehler', 'unbekannt'); end if;
  -- Fable K6 F1: „is distinct from“, sonst könnte ein Fahrlehrer einen Schüler OHNE Fahrlehrer (null) an sich nehmen
  if s.fahrlehrer_id is distinct from auth.uid() and not k6_darf_verwalten() then return jsonb_build_object('fehler', 'nicht_deiner'); end if;
  select * into ziel from public.profiles where id = p_an and fahrschule_id = fs and coalesce(aktiv, true)
     and (rolle = 'fahrlehrer' or (rolle = 'fahrschule_admin' and coalesce(faehrt_selbst, false)));
  if ziel.id is null then return jsonb_build_object('fehler', 'empfaenger'); end if;
  alt := s.fahrlehrer_id;
  if alt = p_an then return jsonb_build_object('ok', true, 'termine', 0); end if;
  perform set_config('kompass.weitergabe', '1', true); -- nur für diese Transaktion (Ausnahme in den Schutz-Triggern)
  -- Erst die künftigen Termine, dann der Schüler (wie im Büro): so landet nichts Ungefahrenes in der Übergabe-Spur
  if alt is not null then
    update public.kalender_termine set fahrlehrer_id = p_an, aktualisiert_am = now()
     where schueler_id::text = s.id::text and fahrlehrer_id = alt and not coalesce(geloescht, false)
       -- nur was noch nicht vorbei ist (deutsche Zeit): heute schon Gefahrenes bleibt beim bisherigen Fahrlehrer
       and (datum::text > h_tag or (datum::text = h_tag and coalesce(nullif(bis::text, ''), '23:59') > h_zeit))
       and admin_entfernt_am is null; -- von der Leitung entfernte Termine bleiben (Trigger termin_entfernt_schutz)
    get diagnostics n = row_count; -- auch ein Prüfungstermin im Kalender geht mit
    -- W45c: geplante Prüfungen OHNE Kalender-Spiegel (z. B. Zahlungssperre, Theorie, Kalender-Fehler) gehen auch mit.
    -- Prüfungen mit Spiegel hat der Kalender-Auslöser oben schon umgestellt (fahrlehrer_id ist dann nicht mehr alt).
    update public.pruefungstermine set fahrlehrer_id = p_an, aktualisiert_am = now()
     where schueler_id::text = s.id::text and fahrschule_id = fs and fahrlehrer_id = alt and status = 'geplant'
       -- gleiche Zeitregel wie die Termine: heute schon begonnene Prüfung (Uhrzeit vorbei) bleibt beim bisherigen Fahrlehrer
       and (datum is null or datum::text > h_tag
            or (datum::text = h_tag and coalesce(nullif(von::text, ''), '00:00') > h_zeit));
    get diagnostics np = row_count;
  end if;
  update public.schueler set fahrlehrer_id = p_an, aktualisiert_am = now() where id = s.id;
  insert into public.schueler_verschiebungen (schueler_id, von_fahrlehrer_id, zu_fahrlehrer_id, verschoben_von, fahrschule_id)
  values (s.id, alt, p_an, auth.uid(), fs);
  return jsonb_build_object('ok', true, 'termine', n, 'pruefungen', np, 'an_name', coalesce(nullif(btrim(ziel.name), ''), split_part(ziel.email, '@', 1)));
end;
$function$;
revoke all on function public.schueler_weitergeben(text, uuid) from public, anon;
grant execute on function public.schueler_weitergeben(text, uuid) to authenticated;

-- Teil B2 (Prüf-Team W45c): Büro und Leitung geben Schüler direkt über schueler.fahrlehrer_id weiter (buero.js
-- verschiebeSchueler, index.html schuelerVerschieben/fsSchuelerVerschiebenAusAkte) und stellen dabei nur Kalender-Termine um.
-- Dieser Auslöser stellt danach die künftigen geplanten Prüfungen des bisherigen Fahrlehrers mit um (gleiche Zeitregel wie
-- oben). Mit Kalender-Spiegel sind sie meist schon über den Kalender umgestellt (fahrlehrer_id dann nicht mehr alt).
-- Den Fahrlehrer eines Schülers ändern dürfen ohnehin nur Büro, Leitung, Super-Admin und schueler_weitergeben
-- (schueler_verschiebung_schutz); die Ausnahme kompass.weitergabe gilt für den Kalender-Spiegel mit.
create or replace function public.schueler_pruefungen_mitnehmen()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare h_tag text := to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM-DD');
  h_zeit text := to_char(now() at time zone 'Europe/Berlin', 'HH24:MI');
begin
  if old.fahrlehrer_id is null or new.fahrlehrer_id is null or new.fahrlehrer_id is not distinct from old.fahrlehrer_id
     or new.fahrschule_id is distinct from old.fahrschule_id then
    return null;
  end if;
  perform set_config('kompass.weitergabe', '1', true);
  update public.pruefungstermine set fahrlehrer_id = new.fahrlehrer_id, aktualisiert_am = now()
   where schueler_id::text = new.id::text and fahrschule_id = new.fahrschule_id and fahrlehrer_id = old.fahrlehrer_id
     and status = 'geplant'
     and (datum is null or datum::text > h_tag
          or (datum::text = h_tag and coalesce(nullif(von::text, ''), '00:00') > h_zeit));
  return null;
end $function$;
revoke all on function public.schueler_pruefungen_mitnehmen() from public, anon;
drop trigger if exists trg_schueler_pruefungen_mit on public.schueler;
create trigger trg_schueler_pruefungen_mit after update of fahrlehrer_id on public.schueler
  for each row execute function public.schueler_pruefungen_mitnehmen();

-- ---------- Teil C ----------
create or replace function public.pruefungstag_schutz()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare v_buero boolean := auth.uid() is null or is_buero(auth.uid()) or is_fahrschule_admin(auth.uid()) or is_super_admin(auth.uid());
begin
  new.aktualisiert_am := now();
  -- Das letzte Fenster muss vor Mitternacht enden (sonst liefe die Uhrzeit über 24 Uhr)
  if extract(epoch from new.start)::int / 60 + new.fenster_zahl * 55 > 23 * 60 + 59 then
    raise exception 'W21:start_zu_spaet' using errcode = 'P0001', hint = 'Das letzte Fenster muss vor Mitternacht enden.';
  end if;
  if tg_op = 'INSERT' then
    if new.erstellt_von is null then new.erstellt_von := auth.uid(); end if;
    return new;
  end if;
  new.erstellt_von := old.erstellt_von; new.erstellt_am := old.erstellt_am; new.fahrschule_id := old.fahrschule_id;
  if new.start is distinct from old.start then new.start_geaendert_am := now(); end if;
  if new.geloescht and not old.geloescht
     and exists (select 1 from public.pruefungstermine q where q.pruefungstag_id = old.id and q.status <> 'abgesagt') then
    raise exception 'W21:tag_nicht_leer' using errcode = 'P0001', hint = 'Erst alle Prüfungen des Tages verschieben oder absagen.';
  end if;
  if (new.start is distinct from old.start or new.datum is distinct from old.datum)
     and exists (select 1 from public.pruefungstermine q where q.pruefungstag_id = old.id and q.status in ('bestanden', 'nicht_bestanden')) then
    raise exception 'W21:tag_hat_ergebnisse' using errcode = 'P0001', hint = 'An diesem Tag stehen schon Ergebnisse. Uhrzeit und Datum bleiben.';
  end if;
  -- W45c: weniger Fenster nur, wenn kein ausstehendes Fenster dahinter liegt (vorher brach das Nachziehen mit „Dieses
  -- Zeitfenster gibt es an dem Tag nicht“ ab, ohne zu sagen, welche Prüfung im Weg ist)
  if new.fenster_zahl < old.fenster_zahl and exists (select 1 from public.pruefungstermine q where q.pruefungstag_id = old.id
       and q.status <> 'abgesagt' and q.fenster is not null and q.fenster + q.fenster_anzahl > new.fenster_zahl) then
    raise exception 'W21:fenster_zahl_belegt' using errcode = 'P0001', hint = 'In den wegfallenden Fenstern stehen noch Prüfungen. Erst verschieben oder absagen.';
  end if;
  if not v_buero and (new.start is distinct from old.start or new.datum is distinct from old.datum or new.fenster_zahl is distinct from old.fenster_zahl)
     and exists (select 1 from public.pruefungstermine q where q.pruefungstag_id = old.id and q.status <> 'abgesagt'
                   and q.fahrlehrer_id is distinct from auth.uid()) then
    raise exception 'W21:tag_fremde_pruefungen' using errcode = 'P0001', hint = 'An diesem Tag prüfen auch Schüler anderer Fahrlehrer. Bitte das Büro fragen.';
  end if;
  return new;
end $function$;
revoke all on function public.pruefungstag_schutz() from public, anon;
create or replace function public.pruefungstag_nachziehen()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if new.start is distinct from old.start or new.datum is distinct from old.datum or new.fenster_zahl is distinct from old.fenster_zahl then
    -- W45c: abgesagte Prüfungen in weggefallenen Fenstern nicht anfassen (pt_schutz lehnte sie sonst als ungültig ab)
    update public.pruefungstermine set aktualisiert_am = now() where pruefungstag_id = new.id
       and (status <> 'abgesagt' or fenster is null or fenster + fenster_anzahl <= new.fenster_zahl);
  elsif new.pruefer is distinct from old.pruefer then
    update public.pruefungstermine set aktualisiert_am = now() where pruefungstag_id = new.id and status = 'geplant';
  end if;
  return null;
end $function$;
revoke all on function public.pruefungstag_nachziehen() from public, anon;

commit;

-- Prüf-Abfrage: Regel (Prüfungs-Fahrlehrer), Auslöser da, Weitergeben mit Prüfungen, Tag-Schutz mit Fensterzahl
select
  (select position('fahrlehrer_id = auth.uid()' in qual) > 0 and position('fahrlehrer_id = auth.uid()' in with_check) > 0 from pg_policies
    where tablename = 'pruefungstermine' and policyname = 'Pruefungstermine Fahrlehrer eigene aendern') as aendern_regel,
  (select position('fahrlehrer_fest' in pg_get_functiondef('public.pt_schueler_fest'::regproc)) > 0) as fahrlehrer_fest,
  (select count(*)::int from pg_trigger where tgname = 'trg_pt_a_schueler_fest') as schueler_fest,
  position('pruefungen' in pg_get_functiondef('public.schueler_weitergeben(text, uuid)'::regprocedure)) > 0 as weitergeben_pruefungen,
  (select count(*)::int from pg_trigger where tgname = 'trg_schueler_pruefungen_mit') as schueler_mitnehmen,
  position('fenster_zahl_belegt' in pg_get_functiondef('public.pruefungstag_schutz'::regproc)) > 0 as fensterzahl;
