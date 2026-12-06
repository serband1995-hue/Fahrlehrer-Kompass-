-- W45_03 (06.12.2026) · Rechte nach der Fehlersuche W45: Prüfungen nur für eigene Schüler, Server-Funktionen nicht mehr ohne Anmeldung.
--
-- Teil A – pruefungstermine anlegen (Fund 11):
--   Vorher („Pruefungstermine Fahrlehrer anlegen“, W21): die Regel prüfte nur fahrschule_id, nicht schueler.fahrlehrer_id. Heute
--   verdeckt das die schueler-Leseregel (die Unterabfrage sieht für Fahrlehrer nur eigene Schüler); würde das Lesen von Schülern
--   je breiter, könnte ein Fahrlehrer Prüfungen für Kollegen-Schüler anlegen. Die Regel „Buero Admin“ (Büro/Leitung, FOR ALL)
--   prüfte gar nicht, ob der Schüler zur eigenen Fahrschule gehört (schueler_id ist Text ohne Fremdschlüssel).
--   Jetzt:
--   * Fahrlehrer (rolle 'fahrlehrer'): nur Schüler mit schueler.fahrlehrer_id = ich (wie „Fahrlehrer sieht eigene Schueler“).
--   * Büro und Leitung (auch Leitung mit faehrt_selbst, die hat rolle 'fahrschule_admin'): alle Schüler der eigenen Fahrschule,
--     zusätzlich geprüft über eine RESTRICTIVE-Regel nur für INSERT (Schüler leer oder in my_fahrschule_id()).
--   * Super-Admin: unverändert alles. Service-Rolle (Edge Functions, Server) umgeht RLS ohnehin.
--   App: legt Prüfungen nur für Schüler aus DB.students an (= eigene Schüler); Leitung/Büro nur aus der Schülerliste der Fahrschule.
--   Nicht geändert: Ändern-Regel des Fahrlehrers (siehe Bericht), Lesen, Büro-Regel für Ändern/Löschen.
--
-- Teil B – EXECUTE auf SECURITY-DEFINER-Funktionen (Fund 12):
--   Supabase gibt jeder neuen Funktion EXECUTE für PUBLIC/anon. Viele Migrationen haben das schon einzeln entzogen, aber nicht
--   alle (u. a. Hilfsfunktionen wie is_buero(uuid) verrieten ohne Anmeldung die Rolle jeder ID; live angelegte Funktionen ohne
--   Migration). Hier: für JEDE security-definer-Funktion im Schema public (keine Erweiterungs-Funktion) EXECUTE von PUBLIC und anon
--   entziehen, AUSSER der Ausnahmeliste. Alle anderen Rollen (authenticated, service_role, supabase_auth_admin …) behalten genau,
--   was sie vorher hatten: wer EXECUTE nur über PUBLIC hatte, bekommt es ausdrücklich (und wird für den Rückweg vermerkt).
--   Funktionen ohne security definer (security invoker) bleiben unberührt: sie laufen mit den Rechten des Aufrufers (anon hat
--   seit W20 auf keiner Tabelle Rechte ausser Quiz-SELECT). Trigger-Funktionen sind mit drin; Trigger prüfen EXECUTE beim Auslösen nicht.
--
--   Wer ruft ohne Anmeldung (anon) überhaupt Funktionen auf? (grep, Stand Branch claude/w45-reparaturen, 06.12.2026)
--   * buchen.html: rpc/fahrzeug_buchung_info (Buchungsseite über QR-Code am Auto) – ÖFFENTLICH.
--   * buchen.html, storno.html: sonst nur Edge Function public-booking (Service-Schlüssel, keine anon-RPC).
--   * quiz.html, quiz-tafel.html, quiz-lehrer.html über quiz-gemeinsam.js (anon-Schlüssel, ohne Anmeldung):
--     quiz_beitreten, quiz_ich, quiz_antworten_senden, quiz_erstellen, quiz_steuern, quiz_entfernen, quiz_verlauf, quiz_zeit (Uhrabgleich in quiz-gemeinsam.js) – ÖFFENTLICH
--     (live angelegt, keine Migration; Schutz über Raum-Code/Spieler-Token/Lehrer-Schlüssel in der Funktion).
--   * einladung.html, check.html, reaktion.html, quiz-loesungen.html: keine Datenbank-Aufrufe.
--   * theorie.html, index.html, buero.html (+ buero*.js, kompass-*.js, schueler-ueberblick.js, fuhrpark*.js): RPCs erst nach der
--     Anmeldung (Rolle authenticated); vor der Anmeldung keine RPC.
--   * Edge Functions: zahlungs-mail/erinnerungs-mail rufen mit anon-Schlüssel + Anmelde-Token des Nutzers (= authenticated);
--     alle anderen (public-booking, admin-create-account, kompass-*-export, trigger-akademie-*) mit Service-Schlüssel.
--   * RLS-Regeln: anon hat nur SELECT auf quiz_raeume/quiz_spieler, deren Regeln sind „using (true)“ (keine Hilfsfunktion).
--     Regeln „to public“ auf anderen Tabellen werden für anon nie ausgewertet (kein Tabellenrecht → Abbruch vorher).
--     Speicher (storage.objects, Bucket theorie): Regeln nur „to authenticated“.
--   * darf_buero_termine(): steht in den W28-Regeln „to public“ auf kalender_termine und hat in W28 bewusst EXECUTE für anon
--     bekommen. Liefert ohne Anmeldung nur false → bleibt vorsichtshalber ÖFFENTLICH (kein Datenleck).
--   Ausnahmeliste unten (v_offen). Alle Überladungen eines Namens zählen als Ausnahme.
--
-- Zweimal einspielbar: Sicherung nur beim ersten Lauf (vorhandene Zeilen bleiben), Entzug/Vergabe sind wiederholbar.
-- Funktionen, die NACH dieser Migration entstehen, bekommen weiterhin die Supabase-Standardrechte (auch anon):
-- jede neue security-definer-Funktion braucht deshalb wie bisher „revoke all … from public, anon“ in ihrer Migration.
-- Rückweg: supabase/rueckweg/20261211_w45_03_rueckweg.sql
begin;

-- ---------- Teil A: pruefungstermine anlegen ----------
drop policy if exists "Pruefungstermine Fahrlehrer anlegen" on public.pruefungstermine;
create policy "Pruefungstermine Fahrlehrer anlegen" on public.pruefungstermine as permissive for insert to authenticated
  with check (fahrlehrer_id = auth.uid() and fahrschule_id = my_fahrschule_id()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.rolle = 'fahrlehrer' and p.aktiv)
    and exists (select 1 from public.schueler s where s.id::text = schueler_id::text and s.fahrschule_id = my_fahrschule_id()
                  and s.fahrlehrer_id = auth.uid()));

drop policy if exists "W45 Pruefungstermine nur Schueler der Fahrschule" on public.pruefungstermine;
create policy "W45 Pruefungstermine nur Schueler der Fahrschule" on public.pruefungstermine as restrictive for insert to authenticated
  with check (is_super_admin(auth.uid())
    or schueler_id is null
    or exists (select 1 from public.schueler s where s.id::text = schueler_id::text and s.fahrschule_id = my_fahrschule_id()));

-- ---------- Teil B: EXECUTE für PUBLIC/anon ----------
create schema if not exists sicherung;
revoke all on schema sicherung from public, anon, authenticated;
create table if not exists sicherung.w45_fn_rechte (
  funktion text not null,            -- regprocedure als Text, z. B. public.is_buero(uuid)
  rolle text not null,               -- 'PUBLIC' / 'anon' = vorher vorhanden und entzogen; sonst = hier ausdrücklich vergeben
  art text not null check (art in ('entzogen', 'vergeben')),
  am timestamptz not null default now(),
  primary key (funktion, rolle, art)
);
revoke all on sicherung.w45_fn_rechte from public, anon, authenticated;
alter table sicherung.w45_fn_rechte enable row level security;

do $w45c$
declare
  v_offen constant text[] := array[
    'fahrzeug_buchung_info',                                                   -- buchen.html (QR-Code am Auto)
    'quiz_beitreten', 'quiz_ich', 'quiz_antworten_senden',                     -- quiz.html (Schüler ohne Konto)
    'quiz_erstellen', 'quiz_steuern', 'quiz_entfernen', 'quiz_verlauf', 'quiz_zeit',        -- quiz-tafel.html / quiz-lehrer.html
    'darf_buero_termine'];                                                     -- W28-Regeln „to public“, liefert für anon false
  f record; r record;
  v_halten text[];
  v_entzogen int := 0; v_vergeben int := 0; v_rest text := '';
begin
  for f in
    select p.oid, p.oid::regprocedure::text as sig, p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef and p.prokind in ('f', 'p')
       and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
       and not (p.proname = any (v_offen))
     order by 2
  loop
    -- Wer hat EXECUTE jetzt (ausser anon und Rollen, deren Recht an anon weitergehen würde)?
    select coalesce(array_agg(ro.rolname::text), '{}') into v_halten
      from pg_roles ro
     where ro.rolname <> 'anon' and ro.rolname !~ '^pg_' and not ro.rolsuper
       and not pg_has_role('anon', ro.oid, 'MEMBER')
       and has_function_privilege(ro.oid, f.oid, 'EXECUTE');

    -- Sicherung (nur was vorher galt; beim zweiten Lauf bleibt der erste Stand)
    if exists (select 1 from aclexplode(coalesce((select proacl from pg_proc where oid = f.oid), acldefault('f', (select proowner from pg_proc where oid = f.oid)))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') then
      insert into sicherung.w45_fn_rechte (funktion, rolle, art) values (f.sig, 'PUBLIC', 'entzogen') on conflict do nothing;
    end if;
    if exists (select 1 from aclexplode(coalesce((select proacl from pg_proc where oid = f.oid), acldefault('f', (select proowner from pg_proc where oid = f.oid)))) a
                where a.grantee = (select oid from pg_roles where rolname = 'anon') and a.privilege_type = 'EXECUTE') then
      insert into sicherung.w45_fn_rechte (funktion, rolle, art) values (f.sig, 'anon', 'entzogen') on conflict do nothing;
    end if;

    execute format('revoke execute on function %s from public, anon', f.sig);
    v_entzogen := v_entzogen + 1;

    -- Rechte der übrigen Rollen genau erhalten
    for r in select unnest(v_halten) as rolname loop
      if not has_function_privilege(r.rolname, f.oid, 'EXECUTE') then
        execute format('grant execute on function %s to %I', f.sig, r.rolname);
        insert into sicherung.w45_fn_rechte (funktion, rolle, art) values (f.sig, r.rolname, 'vergeben') on conflict do nothing;
        v_vergeben := v_vergeben + 1;
      end if;
    end loop;

    if has_function_privilege('anon', f.oid, 'EXECUTE') then v_rest := v_rest || ' ' || f.sig; end if;
  end loop;

  if v_rest <> '' then
    -- z. B. Funktion gehört einer anderen Rolle und die ausführende Rolle darf nicht entziehen: melden, nicht abbrechen
    raise warning 'W45_03: anon darf noch: %', v_rest;
  end if;
  raise notice 'W45_03 fertig: % security-definer-Funktionen ohne PUBLIC/anon, % Rechte ausdrücklich erhalten', v_entzogen, v_vergeben;
end $w45c$;

commit;
