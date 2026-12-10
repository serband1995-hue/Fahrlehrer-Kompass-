-- W47_01 (10.12.2026) · Termin-Abgleich LeadConnector/Google: Kontroll-Log.
--
-- leadconnector-ics-sync schreibt je Lauf (alle 5 Min) eine Zeile: Zahl der Abweichungen zwischen Quelle
-- (Google-Kalender „Fahrschule Boost“) und Kompass-Kalender, Zähler des Laufs, gekürzte Kennungen (8 Zeichen),
-- Datum und Uhrzeit. Keine Namen, keine Telefonnummern, keine Mail-Adressen.
-- Schreiben nur der Server (service_role, ohne Richtlinie). Lesen: der betroffene Fahrlehrer selbst, Büro und
-- Leitung derselben Fahrschule, Super-Admin. Die Funktion löscht Zeilen älter als 7 Tage selbst.
--
-- Die Edge-Funktion läuft auch ohne diese Tabelle (das Schreiben schlägt dann still fehl), deshalb ist die
-- Reihenfolge Migration → Deploy egal. Zweimal einspielbar. Rückweg: supabase/rueckweg/20261213_w47_01_rueckweg.sql
begin;

create table if not exists public.lc_abgleich_log (
  id bigint generated always as identity primary key,
  lauf_am timestamptz not null default now(),
  fahrlehrer_ids uuid[] not null default '{}',
  abweichungen integer not null default 0,
  zahlen jsonb not null default '{}'::jsonb,
  details jsonb not null default '{}'::jsonb
);
create index if not exists lc_abgleich_log_lauf_am_idx on public.lc_abgleich_log (lauf_am desc);

alter table public.lc_abgleich_log enable row level security;
revoke all on public.lc_abgleich_log from anon;
revoke insert, update, delete on public.lc_abgleich_log from authenticated;
grant select on public.lc_abgleich_log to authenticated;

drop policy if exists "LC Abgleich lesen" on public.lc_abgleich_log;
create policy "LC Abgleich lesen" on public.lc_abgleich_log for select to authenticated
  using (
    auth.uid() = any (fahrlehrer_ids)
    or is_super_admin(auth.uid())
    or ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid()))
        and exists (select 1 from public.profiles p where p.id = any (lc_abgleich_log.fahrlehrer_ids) and p.fahrschule_id = my_fahrschule_id()))
  );

commit;
