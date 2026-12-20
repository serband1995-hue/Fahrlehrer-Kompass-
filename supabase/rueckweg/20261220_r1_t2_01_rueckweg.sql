-- Rückweg zu supabase/migrations/20261220_r1_t2_01_archiv_auto.sql
-- Entfernt Auslöser, Funktionen und die Merker-Spalte; schueler_buero_felder_schutz wieder wie in 20261212_w45c_03 (ohne Durchlass).
-- Bereits automatisch archivierte Schüler bleiben archiviert (inaktiv_seit bleibt); das Büro holt sie bei Bedarf selbst zurück.
begin;
drop trigger if exists trg_pt_archiv_auto on public.pruefungstermine;
drop trigger if exists trg_pt_archiv_auto_del on public.pruefungstermine;
drop trigger if exists trg_schueler_archiv_auto_testfahrt on public.schueler;
drop trigger if exists trg_schueler_archiv_merker_leeren on public.schueler;
drop function if exists public.pt_archiv_auto();
drop function if exists public.schueler_archiv_auto_testfahrt();
drop function if exists public.schueler_archiv_merker_leeren();
drop function if exists public.archiv_auto_pruefen(text, uuid);
drop function if exists public.archiv_auto_pruefen(text);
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
  if tg_op = 'INSERT' then
    new.reakt_status := 'pruefen'; new.reakt_bezahlt_bis := null; new.reakt_notiz := null;
    new.reakt_betrag := null; new.b197_testfahrt_am := null; new.inaktiv_seit := null; new.antrag_am := null;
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
     or new.antrag_am is distinct from old.antrag_am
     or new.theorie_frist_bis is distinct from old.theorie_frist_bis then
    raise exception 'Fristen, Reaktivierung und Aktiv-Status darf nur das Büro ändern.';
  end if;
  return new;
end $function$;

revoke all on function public.schueler_buero_felder_schutz() from public, anon;
alter table public.schueler drop column if exists archiv_auto_pt;
commit;
