-- W45 Reparaturen am Fuhrpark (Fehlersuche „Autos“, W44). Projekt: oectrvkjunntzsggyhxv (Kompass). NIE im Akademie-Projekt ausführen.
-- Einmal ausführbar und wiederholbar. Braucht: 20261209_w44_01 und 20261210_w44_02 (live).
-- Rückweg: supabase/rueckweg/20261211_w45_02_rueckweg.sql
-- Keine neue Spalte, keine neue Tabelle, keine neue Regel: nur vier bestehende Auslöser-Funktionen werden ersetzt.
-- App und Büro laufen mit und ohne diese Datei (sie prüfen dasselbe vorher selbst, fuhrpark-kern.js).
--
-- 7a) termin_fahrzeug_verbinden: Ein alter App-Stand darf die Verbindung Termin → Auto (fahrzeug_id) nicht löschen oder
--     überschreiben. Neu: Kommt beim Ändern KEINE neue id mit (Spalte nicht geschickt oder als leer/null geschickt) und ist der Text
--     ein bloßes Echo – gleich wie vorher (Groß/Klein, Leerzeichen egal) oder passend zum schon verbundenen Auto –, bleibt die
--     Verbindung stehen. Nur ein leerer Text oder ein anderer Text, der nicht zum Auto passt, löst sie (wie bisher).
--     Büro: „kein Auto“ schickt Text UND id leer → löst weiter; eine andere id → gilt weiter (Regel a).
--     Grenze: Wurde das Auto umbenannt und schickt eine alte App danach den alten Namen als GEÄNDERTEN Text, ist das nicht vom
--     Wechsel auf ein anderes Auto zu unterscheiden; dann gilt wie bisher der Text.
-- 7c) fahrzeug_fristen_stempel: „wieder offen“ (erledigt_am → leer) wird abgewiesen, wenn danach zwei offene Fristen gleicher Art
--     am selben Auto stünden: eine schon geänderte Folge-Frist dieser Frist oder (außer Art „eigene“) eine andere offene Frist der
--     gleichen Art. Die unberührte Folge-Frist zählt nicht, sie wird wie bisher zurückgenommen (fahrzeug_fristen_folge).
-- 8)  fahrzeug_fristen_folge: Datum der Folge-Frist. Früh erledigt → ab dem Fälligkeitsdatum (kein Wandern nach vorn);
--     spät erledigt → ab dem Erledigt-Datum. HU (mit AU): immer ab dem Prüfdatum = Erledigt-Datum, wie gesetzlich.
--     Gleiche Regel in fuhrpark-kern.js (folgeBasis/folgeDatum).
-- 7d) fahrzeug_eintraege_stempel: Km-Stand plausibel. Verglichen wird mit dem letzten Km-Stand am oder vor dem Datum und dem ersten
--     danach (nicht gelöschte Einträge desselben Autos). Ein Fahrlehrer kann nicht eintragen: weniger als der letzte Stand, mehr als
--     ein späterer Stand, mehr als 5.000 km über dem letzten Stand. Büro (auch ohne Verwalten-Recht), Leitung und Super-Admin dürfen
--     das (Tacho getauscht, lange nichts eingetragen); die Oberfläche fragt sie vorher einmal nach. Geprüft beim Anlegen und wenn
--     Km oder Datum geändert werden. Server ohne Nutzer (Sicherung) wird nie geprüft.
begin;

-- ---------- 7a ----------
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
    -- W45 7a: Echo eines alten App-Stands (keine neue id, Text gleich oder passend zum verbundenen Auto) → Verbindung behalten
    if old.fahrzeug_id is not null
       and (new.fahrzeug_id is null or new.fahrzeug_id = old.fahrzeug_id)
       and public.fahrzeug_norm(new.fahrzeug) <> ''
       and exists (select 1 from public.fahrschule_fahrzeuge f where f.id = old.fahrzeug_id and f.fahrschule_id = new.fahrschule_id
                    and (public.fahrzeug_norm(new.fahrzeug) = public.fahrzeug_norm(old.fahrzeug)
                         or public.fahrzeug_norm(new.fahrzeug) = public.fahrzeug_norm(f.name))) then
      new.fahrzeug_id := old.fahrzeug_id;
      return new;
    end if;
    id_neu := new.fahrzeug_id is distinct from old.fahrzeug_id;
    text_neu := new.fahrzeug is distinct from old.fahrzeug;
    if not id_neu and not text_neu then return new; end if;
  end if;
  if id_neu then
    if new.fahrzeug_id is null then return new; end if; -- Verbindung bewusst gelöst (Text leer oder anders): der Text bleibt, wie er kommt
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

-- ---------- 7c (Rest unverändert wie 20261210_w44_02) ----------
create or replace function public.fahrzeug_fristen_stempel()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  fs uuid;
  alles boolean;
  ich uuid := auth.uid();
  k record;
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
  -- W45 7c: „wieder offen“ nicht, wenn danach zwei offene Fristen gleicher Art am Auto stünden
  if new.erledigt_am is null and old.erledigt_am is not null and new.geloescht_am is null then
    select n.titel, n.faellig_am into k
      from public.fahrzeug_fristen n
     where n.fahrzeug_id = new.fahrzeug_id and n.id <> new.id
       and n.geloescht_am is null and n.erledigt_am is null
       and (n.vorgaenger_id = new.id or (new.art <> 'eigene' and n.art = new.art))
       and not (n.vorgaenger_id = new.id and n.erstellt_von_name = 'von selbst (Folge-Frist)' and n.aktualisiert_am = n.erstellt_am)
     order by n.faellig_am
     limit 1;
    if found then
      raise exception 'Nicht wieder geöffnet: Es gibt schon die offene Frist „%“ (fällig am %). Bitte diese ändern.', k.titel, to_char(k.faellig_am, 'DD.MM.YYYY')
        using errcode = 'P0001';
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

-- ---------- 8 (Rest unverändert wie 20261210_w44_02) ----------
create or replace function public.fahrzeug_fristen_folge()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  wer text := public.fuhrpark_wer();
  basis date;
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
      -- W45 Punkt 8: Ab wann zählt der Abstand?
      --   früh erledigt → ab dem Fälligkeitsdatum (der Abstand wandert nicht nach vorn)
      --   spät erledigt → ab dem Erledigt-Datum
      --   HU (mit AU)   → immer ab dem Prüfdatum = Erledigt-Datum, wie gesetzlich
      basis := case when new.art = 'hu' then new.erledigt_am else greatest(new.erledigt_am, new.faellig_am) end;
      perform set_config('kompass.fuhrpark_folge', '1', true);
      insert into public.fahrzeug_fristen (fahrschule_id, fahrzeug_id, art, titel, faellig_am, intervall_monate, erinnern_tage, verantwortlich, vorgaenger_id, erstellt_von, erstellt_von_name)
      values (new.fahrschule_id, new.fahrzeug_id, new.art, new.titel, (basis + make_interval(months => new.intervall_monate))::date,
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

-- ---------- 7d (Rest unverändert wie 20261210_w44_02) ----------
create or replace function public.fahrzeug_eintraege_stempel()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  fs uuid;
  alles boolean;
  ich uuid := auth.uid();
  v record;
  w record;
begin
  select f.fahrschule_id into fs from public.fahrschule_fahrzeuge f where f.id = new.fahrzeug_id;
  if fs is null then raise exception 'Dieses Auto gibt es nicht.' using errcode = 'P0001'; end if;
  new.fahrschule_id := fs;
  new.text := nullif(btrim(coalesce(new.text, '')), '');
  if new.art = 'mangel' then new.mangel_status := coalesce(new.mangel_status, 'offen'); else new.mangel_status := null; end if;
  alles := ich is null or public.fuhrpark_darf_alles(fs);
  -- W45 7d: Km-Stand eines Fahrlehrers muss zum Verlauf passen (Büro, Leitung, Super-Admin dürfen abweichen)
  if ich is not null and new.km is not null and new.geloescht_am is null
     and (tg_op = 'INSERT' or new.km is distinct from old.km or new.datum is distinct from old.datum)
     and not (alles or public.fuhrpark_ist_buero(fs)) then
    select e.km, e.datum into v from public.fahrzeug_eintraege e
     where e.fahrzeug_id = new.fahrzeug_id and e.km is not null and e.geloescht_am is null and e.id is distinct from new.id and e.datum <= new.datum
     order by e.datum desc, e.erstellt_am desc limit 1;
    select e.km, e.datum into w from public.fahrzeug_eintraege e
     where e.fahrzeug_id = new.fahrzeug_id and e.km is not null and e.geloescht_am is null and e.id is distinct from new.id and e.datum > new.datum
     order by e.datum, e.erstellt_am limit 1;
    if v.km is not null and new.km < v.km then
      raise exception 'Das ist weniger als der letzte Stand (% km am %). Bitte Zahl und Datum prüfen. Ist ein älterer Stand falsch, bitte dem Büro Bescheid sagen.',
        replace(to_char(v.km, 'FM9,999,999'), ',', '.'), to_char(v.datum, 'DD.MM.YYYY') using errcode = 'P0001';
    end if;
    if w.km is not null and new.km > w.km then
      raise exception 'Das ist mehr als ein späterer Stand (% km am %). Bitte Zahl und Datum prüfen.',
        replace(to_char(w.km, 'FM9,999,999'), ',', '.'), to_char(w.datum, 'DD.MM.YYYY') using errcode = 'P0001';
    end if;
    if v.km is not null and new.km - v.km > 5000 then
      raise exception 'Das sind mehr als 5.000 km mehr als der letzte Stand (% km am %). So einen großen Sprung trägt das Büro oder die Leitung ein.',
        replace(to_char(v.km, 'FM9,999,999'), ',', '.'), to_char(v.datum, 'DD.MM.YYYY') using errcode = 'P0001';
    end if;
  end if;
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

-- Prüf-Abfrage: w45_7a 1, w45_7c 1, w45_8 1, w45_7d 1 (je Funktion: neuer Teil vorhanden)
select (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'termin_fahrzeug_verbinden' and prosrc like '%W45 7a%') as w45_7a,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'fahrzeug_fristen_stempel' and prosrc like '%W45 7c%') as w45_7c,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'fahrzeug_fristen_folge' and prosrc like '%W45 Punkt 8%') as w45_8,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'fahrzeug_eintraege_stempel' and prosrc like '%W45 7d%') as w45_7d;
