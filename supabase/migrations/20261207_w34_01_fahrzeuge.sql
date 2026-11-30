-- W34 Fahrzeuge für alle (🗣 Serband 29.11.2026):
--   „Alle Buchungen müssen für alle Fahrlehrer sichtbar sein. Damit falls mal ein Auto ausfällt wir gucken können,
--    ob Autos der anderen Kollegen frei sind und man diese benutzen kann. Dann müssen auch zu allen Autos Links erstellt werden.“
--   „In den Filtern der Kalender müssen alle Autos und alle Fahrlehrer zu sehen sein.“
--
-- 1) fahrschule_fahrzeuge.fahrlehrer_ids: welche Fahrlehrer fahren dieses Auto (mehrere möglich, z. B. Q2 Patrick + Rami).
--    Schreiben wie bisher nur Büro mit Verwalten-Recht, Leitung, Super-Admin (bestehende Regeln, keine neue Regel).
-- 2) fs_fahrzeug_belegung(von, bis): Belegung ALLER Termine der eigenen Fahrschule für jeden aktiven Zugang dieser Fahrschule.
--    Nur Zeit, Art, Auto, Fahrlehrer. KEINE Schülerspalten (schueler_id, interessent_*, payload, Notizen) und keine
--    Nur-Büro-Arten (W28). Höchstens 62 Tage je Aufruf. Die Tabellen-Regeln für kalender_termine bleiben unverändert:
--    ein Fahrlehrer liest die fremden Zeilen selbst weiterhin nicht.
-- 3) fahrzeug_buchung_info(fahrzeug_id): für die öffentliche Buchungsseite (ohne Anmeldung, Rolle anon).
--    Gibt nur Autoname, Typ und je zugeordnetem aktivem Fahrlehrer mit Buchungslink (nicht „ohne App“) den Vornamen und den Link-Namen (slug) zurück.
--    Der slug steht ohnehin in jedem Buchungslink des Fahrlehrers. Unbekanntes oder entferntes Auto → null.
-- Alle Funktionen SECURITY DEFINER mit fester search_path und eigener Prüfung. Einmal ausführbar und wiederholbar.
-- Rückweg: supabase/rueckweg/20261207_w34_01_rueckweg.sql
begin;

alter table public.fahrschule_fahrzeuge add column if not exists fahrlehrer_ids uuid[] not null default '{}';

create or replace function public.fs_fahrzeug_belegung(p_von date, p_bis date)
 returns table (id text, datum date, von text, bis text, art text, fahrzeug text, fahrlehrer_id uuid, fahrlehrer_name text, eigen boolean)
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
declare fs uuid := public.k6_meine_fahrschule();
begin
  if fs is null or p_von is null or p_bis is null or p_bis < p_von or p_bis - p_von > 62 then return; end if;
  return query
  select t.id::text, t.datum::date, t.von::text, t.bis::text, coalesce(t.art, 'fahrstunde')::text, nullif(btrim(t.fahrzeug), '')::text, t.fahrlehrer_id,
         case when t.fahrlehrer_id is null then null else coalesce(nullif(btrim(p.name), ''), split_part(p.email, '@', 1), 'Fahrlehrer') end,
         (t.fahrlehrer_id = auth.uid())
    from public.kalender_termine t
    left join public.profiles p on p.id = t.fahrlehrer_id
   where t.fahrschule_id = fs
     and not coalesce(t.geloescht, false)
     and t.admin_entfernt_am is null
     and t.datum between p_von and p_bis
     and nullif(btrim(t.von), '') is not null and nullif(btrim(t.bis), '') is not null
     and not public.termin_art_nur_buero(t.art)
     and coalesce(t.status, '') not in ('abgebrochen', 'storniert', 'abgesagt')
   order by t.datum, t.von
   limit 5000;
end;
$function$;
revoke all on function public.fs_fahrzeug_belegung(date, date) from public, anon;
grant execute on function public.fs_fahrzeug_belegung(date, date) to authenticated;

create or replace function public.fahrzeug_buchung_info(p_fahrzeug uuid)
 returns jsonb
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select jsonb_build_object(
           'fahrzeug', f.name,
           'typ', f.typ,
           'lehrer', coalesce((
             select jsonb_agg(jsonb_build_object('name', split_part(coalesce(nullif(btrim(p.name), ''), 'Fahrlehrer'), ' ', 1), 'slug', p.slug) order by p.name)
               from public.profiles p
              where p.id = any (f.fahrlehrer_ids)
                and p.fahrschule_id = f.fahrschule_id
                and coalesce(p.aktiv, true)
                and not coalesce(p.ohne_app, false) -- ohne App kein Kalender-Stand: online buchen geht bei ihnen nicht
                and coalesce(p.rolle, '') in ('fahrlehrer', 'fahrschule_admin', 'super_admin')
                and nullif(btrim(p.slug), '') is not null), '[]'::jsonb))
    from public.fahrschule_fahrzeuge f
   where f.id = p_fahrzeug and coalesce(f.aktiv, true)
$function$;
revoke all on function public.fahrzeug_buchung_info(uuid) from public;
grant execute on function public.fahrzeug_buchung_info(uuid) to anon, authenticated;

commit;

-- Prüf-Abfrage: Spalte 1, Funktionen 2
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'fahrschule_fahrzeuge' and column_name = 'fahrlehrer_ids') as spalte,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('fs_fahrzeug_belegung', 'fahrzeug_buchung_info')) as funktionen;
