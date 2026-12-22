-- Runde 3, Team 4: Kalender-Abo (ICS) je Fahrlehrer.
-- Je Fahrlehrer höchstens ein Abo. Gespeichert wird nur der SHA-256 des Schlüssels (der Schlüssel selbst nie).
-- Neu erzeugen überschreibt die Zeile (der alte Link ist sofort tot), Ausschalten löscht sie. Kein Papierkorb:
-- ein geheimer Zugang soll beim Ausschalten sofort und endgültig weg sein (neu erzeugen geht jederzeit).
-- Kein direkter Tabellenzugriff für App/Büro (RLS an, keine Regel, keine Rechte): nur die vier Funktionen unten
-- (für die eigene Zeile) und die Edge Function kalender-abo (Service-Rolle). Nicht in der Sicherung (Zugangs-Hash gehört
-- nicht ins Backup): die Tabelle wird unten in w24_ausgenommen() eingetragen. Beim Rückbau darf der Eintrag stehen bleiben.
-- Wiederholbar einspielbar.
-- Rückbau (Schalter aus = alter Zustand; die App blendet den Abschnitt dann von selbst aus):
--   drop function if exists public.kalender_abo_status(), public.kalender_abo_neu(), public.kalender_abo_namen(text), public.kalender_abo_aus(), public.kalender_abo_darf();
--   drop table if exists public.kalender_abos;
begin;

create table if not exists public.kalender_abos (
  fahrlehrer_id uuid primary key references public.profiles(id) on delete cascade,
  fahrschule_id uuid not null references public.fahrschulen(id) on delete cascade,
  token_hash text not null unique,
  namen text not null default 'kurz' check (namen in ('kurz', 'voll', 'ohne')),
  erstellt_am timestamptz not null default now(),
  zuletzt_abgerufen_am timestamptz
);
alter table public.kalender_abos enable row level security;
revoke all on public.kalender_abos from anon, authenticated;
grant select, insert, update, delete on public.kalender_abos to service_role;

-- Aus der Sicherung ausnehmen: an die vorhandene Liste anhängen (nichts überschreiben, wiederholbar)
do $w$
begin
  if to_regprocedure('public.w24_ausgenommen()') is not null and not ('kalender_abos' = any (public.w24_ausgenommen())) then
    execute format('create or replace function public.w24_ausgenommen() returns text[] language sql immutable set search_path to ''public'' as %L',
      format('select %L::text[]', array_append(public.w24_ausgenommen(), 'kalender_abos')));
  end if;
end
$w$;

-- Wer darf ein Abo haben: aktiv, mit Fahrschule, hat eigene Termine (Fahrlehrer, Leitung, Super-Admin). Büro nicht.
create or replace function public.kalender_abo_darf()
 returns uuid language sql stable security definer set search_path to 'public'
as $function$
  select p.fahrschule_id from public.profiles p
   where p.id = auth.uid() and coalesce(p.aktiv, true) and p.fahrschule_id is not null
     and p.rolle in ('fahrlehrer', 'fahrschule_admin', 'super_admin')
$function$;

create or replace function public.kalender_abo_status()
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
  select case when public.kalender_abo_darf() is null then jsonb_build_object('darf', false)
    else coalesce(
      (select jsonb_build_object('darf', true, 'aktiv', true, 'namen', a.namen, 'erstellt_am', a.erstellt_am, 'zuletzt_abgerufen_am', a.zuletzt_abgerufen_am)
         from public.kalender_abos a where a.fahrlehrer_id = auth.uid() and a.fahrschule_id = public.kalender_abo_darf()),
      jsonb_build_object('darf', true, 'aktiv', false)) end
$function$;

-- Neuer Schlüssel (32 Zufalls-Bytes). Er wird genau einmal zurückgegeben. Die Namens-Einstellung bleibt.
create or replace function public.kalender_abo_neu()
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare
  fs uuid := public.kalender_abo_darf();
  t text;
  a public.kalender_abos;
begin
  if fs is null then raise exception 'KEIN_ZUGRIFF' using errcode = '42501'; end if;
  t := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.kalender_abos (fahrlehrer_id, fahrschule_id, token_hash)
    values (auth.uid(), fs, encode(sha256(convert_to(t, 'UTF8')), 'hex'))
  on conflict (fahrlehrer_id) do update
    set token_hash = excluded.token_hash, fahrschule_id = excluded.fahrschule_id, erstellt_am = now(), zuletzt_abgerufen_am = null
  returning * into a;
  return jsonb_build_object('token', t, 'namen', a.namen, 'erstellt_am', a.erstellt_am);
end
$function$;

create or replace function public.kalender_abo_namen(p_namen text)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  if public.kalender_abo_darf() is null then raise exception 'KEIN_ZUGRIFF' using errcode = '42501'; end if;
  update public.kalender_abos set namen = p_namen where fahrlehrer_id = auth.uid();
end
$function$;

-- Ausschalten geht immer für die eigene Zeile (auch wenn sich die Rolle inzwischen geändert hat)
create or replace function public.kalender_abo_aus()
 returns void language sql security definer set search_path to 'public'
as $function$
  delete from public.kalender_abos where fahrlehrer_id = auth.uid()
$function$;

revoke all on function public.kalender_abo_darf(), public.kalender_abo_status(), public.kalender_abo_neu(),
  public.kalender_abo_namen(text), public.kalender_abo_aus() from public, anon;
grant execute on function public.kalender_abo_status(), public.kalender_abo_neu(),
  public.kalender_abo_namen(text), public.kalender_abo_aus() to authenticated;

commit;
