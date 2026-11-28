// Fahrlehrer-Kompass (W31, 28.11.2026): Liste der Live-Videos der Fahr-Akademie für die Auswahl beim Auftrag
// (Spezifikation schnittstelle-kompass-v2.md §4a). Nur für angemeldete, aktive Kompass-Nutzer mit Fahrschule
// (verify_jwt: true). Weitergegeben werden nur id, titel, reihenfolge, tag_ids und die Themen (keine Links, keine Schülerdaten).
import { bearbeiteVideos } from "../_shared/akademie-bruecke.ts";
import { corsHeaders, echteDeps, json, token } from "../_shared/akademie-deps.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  try {
    const r = await bearbeiteVideos(token(req), echteDeps());
    return json(r.body, r.status);
  } catch (e) {
    console.error("trigger-akademie-videos:", e instanceof Error ? e.message : String(e));
    return json({ ok: false, error: "serverfehler" }, 500);
  }
});
