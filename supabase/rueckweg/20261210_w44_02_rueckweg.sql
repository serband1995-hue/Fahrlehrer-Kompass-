-- Rückweg zu 20261210_w44_02_fuhrpark.sql.
-- ACHTUNG: Erst Büro/App auf die Version davor (v175) zurück, dann diese Datei.
-- VERLOREN gehen alle Fristen, Einträge (Verlauf, Mängel, Km) und Verursacher-Vermerke sowie Kennzeichen, Marke/Modell, Getriebe,
-- Stand, Km-Stand und Notiz der Autos. Vorher sichern (Büro › Einstellungen › Sicherung) oder die drei Tabellen kopieren.
begin;
drop trigger if exists trg_fahrzeug_status_spur on public.fahrschule_fahrzeuge;
drop table if exists public.fahrzeug_eintrag_verursacher;
drop table if exists public.fahrzeug_eintraege;
drop table if exists public.fahrzeug_fristen;
drop function if exists public.fuhrpark_wieder_im_einsatz(uuid);
drop function if exists public.fahrzeug_status_spur();
drop function if exists public.fahrzeug_verursacher_stempel();
drop function if exists public.fahrzeug_eintraege_folge();
drop function if exists public.fahrzeug_eintraege_stempel();
drop function if exists public.fahrzeug_fristen_folge();
drop function if exists public.fahrzeug_fristen_stempel();
drop function if exists public.fuhrpark_wer();
drop function if exists public.fuhrpark_ist_buero(uuid);
drop function if exists public.fuhrpark_darf_mit(uuid);
drop function if exists public.fuhrpark_darf_alles(uuid);
alter table public.fahrschule_fahrzeuge drop constraint if exists fahrschule_fahrzeuge_getriebe_ok;
alter table public.fahrschule_fahrzeuge drop constraint if exists fahrschule_fahrzeuge_status_ok;
alter table public.fahrschule_fahrzeuge drop constraint if exists fahrschule_fahrzeuge_km_ok;
alter table public.fahrschule_fahrzeuge drop column if exists kennzeichen, drop column if exists marke_modell, drop column if exists getriebe,
  drop column if exists status, drop column if exists km_stand, drop column if exists km_stand_am, drop column if exists notiz;

-- Tabellenliste der Sicherung wie W24 (20261204_w24_01)
create or replace function public.w24_tabellen_liste()
 returns table(reihe integer, tabelle text, bereich text, spalte text, art text)
 language sql immutable set search_path to 'public'
as $function$
  values
    (10,  'fahrschulen',                 'id',       'id',            'nur_sichern'),
    (12,  'profiles',                    'fs',       'fahrschule_id', 'nur_sichern'),
    (20,  'fahrschule_einstellungen',    'fs',       'fahrschule_id', 'voll'),
    (22,  'fahrschule_zahlungsdaten',    'fs',       'fahrschule_id', 'voll'),
    (24,  'beleg_zaehler',               'fs',       'fahrschule_id', 'zaehler'),
    (26,  'fahrschule_fahrzeuge',        'fs',       'fahrschule_id', 'voll'),
    (28,  'fahrschule_pakete',           'fs',       'fahrschule_id', 'voll'),
    (30,  'fahrschule_preise',           'fs',       'fahrschule_id', 'voll'),
    (32,  'fahrschule_pruefer',          'fs',       'fahrschule_id', 'voll'),
    (34,  'fahrschule_pruefer_notizen',  'fs',       'fahrschule_id', 'voll'),
    (36,  'fahrschule_tafelbilder',      'fs',       'fahrschule_id', 'voll'),
    (40,  'fahrschule_urlaub',           'fs',       'fahrschule_id', 'voll'),
    (42,  'fahrschule_schichten',        'fs',       'fahrschule_id', 'voll'),
    (44,  'buero_personen',              'fs',       'fahrschule_id', 'nur_sichern'),
    (46,  'theorie_freigabe',            'fs',       'fahrschule_id', 'voll'),
    (50,  'schueler',                    'fs',       'fahrschule_id', 'voll'),
    (52,  'schueler_privat',             'schueler', 'schueler_id',   'voll'),
    (54,  'schueler_eltern',             'fs',       'fahrschule_id', 'voll'),
    (56,  'schueler_notizen',            'fs',       'fahrschule_id', 'voll'),
    (57,  'schueler_notiz_gelesen',      'notiz',    'notiz_id',      'voll'),
    (58,  'schueler_aufgaben',           'fs',       'fahrschule_id', 'voll'),
    (60,  'schueler_pakete',             'fs',       'fahrschule_id', 'voll'),
    (62,  'schueler_verschiebungen',     'fs',       'fahrschule_id', 'voll'),
    (64,  'schueler_punkte',             'fs',       'fahrschule_id', 'anhaengen'),
    (66,  'provisionen',                 'fs',       'fahrschule_id', 'voll'),
    (68,  'fahrschule_empfehlungen',     'fs',       'fahrschule_id', 'voll'),
    (69,  'theorie_teilnahme',           'fs',       'fahrschule_id', 'voll'),
    (70,  'pruefungstage',               'fs',       'fahrschule_id', 'voll'),
    (72,  'kalender_termine',            'fs',       'fahrschule_id', 'voll'),
    (74,  'pruefungstermine',            'fs',       'fahrschule_id', 'voll'),
    (76,  'kalender_pruefungen',         'fs',       'fahrschule_id', 'voll'),
    (78,  'fc_abgaben',                  'fs',       'fahrschule_id', 'voll'),
    (82,  'fahrzeug_konflikt_gesehen',   'fs',       'fahrschule_id', 'voll'),
    (84,  'zahlungsbelege',              'fs',       'fahrschule_id', 'anhaengen'),
    (86,  'zahlungs_mails',              'fs',       'fahrschule_id', 'anhaengen'),
    (88,  'erinnerungs_mails',           'fs',       'fahrschule_id', 'anhaengen'),
    (90,  'aenderungsprotokoll',         'fs',       'fahrschule_id', 'anhaengen'),
    (92,  'public_bookings',             'profil',   'fahrlehrer_id', 'nur_sichern'),
    (94,  'lc_zuordnung',                'profil',   'fahrlehrer_id', 'nur_sichern'),
    (98,  'snapshots',                   'profil',   'user_id',       'auf_wunsch')
$function$;
commit;

-- Prüf-Abfrage: alles 0
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'fahrschule_fahrzeuge'
          and column_name in ('kennzeichen', 'marke_modell', 'getriebe', 'status', 'km_stand', 'km_stand_am', 'notiz')) as spalten,
       (select count(*) from pg_tables where schemaname = 'public' and tablename in ('fahrzeug_fristen', 'fahrzeug_eintraege', 'fahrzeug_eintrag_verursacher')) as tabellen,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'fuhrpark\_%' or proname in ('fahrzeug_fristen_stempel', 'fahrzeug_fristen_folge',
          'fuhrpark_wieder_im_einsatz', 'fahrzeug_eintraege_stempel', 'fahrzeug_eintraege_folge', 'fahrzeug_verursacher_stempel', 'fahrzeug_status_spur'))) as funktionen,
       (select count(*) from public.w24_tabellen_liste() where tabelle like 'fahrzeug\_fristen' or tabelle like 'fahrzeug\_eintr%') as in_sicherung;
