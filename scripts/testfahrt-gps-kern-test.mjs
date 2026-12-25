// Prüfungstestfahrt mit GPS: Kern (testfahrt-gps-kern.js), Gerät mit nachgestelltem GPS (testfahrt-gps.js) und Nachträge in testfahrt-kern.js. Ohne Browser.
// Aufruf: node scripts/testfahrt-gps-kern-test.mjs     Alle Orte sind erfunden (offener Atlantik, um 10 / -30).
process.env.TZ = "Europe/Berlin";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url), ROOT = fileURLToPath(new URL("..", import.meta.url));
const SK = require(ROOT + "strecken-kern.js"), TK = require(ROOT + "testfahrt-kern.js"), TG = require(ROOT + "testfahrt-gps-kern.js");
let gut = 0, bad = 0;
const ok = (n, soll, ist) => { const a = JSON.stringify(soll), b = JSON.stringify(ist); if (a === b) { gut++; console.log("ok   " + n); } else { bad++; console.log("FEHLER " + n + "\n   erwartet " + a + "\n   ist      " + b); } };
const B = Array.from({ length: 61 }, (_, k) => ({ a: 1000, m: k * 1000, lat: Math.round((10 + k * 0.000126) * 1e5) / 1e5, lon: -30 }));
const TS = 1700000000000, fix = (ts, mehr) => Object.assign({ lat: 10, lon: -30, acc: 5, ts }, mehr);
// Folge [ankunft, fix] durchspielen
const spiel = (folge, z = TG.abschnitt(1000)) => { const punkte = [], urteile = []; folge.forEach(([an, f]) => { const r = TG.annehmen(z, f, an, 5000); z = r.z; urteile.push(r.urteil); if (r.punkt) punkte.push(Object.assign({ an }, r.punkt)); }); return { z, punkte, urteile, abschnitte: new Set(punkte.map((p) => p.a)).size }; };
const imRahmen = (punkte) => punkte.every((p) => p.m <= Math.round(p.an) && p.m >= Math.floor(p.an) - TG.TOLERANZ_MS); // m ist gerundet, die Ankunft nicht

console.log("K1 Zahlen aus dem Vertrag");
ok("K1 feste Werte", [3000, 5000, 800, [0, 2, 5, 10], 7, 25], [TG.TOLERANZ_MS, TG.LUECKE_MS, TG.DICHT_MS, TG.VERSATZ, TG.LINIE_TAGE, SK.GENAU_MAX_M]);
{
  const r = spiel([[5000, fix(TS + 4800)], [6400, fix(TS + 5800, { lat: 10.00013 })]]);
  ok("K1 m: Verspätung herausgerechnet", [5000, 6000], r.punkte.map((p) => p.m));
  ok("K1 ortBei", [[10.00252, -30], [10, -30], null, null], [TG.ortBei(B, 1000, 20400), TG.ortBei(B, 1000, -500), TG.ortBei(B, 1000, -3500), TG.ortBei(B, 1001, 20400)]);
  ok("K1 genau 3 s gilt, 3,001 s nicht", [[10, -30], null], [TG.ortBei(B, 1000, -3000), TG.ortBei(B, 1000, -3001)]);
  ok("K1 Gleichstand: der frühere, auch in falscher Reihenfolge", [[10.00252, -30], [10.00252, -30]], [TG.ortBei(B, 1000, 20500), TG.ortBei([...B].reverse(), 1000, 20500)]);
  const z = TG.abschnitt(1000);
  ok("K1 marke", { a: 1000, m: 20400, v: 0, p: [10.00252, -30] }, TG.marke(z, 20400.4, B));
  ok("K1 marke ohne GPS und ohne Punkt", [null, null], [TG.marke(null, 20400, B), TG.marke(z, 90000, B).p]);
  ok("K1 Abschnitt immer größer, auch bei zurückgestellter Uhr", [1000, 1001, 1001, 9000], [z.a, TG.abschnitt(1000, z).a, TG.abschnitt(500, 1000).a, TG.abschnitt(9000, 1000).a]);
  ok("K1 kartenUrl", "https://www.google.com/maps/search/?api=1&query=10.00252%2C-30", TG.kartenUrl([10.00252, -30]));
}

console.log("K2 Uhr und Verspätung");
{
  const vor = TG.abschnitt(1000), kopie = JSON.stringify(vor); TG.annehmen(vor, fix(TS), 100, 5000);
  ok("K2 Zustand wird nicht verändert", kopie, JSON.stringify(vor));
  const lauf = (an, ts) => [an, fix(ts)];
  let r = spiel([lauf(1000, TS), lauf(2000, TS + 1000), lauf(6900, TS + 3000), lauf(8000, TS + 6900)]);
  ok("K2 2,9 s verspätet: richtige Zeit", [1000, 2000, 4000, 7900], r.punkte.map((p) => p.m));
  r = spiel([lauf(1000, TS), lauf(7001, TS + 3000), lauf(8000, TS + 7000)]);
  ok("K2 3,001 s verspätet: verworfen", ["ok", "spaet", "ok"], r.urteile);
  r = spiel([lauf(1000, TS), lauf(7000, TS + 3000)]);
  ok("K2 genau 3 s verspätet: gilt", ["ok", "ok"], r.urteile);
  r = spiel([lauf(1000, TS), lauf(9000, TS + 1000), lauf(10000, TS + 2000), lauf(11000, TS + 3000), lauf(12000, TS + 4000)]);
  ok("K2 dreimal zu spät: neuer Abschnitt", [["ok", "spaet", "spaet", "ok", "ok"], [1000, 5000, 5000], [1000, 11000, 12000]], [r.urteile, r.punkte.map((p) => p.a), r.punkte.map((p) => p.m)]);
  r = spiel([lauf(1000, TS), lauf(2000, TS + 3601000), lauf(3000, TS + 3602000)]);
  ok("K2 Uhr eine Stunde vor: neuer Abschnitt, m stetig", [[1000, 5000, 5000], [1000, 2000, 3000]], [r.punkte.map((p) => p.a), r.punkte.map((p) => p.m)]);
  r = spiel([lauf(1000, TS), lauf(2000, TS - 3599000), lauf(3000, TS - 3598000), lauf(4000, TS - 3597000), lauf(5000, TS - 3596000)]);
  ok("K2 Uhr eine Stunde zurück: beim dritten Mal neuer Abschnitt", [["ok", "alt", "alt", "ok", "ok"], [1000, 4000, 5000], 2], [r.urteile, r.punkte.map((p) => p.m), r.abschnitte]);
  r = spiel([lauf(1000, TS - 60000), lauf(2000, TS + 2000), lauf(3000, TS + 3000)]);
  ok("K2 veralteter erster Punkt: neuer Abschnitt", [[1000, 5000, 5000], [1000, 2000, 3000]], [r.punkte.map((p) => p.a), r.punkte.map((p) => p.m)]);
  r = spiel([lauf(1000, TS), lauf(2000, TS), lauf(3000, TS), lauf(4000, TS), lauf(5000, TS + 4000)]);
  ok("K2 gleicher Zeitstempel dreimal: kein neuer Abschnitt", [["ok", "alt", "alt", "alt", "ok"], 1], [r.urteile, r.abschnitte]);
  const zwei = []; for (let i = 0; i < 200; i++) { const an = 1000 + i * 500; zwei.push(lauf(an, TS + an - (i % 2 ? 30000 : 0))); }
  r = spiel(zwei); ok("K2 zwei Uhren mit 30 s Abstand im Wechsel: jeder Punkt im Rahmen", [true, true], [r.punkte.length > 50, imRahmen(r.punkte)]);
  // Zufällige Störungen (feste Folge): Der Rahmen gilt immer, m steigt im Abschnitt
  let s = 7; const w = () => (s = (s * 16807) % 2147483647) / 2147483647, wild = []; let an = 0;
  for (let i = 0; i < 4000; i++) { an += 200 + w() * 1500; wild.push([an, fix(TS + an - w() * 6000 + (w() < 0.1 ? (w() - 0.5) * 80000 : 0), { lat: 10 + w() * 0.0001 })]); }
  r = spiel(wild); let steigt = true; r.punkte.forEach((p, i) => { const l = r.punkte[i - 1]; if (l && (p.a < l.a || (p.a === l.a && p.m - l.m < TG.DICHT_MS))) steigt = false; });
  ok("K2 4000 gestörte Punkte: Rahmen, Reihenfolge, Abstand", [true, true, true], [r.punkte.length > 500, imRahmen(r.punkte), steigt]);
  r = spiel([lauf(1000, TS), lauf(1500, TS + 500), lauf(1800, TS + 800)]); ok("K2 höchstens alle 0,8 s", ["ok", "dicht", "ok"], r.urteile);
}

console.log("K3 Genauigkeit");
ok("K3 25 m ja, 26 m nein, ohne Angabe nein", ["ok", "ungenau", "ungenau", "ungenau", "ungenau"], [25, 26, null, undefined, NaN].map((acc) => spiel([[1000, fix(TS, { acc })]]).urteile[0]));
ok("K3 unbrauchbar", ["ungueltig", "ungueltig", "ungueltig", "ungueltig", "ungueltig"], [fix(TS, { lat: null }), fix(TS, { lon: 181 }), fix(TS, { lat: "10" }), fix(undefined), null].map((f) => spiel([[1000, f]]).urteile[0]));

console.log("K4 Stand, K5 Sprung");
{
  const an = (i) => 1000 + i * 1000;
  ok("K4 60 Punkte am selben Ort", 60, spiel(Array.from({ length: 60 }, (_, i) => [an(i), fix(TS + an(i))])).punkte.length);
  const f = (i, lat) => [an(i), fix(TS + an(i), { lat })];
  let r = spiel([f(0, 10), f(1, 10.05), f(2, 10.0002)]); ok("K5 Sprung einzeln verworfen", [["ok", "sprung", "ok"], 1, 0], [r.urteile, r.abschnitte, r.z.spruenge]);
  r = spiel([f(0, 10), f(1, 10.05), f(2, 10.0501), f(3, 10.0502), f(4, 10.0503)]);
  ok("K5 dreimal Sprung: neuer Abschnitt", [["ok", "sprung", "sprung", "ok", "ok"], [1000, 5000, 5000], [1000, 4000, 5000]], [r.urteile, r.punkte.map((p) => p.a), r.punkte.map((p) => p.m)]);
}

console.log("K6 Korrektur");
{
  const g0 = { a: 1000, m: 20400, v: 0, p: [10.00252, -30] }, g5 = TG.versetzen(B, g0, 5), g2 = TG.versetzen(B, g5, 2), g10 = TG.versetzen(B, g2, 10);
  ok("K6 5, dann 2, dann 10, dann 0", [{ a: 1000, m: 20400, v: 5, p: [10.00189, -30] }, [2, 10.00227], [10, 10.00126], g0], [g5, [g2.v, g2.p[0]], [g10.v, g10.p[0]], TG.versetzen(B, g10, 0)]);
  ok("K6 Eingang bleibt heil", { a: 1000, m: 20400, v: 0, p: [10.00252, -30] }, g0);
  ok("K6 falscher Wert: dasselbe Objekt", [true, true, true], [TG.versetzen(B, g0, 3) === g0, TG.versetzen(B, g0, "5") === g0, TG.versetzen(B, null, 5) === null]);
  const frueh = { a: 1000, m: 4000, v: 0, p: B[4] && [B[4].lat, -30] };
  ok("K6 vor dem ersten Punkt: bis 3 s davor", { 0: true, 2: true, 5: true, 10: false }, TG.moeglich(B, frueh));
  ok("K6 gesperrt bleibt unverändert", true, TG.versetzen(B, frueh, 10) === frueh);
  const neu = [...B, ...B.map((p) => Object.assign({}, p, { a: 2000 }))]; // zweiter Abschnitt nach einer Pause
  ok("K6 nie über den Abschnitt", { 0: true, 2: true, 5: false, 10: false }, TG.moeglich(neu, { a: 2000, m: 1000, v: 0, p: null }));
  const tunnel = B.filter((p) => p.m <= 10000 || p.m >= 21000);
  ok("K6 Tunnel", { 0: true, 2: true, 5: false, 10: true }, TG.moeglich(tunnel, { a: 1000, m: 21500, v: 0, p: null }));
  ok("K6 ohne Linie", [{ 0: false, 2: false, 5: false, 10: false }, { 0: false, 2: false, 5: false, 10: false }, true], [TG.moeglich([], g0), TG.moeglich(B, null), TG.versetzen([], g0, 2) === g0]);
  const stelle = (g) => ({ s: 20, k: "ort", o: "stopp", n: 1, g }), lob = { s: 21, k: "gut", z: 1 };
  const ein = TG.auffrischen([stelle(g5), lob], B), zwei = TG.auffrischen(ein, B);
  ok("K6 auffrischen lässt p und v stehen, auch zweimal", [g5, g5, true], [ein[0].g, zwei[0].g, zwei[0] === ein[0] && ein[1] === lob]);
  const ohneP = { a: 1000, m: 20400, v: 0, p: null };
  ok("K6 auffrischen: Punkt kam nach dem Tipp", [[10.00252, -30], null], [TG.auffrischen([stelle(ohneP)], B)[0].g.p, ohneP.p]);
  ok("K6 auffrischen ohne Fund: altes p und v", g5, TG.auffrischen([stelle(g5)], [])[0].g);
  ok("K6 auffrischen ohne g", [{ s: 1, k: "ort", o: "stopp", n: 1 }], TG.auffrischen([{ s: 1, k: "ort", o: "stopp", n: 1 }], B));
}

console.log("K7 Linie");
{
  const mit = [...B, ...B.map((p) => Object.assign({}, p, { a: 2000, lat: p.lat + 0.01 }))];
  ok("K7 gerade Strecke: ein Stück, zwei Punkte", [[[10, -30], [10.00756, -30]]], TG.linie(B));
  ok("K7 Pause: zwei Stücke, auch unsortiert", [2, 2], [TG.linie(mit).length, TG.linie([...mit].reverse()).length]);
  ok("K7 Lücke 5 s nein, darüber ja", [1, 2], [TG.linie(B.filter((p) => p.m <= 10000 || p.m >= 15000)).length, TG.linie(B.filter((p) => p.m <= 10000 || p.m >= 16000)).length]);
  ok("K7 Einzelpunkt und leer", [[], [], []], [TG.linie([B[0]]), TG.linie([]), TG.linie(null)]);
  const lang = Array.from({ length: 14400 }, (_, k) => ({ a: 1, m: k * 1000, lat: SK.runden(10 + 0.05 * Math.sin(k / 400) + 0.0005 * Math.sin(k / 9)), lon: SK.runden(-30 + 0.05 * Math.cos(k / 300)) }));
  const t = performance.now(), l = TG.linie(lang); TG.bild(l, [], { w: 328, h: 300 }); const dauer = performance.now() - t;
  ok("K7 14400 Punkte unter 1 s", [true, 1], [dauer < 1000, l.length]);
}

console.log("K8 Bild");
{
  const st = (n, p, stand = "offen", o = "stopp") => ({ x: { s: n, k: "ort", o, n }, p, stand, e: false }), zahlen = (s) => !/NaN|Infinity|undefined|null/.test(s), zug = (s) => (s.match(/class="tf-zug"/g) || []).length;
  ok("K8 nichts da", ["", "", ""], [TG.bild([], [], {}), TG.bild(null, null), TG.bild([], [st(1, null)], { w: 328, h: 300 })]);
  const zwei = TG.linie(B.filter((p) => p.m <= 10000 || p.m >= 20000)), b = TG.bild(zwei, [st(1, [10.0005, -30], "sicher"), st(2, null), st(3, [10.005, -30], "fehler")], { w: 328, h: 300, wahl: 3 });
  ok("K8 kein Pfad über Lücken (je Stück weiß und Asphalt)", [4, true], [zug(b), (b.match(/class="tf-zug" d="[^"]*"/g) || []).every((x) => (x.match(/M/g) || []).length === 1)]);
  ok("K8 ohne Ort weggelassen, gewählte trägt das Schild", [["1", "3"], 1, true, true], [[...b.matchAll(/data-stelle="(\d+)"/g)].map((x) => x[1]).sort(), (b.match(/tf-gewaehlt/g) || []).length, b.includes("z206.webp"), b.indexOf("tf-gewaehlt") > b.lastIndexOf('class="tf-zug"')]);
  ok("K8 Tippfläche Radius 22", 2, (b.match(/r="22"/g) || []).length);
  ok("K8 nur ein Ort, gleiche Punkte, nur Linie: keine kaputten Zahlen", [true, true, true], [zahlen(TG.bild([], [st(1, [10, -30])], { w: 328, h: 300, wahl: 1 })), zahlen(TG.bild([[[10, -30], [10, -30]]], [], { w: 328, h: 300 })), zahlen(b)]);
  const klein = TG.bild([[[10, -30], [10.00004, -30.00003]]], [], { w: 328, h: 300 }), xy = klein.match(/class="tf-zug" d="M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)"/).slice(1).map(Number);
  ok("K8 Stand: 5 m Zittern bleiben klein", true, Math.hypot(xy[0] - xy[2], xy[1] - xy[3]) < 8);
  const viele = TG.bild(TG.linie(B), Array.from({ length: 300 }, (_, i) => st(i + 1, [10 + (i % 61) * 0.000126, -30], ["sicher", "fehler", "eingriff", "offen"][i % 4])), { w: 328, h: 300, wahl: 7 });
  ok("K8 300 Stellen", [300, true], [(viele.match(/data-stelle/g) || []).length, zahlen(viele)]);
  const boese = TG.bild([], [{ x: { k: "ort", o: '"><b>Muster', n: 1, name: "Max Muster" }, p: [10, -30], stand: "offen" }], { wahl: 1 });
  ok("K8 kein Name, kein http, nichts Fremdes im Bild", [false, false, false], [/http/.test(b + viele), /Muster/.test(boese), /10\.00/.test(b)]);
  // Schild und Tippkreise bleiben im Feld, auch am Rand
  const rand = [[10, -30], [10.02, -30], [10, -29.98], [10.02, -29.98]].map((p, i) => st(i + 1, p));
  ok("K8 Schild bleibt im Bild, oben wie unten", true, rand.every((s) => { const m = TG.bild([], rand, { w: 328, h: 300, wahl: s.x.n }).match(/tf-gewaehlt">.*?translate\(([\d.-]+) ([\d.-]+)\)/); return +m[1] >= 17 && +m[1] <= 311 && +m[2] >= 17 && +m[2] <= 283; }));
}

console.log("K9 Senden, K10 Nachweis, K11 Frist");
{
  const g = (lat) => ({ a: 1000, m: 20400, v: 0, p: [lat, -30] });
  const l = [{ s: 20, k: "ort", o: "stopp", n: 1, g: g(10.0025249) }, { s: 21, k: "tem", e: true, z: 1, g: g(11) }, { s: 30, k: "ort", o: "ampel", n: 2, g: { a: 1000, m: 1, v: 0, p: null } }, { s: 40, k: "ort", o: "gibtsnicht", n: 3, g: g(12) }, { s: 50, k: "ort", o: "ampel", n: 4 }, { s: 60, k: "ort", o: "ampel", n: 5, g: g(10.006) }];
  const sauber = TK.sauberListe(l, 3000);
  ok("K9 nur Stellen mit Ort, nur n, lat, lon", [{ n: 1, lat: 10.00252, lon: -30 }, { n: 5, lat: 10.006, lon: -30 }], TG.zumSenden(l, sauber));
  ok("K9 gelöschte und weggefallene nicht", [[{ n: 5, lat: 10.006, lon: -30 }], [{ n: 1, lat: 10.00252, lon: -30 }], [], []], [TG.zumSenden(TK.loeschen(l, 0), TK.sauberListe(TK.loeschen(l, 0), 3000)), TG.zumSenden(l, sauber.filter((x) => x.n !== 5)), TG.zumSenden(l, []), TG.zumSenden(null, null)]);
  ok("K9 doppelte Nummer: nie der Ort einer anderen Stelle", [], TG.zumSenden([{ s: 1, k: "ort", o: "stopp", n: 1 }, { s: 2, k: "ort", o: "ampel", n: 1, g: g(10) }], TK.sauberListe([{ s: 1, k: "ort", o: "stopp", n: 1 }], 100)));
  const ohne = TG.ohneOrte(l);
  ok("K9 ohneOrte: g weg, sonst gleich, Eingang heil", [false, true, true], [ohne.some((x) => "g" in x), "g" in l[0], JSON.stringify(ohne[1]) === JSON.stringify({ s: 21, k: "tem", e: true, z: 1 })]);
  ok("K10 sauberListe mit und ohne g gleich", TK.sauberListe(ohne, 3000), sauber);
  ok("K10 keine Koordinate im Nachweis", false, /lat|lon|"g"|"p"|10\.00/.test(JSON.stringify(sauber)));
  ok("K10 gruppen mit und ohne g gleich", TK.gruppen(ohne), TK.gruppen(l).map((x) => ({ ort: x.ort && TG.ohneOrte([x.ort])[0], i: x.i, teile: x.teile.map((t) => ({ x: TG.ohneOrte([t.x])[0], i: t.i })) })));
  ok("K10 g übersteht Umhängen und Löschen", [true, true], ["g" in TK.umhaengen(l, 1, null)[0], "g" in TK.loeschen(l, 1)[0]]);
  const e = "2026-12-01T10:00:00.000Z", t = Date.parse(e), tag = 86400000;
  ok("K11 Grenze auf die Millisekunde", [false, true, true], [TG.abgelaufen(e, 30, t + 30 * tag - 1), TG.abgelaufen(e, 30, t + 30 * tag), TG.abgelaufen(t, 30, t + 30 * tag)]);
  ok("K11 Frist 0, ohne Frist, kaputtes Datum", [true, true, true, true, true], [TG.abgelaufen(e, 0, t), TG.abgelaufen(e, undefined, t), TG.abgelaufen(e, NaN, t), TG.abgelaufen("Quatsch", 30, t), TG.abgelaufen(null, 30, t)]);
}

console.log("K12 Nachträge im Testfahrt-Kern");
{
  ok("K12 wann am selben Tag", "24.12.2026, 10:00 bis 10:50 Uhr", TK.wann("2026-12-24T10:00:00+01:00", "2026-12-24T10:50:00+01:00"));
  ok("K12 wann über Mitternacht", "24.12.2026, 23:30 Uhr bis 25.12.2026, 00:20 Uhr", TK.wann("2026-12-24T23:30:00+01:00", "2026-12-25T00:20:00+01:00"));
  const j = Date.parse("2026-12-25T12:00:00Z"), vor = (ms) => new Date(j - ms).toISOString(), T = 60 * 86400000;
  ok("K12 zuAlt", [60, false, true, false], [TK.ALTER_TAGE, TK.zuAlt(vor(T), j), TK.zuAlt(vor(T + 1), j), TK.zuAlt(null, j)]);
  ok("K12 klaertSich 22007: jung ja, alt nein, ohne Beginn wie bisher", [true, false, true], [TK.klaertSich({ code: "22007" }, vor(1000), j), TK.klaertSich({ code: "22007" }, vor(T + 1), j), TK.klaertSich({ code: "22007" })]);
  ok("K12 klaertSich sonst", [true, true, false, false], [TK.klaertSich({ code: "P0002" }), TK.klaertSich({ code: "P0002" }, vor(T + 1), j), TK.klaertSich({ code: "22023" }), TK.klaertSich(null)]);
}

console.log("K13 Gerät mit nachgestelltem GPS, ohne IndexedDB");
{
  let uhr = 1000, wand = TS, id = 0; const watches = new Map(), geloescht = [], optionen = [];
  const geolocation = { watchPosition: (p, f, o) => { watches.set(++id, { p, f }); optionen.push(o); return id; }, clearWatch: (k) => { geloescht.push(k); watches.delete(k); } };
  const setze = (n, wert) => Object.defineProperty(globalThis, n, { value: wert, configurable: true, writable: true });
  setze("navigator", { geolocation }); setze("performance", { now: () => uhr }); const echt = Date.now; Date.now = () => wand;
  const G = require(ROOT + "testfahrt-gps.js"), vor = (ms) => { uhr += ms; wand += ms; };
  const gib = (w, lat, acc = 5) => w.p({ coords: { latitude: lat, longitude: -30, accuracy: acc }, timestamp: wand }), letzter = () => watches.get(id);
  ok("K13 vor dem Start", ["kein", null], [G.stufe(), G.marke()]);
  G.start("f1"); G.start("f1"); const alterWatch = letzter();
  ok("K13 nur ein Watch, richtige Einstellungen", [1, [1], { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }], [watches.size, geloescht, optionen[0]]);
  gib(alterWatch, 10); ok("K13 gut", ["gut", [10, -30]], [G.stufe(), G.marke().p]);
  vor(1000); gib(alterWatch, 10.0001, 20); ok("K13 20 m: schwach", "schwach", G.stufe());
  for (let i = 0; i < 16; i++) { vor(1000); gib(alterWatch, 10.0002, 80); }
  ok("K13 16 s nur 80 m: kein GPS, kein Ort", ["kein", null], [G.stufe(), G.marke().p]);
  letzter().f({ code: 3 }); letzter().f({ code: 2 }); ok("K13 Fehler 2 und 3 melden nichts", "kein", G.stufe());
  letzter().f({ code: 1 }); ok("K13 abgelehnt", "gesperrt", G.stufe());
  G.start("f1"); gib(letzter(), 10.001); gib(alterWatch, 50); const p = await G.laden("f1");
  ok("K13 später Rückruf des alten Watch zählt nicht, zwei Abschnitte", [3, 2, true], [p.length, new Set(p.map((x) => x.a)).size, p.every((x) => x.lat < 11 && Object.keys(x).join() === "a,m,lat,lon")]);
  ok("K13 Korrektur nicht über den Abschnitt", { 0: true, 2: true, 5: false, 10: false }, TG.moeglich(p, G.marke()));
  G.stopp(); ok("K13 Stopp", [0, "kein", null, 3], [watches.size, G.stufe(), G.marke(), (await G.laden("f1")).length]);
  await G.raeumen("f1"); ok("K13 raeumen behält die eigene Fahrt", 3, (await G.laden("f1")).length);
  { const l = await G.laden("f1"), juengster = l[l.length - 1].a; await G.raeumen("f1", juengster); const r = await G.laden("f1"); ok("K13 raeumen mit Frist: nur der alte Abschnitt geht, der jüngste bleibt", [true, true, l.filter((p) => p.a === juengster).length], [l.length > r.length, r.every((p) => p.a === juengster), r.length]); }
  ok("K13 andere Fahrt sieht nichts", 0, (await G.laden("f2")).length);
  G.start("f1"); const lauf = G.laden("f1"); await G.leeren(); ok("K13 leeren: Punkte weg, Watch aus, laufendes Laden bringt nichts zurück", [0, 0, 0], [(await lauf).length, (await G.laden("f1")).length, watches.size]);
  setze("navigator", {}); G.start("f3"); ok("K13 kein GPS im Gerät", ["gesperrt", null], [G.stufe(), G.marke() && G.marke().p]);
  G.stopp(); Date.now = echt;
}
console.log(`\n${gut} gut, ${bad} Fehler`); process.exit(bad ? 1 : 0);
