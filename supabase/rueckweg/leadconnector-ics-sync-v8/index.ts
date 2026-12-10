// RÜCKWEG: Live-Fassung v8 von leadconnector-ics-sync (Stand vor W47, 10.12.2026), unverändert gesichert.
// Zurück: diesen Ordner (index.ts + ics.ts) als leadconnector-ics-sync deployen.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3";
import { berlinTeile, parseDT, parseICS, plusTage, sperrzeiten } from "./ics.ts";

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
const VORLAUF_TAGE = 150;          // wie weit in die Zukunft Eintraege uebernommen werden
const MAX_STORNOS_PRO_LAUF = 10;   // (verschiedene Eintraege) - mehr auf einmal ist eher ein Feed-Fehler
const VAPID_PUBLIC_KEY = "BKa4zTKUr2qcw6WzTuY936faKvjVRMnxrfbp4j0wr081yocJikP5gE5FtldfaggyIbIwPP4VPbYlZRitnr1UZws";
const BUCHUNGSLINK = /\/widget\/(?:booking|cancel-booking)\/([A-Za-z0-9]+)/;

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

type Soll = { key: string; basis: string; sperre: boolean; satz: Record<string, unknown> };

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
  if (!icsText.includes("BEGIN:VCALENDAR")) {
    return new Response(JSON.stringify({ fehler: "Antwort ist kein Kalender" }), { status: 502, headers: JSON_HEADERS });
  }

  const alle = parseICS(icsText);
  const heute = berlinTeile(new Date()).datum;
  const bisDatum = plusTage(heute, VORLAUF_TAGE);
  const fehler: string[] = [];

  const { data: zuordnungen } = await supa.from("lc_zuordnung").select("*").eq("aktiv", true);
  const zuMap = new Map((zuordnungen || []).map((z: any) => [z.kalender_id, z]));
  const fahrlehrerIds = [...new Set((zuordnungen || []).map((z: any) => z.fahrlehrer_id))];
  const sperrFahrlehrer = fahrlehrerIds.length === 1 ? fahrlehrerIds[0] : null;

  const soll: Soll[] = [];
  const imFeed = new Set<string>();
  let uebersprungen = 0;

  for (const ev of alle) {
    const kalM = ev.description.match(BUCHUNGSLINK);
    if (!kalM || !ev.uid) continue;
    if (ev.status !== "CANCELLED") imFeed.add(ev.uid);
    const start = parseDT(ev.dtstart);
    if (!start || start.zeit === null || start.datum < heute || start.datum > bisDatum || ev.status === "CANCELLED") continue;
    const zu: any = zuMap.get(kalM[1]);
    if (!zu) { uebersprungen++; continue; }
    const ende = ev.dtend ? parseDT(ev.dtend) : null;
    let bis = ende?.zeit ?? "";
    if (!bis) {
      const [h, m] = start.zeit.split(":").map(Number);
      const ges = h * 60 + m + 90;
      bis = `${String(Math.floor(ges / 60) % 24).padStart(2, "0")}:${String(ges % 60).padStart(2, "0")}`;
    }
    const tel = ev.description.match(/Phone:-\s*([^\n]+)/);
    const mail = ev.description.match(/Email:-\s*([^\n]+)/);
    soll.push({
      key: ev.uid, basis: ev.uid, sperre: false,
      satz: {
        fahrlehrer_id: zu.fahrlehrer_id,
        fahrzeug_typ: zu.fahrzeug_typ,
        fahrzeug: zu.fahrzeug ?? null,
        subtyp: /\bPP\b/.test(ev.summary) ? "sonder" : (zu.subtyp ?? "uebung"),
        art: null,
        block_typ: null,
        datum: start.datum,
        von: start.zeit,
        bis,
        schueler_name: ev.summary.replace(/\s*\bPP\b\s*$/, "").trim() || "Online-Buchung (LeadConnector)",
        schueler_telefon: tel ? tel[1].trim() : null,
        schueler_email: mail ? mail[1].trim() : null,
        status: "bestaetigt",
        lc_termin_id: ev.uid,
        reminder_sent: true,
      },
    });
  }

  const sperrEvents = alle.filter((ev) => !BUCHUNGSLINK.test(ev.description));
  const sperren = sperrzeiten(sperrEvents, heute, bisDatum, fehler);
  if (sperren.length && !sperrFahrlehrer) {
    fehler.push("Sperrzeiten nicht zuordenbar: lc_zuordnung enthaelt nicht genau einen Fahrlehrer");
  } else {
    for (const s of sperren) {
      imFeed.add(s.key);
      soll.push({
        key: s.key, basis: s.basis, sperre: true,
        satz: {
          fahrlehrer_id: sperrFahrlehrer,
          fahrzeug_typ: null,
          fahrzeug: null,
          subtyp: "uebung",
          art: s.art,
          block_typ: s.block_typ,
          datum: s.datum,
          von: s.von,
          bis: s.bis,
          schueler_name: s.titel.slice(0, 100),
          schueler_telefon: null,
          schueler_email: null,
          status: "bestaetigt",
          lc_termin_id: s.key,
          reminder_sent: true,
        },
      });
    }
  }

  if (preview) {
    return new Response(JSON.stringify({
      buchungen: soll.filter((s) => !s.sperre).length, sperrzeiten: soll.filter((s) => s.sperre).length, uebersprungen, fehler,
      eintraege: soll.map((s) => ({ sperre: s.sperre, ...s.satz })),
    }, null, 2), { status: 200, headers: JSON_HEADERS });
  }

  let angelegt = 0, aktualisiert = 0, verschoben = 0, storniert = 0;
  const meldungen = new Map<string, { neu: any[]; verschoben: any[]; storniert: any[] }>();
  const meldung = (fl: string) => {
    if (!meldungen.has(fl)) meldungen.set(fl, { neu: [], verschoben: [], storniert: [] });
    return meldungen.get(fl)!;
  };

  const vorhandenMap = new Map<string, any>();
  for (let i = 0; i < soll.length; i += 200) {
    const { data } = await supa.from("public_bookings")
      .select("id, lc_termin_id, datum, von, bis, status, merged, schueler_name, schueler_telefon, schueler_email, subtyp, fahrzeug_typ, fahrzeug, art, block_typ")
      .in("lc_termin_id", soll.slice(i, i + 200).map((s) => s.key));
    for (const r of data || []) vorhandenMap.set(r.lc_termin_id, r);
  }

  const neue: Soll[] = [];
  const ersetzt = new Set<string>();
  for (const s of soll) {
    const alt = vorhandenMap.get(s.key);
    if (!alt) { neue.push(s); continue; }
    const zeitGeaendert = alt.datum !== s.satz.datum || alt.von !== s.satz.von || alt.bis !== s.satz.bis;
    if (alt.status === "storniert" || (alt.merged && zeitGeaendert)) {
      const { error } = await supa.from("public_bookings").update({
        lc_termin_id: `${s.key}#ersetzt-${Date.now()}`,
        status: "storniert",
        storniert_at: alt.status === "storniert" ? undefined : new Date().toISOString(),
      }).eq("id", alt.id);
      if (error) { fehler.push(error.message); continue; }
      neue.push(s);
      if (alt.status !== "storniert") ersetzt.add(s.key);
      continue;
    }
    const aenderung: Record<string, unknown> = {};
    for (const k of ["datum", "von", "bis", "schueler_name", "schueler_telefon", "schueler_email", "subtyp", "fahrzeug_typ", "fahrzeug", "art", "block_typ"]) {
      if ((alt[k] ?? null) !== (s.satz[k] ?? null)) aenderung[k] = s.satz[k];
    }
    if (Object.keys(aenderung).length) {
      const { error } = await supa.from("public_bookings").update(aenderung).eq("id", alt.id);
      if (error) fehler.push(error.message); else aktualisiert++;
    }
  }

  const BLOCK = 40;
  for (let i = 0; i < neue.length; i += BLOCK) {
    let teil = neue.slice(i, i + BLOCK);
    const { error } = await supa.from("public_bookings").insert(teil.map((s) => s.satz));
    if (error) {
      const ok: Soll[] = [];
      for (const s of teil) {
        const { error: e1 } = await supa.from("public_bookings").insert(s.satz);
        if (e1) fehler.push(`${s.satz.schueler_name} ${s.satz.datum} ${s.satz.von}: ${e1.message}`); else ok.push(s);
      }
      teil = ok;
    }
    for (const s of teil) {
      const war = ersetzt.has(s.key);
      if (war) verschoben++; else angelegt++;
      if (!s.sperre) meldung(s.satz.fahrlehrer_id as string)[war ? "verschoben" : "neu"].push(s.satz);
    }
  }

  const { data: laufende } = await supa.from("public_bookings")
    .select("id, lc_termin_id, fahrlehrer_id, schueler_name, datum, von, art")
    .eq("status", "bestaetigt").like("lc_termin_id", "%@google.com%")
    .gte("datum", heute).lte("datum", bisDatum);
  const zuStornieren = (laufende || []).filter((b: any) => !imFeed.has(b.lc_termin_id));
  const betroffen = new Set(zuStornieren.map((b: any) => String(b.lc_termin_id).split("|")[0]));
  if (zuStornieren.length && (imFeed.size === 0 || betroffen.size > MAX_STORNOS_PRO_LAUF)) {
    fehler.push(`${betroffen.size} Eintraege auf einmal verschwunden - Feed wirkt unvollstaendig, nichts storniert`);
  } else if (zuStornieren.length) {
    const { error } = await supa.from("public_bookings")
      .update({ status: "storniert", storniert_at: new Date().toISOString() }).in("id", zuStornieren.map((b: any) => b.id));
    if (error) fehler.push(error.message);
    else {
      storniert = zuStornieren.length;
      for (const b of zuStornieren) if (!b.art) meldung(b.fahrlehrer_id).storniert.push(b);
    }
  }

  let pushs = 0;
  if ([...meldungen.values()].some((m) => m.neu.length || m.verschoben.length || m.storniert.length)) {
    const privateKey = await secret("vapid_private_key");
    if (privateKey) {
      webpush.setVapidDetails("mailto:fahrlehrerserband@gmail.com", VAPID_PUBLIC_KEY, privateKey);
      for (const [fl, m] of meldungen) {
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

  return new Response(JSON.stringify({ angelegt, aktualisiert, verschoben, storniert, uebersprungen, pushs, fehler }), { status: 200, headers: JSON_HEADERS });
});
