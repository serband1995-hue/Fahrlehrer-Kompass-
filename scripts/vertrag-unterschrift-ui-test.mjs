// Runde 4, Teil C2: Ausbildungsvertrag am Handy unterschreiben – Kundenseite vertrag.html und Büro (buero-vertrag.js).
// Echter Browser, nur erfundene Daten. Die Server-Antworten sind nach dem Bauplan nachgebaut; Vertragstext und PDF baut derselbe Code wie auf dem Server.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/vertrag-unterschrift-ui-test.mjs      Bilder: VERTRAG_BILDER=ordner
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import * as mod from "node:module";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { bauDaten } = require("../buero-vorfuehrung.js");
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const d0 = new Date(); const HEUTE = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, "0")}-${String(d0.getDate()).padStart(2, "0")}`;
const server_ = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "buero.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" });
    res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server_.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server_.address().port}/`;
const fake = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let ok = 0, schlecht = 0;
function pruefe(name, bed, info) { if (bed) { ok++; console.log("ok  " + name); } else { schlecht++; console.log("FEHLER  " + name + (info ? " · " + info : "")); } }
const BILDER = process.env.VERTRAG_BILDER || "";
if (BILDER) await mkdir(BILDER, { recursive: true });
const bild = async (page, name, voll) => { if (BILDER) await page.screenshot({ path: join(BILDER, name + ".png"), fullPage: !!voll }); };

// Server-Code laden (TypeScript ohne Typen)
const FN = join(ROOT, "supabase/functions/public-anmeldung"), dir = mkdtempSync(join(tmpdir(), "vertrag-"));
for (const n of ["pdf", "vertrag", "regeln", "ausbildungsvertrag"]) writeFileSync(join(dir, n + ".mjs"), mod.stripTypeScriptTypes(readFileSync(join(FN, n + ".ts"), "utf8").replace(/from "\.\/(\w+)\.ts"/g, 'from "./$1.mjs"')));
const { baueDokument } = await import(pathToFileURL(join(dir, "pdf.mjs")).href);
const A = await import(pathToFileURL(join(dir, "ausbildungsvertrag.mjs")).href);

/* ================================================================ Kundenseite ================================================================ */
const MUSTER = {
  datum: HEUTE, weg: "online", klasse: "B", klasse_name: "B (Schaltwagen)", minderjaehrig: true, eltern: ["Pat Muster", "Chris Muster"], vorbesitz: ["AM"], bf17: true,
  firma: { name: "Fahrschule Muster GmbH", vertreten: "Alex Muster", strasse: "Musterstraße 1", plz: "12345", ort: "Musterstadt", telefon: "01234 567", email: "info@example.org", agb_url: "www.example.org/allgemeine-geschaeftsbedingungen-der-fahrschule", datenschutz_url: "www.example.org/datenschutz" },
  schueler: { vorname: "Kim", nachname: "Muster", geburtsdatum: "2009-01-15", strasse: "Weg 1", plz: "12345", ort: "Musterstadt", telefon: "0170 000000", email: "kim@example.org" },
  paket: { name: "Paket B" }, posten: [{ bezeichnung: "Grundbetrag", anzahl: 1, preis_cent: 29900 }, { bezeichnung: "Übungsfahrstunde", anzahl: 10, preis_cent: 6000 }],
  bei_bedarf: [{ bezeichnung: "Weiterer Theorieunterricht nach nicht bestandener Theorieprüfung (50 % des Grundbetrags)", einheit: "einmalig", anzahl: 1, preis_cent: 14950 }], gebuehren: [{ bezeichnung: "TÜV-Gebühr Praxis Pkw", einheit: "je Prüfung", anzahl: 1, preis_cent: 12983 }],
  regeln: { absage_std: 24, absage_ab: "termin", preise_fest_monate: 6, laufzeit_monate: 12, reaktivierung_cent: 24000, abrechnung_tage: 3 },
};
const BLOECKE = JSON.parse(JSON.stringify(A.vertragOhneUnterschrift(A.leseVertrag(MUSTER)).blocks));
const PDF64 = Buffer.from(baueDokument(A.vertragOhneUnterschrift(A.leseVertrag(MUSTER)))).toString("base64");
const TOKEN = "a".repeat(64);
const OFFEN = () => ({ ok: true, stand: "offen", rolle: "schueler", name: "Kim Muster", fahrschule: "Fahrschule Muster GmbH", weg: "online", entwurf: "Entwurf – noch nicht anwaltlich geprüft", schueler: "Kim Muster", klasse: "B (Schaltwagen)", bis: "2027-01-06T12:00:00Z",
  bloecke: BLOECKE, logo: null, pruefsumme: "b".repeat(64), kurz: ["Paket B: 899,00 €", "Prüfgebühren kommen dazu"], uebersicht: ["Führerschein Klasse B (Schaltwagen), Paket B", "Paketpreis 899,00 €", "Weitere Fahrstunde 60,00 € je 45 Minuten", "Prüfgebühren der Prüfstelle kommen dazu", "Läuft bis zur bestandenen Prüfung"],
  andere: [{ name: "Alex Muster", rolle: "fahrschule", da: true }, { name: "Pat Muster", rolle: "eltern", da: false }, { name: "Chris Muster", rolle: "eltern", da: false }], sofort_frage: true });
const FERTIG = (extra) => Object.assign({ ok: true, stand: "fertig", rolle: "schueler", name: "Kim Muster", fahrschule: "Fahrschule Muster GmbH", weg: "online", entwurf: null, unterschrieben_am: HEUTE, kopie: true, widerruf_bis: "2027-01-13", widerrufen_am: null, bestaetigt: true }, extra || {});

// antworten(body, nr) → { status?, data } | "netz"
async function kunde(antworten, { breite = 360, hoehe = 740, dunkel = false, token = TOKEN, verzoegern = 0 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, hasTouch: breite < 1100, isMobile: breite < 700, colorScheme: dunkel ? "dark" : "light", acceptDownloads: true });
  const page = await ctx.newPage(), anfragen = [], fehler = [], fremd = [];
  page.on("pageerror", (e) => fehler.push(String(e)));
  await page.route("**/*", async (r) => {
    const url = r.request().url();
    if (url.startsWith(basis) || url.startsWith("blob:")) return r.continue();
    if (!url.includes("/functions/v1/public-anmeldung")) { fremd.push(url); return r.abort(); }
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" } });
    const body = JSON.parse(r.request().postData() || "{}"); anfragen.push(body);
    if (verzoegern && ["av_unterschreiben", "av_widerruf"].includes(body.action)) await new Promise((x) => setTimeout(x, verzoegern));
    const a = antworten(body, anfragen.filter((q) => q.action === body.action).length);
    if (a === "netz") return r.abort("failed");
    return r.fulfill({ status: a.status || 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(a.data) });
  });
  await page.goto(basis + "vertrag.html" + (token ? "?u=" + token : ""));
  await page.waitForFunction(() => !/Einen Moment/.test(document.getElementById("seite").textContent));
  return { page, ctx, anfragen, fehler, fremd };
}
async function malen(page, sel = "#unterschrift") {
  const c = page.locator(sel); await c.scrollIntoViewIfNeeded();
  const b = await c.boundingBox();
  await page.mouse.move(b.x + b.width * 0.15, b.y + b.height * 0.5); await page.mouse.down();
  for (const [x, y] of [[0.3, 0.2], [0.4, 0.8], [0.55, 0.3], [0.7, 0.7], [0.85, 0.4]]) await page.mouse.move(b.x + b.width * x, b.y + b.height * y, { steps: 6 });
  await page.mouse.up();
}
const tinte = (page, sel = "#unterschrift") => page.locator(sel).evaluate((c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0, rand = 0; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 40) { n++; if (x < 1 || y < 1 || x > c.width - 2 || y > c.height - 2) rand++; } return { n, rand }; });
// Nichts seitlich wischbar, nichts ragt über den Rand
const passt = (page) => page.evaluate(() => { const w = document.documentElement.clientWidth; const l = [...document.querySelectorAll("body *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > w + 1 || r.left < -1); }).map((e) => e.tagName + "." + e.className); return document.documentElement.scrollWidth > w + 1 ? ["seitlich " + document.documentElement.scrollWidth] : l; });
const inhalt = (page) => page.locator("#seite").innerText();

try {
  // ---------- Größen
  for (const [b, h, n, dunkel] of [[360, 740, "360"], [412, 915, "412"], [915, 412, "quer"], [768, 1024, "tablet"], [1280, 800, "tablet-quer"], [360, 740, "360-dunkel", true]]) {
    const { page, ctx, fehler, fremd } = await kunde((q) => ({ data: OFFEN() }), { breite: b, hoehe: h, dunkel });
    const l = await passt(page);
    pruefe(`G ${n}: nichts läuft über, keine Fehler, nur eigene Adresse`, !l.length && !fehler.length && !fremd.filter((u) => !/fonts\./.test(u)).length, l.slice(0, 5).join() + fehler.join() + fremd.join());
    await bild(page, `seite-offen-${n}-oben`);
    await malen(page); await bild(page, `seite-unterschreiben-${n}`);
    if (n === "360") await bild(page, "seite-offen-360-ganz", true);
    await ctx.close();
  }
  { // ---------- offen: Inhalt, Pflichtfelder, Drehen, Senden, Erfolg
    let stand = OFFEN();
    const { page, ctx, anfragen, fehler } = await kunde((q) => {
      if (q.action === "av_laden") return { data: stand };
      if (q.action === "av_ansehen") return { data: { ok: true, dateiname: "Vertrag.pdf", pdf_base64: PDF64 } };
      if (q.action === "av_unterschreiben") { stand = { ok: true, stand: "schon", rolle: "schueler", name: "Kim Muster", fahrschule: "Fahrschule Muster GmbH", weg: "online", entwurf: null, andere: [{ name: "Pat Muster", rolle: "eltern", da: false }] }; return { data: { ok: true, fertig: false, andere: stand.andere, mail: null } }; }
      return { status: 400, data: { error: "?" } };
    });
    const t = await inhalt(page);
    pruefe("O1 Kopf, Entwurf, Vertragstext mit Preisen, Parteien und Widerruf", /Fahrschule Muster GmbH/.test(t) && /Entwurf/.test(t) && /899,00 €/.test(t) && /Fahrschülerin \/ Fahrschüler/.test(t) && /Widerrufsbelehrung/.test(t) && /Muster-Widerrufsformular/.test(t) && /10 ×/.test(t), t.slice(0, 200));
    const partei = await page.locator(".vertrag .partei").allInnerTexts();
    pruefe("O1b Parteien lesbar: Name, Anschrift und Eltern stehen da", !/\[object/.test(t) && partei.length === 2 && /Kim Muster/.test(partei[1]) && /Weg 1, 12345 Musterstadt/.test(partei[1]) && /Pat Muster, Chris Muster/.test(partei[1]), partei.join(" | ").slice(0, 300));
    pruefe("O2 Name fest, Übersicht direkt über dem Knopf, Wortlaut des Knopfs", await page.locator("#signName").innerText() === "Kim Muster" && await page.locator("#absenden").innerText() === "Zahlungspflichtig unterschreiben"
      && await page.evaluate(() => { const u = document.getElementById("uebersicht").getBoundingClientRect(), k = document.getElementById("absenden").getBoundingClientRect(); return u.bottom <= k.top && k.top - u.bottom < 60; }) && await page.locator("#signName input").count() === 0);
    await page.click("#absenden");
    const m = await page.locator("#meld").innerText();
    pruefe("O3 ohne alles: sagt, was fehlt, und springt zum Unterschriftfeld", /Unterschrift/.test(m) && /gelesen/.test(m) && await page.evaluate(() => document.activeElement.id) === "unterschrift" && !anfragen.some((q) => q.action === "av_unterschreiben"), m);
    await malen(page); await page.click("#absenden");
    pruefe("O4 nur der Haken fehlt: Sprung zum Haken", !/Unterschrift im/.test(await page.locator("#meld").innerText()) && await page.evaluate(() => document.activeElement.id) === "gelesen");
    await page.mouse.move(1, 1);
    await page.click("#loeschen"); pruefe("O5 „Löschen“ leert das Feld", (await tinte(page)).n === 0);
    const c = await page.locator("#unterschrift"); await c.scrollIntoViewIfNeeded(); const cb = await c.boundingBox(); await page.mouse.click(cb.x + 20, cb.y + 20); await page.check("#gelesen"); await page.click("#absenden");
    pruefe("O6 ein einzelner Punkt ist keine Unterschrift", /Unterschrift/.test(await page.locator("#meld").innerText()) && !anfragen.some((q) => q.action === "av_unterschreiben"));
    await page.click("#loeschen"); await malen(page);
    const vorher = (await tinte(page)).n;
    await page.setViewportSize({ width: 915, height: 412 }); await page.waitForTimeout(300);
    const quer = await tinte(page); await bild(page, "seite-gedreht-quer");
    await page.setViewportSize({ width: 360, height: 740 }); await page.waitForTimeout(300);
    const zurueck = await tinte(page);
    pruefe("O7 Drehen: Unterschrift bleibt (quer und zurück), Haken bleibt", quer.n > vorher * 0.5 && !quer.rand && zurueck.n > vorher * 0.8 && !zurueck.rand && await page.isChecked("#gelesen"), JSON.stringify([vorher, quer, zurueck]));
    const [pdfSeite] = await Promise.all([ctx.waitForEvent("page"), page.click("#ansehen")]); await page.waitForTimeout(500);
    pruefe("O8 „Als PDF ansehen“ holt den Vertrag, Seite und Unterschrift bleiben", anfragen.some((q) => q.action === "av_ansehen" && q.u === TOKEN) && (await tinte(page)).n > 0); await pdfSeite.close();
    await page.check("#sofort"); await page.click("#absenden"); await page.waitForSelector("#schon");
    const s = anfragen.find((q) => q.action === "av_unterschreiben");
    pruefe("O9 gesendet wie im Bauplan", s.u === TOKEN && /^data:image\/jpeg;base64,/.test(s.unterschrift) && s.unterschrift.length < 400000 && s.gelesen === true && s.sofort_beginn === true && s.pruefsumme === "b".repeat(64), JSON.stringify(Object.keys(s)));
    pruefe("O10 danach: gespeichert, wer noch fehlt, Token bleibt in der Adresse, nie sichtbar", /Deine Unterschrift ist gespeichert/.test(await inhalt(page)) && /Pat Muster/.test(await inhalt(page)) && /fehlt noch/.test(await inhalt(page)) && page.url().includes(TOKEN) && !(await page.content()).includes(TOKEN));
    await bild(page, "seite-schon-360");
    await page.reload(); await page.waitForSelector("#schon");
    pruefe("O11 Neuladen geht", /gespeichert/.test(await inhalt(page)) && !fehler.length, fehler.join()); await ctx.close();
  }
  { // ---------- Doppeltippen
    let stand = OFFEN();
    const { page, ctx, anfragen } = await kunde((q) => (q.action === "av_laden" ? { data: stand } : (stand = FERTIG(), { data: { ok: true, fertig: true, andere: [], mail: "gesendet" } })), { verzoegern: 600 });
    await malen(page); await page.check("#gelesen");
    await page.evaluate(() => { const f = document.querySelector("form"); f.requestSubmit(); f.requestSubmit(); document.getElementById("absenden").click(); });
    await page.waitForSelector("#fertig");
    pruefe("D1 Doppeltippen sendet nur einmal", anfragen.filter((q) => q.action === "av_unterschreiben").length === 1);
    pruefe("D2 fertig: PDF speichern, Hinweis auf die Mail, Widerruf sichtbar", await page.locator("#kopie").isVisible() && /per E-Mail/.test(await inhalt(page)) && await page.locator("#widerrufStart").isVisible()); await bild(page, "seite-fertig-360");
    await ctx.close();
  }
  { // ---------- Netzfehler, Wiederholung, „schon“ ist ein Erfolg
    let stand = OFFEN();
    const { page, ctx, anfragen, fehler } = await kunde((q, nr) => {
      if (q.action === "av_laden") return { data: stand };
      if (nr === 1) return "netz";
      stand = FERTIG({ weg: "vor_ort", widerruf_bis: null });
      return { status: 409, data: { error: "Hier wurde schon unterschrieben.", grund: "schon" } };
    });
    await malen(page); await page.check("#gelesen"); await page.click("#absenden");
    await page.waitForSelector("#meld:not([hidden])");
    pruefe("N1 kein Netz: Meldung, Unterschrift und Haken bleiben, Knopf wieder frei", /Keine Verbindung/.test(await page.locator("#meld").innerText()) && (await tinte(page)).n > 100 && await page.isChecked("#gelesen") && await page.locator("#absenden").isEnabled());
    await bild(page, "seite-netzfehler");
    await page.click("#absenden"); await page.waitForSelector("#fertig");
    pruefe("N2 nochmal senden: „schon“ ist ein Erfolg", /Der Vertrag ist unterschrieben/.test(await inhalt(page)) && anfragen.filter((q) => q.action === "av_unterschreiben").length === 2 && !fehler.length);
    pruefe("N3 in der Fahrschule geschlossen: kein Widerruf-Knopf", await page.locator("#widerrufStart").count() === 0); await ctx.close();
  }
  { // ---------- geändert, Laden ohne Netz, ohne Token, 404, weitere Stände
    let n = 0;
    const g = await kunde((q) => (q.action === "av_laden" ? { data: OFFEN() } : { status: 409, data: { error: "x", grund: "geaendert" } }));
    await malen(g.page); await g.page.check("#gelesen"); await g.page.click("#absenden"); await g.page.waitForSelector("#hinweisOben");
    pruefe("S1 Vertrag geändert: neu laden mit Hinweis, Feld leer", /geändert/.test(await g.page.locator("#hinweisOben").innerText()) && (await tinte(g.page)).n === 0); await g.ctx.close();
    const l = await kunde(() => (++n === 1 ? "netz" : { data: OFFEN() }));
    pruefe("S2 Laden ohne Netz: Meldung und „Noch einmal versuchen“", /Keine Verbindung/.test(await inhalt(l.page)));
    await l.page.click("text=Noch einmal versuchen"); await l.page.waitForSelector("#absenden"); pruefe("S3 zweiter Versuch klappt", true); await l.ctx.close();
    const o = await kunde(() => ({ data: {} }), { token: "" }); pruefe("S4 ohne Link: erklärt, nichts gesendet", /fehlt der Link/.test(await inhalt(o.page)) && !o.anfragen.length); await o.ctx.close();
    const u = await kunde(() => ({ status: 404, data: { error: "Unbekannt" } })); pruefe("S5 unbekannter Link", /gibt es nicht/.test(await inhalt(u.page))); await u.ctx.close();
    for (const [stand, muster] of [["abgelaufen", /abgelaufen.*neuen Link/s], ["zu", /nicht mehr unterschrieben werden/], ["sonstwas", /kennt den Stand/]]) {
      const k = await kunde(() => ({ data: { ok: true, stand, rolle: "schueler", name: "Kim Muster", fahrschule: "Fahrschule Muster GmbH", weg: "online", entwurf: null } }));
      pruefe(`S6 Stand ${stand}: einfacher Satz, kein Vertrag`, muster.test(await inhalt(k.page)) && await k.page.locator("#vertragText, canvas").count() === 0 && !(await passt(k.page)).length); await bild(k.page, "seite-" + stand); await k.ctx.close();
    }
    const e = await kunde((q) => (q.action === "av_laden" ? { data: Object.assign(OFFEN(), { rolle: "eltern", name: "Pat Muster", sofort_frage: false }) } : { status: 410, data: { error: "x", grund: "abgelaufen" } }));
    const te = await inhalt(e.page);
    pruefe("S7 Eltern werden gesiezt, kein freiwilliger Haken", /Sie unterschreiben als Pat Muster/.test(te) && /Das unterschreiben Sie/.test(te) && !/\b(Du|du|dein|deine|dir)\b/.test(await e.page.locator("form").innerText()) && await e.page.locator("#sofort").count() === 0);
    await malen(e.page); await e.page.check("#gelesen"); await e.page.click("#absenden"); await e.page.waitForTimeout(500);
    pruefe("S8 ohne sofort_frage wird kein sofort_beginn gesendet", !("sofort_beginn" in e.anfragen.find((q) => q.action === "av_unterschreiben"))); await e.ctx.close();
    const alt = await kunde((q) => (q.action === "av_laden" ? { data: FERTIG({ widerruf_bis: null }) } : { status: 410, data: { error: "zu spät" } }));
    await alt.page.click("#kopie"); await alt.page.waitForSelector(".meldung:not([hidden])");
    pruefe("S9 PDF nicht mehr da (410): erklärt", /nicht mehr/.test(await alt.page.locator(".meldung").innerText())); await alt.ctx.close();
    const k = await kunde((q) => (q.action === "av_laden" ? { data: FERTIG() } : { data: { ok: true, dateiname: "Mein Vertrag.pdf", pdf_base64: PDF64 } }));
    const [dl] = await Promise.all([k.page.waitForEvent("download"), k.page.click("#kopie")]);
    pruefe("S10 „Vertrag als PDF speichern“ lädt die Datei", dl.suggestedFilename() === "Mein Vertrag.pdf" && k.anfragen.some((q) => q.action === "av_kopie")); await k.ctx.close();
  }
  { // ---------- Widerruf in zwei Schritten
    const am = "2026-12-23T13:05:00Z";
    const { page, ctx, anfragen, fehler } = await kunde((q, nr) => (q.action === "av_laden" ? { data: FERTIG() } : nr === 1 ? "netz" : { data: { ok: true, am, schon: false, mail: "gesendet" } }));
    await bild(page, "seite-widerruf-knopf");
    await page.click("#widerrufStart"); await page.waitForSelector("#widerrufSenden");
    pruefe("W1 erster Schritt sendet nichts, Name vorbelegt", !anfragen.some((q) => q.action === "av_widerruf") && await page.inputValue("#wName") === "Kim Muster" && await page.locator("#widerrufSenden").innerText() === "Widerruf bestätigen");
    await page.goBack(); await page.waitForSelector("#widerrufStart"); pruefe("W2 Zurück-Taste führt zurück", true);
    await page.click("#widerrufStart"); await page.click("#widerrufSenden");
    pruefe("W3 ohne E-Mail: Hinweis", /E-Mail/.test(await page.locator("#wMeld").innerText()) && !anfragen.some((q) => q.action === "av_widerruf"));
    await page.fill("#wMail", "kim@example.org"); await bild(page, "seite-widerruf-formular"); await page.click("#widerrufSenden"); await page.waitForSelector("#wMeld:not([hidden])");
    pruefe("W4 kein Netz: Eingaben bleiben", await page.inputValue("#wMail") === "kim@example.org" && await page.locator("#widerrufSenden").isEnabled());
    await page.click("#widerrufSenden"); await page.waitForSelector("#eingegangen");
    const w = anfragen.filter((q) => q.action === "av_widerruf")[1];
    pruefe("W5 eingegangen mit Datum und Uhrzeit, gesendet wie im Bauplan", /Eingegangen am 23\.12\.2026 um 14:05 Uhr/.test(await inhalt(page)) && w.name === "Kim Muster" && w.email === "kim@example.org" && w.bestaetigt === true && !fehler.length, await inhalt(page));
    await bild(page, "seite-widerruf-eingegangen"); await ctx.close();
    const x = await kunde(() => ({ data: FERTIG({ stand: "widerrufen", widerruf_bis: null, widerrufen_am: am }) }));
    pruefe("W6 Stand widerrufen: Datum und Uhrzeit, kein zweiter Widerruf", /widerrufen/.test(await inhalt(x.page)) && /um 14:05 Uhr/.test(await inhalt(x.page)) && await x.page.locator("#widerrufStart").count() === 0); await x.ctx.close();
  }
  { // ---------- Bestätigung per E-Mail ging nicht raus
    const am = "2026-12-23T13:05:00Z"; let nr = 0;
    const { page, ctx, anfragen, fehler } = await kunde((q) => (q.action === "av_laden" ? { data: FERTIG() } : { data: { ok: true, am, schon: nr > 0, mail: nr++ < 2 ? "fehler" : "gesendet" } }));
    await page.click("#widerrufStart"); await page.fill("#wMail", "kim@example.org"); await page.click("#widerrufSenden"); await page.waitForSelector("#bestaetigung");
    pruefe("W10 E-Mail nicht raus: Widerruf gespeichert, ehrlich gesagt, Knopf zum Wiederholen", /Eingegangen am 23\.12\.2026/.test(await inhalt(page)) && /ging gerade nicht raus/.test(await inhalt(page)) && !/Die Bestätigung geht an/.test(await inhalt(page))); await bild(page, "seite-widerruf-mail-fehlt");
    await page.click("#bestaetigungNochmal"); await page.waitForFunction(() => /wieder nicht geklappt/.test(document.querySelector("#bestaetigung").textContent));
    await page.goBack(); await page.waitForSelector("#widerrufen"); pruefe("W11 auch im Stand „widerrufen“ steht der Knopf", await page.locator("#bestaetigungNochmal").isEnabled());
    await page.click("#bestaetigungNochmal"); await page.waitForFunction(() => /Bestätigung ist verschickt/.test(document.querySelector("#bestaetigung").textContent));
    pruefe("W12 geklappt: Knopf weg, Widerruf nur einmal ausgefüllt", await page.locator("#bestaetigungNochmal").count() === 0 && anfragen.filter((q) => q.action === "av_widerruf" && q.name).length === 1 && !fehler.length, fehler.join()); await ctx.close();
  }
  { // ---------- Widerruf bei schlechtem Netz: Zurück bricht nichts still ab, danach steht der echte Stand da. Neu laden im Formular
    const am = "2026-12-23T13:05:00Z"; let da = false;
    const { page, ctx, anfragen, fehler } = await kunde((q) => { if (q.action === "av_laden") return { data: da ? FERTIG({ stand: "widerrufen", widerruf_bis: null, widerrufen_am: am }) : FERTIG() }; da = true; return "netz"; }, { verzoegern: 1200 });
    await page.click("#widerrufStart"); await page.waitForSelector("#wMail"); await page.reload(); await page.waitForSelector("#widerrufStart"); await page.click("#widerrufStart"); await page.waitForSelector("#wMail"); await page.goBack(); await page.waitForTimeout(200);
    pruefe("W13 nach Neuladen im Formular führt Zurück gleich beim ersten Mal zurück", await page.locator("#wMail").count() === 0 && await page.locator("#widerrufStart").isVisible());
    await page.click("#widerrufStart"); await page.fill("#wMail", "kim@example.org"); await page.click("#widerrufSenden"); await page.evaluate(() => history.back()); await page.waitForTimeout(200);
    const bleibt = await page.locator("#widerrufSenden").innerText(); await page.waitForSelector("#wMeld:not([hidden])");
    pruefe("W14 Zurück während des Sendens: Formular bleibt, der Fehler ist zu sehen", /Wird gesendet/.test(bleibt) && /Keine Verbindung/.test(await page.locator("#wMeld").innerText()), bleibt);
    await page.goBack(); await page.waitForSelector("#widerrufen");
    pruefe("W15 Antwort ging verloren: Zurück holt den echten Stand (widerrufen)", /widerrufen/.test(await inhalt(page)) && anfragen.filter((q) => q.action === "av_laden").length === 3 && !fehler.length, fehler.join()); await ctx.close();
  }
  { // ---------- Widerruf, solange noch jemand fehlt („schon“ + online)
    const SCHON = { ok: true, stand: "schon", rolle: "schueler", name: "Kim Muster", fahrschule: "Fahrschule Muster GmbH", weg: "online", entwurf: null, andere: [{ name: "Pat Muster", rolle: "eltern", da: false }] };
    const { page, ctx, anfragen, fehler } = await kunde((q) => (q.action === "av_laden" ? { data: SCHON } : { data: { ok: true, am: "2026-12-23T13:05:00Z", schon: false, mail: "gesendet" } }));
    pruefe("W7 „schon“ von zu Hause: Widerruf angeboten, ohne Frist-Datum", await page.locator("#widerrufStart").isVisible() && !/\d{2}\.\d{2}\.\d{4}/.test(await inhalt(page))); await bild(page, "seite-schon-widerruf");
    await page.click("#widerrufStart"); await page.fill("#wMail", "kim@example.org"); await page.click("#widerrufSenden"); await page.waitForSelector("#eingegangen");
    await page.goBack(); await page.waitForSelector("#widerrufen");
    pruefe("W8 danach Stand „widerrufen“: kein PDF, kein zweiter Widerruf", await page.locator("#kopie, #widerrufStart").count() === 0 && anfragen.filter((q) => q.action === "av_widerruf").length === 1 && !fehler.length, fehler.join()); await ctx.close();
    const v = await kunde(() => ({ data: Object.assign({}, SCHON, { weg: "vor_ort" }) }));
    pruefe("W9 „schon“ in der Fahrschule: kein Widerruf", await v.page.locator("#widerrufStart").count() === 0); await v.ctx.close();
    const k = await kunde(() => ({ data: FERTIG({ kopie: false, widerruf_bis: null }) }));
    pruefe("W10 kopie: false = kein Download-Knopf, Hinweis auf die Fahrschule", await k.page.locator("#kopie").count() === 0 && /bei der Fahrschule/.test(await inhalt(k.page))); await k.ctx.close();
    let n = 0;
    const a = await kunde((q) => (q.action === "av_laden" ? { data: ++n === 1 ? OFFEN() : SCHON } : { status: 409, data: { error: "x", grund: "schon" } }));
    await a.page.click("#ansehen"); await a.page.waitForSelector("#schon"); pruefe("W11 „Als PDF ansehen“ nach Ende von „offen“ (409): neuer Stand", true); await a.ctx.close();
  }
  { // ---------- fremder Text bleibt Text
    const boese = '<img src=x onerror="window.__boese=1"><b>fett</b>';
    const d = Object.assign(OFFEN(), { name: boese, fahrschule: boese, entwurf: boese, uebersicht: [boese], andere: [{ name: boese, rolle: "eltern", da: false }], logo: "javascript:alert(1)",
      bloecke: ["titel", "hinweis", "ueberschrift", "absatz", "klein"].map((art) => ({ art, text: boese })).concat([{ art: "kopf", name: boese, zeilen: [boese] }, { art: "parteien", spalten: [{ titel: boese, zeilen: [[boese, boese]] }] }, { art: "tabelle", kopf: [boese, boese], breiten: [1, 1], rechts: [false, true], zeilen: [{ z: [boese, boese] }, { z: [boese], gruppe: true }] }, { art: "zeile", label: boese, wert: boese }, { art: "haken", text: boese, an: true }, { art: "felder", felder: [{ rolle: boese, name: boese }] }, { art: "unterschrift", rolle: boese, name: boese, zeit: boese }, { art: "untertitel", text: boese, rechts: boese }, { art: "seite" }, { art: "abstand", hoehe: 4 }]) });
    const { page, ctx, fehler } = await kunde(() => ({ data: d }));
    pruefe("X1 HTML-Zeichen aus Daten bleiben Text", await page.locator("#seite img, #seite .vertrag b b").count() === 0 && !(await page.evaluate(() => window.__boese)) && /<b>fett<\/b>/.test(await inhalt(page)) && !fehler.length && !(await passt(page)).length, JSON.stringify([await page.locator("#seite img, #seite .vertrag b b").count(), await page.evaluate(() => window.__boese), /<b>fett<\/b>/.test(await inhalt(page)), fehler, await passt(page)]).slice(0, 600)); await ctx.close();
  }

  /* ================================================================ Büro ================================================================ */
  const PIN = { "Paula Muster": "7352" };
  let gerufen = [];
  function server(body, vertraege) {
    gerufen.push(body);
    if (body.action === "av_ablegen") return { ok: true, dokument_id: "dok-1", mail: "gesendet" };
    let inhaltV = body.inhalt;
    if (body.vertrag_id) { const v = vertraege.find((x) => x.id === body.vertrag_id); if (!v) return { error: "Vertrag nicht gefunden" }; inhaltV = v.inhalt; }
    const v = A.leseVertrag(inhaltV), offen = A.fehlt(v);
    if (offen.length) return { error: "Es fehlt noch: " + offen.join(", "), fehlt: offen };
    return { ok: true, fassung: A.VERTRAG_FASSUNG, dateiname: "Ausbildungsvertrag.pdf", pdf_base64: Buffer.from(baueDokument(A.vertragDok(v, null, undefined))).toString("base64") };
  }
  function daten(F) {
    const T = F.tabellen, FS = T.fahrschulen[0].id, p = (id, art, klasse, bezeichnung, einheit, betrag_cent) => ({ id, fahrschule_id: FS, art, klasse, bezeichnung, einheit, betrag_cent, gueltig_ab: "2026-06-01", angelegt_von: "ad-1", angelegt_am: "2026-06-01T10:00:00Z", runde_id: null });
    T.fahrschule_preise = [p("p1", "grundbetrag", "B", "Grundbetrag", "pauschal", 34900), p("p2", "fahrstunde", "B", "Übungsfahrstunde", "45min", 6000)];
    T.fahrschule_briefkopf = [{ fahrschule_id: FS, name: "Fahrschule Muster GmbH", vertreten: "Alex Muster", strasse: "Musterstraße 1", plz: "12345", ort: "Musterstadt", telefon: "01234 567", email: "info@example.org", agb_url: "www.example.org/agb", datenschutz_url: "", agb_text: "", preise_fest_monate: 6, abrechnung_tage: 3, theorie_wieder_prozent: 0, behoerden: [], geaendert_am: "2026-01-01T10:00:00Z" }];
    T.schueler_vertragsdaten = []; T.ausbildungsvertraege = []; T.vertrag_unterschriften = []; T.schueler_pakete = [];
    const s = (id, werte) => Object.assign(T.schueler.find((x) => x.id === id), werte);
    s("s1", { name: "Erika Beispiel", klasse: "B", vorbesitz: [], ausbildungsart: "ersterwerb", vertrag_am: null, strasse: "Beispielweg 3", plz: "12345", ort: "Musterstadt", telefon: "0170 000000", email: "", ausbildung: { geburtsdatum: "2001-04-12" } });
    s("s2", { name: "Kim Jung", klasse: "B", vorbesitz: [], ausbildungsart: "ersterwerb", vertrag_am: "2026-07-01", strasse: "Weg 1", plz: "12345", ort: "Musterstadt", telefon: "0170 000001", email: "kim@example.org", ausbildung: { geburtsdatum: window.__JUNG } });
    F.functions = Object.assign(F.functions || {}, { "public-anmeldung": (b) => window.__server(b, T.ausbildungsvertraege) });
  }
  async function buero({ nutzer = "sa-1", sid = "s1", breite = 1366, hoehe = 860, vorbereiten } = {}) {
    const d = bauDaten(HEUTE), session = { user: { id: nutzer, email: nutzer + "@example.org" } };
    const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, acceptDownloads: true, hasTouch: breite < 700 });
    const page = await ctx.newPage(), konsole = [];
    page.on("console", (m) => { if (m.type() === "error") konsole.push(m.text()); });
    page.on("pageerror", (e) => konsole.push(String(e)));
    await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
    await page.route(/fonts\.(googleapis|gstatic)\.com|brightsky|open-meteo/, (r) => r.fulfill({ status: 200, body: "" }));
    await page.exposeFunction("__server", (b, l) => server(b, l || []));
    const extra = vorbereiten ? vorbereiten.toString().replace(/^[^{]*{/, "").replace(/}\s*$/, "") : "";
    await page.addInitScript(([d, s, v, w, jung]) => {
      window.__JUNG = jung;
      window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: s };
      (new Function("F", v))(window.__FAKE); if (w) (new Function("F", w))(window.__FAKE);
    }, [d, session, daten.toString().replace(/^[^{]*{/, "").replace(/}\s*$/, ""), extra, (Number(HEUTE.slice(0, 4)) - 17) + "-01-01"]);
    await page.goto(basis + "buero.html#akte?id=" + sid + "&reiter=vertrag");
    await page.waitForTimeout(400);
    const frage = await page.waitForSelector("#wer:not([hidden])", { timeout: 1200 }).catch(() => null);
    if (frage) { await page.click(`#werListe button:has-text("Paula Muster")`); await page.keyboard.type(PIN["Paula Muster"], { delay: 20 }); await page.waitForTimeout(400); }
    await page.waitForSelector(".av-seite [data-av-machen], .av-seite [data-av-link], .av-seite .knopfreihe", { timeout: 8000 });
    return { page, ctx, konsole };
  }
  const tab = (page, f) => page.evaluate(f);
  const akte = (page) => page.locator(".av-seite").innerText();
  const machen = async (page) => { await page.click("[data-av-machen]"); await page.locator("dialog.av-dialog").waitFor(); return page.locator("dialog.av-dialog"); };
  const zeichnen = async (page) => { const z = page.locator("dialog.av-zeichnen"); await z.waitFor(); await malen(page, "dialog.av-zeichnen canvas"); return z; };
  const dlgPasst = (page, sel) => page.evaluate((sel) => { const d = document.querySelector(sel); const i = d.querySelector(".dialog-inhalt"); return d.scrollWidth <= d.clientWidth + 1 && i.scrollWidth <= i.clientWidth + 1 && [...d.querySelectorAll("footer .knopf")].every((k) => { const r = k.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight + 1; }); }, sel);

  for (const [name, o] of [["Schalter aus (Leitung)", { nutzer: "ad-1" }], ["Tabelle fehlt (Super-Admin)", { vorbereiten: function (F) { F.fehler = { vertrag_unterschriften: "Could not find the table 'public.vertrag_unterschriften' in the schema cache" }; F.spaltenFehlen = { ausbildungsvertraege: ["dokument_id"] }; } }]]) {
    const { page, ctx, konsole } = await buero(o);
    const d = await machen(page);
    await d.locator("[name=av_weg][value=papier]").check();
    pruefe(`B0 ${name}: nur Papier (hier oder zu Hause), Knopf „Vertrag drucken“`, await d.locator("[name=av_weg]").count() === 2 && !/Wie wird unterschrieben/.test(await d.innerText()) && await d.locator("button[value=ok]").innerText() === "Vertrag drucken");
    const [neu] = await Promise.all([ctx.waitForEvent("page"), d.locator("button[value=ok]").click()]); await page.waitForFunction(() => !document.querySelector("dialog.av-dialog")); await neu.close();
    await page.waitForSelector("[data-av-unterschrieben]");
    pruefe(`B0b ${name}: Papier wie bisher, keine Fehler`, await tab(page, () => window.__FAKE.tabellen.ausbildungsvertraege[0].status) === "gedruckt" && !konsole.length, konsole.join(" | ")); await ctx.close();
  }
  { // ---------- hier in der Fahrschule, minderjährig mit zwei Eltern, anderes Datum, Häkchen, fertig, nachholen, Widerruf
    const { page, ctx, konsole } = await buero({ sid: "s2" });
    const d = await machen(page);
    pruefe("B1 Wahl da (zweimal Papier, zweimal digital), nichts vorgewählt", await d.locator("[name=av_weg]").count() === 4 && await d.locator("[name=av_weg]:checked").count() === 0 && /Wo unterschrieben wird/.test(await d.locator("[data-av-stand]").innerText()) && await d.locator("button[value=ok]").innerText() === "Vertrag drucken");
    await d.locator("[name=eltern1]").fill("Pat Jung"); await d.locator("[name=eltern2]").fill("Chris Jung"); await d.locator("[name=datum]").fill(HEUTE);
    await d.locator("[name=av_weg][value=vor_ort]").check();
    pruefe("B2 Knopf heißt „Weiter zur Unterschrift“", await d.locator("button[value=ok]").innerText() === "Weiter zur Unterschrift"); await bild(page, "buero-wahl");
    await d.locator("button[value=ok]").click();
    const z = page.locator("dialog.av-zeichnen"); await z.waitFor();
    pruefe("B3 Schritt 2: Name vorbelegt, vor der Unterschrift nichts angelegt", (await z.locator("[name=av_name]").inputValue()).length > 2 && await tab(page, () => window.__FAKE.tabellen.ausbildungsvertraege.length) === 0);
    await z.locator("button[value=ok]").click(); await page.waitForTimeout(200);
    pruefe("B4 ohne Unterschrift kein Vertrag", await z.isVisible() && await tab(page, () => window.__FAKE.tabellen.ausbildungsvertraege.length) === 0);
    pruefe("B4b rote Meldung im Fenster", await z.locator(".dialog-meldung").count() === 1);
    await zeichnen(page); pruefe("B4c unterschrieben: die rote Meldung ist weg, auch unten", await z.locator(".dialog-meldung").count() === 0 && !(await page.locator("#toast").evaluate((t) => t.classList.contains("zeigen"))));
    await z.locator("[name=av_name]").fill("Büro Muster"); await bild(page, "buero-unterschrift");
    await z.locator("button[value=ok]").click();
    await page.locator("dialog[open]", { hasText: "Welches Vertragsdatum gilt" }).waitFor();
    pruefe("B5 anderes Datum in der Akte: Rückfrage wie beim Papier", true);
    await page.locator("dialog[open] button", { hasText: "übernehmen" }).click();
    const l = page.locator("dialog.av-links"); await l.waitFor(); await page.waitForTimeout(500);
    const db = await tab(page, () => ({ v: window.__FAKE.tabellen.ausbildungsvertraege[0], u: window.__FAKE.tabellen.vertrag_unterschriften.map((u) => u.rolle + u.nr + ":" + u.name + ":" + !!u.am), offen: document.querySelectorAll("dialog[open]").length }));
    pruefe("B6 Vertrag offen (vor_ort), Wahl im Inhalt, Fahrschule unterschrieben, drei Personen offen", db.v.status === "offen" && db.v.weg === "vor_ort" && db.v.inhalt.weg === "vor_ort" && db.v.akte_datum === "ersetzen" && db.u.join() === "fahrschule1:Büro Muster:true,schueler1:Kim Jung:false,eltern1:Pat Jung:false,eltern2:Chris Jung:false" && db.offen === 1, JSON.stringify(db.u) + " offen " + db.offen);
    const links = await l.locator("[data-av-auf]").evaluateAll((a) => a.map((i) => i.dataset.avAuf));
    pruefe("B7 drei Karten mit QR-Code und eigenem Link", await l.locator(".av-karte").count() === 3 && await l.locator("img.av-qr").count() === 3 && new Set(links).size === 3 && links.every((u) => /\/vertrag\.html\?u=[0-9a-f]{64}$/.test(u)));
    const offenK = () => l.locator("details.av-karte[open]").evaluateAll((a) => a.map((k) => k.dataset.avPerson).join());
    pruefe("B7b nur eine Person offen: der Schüler, sichtbar ist nur sein Code", await offenK() === "schueler1" && await l.locator("img.av-qr:visible").count() === 1);
    await l.locator("[data-av-person=eltern2] > summary").click(); await page.waitForTimeout(100); pruefe("B7c andere Person antippen: die erste geht zu", await offenK() === "eltern2" && await l.locator("img.av-qr:visible").count() === 1);
    await l.locator("[data-av-person=schueler1] > summary").click(); await page.waitForTimeout(100);
    pruefe("B7d vor Ort: nur Code und dieses Gerät, nichts zum Verschicken, gilt nur heute", await l.locator("[data-av-person=schueler1] [data-av-auf]").isVisible() && await l.locator("[data-av-wa], [data-av-mail], [data-av-kopieren]").count() === 0 && /gilt nur heute und nur hier/.test(await l.innerText()));
    await bild(page, "buero-links");
    const [neu] = await Promise.all([ctx.waitForEvent("page"), l.locator("[data-av-auf]").first().click()]);
    pruefe("B9 „Auf diesem Gerät unterschreiben“ öffnet vertrag.html im neuen Fenster", neu.url().includes("vertrag.html?u=")); await neu.close();
    await page.mouse.click(5, 5); await page.keyboard.press("Escape"); await page.waitForTimeout(200);
    pruefe("B10 Fenster mit den Links geht nicht versehentlich zu", await l.isVisible());
    await tab(page, () => { window.__FAKE.tabellen.vertrag_unterschriften.find((u) => u.rolle === "schueler").am = new Date().toISOString(); });
    await l.locator(".av-karte.da").first().waitFor({ timeout: 7000 });
    pruefe("B11 Häkchen kommt von selbst, der Code verschwindet", /✓ Unterschrieben/.test(await l.locator("[data-av-person=schueler1]").innerText()) && !(await l.locator("[data-av-person=schueler1] img").isVisible()) && /2 Unterschriften/.test(await l.locator("[data-av-alle]").innerText()));
    pruefe("B11b danach ist der nächste Elternteil offen", await offenK() === "eltern1");
    await tab(page, () => { const F = window.__FAKE; F.tabellen.vertrag_unterschriften.forEach((u) => { u.am = u.am || new Date().toISOString(); }); Object.assign(F.tabellen.ausbildungsvertraege[0], { status: "unterschrieben", unterschrieben_am: F.tabellen.ausbildungsvertraege[0].vertrag_am }); });
    await page.waitForFunction(() => /Der Vertrag gilt/.test(document.querySelector("dialog.av-links [data-av-alle]").textContent), null, { timeout: 7000 });
    await page.waitForTimeout(600); const abfragen = await tab(page, () => window.__FAKE.log.length); await page.waitForTimeout(4600);
    pruefe("B12 alles da: Nachfragen hört auf", !(await page.evaluate((n) => window.__FAKE.log.slice(n).some((e) => e.tabelle === "vertrag_unterschriften"), abfragen)));
    await l.locator("button[value=ok]").click(); await page.waitForSelector("[data-av-nachholen]");
    pruefe("B13 digital unterschrieben: Datum, PDF, Führerscheinstelle, kein „Ist unterschrieben“, kein Rückgängig", /Unterschrieben am/.test(await akte(page)) && /Vertrag als PDF/.test(await akte(page)) && await page.locator("[data-av-amt]").count() === 1 && await page.locator("[data-av-unterschrieben]").count() === 0 && await page.locator("button:visible", { hasText: "Rückgängig" }).count() === 0);
    pruefe("B14 fehlt Ablage oder Kopie: Hinweis mit „Nachholen“", /noch nicht bei den Dokumenten/.test(await akte(page)) && /noch nicht verschickt/.test(await akte(page))); await bild(page, "buero-fertig-nachholen");
    gerufen = [];
    await page.click("[data-av-nachholen]"); await page.waitForTimeout(500);
    pruefe("B15 „Nachholen“ ruft av_ablegen", gerufen.some((q) => q.action === "av_ablegen" && q.vertrag_id));
    const [pdfF] = await Promise.all([ctx.waitForEvent("page"), page.click(".av-seite [data-av-druck]")]); await page.waitForTimeout(400);
    pruefe("B16 „Vertrag als PDF“ holt av_pdf mit der Vertragsnummer", gerufen.some((q) => q.action === "av_pdf" && q.vertrag_id)); await pdfF.close();
    await page.click("[data-av-amt]"); await page.locator("dialog[open]", { hasText: "Führerscheinstelle" }).waitFor(); pruefe("B17 „Für die Führerscheinstelle“ geht", true); await page.keyboard.press("Escape"); await page.waitForTimeout(400);
    await tab(page, () => Object.assign(window.__FAKE.tabellen.ausbildungsvertraege[0], { widerrufen_am: "2026-12-23T13:05:00Z", widerruf_name: "Pat <b>Jung</b>", widerruf_email: "pat@example.org" }));
    await tab(page, () => { location.hash = "#schueler"; }); await page.waitForTimeout(300); await tab(page, () => { BVertrag._test.V.liste = {}; location.hash = "#akte?id=s2&reiter=vertrag"; });
    await page.waitForSelector(".av-widerruf");
    pruefe("B18 Widerruf: rote Meldung mit Datum, Uhrzeit, Name (als Text)", /widerrufen.*23\.12\.2026 um 14:05 Uhr von Pat <b>Jung<\/b>, pat@example\.org/s.test(await page.locator(".av-widerruf").innerText()) && await page.locator(".av-widerruf b").count() === 1); await bild(page, "buero-widerrufen");
    gerufen = []; await page.click("[data-av-was=widerruf]"); await page.waitForTimeout(400);
    pruefe("B18a Bestätigung nicht verschickt: Hinweis mit „Nachholen“", gerufen.some((q) => q.action === "av_ablegen" && q.vertrag_id));
    await tab(page, () => { Object.assign(window.__FAKE.tabellen.ausbildungsvertraege[0], { status: "ersetzt", unterschrieben_am: null }); BVertrag._test.V.liste = {}; location.hash = "#schueler"; }); await page.waitForTimeout(300); await tab(page, () => { location.hash = "#akte?id=s2&reiter=vertrag"; });
    await page.waitForSelector(".av-widerruf");
    pruefe("B18b früh widerrufen (ersetzt): rote Meldung bleibt oben, kein Geld-Satz", /bevor alle unterschrieben hatten.*14:05 Uhr/s.test(await page.locator(".av-widerruf").innerText()) && !/zurückzahlen/.test(await page.locator(".av-widerruf").innerText()) && /widerrufen am 23\.12\.2026/.test(await page.locator(".av-alte").textContent()) && await page.locator("[data-av-machen]").count() === 1);
    pruefe("B19 keine Fehler in der Konsole", !konsole.length, konsole.join(" | ")); await ctx.close();
  }
  { // ---------- langsames Netz: während geprüft und gespeichert wird, geht nichts zu; Bildschirmsperre behält die Links
    const { page, ctx, konsole } = await buero({ breite: 360, hoehe: 740 });
    const d = await machen(page); await d.locator("[name=email]").fill("erika@example.org"); await d.locator("[name=av_weg][value=online]").check();
    await page.evaluate(() => { const F = window.__FAKE, f = F.functions["public-anmeldung"]; F.functions["public-anmeldung"] = (b) => new Promise((gut) => { window.__weiter = () => { F.functions["public-anmeldung"] = f; gut(f(b)); }; }); });
    await d.locator("button[value=ok]").click(); await page.waitForFunction(() => window.__weiter);
    const text = await d.locator("button[value=ok]").innerText(); await page.keyboard.press("Escape"); await page.evaluate(() => history.back()); await page.waitForTimeout(300);
    pruefe("N1 „Weiter zur Unterschrift“ im langsamen Netz: Knöpfe gesperrt, Fenster bleibt", text === "Wird geprüft …" && await d.isVisible() && await d.locator("header button").isDisabled() && await d.locator("footer button:enabled").count() === 0, text);
    await page.evaluate(() => window.__weiter()); const z = page.locator("dialog.av-zeichnen"); await z.waitFor(); pruefe("N1b danach ist alles wieder frei", await d.locator("button[value=ok]").innerText() === "Weiter zur Unterschrift" && await d.locator("button[value=ok]").isEnabled());
    await zeichnen(page);
    await page.evaluate(() => { const alt = supa.rpc.bind(supa); window.__weiter = null; supa.rpc = (n, p) => (n === "vertrag_digital_starten" ? new Promise((gut) => { window.__weiter = () => { supa.rpc = alt; gut(alt(n, p)); }; }) : alt(n, p)); });
    await z.locator("button[value=ok]").click(); await page.waitForFunction(() => window.__weiter); await page.evaluate(() => history.back()); await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    pruefe("N2 „Unterschreiben und weiter“: Zurück bricht nicht halb ab, keine Frage „verwerfen“", await z.isVisible() && await page.locator("dialog[open]").count() === 2 && await z.locator("footer button:enabled").count() === 0);
    await page.evaluate(() => window.__weiter()); const l = page.locator("dialog.av-links"); await l.waitFor(); await page.waitForTimeout(400);
    const vorher = await l.locator(".av-linkfeld").first().inputValue(); await page.evaluate(() => parkeFenster()); await page.waitForTimeout(300); const weg = await page.locator("dialog[open]").count() === 0;
    await page.evaluate(() => stelleFensterWieder()); await page.waitForTimeout(300);
    pruefe("N3 nach der Bildschirmsperre sind die Links wieder da", weg && await l.isVisible() && await l.locator(".av-linkfeld").first().inputValue() === vorher);
    await tab(page, () => { window.__FAKE.tabellen.vertrag_unterschriften.find((u) => u.rolle === "schueler").am = new Date().toISOString(); });
    await l.locator(".av-karte.da").first().waitFor({ timeout: 7000 }); pruefe("N4 und das Häkchen kommt weiter von selbst", true);
    await l.locator("button[value=ok]").click(); await page.waitForFunction(() => !document.querySelector("dialog.av-links")); pruefe("N5 „Fertig“ räumt das Fenster weg, keine Fehler", !konsole.length, konsole.join(" | ")); await ctx.close();
  }
  { // ---------- per Link, am Handy, E-Mail Pflicht, neuer Link, abbrechen
    const { page, ctx, konsole } = await buero({ breite: 360, hoehe: 740 });
    const d = await machen(page);
    await d.locator("[name=av_weg][value=online]").check();
    // Im Archiv wäre der Link für den Kunden tot: am Handy gesperrt, auf Papier nicht
    const stand = async (weg) => { await d.locator(`[name=av_weg][value=${weg}]`).check(); return /im Archiv/.test(await d.locator("[data-av-stand]").innerText()); }, archiv = (an) => page.evaluate((an) => { S.schueler.find((x) => x.id === akteId()).inaktiv_seit = an ? KR.todayISO() : null; }, an);
    await archiv(true); const arch = [await stand("vor_ort"), await stand("online"), await stand("papier")]; await archiv(false); arch.push(await stand("online"));
    pruefe("L00 Schüler im Archiv: Unterschrift am Handy gesperrt mit Erklärung, Papier geht", arch.join() === "true,true,false,false", arch.join());
    await d.locator("[name=av_weg][value=zuhause]").check(); const nachHause = await d.locator("[data-av-zuhause]").isVisible() && await d.locator("button[value=ok]").innerText() === "Vertrag drucken"; await d.locator("[name=av_weg][value=online]").check();
    pruefe("L0 Papier für zu Hause: Hinweis zum Widerruf, wird gedruckt, nicht digital", nachHause && await d.locator("[data-av-zuhause]").isHidden());
    pruefe("L1 per Link ohne E-Mail: steht unter „Es fehlt noch“, Knopf gesperrt", await d.locator("button[value=ok]").isDisabled() && /E-Mail \(für die Unterschrift am Handy\)/.test(await d.locator("[data-av-stand]").innerText()));
    await d.locator("[data-av-feld=email]").click();
    pruefe("L2 Tippen springt ins E-Mail-Feld", await page.evaluate(() => document.activeElement.name) === "email");
    await bild(page, "buero-handy-fehlt");
    await d.locator("[name=email]").fill("erika@example.org");
    { // Alter: am Handy zählt heute, auf Papier der Vertragstag
      const merk = await tab(page, () => { const f = document.querySelector("dialog.av-dialog form") || document.querySelector("dialog.av-dialog"); return { d: f.querySelector("[name=datum]").value, g: f.querySelector("[name=geburtsdatum]").value, n: f.querySelector("[name=nachname]").value }; });
      const eltern = () => d.locator("[data-av-eltern]").isVisible();
      if (await d.locator("[name=geburtsdatum]").isEditable()) {
        await d.locator("[name=geburtsdatum]").fill((Number(HEUTE.slice(0, 4)) - 18) + HEUTE.slice(4)); await d.locator("[name=datum]").fill(new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10));
        const online = await eltern(); await d.locator("[name=av_weg][value=papier]").check(); const papier = await eltern(); await d.locator("[name=av_weg][value=online]").check();
        pruefe("L2b heute 18, Vertragsdatum davor: Eltern nur auf Papier nötig", online === false && papier === true, online + " " + papier);
        await d.locator("[name=geburtsdatum]").fill(merk.g); await d.locator("[name=datum]").fill(merk.d);
      } else pruefe("L2b Geburtsdatum änderbar", false);
      if (await d.locator("[name=nachname]").isEditable()) { await d.locator("[name=nachname]").fill("Иванов"); pruefe("L2c Name in fremder Schrift: steht unter „Es fehlt noch“", /lateinischen Buchstaben/.test(await d.locator("[data-av-stand]").innerText()) && await d.locator("button[value=ok]").isDisabled()); await d.locator("[name=nachname]").fill(merk.n); }
    }
    pruefe("L3 am Handy passt das Fenster", await d.locator("button[value=ok]").isEnabled() && await dlgPasst(page, "dialog.av-dialog"));
    await d.locator("button[value=ok]").click();
    const z = await zeichnen(page); await bild(page, "buero-handy-unterschrift");
    pruefe("L4 Unterschrift-Fenster passt am Handy", await dlgPasst(page, "dialog.av-zeichnen"));
    await z.locator("button[value=ok]").click();
    const l = page.locator("dialog.av-links"); await l.waitFor(); await page.waitForTimeout(500);
    pruefe("L5 weg online, E-Mail im Inhalt und in der Akte, eine Karte", await tab(page, () => { const v = window.__FAKE.tabellen.ausbildungsvertraege[0]; return v.weg === "online" && v.inhalt.weg === "online" && v.inhalt.schueler.email === "erika@example.org" && window.__FAKE.tabellen.schueler.find((s) => s.id === "s1").email === "erika@example.org"; }) && await l.locator(".av-karte").count() === 1);
    pruefe("L6 Karten-Fenster passt am Handy", await dlgPasst(page, "dialog.av-links")); await bild(page, "buero-handy-links");
    pruefe("L6b von zu Hause: WhatsApp zuerst, Code zugeklappt", await l.locator("[data-av-wa].haupt").isVisible() && !(await l.locator("img.av-qr").isVisible()) && await l.locator("[data-av-person=schueler1]").evaluate((k) => k.open));
    await l.locator(".av-anders > summary").click(); pruefe("L6c „Doch hier unterschreiben“ zeigt den Code", await l.locator("img.av-qr").isVisible() && await l.locator("[data-av-auf]").isVisible());
    const erster = await l.locator(".av-linkfeld").inputValue();
    const wa = await l.locator("[data-av-wa]").getAttribute("href"), mail = await l.locator("[data-av-mail]").getAttribute("href");
    pruefe("L6d WhatsApp und E-Mail tragen den Link", wa.startsWith("https://wa.me/") && decodeURIComponent(wa).includes(erster) && mail.startsWith("mailto:erika@example.org?") && decodeURIComponent(mail).includes(erster), wa);
    await l.locator("button[value=ok]").click(); await page.waitForSelector("[data-av-link]");
    pruefe("L7 Reiter: „Wartet auf Unterschrift“, je Person Stand und Frist", /Wartet auf Unterschrift/.test(await akte(page)) && /unterschrieben am/.test(await akte(page)) && /offen, Link gilt bis/.test(await akte(page)) && await page.locator("[data-av-link]").count() === 1); await bild(page, "buero-handy-wartet", true);
    // Zweiter PC mit altem Stand: eine laufende Unterschrift wird nicht still ersetzt
    const still = await page.evaluate(async () => { const v = window.__FAKE.tabellen.ausbildungsvertraege[0], r = []; for (const [n, w] of [["vertrag_anlegen", "papier"], ["vertrag_digital_starten", "online"]]) { const e = await supa.rpc(n, { p_schueler: v.schueler_id, p_fassung: v.fassung, p_inhalt: { ...v.inhalt, weg: w }, p_weg: w, p_name: "Berta Büro", p_unterschrift: "data:image/jpeg;base64,AAAA", p_akte_datum: "behalten" }); r.push(e.error && e.error.message); } return [r, v.status]; });
    pruefe("L7b läuft schon eine Unterschrift: weder Papier noch neuer Link ersetzt sie", still[0].every((x) => /läuft schon eine Unterschrift/.test(x || "")) && still[1] === "offen", JSON.stringify(still));
    const im = async (an) => { await page.evaluate((an) => { S.schueler.find((x) => x.id === akteId()).inaktiv_seit = an ? KR.todayISO() : null; zeichne(); }, an); await page.waitForTimeout(300); return /Der Schüler ist im Archiv/.test(await akte(page)); };
    pruefe("L7c inzwischen im Archiv: der Reiter sagt, dass Unterschreiben erst wieder mit „Aktiv“ geht", await im(true) && !(await im(false)));
    await page.click("[data-av-link]");
    const frage = page.locator("dialog[open]", { hasText: "Neuen Link machen" }); await frage.waitFor();
    pruefe("L8 neuer Link: Hinweis, dass der alte nicht mehr geht", /alte Link.*nicht mehr/s.test(await frage.innerText()));
    await frage.locator("button[value=ok]").click(); await l.waitFor(); await page.waitForTimeout(400);
    pruefe("L9 neuer Link ist ein anderer", (await l.locator(".av-linkfeld").inputValue()) !== erster);
    await l.locator("button[value=ok]").click(); await page.waitForSelector("[data-av-abbrechen]");
    await page.click("[data-av-abbrechen]"); const ab = page.locator("dialog[open]", { hasText: "Unterschrift abbrechen" }); await ab.waitFor();
    await ab.locator("button", { hasText: "Nein" }).click(); await page.waitForTimeout(400);
    pruefe("L10 Rückfrage „Nein“: nichts passiert", await tab(page, () => window.__FAKE.tabellen.ausbildungsvertraege[0].status) === "offen");
    await page.click("[data-av-abbrechen]"); await ab.waitFor(); await ab.locator("button", { hasText: "Ja, abbrechen" }).click(); await page.waitForSelector("[data-av-machen]");
    pruefe("L11 abgebrochen: wieder kein Vertrag, früherer in der Liste", await tab(page, () => window.__FAKE.tabellen.ausbildungsvertraege[0].status) === "ersetzt" && /Noch kein Vertrag/.test(await akte(page)) && /Frühere Verträge \(1\)/.test(await akte(page)));
    pruefe("L12 keine Fehler in der Konsole", !konsole.length, konsole.join(" | ")); await ctx.close();
  }
} catch (e) { schlecht++; console.log("FEHLER  Abbruch: " + (e && e.stack || e)); }
await browser.close(); server_.close();
console.log(`\n${ok} ok, ${schlecht} Fehler`);
process.exit(schlecht ? 1 : 0);
