-- R2 T4 (21.12.2026) · Dokumente am Schüler: privater Bucket `schueler-dokumente` + Tabelle public.schueler_dokumente.
-- NICHT live angewendet; der Lead spielt sie nach der Abnahme ein. Rückweg: supabase/rueckweg/20261221_r2_t4_01_rueckweg.sql
--
-- Wer darf was (Hilfsfunktion zm_darf(fahrschule_id) wie bei Zahlungsbelegen: aktives Konto, Super-Admin ODER Büro/Leitung der EIGENEN Fahrschule):
--   * lesen, hochladen, umbenennen/Art ändern, in den Papierkorb legen, wiederherstellen: Büro, Leitung, Super-Admin.
--   * endgültig löschen (Zeile UND Datei): nur Leitung und Super-Admin, und nur, was schon im Papierkorb liegt.
--   * Fahrlehrer: kein Zugriff (weder Tabelle noch Datei). anon: nichts.
-- Pfad der Datei: <fahrschule_id>/<schueler_id>/<uuid>.<endung>; das ERSTE Pfadsegment muss die eigene Fahrschule sein.
-- Download nur über kurzlebige signierte Adressen (createSignedUrl), der Bucket ist nicht öffentlich.
-- Schüler endgültig löschen: schueler_dokumente hat bewusst KEINEN Fremdschlüssel auf schueler (schueler_id ist Text, wie bei Belegen).
--   Heute gibt es im Kompass keinen Weg, einen Schüler endgültig zu löschen (nur Archiv). Käme einer dazu, müssen vorher die Dokumente
--   über die Büro-Seite endgültig gelöscht werden (Datei + Zeile); die Funktion sd_schueler_hat_dokumente(fs, schueler) zeigt, ob welche da sind.

-- ===== 1. Hilfsfunktionen =====
create or replace function public.sd_leitung(fs uuid) returns boolean
 language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(public.zm_darf(fs) and (public.is_super_admin(auth.uid()) or public.is_fahrschule_admin(auth.uid())), false);
$function$;

-- erstes Pfadsegment als uuid; kein gültiger Pfad -> null (kein Absturz durch ungültige Eingabe)
create or replace function public.sd_pfad_fs(p text) returns uuid
 language plpgsql immutable set search_path to 'public'
as $function$
declare s text := split_part(coalesce(p, ''), '/', 1);
begin
  if s ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return s::uuid; end if;
  return null;
end $function$;

-- ===== 2. Bucket (privat, 10 MB, nur PDF und Bilder) =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('schueler-dokumente', 'schueler-dokumente', false, 10485760,
        array['application/pdf','image/jpeg','image/png','image/heic','image/heif','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/heic','image/heif','image/webp'];

-- ===== 3. Tabelle =====
create table if not exists public.schueler_dokumente (
  id uuid primary key default gen_random_uuid(),
  fahrschule_id uuid not null references public.fahrschulen(id) on delete restrict,
  schueler_id text not null,             -- bewusst ohne Fremdschlüssel (siehe oben)
  art text not null check (art in ('sehtest','erste_hilfe','ausweis','vertrag','sonstiges')),
  dateiname text not null,
  mime text not null,
  groesse bigint not null,
  pfad text not null,
  erstellt_am timestamptz not null default now(),
  erstellt_von uuid default auth.uid(),  -- null = Server (Edge Function, z. B. unterschriebener Vertrag aus der Online-Anmeldung)
  geloescht_am timestamptz,              -- null = aktiv, sonst Papierkorb
  constraint sd_dateiname check (length(btrim(dateiname)) between 1 and 200),
  constraint sd_mime check (mime in ('application/pdf','image/jpeg','image/png','image/heic','image/heif','image/webp')),
  constraint sd_groesse check (groesse between 1 and 10485760),
  constraint sd_pfad unique (pfad),
  constraint sd_pfad_form check (pfad like fahrschule_id::text || '/' || schueler_id || '/%' and schueler_id !~ '[/]' and pfad !~ '\.\.')
);
create index if not exists sd_fs_schueler on public.schueler_dokumente (fahrschule_id, schueler_id);
alter table public.schueler_dokumente enable row level security;

drop policy if exists "Dokumente lesen Buero Leitung" on public.schueler_dokumente;
create policy "Dokumente lesen Buero Leitung" on public.schueler_dokumente for select to authenticated
  using (public.zm_darf(fahrschule_id));
drop policy if exists "Dokumente anlegen Buero Leitung" on public.schueler_dokumente;
create policy "Dokumente anlegen Buero Leitung" on public.schueler_dokumente for insert to authenticated
  with check (public.zm_darf(fahrschule_id) and geloescht_am is null and erstellt_von = auth.uid()
    and exists (select 1 from public.schueler s where s.id = schueler_dokumente.schueler_id and s.fahrschule_id = schueler_dokumente.fahrschule_id));
drop policy if exists "Dokumente aendern Buero Leitung" on public.schueler_dokumente;
create policy "Dokumente aendern Buero Leitung" on public.schueler_dokumente for update to authenticated
  using (public.zm_darf(fahrschule_id)) with check (public.zm_darf(fahrschule_id));
drop policy if exists "Dokumente endgueltig loeschen Leitung" on public.schueler_dokumente;
create policy "Dokumente endgueltig loeschen Leitung" on public.schueler_dokumente for delete to authenticated
  using (public.sd_leitung(fahrschule_id) and geloescht_am is not null);

-- Ändern darf nur Art, Name und Papierkorb-Merker (nicht Pfad, Schüler, Fahrschule, Größe, Ersteller)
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
drop trigger if exists sd_nur_name_art_papierkorb on public.schueler_dokumente;
create trigger sd_nur_name_art_papierkorb before update on public.schueler_dokumente for each row execute function public.sd_nur_name_art_papierkorb();

create or replace function public.sd_schueler_hat_dokumente(fs uuid, sid text) returns boolean
 language sql stable security definer set search_path to 'public'
as $function$
  select public.zm_darf(fs) and exists (select 1 from public.schueler_dokumente d where d.fahrschule_id = fs and d.schueler_id = sid);
$function$;

-- ===== 4. Dateien (storage.objects), nur dieser Bucket =====
drop policy if exists "sd Dateien lesen" on storage.objects;
create policy "sd Dateien lesen" on storage.objects for select to authenticated
  using (bucket_id = 'schueler-dokumente' and public.sd_pfad_fs(name) is not null and public.zm_darf(public.sd_pfad_fs(name)));
drop policy if exists "sd Dateien hochladen" on storage.objects;
create policy "sd Dateien hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'schueler-dokumente' and public.sd_pfad_fs(name) is not null and public.zm_darf(public.sd_pfad_fs(name)) and name ~ '^[^/]+/[^/]+/[^/]+$');
-- Löschen einer Datei: (a) Waise (keine Tabellenzeile zum Pfad, z. B. nach gescheitertem Eintragen): Büro, Leitung, Super-Admin;
-- (b) Datei mit Zeile: nur Leitung/Super-Admin und nur, wenn die Zeile im Papierkorb liegt. Der Client löscht erst die Zeile, dann die Datei.
create or replace function public.sd_datei_loeschbar(p text) returns boolean
 language sql stable security definer set search_path to 'public'
as $function$
  select public.sd_pfad_fs(p) is not null and public.zm_darf(public.sd_pfad_fs(p))
    and (not exists (select 1 from public.schueler_dokumente d where d.pfad = p)
         or (public.sd_leitung(public.sd_pfad_fs(p)) and exists (select 1 from public.schueler_dokumente d where d.pfad = p and d.geloescht_am is not null)));
$function$;
revoke all on function public.sd_datei_loeschbar(text) from public, anon;
grant execute on function public.sd_datei_loeschbar(text) to authenticated;
drop policy if exists "sd Dateien loeschen Leitung" on storage.objects;
drop policy if exists "sd Dateien loeschen" on storage.objects;
create policy "sd Dateien loeschen" on storage.objects for delete to authenticated
  using (bucket_id = 'schueler-dokumente' and public.sd_datei_loeschbar(name));
-- keine UPDATE-Regel: eine hochgeladene Datei wird nie überschrieben (neuer Upload = neue uuid im Pfad)

-- ===== 5. Rechte =====
revoke all on public.schueler_dokumente from anon;
revoke all on public.schueler_dokumente from authenticated;
grant select, insert, update, delete on public.schueler_dokumente to service_role; -- Edge Functions (T2: Vertrag aus der Online-Anmeldung)
grant select, insert, update, delete on public.schueler_dokumente to authenticated;
revoke all on function public.sd_leitung(uuid) from public, anon;
grant execute on function public.sd_leitung(uuid) to authenticated;
revoke all on function public.sd_pfad_fs(text) from public, anon;
grant execute on function public.sd_pfad_fs(text) to authenticated;
revoke all on function public.sd_schueler_hat_dokumente(uuid, text) from public, anon;
grant execute on function public.sd_schueler_hat_dokumente(uuid, text) to authenticated;
revoke all on function public.sd_nur_name_art_papierkorb() from public, anon, authenticated;

-- Prüf-Abfrage
select (select count(*) from pg_tables where schemaname = 'public' and tablename = 'schueler_dokumente')::int as tabellen,
       (select relrowsecurity from pg_class where oid = 'public.schueler_dokumente'::regclass) as rls,
       (select count(*) from pg_policies where schemaname = 'public' and tablename = 'schueler_dokumente')::int as policies,
       (select count(*) from pg_policies where schemaname = 'storage' and policyname like 'sd Dateien%')::int as datei_policies,
       (select public from storage.buckets where id = 'schueler-dokumente') as bucket_oeffentlich;
