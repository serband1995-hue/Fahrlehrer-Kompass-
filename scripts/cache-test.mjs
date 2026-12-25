// Prüft den Service Worker beim Aufräumen (activate): Kompass und Fahr-Akademie liegen beide unter
// serband1995-hue.github.io und teilen sich den Cache-Speicher. Der Kompass darf nur eigene alte Caches
// löschen, nie die der Akademie oder anderer Seiten.
// Ohne Browser, läuft auch in der GitHub-Prüfung.  Aufruf:  node scripts/cache-test.mjs
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import vm from "node:vm";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const quelle = readFileSync(join(ROOT, "sw.js"), "utf8");
const version = quelle.match(/const CACHE_VERSION\s*=\s*"([^"]+)"/)[1];

async function aufraeumen(vorhanden) {
  const caches = new Set(vorhanden);
  const handler = {};
  const self = {
    location: { origin: "https://serband1995-hue.github.io" },
    addEventListener: (typ, fn) => { handler[typ] = fn; },
    skipWaiting() {}, clients: { claim() {} }, registration: {},
  };
  const cachesApi = {
    keys: async () => [...caches],
    delete: async (n) => caches.delete(n),
    open: async () => ({ addAll: async () => {}, put: async () => {} }),
    match: async () => undefined,
  };
  vm.runInNewContext(quelle, { self, caches: cachesApi, console, URL, Response: class {}, fetch: async () => {} });
  let warten = null;
  handler.activate({ waitUntil: (p) => { warten = p; } });
  await warten;
  return [...caches].sort();
}

let fehler = 0, faelle = 0;
function pruefe(name, ok, info) {
  faelle++;
  if (ok) console.log("ok  ", name);
  else { fehler++; console.log("FEHLER", name, info || ""); }
}

const fremde = ["fahr-akademie-shell-v32", "fahr-akademie-daten-v5", "workbox-precache-v2-https://serband1995-hue.github.io/", "quiz-cache", "kompass-vault", "kompass-v3-extra"];
const alteKompass = ["kompass-v1", "kompass-v44", "kompass-v45"].filter((n) => n !== version);
const nachher = await aufraeumen([...fremde, ...alteKompass, version]);

pruefe("aktueller Kompass-Cache bleibt (" + version + ")", nachher.includes(version), nachher);
for (const n of fremde) pruefe("fremder Cache bleibt: " + n, nachher.includes(n), nachher);
for (const n of alteKompass) pruefe("alter Kompass-Cache wird gelöscht: " + n, !nachher.includes(n), nachher);
pruefe("sonst nichts übrig", nachher.length === fremde.length + 1, nachher);

const leer = await aufraeumen([]);
pruefe("leerer Speicher: kein Fehler", leer.length === 0, leer);

// Doppelte Einträge: cache.addAll lehnt sie ab, dann richtet sich die neue Version auf keinem Handy ein (Fund 24.12.2026). Jede Datei muss es auch geben, sonst dasselbe.
const liste = vm.runInNewContext(quelle.match(/const CORE_FILES = (\[[\s\S]*?\n\]);/)[1]), wo = (f) => new URL("../" + f.replace(/^\.\//, "").split("?")[0], import.meta.url);
const doppelt = liste.filter((f, i) => liste.indexOf(f) !== i), fehlt = liste.filter((f) => f !== "./" && !existsSync(wo(f)));
pruefe(`Zwischenspeicher-Liste (${liste.length} Dateien): nichts doppelt`, liste.length > 100 && !doppelt.length, doppelt);
pruefe("Zwischenspeicher-Liste: jede Datei gibt es", !fehlt.length, fehlt);

// v219: Nutzungsbedingungen liegen als eigene Datei im Zwischenspeicher (ohne sie käme ein neues Konto offline nicht weiter)
pruefe("Zwischenspeicher-Liste: nutzungsbedingungen.js und startseite.js dabei", ["./nutzungsbedingungen.js", "./startseite.js"].every((f) => liste.includes(f)), "fehlt");
pruefe("Zwischenspeicher-Liste: buero.html nicht dabei (das Büro braucht Internet)", !liste.some((f) => /buero\.html/.test(f)), "dabei");

// v219: Abruf (fetch). netz = false: ohne Internet. gespeichert: Adressen, die schon im Zwischenspeicher liegen.
const ORT = "https://serband1995-hue.github.io/Fahrlehrer-Kompass-/";
async function abruf(adresse, { netz = true, gespeichert = [], mode = "navigate" } = {}) {
  const handler = {}, abgelegt = [];
  const self = { location: { origin: "https://serband1995-hue.github.io" }, addEventListener: (typ, fn) => { handler[typ] = fn; }, skipWaiting() {}, clients: { claim() {} }, registration: {} };
  const ohne = (u) => u.split("#")[0];
  const cachesApi = {
    open: async () => ({ put: async (req) => { abgelegt.push(req.url); } }),
    match: async (req, o) => { const u = ohne(typeof req === "string" ? new URL(req, ORT).href : req.url); const f = gespeichert.map((g) => new URL(g, ORT).href).find((g) => g === u || (o && o.ignoreSearch && g.split("?")[0] === u.split("?")[0])); return f ? { ausSpeicher: f } : undefined; },
  };
  const antwort = { ok: true, type: "basic", clone: () => antwort };
  vm.runInNewContext(quelle, { self, caches: cachesApi, console, URL, Request, Response, fetch: async () => { if (!netz) throw new TypeError("Failed to fetch"); return antwort; } });
  let p = null;
  // Eigenes Objekt statt new Request: mode „navigate“ lässt sich nicht setzen, und der Teil nach „#“ muss wie im Browser in url stehen
  handler.fetch({ request: { method: "GET", mode, url: new URL(adresse, ORT).href, headers: new Headers({ accept: "text/html" }) }, respondWith: (x) => { p = x; } });
  const r = await p; await new Promise((ok) => setTimeout(ok, 0));
  return { r, abgelegt, text: r && r.text && r.status ? await r.text() : "" };
}
for (const a of ["index.html#access_token=GEHEIM&refresh_token=GEHEIM2&type=recovery", "buero.html#access_token=GEHEIM", "einladung.html#https%3A%2F%2Fgeheim", "quiz-lehrer.html?a=1#key=GEHEIM"]) {
  const { abgelegt } = await abruf(a);
  pruefe("gespeichert ohne den Teil nach „#“: " + a.slice(0, 32), abgelegt.length === 1 && abgelegt[0] === new URL(a, ORT).href.split("#")[0], abgelegt);
}
{
  const { abgelegt } = await abruf("startseite.js", { mode: "no-cors" });
  pruefe("Adresse ohne „#“ wird wie bisher gespeichert", abgelegt.join() === ORT + "startseite.js", abgelegt);
}
for (const a of ["buero.html", "buero", "buero.html?x=1#kalender"]) {
  const leerSp = await abruf(a, { netz: false, gespeichert: ["index.html"] });
  pruefe(`ohne Netz unter /${a}: eigene Seite, nie die App`, leerSp.r.status === 503 && !leerSp.r.ausSpeicher && /Das Kompass Büro braucht Internet/.test(leerSp.text) && /Neu laden/.test(leerSp.text) && !/index\.html/.test(leerSp.text), leerSp.r.ausSpeicher || leerSp.r.status);
}
{
  const da = await abruf("buero.html?x=1#kalender", { netz: false, gespeichert: ["index.html", "buero.html"] });
  pruefe("ohne Netz: gespeicherte Büro-Seite, auch mit anderem Zusatz in der Adresse", da.r.ausSpeicher === ORT + "buero.html", da.r.ausSpeicher || da.r.status);
  const app = await abruf("irgendwas", { netz: false, gespeichert: ["index.html"] });
  pruefe("ohne Netz: andere Seiten bekommen wie bisher die App", app.r.ausSpeicher === ORT + "index.html", app.r.ausSpeicher || app.r.status);
}

console.log(`\n${faelle - fehler} ok, ${fehler} Fehler.`);
process.exit(fehler ? 1 : 0);
