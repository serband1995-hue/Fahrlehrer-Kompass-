-- R2n_01 (22.12.2026) · Online-Buchung: keine Überschneidung, Schüler der Buchung merken.
--   * public_bookings.schueler_id (darf leer sein): welcher Schüler ein freies Angebot angenommen hat. Die App übernimmt genau ihn.
--   * Sperre beim Anlegen (BEFORE INSERT): zwei bestätigte Buchungen desselben Fahrlehrers am selben Tag dürfen sich nicht überschneiden
--     (vorher fing der eindeutige Index nur die GLEICHE Anfangszeit). Wettlaufsicher: je Fahrlehrer und Tag eine Transaktions-Sperre.
--     Fehlercode KB001, die Edge Function public-booking meldet ihn als „Termin nicht mehr frei“.
--     NIE abgewiesen: LeadConnector-Übernahmen (lc_termin_id gesetzt), Sperrzeiten (art gesetzt), nicht bestätigte Zeilen.
--     Sie zählen aber als belegt, wenn danach jemand online bucht. Die Annahme eines Angebots läuft unverändert (Funktionen aus
--     20261221_r2_t3_01 schreiben nicht in public_bookings; überschneidet sich die Buchung, gibt die Edge Function das Angebot zurück).
--   * Lese-Regel für den Super-Admin auf public_bookings (Büro und Leitung dürfen schon lesen): ohne sie sähe er beim Zurückholen
--     eines Termins aus dem Papierkorb keine Online-Buchung.
-- Reihenfolge: ERST diese Migration, DANN public-booking neu deployen (beides läuft auch allein ohne Fehler).
-- Wiederholbar. Rückweg: supabase/rueckweg/20261222_r2n_01_rueckweg.sql
begin;

alter table public.public_bookings add column if not exists schueler_id text;

create or replace function public.buchung_ueberlappung_sperre()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare z jsonb := to_jsonb(new);
begin
  if new.status is distinct from 'bestaetigt' or z->>'lc_termin_id' is not null or z->>'art' is not null then
    return new;
  end if;
  -- wer zweitens kommt, wartet hier, bis der erste fertig ist, und sieht dann dessen Zeile
  perform pg_advisory_xact_lock(hashtextextended('kompass-buchung:' || new.fahrlehrer_id::text || ':' || new.datum::text, 0));
  if exists (select 1 from public.public_bookings b
              where b.fahrlehrer_id = new.fahrlehrer_id and b.datum = new.datum and b.status = 'bestaetigt'
                and lpad(b.von, 5, '0') < lpad(new.bis, 5, '0') and lpad(b.bis, 5, '0') > lpad(new.von, 5, '0')) then -- Text; „9:00“ ohne führende Null ist erlaubt
    raise exception 'Termin ist nicht mehr frei' using errcode = 'KB001';
  end if;
  return new;
end
$function$;
revoke all on function public.buchung_ueberlappung_sperre() from public, anon, authenticated;

drop trigger if exists trg_buchung_ueberlappung on public.public_bookings;
create trigger trg_buchung_ueberlappung before insert on public.public_bookings
  for each row execute function public.buchung_ueberlappung_sperre();

drop policy if exists "Super Admin liest Buchungen" on public.public_bookings;
create policy "Super Admin liest Buchungen" on public.public_bookings as permissive for select to authenticated
  using (is_super_admin(auth.uid()));

commit;
