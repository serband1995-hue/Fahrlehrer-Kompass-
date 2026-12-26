// Gebietskarte – Test des Rechenkerns (Bauvertrag B, K1 bis K15 und Schild nachtragen). Nur Node, ohne Browser.
// Alle Orte sind erfunden (mitten im Atlantik), alle Namen „Muster …“.
// Aufruf:  node scripts/strecken-gebiet-kern-test.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const SK = require(join(ROOT, "strecken-kern.js"));
const GK = require(join(ROOT, "strecken-gebiet-kern.js"));
let gut = 0, bad = 0;
const pruefe = (n, bed, info) => { if (bed) { gut++; console.log("ok  " + n); } else { bad++; console.log("FEHLER  " + n + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 400) : "")); } };

/* ---------- Helfer ---------- */
const RAD = Math.PI / 180, M = 6371008.8 * RAD, LA0 = 50, LO0 = -20;
const G = (x, y) => [LA0 + y / M, LO0 + x / (M * Math.cos(LA0 * RAD))]; // Meter → [lat, lon]
const linieXY = (von, bis, schritt = 10) => {
  const n = Math.max(1, Math.ceil(Math.hypot(bis[0] - von[0], bis[1] - von[1]) / schritt)), aus = [];
  for (let i = 0; i <= n; i++) aus.push([von[0] + ((bis[0] - von[0]) * i) / n, von[1] + ((bis[1] - von[1]) * i) / n]);
  return aus;
};
const weg = (...ecken) => ecken.slice(1).flatMap((e, i) => linieXY(ecken[i], e).slice(i ? 1 : 0));
let nummer = 0;
const mk = (typ, x, y, mehr) => { const [lat, lon] = G(x, y); return Object.assign({ typ, lat, lon, m: 0 }, mehr); };
const strecke = (xy, marken, mehr) => { nummer++; return Object.assign({ id: "s" + String(nummer).padStart(3, "0"), name: "Muster " + nummer, punkte: xy.map((p) => G(p[0], p[1])), markierungen: marken || [] }, mehr); };
const nord = (x, marken, mehr) => strecke(weg([x, -200], [x, 200]), marken, mehr);
const sued = (x, marken, mehr) => strecke(weg([x, 200], [x, -200]), marken, mehr);
const stellenVon = (strecken) => GK.stellen(GK.bauen(strecken).marken);
const form = (st) => st.map((q) => ({ id: q.id, typ: q.typ, x: +q.x.toFixed(6), y: +q.y.toFixed(6), r: q.richtung, n: q.strecken, e: q.eintraege.map((e) => e.sid + "/" + e.nr) }));
const gform = (gr) => gr.map((g) => ({ x: +g.x.toFixed(6), y: +g.y.toFixed(6), reihe: g.reihe, s: g.stellen.map((q) => q.id) }));
const frieren = (o) => { if (o && typeof o === "object") { Object.values(o).forEach(frieren); Object.freeze(o); } return o; };
let saat = 7;
const zufall = () => ((saat = (saat * 48271) % 2147483647) / 2147483647);
const stelle = (id, x, y, typ = "stopp") => ({ id, typ, x, y, lat: y, lon: x, richtung: null, eintraege: [{ sid: id }], strecken: 1 });

/* ===== K0 Modul ===== */
{
  const quelle = readFileSync(join(ROOT, "strecken-gebiet-kern.js"), "utf8");
  const ohne = { }; ohne.window = ohne; vm.runInNewContext(quelle, ohne);
  const mit = { SK }; mit.window = mit; vm.runInNewContext(quelle, mit);
  pruefe("K0 Browser: ohne SK kein GK, mit SK gibt es window.GK", ohne.GK === undefined && typeof mit.GK?.bauen === "function");
}

/* ===== K1 Ebene ===== */
{
  const b = GK.bauen([strecke([[-10000, -10000], [10000, 10000]])]);
  let max = 0;
  for (const p of [G(-10000, -10000), G(10000, 10000), G(3456, -7890), G(0, 0)]) max = Math.max(max, SK.abstand(p, b.ebene.von(b.ebene.zu(p))));
  pruefe("K1 ebene hin und zurück unter 1 m bei 20 km Breite", max < 1, max);
  const o = b.ebene.zu(G(0, 0)), n = b.ebene.zu(G(0, 100)), r = b.ebene.zu(G(100, 0));
  pruefe("K1 Norden ist oben (y), Osten rechts (x), in Metern", Math.abs(n[1] - o[1] - 100) < 0.5 && Math.abs(n[0] - o[0]) < 0.5 && Math.abs(r[0] - o[0] - 100) < 0.5 && Math.abs(r[1] - o[1]) < 0.5, [o, n, r]);
  pruefe("K1 c = Meter vom Start, punkte in Grad, box in Metern", Math.abs(b.linien[0].c[1] - 28284) < 30 && b.linien[0].punkte[0][0] < 90 && Math.abs(b.linien[0].box.maxX - b.linien[0].box.minX - 20000) < 30, b.linien[0].c);
}

/* ===== K2 Fahrtrichtung ===== */
const richtungen = (xy, marke) => GK.bauen([strecke(xy, [marke])]).marken[0].richtung;
{
  pruefe("K2 gerade nach Norden 0°", richtungen(weg([0, 0], [0, 200]), mk("stopp", 0, 100)) === 0);
  pruefe("K2 gerade nach Osten 90°", richtungen(weg([0, 0], [200, 0]), mk("stopp", 100, 0)) === 90);
  const links = richtungen(weg([0, -100], [0, 0], [-100, 0]), mk("stopp", 0, 0));
  const rechts = richtungen(weg([0, -100], [0, 0], [100, 0]), mk("stopp", 0, 0));
  pruefe("K2 Stopp an der Ecke: links und rechts abbiegen, gleiche Anfahrt", links === 0 && rechts === 0, [links, rechts]);
  pruefe("K2 Marke kurz vor der Ecke, innen versetzt: Anfahrt bleibt", richtungen(weg([0, -100], [0, 0], [100, 0]), mk("stopp", 5, -5)) === 0);
  pruefe("K2 zwischen weit entfernten Linienpunkten gerechnet", richtungen([[0, 0], [0, 500]], mk("stopp", 0, 250)) === 0);
  const hz = richtungen(weg([0, -100], [0, 100], [0, -100]), mk("stopp", 0, 0));
  pruefe("K2 hin und zurück durch dieselbe Straße: null", hz === null, hz);
  const hz2 = richtungen(weg([0, -100], [0, 100], [8, 100], [8, -100]), mk("stopp", 4, 0));
  pruefe("K2 Gegenfahrbahn 8 m daneben: null", hz2 === null, hz2);
  const zweimal = richtungen(weg([0, -100], [0, 100], [200, 100], [200, -150], [0, -150], [0, 100]), mk("stopp", 0, 0));
  pruefe("K2 zweimal in derselben Richtung vorbei: klar", zweimal === 0, zweimal);
  pruefe("K2 Marke am ersten Punkt: gültig (30 m danach)", richtungen(weg([0, 0], [200, 0]), mk("stopp", 0, 0)) === 90);
  pruefe("K2 Marke 39 m neben der Linie: gültig", richtungen(weg([0, 0], [0, 200]), mk("stopp", 39, 100)) === 0);
  pruefe("K2 Marke 41 m neben der Linie: null", richtungen(weg([0, 0], [0, 200]), mk("stopp", 41, 100)) === null);
  // Querstraße: Ein Linienpunkt der Querstraße ist der nächste, die Linie selbst läuft weiter als 40 m daran vorbei
  const quer = [[0, -200], [0, 300], [300, 300], [300, 100], [95, 100]];
  const q = richtungen(quer, mk("stopp", 50, 100));
  pruefe("K2 Querstraße mit nächstem Linienpunkt, Linie 45 m weg: null", q === null, q);
}

/* ===== K3 bis K7 Zusammenfassen ===== */
{
  const st = stellenVon([nord(0, [mk("stopp", 0, 0, { notiz: "Muster A" })]), nord(0, [mk("stopp", 0, 20, { notiz: "Muster B" })])]);
  pruefe("K3 dasselbe Stopp aus zwei Strecken: eine Stelle, 2 Strecken, beide Notizen", st.length === 1 && st[0].strecken === 2 && st[0].eintraege.map((e) => e.notiz).sort().join() === "Muster A,Muster B", form(st));
  const soll = G(0, 10);
  pruefe("K3 gezeigt wird die Mitte, id aus erstem Eintrag", SK.abstand([st[0].lat, st[0].lon], soll) < 0.1 && st[0].id === st[0].eintraege[0].sid + ":0", [st[0].id, st[0].lat]);
  const paar = (typ, d) => stellenVon([nord(0, [mk(typ, 0, 0)]), nord(0, [mk(typ, 0, d)])]).length;
  pruefe("K3 34 m eine, 36 m zwei", paar("stopp", 34) === 1 && paar("stopp", 36) === 2);
  pruefe("K3 Zebrastreifen: 19 m eine, 21 m zwei", paar("zebrastreifen", 19) === 1 && paar("zebrastreifen", 21) === 2);
  pruefe("K3 Kreisverkehr: 49 m eine, 51 m zwei", paar("kreisverkehr", 49) === 1 && paar("kreisverkehr", 51) === 2);
}
{
  const gegen = (typ) => stellenVon([nord(0, [mk(typ, 0, 0)]), sued(0, [mk(typ, 0, 5)])]);
  pruefe("K4 Stopp aus Norden und Süden: zwei Stellen", gegen("stopp").length === 2);
  pruefe("K4 Ampel aus Gegenrichtung: eine, richtung null", gegen("ampel").length === 1 && gegen("ampel")[0].richtung === null);
  for (const t of ["rechts_vor_links", "zebrastreifen", "kreisverkehr", "baustelle", "gefahr"]) pruefe("K4 Richtung egal bei " + t, gegen(t).length === 1);
  const schraeg = (grad) => strecke(weg([-200 * Math.sin(grad * RAD), -200 * Math.cos(grad * RAD)], [200 * Math.sin(grad * RAD), 200 * Math.cos(grad * RAD)]), [mk("stopp", 0, 0)]);
  const n = (a, b) => stellenVon([schraeg(a), schraeg(b)]).length;
  pruefe("K4 59° eine, 61° zwei", n(0, 59) === 1 && n(0, 61) === 2, [n(0, 59), n(0, 61)]);
  pruefe("K4 über Norden hinweg: 350° und 20° eine, 320° und 30° zwei", n(350, 20) === 1 && n(320, 30) === 2);
}
{
  const st = stellenVon([0, 30, 60].map((y) => nord(0, [mk("stopp", 0, y)])));
  pruefe("K5 Kette 0, 30, 60 m: zwei Stellen", st.length === 2 && st.map((q) => q.eintraege.length).sort().join() === "1,2", form(st));
}
{
  // „Unklar“ = die Linie liegt weiter als 40 m weg
  const unklar = (x, y, notiz) => strecke(weg([x + 200, y - 100], [x + 200, y + 100]), [mk("stopp", x, y, { notiz })]);
  const eins = stellenVon([nord(0, [mk("stopp", 0, 0)]), unklar(5, 0, "u1")]);
  pruefe("K6 ein passender Nachbar: dorthin", eins.length === 1 && eins[0].strecken === 2 && eins[0].richtung === 0, form(eins));
  const allein = stellenVon([unklar(0, 0, "u1")]);
  pruefe("K6 ohne Nachbarn eigene Stelle mit richtung null", allein.length === 1 && allein[0].richtung === null);
  const beide = stellenVon([nord(0, [mk("stopp", 0, 0)]), sued(0, [mk("stopp", 0, 0)]), unklar(5, 0, "u1")]);
  pruefe("K6 Nachbarn aus Norden und Süden: eigene Stelle, die anderen unverändert", beide.length === 3 && beide.filter((q) => q.richtung === null).length === 1 && beide.every((q) => q.eintraege.length === 1), form(beide));
  const vier = stellenVon([nord(0, [mk("stopp", 0, 0)]), sued(0, [mk("stopp", 0, 0)]), unklar(5, 0, "u1"), unklar(6, 0, "u2")]);
  pruefe("K6 zweiter unklarer Eintrag kommt zur eigenen Stelle, nicht in eine vierte", vier.length === 3 && vier.find((q) => q.richtung === null).eintraege.length === 2, form(vier));
  const einig = stellenVon([nord(0, [mk("stopp", 0, -20)]), nord(0, [mk("stopp", 0, 20)]), unklar(0, 8, "u")]);
  pruefe("K6 zwei klare in gleiche Richtung: zur nächsten", einig.length === 2 && einig.find((q) => q.eintraege.length === 2).eintraege[0].y > einig.find((q) => q.eintraege.length === 1).eintraege[0].y, form(einig));
}
{
  const not = stellenVon([nord(0, [mk("notiz", 0, 0, { notiz: "a" })]), nord(0, [mk("notiz", 0, 0, { notiz: "b" })])]);
  pruefe("K7 zwei Notizen am selben Ort bleiben zwei", not.length === 2);
  const unb = stellenVon([nord(0, [mk("neu_2030", 0, 0), mk("neu_2031", 0, 0)]), nord(0, [mk("neu_2030", 0, 3)])]);
  pruefe("K7 unbekannter Typ bleibt, nur mit genau gleichem zusammen", unb.length === 2 && unb.map((q) => q.typ).join() === "neu_2030,neu_2031" && unb[0].eintraege.length === 2, form(unb));
  const selbst = stellenVon([nord(0, [mk("stopp", 0, 0), mk("stopp", 0, 8)])]);
  pruefe("K7 zweimal in derselben Strecke: strecken 1, zwei Einträge", selbst.length === 1 && selbst[0].strecken === 1 && selbst[0].eintraege.length === 2);
}

/* ===== K8 Reihenfolge und Unveränderlichkeit ===== */
{
  const viele = [];
  const typen = ["stopp", "ampel", "zebrastreifen", "vorfahrt_achten", "notiz", "kreisverkehr"];
  for (let i = 0; i < 25; i++) {
    const x = Math.round(zufall() * 300), y = Math.round(zufall() * 300);
    const xy = i % 2 ? weg([x, y - 100], [x, y + 100]) : weg([x - 100, y], [x + 100, y]);
    const marken = [];
    for (let j = 0; j < 5; j++) marken.push(mk(typen[Math.floor(zufall() * typen.length)], x + zufall() * 100 - 50, y + zufall() * 100 - 50, { notiz: "n" + j }));
    viele.push(strecke(xy, marken));
  }
  const kopie = JSON.stringify(viele);
  frieren(viele);
  const b = GK.bauen(viele), st = GK.stellen(b.marken);
  const soll = JSON.stringify(form(st)), gsoll = JSON.stringify([0.1, 0.5, 1.5].map((s) => gform(GK.gruppen(st, s))));
  let gleich = true;
  for (let n = 0; n < 20; n++) {
    const misch = viele.map((s) => [zufall(), s]).sort((a, z) => a[0] - z[0]).map((p) => p[1]);
    const st2 = stellenVon(frieren(misch));
    const umgekehrt = frieren(st2.slice().reverse());
    if (JSON.stringify(form(st2)) !== soll || JSON.stringify([0.1, 0.5, 1.5].map((s) => gform(GK.gruppen(umgekehrt, s)))) !== gsoll) gleich = false;
  }
  pruefe("K8 20-mal gemischt: gleiche Stellen und gleiche Gruppen", gleich && st.length > 10, st.length);
  let geworfen = null;
  try { frieren(b.marken); frieren(st); GK.stellen(b.marken); GK.gruppen(st, 1.5); GK.anfang(st, frieren(b.grenzen), 328, 310); GK.treffer(GK.gruppen(st, 1), frieren(b.linien), frieren({ x: 0, y: 0, s: 1 }), 10, 10, 300, 300); } catch (e) { geworfen = e.message; }
  pruefe("K8 eingefrorene Eingaben, danach unverändert", !geworfen && JSON.stringify(viele) === kopie, geworfen);
}

/* ===== K9 vorbei ===== */
{
  const bs = (...bis) => ({ typ: "baustelle", eintraege: bis.map((b) => ({ bis: b })) });
  const heute = "2026-12-26";
  pruefe("K9 gestern vorbei", GK.vorbei(bs("2026-12-25"), heute) === true);
  pruefe("K9 heute gilt noch", GK.vorbei(bs("2026-12-26"), heute) === false);
  pruefe("K9 ohne Datum nichts behaupten", GK.vorbei(bs(""), heute) === false && GK.vorbei(bs("2026-01-01", ""), heute) === false);
  pruefe("K9 eine alte plus eine gültige: nein", GK.vorbei(bs("2026-01-01", "2027-01-31"), heute) === false);
  pruefe("K9 nur bei Baustellen", GK.vorbei({ typ: "stopp", eintraege: [{ bis: "2020-01-01" }] }, heute) === false);
}

/* ===== K10 Gruppen ===== */
{
  const st = [];
  for (let i = 0; i < 300; i++) st.push(stelle("z" + i, zufall() * 4000, zufall() * 4000, ["stopp", "ampel", "kinder"][i % 3]));
  let summe = true, abstand = true;
  for (const s of [0.01, 0.05, 0.1, 0.3, 0.7, 1, 1.5]) {
    const gr = GK.gruppen(st, s);
    if (gr.reduce((n, g) => n + g.stellen.length, 0) !== st.length) summe = false;
    for (let i = 0; i < gr.length; i++) for (let j = i + 1; j < gr.length; j++) if (Math.hypot(gr[i].x - gr[j].x, gr[i].y - gr[j].y) * s < 44 - 1e-6) abstand = false;
    for (const g of gr) if (g.stellen.some((q) => q.x < g.box.minX || q.x > g.box.maxX || q.y < g.box.minY || q.y > g.box.maxY)) summe = false;
    const nurStopp = st.filter((q) => q.typ === "stopp");
    if (GK.gruppen(nurStopp, s).reduce((n, g) => n + g.stellen.length, 0) !== 100) summe = false;
  }
  pruefe("K10 Summe stimmt auf jeder Stufe, auch gefiltert", summe);
  pruefe("K10 zwei Zeichen liegen nie näher als 44 Pixel", abstand);
  pruefe("K10 über 35 m getrennt bei 1,5", GK.gruppen([stelle("a", 0, 0), stelle("b", 36, 0)], 1.5).length === 2);
  pruefe("K10 Verschieben ändert keine Gruppe (nur stellen und s)", GK.gruppen.length === 2 && JSON.stringify(gform(GK.gruppen(st, 0.3))) === JSON.stringify(gform(GK.gruppen(st, 0.3))));
  const zwei = [stelle("a", 0, 0), stelle("b", 10, 0, "zebrastreifen")], drei = [...zwei, stelle("c", 5, 8, "ampel")], vier = [...drei, stelle("d", 2, 2)];
  const r = (l, s = 1.5) => GK.gruppen(l, s);
  pruefe("K10 reihe: 2 und 3 Stellen im Abstand 10 m bei 1,5", r(zwei).length === 1 && r(zwei)[0].reihe === true && r(drei).length === 1 && r(drei)[0].reihe === true);
  pruefe("K10 reihe liegt in der Mitte", Math.abs(r(zwei)[0].x - 5) < 1e-9, r(zwei)[0].x);
  pruefe("K10 nein bei 4 Stellen und bei kleinerer Stufe", r(vier)[0].reihe === false && r(zwei, 1.4)[0].reihe === false);
  pruefe("K10 nein bei Gruppe unter 80 Pixel daneben", r([...zwei, stelle("e", 55, 0)]).find((g) => g.stellen.length === 2).reihe === false);
  pruefe("K10 ja bei Gruppe über 80 Pixel daneben", r([...zwei, stelle("e", 62, 0)]).find((g) => g.stellen.length === 2).reihe === true);
  pruefe("K10 leer und s = 0 stürzen nicht ab", GK.gruppen([], 1).length === 0 && GK.gruppen(zwei, 0).length === 0);
}

/* ===== K11 Ausschnitt ===== */
const px = (a, X, Y, w, h) => [w / 2 + (X - a.x) * a.s, h / 2 - (Y - a.y) * a.s];
const grenze = (minX, minY, maxX, maxY, strecken = 1) => ({ minX, minY, maxX, maxY, strecken });
const ecken = (g) => [[g.minX, g.minY], [g.minX, g.maxY], [g.maxX, g.minY], [g.maxX, g.maxY]];
const imNutz = (a, g, w, h) => { const r = GK.rand(h); return ecken(g).every(([X, Y]) => { const [x, y] = px(a, X, Y, w, h); return x >= r.links - 0.01 && x <= w - r.rechts + 0.01 && y >= r.oben - 0.01 && y <= h - r.unten + 0.01; }); };
const gleichA = (a, b) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6 && Math.abs(a.s - b.s) < 1e-12;
{
  const quadrat = grenze(-2500, -2500, 2500, 2500);
  pruefe("K11 alles sichtbar bei 328×310 und 380×210", imNutz(GK.passend(quadrat, 328, 310), quadrat, 328, 310) && imNutz(GK.passend(quadrat, 380, 210), quadrat, 380, 210));
  pruefe("K11 Höhe 279 und 280 nehmen die richtigen Ränder", JSON.stringify(GK.rand(279)) === JSON.stringify({ links: 30, rechts: 104, oben: 30, unten: 30 }) && JSON.stringify(GK.rand(280)) === JSON.stringify({ links: 30, rechts: 30, oben: 56, unten: 56 }));
  const stellen = [-2500, -1000, 0, 1000, 2500].map((v, i) => stelle("q" + i, v, v));
  for (const [w, h] of [[288, 238], [328, 250]]) {
    for (const [n, a] of [["passend", GK.passend(quadrat, w, h)], ["anfang", GK.anfang(stellen, grenze(-2500, -2500, 2500, 2500, 5), w, h)]]) {
      const breit = 5000 * a.s, rechts = px(a, 2500, 0, w, h)[0];
      pruefe(`K11 ${w}×${h} ${n}: mindestens 150 px breit, links der Knopfspalte`, breit >= 150 && rechts <= w - 104 + 0.01 && imNutz(a, quadrat, w, h), [breit, rechts]);
      pruefe(`K11 ${w}×${h} ${n}: begrenzen ändert nichts`, gleichA(GK.begrenzen(a, quadrat, w, h), a), [a, GK.begrenzen(a, quadrat, w, h)]);
    }
    const a = GK.passend(quadrat, w, h);
    pruefe(`K11 ${w}×${h}: Gebietsmitte 37 px links der Kartenmitte`, Math.abs(a.x - 37 / a.s) < 1e-6 && Math.abs(a.y) < 1e-6, a);
  }
  const schmal = grenze(0, -3000, 0, 3000);
  for (const [w, h] of [[288, 238], [640, 210], [328, 310]]) {
    const a = GK.passend(schmal, w, h);
    pruefe(`K11 schmales Nord-Süd-Gebiet ${w}×${h}: begrenzen rückt nichts`, gleichA(GK.begrenzen(a, schmal, w, h), a) && imNutz(a, schmal, w, h), [a, GK.begrenzen(a, schmal, w, h)]);
  }
  // Zoomen
  const a = { x: 100, y: -200, s: 0.3 };
  let fehler = 0;
  for (const [f, qx, qy] of [[2, 10, 20], [0.5, 300, 250], [1.7, 164, 155], [99, 50, 60]]) {
    const b = GK.zoomen(a, f, qx, qy, 328, 310);
    const X = a.x + (qx - 164) / a.s, Y = a.y - (qy - 155) / a.s, [x, y] = px(b, X, Y, 328, 310);
    fehler = Math.max(fehler, Math.hypot(x - qx, y - qy));
  }
  pruefe("K11 Punkt unter dem Finger bleibt beim Zoomen (0,5 px), Obergrenze 1,5", fehler < 0.5 && GK.zoomen(a, 99, 0, 0, 328, 310).s === 1.5, fehler);
  const s = GK.schieben(a, 30, -12);
  pruefe("K11 schieben: Inhalt folgt dem Finger", Math.abs(px(s, a.x, a.y, 328, 310)[0] - 194) < 1e-9 && Math.abs(px(s, a.x, a.y, 328, 310)[1] - 143) < 1e-9);
  const min = GK.passend(quadrat, 288, 238).s;
  const klein = GK.begrenzen({ x: 0, y: 0, s: 0.001 }, quadrat, 288, 238), weit = GK.begrenzen({ x: 99999, y: -99999, s: 9 }, quadrat, 288, 238);
  const mitte = [weit.x - 37 / weit.s, weit.y];
  pruefe("K11 Grenzen: s zwischen passend und 1,5, Mitte der Nutzfläche im Gebiet", klein.s === min && weit.s === 1.5 && Math.abs(mitte[0] - 2500) < 1e-6 && Math.abs(mitte[1] + 2500) < 1e-6, [klein, weit, mitte]);
  pruefe("K11 sichtbar", GK.sichtbar({ x: 0, y: 0, s: 1 }, grenze(-10, -10, 10, 10), 300, 300) && !GK.sichtbar({ x: 0, y: 0, s: 1 }, grenze(200, 0, 210, 10), 300, 300) && GK.sichtbar({ x: 0, y: 0, s: 1 }, grenze(200, 0, 210, 10), 300, 300, 300, 300));
}
{
  // 5 Stadtstrecken mit Schildern plus eine 40-km-Strecke ohne
  const stadt = [[0, 0], [1100, 0], [0, 900], [1100, 900], [550, 450]].map(([x, y]) => strecke(weg([x, y - 150], [x, y + 150]), [mk("stopp", x, y)]));
  const lang = strecke(weg([0, 0], [40000, 0]));
  const b = GK.bauen([...stadt, lang]), st = GK.stellen(b.marken);
  for (const [w, h] of [[328, 310], [288, 238]]) {
    const a = GK.anfang(st, b.grenzen, w, h), r = GK.rand(h);
    const zu = GK.gruppen(st, a.s).filter((g) => { const [x, y] = px(a, g.x, g.y, w, h); return x >= r.links && x <= w - r.rechts && y >= r.oben && y <= h - r.unten; });
    pruefe(`K11 anfang ${w}×${h}: mindestens 3 Gruppen getrennt zu sehen`, zu.length >= 3 && a.s > GK.passend(b.grenzen, w, h).s, [zu.length, a.s]);
    pruefe(`K11 anfang ${w}×${h}: begrenzen ändert nichts`, gleichA(GK.begrenzen(a, b.grenzen, w, h), a));
    pruefe(`K11 anfang ${w}×${h}: mindestens 1000 m in der Nutzfläche`, (h - r.oben - r.unten) / a.s >= 999.9 && (w - r.links - r.rechts) / a.s >= 999.9);
    pruefe(`K11 passend ${w}×${h} zeigt trotzdem alle Linien`, imNutz(GK.passend(b.grenzen, w, h), b.grenzen, w, h));
  }
  pruefe("K11 4 Strecken zählen auch ohne Schilder (Zahl aus grenzen)", b.grenzen.strecken === 6 && b.ohne === 1);
  const drei = GK.bauen([...stadt.slice(0, 2), lang]);
  const funf = [0, 1, 2, 3, 4].map((i) => stelle("f" + i, i * 100, 0));
  pruefe("K11 bei 3 Strecken gleich passend", gleichA(GK.anfang(funf, drei.grenzen, 328, 310), GK.passend(drei.grenzen, 328, 310)));
  pruefe("K11 bei 4 Stellen gleich passend", gleichA(GK.anfang(st.slice(0, 4), b.grenzen, 328, 310), GK.passend(b.grenzen, 328, 310)));
  // Nachtrag 0.3: Gebiet 400 m breit, 5 Stellen: nie weiter weg als „Alles“
  const eng = grenze(0, 0, 400, 400, 5), fs = [0, 1, 2, 3, 4].map((i) => stelle("e" + i, i * 100, i * 100));
  for (const [w, h] of [[328, 310], [288, 238]]) pruefe(`K11 400-m-Gebiet ${w}×${h}: anfang gleich passend`, gleichA(GK.anfang(fs, eng, w, h), GK.passend(eng, w, h)), [GK.anfang(fs, eng, w, h), GK.passend(eng, w, h)]);
  const winzig = GK.bauen([strecke(weg([0, 0], [0, 60]))]);
  const faelle = [winzig.grenzen, grenze(0, 0, 0, 0), grenze(0, -500, 0, 500), null];
  pruefe("K11 60-m-Strecke, ein Punkt, nur Nord-Süd, leer: endliche Werte", faelle.every((g) => [GK.passend(g, 288, 238), GK.anfang(funf, g, 288, 238), GK.begrenzen({ x: 0, y: 0, s: 1 }, g, 288, 238)].every((a) => Number.isFinite(a.x) && Number.isFinite(a.y) && a.s > 0 && a.s <= 1.5)));
}

/* ===== K12 treffer ===== */
{
  const b = GK.bauen([strecke(weg([-200, 0], [200, 0])), strecke(weg([-200, 8], [200, 8])), strecke(weg([-200, 300], [200, 300]))]);
  const [ox, oy] = b.ebene.zu(G(0, 0));
  const a = { x: ox, y: oy, s: 1 }, W = 400, H = 800;
  const g = (x, y, reihe) => ({ x: ox + x, y: oy + y, stellen: [], box: null, reihe: !!reihe });
  const tipp = (gr, X, Y) => GK.treffer(gr, b.linien, a, W / 2 + X, H / 2 - Y, W, H);
  const g1 = g(0, 0), g2 = g(30, 0);
  pruefe("K12 nächste Gruppe gewinnt, vor der Linie", tipp([g1, g2], 22, 0) === g2 && tipp([g1, g2], 5, 0) === g1);
  pruefe("K12 bis 26 Pixel", tipp([g1], 0, 25) === g1 && !tipp([g1], 0, 27)?.stellen);
  const r = g(0, 100, true);
  pruefe("K12 reihe: 42 seitlich, 26 in der Höhe", tipp([r], 41, 100) === r && tipp([r], 43, 100) === null && tipp([r], 0, 127) === null);
  const l = tipp([], 100, 6);
  pruefe("K12 mehrere Linien nach Nähe", Array.isArray(l) && l.length === 2 && l[0] === b.linien[1] && l[1] === b.linien[0], l && l.map((x) => x.name));
  pruefe("K12 Linie bis 14 Pixel", tipp([], 0, 313)?.length === 1 && tipp([], 0, 315) === null);
  pruefe("K12 daneben null", tipp([g1], 0, -150) === null);
}

/* ===== K13 Kaputte Daten ===== */
{
  const gutS = strecke(weg([0, 0], [0, 100]), [mk("stopp", 0, 50)]);
  const kaputt = [null, 5, "x", {}, { id: 1, punkte: null }, { id: 2, punkte: [] }, { id: 3, punkte: "abc" }, { id: 4, punkte: [[NaN, 1], ["1", "2"], null, [99, 0]] }, { id: 5, punkte: [G(0, 0)] },
    { id: 6, punkte: [G(0, 0), [NaN, NaN], null, G(100, 0)], markierungen: null },
    { id: 7, punkte: [G(0, 0), G(50, 0)], markierungen: "nein" },
    { id: 8, punkte: [G(0, 0), G(50, 0)], markierungen: [null, 3, { typ: "stopp" }, { typ: "stopp", lat: NaN, lon: 1 }, { typ: "stopp", lat: "50", lon: "-20" }] }, gutS];
  let b = null, fehler = null;
  try { b = GK.bauen(frieren(kaputt)); GK.stellen(b.marken); } catch (e) { fehler = e.stack; }
  pruefe("K13 kein Absturz", !fehler, fehler);
  pruefe("K13 Rest richtig: 4 Linien, 1 Marke, 3 ohne Schilder", b && b.linien.length === 4 && b.marken.length === 1 && b.ohne === 3 && b.linien[0].punkte.length === 2, b && [b.linien.length, b.marken.length, b.ohne]);
  pruefe("K13 leere Liste und Unsinn: grenzen null", [[], null, undefined, "x"].every((x) => GK.bauen(x).grenzen === null));
  pruefe("K13 stellen und gruppen vertragen Unsinn", GK.stellen(null).length === 0 && GK.stellen([null, {}]).length === 0 && GK.gruppen(null, 1).length === 0);
  const mitMarke = GK.bauen([strecke(weg([0, 0], [0, 100]), [mk("stopp", 500, 50)])]);
  const [x] = mitMarke.ebene.zu(G(500, 50));
  pruefe("K13 grenzen umfasst Linien und Marken", Math.abs(mitMarke.grenzen.maxX - x) < 1e-9);
}

/* ===== K14 liniePx und Zeiten ===== */
{
  const kurvig = [];
  for (let i = 0; i < 500; i++) kurvig.push([i * 10, 40 * Math.sin((i * 10 * 2 * Math.PI) / 1000) + (i % 2 ? 2 : -2)]);
  const b = GK.bauen([strecke(kurvig)]), l = b.linien[0];
  const zuStrecke = (p, q) => { let best = Infinity; for (let i = 0; i < q.length - 1; i++) { const [ax, ay] = q[i], dx = q[i + 1][0] - ax, dy = q[i + 1][1] - ay, t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy)); } return best; };
  let ok = true, grob = 0, schlimm = null;
  for (const s of [0.01, 0.02, 0.05, 0.1, 0.25, 0.4, 0.5, 0.9, 1, 1.5]) {
    const a = { x: 0, y: 0, s }, v = GK.liniePx(l, a, b.ebene).map(([x, y]) => [a.x + x / s, a.y - y / s]), tol = 0.7 / s + 1;
    const hin = Math.max(...l.xy.map((p) => zuStrecke(p, v)));
    let zurueck = 0;
    for (let i = 0; i < v.length - 1; i++) for (let k = 0; k <= 10; k++) zurueck = Math.max(zurueck, zuStrecke([v[i][0] + ((v[i + 1][0] - v[i][0]) * k) / 10, v[i][1] + ((v[i + 1][1] - v[i][1]) * k) / 10], l.xy));
    if (hin > tol || zurueck > tol) { ok = false; schlimm = [s, hin, zurueck, tol]; }
    if (s === 0.02) grob = v.length;
  }
  pruefe("K14 jede Stufe: Original und vereinfachte Linie höchstens Toleranz + 1 m auseinander", ok, schlimm);
  pruefe("K14 grobe Stufe: höchstens 20 % der Punkte", grob > 1 && grob <= 100, grob);
  const echt = SK.vereinfachen;
  let rufe = 0, grad = true;
  SK.vereinfachen = (p, t) => { rufe++; if (p.some((q) => Math.abs(q[0]) > 90)) grad = false; return echt(p, t); };
  const frisch = GK.bauen([strecke(kurvig)]);
  const eins = GK.liniePx(frisch.linien[0], { x: 0, y: 0, s: 0.3 }, frisch.ebene);
  GK.liniePx(frisch.linien[0], { x: 500, y: 90, s: 0.3 }, frisch.ebene);
  GK.liniePx(frisch.linien[0], { x: 0, y: 0, s: 0.45 }, frisch.ebene); // gleiche Zweierpotenz (0,5)
  const nach = rufe;
  GK.liniePx(frisch.linien[0], { x: 0, y: 0, s: 0.6 }, frisch.ebene);
  SK.vereinfachen = echt;
  pruefe("K14 gleiche Stufe vereinfacht nicht neu, neue Stufe einmal", nach === 1 && rufe === 2, [nach, rufe]);
  pruefe("K14 SK.vereinfachen bekommt Grad, nie Meter", grad);
  const o = GK.liniePx(frisch.linien[0], { x: frisch.linien[0].xy[0][0], y: frisch.linien[0].xy[0][1], s: 0.3 }, frisch.ebene)[0];
  pruefe("K14 Pixel von der Kartenmitte aus, y nach unten", Math.hypot(o[0], o[1]) < 1e-6 && eins[eins.length - 1][0] > eins[0][0], o);
}
const bunt = (anzahl, punkte, marken) => {
  const typen = SK.SCHILDER.map((s) => s.k), aus = [];
  for (let i = 0; i < anzahl; i++) {
    let x = zufall() * 8000, y = zufall() * 8000, r = zufall() * 6.3;
    const xy = [];
    for (let j = 0; j < punkte; j++) { r += (zufall() - 0.5) * 0.5; x += 10 * Math.sin(r); y += 10 * Math.cos(r); xy.push([x, y]); }
    const m = [];
    for (let j = 0; j < marken; j++) { const p = xy[Math.floor(zufall() * punkte)]; m.push(mk(typen[Math.floor(zufall() * typen.length)], p[0] + zufall() * 20 - 10, p[1] + zufall() * 20 - 10)); }
    aus.push(strecke(xy, m));
  }
  return aus;
};
{
  const daten = bunt(200, 500, 10);
  let t = performance.now();
  const b = GK.bauen(daten), st = GK.stellen(b.marken);
  const t1 = performance.now() - t;
  let t2 = 0;
  for (const s of [0.02, 0.1, 0.5, 1.5]) { t = performance.now(); GK.gruppen(st, s); t2 = Math.max(t2, performance.now() - t); }
  console.log(`    Zeit: bauen + stellen (200×500, 2000 Marken) ${t1.toFixed(0)} ms, ${st.length} Stellen; gruppen höchstens ${t2.toFixed(1)} ms`);
  pruefe("K14 bauen + stellen unter 600 ms (Test mit doppeltem Spielraum)", t1 < 1200 && b.marken.length === 2000, t1);
  pruefe("K14 gruppen unter 50 ms (Test mit doppeltem Spielraum)", t2 < 100, t2);
  const zeichnen = (s) => { const a = GK.passend(b.grenzen, 328, 310); for (const l of b.linien) GK.liniePx(l, { x: a.x, y: a.y, s }, b.ebene); };
  t = performance.now(); zeichnen(0.1); const erst = performance.now() - t;
  const echt = SK.vereinfachen; let rufe = 0; SK.vereinfachen = (...x) => { rufe++; return echt(...x); };
  t = performance.now(); zeichnen(0.1); const wieder = performance.now() - t;
  SK.vereinfachen = echt;
  console.log(`    Zeit: 200 Linien erstmals ${erst.toFixed(0)} ms, erneut ${wieder.toFixed(0)} ms`);
  pruefe("K14 erneutes Zeichnen derselben Stufe ohne Vereinfachen", rufe === 0, rufe);
}
{
  const daten = bunt(500, 1000, 1);
  let fehler = null, b, t = performance.now();
  try {
    b = GK.bauen(daten); const st = GK.stellen(b.marken), a = GK.anfang(st, b.grenzen, 328, 310);
    for (const l of b.linien) GK.liniePx(l, a, b.ebene);
    GK.treffer(GK.gruppen(st, a.s), b.linien, a, 100, 100, 328, 310);
  } catch (e) { fehler = e.message; }
  console.log(`    Zeit: 500 Strecken mit je 1000 Punkten, alles einmal: ${(performance.now() - t).toFixed(0)} ms`);
  pruefe("K14 500×1000 Punkte: kein Absturz", !fehler && b.linien.length === 500, fehler);
}

/* ===== K15 Maßstab ===== */
{
  const alle = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
  pruefe("K15 an jeder Grenze die richtige Länge", alle.every((m, i) => GK.massstab(100 / m, 100).m === m && GK.massstab((100 / m) * 1.001, 100).m === alle[Math.max(0, i - 1)]), alle.map((m) => GK.massstab(100 / m, 100).m));
  pruefe("K15 px und Text", GK.massstab(0.2, 120).text === "500 m" && Math.abs(GK.massstab(0.2, 120).px - 100) < 1e-9 && GK.massstab(0.05, 100).text === "2 km" && GK.massstab(0.1, 100).text === "1 km");
  pruefe("K15 außerhalb der Liste", GK.massstab(100, 80).m === 20 && GK.massstab(0.000001, 80).m === 50000);
}

/* ===== R Richtung nachgetragener Schilder (m ist genau) ===== */
{
  const rund = (xy) => xy.map((p) => G(p[0], p[1]).map(SK.runden));
  const stelleBei = (punkte, m, typ = "stopp") => { const p = GK.punktBei(punkte, m); return { typ, lat: p[0], lon: p[1], m: Math.round(m) }; };
  const bau = (punkte, marken) => GK.bauen([{ id: "r", name: "Muster", punkte, markierungen: marken }]);
  const hz = rund([[0, 0], [0, 600], [0, 0]]), b1 = bau(hz, [stelleBei(hz, 250), stelleBei(hz, 950)]);
  pruefe("R1 hin und zurück durch dieselbe Straße, zwei Stopps am selben Ort: 0° und 180°, 2 Stellen", b1.marken[0].richtung === 0 && b1.marken[1].richtung === 180 && GK.stellen(b1.marken).length === 2, b1.marken);
  const kreuz = rund([[-600, 0], [600, 0], [600, 600], [0, 600], [0, -600]]), b2 = bau(kreuz, [stelleBei(kreuz, 600), stelleBei(kreuz, 3000)]);
  pruefe("R2 Kreuzung mit sich selbst: jeder Ast hat seine Richtung", Math.abs(b2.marken[0].richtung - 90) <= 1 && Math.abs(b2.marken[1].richtung - 180) <= 1 && GK.stellen(b2.marken).length === 2, b2.marken);
  // Lange Strecke in einem weiten Gebiet: m zählt wie SK, nicht wie die Ebene
  const lang = rund([[0, 0], [0, 7000], [0, 0]]), fern = { id: "f", name: "Fern", punkte: rund([[0, -60000], [900, -60000]]), markierungen: [] };
  const b3 = GK.bauen([{ id: "r", name: "Muster", punkte: lang, markierungen: [stelleBei(lang, 13500)] }, fern]);
  pruefe("R3 lange Strecke, weites Gebiet: Meter passen trotzdem", b3.marken[0].richtung === 180, b3.marken[0]);
  // Während der Fahrt gemerkt: auf der Rückfahrt, 3 m neben der Linie, m aber vom Linienpunkt der Hinfahrt
  const fahrt = rund([[0, 0], [0, 100], [0, 200], [0, 300], [4, 202], [4, 0]]), [la, lo] = G(2.8, 201).map(SK.runden), m = Math.round(SK.meterBei(fahrt, G(0, 200)));
  const b4 = bau(fahrt, [{ typ: "stopp", lat: la, lon: lo, m }]);
  pruefe("R4 gemerktes Schild mit m vom falschen Ast: null statt falscher Richtung", b4.marken[0].richtung === null, b4.marken[0]);
  const b5 = bau(hz, [Object.assign(stelleBei(hz, 250), { m: 0 }), (({ m: _, ...x }) => x)(stelleBei(hz, 250))]);
  pruefe("R5 m falsch oder fehlt: null", b5.marken.every((q) => q.richtung === null), b5.marken);
  // Nicht genau, 30 m neben der Straße, Gegenrichtung 45 m weg
  const neben = rund([[0, 0], [0, 400], [75, 400], [75, 0]]), [l2, o2] = G(30, 200);
  pruefe("R6 weit neben der Linie: Vorbeifahrt bis 20 m weiter weg zählt mit, null", bau(neben, [{ typ: "stopp", lat: l2, lon: o2, m: 0 }]).marken[0].richtung === null);
  const [l3, o3] = G(20, 200); pruefe("R6 deutlich weiter weg zählt sie nicht", bau(neben, [{ typ: "stopp", lat: l3, lon: o3, m: 0 }]).marken[0].richtung === 0);
}

/* ===== N Schild nachtragen: punktBei, meterNahe ===== */
{
  const p = [G(0, 0), G(0, 100), G(100, 100)].map((q) => q.slice());
  const L = SK.laenge(p);
  const nahe = (a, b, t = 1.5) => a && SK.abstand(a, b) < t;
  pruefe("N1 Anfang, Mitte, Ende", nahe(GK.punktBei(p, 0), p[0]) && nahe(GK.punktBei(p, 50), G(0, 50)) && nahe(GK.punktBei(p, 150), G(50, 100)) && nahe(GK.punktBei(p, L), p[2]));
  pruefe("N1 außerhalb: Anfang bzw. Ende", nahe(GK.punktBei(p, -50), p[0]) && nahe(GK.punktBei(p, 99999), p[2]) && nahe(GK.punktBei(p, Infinity), p[2]) && nahe(GK.punktBei(p, "50"), G(0, 50)));
  const q = GK.punktBei(p, 33.3);
  pruefe("N2 5 Nachkommastellen", q.every((v) => v === SK.runden(v)), q);
  pruefe("N2 meterNahe: Anfang, Mitte, Ende, daneben", GK.meterNahe(p, p[0]) === 0 && Math.abs(GK.meterNahe(p, G(12, 50)) - 50) < 0.5 && Math.abs(GK.meterNahe(p, p[2]) - L) < 0.5 && Math.abs(GK.meterNahe(p, G(400, 130)) - L) < 0.5);
  pruefe("N2 zwischen weit entfernten Punkten", Math.abs(GK.meterNahe([G(0, 0), G(0, 1000)], G(30, 400)) - 400) < 1);
  // Schleife: Start = Ende
  const schleife = [G(0, 0), G(0, 100), G(100, 100), G(100, 0), G(0, 0)];
  pruefe("N3 Schleife: Start gleich Ende nimmt den Anfang, der Schieber erreicht das Ende", GK.meterNahe(schleife, G(0, 0)) === 0 && nahe(GK.punktBei(schleife, SK.laenge(schleife)), G(0, 0)) && Math.abs(GK.meterNahe(schleife, G(100, 50)) - 250) < 1);
  // Kreuzung: die Linie läuft bei (50, 50) zweimal durch
  const kreuz = [G(0, 0), G(100, 100), G(100, 0), G(0, 100)];
  const a1 = GK.meterNahe(kreuz, G(60, 62)), a2 = GK.meterNahe(kreuz, G(62, 40));
  pruefe("N4 Kreuzung: der Tipp nimmt den nächsten Ast", Math.abs(a1 - 86.3) < 1 && a2 > 200, [a1, a2]);
  pruefe("N5 hin und zurück auf der Straße: erste Vorbeifahrt", Math.abs(GK.meterNahe([G(0, 0), G(0, 100), G(0, 0)], G(3, 40)) - 40) < 0.5);
  let rund = 0;
  for (let m = 0; m <= L; m += 7) rund = Math.max(rund, Math.abs(GK.meterNahe(p, GK.punktBei(p, m)) - m));
  pruefe("N6 hin und zurück: punktBei und meterNahe passen zusammen", rund < 1.5, rund);
  const mitte = GK.punktBei(p, 77);
  const b = GK.bauen([{ id: "n", name: "Muster", punkte: p, markierungen: [{ typ: "stopp", lat: mitte[0], lon: mitte[1], m: 77 }] }]);
  pruefe("N7 nachgetragenes Schild liegt auf der Linie, Richtung klar", b.marken[0].richtung === 0 && Math.abs(b.marken[0].x - b.linien[0].xy[0][0]) < 1);
  pruefe("N8 kaputt: null statt Absturz", GK.punktBei(null, 5) === null && GK.punktBei([], 0) === null && GK.punktBei(p, NaN) === null && GK.meterNahe(null, p[0]) === null && GK.meterNahe(p, null) === null && GK.meterNahe(p, [NaN, 1]) === null);
  pruefe("N8 kaputte und doppelte Punkte werden übersprungen", nahe(GK.punktBei([p[0], null, p[0], [NaN, 0], p[1]], 50), G(0, 50)) && Math.abs(GK.meterNahe([p[0], p[0], null, p[1]], G(0, 50)) - 50) < 0.5);
  pruefe("N8 ein Punkt", nahe(GK.punktBei([p[0]], 10), p[0]) && GK.meterNahe([p[0]], p[1]) === 0);
  const kopie = JSON.stringify(p); frieren(p); GK.punktBei(p, 40); GK.meterNahe(p, p[1]);
  pruefe("N9 Eingabe unverändert", JSON.stringify(p) === kopie);
}

console.log(`\n${gut} ok, ${bad} Fehler`);
process.exit(bad ? 1 : 0);
