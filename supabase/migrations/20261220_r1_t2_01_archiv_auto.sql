-- R1/T2_01 (20.12.2026) · Schüler kommen nach bestandener (letzter) Praxisprüfung automatisch ins Archiv (schueler.inaktiv_seit).
-- Betreiber-Entscheidung: Archiv erst, wenn ALLE Pflichtklassen des Schülers bestanden sind.
--   * B + BE (klasse 'B+BE'): Prüfung B und Prüfung BE (pruefungstermine.klasse muss gesetzt sein, sonst nichts automatisch)
--   * CE mit Weg „C und CE zusammen“ (ausbildung.lkwWeg = 'C+CE' oder Vorbesitz ohne C; ganz ohne Vorbesitz: eine Klasse, wie KR.lkwWegAusVorbesitz): C und CE; C1E mit „C1 und C1E“: C1 und C1E
--   * B197: Prüfung bestanden UND b197_testfahrt_am gesetzt (Testfahrt-Frage beim Betreiber offen)
--   * alle anderen Klassen: eine bestandene Praxisprüfung (egal welche Klasse an der Prüfung steht)
-- Neue Spalte schueler.archiv_auto_pt (uuid) = Merker „automatisch archiviert wegen dieser Prüfung“. Ändert das Büro das Archiv
-- selbst (inaktiv_seit), wird der Merker geleert; dann holt eine spätere Statusänderung den Schüler nie zurück.
-- Geht die Prüfung wieder auf geplant/nicht bestanden/abgesagt oder wird gelöscht, und der Merker ist noch gesetzt, ist der Schüler
-- wieder aktiv, sobald nicht mehr alle Pflichtklassen bestanden sind. Künftige Termine werden NIE automatisch abgesagt.
-- Fehler im Auslöser blockieren nie das Ergebnis (Hinweis statt Fehler). Auch ein Fahrlehrer, der das Ergebnis über die App setzt
-- (kalender_pruefungen → pruefungstermine), löst es aus: Durchlass-Merker kompass.archiv_auto für schueler_buero_felder_schutz.
-- Keine Massen-Änderung des Altbestands (das macht das Büro mit „alle archivieren“). Rückweg: supabase/rueckweg/20261220_r1_t2_01_rueckweg.sql
begin;

alter table public.schueler add column if not exists archiv_auto_pt uuid;
comment on column public.schueler.archiv_auto_pt is 'R1/T2: Prüfung (pruefungstermine.id), wegen der der Schüler automatisch archiviert wurde. Leer = Büro hat selbst archiviert/zurückgeholt.';

-- ---------- 1. Schutz-Trigger mit Durchlass ----------
create or replace function public.schueler_buero_felder_schutz()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  darf boolean := auth.uid() is null
    or is_super_admin(auth.uid()) or is_fahrschule_admin(auth.uid()) or is_buero(auth.uid());
  heute date := (now() at time zone 'Europe/Berlin')::date;
  theorie_ok boolean := false;
  letzte record;
  f text; ausdr text; v jsonb; std jsonb := '{}'::jsonb; nn boolean;
begin
  if darf then return new; end if;
  -- R1/T2: Auto-Archiv nach bestandener Praxisprüfung (archiv_auto_pruefen) setzt inaktiv_seit und archiv_auto_pt auch für Fahrlehrer
  if coalesce(current_setting('kompass.archiv_auto', true), '') = '1' then return new; end if;
  if tg_op = 'INSERT' then
    new.reakt_status := 'pruefen'; new.reakt_bezahlt_bis := null; new.reakt_notiz := null;
    new.reakt_betrag := null; new.b197_testfahrt_am := null; new.inaktiv_seit := null; new.archiv_auto_pt := null; new.antrag_am := null;
    new.praxis_bestanden_am := null; new.theorie_frist_bis := null;
    if new.theorie_bestanden_am > heute then new.theorie_bestanden_am := null; end if;
    -- W45c: auch Ausbildungsart, Klasse, Vertragsdatum und Umschreiber-Angaben setzt beim Anlegen nur das Büro. Ein Fahrlehrer
    -- bekommt den Standardwert der Spalte (wie ohne Angabe). Spalten, die es nicht gibt, werden übersprungen.
    -- Ist eine Spalte NOT NULL und ihr Standard leer (oder fehlt), bleibt der gesendete Wert: sonst könnte kein Fahrlehrer
    -- mehr Schüler anlegen (die Zeile wäre ungültig). Dann schützt nur noch die Ändern-Sperre (siehe Vorab-Abfrage oben).
    foreach f in array array['ausbildungsart', 'klasse', 'vertrag_am', 'auslands_fs', 'wohnsitz_de_seit'] loop
      if to_jsonb(new) ? f then
        ausdr := null; nn := false;
        select pg_get_expr(ad.adbin, ad.adrelid), at.attnotnull into ausdr, nn
          from pg_attribute at left join pg_attrdef ad on ad.adrelid = at.attrelid and ad.adnum = at.attnum
         where at.attrelid = tg_relid and at.attname = f and not at.attisdropped;
        if ausdr is null then v := 'null'::jsonb; else execute 'select to_jsonb(' || ausdr || ')' into v; end if;
        if not (coalesce(nn, false) and (v is null or v = 'null'::jsonb)) then
          std := std || jsonb_build_object(f, v);
        end if;
      end if;
    end loop;
    new := jsonb_populate_record(new, std);
    return new;
  end if;
  -- Ausnahme: der eigene Fahrlehrer und „Theorie bestanden“
  if new.theorie_bestanden_am is distinct from old.theorie_bestanden_am
     and old.fahrlehrer_id = auth.uid() and new.fahrlehrer_id is not distinct from old.fahrlehrer_id then
    if new.theorie_bestanden_am is not null and new.theorie_bestanden_am > heute then
      raise exception 'Theorie bestanden: das Datum darf nicht in der Zukunft liegen.';
    end if;
    if old.theorie_bestanden_am is null then
      theorie_ok := new.theorie_bestanden_am is not null;
    else
      select a.geaendert_von, a.geaendert_am into letzte
        from public.aenderungsprotokoll a
       where a.tabelle = 'schueler' and a.datensatz_id = old.id::text and a.feld = 'theorie_bestanden_am'
       order by a.id desc limit 1; -- id: eindeutig in Schreib-Reihenfolge (geaendert_am ist der Beginn der Transaktion)
      -- coalesce: ohne Nutzer (Server, SQL-Editor) ist geaendert_von leer – das zählt nicht als „selbst gesetzt“
      theorie_ok := coalesce(found and letzte.geaendert_von = auth.uid()
                    and (letzte.geaendert_am at time zone 'Europe/Berlin')::date = heute, false);
    end if;
    if not theorie_ok then
      raise exception 'Das Datum „Theorie bestanden“ kann nur das Büro ändern.';
    end if;
  end if;
  if new.vertrag_am is distinct from old.vertrag_am
     or new.klasse is distinct from old.klasse
     or new.ausbildungsart is distinct from old.ausbildungsart
     or new.reakt_status is distinct from old.reakt_status
     or new.reakt_bezahlt_bis is distinct from old.reakt_bezahlt_bis
     or new.reakt_notiz is distinct from old.reakt_notiz
     or new.reakt_betrag is distinct from old.reakt_betrag
     or new.theorie_abgeschlossen_am is distinct from old.theorie_abgeschlossen_am
     or (new.theorie_bestanden_am is distinct from old.theorie_bestanden_am and not theorie_ok)
     or new.praxis_bestanden_am is distinct from old.praxis_bestanden_am
     or new.b197_testfahrt_am is distinct from old.b197_testfahrt_am
     or new.inaktiv_seit is distinct from old.inaktiv_seit
     or new.archiv_auto_pt is distinct from old.archiv_auto_pt
     or new.antrag_am is distinct from old.antrag_am
     or new.theorie_frist_bis is distinct from old.theorie_frist_bis then
    raise exception 'Fristen, Reaktivierung und Aktiv-Status darf nur das Büro ändern.';
  end if;
  return new;
end $function$;

revoke all on function public.schueler_buero_felder_schutz() from public, anon;

-- ---------- 2. Merker leeren, wenn das Büro das Archiv selbst ändert ----------
create or replace function public.schueler_archiv_merker_leeren()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if new.inaktiv_seit is distinct from old.inaktiv_seit and coalesce(current_setting('kompass.archiv_auto', true), '') <> '1' then
    new.archiv_auto_pt := null;
  end if;
  return new;
end $function$;
revoke all on function public.schueler_archiv_merker_leeren() from public, anon;
drop trigger if exists trg_schueler_archiv_merker_leeren on public.schueler;
create trigger trg_schueler_archiv_merker_leeren before update on public.schueler
  for each row execute function public.schueler_archiv_merker_leeren();

-- ---------- 3. Kern: Stand der Pflichtklassen prüfen und archivieren / zurückholen ----------
drop function if exists public.archiv_auto_pruefen(text);
create or replace function public.archiv_auto_pruefen(p_schueler text, p_ausloeser uuid default null)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
declare
  s record; kl text; weg text; vb jsonb; pfl text[]; k text;
  fertig boolean := true; maxd date; pid uuid; r record;
begin
  if p_schueler is null then return; end if;
  select x.id, x.klasse::text as klasse, x.inaktiv_seit, x.archiv_auto_pt, x.b197_testfahrt_am,
         x.ausbildung->>'form' as form, x.ausbildung->>'lkwWeg' as lkwweg, coalesce(to_jsonb(x.vorbesitz), '[]'::jsonb) as vorbesitz
    into s from public.schueler x where x.id::text = p_schueler;
  if not found then return; end if;
  kl := coalesce(nullif(btrim(s.klasse), ''), case s.form when 'Automatik' then 'B78' else s.form end);
  vb := case when jsonb_typeof(s.vorbesitz) = 'array' then s.vorbesitz else '[]'::jsonb end;
  weg := coalesce(s.lkwweg, '');
  if kl = 'B+BE' then pfl := array['B', 'BE'];
  elsif kl = 'CE' then
    if weg not in ('C', 'C+CE') then weg := case when vb ? 'C' then 'C' when jsonb_array_length(vb) > 0 then 'C+CE' else 'C' end; end if;
    pfl := case when weg = 'C+CE' then array['C', 'CE'] else array['CE'] end;
  elsif kl = 'C1E' then
    if weg not in ('C1', 'C1+C1E') then weg := case when vb ? 'C1' or vb ? 'C' or vb ? 'CE' then 'C1' when jsonb_array_length(vb) > 0 then 'C1+C1E' else 'C1' end; end if;
    pfl := case when weg = 'C1+C1E' then array['C1', 'C1E'] else array['C1E'] end;
  else pfl := array[coalesce(kl, '')];
  end if;
  -- Bestandene Praxisprüfungen sammeln (abgesagte/geplante zählen nie)
  if array_length(pfl, 1) = 1 then
    select p.id, p.datum into r from public.pruefungstermine p
     where p.schueler_id::text = p_schueler and coalesce(p.art, 'praxis') = 'praxis' and p.status = 'bestanden'
     order by p.datum desc, p.aktualisiert_am desc, p.id limit 1;
    fertig := found; maxd := r.datum; pid := r.id;
  else
    foreach k in array pfl loop
      select p.id, p.datum into r from public.pruefungstermine p
       where p.schueler_id::text = p_schueler and coalesce(p.art, 'praxis') = 'praxis' and p.status = 'bestanden'
         and (p.klasse = k or p.klasse = 'B+BE' and k in ('B', 'BE'))
       order by p.datum desc, p.aktualisiert_am desc, p.id limit 1;
      if not found then fertig := false; exit; end if;
      if maxd is null or r.datum >= maxd then maxd := r.datum; pid := r.id; end if;
    end loop;
  end if;
  if fertig and kl = 'B197' and s.b197_testfahrt_am is null then fertig := false; end if;
  maxd := least(maxd, (now() at time zone 'Europe/Berlin')::date); -- nie ein Archiv-Datum in der Zukunft
  -- Wird genau die Prüfung zurückgenommen, auf die der Merker zeigt, ist der Schüler wieder aktiv (auch mit einer älteren bestandenen Prüfung)
  if fertig and p_ausloeser is not null and s.archiv_auto_pt = p_ausloeser
     and not exists (select 1 from public.pruefungstermine q where q.id = p_ausloeser and q.schueler_id::text = p_schueler and q.status = 'bestanden' and coalesce(q.art, 'praxis') = 'praxis') then
    fertig := false;
  end if;
  perform set_config('kompass.archiv_auto', '1', true);
  begin
    if fertig then
      if s.inaktiv_seit is null then
        update public.schueler set inaktiv_seit = maxd, archiv_auto_pt = pid where id::text = p_schueler;
      elsif s.archiv_auto_pt is not null and (s.archiv_auto_pt is distinct from pid or s.inaktiv_seit is distinct from maxd) then
        update public.schueler set inaktiv_seit = maxd, archiv_auto_pt = pid where id::text = p_schueler;
      end if;
    elsif s.archiv_auto_pt is not null and s.inaktiv_seit is not null then
      update public.schueler set inaktiv_seit = null, archiv_auto_pt = null where id::text = p_schueler;
    end if;
  exception when others then
    perform set_config('kompass.archiv_auto', '', true);
    raise;
  end;
  perform set_config('kompass.archiv_auto', '', true);
end $function$;
revoke all on function public.archiv_auto_pruefen(text, uuid) from public, anon, authenticated;

-- ---------- 4. Auslöser auf pruefungstermine (Fehler blockieren nie das Ergebnis) ----------
create or replace function public.pt_archiv_auto()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  begin
    if tg_op = 'DELETE' then
      if old.status = 'bestanden' then perform public.archiv_auto_pruefen(old.schueler_id::text, old.id); end if;
      return null;
    end if;
    if tg_op = 'INSERT' then
      if new.status = 'bestanden' then perform public.archiv_auto_pruefen(new.schueler_id::text); end if;
      return null;
    end if;
    -- nur bei echter Änderung (das Büro-Formular sendet schueler_id, art, klasse, datum immer mit)
    if new.status is not distinct from old.status and new.art is not distinct from old.art and new.klasse is not distinct from old.klasse
       and new.datum is not distinct from old.datum and new.schueler_id::text is not distinct from old.schueler_id::text then
      return null;
    end if;
    if new.status = 'bestanden' or old.status = 'bestanden' then
      perform public.archiv_auto_pruefen(new.schueler_id::text, case when old.status = 'bestanden' then old.id end);
      if old.schueler_id::text is distinct from new.schueler_id::text then perform public.archiv_auto_pruefen(old.schueler_id::text, old.id); end if;
    end if;
  exception when others then
    raise warning 'Auto-Archiv übersprungen: %', sqlerrm;
  end;
  return null;
end $function$;
revoke all on function public.pt_archiv_auto() from public, anon, authenticated;
drop trigger if exists trg_pt_archiv_auto on public.pruefungstermine;
create trigger trg_pt_archiv_auto after insert or update of status, art, klasse, datum, schueler_id on public.pruefungstermine
  for each row execute function public.pt_archiv_auto();
drop trigger if exists trg_pt_archiv_auto_del on public.pruefungstermine;
create trigger trg_pt_archiv_auto_del after delete on public.pruefungstermine
  for each row execute function public.pt_archiv_auto();

-- B197: Testfahrt später eingetragen → jetzt vollständig
create or replace function public.schueler_archiv_auto_testfahrt()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  begin
    if new.b197_testfahrt_am is distinct from old.b197_testfahrt_am then perform public.archiv_auto_pruefen(new.id::text); end if;
  exception when others then
    raise warning 'Auto-Archiv (Testfahrt) übersprungen: %', sqlerrm;
  end;
  return null;
end $function$;
revoke all on function public.schueler_archiv_auto_testfahrt() from public, anon, authenticated;
drop trigger if exists trg_schueler_archiv_auto_testfahrt on public.schueler;
create trigger trg_schueler_archiv_auto_testfahrt after update of b197_testfahrt_am on public.schueler
  for each row execute function public.schueler_archiv_auto_testfahrt();

commit;

-- Prüf-Abfrage: alle true
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'schueler' and column_name = 'archiv_auto_pt') as merker_spalte,
  exists (select 1 from pg_trigger where tgname = 'trg_pt_archiv_auto' and not tgisinternal) as ausloeser_pt,
  position('kompass.archiv_auto' in pg_get_functiondef('public.schueler_buero_felder_schutz'::regproc)) > 0 as durchlass;
