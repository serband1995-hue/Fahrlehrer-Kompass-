// Fahrlehrer-Kompass: sichere Zwischenstation zur Fahr-Akademie (Video-Tipp und, seit W31, Aufträge der Lernschleife).
// Läuft nur für angemeldete Kompass-Nutzer (verify_jwt: true) und hält das gemeinsame Geheimnis auf dem Server.
//
// K1 (11.11.2026), Funde KD2, KA2, BR2: aktives Profil mit Fahrschule nötig; kein freier Text "nachricht";
// tag_id und stufe nur als kurze Kennungen.
// W31 (28.11.2026): neuer Aufbau "Auftrag" (erkannt an idempotenz_schluessel, Spezifikation schnittstelle-kompass-v2.md §3).
// Name, Telefon und Kennung kommen aus der Kompass-Datenbank, das Kürzel aus profiles.slug. Aufträge nur für Schüler,
// für die der Aufrufer zuständig ist. Der alte Tipp {telefon, tag_id, stufe} läuft wie vorher.
// Regeln und Tests: ../_shared/akademie-bruecke.ts, scripts/lernschleife-bruecke-test.mjs.
import { bearbeitePush } from "../_shared/akademie-bruecke.ts";
import { corsHeaders, echteDeps, json, token } from "../_shared/akademie-deps.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  try {
    const body = await req.json().catch(() => null);
    const r = await bearbeitePush(token(req), body, echteDeps());
    return json(r.body, r.status);
  } catch (e) {
    console.error("trigger-akademie-push:", e instanceof Error ? e.message : String(e));
    return json({ ok: false, error: "serverfehler" }, 500);
  }
});
