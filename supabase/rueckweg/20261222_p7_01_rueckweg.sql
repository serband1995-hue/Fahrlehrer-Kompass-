-- Rückweg zu 20261222_p7_01_papierkorb_7_tage.sql: wieder Frist je Fahrschule (7–90, Vorgabe 30), Archiv für gefahrene/unterschriebene Stunden.
-- Endgültig Gelöschtes kommt nicht zurück (nur über eine nächtliche Sicherung). Vorher die alte App-Version ausliefern.
-- Früher eingestellte Fristen (papierkorb.tage) kommen auch nicht zurück, es gilt wieder 30.
-- Die Edge Function dokumente-aufraeumen danach im Dashboard löschen. Das Vault-Geheimnis dokumente_cron_secret schadet nicht.
do $plan$
begin
  if to_regnamespace('cron') is null then return; end if;
  perform cron.unschedule(jobid) from cron.job where jobname in ('papierkorb-rest-leeren', 'dokumente-dateien-entfernen');
  perform cron.schedule('fahrstunden-endgueltig-entfernen', '17 3 * * *', $c$delete from public.kalender_termine where admin_entfernt_am < now() - interval '30 days'$c$);
end $plan$;
drop trigger if exists sd_datei_merken on public.schueler_dokumente;
drop function if exists public.sd_datei_merken();
drop table if exists public.sd_datei_muell;
drop function if exists public.papierkorb_rest_leeren();
drop function if exists public.anmeldungen_endgueltig_loeschen(uuid[]);
drop function if exists public.termine_endgueltig_weg(text[]);
drop trigger if exists trg_termin_aa_weg_bleibt_weg on public.kalender_termine;
drop function if exists public.termin_weg_bleibt_weg();
do $w24$
begin
  if to_regprocedure('public.w24_backup_inhalt(uuid)') is null then return; end if;
  execute $sql$
create or replace function public.w24_backup_inhalt(p_backup uuid)
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
  select jsonb_build_object(
    'tabellen', coalesce(b.daten -> 'tabellen', '{}'::jsonb) || coalesce(p.daten, '{}'::jsonb),
    'pruefsumme_ok', b.pruefsumme is not null
       and b.pruefsumme in (md5(b.daten::text || '|' || coalesce(p.daten, '{}'::jsonb)::text), case when p.backup_id is null then md5(b.daten::text) end))
  from public.fahrschule_backups b left join public.fahrschule_backups_privat p on p.backup_id = b.id
  where b.id = p_backup
$function$
  $sql$;
end $w24$;
drop function if exists public.termin_ist_endgueltig_weg(text);
create or replace function public.sd_nur_name_art_papierkorb() returns trigger
 language plpgsql set search_path to 'public'
as $function$
begin
  if new.id is distinct from old.id or new.fahrschule_id is distinct from old.fahrschule_id or new.schueler_id is distinct from old.schueler_id
     or new.pfad is distinct from old.pfad or new.mime is distinct from old.mime or new.groesse is distinct from old.groesse
     or new.erstellt_am is distinct from old.erstellt_am or new.erstellt_von is distinct from old.erstellt_von then
    raise exception 'Bei einem Dokument kann nur Name, Art und Papierkorb geändert werden.';
  end if;
  return new;
end $function$;
create or replace function public.anmeldungen_schutz() returns trigger
 language plpgsql set search_path to 'public' as $function$
begin
  -- Herkunft und Einwilligung sind fest; nur das Büro-Formular-Feld (Name, Kontakt, Klasse …) und der Status dürfen sich ändern
  new.fahrschule_id := old.fahrschule_id; new.eingegangen_am := old.eingegangen_am; new.datenschutz_am := old.datenschutz_am;
  if new.ip_hash is not null then new.ip_hash := old.ip_hash; end if; -- Wert festhalten, aber Leeren (Datensparsamkeit, anmeldung_ip_aufraeumen) bleibt erlaubt
  new.geaendert_am := now();
  return new;
end $function$;

drop function if exists public.termine_endgueltig_loeschen(text[]);
create or replace function public.papierkorb_leeren()
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  fs uuid;
  n integer := 0;
  r record;
begin
  if auth.uid() is not null then
    -- Aufruf aus der Büro-Seite: nur die eigene Fahrschule, nur Büro/Leitung/Super-Admin
    if not (is_buero(auth.uid()) or is_fahrschule_admin(auth.uid()) or is_super_admin(auth.uid())) then return 0; end if;
    fs := my_fahrschule_id();
    if fs is null then return 0; end if; -- ohne eigene Fahrschule (z. B. Super-Admin) leert nur der tägliche Zeitplan alle

  end if;
  -- Je Stunde einzeln: hängt noch etwas an einer Stunde (Fremdschlüssel), bleibt sie liegen, der Rest wird trotzdem leer
  for r in
    select t.id, t.fahrschule_id, t.datum, t.von, t.bis, f.tage from public.kalender_termine t
     cross join lateral (select public.fahrschule_einstellung_zahl(t.fahrschule_id, 'papierkorb.tage', 'tage', 30, 7, 90) as tage) f
     where t.geloescht
       and t.geloescht_am is not null
       and t.geloescht_am < now() - interval '7 days'   -- kürzeste erlaubte Frist (Index), genaue Frist je Fahrschule:
       and t.geloescht_am < now() - make_interval(days => f.tage)
       and jsonb_typeof(t.payload->'storno') is distinct from 'object'
       and coalesce(t.payload->>'signed', '') <> 'true'
       and jsonb_typeof(t.payload->'signaturUngueltig') is distinct from 'object'
       and (fs is null or t.fahrschule_id = fs)
     limit 5000
  loop
    begin
      delete from public.kalender_termine where id = r.id;
      if r.fahrschule_id is not null then
        insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
        values (r.fahrschule_id, 'kalender_termine', r.id, 'endgueltig_geloescht',
                coalesce(r.datum::text, '') || ' ' || coalesce(r.von, '') || '–' || coalesce(r.bis, ''), null, auth.uid(), null,
                'Papierkorb nach ' || r.tage || ' Tagen geleert');
      end if;
      n := n + 1;
    exception when foreign_key_violation then null;
    end;
  end loop;
  return n;
end $function$;

revoke all on function public.papierkorb_leeren() from public, anon;
grant execute on function public.papierkorb_leeren() to authenticated;

-- Ergebnis (erwartet: funktion_neu = true, frist_std = 30, rpc_offen_einst = false, anon_leert = false)
select position('papierkorb.tage' in pg_get_functiondef('public.papierkorb_leeren()'::regprocedure)) > 0 as funktion_neu,
       public.fahrschule_einstellung_zahl(null, 'papierkorb.tage', 'tage', 30, 7, 90) as frist_std,
       has_function_privilege('authenticated', 'public.fahrschule_einstellung_zahl(uuid,text,text,int,int,int)', 'execute') as rpc_offen_einst,
       has_function_privilege('anon', 'public.papierkorb_leeren()', 'execute') as anon_leert;
