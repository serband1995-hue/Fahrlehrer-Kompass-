-- Rückweg für W31 (Export-Kennung). Zuerst Edge Function kompass-schueler-export auf Version 5 zurücksetzen
-- (sie liest die Spalte kompass_schueler_id), dann dies. Eine Spalte entfernt nur drop + create.
begin;
drop view if exists public.v_akademie_schueler_export;
create view public.v_akademie_schueler_export
with (security_invoker = on) as
select name, telefon, email, klasse
  from public.v_akademie_export_schueler
 where in_ausbildung;
revoke all on public.v_akademie_schueler_export from public, anon, authenticated;
grant select on public.v_akademie_schueler_export to service_role;
commit;
