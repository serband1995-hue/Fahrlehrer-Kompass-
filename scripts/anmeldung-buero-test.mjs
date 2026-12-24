// R2 / T2: Büro-Seite „Anmeldungen“, Einstellungen › Online-Anmeldung und Vertrag-Teil, je Rolle (Büro, Leitung, Super-Admin), mit Datenbank-Attrappe.
// Prüft: Leistenpunkt mit Zähler, Kacheln, Reiter, Dubletten-Hinweis, Ablehnen/Rückgängig/Papierkorb/Wiederherstellen, Ansehen und Ändern (mit Prüfung),
// Übernehmen mit EINEM Klick (gleiche Anlage-Logik wie „Schüler anlegen“: Felder, Geburtsdatum in ausbildung, Notiz), Dubletten-Rückfrage,
// „Zurück auf neu“, Zurück-Taste, Link an/aus/neu mit QR-Download, Vertrag nur für den Super-Admin (Links, Eltern-Link bei unter 18, PDF),
// Datenbank noch nicht bereit (kein Absturz), keine JS-Fehler. Bilder: ANMELDUNG_BILDER=/pfad
// Aufruf: NODE_PATH=$(npm root -g) node scripts/anmeldung-buero-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const BILDER = process.env.ANMELDUNG_BILDER || ""; if (BILDER) await mkdir(BILDER, { recursive: true });
const { bauDaten } = require("../buero-vorfuehrung.js");
const fake = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
const server = createServer(async (req, res) => {
  try { const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""); const d = await readFile(join(ROOT, pfad === "/" ? "buero.html" : pfad)); res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" }); res.end(d); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let okZahl = 0, fehlerZahl = 0;
async function pruefe(id, text, fn) {
  let r; try { r = await fn(); } catch (e) { r = "Test-Ausnahme: " + String(e.message || e).split("\n")[0]; }
  if (r === undefined || r === null || r === true || (Array.isArray(r) && !r.length)) { okZahl++; console.log(`ok  ${id} ${text}`); return; }
  fehlerZahl++; console.log(`FEHLER  ${id} ${text}: ${Array.isArray(r) ? r.join(" · ") : r}`);
}
const warte = (p, ms = 250) => p.waitForTimeout(ms);
const tab = (page, t) => page.evaluate((x) => JSON.parse(JSON.stringify(window.__FAKE.tabellen[x] || [])), t);
const foto = async (page, name) => { if (BILDER) await page.screenshot({ path: join(BILDER, name + ".png"), fullPage: false }); };
const heute = new Date().toISOString().slice(0, 10);
const vor = (jahre) => new Date(Date.now() - jahre * 365.25 * 864e5).toISOString().slice(0, 10);

async function oeffne(B, { viewport = { width: 1366, height: 860 }, dunkel = false, ohneTabellen = false, hash = "#anmeldungen" } = {}) {
  const ctx = await browser.newContext({ viewport, colorScheme: dunkel ? "dark" : "light", acceptDownloads: true });
  const page = await ctx.newPage(); const js = []; page.on("pageerror", (e) => js.push(String(e)));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  const daten = bauDaten(heute); const fs = daten.tabellen.fahrschulen[0].id;
  const vorhanden = daten.tabellen.schueler.find((x) => x.fahrschule_id === fs && x.status === "aktiv" && !x.inaktiv_seit && x.telefon);
  await page.addInitScript((a) => {
    const { d, ses, fsId, vh, a2geb, vor18, ohne } = a;
    // Spaltenrechte der Datenbank nachbilden: select/returning „*“ (oder ip_hash) auf anmeldungen gibt „permission denied“
    let sb; Object.defineProperty(window, "supabase", { configurable: true, get: () => sb, set(v) { sb = { ...v, createClient: (...x) => { const c = v.createClient(...x); const o = c.from; c.from = (n) => { const q = o(n); if (n === "anmeldungen") { const s = q.select.bind(q); q.select = (col) => { if (!col || col === "*" || /ip_hash/.test(col)) q.ausfuehren = () => ({ data: null, error: { message: "permission denied for table anmeldungen" } }); return s(col); }; } return q; }; return c; } }; } });
    const F = window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: ses };
    const eint = (n) => `2026-12-${String(n).padStart(2, "0")}T0${n % 9}:15:00Z`;
    const basis = { fahrschule_id: fsId, datenschutz_am: "2026-12-20T08:00:00Z", geaendert_am: "2026-12-20T08:00:00Z", geloescht_am: null, schueler_id: null, uebernommen_am: null };
    if (!ohne) {
      d.tabellen.anmeldungen = [
        { ...basis, id: "a1", status: "neu", vorname: "Mia", nachname: "Anmeldung", geburtsdatum: "2000-05-17", telefon: "0151 2345678", email: "mia@example.org", strasse: "Weg 1", plz: "12345", ort: "Musterstadt", klasse: "B+BE", vorbesitz: ["AM"], nachricht: "Ich fahre lieber nachmittags.", eingegangen_am: eint(5) },
        { ...basis, id: "a2", status: "neu", vorname: "Jule", nachname: "Jung", geburtsdatum: a2geb, telefon: "0170 5550001", email: "jule@example.org", strasse: "Gasse 2", plz: "54321", ort: "Beispielort", klasse: "B", vorbesitz: [], nachricht: null, eingegangen_am: eint(4) },
        { ...basis, id: "a3", status: "neu", vorname: "Doppelt", nachname: "Dabei", geburtsdatum: "1999-01-02", telefon: vh.telefon, email: "doppelt@example.org", strasse: "Platz 3", plz: "11111", ort: "Altstadt", klasse: "B", vorbesitz: [], nachricht: null, eingegangen_am: eint(3) },
        { ...basis, id: "a4", status: "abgelehnt", geloescht_am: "2026-12-19T10:00:00Z", vorname: "Weg", nachname: "Papierkorb", geburtsdatum: "1990-01-01", telefon: "0160 1112223", email: "weg@example.org", strasse: "Straße 4", plz: "22222", ort: "Ort", klasse: "C", vorbesitz: ["B"], nachricht: null, eingegangen_am: eint(2) },
      ];
      d.tabellen.anmelde_links = [{ fahrschule_id: fsId, token: "ab".repeat(32), aktiv: false }];
      d.tabellen.anmelde_vertraege = [];
    }
    d.tabellen.fahrschule_pakete.push({ id: "p-an", fahrschule_id: fsId, name: "Test-Paket", reihenfolge: 9, aktiv: true, klasse: "B", posten: [{ art: "grundbetrag", bezeichnung: "Grundbetrag", anzahl: 1, preis_cent_fest: 100000 }] });
    d.tabellen.schueler_pakete = [];
    if (ohne) F.fehler = { anmeldungen: 'relation "public.anmeldungen" does not exist', anmelde_links: 'relation "public.anmelde_links" does not exist', anmelde_vertraege: 'relation "public.anmelde_vertraege" does not exist' };
    // RPCs wie die Datenbankfunktionen der Migration 20261221_r2_t2_01 (Vertrag: nur Super-Admin, solange vertrag_fuer_alle() = false)
    F.rpcs = F.rpcs || {};
    const T = (n) => F.tabellen[n] || (F.tabellen[n] = []);
    const link = (fs) => { let l = T("anmelde_links").find((x) => x.fahrschule_id === fs); if (!l) { l = { fahrschule_id: fs, token: "7".repeat(64), aktiv: false }; T("anmelde_links").push(l); } return l; };
    F.rpcs.anmeldung_link_holen = (x) => ({ ...link(x.p_fs) });
    F.rpcs.anmeldung_link_schalten = (x) => { const l = link(x.p_fs); l.aktiv = !!x.p_aktiv; return { ...l }; };
    let nr = 0; F.rpcs.anmeldung_link_erneuern = (x) => { const l = link(x.p_fs); l.token = String(++nr).repeat(64).slice(0, 64); l.aktiv = false; return { ...l }; };
    F.rpcs.anmeldung_vertrag_vorbereiten = (x) => {
      const me = T("profiles").find((p) => p.id === F.session.user.id);
      if (!me || me.rolle !== "super_admin") throw new Error("Der Ausbildungsvertrag ist noch nicht freigegeben");
      const an = T("anmeldungen").find((y) => y.id === x.p_anmeldung); const minder = an.geburtsdatum > vor18;
      const alt = T("anmelde_vertraege"); const i = alt.findIndex((v) => v.anmeldung_id === an.id); if (i >= 0) alt.splice(i, 1);
      alt.push({ id: "v-" + an.id, anmeldung_id: an.id, fahrschule_id: an.fahrschule_id, status: "offen", eltern_noetig: minder, eltern_bis: minder ? new Date(Date.now() + 14 * 864e5).toISOString() : null, schueler_unterschrieben_am: null, eltern_unterschrieben_am: null, eltern_name: null, dokument_id: null, pdf_am: null, text_version: "entwurf-2026-12-21", erstellt_am: new Date().toISOString() });
      return { schueler_token: "5".repeat(64), eltern_token: minder ? "6".repeat(64) : null, eltern_bis: minder ? new Date(Date.now() + 14 * 864e5).toISOString() : null, eltern_noetig: minder };
    };
    F.rpcs.anmeldung_vertrag_zurueckziehen = (x) => { const v = T("anmelde_vertraege"); const i = v.findIndex((y) => y.anmeldung_id === x.p_anmeldung); if (i >= 0) v.splice(i, 1); return true; };
    F.functions = F.functions || {};
    F.functions["public-anmeldung"] = (b) => {
      if (b.action === "vertrag_pdf") return { ok: true, dateiname: "Ausbildungsvertrag-Test.pdf", pdf_base64: btoa("%PDF-1.4\n%%EOF\n") };
      if (b.action === "vertrag_ablegen") { const v = T("anmelde_vertraege").find((y) => y.anmeldung_id === b.anmeldung_id); if (!v) return { ok: false, error: "Vertrag nicht gefunden" }; v.dokument_id = "doc-1"; v.pdf_am = new Date().toISOString(); const an = T("anmeldungen").find((y) => y.id === b.anmeldung_id); T("schueler_dokumente").push({ id: "doc-1", art: "vertrag", fahrschule_id: an.fahrschule_id, schueler_id: an.schueler_id, geloescht_am: null }); return { ok: true, dokument_id: "doc-1" }; }
      return { ok: false, error: "?" };
    };
  }, { d: daten, ses: { user: { id: B.id, email: B.id + "@example.org" } }, fsId: fs, vh: vorhanden, a2geb: vor(16.5), vor18: vor(18), ohne: ohneTabellen });
  await page.goto(basis + "buero.html" + hash); await warte(page, 800);
  const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1200 }).catch(() => null);
  if (frage) { await page.click('#werListe button:has-text("Paula Muster")'); await page.keyboard.type("7352", { delay: 20 }); await warte(page, 600); }
  await page.waitForFunction(() => window.BAnmeldung && BAnmeldung._stand.da !== null, null, { timeout: 8000 }).catch(() => {}); await warte(page, 600); // Anmeldungen werden nach dem Laden der Büro-Daten geholt
  await page.evaluate((h) => { location.hash = h === "#heute" ? "#schueler" : h; }, hash); await warte(page, 300);
  await page.evaluate((h) => { location.hash = h; }, hash); await warte(page, 900);
  return { ctx, page, js };
}
// Kein eigener Leistenpunkt mehr (Anmeldungen hängen unter „Schüler“): da = Punkt in der Leiste, zahl = neue Anmeldungen
const zahlNav = (page) => page.evaluate(() => ({ da: !!document.querySelector('#nav a[href="#anmeldungen"]'), zahl: String(BAnmeldung._stand.liste.filter((a) => a.status === "neu").length) }));
const zeilen = (page) => page.evaluate(() => [...document.querySelectorAll("#ansicht [data-an-zeile]")].map((r) => r.dataset.anZeile));
const toastText = (page) => page.evaluate(() => (document.getElementById("toast") || {}).textContent || "");
const dlgOffen = (page) => page.locator("dialog[open]").count();
async function schliesseAlle(page) {
  for (let i = 0; i < 8 && (await dlgOffen(page)); i++) {
    const d = page.locator("dialog[open]").last();
    if (/verwerfen/i.test(await d.textContent())) await d.locator("footer button[value=ok]").click().catch(() => {});
    else await d.locator("footer [data-schliessen]").first().click().catch(() => {});
    await warte(page, 250);
  }
}
const ROLLEN = [{ n: "Büro", id: "bu-1", sa: false }, { n: "Leitung", id: "ad-1", sa: false }, { n: "Super-Admin", id: "sa-1", sa: true }];

for (const B of ROLLEN) {
  const { ctx, page, js } = await oeffne(B);
  const P = `[${B.n}]`;
  await pruefe("B1", `${P} Kein eigener Leistenpunkt; Hinweis „3 neue Anmeldungen“ auf Schüler führt hin (Schüler bleibt markiert), Seite mit 4 Kacheln, Reiter Neu/Übernommen/Papierkorb`, async () => {
    const n = await zahlNav(page), k = await page.locator("#ansicht .kz-kachel").count(), t = await page.locator("#ansicht .an-reiter .tab").allTextContents();
    await page.evaluate(() => { location.hash = "#schueler"; }); await warte(page, 600);
    const banner = (await page.locator(".an-hinweis").textContent().catch(() => "")) || ""; const grp = await page.evaluate(() => document.querySelector('#nav a[aria-current="page"]') && document.querySelector('#nav a[aria-current="page"]').getAttribute("href"));
    await page.click(".an-hinweis a"); await warte(page, 700);
    const gruppeAn = await page.evaluate(() => document.querySelector('#nav a[aria-current="page"]') && document.querySelector('#nav a[aria-current="page"]').getAttribute("href"));
    if (!/3 neue Anmeldungen ansehen/.test(banner) || grp !== "#schueler" || gruppeAn !== "#schueler" || !/#anmeldungen/.test(await page.evaluate(() => location.hash))) return `Hinweis „${banner}“, Leiste ${grp}/${gruppeAn}`;
    return (!n.da && n.zahl === "3" && k === 4 && t.length === 3 && /Neu\s*3/.test(t[0]) && /Papierkorb\s*1/.test(t[2])) || `Nav ${JSON.stringify(n)}, Kacheln ${k}, Reiter ${t}`;
  });
  await pruefe("B2", `${P} Neu: 3 Anmeldungen; „unter 18“ bei Jule, „Schon da?“ bei der Dublette (gleiche Telefonnummer)`, async () => {
    const z = await zeilen(page), t = await page.textContent("#ansicht");
    return (JSON.stringify(z) === JSON.stringify(["a1", "a2", "a3"]) && /unter 18/.test(t) && /Schon da\? Telefonnummer/.test(t)) || `Zeilen ${z}`;
  });
  if (B.n === "Büro") await foto(page, "buero-anmeldungen-pc-hell");
  await pruefe("B3", `${P} kein Vertrags-Teil: ${B.sa ? "Super-Admin sieht ihn" : "Büro/Leitung sehen keinen Vertrag (Schalter aus)"}`, async () => {
    await page.click('[data-an-ansehen="a2"]'); await page.waitForSelector("dialog[open]"); await warte(page, 200);
    const da = await page.locator("dialog[open] #anVertrag").count(), t = await page.textContent("dialog[open]");
    if (B.sa) { await foto(page, "buero-anmeldung-dialog-superadmin-pc"); }
    await page.keyboard.press("Escape"); await warte(page, 200); if (await dlgOffen(page)) await page.click("dialog[open] [data-schliessen]").catch(() => {});
    return (B.sa ? da === 1 && /Entwurf – vom Anwalt prüfen lassen/.test(t) : da === 0 && !/Ausbildungsvertrag/.test(t)) || `Vertragsblock ${da}`;
  });
  await pruefe("B4", `${P} Ablehnen → Papierkorb, Zähler 2, „Rückgängig“ holt sie zurück`, async () => {
    await page.click('[data-an-ablehnen="a3"]'); await warte(page, 400);
    const a = await tab(page, "anmeldungen"), n = await zahlNav(page), z = await zeilen(page);
    const weg = a.find((x) => x.id === "a3"); const f = [];
    if (weg.status !== "abgelehnt" || !weg.geloescht_am || n.zahl !== "2" || z.includes("a3")) f.push(`Ablehnen: ${weg.status}/${weg.geloescht_am}/${n.zahl}/${z}`);
    await page.locator(".toast-undo [data-undo]").click(); await warte(page, 400);
    const b = (await tab(page, "anmeldungen")).find((x) => x.id === "a3"); if (b.status !== "neu" || b.geloescht_am) f.push("Rückgängig: " + b.status); return f;
  });
  await pruefe("B5", `${P} Papierkorb: Eintrag da, „Wiederherstellen“ bringt ihn zu „Neu“`, async () => {
    await page.click('.an-reiter .tab:has-text("Papierkorb")'); await warte(page, 400);
    const z = await zeilen(page); if (JSON.stringify(z) !== '["a4"]') return "Papierkorb: " + z;
    await page.click('[data-an-holen="a4"]'); await warte(page, 400);
    const a = (await tab(page, "anmeldungen")).find((x) => x.id === "a4");
    await page.click('.an-reiter .tab:has-text("Neu")'); await warte(page, 300);
    const neu = await zeilen(page);
    // wieder in den Papierkorb, damit der Rest gleich bleibt
    await page.click('[data-an-ablehnen="a4"]'); await warte(page, 300);
    return (a.status === "neu" && !a.geloescht_am && neu.includes("a4")) || `${a.status} ${neu}`;
  });
  await pruefe("B6", `${P} Zurück-Taste: Reiter Papierkorb → Zurück → Neu`, async () => {
    await page.click('.an-reiter .tab:has-text("Papierkorb")'); await warte(page, 300); const h1 = await page.evaluate(() => location.hash);
    await page.goBack(); await warte(page, 400); const h2 = await page.evaluate(() => location.hash);
    return (/reiter=abgelehnt/.test(h1) && !/reiter=abgelehnt/.test(h2) && (await zeilen(page)).length === 3) || `${h1} → ${h2}`;
  });
  await pruefe("B7", `${P} Ansehen/Ändern: falsche E-Mail wird nicht gespeichert, neue Telefonnummer schon; Zurück-Taste schließt das Fenster`, async () => {
    await page.click('[data-an-ansehen="a1"]'); await page.waitForSelector("dialog[open]"); await warte(page, 200);
    const d = page.locator("dialog[open]"); const f = [];
    if ((await d.locator('[name="vorname"]').inputValue()) !== "Mia" || (await d.locator('[name="klasse"]').inputValue()) !== "B+BE" || !(await d.locator('[name="vorbesitz"][value="AM"]').isChecked())) f.push("Felder falsch");
    await d.locator('[name="email"]').fill("keine-mail"); await d.locator("footer button[value=ok]").click(); await warte(page, 300);
    if (!(await dlgOffen(page)) || (await tab(page, "anmeldungen")).find((x) => x.id === "a1").email !== "mia@example.org") f.push("falsche E-Mail wurde gespeichert");
    await d.locator('[name="email"]').fill("Mia.Neu@Example.org"); await d.locator('[name="telefon"]').fill("0151 9999999"); await d.locator("footer button[value=ok]").click(); await warte(page, 500);
    const a = (await tab(page, "anmeldungen")).find((x) => x.id === "a1"); if (a.telefon !== "0151 9999999" || a.email !== "mia.neu@example.org") f.push(`nicht gespeichert: ${a.telefon} ${a.email}`);
    await page.click('[data-an-ansehen="a1"]'); await page.waitForSelector("dialog[open]"); await page.goBack(); await warte(page, 400);
    if (await dlgOffen(page)) f.push("Fenster blieb offen"); if (!/anmeldungen/.test(await page.evaluate(() => location.hash))) f.push("Seite verlassen"); return f;
  });
  await pruefe("B8", `${P} Übernehmen mit einem Klick: Schüler mit denselben Feldern wie „Schüler anlegen“, Geburtsdatum, Notiz; Anmeldung = übernommen`, async () => {
    const vorher = (await tab(page, "schueler")).length;
    await page.click('[data-an-uebernehmen="a1"]'); await warte(page, 1200);
    const s = (await tab(page, "schueler")); const neu = s.find((x) => x.name === "Mia Anmeldung"); const f = [];
    if (s.length !== vorher + 1 || !neu) return `kein neuer Schüler (${s.length} statt ${vorher + 1}) · Dialog offen: ${await dlgOffen(page)} · Toast: ${await toastText(page)}`;
    const soll = { telefon: "0151 9999999", email: "mia.neu@example.org", strasse: "Weg 1", plz: "12345", ort: "Musterstadt", klasse: "B+BE", ausbildungsart: "ersterwerb", status: "aktiv", fahrlehrer_id: null };
    for (const [k, v] of Object.entries(soll)) if (neu[k] !== v) f.push(`${k}: ${neu[k]}`);
    if (JSON.stringify(neu.vorbesitz) !== '["AM"]') f.push("vorbesitz " + JSON.stringify(neu.vorbesitz)); if ((neu.ausbildung || {}).geburtsdatum !== "2000-05-17") f.push("Geburtsdatum " + JSON.stringify(neu.ausbildung));
    if (!/^Online-Anmeldung \d{2}\.\d{2}\.\d{4}: Ich fahre lieber nachmittags\.$/.test(neu.buero_notiz || "")) f.push("Notiz " + neu.buero_notiz); if (!neu.fahrschule_id || neu.vertrag_am) f.push("Fahrschule/Vertrag " + neu.fahrschule_id + " " + neu.vertrag_am);
    const a = (await tab(page, "anmeldungen")).find((x) => x.id === "a1"); if (a.status !== "uebernommen" || a.schueler_id !== neu.id || !a.uebernommen_am) f.push(`Anmeldung: ${a.status} ${a.schueler_id}`);
    const n = await zahlNav(page); if (n.zahl !== "2") f.push("Zähler " + n.zahl); if (await dlgOffen(page)) f.push("Fenster blieb offen"); return f;
  });
  if (B.n === "Büro") await foto(page, "buero-anmeldungen-nach-uebernahme-pc");
  await pruefe("B9", `${P} Dublette: Rückfrage; „Nein“ legt nichts an, „Ja“ legt an`, async () => {
    const vorher = (await tab(page, "schueler")).length;
    await page.click('[data-an-uebernehmen="a3"]'); await page.waitForSelector("dialog[open]"); await warte(page, 200);
    const t = await page.textContent("dialog[open]"); if (!/schon vorhanden/i.test(t) || !/Telefonnummer/.test(t)) return "keine Rückfrage: " + t.slice(0, 100);
    await page.click('dialog[open] [data-schliessen]'); await warte(page, 500);
    if ((await tab(page, "schueler")).length !== vorher || (await dlgOffen(page))) return "Nein hat doch angelegt oder Fenster offen";
    await page.click('[data-an-uebernehmen="a3"]'); await page.waitForSelector("dialog[open]"); await page.click('dialog[open] footer button[value=ok]'); await warte(page, 1800); // „Ja, anlegen“: das Anlege-Fenster fragt nicht noch einmal
    const s = await tab(page, "schueler"); return (s.length === vorher + 1 && s.some((x) => x.name === "Doppelt Dabei")) || `Schüler ${s.length}/${vorher + 1} · Dialog ${await dlgOffen(page)}`;
  });
  await pruefe("B10", `${P} Übernommen: Reiter zeigt beide; „Zurück auf neu“ lässt den Schüler bestehen`, async () => {
    await page.click('.an-reiter .tab:has-text("Übernommen")'); await warte(page, 400); const z = await zeilen(page); if (z.length !== 2) return "Übernommen: " + z;
    const vorher = (await tab(page, "schueler")).length;
    await page.click('[data-an-zurueck="a1"]'); await page.waitForSelector("dialog[open]"); await page.click("dialog[open] footer button[value=ok]"); await warte(page, 500);
    const a = (await tab(page, "anmeldungen")).find((x) => x.id === "a1");
    return (a.status === "neu" && a.schueler_id === null && (await tab(page, "schueler")).length === vorher) || `${a.status} ${a.schueler_id}`;
  });
  await pruefe("B10b", `${P} Wettlauf: wird die Anmeldung zwischendurch woanders abgelehnt/übernommen, legt „Anlegen“ keinen Schüler an und warnt`, async () => {
    await page.click('.an-reiter .tab:has-text("Neu")'); await warte(page, 300);
    const vorher = (await tab(page, "schueler")).length;
    await page.evaluate(() => BAnmeldung.uebernehmen("a2", false)); await page.waitForSelector("dialog[open] form"); await warte(page, 300);
    await page.evaluate(() => { const a = window.__FAKE.tabellen.anmeldungen.find((x) => x.id === "a2"); a.status = "abgelehnt"; a.geloescht_am = new Date().toISOString(); });
    await page.click("dialog[open] footer button[value=ok]"); await warte(page, 800);
    const f = []; const n = (await tab(page, "schueler")).length; if (n !== vorher) f.push(`Schüler angelegt (${n}/${vorher})`);
    if (!/inzwischen übernommen oder abgelehnt/.test(await toastText(page))) f.push("keine Warnung: " + await toastText(page));
    await page.evaluate(() => { const a = window.__FAKE.tabellen.anmeldungen.find((x) => x.id === "a2"); a.status = "neu"; a.geloescht_am = null; });
    await schliesseAlle(page);
    await page.evaluate(() => BAnmeldung.laden(true).then(() => zeichne())); await warte(page, 300); return f;
  });
  await pruefe("B10d", `${P} Dubletten-Prüfung wirft: das Anlege-Fenster fragt selbst wegen der Telefonnummer (alte Rückfrage bleibt)`, async () => {
    await page.click('.an-reiter .tab:has-text("Neu")'); await warte(page, 300);
    await page.evaluate(() => { window.__alt = BImport.dublettenPruefen; BImport.dublettenPruefen = () => { throw new Error("kaputt"); }; });
    await page.evaluate(() => { const tel = window.__FAKE.tabellen.schueler.find((x) => x.telefon).telefon; window.__FAKE.tabellen.anmeldungen.find((x) => x.id === "a2").telefon = tel; return BAnmeldung.laden(true).then(() => zeichne()); }); await warte(page, 300);
    const vorher = (await tab(page, "schueler")).length;
    await page.click('[data-an-uebernehmen="a2"]'); await warte(page, 1000);
    const t = await page.evaluate(() => [...document.querySelectorAll("dialog[open]")].map((d) => d.textContent).join("|"));
    await page.evaluate(() => { BImport.dublettenPruefen = window.__alt; });
    const n = (await tab(page, "schueler")).length; await schliesseAlle(page);
    await page.evaluate(() => { window.__FAKE.tabellen.anmeldungen.find((x) => x.id === "a2").telefon = "0170 5550001"; return BAnmeldung.laden(true).then(() => zeichne()); });
    return (/Telefonnummer gibt es schon/.test(t) && n === vorher) || `Fenster: ${t.slice(0, 120)} · Schüler ${n}/${vorher}`;
  });
  await pruefe("B10c", `${P} Büro fragt nur die Spalten ab, nie ip_hash und nie „*“`, async () => {
    await page.evaluate(() => { window.__sels = []; const o = supa.from.bind(supa); supa.from = (n) => { const q = o(n); if (n === "anmeldungen") { const s = q.select.bind(q); q.select = (c) => { window.__sels.push(c); return s(c); }; } return q; }; });
    await page.evaluate(() => BAnmeldung.laden(true)); const sels = await page.evaluate(() => window.__sels);
    return (sels.length > 0 && sels.every((c) => c !== "*" && !/ip_hash/.test(c) && /vorname/.test(c))) || JSON.stringify(sels);
  });
  await pruefe("B11", `${P} Einstellungen › Online-Anmeldung: aus; einschalten, Link + QR, QR-Bild laden, neuer Link schaltet aus`, async () => {
    await page.evaluate(() => { location.hash = "#einstellungen?thema=anmeldung"; }); await page.waitForSelector(".es-box [data-an-schalter]"); await warte(page, 400);
    const f = []; let t = await page.textContent(".es-box");
    if (!/Online-Anmeldung\s*aus/.test(t)) f.push("nicht aus: " + t.slice(0, 80));
    await page.click('[data-an-schalter="an"]'); await warte(page, 600);
    const l = (await tab(page, "anmelde_links"))[0]; if (!l.aktiv) f.push("nicht eingeschaltet");
    const url = await page.inputValue(".an-link-wert input"); if (url !== `https://serband1995-hue.github.io/Fahrlehrer-Kompass-/anmelden.html?t=${l.token}`) f.push("Link " + url);
    if ((await page.locator(".an-qr img.lu-qr-bild").count()) !== 1) f.push("QR fehlt");
    if (B.n === "Büro") await foto(page, "einstellungen-anmeldung-pc-hell");
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 4000 }), page.click("[data-an-qr]")]); if (!/\.png$/.test(dl.suggestedFilename())) f.push("Download " + dl.suggestedFilename());
    const alt = l.token; await page.click('[data-an-schalter="erneuern"]'); await page.waitForSelector("dialog[open]"); await page.click("dialog[open] footer button[value=ok]"); await warte(page, 700);
    const n = (await tab(page, "anmelde_links"))[0]; if (n.token === alt || n.aktiv) f.push(`neuer Link: ${n.token === alt ? "gleich" : "neu"}, aktiv ${n.aktiv}`);
    t = await page.textContent(".es-box"); if (!/Online-Anmeldung\s*aus/.test(t)) f.push("zeigt nicht „aus“ nach neuem Link"); return f;
  });
  await pruefe("B12", `${P} Link wieder ausschalten (an → aus)`, async () => {
    await page.click('[data-an-schalter="an"]'); await warte(page, 500); await page.click('[data-an-schalter="aus"]'); await warte(page, 500);
    return !(await tab(page, "anmelde_links"))[0].aktiv || "bleibt an";
  });
  if (B.sa) {
    await page.evaluate(() => { location.hash = "#anmeldungen"; }); await warte(page, 700);
    await pruefe("V1", `${P} Vertrag: Minderjährige bekommt Schüler- UND Eltern-Link (14 Tage), Erwachsene nur den Schüler-Link; Links nur einmal sichtbar`, async () => {
      await page.click('[data-an-ansehen="a2"]'); await page.waitForSelector("dialog[open] #anVertrag"); await page.click('[data-an-vertrag="vorbereiten"]'); await page.waitForSelector("dialog[open] .an-links"); await warte(page, 300);
      const links = await page.locator("dialog[open] .an-links input").evaluateAll((l) => l.map((i) => i.value)); const t = await page.textContent("dialog[open] .an-links"); const f = [];
      if (links.length !== 2 || !/anmelden\.html\?v=5{64}$/.test(links[0]) || !/anmelden\.html\?v=6{64}$/.test(links[1]) || !/14 Tage/.test(t)) f.push("Links " + JSON.stringify(links));
      await foto(page, "buero-vertrag-links-pc");
      await page.keyboard.press("Escape"); await warte(page, 200); if (await dlgOffen(page)) await page.click("dialog[open] [data-schliessen]");
      await page.click('[data-an-ansehen="a2"]'); await page.waitForSelector("dialog[open] #anVertrag"); const t2 = await page.textContent("dialog[open] #anVertrag");
      if (/v=5{10}/.test(t2) || (await page.locator("dialog[open] .an-links input").count())) f.push("Links später noch sichtbar"); if (!/Schüler: noch offen/.test(t2) || !/Eltern: noch offen/.test(t2)) f.push("Stand: " + t2.slice(0, 160));
      await page.keyboard.press("Escape"); await warte(page, 200); if (await dlgOffen(page)) await page.click("dialog[open] [data-schliessen]");
      await page.click('[data-an-ansehen="a1"]'); await page.waitForSelector("dialog[open] #anVertrag"); await page.click('[data-an-vertrag="vorbereiten"]'); await page.waitForSelector("dialog[open] .an-links"); const n = await page.locator("dialog[open] .an-links input").count(); if (n !== 1) f.push("Erwachsener: " + n + " Links");
      await page.keyboard.press("Escape"); await warte(page, 200); if (await dlgOffen(page)) await page.click("dialog[open] [data-schliessen]"); return f;
    });
    await pruefe("V2", `${P} Vertrag unterschrieben: Marke in der Liste, PDF herunterladen, in der Schüler-Akte ablegen (nach Übernahme)`, async () => {
      await page.evaluate(() => { const v = window.__FAKE.tabellen.anmelde_vertraege.find((x) => x.anmeldung_id === "a1"); Object.assign(v, { status: "unterschrieben", schueler_unterschrieben_am: new Date().toISOString() }); }); 
      await page.evaluate(() => { window.__FAKE.tabellen.anmelde_vertraege.find((x) => x.anmeldung_id === "a1").dokument_id = "doc-alt"; }); // wie nach „Zurück auf neu“: Dokument liegt noch beim früheren Schüler
      await page.evaluate(() => BAnmeldung.laden(true)); await page.evaluate(() => zeichne()); await warte(page, 400);
      const f = []; if (!/Vertrag unterschrieben/.test(await page.textContent("#ansicht"))) f.push("keine Marke");
      await page.click('[data-an-ansehen="a1"]'); await page.waitForSelector("dialog[open] #anVertrag"); const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 4000 }), page.click('[data-an-vertrag="pdf"]')]);
      if (dl.suggestedFilename() !== "Ausbildungsvertrag-Test.pdf") f.push("PDF-Name " + dl.suggestedFilename());
      if (!/Wird bei „Übernehmen“ automatisch/.test(await page.textContent("dialog[open] #anVertrag"))) f.push("Hinweis fehlt");
      await page.keyboard.press("Escape"); await warte(page, 200); if (await dlgOffen(page)) await page.click("dialog[open] [data-schliessen]");
      // Übernehmen: der Vertrag wird gleich in der Akte abgelegt, vertrag_am = Tag der Unterschrift
      await page.click('[data-an-uebernehmen="a1"]'); await page.waitForSelector("dialog[open]"); // dieselbe Person ist aus B8 schon Schüler: Dubletten-Rückfrage, „Ja, anlegen“
      await page.click("dialog[open] footer button[value=ok]"); await warte(page, 1800);
      const v = (await tab(page, "anmelde_vertraege")).find((x) => x.anmeldung_id === "a1"), s = (await tab(page, "schueler")).filter((x) => x.name === "Mia Anmeldung").pop();
      if (!v || v.dokument_id !== "doc-1") f.push("nicht abgelegt: " + JSON.stringify(v && v.dokument_id)); if (!s || s.vertrag_am !== new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date())) f.push("vertrag_am " + (s && s.vertrag_am)); return f;
    });
    await pruefe("V2b", `${P} „Bei den Dokumenten abgelegt“ stimmt auch nach dem Neuladen: nur wenn das PDF bei diesem Schüler liegt`, async () => {
      const zeig = async () => { await page.evaluate(() => BAnmeldung.laden(true)); await page.evaluate(() => { location.hash = "#anmeldungen?reiter=uebernommen"; zeichne(); }); await warte(page, 400);
        await page.click('[data-an-ansehen="a1"]'); await page.waitForSelector("dialog[open] #anVertrag"); const t = await page.textContent("dialog[open] #anVertrag"); await page.keyboard.press("Escape"); await warte(page, 200); if (await dlgOffen(page)) await page.click("dialog[open] [data-schliessen]"); return t; };
      const f = [], gut = await zeig(); if (!/Bei den Dokumenten des Schülers abgelegt/.test(gut)) f.push("abgelegt, aber keine Marke: " + gut.slice(-160));
      await page.evaluate(() => { const d = window.__FAKE.tabellen.schueler_dokumente.find((x) => x.id === "doc-1"); d._sid = d.schueler_id; d.schueler_id = "frueher"; }); const alt = await zeig();
      if (/abgelegt/.test(alt) || !/In der Schüler-Akte ablegen/.test(alt)) f.push("Dokument beim früheren Schüler, trotzdem Marke: " + alt.slice(-160));
      await page.evaluate(() => { const d = window.__FAKE.tabellen.schueler_dokumente.find((x) => x.id === "doc-1"); d.schueler_id = d._sid; }); await page.evaluate(() => BAnmeldung.laden(true)); await page.evaluate(() => { location.hash = "#anmeldungen"; zeichne(); }); await warte(page, 400); return f;
    });
  }
  if (B.sa) await pruefe("V3", `${P} Neue Links nach Schüler-Unterschrift: die Rückfrage nennt, dass auch diese Unterschrift verfällt`, async () => {
    await page.evaluate(() => { location.hash = "#anmeldungen"; }); await warte(page, 600);
    await page.evaluate(() => { const v = window.__FAKE.tabellen.anmelde_vertraege.find((x) => x.anmeldung_id === "a2"); v.schueler_unterschrieben_am = new Date().toISOString(); }); await page.evaluate(() => BAnmeldung.laden(true));
    await page.click('[data-an-ansehen="a2"]'); await page.waitForSelector("dialog[open] #anVertrag"); await page.click('[data-an-vertrag="vorbereiten"]'); await warte(page, 500);
    const t = await page.evaluate(() => [...document.querySelectorAll("dialog[open]")].map((d) => d.textContent).join("|"));
    await schliesseAlle(page);
    return /schon geleistete Unterschrift des Schülers/.test(t) || t.slice(0, 120);
  });
  await pruefe("B14", `${P} Kacheln der Seite „Anmeldungen“: je genau ein Symbol, nicht ineinander`, async () => {
    await page.evaluate(() => { location.hash = "#anmeldungen"; }); await warte(page, 600);
    const m = await page.evaluate(() => [...document.querySelectorAll('#ansicht .kz-kachel[data-kz^="an-"]')].map((k) => k.querySelectorAll(".sym").length));
    return m.join() === "1,1,1,1" || JSON.stringify(m);
  });
  await pruefe("B15", `${P} andere Fahrschule gewählt: der Hinweis der alten verschwindet sofort und die neue wird gleich geladen`, async () => {
    await page.evaluate(() => { location.hash = "#heute"; }); await warte(page, 700);
    const m = await page.evaluate(async () => {
      const alt = S.fsId, vorher = !!BAnmeldung.hinweis(); S.fsId = "fs-ohne-anmeldungen";
      const sofort = BAnmeldung.hinweis(), t = Date.now(); while (BAnmeldung._stand.fs !== S.fsId && Date.now() - t < 5000) await new Promise((ok) => setTimeout(ok, 100));
      const geladen = BAnmeldung._stand.fs === S.fsId; S.fsId = alt; await BAnmeldung.laden(true);
      return { vorher, sofort, geladen };
    });
    return (m.vorher && m.sofort === "" && m.geladen) || JSON.stringify(m);
  });
  await pruefe("B13", `${P} keine JS-Fehler`, () => js.length === 0 || js);
  await ctx.close();
}
// Handy und dunkel (Bilder, Maße)
{
  const { ctx, page, js } = await oeffne(ROLLEN[2], { viewport: { width: 412, height: 915 } });
  await pruefe("H1", "Handy 412: Seite „Anmeldungen“ nicht seitlich wischbar, Knöpfe ≥ 44 px", async () => {
    const m = await page.evaluate(() => ({ breit: document.documentElement.scrollWidth - innerWidth, klein: [...document.querySelectorAll("#ansicht .an-tabelle .knopf")].filter((b) => b.getClientRects().length && b.getBoundingClientRect().height < 43.5).length }));
    return (m.breit <= 0 && m.klein === 0) || JSON.stringify(m);
  });
  await foto(page, "buero-anmeldungen-412-hell");
  await page.evaluate(() => { location.hash = "#einstellungen?thema=anmeldung"; }); await warte(page, 900); await foto(page, "einstellungen-anmeldung-412-hell");
  await ctx.close();
}
{
  const { ctx, page } = await oeffne(ROLLEN[0], { dunkel: true }); await foto(page, "buero-anmeldungen-pc-dunkel");
  await page.click('[data-an-ansehen="a1"]'); await page.waitForSelector("dialog[open]"); await warte(page, 300); await foto(page, "buero-anmeldung-dialog-pc-dunkel"); await ctx.close();
}
{ // Datenbank noch nicht bereit
  const { ctx, page, js } = await oeffne(ROLLEN[0], { ohneTabellen: true, hash: "#heute" });
  await pruefe("D1", "Tabellen fehlen (Migration nicht eingespielt): kein Leistenpunkt, Einstellungs-Thema zeigt Hinweis, keine JS-Fehler", async () => {
    const n = await zahlNav(page); await page.evaluate(() => { location.hash = "#einstellungen?thema=anmeldung"; }); await warte(page, 900);
    const am1 = await page.evaluate(() => BAnmeldung._stand.am); await warte(page, 3500); const am2 = await page.evaluate(() => BAnmeldung._stand.am);
    if (!am1 || am1 !== am2) return `Abruf wird ohne Pause wiederholt (${am1} → ${am2})`;
    const t = await page.textContent("#ansicht"); const f = [];
    if (n.da) f.push("Leistenpunkt trotzdem da"); if (!/Datenbank noch nicht bereit/.test(t)) f.push("kein Hinweis: " + t.slice(0, 100)); if (js.length) f.push(js.join(";")); return f;
  });
  await ctx.close();
}
await browser.close(); server.close();
console.log(`\nAnmeldungs-Büro-Test: ${okZahl} ok, ${fehlerZahl} Fehler`);
process.exit(fehlerZahl ? 1 : 0);
