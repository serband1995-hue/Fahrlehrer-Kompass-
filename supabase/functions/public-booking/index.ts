// Fahrlehrer-Kompass — Buchungs-API + E-Mail + Web-Push-Benachrichtigungen
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3";
import { absageErlaubt, absageFrist, absageZuSpaetText, buchungsGrund, filtereSlots, geltendeAbsage, grundText, leseRegeln, regelnFuerSeite, SCHLUESSEL as REGEL_SCHLUESSEL, stundenText, type Regeln, STANDARD as REGEL_STANDARD } from "./regeln.ts";
import { ablaufMs, angebotsGrund, angebotsMail, BEDARF_TAGE, belegtAusBuchungen, belegtAusTerminen, ergebnisText, leseEinstellung, MAX_EMPFAENGER, SCHLUESSEL as NB_SCHLUESSEL, vorname, waehleKandidaten, wartetTheorie, zaehleFahrstunden, type Kandidat, type Treffer, type Zeitraum } from "./nachbesetzung.ts";

const SUPA_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const DEFAULT_LEHRER_SLUG = "serband";
const BLOCK_MIN_FALLBACK = 90;
const ABSENDER = "Fahrschule Boost <termine@fahr-akademie.info>";
const VAPID_PUBLIC_KEY = "BKa4zTKUr2qcw6WzTuY936faKvjVRMnxrfbp4j0wr081yocJikP5gE5FtldfaggyIbIwPP4VPbYlZRitnr1UZws";

function svc() {
  return createClient(SUPA_URL, SERVICE_KEY);
}

// W45 (Fehlersuche 06.12.2026): Wer über den Buchungslink buchbar ist, gilt jetzt für ALLE Wege (mit und ohne ?auto=) gleich
// wie in autoBelegung / fahrzeug_buchung_info: Zugang aktiv, Fahrschule (falls vorhanden) aktiv, Rolle Fahrlehrer oder Super-Admin,
// Leitung (fahrschule_admin) nur mit faehrt_selbst, nicht „ohne App“ (ohne App gibt es keinen Kalender-Stand → alles wirkte frei).
// Doppelte Link-Namen (slug) führen nicht mehr zu einem Fehler 500: passt genau ein buchbarer Zugang, gilt er; sonst eine klare Meldung.
class LehrerFehler extends Error { status: number; constructor(status: number, msg: string) { super(msg); this.status = status; } }
function darfOnlineGebuchtWerden(p: any): boolean {
  return !!p && p.aktiv !== false && p.ohne_app !== true
    && (p.rolle === "fahrlehrer" || p.rolle === "super_admin" || (p.rolle === "fahrschule_admin" && p.faehrt_selbst === true));
}
async function getFahrlehrerId(slug: string | null): Promise<string> {
  const supa = svc();
  const s = String(slug || DEFAULT_LEHRER_SLUG).trim();
  if (!s || s.length > 80) throw new LehrerFehler(404, "Fahrlehrer nicht gefunden");
  const { data, error } = await supa.from("profiles").select("id, rolle, aktiv, faehrt_selbst, ohne_app, fahrschule_id").eq("slug", s).limit(5);
  if (error) throw new Error("Profil nicht geladen");
  const passend = (data || []).filter(darfOnlineGebuchtWerden);
  if (!passend.length) throw new LehrerFehler(404, "Fahrlehrer nicht gefunden");
  if (passend.length > 1) throw new LehrerFehler(409, "Dieser Buchungslink ist nicht eindeutig. Bitte frag deinen Fahrlehrer nach seinem Link.");
  const p = passend[0];
  if (p.fahrschule_id) {
    const { data: fs, error: fsErr } = await supa.from("fahrschulen").select("aktiv").eq("id", p.fahrschule_id).maybeSingle();
    if (fsErr) throw new Error("Fahrschule nicht geladen");
    if (fs && fs.aktiv === false) throw new LehrerFehler(404, "Fahrlehrer nicht gefunden");
  }
  return p.id;
}

// Terminregeln der Fahrschule dieses Fahrlehrers (Büro: Einstellungen, „Online-Buchung“). Wirft nie: bei jedem Fehler
// (Tabelle fehlt, Datenbank nicht erreichbar, Wert kaputt) gilt wie bisher der Standard (Absage bis 24 Std., keine Einschränkung).
async function ladeRegeln(fahrlehrerId: string | null): Promise<Regeln> {
  try {
    if (!fahrlehrerId) return REGEL_STANDARD;
    const supa = svc();
    const { data: p } = await supa.from("profiles").select("fahrschule_id").eq("id", fahrlehrerId).maybeSingle();
    if (!p || !p.fahrschule_id) return REGEL_STANDARD;
    const { data, error } = await supa.from("fahrschule_einstellungen").select("wert").eq("fahrschule_id", p.fahrschule_id).eq("schluessel", REGEL_SCHLUESSEL).maybeSingle();
    if (error || !data) return REGEL_STANDARD;
    return leseRegeln(data.wert);
  } catch (_e) { return REGEL_STANDARD; }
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
// W45: Fahrzeugtyp nur schalt/automatik; Monat 01–12 und nur in einem sinnvollen Fenster (Vormonat bis 24 Monate voraus),
// sonst ließen sich mit „month=9999-13“ o. Ä. teure oder unsinnige Abfragen auslösen.
function gueltigerTyp(t: unknown): boolean { return t === "schalt" || t === "automatik"; }
function monatsIndex(iso: string): number { return Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1; }
function gueltigerMonat(s: unknown): boolean {
  if (typeof s !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) return false;
  const jetzt = monatsIndex(todayISO()), mi = monatsIndex(s + "-01");
  return mi >= jetzt - 1 && mi <= jetzt + 24;
}
function imBuchungsfenster(iso: string): boolean { return gueltigerMonat(iso.slice(0, 7)); }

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

// W45: Fuhrpark-Status (W44). „verkauft“ = Auto ist weg → nicht mehr buchbar (wie entfernt). „ausgefallen“ (Mangel, Werkstatt
// ohne Termin) bleibt buchbar: das ist meist vorübergehend, ein Link soll dadurch nicht „Fahrzeug nicht gefunden“ zeigen; der
// Fahrlehrer sieht den Ausfall im Bereich „Autos“. Für die Stamm-Auto-Regel zählt ein verkauftes oder ausgefallenes ANDERES Auto
// nicht mehr als „eigenes Auto dieses Typs“ (dann fährt der Kollege wahrscheinlich das geteilte → lieber belegt als doppelt vergeben).
// Fehlt die Spalte status noch (alte Datenbank), gilt alles wie vorher.
const AUTO_WEG = ["verkauft"];
const AUTO_NICHT_STAMM = ["verkauft", "ausgefallen"];
function autoBuchbar(a: any): boolean { return !!a && a.aktiv !== false && !AUTO_WEG.includes(String(a.status || "")); }
// Fahrzeugtyp der Anfrage muss zum Auto passen (Auto ohne Typ: alles erlaubt)
// (Fehlersucher Daten W45) Alte Schreibweisen wie im Büro/buchen.html: „schalter“ = „schalt“, Groß/Klein und Leerzeichen egal.
// Nur Schalt/Automatik werden verglichen; andere Typen (Lkw, Anhänger …) sperren den Link nicht.
function typKurz(t: unknown): string { const s = String(t || "").trim().toLowerCase(); return s === "schalter" ? "schalt" : s; }
function typPasst(auto: any, typ: unknown): boolean {
  const a = typKurz(auto.typ);
  return !a || !typ || !["schalt", "automatik"].includes(a) || a === typKurz(typ);
}

async function autoBelegung(autoId: string | null, fahrlehrerId: string, von: string, bis: string, typ?: unknown): Promise<AutoBelegung | null> {
  if (!autoId) return null;
  if (!RE_UUID.test(autoId)) throw new AutoFehler();
  const supa = svc();
  const { data: auto } = await supa.from("fahrschule_fahrzeuge").select("*").eq("id", autoId).maybeSingle();
  const mit: string[] = (auto && Array.isArray(auto.fahrlehrer_ids)) ? auto.fahrlehrer_ids : [];
  if (!autoBuchbar(auto) || !mit.includes(fahrlehrerId) || !typPasst(auto, typ)) throw new AutoFehler();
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
  const { data: alleAutos } = await supa.from("fahrschule_fahrzeuge").select("*").eq("fahrschule_id", auto.fahrschule_id).eq("aktiv", true);
  const andereAutos = (alleAutos || []).filter((a: any) => a.id !== auto.id && !AUTO_NICHT_STAMM.includes(String(a.status || "")));
  const stamm = new Set(kollegen.filter((k) => !andereAutos.some((a: any) => a.typ === auto.typ && Array.isArray(a.fahrlehrer_ids) && a.fahrlehrer_ids.includes(k))));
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

// Bestätigte Online-Buchungen DIESES Fahrlehrers belegen die Zeit, auch wenn die App sie noch nicht in den Kalender übernommen hat
// (Überlappung zählt, nicht nur gleiche Anfangszeit). Kommt zu den Zeiten aus extra dazu. Lesefehler → nichts als frei zeigen.
// Urlaub, den das Büro oder die Leitung einträgt (fahrschule_urlaub, ganze Tage von–bis). Ohne Fahrlehrer-ID (andere Person) sperrt er niemanden.
// Gilt nur in der Fahrschule, in der der Fahrlehrer gerade ist. Nicht lesbar = Fehler, damit nie ein Urlaubstag als frei gilt.
async function bueroUrlaub(fahrlehrerId: string, von: string, bis: string): Promise<{ von: string; bis: string }[]> {
  const { data, error } = await svc().from("fahrschule_urlaub").select("von, bis, fahrschule_id").eq("fahrlehrer_id", fahrlehrerId).lte("von", bis).gte("bis", von);
  if (error) throw new Error("Urlaub nicht lesbar");
  if (!data || !data.length) return [];
  const { data: prof, error: pe } = await svc().from("profiles").select("fahrschule_id").eq("id", fahrlehrerId).maybeSingle();
  if (pe) throw new Error("Fahrschule nicht lesbar");
  return data.filter((u: any) => prof?.fahrschule_id && u.fahrschule_id === prof.fahrschule_id)
    .map((u: any) => ({ von: String(u.von).slice(0, 10), bis: String(u.bis).slice(0, 10) }));
}
const tagPlus = (tag: string, n: number) => new Date(Date.parse(tag + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const GANZER_TAG = { von: 0, bis: 24 * 60 };
async function mitBuchungen(fahrlehrerId: string, von: string, bis: string, extra: AutoBelegung | null): Promise<AutoBelegung> {
  const { data, error } = await svc().from("public_bookings").select("datum, von, bis").eq("fahrlehrer_id", fahrlehrerId).eq("status", "bestaetigt").gte("datum", von).lte("datum", bis);
  if (error) throw new Error("Buchungen nicht lesbar");
  const out: AutoBelegung = {};
  for (const [tag, liste] of Object.entries(extra || {})) out[tag] = liste.slice();
  for (const b of data || []) {
    const tag = String(b.datum).slice(0, 10), v = String(b.von || "").slice(0, 5).padStart(5, "0"), e = String(b.bis || "").slice(0, 5).padStart(5, "0"); // „9:00“ ist in der Tabelle erlaubt
    if (gueltigeZeit(v) && gueltigeZeit(e)) (out[tag] = out[tag] || []).push({ von: hm2min(v), bis: hm2min(e) });
  }
  for (const u of await bueroUrlaub(fahrlehrerId, von, bis)) {
    const ende = u.bis < bis ? u.bis : bis;
    for (let tag = u.von > von ? u.von : von; tag <= ende; tag = tagPlus(tag, 1)) (out[tag] = out[tag] || []).push({ ...GANZER_TAG });
  }
  return out;
}
const ZEIT_WEG = "Dieser Termin ist leider nicht mehr frei. Bitte wähle einen anderen.";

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

// Absage-Mail an den Schüler (vom Fahrlehrer/Büro abgesagt). true = Resend hat angenommen.
function sendeAbsageMail(b: any): Promise<boolean> {
  return sendEmail(b.schueler_email, "Dein Termin wurde abgesagt", emailShell("Termin abgesagt", `
            <p>Hey ${esc((b.schueler_name || "").split(" ")[0])},</p>
            <p>dein Fahrlehrer hat deinen Termin am <b>${esc(fmtDatum(b.datum))} · ${esc(b.von)} Uhr</b> leider absagen müssen.</p>
            <p>Bitte meld dich für einen neuen Termin.</p>
          `));
}

// W45: Welche der zusammengeführten Stunden (merged_lesson_id) sind im Kalender abgesagt oder gelöscht?
// Zeile in kalender_termine: gelöscht, von der Leitung entfernt oder Status abgebrochen/storniert/abgesagt → abgesagt.
// Keine Zeile (Fahrlehrer ohne Fahrschule): im Kalender-Stand der App (snapshots) nachsehen; fehlt die Stunde dort → abgesagt.
// Lesefehler → nichts als abgesagt werten (lieber eine Erinnerung zu viel als eine Fahrstunde ohne Erinnerung).
async function abgesagteStunden(supa: any, buchungen: any[]): Promise<Set<string>> {
  const weg = new Set<string>();
  const ids = [...new Set(buchungen.map((b) => b.merged_lesson_id).filter(Boolean).map(String))];
  if (!ids.length) return weg;
  const { data: zeilen, error } = await supa.from("kalender_termine").select("id, geloescht, status, admin_entfernt_am").in("id", ids);
  if (error) return weg;
  const gefunden = new Set<string>();
  for (const z of zeilen || []) {
    gefunden.add(String(z.id));
    if (z.geloescht === true || z.admin_entfernt_am || ["abgebrochen", "storniert", "abgesagt"].includes(String(z.status || ""))) weg.add(String(z.id));
  }
  const ohneZeile = buchungen.filter((b) => b.merged_lesson_id && !gefunden.has(String(b.merged_lesson_id)));
  const lehrer = [...new Set(ohneZeile.map((b) => b.fahrlehrer_id))];
  for (const fl of lehrer) {
    const { data: snap, error: sErr } = await supa.from("snapshots").select("data").eq("user_id", fl).maybeSingle();
    const lessons = !sErr && snap && snap.data && Array.isArray(snap.data.lessons) ? snap.data.lessons : null;
    if (!lessons) continue;
    for (const b of ohneZeile.filter((x) => x.fahrlehrer_id === fl)) {
      const l = lessons.find((x: any) => x && String(x.id) === String(b.merged_lesson_id));
      if (!l || l.status === "abgebrochen") weg.add(String(b.merged_lesson_id));
    }
  }
  return weg;
}

// W45: Kontakt vergleichbar machen (für die Grenze „3 offene Termine“ über alle Fahrlehrer)
function normEmail(e: unknown): string | null { const s = String(e || "").trim().toLowerCase(); return s ? s.slice(0, 200) : null; }
function normTelefon(t: unknown): string | null {
  let d = String(t || "").replace(/[^\d+]/g, "");
  if (d.startsWith("+49")) d = "0" + d.slice(3); else if (d.startsWith("0049")) d = "0" + d.slice(4);
  d = d.replace(/\D/g, "");
  return d.length >= 5 ? d.slice(0, 20) : null;
}
// W45: IP nur als Schlüssel-Hash (HMAC-SHA-256 mit dem Service-Schlüssel als Geheimnis, gekürzt), nie im Klartext gespeichert.
async function ipSchluessel(req: Request): Promise<string | null> {
  // cf-connecting-ip / x-real-ip setzt der vorgeschaltete Dienst; x-forwarded-for kann der Absender vorne selbst befüllen → dort nur als Notlösung
  const ip = (req.headers.get("cf-connecting-ip") || "").trim() || (req.headers.get("x-real-ip") || "").trim()
    || (req.headers.get("x-forwarded-for") || "").split(",").map((x) => x.trim()).filter(Boolean).pop() || "";
  if (!ip || !SERVICE_KEY) return null;
  try {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SERVICE_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("kompass-buchung-ip:" + ip)));
    return Array.from(sig.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch (_e) { return null; }
}
// Fehler „Spalte gibt es nicht“ (PostgREST PGRST204 / Postgres 42703): Datenbank ist älter als die Edge Function
function spalteFehlt(e: any): boolean { return !!e && (e.code === "PGRST204" || e.code === "42703"); }

// ===== R2/T3 (21.12.2026): Nachbesetzung bei Absage =====
// Ein frei gewordener Termin wird per Knopf (Büro) oder – nur wenn die Fahrschule die Automatik eingeschaltet hat – nach einer Absage
// passenden Schülern angeboten. Wer zuerst bestätigt, bekommt ihn: das entscheidet die Datenbank (nachbesetzung_annehmen sperrt das Angebot).
// Alte Aktionen (availability, slots, book, cancel, teacher_update, send_reminders) bleiben unverändert; fehlt die Migration, melden nur offer_* einen Fehler.
const ANGEBOT_BASIS = "https://serband1995-hue.github.io/Fahrlehrer-Kompass-/angebot.html";
function angebotsLink(token: string): string { return `${ANGEBOT_BASIS}?token=${encodeURIComponent(token)}`; }

// Ist die Absagefrist beim Buchen schon vorbei (kurzfristiger Termin)? Dann sagen Mail und Seite das, statt einen Link zu versprechen.
function absageVorbei(regeln: Regeln, datum: string, von: string): boolean { return !absageErlaubt(absageFrist(regeln, datum, von, berlinZeitpunkt), Date.now()); }
// Bestätigungs-Mail der Buchung (dieselbe wie beim normalen Buchen; Link zum Stornieren, Absagefrist aus den Terminregeln)
async function sendeBuchungsMail(email: string, name: string, date: string, von: string, bis: string, stornoToken: string, regeln: Regeln): Promise<boolean> {
  const link = esc(stornoLinkFor(stornoToken));
  const frist = absageFrist(regeln, date, von, berlinZeitpunkt);
  const fristTag = frist.tag ? `${esc(fmtDatum(frist.tag))}, ${esc(frist.uhr)} Uhr` : "";
  // Kurzfristig gebucht: die Absagefrist ist schon vorbei. Dann nichts versprechen, was der Link ablehnt.
  const vorbei = absageVorbei(regeln, date, von);
  const bisWann = fristTag ? `bis <b>${fristTag}</b>` : regeln.absage_std > 0 ? `bis <b>${esc(stundenText(regeln.absage_std))} vorher</b>` : "bis <b>zum Beginn des Termins</b>";
  const abWann = fristTag ? `Nach <b>${fristTag}</b>` : regeln.absage_std > 0 ? `Bei einer Absage <b>weniger als ${esc(stundenText(regeln.absage_std))}</b> vor dem Termin` : "Nach dem Beginn des Termins";
  return await sendEmail(email, "Termin bestätigt: " + fmtDatum(date), emailShell("Termin bestätigt ✓", `
          <p>Hey ${esc(String(name).trim().split(" ")[0])},</p>
          <p>deine Fahrstunde ist gebucht:</p>
          <p style="font-size:17px;font-weight:700;">${esc(fmtDatum(date))} · ${esc(von)}–${esc(bis)} Uhr</p>
          ${vorbei ? "" : `<p>Falls du absagen musst: ${bisWann} hier möglich —<br>
          <a href="${link}" style="color:#3a7350;">${link}</a></p>`}
          <p style="font-size:13px;color:#6a6a5f;background:#eee9db;padding:10px 12px;border-radius:8px;margin-top:10px;">
          Wichtig: ${vorbei ? "Weil der Termin so bald ist," : abWann} ist eine Online-Stornierung nicht mehr möglich. Bitte melde dich ${vorbei ? "bei einer Absage" : "dann"} direkt telefonisch bei deinem Fahrlehrer. Die Fahrstunde wird in diesem Fall trotzdem berechnet — das ist eine feste Regel der Fahrschule.</p>
        `));
}

// Buchung eintragen. stufen = Zeilen von neu nach alt: Fehlt der Datenbank eine Spalte (Migration noch nicht eingespielt), zählt die nächste.
async function buchungEintragen(supa: any, stufen: Record<string, unknown>[]): Promise<{ data: any; error: any }> {
  let r: { data: any; error: any } = { data: null, error: null };
  for (const zeile of stufen) {
    r = await supa.from("public_bookings").insert(zeile).select("id, storno_token, created_at").single();
    if (!spalteFehlt(r.error)) break;
  }
  return r;
}

async function ladeFahrschulEinstellung(fahrschuleId: string | null, schluessel: string): Promise<unknown> {
  try {
    if (!fahrschuleId) return null;
    const { data, error } = await svc().from("fahrschule_einstellungen").select("wert").eq("fahrschule_id", fahrschuleId).eq("schluessel", schluessel).maybeSingle();
    return error || !data ? null : data.wert;
  } catch (_e) { return null; }
}
async function ladeProfil(id: string): Promise<any | null> {
  const { data } = await svc().from("profiles").select("id, name, slug, rolle, fahrschule_id, aktiv, ohne_app, faehrt_selbst").eq("id", id).maybeSingle();
  return data || null;
}

// Zeiten, die an diesem Tag schon belegt sind: Kalender der Fahrschule (kalender_termine, sonst der Stand der App) plus Online-Buchungen.
async function belegtAm(lehrer: any, datum: string, ausser: string | null = null): Promise<Zeitraum[]> {
  const supa = svc();
  let belegt: Zeitraum[];
  if (lehrer.fahrschule_id) {
    const { data, error } = await supa.from("kalender_termine").select("id, von, bis, status, geloescht, admin_entfernt_am").eq("fahrlehrer_id", lehrer.id).eq("datum", datum).eq("geloescht", false);
    if (error) throw new Error("Kalender nicht lesbar");
    // der gerade abgesagte Termin (ausser) steht evtl. noch aktiv im Kalender: nicht mitzählen
    belegt = belegtAusTerminen((data || []).filter((t: any) => !ausser || String(t.id) !== String(ausser)));
    // Theorie-Woche der Arbeitszeiten (Fahrlehrer-Stand der App), wie beim normalen Buchen
    try { const snap = await getSnapshot(lehrer.id); belegt = belegt.concat(occupiedIntervals(datum, { workCfg: snap.workCfg, lessons: [], termine: [] }).map((o) => ({ von: o.von, bis: o.bis }))); } catch (_e) { /* ohne Stand: wie bisher */ }
  } else {
    belegt = occupiedIntervals(datum, await getSnapshot(lehrer.id));
  }
  const { data: bu, error: be } = await supa.from("public_bookings").select("von, bis, status").eq("fahrlehrer_id", lehrer.id).eq("datum", datum).eq("status", "bestaetigt");
  if (be) throw new Error("Buchungen nicht lesbar");
  if ((await bueroUrlaub(lehrer.id, datum, datum)).length) belegt = belegt.concat([{ ...GANZER_TAG }]);
  return belegt.concat(belegtAusBuchungen(bu || []));
}

// Läuft für diese Zeit schon ein anderes offenes Angebot (auch überlappend)?
async function angebotUeberlappt(lehrerId: string, datum: string, von: string, bis: string): Promise<boolean> {
  const { data, error } = await svc().from("nachbesetzung_angebote").select("von, bis, status").eq("fahrlehrer_id", lehrerId).eq("datum", datum).in("status", ["offen", "reserviert"]);
  if (error) return false; // fehlt die Tabelle, meldet anlegen den Fehler
  return (data || []).some((a: any) => minutenVon(von) < minutenVon(String(a.bis)) && minutenVon(bis) > minutenVon(String(a.von)));
}
// Angebot anlegen und (wenn mail) die Mails senden. Wirft nie bei Mail-Fehlern; Ergebnis je Empfänger.
async function legeAngebotAn(o: { lehrer: any; datum: string; von: string; bis: string; typ: string; subtyp: string; quelle: string | null; regeln: Regeln; vonWem: string | null; automatisch: boolean; mail: boolean; empfaenger: Treffer[] }): Promise<{ status: number; body: any }> {
  const beginn = berlinZeitpunkt(o.datum, o.von);
  const ablauf = new Date(ablaufMs(o.regeln, beginn)).toISOString();
  if (await angebotUeberlappt(o.lehrer.id, o.datum, o.von, o.bis)) return { status: 409, body: { error: "Diese Zeit wird schon angeboten. Bitte zieh das alte Angebot zurück oder warte, bis es abläuft.", code: "schon_angeboten" } };
  const { data, error } = await svc().rpc("nachbesetzung_anlegen", {
    p_fahrschule: o.lehrer.fahrschule_id, p_fahrlehrer: o.lehrer.id, p_datum: o.datum, p_von: o.von, p_bis: o.bis, p_typ: o.typ, p_subtyp: o.subtyp,
    p_quelle: o.quelle, p_ablauf: ablauf, p_von_wem: o.vonWem, p_auto: o.automatisch,
    p_empfaenger: o.empfaenger.map((e) => ({ schueler_id: e.id, name: e.name, email: e.email, telefon: e.telefon })),
  });
  if (error) { console.warn("nachbesetzung_anlegen:", error.message || error); return { status: 503, body: { error: "Das Angebot konnte nicht angelegt werden. Bitte später nochmal." } }; }
  if (!data || data.ok !== true) {
    const g = data && data.grund;
    return { status: 409, body: { error: g === "schon_angeboten" ? "Dieser Termin wird schon angeboten. Bitte zieh das alte Angebot zurück oder warte, bis es abläuft." : g === "zu_viele" ? `Höchstens ${MAX_EMPFAENGER} Schüler auf einmal.` : "Bitte wähle mindestens einen Schüler.", code: g || "fehler" } };
  }
  const frist = (() => { const t = berlinTeile(new Date(ablauf)); return fmtDatum(t.datum) + ", " + t.zeit + " Uhr"; })();
  const lehrerVor = vorname(o.lehrer.name || "");
  const ergebnis: any[] = [];
  for (const e of data.empfaenger as any[]) {
    const s = o.empfaenger.find((x) => x.id === e.schueler_id);
    const link = angebotsLink(e.token);
    let mail = "keine_adresse";
    if (s && s.email && o.mail) {
      const m = angebotsMail({ name: s.name, datumText: fmtDatum(o.datum), von: o.von, bis: o.bis, lehrerVorname: lehrerVor, link, fristText: frist });
      const gesendet = await sendEmail(s.email, m.subject, emailShell(m.titel, m.body));
      mail = gesendet ? "gesendet" : "fehler";
      try { await svc().from("nachbesetzung_empfaenger").update(gesendet ? { mail_gesendet_am: new Date().toISOString() } : { mail_fehler: true }).eq("id", e.id); } catch (_x) { /* nur Anzeige */ }
    } else if (s && s.email && !o.mail) mail = "nicht_gesendet";
    ergebnis.push({ schueler_id: e.schueler_id, name: s ? s.name : "", link, mail });
  }
  return { status: 200, body: { ok: true, angebot_id: data.angebot_id, ablauf_am: ablauf, empfaenger: ergebnis } };
}

// Automatik (nur wenn die Fahrschule sie eingeschaltet hat, Standard AUS): nach einer Absage einer Online-Buchung passende Schüler anschreiben.
// Läuft nach der Absage, ein Fehler hier ändert nie das Ergebnis der Absage.
async function autoNachbesetzung(booking: any): Promise<void> {
  try {
    const lehrer = await ladeProfil(booking.fahrlehrer_id);
    if (!lehrer || !lehrer.fahrschule_id || !darfOnlineGebuchtWerden(lehrer)) return;
    if (!leseEinstellung(await ladeFahrschulEinstellung(lehrer.fahrschule_id, NB_SCHLUESSEL)).automatik) return;
    const regeln = await ladeRegeln(lehrer.id);
    const datum = String(booking.datum).slice(0, 10), von = String(booking.von).slice(0, 5), bis = String(booking.bis).slice(0, 5);
    const belegt = await belegtAm(lehrer, datum, booking.merged_lesson_id ? String(booking.merged_lesson_id) : null);
    if (angebotsGrund(regeln, datum, von, bis, berlinZeitpunkt(datum, von), Date.now(), todayISO(), belegt)) return;
    const supa = svc();
    const { data: sch } = await supa.from("schueler").select("id, name, email, telefon, fahrlehrer_id, ausbildung, theorie_bestanden_am, inaktiv_seit, zahlung_gesperrt_seit")
      .eq("fahrschule_id", lehrer.fahrschule_id).eq("fahrlehrer_id", lehrer.id).is("inaktiv_seit", null).not("email", "is", null).is("zahlung_gesperrt_seit", null).limit(300);
    const liste = (sch || []).filter((s: any) => s.email && String(s.email).trim().toLowerCase() !== String(booking.schueler_email || "").trim().toLowerCase());
    if (!liste.length) return;
    const heute = todayISO(), bisTag = new Date(Date.now() + BEDARF_TAGE * 86400000).toISOString().slice(0, 10);
    let tz: any[] = [];
    for (let i = 0; i < liste.length; i += 50) { // in Blöcken; ein Lesefehler = lieber nichts senden als an Falsche
      const { data: blk, error: tErr } = await supa.from("kalender_termine").select("schueler_id, art, status, geloescht").in("schueler_id", liste.slice(i, i + 50).map((s: any) => s.id)).gte("datum", heute).lte("datum", bisTag).eq("geloescht", false);
      if (tErr) return;
      tz = tz.concat(blk || []);
    }
    const anz = zaehleFahrstunden(tz);
    const treffer = waehleKandidaten(liste.map((s: any): Kandidat => ({ id: s.id, name: s.name || "", email: s.email, telefon: s.telefon, aktiv: true, fahrlehrer_id: s.fahrlehrer_id,
      wartet: wartetTheorie(s.ausbildung, s.theorie_bestanden_am) ? "theorie" : "", kuenftig: anz[s.id] || 0 })), lehrer.id, { max: MAX_EMPFAENGER, nurMitMail: true });
    if (!treffer.length) return;
    const typ = booking.fahrzeug_typ === "automatik" ? "automatik" : "schalt";
    await legeAngebotAn({ lehrer, datum, von, bis, typ, subtyp: booking.subtyp === "sonder" ? "sonder" : "uebung", quelle: booking.merged_lesson_id ? String(booking.merged_lesson_id) : null,
      regeln, vonWem: null, automatisch: true, mail: true, empfaenger: treffer });
  } catch (e) { console.warn("Automatische Nachbesetzung nicht gelaufen:", String(e)); }
}
function nachAbsage(booking: any): Promise<void> {
  const p = autoNachbesetzung(booking);
  const er = (globalThis as any).EdgeRuntime;
  if (er && typeof er.waitUntil === "function") { er.waitUntil(p); return Promise.resolve(); }
  return p;
}

// K1: Wurde die Buchung, die aus diesem Angebot entstanden ist, inzwischen abgesagt? Lesefehler → nein (Anzeige wie bisher).
async function angebotsBuchungAbgesagt(angebotId: string | null): Promise<boolean> {
  if (!angebotId) return false;
  const supa = svc();
  const { data: a } = await supa.from("nachbesetzung_angebote").select("buchung_id").eq("id", angebotId).maybeSingle();
  if (!a || !a.buchung_id) return false;
  const { data: b } = await supa.from("public_bookings").select("status").eq("id", a.buchung_id).maybeSingle();
  return !!b && b.status === "storniert";
}

// Angebot ansehen (GET): ändert nichts
async function angebotInfo(token: string | null): Promise<Response> {
  if (!token || !RE_UUID.test(token)) return json({ status: "unbekannt", ...ergebnisText("unbekannt") }, 400);
  const { data, error } = await svc().rpc("nachbesetzung_ansehen", { p_token: token });
  if (error || !data) return json({ error: "Da ist etwas schiefgelaufen. Bitte versuche es noch einmal." }, 503);
  const lehrer = data.fahrlehrer_id ? await ladeProfil(data.fahrlehrer_id) : null;
  let stand: string = data.ergebnis;
  if (stand === "deins") {
    const { data: e } = await svc().from("nachbesetzung_empfaenger").select("angebot_id").eq("token", token).maybeSingle();
    if (await angebotsBuchungAbgesagt(e ? e.angebot_id : null)) stand = "abgesagt";
  }
  const t = ergebnisText(stand);
  return json({ status: stand, datum: data.datum, von: data.von, bis: data.bis, ablauf_am: data.ablauf_am, name: vorname(data.name || ""), lehrer: vorname(lehrer ? lehrer.name || "" : ""), titel: t.titel, text: t.text });
}

async function schuelerHatTermin(schuelerId: string, name: string, email: unknown, datum: string, von: string, bis: string, ausser: string | null): Promise<boolean> {
  const supa = svc();
  const { data: termine, error } = await supa.from("kalender_termine").select("id, von, bis, status, geloescht, admin_entfernt_am").eq("schueler_id", schuelerId).eq("datum", datum).eq("geloescht", false);
  if (error) throw new Error("Kalender nicht lesbar");
  let belegt = belegtAusTerminen((termine || []).filter((t: any) => !ausser || String(t.id) !== ausser));
  const spalten = "von, bis, status, schueler_name";
  const perId = await supa.from("public_bookings").select(spalten).eq("schueler_id", schuelerId).eq("datum", datum).eq("status", "bestaetigt");
  if (perId.error && !spalteFehlt(perId.error)) throw new Error("Buchungen nicht lesbar");
  belegt = belegt.concat(belegtAusBuchungen(perId.data || []));
  const mail = normEmail(email);
  if (mail) { // selbst über den Buchungslink gebucht (ohne schueler_id): gleiche E-Mail UND gleicher Name (Geschwister teilen sich Adressen)
    const perMail = await supa.from("public_bookings").select(spalten).eq("kontakt_email", mail).eq("datum", datum).eq("status", "bestaetigt");
    if (perMail.error && !spalteFehlt(perMail.error)) throw new Error("Buchungen nicht lesbar");
    const wer = name.trim().toLowerCase();
    belegt = belegt.concat(belegtAusBuchungen((perMail.data || []).filter((b: any) => String(b.schueler_name || "").trim().toLowerCase() === wer)));
  }
  return belegt.some((o) => minutenVon(von) < o.bis && minutenVon(bis) > o.von);
}

// Angebot bestätigen (POST): wer zuerst kommt. Reservieren (Datenbank, gesperrt) → Terminregeln und Belegung prüfen → Buchung eintragen → abschließen.
async function angebotAnnehmen(token: string | null): Promise<Response> {
  if (!token || !RE_UUID.test(token)) return json({ status: "unbekannt", ...ergebnisText("unbekannt") }, 400);
  const supa = svc();
  const { data: r, error } = await supa.rpc("nachbesetzung_annehmen", { p_token: token });
  if (error || !r) return json({ error: "Da ist etwas schiefgelaufen. Bitte versuche es noch einmal." }, 503);
  if (r.ergebnis === "deins" && await angebotsBuchungAbgesagt(r.angebot_id)) return json({ status: "abgesagt", datum: r.datum, von: r.von, bis: r.bis, ...ergebnisText("abgesagt") });
  if (r.ergebnis !== "ok") return json({ status: r.ergebnis, datum: r.datum, von: r.von, bis: r.bis, ...ergebnisText(r.ergebnis) });
  const freigeben = async (neu: string, grund: string | null) => { try { await supa.rpc("nachbesetzung_freigeben", { p_angebot: r.angebot_id, p_empfaenger: r.empfaenger_id, p_neu: neu, p_grund: grund }); } catch (_e) { /* die Reservierung läuft nach 2 Minuten von selbst ab */ } };
  try {
    const lehrer = await ladeProfil(r.fahrlehrer_id);
    if (!lehrer || !darfOnlineGebuchtWerden(lehrer)) { await freigeben("zurueckgezogen", "belegt"); return json({ status: "zurueckgezogen", ...ergebnisText("zurueckgezogen") }); }
    const regeln = await ladeRegeln(lehrer.id);
    const datum = String(r.datum).slice(0, 10), von = String(r.von).slice(0, 5), bis = String(r.bis).slice(0, 5);
    // Ausnahme „abgesagte Stunde“ nur für automatische Angebote, und nur solange die auslösende Buchung wirklich storniert ist.
    // Beim Angebot per Knopf gilt sie nie: wurde der Termin aus dem Papierkorb wiederhergestellt, ist die Zeit belegt.
    let ausser: string | null = null;
    if (r.automatisch === true && r.quelle) {
      const { data: st } = await supa.from("public_bookings").select("id").eq("merged_lesson_id", String(r.quelle)).eq("status", "storniert").limit(1);
      if (st && st.length) ausser = String(r.quelle);
    }
    // K2: Wer annimmt, muss noch aktiv sein (Stand jetzt, nicht beim Anlegen des Angebots)
    const { data: emp, error: empErr } = await supa.from("nachbesetzung_empfaenger").select("schueler_id").eq("id", r.empfaenger_id).maybeSingle();
    if (empErr || !emp) throw new Error("Empfänger nicht geladen");
    const schuelerId = String(emp.schueler_id);
    const { data: schueler, error: schErr } = await supa.from("schueler").select("id, inaktiv_seit, zahlung_gesperrt_seit").eq("id", schuelerId).maybeSingle();
    if (schErr) throw new Error("Schüler nicht geladen");
    if (!schueler || schueler.inaktiv_seit || schueler.zahlung_gesperrt_seit) {
      await freigeben("offen", null); // die anderen Angeschriebenen können ihn weiter nehmen
      return json({ status: "gesperrt", titel: "Gerade nicht möglich", text: "Du kannst diesen Termin nicht mehr online annehmen. Bitte melde dich bei deiner Fahrschule." });
    }
    const belegt = await belegtAm(lehrer, datum, ausser);
    const g = angebotsGrund(regeln, datum, von, bis, berlinZeitpunkt(datum, von), Date.now(), todayISO(), belegt);
    if (g) {
      if (g.code === "belegt") { await freigeben("zurueckgezogen", "belegt"); return json({ status: "vergeben", ...ergebnisText("vergeben"), text: "Dieser Termin ist leider nicht mehr frei: Die Zeit ist inzwischen anderweitig belegt." }); }
      await freigeben("abgelaufen", "abgelaufen");
      return json({ status: "abgelaufen", ...ergebnisText("abgelaufen"), hinweis: g.text });
    }
    // K2: Hat der Schüler selbst zu der Zeit schon einen anderen Termin (Kalender oder Online-Buchung, auch bei einem Kollegen)?
    if (await schuelerHatTermin(schuelerId, String(r.name || ""), r.email, datum, von, bis, ausser)) {
      await freigeben("offen", null);
      return json({ status: "gesperrt", titel: "Du hast schon einen Termin", text: "Zu dieser Zeit hast du schon einen anderen Termin. Deshalb können wir dir diesen nicht geben. Fragen? Melde dich bei deiner Fahrschule." });
    }
    const zeile: Record<string, unknown> = {
      fahrlehrer_id: lehrer.id, fahrzeug_typ: r.fahrzeug_typ, subtyp: r.subtyp, datum, von, bis,
      schueler_name: String(r.name).trim(), schueler_telefon: r.telefon ? String(r.telefon).trim() : null, schueler_email: r.email ? String(r.email).trim() : null,
    };
    const schutz = { kontakt_email: normEmail(r.email), kontakt_telefon: normTelefon(r.telefon), ip_hash: null };
    // M3: schueler_id mitspeichern, damit die App den richtigen Schüler nimmt (auch den eines Kollegen)
    const zusage = { absage_std: regeln.absage_std, absage_ab: regeln.absage_ab }; // zugesagte Absagefrist, wie in der Mail
    const { data: ins, error: iErr } = await buchungEintragen(supa, [{ ...zeile, ...schutz, schueler_id: schuelerId, ...zusage }, { ...zeile, ...schutz, schueler_id: schuelerId }, { ...zeile, ...schutz, ...zusage }, { ...zeile, ...schutz }, zeile]);
    if (iErr) {
      if ((iErr as any).code === "23505" || (iErr as any).code === "KB001") { await freigeben("zurueckgezogen", "belegt"); return json({ status: "vergeben", ...ergebnisText("vergeben") }); }
      if ((iErr as any).code === "P0001") { await freigeben("offen", null); return json({ status: "gesperrt", titel: "Gerade nicht möglich", text: "Online buchen geht gerade nicht. Bitte melde dich bei deiner Fahrschule." }); } // Zahlungssperre (Datenbank-Auslöser)
      await freigeben("offen", null);
      return json({ error: "Konnte den Termin nicht speichern. Bitte versuche es gleich noch einmal." }, 500);
    }
    const { data: fertig } = await supa.rpc("nachbesetzung_abschliessen", { p_angebot: r.angebot_id, p_empfaenger: r.empfaenger_id, p_buchung: ins.id });
    if (r.email) await sendeBuchungsMail(r.email, r.name, datum, von, bis, ins.storno_token, regeln);
    await sendPushToFahrlehrer(lehrer.id, "🔔 Neue Online-Buchung", `${String(r.name).trim()} · ${fmtDatum(datum)} ${von} Uhr (freier Termin angenommen)`);
    return json({ status: "gebucht", datum, von, bis, storno_token: ins.storno_token, absage_vorbei: absageVorbei(regeln, datum, von), abgeschlossen: fertig === true, titel: "Termin gebucht ✓" });
  } catch (e) {
    console.warn("Angebot annehmen:", String(e));
    await freigeben("offen", null);
    return json({ error: "Da ist etwas schiefgelaufen. Bitte versuche es noch einmal." }, 500);
  }
}

// Angebot anlegen (POST, angemeldet): Büro/Leitung der Fahrschule, der Fahrlehrer selbst oder Super-Admin
async function angebotAnlegen(req: Request): Promise<Response> {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!jwt) return json({ error: "Nicht angemeldet" }, 401);
  const supa = svc();
  const { data: userData, error: userErr } = await supa.auth.getUser(jwt);
  if (userErr || !userData?.user) return json({ error: "Nicht angemeldet" }, 401);
  const caller = await ladeProfil(userData.user.id);
  if (!caller || !caller.aktiv) return json({ error: "Kein aktiver Zugang" }, 403);
  const body = await req.json().catch(() => null);
  const { fahrlehrer_id, datum, von, bis, typ, subtyp, quelle_termin_id, schueler_ids } = body || {};
  if (typeof fahrlehrer_id !== "string" || !RE_UUID.test(fahrlehrer_id)) return json({ error: "Fahrlehrer fehlt" }, 400);
  if (!gueltigesDatum(datum) || !gueltigeZeit(von) || !gueltigeZeit(bis) || !imBuchungsfenster(datum) || minutenVon(von) >= minutenVon(bis)) return json({ error: "Datum/Zeit fehlt" }, 400);
  if (!gueltigerTyp(typ)) return json({ error: "Ungültiger Fahrzeugtyp" }, 400);
  if (!Array.isArray(schueler_ids) || !schueler_ids.length || schueler_ids.some((x: unknown) => typeof x !== "string" || !x || x.length > 64)) return json({ error: "Bitte wähle mindestens einen Schüler." }, 400);
  if (new Set(schueler_ids).size > MAX_EMPFAENGER) return json({ error: `Höchstens ${MAX_EMPFAENGER} Schüler auf einmal.` }, 400);
  const lehrer = await ladeProfil(fahrlehrer_id);
  if (!lehrer || !lehrer.fahrschule_id) return json({ error: "Fahrlehrer nicht gefunden" }, 404);
  const darf = caller.rolle === "super_admin" || caller.id === lehrer.id
    || ((caller.rolle === "buero" || caller.rolle === "fahrschule_admin") && caller.fahrschule_id && caller.fahrschule_id === lehrer.fahrschule_id);
  if (!darf) return json({ error: "Keine Berechtigung" }, 403);
  if (!darfOnlineGebuchtWerden(lehrer)) return json({ error: "Bei diesem Fahrlehrer ist keine Online-Buchung möglich." }, 409);
  const regeln = await ladeRegeln(lehrer.id);
  const belegt = await belegtAm(lehrer, datum, null); // die Zeit muss im Kalender wirklich frei sein (ein wiederhergestellter Termin blockiert)
  const g = angebotsGrund(regeln, datum, von, bis, berlinZeitpunkt(datum, von), Date.now(), todayISO(), belegt);
  if (g) {
    const urlaub = g.code === "belegt" && (await bueroUrlaub(lehrer.id, datum, datum)).length > 0; // den Grund nennen: im Büro-Kalender sieht die Zeit sonst frei aus
    return json({ error: urlaub ? "Der Fahrlehrer hat an diesem Tag Urlaub." : g.text, code: g.code }, 409);
  }
  let sq = supa.from("schueler").select("id, name, email, telefon, fahrschule_id, fahrlehrer_id, inaktiv_seit, zahlung_gesperrt_seit").in("id", [...new Set(schueler_ids as string[])]).eq("fahrschule_id", lehrer.fahrschule_id);
  if (!["buero", "fahrschule_admin", "super_admin"].includes(caller.rolle)) sq = sq.eq("fahrlehrer_id", caller.id); // nur Büro, Leitung, Super-Admin dürfen fremde Schüler anschreiben
  const { data: sch, error: sErr } = await sq;
  if (sErr) return json({ error: "Schüler nicht geladen, bitte später nochmal." }, 503);
  const empfaenger: Treffer[] = (sch || []).filter((s: any) => !s.inaktiv_seit && !s.zahlung_gesperrt_seit).map((s: any) => ({ id: s.id, name: s.name || "Schüler", email: s.email && String(s.email).trim() ? String(s.email).trim() : null, telefon: s.telefon || null, grund: "", gleicherLehrer: true, rang: 0 }));
  if (!empfaenger.length) return json({ error: "Diese Schüler sind nicht (mehr) aktiv." }, 409);
  const erg = await legeAngebotAn({ lehrer, datum, von, bis, typ, subtyp: subtyp === "sonder" ? "sonder" : "uebung", quelle: typeof quelle_termin_id === "string" ? quelle_termin_id.slice(0, 64) : null,
    regeln, vonWem: caller.id, automatisch: false, mail: body.mail !== false, empfaenger });
  return json(erg.body, erg.status);
}
function minutenVon(z: string): number { return Number(z.slice(0, 2)) * 60 + Number(z.slice(3, 5)); }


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
      if (!gueltigerTyp(typ) || !gueltigerMonat(month)) return json({ error: "typ und month erforderlich" }, 400);
      const fahrlehrerId = await getFahrlehrerId(lehrer);
      const dbData = await getSnapshot(fahrlehrerId);
      const regeln = await ladeRegeln(fahrlehrerId);
      const [y, m] = (month as string).split("-").map(Number);
      const dim = new Date(y, m, 0).getDate();
      const monatsEnde = `${month}-${String(dim).padStart(2, "0")}`;
      const extra = await mitBuchungen(fahrlehrerId, `${month}-01`, monatsEnde, await autoBelegung(autoId, fahrlehrerId, `${month}-01`, monatsEnde, typ));
      const today = todayISO();
      const days: Record<string, boolean> = {};
      for (let d = 1; d <= dim; d++) {
        const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        if (iso < today) continue;
        if (filtereSlots(regeln, iso, kuenftigeSlots(iso, freeSlotsForDay(iso, dbData, extra)), berlinZeitpunkt, Date.now(), today).length) days[iso] = true;
      }
      return json({ days, regeln: regelnFuerSeite(regeln) });
    }

    if (action === "slots") {
      const typ = url.searchParams.get("typ");
      const date = url.searchParams.get("date");
      if (!gueltigerTyp(typ) || !gueltigesDatum(date) || !imBuchungsfenster(date as string)) return json({ error: "typ und date erforderlich" }, 400);
      const fahrlehrerId = await getFahrlehrerId(lehrer);
      const dbData = await getSnapshot(fahrlehrerId);
      const extra = await mitBuchungen(fahrlehrerId, date as string, date as string, await autoBelegung(autoId, fahrlehrerId, date as string, date as string, typ));
      const regeln = await ladeRegeln(fahrlehrerId);
      return json({ slots: filtereSlots(regeln, date as string, kuenftigeSlots(date as string, freeSlotsForDay(date as string, dbData, extra)), berlinZeitpunkt, Date.now(), todayISO()), regeln: regelnFuerSeite(regeln) });
    }

    if (action === "book" && req.method === "POST") {
      const body = await req.json().catch(() => null);
      const { typ, subtyp, date, von, bis, name, telefon, email } = body || {};
      // W45: unsichtbares Feld in buchen.html („Honigtopf“). Menschen sehen es nicht und lassen es leer; Bots füllen es aus.
      // Neutrale Antwort (kein Hinweis, woran es lag), nichts wird gespeichert, keine Mail.
      if (body && typeof body.webseite === "string" && body.webseite.trim()) return json({ error: "Online-Buchung gerade nicht möglich." }, 400);
      if (!gueltigerTyp(typ)) return json({ error: "Ungültiger Fahrzeugtyp" }, 400);
      if (!["uebung", "sonder"].includes(subtyp)) return json({ error: "Ungültiger Fahrstundentyp" }, 400);
      if (!gueltigesDatum(date) || !gueltigeZeit(von) || !gueltigeZeit(bis) || !imBuchungsfenster(date)) return json({ error: "Datum/Zeit fehlt" }, 400);
      if (!name || !String(name).trim() || String(name).length > 100) return json({ error: "Name fehlt" }, 400);
      if (telefon && String(telefon).length > 40) return json({ error: "Telefonnummer ist zu lang" }, 400);
      if (email && (String(email).length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email)))) return json({ error: "Bitte eine gültige E-Mail-Adresse eingeben." }, 400);
      if (berlinZeitpunkt(date, von) <= Date.now()) return json({ error: "Dieser Termin liegt in der Vergangenheit. Bitte wähle einen anderen." }, 409);
      const fahrlehrerId = await getFahrlehrerId(lehrer);
      const regeln = await ladeRegeln(fahrlehrerId);
      const regelGrund = buchungsGrund(regeln, date, von, bis, berlinZeitpunkt(date, von), Date.now(), todayISO());
      if (regelGrund) return json({ error: grundText(regelGrund, regeln) }, 409);
      const dbData = await getSnapshot(fahrlehrerId);
      const extra = await mitBuchungen(fahrlehrerId, date, date, await autoBelegung(autoId || (typeof body?.auto === "string" ? body.auto : null), fahrlehrerId, date, date, typ));
      const stillFree = freeSlotsForDay(date, dbData, extra).some((s) => s.von === von && s.bis === bis);
      if (!stillFree) return json({ error: ZEIT_WEG }, 409);
      const supa = svc();
      // Schutz gegen Massenbuchungen (W45 erweitert, Ablauf für Schüler unverändert):
      //  * je E-Mail und je Telefon höchstens 3 offene Online-Termine – jetzt über ALLE Fahrlehrer (vorher je Fahrlehrer),
      //    E-Mail ohne Groß/Klein, Telefon nur Ziffern (+49 = 0); alte Zeilen ohne diese Spalten zählen weiter über den Rohtext;
      //  * je Gerät/Anschluss (IP) höchstens 20 Buchungen je Stunde und 40 je Tag (großzügig: Fahrschul-WLAN, Mobilfunk teilen eine IP). Gespeichert wird nur ein Schlüssel-Hash
      //    (HMAC mit einem Server-Geheimnis), nie die IP selbst; stornierte zählen hier mit (sonst Buchen+Stornieren im Kreis);
      //  * je Fahrlehrer höchstens 15 neue Online-Buchungen je Stunde – stornierte zählen nicht mehr mit.
      const heute = todayISO();
      const emailNorm = normEmail(email), telNorm = normTelefon(telefon);
      // Zählt; bei Fehler -1 (z. B. Spalte fehlt in alter Datenbank) – der Aufrufer entscheidet
      const zaehleRoh = async (q: any) => { const { count, error: e } = await q; return e ? -1 : (count || 0); };
      const zaehle = async (q: any) => Math.max(0, await zaehleRoh(q));
      const offenBasis = () => supa.from("public_bookings").select("id", { count: "exact", head: true }).eq("status", "bestaetigt").gte("datum", heute);
      for (const [spalte, roh, norm] of [["email", email, emailNorm], ["telefon", telefon, telNorm]] as [string, unknown, string | null][]) {
        if (!norm) continue;
        const neu = await zaehleRoh(offenBasis().eq(`kontakt_${spalte}`, norm));
        const alt = neu < 0 ? await zaehle(offenBasis().eq(`schueler_${spalte}`, String(roh).trim())) // alte Datenbank: wie vorher (Rohtext, alle Fahrlehrer)
          : await zaehle(offenBasis().is(`kontakt_${spalte}`, null).eq(`schueler_${spalte}`, String(roh).trim()));
        if (Math.max(0, neu) + alt >= 3) return json({ error: "Du hast bereits 3 offene Online-Termine. Bitte melde dich für weitere direkt bei deinem Fahrlehrer." }, 429);
      }
      const ipHash = await ipSchluessel(req);
      if (ipHash) {
        const stunde = await zaehle(supa.from("public_bookings").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", new Date(Date.now() - 3600000).toISOString()));
        const tag = await zaehle(supa.from("public_bookings").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", new Date(Date.now() - 86400000).toISOString()));
        if (stunde >= 20 || tag >= 40) return json({ error: "Von diesem Gerät kamen gerade sehr viele Buchungen. Bitte versuche es später noch einmal oder ruf kurz in der Fahrschule an." }, 429);
      }
      const letzteStunde = await zaehle(supa.from("public_bookings").select("id", { count: "exact", head: true })
        .eq("fahrlehrer_id", fahrlehrerId).neq("status", "storniert").gte("created_at", new Date(Date.now() - 3600000).toISOString()));
      if (letzteStunde >= 15) return json({ error: "Gerade sind sehr viele Buchungen eingegangen. Bitte versuche es später noch einmal." }, 429);
      const zeile: Record<string, unknown> = {
        fahrlehrer_id: fahrlehrerId, fahrzeug_typ: typ, subtyp, datum: date, von, bis,
        schueler_name: String(name).trim(), schueler_telefon: telefon ? String(telefon).trim() : null, schueler_email: email ? String(email).trim() : null,
      };
      const schutz = { kontakt_email: emailNorm, kontakt_telefon: telNorm, ip_hash: ipHash };
      // Direkt vor dem Eintragen noch einmal frisch: inzwischen kann jemand eine überlappende Zeit gebucht haben.
      // Den letzten Rest (zwei Anfragen im selben Augenblick) fängt die Datenbank-Sperre ab (Migration 20261222_r2n_01, Code KB001).
      const frisch = (await mitBuchungen(fahrlehrerId, date, date, null))[date] || [];
      if (frisch.some((o) => hm2min(von) < o.bis && hm2min(bis) > o.von)) return json({ error: ZEIT_WEG }, 409);
      const zusage = { absage_std: regeln.absage_std, absage_ab: regeln.absage_ab }; // zugesagte Absagefrist, wie in der Mail
      const { data: inserted, error } = await buchungEintragen(supa, [{ ...zeile, ...schutz, ...zusage }, { ...zeile, ...schutz }, zeile]);
      if (error) {
        if ((error as any).code === "KB001") return json({ error: ZEIT_WEG }, 409);
        if ((error as any).code === "23505") {
          return json({ error: "Dieser Termin wurde gerade eben von jemand anderem gebucht. Bitte wähle einen anderen." }, 409);
        }
        return json({ error: "Konnte Termin nicht speichern." }, 500);
      }
      // Die Mail nennt die Frist vom Buchungstag. Genau diese steht in der Buchung und gilt weiter, auch wenn die Fahrschule sie später verkürzt.
      if (email) await sendeBuchungsMail(email, String(name), date, von, bis, inserted.storno_token, regeln);
      await sendPushToFahrlehrer(fahrlehrerId, "🔔 Neue Online-Buchung", `${String(name).trim()} · ${fmtDatum(date)} ${von} Uhr`);
      return json({ ok: true, storno_token: inserted.storno_token, absage_vorbei: absageVorbei(regeln, date, von), gebucht_am: inserted.created_at });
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
      const { regeln, frist } = geltendeAbsage(booking, await ladeRegeln(booking.fahrlehrer_id), berlinZeitpunkt);
      const fristFelder = { absage_std: regeln.absage_std, absage_ab: regeln.absage_ab, absage_bis: frist.tag ? { datum: frist.tag, uhr: frist.uhr } : null };
      if (!absageErlaubt(frist, Date.now())) {
        return json({
          status: "too_late",
          datum: booking.datum,
          von: booking.von,
          ...fristFelder,
          message: absageZuSpaetText(regeln),
        });
      }
      if (req.method !== "POST") return json({ status: "cancellable", datum: booking.datum, von: booking.von, bis: booking.bis, ...fristFelder });
      const { error: updErr } = await supa.from("public_bookings").update({ status: "storniert", storniert_at: new Date().toISOString(), cancel_synced: false })
        .eq("id", booking.id).eq("status", "bestaetigt");
      if (updErr) return json({ error: "Konnte nicht stornieren." }, 500);
      await sendPushToFahrlehrer(booking.fahrlehrer_id, "Termin storniert", `${booking.schueler_name} hat storniert · ${fmtDatum(booking.datum)} ${booking.von} Uhr`);
      await nachAbsage(booking); // R2/T3: nur wenn die Fahrschule die Automatik eingeschaltet hat (Standard aus)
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

      // W45: Lesefehler ≠ „keine Buchung“ (sonst verwirft der Aufrufer seinen Merker und die Absage-Mail geht nie raus)
      const { data: treffer, error: lesErr } = await supa.from("public_bookings").select("*").eq("merged_lesson_id", merged_lesson_id).eq("status", "bestaetigt").limit(2);
      if (lesErr) return json({ error: "Buchung nicht geladen, bitte später nochmal." }, 503);
      const booking = (treffer || [])[0];
      if (!booking) return json({ ok: true, info: "Keine passende Online-Buchung gefunden." });

      let darf = caller.rolle === "super_admin" || booking.fahrlehrer_id === caller.id;
      if (!darf && (caller.rolle === "buero" || caller.rolle === "fahrschule_admin") && caller.fahrschule_id) {
        const { data: lehrerProfil } = await supa.from("profiles").select("fahrschule_id").eq("id", booking.fahrlehrer_id).maybeSingle();
        darf = !!lehrerProfil && lehrerProfil.fahrschule_id === caller.fahrschule_id;
      }
      if (!darf) return json({ error: "Keine Berechtigung" }, 403);

      const datum = new_date || booking.datum, von = new_von || booking.von, bis = new_bis || booking.bis;
      if (type === "cancelled") {
        // W45: Erst den Status umstellen (nur wenn noch „bestätigt“ – zwei Geräte gleichzeitig schicken so nur EINE Mail),
        // dann die Mail. Geht die Mail nicht raus (Resend-Fehler, kein Schlüssel), wird absage_mail_offen gemerkt und der
        // stündliche Lauf send_reminders holt sie nach (solange der Termin noch in der Zukunft liegt).
        const mailNoetig = !!booking.schueler_email;
        const stornoZeile = { status: "storniert", storniert_at: new Date().toISOString(), cancel_synced: true };
        let { data: umgestellt, error: updErr } = await supa.from("public_bookings").update({ ...stornoZeile, absage_mail_offen: mailNoetig })
          .eq("id", booking.id).eq("status", "bestaetigt").select("id");
        if (updErr && spalteFehlt(updErr)) ({ data: umgestellt, error: updErr } = await supa.from("public_bookings").update(stornoZeile).eq("id", booking.id).eq("status", "bestaetigt").select("id"));
        if (updErr) return json({ error: "Konnte nicht absagen, bitte später nochmal." }, 503);
        if (!umgestellt || !umgestellt.length) return json({ ok: true, info: "Schon abgesagt." });
        if (mailNoetig) {
          const mailOk = await sendeAbsageMail(booking);
          if (mailOk) await supa.from("public_bookings").update({ absage_mail_offen: false }).eq("id", booking.id); // Fehler hier: nur eine Mail zu viel beim Nachholen, kein Verlust
          else console.warn("Absage-Mail nicht gesendet, wird nachgeholt:", booking.id);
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

    // R2/T3: Nachbesetzung bei Absage
    if (action === "offer_info") return await angebotInfo(url.searchParams.get("token"));
    if (action === "offer_accept" && req.method === "POST") return await angebotAnnehmen(url.searchParams.get("token"));
    if (action === "offer_create" && req.method === "POST") return await angebotAnlegen(req);

    if (action === "send_reminders") {
      // Nur der eigene Cron-Job (Kopfzeile x-cron-secret aus dem Vault) darf Erinnerungen auslösen.
      const erwartet = await getSecret("booking_cron_secret");
      if (!erwartet || erwartet.length < 32 || !secretsMatch(req.headers.get("x-cron-secret") ?? "", erwartet)) {
        return json({ error: "Nicht berechtigt" }, 401);
      }
      const supa = svc();
      const now = Date.now();
      // W45: 1) Absage-Mails nachholen, die beim Absagen nicht rausgingen (absage_mail_offen). Nur für Termine, die noch kommen.
      let nachgeholt = 0;
      const { data: offeneAbsagen, error: oaErr } = await supa.from("public_bookings").select("*")
        .eq("status", "storniert").eq("absage_mail_offen", true).gte("datum", todayISO())
        .lt("storniert_at", new Date(now - 120000).toISOString()).limit(200); // nicht die gerade laufende Absage doppelt senden
      if (!oaErr) for (const b of offeneAbsagen || []) {
        if (!b.schueler_email || berlinZeitpunkt(b.datum, b.von) <= now) { await supa.from("public_bookings").update({ absage_mail_offen: false }).eq("id", b.id); continue; }
        if (await sendeAbsageMail(b)) { await supa.from("public_bookings").update({ absage_mail_offen: false }).eq("id", b.id); nachgeholt++; }
      }
      // IP-Schlüssel älter als 30 Tage leeren (Datensparsamkeit); fehlt die Funktion (alte Datenbank), egal
      try { await supa.rpc("buchung_ip_hash_aufraeumen"); } catch (_e) { /* egal */ }
      try { await supa.rpc("nachbesetzung_aufraeumen"); } catch (_e) { /* egal: Migration R2/T3 noch nicht eingespielt */ }
      // 2) Erinnerungen. W45: keine Erinnerung, wenn die Fahrstunde im Kalender schon abgesagt/gelöscht ist (merged_lesson_id
      //    zeigt auf kalender_termine bzw. bei Fahrlehrern ohne Fahrschule auf den Kalender-Stand der App).
      const { data: candidates } = await supa.from("public_bookings").select("*")
        .eq("status", "bestaetigt").eq("reminder_sent", false).not("schueler_email", "is", null);
      const faellig = (candidates || []).filter((b: any) => { const h = (berlinZeitpunkt(b.datum, b.von) - now) / 3600000; return h > 0 && h <= 24; });
      const weg = await abgesagteStunden(supa, faellig);
      let sent = 0, uebersprungen = 0;
      for (const b of faellig) {
        if (b.merged_lesson_id && weg.has(String(b.merged_lesson_id))) { uebersprungen++; continue; }
        const ok = await sendEmail(b.schueler_email, "Erinnerung: Fahrstunde morgen", emailShell("Erinnerung 🚗", `
            <p>Hey ${esc((b.schueler_name || "").split(" ")[0])},</p>
            <p>kleine Erinnerung an deine Fahrstunde:</p>
            <p style="font-size:17px;font-weight:700;">${esc(fmtDatum(b.datum))} · ${esc(b.von)}–${esc(b.bis)} Uhr</p>
          `));
        if (ok) { await supa.from("public_bookings").update({ reminder_sent: true }).eq("id", b.id); sent++; }
      }
      return json({ ok: true, sent, uebersprungen, nachgeholt });
    }

    return json({ error: "Unbekannte Aktion" }, 400);
  } catch (e) {
    if (e instanceof AutoFehler) return json({ error: "Fahrzeug nicht gefunden" }, 404);
    if (e instanceof LehrerFehler) return json({ error: e.message }, e.status);
    console.error("public-booking Fehler:", String(e));
    return json({ error: "Da ist etwas schiefgelaufen. Bitte versuche es noch einmal." }, 500);
  }
});
