-- W44 Phase 0, Schritt 2: EINMALIGE Zuordnung alter Auto-Texte zu den Autos der Büro-Liste.
-- NICHT automatisch ausführen. Erst w44-1-lesen.sql, dann Serband fragen, dann die Zeilen unten eintragen.
-- Projekt: oectrvkjunntzsggyhxv (Kompass). NIE im Akademie-Projekt ausführen.
--
-- Wie es wirkt:
--   * Nur Termine OHNE Verbindung (fahrzeug_id leer), deren Text einer eingetragenen Schreibweise entspricht
--     (Groß/Klein und Leerzeichen egal). Der Text selbst bleibt unverändert (alte App-Versionen zeigen ihn weiter).
--   * Ein Text, der hier nicht steht, bleibt einfach Text. Nichts wird geraten.
--   * Von der Leitung entfernte Termine (admin_entfernt_am) bleiben unberührt (der Schutz-Auslöser lässt dort keine Änderung zu).
--   * aktualisiert_am bleibt, wie es ist: Die Apps müssen deshalb nichts neu laden.
--   * Wiederholbar: ein zweiter Lauf ändert nichts mehr. Rückgängig: siehe ganz unten.
begin;

create temp table w44_zuordnung (fahrschule_id uuid not null, text_alt text not null, fahrzeug_id uuid not null) on commit drop;

-- ▼▼▼ HIER EINTRAGEN (eine Zeile je alter Schreibweise): Fahrschule, Text wie im Termin, id des Autos ▼▼▼
-- Von Serband bestätigt (HS10, 03.12.2026). Nur noch die Fahrschule eintragen und die zwei Striche vorn entfernen:
-- insert into w44_zuordnung values
--   ('<fahrschule_id>', 'Audi A3 Automatik', '21829a53-ac1f-4874-a8fb-afba862c3612'),  -- Audi A3 · OF OO 133
--   ('<fahrschule_id>', 'Audi A1',           '73ee2d09-629d-42f7-ae2b-f061f842b0cc');  -- Audi A1 (Schalter)
-- ▲▲▲ ENDE ▲▲▲

-- Schutz: jede Zeile muss ein Auto DERSELBEN Fahrschule nennen, und keine Schreibweise darf zweimal vorkommen
do $$
declare n int;
begin
  select count(*) into n from w44_zuordnung z
   where not exists (select 1 from public.fahrschule_fahrzeuge f where f.id = z.fahrzeug_id and f.fahrschule_id = z.fahrschule_id);
  if n > 0 then raise exception 'W44-Zuordnung: % Zeile(n) nennen ein Auto, das es in dieser Fahrschule nicht gibt. Nichts geändert.', n; end if;
  select count(*) into n from (select 1 from w44_zuordnung group by fahrschule_id, public.fahrzeug_norm(text_alt) having count(*) > 1) d;
  if n > 0 then raise exception 'W44-Zuordnung: % Schreibweise(n) stehen doppelt in der Liste. Nichts geändert.', n; end if;
end $$;

-- Merkliste für den Rückweg (bleibt in der Datenbank, klein): welche Termine hat dieser Lauf verbunden
create table if not exists public.w44_zuordnung_lauf (termin_id text primary key, fahrzeug_id uuid not null, am timestamptz not null default now());
alter table public.w44_zuordnung_lauf enable row level security; -- keine Regel = nur Server
revoke all on public.w44_zuordnung_lauf from public, anon, authenticated;

with geaendert as (
  update public.kalender_termine t
     set fahrzeug_id = z.fahrzeug_id
    from w44_zuordnung z
   where t.fahrschule_id = z.fahrschule_id
     and public.fahrzeug_norm(t.fahrzeug) = public.fahrzeug_norm(z.text_alt)
     and t.fahrzeug_id is null
     and t.admin_entfernt_am is null
  returning t.id, t.fahrzeug_id
)
insert into public.w44_zuordnung_lauf (termin_id, fahrzeug_id) select id, fahrzeug_id from geaendert on conflict (termin_id) do nothing;

-- Ergebnis ansehen, BEVOR bestätigt wird: verbunden je Auto, und was noch Text ist
select f.name as auto, count(*) as termine_verbunden
  from public.kalender_termine t join public.fahrschule_fahrzeuge f on f.id = t.fahrzeug_id
 group by f.name order by 2 desc;
select btrim(fahrzeug) as bleibt_text, count(*) as termine
  from public.kalender_termine where nullif(btrim(fahrzeug), '') is not null and fahrzeug_id is null
 group by 1 order by 2 desc;

commit;

-- Rückgängig (nur die Termine dieses Laufs; später im Büro oder in der App neu gewählte Autos bleiben):
-- begin;
-- update public.kalender_termine t set fahrzeug_id = null from public.w44_zuordnung_lauf l where l.termin_id = t.id and t.fahrzeug_id = l.fahrzeug_id;
-- drop table public.w44_zuordnung_lauf;
-- commit;
