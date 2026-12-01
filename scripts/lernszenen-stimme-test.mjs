// Lernszenen-Stimme-Test (Kompass 5, Block 5): Sprecherstimme je Phase im Takt mit der Szene.
// Prüft: Stimmen-Knopf nur bei vertonten Szenen, ▶ startet Satz 1, die Szene läuft während des Sprechens langsamer und wartet am Phasenende,
// ⏸ pausiert den Ton, „Nochmal hören“, Aus-Schalter (bleibt gemerkt), Info-Satz „mit KI erzeugt“, Szene ohne Dateien bleibt stumm, keine Konsolenfehler.
// W38: EIN Abspieler für alle Sätze (iPad/Tablet), abgelehnter Ton zeigt „🔊 Ton antippen“, Tempo 1× → 1,5× → 2× mit Stimme gemessen, Tablet-Größen.
// Läuft mit gesperrtem Autoplay (--autoplay-policy=document-user-activation-required). Zusätzlich bildet window.__webkit die Regel von iPad/WebKit nach:
// ein Audio-Element darf erst spielen, nachdem play() einmal direkt aus einem Tippen kam (nachgestellt, kein echtes iPad).
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/lernszenen-stimme-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".mp3": "audio/mpeg" };
const server = createServer(async (req, res) => {
  try {
    const p = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, ""); const f = p === "/" ? "index.html" : p;
    const d = await readFile(join(ROOT, f)); res.writeHead(200, { "Content-Type": TYPES[extname(f)] || "application/octet-stream", "Accept-Ranges": "none" }); res.end(d);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(ok => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium", args: ["--autoplay-policy=document-user-activation-required"] });
let fehler = 0, ok = 0;
const pruefe = (n, c, g = "") => { if (c) { ok++; console.log("ok     " + n); } else { fehler++; console.log("FEHLER " + n + (g ? " – " + g : "")); } };
const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, serviceWorkers: "block", locale: "de-DE" });
const page = await ctx.newPage(); const konsole = [];
page.on("pageerror", e => konsole.push("pageerror " + e.message));
page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|supabase|net::ERR/i.test(m.text())) konsole.push(m.text()); });
await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
const INIT = () => {
  window.__au = []; window.__play = []; window.__webkit = true;
  const A = window.Audio; window.Audio = function (src) { const a = new A(src); window.__au.push(a); return a; }; window.Audio.prototype = A.prototype;
  const P = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    const src = this.src || "", ev = window.event, geste = !!(ev && ev.isTrusted && /^(click|touchend|pointerup|mouseup|keydown)$/.test(ev.type));
    if (window.__webkit && !this.__frei) { if (geste) this.__frei = true; else { window.__play.push({ src, abgelehnt: true }); return Promise.reject(new DOMException("WebKit-Nachbildung: kein Tippen", "NotAllowedError")); } }
    window.__play.push({ src, abgelehnt: false });
    return P.call(this);
  };
  // ?lzauto: Szene „stop“ ohne jedes Tippen öffnen und ▶ per Skript drücken (Playwright-evaluate zählt als Tippen, darum hier im Seitenskript)
  if (/lzauto/.test(location.search)) { window.__webkit = false; const iv = setInterval(() => {
    if (!window.Lernszenen || !window.Lernszenen.open) return;
    if (!document.querySelector("#lzPlay")) { window.Lernszenen.open({ szene: "stop" }); return; }
    const st = document.querySelector("#lzStimme"); if (!st || st.hidden) return;
    clearInterval(iv); window.__aktivBeiKlick = navigator.userActivation ? navigator.userActivation.hasBeenActive : null; document.querySelector("#lzPlay").click(); }, 100); }
};
await page.addInitScript(INIT);
await page.goto(basis);
await page.waitForFunction(() => window.Lernszenen && window.Lernszenen.open, null, { timeout: 15000 });
const zeitSlider = () => page.evaluate(() => +document.querySelector("#lzSlider").value);
// Sätze = Abspiel-Aufrufe mit einer Stimmdatei (die Stille zum Freischalten zählt nicht)
const saetzeIn = pg => pg.evaluate(() => window.__play.filter(x => /stimme\//.test(x.src) && !x.abgelehnt).length);
const anzahl = () => saetzeIn(page);
const spieltIn = pg => pg.evaluate(() => { const s = window.Lernszenen._intern.stimme(); return !!(s.el && !s.el.paused && /stimme\//.test(s.el.src)); });
const spielt = () => spieltIn(page);

// Jede Phase jeder Szene hat ihre Aufnahme (Stand des Phasentexts passt) und die Datei ist abrufbar
const luecken = await page.evaluate(async () => {
  const stand = t => { let h = 5381; t = String(t); for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const idx = await (await fetch("stimme/index.json")).json(); const fehlt = []; let n = 0;
  for (const sz of window.Lernszenen._szenen) for (const ph of sz.phasen) { if (!idx[sz.id]) continue; n++; const e = idx[sz.id] && idx[sz.id][stand(ph.text)]; if (!e) { fehlt.push(sz.id + ": " + ph.titel); continue; } const r = await fetch("stimme/" + e.f, { method: "HEAD" }); if (!r.ok) fehlt.push(sz.id + ": Datei fehlt " + e.f); }
  return { n, fehlt };
});
pruefe(`alle ${luecken.n} Phasen der bereits vertonten Szenen haben Ton (Szenen ohne Index-Eintrag bleiben stumm)`, luecken.fehlt.length === 0, luecken.fehlt.slice(0, 6).join(" | "));

// Auswahl: Info-Satz
await page.evaluate(() => window.Lernszenen.open({}));
await page.waitForSelector("#lzGrid");
await page.waitForFunction(() => document.querySelector(".lz-info"), null, { timeout: 5000 }).catch(() => {});
pruefe("Auswahl zeigt Info-Satz „mit KI erzeugt“", !!(await page.$(".lz-info")) && /KI erzeugt/.test(await page.$eval(".lz-info", e => e.textContent)));
await page.evaluate(() => document.querySelector("#lzZu").click());

// Szene ohne Aufnahme bleibt stumm (Probe: Index ohne „rvl“ ausliefern)
await page.route("**/stimme/index.json", async route => { const r = await route.fetch(); const j = await r.json(); delete j.rvl; await route.fulfill({ response: r, json: j }); });
await page.reload(); await page.waitForFunction(() => window.Lernszenen && window.Lernszenen.open, null, { timeout: 15000 });
await page.evaluate(() => window.Lernszenen.open({ szene: "rvl" }));
await page.waitForSelector("#lzCap", { state: "attached" }); await page.evaluate(() => { const o = document.querySelector("#lzCapOpen"); if (o && !o.hidden) o.click(); }); await page.waitForTimeout(500);
pruefe("rvl (ohne Aufnahme): Stimmen-Knopf versteckt", await page.$eval("#lzStimme", e => e.hidden));
await page.click("#lzPlay"); await page.waitForTimeout(1500);
pruefe("rvl (ohne Aufnahme): kein Ton gestartet", (await anzahl()) === 0);
await page.evaluate(() => document.querySelector("#lzZu").click());
await page.unroute("**/stimme/index.json");
await page.reload(); await page.waitForFunction(() => window.Lernszenen && window.Lernszenen.open, null, { timeout: 15000 });
await page.evaluate(() => window.Lernszenen.open({ szene: "rvl" }));
await page.waitForSelector("#lzCap", { state: "attached" }); await page.evaluate(() => { const o = document.querySelector("#lzCapOpen"); if (o && !o.hidden) o.click(); }); await page.waitForTimeout(500);
pruefe("rvl (mit Aufnahme): Stimmen-Knopf sichtbar", !(await page.$eval("#lzStimme", e => e.hidden)));
await page.evaluate(() => document.querySelector("#lzZu").click());

// Langsames Netz: Index kommt erst nach dem Antippen der Szene – Knopf muss trotzdem erscheinen
await page.route("**/stimme/index.json", async route => { await new Promise(r => setTimeout(r, 1500)); await route.continue(); });
await page.reload(); await page.waitForFunction(() => window.Lernszenen && window.Lernszenen.open, null, { timeout: 15000 });
await page.evaluate(() => window.Lernszenen.open({}));
await page.waitForSelector("#lzGrid");
await page.evaluate(() => window.Lernszenen.open({ szene: "stop" }));
await page.waitForSelector("#lzCap", { state: "attached" }); await page.evaluate(() => { const o = document.querySelector("#lzCapOpen"); if (o && !o.hidden) o.click(); }); await page.waitForTimeout(2500);
pruefe("langsamer Index: Stimmen-Knopf erscheint trotzdem", !(await page.$eval("#lzStimme", e => e.hidden)));
await page.evaluate(() => document.querySelector("#lzZu").click());
await page.unroute("**/stimme/index.json");
await page.reload(); await page.waitForFunction(() => window.Lernszenen && window.Lernszenen.open, null, { timeout: 15000 });

// Szene mit Stimme (Stoppschild: Phasen bei 0,2 / 4,8 / 6,6 / 9 s)
await page.evaluate(() => { try { localStorage.removeItem("lz_stimme"); } catch (e) {} window.__au.length = 0; window.__play.length = 0; window.Lernszenen.open({ szene: "stop" }); });
await page.waitForSelector("#lzCap", { state: "attached" }); await page.evaluate(() => { const o = document.querySelector("#lzCapOpen"); if (o && !o.hidden) o.click(); }); await page.waitForTimeout(500);
pruefe("stop: Stimmen-Knopf sichtbar und an", !(await page.$eval("#lzStimme", e => e.hidden)) && (await page.$eval("#lzStimme", e => e.getAttribute("aria-pressed"))) === "true");
pruefe("stop: „Nochmal hören“ im Erklärkasten", !!(await page.$("#lzCap .lz-nochmal")));
pruefe("nichts spielt vor dem Start", (await anzahl()) === 0);
await page.click("#lzPlay");
await page.waitForFunction(() => window.__play.length >= 1, null, { timeout: 4000 }).catch(() => {});
await page.waitForTimeout(800);
pruefe("▶ startet Satz 1", (await anzahl()) >= 1 && await spielt());
const t3 = (await page.waitForTimeout(2000), await zeitSlider());
pruefe("Szene läuft beim Sprechen langsamer (nach ca. 3 s Szenenzeit unter 3 s)", t3 > 0.3 && t3 < 3.0, "Zeit " + t3);
// ⏸
await page.click("#lzPlay"); await page.waitForTimeout(300);
pruefe("⏸ pausiert den Ton", !(await spielt()));
await page.click("#lzPlay"); await page.waitForTimeout(400);
pruefe("▶ setzt den Ton fort", await spielt());
// Weiter bis Satz 2 (am Phasenende wartet die Szene bis der Satz fertig ist, dann kommt Phase 2)
await page.waitForFunction(() => window.__play.filter(x => /stimme\//.test(x.src) && !x.abgelehnt).length >= 3, null, { timeout: 12000 }).catch(() => {});   // Satz 1, Fortsetzen nach ⏸, Satz 2
const tPhase2 = await zeitSlider();
pruefe("Satz 2 startet erst nach Satz 1 / bei Phase 2", (await anzahl()) >= 3 && tPhase2 >= 4.7 && tPhase2 < 5.6, "Zeit " + tPhase2 + ", Sätze " + (await anzahl()));
pruefe("Satz 2 passt zum Erklärkasten (Phase 2)", /Haltlinie/.test(await page.$eval("#lzCap h3", e => e.textContent)) || /Stillstand/.test(await page.$eval("#lzCap h3", e => e.textContent)));
pruefe("iPad-Nachbildung: Satz 2 kam ohne Tippen aus der Szene und wurde nicht abgelehnt", (await page.evaluate(() => window.__play.filter(x => x.abgelehnt).length)) === 0);
pruefe("EIN Abspieler für alle Sätze (kein neues Audio je Satz)", (await page.evaluate(() => window.__au.length)) === 1, "Audio-Elemente: " + (await page.evaluate(() => window.__au.length)));
pruefe("kein Knopf „Ton antippen“, wenn der Ton läuft", !(await page.$("#lzTonTipp")));
// Nochmal hören
const n1 = await anzahl();
await page.click("#lzCap .lz-nochmal"); await page.waitForTimeout(300);
pruefe("„Nochmal hören“ spielt den Satz neu", (await anzahl()) === n1 + 1 && await spielt());
// § Regeln: Info
await page.click("#lzPlay"); await page.click("#lzRegeln");
await page.waitForSelector(".lz-sheet");
pruefe("§ Regeln zeigt Info-Satz", /KI erzeugt/.test(await page.$eval(".lz-sheet", e => e.textContent)));
await page.click("#lzOk");
// Aus-Schalter
await page.click("#lzStimme"); await page.waitForTimeout(300);
pruefe("Aus-Schalter: Knopf zeigt aus", (await page.$eval("#lzStimme", e => e.getAttribute("aria-pressed"))) === "false");
pruefe("Aus-Schalter: Ton gestoppt", !(await spielt()));
pruefe("Aus-Schalter: „Nochmal hören“ weg", !(await page.$("#lzCap .lz-nochmal")));
pruefe("Aus-Schalter gemerkt", (await page.evaluate(() => localStorage.getItem("lz_stimme"))) === "0");
const n2 = await anzahl();
await page.click("#lzReset"); await page.click("#lzPlay"); await page.waitForTimeout(1500);
pruefe("bei „aus“ startet kein neuer Ton", (await anzahl()) === n2);
// Schließen stoppt
await page.click("#lzStimme");
await page.evaluate(() => document.querySelector("#lzZu").click()); await page.waitForTimeout(300);
pruefe("Schließen: kein Ton mehr", !(await spielt()));
// ---- Tempo-Knopf: 1× → 1,5× → 2× → 1×, Stimme läuft mit (Tonhöhe bleibt)
await page.evaluate(() => { try { localStorage.removeItem("lz_stimme"); } catch (e) {} window.__play.length = 0; window.Lernszenen.open({ szene: "stop" }); });
await page.waitForSelector("#lzTempo");
const tempoTexte = [];
for (let i = 0; i < 4; i++) { tempoTexte.push(await page.$eval("#lzTempo", e => e.textContent)); if (i < 3) await page.click("#lzTempo"); }
pruefe("Tempo-Knopf: 1× → 1,5× → 2× → 1×", tempoTexte.join(" ") === "1× 1,5× 2× 1×", tempoTexte.join(" "));
// Messung: Echtzeit von ▶ bis Phase 3 („Stillstand“-Satz, t = 6,6 s) mit Stimme, bei 1× und bei 2×
async function messe(klicks) {
  await page.evaluate(() => { window.__play.length = 0; window.Lernszenen.open({ szene: "stop" }); });
  await page.waitForSelector("#lzTempo");
  for (let i = 0; i < klicks; i++) await page.click("#lzTempo");
  const t0 = Date.now(); await page.click("#lzPlay");
  await page.waitForFunction(() => window.Lernszenen._intern.zustand().zeit >= 6.6, null, { timeout: 40000, polling: 50 }).catch(() => {});
  const ms = Date.now() - t0;
  const r = await page.evaluate(() => { const s = window.Lernszenen._intern.stimme(); return { rate: s.el && s.el.playbackRate, pitch: s.el && s.el.preservesPitch !== false, saetze: window.__play.filter(x => /stimme\//.test(x.src) && !x.abgelehnt).length, zeit: window.Lernszenen._intern.zustand().zeit }; });
  await page.evaluate(() => document.querySelector("#lzZu").click());
  return { ms, ...r };
}
const m1 = await messe(0), m2 = await messe(2);
console.log(`       Messung bis Phase 3 mit Stimme: 1× ${(m1.ms / 1000).toFixed(1)} s, 2× ${(m2.ms / 1000).toFixed(1)} s (Verhältnis ${(m2.ms / m1.ms).toFixed(2)})`);
pruefe("Messung: beide Läufe erreichen Phase 3 mit Ton", m1.zeit >= 6.6 && m2.zeit >= 6.6 && m1.saetze >= 3 && m2.saetze >= 3, JSON.stringify({ m1, m2 }));
pruefe("Stimme bei 2× läuft doppelt so schnell, Tonhöhe bleibt", m2.rate === 2 && m2.pitch && m1.rate === 1, JSON.stringify({ r1: m1.rate, r2: m2.rate, pitch: m2.pitch }));
pruefe("mit Stimme ist 2× sichtbar schneller als 1× (höchstens 60 % der Zeit)", m2.ms <= 0.6 * m1.ms, `${m1.ms} ms / ${m2.ms} ms`);

// ---- Abgelehnter Ton (echte Chromium-Sperre, kein Tippen): Knopf „🔊 Ton antippen“, Szene hängt nicht
async function abgelehnt(vp, name) {
  const c = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: vp.width < 600, locale: "de-DE" });
  const pg = await c.newPage(); const kons = [];
  pg.on("pageerror", e => kons.push("pageerror " + e.message));
  pg.on("console", m => { if (m.type() === "error" && !/Failed to load resource|supabase|net::ERR/i.test(m.text())) kons.push(m.text()); });
  await pg.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  await pg.addInitScript(INIT);
  await pg.goto(basis + "?lzauto"); await pg.waitForTimeout(4000);   // bis hierher kein evaluate: das gäbe der Seite ein „Tippen“
  pruefe(`${name}: Seite hatte beim Start kein Tippen (echte Sperre greift)`, (await pg.evaluate(() => window.__aktivBeiKlick)) === false, String(await pg.evaluate(() => window.__aktivBeiKlick)));
  const knopf = await pg.evaluate(() => { const b = document.querySelector("#lzTonTipp"); if (!b) return null; const r = b.getBoundingClientRect(), vw = innerWidth, vh = innerHeight; const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const ueber = ["#lzPlay", "#lzTempo", "#lzStimme", "#lzZu", "#lzReset", "#lzSlider"].filter(q => { const e = document.querySelector(q); if (!e || e.hidden) return false; const o = e.getBoundingClientRect(); return o.width > 0 && r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top; });
    return { drin: r.left >= 0 && r.top >= 0 && r.right <= vw && r.bottom <= vh, oben: top === b || b.contains(top), ueber, h: r.height, text: b.textContent }; });
  pruefe(`${name}: abgelehnter Ton zeigt „🔊 Ton antippen“`, !!knopf && /Ton antippen/.test(knopf.text), JSON.stringify(knopf));
  if (knopf) pruefe(`${name}: Knopf ganz sichtbar, oben auf, verdeckt keine Bedienknöpfe, mind. 44 px hoch`, knopf.drin && knopf.oben && !knopf.ueber.length && knopf.h >= 44, JSON.stringify(knopf));
  const z1 = await pg.evaluate(() => +document.querySelector("#lzSlider").value); await pg.waitForTimeout(1500); const z2 = await pg.evaluate(() => +document.querySelector("#lzSlider").value);
  pruefe(`${name}: Szene läuft trotz abgelehntem Ton weiter`, z2 > z1 + 0.8, `${z1} → ${z2}`);
  if (knopf) {
    await pg.evaluate(() => { window.__webkit = true; });   // ab jetzt zusätzlich die iPad-Regel: nur das freigeschaltete Element darf spielen
    await pg.tap("#lzTonTipp"); await pg.waitForTimeout(600);
    pruefe(`${name}: Antippen startet den aktuellen Satz, Knopf verschwindet`, (await spieltIn(pg)) && !(await pg.$("#lzTonTipp")));
    const n = await saetzeIn(pg);
    await pg.waitForFunction(k => window.__play.filter(x => /stimme\//.test(x.src) && !x.abgelehnt).length > k, n, { timeout: 15000 }).catch(() => {});
    pruefe(`${name}: nächster Satz spielt danach ohne Tippen (iPad-Nachbildung)`, (await saetzeIn(pg)) > n && (await pg.evaluate(() => window.__play.filter(x => x.abgelehnt && /stimme\//.test(x.src)).length)) <= 1 && (await pg.evaluate(() => window.__au.length)) === 1);
  }
  pruefe(`${name}: Konsole ohne Fehler`, kons.length === 0, kons.join(" | "));
  await c.close();
}
await abgelehnt({ width: 412, height: 860 }, "Handy 412×860");
await abgelehnt({ width: 820, height: 1180 }, "iPad hoch 820×1180");
await abgelehnt({ width: 1180, height: 820 }, "iPad quer 1180×820");
await abgelehnt({ width: 800, height: 1280 }, "Android-Tablet hoch 800×1280");
await abgelehnt({ width: 1280, height: 800 }, "Android-Tablet quer 1280×800");
await abgelehnt({ width: 640, height: 360 }, "Handy quer 640×360");
pruefe("Konsole ohne Fehler", konsole.length === 0, konsole.join(" | "));
await browser.close(); server.close();
console.log(`${ok} ok, ${fehler} Fehler`); process.exit(fehler ? 1 : 0);
