// Fahrlehrer-Kompass: sichere Zwischenstation für die Abfrage des Lernstands in der Fahr-Akademie (nur lesend, ohne Push).
//
// K1 (11.11.2026), Funde KD2, KA2, BR2: aktives Profil mit Fahrschule nötig.
// W31 (28.11.2026): mit kompass_schueler_id schickt die Brücke Kennung, Name und Telefon aus der Kompass-Datenbank und das
// Kürzel aus profiles.slug; die Antwort (fortschritt, auftraege, auftraege_moeglich, auftraege_fehler) kommt unverändert zurück.
// Der Schüler muss zur Fahrschule des Aufrufers gehören. Nur {telefon} ergibt wie bisher die alte Antwort.
// Regeln und Tests: ../_shared/akademie-bruecke.ts, scripts/lernschleife-bruecke-test.mjs.
import { bearbeiteFortschritt } from "../_shared/akademie-bruecke.ts";
import { corsHeaders, echteDeps, json, token } from "../_shared/akademie-deps.ts";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  try {
    const body = await req.json().catch(() => null);
    const r = await bearbeiteFortschritt(token(req), body, echteDeps());
    return json(r.body, r.status);
  } catch (e) {
    console.error("trigger-akademie-fortschritt:", e instanceof Error ? e.message : String(e));
    return json({ ok: false, error: "serverfehler" }, 500);
  }
});
