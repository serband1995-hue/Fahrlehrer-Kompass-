-- Prüfungstestfahrt, Teil 3 (24.12.2026): 1. Der Fahrlehrer sieht, ob die Leitung bestätigt oder zurückgezogen hat. 2. Die Frist stimmt auch, wenn die Akte weg ist.
-- Setzt 20261224_t1_01 und 20261224_t2_01 voraus. Projekt: oectrvkjunntzsggyhxv (Kompass). NIE im Akademie-Projekt ausführen. Wiederholbar. Rückweg: supabase/rueckweg/20261224_t3_01_rueckweg.sql
-- Der Schalter pruefungs_testfahrt_fuer_alle() bleibt hier unberührt: Die Freigabe ist ein eigener Schritt.
-- Wird t1_01 oder t2_01 je noch einmal eingespielt, danach immer auch diese Datei (sie setzen Aufräumen und Auslöser auf ihren Stand zurück).
begin;
set local lock_timeout = '5s'; -- schueler ist die meistbenutzte Tabelle: lieber abbrechen und noch einmal, als alle warten lassen
do $$ begin
  if to_regclass('public.pruefungsreife_bestaetigungen') is null then raise exception 'T3: zuerst 20261224_t1_01 und 20261224_t2_01 einspielen'; end if;
end $$;

-- ===== 1. Für die App: Stand der Leitung je unterschriebener Testfahrt =====
-- Bewusst eine Funktion statt einer breiteren Lese-Regel: Die Tabelle enthält Geburtsdatum und Pflichtfahrten, die der Fahrlehrer hier nicht braucht.
-- Wer: genau die, die die Testfahrt selbst lesen dürfen (pruefungs_testfahrt_lesbar). Kein Name, nur „die Leitung“.
-- stand: bestaetigt | zurueck | offen (noch zu bestätigen) | null (nichts mehr zu bestätigen: Archiv, Prüfung bestanden, Akte weg)
-- laufend: Der Schüler ist hier noch in Ausbildung und hat die Prüfung noch nicht bestanden. Nur dann bittet die App, das mit der Leitung zu klären.
create or replace function public.pruefungsreife_stand(p_schueler text)
 returns table (testfahrt_id uuid, stand text, am timestamptz, grund text, laufend boolean)
 language sql stable security definer set search_path to 'public'
as $function$
  select t.id,
         case when b.id is null then case when s.id is not null then 'offen' end when b.zurueck_am is null then 'bestaetigt' else 'zurueck' end,
         coalesce(b.zurueck_am, b.bestaetigt_am), b.zurueck_grund, s.id is not null
    from public.pruefungs_testfahrten t
    left join lateral (select x.* from public.pruefungsreife_bestaetigungen x where x.testfahrt_id = t.id
                        order by (x.zurueck_am is null) desc, x.zurueck_am desc limit 1) b on true
    left join public.schueler s on s.id = t.schueler_id and s.fahrschule_id = t.fahrschule_id and s.status = 'aktiv' and s.inaktiv_seit is null
          and (s.praxis_bestanden_am is null or s.praxis_bestanden_am < (t.beginn at time zone 'Europe/Berlin')::date)
   where t.schueler_id = p_schueler and t.ergebnis = 'reif' and public.pruefungs_testfahrt_lesbar(t.fahrschule_id, t.fahrlehrer_id, t.schueler_id);
$function$;
revoke all on function public.pruefungsreife_stand(text) from public, anon, authenticated;
grant execute on function public.pruefungsreife_stand(text) to authenticated;

-- ===== 2. Ende der Ausbildung am Nachweis merken, bevor es mit der Akte verschwindet =====
-- Leer erlaubt und ohne Vorgabe: Eine alte Sicherung kennt die Spalte nicht und muss trotzdem zurückkommen können.
alter table public.pruefungs_testfahrten add column if not exists ausbildung_ende date;

-- Fest bleibt fest. Einzige Ausnahme: dieses Datum, und nur nach hinten.
create or replace function public.pruefungs_testfahrt_fest() returns trigger language plpgsql set search_path to 'public'
as $function$ begin
  if (to_jsonb(new) - 'ausbildung_ende') is distinct from (to_jsonb(old) - 'ausbildung_ende') or new.ausbildung_ende is null or new.ausbildung_ende < old.ausbildung_ende then
    raise exception 'Eine gespeicherte Prüfungstestfahrt kann nicht mehr geändert werden.' using errcode = '22023'; end if;
  return new;
end $function$;

-- Hebt diese „Noch eine Runde“ eine ältere, noch gültig bestätigte Fahrt auf? Dann muss sie bleiben: Ohne sie sähe die alte Bestätigung wieder gültig aus und wäre druckbar.
create or replace function public.pruefungs_testfahrt_hebt_auf(p_schueler text, p_fs uuid, p_klasse text, p_beginn timestamptz) returns boolean
 language sql stable security definer set search_path to 'public'
as $function$
  select exists (select 1 from public.pruefungs_testfahrten r join public.pruefungsreife_bestaetigungen b on b.testfahrt_id = r.id and b.zurueck_am is null
                  where r.schueler_id = p_schueler and r.fahrschule_id = p_fs and r.klasse = p_klasse and r.ergebnis = 'reif' and r.beginn < p_beginn);
$function$;

-- Von Hand löschen (Fassung aus Teil 1, dazu die Prüfung oben): Sonst gälte die alte Bestätigung wieder, ohne dass die Leitung es merkt.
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
  if public.pruefungs_testfahrt_hebt_auf(t.schueler_id, t.fahrschule_id, t.klasse, t.beginn) then raise exception 'Diese Testfahrt hebt eine Bestätigung der Leitung auf. Zuerst muss die Leitung die Bestätigung zurückziehen.' using errcode = '22023'; end if;
  delete from public.pruefungs_testfahrten where id = p_id;
  insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, geaendert_von, grund)
  values (t.fahrschule_id, 'pruefungs_testfahrten', p_id::text, 'endgueltig_geloescht', auth.uid(), 'Testfahrt ohne Nachweis gelöscht');
  return true;
end $function$;

-- Akte gelöscht, als gelöscht markiert oder in einer anderen Fahrschule: Tag merken, an dem die Ausbildung hier endete.
-- Bestandene Praxis (nicht aus einer früheren Klasse), sonst Tag des Archivs, sonst heute. Eine Funktion für beide Auslöser: Spielt jemand t1_01 allein ein, klemmt danach kein Speichern am Schüler.
create or replace function public.pruefungs_testfahrt_schueler_weg() returns trigger
 language plpgsql security definer set search_path to 'public'
as $function$
declare heute constant date := (now() at time zone 'Europe/Berlin')::date;
begin
  if tg_op = 'DELETE' then 
    delete from public.pruefungs_testfahrten t where t.schueler_id = old.id and t.ergebnis = 'runde' and not public.pruefungs_testfahrt_hebt_auf(t.schueler_id, t.fahrschule_id, t.klasse, t.beginn); end if;
  update public.pruefungs_testfahrten t
     set ausbildung_ende = greatest(t.ausbildung_ende, case when t.ergebnis = 'runde' then case when old.status = 'geloescht' then coalesce(t.ausbildung_ende, heute) else heute end -- hier zählt nur der Tag des Löschens (30 Tage, siehe Aufräumen c), auch beim zweiten Mal
                                                       when old.praxis_bestanden_am >= (t.ende at time zone 'Europe/Berlin')::date then least(old.praxis_bestanden_am, heute) -- Tippfehler wie 2206: das Datum geht nur nach hinten, also höchstens heute
                                                       when old.status = 'geloescht' and t.ausbildung_ende is not null then t.ausbildung_ende -- schon gemerkt: spätes Löschen verlängert nichts
                                                       else least(coalesce(old.inaktiv_seit, heute), heute) end)
   where t.schueler_id = old.id and t.fahrschule_id = old.fahrschule_id;
  return null;
end $function$;
drop trigger if exists trg_ptf_schueler_weg on public.schueler;
create trigger trg_ptf_schueler_weg after delete on public.schueler for each row execute function public.pruefungs_testfahrt_schueler_weg();
drop trigger if exists trg_ptf_schueler_wechsel on public.schueler;
create trigger trg_ptf_schueler_wechsel after update of fahrschule_id, status on public.schueler for each row
  when (old.fahrschule_id is distinct from new.fahrschule_id or (new.status = 'geloescht' and old.status is distinct from 'geloescht'))
  execute function public.pruefungs_testfahrt_schueler_weg();

-- Täglich (Zeitplan aus Teil 1, 03:47). Ersetzt die Fassung aus Teil 2:
-- a) Zweites Netz: Akte weg und kein Datum gemerkt (das Zurücksetzen aus einer Sicherung schaltet Auslöser ab): heute eintragen. Lieber etwas zu lang als zu kurz.
-- b) Frist wie in Teil 2, dazu das gemerkte Datum. „Fährt noch“ gilt nur für die Fahrschule des Nachweises.
-- c) „Noch eine Runde“ ohne Akte: sofort, wenn der Schüler ganz weg ist; sonst nach 30 Tagen (ein zweites Handy kann „gelöscht“ wieder auf „aktiv“ setzen). Außer sie hebt eine Bestätigung auf.
-- d) Je gelöschter Fahrt eine Spur ohne Inhalte: Sie kommt dann weder aus einer alten Sicherung noch von einem zweiten Handy zurück.
create or replace function public.pruefungs_testfahrten_aufraeumen() returns integer
 language plpgsql security definer set search_path to 'public'
as $function$
declare n integer; heute constant date := (now() at time zone 'Europe/Berlin')::date;
begin
  update public.pruefungs_testfahrten t set ausbildung_ende = heute
   where t.ausbildung_ende is null and not exists (select 1 from public.schueler s where s.id = t.schueler_id and s.fahrschule_id = t.fahrschule_id and s.status is distinct from 'geloescht');
  with weg as (delete from public.pruefungs_testfahrten t
   where not (t.ergebnis = 'runde' and public.pruefungs_testfahrt_hebt_auf(t.schueler_id, t.fahrschule_id, t.klasse, t.beginn)) -- geht erst nach dem Nachweis, den sie aufhebt
     and ((greatest(t.ausbildung_ende, (t.ende at time zone 'Europe/Berlin')::date, (select max((x.ende at time zone 'Europe/Berlin')::date) from public.pruefungs_testfahrten x where x.schueler_id = t.schueler_id and x.fahrschule_id = t.fahrschule_id),
                   (select max((b.bestaetigt_am at time zone 'Europe/Berlin')::date) from public.pruefungsreife_bestaetigungen b where b.schueler_id = t.schueler_id and b.fahrschule_id = t.fahrschule_id),
                   (select case when s.praxis_bestanden_am >= (t.ende at time zone 'Europe/Berlin')::date then s.praxis_bestanden_am else s.inaktiv_seit end from public.schueler s where s.id = t.schueler_id and s.fahrschule_id = t.fahrschule_id))
            < (date_trunc('year', now() at time zone 'Europe/Berlin') - make_interval(years => public.pruefungs_testfahrt_jahre()))::date
          and not exists (select 1 from public.schueler s where s.id = t.schueler_id and s.fahrschule_id = t.fahrschule_id and s.status = 'aktiv' and s.inaktiv_seit is null))
      or (t.ergebnis = 'runde' and (not exists (select 1 from public.schueler s where s.id = t.schueler_id)
          or (t.ausbildung_ende < heute - 30 and not exists (select 1 from public.schueler s where s.id = t.schueler_id and s.fahrschule_id = t.fahrschule_id and s.status is distinct from 'geloescht')))))
   returning t.id, t.fahrschule_id)
  insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, grund)
  select w.fahrschule_id, 'pruefungs_testfahrten', w.id::text, 'endgueltig_geloescht', 'Aufbewahrung vorbei' from weg w;
  get diagnostics n = row_count; return n;
end $function$;
revoke all on function public.pruefungs_testfahrt_hebt_auf(text, uuid, text, timestamptz), public.pruefungs_testfahrt_fest(), public.pruefungs_testfahrt_schueler_weg(), public.pruefungs_testfahrten_aufraeumen() from public, anon, authenticated;

commit;
notify pgrst, 'reload schema';

-- Prüf-Abfrage
select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'pruefungs_testfahrten' and column_name = 'ausbildung_ende') as spalte,
       has_function_privilege('authenticated', 'public.pruefungsreife_stand(text)', 'execute') as app_darf,
       has_function_privilege('anon', 'public.pruefungsreife_stand(text)', 'execute') as anon_false,
       (select count(*) from pg_trigger where tgrelid = 'public.schueler'::regclass and tgname in ('trg_ptf_schueler_weg', 'trg_ptf_schueler_wechsel'))::int as ausloeser,
       has_table_privilege('authenticated', 'public.pruefungs_testfahrten', 'update') as muss_false_sein;
