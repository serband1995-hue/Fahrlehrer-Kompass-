import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3";
import { berlinTeile, parseICS } from "./ics.ts";
import { abgleichLauf, GEDAECHTNIS_TAGE, type DbPort } from "./abgleich.ts";

/*
  leadconnector-ics-sync
  -----------------------
  Holt den privaten iCal-Feed des mit LeadConnector verknuepften Google-Kalenders ("Fahrschule Boost")
  und gleicht public_bookings damit ab. Die Kompass-App uebernimmt public_bookings mit pullPublicBookings():
  neue bestaetigte Zeilen werden zu Terminen, stornierte (schon uebernommene) Zeilen loeschen ihren Termin.

  Zwei Arten von Eintraegen:
    - Buchungen: von LeadConnector geschrieben, erkennbar am Buchungslink in der Beschreibung
      (/widget/booking/<Kalender-ID>); Zuordnung ueber lc_zuordnung.
    - Sperrzeiten: alles andere im Kalender (Urlaub, Theorie, Privat ...), je Kalendertag ein Eintrag.

  Die eigentliche Logik steht in abgleich.ts (Reihenfolge: Absagen, dann Neu/Aendern/Verschieben,
  dann Kontrolle gegen kalender_termine). Jeder Lauf schreibt eine Zeile in lc_abgleich_log.

  Aufgerufen per Cron (cron.job 'leadconnector-ics-sync'), abgesichert durch x-cron-secret.
  Mit ?preview=1 wird NICHTS geschrieben (Trockenlauf), nur Zahlen: was ein echter Lauf jetzt tun wuerde.

  Erinnerungs-Mails verschickt LeadConnector selbst - daher reminder_sent = true. Dieser Lauf verschickt
  keine Mails; er schickt nur eine Sammel-Push an den Fahrlehrer.
*/

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
const VAPID_PUBLIC_KEY = "BKa4zTKUr2qcw6WzTuY936faKvjVRMnxrfbp4j0wr081yocJikP5gE5FtldfaggyIbIwPP4VPbYlZRitnr1UZws";
const GOOGLE = "%@google.com%";

function secretsMatch(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let d = 0;
  for (let i = 0; i < ea.length; i++) d |= ea[i] ^ eb[i];
  return d === 0;
}

function fmtDatumKurz(iso: string): string {
  const d = new Date(iso + "T12:00:00Z");
  return d.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });
}

Deno.serve(async (req: Request) => {
  const preview = new URL(req.url).searchParams.get("preview") === "1";

  const supaUrl = Deno.env.get("SUPABASE_URL");
  const supaKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supaUrl || !supaKey) {
    return new Response(JSON.stringify({ fehler: "Serverfehler" }), { status: 500, headers: JSON_HEADERS });
  }
  const supa = createClient(supaUrl, supaKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const secret = async (name: string): Promise<string | null> => {
    const env = Deno.env.get(name);
    if (env) return env;
    const { data } = await supa.rpc("get_decrypted_secret", { secret_name: name });
    return typeof data === "string" ? data : null;
  };

  const cronErwartet = await secret("ics_sync_cron_secret");
  if (!cronErwartet || !secretsMatch(req.headers.get("x-cron-secret") ?? "", cronErwartet)) {
    return new Response(JSON.stringify({ fehler: "Nicht berechtigt" }), { status: 401, headers: JSON_HEADERS });
  }

  const icsUrl = Deno.env.get("LEADCONNECTOR_ICS_URL");
  if (!icsUrl) {
    return new Response(JSON.stringify({ fehler: "LEADCONNECTOR_ICS_URL fehlt" }), { status: 500, headers: JSON_HEADERS });
  }

  let icsText: string;
  try {
    const r = await fetch(icsUrl);
    if (!r.ok) throw new Error(`iCal-Abruf fehlgeschlagen: ${r.status}`);
    icsText = await r.text();
  } catch (e) {
    return new Response(JSON.stringify({ fehler: e instanceof Error ? e.message : String(e) }), { status: 502, headers: JSON_HEADERS });
  }
  // Auch das Ende muss da sein: ein abgeschnittener Feed wuerde sonst echte Termine stornieren.
  if (!icsText.includes("BEGIN:VCALENDAR") || !/END:VCALENDAR\s*$/.test(icsText)) {
    return new Response(JSON.stringify({ fehler: "Antwort ist kein vollstaendiger Kalender" }), { status: 502, headers: JSON_HEADERS });
  }

  const alle = parseICS(icsText);
  const jetzt = new Date();
  const heute = berlinTeile(jetzt).datum;

  const { data: zuordnungen } = await supa.from("lc_zuordnung").select("*").eq("aktiv", true);

  const msg = (e: any) => (e ? String(e.message || e) : null);
  // Lesen fuer die Kontrolle: Fehler werfen (abgleichLauf laesst die Kontrolle dann aus, statt falsch zu melden).
  const lies = (r: { data: any[] | null; error: any }) => { if (r.error) throw new Error(msg(r.error) || "Lesefehler"); return r.data || []; };
  const db: DbPort = {
    zuordnungen: async () => zuordnungen || [],
    pbNachKeys: async (keys) => (await supa.from("public_bookings")
      .select("id, lc_termin_id, datum, von, bis, status, merged, schueler_name, schueler_telefon, schueler_email, subtyp, fahrzeug_typ, fahrzeug, art, block_typ")
      .in("lc_termin_id", keys)).data || [],
    pbLaufende: async (ab, bis) => (await supa.from("public_bookings")
      .select("id, lc_termin_id, fahrlehrer_id, schueler_name, datum, von, art")
      .eq("status", "bestaetigt").like("lc_termin_id", GOOGLE).gte("datum", ab).lte("datum", bis)).data || [],
    pbStornieren: async (ids, jetztIso) => msg((await supa.from("public_bookings")
      .update({ status: "storniert", storniert_at: jetztIso, cancel_synced: false }).in("id", ids)).error),
    pbAendern: async (id, patch) => msg((await supa.from("public_bookings").update(patch).eq("id", id)).error),
    pbAnlegen: async (saetze) => msg((await supa.from("public_bookings").insert(saetze)).error),
    pbKontrolle: async (ab, bis) => lies(await supa.from("public_bookings")
      .select("id, lc_termin_id, status, merged, merged_lesson_id, cancel_synced, storniert_at, datum, von, bis, art, created_at")
      .like("lc_termin_id", GOOGLE).not("lc_termin_id", "like", "%#ersetzt-%").gte("datum", ab).lte("datum", bis)),
    ktNachIds: async (ids) => lies(await supa.from("kalender_termine")
      .select("id, datum, von, bis, art, status, geloescht, admin_entfernt_am, payload").in("id", ids)),
    // null = nicht pruefbar (z. B. Log-Tabelle fehlt) -> dann wird nicht geheilt, nur gemeldet.
    // Nur Zeilen MIT Heilung, seitenweise (Supabase liefert sonst hoechstens 1000 Zeilen).
    schonGeheilt: async () => {
      const ab = new Date(jetzt.getTime() - GEDAECHTNIS_TAGE * 86400000).toISOString();
      const ids: string[] = [];
      for (let von = 0; von < 50000; von += 1000) {
        const r = await supa.from("lc_abgleich_log").select("id, geheilt:details->geheilt")
          .gte("lauf_am", ab).neq("details->>geheilt", "[]").order("id").range(von, von + 999);
        if (r.error) return null;
        for (const z of r.data || []) if (Array.isArray((z as any).geheilt)) ids.push(...(z as any).geheilt);
        if ((r.data || []).length < 1000) break;
      }
      return ids;
    },
    pbHeilen: async (ids) => msg((await supa.from("public_bookings").update({ cancel_synced: false })
      .in("id", ids).eq("status", "storniert")).error),
    logSchreiben: async (zeile) => {
      await supa.from("lc_abgleich_log").insert(zeile);
      // Nur eine Woche aufheben (288 Laeufe am Tag).
      // Zeilen ohne Heilung nach 7 Tagen weg; Zeilen mit Heilung bleiben als Gedaechtnis (GEDAECHTNIS_TAGE).
      await supa.from("lc_abgleich_log").delete().lt("lauf_am", new Date(jetzt.getTime() - 7 * 86400000).toISOString()).eq("details->>geheilt", "[]");
      await supa.from("lc_abgleich_log").delete().lt("lauf_am", new Date(jetzt.getTime() - GEDAECHTNIS_TAGE * 86400000).toISOString());
    },
  };

  // ?preview=1: Trockenlauf - liest alles, schreibt nichts, zeigt nur Zahlen (keine Namen):
  // wie viele Absagen, Neuanlagen, Verschiebungen und Heilungen ein echter Lauf jetzt machen wuerde.
  if (preview) {
    const { ergebnis } = await abgleichLauf(db, alle, jetzt, heute, true);
    return new Response(JSON.stringify({ vorschau: true, ...ergebnis }, null, 2), { status: 200, headers: JSON_HEADERS });
  }

  const { ergebnis, meldungen } = await abgleichLauf(db, alle, jetzt, heute);
  const fehler = ergebnis.fehler;

  // Push an den Fahrlehrer - ein Sammel-Hinweis pro Lauf, damit das Handy nicht dauernd klingelt.
  let pushs = 0;
  const proFl = new Map<string, { neu: any[]; verschoben: any[]; storniert: any[] }>();
  const fuer = (fl: string) => { if (!proFl.has(fl)) proFl.set(fl, { neu: [], verschoben: [], storniert: [] }); return proFl.get(fl)!; };
  for (const b of meldungen.neu) fuer(b.fahrlehrer_id).neu.push(b);
  for (const b of meldungen.verschoben) fuer(b.fahrlehrer_id).verschoben.push(b);
  for (const b of meldungen.storniert) fuer(b.fahrlehrer_id).storniert.push(b);
  if (proFl.size) {
    const privateKey = await secret("vapid_private_key");
    if (privateKey) {
      webpush.setVapidDetails("mailto:fahrlehrerserband@gmail.com", VAPID_PUBLIC_KEY, privateKey);
      for (const [fl, m] of proFl) {
        const texte: string[] = [];
        const zeile = (b: any) => `${b.schueler_name} · ${fmtDatumKurz(b.datum)} ${b.von}`;
        if (m.neu.length === 1) texte.push(`Neu: ${zeile(m.neu[0])}`);
        else if (m.neu.length > 1) texte.push(`${m.neu.length} neue Buchungen`);
        if (m.verschoben.length === 1) texte.push(`Verschoben: ${zeile(m.verschoben[0])}`);
        else if (m.verschoben.length > 1) texte.push(`${m.verschoben.length} Termine verschoben`);
        if (m.storniert.length === 1) texte.push(`Abgesagt: ${zeile(m.storniert[0])}`);
        else if (m.storniert.length > 1) texte.push(`${m.storniert.length} Termine abgesagt`);
        if (!texte.length) continue;
        const titel = m.neu.length ? "🔔 Neue Buchung" : m.verschoben.length ? "🔁 Termin verschoben" : "❌ Termin abgesagt";
        const { data: subs } = await supa.from("push_subscriptions").select("*").eq("user_id", fl);
        for (const s of subs || []) {
          try {
            await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: titel, body: texte.join(" · ") }));
            pushs++;
          } catch (e) {
            const code = (e as any)?.statusCode;
            if (code === 410 || code === 404) await supa.from("push_subscriptions").delete().eq("id", s.id);
            else fehler.push(`Push: ${String(e)}`);
          }
        }
      }
    }
  }

  return new Response(JSON.stringify({ ...ergebnis, pushs, fehler }), { status: 200, headers: JSON_HEADERS });
});
