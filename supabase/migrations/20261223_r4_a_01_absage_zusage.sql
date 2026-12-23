-- R4_a_01 (23.12.2026) · Absagefrist je Buchung merken, Serientermine als Merkmal am Paket.
--   * public_bookings.absage_std / absage_ab: die Frist, die dem Schüler beim Buchen in der Mail zugesagt wurde. Ändert die Fahrschule die
--     Einstellung später, gilt für schon gebuchte Termine weiter die Zusage (oder die neue Frist, wenn sie für den Schüler günstiger ist).
--     absage_ab: 'termin' = Stunden vor Beginn des Termins, 'tag' = Stunden vor 0 Uhr am Termintag (Boost-AGB).
--     Leer = ältere Buchung ohne Zusage: es gilt die Einstellung, gezählt ab Beginn des Termins (so stand es in der Mail).
--   * Nachtrag für kommende eigene Online-Buchungen: vor der letzten Änderung der Einstellung gebucht = 24 Stunden, danach der eingestellte Wert.
--     LeadConnector-Termine (lc_termin_id) bleiben leer: diese Schüler bekommen von uns keine Mail und keinen Absage-Link.
--   * fahrschule_pakete.serientermine: Serientermine und ⚡ hingen bisher am genauen Namen „Turboboost“.
-- Reihenfolge: ERST diese Migration, DANN public-booking neu deployen, DANN die Seiten. Beides läuft auch allein ohne Fehler.
-- Wiederholbar. Rückweg: supabase/rueckweg/20261223_r4_a_01_rueckweg.sql
begin;

alter table public.public_bookings add column if not exists absage_std integer;
alter table public.public_bookings add column if not exists absage_ab text;
alter table public.public_bookings drop constraint if exists public_bookings_absage_ok;
alter table public.public_bookings add constraint public_bookings_absage_ok check (
  (absage_std is null and absage_ab is null)
  or (absage_std is not null and absage_std between 0 and 720 and absage_ab is not null and absage_ab in ('termin', 'tag')));

update public.public_bookings b
   set absage_ab = 'termin',
       absage_std = case
         when e.wert is null or b.created_at < e.geaendert_am then 24
         when e.wert ->> 'absage_std' ~ '^[0-9]{1,3}$' and (e.wert ->> 'absage_std')::integer <= 720 then (e.wert ->> 'absage_std')::integer
         else 24 end
  from public.profiles p
  left join public.fahrschule_einstellungen e on e.fahrschule_id = p.fahrschule_id and e.schluessel = 'fahrstunden.buchung'
 where p.id = b.fahrlehrer_id and b.status = 'bestaetigt' and b.absage_std is null
   and b.lc_termin_id is null and b.art is null
   and b.datum >= (now() at time zone 'Europe/Berlin')::date;

do $m$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'fahrschule_pakete' and column_name = 'serientermine') then
    alter table public.fahrschule_pakete add column serientermine boolean not null default false;
    -- nur beim ersten Lauf: eine spätere Wiederholung überschreibt nicht, was das Büro inzwischen eingestellt hat
    update public.fahrschule_pakete set serientermine = true where btrim(name) in ('Turboboost', 'Turboboost Automatik');
  end if;
end $m$;

commit;
notify pgrst, 'reload schema';
