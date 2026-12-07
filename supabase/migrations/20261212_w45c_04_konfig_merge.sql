-- W45c_04 (07.12.2026) · Einstellungen der Fahrschule: nur geänderte Schlüssel schreiben (Fund 26 der Fehlersuche W45).
--
-- Vorher (buero-einstellungen.js konfigSpeichern): fahrschulen.konfiguration lesen, im Browser ergänzen, ganz zurückschreiben.
-- Speichert ein zweiter PC zwischen Lesen und Schreiben einen anderen Schlüssel, ging dieser verloren.
-- Jetzt: fahrschule_konfig_setzen(p_fahrschule, p_werte) fügt die übergebenen Schlüssel in EINEM Schritt ein
--   (konfiguration = coalesce(konfiguration, '{}') || p_werte) und liefert die ganze neue Konfiguration.
-- Rechte: SECURITY INVOKER – es gelten genau die Regeln (RLS) der Tabelle fahrschulen wie beim bisherigen update().
--   Darf der Aufrufer die Zeile nicht ändern, kommt null zurück (die Seite meldet „keine Berechtigung“).
--   p_werte muss ein JSON-Objekt mit 1–20 Schlüsseln sein; Schlüssel werden nur ersetzt, nie gelöscht.
-- App/Büro ohne diese Migration: konfigSpeichern merkt, dass die Funktion fehlt, und speichert wie bisher.
-- Wiederholbar (create or replace). Rückweg: supabase/rueckweg/20261212_w45c_04_rueckweg.sql
begin;

create or replace function public.fahrschule_konfig_setzen(p_fahrschule uuid, p_werte jsonb)
 returns jsonb language plpgsql security invoker set search_path to 'public'
as $function$
declare neu jsonb;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet.' using errcode = '42501'; end if;
  if p_werte is null or jsonb_typeof(p_werte) <> 'object' or p_werte = '{}'::jsonb
     or (select count(*) from jsonb_object_keys(p_werte)) > 20 then
    raise exception 'Einstellungen: ungültige Werte.' using errcode = '22023';
  end if;
  update public.fahrschulen set konfiguration = coalesce(konfiguration, '{}'::jsonb) || p_werte
   where id = p_fahrschule
  returning konfiguration into neu;
  return neu;   -- null = keine Zeile geändert (fremde Fahrschule oder keine Berechtigung)
end;
$function$;
revoke all on function public.fahrschule_konfig_setzen(uuid, jsonb) from public, anon;
grant execute on function public.fahrschule_konfig_setzen(uuid, jsonb) to authenticated;

commit;

-- Prüf-Abfrage: Funktion da, invoker, anon ohne Recht
select
  (select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and proname = 'fahrschule_konfig_setzen') as funktion,
  (select not prosecdef from pg_proc where pronamespace = 'public'::regnamespace and proname = 'fahrschule_konfig_setzen') as invoker,
  has_function_privilege('anon', 'public.fahrschule_konfig_setzen(uuid, jsonb)', 'EXECUTE') as fuer_anon;
