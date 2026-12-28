// Strecke nachfahren, Stufe C1: Kern-Tests K1 bis K17 (Bauvertrag C, Abschnitt 10).
// Reines Node, kein Browser. Fester Zufall (Seed), alle Orte erfunden. Aufruf: node scripts/strecken-fuehrung-kern-test.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const SK = require("../strecken-kern.js");
const FK = require("../strecken-fuehrung-kern.js");
const QUELLE = readFileSync(new URL("../strecken-fuehrung-kern.js", import.meta.url), "utf8");

let gut = 0, schlecht = 0;
const fehler = [];
const ok = (name, bedingung, zahlen = "") => {
  if (bedingung) gut++; else { schlecht++; fehler.push(name + (zahlen ? " | " + zahlen : "")); }
  console.log((bedingung ? "  ok  " : "  ROT ") + name + (zahlen ? "  [" + zahlen + "]" : ""));
};
const titel = (t) => console.log("\n" + t);
const mitUndOhne = [true, false];
const vText = (mitV) => (mitV ? "mit v" : "ohne v");

// Kern mit gezielt veränderter Stelle (für Gegenproben). Die Stelle muss es genau einmal geben.
function variante(alt, neu) {
  if (QUELLE.split(alt).length !== 2) throw new Error("Gegenprobe: Stelle nicht genau einmal gefunden: " + alt);
  const modul = { exports: {} };
  new Function("module", "require", "window", QUELLE.replace(alt, () => neu))(modul, () => SK, undefined);
  return modul.exports;
}

/* ---------- Erfundene Welt ---------- */
const lat0 = 50.1, KOS = Math.cos((lat0 * Math.PI) / 180), GRAD = 1 / 111194.93;
let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const nrm = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283185 * rnd());
const S = (s) => { seed = s; for (let i = 0; i < 5; i++) rnd(); };
const P = (x, y) => [lat0 + y * GRAD, 8.7 + (x * GRAD) / KOS];
const inMeter = (q) => [((q[1] - 8.7) * KOS) / GRAD, (q[0] - lat0) / GRAD];
const line = (f) => FK.linie(f.map((q) => P(...q)));
const dicht = (f, d) => { const a = [f[0]]; for (let i = 1; i < f.length; i++) { const [ax, ay] = f[i - 1], [bx, by] = f[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / d)); for (let j = 1; j <= n; j++) a.push([ax + ((bx - ax) * j) / n, ay + ((by - ay) * j) / n]); } return a; };
const BLOCK = [[0, 0], [300, 0], [300, 300], [0, 300]];
const acht = []; for (let i = 0; i <= 72; i++) { const t = (i * 5 * Math.PI) / 180; acht.push([300 * Math.sin(t), 150 * Math.sin(2 * t)]); }
const treppe = []; for (let i = 0; i < 8; i++) treppe.push([i * 80, i * 80], [i * 80 + 80, i * 80]);
const FORMEN = {
  gerade: [[0, 0], [2000, 0]],
  block2: dicht([...BLOCK, ...BLOCK, [0, 0]], 40),
  acht,
  hinrueck: [[0, 0], [900, 0], [900, 10], [0, 10]],
  treppe,
  wenden: [[0, 0], [600, 0], [0, 0]],
  block2ecken: [...BLOCK, ...BLOCK, [0, 0]],
};
const perz = (a, p) => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const groesst = (a) => a.reduce((x, y) => Math.max(x, y), -Infinity);
const rund = (x) => Math.round(x);
// GPS-Fehler etwa 7 m, von Messung zu Messung zusammenhängend
const gps = (sig = 7, rho = 0.8) => { const a = Math.sqrt(1 - rho * rho) * sig; let ex = nrm() * sig, ey = nrm() * sig; return () => { ex = ex * rho + nrm() * a; ey = ey * rho + nrm() * a; return [ex, ey]; }; };
// Messung bei echtem Ort (x, y in Metern)
const messung = (x, y, t, v) => { const p = P(x, y); return { lat: p[0], lon: p[1], acc: 8, t, v }; };
const auf = (w, s) => { const q = FK.xy(w, s), a = inMeter(w.p[0]); return [q[0] + a[0], q[1] + a[1]]; };
const tempo = (v) => Math.max(4, Math.min(19, v + nrm() * 1.2)); // 4 bis 19 m/s

// Fahrt auf der echten Straße w, verglichen mit der Linie l (zu: echter Meter -> Meter der Linie)
function fahrt(K, w, l, zu, o = {}) {
  const g = gps();
  let z = K.neu(0), t = 1000, s = 0, v = 8 + rnd() * 8, h = 0;
  const halt = o.halt == null ? w.laenge * (0.3 + rnd() * 0.4) : o.halt;
  const r = { neben: false, fe: [], rueck: false, z: null };
  while (s < w.laenge + 15) {
    let vj;
    if (s >= halt && h < 60) { h++; vj = 0; } else { v = tempo(v); vj = v; s += v; }
    t += 1000;
    const c = auf(w, s), [ex, ey] = g(), n = K.weiter(l, z, messung(c[0] + ex, c[1] + ey, t, o.mitV ? vj : null));
    if (n.m < z.m - 0.01 && z.modus === "auf" && n.modus === "auf") r.rueck = true;
    z = n;
    if (z.modus === "neben") r.neben = true;
    if (z.modus === "auf") r.fe.push([s, Math.abs(z.m - zu(Math.min(s, w.laenge)))]);
    if (z.modus === "ziel") break;
  }
  r.z = z;
  return r;
}
const zahl = (rs) => ({ ziel: rs.filter((r) => r.z.modus === "ziel").length, neben: rs.filter((r) => r.neben).length, rueck: rs.filter((r) => r.rueck).length });

// Knäuel: Weg etwa E Meter in einem Feld bis 40 m um den Meter s0 der Linie (GPS wanderte bei der Aufnahme im Stand)
function knaeuel(f, s0, E, radius = 18) {
  const w = line(f), pts = [], q = FK.xy(w, s0), o = inMeter(w.p[0]), c0 = [q[0] + o[0], q[1] + o[1]];
  let i = 0;
  while (w.c[i] < s0 && i < w.p.length) pts.push(inMeter(w.p[i++]));
  let a = c0, weg = 0, n = 0;
  pts.push(c0);
  while (weg < E - 8 && n++ < 400) {
    const st = 6 + rnd() * 8; let b, k = 0;
    do { const t = rnd() * 6.283185; b = [a[0] + st * Math.cos(t), a[1] + st * Math.sin(t)]; } while (Math.hypot(b[0] - c0[0], b[1] - c0[1]) > radius && k++ < 60);
    weg += Math.hypot(b[0] - a[0], b[1] - a[1]); pts.push(b); a = b;
  }
  pts.push(c0);
  for (; i < w.p.length; i++) pts.push(inMeter(w.p[i]));
  const l = line(pts), mehr = l.laenge - w.laenge;
  return { w, l, s0, mehr, zu: (s) => (s <= s0 ? s : s + mehr) };
}

// Fahrt über Wegpunkte [x, y, Tempo, keinGps] oder { halt: Sekunden }
function weg(K, l, start, plan, o = {}) {
  let z = K.neu(o.m0 || 0), t = 1000, [x, y] = start;
  const g = gps(), log = [];
  const mess = (v, still) => {
    t += 1000; const [ex, ey] = g(); if (still) return;
    z = K.weiter(l, z, messung(x + ex, y + ey, t, o.mitV ? v : null));
    log.push({ x, y, m: z.m, modus: z.modus, gegen: z.gegen });
  };
  for (const p of plan) {
    if (p.halt) { for (let i = 0; i < p.halt; i++) mess(0); continue; }
    const [a, b, v, still] = p; let d;
    while ((d = Math.hypot(a - x, b - y)) > 0.01) { const s = Math.min(v, d); x += ((a - x) / d) * s; y += ((b - y) / d) * s; mess(v, still); }
  }
  return { log, z };
}
const ende = (r) => r.log[r.log.length - 1];
const N = 300;
const viele = (saat, fn) => { S(saat); return Array.from({ length: N }, fn); };
const G = line([[0, 0], [3000, 0]]);
const BL = line([[0, 0], ...BLOCK.slice(1), [0, 0], ...BLOCK.slice(1), [0, 0]]);
const t0 = Date.now();

/* ---------- K1, K2 ---------- */
titel("K1/K2 ganze Fahrten, je 300, GPS 7 m, 4 bis 19 m/s, 60 s Halt");
for (const [name, f] of Object.entries(FORMEN)) for (const mitV of mitUndOhne) {
  S(11); const w = line(f), rs = Array.from({ length: N }, () => fahrt(FK, w, w, (s) => s, { mitV })), e = rs.flatMap((r) => r.fe.map((x) => x[1])), z = zahl(rs);
  ok(`K1 ${name} ${vText(mitV)}: alle ziel, neben höchstens 1 %`, z.ziel === N && z.neben <= N / 100, `ziel ${z.ziel}/${N}, neben ${z.neben}`);
  ok(`K2 ${name} ${vText(mitV)}: 95 % unter 25 m`, perz(e, 0.95) < 25, `95 % ${perz(e, 0.95).toFixed(1)} m, größter ${rund(groesst(e))} m`);
}

/* ---------- K3 bis K5 ---------- */
titel("K3 Parallelstraße 100 m daneben und zurück");
for (const mitV of mitUndOhne) {
  const rs = viele(77, () => {
    const r = weg(FK, G, [0, 0], [[800, 0, 12], [800, 100, 8], [1500, 100, 12], [1500, 0, 8], [2500, 0, 12]], { mitV }), i = r.log.findIndex((q) => q.modus === "neben");
    return { nach: i < 0 ? 999 : r.log[i].y + Math.max(0, r.log[i].x - 800), auf: ende(r).modus === "auf", fe: Math.abs(ende(r).m - 2500) };
  });
  const nach = rs.map((x) => x.nach), fe = rs.map((x) => x.fe);
  ok(`K3 ${vText(mitV)}: „neben“ nach höchstens 100 m`, groesst(nach) <= 100, `${rund(Math.min(...nach))} bis ${rund(groesst(nach))} m`);
  ok(`K3 ${vText(mitV)}: danach „auf“ an der richtigen Stelle (höchstens 40 m)`, rs.every((x) => x.auf) && groesst(fe) <= 40, `auf ${rs.filter((x) => x.auf).length}/${N}, größter Fehler ${rund(groesst(fe))} m`);
}

titel("K4 Abkürzung im doppelten Block");
for (const mitV of mitUndOhne) {
  const rs = viele(77, () => {
    const r = weg(FK, BL, [0, 0], [[150, 0, 10], [150, 150, 9], [150, 300, 9], [0, 300, 10], [0, 0, 10], [300, 0, 10], [300, 250, 10]], { mitV });
    return { zweite: ende(r).modus === "auf" && Math.abs(ende(r).m - 1750) < 40, rueck: r.log.some((q, i) => i && q.modus === "auf" && r.log[i - 1].modus === "auf" && q.m < r.log[i - 1].m - 0.01) };
  });
  const zweite = rs.filter((x) => x.zweite).length, rueck = rs.filter((x) => x.rueck).length;
  ok(`K4 ${vText(mitV)}: steigt auf der späteren Runde ein, nie rückwärts`, zweite === N && rueck === 0, `spätere Runde ${zweite}/${N}, rückwärts ${rueck}`);
}

titel("K5 umgedreht, Gegenrichtung beim Suchen, nur überquert");
for (const mitV of mitUndOhne) {
  const um = viele(77, () => { const r = weg(FK, G, [0, 0], [[800, 0, 12], { halt: 5 }, [200, 0, 12]], { mitV }); return { neben: r.log.some((q) => q.modus === "neben"), gegen: ende(r).gegen, wieder: ende(r).modus === "auf" }; });
  const neben = um.filter((x) => x.neben).length, gegen = um.filter((x) => x.gegen).length;
  ok(`K5 ${vText(mitV)}: umgedreht immer „neben“, „gegen“ mindestens 97 von 100`, neben === N && gegen >= 0.97 * N, `neben ${neben}/${N}, gegen ${gegen}/${N}`);
  const such = viele(77, () => weg(FK, G, [900, 0], [[100, 0, 12]], { mitV, m0: 500 }).log.some((q) => q.modus === "auf")).filter(Boolean).length;
  ok(`K5 ${vText(mitV)}: Gegenrichtung beim Suchen: nie ein Einstieg`, such === 0, `${such}/${N}`);
  const quer = viele(77, () => weg(FK, G, [300, -300], [[300, 300, 12]], { mitV, m0: 300 }).log.some((q) => q.modus === "auf")).filter(Boolean).length;
  ok(`K5 ${vText(mitV)}: nur überquert: höchstens 4 von 100 steigen ein`, quer <= 0.04 * N, `${quer}/${N}`);
}

/* ---------- K6 ---------- */
titel("K6 10 Minuten Stand mit springendem GPS");
for (const mitV of mitUndOhne) {
  const rs = viele(77, () => { const r = weg(FK, G, [0, 0], [[700, 0, 12], { halt: 600 }], { mitV }); return { auf: ende(r).modus === "auf", neben: r.log.some((q) => q.modus === "neben"), weiter: ende(r).m - r.log[r.log.length - 601].m }; });
  const w = rs.map((x) => x.weiter);
  ok(`K6 ${vText(mitV)}: bleibt „auf“, höchstens 50 m weiter`, rs.every((x) => x.auf && !x.neben) && groesst(w) <= 50, `auf ${rs.filter((x) => x.auf).length}/${N}, weiter höchstens ${rund(groesst(w))} m`);
}
for (const [rausch, grenze] of [[0.4, 5], [0.8, 50]]) {
  S(4); const w = [], l = line(FORMEN.gerade);
  for (let i = 0; i < 200; i++) {
    let z = FK.neu(0), t = 1000, s = 0, m0 = 0; const g = gps();
    for (let k = 0; k < 700; k++) { const v = k < 60 ? 10 : 0; s += v; t += 1000; const [ex, ey] = g(); z = FK.weiter(l, z, messung(s + ex, ey, t, v || rnd() * rausch)); if (k === 62) m0 = z.m; }
    w.push(z.m - m0);
  }
  ok(`K6 springendes f.v im Stand bis ${rausch} m/s: höchstens ${grenze} m weiter`, groesst(w) <= grenze, `Median ${rund(perz(w, 0.5))}, 95 % ${rund(perz(w, 0.95))}, größter ${rund(groesst(w))} m`);
}

/* ---------- K7 ---------- */
titel("K7 Lücke, Tunnel, Einstieg in der zweiten Runde (mit Math.min(dt, 15))");
const FK_OHNE15 = variante("n.v * Math.min(dt, 15)", "n.v * dt");
const k7 = (K, mitV, linie, start, plan, ziel, o = {}) => {
  const rs = viele(77, () => { const r = weg(K, linie, start, plan, Object.assign({ mitV }, o)); return { auf: ende(r).modus === "auf", fe: Math.abs(ende(r).m - ziel), neben: r.log.some((q) => q.modus === "neben") }; });
  return { auf: rs.filter((x) => x.auf).length, fe: groesst(rs.map((x) => x.fe)), med: perz(rs.map((x) => x.fe), 0.5), neben: rs.filter((x) => x.neben).length };
};
const k7text = (r) => `auf ${r.auf}/${N}, Fehler Median ${rund(r.med)} m, größter ${rund(r.fe)} m, „neben“ ${r.neben}`;
for (const mitV of mitUndOhne) for (const [name, linie, start, plan, ziel, o] of [
  ["Lücke 250 m", G, [0, 0], [[700, 0, 14], [950, 0, 14, 1], [1500, 0, 14]], 1500],
  ["Tunnel 1,2 km", G, [0, 0], [[700, 0, 14], [1900, 0, 14, 1], [2600, 0, 14]], 2600],
  ["Einstieg km 1,1 im doppelten Block", BL, [0, 130], [[0, 0, 9], [300, 0, 10], [300, 250, 10]], 1750, { m0: 1100 }],
]) {
  const r = k7(FK, mitV, linie, start, plan, ziel, o);
  ok(`K7 ${name} ${vText(mitV)}: danach richtig weiter (höchstens 40 m)`, r.auf === N && r.fe <= 40, k7text(r));
  console.log(`      zum Vergleich ohne die 15-s-Grenze: ${k7text(k7(FK_OHNE15, mitV, linie, start, plan, ziel, o))}`);
}
// Wozu die Grenze 15 s da ist (00 Punkt 10): App lange weg, Auto steht. Zahlen mit und ohne Grenze.
titel("K7 Zusatz: App T s weg, Auto steht (A) oder fährt (B). „falsch“ = 30 s nach Rückkehr noch über 200 m daneben oder zu früh am Ziel");
function pause(K, form, art, T, mitV) {
  S(9); let falsch = 0, neben = 0, max = 0;
  const w = line(FORMEN[form]);
  for (let k = 0; k < N; k++) {
    let z = K.neu(0), t = 1e7, s = 0, v = 10, i = 0, g20 = 0, nb = false; const g = gps(), wann = 12 + Math.floor(rnd() * 25);
    while (s < w.laenge + 15) {
      i++; t += 1000;
      if (i >= wann && i < wann + T) { if (art === "B") { v = tempo(v); s += v; } else if (i >= wann + T - 3) { v = 8; s += v; } else v = 0; g(); continue; }
      v = tempo(v); s += v; const [ex, ey] = g(), c = auf(w, s);
      z = K.weiter(w, z, messung(c[0] + ex, c[1] + ey, t, mitV ? v : null));
      if (z.modus === "neben") nb = true;
      if (z.modus === "auf" && i >= wann + T) { const e = Math.abs(z.m - s); max = Math.max(max, e); if (i > wann + T + 30) g20 = Math.max(g20, e); }
      if (z.modus === "ziel") break;
    }
    if (nb) neben++;
    if (g20 > 200 || (z.modus === "ziel" && s < w.laenge - 100)) falsch++;
  }
  return { falsch, neben, max };
}
const summe = { A: [0, 0, 0, 0], B: [0, 0, 0, 0] };
for (const form of ["block2", "wenden", "hinrueck", "acht"]) for (const art of ["A", "B"]) for (const T of [30, 60, 120]) for (const mitV of mitUndOhne) {
  const a = pause(FK, form, art, T, mitV), b = pause(FK_OHNE15, form, art, T, mitV), s = summe[art];
  s[0] += a.falsch; s[1] += b.falsch; s[2] += a.neben; s[3] += b.neben;
  console.log(`      ${form.padEnd(8)} ${art} ${String(T).padStart(3)} s ${vText(mitV).padEnd(6)} mit Grenze: falsch ${a.falsch}, neben ${a.neben}, größter ${rund(a.max)} m | ohne: falsch ${b.falsch}, neben ${b.neben}, größter ${rund(b.max)} m`);
}
ok("K7 Zusatz: Auto steht: die 15-s-Grenze hilft (weniger falsche Runden als ohne)", summe.A[0] < summe.A[1], `falsch ${summe.A[0]} statt ${summe.A[1]}, neben ${summe.A[2]} statt ${summe.A[3]} (von ${24 * N} Fahrten)`);
console.log(`      Auto fährt (Grenze laut 3.3): falsch ${summe.B[0]} mit, ${summe.B[1]} ohne; neben ${summe.B[2]} mit, ${summe.B[3]} ohne (von ${24 * N} Fahrten)`);

/* ---------- K8 ---------- */
titel("K8 schlechte Messungen und Sprünge");
{
  S(5); const basis = weg(FK, G, [0, 0], [[700, 0, 12]], { mitV: true }).z, f = (o) => Object.assign(messung(712, 0, basis.t + 1000, 12), o), w = (o) => FK.weiter(G, basis, f(o));
  ok("K8 Ausgangslage „auf“", basis.modus === "auf", `m ${rund(basis.m)}`);
  ok("K8 ungenau (26 m), gleiche, alte Zeit, unter 400 ms, NaN: Zustand unverändert", [{ acc: 26 }, { t: basis.t }, { t: basis.t - 5 }, { t: basis.t + 399 }, { lat: NaN }, { lon: NaN }, { t: NaN }, { acc: NaN }, { acc: -1 }].every((o) => w(o) === basis) && FK.weiter(G, basis, null) === basis);
  ok("K8 genau 400 ms danach zählt", w({ t: basis.t + 400 }) !== basis && w({ t: basis.t + 400 }).t === basis.t + 400);
  ok("K8 25 m Genauigkeit zählt noch", w({ acc: 25 }) !== basis);
  const weit = P(2700, 0), sprung = (z, i) => FK.weiter(G, z, { lat: weit[0], lon: weit[1], acc: 8, t: basis.t + i * 1000, v: 0 });
  let z = sprung(basis, 1);
  ok("K8 Sprung von 2 km: Fortschritt und modus unverändert", z.m === basis.m && z.modus === basis.modus && z.sprung === 1);
  z = sprung(sprung(z, 2), 3);
  ok("K8 drei Sprünge nacheinander: neuer Bezug", z.anker === null && z.sprung === 0 && z.m === basis.m && z.modus === "auf");
  for (let i = 4; i <= 12; i++) z = FK.weiter(G, z, messung(700 + (i - 3) * 12, 0, basis.t + i * 1000, 12));
  ok("K8 danach kein Hängen", z.modus === "auf" && Math.abs(z.m - 808) < 25, `m ${rund(z.m)} bei echt 808`);
}

/* ---------- K9 ---------- */
titel("K9 kaputte Linie, große Linie, Eingaben eingefroren");
const frieren = (o) => { if (o && typeof o === "object") { Object.values(o).forEach(frieren); Object.freeze(o); } return o; };
ok("K9 null, leer, ein Punkt, lauter gleiche Punkte, Unsinn: null", [null, undefined, [], [P(0, 0)], [P(0, 0), P(0, 0), P(0, 0)], "abc", [[NaN, 1], null, P(0, 0)]].every((p) => FK.linie(p) === null));
{
  const p = []; for (let i = 0; i < 5000; i++) p.push(P(i * 6, 20 * Math.sin(i / 20)));
  frieren(p); const l = FK.linie(p), mk = frieren([{ typ: "stopp", lat: p[100][0], lon: p[100][1], m: 0 }]);
  let z = FK.neu(0), dauer = 0, geworfen = "";
  try {
    for (let i = 0; i < 2000; i++) { const f = frieren({ lat: p[i * 2][0], lon: p[i * 2][1], acc: 8, t: 1000 + i * 1000, v: 12 }); frieren(z); const a = process.hrtime.bigint(); z = FK.weiter(l, z, f); dauer += Number(process.hrtime.bigint() - a) / 1e6; }
    const li = frieren([FK.tempo(z)]); FK.stand(li, z.t); FK.rollt(li, z.t); FK.neueUhr(frieren(z)); const st = frieren(FK.stellen(l, mk)); FK.naechsteStelle(st, mk, 0, "2026-12-26"); FK.meterVon(l, mk[0]); FK.einstiege(l, frieren({ lat: p[5][0], lon: p[5][1] })); FK.luftlinie(l, 0, { lat: p[5][0], lon: p[5][1] }); FK.zumStart(l, 100);
  } catch (e) { geworfen = e.message; }
  ok("K9 eingefrorene Eingaben werden nie geändert", !geworfen, geworfen);
  ok("K9 5000 Punkte: unter 2 ms je Messung", dauer / 2000 < 2 && z.modus === "auf", `${(dauer / 2000).toFixed(3)} ms, modus ${z.modus}`);
  ok("K9 jeder gültige Punkt bleibt stehen, Länge wie SK.laenge", l.p.length === p.length && l.p.every((q, i) => q === p[i]) && Math.abs(l.laenge - SK.laenge(p)) < 1e-6);
  const mitLuecken = FK.linie([P(0, 0), null, [NaN, 8], P(10, 0), P(10, 0), P(20, 0)]);
  ok("K9 ungültige Punkte fallen weg, doppelte bleiben", mitLuecken.p.length === 4 && Math.abs(mitLuecken.laenge - 20) < 0.2);
}
{
  const ohne = {}; new Function("module", "require", "window", QUELLE)(undefined, undefined, ohne);
  const mit = { SK }; new Function("module", "require", "window", QUELLE)(undefined, undefined, mit);
  ok("K9 Browser: ohne SK kein FK, mit SK window.FK", !ohne.FK && typeof mit.FK.weiter === "function");
  ok("K9 Kern liest keine Uhr, kein Netz, keinen Speicher", !/Date\.|performance\.|timestamp|fetch\(|localStorage|sessionStorage|console\./.test(QUELLE));
}

/* ---------- K10 ---------- */
titel("K10 Ziel-Link, nächste Stelle, Luftlinie");
{
  const l = line(FORMEN.gerade), url = FK.zumStart(l, 500), o = FK.ort(l, 500);
  ok("K10 zumStart enthält nur das Ziel", url === `https://www.google.com/maps/dir/?api=1&destination=${o[0]}%2C${o[1]}&travelmode=driving` && !/origin|waypoints/.test(url));
  const mk = [{ typ: "stopp" }, { typ: "baustelle", bis: "2026-12-25" }, { typ: "baustelle", bis: "2026-12-26" }, { typ: "baustelle" }], st = [{ i: 0, m: 100 }, { i: 1, m: 200 }, { i: 2, m: 300 }, { i: 3, m: 400 }], n = (m) => FK.naechsteStelle(st, mk, m, "2026-12-26");
  ok("K10 Baustelle bis gestern aus, bis heute an, ohne Datum an", n(100).i === 2 && n(100).in_m === 200 && n(300).i === 3);
  ok("K10 mindestens 10 m voraus, sonst null", n(90).i === 0 && n(90).in_m === 10 && n(91).i === 2 && n(391) === null && FK.naechsteStelle([], mk, 0, "2026-12-26") === null);
  const p = P(500, 300), d = FK.luftlinie(l, 500, { lat: p[0], lon: p[1] });
  ok("K10 Luftlinie zum Einstieg, ohne Position null", Math.abs(d - 300) < 2 && FK.luftlinie(l, 500, null) === null, `${rund(d)} m bei echt 300`);
}

/* ---------- K11 ---------- */
titel("K11 Schilder auf die Linie legen");
{
  const mk = (x, y, m = 0) => { const p = P(x, y); return { typ: "stopp", lat: p[0], lon: p[1], m }; };
  const gerade = line([[0, 0], [1000, 0]]), a = FK.stellen(gerade, [mk(400, 0)]);
  ok("K11 Gerade mit 2 Punkten, gespeichertes m = 0: höchstens 25 m daneben", a.length === 1 && a[0].haupt && Math.abs(a[0].m - 400) <= 25 && FK.meterVon(gerade, mk(400, 0)) === a[0].m, `m ${a[0] && a[0].m} bei echt 400`);
  for (const E of [43, 80]) {
    S(4); const d = [];
    for (let i = 0; i < 500; i++) { const K = knaeuel(FORMEN.gerade, 900, E), s = 700 + rnd() * 400, q = P(s, nrm() * 4), x = FK.stellen(K.l, [{ lat: q[0], lon: q[1], m: 0 }]).find((y) => y.haupt); d.push(x ? Math.abs(inMeter(FK.ort(K.l, x.m))[0] - s) : 999); }
    ok(`K11 neben und in einem Knäuel (Weg ${E} m): höchstens 25 m daneben`, groesst(d) <= 25, `größter ${groesst(d).toFixed(1)} m in 500 Fällen`);
  }
  const zwei = FK.stellen(line(FORMEN.block2ecken), [mk(150, 0, 150)]);
  ok("K11 Block zweimal: zwei Einträge", zwei.length === 2 && Math.abs(zwei[0].m - 150) <= 2 && Math.abs(zwei[1].m - 1350) <= 2 && zwei.filter((x) => x.haupt).length === 1, zwei.map((x) => x.m).join(", "));
  const hr = line([[0, 0], [900, 0], [900, 6], [0, 6]]), hin = FK.stellen(hr, [mk(300, 0, 0)]), rueck = FK.stellen(hr, [mk(300, 6, 0)]);
  ok("K11 hin und zurück 6 m versetzt: nur die eigene Richtung", hin.length === 1 && Math.abs(hin[0].m - 300) <= 2 && rueck.length === 1 && Math.abs(rueck[0].m - 1506) <= 2, `hin ${hin.map((x) => x.m)}, zurück ${rueck.map((x) => x.m)}`);
  const kreuz = line([[0, 0], [600, 0], [600, 300], [300, 300], [300, -300]]), k = FK.stellen(kreuz, [mk(300, 0, 300)]);
  ok("K11 Kreuzung: nur die eigene Straße", k.length === 1 && Math.abs(k[0].m - 300) <= 2, k.map((x) => x.m).join(", "));
  ok("K11 60 m neben der Linie: kein Eintrag, meterVon null", FK.stellen(gerade, [mk(500, 60)]).length === 0 && FK.meterVon(gerade, mk(500, 60)) === null);
  ok("K11 45 m: kein Eintrag, 38 m: Eintrag", FK.stellen(gerade, [mk(500, 45)]).length === 0 && FK.stellen(gerade, [mk(500, 38)]).length === 1);
  ok("K11 kaputte Eingaben", FK.stellen(gerade, null).length === 0 && FK.stellen(gerade, [null, {}, { lat: "1", lon: 2 }]).length === 0 && FK.meterVon(null, mk(1, 0)) === null);
}

/* ---------- K12 ---------- */
titel("K12 Rückwärtsfahren mit 2 m/s");
for (const d of [10, 20, 40, 60, 100]) for (const mitV of mitUndOhne) {
  const rs = viele(77, () => {
    const r = weg(FK, G, [0, 0], [[800, 0, 12], { halt: 5 }, [800 - d, 0, 2], { halt: 5 }, [1500, 0, 12]], { mitV }), ab = r.log.findIndex((p) => p.x >= 800) + 10;
    return { neben: r.log.some((q) => q.modus === "neben"), fe: groesst(r.log.filter((q, i) => i > ab && q.x > 1050).map((q) => (q.modus === "auf" ? Math.abs(q.m - q.x) : 500))) };
  });
  const neben = rs.filter((x) => x.neben).length, fe = groesst(rs.map((x) => x.fe));
  if (d <= 20) ok(`K12 ${d} m ${vText(mitV)}: nie „neben“`, neben === 0 && fe <= 40, `neben ${neben}/${N}, ab 250 m danach größter Fehler ${rund(fe)} m`);
  else ok(`K12 ${d} m ${vText(mitV)}: ab 250 m danach „auf“, höchstens 40 m falsch`, fe <= 40, `neben ${neben}/${N}, größter Fehler ${rund(fe)} m`);
}

/* ---------- K13 ---------- */
titel("K13 Knäuel in der Linie (Feld bis 40 m), je 300 Fahrten, jede zweite hält dort 60 s");
function k13(K, form, E, mitV) {
  S(23); const L = line(FORMEN[form]).laenge, rs = [], nach = []; let mehr = 0;
  for (let i = 0; i < N; i++) {
    const s0 = 60 + rnd() * (L - 160), kn = knaeuel(FORMEN[form], s0, E); mehr += kn.mehr / N;
    const r = fahrt(K, kn.w, kn.l, kn.zu, { mitV, halt: i % 2 ? s0 : undefined });
    rs.push(r); for (const [s, d] of r.fe) if (s > s0 + 100) nach.push(d);
  }
  return Object.assign(zahl(rs), { mehr, p95: perz(nach, 0.95) });
}
// E ist der Regler des Knäuels wie in den Vorlagen; die Linie wird dabei mindestens so viel länger wie „weg“ (also eher härter)
const KNAEUEL = [{ weg: 45, E: 43, zielMin: N, p95: 25 }, { weg: 85, E: 80, zielMin: 0.98 * N, p95: 40 }];
const k13gut = (r, k) => r.neben <= N / 100 && r.ziel >= k.zielMin && r.rueck === 0 && r.p95 < k.p95;
const k13text = (r) => `Weg ${rund(r.mehr)} m, ziel ${r.ziel}/${N}, neben ${r.neben}, rückwärts ${r.rueck}, 95 % ${r.p95.toFixed(0)} m`;
for (const k of KNAEUEL) for (const form of Object.keys(FORMEN)) for (const mitV of mitUndOhne) {
  const r = k13(FK, form, k.E, mitV);
  ok(`K13 ${k.weg} m ${form} ${vText(mitV)}`, k13gut(r, k) && r.mehr >= k.weg, k13text(r));
}
titel("K13 feste Stellen: Anfang, Ecke, zweite Runde, Wendepunkt");
for (const k of KNAEUEL) for (const [name, f, s0] of [["ganz am Anfang (10 m)", FORMEN.gerade, 10], ["Anfang (40 m)", FORMEN.gerade, 40], ["an der Ecke", FORMEN.treppe, 640], ["zweite Runde", FORMEN.block2ecken, 1350], ["am Wendepunkt", FORMEN.wenden, 590]]) for (const mitV of mitUndOhne) {
  S(3); const rs = [];
  for (let i = 0; i < N; i++) { const kn = knaeuel(f, s0, k.E); rs.push(fahrt(FK, kn.w, kn.l, kn.zu, { mitV, halt: i % 2 ? s0 : undefined })); }
  const z = zahl(rs);
  ok(`K13 ${k.weg} m ${name} ${vText(mitV)}: nie „neben“, immer „ziel“`, z.neben === 0 && z.ziel === N && z.rueck === 0, `ziel ${z.ziel}/${N}, neben ${z.neben}`);
}
titel("K13 nachgespielte Aufnahmen: 6 Halte je 40 s, GPS wandert im Stand (SK.punktPruefen, SK.zumSpeichern)");
{
  const w = line([[0, 0], [2800, 0]]), HALTE = [400, 800, 1200, 1600, 2000, 2400];
  const aufnahme = (sig) => {
    const pts = [], halte = HALTE.slice(), o = inMeter(w.p[0]); let le = null, ex = 0, ey = 0, s = 0, t = 0;
    const schritt = (v) => { s = Math.min(w.laenge, s + v); t += 1000; ex = 0.92 * ex + nrm() * sig * 0.392; ey = 0.92 * ey + nrm() * sig * 0.392; const q = FK.xy(w, s), p = P(q[0] + o[0] + ex, q[1] + o[1] + ey), pos = { lat: p[0], lon: p[1], acc: 8, t }; if (SK.punktPruefen(pos, le) === "ok") { pts.push(p); le = pos; } };
    while (s < w.laenge - 1) { schritt(10); if (halte.length && s >= halte[0]) { halte.shift(); for (let i = 0; i < 40; i++) schritt(0); } }
    return SK.zumSpeichern(pts, [], { ohneKuerzen: true }).punkte;
  };
  for (const sig of [2, 4, 6]) {
    S(5); const rs = [], laenger = [];
    for (let i = 0; i < 200; i++) { const l = FK.linie(aufnahme(sig)); laenger.push(l.laenge - w.laenge); for (const mitV of mitUndOhne) rs.push(fahrt(FK, w, l, (s) => s, { mitV, halt: HALTE[i % 6] })); }
    const z = zahl(rs);
    ok(`K13 Aufnahme, GPS wandert ${sig} m: nie „neben“, alle „ziel“`, z.neben === 0 && z.ziel === rs.length, `ziel ${z.ziel}/${rs.length}, neben ${z.neben}, Linie länger (Median) ${rund(perz(laenger, 0.5))} m`);
  }
}
titel("K13 Gegenprobe: ohne die zweite Suche 150 m voraus");
{
  const K = variante("if (!alle.length) alle = suche(z.m + weit + 150);", "");
  let rot = 0, neben = 0, faelle = 0;
  for (const form of Object.keys(FORMEN)) for (const mitV of mitUndOhne) { const r = k13(K, form, KNAEUEL[1].E, mitV); faelle++; if (!k13gut(r, KNAEUEL[1])) rot++; neben = Math.max(neben, r.neben); }
  ok("K13 Gegenprobe: ohne zweite Suche wird der Test bei 85 m rot", rot > 0, `${rot} von ${faelle} Fällen rot, „neben“ bis ${neben}/${N}`);
}

/* ---------- K14 ---------- */
titel("K14 Stand und Rollen");
{
  const T = (a, eigen = false) => a.map(([s, langsam]) => ({ t: s * 1000, langsam, eigen }));
  ok("K14 mit f.v: zwei langsame Messungen über 3 s", FK.stand(T([[1, true], [4, true]]), 4000) === true && FK.stand(T([[1, true], [3, true]]), 3000) === false);
  ok("K14 ohne f.v erst über 5 s", FK.stand(T([[1, true], [5, true]], true), 5000) === false && FK.stand(T([[1, true], [6, true]], true), 6000) === true);
  ok("K14 eine langsame Messung und Ausfall: kein Stand", FK.stand(T([[1, true]]), 9000) === false && FK.stand([], 1) === false);
  ok("K14 letzte Messung 15 s alt gilt, 16 s nicht", FK.stand(T([[1, true], [4, true]]), 19000) === true && FK.stand(T([[1, true], [4, true]]), 20000) === false);
  ok("K14 Lücke über 15 s zwischen zwei Messungen zählt nicht", FK.stand(T([[1, true], [17, true]]), 17000) === false);
  ok("K14 unbekanntes Tempo ist nie Stand und nie Rollen", FK.stand(T([[1, null], [5, null]]), 5000) === false && FK.rollt(T([[1, null], [5, null]]), 5000) === false);
  ok("K14 rollt", FK.rollt(T([[1, false], [4, false]]), 4000) === true && FK.stand(T([[1, false], [4, false]]), 4000) === false);
  ok("K14 FK.tempo: null vor der ersten Geschwindigkeit, Schwelle 0,6 mit und 1,5 ohne f.v", FK.tempo(FK.neu(0)).langsam === null && FK.tempo({ t: 1, v: 1, bekannt: true, grenze: 0.6 }).langsam === false && FK.tempo({ t: 1, v: 1, bekannt: true, grenze: 1.5 }).langsam === true);
  const l = line(FORMEN.gerade); let z = FK.neu(0), t = 1000, s = 100, falsch = 0; const li = [];
  const mess = () => { const p = FK.ort(l, s); z = FK.weiter(l, z, { lat: p[0], lon: p[1], acc: 8, t, v: null }); li.push(FK.tempo(z)); return FK.stand(li, t); };
  for (let i = 0; i < 20; i++) { t += 1000; mess(); }
  ok("K14 vorher Stand, nach 16 s ohne Messung nicht mehr", FK.stand(li, t) === true && FK.stand(li, t + 16000) === false);
  t += 20000; s = 400; for (let i = 0; i < 20; i++) { t += 1000; s += 14; if (mess()) falsch++; }
  ok("K14 nach Lücke von 20 s und Fahrt mit 14 m/s nie Stand", falsch === 0, `${falsch}`);
}
titel("K14 ganze Fahrten 4 bis 19 m/s mit 60 s Halt, je 300");
for (const sig of [3, 4, 7, 10]) for (const art of ["mit v", "ohne v", "v 2 s spät"]) {
  S(7); let fn = 0, frueh = 0, spaet = 0, nie = 0; const erst = [], roll = [];
  const w = line(FORMEN.gerade);
  for (let k = 0; k < N; k++) {
    let z = FK.neu(0), t = 1000, s = 0, v = 10, h = 0, seit = null, e = null, r = null; const li = [], alt = [10, 10], g = gps(sig, sig < 5 ? 0.92 : 0.8);
    while (s < 1500) {
      let vj;
      if (s >= 700 && h < 60) { h++; vj = 0; seit = 0; } else { v = tempo(v); vj = v; s += v; if (seit != null) seit++; }
      alt.push(vj); const spaeter = alt.shift();
      t += 1000; const c = auf(w, s), [ex, ey] = g();
      z = FK.weiter(w, z, messung(c[0] + ex, c[1] + ey, t, art === "mit v" ? vj : art === "ohne v" ? null : spaeter));
      li.push(FK.tempo(z));
      const st = FK.stand(li, t);
      if (vj === 0) { if (st && e == null) e = h; continue; }
      fn++;
      if (st) { if (seit != null && seit <= 5 && art !== "mit v") frueh = Math.max(frueh, seit); else spaet++; }
      if (seit != null && r == null && FK.rollt(li, t)) r = seit;
    }
    if (e == null) nie++; else erst.push(e);
    roll.push(r == null ? 999 : r);
  }
  const grenze = art === "ohne v" ? 12 : art === "mit v" ? 5 : null;
  const info = `falscher Stand ${spaet}/${fn} Messungen` + (art === "mit v" ? "" : `, erlaubt nach Anfahren bis ${frueh} s`) + `; erster Stand Median ${perz(erst, 0.5)} s, 95 % ${perz(erst, 0.95)} s, nie ${nie}/${N}; rollt nach höchstens ${groesst(roll)} s`;
  ok(`K14 GPS ${sig} m ${art}: in Fahrt nie Stand${art === "mit v" ? "" : " (ausser ersten 5 s nach Anfahren)"}`, spaet === 0, info);
  if (grenze) ok(`K14 GPS ${sig} m ${art}: rollt spätestens nach ${grenze} s`, groesst(roll) <= grenze, `${groesst(roll)} s`);
}
for (const sig of [3, 7, 10]) {
  S(7); let st = 0, n = 0; const w = line(FORMEN.gerade);
  for (let k = 0; k < N; k++) {
    let z = FK.neu(0), t = 1000, s = 0; const li = [], g = gps(sig);
    for (let i = 0; i < 150; i++) { const v = i < 30 ? 10 : 1; s += v; t += 1000; const c = auf(w, s), [ex, ey] = g(); z = FK.weiter(w, z, messung(c[0] + ex, c[1] + ey, t, v)); li.push(FK.tempo(z)); if (i > 30) { n++; if (FK.stand(li, t)) st++; } }
  }
  ok(`K14 Rollen mit 1 m/s und f.v, GPS ${sig} m: nie Stand`, st === 0, `${st}/${n}`);
}
{
  const l = line(FORMEN.block2ecken), a = P(150, 0), b = P(150, -40), e = FK.einstiege(l, { lat: a[0], lon: a[1] });
  ok("K14 einstiege: Block zweimal zwei Meter, 40 m daneben keinen", e.length === 2 && Math.abs(e[0] - 150) <= 2 && Math.abs(e[1] - 1350) <= 2 && FK.einstiege(l, { lat: b[0], lon: b[1] }).length === 0 && FK.einstiege(l, null).length === 0, e.join(", "));
  const drei = FK.einstiege(line(dicht([...BLOCK, ...BLOCK, ...BLOCK, ...BLOCK, [0, 0]], 40)), { lat: a[0], lon: a[1] });
  ok("K14 einstiege: höchstens 3, der Reihe nach", drei.length === 3 && drei[0] < drei[1] && drei[1] < drei[2], drei.join(", "));
}

/* ---------- K15 ---------- */
titel("K15 Schritttempo ab Meter 500, je 300 Fahrten");
function k15(K, form, vk, lang, mitV) {
  S(9); let neben = 0; const fe = [], w = line(FORMEN[form]);
  for (let i = 0; i < N; i++) {
    let z = K.neu(0), t = 1000, s = 0, nb = false; const g = gps();
    while (s < 500 + lang + 300) {
      const kriecht = s >= 500 && s < 500 + lang, v = kriecht ? vk : 10; s += v; t += 1000;
      const c = auf(w, s), [ex, ey] = g(); z = K.weiter(w, z, messung(c[0] + ex, c[1] + ey, t, mitV ? v : null));
      if (z.modus === "neben") nb = true;
      if (kriecht && s > 520) fe.push(Math.abs(s - z.m));
    }
    if (nb) neben++;
  }
  return { neben, p95: perz(fe, 0.95), max: groesst(fe) };
}
const k15gut = (r) => r.neben === 0 && r.p95 < 25;
const k15text = (r) => `neben ${r.neben}/${N}, 95 % ${rund(r.p95)} m, größter ${rund(r.max)} m`;
for (const form of ["gerade", "block2"]) for (const vk of [1, 1.4, 2]) for (const lang of [100, 250]) for (const mitV of mitUndOhne) {
  const r = k15(FK, form, vk, lang, mitV);
  ok(`K15 ${form} ${vk} m/s ${lang} m ${vText(mitV)}`, k15gut(r), k15text(r));
}
{
  const K = variante("n.grenze = echt ? 0.6 : 1.5;", "n.grenze = 1.5;");
  for (const vk of [1, 1.4]) {
    const r = k15(K, "gerade", vk, 250, true);
    ok(`K15 Gegenprobe feste Schwelle 1,5 bei ${vk} m/s mit v: rot`, !k15gut(r), k15text(r));
  }
}

/* ---------- K16 ---------- */
titel("K16 Vorschau in Schritten von 13,9 m und Einstieg alle 5 m");
for (const [name, f] of Object.entries(FORMEN)) {
  const l = line(f);
  let z = FK.neu(0), t = 1000, s = 0, neben = 0, k = 0;
  while (z.modus !== "ziel" && k++ < 5000) { z = FK.weiter(l, z, FK.probe(l, s, 13.9, t)); s = Math.min(l.laenge, s + 13.9); t += 1000; if (z.modus === "neben") neben++; }
  ok(`K16 ${name}: „ziel“, nie „neben“`, z.modus === "ziel" && neben === 0, `${k} Schritte`);
  let max = 0, maxWende = 0, fe = 0, nichtZiel = 0, faelle = 0, spaet = 0;
  for (let m0 = 0; m0 <= l.laenge - 100; m0 += 5) {
    let y = FK.neu(m0), u = 1000, r = m0, i = 0, nb = false;
    while (i < 40) { y = FK.weiter(l, y, FK.probe(l, r, 13.9, u)); i++; if (y.modus !== "suche") break; r = Math.min(l.laenge, r + 13.9); u += 1000; }
    faelle++;
    const wende = name === "wenden" && m0 > l.laenge / 2 - 80 && m0 < l.laenge / 2;
    if (wende) maxWende = Math.max(maxWende, i); else max = Math.max(max, i);
    if (y.modus !== "auf" || i > (wende ? 10 : 6)) spaet++;
    fe = Math.max(fe, Math.abs(y.m - r));
    for (let g = 0; y.modus !== "ziel" && g < 400; g++) { r = Math.min(l.laenge, r + 13.9); u += 1000; y = FK.weiter(l, y, FK.probe(l, r, 13.9, u)); if (y.modus === "neben") nb = true; }
    if (y.modus !== "ziel" || nb) nichtZiel++;
  }
  ok(`K16 ${name}: Einstieg nach höchstens 6 Schritten${name === "wenden" ? " (vor der Wende 10)" : ""}, höchstens 5 m daneben, Ende „ziel“`, spaet === 0 && fe <= 5 && nichtZiel === 0, `${faelle} Einstiege, höchstens ${max} Schritte${name === "wenden" ? `, vor der Wende ${maxWende}` : ""}, größter Fehler ${fe.toFixed(1)} m, zu spät ${spaet}, nicht ziel ${nichtZiel}`);
}

/* ---------- K17 ---------- */
titel("K17 Stoß von Messungen und zurückgestellte Uhr, doppelter Block, je 300");
function stoss(K, mitV) {
  S(5); let max = 0, ziel = 0, ueber = 0; const w = line(FORMEN.block2), pauseS = 3, d = 5;
  for (let k = 0; k < N; k++) {
    let z = K.neu(0), t = 1000, s = 0, v = 10, i = 0, g = 0, frei = 0; const rauschen = gps(), wann = 20 + Math.floor(rnd() * 30);
    while (s < w.laenge + 15) {
      v = tempo(v); s += v; t += 1000; i++;
      const [ex, ey] = rauschen(), c = auf(w, s);
      // 3 Messungen stauen sich 3 s lang und kommen dann innerhalb von 10 ms an
      let ft = t;
      if (i >= wann && i < wann + pauseS) ft = t + (wann + pauseS - 1 - i) * 1000 + (i - wann) * d; else if (i >= wann + pauseS) ft = Math.max(t, frei + Math.min(d, 1000));
      frei = ft;
      z = K.weiter(w, z, messung(c[0] + ex, c[1] + ey, ft, mitV ? v : null));
      if (z.modus === "auf" && i >= wann) g = Math.max(g, Math.abs(z.m - s));
      if (z.modus === "ziel") break;
    }
    max = Math.max(max, g); if (g >= 150) ueber++; if (z.modus === "ziel") ziel++;
  }
  return { max, ziel, ueber };
}
const stossText = (r) => `größter Fehler ${rund(r.max)} m, ziel ${r.ziel}/${N}, Fahrten ab 150 m: ${r.ueber}`;
const stossGut = (r) => r.max < 150 && r.ziel === N;
{ const r = stoss(FK, false); ok("K17 3 Messungen in 10 ms nach 3 s Pause ohne v: unter 150 m, alle ziel", stossGut(r), stossText(r)); }
{ const r = stoss(variante("f.t >= z.t + 400", "f.t > z.t"), false); ok("K17 Gegenprobe mit f.t > z.t: rot", !stossGut(r), stossText(r)); }
for (const zurueck of [60, 3600]) for (const mitV of mitUndOhne) {
  S(5); let max = 0, ziel = 0, neben = 0; const w = line(FORMEN.block2);
  for (let k = 0; k < N; k++) {
    let z = FK.neu(0), t = 1e7, s = 0, v = 10, i = 0, nb = false; const rauschen = gps(), wann = 20 + Math.floor(rnd() * 30);
    while (s < w.laenge + 15) {
      v = tempo(v); s += v; t += 1000; i++; if (i === wann) t -= zurueck * 1000;
      const [ex, ey] = rauschen(), c = auf(w, s);
      if (t < z.t) z = FK.neueUhr(z);
      z = FK.weiter(w, z, messung(c[0] + ex, c[1] + ey, t, mitV ? v : null));
      if (z.modus === "neben") nb = true;
      if (z.modus === "auf") max = Math.max(max, Math.abs(z.m - s));
      if (z.modus === "ziel") break;
    }
    if (nb) neben++; if (z.modus === "ziel") ziel++;
  }
  ok(`K17 Uhr ${zurueck} s zurück mit FK.neueUhr ${vText(mitV)}: nie „neben“, alle „ziel“, unter 60 m`, neben === 0 && ziel === N && max < 60, `neben ${neben}, ziel ${ziel}/${N}, größter Fehler ${rund(max)} m`);
}

console.log(`\n${gut} ok, ${schlecht} rot, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (schlecht) console.log("Rot:\n" + fehler.map((f) => "  " + f).join("\n"));
process.exit(schlecht ? 1 : 0);
