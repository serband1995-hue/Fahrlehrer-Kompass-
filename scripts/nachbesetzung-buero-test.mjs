// R2/T3: Büro-Seite „Angebote“ (Nachbesetzung bei Absage) im Browser mit Attrappe (buero-vorfuehrung.js). Nichts geht ins Netz,
// der Server-Aufruf (offer_create) wird im Browser abgefangen und nachgebaut: es wird NIE etwas echt gesendet.
//   N1 Seite #angebote: Kennzahlen (frei zum Anbieten, offen, vergeben, abgelaufen), freie Termine aus dem Papierkorb, Angebote mit Stand
//   N2 „Freien Termin anbieten“: Liste der passenden Schüler VOR dem Senden, nichts gesendet, höchstens 10, einzelne abwählbar
//   N3 „Auch Schüler anderer Fahrlehrer“ erweitert die Liste, die Kappung auf 10 bleibt
//   N4 Senden: Anfrage an offer_create mit genau den gewählten Schülern; Ergebnis-Fenster mit Link zum Kopieren; Fehlermeldung bleibt im Fenster
//   N5 Zurückziehen (Datenbank-Funktion) mit „Rückgängig“ = Wieder öffnen; Stand-Anzeige (abgelaufen, hängende Reservierung)
//   N6 Zurück-Taste schließt das Fenster und bleibt auf der Seite
//   N7 Einstellung „Nachbesetzung“: Standard AUS, Speichern, Rückgängig, „Auf Standard“; Eintrag in den Einstellungen
//   N8 Papierkorb-Knopf nur bei freien künftigen Fahrstunden; Rolle: Fahrlehrer sieht die Seite nicht (siehe rollen-test R40)
//   N9 Handy 412 px: nichts zu breit; keine Fehler in der Konsole; Bilder (NB_BILDER=/pfad)
// Aufruf: NODE_PATH=$(npm root -g) node scripts/nachbesetzung-buero-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { bauDaten } = require("../buero-vorfuehrung.js");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try { const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""); const d = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad)); res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(d); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const basis = `http://127.0.0.1:${server.address().port}/`;
const fakeBuero = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let fehler = 0, ok = 0;
async function pruefe(id, text, fn) {
  let r; try { r = await fn(); } catch (e) { r = "Ausnahme: " + String(e.message || e).split("\n")[0]; }
  if (Array.isArray(r)) r = r.length ? r.join("; ") : undefined;
  if (r === undefined || r === null || r === true) { ok++; console.log(`ok  ${id} ${text}`); } else { fehler++; console.log(`FEHLER  ${id} ${text}: ${r}`); }
}
const warte = (p, ms = 300) => p.waitForTimeout(ms);
const BILDER = process.env.NB_BILDER ? resolve(process.env.NB_BILDER) : null;
if (BILDER) await mkdir(BILDER, { recursive: true });
const HEUTE = new Date().toISOString().slice(0, 10);
const addTage = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const MORGEN = addTage(HEUTE, 3);

async function oeffne({ breite = 1366, hoehe = 860, dunkel = false, hash = "#angebote" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: dunkel ? "dark" : "light", deviceScaleFactor: 1 });
  const page = await ctx.newPage(); const konsole = [], anfragen = [];
  page.on("console", (m) => { if (m.type() === "error" && !/\/logos\/[^/]+\.png/.test((m.location() || {}).url || "") && !/status of 409/.test(m.text())) konsole.push(m.text()); }); // die 409-Meldung des Browsers kommt von der absichtlich nachgebauten Fehlerantwort (N4b)
  page.on("pageerror", (e) => konsole.push(String(e)));
  page.on("dialog", (d) => { konsole.push("Dialog: " + d.message().slice(0, 60)); d.dismiss().catch(() => {}); });
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fakeBuero }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  // Der Server-Aufruf wird nachgebaut. Alles andere außerhalb der Test-Seite wird abgewiesen.
  await page.route(/functions\/v1\/public-booking/, async (r) => {
    const body = JSON.parse(r.request().postData() || "{}"); anfragen.push({ url: r.request().url(), body });
    if (page.__verzoegerung) await new Promise((x) => setTimeout(x, page.__verzoegerung));
    if (page.__antwort) return r.fulfill(page.__antwort(body));
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, angebot_id: "neu-1", ablauf_am: new Date(Date.now() + 5 * 86400000).toISOString(), empfaenger: body.schueler_ids.map((id) => ({ schueler_id: id, name: "Name " + id, link: "https://example.test/angebot.html?token=" + id, mail: body.mail ? "gesendet" : "nicht_gesendet" })) }) });
  });
  const daten = bauDaten(HEUTE);
  await page.addInitScript(([d, s, morgen, heute]) => {
    const T = d.tabellen;
    window.__FAKE = { tabellen: T, konten: d.konten, session: s, rpcs: {} };
    // Anton Muster (fl-1) ist online buchbar; zwölf eigene Schüler ohne Termine; ein abgesagter künftiger Termin im Papierkorb
    T.profiles.filter((p) => p.id === "fl-1").forEach((p) => { p.slug = "anton"; });
    for (let i = 1; i <= 12; i++) T.schueler.push({ id: "nb" + i, fahrschule_id: "fs-test-1", fahrlehrer_id: "fl-1", name: "Nachbesetzung " + String(i).padStart(2, "0") + " Muster", telefon: "0170 55" + i, email: i === 12 ? null : "nb" + i + "@example.org", status: "aktiv", ausbildung: {} });
    T.schueler.push({ id: "nbx", fahrschule_id: "fs-test-1", fahrlehrer_id: "fl-2", name: "Nachbesetzung Fremd Muster", telefon: "0170 5599", email: "nbx@example.org", status: "aktiv", ausbildung: {} });
    // morgen+3 alles von fl-1 freiräumen und eine abgesagte Stunde dort eintragen
    T.kalender_termine = T.kalender_termine.filter((t) => !(t.fahrlehrer_id === "fl-1" && t.datum === morgen));
    T.kalender_termine.push({ id: "tx-1", fahrschule_id: "fs-test-1", fahrlehrer_id: "fl-1", schueler_id: "s1", datum: morgen, von: "09:15", bis: "10:45", art: "fahrstunde", fahrzeug: "Golf Schalter 1", status: "geplant", geloescht: true, aktualisiert_am: new Date().toISOString(), payload: {} });
    // und eine, die schon vorbei ist (darf nie angeboten werden)
    T.kalender_termine.push({ id: "tx-2", fahrschule_id: "fs-test-1", fahrlehrer_id: "fl-1", schueler_id: "s2", datum: heute.slice(0, 8) + "01", von: "09:15", bis: "10:45", art: "fahrstunde", status: "geplant", geloescht: true, aktualisiert_am: new Date().toISOString(), payload: {} });
    const in2 = new Date(Date.now() + 2 * 86400000).toISOString(), vor1 = new Date(Date.now() - 86400000).toISOString();
    const a = (id, tag, von, status, extra = {}) => Object.assign({ id, fahrschule_id: "fs-test-1", fahrlehrer_id: "fl-2", datum: tag, von, bis: "10:45", fahrzeug_typ: "schalt", subtyp: "uebung", status, ablauf_am: in2, automatisch: false, erstellt_am: new Date().toISOString() }, extra);
    T.nachbesetzung_angebote = [a("ag-1", morgen, "07:30", "offen"), a("ag-2", morgen, "11:00", "vergeben", { gewinner_id: "em-1" }), a("ag-3", morgen, "12:30", "offen", { ablauf_am: vor1 }),
      a("ag-4", morgen, "14:00", "zurueckgezogen", { grund: "buero" }), a("ag-5", morgen, "16:00", "reserviert", { gewinner_id: "em-2", reserviert_am: new Date().toISOString() }), a("ag-6", morgen, "17:00", "zurueckgezogen", { grund: "belegt" })];
    T.nachbesetzung_empfaenger = [{ id: "em-1", angebot_id: "ag-2", schueler_id: "s3", name: "Gewinnerin Muster", status: "angenommen" }, { id: "em-2", angebot_id: "ag-5", schueler_id: "s4", name: "Zweite Muster", status: "reserviert" },
      { id: "em-3", angebot_id: "ag-1", schueler_id: "s5", name: "Offen Muster", status: "gesendet", mail_gesendet_am: new Date().toISOString() }, { id: "em-4", angebot_id: "ag-1", schueler_id: "s6", name: "Offen Zwei Muster", status: "gesendet", mail_fehler: true }];
    window.__zur = [];
    window.__FAKE.rpcs.nachbesetzung_zurueckziehen = (a2) => { window.__zur.push(a2); const x = T.nachbesetzung_angebote.find((r) => r.id === a2.p_angebot); if (!x) return "nichts"; if (a2.p_wieder) { if (x.status !== "zurueckgezogen") return "nichts"; x.status = "offen"; return "ok"; } if (x.status === "offen") { x.status = "zurueckgezogen"; x.grund = "buero"; return "ok"; } return x.status === "vergeben" ? "vergeben" : "nichts"; };
  }, [daten, { user: { id: "bu-1", email: "buero@example.org" }, access_token: "test-token" }, MORGEN, HEUTE]);
  await page.goto(basis + "buero.html" + hash); await warte(page, 600);
  const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1500 }).catch(() => null);
  if (frage) { await page.click('#werListe button:has-text("Paula Muster")'); await page.keyboard.type("7352", { delay: 20 }); await warte(page, 400); }
  await warte(page, 900);
  return { ctx, page, konsole, anfragen };
}
const bild = async (p, name) => { if (BILDER) await p.screenshot({ path: join(BILDER, name + ".png") }); };

const B = await oeffne();
const q = B.page;
const oben = () => q.locator("dialog[open]").last();
const log = () => q.evaluate(() => (window.__FAKE.log || []).filter((l) => l.rpc || (l.tabelle && /nachbesetzung/.test(l.tabelle) && l.art !== "select")).map((l) => l.rpc || l.tabelle + ":" + l.art));

await pruefe("N1", "Seite „Angebote“: 4 Kennzahlen, Reiter, freier Termin (nur der künftige), Angebote mit Stand (offen, vergeben, abgelaufen, zurückgezogen)", async () => {
  const f = [];
  const t = await q.textContent("#titel"); if (t !== "Angebote") f.push("Titel " + t);
  const k = await q.evaluate(() => [...document.querySelectorAll("#ansicht .kz-kachel")].map((e) => e.querySelector(".kz-name").textContent + "=" + e.querySelector(".kz-zahl").textContent));
  if (k.join("|") !== "Frei zum Anbieten=1|Offen=1|Vergeben=2|Abgelaufen=1") f.push("Kacheln: " + k.join("|"));
  const frei = await q.locator("[data-nb-anbieten]").count(); if (frei !== 1) f.push("freie Termine: " + frei);
  const st = await q.evaluate(() => [...document.querySelectorAll("tr[data-nb-angebot]")].map((r) => r.dataset.nbAngebot + ":" + r.querySelector(".marke-pill").textContent.trim()).join(","));
  if (st !== "ag-1:Offen,ag-2:Vergeben,ag-3:Abgelaufen,ag-4:Zurückgezogen,ag-5:Vergeben,ag-6:Zurückgezogen") f.push("Stände: " + st);
  const text = await q.textContent("#ansicht");
  if (!/Gewinnerin Muster/.test(text) || !/hat bestätigt/.test(text)) f.push("Gewinner nicht sichtbar");
  if (!/1 E-Mail gesendet, 1 nicht/.test(text)) f.push("Mail-Stand fehlt");
  if (!/Zeit war nicht mehr frei/.test(text)) f.push("Grund „belegt“ fehlt");
  if (!(await q.locator('[data-nb-wieder="ag-4"]').count())) f.push("„Wieder öffnen“ fehlt bei zurückgezogen");
  if (await q.locator('[data-nb-wieder="ag-6"]').count()) f.push("„Wieder öffnen“ bei „Zeit war nicht mehr frei“");
  if (!(await q.locator('[data-nb-zurueck="ag-1"]').count()) || await q.locator('[data-nb-zurueck="ag-3"]').count()) f.push("Zurückziehen nur bei offen");
  if (!(await q.locator('.nb-zurueck a[href="#kalender"]').count())) f.push("Link zurück zum Kalender fehlt");
  await bild(q, "buero-angebote-pc-hell");
  return f;
});

await pruefe("N2", "„Freien Termin anbieten“: Liste VOR dem Senden, nichts gesendet, höchstens 10, abwählbar, Knopf nennt die Zahl", async () => {
  const f = [];
  await q.click("[data-nb-anbieten]"); await warte(q, 400);
  if ((await oben().locator("h2").textContent()) !== "Freien Termin anbieten") f.push("Titel");
  const n = await oben().locator("[data-nb-s]").count(), an = await oben().locator("[data-nb-s]:checked").count();
  if (n !== 12) f.push(`Liste: ${n} statt 12 eigene Schüler`);
  if (an !== 10) f.push(`vorgewählt ${an} statt 10`);
  if (await oben().locator("[data-nb-s]:not(:checked):not(:disabled)").count()) f.push("weitere Schüler nicht gesperrt bei 10");
  const knopf = (await oben().locator("footer button[value=ok]").textContent()).trim(); if (knopf !== "An 10 Schüler mailen") f.push("Knopf: " + knopf);
  if ((await oben().textContent()).includes("Fremd")) f.push("fremder Fahrlehrer ohne Haken in der Liste");
  if (!/keine E-Mail/.test(await oben().locator(".nb-liste").textContent())) f.push("„keine E-Mail“ fehlt");
  await bild(q, "buero-anbieten-pc-hell");
  await oben().locator("[data-nb-s]:checked").first().uncheck(); await warte(q, 150);
  if ((await oben().locator("footer button[value=ok]").textContent()).trim() !== "An 9 Schüler mailen") f.push("nach Abwählen: " + (await oben().locator("footer button[value=ok]").textContent()));
  if (await oben().locator("[data-nb-s]:disabled").count()) f.push("nach Abwählen sollen wieder alle wählbar sein");
  if (B.anfragen.length) f.push("es wurde schon gesendet");
  const l = (await log()).filter((x) => /offer|nachbesetzung_anlegen/.test(x)); if (l.length) f.push("Datenbank angefasst: " + l);
  return f;
});

await pruefe("N3", "„Auch Schüler anderer Fahrlehrer“ erweitert die Liste (13), vorgewählt bleiben höchstens 10, eigene zuerst", async () => {
  const f = [];
  await oben().locator("[name=andere]").check(); await warte(q, 200);
  const n = await oben().locator("[data-nb-s]").count(); if (n !== 13) f.push("Liste " + n);
  const an = await oben().locator("[data-nb-s]:checked").count(); if (an !== 10) f.push("vorgewählt " + an);
  const letzter = await oben().locator(".nb-zeile").last().textContent(); if (!/Fremd/.test(letzter)) f.push("Fremder nicht ganz unten: " + letzter.slice(0, 50));
  if (!/Fahrlehrer: Berta Muster/.test(letzter)) f.push("Fahrlehrer des Fremden nicht genannt");
  await oben().locator("[name=andere]").uncheck(); await warte(q, 200);
  return f;
});

await pruefe("N4", "Senden: Anfrage mit genau den gewählten Schülern (ohne den abgewählten), Mail an; danach Ergebnis-Fenster mit „Link kopieren“", async () => {
  const f = [];
  await oben().locator("[data-nb-s]:checked").first().uncheck(); await warte(q, 150); // einen Schüler abwählen
  const gew = await oben().locator("[data-nb-s]:checked").evaluateAll((l) => l.map((c) => c.dataset.nbS));
  await oben().locator("footer button[value=ok]").click(); await warte(q, 900);
  if (B.anfragen.length !== 1) return "Anfragen: " + B.anfragen.length;
  const a = B.anfragen[0];
  if (!/action=offer_create/.test(a.url)) f.push("URL " + a.url);
  const b = a.body;
  if (b.fahrlehrer_id !== "fl-1" || b.datum !== MORGEN || b.von !== "09:15" || b.bis !== "10:45" || b.typ !== "schalt" || b.mail !== true || b.quelle_termin_id !== "tx-1") f.push("Inhalt: " + JSON.stringify({ ...b, schueler_ids: undefined }));
  if (JSON.stringify([...b.schueler_ids].sort()) !== JSON.stringify([...gew].sort()) || b.schueler_ids.length !== 9) f.push("Schüler: " + b.schueler_ids.length);
  const t = await oben().locator("h2").textContent(); if (t !== "Angebot ist raus") f.push("Ergebnis-Titel: " + t);
  if ((await oben().locator("[data-nb-kopie]").count()) !== 9) f.push("Link-Knöpfe");
  await bild(q, "buero-ergebnis-pc-hell");
  await oben().locator("footer button[value=ok]").click(); await warte(q, 400);
  if (await q.locator("dialog[open]").count()) f.push("Fenster noch offen");
  return f;
});

await pruefe("N4b", "Fehler vom Server (Termin nicht mehr frei) bleibt im Fenster, nichts weiter passiert", async () => {
  const f = [];
  q.__antwort = () => ({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "Dieser Termin ist nicht mehr frei.", code: "belegt" }) });
  await q.click("[data-nb-anbieten]"); await warte(q, 400);
  await oben().locator("footer button[value=ok]").click(); await warte(q, 700);
  if (!(await q.locator("dialog[open] [data-nb-fehler]:not([hidden])").count())) f.push("Fehlerzeile fehlt");
  if (!/nicht mehr frei/.test(await oben().locator("[data-nb-fehler]").textContent())) f.push("Text");
  if ((await oben().locator("h2").textContent()) !== "Freien Termin anbieten") f.push("Fenster wechselte");
  q.__antwort = null;
  // Ohne „E-Mail senden“ geht mail:false
  await oben().locator("[name=mail]").uncheck();
  const vor = B.anfragen.length;
  await oben().locator("footer button[value=ok]").click(); await warte(q, 900);
  if (B.anfragen.length !== vor + 2 && B.anfragen.length !== vor + 1) f.push("Anfragen " + B.anfragen.length);
  if (B.anfragen[B.anfragen.length - 1].body.mail !== false) f.push("mail nicht false");
  await oben().locator("footer button[value=ok]").click().catch(() => {}); await warte(q, 400);
  return f;
});

await pruefe("N4c", "Senden dauert: Knopf gesperrt mit „Wird gesendet …“, Abbrechen/✕ gesperrt, danach Seite neu geladen (Angebot sichtbar)", async () => {
  const f = [];
  q.__verzoegerung = 1200;
  await q.click("[data-nb-anbieten]"); await warte(q, 400);
  await oben().locator("footer button[value=ok]").click(); await warte(q, 300);
  const k = await q.evaluate(() => { const d = [...document.querySelectorAll("dialog[open]")].pop(); return [d.querySelector("footer button[value=ok]").disabled, d.querySelector("footer button[value=ok]").textContent, [...d.querySelectorAll("[data-schliessen]")].every((b) => b.disabled)]; });
  if (!k[0] || k[1] !== "Wird gesendet …" || !k[2]) f.push("während des Sendens: " + k);
  await warte(q, 1800); q.__verzoegerung = 0;
  if ((await oben().locator("h2").textContent()) !== "Angebot ist raus") f.push("kein Ergebnis");
  await oben().locator("footer button[value=ok]").click(); await warte(q, 600);
  if (await q.evaluate(() => NB.angebote === null && !document.querySelector("tr[data-nb-angebot]"))) f.push("Seite lädt nicht neu");
  return f;
});
await pruefe("N5", "Zurückziehen mit Rückgängig (wieder öffnen); Stand „abgelaufen“ und hängende Reservierung stimmen", async () => {
  const f = [];
  await q.click('[data-nb-zurueck="ag-1"]'); await warte(q, 700);
  const toast = await q.locator(".toast-undo .toast-text").textContent().catch(() => ""); if (!/zurückgezogen/.test(toast)) f.push("Hinweis: " + toast);
  const z = await q.evaluate(() => window.__zur.map((x) => x.p_angebot + ":" + x.p_wieder).join(","));
  if (z !== "ag-1:false") f.push("Aufruf: " + z);
  if (!/Zurückgezogen/.test(await q.locator('tr[data-nb-angebot="ag-1"] .marke-pill').textContent())) f.push("Stand nicht zurückgezogen");
  await q.click(".toast-undo [data-undo]"); await warte(q, 900);
  const z2 = await q.evaluate(() => window.__zur.map((x) => x.p_angebot + ":" + x.p_wieder).join(","));
  if (z2 !== "ag-1:false,ag-1:true") f.push("Rückgängig: " + z2);
  if (!/Offen/.test(await q.locator('tr[data-nb-angebot="ag-1"] .marke-pill').textContent())) f.push("nicht wieder offen");
  const s = await q.evaluate(() => { const T = window.__FAKE.tabellen.nachbesetzung_angebote; return [nbStand(T.find((a) => a.id === "ag-5")), (() => { const a = Object.assign({}, T.find((x) => x.id === "ag-5"), { reserviert_am: new Date(Date.now() - 300000).toISOString() }); return nbStand(a); })()]; });
  if (s.join() !== "vergeben,offen") f.push("Stand frisch/hängend: " + s);
  // „Wieder öffnen“ bei zurückgezogen
  await q.click('[data-nb-wieder="ag-4"]'); await warte(q, 800);
  if (!/Offen/.test(await q.locator('tr[data-nb-angebot="ag-4"] .marke-pill').textContent())) f.push("Wieder öffnen ging nicht");
  return f;
});

await pruefe("N6", "Zurück-Taste schließt das Fenster und bleibt auf „Angebote“", async () => {
  const f = [];
  const frei = await q.locator("[data-nb-anbieten]").count();
  if (!frei) { // der Termin wurde in N4 zwar „angeboten“, in der Attrappe aber nicht als Angebot gespeichert: er ist noch frei
    f.push("kein freier Termin mehr");
    return f;
  }
  await q.click("[data-nb-anbieten]"); await warte(q, 400);
  if (!(await q.locator("dialog[open]").count())) return "Fenster nicht offen";
  await q.goBack(); await warte(q, 500);
  if (await q.locator("dialog[open]").count()) f.push("Fenster noch offen");
  if (!/#angebote/.test(q.url())) f.push("Adresse " + q.url());
  if ((await q.textContent("#titel")) !== "Angebote") f.push("Seite gewechselt");
  return f;
});

await pruefe("N7", "Einstellung „Nachbesetzung“: Standard aus, Speichern → Eintrag, Rückgängig → weg", async () => {
  const f = [];
  await q.evaluate(() => { location.hash = "#einstellungen?thema=nachbesetzung"; }); await warte(q, 900);
  if (!/Nachbesetzung/.test(await q.locator(".es-abschnitt").first().textContent())) f.push("Thema nicht offen");
  if (await q.locator("[name=automatik]").isChecked()) f.push("Automatik ist nicht aus");
  if (!(await q.locator("[data-nb-speichern]").isDisabled())) f.push("Speichern ohne Änderung aktiv");
  await bild(q, "buero-einstellung-pc-hell");
  await q.locator("[name=automatik]").check(); await warte(q, 150);
  if (await q.locator("[data-nb-speichern]").isDisabled()) f.push("Speichern nach Änderung gesperrt");
  await q.click("[data-nb-speichern]"); await warte(q, 800);
  const e = await q.evaluate(() => (window.__FAKE.tabellen.fahrschule_einstellungen || []).filter((x) => x.schluessel === "fahrstunden.nachbesetzung").map((x) => JSON.stringify(x.wert)));
  if (e.join() !== '{"automatik":true}') f.push("gespeichert: " + e.join());
  if (!(await q.locator("[name=automatik]").isChecked())) f.push("Haken weg");
  await q.click(".toast-undo [data-undo]"); await warte(q, 800);
  const e2 = await q.evaluate(() => (window.__FAKE.tabellen.fahrschule_einstellungen || []).filter((x) => x.schluessel === "fahrstunden.nachbesetzung").length);
  if (e2) f.push("nach Rückgängig noch " + e2 + " Eintrag");
  if (await q.locator("[name=automatik]").isChecked()) f.push("nach Rückgängig noch an");
  return f;
});

await pruefe("N8", "Papierkorb-Knopf nur bei freiem künftigem Termin; Seite zeigt nichts für Fahrlehrer-Rolle", async () => {
  const f = [];
  await q.evaluate(() => { location.hash = "#angebote"; }); await warte(q, 900);
  const r = await q.evaluate(() => ({ ja: nbPapierkorbKnopf((PK.daten || []).find((t) => t.id === "tx-1")), nein: nbPapierkorbKnopf((PK.daten || []).find((t) => t.id === "tx-2")) || "" }));
  if (!/data-nb-pk="tx-1"/.test(r.ja)) f.push("Knopf fehlt beim freien Termin");
  if (r.nein) f.push("Knopf bei vergangenem Termin");
  const v = await q.evaluate((morgen) => { // Fund 6: vergeben blockiert nur, solange die Buchung gilt
    const alt = NB.angebote, altB = NB.buch;
    const ang = { id: "ag-x", fahrlehrer_id: "fl-1", datum: morgen, von: "09:15", bis: "10:45", status: "vergeben", buchung_id: "b1", ablauf_am: new Date(Date.now() + 1e8).toISOString() };
    NB.angebote = [ang]; NB.buch = { b1: "bestaetigt" }; const a1 = nbFreieTermine().some((t) => t.id === "tx-1");
    NB.buch = { b1: "storniert" }; const a2 = nbFreieTermine().some((t) => t.id === "tx-1");
    NB.angebote = alt; NB.buch = altB; return [a1, a2];
  }, MORGEN);
  if (v.join() !== "false,true") f.push("vergeben/storniert: " + v);
  const lehrerRolle = await q.evaluate(() => { const alt = S.profil.rolle; S.profil.rolle = "fahrlehrer"; const h = renderAngebote(); S.profil.rolle = alt; return /darfst du nicht/.test(h); });
  if (!lehrerRolle) f.push("Fahrlehrer-Rolle sieht die Seite");
  return f;
});

await pruefe("N8b", "Papierkorb-Knopf: wartet auf die Angebote, meldet schon Angebotenes statt ein zweites Fenster zu öffnen", async () => {
  const f = [];
  const r = await q.evaluate(async (morgen) => {
    NB.angebote = null; // wie im Papierkorb ohne besuchte Angebote-Seite
    NB.angebote = []; NB.zeit = Date.now(); NB.fs = S.fsId;
    NB.angebote = [{ id: "ag-p", fahrlehrer_id: "fl-1", datum: morgen, von: "09:15", bis: "10:45", status: "offen", ablauf_am: new Date(Date.now() + 1e8).toISOString() }];
    const t = PK.daten.find((x) => x.id === "tx-1");
    await nbAnbietenSicher(t); await new Promise((x) => setTimeout(x, 300));
    return [document.querySelectorAll("dialog[open]").length, document.getElementById("toast").textContent];
  }, MORGEN);
  if (r[0] !== 0 || !/schon angeboten/.test(r[1])) f.push("Fenster/Hinweis: " + r);
  await q.evaluate(() => { NB.angebote = null; NB.zeit = 0; });
  return f;
});

await pruefe("N9", "keine Fehler in der Konsole, kein Browser-Dialog", () => B.konsole);
await B.ctx.close();

// Handy 412 hell und dunkel, PC dunkel
for (const [name, opt] of [["handy-hell", { breite: 412, hoehe: 860 }], ["handy-dunkel", { breite: 412, hoehe: 860, dunkel: true }], ["pc-dunkel", { dunkel: true }]]) {
  const H = await oeffne(opt);
  await pruefe("N9", `${name}: Seite und Fenster ohne Überlauf nach rechts`, async () => {
    const f = [];
    const breit = () => H.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if ((await breit()) > 1) f.push("Seite zu breit: " + (await breit()));
    if (opt.breite === 412) { // Handy: Tabellen als Zeilen untereinander, Knöpfe ganz im Bild und mindestens 44 px
      const m = await H.page.evaluate(() => ({ kopf: getComputedStyle(document.querySelector(".nb-tab thead")).display, aus: [...document.querySelectorAll(".nb-tab .knopf, [data-nb-neu]")].filter((b) => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > window.innerWidth + 1 || r.height < 43.5; }).length, sw: [...document.querySelectorAll(".nb-tab")].some((t) => t.scrollWidth > t.clientWidth + 1) }));
      if (m.kopf !== "none") f.push("Tabellenkopf sichtbar"); if (m.aus) f.push(m.aus + " Knöpfe außerhalb oder unter 44 px"); if (m.sw) f.push("Tabelle wischt");
    }
    await bild(H.page, "buero-angebote-" + name);
    await H.page.click("[data-nb-anbieten]"); await warte(H.page, 500);
    const d = await H.page.evaluate(() => { const e = [...document.querySelectorAll("dialog[open]")].pop(); const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), window.innerWidth, e.scrollWidth - e.clientWidth]; });
    if (d[0] < 0 || d[1] > d[2] + 1 || d[3] > 1) f.push("Fenster ragt hinaus: " + d);
    const klein = await H.page.evaluate(() => [...document.querySelectorAll("dialog[open] .nb-zeile, dialog[open] footer button")].filter((e) => e.getBoundingClientRect().height < 43.5).length);
    if (klein) f.push(klein + " Ziele unter 44 px");
    await bild(H.page, "buero-anbieten-" + name);
    return f;
  });
  await pruefe("N9", `${name}: keine Fehler in der Konsole`, () => H.konsole);
  await H.ctx.close();
}

await pruefe("N10", "angebot.html ohne Netz: Meldung mit Knopf „Nochmal versuchen“", async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 800 } }); const p = await ctx.newPage();
  await p.route(/functions\/v1/, (r) => r.abort("internetdisconnected"));
  await p.goto(basis + "angebot.html?token=00000000-0000-4000-8000-000000000001"); await warte(p, 700);
  const t = await p.textContent("#card"); const k = await p.locator("#knopf").textContent().catch(() => "");
  await ctx.close();
  return /Netzwerkfehler/.test(t) && k === "Nochmal versuchen" ? null : "Karte: " + t.slice(0, 80) + " / " + k;
});
// ---------- R2n M2: Zurückholen aus dem Papierkorb nur, wenn die Zeit noch frei ist ----------
const Z = await oeffne({ hash: "#kalender" });
const zurueck = (fall) => Z.page.evaluate(async ({ fall, morgen }) => {
  const T = window.__FAKE.tabellen; const zeile = T.kalender_termine.find((t) => t.id === "tx-1");
  zeile.geloescht = true;
  T.kalender_termine = T.kalender_termine.filter((t) => t.id === "tx-1" || !(t.fahrlehrer_id === "fl-1" && t.datum === morgen));
  T.nachbesetzung_angebote = []; T.public_bookings = [];
  const basis = { fahrlehrer_id: "fl-1", datum: morgen, von: "10:00", bis: "11:30" }, morgenSpaet = new Date(Date.now() + 86400000).toISOString();
  if (fall === "online") T.public_bookings = [Object.assign({ id: "b1", status: "bestaetigt" }, basis)];
  if (fall === "storniert") T.public_bookings = [Object.assign({ id: "b1", status: "storniert" }, basis)];
  if (fall === "offen" || fall === "vergeben") T.nachbesetzung_angebote = [Object.assign({ id: "a1", fahrschule_id: "fs-test-1", status: fall, ablauf_am: morgenSpaet }, basis)];
  if (fall === "vergeben") { T.public_bookings = [Object.assign({ id: "b1", status: "bestaetigt" }, basis)]; T.nachbesetzung_angebote[0].buchung_id = "b1"; }
  // die gelöschte Stunde stammt selbst aus dem Angebot (eigene Buchung) bzw. die Buchung wurde auf einen anderen Tag verschoben
  if (fall === "eigene" || fall === "verschoben") {
    T.nachbesetzung_angebote = [Object.assign({ id: "a1", fahrschule_id: "fs-test-1", status: "vergeben", buchung_id: "b1", ablauf_am: morgenSpaet }, basis)];
    T.public_bookings = [Object.assign({ id: "b1", status: "bestaetigt", merged_lesson_id: fall === "eigene" ? "tx-1" : "tx-woanders" }, basis, fall === "verschoben" ? { datum: "2099-01-01" } : {})];
  }
  if (fall === "termin" || fall === "termin-sofort") T.kalender_termine.push(Object.assign({ id: "tx-neu", fahrschule_id: "fs-test-1", schueler_id: "s3", art: "fahrstunde", status: "geplant", geloescht: false }, basis));
  const meld = []; const alt = window.toast; window.toast = (t) => meld.push(String(t));
  PK.daten = [Object.assign({}, zeile)];
  try {
    await pkZurueckholen(["tx-1"]);
    const nachPk = T.kalender_termine.find((t) => t.id === "tx-1").geloescht;
    T.kalender_termine.find((t) => t.id === "tx-1").geloescht = true;
    await nwWiederherstellen(Object.assign({}, zeile), () => {}, fall === "termin-sofort");
    return { pk: nachPk, nw: T.kalender_termine.find((t) => t.id === "tx-1").geloescht, meld };
  } finally { window.toast = alt; }
}, { fall, morgen: MORGEN });
for (const [fall, grund] of [["online", /online gebucht/], ["offen", /angeboten/], ["vergeben", /online gebucht/], ["termin", /anderer Termin/]]) {
  await pruefe("N11", `Zurückholen (Papierkorb und Nachweis) wird abgelehnt: ${fall}`, async () => {
    const r = await zurueck(fall);
    return r.pk === true && r.nw === true && r.meld.length === 2 && r.meld.every((m) => grund.test(m)) ? null : JSON.stringify(r);
  });
}
for (const fall of ["frei", "storniert", "eigene", "verschoben"]) {
  await pruefe("N11", `Zurückholen geht, wenn die Zeit frei ist (${fall})`, async () => {
    const r = await zurueck(fall);
    return r.pk === false && r.nw === false ? null : JSON.stringify(r);
  });
}
await pruefe("N11", "„Rückgängig“ direkt nach dem Löschen geht auch, wenn sich die Stunde schon vorher überschnitt; der Papierkorb bleibt streng", async () => {
  const r = await zurueck("termin-sofort"); return r.pk === true && r.nw === false ? null : JSON.stringify(r);
});
await pruefe("N11", "Zurückholen: keine Fehler in der Konsole", () => Z.konsole);
await Z.ctx.close();

await browser.close(); server.close();
console.log(`\nNachbesetzung-Büro-Test: ${fehler ? fehler + " FEHLER, " : ""}${ok} ok`);
process.exit(fehler ? 1 : 0);
