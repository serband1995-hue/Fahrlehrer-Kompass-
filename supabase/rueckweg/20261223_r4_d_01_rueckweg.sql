-- Rückweg zu 20261223_r4_d_01_sicherung_vollstaendig.sql (R4 D). Projekt oectrvkjunntzsggyhxv, NIE im Akademie-Projekt.
-- Stellt die Texte vor R4 D her. Daten ändern sich nicht. Danach ist „Alles auf diesen Stand setzen“ wieder blockiert (folge_loeschung),
-- und Rechnungen, Anmeldungen, Strecken und Zähler lassen sich nicht zurückholen. Schon geschriebene Spuren bleiben im Protokoll.
begin;
do $w24$
declare d text; i integer; j integer; n text;
begin
  d := pg_get_functiondef('public.w24_tabellen_liste()'::regprocedure);
  foreach n in array array['rechnung_einstellungen', 'kunden_zaehler', 'rechnung_zaehler', 'anmelde_links', 'fs_strecken', 'anmeldungen', 'anmelde_vertraege',
    'rechnungen', 'schueler_dokumente', 'nachbesetzung_angebote', 'nachbesetzung_empfaenger'] loop
    d := regexp_replace(d, '\(\d+, ''' || n || ''', ''fs'', ''fahrschule_id'', ''[a-z_]+''\),\n    ', '');
  end loop;
  execute d;
  d := pg_get_functiondef('public.w24_vorschau(uuid,text,text[])'::regprocedure);
  d := replace(d, ' and to_jsonb(z) -> ''''jahr'''' is not distinct from to_jsonb(b) -> ''''jahr''''', '');
  execute replace(replace(d, E'     and k.relname::text <> all (public.w24_folge_erlaubt())\n', ''),
    E'     and not (p_tabellen is null and not v_tabs ? k.relname::text and exists (select 1 from public.w24_tabellen() g where g.tabelle = k.relname::text and not g.entdeckt))\n', '');
  d := pg_get_functiondef('public.fahrschule_backup_wiederherstellen(uuid,text,text[],text)'::regprocedure);
  i := strpos(d, '  -- R4 D: Rechnungs- und Kundennummern'); j := strpos(d, '  -- Zurückgeschriebene Handy-Stände bekommen');
  if i > 0 and j > i then execute left(d, i - 1) || substr(d, j); end if;
  foreach n in array array['anmeldungen', 'rechnungen', 'fahrzeug_fristen', 'fahrzeug_eintraege'] loop
    if to_regclass('public.' || n) is not null then execute format('drop trigger if exists papierkorb_spur on public.%I', n); end if;
  end loop;
  execute format('create or replace function public.w24_privat_tabellen() returns text[] language sql immutable set search_path to ''public'' as %L',
    format('select %L::text[]', array(select x from unnest(public.w24_privat_tabellen()) x where x <> all (array['rechnung_einstellungen', 'kunden_zaehler',
      'rechnung_zaehler', 'anmelde_links', 'fs_strecken', 'anmeldungen', 'anmelde_vertraege', 'rechnungen', 'schueler_dokumente', 'nachbesetzung_angebote', 'nachbesetzung_empfaenger']))));
  -- w24_ausgenommen bleibt: die fünf Einträge waren auch vorher nie in der Sicherung
end $w24$;
drop function if exists public.w24_backup_inhalt(uuid);
create or replace function public.w24_backup_inhalt(p_backup uuid)
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
  select jsonb_build_object(
    'tabellen', case when x.tab ? 'kalender_termine' then x.tab || jsonb_build_object('kalender_termine',
       (select coalesce(jsonb_agg(z.t order by z.nr), '[]'::jsonb) from jsonb_array_elements(x.tab -> 'kalender_termine') with ordinality z(t, nr)
         where not public.termin_ist_endgueltig_weg(z.t ->> 'id'))) else x.tab end,
    'pruefsumme_ok', x.ok)
  from (select coalesce(b.daten -> 'tabellen', '{}'::jsonb) || coalesce(p.daten, '{}'::jsonb) as tab,
               b.pruefsumme is not null
                 and b.pruefsumme in (md5(b.daten::text || '|' || coalesce(p.daten, '{}'::jsonb)::text), case when p.backup_id is null then md5(b.daten::text) end) as ok
          from public.fahrschule_backups b left join public.fahrschule_backups_privat p on p.backup_id = b.id
         where b.id = p_backup) x
$function$;
revoke all on function public.w24_backup_inhalt(uuid) from public, anon, authenticated;
drop function if exists public.w24_luecken();
drop function if exists public.w24_folge_erlaubt();
drop function if exists public.w24_endgueltig_weg(text, jsonb);
drop function if exists public.papierkorb_spur();
commit;
