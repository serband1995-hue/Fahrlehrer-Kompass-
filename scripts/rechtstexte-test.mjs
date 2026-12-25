// Rechtstexte-Test (Runde 1, T5): datenschutz.html, impressum.html, avv.html, unterauftragnehmer.html
//   R1 jede Seite lädt bei 360 und 1366 px ohne Konsolenfehler, ohne seitliches Wischen
//   R2 jede Seite zeigt oben „Entwurf – vor Veröffentlichung von einem Anwalt prüfen lassen“ und sichtbare Platzhalter ([…], gelb)
//   R3 Datenschutz nennt Papierkorb höchstens 7 Tage, § 31 FahrlG als „rechtlich zu prüfen“, kein Tracking
//   R4 Büro-Seite: Link „Datenschutz“ führt hin, Zurück-Taste führt zurück zur Büro-Seite
//   R5 App (Einstellungen): Link führt hin, Zurück-Taste führt zurück
//      v219: Aus dem Büro führt „Zurück“ nie in die App (gleicher Tab, neuer Tab, nach Wechsel zu einer zweiten Rechtsseite), aus der App nie ins Büro
//   R6 Querverweise zwischen den vier Seiten; Seiten stehen in sw.js CORE_FILES
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/rechtstexte-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const { bauDaten } = require(join(ROOT, "buero-vorfuehrung.js"));
const fake = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    if (pfad === "/vorher.html") { res.writeHead(200, { "Content-Type": "text/html" }); res.end("<!doctype html><title>vorher</title>"); return; }
    const d = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(d);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

let fehlerZahl = 0, okZahl = 0;
async function pruefe(id, text, fn) {
  let r;
  try { r = await fn(); } catch (e) { r = "Test-Ausnahme: " + String(e.message || e).split("\n")[0]; }
  if (r === undefined || r === null || r === true || (Array.isArray(r) && !r.length)) { okZahl++; console.log(`ok  ${id} ${text}`); return; }
  fehlerZahl++; console.log(`FEHLER  ${id} ${text}: ${Array.isArray(r) ? r.join(" · ") : r}`);
}
const warte = (p, ms) => p.waitForTimeout(ms);
const SEITEN = ["datenschutz.html", "impressum.html", "avv.html", "unterauftragnehmer.html"];

// R1 bis R3, R6 (Querverweise)
for (const w of [360, 1366]) {
  for (const s of SEITEN) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 740 }, serviceWorkers: "block", locale: "de-DE" });
    const page = await ctx.newPage();
    const fehler = [];
    page.on("pageerror", (e) => fehler.push(String(e).slice(0, 150)));
    page.on("console", (m) => { if (m.type() === "error") fehler.push("Konsole: " + m.text().slice(0, 120)); });
    page.on("requestfailed", (r) => fehler.push("Anfrage fehlgeschlagen: " + r.url().replace(basis, "")));
    await page.route("**/*", (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.fallback() : r.abort()));
    const antwort = await page.goto(basis + s, { waitUntil: "load" });
    await warte(page, 200);
    const info = await page.evaluate(() => ({
      text: document.body.innerText,
      breit: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      platz: document.querySelectorAll(".platz").length,
      platzSichtbar: [...document.querySelectorAll(".platz")].every((e) => e.getBoundingClientRect().width > 0),
      links: [...document.querySelectorAll(".rnav a")].map((a) => a.getAttribute("href")),
      erster: (document.querySelector(".seite").firstElementChild || {}).className,
    }));
    const P = `[${s} @${w}]`;
    await pruefe("R1", `${P} lädt ohne Fehler, kein seitliches Wischen`, () => [...(antwort.status() === 200 ? [] : ["HTTP " + antwort.status()]), ...fehler, ...(info.breit > 0 ? ["seitlich wischbar um " + info.breit + " px"] : [])]);
    await pruefe("R2", `${P} „Entwurf“ oben und Platzhalter sichtbar`, () => [...(info.erster === "entwurf" && /Entwurf – vor Veröffentlichung von einem Anwalt prüfen lassen/.test(info.text) ? [] : ["Entwurf-Hinweis fehlt oder nicht oben"]), ...(info.platz > 0 && info.platzSichtbar ? [] : ["keine sichtbaren Platzhalter"])]);
    await pruefe("R7", `${P} Link „Zurück“ oben`, async () => (await page.locator("#zurueckLink").isVisible() ? null : "Zurück-Link fehlt"));
    await pruefe("R6", `${P} Querverweise zu allen vier Seiten`, () => SEITEN.filter((x) => !info.links.includes(x)).map((x) => "fehlt " + x));
    if (s === "datenschutz.html" && w === 360) {
      await pruefe("R3", `${P} Papierkorb höchstens 7 Tage, § 31 FahrlG „rechtlich zu prüfen“, kein Tracking`, () => [
        ...(/höchstens 7 Tage im Papierkorb/.test(info.text) && !/7 bis 90 Tage/.test(info.text) ? [] : ["Papierkorb-Frist fehlt"]),
        ...(/§ 31 FahrlG/.test(info.text) && /Rechtlich zu prüfen/.test(info.text) ? [] : ["§ 31 FahrlG nicht als zu prüfen markiert"]),
        ...(/kein Tracking/.test(info.text) ? [] : ["Tracking-Hinweis fehlt"]),
        ...(/Kurzwert \(Hash\) der IP-Adresse gespeichert und nach 30 Tagen gelöscht/.test(info.text) ? [] : ["IP-Hash-Satz fehlt"]),
        ...(/§ 14 der Nutzungsbedingungen[^]*widerspricht dieser Erklärung/.test(info.text) ? [] : ["§ 14-Hinweis fehlt"]),
        ...(/Strecken-Aufnahme/.test(info.text) && /Push-Benachrichtigungen/.test(info.text) && /Live-Quiz/.test(info.text) ? [] : ["Unterpunkte e) bis g) fehlen"]),
      ]);
    }
    if (s === "impressum.html" && w === 360) {
      await pruefe("R2", `${P} Pflichtplatzhalter (Name/Firma, Anschrift, E-Mail, Telefon, USt-ID, § 18 MStV)`, () => ["[Name/Firma]", "[Anschrift]", "[E-Mail]", "[Telefon]", "[USt-ID]", "[Verantwortlich nach § 18 MStV"].filter((x) => !info.text.includes(x)).map((x) => "fehlt " + x));
    }
    await ctx.close();
  }
}
await pruefe("R7", "das Skript für „Zurück“ ist in allen vier Seiten wortgleich", async () => {
  const s = await Promise.all(SEITEN.map(async (x) => ((await readFile(join(ROOT, x), "utf8")).match(/<script>\(function\(\)\{var a=document\.getElementById\("zurueckLink"\)[^]*?<\/script>/) || [""])[0]));
  return s.every((x) => x && x === s[0]) ? null : SEITEN.filter((_x, i) => !s[i] || s[i] !== s[0]).join();
});
await pruefe("R6", "alle Seiten und das Stylesheet stehen in sw.js CORE_FILES", async () => {
  const sw = await readFile(join(ROOT, "sw.js"), "utf8");
  return [...SEITEN, "rechtstexte.css"].filter((x) => !sw.includes(`"./${x}"`)).map((x) => "fehlt in sw.js: " + x);
});

// R4/R5: Einstieg aus Büro und App, Zurück-Taste
async function neueSeite({ id, rolle }) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", locale: "de-DE", timezoneId: "Europe/Berlin" });
  const page = await ctx.newPage();
  const fehler = [];
  page.on("pageerror", (e) => fehler.push(String(e).slice(0, 150)));
  page.on("dialog", (d) => { fehler.push("Fenster " + d.type()); d.dismiss().catch(() => {}); });
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route("**/*", (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) || /^(data|blob):/.test(r.request().url()) ? r.fallback() : r.abort()));
  await page.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => { if (typeof _eigenesSichern === "function") _eigenesSichern = async () => true; }); });
  const daten = bauDaten(new Date().toISOString().slice(0, 10));
  await page.addInitScript(([d, uid, rolle]) => {
    window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: { user: { id: uid, email: uid + "@example.org" } } };
    let p = d.tabellen.profiles.find((x) => x.id === uid);
    if (!p) { p = { id: uid, name: "Test Muster", email: uid + "@example.org", fahrschule_id: d.tabellen.fahrschulen[0].id, aktiv: true, agb_akzeptiert_version: "1.0" }; d.tabellen.profiles.push(p); }
    p.rolle = rolle;
    try { if (!localStorage.getItem("serband-data-owner")) localStorage.setItem("serband-data-owner", uid); } catch (e) {}
  }, [daten, id, rolle]);
  return { ctx, page, fehler };
}

{ // Büro
  const { ctx, page, fehler } = await neueSeite({ id: "sa-1", rolle: "super_admin" });
  await page.goto(basis + "vorher.html"); await page.goto(basis + "buero.html", { waitUntil: "load" });
  await page.waitForSelector("#nav a", { timeout: 12000 }).catch(() => {}); await warte(page, 600);
  await page.evaluate(() => { location.hash = "#einstellungen?thema=rechtliches"; }); await warte(page, 1000);
  await pruefe("R4", "[Büro, Super-Admin] Einstellungen › Rechtliches: Link „Datenschutz“ sichtbar", async () => ((await page.locator("#ansicht a[href='datenschutz.html#von=buero']").isVisible()) ? null : "Link nicht sichtbar"));
  await page.click("#ansicht a[href='datenschutz.html#von=buero']");
  await page.waitForURL(/datenschutz\.html/, { timeout: 8000 }).catch(() => {});
  const da = /datenschutz\.html/.test(page.url()) && /Entwurf/.test(await page.evaluate(() => document.body.innerText));
  await page.goBack({ timeout: 6000, waitUntil: "load" }).catch(() => {}); await warte(page, 1200);
  await pruefe("R4", "[Büro] Link führt zur Datenschutzseite, Zurück-Taste zur Büro-Seite", () => (!da ? "Datenschutzseite nicht erreicht" : /buero\.html/.test(page.url()) ? null : "Zurück landet auf " + page.url().replace(basis, "")));
  // Zurück-Link auf der Seite selbst führt zur Büro-Seite zurück
  await page.waitForSelector("#ansicht a[href='datenschutz.html#von=buero']", { timeout: 10000 }).catch(() => {}); await page.click("#ansicht a[href='datenschutz.html#von=buero']"); await page.waitForURL(/datenschutz\.html/, { timeout: 8000 }).catch(() => {});
  await page.click("#zurueckLink"); await warte(page, 1200);
  await pruefe("R7", "[Büro] „Zurück“ auf der Rechtsseite führt zur Büro-Seite", () => (/buero\.html/.test(page.url()) ? null : "landet auf " + page.url().replace(basis, "")));
  // v219: Wechsel zu einer zweiten Rechtsseite: „Zurück“ erst zur ersten, dann ins Büro
  await page.waitForSelector("#ansicht a[href='datenschutz.html#von=buero']", { timeout: 10000 }).catch(() => {}); await page.click("#ansicht a[href='datenschutz.html#von=buero']"); await page.waitForURL(/datenschutz\.html/, { timeout: 8000 }).catch(() => {});
  await page.click(".rnav a[href^='avv.html']"); await page.waitForURL(/avv\.html/, { timeout: 8000 }).catch(() => {});
  await pruefe("R7", "[Büro] zweite Rechtsseite: „Zurück“ zeigt aufs Büro, zwei Tipps landen dort, nie in der App", async () => {
    const f = [], h = await page.evaluate(() => document.getElementById("zurueckLink").href); if (h !== basis + "buero.html#einstellungen?thema=rechtliches") f.push("Link: " + h);
    await page.click("#zurueckLink"); await warte(page, 900); if (/index\.html/.test(page.url())) f.push("App nach dem ersten Tipp");
    if (!/buero\.html/.test(page.url())) { await page.click("#zurueckLink"); await warte(page, 1200); }
    if (!/buero\.html/.test(page.url())) f.push("landet auf " + page.url().replace(basis, "")); return f; });
  // In neuem Tab geöffnet (kein Verlauf): der Link selbst muss stimmen, auf jeder der vier Seiten
  await pruefe("R7", "[Büro] in neuem Tab geöffnet: „Zurück“ und Querverweise bleiben beim Büro, auf allen vier Seiten", async () => {
    const f = [];
    for (const s of SEITEN) { const t = await ctx.newPage(); await t.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake })); await t.goto(basis + s + "#von=buero"); const l = await t.evaluate(() => [...document.querySelectorAll(".rnav a")].filter((a) => !/#von=buero$/.test(a.getAttribute("href"))).length); if (l) f.push(s + ": " + l + " Querverweise ohne Merker");
      await t.click("#zurueckLink"); await warte(t, 700); if (!/buero\.html/.test(t.url())) f.push(s + " landet auf " + t.url().replace(basis, "")); await t.close(); }
    return f; });
  await pruefe("R4", "[Büro] keine JS-Fehler", () => fehler);
  await ctx.close();
}
{ // App
  const { ctx, page, fehler } = await neueSeite({ id: "sa-1", rolle: "super_admin" });
  await page.goto(basis + "vorher.html"); await page.goto(basis + "index.html", { waitUntil: "load" }); await warte(page, 1600);
  await page.evaluate(() => routeSettings()); await warte(page, 600);
  await page.evaluate(() => { const e = document.getElementById("rechtsLinks"); if (e) e.scrollIntoView(); });
  const da0 = await page.locator("#rechtsLinks a[href='impressum.html']").count();
  if (da0) { await page.evaluate(() => { document.querySelectorAll("details").forEach((d) => (d.open = true)); const e = document.getElementById("rechtsLinks"); let n = e; while (n) { if (n.classList && n.classList.contains("acc-body")) n.style.display = "block"; n = n.parentElement; } }); }
  const aurl = page.url();
  await page.click("#rechtsLinks a[href='impressum.html']", { timeout: 4000 }).catch(async () => { await page.evaluate(() => document.querySelector("#rechtsLinks a[href='impressum.html']").click()); });
  await page.waitForURL(/impressum\.html/, { timeout: 8000 }).catch(() => {});
  const da = /impressum\.html/.test(page.url()) && /Entwurf/.test(await page.evaluate(() => document.body.innerText));
  await page.goBack({ timeout: 6000, waitUntil: "load" }).catch(() => {}); await warte(page, 1500);
  await pruefe("R5", "[App, Einstellungen] Link vorhanden, führt zum Impressum, Zurück-Taste zur App", () => (!da0 ? "Link in den Einstellungen fehlt" : !da ? "Impressum nicht erreicht" : /index\.html/.test(page.url()) ? null : "Zurück landet auf " + page.url().replace(basis, "")));
  await pruefe("R7", "[App] „Zurück“ auf der Rechtsseite führt in die App, ohne Verlauf ebenso", async () => {
    const f = []; await page.goto(basis + "index.html", { waitUntil: "load" }); await warte(page, 800); await page.evaluate(() => { location.href = "impressum.html"; }); await page.waitForURL(/impressum\.html/, { timeout: 8000 }).catch(() => {});
    if ((await page.evaluate(() => document.getElementById("zurueckLink").href)) !== basis + "index.html") f.push("Link zeigt nicht auf die App");
    await page.click("#zurueckLink"); await warte(page, 1200); if (!/index\.html/.test(page.url())) f.push("landet auf " + page.url().replace(basis, ""));
    const t = await ctx.newPage(); await t.goto(basis + "avv.html"); await t.evaluate(() => { document.getElementById("zurueckLink").addEventListener("click", (e) => { e.preventDefault(); window.__ziel = e.currentTarget.href; }); }); await t.click("#zurueckLink"); const z = await t.evaluate(() => window.__ziel); if (z !== basis + "index.html") f.push("ohne Verlauf: " + z); await t.close();
    return f; });
  await pruefe("R5", "[App] keine JS-Fehler", () => fehler);
  await ctx.close();
}
await browser.close(); server.close();
console.log(`\n${okZahl} ok, ${fehlerZahl} Fehler`);
process.exit(fehlerZahl ? 1 : 0);
