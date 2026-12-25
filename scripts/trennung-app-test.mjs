// Trennung von App und Büro, App-Seite (v220, 🗣 Serband 25.12.2026: „Büro mit eigenem Login, keine Wege zwischen Büro und App“).
// Die App läuft mit der ECHTEN Supabase-Bibliothek aus vendor/. Alle Anfragen an die Datenbank beantwortet dieser Test selbst,
// alles andere wird abgebrochen (kein Netz, erfundene Namen „Muster“). Nur so sind Schlüssel, scope und Passwort-Link wirklich geprüft.
//   A1  Büro-Konto in der App: genau eine Hinweis-Seite mit der Adresse des Büros und „Abmelden“, kein Sprung (auch offline, Größe, hell/dunkel)
//   A2  alter gespeicherter Startseiten-Wert „buero“ je Rolle → Vorgabe, keine Schleife, kein Sprung; auch mit alter startseite.js
//   A3  Abmelden in der App lässt das Büro angemeldet; „Von allen Geräten abmelden“ beendet beides, ein anderes Konto im Büro bleibt
//   A4  gesperrter Zugang und deaktivierte Fahrschule beenden überall, die Meldung bleibt stehen
//   A5  „Passwort vergessen“ verrät nicht, ob es die E-Mail gibt
//   A6  Passwort-Link je Rolle: Fenster, danach App bzw. Hinweis-Seite mit „gespeichert“
//   A7  abgelaufener Link: Satz statt stummer Anmeldeseite; eine vorhandene Anmeldung bleibt
//   A8  Nutzungsbedingungen: Antwort der Datenbank wird geprüft; fehlt die Datei, kommt nur hinein, wer schon bestätigt hat
//   A9  jede Rolle: auf keiner Seite, in keinem Menü und keiner Einstellung ein Weg ins Büro
//   A10 Super-Admin ohne eigene Fahrschule kommt aus einer fremden Fahrschule zurück
//   A11 einladung.html: neuer Text, unvollständiger Link bietet beide Anmeldungen an
//   A12 Service Worker: kein Schlüssel aus dem Passwort-Link im Zwischenspeicher, unter der Büro-Adresse nie die App
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/trennung-app-test.mjs        (nur einzelne Teile: NUR=A3,A7)
// Gegenprobe: TRENNUNG_ROOT=/pfad/zur/anderen/Fassung …
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = process.env.TRENNUNG_ROOT || join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    if (pfad === "/leer.html") { res.writeHead(200, { "Content-Type": "text/html" }); res.end("<!doctype html><title>leer</title>"); return; }
    const d = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(d);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const NUR = (process.env.NUR || "").split(",").filter(Boolean);
const dran = (id) => !NUR.length || NUR.includes(id);

let fehlerZahl = 0, okZahl = 0;
async function pruefe(id, text, fn) {
  let r;
  try { r = await fn(); } catch (e) { r = "Test-Ausnahme: " + String(e.message || e).split("\n")[0]; }
  if (r === undefined || r === null || r === true || (Array.isArray(r) && !r.length)) { okZahl++; console.log(`ok  ${id} ${text}`); return; }
  fehlerZahl++; console.log(`FEHLER  ${id} ${text}: ${Array.isArray(r) ? r.join(" · ") : r}`);
}
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

const APP_KEY = "sb-oectrvkjunntzsggyhxv-auth-token", BUERO_KEY = "kompass-buero-anmeldung", FS = "11111111-1111-4111-8111-111111111111";
const ROLLEN = {
  fahrlehrer: { n: "Fahrlehrer", prof: { rolle: "fahrlehrer" }, start: "eigen" },
  leitung: { n: "Leitung", prof: { rolle: "fahrschule_admin" }, start: "gesamt" },
  leitungFaehrt: { n: "Leitung fährt selbst", prof: { rolle: "fahrschule_admin", faehrt_selbst: true }, start: "eigen" },
  buero: { n: "Büro", prof: { rolle: "buero" }, start: "hinweis" },
  sa: { n: "Super-Admin", prof: { rolle: "super_admin" }, start: "eigen" },
  saOhne: { n: "Super-Admin ohne Fahrschule", prof: { rolle: "super_admin", fahrschule_id: null }, start: "eigen" },
};
const UID = { fahrlehrer: "a0000000-0000-4000-8000-000000000001", leitung: "a0000000-0000-4000-8000-000000000002", leitungFaehrt: "a0000000-0000-4000-8000-000000000003", buero: "a0000000-0000-4000-8000-000000000004", sa: "a0000000-0000-4000-8000-000000000005", saOhne: "a0000000-0000-4000-8000-000000000006" };
const ANDERES = "a0000000-0000-4000-8000-000000000099";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const nutzer = (uid) => ({ id: uid, aud: "authenticated", role: "authenticated", email: "test@example.org", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });
const zugang = (uid) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: uid, exp: Math.floor(Date.now() / 1000) + 3600, role: "authenticated", session_id: "s-" + uid })}.c2lnbmF0dXI`;
const sitzung = (uid, r = "rt-" + uid) => ({ access_token: zugang(uid), refresh_token: r, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: nutzer(uid) });

/* Öffnet die App. rolle: Schlüssel aus ROLLEN. o.angemeldet (Vorgabe true): gespeicherte App-Sitzung. o.buero: Konto-ID der Büro-Sitzung.
   o.prof: Zusatz fürs Profil. o.antwort(anfrage): eigene Antwort { status, body } oder "abbruch"; undefined = Vorgabe. o.ls: weitere Merker. */
async function app(rolle, o = {}) {
  const uid = UID[rolle], R = ROLLEN[rolle];
  const ctx = await browser.newContext({ viewport: o.fenster || { width: 412, height: 860 }, serviceWorkers: "block", locale: "de-DE", timezoneId: "Europe/Berlin", colorScheme: "light" });
  const page = await ctx.newPage();
  const h = { ctx, page, uid, js: [], anfragen: [], wechsel: [], dialoge: [], ja: true };
  h.profil = Object.assign({ id: uid, name: "Test Muster", email: "test@example.org", fahrschule_id: FS, aktiv: true, agb_akzeptiert_version: "1.0", agb_akzeptiert_am: "2026-11-01T08:00:00Z", faehrt_selbst: false, created_at: "2026-01-01T00:00:00Z" }, R.prof, o.prof || {});
  h.fahrschule = Object.assign({ id: FS, name: "Fahrschule Muster", slug: "muster", aktiv: true, konfiguration: {} }, o.fahrschule || {});
  page.on("pageerror", (e) => h.js.push(String(e).slice(0, 200)));
  page.on("dialog", (d) => { h.dialoge.push(d.message()); (h.ja ? d.accept() : d.dismiss()).catch(() => {}); });
  // nur echte Seitenaufrufe zählen (die Zurück-Sperre der App legt per pushState eigene Verlaufseinträge an)
  page.on("request", (q) => { if (q.isNavigationRequest() && q.frame() === page.mainFrame()) h.wechsel.push(q.url().replace(basis, "").split("#")[0]); });
  const KOPF = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*, x-supabase-api-version, content-range", "x-supabase-api-version": "2024-01-01" };
  await page.route("**/*", async (route) => {
    const q = route.request(), u = new URL(q.url());
    if (u.origin + "/" === basis || /^(data|blob):/.test(q.url())) {
      if (o.datei) { const d = o.datei(u.pathname); if (d === null) return route.abort(); if (d !== undefined) return route.fulfill({ contentType: "text/javascript", body: d }); }
      return route.continue();
    }
    if (!/supabase\.co$/.test(u.hostname)) return route.abort();
    if (q.method() === "OPTIONS") return route.fulfill({ status: 200, headers: KOPF, body: "" });
    let body = null; try { body = q.postDataJSON(); } catch { body = q.postData(); }
    const a = { m: q.method(), pfad: u.pathname, such: u.searchParams, body, einzeln: /vnd\.pgrst\.object/.test(q.headers()["accept"] || "") };
    h.anfragen.push(a);
    const eigen = o.antwort && await o.antwort(a, h);
    if (eigen === "abbruch") return route.abort("internetdisconnected");
    const antworte = (status, b) => route.fulfill({ status, headers: Object.assign({ "content-type": "application/json", "content-range": "0-0/0" }, KOPF), body: b === null ? "" : JSON.stringify(b) });
    if (eigen) return antworte(eigen.status || 200, eigen.body === undefined ? null : eigen.body);
    const teil = u.pathname.replace("/auth/v1", "");
    if (u.pathname.startsWith("/auth/v1")) {
      if (teil === "/user") return antworte(200, nutzer(uid));
      if (teil === "/token") return antworte(200, sitzung(uid, "rt-neu"));
      if (teil === "/logout") return antworte(204, null);
      if (teil === "/recover") return antworte(200, {});
      return antworte(200, {});
    }
    const tab = u.pathname.split("/").pop();
    if (tab === "profiles") {
      if (a.m === "PATCH") { Object.assign(h.profil, body); return antworte(200, [h.profil]); }
      return antworte(200, a.einzeln ? h.profil : [h.profil]);
    }
    if (tab === "fahrschulen") return antworte(200, a.einzeln ? h.fahrschule : [h.fahrschule]);
    if (u.pathname.includes("/rpc/")) return antworte(200, null);
    if (a.einzeln) return a.m === "GET" ? antworte(406, { code: "PGRST116", message: "0 rows" }) : antworte(200, {});
    return antworte(a.m === "POST" || a.m === "PATCH" ? 201 : 200, []);
  });
  await page.goto(basis + "leer.html");
  const ls = Object.assign({}, o.angemeldet === false ? {} : { [APP_KEY]: JSON.stringify(sitzung(uid)), "serband-data-owner": uid }, o.buero ? { [BUERO_KEY]: JSON.stringify(sitzung(o.buero, "rt-buero")) } : {}, o.ls || {});
  await page.evaluate(([l, s]) => { for (const k in l) localStorage.setItem(k, l[k]); for (const k in s) sessionStorage.setItem(k, s[k]); }, [ls, o.ss || {}]);
  h.wechsel.length = 0;
  await page.goto(basis + (o.adresse || "index.html"), { waitUntil: "load" });
  h.lade = (k) => page.evaluate((x) => localStorage.getItem(x), k);
  h.da = (sel, ms = 8000) => page.waitForSelector(sel, { state: "visible", timeout: ms }).then(() => true).catch(() => false);
  h.anmeldungZeigt = () => page.waitForFunction(() => { const e = document.getElementById("loginOverlay"); return e && getComputedStyle(e).display !== "none" && !e.classList.contains("hidden"); }, null, { timeout: 9000 }).then(() => true).catch(() => false);
  h.meldung = () => page.evaluate(() => { const e = document.getElementById("loErr"); return e && e.classList.contains("show") ? e.textContent : ""; });
  h.drin = () => page.waitForFunction(() => typeof _authProfile !== "undefined" && _authProfile && document.getElementById("loginOverlay").classList.contains("hidden") && !document.getElementById("agbGate"), null, { timeout: 12000 }).then(() => true).catch(() => false);
  h.ansicht = () => page.evaluate(() => { const b = document.getElementById("bueroHinweis"); return b ? "hinweis" : document.getElementById("agbGate") ? "agb" : !document.getElementById("loginOverlay").classList.contains("hidden") ? "anmeldung" : _fsAgg ? "gesamt" : "eigen"; });
  h.logout = () => h.anfragen.filter((a) => a.pfad.endsWith("/logout")).map((a) => a.such.get("scope"));
  h.zu = () => ctx.close();
  return h;
}
const sagtAn = (h, muster) => h.page.waitForFunction((m) => new RegExp(m).test((document.getElementById("loErr") || {}).textContent || "") && document.getElementById("loErr").classList.contains("show"), muster, { timeout: 9000 }).then(() => null).catch(async () => "Meldung: „" + (await h.meldung().catch(() => "?")) + "“, Ansicht " + (await h.ansicht().catch(() => "?")));
const ADRESSE = basis + "buero.html";

// ───────── A1 Büro in der App ─────────
if (dran("A1")) {
  for (const [w, hoch] of [[360, 740], [412, 915], [740, 360], [1280, 800]]) for (const hell of [true, false]) {
    const h = await app("buero", { fenster: { width: w, height: hoch }, prof: w === 360 ? { agb_akzeptiert_version: null } : {} });
    await h.da("#bueroHinweis"); await h.page.evaluate((l) => document.body.classList.toggle("light", l), hell); await warte(200);
    await pruefe("A1", `[Büro ${w}×${hoch} ${hell ? "hell" : "dunkel"}] genau eine Hinweis-Seite, Adresse und „Abmelden“ groß genug, lesbar${w === 360 ? ", keine Nutzungsbedingungen davor" : ""}`, () => h.page.evaluate((adr) => {
      const f = [], alle = document.querySelectorAll("#bueroHinweis"), el = alle[0];
      if (alle.length !== 1) return alle.length + " Hinweis-Seiten";
      if (document.getElementById("agbGate")) f.push("Nutzungsbedingungen in der App");
      const t = el.innerText.replace(/\s+/g, " ");
      for (const s of ["Kompass Büro", "Dein Zugang ist für das Büro. Das Büro hat eine eigene Seite mit eigener Anmeldung:", "E-Mail und Passwort sind dieselben. Noch kein Passwort? Dann tippe dort auf „Passwort vergessen?“. Am besten am PC öffnen.", adr]) if (!t.includes(s)) f.push("fehlt: " + s);
      if (/gespeichert/.test(t)) f.push("Passwort-Zeile ohne Anlass");
      const wege = [...el.querySelectorAll("a,button")]; if (wege.length !== 2) f.push(wege.length + " Knöpfe statt 2");
      const a = document.getElementById("bhAdresse"); if (!a || a.href !== adr) f.push("Adresse: " + (a && a.href));
      for (const k of wege) { const r = k.getBoundingClientRect(); if (r.height < 47.5) f.push(k.id + " nur " + Math.round(r.height) + " px"); if (r.left < 0 || r.right > innerWidth + .5) f.push(k.id + " ragt hinaus"); if (/[→›»]/.test(k.textContent)) f.push("Pfeil auf " + k.id); }
      if (el.scrollWidth > el.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1) f.push("seitlich verschiebbar");
      const kopf = document.getElementById("bhTitel"); el.scrollTop = 0; if (kopf.getBoundingClientRect().top < 0) f.push("Titel oben abgeschnitten");
      const farbe = (x) => (x.match(/[\d.]+/g) || []).slice(0, 3).map(Number), hellW = (c) => { const v = c.map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
      const grund = hellW(farbe(getComputedStyle(el).backgroundColor));
      for (const p of el.querySelectorAll("p,h2,a")) { if (p.hidden) continue; const c = hellW(farbe(getComputedStyle(p).color)), k = (Math.max(c, grund) + .05) / (Math.min(c, grund) + .05); if (k < 4.5) f.push("Kontrast " + k.toFixed(1) + " bei „" + p.textContent.slice(0, 20) + "“"); }
      return f;
    }, ADRESSE));
    await h.zu();
  }
  const h = await app("buero", { buero: UID.buero });
  await h.da("#bueroHinweis"); await warte(4000);
  await pruefe("A1", "[Büro] nach dem Start kein Sprung, keine Schleife, keine Schülerdaten geladen", () => [...(h.wechsel.join() === "index.html" ? [] : ["Seitenwechsel: " + h.wechsel.join()]), ...h.anfragen.filter((a) => /\/(schueler|kalender_termine|kalender_pruefungen|profiles)$/.test(a.pfad) && !(a.pfad.endsWith("profiles") && a.einzeln)).map((a) => a.pfad), ...h.js]);
  await pruefe("A1", "[Büro] auch über Funktionsaufrufe keine Gesamtansicht", async () => ((await h.page.evaluate(async () => (await _fsEnterAggMode("x")) || !!_fsAgg)) ? "offen" : null));
  h.ja = false; await h.page.click("#bhAbmelden"); await warte(400);
  await pruefe("A1", "[Büro] „Abmelden“ fragt nach, „Nein“ lässt alles stehen", async () => (h.dialoge.join() === "Wirklich abmelden?" && (await h.lade(APP_KEY)) && !h.logout().length ? null : h.dialoge.join() + " " + h.logout().join()));
  h.ja = true; await h.page.click("#bhAbmelden"); await h.page.waitForFunction((k) => !localStorage.getItem(k), APP_KEY, { timeout: 9000 }).catch(() => {}); 
  await pruefe("A1", "[Büro] „Abmelden“ führt zur Anmeldung der App, das Büro bleibt angemeldet", async () => { const an = await h.anmeldungZeigt(); return [...(an ? [] : ["Anmeldung fehlt"]), ...((await h.lade(APP_KEY)) ? ["App-Sitzung noch da"] : []), ...((await h.lade(BUERO_KEY)) ? [] : ["Büro-Sitzung weg"]), ...(h.logout().join() === "local" ? [] : ["scope " + h.logout().join()]), ...h.js]; });
  await h.zu();
  // Ohne Netz (Rolle aus dem Zwischenspeicher bekannt)
  const o = await app("buero", { ls: { "kompass-profil-cache": JSON.stringify({ id: UID.buero, rolle: "buero", aktiv: true, agb_akzeptiert_version: null }) }, antwort: () => "abbruch" });
  await pruefe("A1", "[Büro] Datenbank nicht erreichbar: Hinweis statt Fahrlehrer-Ansicht oder Nutzungsbedingungen", async () => ((await o.da("#bueroHinweis", 15000)) && (await o.ansicht()) === "hinweis" ? o.js : "Ansicht " + (await o.ansicht())));
  await o.zu();
}

// Funkloch beim Start: Die App startet mit dem gemerkten Profil und lädt es nach 20 s nach. Stimmt danach nur die Zustimmung zu den
// Nutzungsbedingungen nicht (Büro bestätigt sie im Büro) oder fehlt die Textdatei, darf die App nicht alle 20 s neu laden.
if (dran("A1") || dran("A8")) {
  const starte = async (r, o) => { let n = 0; const ab = Date.now(), h = await app(r, Object.assign({ antwort: (a) => { if (!a.pfad.endsWith("/profiles") || a.m !== "GET" || !a.einzeln) return undefined; if (Date.now() - ab < 14000) return "abbruch"; n++; return undefined; }, ls: { "kompass-profil-cache": JSON.stringify(Object.assign({ id: UID[r], aktiv: true, faehrt_selbst: false, fahrschule_id: FS, agb_akzeptiert_version: "1.0" }, ROLLEN[r].prof, o.cache || {})) } }, o)); h.n = () => n; return h; };
  const [b, d, neu] = await Promise.all([starte("buero", { cache: { agb_akzeptiert_version: null }, prof: { agb_akzeptiert_version: null } }), starte("fahrlehrer", { datei: (p) => (p === "/nutzungsbedingungen.js" ? null : undefined) }), starte("fahrlehrer", { prof: { agb_akzeptiert_version: "0.9" } })]);
  await warte(40000); // die Bibliothek versucht es selbst mehrmals, erst danach gilt das gemerkte Profil, und 20 s später wird nachgeladen
  await pruefe("A1", "[Büro ohne Zustimmung] nach einem Funkloch beim Start: Profil nachgeladen, kein Neuladen der App", async () => (b.n() >= 1 && b.wechsel.length === 1 && (await b.ansicht()) === "hinweis" ? b.js : `Profil-Abrufe ${b.n()}, Seitenaufrufe ${b.wechsel.length}, ${await b.ansicht()}`));
  await pruefe("A8", "Datei fehlt, nach einem Funkloch beim Start: kein Neuladen der App", async () => (d.n() >= 1 && d.wechsel.length === 1 && (await d.ansicht()) === "eigen" ? d.js : `Profil-Abrufe ${d.n()}, Seitenaufrufe ${d.wechsel.length}, ${await d.ansicht()}`));
  await pruefe("A8", "Fahrlehrer mit veralteter Zustimmung, nach einem Funkloch beim Start: App lädt neu und fragt nach der Zustimmung", async () => (neu.wechsel.length === 2 && (await neu.da("#agbGate")) ? null : `Seitenaufrufe ${neu.wechsel.length}, ${await neu.ansicht()}`));
  await b.zu(); await d.zu(); await neu.zu();
}

// ───────── A2 alter Startseiten-Wert „buero“ ─────────
// Nachbau der Schnittstelle vor v220 (alte startseite.js aus dem Zwischenspeicher); jeder Sprung wird gezählt
const ALTE_STARTSEITE = `window.__alt=[];(function(g){var e=function(p){return !p?[]:p.rolle==="buero"?["buero"]:p.rolle==="super_admin"?["eigen","gesamt","buero"]:p.rolle==="fahrschule_admin"?(p.faehrt_selbst?["eigen","gesamt","buero"]:["gesamt","buero"]):["eigen"];};
var l=function(p){var w=(JSON.parse(localStorage.getItem("kompass-startseite")||"{}"))[p.id];return e(p).indexOf(w)>=0?w:e(p)[0];};var s=function(n){return function(){g.__alt.push(n);location.href="buero.html";return true;};};
g.KS_START={erlaubt:e,hatWahl:function(p){return e(p).length>1;},lesen:l,ziel:l,setzen:function(p,w){localStorage.setItem("kompass-startseite",JSON.stringify({[p.id]:w}));return true;},weiter:s("weiter"),gehe:s("gehe"),zurApp:s("zurApp"),weiterMoeglich:function(){return true;},appZiel:function(){return "eigen";},hinweisNehmen:function(){return null;},
einbauen:function(k,p,o){k.innerHTML=e(p).map(function(w){return '<button data-ks-start="'+w+'">'+w+'</button>';}).join("");k.querySelectorAll("button").forEach(function(b){b.onclick=async function(){g.__antwort=await o.wechseln(b.dataset.ksStart);};});return true;}};})(window);`;
if (dran("A2")) {
  for (const alt of [false, true]) for (const r of Object.keys(ROLLEN)) {
    const h = await app(r, { ls: { "kompass-startseite": JSON.stringify({ [UID[r]]: "buero" }) }, ss: { "kompass-weiterleitung": JSON.stringify({ nach: "buero", t: Date.now() - 60000 }) }, datei: (p) => (alt && p === "/startseite.js" ? ALTE_STARTSEITE : undefined) });
    await (ROLLEN[r].start === "hinweis" ? h.da("#bueroHinweis") : h.drin()); await warte(2500);
    await pruefe("A2", `[${ROLLEN[r].n}${alt ? ", alte startseite.js" : ""}] gespeichert „buero“ → ${ROLLEN[r].start}, kein Seitenwechsel`, async () => {
      const f = [...h.js], a = await h.ansicht();
      if (a !== ROLLEN[r].start) f.push("Ansicht " + a);
      if (h.wechsel.join() !== "index.html") f.push("Seitenwechsel: " + h.wechsel.join());
      if (alt && (await h.page.evaluate(() => window.__alt.join()))) f.push("alte Funktion gerufen");
      const z = await h.page.evaluate(() => _startZiel()); if (z === "buero") f.push("Startziel ist noch „buero“");
      return f;
    });
    if (alt && r === "leitungFaehrt") {
      await h.page.evaluate(() => routeSettings()); await h.page.click('#ksStartKasten [data-ks-start="buero"]', { timeout: 4000 }).catch(() => {}); await warte(800);
      await pruefe("A2", "[Leitung fährt selbst, alte startseite.js] „Büro-Seite“ antippen tut nichts (Antwort false, kein Wechsel)", async () => { const r = await h.page.evaluate(() => ({ a: window.__antwort, alt: window.__alt.join() })); return r.a === false && !r.alt && h.wechsel.join() === "index.html" ? null : JSON.stringify(r) + h.wechsel.join(); });
    }
    await h.zu();
  }
}

// ───────── A3 Abmelden: nur App oder überall ─────────
if (dran("A3")) {
  for (const r of ["leitungFaehrt", "sa", "leitung"]) {
    const h = await app(r, { buero: UID[r] }); await h.drin(); await warte(1200);
    const vorher = await h.lade(BUERO_KEY);
    await h.page.evaluate(() => { doLogout(); }); await h.page.waitForFunction((k) => !localStorage.getItem(k), APP_KEY, { timeout: 15000 }).catch(() => {}); await h.anmeldungZeigt();
    await pruefe("A3", `[${ROLLEN[r].n}] Abmelden in der App: scope local, App-Sitzung weg, Büro-Sitzung unverändert`, async () => [...(h.logout().join() === "local" ? [] : ["scope: " + h.logout().join()]), ...((await h.lade(APP_KEY)) ? ["App-Sitzung noch da"] : []), ...((await h.lade(BUERO_KEY)) === vorher && vorher ? [] : ["Büro-Sitzung verändert"]), ...((await h.anmeldungZeigt()) ? [] : ["Anmeldung fehlt"]), ...h.js]);
    await h.zu();
  }
  for (const [wer, uid, bleibt] of [["dasselbe Konto im Büro", UID.leitungFaehrt, false], ["ein anderes Konto im Büro", ANDERES, true]]) {
    const h = await app("leitungFaehrt", { buero: uid, ls: uid === ANDERES ? {} : { [BUERO_KEY + "-user"]: "{}", [BUERO_KEY + "-code-verifier"]: "x" } }); await h.drin(); await warte(1200);
    await h.page.evaluate(() => { routeSettings(); const b = document.getElementById("allDevicesLogoutBtn"); b.click(); }); await h.page.waitForFunction((k) => !localStorage.getItem(k), APP_KEY, { timeout: 15000 }).catch(() => {}); await h.anmeldungZeigt();
    await pruefe("A3", `„Von allen Geräten abmelden“, ${wer}: scope global, Büro-Sitzung ${bleibt ? "bleibt" : "weg"}`, async () => {
      const b = await h.page.evaluate((k) => Object.keys(localStorage).filter((x) => x.startsWith(k)), BUERO_KEY);
      return [...(h.logout().join() === "global" ? [] : ["scope: " + h.logout().join()]), ...((await h.lade(APP_KEY)) ? ["App-Sitzung noch da"] : []), ...((b.length > 0) === bleibt ? [] : ["im Büro: " + b.join()]), ...h.js]; });
    await h.zu();
  }
  { // Server lehnt „überall“ ab: nichts darf halb abgemeldet sein
    const h = await app("leitungFaehrt", { buero: UID.leitungFaehrt, antwort: (a) => (a.pfad.endsWith("/logout") ? { status: 500, body: { message: "kaputt" } } : undefined) }); await h.drin(); await warte(1000);
    await h.page.evaluate(() => { routeSettings(); document.getElementById("allDevicesLogoutBtn").click(); }); await warte(3000);
    await pruefe("A3", "„Von allen Geräten abmelden“ scheitert: beide Sitzungen bleiben", async () => [...((await h.lade(APP_KEY)) ? [] : ["App weg"]), ...((await h.lade(BUERO_KEY)) ? [] : ["Büro weg"])]);
    await h.zu();
  }
}

// ───────── A4 gesperrt ─────────
if (dran("A4")) {
  for (const [fall, r, o, text] of [["Zugang gesperrt", "leitung", { prof: { aktiv: false } }, "Dein Zugang ist aktuell gesperrt"], ["Zugang gesperrt", "buero", { prof: { aktiv: false } }, "Dein Zugang ist aktuell gesperrt"], ["Fahrschule deaktiviert", "buero", { fahrschule: { aktiv: false } }, "aktuell deaktiviert"], ["Fahrschule deaktiviert", "fahrlehrer", { fahrschule: { aktiv: false }, fremd: true }, "aktuell deaktiviert"]]) {
    const h = await app(r, Object.assign({ buero: o.fremd ? ANDERES : UID[r] }, o));
    const sagt = await sagtAn(h, text); await warte(5000);
    await pruefe("A4", `[${ROLLEN[r].n}] ${fall}: überall abgemeldet (scope global), Meldung bleibt, Büro-Sitzung ${o.fremd ? "eines anderen Kontos bleibt" : "weg"}`, async () => [...(sagt ? [sagt] : []), ...((await h.meldung()).includes(text) ? [] : ["Meldung verschwunden"]), ...(h.logout().join() === "global" ? [] : ["scope: " + h.logout().join()]), ...(!!(await h.lade(BUERO_KEY)) === !!o.fremd ? [] : ["Büro-Sitzung falsch"]), ...((await h.lade(APP_KEY)) ? ["App-Sitzung noch da"] : []), ...((await h.ansicht()) === "anmeldung" ? [] : ["Ansicht " + (await h.ansicht())]), ...h.js]);
    await h.zu();
  }
}

// ───────── A5 Passwort vergessen ─────────
if (dran("A5")) {
  const GLEICH = "Wenn es zu dieser E-Mail einen Zugang gibt, bekommst du gleich eine Mail. Schau auch im Spam-Ordner nach. Kommt nach ein paar Minuten nichts an, versuche es noch einmal.";
  let art = null;
  const h = await app("fahrlehrer", { angemeldet: false, antwort: (a) => (a.pfad.endsWith("/recover") ? art : undefined) });
  await h.anmeldungZeigt();
  const probe = async (mail, a) => { art = a; await h.page.fill("#loEmail", mail); await h.page.evaluate(() => { const e = document.getElementById("loErr"); e.textContent = ""; e.classList.remove("show", "ok"); }); await h.page.click("#loForgotBtn");
    await h.page.waitForFunction(() => document.getElementById("loErr").textContent && !document.getElementById("loForgotBtn").disabled, null, { timeout: 40000 }).catch(() => {}); return h.page.evaluate(() => ({ t: document.getElementById("loErr").textContent, ok: document.getElementById("loErr").classList.contains("ok") })); };
  await pruefe("A5", "ohne E-Mail: Hinweis, keine Anfrage", async () => { const r = await probe("", null); return /E-Mail-Adresse oben eintragen/.test(r.t) && !h.anfragen.some((a) => a.pfad.endsWith("/recover")) ? null : r.t; });
  for (const [fall, a] of [["gesendet", { status: 200, body: {} }], ["zu viele Anfragen (429)", { status: 429, body: { code: "over_email_send_rate_limit", message: "For security purposes, you can only request this after 52 seconds." } }], ["Versand gescheitert (500)", { status: 500, body: { code: "unexpected_failure", message: "Error sending recovery email" } }], ["Dienst überlastet (503, Text mit „network“)", { status: 503, body: { message: "upstream network error" } }], ["anderer Fehler (400)", { status: 400, body: { code: "irgendwas", message: "User not allowed" } }]])
    await pruefe("A5", `${fall}: immer derselbe Satz, grün`, async () => { const r = await probe("test@example.org", a); return r.t === GLEICH && r.ok ? null : JSON.stringify(r); });
  await pruefe("A5", "ungültige E-Mail und kein Netz haben eigene Sätze", async () => {
    const u1 = await probe("test@example.org", { status: 400, body: { code: "validation_failed", message: "Unable to validate email address: invalid format" } }), n = await probe("test@example.org", "abbruch");
    return [...(u1.t === "Die E-Mail-Adresse stimmt so nicht. Bitte prüfen." && !u1.ok ? [] : ["ungültig: " + u1.t]), ...(/^Keine Internetverbindung\./.test(n.t) && !n.ok ? [] : ["Netz: " + n.t])]; });
  await pruefe("A5", "Rücksprung-Adresse ist die App", () => { const z = h.anfragen.filter((a) => a.pfad.endsWith("/recover")).map((a) => a.such.get("redirect_to")); return z.length && z.every((x) => x === basis + "index.html") ? h.js : z.join(); });
  await h.zu();
}

// ───────── A6 Passwort-Link je Rolle ─────────
const link = (uid, art = "recovery") => `index.html#access_token=${zugang(uid)}&expires_at=${Math.floor(Date.now() / 1000) + 3600}&expires_in=3600&refresh_token=rt-link&token_type=bearer&type=${art}`;
if (dran("A6")) {
  for (const r of Object.keys(ROLLEN)) {
    const h = await app(r, { angemeldet: false, adresse: link(UID[r]), ls: { "kompass-startseite": JSON.stringify({ [UID[r]]: "buero" }) }, prof: r === "buero" ? { agb_akzeptiert_version: null } : {} });
    const da = await h.da("#npwNeu", 12000); await warte(1500);
    await pruefe("A6", `[${ROLLEN[r].n}] Passwort-Link: Fenster liegt frei obenauf`, () => (!da ? h.ansicht().then((a) => "kein Fenster, Ansicht " + a) : h.page.evaluate(() => { const b = document.getElementById("npwSave"); b.scrollIntoView({ block: "center" }); const q = b.getBoundingClientRect(), e = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return e && b.contains(e) ? null : "„Speichern“ verdeckt"; })));
    if (da) {
      await h.page.fill("#npwNeu", "Muster-1"); await h.page.fill("#npwWdh", "Muster-2"); await h.page.click("#npwSave"); await warte(200);
      const ungleich = !h.anfragen.some((a) => a.m === "PUT");
      await h.page.fill("#npwWdh", "Muster-1"); await h.page.click("#npwSave"); await warte(400); const toast = await h.page.evaluate(() => document.getElementById("toast").textContent); await warte(2500);
      await pruefe("A6", `[${ROLLEN[r].n}] neues Passwort gespeichert → ${ROLLEN[r].start === "hinweis" ? "Hinweis-Seite mit „gespeichert“ und Adresse" : "App (" + ROLLEN[r].start + ")"}, kein Sprung`, async () => {
        const f = [...h.js], put = h.anfragen.filter((a) => a.m === "PUT" && a.pfad.endsWith("/user")), a = await h.ansicht();
        if (!ungleich) f.push("ungleiche Passwörter gesendet"); if (put.length !== 1 || put[0].body.password !== "Muster-1") f.push("gesendet: " + put.length);
        if (a !== ROLLEN[r].start) f.push("Ansicht " + a);
        if (h.wechsel.some((x) => /buero/.test(x))) f.push("Seitenwechsel " + h.wechsel.join());
        const t = await h.page.evaluate(() => { const p = document.getElementById("bhPasswort"); return p && !p.hidden ? p.textContent : ""; });
        if (r === "buero" ? t !== "Dein neues Passwort ist gespeichert." || /angemeldet/.test(toast) : !/Passwort geändert/.test(toast)) f.push(`Text „${t}“, Hinweis „${toast}“`);
        if (await h.page.evaluate(() => /access_token/.test(location.href))) f.push("Schlüssel in der Adresse");
        return f;
      });
    }
    await h.zu();
  }
  // Passwort gespeichert, bevor das Profil geladen ist: die Zeile kommt mit dem Hinweis nach
  let frei; const bremse = new Promise((ok) => { frei = ok; });
  const h = await app("buero", { angemeldet: false, adresse: link(UID.buero), ls: { "serband-data-owner": UID.buero }, antwort: async (a) => { if (a.pfad.endsWith("/profiles")) await bremse; return undefined; } });
  if (await h.da("#npwNeu", 12000)) { await h.page.fill("#npwNeu", "Muster-1"); await h.page.fill("#npwWdh", "Muster-1"); await h.page.click("#npwSave"); await warte(700); } frei();
  await pruefe("A6", "[Büro] sehr schnell gespeichert (Profil noch nicht da): Hinweis-Seite sagt trotzdem „gespeichert“", async () => ((await h.da("#bhPasswort", 9000)) && /gespeichert/.test(await h.page.textContent("#bhPasswort")) ? h.js : "Zeile fehlt, Ansicht " + (await h.ansicht())));
  await h.zu();
}

// ───────── A7 abgelaufener Link ─────────
const TOT = "index.html#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&sb=";
if (dran("A7")) {
  for (const [n, adr] of [["error=", TOT], ["error_code= hinten", "index.html#sb=&error_code=otp_expired"]]) {
    const h = await app("buero", { angemeldet: false, adresse: adr });
    await pruefe("A7", `ohne Anmeldung (${n}): Anmeldeseite sagt, dass der Link abgelaufen ist, Adresse aufgeräumt`, async () => { const s = await sagtAn(h, "^Der Link ist abgelaufen oder wurde schon benutzt\\. Trage deine E-Mail ein und tippe auf „Passwort vergessen\\?“, dann bekommst du einen neuen\\.$"); return [...(s ? [s] : []), ...((await h.ansicht()) === "anmeldung" ? [] : ["keine Anmeldeseite"]), ...(/#./.test(h.page.url()) ? ["Adresse " + h.page.url()] : []), ...h.js]; });
    await h.zu();
  }
  const h = await app("leitungFaehrt", { adresse: TOT });
  await pruefe("A7", "mit vorhandener Anmeldung: App startet normal, nach dem Abmelden kommt der Satz nicht noch einmal", async () => {
    const f = []; if (!(await h.drin())) f.push("nicht hinein: " + (await h.ansicht()) + " " + (await h.meldung())); await warte(1000);
    await h.page.evaluate(() => { doLogout(); }); await h.page.waitForFunction((k) => !localStorage.getItem(k), APP_KEY, { timeout: 15000 }).catch(() => f.push("Abmelden hängt")); await h.anmeldungZeigt(); await warte(800);
    if (await h.meldung()) f.push("Meldung nach dem Abmelden: " + (await h.meldung())); return f.concat(h.js); });
  await h.zu();
  const g = await app("fahrlehrer", { angemeldet: false, adresse: "index.html#fs_dash" }); await g.anmeldungZeigt(); await warte(600);
  await pruefe("A7", "andere Adressen mit „#“: kein Satz", async () => ((await g.meldung()) ? await g.meldung() : null)); await g.zu();
}

// ───────── A8 Nutzungsbedingungen ─────────
if (dran("A8")) {
  let art = null;
  const h = await app("fahrlehrer", { prof: { agb_akzeptiert_version: null, agb_akzeptiert_am: null }, antwort: (a) => (a.m === "PATCH" && a.pfad.endsWith("/profiles") ? art : undefined) });
  const da = await h.da("#agbGate", 12000);
  const bestaetige = async (a) => { art = a; await h.page.evaluate(() => { const b = document.getElementById("agbScrollBox"); b.scrollTop = b.scrollHeight; b.dispatchEvent(new Event("scroll")); const c = document.getElementById("agbCheck"); if (!c.checked) c.click(); }); await h.page.click("#agbAcceptBtn", { timeout: 4000 }); await warte(900); return h.page.evaluate(() => ({ da: !!document.getElementById("agbGate"), text: (document.getElementById("agbFehler") || {}).textContent, zu: (document.getElementById("agbAcceptBtn") || {}).disabled, knopf: (document.getElementById("agbAcceptBtn") || {}).textContent, prof: _authProfile && _authProfile.agb_akzeptiert_version })); };
  await pruefe("A8", "neuer Nutzer: Fenster mit dem gemeinsamen Text", () => (!da ? "kein Fenster" : h.page.evaluate(() => { const t = document.getElementById("agbScrollBox").innerText; return /Version 1\.0/.test(t) && /§1 Gegenstand/.test(t) && /§17 Schluss/.test(t) ? null : t.slice(0, 80); })));
  for (const [fall, a] of [["Datenbank meldet Fehler", { status: 403, body: { code: "42501", message: "permission denied" } }], ["keine Zeile geändert (Rechte)", { status: 200, body: [] }], ["falsche Version kommt zurück", { status: 200, body: [{ id: UID.fahrlehrer, agb_akzeptiert_version: "0.9" }] }], ["kein Netz", "abbruch"]])
    await pruefe("A8", `${fall}: Fenster bleibt, Text, Knopf wieder frei, nicht als bestätigt gemerkt`, async () => { const r = await bestaetige(a); return [...(r.da ? [] : ["Fenster zu"]), ...(r.text === "Nicht gespeichert. Bitte Internet prüfen und noch einmal auf „Bestätigen & weiter“ tippen." ? [] : ["Text: " + r.text]), ...(!r.zu && r.knopf === "Bestätigen & weiter" ? [] : ["Knopf: " + r.knopf + " gesperrt=" + r.zu]), ...(r.prof ? ["gemerkt " + r.prof] : [])]; });
  await pruefe("A8", "gespeichert: weiter in die App, auch im gemerkten Profil", async () => { const r = await bestaetige(undefined); const drin = await h.drin(); const c = JSON.parse((await h.lade("kompass-profil-cache")) || "{}"); return !r.da && drin && h.profil.agb_akzeptiert_version === "1.0" && c.agb_akzeptiert_version === "1.0" && c.rolle === "fahrlehrer" ? h.js : JSON.stringify(r) + JSON.stringify(c); });
  await h.zu();
  const ohneDatei = (p) => (p === "/nutzungsbedingungen.js" ? null : undefined);
  const nie = await app("fahrlehrer", { prof: { agb_akzeptiert_version: null }, datei: ohneDatei });
  await pruefe("A8", "Datei fehlt, nie bestätigt: nicht hinein, klare Meldung, Anmeldung bleibt gespeichert", async () => { const s = await sagtAn(nie, "^Die Nutzungsbedingungen konnten nicht geladen werden\\. Bitte Internet prüfen und die App neu laden\\.$"); return [...(s ? [s] : []), ...((await nie.ansicht()) === "anmeldung" ? [] : [await nie.ansicht()]), ...((await nie.lade(APP_KEY)) ? [] : ["abgemeldet"]), ...nie.js]; });
  await nie.zu();
  const schon = await app("fahrlehrer", { datei: ohneDatei });
  await pruefe("A8", "Datei fehlt, schon bestätigt: App startet ohne Fehler", async () => { const d = await schon.drin(); await warte(800); return d && (await schon.ansicht()) === "eigen" ? schon.js : (await schon.ansicht()) + " " + (await schon.meldung()); });
  await schon.zu();
}

// ───────── A9 kein Weg ins Büro ─────────
if (dran("A9")) {
  const suche = () => { // alles, was antippbar ist und ins Büro führt
    const f = [], wo = (document.getElementById("tbTitle") || {}).textContent;
    for (const e of document.querySelectorAll("a[href],button,form,[onclick],[role=button]")) {
      const ziel = (e.getAttribute("href") || "") + " " + (e.getAttribute("onclick") || "") + " " + (e.getAttribute("action") || "");
      if (/buero\.html|ZurBuero/.test(ziel)) f.push(wo + ": " + ziel.trim().slice(0, 60));
      else if (/^(zur|zum)?\s*büro-seite|büro-seite (am pc )?öffnen|zum büro\b/i.test((e.textContent || "").trim())) f.push(wo + ": „" + e.textContent.trim().slice(0, 40) + "“");
    }
    if (document.querySelector('[data-ks-start="buero"],#h2Buero,#fsBueroLink,.fs-buero-link')) f.push(wo + ": alter Knopf");
    return f;
  };
  for (const r of ["fahrlehrer", "leitung", "leitungFaehrt", "sa", "saOhne"]) {
    const h = await app(r); await h.drin(); await warte(1500);
    await pruefe("A9", `[${ROLLEN[r].n}] alle Seiten, Menü und Einstellungen: kein Weg ins Büro`, async () => {
      const f = new Set(); let seiten = 0;
      const durch = async () => {
        const menue = await h.page.evaluate(() => [...document.querySelectorAll("#drawer [data-nav]")].map((b) => b.dataset.nav));
        for (const m of [null, ...menue]) {
          await h.page.evaluate((m) => { try { closeSheet(); } catch (e) {} if (m) { const b = document.querySelector(`#drawer [data-nav="${m}"]`); if (b) b.click(); } else { try { routeDashboard(); } catch (e) {} } }, m); await warte(260); seiten++;
          for (const x of await h.page.evaluate(suche)) f.add(x);
          if (h.wechsel.join() !== "index.html") { f.add("Seitenwechsel bei " + m + ": " + h.wechsel.join()); return; }
        }
      };
      await durch();
      if (["leitungFaehrt", "sa", "saOhne"].includes(r)) { await h.page.evaluate((x) => _fsEnterAggMode(x), FS); await warte(700); if (!(await h.page.evaluate(() => !!_fsAgg))) f.add("Gesamtansicht nicht offen"); await durch(); }
      if (seiten < 6) f.add("nur " + seiten + " Seiten gesehen");
      return [...f, ...h.js];
    });
    await pruefe("A9", `[${ROLLEN[r].n}] alte Funktionen und Startseiten-Wert „buero“ gibt es nicht mehr`, () => h.page.evaluate(() => [...["_fsZurBueroSeite", "_h2ZurBuero", "_startZumBuero", "_zurBueroWeiter", "_vonBueroSeite"].filter((n) => typeof window[n] === "function"), ...(KS_START.erlaubt(_authProfile).includes("buero") ? ["erlaubt"] : []), ...(KS_START.gehe("buero") !== false ? ["gehe"] : [])]));
    // Zurück-Taste auf der ersten Seite: Hinweis „Beenden“, kein Sonderweg mehr
    await h.page.evaluate(async () => { if (_fsAgg && _hatAdminUmschalter()) await _fsExitAggMode(); _navStack.length = 0; if (_fsAgg) routeFahrschuleDashboard(); else routeDashboard(); try { closeDrawer(); closeSheet(); } catch (e) {} }); await warte(400);
    await h.page.evaluate(() => history.back()); await warte(500);
    await pruefe("A9", `[${ROLLEN[r].n}] Zurück auf der ersten Seite: „Nochmal zurück zum Beenden“`, () => h.page.evaluate(() => (/Nochmal zurück zum Beenden/.test(document.getElementById("toast").textContent) ? null : "Hinweis: " + document.getElementById("toast").textContent)));
    await h.zu();
  }
  // Quelltext: buero.html kommt in der App nur als sichtbare Adresse für das Büro-Konto vor
  await pruefe("A9", "Quelltext von index.html und startseite.js: kein Link und kein Sprung ins Büro", async () => {
    const roh = (await readFile(join(ROOT, "index.html"), "utf8")) + (await readFile(join(ROOT, "startseite.js"), "utf8"));
    const zeilen = roh.split("\n").map((z) => z.trim()).filter((z) => z.includes("buero.html") && !/^(\/\/|\*|\/\*|<!--)/.test(z) && !/^function _bueroAdresse\(\)/.test(z));
    return zeilen.map((z) => z.slice(0, 120));
  });
}

// ───────── A10 Super-Admin ohne Fahrschule ─────────
if (dran("A10")) {
  const h = await app("saOhne"); await h.drin(); await warte(1200);
  await h.page.evaluate((x) => _fsEnterAggMode(x), FS); await warte(800);
  await pruefe("A10", "aus einer fremden Fahrschule über Menü › Einstellungen zurück in die eigene Ansicht", async () => {
    if ((await h.ansicht()) !== "gesamt") return "nicht in der Fahrschule";
    await h.page.evaluate(() => openDrawer()); await warte(400);
    if (!(await h.page.locator('#drawer [data-nav="settings"]').isVisible())) return "„Einstellungen“ fehlt im Menü";
    await h.page.click('#drawer [data-nav="settings"]'); await warte(500);
    const t = await h.page.evaluate(() => view.innerText); const f = [];
    for (const s of ["Du siehst gerade eine Fahrschule.", "findest du in deiner Fahrlehrer-Ansicht."]) if (!t.includes(s)) f.push("fehlt: " + s);
    if (/Dorthin: oben/.test(t)) f.push("verweist auf einen Knopf, den es nicht gibt");
    const m = await h.page.locator("#fsZurEigenen").boundingBox(); if (!m || m.height < 43.5) return f.concat("Knopf: " + JSON.stringify(m));
    await h.page.click("#fsZurEigenen"); await warte(900); if ((await h.ansicht()) !== "eigen") f.push("Ansicht " + (await h.ansicht()));
    return f.concat(h.js); });
  await h.zu();
  const g = await app("sa"); await g.drin(); await warte(1200); await g.page.evaluate((x) => _fsEnterAggMode(x), FS); await warte(800); await g.page.evaluate(() => routeSettings()); await warte(400);
  await pruefe("A10", "Super-Admin mit Fahrschule: Startseiten-Wahl wie bisher, kein zweiter Knopf", () => g.page.evaluate(() => ([...document.querySelectorAll("#ksStartKasten [data-ks-start]")].map((b) => b.dataset.ksStart).join() === "eigen,gesamt" && !document.getElementById("fsZurEigenen") ? null : view.innerText.slice(0, 200))));
  await g.zu();
}

// ───────── A11 einladung.html ─────────
if (dran("A11")) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: "block" }), page = await ctx.newPage(); const ziele = [];
  await page.route("**/*", (r) => { const u = r.request().url(); if (/supabase\.co/.test(u)) { ziele.push(u); return r.fulfill({ contentType: "text/html", body: "ok" }); } return u.startsWith(basis) ? r.continue() : r.abort(); });
  const gut = "https://oectrvkjunntzsggyhxv.supabase.co/auth/v1/verify?token=x&type=recovery";
  await page.goto(basis + "einladung.html#" + encodeURIComponent(gut));
  await pruefe("A11", "vollständiger Link: neuer Text, ein Knopf, öffnet genau diesen Link", async () => { const t = await page.textContent("#text"), n = await page.locator("button").count(); await page.click("#los"); await warte(400); return [...(t === "Tippe auf den Knopf, um dein Passwort festzulegen. Danach siehst du, wie es weitergeht." ? [] : [t]), ...(n === 1 ? [] : [n + " Knöpfe"]), ...(ziele.join() === gut ? [] : ["Ziel " + ziele.join()])]; });
  for (const [knopf, name, ziel] of [["#los", "Anmeldung App", "index.html"], ["#zumBuero", "Anmeldung Büro", "buero.html"]]) {
    await page.goto(basis + "leer.html"); await page.goto(basis + "einladung.html#https%3A%2F%2Fboese.example%2F");
    await pruefe("A11", `unvollständiger oder fremder Link: „${name}“ → ${ziel}`, async () => {
      const m = await page.evaluate(() => ({ t: document.getElementById("text").textContent, k: [...document.querySelectorAll("button")].map((b) => b.getBoundingClientRect()).map((r) => ({ o: r.top, u: r.bottom, h: r.height })), breit: document.documentElement.scrollWidth <= innerWidth }));
      const f = []; if (m.t !== "Dieser Link ist nicht vollständig. Öffne ihn bitte noch einmal aus der E-Mail. Klappt das nicht, tippe bei der Anmeldung auf „Passwort vergessen?“.") f.push(m.t);
      if (m.k.length !== 2 || m.k.some((x) => x.h < 48) || m.k[1].o - m.k[0].u < 9.5 || !m.breit) f.push(JSON.stringify(m.k));
      if ((await page.textContent(knopf)) !== name) f.push(await page.textContent(knopf));
      await page.click(knopf); await page.waitForURL((u) => u.pathname === "/" + ziel, { timeout: 5000 }).catch(() => f.push("landet auf " + page.url())); return f; });
  }
  await ctx.close();
}

// ───────── A12 Service Worker (echt) ─────────
if (dran("A12")) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 } }), page = await ctx.newPage();
  await ctx.route((u) => !u.href.startsWith(basis), (r) => r.abort());
  await page.goto(basis + "leer.html");
  const bereit = await page.evaluate(async () => { await navigator.serviceWorker.register("sw.js"); const r = await Promise.race([navigator.serviceWorker.ready, new Promise((ok) => setTimeout(() => ok(null), 30000))]); for (let i = 0; i < 50 && !navigator.serviceWorker.controller; i++) await new Promise((ok) => setTimeout(ok, 100)); return !!r && !!navigator.serviceWorker.controller; });
  await pruefe("A12", "Service Worker richtet sich ein (alle Dateien der Liste da)", () => bereit || "nicht aktiv");
  for (const a of ["index.html#access_token=GEHEIM123&refresh_token=GEHEIM456&type=recovery", "buero.html#access_token=GEHEIM123&refresh_token=GEHEIM456&type=recovery", "einladung.html#GEHEIM123"]) { await page.goto(basis + "leer.html"); await page.goto(basis + a, { waitUntil: "load" }).catch(() => {}); await warte(700); }
  await page.goto(basis + "leer.html");
  await pruefe("A12", "Passwort-Links geöffnet: kein Eintrag im Zwischenspeicher trägt „#“ oder den Schlüssel, die Seiten liegen aber drin", async () => { const l = await page.evaluate(async () => { const o = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) o.push(r.url); return o; }); return [...l.filter((u) => /#|GEHEIM/.test(u)).map((u) => u.slice(0, 60)), ...["index.html", "einladung.html"].filter((s) => !l.includes(basis + s)).map((s) => "fehlt " + s)]; });
  await page.evaluate(async () => { for (const n of await caches.keys()) { const c = await caches.open(n); for (const r of await c.keys()) if (/buero\.html/.test(r.url)) await c.delete(r); } });
  await ctx.setOffline(true); server.closeAllConnections && server.closeAllConnections();
  for (const a of ["buero.html", "buero.html?x=1#kalender"]) { await page.goto(basis + a, { waitUntil: "load" }).catch(() => {}); await pruefe("A12", `ohne Netz unter /${a}: eigene Meldung, nie die App`, () => page.evaluate(() => { const b = document.querySelector("button"); return document.getElementById("loginOverlay") || typeof APP_VERSION !== "undefined" ? "die App erscheint" : /Keine Internetverbindung/.test(document.body.innerText) && /Das Kompass Büro braucht Internet\. Bitte Verbindung prüfen und neu laden\./.test(document.body.innerText) && b && b.textContent === "Neu laden" && b.getBoundingClientRect().height >= 44 ? null : document.body.innerText.slice(0, 100); })); }
  await page.goto(basis + "index.html", { waitUntil: "load" }).catch(() => {});
  await pruefe("A12", "ohne Netz: die App selbst startet weiter aus dem Zwischenspeicher, samt Nutzungsbedingungen", () => page.evaluate(() => (document.getElementById("loginOverlay") && window.KOMPASS_AGB && AGB_VERSION === "1.0" ? null : "App oder Text fehlt")));
  await ctx.close();
}

await browser.close(); server.close();
console.log(`\nTrennung App/Büro (App-Teil): ${okZahl} ok, ${fehlerZahl} Fehler`);
process.exit(fehlerZahl ? 1 : 0);
