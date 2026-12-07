-- W45b Geld (Fehlersuche 06.12.2026, Fund 19): Verkäufe zählen im Monat, in dem sie BEZAHLT wurden.
-- Projekt: oectrvkjunntzsggyhxv (Kompass). NIE im Akademie-Projekt ausführen. Einmal ausführbar und wiederholbar.
--
-- VORHER: Das Büro nahm für „bezahlt im Monat“ die Spalte aktualisiert_am. Die ändert sich bei jeder späteren Änderung der Zeile,
--   dann rutscht ein Verkauf in einen anderen Monat.
-- JETZT:
-- 1) fahrschule_empfehlungen.bezahlt_am (timestamptz, darf leer sein).
-- 2) Die Datenbank setzt sie selbst (empfehlung_bezahlt_am, vor jedem Speichern, NACH empfehlung_schutz – Reihenfolge nach Namen):
--    Wechsel auf „bezahlt“ → jetzt; weg von „bezahlt“ → leer; bleibt „bezahlt“ → alter Wert (von außen nicht änderbar).
--    App und Büro schreiben die Spalte nie; alte Versionen laufen unverändert.
-- 3) Alte bezahlte Zeilen bekommen einmalig aktualisiert_am (so wie das Büro bisher gerechnet hat). Vor dem Auslöser, sonst
--    würde er den Wert gleich wieder auf den alten (leeren) setzen.
-- Lesen (buero.js vkBezahltAm): bezahlt_am, sonst aktualisiert_am. Ohne diese Datei rechnet das Büro wie bisher.
-- Rückweg: supabase/rueckweg/20261211_w45b_01_rueckweg.sql
begin;

alter table public.fahrschule_empfehlungen add column if not exists bezahlt_am timestamptz;

update public.fahrschule_empfehlungen
   set bezahlt_am = coalesce(aktualisiert_am, erstellt_am)
 where status = 'bezahlt' and bezahlt_am is null;

create or replace function public.empfehlung_bezahlt_am()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if new.status is distinct from 'bezahlt' then
    new.bezahlt_am := null;
  elsif tg_op = 'INSERT' or old.status is distinct from 'bezahlt' then
    new.bezahlt_am := now();
  else
    new.bezahlt_am := old.bezahlt_am;
  end if;
  return new;
end $function$;
revoke all on function public.empfehlung_bezahlt_am() from public, anon, authenticated;

-- „z“: nach trg_empfehlung_schutz (der bei Fahrlehrern den Status zurücksetzt)
drop trigger if exists trg_empfehlung_z_bezahlt_am on public.fahrschule_empfehlungen;
create trigger trg_empfehlung_z_bezahlt_am before insert or update on public.fahrschule_empfehlungen
  for each row execute function public.empfehlung_bezahlt_am();

commit;

-- Prüf-Abfrage: spalte 1, ausloeser 1, bezahlt_ohne_datum 0, offen_mit_datum 0
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'fahrschule_empfehlungen' and column_name = 'bezahlt_am') as spalte,
       (select count(*) from pg_trigger where tgname = 'trg_empfehlung_z_bezahlt_am' and not tgisinternal and tgenabled = 'O') as ausloeser,
       (select count(*) from public.fahrschule_empfehlungen where status = 'bezahlt' and bezahlt_am is null) as bezahlt_ohne_datum,
       (select count(*) from public.fahrschule_empfehlungen where status is distinct from 'bezahlt' and bezahlt_am is not null) as offen_mit_datum;
