import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

/*
  kompass-schueler-export
  -----------------------
  Lese-Schnittstelle: die Fahr-Akademie holt hier naechtlich die aktive Schuelerliste ab.
  Kompass sendet von sich aus nichts und braucht keinerlei Schreibzugriff auf die Akademie.

  verify_jwt ist bewusst AUS: der Aufruf kommt von Maschine zu Maschine (naechtlicher Job),
  es gibt keinen eingeloggten Nutzer und damit auch kein JWT. Die Absicherung laeuft
  stattdessen ueber das geteilte Geheimnis in der Kopfzeile x-bridge-secret.

  Datensparsamkeit (DSGVO Art. 5 Abs. 1 lit. c): es werden ausschliesslich die Felder unten
  herausgegeben. Das wird nicht nur hier im Code gefiltert, sondern liegt bereits als
  Datenbank-Sicht v_akademie_schueler_export fest, die gar nichts anderes enthaelt.

  --- Ergaenzung 27.08.2026 (Akademie-Seite) ---
  Das Geheimnis wird in ZWEI Stufen gesucht:
    1. Dashboard-Variable kompass_bridge_secret  (unveraendert erste Wahl)
    2. Vault-Eintrag gleichen Namens             (Rueckfallweg)
  Grund: Dashboard-Variablen lassen sich nur von Hand setzen. Der Vault-Weg erlaubt
  die Einrichtung per SQL und erspart den manuellen Schritt.

  --- Aenderung 27.08.2026 (Kompass-Seite) ---
  Stufe 2 ruft jetzt get_bridge_secret() OHNE Parameter auf, nicht mehr
  get_decrypted_secret(name). Die alte Variante konnte per Namen JEDES Vault-Geheimnis
  herausgeben - auch resend_api_key und vapid_private_key. Die neue kann ausschliesslich
  das Bruecken-Geheimnis liefern. Sicherheitslogik sonst unveraendert: fehlt das Geheimnis
  auf BEIDEN Wegen oder ist es kuerzer als 16 Zeichen, wird konsequent nichts herausgegeben.

  --- W31, 28.11.2026 (Lernschleife, schnittstelle-kompass-v2.md §2 und §7 Punkt 4) ---
  Ab hier im Repo (vorher nur deployt, Version 5, unveraendert uebernommen). Neu ist genau ein Feld:
  kompass_schueler_id (= schueler.id, keine Personendaten, nur die feste Kennung). Damit bindet die Akademie
  ihre Schueler beim Abgleich an die Kennung (Geschwister mit Elternnummer). Die Sicht liefert die Spalte ab
  Migration 20261206_w31_01_export_kennung.sql. Reihenfolge beim Ausliefern: ERST die Migration, DANN diese Funktion.
*/

// Zeitvergleich ohne fruehen Abbruch, damit sich das Geheimnis nicht ueber
// Antwortzeiten Zeichen fuer Zeichen erraten laesst.
function secretsMatch(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i];
  return diff === 0;
}

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  // Kein Zwischenspeichern: die Liste aendert sich taeglich.
  "Cache-Control": "no-store",
};

// Bewusst KEINE CORS-Kopfzeilen: das hier ist ein Server-zu-Server-Aufruf.
// Ein offenes Access-Control-Allow-Origin wuerde beliebigen Webseiten erlauben,
// im Namen eines Besuchers gegen diesen Endpunkt zu schiessen.

async function geheimnisErmitteln(
  supabaseFactory: () => ReturnType<typeof createClient> | null,
): Promise<string | null> {
  // Stufe 1: Dashboard-Variable
  const ausEnv = Deno.env.get("kompass_bridge_secret");
  if (ausEnv && ausEnv.length >= 16) return ausEnv;

  // Stufe 2: Vault - ueber die eng gefasste, parameterlose Funktion.
  try {
    const client = supabaseFactory();
    if (!client) return null;
    const { data, error } = await client.rpc("get_bridge_secret");
    if (error) {
      console.error("Vault-Zugriff fehlgeschlagen:", error.message);
      return null;
    }
    if (typeof data === "string" && data.length >= 16) return data;
    return null;
  } catch (e) {
    console.error("Vault-Zugriff fehlgeschlagen:", e instanceof Error ? e.message : String(e));
    return null;
  }
}

Deno.serve(async (req: Request) => {
  // 1) Nur POST
  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ fehler: "Nur POST erlaubt" }),
      { status: 405, headers: { ...JSON_HEADERS, "Allow": "POST" } },
    );
  }

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const machClient = () => {
    if (!url || !key) return null;
    return createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  };

  // 2) Geheimnis pruefen
  const erwartet = await geheimnisErmitteln(machClient);
  if (!erwartet || erwartet.length < 16) {
    // Fehlt das Geheimnis auf Serverseite, wird NICHTS herausgegeben.
    // Bewusst kein Hinweis darauf, dass die Einrichtung unvollstaendig ist.
    console.error("kompass_bridge_secret fehlt oder ist zu kurz - Anfrage abgewiesen");
    return new Response(
      JSON.stringify({ fehler: "Nicht berechtigt" }),
      { status: 401, headers: JSON_HEADERS },
    );
  }

  const geliefert = req.headers.get("x-bridge-secret") ?? "";
  if (!secretsMatch(geliefert, erwartet)) {
    // Keine Daten, kein Hinweis auf den Grund.
    return new Response(
      JSON.stringify({ fehler: "Nicht berechtigt" }),
      { status: 401, headers: JSON_HEADERS },
    );
  }

  // 3) Daten holen
  if (!url || !key) {
    console.error("SUPABASE_URL oder SUPABASE_SERVICE_ROLE_KEY fehlt");
    return new Response(
      JSON.stringify({ fehler: "Serverfehler" }),
      { status: 500, headers: JSON_HEADERS },
    );
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    // Seitenweise lesen, damit die Antwort auch bei wachsender Schuelerzahl
    // sicher unter 20 Sekunden bleibt. Harte Obergrenze als Notbremse.
    const SEITE = 1000;
    const MAX = 20000;
    const START = Date.now();
    const ZEITGRENZE_MS = 15000; // Puffer zu den 20s der Gegenseite

    const schueler: Array<{
      name: string;
      telefon: string | null;
      email: string | null;
      klasse: string | null;
      kompass_schueler_id: string | null;
    }> = [];

    for (let von = 0; von < MAX; von += SEITE) {
      if (Date.now() - START > ZEITGRENZE_MS) {
        console.error("Zeitgrenze erreicht, Abbruch nach " + schueler.length + " Eintraegen");
        return new Response(
          JSON.stringify({ fehler: "Zeitueberschreitung" }),
          { status: 503, headers: JSON_HEADERS },
        );
      }

      // W31: zusaetzlich nach der Kennung sortiert, damit die Seiten bei gleichen Namen (z. B. Geschwister) stabil bleiben.
      const { data, error } = await supabase
        .from("v_akademie_schueler_export")
        .select("name, telefon, email, klasse, kompass_schueler_id")
        .order("name", { ascending: true })
        .order("kompass_schueler_id", { ascending: true })
        .range(von, von + SEITE - 1);

      if (error) {
        // Fehlerdetails nur ins Protokoll, nicht in die Antwort.
        console.error("Datenbankfehler:", error.message);
        return new Response(
          JSON.stringify({ fehler: "Serverfehler" }),
          { status: 500, headers: JSON_HEADERS },
        );
      }

      if (!data || data.length === 0) break;

      for (const z of data) {
        // Letzte Absicherung: exakt diese fuenf Felder, nichts sonst.
        schueler.push({
          name: z.name,
          telefon: z.telefon ?? null,
          email: z.email ?? null,
          klasse: z.klasse ?? null,
          kompass_schueler_id: z.kompass_schueler_id ?? null,
        });
      }

      if (data.length < SEITE) break;
    }

    // Bewusst keine Namen o.ae. ins Protokoll - nur die Anzahl.
    console.log("Export ausgeliefert: " + schueler.length + " aktive Schueler");

    return new Response(
      JSON.stringify({ schueler }),
      { status: 200, headers: JSON_HEADERS },
    );
  } catch (e) {
    console.error("Unerwarteter Fehler:", e instanceof Error ? e.message : String(e));
    return new Response(
      JSON.stringify({ fehler: "Serverfehler" }),
      { status: 500, headers: JSON_HEADERS },
    );
  }
});
