/* Fahrlehrer-Kompass – Service Worker
   Cached nur die App-Hülle (HTML, Icons, Manifest) plus Schriften und die Supabase-Bibliothek (alles lokal im Repo, W20).
   Antworten von Supabase (Schülerdaten) und anderen Diensten werden NIE gespeichert. */

const CACHE_VERSION = "kompass-v229";
const CORE_FILES = [
  "./rechtstexte.css",
  "./datenschutz.html",
  "./impressum.html",
  "./avv.html",
  "./unterauftragnehmer.html",
  "./index.html",
  "./theorie-qr.js",
  "./kompass-rechnen.js",
  "./kompass-pruefungstage.js",
  "./buero-pruefungstage.js",
  "./kompass-einstellungen.js",
  "./kompass-sicherung.js",
  "./kompass-fehler.js",
  "./kompass-meldung.js",   // W33: verständliche Fehlermeldungen
  "./kompass-sync.js",
  "./kompass-druck.js",   // W26: gemeinsames Druckbild (Logos unter logos/<slug>.png speichert der Abruf unten beim ersten Laden)
  "./neuigkeiten.js",
  "./lernschleife.js",     // W31: Lernschleife-Kern (Warteschlange für Akademie-Aufträge)
  "./fonts/fonts.css",
  "./fonts/fonts-buero.css",   // Runde 1: Büro-Schriften Archivo + Plus Jakarta Sans
  "./fonts/archivo-latin-600-normal.woff2",
  "./fonts/archivo-latin-700-normal.woff2",
  "./fonts/archivo-latin-800-normal.woff2",
  "./fonts/plus-jakarta-sans-latin-400-normal.woff2",
  "./fonts/plus-jakarta-sans-latin-600-normal.woff2",
  "./fonts/plus-jakarta-sans-latin-700-normal.woff2",
  "./fonts/archivo-latin-ext-600-normal.woff2",
  "./fonts/archivo-latin-ext-700-normal.woff2",
  "./fonts/archivo-latin-ext-800-normal.woff2",
  "./fonts/plus-jakarta-sans-latin-ext-400-normal.woff2",
  "./fonts/plus-jakarta-sans-latin-ext-600-normal.woff2",
  "./fonts/plus-jakarta-sans-latin-ext-700-normal.woff2",
  "./buero-anmeldung.js",   // R2 T2: Online-Anmeldung (Büro)
  "./buero-aufgaben.js",   // R3 T2: Aufgaben (Büro)
  "./buero-diagramm.js",   // Runde 1: Kennzahl- und Diagramm-Bausteine
  "./buero-papierkorb.js",
  "./buero-dokumente.js",   // R2 T4: Dokumente am Schüler
  "./rechnung-kern.js",   // R3 T1: Rechnungen (Rechnen, DATEV)
  "./buero-rechnungen.js",   // R3 T1: Rechnungen (Büro)
  "./vendor/supabase-js-2.119.2.js",
  "./fonts/barlow-latin-400-normal.woff2",
  "./fonts/barlow-latin-500-normal.woff2",
  "./fonts/barlow-latin-600-normal.woff2",
  "./fonts/barlow-latin-700-normal.woff2",
  "./fonts/barlow-latin-800-normal.woff2",
  "./fonts/anton-latin-400-normal.woff2",
  "./fonts/kaushan-script-latin-400-normal.woff2",
  "./fonts/playfair-display-latin-400-normal.woff2",
  "./fonts/playfair-display-latin-500-normal.woff2",
  "./fonts/playfair-display-latin-600-normal.woff2",
  "./fonts/playfair-display-latin-700-normal.woff2",
  "./fonts/playfair-display-latin-500-italic.woff2",
  "./fonts/playfair-display-latin-600-italic.woff2",
  "./fonts/manrope-latin-400-normal.woff2",
  "./fonts/manrope-latin-500-normal.woff2",
  "./fonts/manrope-latin-600-normal.woff2",
  "./fonts/manrope-latin-700-normal.woff2",
  "./fonts/manrope-latin-800-normal.woff2",
  "./fonts/source-serif-4-latin-opsz-normal.woff2",
  "./fonts/source-serif-4-latin-opsz-italic.woff2",
  "./startseite.js",
  "./nutzungsbedingungen.js",   // v220: Text und Version für App und Büro
  "./pruefer-wissen.js",
  "./strecken-kern.js",   // W35: Strecken per GPS (Rechnen)
  "./strecken.js",        // W35: Strecken-Bildschirme
  "./strecken-gebiet-kern.js", // Gebietskarte (Rechnen)
  "./strecken-gebiet.js", // Gebietskarte (Bildschirm)
  "./strecken-fuehrung-kern.js", // Strecke nachfahren (Rechnen)
  "./strecken-fuehrung.js", // Strecke nachfahren (Bildschirm)
  "./kompass-unterschrift.js",
  "./testfahrt-kern.js",  // Prüfungstestfahrt: läuft auch ohne Internet
  "./testfahrt-katalog.js",
  "./testfahrt-lernstand-kern.js",
  "./testfahrt-gps-kern.js",
  "./testfahrt-gps.js",
  "./testfahrt.js",
  "./testfahrt-lernstand.js",
  "./buero-testfahrt.js",  // Prüfungstestfahrt im Büro
  "./fuhrpark-kern.js",   // W44: Fuhrpark (Regeln)
  "./fuhrpark.js",        // W44: Fuhrpark (Daten und Bildschirme)
  "./fuhrpark-app.js",    // W44: Anschluss an die App
  "./fuhrpark.css",
  "./schueler-ueberblick.js",
  "./buero-export.js",
  "./zeit-kern.js",   // R3 T3: Zeiterfassung
  "./zeit-app.js",    // R3 T3: Stempel-Knopf (App)
  "./buero-zeit.js",  // R3 T3: Zeiterfassung (Büro)
  "./verkehrstafel.js",        // W39: Verkehrstafel (aus index.html ausgelagert)
  "./verkehrstafel-format.js", // W39: Datenformat der Tafelbilder (Version 2)
  "./verkehrstafel-strassen.js",  // W40: bildfüllende Straßen-Vorlagen
  "./verkehrstafel-fahrzeuge.js", // W40: Fahrzeuge von oben
  "./lernszenen.js",
  "./lernszenen-stadt.js",
  "./lernszenen-neu-a.js",
  "./lernszenen-neu-b.js",
  "./lernszenen-neu-c.js",
  "./schilder/z1002-10.svg",
  "./schilder/z1002-11.svg",
  "./schilder/z1002-20.svg",
  "./schilder/z1002-21.svg",
  "./schilder/kat/z1000-32.webp",
  "./schilder/kat/z1020-30.webp",
  "./schilder/kat/z1022-10.webp",
  "./schilder/kat/z201-50.webp",
  "./schilder/kat/z205.webp",
  "./schilder/kat/z206.webp",
  "./schilder/kat/z215.webp",
  "./schilder/kat/z220-10.webp",
  "./schilder/kat/z220-20.webp",
  "./schilder/kat/z224.webp",
  "./schilder/kat/z244p1.webp",
  "./schilder/kat/z244p2.webp",
  "./schilder/kat/z250.webp",
  "./schilder/kat/z267.webp",
  "./schilder/kat/z274.webp",
  "./schilder/kat/z274p1.webp",
  "./schilder/kat/z276.webp",
  "./schilder/kat/z280.webp",
  "./schilder/kat/z283.webp",
  "./schilder/kat/z286.webp",
  "./schilder/kat/z306.webp",
  "./schilder/kat/z325p1.webp",
  "./schilder/kat/z325p2.webp",
  "./schilder/kat/z330p1.webp",
  "./schilder/kat/z332.webp",
  "./schilder/kat/z333.webp",
  "./schilder/kat/z350-10.webp",
  "./lernszenen-en.js",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-192-maskable.png",
  "./icon-512-maskable.png",
  "./apple-touch-icon.png"
];

/* Fremde Adressen, die gecacht werden dürfen: keine mehr. Schriften und Bibliotheken liegen
   lokal (fonts/, vendor/), alles Fremde (auch Supabase) geht am Service Worker vorbei. */
const ERLAUBTE_FREMDE = [];

function darfCachen(url) {
  // Die Landingpage im Unterordner serband/ gehört nicht zur App: nicht zwischenspeichern
  // (sonst landen ihre großen Hintergrundvideos im Speicher des Kompass)
  if (url.origin === self.location.origin && url.pathname.indexOf("/serband/") !== -1) return false;
  // Der Vertragslink trägt den Schlüssel in der Adresse: nie speichern. Ohne Netz erscheint dann auch nicht die App statt des Vertrags.
  if (url.origin === self.location.origin && url.pathname.endsWith("/vertrag.html")) return false;
  if (url.origin === self.location.origin) return true;
  return ERLAUBTE_FREMDE.indexOf(url.origin) !== -1;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    // cache:"reload" (W20): am Browser-Zwischenspeicher vorbei frisch vom Server holen – sonst kann kurz nach einem Update
    // noch eine alte index.html (GitHub Pages hält bis zu 10 Min.) in den neuen Cache geraten
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(CORE_FILES.map((u) => new Request(u, { cache: "reload" }))))
  );
  self.skipWaiting();
});

/* Löscht nur eigene alte Caches (kompass-v + Zahl), also auch kompass-v1 mit den früher gespeicherten
   Supabase-Antworten. Fremde Caches bleiben stehen: Fahr-Akademie und Kompass liegen beide unter
   serband1995-hue.github.io und teilen sich den Cache-Speicher. */
const EIGENER_CACHE = /^kompass-v\d+$/;
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => EIGENER_CACHE.test(n) && n !== CACHE_VERSION).map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

/* v220: Ohne Netz erschien unter der Adresse des Büros die App. App und Büro sind getrennt: Dort kommt die gespeicherte Büro-Seite
   oder diese kleine Seite, nie index.html. */
const BUERO_SEITE = /\/buero(\.html)?$/;
const BUERO_OFFLINE = `<!DOCTYPE html><html lang="de"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Kompass Büro</title>
<style>:root{color-scheme:only light}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;box-sizing:border-box;background:#f1f1f4;color:#24242a;font-family:-apple-system,"Segoe UI",Arial,sans-serif;line-height:1.5}
main{max-width:420px;text-align:center}h1{font-size:24px;margin:0 0 8px}p{font-size:16px;margin:0 0 20px}button{min-height:48px;padding:0 24px;border:0;border-radius:12px;background:#2f6b47;color:#fff;font:inherit;font-weight:700;cursor:pointer}
@media(max-width:900px),(max-height:500px) and (pointer:coarse){body{background:#fff}}
@media(prefers-color-scheme:dark) and (min-width:901px) and (min-height:501px),(prefers-color-scheme:dark) and (min-width:901px) and (pointer:fine){:root{color-scheme:dark}body{background:#17171b;color:#f1f1f4}}</style></head>
<body><main><h1>Keine Internetverbindung</h1><p>Das Kompass Büro braucht Internet. Bitte Verbindung prüfen und neu laden.</p><button type="button" onclick="location.reload()">Neu laden</button></main></body></html>`;
function bueroOhneNetz(req) {
  return caches.match(req, { ignoreSearch: true }).then((da) => da ||
    new Response(BUERO_OFFLINE, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }));
}
/* v220: Die Adresse einer Seite kommt hier samt dem Teil nach „#“ an. Darin steckt beim Passwort-Link der Anmelde-Schlüssel, der so
   lesbar im Zwischenspeicher lag. Gespeichert wird darum ohne diesen Teil; beim Suchen zählt er ohnehin nicht. */
function ohneAnker(req, url) {
  return url.hash ? new Request(url.href.split("#")[0], { headers: req.headers }) : req;
}

/* Netzwerk zuerst, offline Fallback auf den Cache.
   Alles außerhalb von darfCachen() geht unberührt am Service Worker vorbei. */
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (!darfCachen(url)) return;

  event.respondWith(
    fetch(req)
      .then((response) => {
        if (response && (response.ok || response.type === "opaque")) {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(ohneAnker(req, url), copy)).catch(() => {});
        }
        return response;
      })
      .catch(() =>
        req.mode === "navigate" && BUERO_SEITE.test(url.pathname) ? bueroOhneNetz(req) :
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === "navigate") return caches.match("./index.html");
          return Response.error();
        })
      )
  );
});

/* Push-Benachrichtigungen (z.B. neue Online-Buchung, Stornierung, Büro-Änderung).
   Zeigt die Notification an, auch wenn die App/der Tab geschlossen ist. */
self.addEventListener("push", (event) => {
  let data = { title: "Fahrlehrer-Kompass", body: "Neue Nachricht" };
  try { if (event.data) data = event.data.json(); } catch (e) {}
  event.waitUntil(
    self.registration.showNotification(data.title || "Fahrlehrer-Kompass", {
      body: data.body || "",
      icon: "./icon-192.png",
      badge: "./icon-192.png",
      tag: "kompass-buchung",
      renotify: true
    })
  );
});

/* Tippt der Nutzer auf die Benachrichtigung: bestehendes App-Fenster fokussieren, sonst neu öffnen. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientsArr) => {
      const hadWindow = clientsArr.find((c) => c.url.includes("index.html") || c.url.endsWith("/"));
      if (hadWindow) return hadWindow.focus();
      return self.clients.openWindow("./index.html");
    })
  );
});
