// v220: Büro mit eigener Anmeldung (getrennt von der App), Passwort vergessen und Nutzungsbedingungen im Büro.
// Läuft mit der ECHTEN Supabase-Bibliothek aus vendor/: Nur so zeigt sich, unter welchem Namen die Sitzung liegt und was „Abmelden“
// wirklich beendet. Alle Anfragen an Supabase beantwortet dieser Test selbst, nichts verlässt den Rechner (keine echte Datenbank, keine Mails).
// B1–B26 stehen im Entwurf zur Trennung, B27–B37 sind Funde des Prüf-Teams. Nur einzelne Fälle:  NUR=B9,B22
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/trennung-buero-test.mjs      Gegenprobe: KOMPASS_ROOT=/pfad/anderer/stand
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const HIER = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const ROOT = process.env.KOMPASS_ROOT || HIER;
const { bauDaten } = require(join(HIER, "buero-vorfuehrung.js"));
const NUR = (process.env.NUR || "").split(",").filter(Boolean);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2" };
let serverAus = false; // „kein Internet“ auch für die Seiten selbst (B18)
const server = createServer(async (req, res) => {
  if (serverAus) { req.socket.destroy(); return; }
  try {
    let pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    if (pfad === "/buero") pfad = "/buero.html"; // GitHub Pages zeigt Seiten auch ohne Endung
    const d = await readFile(join(ROOT, pfad === "/" ? "index.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(d);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
// Sicherung: Der Browser kann außer diesem Rechner nichts erreichen, auch wenn eine Anfrage am Test vorbeiginge (Service Worker)
const browser = await chromium.launch(Object.assign({ args: ["--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"] }, process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}));

let okZahl = 0, fehlerZahl = 0;
function pruefe(id, text, probleme) {
  const p = Array.isArray(probleme) ? probleme.filter(Boolean) : probleme ? [probleme] : [];
  if (!p.length) { okZahl++; console.log(`ok  ${id} ${text}`); } else { fehlerZahl++; console.log(`FEHLER  ${id} ${text}: ${p.join(" · ")}`); }
}
async function fall(id, fn) {
  if (NUR.length && !NUR.includes(id)) return;
  try { await fn(); } catch (e) { pruefe(id, "Ablauf", "Test-Ausnahme: " + String((e && e.stack) || e).split("\n").slice(0, 3).join(" | ")); }
}
const soll = (gut, text) => (gut ? null : text);

/* ---------- Nachgebauter Anmeldedienst samt Datenbank ---------- */
const NEU = "kompass-buero-anmeldung", ALT = "sb-oectrvkjunntzsggyhxv-auth-token", PW = "buero-neues-passwort", UM = "buero-anmeldung-umgezogen";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const KONTO = { fahrlehrer: "fl-x", leitung: "ad-1", leitungFaehrt: "ad-2", buero: "bu-1", super: "sa-1" };
const OBEN = { [KONTO.buero]: "Büro", [KONTO.leitung]: "Leitung", [KONTO.leitungFaehrt]: "Leitung fährt selbst", [KONTO.super]: "Super-Admin", [KONTO.fahrlehrer]: "Fahrlehrer" };
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
let nr = 0;

async function welt({ breite = 1280, hoehe = 800, dunkel = false, sw = false, vor } = {}) {
  const daten = bauDaten(new Date().toISOString().slice(0, 10));
  daten.tabellen.profiles.push({ id: "ad-2", name: "Fahrende Leitung", email: "ad-2@example.org", rolle: "fahrschule_admin", faehrt_selbst: true, fahrschule_id: daten.FS, aktiv: true, agb_akzeptiert_version: "1.0" });
  const W = { t: daten.tabellen, log: [], sitzungen: {}, ersetzt: {}, passwort: {}, netz: true, profilNetz: true, recover: null, patch: null, pwFehler: null, fehler: [] };
  const profil = (id) => W.t.profiles.find((p) => p.id === id);
  W.profil = profil;
  // Sitzung wie vom echten Dienst: Zugangsschlüssel (JWT) mit Konto und Weg der Anmeldung (amr), dazu ein Erneuerungs-Schlüssel
  W.neueSitzung = (id, { amr = [{ method: "password", timestamp: 1 }], ablauf = 3600 } = {}) => {
    const exp = Math.floor(Date.now() / 1000) + ablauf, sid = "sid-" + ++nr, user = { id, aud: "authenticated", role: "authenticated", email: profil(id).email, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
    const inhalt = { sub: id, aud: "authenticated", role: "authenticated", session_id: sid, exp, email: user.email }; if (amr) inhalt.amr = amr;
    const s = { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64(inhalt)}.${b64({ x: nr })}`, token_type: "bearer", expires_in: ablauf, expires_at: exp, refresh_token: "rt" + nr, user };
    W.sitzungen[sid] = { id, amr, rt: s.refresh_token }; return s;
  };
  const inhalt = (req) => { try { return JSON.parse(Buffer.from((req.headers().authorization || "").replace("Bearer ", "").split(".")[1], "base64url").toString()); } catch { return {}; } };
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, colorScheme: dunkel ? "dark" : "light", serviceWorkers: sw ? "allow" : "block", locale: "de-DE", timezoneId: "Europe/Berlin" });
  if (vor) await ctx.addInitScript(vor);
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, async (route) => {
    const req = route.request(), u = new URL(req.url());
    if (u.hostname !== "oectrvkjunntzsggyhxv.supabase.co" || !W.netz) return route.abort("internetdisconnected");
    const m = req.method(), json = (status, body) => route.fulfill({ status, headers: Object.assign({ "content-type": "application/json" }, CORS), body: body === undefined ? "" : JSON.stringify(body) });
    if (m === "OPTIONS") return route.fulfill({ status: 200, headers: CORS });
    const pfad = u.pathname, sid = inhalt(req).session_id, wer = W.sitzungen[sid];
    let koerper = {}; try { koerper = JSON.parse(req.postData() || "{}"); } catch { /* leer */ }
    const eintrag = { m, pfad, suche: u.search, wer: wer && wer.id, koerper }; W.log.push(eintrag);
    if (pfad === "/auth/v1/token") {
      if (u.searchParams.get("grant_type") === "password") {
        const p = W.t.profiles.find((x) => x.email === koerper.email);
        if (!p || koerper.password !== (W.passwort[p.id] || "test1234")) return json(400, { code: "invalid_credentials", error_code: "invalid_credentials", msg: "Invalid login credentials" });
        return json(200, W.neueSitzung(p.id));
      }
      if (W.ersetzt[koerper.refresh_token]) return json(200, W.ersetzt[koerper.refresh_token]); // wie echt: kurz danach noch einmal (zweiter Tab) gibt es dieselbe neue Sitzung
      const alt = Object.entries(W.sitzungen).find(([, s]) => s.rt === koerper.refresh_token);
      if (!alt) return json(400, { error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" });
      delete W.sitzungen[alt[0]];
      return json(200, (W.ersetzt[koerper.refresh_token] = W.neueSitzung(alt[1].id, { amr: alt[1].amr })));
    }
    if (pfad === "/auth/v1/recover") { eintrag.ziel = u.searchParams.get("redirect_to"); return W.recover ? json(...W.recover) : json(200, {}); }
    if (pfad === "/auth/v1/user") {
      if (!wer) return json(403, { error_code: "bad_jwt", msg: "invalid JWT: signature is invalid" });
      if (m === "PUT") { if (W.pwFehler) return json(...W.pwFehler); W.passwort[wer.id] = koerper.password; }
      return json(200, { id: wer.id, aud: "authenticated", role: "authenticated", email: profil(wer.id).email, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });
    }
    if (pfad === "/auth/v1/logout") {
      if (!wer) return json(403, { error_code: "session_not_found", msg: "Session not found" });
      if (u.searchParams.get("scope") === "global") { for (const k of Object.keys(W.sitzungen)) if (W.sitzungen[k].id === wer.id) delete W.sitzungen[k]; } else delete W.sitzungen[sid];
      return json(204);
    }
    if (pfad.startsWith("/rest/v1/rpc/")) return json(200, null);
    if (pfad.startsWith("/rest/v1/")) {
      const name = pfad.slice(9), einzeln = /vnd\.pgrst\.object/.test(req.headers().accept || "");
      if (name === "profiles" && !W.profilNetz) return route.abort("internetdisconnected");
      const passt = (r) => [...u.searchParams].every(([k, v]) => !/^eq\./.test(v) || !(k in r) || String(r[k]) === v.slice(3));
      let z = (W.t[name] || []).filter(passt);
      if (m === "PATCH") { if (name === "profiles" && W.patch === "fehler") return json(500, { message: "Internal Server Error" }); if (name === "profiles" && W.patch === "leer") z = []; z.forEach((r) => Object.assign(r, koerper)); }
      else if (m !== "GET") return json(201, []);
      if (einzeln) return z.length === 1 ? json(200, z[0]) : json(406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" });
      return json(200, z);
    }
    return json(200, {});
  });
  W.ctx = ctx;
  W.seite = async (pfad) => { const p = await ctx.newPage(); p.on("pageerror", (e) => W.fehler.push(String(e).slice(0, 160))); p.fenster = []; p.on("dialog", (d) => { p.fenster.push(d.type()); (p.antwort === "abbrechen" ? d.dismiss() : d.accept()).catch(() => {}); }); if (pfad) await p.goto(basis + pfad, { waitUntil: "load" }); return p; };
  // Gerätespeicher vor dem ersten Start füllen (auf einer Seite ohne eigenes Skript)
  W.speicher = async (werte) => { const p = await ctx.newPage(); await p.goto(basis + "fonts/fonts.css"); await p.evaluate((w) => { for (const [k, v] of Object.entries(w)) localStorage.setItem(k, v); }, werte); await p.close(); };
  W.zahl = (pfad, suche) => W.log.filter((x) => x.pfad === pfad && (!suche || x.suche.includes(suche))).length;
  return W;
}
const ls = (p) => wartAuf(() => p.evaluate(() => Object.assign({}, localStorage))); // lädt die Seite gerade neu, noch einmal lesen
// Was sieht man im Büro gerade?
const bild = (p) => p.evaluate(() => { const da = (id) => { const e = document.getElementById(id); return !!e && !e.hidden && e.getBoundingClientRect().height > 0; }; return ["login", "neuPasswort", "agb", "hinweis", "app"].filter(da).join("+") + (da("hinweis") ? ":" + document.getElementById("hinweisTitel").textContent : ""); }).catch(() => "(lädt)");
async function wartAuf(fn, ms = 8000) { const ende = Date.now() + ms; let v; do { v = await fn().catch(() => null); if (v) return v; await new Promise((r) => setTimeout(r, 100)); } while (Date.now() < ende); return v; }
async function bis(p, erwartet, ms = 8000) { await wartAuf(async () => (await bild(p)) === erwartet, ms); const b = await bild(p); return b === erwartet ? null : `erwartet „${erwartet}“, zu sehen „${b}“`; }
const text = (p, sel) => p.textContent(sel).then((t) => (t || "").trim()).catch(() => "(fehlt)");
async function bueroAnmelden(p, id, pw = "test1234") { await p.waitForSelector("#login:not([hidden])"); await p.fill("#loginMail", await mailVon(id)); await p.fill("#loginPw", pw); await p.click("#loginKnopf"); }
const MAIL = { "fl-x": "fl@example.org", "ad-1": "leitung@example.org", "ad-2": "ad-2@example.org", "bu-1": "buero@example.org", "sa-1": "super@example.org", "agb-1": "agb@example.org", "gesperrt-1": "gesperrt@example.org" };
const mailVon = async (id) => MAIL[id];
// App: angemeldet = Konto bekannt und Anmeldeseite weg
const appKonto = (p) => p.evaluate(() => { const lo = document.getElementById("loginOverlay"); return lo && lo.classList.contains("hidden") && _authUser ? _authUser.id : null; }).catch(() => null);
const appAnmeldung = (p) => p.evaluate(() => { const lo = document.getElementById("loginOverlay"); return !!lo && !lo.classList.contains("hidden") && lo.getBoundingClientRect().height > 0; }).catch(() => false);
async function appAnmelden(p, id) { await wartAuf(() => appAnmeldung(p)); await p.fill("#loEmail", MAIL[id]); await p.fill("#loPass", "test1234"); await p.click("#loBtn"); return wartAuf(() => appKonto(p), 12000); }
const linkTeil = (W, id, typ = "recovery") => { const s = W.neueSitzung(id, { amr: [{ method: "otp", timestamp: 1 }] }); return `#access_token=${s.access_token}&expires_at=${s.expires_at}&expires_in=3600&refresh_token=${s.refresh_token}&token_type=bearer&type=${typ}`; };
const NEU_SATZ = "Neu: Das Büro hat jetzt eine eigene Anmeldung. Bitte melde dich einmal neu an. E-Mail und Passwort bleiben gleich.";
const LINK_SATZ = "Der Link ist abgelaufen oder wurde schon benutzt. Trage deine E-Mail ein und tippe auf „Passwort vergessen?“, dann bekommst du einen neuen.";
const MAIL_SATZ = "Wenn es zu dieser E-Mail einen Zugang gibt, bekommst du gleich eine Mail. Schau auch im Spam-Ordner nach. Kommt nach ein paar Minuten nichts an, versuche es noch einmal.";

/* ---------- Eigene Sitzung ---------- */
await fall("B1", async () => {
  const W = await welt(), p = await W.seite("buero.html");
  const vorher = [await bis(p, "login"), soll(await p.isHidden("#loginNeu"), "Satz „Neu: …“ ohne alte Anmeldung")];
  await bueroAnmelden(p, KONTO.leitung);
  const f = [...vorher, await bis(p, "app")], s = await ls(p);
  pruefe("B1", "Anmelden im Büro schreibt nur die eigene Sitzung", [...f, soll(s[NEU] && JSON.parse(s[NEU]).user.id === "ad-1", "keine Büro-Sitzung"), soll(!Object.keys(s).some((k) => /^sb-/.test(k)), "App-Sitzung angelegt: " + Object.keys(s).join()), ...W.fehler]);
  await W.ctx.close();
});
await fall("B2", async () => {
  for (const id of [KONTO.leitung, KONTO.leitungFaehrt, KONTO.super, KONTO.fahrlehrer]) {
    const W = await welt(), app = JSON.stringify(W.neueSitzung(id));
    await W.speicher({ [ALT]: app });
    const p = await W.seite("buero.html"), f = [await bis(p, "login")], s = await ls(p);
    pruefe("B2", `[${OBEN[id]}] in der App angemeldet: Das Büro fragt trotzdem nach der Anmeldung, mit Satz „Neu“`, [...f, soll((await text(p, "#loginNeu")) === NEU_SATZ && (await p.isVisible("#loginNeu")), "Satz: " + (await text(p, "#loginNeu"))), soll(s[ALT] === app, "App-Sitzung verändert"), soll(!s[NEU], "Büro-Sitzung ohne Anmeldung")]);
    if (id !== KONTO.fahrlehrer) {
      await bueroAnmelden(p, id); await bis(p, "app");
      const n = await ls(p); await p.evaluate(() => { document.querySelector("#abmelden").click(); }); await wartAuf(async () => !(await ls(p))[NEU]); await bis(p, "login");
      pruefe("B2", `[${OBEN[id]}] nach der ersten eigenen Anmeldung kommt der Satz nicht mehr, die App-Sitzung bleibt`, [soll(await p.isHidden("#loginNeu"), "Satz noch da"), soll(n[ALT] === app && (await ls(p))[ALT] === app, "App-Sitzung verändert")]);
    }
    await W.ctx.close();
  }
  const W = await welt(); await W.speicher({ [NEU]: JSON.stringify(W.neueSitzung(KONTO.leitung)) });
  const p = await W.seite("index.html");
  pruefe("B2", "umgekehrt: nur im Büro angemeldet, die App zeigt ihre Anmeldung", [soll(await wartAuf(() => appAnmeldung(p)), "keine Anmeldeseite"), soll((await ls(p))[NEU], "Büro-Sitzung weg")]);
  await W.ctx.close();
});
await fall("B3", async () => {
  const W = await welt(); await W.speicher({ [NEU]: JSON.stringify(W.neueSitzung(KONTO.leitung)), [ALT]: JSON.stringify(W.neueSitzung(KONTO.leitung)), [UM]: "1" });
  const p = await W.seite("buero.html"), f = [await bis(p, "app")];
  await p.click("#abmelden"); await wartAuf(async () => !(await ls(p))[NEU]); f.push(await bis(p, "login"));
  const s = await ls(p), a = await W.seite("index.html");
  pruefe("B3", "Abmelden im Büro meldet nur das Büro ab, die App startet angemeldet", [...f, soll(!s[NEU], "Büro-Sitzung noch da"), soll(s[ALT], "App-Sitzung weg"), soll(W.zahl("/auth/v1/logout", "scope=local") === 1 && W.zahl("/auth/v1/logout") === 1, "falscher Umfang: " + W.log.filter((x) => /logout/.test(x.pfad)).map((x) => x.suche).join()), soll((await wartAuf(() => appKonto(a), 12000)) === KONTO.leitung, "App nicht angemeldet")]);
  await W.ctx.close();
  // Ohne Netz: Abmelden darf nicht hängen und die Sitzung nicht liegen lassen
  const O = await welt(); await O.speicher({ [NEU]: JSON.stringify(O.neueSitzung(KONTO.leitung)), [ALT]: "app" });
  const q = await O.seite("buero.html"); await bis(q, "app"); O.netz = false; await q.click("#abmelden");
  await wartAuf(async () => !(await ls(q))[NEU], 9000); const o = await ls(q);
  pruefe("B3", "Abmelden ohne Netz: Büro-Sitzung trotzdem weg, App-Sitzung bleibt", [soll(!o[NEU], "Büro-Sitzung noch da"), soll(o[ALT] === "app", "App-Sitzung weg"), await bis(q, "login")]);
  await O.ctx.close();
});
await fall("B3", async () => {
  const W = await welt(); await W.speicher({ [NEU]: JSON.stringify(W.neueSitzung(KONTO.leitung)) }); 
  const p = await W.seite("buero.html"), f = [await bis(p, "app")]; // Rechner war lange offen: Schlüssel abgelaufen und kein Netz. Die Bibliothek versucht dann gut 25 Sekunden lang zu erneuern.
  await p.evaluate((k) => { const j = JSON.parse(localStorage.getItem(k)); j.expires_at = 1; localStorage.setItem(k, JSON.stringify(j)); }, NEU); W.netz = false; await p.click("#abmelden");
  await wartAuf(async () => !(await ls(p))[NEU], 9000);
  pruefe("B3", "Abmelden ohne Netz mit abgelaufenem Schlüssel: nach wenigen Sekunden trotzdem abgemeldet", [...f, soll(!(await ls(p))[NEU], "Büro-Sitzung noch da"), await bis(p, "login")]); await W.ctx.close();
});
const abmeldenInApp = (p, opts) => p.evaluate((o) => { _eigenesSichern = async () => true; pushToCloud = async () => true; return doLogout(o); }, opts || {}).catch(() => null); // lädt die Seite neu
await fall("B4", async () => {
  const W = await welt(); await W.speicher({ [NEU]: JSON.stringify(W.neueSitzung(KONTO.leitung)), [ALT]: JSON.stringify(W.neueSitzung(KONTO.leitung)), "serband-data-owner": KONTO.leitung });
  const b = await W.seite("buero.html"), a = await W.seite("index.html");
  const f = [await bis(b, "app"), soll(await wartAuf(() => appKonto(a), 12000), "App nicht angemeldet")];
  await abmeldenInApp(a); f.push(soll(await wartAuf(() => appAnmeldung(a), 12000), "App zeigt keine Anmeldung"));
  const s = await ls(b); await b.reload(); f.push(await bis(b, "app"));
  pruefe("B4", "Abmelden in der App meldet nur die App ab, das Büro bleibt offen", [...f, soll(s[NEU], "Büro-Sitzung weg"), soll(!s[ALT], "App-Sitzung noch da")]);
  await W.ctx.close();
});
await fall("B5", async () => {
  for (const [id, anderes] of [[KONTO.leitungFaehrt, null], [KONTO.leitungFaehrt, KONTO.buero]]) {
    const W = await welt(), eigen = anderes || id; await W.speicher({ [NEU]: JSON.stringify(W.neueSitzung(eigen)), [ALT]: JSON.stringify(W.neueSitzung(id)), "serband-data-owner": id, [UM]: "1" });
    const b = await W.seite("buero.html"), a = await W.seite("index.html");
    const f = [await bis(b, "app"), soll(await wartAuf(() => appKonto(a), 12000), "App nicht angemeldet")];
    await b.evaluate(() => { sessionStorage.setItem("buero-sitzung", JSON.stringify({ token: "x", id: "y", name: "z", t: Date.now() })); window.__alt = true; });
    await abmeldenInApp(a, { alleGeraete: true }); await wartAuf(() => appAnmeldung(a), 12000);
    await b.waitForTimeout(1500);
    const s = await ls(a), global = W.zahl("/auth/v1/logout", "scope=global");
    if (!anderes) pruefe("B5", "„Von allen Geräten abmelden“ in der App beendet auch das Büro, der offene Tab zeigt die Anmeldung", [...f, soll(global === 1, "scope=global fehlt"), soll(!s[ALT] && !s[NEU], "Sitzung liegt noch da: " + [ALT, NEU].filter((k) => s[k])), await bis(b, "login"), soll(await b.evaluate(() => !window.__alt), "Büro-Tab nicht neu geladen"), soll(await b.evaluate(() => !sessionStorage.getItem("buero-sitzung")), "PIN-Sitzung noch da")]);
    else pruefe("B6", "anderes Konto im Büro desselben PCs bleibt dabei angemeldet", [...f, soll(global === 1, "scope=global fehlt"), soll(s[NEU] && !s[ALT], "falsche Sitzung gelöscht"), await bis(b, "app"), soll(await b.evaluate(() => window.__alt === true), "Büro-Tab neu geladen")]);
    await W.ctx.close();
  }
});
await fall("B7", async () => {
  for (const [was, vorbereiten, titel] of [["Zugang gesperrt", (W) => { W.profil(KONTO.leitung).aktiv = false; }, "Zugang gesperrt"], ["Fahrschule deaktiviert", (W) => { W.t.fahrschulen[0].aktiv = false; }, "Fahrschule deaktiviert"]]) {
    const W = await welt(); vorbereiten(W); await W.speicher({ [NEU]: JSON.stringify(W.neueSitzung(KONTO.leitung)) });
    const p = await W.seite("buero.html"), f = [await bis(p, "hinweis:" + titel)];
    await p.waitForTimeout(5000);
    pruefe("B7", `[${was}] überall abgemeldet, und die Meldung steht nach 5 Sekunden noch da`, [...f, await bis(p, "hinweis:" + titel, 0), soll(W.zahl("/auth/v1/logout", "scope=global") === 1, "scope=global fehlt"), soll(!(await ls(p))[NEU], "Sitzung liegt noch da")]);
    await p.click("[data-abmelden]"); pruefe("B7", `[${was}] „Abmelden“ führt zur Anmeldung`, await bis(p, "login", 9000));
    await W.ctx.close();
  }
  const A = await welt(); A.profil(KONTO.fahrlehrer).aktiv = false; await A.speicher({ [ALT]: JSON.stringify(A.neueSitzung(KONTO.fahrlehrer)), [NEU]: JSON.stringify(A.neueSitzung(KONTO.fahrlehrer)) });
  const a = await A.seite("index.html"); await wartAuf(async () => /gesperrt/.test(await text(a, "#loErr"))); await a.waitForTimeout(3000);
  pruefe("B7", "[App, Zugang gesperrt] beendet beide Seiten, die Meldung bleibt stehen", [soll(/gesperrt/.test(await text(a, "#loErr")), "Meldung: " + (await text(a, "#loErr"))), soll(A.zahl("/auth/v1/logout", "scope=global") === 1, "scope=global fehlt"), soll(!(await ls(a))[NEU], "Büro-Sitzung liegt noch da")]);
  await A.ctx.close();
});

/* ---------- Passwort vergessen ---------- */
await fall("B8", async () => {
  const W = await welt(), p = await W.seite("buero.html"); await bis(p, "login");
  const tippen = async (mail) => { await p.fill("#loginMail", mail); await p.click("#loginVergessen"); await wartAuf(async () => p.evaluate(() => !document.getElementById("loginVergessen").disabled && document.getElementById("loginFehler").textContent), 9000); return text(p, "#loginFehler"); };
  pruefe("B8", "ohne E-Mail: Hinweis, keine Anfrage", [soll((await tippen("")) === "Bitte zuerst oben deine E-Mail-Adresse eintragen, dann auf „Passwort vergessen?“ tippen.", await text(p, "#loginFehler")), soll(W.zahl("/auth/v1/recover") === 0, "Anfrage gesendet")]);
  const t1 = await tippen("buero@example.org"), gruen = await p.evaluate(() => document.getElementById("loginFehler").classList.contains("ok"));
  pruefe("B8", "gesendet: neutraler Satz, Rücksprung ins Büro", [soll(t1 === MAIL_SATZ && gruen, t1), soll(W.log.find((x) => x.ziel) && W.log.find((x) => x.ziel).ziel === basis + "buero.html", "Ziel: " + JSON.stringify(W.log.filter((x) => /recover/.test(x.pfad)).map((x) => x.ziel)))]);
  for (const [was, antwort, erwartet] of [
    ["zu viele Anfragen (429)", [429, { error_code: "over_email_send_rate_limit", msg: "For security purposes, you can only request this after 32 seconds." }], MAIL_SATZ],
    ["Versand-Fehler (500)", [500, { error_code: "unexpected_failure", msg: "Error sending recovery email" }], MAIL_SATZ],
    ["Versand dauert zu lange (504)", [504, { msg: "Processing this request timed out" }], MAIL_SATZ],
    ["ungültige E-Mail", [400, { error_code: "validation_failed", msg: "Unable to validate email address: invalid format" }], "Die E-Mail-Adresse stimmt so nicht. Bitte prüfen."]]) {
    W.recover = antwort; const t = await tippen("buero@example.org");
    pruefe("B8", `${was}: ${erwartet === MAIL_SATZ ? "derselbe Satz (verrät nicht, ob es die E-Mail gibt)" : "eigener Satz"}`, soll(t === erwartet, t));
  }
  W.recover = null; W.netz = false; const t2 = await tippen("buero@example.org"); W.netz = true;
  pruefe("B8", "kein Netz", soll(t2 === "Keine Internetverbindung. Bitte später nochmal auf „Passwort vergessen?“ tippen.", t2));
  for (const pfad of ["buero.html#kalender", "buero", "buero.html?x=1#akte?id=s1"]) {
    const q = await W.seite(pfad); await bis(q, "login"); W.log.length = 0; await q.fill("#loginMail", "buero@example.org"); await q.click("#loginVergessen"); await wartAuf(async () => W.zahl("/auth/v1/recover"));
    pruefe("B8", `Rücksprung aus „${pfad}“ genau …/buero.html`, soll((W.log.find((x) => x.ziel) || {}).ziel === basis + "buero.html", JSON.stringify((W.log.find((x) => x.ziel) || {}).ziel))); await q.close();
  }
  const a = await W.seite("index.html"); await wartAuf(() => appAnmeldung(a));
  for (const [was, antwort] of [["gesendet", null], ["429", [429, { error_code: "over_email_send_rate_limit", msg: "For security purposes, you can only request this after 32 seconds." }]], ["500", [500, { error_code: "unexpected_failure", msg: "Error sending recovery email" }]]]) {
    W.recover = antwort; await a.fill("#loEmail", "buero@example.org"); await a.evaluate(() => { document.getElementById("loErr").textContent = ""; }); await a.click("#loForgotBtn"); await wartAuf(async () => (await text(a, "#loErr")) !== "", 9000);
    pruefe("B8", `[App] ${was}: gleicher Satz wie im Büro`, soll((await text(a, "#loErr")) === MAIL_SATZ, await text(a, "#loErr")));
  }
  await W.ctx.close();
});
const neuesPasswort = async (p, a, b = a) => { await p.fill("#npwNeu", a); await p.fill("#npwWdh", b); await p.click("#npwKnopf"); };
await fall("B9", async () => {
  for (const [id, danach, typ] of [[KONTO.fahrlehrer, "hinweis:Kein Zugang"], [KONTO.leitung, "app"], [KONTO.leitungFaehrt, "app"], [KONTO.buero, "app"], [KONTO.super, "app"], [KONTO.buero, "app", "invite"], [KONTO.buero, "app", "magiclink"]]) {
    const W = await welt(), p = await W.seite("buero.html" + linkTeil(W, id, typ)), f = [await bis(p, "neuPasswort")];
    await p.waitForTimeout(700);
    const daten = W.log.filter((x) => x.pfad.startsWith("/rest/")).length, konto = await text(p, ".npw-konto");
    f.push(await bis(p, "neuPasswort", 0), soll(!daten, daten + " Daten-Abfragen vor dem neuen Passwort"), soll(konto === "Für: " + MAIL[id], konto));
    await neuesPasswort(p, "neues-pw-1"); f.push(await bis(p, danach), soll(W.passwort[id] === "neues-pw-1", "Passwort nicht gesetzt"), soll(!(await ls(p))[PW], "Merker noch da"));
    pruefe("B9", `[${OBEN[id]}${typ ? ", Link-Art " + typ : ""}] Passwort-Fenster vor dem Büro, danach „${danach}“`, [...f, ...W.fehler]);
    await W.ctx.close();
  }
});
await fall("B10", async () => {
  const W = await welt(), p = await W.seite("buero.html" + linkTeil(W, KONTO.leitung)), f = [await bis(p, "neuPasswort")];
  await p.reload(); f.push(await bis(p, "neuPasswort"));
  await p.goto(basis + "buero.html#kalender"); await p.reload(); f.push(await bis(p, "neuPasswort"));
  await p.click("#neuPasswort [data-abmelden]"); f.push(await bis(p, "login", 9000));
  await bueroAnmelden(p, KONTO.leitung); f.push(await bis(p, "app")); await p.reload(); f.push(await bis(p, "app"));
  pruefe("B10", "Neuladen führt nicht am neuen Passwort vorbei; wer sich mit dem alten Passwort anmeldet, wird nicht mehr gefragt", f);
  await W.ctx.close();
});
await fall("B11", async () => {
  const W = await welt(), p = await W.seite("buero.html"); await bis(p, "login");
  // Link in den schon offenen Büro-Tab eingefügt (kein Seitenwechsel für den Browser), dann noch einmal ganz normal geöffnet
  const teil = linkTeil(W, KONTO.leitung); await p.evaluate((h) => { location.hash = h; }, teil); const f = [await bis(p, "neuPasswort")];
  const q = await W.seite("buero.html" + linkTeil(W, KONTO.leitung)); f.push(await bis(q, "neuPasswort"));
  const spur = (x) => x.evaluate(() => [location.href, JSON.stringify(history.state), ...navigation.entries().map((e) => e.url), ...buVerlauf.map((e) => e.hash), JSON.stringify(sessionStorage)].filter((u) => /access_token|refresh_token/.test(u || "")));
  f.push(...(await spur(q)).map(() => "Schlüssel in Adresse oder Verlauf"));
  await neuesPasswort(q, "neues-pw-1"); f.push(await bis(q, "app")); await q.click('#nav a[href="#kalender"]'); await q.goBack(); await q.waitForTimeout(400);
  f.push(...(await spur(q)).map(() => "Schlüssel nach „Zurück“ wieder da"), await bis(q, "app"));
  pruefe("B11", "der Zugangsschlüssel aus dem Link steht nirgends in Adresse oder Verlauf, auch nicht nach „Zurück“", [...f, ...W.fehler]);
  await W.ctx.close();
});
await fall("B12", async () => {
  const W = await welt(), sitzung = JSON.stringify(W.neueSitzung(KONTO.leitung)); await W.speicher({ [NEU]: sitzung });
  const p = await W.seite("buero.html#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&sb=");
  const f = [await bis(p, "login"), soll((await text(p, "#loginFehler")) === LINK_SATZ, await text(p, "#loginFehler")), soll((await ls(p))[NEU] === sitzung, "vorhandene Sitzung verändert")];
  await p.reload(); f.push(await bis(p, "app"));
  pruefe("B12", "abgelaufener Link: Satz und Anmeldung, eine vorhandene Sitzung bleibt (Neuladen führt hinein)", f);
  const q = await W.seite("buero.html#access_token=" + b64({}) + "." + b64({ sub: "ad-1", exp: 9999999999 }) + ".x&refresh_token=weg&type=recovery");
  pruefe("B12", "gefälschter oder ungültiger Schlüssel: gleicher Satz, kein Merker", [await bis(q, "login"), soll((await text(q, "#loginFehler")) === LINK_SATZ, await text(q, "#loginFehler")), soll(!(await ls(q))[PW], "Merker blieb liegen")]);
  // Keine falsche Erkennung: Büro-Adressen mit dem Wort „error“ oder einem Schlüssel hinter „?“
  for (const h of ["#akte?id=error=1", "#schueler?q=a&access_token=1&refresh_token=2"]) { const r = await W.seite("buero.html" + h); pruefe("B12", `„${h}“ ist kein Passwort-Link`, [await bis(r, "app"), soll((await r.evaluate(() => location.hash)) !== "", "Adresse geleert")]); await r.close(); }
  await W.ctx.close();
});
await fall("B13", async () => {
  const W = await welt(), p = await W.seite("buero.html" + linkTeil(W, KONTO.leitung)); await bis(p, "neuPasswort");
  const m = async () => text(p, "#npwFehler");
  await neuesPasswort(p, "12345"); pruefe("B13", "5 Zeichen", soll((await m()) === "Mindestens 6 Zeichen", await m()));
  await neuesPasswort(p, "123456", "123457"); pruefe("B13", "ungleich", soll((await m()) === "Passwörter stimmen nicht überein", await m()));
  pruefe("B13", "bis hier ging nichts an den Server", soll(!W.log.some((x) => x.m === "PUT"), "PUT gesendet"));
  W.pwFehler = [422, { error_code: "same_password", msg: "New password should be different from the old password." }]; await neuesPasswort(p, "test1234"); await wartAuf(m);
  pruefe("B13", "gleiches Passwort wie vorher: Meldung, Fenster bleibt, Merker bleibt", [soll((await m()) === "Passwort nicht gespeichert: Das neue Passwort muss anders sein als das alte.", await m()), await bis(p, "neuPasswort", 0), soll((await ls(p))[PW], "Merker weg")]);
  await p.check("#npwZeig"); pruefe("B13", "„Passwort anzeigen“ zeigt beide Felder", soll((await p.getAttribute("#npwNeu", "type")) === "text" && (await p.getAttribute("#npwWdh", "type")) === "text", "Felder noch verdeckt"));
  W.pwFehler = null; await neuesPasswort(p, "neues-pw-1"); pruefe("B13", "Erfolg: Büro offen mit Hinweis", [await bis(p, "app"), soll((await text(p, "#toast")) === "Dein neues Passwort ist gespeichert.", await text(p, "#toast"))]);
  await W.ctx.close();
  const V = await welt(), q = await V.seite("buero.html" + linkTeil(V, KONTO.leitung)); await bis(q, "neuPasswort"); V.sitzungen = {};
  await neuesPasswort(q, "neues-pw-1"); const f = [await bis(q, "login"), soll((await text(q, "#loginFehler")) === LINK_SATZ, await text(q, "#loginFehler"))], s = await ls(q);
  pruefe("B13", "Sitzung inzwischen ungültig: zurück zur Anmeldung, nichts bleibt liegen", [...f, soll(!s[NEU] && !s[PW], "Rest im Speicher")]);
  await V.ctx.close();
});
await fall("B14", async () => {
  const W = await welt(), t = W.t.kalender_termine.find((x) => !x.geloescht), p = await W.seite("buero.html#termin=" + t.id), f = [await bis(p, "login")];
  await bueroAnmelden(p, KONTO.leitung); f.push(await bis(p, "app"));
  const offen = await wartAuf(() => p.evaluate(() => !!document.querySelector("dialog[open]")), 9000);
  pruefe("B14", "Termin-Link ohne Anmeldung: nach dem Anmelden öffnet sich der Termin", [...f, soll(offen, "kein Termin-Fenster"), ...W.fehler]);
  const q = await W.seite("buero.html#kalender"); pruefe("B14", "Lesezeichen auf einen Bereich gilt weiter", [await bis(q, "app"), soll(/Kalender/.test(await text(q, "#titel")), await text(q, "#titel"))]);
  await W.ctx.close();
});

/* ---------- Nutzungsbedingungen ---------- */
const agbBisUnten = (p) => p.evaluate(() => { const b = document.getElementById("agbText"); b.scrollTop = b.scrollHeight; });
await fall("B15", async () => {
  for (const id of [KONTO.buero, KONTO.leitung]) {
    const W = await welt(); W.profil(id).agb_akzeptiert_version = null; await W.speicher({ [NEU]: JSON.stringify(W.neueSitzung(id)) });
    const p = await W.seite("buero.html"), f = [await bis(p, "agb")], zu = () => p.isDisabled("#agbKnopf");
    f.push(soll(await zu(), "Knopf sofort frei"), soll((await text(p, "#agbTipp")) === "Bitte bis zum Ende scrollen." && (await p.isVisible("#agbTipp")), "Tipp fehlt"));
    await p.check("#agbHaken"); f.push(soll(await zu(), "Knopf ohne Scrollen frei"));
    await p.uncheck("#agbHaken"); await agbBisUnten(p); await p.waitForTimeout(200); f.push(soll(await zu(), "Knopf ohne Haken frei"), soll(await p.isHidden("#agbTipp"), "Tipp bleibt"));
    await p.check("#agbHaken"); f.push(soll(!(await zu()), "Knopf bleibt zu"));
    pruefe("B15", `[${OBEN[id]}] „Bestätigen“ erst nach Scrollen und Haken`, f);
    for (const [was, wert] of [["Datenbank-Fehler", "fehler"], ["keine Zeile geändert", "leer"]]) {
      W.patch = wert; await p.click("#agbKnopf"); await wartAuf(() => text(p, "#agbFehler"));
      pruefe("B15", `[${OBEN[id]}] ${was}: Fenster bleibt, Knopf wieder frei`, [soll((await text(p, "#agbFehler")) === "Nicht gespeichert. Bitte Internet prüfen und noch einmal auf „Bestätigen & weiter“ tippen.", await text(p, "#agbFehler")), await bis(p, "agb", 0), soll(!(await zu()), "Knopf gesperrt"), soll(W.profil(id).agb_akzeptiert_version == null, "Version gesetzt")]);
    }
    W.patch = null; await p.click("#agbKnopf"); const g = [await bis(p, "app"), soll(W.profil(id).agb_akzeptiert_version === "1.0" && W.profil(id).agb_akzeptiert_am, "nicht gespeichert")];
    if (id === KONTO.buero) g.push(soll(await wartAuf(() => p.isVisible("#wer")), "keine PIN-Auswahl"));
    pruefe("B15", `[${OBEN[id]}] bestätigt: Büro öffnet${id === KONTO.buero ? ", mit PIN-Auswahl" : ""}`, [...g, ...W.fehler]);
    if (id === KONTO.leitung) {
      await p.evaluate(() => { location.hash = "#einstellungen?thema=nutzung"; }); await p.waitForSelector("#esAgbStand");
      const h = new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" });
      await p.click(".es-agb summary");
      pruefe("B15", "Einstellungen › Nutzungsbedingungen: Stand und Text", [soll((await text(p, "#esAgbStand")) === `Bestätigt am ${h}, Version 1.0`, await text(p, "#esAgbStand")), soll(/§17/.test(await text(p, ".es-agb .agb-text")), "Text fehlt")]);
    }
    await W.ctx.close();
  }
});
await fall("B16", async () => {
  for (const [version, erwartet] of [[null, "hinweis:Keine Verbindung"], ["1.0", "app"], ["0.9", "app"]]) {
    const W = await welt(); W.profil(KONTO.leitung).agb_akzeptiert_version = version; await W.speicher({ [NEU]: JSON.stringify(W.neueSitzung(KONTO.leitung)) });
    await W.ctx.route("**/nutzungsbedingungen.js", (r) => r.abort());
    const p = await W.seite("buero.html");
    pruefe("B16", `Text der Nutzungsbedingungen nicht ladbar, bestätigt: ${version || "nie"} → ${erwartet}`, [await bis(p, erwartet, 12000), ...W.fehler]);
    if (!version) { await W.ctx.unroute("**/nutzungsbedingungen.js"); await p.click('#hinweisKnoepfe button:has-text("Neu laden")'); pruefe("B16", "„Neu laden“ mit Netz: Fenster zum Bestätigen", await bis(p, "agb")); }
    await W.ctx.close();
  }
});

/* ---------- Alte gemeinsame Anmeldung: aufräumen und umziehen ---------- */
await fall("B17", async () => {
  for (const [was, imAlten, imBuero, bleibt] of [["Büro, dasselbe Konto", KONTO.buero, KONTO.buero, false], ["Büro, in der App ist jemand anders", KONTO.fahrlehrer, KONTO.buero, true], ["Leitung", KONTO.leitung, KONTO.leitung, true], ["Super-Admin", KONTO.super, KONTO.super, true]]) {
    const W = await welt(); await W.speicher({ [ALT]: JSON.stringify(W.neueSitzung(imAlten, { amr: [{ method: "otp", timestamp: 1 }] })) }); // über einen Link angemeldet: zieht nicht um
    const p = await W.seite("buero.html"), f = [await bis(p, "login")]; await bueroAnmelden(p, imBuero); f.push(await bis(p, "app")); const s = await ls(p);
    f.push(soll(!!s[ALT] === bleibt, bleibt ? "App-Sitzung gelöscht" : "alte Sitzung blieb liegen"), soll(s[UM] === "1", "Merker fehlt"));
    if (!bleibt) { const wieder = JSON.stringify(W.neueSitzung(imAlten)); await p.evaluate(([k, v]) => localStorage.setItem(k, v), [ALT, wieder]); await p.reload(); await bis(p, "app"); f.push(soll((await ls(p))[ALT] === wieder, "spätere App-Anmeldung gelöscht")); }
    pruefe("B17", `[${was}] nach Anmeldung von Hand ${bleibt ? "bleibt die App-Sitzung" : "ist die alte Sitzung weg, aber nur einmal"}`, f);
    await W.ctx.close();
  }
});
const nieDoppelt = (s) => soll(!(s[ALT] && s[NEU] && JSON.parse(s[ALT]).refresh_token === JSON.parse(s[NEU]).refresh_token), "dieselbe Sitzung unter beiden Namen");
await fall("B20", async () => {
  for (const ablauf of [3600, -60]) {
    const W = await welt(); await W.speicher({ [ALT]: JSON.stringify(W.neueSitzung(KONTO.buero, { ablauf })) });
    const p = await W.seite("buero.html"), f = [await bis(p, "app")], s = await ls(p);
    f.push(nieDoppelt(s), soll(s[NEU] && !s[ALT] && s[UM] === "1", "nicht umgezogen: " + Object.keys(s).join()), soll(W.zahl("/auth/v1/token") === (ablauf < 0 ? 1 : 0), W.zahl("/auth/v1/token") + " Erneuerungen"));
    pruefe("B20", `[Büro${ablauf < 0 ? ", Schlüssel abgelaufen" : ""}] Anmeldung zieht um, niemand muss sich neu anmelden`, [...f, ...W.fehler]);
    if (ablauf > 0) {
      await p.evaluate(() => abmelden()).catch(() => {}); await bis(p, "login", 9000);
      await p.evaluate(([k, v]) => localStorage.setItem(k, v), [ALT, JSON.stringify(W.neueSitzung(KONTO.buero))]);
      await p.reload(); pruefe("B20", "danach nie wieder: eine spätere App-Anmeldung öffnet das Büro nicht", [await bis(p, "login"), soll((await ls(p))[ALT], "App-Sitzung weg")]);
    }
    await W.ctx.close();
  }
  // Zwei Büro-Tabs starten gleichzeitig: einer zieht um, beide sind drin (mehrmals, weil es auf den Augenblick ankommt)
  const f = [];
  for (let n = 0; n < 5; n++) {
    const W = await welt(); await W.speicher({ [ALT]: JSON.stringify(W.neueSitzung(KONTO.buero, { ablauf: n % 2 ? 3600 : -60 })) });
    const [a, b] = await Promise.all([W.seite("buero.html"), W.seite("buero.html")]); f.push(await bis(a, "app"), await bis(b, "app"), nieDoppelt(await ls(a))); await W.ctx.close();
  }
  // Ganz sicher derselbe Augenblick: Der andere Tab zieht um, während dieser noch auf die Rolle wartet
  const W = await welt(); await W.speicher({ [ALT]: JSON.stringify(W.neueSitzung(KONTO.buero)) }); let los; const halt = new Promise((r) => { los = r; });
  await W.ctx.route(/\/rest\/v1\/profiles/, async (r) => { await halt; return r.fallback(); }); const p = await W.seite("buero.html"); await wartAuf(async () => false, 600);
  await p.evaluate(([a, n, u]) => { localStorage.setItem(n, localStorage.getItem(a)); localStorage.removeItem(a); localStorage.setItem(u, "1"); }, [ALT, NEU, UM]); los(); f.push(await bis(p, "app")); await W.ctx.close();
  pruefe("B20", "zwei Büro-Tabs zugleich: beide im Büro", f);
});
await fall("B21", async () => {
  const otp = { amr: [{ method: "otp", timestamp: 1 }] };
  for (const [was, id, opt, extra, erwartet] of [["Leitung", KONTO.leitung, {}, {}, "login"], ["Leitung fährt selbst", KONTO.leitungFaehrt, {}, {}, "login"], ["Super-Admin", KONTO.super, {}, {}, "login"], ["Fahrlehrer", KONTO.fahrlehrer, {}, {}, "login"], ["Büro, über einen Link angemeldet", KONTO.buero, otp, {}, "login"], ["Büro, Weg der Anmeldung unbekannt", KONTO.buero, { amr: null }, {}, "login"],
    ["Büro, Speicher voll", KONTO.buero, {}, { vor: () => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === "kompass-buero-anmeldung") throw new DOMException("voll", "QuotaExceededError"); return o.call(this, k, v); }; } }, "login"],
    ["Büro, Netz weg", KONTO.buero, {}, { netz: false }, "hinweis:Keine Verbindung"], ["Büro, Erneuerungs-Schlüssel ungültig", KONTO.buero, { ablauf: -60 }, { ungueltig: true }, "login"]]) {
    const W = await welt({ vor: extra.vor }), alt = JSON.stringify(W.neueSitzung(id, opt)); if (extra.ungueltig) W.sitzungen = {}; if (extra.netz === false) W.profilNetz = false;
    await W.speicher({ [ALT]: alt }); const p = await W.seite("buero.html"), f = [await bis(p, erwartet)]; const s = await ls(p);
    pruefe("B21", `[${was}] zieht nicht um`, [...f, nieDoppelt(s), soll(!s[NEU], "Büro-Sitzung angelegt"), soll(extra.ungueltig || s[ALT] === alt, "alte Sitzung verändert"), soll(!s[UM], "Merker gesetzt")]);
    if (extra.netz === false) { W.profilNetz = true; await p.click('#hinweisKnoepfe button:has-text("Neu laden")'); pruefe("B21", "[Büro, Netz wieder da] beim nächsten Start klappt der Umzug", [await bis(p, "app"), nieDoppelt(await ls(p))]); }
    await W.ctx.close();
  }
});
await fall("B22", async () => {
  const W = await welt(), p = await W.seite("buero.html" + linkTeil(W, KONTO.leitung)), f = [await bis(p, "neuPasswort")]; await p.close();
  const q = await W.seite("buero.html"); pruefe("B22", "Tab zu, Büro neu geöffnet: wieder das Passwort-Fenster", [...f, await bis(q, "neuPasswort")]);
  for (const [was, m] of [["25 Stunden alt", (x) => JSON.stringify({ id: x.id, t: Date.now() - 25 * 3600e3 })], ["unlesbar", () => "kaputt"], ["ohne Zeit", (x) => JSON.stringify({ id: x.id })]]) {
    const V = await welt(); await V.speicher({ [NEU]: JSON.stringify(V.neueSitzung(KONTO.leitung)), [PW]: m({ id: KONTO.leitung }) });
    const r = await V.seite("buero.html"), g = [await bis(r, "login"), soll((await text(r, "#loginFehler")) === LINK_SATZ, await text(r, "#loginFehler"))], s = await ls(r);
    pruefe("B22", `Merker ${was}: Anmeldung, nie ins Büro`, [...g, soll(!s[NEU] && !s[PW], "Rest im Speicher")]); await V.ctx.close();
  }
  await W.ctx.close();
  const X = await welt(); await X.speicher({ [NEU]: JSON.stringify(X.neueSitzung(KONTO.leitung)), [PW]: JSON.stringify({ id: "jemand-anders", t: Date.now() }) });
  const y = await X.seite("buero.html"); pruefe("B22", "Merker eines anderen Kontos hält niemanden auf", await bis(y, "app")); await X.ctx.close();
  // Link geöffnet, aber nie eingelöst (Netz weg): Wer sein Passwort kennt und sich normal anmeldet, wird nicht nach einem neuen gefragt
  const A = await welt(); await A.speicher({ [PW]: JSON.stringify({ id: KONTO.leitung, t: Date.now() }) });
  const z = await A.seite("buero.html"); await bueroAnmelden(z, KONTO.leitung); const h = [await bis(z, "app")]; await z.reload();
  pruefe("B22", "liegen gebliebener Merker: normale Anmeldung räumt ihn weg", [...h, await bis(z, "app"), soll(!(await ls(z))[PW], "Merker noch da")]); await A.ctx.close();
  // Netz weg genau beim Einlösen: Der Merker steht schon, bevor es eine Sitzung gibt
  const N = await welt(), teil = linkTeil(N, KONTO.leitung); N.netz = false; const n = await N.seite("buero.html" + teil);
  const g = [await bis(n, "hinweis:Keine Verbindung"), soll((await text(n, "#hinweisText")) === "Der Link konnte nicht geprüft werden. Bitte Internet prüfen.", await text(n, "#hinweisText")), soll((await n.$$("#hinweisKnoepfe button")).length === 1, "mehr als ein Knopf"), soll((await ls(n))[PW], "Merker fehlt")];
  const m = await N.seite("buero.html"); g.push(await bis(m, "login")); await m.close();
  N.netz = true; await n.click("#pwNochmal"); g.push(await bis(n, "neuPasswort"));
  pruefe("B22", "ohne Netz: „Nochmal versuchen“ geht, ein neuer Tab kommt nicht ins Büro", g); await N.ctx.close();
});
await fall("B23", async () => {
  const W = await welt(), werte = { [NEU]: JSON.stringify(W.neueSitzung(KONTO.leitung)), [ALT]: JSON.stringify(W.neueSitzung(KONTO.buero)), [PW]: JSON.stringify({ id: "x", t: 1 }) };
  await W.speicher(werte); const p = await W.seite("buero.html?vorfuehrung"); const f = [await bis(p, "app")];
  await p.evaluate(() => abmelden()).catch(() => {}); await p.waitForTimeout(1500); const s = await ls(p);
  pruefe("B23", "Vorführung öffnen und dort abmelden lässt die echten Anmeldungen unberührt", [...f, ...Object.keys(werte).map((k) => soll(s[k] === werte[k], k + " verändert")), soll(!s[UM], "Merker gesetzt"), soll(!W.log.length, "Anfrage an die Datenbank")]);
  await W.ctx.close();
});
await fall("B24", async () => {
  const W = await welt(), alt = JSON.stringify(W.neueSitzung(KONTO.leitung, { ablauf: -60 })); await W.speicher({ [NEU]: alt }); W.netz = false;
  const p = await W.seite("buero.html"), f = [await bis(p, "hinweis:Keine Verbindung", 11500), soll((await text(p, "#hinweisText")) === "Bitte Internet prüfen und die Seite neu laden.", await text(p, "#hinweisText"))];
  await p.waitForTimeout(25000); f.push(await bis(p, "hinweis:Keine Verbindung", 0), soll((await ls(p))[NEU], "Sitzung weg"));
  W.netz = true; await p.click('#hinweisKnoepfe button:has-text("Neu laden")'); f.push(await bis(p, "app"));
  pruefe("B24", "ohne Netz mit abgelaufenem Schlüssel: nach höchstens 10 Sekunden „Keine Verbindung“, nie die Anmeldung, danach geht es weiter", f);
  await W.ctx.close();
});
await fall("B26", async () => {
  const W = await welt(); await W.speicher({ [NEU]: JSON.stringify(W.neueSitzung(KONTO.leitung)) });
  const a = await W.seite("buero.html"), b = await W.seite("buero.html"), f = [await bis(a, "app"), await bis(b, "app")];
  await b.evaluate(() => { window.__alt = true; }); await a.click("#abmelden");
  await wartAuf(() => b.evaluate(() => !window.__alt)); f.push(await bis(b, "login"), await bis(a, "login"));
  pruefe("B26", "Abmelden in einem Büro-Tab: der zweite steht nicht mit altem Stand da", f); await W.ctx.close();
});

/* ---------- Service Worker ---------- */
const swBereit = async (p) => { await p.evaluate(() => navigator.serviceWorker.ready.then(() => true)); await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {}); };
await fall("B18", async () => {
  for (const besucht of [true, false]) {
    const W = await welt({ sw: true }), a = await W.seite("index.html"); await swBereit(a); await a.waitForTimeout(1500);
    if (besucht) { const b = await W.seite("buero.html"); await b.waitForTimeout(1500); await b.close(); }
    serverAus = true; const p = await W.ctx.newPage(); const da = await p.goto(basis + "buero.html").then(() => true).catch(() => false); await p.waitForTimeout(800);
    const r = da ? await p.evaluate(() => ({ app: !!document.getElementById("loginOverlay"), titel: document.title, text: document.body.innerText.slice(0, 200) })) : { app: false, text: "(Fehlerseite des Browsers)" };
    serverAus = false;
    pruefe("B18", `ohne Internet unter der Büro-Adresse (${besucht ? "Büro schon einmal geöffnet" : "noch nie geöffnet"}): nie die App`, [soll(!r.app, "die App erscheint"), soll(besucht || /Keine Internetverbindung/.test(r.text), "zu sehen: " + r.text)]);
    await W.ctx.close();
  }
});
await fall("B25", async () => {
  const W = await welt({ sw: true }), a = await W.seite("index.html"); await swBereit(a); await a.waitForTimeout(1000); await a.close();
  for (const pfad of ["index.html", "buero.html"]) { const p = await W.seite(pfad + linkTeil(W, KONTO.leitung)); await p.waitForTimeout(2000); await p.close(); }
  const p = await W.seite("buero.html"); await p.waitForTimeout(500);
  const alle = await p.evaluate(async () => { const l = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) l.push(r.url); return l; });
  pruefe("B25", "kein Zugangsschlüssel im Zwischenspeicher des Browsers", [soll(alle.length > 5, "Zwischenspeicher leer, Test ohne Aussage"), ...alle.filter((u) => /#.|access_token/.test(u)).map((u) => "gespeichert: " + u.slice(0, 60))]);
  await W.ctx.close();
});

/* ---------- Aussehen ---------- */
await fall("B19", async () => {
  for (const [breite, hoehe] of [[360, 740], [412, 860], [1280, 800]]) for (const dunkel of [false, true]) {
    const W = await welt({ breite, hoehe, dunkel }); W.profil("agb-1").agb_akzeptiert_version = null;
    const mass = (p) => p.evaluate(() => {
      const f = []; if (document.documentElement.scrollWidth > innerWidth) f.push("wischt seitlich");
      for (const e of document.querySelectorAll("button, a, input:not([type=checkbox]), label.login-zeig")) { const b = e.getBoundingClientRect(); if (!b.width || !b.height || e.closest("[hidden]")) continue; if (b.height < 43.5) f.push(`„${(e.textContent || e.id).trim().slice(0, 25)}“ nur ${Math.round(b.height)} px`); if (b.right > innerWidth + 1 || b.left < -1) f.push(`„${(e.textContent || e.id).trim().slice(0, 25)}“ ragt hinaus`); }
      return f;
    });
    const p = await W.seite("buero.html"); await bis(p, "login"); const f = (await mass(p)).map((x) => "Anmeldung: " + x);
    await p.goto(basis + "vendor/"); await p.goto(basis + "buero.html" + linkTeil(W, KONTO.fahrlehrer)); await bis(p, "neuPasswort"); f.push(...(await mass(p)).map((x) => "Passwort: " + x));
    if (process.env.BILDER) await p.screenshot({ path: join(process.env.BILDER, `pw-${breite}-${dunkel ? "dunkel" : "hell"}.png`) });
    await neuesPasswort(p, "neues-pw-1"); await bis(p, "hinweis:Kein Zugang"); f.push(...(await mass(p)).map((x) => "Kein Zugang: " + x));
    if (process.env.BILDER) await p.screenshot({ path: join(process.env.BILDER, `kein-${breite}-${dunkel ? "dunkel" : "hell"}.png`) });
    await p.click("[data-abmelden]"); await bis(p, "login", 9000); if (process.env.BILDER) await p.screenshot({ path: join(process.env.BILDER, `login-${breite}-${dunkel ? "dunkel" : "hell"}.png`) });
    await bueroAnmelden(p, "agb-1"); await bis(p, "agb"); f.push(...(await mass(p)).map((x) => "AGB: " + x));
    if (process.env.BILDER) await p.screenshot({ path: join(process.env.BILDER, `agb-${breite}-${dunkel ? "dunkel" : "hell"}.png`) });
    pruefe("B19", `${breite} px ${dunkel ? "dunkel" : "hell"}: Anmeldung, Passwort, „Kein Zugang“, Nutzungsbedingungen passen aufs Bild, Tippflächen ≥ 44 px`, [...f, ...W.fehler]);
    await W.ctx.close();
  }
});

/* ---------- Funde des Prüf-Teams (25.12.2026) ---------- */
const putVon = (W) => W.log.filter((x) => x.m === "PUT" && x.pfad === "/auth/v1/user").map((x) => x.wer);
await fall("B27", async () => {
  // Zwei Konten in zwei Tabs: Das Fenster „Für: Büro“ darf nie das Passwort der inzwischen angemeldeten Leitung ändern
  const W = await welt(); await W.speicher({ [NEU]: JSON.stringify(W.neueSitzung(KONTO.leitung)), [UM]: "1" });
  const zwei = await W.seite("buero.html"), f = [await bis(zwei, "app")], eins = await W.seite("buero.html" + linkTeil(W, KONTO.buero)); f.push(await bis(eins, "neuPasswort"), await bis(zwei, "neuPasswort"));
  await zwei.click("#neuPasswort [data-abmelden]"); f.push(await bis(zwei, "login")); await bueroAnmelden(zwei, KONTO.leitung); f.push(await bis(zwei, "app"), await bis(eins, "login"));
  pruefe("B27", "anderes Konto im zweiten Tab: Das offene Passwort-Fenster verschwindet, kein Passwort wird geändert", [...f, soll(!putVon(W).length, "Passwort geändert")]);
  await W.ctx.close();
  // Dasselbe, wenn der Browser den Wechsel im anderen Tab (noch) nicht gemeldet hat: Die Prüfung beim Speichern greift
  const V = await welt(), p = await V.seite("buero.html" + linkTeil(V, KONTO.buero)), g = [await bis(p, "neuPasswort")];
  await p.evaluate(([k, w]) => localStorage.setItem(k, w), [NEU, JSON.stringify(V.neueSitzung(KONTO.leitung))]); // im selben Tab geschrieben: kein storage-Ereignis
  await neuesPasswort(p, "buero-neu-1"); g.push(await bis(p, "app"));
  pruefe("B27", "Speichern prüft das Konto noch einmal: kein Passwort geändert, die Seite lädt mit dem richtigen Konto neu", [...g, soll(!putVon(V).length && !Object.keys(V.passwort).length, "Passwort geändert für " + putVon(V)), soll((await p.evaluate(() => S.user && S.user.id)) === KONTO.leitung, "falsches Konto")]);
  await V.ctx.close();
  // App: gleiches Fenster, gleiche Regel
  const A = await welt(), a = await A.seite("index.html" + linkTeil(A, KONTO.leitungFaehrt)); const h = [soll(await a.waitForSelector("#npwSave", { timeout: 12000 }).then(() => true).catch(() => false), "kein Passwort-Fenster in der App")];
  await a.waitForTimeout(500); await a.evaluate(([k, w]) => localStorage.setItem(k, w), [ALT, JSON.stringify(A.neueSitzung(KONTO.leitung))]);
  await a.fill("#npwNeu", "app-neu-1"); await a.fill("#npwWdh", "app-neu-1"); await a.evaluate(() => document.getElementById("npwSave").click()); await a.waitForTimeout(1500);
  pruefe("B27", "[App] anderes Konto inzwischen angemeldet: Passwort wird nicht geändert", [...h, soll(!putVon(A).length, "Passwort geändert für " + putVon(A))]); await A.ctx.close();
});
await fall("B28", async () => {
  // Alte gemeinsame Anmeldung liegt noch da, das Büro wird zuerst über einen Passwort-Link geöffnet: „Abmelden“ heißt abgemeldet
  const W = await welt(); await W.speicher({ [ALT]: JSON.stringify(W.neueSitzung(KONTO.buero)) });
  const p = await W.seite("buero.html" + linkTeil(W, KONTO.buero)), f = [await bis(p, "neuPasswort")];
  await p.click("#neuPasswort [data-abmelden]"); await wartAuf(async () => !(await ls(p))[NEU]); await p.waitForTimeout(1500);
  pruefe("B28", "Abmelden im Passwort-Fenster führt zur Anmeldung, nicht über die alte Anmeldung ins Büro", [...f, await bis(p, "login")]); await W.ctx.close();
});
await fall("B29", async () => {
  // Link ohne Netz geöffnet, dann neu geladen
  const W = await welt(), teil = linkTeil(W, KONTO.leitung); W.netz = false; const p = await W.seite("buero.html" + teil), f = [await bis(p, "hinweis:Keine Verbindung")];
  W.netz = true; await p.reload(); f.push(await bis(p, "login"), soll((await text(p, "#loginFehler")) === LINK_SATZ, "Satz: " + (await text(p, "#loginFehler"))), soll(!(await ls(p))[PW], "Merker noch da"));
  await p.reload(); f.push(await bis(p, "login"), soll((await text(p, "#loginFehler")) === "", "Satz kommt noch einmal"));
  pruefe("B29", "Link ohne Netz geöffnet und neu geladen: einmal der Satz, warum es nicht weitergeht", f); await W.ctx.close();
});
await fall("B30", async () => {
  // Ein alter, ungültiger Link hebt die Pflicht zum neuen Passwort nicht auf
  const W = await welt(), p = await W.seite("buero.html" + linkTeil(W, KONTO.buero)), f = [await bis(p, "neuPasswort")]; await p.close();
  const q = await W.seite("buero.html" + `#access_token=${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: KONTO.buero, exp: 1000, aud: "authenticated", role: "authenticated" })}.${b64({ x: 1 })}&refresh_token=rt-verbraucht&type=recovery`);
  f.push(await bis(q, "login"), soll((await text(q, "#loginFehler")) === LINK_SATZ, await text(q, "#loginFehler"))); await q.reload();
  pruefe("B30", "danach neu geladen: wieder das Passwort-Fenster, nicht das Büro", [...f, await bis(q, "neuPasswort")]); await W.ctx.close();
});
await fall("B31", async () => {
  const W = await welt(), p = await W.seite("buero.html"), f = [await bis(p, "login")];
  await p.evaluate(() => { let g = 1 << 20, i = 0; while (g > 8) { try { localStorage.setItem("voll" + i++, "x".repeat(g)); } catch (e) { g = g >> 1; } } });
  await bueroAnmelden(p, KONTO.leitung); await wartAuf(async () => (await text(p, "#loginFehler")) || null);
  pruefe("B31", "Speicher des Browsers voll: Meldung statt ewig „Anmelden …“", [...f, soll((await text(p, "#loginFehler")) === "Der Speicher dieses Browsers ist voll. Bitte das Büro in einem anderen Browser öffnen.", "Meldung: " + (await text(p, "#loginFehler"))), soll(!(await p.isDisabled("#loginKnopf")) && (await text(p, "#loginKnopf")) === "Anmelden", "Knopf gesperrt")]);
  await W.ctx.close();
});
await fall("B32", async () => {
  // Text in einem Fenster, das hinter der PIN-Sperre versteckt ist; im zweiten Tab wird abgemeldet
  const W = await welt(); await W.speicher({ [NEU]: JSON.stringify(W.neueSitzung(KONTO.leitung)), [UM]: "1" });
  const a = await W.seite("buero.html"), f = [await bis(a, "app")]; await a.waitForTimeout(1200);
  await a.evaluate(() => { oeffneDialog("Notiz", '<label>Text<textarea id="tt"></textarea></label>', async () => true); }); await a.click("#tt"); await a.fill("#tt", "Langer Text"); await a.evaluate(() => parkeFenster());
  const b = await W.seite("buero.html"); f.push(await bis(b, "app")); await b.click("#abmelden"); f.push(await bis(b, "login", 9000)); await wartAuf(async () => a.fenster.length > 0, 5000);
  pruefe("B32", "Abmelden im zweiten Tab: Vor dem Verlust versteckter Eingaben fragt der Browser nach", [...f, soll(a.fenster.includes("beforeunload"), "keine Rückfrage: " + a.fenster)]); await W.ctx.close();
});
await fall("B33", async () => {
  for (const [breite, hoehe] of [[360, 740], [1366, 650]]) {
    const W = await welt({ breite, hoehe }); await W.speicher({ [ALT]: JSON.stringify(W.neueSitzung(KONTO.leitung)) });
    const p = await W.seite("buero.html#error=access_denied&error_code=otp_expired&error_description=x"), f = [await bis(p, "login")]; await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const b = document.getElementById("loginFehler").getBoundingClientRect(); return { oben: b.top, unten: b.bottom, hoehe: innerHeight }; });
    pruefe("B33", `[${breite}x${hoehe}] abgelaufener Link: Der Satz dazu ist ohne Scrollen zu sehen`, [...f, soll(r.oben >= 0 && r.unten <= r.hoehe, JSON.stringify(r))]); await W.ctx.close();
  }
});
await fall("B34", async () => {
  // App, Fahrschul-Ansicht: eben geändert (oder Speichern gescheitert) und die Seite sofort verlassen
  const start = async () => { const W = await welt(); await W.speicher({ [ALT]: JSON.stringify(W.neueSitzung(KONTO.leitung)), "serband-data-owner": KONTO.leitung }); const a = await W.seite("index.html"); const da = await wartAuf(() => a.evaluate(() => !!_fsAgg && !!_fsBaseline), 15000); await a.mouse.click(5, 5); return [W, a, soll(da, "Fahrschul-Ansicht nicht da")]; };
  const aendere = (a) => a.evaluate(() => { const s = DB.students.find((x) => !/Lösch/.test(x.name)); s.telefon = "0170 000111"; save(); return s.id; });
  const [W, a, f] = await start(); await aendere(a); await a.waitForTimeout(300); await a.goto(basis + "buero.html").catch(() => {});
  pruefe("B34", "[App] Änderung noch nicht gespeichert: Beim Verlassen fragt der Browser nach", [f, soll(a.fenster.includes("beforeunload"), "keine Rückfrage")]); await W.ctx.close();
  const [V, b, g] = await start(), id = await aendere(b); const da = await wartAuf(async () => V.t.schueler.find((x) => x.id === id).telefon === "0170 000111", 9000); await b.waitForTimeout(1500); await b.goto(basis + "buero.html").catch(() => {});
  pruefe("B34", "[App] alles gespeichert: keine Rückfrage", [g, soll(da, "nicht gespeichert"), soll(!b.fenster.length, "Rückfrage: " + b.fenster)]); await V.ctx.close();
  const [X, c, h] = await start(); await aendere(c); await c.evaluate(() => { doLogout({ ohneFrage: true }); }).catch(() => {}); await wartAuf(() => appAnmeldung(c), 15000);
  pruefe("B34", "[App] Abmelden: keine doppelte Rückfrage des Browsers", [h, soll(!c.fenster.includes("beforeunload"), "Rückfrage: " + c.fenster)]); await X.ctx.close();
});
await fall("B35", async () => {
  // App in zwei Fenstern: Fenster A (Fahrschul-Ansicht, noch nicht gespeichert) kommt zurück, die Rückfrage des Browsers wird abgebrochen.
  // A darf danach nichts speichern, sonst überschreibt es den neuen Stand aus Fenster B.
  const id = KONTO.leitungFaehrt, W = await welt(); await W.speicher({ [ALT]: JSON.stringify(W.neueSitzung(id)), "serband-data-owner": id, [UM]: "1" });
  const a = await W.seite("index.html"), f = [soll(await wartAuf(() => appKonto(a), 12000), "A nicht angemeldet")]; await a.mouse.click(5, 5); await a.waitForTimeout(1500);
  await a.evaluate(() => _fsEnterAggMode(_authProfile.fahrschule_id)); f.push(soll(await wartAuf(() => a.evaluate(() => !!_fsAgg && !!_fsBaseline)), "keine Fahrschul-Ansicht"));
  await a.mouse.click(5, 5); await a.evaluate(() => { _fsUngespeichert = true; window.__alt = 1; if (document.activeElement) document.activeElement.blur(); });
  const b = await W.seite("index.html"); f.push(soll(await wartAuf(() => appKonto(b), 12000), "B nicht angemeldet")); await b.waitForTimeout(1500);
  await b.evaluate(() => { DB.lessons.push({ id: "neu-in-B", sid: null, date: "2026-12-28", von: "14:00", bis: "15:00", art: "block" }); save(); }); await b.waitForTimeout(500);
  a.antwort = "abbrechen"; const lage = () => a.evaluate(() => ({ alt: !!window.__alt, fremd: _tabFremd(), hinweis: !!document.getElementById("w46TabHinweis") }));
  await a.evaluate(() => { setTimeout(() => document.dispatchEvent(new Event("visibilitychange")), 50); }); await wartAuf(async () => a.fenster.length > 0, 5000); await a.waitForTimeout(500);
  const eins = await lage(); pruefe("B35", "[App] „Abbrechen“ beim Neuladen: Das Fenster mit altem Stand bekommt kein Schreibrecht, der Hinweis steht da", [...f, soll(a.fenster.includes("beforeunload"), "keine Rückfrage"), soll(eins.alt && eins.fremd && eins.hinweis, JSON.stringify(eins))]);
  a.fenster.length = 0; await a.evaluate(() => { setTimeout(() => document.querySelector("#w46TabHinweis button").click(), 50); }); await wartAuf(async () => a.fenster.length > 0, 5000); await a.waitForTimeout(500);
  const zwei = await lage(); await a.evaluate(() => { window.confirm = () => true; return _fsExitAggMode(); }); await a.evaluate(() => { save(); }); await a.waitForTimeout(1500);
  pruefe("B35", "[App] „Hier nutzen“ und „Abbrechen“: ebenso, der Stand aus dem anderen Fenster bleibt auf dem Gerät", [soll(zwei.alt && zwei.fremd && zwei.hinweis, JSON.stringify(zwei)), soll(await a.evaluate(() => /neu-in-B/.test(localStorage.getItem(STORE_KEY) || "")), "Termin aus Fenster B überschrieben")]);
  a.antwort = null; await a.evaluate(() => { setTimeout(() => { const k = document.querySelector("#w46TabHinweis button"); if (k) k.click(); else location.reload(); }, 50); }); await a.waitForTimeout(1500); await wartAuf(() => appKonto(a), 12000); await a.waitForTimeout(1000);
  pruefe("B35", "[App] neu geladen: Das Fenster übernimmt mit dem aktuellen Stand", [soll(!(await a.evaluate(() => !!window.__alt || _tabFremd())), "nicht übernommen"), soll(await a.evaluate(() => DB.lessons.some((l) => l.id === "neu-in-B")), "Termin fehlt")]);
  await W.ctx.close();
});
await fall("B36", async () => {
  // Link wird bei langsamem Netz noch geprüft, inzwischen öffnet jemand das Büro in einem zweiten Tab
  const W = await welt(); let halt = true;
  await W.ctx.route(/auth\/v1\/user/, async (r) => { while (halt && r.request().method() === "GET") await new Promise((x) => setTimeout(x, 100)); return r.fallback(); });
  const eins = await W.seite("buero.html" + linkTeil(W, KONTO.buero)); await eins.waitForTimeout(500); const zwei = await W.seite("buero.html"), f = [await bis(zwei, "login")];
  halt = false; f.push(await bis(eins, "neuPasswort")); await eins.reload();
  pruefe("B36", "Büro im zweiten Tab während der Link-Prüfung: Die Pflicht zum neuen Passwort bleibt", [...f, await bis(eins, "neuPasswort")]); await W.ctx.close();
});
await fall("B37", async () => {
  const W = await welt(); await W.speicher({ [ALT]: JSON.stringify(W.neueSitzung(KONTO.leitung)), "serband-data-owner": KONTO.leitung });
  const a = await W.seite("index.html"), f = [soll(await wartAuf(() => a.evaluate(() => !!_fsAgg && !!_fsBaseline), 15000), "Fahrschul-Ansicht nicht da")];
  await a.evaluate(() => { _fsUngespeichert = true; const l = document.createElement("a"); l.href = "tel:0170000111"; l.id = "ruf"; l.textContent = "Anrufen"; l.style.cssText = "position:fixed;left:0;top:0;z-index:999999;padding:20px;background:#fff"; document.body.appendChild(l); });
  await a.click("#ruf"); await a.waitForTimeout(700); const nachRuf = a.fenster.slice(); await a.waitForTimeout(900); await a.goto(basis + "buero.html").catch(() => {});
  pruefe("B37", "[App] Tipp auf eine Telefonnummer: keine Rückfrage. Beim echten Verlassen danach schon", [...f, soll(!nachRuf.length, "Rückfrage beim Anrufen"), soll(a.fenster.includes("beforeunload"), "keine Rückfrage beim Verlassen")]); await W.ctx.close();
});

await browser.close(); server.close();
console.log(`Trennung Büro: ${okZahl} ok, ${fehlerZahl} Fehler`);
process.exit(fehlerZahl ? 1 : 0);
