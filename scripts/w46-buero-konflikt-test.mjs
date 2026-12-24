// W46 (Fund 4): Büro-Termin-Fenster überschreibt keinen Termin still, den die App oder ein anderer Büro-PC inzwischen geändert hat.
// Attrappen statt Datenbank, nichts geht ins Netz.
// Aufruf:  NODE_PATH=$(npm root -g) node scripts/w46-buero-konflikt-test.mjs
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { bauDaten } = require("../buero-vorfuehrung.js");
const { chromium } = require("playwright");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png" };
const HEUTE = new Date().toISOString().slice(0, 10);
const server = createServer(async (req, res) => {
  try {
    const pfad = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    const datei = await readFile(join(ROOT, pfad === "/" ? "buero.html" : pfad));
    res.writeHead(200, { "Content-Type": TYPES[extname(pfad)] || "application/octet-stream" });
    res.end(datei);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const basis = `http://127.0.0.1:${server.address().port}/`;
const fake = await readFile(join(ROOT, "buero-vorfuehrung.js"), "utf8");
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let rot = 0, gruen = 0;
const pruefe = (bed, text) => { if (bed) { gruen++; console.log("GRÜN  " + text); } else { rot++; console.log("ROT   " + text); } };
const ALT = "2026-01-01T08:00:00.000Z", NEU = "2026-01-02T09:00:00.000Z";

// mitStempel=false: alte Daten ohne aktualisiert_am
async function lauf(titel, { mitStempel = true, zwischen }) {
  const daten = bauDaten(HEUTE);
  const session = { user: { id: "ad-1", email: "ad-1@example.org" } };
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript(([d, s]) => { window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: s }; }, [daten, session]);
  await page.goto(basis + "buero.html#kalender");
  await page.waitForTimeout(600);
  // ein künftiger, nicht unterschriebener Fahrstunden-Termin; Stempel setzen oder entfernen
  const id = await page.evaluate(([heute, mit, alt]) => {
    const t = S.termine.find((x) => x.art === "fahrstunde" && x.datum > heute && !(x.payload || {}).signed && x.fahrzeug);
    const roh = window.__FAKE.tabellen.kalender_termine.find((x) => x.id === t.id);
    if (mit) { t.aktualisiert_am = alt; roh.aktualisiert_am = alt; } else { delete t.aktualisiert_am; delete roh.aktualisiert_am; }
    return t.id;
  }, [HEUTE, mitStempel, ALT]);
  const zeile = () => page.evaluate((i) => JSON.parse(JSON.stringify(window.__FAKE.tabellen.kalender_termine.find((x) => x.id === i) || null)), id);
  const vorher = await zeile();
  await page.evaluate((i) => terminDialog(i), id);
  await page.waitForTimeout(300);
  await page.selectOption("dialog[open] select[name=fahrzeug]", "");
  if (zwischen) await page.evaluate(zwischen, [id, NEU]);
  await page.locator("dialog[open]").last().locator("footer button[value=ok]").click();
  await page.waitForTimeout(700);
  const nachher = await zeile();
  const toast = await page.evaluate(() => [...document.querySelectorAll("#toast, dialog[open] .fehler, dialog[open] .toast")].map((t) => t.textContent).join(" | "));
  const offen = await page.locator("dialog[open]").count();
  // Richter W46 B3: nach der Meldung schließen und neu öffnen – zeigt den neuen Stand, Speichern klappt
  let neuOffen = null;
  if (offen) {
    await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); });
    await page.evaluate((i) => terminDialog(i), id); await page.waitForTimeout(300);
    const vonFeld = await page.evaluate(() => { const e = document.querySelector("dialog[open] [name=von]"); return e ? e.value : null; });
    await page.locator("dialog[open]").last().locator("footer button[value=ok]").click(); await page.waitForTimeout(700);
    const t2 = await page.evaluate(() => [...document.querySelectorAll("#toast")].map((t) => t.textContent).join(" | "));
    neuOffen = { von: vonFeld, toast: t2, offen: await page.locator("dialog[open]").count() };
  }
  await ctx.close();
  return { vorher, nachher, toast, offen, neuOffen };
}

// 1) Konflikt: die App hat den Termin inzwischen geändert (neues aktualisiert_am, anderes Fahrzeug bleibt)
{
  const r = await lauf("Konflikt", { zwischen: ([i, neu]) => { const z = window.__FAKE.tabellen.kalender_termine.find((x) => x.id === i); z.aktualisiert_am = neu; z.von = "07:05"; z.bis = "08:35"; } });
  pruefe(r.nachher.von === "07:05" && r.nachher.aktualisiert_am === NEU && r.nachher.fahrzeug === r.vorher.fahrzeug, "Konflikt: Zeile der App bleibt unverändert (von " + r.nachher.von + ", Fahrzeug " + r.nachher.fahrzeug + ")");
  pruefe(/inzwischen geändert/.test(r.toast), "Konflikt: Meldung „Dieser Termin wurde inzwischen geändert …“ (" + r.toast.slice(0, 80) + ")");
  pruefe(r.offen > 0, "Konflikt: Fenster bleibt offen");
  pruefe(r.neuOffen && r.neuOffen.von === "07:05" && r.neuOffen.offen === 0, "Konflikt: neu geöffnet zeigt den neuen Stand und speichert (" + JSON.stringify(r.neuOffen) + ")");
}
// 2) Normalfall: nichts dazwischen, speichert
{
  const r = await lauf("Normal", {});
  pruefe(r.nachher.fahrzeug === null && r.nachher.aktualisiert_am !== ALT, "Normalfall: gespeichert (Fahrzeug " + r.nachher.fahrzeug + ", Stempel neu)");
  pruefe(r.offen === 0, "Normalfall: Fenster schließt");
}
// 3) Alte Daten ohne aktualisiert_am: wie bisher speichern
{
  const r = await lauf("Ohne Stempel", { mitStempel: false });
  pruefe(r.nachher.fahrzeug === null && r.offen === 0, "Ohne aktualisiert_am: speichert wie bisher");
}
// 4) Zeile inzwischen weg: bisherige Meldung
{
  const r = await lauf("Zeile weg", { zwischen: ([i]) => { const t = window.__FAKE.tabellen.kalender_termine; t.splice(t.findIndex((x) => x.id === i), 1); } });
  pruefe(/Nicht gespeichert/.test(r.toast) && !/inzwischen geändert/.test(r.toast), "Zeile weg: bisherige Meldung „Nicht gespeichert …“ (" + r.toast.slice(0, 60) + ")");
}
// 5) Prüfer Büro: eine andere Büro-Aktion hat nur die Zeit verschoben (Inhalt gleich) – kein falscher Konflikt, speichert
{
  const r = await lauf("Nur Zeit", { zwischen: ([i, neu]) => { const z = window.__FAKE.tabellen.kalender_termine.find((x) => x.id === i); z.aktualisiert_am = neu; } });
  pruefe(r.nachher.fahrzeug === null && r.offen === 0 && !/inzwischen geändert/.test(r.toast), "Nur Zeit geändert: gespeichert, keine Konflikt-Meldung (" + r.toast.slice(0, 60) + ")");
}
// 6) Ausfall verschoben (23.12.2026): der alte Termin bleibt unverändert „nicht erschienen“, die neue Zeit ist ein neuer, geplanter Termin ohne Vermerk
{
  const daten = bauDaten(HEUTE), ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } }), page = await ctx.newPage(), konsole = [];
  page.on("pageerror", (e) => konsole.push(e.message));
  await page.route("**/vendor/supabase-js-*.js", (r) => r.fulfill({ contentType: "text/javascript", body: fake }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.addInitScript(([d, s]) => { window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: s }; }, [daten, { user: { id: "ad-1", email: "ad-1@example.org" } }]);
  await page.goto(basis + "buero.html#kalender"); await page.waitForTimeout(600);
  const stand = (status, notizNur, neueZeit = ["20:00", "21:30"]) => page.evaluate(async ([heute, status, notizNur, neueZeit]) => {
    const alle = window.__FAKE.tabellen.kalender_termine, t = S.termine.find((x) => x.art === "fahrstunde" && x.datum > heute && x.schueler_id && !(x.payload || {}).status && x.von < "19:00"), roh = alle.find((x) => x.id === t.id);
    for (const z of [t, roh]) { z.status = status; z.payload = status === "geplant" ? {} : { status, noshow: "2", srcSonder: "x:autobahn:0" }; }
    const vorher = JSON.stringify(roh), ids = new Set(alle.map((x) => x.id)), warte = (ms) => new Promise((r) => setTimeout(r, ms));
    terminDialog(t.id); await warte(250);
    const dlg = [...document.querySelectorAll("dialog[open]")].pop(), hinweis = !!dlg.querySelector("[data-ausfall-hinweis]");
    if (!notizNur) { dlg.querySelector("[name=von]").value = neueZeit[0]; dlg.querySelector("[name=bis]").value = neueZeit[1]; }
    dlg.querySelector("footer button[value=ok]").click(); await warte(500);
    const neu = alle.filter((x) => !ids.has(x.id)), jetzt = alle.find((x) => x.id === t.id);
    const erg = { hinweis, altGleich: JSON.stringify(jetzt) === vorher, altVon: jetzt.von, altStatus: jetzt.status, neu: neu.map((n) => [n.von, n.bis, n.status, n.schueler_id === jetzt.schueler_id, n.fahrlehrer_id === jetzt.fahrlehrer_id, n.datum === jetzt.datum, JSON.stringify(n.payload)].join(" ")).join(" | "),
      ausfaelle: KR.fcAusfall(S.termine.filter((x) => x.schueler_id === jetzt.schueler_id && [t.id, ...neu.map((n) => n.id)].includes(x.id)).map(bkTerminFuerZaehler)).length, offen: document.querySelectorAll("dialog[open]").length, toast: (document.querySelector("#toast") || {}).textContent || "" };
    document.querySelectorAll("dialog[open]").forEach((d) => d.close()); return erg;
  }, [HEUTE, status, notizNur, neueZeit]);
  const a = await stand("nicht erschienen");
  pruefe(a.hinweis && a.altGleich && a.neu === "20:00 21:30 geplant true true true {}" && a.offen === 0, "Ausfall verschoben: alter Termin unverändert, neuer geplant und ohne Vermerk (" + JSON.stringify(a) + ")");
  pruefe(a.ausfaelle === 1 && /Neuer Termin angelegt/.test(a.toast), "Ausfall verschoben: nur einmal berechnet, Meldung nennt den neuen Termin");
  const b = await stand("nicht erschienen", true);
  pruefe(b.neu === "" && b.altStatus === "nicht erschienen", "Ausfall ohne neue Zeit gespeichert: kein neuer Termin");
  const c = await stand("geplant", false, ["22:00", "23:00"]); // 20:00 ist seit oben belegt (Überschneidungs-Frage)
  pruefe(!c.hinweis && c.neu === "" && c.altVon === "22:00", "Normaler Termin verschoben: wie bisher derselbe Termin (" + JSON.stringify(c) + ")");
  pruefe(!konsole.length, "Ausfall verschieben: keine JS-Fehler " + konsole.join(" / "));
  await ctx.close();
}
await browser.close(); server.close();
console.log(`\n${gruen} grün, ${rot} rot`);
process.exit(rot ? 1 : 0);
