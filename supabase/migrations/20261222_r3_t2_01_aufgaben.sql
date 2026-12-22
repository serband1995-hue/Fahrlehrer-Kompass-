-- R3 T2 (22.12.2026) · Aufgaben im Büro: Notiz, Uhrzeit, Fahrlehrer als Zuständige, Verknüpfung mit einer Frist, Papierkorb 7 Tage.
-- Erweitert die vorhandene Tabelle schueler_aufgaben (keine zweite Aufgaben-Tabelle). Idempotent. Ändert keine Daten.
--
-- RÜCKBAU: supabase/rueckweg/20261222_r3_t2_01_rueckweg.sql (stellt Auslöser und Rechte von vorher her; die neuen Spalten
-- bleiben standardmäßig stehen, damit nichts verloren geht. Die App läuft auch ohne die Spalten weiter).
--
-- Behebt nebenbei: der bisherige Auslöser notizen_bearbeiter setzt den Text beim Ändern immer auf den alten zurück –
-- „Aufgabe bearbeiten“ konnte den Titel deshalb nie speichern. Für Aufgaben gilt jetzt ein eigener Auslöser; Notizen bleiben unverändert.

alter table public.schueler_aufgaben add column if not exists notiz text;
alter table public.schueler_aufgaben add column if not exists faellig_um time;
alter table public.schueler_aufgaben add column if not exists fuer_profil_id uuid references public.profiles(id) on delete set null;
alter table public.schueler_aufgaben add column if not exists frist_schluessel text;
alter table public.schueler_aufgaben add column if not exists geloescht_am timestamptz;
alter table public.schueler_aufgaben add column if not exists geloescht_von uuid;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'aufgaben_notiz_laenge') then
    alter table public.schueler_aufgaben add constraint aufgaben_notiz_laenge check (notiz is null or length(notiz) <= 2000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'aufgaben_eine_zustaendige') then
    alter table public.schueler_aufgaben add constraint aufgaben_eine_zustaendige check (fuer_person_id is null or fuer_profil_id is null);
  end if;
end $$;
create index if not exists schueler_aufgaben_profil on public.schueler_aufgaben (fuer_profil_id) where fuer_profil_id is not null;

-- 1) Läuft zuerst (Name sortiert vor den anderen): Schutz und Prüfungen
create or replace function public.aufgaben_schutz() returns trigger
 language plpgsql security definer set search_path to 'public'
as $function$
declare neu_erledigt timestamptz;
begin
  -- Fahrlehrer (nicht Büro/Leitung/Super-Admin): nur abhaken und wieder öffnen, sonst bleibt alles, wie es war
  if tg_op = 'UPDATE' and auth.uid() is not null
     and not (is_buero(auth.uid()) or is_fahrschule_admin(auth.uid()) or is_super_admin(auth.uid())) then
    neu_erledigt := new.erledigt_am;
    new := old;
    if neu_erledigt is null then
      new.erledigt_am := null; new.erledigt_von := null;
    elsif old.erledigt_am is null then
      new.erledigt_am := now(); new.erledigt_von := auth.uid(); new.heute := false;
    end if;
    return new;
  end if;
  -- Zuständiger Fahrlehrer gehört zur selben Fahrschule
  if new.fuer_profil_id is not null and (tg_op = 'INSERT' or new.fuer_profil_id is distinct from old.fuer_profil_id)
     and not exists (select 1 from public.profiles p where p.id = new.fuer_profil_id and p.fahrschule_id = new.fahrschule_id) then
    raise exception 'Diese Person gehört nicht zur Fahrschule' using errcode = '42501';
  end if;
  -- Papierkorb: wann und wer kommt vom Server
  if tg_op = 'UPDATE' and (new.geloescht_am is null) <> (old.geloescht_am is null) then
    new.geloescht_am := case when new.geloescht_am is null then null else now() end;
    new.geloescht_von := case when new.geloescht_am is null then null else auth.uid() end;
  end if;
  return new;
end $function$;
revoke all on function public.aufgaben_schutz() from public, anon, authenticated;
drop trigger if exists trg_aufgaben_00_schutz on public.schueler_aufgaben;
create trigger trg_aufgaben_00_schutz before insert or update on public.schueler_aufgaben for each row execute function public.aufgaben_schutz();

-- 2) Verfasser und „erledigt von“ wie bisher, aber der Titel darf geändert werden
create or replace function public.aufgaben_bearbeiter() returns trigger
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  if tg_op = 'INSERT' then
    new.bearbeiter := public.buero_bearbeiter();
    new.erledigt_bearbeiter := case when new.erledigt_am is not null then public.buero_bearbeiter() end;
  else
    new.bearbeiter := old.bearbeiter;
    new.erstellt_am := old.erstellt_am;
    if new.erledigt_am is not null and old.erledigt_am is null then
      new.erledigt_bearbeiter := public.buero_bearbeiter();
    else
      new.erledigt_bearbeiter := case when new.erledigt_am is null then null else old.erledigt_bearbeiter end;
    end if;
  end if;
  return new;
end $function$;
revoke all on function public.aufgaben_bearbeiter() from public, anon, authenticated;
drop trigger if exists trg_aufgaben_bearbeiter on public.schueler_aufgaben;
create trigger trg_aufgaben_bearbeiter before insert or update on public.schueler_aufgaben for each row execute function public.aufgaben_bearbeiter();

-- 3) Rechte für Fahrlehrer: nur die ihm zugewiesenen Aufgaben sehen und abhaken (Büro, Leitung, Super-Admin wie bisher)
drop policy if exists "Aufgaben Fahrlehrer lesen" on public.schueler_aufgaben;
create policy "Aufgaben Fahrlehrer lesen" on public.schueler_aufgaben for select to authenticated
  using (fuer_profil_id = auth.uid() and fahrschule_id = public.my_fahrschule_id() and geloescht_am is null
         and exists (select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true)));
drop policy if exists "Aufgaben Fahrlehrer abhaken" on public.schueler_aufgaben;
create policy "Aufgaben Fahrlehrer abhaken" on public.schueler_aufgaben for update to authenticated
  using (fuer_profil_id = auth.uid() and fahrschule_id = public.my_fahrschule_id() and geloescht_am is null
         and exists (select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true)))
  with check (fuer_profil_id = auth.uid() and fahrschule_id = public.my_fahrschule_id());

-- 4) Papierkorb: nach 7 Tagen endgültig weg (eigener Zeitplan, unabhängig vom übrigen Papierkorb)
create or replace function public.aufgaben_papierkorb_leeren() returns integer
 language plpgsql security definer set search_path to 'public'
as $function$
declare n integer;
begin
  delete from public.schueler_aufgaben where geloescht_am < now() - interval '7 days';
  get diagnostics n = row_count;
  return n;
end $function$;
revoke all on function public.aufgaben_papierkorb_leeren() from public, anon, authenticated;

do $plan$
begin
  if to_regnamespace('cron') is null then raise notice 'R3 T2: pg_cron fehlt – kein Zeitplan'; return; end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'aufgaben-papierkorb-leeren';
  perform cron.schedule('aufgaben-papierkorb-leeren', '41 3 * * *', 'select public.aufgaben_papierkorb_leeren()');
end $plan$;

notify pgrst, 'reload schema';
