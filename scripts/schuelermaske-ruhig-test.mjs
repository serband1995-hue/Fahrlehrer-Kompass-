// W32 (🗣 Serband 28.11.2026): Schülermaske „Überblick“ ruhiger. Prüft: oben nur das Wichtige, drei Klappbereiche (zu beim
// ersten Öffnen, Gerät merkt sich offen/zu), alle bisherigen Knöpfe weiter da, eingeschaltete Zustände oben als Chip.
// Nur erfundene Daten, keine Datenbank. Aufruf: NODE_PATH=$(npm root -g) node scripts/schuelermaske-ruhig-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = process.env.KOMPASS_ROOT || join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try { const p = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const d = await readFile(join(ROOT, p === "/" ? "index.html" : p)); res.writeHead(200, { "Content-Type": TYPES[extname(p)] || "application/octet-stream" }); res.end(d);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium" });
let ok = 0, fehler = 0;
async function pruefe(id, text, fn) {
  let r; try { r = await fn(); } catch (e) { r = "Ausnahme: " + String(e.message || e).split("\n")[0]; }
  if (r === undefined || r === null || r === true || (Array.isArray(r) && !r.length)) { ok++; console.log(`ok  ${id} ${text}`); }
  else { fehler++; console.log(`FEHLER  ${id} ${text}: ${Array.isArray(r) ? r.join(" · ") : r}`); }
}
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, timezoneId: "Europe/Berlin", locale: "de-DE" });
const page = await ctx.newPage();
const js = []; page.on("pageerror", (e) => js.push(e.message)); page.on("dialog", (d) => d.dismiss().catch(() => {}));
await page.clock.setFixedTime(new Date("2026-10-14T10:30:00+02:00"));
await page.route("**/*", (r) => (r.request().url().startsWith(basis) ? r.continue() : r.abort()));
await page.goto(basis + "index.html", { waitUntil: "load", timeout: 20000 });
await page.waitForTimeout(600);
const oeffne = (opts = {}) => page.evaluate((o) => {
  for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
  const leer = async () => ({ data: [], error: null });
  const q = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? undefined : k === "single" || k === "maybeSingle" ? leer : () => q), apply: () => q });
  window.getSupa = () => ({ from: () => q, rpc: leer, auth: { getUser: leer, getSession: leer }, functions: { invoke: leer } });
  ensureAusbildungsplaene(); ensureDB();
  const c = DB.ausbildungsplaene.find((p) => p.standard) || DB.ausbildungsplaene[0];
  const s = { id: "r1", name: "Rita Erfunden", form: "B", created: Date.now(), plan: newPlan(), planId: c.id, planSnapshot: JSON.parse(JSON.stringify(c.stufen)), telefon: "0170 1111111", email: "rita@beispiel.de", geburtsdatum: "2008-01-02", beginn: "09/2026" };
  s.plan.sonder = { ueberland: [], autobahn: [], nacht: [] };
  Object.assign(s, o.extra || {}); ensure(s);
  DB.students = [s];
  DB.lessons = [{ id: "l1", date: "2026-10-13", von: "14:00", bis: "15:30", art: "fahrstunde", sid: "r1", name: "", status: "geplant", note: "", fc: null },
    { id: "l2", date: "2026-10-16", von: "16:00", bis: "17:30", art: "fahrstunde", sid: "r1", name: "", status: "geplant", note: "", fc: null }];
  DB.termine = []; DB.exams = [];
  if (o.klapp !== undefined) localStorage.setItem("serband-akte-klapp", o.klapp);
  _navStack = []; routeDetail("r1");
}, opts).then(() => page.waitForTimeout(350));
const sichtbar = (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.height > 2 && !!e.closest(".akte-klapp:not(.open)") === false; }, sel);

await oeffne({ klapp: "{}" });
await pruefe("R1", "drei Klappbereiche, beim ersten Öffnen zu", async () => {
  const k = await page.evaluate(() => [...document.querySelectorAll("#view .akte-klapp")].map((a) => a.dataset.klapp + ":" + a.classList.contains("open")));
  if (k.join(",") !== "ausbildung:false,empfehlungen:false,daten:false") return `gefunden: ${k.join(",")}`;
});
await pruefe("R2", "oben sichtbar: Ring, Name, Telefon, Stand, Fokus, letzte/nächste Fahrstunde, Teilen/WhatsApp, Bogen/Historie", async () => {
  const f = [];
  for (const s of [".detail-name", 'a.chip[href^="tel:"]', ".akte-blick", "#shareStandBtn", "#waKontaktBtn", '[data-go="profil"]', '[data-go="hist"]', "#editBtn"]) if (!(await sichtbar(s))) f.push(s + " nicht sichtbar");
  const t = await page.evaluate(() => document.querySelector(".akte-blick").textContent.replace(/\s+/g, " "));
  if (!/Letzte Fahrstunde ?13\.10\.26/.test(t)) f.push("letzte Fahrstunde fehlt: " + t);
  if (!/Nächster Termin ?16\.10\.26/.test(t)) f.push("nächster Termin fehlt");
  return f;
});
await pruefe("R3", "Seltenes ist zu (Klasse, Theorie, Sehhilfe, Simulator, E-Mail), aber im DOM vorhanden", async () => {
  const f = [];
  for (const s of ["#dashFormPills", "#dashTheoToggle", "#sehhilfeBtn", "#theoEdit", "#akademieFortschrittSlot"]) {
    const r = await page.evaluate((s) => { const e = document.querySelector(s); return e ? !!e.closest(".akte-klapp:not(.open)") : null; }, s);
    if (r === null) f.push(s + " fehlt"); else if (!r) f.push(s + " nicht eingeklappt");
  }
  return f;
});
await pruefe("R4", "Ausbildungsstand steht nicht mehr doppelt in einer Mini-Übersicht", async () => {
  const n = await page.evaluate(() => [...document.querySelectorAll("#view .mini-dash-row")].filter((r) => /Ausbildungsstand/.test(r.textContent)).length);
  if (n) return `${n} Zeile(n) „Ausbildungsstand“`;
});
await pruefe("R5", "Tippen öffnet „Ausbildung“, Gerät merkt es sich nach Neuaufbau", async () => {
  await page.click('#view .akte-klapp[data-klapp="ausbildung"] > .acc-h'); await page.waitForTimeout(400);
  if (!(await page.evaluate(() => document.querySelector('[data-klapp="ausbildung"]').classList.contains("open")))) return "nicht offen";
  if ((await page.getAttribute('[data-klapp="ausbildung"] > .acc-h', "aria-expanded")) !== "true") return "aria-expanded nicht true";
  await page.evaluate(() => routeDetail("r1")); await page.waitForTimeout(300);
  if (!(await page.evaluate(() => document.querySelector('[data-klapp="ausbildung"]').classList.contains("open")))) return "nach Neuaufbau wieder zu";
  await page.click("#sehhilfeBtn"); await page.waitForTimeout(400);
});
await pruefe("R6", "Sehhilfe an → Chip oben im Kopf, Bereich bleibt offen", async () => {
  const r = await page.evaluate(() => ({ chip: !!document.querySelector('.detail-line [data-akte-zustand="sehhilfe"]'), daten: DB.students[0].sehhilfe, offen: document.querySelector('[data-klapp="ausbildung"]').classList.contains("open") }));
  if (!r.daten) return "Sehhilfe nicht gespeichert"; if (!r.chip) return "kein Chip oben"; if (!r.offen) return "Bereich zu";
});
await pruefe("R7", "Prüfungsreif, Pausiert und Umschreiber erscheinen oben als Chip", async () => {
  await oeffne({ extra: { pruefungsreifManuell: true, theorieWait: "2026-10-01T08:00:00Z", umschreiber: true } });
  const r = await page.evaluate(() => [...document.querySelectorAll(".detail-line [data-akte-zustand]")].map((c) => c.dataset.akteZustand).join(","));
  if (!/pruefungsreif/.test(r) || !/pausiert/.test(r) || !/umschreiber/.test(r)) return "gefunden: " + r;
});
await pruefe("R7b", "Zustands-Chips oben lesbar (hell und dunkel, Kontrast ≥ 4,5:1)", async () => {
  const f = [];
  for (const th of ["light", "dark"]) {
    await page.evaluate((th) => { localStorage.setItem(THEME_KEY, th); applyTheme(); routeDetail("r1"); }, th); await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const rgb = (c) => (c.match(/[\d.]+/g) || []).slice(0, 4).map(Number);
      const lum = ([r, g, b]) => { const k = [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]; };
      const grund = (e) => { for (let x = e; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c.length === 3 || (c[3] ?? 1) > 0.5) return c; } return [255, 255, 255]; };
      return [...document.querySelectorAll(".detail-line [data-akte-zustand]")].map((c) => { const a = lum(rgb(getComputedStyle(c).color)), b = lum(grund(c)); return [c.dataset.akteZustand, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)]; });
    });
    if (r.length < 3) f.push(`${th}: nur ${r.length} Chips`);
    r.forEach(([k, v]) => { if (v < 4.5) f.push(`${th} ${k}: ${v.toFixed(2)}:1`); });
  }
  await page.evaluate(() => { localStorage.setItem(THEME_KEY, "light"); applyTheme(); routeDetail("r1"); }); await page.waitForTimeout(300);
  return f;
});
await pruefe("R8", "zuklappen merkt sich auch", async () => {
  await page.click('#view .akte-klapp[data-klapp="ausbildung"] > .acc-h'); await page.waitForTimeout(300);
  const st = await page.evaluate(() => localStorage.getItem("serband-akte-klapp"));
  if (/ausbildung/.test(st)) return "noch gemerkt: " + st;
});
await pruefe("R9", "kaputter Speicher-Eintrag: Akte öffnet trotzdem, alles zu", async () => {
  await oeffne({ klapp: "{kaputt" });
  const n = await page.evaluate(() => document.querySelectorAll("#view .akte-klapp.open").length);
  if (n) return n + " offen";
});
await pruefe("R10", "keine JS-Fehler", async () => js);
await browser.close(); server.close();
console.log(`${ok} ok, ${fehler} Fehler`);
process.exit(fehler ? 1 : 0);
