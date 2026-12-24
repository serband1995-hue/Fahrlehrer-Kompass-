-- Prüfungstestfahrt, Teil 2 (24.12.2026): Die Leitung bestätigt die Prüfungsreife. Büro: buero-testfahrt.js. Setzt 20261224_t1_01_pruefungstestfahrt.sql voraus.
-- Projekt: oectrvkjunntzsggyhxv (Kompass). NIE im Akademie-Projekt ausführen. Wiederholbar. Rückweg: supabase/rueckweg/20261224_t2_01_rueckweg.sql
-- 🗣 Serband 24.12.2026: „Ja, Teil 2 bauen“ (bestätigen dürfen nur die Leitung und er, das Büro darf ansehen und drucken).
-- Grundlage: BR-Drs. 365/26 (Beschluss) vom 18.12.2026: Bestätigung über durchgeführte Ausbildung und Prüfungsreife durch Inhaber oder verantwortliche Leitung
--   (§ 12 Abs. 2 FahrschAusbV, § 17 Abs. 5 FeV). Gilt voraussichtlich ab 01.07.2027, noch nicht verkündet: im Ausdruck steht deshalb kein Paragraf.
-- Festgeschrieben: inhalt ist die Kopie vom Tag der Bestätigung. Ändern geht nicht, nur einmal zurückziehen, mit Grund; beides bleibt sichtbar.
-- Gilt derselbe Schalter wie in Teil 1: solange pruefungs_testfahrt_fuer_alle() aus ist, bestätigt nur der Super-Admin.
-- Aufbewahrung: hängt an der Testfahrt und geht mit ihr (pruefungs_testfahrten_aufraeumen).
begin;

create table if not exists public.pruefungsreife_bestaetigungen (
  id uuid primary key default gen_random_uuid(),
  testfahrt_id uuid not null references public.pruefungs_testfahrten(id) on delete cascade,
  fahrschule_id uuid not null references public.fahrschulen(id) on delete restrict,
  schueler_id text not null,                      -- wie in Teil 1 ohne Fremdschlüssel
  inhalt jsonb not null check (jsonb_typeof(inhalt) = 'object' and length(inhalt::text) <= 4000),
  bestaetigt_von uuid not null,
  bestaetigt_name text not null,
  bestaetigt_am timestamptz not null default now(),
  zurueck_am timestamptz,
  zurueck_von uuid,
  zurueck_name text,
  zurueck_grund text check (length(zurueck_grund) between 3 and 300),
  constraint prb_zurueck check ((zurueck_am is null) = (zurueck_grund is null) and (zurueck_am is null) = (zurueck_name is null))
);
create unique index if not exists prb_eine_gueltige on public.pruefungsreife_bestaetigungen (testfahrt_id) where zurueck_am is null;
create index if not exists prb_schueler on public.pruefungsreife_bestaetigungen (fahrschule_id, schueler_id);
alter table public.pruefungsreife_bestaetigungen enable row level security;
revoke all on public.pruefungsreife_bestaetigungen from public, anon, authenticated;
grant select on public.pruefungsreife_bestaetigungen to authenticated; -- schreiben nur über die Funktionen unten
drop policy if exists "Pruefungsreife Bestaetigung lesen" on public.pruefungsreife_bestaetigungen;
create policy "Pruefungsreife Bestaetigung lesen" on public.pruefungsreife_bestaetigungen for select to authenticated using (public.zm_darf(fahrschule_id));

create or replace function public.pruefungsreife_fest() returns trigger language plpgsql set search_path to 'public'
as $function$
declare z constant text[] := array['zurueck_am', 'zurueck_von', 'zurueck_name', 'zurueck_grund'];
begin
  if old.zurueck_am is not null or new.zurueck_am is null or (to_jsonb(new) - z) is distinct from (to_jsonb(old) - z) then
    raise exception 'Eine Bestätigung kann nicht geändert werden, nur zurückgezogen.' using errcode = '22023'; end if;
  return new;
end $function$;
drop trigger if exists trg_prb_fest on public.pruefungsreife_bestaetigungen;
create trigger trg_prb_fest before update on public.pruefungsreife_bestaetigungen for each row execute function public.pruefungsreife_fest();

-- Wer darf: Leitung dieser Fahrschule oder Super-Admin, aktives Konto. Das Büro nicht.
create or replace function public.pruefungsreife_darf(p_fs uuid) returns public.profiles
 language plpgsql stable security definer set search_path to 'public'
as $function$
declare ich public.profiles;
begin
  select * into ich from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true) and (p.rolle = 'super_admin' or (p.rolle = 'fahrschule_admin' and p.fahrschule_id = p_fs));
  if not found then raise exception 'Die Prüfungsreife bestätigt nur die Leitung der Fahrschule.' using errcode = '42501'; end if;
  if not (public.pruefungs_testfahrt_fuer_alle() or ich.rolle = 'super_admin') then raise exception 'Die Prüfungstestfahrt ist noch nicht freigegeben.' using errcode = '42501'; end if;
  return ich;
end $function$;

-- p_ok: „Die praktische Ausbildung ist abgeschlossen“. p_stand: was die Leitung dabei gesehen hat, je Pflichtfahrt [gefahren, nötig].
create or replace function public.pruefungsreife_bestaetigen(p_testfahrt uuid, p_ok boolean, p_stand jsonb default null) returns jsonb
 language plpgsql security definer set search_path to 'public'
as $function$ -- Name und Geburtsdatum kommen frisch aus der Akte, damit sich ein Schreibfehler der Testfahrt berichtigen lässt
declare t public.pruefungs_testfahrten; ich public.profiles; s public.schueler; da public.pruefungsreife_bestaetigungen; bk public.fahrschule_briefkopf; geb text; fsname text; neu uuid; k text; w jsonb;
begin
  select * into t from public.pruefungs_testfahrten where id = p_testfahrt;
  if not found then raise exception 'Diese Testfahrt gibt es nicht mehr.' using errcode = '22023'; end if;
  ich := public.pruefungsreife_darf(t.fahrschule_id);
  perform pg_advisory_xact_lock(hashtextextended('pruefungsreife:' || t.schueler_id, 0)); -- zwei Klicks gleichzeitig: nacheinander
  if t.ergebnis <> 'reif' then raise exception 'Diese Testfahrt endete mit „Noch eine Runde“.' using errcode = '22023'; end if;
  select * into da from public.pruefungsreife_bestaetigungen where testfahrt_id = t.id and zurueck_am is null;
  if found then return jsonb_build_object('ok', true, 'id', da.id, 'neu', false); end if;
  if p_ok is distinct from true then raise exception 'Bitte bestätigen, dass die praktische Ausbildung abgeschlossen ist.' using errcode = '22023'; end if;
  if exists (select 1 from public.pruefungs_testfahrten n where n.schueler_id = t.schueler_id and n.klasse = t.klasse and n.beginn > t.beginn) then
    raise exception 'Es gibt eine neuere Testfahrt. Es zählt die letzte.' using errcode = '22023'; end if;
  select * into s from public.schueler where id = t.schueler_id;
  if not found or s.fahrschule_id is distinct from t.fahrschule_id then raise exception 'Der Schüler ist nicht mehr in dieser Fahrschule. Nach einem Wechsel muss die neue Fahrschule die Prüfungsreife feststellen.' using errcode = '22023'; end if;
  if p_stand is not null then
    if jsonb_typeof(p_stand) <> 'object' then raise exception 'Die Angaben zu den Pflichtfahrten sind ungültig.' using errcode = '22023'; end if;
    for k, w in select * from jsonb_each(p_stand) loop
      if k not in ('ueberland', 'autobahn', 'nacht') or w::text !~ '^\[\d{1,3}, \d{1,3}\]$' then raise exception 'Die Angaben zu den Pflichtfahrten sind ungültig.' using errcode = '22023'; end if;
    end loop;
  end if;
  select nullif(to_jsonb(v) ->> 'geburtsdatum', '') into geb from public.schueler_vertragsdaten v where v.schueler_id = s.id;
  geb := coalesce(geb, nullif(left(to_jsonb(s) -> 'ausbildung' ->> 'geburtsdatum', 10), ''));
  if geb !~ '^\d{4}-\d{2}-\d{2}$' then geb := null; end if;
  select * into bk from public.fahrschule_briefkopf where fahrschule_id = t.fahrschule_id;
  select f.name into fsname from public.fahrschulen f where f.id = t.fahrschule_id;
  insert into public.pruefungsreife_bestaetigungen (testfahrt_id, fahrschule_id, schueler_id, bestaetigt_von, bestaetigt_name, inhalt)
  values (t.id, t.fahrschule_id, t.schueler_id, ich.id, coalesce(nullif(btrim(ich.name), ''), 'Leitung'), jsonb_strip_nulls(jsonb_build_object(
    'schueler', coalesce(nullif(btrim(s.name), ''), t.schueler_name), 'geburtsdatum', geb, 'klasse', t.klasse, 'testfahrt_am', (t.beginn at time zone 'Europe/Berlin')::date, 'minuten', t.dauer_s / 60, 'fahrlehrer', t.fahrlehrer_name,
    'fahrten', t.fahrten, 'stand', p_stand, 'fahrschule', coalesce(nullif(btrim(bk.name), ''), fsname), 'strasse', nullif(btrim(bk.strasse), ''), 'ort', nullif(btrim(concat_ws(' ', bk.plz, bk.ort)), ''))))
  returning id into neu;
  return jsonb_build_object('ok', true, 'id', neu, 'neu', true);
end $function$;

create or replace function public.pruefungsreife_zurueckziehen(p_id uuid, p_grund text) returns boolean
 language plpgsql security definer set search_path to 'public'
as $function$
declare b public.pruefungsreife_bestaetigungen; ich public.profiles;
begin
  select * into b from public.pruefungsreife_bestaetigungen where id = p_id for update;
  if not found then raise exception 'Diese Bestätigung gibt es nicht mehr.' using errcode = '22023'; end if;
  ich := public.pruefungsreife_darf(b.fahrschule_id);
  if b.zurueck_am is not null then return false; end if;
  if length(btrim(coalesce(p_grund, ''))) not between 3 and 300 then raise exception 'Bitte einen kurzen Grund angeben.' using errcode = '22023'; end if;
  update public.pruefungsreife_bestaetigungen set zurueck_am = now(), zurueck_von = ich.id, zurueck_name = coalesce(nullif(btrim(ich.name), ''), 'Leitung'), zurueck_grund = btrim(p_grund) where id = p_id;
  return true;
end $function$;

revoke all on function public.pruefungsreife_fest(), public.pruefungsreife_darf(uuid), public.pruefungsreife_bestaetigen(uuid, boolean, jsonb), public.pruefungsreife_zurueckziehen(uuid, text) from public, anon, authenticated;
grant execute on function public.pruefungsreife_bestaetigen(uuid, boolean, jsonb), public.pruefungsreife_zurueckziehen(uuid, text) to authenticated;

-- Frist (ersetzt die Fassung aus Teil 1): Die Jahre zählen ab dem Ende des Jahres, in dem die Ausbildung fertig war, nicht ab der Testfahrt.
-- Fertig = das späteste von: letzte Testfahrt des Schülers, letzte Bestätigung, bestandene Praxis (nicht bestanden, oder nur früher in einer anderen Klasse: Tag des Archivs). Fährt der Schüler noch, bleibt alles.
-- Ist der Schüler gelöscht, kennt die Datenbank nur noch Testfahrt und Bestätigung: Dann zählt das spätere der beiden.
-- „Fährt noch“ heißt aktiv UND nicht im Archiv: Teil 1 hat nur status geprüft, der bleibt im Archiv aber „aktiv“, damit wäre nie etwas gelöscht worden.
-- Wird t1_01 allein noch einmal eingespielt, setzt es diese Frist und den Schalter zurück: danach immer diese Datei. Und nach dieser Datei immer t3_01, dort steht die gültige Fassung der Frist.
create or replace function public.pruefungs_testfahrten_aufraeumen() returns integer
 language plpgsql security definer set search_path to 'public'
as $function$
declare n integer;
begin
  delete from public.pruefungs_testfahrten t
   where (greatest((t.ende at time zone 'Europe/Berlin')::date, (select max((x.ende at time zone 'Europe/Berlin')::date) from public.pruefungs_testfahrten x where x.schueler_id = t.schueler_id and x.fahrschule_id = t.fahrschule_id),
                   (select max((b.bestaetigt_am at time zone 'Europe/Berlin')::date) from public.pruefungsreife_bestaetigungen b where b.schueler_id = t.schueler_id and b.fahrschule_id = t.fahrschule_id),
                   (select case when s.praxis_bestanden_am >= (t.ende at time zone 'Europe/Berlin')::date then s.praxis_bestanden_am else s.inaktiv_seit end from public.schueler s where s.id = t.schueler_id and s.fahrschule_id = t.fahrschule_id))
            < (date_trunc('year', now() at time zone 'Europe/Berlin') - make_interval(years => public.pruefungs_testfahrt_jahre()))::date
          and not exists (select 1 from public.schueler s where s.id = t.schueler_id and s.status = 'aktiv' and s.inaktiv_seit is null))
      or (t.ergebnis = 'runde' and not exists (select 1 from public.schueler s where s.id = t.schueler_id));
  get diagnostics n = row_count; return n;
end $function$;
revoke all on function public.pruefungs_testfahrten_aufraeumen() from public, anon, authenticated;

-- Wird 20261223_r4_d_01 je noch einmal eingespielt, danach t1_01, diese Datei und t3_01 (R4 D schreibt w24_backup_inhalt neu).
-- ===== Sicherung (W24): nur anhängen, nach den Testfahrten (91), im geschützten Teil =====
do $w24$
declare d text; privat text[]; anker text := '  return jsonb_build_object(''tabellen'', tab, ''pruefsumme_ok'', ok);';
begin
  if to_regprocedure('public.w24_tabellen_liste()') is null or to_regprocedure('public.w24_privat_tabellen()') is null then raise notice 'T2: Sicherung (W24) fehlt'; return; end if;
  select array_agg(distinct x order by x) into privat from unnest(public.w24_privat_tabellen() || array['pruefungsreife_bestaetigungen']) x;
  execute format('create or replace function public.w24_privat_tabellen() returns text[] language sql immutable set search_path to ''public'' as %L', format('select %L::text[]', privat));
  d := pg_get_functiondef('public.w24_tabellen_liste()'::regprocedure);
  if strpos(d, '''pruefungsreife_bestaetigungen''') = 0 then
    if d !~* '\mvalues\s*\(' then raise exception 'T2: w24_tabellen_liste hat eine unerwartete Form'; end if;
    execute regexp_replace(d, '\mvalues\s*\(', E'values\n    (92, ''pruefungsreife_bestaetigungen'', ''fs'', ''fahrschule_id'', ''anhaengen''),\n    (', 'i');
  end if;
  if to_regprocedure('public.w24_endgueltig_weg(text,jsonb)') is null then return; end if;
  d := pg_get_functiondef('public.w24_backup_inhalt(uuid)'::regprocedure);
  if strpos(d, '-- T2') = 0 then
    if strpos(d, '-- T1') = 0 then raise exception 'T2: zuerst 20261224_t1_01 einspielen'; end if;
    if (length(d) - length(replace(d, anker, ''))) / length(anker) <> 1 then raise exception 'T2: w24_backup_inhalt (Ende) hat eine unerwartete Form'; end if;
    -- Eine Bestätigung kommt nur mit ihrer Testfahrt zurück, sonst bräche das ganze Zurückholen ab
    execute replace(d, anker, $neu$  if tab ? 'pruefungsreife_bestaetigungen' then
    tab := tab || jsonb_build_object('pruefungsreife_bestaetigungen', (select coalesce(jsonb_agg(z.t order by z.nr), '[]'::jsonb)
      from jsonb_array_elements(tab -> 'pruefungsreife_bestaetigungen') with ordinality z(t, nr)
     where exists (select 1 from public.pruefungs_testfahrten p where p.id = (z.t ->> 'testfahrt_id')::uuid)
        or exists (select 1 from jsonb_array_elements(coalesce(tab -> 'pruefungs_testfahrten', '[]')) p where p ->> 'id' = z.t ->> 'testfahrt_id')));
  end if; -- T2
$neu$ || anker);
  end if;
end $w24$;
commit;
notify pgrst, 'reload schema';

-- Prüf-Abfrage
select to_regclass('public.pruefungsreife_bestaetigungen') is not null as tabelle,
       (select relrowsecurity from pg_class where oid = 'public.pruefungsreife_bestaetigungen'::regclass) as rls,
       (select count(*) from pg_policies where schemaname = 'public' and tablename = 'pruefungsreife_bestaetigungen')::int as regeln,
       has_table_privilege('authenticated', 'public.pruefungsreife_bestaetigungen', 'insert') as muss_false_sein,
       has_table_privilege('anon', 'public.pruefungsreife_bestaetigungen', 'select') as anon_false;
