-- R4 D (23.12.2026) · Sicherung: alles, was gesichert wird, lässt sich auch zurückholen. Ergänzt W24 (20261204_w24_01).
-- Projekt: oectrvkjunntzsggyhxv (Kompass). NIE im Akademie-Projekt ausführen. Wiederholbar einspielbar.
-- Rückweg: supabase/rueckweg/20261223_r4_d_01_rueckweg.sql   Tests: scripts/sicherung-voll-sql-test.mjs, scripts/w24-sql-test.mjs
--
-- WAS WAR (live nur lesend geprüft, 23.12.):
-- 1. „Alles auf diesen Stand setzen“ wurde abgelehnt (folge_loeschung), sobald ein Schüler seit der Sicherung neu war: Die Ausweise und
--    Check-ins vom Theorie-QR (R3 T5) hängen am Schüler, stehen aber bewusst nicht in der Sicherung.
-- 2. Rechnungen, Online-Anmeldungen samt Vertrag, Anmelde-Link, Strecken und der Kundennummern-Zähler wurden gesichert, aber nie
--    zurückgeschrieben („entdeckt“), weil sie nicht in w24_tabellen_liste stehen.
-- WAS IST NEU:
-- 1. Die Tabellen stehen in der Liste. Im geschützten Teil der Sicherung bleiben sie wie bisher (w24_privat_tabellen).
-- 2. Rechnungen: ausgestellte verschwinden nie und werden nie geändert (Art „anhaengen“). Der Nummernkreis springt nie zurück: je Jahr
--    zählt der höhere Stand, mindestens die höchste vergebene Nummer. Dasselbe für Kundennummern.
-- 3. Anmeldungen und ihre Verträge: Fehlendes kommt zurück, vorhandene werden nie gelöscht. Verschwindet beim Zurücksetzen ein Schüler,
--    der aus einer Anmeldung kam, steht die Anmeldung wieder unter „neu“, sonst wäre die Person nirgends mehr zu sehen. Kommt der Schüler
--    zurück, gilt sie wieder als übernommen.
-- 4. Gelöscht bleibt gelöscht (Entscheidung Serband 22.12., P7): Was endgültig gelöscht wurde, holt auch eine alte Sicherung nicht
--    zurück. Bisher galt das nur für Termine, jetzt auch für Anmeldungen, Rechnungsentwürfe, Auto-Fristen und Auto-Einträge.
-- 5. w24_luecken(): nennt jede Tabelle, die weder zurückgeholt werden kann noch bewusst ausgenommen ist, und jede, die das Zurücksetzen
--    blockiert. Muss leer sein; der Test in GitHub wird sonst rot.
-- NICHT DABEI: die Dateien der Schüler-Dokumente (Speicher). Ihre Liste wird gesichert, aber nicht zurückgeschrieben, sonst zeigte sie auf
--    Dateien, die es nicht mehr gibt.
begin;

-- ===== 1. Liste ergänzen (jede Zeile nur, wenn sie fehlt; andere Ergänzungen bleiben stehen) =====
do $w24$
declare d text; z record; dazu text := '';
begin
  d := pg_get_functiondef('public.w24_tabellen_liste()'::regprocedure);
  for z in select * from (values
      (23, 'rechnung_einstellungen',  'voll'),
      (25, 'kunden_zaehler',          'zaehler'),
      (27, 'rechnung_zaehler',        'zaehler'),
      (29, 'anmelde_links',           'anhaengen'),
      (38, 'fs_strecken',             'voll'),
      (85, 'anmeldungen',             'anhaengen'),
      (87, 'anmelde_vertraege',       'anhaengen'),
      (89, 'rechnungen',              'anhaengen'),
      (93, 'schueler_dokumente',      'nur_sichern'),   -- nur die Liste, die Dateien liegen im Speicher
      (95, 'nachbesetzung_angebote',  'nur_sichern'),   -- kurzlebig: Angebote für frei gewordene Stunden
      (96, 'nachbesetzung_empfaenger','nur_sichern')
    ) v(reihe, tabelle, art) order by reihe loop
    if strpos(d, quote_literal(z.tabelle)) = 0 then
      dazu := dazu || format(E'(%s, %L, ''fs'', ''fahrschule_id'', %L),\n    ', z.reihe, z.tabelle, z.art);
    end if;
  end loop;
  if dazu = '' then return; end if;
  if d !~* '\mvalues\s*\(' then raise exception 'R4_D: w24_tabellen_liste hat eine unerwartete Form'; end if;
  execute regexp_replace(d, '\mvalues\s*\(', E'values\n    ' || dazu || '(', 'i');
end $w24$;

-- ===== 2. Geschützter Teil und bewusste Ausnahmen =====
do $w24$
declare neu text[];
begin
  -- Bleiben wie bisher im geschützten Teil (nur Super-Admin liest ihn): Unterschriften, Zugangsschlüssel, Rechnungen
  select array_agg(distinct x order by x) into neu from unnest(public.w24_privat_tabellen() || array['rechnung_einstellungen', 'kunden_zaehler',
    'rechnung_zaehler', 'anmelde_links', 'fs_strecken', 'anmeldungen', 'anmelde_vertraege', 'rechnungen', 'schueler_dokumente',
    'nachbesetzung_angebote', 'nachbesetzung_empfaenger']) x;
  execute format('create or replace function public.w24_privat_tabellen() returns text[] language sql immutable set search_path to ''public'' as %L',
    format('select %L::text[]', neu));
  -- Bewusst nicht in der Sicherung einer Fahrschule (hatten bisher keinen Eintrag, wurden auch bisher nicht gesichert):
  --   fahrschule_backups_privat (die Sicherung selbst), theorie_dateien/theorie_unterrichte (gehören der Person, nicht der Fahrschule),
  --   lc_eingang (Durchgang vom LeadConnector), w44_zuordnung_lauf (Protokoll eines einmaligen Laufs)
  select array_agg(distinct x order by x) into neu from unnest(public.w24_ausgenommen() || array['fahrschule_backups_privat', 'theorie_dateien',
    'theorie_unterrichte', 'lc_eingang', 'w44_zuordnung_lauf']) x;
  execute format('create or replace function public.w24_ausgenommen() returns text[] language sql immutable set search_path to ''public'' as %L',
    format('select %L::text[]', neu));
end $w24$;

-- Hängen an einem Schüler, stehen bewusst nicht in der Sicherung und dürfen mit ihm verschwinden: Theorie-QR-Ausweis (entsteht beim
-- nächsten Öffnen neu) und Check-ins (die Teilnahme selbst steht in theorie_teilnahme und wird zurückgeholt).
create or replace function public.w24_folge_erlaubt()
 returns text[] language sql immutable set search_path to 'public'
as $function$ select array['theorie_qr_ausweise', 'theorie_qr_checkins']::text[] $function$;

-- ===== 3. Endgültig Gelöschtes hinterlässt eine Spur (nur Tabelle und Kennung, keine Inhalte) =====
create or replace function public.papierkorb_spur() returns trigger
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  -- nur aus dem Papierkorb heraus; wird eine ganze Fahrschule gelöscht, gibt es nichts mehr festzuhalten
  if old.geloescht_am is not null and exists (select 1 from public.fahrschulen f where f.id = old.fahrschule_id) then
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, geaendert_von, grund)
    values (old.fahrschule_id, tg_table_name, old.id::text, 'endgueltig_geloescht', auth.uid(), 'Aus dem Papierkorb endgültig gelöscht');
  end if;
  return null;
end $function$;
revoke all on function public.papierkorb_spur() from public, anon, authenticated;
do $spur$
declare n text;
begin
  foreach n in array array['anmeldungen', 'rechnungen', 'fahrzeug_fristen', 'fahrzeug_eintraege'] loop
    if to_regclass('public.' || n) is null then continue; end if;
    execute format('drop trigger if exists papierkorb_spur on public.%I', n);
    execute format('create trigger papierkorb_spur after delete on public.%I for each row execute function public.papierkorb_spur()', n);
  end loop;
end $spur$;

-- Zeile einer Sicherung, die nicht wiederkommen darf: es gibt sie nicht mehr UND sie wurde endgültig gelöscht oder lag schon damals im
-- Papierkorb und wäre inzwischen länger als 7 Tage darin.
create or replace function public.w24_endgueltig_weg(p_tabelle text, p_zeile jsonb)
 returns boolean language plpgsql stable security definer set search_path to 'public'
as $function$
declare da boolean;
begin
  execute format('select exists (select 1 from public.%I where id = $1)', p_tabelle) into da using (p_zeile ->> 'id')::uuid;
  if da then return false; end if;
  return coalesce((p_zeile ->> 'geloescht_am')::timestamptz < now() - interval '7 days', false)
      or exists (select 1 from public.aenderungsprotokoll a where a.tabelle = p_tabelle and a.datensatz_id = p_zeile ->> 'id' and a.feld = 'endgueltig_geloescht');
end $function$;
revoke all on function public.w24_endgueltig_weg(text, jsonb) from public, anon, authenticated;

-- An der einen Stelle, aus der Vorschau, Vergleich, Einfügen und Nachprüfung lesen (wie P7). Die Prüfsumme gilt für die ganze Sicherung.
create or replace function public.w24_backup_inhalt(p_backup uuid)
 returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
declare tab jsonb; ok boolean; n text;
begin
  select coalesce(b.daten -> 'tabellen', '{}'::jsonb) || coalesce(p.daten, '{}'::jsonb),
         b.pruefsumme is not null
           and b.pruefsumme in (md5(b.daten::text || '|' || coalesce(p.daten, '{}'::jsonb)::text), case when p.backup_id is null then md5(b.daten::text) end)
    into tab, ok
    from public.fahrschule_backups b left join public.fahrschule_backups_privat p on p.backup_id = b.id where b.id = p_backup;
  if not found then return null; end if;
  if tab ? 'kalender_termine' then
    tab := tab || jsonb_build_object('kalender_termine', (select coalesce(jsonb_agg(z.t order by z.nr), '[]'::jsonb)
      from jsonb_array_elements(tab -> 'kalender_termine') with ordinality z(t, nr) where not public.termin_ist_endgueltig_weg(z.t ->> 'id')));
  end if;
  foreach n in array array['anmeldungen', 'rechnungen', 'fahrzeug_fristen', 'fahrzeug_eintraege'] loop
    if tab ? n then
      tab := tab || jsonb_build_object(n, (select coalesce(jsonb_agg(z.t order by z.nr), '[]'::jsonb)
        from jsonb_array_elements(tab -> n) with ordinality z(t, nr) where not public.w24_endgueltig_weg(n, z.t)));
    end if;
  end loop;
  -- Was daran hängt: Vertrag nur, wenn es ihn noch gibt oder die Anmeldung da ist (oder zurückkommt) und keinen neueren Vertrag hat.
  -- Ein fehlender, nicht unterschriebener kommt nie wieder: „zurückziehen“ löscht ihn, und mit ihm gälten seine alten Links wieder.
  if tab ? 'anmelde_vertraege' then
    tab := tab || jsonb_build_object('anmelde_vertraege', (select coalesce(jsonb_agg(z.t order by z.nr), '[]'::jsonb)
      from jsonb_array_elements(tab -> 'anmelde_vertraege') with ordinality z(t, nr)
     where exists (select 1 from public.anmelde_vertraege v where v.id = (z.t ->> 'id')::uuid)
        or (z.t ->> 'status' = 'unterschrieben'
            and not exists (select 1 from public.anmelde_vertraege v where v.anmeldung_id = (z.t ->> 'anmeldung_id')::uuid)
            and (exists (select 1 from public.anmeldungen a where a.id = (z.t ->> 'anmeldung_id')::uuid)
                 or exists (select 1 from jsonb_array_elements(coalesce(tab -> 'anmeldungen', '[]')) a where a ->> 'id' = z.t ->> 'anmeldung_id')))));
  end if;
  if tab ? 'fahrzeug_eintrag_verursacher' then
    tab := tab || jsonb_build_object('fahrzeug_eintrag_verursacher', (select coalesce(jsonb_agg(z.t order by z.nr), '[]'::jsonb)
      from jsonb_array_elements(tab -> 'fahrzeug_eintrag_verursacher') with ordinality z(t, nr)
     where exists (select 1 from public.fahrzeug_eintraege e where e.id = (z.t ->> 'eintrag_id')::uuid)
        or exists (select 1 from jsonb_array_elements(coalesce(tab -> 'fahrzeug_eintraege', '[]')) e where e ->> 'id' = z.t ->> 'eintrag_id')));
  end if;
  return jsonb_build_object('tabellen', tab, 'pruefsumme_ok', ok);
end $function$;
revoke all on function public.w24_backup_inhalt(uuid) from public, anon, authenticated;

-- ===== 4. Vorschau und Zurückschreiben anpassen (gezielt am vorhandenen Text; passt er nicht, bricht alles ab) =====
-- Folge-Löschung (b2): Eine Tabelle, die es bei einer älteren Sicherung noch nicht gab, sperrt „komplett“ nicht mehr. Ihre Zeilen an gelöschten
-- Schülern gehen mit, stehen aber in der automatischen Vorher-Sicherung.
do $w24$
declare
  d text; n integer;
  a1 text := 'join public.%I z on z.fahrschule_id = b.fahrschule_id where b.letzte > z.letzte';
  b1 text := 'join public.%I z on z.fahrschule_id = b.fahrschule_id and to_jsonb(z) -> ''''jahr'''' is not distinct from to_jsonb(b) -> ''''jahr'''' where b.letzte > z.letzte';
  a2 text := E'   where coalesce((x ->> ''loeschen'')::bigint, 0) > 0\n     and not exists (';
  b2 text := E'   where coalesce((x ->> ''loeschen'')::bigint, 0) > 0\n     and k.relname::text <> all (public.w24_folge_erlaubt())\n     and not (p_tabellen is null and not v_tabs ? k.relname::text and exists (select 1 from public.w24_tabellen() g where g.tabelle = k.relname::text and not g.entdeckt))\n     and not exists (';
  a3 text := '  -- Zurückgeschriebene Handy-Stände bekommen eine neue Server-Zeit';
  b3 text := $neu$  -- R4 D: Rechnungs- und Kundennummern nie unter die höchste vergebene Nummer.
  if to_regclass('public.rechnung_zaehler') is not null and to_regclass('public.rechnungen') is not null then
    insert into public.rechnung_zaehler as z (fahrschule_id, jahr, letzte)
      select r.fahrschule_id, r.jahr, max(r.lfd) from public.rechnungen r where r.fahrschule_id = v_fs and r.lfd is not null group by 1, 2
      on conflict (fahrschule_id, jahr) do update set letzte = excluded.letzte where excluded.letzte > z.letzte;
  end if;
  if to_regclass('public.kunden_zaehler') is not null then
    insert into public.kunden_zaehler as z (fahrschule_id, letzte)
      select v_fs, m.n from (select max((to_jsonb(s) ->> 'kundennummer')::integer) n from public.schueler s where s.fahrschule_id = v_fs) m where m.n is not null
      on conflict (fahrschule_id) do update set letzte = excluded.letzte where excluded.letzte > z.letzte;
  end if;
  -- R4 D: Übernommene Anmeldung und ihr Schüler bleiben ein Paar. Hat gerade das Zurücksetzen den Schüler entfernt (er steht in der
  -- Vorher-Sicherung), steht die Anmeldung wieder unter „neu“. Kommt er in diesem Lauf zurück, gilt sie wieder als übernommen.
  -- Früher gelöschte Schüler und ein bewusstes „zurück auf neu“ bei vorhandenem Schüler: nichts.
  if to_regclass('public.anmeldungen') is not null then
    if coalesce((v_geloescht ->> 'schueler')::bigint, 0) > 0 then
      update public.anmeldungen a set status = 'neu', schueler_id = null, uebernommen_am = null
       where a.fahrschule_id = v_fs and a.status = 'uebernommen' and not exists (select 1 from public.schueler s where s.id = a.schueler_id)
         and a.schueler_id in (select x ->> 'id' from jsonb_array_elements(public.w24_backup_inhalt(v_vorher_id) -> 'tabellen' -> 'schueler') x);
    end if;
    update public.anmeldungen a set status = 'uebernommen', schueler_id = b.schueler_id, uebernommen_am = b.uebernommen_am
      from jsonb_populate_recordset(null::public.anmeldungen, coalesce(v_daten -> 'tabellen' -> 'anmeldungen', '[]'::jsonb)) b
     where a.id = b.id and a.fahrschule_id = v_fs and a.status = 'neu' and b.status = 'uebernommen'
       and exists (select 1 from public.schueler s where s.id = b.schueler_id and s.fahrschule_id = v_fs)
       and b.schueler_id not in (select x ->> 'id' from jsonb_array_elements(public.w24_backup_inhalt(v_vorher_id) -> 'tabellen' -> 'schueler') x);
  end if;
$neu$;
begin
  d := pg_get_functiondef('public.w24_vorschau(uuid,text,text[])'::regprocedure);
  if strpos(d, 'w24_folge_erlaubt') = 0 then
    n := (length(d) - length(replace(d, a1, ''))) / length(a1); if n <> 1 then raise exception 'R4_D: Vorschau (Zähler) hat eine unerwartete Form (%)', n; end if;
    n := (length(d) - length(replace(d, a2, ''))) / length(a2); if n <> 1 then raise exception 'R4_D: Vorschau (Folge) hat eine unerwartete Form (%)', n; end if;
    execute replace(replace(d, a1, b1), a2, b2);
  end if;
  d := pg_get_functiondef('public.fahrschule_backup_wiederherstellen(uuid,text,text[],text)'::regprocedure);
  if strpos(d, 'R4 D:') = 0 then
    n := (length(d) - length(replace(d, a3, ''))) / length(a3); if n <> 1 then raise exception 'R4_D: Zurückschreiben hat eine unerwartete Form (%)', n; end if;
    execute replace(d, a3, b3 || a3);
  end if;
end $w24$;

-- ===== 5. Wächter: muss immer leer sein =====
-- „ohne Zuordnung“: hat einen Bezug zu Fahrschule, Schüler oder Konto (Spalte oder Fremdschlüssel), steht aber weder in w24_tabellen_liste noch
-- in w24_ausgenommen. „blockiert Zurücksetzen“: hängt an einer Zeile, die „komplett“ löschen darf, wird aber selbst nicht zurückgeholt.
-- Auch: sie wird zurückgeholt, aber nie gelöscht (Art „anhaengen“, „zaehler“) oder zu spät, und hält die Zeile fest.
-- „ginge verloren“: soll nie gelöscht werden (Art „anhaengen“), verschwände aber still mit so einer Zeile. „verlöre die Verknüpfung“: ebenso.
create or replace function public.w24_luecken()
 returns table(tabelle text, problem text) language sql stable security definer set search_path to 'public'
as $function$
  with t as (select c.oid, c.relname::text as name from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p')),
  w as (select * from public.w24_tabellen()),
  bezug as (
    select t.name from t join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
     where a.attname in ('fahrschule_id', 'schueler_id', 'fahrlehrer_id', 'user_id', 'profil_id', 'owner', 'termin_id',
       'fs_id', 'lehrer_id', 'profile_id', 'anmeldung_id', 'rechnung_id', 'vertrag_id', 'fahrzeug_id', 'paket_id')
    union
    select t.name from t join pg_constraint x on x.conrelid = t.oid and x.contype = 'f' join pg_class e on e.oid = x.confrelid join pg_namespace en on en.oid = e.relnamespace
     where (en.nspname = 'auth' and e.relname = 'users') or (en.nspname = 'public' and (e.relname::text in (select w.tabelle from w) or e.relname::text = any (public.w24_ausgenommen()))))
  select b.name, 'ohne Zuordnung' from bezug b
   where b.name <> all (public.w24_ausgenommen()) and not exists (select 1 from w where w.tabelle = b.name and not w.entdeckt)
  union
  select k.relname::text, 'blockiert Zurücksetzen über ' || w.tabelle
    from w join pg_constraint x on x.confrelid = format('public.%I', w.tabelle)::regclass and x.contype = 'f' join pg_class k on k.oid = x.conrelid
   where w.art = 'voll' and not w.entdeckt and k.relname::text <> all (public.w24_folge_erlaubt())
     and not exists (select 1 from w g where g.tabelle = k.relname::text and not g.entdeckt and g.art in ('voll', 'anhaengen', 'zaehler'))
  union
  select g.tabelle, 'blockiert Zurücksetzen über ' || w.tabelle
    from w join pg_constraint x on x.confrelid = format('public.%I', w.tabelle)::regclass and x.contype = 'f' and x.confdeltype in ('a', 'r')
    join pg_class k on k.oid = x.conrelid join w g on g.tabelle = k.relname::text and not g.entdeckt
   where w.art = 'voll' and not w.entdeckt and g.tabelle <> w.tabelle and (g.art in ('anhaengen', 'zaehler') or (g.art = 'voll' and x.confdeltype = 'r' and g.reihe <= w.reihe))
  union
  select g.tabelle, case x.confdeltype when 'c' then 'ginge verloren über ' else 'verlöre die Verknüpfung über ' end || w.tabelle
    from w join pg_constraint x on x.confrelid = format('public.%I', w.tabelle)::regclass and x.contype = 'f' and x.confdeltype in ('c', 'n', 'd')
    join pg_class k on k.oid = x.conrelid join w g on g.tabelle = k.relname::text and g.art = 'anhaengen'
   where w.art = 'voll' and not w.entdeckt
  order by 1, 2
$function$;
revoke all on function public.w24_luecken(), public.w24_folge_erlaubt() from public, anon, authenticated;
commit;

-- Prüf-Abfrage: luecken muss leer (null) sein, die neuen Tabellen stehen mit ihrer Art da
select (select string_agg(l.tabelle || ': ' || l.problem, ', ') from public.w24_luecken() l) as luecken,
       (select string_agg(w.tabelle || ' ' || w.art, ', ' order by w.reihe) from public.w24_tabellen() w where w.tabelle in
         ('rechnung_einstellungen', 'kunden_zaehler', 'rechnung_zaehler', 'anmelde_links', 'fs_strecken', 'anmeldungen', 'anmelde_vertraege', 'rechnungen')) as neu;
