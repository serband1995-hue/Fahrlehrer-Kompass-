// Büro am Handy („Posteingang“, buero-handy.js und buero-handy.css): weiß, Leiste unten, „Heute“ als Eingang, „Mehr“ als Seite.
// Alles mit erfundenen Daten aus buero-vorfuehrung.js, kein Netz (der Browser erreicht nur diesen Rechner).
//
// P  Der PC ab 901 px bleibt gleich, auch beim Drucken        A  Aufgaben: Erledigt, Zurückholen, Bearbeiten, Löschen, Fehler, Plus
// F  Farben: am Handy immer hell und gut lesbar               Z  Zustände: leer, ohne Netz, erstes Laden, nicht alles geladen
// R  Je Rolle: jeder Bereich erreichbar, Sperren, Wechseln    V  Zurück-Taste, angefangener Text, Drehen
// E  Eingang: jede PC-Warnung, Zahlen, Filter, Termine        L  Platz: letzter Knopf frei, 44 px, kein seitliches Scrollen, Druck
// M  Gemischte alte und neue Dateien: das ganze Menü muss immer erreichbar sein
// S  Schülerliste: gleiche Auswahl wie die Tabelle am PC, Hinweise, Suche, Filter, Titel, Akte und zurück, CSV, Drehen, Platz
// K  Kalender: gleiche Termine wie am PC je Rolle, Kopf, Kreise, sieben Fahrlehrer, Blöcke, Jetzt-Linie, Tippen, „Mehr“, Suche, Filter, Woche bis Jahr, Zurück, Drehen, Zustände, Doppeltipp, Druck
// X  Sperre: über dem PIN-Fenster steht kein „Rückgängig“, wartende Mails gehen genau einmal und mit der richtigen Person raus
// D  Doppeltipp: Der zweite schnelle Tipp trifft nie etwas anderes als der erste, Blättern, Zurück und Tastatur bleiben schnell
//
// Aufruf:      NODE_PATH=$(npm root -g) node scripts/buero-handy-test.mjs        Einzeln: NUR=E1,Z2 oder NUR=E
// Gegenprobe:  KOMPASS_ROOT=/pfad/anderer/stand      Bilder: BILDER=/ordner      Gleichzeitig: SPUREN=3
// Schrift wie auf anderen Rechnern gerundet: SCHRIFT=full (oder none, slight, medium)
// Einmalig beim Umbau:  VORHER=<commit>  vergleicht den PC (HTML und alle berechneten Stile) mit diesem Stand (Fall P3)
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const HIER = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const ROOT = process.env.KOMPASS_ROOT || HIER;
const { bauDaten, vorfuehrZusatz } = require(join(HIER, "buero-vorfuehrung.js"));
const NUR = (process.env.NUR || "").split(",").filter(Boolean);
const SPUREN = Number(process.env.SPUREN) || 3;
const BILDER = process.env.BILDER || "";
// Letzter Stand ohne Handy-Ansicht (v221): von hier kommen die „alten Dateien“ in M
const ALT = process.env.ALT_STAND || "2966a9a1e0b477f32239030825019515b82fe2a7";
// Letzter Stand mit Handy-Ansicht, aber ohne Schülerliste (v224): ebenso für M
const ALT_LISTE = "6cfb6a425decf0b46edcc3791ba266aed404fe09";
// Letzter Stand mit Schülerliste, aber ohne den neuen Kalender (v226): ebenso für M
const ALT_KALENDER = "2ddbb57979f878319f53eb8df298a509198ac71b";
const UHR = "2026-12-02T09:30:00+01:00", HEUTE = UHR.slice(0, 10); // Mittwochvormittag
const lies = (datei) => readFile(join(ROOT, datei), "utf8");
const ausGit = (stand, datei) => execFileSync("git", ["-C", HIER, "show", `${stand}:${datei}`], { maxBuffer: 64 * 1024 * 1024 }); // fehlt der Stand, ist das ein Fehler (nie still überspringen)

/* ---------- Server, Browser, Ergebnis ---------- */
const TYPEN = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2" };
const zuMachen = [];
// ersatz: { "buero.js": Inhalt } = andere Fassung, null = Datei fehlt. stand: alle Dateien aus diesem Commit
async function starteServer(ersatz = {}, stand = "") {
  const sv = createServer(async (anfrage, antwort) => {
    try {
      const pfad = normalize(decodeURIComponent(anfrage.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "").replace(/^\//, "");
      if (pfad in ersatz && ersatz[pfad] === null) throw new Error("fehlt");
      const inhalt = pfad in ersatz ? ersatz[pfad] : stand ? ausGit(stand, pfad) : await readFile(join(ROOT, pfad));
      antwort.writeHead(200, { "Content-Type": TYPEN[extname(pfad)] || "application/octet-stream", "Cache-Control": stand ? "max-age=600" : "no-store" }); antwort.end(inhalt);
    } catch { antwort.writeHead(404); antwort.end(); }
  });
  await new Promise((ok) => sv.listen(0, "127.0.0.1", ok));
  zuMachen.push(() => sv.close());
  return `http://127.0.0.1:${sv.address().port}/`;
}
const basis = await starteServer();
const starteBrowser = (schrift) => chromium.launch(Object.assign({ args: [...(schrift ? ["--font-render-hinting=" + schrift] : []), "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"] }, process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}));
const browser = await starteBrowser(process.env.SCHRIFT);

let okZahl = 0, fehlerZahl = 0;
// Eine Prüfung. probleme: leer, null oder Liste aus soll(...) = in Ordnung
function pruefe(id, text, ...probleme) {
  const p = probleme.flat().filter(Boolean);
  if (!p.length) { okZahl++; console.log(`ok  ${id} ${text}`); } else { fehlerZahl++; console.log(`FEHLER  ${id} ${text}: ${p.slice(0, 6).join(" | ")}${p.length > 6 ? ` | und ${p.length - 6} weitere` : ""}`); }
}
const kurz = (x) => (typeof x === "string" ? x : JSON.stringify(x) || String(x)).replace(/\s+/g, " ").slice(0, 400);
const soll = (gut, text, ist) => (gut ? null : text + (ist === undefined ? "" : ", ist: " + kurz(ist)));
const gleich = (ist, erwartet, text) => soll(JSON.stringify(ist) === JSON.stringify(erwartet), `${text}, erwartet: ${kurz(erwartet)}`, ist);
const FAELLE = [];
const fall = (id, fn) => { if (!NUR.length || NUR.includes(id) || NUR.includes(id[0])) FAELLE.push({ id, fn }); };

/* ---------- Eine Büro-Seite öffnen ---------- */
const KONTO = { leitung: "ad-1", fahrend: "ad-2", buero: "bu-1", super: "sa-1" }; // fahrend = Leitung, die selbst fährt
const WARTEN = 12000;
/* o.rolle, o.w, o.h, o.hash; o.dunkel (Gerät steht auf dunkel, Vorgabe ja); o.daten(tabellen) ändert die Beispieldaten;
   o.vorher läuft im Browser vor allen Dateien; o.fest hält die Uhr an; o.langsam = Dateien, die zwei Sekunden später kommen; o.laden = false wartet nicht auf die Daten; o.schrift = eigener Browser mit dieser Schrift-Rundung (wie SCHRIFT); o.halt = Tabellen, deren Antwort ausbleibt, bis der Test window.__halt = [] setzt */
const HALT = `;(() => { const neu = window.supabase.createClient; window.supabase.createClient = (...a) => { const s = neu(...a), P = Object.getPrototypeOf(s.from("x")), alt = P.then;
  P.then = function (ok, nein) { const los = async () => { while (window.__halt.includes(this.name)) await new Promise((r) => setTimeout(r, 50)); }; return window.__halt.includes(this.name) ? los().then(() => new Promise((a, b) => alt.call(this, a, b))).then(ok, nein) : alt.call(this, ok, nein); }; return s; }; })();`;
async function seite(o = {}) {
  const { w = 412, h = 915, rolle = "leitung", hash = "heute", dunkel = true, url = basis } = o, tipp = o.tipp ?? w <= 915;
  const d = bauDaten(HEUTE), alleProfile = d.tabellen.profiles;
  vorfuehrZusatz(d.tabellen, HEUTE);
  d.tabellen.profiles.push(...alleProfile.filter((p) => p.id === "sa-1"));
  if (rolle === "fahrend") d.tabellen.profiles.push({ id: "ad-2", name: "Frieda Leitung", email: "ad-2@example.org", rolle: "fahrschule_admin", faehrt_selbst: true, fahrschule_id: d.FS, aktiv: true, agb_akzeptiert_version: "1.0" });
  if (o.daten) o.daten(d.tabellen);
  const wo = o.schrift ? await starteBrowser(o.schrift) : browser; if (o.schrift) zuMachen.push(() => wo.close());
  const c = await wo.newContext({ viewport: { width: w, height: h }, isMobile: tipp, hasTouch: tipp, colorScheme: dunkel ? "dark" : "light", locale: "de-DE", timezoneId: "Europe/Berlin", serviceWorkers: "block", reducedMotion: "reduce" });
  const p = await c.newPage(); p.setDefaultTimeout(WARTEN);
  p.konsole = []; p.uhrSteht = !!o.fest;
  p.on("pageerror", (e) => p.konsole.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_FAILED/.test(m.text())) p.konsole.push(m.text().slice(0, 200)); });
  await p.route("**/*", (r) => (r.request().url().startsWith(url) ? r.continue() : r.abort()));
  await p.route("**/vendor/supabase-js-*.js", async (r) => r.fulfill({ contentType: "text/javascript", body: await lies("buero-vorfuehrung.js") + (o.halt ? `;window.__halt = ${JSON.stringify(o.halt)}` + HALT : "") }));
  if (o.langsam) await p.route(o.langsam, async (r) => { await new Promise((ok) => setTimeout(ok, 2000)); await r.continue().catch(() => {}); });
  await p.addInitScript(([tabellen, konten, session]) => { let weg = false; try { weg = sessionStorage.getItem("test-abgemeldet") === "1"; } catch (e) { /* kein Speicher */ } window.__FAKE = { tabellen, konten, session: weg ? null : session }; }, [d.tabellen, d.konten, o.ohneKonto ? null : { user: { id: KONTO[rolle], email: KONTO[rolle] + "@example.org" } }]);
  if (o.vorher) await p.addInitScript(o.vorher);
  if (o.fest) await p.clock.setFixedTime(new Date(UHR)); else { await p.clock.install({ time: new Date(o.uhr || UHR).getTime() }); await p.clock.resume(); }
  await p.goto(url + "buero.html#" + hash, { waitUntil: o.langsam ? "commit" : "load" });
  if (o.laden === false) return p;
  if (rolle === "buero") await anmelden(p, "Paula Muster", "7352");
  await bis(p, () => S.geladenAm && !document.getElementById("app").hidden && !/lade/.test(document.getElementById("statusText").textContent), "Daten geladen");
  // Fenster beim Start („Neue Aufgaben“) schließen
  await p.waitForTimeout(350);
  const start = p.locator("dialog[data-festhalten][open] footer .haupt"); if (await start.count()) { await start.click(); await bis(p, () => !document.querySelector("dialog[open]"), "Start-Fenster zu"); }
  await ruhe(p);
  return p;
}
async function bis(p, fn, was, arg) { try { await p.waitForFunction(fn, arg, { timeout: WARTEN, polling: 50 }); } catch (e) { throw new Error("gewartet auf: " + was + " (" + String(e).split("\n")[0].slice(0, 120) + ")"); } }
const ruhe = (p, ms = 260) => p.waitForTimeout(ms); // Verlauf (history.back) und Zeichnen laufen kurz nach
async function anmelden(p, name, pin) {
  await p.locator("#werListe button", { hasText: name }).click(); await bis(p, () => !document.getElementById("werPin").hidden, "PIN-Feld"); await ruhe(p, 450); // in den ersten 0,4 Sekunden zählt kein Tipp (Schutz vor dem Doppelklick)
  if (p.uhrSteht) await p.keyboard.type(pin, { delay: 20 }); else for (const z of pin) await p.click(`#pinFeld [data-ziffer="${z}"]`);
  await bis(p, () => document.getElementById("wer").hidden, "PIN angenommen"); await ruhe(p);
}
const tipp = async (p, wo, n = 0) => { await p.locator(wo).nth(n).click(); await ruhe(p); };
const gehe = async (p, hash) => { await p.evaluate((x) => { location.hash = "#" + x; }, hash); await ruhe(p); };
const zurueck = async (p) => { await p.goBack(); await ruhe(p, 420); };
const leiste = (p, id) => tipp(p, `.h-leiste [data-hpunkt="${id}"]`);
const drehe = async (p, w, h) => { await p.setViewportSize({ width: w, height: h }); await ruhe(p, 350); };
const text = async (p, wo = "#ansicht") => (await p.locator(wo).first().innerText()).replace(/\s+/g, " ");
const bild = async (p, name) => { if (BILDER) await p.screenshot({ path: join(BILDER, name + ".png") }); };
const ende = async (p, id) => { if (p.konsole.length) pruefe(id, "keine Fehler in der Konsole", p.konsole); await p.context().close(); };
// Was gerade zu sehen ist
const stand = (p) => p.evaluate(() => ({ hash: location.hash, bereich: document.body.dataset.bereich, titel: document.getElementById("titel").textContent, y: Math.round(scrollY),
  zurueckKnopf: !document.getElementById("kopfZurueck").hidden, fenster: document.querySelectorAll("dialog[open]").length, leiste: document.querySelectorAll(".h-leiste").length,
  aktiv: ((document.querySelector(".h-leiste [aria-current]") || {}).dataset || {}).hpunkt || "", offen: [...document.querySelectorAll("#ansicht details[open]>summary")].map((x) => x.textContent.replace(/\d+/g, "")) }));
const aufgabeDb = (p, id) => p.evaluate((x) => window.__FAKE.tabellen.schueler_aufgaben.find((a) => a.id === x) || null, id); // was wirklich gespeichert ist

/* ================= P: PC bleibt gleich ================= */
// Alles, was eine Seite ausmacht: HTML und die berechneten Stile jedes Teils samt ::before, ::after und Fenster-Hintergrund
const pcAbzug = () => {
  const stile = []; const nimm = (e, teil) => {
    const s = getComputedStyle(e, teil); if (teil && teil !== "::backdrop" && ["none", "normal"].includes(s.content)) return;
    let t = ""; for (const k of s) if (!k.startsWith("--")) { const v = s.getPropertyValue(k); if (!/url\(/.test(v)) t += k + ":" + v + ";"; }
    stile.push([(teil || "") + e.tagName + "." + (e.getAttribute("class") || "") + "#" + e.id, t]);
  };
  for (const e of document.querySelectorAll("body,body *")) { if (/SCRIPT|STYLE/.test(e.tagName)) continue; nimm(e); nimm(e, "::before"); nimm(e, "::after"); if (e.tagName === "DIALOG") nimm(e, "::backdrop"); }
  return { html: document.body.innerHTML, stile };
};
function vergleiche(a, b, wo) {
  const aus = [];
  if (a.html !== b.html) { let i = 0; while (a.html[i] === b.html[i]) i++; aus.push(`${wo}: HTML anders bei „${a.html.slice(Math.max(0, i - 40), i + 80)}“ und „${b.html.slice(Math.max(0, i - 40), i + 80)}“`); }
  if (a.stile.length !== b.stile.length) aus.push(`${wo}: ${a.stile.length} statt ${b.stile.length} Teile`);
  else a.stile.forEach(([name, s], i) => { if (s !== b.stile[i][1]) { const y = b.stile[i][1].split(";"); aus.push(`${wo} ${name}: ${s.split(";").filter((v, k) => v !== y[k]).slice(0, 2).join(", ")}`); } });
  return aus;
}
// Beide Seiten im selben Augenblick vergleichen; ist noch etwas in Bewegung (Schrift lädt, Spalten werden markiert), kurz warten
async function vergleicheSeiten(neu, alt, wo) {
  let aus; for (let i = 0; i < 6; i++) { aus = vergleiche(...await Promise.all([neu.evaluate(pcAbzug), alt.evaluate(pcAbzug)]), wo); if (!aus.length) break; await ruhe(neu, 300); }
  return aus;
}
const PC_LAGEN = [{ w: 1366, h: 860, rolle: "leitung", dunkel: true }, { w: 1180, h: 820, rolle: "buero", dunkel: false }, { w: 901, h: 700, rolle: "super", dunkel: true }, { w: 1366, h: 450, rolle: "leitung", dunkel: true }]; // die letzte: flaches Fenster am PC
async function pcVergleich(id, titel, andereUrl, mehr = []) {
  for (const l of PC_LAGEN) {
    const [neu, alt] = await Promise.all([seite({ ...l, tipp: false, fest: true }), seite({ ...l, tipp: false, fest: true, url: andereUrl })]), probleme = [];
    for (const s of ["heute", "schueler", "zahlen", "kalender", "akte?id=s3", ...mehr]) {
      await Promise.all([gehe(neu, s), gehe(alt, s)]);
      probleme.push(...await vergleicheSeiten(neu, alt, s));
    }
    await gehe(neu, "mehr");
    const ist = await neu.evaluate(() => ({ leiste: document.querySelectorAll(".h-leiste,.h-suche,.h-zusatz,.h-zeile").length, titel: document.getElementById("titel").textContent, grund: getComputedStyle(document.body).backgroundColor }));
    pruefe(id, `${titel} (${l.w} x ${l.h}, ${l.rolle}, ${l.dunkel ? "dunkel" : "hell"})`, probleme, gleich(ist, { leiste: 0, titel: "Heute", grund: l.dunkel ? "rgb(27, 31, 39)" : "rgb(241, 241, 244)" }, "keine Teile vom Handy, #mehr zeigt „Heute“, Grundfarbe"));
    await ende(neu, id); await alt.context().close();
  }
}
fall("P1", async () => { // die beiden neuen Dateien ändern am PC nichts
  await pcVergleich("P1", "PC gleich mit und ohne die Handy-Dateien", await starteServer({ "buero-handy.js": null, "buero-handy.css": null }), ["kalender?ansicht=woche&wl=fl-2", "kalender?ansicht=monat", "kalender?ansicht=jahr", "kalender?lehrer=fl-1,fl-3&auto=fz-1&ksuche=mu"]);
});
fall("P2", async () => { // Drucken am PC: gleiches Blatt, danach gleiche Seite (beim Drucken wird die Seite schmaler als 900 px)
  const blatt = async (p) => (await p.pdf({ format: "A4" })).toString("latin1").replace(/\/(CreationDate|ModDate) ?\([^)]*\)/g, "");
  const ohne = await starteServer({ "buero-handy.js": null, "buero-handy.css": null });
  for (const w of [901, 1366]) {
    const [neu, alt] = await Promise.all([seite({ w, h: 800, fest: true }), seite({ w, h: 800, fest: true, url: ohne })]);
    const seiteJetzt = () => neu.evaluate(() => [".seite", ".kopf", "#ansicht"].map((x) => document.querySelector(x).innerHTML).join("")); // ohne den Druck-Kopf, der bleibt gefüllt
    const vorher = await seiteJetzt(), a = await blatt(neu), b = await blatt(alt); await ruhe(neu, 400);
    // Lädt die Seite nach, während das Blatt (schmaler als 900 px) gezeichnet ist, bleibt es trotzdem die PC-Fassung.
    // Beide Seiten gehen dieselben Schritte: Der Browser rundet Schriftbreiten nach dem Drucken neu, das verschiebt die Glocke bei manchen Schrift-Einstellungen um 1 px (SCHRIFT=full), auch ohne die Handy-Dateien.
    const imDruck = (await Promise.all([neu, alt].map(async (p) => { await p.emulateMedia({ media: "print" }); await p.setViewportSize({ width: 794, height: 1100 }); await ruhe(p); const n = await p.evaluate(() => { zeichne(); return document.querySelectorAll(".h-leiste,.h-zeile").length; }); await p.setViewportSize({ width: w, height: 800 }); await p.emulateMedia({ media: "screen" }); await ruhe(p, 400); return n; })))[0];
    pruefe("P2", `Ausdruck am PC gleich, danach dieselbe Seite (${w})`, soll(a.length > 20000 && a === b, "das Blatt ist anders", [a.length, b.length]), gleich(imDruck, 0, "Handy-Teile auf dem Blatt"), soll(vorher === await seiteJetzt(), "nach dem Drucken steht etwas anderes da als vorher"), await vergleicheSeiten(neu, alt, "nach dem Drucken"));
    await ende(neu, "P2"); await alt.context().close();
  }
});
if (process.env.VORHER) fall("P3", async () => pcVergleich("P3", "PC gleich wie im Stand " + process.env.VORHER, await starteServer({}, process.env.VORHER),
  ["schueler?sicht=warte", "schueler?sicht=inaktiv", "schueler?sicht=alle&notiz=offen", "schueler?klasse=B&lehrer=fl-1&suche=e", "schueler?lehrer=ohne&hinweis=1", "schueler?suche=xyz", "akte?id=s3&reiter=zahlungen", "akte?id=s3&reiter=notizen", "einstellungen?thema=preise", "aufgaben",
   "kalender?ansicht=woche", "kalender?ansicht=woche&wl=fl-2&auto=fz-2", "kalender?ansicht=monat", "kalender?ansicht=monat&lehrer=fl-2", "kalender?ansicht=jahr", "kalender?ansicht=jahr&lehrer=fl-1&auto=fz-1", "kalender?tag=2026-12-04&lehrer=fl-1,fl-3&auto=fz-1", "kalender?lehrer=keiner", "kalender?auto=keiner", "kalender?ksuche=mu", "kalender?tag=2024-09-30"]));

/* ================= F: Farben ================= */
// Sucht im obersten Fenster (sonst auf der Seite): dunkle Flächen, zu blasse Schrift, seitliches Scrollen
const farbSuche = () => {
  const zahl = (c) => { const f = c.match(/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.]+))?/); if (f) return [f[1] * 255, f[2] * 255, f[3] * 255, f[4] === undefined ? 1 : +f[4]]; const a = (c.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number); return [a[0], a[1], a[2], a[3] === undefined ? 1 : a[3]]; };
  const ueber = (o, u) => [0, 1, 2].map((i) => o[i] * o[3] + u[i] * (1 - o[3])).concat(1);
  const hell = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const kontrast = (a, b) => { const x = hell(a), y = hell(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const grund = (e) => { const lagen = []; for (let x = e; x; x = x.parentElement) { const c = zahl(getComputedStyle(x).backgroundColor); lagen.push(c); if (c[3] === 1) break; } return lagen.reverse().reduce((g, c) => ueber(c, g), [255, 255, 255, 1]); };
  const deckung = (e) => { let o = 1; for (let x = e; x; x = x.parentElement) o *= +getComputedStyle(x).opacity; return o; };
  const wurzel = [...document.querySelectorAll("dialog[open]")].pop() || document.body, aus = new Set();
  if (hell(zahl(getComputedStyle(document.body).backgroundColor)) < 0.99) aus.add("Grund nicht weiß " + getComputedStyle(document.body).backgroundColor);
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) aus.add("seitlich " + (document.documentElement.scrollWidth - document.documentElement.clientWidth) + " px zu breit");
  for (const e of [wurzel, ...wurzel.querySelectorAll("*")]) {
    if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.matches(".haken:not(.an),.hb-balken")) continue; // leerer Haken (Zeichen absichtlich unsichtbar), farbiger Balken im Diagramm
    const r = e.getBoundingClientRect(), s = getComputedStyle(e), name = e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + "." + (e.getAttribute("class") || ""); if (r.width < 2 || r.height < 2) continue;
    const g = grund(e), knopf = e.closest("button,a,.zahl,.h-bild,[aria-pressed],[aria-current]");
    if (!knopf && r.width * r.height > 4000 && zahl(s.backgroundColor)[3] > 0.5 && hell(g) < 0.35) aus.add(`dunkle Fläche ${name} ${s.backgroundColor}`);
    const eigen = [...e.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim()) || (e.tagName === "INPUT" && e.value && !/checkbox|radio/.test(e.type));
    if (!eigen || e.closest("[aria-hidden=true],:disabled") && !e.closest(".h-mitte,.h-rechts,.h-kreis,.h-ring") || !parseFloat(s.fontSize)) continue;
    const f = zahl(s.color); f[3] *= deckung(e); const k = kontrast(ueber(f, g), g);
    if (k < 4.5) aus.add(`Kontrast ${k.toFixed(2)} ${name} „${(e.value || e.textContent).trim().slice(0, 25)}“`);
  }
  return [...aus];
};
const SEITEN = ["heute", "heute?f=aufgaben", "heute?f=termine", "mehr", "kalender", "kalender?ansicht=woche", "kalender?ansicht=monat", "kalender?ansicht=jahr", "schueler", "anmeldungen", "aufgaben", "akte?id=s3", "akte?id=s3&reiter=notizen", "akte?id=s3&reiter=konto",
  "akte?id=s3&reiter=nachweis", "akte?id=s3&reiter=vertrag", "pruefungen", "fristen", "zahlungen", "fahrchecks", "zahlen", "zahlen?liste=praxis", "fehler", "verlauf", "team", "flotte", "urlaub", "schichtplan", "angebote", "arbeitszeit", "backups", "strecken", "neuigkeiten",
  "einstellungen", "einstellungen?thema=vorlagen", "einstellungen?thema=vertrag", "einstellungen?thema=team", "einstellungen?thema=darstellung", "auslastung", "preise", "verkaeufe", "konto", "belege"];
fall("F1", async () => { // Wächter: jede Dunkel-Regel, die das Büro lädt, gilt nur am PC
  const PC = /\(prefers-color-scheme: ?dark\) and \(min-width:901px\) and \(min-height:501px\), ?\(prefers-color-scheme: ?dark\) and \(min-width:901px\) and \(pointer:fine\)/g;
  const html = await lies("buero.html"), dateien = [...html.matchAll(/(?:src|href)="([^"?]+\.(?:js|css))"/g)].map((x) => x[1]).filter((x) => !x.startsWith("vendor/")), falsch = [];
  const offline = ((await lies("sw.js")).match(/BUERO_OFFLINE = `([\s\S]*?)`;/) || [])[1] || "";
  for (const [name, inhalt] of [["buero.html", html], ["Offline-Seite in sw.js", offline], ...await Promise.all(dateien.map(async (d) => [d, await lies(d)]))])
    for (const z of inhalt.replace(PC, "").matchAll(/prefers-color-scheme/g)) falsch.push(`${name}: ${inhalt.replace(PC, "").slice(Math.max(0, z.index - 40), z.index + 40)}`);
  pruefe("F1", `keine Dunkel-Regel ohne die PC-Bedingung (${dateien.length} Dateien)`, soll(dateien.length > 40 && offline.length > 500, "Dateien nicht gefunden", dateien.length), falsch);
});
for (const [id, w, h, rolle] of [["F2", 412, 915, "leitung"], ["F3", 915, 412, "leitung"], ["F4", 360, 740, "buero"]]) fall(id, async () => { // jede Seite bei dunklem Gerät; quer (915) steht der PC-Aufbau, aber hell
  const p = await seite({ w, h, rolle }), funde = {}, dunkel = {};
  for (const s of SEITEN) {
    await gehe(p, s); await p.evaluate(() => document.querySelectorAll("#ansicht details").forEach((d) => { d.open = true; }));
    // quer steht der alte PC-Aufbau: dort zählen Grund und dunkle Flächen, die Schriftfarben sind die vom PC in hell
    for (const f of await p.evaluate(farbSuche)) (w > 900 && /^(Kontrast|seitlich)/.test(f) ? dunkel : funde)[f] = s;
  }
  pruefe(id, `${SEITEN.length} Seiten hell und lesbar bei dunklem Gerät (${w} x ${h})`, Object.entries(funde).map(([f, s]) => `#${s}: ${f}`)); await ende(p, id);
});
const FENSTER = { "Neuer Schüler": "schuelerDialog(null)", "Schüler": "schuelerDialog('s3')", "Aufgabe": "aufgabeDialog()", "Termin": "terminDialog(S.termine[0].id)", "Frist": "fristenDialog('s3')", "Prüfung": "ergebnisDialog(S.pruefungstermine[0].id)",
  "Zahlung ausstehend": "zahlungAusstehendDialog('s3')", "Auto": "fahrzeugDialog(null)", "Person": "personDialog(S.personen[0].id)", "Vertrag": "BVertrag.vertragDialog('s3')", "Beleg": "belegDialog('s3')", "Nachweis": "nachweisDialog('s3')", "Urlaub": "urlaubDialog()",
  "Glocke": "document.getElementById('glocke').click()", "Gespräch": "document.querySelector('[data-hgespraech]').click()", "Frage": "bestaetige('Eingaben verwerfen?', 'Der Text ist noch nicht gespeichert.', 'Ja, verwerfen', 'Weiter bearbeiten', true)" };
fall("F5", async () => {
  const p = await seite(), funde = [];
  for (const [name, ruf] of Object.entries(FENSTER)) {
    await gehe(p, "heute"); const auf = await p.evaluate((x) => { try { eval(x); return ""; } catch (e) { return String(e); } }, ruf); await ruhe(p, 300);
    if (auf || (await stand(p)).fenster !== 1) funde.push(`${name}: geht nicht auf ${auf}`);
    funde.push(...(await p.evaluate(farbSuche)).filter((f) => !/^Grund/.test(f)).map((f) => name + ": " + f)); await bild(p, "fenster_" + name);
    await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); await ruhe(p, 350);
  }
  pruefe("F5", `${Object.keys(FENSTER).length} Fenster hell und lesbar`, funde); await ende(p, "F5");
});
fall("F6", async () => { // vor der Anmeldung: noch bevor buero-handy.js umschaltet
  const offline = (await lies("sw.js")).match(/BUERO_OFFLINE = `([\s\S]*?)`;/)[1], VOR = {
    "Anmeldung": { ohneKonto: true, da: "#login" }, "Wer bedient": { rolle: "buero", da: "#werNamen" }, "PIN": { rolle: "buero", da: "#pinFeld", dann: () => document.querySelector("#werListe button").click() },
    "Nutzungsbedingungen": { daten: (t) => { t.profiles.find((x) => x.id === "ad-1").agb_akzeptiert_version = null; }, da: "#agbText" }, "Gesperrt": { daten: (t) => { t.profiles.find((x) => x.id === "ad-1").aktiv = false; }, da: "#hinweis" }, "Offline-Seite": { offline: true, da: "h1" } };
  for (const [name, v] of Object.entries(VOR)) {
    const funde = [];
    for (const [w, h] of [[412, 915], [915, 412]]) {
      const p = await seite({ ...v, w, h, laden: false });
      if (v.offline) await p.setContent(offline); await p.waitForSelector(v.dann ? "#werNamen" : v.da, { state: "visible" }); if (v.dann) { await ruhe(p); await p.evaluate(v.dann); await p.waitForSelector(v.da, { state: "visible" }); } await ruhe(p, 200);
      funde.push(...(await p.evaluate(farbSuche)).map((f) => `${w}: ${f}`)); await bild(p, `vor_${name}_${w}`); await p.context().close();
    }
    pruefe("F6", name + " hell und lesbar, hochkant und quer", funde);
  }
});
fall("F7", async () => { // Hausregeln „Ohne KI-Look“ für die neuen Teile
  const css = (await lies("buero-handy.css")).replace(/\/\*[\s\S]*?\*\//g, ""), js = await lies("buero-handy.js"), p = await seite({ rolle: "buero" });
  const sichtbar = []; for (const s of ["heute", "heute?f=aufgaben", "heute?f=termine", "mehr", "schueler", "schueler?sicht=warte", "schueler?sicht=inaktiv&klasse=B", "schueler?suche=xyz", "kalender", "kalender?lehrer=fl-1", "kalender?ansicht=woche", "kalender?ansicht=monat", "kalender?ansicht=jahr", "kalender?ksuche=mu"]) { await gehe(p, s); await p.evaluate(() => document.querySelectorAll("#ansicht details").forEach((d) => { d.open = true; })); sichtbar.push(await p.evaluate(() => [...document.querySelectorAll(".h-leiste,#ansicht,.seite,.kopf")].map((e) => e.innerText).join("\n"))); }
  const t = sichtbar.join("\n"), zeichen = t.match(/ · |[→←↑↓↗»›✓✔✕★●]|\p{Extended_Pictographic}/gu);
  pruefe("F7", "keine Schatten, Verläufe, Großbuchstaben-Etiketten, Pfeile, Zeichen-Symbole", soll(!/box-shadow:(?!none)|text-shadow|drop-shadow|linear-gradient(?!\(180deg,var\(--line-soft\))|radial-gradient|text-transform:uppercase|backdrop-filter/.test(css), "Regel in buero-handy.css"), soll(!/\p{Emoji_Presentation}/u.test(js), "Emoji in buero-handy.js"), soll(!zeichen, "Zeichen auf der Seite", zeichen)); await ende(p, "F7");
});

/* ================= R: Rollen ================= */
const NAV = () => ({ soll: BEREICHE.filter((b) => b.leiste !== false && (!b.wenn || b.wenn())).map((b) => b.id).sort(), da: [...document.querySelectorAll("#nav a,.h-leiste a")].filter((a) => a.checkVisibility()).map((a) => a.getAttribute("href").slice(1)).filter((x) => x !== "mehr").sort() });
const SICHTBAR = (ids) => Object.fromEntries(ids.map((i) => [i, document.getElementById(i).checkVisibility()]));
for (const [id, rolle, erwartet] of [["R1", "leitung", { kopfWer: false, werSperren: false, werWechseln: false, werPinAendern: false, schulWahl: false }], ["R2", "fahrend", { kopfWer: false, werSperren: false, werWechseln: false, werPinAendern: false, schulWahl: false }],
  ["R3", "buero", { kopfWer: true, werSperren: true, werWechseln: true, werPinAendern: true, schulWahl: false }], ["R4", "super", { kopfWer: false, werSperren: false, werWechseln: false, werPinAendern: false, schulWahl: true }]]) fall(id, async () => {
  const p = await seite({ rolle }), pc = await seite({ rolle, w: 1366, h: 860 }), amPc = (await pc.evaluate(NAV)).da; await pc.context().close();
  await leiste(p, "mehr"); await bild(p, "mehr_" + rolle);
  const n = await p.evaluate(NAV);
  pruefe(id, `${rolle}: alle ${amPc.length} Bereiche vom PC über Leiste oder „Mehr“`, soll(amPc.length >= 12, "zu wenige Bereiche", amPc), gleich(n.da, amPc, "Bereiche"), gleich(n.soll, amPc, "Liste BEREICHE"));
  const ids = ["abmelden", "glocke", "neuLaden", ...Object.keys(erwartet)], da = await p.evaluate(SICHTBAR, ids);
  const doppelt = await p.evaluate(() => { const l = [...document.querySelectorAll("[id]")].map((e) => e.id); return l.filter((x, i) => l.indexOf(x) !== i); });
  pruefe(id, `${rolle}: Abmelden, Glocke, Neu laden und die eigenen Knöpfe`, gleich(da, { abmelden: true, glocke: true, neuLaden: true, ...erwartet }, "sichtbar"), gleich(doppelt, [], "keine doppelte Kennung"));
  const wege = [];
  for (const b of n.da.filter((x) => !["heute", "schueler", "kalender"].includes(x))) {
    await p.click(`#nav a[href="#${b}"]`); await ruhe(p, 160); const s = await stand(p); if (s.bereich !== b || s.zurueckKnopf || s.aktiv !== "mehr") wege.push(b + " " + kurz(s));
    await p.goBack(); await ruhe(p, 200); if ((await stand(p)).bereich !== "mehr") wege.push("von " + b + " nicht zurück zu „Mehr“");
  }
  pruefe(id, `${rolle}: Mehr, Bereich, Zurück-Taste, Mehr`, wege);
  await tipp(p, "#glocke"); const g = (await stand(p)).fenster; await zurueck(p); await p.evaluate(() => sessionStorage.setItem("test-abgemeldet", "1")); await tipp(p, "#abmelden"); await p.waitForSelector("#login", { state: "visible" }); // Abmelden lädt die Seite neu
  pruefe(id, `${rolle}: Glocke öffnet, Abmelden führt zur Anmeldung ohne Leiste`, gleich(g, 1, "Fenster der Glocke"), soll(await p.evaluate(() => document.getElementById("login").checkVisibility() && ![...document.querySelectorAll(".h-leiste")].some((x) => x.checkVisibility())), "Anmeldung nicht frei zu sehen")); await ende(p, id);
});
fall("R5", async () => { // PIN-Sperre deckt die Leiste ab, danach arbeitet eine andere Person
  const p = await seite({ rolle: "buero", daten: (t) => t.schueler_aufgaben.push({ ...t.schueler_aufgaben[0], id: "nur-mia", schueler_id: null, text: "Nur für Mia", fuer_person_id: "bp-1", faellig_am: null, erstellt_am: "2026-11-20T08:00:00Z" }) });
  const mia = () => p.locator('[data-hgespraech="nur-mia"]').count(), vorher = await mia(), zuerst = await text(p, "#rollenStreifen");
  await tipp(p, "#kopfWer");
  const zu = await p.evaluate(() => { const l = document.querySelector(".h-leiste"), r = l.getBoundingClientRect(), zu = l.closest("[inert]"); if (zu) zu.inert = false; const oben = document.elementFromPoint(r.left + r.width / 10, r.top + r.height / 2); if (zu) zu.inert = true; /* was wirklich obenauf liegt */ return { inert: !!zu, abgedeckt: !!(oben && oben.closest("#wer")) }; });
  await p.keyboard.press("Tab"); const fokus = await p.evaluate(() => !!document.activeElement.closest("#wer"));
  pruefe("R5", "Sperren: Leiste ist abgedeckt und nicht bedienbar", gleich({ ...zu, fokus }, { inert: true, abgedeckt: true, fokus: true }, "gesperrt"));
  await anmelden(p, "Mia Muster", "5917"); await bis(p, () => S.sitzung && S.sitzung.name === "Mia Muster", "Mia angemeldet"); await ruhe(p, 500);
  const dlg = p.locator("dialog[data-festhalten][open] footer .haupt"); if (await dlg.count()) { await dlg.click(); await ruhe(p); }
  pruefe("R5", "Nach dem Wechsel: Eingang der neuen Person", soll(/Paula/.test(zuerst) && /Mia/.test(await text(p, "#rollenStreifen")), "Name im Streifen", zuerst), gleich([vorher, await mia()], [0, 1], "Aufgabe nur für Mia"));
  await leiste(p, "mehr"); await tipp(p, "#werWechseln"); const w = await p.isVisible("#werListe"); await p.click("#werZu"); await tipp(p, "#werPinAendern");
  pruefe("R5", "Wechseln und PIN ändern aus „Mehr“", soll(w, "Namensliste fehlt"), soll(/PIN/.test(await text(p, "#pinTitel")), "PIN-Fenster fehlt")); await ende(p, "R5");
});
fall("R6", async () => { // Super-Admin wechselt die Fahrschule
  const p = await seite({ rolle: "super" }), eins = await text(p, ".h-schule");
  await leiste(p, "mehr"); await p.selectOption("#schulWahl", { index: 1 }); await bis(p, () => !/lade/.test(document.getElementById("statusText").textContent), "neu geladen"); await ruhe(p, 500); await leiste(p, "heute"); const zwei = await text(p, ".h-schule");
  pruefe("R6", "Fahrschule wechseln, Name steht auf „Heute“", soll(eins && zwei && eins !== zwei, "Name", [eins, zwei]), gleich(await p.evaluate(() => S.fs.name), zwei, "gewählte Fahrschule")); await ende(p, "R6");
});
fall("R7", async () => { // Unter dem Namen liegt die Ziffer 7. Zeichnet sich dahinter gerade „Heute“ neu (Daten kommen an), zählt sie trotzdem
  for (const [w, h] of [[360, 740], [412, 915]]) {
    const p = await seite({ w, h, rolle: "buero" }); await p.evaluate(() => { beendeSitzung(); zeigeWer(); }); await ruhe(p, 900); const r = await p.locator("#werListe button", { hasText: "Paula Muster" }).boundingBox(), sieben = async () => p.locator('#pinFeld [data-ziffer="7"]').boundingBox();
    const x = r.x + r.width / 2, y = r.y + r.height / 2; await p.touchscreen.tap(x, y); await ruhe(p, 600); const z = await sieben(), drunter = Math.hypot(z.x + z.width / 2 - x, z.y + z.height / 2 - y) < 30; await p.evaluate(() => zeichne()); await p.touchscreen.tap(z.x + z.width / 2, z.y + z.height / 2); await ruhe(p, 100);
    pruefe("R7", `PIN-Fenster: erste Ziffer an der Stelle des Namens geht nicht verloren, wenn dahinter Daten ankommen (${w})`, gleich([w === 360 || drunter, await p.evaluate(() => PIN.eingabe)], [true, "7"], "Ziffer unter dem Namen, Eingabe")); await ende(p, "R7");
  }
});

/* ================= E: Eingang ================= */
// Vergleicht den Eingang mit der PC-Fassung derselben Daten. Liefert Probleme und die Ziele aller Warnungen
const eingangPruefen = () => {
  const aus = [], f = (t) => aus.push(t), pc = document.createElement("template"); pc.innerHTML = renderHeute(); // PC-Text aus denselben Daten
  const hier = document.getElementById("ansicht"), ziel = (a) => a.getAttribute("href") + (a.dataset.luliste ? " " + a.dataset.luliste : "");
  const pcWarn = [...pc.content.querySelectorAll(".aufgaben>a")], hWarn = [...hier.querySelectorAll("a.h-zeile")].filter((a) => !["#anmeldungen", "#flotte"].includes(a.getAttribute("href")));
  if (JSON.stringify(pcWarn.map(ziel).sort()) !== JSON.stringify(hWarn.map(ziel).sort())) f("Ziele am PC " + pcWarn.map(ziel).sort() + " am Handy " + hWarn.map(ziel).sort());
  const gruppen = [...hier.querySelectorAll(".h-gruppe")].filter((g) => !/Termin/.test(g.textContent)).map((g) => { const rest = g.nextElementSibling.nextElementSibling; const zeilen = [...g.nextElementSibling.children, ...(rest && rest.matches(".h-rest") ? rest.querySelectorAll(".h-zeile") : [])]; return { rot: g.classList.contains("rot"), zahl: +g.querySelector("span").textContent, zeilen, sofort: g.nextElementSibling.children.length }; });
  for (const g of gruppen) { if (g.zahl !== g.zeilen.length) f(`Gruppe sagt ${g.zahl}, zeigt ${g.zeilen.length}`); if (g.sofort > 8) f("mehr als 8 Zeilen offen"); }
  const n = gruppen.reduce((s, g) => s + g.zahl, 0), titel = document.getElementById("titel").textContent, leiste = document.querySelector('[data-hpunkt="heute"] .h-zahl').textContent, rot = gruppen.filter((g) => g.rot).reduce((s, g) => s + g.zahl, 0);
  if (titel !== (n ? `Noch ${n} offen` : "Alles erledigt")) f(`Titel „${titel}“ bei ${n} Zeilen`);
  if (leiste !== (rot ? String(rot) : "")) f(`Leiste ${leiste} bei ${rot} roten Zeilen`);
  // Rote PC-Warnung nie versteckt unter „weitere Hinweise“; ihre Zahl steht auch am Handy
  const hinweise = [...hier.querySelectorAll(".h-klappe a.h-zeile")].map(ziel);
  for (const a of pcWarn) {
    const z = a.querySelector("b"), kandidaten = hWarn.filter((x) => ziel(x) === ziel(a));
    if (z && !kandidaten.some((x) => new RegExp("(^|\\D)" + z.textContent + "(\\D|$)").test(x.textContent))) f("Zahl fehlt: " + a.textContent);
    if (a.classList.contains("rot") && kandidaten.length === 1 && hinweise.includes(ziel(a))) f("Rot steht unter Hinweise: " + a.textContent);
  }
  // Aufgaben (auch die dringenden) und Autofristen vollständig
  const ids = (w) => [...w.querySelectorAll("[data-hagerledigt]")].map((b) => b.dataset.hagerledigt).sort();
  const pcFuer = pc.content.querySelector(".fuer-dich"); pcFuer.querySelectorAll("details").forEach((d) => d.remove()); // ohne „Kürzlich erledigt“ und „Von dir an andere“
  if (JSON.stringify(ids(pcFuer)) !== JSON.stringify(ids(hier))) f("Aufgaben am PC " + ids(pcFuer) + " am Handy " + ids(hier));
  if (FP.faelligListe().length !== hier.querySelectorAll("[data-fp-auto]").length) f("Autofristen " + FP.faelligListe().length + " / " + hier.querySelectorAll("[data-fp-auto]").length);
  if (/undefined|null|NaN|\[object/.test(hier.innerText)) f("Text: " + hier.innerText.match(/.{0,30}(undefined|null|NaN|\[object).{0,30}/)[0]);
  return { aus, ziele: [...new Set(pcWarn.map((a) => (a.classList.contains("rot") ? "rot " : "") + ziel(a)))], n };
};
fall("E1", async () => {
  for (const rolle of ["leitung", "buero", "super"]) { const p = await seite({ rolle }), e = await p.evaluate(eingangPruefen); await bild(p, "heute_" + rolle); pruefe("E1", `${rolle}: jede PC-Warnung und Aufgabe steht im Eingang, Titel und Leiste zählen richtig (${e.n})`, soll(e.n > 5, "zu wenig Beispieldaten", e.n), e.aus); await ende(p, "E1"); }
});
fall("E2", async () => { // 60 gewürfelte Datenlagen (fester Startwert): alle Arten von Warnungen kommen vor
  const p = await seite({ rolle: "buero" });
  const wurf = `(() => { let r = 7; const w = () => (r = (r * 16807) % 2147483647) / 2147483647, eins = (l) => l[Math.floor(w() * l.length)], tag = (von, bis) => KR.addDaysISO("${HEUTE}", Math.floor(von + w() * (bis - von)));
    const pruefen = ${eingangPruefen}, aus = [], ziele = new Set(), alleTermine = S.termine.slice(); let am = Date.now();
    for (let i = 0; i < 60; i++) {
      const viel = i % 3 === 0 ? 0.5 : 0.06; // mal viele Fälle, mal nur einzelne (Einzahl-Texte)
      for (const s of S.schueler) { s.vertrag_am = w() < viel ? eins([null, tag(-800, -300)]) : tag(-60, 0); s.reakt_status = eins(["bezahlt", "pruefen", "befreit"]); s.reakt_bezahlt_bis = !s.vertrag_am ? null : w() < viel ? tag(-60, 40) : tag(100, 300); s.antrag_am = w() < viel ? tag(-420, -300) : tag(-60, 0); s.theorie_frist_bis = w() < viel ? tag(-40, 40) : null;
        s.theorie_bestanden_am = null; s.theorie_abgeschlossen_am = w() < viel ? tag(-760, -300) : null; s.fahrlehrer_id = w() < viel / 2 ? null : eins(S.lehrer).id; s.ausbildungsart = w() < viel ? "umschreibung" : "ersterwerb"; s.auslands_fs = [{ land: eins(["Türkei", "Indien", "Quatsch"]) }]; s.wohnsitz_de_seit = w() < .8 ? tag(-240, -100) : null; }
      for (const l of S.lehrer) { l.aktiv = w() > viel / 3; l.fuehrerschein_bis = w() < viel ? tag(-40, 40) : null; l.sz95_bis = w() < viel ? tag(-40, 40) : null; }
      for (const x of S.pruefungstermine) { x.datum = tag(-20, 20); x.status = eins(["geplant", "geplant", "bestanden", "abgesagt"]); }
      const ruht = i % 2 ? S.schueler.slice(0, 1 + i % 3).map((s) => s.id) : []; S.termine = alleTermine.filter((t) => !ruht.includes(t.schueler_id) || t.datum < tag(-40, -39)); // wer lange nicht gefahren ist
      for (const v of S.verkaeufe) v.status = eins(["empfohlen", "bezahlt"]);
      for (const n of S.notizen) n.erledigt_am = w() < .7 ? tag(-5, 0) : null;
      for (const t of S.termine) if (t.art === "ersthilfe" || w() < .004) { t.art = eins(["ersthilfe", "fahrstunde"]); t.kurs_bezahlt = w() < .5; }
      for (const a of S.aufgaben) { a.faellig_am = w() < .7 ? tag(-6, 6) : null; a.heute = w() < .1; a.dringend = w() < .2; a.erledigt_am = w() < .4 ? tag(-6, 0) + "T08:00:00Z" : null; a.fuer_person_id = eins([null, null, "bp-1", "bp-3"]); }
      for (const f of FP.stand().fristen) { f.faellig_am = eins([tag(-30, 0), "${HEUTE}", tag(1, 120)]); f.erledigt_am = null; }
      S.lcAbgleich = eins([null, { lauf_am: new Date(am).toISOString(), abweichungen: eins([0, 1, 4]), zahlen: { zu_viel: 2 } }, { lauf_am: "2026-12-01T08:00:00Z", abweichungen: 0 }]);
      if (location.hash !== "#heute") throw new Error(location.hash); wartIndex = null; zeichne(); const e = pruefen(); e.ziele.forEach((z) => ziele.add(z)); e.aus.forEach((x) => aus.push("Lage " + i + ": " + x));
    } return { aus, ziele: [...ziele].sort() }; })()`;
  const e = await p.evaluate(wurf);
  const alle = ["#fahrchecks?z=vor", "#fristen", "#fristen?ansicht=antrag", "#fristen?ansicht=ohne", "#fristen?ansicht=theorie", "#fristen?ansicht=umschreiber", "#heute ersthilfe", "#heute ohnefahrt", "#kalender", "#pruefungen", "#schueler?notiz=ungelesen", "#team", "#verkaeufe", "rot #fristen", "rot #fristen?ansicht=antrag", "rot #fristen?ansicht=umschreiber", "rot #kalender", "rot #pruefungen?ansicht=ergebnis", "rot #schueler", "rot #schueler?lehrer=ohne", "rot #team"];
  pruefe("E2", `60 gewürfelte Datenlagen: PC und Eingang sagen dasselbe`, e.aus); pruefe("E2", `dabei kamen alle ${alle.length} Arten von Warnungen vor`, alle.filter((x) => !e.ziele.includes(x)).map((x) => "nie dabei: " + x)); await ende(p, "E2");
});
fall("E3", async () => { // Daten mit HTML und eine künftige Warnung ohne Handy-Angabe
  const BOESE = `<img src=x onerror="window.__xss=1">"'&`, p = await seite({ daten: (t) => {
    for (const s of t.schueler) { s.name = BOESE + " " + s.name; s.klasse = `<i>`; s.telefon = `<b>1"`; } for (const l of t.profiles) if (l.id.startsWith("fl")) { l.name = BOESE + l.id; l.fuehrerschein_bis = "2026-11-01"; }
    for (const a of t.schueler_aufgaben) { a.text = BOESE + a.id; a.notiz = BOESE; a.bearbeiter = BOESE; } for (const b of t.buero_personen) b.name = BOESE + b.id; for (const x of t.kalender_termine) x.fahrzeug = BOESE; for (const f of t.fahrschule_fahrzeuge) f.name = BOESE;
  } });
  const alt = await p.evaluate(eingangPruefen);
  await p.evaluate(() => { const vorher = heuteWarnungen; window.heuteWarnungen = () => vorher().concat({ html: '<a class="aufgabe rot" href="#team"><b>3</b> neue Sorte &amp; &lt;i&gt;Text&lt;/i&gt;</a>', handy: null }, { html: '<a class="aufgabe" href="#verkaeufe?neu=1"><b>2</b> neue ruhige Sorte</a>', handy: null }); zeichne(); });
  const neu = await p.evaluate(eingangPruefen), rot = await p.evaluate(() => { const z = [...document.querySelectorAll("a.h-zeile")].find((x) => /neue Sorte/.test(x.textContent)); return z && { text: z.querySelector(".h-satz").textContent, hinweis: !!z.closest(".h-klappe") }; });
  pruefe("E3", "künftige Warnung ohne Handy-Angabe steht mit vollem Text da, Rot unter Überfällig", neu.aus, gleich(neu.n, alt.n + 1, "zählt mit"), gleich(rot, { text: "3 neue Sorte & <i>Text</i>", hinweis: false }, "Zeile"));
  for (const s of ["heute?f=aufgaben", "heute?f=termine", "mehr", "heute"]) await gehe(p, s); await p.evaluate(() => document.querySelector("[data-hgespraech]").click()); await ruhe(p, 400);
  pruefe("E3", "Namen und Texte mit HTML bleiben Text", soll(!(await p.evaluate(() => window.__xss || document.querySelectorAll("#ansicht img,dialog img,.seite .h-zusatz img,#ansicht i").length)), "HTML aus Daten wurde ausgeführt"), soll((await text(p, "dialog.h-gespraech")).includes("<img src=x"), "Text fehlt")); await ende(p, "E3");
});
const VIELE = (t) => { for (let i = 0; i < 30; i++) t.schueler_aufgaben.push({ ...t.schueler_aufgaben[4], id: "viel-" + i, text: "Aufgabe Nummer " + i, faellig_am: i < 20 ? "2026-11-2" + (i % 10) : null }); };
fall("E4", async () => { // viele Zeilen und die vier Filter
  const p = await seite({ rolle: "buero", daten: VIELE });
  const e = await p.evaluate(eingangPruefen), rest = p.locator(".h-rest").first(); const vorher = await p.locator('[data-hgespraech^="viel-"]:visible').count(); await rest.locator("summary").click(); await p.evaluate(() => zeichne()); await ruhe(p);
  pruefe("E4", "über 8 Zeilen: „Alle N zeigen“, die Titelzahl zählt alle, bleibt beim Neuzeichnen offen", e.aus, soll(e.n > 35, "Anzahl", e.n), soll(vorher <= 16 && await p.locator('[data-hgespraech^="viel-"]:visible').count() > vorher, "klappt nicht auf"));
  const zeigt = () => p.evaluate(() => ({ hash: location.hash, gewaehlt: document.querySelector('.h-filter [aria-pressed="true"]').dataset.hfilter, warnungen: !!document.querySelector("a.h-zeile,[data-fp-auto]"), aufgaben: !!document.querySelector("[data-hgespraech]"), termine: document.querySelectorAll("[data-htermin]").length > 3, ohneEile: /Ohne Eile/.test(document.getElementById("ansicht").textContent), kreise: !!document.querySelector(".h-kreise"), titel: document.getElementById("titel").textContent }));
  const t = "Noch " + e.n + " offen", soller = { eilig: { warnungen: true, aufgaben: true, termine: false, ohneEile: false, kreise: false }, aufgaben: { warnungen: false, aufgaben: true, termine: false, ohneEile: true, kreise: false }, termine: { warnungen: false, aufgaben: false, termine: true, ohneEile: false, kreise: false }, alles: { warnungen: true, aufgaben: true, termine: false, ohneEile: true, kreise: true } };
  const laenge = await p.evaluate(() => history.length), falsch = [];
  for (const [f, s] of Object.entries(soller)) { await tipp(p, `[data-hfilter="${f}"]`); falsch.push(gleich(await zeigt(), { hash: f === "alles" ? "#heute" : "#heute?f=" + f, gewaehlt: f, ...s, titel: t }, f)); }
  pruefe("E4", "Filter zeigen nur ihren Teil und stehen in der Adresse, ohne Schritte im Verlauf", falsch, gleich(await p.evaluate(() => history.length), laenge, "Verlauf"));
  await gehe(p, "heute?alle=1"); const a = await text(p);
  pruefe("E4", "„Aufgaben“ zeigt auch später fällige, an andere vergebene und den Weg zu allen", gleich(await p.getAttribute('[data-hfilter="aufgaben"]', "aria-pressed"), "true", "?alle=1"), ["Später", "Alle offenen Aufgaben", "Kürzlich erledigt"].map((x) => soll(a.includes(x), x + " fehlt")), gleich(await p.getAttribute(".h-fuss a", "href"), "#aufgaben?f=alle", "Ziel")); await ende(p, "E4");
});
const TERMIN = (id, fl, von, bis, mehr) => ({ id, fahrschule_id: "fs-test-1", fahrlehrer_id: fl, schueler_id: "s1", datum: HEUTE, von, bis, art: "fahrstunde", status: "geplant", geloescht: false, ...mehr });
const kreise = (p) => p.evaluate(() => [...document.querySelectorAll(".h-kreise a")].map((a) => { const k = a.cloneNode(true); k.querySelector(".h-ring b").remove(); return k.textContent.replace(/\s+/g, " ").trim(); })); // ohne die Anfangsbuchstaben
fall("E5", async () => { // es ist 9:30 Uhr
  const p = await seite({ daten: (t) => { t.kalender_termine = [TERMIN("ohneEnde", "fl-1", "09:00", null), TERMIN("kurz", "fl-2", "09:00", "10:00"), TERMIN("lang", "fl-2", "09:15", "11:30", { schueler_id: "s2" }), TERMIN("ausgefallen", "fl-3", "09:00", "11:00", { payload: { status: "abgebrochen" } }),
    TERMIN("ohneZeit", "fl-3", null, null, { schueler_id: null, art: "theorie" }), TERMIN("nacht", "fl-3", "23:00", "00:30"), TERMIN("block", "fl-4", "08:00", "12:00", { art: "block" }), TERMIN("vorbei", "fl-1", "08:00", "08:45"), TERMIN("abgesagt", "fl-4", "13:00", "14:00", { status: "abgesagt" })]; } });
  const k = await kreise(p);
  pruefe("E5", "Kreise: ohne Ende, zwei zugleich, ausgefallen, blockiert, frei bis", gleich(k.slice(0, 4), ["läuft Anton mit Lena", "bis 11:30 Berta mit Jonas, bis 11:30 Uhr", "Cem kein Termin bis 23:00", "Dario heute keine Termine"], "Kreise"));
  await tipp(p, '[data-hfilter="termine"]'); const g = await p.evaluate(() => [...document.querySelectorAll(".h-gruppe")].map((h) => h.textContent + ": " + [...h.nextElementSibling.querySelectorAll("[data-htermin]")].map((b) => b.dataset.htermin)));
  pruefe("E5", "Termine: ohne Uhrzeit zuerst, dann läuft, kommt, vorbei; ausgefallen mit Vermerk", gleich(g, ["Ohne Uhrzeit 1: ohneZeit", "Läuft gerade 3: ohneEnde,kurz,lang", "Kommt noch 2: abgesagt,nacht", "Schon vorbei 2: vorbei,ausgefallen"], "Gruppen"), soll(/abgebrochen/.test(await text(p, '[data-htermin="ausgefallen"]')), "Vermerk fehlt")); await bild(p, "termine");
  await tipp(p, '[data-htermin="nacht"]'); const f = await stand(p); await zurueck(p); await leiste(p, "heute"); await tipp(p, ".h-kreise a", 1);
  pruefe("E5", "Tipp auf Termin öffnet ihn, Tipp auf Kreis den Kalender dieser Person", gleich(f.fenster, 1, "Fenster"), soll(/^#kalender\?.*lehrer=fl-2/.test((await stand(p)).hash), "Adresse", (await stand(p)).hash));
  // Eine Stunde später, das Handy war aus: die Uhrzeiten stimmen wieder, sobald die Seite zu sehen ist
  await leiste(p, "heute"); await p.clock.setSystemTime(new Date("2026-12-02T11:45:00+01:00")); await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await ruhe(p);
  pruefe("E5", "nach einer Pause wieder die richtige Uhrzeit", soll(!(await kreise(p)).some((x) => /11:30|läuft/.test(x)), "alte Zeit", await kreise(p))); await ende(p, "E5");
});
fall("E6", async () => { // Namen und viele Fahrlehrer
  const p = await seite({ w: 360, h: 740, rolle: "super", daten: (t) => { const v = t.profiles.find((x) => x.id === "fl-1"); t.profiles.find((x) => x.id === "fl-2").name = "Anton Zander"; for (let i = 0; i < 8; i++) t.profiles.push({ ...v, id: "neu-" + i, name: "Maximilian-Alexander" + i + " Schmidt-Rottenburg", email: `n${i}@example.org` }); } });
  const k = await p.evaluate(() => { const r = document.querySelector(".h-kreise"); return { n: r.children.length, namen: [...r.querySelectorAll("strong")].map((x) => x.textContent), wischbar: r.scrollWidth > r.clientWidth, breit: document.documentElement.scrollWidth - document.documentElement.clientWidth, hoch: Math.max(...[...r.children].map((a) => a.getBoundingClientRect().height)) }; });
  pruefe("E6", "12 Fahrlehrer: Reihe wischbar, gleiche Vornamen mit Buchstabe, lange Namen gekürzt, Super-Admin ohne Termin fehlt", gleich([k.n, k.wischbar, k.breit], [12, true, 0], "Reihe"), soll(k.namen.includes("Anton M.") && k.namen.includes("Anton Z."), "Vornamen", k.namen), soll(k.hoch < 135, "zu hoch", k.hoch)); await bild(p, "zwoelf"); await ende(p, "E6");
  for (const w of [360, 412]) { // jeder unterrichtet gerade: Der Vorlese-Text je Kreis darf die Seite nicht breiter machen, sonst rückt „Mehr“ aus dem Bild (clientWidth, denn innerWidth wächst am Handy mit)
    const v = await seite({ w, h: 800, daten: (t) => { SIEBEN(t); } }), m = await v.evaluate(() => { const r = document.querySelector('.h-leiste [data-hpunkt="mehr"]').getBoundingClientRect(); return [document.querySelectorAll(".h-kreise a").length, document.documentElement.scrollWidth - document.documentElement.clientWidth, r.right <= document.documentElement.clientWidth]; });
    pruefe("E6", `sieben Fahrlehrer unterrichten gerade: Seite nicht breiter als der Bildschirm, „Mehr“ in der Leiste ist da (${w})`, gleich(m, [7, 0, true], "Kreise, zu breit, Mehr")); await ende(v, "E6");
  }
  const s = await seite({ rolle: "super", daten: (t) => { t.kalender_termine = [TERMIN("sa", "sa-1", "10:00", "11:00")]; t.profiles.find((x) => x.id === "sa-1").fahrschule_id = "fs-test-1"; } }), n = await s.locator('.h-kreise a[href*="sa-1"]').count(); await ende(s, "E6");
  const f = await seite({ rolle: "fahrend", daten: (t) => { t.kalender_termine = [TERMIN("fr", "ad-2", "09:00", "10:00")]; } }), fr = await f.locator('.h-kreise a[href*="ad-2"]').count(); await ende(f, "E6");
  const o = await seite({ daten: (t) => { t.kalender_termine = [TERMIN("b", "fl-1", "08:00", "12:00", { art: "block" })]; } }), ohne = await o.locator(".h-kreise").count(); await ende(o, "E6");
  pruefe("E6", "Super-Admin nur mit Termin, fahrende Leitung ist dabei, ohne Termine keine Reihe", gleich([n, fr, ohne], [1, 1, 0], "Kreise"));
});
fall("E7", async () => { // Autofristen und Zahlen
  const p = await seite({ daten: (t) => { t.schueler_pakete.find((x) => x.schueler_id === "s1").gesamt_cent += 50; } }); await p.evaluate((h) => { const an = S.fahrzeuge.map((a) => a.id), f = FP.stand().fristen.filter((x) => an.includes(x.fahrzeug_id) && !x.erledigt_am); f[0].faellig_am = KR.addDaysISO(h, -3); f[1].faellig_am = h; f[2].faellig_am = KR.addDaysISO(h, 9); zeichne(); }, HEUTE);
  const wo = await p.evaluate(() => { const aus = {}; for (const x of FP.faelligListe()) { const z = [...document.querySelectorAll(`[data-fp-auto="${x.a.id}"]`)].find((b) => b.textContent.includes(FPK.fristName(x.f).replace(/ \(.*/, ""))); let g = z && z.closest(".h-klappe") ? "Hinweise" : z && z.closest(".h-liste").previousElementSibling.textContent.replace(/ \d+$/, ""); aus[x.f.faellig_am] = g; } return aus; });
  pruefe("E7", "Autofristen: überfällig, heute, später stehen in der richtigen Gruppe", soll(/^Überfällig/.test(wo["2026-11-29"]) && wo[HEUTE] === "Heute dran" && wo["2026-12-11"] === "Hinweise", "Gruppen", wo));
  await tipp(p, ".h-gruppe.rot + .h-liste [data-fp-auto]"); const f = await stand(p), reiter = await p.evaluate(() => /Fristen/.test((document.querySelector('dialog[open] [aria-selected="true"], dialog[open] [aria-current="page"], dialog[open] [aria-pressed="true"]') || {}).textContent || "")); await zurueck(p);
  pruefe("E7", "Tipp öffnet die Fristen dieses Autos", gleich([f.fenster, reiter], [1, true], "Fenster"));
  const z = await p.evaluate(() => { const t = document.createElement("template"); t.innerHTML = kennzahlenHeute(); return { pc: Object.fromEntries([...t.content.querySelectorAll(".kz-kachel")].map((k) => [k.querySelector(".kz-name").textContent.trim(), k.querySelector(".kz-zahl").textContent.trim().replace(",00", "")])), handy: document.querySelector(".h-zahlen").innerText }; });
  const wert = (n) => (Object.entries(z.pc).find(([k]) => k.startsWith(n)) || [])[1];
  pruefe("E7", "Zahlenzeile nennt dieselben Zahlen wie die PC-Kacheln", [["Aktive Schüler", "aktive Schüler"], ["Fahrstunden heute", "UE heute"], ["Prüfungen bis", "Prüfung"], ["Zahlung", "Zahlung"], ["Offene Beträge", "offene Beträge"]].map(([pc, h]) => soll(wert(pc) && new RegExp("(^|, )" + wert(pc).replace(/\s/g, "\\s").replace(/[.]/g, "\\.") + "\\s" + h).test(z.handy), pc, z)), soll(/,50\s€$/.test(wert("Offene Beträge")), "Betrag mit Cent fehlt in den Beispieldaten", z.pc), soll(!/(^| )0 (€|Prüf|Zahl)/.test(z.handy), "leere Angabe", z.handy));
  const dia = () => p.evaluate(() => document.querySelectorAll("#ansicht .kz-diagramme").length), h = await dia(); await gehe(p, "zahlen"); const s = await dia();
  pruefe("E7", "die beiden Diagramme stehen am Handy unter „Statistik“ statt auf „Heute“", gleich([h, s], [0, 1], "Diagramme")); await ende(p, "E7");
});
fall("E8", async () => { // „Mehr“: der Satz erklärt die Zahl daneben, gleiche Zahlen wie das PC-Menü (nur bei Autos zählen am Handy die fälligen Fristen mit)
  const p = await seite(), pc = await seite({ w: 1366, h: 860 }), zahlen = (x) => x.evaluate(() => Object.fromEntries([...document.querySelectorAll("#nav a")].map((a) => [a.getAttribute("href"), (a.querySelector(".zahl") || {}).textContent || ""]))); await leiste(p, "mehr"); await ruhe(p, 400);
  const satz = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll("#nav a")].map((a) => [a.getAttribute("href").slice(1), [...a.querySelectorAll(".h-zusatz")].map((x) => x.textContent)])));
  const f = await p.evaluate(() => ({ p: zaehlePruefungen(), v: offeneVerkaeufe(), k: kontoKurz("mehr"), fa: FP.faelligListe().length })), zahlenPc = await zahlen(pc);
  pruefe("E8", "Sätze in „Mehr“ passen zu den Zahlen", gleich(await zahlen(p), { ...zahlenPc, "#flotte": String(Number(zahlenPc["#flotte"]) + f.fa) }, "Zahlen wie am PC, bei Autos dazu die fälligen Fristen"), Object.entries(satz).map(([k, l]) => soll(l.length < 2, k + " doppelt", l)), soll((satz.pruefungen[0] || "").includes(f.p.ohneErgebnis + " ohne Ergebnis"), "Prüfungen", satz.pruefungen), soll(f.v && f.k && satz.zahlungen[0].startsWith(f.v + " neue") && satz.zahlungen[0].endsWith(f.k + " offen"), "Zahlungen", satz.zahlungen), soll(satz.flotte[0].includes(f.fa + " Fristen fällig"), "Autos", satz.flotte));
  await ende(p, "E8"); await pc.context().close();
});

fall("E9", async () => { // Die Autofristen kommen manchmal erst nach dem ersten Zeichnen: Die Zahl an „Heute“ stimmt trotzdem auf jeder Seite
  for (const hash of ["kalender", "schueler"]) {
    const p = await seite({ hash }); await ruhe(p, 900);
    const zahl = () => p.evaluate(() => document.querySelector('[data-hpunkt="heute"] .h-zahl').textContent), hier = await zahl(); // vor dem Wechsel der Seite
    await leiste(p, "heute"); const da = await p.evaluate(() => ({ rot: document.querySelectorAll("#ansicht .h-rechts.rot").length, autos: FP.faelligListe().filter((x) => x.s.stufe === "rot").length }));
    pruefe("E9", `Start auf #${hash}: Zahl an „Heute“ enthält die Autofristen`, soll(da.autos > 0, "keine überfällige Autofrist in den Beispieldaten", da), gleich(hier, String(da.rot), "Zahl in der Leiste"), gleich(await zahl(), hier, "Zahl nach dem Öffnen von „Heute“")); await ende(p, "E9");
  }
});

/* ================= A: Aufgaben ================= */
const DIALOG = "dialog.h-gespraech";
fall("A1", async () => {
  const p = await seite({ rolle: "buero" }), anzahl = () => p.locator("#ansicht [data-hgespraech]").count(), n = await anzahl();
  await tipp(p, '[data-hagerledigt="va-1"]'); await ruhe(p); const weg = await anzahl(), db = await aufgabeDb(p, "va-1"), hinweis = await p.evaluate(() => { const t = document.querySelector("body>.toast-undo").getBoundingClientRect(), l = document.querySelector(".h-leiste").getBoundingClientRect(); return t.bottom <= l.top && t.height >= 44; });
  await tipp(p, "[data-undo]"); await ruhe(p);
  pruefe("A1", "Haken: erledigt gespeichert, Hinweis über der Leiste, Rückgängig holt sie zurück", gleich([weg, !!db.erledigt_am, hinweis], [n - 1, true, true], "Haken"), gleich([await anzahl(), (await aufgabeDb(p, "va-1")).erledigt_am], [n, null], "Rückgängig"));
  await tipp(p, '[data-hagerledigt="va-1"]'); await ruhe(p); await p.locator(".h-klappe>summary", { hasText: "Kürzlich erledigt" }).click(); await tipp(p, '[data-hagoeffnen="va-1"]'); await ruhe(p);
  pruefe("A1", "Zurückholen aus „Kürzlich erledigt“", gleich([await anzahl(), (await aufgabeDb(p, "va-1")).erledigt_am], [n, null], "wieder offen")); await ende(p, "A1");
});
fall("A2", async () => {
  const p = await seite({ rolle: "buero", hash: "mehr", daten: (t) => { Object.assign(t.schueler_aufgaben[0], { notiz: "Bitte nach 14 Uhr" }); t.kalender_termine = t.kalender_termine.filter((x) => x.schueler_id !== "s3").concat(TERMIN("extra", "fl-2", "15:00", "16:30", { schueler_id: "s3" })); } }), anzahl = () => p.locator("#ansicht [data-hgespraech]").count(), auf = () => tipp(p, '[data-hgespraech="va-1"]'); await leiste(p, "heute"); const n = await anzahl();
  await auf(); const t = await text(p, DIALOG), g = await p.evaluate(() => { const d = document.querySelector("dialog.h-gespraech"), r = d.getBoundingClientRect(); return { breit: r.width === innerWidth, hoch: Math.abs(r.height - innerHeight) < 2, tel: (d.querySelector('a[href^="tel:"]') || {}).href }; }); await bild(p, "gespraech");
  pruefe("A2", "Gespräch: Text, Notiz, wer an wen, Frist, Termin heute, Telefon, ganzer Bildschirm", ["Zurückrufen wegen Termin", "Bitte nach 14 Uhr", "Mia Muster", "an alle", "berfällig seit 30.11.", "15:00 bis 16:30 Uhr", "Akte öffnen", "Erledigt", "Bearbeiten", "Aufgabe löschen"].map((x) => soll(t.includes(x), x + " fehlt", t)), gleich(g, { breit: true, hoch: true, tel: "tel:01700000003" }, "Fenster"));
  await tipp(p, DIALOG + " footer .haupt"); await ruhe(p, 400); const fertig = [(await stand(p)).fenster, await anzahl(), !!(await aufgabeDb(p, "va-1")).erledigt_am]; await tipp(p, "[data-undo]"); await ruhe(p);
  pruefe("A2", "Erledigt im Gespräch schließt und speichert, Rückgängig geht", gleich(fertig, [0, n - 1, true], "Erledigt"), gleich([await anzahl(), (await stand(p)).bereich], [n, "heute"], "danach"));
  await auf(); await p.locator(DIALOG + " footer button", { hasText: "Bearbeiten" }).click(); await ruhe(p); const zwei = (await stand(p)).fenster; await zurueck(p); const eins = (await stand(p)).fenster;
  await p.locator(DIALOG + " footer button", { hasText: "Bearbeiten" }).click(); await ruhe(p); await p.locator("dialog[open]").last().locator("textarea[name=text]").fill("Neuer Text"); await p.locator("dialog[open]").last().locator("footer .haupt").click(); await ruhe(p, 600);
  pruefe("A2", "Bearbeiten liegt über dem Gespräch, Zurück schließt nur das oberste, Speichern schließt beide", gleich([zwei, eins, (await stand(p)).fenster, (await aufgabeDb(p, "va-1")).text], [2, 1, 0, "Neuer Text"], "Fenster"), soll((await text(p)).includes("Neuer Text"), "Zeile zeigt den alten Text"));
  await auf(); await tipp(p, ".h-weg"); await ruhe(p, 500); const w = [(await stand(p)).fenster, await anzahl()]; await tipp(p, "[data-undo]"); await ruhe(p);
  pruefe("A2", "Löschen im Gespräch mit Rückgängig", gleich(w, [0, n - 1], "gelöscht"), gleich([await anzahl(), (await aufgabeDb(p, "va-1")).geloescht_am ?? null], [n, null], "zurück"));
  await leiste(p, "schueler"); await zurueck(p); const v1 = await stand(p); await zurueck(p); const v2 = await stand(p);
  pruefe("A2", "danach ist der Verlauf sauber: Schüler, Heute, Mehr ohne leeren Schritt", gleich([v1.bereich, v1.fenster, v2.bereich, v2.fenster], ["heute", 0, "mehr", 0], "Verlauf")); await ende(p, "A2");
});
fall("A3", async () => { // Speichern misslungen: nichts verschwindet
  const p = await seite({ rolle: "buero" }), anzahl = () => p.locator("#ansicht [data-hgespraech]").count(), n = await anzahl(), stoerung = (an) => p.evaluate((x) => { window.__FAKE.fehler = x ? { schueler_aufgaben: "Failed to fetch" } : null; }, an);
  await stoerung(true); await tipp(p, '[data-hagerledigt="va-1"]');
  pruefe("A3", "Haken ohne Netz: Zeile bleibt, Hinweis, Haken wieder antippbar", gleich([await anzahl(), await p.locator('[data-hagerledigt="va-1"]').isEnabled(), await p.locator("body>.toast-undo").count()], [n, true, 0], "Zeile"), soll(/[Nn]icht gespeichert/.test(await p.textContent("#toast")), "Hinweis fehlt", await p.textContent("#toast")));
  await tipp(p, '[data-hgespraech="va-1"]'); await tipp(p, DIALOG + " footer .haupt"); const e = (await stand(p)).fenster; await tipp(p, ".h-weg"); const l = [(await stand(p)).fenster, await p.locator(".h-weg").isEnabled()]; await stoerung(false); await tipp(p, DIALOG + " footer .haupt"); await ruhe(p, 400);
  pruefe("A3", "Gespräch ohne Netz: bleibt offen, danach geht „Erledigt“", gleich([e, l, (await stand(p)).fenster, !!(await aufgabeDb(p, "va-1")).erledigt_am], [1, [1, true], 0, true], "Gespräch")); await ende(p, "A3");
});
fall("A4", async () => { // Plus: je Seite das richtige Fenster, je Rolle bis zum gespeicherten Schüler
  for (const rolle of ["leitung", "buero"]) {
    const p = await seite({ rolle }), titel = async () => { await tipp(p, "[data-hneu]"); const t = await text(p, "dialog[open] h2"); await zurueck(p); return t; }, wort = () => text(p, "[data-hneutext]"), ist = [];
    for (const s of ["heute", "schueler", "kalender", "fristen", "akte?id=s3"]) { await gehe(p, s); ist.push([await wort(), await titel()]); }
    pruefe("A4", `${rolle}: Plus heißt und öffnet je Seite das Richtige`, soll(ist[0][0] === "Aufgabe" && /Aufgabe/.test(ist[0][1]) && ist[1][0] === "Neu" && /Schüler/.test(ist[1][1]) && ist[2][0] === "Termin" && /Termin/.test(ist[2][1]) && /Aufgabe/.test(ist[3].join()) && /Aufgabe/.test(ist[4].join()), "Plus", ist));
    await tipp(p, "[data-hneu]"); await p.fill("dialog[open] textarea[name=text]", "Aus der Akte"); await p.click("dialog[open] footer .haupt"); await ruhe(p, 500); const a = await p.evaluate(() => (window.__FAKE.tabellen.schueler_aufgaben.find((x) => x.text === "Aus der Akte") || {}).schueler_id);
    await leiste(p, "schueler"); await tipp(p, "[data-hneu]"); await p.fill("dialog[open] [name=name]", "Neu Vom Handy"); const lehrer = p.locator("dialog[open] select[name=fahrlehrer_id]"); if (await lehrer.count()) await lehrer.selectOption("fl-1").catch(() => {}); await p.click("dialog[open] footer .haupt"); await ruhe(p, 800);
    pruefe("A4", `${rolle}: Aufgabe aus der Akte gehört zum Schüler, neuer Schüler ist gespeichert`, gleich(a, "s3", "Aufgabe"), soll(await p.evaluate(() => window.__FAKE.tabellen.schueler.some((x) => x.name === "Neu Vom Handy")), "Schüler fehlt", await p.evaluate(() => (document.querySelector("dialog[open]") || document.getElementById("toast")).innerText))); await ende(p, "A4");
  }
});
fall("A5", async () => { // Lupe
  const p = await seite(); await tipp(p, ".h-suche"); const s = await p.evaluate(() => [document.body.dataset.bereich, document.activeElement.id]); await p.keyboard.type("Jonas"); await ruhe(p, 500);
  pruefe("A5", "Lupe führt zu den Schülern, der Cursor steht in der Suche", gleich(s, ["schueler", "sSuche"], "Cursor"), soll(/Jonas/.test(await text(p)) && !/Lena Beispiel/.test(await text(p)), "Suche")); await leiste(p, "kalender"); await leiste(p, "schueler");
  pruefe("A5", "über die Leiste springt der Cursor nicht in die Suche", soll((await p.evaluate(() => document.activeElement.id)) !== "sSuche", "Cursor steht drin")); await ende(p, "A5");
});

fall("A6", async () => { // Kurz nach Mitternacht (in der Datenbank steht Weltzeit, also noch der Vortag)
  const p = await seite({ daten: (t) => { const a = { ...t.schueler_aufgaben[0], schueler_id: null, fuer_person_id: null, faellig_am: null, heute: false, dringend: false, erledigt_am: null, erstellt_am: "2026-12-01T23:20:00Z" }; t.schueler_aufgaben.push({ ...a, id: "nachts", text: "Nachts angelegt" }, { ...a, id: "fertig", text: "Nachts erledigt", erledigt_am: "2026-12-01T23:30:00Z" }, { ...a, id: "tag", text: "Nur Datum", faellig_am: "2026-12-01" }); } });
  const z = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll("#ansicht div.h-zeile")].map((x) => [x.textContent.match(/Nachts angelegt|Nachts erledigt|Nur Datum|$/)[0], (x.textContent.match(/(vom|am|seit) \d\d\.\d\d\./) || [])[0]])));
  pruefe("A6", "Um 00:20 Uhr angelegt oder erledigt: Datum in Ortszeit, reines Datum bleibt", gleich([z["Nachts angelegt"], z["Nachts erledigt"], z["Nur Datum"]], ["vom 02.12.", "am 02.12.", "seit 01.12."], "Datum")); await ende(p, "A6");
});

/* ================= D: Doppeltipp ================= */
const doppel = async (p, k, ms = 160) => { await p.touchscreen.tap(k.x, k.y); await ruhe(p, ms); await p.touchscreen.tap(k.x, k.y); await ruhe(p, 1000); };
const mitte = async (p, wo) => { const r = await p.locator(wo).first().boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
const anmeldungenDa = async (p) => { await bis(p, () => BAnmeldung._stand.da === true && !BAnmeldung._stand.laeuft, "Anmeldungen da"); await ruhe(p); }; // sie kommen etwa eine Sekunde nach den übrigen Daten, erst dann ist der Stand vollständig
const dbZahl = (p) => p.evaluate(() => { const a = window.__FAKE.tabellen.schueler_aufgaben; return [a.filter((x) => x.erledigt_am).length, a.filter((x) => x.geloescht_am).length]; }); // erledigt, gelöscht
// Misst bei jedem Tipp, wie lange die Liste schon steht (window.takt, in ms). So urteilt der Test nach dem, was wirklich ankam, nicht nach dem Plan
const taktMessen = (p) => p.evaluate(() => { window.takt = []; let neu = 0; new MutationObserver(() => { neu = new Event("y").timeStamp; }).observe(document.getElementById("ansicht"), { childList: true }); addEventListener("pointerup", (e) => { window.takt.push(Math.round(e.timeStamp - neu)); }, true); });
fall("D1", async () => { // Die Zeile steht genau dort, wo im Gespräch „Aufgabe löschen“ liegt
  for (const [w, h, ms] of [[412, 915, 120], [360, 740, 280]]) {
    const p = await seite({ w, h, daten: VIELE }), vorher = await dbZahl(p), zeile = await p.evaluate(() => [...document.querySelectorAll('[data-hgespraech^="viel-"]')].filter((x) => x.checkVisibility() && x.getBoundingClientRect().top > innerHeight).map((x) => `[data-hgespraech="${x.dataset.hgespraech}"]`)[0]);
    await tipp(p, zeile); const k = await mitte(p, ".h-weg"); await zurueck(p);
    const drunter = await p.evaluate(([z, k]) => { const r = document.querySelector(z).getBoundingClientRect(); scrollBy(0, r.top + r.height / 2 - k.y); return document.elementFromPoint(k.x, k.y).matches(z); }, [zeile, k]); await ruhe(p);
    await doppel(p, k, ms); const nach = await dbZahl(p), offen = (await stand(p)).fenster; await p.touchscreen.tap(k.x, k.y); await ruhe(p, 500);
    pruefe("D1", `Doppeltipp auf eine Zeile öffnet nur das Gespräch, ein späterer Tipp auf „Aufgabe löschen“ löscht (${w}, ${ms} ms)`, soll(drunter, "die Zeile liegt nicht unter dem Knopf"), gleich([nach, offen], [vorher, 1], "nach dem Doppeltipp"), gleich([await dbZahl(p), (await stand(p)).fenster], [[vorher[0], vorher[1] + 1], 0], "nach dem einzelnen Tipp")); await ende(p, "D1");
  }
});
fall("D2", async () => {
  const p = await seite({ daten: VIELE }), [n] = await dbZahl(p), k = await mitte(p, "[data-hagerledigt]"), alle = await p.locator("#ansicht [data-hgespraech]").count();
  await doppel(p, k, 200); const eins = (await dbZahl(p))[0]; await p.touchscreen.tap(k.x, k.y); await ruhe(p, 500); const zwei = (await dbZahl(p))[0];
  pruefe("D2", "Doppeltipp auf den Haken erledigt genau eine Aufgabe, ein späterer Tipp die nächste", gleich([eins, zwei], [n + 1, n + 2], "erledigt"), gleich(await p.locator("#ansicht [data-hgespraech]").count(), alle - 2, "Zeilen")); await ende(p, "D2");
});
fall("D3", async () => { // Unter „Erledigt“ liegt die Leiste
  for (const [w, h] of [[360, 740], [412, 915]]) {
    const p = await seite({ w, h }), [n] = await dbZahl(p); await tipp(p, "[data-hgespraech]"); await doppel(p, await mitte(p, DIALOG + " footer .haupt"));
    const s = await stand(p); pruefe("D3", `Doppeltipp auf „Erledigt“ im Gespräch: eine Aufgabe erledigt, man bleibt auf „Heute“ (${w})`, gleich([s.bereich, s.fenster, (await dbZahl(p))[0]], ["heute", 0, n + 1], "danach")); await ende(p, "D3");
  }
});
fall("D4", async () => { // „Bearbeiten“ liegt über dem Gespräch: Unter „Abbrechen“ liegt je nach Größe und Text „Aufgabe löschen“ oder „Erledigt“
  for (const [w, h, unten] of [[412, 915, ".h-weg"], [740, 360, "footer .haupt"]]) {
    const p = await seite({ w, h }), vorher = await dbZahl(p); await tipp(p, "[data-hgespraech]"); await p.locator(DIALOG + " footer button", { hasText: "Bearbeiten" }).click(); await ruhe(p); const k = await mitte(p, "dialog[open]:not(.h-gespraech) footer [data-schliessen]");
    // Den Text so lang machen, dass der Knopf darunter genau auf dieser Höhe liegt (quer liegt „Erledigt“ von selbst da)
    const da = await p.evaluate(([k, unten]) => { const g = document.querySelector("dialog.h-gespraech"), b = g.querySelector(unten), r = b.getBoundingClientRect(); if (unten === ".h-weg") b.style.marginTop = parseFloat(getComputedStyle(b).marginTop) + k.y - r.top - r.height / 2 + "px"; const s = b.getBoundingClientRect(); return [s.left < k.x && k.x < s.right, s.top < k.y && k.y < s.bottom]; }, [k, unten]);
    await doppel(p, k, 180); pruefe("D4", `„Abbrechen“ in „Bearbeiten“ doppelt: nichts gelöscht, nichts erledigt, das Gespräch bleibt offen (${w})`, gleich(da, [true, true], "Knopf unter dem zweiten Tipp"), gleich([await dbZahl(p), (await stand(p)).fenster], [vorher, 1], "danach")); await ende(p, "D4");
  }
});
fall("D5", async () => { // Dasselbe schnell nacheinander zählt weiter
  const p = await seite({ hash: "kalender?tag=2026-12-07" }), k = await mitte(p, '#ansicht [aria-label="Nächste Woche"]'); for (let i = 0; i < 4; i++) { await p.touchscreen.tap(k.x, k.y); await ruhe(p, 150); } await ruhe(p, 400);
  pruefe("D5", "Kalender: viermal schnell „Nächste Woche“ blättert vier Wochen", soll(/tag=2027-01-04/.test((await stand(p)).hash), "Tag", (await stand(p)).hash));
  await leiste(p, "heute"); await gehe(p, "fristen"); await gehe(p, "akte?id=s3"); await ruhe(p, 800); await doppel(p, await mitte(p, "#kopfZurueck"), 250);
  pruefe("D5", "zweimal schnell „Zurück“ geht zwei Seiten zurück", gleich((await stand(p)).bereich, "heute", "Seite"));
  const [n] = await dbZahl(p), h = await mitte(p, "[data-hagerledigt]"); await p.touchscreen.tap(h.x, h.y); await ruhe(p, 150); await p.locator("[data-hagerledigt]").first().focus(); await p.keyboard.press("Enter"); await ruhe(p, 150); await p.locator("[data-hagerledigt]").first().focus(); await p.keyboard.press("Enter"); await ruhe(p, 500);
  pruefe("D5", "Tastatur: Enter auf dem nächsten Haken zählt sofort", gleich((await dbZahl(p))[0], n + 3, "erledigt")); await ende(p, "D5");
});

fall("D6", async () => { // Zügiges Abhaken an derselben Stelle: Die nächste Zeile rückt unter den Finger, jeder Tipp zählt. Auch bei langsamem Netz
  for (const netz of [60, 300]) {
    const p = await seite({ daten: VIELE }); await anmeldungenDa(p); const [n] = await dbZahl(p), k = await mitte(p, "[data-hagerledigt]");
    await p.evaluate((x) => { window.__FAKE.verzoegerung = x; }, netz); await taktMessen(p); // auf einem überlasteten Rechner rückt die Liste zu spät nach, dann darf dieser eine Tipp fehlen (Sperre 250 ms)
    for (let i = 0; i < 5; i++) { const t = Date.now(); await p.touchscreen.tap(k.x, k.y); await ruhe(p, Math.max(0, 650 - (Date.now() - t))); } await ruhe(p, 900);
    const takt = await p.evaluate(() => window.takt), sicher = takt.filter((x) => x > 265).length, knapp = takt.filter((x) => x > 235 && x <= 265).length, da = (await dbZahl(p))[0] - n;
    pruefe("D6", `fünf Haken im Takt von 0,65 Sekunden: ${sicher} Aufgaben erledigt (Netz ${netz} ms)`, soll(takt.length === 5 && sicher >= 3, "Rechner zu langsam, Abstand zur neuen Liste", takt), soll(da >= sicher && da <= sicher + knapp, "erledigt, Abstände " + takt, da)); await ende(p, "D6");
  }
});
fall("D7", async () => { // Seite „Aufgaben“: auch dort rückt die nächste Zeile nach
  for (const [wo, i] of [["[data-hagerledigt]", 0], ["[data-hagweg]", 1]]) for (let versuch = 1; ; versuch++) {
    const p = await seite({ hash: "aufgaben?f=alle", daten: VIELE }), vorher = await dbZahl(p); await p.locator(wo).first().scrollIntoViewIfNeeded(); await ruhe(p); await taktMessen(p); await doppel(p, await mitte(p, wo), 220); await ruhe(p, 300);
    const nach = await dbZahl(p), spaet = (await p.evaluate(() => window.takt))[1]; if (spaet > 243 && versuch < 5) { await ende(p, "D7"); continue; } // der zweite Tipp kam auf dem langsamen Rechner erst nach der Sperre: kein Doppeltipp, noch einmal
    pruefe("D7", `Seite „Aufgaben“, Doppeltipp auf ${i ? "„Löschen“" : "„Erledigt“"}: genau eine`, gleich(nach[i] - vorher[i], 1, `Anzahl (zweiter Tipp ${spaet} ms nach der neuen Liste)`)); await ende(p, "D7"); break;
  }
  for (let versuch = 1; ; versuch++) { // langsames Handy: Das Zeichnen dauert 120 ms. Die Sperre zählt ab der fertigen Liste, nicht ab dem Beginn
    const p = await seite({ hash: "aufgaben?f=alle", daten: VIELE }), vorher = await dbZahl(p); await p.locator("[data-hagerledigt]").first().scrollIntoViewIfNeeded(); await ruhe(p);
    await p.evaluate(() => { const b = BEREICHE.find((x) => x.id === "aufgaben"), r = b.render; b.render = () => { const h = r(), t = performance.now(); while (performance.now() - t < 120); return h; }; }); await taktMessen(p); await doppel(p, await mitte(p, "[data-hagerledigt]"), 180); await ruhe(p, 400);
    const nach = await dbZahl(p), spaet = (await p.evaluate(() => window.takt))[1]; if ((spaet > 243 || spaet < 140) && versuch < 5) { await ende(p, "D7"); continue; }
    pruefe("D7", "Seite „Aufgaben“ auf einem langsamen Handy, Doppeltipp auf „Erledigt“: genau eine", soll(spaet >= 140 && spaet <= 243, "zweiter Tipp nicht im Zeitfenster", spaet), gleich(nach[0] - vorher[0], 1, `Anzahl (zweiter Tipp ${spaet} ms nach der neuen Liste)`)); await ende(p, "D7"); break;
  }
});
fall("D9", async () => { // Die Zeitgrenze selbst: Ein Fenster legt sich genau über den ersten Knopf. Verglichen mit dem Abstand, den der Browser gemessen hat (der Test wartet nie ganz genau)
  const p = await seite({ hash: "mehr" }), falsch = [], gezaehlt = [];
  await p.evaluate(() => {
    const d = document.createElement("dialog"), a = document.createElement("button"), b = document.createElement("button"); d.id = "d9"; d.style.cssText = "inset:0;width:100%;height:100%;max-width:none;max-height:none"; b.style.cssText = "width:100%;height:100%"; d.append(b); a.style.cssText = "position:fixed;inset:0;z-index:99"; document.body.append(a, d);
    document.addEventListener("pointerup", (e) => { window.zeiten.push(e.timeStamp); }, true); a.onclick = () => d.showModal(); b.onclick = () => { window.zwei++; };
  });
  for (const ms of [200, 380, 560, 800]) {
    await p.evaluate(() => { window.zeiten = []; window.zwei = 0; }); await p.touchscreen.tap(200, 400); await ruhe(p, ms); await p.touchscreen.tap(200, 400); await ruhe(p, 100);
    const [n, abstand] = await p.evaluate(() => { document.getElementById("d9").close(); return [window.zwei, Math.round(window.zeiten[1] - window.zeiten[0])]; }); gezaehlt.push(n);
    if (Math.abs(abstand - 500) > 25 && n !== (abstand > 500 ? 1 : 0)) falsch.push(`${abstand} ms: ${n}`); await ruhe(p, 900);
  }
  pruefe("D9", "neues Fenster unter dem Finger: bis 0,5 Sekunden zählt der zweite Tipp nicht, danach schon", gleich(falsch, [], "falsch"), gleich([gezaehlt[0], gezaehlt[3]], [0, 1], "0,2 und 0,8 Sekunden")); await ende(p, "D9");
});
fall("D8", async () => { // Langsames Netz: Der zweite Tipp kommt erst, wenn die Liste gerade nachgerückt ist
  const p = await seite({ daten: VIELE }), [n] = await dbZahl(p), k = await mitte(p, "[data-hagerledigt]"), alle = await p.locator("#ansicht [data-hgespraech]").count(); await p.evaluate(() => { window.__FAKE.verzoegerung = 900; });
  await p.touchscreen.tap(k.x, k.y); await bis(p, (x) => document.querySelectorAll("#ansicht [data-hgespraech]").length < x, "Zeile weg", alle); await p.touchscreen.tap(k.x, k.y); await ruhe(p, 1300);
  pruefe("D8", "langsames Netz, zweiter Tipp gleich nach dem Neuzeichnen: genau eine Aufgabe erledigt", gleich((await dbZahl(p))[0], n + 1, "erledigt")); await ende(p, "D8");
});

/* ================= Z: Zustände ================= */
const NICHTS = (t) => { // nirgends etwas offen
  for (const x of ["schueler_aufgaben", "kalender_termine", "pruefungstermine", "fahrzeug_fristen", "fahrschule_empfehlungen", "schueler_notizen", "fc_abgaben", "zahlungsbelege"]) t[x] = [];
  t.schueler = t.schueler.filter((x) => x.fahrlehrer_id).slice(0, 3); for (const x of t.schueler) Object.assign(x, { vertrag_am: "2026-11-20", reakt_status: "bezahlt", reakt_bezahlt_bis: "2027-11-20", antrag_am: "2026-11-20", theorie_abgeschlossen_am: null, theorie_bestanden_am: null, theorie_frist_bis: null, zahlung_gesperrt_seit: null });
  for (const l of t.profiles) for (const k of Object.keys(l)) if (/_bis$/.test(k)) l[k] = null;
};
const neuLaden = async (p, fehler) => { await p.evaluate((f) => { window.__FAKE.fehler = f; ladeDaten(); }, fehler); await ruhe(p, 150); await bis(p, () => !/lade/.test(document.getElementById("statusText").textContent), "neu geladen"); await ruhe(p, 200); };
fall("Z1", async () => {
  const p = await seite({ daten: NICHTS }); await anmeldungenDa(p); const t = await text(p); await bild(p, "leer");
  pruefe("Z1", "nichts offen: „Alles erledigt“, leerer Eingang, keine leeren Reihen, kein „0 €“", gleich((await stand(p)).titel, "Alles erledigt", "Titel"), ["Der Eingang ist leer", "Heute stehen keine Termine im Kalender"].map((x) => soll(t.includes(x), x + " fehlt", t)), soll(!/0 €|0 Prüf|0 Zahl/.test(t) && !(await p.locator(".h-kreise,.h-gruppe,.h-leiste .h-zahl:not([hidden])").count()), "leere Teile", t));
  const ist = []; for (const f of ["eilig", "aufgaben", "termine"]) { await tipp(p, `[data-hfilter="${f}"]`); ist.push(await text(p)); }
  pruefe("Z1", "eigener Satz je Filter", ["Nichts Eiliges mehr", "Aufgaben geschafft", "Heute stehen keine Termine im Kalender"].map((x, i) => soll(ist[i].includes(x), x + " fehlt", ist[i]))); await ende(p, "Z1");
});
fall("Z2", async () => { // nie „Alles erledigt“ bei altem oder unvollständigem Stand
  const p = await seite({ daten: NICHTS }), falsch = async (was) => { const t = (await stand(p)).titel, a = await text(p); return [gleich(t, "Heute", was + ", Titel"), soll(!/Eingang ist leer|erledigt|geschafft|Nichts Eiliges/.test(a) && /Stand von 09:3\d Uhr/.test(a) && /neu laden/.test(a), was + ", Text", a)]; };
  await anmeldungenDa(p); pruefe("Z2", "zuerst alles da: „Alles erledigt“", gleich((await stand(p)).titel, "Alles erledigt", "Titel"));
  await neuLaden(p, { fahrschulen: "Failed to fetch" });
  pruefe("Z2", "ohne Netz: Stand mit Uhrzeit statt „Alles erledigt“, Status rot", await falsch("ohne Netz"), soll(/Nicht aktuell, Stand 09:3/.test(await text(p, "#statusText")), "Status"), soll(await p.locator("#status.fehler").isVisible(), "rot"));
  await tipp(p, '[data-hfilter="eilig"]'); pruefe("Z2", "ohne Netz auch unter „Eilig“", await falsch("Eilig")); await tipp(p, '[data-hfilter="alles"]');
  await neuLaden(p, null); pruefe("Z2", "wieder Netz: „Alles erledigt“", gleich((await stand(p)).titel, "Alles erledigt", "Titel"));
  await p.evaluate(() => { S.gekappt = ["Notizen"]; zeichne(); }); pruefe("Z2", "nicht alles geladen", await falsch("gekappt")); await p.evaluate(() => { S.gekappt = []; });
  await neuLaden(p, { schueler_aufgaben: "Failed to fetch" }); pruefe("Z2", "nur die Aufgaben nicht geladen", await falsch("Aufgaben")); p.konsole = p.konsole.filter((x) => !/Failed to fetch/.test(x)); await ende(p, "Z2");
  const v = await seite({ rolle: "buero" }), n = (await stand(v)).titel; await neuLaden(v, { fahrschulen: "Failed to fetch" }); pruefe("Z2", "ohne Netz mit offenen Zeilen: alter Stand bleibt stehen", gleich((await stand(v)).titel, n, "Titel"), soll(await v.locator("[data-hgespraech]").count() > 2, "Zeilen weg")); await v.context().close();
});
const hinweis = (p) => p.evaluate(() => { const t = document.getElementById("toast"); return t.checkVisibility() && t.classList.contains("zeigen") ? t.textContent : ""; });
fall("Z3", async () => { // Start: lädt noch, oder das erste Laden misslingt
  const p = await seite({ laden: false, vorher: () => { window.__FAKE.verzoegerung = 1500; } }); await bis(p, () => document.querySelector(".h-leiste") && !document.getElementById("app").hidden, "Büro sichtbar"); const s = await stand(p), t = await text(p);
  pruefe("Z3", "beim Laden: „Heute“ und „Daten werden geladen“", gleich(s.titel, "Heute", "Titel"), soll(/Daten werden geladen/.test(t), "Text", t)); await tipp(p, "[data-hneu]"); pruefe("Z3", "Plus öffnet vor dem Laden nichts und sagt warum", gleich((await stand(p)).fenster, 0, "Fenster"), soll(await hinweis(p) === "Einen Moment, die Daten werden noch geladen.", "Hinweis fehlt", await hinweis(p))); await ende(p, "Z3");
  const q = await seite({ laden: false, vorher: () => { window.__FAKE.fehler = { schueler: "Failed to fetch" }; } }); await bis(q, () => /keine Verbindung/.test(document.getElementById("statusText").textContent), "Fehler gemeldet"); await ruhe(q); const a = await text(q); await tipp(q, "[data-hneu]"); pruefe("Z3", "Plus ohne Verbindung sagt warum", gleich([(await stand(q)).fenster, await hinweis(q)], [0, "Keine Verbindung. Bitte erst neu laden."], "Hinweis")); await leiste(q, "mehr");
  pruefe("Z3", "erstes Laden misslungen: „Keine Verbindung. Bitte neu laden.“, „Mehr“ geht trotzdem", soll(/Keine Verbindung\. Bitte neu laden\./.test(a), "Text", a), soll((await q.evaluate(NAV)).da.length >= 12, "Menü")); await q.context().close();
});
fall("Z4", async () => {
  const p = await seite({ daten: NICHTS }); await p.evaluate(() => { FP.stand().fehler = "x"; FP.stand().geladen = false; zeichne(); });
  pruefe("Z4", "Autofristen nicht geladen: eigene Zeile, nicht „Alles erledigt“", gleich((await stand(p)).titel, "Noch 1 offen", "Titel"), soll(/Fristen konnten nicht geladen werden/.test(await text(p, 'a.h-zeile[href="#flotte"]')), "Zeile")); await ende(p, "Z4");
});

const eingang = async (p) => { await ruhe(p); return [(await stand(p)).titel, (await text(p, "#ansicht .h-leer h2").catch(() => ""))]; }, FERTIG = ["Alles erledigt", "Der Eingang ist leer"];
fall("Z5", async () => { // „Alles erledigt“ erst, wenn auch die Anmeldungen und die Autofristen da und von heute sind
  const p = await seite({ daten: NICHTS, halt: ["anmeldungen"] }); await ruhe(p, 1500); const lang = await eingang(p); await p.evaluate(() => { window.__halt = []; }); await anmeldungenDa(p); const da = await eingang(p);
  pruefe("Z5", "Anmeldungen laden noch: „Einen Moment“, danach „Alles erledigt“", gleich([lang, da], [["Heute", "Einen Moment"], FERTIG], "Eingang")); await ende(p, "Z5");
  const q = await seite({ daten: NICHTS, vorher: () => { window.__FAKE.fehler = { anmeldungen: "Failed to fetch" }; } }); await bis(q, () => BAnmeldung._stand.fehler, "Fehler bei den Anmeldungen"); await q.evaluate(() => zeichne()); const f = await eingang(q), satz = await text(q);
  await q.evaluate(() => { window.__FAKE.fehler = null; }); await q.clock.fastForward(125000); await anmeldungenDa(q);
  pruefe("Z5", "Anmeldungen mit Fehler: „nicht alles geladen“, nach dem nächsten Versuch „Alles erledigt“", gleich([f, await eingang(q)], [["Heute", "Nichts offen"], FERTIG], "Eingang"), soll(/nicht alles geladen\. Bitte neu laden/.test(satz), "Satz", satz)); await q.context().close();
  const a = await seite({ hash: "mehr", daten: NICHTS, halt: ["fahrzeug_fristen"] }); await anmeldungenDa(a); await leiste(a, "heute"); const ohne = await eingang(a); await a.evaluate(() => { window.__halt = []; }); await bis(a, () => FP.stand().geladen, "Autofristen da"); await ruhe(a, 300);
  pruefe("Z5", "Autofristen laden noch: „Einen Moment“, danach „Alles erledigt“", gleich([ohne, await eingang(a)], [["Heute", "Einen Moment"], FERTIG], "Eingang"));
  // Ein offenes Fenster hält das Neuzeichnen auf: nach dem Schließen stimmt der Eingang trotzdem
  const g = await seite({ daten: NICHTS, halt: ["anmeldungen"] }); await tipp(g, "[data-hneu]"); const auf = (await stand(g)).fenster; await g.evaluate(() => { window.__halt = []; }); await anmeldungenDa(g); await ruhe(g, 1200); await zurueck(g); await ruhe(g, 1500);
  pruefe("Z5", "Anmeldungen kommen bei offenem Fenster: nach dem Schließen „Alles erledigt“", gleich([auf, await eingang(g)], [1, FERTIG], "Fenster, Eingang")); await ende(g, "Z5");
  const k = await seite({ daten: NICHTS, vorher: () => { window.__FAKE.fehler = { fahrzeug_fristen: "Failed to fetch" }; } }); await anmeldungenDa(k); await tipp(k, '[data-hfilter="aufgaben"]');
  pruefe("Z5", "Autofristen gescheitert: Filter „Aufgaben“ bleibt nicht bei „Einen Moment“", soll(/Aufgaben geschafft/.test(await text(k)), "Text", await text(k))); await k.context().close();
  // Das Handy war über Nacht aus, das Netz hängt noch
  await a.evaluate(() => { window.__FAKE.verzoegerung = 1500; }); await a.clock.setSystemTime(new Date("2026-12-03T07:00:00+01:00")); await a.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); const frueh = await eingang(a);
  await a.evaluate(() => { window.__FAKE.verzoegerung = 0; ladeDaten(); }); await bis(a, () => KR.dateISO(S.geladenAm) === "2026-12-03" && !/lade/.test(document.getElementById("statusText").textContent), "neu geladen"); await anmeldungenDa(a); await ruhe(a, 2300); // die Anmeldungen kommen etwa eine Sekunde später
  pruefe("Z5", "Stand von gestern: nicht „Alles erledigt“, nach dem Laden wieder", gleich([frueh, await eingang(a)], [["Heute", "Einen Moment"], FERTIG], "Eingang")); await ende(a, "Z5");
});
fall("Z6", async () => { // Start auf einer Seite ohne Lupe, die Daten sind noch nicht da (Leitung: auch keine Glocke)
  for (const [w, hash] of [[360, "schueler"], [412, "schueler"], [412, "team"]]) {
    const p = await seite({ w, hash, laden: false, vorher: () => { window.__FAKE.verzoegerung = 1500; } }), mass = () => p.evaluate(() => { const t = document.getElementById("titel"), r = document.createRange(); r.selectNodeContents(t); return [t.textContent, new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size, S.geladenAm ? 1 : 0]; });
    await bis(p, () => document.querySelector(".h-leiste") && !document.getElementById("app").hidden && document.getElementById("titel").textContent, "Büro sichtbar"); const vor = await mass(); await bis(p, () => S.geladenAm && !/lade/.test(document.getElementById("statusText").textContent), "Daten geladen"); await ruhe(p, 300);
    const wort = { schueler: "Schüler", team: "Fahrlehrer & Büro" }[hash]; pruefe("Z6", `Titel „${wort}“ steht beim Laden in einer Zeile (${w})`, gleich([vor, await mass()], [[wort, 1, 0], [wort, 1, 1]], "Titel, Zeilen, geladen")); await ende(p, "Z6");
  }
});

fall("Z7", async () => { // Autofristen ohne Antwort: nach 30 Sekunden nicht mehr „wird geladen“
  const p = await seite({ daten: NICHTS, halt: ["fahrzeug_fristen"] }); await anmeldungenDa(p); const satz = () => text(p, "#ansicht .h-leer"), a = [...await eingang(p), await satz()];
  await p.clock.fastForward(33000); await ruhe(p, 1500); const b = [...await eingang(p), await satz()]; await p.evaluate(() => { ladeDaten(); }); await ruhe(p, 1500); await anmeldungenDa(p); await p.evaluate(() => zeichne()); const c = [...await eingang(p), await satz()]; // das Nachladen fängt nicht wieder bei „wird geladen“ an
  await p.evaluate(() => { window.__halt = []; }); await bis(p, () => FP.stand().geladen, "Autofristen da"); await ruhe(p, 1200);
  pruefe("Z7", "Autofristen kommen nicht: erst „Einen Moment“, nach 30 Sekunden „nicht alles geladen“, auch nach dem Nachladen, nie „Alles erledigt“", gleich([a, b, c].map((x) => x.slice(0, 2)), [["Heute", "Einen Moment"], ["Heute", "Nichts offen"], ["Heute", "Nichts offen"]], "Eingang"), soll(/wird noch geladen/.test(a[2]) && [b, c].every((x) => /nicht alles geladen/.test(x[2])), "Satz", [a[2], b[2], c[2]]));
  pruefe("Z7", "kommen sie doch noch: „Alles erledigt“", gleich(await eingang(p), FERTIG, "Eingang")); await ende(p, "Z7");
});

/* ================= V: Zurück und Drehen ================= */
fall("V1", async () => {
  const p = await seite(), id = "V1"; await p.locator(".h-klappe>summary", { hasText: "Hinweis" }).click(); const ziel = p.locator('.h-klappe a.h-zeile[href="#fristen?ansicht=antrag"]').first(); await ziel.scrollIntoViewIfNeeded(); await ruhe(p, 750); /* länger als der Doppeltipp-Schutz: Die Zeile steht nach dem Rollen da, wo eben getippt wurde */ const vorher = await stand(p);
  await ziel.click(); await ruhe(p); const dort = await stand(p); await zurueck(p); const da = await stand(p);
  pruefe(id, "Eingang, Warnung, Zurück: gleiche Stelle, gleiche Listen offen", gleich([dort.bereich, dort.zurueckKnopf, dort.y, dort.aktiv], ["fristen", true, 0, "mehr"], "Liste"), soll(vorher.y > 100 && Math.abs(da.y - vorher.y) < 3 && da.bereich === "heute", "Stelle", [vorher.y, da.y]), gleich(da.offen, vorher.offen, "offene Listen"));
  await leiste(p, "heute"); await leiste(p, "kalender"); await leiste(p, "schueler"); const l = await stand(p); await zurueck(p); const k = await stand(p);
  pruefe(id, "Leiste: Zurück-Taste führt zur vorigen Seite, kein Knopf „Zurück“ im Kopf", gleich([l.zurueckKnopf, l.aktiv, k.bereich, k.zurueckKnopf], [false, "schueler", "kalender", false], "Leiste"));
  await leiste(p, "heute"); await tipp(p, '[data-hfilter="eilig"]'); await tipp(p, '[data-hfilter="termine"]'); await zurueck(p); const raus = await stand(p); await p.goForward(); await ruhe(p, 420); const vor = await stand(p); await p.evaluate(() => scrollTo(0, 300)); await leiste(p, "heute"); const oben = await stand(p);
  pruefe(id, "Filter: Zurück verlässt „Heute“, Vor bringt den Filter wieder, Tipp auf „Heute“ zeigt wieder alles von oben", gleich([raus.bereich, vor.hash, oben.hash, oben.y], ["kalender", "#heute?f=termine", "#heute", 0], "Filter"));
  await tipp(p, "[data-hgespraech]"); const auf = (await stand(p)).fenster; await zurueck(p); const zu = await stand(p); pruefe(id, "Zurück schließt nur das Gespräch", gleich([auf, zu.fenster, zu.bereich], [1, 0, "heute"], "Gespräch"));
  await p.evaluate(() => scrollTo(0, 150)); await tipp(p, '[data-hgespraech="va-3"]'); const y = (await stand(p)).y; await tipp(p, "[data-hakte]"); await bis(p, () => document.body.dataset.bereich === "akte", "Akte offen"); await ruhe(p, 400); const akte = await stand(p); await zurueck(p); const z = await stand(p);
  pruefe(id, "Akte aus dem Gespräch: ein Zurück führt an die alte Stelle im Eingang", gleich([akte.fenster, akte.zurueckKnopf, akte.aktiv], [0, true, "schueler"], "Akte"), soll(/id=s13/.test(akte.hash), "falsche Akte", akte.hash), gleich([z.bereich, z.fenster], ["heute", 0], "zurück"), soll(y > 50 && Math.abs(z.y - y) < 3, "Stelle", [y, z.y])); await ende(p, id);
});
fall("V2", async () => { // angefangener Text in der Akte
  const p = await seite({ hash: "akte?id=s3&reiter=notizen" }), id = "V2", neuGezeichnet = [];
  for (const s of ["einstellungen?thema=fahrschule", "pruefungen", "akte?id=s3&reiter=notizen"]) { // dieselben Felder wie vorher, nicht neue. „Kalender“ wechselt seit v229 absichtlich zwischen Handy- und PC-Ansicht. „Schüler“ wechselt seit v226 absichtlich zwischen Tabelle und Liste: S12 prüft, dass Text, Cursor und Filter dabei bleiben
    await gehe(p, s); await ruhe(p, 200); await p.evaluate(() => { window.__feld = document.querySelector("#ansicht input,#ansicht textarea,#ansicht button"); }); await drehe(p, 915, 412); await drehe(p, 412, 915); if (!(await p.evaluate(() => window.__feld && window.__feld.isConnected))) neuGezeichnet.push(s);
  }
  pruefe(id, "Drehen zeichnet Seiten mit Eingaben nicht neu", neuGezeichnet); const wert = () => p.inputValue("#nzText"), frage = p.locator("dialog[open]"); await p.fill("#nzText", "angefangen");
  const gefragt = []; for (const b of ["heute", "schueler", "kalender", "mehr"]) { await leiste(p, b); gefragt.push(await frage.count() === 1 && /verwerfen/.test(await frage.innerText())); await frage.locator("button", { hasText: "Weiter bearbeiten" }).click(); await ruhe(p, 350); if (await wert() !== "angefangen") gefragt.push("Text weg nach " + b); }
  pruefe(id, "Leiste fragt erst nach, der Text bleibt", gleich(gefragt, [true, true, true, true], "Rückfrage"));
  await drehe(p, 915, 412); const quer = await p.evaluate(() => [document.querySelectorAll(".h-leiste").length, !!document.querySelector(".marke #glocke"), document.getElementById("app").firstElementChild.className]), t1 = await wert(); await drehe(p, 412, 915); const t2 = await wert(), hoch = await p.evaluate(() => [document.querySelectorAll(".h-leiste").length, !!document.querySelector(".kopf-rechts #glocke")]);
  pruefe(id, "Drehen: Text bleibt, quer steht der PC-Aufbau ohne Leiste, hochkant wieder die Leiste", gleich([t1, t2], ["angefangen", "angefangen"], "Text"), gleich([quer, hoch], [[0, true, "seite"], [1, true]], "Aufbau"));
  await leiste(p, "mehr"); await frage.locator("button", { hasText: "Ja, verwerfen" }).click(); await ruhe(p, 500); pruefe(id, "Verwerfen führt weiter", gleich((await stand(p)).bereich, "mehr", "Seite")); await ende(p, id);
});
fall("V3", async () => { // Drehen und Fenster ziehen
  for (const [a, b] of [[[412, 915], [915, 412]], [[820, 1180], [1180, 820]]]) {
    const p = await seite({ w: a[0], h: a[1], rolle: "buero" }), id = "V3", dazu = `${a[0]} und ${b[0]}`; await leiste(p, "mehr"); await drehe(p, ...b);
    const breit = await p.evaluate(() => ({ titel: document.getElementById("titel").textContent, reste: document.querySelectorAll(".h-zusatz,.h-leiste,.h-suche,[data-tag],[data-kurz]").length, kacheln: document.querySelectorAll(".kz-kachel").length > 3, knopf: document.getElementById("installieren").textContent })); await drehe(p, ...a); const s = await stand(p);
    pruefe(id, `„Mehr“ drehen: breit steht „Heute“ wie am PC, zurück wieder „Mehr“ (${dazu})`, gleich(breit, { titel: "Heute", reste: 0, kacheln: true, knopf: "Als App auf diesem PC installieren" }, "breit"), gleich([s.bereich, s.leiste], ["mehr", 1], "zurück"));
    await leiste(p, "heute"); await tipp(p, "[data-hneu]"); await p.fill("dialog[open] textarea[name=text]", "halb fertig"); await drehe(p, ...b); const t1 = await p.inputValue("dialog[open] textarea[name=text]"); await drehe(p, ...a); const t2 = await p.inputValue("dialog[open] textarea[name=text]");
    pruefe(id, `offenes Fenster mit Text übersteht das Drehen (${dazu})`, gleich([t1, t2], ["halb fertig", "halb fertig"], "Text")); await p.click("dialog[open] [data-schliessen]"); await ruhe(p); await p.locator("dialog[open]").last().locator("button", { hasText: /verwerfen/ }).click(); await ruhe(p, 500);
    await tipp(p, '[data-hgespraech="va-1"]'); await drehe(p, ...b); const g = await p.evaluate(() => { const d = document.querySelector("dialog.h-gespraech[open]"), k = d.querySelector("footer .haupt").getBoundingClientRect(); return d.getBoundingClientRect().width === innerWidth && k.bottom <= innerHeight && k.height >= 44; }); await tipp(p, DIALOG + " footer .haupt"); await ruhe(p, 500);
    pruefe(id, `Gespräch bleibt beim Drehen ganz bedienbar (${dazu})`, soll(g, "Fenster passt nicht"), soll((await aufgabeDb(p, "va-1")).erledigt_am, "Erledigt geht nicht")); await ende(p, id);
  }
});

fall("V4", async () => { // Die Lupe steht nur auf „Heute“ und „Mehr“, auch gleich nach dem Drehen
  for (const [breit, hoch] of [[[915, 412], [412, 915]], [[1024, 768], [768, 1024]]]) {
    const p = await seite({ w: breit[0], h: breit[1], tipp: true, hash: "schueler" }), ist = {}, lupe = () => p.evaluate(() => { const l = document.querySelector(".h-suche"); return !!l && l.checkVisibility(); });
    for (const s of ["schueler", "akte?id=s3", "heute"]) { await drehe(p, ...breit); await gehe(p, s); await drehe(p, ...hoch); ist[s] = await lupe(); }
    pruefe("V4", `Lupe nach dem Drehen (${breit[0]} auf ${hoch[0]})`, gleich(ist, { schueler: false, "akte?id=s3": false, heute: true }, "sichtbar")); await ende(p, "V4");
  }
});

fall("V5", async () => { // Einstellungen: im Thema ein Pfeil, er fragt bei angefangener Eingabe wie die Zurück-Taste
  const DRECK = `window.BUERO_EINSTELLUNGEN_THEMEN = [{ id: "probe", titel: "Mit Eingabe", reihenfolge: 5, verlassen() { return !window.__DRECK; }, verwerfen() { window.__DRECK = false; }, render(el) { el.innerHTML = '<label class="es-wert"><input id="dr" type="text"></label>'; el.querySelector("#dr").addEventListener("input", () => { window.__DRECK = true; }); } }];`;
  const lage = (p) => p.evaluate(() => [location.hash, (document.querySelector(".es") || { dataset: {} }).dataset.ansicht, [...document.querySelectorAll("dialog[open] h2")].map((h) => h.textContent).join()]), pfeile = (p) => p.evaluate(() => ["#kopfZurueck", ".es-zurueck"].map((w) => { const e = document.querySelector(w); return !!e && e.checkVisibility(); }));
  const p = await seite({ w: 360, h: 740, hash: "mehr", vorher: DRECK }); await tipp(p, '#nav a[href="#einstellungen"]'); await tipp(p, '.es-thema[data-es-thema="preise"]'); await ruhe(p); const imThema = await pfeile(p); await tipp(p, ".es-zurueck"); await ruhe(p); const b = await lage(p); await zurueck(p);
  pruefe("V5", "im Thema nur der Pfeil neben dem Namen. Er führt zur Liste und legt keinen Schritt in den Verlauf", gleich(imThema, [false, true], "Pfeile"), gleich([b, (await stand(p)).bereich], [["#einstellungen", "liste", ""], "mehr"], "Weg"));
  await tipp(p, '#nav a[href="#einstellungen"]'); await tipp(p, '.es-thema[data-es-thema="probe"]'); await p.fill("#dr", "abc"); const weg = [];
  for (const [wie, knopf] of [[() => tipp(p, ".es-zurueck"), "Weiter bearbeiten"], [() => zurueck(p), "Weiter bearbeiten"], [() => tipp(p, ".es-zurueck"), "Ja, verwerfen"]]) { await wie(); await ruhe(p, 700); weg.push((await lage(p))[2]); await p.locator("dialog[open] button", { hasText: knopf }).click(); await ruhe(p, 700); weg.push([...(await lage(p)).slice(0, 2), await p.locator("#dr").count() ? await p.inputValue("#dr") : ""]); }
  const frage = "Änderungen verwerfen?", bleibt = ["#einstellungen?thema=probe", "thema", "abc"]; await zurueck(p); pruefe("V5", "angefangene Eingabe: Pfeil und Zurück-Taste fragen, der Text bleibt oder wird verworfen, danach stimmt der Weg", gleich([weg, (await stand(p)).bereich], [[frage, bleibt, frage, bleibt, frage, ["#einstellungen", "liste", ""]], "mehr"], "Weg")); await gehe(p, "akte?id=s3"); pruefe("V5", "andere Unterseiten behalten den Pfeil oben", gleich((await pfeile(p))[0], true, "Akte")); await ende(p, "V5");
  // Über einen Link ins Thema: Der Pfeil führt dorthin zurück, nicht im Kreis zwischen Thema und Liste
  const r = await seite({ w: 360, h: 740, hash: "mehr", vorher: DRECK }); await tipp(r, '#nav a[href="#fristen"]'); await r.locator('#ansicht a[href="#einstellungen?thema=zahlungen"]').first().click(); await ruhe(r, 400); const dort = [(await lage(r))[0], await r.getAttribute(".es-zurueck", "aria-label")], spur = []; await ruhe(r, 400); await tipp(r, ".es-zurueck"); await ruhe(r, 400); spur.push((await lage(r))[0]); await zurueck(r); spur.push((await lage(r))[0]);
  pruefe("V5", "Fristen, Link, Thema: Der Pfeil führt mit einem Tipp zu „Fristen“, danach zu „Mehr“. Vorgelesen wird „Zurück“", gleich([dort, spur], [["#einstellungen?thema=zahlungen", "Zurück"], ["#fristen", "#mehr"]], "Weg"));
  await tipp(r, '#nav a[href="#fristen"]'); await gehe(r, "einstellungen?thema=probe"); await r.fill("#dr", "abc"); const w2 = []; for (const knopf of ["Weiter bearbeiten", "Ja, verwerfen"]) { await tipp(r, ".es-zurueck"); await ruhe(r, 500); w2.push((await lage(r))[2]); await r.locator("dialog[open] button", { hasText: knopf }).click(); await ruhe(r, 900); w2.push([(await lage(r))[0], await r.locator("#dr").count() ? await r.inputValue("#dr") : ""]); } await zurueck(r); w2.push((await lage(r))[0]);
  pruefe("V5", "derselbe Weg mit angefangener Eingabe: erst die Frage, „Weiter bearbeiten“ behält den Text, „Ja“ führt zu „Fristen“, der Verlauf bleibt sauber", gleich(w2, [frage, ["#einstellungen?thema=probe", "abc"], frage, ["#fristen", ""], "#mehr"], "Weg")); await ende(r, "V5");
  const d = await seite({ hash: "einstellungen?thema=preise" }); await tipp(d, ".es-zurueck"); await ruhe(d, 500); pruefe("V5", "Thema direkt geöffnet: Der Pfeil führt zur Liste, von dort geht kein Pfeil wieder ins Thema", gleich([await lage(d), (await pfeile(d))[0]], [["#einstellungen", "liste", ""], false], "Liste")); await ende(d, "V5");
  const q = await seite({ hash: "einstellungen?thema=probe", vorher: DRECK }); await q.fill("#dr", "xy"); await tipp(q, ".es-zurueck"); await ruhe(q, 700); const f = (await lage(q))[2]; await q.locator("dialog[open] button", { hasText: "Ja, verwerfen" }).click(); await ruhe(q, 800); pruefe("V5", "Thema direkt geöffnet: auch dort die Frage, dann die Liste", gleich([f, await lage(q)], [frage, ["#einstellungen", "liste", ""]], "Weg")); await ende(q, "V5");
});

fall("V6", async () => { // Akte quer geöffnet (PC-Ansicht), dann hochkant: Knöpfe und Hinweis, die es nur am Handy gibt, sind sofort da, quer wieder weg
  const daten = (t) => { PUNKTE(t); const x = t.schueler.find((y) => y.klasse === "B197" && !y.inaktiv_seit); x.b197_testfahrt_am = null; x.zahlung_gesperrt_seit = null; x.antrag_am = "2025-06-01"; x.reakt_bezahlt_bis = "2027-06-01"; x.reakt_status = "bezahlt"; x.theorie_frist_bis = null; window_id = x.id; }; let window_id = "";
  for (const [breit, hoch] of [[[915, 412], [412, 915]], [[1180, 820], [820, 1180]]]) {
    const p = await seite({ w: breit[0], h: breit[1], tipp: true, rolle: "buero", daten }), da = () => p.evaluate(() => [document.querySelectorAll("[data-testfahrt]").length, document.querySelectorAll(".akte-zahl-knoepfe [data-spunkte]").length, /Antrag abgelaufen/.test(document.querySelector(".akte-status").textContent) ? 1 : 0]); await gehe(p, "akte?id=" + window_id); await ruhe(p, 500);
    const wege = [await da()]; for (const l of [hoch, breit, hoch]) { await drehe(p, ...l); wege.push(await da()); } pruefe("V6", `Akte drehen: Testfahrt, Punkte und Hinweis sind hochkant sofort da und quer weg (${breit[0]} auf ${hoch[0]})`, gleich(wege, [[0, 0, 0], [1, 1, 1], [0, 0, 0], [1, 1, 1]], "Testfahrt, Punkte, Hinweis"));
    await gehe(p, `akte?id=${window_id}&reiter=notizen`); await drehe(p, ...breit); await p.fill("#nzText", "angefangen"); await p.evaluate(() => { window.__feld = document.getElementById("nzText"); }); const kopf = [(await da())[2]]; await drehe(p, ...hoch); kopf.push((await da())[2]); await drehe(p, ...breit); kopf.push((await da())[2]); await drehe(p, ...hoch);
    pruefe("V6", `Angefangener Text im Reiter „Notizen“ bleibt beim Drehen stehen, nur der Hinweis im Kopf wechselt (${breit[0]} auf ${hoch[0]})`, gleich([await p.inputValue("#nzText"), await p.evaluate(() => window.__feld.isConnected), kopf], ["angefangen", true, [0, 1, 0]], "Text"));
    await p.fill("#nzText", ""); await p.evaluate(() => document.activeElement.blur()); await gehe(p, "akte?id=" + window_id); await tipp(p, "#akteBearb"); await p.fill("dialog[open] [name=name]", "Neuer Name"); await drehe(p, ...breit); await drehe(p, ...hoch); pruefe("V6", `Offenes Fenster „Bearbeiten“ mit Text übersteht das Drehen (${breit[0]} auf ${hoch[0]})`, gleich(await p.inputValue("dialog[open] [name=name]"), "Neuer Name", "Feld")); await ende(p, "V6");
  }
});

/* ================= S: Schülerliste ================= */
// Besondere Schüler: alle Nummern und HTML im Namen, Archiv mit offener Zahlung, Warteliste, beide ohne Fahrlehrer
const PUNKTE = (t) => { (t.fahrschule_einstellungen = t.fahrschule_einstellungen || []).push({ fahrschule_id: "fs-test-1", schluessel: "punkte.system", wert: { aktiv: true } }); };
const MEHR = (t) => { const s = t.schueler; s.push(
  { ...s[0], id: "x1", name: "Zoe <b>Test</b>", telefon: "0171 555", bewerbernummer: "AB 47 11", kundennummer: 4711, klasse: null, ausbildung: { form: "Automatik", profil: "rot" }, fahrlehrer_id: null },
  { ...s[1], id: "x2", name: "Archiv Offen", inaktiv_seit: "2026-10-01", zahlung_gesperrt_seit: "2026-09-01T10:00:00Z", zahlung_gesperrt_grund: "Rechnung" },
  { ...s[2], id: "x3", name: "Warte Muster", theorie_bestanden_am: null, fahrlehrer_id: null, ausbildung: { theorieWait: true } }); };
const zeilen = (p) => p.evaluate(() => [...document.querySelectorAll("#sListe a.h-kontakt")].map((a) => ({ id: new URLSearchParams(a.hash.split("?")[1]).get("id"), name: a.querySelector(".h-name").textContent, zwei: a.querySelector(".h-zwei>span").textContent, hinweis: (a.querySelector(".h-hinweis") || { textContent: "" }).textContent, farbe: (a.querySelector(".h-kreis").className.match(/rot|gelb/) || ["grau"])[0] })));
const suchfeld = (p) => p.evaluate(() => { const a = document.activeElement; return [a.id, a.value, a.selectionStart]; }); // Cursor
const gewaehlt = (p) => p.evaluate(() => { const z = document.querySelector(".h-gewaehlt"); return z.checkVisibility() ? z.firstElementChild.textContent : ""; }); // Zeile der aktiven Filter
const waehle = (p, id, was) => p.locator(`.fl-blatt [data-fl-id="${id}"] label`, { hasText: was }).click();
const nachgeladen = async (p) => { await p.evaluate(() => { window.__fertig = 0; ladeDaten().then(() => { window.__fertig = 1; }); }); await bis(p, () => window.__fertig, "neu geladen"); await ruhe(p); };
// Dieselben Filter noch einmal ausgeschrieben, unabhängig von schuelerFiltern(): So fällt auch ein Fehler auf, den PC und Handy gemeinsam hätten
const sollAuswahl = (w) => S.schueler.filter((x) => {
  const q = (w.suche || "").trim().toLowerCase(), eng = q.replace(/\s/g, ""), nr = q.replace(/^k[-\s]?/, "").replace(/^0+(?=\d)/, ""), wartet = !x.inaktiv_seit && !!wartetArt(x), nz = S.notizen.filter((n) => n.schueler_id === x.id && !n.erledigt_am);
  if (!{ "": !x.inaktiv_seit && !wartet, warte: wartet, inaktiv: !!x.inaktiv_seit, alle: true }[w.sicht || ""]) return false;
  if (w.klasse && (x.klasse || (x.ausbildung.form === "Automatik" ? "B78" : x.ausbildung.form)) !== w.klasse) return false;
  if (w.lehrer && (x.fahrlehrer_id || "ohne") !== w.lehrer) return false;
  if (w.notiz && !{ offen: nz.length > 0, ungelesen: nz.some((n) => !S.gelesen.some((g) => g.notiz_id === n.id)), theorie: theorieOffen(x) }[w.notiz]) return false;
  return !q || x.name.toLowerCase().includes(q) || [x.telefon, x.bewerbernummer].some((n) => (n || "").toLowerCase().replace(/\s/g, "").includes(eng)) || (/^\d+$/.test(nr) && !!x.kundennummer && (String(x.kundennummer) === nr || kundennummerAnzeige(x).toLowerCase().includes(q)));
}).sort((a, b) => a.name.localeCompare(b.name, "de")).map((x) => x.id);
fall("S1", async () => { // je Rolle 45 Adressen: zuerst jede Auswahl einzeln, dann gewürfelt (fester Startwert)
  const WAHL = { sicht: ["", "warte", "inaktiv", "alle"], klasse: ["B", "B78", "B197", "CE"], lehrer: ["ohne", "fl-1", "fl-2"], notiz: ["offen", "ungelesen", "theorie"], suche: ["mu", " Muster ", "0171555", "4711", "K-04711", "ab47", "<b", "e"] };
  await Promise.all([["leitung", 412], ["fahrend", 360], ["buero", 740], ["super", 820]].map(async ([rolle, w], k) => {
    let r = 5 + k; const z = () => (r = (r * 16807) % 2147483647) / 2147483647, eins = (l) => l[Math.floor(z() * l.length)];
    const [p, pc] = await Promise.all([seite({ rolle, w, daten: MEHR, hash: "schueler" }), seite({ rolle, w: 1366, h: 860, daten: MEHR, hash: "schueler" })]), falsch = [], laengen = new Set(); let sortiert = 0; await Promise.all([p, pc].map((x) => x.evaluate(() => { S.schueler.reverse(); zeichne(); }))); // die Datenbank liefert schon sortiert, die Liste muss es selbst tun
    const lagen = Object.entries(WAHL).flatMap(([n, l]) => l.map((x) => ({ [n]: x }))); while (lagen.length < 45) lagen.push(Object.fromEntries(Object.entries(WAHL).filter(([n]) => z() < (n === "sicht" ? .8 : .4)).map(([n, l]) => [n, eins(l)])));
    for (const w of lagen) {
      const hash = "schueler?" + new URLSearchParams(w); await Promise.all([p, pc].map(async (x) => { await x.evaluate((h) => { location.hash = "#" + h; }, hash); await ruhe(x, 70); }));
      const hier = await zeilen(p), ids = hier.map((x) => x.id), da = await pc.evaluate(() => [...document.querySelectorAll(".schuelertab tbody .name-link")].map((a) => new URLSearchParams(a.hash.split("?")[1]).get("id"))), soller = await p.evaluate(sollAuswahl, w), titel = (await stand(p)).titel; laengen.add(ids.length);
      falsch.push(gleich(ids, da, hash + ", PC"), gleich(ids, soller, hash + ", ausgeschrieben"), soll(titel.startsWith(ids.length + " "), hash + ", Titel", titel));
      if (!w.notiz) { await p.evaluate((h) => { location.hash = "#" + h; }, hash + "&hinweis=1"); await ruhe(p, 70); const soller = ["rot", "gelb", "grau"].flatMap((f) => hier.filter((x) => x.hinweis && x.farbe === f).map((x) => x.id)); if (soller.join() !== hier.filter((x) => x.hinweis).map((x) => x.id).join()) sortiert++; falsch.push(gleich((await zeilen(p)).map((x) => x.id), soller, hash + ", „Mit Hinweis“: erst rot, dann gelb, dann grau, darin nach Namen")); }
    }
    pruefe("S1", `${rolle}: ${lagen.length} Adressen zeigen dieselben Schüler in derselben Reihenfolge wie die Tabelle am PC`, falsch, soll(laengen.size > 7, "die Filter wirken nicht", [...laengen]), soll(sortiert > 3, "Reihenfolge nach Farbe kam zu selten vor", sortiert));
    await gehe(pc, "schueler"); const ohne = await pc.locator(".schuelertab tbody tr").count(); await gehe(pc, "schueler?hinweis=1"); pruefe("S1", `${rolle}: „Mit Hinweis“ in der Adresse beachtet der PC nicht`, gleich(await pc.locator(".schuelertab tbody tr").count(), ohne, "Zeilen")); await ende(p, "S1"); await ende(pc, "S1");
  }));
});
// 80 gewürfelte Datenlagen: Hinter welcher Warnung steht wer, und passt der Hinweis in Farbe dazu? Läuft im Browser
const hinweisPruefen = (HEUTE) => {
  let r = 11; const w = () => (r = (r * 16807) % 2147483647) / 2147483647, eins = (l) => l[Math.floor(w() * l.length)], tag = (a, b) => KR.addDaysISO(HEUTE, Math.floor(a + w() * (b - a))), mal = (q, f) => (w() < q ? f() : null), aus = [], texte = new Set(), f = (t) => aus.push(t);
  for (let i = 0; i < 80; i++) {
    for (const x of S.schueler) Object.assign(x, { inaktiv_seit: mal(.1, () => tag(-300, 0)), vertrag_am: mal(.85, () => tag(-800, 0)), reakt_bezahlt_bis: mal(.3, () => tag(-60, 200)), reakt_status: eins(["pruefen", "bezahlt", "befreit", null]), zahlung_gesperrt_seit: mal(.07, () => tag(-50, 0)), theorie_bestanden_am: mal(.2, () => tag(-420, 0)), theorie_abgeschlossen_am: mal(.2, () => tag(-420, 0)),
      antrag_am: mal(.4, () => tag(-420, 0)), theorie_frist_bis: mal(.2, () => tag(-40, 200)), ausbildungsart: eins(["ersterwerb", "ersterwerb", "umschreibung"]), auslands_fs: eins([[], [{ land: "Türkei" }], [{ land: "Polen" }], [{ land: "Xyz" }]]), wohnsitz_de_seit: mal(.6, () => tag(-260, 0)), fahrlehrer_id: mal(.9, () => eins(S.lehrer).id) });
    for (const l of S.lehrer) l.aktiv = w() > .1;
    for (const n of S.notizen) Object.assign(n, { schueler_id: eins(S.schueler).id, erledigt_am: mal(.4, () => HEUTE), art: eins(["info", "stopp", "info"]) });
    for (const a of S.aufgaben) Object.assign(a, { schueler_id: eins(S.schueler).id, erledigt_am: mal(.4, () => HEUTE), faellig_am: mal(.7, () => tag(-5, 5)), dringend: w() < .2, fuer_person_id: eins([null, null, ...S.personen.map((q) => q.id)]) });
    for (const q of S.pruefungstermine) Object.assign(q, { schueler_id: eins(S.schueler).id, datum: tag(-20, 30), status: eins(["geplant", "geplant", "bestanden"]), ergebnis_uebernommen: w() > .3, tuev_gutschein: w() > .5 });
    wartIndex = null;
    const h = HEUTE, d = hinweisDaten(), H = new Map(S.schueler.map((x) => [x.id, schuelerHinweis(x, d)])), Z = zaehleFristen(), akt = S.schueler.filter((x) => !x.inaktiv_seit), da = (l) => l.map((n) => akt.find((x) => x.id === n.schueler_id)).filter(Boolean), begruendet = new Set();
    for (const v of H.values()) if (v) texte.add(v.text);
    // zahl: So viele nennt „Heute“ oder „Fristen“. Damit prüft der Test auch, dass er selbst die richtigen Schüler sucht
    const muss = (name, menge, stufen, zahl = menge.length) => { if (zahl !== menge.length) f(`${name}: Zahl ${zahl}, Menge ${menge.length}`); for (const x of menge) { const v = H.get(x.id); begruendet.add(x.id); if (!v || !stufen.includes(v.stufe)) f(`Lage ${i}, ${name}: ${x.name} ${JSON.stringify(v)}`); } };
    const st = (info) => (...s) => akt.filter((x) => s.includes(info(x, h).stufe)), R = st(KR.reaktInfo), A = st(KR.antragInfo), F = st(KR.theorieFristInfo), U = st(KR.umschreibInfo), T = st(KR.theorieInfo), rot = ["rot"], bunt = ["rot", "gelb"];
    muss("Sperre", akt.filter(bueroGesperrt), rot, heuteZahlen().offen); muss("Reaktivierung überfällig", R("gesperrt"), rot, Z.gesperrt); muss("Reaktivierung prüfen", R("pruefen_faellig"), bunt, Z.pruefen); muss("Reaktivierung bald", R("bald"), bunt, Z.bald);
    muss("Antrag abgelaufen", A("abgelaufen"), rot, Z.antragAb); muss("Antrag bald", A("bald"), bunt, Z.antragBald); muss("Frist vorbei", F("abgelaufen"), rot, Z.fristAb); muss("Frist bald", F("bald"), bunt, Z.fristBald);
    muss("Umschreiber abgelaufen", U("abgelaufen"), rot, Z.umAb); muss("Umschreiber bald", U("bald"), bunt, Z.umBald); muss("Umschreiber prüfen", U("land_pruefen", "ohne_datum"), bunt, Z.umPruefen); muss("Theorie", T("abgelaufen", "bald", "demnaechst"), bunt, Z.theorie); muss("Theorie abgelaufen", T("abgelaufen"), rot);
    muss("ohne Vertragsdatum", akt.filter((x) => ohneVertragsdatum(x, KR.reaktInfo(x, h))), ["rot", "gelb", ""], Z.ohneDatum); muss("Fahrlehrer gesperrt", akt.filter((x) => (S.lehrer.find((l) => l.id === x.fahrlehrer_id) || {}).aktiv === false), bunt);
    const geplant = S.pruefungstermine.filter((q) => q.status === "geplant"), notiz = S.notizen.filter((n) => !n.erledigt_am), meine = fuerMich();
    muss("Prüfung", da(geplant.filter((q) => q.datum < h).concat(S.pruefungstermine.filter(ergAppOffen))), bunt); muss("Haken", da(geplant.filter((q) => q.datum >= h && q.datum <= KR.addDaysISO(h, 14) && HAKEN.some(([k]) => !q[k]))), bunt);
    muss("Notiz", da(notiz.filter((n) => !S.gelesen.some((g) => g.notiz_id === n.id))), bunt); muss("Stopp", da(notiz.filter((n) => n.art === "stopp")), rot);
    muss("Aufgabe überfällig oder dringend", da(meine.filter((a) => aufgabeStufe(a) === "rot")), rot); muss("Aufgabe heute", da(meine.filter((a) => aufgabeStufe(a) === "heute")), bunt);
    for (const x of akt) if (H.get(x.id) && !begruendet.has(x.id)) f(`Lage ${i}: ${x.name} hat einen Hinweis ohne Grund ${JSON.stringify(H.get(x.id))}`);
    for (const x of S.schueler.filter((x) => x.inaktiv_seit)) { const v = H.get(x.id); if ((v ? v.stufe + v.text : "") !== (x.zahlung_gesperrt_seit ? "rotZahlung offen" : "")) f("Archiv: " + JSON.stringify(v)); }
    for (const [id, v] of H) if (v && /^Aufgabe/.test(v.text) && !meine.some((a) => a.schueler_id === id)) f("Aufgabe einer anderen Person bei " + id);
  }
  zeichne(); return { aus, texte: [...texte] };
};
fall("S2", async () => {
  for (const rolle of ["leitung", "buero"]) {
    const p = await seite({ rolle, w: 360, h: 740, daten: MEHR, hash: "schueler" }), r = await p.evaluate(hinweisPruefen, HEUTE);
    pruefe("S2", `${rolle}: 80 Datenlagen, jeder Schüler hinter einer Warnung hat einen Hinweis in passender Farbe, keiner ohne Grund`, r.aus, soll(r.texte.length >= 23, "zu wenige Arten von Hinweisen", r.texte));
    const eng = await p.evaluate((texte) => { const l = document.querySelector("#sListe .h-liste"); return texte.filter((t) => { l.insertAdjacentHTML("beforeend", `<a class="h-zeile h-kontakt"><span class="h-kreis">B</span><span class="h-mitte"><span class="h-name">N</span><span class="h-zwei"><span>ohne Fahrlehrer</span><span class="h-hinweis rot">${t}</span></span></span></a>`); const h = l.lastElementChild.querySelector(".h-hinweis"), k = h.getBoundingClientRect(), fl = h.previousElementSibling; return fl.scrollWidth > fl.clientWidth + 1 || k.right > innerWidth - 15 || h.scrollWidth > h.clientWidth + 1 || k.height > 25; }); }, r.texte);
    pruefe("S2", `${rolle}: jeder Text passt bei 360 px ganz neben oder unter „ohne Fahrlehrer“`, eng);
    const unten = await p.evaluate(() => [...document.querySelectorAll("#sListe .h-kontakt:not([href]) .h-hinweis")].filter((h) => h.getBoundingClientRect().top > h.previousElementSibling.getBoundingClientRect().bottom - 3).map((h) => h.textContent)); pruefe("S2", `${rolle}: „Reaktivierung …“ und „Prüfung vorbereiten“ stehen bei 360 px in derselben Zeile wie „ohne Fahrlehrer“`, gleich(unten.filter((t) => /^(Reaktivierung|Prüfung)/.test(t)), [], "rückt in die zweite Zeile"), soll(["fällig", "prüfen", "bald"].every((t) => r.texte.includes("Reaktivierung " + t)) && r.texte.includes("Prüfung vorbereiten"), "kam nicht vor", r.texte)); await ende(p, "S2");
  }
});
fall("S3", async () => { // Ein Schüler hat alles auf einmal. Nach und nach fällt der oberste Grund weg
  const p = await seite({ rolle: "buero", hash: "schueler" });
  const ist = await p.evaluate((h) => {
    const t = (n) => KR.addDaysISO(h, n), x = S.schueler.find((y) => y.id === "s3"), l = S.lehrer.find((y) => y.id === x.fahrlehrer_id), ich = S.sitzung.id, a = { ...S.aufgaben[0], id: "a1", schueler_id: "s3", fuer_person_id: ich, fuer_profil_id: null, faellig_am: t(-2), dringend: false, heute: false, erledigt_am: null }, pr = { ...S.pruefungstermine[0], schueler_id: "s3", ergebnis_uebernommen: true };
    S.aufgaben = [a]; const n = { ...S.notizen[0], id: "n1", schueler_id: "s3", art: "stopp", erledigt_am: null }; S.notizen = [n]; S.gelesen = [];
    const p1 = { ...pr, id: "p1", status: "geplant", datum: t(-1) }, p2 = { ...pr, id: "p2", status: "bestanden", datum: t(-3), ergebnis_uebernommen: false }, p3 = { ...pr, id: "p3", status: "geplant", datum: t(5), tuev_gutschein: false }; S.pruefungstermine = [p1, p2, p3];
    Object.assign(x, { inaktiv_seit: null, ausbildung: {}, zahlung_gesperrt_seit: t(-9), vertrag_am: t(-700), reakt_status: null, reakt_bezahlt_bis: t(-10), theorie_frist_bis: t(-5), antrag_am: t(-500), ausbildungsart: "umschreibung", auslands_fs: [{ land: "Türkei" }], wohnsitz_de_seit: t(-300), theorie_abgeschlossen_am: t(-500), theorie_bestanden_am: null }); l.aktiv = false;
    const zeigt = () => { wartIndex = null; zeichne(); const z = document.querySelector('#sListe a[href="#akte?id=s3"]'), e = z && z.querySelector(".h-hinweis"); return !e ? "" : [e.textContent, e.classList[1] || "grau", ...((z.querySelector(".h-kreis").className.match(/rot|gelb/) || [])[0] === e.classList[1] ? [] : ["Kreis hat eine andere Farbe"])].join(" "); };
    const weg = [() => { x.zahlung_gesperrt_seit = null; }, () => { x.reakt_status = "pruefen"; }, () => { x.theorie_frist_bis = t(10); }, () => { x.antrag_am = t(-350); }, () => { x.wohnsitz_de_seit = t(-170); }, () => { x.theorie_abgeschlossen_am = t(-355); }, () => { Object.assign(a, { faellig_am: null, dringend: true }); }, () => { Object.assign(a, { dringend: false, heute: true }); }, () => { n.art = "info"; },
      () => { p1.status = "abgesagt"; }, () => { p2.ergebnis_uebernommen = true; }, () => { l.aktiv = true; }, () => { a.erledigt_am = h; }, () => { x.reakt_bezahlt_bis = t(10); x.reakt_status = "bezahlt"; }, () => { Object.assign(x, { vertrag_am: null, reakt_bezahlt_bis: null, reakt_status: null }); }, () => { x.theorie_frist_bis = null; }, () => { x.antrag_am = null; }, () => { x.auslands_fs = [{ land: "Quatsch" }]; }, () => { x.ausbildungsart = "ersterwerb"; }, () => { x.theorie_abgeschlossen_am = null; },
      () => { for (const [k] of HAKEN) p3[k] = true; }, () => { S.gelesen = [{ notiz_id: "n1", fahrlehrer_id: "fl-1", gelesen_am: h }]; }, () => { x.vertrag_am = t(-5); }], aus = [zeigt()];
    for (const w of weg) { w(); aus.push(zeigt()); }
    Object.assign(x, { inaktiv_seit: t(-1), vertrag_am: null, theorie_frist_bis: t(-5) }); location.hash = "#schueler?sicht=inaktiv"; const archiv = [schuelerHinweis(x)]; x.zahlung_gesperrt_seit = h; archiv.push(schuelerHinweis(x).text); return { aus, archiv };
  }, HEUTE);
  const REIHE = ["Zahlung ausstehend rot", "Reaktivierung fällig rot", "Theorie-Frist vorbei rot", "Antrag abgelaufen rot", "Führerschein abgelaufen rot", "Theorie abgelaufen rot", "Aufgabe überfällig rot", "Aufgabe dringend rot", "Stopp-Notiz rot", "Ergebnis fehlt gelb", "Ergebnis übernehmen gelb", "Fahrlehrer gesperrt gelb", "Aufgabe heute gelb",
    "Reaktivierung prüfen gelb", "Reaktivierung bald gelb", "Theorie-Frist bald gelb", "Antrag läuft ab gelb", "Führerschein läuft ab gelb", "Land prüfen gelb", "Theorie läuft ab gelb", "Prüfung vorbereiten gelb", "Notiz ungelesen gelb", "Vertragsdatum fehlt grau", ""];
  pruefe("S3", `${REIHE.length - 1} Hinweise, immer der dringendste zuerst, Text und Farbe stehen in der Zeile`, REIHE.map((x, i) => gleich(ist.aus[i], x, `Schritt ${i + 1}`)), gleich(ist.archiv, [null, "Zahlung offen"], "Archiv")); await ende(p, "S3");
});
fall("S4", async () => { // Suche
  const p = await seite({ rolle: "buero", daten: MEHR }); await leiste(p, "schueler"); await p.evaluate(() => { window.__feld = document.getElementById("sSuche"); }); const kn = await p.evaluate(() => kundennummerAnzeige({ kundennummer: 4711 }));
  await tipp(p, "#sSuche"); for (const z of "Muster") { await p.keyboard.type(z); await ruhe(p, 90); await p.evaluate(() => zeichne()); } await ruhe(p, 400); const a = await suchfeld(p), l = await zeilen(p); // bei jedem Buchstaben zeichnet sich die Seite neu
  await p.keyboard.press("ArrowLeft"); await p.keyboard.press("ArrowLeft"); await p.keyboard.type("x"); await nachgeladen(p); const b = await suchfeld(p); await p.keyboard.type(" "); await ruhe(p, 400); await nachgeladen(p); const c = await suchfeld(p); await p.keyboard.press("End"); await p.keyboard.type(" "); await ruhe(p, 400); await nachgeladen(p); const e = await suchfeld(p);
  pruefe("S4", "Schreiben, Neuzeichnen, Nachladen: Text und Cursor bleiben, auch mitten im Wort und nach einem Leerzeichen", gleich([a, b, c, e], [["sSuche", "Muster", 6], ["sSuche", "Mustxer", 5], ["sSuche", "Mustx er", 6], ["sSuche", "Mustx er ", 9]], "Feld"), soll(l.length > 3 && l.every((x) => /Muster/.test(x.name)), "Treffer", l), soll(await p.evaluate(() => window.__feld === document.getElementById("sSuche")), "das Feld wurde ersetzt"));
  for (const [q, zwei] of [["4711", kn], ["k-04711", kn], ["0171555", "0171 555"], ["ab47", "Bewerbernr. AB 47 11"], ["zoe", "ohne Fahrlehrer"]]) { await p.fill("#sSuche", q); await ruhe(p, 400); pruefe("S4", `Suche „${q}“ findet den einen Schüler, die zweite Zeile zeigt „${zwei}“`, gleich((await zeilen(p)).map((x) => [x.name, x.zwei]), [["Zoe <b>Test</b>", zwei]], "Zeile")); }
  await p.fill("#sSuche", "Muster"); await p.locator("#sListe a.h-kontakt").first().click(); await ruhe(p, 400); const s1 = await stand(p); await zurueck(p); const s2 = await stand(p), f = await p.inputValue("#sSuche"); await zurueck(p);
  pruefe("S4", "gleich nach dem Schreiben eine Zeile antippen: Akte öffnet, Zurück führt zur Suche, noch ein Zurück nach „Heute“", gleich([s1.bereich, s2.hash, f, (await stand(p)).bereich], ["akte", "#schueler?suche=Muster", "Muster", "heute"], "Weg"));
  // Gesperrt, während der Cursor in der Suche steht: Die PIN landet nicht im Suchfeld
  await leiste(p, "schueler"); await tipp(p, "#sSuche"); await p.keyboard.type("mus"); await ruhe(p, 350); await p.evaluate(() => { beendeSitzung(); zeigeWer(); }); await ruhe(p, 400); await p.locator("#werListe button", { hasText: "Paula Muster" }).click(); await ruhe(p, 600); await p.keyboard.type("7352", { delay: 60 }); await ruhe(p, 700);
  pruefe("S4", "PIN über die Tastatur landet nicht in der Suche", gleich(await p.evaluate(() => [document.getElementById("wer").hidden, document.getElementById("sSuche").value]), [true, "mus"], "Feld")); await ende(p, "S4");
});
fall("S5", async () => { // Knöpfe, Filter-Blatt, Zurück-Taste
  const p = await seite({ rolle: "buero", daten: MEHR }); await leiste(p, "schueler"); const n = (await zeilen(p)).length, an = () => p.evaluate(() => [...document.querySelectorAll('[data-hsl][aria-pressed="true"]')].map((b) => b.textContent)), zahl = () => p.evaluate(() => { const z = document.querySelector("#sFilter .h-zahl"); return z.checkVisibility() ? z.textContent : ""; });
  await tipp(p, "#sFilter"); await ruhe(p, 500); await waehle(p, "klasse", /^B \(/); await ruhe(p); const sofort = [(await zeilen(p)).length < n, await gewaehlt(p), (await stand(p)).fenster]; await nachgeladen(p); await waehle(p, "lehrer", "Anton"); await ruhe(p); await zurueck(p); const s = await stand(p), l = await zeilen(p);
  pruefe("S5", "Filter-Blatt: jede Wahl wirkt sofort, die Zurück-Taste schließt nur das Blatt und behält sie", gleich(sofort, [true, "Klasse B", 1], "sofort"), gleich([s.bereich, s.fenster, s.hash, await gewaehlt(p), await zahl()], ["schueler", 0, "#schueler?klasse=B&lehrer=fl-1", "Klasse B, Anton", "2"], "danach"), soll(l.length && l.every((x) => x.zwei === "Anton"), "Liste", l));
  await tipp(p, '[data-hsl="hinweis"]'); const a = [await gewaehlt(p), await an()]; await tipp(p, '[data-hsl="ohne"]'); const b = [await gewaehlt(p), await an()]; await tipp(p, "[data-hslweg]"); const c = [(await stand(p)).hash, (await stand(p)).titel, await gewaehlt(p), await an(), await zahl()];
  pruefe("S5", "Knöpfe „Mit Hinweis“, „Ohne Fahrlehrer“ und „Zurücksetzen“", gleich([a, b, c], [["Klasse B, Anton", ["Mit Hinweis"]], ["Klasse B, ohne Fahrlehrer", ["Ohne Fahrlehrer"]], ["#schueler", n + " Schüler", "", ["Alle"], ""]], "Filter")); await zurueck(p); pruefe("S5", "Filter legen keine Schritte in den Verlauf", gleich((await stand(p)).bereich, "heute", "Zurück"));
  await leiste(p, "schueler"); await tipp(p, "#sFilter"); await ruhe(p, 500); await waehle(p, "sicht", "Warteliste"); await p.click(".fl-fertig"); await ruhe(p, 600); const w = [(await stand(p)).hash, await gewaehlt(p)]; await p.fill("#sSuche", "mu"); await ruhe(p, 700); await leiste(p, "schueler"); pruefe("S5", "„Fertig“ übernimmt die Wahl. Noch ein Tipp auf „Schüler“ in der Leiste setzt Suche und Filter zurück", gleich([w, (await stand(p)).hash, await gewaehlt(p), await p.inputValue("#sSuche")], [["#schueler?sicht=warte", "Warteliste"], "#schueler", "", ""], "Weg")); await zurueck(p); pruefe("S5", "auch das legt keinen Schritt in den Verlauf", gleich((await stand(p)).bereich, "heute", "Zurück")); await leiste(p, "schueler");
  for (const h of ["sicht=inaktiv", "klasse=CE&lehrer=fl-1", "notiz=theorie&hinweis=1", "sicht=alle&suche=mu"]) { // „Alle“ ist nur dunkel, wenn wirklich alle da stehen, und ein Tipp hebt jeden Filter auf
    await gehe(p, "schueler?" + h); await ruhe(p, 600); const vor = await an(), suche = new URLSearchParams(h).get("suche") || ""; await tipp(p, '[data-hsl=""]'); const nach = await stand(p);
    pruefe("S5", `„Alle“ bei ${h}: vorher nicht als gewählt gezeigt, der Tipp hebt alle Filter auf, die Suche bleibt`, soll(!vor.includes("Alle"), "vorher gewählt", vor), gleich([nach.hash, await gewaehlt(p), await an(), await zahl(), await p.inputValue("#sSuche")], [suche ? "#schueler?suche=mu" : "#schueler", "", ["Alle"], "", suche], "danach")); if (!suche) pruefe("S5", `danach steht die ganze Liste da (${h})`, gleich((await zeilen(p)).length, n, "Zeilen"));
  }
  await gehe(p, "schueler"); await ruhe(p, 600);
  // Sperre bei offenem Blatt: Blatt zu, die Wahl steht sichtbar da
  await tipp(p, "#sFilter"); await ruhe(p, 500); await waehle(p, "klasse", /^B \(/); await p.evaluate(() => { beendeSitzung(); zeigeWer(); }); await ruhe(p, 900); await anmelden(p, "Paula Muster", "7352"); await ruhe(p, 500); const g = await stand(p); pruefe("S5", "gesperrt bei offenem Blatt: danach ist es zu, die Wahl bleibt sichtbar", gleich([g.bereich, g.fenster, g.hash, await gewaehlt(p)], ["schueler", 0, "#schueler?klasse=B", "Klasse B"], "danach")); await ende(p, "S5");
});
fall("S6", async () => { // Über eine Warnung kommen: Der Filter steht da, die Zahl passt
  const p = await seite({ daten: MEHR }), ziele = await p.evaluate(() => heuteWarnungen().map((w) => { const t = document.createElement("template"); t.innerHTML = w.html; const a = t.content.firstElementChild; return [a.getAttribute("href"), Number(a.querySelector("b").textContent)]; }).filter(([h]) => h.startsWith("#schueler?"))), falsch = [];
  for (const [ziel, zahl] of ziele) {
    await leiste(p, "heute"); await p.evaluate(() => document.querySelectorAll("#ansicht details").forEach((d) => { d.open = true; })); await p.locator(`#ansicht a.h-zeile[href="${ziel}"]`).first().click(); await ruhe(p); const wort = await gewaehlt(p), z = async () => (await zeilen(p)).length; let da = await z(); const warte = p.locator('[data-hslsicht="warte"]'); await ruhe(p, 600);
    if (await warte.count()) { await warte.click(); await ruhe(p); da += await z(); } falsch.push(gleich([wort, da], [{ "#schueler?lehrer=ohne": "Ohne Fahrlehrer", "#schueler?notiz=ungelesen": "Notiz nicht gelesen" }[ziel], zahl], ziel));
  }
  pruefe("S6", "Tipp auf eine Warnung: aktiver Filter steht da, mit der Warteliste so viele Schüler wie auf „Heute“", gleich(ziele.map((x) => x[0]).sort(), ["#schueler?lehrer=ohne", "#schueler?notiz=ungelesen"], "Warnungen in den Beispieldaten"), falsch); const worte = [];
  for (const h of ["sicht=warte", "sicht=inaktiv", "sicht=alle&notiz=theorie", "klasse=B197&lehrer=fl-2&notiz=offen", "lehrer=weg", "suche=mu", "hinweis=1"]) { await gehe(p, "schueler?" + h); worte.push(await gewaehlt(p)); }
  pruefe("S6", "jeder Filter aus der Adresse steht in Worten da, Suche und Knöpfe zeigen sich selbst", gleich(worte, ["Warteliste", "Archiv", "Alle Listen, Theorie nicht vollständig", "Klasse B197, Berta, mit offener Notiz", "Unbekannter Fahrlehrer", "", ""], "Worte")); await ende(p, "S6");
  // Fahrschule wechseln: Ein Filter der alten bleibt nicht stumm
  const q = await seite({ rolle: "super", hash: "schueler?lehrer=fl-1" }); await leiste(q, "mehr"); await q.selectOption("#schulWahl", { index: 1 }); await bis(q, () => S.geladenAm && !/lade/.test(document.getElementById("statusText").textContent), "neu geladen"); await ruhe(q, 500); await zurueck(q);
  pruefe("S6", "andere Fahrschule: alter Fahrlehrer steht als unbekannt da, „Zurücksetzen“ daneben", gleich([await gewaehlt(q), (await zeilen(q)).length, await q.isVisible("[data-hslweg]")], ["Unbekannter Fahrlehrer", 0, true], "Filter")); await ende(q, "S6");
});
fall("S7", async () => { // Titel und leere Liste
  const p = await seite({ daten: MEHR, hash: "schueler" }), n = (await zeilen(p)).length, ist = {};
  for (const h of ["", "suche=zoe", "suche=xyz", "suche=xyz&klasse=B", "sicht=inaktiv", "sicht=warte", "sicht=alle", "suche=archiv", "suche=warte", "klasse=CE&lehrer=ohne"]) { await gehe(p, "schueler" + (h && "?" + h)); ist[h] = [(await stand(p)).titel, (await zeilen(p)).length, await text(p, "#sListe")]; }
  pruefe("S7", "Titel: viele, 1, 0, Archiv, Warteliste, alle", gleich(["", "suche=zoe", "suche=xyz", "sicht=inaktiv", "sicht=warte", "sicht=alle"].map((h) => ist[h][0]), [n + " Schüler", "1 Schüler", "0 Schüler", ist["sicht=inaktiv"][1] + " im Archiv", "1 auf der Warteliste", ist["sicht=alle"][1] + " Schüler"], "Titel"), soll(n > 15 && ist["sicht=inaktiv"][1] > 1, "Beispieldaten", n));
  pruefe("S7", "nichts gefunden: Satz und passender Ausweg", [["suche=xyz", /Niemand gefunden.*„xyz“.*Suche löschen/], ["suche=xyz&klasse=B", /mit diesen Filtern.*Suche und Filter zurücksetzen/], ["klasse=CE&lehrer=ohne", /Niemand gefunden.*Filter zurücksetzen/], ["suche=archiv", /1 im Archiv zeigen/], ["suche=warte", /1 auf der Warteliste zeigen/]].map(([h, muster]) => soll(muster.test(ist[h][2]), h, ist[h][2])));
  await gehe(p, "schueler?suche=xyz&klasse=B"); await tipp(p, "[data-hslalles]"); pruefe("S7", "der Ausweg führt zur ganzen Liste", gleich([(await zeilen(p)).length, await p.inputValue("#sSuche"), await gewaehlt(p)], [n, "", ""], "Liste"));
  // „Alle versorgt“ und „Kein Hinweis offen“ nur, wenn es stimmt
  const leer = async (h) => { await gehe(p, "schueler?" + h); await p.evaluate(() => zeichne()); return (await text(p, "#sListe")).slice(0, 110); }; await p.evaluate(() => { S.schueler.forEach((x) => { if (x.id !== "x3") x.fahrlehrer_id = "fl-1"; }); }); const w = await leer("lehrer=ohne"); await p.evaluate(() => { S.schueler.forEach((x) => { x.fahrlehrer_id = "fl-1"; }); }); const alle = await leer("lehrer=ohne");
  await p.evaluate(() => { schuelerHinweis = () => null; }); const keiner = await leer("hinweis=1"); await p.evaluate(() => { S.aufgabenFehler = true; }); const luecke = await leer("hinweis=1");
  pruefe("S7", "„Alle versorgt“ und „Kein Hinweis offen“ nur, wenn es stimmt", [[w, /Auf der Warteliste schon/], [alle, /Alle versorgt/], [keiner, /Kein Hinweis offen/], [luecke, /nicht alles geladen/]].map(([t, muster]) => soll(muster.test(t), String(muster), t))); await ende(p, "S7");
  const k = await seite({ hash: "schueler?hinweis=1", daten: (t) => { NICHTS(t); t.schueler_notizen = [{ id: "stopp", fahrschule_id: "fs-test-1", schueler_id: "s3", text: "Bitte melden", art: "stopp", erstellt_am: "2026-12-01T10:00:00Z", erledigt_am: null }]; } }); await anmeldungenDa(k); const gut = await zeilen(k);
  await neuLaden(k, { schueler_notizen: "Failed to fetch" }); const ohneNotizen = await text(k, "#sListe"); await leiste(k, "heute"); await anmeldungenDa(k); await k.evaluate(() => zeichne()); const heute = [...await eingang(k), await text(k, "#ansicht .h-leer")]; await neuLaden(k, null); await gehe(k, "schueler?hinweis=1");
  pruefe("S7", "nur die Notizen lassen sich nicht laden: weder „Kein Hinweis offen“ noch „Alles erledigt“, danach steht die Stopp-Notiz wieder da", gleich([gut, await zeilen(k)].map((l) => l.map((x) => x.id + " " + x.hinweis)), [["s3 Stopp-Notiz"], ["s3 Stopp-Notiz"]], "Liste"), soll(/Es ist aber nicht alles geladen/.test(ohneNotizen), "Schüler", ohneNotizen), soll(heute[0] === "Heute" && heute[1] === "Nichts offen" && /nicht alles geladen/.test(heute[2]), "Heute", heute)); await ende(k, "S7");
  const m = await seite({ w: 360, h: 740, daten: MEHR, hash: "schueler" }), knoepfe = {}; for (const h of ["", "suche=muster", "suche=xyz", "klasse=CE&lehrer=ohne", "sicht=warte&klasse=CE"]) { await gehe(m, "schueler" + (h && "?" + h)); knoepfe[h] = await m.evaluate(() => [...document.querySelectorAll("#sListe .knopf")].filter((b) => b.checkVisibility()).map((b) => { const r = document.createRange(), k = b.getBoundingClientRect(); r.selectNodeContents(b); const t = r.getBoundingClientRect(); return [b.textContent, Math.round(Math.min(t.top - k.top, k.bottom - t.bottom)), Math.round(k.height)]; })); }
  pruefe("S7", "nichts gefunden: Nur der Ausweg ist da, „CSV importieren“ steht nur unter einer Liste oder ohne Filter", gleich(Object.fromEntries(Object.entries(knoepfe).map(([h, l]) => [h, l.map((x) => x[0]).filter((x) => !/zeigen$/.test(x))])), { "": ["Liste als CSV", "CSV importieren"], "suche=muster": ["Liste als CSV", "CSV importieren"], "suche=xyz": ["Suche löschen"], "klasse=CE&lehrer=ohne": ["Filter zurücksetzen"], "sicht=warte&klasse=CE": ["Filter zurücksetzen"] }, "Knöpfe"));
  pruefe("S7", "Zweizeilige Knöpfe haben oben und unten Luft, einzeilige bleiben 48 px hoch", Object.values(knoepfe).flat().filter(([, luft, hoch]) => luft < 5 || hoch < 48).map(kurz), soll(Object.values(knoepfe).flat().some((x) => x[2] > 48), "kein zweizeiliger Knopf in den Beispieldaten", knoepfe)); await ende(m, "S7");
  const q = await seite({ hash: "schueler", daten: (t) => { t.schueler = []; } }); const t = [(await stand(q)).titel, /Noch keine Schüler/.test(await text(q, "#sListe"))]; await tipp(q, "[data-hslneu]"); pruefe("S7", "Fahrschule ohne Schüler: „0 Schüler“, der Knopf legt den ersten an", gleich([t, /Schüler/.test(await text(q, "dialog[open] h2"))], [["0 Schüler", true], true], "leer")); await ende(q, "S7");
});
fall("S8", async () => { // Laden und ohne Netz
  const p = await seite({ hash: "schueler", laden: false, halt: ["schueler"] }); await bis(p, () => !document.getElementById("app").hidden && document.getElementById("titel").textContent, "Büro sichtbar"); await ruhe(p, 500); const a = (await stand(p)).titel; await p.evaluate(() => { window.__halt = []; }); await bis(p, () => S.geladenAm && document.querySelector("#sListe a"), "geladen"); await ruhe(p); const n = (await zeilen(p)).length, b = (await stand(p)).titel;
  await neuLaden(p, { schueler: "Failed to fetch" }); const c = [(await stand(p)).titel, (await zeilen(p)).length]; await gehe(p, "schueler?suche=xyz"); const d = [(await stand(p)).titel, await text(p, "#sListe")];
  pruefe("S8", "Titel beim Laden „Schüler“, ohne Netz bleibt der alte Stand, eine leere Liste behauptet dann keine 0", gleich([a, b, c, d[0]], ["Schüler", n + " Schüler", [n + " Schüler", n], "Schüler"], "Titel"), soll(/ohne Verbindung, das ist der Stand von 09:3\d Uhr/.test(d[1]), "Satz", d[1]), soll(await p.locator("#status.fehler").isVisible(), "Status nicht rot")); p.konsole = p.konsole.filter((x) => !/Failed to fetch/.test(x)); await ende(p, "S8");
  const q = await seite({ hash: "schueler", laden: false, vorher: () => { window.__FAKE.fehler = { schueler: "Failed to fetch" }; } }); await bis(q, () => /keine Verbindung/.test(document.getElementById("statusText").textContent), "Fehler gemeldet"); await ruhe(q); const s = await stand(q); pruefe("S8", "erstes Laden misslungen: Titel „Schüler“, kein „0 Schüler“, die Leiste geht", gleich([s.titel, s.leiste, /0 Schüler|Noch keine/.test(await text(q))], ["Schüler", 1, false], "Seite")); await q.context().close();
});
fall("S9", async () => { // Akte und zurück an dieselbe Stelle
  for (const [w, h, wo] of [[412, 915, "schueler"], [740, 360, "schueler?sicht=alle"]]) {
    const p = await seite({ w, h, daten: MEHR, hash: wo }); await anmeldungenDa(p); await p.evaluate(() => scrollTo(0, 500)); await ruhe(p); const vorher = await stand(p), l = await zeilen(p), klebt = await p.evaluate(() => Math.round(document.querySelector(".h-klebt").getBoundingClientRect().top)), id = await p.evaluate(() => { const a = [...document.querySelectorAll("#sListe a.h-kontakt")].find((x) => x.getBoundingClientRect().top > 130); a.click(); return a.hash; }); await ruhe(p, 400); const akte = await stand(p); await nachgeladen(p); await zurueck(p); const da = await stand(p);
    pruefe("S9", `Akte und zurück: gleiche Stelle, gleiche Liste, gleicher Filter (${w} x ${h})`, gleich([akte.bereich, akte.hash, akte.y, akte.aktiv], ["akte", id, 0, "schueler"], "Akte"), gleich([da.hash, da.titel, (await zeilen(p)).map((x) => x.id)], [vorher.hash, vorher.titel, l.map((x) => x.id)], "Liste"), soll(vorher.y > 200 && Math.abs(da.y - vorher.y) < 3, "Stelle", [vorher.y, da.y]), soll(h < 500 ? klebt < 0 : klebt === 0, "Suche bleibt nur hochkant oben stehen", klebt));
    await nachgeladen(p); pruefe("S9", `Nachladen lässt die Stelle stehen (${w} x ${h})`, gleich((await stand(p)).y, da.y, "Stelle")); await ende(p, "S9");
  }
});
fall("S10", async () => { // CSV und Import
  const p = await seite({ rolle: "buero", daten: MEHR, hash: "schueler" }), falsch = []; await p.evaluate(() => { BExport.herunterladen = (name, t) => { window.__csv = [name, t.trim().split(/\r?\n/).slice(1).map((z) => z.split(";"))]; }; });
  for (const [h, name] of [["", "aktiv"], ["hinweis=1", "aktiv"], ["sicht=inaktiv", "inaktiv"], ["suche=muster&lehrer=fl-1", "aktiv"], ["sicht=alle&klasse=B", "alle"]]) { await gehe(p, "schueler" + (h && "?" + h)); const l = (await zeilen(p)).map((x) => x.name); await p.evaluate(() => { window.__csv = null; }); await ruhe(p, 400); await tipp(p, "#sCsv"); const c = await p.evaluate(() => window.__csv); falsch.push(gleich([c && c[0], c && l.every((x, i) => (c[1][i] || []).some((z) => z.replace(/^"|"$/g, "") === x)), c && c[1].length], ["schueler-" + name, true, l.length], h || "alle")); }
  pruefe("S10", "„Liste als CSV“ enthält genau die gezeigten Schüler in dieser Reihenfolge, auch bei „Mit Hinweis“", falsch); await tipp(p, "#sImport"); const f = (await stand(p)).fenster; await zurueck(p);
  const ohne = await p.evaluate(() => { const alt = S.profil.rolle; S.profil.rolle = "fahrlehrer"; zeichne(); const n = document.querySelectorAll("#sImport").length; S.profil.rolle = alt; zeichne(); return [n, document.querySelectorAll("#sImport").length]; }); pruefe("S10", "„CSV importieren“ öffnet den Import und steht nur mit Recht da", gleich([f, (await stand(p)).fenster, ohne], [1, 0, [0, 1]], "Import")); await ende(p, "S10");
});
fall("S11", async () => { // Nichts geht verloren: Was die Zeile am PC zeigt und kann, steht am Handy in der Akte
  const daten = (t) => { MEHR(t); PUNKTE(t); const s = (id) => t.schueler.find((x) => x.id === id), b = t.schueler.filter((x) => x.klasse === "B197" && !x.inaktiv_seit); b[0].b197_testfahrt_am = null; b[1].b197_testfahrt_am = "2026-11-02"; Object.assign(s("s3"), { kundennummer: 1234, email: "probe@example.org", zahlung_gesperrt_seit: "2026-11-01", ausbildung: { ...s("s3").ausbildung, profil: "blau", beginn: "2026-05-04", ausgeblendetAm: "2026-11-20" } }); };
  const p = await seite({ rolle: "buero", daten, hash: "schueler?sicht=alle" });
  // Aus der Zeile vom PC: Texte und Knöpfe je Schüler
  const pc = await p.evaluate(() => { const t = document.createElement("template"); t.innerHTML = renderSchueler(); return [...t.content.querySelectorAll("tbody tr")].map((z) => { const te = (e) => (e ? e.textContent.replace(/\s+/g, " ").trim() : ""), id = new URLSearchParams(z.querySelector(".name-link").hash.split("?")[1]).get("id"), x = S.schueler.find((y) => y.id === id), sp = z.cells;
    return { id, name: x.name, woerter: [x.name, te(z.querySelector(".kundennr")), x.telefon, x.email, te(sp[1]), klasseVon(x), artName(x.ausbildungsart), bkListenPaket(x).replace(/^, /, ""), x.ausbildung.beginn && datumDE(x.ausbildung.beginn), te(sp[4]) !== datumDE(KR.todayISO()) && te(sp[4]).replace("–", "") /* heute kann schon vorbei sein, die Akte zeigt nur, was noch kommt */, FARBTYP[x.ausbildung.profil] && "Farbprofil " + FARBTYP[x.ausbildung.profil][0], x.inaktiv_seit && "Archiv seit " + datumDE(x.inaktiv_seit), x.ausbildung.ausgeblendetAm && "ausgeblendet am " + datumDE(x.ausbildung.ausgeblendetAm.slice(0, 10))].filter(Boolean),
      marken: [...z.querySelectorAll(".marke-pill")].map(te), knoepfe: [...z.querySelectorAll(".aktionen button,.aktionen a")].map((b) => [...b.attributes].find((a) => a.name.startsWith("data-")).name) }; }); });
  const MARKE = { "ohne Fahrlehrer": "ohne Fahrlehrer", "Reaktivierung offen": "Zahlung ausstehend", "Testfahrt offen": "B197-Testfahrt offen", "wartet auf Theorie": "wartet auf Theorie" }, KNOPF = { "data-testfahrt": ["", "[data-testfahrt]"], "data-zbezahlt": ["", "[data-zbezahlt]"], "data-zreakt": ["", "[data-zreakt]"], "data-zsperre": ["", "[data-zsperre]"], "data-sbeleg": ["", "[data-akte-beleg]"], "data-spunkte": ["", "[data-spunkte]"], "data-snachweis": ["", '.akte-aktionen [data-akte-reiter="nachweis"]'], "data-sbearb": ["", "#akteBearb"] };
  const fehlt = [], arten = new Set(); for (const z of pc) {
    await gehe(p, "akte?id=" + z.id); const t = await text(p), notizen = z.marken.some((m) => /^(Stopp-)?Notiz|Aufgabe/.test(m)) ? (await gehe(p, `akte?id=${z.id}&reiter=notizen`), await text(p)) : ""; if (notizen) await gehe(p, "akte?id=" + z.id);
    for (const w of z.woerter) if (!t.includes(w)) fehlt.push(`${z.name}: ${w}`);
    for (const m of z.marken) { arten.add(m.replace(/[\d.]+/g, "").trim()); const da = /^Stopp-Notiz/.test(m) ? /Stopp/.test(notizen) : /^Notiz/.test(m) ? /gelesen/.test(notizen) : /Aufgabe/.test(m) ? /Erledigt/.test(notizen) : /^Testfahrt ✓/.test(m) ? /B197-Testfahrt abgegeben am/.test(t) : t.includes(MARKE[m] || m); if (!da) fehlt.push(`${z.name}: Marke „${m}“`); }
    for (const k of z.knoepfe) { arten.add(k); if (!KNOPF[k]) fehlt.push(`neuer Knopf ${k} in der Tabelle am PC, in der Akte am Handy nicht vorgesehen`); else if (!(await p.locator(KNOPF[k][1]).first().isVisible().catch(() => false))) fehlt.push(`${z.name}: Knopf ${k}`); }
  }
  pruefe("S11", `${pc.length} Schüler: alles aus der Zeile am PC steht am Handy in der Akte`, fehlt, Object.keys(KNOPF).map((k) => soll(arten.has(k), "in den Beispieldaten nicht dabei: " + k)), soll(arten.size > 15, "zu wenige Arten", [...arten]));
  const b = pc.find((z) => z.knoepfe.includes("data-testfahrt")).id; await gehe(p, "akte?id=" + b); await tipp(p, "[data-spunkte]"); await ruhe(p, 500); const f = (await stand(p)).fenster; await zurueck(p); await tipp(p, "[data-testfahrt]"); await ruhe(p, 400);
  pruefe("S11", "„Punkte“ öffnet das Punktekonto, „B197-Testfahrt heute abgegeben“ speichert mit einem Tipp", gleich([f, await p.evaluate((i) => window.__FAKE.tabellen.schueler.find((x) => x.id === i).b197_testfahrt_am, b), await p.locator("[data-testfahrt]").count()], [1, HEUTE, 0], "Knöpfe")); await ende(p, "S11");
  const q = await seite({ hash: "akte?id=s3", daten: PUNKTE, halt: ["fahrschule_einstellungen"] }), da = () => q.locator("[data-spunkte]").count(), vor = await da(); await q.evaluate(() => { window.__halt = []; }); await ruhe(q, 1000);
  pruefe("S11", "Akte direkt geöffnet, die Einstellungen kommen später: Der Knopf „Punkte“ erscheint trotzdem", gleich([vor, await da()], [0, 1], "Knopf")); await ende(q, "S11");
});
fall("S12", async () => { // Drehen: Tabelle und Liste wechseln, nichts geht verloren (dazu V2 für Seiten mit Text)
  const p = await seite({ daten: MEHR, hash: "schueler" }), lage = () => p.evaluate(() => [document.querySelectorAll(".schuelertab").length, document.querySelectorAll(".h-klebt").length, document.getElementById("sSuche").value]); await anmeldungenDa(p);
  await tipp(p, "#sSuche"); await p.keyboard.type("Must"); await p.keyboard.press("ArrowLeft"); await drehe(p, 915, 412); const a = [await lage(), await suchfeld(p)]; await drehe(p, 412, 915); const b = [await lage(), await suchfeld(p)]; // gleich nach dem Schreiben gedreht
  pruefe("S12", "Drehen beim Schreiben: Tabelle, zurück zur Liste, Text und Cursor bleiben", gleich([a, b], [[[1, 0, "Must"], ["sSuche", "Must", 3]], [[0, 1, "Must"], ["sSuche", "Must", 3]]], "Ansicht und Cursor"));
  await gehe(p, "schueler?klasse=B&hinweis=1"); const l = (await zeilen(p)).length; await drehe(p, 915, 412); const t = await p.locator(".schuelertab tbody tr").count(); await drehe(p, 412, 915); pruefe("S12", "Filter überstehen das Drehen, „Mit Hinweis“ gilt nur in der Liste", gleich([(await zeilen(p)).length, await gewaehlt(p), t > l], [l, "Klasse B", true], "Filter"));
  await gehe(p, "schueler"); await tipp(p, "#sFilter"); await ruhe(p, 500); await waehle(p, "klasse", "CE"); await drehe(p, 915, 412); await p.click(".fl-fertig"); await ruhe(p, 600); pruefe("S12", "Drehen bei offenem Filter-Blatt: Die Wahl gilt auch in der Tabelle", gleich([(await stand(p)).hash, await p.inputValue("#sKlasse")], ["#schueler?klasse=CE", "CE"], "Wahl"));
  await drehe(p, 412, 915); await p.evaluate(() => toastUndo("Probe", () => {}, { ms: 3600000 })); await tipp(p, "#sFilter"); await ruhe(p, 500); await drehe(p, 915, 412); await drehe(p, 412, 915); const imBlatt = await p.locator(".fl-blatt .toast-undo").count(); await p.click(".fl-fertig"); await ruhe(p, 600);
  pruefe("S12", "Drehen bei offenem Filter-Blatt: „Rückgängig“ bleibt danach da und deckt das Blatt nie zu", gleich([imBlatt, await p.evaluate(() => [...document.querySelectorAll(".toast-undo")].filter((t) => t.checkVisibility()).length)], [0, 1], "Hinweise")); await ende(p, "S12");
  for (const [w, h] of [[360, 740], [390, 844]]) { // lange Liste, quer bleibt es die Handy-Ansicht
    const q = await seite({ w, h, hash: "schueler", daten: (t) => { MEHR(t); for (let i = 1; i <= 40; i++) t.schueler.push({ ...t.schueler[0], id: "lang" + i, name: "Person " + String(i).padStart(3, "0") }); } }); await anmeldungenDa(q); const falsch = [];
    for (const y of [800, 2500]) { await q.evaluate((s) => scrollTo(0, s), y); await ruhe(q); const v = (await stand(q)).y; await drehe(q, h, w); const quer = (await stand(q)).y; await drehe(q, w, h); const da = (await stand(q)).y, noch = []; for (const [b, c] of [[h, w], [w, h], [h, w], [w, h]]) { await drehe(q, b, c); noch.push((await stand(q)).y); } if (v !== y || [quer, da, ...noch].some((z) => Math.abs(z - y) > 3)) falsch.push(kurz([v, quer, da, noch])); } // mehrmals drehen, ohne dazwischen zu rollen
    await gehe(q, "fristen"); await q.evaluate(() => scrollTo(0, 300)); await ruhe(q); await drehe(q, h, w); const andere = (await stand(q)).y; pruefe("S12", `Dreimal quer und zurück mitten in der langen Liste: immer dieselbe Stelle (${w})`, falsch, soll(andere > 100, "„Fristen“ springt nach oben", andere)); await ende(q, "S12");
  }
});
fall("S13", async () => { // Platz und Farben, auch mit sehr langen Angaben
  const LANG = (t) => { MEHR(t); t.schueler.push({ ...t.schueler[0], id: "x9", name: "Maximiliane-Alexandra von und zu Hohenstein-Beispielhausen", telefon: "+49 170 1234567890", zahlung_gesperrt_seit: "2026-11-01" }); };
  for (const [w, h] of [[360, 740], [412, 915], [740, 360], [820, 1180]]) {
    const p = await seite({ w, h, daten: LANG, hash: "schueler" }), funde = []; await anmeldungenDa(p);
    for (const s of ["schueler", "schueler?sicht=inaktiv&klasse=B", "schueler?sicht=alle&notiz=theorie&lehrer=fl-1&klasse=B197", "schueler?suche=49170", "schueler?suche=xyz", "schueler?sicht=warte", "schueler?lehrer=ohne"]) {
      await gehe(p, s); await bild(p, `schueler_${w}_${s.replace(/\W+/g, "_")}`); funde.push(...[...await p.evaluate(farbSuche), ...await p.evaluate(platzSuche), ...await p.evaluate(() => { const aus = [];
        for (const e of document.querySelectorAll("#ansicht button,#ansicht a,#ansicht input")) { const r = e.getBoundingClientRect(), n = (e.id || e.textContent).slice(0, 30); if (!e.checkVisibility()) continue; if (r.height < 43.5 || r.width < 43.5) aus.push(`zu klein ${n} ${r.width} x ${r.height}`); if (r.right > innerWidth || r.left < 0) aus.push("ragt aus dem Bild " + n); }
        for (const e of document.querySelectorAll(".h-zwei>span,.h-gewaehlt span")) if (e.scrollWidth > e.clientWidth + 1) aus.push("abgeschnitten " + e.textContent); return aus; })].map((f) => `#${s}: ${f}`));
    }
    pruefe("S13", `Schülerliste bei ${w} x ${h}: hell, lesbar, 44 px, kein seitliches Wischen, nichts abgeschnitten, letzter Knopf frei`, funde); await gehe(p, "schueler"); await tipp(p, "#sFilter"); await ruhe(p, 500); pruefe("S13", `Filter-Blatt bei ${w} x ${h} hell und lesbar`, (await p.evaluate(farbSuche)).filter((f) => !/^Grund/.test(f))); await ende(p, "S13");
  }
});
fall("S14", async () => { // Doppeltipp und Ausdruck
  const p = await seite({ daten: MEHR, hash: "schueler" }); await anmeldungenDa(p); for (const wo of ["[data-hslweg]", "[data-hslalles]"]) { await gehe(p, wo === "[data-hslweg]" ? "schueler?lehrer=ohne" : "schueler?suche=xyz"); await ruhe(p, 600); const k = await mitte(p, wo), n = (await stand(p)).hash; await doppel(p, k); const s = await stand(p); pruefe("S14", `Doppeltipp auf ${wo === "[data-hslweg]" ? "„Zurücksetzen“" : "„Suche löschen“"} öffnet keine Akte`, gleich([n !== "#schueler", s.hash, s.fenster], [true, "#schueler", 0], "Seite")); }
  // Zwei Grenzfälle: Die Uhr zeigt für Tipp und neue Liste denselben Augenblick, und: Das Zeichnen selbst dauert lange
  for (const [wie, stellen] of [["gleiche Uhrzeit", () => { const uhr = Object.getOwnPropertyDescriptor(Event.prototype, "timeStamp").get; let tipp = 0; Object.defineProperty(Event.prototype, "timeStamp", { configurable: true, get() { const t = uhr.call(this); if (this.isTrusted && this.type === "click") tipp = t; return this.type === "x" && t - tipp < 100 ? tipp : t; } }); }],
    ["langsames Zeichnen", () => { const alt = schuelerFiltern; schuelerFiltern = (w) => { for (const t = new Event("y").timeStamp; new Event("y").timeStamp - t < 350;); return alt(w); }; }]]) {
    await gehe(p, "schueler?lehrer=ohne"); await ruhe(p, 600); const k = await mitte(p, "[data-hslweg]"), n = (await zeilen(p)).length; await p.evaluate(stellen); await p.touchscreen.tap(k.x, k.y); await bis(p, (x) => document.querySelectorAll("#sListe a.h-kontakt").length > x, "ganze Liste", n); await p.touchscreen.tap(k.x, k.y); await ruhe(p, 1200);
    pruefe("S14", `Doppeltipp auf „Zurücksetzen“, ${wie}: keine Akte`, gleich((await stand(p)).hash, "#schueler", "Seite"));
  }
  await p.emulateMedia({ media: "print" }); await ruhe(p, 350); await p.evaluate(() => zeichne()); const druck = await p.evaluate(() => [".h-klebt", ".h-leiste", "#sCsv", ".h-kreis", ".h-kontakt"].map((x) => document.querySelector(x).checkVisibility())), trenner = await p.evaluate(() => getComputedStyle(document.querySelector(".h-hinweis"), "::before").content); await p.emulateMedia({ media: "screen" }); await ruhe(p, 350);
  pruefe("S14", "Ausdruck vom Handy: nur die Liste, Hinweis mit Komma vom Fahrlehrer getrennt", gleich([druck, trenner], [[false, false, false, false, true], '", "'], "sichtbar, Trenner")); await ende(p, "S14");
});
fall("S15", async () => { // neue Anmeldungen und Nachweise ohne Akte
  const p = await seite({ w: 360, h: 740, vorher: () => { (window.__FAKE.rpcs = window.__FAKE.rpcs || {}).pruefungs_testfahrt_stand = () => ({ an: true, regeln: {}, jahre: 5 }); }, daten: (t) => { MEHR(t); const FS = t.schueler[0].fahrschule_id;
    t.anmeldungen = [1, 2].map((n) => ({ id: "an" + n, fahrschule_id: FS, status: "neu", vorname: "Neu", nachname: "Muster" + n, klasse: "B", eingegangen_am: "2026-12-01T10:00:00Z", datenschutz_am: "2026-12-01T10:00:00Z" }));
    t.pruefungs_testfahrten = ["Zoe Weg", "Adam Weg"].map((name, n) => ({ id: "t" + n, fahrschule_id: FS, schueler_id: "weg" + n, schueler_name: name, fahrlehrer_id: "fl-1", fahrlehrer_name: "Anton Muster", klasse: "B", beginn: "2026-11-20T10:00:00Z", ende: "2026-11-20T10:50:00Z", dauer_s: 3000, eintraege: [], ergebnis: "reif" })); t.pruefungsreife_bestaetigungen = []; } }), zeile = '#sListe a[href="#anmeldungen"]';
  await leiste(p, "schueler"); await bis(p, (x) => document.querySelector(x), "Zeile „Neue Anmeldungen“", zeile); const n = (await zeilen(p)).length, titel = (await stand(p)).titel, t = await text(p, zeile), erste = await p.evaluate((x) => document.querySelector("#sListe .h-liste").firstElementChild === document.querySelector(x), zeile); await p.fill("#sSuche", "mu"); await ruhe(p, 400); const beiSuche = await p.locator(zeile).count(); await gehe(p, "schueler"); await tipp(p, zeile);
  pruefe("S15", "neue Anmeldungen: erste Zeile mit Zahl, zählt nicht im Titel, fehlt bei einer Suche, führt hin", gleich([titel, erste, beiSuche, (await stand(p)).bereich], [n + " Schüler", true, 0, "anmeldungen"], "Zeile"), soll(/2 online angemeldet/.test(t), "Text", t));
  await gehe(p, "schueler?sicht=inaktiv"); await p.waitForSelector("#btfOhneHin button"); await ruhe(p, 600); await tipp(p, "#btfOhneHin button"); const auf = await p.evaluate(() => document.querySelector("#btfOhne details").open); await p.evaluate(() => zeichne()); await ruhe(p);
  pruefe("S15", "Archiv: Nachweise ohne Akte sind erreichbar, bleiben beim Neuzeichnen offen, lesbar und mit 44 px", gleich([auf, await p.evaluate(() => [document.querySelectorAll("#btfOhne").length, document.querySelector("#btfOhne details").open]), /Zoe Weg/.test(await text(p, "#btfOhne"))], [true, [1, true], true], "Kasten"), await p.evaluate(farbSuche), await p.evaluate(platzSuche)); await ende(p, "S15");
});

fall("S16", async () => { // Mit der Tastatur rückwärts durch die Liste: Die gewählte Zeile liegt nie unter der klebenden Suche
  for (const [w, h] of [[360, 740], [820, 1180], [740, 360]]) {
    const p = await seite({ w, h, daten: MEHR, hash: "schueler?sicht=alle" }); await anmeldungenDa(p); await p.evaluate(() => { const l = [...document.querySelectorAll("#sListe a.h-kontakt")]; l[l.length - 1].focus(); }); await ruhe(p); const verdeckt = [];
    for (let i = 0; i < 20; i++) { await p.keyboard.press("Shift+Tab"); await ruhe(p, 40); const r = await p.evaluate(() => { const a = document.activeElement, z = a.getBoundingClientRect(), o = document.elementFromPoint(z.left + 100, z.top + 4), u = document.elementFromPoint(z.left + 100, z.bottom - 4); return a.matches("#sListe a") && !(a.contains(o) && a.contains(u)) ? a.querySelector(".h-name").textContent + " bei " + Math.round(z.top) : ""; }); if (r) verdeckt.push(r); }
    pruefe("S16", `Umschalt und Tab: jede gewählte Zeile ist ganz zu sehen (${w} x ${h})`, verdeckt); await ende(p, "S16");
  }
});
fall("S17", async () => { // Der Grund für Rot oder Gelb steht auch oben in der Akte, nie zweimal, und alle Knöpfe dort sind groß genug
  for (const w of [360, 412]) {
    const p = await seite({ w, h: 740, daten: (t) => { MEHR(t); PUNKTE(t); }, hash: "schueler?sicht=alle" }), l = await zeilen(p), falsch = [], arten = new Set();
    for (const z of l) { await gehe(p, "akte?id=" + z.id); const k = await p.evaluate(() => ({ t: [...document.querySelectorAll(".akte-status li")].map((x) => x.textContent), f: [...document.querySelectorAll(".akte-status li")].map((x) => (x.firstElementChild.className.match(/rot|gelb/) || ["grau"])[0]), breit: document.documentElement.scrollWidth > document.documentElement.clientWidth }));
      arten.add(z.hinweis); const i = k.t.indexOf(z.hinweis); if (z.hinweis && (i < 0 || k.f[i] !== z.farbe)) falsch.push(`${z.name}: „${z.hinweis}“ (${z.farbe}) fehlt, da steht ${k.t.join(", ")}`); if (new Set(k.t).size !== k.t.length || (k.t.includes("Zahlung ausstehend") && k.t.includes("Reaktivierung fällig"))) falsch.push(`${z.name}: doppelt ${k.t.join(", ")}`); if (k.breit) falsch.push(z.name + ": seitliches Wischen");
      for (const x of await p.evaluate(() => [...document.querySelectorAll("#ansicht button,#ansicht a")].filter((e) => e.checkVisibility()).map((e) => [e.textContent.trim().slice(0, 30), e.getBoundingClientRect()]).filter(([, r]) => r.height < 43.5 || r.width < 43.5).map(([t, r]) => `${t} ${Math.round(r.width)} x ${Math.round(r.height)}`))) falsch.push(`${z.name}: zu klein ${x}`); }
    pruefe("S17", `${l.length} Akten bei ${w} px: derselbe Hinweis wie in der Liste, nichts doppelt, jeder Knopf mindestens 44 px`, falsch, soll(arten.size > 6 && arten.has("Reaktivierung fällig") && arten.has("Zahlung offen"), "zu wenige Arten", [...arten]));
    const pc = await p.evaluate(() => { const alt = istHandy; istHandy = () => false; const aus = S.schueler.map((x) => akteStatus(x)).filter((h) => /Reaktivierung|Notiz|Aufgabe|Antrag|vorbereiten/.test(h)).length; istHandy = alt; return aus; }); pruefe("S17", `am PC steht oben in der Akte weiter kein Hinweis (${w})`, gleich(pc, 0, "Akten")); await ende(p, "S17");
  }
});

/* ================= X: Sperre ================= */
const gesperrt = (p) => p.evaluate(() => ({ zu: !document.getElementById("wer").hidden && !S.sitzung, knoepfe: document.querySelectorAll(".toast-undo").length, oben: [...document.querySelectorAll("body>.toast,.toast-undo")].filter((t) => t.checkVisibility() && Number(getComputedStyle(t).zIndex) >= 60).length }));
const ZU = { zu: true, knoepfe: 0, oben: 0 };
fall("X1", async () => { // Über der PIN-Sperre steht nie „Rückgängig“, in jeder Breite. Das Erledigte bleibt erledigt
  for (const [w, h] of [[412, 915], [360, 640], [740, 360], [820, 1180], [1280, 800]]) {
    const p = await seite({ w, h, rolle: "buero" }), id = "X1", dazu = `(${w} x ${h})`, abhaken = async () => { await p.evaluate(() => { undoMs = () => 3600000; erledigeAufgabe("va-1", zeichne); }); await ruhe(p, 300); return p.locator("[data-undo]").count(); }, fertig = async () => !!(await aufgabeDb(p, "va-1")).erledigt_am, auf = async () => { await anmelden(p, "Paula Muster", "7352"); await ruhe(p, 400); await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); return aendereAufgabe("va-1", { erledigt_am: null }).then(zeichne); }); await ruhe(p, 400); };
    let da = await abhaken(); await tipp(p, "#kopfWer"); pruefe(id, `Sperren: „Rückgängig“ ist weg, die Aufgabe bleibt erledigt ${dazu}`, gleich([da, await gesperrt(p), await fertig()], [1, ZU, true], "Sperre")); await bild(p, `sperre_${w}`); await auf();
    da = await abhaken(); await p.evaluate(() => { letzteAktion = 0; }); await p.clock.fastForward(31000); await ruhe(p, 400); pruefe(id, `Leerlauf: ebenso ${dazu}`, gleich([da, await gesperrt(p), await fertig()], [1, ZU, true], "Leerlauf")); await auf();
    // Das Speichern kommt erst nach dem Sperren zurück
    await p.evaluate(() => { window.__FAKE.verzoegerung = 700; erledigeAufgabe("va-1", zeichne); }); await ruhe(p, 100); await p.evaluate(() => document.getElementById("kopfWer").click()); await ruhe(p, 1500); pruefe(id, `gesperrt, während noch gespeichert wird: auch danach kein „Rückgängig“ ${dazu}`, gleich([await gesperrt(p), await fertig()], [ZU, true], "Sperre")); await p.evaluate(() => { window.__FAKE.verzoegerung = 0; }); await auf();
    // In einem offenen Fenster, und die Karte „Zahlungsaufforderung senden“ (sie nennt den Schüler und hat einen Knopf)
    da = await abhaken(); await p.evaluate(() => { aufgabeDialog(); document.querySelector("dialog[open] textarea[name=text]").value = "halb"; document.querySelector("dialog[open] textarea[name=text]").dispatchEvent(new Event("input", { bubbles: true })); }); await ruhe(p); await p.evaluate(() => document.getElementById("kopfWer").click()); await ruhe(p, 400); pruefe(id, `Sperren mit offenem Fenster: ebenso ${dazu}`, gleich([da, await gesperrt(p), await fertig()], [1, ZU, true], "Sperre")); await anmelden(p, "Paula Muster", "7352"); await ruhe(p, 400); pruefe(id, `das Fenster kommt nach der PIN mit dem Text zurück, ohne „Rückgängig“ ${dazu}`, gleich([await p.inputValue("dialog[open] textarea[name=text]"), await p.locator("[data-undo]").count()], ["halb", 0], "Fenster")); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); await ruhe(p, 400);
    da = await p.evaluate(() => { zmKarteDaten = () => ({ x: S.schueler[0], cent: 1000, wofuer: "Prüfung", echt: false }); zmNachPruefung({ schueler_id: S.schueler[0].id }); return document.querySelectorAll("#zmKarte").length; }); await p.evaluate(() => document.getElementById("kopfWer").click()); await ruhe(p, 400); const g = await gesperrt(p), spaet = await p.evaluate(() => { const r = zmNachPruefung({ schueler_id: S.schueler[0].id }); return [r, document.querySelectorAll("#zmKarte").length]; }); pruefe(id, `die Karte „Zahlungsaufforderung senden“ steht auch nicht über der Sperre ${dazu}`, gleich([da, g, spaet], [1, ZU, [false, 0]], "Karte"));
    await anmelden(p, "Paula Muster", "7352"); await ruhe(p, 400); await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); toastUndo("Probe", () => {}); document.getElementById("werWechseln").click(); }); await ruhe(p, 400); pruefe(id, `„Wechseln“: auch dort kein „Rückgängig“ über den Namen ${dazu}`, gleich(await p.locator(".toast-undo").count(), 0, "Hinweise")); await ende(p, id);
  }
});
fall("X2", async () => { // Wartende Mails beim Sperren: genau einmal, mit der Person von vorher. Netz gesperrt, die Aufrufe werden nur gezählt
  for (const [w, h] of [[412, 915], [1280, 800]]) for (const weg of ["Sperren", "Leerlauf"]) {
    const p = await seite({ w, h, rolle: "buero", daten: (t) => { t.public_bookings = [{ id: "bu", merged_lesson_id: "absage-1", status: "bestaetigt", fahrlehrer_id: "fl-1" }]; t.kalender_termine.push(TERMIN("absage-1", "fl-1", "15:00", "15:45", { datum: "2026-12-09" })); t.schueler.find((x) => x.id === "s3").antrag_am = "2025-12-20"; } }), id = "X2", dazu = `${weg}, ${w} px`, absagen = [];
    await p.route("**/functions/v1/public-booking*", (r) => { absagen.push(JSON.parse(r.request().postData() || "{}")); return r.fulfill({ status: 200, contentType: "application/json", body: "{}" }); });
    await p.evaluate(() => { const F = window.__FAKE; window.ZM_WARTE_MS = 3600000; undoMs = () => 3600000; F.session.access_token = "probe"; S.erinnerungsMails = S.erinnerungsMails || []; F.erinnerungs_mails = []; window.__mails = [];
      // wie der Server: Die Anfrage braucht eine Weile, dann zählt, ob die PIN-Sitzung noch gilt und wem sie gehört
      for (const n of ["zahlungs-mail", "erinnerungs-mail"]) F.functions[n] = async (b) => { await new Promise((r) => setTimeout(r, window.__dauer || 700)); const s = F.sitzungen[b.buero_sitzung], wer = s ? F.tabellen.buero_personen.find((x) => x.id === s.person).name : "niemand"; window.__mails.push([n, b.schueler_id, wer]); return s ? { ok: true, modus: "test", mail_id: "m" + window.__mails.length } : { fehler: "keine_sitzung" }; }; });
    const sperre = async () => { if (weg === "Sperren") await p.evaluate(() => document.getElementById("kopfWer").click()); else { await p.evaluate(() => { letzteAktion = 0; }); await p.clock.fastForward(31000); } await ruhe(p, 250); }, offen = () => p.evaluate(() => Object.keys(window.__FAKE.sitzungen).length), mails = () => p.evaluate(() => window.__mails.splice(0));
    const auf = async (name = "Paula Muster", pin = "7352") => { await anmelden(p, name, pin); await ruhe(p, 500); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); await ruhe(p, 400); };
    // 1. Zahlungsaufforderung
    await p.evaluate(() => zmVersand("s3", "pruefung", 12000, "Prüfung", "test")); await ruhe(p); const da = await p.locator("[data-undo]").count(); await sperre(); const g = await gesperrt(p), waehrend = await offen(); await ruhe(p, 1500); const danach = await offen(); await p.clock.fastForward(40000); await ruhe(p, 900);
    pruefe(id, `Zahlungsaufforderung wartet, dann ${dazu}: Platz sofort zu, Mail geht genau einmal als Paula raus, erst danach endet die Sitzung in der Datenbank`, gleich([da, g, await mails(), waehrend, danach], [1, ZU, [["zahlungs-mail", "s3", "Paula Muster"]], 1, 0], "Mail")); await auf("Mia Muster", "5917");
    // 2. Erinnerung an eine Frist, aus dem Fenster des Schülers. Dazwischen hat die Person gewechselt
    await p.evaluate(() => schuelerDialog("s3")); await ruhe(p, 400); await p.evaluate(() => document.querySelector('dialog[open] [data-emsenden="antrag"]').click()); await ruhe(p, 400); const da2 = await p.locator("[data-undo]").count(); await sperre(); const g2 = await gesperrt(p); await ruhe(p, 1500); await p.clock.fastForward(40000); await ruhe(p, 900);
    pruefe(id, `Erinnerung wartet, dann ${dazu}: genau einmal, als Mia`, gleich([da2, g2, await mails(), await offen()], [1, ZU, [["erinnerungs-mail", "s3", "Mia Muster"]], 0], "Mail")); await auf();
    // 3. Absage eines online gebuchten Termins
    await p.evaluate(() => sageTermineAb([S.termine.find((t) => t.id === "absage-1")], (n) => n + " abgesagt")); await ruhe(p, 400); const vorher = absagen.length, da3 = await p.locator("[data-undo]").count(); await sperre(); const g3 = await gesperrt(p); await ruhe(p, 900); await p.clock.fastForward(40000); await ruhe(p, 900); await auf(); await p.evaluate(() => { ladeDaten(); holeAbsagenNach(); }); await ruhe(p, 1200);
    pruefe(id, `Absage wartet, dann ${dazu}: genau eine Mail, auch nach dem Nachladen, nichts bleibt vorgemerkt`, gleich([vorher, da3, g3, absagen.map((a) => [a.merged_lesson_id, a.type]), await p.evaluate(() => absagenLesen().length)], [0, 1, ZU, [["absage-1", "cancelled"]], 0], "Absage"));
    // 4. Die Mail ist langsam, inzwischen meldet sich über „Wechseln“ schon die nächste Person an
    if (weg === "Sperren") { await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); window.__dauer = 4500; return zmVersand("s3", "pruefung", 12000, "Prüfung", "test"); }); await ruhe(p); await p.evaluate(() => document.getElementById("werWechseln").click()); await ruhe(p, 200); await p.locator("#werListe button", { hasText: "Mia Muster" }).click(); await ruhe(p, 500); await p.keyboard.type("5917", { delay: 20 }); await ruhe(p, 600);
      pruefe(id, `Wechseln, während die Mail noch läuft, ${w} px: gleich nach der PIN arbeitet Mia, das PIN-Fenster wartet nicht`, gleich([await mails(), await p.evaluate(() => [S.sitzung && S.sitzung.name, document.getElementById("wer").hidden]), await offen()], [[], ["Mia Muster", true], 2], "Mail, Person, Sitzungen")); await ruhe(p, 5000);
      pruefe(id, `Mail wartet, dann Wechseln, ${w} px: genau einmal, noch als Paula, danach arbeitet Mia`, gleich([await mails(), await p.evaluate(() => [S.sitzung && S.sitzung.name, document.getElementById("wer").hidden]), await offen()], [[["zahlungs-mail", "s3", "Paula Muster"]], ["Mia Muster", true], 1], "Mail, Person, Sitzungen")); }
    await ende(p, id);
  }
});
fall("X3", async () => { // Eine Sitzung, deren Ende noch auf eine Mail wartet: Es endet immer genau die richtige, auch beim Abmelden
  const mail = async (dauer) => { const p = await seite({ rolle: "buero" }); await p.evaluate((ms) => { const F = window.__FAKE; window.ZM_WARTE_MS = 3600000; F.session.access_token = "probe"; localStorage.setItem("ende", "[]"); // Protokoll übersteht das Neuladen: was ist nach jedem Beenden noch offen. Der Schlüssel wird wie in echt erst kurz nach dem Aufruf gelesen
      const alt = F.rpcs.buero_sitzung_beenden; F.rpcs.buero_sitzung_beenden = async (...a) => { await new Promise((r) => setTimeout(r, 60)); const e = alt(...a); localStorage.setItem("ende", JSON.stringify([...JSON.parse(localStorage.getItem("ende")), Object.keys(F.sitzungen).length])); return e; };
      F.functions["zahlungs-mail"] = async (b) => { await new Promise((r) => setTimeout(r, ms)); const s = F.sitzungen[b.buero_sitzung]; window.__wer = s ? F.tabellen.buero_personen.find((x) => x.id === s.person).name : "niemand"; return { ok: true, modus: "test" }; }; }, dauer);
    await p.evaluate(() => zmVersand("s3", "pruefung", 12000, "Prüfung", "test")); await ruhe(p); return p; }, enden = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("ende")));
  const p = await mail(7000); await p.evaluate(() => document.getElementById("werWechseln").click()); await ruhe(p, 200); await anmelden(p, "Mia Muster", "5917"); await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.getElementById("kopfWer").click(); }); await ruhe(p, 200); await anmelden(p, "Paula Muster", "7352"); const vor = await p.evaluate(() => [window.__wer || "", Object.keys(window.__FAKE.sitzungen).length]); await ruhe(p, 7500);
  pruefe("X3", "Wechseln, Sperren und neu anmelden, während eine Mail läuft: Danach gilt nur noch die neue Sitzung, die Mail ging als Paula raus", gleich([vor, await p.evaluate(() => [window.__wer, S.sitzung.name, Object.keys(window.__FAKE.sitzungen).join() === S.sitzung.token]), await enden(p)], [["", 3], ["Paula Muster", "Paula Muster", true], [2, 1]], "Sitzungen"));
  const kopf = await p.evaluate(async () => { const echt = window.fetch, l = []; window.fetch = async (u, o) => { l.push(new Headers(o.headers || {}).get("x-buero-sitzung")); return new Response("{}"); }; const u = "https://probe.invalid/rest/v1/rpc/"; S.endet = "alter-schluessel"; await bueroFetch(u + "buero_sitzung_beenden"); await bueroFetch(u + "buero_sitzung_pruefen"); S.endet = null; await bueroFetch(u + "buero_sitzung_beenden"); window.fetch = echt; return [l[0], l[1] === S.sitzung.token, l[2]]; });
  pruefe("X3", "Beenden trägt immer den Schlüssel der alten Sitzung, nie den der Person, die gerade arbeitet", gleich(kopf, ["alter-schluessel", true, null], "Schlüssel")); await ende(p, "X3");
  for (const [sperren, ms] of [[true, 6000], [false, 6000], [false, 0]]) { // „ganz abmelden“ lädt die Seite neu, davor muss die Sitzung enden
    const q = await mail(ms || 100); if (!ms) await q.evaluate(() => { undoAblaufen(); }); if (!ms) await ruhe(q, 500); if (sperren) await q.evaluate(() => document.getElementById("kopfWer").click()); else if (ms) await q.evaluate(() => undoAblaufen()); await ruhe(q, 300); const davor = await enden(q);
    const neu = q.waitForNavigation({ timeout: WARTEN }), t = Date.now(); await q.evaluate(() => abmelden()).catch(() => {}); await neu; const dauer = Date.now() - t; await ruhe(q, 300);
    pruefe("X3", `${sperren ? "Sperren, dann ganz" : "Ganz"} abmelden, ${ms ? "während eine Mail läuft" : "ohne laufende Mail"}: Die Sitzung endet genau einmal in der Datenbank, ohne lange Wartezeit`, gleich([davor, await enden(q)], [[], [0]], "beendet"), soll(dauer < (ms ? 3500 : 1500), "dauert zu lange", dauer)); await q.context().close();
  }
});

/* ================= L: Platz, Druck, Großansicht ================= */
const platzSuche = async () => {
  const aus = [], sichtbar = (l) => [...document.querySelectorAll(l)].filter((e) => e.checkVisibility() && e.getBoundingClientRect().height > 4), name = (e) => (e.id || e.className || e.textContent).toString().trim().slice(0, 40);
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) aus.push(`${document.documentElement.scrollWidth - document.documentElement.clientWidth} px zu breit`);
  for (const e of sichtbar(".kopf button,.kopf a,.h-leiste a,.h-leiste button,.h-filter button,a.h-zeile,button.h-zeile,summary.h-zeile,.h-oeffner,.h-haken,.h-holen,.h-rest summary,.h-fuss .knopf,.h-kreise a,body[data-bereich=mehr] .seite button,body[data-bereich=mehr] .seite a,body[data-bereich=mehr] .seite select")) { const r = e.getBoundingClientRect(); if (r.width < 43.5 || r.height < 43.5) aus.push(`zu klein: ${name(e)} ${Math.round(r.width)} x ${Math.round(r.height)}`); }
  const h1 = document.getElementById("titel"); if (h1.scrollWidth > h1.clientWidth + 1) aus.push("Titel abgeschnitten");
  scrollTo(0, 1e7); await new Promise((ok) => setTimeout(ok, 40));
  const oben = document.querySelector(".h-leiste").getBoundingClientRect().top, letzter = sichtbar("#ansicht button,#ansicht a,#ansicht input,#ansicht select,.seite button,.seite a").filter((e) => !e.closest(".kalender,table")).sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
  if (letzter && letzter.getBoundingClientRect().bottom > oben) aus.push(`Leiste verdeckt ${name(letzter)}`);
  scrollTo(0, 0); return aus;
};
for (const [id, w, h, rolle] of [["L1", 360, 740, "buero"], ["L2", 412, 915, "super"], ["L3", 740, 360, "buero"], ["L4", 820, 1180, "leitung"]]) fall(id, async () => {
  const p = await seite({ w, h, rolle }), funde = {}; // BILDER: jede Seite als Bild
  for (const s of SEITEN) { await gehe(p, s); await bild(p, `s_${w}_${s.replace(/\W+/g, "_")}`); for (const f of await p.evaluate(platzSuche)) funde[f] = (funde[f] || []).concat(s); }
  pruefe(id, `${SEITEN.length} Seiten bei ${w} x ${h}: nichts verdeckt, 44 px, nicht zu breit`, Object.entries(funde).map(([f, s]) => `${f} (${s.slice(0, 3).join(", ")}${s.length > 3 ? " und mehr" : ""})`));
  await gehe(p, "heute"); const hin = await p.evaluate(async () => { toast("Gespeichert, ein etwas längerer Hinweis zum Prüfen der Höhe"); toastUndo("Aufgabe erledigt", () => {}); await new Promise((ok) => setTimeout(ok, 400)); const l = document.querySelector(".h-leiste").getBoundingClientRect().top; return [...document.querySelectorAll("body>.toast")].filter((t) => t.checkVisibility() && t.textContent.trim()).map((t) => Math.round(l - t.getBoundingClientRect().bottom)); });
  pruefe(id, `Hinweise stehen über der Leiste (${w} x ${h})`, soll(hin.length === 2 && hin.every((x) => x >= 0), "Abstand", hin)); await ende(p, id);
});
fall("L5", async () => {
  const p = await seite(), sicht = () => p.evaluate(() => [...document.querySelectorAll(".h-leiste")].filter((x) => x.checkVisibility()).length);
  await p.emulateMedia({ media: "print" }); await ruhe(p, 350); await p.evaluate(() => zeichne()); /* wie beim Nachladen im Hintergrund */ const druck = [await sicht(), ...await p.evaluate(() => [".h-zeile", ".h-haken"].map((x) => document.querySelector(x).checkVisibility()))], blatt = await text(p); await p.emulateMedia({ media: "screen" }); await ruhe(p, 350);
  pruefe("L5", "Ausdruck vom Handy: Zeilen ja, Leiste und Knöpfe nein, danach alles wieder da", gleich([druck, await sicht(), (await stand(p)).bereich], [[0, true, false], 1, "heute"], "Druck"), soll(!/\d\dbis/.test(blatt) && /11:00 bis 11:45/.test(blatt), "Uhrzeiten kleben zusammen", blatt));
  await gehe(p, "pruefungen?gross=1"); pruefe("L5", "Großansicht der Prüfungstafel ohne Leiste", gleich([await p.evaluate(() => document.body.classList.contains("kiosk")), await sicht()], [true, 0], "Großansicht")); await ende(p, "L5");
});
fall("L6", async () => { // Zeiterfassung eingeschaltet
  const p = await seite({ rolle: "buero", daten: (t) => { t.arbeitszeit_einstellungen = [{ fahrschule_id: "fs-test-1", aktiv: true }]; } }), karte = p.locator("#ansicht .zeit-karte"), da = await karte.count(); await tipp(p, '[data-bzeit="beginn"]'); await ruhe(p, 400);
  pruefe("L6", "Arbeitszeit: Karte im Eingang stempelt", gleich(da, 1, "Karte"), soll(/Im Dienst seit 09:3/.test(await karte.innerText()) && await p.evaluate(() => window.__FAKE.tabellen.arbeitszeiten.length === 1), "Stempel")); await leiste(p, "mehr"); await tipp(p, '#nav a[href="#arbeitszeit"]');
  pruefe("L6", "Arbeitszeit steht auch in „Mehr“", gleich((await stand(p)).bereich, "arbeitszeit", "Bereich")); await ende(p, "L6");
});

fall("L7", async () => { // PIN-Feld: beim Anmelden und bei „PIN ändern“ (dort heißt die Taste „Abbrechen“)
  for (const [w, h] of [[360, 740], [412, 915]]) {
    const p = await seite({ w, h, rolle: "buero" }), passt = () => p.evaluate(() => { const k = document.querySelector(".wer-karte").getBoundingClientRect(), t = document.getElementById("pinZurueck"), r = document.createRange(), aus = []; r.selectNodeContents(t); const wort = r.getBoundingClientRect(), taste = t.getBoundingClientRect();
      if (document.getElementById("wer").scrollWidth > innerWidth) aus.push("Fläche " + document.getElementById("wer").scrollWidth + " px breit"); if (Math.abs(k.left - (innerWidth - k.right)) > 1) aus.push("Rand links " + k.left + ", rechts " + (innerWidth - k.right));
      if (wort.left < taste.left || wort.right > taste.right) aus.push(`„${t.textContent}“ ragt aus der Taste`); for (const b of document.querySelectorAll("#pinFeld button")) { const x = b.getBoundingClientRect(); if (x.width < 44 || x.height < 44) aus.push("Taste zu klein " + b.textContent); } return aus.concat(t.textContent === "Abbrechen" ? [] : ["Wort " + t.textContent]); });
    await leiste(p, "mehr"); await tipp(p, "#werPinAendern"); const aendern = await passt(); await tipp(p, "#pinZurueck"); await tipp(p, "#kopfWer"); await p.locator("#werListe button", { hasText: "Paula Muster" }).click(); await p.waitForSelector("#pinFeld", { state: "visible" }); await ruhe(p, 200);
    pruefe("L7", `PIN-Karte passt, die Wörter bleiben in ihrer Taste (${w})`, aendern.map((x) => "PIN ändern: " + x), (await passt()).filter((x) => !/^Wort/.test(x)).map((x) => "Anmelden: " + x)); await ende(p, "L7");
  }
});

fall("L8", async () => { // „Rückgängig“ und Fehlermeldung überdecken sich nicht, im Gespräch verdeckt „Rückgängig“ keinen Knopf
  const kasten = (p, wo) => p.evaluate((x) => { const e = [...document.querySelectorAll(x)].filter((y) => y.checkVisibility()).pop(); if (!e) return null; const r = e.getBoundingClientRect(); return { oben: r.top, unten: r.bottom }; }, wo), getrennt = (a, b) => a && b && (a.unten <= b.oben || b.unten <= a.oben);
  for (const [w, h] of [[360, 640], [412, 915], [740, 360], [820, 1180]]) {
    const p = await seite({ w, h, daten: VIELE }), dazu = `${w} x ${h}`, gespraech = (id) => p.evaluate((x) => document.querySelector(`[data-hgespraech="${x}"]`).click(), id); await p.evaluate(() => { undoMs = () => 25000; window.__FAKE.fehler = { schueler: "Failed to fetch" }; });
    await tipp(p, "[data-hagerledigt]"); await tipp(p, "#neuLaden"); await ruhe(p, 900); const u = await kasten(p, "body>.toast-undo"), f = await kasten(p, "#toast.fehler.zeigen"); await bild(p, `hinweise_${w}`);
    await p.evaluate(() => toast("Max Mustermann-Beispiel ist jetzt bei Anton Muster, 3 Termine sind mitgekommen")); await ruhe(p, 400); const lang = await kasten(p, "#toast.zeigen:not(.fehler)"), u2 = await kasten(p, "body>.toast-undo");
    pruefe("L8", `Fehlermeldung und „Rückgängig“ sind beide ganz zu sehen (${dazu})`, soll(getrennt(u, f) && f.oben >= 0 && u.unten <= h, "Lage", [u, f]), soll(getrennt(u2, lang) && lang.oben >= 0, "lange Meldung ohne Fehler", [u2, lang])); await p.evaluate(() => { window.__FAKE.fehler = null; }); await ruhe(p, 700); await tipp(p, "[data-undo]"); await neuLaden(p, null);
    // Eine Aufgabe mit Schüler abhaken, dann bei offenem „Rückgängig“ andere Gespräche öffnen
    const [mitName, ...andere] = await p.evaluate(() => { const l = [...document.querySelectorAll("#ansicht [data-hagerledigt]")].filter((x) => x.checkVisibility()).map((x) => x.dataset.hagerledigt), m = l.find((id) => S.aufgaben.find((a) => a.id === id).schueler_id); return [m, ...l.filter((x) => x !== m).slice(0, 4)]; }); await tipp(p, `[data-hagerledigt="${mitName}"]`); await ruhe(p, 500); const flach = await p.evaluate(() => { const t = document.querySelector("body>.toast-undo"), s = t.querySelector(".toast-text"); return { hoch: Math.round(t.getBoundingClientRect().height), zu: s.scrollWidth > s.clientWidth + 1 || t.getBoundingClientRect().right > innerWidth, name: /: Aufgabe erledigt/.test(s.textContent) }; }), falsch = []; let wort = "";
    for (const id of andere) {
      await gespraech(id); await ruhe(p, 400); const r = await p.evaluate(() => { const d = document.querySelector("dialog.h-gespraech"); d.querySelector(".h-weg").scrollIntoView({ block: "nearest" }); const frei = (wo) => { const e = d.querySelector(wo), r = e.getBoundingClientRect(), z = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!z && (z === e || e.contains(z)) && r.bottom <= innerHeight && r.right <= innerWidth && r.height > 43.5; }; return { verdeckt: [".h-weg", "[data-undo]", "footer .haupt", "header [data-schliessen]"].filter((x) => !frei(x)), inhalt: d.querySelector(".dialog-inhalt").clientHeight >= 60, wort: d.querySelector(".toast-text").textContent }; });
      if (r.verdeckt.length || !r.inhalt) falsch.push(id + kurz(r)); wort = r.wort; await zurueck(p);
    }
    if (w < 740) pruefe("L8", `„Rückgängig“ mit Namen bleibt auf „Heute“ flach, nichts abgeschnitten (${dazu})`, soll(flach.hoch <= 80 && !flach.zu && flach.name, "Hinweis", flach));
    pruefe("L8", `Gespräch mit „Rückgängig“: „Aufgabe löschen“, „Erledigt“ und Zurück sind frei, der Name sagt, welche Aufgabe gemeint ist (${dazu})`, falsch, soll(/^.+: Aufgabe erledigt/.test(wort), "Name fehlt", wort));
    const [n] = await dbZahl(p); await gespraech(andere[0]); await ruhe(p, 700); await p.evaluate(() => toast("Nicht gespeichert: Test", true)); await ruhe(p); const m = await kasten(p, "dialog .dialog-meldung"), v = await kasten(p, "dialog .toast-undo"); await tipp(p, "dialog [data-undo]"); await ruhe(p, 500);
    pruefe("L8", `„Rückgängig“ im Gespräch holt die vorige Aufgabe zurück, die Meldung im Fenster steht daneben (${dazu})`, soll(getrennt(m, v), "Lage", [m, v]), gleich([(await dbZahl(p))[0], (await stand(p)).fenster], [n - 1, 1], "danach"));
    p.konsole = p.konsole.filter((x) => !/Failed to fetch/.test(x)); await ende(p, "L8");
  }
});

fall("L9", async () => { // In jedem Fenster mit Knöpfen unten hat „Rückgängig“ seine eigene Zeile darüber, nach dem Schließen steht es wieder auf der Seite
  const MEHR_FENSTER = { ...FENSTER, "Buchung": "terminDialog(null, kNeuTerminVorgabe())", "Drei Knöpfe": "frageDrei('Termine absagen?', 'Es gibt noch Termine.', 'Ja, alle absagen', 'Nein, nur archivieren')", "Aufgabe bearbeiten": "bearbeiteAufgabe('va-1', zeichne)" };
  await Promise.all([[360, 640], [412, 915], [740, 360], [820, 1180]].map(async ([w, h]) => {
    const p = await seite({ w, h, rolle: "buero" }), falsch = [], gesehen = []; await p.evaluate(() => { undoMs = () => 3600000; });
    for (const [name, ruf] of Object.entries(MEHR_FENSTER)) for (const vorher of [true, false]) { // „Rückgängig“ stand schon da, oder es kommt erst im offenen Fenster dazu
      const undo = () => p.evaluate(() => { toastUndo("Maximilian Mustermann: Aufgabe erledigt ✓", () => {}); }); await gehe(p, "heute"); if (vorher) await undo(); await p.evaluate((x) => { eval(x); }, ruf); await ruhe(p, 350); if (!vorher) await undo(); await ruhe(p, 100);
      const r = await p.evaluate(() => { const d = [...document.querySelectorAll("dialog[open]")].pop(), f = d.querySelector("form>footer"), t = document.querySelector(".toast-undo"); if (!f || !f.checkVisibility()) return null; const k = (e) => e.getBoundingClientRect(), frei = (e) => { const r = k(e), o = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!o && (o === e || e.contains(o)) && r.bottom <= innerHeight + 1; };
        const sofort = frei(t.querySelector("[data-undo]")); f.scrollIntoView({ block: "end" }); // am flachen Handy rollt beim Vertrag das ganze Fenster, die Knöpfe stehen am Ende
        const a = k(t); return { sofort, ueber: t.nextElementSibling === f || a.bottom <= k(f).top + 1, zu: [...f.querySelectorAll("button"), t.querySelector("[data-undo]"), ...(d.querySelector("form").scrollTop ? [] : [d.querySelector("header [data-schliessen]")])].filter((e) => e && e.checkVisibility() && !frei(e)).map((e) => e.textContent.trim()), breit: a.left >= 0 && a.right <= innerWidth && Math.abs(a.left + a.right - k(d).left - k(d).right) < 3, inhalt: Math.round(d.querySelector(".dialog-inhalt").clientHeight) }; });
      if (r) { gesehen.push(name); if (!r.sofort || !r.ueber || r.zu.length || !r.breit || r.inhalt < 44) falsch.push(`${name}${vorher ? "" : ", kommt dazu"}: ${kurz(r)}`); if (vorher) await bild(p, `undo_${w}_${name.replace(/\W+/g, "_")}`); }
      await p.evaluate(() => [...document.querySelectorAll("dialog[open]")].reverse().forEach((d) => { delete d.dataset.geaendert; d.close(); })); await ruhe(p, 300); const da = await p.evaluate(() => { const t = document.querySelector("body>.toast-undo"), r = t && t.getBoundingClientRect(); return !!t && t.checkVisibility() && r.top >= 0 && r.bottom <= document.querySelector(".h-leiste").getBoundingClientRect().top; }); if (!da) falsch.push(name + ": nach dem Schließen nicht mehr zu sehen"); await p.evaluate(() => undoAblaufen());
    }
    pruefe("L9", `${gesehen.length / 2} Fenster mit Knopfleiste: „Rückgängig“ verdeckt keinen Knopf und bleibt nach dem Schließen (${w} x ${h})`, falsch, soll(gesehen.length >= 24, "zu wenige Fenster", gesehen));
    // Fenster quer am PC-Aufbau offen, dann hochkant gedreht: Die Zeile rückt über die Knöpfe
    if (w === 412) { await drehe(p, h, w); await p.evaluate(() => { toastUndo("Probe", () => {}); aufgabeDialog(); }); await ruhe(p); const ueber = () => p.evaluate(() => { const t = document.querySelector("dialog[open] .toast-undo"); return !!t && t.nextElementSibling === document.querySelector("dialog[open] form>footer"); }), quer = await ueber(); await drehe(p, w, h); pruefe("L9", "Fenster offen gedreht: „Rückgängig“ rückt hochkant in die eigene Zeile", gleich([quer, await ueber()], [false, true], "Zeile")); await p.evaluate(() => { undoAblaufen(); document.querySelectorAll("dialog[open]").forEach((d) => d.close()); }); await ruhe(p, 900); }
    // Der gemeldete Weg: Haken, gleich Plus, schreiben, speichern
    await tipp(p, "[data-hagerledigt]"); await tipp(p, "[data-hneu]"); await p.fill("dialog[open] textarea[name=text]", "Gleich danach"); const k = await p.locator("dialog[open] footer .haupt").boundingBox(); await p.touchscreen.tap(k.x + k.width / 2, k.y + k.height / 2); await ruhe(p, 700);
    pruefe("L9", `Haken, Plus, „Aufgabe speichern“: beim ersten Tipp gespeichert, „Rückgängig“ ist noch da (${w} x ${h})`, gleich([(await stand(p)).fenster, await p.evaluate(() => window.__FAKE.tabellen.schueler_aufgaben.some((a) => a.text === "Gleich danach")), await p.locator("body>.toast-undo").count()], [0, true, 1], "Aufgabe")); await ende(p, "L9");
  }));
});

/* ================= K: Kalender ================= */
const KAL = "#khInhalt", FL = ["fl-1", "fl-2", "fl-3", "fl-4"];
const plus = (tage, von = HEUTE) => { const d = new Date(von + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + tage); return d.toISOString().slice(0, 10); };
const KT = (id, fl, von, bis, x = {}) => ({ id, fahrschule_id: "fs-test-1", fahrlehrer_id: fl, schueler_id: null, datum: HEUTE, von, bis, art: "fahrstunde", fahrzeug: null, status: "geplant", geloescht: false, payload: {}, buero_fc_status: "offen", kurs_bezahlt: false, interessent_name: null, interessent_telefon: null, ...x });
// Ein Tag mit allem, was schwierig ist: jede Art, kurz, dreifach gleichzeitig, blockiert mit Termin darin, abgesagt, über Mitternacht, ohne Ende, vor 7 Uhr, lange Namen
const SCHWER = (t) => {
  for (const [id, name, zahlung] of [["z1", "Alexandra-Marie Schwarzenberger"], ["z2", "Paul Probe"], ["z3", "Nora Vorlage"], ["z4", "Lia Beispiel"], ["z5", "Theo von der Heide"], ["z6", "Ida Vorlage"], ["z7", "Jan Muster"], ["z8", "Mia Probe", 1]]) t.schueler.push({ ...t.schueler[1], id, name, zahlung_gesperrt_seit: zahlung ? "2026-11-01T10:00:00Z" : null });
  const st = (s) => ({ status: s, payload: { status: s } });
  t.kalender_termine = [KT("a1", "fl-1", "07:30", "08:15", { schueler_id: "z4", art: "pruefung" }), KT("a2", "fl-1", "08:30", "09:15", { schueler_id: "z2" }), KT("a3", "fl-1", "09:15", "10:45", { schueler_id: "z1", art: "sonder" }), KT("a4", "fl-1", "11:00", "11:45", { schueler_id: "z8", art: "pruefung" }), KT("a5", "fl-1", "12:00", "12:30", { schueler_id: "z7", art: "beratung" }), KT("a6", "fl-1", "12:30", "13:00", { schueler_id: "z6" }), KT("a7", "fl-1", "13:15", "13:30", { schueler_id: "z5" }), KT("a8", "fl-1", "14:00", "15:30", { art: "ersthilfe", payload: { note: "Kurs im Saal" } }), KT("a9", "fl-1", "16:00", "17:30", { schueler_id: "z6", art: "simulator" }),
    KT("b1", "fl-2", "08:00", "09:30", { schueler_id: "z6" }), KT("b2", "fl-2", "08:45", "10:15", { schueler_id: "z3" }), KT("b3", "fl-2", "10:30", "12:00", { schueler_id: "z7", art: "nacht" }), KT("b4", "fl-2", "12:15", "13:00", { schueler_id: "z4", ...st("nicht erschienen") }), KT("b5", "fl-2", "13:15", "14:45", { schueler_id: "z4", ...st("abgesagt") }), KT("b6", "fl-2", "15:00", "16:30", { schueler_id: "z2", ...st("abgebrochen") }),
    KT("c1", "fl-3", "07:00", "12:00", { art: "block", payload: { note: "Werkstatt mit dem Audi" } }), KT("c2", "fl-3", "09:00", "10:30", { schueler_id: "z8" }), KT("c3", "fl-3", "12:15", "13:45", { art: "theorie", payload: { note: "Theoriegruppe Abendkurs B" } }), KT("c4", "fl-3", "14:00", "14:45", { art: "block" }), KT("c5", "fl-3", "23:00", "00:30", { schueler_id: "z2" }), KT("c6", "fl-3", "16:00", "17:30", { schueler_id: "z5", art: "mpu" }),
    KT("d1", "fl-4", "09:00", "10:30", { schueler_id: "z4" }), KT("d2", "fl-4", "09:00", "10:30", { schueler_id: "z6" }), KT("d3", "fl-4", "09:15", "10:45", { schueler_id: "z7", art: "pruefung" }), KT("d4", "fl-4", "11:30", null, { interessent_name: "Kim Interessent", art: "vortest" }), KT("d5", "fl-4", "05:15", "06:00", { schueler_id: "z2", art: "schalt" })];
};
// Was in jedem Block stehen muss: Lage um 9:30 Uhr, Uhrzeit in Minuten, Wörter (schmale Blöcke dürfen das kurze Wort zeigen)
const SCHWER_SOLL = { a1: ["vorbei", 450, 495, /Prüfung/], a2: ["vorbei", 510, 555], a3: ["laeuft", 555, 645, /Sonder/], a4: ["kommt", 660, 705, /Prüfung/, /unbezahlt|Zahlung (offen|ausstehend)/], a5: ["kommt", 720, 750, /Beratung/], a6: ["kommt", 750, 780], a7: ["kommt", 795, 810], a8: ["kommt", 840, 930, /Erste H/, /Kurs im Saal/], a9: ["kommt", 960, 1050, /Simul/],
  b1: ["vorbei", 480, 570, /Konflikt|Überschneidung/], b2: ["laeuft", 525, 615, /Konflikt|Überschneidung/], b3: ["kommt", 630, 720, /Nacht/], b4: ["aus", 735, 780, /fehlte|nicht erschienen/], b5: ["aus", 795, 885, /abgesagt/], b6: ["aus", 900, 990, /Abbruch|abgebrochen/],
  c1: ["laeuft", 420, 720, /Blockiert/, /Werkstatt mit dem Audi/], c2: ["laeuft", 540, 630, /unbezahlt|Zahlung (offen|ausstehend)/, /Konflikt|Überschneidung/], c3: ["kommt", 735, 825, /Theoriegruppe|Theorie/], c4: ["kommt", 840, 885, /Blockiert/], c5: ["kommt", 1380, 1440], c6: ["kommt", 960, 1050, /MPU/],
  d1: ["laeuft", 540, 630, /Konflikt|Überschneidung/], d2: ["laeuft", 540, 630, /Konflikt|Überschneidung/], d3: ["laeuft", 555, 645, /Prüfung/, /Konflikt|Überschneidung/], d4: ["kommt", 690, 735, /Vortest/, /Kim/], d5: ["vorbei", 315, 360, /Schalt/] };
const SIEBEN = (t) => { const v = t.profiles.find((x) => x.id === "fl-1"); for (const [id, name] of [["fl-5", "Anton König"], ["fl-6", "Elif Muster"], ["fl-7", "Maximilian Muster"]]) { t.profiles.push({ ...v, id, name, email: id + "@example.org" }); t.kalender_termine.push(KT(id + "a", id, "08:45", "10:15", { schueler_id: "s2" }), KT(id + "b", id, "11:00", "11:45", { schueler_id: "s4" })); } };
// Was der Kalender zeigt. Die Minuten kommen aus der Lage zwischen den Stunden-Linien, nicht aus dem Programm
const kalStand = (p) => p.evaluate(() => {
  const st = [...document.querySelectorAll(".kh-stunde")].map((e) => [Number(e.textContent) * 60, e.getBoundingClientRect().top]), a = st[0], z = st[st.length - 1], minute = (y) => a ? a[0] + (y - a[1]) * (z[0] - a[0]) / (z[1] - a[1]) : null, k = document.querySelector(".kh-klebt"), klebt = !!k && getComputedStyle(k).position === "sticky", linie = document.querySelector(".kh-jetzt:not([hidden])"), l = linie && linie.getBoundingClientRect();
  return { stunden: [st.length && a[0] / 60, st.length && z[0] / 60], klebt, oben: a ? minute(klebt ? k.getBoundingClientRect().bottom : 0) : null, linie: l ? { min: minute(l.top + 1), y: l.top, uhr: linie.textContent } : null, unten: document.querySelector(".h-leiste").getBoundingClientRect().top, kopfUnten: klebt ? k.getBoundingClientRect().bottom : 0,
    spalten: [...document.querySelectorAll("#khInhalt .k-flaeche")].map((f) => ({ lehrer: f.dataset.lehrer, datum: f.dataset.datum, ids: [...f.querySelectorAll(".k-termin")].map((b) => b.dataset.termin) })), koepfe: [...document.querySelectorAll("#khKoepfe [data-khl]")].map((b) => [b.dataset.khl, b.innerText.replace(/\s+/g, " ").trim(), b.getAttribute("aria-pressed") === "true"]),
    zeile: (document.querySelector(".kh-filter") || { innerText: "" }).innerText.replace(/\s+/g, " "), satz: (document.querySelector(".kh-satz") || { textContent: "" }).textContent, x: document.getElementById("khRollt") ? document.getElementById("khRollt").scrollLeft : 0,
    bloecke: Object.fromEntries([...document.querySelectorAll("#khInhalt .k-termin")].map((b) => { const r = b.getBoundingClientRect(), s = getComputedStyle(b); return [b.dataset.termin, { von: Math.round(minute(r.top)), bis: Math.round(minute(r.bottom + 2)), lage: ["vorbei", "laeuft", "kommt", "aus"].filter((c) => b.classList.contains(c)).join(), text: b.innerText.replace(/\s+/g, " "), namen: [...b.querySelectorAll(".k-name")].map((x) => x.textContent), laut: b.getAttribute("aria-label"), grund: s.backgroundColor, rand: s.outlineStyle, balken: s.borderLeftWidth }]; })) };
});
// Platz im Gitter: nichts läuft aus dem Block, kein Name wird gekürzt, jeder Block ist mindestens 44 x 44, frei und keiner liegt über einem anderen, Köpfe stehen über ihrer Spalte
const kalPlatz = () => {
  const aus = [], vw = document.documentElement.clientWidth, k = (e) => e.getBoundingClientRect(), bl = [...document.querySelectorAll("#khInhalt .k-termin")];
  if (document.documentElement.scrollWidth > vw) aus.push("Seite rollt seitlich " + document.documentElement.scrollWidth);
  for (const b of bl) {
    const n = b.getAttribute("aria-label").slice(0, 45), r = k(b); if (r.width < 43.5 || r.height < 43.5) aus.push(`Block klein ${Math.round(r.width)} x ${Math.round(r.height)} ${n}`);
    if (b.scrollHeight > b.clientHeight + 1) aus.push(`Text läuft unten aus dem Block ${b.scrollHeight} statt ${b.clientHeight}: ${n}`); if (b.querySelectorAll(".k-name").length > 2) aus.push("Name über mehr als zwei Zeilen " + n);
    for (const x of b.querySelectorAll("b,span")) { if (x.scrollWidth > x.clientWidth + 1) aus.push(`gekürzt „${x.textContent}“ ${x.clientWidth} statt ${x.scrollWidth}`); if (parseFloat(getComputedStyle(x).fontSize) < 13) aus.push("Schrift unter 13 px " + n); }
    for (const c of bl) if (c !== b && c.parentElement === b.parentElement) { const s = k(c), x = Math.min(r.right, s.right) - Math.max(r.left, s.left), y = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top); if (x > 1 && y > 1) aus.push(`Blöcke überdecken sich: ${n} und ${c.getAttribute("aria-label").slice(0, 25)}`); }
  }
  const einer = document.querySelector('#khKoepfe [aria-pressed="true"]'), koepfe = [...document.querySelectorAll("#khKoepfe [data-khl],#khKoepfe .kh-wtag")], sp = [...document.querySelectorAll("#khInhalt .k-spalte")];
  if (!einer) { if (koepfe.length !== sp.length) aus.push(`${koepfe.length} Köpfe, ${sp.length} Spalten`); else koepfe.forEach((e, i) => { const a = k(e), b = k(sp[i]); if (Math.abs(a.left - b.left) > 1 || Math.abs(a.right - b.right) > 1) aus.push(`Kopf ${i + 1} steht nicht über seiner Spalte (${Math.round(a.left)} und ${Math.round(b.left)})`); if (b.width < 71.5) aus.push(`Spalte ${i + 1} nur ${Math.round(b.width)} px`); }); }
  for (const b of document.querySelectorAll(".kopf button,.kopf a,.kh button:not(.k-termin),.kh a,.kh input")) { if (!b.checkVisibility()) continue; const r = k(b); if (r.width < 43.5 || r.height < 43.5) aus.push(`zu klein ${Math.round(r.width)} x ${Math.round(r.height)} ${b.getAttribute("aria-label") || b.textContent}`); if (b.innerText.trim() && b.id !== "kopfZurueck" && parseFloat(getComputedStyle(b).fontSize) < 14) aus.push("Schrift unter 14 px " + b.textContent); if (!b.closest("#khKoepfe,#khRollt") && (r.left < -.5 || r.right > vw + .5)) aus.push("ragt aus dem Bild " + (b.getAttribute("aria-label") || b.textContent)); }
  for (const x of document.querySelectorAll(".kh-name,.kh-filter>span,.m-anz>span,.m-ue>span,.kh-ansichten span")) if (x.checkVisibility() && x.scrollWidth > x.clientWidth + 1) aus.push("abgeschnitten " + x.textContent);
  const h = document.getElementById("titel"); if (h.scrollWidth > h.clientWidth + 1) aus.push("Titel abgeschnitten"); if (h.getClientRects().length && k(h).height > 45) aus.push("Titel über zwei Zeilen");
  return aus;
};
const kal = async (p, hash) => { await p.evaluate(() => { buKalenderZuletzt = ""; }); await gehe(p, hash); }; // „#kalender“ allein zeigt sonst den zuletzt gemerkten Tag
const kalTipp = async (p, wo) => { await p.locator(wo).first().scrollIntoViewIfNeeded(); const k = await mitte(p, wo); await p.touchscreen.tap(k.x, k.y); await ruhe(p, 650); }; // echter Finger, danach länger warten als der Doppeltipp-Schutz
const terminDb = (p) => p.evaluate(() => window.__FAKE.tabellen.kalender_termine.length);
const verlaufZahl = (p) => p.evaluate(() => history.length);
const felder = (p) => p.evaluate(() => { const d = document.querySelector("dialog[open]"), w = (n) => { const e = d && d.querySelector(`[name="${n}"]`); return e ? e.value : null; }; return d ? [d.querySelector("h2").textContent, w("fahrlehrer_id"), w("datum"), w("von"), w("bis")] : ["kein Fenster"]; });
const insBild = (p, id, wo = 0.5) => p.evaluate(([id, wo]) => { const b = document.querySelector(`#khInhalt [data-termin="${id}"]`), r = document.getElementById("khRollt"), k = document.querySelector(".kh-klebt"), oben = getComputedStyle(k).position === "sticky" ? k.offsetHeight + parseFloat(getComputedStyle(k).top) : 0, unten = document.querySelector(".h-leiste").getBoundingClientRect().top, x = b.getBoundingClientRect(), a = r.getBoundingClientRect(); r.scrollLeft += x.left - a.left - Math.max(0, (a.width - x.width) / 2); scrollBy(0, x.top + Math.min(x.height, 60) / 2 - oben - (unten - oben) * wo); }, [id, wo]);
// Dieselbe Auswahl noch einmal ausgeschrieben, unabhängig von kLehrerListe(), kTermineAm() und kTermineWoche()
const kalSoll = ([w, HEUTE]) => {
  const liste = (x) => (x || "").split(",").filter(Boolean), tag = w.tag || HEUTE, fl = S.lehrer.filter((l) => l.aktiv !== false), autos = liste(w.auto).map((id) => (S.fahrzeuge.find((f) => f.id === id) || {}).name), da = (t) => (!w.arten || w.arten.includes(t.art)) && (!autos.length || autos.includes(t.fahrzeug));
  const plus = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }, ids = (l, d) => S.termine.filter((t) => t.fahrlehrer_id === l && t.datum === d && da(t)).map((t) => t.id).sort();
  if (w.ansicht === "woche") { const l = fl.find((x) => x.id === (w.wl || liste(w.lehrer)[0])) || fl[0], mo = plus(tag, -((new Date(tag + "T12:00:00Z").getUTCDay() + 6) % 7)); return [0, 1, 2, 3, 4, 5, 6].map((i) => [l.id, plus(mo, i), ids(l.id, plus(mo, i))]); }
  return fl.filter((l) => !w.lehrer || liste(w.lehrer).includes(l.id)).map((l) => [l.id, tag, ids(l.id, tag)]).filter(([l, , i]) => w.lehrer || i.length || S.lehrer.find((x) => x.id === l).rolle !== "super_admin"); // ohne Termin steht der Super-Admin nur da, wenn er gewählt ist
};
fall("K1", async () => { // je Rolle: Der Kalender zeigt dieselben Termine bei denselben Fahrlehrern wie am PC, in allen vier Ansichten und mit allen Filtern
  const EINZELN = [{}, { tag: "2026-12-01" }, { tag: "2026-12-13" }, { lehrer: "fl-2" }, { lehrer: "fl-1,fl-3" }, { lehrer: "keiner" }, { auto: "fz-1" }, { auto: "fz-1,fz-4", tag: "2026-12-07" }, { auto: "keiner" }, { arten: ["sonder"] }, { arten: ["-keine-"] }, { arten: ["fahrstunde", "pruefung"], tag: "2026-11-30" }, { ansicht: "woche" }, { ansicht: "woche", wl: "fl-3" }, { ansicht: "woche", lehrer: "fl-4,fl-2", tag: "2026-12-08" }, { ansicht: "woche", wl: "fl-2", auto: "fz-2", arten: ["sonder"] },
    { ansicht: "monat" }, { ansicht: "monat", tag: "2026-11-20", lehrer: "fl-2" }, { ansicht: "monat", auto: "fz-3", arten: ["sonder", "pruefung"] }, { ansicht: "jahr" }, { ansicht: "jahr", lehrer: "fl-1", auto: "fz-1" }, { ksuche: "mu" }, { ksuche: "xyz" }];
  await Promise.all([["leitung", 412], ["fahrend", 360], ["buero", 740], ["super", 820]].map(async ([rolle, w], n) => {
    let r = 7 + n; const z = () => (r = (r * 16807) % 2147483647) / 2147483647, eins = (l) => l[Math.floor(z() * l.length)], lagen = EINZELN.slice(); while (lagen.length < 36) lagen.push({ tag: plus(Math.floor(z() * 28) - 16), ...(z() < .4 ? { ansicht: "woche" } : {}), ...(z() < .5 ? { lehrer: [eins(FL), eins(FL)].filter((x, i, l) => l.indexOf(x) === i).join() } : {}), ...(z() < .3 ? { wl: eins(FL) } : {}), ...(z() < .4 ? { auto: eins(["fz-1", "fz-2", "fz-3,fz-4"]) } : {}), ...(z() < .4 ? { arten: [eins(["fahrstunde", "sonder", "pruefung", "block"])] } : {}) });
    const [p, pc] = await Promise.all([seite({ rolle, w, hash: "kalender" }), seite({ rolle, w: 1366, h: 860, hash: "kalender" })]), falsch = [], zahlen = new Set();
    const zeig = (x, l, hash) => x.evaluate(([a, h]) => { if (a) localStorage.setItem("buero-kalender-arten", JSON.stringify(a)); else localStorage.removeItem("buero-kalender-arten"); if (location.hash === "#" + h) zeichne(); else location.hash = "#" + h; }, [l.arten, hash]);
    for (const l of lagen) {
      const { arten, ...rest } = l, hash = "kalender" + (Object.keys(rest).length ? "?" + new URLSearchParams(rest) : ""), wo = hash + (arten ? ", nur " + arten : ""); await Promise.all([p, pc].map(async (x) => { await zeig(x, l, hash); await ruhe(x, 70); }));
      if (["monat", "jahr"].includes(l.ansicht)) { // Zahlen und Farbstufen je Tag
        const lies = (x) => x.evaluate(() => [...document.querySelectorAll("#ansicht .m-tag,#ansicht .j-tag,#ansicht .j-titel")].map((b) => [b.dataset.ksprung || b.textContent, (b.className.match(/h\d/) || [""])[0], b.title || "", ["m-anz", "m-ue"].map((k) => { const e = b.querySelector("." + k); return e ? (e.querySelector(".kh-lang") || e).textContent.replace(/^1 Termine$/, "1 Termin") : ""; }).join(" ")].join("|"))), a = await lies(p), b = await lies(pc); zahlen.add(a.join().length); falsch.push(gleich(a.find((x, i) => x !== b[i]) || a.length, b.find((x, i) => x !== a[i]) || b.length, wo), soll(a.length > 27, wo + ", Tage", a.length)); continue;
      }
      const spalten = (x, was) => x.evaluate((q) => [...document.querySelectorAll(q)].map((f) => [f.dataset.lehrer, f.dataset.datum || kTag(), [...f.querySelectorAll(".k-termin")].map((b) => b.dataset.termin).sort()]), was), hier = await spalten(p, KAL + " .k-flaeche"), da = await spalten(pc, "#ansicht .k-flaeche"), soller = await p.evaluate(kalSoll, [l, HEUTE]); zahlen.add(hier.flatMap((s) => s[2]).length);
      falsch.push(gleich(hier, da.filter(([x, , i]) => l.lehrer || i.length || l.ansicht || x !== "sa-1"), wo + ", PC"), gleich(hier, soller, wo + ", ausgeschrieben"));
      if (l.ksuche) falsch.push(gleich(...await Promise.all([p, pc].map((x) => x.evaluate(() => (document.querySelector(".k-suche-erg") || {}).innerText))), wo + ", Treffer"));
    }
    pruefe("K1", `${rolle}: ${lagen.length} Lagen zeigen dieselben Fahrlehrer, Termine, Monats- und Jahreszahlen und Suchtreffer wie der PC (${w})`, falsch, soll(zahlen.size > 9, "die Filter wirken nicht", [...zahlen]));
    // Knöpfe: alles, was am PC im Kopf und im Menü „⋯“ steht, gibt es auch hier
    await Promise.all([p, pc].map((x) => zeig(x, {}, "kalender"))); await ruhe(p); const pcKopf = await pc.evaluate(() => [...document.querySelectorAll("#kopfAktionen>*")].map((x) => x.textContent)); await pc.click("#kMehr"); const pcMehr = await pc.evaluate(() => [...document.querySelectorAll(".ma-menue button")].map((x) => x.textContent.trim())); await tipp(p, "#kMehr");
    const mehr = await p.evaluate(() => [...document.querySelectorAll(".kh-mehr .ma-menue>*")].map((x) => x.textContent.trim())), sicht = await p.evaluate(() => ({ platz: document.getElementById("kPlatz").checkVisibility(), glocke: document.getElementById("glocke").checkVisibility(), sperren: document.getElementById("kopfWer").checkVisibility(), plus: document.querySelector("[data-hneutext]").textContent, papier: document.querySelectorAll("#pkKarte").length }));
    pruefe("K1", `${rolle}: jeder Knopf vom PC ist auch am Handy da (Kopf, „Mehr“, Plus, Papierkorb)`, gleich(pcKopf, ["Wer hat Platz?", "Urlaub", "+ Termin"], "PC, Kopf"), gleich(pcMehr, ["Mehrere Termine absagen", "Freie Termine anbieten"], "PC, Menü"), gleich(mehr, ["Schüler im Kalender suchen", "Zu einem Tag springen", "Mehrere Termine absagen", "Freie Termine anbieten", "Urlaub", "Schichtplan"], "Mehr"), gleich(sicht, { platz: true, glocke: true, sperren: rolle === "buero", plus: "Termin", papier: 1 }, "sichtbar"));
    await ende(p, "K1"); await ende(pc, "K1");
  }));
});
fall("K2", async () => { // Kopf und Wochenstreifen
  for (const [w, h] of [[360, 740], [412, 915]]) {
    const p = await seite({ w, h, hash: "kalender", rolle: "buero" });
    const kopf = () => p.evaluate(() => { const g = document.getElementById("glocke").getBoundingClientRect(), t = document.getElementById("titel").getBoundingClientRect(), pl = document.getElementById("kPlatz").getBoundingClientRect(), st = document.getElementById("statusText").getBoundingClientRect(); return [document.getElementById("titel").textContent, getComputedStyle(document.getElementById("status"), "::before").content.replace(/["\s]/g, "") || document.getElementById("status").dataset.tag, g.right > innerWidth - 20 && g.top < t.bottom && g.left > t.right, Math.abs((pl.top + pl.bottom) / 2 - (st.top + st.bottom) / 2) < 12]; });
    const streifen = () => p.evaluate(() => [...document.querySelectorAll(".kh-woche button")].map((b) => { const s = getComputedStyle(b.querySelector("b")); return [b.innerText.replace(/\s+/g, " "), b.dataset.khtag, s.backgroundColor === "rgb(32, 35, 42)" || /^rgb\((\d+), (\d+), (\d+)\)$/.test(s.backgroundColor) && s.backgroundColor.match(/\d+/g).every((x) => x < 60), parseFloat(s.borderTopWidth) > 1, /, heute$/.test(b.getAttribute("aria-label")), b.getAttribute("aria-pressed")]; }));
    const tage = (mo, wahl) => ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((n, i) => { const d = plus(i, mo), an = d === wahl, heute = d === HEUTE; return [`${n} ${Number(d.slice(8))}`, d, an, heute && !an, heute, String(an)]; });
    pruefe("K2", `Kopf: Titel ist der Tag, der Wochentag steht beim Stand, Glocke oben rechts, „Wer hat Platz?“ in derselben Zeile (${w})`, gleich(await kopf(), ["2. Dezember", "Mittwoch,", true, true], "Kopf"), gleich(await streifen(), tage("2026-11-30", HEUTE), "Streifen"));
    await kalTipp(p, '[data-khtag="2026-12-04"]'); pruefe("K2", `anderer Tag: schwarz gefüllt, heute bleibt am Rand erkennbar (${w})`, gleich(await kopf(), ["4. Dezember", "Freitag,", true, true], "Kopf"), gleich(await streifen(), tage("2026-11-30", "2026-12-04"), "Streifen"), gleich((await kalStand(p)).spalten.map((s) => s.datum), FL.map(() => "2026-12-04"), "Spalten"));
    await kalTipp(p, '[aria-label="Vorige Woche"]'); const vor = await stand(p); await kalTipp(p, '[aria-label="Nächste Woche"]'); await kalTipp(p, '[aria-label="Nächste Woche"]'); const nach = await stand(p); await kalTipp(p, "[data-khheute]"); const heute = await stand(p);
    pruefe("K2", `vorige und nächste Woche und „Heute“ mit je einem Tipp (${w})`, gleich([vor.titel, nach.titel, heute.titel, heute.hash, await p.locator("[data-khheute]").count()], ["27. November", "11. Dezember", "2. Dezember", "#kalender", 0], "Tag"));
    await kalTipp(p, "#kMehr"); const wert = await p.inputValue("#kDatum"), aktiv = await p.evaluate(() => document.activeElement.id); await p.fill("#kDatum", "2027-02-03"); await ruhe(p, 700); const s = await stand(p); pruefe("K2", `Sprung zu einem Datum: „Mehr“, Datumsfeld. Anderes Jahr steht im Titel (${w})`, gleich([wert, aktiv === "kDatum", s.titel, s.fenster, (await kopf())[1]], [HEUTE, false, "3. Februar 2027", 0, "Mittwoch,"], "Tag"));
    const titel = {}; for (const a of ["woche", "monat", "jahr"]) { await kal(p, "kalender?ansicht=" + a); titel[a] = (await kopf()).slice(0, 2); } await kal(p, "kalender?ansicht=woche&tag=2025-12-31"); titel.jahreswechsel = (await kopf()).slice(0, 2);
    pruefe("K2", `Woche, Monat und Jahr: derselbe Kopf (${w})`, gleich(titel, { woche: ["30.11.–06.12.", "Woche49,"], monat: ["Dezember 2026", titel.monat[1]], jahr: ["2026", titel.jahr[1]], jahreswechsel: ["29.12.2025–04.01.", "Woche1,"] }, "Titel"));
    await p.setViewportSize({ width: w === 360 ? 360 : 375, height: h }); const lang = {}; for (const x of ["woche&tag=2027-01-21", "woche&tag=2025-12-17", "woche&tag=2025-12-31", "woche&tag=2027-01-01", "tag&tag=2027-09-30"]) { await kal(p, "kalender?ansicht=" + x); lang[x] = (await kopf())[0]; const f = await p.evaluate(() => { const t = document.getElementById("titel"), r = document.createRange(); r.selectNodeContents(t); const e = r.getBoundingClientRect(), k = document.getElementById("kFilterKnopf").getBoundingClientRect(); return [Math.round(e.right), Math.round(k.left), parseFloat(getComputedStyle(t).fontSize)]; }); if (f[0] > f[1] || f[2] < 16) pruefe("K2", `Titel „${lang[x]}“ endet vor dem Filter-Knopf`, soll(false, "Ende, Knopf, Schrift", f)); }
    pruefe("K2", `anderes Jahr, Büro mit Schloss im Kopf: Der Titel nennt das Jahr einmal und läuft nicht in den Filter-Knopf (${w === 360 ? 360 : 375})`, gleich(Object.values(lang), ["18.01.–24.01.2027", "15.12.–21.12.2025", "29.12.2025–04.01.", "28.12.–03.01.2027", "30. September 2027"], "Titel")); await p.setViewportSize({ width: w, height: h });
    await kal(p, "kalender"); await kalTipp(p, "#kPlatz"); const pl = (await stand(p)).bereich; await zurueck(p); pruefe("K2", `„Wer hat Platz?“ öffnet die Seite, Zurück führt zum Kalender (${w})`, gleich([pl, (await stand(p)).bereich], ["auslastung", "kalender"], "Seite")); await ende(p, "K2");
  }
});
fall("K3", async () => { // Fahrlehrer-Kreise
  const p = await seite({ hash: "heute", daten: SIEBEN }); await leiste(p, "kalender"); const s = await kalStand(p), n = await verlaufZahl(p);
  pruefe("K3", "Kreise mit Kürzel und Vorname, gleiche Vornamen sind zu unterscheiden, auch der externe Fahrlehrer", gleich(s.koepfe.map((k) => k[1]).sort(), ["AK Anton K.", "AM Anton M.", "BM Berta", "CM Cem", "DM Dario", "EM Elif", "MM Maximilian"], "Kreise"), gleich(s.koepfe.filter((k) => k[2]).length, 0, "gewählt"));
  await kalTipp(p, '[data-khl="fl-2"]'); const e = await kalStand(p), eh = (await stand(p)).hash; await kalTipp(p, '[data-khl="fl-3"]'); const c = await kalStand(p); await kalTipp(p, '[data-khl="fl-3"]'); const alle = await kalStand(p);
  pruefe("K3", "Tipp auf einen Kreis: nur dieser Fahrlehrer, ein anderer Kreis wechselt, noch einmal zeigt wieder alle, ohne Schritt im Verlauf", gleich([eh, e.spalten.map((x) => x.lehrer), e.koepfe.filter((k) => k[2]).map((k) => k[0]), e.koepfe.length, c.spalten.map((x) => x.lehrer), alle.spalten.length, (await stand(p)).hash, await verlaufZahl(p) - n], ["#kalender?lehrer=fl-2", ["fl-2"], ["fl-2"], 7, ["fl-3"], 7, "#kalender", 0], "Auswahl"), soll(e.zeile.startsWith("Berta Muster, 4 Termine Alle zeigen"), "Zeile", e.zeile));
  for (const id of ["fl-2", "fl-3"]) { await kal(p, "kalender"); await ruhe(p, 500); const wo = await mitte(p, `[data-khl="${id}"]`), folge = []; for (let i = 0; i < 2; i++) { await p.touchscreen.tap(wo.x, wo.y); await ruhe(p, 750); folge.push((await stand(p)).hash); } pruefe("K3", `zweimal in Ruhe auf dieselbe Stelle (${id}): nur er, dann wieder alle. Die Kreise rutschen nicht weg`, gleich(folge, ["#kalender?lehrer=" + id, "#kalender"], "Adresse")); }
  await kal(p, "kalender?lehrer=fl-1"); const b = (await kalStand(p)).bloecke, t = Object.values(b).map((x) => x.text); pruefe("K3", "Bei einem Fahrlehrer steht im Block die ganze Uhrzeit, das Auto und die Art", soll(t.length === 4 && t.every((x) => /\d\d:\d\d bis \d\d:\d\d/.test(x) && /Golf Schalter 1/.test(x) && /Fahrstunde|Sonderfahrt/.test(x)), "Blöcke", t));
  await kalTipp(p, "[data-khalle]"); const wieder = (await kalStand(p)).spalten.length; await leiste(p, "heute"); await tipp(p, '.h-kreise a[href*="fl-2"]'); await ruhe(p, 500); pruefe("K3", "„Alle zeigen“ hebt die Auswahl auf. Der Kreis auf „Heute“ führt zu genau diesem Fahrlehrer", gleich([wieder, (await kalStand(p)).spalten.map((x) => x.lehrer), (await stand(p)).hash], [7, ["fl-2"], "#kalender?lehrer=fl-2"], "Auswahl")); await ende(p, "K3");
  const q = await seite({ hash: "kalender", daten: (t) => { t.profiles.find((x) => x.id === "fl-1").name = "Fahrlehrer Anton Muster"; t.profiles.find((x) => x.id === "fl-2").name = "Berta"; t.profiles.push({ ...t.profiles.find((x) => x.id === "fl-3"), id: "fl-9", name: "Gesperrt Muster", aktiv: false }); } });
  pruefe("K3", "„Fahrlehrer Anton“ heißt im Kreis „Anton“, ein gesperrter Fahrlehrer steht nicht da", gleich((await kalStand(q)).koepfe.map((k) => k[1]), ["B Berta", "CM Cem", "DM Dario", "AM Anton"], "Kreise")); await ende(q, "K3");
  for (const [hash, da] of [["kalender", false], ["kalender?lehrer=sa-1", true]]) { const s = await seite({ rolle: "super", hash }), l = (await kalStand(s)).spalten.map((x) => x.lehrer); pruefe("K3", `Super-Admin ohne Termin: Spalte ${da ? "steht da, wenn er gewählt ist" : "fehlt"}`, gleich(l, da ? ["sa-1"] : FL, "Spalten")); await ende(s, "K3"); }
});
fall("K4", async () => { // sieben Fahrlehrer: nur das Gitter rollt seitlich
  for (const [w, h, passt] of [[360, 740], [412, 915], [500, 900], [740, 360, true]]) { // bei 740 px passen alle sieben nebeneinander
    const p = await seite({ w, h, hash: "kalender", daten: SIEBEN }), falsch = [], cdp = await p.context().newCDPSession(p), mass = () => p.evaluate(() => { const r = document.getElementById("khRollt"), a = document.getElementById("khKoepfe"), b = r.getBoundingClientRect(), sp = [...document.querySelectorAll("#khInhalt .k-spalte")].map((e) => e.getBoundingClientRect()); return { x: r.scrollLeft, kopf: a.scrollLeft, ende: r.scrollWidth - r.clientWidth, stunde: document.querySelector(".kh-stunde span").getBoundingClientRect().left, fenster: scrollX, halb: sp.filter((s) => s.left < b.right - 20 && s.right > b.right + 20).length, da: sp.filter((s) => s.left >= b.left - 1 && s.right <= b.right + 1).length }; });
    const a = await mass(); falsch.push(...await p.evaluate(kalPlatz), passt ? soll(a.ende === 0 && a.da === 7, "nicht alle sieben zu sehen", a) : soll(a.ende > 40 && a.halb === 1 && a.da >= 2, "rechts ist kein weiterer Fahrlehrer angeschnitten zu sehen", a));
    const r = await p.evaluate(() => { const x = document.getElementById("khRollt").getBoundingClientRect(), k = document.getElementById("khKoepfe").getBoundingClientRect(); return { y: Math.min(innerHeight - 90, x.top + 150), ky: k.top + 20, x: x.right - 40 }; }), wisch = async (y, weg) => { const x = weg < 0 ? r.x : 120, f = (type, x) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] }); await f("touchStart", x); for (let i = 1; i <= 10; i++) await f("touchMove", x + weg * i / 10); await f("touchEnd"); };
    const vorher = await terminDb(p); await wisch(r.y, -150); await ruhe(p, 300); const b = await mass(); falsch.push(...(await p.evaluate(kalPlatz)).map((x) => "nach dem Wischen: " + x), soll((passt || b.x > 60) && Math.abs(b.x - b.kopf) < 1.5 && b.fenster === 0 && b.stunde === a.stunde, "Wischen im Gitter", b));
    if (!passt) { await wisch(r.ky, 60); await ruhe(p, 300); const c = await mass(); falsch.push(soll(c.x < b.x - 20 && Math.abs(c.x - c.kopf) < 1.5, "Wischen auf den Köpfen", [b.x, c])); }
    await p.evaluate(() => { document.getElementById("khRollt").scrollLeft = 1e5; }); await ruhe(p); const e = await mass(); falsch.push(...(await p.evaluate(kalPlatz)).map((x) => "am Ende: " + x), soll(Math.abs(e.x - e.ende) < 1.5 && Math.abs(e.kopf - e.x) < 1.5, "ganz nach rechts", e)); await bild(p, "kal_sieben_" + w);
    await nachgeladen(p); await p.evaluate(() => zeichne()); await ruhe(p); const n = await mass(); falsch.push(gleich([n.x, n.kopf], [e.x, e.kopf], "Stelle nach dem Nachladen")); await kalTipp(p, '[aria-label="Nächste Woche"]'); falsch.push(gleich((await mass()).x, e.x, "Stelle nach dem Blättern"));
    falsch.push(gleich([(await stand(p)).fenster, await terminDb(p)], [0, vorher], "Wischen öffnet kein Fenster")); pruefe("K4", `sieben Fahrlehrer: Spalten nie unter 72 px, der nächste schaut hervor, Köpfe und Stunden stehen richtig, die Seite rollt nicht (${w} x ${h})`, falsch); await ende(p, "K4");
  }
});
fall("K5", async () => { // Streifen und Köpfe bleiben beim Rollen stehen, am flachen Handy nur die Köpfe
  for (const [w, h] of [[360, 740], [412, 915], [820, 1180], [740, 360]]) for (const hash of ["kalender", "kalender?ansicht=woche", ...(h < 500 ? ["kalender?auto=fz-1"] : [])]) {
    const p = await seite({ w, h, hash, daten: SCHWER }); await p.evaluate(() => scrollTo(0, 700)); await ruhe(p); const s = await p.evaluate(() => { const an = (q) => { const e = document.querySelector(q); return e ? frei(e) : null; }, frei = (e) => { const r = e.getBoundingClientRect(), o = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= -1 && !!o && e.contains(o); }; return { y: scrollY, tage: an(".kh-woche button:nth-child(4)"), kopf: [...document.querySelectorAll("#khKoepfe .kh-reihe>*")].some(frei), zeile: [...document.querySelectorAll("#khZeile a,#khZeile button")].map(frei), titel: document.getElementById("titel").getBoundingClientRect().bottom > 0, hoch: (document.querySelector(".kh-klebt").offsetHeight + parseFloat(getComputedStyle(document.querySelector(".kh-klebt")).top)) / innerHeight }; }), flach = h < 500, woche = /woche/.test(hash);
    pruefe("K5", `${woche ? "Woche" : /auto/.test(hash) ? "Tag mit Filter" : "Tag"} nach dem Rollen: ${flach ? "nur die Köpfe stehen oben, frei antippbar" : "Ansichten, Pfeile, „…“, Wochentage und Köpfe stehen oben, frei antippbar"} (${w} x ${h})`, gleich([s.y > 200, s.tage, s.kopf, s.titel, s.zeile], [true, woche ? null : !flach, true, false, Array(7).fill(!flach)], "sichtbar"), soll(s.hoch < .3, "klebt zu hoch", s.hoch)); await ende(p, "K5");
  }
});
fall("K6", async () => { // jeder Block eines schwierigen Tages, in jeder Breite und mit breit gerundeter Schrift
  const farben = {};
  for (const [w, h, schrift] of [[360, 740], [360, 740, "full"], [412, 915], [740, 360], [820, 1180]]) {
    const p = await seite({ w, h, schrift, hash: "kalender", daten: SCHWER }), falsch = [], wo = `${w} x ${h}${schrift ? ", Schrift breit gerundet" : ""}`, s = await kalStand(p); await bild(p, `kal_schwer_${w}${schrift || ""}`);
    falsch.push(gleich(s.stunden, [5, 24], "Stunden"), gleich(Object.keys(s.bloecke).sort(), Object.keys(SCHWER_SOLL).sort(), "Termine"));
    for (const [id, [lage, von, bis, ...worte]] of Object.entries(SCHWER_SOLL)) { const b = s.bloecke[id]; if (!b) continue; falsch.push(soll(b.lage === lage, `${id} Lage ${lage}`, b.lage), soll(Math.abs(b.von - von) <= 1 && (Math.abs(b.bis - bis) <= 1 || bis - von < 38), `${id} steht bei ${von} bis ${bis}`, [b.von, b.bis]), ...worte.map((x) => soll(x.test(b.text), `${id} Wort ${x}`, b.text)), soll(b.balken === "0px", id + " farbiger Balken links")); }
    if (!schrift) for (const b of Object.values(s.bloecke)) (farben[b.lage + (/Blockiert/.test(b.text) ? " blockiert" : "")] = farben[b.lage + (/Blockiert/.test(b.text) ? " blockiert" : "")] || new Set()).add(b.grund + " " + b.rand);
    falsch.push(...await p.evaluate(kalPlatz), ...(await p.evaluate(farbSuche)), soll(/Alexandra.*Schwarzenberger/.test(s.bloecke.a3.text), "langer Name", s.bloecke.a3.text), soll(/Heide|Theo/.test(s.bloecke.a7.text), "kurzer Termin", s.bloecke.a7.text));
    pruefe("K6", `schwieriger Tag: Uhrzeit und Lage stimmen, Art, Zahlung, Überschneidung und Ausfall stehen als Wort da, nichts abgeschnitten oder überdeckt, hell und lesbar (${wo})`, falsch); await ende(p, "K6");
  }
  pruefe("K6", "vorbei weiß mit Rand, läuft grün, kommt grau, blockiert gestrichelt", gleich(Object.fromEntries(Object.entries(farben).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, [...v].join(" und ")])), {  aus: "rgb(255, 255, 255) solid", kommt: "rgb(236, 238, 234) none", "kommt blockiert": "rgb(255, 255, 255) dashed", laeuft: "rgb(47, 107, 71) none", "laeuft blockiert": "rgb(255, 255, 255) dashed", vorbei: "rgb(255, 255, 255) solid" }, "Farben"));
  const p = await seite({ w: 360, h: 740, hash: "kalender?lehrer=fl-1", daten: SCHWER }), laut = {}; for (const l of FL) { await kal(p, "kalender?lehrer=" + l); Object.assign(laut, (await kalStand(p)).bloecke); pruefe("K6", `ein Fahrlehrer (${l}): alles passt in den Block`, await p.evaluate(kalPlatz), await p.evaluate(farbSuche)); } const L = (id) => (laut[id] || {}).laut, T = (id) => (laut[id] || {}).text;
  { const q = await seite({ w: 740, h: 360, hash: "kalender", daten: (t) => { const v = t.profiles.find((x) => x.id === "fl-1"); t.profiles.push({ ...v, id: "fl-5", name: "Elif Muster", email: "fl-5@example.org" }); t.kalender_termine = [...FL, "fl-5"].map((f, i) => KT("g" + i, f, "13:00", "14:30", { schueler_id: "s" + (2 + i), fahrzeug: "Golf Automatik " + (1 + i % 2) })); } }), g = await q.evaluate(() => [...document.querySelectorAll("#khInhalt .k-termin")].map((b) => { const z = [...b.querySelectorAll("span")].find((x) => /Golf/.test(x.textContent)); return !z ? "fehlt" : z.scrollWidth > z.clientWidth + 1 ? "gekürzt" : z.textContent.match(/Automatik \d$/)[0]; })); pruefe("K6", "quer mit fünf Fahrlehrern: Die Nummer des Autos ist zu lesen", gleich(g, [1, 2, 1, 2, 1].map((x) => "Automatik " + x), "Autos")); await ende(q, "K6"); }
  pruefe("K6", "Vorlese-Text nennt Uhrzeit, Name, Art, Zustand, Zahlung und Fahrlehrer", gleich([L("a4"), L("b4"), L("c1"), L("d4")], ["11:00 bis 11:45, Mia Probe, Prüfung, Zahlung ausstehend, Anton", "12:15 bis 13:00, Lia Beispiel, Fahrstunde, nicht erschienen, Berta", "07:00 bis 12:00, Blockiert, Werkstatt mit dem Audi, läuft gerade, Cem", "ab 11:30, Kim Interessent, Vortest, Dario"], "Text"));
  pruefe("K6", "ganze Wörter, wenn Platz ist: Uhrzeit bis, „Zahlung ausstehend“, „Sonderfahrt“, „nicht erschienen“", soll(/09:15 bis 10:45.*Sonderfahrt/.test(T("a3")), "a3", T("a3")), soll(/Zahlung (ausstehend|offen)|unbezahlt/.test(T("a4")) && /Prüfung/.test(T("a4")), "a4", T("a4")), soll(/abgesagt/.test(T("b5")) && /abgebrochen/.test(T("b6")), "b5, b6", [T("b5"), T("b6")]), soll(/ab 11:30/.test(T("d4")), "ohne Ende", T("d4"))); await ende(p, "K6");
});
fall("K7", async () => { // Jetzt-Linie mit laufender Uhr
  const p = await seite({ hash: "kalender", uhr: HEUTE + "T09:14:10+01:00" }), l = async () => { const s = await kalStand(p); return s.linie && [Math.round(s.linie.min), s.linie.uhr]; }, lagen = async () => { const b = Object.values((await kalStand(p)).bloecke).map((x) => x.lage); return ["vorbei", "laeuft", "kommt"].map((x) => b.filter((y) => y === x).length); };
  await p.evaluate(() => { window.__block = document.querySelector("#khInhalt .k-termin"); }); const a = [await l(), await lagen()]; await p.clock.fastForward(60000); await ruhe(p, 400); const b = [await l(), await lagen(), await p.evaluate(() => window.__block.isConnected)]; await p.clock.fastForward("01:45:00"); await ruhe(p, 1200); const c = [await l(), await lagen()];
  pruefe("K7", "Linie steht bei der Uhrzeit und wandert jede Minute mit, „läuft“ und „vorbei“ auch, ohne die Seite neu zu zeichnen", gleich([a, b, c], [[[554, "09:14"], [2, 0, 14]], [[555, "09:15"], [2, 3, 11], true], [[660, "11:00"], [5, 3, 8]]], "vorher, nach einer Minute, um 11 Uhr"));
  await kal(p, "kalender?tag=2026-12-03"); const morgen = await l(); await kal(p, "kalender?ansicht=woche"); const w = await p.evaluate(() => [document.querySelectorAll(".kh-strich:not([hidden])").length, (document.querySelector(".kh-strich") || document.body).closest(".k-flaeche").dataset.datum, document.querySelector(".kh-jetzt").textContent]); pruefe("K7", "nur heute: am anderen Tag keine Linie, in der Woche nur in der Spalte von heute", gleich([morgen, w], [null, [1, HEUTE, "11:00"]], "Linie"));
  await leiste(p, "heute"); await leiste(p, "kalender"); await kalTipp(p, '.kh-ansichten a[href="#kalender"]'); await p.clock.fastForward("13:10:00"); await ruhe(p, 1500); const n = await stand(p), s = await kalStand(p); pruefe("K7", "nach Mitternacht kommt von selbst der neue Tag", gleich([n.titel, s.spalten[0].datum, s.linie], ["3. Dezember", "2026-12-03", null], "Tag")); await ende(p, "K7");
  { const q = await seite({ hash: "kalender", uhr: `${HEUTE}T20:59:30+01:00` }), vor = await kalStand(q); await q.clock.fastForward(120000); await ruhe(q, 500); const s = await kalStand(q); pruefe("K7", "läuft die Uhr über 21 Uhr, kommt eine Stunde dazu und die Linie bleibt", gleich([vor.stunden, s.stunden, s.linie && [Math.round(s.linie.min), s.linie.uhr]], [[7, 21], [7, 22], [1261, "21:01"]], "Stunden und Linie")); await kal(q, "kalender?tag=2026-12-03"); pruefe("K7", "an anderen Tagen bleibt es bei 7 bis 21 Uhr", gleich((await kalStand(q)).stunden, [7, 21], "Stunden")); await ende(q, "K7"); }
  await Promise.all([[360, 740], [412, 915], [740, 360]].map(async ([w, h]) => { for (const [uhr, erwartet] of [["19:20", true], ["12:10", true], ["05:30", true], ["22:15", true], ["03:10", false]]) { // Öffnen von heute: Linie steht im Bild, auch vor 7 und nach 21 Uhr. Von 0 bis 5 Uhr gibt es keine
    const q = await seite({ w, h, hash: "heute", uhr: `${HEUTE}T${uhr}:00+01:00` }); await leiste(q, "kalender"); await ruhe(q, 200); const s = await kalStand(q), da = s.linie && s.linie.uhr === uhr && s.linie.y > s.kopfUnten && s.linie.y < s.unten - 40;
    if (uhr !== "19:20") { pruefe("K7", `um ${uhr} geöffnet: ${erwartet ? "die Linie steht im Bild" : "keine Linie, der Tag beginnt oben"} (${w} x ${h})`, gleich([!!da, !!s.linie], [erwartet, erwartet], "Linie"), gleich(s.stunden, { "05:30": [5, 21], "22:15": [7, 23] }[uhr] || [7, 21], "Stunden"), soll(!(uhr === "03:10" || (uhr === "05:30" && h > 500)) || (await stand(q)).y === 0, "nicht oben")); await ende(q, "K7"); continue; }
    await q.evaluate(() => scrollTo(0, 210)); await ruhe(q); await leiste(q, "schueler"); await zurueck(q); await ruhe(q, 200); const y = (await stand(q)).y; await insBild(q, "t324", .5); await ruhe(q); const vor = (await stand(q)).y; await kalTipp(q, '#khInhalt [data-termin="t324"]'); const offen = (await felder(q))[0]; await zurueck(q); await nachgeladen(q); const nach = (await stand(q)).y;
    pruefe("K7", `um ${uhr} geöffnet: die Linie steht im Bild. Zurück, ein Fenster und das Nachladen behalten die Stelle (${w} x ${h})`, soll(da, "Linie", s.linie), gleich([y, offen, Math.abs(nach - vor) < 3], [210, "Termin bearbeiten", true], "Stelle")); await ende(q, "K7");
  } }));
});
fall("K8", async () => { // Tippen: Termin öffnen, freie Stelle, Plus
  await Promise.all([[360, 740], [412, 915], [740, 360]].map(async ([w, h]) => {
    const p = await seite({ w, h, hash: "kalender", daten: (t) => { SIEBEN(t); SCHWER(t); } }), falsch = [], vorher = await terminDb(p);
    for (const id of ["a7", "a5", "a6", "b1", "b2", "c1", "c2", "d1", "d2", "d3", "d5", "c5"]) { await insBild(p, id); await ruhe(p, 80); const k = await p.locator(`#khInhalt [data-termin="${id}"]`).boundingBox(); await p.touchscreen.tap(k.x + k.width / 2, k.y + Math.min(k.height, 60) / 2); await ruhe(p, 200); const auf = await felder(p), s = SCHWER_SOLL[id], zeit = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; if (auf[0] !== "Termin bearbeiten" || auf[3] !== zeit(s[1])) falsch.push(`${id}: ${auf}`); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); await ruhe(p, 560); }
    pruefe("K8", `Tipp auf einen Block öffnet genau diesen Termin, auch kurz, gleichzeitig und mitten in einer Sperrzeit (${w} x ${h})`, falsch);
    const frei = async (fl, datum, min) => { // Finger an der Stelle, an der diese Uhrzeit steht
      const o = await p.evaluate(([fl, datum, min]) => { const f = document.querySelector(`.k-flaeche[data-lehrer="${fl}"][data-datum="${datum}"]`), r = document.getElementById("khRollt"); r.scrollLeft += f.getBoundingClientRect().left - r.getBoundingClientRect().left; const st = [...document.querySelectorAll(".kh-stunde")].map((e) => [Number(e.textContent) * 60, e]), y = () => { const a = st[0][1].getBoundingClientRect().top, z = st[st.length - 1][1].getBoundingClientRect().top; return a + (min - st[0][0]) * (z - a) / (st[st.length - 1][0] - st[0][0]); }; scrollBy(0, y() - innerHeight * .6); const b = f.getBoundingClientRect(); return { x: b.left + 30, y: y() }; }, [fl, datum, min]); await ruhe(p, 400);
      await p.touchscreen.tap(o.x, o.y); await ruhe(p, 300); const auf = await felder(p); await zurueck(p); await ruhe(p, 300); return auf; };
    const a = [await frei("fl-2", HEUTE, 17 * 60 + 30), await frei("fl-6", HEUTE, 10 * 60 + 17)]; await kal(p, "kalender?tag=2026-12-05"); a.push(await frei("fl-4", "2026-12-05", 14 * 60 + 44)); await kal(p, "kalender?ansicht=woche&wl=fl-3"); a.push(await frei("fl-3", "2026-12-06", 11 * 60 + 1));
    pruefe("K8", `Tipp in eine freie Stelle: „Termin anlegen“ mit Fahrlehrer, Tag und Uhrzeit der Stelle, auf 15 Minuten (${w} x ${h})`, gleich(a, [["Termin anlegen", "fl-2", HEUTE, "17:30", "19:00"], ["Termin anlegen", "fl-6", HEUTE, "10:15", "11:45"], ["Termin anlegen", "fl-4", "2026-12-05", "14:45", "16:15"], ["Termin anlegen", "fl-3", "2026-12-06", "11:00", "12:30"]], "Felder"));
    const neu = async (hash) => { await kal(p, hash); await ruhe(p, 500); await kalTipp(p, "[data-hneu]"); const f = await felder(p); await zurueck(p); return f; }; pruefe("K8", `Plus übernimmt Tag und Fahrlehrer, ein Fenster ohne Speichern legt nichts an (${w} x ${h})`, gleich([await neu("kalender?tag=2026-12-04&lehrer=fl-3"), await neu("kalender?ansicht=woche&wl=fl-2&tag=2026-12-08"), await neu("kalender")], [["Termin anlegen", "fl-3", "2026-12-04", "10:00", "11:30"], ["Termin anlegen", "fl-2", "2026-12-08", "10:00", "11:30"], ["Termin anlegen", "fl-5", HEUTE, "10:00", "11:30"]], "Felder"), gleich(await terminDb(p), vorher, "Termine")); await ende(p, "K8");
  }));
  const p = await seite({ hash: "termin=t324" }); await bis(p, () => document.querySelector("dialog[open]"), "Fenster aus dem Link"); await ruhe(p); const auf = await felder(p); await zurueck(p); pruefe("K8", "Link zu einem Termin öffnet ihn im Kalender", gleich([auf[0], auf[3], (await stand(p)).bereich, (await kalStand(p)).spalten.length], ["Termin bearbeiten", "16:00", "kalender", 4], "Fenster")); await ende(p, "K8");
});
fall("K9", async () => { // Blatt „Mehr zum Kalender“: jeder Eintrag führt hin und zurück
  await Promise.all(["leitung", "fahrend", "buero", "super"].map(async (rolle) => {
    const p = await seite({ rolle, w: rolle === "buero" ? 360 : 412, h: rolle === "buero" ? 740 : 915, hash: "heute" }), wege = {}; await leiste(p, "kalender"); await kalTipp(p, '[data-khtag="2026-12-04"]'); await kalTipp(p, "#kMehr"); const blatt = await p.evaluate(farbSuche), hoch = await p.evaluate(() => [...document.querySelectorAll(".kh-mehr button,.kh-mehr label")].filter((e) => e.checkVisibility() && e.getBoundingClientRect().height < 43.5).length); await zurueck(p); const zu = await stand(p);
    for (const [name, wo] of [["Mehrere Termine absagen", ""], ["Freie Termine anbieten", "angebote"], ["Urlaub", "urlaub"], ["Schichtplan", "schichtplan"]]) { await kalTipp(p, "#kMehr"); await p.locator(".kh-mehr button", { hasText: name }).click(); await ruhe(p, 900); const s = await stand(p); wege[name] = wo ? [s.bereich, s.fenster] : [await p.evaluate(() => (document.querySelector("dialog[open] h2") || {}).textContent), s.fenster]; await zurueck(p); await ruhe(p, 500); const z = await stand(p); wege[name].push(z.titel, z.fenster); }
    pruefe("K9", `${rolle}: Zurück schließt zuerst das Blatt. Jeder Eintrag öffnet sein Ziel, danach steht wieder derselbe Tag da`, gleich([zu.titel, zu.fenster], ["4. Dezember", 0], "Blatt zu"), gleich(wege, { "Mehrere Termine absagen": ["Mehrere Termine absagen", 1, "4. Dezember", 0], "Freie Termine anbieten": ["angebote", 0, "4. Dezember", 0], Urlaub: ["urlaub", 0, "4. Dezember", 0], Schichtplan: ["schichtplan", 0, "4. Dezember", 0] }, "Wege"), blatt.filter((f) => !/^Grund/.test(f)), gleich(hoch, 0, "zu niedrige Zeilen"));
    if (rolle === "leitung") { const da = []; for (const a of ["", "?ansicht=woche", "?ansicht=monat", "?ansicht=jahr"]) { await kal(p, "kalender" + a); await ruhe(p, 200); da.push(await p.evaluate(() => { const k = document.getElementById("pkKarte"); return !!k && k.checkVisibility() && /Papierkorb/.test(k.textContent); })); } await kal(p, "kalender"); await p.locator("#pkKarte>summary").click(); await ruhe(p); await p.evaluate(() => zeichne()); await ruhe(p); pruefe("K9", "Papierkorb steht unter jeder Ansicht und bleibt beim Neuzeichnen offen", gleich([da, await p.evaluate(() => document.getElementById("pkKarte").open)], [[true, true, true, true], true], "Papierkorb")); }
    await ende(p, "K9");
  }));
});
fall("K10", async () => { // Suche
  const p = await seite({ w: 360, h: 740, hash: "kalender?tag=2026-12-04", daten: (t) => { t.schueler.push({ ...t.schueler[1], id: "arch", name: "Musterarchiv", inaktiv_seit: "2026-10-01" }); } }), treffer = () => p.evaluate(() => [...document.querySelectorAll("#khTreffer li>b")].map((x) => x.textContent)), feld = () => p.evaluate(() => { const s = document.getElementById("kSuche"); return [s.checkVisibility(), s.value, document.activeElement === s]; });
  await kalTipp(p, "#kMehr"); await kalTipp(p, '[data-khm="suche"]'); await ruhe(p, 300); const auf = await feld(); await p.keyboard.type("hanna", { delay: 40 }); await ruhe(p, 600); const t1 = await treffer(), f1 = await feld(), hash = (await stand(p)).hash; await p.evaluate(() => zeichne()); const cursor = await feld(); await bild(p, "kal_suche");
  pruefe("K10", "Suche über „Mehr“: Feld hat den Cursor, Treffer kommen beim Schreiben, Neuzeichnen stört nicht", gleich([auf, t1, f1, hash, cursor], [[true, "", true], ["Hanna Beispiel"], [true, "hanna", true], "#kalender?tag=2026-12-04&ksuche=hanna", [true, "hanna", true]], "Suche"), await p.evaluate(kalPlatz), await p.evaluate(farbSuche));
  await p.evaluate(() => document.activeElement.blur()); const ziel = await p.evaluate(() => document.querySelectorAll("#khTreffer [data-ksprung]")[1].dataset.ksprung); await kalTipp(p, "#khTreffer [data-ksprung] >> nth=1"); const da = await stand(p), sp = await kalStand(p), offen = await feld(); await zurueck(p); const z = await stand(p);
  pruefe("K10", "Sprung zum Termin schließt die Suche, Zurück führt zur Suche mit denselben Treffern", gleich([sp.spalten[0].datum, offen[0], z.hash, await treffer(), (await feld())[1]], [ziel, false, "#kalender?tag=2026-12-04&ksuche=hanna", ["Hanna Beispiel"], "hanna"], "Sprung"), soll(da.zurueckKnopf, "Knopf „Zurück“ fehlt"));
  await p.fill("#kSuche", "musterarchiv"); await ruhe(p, 600); const arch = await text(p, "#khTreffer"); await p.fill("#kSuche", "mu"); await ruhe(p, 600); const viele = [(await treffer()).length, /weitere Treffer/.test(await text(p, "#khTreffer"))]; await kalTipp(p, "[data-khsuchezu]"); pruefe("K10", "Archiv wird nicht gefunden, höchstens acht Treffer mit Hinweis auf weitere, „Schließen“ räumt alles auf", soll(/Kein Schüler mit „musterarchiv“ gefunden/.test(arch), "Satz", arch), gleich([viele[0], await treffer(), (await stand(p)).hash, (await feld())[0]], [Math.min(8, viele[0]), [], "#kalender?tag=2026-12-04", false], "danach"));
  // Angefangener Text, noch nicht in der Adresse: Ein Tipp auf etwas anderes verliert ihn nicht, und er springt später nicht dazwischen
  await kalTipp(p, "#kMehr"); await kalTipp(p, '[data-khm="suche"]'); await ruhe(p, 300); await p.keyboard.type("be"); { const k = await mitte(p, '.h-leiste [data-hpunkt="heute"]'); await p.touchscreen.tap(k.x, k.y); } await ruhe(p, 800); const weg = await stand(p); await zurueck(p); pruefe("K10", "gleich nach dem Schreiben auf „Heute“: man bleibt dort, Zurück zeigt die Suche mit dem Text", gleich([weg.bereich, (await feld())[1], (await stand(p)).bereich], ["heute", "be", "kalender"], "Seite"));
  await gehe(p, "heute"); await leiste(p, "kalender"); await p.focus("#kSuche"); await p.keyboard.type("n"); await p.evaluate(() => history.back()); await ruhe(p, 900); const z2 = await stand(p); pruefe("K10", "Zurück-Taste gleich nach dem Schreiben: die vorige Seite steht da, ihre Adresse bleibt unberührt", gleich([z2.bereich, z2.hash], ["heute", "#heute"], "Seite")); await ende(p, "K10");
});
fall("K11", async () => { // Filter
  const p = await seite({ hash: "heute" }), knopf = () => p.evaluate(() => { const k = document.getElementById("kFilterKnopf"), z = k.querySelector(".h-zahl"); return [k.checkVisibility(), z.checkVisibility() ? z.textContent : "", k.getAttribute("aria-label")]; }); const vorher = await knopf().catch(() => [false]); await leiste(p, "kalender"); await kalTipp(p, '[data-khtag="2026-12-03"]'); const n = await verlaufZahl(p);
  await kalTipp(p, "#kFilterKnopf"); await waehle(p, "lehrer", "Anton"); await ruhe(p); const sofort = [(await kalStand(p)).spalten.length, (await stand(p)).fenster]; await nachgeladen(p); await waehle(p, "arten", "Theorie"); await waehle(p, "auto", "Golf Automatik 2"); await ruhe(p); await zurueck(p); await ruhe(p, 400); const s = await stand(p), k = await kalStand(p);
  pruefe("K11", "Filter-Blatt: jede Wahl wirkt sofort, Zurück schließt nur das Blatt und behält Wahl und Tag", gleich([vorher[0], sofort, s.bereich, s.fenster, decodeURIComponent(s.hash), await knopf(), k.zeile], [false, [4, 1], "kalender", 0, "#kalender?tag=2026-12-03&lehrer=fl-2,fl-3,fl-4,sa-1&auto=fz-1,fz-2,fz-3", [true, "3", "Filter, 3 aktiv"], "4 von 5 Fahrlehrern, 3 von 4 Autos, 11 von 12 Terminarten Zurücksetzen"], "Filter"), await p.evaluate(kalPlatz));
  await kalTipp(p, "[data-khweg]"); const r = await kalStand(p); pruefe("K11", "„Zurücksetzen“ hebt alles auf, der Tag bleibt, kein Schritt im Verlauf", gleich([(await stand(p)).hash, r.spalten.length, r.zeile, (await knopf())[1], await p.evaluate(() => localStorage.getItem("buero-kalender-arten")), await verlaufZahl(p) <= n + 1], ["#kalender?tag=2026-12-03", 4, "", "", null, true], "danach"));
  await kal(p, "kalender?ansicht=woche"); await ruhe(p, 500); const w1 = (await kalStand(p)).zeile; await kalTipp(p, "[data-khfiltern]"); await p.locator('.fl-blatt [data-fl-id="wl"] label', { hasText: "Cem" }).click(); await ruhe(p); await p.click(".fl-fertig"); await ruhe(p, 700); const w2 = await kalStand(p); pruefe("K11", "Woche: „Wechseln“ öffnet das Blatt, ein anderer Fahrlehrer steht sofort da", gleich([w1, w2.zeile.replace(/ (Wechseln|Zurücksetzen)$/, ""), w2.spalten.map((x) => x.lehrer).join(), (await stand(p)).hash], ["Anton Muster Wechseln", "Cem Muster", "fl-3,fl-3,fl-3,fl-3,fl-3,fl-3,fl-3", "#kalender?ansicht=woche&wl=fl-3"], "Woche"));
  await kal(p, "kalender"); await ruhe(p, 500); await kalTipp(p, "#kFilterKnopf"); const blatt = (await p.evaluate(farbSuche)).filter((f) => !/^Grund/.test(f)); await waehle(p, "lehrer", "Berta"); await p.evaluate(() => { location.hash = "#heute"; }); await ruhe(p, 900); const fremd = await stand(p); pruefe("K11", "Filter-Blatt hell und lesbar. Ein Seitenwechsel schließt es", blatt, gleich([fremd.bereich, fremd.fenster], ["heute", 0], "Seite")); await ende(p, "K11");
});
fall("K12", async () => { // Woche, Monat, Jahr
  await Promise.all([[360, 740], [412, 915], [740, 360], [820, 1180]].map(async ([w, h]) => {
    const p = await seite({ w, h, hash: "kalender?tag=2026-12-04" }), falsch = [], n = await verlaufZahl(p), ansicht = () => p.evaluate(() => document.querySelector(".kh-ansichten [aria-current]").textContent), titel = async () => (await stand(p)).titel;
    for (const [i, name, dazu] of [[2, "Woche", /30\.11\.–06\.12\./], [3, "Monat", /^Dezember 2026$/], [4, "Jahr", /^2026$/]]) { await kalTipp(p, `.kh-ansichten a:nth-child(${i})`); falsch.push(gleich(await ansicht(), name, "Ansicht"), soll(dazu.test(await titel()), name + ", Titel", await titel()), ...[...await p.evaluate(kalPlatz), ...await p.evaluate(farbSuche), ...await p.evaluate(platzSuche)].map((f) => name + ": " + f)); await bild(p, `kal_${name}_${w}`); if (i === 2) falsch.push(gleich((await kalStand(p)).spalten.map((s) => s.datum), [0, 1, 2, 3, 4, 5, 6].map((d) => plus(d, "2026-11-30")), "Tage")); }
    falsch.push(gleich(await verlaufZahl(p) - n, 3, "Schritte im Verlauf")); await zurueck(p); falsch.push(gleich(await ansicht(), "Monat", "Zurück")); pruefe("K12", `Woche, Monat, Jahr mit einem Tipp: lesbar, antippbar, ohne seitliches Rollen der Seite, Zurück führt zur vorigen Ansicht (${w} x ${h})`, falsch);
    await kalTipp(p, '[aria-label="Voriger Monat"]'); const vor = await titel(); await kalTipp(p, '[aria-label="Nächster Monat"]'); await kalTipp(p, '[aria-label="Nächster Monat"]'); const nach = await titel(); await kalTipp(p, '[aria-label="Voriger Monat"]'); await p.locator('[data-ksprung="2026-12-10"]').scrollIntoViewIfNeeded(); await ruhe(p, 200); const laut = await p.getAttribute('[data-ksprung="2026-12-10"]', "aria-label"); await kalTipp(p, '[data-ksprung="2026-12-10"]'); const tag = [await titel(), await ansicht()]; await zurueck(p);
    pruefe("K12", `Monat blättern, Tag öffnen, Zurück führt wieder zum Monat (${w} x ${h})`, gleich([vor, nach, tag, await titel()], ["November 2026", "Januar 2027", ["10. Dezember", "Tag"], "Dezember 2026"], "Weg"), soll(/^Donnerstag, 10\. Dezember, 16 Termine, \d+(,\d)? UE$/.test(laut), "Vorlese-Text", laut)); await kal(p, "kalender?ansicht=jahr"); const da = await p.evaluate(() => { const r = document.querySelectorAll(".j-monat")[11].getBoundingClientRect(), u = document.querySelector(".h-leiste").getBoundingClientRect().top; return r.top >= -1 && r.top + 60 < u; }); pruefe("K12", `Jahr öffnet beim gewählten Monat, nicht im Januar (${w} x ${h})`, soll(da, "Dezember nicht im Bild")); await p.locator('.j-titel').nth(10).scrollIntoViewIfNeeded(); await ruhe(p, 200); await kalTipp(p, ".j-titel >> nth=10"); pruefe("K12", `Jahr: Tipp auf den Monatsnamen öffnet den Monat (${w} x ${h})`, gleich([await titel(), await ansicht()], ["November 2026", "Monat"], "Ansicht")); await ende(p, "K12");
  }));
  const q = await seite({ hash: "kalender" }), wege = []; // Der Tag von heute steht ohne Datum in der Adresse. Der Weg dorthin darf nicht beim zuletzt gemerkten Monat landen
  await kalTipp(q, ".kh-ansichten a:nth-child(3)"); await kalTipp(q, '[aria-label="Voriger Monat"]'); await kalTipp(q, '[aria-label="Nächster Monat"]'); await kalTipp(q, `[data-ksprung="${HEUTE}"]`); wege.push((await stand(q)).titel); await kalTipp(q, ".kh-ansichten a:nth-child(3)"); await kalTipp(q, '[aria-label="Voriger Monat"]'); await kalTipp(q, "[data-khheute]"); await kalTipp(q, ".kh-ansichten a:nth-child(1)"); wege.push((await stand(q)).titel);
  await kalTipp(q, "#kMehr"); await kalTipp(q, '[data-khm="suche"]'); await ruhe(q, 200); await q.keyboard.type("lena"); await q.evaluate(() => document.querySelector(".kh-ansichten a:nth-child(2)").click()); await ruhe(q, 500); wege.push([(await stand(q)).hash, await q.inputValue("#kSuche")].join());
  pruefe("K12", "Heute im Monat antippen und vom Monat zurück auf „Tag“ führen zu heute, ein angefangener Suchtext bleibt beim Wechsel der Ansicht", gleich(wege, ["2. Dezember", "2. Dezember", "#kalender?ksuche=lena&ansicht=woche,lena"], "Ziel")); await ende(q, "K12");
  const p = await seite({ w: 360, h: 740, hash: "heute", daten: SCHWER }); await kal(p, "kalender?ansicht=woche&tag=2026-12-05"); await ruhe(p, 300); const s = await p.evaluate(() => { const r = document.getElementById("khRollt").getBoundingClientRect(), f = document.querySelector('.k-flaeche[data-datum="2026-12-05"]').getBoundingClientRect(); return [f.left >= r.left - 1 && f.right <= r.right + 1, Math.round(f.left - r.left)]; }); pruefe("K12", "Woche öffnet beim gewählten Tag, auch hinten in der Woche", soll(s[0], "Samstag nicht im Bild"), await p.evaluate(kalPlatz));
  await kal(p, "kalender?ansicht=woche&tag=2026-12-03"); await ruhe(p, 300); const vortag = await p.evaluate(() => { const r = document.getElementById("khRollt").getBoundingClientRect(), b = (d) => document.querySelector(`.k-flaeche[data-datum="${d}"]`).getBoundingClientRect(); return [Math.round(b("2026-12-02").right - r.left), b("2026-12-03").right <= r.right + 1]; }); pruefe("K12", "Woche mitten in der Woche: Der Tag davor schaut links ein Stück hervor", soll(vortag[0] >= 15 && vortag[0] <= 40 && vortag[1], "Stück in px", vortag)); await ende(p, "K12");
});
fall("K13", async () => { // Leiste: „Kalender“ noch einmal
  for (const [w, h] of [[360, 740], [412, 915], [740, 360]]) {
    const p = await seite({ w, h, hash: "heute", uhr: `${HEUTE}T18:40:00+01:00` }); await leiste(p, "kalender"); const n = await verlaufZahl(p), falsch = []; // vorher: Ansicht und Tag gewechselt, gerollt, Suche offen
    for (const [wo, los] of [["anderer Tag", async () => { await kalTipp(p, '[aria-label="Nächste Woche"]'); }], ["gerollt", async () => { await p.evaluate(() => scrollTo(0, 0)); await ruhe(p); }], ["Filter und Tag", async () => { await kalTipp(p, '[data-khl="fl-2"]'); await kalTipp(p, '[aria-label="Vorige Woche"]'); }]]) { await los(); await kalTipp(p, '.h-leiste [data-hpunkt="kalender"]'); const s = await kalStand(p), t = await stand(p); falsch.push(gleich([t.titel, t.hash, t.zurueckKnopf], ["2. Dezember", wo === "Filter und Tag" ? "#kalender?lehrer=fl-2" : "#kalender", false], wo), soll(s.linie && s.linie.y > s.kopfUnten && s.linie.y < s.unten - 40, wo + ", Linie im Bild", s.linie)); }
    falsch.push(gleich(await verlaufZahl(p) - n, 0, "Schritte im Verlauf")); await zurueck(p); falsch.push(gleich((await stand(p)).bereich, "heute", "ein Zurück")); pruefe("K13", `„Kalender“ antippen, wenn man schon da ist: heute, Jetzt-Linie im Bild, Filter bleiben, kein Schritt im Verlauf (${w} x ${h})`, falsch);
    await leiste(p, "kalender"); await kalTipp(p, ".kh-ansichten a:nth-child(3)"); await kalTipp(p, '.h-leiste [data-hpunkt="kalender"]'); pruefe("K13", `aus dem Monat ebenso: Tagesansicht von heute (${w} x ${h})`, gleich([(await stand(p)).titel, (await kalStand(p)).spalten.length], ["2. Dezember", 1], "Ansicht")); await ende(p, "K13");
  }
  const p = await seite({ hash: "heute" }); await leiste(p, "kalender"); await kalTipp(p, '[data-khtag="2026-12-04"]'); await kalTipp(p, "[data-khheute]"); await leiste(p, "schueler"); await p.clock.setSystemTime(new Date("2026-12-03T07:40:00+01:00")); await p.evaluate(() => { ladeDaten(); }); await ruhe(p, 900); await leiste(p, "kalender"); pruefe("K13", "am nächsten Morgen öffnet „Kalender“ den neuen Tag, nicht den alten", gleich((await stand(p)).titel, "3. Dezember", "Titel")); await ende(p, "K13");
});
fall("K14", async () => { // Zurück-Taste
  const p = await seite({ hash: "heute" }); await leiste(p, "kalender"); const n = await verlaufZahl(p); for (const wo of ['[aria-label="Nächste Woche"]', '[aria-label="Nächste Woche"]', '[data-khtag="2026-12-17"]', '[data-khl="fl-1"]', '[data-khl="fl-2"]', "[data-khalle]", '[aria-label="Vorige Woche"]', "[data-khheute]"]) await kalTipp(p, wo);
  const schritte = await verlaufZahl(p) - n; await zurueck(p); pruefe("K14", "Blättern, Tage, Kreise und „Heute“ legen keine Schritte an: ein Zurück verlässt den Kalender", gleich([schritte, (await stand(p)).bereich], [0, "heute"], "Verlauf"));
  await leiste(p, "kalender"); await kalTipp(p, '[data-khtag="2026-12-03"]'); await leiste(p, "schueler"); await zurueck(p); const tag = await stand(p); await kalTipp(p, "#khInhalt .k-termin"); const auf = (await stand(p)).fenster; await zurueck(p); const zu = await stand(p); pruefe("K14", "Zurück von einer anderen Seite zeigt denselben Tag, Zurück im Termin-Fenster schließt nur das Fenster", gleich([tag.titel, auf, zu.fenster, zu.titel], ["3. Dezember", 1, 0, "3. Dezember"], "Weg"));
  await kalTipp(p, ".kh-ansichten a:nth-child(3)"); await kalTipp(p, '[data-ksprung="2026-12-09"]'); const knopf = (await stand(p)).zurueckKnopf; await kalTipp(p, "#kopfZurueck"); const mo = (await stand(p)).titel; await zurueck(p); pruefe("K14", "Monat, Tag, „Zurück“ im Kopf: wieder der Monat, dann der Tag davor", gleich([knopf, mo, (await stand(p)).titel], [true, "Dezember 2026", "3. Dezember"], "Weg")); await ende(p, "K14");
});
fall("K15", async () => { // Drehen: Tag, Filter, Uhrzeit oben im Bild, Suchtext und offene Fenster bleiben (dazu V2, V3)
  const oben = (p) => p.evaluate(() => { const st = [...document.querySelectorAll(".kh-stunde")], l = (st.length ? st : [...document.querySelectorAll(".k-achse .k-stunde")]).map((e) => [parseInt(e.textContent, 10) * 60, e.getBoundingClientRect().top]), k = document.querySelector(".kh-klebt"), rand = k && getComputedStyle(k).position === "sticky" ? k.getBoundingClientRect().bottom : 0, a = l[0], z = l[l.length - 1]; return a[0] + (rand - a[1]) * (z[0] - a[0]) / (z[1] - a[1]); }), art = (p) => p.evaluate(() => [!!document.querySelector(".kh"), !!document.querySelector(".k-kopfzeile")]);
  await Promise.all([[[412, 915], [915, 412], true], [[360, 740], [740, 360], false], [[820, 1180], [1180, 820], true]].map(async ([a, b, wechselt]) => {
    const p = await seite({ w: a[0], h: a[1], hash: "kalender?tag=2026-12-04&lehrer=fl-1,fl-3", daten: SIEBEN }), wo = `${a[0]} und ${b[0]}`, falsch = []; if (a[0] === 820) await kal(p, "kalender?tag=2026-12-04&lehrer=fl-1,fl-3&auto=fz-1,fz-3");
    await p.evaluate(() => { const st = document.querySelector('.kh-stunde[data-khmin="720"]').getBoundingClientRect().top, k = document.querySelector(".kh-klebt"); scrollBy(0, st - k.offsetHeight - parseFloat(getComputedStyle(k).top)); }); await ruhe(p); const m = await oben(p), h = (await stand(p)).hash, max = await p.evaluate(() => scrollY >= document.documentElement.scrollHeight - innerHeight - 2); if (max) await p.evaluate(() => scrollBy(0, -120)); await ruhe(p); const soll0 = max ? await oben(p) : m;
    for (let i = 0; i < 2; i++) { await drehe(p, ...b); falsch.push(gleich(await art(p), wechselt ? [false, true] : [true, false], "Ansicht quer"), soll(Math.abs(await oben(p) - soll0) < 8, "Uhrzeit oben quer, vorher " + Math.round(soll0), await oben(p)), gleich((await stand(p)).hash, h, "Adresse quer")); await drehe(p, ...a); falsch.push(gleich(await art(p), [true, false], "Ansicht hochkant"), soll(Math.abs(await oben(p) - soll0) < 8, "Uhrzeit oben, vorher " + Math.round(soll0), await oben(p)), gleich([(await stand(p)).hash, (await kalStand(p)).spalten.map((s) => s.lehrer)], [h, ["fl-1", "fl-3"]], "Adresse und Fahrlehrer")); }
    pruefe("K15", `zweimal quer und zurück: Tag, Filter und Uhrzeit oben bleiben (${wo})`, falsch, await p.evaluate(kalPlatz));
    await kalTipp(p, "[data-hneu]"); await p.fill('dialog[open] [name="von"]', "13:15"); await drehe(p, ...b); const t1 = await felder(p); await drehe(p, ...a); const t2 = await felder(p); pruefe("K15", `offenes Termin-Fenster behält die Eingabe (${wo})`, gleich([t1[3], t2[3], t2[2]], ["13:15", "13:15", "2026-12-04"], "Felder")); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => { delete d.dataset.geaendert; d.close(); })); await ruhe(p, 500);
    await kalTipp(p, "#kMehr"); await kalTipp(p, '[data-khm="suche"]'); await ruhe(p, 200); await p.keyboard.type("must"); await p.keyboard.press("ArrowLeft"); const su = () => p.evaluate(() => { const s = document.getElementById("kSuche"); return [s.value, document.activeElement === s, s.selectionStart]; }); await drehe(p, ...b); const s1 = await su(); await drehe(p, ...a); const s2 = await su(); pruefe("K15", `gleich nach dem Schreiben gedreht: Suchtext und Cursor bleiben (${wo})`, gleich([s1, s2], [["must", true, 3], ["must", true, 3]], "Suche"));
    await kalTipp(p, "[data-khsuchezu]"); await kalTipp(p, "#kFilterKnopf"); await waehle(p, "lehrer", "Berta"); await drehe(p, ...b); await p.click(".fl-fertig"); await ruhe(p, 700); const f = decodeURIComponent((await stand(p)).hash); await drehe(p, ...a); pruefe("K15", `Drehen bei offenem Filter-Blatt: die Wahl gilt (${wo})`, gleich([/lehrer=([^&]+)/.exec(f)[1], (await kalStand(p)).spalten.map((s) => s.lehrer)], ["fl-1,fl-2,fl-3", ["fl-1", "fl-2", "fl-3"]], "Fahrlehrer"));
    await kalTipp(p, "#kMehr"); await drehe(p, ...b); const mb = await p.evaluate(() => { const d = document.querySelector(".kh-mehr"), r = d.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight + 1 && !!d.querySelector("button"); }); await p.locator(".kh-mehr button", { hasText: "Urlaub" }).click(); await ruhe(p, 900); const u = (await stand(p)).bereich; await drehe(p, ...a); pruefe("K15", `Blatt „Mehr“ übersteht das Drehen und geht weiter (${wo})`, gleich([mb, u], [true, "urlaub"], "Blatt")); await ende(p, "K15");
  }));
  const o = await seite({ w: 412, h: 780, hash: "kalender", daten: SIEBEN }), x = () => o.evaluate(() => { const r = document.getElementById("khRollt"); return [Math.round(r.scrollLeft), r.scrollWidth > r.clientWidth + 1]; }); await o.evaluate(() => { document.getElementById("khRollt").scrollLeft = 160; }); await ruhe(o); await drehe(o, 780, 412); const quer = await x(); await drehe(o, 412, 780); const wieder = await x(); await kalTipp(o, '[aria-label="Nächste Woche"]'); pruefe("K15", "seitliche Stelle: Quer passen alle sieben, danach stehen hochkant wieder dieselben Fahrlehrer da", gleich([quer, wieder, await x()], [[0, false], [160, true], [160, true]], "seitlich")); await ende(o, "K15");
  const nie = await seite({ w: 412, h: 780, hash: "kalender" }), breit = () => nie.evaluate(() => { const r = document.getElementById("khRollt").getBoundingClientRect(), l = [...document.querySelectorAll("#khInhalt .k-spalte")].pop().getBoundingClientRect(); return [scrollY, r.right - l.right <= 12 && r.right - l.right >= 0]; }); const hoch0 = await breit(); await drehe(nie, 780, 412); const quer0 = await breit(); await drehe(nie, 412, 780); pruefe("K15", "gedreht, ohne je gerollt zu haben: Die Spalten füllen jedes Mal die ganze Breite", gleich([hoch0, quer0, await breit()], [[0, true], [0, true], [0, true]], "Stelle, füllt die Breite")); await ende(nie, "K15");
  const p = await seite({ w: 412, h: 915, hash: "kalender?ansicht=monat&tag=2026-11-10" }); await drehe(p, 915, 412); const q = await p.evaluate(() => document.querySelector(".k-titel").textContent); await drehe(p, 412, 915); pruefe("K15", "Monat drehen: am PC und am Handy derselbe Monat", soll(/November 2026/.test(q), "quer", q), gleich((await stand(p)).titel, "November 2026", "hochkant")); await ende(p, "K15");
});
fall("K16", async () => { // Zustände: Nie „kein Termin“ behaupten, wenn nicht alles da ist
  const satz = async (p) => (await kalStand(p)).satz, KEIN = /steht kein Termin|keinen Termin/;
  const l = await seite({ hash: "kalender", laden: false, halt: ["kalender_termine"] }); await bis(l, () => document.querySelector(".h-leiste") && !document.getElementById("app").hidden, "Büro sichtbar"); await ruhe(l, 800); const t0 = await text(l), f0 = await l.evaluate(() => [...document.querySelectorAll("#kFilterKnopf,#kPlatz,#kMehr")].filter((x) => x.checkVisibility()).length); await tipp(l, "[data-hneu]"); const h0 = [(await stand(l)).fenster, await hinweis(l)]; await l.evaluate(() => { window.__halt = []; }); await bis(l, () => document.querySelector(".kh-gitter"), "Kalender da"); await ruhe(l, 300);
  pruefe("K16", "beim Laden: „Daten werden geladen“, Plus erklärt sich, danach steht der Tag da", soll(/Daten werden geladen/.test(t0) && !KEIN.test(t0), "Text", t0), gleich([f0, h0, (await stand(l)).titel, Object.keys((await kalStand(l)).bloecke).length], [0, [0, "Einen Moment, die Daten werden noch geladen."], "2. Dezember", 16], "Seite")); await ende(l, "K16");
  const e = await seite({ hash: "kalender", laden: false, vorher: () => { window.__FAKE.fehler = { schueler: "Failed to fetch" }; } }); await bis(e, () => /keine Verbindung/.test(document.getElementById("statusText").textContent), "Fehler gemeldet"); await ruhe(e); const te = await text(e); pruefe("K16", "erstes Laden misslungen: „Keine Verbindung. Bitte neu laden.“", soll(/Keine Verbindung\. Bitte neu laden\./.test(te) && !KEIN.test(te), "Text", te)); await e.context().close();
  const p = await seite({ w: 360, h: 740, hash: "kalender" }), ist = {}, zeig = async (name, hash, arten) => { await p.evaluate((a) => { if (a) localStorage.setItem("buero-kalender-arten", JSON.stringify(a)); else localStorage.removeItem("buero-kalender-arten"); }, arten); await gehe(p, "heute"); await kal(p, hash); ist[name] = await satz(p); for (const f of [...await p.evaluate(kalPlatz), ...await p.evaluate(farbSuche)]) pruefe("K16", `${name}: Platz und Farbe`, f); };
  await zeig("voll", "kalender"); await zeig("leer", "kalender?tag=2026-12-20"); await zeig("Woche leer", "kalender?ansicht=woche&tag=2026-12-20"); await zeig("mit Filter leer", "kalender?tag=2026-12-20&lehrer=fl-1"); await zeig("kein Fahrlehrer", "kalender?lehrer=keiner"); await zeig("alle Arten aus", "kalender", ["-keine-"]); await zeig("kein Auto", "kalender?auto=keiner"); await zeig("zu alt", "kalender?tag=2024-09-30"); await zeig("Monat zu alt", "kalender?ansicht=monat&tag=2024-09-30"); await zeig("an der Grenze", "kalender?ansicht=monat&tag=2025-10-30"); await zeig("Jahr zu alt", "kalender?ansicht=jahr&tag=2024-09-30");
  pruefe("K16", "jeder Zustand hat seinen eigenen, wahren Satz", gleich(ist, { voll: "", leer: "An diesem Tag steht kein Termin im Kalender.", "Woche leer": "In dieser Woche steht kein Termin im Kalender.", "mit Filter leer": "An diesem Tag gibt es mit diesem Filter keinen Termin.", "kein Fahrlehrer": "Kein Fahrlehrer gewählt. Oben auf „Zurücksetzen“ tippen, dann sind alle wieder da.", "alle Arten aus": "Alle Terminarten sind ausgeblendet. Oben im Filter wieder auswählen.", "kein Auto": "Kein Auto gewählt: Es werden keine Termine gezeigt. Oben im Filter wieder auswählen.", "zu alt": "So weit zurück lädt das Büro keine Termine, nur ab dem 28. Oktober 2025. Ältere Stunden stehen in der Akte des Schülers.", "Monat zu alt": "So weit zurück lädt das Büro keine Termine, nur ab dem 28. Oktober 2025. Ältere Stunden stehen in der Akte des Schülers.", "an der Grenze": "Termine sind erst ab dem 28. Oktober 2025 geladen.", "Jahr zu alt": "So weit zurück lädt das Büro keine Termine, nur ab dem 28. Oktober 2025. Ältere Stunden stehen in der Akte des Schülers." }, "Sätze"));
  await kal(p, "kalender?lehrer=keiner"); await ruhe(p, 500); await kalTipp(p, "[data-khweg]"); const wieder = (await kalStand(p)).spalten.length; await neuLaden(p, { fahrschulen: "Failed to fetch" }); const alt = [Object.keys((await kalStand(p)).bloecke).length, await text(p, "#statusText")]; await kal(p, "kalender?tag=2026-12-20"); const s = await satz(p); await neuLaden(p, null); await bis(p, () => /steht kein Termin/.test((document.querySelector(".kh-satz") || {}).textContent), "nach dem Laden");
  pruefe("K16", "Netz weg nach dem Laden: Termine bleiben, der leere Tag nennt den Stand statt „kein Termin“", gleich([wieder, alt[0]], [4, 16], "Termine"), soll(/Nicht aktuell, Stand/.test(alt[1]), "Status", alt[1]), soll(/ohne Verbindung, das ist der Stand von 09:3\d Uhr/.test(s) && !KEIN.test(s), "Satz", s)); p.konsole = p.konsole.filter((x) => !/Failed to fetch/.test(x)); await ende(p, "K16");
  const o = await seite({ hash: "kalender", daten: (t) => { t.profiles = t.profiles.filter((x) => !/^(fl|sa)-/.test(x.id)); t.kalender_termine = []; } }), so = await satz(o); pruefe("K16", "gar kein Fahrlehrer: Hinweis, wo man ihn anlegt", soll(/^Noch kein Fahrlehrer vorhanden/.test(so), "Satz", so)); await ende(o, "K16");
  const u = await seite({ hash: "kalender", daten: (t) => { t.profiles = t.profiles.filter((x) => !/^fl-/.test(x.id)); t.kalender_termine = [KT("su", "sa-1", "10:00", "11:00", { datum: "2026-12-04" })]; for (const x of t.profiles) if (x.id === "sa-1") x.fahrschule_id = "fs-test-1"; } }), nur = []; for (const h of ["kalender", "kalender?ansicht=woche&tag=2026-12-10", "kalender?tag=2026-12-04"]) { await kal(u, h); const s = await kalStand(u); nur.push([/^Noch kein Fahrlehrer vorhanden/.test(s.satz), s.spalten.length, s.koepfe.length]); } pruefe("K16", "nur ein Super-Admin ohne Termin: derselbe Hinweis zum Anlegen, nicht er als einziger Fahrlehrer. Mit Termin steht er da", gleich(nur, [[true, 0, 0], [true, 0, 0], [false, 1, 1]], "Hinweis, Spalten, Kreise")); await ende(u, "K16");
  const aus = await seite({ hash: "kalender?tag=2026-12-30", daten: (t) => { t.profiles.push({ ...t.profiles.find((x) => x.id === "fl-1"), id: "fl-x", name: "Xaver Muster", aktiv: false }); t.kalender_termine.push(KT("x1", "fl-x", "10:00", "11:30", { datum: "2026-12-30", schueler_id: "s2" }), KT("x2", "fl-x", "10:00", "11:30", { datum: "2026-12-29", schueler_id: "s2" }), KT("x3", "fl-1", null, null, { datum: "2026-12-29", schueler_id: "s3" })); } }), s1 = await satz(aus); await kal(aus, "kalender?tag=2026-12-29"); pruefe("K16", "Termin nur bei einem abgeschalteten Fahrlehrer: Der Satz nennt den wahren Grund", gleich([s1, await satz(aus)], ["An diesem Tag hat 1 Termin einen Fahrlehrer, der nicht mehr aktiv ist, deshalb steht er hier nicht.", "An diesem Tag haben 2 Termine keine Uhrzeit oder einen Fahrlehrer, der nicht mehr aktiv ist, deshalb stehen sie hier nicht."], "Satz")); await ende(aus, "K16");
  const v = await seite({ hash: "kalender?tag=2026-12-20", daten: (t) => { t.kalender_termine.push(KT("v1", "fl-1", null, null, { datum: "2026-12-20", schueler_id: "s2" }), KT("v2", null, "10:00", "11:30", { datum: "2026-12-20", schueler_id: "s3" })); } }), sv = await satz(v); pruefe("K16", "Termine ohne Uhrzeit oder Fahrlehrer: der Satz nennt sie, statt „kein Termin“ zu sagen", soll(/haben 2 Termine keine Uhrzeit oder keinen Fahrlehrer/.test(sv) && !KEIN.test(sv), "Satz", sv)); await ende(v, "K16");
  const g = await seite({ rolle: "buero", hash: "kalender?tag=2026-12-04&lehrer=fl-2" }); await tipp(g, "#kopfWer"); await ruhe(g, 600); const zu = await g.evaluate(() => { const l = document.querySelector(".kh").closest("[inert]"); return [!document.getElementById("wer").hidden, !!l]; }); await anmelden(g, "Paula Muster", "7352"); await ruhe(g, 500); const sg = await stand(g); pruefe("K16", "gesperrt: der Kalender ist nicht bedienbar, nach der PIN stehen Tag und Filter wieder da", gleich([zu, sg.titel, sg.hash, (await kalStand(g)).spalten.map((x) => x.lehrer)], [[true, true], "4. Dezember", "#kalender?tag=2026-12-04&lehrer=fl-2", ["fl-2"]], "danach")); await ende(g, "K16");
  const x = await seite({ rolle: "super", hash: "kalender" }), eins = (await kalStand(x)).spalten.map((y) => y.lehrer); await leiste(x, "mehr"); await x.selectOption("#schulWahl", { index: 1 }); await bis(x, () => !/lade/.test(document.getElementById("statusText").textContent), "neu geladen"); await ruhe(x, 500); await leiste(x, "kalender"); const zwei = await kalStand(x); pruefe("K16", "Super-Admin wechselt die Fahrschule: der Kalender zeigt nur die neue, nie Fahrlehrer oder Termine der alten", gleich(eins, FL, "erste Schule"), soll(!zwei.spalten.some((y) => FL.includes(y.lehrer)) && !Object.keys(zwei.bloecke).length, "zweite Schule", zwei.spalten), soll(zwei.satz, "kein Satz")); await ende(x, "K16");
});
fall("K17", async () => { // Doppeltipp: nie ein Fenster oder ein Termin aus Versehen
  const HIN = [["Tag im Monat", "kalender?ansicht=monat", ["2026-12-01", "2026-12-03", "2026-12-09", "2026-12-10", "2026-12-17", "2026-12-24", "2026-12-31", "2026-12-06"].map((d) => `[data-ksprung="${d}"]`)], ["Ansicht", "kalender", [".kh-ansichten a:nth-child(2)", ".kh-ansichten a:nth-child(3)", ".kh-ansichten a:nth-child(4)"]], ["Tag im Jahr", "kalender?ansicht=jahr", ['[data-ksprung="2026-01-15"]', ".j-titel"]], ["Sprung aus der Suche", "kalender?ksuche=hanna", ["#khTreffer [data-ksprung]"]], ["Zurücksetzen", "kalender?lehrer=fl-1&auto=fz-1", ["[data-khweg]"]], ["Alle zeigen", "kalender?lehrer=fl-1", ["[data-khalle]"]], ["Suche schließen", "kalender?ksuche=hanna", ["[data-khsuchezu]"]], ["Kreis", "kalender", ['[data-khl="fl-1"]', '[data-khl="fl-4"]']], ["Heute", "kalender?tag=2026-12-04", ["[data-khheute]"]], ["Leiste", "kalender?tag=2026-12-04", ['.h-leiste [data-hpunkt="kalender"]']]];
  await Promise.all([[360, 740], [412, 915], [740, 360]].map(async ([w, h]) => {
    const p = await seite({ w, h, hash: "kalender" }), falsch = [], vorher = await terminDb(p); let n = 0;
    for (const [name, hash, wo] of HIN) for (const x of wo) for (const ms of name === "Tag im Monat" ? [90, 260] : [140]) { await kal(p, hash); await p.locator(x).first().scrollIntoViewIfNeeded(); await ruhe(p, 560); const k = await mitte(p, x); await p.touchscreen.tap(k.x, k.y); await ruhe(p, ms); await p.touchscreen.tap(k.x, k.y); await ruhe(p, 350); n++; const s = await stand(p); if (s.fenster || s.bereich !== "kalender") { falsch.push(`${name} ${x}, ${ms} ms: ${s.bereich}, ${await felder(p)}`); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); await ruhe(p, 300); } }
    pruefe("K17", `${n} schnelle Doppeltipps öffnen nie ein Fenster und nie eine andere Seite (${w} x ${h})`, falsch, gleich(await terminDb(p), vorher, "Termine"));
    await kal(p, "kalender"); await ruhe(p, 600); await insBild(p, "t323"); await ruhe(p, 300); const k = await mitte(p, '#khInhalt [data-termin="t323"]'); await doppel(p, k, 130); const eins = [(await stand(p)).fenster, (await felder(p))[0]]; await zurueck(p); await ruhe(p, 600); const f = await p.evaluate(() => { const r = document.querySelector('.k-flaeche[data-lehrer="fl-3"]').getBoundingClientRect(), b = document.querySelector('[data-termin="t331"]').getBoundingClientRect(); return { x: r.left + 30, y: b.bottom + 60 }; }); await doppel(p, f, 130); const zwei = [(await stand(p)).fenster, (await felder(p))[0]]; await zurueck(p); pruefe("K17", `Doppeltipp auf einen Termin und auf eine freie Stelle: genau ein Fenster, nichts gespeichert (${w} x ${h})`, gleich([eins, zwei, await terminDb(p)], [[1, "Termin bearbeiten"], [1, "Termin anlegen"], vorher], "Fenster")); await ende(p, "K17");
  }));
});
fall("K18", async () => { // Drucken vom Handy: die gewohnte Kalender-Seite, danach dieselbe Stelle
  const seiten = (b) => (b.toString("latin1").match(/\/Type ?\/Page\b(?!s)/g) || []).length;
  for (const [w, h] of [[360, 740], [412, 915], [740, 360]]) {
    const SPAET = (t) => { t.kalender_termine.push(KT("spaet", "fl-1", "22:15", "23:15", { datum: "2026-12-03", schueler_id: "s2" })); }, p = await seite({ w, h, hash: "kalender", daten: SPAET }), pc = await seite({ w: 1366, h: 860, hash: "kalender", daten: SPAET }), falsch = [];
    // Zwischen beforeprint und afterprint darf die Handy-Ansicht nie zurückkommen, auch nicht kurz: Die Blätter werden dazwischen gezählt
    await p.evaluate(() => { window.__druck = []; const da = (was) => window.__druck.push([was, !!document.querySelector(".kh"), !!document.querySelector('[data-termin="spaet"]')]); window.addEventListener("beforeprint", () => da("vor")); window.matchMedia("print").addEventListener("change", () => da("mitte")); });
    { await kal(p, "kalender?tag=2026-12-03"); await kal(pc, "kalender?tag=2026-12-03"); await p.evaluate(() => { window.__druck = []; }); const [a, b] = [seiten(await p.pdf({ preferCSSPageSize: true })), seiten(await pc.pdf({ preferCSSPageSize: true }))]; await ruhe(p, 300); const l = await p.evaluate(() => window.__druck), ende1 = l.length && l[l.length - 1][0] === "mitte" && l[l.length - 1][1] ? l.slice(0, -1) : l; falsch.push(gleich([a, b], [2, 2], "Tag mit einem Termin um 22:15: Blätter Handy und PC"), soll(l.length && l[0][0] === "vor" && ende1.every((x) => !x[1] && x[2]), "beim Drucken stand zwischendurch die Handy-Ansicht da", l), gleich(await p.locator(".kh").count(), 1, "danach wieder die Handy-Ansicht")); }
    for (const q of ["kalender", "kalender?ansicht=woche&wl=fl-2", "kalender?ansicht=monat", "kalender?ansicht=jahr", "kalender?lehrer=fl-1&auto=fz-1"]) {
      await kal(p, q); await kal(pc, q); await p.evaluate(() => scrollTo(0, 300)); await ruhe(p, 100); const y = (await stand(p)).y, [a, b] = [seiten(await p.pdf({ preferCSSPageSize: true })), seiten(await pc.pdf({ preferCSSPageSize: true }))]; await ruhe(p, 300); falsch.push(gleich([a, Math.abs((await stand(p)).y - y) < 3, await p.locator(".kh").count()], [b, true, 1], q + ": Blätter, Stelle danach, wieder die Handy-Ansicht"));
      const lies = async (x) => { await x.emulateMedia({ media: "print" }); await ruhe(x, 200); const r = await x.evaluate(() => ({ hier: [".h-leiste", ".kh", ".kh-woche", "#khKoepfe", "#kMehr", "#kFilterKnopf"].filter((s) => [...document.querySelectorAll(s)].some((e) => e.checkVisibility())), termine: [...document.querySelectorAll("#ansicht .k-termin")].filter((e) => e.checkVisibility()).map((e) => e.innerText.replace(/\s+/g, " ")), tage: document.querySelectorAll("#ansicht .m-tag,#ansicht .j-tag").length })); await x.emulateMedia({ media: "screen" }); await ruhe(x, 250); return r; }; const hier = await lies(p), da = await lies(pc); falsch.push(gleich(hier, da, q + ": auf dem Blatt wie vom PC"), soll(!hier.hier.length && hier.termine.length + hier.tage > 3, q + ": Inhalt", hier));
    }
    pruefe("K18", `Ausdruck vom Handy: die gewohnte Kalender-Seite mit denselben Terminen und Blättern wie vom PC, ohne Leiste und Streifen (${w} x ${h})`, falsch); await pc.context().close(); await ende(p, "K18");
  }
});
fall("K19", async () => { // Texte aus Daten sind nie HTML
  const X = `<img src=x onerror="window.__boese=1">"'&`, p = await seite({ w: 360, h: 740, hash: "kalender", daten: (t) => { SCHWER(t); for (const x of t.schueler) x.name = X + x.name; for (const x of t.profiles) x.name += X; for (const f of t.fahrschule_fahrzeuge) f.name = X; for (const k of t.kalender_termine) { k.fahrzeug = X; k.interessent_name = k.interessent_name && X; if (k.payload.note) k.payload.note = X; } } }), falsch = [];
  for (const h of ["kalender", "kalender?lehrer=fl-1", "kalender?lehrer=fl-3&auto=fz-1", "kalender?ansicht=woche", "kalender?ansicht=monat&lehrer=fl-1", "kalender?ksuche=" + encodeURIComponent(X)]) { await kal(p, h); await ruhe(p, 200); const r = await p.evaluate(() => [window.__boese || 0, document.querySelectorAll("#ansicht img,.kopf img").length, document.documentElement.scrollWidth > document.documentElement.clientWidth]); if (r[0] || r[1] || r[2]) falsch.push(h + " " + r); }
  pruefe("K19", "HTML in Namen, Autos, Notizen und Suche bleibt Text", falsch, soll((await text(p, "#khTreffer")).includes("<img"), "steht nicht als Text da")); await ende(p, "K19");
});

fall("K20", async () => { // Beim Öffnen im Lauf des Tages bleibt der Weg zu Woche, Pfeilen und „…“ im Bild
  await Promise.all([[360, 640], [360, 740], [412, 915]].map(async ([w, h]) => { for (const uhr of ["10:30", "14:00", "18:20"]) {
    const p = await seite({ w, h, hash: "heute", uhr: `${HEUTE}T${uhr}:00+01:00` }); await leiste(p, "kalender"); await ruhe(p, 300); const s = await kalStand(p), da = await p.evaluate(() => [...document.querySelectorAll("#khZeile a,#khZeile button")].map((e) => { const r = e.getBoundingClientRect(), o = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!o && e.contains(o) && r.top >= -.5 ? e.getAttribute("aria-label") || e.textContent : ""; })), vor = (await stand(p)).y;
    const k = await mitte(p, '[aria-label="Nächste Woche"]'); await p.touchscreen.tap(k.x, k.y); await ruhe(p, 700); const t = await stand(p); const m = await mitte(p, "#kMehr"); await p.touchscreen.tap(m.x, m.y); await ruhe(p, 500); const f = (await stand(p)).fenster;
    pruefe("K20", `um ${uhr} geöffnet: Ansichten, Pfeile und „…“ sind im Bild und antippbar, die Linie auch (${w} x ${h}, ${vor} px gerollt)`, gleich(da, ["Tag", "Woche", "Monat", "Jahr", "Vorige Woche", "Nächste Woche", "Mehr zum Kalender"], "Zeile"), soll(s.linie && s.linie.y > s.kopfUnten && s.linie.y < s.unten - 40, "Linie", s.linie), gleich([t.titel, f], ["9. Dezember", 1], "Tipp")); await ende(p, "K20");
  } }));
  const p = await seite({ w: 360, h: 740, hash: "kalender" }), o = await p.evaluate(() => { const b = document.getElementById("kPlatz"), r = b.getBoundingClientRect(); return [r.top + 6, r.top + r.height / 2, r.bottom - 3].map((y) => { const e = document.elementFromPoint(r.left + r.width / 2, y); return !!e && b.contains(e); }); }); pruefe("K20", "„Wer hat Platz?“ wird von der Zeile darunter nicht angeschnitten", gleich(o, [true, true, true], "oben, Mitte, unten")); await ende(p, "K20");
});
fall("K21", async () => { // Namen in schmalen Spalten
  const NAMEN = ["Maximilian Schneider", "Alexander Hoffmann", "Christopher Wagner", "Sebastian Zimmermann", "Katharina Schwarz", "Mohammed Al-Hassan", "Benjamin Krüger", "Konstantin Weber", "Johannes Hartmann", "Magdalena Kowalski", "Franziska Neumann", "Annabelle Schuster", "Jan Müller", "Leonie Becker", "Emre Yılmaz", "Ann-Kathrin Baumgartner", "Valentina Dimitrova", "Stefanie Oberhauser", "Aleksandra Nowak", "Luca Schmitz"];
  const daten = (t) => { t.kalender_termine = NAMEN.map((n, i) => { t.schueler.push({ ...t.schueler[1], id: "n" + i, name: n, zahlung_gesperrt_seit: null }); return KT("n" + i, FL[i % 4], `${String(7 + 2 * (i >> 2)).padStart(2, "0")}:00`, `${String(8 + 2 * (i >> 2)).padStart(2, "0")}:30`, { schueler_id: "n" + i }); }); };
  for (const [w, h, hoechstens, schrift] of [[360, 740, process.env.SCHRIFT ? 9 : 7], [360, 740, 9, "full"], [393, 851, 5], [412, 915, 2]]) {
    const p = await seite({ w, h, schrift, hash: "kalender", daten }), b = (await kalStand(p)).bloecke, falsch = [], kuerzer = []; await bild(p, `kal_namen_${w}${schrift || ""}`);
    NAMEN.forEach((n, i) => { const [vor, nach] = [n.split(" ")[0], n.split(" ")[1]], z = (b["n" + i] || { namen: [] }).namen; let kurz = 0; if (z.length !== 2) falsch.push(n + ": " + z); [vor, nach].forEach((x, k) => { const y = z[k] || "", ganz = y === x || (x === "Ann-Kathrin" && y === "Ann"); if (ganz) return; kurz = 1; if (!y.endsWith(".") || y.length < 7 || !x.startsWith(y.slice(0, -1))) falsch.push(`„${y}“ für ${x}`); }); if (kurz) kuerzer.push(z.join(" ")); });
    pruefe("K21", `20 übliche Namen, vier Fahrlehrer: ganz oder mit Punkt abgekürzt (mindestens sechs Buchstaben), nie mitten im Wort abgeschnitten, höchstens ${hoechstens} abgekürzt (${w} x ${h}${schrift ? ", Schrift breit gerundet" : ""})`, falsch, await p.evaluate(kalPlatz), soll(kuerzer.length <= hoechstens, "abgekürzt " + kuerzer.length, kuerzer)); await ende(p, "K21");
  }
  // Allererstes Öffnen: Die Schrift kommt erst nach dem Zeichnen. Danach stimmen die Breiten trotzdem
  const p = await seite({ w: 360, h: 740, hash: "kalender", daten, laden: false, langsam: "**/*.woff2" }); await bis(p, () => document.querySelector("#khInhalt .k-termin"), "Kalender da"); const ohne = await p.evaluate(() => document.fonts.check('700 14px "Plus Jakarta Sans"')); await p.waitForTimeout(2500); await p.evaluate(() => document.fonts.ready); await ruhe(p, 500); pruefe("K21", "gleich nach dem allerersten Öffnen passen die Namen, auch wenn die Schrift später kam", soll(!ohne, "die Schrift war schon da, der Test prüft nichts"), await p.evaluate(kalPlatz)); await ende(p, "K21");
});
fall("K22", async () => { // Kein Pflicht-Wort fällt weg, auch in kurzen und schmalen Terminen
  const ARTEN = [["fahrstunde"], ["pruefung", /Prüfung/], ["beratung", /Beratung/], ["schalt", /Schalt/]], fallListe = ARTEN.flatMap(([art, wort]) => [0, 1].flatMap((geld) => ["", "doppelt", "aus"].map((lage) => ({ art, wort, geld, lage })))), z = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const daten = (t) => { t.kalender_termine = []; [30, 45, 60, 90].forEach((dauer, d) => fallListe.forEach((f, i) => { const id = `w${dauer}-${i}`, tag = plus(1 + 2 * d + (i % 2)), von = 420 + (i >> 1) * 70 , n = i >> 1, start = dauer === 90 ? 420 + (n % 6) * 95 : von, fl = dauer === 90 && n > 5 ? "fl-2" : "fl-1";
    t.schueler.push({ ...t.schueler[1], id, name: ["Mia Probe", "Hanna Beispiel", "Maximilian Schneider"][i % 3], zahlung_gesperrt_seit: f.geld ? "2026-11-01T10:00:00Z" : null }); const x = { schueler_id: id, art: f.art, datum: tag };
    t.kalender_termine.push(KT(id, fl, z(start), z(start + dauer), { ...x, ...(f.lage === "aus" ? { status: "nicht erschienen", payload: { status: "nicht erschienen" } } : {}) })); if (f.lage === "doppelt") t.kalender_termine.push(KT(id + "p", fl === "fl-1" ? "fl-3" : "fl-4", z(start), z(start + dauer), x)); })); };
  await Promise.all([[360, 740, "", ""], [360, 740, "", "full"], [412, 915, "", ""], [360, 740, "&lehrer=fl-1,fl-2", ""], [360, 740, "&lehrer=fl-1", ""], [820, 1180, "", ""]].map(async ([w, h, wahl, schrift]) => {
    const p = await seite({ w, h, schrift, hash: "kalender", daten }), falsch = []; let zahl = 0;
    for (let d = 0; d < 8; d++) { await kal(p, "kalender?tag=" + plus(1 + d) + wahl); await ruhe(p, 80); const s = await kalStand(p); if (d === 2) await bild(p, `kal_worte_${w}${schrift}${wahl.length}`); falsch.push(...(await p.evaluate(kalPlatz)).filter((x) => !/^Spalte/.test(x)));
      for (const [id, b] of Object.entries(s.bloecke)) { const [, dauer, i] = /^w(\d+)-(\d+)p?$/.exec(id), f = fallListe[i], soller = [f.wort, f.geld && /unbezahlt|Zahlung (offen|ausstehend)/, f.lage === "doppelt" && /Konflikt|Überschneidung|⇄/, f.lage === "aus" && /fehlte|nicht erschienen/].filter(Boolean), weg = soller.filter((x) => !x.test(b.text)).length, mehr = Number((/\+(\d)/.exec(b.text) || [0, 0])[1]); zahl++;
        if (weg !== mehr || (mehr && !(f.lage === "aus" && f.geld && f.wort && dauer <= 45))) falsch.push(`${dauer} Minuten, ${f.art}${f.geld ? ", Zahlung" : ""}${f.lage ? ", " + f.lage : ""}: „${b.text}“`); if (/Zahlung(?! (offen|ausstehend))/.test(b.text) || /doppelt/.test(b.text)) falsch.push(`missverständlich: „${b.text}“`); } }
    pruefe("K22", `${zahl} Termine von 30 bis 90 Minuten: Prüfung, andere Art, Überschneidung, Zahlung und Ausfall stehen immer da, „Zahlung“ nie allein (${w} x ${h}${wahl}${schrift ? ", Schrift breit gerundet" : ""})`, falsch, soll(zahl >= (wahl === "&lehrer=fl-1" ? 70 : 90), "zu wenige Termine", zahl)); await ende(p, "K22");
  }));
});
fall("K23", async () => { // Tastatur: Verschwindet der Knopf, steht der Fokus auf dem, worum es ging
  const p = await seite({ hash: "kalender" }), wo = () => p.evaluate(() => { const a = document.activeElement; return a.dataset.khtag || a.dataset.khl || a.id || (a.closest(".kh-ansichten") ? a.textContent : a.tagName); }), drueck = async (hash, x) => { await kal(p, hash); await p.focus(x); await p.keyboard.press("Enter"); await ruhe(p, 500); return wo(); };
  const ist = [await drueck("kalender?tag=2026-12-04", "[data-khheute]"), await drueck("kalender?lehrer=fl-3", "[data-khalle]"), await drueck("kalender?lehrer=fl-1&auto=fz-1", "[data-khweg]"), await drueck("kalender?ansicht=woche&tag=2026-12-15", "[data-khheute]"), await drueck("kalender", ".kh-ansichten a:nth-child(3)"), await drueck("kalender?ksuche=hanna", "[data-khsuchezu]"), await drueck("kalender", '[data-khtag="2026-12-04"]')];
  pruefe("K23", "nach „Heute“, „Alle zeigen“, „Zurücksetzen“, Ansicht und „Schließen“ liegt der Fokus nie auf der ganzen Seite", gleich(ist, [HEUTE, "fl-3", "kFilterKnopf", "Woche", "ansicht", "kMehr", "2026-12-04"], "Fokus")); await ende(p, "K23");
});
/* ================= M: gemischte Dateien nach einem Update ================= */
const altDatei = (n) => ausGit(ALT, n), aus = (stand) => (...namen) => Object.fromEntries(namen.map((n) => [n, ausGit(stand, n)])), v224 = aus(ALT_LISTE), v226 = aus(ALT_KALENDER);
const MISCHUNG = {
  "alte buero.js": () => ({ "buero.js": altDatei("buero.js") }), "alte buero.css": () => ({ "buero.css": altDatei("buero.css") }), "alte buero.html": () => ({ "buero.html": altDatei("buero.html") }),
  "ohne buero-handy.js": () => ({ "buero-handy.js": null }), "ohne buero-handy.css": () => ({ "buero-handy.css": null }), "alte buero-konto.js, fuhrpark.js, buero-fuhrpark.js": () => ({ "buero-konto.js": altDatei("buero-konto.js"), "fuhrpark.js": altDatei("fuhrpark.js"), "buero-fuhrpark.js": altDatei("buero-fuhrpark.js") }),
  "schneller Rückweg (BHandy.start auskommentiert)": async () => { const j = await lies("buero.js"), z = "if (window.BHandy) BHandy.start();"; if (!j.includes(z)) throw new Error("Zeile für den schnellen Rückweg fehlt in buero.js"); return { "buero.js": j.replace(z, "// " + z) }; },
  // Ab hier: Handy-Ansicht ja, Schülerliste noch nicht. Passen die Dateien nicht zusammen, steht dort weiter die Tabelle
  "buero.js aus v224": () => v224("buero.js"), "buero-handy.js aus v224": () => v224("buero-handy.js"), "buero-handy.css aus v224": () => v224("buero-handy.css"), "buero-handy.js und buero-handy.css aus v224": () => v224("buero-handy.js", "buero-handy.css"), "buero.js und buero-handy.css aus v224": () => v224("buero.js", "buero-handy.css"),
  "ohne filterleiste.js": () => ({ "filterleiste.js": null }), "buero-punkte.js und buero-einstellungen.js aus v224": () => v224("buero-punkte.js", "buero-einstellungen.js"),
  // Ab hier: Schülerliste ja, neuer Kalender noch nicht. Passen die Dateien nicht zusammen, steht dort die gewohnte Kalender-Seite mit allen Knöpfen
  "buero.js aus v226": () => v226("buero.js"), "buero-handy.js aus v226": () => v226("buero-handy.js"), "buero-handy.css aus v226": () => v226("buero-handy.css"), "buero-handy.js und buero-handy.css aus v226": () => v226("buero-handy.js", "buero-handy.css"), "buero.js und buero-handy.css aus v226": () => v226("buero.js", "buero-handy.css"), "buero-absage.js aus v226": () => v226("buero-absage.js"),
};
// Seite „Schüler“ in einer Mischung: entweder ganz die neue Liste oder ganz die Tabelle, und in beiden geht Suchen, Öffnen und Drehen
async function schuelerMischung(id, name, rolle, p, liste) {
  await gehe(p, "schueler"); await bild(p, `misch_${id}_${rolle}_schueler`); const zahl = () => p.locator(liste ? "#sListe a.h-kontakt" : ".schuelertab tbody tr").count(), da = await p.evaluate(() => [document.querySelectorAll(".schuelertab").length, document.querySelectorAll(".h-klebt").length]), n = await zahl(), funde = liste ? [...await p.evaluate(farbSuche), ...await p.evaluate(platzSuche)] : await p.evaluate(farbSuche);
  await p.fill("#sSuche", "Muster"); await ruhe(p, 600); const m = await zahl(); await p.locator(liste ? "#sListe a.h-kontakt" : ".schuelertab .name-link").first().click(); await ruhe(p, 400); const a = (await stand(p)).bereich; await zurueck(p); const z = await stand(p); await drehe(p, 1200, 800); const breit = await p.locator(".schuelertab").count(); await drehe(p, 412, 915);
  pruefe(id, `${name}, ${rolle}: „Schüler“ zeigt ${liste ? "die neue Liste" : "die Tabelle"}, Suche, Akte, Zurück und Drehen gehen`, gleich(da, liste ? [0, 1] : [1, 0], "Tabelle, Liste"), soll(n > 10 && m > 0 && m < n, "Suche", [n, m]), gleich([a, z.bereich, breit], ["akte", "schueler", 1], "Weg"), funde);
}
// Seite „Kalender“ in einer Mischung: entweder ganz neu oder ganz die gewohnte Seite, und in beiden sind Termin, Plus, Filter, Menü und Drehen da
async function kalenderMischung(id, name, rolle, p, neu, handy = true) {
  await gehe(p, "kalender"); await bild(p, `misch_${id}_${rolle}_kalender`); const da = await p.evaluate(() => [document.querySelectorAll(".kh").length, document.querySelectorAll(".k-kopfzeile").length, document.querySelectorAll("#ansicht .k-termin").length]), knoepfe = await p.evaluate(() => ["kPlatz", "kUrlaub", "kNeuTermin", "kFilterKnopf"].map((x) => { const e = document.getElementById(x); return !!e && e.checkVisibility(); })), breit = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await p.locator("#ansicht .k-termin").first().click(); await ruhe(p, 400); const t = await felder(p); await zurueck(p); if (handy) { await tipp(p, "[data-hneu]"); const n = await felder(p); t.push(n[0]); await zurueck(p); } await tipp(p, "#kMehr"); const m = await p.evaluate(() => (document.querySelector(".ma-menue") || { innerText: "" }).innerText), offen = (await stand(p)).fenster; if (offen) await zurueck(p); else await p.keyboard.press("Escape"); await ruhe(p, 400);
  await gehe(p, "kalender?ansicht=woche"); const w = await p.locator("#ansicht .k-flaeche").count(); await gehe(p, "kalender?ansicht=monat"); const mo = await p.locator("#ansicht .m-tag").count(); await gehe(p, "kalender"); await drehe(p, 1200, 800); const pc = await p.evaluate(() => [document.querySelectorAll(".k-kopfzeile").length, document.querySelectorAll(".kh").length, document.getElementById("kUrlaub").checkVisibility()]); await drehe(p, 412, 915);
  pruefe(id, `${name}, ${rolle}: „Kalender“ zeigt ${neu ? "die neue Ansicht" : "die gewohnte Seite"}, Termin, Plus, Menü, Woche, Monat und Drehen gehen`, gleich(da, [neu ? 1 : 0, neu ? 0 : 1, 16], "neu, gewohnt, Termine"), gleich(knoepfe, neu ? [true, false, false, !/filterleiste/.test(name)] : [true, true, true, true], "Knöpfe"), soll(breit <= 0, "zu breit", breit), gleich([t[0], t[5] || "", w, mo > 27, pc], ["Termin bearbeiten", handy ? "Termin anlegen" : "", 7, true, [1, 0, true]], "Weg"), soll(/Mehrere Termine absagen/.test(m) && /Freie Termine anbieten/.test(m) && (!neu || !offen || /Urlaub/.test(m)), "Menü", m));
}
Object.entries(MISCHUNG).forEach(([name, ersatz], i) => fall("M" + (i + 1), async () => {
  const id = "M" + (i + 1), url = await starteServer(await ersatz());
  for (const rolle of ["buero", "super"]) {
    const p = await seite({ rolle, url }), neu = await p.evaluate(() => typeof istHandy === "function" && istHandy());
    if (neu) await leiste(p, "mehr"); else await tipp(p, "#menueKnopf"); await bild(p, `misch_${id}_${rolle}`);
    const n = await p.evaluate(NAV), s = await p.evaluate(SICHTBAR, ["abmelden", "glocke", rolle === "buero" ? "werSperren" : "schulWahl"]), l = await p.evaluate(() => [...document.querySelectorAll(".h-leiste")].filter((x) => x.checkVisibility()).length);
    const heller = await p.evaluate(() => getComputedStyle(document.body).backgroundColor); await p.click('#nav a[href="#fristen"]'); await ruhe(p);
    pruefe(id, `${name}, ${rolle}: ganzes Menü erreichbar (${neu ? "neue Ansicht" : "altes Menü"})`, soll(n.soll.length >= 12, "Bereiche", n.soll), gleich(n.da, n.soll, "Menü"), soll(Object.values(s).every(Boolean), "Knöpfe", s), gleich(l, neu ? 1 : 0, "Leiste"), soll((await stand(p)).bereich === "fristen", "Tipp im Menü geht nicht"), /Rückweg|buero-handy\.js/.test(name) ? gleich(heller, "rgb(255, 255, 255)", "bleibt weiß") : null);
    if (name === "alte buero.css") { const funde = []; for (const s of ["einstellungen?thema=darstellung", "fristen"]) { await gehe(p, s); funde.push(...(await p.evaluate(farbSuche)).map((f) => `#${s}: ${f}`)); } pruefe(id, `${name}, ${rolle}: hell und lesbar trotz dunklem Gerät`, funde); }
    if (/v224|filterleiste/.test(name)) await schuelerMischung(id, name, rolle, p, /filterleiste|punkte/.test(name));
    if (/v226|Rückweg|filterleiste/.test(name) || (rolle === "buero" && /v224/.test(name))) await kalenderMischung(id, name, rolle, p, /punkte|absage|filterleiste/.test(name), neu);
    await ende(p, id);
  }
}));

/* ---------- Lauf: mehrere Spuren nebeneinander, langsame Fälle zuerst ---------- */
if (!FAELLE.length) { console.log("Kein Fall passt zu NUR=" + NUR); process.exit(1); }
const start = Date.now(), dauer = [], LANGSAM = ["P1", "P3", "R3", "R1", "R2", "R4", "V3", "F3", "F2", "F4", "S1", "L8", "L9", "X1", "X2", "X3", "S13", "K8", "K13", "K17", "K18", "K12", "K15", "K9", "K7", "K2", "K16"];
FAELLE.sort((a, b) => (LANGSAM.includes(b.id) ? 1 : 0) - (LANGSAM.includes(a.id) ? 1 : 0));
await Promise.all(Array.from({ length: SPUREN }, async () => {
  let f; while ((f = FAELLE.shift())) {
    const t = Date.now(); try { await f.fn(); } catch (e) { pruefe(f.id, "Ablauf", "Test-Ausnahme: " + String((e && e.stack) || e).split("\n").slice(0, 3).join(" ")); } dauer.push([f.id, Math.round((Date.now() - t) / 1000)]);
  }
}));
await browser.close(); zuMachen.forEach((x) => x());
console.log(`\n${okZahl} in Ordnung, ${fehlerZahl} Fehler, ${Math.round((Date.now() - start) / 1000)} Sekunden (am längsten: ${dauer.sort((a, b) => b[1] - a[1]).slice(0, 6).map((x) => x.join(" ")).join(", ")})`);
process.exit(fehlerZahl ? 1 : 0);
