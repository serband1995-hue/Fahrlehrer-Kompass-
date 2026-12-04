-- W44 Fuhrpark, Phase 0 (🗣 Serband 03.12.2026: „schöne geordnete Struktur, saubere Architektur“).
-- Projekt: oectrvkjunntzsggyhxv (Kompass). NIE im Akademie-Projekt ausführen. Einmal ausführbar und wiederholbar.
--
-- VORHER: kalender_termine.fahrzeug ist nur Text. Der Kalender kennt das Auto aus der Büro-Liste (fahrschule_fahrzeuge) nicht;
--   nach einer Umbenennung oder bei anderer Schreibweise passt nichts mehr zusammen.
-- JETZT:
-- 1) kalender_termine.fahrzeug_id (uuid, darf leer sein) zeigt auf fahrschule_fahrzeuge. Wird ein Auto endgültig gelöscht,
--    wird die Verbindung leer (on delete set null); der Text bleibt.
--    Grenze: Hängt an dem Auto ein von der Leitung entfernter Termin, bricht das endgültige Löschen ab (termin_entfernt_schutz).
--    Das Büro löscht Autos heute nie endgültig (nur aktiv = false); vor einem endgültigen Löschen in Phase 1 wird das gelöst.
-- 2) Der Text bleibt daneben stehen und wird weiter geschrieben, damit alte App-Versionen unverändert laufen.
--    Lesen: zuerst die id, sonst der Text.
-- 3) EINE Regel in der Datenbank hält beides zusammen (termin_fahrzeug_verbinden, vor jedem Speichern):
--    a) Kommt eine id mit (Büro): Sie muss ein Auto derselben Fahrschule sein, sonst Abbruch. Ist der Text leer, wird der Name eingetragen.
--    b) Ändert sich nur der Text (App, alte Versionen, Online-Buchung): Die id wird aus dem Text bestimmt – nur wenn GENAU EIN Auto
--       der Fahrschule so heißt (Groß/Klein und Leerzeichen egal, aktive Autos zuerst). Sonst bleibt die id leer und der Text bleibt Text.
--    c) Ändert sich weder Text noch id, passiert nichts (alte Termine bleiben, wie sie sind).
--    Alte Termine werden hier NICHT angefasst: welche alte Schreibweise zu welchem Auto gehört, entscheidet Serband
--    (einmalige Zuordnung: scripts/sql/w44-2-zuordnung.sql, nicht automatisch).
--    d) Wird ein Auto umbenannt, zieht der Text bei allen künftigen verbundenen Terminen von selbst mit (fahrzeug_name_nachziehen).
-- 4) fs_fahrzeug_belegung (W34) gibt zusätzlich fahrzeug_id zurück und nennt das Auto zuerst nach der id (aktueller Name), sonst nach dem Text.
--    Gleiche Rechte und Filter wie W34; alte App-Versionen lesen die zusätzliche Spalte einfach nicht.
-- Rückweg: supabase/rueckweg/20261209_w44_01_rueckweg.sql
begin;

alter table public.kalender_termine add column if not exists fahrzeug_id uuid;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'kalender_termine_fahrzeug_id_fkey' and conrelid = 'public.kalender_termine'::regclass) then
    alter table public.kalender_termine add constraint kalender_termine_fahrzeug_id_fkey
      foreign key (fahrzeug_id) references public.fahrschule_fahrzeuge(id) on delete set null;
  end if;
end $$;
create index if not exists kalender_termine_fahrzeug_id_idx on public.kalender_termine (fahrzeug_id) where fahrzeug_id is not null;

-- Gleiche Schreibweise-Regel wie KR.fahrzeugNorm (kompass-rechnen.js): außen ohne Leerzeichen, klein, innen ein Leerzeichen
create or replace function public.fahrzeug_norm(p_name text)
 returns text
 language sql
 immutable
 set search_path to 'public'
as $function$
  select lower(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')))
$function$;

-- Auto zu einem Text: nur bei genau einem Treffer in der Fahrschule (aktive zuerst), sonst null
create or replace function public.fahrzeug_id_aus_text(p_fahrschule uuid, p_text text)
 returns uuid
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select case
           when count(*) filter (where coalesce(f.aktiv, true)) = 1 then (array_agg(f.id) filter (where coalesce(f.aktiv, true)))[1]
           when count(*) filter (where coalesce(f.aktiv, true)) = 0 and count(*) = 1 then (array_agg(f.id))[1]
         end
    from public.fahrschule_fahrzeuge f
   where p_fahrschule is not null
     and f.fahrschule_id = p_fahrschule
     and public.fahrzeug_norm(p_text) <> ''
     and public.fahrzeug_norm(f.name) = public.fahrzeug_norm(p_text)
$function$;
-- nur für den Auslöser und die einmalige Zuordnung (sonst könnte man Autonamen fremder Fahrschulen erraten)
revoke all on function public.fahrzeug_id_aus_text(uuid, text) from public, anon, authenticated;

create or replace function public.termin_fahrzeug_verbinden()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  id_neu boolean;
  text_neu boolean;
  f_name text;
  f_fs uuid;
begin
  if tg_op = 'INSERT' then
    id_neu := new.fahrzeug_id is not null;
    text_neu := true;
  else
    id_neu := new.fahrzeug_id is distinct from old.fahrzeug_id;
    text_neu := new.fahrzeug is distinct from old.fahrzeug;
    if not id_neu and not text_neu then return new; end if;
  end if;
  if id_neu then
    if new.fahrzeug_id is null then return new; end if; -- Verbindung bewusst gelöst: der Text bleibt, wie er kommt
    select f.name, f.fahrschule_id into f_name, f_fs from public.fahrschule_fahrzeuge f where f.id = new.fahrzeug_id;
    if not found or f_fs is distinct from new.fahrschule_id then
      raise exception 'Dieses Auto gehört nicht zu dieser Fahrschule.' using errcode = 'P0001';
    end if;
    if nullif(btrim(new.fahrzeug), '') is null then new.fahrzeug := f_name; end if;
    return new;
  end if;
  -- Nur der Text ist neu. Passt er zum schon verbundenen Auto (z. B. Auto umbenannt, Text wird nachgezogen), bleibt die Verbindung –
  -- auch wenn ein zweites Auto genauso heißt.
  if new.fahrzeug_id is not null and exists (select 1 from public.fahrschule_fahrzeuge f
       where f.id = new.fahrzeug_id and f.fahrschule_id = new.fahrschule_id and public.fahrzeug_norm(f.name) = public.fahrzeug_norm(new.fahrzeug)) then
    return new;
  end if;
  new.fahrzeug_id := public.fahrzeug_id_aus_text(new.fahrschule_id, new.fahrzeug);
  return new;
end $function$;
revoke all on function public.termin_fahrzeug_verbinden() from public, anon, authenticated;

-- „d“: nach der Prüfungs-Spiegelzeile (a) und dem Fahrcheck-Schutz (c), vor den übrigen Schutz-Auslösern (Reihenfolge nach Namen)
drop trigger if exists trg_termin_d_fahrzeug on public.kalender_termine;
create trigger trg_termin_d_fahrzeug before insert or update on public.kalender_termine
  for each row execute function public.termin_fahrzeug_verbinden();

-- Auto umbenannt: Bei allen KÜNFTIGEN verbundenen Terminen zieht der Text mit (heute eingeschlossen). So zeigen App, alte
-- App-Versionen und die Online-Buchung (lesen nur den Text) denselben Namen wie das Büro. Vergangene Termine behalten ihren Text.
-- aktualisiert_am wird gesetzt, damit die Apps die Änderung abholen. Von der Leitung entfernte Termine bleiben unberührt.
create or replace function public.fahrzeug_name_nachziehen()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if public.fahrzeug_norm(new.name) is distinct from public.fahrzeug_norm(old.name) and nullif(btrim(new.name), '') is not null then
    update public.kalender_termine t
       set fahrzeug = new.name, aktualisiert_am = now()
     where t.fahrzeug_id = new.id
       and t.datum >= (now() at time zone 'Europe/Berlin')::date
       and not coalesce(t.geloescht, false)
       and t.admin_entfernt_am is null
       and t.fahrzeug is distinct from new.name;
  end if;
  return null;
end $function$;
revoke all on function public.fahrzeug_name_nachziehen() from public, anon, authenticated;
drop trigger if exists trg_fahrzeug_name_nachziehen on public.fahrschule_fahrzeuge;
create trigger trg_fahrzeug_name_nachziehen after update of name on public.fahrschule_fahrzeuge
  for each row execute function public.fahrzeug_name_nachziehen();

-- Belegung (W34), jetzt mit fahrzeug_id. Der Rückgabetyp ändert sich, darum erst entfernen (in derselben Transaktion).
drop function if exists public.fs_fahrzeug_belegung(date, date);
create function public.fs_fahrzeug_belegung(p_von date, p_bis date)
 returns table (id text, datum date, von text, bis text, art text, fahrzeug text, fahrlehrer_id uuid, fahrlehrer_name text, eigen boolean, fahrzeug_id uuid)
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
declare fs uuid := public.k6_meine_fahrschule();
begin
  if fs is null or p_von is null or p_bis is null or p_bis < p_von or p_bis - p_von > 62 then return; end if;
  return query
  select t.id::text, t.datum::date, t.von::text, t.bis::text, coalesce(t.art, 'fahrstunde')::text,
         coalesce(nullif(btrim(f.name), ''), nullif(btrim(t.fahrzeug), ''))::text, t.fahrlehrer_id,
         case when t.fahrlehrer_id is null then null else coalesce(nullif(btrim(p.name), ''), split_part(p.email, '@', 1), 'Fahrlehrer') end,
         (t.fahrlehrer_id = auth.uid()),
         f.id
    from public.kalender_termine t
    left join public.profiles p on p.id = t.fahrlehrer_id
    left join public.fahrschule_fahrzeuge f on f.id = t.fahrzeug_id and f.fahrschule_id = t.fahrschule_id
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

commit;

-- Prüf-Abfrage: spalte 1, fremdschluessel 1, index 1, ausloeser 2, funktionen 5, belegung_mit_id 1, alte_termine_verbunden 0
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'kalender_termine' and column_name = 'fahrzeug_id') as spalte,
       (select count(*) from pg_constraint where conname = 'kalender_termine_fahrzeug_id_fkey' and confdeltype = 'n') as fremdschluessel,
       (select count(*) from pg_indexes where schemaname = 'public' and indexname = 'kalender_termine_fahrzeug_id_idx') as "index",
       (select count(*) from pg_trigger where tgname in ('trg_termin_d_fahrzeug', 'trg_fahrzeug_name_nachziehen') and not tgisinternal and tgenabled = 'O') as ausloeser,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('fahrzeug_norm', 'fahrzeug_id_aus_text', 'termin_fahrzeug_verbinden', 'fahrzeug_name_nachziehen', 'fs_fahrzeug_belegung')) as funktionen,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'fs_fahrzeug_belegung' and pg_get_function_result(oid) like '%fahrzeug_id uuid%') as belegung_mit_id,
       (select count(*) from public.kalender_termine where fahrzeug_id is not null) as alte_termine_verbunden;
