-- Prüfungstestfahrt, Teil 1 (24.12.2026): Testfahrt unter Prüfungsbedingungen, Ergebnis und unterschriebener Nachweis. App: testfahrt.js.
-- Projekt: oectrvkjunntzsggyhxv (Kompass). NIE im Akademie-Projekt ausführen. Wiederholbar. Rückweg: supabase/rueckweg/20261224_t1_01_rueckweg.sql
-- 🗣 Serband 24.12.2026: „Ja, Teil 1 bauen“ (zuerst nur für ihn sichtbar, unterschriebener Nachweis 5 Jahre).
-- Grundlage: Fahrschulmodernisierungs-Verordnung, BR-Drs. 365/26 (Beschluss) vom 18.12.2026, Prüfungsreife (§ 11 FahrschAusbV, wird umnummeriert).
--   Noch nicht verkündet: Dauer steht NUR in pruefungs_testfahrt_regeln(), Freigabe NUR in pruefungs_testfahrt_fuer_alle().
-- Nicht zu verwechseln mit der B197-Testfahrt (schueler.b197_testfahrt_am).
-- Ohne GPS: gespeichert werden Zeiten, Bereiche der Fehler und Ergebnis, kein Ort.
-- Löschen (P7 „Gelöscht ist gelöscht“): „Noch eine Runde“ ist löschbar und geht mit dem Schüler. Der unterschriebene Nachweis („prüfungsreif“) bleibt
--   5 Jahre nach Ablauf des Jahres, auch wenn der Schüler gelöscht wird; danach räumt der Zeitplan auf.
--   NOCH ZU PRÜFEN: Die 5 Jahre (§ 31 Abs. 3 FahrlG) sind bisher nur aus einem Suchauszug belegt. Die Frist steht NUR in pruefungs_testfahrt_jahre().
-- Wird t1_01, t4_01 oder t5_01 noch einmal eingespielt: danach IMMER auch 20261225_t6_01 (nach t4_01 allein lehnt der Server Fahrten mit Fehlerpunkten ab, obwohl die App sie anbietet).
begin;

create or replace function public.pruefungs_testfahrt_fuer_alle() returns boolean language sql immutable set search_path to 'public' as $$ select false $$;
-- Minuten je Klasse: gesamt = Dauer der Testfahrt, fahrzeit = davon reine Fahrzeit. Andere Klassen folgen später.
create or replace function public.pruefungs_testfahrt_regeln() returns jsonb language sql immutable set search_path to 'public'
as $$ select '{"B": {"gesamt": 50, "fahrzeit": 25}, "BE": {"gesamt": 50, "fahrzeit": 25}}'::jsonb $$;

-- Aufbewahrung des unterschriebenen Nachweises in vollen Jahren nach dem Jahr der Fahrt (noch zu prüfen, siehe oben)
create or replace function public.pruefungs_testfahrt_jahre() returns integer language sql immutable set search_path to 'public' as $$ select 5 $$;

create table if not exists public.pruefungs_testfahrten (
  id uuid primary key,                            -- vom Gerät: nochmal senden legt nichts doppelt an
  fahrschule_id uuid not null references public.fahrschulen(id) on delete restrict,
  schueler_id text not null,                      -- bewusst ohne Fremdschlüssel: der Nachweis überlebt das Löschen des Schülers
  schueler_name text not null,
  fahrlehrer_id uuid not null,                    -- ebenso ohne Fremdschlüssel
  fahrlehrer_name text not null,
  klasse text not null check (length(klasse) between 1 and 10),
  beginn timestamptz not null,
  ende timestamptz not null,
  dauer_s integer not null check (dauer_s between 0 and 14400),  -- gefahrene Zeit ohne Pausen
  soll_min integer not null,                      -- Regel am Tag des Speicherns
  fahrzeit_min integer not null,
  eintraege jsonb not null default '[]'::jsonb check (jsonb_typeof(eintraege) = 'array' and jsonb_array_length(eintraege) <= 300),
  ergebnis text not null check (ergebnis in ('runde', 'reif')),
  fahrzeit_ok boolean not null default false,     -- Fahrlehrer bestätigt: Mindest-Fahrzeit erreicht
  fahrten text check (fahrten in ('ja', 'entfaellt')),            -- Überland, Autobahn, Dunkelheit gefahren; entfällt bei Umschreibung
  unterschrift_lehrer text,
  unterschrift_schueler text,
  gespeichert_am timestamptz not null default now(),
  constraint ptf_zeit check (ende > beginn),
  constraint ptf_reif check (ergebnis = 'runde' or (fahrzeit_ok and fahrten is not null and unterschrift_lehrer is not null and unterschrift_schueler is not null and dauer_s >= soll_min * 60))
);
create index if not exists ptf_schueler on public.pruefungs_testfahrten (schueler_id, beginn desc);
create index if not exists ptf_fahrschule on public.pruefungs_testfahrten (fahrschule_id, beginn desc);
alter table public.pruefungs_testfahrten enable row level security;
revoke all on public.pruefungs_testfahrten from public, anon, authenticated;
grant select on public.pruefungs_testfahrten to authenticated; -- schreiben nur über die Funktionen unten

-- Lesen: wer die Fahrt gemacht hat, wer den Schüler gerade hat, Büro und Leitung der Fahrschule, Super-Admin. Nur aktive Konten.
create or replace function public.pruefungs_testfahrt_lesbar(p_fs uuid, p_lehrer uuid, p_schueler text) returns boolean
 language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(public.zm_darf(p_fs), false) or exists (
    select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true) and p.fahrschule_id = p_fs and p.rolle in ('fahrlehrer', 'fahrschule_admin')
       and (p.id = p_lehrer or exists (select 1 from public.schueler s where s.id = p_schueler and s.fahrlehrer_id = p.id)));
$function$;
drop policy if exists "Pruefungstestfahrten lesen" on public.pruefungs_testfahrten;
create policy "Pruefungstestfahrten lesen" on public.pruefungs_testfahrten for select to authenticated
  using (public.pruefungs_testfahrt_lesbar(fahrschule_id, fahrlehrer_id, schueler_id));

create or replace function public.pruefungs_testfahrt_fest() returns trigger language plpgsql set search_path to 'public'
as $function$ begin raise exception 'Eine gespeicherte Prüfungstestfahrt kann nicht mehr geändert werden.' using errcode = '22023'; end $function$;
drop trigger if exists trg_ptf_fest on public.pruefungs_testfahrten;
create trigger trg_ptf_fest before update on public.pruefungs_testfahrten for each row execute function public.pruefungs_testfahrt_fest();

-- Für die App: darf dieses Konto, und welche Dauer gilt gerade?
create or replace function public.pruefungs_testfahrt_stand() returns jsonb
 language sql stable security definer set search_path to 'public'
as $function$ select jsonb_build_object('an', public.pruefungs_testfahrt_fuer_alle() or coalesce(public.is_super_admin(auth.uid()), false), 'regeln', public.pruefungs_testfahrt_regeln(), 'jahre', public.pruefungs_testfahrt_jahre()) $function$;

create or replace function public.pruefungs_testfahrt_speichern(p jsonb) returns jsonb
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  ich public.profiles; s public.schueler; da public.pruefungs_testfahrten; regel jsonb; x jsonb;
  v_id uuid; v_von timestamptz; v_bis timestamptz; v_s integer; v_erg text; v_reif boolean;
  bild constant text := '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$';
begin
  select * into ich from public.profiles where id = auth.uid() and coalesce(aktiv, true) and rolle in ('fahrlehrer', 'fahrschule_admin', 'super_admin');
  if not found then raise exception 'Prüfungstestfahrten speichert nur der Fahrlehrer.' using errcode = '42501'; end if;
  if not (public.pruefungs_testfahrt_fuer_alle() or ich.rolle = 'super_admin') then raise exception 'Die Prüfungstestfahrt ist noch nicht freigegeben.' using errcode = '42501'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Die Prüfungstestfahrt ist nicht vollständig.' using errcode = '22023'; end if;
  begin
    v_id := (p ->> 'id')::uuid; v_von := (p ->> 'beginn')::timestamptz; v_bis := (p ->> 'ende')::timestamptz; v_s := (p ->> 'dauer_s')::integer;
  exception when others then raise exception 'Die Prüfungstestfahrt ist nicht vollständig.' using errcode = '22023'; end;
  v_erg := p ->> 'ergebnis'; v_reif := v_erg = 'reif';
  if v_id is null or v_von is null or v_bis is null or v_s is null or coalesce(v_erg, '') not in ('runde', 'reif') then
    raise exception 'Die Prüfungstestfahrt ist nicht vollständig.' using errcode = '22023'; end if;

  -- Nochmal gesendet (Antwort kam nicht an): nichts doppelt
  select * into da from public.pruefungs_testfahrten where id = v_id;
  if found then
    if da.fahrlehrer_id <> ich.id or da.schueler_id is distinct from p ->> 'schueler_id' or da.ergebnis <> v_erg then raise exception 'Diese Prüfungstestfahrt gibt es schon.' using errcode = '22023'; end if;
    return jsonb_build_object('ok', true, 'id', v_id, 'neu', false);
  end if;
  -- gelöscht und danach von einem zweiten Gerät noch einmal gesendet: bleibt gelöscht
  if exists (select 1 from public.aenderungsprotokoll a where a.tabelle = 'pruefungs_testfahrten' and a.datensatz_id = v_id::text and a.feld = 'endgueltig_geloescht') then
    return jsonb_build_object('ok', true, 'id', v_id, 'neu', false, 'geloescht', true); end if;

  select * into s from public.schueler where id = p ->> 'schueler_id';
  -- eigener Code: Der Schüler kann offline neu angelegt und noch unterwegs sein, die App versucht es dann später wieder
  if not found then raise exception 'Den Schüler gibt es im Büro (noch) nicht.' using errcode = 'P0002'; end if;
  -- Vertretung ist erlaubt: jeder Fahrlehrer derselben Fahrschule
  if s.fahrschule_id is null or (ich.rolle <> 'super_admin' and s.fahrschule_id is distinct from ich.fahrschule_id) then raise exception 'Dieser Schüler gehört nicht zu deiner Fahrschule.' using errcode = '42501'; end if;
  regel := public.pruefungs_testfahrt_regeln() -> (p ->> 'klasse');
  if regel is null then raise exception 'Für diese Klasse gibt es die Prüfungstestfahrt noch nicht.' using errcode = '22023'; end if;
  if v_bis <= v_von or v_bis > now() + interval '10 minutes' or v_von < now() - interval '60 days' or v_s < 0 or v_s > 14400 or v_s > extract(epoch from v_bis - v_von) + 5 then
    raise exception 'Bitte die Uhrzeit am Handy prüfen.' using errcode = '22007'; end if;

  if jsonb_typeof(p -> 'eintraege') is distinct from 'array' or jsonb_array_length(p -> 'eintraege') > 300 then raise exception 'Die Einträge der Fahrt sind ungültig.' using errcode = '22023'; end if;
  for x in select * from jsonb_array_elements(p -> 'eintraege') loop
    if jsonb_typeof(x) <> 'object' or jsonb_typeof(x -> 's') is distinct from 'number' or (x ->> 's')::numeric not between 0 and v_s + 5
       or coalesce(x ->> 'k', '') not in ('beo', 'pos', 'tem', 'ver', 'bed', 'gut', 'stop')
       or (x ? 'e' and (jsonb_typeof(x -> 'e') <> 'boolean' or x ->> 'k' in ('gut', 'stop')))
       or exists (select 1 from jsonb_object_keys(x) k where k not in ('s', 'k', 'e')) then
      raise exception 'Die Einträge der Fahrt sind ungültig.' using errcode = '22023'; end if;
  end loop;

  if v_reif then
    if v_s < (regel ->> 'gesamt')::integer * 60 then raise exception 'Die Testfahrt muss mindestens % Minuten dauern.', regel ->> 'gesamt' using errcode = '22023'; end if;
    if p -> 'fahrzeit_ok' is distinct from 'true'::jsonb then raise exception 'Bitte die reine Fahrzeit bestätigen.' using errcode = '22023'; end if;
    if coalesce(p ->> 'fahrten', '') not in ('ja', 'entfaellt') then raise exception 'Bitte bestätigen, dass Überland, Autobahn und Dunkelheit gefahren sind.' using errcode = '22023'; end if;
    if coalesce(p ->> 'unterschrift_lehrer', '') !~ bild or coalesce(p ->> 'unterschrift_schueler', '') !~ bild
       or length(p ->> 'unterschrift_lehrer') > 200000 or length(p ->> 'unterschrift_schueler') > 200000 then raise exception 'Es fehlt eine Unterschrift.' using errcode = '22023'; end if;
  end if;

  insert into public.pruefungs_testfahrten (id, fahrschule_id, schueler_id, schueler_name, fahrlehrer_id, fahrlehrer_name, klasse, beginn, ende, dauer_s, soll_min, fahrzeit_min, eintraege, ergebnis,
      fahrzeit_ok, fahrten, unterschrift_lehrer, unterschrift_schueler)
  values (v_id, s.fahrschule_id, s.id, coalesce(nullif(btrim(s.name), ''), 'Ohne Namen'), ich.id, coalesce(nullif(btrim(ich.name), ''), 'Fahrlehrer'), p ->> 'klasse', v_von, v_bis, v_s,
      (regel ->> 'gesamt')::integer, (regel ->> 'fahrzeit')::integer, p -> 'eintraege', v_erg, v_reif, case when v_reif then p ->> 'fahrten' end,
      case when v_reif then p ->> 'unterschrift_lehrer' end, case when v_reif then p ->> 'unterschrift_schueler' end)
  on conflict (id) do nothing;
  return jsonb_build_object('ok', true, 'id', v_id, 'neu', true);
end $function$;

-- Nur „Noch eine Runde“: sofort und endgültig. Die Spur (ohne Inhalte) sorgt dafür, dass auch eine alte Sicherung sie nicht zurückholt.
create or replace function public.pruefungs_testfahrt_loeschen(p_id uuid) returns boolean
 language plpgsql security definer set search_path to 'public'
as $function$
declare t public.pruefungs_testfahrten;
begin
  select * into t from public.pruefungs_testfahrten where id = p_id for update;
  if not found then return false; end if;
  if not (coalesce(public.zm_darf(t.fahrschule_id), false) or exists (select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true) and p.id = t.fahrlehrer_id and p.fahrschule_id = t.fahrschule_id and p.rolle in ('fahrlehrer', 'fahrschule_admin'))) then
    raise exception 'Diese Testfahrt darfst du nicht löschen.' using errcode = '42501'; end if;
  if t.ergebnis <> 'runde' then raise exception 'Ein unterschriebener Nachweis muss % Jahre bleiben und kann nicht gelöscht werden.', public.pruefungs_testfahrt_jahre() using errcode = '22023'; end if;
  delete from public.pruefungs_testfahrten where id = p_id;
  insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, geaendert_von, grund)
  values (t.fahrschule_id, 'pruefungs_testfahrten', p_id::text, 'endgueltig_geloescht', auth.uid(), 'Testfahrt ohne Nachweis gelöscht');
  return true;
end $function$;

-- Schüler endgültig gelöscht: Testfahrten ohne Nachweis gehen mit
create or replace function public.pruefungs_testfahrt_schueler_weg() returns trigger
 language plpgsql security definer set search_path to 'public'
as $function$ begin delete from public.pruefungs_testfahrten where schueler_id = old.id and ergebnis = 'runde'; return null; end $function$;
drop trigger if exists trg_ptf_schueler_weg on public.schueler;
create trigger trg_ptf_schueler_weg after delete on public.schueler for each row execute function public.pruefungs_testfahrt_schueler_weg();

-- Täglich: 1. Aufbewahrung vorbei (volle Jahre nach dem Jahr der Fahrt) und der Schüler ist nicht mehr in Ausbildung.
-- 2. Fahrt ohne Nachweis, deren Schüler es nicht mehr gibt (käme nur über eine alte Sicherung zurück).
create or replace function public.pruefungs_testfahrten_aufraeumen() returns integer
 language plpgsql security definer set search_path to 'public'
as $function$
declare n integer;
begin
  delete from public.pruefungs_testfahrten t
   where (t.ende at time zone 'Europe/Berlin' < date_trunc('year', now() at time zone 'Europe/Berlin') - make_interval(years => public.pruefungs_testfahrt_jahre())
          and not exists (select 1 from public.schueler s where s.id = t.schueler_id and s.status = 'aktiv'))
      or (t.ergebnis = 'runde' and not exists (select 1 from public.schueler s where s.id = t.schueler_id));
  get diagnostics n = row_count; return n;
end $function$;

revoke all on function public.pruefungs_testfahrt_fuer_alle(), public.pruefungs_testfahrt_regeln(), public.pruefungs_testfahrt_jahre(), public.pruefungs_testfahrt_lesbar(uuid, uuid, text), public.pruefungs_testfahrt_fest(), public.pruefungs_testfahrt_stand(),
  public.pruefungs_testfahrt_speichern(jsonb), public.pruefungs_testfahrt_loeschen(uuid), public.pruefungs_testfahrt_schueler_weg(), public.pruefungs_testfahrten_aufraeumen() from public, anon, authenticated;
grant execute on function public.pruefungs_testfahrt_lesbar(uuid, uuid, text), public.pruefungs_testfahrt_stand(), public.pruefungs_testfahrt_speichern(jsonb), public.pruefungs_testfahrt_loeschen(uuid) to authenticated;

do $cron$
begin
  if to_regnamespace('cron') is null then raise notice 'T1: pg_cron fehlt – kein Zeitplan'; return; end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'pruefungs-testfahrten-aufraeumen';
  perform cron.schedule('pruefungs-testfahrten-aufraeumen', '47 3 * * *', 'select public.pruefungs_testfahrten_aufraeumen()');
end $cron$;

-- Wird 20261223_r4_d_01 je noch einmal eingespielt, danach auch diese Datei (R4 D schreibt w24_backup_inhalt neu).
-- Wird DIESE Datei noch einmal eingespielt: danach immer t2_01, t3_01, 20261225_t4_01 und 20261225_t5_01, in dieser Reihenfolge (sonst gilt die alte Löschfrist, Fahrten mit Stellen werden abgelehnt und Orte bleiben aus) und den Schalter pruefungs_testfahrt_fuer_alle() prüfen, er steht dann wieder auf aus.
-- ===== Sicherung (W24): nur anhängen; Unterschriften in den geschützten Teil; Gelöschtes kommt nicht zurück =====
do $w24$
declare d text; privat text[]; alt text := '''fahrzeug_eintraege''] loop'; anker text := '  return jsonb_build_object(''tabellen'', tab, ''pruefsumme_ok'', ok);';
begin
  if to_regprocedure('public.w24_tabellen_liste()') is null or to_regprocedure('public.w24_privat_tabellen()') is null then raise notice 'T1: Sicherung (W24) fehlt'; return; end if;
  select array_agg(distinct x order by x) into privat from unnest(public.w24_privat_tabellen() || array['pruefungs_testfahrten']) x;
  execute format('create or replace function public.w24_privat_tabellen() returns text[] language sql immutable set search_path to ''public'' as %L', format('select %L::text[]', privat));
  d := pg_get_functiondef('public.w24_tabellen_liste()'::regprocedure);
  if strpos(d, '''pruefungs_testfahrten''') = 0 then
    if d !~* '\mvalues\s*\(' then raise exception 'T1: w24_tabellen_liste hat eine unerwartete Form'; end if;
    execute regexp_replace(d, '\mvalues\s*\(', E'values\n    (91, ''pruefungs_testfahrten'', ''fs'', ''fahrschule_id'', ''anhaengen''),\n    (', 'i');
  end if;
  if to_regprocedure('public.w24_endgueltig_weg(text,jsonb)') is null then return; end if;
  d := pg_get_functiondef('public.w24_backup_inhalt(uuid)'::regprocedure);
  if strpos(d, '''pruefungs_testfahrten''') = 0 then
    if (length(d) - length(replace(d, alt, ''))) / length(alt) <> 1 then raise exception 'T1: w24_backup_inhalt hat eine unerwartete Form'; end if;
    -- Gelöschtes bleibt weg. Dazu: Eine Fahrt ohne Nachweis kommt nur zurück, wenn es ihren Schüler gibt oder er in dieser Sicherung steht.
    d := replace(d, alt, '''fahrzeug_eintraege'', ''pruefungs_testfahrten''] loop');
    if (length(d) - length(replace(d, anker, ''))) / length(anker) <> 1 then raise exception 'T1: w24_backup_inhalt (Ende) hat eine unerwartete Form'; end if;
    execute replace(d, anker, $neu$  if tab ? 'pruefungs_testfahrten' then
    tab := tab || jsonb_build_object('pruefungs_testfahrten', (select coalesce(jsonb_agg(z.t order by z.nr), '[]'::jsonb)
      from jsonb_array_elements(tab -> 'pruefungs_testfahrten') with ordinality z(t, nr)
     where z.t ->> 'ergebnis' = 'reif' or exists (select 1 from public.schueler s where s.id = z.t ->> 'schueler_id')
        or exists (select 1 from jsonb_array_elements(coalesce(tab -> 'schueler', '[]')) s where s ->> 'id' = z.t ->> 'schueler_id')));
  end if; -- T1
$neu$ || anker);
  end if;
end $w24$;
commit;
notify pgrst, 'reload schema';

-- Prüf-Abfrage: Tabelle da, RLS an, 1 Regel, niemand schreibt direkt, Schalter aus
select to_regclass('public.pruefungs_testfahrten') is not null as tabelle,
       (select relrowsecurity from pg_class where oid = 'public.pruefungs_testfahrten'::regclass) as rls,
       (select count(*) from pg_policies where schemaname = 'public' and tablename = 'pruefungs_testfahrten')::int as regeln,
       has_table_privilege('authenticated', 'public.pruefungs_testfahrten', 'insert') as muss_false_sein,
       has_table_privilege('anon', 'public.pruefungs_testfahrten', 'select') as anon_false,
       public.pruefungs_testfahrt_fuer_alle() as fuer_alle;
