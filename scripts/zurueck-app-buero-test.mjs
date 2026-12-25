// Kein Weg zwischen Büro und App (v219, 🗣 Serband 25.12.2026: „Getrennt voneinander“).
// Vorher prüfte dieser Test die Zurück-Taste beim Wechsel zwischen beiden Seiten (18.12.2026). Den Wechsel gibt es nicht mehr.
//   T1/T2 Büro je Rolle: in keinem Bereich, Einstellungs-Thema, Kopf, Menü oder Hinweis ein Weg in die App
//   T3    im Code des Büros steht kein Link und kein Sprung zur App
//   T4    Fahrlehrer im Büro: „Kein Zugang“, ein Knopf, kein Sprung
//   T5/T6 App: kein Weg zum Büro; nur das Büro-Konto sieht genau eine Hinweis-Seite mit der Adresse
//   T7    Rechtsseiten: „Zurück“ führt dorthin, woher man kam
//   T8    Zurück-Taste auf beiden Seiten
//   T9    alte und neue Dateien gemischt (Zwischenspeicher bis 10 Minuten nach einem Update): keine Schleife, kein Absturz.
//         Die alten Dateien kommen aus Git (ALT_STAND, Vorgabe: letzter Stand vor der Trennung).
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/zurueck-app-buero-test.mjs      Einzeln: NUR=T7,T9    Gegenprobe: KOMPASS_ROOT=/pfad/alter/stand
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const HIER = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const ROOT = process.env.KOMPASS_ROOT || HIER;
const ALT = process.env.ALT_STAND || "e56021ae3672bdd60057a961ecd31a8a45292241";
const NUR = (process.env.NUR || "").split(",").filter(Boolean);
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
function pruefe(id, text, r) {
  const p = (Array.isArray(r) ? r : [r]).filter(Boolean);
  if (!p.length) { okZahl++; console.log(`ok  ${id} ${text}`); } else { fehlerZahl++; console.log(`FEHLER  ${id} ${text}: ${[...new Set(p)].slice(0, 8).join(" · ")}`); }
}
async function fall(id, fn) { if (NUR.length && !NUR.includes(id)) return; try { await fn(); } catch (e) { pruefe(id, "Ablauf", "Test-Ausnahme: " + String((e && e.stack) || e).split("\n").slice(0, 3).join(" | ")); } }
const warte = (p, ms) => p.waitForTimeout(ms);
const ROLLEN = {
  fahrlehrer: { name: "Fahrlehrer", id: "fl-x", rolle: "fahrlehrer" }, leitung: { name: "Leitung", id: "ad-1", rolle: "fahrschule_admin" },
  faehrt: { name: "Leitung fährt selbst", id: "ad-2", rolle: "fahrschule_admin", faehrt: true }, buero: { name: "Büro", id: "bu-1", rolle: "buero" }, super: { name: "Super-Admin", id: "sa-1", rolle: "super_admin" },
};
// ersatz: { "datei.js": Inhalt } – liefert statt der heutigen eine andere Fassung (T9)
async function neueSeite(R, { startseite, vorbereiten, ersatz = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", locale: "de-DE", timezoneId: "Europe/Berlin" });
  const page = await ctx.newPage(), fehler = [];
  page.on("pageerror", (e) => fehler.push("JS-Fehler: " + String(e).slice(0, 150)));
  page.on("dialog", (d) => d.accept().catch(() => {}));
  await ctx.route("**/*", (r) => (/^(http:\/\/127\.0\.0\.1|data:|blob:)/.test(r.request().url()) ? r.fallback() : r.abort()));
  await ctx.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  for (const [datei, inhalt] of Object.entries(ersatz)) await ctx.route((u) => u.pathname === "/" + datei, (r) => r.fulfill({ contentType: TYPES[extname(datei)], body: inhalt }));
  await ctx.addInitScript(() => { document.addEventListener("DOMContentLoaded", () => { try { if (typeof _eigenesSichern === "function") _eigenesSichern = async () => true; } catch (e) { /* Büro */ } }); });
  const daten = bauDaten(new Date().toISOString().slice(0, 10));
  await ctx.addInitScript(([d, R, ks, v]) => {
    window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: R ? { user: { id: R.id, email: R.id + "@example.org" } } : null };
    if (R) {
      let p = d.tabellen.profiles.find((x) => x.id === R.id);
      if (!p) { p = { id: R.id, name: "Test Muster", email: R.id + "@example.org", fahrschule_id: d.tabellen.fahrschulen[0].id, aktiv: true, agb_akzeptiert_version: "1.0" }; d.tabellen.profiles.push(p); }
      p.rolle = R.rolle; if (R.faehrt) p.faehrt_selbst = true;
      try { if (!localStorage.getItem("serband-data-owner")) localStorage.setItem("serband-data-owner", R.id); if (ks) localStorage.setItem("kompass-startseite", JSON.stringify({ [R.id]: ks })); } catch (e) { /* egal */ }
    }
    if (v) new Function("F", v)(window.__FAKE);
  }, [daten, R, startseite, vorbereiten || ""]);
  return { ctx, page, fehler };
}
const pin = async (page) => { if (await page.waitForSelector("#wer:not([hidden])", { timeout: 2000 }).catch(() => null)) { await page.click('#werListe button:has-text("Paula Muster")'); await page.keyboard.type("7352", { delay: 20 }); await warte(page, 500); } };
// Alles, was von der Seite wegführt: Links (auch „./“), Formulare, Knöpfe mit Sprung, die alten Knöpfe
const wege = (page, ziel) => page.evaluate((ziel) => {
  const re = ziel === "app" ? /\/(index(\.html)?)?$/ : /\/buero(\.html)?$/, f = [], kurz = (e) => (e.textContent || e.id || "").trim().slice(0, 40);
  const fremd = (u) => { try { const x = new URL(u, location.href); return x.origin === location.origin && re.test(x.pathname); } catch (e) { return false; } };
  document.querySelectorAll("a[href]").forEach((a) => { if (fremd(a.getAttribute("href")) && !a.getAttribute("href").startsWith("#")) f.push("Link „" + kurz(a) + "“"); });
  document.querySelectorAll("form[action]").forEach((a) => { if (fremd(a.getAttribute("action"))) f.push("Formular " + a.id); });
  document.querySelectorAll("[onclick]").forEach((a) => { if ((ziel === "app" ? /index\.html/ : /buero\.html/).test(a.getAttribute("onclick"))) f.push("Knopf „" + kurz(a) + "“"); });
  document.querySelectorAll(ziel === "app" ? "#zurApp, [data-ks-start]" : '#h2Buero, #fsBueroLink, #bhOeffnen, [data-ks-start="buero"]').forEach((a) => f.push("alter Knopf „" + kurz(a) + "“"));
  document.querySelectorAll("button, a").forEach((a) => { if ((ziel === "app" ? /^(←\s*)?(Zur|Zum) .*(Ansicht|App\b|Anmeldung)/ : /Zur Büro-Seite|Büro-Seite (am PC )?öffnen/).test(kurz(a))) f.push("Knopf „" + kurz(a) + "“"); });
  return f;
}, ziel);

/* ---------- Büro ---------- */
await fall("T1", async () => {
  for (const R of [ROLLEN.buero, ROLLEN.leitung, ROLLEN.faehrt, ROLLEN.super]) {
    const { ctx, page, fehler } = await neueSeite(R, { startseite: "buero" });
    await page.goto(basis + "buero.html"); await page.waitForSelector("#app:not([hidden])"); if (R === ROLLEN.buero) await pin(page); await warte(page, 800);
    const f = [], schueler = "s1";
    const bereiche = await page.evaluate(() => BEREICHE.map((b) => b.id)), themen = await page.evaluate(async () => { location.hash = "#einstellungen"; await new Promise((r) => setTimeout(r, 500)); return [...document.querySelectorAll(".es-thema")].map((a) => a.getAttribute("href")); });
    for (const h of [...bereiche.map((b) => "#" + b + (b === "akte" ? "?id=" + schueler : "")), ...themen]) {
      await page.evaluate((x) => { location.hash = x; }, h); await warte(page, 180);
      f.push(...(await wege(page, "app")).map((x) => h + ": " + x)); if (!/buero\.html/.test(page.url())) { f.push(h + " verlässt das Büro"); break; }
    }
    pruefe("T1", `[${R.name}] ${bereiche.length} Bereiche und ${themen.length} Einstellungs-Themen: kein Weg in die App`, [...f, themen.length < 10 && "zu wenige Themen, Test ohne Aussage", ...fehler]);
    const recht = await page.$$eval('#esBox a[href*="datenschutz"], #esBox a[href*="impressum"], #esBox a[href*="avv"], #esBox a[href*="unterauftrag"]', (l) => l.length); // letztes Thema beim Super-Admin
    if (R === ROLLEN.super) { await page.evaluate(() => { location.hash = "#einstellungen?thema=rechtliches"; }); await warte(page, 400); const l = await page.$$eval('#esBox a.es-link', (x) => x.map((a) => a.getAttribute("href"))); pruefe("T1", "[Super-Admin] Rechtliches: vier Links, die sich die Herkunft merken", l.length === 4 && l.every((x) => /#von=buero$/.test(x)) ? null : l.join() + " " + recht); }
    await ctx.close();
  }
});
await fall("T2", async () => {
  for (const [was, R, vorbereiten, warteAuf] of [["Anmeldung", null, "", "#login"], ["Zugang gesperrt", ROLLEN.leitung, "F.tabellen.profiles.find((p)=>p.id==='ad-1').aktiv=false", "#hinweis"], ["Fahrschule deaktiviert", ROLLEN.leitung, "F.tabellen.fahrschulen[0].aktiv=false", "#hinweis"], ["Keine Fahrschule", ROLLEN.leitung, "F.tabellen.profiles.find((p)=>p.id==='ad-1').fahrschule_id=null", "#hinweis"], ["Keine Verbindung", ROLLEN.leitung, "F.tabellen.profiles=[]", "#hinweis"], ["Nutzungsbedingungen", ROLLEN.leitung, "F.tabellen.profiles.find((p)=>p.id==='ad-1').agb_akzeptiert_version=null", "#agb"], ["Wer bedient gerade?", ROLLEN.buero, "", "#wer"]]) {
    const { ctx, page, fehler } = await neueSeite(R, { vorbereiten }); await page.goto(basis + "buero.html"); await page.waitForSelector(warteAuf + ":not([hidden])", { timeout: 8000 }); await warte(page, 200);
    pruefe("T2", `[${was}] kein Weg in die App`, [...(await wege(page, "app")), ...fehler]); await ctx.close();
  }
});
await fall("T3", async () => {
  const dateien = ["buero.html", ...(await readdir(ROOT)).filter((n) => /^buero.*\.js$/.test(n))], f = [];
  for (const n of dateien) (await readFile(join(ROOT, n), "utf8")).replace(/<!--[\s\S]*?-->/g, "").replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, "")).split("\n").forEach((z, i) => {
    const code = z.replace(/(^|\s)\/\/.*$/, ""); // der eine erlaubte Treffer entfernt genau diese alten Links
    if (/index\.html|KS_START|startseite\.js/.test(code) && !/querySelectorAll\('#login a\[href\^="index\.html"\]'\)\.forEach\(\(a\) => .*\.remove\(\)\)/.test(code)) f.push(`${n}:${i + 1} ${code.trim().slice(0, 80)}`);
  });
  pruefe("T3", `Code von ${dateien.length} Büro-Dateien: kein Link und kein Sprung zur App`, f);
});
await fall("T4", async () => {
  const { ctx, page, fehler } = await neueSeite(ROLLEN.fahrlehrer, { startseite: "buero" }); let wechsel = 0; page.on("domcontentloaded", () => { wechsel++; });
  await page.goto(basis + "buero.html"); await page.waitForSelector("#hinweis:not([hidden])"); await warte(page, 25000);
  const r = await page.evaluate(() => ({ titel: document.getElementById("hinweisTitel").textContent, k: [...document.querySelectorAll("#hinweis button, #hinweis a")].map((x) => x.textContent.trim()) }));
  pruefe("T4", "Fahrlehrer im Büro: „Kein Zugang“, genau ein Knopf, nach 25 Sekunden noch dieselbe Seite", [r.titel !== "Kein Zugang" && r.titel, r.k.join() !== "Abmelden" && "Knöpfe: " + r.k, wechsel !== 1 && wechsel + " Seitenwechsel", page.url() !== basis + "buero.html" && page.url(), ...(await wege(page, "app")), ...fehler]);
  await page.click("[data-abmelden]"); await page.waitForSelector("#login:not([hidden])", { timeout: 9000 }).catch(() => {}); await ctx.close();
});

/* ---------- App ---------- */
await fall("T5", async () => {
  for (const [R, ks] of [[ROLLEN.leitung, "buero"], [ROLLEN.faehrt, "buero"], [ROLLEN.faehrt, "gesamt"], [ROLLEN.super, "buero"], [ROLLEN.super, "gesamt"], [ROLLEN.fahrlehrer, null]]) {
    const { ctx, page, fehler } = await neueSeite(R, { startseite: ks }); let wechsel = 0; page.on("domcontentloaded", () => { wechsel++; });
    await page.goto(basis + "index.html"); await page.waitForFunction(() => document.getElementById("loginOverlay").classList.contains("hidden"), null, { timeout: 15000 }); await warte(page, 2500);
    const f = [];
    for (const [wo, los] of [["Start", ""], ["Heute", "if(!_fsAgg)routeDashboard()"], ["Fahrschule", "if(_fsAgg)routeFahrschuleDashboard()"], ["Einstellungen", "routeSettings()"], ["Menü", "openDrawer()"]]) {
      const e = await page.evaluate((c) => { try { (0, eval)(c); return null; } catch (x) { return String(x); } }, los); await warte(page, 400);
      f.push(e && wo + ": " + e, ...(await wege(page, "buero")).map((x) => wo + ": " + x));
    }
    pruefe("T5", `[${R.name}, gemerkte Startseite ${ks || "keine"}] startet in der App und zeigt nirgends einen Weg zum Büro`, [...f, wechsel !== 1 && wechsel + " Seitenwechsel", !/index\.html/.test(page.url()) && page.url(), ...fehler]);
    await ctx.close();
  }
});
await fall("T6", async () => {
  const { ctx, page, fehler } = await neueSeite(ROLLEN.buero, { startseite: "buero" }); await page.goto(basis + "index.html"); await page.waitForSelector("#bueroHinweis", { timeout: 12000 }); await warte(page, 3000);
  const r = await page.evaluate(() => ({ n: document.querySelectorAll("#bueroHinweis").length, l: [...document.querySelectorAll("#bueroHinweis a")].map((a) => [a.href, a.textContent.trim()]), k: [...document.querySelectorAll("#bueroHinweis button")].map((b) => b.textContent.trim()) }));
  const f = [r.n !== 1 && r.n + " Hinweise", (r.l.length !== 1 || r.l[0][0] !== basis + "buero.html" || r.l[0][1] !== basis + "buero.html") && "Link: " + JSON.stringify(r.l), r.k.join() !== "Abmelden" && "Knöpfe: " + r.k, !/index\.html/.test(page.url()) && "gesprungen: " + page.url()];
  await page.click("#bhAbmelden"); await page.waitForFunction(() => !window.__FAKE.session || !document.getElementById("bueroHinweis"), null, { timeout: 9000 }).catch(() => f.push("Abmelden wirkt nicht"));
  pruefe("T6", "Büro-Konto in der App: genau eine Hinweis-Seite mit der Adresse, Abmelden wirkt", [...f, ...fehler]); await ctx.close();
});

/* ---------- Rechtsseiten ---------- */
await fall("T7", async () => {
  const SEITEN = ["datenschutz.html", "impressum.html", "avv.html", "unterauftragnehmer.html"], imBuero = (p) => /\/buero\.html/.test(p.url());
  const buero = async () => { const x = await neueSeite(ROLLEN.super); await x.page.goto(basis + "buero.html#einstellungen?thema=rechtliches"); await x.page.waitForSelector('#esBox a[href^="datenschutz"]', { timeout: 9000 }); return x; };
  for (const s of SEITEN) {
    const { ctx, page, fehler } = await buero(), f = [];
    await page.click(`#esBox a[href^="${s}"]`); await page.waitForURL("**/" + s + "*"); await page.click("#zurueckLink"); await warte(page, 1200);
    f.push(!imBuero(page) && "gleicher Tab: " + page.url());
    await page.waitForSelector('#esBox a[href^="datenschutz"]', { timeout: 9000 }).catch(() => f.push("nicht wieder bei „Rechtliches“"));
    const neu = await ctx.newPage(); await neu.goto(basis + s + "#von=buero"); await neu.click("#zurueckLink"); await warte(neu, 1200); f.push(!imBuero(neu) && "neuer Tab: " + neu.url()); await neu.close();
    // zweite Rechtsseite, dann zurück: spätestens der zweite Tipp führt ins Büro
    await page.click(`#esBox a[href^="${s}"]`); await page.waitForURL("**/" + s + "*"); const andere = SEITEN.find((x) => x !== s); await page.click(`.rnav a[href^="${andere}"]`); await page.waitForURL("**/" + andere + "*");
    await page.click("#zurueckLink"); await warte(page, 1000); f.push(/index\.html/.test(page.url()) && "erster Tipp führt in die App"); if (!imBuero(page)) { await page.click("#zurueckLink"); await warte(page, 1200); } f.push(!imBuero(page) && "über zwei Seiten: " + page.url());
    pruefe("T7", `${s} aus dem Büro: „Zurück“ führt ins Büro (gleicher Tab, neuer Tab, über eine zweite Rechtsseite)`, [...f, ...fehler]); await ctx.close();
    const a = await neueSeite(ROLLEN.leitung); await a.page.goto(basis + "index.html"); await warte(a.page, 1000); await a.page.goto(basis + s); await a.page.click("#zurueckLink"); await warte(a.page, 1200);
    pruefe("T7", `${s} ohne Büro davor: „Zurück“ führt wie bisher in die App`, !/index\.html/.test(a.page.url()) && a.page.url()); await a.ctx.close();
  }
});

/* ---------- Zurück-Taste ---------- */
await fall("T8", async () => {
  const zurueck = async (p) => { await p.goBack({ timeout: 6000 }).catch(() => {}); await warte(p, 700); };
  for (const R of [ROLLEN.fahrlehrer, ROLLEN.super]) {
    const { ctx, page, fehler } = await neueSeite(R, { startseite: "eigen" }); await page.goto(basis + "vorher.html"); await page.goto(basis + "index.html"); await warte(page, 2500);
    await page.evaluate(() => { _navStack.length = 0; routeDashboard(); }); await zurueck(page);
    const r = await page.evaluate(() => ({ url: location.pathname, toast: (document.getElementById("toast") || {}).textContent || "" }));
    pruefe("T8", `[App, ${R.name}] erste Seite: „Nochmal zurück zum Beenden“`, [!/index\.html/.test(r.url) && r.url, !/Nochmal zurück/.test(r.toast) && "Hinweis: " + r.toast, ...fehler]); await ctx.close();
  }
  const { ctx, page, fehler } = await neueSeite(ROLLEN.leitung); await page.goto(basis + "vorher.html"); await page.goto(basis + "buero.html"); await page.waitForSelector("#nav a"); await warte(page, 600);
  const spur = []; for (const h of ["#schueler", "#kalender"]) { await page.click(`#nav a[href="${h}"]`); await warte(page, 400); }
  for (let i = 0; i < 2; i++) { await zurueck(page); spur.push(await page.evaluate(() => location.hash)); }
  await page.goForward().catch(() => {}); await warte(page, 500); spur.push(await page.evaluate(() => location.hash)); await zurueck(page); await zurueck(page); spur.push(page.url().replace(basis, ""));
  pruefe("T8", "[Büro] Zurück und Vor gehen durch die besuchten Bereiche, danach zur Seite davor", [spur.join(" ") !== "#schueler  #schueler vorher.html" && spur.join(" "), ...fehler]); await ctx.close();
});

/* ---------- Alte und neue Dateien gemischt ---------- */
await fall("T9", async () => {
  const alt = (datei) => execFileSync("git", ["-C", HIER, "show", `${ALT}:${datei}`], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }); // fehlt der alte Stand, ist das ein Fehler (nie still überspringen)
  const [aBuero, aHtml, aStart, aIndex, aEinst] = ["buero.js", "buero.html", "startseite.js", "index.html", "buero-einstellungen.js"].map(alt);
  const faelle = [
    ["alte buero.js + neue startseite.js", "buero.html", { "buero.js": aBuero, "buero.html": aHtml }], ["neue buero.js + alte startseite.js", "buero.html", { "startseite.js": aStart }],
    ["neue buero.js + alte buero.html", "buero.html", { "buero.html": aHtml, "startseite.js": aStart }], ["alte buero.js + neue buero.html", "buero.html", { "buero.js": aBuero }],
    ["neue buero.js + alte buero-einstellungen.js", "buero.html", { "buero-einstellungen.js": aEinst }], ["alte buero.js + neue buero-einstellungen.js", "buero.html", { "buero.js": aBuero, "buero.html": aHtml, "startseite.js": aStart }],
    ["alte index.html + neue startseite.js", "index.html", { "index.html": aIndex }], ["neue index.html + alte startseite.js", "index.html", { "startseite.js": aStart }],
  ];
  // Je Mischung alle Rollen nebeneinander; „buero“ als gemerkte Startseite ist der Fall, der früher sprang
  for (const [was, seite, ersatz] of faelle) {
    const alles = await Promise.all(Object.values(ROLLEN).map(async (R) => {
      const { ctx, page, fehler } = await neueSeite(R, { startseite: "buero", ersatz }); let wechsel = 0; page.on("domcontentloaded", () => { wechsel++; });
      await page.goto(basis + seite); await warte(page, 5000);
      // Im Büro zusätzlich „Darstellung“ und „Nutzungsbedingungen“ öffnen: dort treffen alte und neue Teile aufeinander
      for (const t of ["darstellung", "nutzung"]) if (/buero\.html/.test(page.url()) && (await page.isVisible("#app").catch(() => false))) { await page.evaluate((x) => { location.hash = "#einstellungen?thema=" + x; }, t).catch(() => {}); await warte(page, 400); }
      await warte(page, 19000);
      const leer = await page.evaluate(() => document.body.innerText.trim().length < 20).catch(() => true);
      await ctx.close();
      return [wechsel > 2 && `[${R.name}] ${wechsel - 1} Seitenwechsel ohne Zutun`, leer && `[${R.name}] leere Seite`, ...fehler.map((x) => `[${R.name}] ${x}`)];
    }));
    pruefe("T9", `${was}: alle Rollen ohne Schleife und Absturz`, alles.flat());
  }
  // Neue buero.js mit alter buero.html: Die alten Links zur App sind weg, „Passwort vergessen?“ ist da
  const { ctx, page, fehler } = await neueSeite(null, { ersatz: { "buero.html": aHtml, "startseite.js": aStart } }); await page.goto(basis + "buero.html"); await page.waitForSelector("#login:not([hidden])");
  pruefe("T9", "neue buero.js + alte buero.html: Anmeldung ohne Link zur App, mit „Passwort vergessen?“", [...(await wege(page, "app")), !(await page.isVisible("#loginVergessen")) && "Knopf fehlt", ...fehler]); await ctx.close();
  const m = await neueSeite(ROLLEN.leitung, { vorbereiten: "F.tabellen.profiles.find((p)=>p.id==='ad-1').agb_akzeptiert_version=null", ersatz: { "buero.html": aHtml, "startseite.js": aStart } }); await m.page.goto(basis + "buero.html");
  pruefe("T9", "neue buero.js + alte buero.html: Nutzungsbedingungen werden nachgeladen", !(await m.page.waitForSelector("#agb:not([hidden]) #agbText h3", { timeout: 9000 }).catch(() => null)) && "Fenster fehlt"); await m.ctx.close();
});

await browser.close(); server.close();
console.log(`Kein Weg zwischen Büro und App: ${okZahl} ok, ${fehlerZahl} Fehler`);
process.exit(fehlerZahl ? 1 : 0);
