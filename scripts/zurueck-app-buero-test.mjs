// Zurück-Taste zwischen App und Büro-Seite (🗣 Serband 18.12.2026: „Man kann zwar rüber, aber man kann kaum noch zurück.“
// Er nutzt die Zurück-Taste des Browsers am PC). Ursache (Nachbau Bedienungs-Prüfer): Die App legte bei JEDEM Start eine neue
// Zurück-Sperre in den Verlauf, auch wenn man per Zurück kam. Dadurch war „Vor“ zur Büro-Seite gelöscht, der Verlauf wuchs bei jedem
// Wechsel und viele Zurück-Tipps zeigten nur „Nochmal zurück zum Beenden“. Dazu ersetzten die Knöpfe den Eintrag (location.replace),
// so führte Zurück aus der App auf eine ältere Büro-Seite.
// Prüft am PC (1280×800) mit Attrappe, für Super-Admin (eigene Ansicht, Knopf auf „Heute“) und Leitung fährt selbst (Gesamtansicht, #fsBueroLink):
//   Z1 hin zur Büro-Seite, sofort Zurück → App, bleibt dort, keine Anmeldung
//   Z2 danach „Vor“ → wieder die Büro-Seite (Verlauf nicht gelöscht)
//   Z3 drei Runden App → Büro (2 Bereiche) → „Zur Fahrlehrer-Ansicht“: EIN Zurück aus der App führt auf den zuletzt gezeigten Büro-Bereich
//   Z4 der Verlauf wächst je Runde nur um die besuchten Seiten (keine doppelten Sperren)
//   Z5 keine JS-Fehler
//   Z7 Büro-Seite aus dem Zwischenspeicher (pageshow persisted): Knopf „Zur …-Ansicht“ wieder frei
//   Z6 Fahrlehrer, den buero.html automatisch zur App schickt: Zurück auf der ersten Seite fragt weiter („Nochmal zurück zum Beenden“)
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/zurueck-app-buero-test.mjs      Gegenprobe: KOMPASS_ROOT=/pfad/alter/stand
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = process.env.KOMPASS_ROOT || join(fileURLToPath(new URL(".", import.meta.url)), "..");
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

async function neueSeite({ id, rolle, faehrt, startseite }) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", locale: "de-DE", timezoneId: "Europe/Berlin" });
  const page = await ctx.newPage();
  const fehler = [];
  page.on("pageerror", (e) => fehler.push(String(e).slice(0, 150)));
  page.on("dialog", (d) => { fehler.push("Fenster " + d.type() + ": " + d.message().slice(0, 80)); d.dismiss().catch(() => {}); });
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route("**/*", (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) || /^(data|blob):/.test(r.request().url()) ? r.fallback() : r.abort()));
  // Die Attrappe kennt das Sichern der eigenen Daten nicht: „Zur Büro-Seite“ bräche sonst mit „Noch nicht alles gesichert“ ab
  await page.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => { if (typeof _eigenesSichern === "function") _eigenesSichern = async () => true; }); });
  const daten = bauDaten(new Date().toISOString().slice(0, 10));
  await page.addInitScript(([d, uid, rolle, faehrt, ks]) => {
    window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: { user: { id: uid, email: uid + "@example.org" } } };
    let p = d.tabellen.profiles.find((x) => x.id === uid);
    if (!p) { p = { id: uid, name: "Test Muster", email: uid + "@example.org", fahrschule_id: d.tabellen.fahrschulen[0].id, aktiv: true, agb_akzeptiert_version: "1.0" }; d.tabellen.profiles.push(p); }
    p.rolle = rolle; if (faehrt) p.faehrt_selbst = true;
    try { if (!localStorage.getItem("serband-data-owner")) localStorage.setItem("serband-data-owner", uid); } catch (e) {}
    try { if (ks && !sessionStorage.getItem("__ksgesetzt")) { localStorage.setItem("kompass-startseite", JSON.stringify({ [uid]: ks })); sessionStorage.setItem("__ksgesetzt", "1"); } } catch (e) {}
  }, [daten, id, rolle, !!faehrt, startseite]);
  return { ctx, page, fehler };
}
const aufBuero = (p) => /buero\.html/.test(p.url());
const eintraege = (p) => p.evaluate(() => ({ n: navigation.entries().length, i: navigation.currentEntry.index })).catch(() => ({ n: -1, i: -1 }));
const zurueck = async (p) => { await p.goBack({ timeout: 6000, waitUntil: "load" }).catch(() => {}); await warte(p, 900); };
const appSichtbar = (p) => p.evaluate(() => { const lo = document.getElementById("loginOverlay"); return !!document.getElementById("view") && !(lo && !lo.classList.contains("hidden")); }).catch(() => false);

const FAELLE = [
  { n: "Super-Admin, eigene Ansicht (Knopf auf Heute)", id: "sa-1", rolle: "super_admin", startseite: "eigen", hin: async (p) => { await p.evaluate(() => routeDashboard()); await p.click("#h2Buero"); } },
  { n: "Leitung fährt selbst, Gesamtansicht (Knopf „Zur Büro-Seite“)", id: "ad-2", rolle: "fahrschule_admin", faehrt: true, startseite: "gesamt", hin: async (p) => { await p.click("#fsBueroLink"); } },
];

for (const F of FAELLE) {
  const P = `[${F.n}]`;
  const { ctx, page, fehler } = await neueSeite(F);
  await page.goto(basis + "vorher.html"); await page.goto(basis + "index.html", { waitUntil: "load" }); await warte(page, 1400);
  // Z1: hin, sofort zurück
  await F.hin(page);
  const hin = await page.waitForURL(/buero\.html/, { timeout: 12000 }).then(() => true).catch(() => false);
  await page.waitForSelector("#nav a", { timeout: 8000 }).catch(() => {}); await warte(page, 600);
  await zurueck(page); await warte(page, 2000);
  await pruefe("Z1", `${P} zur Büro-Seite, Zurück → App, bleibt dort, ohne Anmeldung`, async () => (!hin ? "Büro-Seite nicht erreicht" : aufBuero(page) ? "wieder auf der Büro-Seite: " + page.url() : !/index\.html/.test(page.url()) ? "nicht in der App: " + page.url() : (await appSichtbar(page)) ? null : "App nicht bedienbar (Anmeldung?)"));
  // Z2: Vor → wieder Büro
  await page.goForward({ timeout: 6000, waitUntil: "load" }).catch(() => {}); await warte(page, 900);
  await pruefe("Z2", `${P} danach „Vor“ → wieder die Büro-Seite`, () => (aufBuero(page) ? null : "Vor führt nicht zur Büro-Seite: " + page.url()));
  // Z3/Z4: drei Runden
  await page.goto(basis + "index.html", { waitUntil: "load" }); await warte(page, 1400);
  const groesse = [];
  let falsch = null;
  for (let r = 1; r <= 3; r++) {
    await F.hin(page); await page.waitForURL(/buero\.html/, { timeout: 12000 }).catch(() => {});
    await page.waitForSelector("#nav a", { timeout: 8000 }).catch(() => {}); await warte(page, 500);
    for (const h of ["#schueler", "#kalender"]) { await page.click(`#nav a[href="${h}"]`).catch(() => {}); await warte(page, 400); }
    await page.click("#zurApp").catch(() => {}); await page.waitForURL(/index\.html/, { timeout: 12000 }).catch(() => {}); await warte(page, 1400);
    groesse.push((await eintraege(page)).n);
    // Zurück aus der App: höchstens ein Tipp mit dem Hinweis „Nochmal zurück“ (erste Seite der App), dann der zuletzt gezeigte Büro-Bereich
    if (r === 3) {
      await zurueck(page);
      // ein einziger Tipp (Bedienungs-Prüfer 18.12.: vorher erst „Nochmal zurück zum Beenden“, dann doch zur Büro-Seite)
      if (!aufBuero(page) || !/#kalender/.test(page.url())) falsch = page.url();
    }
  }
  await pruefe("Z3", `${P} „Zur Fahrlehrer-Ansicht“, dann Zurück → mit EINEM Tipp der zuletzt gezeigte Büro-Bereich (Kalender)`, () => (falsch ? "landet auf " + falsch.replace(basis, "") : null));
  await pruefe("Z4", `${P} Verlauf wächst je Runde gleich (keine zusätzliche Sperre): ${groesse.join(" → ")}`, () => {
    const d = groesse.slice(1).map((g, i) => g - groesse[i]);
    return d.every((x) => x === d[0]) && d[0] <= 5 ? null : "Zuwachs je Runde: " + d.join(", ");
  });
  await pruefe("Z5", `${P} keine JS-Fehler`, () => fehler);
  await ctx.close();
}

// Z7 (Richter B1): Büro-Seite kommt per Zurück aus dem Zwischenspeicher des Browsers (pageshow persisted) → Knopf „Zur …-Ansicht“
// steht nicht mehr auf „Wechsle …“ und wirkt wieder. Der echte Zwischenspeicher lässt sich hier nicht einschalten: nachgestellt.
{
  const { ctx, page, fehler } = await neueSeite({ id: "sa-1", rolle: "super_admin", startseite: "eigen" });
  await page.goto(basis + "buero.html", { waitUntil: "load" }); await page.waitForSelector("#zurApp:not([hidden])", { timeout: 10000 }).catch(() => {});
  const r = await page.evaluate(async () => {
    const echt = KS_START.zurApp; let aufrufe = 0;
    KS_START.zurApp = () => { aufrufe++; return true; }; // Wechsel „gelingt“, die Seite bleibt aber stehen (wie eingefroren)
    const b = document.getElementById("zurApp"); b.click();
    const eingefroren = { text: document.getElementById("zurAppText").textContent, busy: b.getAttribute("aria-busy") };
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    const danach = { text: document.getElementById("zurAppText").textContent, busy: b.getAttribute("aria-busy") };
    b.click(); const wirkt = aufrufe === 2;
    KS_START.zurApp = echt;
    return { eingefroren, danach, wirkt };
  }).catch((e) => ({ fehler: String(e) }));
  await pruefe("Z7", "[Super-Admin] Büro-Seite aus dem Zwischenspeicher: Knopf „Zur Fahrlehrer-Ansicht“ wieder frei und wirksam", () => (r.eingefroren && /Wechsle/.test(r.eingefroren.text) && r.danach.busy !== "true" && /Zur /.test(r.danach.text) && r.wirkt ? null : JSON.stringify(r)));
  await pruefe("Z5", "[Z7] keine JS-Fehler", () => fehler);
  await ctx.close();
}

// Z6: Fahrlehrer öffnet buero.html → automatisch zur App (replace, kein Büro-Eintrag davor) → erstes Zurück auf der ersten Seite
// zeigt weiter „Nochmal zurück zum Beenden“ und bleibt in der App (die Abkürzung zur Büro-Seite gilt nur nach einem Wechsel per Knopf)
{
  const { ctx, page, fehler } = await neueSeite({ id: "fl-9", rolle: "fahrlehrer", startseite: null });
  await page.goto(basis + "vorher.html"); await page.goto(basis + "buero.html", { waitUntil: "load" });
  const inApp = await page.waitForURL(/index\.html/, { timeout: 15000 }).then(() => true).catch(() => false);
  await warte(page, 1500);
  await page.evaluate(() => { try { _navStack.length = 0; routeDashboard(); } catch (e) {} });
  await zurueck(page); await warte(page, 300);
  const r = await page.evaluate(() => ({ url: location.pathname, toast: (document.getElementById("toast") || {}).textContent || "" })).catch(() => ({}));
  await pruefe("Z6", "[Fahrlehrer, von buero.html zur App geschickt] erstes Zurück bleibt in der App mit „Nochmal zurück zum Beenden“", () => (!inApp ? "nicht zur App weitergeleitet: " + page.url() : /index\.html/.test(r.url || "") && /Nochmal zurück/.test(r.toast) ? null : JSON.stringify(r)));
  await pruefe("Z5", "[Fahrlehrer] keine JS-Fehler", () => fehler);
  await ctx.close();
}

await browser.close(); server.close();
console.log(`Zurück App↔Büro: ${okZahl} ok, ${fehlerZahl} Fehler`);
process.exit(fehlerZahl ? 1 : 0);
