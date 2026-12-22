// Kalender-Abo (Runde 3, T4): reine Logik der Edge Function kalender-abo (logik.ts), ohne Datenbank, erfundene Daten.
// Aufruf:  node --experimental-strip-types scripts/kalender-abo-test.mjs
import { readFile } from "node:fs/promises";
import { behandle, baueIcs, falte, escapeText, nameFuer, sha256Hex, ereignisseAus } from "../supabase/functions/kalender-abo/logik.ts";

let ok = 0, schlecht = 0;
const pruefe = (name, bed, info = "") => { if (bed) { ok++; console.log("ok  " + name); } else { schlecht++; console.log("FEHLER  " + name + " " + info); } };
const entfalte = (s) => s.replace(/\r\n /g, "");
const ereignisse = (ics) => entfalte(ics).split("BEGIN:VEVENT").slice(1).map((b) => Object.fromEntries(b.split("END:VEVENT")[0].split("\r\n").filter(Boolean).map((z) => [z.slice(0, z.indexOf(":")), z.slice(z.indexOf(":") + 1)])));

pruefe("Escaping , ; \\ und Zeilenumbruch", escapeText("a,b;c\\d\ne\r\nf\u0001") === "a\\,b\\;c\\\\d\\ne\\nf");
const lang = "SUMMARY:" + "Fahrstunde · Jürgen Großmüller ".repeat(8) + "🚗".repeat(30);
pruefe("Falten: höchstens 75 Oktette je Zeile", falte(lang).split("\r\n").every((z) => Buffer.byteLength(z) <= 75));
pruefe("Falten: nichts geht verloren, kein Zeichen zerschnitten", entfalte(falte(lang)) === lang && !falte(lang).includes("�"));

pruefe("Name kurz", nameFuer("Max Mustermann", "kurz") === "Max M.");
pruefe("Name kurz: Mittelteil/Doppelname", nameFuer("Anna-Lena von der berg", "kurz") === "Anna-Lena B.");
pruefe("Name kurz: Nachname, Vorname", nameFuer("Muster, Paula", "kurz") === "Paula M.");
pruefe("Name kurz: nur ein Wort", nameFuer("Max", "kurz") === "Max");
pruefe("Name voll / ohne", nameFuer("Max Mustermann", "voll") === "Max Mustermann" && nameFuer("Max Mustermann", "ohne") === "");

// ---- Anfrage mit Attrappe ----
const FL = "fl-1", FS = "fs-1", TOKEN = "ab".repeat(32);
const HASH = await sha256Hex(TOKEN);
const jetzt = new Date("2026-12-22T23:30:00Z"); // in Berlin schon der 23.12.
const T = (id, datum, extra = {}) => ({ id, datum, von: "09:00", bis: "09:45", art: "fahrstunde", status: "geplant", schueler_id: "s1", fahrlehrer_id: FL, fahrschule_id: FS, aktualisiert_am: "2026-12-01T10:00:00.123Z", payload: {}, ...extra });
const DB = {
  termine: [
    T("a", "2026-12-24", { payload: { note: "GEHEIM-NOTIZ", signatureSnap: "GEHEIM" }, interessent_telefon: "0170 GEHEIM" }),
    T("ab", "2026-12-25", { status: "abgebrochen" }),
    T("ne", "2026-12-25", { status: "nicht erschienen" }),
    T("ne2", "2026-12-25", { payload: { status: "nicht erschienen" } }),
    T("sommer", "2027-06-21", { art: "nacht", von: "22:30", bis: "00:00" }),
    T("u", "2026-12-28", { art: "block", von: "00:00", bis: "23:59", schueler_id: null, payload: { name: "Urlaub mit Erika Geheim", blockTyp: "urlaub" } }),
    T("th", "2026-12-29", { art: "theorie", schueler_id: null, payload: { lektion: 3 } }),
    T("pr", "2027-01-05", { art: "pruefung", schueler_id: "s2" }),
    T("pr2", "2027-01-05", { art: "pruefung", schueler_id: "s2" }),
    T("vt", "2027-01-06", { art: "vortest" }),
    T("fremd", "2026-12-24", { fahrlehrer_id: "fl-2", schueler_id: "s3" }),
    T("andereschule", "2026-12-24", { fahrschule_id: "fs-2" }),
    T("zualt", "2026-11-22"), T("alt", "2026-11-23"), T("zuweit", "2027-06-22"),
  ],
  pruefungen: [
    { id: "x1", datum: "2027-01-05", schueler_id: "s2", payload: {}, fahrlehrer_id: FL, fahrschule_id: FS },
    { id: "x2", datum: "2027-01-12", schueler_id: "s1", payload: { von: "11:15" }, fahrlehrer_id: FL, fahrschule_id: FS },
  ],
  schueler: { s1: "Max Mustermann", s2: "Paula Prüfling", s3: "Fremd Schüler" },
};
let abo = { fahrlehrer_id: FL, fahrschule_id: FS, namen: "kurz" }, profil = { id: FL, fahrschule_id: FS, rolle: "fahrlehrer", aktiv: true };
let fsAktiv = true, kaputt = false, gemerkt = 0, gefragt = [];
const eigene = (liste, fl, fs, von, bis) => liste.filter((x) => x.fahrlehrer_id === fl && x.fahrschule_id === fs && x.datum >= von && x.datum <= bis);
const deps = {
  jetzt: () => jetzt,
  findeAbo: async (h) => (h === HASH ? abo : null),
  ladeProfil: async () => profil,
  fahrschuleAktiv: async () => fsAktiv,
  ladeTermine: async (fl, fs, von, bis) => { gefragt = [fl, fs, von, bis]; if (kaputt) throw new Error("db"); return eigene(DB.termine, fl, fs, von, bis); },
  ladePruefungen: async (fl, fs, von, bis) => eigene(DB.pruefungen, fl, fs, von, bis),
  ladeSchuelerNamen: async (ids) => Object.fromEntries(ids.map((i) => [i, DB.schueler[i]])),
  merkeAbruf: async () => { gemerkt++; },
};
const url = (t) => "https://x.supabase.co/functions/v1/kalender-abo/kalender.ics" + (t === undefined ? "" : "?t=" + t);
const hole = (t = TOKEN, m = "GET") => behandle(m, url(t), deps);

let a = await hole();
pruefe("200 text/calendar", a.status === 200 && a.headers["Content-Type"].startsWith("text/calendar"));
pruefe("Rahmen VCALENDAR mit VTIMEZONE, nur CRLF", a.body.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n") && a.body.endsWith("END:VCALENDAR\r\n") && a.body.includes("TZID:Europe/Berlin") && !/[^\r]\n/.test(a.body));
pruefe("Zeilen höchstens 75 Oktette", a.body.split("\r\n").every((z) => Buffer.byteLength(z) <= 75));
pruefe("Zeitraum -30 bis +180 ab Berliner Datum", gefragt.join() === [FL, FS, "2026-11-23", "2027-06-21"].join(), gefragt.join());
let ev = ereignisse(a.body);
const uids = ev.map((e) => e.UID);
pruefe("Nur eigene, nicht abgesagte, keine Büro-Arten, keine doppelte Prüfung", uids.join(" ") === ["t-alt", "t-a", "t-u", "t-th", "t-pr", "p-x2", "t-sommer"].map((i) => i + "@fahrlehrer-kompass").join(" "), uids.join(" "));
const von = Object.fromEntries(ev.map((e) => [e.UID.split("@")[0], e]));
pruefe("Zeit mit TZID Europe/Berlin", von["t-a"]["DTSTART;TZID=Europe/Berlin"] === "20261224T090000" && von["t-a"]["DTEND;TZID=Europe/Berlin"] === "20261224T094500");
pruefe("Über Mitternacht: Ende nach Start", von["t-sommer"]["DTEND;TZID=Europe/Berlin"] === "20270621T231500", von["t-sommer"]["DTEND;TZID=Europe/Berlin"]);
pruefe("Ganzer Tag als Datum", von["t-u"]["DTSTART;VALUE=DATE"] === "20261228" && von["t-u"]["DTEND;VALUE=DATE"] === "20261229");
pruefe("DTSTAMP in UTC, stabil", von["t-a"].DTSTAMP === "20261201T100000Z");
pruefe("Titel kurz", von["t-a"].SUMMARY === "Fahrstunde · Max M." && von["t-pr"].SUMMARY === "Prüfung · Paula P." && von["p-x2"].SUMMARY === "Prüfung · Max M.", von["t-a"].SUMMARY);
pruefe("Schaltkompetenz heißt wie im Büro", ereignisseAus([T("s", "2027-01-01", { art: "schalt" })], [], {}, "ohne", jetzt)[0].titel === "Schaltkompetenz");
pruefe("Theorie / Urlaub ohne freien Text", von["t-th"].SUMMARY === "Theorie (Lektion 3)" && von["t-u"].SUMMARY === "Urlaub");
pruefe("Keine Notiz, Unterschrift, Telefon, Adresse, Beschreibung", !/GEHEIM|Mustermann|LOCATION|DESCRIPTION/.test(a.body));
pruefe("Zweiter Abruf: gleiche Ausgabe (stabil)", (await hole()).body === a.body);
pruefe("Abruf wird gemerkt", gemerkt === 2);
abo = { ...abo, namen: "voll" }; a = await hole();
pruefe("Voller Name", a.body.includes("Fahrstunde · Max Mustermann") && a.body.includes("Urlaub · Urlaub mit Erika Geheim"));
abo = { ...abo, namen: "ohne" }; a = await hole();
pruefe("Ohne Namen", !/Max|Paula|Erika/.test(a.body) && ereignisse(a.body).some((e) => e.SUMMARY === "Fahrstunde"));
abo = { ...abo, namen: "kurz" };
a = await hole(TOKEN, "HEAD");
pruefe("HEAD: 200 ohne Inhalt", a.status === 200 && a.body === "");

const nichtDa = await hole("cd".repeat(32));
pruefe("Falscher Schlüssel → 404 ohne Hinweis", nichtDa.status === 404 && nichtDa.body === "Not found");
const gleich = (x) => x.status === 404 && x.body === nichtDa.body && JSON.stringify(x.headers) === JSON.stringify(nichtDa.headers);
pruefe("Ohne / kurzer / krummer Schlüssel: dieselbe Antwort", gleich(await behandle("GET", url(), deps)) && gleich(await hole("abc")) && gleich(await hole("' or 1=1 --")));
pruefe("POST → 404", gleich(await hole(TOKEN, "POST")));
profil = { ...profil, aktiv: false }; pruefe("Gesperrter Fahrlehrer → 404", gleich(await hole()));
profil = { ...profil, aktiv: true, rolle: "entfernt" }; pruefe("Entfernt → 404", gleich(await hole()));
profil = { ...profil, rolle: "buero" }; pruefe("Büro-Rolle → 404", gleich(await hole()));
profil = { ...profil, rolle: "fahrschule_admin" }; pruefe("Reine Leitung (fährt nicht selbst) → 404", gleich(await hole()));
profil = { ...profil, faehrt_selbst: true }; pruefe("Leitung, die selbst fährt → 200", (await hole()).status === 200);
profil = { ...profil, rolle: "super_admin", faehrt_selbst: false }; pruefe("Super-Admin mit Fahrschule → 200", (await hole()).status === 200);
profil = { ...profil, rolle: "fahrlehrer", fahrschule_id: "fs-2" }; pruefe("Fahrschule gewechselt → 404", gleich(await hole()));
profil = { ...profil, fahrschule_id: FS }; fsAktiv = false; pruefe("Fahrschule abgeschaltet → 404", gleich(await hole()));
fsAktiv = true; kaputt = true; a = await hole();
pruefe("Datenbankfehler → 503, nie ein leerer Kalender", a.status === 503 && !a.body.includes("VCALENDAR"));
kaputt = false;
pruefe("Leerer Kalender ist gültig", baueIcs([]).includes("END:VTIMEZONE\r\nEND:VCALENDAR"));
pruefe("Sonderzeichen im Titel bleiben in der Zeile", !/SUMMARY:.*[^\\];/.test(entfalte(baueIcs(ereignisseAus([T("z", "2027-01-01")], [], { s1: "A;B,\nBEGIN:X" }, "voll", jetzt)))));

const src = await readFile(new URL("../supabase/functions/kalender-abo/index.ts", import.meta.url), "utf8") + await readFile(new URL("../supabase/functions/kalender-abo/logik.ts", import.meta.url), "utf8");
pruefe("Kein Logging in der Funktion", !/console\./.test(src));
pruefe("Service-Schlüssel nur aus der Umgebung", /Deno\.env\.get\("SUPABASE_SERVICE_ROLE_KEY"\)/.test(src));

console.log(`\n${ok} ok, ${schlecht} Fehler`);
process.exit(schlecht ? 1 : 0);
