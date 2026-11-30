// Fahrlehrer-Kompass — Buchungs-API + E-Mail + Web-Push-Benachrichtigungen
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3";

const SUPA_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const DEFAULT_LEHRER_SLUG = "serband";
const BLOCK_MIN_FALLBACK = 90;
const ABSENDER = "Fahrschule Boost <termine@fahr-akademie.info>";
const VAPID_PUBLIC_KEY = "BKa4zTKUr2qcw6WzTuY936faKvjVRMnxrfbp4j0wr081yocJikP5gE5FtldfaggyIbIwPP4VPbYlZRitnr1UZws";

function svc() {
  return createClient(SUPA_URL, SERVICE_KEY);
}

async function getFahrlehrerId(slug: string | null): Promise<string | null> {
  const supa = svc();
  const { data } = await supa.from("profiles").select("id").eq("slug", slug || DEFAULT_LEHRER_SLUG).single();
  return data?.id || null;
}

async function getSnapshot(fahrlehrerId: string): Promise<any> {
  const supa = svc();
  const { data } = await supa.from("snapshots").select("data").eq("user_id", fahrlehrerId).single();
  return data?.data || {};
}

async function getSecret(name: string): Promise<string | null> {
  const supa = svc();
  const { data, error } = await supa.rpc("get_decrypted_secret", { secret_name: name });
  if (error) return null;
  return data || null;
}

// Zeitvergleich ohne frühen Abbruch, damit sich ein Geheimnis nicht über Antwortzeiten erraten lässt.
function secretsMatch(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i];
  return diff === 0;
}

// Eingaben, die in Datenbank und E-Mails landen, nur in genau diesem Format annehmen.
const RE_DATUM = /^\d{4}-\d{2}-\d{2}$/;
const RE_ZEIT = /^([01]\d|2[0-3]):[0-5]\d$/;
function gueltigesDatum(s: unknown): boolean {
  if (typeof s !== "string" || !RE_DATUM.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
function gueltigeZeit(s: unknown): boolean {
  return typeof s === "string" && RE_ZEIT.test(s);
}

async function sendEmail(to: string, subject: string, htmlBody: string): Promise<boolean> {
  try {
    const key = await getSecret("resend_api_key");
    if (!key) { console.warn("Kein Resend-Key hinterlegt, E-Mail nicht gesendet."); return false; }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: ABSENDER, to: [to], subject, html: htmlBody }),
    });
    if (!res.ok) { const errText = await res.text(); console.warn("Resend Fehler:", res.status, errText); }
    return res.ok;
  } catch (e) {
    console.warn("E-Mail-Versand fehlgeschlagen:", String(e));
    return false;
  }
}

async function sendPushToFahrlehrer(fahrlehrerId: string, title: string, body: string) {
  try {
    const supa = svc();
    const { data: subs } = await supa.from("push_subscriptions").select("*").eq("user_id", fahrlehrerId);
    if (!subs || !subs.length) return;
    const privateKey = await getSecret("vapid_private_key");
    if (!privateKey) return;
    webpush.setVapidDetails("mailto:fahrlehrerserband@gmail.com", VAPID_PUBLIC_KEY, privateKey);
    const payload = JSON.stringify({ title, body });
    for (const s of subs) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
      } catch (e) {
        const code = (e as any)?.statusCode;
        if (code === 410 || code === 404) await supa.from("push_subscriptions").delete().eq("id", s.id);
        else console.warn("Push an eine Subscription fehlgeschlagen:", String(e));
      }
    }
  } catch (e) { console.warn("Push-Versand fehlgeschlagen:", String(e)); }
}

function fmtDatum(iso: string): string {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function emailShell(title: string, body: string): string {
  return `<div style="font-family:-apple-system,Arial,sans-serif;max-width:480px;margin:0 auto;padding:20px;background:#f3f1e9;color:#2a2a24;">
    <h2 style="color:#3a7350;margin:0 0 14px;">${title}</h2>
    ${body}
    <p style="font-size:12.5px;color:#8a8a80;margin-top:24px;">Fahrschule Boost · Fahrlehrer-Kompass</p>
  </div>`;
}

function hm2min(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}
function min2hm(min: number): string {
  const h = Math.floor(min / 60), m = min % 60;
  return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
}
function weekdayMon0(iso: string): number {
  const d = new Date(iso + "T00:00:00");
  return (d.getDay() + 6) % 7;
}

function easterSunday(year: number): Date {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4,
    f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    mon = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, mon - 1, day);
}
function dISO(d: Date): string {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
const _holCache: Record<number, Set<string>> = {};
function holidaysForYear(year: number): Set<string> {
  if (_holCache[year]) return _holCache[year];
  const set = new Set<string>();
  set.add(dISO(new Date(year, 0, 1)));
  set.add(dISO(new Date(year, 4, 1)));
  set.add(dISO(new Date(year, 9, 3)));
  set.add(dISO(new Date(year, 11, 25)));
  set.add(dISO(new Date(year, 11, 26)));
  const es = easterSunday(year);
  const rel = (off: number) => { const d = new Date(es); d.setDate(d.getDate() + off); return d; };
  set.add(dISO(rel(-2)));
  set.add(dISO(rel(1)));
  set.add(dISO(rel(39)));
  set.add(dISO(rel(50)));
  set.add(dISO(rel(60)));
  _holCache[year] = set;
  return set;
}
function isHoliday(iso: string): boolean {
  return holidaysForYear(Number(iso.slice(0, 4))).has(iso);
}

function daySlotsPublic(iso: string, workCfg: any): { von: string; bis: string }[] {
  if (isHoliday(iso)) return [];
  const cfg = workCfg || {};
  const wd = weekdayMon0(iso);
  const blk = cfg.blockMin || BLOCK_MIN_FALLBACK;
  const out: { von: string; bis: string }[] = [];
  const addRange = (von: string, bis: string) => {
    let s = hm2min(von), e = hm2min(bis);
    for (let t = s; t + blk <= e + 1; t += blk) out.push({ von: min2hm(t), bis: min2hm(t + blk) });
  };
  if (wd <= 4) {
    if (cfg.vorMittag) addRange(cfg.vorMittag.von, cfg.vorMittag.bis);
    if (cfg.nachMittag) addRange(cfg.nachMittag.von, cfg.nachMittag.bis);
  } else if (wd === 5) {
    if (cfg.samstagAn && cfg.samstag) addRange(cfg.samstag.von, cfg.samstag.bis);
  }
  const pausen = (cfg.pausen || []).filter((p: any) => !p.days || !p.days.length || p.days.includes(wd));
  if (!pausen.length) return out;
  return out.filter((s) => {
    const sv = hm2min(s.von), sb = hm2min(s.bis);
    return !pausen.some((p: any) => {
      const pv = hm2min(p.von), pb = hm2min(p.bis);
      return sv < pb && sb > pv;
    });
  });
}

function occupiedIntervals(iso: string, dbData: any): { von: number; bis: number }[] {
  const out: { von: number; bis: number }[] = [];
  (dbData.lessons || []).forEach((l: any) => {
    if (l.date !== iso) return;
    if (l.status === "abgebrochen" || l.status === "nicht erschienen") return;
    out.push({ von: hm2min(l.von), bis: hm2min(l.bis) });
  });
  (dbData.termine || []).forEach((t: any) => {
    if (t.date !== iso) return;
    const slots = (t.slots || []).filter((s: any) => !!s);
    if (!slots.length) return;
    const von = t.von || "09:00";
    const blockMin = (dbData.workCfg && dbData.workCfg.blockMin) || BLOCK_MIN_FALLBACK;
    const bis = t.bis || min2hm(hm2min(von) + blockMin);
    out.push({ von: hm2min(von), bis: hm2min(bis) });
  });
  const theorieCfg = dbData.workCfg && dbData.workCfg.theorieWoche;
  if (theorieCfg && weekdayMon0(iso) <= 4) {
    out.push({ von: hm2min(theorieCfg.von), bis: hm2min(theorieCfg.bis) });
  }
  return out;
}

// W34: extra = belegte Zeiten des geteilten Autos durch Kollegen (nur beim Buchungslink je Auto, sonst leer).
function freeSlotsForDay(iso: string, dbData: any, extra?: AutoBelegung | null): { von: string; bis: string }[] {
  const slots = daySlotsPublic(iso, dbData.workCfg);
  const occ = occupiedIntervals(iso, dbData).concat((extra && extra[iso]) || []);
  return slots.filter((s) => {
    const sv = hm2min(s.von), sb = hm2min(s.bis);
    return !occ.some((o) => sv < o.bis && sb > o.von);
  });
}

// ===== W34 (🗣 Serband 29.11.2026): Buchungslink je Auto (?auto=<fahrzeug-id>) =====
// Autos werden geteilt (z. B. Q2 Schalter: Patrick + Rami). Die Buchung bleibt beim gewählten Fahrlehrer (freie Zeiten
// aus SEINEM Kalender wie bisher), zusätzlich fallen Zeiten weg, in denen ein Kollege dasselbe Auto fährt:
//   * Termin eines Kollegen (kalender_termine) mit genau diesem Auto → belegt.
//   * Termin eines Kollegen OHNE Auto → belegt, wenn der Kollege diesem Auto zugeordnet ist (fahrlehrer_ids) und dies sein
//     einziges Auto dieses Typs ist („Stamm-Auto“). Viele App-Termine haben kein Auto eingetragen; so wird nichts doppelt vergeben.
//     Nicht gezählt ohne Auto: Blocker, Theorie und Büro-Arten (da fährt niemand).
//   * Online-Buchung eines Kollegen, die noch nicht in seinem Kalender steht (public_bookings, merged_lesson_id leer):
//     gleiche Stamm-Auto-Regel, Typ der Buchung muss zum Auto passen.
// Ohne ?auto bleibt alles wie vorher. Unbekanntes/entferntes Auto oder Fahrlehrer nicht zugeordnet → 404 „Fahrzeug nicht gefunden“.
type AutoBelegung = Record<string, { von: number; bis: number }[]>;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OHNE_AUTO_NICHT = ["block", "theorie", "vortest", "simulator", "beratung", "mpu", "ersthilfe", "urlaub", "krank", "buero"];
class AutoFehler extends Error {}
function autoName(s: unknown): string { return String(s || "").trim().replace(/\s+/g, " ").toLowerCase(); } // wie KR.fahrzeugNorm in App und Büro

async function autoBelegung(autoId: string | null, fahrlehrerId: string, von: string, bis: string): Promise<AutoBelegung | null> {
  if (!autoId) return null;
  if (!RE_UUID.test(autoId)) throw new AutoFehler();
  const supa = svc();
  const { data: auto } = await supa.from("fahrschule_fahrzeuge").select("id, name, typ, aktiv, fahrschule_id, fahrlehrer_ids").eq("id", autoId).maybeSingle();
  const mit: string[] = (auto && Array.isArray(auto.fahrlehrer_ids)) ? auto.fahrlehrer_ids : [];
  if (!auto || auto.aktiv === false || !mit.includes(fahrlehrerId)) throw new AutoFehler();
  // Nur Kollegen derselben Fahrschule zählen (falls in der Zuordnung eine fremde Kennung steht)
  // W37b S5: Leitung bucht nur, wenn sie selbst fährt (gleiche Regel wie fahrzeug_buchung_info, fs_kollegen und Büro-Liste)
  const { data: wer } = await supa.from("profiles").select("rolle, faehrt_selbst, aktiv, fahrschule_id").eq("id", fahrlehrerId).maybeSingle();
  const darfFahren = !!wer && wer.aktiv !== false && wer.fahrschule_id === auto.fahrschule_id && (wer.rolle === "fahrlehrer" || wer.rolle === "super_admin" || (wer.rolle === "fahrschule_admin" && wer.faehrt_selbst === true));
  if (!darfFahren) throw new AutoFehler();
  const andere = mit.filter((x) => x !== fahrlehrerId);
  const { data: profile } = andere.length ? await supa.from("profiles").select("id, fahrschule_id").in("id", andere) : { data: [] };
  const kollegen = andere.filter((k) => (profile || []).some((p: any) => p.id === k && p.fahrschule_id === auto.fahrschule_id));
  const out: AutoBelegung = {};
  const dazu = (d: string, v: unknown, b: unknown) => {
    if (!gueltigesDatum(d) || !gueltigeZeit(v) || !gueltigeZeit(b)) return;
    (out[d] = out[d] || []).push({ von: hm2min(v as string), bis: hm2min(b as string) });
  };
  // Stamm-Auto: Kollegen, für die dieses Auto das einzige aktive Auto dieses Typs ist
  const { data: alleAutos } = await supa.from("fahrschule_fahrzeuge").select("id, typ, aktiv, fahrlehrer_ids").eq("fahrschule_id", auto.fahrschule_id).eq("aktiv", true);
  const stamm = new Set(kollegen.filter((k) => !(alleAutos || []).some((a: any) => a.id !== auto.id && a.typ === auto.typ && Array.isArray(a.fahrlehrer_ids) && a.fahrlehrer_ids.includes(k))));
  const { data: termine, error } = await supa.from("kalender_termine").select("fahrlehrer_id, datum, von, bis, art, fahrzeug, status, admin_entfernt_am")
    .eq("fahrschule_id", auto.fahrschule_id).eq("geloescht", false).gte("datum", von).lte("datum", bis).limit(5000);
  if (error) throw new Error("Belegung nicht geladen");
  for (const t of termine || []) {
    if (t.fahrlehrer_id === fahrlehrerId) continue; // eigene Termine stehen schon in seinem Kalender-Stand; Termine ohne Fahrlehrer zählen mit
    if (t.admin_entfernt_am || ["abgebrochen", "storniert", "abgesagt"].includes(String(t.status || ""))) continue;
    const fz = autoName(t.fahrzeug);
    if (fz ? fz === autoName(auto.name) : (stamm.has(t.fahrlehrer_id) && !OHNE_AUTO_NICHT.includes(String(t.art || "fahrstunde")))) dazu(String(t.datum), t.von, t.bis);
  }
  if (stamm.size) {
    const { data: buchungen } = await supa.from("public_bookings").select("fahrlehrer_id, datum, von, bis, fahrzeug_typ")
      .in("fahrlehrer_id", [...stamm]).eq("status", "bestaetigt").is("merged_lesson_id", null).gte("datum", von).lte("datum", bis);
    for (const b of buchungen || []) if (!auto.typ || !b.fahrzeug_typ || b.fahrzeug_typ === auto.typ) dazu(String(b.datum), b.von, b.bis);
  }
  return out;
}

// Die Funktion läuft in UTC, Termine gelten aber in deutscher Ortszeit (Sommer-/Winterzeit).
const BERLIN_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
function berlinTeile(d: Date = new Date()): { datum: string; zeit: string } {
  const f = BERLIN_FMT.formatToParts(d);
  const g = (t: string) => f.find((x) => x.type === t)?.value ?? "";
  return { datum: `${g("year")}-${g("month")}-${g("day")}`, zeit: `${g("hour")}:${g("minute")}` };
}
function todayISO(): string {
  return berlinTeile().datum;
}
// Zeitpunkt (ms seit 1970) eines Termins "datum zeit" in deutscher Ortszeit.
function berlinZeitpunkt(datum: string, zeit: string): number {
  const [y, m, d] = datum.split("-").map(Number);
  const [h, mi] = (zeit || "00:00").split(":").map(Number);
  const soll = Date.UTC(y, m - 1, d, h, mi);
  let utc = soll;
  for (let i = 0; i < 2; i++) {
    const t = berlinTeile(new Date(utc));
    const [yy, mm, dd] = t.datum.split("-").map(Number);
    const [hh, mn] = t.zeit.split(":").map(Number);
    utc -= Date.UTC(yy, mm - 1, dd, hh, mn) - soll;
  }
  return utc;
}
// Nur Termine, die noch in der Zukunft beginnen.
function kuenftigeSlots(iso: string, slots: { von: string; bis: string }[]): { von: string; bis: string }[] {
  const jetzt = Date.now();
  return slots.filter((s) => berlinZeitpunkt(iso, s.von) > jetzt);
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...corsHeaders() } });
}

function stornoLinkFor(token: string): string {
  return `https://serband1995-hue.github.io/Fahrlehrer-Kompass-/storno.html?token=${encodeURIComponent(token)}`;
}

function esc(s: string): string {
  return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  const url = new URL(req.url);
  const action = url.searchParams.get("action");
  const lehrer = url.searchParams.get("lehrer");
  const autoId = url.searchParams.get("auto"); // W34: Buchungslink je Auto

  try {
    if (action === "availability") {
      const typ = url.searchParams.get("typ");
      const month = url.searchParams.get("month");
      if (!typ || !month || !/^\d{4}-\d{2}$/.test(month)) return json({ error: "typ und month erforderlich" }, 400);
      const fahrlehrerId = await getFahrlehrerId(lehrer);
      if (!fahrlehrerId) return json({ error: "Fahrlehrer nicht gefunden" }, 500);
      const dbData = await getSnapshot(fahrlehrerId);
      const [y, m] = month.split("-").map(Number);
      const dim = new Date(y, m, 0).getDate();
      const extra = await autoBelegung(autoId, fahrlehrerId, `${month}-01`, `${month}-${String(dim).padStart(2, "0")}`);
      const today = todayISO();
      const days: Record<string, boolean> = {};
      for (let d = 1; d <= dim; d++) {
        const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        if (iso < today) continue;
        if (kuenftigeSlots(iso, freeSlotsForDay(iso, dbData, extra)).length) days[iso] = true;
      }
      return json({ days });
    }

    if (action === "slots") {
      const typ = url.searchParams.get("typ");
      const date = url.searchParams.get("date");
      if (!typ || !gueltigesDatum(date)) return json({ error: "typ und date erforderlich" }, 400);
      const fahrlehrerId = await getFahrlehrerId(lehrer);
      if (!fahrlehrerId) return json({ error: "Fahrlehrer nicht gefunden" }, 500);
      const dbData = await getSnapshot(fahrlehrerId);
      const extra = await autoBelegung(autoId, fahrlehrerId, date as string, date as string);
      return json({ slots: kuenftigeSlots(date as string, freeSlotsForDay(date as string, dbData, extra)) });
    }

    if (action === "book" && req.method === "POST") {
      const body = await req.json();
      const { typ, subtyp, date, von, bis, name, telefon, email } = body || {};
      if (!typ || !["schalt", "automatik"].includes(typ)) return json({ error: "Ungültiger Fahrzeugtyp" }, 400);
      if (!["uebung", "sonder"].includes(subtyp)) return json({ error: "Ungültiger Fahrstundentyp" }, 400);
      if (!gueltigesDatum(date) || !gueltigeZeit(von) || !gueltigeZeit(bis)) return json({ error: "Datum/Zeit fehlt" }, 400);
      if (!name || !String(name).trim() || String(name).length > 100) return json({ error: "Name fehlt" }, 400);
      if (telefon && String(telefon).length > 40) return json({ error: "Telefonnummer ist zu lang" }, 400);
      if (email && (String(email).length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email)))) return json({ error: "Bitte eine gültige E-Mail-Adresse eingeben." }, 400);
      if (berlinZeitpunkt(date, von) <= Date.now()) return json({ error: "Dieser Termin liegt in der Vergangenheit. Bitte wähle einen anderen." }, 409);
      const fahrlehrerId = await getFahrlehrerId(lehrer);
      if (!fahrlehrerId) return json({ error: "Fahrlehrer nicht gefunden" }, 500);
      const dbData = await getSnapshot(fahrlehrerId);
      const extra = await autoBelegung(autoId || (typeof body?.auto === "string" ? body.auto : null), fahrlehrerId, date, date);
      const stillFree = freeSlotsForDay(date, dbData, extra).some((s) => s.von === von && s.bis === bis);
      if (!stillFree) return json({ error: "Dieser Termin ist leider nicht mehr frei. Bitte wähle einen anderen." }, 409);
      const supa = svc();
      // Schutz gegen Massenbuchungen: pro Kontakt höchstens 3 offene Termine, pro Fahrlehrer höchstens
      // 15 neue Online-Buchungen je Stunde.
      const heute = todayISO();
      for (const [spalte, wert] of [["schueler_email", email], ["schueler_telefon", telefon]] as [string, unknown][]) {
        if (!wert || !String(wert).trim()) continue;
        const { count: offene } = await supa.from("public_bookings").select("id", { count: "exact", head: true })
          .eq("fahrlehrer_id", fahrlehrerId).eq("status", "bestaetigt").gte("datum", heute).eq(spalte, String(wert).trim());
        if ((offene || 0) >= 3) return json({ error: "Du hast bereits 3 offene Online-Termine. Bitte melde dich für weitere direkt bei deinem Fahrlehrer." }, 429);
      }
      const { count: letzteStunde } = await supa.from("public_bookings").select("id", { count: "exact", head: true })
        .eq("fahrlehrer_id", fahrlehrerId).gte("created_at", new Date(Date.now() - 3600000).toISOString());
      if ((letzteStunde || 0) >= 15) return json({ error: "Gerade sind sehr viele Buchungen eingegangen. Bitte versuche es später noch einmal." }, 429);
      const { data: inserted, error } = await supa
        .from("public_bookings")
        .insert({
          fahrlehrer_id: fahrlehrerId, fahrzeug_typ: typ, subtyp, datum: date, von, bis,
          schueler_name: String(name).trim(), schueler_telefon: telefon ? String(telefon).trim() : null, schueler_email: email ? String(email).trim() : null,
        })
        .select("id, storno_token, created_at")
        .single();
      if (error) {
        if ((error as any).code === "23505") {
          return json({ error: "Dieser Termin wurde gerade eben von jemand anderem gebucht. Bitte wähle einen anderen." }, 409);
        }
        return json({ error: "Konnte Termin nicht speichern." }, 500);
      }
      if (email) {
        const link = esc(stornoLinkFor(inserted.storno_token));
        await sendEmail(email, "Termin bestätigt: " + fmtDatum(date), emailShell("Termin bestätigt ✓", `
          <p>Hey ${esc(String(name).trim().split(" ")[0])},</p>
          <p>deine Fahrstunde ist gebucht:</p>
          <p style="font-size:17px;font-weight:700;">${esc(fmtDatum(date))} · ${esc(von)}–${esc(bis)} Uhr</p>
          <p>Falls du absagen musst: bis <b>24 Std. vorher</b> hier möglich —<br>
          <a href="${link}" style="color:#3a7350;">${link}</a></p>
          <p style="font-size:13px;color:#6a6a5f;background:#eee9db;padding:10px 12px;border-radius:8px;margin-top:10px;">
          Wichtig: Bei einer Absage <b>weniger als 24 Stunden</b> vor dem Termin ist eine Online-Stornierung nicht mehr möglich. Bitte melde dich dann direkt telefonisch bei deinem Fahrlehrer. Die Fahrstunde wird in diesem Fall trotzdem berechnet — das ist eine feste Regel der Fahrschule.</p>
        `));
      }
      await sendPushToFahrlehrer(fahrlehrerId, "🔔 Neue Online-Buchung", `${String(name).trim()} · ${fmtDatum(date)} ${von} Uhr`);
      return json({ ok: true, storno_token: inserted.storno_token, gebucht_am: inserted.created_at });
    }

    if (action === "cancel") {
      // GET zeigt nur an, ob storniert werden kann - storniert wird erst per POST (Knopf auf der Storno-Seite).
      // Sonst würden Link-Vorschauen und E-Mail-Virenscanner, die Links vorab öffnen, Termine stornieren.
      const token = url.searchParams.get("token");
      if (!token || !/^[0-9a-f-]{36}$/i.test(token)) return json({ error: "Ungültiger Link." }, 400);
      const supa = svc();
      const { data: booking } = await supa.from("public_bookings").select("*").eq("storno_token", token).maybeSingle();
      if (!booking) return json({ error: "not_found" }, 404);
      if (booking.status === "storniert") return json({ status: "already_cancelled", datum: booking.datum, von: booking.von });
      const stundenBis = (berlinZeitpunkt(booking.datum, booking.von) - Date.now()) / 3600000;
      if (stundenBis < 24) {
        return json({
          status: "too_late",
          datum: booking.datum,
          von: booking.von,
          message: "Eine Online-Stornierung ist innerhalb von 24 Stunden vor dem Termin nicht mehr möglich. Bitte melde dich direkt telefonisch bei deinem Fahrlehrer. Die Fahrstunde wird in diesem Fall trotzdem berechnet — das ist eine feste Regel der Fahrschule.",
        });
      }
      if (req.method !== "POST") return json({ status: "cancellable", datum: booking.datum, von: booking.von, bis: booking.bis });
      const { error: updErr } = await supa.from("public_bookings").update({ status: "storniert", storniert_at: new Date().toISOString(), cancel_synced: false })
        .eq("id", booking.id).eq("status", "bestaetigt");
      if (updErr) return json({ error: "Konnte nicht stornieren." }, 500);
      await sendPushToFahrlehrer(booking.fahrlehrer_id, "Termin storniert", `${booking.schueler_name} hat storniert · ${fmtDatum(booking.datum)} ${booking.von} Uhr`);
      return json({ status: "cancelled", datum: booking.datum, von: booking.von });
    }

    if (action === "teacher_update" && req.method === "POST") {
      // Nur angemeldete, aktive Nutzer, die diesen Termin verwalten dürfen: der Fahrlehrer selbst,
      // Büro/Fahrschul-Admin derselben Fahrschule oder der Super-Admin.
      const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
      if (!jwt) return json({ error: "Nicht angemeldet" }, 401);
      const supa = svc();
      const { data: userData, error: userErr } = await supa.auth.getUser(jwt);
      if (userErr || !userData?.user) return json({ error: "Nicht angemeldet" }, 401);
      const { data: caller } = await supa.from("profiles").select("id, rolle, fahrschule_id, aktiv, name, email").eq("id", userData.user.id).maybeSingle();
      if (!caller || !caller.aktiv) return json({ error: "Kein aktiver Zugang" }, 403);

      const body = await req.json().catch(() => null);
      const { merged_lesson_id, type, new_date, new_von, new_bis } = body || {};
      if (!merged_lesson_id || typeof merged_lesson_id !== "string" || !["cancelled", "changed"].includes(type)) return json({ error: "Ungültige Anfrage" }, 400);
      if (new_date != null && !gueltigesDatum(new_date)) return json({ error: "Ungültiges Datum" }, 400);
      if (new_von != null && !gueltigeZeit(new_von)) return json({ error: "Ungültige Uhrzeit" }, 400);
      if (new_bis != null && !gueltigeZeit(new_bis)) return json({ error: "Ungültige Uhrzeit" }, 400);

      const { data: booking } = await supa.from("public_bookings").select("*").eq("merged_lesson_id", merged_lesson_id).eq("status", "bestaetigt").maybeSingle();
      if (!booking) return json({ ok: true, info: "Keine passende Online-Buchung gefunden." });

      let darf = caller.rolle === "super_admin" || booking.fahrlehrer_id === caller.id;
      if (!darf && (caller.rolle === "buero" || caller.rolle === "fahrschule_admin") && caller.fahrschule_id) {
        const { data: lehrerProfil } = await supa.from("profiles").select("fahrschule_id").eq("id", booking.fahrlehrer_id).maybeSingle();
        darf = !!lehrerProfil && lehrerProfil.fahrschule_id === caller.fahrschule_id;
      }
      if (!darf) return json({ error: "Keine Berechtigung" }, 403);

      const datum = new_date || booking.datum, von = new_von || booking.von, bis = new_bis || booking.bis;
      if (type === "cancelled") {
        await supa.from("public_bookings").update({ status: "storniert", storniert_at: new Date().toISOString(), cancel_synced: true }).eq("id", booking.id);
        if (booking.schueler_email) {
          await sendEmail(booking.schueler_email, "Dein Termin wurde abgesagt", emailShell("Termin abgesagt", `
            <p>Hey ${esc((booking.schueler_name || "").split(" ")[0])},</p>
            <p>dein Fahrlehrer hat deinen Termin am <b>${esc(fmtDatum(booking.datum))} · ${esc(booking.von)} Uhr</b> leider absagen müssen.</p>
            <p>Bitte meld dich für einen neuen Termin.</p>
          `));
        }
      } else {
        await supa.from("public_bookings").update({ datum, von, bis }).eq("id", booking.id);
        if (booking.schueler_email) {
          await sendEmail(booking.schueler_email, "Dein Termin wurde verschoben", emailShell("Termin geändert", `
            <p>Hey ${esc((booking.schueler_name || "").split(" ")[0])},</p>
            <p>dein Fahrlehrer hat deinen Termin verschoben:</p>
            <p style="font-size:17px;font-weight:700;">${esc(fmtDatum(datum))} · ${esc(von)}–${esc(bis)} Uhr</p>
          `));
        }
      }
      // Ändert jemand anderes als der Fahrlehrer selbst (Büro, Admin), wird der Fahrlehrer per Push informiert.
      // Wer das war, steht im Profil des Aufrufers - nicht in der Anfrage.
      if (booking.fahrlehrer_id && caller.id !== booking.fahrlehrer_id) {
        const wer = caller.name || caller.email || "Das Büro";
        const titel = type === "cancelled" ? "Termin vom Büro storniert" : "Termin vom Büro verschoben";
        await sendPushToFahrlehrer(booking.fahrlehrer_id, titel, `${wer} hat den Online-Termin von ${booking.schueler_name} geändert · ${fmtDatum(datum)} ${von} Uhr`);
      }
      return json({ ok: true });
    }

    if (action === "send_reminders") {
      // Nur der eigene Cron-Job (Kopfzeile x-cron-secret aus dem Vault) darf Erinnerungen auslösen.
      const erwartet = await getSecret("booking_cron_secret");
      if (!erwartet || erwartet.length < 32 || !secretsMatch(req.headers.get("x-cron-secret") ?? "", erwartet)) {
        return json({ error: "Nicht berechtigt" }, 401);
      }
      const supa = svc();
      const now = Date.now();
      const { data: candidates } = await supa.from("public_bookings").select("*")
        .eq("status", "bestaetigt").eq("reminder_sent", false).not("schueler_email", "is", null);
      let sent = 0;
      for (const b of candidates || []) {
        const stundenBis = (berlinZeitpunkt(b.datum, b.von) - now) / 3600000;
        if (stundenBis > 0 && stundenBis <= 24) {
          const ok = await sendEmail(b.schueler_email, "Erinnerung: Fahrstunde morgen", emailShell("Erinnerung 🚗", `
            <p>Hey ${esc((b.schueler_name || "").split(" ")[0])},</p>
            <p>kleine Erinnerung an deine Fahrstunde:</p>
            <p style="font-size:17px;font-weight:700;">${esc(fmtDatum(b.datum))} · ${esc(b.von)}–${esc(b.bis)} Uhr</p>
          `));
          if (ok) { await supa.from("public_bookings").update({ reminder_sent: true }).eq("id", b.id); sent++; }
        }
      }
      return json({ ok: true, sent });
    }

    return json({ error: "Unbekannte Aktion" }, 400);
  } catch (e) {
    if (e instanceof AutoFehler) return json({ error: "Fahrzeug nicht gefunden" }, 404);
    console.error("public-booking Fehler:", String(e));
    return json({ error: "Da ist etwas schiefgelaufen. Bitte versuche es noch einmal." }, 500);
  }
});
