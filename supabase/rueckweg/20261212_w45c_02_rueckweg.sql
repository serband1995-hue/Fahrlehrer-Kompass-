-- Rückweg zu supabase/migrations/20261212_w45c_02_pruefungen.sql
-- Teil A: Ändern-Regel wie W21 (jeder Schüler der Fahrschule), Auslöser pt_schueler_fest weg.
-- Teil B: schueler_weitergeben wie K6 (nur Kalender-Termine gehen mit), Auslöser trg_schueler_pruefungen_mit weg.
-- Teil C: pruefungstag_schutz und pruefungstag_nachziehen wie W21.
-- Daten bleiben, wie sie sind (umgestellte Prüfungen bleiben beim neuen Fahrlehrer).
begin;

drop trigger if exists trg_pt_a_schueler_fest on public.pruefungstermine;
drop trigger if exists trg_schueler_pruefungen_mit on public.schueler;
drop function if exists public.schueler_pruefungen_mitnehmen();
drop function if exists public.pt_schueler_fest();
drop policy if exists "Pruefungstermine Fahrlehrer eigene aendern" on public.pruefungstermine;
create policy "Pruefungstermine Fahrlehrer eigene aendern" on public.pruefungstermine as permissive for update to authenticated
  using (fahrlehrer_id = auth.uid())
  with check (fahrlehrer_id = auth.uid() and fahrschule_id = my_fahrschule_id()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.rolle = 'fahrlehrer' and p.aktiv)
    and exists (select 1 from public.schueler s where s.id::text = schueler_id::text and s.fahrschule_id = my_fahrschule_id()));

create or replace function public.schueler_weitergeben(p_schueler text, p_an uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare fs uuid := k6_meine_fahrschule(); s public.schueler; ziel public.profiles; alt uuid; n integer := 0;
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
  end if;
  update public.schueler set fahrlehrer_id = p_an, aktualisiert_am = now() where id = s.id;
  insert into public.schueler_verschiebungen (schueler_id, von_fahrlehrer_id, zu_fahrlehrer_id, verschoben_von, fahrschule_id)
  values (s.id, alt, p_an, auth.uid(), fs);
  return jsonb_build_object('ok', true, 'termine', n, 'an_name', coalesce(nullif(btrim(ziel.name), ''), split_part(ziel.email, '@', 1)));
end;
$function$;
revoke all on function public.schueler_weitergeben(text, uuid) from public, anon;
grant execute on function public.schueler_weitergeben(text, uuid) to authenticated;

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
    update public.pruefungstermine set aktualisiert_am = now() where pruefungstag_id = new.id;
  elsif new.pruefer is distinct from old.pruefer then
    update public.pruefungstermine set aktualisiert_am = now() where pruefungstag_id = new.id and status = 'geplant';
  end if;
  return null;
end $function$;
revoke all on function public.pruefungstag_nachziehen() from public, anon;

commit;
