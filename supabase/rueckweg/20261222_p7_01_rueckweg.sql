-- Rückweg zu 20261222_p7_01_papierkorb_7_tage.sql: wieder Frist je Fahrschule (7–90, Vorgabe 30), Archiv für gefahrene/unterschriebene Stunden.
-- Endgültig Gelöschtes kommt nicht zurück (nur über eine nächtliche Sicherung). Vorher die alte App-Version ausliefern.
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
