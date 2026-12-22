// Online-Anmeldung (Runde 2, Team T2): Prüfregeln der Edge Function public-anmeldung.
// Reine Funktionen ohne Datenbank und ohne Netz, damit sie mit Node getestet werden können (scripts/anmeldung-test.mjs).
// Es werden NUR die Felder angenommen, die die Schülerliste im Büro wirklich nutzt (name, geburtsdatum, telefon, email, strasse/plz/ort,
// klasse, vorbesitz). Alles andere in der Anfrage wird verworfen.

// Schalter wie RECHTSTEXTE_FUER_ALLE. An allen Stellen gleich umstellen: anmelden.html, buero-anmeldung.js, diese Datei und die SQL-Funktion
// public.vertrag_fuer_alle() (Migration 20261221_r2_t2_01). false = Ausbildungsvertrag nur für den Super-Admin (Büro-Seite), die Anmeldung selbst läuft ohne Vertrag.
export const VERTRAG_FUER_ALLE = false;

export const KLASSEN = ["B", "B78", "B197", "BE", "B+BE", "C1", "C1E", "C", "CE", "BKF"] as const; // wie KLASSEN in buero.js
export const VORBESITZ = ["AM", "A1", "A2", "A", "B", "BE", "C1", "C1E", "C", "CE", "D1", "D1E", "D", "DE", "L", "T"] as const; // wie VORBESITZ_KLASSEN in buero.js
export const GRENZEN = { name: 60, telefon_min: 6, telefon: 40, email: 200, strasse: 120, ort: 80, nachricht: 1000 } as const;
// Zeitsperre: das Formular zählt erst nach so vielen Sekunden als von einem Menschen ausgefüllt; ein Zeitstempel ist höchstens so lange gültig
export const MIN_SEKUNDEN = 4;
export const MAX_STUNDEN = 6;
// Ratenbegrenzung (großzügig: Fahrschul-WLAN und Mobilfunk teilen sich eine IP)
export const RATEN = { ip_stunde: 20, ip_tag: 40, fahrschule_stunde: 40, gleiche_mail_tag: 3, fahrschule_stunde_ohne_ip: 10 } as const;

export type Daten = {
  vorname: string; nachname: string; geburtsdatum: string; telefon: string; email: string;
  strasse: string; plz: string; ort: string; klasse: string; vorbesitz: string[]; nachricht: string | null;
};
export type Pruefung = { ok: true; daten: Daten } | { ok: false; status: number; fehler: string; feld?: string };

// Steuer- und Formatzeichen raus, Leerraum glätten, Unicode vereinheitlichen. Zeilenumbrüche nur, wenn erlaubt.
export function sauber(v: unknown, mehrzeilig = false): string {
  if (typeof v !== "string") return "";
  let t = v.normalize("NFC").replace(/\r\n?/g, "\n");
  t = Array.from(t).filter((ch) => !istVerbotenesZeichen(ch.codePointAt(0) ?? 0)).join("");
  if (mehrzeilig) t = t.split("\n").map((z) => z.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n");
  else t = t.replace(/[\n\t]/g, " ").replace(/ {2,}/g, " ");
  return t.trim();
}
function istDatum(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
export function jahreAlt(geburt: string, heuteISO: string): number {
  const [gj, gm, gt] = geburt.split("-").map(Number), [hj, hm, ht] = heuteISO.split("-").map(Number);
  return hj - gj - (hm < gm || (hm === gm && ht < gt) ? 1 : 0);
}
// Unter 18 am Stichtag? (Der 18. Geburtstag selbst zählt als volljährig.)
export function istMinderjaehrig(geburt: string, heuteISO: string): boolean { return jahreAlt(geburt, heuteISO) < 18; }

const fehler = (feld: string, text: string): Pruefung => ({ ok: false, status: 400, fehler: text, feld });

// Eingaben prüfen. heuteISO = Datum in Europe/Berlin (vom Aufrufer, damit der Test es setzen kann).
export function pruefeAnmeldung(body: unknown, heuteISO: string): Pruefung {
  const b = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  const vorname = sauber(b.vorname), nachname = sauber(b.nachname);
  if (!vorname || vorname.length > GRENZEN.name) return fehler("vorname", "Bitte den Vornamen eintragen.");
  if (!nachname || nachname.length > GRENZEN.name) return fehler("nachname", "Bitte den Nachnamen eintragen.");
  const geburtsdatum = sauber(b.geburtsdatum);
  if (!istDatum(geburtsdatum) || geburtsdatum > heuteISO || jahreAlt(geburtsdatum, heuteISO) > 110) return fehler("geburtsdatum", "Bitte das Geburtsdatum prüfen.");
  if (jahreAlt(geburtsdatum, heuteISO) < 14) return fehler("geburtsdatum", "Für diese Anmeldung bist du noch zu jung. Bitte melde dich direkt in der Fahrschule.");
  const telefon = sauber(b.telefon);
  const ziffern = telefon.replace(/\D/g, "");
  if (!/^[+\d][\d\s()/.\-+]*$/.test(telefon) || ziffern.length < GRENZEN.telefon_min || telefon.length > GRENZEN.telefon) return fehler("telefon", "Bitte eine gültige Telefonnummer eintragen.");
  const email = sauber(b.email);
  if (email.length > GRENZEN.email || !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email)) return fehler("email", "Bitte eine gültige E-Mail-Adresse eintragen.");
  const strasse = sauber(b.strasse), ort = sauber(b.ort), plz = sauber(b.plz);
  if (!strasse || strasse.length > GRENZEN.strasse) return fehler("strasse", "Bitte Straße und Hausnummer eintragen.");
  if (!/^\d{5}$/.test(plz)) return fehler("plz", "Die Postleitzahl hat 5 Ziffern.");
  if (!ort || ort.length > GRENZEN.ort) return fehler("ort", "Bitte den Ort eintragen.");
  const klasse = sauber(b.klasse);
  if (!(KLASSEN as readonly string[]).includes(klasse)) return fehler("klasse", "Bitte die gewünschte Klasse wählen.");
  const roh = Array.isArray(b.vorbesitz) ? b.vorbesitz : [];
  if (roh.length > VORBESITZ.length) return fehler("vorbesitz", "Bitte die Klassen prüfen, die du schon hast.");
  const vorbesitz: string[] = [];
  for (const k of roh) {
    const t = sauber(k);
    if (!(VORBESITZ as readonly string[]).includes(t)) return fehler("vorbesitz", "Bitte die Klassen prüfen, die du schon hast.");
    if (!vorbesitz.includes(t)) vorbesitz.push(t);
  }
  const nachricht = sauber(b.nachricht, true);
  if (nachricht.length > GRENZEN.nachricht) return fehler("nachricht", `Die Nachricht darf höchstens ${GRENZEN.nachricht} Zeichen haben.`);
  if (b.datenschutz !== true) return fehler("datenschutz", "Bitte bestätige, dass du den Datenschutzhinweis gelesen hast.");
  return { ok: true, daten: { vorname, nachname, geburtsdatum, telefon, email, strasse, plz, ort, klasse, vorbesitz, nachricht: nachricht || null } };
}

// Honigtopf: ein für Menschen unsichtbares Feld. Ist es gefüllt, wird nichts gespeichert (neutrale Antwort).
export function honigtopfGefuellt(body: unknown): boolean {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  return typeof b.webseite === "string" && b.webseite.trim() !== "";
}

// ---------- Zeitsperre: Zeitstempel vom Server, mit HMAC gesichert ----------
async function hmacHex(geheim: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(geheim), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
  return Array.from(sig.slice(0, 16), (x) => x.toString(16).padStart(2, "0")).join("");
}
export async function zeitMarke(geheim: string, jetztMs: number, linkToken: string): Promise<{ ts: number; sig: string }> {
  return { ts: jetztMs, sig: await hmacHex(geheim, "kmp-anmeldung-zeit:" + linkToken + ":" + jetztMs) };
}
export type ZeitGrund = null | "fehlt" | "gefaelscht" | "zu_schnell" | "zu_alt";
export async function zeitPruefen(geheim: string, jetztMs: number, linkToken: string, ts: unknown, sig: unknown): Promise<ZeitGrund> {
  if (typeof ts !== "number" || !Number.isFinite(ts) || typeof sig !== "string") return "fehlt";
  const soll = await hmacHex(geheim, "kmp-anmeldung-zeit:" + linkToken + ":" + ts);
  if (!gleich(sig, soll)) return "gefaelscht";
  const sek = (jetztMs - ts) / 1000;
  if (sek < MIN_SEKUNDEN) return "zu_schnell";
  if (sek > MAX_STUNDEN * 3600) return "zu_alt";
  return null;
}
export function gleich(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let d = 0;
  for (let i = 0; i < ea.length; i++) d |= ea[i] ^ eb[i];
  return d === 0;
}
export const ZEIT_TEXT: Record<Exclude<ZeitGrund, null>, string> = {
  fehlt: "Die Seite ist veraltet. Bitte lade sie neu und fülle das Formular noch einmal aus.",
  gefaelscht: "Die Seite ist veraltet. Bitte lade sie neu und fülle das Formular noch einmal aus.",
  zu_schnell: "Das ging sehr schnell. Bitte prüfe deine Angaben und sende noch einmal.",
  zu_alt: "Die Seite war zu lange offen. Bitte lade sie neu und fülle das Formular noch einmal aus.",
};

// ---------- Ratenbegrenzung ----------
export type Zaehler = { ip_stunde: number; ip_tag: number; fahrschule_stunde: number; gleiche_mail_tag: number };
// ohneIp: der Absender hat keine erkennbare IP (Schlüssel fehlt): dann bleibt nur die Grenze je Fahrschule, und die ist strenger
export function ratenGrund(z: Zaehler, ohneIp = false): string | null {
  if (ohneIp && z.fahrschule_stunde >= RATEN.fahrschule_stunde_ohne_ip) return "Gerade sind sehr viele Anmeldungen eingegangen. Bitte versuche es später noch einmal.";
  if (z.ip_stunde >= RATEN.ip_stunde || z.ip_tag >= RATEN.ip_tag) return "Von diesem Gerät kamen gerade sehr viele Anmeldungen. Bitte versuche es später noch einmal oder ruf kurz in der Fahrschule an.";
  if (z.fahrschule_stunde >= RATEN.fahrschule_stunde) return "Gerade sind sehr viele Anmeldungen eingegangen. Bitte versuche es später noch einmal.";
  if (z.gleiche_mail_tag >= RATEN.gleiche_mail_tag) return "Mit dieser E-Mail-Adresse wurde heute schon mehrfach angemeldet. Bitte melde dich direkt in der Fahrschule.";
  return null;
}

// Link-Schlüssel: nur Hex, 32–64 Zeichen (wie die Prüfregel in der Datenbank)
export function linkSchluesselOk(t: unknown): t is string { return typeof t === "string" && /^[0-9a-f]{32,64}$/.test(t); }

// ---------- Vertrag: Unterschriften ----------
// Unterschrift = JPEG als data:-Adresse, höchstens 300 KB (Datenbank: 400000 Zeichen), echte JPEG-Kennung am Anfang
export function jpegAusDataUrl(s: unknown): Uint8Array | null {
  if (typeof s !== "string" || s.length > 300000 || !s.startsWith("data:image/jpeg;base64,")) return null;
  const b64 = s.slice("data:image/jpeg;base64,".length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length < 100) return null;
  let bin: string;
  try { bin = atob(b64); } catch (_e) { return null; }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  if (out.length < 3 || out[0] !== 0xFF || out[1] !== 0xD8 || out[2] !== 0xFF) return null;
  return out;
}
export function elternNameOk(v: unknown): string | null { const t = sauber(v); return t.length >= 2 && t.length <= 100 ? t : null; }

export type VertragZeile = {
  status: string; eltern_noetig: boolean; eltern_bis: string | null;
  schueler_unterschrift: string | null; eltern_unterschrift: string | null;
};
// Fertig = der Schüler hat unterschrieben und (bei unter 18) auch ein Elternteil
export function vertragFertig(v: VertragZeile): boolean {
  return !!v.schueler_unterschrift && (!v.eltern_noetig || !!v.eltern_unterschrift);
}
export function elternLinkAbgelaufen(v: { eltern_bis: string | null }, jetztMs: number): boolean {
  return !v.eltern_bis || Date.parse(v.eltern_bis) <= jetztMs;
}

// Steuer- und unsichtbare Zeichen (ohne Tab, Zeilenumbruch, Wagenrücklauf). Als Zahlen geschrieben, weil Edge-Dateien keine Backslash-u-Schreibweise enthalten dürfen (vorlagen-test).
function istVerbotenesZeichen(c: number): boolean {
  return (c <= 0x08) || c === 0x0B || c === 0x0C || (c >= 0x0E && c <= 0x1F) || (c >= 0x7F && c <= 0x9F) ||
    (c >= 0x200B && c <= 0x200F) || (c >= 0x202A && c <= 0x202E) || (c >= 0x2060 && c <= 0x2064) || c === 0xFEFF;
}
