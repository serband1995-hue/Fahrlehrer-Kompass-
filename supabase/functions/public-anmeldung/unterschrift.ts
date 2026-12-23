// Ausbildungsvertrag am Handy unterschreiben (Runde 4, C2). Aktionen av_laden, av_ansehen, av_unterschreiben, av_kopie, av_widerruf (ohne Login, mit Link),
// av_pdf und av_ablegen (Büro). Datenbank: Migration 20261223_r4_c_02_unterschrift.sql.
// Regeln: Der Link (Token) wird nie protokolliert, sein Hash nie ausgegeben, keine IP gespeichert. Nach der eigenen Unterschrift gibt der Link keine Vertragsdaten mehr her.
// Die Prüfsumme ist SHA-256 des PDF ohne Unterschriften, genau so wie angezeigt. Dieses PDF liegt ab der ersten Unterschrift im Speicher (Beweis).
import { baueDokument, jpegInfo } from "./pdf.ts";
import { behoerdeDok, euro, fehlt, leseBehoerde, leseVertrag, summe, vertragDok, vertragOhneUnterschrift, VERTRAG_FASSUNG, type Protokoll, type Signatur, type Vertrag } from "./ausbildungsvertrag.ts";
import { datumDE, zeitDE } from "./vertrag.ts";
import { jpegAusDataUrl, linkSchluesselOk, sauber } from "./regeln.ts";

export type Umgebung = {
  svc: () => any;
  json: (body: unknown, status?: number) => Response;
  base64: (b: Uint8Array) => string;
  buero: (req: Request) => Promise<{ id: string; rolle: string; fahrschule_id: string | null } | null>;
  entwurf: { quer: string; hinweis: string } | undefined; // gesetzt, solange der Vertragstext nicht freigegeben ist
  freigegeben: boolean;
};

export const SEITE = "https://serband1995-hue.github.io/Fahrlehrer-Kompass-/vertrag.html"; // feste Adresse (nie aus Origin oder Referer)
const ABSENDER_ADRESSE = "termine@fahr-akademie.info"; // wie public-booking und zahlungs-mail
const BUCKET = "schueler-dokumente";
const KOPIE_TAGE = 30, WIDERRUF_TAGE = 21;
const NICHT_UNTERSCHRIEBEN = "NOCH NICHT UNTERSCHRIEBEN";
const LINK_FEHLT = "Diesen Link gibt es nicht oder er ist nicht mehr gültig.";
const SCHIEF = "Da ist etwas schiefgelaufen. Bitte versuche es noch einmal.";
const ZU_TEXT = "Dieser Vertrag kann so nicht mehr unterschrieben werden. Bitte frage in der Fahrschule nach.";
const ALT_TEXT = "Der Vertragstext wurde inzwischen geändert. Bitte in der Fahrschule nachfragen.";

type Row = Record<string, any>;
const UUID = /^[0-9a-f-]{36}$/;
const MAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const mailOk = (m: unknown): m is string => typeof m === "string" && m.length <= 200 && MAIL.test(m);
const berlinTag = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
const plusTage = (tag: string, n: number) => new Date(Date.parse(tag + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const escHtml = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const personName = (v: Vertrag) => `${v.schueler.vorname} ${v.schueler.nachname}`.trim();
const dateiTeil = (t: string) => t.replace(/[^\p{L}\p{N} .-]+/gu, "").trim();
const vertragsName = (v: Vertrag) => `Ausbildungsvertrag ${dateiTeil(`${v.schueler.nachname} ${v.schueler.vorname}`)}.pdf`;

async function sha256(b: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", b));
  return Array.from(h, (x) => x.toString(16).padStart(2, "0")).join("");
}
// Datenbankfehler nie als „gibt es nicht“ werten
async function hole(q: any): Promise<any> { const { data, error } = await q; if (error) throw new Error("lesen"); return data; }

// ---------- Vertrag und Link ----------
async function zuToken(u: Umgebung, token: unknown): Promise<{ hash: string; zeile: Row; v: Row } | null> {
  if (!linkSchluesselOk(token)) return null;
  const hash = await sha256(new TextEncoder().encode(token));
  const zeile = await hole(u.svc().from("vertrag_unterschriften").select("*").eq("link_hash", hash).maybeSingle());
  if (!zeile || zeile.rolle === "fahrschule") return null;
  const v = await hole(u.svc().from("ausbildungsvertraege").select("*").eq("id", zeile.vertrag_id).maybeSingle());
  return v ? { hash, zeile, v } : null;
}
async function unterschriften(u: Umgebung, vertragId: string): Promise<Row[]> {
  const liste = await hole(u.svc().from("vertrag_unterschriften").select("*").eq("vertrag_id", vertragId)) as Row[];
  const rang: Record<string, number> = { fahrschule: 0, schueler: 1, eltern: 2 };
  return (liste || []).slice().sort((a, b) => rang[a.rolle] - rang[b.rolle] || a.nr - b.nr);
}
const andere = (liste: Row[], eigene: string) => liste.filter((x) => x.id !== eigene).map((x) => ({ name: x.name, rolle: x.rolle, da: !!x.am }));
const schuelerZeile = (u: Umgebung, v: Row) => hole(u.svc().from("schueler").select("id, fahrschule_id, status, inaktiv_seit").eq("id", v.schueler_id).maybeSingle());
const schuelerDa = (s: Row | null, v: Row) => !!s && s.fahrschule_id === v.fahrschule_id && s.status !== "geloescht";

// Das PDF ohne Unterschriften mit Prüfsumme. null = so nicht (mehr) herstellbar: Textfassung geändert, Angaben fehlen oder es passt nicht zur schon gespeicherten Prüfsumme.
async function kern(u: Umgebung, row: Row): Promise<{ v: Vertrag; bytes: Uint8Array; summe: string } | null> {
  if (row.fassung !== VERTRAG_FASSUNG) return null;
  const v = leseVertrag(row.inhalt);
  if (fehlt(v).length) return null;
  const bytes = baueDokument(vertragOhneUnterschrift(v, u.entwurf));
  const s = await sha256(bytes);
  return row.pruefsumme && row.pruefsumme !== s ? null : { v, bytes, summe: s };
}
const kernPfad = (row: Row) => `${row.fahrschule_id}/${row.schueler_id}/${row.id}-ohne-unterschrift.pdf`;
async function dateiIst(u: Umgebung, pfad: string, summeSoll: string): Promise<boolean> {
  const { data, error } = await u.svc().storage.from(BUCKET).download(pfad);
  return !error && !!data && await sha256(new Uint8Array(await data.arrayBuffer())) === summeSoll;
}
// Beweisstück ablegen, BEVOR gespeichert wird. Ohne Ablage keine Unterschrift.
async function kernAblegen(u: Umgebung, row: Row, k: { bytes: Uint8Array; summe: string }): Promise<boolean> {
  // Solange noch niemand unterschrieben hat (keine Prüfsumme), darf ein Rest eines gescheiterten Versuchs überschrieben werden
  const up = await u.svc().storage.from(BUCKET).upload(kernPfad(row), k.bytes, { contentType: "application/pdf", upsert: !row.pruefsumme });
  return !up.error || await dateiIst(u, kernPfad(row), k.summe);
}

// ---------- Fertiges PDF ----------
function bildBytes(dataUrl: unknown): Uint8Array {
  // Die Datenbank erlaubt 400000 Zeichen (Büro-Unterschrift), darum hier nicht die engere Grenze der Seite
  const b64 = typeof dataUrl === "string" ? dataUrl.slice(dataUrl.indexOf(",") + 1) : "";
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}
const letzteUnterschrift = (liste: Row[]) => Math.max(...liste.map((x) => (x.am ? Date.parse(x.am) : 0)));
// Gleicher Stand → gleiche Bytes: auch die Zeile zur E-Mail hängt nur am Vertrag, nicht daran, ob schon gesendet wurde
function fertigBauen(u: Umgebung, row: Row, liste: Row[]): Uint8Array {
  const v = leseVertrag(row.inhalt);
  const sig: Signatur[] = liste.map((x) => ({
    rolle: x.rolle, name: x.name, zeitIso: x.am, jpeg: bildBytes(x.bild), sofort: x.sofort_beginn === true,
    weg: x.rolle === "fahrschule" ? "Im Büro" : row.weg === "online" ? "Eigener Link" : "In der Fahrschule am Gerät",
  }));
  const p: Protokoll = { pruefsumme: row.pruefsumme, sig, kopie_an: mailOk(v.schueler.email) ? `wird gesendet an ${v.schueler.email}` : "keine E-Mail-Adresse hinterlegt" };
  return baueDokument(vertragDok(v, p, u.entwurf));
}
// Das fertige PDF: zuerst das abgelegte (das ist das Original, auch nach späteren Änderungen am Text), sonst neu gebaut. null = nicht mehr herstellbar.
async function fertigesPdf(u: Umgebung, row: Row): Promise<Uint8Array | null> {
  if (row.dokument_id) {
    const d = await hole(u.svc().from("schueler_dokumente").select("pfad, geloescht_am").eq("id", row.dokument_id).maybeSingle());
    if (d && !d.geloescht_am) {
      const { data, error } = await u.svc().storage.from(BUCKET).download(d.pfad);
      const b = !error && data ? new Uint8Array(await data.arrayBuffer()) : null;
      if (b && (!row.pdf_summe || await sha256(b) === row.pdf_summe)) return b; // ausgetauscht oder beschädigt: aus den gespeicherten Unterschriften neu bauen
    }
  }
  if (!await kern(u, row)) return null;
  const liste = await unterschriften(u, row.id);
  if (!liste.length || !liste.every((x) => x.bild)) return null;
  const neu = fertigBauen(u, row, liste);
  return !row.pdf_summe || await sha256(neu) === row.pdf_summe ? neu : null;
}

/* Fertiges PDF bei den Schüler-Dokumenten ablegen (art='vertrag'), nie doppelt: Nummer und Pfad sind fest aus dem Vertrag abgeleitet,
   zwei gleichzeitige Aufrufe treffen auf dieselbe Nummer, und die gibt es nur einmal. dokument_id wird erst NACH dem Eintragen gesetzt. */
async function ablegen(u: Umgebung, vertragId: string, userId: string | null): Promise<{ ok: boolean; grund?: string; dokument_id?: string }> {
  const supa = u.svc();
  const row = await hole(supa.from("ausbildungsvertraege").select("*").eq("id", vertragId).maybeSingle()) as Row | null;
  if (!row || row.status !== "unterschrieben") return { ok: false, grund: "nicht_unterschrieben" };
  if (!schuelerDa(await schuelerZeile(u, row), row)) return { ok: false, grund: "kein_schueler" };
  const dok = (id: string) => hole(supa.from("schueler_dokumente").select("id, geloescht_am").eq("id", id).maybeSingle());
  let id: string = row.id;
  if (row.dokument_id) {
    const d = await dok(row.dokument_id);
    if (d && !d.geloescht_am) return { ok: true, dokument_id: d.id };
    const h = await sha256(new TextEncoder().encode(row.id + ":" + row.dokument_id)); // im Papierkorb oder gelöscht: nächste feste Nummer
    id = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
  }
  const liste = await unterschriften(u, row.id);
  const bytes = await kern(u, row) && liste.every((x) => x.bild) ? fertigBauen(u, row, liste) : null, summeNeu = bytes && await sha256(bytes);
  const merken = async () => { const r = await supa.from("ausbildungsvertraege").update({ dokument_id: id, ...(summeNeu && !row.pdf_summe ? { pdf_summe: summeNeu } : {}) }).eq("id", row.id); if (r.error) throw new Error("merken"); };
  if (await dok(id)) { await merken(); return { ok: true, dokument_id: id }; }
  if (!bytes || (row.pdf_summe && row.pdf_summe !== summeNeu)) return { ok: false, grund: "fassung" };
  const pfad = `${row.fahrschule_id}/${row.schueler_id}/${id}.pdf`;
  const up = await supa.storage.from(BUCKET).upload(pfad, bytes, { contentType: "application/pdf", upsert: false });
  if (up.error && !await dateiIst(u, pfad, summeNeu!)) return { ok: false, grund: "ablage_fehlt" };
  const ins = await supa.from("schueler_dokumente").insert({
    id, fahrschule_id: row.fahrschule_id, schueler_id: row.schueler_id, art: "vertrag", dateiname: vertragsName(leseVertrag(row.inhalt)), mime: "application/pdf",
    groesse: bytes.length, pfad, erstellt_von: userId,
  });
  // Die Datei bleibt liegen: ein gleichzeitiger Aufruf kann denselben Pfad gerade eintragen, ein neuer Versuch nutzt sie weiter
  if (ins.error && !await dok(id)) return { ok: false, grund: "ablage_fehlt" };
  await merken();
  return { ok: true, dokument_id: id };
}

// ---------- E-Mail ----------
// Die Antwort von Resend bleibt hier (nie an den Browser)
async function sende(u: Umgebung, mail: Record<string, unknown>): Promise<boolean> {
  try {
    const { data: key, error } = await u.svc().rpc("get_decrypted_secret", { secret_name: "resend_api_key" });
    if (error || !key) { console.warn("Vertrag-Mail: kein Schlüssel"); return false; }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(mail),
    });
    if (!res.ok) console.warn("Vertrag-Mail: Resend", res.status);
    return res.ok;
  } catch (_e) { console.warn("Vertrag-Mail: Versand fehlgeschlagen"); return false; }
}
const absender = (fahrschule: string) => `${fahrschule.replace(/[^\p{L}\p{N} &.+-]+/gu, " ").replace(/ {2,}/g, " ").trim() || "Fahrschule"} <${ABSENDER_ADRESSE}>`;
const EIGENER_LINK = new RegExp(SEITE.replace(/[.?]/g, "\\$&") + "[?]u=[0-9a-f]+", "g"); // nur unser Link wird anklickbar, nie etwas aus Eingaben
function brief(absaetze: string[]): { html: string; text: string } {
  return { html: absaetze.map((a) => `<p>${escHtml(a).replace(EIGENER_LINK, '<a href="$&">$&</a>')}</p>`).join("\n"), text: absaetze.join("\n\n") };
}
// Kopie an die E-Mail aus dem Vertrag, höchstens einmal. link = der eigene Link der Schülerin / des Schülers (nur wenn sie oder er gerade selbst unterschreibt)
async function kopieSenden(u: Umgebung, vertragId: string, link: string | null): Promise<"gesendet" | "keine_adresse" | "fehler"> {
  const supa = u.svc();
  const row = await hole(supa.from("ausbildungsvertraege").select("*").eq("id", vertragId).maybeSingle()) as Row;
  const v = leseVertrag(row.inhalt), an = v.schueler.email;
  if (!mailOk(an)) { // merken, damit das Büro nicht dauernd „noch nicht verschickt“ sieht
    if (row.kopie_an == null) await supa.from("ausbildungsvertraege").update({ kopie_an: "" }).eq("id", row.id);
    return "keine_adresse";
  }
  if (row.kopie_an && row.kopie_am) return "gesendet";
  const bytes = await fertigesPdf(u, row);
  if (!bytes) return "fehler";
  // Platz belegen (atomar), damit zwei Aufrufe nie zwei Mails schicken; hängt ein Versuch länger als 5 Minuten, darf neu gesendet werden
  const jetzt = Date.now(), claim = supa.from("ausbildungsvertraege").update({ kopie_am: new Date(jetzt).toISOString() }).eq("id", row.id);
  const c = await (row.kopie_am ? claim.is("kopie_an", null).lt("kopie_am", new Date(jetzt - 300000).toISOString()) : claim.is("kopie_am", null)).select("id");
  if (c.error || !c.data || !c.data.length) return "fehler";
  const widerruf = row.weg !== "online" ? [] : [link
    ? `Vertrag widerrufen: ${link} (dort auf „Vertrag widerrufen“ tippen). Du kannst den Widerruf auch per E-Mail an die Fahrschule schicken.`
    : "Widerrufen kannst du über den Link, den du zum Unterschreiben bekommen hast, oder per E-Mail an die Fahrschule."];
  const ok = await sende(u, {
    from: absender(v.firma.name), to: [an], subject: "Dein Ausbildungsvertrag", ...(mailOk(v.firma.email) ? { reply_to: v.firma.email } : {}),
    ...brief([`Hallo ${v.schueler.vorname},`, `im Anhang ist dein unterschriebener Ausbildungsvertrag mit ${v.firma.name}. Bitte hebe ihn gut auf.`, ...(u.entwurf ? ["Achtung: Dieser Vertragstext ist noch ein Entwurf."] : []), ...widerruf, `Viele Grüße, ${v.firma.name}`]),
    attachments: [{ filename: vertragsName(v), content: u.base64(bytes), content_type: "application/pdf" }],
  });
  await supa.from("ausbildungsvertraege").update(ok ? { kopie_an: an } : { kopie_am: null }).eq("id", row.id);
  return ok ? "gesendet" : "fehler";
}
// Eingangsbestätigung an die Person, die widerruft. Erst wenn sie raus ist, wird sie als verschickt gemerkt; sonst lässt sie sich nachholen. fahrschule = auch die Fahrschule benachrichtigen (nur beim ersten Mal)
async function widerrufMails(u: Umgebung, row: Row, am: string, name: string, email: string, fahrschule: boolean): Promise<boolean> {
  const v = leseVertrag(row.inhalt), wann = zeitDE(am);
  const erklaerung = `„Ich widerrufe den Ausbildungsvertrag vom ${datumDE(v.datum)} mit ${v.firma.name}.“ Name: ${name}. E-Mail: ${email}.`;
  const ok = await sende(u, {
    from: absender(v.firma.name), to: [email], subject: "Eingang Ihres Widerrufs", ...(mailOk(v.firma.email) ? { reply_to: v.firma.email } : {}),
    ...brief([`Guten Tag ${name},`, `Ihr Widerruf ist am ${wann} eingegangen.`, `Ihre Erklärung: ${erklaerung}`, "Die Fahrschule meldet sich bei Ihnen. Bitte heben Sie diese E-Mail auf.", `Viele Grüße, ${v.firma.name}`]),
  });
  if (ok) { const r = await u.svc().from("ausbildungsvertraege").update({ widerruf_bestaetigt_am: new Date().toISOString() }).eq("id", row.id); if (r.error) console.warn("Widerruf: Bestätigung nicht gemerkt"); }
  if (fahrschule && mailOk(v.firma.email)) await sende(u, {
    from: absender(v.firma.name), to: [v.firma.email], reply_to: email, subject: "Widerruf eines Ausbildungsvertrags",
    ...brief([`Am ${wann} ist ein Widerruf eingegangen.`, `Vertrag von: ${personName(v)}`, `Erklärung: ${erklaerung}`, "Bitte prüfen und gegebenenfalls Geld zurückzahlen. In der App steht dazu eine Aufgabe beim Schüler."]),
  });
  return ok;
}

// ---------- Seite: Stand und Inhalt ----------
// Was es kostet: steht oben auf der Seite und noch einmal in der Übersicht direkt über dem Knopf
function kosten(v: Vertrag): { preise: string[]; gebuehren: string } {
  const preis = (p: { bezeichnung: string; preis_cent: number; einheit: string }) => `${p.bezeichnung}: ${euro(p.preis_cent)}${p.einheit ? " " + p.einheit : ""}`;
  const stunde = v.posten.slice(1).find((p) => /fahrstunde/i.test(p.bezeichnung));
  return {
    preise: v.paket ? [`Paket „${v.paket.name}“: ${euro(summe(v.posten))}`] : [preis(v.posten[0]), ...(stunde ? [preis(stunde)] : [])],
    gebuehren: v.gebuehren.length ? `Prüfgebühren kommen dazu: ${v.gebuehren.map((p) => `${p.bezeichnung} ${euro(p.preis_cent)}`).join(", ")}` : "Gebühren der Prüfstelle und der Führerscheinstelle kommen dazu",
  };
}
function uebersicht(v: Vertrag): string[] {
  const k = kosten(v), z = [`Führerschein Klasse ${v.klasse_name} bei ${v.firma.name}`, ...k.preise, "Alle weiteren Preise stehen in der Tabelle im Vertrag", k.gebuehren];
  z.push(`Laufzeit: bis zur bestandenen praktischen Prüfung${v.regeln.reaktivierung_cent != null ? `, nach ${v.regeln.laufzeit_monate} Monaten Reaktivierung ${euro(v.regeln.reaktivierung_cent)}` : ""}`);
  z.push("Kündigen geht jederzeit in Textform, zum Beispiel per E-Mail");
  return z;
}
type Stand = "offen" | "schon" | "fertig" | "abgelaufen" | "zu" | "widerrufen";
async function standVon(u: Umgebung, zeile: Row, v: Row): Promise<Stand> {
  if (v.widerrufen_am) return "widerrufen";
  if (v.status === "unterschrieben") return "fertig";
  if (v.status !== "offen") return "zu";
  if (zeile.bild) return "schon";
  const s = await schuelerZeile(u, v);
  if (!schuelerDa(s, v) || s.inaktiv_seit) return "zu";
  if (!(Date.parse(zeile.gueltig_bis) > Date.now())) return "abgelaufen";
  return "offen";
}

export const AV_AKTIONEN = ["av_laden", "av_ansehen", "av_unterschreiben", "av_kopie", "av_widerruf", "av_pdf", "av_ablegen"];

export async function avAktion(u: Umgebung, action: string, body: any, req: Request): Promise<Response> {
  const { json } = u;
  if (action === "av_pdf" || action === "av_ablegen") return buero(u, action, body, req);

  const t = await zuToken(u, body.u);
  if (!t) return json({ error: LINK_FEHLT }, 404);
  const { hash, zeile, v: row } = t;

  if (action === "av_laden" || action === "av_ansehen") {
    let stand = await standVon(u, zeile, row);
    const k = stand === "offen" ? await kern(u, row) : null;
    if (stand === "offen" && !k) stand = "zu";
    const v = leseVertrag(row.inhalt);
    if (action === "av_ansehen") {
      if (!k) return json({ error: ZU_TEXT, grund: stand }, 409);
      return json({ ok: true, dateiname: vertragsName(k.v), pdf_base64: u.base64(k.bytes) });
    }
    const grund = { ok: true, stand, rolle: zeile.rolle, name: zeile.name, fahrschule: v.firma.name, weg: row.weg, entwurf: u.entwurf ? u.entwurf.hinweis : null };
    if (stand === "schon") return json({ ...grund, andere: andere(await unterschriften(u, row.id), zeile.id) });
    if (stand === "fertig" || stand === "widerrufen") {
      const am = letzteUnterschrift(await unterschriften(u, row.id));
      const bis = row.weg === "online" && stand === "fertig" && row.unterschrieben_am ? plusTage(row.unterschrieben_am, WIDERRUF_TAGE) : null;
      return json({ ...grund, unterschrieben_am: row.unterschrieben_am, kopie: row.status === "unterschrieben" && Date.now() <= am + KOPIE_TAGE * 86400000, widerruf_bis: bis && berlinTag(Date.now()) <= bis ? bis : null, widerrufen_am: row.widerrufen_am || null, bestaetigt: !row.widerrufen_am || !!row.widerruf_bestaetigt_am });
    }
    if (!k) return json({ ...grund, telefon: v.firma.telefon || null }); // zum Nachfragen antippbar
    const logo = k.v.firma.logo ? row.inhalt.firma.logo : null;
    return json({
      ...grund, schueler: personName(k.v), klasse: k.v.klasse_name, bis: zeile.gueltig_bis,
      bloecke: vertragOhneUnterschrift(k.v, u.entwurf).blocks.map((b) => (b.art === "kopf" ? { ...b, logo: null } : b)), logo,
      pruefsumme: k.summe, uebersicht: uebersicht(k.v), kurz: [...kosten(k.v).preise, kosten(k.v).gebuehren], andere: andere(await unterschriften(u, row.id), zeile.id), sofort_frage: row.weg === "online" && zeile.rolle === (k.v.minderjaehrig ? "eltern" : "schueler"), // bei Minderjährigen entscheiden die Eltern
    });
  }

  if (action === "av_unterschreiben") {
    const schon = () => json({ error: "Hier wurde schon unterschrieben.", grund: "schon" }, 409);
    const zu = () => json({ error: ZU_TEXT, grund: "zu" }, 409);
    const abgelaufen = () => json({ error: "Dieser Link ist abgelaufen. Bitte frage in der Fahrschule nach einem neuen.", grund: "abgelaufen" }, 410);
    const geaendert = () => json({ error: "Der Vertrag hat sich geändert. Bitte lade die Seite neu und lies ihn noch einmal.", grund: "geaendert" }, 409);
    if (zeile.bild) return schon(); // auch nach Netzabbruch: die Unterschrift ist schon gespeichert
    const stand = await standVon(u, zeile, row);
    if (stand === "abgelaufen") return abgelaufen();
    if (stand !== "offen") return zu();
    if (body.gelesen !== true) return json({ error: "Bitte bestätige, dass du den Vertrag gelesen hast." }, 400);
    const bild = jpegAusDataUrl(body.unterschrift);
    if (!bild || !jpegInfo(bild)) return json({ error: "Die Unterschrift fehlt oder ist ungültig. Bitte noch einmal unterschreiben." }, 400);
    const k = await kern(u, row);
    if (!k) return zu();
    if (body.pruefsumme !== k.summe) return geaendert();
    if (!await kernAblegen(u, row, k)) return json({ error: "Deine Unterschrift konnte gerade nicht gespeichert werden. Bitte versuche es gleich noch einmal." }, 500);
    const r = await u.svc().rpc("vertrag_unterschrift_speichern", { p_hash: hash, p_bild: body.unterschrift, p_sofort: body.sofort_beginn === true, p_pruefsumme: k.summe });
    if (r.error || !r.data) { console.error("Vertrag unterschreiben:", r.error && r.error.code); return json({ error: SCHIEF }, 500); }
    if (!r.data.ok) {
      const g = r.data.grund;
      return g === "schon" ? schon() : g === "abgelaufen" ? abgelaufen() : g === "geaendert" ? geaendert() : g === "fehlt" ? json({ error: LINK_FEHLT }, 404) : zu();
    }
    // Ab hier gilt die Unterschrift. Ablage, Mail und Anzeige dürfen scheitern (das Büro holt es mit av_ablegen nach).
    let mail: "gesendet" | "keine_adresse" | "fehler" | null = null, liste: Row[] = [];
    if (r.data.fertig) {
      try { const a = await ablegen(u, row.id, null); if (!a.ok) console.warn("Vertrag ablegen:", a.grund); } catch (_e) { console.warn("Vertrag ablegen: Fehler"); }
      const link = zeile.rolle === "schueler" && row.weg === "online" ? `${SEITE}?u=${body.u}` : null;
      try { mail = await kopieSenden(u, row.id, link); } catch (_e) { mail = "fehler"; }
    }
    try { liste = await unterschriften(u, row.id); } catch (_e) { /* nur die Anzeige */ }
    return json({ ok: true, fertig: !!r.data.fertig, andere: andere(liste, zeile.id), mail });
  }

  if (action === "av_kopie") {
    if (row.status !== "unterschrieben") return json({ error: "Die Kopie gibt es, sobald alle unterschrieben haben." }, 409);
    if (Date.now() > letzteUnterschrift(await unterschriften(u, row.id)) + KOPIE_TAGE * 86400000) return json({ error: "Der Download über diesen Link ist abgelaufen. Die Fahrschule gibt dir gern eine Kopie." }, 410);
    const bytes = await fertigesPdf(u, row);
    if (!bytes) return json({ error: "Die Kopie lässt sich hier nicht mehr erstellen. Bitte frage in der Fahrschule." }, 409);
    return json({ ok: true, dateiname: vertragsName(leseVertrag(row.inhalt)), pdf_base64: u.base64(bytes) });
  }

  // av_widerruf
  if (body.bestaetigt !== true) return json({ error: "Bitte bestätige den Widerruf." }, 400);
  if (row.widerrufen_am) { // schon widerrufen: Zeitpunkt bleibt, eine nicht verschickte Bestätigung wird nachgeholt (an die damals eingetragene Adresse)
    let ok = !!row.widerruf_bestaetigt_am;
    if (!ok) try { ok = await widerrufMails(u, row, row.widerrufen_am, row.widerruf_name, row.widerruf_email, false); } catch (_e) { /* bleibt offen */ }
    return json({ ok: true, am: row.widerrufen_am, schon: true, mail: ok ? "gesendet" : "fehler" });
  }
  const name = sauber(body.name), email = sauber(body.email);
  if (name.length < 2 || name.length > 120) return json({ error: "Bitte trage deinen Namen ein." }, 400);
  if (!mailOk(email)) return json({ error: "Bitte trage eine gültige E-Mail-Adresse ein." }, 400);
  const r = await u.svc().rpc("vertrag_widerrufen", { p_hash: hash, p_name: name, p_email: email });
  if (r.error || !r.data) { console.error("Vertrag widerrufen:", r.error && r.error.code); return json({ error: SCHIEF }, 500); }
  if (!r.data.ok) {
    if (r.data.grund === "fehlt") return json({ error: LINK_FEHLT }, 404);
    if (r.data.grund === "frist") return json({ error: "Der Widerruf über diese Seite ist nicht mehr möglich. Bitte wende dich an die Fahrschule.", grund: "frist" }, 409);
    return json({ error: "Für diesen Vertrag geht der Widerruf nicht über diese Seite. Bitte wende dich an die Fahrschule.", grund: "zu" }, 409);
  }
  if (r.data.schon) return json({ ok: true, am: r.data.am, schon: true }); // keine zweite Mail
  let ok = false;
  try { ok = await widerrufMails(u, row, r.data.am, name, email, true); } catch (_e) { /* der Widerruf ist gespeichert */ }
  return json({ ok: true, am: r.data.am, schon: false, mail: ok ? "gesendet" : "fehler" });
}

// ---------- Büro ----------
async function buero(u: Umgebung, action: string, body: any, req: Request): Promise<Response> {
  const { json } = u;
  const p = await u.buero(req);
  if (!p) return json({ error: "Nicht berechtigt" }, 403);
  let row: Row | null = null;
  if (body.vertrag_id !== undefined || action === "av_ablegen") {
    if (typeof body.vertrag_id !== "string" || !UUID.test(body.vertrag_id)) return json({ error: "Vertrag nicht gefunden" }, 404);
    row = await hole(u.svc().from("ausbildungsvertraege").select("*").eq("id", body.vertrag_id).maybeSingle());
    if (!row || (p.rolle !== "super_admin" && row.fahrschule_id !== p.fahrschule_id)) return json({ error: "Vertrag nicht gefunden" }, 404);
  }
  const digital = !!row && !!row.weg && row.weg !== "papier";

  if (action === "av_ablegen" && digital && row!.widerrufen_am) { // nach einem Widerruf fehlt höchstens noch die Eingangsbestätigung
    let ok = !!row!.widerruf_bestaetigt_am;
    if (!ok) try { ok = await widerrufMails(u, row!, row!.widerrufen_am, row!.widerruf_name, row!.widerruf_email, false); } catch (_e) { /* bleibt offen */ }
    return json({ ok: true, dokument_id: row!.dokument_id || null, mail: ok ? "gesendet" : "fehler" });
  }
  if (action === "av_ablegen") {
    if (!digital || row!.status !== "unterschrieben") return json({ error: "Das geht erst, wenn alle am Gerät oder per Link unterschrieben haben." }, 409);
    const a = await ablegen(u, row!.id, p.id);
    let mail: "gesendet" | "keine_adresse" | "fehler" = "fehler";
    try { mail = await kopieSenden(u, row!.id, null); } catch (_e) { /* bleibt „fehler“ */ }
    if (a.ok) return json({ ok: true, dokument_id: a.dokument_id, mail });
    const text: Record<string, string> = { kein_schueler: "Den Schüler gibt es nicht mehr in der Schülerliste.", fassung: ALT_TEXT };
    return json({ error: text[a.grund || ""] || "Die Ablage hat nicht geklappt. Bitte gleich noch einmal versuchen.", grund: a.grund, mail }, 409);
  }

  const behoerde = body.behoerde;
  if (row && !behoerde && digital && row.status === "unterschrieben") { // das unterschriebene Original mit Protokoll
    const bytes = await fertigesPdf(u, row);
    if (!bytes) return json({ error: ALT_TEXT, grund: "fassung" }, 409);
    return json({ ok: true, fassung: VERTRAG_FASSUNG, freigegeben: u.freigegeben, dateiname: vertragsName(leseVertrag(row.inhalt)), pdf_base64: u.base64(bytes) });
  }
  if (row && row.fassung !== VERTRAG_FASSUNG && !behoerde) return json({ error: "Der Vertragstext wurde inzwischen geändert. Ist der Vertrag schon unterschrieben, gilt das unterschriebene Papier. Sonst bitte einen neuen Vertrag machen.", grund: "fassung" }, 409);
  const v = leseVertrag(row ? row.inhalt : body.inhalt), offen = fehlt(v);
  if (offen.length) return json({ error: "Es fehlt noch: " + offen.join(", "), fehlt: offen }, 422);
  if (behoerde) { // Bestätigung der Fahrschule und Checkliste zu diesem Vertrag
    if (v.leer || !row) return json({ error: "Dafür braucht es einen unterschriebenen Vertrag." }, 422);
    if (row.status !== "unterschrieben" || row.widerrufen_am) return json({ error: row.widerrufen_am ? "Dieser Vertrag wurde widerrufen." : "Erst wenn der Vertrag unterschrieben ist, können wir ihn der Führerscheinstelle bestätigen." }, 409);
    const ort = (x: unknown) => typeof x === "string" ? x.trim().slice(0, 80) : "";
    return json({ ok: true, fassung: VERTRAG_FASSUNG, freigegeben: u.freigegeben, dateiname: `Führerscheinstelle ${dateiTeil(`${v.schueler.nachname} ${v.schueler.vorname}`)}.pdf`, pdf_base64: u.base64(baueDokument(behoerdeDok(v, leseBehoerde(behoerde), ort(body.pruefort), ort(body.pruefstelle), u.entwurf))) });
  }
  const muster = digital ? { quer: NICHT_UNTERSCHRIEBEN, hinweis: `${NICHT_UNTERSCHRIEBEN}.${u.entwurf ? " " + u.entwurf.hinweis : ""}` } : u.entwurf;
  return json({ ok: true, fassung: VERTRAG_FASSUNG, freigegeben: u.freigegeben, dateiname: v.leer ? "Ausbildungsvertrag Formular.pdf" : vertragsName(v), pdf_base64: u.base64(baueDokument(vertragDok(v, null, muster))) });
}
