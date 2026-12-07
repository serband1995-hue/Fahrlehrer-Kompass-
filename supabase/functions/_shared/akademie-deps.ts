// Fahrlehrer-Kompass: echte Zugriffe (Datenbank, Vault, Netz) für die Akademie-Brücke (W31). Nur lesend.
// Die Regeln selbst stehen in akademie-bruecke.ts und werden dort mit Mocks getestet.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { akademieRufer, berlinHeute, nummerKern, nummernGleich, type Deps } from "./akademie-bruecke.ts";

export const AKADEMIE_BASIS = "https://fxgljvhpikjcejhghgbp.supabase.co";

export function echteDeps(): Deps {
  const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let geheimCache: string | null = null;
  const geheimnis = async () => {
    if (geheimCache) return geheimCache;
    const { data, error } = await supa.rpc("get_decrypted_secret", { secret_name: "akademie_bridge_secret" });
    geheimCache = error ? null : (data || null);
    return geheimCache;
  };
  return {
    nutzerId: async (token) => {
      const { data, error } = await supa.auth.getUser(token);
      return error || !data?.user ? null : data.user.id;
    },
    profil: async (id) => {
      const { data, error } = await supa.from("profiles")
        .select("id, name, slug, email, aktiv, rolle, fahrschule_id, faehrt_selbst").eq("id", id).maybeSingle();
      return { data: data as any, error: !!error };
    },
    schueler: async (id) => {
      const { data, error } = await supa.from("schueler")
        .select("id, name, telefon, fahrschule_id, fahrlehrer_id, status").eq("id", id).maybeSingle();
      return { data: data as any, error: !!error };
    },
    // W45: alter Weg nur mit Telefon – Schüler der eigenen Fahrschule mit dieser Nummer (Vergleich ohne Leerzeichen/Striche)
    schuelerMitTelefon: async (fahrschuleId, telefon) => {
      const kern = nummerKern(telefon);
      if (kern.length < 4) return { data: [], error: false };
      const { data, error } = await supa.from("schueler")
        .select("id, name, telefon, fahrschule_id, fahrlehrer_id, status").eq("fahrschule_id", fahrschuleId).not("telefon", "is", null).limit(5000);
      return { data: error ? null : ((data || []) as any[]).filter((s) => nummernGleich(s.telefon, telefon)), error: !!error };
    },
    akademie: akademieRufer(AKADEMIE_BASIS, geheimnis),
    heute: () => berlinHeute(),
  };
}

export function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}
export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...corsHeaders() } });
}
export function token(req: Request): string {
  return (req.headers.get("Authorization") || "").replace("Bearer ", "");
}
