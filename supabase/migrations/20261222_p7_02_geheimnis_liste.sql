-- P7 (22.12.2026): dokumente_cron_secret auf die feste Namensliste setzen, sonst weist dokumente-aufraeumen den eigenen Zeitplan ab (401).
-- LIVE eingespielt am 22.12.2026. Alles andere unverändert; Rechte bleiben (nur Service-Rolle). Rückweg: den einen Namen wieder herausnehmen.
CREATE OR REPLACE FUNCTION public.get_decrypted_secret(secret_name text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v text;
begin
  if secret_name not in (
    'kompass_bridge_secret',
    'akademie_bridge_secret',
    'resend_api_key',
    'vapid_private_key',
    'lc_webhook_secret',
    'booking_cron_secret',
    'ics_sync_cron_secret',
    'dokumente_cron_secret'
  ) then
    raise warning 'get_decrypted_secret: unbekannter Name angefragt';
    return null;
  end if;
  select decrypted_secret into v from vault.decrypted_secrets where name = secret_name limit 1;
  return v;
end;
$function$;
