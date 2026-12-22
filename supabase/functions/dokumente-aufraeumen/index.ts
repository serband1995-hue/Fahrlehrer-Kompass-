// P7 (22.12.2026): löscht die Dateien zu endgültig gelöschten Schüler-Dokumenten.
// Einspielen OHNE JWT-Prüfung (--no-verify-jwt / verify_jwt=false): der Zeitplan schickt nur x-cron-secret, sonst lehnt Supabase jeden Aufruf ab.
// Aufruf nur vom Zeitplan (stündlich, wenn etwas auf der Merkliste steht) mit Kopfzeile x-cron-secret aus dem Vault.
// Die Merkliste public.sd_datei_muell füllt ein Auslöser beim Löschen der Zeile in schueler_dokumente (von Hand oder nach 7 Tagen).
// Direktes SQL auf storage.objects ist gesperrt, darum der Weg über die Storage-Schnittstelle. Keine Dateinamen in Antworten oder Protokollen.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { aufraeumen } from "./aufraeumen.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function gleich(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  let x = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) x |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return x === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Nur POST" }, 405);
  const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  try {
    const { data: erwartet } = await supa.rpc("get_decrypted_secret", { secret_name: "dokumente_cron_secret" });
    if (!erwartet || String(erwartet).length < 32 || !gleich(req.headers.get("x-cron-secret") ?? "", String(erwartet))) return json({ error: "Nicht berechtigt" }, 401);
    const erg = await aufraeumen(supa);
    return json({ ok: !erg.fehler, ...erg }, erg.fehler ? 500 : 200);
  } catch (_e) {
    console.error("dokumente-aufraeumen: unerwarteter Fehler");
    return json({ error: "Fehler" }, 500);
  }
});
