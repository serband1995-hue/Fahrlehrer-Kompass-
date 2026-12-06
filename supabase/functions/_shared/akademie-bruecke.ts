// Fahrlehrer-Kompass: gemeinsame Regeln der Brücke zur Fahr-Akademie (W31, 28.11.2026, Lernschleife Teil 1).
// Reine Logik ohne Datenbank und ohne Netz: die drei Funktionen trigger-akademie-push, trigger-akademie-fortschritt und
// trigger-akademie-videos geben ihre Datenbank- und Netz-Zugriffe als "deps" hinein. So laufen die Tests mit Mocks
// (scripts/lernschleife-bruecke-test.mjs, node --experimental-strip-types), ohne echte Akademie.
// Spezifikation: Akademie-Repo werkzeuge/schnittstelle-kompass-v2.md (Abschnitte 1–5, 8).
//
// Grundsätze:
//  · Name, Telefon, Kennung des Schülers und das Kürzel (fahrlehrer_slug) kommen aus der Kompass-Datenbank, nie aus der Anfrage.
//  · Aufträge nur für Schüler, für die der Aufrufer zuständig ist (eigener Fahrlehrer, oder Leitung/Büro derselben Fahrschule).
//  · Antworten und Statuscodes der Akademie gehen 1:1 zurück. Eigene Codes nur für Dinge, die die Akademie nicht sehen kann.
//  · Der alte Tipp ({telefon, tag_id, stufe}) läuft wie vorher – seit W45 nur, wenn die Nummer zu einem Schüler gehört,
//    für den der Aufrufer zuständig ist (sonst 403). Gleiches für den alten Fortschritt-Abruf nur mit Telefon.

export const GRUENDE = [
  "zu_spaet_geschaut", "zu_zoegerlich", "vorfahrt_unsicher", "abstand", "spiegel", "geschwindigkeit", "spurwahl",
  "abbiegen", "kreisverkehr", "einparken", "fussgaenger", "pruefungsvorbereitung", "wiederholen", "sonstiges",
] as const;

export type Profil = { id: string; name?: string | null; email?: string | null; slug?: string | null; aktiv?: boolean | null; rolle?: string | null; fahrschule_id?: string | null; faehrt_selbst?: boolean | null };
export type Schueler = { id: string; name?: string | null; telefon?: string | null; fahrschule_id?: string | null; fahrlehrer_id?: string | null; status?: string | null };
export type Antwort = { status: number; body: Record<string, unknown> };
export type AkademieRuf = (name: string, payload: Record<string, unknown>) => Promise<Antwort>;
export type Deps = {
  nutzerId: (token: string) => Promise<string | null>;
  profil: (id: string) => Promise<{ data: Profil | null; error: boolean }>;
  schueler: (id: string) => Promise<{ data: Schueler | null; error: boolean }>;
  // W45: Schüler EINER Fahrschule mit dieser Telefonnummer (alter Weg ohne Kennung). Vergleich über nummernGleich.
  schuelerMitTelefon: (fahrschuleId: string, telefon: string) => Promise<{ data: Schueler[] | null; error: boolean }>;
  akademie: AkademieRuf; // holt das Geheimnis selbst (akademieRufer)
  heute: () => string; // Datum Europe/Berlin, YYYY-MM-DD
};

// ---------- Prüfregeln für einzelne Felder ----------

// Kurze Kennung (Buchstaben, Ziffern, _ . : -), sonst nichts. Kein freier Text.
export function kennung(v: unknown, max = 80): string | undefined {
  if (typeof v !== "string" && typeof v !== "number") return undefined;
  const s = String(v).trim();
  return s.length >= 1 && s.length <= max && /^[A-Za-z0-9_.:\-]+$/.test(s) ? s : undefined;
}
// Telefonnummer: kurzer Text mit mindestens 4 Ziffern (wie bisher). Die Akademie vereinheitlicht die Schreibweise selbst.
export function telefonnummer(v: unknown): string | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const s = String(v).trim();
  if (s.length > 60 || (s.match(/[0-9]/g) || []).length < 4) return null;
  return s;
}
// W45: Nummern vergleichen ohne Leerzeichen/Striche, +49/0049 = 0 (die Akademie vereinheitlicht ähnlich)
export function nummerKern(v: unknown): string {
  let d = String(v ?? "").replace(/[^\d+]/g, "");
  if (d.startsWith("+49")) d = "0" + d.slice(3); else if (d.startsWith("0049")) d = "0" + d.slice(4);
  return d.replace(/\D/g, "");
}
export function nummernGleich(a: unknown, b: unknown): boolean { const x = nummerKern(a); return x.length >= 4 && x === nummerKern(b); }
export function idemSchluessel(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  return /^[A-Za-z0-9_.:\-]{8,100}$/.test(v) ? v : undefined;
}
// Satz des Fahrlehrers: Steuerzeichen und Zeilenumbrüche werden zu Leerzeichen, doppelte Leerzeichen zusammengezogen.
// Gezählt wird in Zeichen (nicht Bytes), Emoji zählt als eines.
export function satzBereinigen(v: unknown): string {
  if (typeof v !== "string") return "";
  // Ohne Backslash-Schreibweise (vorlagen-test: der Deploy-Weg verdirbt sie): Zeichencodes prüfen.
  let t = "";
  for (const ch of v) {
    const c = ch.codePointAt(0) || 0;
    t += c < 32 || (c >= 127 && c <= 159) || c === 8232 || c === 8233 ? " " : ch;
  }
  return t.replace(/\s+/g, " ").trim();
}
export function zeichen(s: string): number { return Array.from(s).length; }
function plusTage(iso: string, n: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function fristGueltig(v: unknown, heute: string): boolean {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T12:00:00Z");
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return false; // 2026-02-30 u. ä.
  return v >= heute && v <= plusTage(heute, 180);
}
export function berlinHeute(jetzt = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(jetzt);
}

// ---------- Zuständigkeit ----------
// Liefert null (darf) oder einen Fehlercode. Ein Schüler einer anderen Fahrschule und ein gelöschter Schüler werden
// gleich beantwortet (nicht_zustaendig), damit niemand über die Brücke etwas über fremde Fahrschulen erfährt.
export function zustaendig(p: Profil, s: Schueler | null, art: "auftrag" | "lesen"): string | null {
  // Nicht in der Kompass-Cloud (z. B. gerade offline angelegt, noch nicht hochgeladen): eigener Code, damit die App es
  // später nochmal versucht. Verrät nichts: es gibt die Kennung dann in keiner Fahrschule.
  if (!s) return "schueler_unbekannt";
  if (!p.fahrschule_id || s.fahrschule_id !== p.fahrschule_id || s.status === "geloescht") return "nicht_zustaendig";
  if (p.rolle === "entfernt") return "nicht_zustaendig"; // gelöschter Zugang (live vorhanden), auch wenn noch aktiv markiert
  if (art === "lesen") return null; // Stand lesen: wie heute jede Person der Fahrschule (Aufträge filtert die Akademie nach Kürzel)
  if (s.fahrlehrer_id && s.fahrlehrer_id === p.id) return null;                 // eigener Schüler (Fahrlehrer oder Leitung, die selbst fährt)
  if (p.rolle === "fahrschule_admin" || p.rolle === "buero" || p.rolle === "super_admin") return null; // Leitung/Büro der Fahrschule
  return "nicht_zustaendig";
}

// ---------- Aufbau der Anfragen an die Akademie ----------

const f = (status: number, error: string, extra: Record<string, unknown> = {}): Antwort => ({ status, body: { ok: false, error, ...extra } });
const zf = (code: string): Antwort => f(code === "schueler_unbekannt" ? 404 : 403, code);

// Neuer Aufbau (Auftrag). Prüft die Eingaben mit denselben Fehlercodes wie die Akademie, damit der Kompass sie gleich übersetzt.
export function auftragPayload(body: Record<string, unknown>, p: Profil, s: Schueler, heute: string): { payload?: Record<string, unknown>; fehler?: Antwort } {
  const schl = idemSchluessel(body.idempotenz_schluessel);
  if (!schl) return { fehler: f(400, "idempotenz_schluessel_ungueltig") };
  const video = body.video_id === undefined || body.video_id === null || body.video_id === "" ? undefined : kennung(body.video_id);
  const thema = body.tag_id === undefined || body.tag_id === null || body.tag_id === "" ? undefined : kennung(body.tag_id);
  const videoRoh = body.video_id !== undefined && body.video_id !== null && body.video_id !== "";
  const themaRoh = body.tag_id !== undefined && body.tag_id !== null && body.tag_id !== "";
  if (videoRoh === themaRoh || (videoRoh && !video) || (themaRoh && !thema)) return { fehler: f(400, "video_oder_thema") };
  const grund = typeof body.grund === "string" ? body.grund : "";
  if (!(GRUENDE as readonly string[]).includes(grund)) return { fehler: f(400, "grund_unbekannt") };
  const satz = satzBereinigen(body.satz);
  if (zeichen(satz) > 140) return { fehler: f(400, "satz_zu_lang") };
  if (grund === "sonstiges" && !satz) return { fehler: f(400, "satz_fehlt") };
  let faellig: string | undefined;
  if (body.faellig_am !== undefined && body.faellig_am !== null && body.faellig_am !== "") {
    if (!fristGueltig(body.faellig_am, heute)) return { fehler: f(400, "faellig_am_ungueltig") };
    faellig = body.faellig_am as string;
  }
  const kid = kennung(s.id);
  if (!kid) return { fehler: f(400, "kennung_ungueltig") };
  const name = String(s.name || "").trim();
  if (!name) return { fehler: f(400, "name_fehlt") }; // im Kompass ist name Pflicht; tritt praktisch nicht auf
  if (!p.slug) return { fehler: f(400, "fahrlehrer_unbekannt") }; // ohne Kürzel kennt die Akademie niemanden
  const payload: Record<string, unknown> = {
    idempotenz_schluessel: schl,
    kompass_schueler_id: kid,
    name,
    fahrlehrer_slug: p.slug,
    grund,
  };
  const tel = telefonnummer(s.telefon);
  if (tel) payload.telefon = tel;
  if (video) payload.video_id = video; else payload.tag_id = thema;
  if (satz) payload.satz = satz;
  if (faellig) payload.faellig_am = faellig;
  return { payload };
}

// Alter Tipp: genau wie vor W31. Nur wenn die App eine Kennung mitschickt, kommen Kennung und Name aus der Datenbank dazu
// (Abschnitt 5 der Spezifikation). Die heutige App schickt keine Kennung, ihr Tipp bleibt also Byte für Byte gleich.
export function tippPayload(body: Record<string, unknown>, p: Profil, telefon: string, s: Schueler | null): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    telefon,
    tag_id: kennung(body.tag_id),
    stufe: kennung(body.stufe),
    ausgeloest_von: (p.name || p.email || "Fahrlehrer (Kompass)") as string,
    fahrlehrer_slug: p.slug || undefined,
  };
  if (s) {
    payload.kompass_schueler_id = kennung(s.id);
    payload.name = String(s.name || "").trim() || undefined;
  }
  return payload;
}

// ---------- Gemeinsamer Anfang: angemeldet, aktiv, mit Fahrschule ----------
async function aufrufer(token: string, deps: Deps): Promise<{ p?: Profil; fehler?: Antwort }> {
  const uid = token ? await deps.nutzerId(token) : null;
  if (!uid) return { fehler: f(401, "nicht_eingeloggt") };
  const { data: p, error } = await deps.profil(uid);
  if (error) return { fehler: f(500, "profil_nicht_lesbar") };
  if (!p || p.aktiv !== true) return { fehler: f(403, "konto_gesperrt") };
  if (!p.fahrschule_id) return { fehler: f(403, "keine_fahrschule") };
  return { p: { ...p, id: uid } };
}
async function schuelerLaden(id: unknown, deps: Deps): Promise<{ s?: Schueler | null; fehler?: Antwort }> {
  const kid = kennung(id);
  if (!kid) return { fehler: f(400, "kennung_ungueltig") };
  const { data, error } = await deps.schueler(kid);
  if (error) return { fehler: f(500, "schueler_nicht_lesbar") };
  return { s: data };
}
// W45 (Fehlersuche 06.12.2026): Der alte Weg nur mit Telefonnummer prüfte keine Zuständigkeit – jeder angemeldete Zugang
// konnte mit einer beliebigen Nummer den Lernstand fremder Schüler (auch anderer Fahrschulen) abfragen oder einen Tipp auslösen.
// Jetzt: die Nummer muss zu einem Schüler der EIGENEN Fahrschule gehören, für den der Aufrufer zuständig ist (gleiche Regel wie
// mit Kennung). Sonst 403 nicht_zustaendig – gleich, ob es die Nummer woanders gibt (verrät nichts). Die Anfrage an die
// Akademie bleibt Byte für Byte wie vorher.
async function zustaendigPerTelefon(p: Profil, telefon: string, art: "auftrag" | "lesen", deps: Deps): Promise<Antwort | null> {
  const { data, error } = await deps.schuelerMitTelefon(p.fahrschule_id as string, telefon);
  if (error) return f(500, "schueler_nicht_lesbar");
  const passend = (data || []).filter((s) => s && s.fahrschule_id === p.fahrschule_id && nummernGleich(s.telefon, telefon));
  return passend.some((s) => zustaendig(p, s, art) === null) ? null : f(403, "nicht_zustaendig");
}
const istNeu = (b: Record<string, unknown>) => "idempotenz_schluessel" in b || "video_id" in b || "grund" in b;

// ---------- trigger-akademie-push ----------
export async function bearbeitePush(token: string, body: unknown, deps: Deps): Promise<Antwort> {
  const a = await aufrufer(token, deps);
  if (a.fehler) return a.fehler;
  const p = a.p!;
  const b = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Record<string, unknown>;

  if (istNeu(b)) {
    if (b.idempotenz_schluessel === undefined || b.idempotenz_schluessel === null || b.idempotenz_schluessel === "") return f(400, "idempotenz_schluessel_fehlt");
    if (b.kompass_schueler_id === undefined || b.kompass_schueler_id === null || b.kompass_schueler_id === "") return f(400, "kennung_fehlt");
    const l = await schuelerLaden(b.kompass_schueler_id, deps);
    if (l.fehler) return l.fehler;
    const z = zustaendig(p, l.s!, "auftrag");
    if (z) return zf(z);
    const { payload, fehler } = auftragPayload(b, p, l.s!, deps.heute());
    if (fehler) return fehler;
    return await deps.akademie("academy-send-notification", payload!);
  }

  // Alter Tipp, unverändert
  const telefon = telefonnummer(b.telefon);
  if (!telefon) return f(400, "telefon_fehlt");
  let s: Schueler | null = null;
  if (b.kompass_schueler_id !== undefined && b.kompass_schueler_id !== null && b.kompass_schueler_id !== "") {
    const l = await schuelerLaden(b.kompass_schueler_id, deps);
    if (l.fehler) return l.fehler;
    const z = zustaendig(p, l.s!, "auftrag");
    if (z) return zf(z);
    s = l.s!;
  } else {
    const nein = await zustaendigPerTelefon(p, telefon, "auftrag", deps);
    if (nein) return nein;
  }
  return await deps.akademie("academy-send-notification", tippPayload(b, p, telefon, s));
}

// ---------- trigger-akademie-fortschritt ----------
export async function bearbeiteFortschritt(token: string, body: unknown, deps: Deps): Promise<Antwort> {
  const a = await aufrufer(token, deps);
  if (a.fehler) return a.fehler;
  const p = a.p!;
  const b = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Record<string, unknown>;

  if (b.kompass_schueler_id === undefined || b.kompass_schueler_id === null || b.kompass_schueler_id === "") {
    // Alter Weg: nur Telefon, alte Antwort
    const telefon = telefonnummer(b.telefon);
    if (!telefon) return f(400, "telefon_fehlt");
    const nein = await zustaendigPerTelefon(p, telefon, "lesen", deps);
    if (nein) return nein;
    return await deps.akademie("academy-get-fortschritt", { telefon });
  }
  const l = await schuelerLaden(b.kompass_schueler_id, deps);
  if (l.fehler) return l.fehler;
  const z = zustaendig(p, l.s!, "lesen");
  if (z) return zf(z);
  const s = l.s!;
  const payload: Record<string, unknown> = { kompass_schueler_id: kennung(s.id) };
  const tel = telefonnummer(s.telefon);
  if (tel) payload.telefon = tel;
  const name = String(s.name || "").trim();
  if (name) payload.name = name;
  if (p.slug) payload.fahrlehrer_slug = p.slug;
  return await deps.akademie("academy-get-fortschritt", payload);
}

// ---------- trigger-akademie-videos ----------
// Nur die Felder aus Abschnitt 4a weitergeben (keine Links, keine fremden Felder, falls die Akademie später mehr schickt).
export function videoListeFiltern(body: Record<string, unknown>): Record<string, unknown> {
  if (body.ok !== true) return body;
  const txt = (v: unknown) => (typeof v === "string" ? v.slice(0, 200) : null);
  const videos = (Array.isArray(body.videos) ? body.videos : []).filter((v) => v && typeof v === "object" && kennung((v as any).id))
    .map((v: any) => ({
      id: kennung(v.id),
      titel: txt(v.titel) || "",
      reihenfolge: typeof v.reihenfolge === "number" && Number.isFinite(v.reihenfolge) ? v.reihenfolge : null,
      tag_ids: (Array.isArray(v.tag_ids) ? v.tag_ids : []).map((t: unknown) => kennung(t)).filter(Boolean),
    }));
  const themen = (Array.isArray(body.themen) ? body.themen : []).filter((t) => t && typeof t === "object" && kennung((t as any).id))
    .map((t: any) => ({ id: kennung(t.id), label: txt(t.label) || "", stufe: kennung(t.stufe) || null, fahrzeug: kennung(t.fahrzeug) || null }));
  return { ok: true, videos, themen };
}
export async function bearbeiteVideos(token: string, deps: Deps): Promise<Antwort> {
  const a = await aufrufer(token, deps);
  if (a.fehler) return a.fehler;
  const r = await deps.akademie("academy-video-liste", {});
  return { status: r.status, body: videoListeFiltern(r.body) };
}

// ---------- Netz: Aufruf der Akademie mit Zeitgrenze ----------
// Netzfehler und Zeitüberschreitung ergeben 502/504: die App behandelt sie wie 5xx (mit demselben Schlüssel wiederholen).
// Für den alten Tipp ändert das nur den Fehlercode bei Netzproblemen (vorher 500 serverfehler); die App zeigt in beiden Fällen
// „Akademie nicht erreichbar“.
export function akademieRufer(basis: string, geheimnis: () => Promise<string | null>, fetcher: typeof fetch = fetch, ms = 15000): AkademieRuf {
  return async (name, payload) => {
    const geheim = await geheimnis();
    if (!geheim) return f(500, "secret_nicht_konfiguriert");
    let res: Response;
    try {
      res = await fetcher(`${basis}/functions/v1/${name}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-bridge-secret": geheim },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(ms),
      });
    } catch (e) {
      const n = (e as { name?: string })?.name;
      return n === "TimeoutError" || n === "AbortError" ? f(504, "akademie_zeitueberschreitung") : f(502, "akademie_nicht_erreichbar");
    }
    const body = await res.json().catch(() => ({ ok: false, error: "ungueltige_antwort_von_akademie" }));
    return { status: res.status, body: body && typeof body === "object" ? body : { ok: false, error: "ungueltige_antwort_von_akademie" } };
  };
}
