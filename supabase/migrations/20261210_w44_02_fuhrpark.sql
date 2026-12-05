-- W44 Fuhrpark, Phase 1 (🗣 Serband 03.12.2026: „schöne geordnete Struktur, saubere Architektur“; Erinnerungen, Löschen,
-- Mängel melden und erledigen, Filter, Suche; Fahrlehrer und Büro tragen ein).
-- Projekt: oectrvkjunntzsggyhxv (Kompass). NIE im Akademie-Projekt ausführen. Einmal ausführbar und wiederholbar.
-- Braucht: Phase 0 (20261209_w44_01), is_buero / is_fahrschule_admin / is_super_admin, my_fahrschule_id, k6_meine_fahrschule,
--          buero_darf_verwalten, buero_bearbeiter, aenderungsprotokoll, w24_tabellen_liste (alle live).
-- Rückweg: supabase/rueckweg/20261210_w44_02_rueckweg.sql
--
-- 1) fahrschule_fahrzeuge bekommt: kennzeichen, marke_modell, getriebe (schalter | automatik), status (faehrt | werkstatt |
--    ausgefallen | verkauft), km_stand, km_stand_am, notiz. Bestehende Spalten bleiben unverändert (typ, klasse, aktiv,
--    fahrlehrer_ids): Online-Buchung, Belegung (W34) und Doppelbelegung (K18) laufen wie bisher. getriebe wird einmal aus typ
--    abgeleitet (schalt/Schalter → schalter, Automatik/automatik → automatik); typ selbst wird nicht angefasst.
-- 2) fahrzeug_fristen: Fristen und Erinnerungen je Auto (HU, UVV, Inspektion, Reifen, Versicherung, Leasing-Ende,
--    Führerscheinkontrolle, eigene). Abstand je Frist einstellbar (intervall_monate, leer = einmalig), nichts ist fest eingebaut.
--    „Erledigt“ legt bei einem Abstand von selbst die nächste Frist an (ab dem Erledigt-Datum); „wieder offen“ nimmt sie zurück.
-- 3) fahrzeug_eintraege: Verlauf je Auto (Wartung, Reparatur, Schaden, Reifen, Km, Mangel, Notiz, Ausfall). Kosten nur als Zahl.
--    Mangel hat einen Stand (offen | in_arbeit | erledigt). Ein Km-Eintrag schreibt den Km-Stand am Auto fort; „Ausfall“ setzt
--    das Auto auf „ausgefallen“.
-- 4) fahrzeug_eintrag_verursacher: wer einen Schaden verursacht hat – eigene Tabelle; lesen nur Büro, Leitung, Super-Admin,
--    schreiben nur Büro mit Verwalten-Recht, Leitung, Super-Admin. Ein Fahrlehrer sieht sie nie.
-- 5) Rechte (Regeln in der Datenbank):
--    * Büro mit Verwalten-Recht, Leitung, Super-Admin: alles in der eigenen Fahrschule (Super-Admin überall).
--    * Fahrlehrer: nur Autos, die er fährt (fahrlehrer_ids enthält ihn): Fristen und Einträge lesen und anlegen, Fristen
--      erledigen, Mangel-Stand ändern; ändern und löschen nur, was er selbst angelegt hat. Führerscheinkontrolle und
--      Verursacher sieht er nie. Fremde Autos: nur die Auto-Zeile selbst (Name, Stand) und die Belegung (W34) wie bisher.
--    * Büro ohne Verwalten-Recht: liest alles (auch Führerscheinkontrolle und Verursacher); anlegen, erledigen und Mangel-Stand
--      wie ein Fahrlehrer, für alle Autos der Fahrschule; ändern und löschen nur Eigenes.
--    Autos werden NIE endgültig gelöscht (Entscheidung zu Phase 0, Punkt „endgültiges Löschen vs. termin_entfernt_schutz“):
--    „verkauft“ oder „entfernt“ (aktiv = false) behalten Verlauf, Fristen und die Verbindung der Termine. Die Fremdschlüssel der
--    neuen Tabellen stehen auf „restrict“; es gibt in Büro und App keinen Weg, ein Auto ganz zu löschen.
--    Löschen = Papierkorb (geloescht_am), mit Rückgängig. Endgültig löschen nur Büro mit Verwalten-Recht/Leitung/Super-Admin und nur aus dem Papierkorb.
--    Hinweis: Die Auto-Zeile (auch kennzeichen und notiz) lesen wie bisher alle Zugänge der Fahrschule.
-- 6) Wer und wann setzt der Server (Auslöser); wichtige Änderungen stehen im aenderungsprotokoll.
-- 7) Sicherung (W24): die drei neuen Tabellen stehen in der Tabellenliste (Art „voll“).
begin;

-- ---------- 1. Auto-Zeile ----------
alter table public.fahrschule_fahrzeuge add column if not exists kennzeichen text;
alter table public.fahrschule_fahrzeuge add column if not exists marke_modell text;
alter table public.fahrschule_fahrzeuge add column if not exists getriebe text;
alter table public.fahrschule_fahrzeuge add column if not exists status text not null default 'faehrt';
alter table public.fahrschule_fahrzeuge add column if not exists km_stand integer;
alter table public.fahrschule_fahrzeuge add column if not exists km_stand_am date;
alter table public.fahrschule_fahrzeuge add column if not exists notiz text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fahrschule_fahrzeuge_getriebe_ok') then
    alter table public.fahrschule_fahrzeuge add constraint fahrschule_fahrzeuge_getriebe_ok check (getriebe is null or getriebe in ('schalter', 'automatik'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fahrschule_fahrzeuge_status_ok') then
    alter table public.fahrschule_fahrzeuge add constraint fahrschule_fahrzeuge_status_ok check (status in ('faehrt', 'werkstatt', 'ausgefallen', 'verkauft'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fahrschule_fahrzeuge_km_ok') then
    alter table public.fahrschule_fahrzeuge add constraint fahrschule_fahrzeuge_km_ok check (km_stand is null or km_stand between 0 and 2000000);
  end if;
end $$;
-- einmal ableiten; wer schon ein Getriebe hat, bleibt
update public.fahrschule_fahrzeuge
   set getriebe = case when lower(btrim(typ)) in ('schalt', 'schalter') then 'schalter' when lower(btrim(typ)) = 'automatik' then 'automatik' end
 where getriebe is null and lower(btrim(coalesce(typ, ''))) in ('schalt', 'schalter', 'automatik');

-- ---------- 2. Wer darf was ----------
-- alles: Super-Admin überall; Leitung und Büro mit Verwalten-Recht in der eigenen Fahrschule (wie die Regeln der Auto-Zeile)
create or replace function public.fuhrpark_darf_alles(p_fahrschule uuid)
 returns boolean language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(public.is_super_admin(auth.uid())
      or (p_fahrschule = public.my_fahrschule_id()
          and (public.is_fahrschule_admin(auth.uid()) or (public.is_buero(auth.uid()) and public.buero_darf_verwalten(p_fahrschule)))), false)
$function$;
-- mitmachen (lesen, anlegen): wer das Auto fährt, und das Büro der Fahrschule (auch ohne Verwalten-Recht)
create or replace function public.fuhrpark_darf_mit(p_fahrzeug uuid)
 returns boolean language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(exists (
    select 1 from public.fahrschule_fahrzeuge f
     where f.id = p_fahrzeug
       and f.fahrschule_id = public.k6_meine_fahrschule()
       and (auth.uid() = any (f.fahrlehrer_ids) or public.is_buero(auth.uid()))), false)
$function$;
-- Büro der eigenen Fahrschule (auch ohne Verwalten-Recht): liest alles, auch Führerscheinkontrolle und Verursacher
create or replace function public.fuhrpark_ist_buero(p_fahrschule uuid)
 returns boolean language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(public.is_buero(auth.uid()) and p_fahrschule = public.k6_meine_fahrschule(), false)
$function$;
revoke all on function public.fuhrpark_darf_alles(uuid), public.fuhrpark_darf_mit(uuid), public.fuhrpark_ist_buero(uuid) from public, anon;
grant execute on function public.fuhrpark_darf_alles(uuid), public.fuhrpark_darf_mit(uuid), public.fuhrpark_ist_buero(uuid) to authenticated;

-- Name für „wer“: PIN-Person im Büro, sonst der Name des Kontos
create or replace function public.fuhrpark_wer()
 returns text language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(nullif(btrim(public.buero_bearbeiter()), ''),
                  (select coalesce(nullif(btrim(p.name), ''), split_part(p.email, '@', 1)) from public.profiles p where p.id = auth.uid()))
$function$;
revoke all on function public.fuhrpark_wer() from public, anon, authenticated;

-- ---------- 3. Tabellen ----------
create table if not exists public.fahrzeug_fristen (
  id uuid primary key default gen_random_uuid(),
  fahrschule_id uuid not null,
  fahrzeug_id uuid not null references public.fahrschule_fahrzeuge(id) on delete restrict,
  art text not null check (art in ('hu', 'uvv', 'inspektion', 'reifen', 'versicherung', 'leasing_ende', 'fuehrerscheinkontrolle', 'eigene')),
  titel text not null check (char_length(btrim(titel)) between 1 and 120),
  faellig_am date not null,
  intervall_monate integer check (intervall_monate is null or intervall_monate between 1 and 120),
  erinnern_tage integer[] not null default '{30,7}' check (cardinality(erinnern_tage) <= 6),
  verantwortlich uuid,
  erledigt_am date,
  erledigt_von uuid,
  erledigt_von_name text,
  notiz text check (notiz is null or char_length(notiz) <= 2000),
  vorgaenger_id uuid,
  erstellt_am timestamptz not null default now(),
  erstellt_von uuid,
  erstellt_von_name text,
  aktualisiert_am timestamptz not null default now(),
  geloescht_am timestamptz,
  geloescht_von uuid
);
create index if not exists fahrzeug_fristen_auto on public.fahrzeug_fristen (fahrzeug_id, faellig_am);
create index if not exists fahrzeug_fristen_fs_offen on public.fahrzeug_fristen (fahrschule_id, faellig_am) where erledigt_am is null and geloescht_am is null;

create table if not exists public.fahrzeug_eintraege (
  id uuid primary key default gen_random_uuid(),
  fahrschule_id uuid not null,
  fahrzeug_id uuid not null references public.fahrschule_fahrzeuge(id) on delete restrict,
  art text not null check (art in ('wartung', 'reparatur', 'schaden', 'reifen', 'km', 'mangel', 'notiz', 'ausfall')),
  datum date not null default ((now() at time zone 'Europe/Berlin')::date),
  km integer check (km is null or km between 0 and 2000000),
  text text check (text is null or char_length(text) <= 2000),
  kosten numeric(10,2) check (kosten is null or kosten between 0 and 9999999),
  mangel_status text check (mangel_status is null or mangel_status in ('offen', 'in_arbeit', 'erledigt')),
  verfasser uuid,
  verfasser_name text,
  erstellt_am timestamptz not null default now(),
  aktualisiert_am timestamptz not null default now(),
  geloescht_am timestamptz,
  geloescht_von uuid,
  constraint fahrzeug_eintraege_inhalt check (art = 'km' and km is not null or art <> 'km' and char_length(btrim(coalesce(text, ''))) > 0)
);
create index if not exists fahrzeug_eintraege_auto on public.fahrzeug_eintraege (fahrzeug_id, datum desc);
create index if not exists fahrzeug_eintraege_maengel on public.fahrzeug_eintraege (fahrschule_id) where art = 'mangel' and geloescht_am is null and mangel_status <> 'erledigt';

create table if not exists public.fahrzeug_eintrag_verursacher (
  eintrag_id uuid primary key references public.fahrzeug_eintraege(id) on delete cascade,
  fahrschule_id uuid not null,
  verursacher text not null check (char_length(btrim(verursacher)) between 1 and 200),
  bearbeiter text,
  aktualisiert_am timestamptz not null default now()
);

-- ---------- 4. Auslöser: Stempel, Schutz, Folgen ----------
create or replace function public.fahrzeug_fristen_stempel()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  fs uuid;
  alles boolean;
  ich uuid := auth.uid();
begin
  select f.fahrschule_id into fs from public.fahrschule_fahrzeuge f where f.id = new.fahrzeug_id;
  if fs is null then raise exception 'Dieses Auto gibt es nicht.' using errcode = 'P0001'; end if;
  new.fahrschule_id := fs;
  new.titel := btrim(new.titel);
  new.notiz := nullif(btrim(coalesce(new.notiz, '')), '');
  new.erinnern_tage := coalesce((select array_agg(distinct t order by t desc) from unnest(new.erinnern_tage) t where t between 0 and 365), '{}');
  -- ohne Nutzer (Server, Sicherung) und bei der Folge-Frist (fahrzeug_fristen_folge setzt den Merker nur für seine eigenen Schritte)
  if coalesce(current_setting('kompass.fuhrpark_folge', true), '') = '1' then ich := null; end if;
  -- Zuständige Person nur prüfen, wenn sie neu gesetzt wird: Ist sie später nicht mehr in der Fahrschule, bleibt die Frist
  -- trotzdem erledigbar und löschbar (sonst hinge sie für immer fest)
  if ich is not null and new.verantwortlich is not null and (tg_op = 'INSERT' or new.verantwortlich is distinct from old.verantwortlich)
     and not exists (select 1 from public.profiles p where p.id = new.verantwortlich and p.fahrschule_id = fs) then
    raise exception 'Diese Person gehört nicht zur Fahrschule.' using errcode = 'P0001';
  end if;
  alles := ich is null or public.fuhrpark_darf_alles(fs);
  if tg_op = 'INSERT' then
    if ich is not null then
      new.erstellt_von := ich; new.erstellt_von_name := public.fuhrpark_wer();
      new.erstellt_am := now(); new.geloescht_am := null; new.geloescht_von := null;
      new.vorgaenger_id := null; -- die Verbindung zur Vorgänger-Frist setzt nur der Server (Folge-Frist)
    end if;
    new.aktualisiert_am := new.erstellt_am;
    if new.erledigt_am is not null and ich is not null then new.erledigt_von := ich; new.erledigt_von_name := public.fuhrpark_wer(); end if;
    return new;
  end if;
  -- UPDATE: was nie wechselt
  new.fahrzeug_id := old.fahrzeug_id; new.fahrschule_id := old.fahrschule_id;
  new.erstellt_am := old.erstellt_am; new.erstellt_von := old.erstellt_von; new.erstellt_von_name := old.erstellt_von_name;
  new.vorgaenger_id := old.vorgaenger_id;
  if not alles and old.erstellt_von is distinct from ich then
    -- fremde Frist: nur erledigen / wieder öffnen
    if (new.art, new.titel, new.faellig_am, new.intervall_monate, new.erinnern_tage, new.verantwortlich, new.notiz, new.geloescht_am)
       is distinct from (old.art, old.titel, old.faellig_am, old.intervall_monate, old.erinnern_tage, old.verantwortlich, old.notiz, old.geloescht_am) then
      raise exception 'Diese Frist hat jemand anderes angelegt. Du kannst sie erledigen, aber nicht ändern oder löschen.' using errcode = 'P0001';
    end if;
  end if;
  if new.erledigt_am is distinct from old.erledigt_am then
    if new.erledigt_am is null then new.erledigt_von := null; new.erledigt_von_name := null;
    elsif ich is not null then new.erledigt_von := ich; new.erledigt_von_name := public.fuhrpark_wer(); end if;
  else
    new.erledigt_von := old.erledigt_von; new.erledigt_von_name := old.erledigt_von_name;
  end if;
  if new.geloescht_am is distinct from old.geloescht_am then
    if new.geloescht_am is null then new.geloescht_von := null;
    else new.geloescht_am := now(); new.geloescht_von := ich; end if;
  else
    new.geloescht_von := old.geloescht_von;
  end if;
  new.aktualisiert_am := now();
  return new;
end $function$;

-- Nach dem Speichern: Folge-Frist bei „erledigt“ mit Abstand, Rücknahme bei „wieder offen“, Spur
create or replace function public.fahrzeug_fristen_folge()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare wer text := public.fuhrpark_wer();
begin
  if coalesce(current_setting('kompass.fuhrpark_folge', true), '') = '1' then return null; end if; -- eigener Folge-Schritt
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
      values (new.fahrschule_id, 'fahrzeug_fristen', new.id::text, 'angelegt', null, new.titel || ' · fällig ' || to_char(new.faellig_am, 'DD.MM.YYYY'), auth.uid(), wer, null);
    end if;
    return null;
  end if;
  if new.erledigt_am is not null and old.erledigt_am is null then
    if new.intervall_monate is not null and new.geloescht_am is null
       -- gibt es schon eine Folge-Frist (auch im Papierkorb), entsteht keine zweite: sonst wären nach „Zurückholen“ zwei offen
       and not exists (select 1 from public.fahrzeug_fristen n where n.vorgaenger_id = new.id) then
      perform set_config('kompass.fuhrpark_folge', '1', true);
      insert into public.fahrzeug_fristen (fahrschule_id, fahrzeug_id, art, titel, faellig_am, intervall_monate, erinnern_tage, verantwortlich, vorgaenger_id, erstellt_von, erstellt_von_name)
      values (new.fahrschule_id, new.fahrzeug_id, new.art, new.titel, (new.erledigt_am + make_interval(months => new.intervall_monate))::date,
              new.intervall_monate, new.erinnern_tage, new.verantwortlich, new.id, new.erstellt_von, 'von selbst (Folge-Frist)');
      perform set_config('kompass.fuhrpark_folge', '', true);
    end if;
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    values (new.fahrschule_id, 'fahrzeug_fristen', new.id::text, 'erledigt', null, new.titel || ' · ' || to_char(new.erledigt_am, 'DD.MM.YYYY'), auth.uid(), wer, null);
  elsif new.erledigt_am is null and old.erledigt_am is not null then
    -- Folge-Frist zurücknehmen, solange niemand sie angefasst hat
    -- (ganz entfernen, nicht in den Papierkorb: sie war nie eine eigene Eingabe)
    delete from public.fahrzeug_fristen n
     where n.vorgaenger_id = new.id and n.geloescht_am is null and n.erledigt_am is null and n.aktualisiert_am = n.erstellt_am and n.erstellt_von_name = 'von selbst (Folge-Frist)';
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    values (new.fahrschule_id, 'fahrzeug_fristen', new.id::text, 'erledigt', to_char(old.erledigt_am, 'DD.MM.YYYY'), 'wieder offen', auth.uid(), wer, null);
  end if;
  if (new.geloescht_am is null) is distinct from (old.geloescht_am is null) and auth.uid() is not null then
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    values (new.fahrschule_id, 'fahrzeug_fristen', new.id::text, 'geloescht', (old.geloescht_am is not null)::text, (new.geloescht_am is not null)::text, auth.uid(), wer, new.titel);
  end if;
  if new.faellig_am is distinct from old.faellig_am then
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    values (new.fahrschule_id, 'fahrzeug_fristen', new.id::text, 'faellig_am', old.faellig_am::text, new.faellig_am::text, auth.uid(), wer, new.titel);
  end if;
  return null;
end $function$;

create or replace function public.fahrzeug_eintraege_stempel()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  fs uuid;
  alles boolean;
  ich uuid := auth.uid();
begin
  select f.fahrschule_id into fs from public.fahrschule_fahrzeuge f where f.id = new.fahrzeug_id;
  if fs is null then raise exception 'Dieses Auto gibt es nicht.' using errcode = 'P0001'; end if;
  new.fahrschule_id := fs;
  new.text := nullif(btrim(coalesce(new.text, '')), '');
  if new.art = 'mangel' then new.mangel_status := coalesce(new.mangel_status, 'offen'); else new.mangel_status := null; end if;
  alles := ich is null or public.fuhrpark_darf_alles(fs);
  if tg_op = 'INSERT' then
    if ich is not null then
      new.verfasser := ich; new.verfasser_name := public.fuhrpark_wer();
      new.erstellt_am := now(); new.geloescht_am := null; new.geloescht_von := null;
    end if;
    new.aktualisiert_am := new.erstellt_am;
    return new;
  end if;
  new.fahrzeug_id := old.fahrzeug_id; new.fahrschule_id := old.fahrschule_id;
  new.erstellt_am := old.erstellt_am; new.verfasser := old.verfasser; new.verfasser_name := old.verfasser_name;
  if not alles and old.verfasser is distinct from ich then
    -- fremder Eintrag: nur der Stand eines Mangels
    if (new.art, new.datum, new.km, new.text, new.kosten, new.geloescht_am) is distinct from (old.art, old.datum, old.km, old.text, old.kosten, old.geloescht_am) then
      raise exception 'Diesen Eintrag hat jemand anderes geschrieben. Du kannst ihn nicht ändern oder löschen.' using errcode = 'P0001';
    end if;
  end if;
  if new.geloescht_am is distinct from old.geloescht_am then
    if new.geloescht_am is null then new.geloescht_von := null;
    else new.geloescht_am := now(); new.geloescht_von := ich; end if;
  else
    new.geloescht_von := old.geloescht_von;
  end if;
  new.aktualisiert_am := now();
  return new;
end $function$;

-- Nach dem Speichern: Km-Stand am Auto, Ausfall, Spur
create or replace function public.fahrzeug_eintraege_folge()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare wer text := public.fuhrpark_wer();
begin
  -- Km-Stand am Auto = der neueste nicht gelöschte Eintrag mit Km. Neu gerechnet bei jedem Eintrag mit Km, bei Änderung von Km
  -- oder Datum und beim Löschen/Zurückholen (ein Tippfehler verschwindet so wieder, wenn sein Eintrag gelöscht wird).
  if (tg_op = 'INSERT' and new.km is not null)
     or (tg_op = 'UPDATE' and (new.km is not null or old.km is not null)
         and (new.km is distinct from old.km or new.datum is distinct from old.datum or (new.geloescht_am is null) is distinct from (old.geloescht_am is null))) then
    update public.fahrschule_fahrzeuge f
       set km_stand = (select e.km from public.fahrzeug_eintraege e where e.fahrzeug_id = new.fahrzeug_id and e.km is not null and e.geloescht_am is null order by e.datum desc, e.erstellt_am desc limit 1),
           km_stand_am = (select e.datum from public.fahrzeug_eintraege e where e.fahrzeug_id = new.fahrzeug_id and e.km is not null and e.geloescht_am is null order by e.datum desc, e.erstellt_am desc limit 1)
     where f.id = new.fahrzeug_id;
  end if;
  if tg_op = 'INSERT' then
    if new.art = 'ausfall' then
      update public.fahrschule_fahrzeuge f set status = 'ausgefallen' where f.id = new.fahrzeug_id and f.status in ('faehrt', 'werkstatt');
    end if;
    if auth.uid() is not null then
      insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
      values (new.fahrschule_id, 'fahrzeug_eintraege', new.id::text, 'angelegt', null, new.art || coalesce(': ' || left(new.text, 120), '') || coalesce(' · ' || new.km || ' km', ''), auth.uid(), wer, null);
    end if;
    return null;
  end if;
  if new.mangel_status is distinct from old.mangel_status then
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    values (new.fahrschule_id, 'fahrzeug_eintraege', new.id::text, 'mangel_status', old.mangel_status, new.mangel_status, auth.uid(), wer, left(new.text, 120));
  end if;
  if (new.geloescht_am is null) is distinct from (old.geloescht_am is null) then
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    values (new.fahrschule_id, 'fahrzeug_eintraege', new.id::text, 'geloescht', (old.geloescht_am is not null)::text, (new.geloescht_am is not null)::text, auth.uid(), wer, left(new.text, 120));
  end if;
  return null;
end $function$;

create or replace function public.fahrzeug_verursacher_stempel()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  select e.fahrschule_id into new.fahrschule_id from public.fahrzeug_eintraege e where e.id = new.eintrag_id;
  if new.fahrschule_id is null then raise exception 'Diesen Eintrag gibt es nicht.' using errcode = 'P0001'; end if;
  new.verursacher := btrim(new.verursacher);
  new.bearbeiter := public.fuhrpark_wer();
  new.aktualisiert_am := now();
  return new;
end $function$;

-- Stand des Autos: Spur
create or replace function public.fahrzeug_status_spur()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if new.status is distinct from old.status then
    insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld, alt, neu, geaendert_von, bearbeiter, grund)
    values (new.fahrschule_id, 'fahrschule_fahrzeuge', new.id::text, 'status', old.status, new.status, auth.uid(), public.fuhrpark_wer(), new.name);
  end if;
  return null;
end $function$;

-- „Wieder im Einsatz“: Wer einen Ausfall melden darf (wer das Auto fährt, Büro, Leitung), darf das Auto auch wieder zurückmelden.
-- Die Auto-Zeile selbst dürfen Fahrlehrer und Büro ohne Verwalten-Recht nicht ändern; deshalb dieser eine, enge Weg:
-- nur von „ausgefallen“ auf „faehrt“, nichts sonst. Die Spur schreibt trg_fahrzeug_status_spur.
create or replace function public.fuhrpark_wieder_im_einsatz(p_fahrzeug uuid)
 returns boolean language plpgsql security definer set search_path to 'public'
as $function$
declare fs uuid; n integer;
begin
  select f.fahrschule_id into fs from public.fahrschule_fahrzeuge f where f.id = p_fahrzeug;
  if fs is null or not (public.fuhrpark_darf_alles(fs) or public.fuhrpark_darf_mit(p_fahrzeug)) then
    raise exception 'Dafür fehlt die Berechtigung.' using errcode = '42501';
  end if;
  update public.fahrschule_fahrzeuge set status = 'faehrt' where id = p_fahrzeug and status = 'ausgefallen';
  get diagnostics n = row_count;
  return n > 0;
end $function$;
revoke all on function public.fuhrpark_wieder_im_einsatz(uuid) from public, anon;
grant execute on function public.fuhrpark_wieder_im_einsatz(uuid) to authenticated;

revoke all on function public.fahrzeug_fristen_stempel(), public.fahrzeug_fristen_folge(), public.fahrzeug_eintraege_stempel(),
  public.fahrzeug_eintraege_folge(), public.fahrzeug_verursacher_stempel(), public.fahrzeug_status_spur() from public, anon, authenticated;

drop trigger if exists trg_fahrzeug_fristen_a_stempel on public.fahrzeug_fristen;
create trigger trg_fahrzeug_fristen_a_stempel before insert or update on public.fahrzeug_fristen for each row execute function public.fahrzeug_fristen_stempel();
drop trigger if exists trg_fahrzeug_fristen_z_folge on public.fahrzeug_fristen;
create trigger trg_fahrzeug_fristen_z_folge after insert or update on public.fahrzeug_fristen for each row execute function public.fahrzeug_fristen_folge();
drop trigger if exists trg_fahrzeug_eintraege_a_stempel on public.fahrzeug_eintraege;
create trigger trg_fahrzeug_eintraege_a_stempel before insert or update on public.fahrzeug_eintraege for each row execute function public.fahrzeug_eintraege_stempel();
drop trigger if exists trg_fahrzeug_eintraege_z_folge on public.fahrzeug_eintraege;
create trigger trg_fahrzeug_eintraege_z_folge after insert or update on public.fahrzeug_eintraege for each row execute function public.fahrzeug_eintraege_folge();
drop trigger if exists trg_fahrzeug_verursacher_stempel on public.fahrzeug_eintrag_verursacher;
create trigger trg_fahrzeug_verursacher_stempel before insert or update on public.fahrzeug_eintrag_verursacher for each row execute function public.fahrzeug_verursacher_stempel();
drop trigger if exists trg_fahrzeug_status_spur on public.fahrschule_fahrzeuge;
create trigger trg_fahrzeug_status_spur after update of status on public.fahrschule_fahrzeuge for each row execute function public.fahrzeug_status_spur();

-- ---------- 5. Zugriffsregeln ----------
alter table public.fahrzeug_fristen enable row level security;
alter table public.fahrzeug_eintraege enable row level security;
alter table public.fahrzeug_eintrag_verursacher enable row level security;
revoke all on public.fahrzeug_fristen, public.fahrzeug_eintraege, public.fahrzeug_eintrag_verursacher from public, anon;
grant select, insert, update, delete on public.fahrzeug_fristen, public.fahrzeug_eintraege, public.fahrzeug_eintrag_verursacher to authenticated;

drop policy if exists "Fuhrpark Fristen lesen" on public.fahrzeug_fristen;
create policy "Fuhrpark Fristen lesen" on public.fahrzeug_fristen for select to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id) or public.fuhrpark_ist_buero(fahrschule_id) or (public.fuhrpark_darf_mit(fahrzeug_id) and art <> 'fuehrerscheinkontrolle'));
drop policy if exists "Fuhrpark Fristen anlegen" on public.fahrzeug_fristen;
create policy "Fuhrpark Fristen anlegen" on public.fahrzeug_fristen for insert to authenticated
  with check (public.fuhrpark_darf_alles(fahrschule_id) or (public.fuhrpark_darf_mit(fahrzeug_id) and art <> 'fuehrerscheinkontrolle'));
drop policy if exists "Fuhrpark Fristen aendern" on public.fahrzeug_fristen;
create policy "Fuhrpark Fristen aendern" on public.fahrzeug_fristen for update to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id) or (public.fuhrpark_darf_mit(fahrzeug_id) and art <> 'fuehrerscheinkontrolle'))
  with check (public.fuhrpark_darf_alles(fahrschule_id) or (public.fuhrpark_darf_mit(fahrzeug_id) and art <> 'fuehrerscheinkontrolle'));
drop policy if exists "Fuhrpark Fristen endgueltig loeschen" on public.fahrzeug_fristen;
create policy "Fuhrpark Fristen endgueltig loeschen" on public.fahrzeug_fristen for delete to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id) and geloescht_am is not null);

drop policy if exists "Fuhrpark Eintraege lesen" on public.fahrzeug_eintraege;
create policy "Fuhrpark Eintraege lesen" on public.fahrzeug_eintraege for select to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id) or public.fuhrpark_darf_mit(fahrzeug_id));
drop policy if exists "Fuhrpark Eintraege anlegen" on public.fahrzeug_eintraege;
create policy "Fuhrpark Eintraege anlegen" on public.fahrzeug_eintraege for insert to authenticated
  with check (public.fuhrpark_darf_alles(fahrschule_id) or public.fuhrpark_darf_mit(fahrzeug_id));
drop policy if exists "Fuhrpark Eintraege aendern" on public.fahrzeug_eintraege;
create policy "Fuhrpark Eintraege aendern" on public.fahrzeug_eintraege for update to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id) or public.fuhrpark_darf_mit(fahrzeug_id))
  with check (public.fuhrpark_darf_alles(fahrschule_id) or public.fuhrpark_darf_mit(fahrzeug_id));
drop policy if exists "Fuhrpark Eintraege endgueltig loeschen" on public.fahrzeug_eintraege;
create policy "Fuhrpark Eintraege endgueltig loeschen" on public.fahrzeug_eintraege for delete to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id) and geloescht_am is not null);

drop policy if exists "Fuhrpark Verursacher lesen nur Buero und Leitung" on public.fahrzeug_eintrag_verursacher;
create policy "Fuhrpark Verursacher lesen nur Buero und Leitung" on public.fahrzeug_eintrag_verursacher for select to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id) or public.fuhrpark_ist_buero(fahrschule_id));
drop policy if exists "Fuhrpark Verursacher schreiben" on public.fahrzeug_eintrag_verursacher;
create policy "Fuhrpark Verursacher schreiben" on public.fahrzeug_eintrag_verursacher for all to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id)) with check (public.fuhrpark_darf_alles(fahrschule_id));

-- ---------- 6. Sicherung (W24): Tabellenliste um die drei Tabellen ergänzt, sonst unverändert ----------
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
    (27,  'fahrzeug_fristen',            'fs',       'fahrschule_id', 'voll'),
    (28,  'fahrschule_pakete',           'fs',       'fahrschule_id', 'voll'),
    (29,  'fahrzeug_eintraege',          'fs',       'fahrschule_id', 'voll'),
    (30,  'fahrschule_preise',           'fs',       'fahrschule_id', 'voll'),
    (31,  'fahrzeug_eintrag_verursacher','fs',       'fahrschule_id', 'voll'),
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

-- Prüf-Abfrage: spalten 7, tabellen 3, regeln 10, ausloeser 6, funktionen 11, in_sicherung 3, getriebe_offen 0
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'fahrschule_fahrzeuge'
          and column_name in ('kennzeichen', 'marke_modell', 'getriebe', 'status', 'km_stand', 'km_stand_am', 'notiz')) as spalten,
       (select count(*) from pg_tables where schemaname = 'public' and tablename in ('fahrzeug_fristen', 'fahrzeug_eintraege', 'fahrzeug_eintrag_verursacher') and rowsecurity) as tabellen,
       (select count(*) from pg_policies where schemaname = 'public' and tablename in ('fahrzeug_fristen', 'fahrzeug_eintraege', 'fahrzeug_eintrag_verursacher')) as regeln,
       (select count(*) from pg_trigger where not tgisinternal and tgenabled = 'O' and tgname in ('trg_fahrzeug_fristen_a_stempel', 'trg_fahrzeug_fristen_z_folge',
          'trg_fahrzeug_eintraege_a_stempel', 'trg_fahrzeug_eintraege_z_folge', 'trg_fahrzeug_verursacher_stempel', 'trg_fahrzeug_status_spur')) as ausloeser,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('fuhrpark_darf_alles', 'fuhrpark_darf_mit', 'fuhrpark_ist_buero', 'fuhrpark_wer', 'fuhrpark_wieder_im_einsatz',
          'fahrzeug_fristen_stempel', 'fahrzeug_fristen_folge', 'fahrzeug_eintraege_stempel', 'fahrzeug_eintraege_folge', 'fahrzeug_verursacher_stempel', 'fahrzeug_status_spur')) as funktionen,
       (select count(*) from public.w24_tabellen_liste() where tabelle in ('fahrzeug_fristen', 'fahrzeug_eintraege', 'fahrzeug_eintrag_verursacher')) as in_sicherung,
       (select count(*) from public.fahrschule_fahrzeuge where getriebe is null and lower(btrim(coalesce(typ, ''))) in ('schalt', 'schalter', 'automatik')) as getriebe_offen;
