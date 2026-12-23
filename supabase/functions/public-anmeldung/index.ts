// Fahrlehrer-Kompass – Online-Anmeldung (Runde 2, Team T2). Öffentliche Schnittstelle OHNE Login (Deploy mit --no-verify-jwt wie public-booking).
// Alle Aktionen als POST mit JSON { action, ... }:
//   info                 { t }                         Name der Fahrschule + Zeitmarke (nur wenn der Link eingeschaltet ist)
//   senden               { t, ts, sig, webseite, …Felder }  Anmeldung speichern (Prüfung, Honigtopf, Zeitsperre, Ratenbegrenzung)
//   vertrag_laden        { v }                         Vertragstext für den Schüler- oder Eltern-Link
//   vertrag_unterschreiben { v, unterschrift, name?, bestaetigt }  Unterschrift speichern; sind alle da: Vertrag gilt, PDF wird abgelegt
//   vertrag_pdf          (mit Anmeldung des Büros, Authorization: Bearer <JWT>) { anmeldung_id }  PDF zum Herunterladen
//   av_pdf               (mit Anmeldung des Büros) { vertrag_id } gespeicherter Ausbildungsvertrag (Runde 4) oder { inhalt } Ansicht/leeres Formular als PDF, mit { behoerde } die Bestätigung für die Führerscheinstelle. Speichert nichts.
//   vertrag_ablegen      (mit Anmeldung des Büros) { anmeldung_id }  PDF als art='vertrag' bei den Schüler-Dokumenten ablegen (Team T4: Bucket und Tabelle schueler-dokumente)
// Schreibt nur mit der Service-Rolle. Keine E-Mails. Die IP wird nie gespeichert, nur ein HMAC-Hash (30 Tage).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { elternLinkAbgelaufen, elternNameOk, honigtopfGefuellt, jpegAusDataUrl, linkSchluesselOk, pruefeAnmeldung, RATEN, ratenGrund, vertragFertig, zeitMarke, zeitPruefen, ZEIT_TEXT, VERTRAG_FUER_ALLE } from "./regeln.ts";
import { baueDokument } from "./pdf.ts";
import { behoerdeDok, fehlt, leseBehoerde, leseVertrag, vertragDok, VERTRAG_FASSUNG } from "./ausbildungsvertrag.ts";
import { ENTWURF_HINWEIS, schuelerName, TEXT_VERSION, unterschriftBloecke, vertragBloecke, type VertragInhalt } from "./vertrag.ts";

const SUPA_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BUCKET = "schueler-dokumente"; // Team T4 (Runde 2): privat, Pfad <fahrschule_id>/<schueler_id>/<uuid>.<endung>
const MAX_BODY = 700000;
// Ausbildungsvertrag (Runde 4): Solange Serband den Text nicht freigegeben hat, steht auf jeder Seite „ENTWURF“. Erst nach seinem Ja auf true.
const VERTRAG_FREIGEGEBEN = false;
const ENTWURF_AV = VERTRAG_FREIGEGEBEN ? undefined : { quer: "ENTWURF", hinweis: "ENTWURF. Noch nicht freigegeben, bitte nicht unterschreiben lassen." };

function svc() { return createClient(SUPA_URL, SERVICE_KEY); }
function corsHeaders() {
  return { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...corsHeaders() } });
}
function berlinHeute(): string {
  const t = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return t; // JJJJ-MM-TT
}
async function sha256Hex(text: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
}
const zeitGeheim = () => "kmp-anmeldung:" + SERVICE_KEY;
// IP nur als HMAC-Hash (wie in public-booking), nie im Klartext
async function ipSchluessel(req: Request): Promise<string | null> {
  const ip = (req.headers.get("cf-connecting-ip") || "").trim() || (req.headers.get("x-real-ip") || "").trim()
    || (req.headers.get("x-forwarded-for") || "").split(",").map((x) => x.trim()).filter(Boolean).pop() || "";
  if (!ip || !SERVICE_KEY) return null;
  try {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SERVICE_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("kompass-anmeldung-ip:" + ip)));
    return Array.from(sig.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch (_e) { return null; }
}
// Zählen schlägt fehl (Datenbank): NICHT als 0 werten (sonst fiele die Ratengrenze weg), sondern ablehnen
class ZaehlFehler extends Error {}
const zaehle = async (q: any): Promise<number> => { const { count, error } = await q; if (error) throw new ZaehlFehler("zaehlen"); return count || 0; };

// Link → Fahrschule (nur wenn der Link eingeschaltet und die Fahrschule aktiv ist). Sonst null (die Antwort verrät nicht, ob es den Link gibt).
async function ladeLink(t: unknown): Promise<{ fahrschule_id: string; name: string; token: string } | null> {
  if (!linkSchluesselOk(t)) return null;
  const supa = svc();
  const { data: l, error } = await supa.from("anmelde_links").select("fahrschule_id, aktiv, token").eq("token", t).maybeSingle();
  if (error || !l || l.aktiv !== true) return null;
  const { data: fs, error: e2 } = await supa.from("fahrschulen").select("name, aktiv").eq("id", l.fahrschule_id).maybeSingle();
  if (e2 || !fs || fs.aktiv === false) return null;
  return { fahrschule_id: l.fahrschule_id, name: String(fs.name || ""), token: l.token };
}

// ---------- Vertrag ----------
type VRow = {
  id: string; anmeldung_id: string; fahrschule_id: string; status: string; text_version: string; inhalt: VertragInhalt; eltern_noetig: boolean;
  token_schueler_hash: string; token_eltern_hash: string | null; eltern_bis: string | null;
  schueler_unterschrift: string | null; schueler_unterschrieben_am: string | null;
  eltern_name: string | null; eltern_unterschrift: string | null; eltern_unterschrieben_am: string | null;
  dokument_id: string | null; pdf_am: string | null;
};
async function vertragZuToken(v: unknown): Promise<{ row: VRow; rolle: "schueler" | "eltern" } | null> {
  if (!linkSchluesselOk(v)) return null;
  const h = await sha256Hex(v);
  const supa = svc();
  const a = await supa.from("anmelde_vertraege").select("*").eq("token_schueler_hash", h).maybeSingle();
  if (a.data) return { row: a.data as VRow, rolle: "schueler" };
  const b = await supa.from("anmelde_vertraege").select("*").eq("token_eltern_hash", h).maybeSingle();
  if (b.data) return { row: b.data as VRow, rolle: "eltern" };
  return null;
}
function jpegVon(dataUrl: string | null): Uint8Array | null { return dataUrl ? jpegAusDataUrl(dataUrl) : null; }
function baueVertragPdf(v: VRow): Uint8Array {
  const sig = [{ rolle: "Fahrschüler/in", name: schuelerName(v.inhalt), zeitIso: v.schueler_unterschrieben_am, jpeg: jpegVon(v.schueler_unterschrift) }];
  if (v.eltern_noetig) sig.push({ rolle: "Gesetzlicher Vertreter (Elternteil)", name: v.eltern_name || "", zeitIso: v.eltern_unterschrieben_am, jpeg: jpegVon(v.eltern_unterschrift) });
  return baueDokument({
    titel: `Ausbildungsvertrag ${schuelerName(v.inhalt)}`,
    fuss: `Ausbildungsvertrag (${ENTWURF_HINWEIS}) · ${v.inhalt.fahrschule_name} · Textstand ${v.text_version || TEXT_VERSION}`,
    blocks: [...vertragBloecke(v.inhalt, v.eltern_noetig), ...unterschriftBloecke(sig)],
  });
}
const dateiname = (v: VRow) => `Ausbildungsvertrag-${schuelerName(v.inhalt).replace(/[^A-Za-z0-9ÄÖÜäöüß_-]+/g, "-")}.pdf`;
function base64(b: Uint8Array): string { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }

// Anmeldung im Papierkorb oder weg: ihre Vertragslinks liefern nichts mehr und nehmen keine Unterschrift mehr an
async function anmeldungGesperrt(anmeldungId: string): Promise<boolean> {
  const { data: an } = await svc().from("anmeldungen").select("status, geloescht_am").eq("id", anmeldungId).maybeSingle();
  return !an || an.status === "abgelehnt" || !!an.geloescht_am;
}
// PDF bei den Schüler-Dokumenten ablegen (art='vertrag'). Nur möglich, wenn der Vertrag gilt und die Anmeldung schon in die Schülerliste übernommen ist.
async function pdfAblegen(vId: string, userId: string | null): Promise<{ ok: boolean; grund?: string; dokument_id?: string; schon?: boolean }> {
  const supa = svc();
  const { data: v } = await supa.from("anmelde_vertraege").select("*").eq("id", vId).maybeSingle();
  if (!v) return { ok: false, grund: "kein_vertrag" };
  if (!vertragFertig(v as VRow)) return { ok: false, grund: "nicht_unterschrieben" };
  const { data: a } = await supa.from("anmeldungen").select("id, fahrschule_id, schueler_id").eq("id", (v as VRow).anmeldung_id).maybeSingle();
  if (!a || !a.schueler_id) return { ok: false, grund: "noch_nicht_uebernommen" };
  // Der Schüler muss zur Fahrschule der Anmeldung gehören (nie ein PDF in die Akte einer fremden Fahrschule)
  const { data: sch } = await supa.from("schueler").select("id, fahrschule_id").eq("id", a.schueler_id).maybeSingle();
  if (!sch || sch.fahrschule_id !== a.fahrschule_id) return { ok: false, grund: "schueler_falsch" };
  // Schon abgelegt? Nur zählen, wenn das Dokument noch da ist UND beim selben Schüler liegt (nach „Zurück auf neu“ und neuer Übernahme ist es ein anderer Schüler)
  if ((v as VRow).dokument_id) {
    const { data: d } = await supa.from("schueler_dokumente").select("id, geloescht_am, schueler_id").eq("id", (v as VRow).dokument_id).maybeSingle();
    if (d && !d.geloescht_am && d.schueler_id === a.schueler_id) return { ok: true, dokument_id: d.id, schon: true };
  }
  const bytes = baueVertragPdf(v as VRow);
  const id = crypto.randomUUID();
  // Platz reservieren (atomar): nur wer dokument_id von „leer oder altem Stand“ auf die neue Nummer setzt, legt ab; zwei gleichzeitige Aufrufe legen nie zwei Dokumente an
  const alt = (v as VRow).dokument_id;
  let claim = supa.from("anmelde_vertraege").update({ dokument_id: id }).eq("id", vId);
  claim = alt ? claim.eq("dokument_id", alt) : claim.is("dokument_id", null);
  const c = await claim.select("id");
  if (c.error || !c.data || !c.data.length) return { ok: false, grund: "wird_abgelegt" };
  const frei = async () => { await supa.from("anmelde_vertraege").update({ dokument_id: alt }).eq("id", vId).eq("dokument_id", id); };
  const pfad = `${a.fahrschule_id}/${a.schueler_id}/${id}.pdf`;
  const up = await supa.storage.from(BUCKET).upload(pfad, bytes, { contentType: "application/pdf", upsert: false });
  if (up.error) { await frei(); return { ok: false, grund: "ablage_fehlt" }; }
  const ins = await supa.from("schueler_dokumente").insert({
    id, fahrschule_id: a.fahrschule_id, schueler_id: a.schueler_id, art: "vertrag", dateiname: dateiname(v as VRow), mime: "application/pdf",
    groesse: bytes.length, pfad, erstellt_von: userId,
  });
  if (ins.error) { await supa.storage.from(BUCKET).remove([pfad]); await frei(); return { ok: false, grund: "ablage_fehlt" }; }
  await supa.from("anmelde_vertraege").update({ pdf_am: new Date().toISOString() }).eq("id", vId);
  return { ok: true, dokument_id: id };
}

// Büro-Aufrufer (JWT): Büro, Leitung oder Super-Admin der Fahrschule der Anmeldung
async function bueroAufrufer(req: Request, anmeldungId: unknown): Promise<{ userId: string; vertrag: VRow } | Response> {
  const auth = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!auth || typeof anmeldungId !== "string" || !/^[0-9a-f-]{36}$/.test(anmeldungId)) return json({ error: "Nicht berechtigt" }, 401);
  const supa = svc();
  const { data: u, error } = await supa.auth.getUser(auth);
  if (error || !u || !u.user) return json({ error: "Nicht berechtigt" }, 401);
  const { data: p } = await supa.from("profiles").select("id, rolle, aktiv, fahrschule_id").eq("id", u.user.id).maybeSingle();
  if (!p || p.aktiv === false || !["buero", "fahrschule_admin", "super_admin"].includes(p.rolle)) return json({ error: "Nicht berechtigt" }, 403);
  const { data: v } = await supa.from("anmelde_vertraege").select("*").eq("anmeldung_id", anmeldungId).maybeSingle();
  if (!v || (p.rolle !== "super_admin" && p.fahrschule_id !== (v as VRow).fahrschule_id)) return json({ error: "Vertrag nicht gefunden" }, 404);
  return { userId: u.user.id, vertrag: v as VRow };
}

// Büro, Leitung oder Super-Admin (JWT). null = nicht berechtigt
async function bueroProfil(req: Request): Promise<{ id: string; rolle: string; fahrschule_id: string | null } | null> {
  const auth = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!auth) return null;
  const supa = svc();
  const { data: u, error } = await supa.auth.getUser(auth);
  if (error || !u || !u.user) return null;
  const { data: p } = await supa.from("profiles").select("id, rolle, aktiv, fahrschule_id").eq("id", u.user.id).maybeSingle();
  return p && p.aktiv !== false && ["buero", "fahrschule_admin", "super_admin"].includes(p.rolle) ? p : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  if (req.method !== "POST") return json({ error: "Unbekannte Anfrage" }, 405);
  try {
    const roh = await req.text();
    if (roh.length > MAX_BODY) return json({ error: "Die Anfrage ist zu groß." }, 413);
    let body: any = null;
    try { body = JSON.parse(roh); } catch (_e) { /* unten */ }
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Anfrage nicht lesbar" }, 400);
    const action = body.action;

    if (action === "info") {
      const l = await ladeLink(body.t);
      if (!l) return json({ error: "Diesen Anmeldelink gibt es nicht oder er ist gerade ausgeschaltet." }, 404);
      const z = await zeitMarke(zeitGeheim(), Date.now(), l.token);
      return json({ ok: true, fahrschule: l.name, ts: z.ts, sig: z.sig, vertrag: VERTRAG_FUER_ALLE });
    }

    if (action === "senden") {
      if (honigtopfGefuellt(body)) return json({ ok: true }); // neutral wie ein Erfolg (der Bot lernt nichts), nichts gespeichert
      const l = await ladeLink(body.t);
      if (!l) return json({ error: "Diesen Anmeldelink gibt es nicht oder er ist gerade ausgeschaltet." }, 404);
      const zg = await zeitPruefen(zeitGeheim(), Date.now(), l.token, body.ts, body.sig);
      if (zg) return json({ error: ZEIT_TEXT[zg], zeit: zg }, 400);
      const p = pruefeAnmeldung(body, berlinHeute());
      if (!p.ok) return json({ error: p.fehler, feld: p.feld }, p.status);
      const d = p.daten; d.email = d.email.toLowerCase();
      const supa = svc();
      const vor1h = new Date(Date.now() - 3600000).toISOString(), vor24h = new Date(Date.now() - 86400000).toISOString();
      const ipHash = await ipSchluessel(req);
      const zeilen = () => supa.from("anmeldungen").select("id", { count: "exact", head: true });
      const raten = {
        ip_stunde: ipHash ? await zaehle(zeilen().eq("ip_hash", ipHash).gte("eingegangen_am", vor1h)) : 0,
        ip_tag: ipHash ? await zaehle(zeilen().eq("ip_hash", ipHash).gte("eingegangen_am", vor24h)) : 0,
        fahrschule_stunde: await zaehle(zeilen().eq("fahrschule_id", l.fahrschule_id).gte("eingegangen_am", vor1h)),
        gleiche_mail_tag: await zaehle(zeilen().eq("fahrschule_id", l.fahrschule_id).eq("email", d.email).gte("eingegangen_am", vor24h)),
      };
      // Doppelt abgeschickt (zweimal getippt, Zurück-Taste): dieselbe Person mit demselben Namen, noch „neu“
      const { data: gleiche } = await supa.from("anmeldungen").select("id, geburtsdatum, telefon, geaendert_am").eq("fahrschule_id", l.fahrschule_id).eq("email", d.email)
        .eq("vorname", d.vorname).eq("nachname", d.nachname).eq("status", "neu").gte("eingegangen_am", new Date(Date.now() - 7 * 86400000).toISOString()).limit(1);
      // Überschreiben nur, wenn auch Geburtsdatum und Telefon (Ziffern) übereinstimmen: ein Fremder mit Name und E-Mail allein kann eine echte Anmeldung nicht ersetzen (dann gibt es eine zweite Zeile, das Büro sieht beide)
      const ziff = (t: unknown) => String(t || "").replace(/\D/g, "");
      const dup = (gleiche || []).find((g: any) => String(g.geburtsdatum).slice(0, 10) === d.geburtsdatum && ziff(g.telefon) === ziff(d.telefon));
      const rg = ratenGrund(gleiche && gleiche.length ? { ...raten, gleiche_mail_tag: 0 } : raten, !ipHash);
      if (rg) return json({ error: rg }, 429);
      if (dup) {
        // sofortiges zweites Abschicken (Doppeltippen): nichts tun, gleiche Antwort; später: die neuen Angaben ersetzen die alten (zählt damit nicht unbegrenzt: höchstens alle 20 Sekunden)
        if (Date.now() - Date.parse(dup.geaendert_am || "") < 20000) return json({ ok: true });
        const u = await supa.from("anmeldungen").update({ ...d }).eq("id", dup.id).eq("status", "neu").select("id");
        if (u.error) return json({ error: "Da ist etwas schiefgelaufen. Bitte versuche es noch einmal." }, 500);
        if (u.data && u.data.length) return json({ ok: true });
        // 0 Zeilen: inzwischen übernommen oder abgelehnt → als neue Anmeldung einfügen
      }
      const ins = await supa.from("anmeldungen").insert({
        fahrschule_id: l.fahrschule_id, status: "neu", ...d, datenschutz_am: new Date().toISOString(), ip_hash: ipHash,
      }).select("id").single();
      if (ins.error || !ins.data) { console.error("anmeldung speichern:", ins.error && ins.error.code); return json({ error: "Da ist etwas schiefgelaufen. Bitte versuche es noch einmal." }, 500); }
      // Zählen und Einfügen sind zwei Schritte: bei gleichzeitigen Anfragen zählen wir nach dem Einfügen noch einmal und nehmen die eigene Zeile zurück, wenn die Grenze überschritten ist
      const nach = ipHash ? await zaehle(zeilen().eq("ip_hash", ipHash).gte("eingegangen_am", vor1h)) : await zaehle(zeilen().eq("fahrschule_id", l.fahrschule_id).gte("eingegangen_am", vor1h));
      if (nach > (ipHash ? RATEN.ip_stunde : RATEN.fahrschule_stunde_ohne_ip)) {
        await supa.from("anmeldungen").delete().eq("id", ins.data.id);
        return json({ error: ratenGrund({ ...raten, ip_stunde: RATEN.ip_stunde, fahrschule_stunde: RATEN.fahrschule_stunde_ohne_ip }, !ipHash) || "Bitte versuche es später noch einmal." }, 429);
      }
      if (Math.random() < 0.1) { try { await supa.rpc("anmeldung_ip_aufraeumen"); } catch (_e) { /* egal */ } } // IP-Schlüssel nach 30 Tagen leeren
      return json({ ok: true });
    }

    if (action === "vertrag_laden") {
      const t = await vertragZuToken(body.v);
      if (!t) return json({ error: "Diesen Vertragslink gibt es nicht oder er ist nicht mehr gültig." }, 404);
      const { row, rolle } = t, jetzt = Date.now();
      if (await anmeldungGesperrt(row.anmeldung_id)) return json({ error: "Diesen Vertragslink gibt es nicht oder er ist nicht mehr gültig." }, 404);
      const schon = rolle === "schueler" ? !!row.schueler_unterschrift : !!row.eltern_unterschrift;
      const abgelaufen = rolle === "eltern" && !schon && elternLinkAbgelaufen(row, jetzt);
      // Fertig, schon unterschrieben oder abgelaufen: nur noch der Status, keine Vertragsdaten (Name, Anschrift, Geburtsdatum) mehr über den Link
      if (row.status === "unterschrieben" || schon || abgelaufen) return json({ ok: true, rolle, abgelaufen, schon, fertig: row.status === "unterschrieben", eltern_noetig: row.eltern_noetig, fahrschule: row.inhalt.fahrschule_name });
      return json({
        ok: true, rolle, abgelaufen, schon, fertig: row.status === "unterschrieben",
        eltern_noetig: row.eltern_noetig, eltern_bis: row.eltern_bis, name: schuelerName(row.inhalt), fahrschule: row.inhalt.fahrschule_name,
        entwurf: ENTWURF_HINWEIS, text_version: row.text_version,
        bloecke: vertragBloecke(row.inhalt, row.eltern_noetig),
      });
    }

    if (action === "vertrag_unterschreiben") {
      const t = await vertragZuToken(body.v);
      if (!t) return json({ error: "Diesen Vertragslink gibt es nicht oder er ist nicht mehr gültig." }, 404);
      const { row, rolle } = t, jetzt = Date.now();
      if (await anmeldungGesperrt(row.anmeldung_id)) return json({ error: "Diesen Vertragslink gibt es nicht oder er ist nicht mehr gültig." }, 410);
      if (row.status === "unterschrieben") return json({ error: "Dieser Vertrag ist schon fertig unterschrieben." }, 409);
      if (rolle === "eltern" && elternLinkAbgelaufen(row, jetzt)) return json({ error: "Dieser Link ist abgelaufen. Bitte die Fahrschule um einen neuen Link." }, 410);
      if (rolle === "schueler" ? row.schueler_unterschrift : row.eltern_unterschrift) return json({ error: "Hier wurde schon unterschrieben." }, 409);
      if (body.bestaetigt !== true) return json({ error: "Bitte bestätige, dass du den Vertrag gelesen hast." }, 400);
      if (!jpegAusDataUrl(body.unterschrift)) return json({ error: "Die Unterschrift fehlt oder ist ungültig. Bitte noch einmal unterschreiben." }, 400);
      const name = rolle === "eltern" ? elternNameOk(body.name) : null;
      if (rolle === "eltern" && !name) return json({ error: "Bitte den Namen des Elternteils eintragen." }, 400);
      const supa = svc(), jetztIso = new Date(jetzt).toISOString();
      const upd = rolle === "schueler"
        ? { schueler_unterschrift: body.unterschrift, schueler_unterschrieben_am: jetztIso }
        : { eltern_unterschrift: body.unterschrift, eltern_unterschrieben_am: jetztIso, eltern_name: name };
      const u = await supa.from("anmelde_vertraege").update(upd).eq("id", row.id).eq(rolle === "schueler" ? "token_schueler_hash" : "token_eltern_hash", await sha256Hex(body.v)).is(rolle === "schueler" ? "schueler_unterschrift" : "eltern_unterschrift", null).select("id");
      if (u.error) return json({ error: "Da ist etwas schiefgelaufen. Bitte versuche es noch einmal." }, 500);
      if (!u.data || !u.data.length) return json({ error: "Hier wurde schon unterschrieben." }, 409);
      const { data: neu } = await supa.from("anmelde_vertraege").select("*").eq("id", row.id).maybeSingle();
      const fertig = !!neu && vertragFertig(neu as VRow);
      let ablage: { ok: boolean; grund?: string } | null = null;
      if (fertig) {
        let st = await supa.from("anmelde_vertraege").update({ status: "unterschrieben" }).eq("id", row.id);
        if (st.error) st = await supa.from("anmelde_vertraege").update({ status: "unterschrieben" }).eq("id", row.id); // ein zweiter Versuch; sonst holt das Büro es bei „PDF“ nach (siehe bueroAufrufer)
        try { ablage = await pdfAblegen(row.id, null); } catch (_e) { ablage = { ok: false, grund: "ablage_fehlt" }; } // Ablage scheitert nie die Unterschrift; das Büro legt das PDF nach
      }
      return json({ ok: true, fertig, wartet_auf: fertig ? null : (rolle === "schueler" && row.eltern_noetig ? "eltern" : "schueler"), pdf_abgelegt: !!(ablage && ablage.ok) });
    }

    if (action === "vertrag_pdf" || action === "vertrag_ablegen") {
      const a = await bueroAufrufer(req, body.anmeldung_id);
      if (a instanceof Response) return a;
      if (!vertragFertig(a.vertrag)) return json({ error: "Der Vertrag ist noch nicht von allen unterschrieben." }, 409);
      if (a.vertrag.status !== "unterschrieben") { await svc().from("anmelde_vertraege").update({ status: "unterschrieben" }).eq("id", a.vertrag.id); a.vertrag.status = "unterschrieben"; } // Nachholen, falls das Status-Update beim Unterschreiben scheiterte
      if (action === "vertrag_pdf") {
        const bytes = baueVertragPdf(a.vertrag);
        return json({ ok: true, dateiname: dateiname(a.vertrag), pdf_base64: base64(bytes) });
      }
      const r = await pdfAblegen(a.vertrag.id, a.userId);
      if (!r.ok) {
        const text: Record<string, string> = { schueler_falsch: "Der Schüler gehört nicht zu dieser Fahrschule.", wird_abgelegt: "Das PDF wird gerade abgelegt. Bitte gleich noch einmal prüfen.", noch_nicht_uebernommen: "Der Schüler ist noch nicht in der Schülerliste. Bitte zuerst die Anmeldung übernehmen.", ablage_fehlt: "Die Ablage der Dokumente ist noch nicht eingerichtet. Das PDF kann trotzdem heruntergeladen werden.", nicht_unterschrieben: "Der Vertrag ist noch nicht von allen unterschrieben." };
        return json({ error: text[r.grund || ""] || "Ablage nicht möglich.", grund: r.grund }, 409);
      }
      return json({ ok: true, dokument_id: r.dokument_id, schon: !!r.schon });
    }

    if (action === "av_pdf") {
      const p = await bueroProfil(req);
      if (!p) return json({ error: "Nicht berechtigt" }, 403);
      let inhalt: unknown = body.inhalt;
      if (body.vertrag_id !== undefined) {
        if (typeof body.vertrag_id !== "string" || !/^[0-9a-f-]{36}$/.test(body.vertrag_id)) return json({ error: "Vertrag nicht gefunden" }, 404);
        const { data: a } = await svc().from("ausbildungsvertraege").select("fahrschule_id, inhalt, fassung, status").eq("id", body.vertrag_id).maybeSingle();
        if (!a || (p.rolle !== "super_admin" && a.fahrschule_id !== p.fahrschule_id)) return json({ error: "Vertrag nicht gefunden" }, 404);
        if (a.fassung !== VERTRAG_FASSUNG && !body.behoerde) return json({ error: "Der Vertragstext wurde inzwischen geändert. Ist der Vertrag schon unterschrieben, gilt das unterschriebene Papier. Sonst bitte einen neuen Vertrag machen.", grund: "fassung" }, 409);
        if (body.behoerde && a.status !== "unterschrieben") return json({ error: "Erst wenn der Vertrag unterschrieben ist, können wir ihn der Führerscheinstelle bestätigen." }, 409);
        inhalt = a.inhalt;
      }
      const v = leseVertrag(inhalt), offen = fehlt(v);
      if (offen.length) return json({ error: "Es fehlt noch: " + offen.join(", "), fehlt: offen }, 422);
      if (body.behoerde) { // Bestätigung der Fahrschule und Checkliste zu diesem Vertrag
        if (v.leer || body.vertrag_id === undefined) return json({ error: "Dafür braucht es einen unterschriebenen Vertrag." }, 422);
        const ort = (x: unknown) => typeof x === "string" ? x.trim().slice(0, 80) : "";
        return json({ ok: true, fassung: VERTRAG_FASSUNG, freigegeben: VERTRAG_FREIGEGEBEN, dateiname: `Führerscheinstelle ${`${v.schueler.nachname} ${v.schueler.vorname}`.replace(/[^\p{L}\p{N} .-]+/gu, "").trim()}.pdf`, pdf_base64: base64(baueDokument(behoerdeDok(v, leseBehoerde(body.behoerde), ort(body.pruefort), ort(body.pruefstelle), ENTWURF_AV))) });
      }
      const name = v.leer ? "Formular" : `${v.schueler.nachname} ${v.schueler.vorname}`;
      return json({ ok: true, fassung: VERTRAG_FASSUNG, freigegeben: VERTRAG_FREIGEGEBEN, dateiname: `Ausbildungsvertrag ${name.replace(/[^\p{L}\p{N} .-]+/gu, "").trim()}.pdf`, pdf_base64: base64(baueDokument(vertragDok(v, null, ENTWURF_AV))) });
    }

    return json({ error: "Unbekannte Aktion" }, 400);
  } catch (e) {
    if (e instanceof ZaehlFehler) return json({ error: "Gerade ist die Anmeldung nicht möglich. Bitte versuche es später noch einmal." }, 503);
    console.error("public-anmeldung Fehler:", String(e));
    return json({ error: "Da ist etwas schiefgelaufen. Bitte versuche es noch einmal." }, 500);
  }
});
