-- Rückweg zu 20261211_w45_02_fuhrpark.sql: die vier Auslöser-Funktionen wieder wie in 20261209_w44_01 und 20261210_w44_02.
-- Es geht nichts verloren (keine Spalte, keine Daten). Danach gilt wieder: ein mitgeschicktes leeres fahrzeug_id löst die
-- Verbindung, „wieder offen“ wird nicht geprüft, Folge-Fristen zählen ab dem Erledigt-Datum, Km-Stände prüft nur die Oberfläche.
-- App und Büro ab v(W45) laufen auch danach (sie prüfen Km-Stand und „wieder offen“ selbst).
begin;

create or replace function public.termin_fahrzeug_verbinden()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  id_neu boolean;
  text_neu boolean;
  f_name text;
  f_fs uuid;
begin
  if tg_op = 'INSERT' then
    id_neu := new.fahrzeug_id is not null;
    text_neu := true;
  else
    id_neu := new.fahrzeug_id is distinct from old.fahrzeug_id;
    text_neu := new.fahrzeug is distinct from old.fahrzeug;
    if not id_neu and not text_neu then return new; end if;
  end if;
  if id_neu then
    if new.fahrzeug_id is null then return new; end if; -- Verbindung bewusst gelöst: der Text bleibt, wie er kommt
    select f.name, f.fahrschule_id into f_name, f_fs from public.fahrschule_fahrzeuge f where f.id = new.fahrzeug_id;
    if not found or f_fs is distinct from new.fahrschule_id then
      raise exception 'Dieses Auto gehört nicht zu dieser Fahrschule.' using errcode = 'P0001';
    end if;
    if nullif(btrim(new.fahrzeug), '') is null then new.fahrzeug := f_name; end if;
    return new;
  end if;
  -- Nur der Text ist neu. Passt er zum schon verbundenen Auto (z. B. Auto umbenannt, Text wird nachgezogen), bleibt die Verbindung –
  -- auch wenn ein zweites Auto genauso heißt.
  if new.fahrzeug_id is not null and exists (select 1 from public.fahrschule_fahrzeuge f
       where f.id = new.fahrzeug_id and f.fahrschule_id = new.fahrschule_id and public.fahrzeug_norm(f.name) = public.fahrzeug_norm(new.fahrzeug)) then
    return new;
  end if;
  new.fahrzeug_id := public.fahrzeug_id_aus_text(new.fahrschule_id, new.fahrzeug);
  return new;
end $function$;
revoke all on function public.termin_fahrzeug_verbinden() from public, anon, authenticated;

create or replace function public.fahrzeug_fristen_stempel()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  fs uuid;
  alles boolean;
  ich uuid := auth.uid();
begin
  select f.fahrschule_id into fs from public.fahrschule_fahrzeuge f where f.id = new.fahrzeug_id;
  if fs is null then raise exception 'Dieses Auto gibt es nicht.' using errcode = 'P0001'; end if;
  new.fahrschule_id := fs;
  new.titel := btrim(new.titel);
  new.notiz := nullif(btrim(coalesce(new.notiz, '')), '');
  new.erinnern_tage := coalesce((select array_agg(distinct t order by t desc) from unnest(new.erinnern_tage) t where t between 0 and 365), '{}');
  -- ohne Nutzer (Server, Sicherung) und bei der Folge-Frist (fahrzeug_fristen_folge setzt den Merker nur für seine eigenen Schritte)
  if coalesce(current_setting('kompass.fuhrpark_folge', true), '') = '1' then ich := null; end if;
  -- Zuständige Person nur prüfen, wenn sie neu gesetzt wird: Ist sie später nicht mehr in der Fahrschule, bleibt die Frist
  -- trotzdem erledigbar und löschbar (sonst hinge sie für immer fest)
  if ich is not null and new.verantwortlich is not null and (tg_op = 'INSERT' or new.verantwortlich is distinct from old.verantwortlich)
     and not exists (select 1 from public.profiles p where p.id = new.verantwortlich and p.fahrschule_id = fs) then
    raise exception 'Diese Person gehört nicht zur Fahrschule.' using errcode = 'P0001';
  end if;
  alles := ich is null or public.fuhrpark_darf_alles(fs);
  if tg_op = 'INSERT' then
    if ich is not null then
      new.erstellt_von := ich; new.erstellt_von_name := public.fuhrpark_wer();
      new.erstellt_am := now(); new.geloescht_am := null; new.geloescht_von := null;
      new.vorgaenger_id := null; -- die Verbindung zur Vorgänger-Frist setzt nur der Server (Folge-Frist)
    end if;
    new.aktualisiert_am := new.erstellt_am;
    if new.erledigt_am is not null and ich is not null then new.erledigt_von := ich; new.erledigt_von_name := public.fuhrpark_wer(); end if;
    return new;
  end if;
  -- UPDATE: was nie wechselt
  new.fahrzeug_id := old.fahrzeug_id; new.fahrschule_id := old.fahrschule_id;
  new.erstellt_am := old.erstellt_am; new.erstellt_von := old.erstellt_von; new.erstellt_von_name := old.erstellt_von_name;
  new.vorgaenger_id := old.vorgaenger_id;
  if not alles and old.erstellt_von is distinct from ich then
    -- fremde Frist: nur erledigen / wieder öffnen
    if (new.art, new.titel, new.faellig_am, new.intervall_monate, new.erinnern_tage, new.verantwortlich, new.notiz, new.geloescht_am)
       is distinct from (old.art, old.titel, old.faellig_am, old.intervall_monate, old.erinnern_tage, old.verantwortlich, old.notiz, old.geloescht_am) then
      raise exception 'Diese Frist hat jemand anderes angelegt. Du kannst sie erledigen, aber nicht ändern oder löschen.' using errcode = 'P0001';
    end if;
  end if;
  if new.erledigt_am is distinct from old.erledigt_am then
    if new.erledigt_am is null then new.erledigt_von := null; new.erledigt_von_name := null;
    elsif ich is not null then new.erledigt_von := ich; new.erledigt_von_name := public.fuhrpark_wer(); end if;
  else
    new.erledigt_von := old.erledigt_von; new.erledigt_von_name := old.erledigt_von_name;
  end if;
  if new.geloescht_am is distinct from old.geloescht_am then
    if new.geloescht_am is null then new.geloescht_von := null;
    else new.geloescht_am := now(); new.geloescht_von := ich; end if;
  else
    new.geloescht_von := old.geloescht_von;
  end if;
  new.aktualisiert_am := now();
  return new;
end $function$;

create or replace function public.fahrzeug_fristen_folge()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare wer text := public.fuhrpark_wer();
begin
  if coalesce(current_setting('kompass.fuhrpark_folge', true), '') = '1' then return null; end if; -- eigener Folge-Schritt
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
      values (new.fahrschule_id, 'fahrzeug_fristen', new.id::text, 'angelegt', null, new.titel || ' · fällig ' || to_char(new.faellig_am, 'DD.MM.YYYY'), auth.uid(), wer, null);
    end if;
    return null;
  end if;
  if new.erledigt_am is not null and old.erledigt_am is null then
    if new.intervall_monate is not null and new.geloescht_am is null
       -- gibt es schon eine Folge-Frist (auch im Papierkorb), entsteht keine zweite: sonst wären nach „Zurückholen“ zwei offen
       and not exists (select 1 from public.fahrzeug_fristen n where n.vorgaenger_id = new.id) then
      perform set_config('kompass.fuhrpark_folge', '1', true);
      insert into public.fahrzeug_fristen (fahrschule_id, fahrzeug_id, art, titel, faellig_am, intervall_monate, erinnern_tage, verantwortlich, vorgaenger_id, erstellt_von, erstellt_von_name)
      values (new.fahrschule_id, new.fahrzeug_id, new.art, new.titel, (new.erledigt_am + make_interval(months => new.intervall_monate))::date,
              new.intervall_monate, new.erinnern_tage, new.verantwortlich, new.id, new.erstellt_von, 'von selbst (Folge-Frist)');
      perform set_config('kompass.fuhrpark_folge', '', true);
    end if;
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    values (new.fahrschule_id, 'fahrzeug_fristen', new.id::text, 'erledigt', null, new.titel || ' · ' || to_char(new.erledigt_am, 'DD.MM.YYYY'), auth.uid(), wer, null);
  elsif new.erledigt_am is null and old.erledigt_am is not null then
    -- Folge-Frist zurücknehmen, solange niemand sie angefasst hat
    -- (ganz entfernen, nicht in den Papierkorb: sie war nie eine eigene Eingabe)
    delete from public.fahrzeug_fristen n
     where n.vorgaenger_id = new.id and n.geloescht_am is null and n.erledigt_am is null and n.aktualisiert_am = n.erstellt_am and n.erstellt_von_name = 'von selbst (Folge-Frist)';
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    values (new.fahrschule_id, 'fahrzeug_fristen', new.id::text, 'erledigt', to_char(old.erledigt_am, 'DD.MM.YYYY'), 'wieder offen', auth.uid(), wer, null);
  end if;
  if (new.geloescht_am is null) is distinct from (old.geloescht_am is null) and auth.uid() is not null then
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    values (new.fahrschule_id, 'fahrzeug_fristen', new.id::text, 'geloescht', (old.geloescht_am is not null)::text, (new.geloescht_am is not null)::text, auth.uid(), wer, new.titel);
  end if;
  if new.faellig_am is distinct from old.faellig_am then
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    values (new.fahrschule_id, 'fahrzeug_fristen', new.id::text, 'faellig_am', old.faellig_am::text, new.faellig_am::text, auth.uid(), wer, new.titel);
  end if;
  return null;
end $function$;

create or replace function public.fahrzeug_eintraege_stempel()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  fs uuid;
  alles boolean;
  ich uuid := auth.uid();
begin
  select f.fahrschule_id into fs from public.fahrschule_fahrzeuge f where f.id = new.fahrzeug_id;
  if fs is null then raise exception 'Dieses Auto gibt es nicht.' using errcode = 'P0001'; end if;
  new.fahrschule_id := fs;
  new.text := nullif(btrim(coalesce(new.text, '')), '');
  if new.art = 'mangel' then new.mangel_status := coalesce(new.mangel_status, 'offen'); else new.mangel_status := null; end if;
  alles := ich is null or public.fuhrpark_darf_alles(fs);
  if tg_op = 'INSERT' then
    if ich is not null then
      new.verfasser := ich; new.verfasser_name := public.fuhrpark_wer();
      new.erstellt_am := now(); new.geloescht_am := null; new.geloescht_von := null;
    end if;
    new.aktualisiert_am := new.erstellt_am;
    return new;
  end if;
  new.fahrzeug_id := old.fahrzeug_id; new.fahrschule_id := old.fahrschule_id;
  new.erstellt_am := old.erstellt_am; new.verfasser := old.verfasser; new.verfasser_name := old.verfasser_name;
  if not alles and old.verfasser is distinct from ich then
    -- fremder Eintrag: nur der Stand eines Mangels
    if (new.art, new.datum, new.km, new.text, new.kosten, new.geloescht_am) is distinct from (old.art, old.datum, old.km, old.text, old.kosten, old.geloescht_am) then
      raise exception 'Diesen Eintrag hat jemand anderes geschrieben. Du kannst ihn nicht ändern oder löschen.' using errcode = 'P0001';
    end if;
  end if;
  if new.geloescht_am is distinct from old.geloescht_am then
    if new.geloescht_am is null then new.geloescht_von := null;
    else new.geloescht_am := now(); new.geloescht_von := ich; end if;
  else
    new.geloescht_von := old.geloescht_von;
  end if;
  new.aktualisiert_am := now();
  return new;
end $function$;

revoke all on function public.fahrzeug_fristen_stempel(), public.fahrzeug_fristen_folge(), public.fahrzeug_eintraege_stempel() from public, anon, authenticated;

commit;

-- Prüf-Abfrage: w45_7a 0, w45_7c 0, w45_8 0, w45_7d 0
select (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'termin_fahrzeug_verbinden' and prosrc like '%W45 7a%') as w45_7a,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'fahrzeug_fristen_stempel' and prosrc like '%W45 7c%') as w45_7c,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'fahrzeug_fristen_folge' and prosrc like '%W45 Punkt 8%') as w45_8,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'fahrzeug_eintraege_stempel' and prosrc like '%W45 7d%') as w45_7d;
