-- Rückweg zu 20261211_w45b_01_geld.sql.
-- App und Büro laufen auch ohne die Spalte (Büro: vkBezahltAm nimmt dann aktualisiert_am). Kein Versions-Rückschritt nötig.
-- Verloren geht nur das Bezahlt-Datum; Status, Betrag und Aufteilung bleiben.
begin;
drop trigger if exists trg_empfehlung_z_bezahlt_am on public.fahrschule_empfehlungen;
drop function if exists public.empfehlung_bezahlt_am();
alter table public.fahrschule_empfehlungen drop column if exists bezahlt_am;
commit;

-- Prüf-Abfrage: alles 0
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'fahrschule_empfehlungen' and column_name = 'bezahlt_am') as spalte,
       (select count(*) from pg_trigger where tgname = 'trg_empfehlung_z_bezahlt_am') as ausloeser,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'empfehlung_bezahlt_am') as funktionen;
