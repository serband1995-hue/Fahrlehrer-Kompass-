-- =====================================================================================================================
-- W46 (Fund 8): Zurückholen „Alles auf diesen Stand setzen“ (Modus komplett) löscht keine Autos mehr.
-- Projekt: oectrvkjunntzsggyhxv (Kompass). NIE im Akademie-Projekt ausführen. Idempotent (create or replace).
-- NUR die Hauptsitzung spielt ein, nach Abnahme durch Fable (R558). Die App läuft auch ohne diese Datei weiter.
-- Rückweg: w24_fest_sql aus 20261204_w24_01_sicherung_vollstaendig.sql (Abschnitt 2, „WHERE-Teil Zeile ist fest“) erneut ausführen.
--
-- VORHER: fahrschule_fahrzeuge steht in der Sicherungsliste als Art „voll“. Im Modus komplett löschte das Zurückholen darum jedes
--   Auto, das nach der Sicherung angelegt wurde und nicht im Backup steht. Das widerspricht W44 („Autos werden NIE endgültig
--   gelöscht“) und löste die feste Verbindung kalender_termine.fahrzeug_id (Fremdschlüssel „on delete set null“) bei den Terminen,
--   die das Zurückholen nicht anfasst (gelaufene/unterschriebene Stunden, Storno). Die Verbindung selbst steht in der Sicherung
--   (fahrzeug_id wird mitgesichert und mit zurückgeschrieben); verloren ging sie nur über das gelöschte Auto.
-- JETZT: Autos zählen beim Zurückholen als „fest“ (wie Nachweis-Stunden): sie werden nie gelöscht und nie überschrieben.
--   Fehlt ein Auto der Sicherung, wird es wie bisher wieder eingefügt (beide Modi). Die Vorschau zählt abweichende Autos unter
--   „bleibt_fest“. Folge: Ein inzwischen umbenanntes Auto behält den neuen Namen (wichtig: die Termine tragen ihn mit, W44).
--   Sonst unverändert (nur diese eine Funktion; Tabellenliste, Vorschau und Zurückholen bleiben wie in W24/W27/W44).
-- =====================================================================================================================
begin;

create or replace function public.w24_fest_sql(p_tabelle text, p_alias text default 'z')
 returns text language plpgsql stable set search_path to 'public'
as $function$
begin
  -- W46: Autos werden nie endgültig gelöscht und beim Zurückholen nie geändert (fehlende werden eingefügt)
  if p_tabelle = 'fahrschule_fahrzeuge' then
    return 'true';
  end if;
  if p_tabelle = 'kalender_termine' then
    if to_regprocedure('public.termin_ist_nachweis(public.kalender_termine)') is not null then
      return format('(coalesce(jsonb_typeof(%1$I.payload -> ''storno'') = ''object'', false) or coalesce(public.termin_ist_nachweis(%1$I), false))', p_alias);
    end if;
    return format('coalesce(jsonb_typeof(%1$I.payload -> ''storno'') = ''object'', false)', p_alias);
  end if;
  return 'false';
end;
$function$;
revoke all on function public.w24_fest_sql(text, text) from public, anon, authenticated;

commit;

-- Prüf-Abfrage: autos_fest 'true', termine_fest ungleich 'false'
select public.w24_fest_sql('fahrschule_fahrzeuge', 'z') as autos_fest, public.w24_fest_sql('kalender_termine', 'z') as termine_fest;
