-- W45c_03 (07.12.2026) · Umschreiber nur noch über die Büro-Spalte ausbildungsart (Fund 24 der Fehlersuche W45).
--
-- Seit W22 ist schueler.ausbildungsart = 'umschreibung' die einzige Quelle (Büro). ausbildung.umschreiber ist nur das Echo
-- der Fahrlehrer-App (jsonb, schreibt die App selbst). Zwei Server-Stellen werteten das Echo noch:
--   1. erinnerungs_mail_vorbereiten (W15_04): Umschreiber-Erinnerung auch, wenn nur ausbildung.umschreiber gesetzt war.
--   2. fs_schueler_ueberblick (K6): Spalte umschreiber auch aus ausbildung.umschreiber.
--   Jetzt beide nur ausbildungsart (wie kompass-rechnen.js umschreibInfo für Datenbank-Zeilen und buero.js istUmschreiber).
--   Die App nutzt r.umschreiber aus dem Überblick nicht für Umschreiber-Regeln (schueler-ueberblick.js nimmt ausbildungsart).
-- 3. schueler_buero_felder_schutz (Rechte_02): beim ANLEGEN durch einen Fahrlehrer werden jetzt auch ausbildungsart, klasse,
--    vertrag_am, auslands_fs, wohnsitz_de_seit auf den Standardwert der Spalte gesetzt (vorher nur beim Ändern gesperrt; ein
--    Fahrlehrer konnte einen neuen Schüler direkt als Umschreiber mit Vertragsdatum anlegen). Die App sendet diese Felder beim
--    Anlegen nicht (index.html sZeile / Fahrschul-Verwaltung), für sie ändert sich nichts. Ändern bleibt wie bisher
--    (auslands_fs/wohnsitz_de_seit darf der Fahrlehrer weiter unter „Behörde & Führerschein“ ändern).
--    Vorab-Abfrage (live, nur lesen): welche der fünf Spalten sind NOT NULL und welchen Standard haben sie?
--      select column_name, is_nullable, column_default from information_schema.columns
--       where table_schema = 'public' and table_name = 'schueler'
--         and column_name in ('ausbildungsart', 'klasse', 'vertrag_am', 'auslands_fs', 'wohnsitz_de_seit');
--    NOT NULL ohne Standard → der Auslöser lässt den gesendeten Wert stehen (kein Fehler beim Anlegen). Die Prüf-Abfrage unten
--    zeigt dieselbe Liste als ungeschuetzt_not_null (leer = alle fünf geschützt).
-- Funktionstexte sonst unverändert (W15_04, K6, Rechte_02). Wiederholbar (create or replace).
-- App ohne diese Migration: läuft unverändert (keine neuen Spalten oder Funktionen).
-- Rückweg: supabase/rueckweg/20261212_w45c_03_rueckweg.sql
begin;

create or replace function public.erinnerungs_mail_vorbereiten(p_schueler text, p_art text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  u uuid := auth.uid();
  x public.schueler;
  j jsonb;
  fs uuid;
  heute date := (now() at time zone 'Europe/Berlin')::date;
  frist date;
  v date;
  fenster int;
  vart text;
  zmodus text;
  ztest text;
  zimpressum text;
  lim text;
  vw jsonb;
  vorlage jsonb := null;
  an text;
  an_s text;
  an_e text;
  e_an text;
  wahl text;
  art_an text;
  alle text[] := array[]::text[];
  kurz text;
  mid uuid;
  sname text;
  fsname text;
  ist_um boolean;
  land text;
begin
  if u is null then return jsonb_build_object('fehler', 'nicht_angemeldet'); end if;
  if not exists (select 1 from public.profiles p where p.id = u and coalesce(p.aktiv, true)) then
    return jsonb_build_object('fehler', 'keine_berechtigung');
  end if;
  select * into x from public.schueler where id::text = p_schueler;
  if not found then return jsonb_build_object('fehler', 'kein_schueler'); end if;
  j := to_jsonb(x); -- Felder über JSON lesen: unabhängig davon, ob eine Spalte date oder text ist
  fs := nullif(j->>'fahrschule_id', '')::uuid;
  if not zm_darf(fs) then return jsonb_build_object('fehler', 'keine_berechtigung'); end if;
  if p_art is null or p_art not in ('theorie', 'antrag', 'behoerde', 'umschreiber') then
    return jsonb_build_object('fehler', 'art_unbekannt');
  end if;
  if nullif(j->>'inaktiv_seit', '') is not null then return jsonb_build_object('fehler', 'nicht_aktiv'); end if;

  -- Frist wie kompass-rechnen.js (theorieInfo, antragInfo, theorieFristInfo, umschreibInfo) mit den Einstellungen der Fahrschule.
  -- fenster = Warnzeit: zwei Stufen (Theorie, Behörde) bis zur Vorwarnung (nie kürzer als die Warnung), sonst bis zur Warnung.
  vart := 'erinnerung_' || p_art;
  if p_art = 'theorie' then
    if nullif(j->>'theorie_bestanden_am', '') is not null then
      frist := (nullif(j->>'theorie_bestanden_am', '')::date + interval '12 months')::date; vart := 'erinnerung_praxis'; -- § 18 FeV
    elsif nullif(j->>'theorie_abgeschlossen_am', '') is not null then
      frist := (nullif(j->>'theorie_abgeschlossen_am', '')::date
                + make_interval(months => public.fahrschule_einstellung_zahl(fs, 'fristen.theorie', 'monate', 12, 1, 60)))::date;
    end if;
    fenster := greatest(public.fahrschule_einstellung_zahl(fs, 'fristen.theorie', 'vorwarn_tage', 60, 1, 365),
                        public.fahrschule_einstellung_zahl(fs, 'fristen.theorie', 'bald_tage', 30, 1, 365));
  elsif p_art = 'antrag' then
    if nullif(j->>'antrag_am', '') is not null then
      frist := (nullif(j->>'antrag_am', '')::date + make_interval(months => public.fahrschule_einstellung_zahl(fs, 'fristen.antrag', 'monate', 12, 1, 60)))::date;
      if nullif(j->>'theorie_bestanden_am', '') is not null then
        v := (nullif(j->>'theorie_bestanden_am', '')::date + interval '12 months')::date; -- § 18 FeV
        if v > frist then frist := v; end if;
      end if;
    end if;
    fenster := public.fahrschule_einstellung_zahl(fs, 'fristen.antrag', 'bald_tage', 60, 1, 365);
  elsif p_art = 'behoerde' then
    if nullif(j->>'theorie_bestanden_am', '') is not null then return jsonb_build_object('fehler', 'erledigt'); end if;
    frist := nullif(left(j->>'theorie_frist_bis', 10), '')::date;
    fenster := greatest(public.fahrschule_einstellung_zahl(fs, 'fristen.behoerde', 'vorwarn_tage', 60, 1, 365),
                        public.fahrschule_einstellung_zahl(fs, 'fristen.behoerde', 'bald_tage', 30, 1, 365));
  else -- umschreiber: nur Führerschein aus einem Land außerhalb der EU/des EWR, 6 Monate ab Wohnsitz (§ 29 FeV)
    -- W45c: nur die Büro-Spalte zählt (ausbildung.umschreiber ist nur das Echo der Fahrlehrer-App, wie kompass-rechnen.js)
    ist_um := coalesce(j->>'ausbildungsart', '') = 'umschreibung';
    land := case when ist_um then public.fs_drittstaat(j->'auslands_fs') else 'kein' end;
    if land <> 'drittstaat' then return jsonb_build_object('fehler', 'keine_frist'); end if;
    if nullif(j->>'wohnsitz_de_seit', '') is not null then
      frist := (left(j->>'wohnsitz_de_seit', 10)::date + interval '6 months')::date;
    end if;
    fenster := public.fahrschule_einstellung_zahl(fs, 'fristen.umschreiber', 'bald_tage', 30, 1, 365);
  end if;
  if frist is null then return jsonb_build_object('fehler', 'ohne_datum'); end if;
  if frist < heute then return jsonb_build_object('fehler', 'abgelaufen'); end if;
  if frist - heute > fenster then return jsonb_build_object('fehler', 'nicht_faellig'); end if;

  -- Test/Echt: derselbe Schalter wie bei den Zahlungs-Mails; ohne Eintrag = Test
  select zd.modus, zd.test_email, zd.impressum into zmodus, ztest, zimpressum from public.fahrschule_zahlungsdaten zd where zd.fahrschule_id = fs;
  if zmodus is distinct from 'echt' then zmodus := 'test'; end if;

  perform pg_advisory_xact_lock(hashtext('zm:' || fs::text)); -- dieselbe Sperre wie zahlungs_mail_vorbereiten
  lim := public.mail_limit(fs, x.id::text, zmodus);
  if lim is not null then return jsonb_build_object('fehler', lim); end if;

  -- Empfänger wie W14 (zahlungs_mail_vorbereiten): Schüler, Eltern oder beide; ohne Eltern-Adresse der Schüler
  an_s := nullif(lower(btrim(coalesce(j->>'email', ''))), '');
  if an_s is null then an_s := nullif(lower(btrim(coalesce(j->'ausbildung'->>'email', ''))), ''); end if;
  select e.email, e.mail_an into an_e, e_an from public.schueler_eltern e where e.schueler_id = x.id::text and e.fahrschule_id = fs;
  an_e := nullif(lower(btrim(coalesce(an_e, ''))), '');
  wahl := case when an_e is null then 'schueler' when e_an in ('schueler', 'eltern', 'beide') then e_an else 'beide' end;
  if wahl in ('schueler', 'beide') and an_s is not null then alle := alle || an_s; end if;
  if wahl in ('eltern', 'beide') and an_e is not null and not (an_e = any(alle)) then alle := alle || an_e; end if;
  art_an := case when wahl = 'beide' and an_s is null then 'eltern' else wahl end;
  if zmodus = 'echt' then
    if coalesce(array_length(alle, 1), 0) = 0 then return jsonb_build_object('fehler', 'keine_email'); end if;
    foreach an in array alle loop
      if an !~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[a-z]{2,}$' then return jsonb_build_object('fehler', 'keine_email'); end if;
    end loop;
    an := alle[1];
  else
    -- TEST: nie die Schüler-Adresse. Test-Adresse, sonst die Adresse eines Super-Admins.
    an := lower(btrim(ztest));
    if an is null or an = '' then
      select lower(btrim(p.email)) into an from public.profiles p
       where p.rolle = 'super_admin' and coalesce(p.aktiv, true) and nullif(btrim(p.email), '') is not null
       order by p.id limit 1;
    end if;
    if an is null or an = '' then return jsonb_build_object('fehler', 'keine_testadresse'); end if;
    alle := array[an];
  end if;
  if an !~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[a-z]{2,}$' then return jsonb_build_object('fehler', 'keine_email'); end if;

  vw := public.fahrschule_einstellung(fs, 'vorlagen.' || vart);
  if vw is not null and jsonb_typeof(vw) = 'object' then
    vorlage := jsonb_strip_nulls(jsonb_build_object(
      'text', case when jsonb_typeof(vw->'text') = 'string' then left(vw->>'text', 2000) end,
      'text_eltern', case when jsonb_typeof(vw->'text_eltern') = 'string' then left(vw->>'text_eltern', 2000) end));
  end if;
  sname := left(btrim(regexp_replace(coalesce(j->>'name', ''), '[[:cntrl:]\u0085\u2028\u2029]+', ' ', 'g')), 57);
  select f.name into fsname from public.fahrschulen f where f.id = fs;
  select string_agg(left(y, 1) || '***@' || split_part(y, '@', 2), ', ') into kurz from unnest(alle) y;
  insert into public.erinnerungs_mails (fahrschule_id, schueler_id, art, vorlage, frist_am, modus, empfaenger_kurz, gesendet_von, bearbeiter)
  values (fs, x.id::text, p_art, vart, frist, zmodus, kurz, u, public.buero_bearbeiter())
  returning id into mid;

  return jsonb_build_object('ok', true, 'id', mid, 'empfaenger', an, 'empfaenger_alle', to_jsonb(alle), 'an', art_an, 'modus', zmodus,
    'art', p_art, 'vorlage_art', vart, 'vorlage', vorlage, 'frist_am', frist, 'tage', frist - heute,
    'schueler_name', sname, 'fahrschule', fsname, 'impressum', zimpressum);
end $function$;

revoke all on function public.erinnerungs_mail_vorbereiten(text, text) from public, anon;
grant execute on function public.erinnerungs_mail_vorbereiten(text, text) to authenticated;

create or replace function public.fs_schueler_ueberblick()
 returns table (id text, name text, fahrlehrer_id uuid, fahrlehrer_name text, eigen boolean, stand_pct integer,
                klasse text, form text, ausbildungsart text, vorbesitz jsonb, umschreiber boolean,
                theorie_bestanden_am date, theorie_lektionen text[], lkw_weg text)
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
declare fs uuid := k6_meine_fahrschule();
begin
  if fs is null then return; end if;
  return query
  select s.id::text, s.name, s.fahrlehrer_id,
         case when s.fahrlehrer_id is null then null else coalesce(nullif(btrim(p.name), ''), split_part(p.email, '@', 1), 'Fahrlehrer') end,
         (s.fahrlehrer_id = auth.uid()),
         case when (s.ausbildung->>'standPct') ~ '^-?[0-9]+(\.[0-9]+)?$' then greatest(0, least(100, round((s.ausbildung->>'standPct')::numeric)))::integer end,
         s.klasse::text, (s.ausbildung->>'form'), s.ausbildungsart::text,
         case when jsonb_typeof(to_jsonb(s.vorbesitz)) = 'array' then to_jsonb(s.vorbesitz) else '[]'::jsonb end,
         (coalesce(s.ausbildungsart::text, '') = 'umschreibung'),   -- W45c: nur die Büro-Spalte (nicht mehr das App-Echo im jsonb)
         s.theorie_bestanden_am::date,
         coalesce((select array_agg(distinct t.lektion::text) from public.theorie_teilnahme t
                    where t.schueler_id::text = s.id::text and t.entfernt_am is null), '{}'),
         nullif(s.ausbildung->>'lkwWeg', '')
    from public.schueler s
    left join public.profiles p on p.id = s.fahrlehrer_id
   where s.fahrschule_id = fs and s.status = 'aktiv' and s.inaktiv_seit is null -- archivierte nicht (wie im Büro)
   order by s.name
   limit 3000;
end;
$function$;
revoke all on function public.fs_schueler_ueberblick() from public, anon;
grant execute on function public.fs_schueler_ueberblick() to authenticated;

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

commit;

-- Prüf-Abfrage: alle drei true
select
  position($$'ausbildung'->'umschreiber'$$ in pg_get_functiondef('public.erinnerungs_mail_vorbereiten(text, text)'::regprocedure)) = 0 as erinnerung_ohne_echo,
  position($$ausbildung->>'umschreiber'$$ in pg_get_functiondef('public.fs_schueler_ueberblick()'::regprocedure)) = 0 as ueberblick_ohne_echo,
  position('wohnsitz_de_seit' in pg_get_functiondef('public.schueler_buero_felder_schutz'::regproc)) > 0 as anlegen_geschuetzt,
  (select coalesce(string_agg(column_name::text, ', ' order by column_name), '') from information_schema.columns
    where table_schema = 'public' and table_name = 'schueler' and is_nullable = 'NO' and column_default is null
      and column_name in ('ausbildungsart', 'klasse', 'vertrag_am', 'auslands_fs', 'wohnsitz_de_seit')) as ungeschuetzt_not_null;
