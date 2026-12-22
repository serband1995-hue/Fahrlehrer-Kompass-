// Fahrlehrer-Kompass – Kalender-Abo (Runde 3, Team 4). Öffentliche Schnittstelle OHNE Login:
// Kalender-Programme können sich nicht anmelden, der geheime Schlüssel in der Adresse ist der Zugang.
// Deploy mit --no-verify-jwt:  supabase functions deploy kalender-abo --no-verify-jwt
// Aufruf: GET …/functions/v1/kalender-abo/kalender.ics?t=<64 Hex-Zeichen>
// Die Datenbank kennt nur den SHA-256 des Schlüssels (Tabelle kalender_abos). Liest nur mit der Service-Rolle,
// schreibt nur den Zeitpunkt des letzten Abrufs. Kein Logging.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { behandle, type Deps } from "./logik.ts";

const SUPA_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

function deps(): Deps {
  const supa = createClient(SUPA_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const eins = async (q: any) => { const { data, error } = await q; if (error) throw new Error("db"); return data; };
  // Supabase liefert höchstens 1000 Zeilen je Abfrage
  const alle = async (bau: () => any) => {
    const out: any[] = [];
    for (let ab = 0; ; ab += 1000) {
      const d = await eins(bau().order("id").range(ab, ab + 999));
      out.push(...d);
      if (d.length < 1000) return out;
    }
  };
  const eigene = (tabelle: string, spalten: string, fl: string, fs: string, von: string, bis: string) =>
    supa.from(tabelle).select(spalten).eq("fahrlehrer_id", fl).eq("fahrschule_id", fs).eq("geloescht", false).gte("datum", von).lte("datum", bis);
  return {
    jetzt: () => new Date(),
    findeAbo: (hash) => eins(supa.from("kalender_abos").select("fahrlehrer_id, fahrschule_id, namen").eq("token_hash", hash).maybeSingle()),
    ladeProfil: (id) => eins(supa.from("profiles").select("id, fahrschule_id, rolle, aktiv, faehrt_selbst").eq("id", id).maybeSingle()),
    fahrschuleAktiv: async (id) => { const d = await eins(supa.from("fahrschulen").select("aktiv").eq("id", id).maybeSingle()); return !!d && d.aktiv !== false; },
    ladeTermine: (fl, fs, von, bis) => alle(() => eigene("kalender_termine", "id, datum, von, bis, art, status, schueler_id, interessent_name, aktualisiert_am, payload", fl, fs, von, bis)),
    ladePruefungen: (fl, fs, von, bis) => alle(() => eigene("kalender_pruefungen", "id, datum, schueler_id, aktualisiert_am, payload", fl, fs, von, bis).is("result", null)),
    ladeSchuelerNamen: async (ids, fs) => {
      const namen: Record<string, string> = {};
      for (let i = 0; i < ids.length; i += 100) {
        const d = await eins(supa.from("schueler").select("id, name").eq("fahrschule_id", fs).in("id", ids.slice(i, i + 100)));
        for (const s of d) namen[s.id] = s.name;
      }
      return namen;
    },
    merkeAbruf: async (fl) => {
      const vorEinerStunde = new Date(Date.now() - 3600_000).toISOString();
      await eins(supa.from("kalender_abos").update({ zuletzt_abgerufen_am: new Date().toISOString() }).eq("fahrlehrer_id", fl)
        .or(`zuletzt_abgerufen_am.is.null,zuletzt_abgerufen_am.lt.${vorEinerStunde}`));
    },
  };
}

Deno.serve(async (req) => {
  const a = await behandle(req.method, req.url, deps());
  return new Response(req.method === "HEAD" ? null : a.body, { status: a.status, headers: a.headers });
});
