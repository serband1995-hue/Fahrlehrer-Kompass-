-- W45c_01 (07.12.2026) · Strecken: Anfang und Ende immer mindestens 150 m kürzen (Fund 22 der Fehlersuche W45).
--
-- Vorher: „Anfang/Ende kürzen“ stand auf 0 m. Die erste Stelle der Aufnahme ist meist die Abholadresse des Schülers; sie wurde
-- für alle Fahrlehrer der Fahrschule gespeichert und war der Startpunkt des Google-Maps-Links.
-- Jetzt:
--   App (strecken.js, strecken-kern.js): Standard und Mindestwert je 150 m; sie sendet beim Anlegen gekuerzt_anfang_m /
--   gekuerzt_ende_m (wie viel sie schon gekürzt hat).
--   Server (fs_strecken_schutz, BEFORE INSERT): kürzt nach, was zu 150 m fehlt (alte App-Fassungen ohne die Spalten: volle
--   150 m an jedem Ende). Markierungen im weggekürzten Stück fallen weg, die Meter der übrigen zählen ab dem neuen Start,
--   laenge_m wird neu gerechnet. Bleiben weniger als 50 m übrig: Fehler „Strecke zu kurz“.
--   Beim Ändern (UPDATE) bleibt die Linie, wie sie ist (punkte, laenge_m, gekuerzt_*): die App ändert nur Name, Zwecke, Schilder.
--   Abstand wie in der App (Haversine, Erdradius 6 371 008,8 m).
-- Bestand: schon gespeicherte Strecken werden NICHT angefasst (gekuerzt_* bleibt leer = vor W45c). Wer sie kürzen will,
-- macht das bewusst getrennt (siehe Bericht W45c); diese Migration löscht keine Daten.
-- App ohne diese Migration: läuft; sie kürzt selbst je 150 m und speichert ohne die neuen Spalten (zweiter Versuch).
-- Zweimal einspielbar (if not exists / create or replace). Rückweg: supabase/rueckweg/20261212_w45c_01_rueckweg.sql
begin;

alter table public.fs_strecken add column if not exists gekuerzt_anfang_m smallint check (gekuerzt_anfang_m between 0 and 20000);
alter table public.fs_strecken add column if not exists gekuerzt_ende_m smallint check (gekuerzt_ende_m between 0 and 20000);

-- Linie kürzen: von_m Meter vorn, bis_m Meter hinten. Antwort {punkte, markierungen, laenge_m}. Rein rechnend (kein Tabellenzugriff).
create or replace function public.fs_strecken_kuerzen(p_punkte jsonb, p_mk jsonb, p_von numeric, p_bis numeric)
 returns jsonb language plpgsql immutable set search_path to 'public'
as $function$
declare
  n int := jsonb_array_length(p_punkte);
  la double precision[]; lo_ double precision[]; c double precision[];
  i int; ges double precision; lo double precision; hi double precision;
  aus jsonb := '[]'::jsonb; mk jsonb := '[]'::jsonb; m jsonb; pos double precision; best double precision; d double precision;
  laenge double precision := 0; vor jsonb := null; k int;
  rad constant double precision := pi() / 180; erde constant double precision := 6371008.8;
begin
  if n < 2 then raise exception 'Die Strecke ist zu kurz (zu wenige GPS-Punkte).'; end if;
  la := array(select (e->>0)::double precision from jsonb_array_elements(p_punkte) with ordinality as t(e, o) order by o);
  lo_ := array(select (e->>1)::double precision from jsonb_array_elements(p_punkte) with ordinality as t(e, o) order by o);
  c := array[0::double precision];
  for i in 2..n loop
    c := c || (c[i - 1] + 2 * erde * asin(least(1, sqrt(sin((la[i] - la[i - 1]) * rad / 2) ^ 2
                 + cos(la[i - 1] * rad) * cos(la[i] * rad) * sin((lo_[i] - lo_[i - 1]) * rad / 2) ^ 2))));
  end loop;
  ges := c[n];
  lo := least(greatest(coalesce(p_von, 0), 0), ges);
  hi := greatest(lo, ges - greatest(coalesce(p_bis, 0), 0));
  if hi - lo < 50 then
    raise exception 'Die Strecke ist zu kurz: Anfang und Ende werden zum Schutz der Abholadresse je 150 m gekürzt.';
  end if;
  k := 0;
  for i in 1..n loop
    if c[i] >= lo and c[i] <= hi then
      aus := aus || jsonb_build_array(p_punkte->(i - 1));
      if vor is not null then
        laenge := laenge + 2 * erde * asin(least(1, sqrt(sin(((p_punkte->(i - 1)->>0)::double precision - (vor->>0)::double precision) * rad / 2) ^ 2
                  + cos((vor->>0)::double precision * rad) * cos((p_punkte->(i - 1)->>0)::double precision * rad)
                  * sin(((p_punkte->(i - 1)->>1)::double precision - (vor->>1)::double precision) * rad / 2) ^ 2)));
      end if;
      vor := p_punkte->(i - 1); k := k + 1;
    end if;
  end loop;
  if k < 2 then
    raise exception 'Die Strecke ist zu kurz: Anfang und Ende werden zum Schutz der Abholadresse je 150 m gekürzt.';
  end if;
  for m in select * from jsonb_array_elements(coalesce(p_mk, '[]'::jsonb)) loop
    if jsonb_typeof(m->'m') = 'number' then
      pos := (m->>'m')::double precision;
    else
      -- ohne Meterangabe: nächster Linienpunkt
      best := null; pos := 0;
      for i in 1..n loop
        d := (la[i] - (m->>'lat')::double precision) ^ 2 + ((lo_[i] - (m->>'lon')::double precision) * cos(la[i] * rad)) ^ 2;
        if best is null or d < best then best := d; pos := c[i]; end if;
      end loop;
    end if;
    if pos >= lo - 1 and pos <= hi + 1 then
      mk := mk || jsonb_build_array(m || jsonb_build_object('m', greatest(0, round(pos - lo))::integer));
    end if;
  end loop;
  return jsonb_build_object('punkte', aus, 'markierungen', mk, 'laenge_m', round(laenge)::integer);
end;
$function$;
revoke all on function public.fs_strecken_kuerzen(jsonb, jsonb, numeric, numeric) from public, anon;
grant execute on function public.fs_strecken_kuerzen(jsonb, jsonb, numeric, numeric) to authenticated;

-- Schutz-Trigger: Text wie W35 (20261207_w35_01_strecken.sql), neu sind nur die W45c-Zeilen
create or replace function public.fs_strecken_schutz()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare m jsonb; z jsonb; fa integer; fe integer; r jsonb;
begin
  for z in select * from jsonb_array_elements(new.zwecke) loop
    if jsonb_typeof(z) <> 'string' or length(z #>> '{}') not between 1 and 40 then raise exception 'Zwecke: nur kurze Texte.'; end if;
  end loop;
  for m in select * from jsonb_array_elements(new.markierungen) loop
    if jsonb_typeof(m) <> 'object' or coalesce(jsonb_typeof(m->'lat'), '') <> 'number' or coalesce(jsonb_typeof(m->'lon'), '') <> 'number'
       or abs((m->>'lat')::numeric) > 90 or abs((m->>'lon')::numeric) > 180
       or (m ? 'm' and coalesce(jsonb_typeof(m->'m'), '') <> 'number')
       or coalesce(m->>'typ', '') !~ '^[a-z0-9_]{1,40}$' then
      raise exception 'Markierung ungültig.';
    end if;
    if length(coalesce(m->>'notiz', '')) > 140 then raise exception 'Notiz zu lang (höchstens 140 Zeichen).'; end if;
    if m ? 'bis' and (m->>'bis') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Datum der Markierung ungültig.'; end if;
    -- Nur bekannte Felder (keine Uhrzeiten, keine Schüler o. ä. in den Markierungen)
    if exists (select 1 from jsonb_object_keys(m) k where k not in ('typ', 'lat', 'lon', 'm', 'notiz', 'bis')) then
      raise exception 'Markierung mit unbekanntem Feld.';
    end if;
  end loop;
  if exists (select 1 from jsonb_array_elements(new.punkte) p
              where jsonb_typeof(p) <> 'array' or jsonb_array_length(p) <> 2
                 or jsonb_typeof(p->0) <> 'number' or jsonb_typeof(p->1) <> 'number'
                 or abs((p->>0)::numeric) > 90 or abs((p->>1)::numeric) > 180) then
    raise exception 'GPS-Punkte ungültig.';
  end if;
  new.name := btrim(new.name);
  if tg_op = 'INSERT' then
    -- W45c: Anfang und Ende mindestens 150 m kürzen (Abholadresse). Die App kürzt selbst und sagt in gekuerzt_*_m, wie viel;
    -- hier wird nur nachgekürzt, was fehlt (alte App-Fassungen ohne die Spalten: volle 150 m).
    fa := greatest(0, 150 - coalesce(new.gekuerzt_anfang_m, 0));
    fe := greatest(0, 150 - coalesce(new.gekuerzt_ende_m, 0));
    if fa > 0 or fe > 0 then
      r := public.fs_strecken_kuerzen(new.punkte, new.markierungen, fa, fe);
      new.punkte := r->'punkte'; new.markierungen := r->'markierungen'; new.laenge_m := (r->>'laenge_m')::integer;
    end if;
    new.gekuerzt_anfang_m := greatest(coalesce(new.gekuerzt_anfang_m, 0), 150);
    new.gekuerzt_ende_m := greatest(coalesce(new.gekuerzt_ende_m, 0), 150);
    if auth.uid() is not null then new.verfasser_id := auth.uid(); end if;
    select nullif(split_part(btrim(coalesce(p.name, '')), ' ', 1), '') into new.verfasser_vorname
      from public.profiles p where p.id = new.verfasser_id;
    new.erstellt_am := current_date; new.geaendert_am := current_date;
    return new;
  end if;
  if new.fahrschule_id is distinct from old.fahrschule_id or new.verfasser_id is distinct from old.verfasser_id
     or new.erstellt_am is distinct from old.erstellt_am then
    raise exception 'Fahrschule, Verfasser und Datum einer Strecke bleiben unverändert.';
  end if;
  new.verfasser_vorname := old.verfasser_vorname;
  -- W45c: die Linie einer gespeicherten Strecke bleibt (die App ändert beim Bearbeiten nur Name, Zwecke, Schilder).
  -- So kann niemand nachträglich den ungekürzten Anfang hochladen.
  new.punkte := old.punkte; new.laenge_m := old.laenge_m;
  new.gekuerzt_anfang_m := old.gekuerzt_anfang_m; new.gekuerzt_ende_m := old.gekuerzt_ende_m;
  new.geaendert_am := current_date;
  return new;
end;
$function$;
drop trigger if exists trg_fs_strecken_schutz on public.fs_strecken;
create trigger trg_fs_strecken_schutz before insert or update on public.fs_strecken
  for each row execute function public.fs_strecken_schutz();
revoke execute on function public.fs_strecken_schutz() from public, anon;

commit;

-- Prüf-Abfrage (Ergebnis nach dem Einspielen ansehen): 2 Spalten, Funktion da, Trigger mit Kürzen
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'fs_strecken'
     and column_name in ('gekuerzt_anfang_m', 'gekuerzt_ende_m')) as spalten,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'fs_strecken_kuerzen') as funktion,
  position('fs_strecken_kuerzen' in pg_get_functiondef('public.fs_strecken_schutz'::regproc)) > 0 as trigger_kuerzt;
