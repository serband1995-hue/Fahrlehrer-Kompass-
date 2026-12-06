// Fahrlehrer-Kompass – Konten anlegen, Passwort neu erzeugen, Einladung per E-Mail senden.
// Kopie der in Supabase laufenden Funktion (Projekt oectrvkjunntzsggyhxv, verify_jwt = false:
// die Funktion prüft den Anmelde-Token und die Rolle selbst). Version 9 (30.10.2026): Einladungs-Mail; Profil nach dem Anlegen ersetzen statt doppelt einfügen.
// Version 10 (21.11.2026): Zugang bearbeiten (update_account) und löschen (delete_account), Regeln in regeln.ts.
// Version 11 (21.11.2026): Kennzeichen „fährt selbst“ für die Leitung (faehrt_selbst, nur Betreiber).
// Version 12 (W45, 06.12.2026): Neues Passwort nur in der eigenen Fahrschule (wie Einladung, auch wenn die Leitung keine Fahrschule hat);
//   keine internen Fehlertexte mehr an die App (Details nur ins Protokoll, ohne E-Mail-Adresse); Einladungs-Mail höchstens
//   3 je Zugang und Tag (gemerkt im Anmeldekonto unter app_metadata.einladungen, nur der Server kann das ändern).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { berlinJetzt, darfVerwalten, klassenListe, likeGenau, platzhalterEmail, pruefeAenderung, ROLLE_ENTFERNT, terminKommtNoch, uebergabeNoetig, unterrichtet } from "./regeln.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const APP_URL = "https://serband1995-hue.github.io/Fahrlehrer-Kompass-/";
const ABSENDER = "Fahrlehrer-Kompass <termine@fahr-akademie.info>";
const EINLADUNGEN_JE_TAG = 3;
const NOCHMAL = "Das hat gerade nicht geklappt. Bitte gleich noch einmal versuchen.";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

// Fehler nur ins Protokoll, nie an die App. E-Mail-Adressen werden unkenntlich gemacht.
function logFehler(ort: string, e: unknown) {
  const roh = e && typeof e === "object" && "message" in (e as any) ? String((e as any).message) : String(e);
  console.error("[admin-create-account] " + ort + ":", roh.replace(/[^\s<>"'(),;:]+@[^\s<>"'(),;:]+/g, "<E-Mail>").slice(0, 300));
}

function randomPassword(n = 12) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => chars[b % chars.length]).join("");
}

async function sha256Hex(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function esc(s: string): string {
  return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

// ---------- Einladungs-Mail ----------
// Der Link führt über eine feste Seite (einladung.html). Erst ein Klick dort löst den Passwort-Link aus,
// damit Virenscanner von Mail-Programmen den einmaligen Link nicht vorab verbrauchen.
async function einladungsLink(supa: any, email: string): Promise<string | null> {
  const { data, error } = await supa.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo: APP_URL } });
  const aktion = data?.properties?.action_link;
  if (error || !aktion) { logFehler("Einladungslink", error || "kein Link"); return null; }
  return APP_URL + "einladung.html#" + encodeURIComponent(aktion);
}

async function sendEmail(supa: any, to: string, subject: string, html: string): Promise<boolean> {
  try {
    const { data: key, error } = await supa.rpc("get_decrypted_secret", { secret_name: "resend_api_key" });
    if (error || !key) { console.warn("[admin-create-account] Kein Resend-Key, Einladung nicht gesendet."); return false; }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: ABSENDER, to: [to], subject, html }),
    });
    // Nur der Status ins Protokoll: die Antwort von Resend kann den Empfänger enthalten
    if (!res.ok) console.warn("[admin-create-account] Resend Fehler, Status", res.status);
    return res.ok;
  } catch (e) {
    logFehler("E-Mail-Versand", e);
    return false;
  }
}

function einladungsHtml(name: string, rolle: string, link: string, vonName: string): string {
  const vorname = esc(String(name || "").trim().split(" ")[0] || "");
  const knopf = `display:inline-block;background:#3a7350;color:#fff;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:10px;font-size:16px;`;
  const schritt = `margin:22px 0 6px;font-size:16px;font-weight:700;color:#2a2a24;`;
  const istBuero = rolle === "buero", istLeitung = rolle === "fahrschule_admin";
  const geraete = istBuero || istLeitung
    ? `<p style="${schritt}">2. Einmal in der Kompass-App anmelden</p>
       <p>Öffne <a href="${APP_URL}" style="color:#3a7350;">${APP_URL}</a>, melde dich mit deiner E-Mail und dem neuen Passwort an und bestätige die Nutzungsbedingungen. Das musst du nur einmal tun. Danach geht die Büro-Seite.</p>
       <p style="${schritt}">3. Büro-Seite öffnen</p>
       <p>Die Büro-Seite ist für den PC gemacht. Öffne diese Adresse im Browser und melde dich an:</p>
       <p><a href="${APP_URL}buero.html" style="color:#3a7350;">${APP_URL}buero.html</a></p>
       ${istBuero ? `<p>Dann wählst du deinen Namen und legst eine eigene 4-stellige PIN fest. Dafür muss Serband oder Murat vorher bei dir „PIN freigeben“ drücken. Du hast danach 24 Stunden Zeit.</p>` : ""}
       <p style="font-size:14px;color:#5a5a50;">Tipp: Im Browser kannst du die Seite als App installieren (Symbol in der Adresszeile oder Menü „App installieren“).</p>`
    : `<p style="${schritt}">2. App aufs Handy legen</p>
       <p><b>Android (Chrome):</b> Öffne <a href="${APP_URL}" style="color:#3a7350;">${APP_URL}</a>, tippe oben rechts auf die drei Punkte und dann auf „App installieren“.<br>
       <b>iPhone (Safari):</b> Öffne die Adresse, tippe auf das Teilen-Symbol und dann auf „Zum Home-Bildschirm“.</p>
       <p style="font-size:14px;color:#5a5a50;">Bei Samsung bitte Chrome nehmen, nicht „Samsung Internet“.</p>`;
  return `<div style="font-family:-apple-system,Arial,sans-serif;max-width:520px;margin:0 auto;padding:22px;background:#f3f1e9;color:#2a2a24;line-height:1.5;">
    <h2 style="color:#3a7350;margin:0 0 14px;">Willkommen im Fahrlehrer-Kompass</h2>
    <p>Hallo ${vorname},</p>
    <p>${esc(vonName || "Die Fahrschul-Leitung")} hat für dich einen Zugang angelegt. So geht es los:</p>
    <p style="${schritt}">1. Passwort festlegen</p>
    <p><a href="${esc(link)}" style="${knopf}">Passwort festlegen</a></p>
    <p style="font-size:14px;color:#5a5a50;">Der Link funktioniert nur einmal und nur eine begrenzte Zeit. Ist er abgelaufen, tippe in der Anmeldung auf „Passwort vergessen?“ und gib diese E-Mail-Adresse ein. Das Festlegen des Passworts meldet dich gleich an.</p>
    ${geraete}
    <p style="font-size:12.5px;color:#8a8a80;margin-top:26px;">Diese Mail ging nur an dich. Wenn du sie nicht erwartet hast, antworte bitte nicht darauf, sondern sag der Fahrschul-Leitung Bescheid.</p>
  </div>`;
}

// Höchstens EINLADUNGEN_JE_TAG Einladungen je Zugang und Tag (Berliner Datum). Gemerkt im Anmeldekonto (app_metadata, nur der
// Server schreibt dort), damit keine neue Tabelle nötig ist. Liefert die heutigen Zeitpunkte oder null (dann lieber nicht senden).
async function einladungenHeute(supa: any, userId: string): Promise<string[] | null> {
  const { data, error } = await supa.auth.admin.getUserById(userId);
  if (error || !data?.user) { logFehler("Einladungen lesen", error || "kein Konto"); return null; }
  const liste = data.user.app_metadata?.einladungen;
  const heute = berlinJetzt().datum;
  return (Array.isArray(liste) ? liste : []).filter((t: unknown) => typeof t === "string" && !isNaN(Date.parse(t)) && berlinJetzt(new Date(t)).datum === heute);
}

type Einladung = "gesendet" | "grenze" | "fehler";
async function sendeEinladung(supa: any, userId: string, email: string, name: string, rolle: string, vonName: string): Promise<Einladung> {
  const bisher = await einladungenHeute(supa, userId);
  if (!bisher) return "fehler";
  if (bisher.length >= EINLADUNGEN_JE_TAG) return "grenze";
  const link = await einladungsLink(supa, email);
  if (!link) return "fehler";
  if (!(await sendEmail(supa, email, "Dein Zugang zum Fahrlehrer-Kompass", einladungsHtml(name, rolle, link, vonName)))) return "fehler";
  const { error } = await supa.auth.admin.updateUserById(userId, { app_metadata: { einladungen: [...bisher, new Date().toISOString()] } });
  if (error) logFehler("Einladung merken", error);
  return "gesendet";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const body = await req.json();
    const { action, requester_token } = body;
    if (!requester_token) return json({ error: "Nicht angemeldet" }, 401);

    const supa = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!);

    const { data: userData, error: userErr } = await supa.auth.getUser(requester_token);
    if (userErr || !userData?.user) return json({ error: "Anmeldung abgelaufen. Bitte neu anmelden." }, 401);
    const { data: requesterProfile, error: profErr } = await supa.from("profiles").select("id, rolle, fahrschule_id, aktiv, name").eq("id", userData.user.id).maybeSingle();
    if (profErr) { logFehler("Profil lesen", profErr); return json({ error: NOCHMAL }, 500); }
    if (!requesterProfile || !requesterProfile.aktiv) return json({ error: "Kein aktiver Zugang" }, 403);

    const isSuperAdmin = requesterProfile.rolle === "super_admin";
    const isFahrschuleAdmin = requesterProfile.rolle === "fahrschule_admin";

    // Gemeinsames Büro-Konto: Büro-Person mit Verwalten-Recht (PIN-Sitzung) darf Fahrlehrer anlegen
    let isBueroVerwalter = false;
    let bueroPersonName: string | null = null;
    if (requesterProfile.rolle === "buero" && typeof body.buero_sitzung === "string" && body.buero_sitzung.length >= 32) {
      const hash = await sha256Hex(body.buero_sitzung);
      const { data: sitzung } = await supa.from("buero_sitzungen").select("person_id, fahrschule_id, user_id, laeuft_ab, nur_pin_aendern").eq("token_hash", hash).maybeSingle();
      if (sitzung && sitzung.user_id === requesterProfile.id && !sitzung.nur_pin_aendern && new Date(sitzung.laeuft_ab) > new Date() && sitzung.fahrschule_id === requesterProfile.fahrschule_id) {
        const { data: person } = await supa.from("buero_personen").select("aktiv, darf_verwalten, name").eq("id", sitzung.person_id).maybeSingle();
        isBueroVerwalter = !!(person && person.aktiv && person.darf_verwalten);
        if (isBueroVerwalter) bueroPersonName = person?.name || null;
      }
    }
    const vonName = bueroPersonName || requesterProfile.name || "Die Fahrschul-Leitung";

    if (action === "create_account") {
      const { name, rolle, fahrschule_id } = body;
      const ohneApp = body.ohne_app === true;
      let email = body.email;
      if (!rolle) return json({ error: "rolle erforderlich" }, 400);
      if (ohneApp && rolle !== "fahrlehrer") return json({ error: "Ohne App geht nur bei Fahrlehrern" }, 400);
      if (ohneApp && !(name && String(name).trim())) return json({ error: "Bitte einen Namen eintragen" }, 400);
      if (ohneApp) email = `ohne-app-${crypto.randomUUID()}@ohne-app.invalid`;
      if (!email) return json({ error: "email und rolle erforderlich" }, 400);
      const erlaubteRollenFuerFsAdmin = ["fahrlehrer", "buero"];

      let zielFahrschuleId = fahrschule_id;
      if (isSuperAdmin) {
        if (!zielFahrschuleId) return json({ error: "fahrschule_id erforderlich" }, 400);
      } else if (isFahrschuleAdmin) {
        if (!erlaubteRollenFuerFsAdmin.includes(rolle)) return json({ error: "Fahrschule-Admins duerfen nur Fahrlehrer oder Buero-Zugaenge anlegen" }, 403);
        zielFahrschuleId = requesterProfile.fahrschule_id;
      } else if (isBueroVerwalter) {
        if (rolle !== "fahrlehrer") return json({ error: "Das Büro darf nur Fahrlehrer anlegen" }, 403);
        zielFahrschuleId = requesterProfile.fahrschule_id;
      } else {
        return json({ error: "Keine Berechtigung" }, 403);
      }

      // Ohne App: langes Zufallspasswort, das niemand erfährt (Anmeldung ist so nicht möglich)
      const passwort = randomPassword(ohneApp ? 32 : 12);
      const { data: neuerUser, error: createErr } = await supa.auth.admin.createUser({
        email, password: passwort, email_confirm: true,
      });
      if (createErr || !neuerUser?.user) {
        const schonDa = /already|registered|exists/i.test(createErr?.message || "");
        if (!schonDa) logFehler("Konto anlegen", createErr || "kein Konto");
        return json({ error: schonDa ? "Diese E-Mail hat schon einen Zugang." : "Der Zugang konnte nicht angelegt werden. Bitte noch einmal versuchen." }, schonDa ? 409 : 500);
      }

      // Der Datenbank-Trigger handle_new_user legt beim Anlegen sofort ein Standard-Profil an (Rolle Fahrlehrer,
      // ohne Fahrschule). Ein Ändern verhindert profil_schutz, deshalb wird es gelöscht und richtig neu angelegt.
      await supa.from("profiles").delete().eq("id", neuerUser.user.id);
      const { error: profilErr } = await supa.from("profiles").insert({
        id: neuerUser.user.id, email, name: name || null, rolle, fahrschule_id: zielFahrschuleId, aktiv: true,
        ohne_app: ohneApp, klassen: klassenListe(body.klassen),
      });
      if (profilErr) {
        // Kein halbes Konto zurücklassen: ohne Profil wäre die Anmeldung ein Fahrlehrer ohne Fahrschule
        await supa.auth.admin.deleteUser(neuerUser.user.id).catch(() => {});
        logFehler("Profil anlegen", profilErr);
        return json({ error: "Der Zugang konnte nicht angelegt werden. Bitte noch einmal versuchen." }, 500);
      }

      if (ohneApp) return json({ ohne_app: true, id: neuerUser.user.id, rolle, fahrschule_id: zielFahrschuleId });

      // Einladung per E-Mail (nur wenn die App das ausdrücklich will). Klappt der Versand, bleibt das
      // Passwort unbekannt: die Person legt sich selbst eines fest. Sonst bekommt die Verwaltung es angezeigt.
      const mailGesendet = body.einladung_senden === true && (await sendeEinladung(supa, neuerUser.user.id, email, name || "", rolle, vonName)) === "gesendet";
      if (mailGesendet) return json({ email, rolle, fahrschule_id: zielFahrschuleId, mail_gesendet: true });
      return json({ email, passwort, rolle, fahrschule_id: zielFahrschuleId, mail_gesendet: false });
    }

    if (action === "reset_password") {
      const { target_user_id } = body;
      if (!target_user_id) return json({ error: "target_user_id erforderlich" }, 400);

      const { data: zielProfil } = await supa.from("profiles").select("id, rolle, fahrschule_id, ohne_app").eq("id", target_user_id).maybeSingle();
      if (!zielProfil) return json({ error: "Zugang nicht gefunden" }, 404);
      if (zielProfil.ohne_app) return json({ error: "Dieser Fahrlehrer hat keinen App-Zugang" }, 400);

      // W45: wie send_invite – ohne eigene Fahrschule nie (vorher galt null === null als „gleiche Fahrschule“)
      const gleicheSchule = !!requesterProfile.fahrschule_id && zielProfil.fahrschule_id === requesterProfile.fahrschule_id;
      const darfAendern = isSuperAdmin || (isFahrschuleAdmin && ["fahrlehrer", "buero"].includes(zielProfil.rolle) && gleicheSchule);
      if (!darfAendern) return json({ error: "Keine Berechtigung" }, 403);

      const neuesPasswort = randomPassword();
      const { error: pwErr } = await supa.auth.admin.updateUserById(target_user_id, { password: neuesPasswort });
      if (pwErr) { logFehler("Passwort setzen", pwErr); return json({ error: "Das neue Passwort konnte nicht gesetzt werden. Bitte noch einmal versuchen." }, 500); }

      return json({ passwort: neuesPasswort });
    }

    if (action === "send_invite") {
      const { target_user_id } = body;
      if (!target_user_id) return json({ error: "target_user_id erforderlich" }, 400);

      const { data: zielProfil } = await supa.from("profiles").select("id, rolle, fahrschule_id, ohne_app, email, name, aktiv").eq("id", target_user_id).maybeSingle();
      if (!zielProfil) return json({ error: "Zugang nicht gefunden" }, 404);
      if (zielProfil.ohne_app || !zielProfil.email) return json({ error: "Dieser Zugang hat keine E-Mail-Adresse" }, 400);
      if (zielProfil.rolle === "super_admin") return json({ error: "Für den Super-Admin gibt es keine Einladung" }, 403);
      if (!zielProfil.aktiv) return json({ error: "Dieser Zugang ist gesperrt" }, 400);

      const gleicheSchule = !!requesterProfile.fahrschule_id && zielProfil.fahrschule_id === requesterProfile.fahrschule_id;
      const darf = isSuperAdmin
        || (isFahrschuleAdmin && ["fahrlehrer", "buero"].includes(zielProfil.rolle) && gleicheSchule)
        || (isBueroVerwalter && zielProfil.rolle === "fahrlehrer" && gleicheSchule);
      if (!darf) return json({ error: "Keine Berechtigung" }, 403);

      const ergebnis = await sendeEinladung(supa, zielProfil.id, zielProfil.email, zielProfil.name || "", zielProfil.rolle, vonName);
      if (ergebnis === "grenze") return json({ error: "An diesen Zugang gingen heute schon " + EINLADUNGEN_JE_TAG + " Einladungen. Bitte morgen wieder oder stattdessen ein neues Passwort erzeugen." }, 429);
      if (ergebnis !== "gesendet") return json({ error: "Die E-Mail konnte nicht verschickt werden. Bitte stattdessen ein neues Passwort erzeugen und weitergeben." }, 502);
      return json({ ok: true, email: zielProfil.email });
    }

    // ---------- Zugang bearbeiten / löschen (Fahrlehrer, Büro; Leitung nur Super-Admin) ----------
    if (action === "update_account" || action === "delete_account" || action === "check_delete") {
      const { target_user_id } = body;
      if (!target_user_id || typeof target_user_id !== "string") return json({ error: "target_user_id erforderlich" }, 400);
      const { data: ziel } = await supa.from("profiles").select("id, rolle, fahrschule_id, ohne_app, aktiv, name, email, klassen, fahrlehrerlaubnis, slug, faehrt_selbst").eq("id", target_user_id).maybeSingle();
      // Für Nicht-Betreiber sehen fremde und nicht vorhandene Zugänge gleich aus (keine Rückschlüsse auf andere Fahrschulen)
      if (!ziel) return isSuperAdmin ? json({ error: "Zugang nicht gefunden" }, 404) : json({ error: "Keine Berechtigung" }, 403);
      const wer = { requester: requesterProfile, isSuperAdmin, isFahrschuleAdmin, isBueroVerwalter };
      const verboten = darfVerwalten(wer, ziel);
      if (verboten) return json({ error: verboten }, 403);

      // Was hängt noch an diesem Fahrlehrer? (Schüler, künftige Termine ohne Blocker, geplante Prüfungen)
      const offenBeiFahrlehrer = async () => {
        const jetzt = berlinJetzt();
        const [sch, ter, pt, kp, pb] = await Promise.all([
          // Schüler im Archiv (inaktiv_seit gesetzt) sind fertig und bleiben beim bisherigen Fahrlehrer – sie blockieren nicht
          supa.from("schueler").select("id", { count: "exact", head: true }).eq("fahrlehrer_id", ziel.id).neq("status", "geloescht").is("inaktiv_seit", null),
          supa.from("kalender_termine").select("id, datum, bis, art").eq("fahrlehrer_id", ziel.id).eq("geloescht", false).gte("datum", jetzt.datum).limit(5000),
          supa.from("pruefungstermine").select("id", { count: "exact", head: true }).eq("fahrlehrer_id", ziel.id).eq("status", "geplant").gte("datum", jetzt.datum),
          supa.from("kalender_pruefungen").select("id, result").eq("fahrlehrer_id", ziel.id).eq("geloescht", false).gte("datum", jetzt.datum).limit(1000),
          // Online-Buchungen, die noch nicht im Kalender stehen (sonst gingen sie beim Löschen unter)
          supa.from("public_bookings").select("id", { count: "exact", head: true }).eq("fahrlehrer_id", ziel.id).eq("merged", false).eq("status", "bestaetigt").gte("datum", jetzt.datum),
        ]);
        const fehler = sch.error || ter.error || pt.error || kp.error || pb.error;
        if (fehler) { logFehler("Offenes prüfen", fehler); throw new Error("Prüfung fehlgeschlagen"); }
        const kommend = (ter.data || []).filter((t: any) => terminKommtNoch(t, jetzt));
        return {
          offen: { schueler: sch.count || 0, termine: kommend.filter((t: any) => t.art !== "block").length + (pb.count || 0), pruefungen: (pt.count || 0) + (kp.data || []).filter((x: any) => !x.result).length },
          bloecke: kommend.filter((t: any) => t.art === "block").map((t: any) => t.id as string),
        };
      };

      if (action === "update_account") {
        const aend = pruefeAenderung(wer, ziel, { name: body.name, klassen: body.klassen, rolle: body.rolle, email: body.email, faehrt_selbst: body.faehrt_selbst });
        if (aend.fehler) return json({ error: aend.fehler }, aend.status || 400);
        if (!Object.keys(aend.profil).length) return json({ ok: true, geaendert: false });
        if (aend.rolleWeg) {
          const { offen } = await offenBeiFahrlehrer();
          const grund = uebergabeNoetig(offen, ziel.name || "");
          if (grund) return json({ error: grund.replace("dann noch einmal löschen", "dann die Rolle ändern"), offen }, 409);
        }
        if (aend.neueEmail) {
          // Ohne App → mit App: echte E-Mail ins Anmeldekonto, damit die Einladung ankommt
          const { error: mailErr } = await supa.auth.admin.updateUserById(ziel.id, { email: aend.neueEmail, email_confirm: true });
          if (mailErr) {
            const schonDa = /already|registered|exists/i.test(mailErr.message || "");
            if (!schonDa) logFehler("E-Mail ändern", mailErr);
            return json({ error: schonDa ? "Diese E-Mail hat schon einen Zugang." : "Die E-Mail-Adresse konnte nicht geändert werden. Bitte noch einmal versuchen." }, schonDa ? 409 : 500);
          }
        }
        const profilNeu: Record<string, unknown> = { ...aend.profil };
        const rolleDanach = String(aend.profil.rolle || ziel.rolle);
        const faehrtDanach = aend.profil.faehrt_selbst !== undefined ? aend.profil.faehrt_selbst : ziel.faehrt_selbst;
        if (!unterrichtet(rolleDanach, faehrtDanach)) profilNeu.slug = null; // Buchungslink gilt nur für Fahrlehrer
        const { error: upErr } = await supa.from("profiles").update(profilNeu).eq("id", ziel.id);
        if (upErr) {
          // Anmeldekonto nicht halb umgestellt lassen (sonst scheitert ein zweiter Versuch an „schon einen Zugang“)
          if (aend.neueEmail && ziel.email) await supa.auth.admin.updateUserById(ziel.id, { email: ziel.email, email_confirm: true }).catch(() => {});
          logFehler("Profil ändern", upErr);
          return json({ error: "Nicht gespeichert. Bitte noch einmal versuchen." }, 500);
        }
        if (aend.rolleWeg) {
          // Nachprüfung: wurde während des Wechsels ein Schüler oder Termin zugeteilt, Rolle zurück
          const { offen: nachher } = await offenBeiFahrlehrer();
          const grund2 = uebergabeNoetig(nachher, ziel.name || "");
          if (grund2) {
            const zurueck: Record<string, unknown> = { rolle: ziel.rolle, slug: ziel.slug ?? null, faehrt_selbst: ziel.faehrt_selbst === true };
            if (aend.neueEmail) { zurueck.email = ziel.email; zurueck.ohne_app = ziel.ohne_app === true; }
            await supa.from("profiles").update(zurueck).eq("id", ziel.id);
            if (aend.neueEmail && ziel.email) await supa.auth.admin.updateUserById(ziel.id, { email: ziel.email, email_confirm: true }).catch(() => {});
            return json({ error: grund2.replace("dann noch einmal löschen", "dann die Rolle ändern"), offen: nachher }, 409);
          }
        }
        // A2: Wechselt ein Büro-Konto die Rolle, gelten seine PIN-Sitzungen nicht mehr
        if (aend.profil.rolle && ziel.rolle === "buero") await supa.from("buero_sitzungen").delete().eq("user_id", ziel.id);
        if (typeof aend.profil.name === "string" && ziel.name && ziel.fahrschule_id) {
          // Urlaub und Schichtplan merken sich den Namen als Text: mit umbenennen (Urlaub greift seit W14 über fahrlehrer_id, der Name ist dort nur Anzeige)
          for (const tabelle of ["fahrschule_urlaub", "fahrschule_schichten"]) {
            const { error: nErr } = await supa.from(tabelle).update({ mitarbeiter_name: aend.profil.name }).eq("fahrschule_id", ziel.fahrschule_id).ilike("mitarbeiter_name", likeGenau(ziel.name));
            if (nErr) logFehler("Name in " + tabelle + " anpassen", nErr);
          }
        }
        if (!aend.neueEmail) return json({ ok: true, geaendert: true });
        const rolleNeu = String(aend.profil.rolle || ziel.rolle);
        const mailGesendet = body.einladung_senden === true && (await sendeEinladung(supa, ziel.id, aend.neueEmail, String(aend.profil.name || ziel.name || ""), rolleNeu, vonName)) === "gesendet";
        if (mailGesendet) return json({ ok: true, geaendert: true, email: aend.neueEmail, mail_gesendet: true });
        const passwort = randomPassword();
        const { error: pwErr } = await supa.auth.admin.updateUserById(ziel.id, { password: passwort });
        if (pwErr) return json({ ok: true, geaendert: true, email: aend.neueEmail, mail_gesendet: false, hinweis: "Bitte „Neues Passwort“ drücken." });
        return json({ ok: true, geaendert: true, email: aend.neueEmail, mail_gesendet: false, passwort });
      }

      // Löschen: nur wenn nichts mehr offen ist. Sonst klar sagen, was noch übergeben werden muss.
      const { offen, bloecke } = await offenBeiFahrlehrer();
      const grund = uebergabeNoetig(offen, ziel.name || "");
      if (action === "check_delete") return json({ ok: !grund, offen, hinweis: grund });
      if (grund) return json({ error: grund, offen }, 409);

      // Der Zugang bleibt als Eintrag erhalten (Name für Verlauf, Fahrstunden, Fahrcheck, Provisionen),
      // fällt aber aus allen Listen, kann sich nicht mehr anmelden und gibt die E-Mail-Adresse wieder frei.
      // Reihenfolge: erst das Anmeldekonto sperren (dann ist die Person sicher draußen), dann das Profil.
      const ersatz = platzhalterEmail(ziel.id);
      // Echte E-Mail aus dem Anmeldekonto (alte Profile haben teils keine), damit ein Zurückdrehen sie sicher wiederherstellt.
      // Kein neues Passwort: Die Sperre reicht, und beim Zurückdrehen bliebe sonst ein unbekanntes Passwort zurück.
      const { data: authAlt } = await supa.auth.admin.getUserById(ziel.id);
      const alteMail = authAlt?.user?.email || ziel.email;
      const { error: authErr } = await supa.auth.admin.updateUserById(ziel.id, { email: ersatz, email_confirm: true, ban_duration: "876000h" });
      if (authErr) { logFehler("Konto sperren", authErr); return json({ error: "Nicht gelöscht: Das Anmeldekonto ließ sich nicht sperren. Bitte noch einmal versuchen." }, 500); }
      const authZurueck = () => supa.auth.admin.updateUserById(ziel.id, { ...(alteMail ? { email: alteMail, email_confirm: true } : {}), ban_duration: "none" }).catch(() => {});
      const { error: delErr } = await supa.from("profiles").update({ rolle: ROLLE_ENTFERNT, aktiv: false, email: ersatz, slug: null }).eq("id", ziel.id);
      if (delErr) { logFehler("Profil entfernen", delErr); await authZurueck(); return json({ error: "Nicht gelöscht. Bitte noch einmal versuchen." }, 500); }
      // Nachprüfung: wurde in der Zwischenzeit doch etwas zugeteilt, alles zurück
      const { offen: nachher } = await offenBeiFahrlehrer();
      const grund2 = uebergabeNoetig(nachher, ziel.name || "");
      if (grund2) {
        await supa.from("profiles").update({ rolle: ziel.rolle, aktiv: ziel.aktiv !== false, email: ziel.email, slug: ziel.slug ?? null }).eq("id", ziel.id);
        await authZurueck();
        return json({ error: grund2, offen: nachher }, 409);
      }
      const hinweise: string[] = [];
      if (bloecke.length) {
        // Künftige Blocker (Urlaub, Pause) des Gelöschten haben keinen Sinn mehr und stünden sonst ohne Fahrlehrer im Kalender
        await supa.from("kalender_termine").update({ geloescht: true, aktualisiert_am: new Date().toISOString() }).in("id", bloecke);
      }
      await supa.from("push_subscriptions").delete().eq("user_id", ziel.id);
      await supa.from("buero_sitzungen").delete().eq("user_id", ziel.id); // PIN-Sitzungen eines gelöschten Büro-Kontos enden sofort
      return json({ ok: true, geloescht: true, hinweis: hinweise.join(" ") || undefined });
    }

    return json({ error: "Unbekannte Aktion" }, 400);
  } catch (e) {
    logFehler("unerwartet", e);
    return json({ error: NOCHMAL }, 500);
  }
});
