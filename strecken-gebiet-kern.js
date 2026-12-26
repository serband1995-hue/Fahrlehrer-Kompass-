/* Gebietskarte – Rechenkern (Bauvertrag B, Abschnitt 3). Reines Rechnen: kein Bildschirm, kein Netz, kein Speicher.
   Genutzt von strecken-gebiet.js (Bildschirm), strecken.js (Schild nachtragen) und scripts/strecken-gebiet-kern-test.mjs.
   Eingaben werden nie verändert. Kaputtes wird übersprungen.

   Maße:
   - Ebene: Meter, x nach Osten, y nach Norden.
   - Ansicht a = { x, y, s }: Mitte in Metern, Pixel je Meter.
   - Pixel in zoomen/treffer: von der linken oberen Ecke der Karte (w × h).
   - Pixel aus liniePx: von der MITTE der Karte (dort liegt a.x/a.y), y nach unten. Zur Ecke: + w/2, + h/2.
   - box und grenzen: { minX, minY, maxX, maxY } in Metern. */
(function (wurzel) {
  "use strict";
  const SK = typeof module !== "undefined" && module.exports ? require("./strecken-kern.js") : wurzel.SK;
  if (!SK) return;
  const GK = {};

  const RAD = Math.PI / 180, ERDE = 6371008.8;
  const S_MAX = 1.5;                  // Pixel je Meter: weiter wird nicht vergrößert
  const RICHTUNG_WEG_MAX = 40;        // Marke weiter von der Linie: Richtung unklar
  const VORBEI_M = 20;                // so viel weiter weg als die nächste Stelle zählt noch als Vorbeifahrt
  const GENAU_M = 2;                  // so genau liegt ein nachgetragenes Schild auf seinem Meter (Runden: unter 1,5 m)
  const ANFAHRT_M = 30, ANFAHRT_MIN = 10;
  const WINKEL_MAX = 60;
  const RADIUS = 35, RADIUS_TYP = { kreisverkehr: 50, zebrastreifen: 20 };
  const RASTER = 50;
  const OHNE_RICHTUNG = ["rechts_vor_links", "ampel", "zebrastreifen", "kreisverkehr", "baustelle", "gefahr"];
  const GRUPPE_PX = 44, REIHE_PX = 80;
  const ANFANG_MIN_M = 1000;
  const MASSE = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];

  const zahl = (x) => typeof x === "number" && Number.isFinite(x);
  const gradOk = (lat, lon) => zahl(lat) && zahl(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  const gueltige = (punkte) => {
    const aus = [];
    if (Array.isArray(punkte)) for (const p of punkte) if (Array.isArray(p) && gradOk(p[0], p[1])) aus.push([p[0], p[1]]);
    return aus;
  };
  const vergleich = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const leerBox = () => ({ minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
  const inBox = (box, x, y) => {
    if (x < box.minX) box.minX = x; if (x > box.maxX) box.maxX = x;
    if (y < box.minY) box.minY = y; if (y > box.maxY) box.maxY = y;
  };
  const winkel = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

  /* ---------- Vorbereiten ---------- */
  function ebeneUm(lat0, lon0) {
    const ky = RAD * ERDE, kx = ky * Math.cos(lat0 * RAD);
    return {
      zu: (p) => [(p[1] - lon0) * kx, (p[0] - lat0) * ky],
      von: (q) => [q[1] / ky + lat0, q[0] / kx + lon0],
    };
  }

  GK.bauen = function (strecken) {
    const roh = [];
    let minLa = Infinity, maxLa = -Infinity, minLo = Infinity, maxLo = -Infinity;
    for (const st of Array.isArray(strecken) ? strecken : []) {
      if (!st || typeof st !== "object") continue;
      const punkte = gueltige(st.punkte);
      if (punkte.length < 2) continue;
      for (const [la, lo] of punkte) {
        if (la < minLa) minLa = la; if (la > maxLa) maxLa = la;
        if (lo < minLo) minLo = lo; if (lo > maxLo) maxLo = lo;
      }
      roh.push({ st, punkte });
    }
    const ebene = roh.length ? ebeneUm((minLa + maxLa) / 2, (minLo + maxLo) / 2) : ebeneUm(0, 0);
    const linien = [], marken = [], grenzen = leerBox();
    let ohne = 0;
    for (const { st, punkte } of roh) {
      const xy = punkte.map(ebene.zu), c = new Array(xy.length), box = leerBox();
      c[0] = 0;
      for (let i = 0; i < xy.length; i++) {
        if (i) c[i] = c[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]);
        inBox(box, xy[i][0], xy[i][1]);
        inBox(grenzen, xy[i][0], xy[i][1]);
      }
      const linie = { id: st.id, name: String(st.name == null ? "" : st.name), punkte, xy, c, box, leer: true };
      const mk = Array.isArray(st.markierungen) ? st.markierungen : [];
      for (let nr = 0; nr < mk.length; nr++) {
        const m = mk[nr];
        if (!m || typeof m !== "object" || !gradOk(m.lat, m.lon)) continue;
        const [x, y] = ebene.zu([m.lat, m.lon]);
        const marke = {
          typ: String(m.typ || ""), x, y, lat: m.lat, lon: m.lon,
          notiz: typeof m.notiz === "string" ? m.notiz : "", bis: typeof m.bis === "string" ? m.bis : "",
          sid: st.id, name: linie.name, richtung: null,
          m: zahl(m.m) ? m.m : null, nr, // nur für die feste Reihenfolge und die Kennung einer Stelle
        };
        marke.richtung = GK.richtung(linie, marke);
        marken.push(marke);
        inBox(grenzen, x, y);
        linie.leer = false;
      }
      if (linie.leer) ohne++;
      linien.push(linie);
    }
    // strecken: Zahl der Linien, braucht GK.anfang (auch Strecken ohne Schilder zählen)
    return { ebene, linien, marken, grenzen: linien.length ? Object.assign(grenzen, { strecken: linien.length }) : null, ohne };
  };

  /* ---------- Fahrtrichtung ---------- */
  // Punkt auf der Linie bei s Metern (in der Ebene)
  function xyBei(linie, s) {
    const { xy, c } = linie;
    let lo = 0, hi = c.length - 1;
    if (s <= 0) return xy[0];
    if (s >= c[hi]) return xy[hi];
    while (hi - lo > 1) { const mi = (lo + hi) >> 1; if (c[mi] <= s) lo = mi; else hi = mi; }
    const t = (s - c[lo]) / (c[hi] - c[lo] || 1);
    return [xy[lo][0] + t * (xy[hi][0] - xy[lo][0]), xy[lo][1] + t * (xy[hi][1] - xy[lo][1])];
  }
  // Anfahrt: 30 m davor bis zur Stelle; liegen weniger als 10 m davor, die 30 m danach
  function anfahrt(linie, s) {
    const L = linie.c[linie.c.length - 1];
    const davor = s >= ANFAHRT_MIN - 1e-6;
    const a = xyBei(linie, davor ? Math.max(0, s - ANFAHRT_M) : s), b = xyBei(linie, davor ? s : Math.min(L, s + ANFAHRT_M));
    const dx = b[0] - a[0], dy = b[1] - a[1];
    if (Math.hypot(dx, dy) < 1) return null;
    return (Math.atan2(dx, dy) / RAD + 360) % 360;
  }

  const meter = new WeakMap();
  const meterVon = (linie) => { let sk = meter.get(linie); if (!sk) meter.set(linie, (sk = SK.kumuliert(linie.punkte))); return sk; };
  /* Ein nachgetragenes Schild kennt seinen Ast: m stimmt auf den Meter. Antwort: Meter in der Ebene (wie c) oder null.
     Ein während der Fahrt gemerktes Schild liegt neben der Linie, und sein m gehört zum nächsten Linienpunkt, vielleicht zu dem der
     Rückfahrt. Liegt m auf einem Linienpunkt, zählt es deshalb nur, wenn das Schild genau auf diesem Punkt sitzt. */
  function eigenerAst(linie, marke) {
    if (!zahl(marke.m) || !gradOk(marke.lat, marke.lon) || !Array.isArray(linie.punkte)) return null;
    const p = linie.punkte, hier = [marke.lat, marke.lon], sk = meterVon(linie); // m zählt wie SK, nicht wie die Ebene
    let lo = 0, hi = sk.length - 1;
    while (hi - lo > 1) { const mi = (lo + hi) >> 1; if (sk[mi] <= marke.m) lo = mi; else hi = mi; }
    if (marke.m < -1 || marke.m > sk[hi] + 1) return null;
    for (const i of [lo, hi]) if (Math.abs(sk[i] - marke.m) <= 1) return SK.runden(p[i][0]) === SK.runden(hier[0]) && SK.runden(p[i][1]) === SK.runden(hier[1]) ? linie.c[i] : null;
    const t = (marke.m - sk[lo]) / (sk[hi] - sk[lo] || 1), ort = [p[lo][0] + t * (p[hi][0] - p[lo][0]), p[lo][1] + t * (p[hi][1] - p[lo][1])];
    return SK.abstand(ort, hier) <= GENAU_M ? linie.c[lo] + t * (linie.c[hi] - linie.c[lo]) : null;
  }

  GK.richtung = function (linie, marke) {
    if (!linie || !marke || !Array.isArray(linie.xy) || linie.xy.length < 2) return null;
    const ast = eigenerAst(linie, marke);
    if (ast != null) { const r = anfahrt(linie, ast); return r == null ? null : Math.round(r) % 360; }
    const { xy, c } = linie, px = marke.x, py = marke.y;
    // Ein Durchgang je Schild über die ganze Linie: nur Zahlen ablegen (T = Lage im Teilstück, D = Abstand², S = Meter vom Start)
    const T = [], D = [], S = [];
    let nah = null;
    for (let i = 0; i < xy.length - 1; i++) {
      const ax = xy[i][0], ay = xy[i][1], dx = xy[i + 1][0] - ax, dy = xy[i + 1][1] - ay, l2 = dx * dx + dy * dy;
      if (!l2) continue;
      let t = ((px - ax) * dx + (py - ay) * dy) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = px - ax - t * dx, qy = py - ay - t * dy, d2 = qx * qx + qy * qy, weg = c[i] + t * (c[i + 1] - c[i]);
      T.push(t); D.push(d2); S.push(weg);
      if (!nah || d2 < nah.d2) {
        const d = Math.sqrt(d2);
        if (!nah || d < nah.d - 0.01) nah = { d, d2, s: weg }; // gleich nah (innen an der Ecke): die frühere Stelle
      }
    }
    if (!nah || nah.d > RICHTUNG_WEG_MAX) return null;
    const haupt = anfahrt(linie, nah.s);
    if (haupt == null) return null;
    // Jede weitere Vorbeifahrt (örtlich nächste Stelle der Linie, höchstens 20 m weiter weg als die nächste) muss dazu passen
    const richtungen = [haupt], weit = nah.d + VORBEI_M;
    for (let k = 0; k < T.length; k++) {
      if (D[k] > weit * weit) continue;
      const oertlich = (T[k] > 0 && T[k] < 1) ||
        (T[k] <= 0 && (k === 0 || T[k - 1] >= 1)) ||
        (T[k] >= 1 && k === T.length - 1);
      if (!oertlich) continue;
      const r = anfahrt(linie, S[k]);
      if (r == null || richtungen.some((o) => winkel(o, r) > WINKEL_MAX)) return null;
      richtungen.push(r);
    }
    return Math.round(haupt) % 360;
  };

  /* ---------- Gleiche Schilder zusammenfassen ---------- */
  const markeOrdnung = (a, b) =>
    vergleich(a.typ, b.typ) || vergleich(a.lat, b.lat) || vergleich(a.lon, b.lon) ||
    vergleich(String(a.sid), String(b.sid)) || vergleich(a.m || 0, b.m || 0) ||
    vergleich(String(a.notiz || ""), String(b.notiz || "")) || vergleich(String(a.bis || ""), String(b.bis || "")) ||
    vergleich(a.nr || 0, b.nr || 0);

  // Raster: Einträge nach dem Ort ihres ersten Glieds ablegen und in der Nähe wiederfinden
  function raster(zelle) {
    const felder = new Map(), k = (i, j) => i + ":" + j;
    return {
      dazu(x, y, wert) {
        const key = k(Math.floor(x / zelle), Math.floor(y / zelle));
        const f = felder.get(key); if (f) f.push(wert); else felder.set(key, [wert]);
      },
      um(x, y, weit) {
        const aus = [], i0 = Math.floor(x / zelle), j0 = Math.floor(y / zelle), n = weit || 1;
        for (let i = i0 - n; i <= i0 + n; i++) for (let j = j0 - n; j <= j0 + n; j++) {
          const f = felder.get(k(i, j)); if (f) for (const w of f) aus.push(w);
        }
        return aus;
      },
    };
  }

  GK.stellen = function (marken) {
    const sortiert = (Array.isArray(marken) ? marken : []).filter((m) => m && zahl(m.x) && zahl(m.y)).slice().sort(markeOrdnung);
    const alle = [], raeume = new Map();
    const raum = (typ) => { let r = raeume.get(typ); if (!r) raeume.set(typ, (r = raster(RASTER))); return r; };
    const neu = (mk, richtung) => {
      const g = { erster: mk, richtung, eintraege: [mk], nr: alle.length };
      alle.push(g); raum(mk.typ).dazu(mk.x, mk.y, g);
    };
    const inReichweite = (mk) => {
      const r = RADIUS_TYP[mk.typ] || RADIUS, aus = [];
      for (const g of raum(mk.typ).um(mk.x, mk.y)) {
        const d = Math.hypot(g.erster.x - mk.x, g.erster.y - mk.y);
        if (d <= r + 1e-6) aus.push({ g, d });
      }
      return aus.sort((a, b) => a.d - b.d || a.g.nr - b.g.nr);
    };
    const unklare = [];
    for (const mk of sortiert) {
      if (mk.typ === "notiz") { neu(mk, null); continue; }
      if (OHNE_RICHTUNG.includes(mk.typ)) {
        const n = inReichweite(mk)[0];
        if (n) n.g.eintraege.push(mk); else neu(mk, null);
        continue;
      }
      if (!zahl(mk.richtung)) { unklare.push(mk); continue; }
      const passt = inReichweite(mk).find((n) => n.g.richtung != null && winkel(n.g.richtung, mk.richtung) <= WINKEL_MAX + 1e-6);
      if (passt) passt.g.eintraege.push(mk); else neu(mk, mk.richtung);
    }
    for (const mk of unklare) {
      const nahe = inReichweite(mk), klar = nahe.filter((n) => n.g.richtung != null);
      const einig = klar.length > 0 && klar.every((a, i) => klar.every((b, j) => j <= i || winkel(a.g.richtung, b.g.richtung) <= WINKEL_MAX + 1e-6));
      const ziel = einig ? klar[0] : nahe.find((n) => n.g.richtung == null);
      if (ziel) ziel.g.eintraege.push(mk); else neu(mk, null);
    }
    return alle.map((g) => {
      let x = 0, y = 0, lat = 0, lon = 0;
      const sids = new Set();
      for (const e of g.eintraege) { x += e.x; y += e.y; lat += e.lat; lon += e.lon; sids.add(e.sid); }
      const n = g.eintraege.length;
      return {
        id: String(g.erster.sid) + ":" + (g.erster.nr || 0), typ: g.erster.typ,
        x: x / n, y: y / n, lat: lat / n, lon: lon / n,
        richtung: g.richtung, eintraege: g.eintraege, strecken: sids.size,
      };
    });
  };

  GK.vorbei = function (stelle, heute) {
    if (!stelle || stelle.typ !== "baustelle" || !Array.isArray(stelle.eintraege) || !stelle.eintraege.length) return false;
    let tag = heute;
    if (heute instanceof Date) tag = `${heute.getFullYear()}-${String(heute.getMonth() + 1).padStart(2, "0")}-${String(heute.getDate()).padStart(2, "0")}`;
    tag = String(tag || "").slice(0, 10);
    const datum = /^\d{4}-\d{2}-\d{2}$/;
    if (!datum.test(tag)) return false;
    return stelle.eintraege.every((e) => e && datum.test(e.bis || "") && e.bis < tag);
  };

  /* ---------- Gruppieren beim Herauszoomen ---------- */
  // x/y einer Gruppe: Ort der ersten Stelle (so liegen zwei Zahlen nie näher als 44 Pixel), bei "reihe" die Mitte.
  GK.gruppen = function (stellen, s) {
    if (!Array.isArray(stellen) || !(s > 0)) return [];
    const sortiert = stellen.filter((q) => q && zahl(q.x) && zahl(q.y)).slice().sort((a, b) =>
      vergleich(a.typ, b.typ) || vergleich(a.lat, b.lat) || vergleich(a.lon, b.lon) || vergleich(String(a.id), String(b.id)));
    const weit = GRUPPE_PX / s, r = raster(weit), roh = [];
    for (const q of sortiert) {
      let ziel = null, best = Infinity;
      for (const g of r.um(q.x, q.y)) {
        const d = Math.hypot(g.erste.x - q.x, g.erste.y - q.y);
        if (d < weit && (d < best || (d === best && g.nr < ziel.nr))) { ziel = g; best = d; }
      }
      if (ziel) ziel.stellen.push(q);
      else { const g = { erste: q, stellen: [q], nr: roh.length }; roh.push(g); r.dazu(q.x, q.y, g); }
    }
    for (const g of roh) {
      let x = 0, y = 0; const box = leerBox();
      for (const q of g.stellen) { x += q.x; y += q.y; inBox(box, q.x, q.y); }
      g.box = box; g.mx = x / g.stellen.length; g.my = y / g.stellen.length;
      g.reihe = s >= S_MAX - 1e-9 && g.stellen.length >= 2 && g.stellen.length <= 3;
    }
    // Reihe nur mit Platz: die gezeichnete Mitte jeder anderen Gruppe mindestens 80 Pixel weg
    const ort = (g) => (g.reihe ? [g.mx, g.my] : [g.erste.x, g.erste.y]);
    let geaendert = true;
    while (geaendert) {
      geaendert = false;
      for (const g of roh) {
        if (!g.reihe) continue;
        const zuNah = r.um(g.erste.x, g.erste.y, 4).some((o) => {
          if (o === g) return false;
          const [ox, oy] = ort(o);
          return Math.hypot(ox - g.mx, oy - g.my) * s < REIHE_PX - 1e-6;
        });
        if (zuNah) { g.reihe = false; geaendert = true; }
      }
    }
    return roh.map((g) => { const [x, y] = ort(g); return { x, y, stellen: g.stellen, box: g.box, reihe: g.reihe }; });
  };

  /* ---------- Ausschnitt ---------- */
  GK.rand = (h) => (h >= 280 ? { links: 30, rechts: 30, oben: 56, unten: 56 } : { links: 30, rechts: 104, oben: 30, unten: 30 });

  // Nutzfläche: Größe und Abstand ihrer Mitte von der Kartenmitte (Pixel)
  function nutz(w, h) {
    const r = GK.rand(h);
    return { w: Math.max(1, w - r.links - r.rechts), h: Math.max(1, h - r.oben - r.unten), dx: (r.links - r.rechts) / 2, dy: (r.oben - r.unten) / 2 };
  }
  // Größte Stufe, bei der die Box in die Nutzfläche passt (höchstens 1,5; ein Punkt ergibt 1,5)
  const stufeFuer = (breit, hoch, n) => Math.min(S_MAX, breit > 0 ? n.w / breit : S_MAX, hoch > 0 ? n.h / hoch : S_MAX);
  // Ansicht so, dass der Ort (X, Y) in der Mitte der Nutzfläche liegt
  const mittig = (X, Y, s, n) => ({ x: X - n.dx / s, y: Y + n.dy / s, s });

  GK.passend = function (grenzen, w, h) {
    const n = nutz(w, h);
    if (!grenzen) return { x: 0, y: 0, s: S_MAX };
    const s = stufeFuer(grenzen.maxX - grenzen.minX, grenzen.maxY - grenzen.minY, n);
    return mittig((grenzen.minX + grenzen.maxX) / 2, (grenzen.minY + grenzen.maxY) / 2, s, n);
  };

  GK.anfang = function (stellen, grenzen, w, h) {
    const alles = GK.passend(grenzen, w, h);
    if (!grenzen || !Array.isArray(stellen) || stellen.length < 5) return alles;
    let strecken = grenzen.strecken;
    if (!zahl(strecken)) {
      const sids = new Set();
      for (const q of stellen) for (const e of q.eintraege || []) sids.add(e.sid);
      strecken = sids.size;
    }
    if (strecken < 4) return alles;
    const box = leerBox();
    for (const q of stellen) inBox(box, q.x, q.y);
    const n = nutz(w, h);
    const s = stufeFuer(Math.max(ANFANG_MIN_M, box.maxX - box.minX), Math.max(ANFANG_MIN_M, box.maxY - box.minY), n);
    if (!(s > alles.s)) return alles; // nie weiter weg als „Alles“
    return mittig((box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2, s, n);
  };

  GK.begrenzen = function (a, grenzen, w, h) {
    if (!grenzen) return { x: a.x, y: a.y, s: a.s };
    const n = nutz(w, h), min = GK.passend(grenzen, w, h).s;
    const alt = a.s > 0 && zahl(a.s) ? a.s : min;
    const s = Math.max(min, Math.min(S_MAX, alt));
    const X = a.x + n.dx / alt, Y = a.y - n.dy / alt; // Ort unter der Mitte der Nutzfläche
    const X2 = Math.max(grenzen.minX, Math.min(grenzen.maxX, X)), Y2 = Math.max(grenzen.minY, Math.min(grenzen.maxY, Y));
    if (s === a.s && Math.abs(X2 - X) < 1e-7 && Math.abs(Y2 - Y) < 1e-7) return { x: a.x, y: a.y, s };
    return mittig(X2, Y2, s, n);
  };

  // Der Punkt unter (px, py) bleibt stehen. Obergrenze 1,5 gilt schon hier, die Untergrenze setzt begrenzen.
  GK.zoomen = function (a, faktor, px, py, w, h) {
    if (!(faktor > 0) || !zahl(faktor)) return { x: a.x, y: a.y, s: a.s };
    const s = Math.min(S_MAX, a.s * faktor), qx = px - w / 2, qy = py - h / 2;
    return { x: a.x + qx / a.s - qx / s, y: a.y - qy / a.s + qy / s, s };
  };
  // dx, dy: Weg des Fingers in Pixeln
  GK.schieben = (a, dx, dy) => ({ x: a.x - dx / a.s, y: a.y + dy / a.s, s: a.s });

  GK.sichtbar = function (a, box, w, h, randX, randY) {
    if (!a || !box) return false;
    const hx = (w / 2 + (randX || 0)) / a.s, hy = (h / 2 + (randY || 0)) / a.s;
    return box.maxX >= a.x - hx && box.minX <= a.x + hx && box.maxY >= a.y - hy && box.minY <= a.y + hy;
  };

  /* ---------- Linie zeichnen ---------- */
  const gemerkt = new WeakMap();
  // Pixel von der Kartenmitte aus (siehe Kopf der Datei). Je Linie und Zweierpotenz-Stufe nur einmal vereinfacht.
  GK.liniePx = function (linie, a, ebene) {
    const stufe = Math.pow(2, Math.ceil(Math.log2(a.s) - 1e-9));
    let merk = gemerkt.get(linie);
    if (!merk || merk.ebene !== ebene) gemerkt.set(linie, (merk = { ebene, stufen: new Map() }));
    let xy = merk.stufen.get(stufe);
    if (!xy) {
      // Grad hineingeben, erst danach in Meter umrechnen
      xy = SK.vereinfachen(linie.punkte, 0.7 / stufe).map(ebene.zu);
      merk.stufen.set(stufe, xy);
    }
    return xy.map((p) => [(p[0] - a.x) * a.s, (a.y - p[1]) * a.s]);
  };

  GK.massstab = function (s, maxPx) {
    let m = MASSE[0];
    for (const x of MASSE) if (x * s <= maxPx + 1e-9) m = x;
    return { m, px: m * s, text: m < 1000 ? m + " m" : m / 1000 + " km" };
  };

  /* ---------- Antippen ---------- */
  function wegZurLinie(xy, px, py) {
    let best = Infinity;
    for (let i = 0; i < xy.length - 1; i++) {
      const ax = xy[i][0], ay = xy[i][1], dx = xy[i + 1][0] - ax, dy = xy[i + 1][1] - ay, l2 = dx * dx + dy * dy;
      let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
      if (d < best) best = d;
    }
    return best;
  }
  // Antwort: die Gruppe (Objekt) ODER eine Liste von Linien (Array, nächste zuerst) ODER null
  GK.treffer = function (gruppen, linien, a, x, y, w, h) {
    const X = a.x + (x - w / 2) / a.s, Y = a.y - (y - h / 2) / a.s;
    let ziel = null, best = Infinity;
    for (const g of gruppen || []) {
      const dx = Math.abs(g.x - X) * a.s, dy = Math.abs(g.y - Y) * a.s, d = Math.hypot(dx, dy);
      if ((g.reihe ? dx <= 42 && dy <= 26 : d <= 26) && d < best) { ziel = g; best = d; }
    }
    if (ziel) return ziel;
    const weit = 14 / a.s, nahe = [];
    for (const l of linien || []) {
      const b = l.box;
      if (b && (X < b.minX - weit || X > b.maxX + weit || Y < b.minY - weit || Y > b.maxY + weit)) continue;
      const d = wegZurLinie(l.xy, X, Y);
      if (d <= weit) nahe.push({ l, d });
    }
    return nahe.length ? nahe.sort((p, q) => p.d - q.d).map((n) => n.l) : null;
  };

  /* ---------- Schild nachtragen (Abschnitt 0.1) ---------- */
  // Punkt genau auf der Linie, m Meter nach dem Start (außerhalb: Anfang bzw. Ende). Antwort [lat, lon] oder null.
  GK.punktBei = function (punkte, m) {
    const p = gueltige(punkte), ziel = Number(m);
    if (!p.length || m == null || Number.isNaN(ziel)) return null;
    const rund = (q) => [SK.runden(q[0]), SK.runden(q[1])];
    let weg = 0;
    for (let i = 1; i < p.length; i++) {
      const l = SK.abstand(p[i - 1], p[i]);
      if (l > 0 && weg + l >= ziel) {
        const t = Math.max(0, (ziel - weg) / l);
        return rund([p[i - 1][0] + t * (p[i][0] - p[i - 1][0]), p[i - 1][1] + t * (p[i][1] - p[i - 1][1])]);
      }
      weg += l;
    }
    return rund(p[p.length - 1]);
  };
  // Meter nach dem Start bis zur nächsten Stelle der Linie (auch zwischen zwei Punkten). Antwort Zahl oder null.
  // Führt die Linie mehrmals gleich nah vorbei, gilt die erste Vorbeifahrt.
  GK.meterNahe = function (punkte, ziel) {
    const p = gueltige(punkte);
    if (!p.length || !Array.isArray(ziel) || !gradOk(ziel[0], ziel[1])) return null;
    const k = Math.cos(ziel[0] * RAD);
    const flach = (q) => [(q[1] - ziel[1]) * k * RAD * ERDE, (q[0] - ziel[0]) * RAD * ERDE];
    let weg = 0, best = Infinity, meter = 0;
    for (let i = 1; i < p.length; i++) {
      const a = flach(p[i - 1]), b = flach(p[i]), dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      let t = l2 ? -(a[0] * dx + a[1] * dy) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(a[0] + t * dx, a[1] + t * dy), l = SK.abstand(p[i - 1], p[i]);
      if (d < best - 0.01) { best = d; meter = weg + t * l; }
      weg += l;
    }
    return meter;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = GK; else wurzel.GK = GK;
})(typeof window !== "undefined" ? window : globalThis);
