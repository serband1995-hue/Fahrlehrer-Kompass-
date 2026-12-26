// Prüfungstestfahrt A3: Fehlerkatalog (testfahrt-katalog.js), Korrekturzüge, Schnelltasten und „Was war es?“ (testfahrt-kern.js). Ohne Browser.
// Aufruf: node scripts/testfahrt-katalog-test.mjs     Alle Orte sind erfunden (offener Atlantik, um 10 / -30).
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url), ROOT = fileURLToPath(new URL("..", import.meta.url));
let gut = 0, bad = 0;
const ok = (n, soll, ist) => { const a = JSON.stringify(soll), b = JSON.stringify(ist); if (a === b) { gut++; console.log("ok   " + n); } else { bad++; console.log("FEHLER " + n + "\n   erwartet " + a + "\n   ist      " + b); } };
const KERN = readFileSync(ROOT + "testfahrt-kern.js", "utf8"), KATALOG = readFileSync(ROOT + "testfahrt-katalog.js", "utf8");
// Frisch laden wie im Browser (window), damit jede Fassung für sich steht
const laden = (...quellen) => { const window = {}; quellen.forEach((q) => new Function("window", "require", "module", q)(window)); return window.TK; };
const OHNE = laden(KERN);                              // Kern ohne Katalog-Datei
const TK = require(ROOT + "testfahrt-katalog.js");     // in Node holt sich der Katalog den Kern selbst
const TG = require(ROOT + "testfahrt-gps-kern.js");
const kopie = (x) => JSON.parse(JSON.stringify(x));
const O = (s, o, n, mehr) => Object.assign({ s, k: "ort", o, n }, mehr);
const BEREICHE = ["beo", "pos", "tem", "ver", "bed", "stop"];

/* ---------- K1 ---------- */
// Alles, was am Katalog falsch sein kann, als Liste von Sätzen. Leer = in Ordnung. Läuft in K14 noch einmal mit gekürzten Listen.
const katalogFehler = (T) => {
  const f = [], alle = [].concat(...Object.values(T.PUNKTE).map((p) => Object.keys(p))), listen = Object.assign({ ALLGEMEIN: T.PUNKTE_ALLGEMEIN }, T.PUNKTLISTEN), orte = T.ORTE.map((x) => x.o);
  const drin = new Set([].concat(...Object.values(listen), ...Object.values(T.PUNKTE_BEREICH)));
  if (Object.keys(T.PUNKTE).join() !== BEREICHE.join() || Object.keys(T.PUNKTE_BEREICH).join() !== BEREICHE.join()) f.push("Bereiche");
  if (new Set(alle).size !== alle.length) f.push("Code doppelt");
  BEREICHE.forEach((k) => Object.entries(T.PUNKTE[k]).forEach(([c, text]) => {
    if (!/^[a-z_]{3,40}$/.test(c)) f.push("Form " + c);
    if (!drin.has(c)) f.push("nirgends in einer Liste: " + c);
    if (T.punktFeld(c) !== k || T.punktText(c) !== text) f.push("Bereich oder Text " + c);
    if (!text || text.length > 40 || text !== text.trim() || /[\u2010-\u2015]| - |[<>&"]/.test(text)) f.push("Text " + c);
  }));
  if (new Set(alle.map(T.punktText)).size !== alle.length) f.push("Text doppelt");
  Object.entries(listen).forEach(([o, l]) => {
    if (o !== "ALLGEMEIN" && !orte.includes(o)) f.push("Stelle unbekannt " + o);
    if (!l.length || l.length > 8 || new Set(l).size !== l.length) f.push("Länge oder doppelt " + o);
    l.forEach((c) => { if (!alle.includes(c)) f.push("unbekannt " + c + " in " + o); if (T.punktFeld(c) === "stop") f.push("Eingriff in " + o); });
  });
  Object.entries(T.PUNKTE_BEREICH).forEach(([k, l]) => { if (l.length > 8 || new Set(l).size !== l.length || l.some((c) => T.punktFeld(c) !== k)) f.push("Bereich " + k); });
  // Jeder Punkt des Bereichs an jedem Fehler, an jeder Stelle und ohne Stelle, höchstens 11 Zeilen
  [null, ...orte].forEach((o) => BEREICHE.forEach((k) => {
    const l = o ? [{ s: 1, k: "ort", o, n: 1 }, { s: 2, k, z: 1 }] : [{ s: 2, k }], da = T.punkteFuer(l, l.length - 1);
    if (da.length > 11 || new Set(da.map((x) => x.c)).size !== da.length || da.some((x) => x.k !== k || !x.text || x.an) || T.PUNKTE_BEREICH[k].some((c) => !da.some((x) => x.c === c))) f.push(`Auswahl ${k} an ${o}`);
    if (o && T.punkteFuer(l, 0).length > 8) f.push("Auswahl an " + o);
  }));
  return f;
};
console.log("K1 Katalog");
ok("K1 Katalog ist in Ordnung", [], katalogFehler(TK));
{ const T = laden(KERN, KATALOG); T.PUNKTLISTEN.stopp.push("ein_worte", "gibtsnicht"); T.PUNKTE.beo.spiegel = "Spiegel \u2013 fehlt"; T.PUNKTE_BEREICH.bed = T.PUNKTE_BEREICH.bed.filter((c) => c !== "gang");
  const f = katalogFehler(T); ok("K1 die Prüfung selbst findet Fehler", [true, true, true, true], ["Eingriff in stopp", "unbekannt gibtsnicht in stopp", "Text spiegel", "nirgends in einer Liste: gang"].map((x) => f.includes(x))); }
ok("K1 22 Stellen, die vier neuen hinten, sechs übliche Tasten wie immer", [22, ["abbiegen_rechts", "autobahn", "umkehren", "gefahrbremsung"], ["Rechts abbiegen", "Autobahn", "Umkehren", "Gefahrbremsung"], ["rechts_vor_links", "stopp", "vorfahrt_achten", "anlieger_frei", "einbahnstrasse", "merken"]], [TK.ORTE.length, TK.ORTE.slice(18).map((x) => x.o), TK.ORTE.slice(18).map((x) => x.name), TK.TASTEN]);
ok("K1 Autobahn nimmt das vorhandene Bild, auch ohne Internet", [true, true], [existsSync(ROOT + TK.ORTE[19].bild), readFileSync(ROOT + "sw.js", "utf8").includes(`"./${TK.ORTE[19].bild}"`)]);
{ // Rechts abbiegen ist das Spiegelbild von links: jede x-Zahl mit anderem Vorzeichen
  const pfad = (o) => /<g fill="none"[^>]*><path d="([^"]+)"/.exec(TK.ORTE.find((x) => x.o === o).svg)[1];
  const punkte = (d) => { let x = 0, y = 0; const aus = []; for (const [, b, z] of d.matchAll(/([A-Z])([^A-Z]*)/g)) { const n = (z.match(/-?\d+/g) || []).map(Number); if (b === "V") aus.push([x, (y = n[0])]); else if (b === "H") aus.push([(x = n[0]), y]); else for (let i = 0; i < n.length; i += 2) aus.push([(x = n[i]), (y = n[i + 1])]); } return aus; };
  ok("K1 Rechts abbiegen ist das Spiegelbild von Links abbiegen", punkte(pfad("abbiegen_links")).map(([x, y]) => [0 - x, y]), punkte(pfad("abbiegen_rechts")));
}
ok("K1 Einparken nennt den Bordstein, Zebrastreifen den Vorrang", [true, true], [TK.PUNKTLISTEN.einparken.includes("bordstein"), TK.PUNKTLISTEN.zebrastreifen.includes("vorfahrt")]);

/* ---------- K2 bis K5 ---------- */
console.log("K2 Haken an der Stelle");
const L = [O(100, "rechts_vor_links", 1), { s: 104, k: "tem", z: 1 }, { s: 110, k: "beo" }, O(200, "stopp", 2)];
ok("K2 vorhandener Fehler im Bereich bekommt den Punkt", [L[0], { s: 104, k: "tem", z: 1, f: ["zu_schnell"] }, L[2], L[3]], TK.punktSetzen(L, 0, "zu_schnell", true));
{
  const a = TK.punktSetzen(L, 0, "vorfahrt", true), b = TK.punktSetzen(a, 0, "querverkehr", true);
  ok("K2 ohne passenden: genau ein leichter Fehler mit Stelle und Zeit, der Zeit nach eingereiht", [L[0], { s: 100, k: "beo", z: 1, neu: true, f: ["vorfahrt"] }, L[1], L[2], L[3]], a);
  ok("K2 ein Fehler ohne Stelle bekommt nichts", { s: 110, k: "beo" }, a[3]);
  ok("K2 zwei Punkte im selben Bereich = ein Fehler", [5, ["vorfahrt", "querverkehr"], 2], [b.length, b[1].f, TK.zaehlen(b).leicht - 1]);
  ok("K2 zweimal derselbe Haken ändert nichts", b, TK.punktSetzen(b, 0, "vorfahrt", true));
  ok("K2 Stand der Stelle folgt", ["offen", "fehler"], [TK.standOrt(L, 2), TK.standOrt(TK.punktSetzen(L, 3, "nicht_gehalten", true), 2)]);
  const wirr = [O(300, "stopp", 1), O(100, "ampel", 2), { s: 300, k: "gut", z: 1 }, { s: 500, k: "gut" }];
  ok("K2 Liste nicht nach Zeit: hinter dem letzten Eintrag bis zu dieser Zeit", ["ort", "ort", "gut", "beo", "gut"], TK.punktSetzen(wirr, 0, "querverkehr", true).map((x) => x.k));
  const zwei = [O(100, "stopp", 1), { s: 101, k: "beo", z: 1 }, { s: 105, k: "beo", z: 1, e: true }], z1 = TK.punktSetzen(zwei, 0, "querverkehr", true);
  ok("K2 zwei Fehler desselben Bereichs: Punkt an den ersten", [["querverkehr"], undefined], [z1[1].f, z1[2].f]);
  ok("K2 Abwählen an der Stelle nimmt ihn dort weg", zwei, TK.punktSetzen(z1, 0, "querverkehr", false));
  const am2 = TK.punktSetzen(zwei, 2, "querverkehr", true);
  ok("K2 Punkt am zweiten Fehler: an der Stelle abgehakt, kein doppelter, dort auch abwählbar", [[undefined, ["querverkehr"]], true, true, zwei], [am2.slice(1).map((x) => x.f), TK.punkteFuer(am2, 0).find((x) => x.c === "querverkehr").an, JSON.stringify(TK.punktSetzen(am2, 0, "querverkehr", true)) === JSON.stringify(am2), TK.punktSetzen(am2, 0, "querverkehr", false)]);
  ok("K2 Eingriff an der Stelle: Haken legt zusätzlich einen leichten Fehler an, der Eingriff bleibt", [1, 1, "eingriff"], (() => { const l = TK.punktSetzen([O(1, "rechts_vor_links", 1), { s: 2, k: "stop", z: 1 }], 0, "vorfahrt", true), z = TK.zaehlen(l); return [z.stop, z.leicht, TK.standOrt(l, 1)]; })());
}
console.log("K3 Haken wieder weg");
{
  const a = TK.punktSetzen(L, 0, "vorfahrt", true);
  ok("K3 hin und zurück = Ausgangsliste (angelegter Fehler)", L, TK.punktSetzen(a, 0, "vorfahrt", false));
  ok("K3 hin und zurück = Ausgangsliste (gedrückter Fehler bleibt)", L, TK.punktSetzen(TK.punktSetzen(L, 0, "zu_schnell", true), 0, "zu_schnell", false));
  const b = TK.punktSetzen(a, 0, "querverkehr", true);
  ok("K3 einer von zweien weg: Fehler bleibt mit dem anderen", ["querverkehr"], TK.punktSetzen(b, 0, "vorfahrt", false)[1].f);
  const e = a.map((x, i) => (i === 1 ? Object.assign({}, x, { e: true }) : x)), e2 = TK.punktSetzen(e, 0, "vorfahrt", false);
  ok("K3 als erheblich markierter bleibt", [5, true, false], [e2.length, e2[1].e, "f" in e2[1]]);
  const c = TK.punktSetzen(a, 1, "vorfahrt", false);
  ok("K3 letzter Haken weg am Fehler selbst: bleibt ohne f und ohne neu, gleich viele Einträge", [L[0], { s: 100, k: "beo", z: 1 }, L[1], L[2], L[3]], c);
  ok("K3 danach löscht auch die Stelle ihn nicht mehr", c, TK.punktSetzen(TK.punktSetzen(c, 0, "vorfahrt", true), 0, "vorfahrt", false));
}
console.log("K4 Unpassendes ändert nichts");
{
  const l = [O(1, "stopp", 1), { s: 2, k: "beo", z: 1, f: ["querverkehr"] }, { s: 3, k: "gut", z: 1 }, { s: 4, k: "stop", z: 1 }], vorher = JSON.stringify(l);
  const faelle = [[1, "zu_schnell"], [1, "gibtsnicht"], [1, "constructor"], [1, null], [1, { toString: 1 }], [2, "querverkehr"], [2, "ein_worte"], [0, "ein_worte"], [0, "gibtsnicht"], [3, "schulterblick"], [1, "ein_bremse"], [9, "querverkehr"], [-1, "querverkehr"], [undefined, "querverkehr"]];
  ok("K4 falscher Bereich, unbekannter Code, gut, Eingriffs-Code an der Stelle", faelle.map(() => true), faelle.map(([i, c]) => [true, false].every((an) => { const r = TK.punktSetzen(l, i, c, an); return r !== l && JSON.stringify(r) === vorher; })));
  ok("K4 Art des Eingriffs nur am Eingriff, mehrere möglich", ["ein_worte", "ein_bremse"], TK.punktSetzen(TK.punktSetzen(l, 3, "ein_worte", true), 3, "ein_bremse", true)[3].f);
  ok("K4 leere und fehlende Liste", [[], []], [TK.punktSetzen([], 0, "vorfahrt", true), TK.punktSetzen(null, 0, "vorfahrt", true)]);
  const fest = (x) => { if (x && typeof x === "object") { Object.values(x).forEach(fest); Object.freeze(x); } return x; }, zu = fest(kopie(l.concat([O(9, "einparken", 2, { kz: 1 }), O(10, "merken", 3)]))), stand = JSON.stringify(zu);
  // eingefroren: Jeder Schreibversuch wirft im strengen Modus einen Fehler
  [[0, "querverkehr", false], [0, "nicht_gehalten", true], [1, "vorfahrt", true], [1, "querverkehr", false], [4, "ansatz", true]].forEach((x) => TK.punktSetzen(zu, ...x));
  TK.zuegeSetzen(zu, 4, 1); TK.zuegeSetzen(zu, 4, -1); TK.schildSetzen(zu, 5, "einparken"); TK.punkteFuer(zu, 0); TK.sauberListe(zu, 100);
  ok("K4 Eingabeliste wird nie verändert", stand, JSON.stringify(zu));
}
console.log("K5 Auswahl");
{
  const c = (l, i) => TK.punkteFuer(l, i).map((x) => x.c), an = (l, i) => TK.punkteFuer(l, i).filter((x) => x.an).map((x) => x.c);
  ok("K5 eigene Liste der Stelle", TK.PUNKTLISTEN.stopp, c([O(1, "stopp", 1)], 0));
  ok("K5 ohne eigene Liste: allgemein", [TK.PUNKTE_ALLGEMEIN, TK.PUNKTE_ALLGEMEIN], ["merken", "fahrradstrasse"].map((o) => c([O(1, o, 1)], 0)));
  ok("K5 Einbahnstraße und Vorfahrtstraße: „Falsch eingeordnet“ und Spiegel direkt an der Stelle", [true, true], ["einbahnstrasse", "vorfahrtstrasse"].map((o) => ["einordnen", "spiegel", "schulterblick", "blinker"].every((x) => c([O(1, o, 1)], 0).includes(x))));
  ok("K5 Form einer Zeile", { c: "nicht_gehalten", text: "Nicht ganz angehalten", k: "tem", an: false }, TK.punkteFuer([O(1, "stopp", 1)], 0)[0]);
  const l = [O(1, "autobahn", 1), { s: 2, k: "beo", z: 1, f: ["ausfahrt_spaet"] }, { s: 3, k: "beo" }, O(4, "stopp", 2), { s: 5, k: "gut" }];
  ok("K5 Fehler an der Stelle: erst die Punkte der Stelle, dann der Bereich", ["schulterblick", "luecke", "ausfahrt_spaet", "schild_ampel", "spiegel", "querverkehr", "gegenverkehr", "rad_fuss", "kreuzung_spaet", "vorfahrt"], c(l, 1));
  ok("K5 Fehler ohne Stelle: der Bereich", TK.PUNKTE_BEREICH.beo, c(l, 2));
  ok("K5 abgehakt an Stelle und Fehler", [["ausfahrt_spaet"], ["ausfahrt_spaet"], []], [an(l, 0), an(l, 1), an(l, 3)]);
  ok("K5 Gut gemacht und leerer Platz: nichts", [[], []], [c(l, 4), c(l, 99)]);
  const um = TK.umhaengen(l.map((x) => (x.k === "beo" ? Object.assign({}, x, { s: 6 }) : x)), 1, 2);
  ok("K5 nach „Gehört zu“: gesetzter Punkt weiter abwählbar", [true, true, false], [um[1].z === 2, an(um, 1).includes("ausfahrt_spaet"), "f" in TK.punktSetzen(um, 1, "ausfahrt_spaet", false)[1]]);
  ok("K5 Satz und Liste", ["Vorfahrt oder Vorrang nicht beachtet · Spiegelblick fehlt", "", "", [], "Weiterer Punkt, bitte neu laden"], [TK.punkteSatz({ k: "beo", f: ["vorfahrt", "spiegel"] }), TK.punkteSatz({ k: "beo" }), TK.punkteSatz(O(1, "stopp", 1, { f: ["vorfahrt"] })), TK.punkteVon(null), TK.punkteSatz({ k: "beo", f: ["neuer_punkt"] })]);
  const kaputt = [7, { a: 1 }, "<img src=x onerror=alert(1)>", null, true].map((f) => [O(1, "stopp", 1), { s: 2, k: "beo", z: 1, f }]);
  ok("K5 kaputtes f (Zahl, Objekt, Text mit HTML): kein Absturz, nichts gezeigt, neuer Haken geht", kaputt.map(() => ["", false, ["querverkehr"], false]), kaputt.map((x) => [TK.punkteSatz(x[1]), TK.punkteFuer(x, 0).some((y) => y.an), TK.punktSetzen(x, 0, "querverkehr", true)[1].f, "f" in TK.sauber(x[1])]));
  const drin = [O(1, "stopp", 1), { s: 2, k: "beo", z: 1, f: ["<img src=x onerror=alert(1)>", 5, null, { toString: 1 }, ["vorfahrt"], "vorfahrt"] }];
  ok("K5 Unsinn in der Liste: kein Absturz, kein HTML im Satz, gesendet nur der echte Punkt", [false, ["vorfahrt"], ["vorfahrt"], ["vorfahrt"]], [/</.test(TK.punkteSatz(drin[1])), an(drin, 0), an(drin, 1), TK.sauber(drin[1]).f]);
}

/* ---------- K6 bis K10 ---------- */
console.log("K6 Zum Senden");
{
  const s = (x, T = TK) => T.sauber(Object.assign({ s: 5 }, x));
  ok("K6 f: passend, ohne Doppelte, ohne Unsinn", ["vorfahrt", "spiegel"], s({ k: "beo", f: ["vorfahrt", "spiegel", "vorfahrt", "zu_schnell", "ein_worte", 3, "Vorfahrt", "zu schnell", "ab", "x".repeat(41), "", null, {}, "vorfahrt\n"] }).f);
  ok("K6 Feld fehlt, wenn nichts bleibt", ['{"s":5,"k":"beo"}', '{"s":5,"k":"beo"}', '{"s":5,"k":"beo"}'], [[], ["zu_schnell"], "vorfahrt"].map((f) => JSON.stringify(s({ k: "beo", f }))));
  ok("K6 nie an Gut gemacht, nie an einer Stelle", ['{"s":5,"k":"gut"}', '{"s":5,"k":"ort","o":"stopp","n":1}'], [JSON.stringify(s({ k: "gut", f: ["vorfahrt", "neuer_punkt"] })), JSON.stringify(s({ k: "ort", o: "stopp", n: 1, f: ["vorfahrt", "neuer_punkt"] }))]);
  ok("K6 am Eingriff nur seine Art", ["ein_bremse"], s({ k: "stop", f: ["ein_bremse", "schulterblick"] }).f);
  ok("K6 unbekannter Code bleibt, mit und ohne Katalog-Datei", [["neuer_punkt"], ["neuer_punkt", "vorfahrt"]], [s({ k: "beo", f: ["neuer_punkt"] }).f, s({ k: "beo", f: ["neuer_punkt", "vorfahrt", "Unsinn!"] }, OHNE).f]);
  ok("K6 ohne Katalog-Datei wird dasselbe gesendet", true, BEREICHE.every((k) => { const x = { k, f: Object.keys(TK.PUNKTE[k]) }; return JSON.stringify(s(x)) === JSON.stringify(s(x, OHNE)) && s(x).f.length === x.f.length; }));
  const kz = (v, o = "einparken") => s({ k: "ort", o, n: 1, kz: v }).kz;
  ok("K6 kz: ganze Zahl 0 bis 20", [0, 1, 20, ...Array(8).fill(undefined)], [0, 1, 20, 21, -1, 1.5, "2", null, NaN, true, [2]].map((v) => kz(v)));
  ok("K6 kz nur bei Einparken, nie an einem Fehler", [21, true], [TK.ORTE.filter((x) => x.o !== "einparken" && kz(2, x.o) === undefined).length, !("kz" in s({ k: "bed", kz: 2 }))]);
  ok("K6 neu und gemerkt fallen weg", '[{"s":1,"k":"ort","o":"einparken","n":1,"kz":3},{"s":1,"k":"pos","e":true,"z":1,"f":["bordstein"]}]', JSON.stringify(TK.sauberListe([O(1, "einparken", 1, { kz: 3, gemerkt: true }), { s: 1, k: "pos", z: 1, neu: true, e: true, f: ["bordstein"] }], 10)));
  ok("K6 Bezug fällt weg, Punkte bleiben", '[{"s":1,"k":"pos","f":["bordstein"]}]', JSON.stringify(TK.sauberListe([{ s: 1, k: "pos", z: 9, f: ["bordstein"] }], 10)));
}
console.log("K7 Korrekturzüge sind nur eine Zahl");
{
  const basis = [O(10, "einparken", 1), O(100, "einparken", 2), { s: 102, k: "beo", z: 2, e: true }, O(200, "einparken", 3), { s: 201, k: "gut", z: 3 }, { s: 300, k: "stop" }];
  const zahlen = (l) => [[1, 2, 3].map((n) => TK.standOrt(l, n)), TK.ortsZahlen(l), TK.zaehlen(l), TK.schwerpunkt(l), TK.stationen(l, 600), TK.ergebnisText(l), TK.strasse(l, 600)], soll = zahlen(basis);
  [0, 2, 20].forEach((kz) => ok(`K7 kz ${kz} ändert Stand, Zahlen, Schwerpunkt, Straße und Text nicht`, soll, zahlen(basis.map((x) => (TK.istOrt(x) ? Object.assign({}, x, { kz }) : x)))));
  ok("K7 Fehlerpunkte ändern sie auch nicht", soll, zahlen(basis.map((x) => (x.k === "beo" ? Object.assign({}, x, { f: ["umschauen"] }) : x))));
}
console.log("K8 Zähler");
{
  let l = [O(1, "einparken", 1), O(2, "umkehren", 2), { s: 3, k: "bed", z: 1 }]; const t = [];
  const tipp = (v) => { l = TK.zuegeSetzen(l, 0, v); t.push("kz" in l[0] ? l[0].kz : null); };
  [1, 1, 1, -1, -1, -1, -1, -1, 1, -1].forEach(tipp);
  ok("K8 nicht gezählt, hoch, zurück über 0 auf nicht gezählt", [1, 2, 3, 2, 1, 0, null, null, 1, 0], t);
  for (let i = 0; i < 25; i++) tipp(1);
  ok("K8 bei 20 ist Schluss, eins weniger geht", [20, 19], [l[0].kz, TK.zuegeSetzen(l, 0, -1)[0].kz]);
  ok("K8 Text", ["", "0 Korrekturzüge", "1 Korrekturzug", "2 Korrekturzüge", "", "", ""], [TK.zuegeText(O(1, "einparken", 1)), ...[0, 1, 2, 21].map((kz) => TK.zuegeText(O(1, "einparken", 1, { kz }))), TK.zuegeText(O(1, "stopp", 1, { kz: 2 })), TK.zuegeText(null)]);
  ok("K8 nur bei Einparken", [l, l, l], [1, 2, 9].map((i) => TK.zuegeSetzen(l, i, 1)));
  ok("K8 kaputte Zahl gilt als nicht gezählt", [1, false], [TK.zuegeSetzen([O(1, "einparken", 1, { kz: "7" })], 0, 1)[0].kz, "kz" in TK.zuegeSetzen([O(1, "einparken", 1, { kz: 99 })], 0, -1)[0]]);
}
console.log("K9 Schnelltasten");
{
  const T = TK.TASTEN, eigen = ["einparken", "merken", "stopp", "autobahn", "umkehren", "ampel"], falsch = [T.slice(0, 5), T.concat(["ampel"]), ["merken", "stopp", "stopp", "ampel", "autobahn", "umkehren"], ["merken", "gibtsnicht", "stopp", "ampel", "autobahn", "umkehren"], ["merken", "constructor", "stopp", "ampel", "autobahn", "umkehren"], ["einparken", "tempo30", "stopp", "ampel", "autobahn", "umkehren"], ["merken", { toString: 1 }, "stopp", "ampel", "autobahn", "umkehren"], ["merken", ["ampel"], "stopp", "einparken", "autobahn", "umkehren"], null, undefined, "merken", 6, {}, { length: 6 }];
  ok("K9 gültige eigene Tasten gelten, in ihrer Reihenfolge", eigen, TK.tasten(eigen));
  ok("K9 alles andere: die sechs üblichen", falsch.map(() => T), falsch.map((l) => TK.tasten(l)));
  ok("K9 immer eine Kopie", [false, false], [TK.tasten(eigen) === eigen, TK.tasten(null) === T]);
}
console.log("K10 Alte Fahrten");
{
  const alt = [O(60, "rechts_vor_links", 1), { s: 62.4, k: "gut", z: 1 }, O(300, "stopp", 2), { s: 305, k: "beo", z: 2, e: true }, { s: 608, k: "stop" }, { s: 700, k: "tem", z: 99, fremd: 1 }, O(900, "einparken", 3), { s: 5000, k: "bed", z: 3 }];
  const soll = '[{"s":60,"k":"ort","o":"rechts_vor_links","n":1},{"s":62,"k":"gut","z":1},{"s":300,"k":"ort","o":"stopp","n":2},{"s":305,"k":"beo","e":true,"z":2},{"s":608,"k":"stop"},{"s":700,"k":"tem"},{"s":900,"k":"ort","o":"einparken","n":3},{"s":3000,"k":"bed","z":3}]';
  ok("K10 zeichengleich, mit und ohne Katalog-Datei", [soll, soll], [TK, OHNE].map((T) => JSON.stringify(T.sauberListe(alt, 3000))));
  ok("K10 schon Gesendetes bleibt beim zweiten Mal gleich", soll, JSON.stringify(TK.sauberListe(JSON.parse(soll), 3000)));
}

/* ---------- K11 bis K14 ---------- */
console.log("K11 Stelle löschen");
{
  const l = TK.punktSetzen([O(10, "stopp", 1), O(20, "ampel", 2)], 0, "querverkehr", true), w = TK.loeschen(l, 0);
  ok("K11 angelegter Fehler bleibt mit seinen Punkten, dann ohne Stelle", [{ s: 10, k: "beo", neu: true, f: ["querverkehr"] }, O(20, "ampel", 2)], w);
  ok("K11 am Fehler selbst weiter abwählbar", ["querverkehr"], TK.punkteFuer(w, 0).filter((x) => x.an).map((x) => x.c));
}
console.log("K12 „Was war es?“");
{
  const l = [O(5, "stopp", 1), O(10, "merken", 2, { g: { a: 1, m: 2, v: 0, p: [10, -30] } }), { s: 11, k: "bed", z: 2, f: ["lenkung"] }], setze = (x, o) => TK.schildSetzen(x, 1, o);
  const p = setze(l, "einparken"), st = setze(p, "stopp"), m = setze(st, "merken");
  ok("K12 merken, einparken, stopp, merken", ["einparken", "stopp", "merken"], [p, st, m].map((x) => x[1].o));
  ok("K12 nur o ändert sich (und gemerkt), alle anderen Einträge gleich", [Object.assign({}, l[1], { o: "einparken", gemerkt: true }), true, true], [p[1], p[0] === l[0], p[2] === l[2]]);
  ok("K12 benennbar", [false, true, false, true, true, false, false], [l[0], l[1], l[2], p[1], m[1], O(1, "stopp", 1, { gemerkt: "ja" }), null].map((x) => !!TK.benennbar(x)));
  ok("K12 getipptes STOP nie, unbekanntes Schild nie, Fehler nie", [l, l, l, l, l, l], [TK.schildSetzen(l, 0, "einparken"), setze(l, "gibtsnicht"), setze(l, "constructor"), setze(l, undefined), TK.schildSetzen(l, 2, "stopp"), TK.schildSetzen(l, 9, "stopp")]);
  const z = TK.zuegeSetzen(TK.zuegeSetzen(p, 1, 1), 1, 1), zs = setze(z, "stopp"), zz = setze(zs, "einparken");
  ok("K12 Zahl: nach STOP weder gezeigt noch gesendet, zurück wieder da", [["2 Korrekturzüge", 2], ["", undefined], ["2 Korrekturzüge", 2]], [z, zs, zz].map((x) => [TK.zuegeText(x[1]), TK.sauber(x[1]).kz]));
  ok("K12 gesendet wird das gewählte Schild ohne Hinweis auf die Wahl", '{"s":10,"k":"ort","o":"einparken","n":2,"kz":2}', JSON.stringify(TK.sauber(z[1])));
  // Punkt aus der allgemeinen Liste bleibt nach dem Benennen am Fehler hängen und ist nur dort abwählbar: gewollt
  const a = TK.schildSetzen(TK.punktSetzen([O(1, "merken", 1)], 0, "motor_aus", true), 0, "einparken");
  ok("K12 Punkt aus der allgemeinen Liste bleibt am Fehler, nur dort abwählbar", [["motor_aus"], false, true, undefined], [a[1].f, TK.punkteFuer(a, 0).some((x) => x.c === "motor_aus"), TK.punkteFuer(a, 1).find((x) => x.c === "motor_aus").an, TK.punktSetzen(a, 1, "motor_aus", false)[1].f]);
  const weg = new Set();
  TK.ORTE.forEach(({ o }) => { const s = TK.schildSetzen([O(1, "merken", 1)].concat(BEREICHE.map((k) => ({ s: 2, k, z: 1 }))), 0, o); s.forEach((x, i) => TK.punkteFuer(s, i).forEach((y) => { if (TK.punktSetzen(s, i, y.c, true).some((e) => TK.punkteVon(e).includes(y.c))) weg.add(y.c); })); });
  ok("K12 von „Hier merken“ aus ist jeder Punkt erreichbar", [], [].concat(...BEREICHE.map((k) => Object.keys(TK.PUNKTE[k]))).filter((c) => !weg.has(c)));
}
console.log("K13 Mit Orten");
{
  const punkte = Array.from({ length: 31 }, (_, k) => ({ a: 1000, m: k * 1000, lat: Math.round((10 + k * 0.000126) * 1e5) / 1e5, lon: -30 }));
  const roh = [O(10, "merken", 1, { g: { a: 1000, m: 10400, v: 0, p: null } }), O(20, "stopp", 2, { g: { a: 1000, m: 20400, v: 0, p: null } }), O(25, "ampel", 3)];
  const bewertet = TK.punktSetzen(TK.zuegeSetzen(TK.schildSetzen(roh, 0, "einparken"), 0, 1), 0, "bordstein", true);
  const versetzt = (l) => TG.auffrischen(l, punkte).map((x) => (x.n === 2 ? Object.assign({}, x, { g: TG.versetzen(punkte, x.g, 5) }) : x)), neu = versetzt(bewertet), ohne = versetzt(roh);
  ok("K13 f, kz und o bleiben beim Auffrischen und Versetzen", ["einparken", 1, true, ["bordstein"], 5], [neu[0].o, neu[0].kz, neu[0].gemerkt, neu[1].f, neu[2].g.v]);
  const orte = (l) => TG.zumSenden(l, TK.sauberListe(l, 100));
  ok("K13 dieselben Orte wie ohne A3", orte(ohne), orte(neu)); ok("K13 es sind wirklich zwei Orte", [1, 2], orte(neu).map((x) => x.n));
}
console.log("K14 Gekürzt");
{
  // So würde gestrichen: Zeile aus PUNKTE und jede Nennung in den Listen
  const ohne = (codes) => { let q = KATALOG; codes.forEach((c) => { q = q.replace(new RegExp(`^ +${c}: ".*\\n`, "m"), "").replace(new RegExp(`"${c}", `, "g"), "").replace(new RegExp(`, "${c}"`, "g"), ""); }); return laden(KERN, q); };
  const erg = [...KATALOG.matchAll(/^ +([a-z_]+): "[^"]+", \/\/ ergänzt$/gm)].map((x) => x[1]), kurz = ohne(["schild_ampel", "motor_aus"]);
  ok("K14 zehn ergänzte Punkte sind gekennzeichnet", 10, erg.length);
  ok("K14 ohne schild_ampel und motor_aus", [[], null, null, 6], [katalogFehler(kurz), kurz.punktFeld("schild_ampel"), kurz.punktFeld("motor_aus"), kurz.PUNKTE_ALLGEMEIN.length]);
  ok("K14 ohne alle zehn", [[], 10], [katalogFehler(ohne(erg)), erg.filter((c) => ohne(erg).punktFeld(c) === null).length]);
}
console.log("Halbe Dateien");
ok("H1 ohne Katalog-Datei: Zähler, Tasten, Schild und Senden gehen, sonst fehlt nur der Katalog", [undefined, "1 Korrekturzug", 6, "einparken"], [OHNE.punktFeld, OHNE.zuegeText(OHNE.zuegeSetzen([O(1, "einparken", 1)], 0, 1)[0]), OHNE.tasten(null).length, OHNE.schildSetzen([O(1, "merken", 1)], 0, "einparken")[0].o]);
ok("H2 Katalog ohne Kern: kein Absturz", undefined, laden(KATALOG));
ok("H3 Datei zweimal geladen: dasselbe", [], katalogFehler(laden(KERN, KATALOG, KATALOG)));

console.log(`\n${gut} von ${gut + bad} bestanden`);
if (bad) process.exit(1);
