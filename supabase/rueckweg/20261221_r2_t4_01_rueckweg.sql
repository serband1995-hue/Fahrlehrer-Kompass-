-- Rückweg zu supabase/migrations/20261221_r2_t4_01_dokumente.sql (R2 T4, Dokumente am Schüler).
-- ACHTUNG: Gibt es noch Dokumente (Zeilen oder Dateien), bricht der Rückweg ab. Erst sichern/herunterladen, dann bewusst p_trotzdem = true setzen.
-- Dateien im Bucket werden NICHT von SQL gelöscht (das macht die Büro-Seite oder die Supabase-Oberfläche: Storage › schueler-dokumente › leeren);
-- der Bucket selbst muss im Dashboard gelöscht werden (SQL darf das nicht).
do $$
declare
  p_trotzdem boolean := false;   -- nur nach Sicherung auf true setzen
  n int := 0; f int := 0;
begin
  if to_regclass('public.schueler_dokumente') is not null then execute 'select count(*) from public.schueler_dokumente' into n; end if;
  select count(*) into f from storage.objects where bucket_id = 'schueler-dokumente';
  if (n > 0 or f > 0) and not p_trotzdem then
    raise exception 'Es gibt % Dokument-Zeile(n) und % Datei(en). Erst sichern, dann p_trotzdem = true setzen.', n, f;
  end if;
  if f > 0 then
    raise exception 'Im Bucket schueler-dokumente liegen noch % Datei(en). Erst im Storage leeren (SQL löscht keine echten Dateien), dann erneut ausführen.', f;
  end if;
end $$;
drop policy if exists "sd Dateien lesen" on storage.objects;
drop policy if exists "sd Dateien hochladen" on storage.objects;
drop policy if exists "sd Dateien loeschen Leitung" on storage.objects;
drop policy if exists "sd Dateien loeschen" on storage.objects;
-- Bucket "schueler-dokumente" danach im Dashboard löschen (Storage > schueler-dokumente > Delete bucket); ein direktes
-- delete from storage.buckets lehnt Supabase ab.
drop table if exists public.schueler_dokumente;
drop function if exists public.sd_nur_name_art_papierkorb();
drop function if exists public.sd_schueler_hat_dokumente(uuid, text);
drop function if exists public.sd_datei_loeschbar(text);
drop function if exists public.sd_leitung(uuid);
drop function if exists public.sd_pfad_fs(text);
select (to_regclass('public.schueler_dokumente') is null) as tabelle_weg, (select count(*) from storage.buckets where id = 'schueler-dokumente')::int as bucket_noch_da;
