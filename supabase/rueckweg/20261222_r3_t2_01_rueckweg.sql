-- Rückweg zu 20261222_r3_t2_01_aufgaben.sql: Auslöser und Rechte wie vorher.
-- Achtung: Aufgaben im Papierkorb wären danach wieder sichtbar, deshalb werden sie zuerst endgültig gelöscht.
delete from public.schueler_aufgaben where geloescht_am is not null;
drop policy if exists "Aufgaben Fahrlehrer lesen" on public.schueler_aufgaben;
drop policy if exists "Aufgaben Fahrlehrer abhaken" on public.schueler_aufgaben;
drop trigger if exists trg_aufgaben_00_schutz on public.schueler_aufgaben;
drop trigger if exists trg_aufgaben_bearbeiter on public.schueler_aufgaben;
create trigger trg_aufgaben_bearbeiter before insert or update on public.schueler_aufgaben for each row execute function public.notizen_bearbeiter();
drop function if exists public.aufgaben_schutz();
drop function if exists public.aufgaben_bearbeiter();
do $plan$ begin
  if to_regnamespace('cron') is not null then perform cron.unschedule(jobid) from cron.job where jobname = 'aufgaben-papierkorb-leeren'; end if;
end $plan$;
drop function if exists public.aufgaben_papierkorb_leeren();
-- Spalten nur entfernen, wenn die neuen Angaben (Notiz, Uhrzeit, Fahrlehrer, Frist) wirklich weg sollen:
-- alter table public.schueler_aufgaben drop column if exists notiz, drop column if exists faellig_um,
--   drop column if exists fuer_profil_id, drop column if exists frist_schluessel, drop column if exists geloescht_am, drop column if exists geloescht_von;
