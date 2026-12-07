-- Rückweg zu supabase/migrations/20261211_w45_03_rechte.sql
-- Teil A: Fahrlehrer-Regel wie W21 (jeder Schüler der Fahrschule), RESTRICTIVE-Regel weg.
-- Teil B: PUBLIC/anon bekommen EXECUTE genau dort zurück, wo sie es vorher hatten (sicherung.w45_fn_rechte); die hier
--         ausdrücklich vergebenen Rechte werden wieder entzogen (sie galten vorher über PUBLIC und gelten danach wieder so).
-- Achtung: Danach dürfen Aufrufe ohne Anmeldung wieder alle security-definer-Funktionen starten (Stand vor W45).
begin;

drop policy if exists "W45 Pruefungstermine nur Schueler der Fahrschule" on public.pruefungstermine;
drop policy if exists "Pruefungstermine Fahrlehrer anlegen" on public.pruefungstermine;
create policy "Pruefungstermine Fahrlehrer anlegen" on public.pruefungstermine as permissive for insert to authenticated
  with check (fahrlehrer_id = auth.uid() and fahrschule_id = my_fahrschule_id()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.rolle = 'fahrlehrer' and p.aktiv)
    and exists (select 1 from public.schueler s where s.id::text = schueler_id::text and s.fahrschule_id = my_fahrschule_id()));

do $w45cr$
declare r record; v_n int := 0;
begin
  if to_regclass('sicherung.w45_fn_rechte') is null then
    raise exception 'W45_03_RUECKWEG_ABBRUCH: sicherung.w45_fn_rechte fehlt – ohne Sicherung kein genauer Rückweg.';
  end if;
  for r in select funktion, rolle from sicherung.w45_fn_rechte where art = 'entzogen' and to_regprocedure(funktion) is not null loop
    execute format('grant execute on function %s to %s', r.funktion, case when r.rolle = 'PUBLIC' then 'public' else quote_ident(r.rolle) end);
    v_n := v_n + 1;
  end loop;
  for r in select funktion, rolle from sicherung.w45_fn_rechte where art = 'vergeben' and to_regprocedure(funktion) is not null
             and exists (select 1 from pg_roles where rolname = rolle) loop
    execute format('revoke execute on function %s from %I', r.funktion, r.rolle);
  end loop;
  drop table sicherung.w45_fn_rechte;
  raise notice 'W45_03 Rückweg: % Rechte zurückgegeben', v_n;
end $w45cr$;

commit;
