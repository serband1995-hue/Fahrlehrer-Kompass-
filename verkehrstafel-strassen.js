/* Fahrlehrer-Kompass – Verkehrstafel: Straßen-Vorlagen (W40, Phase 1, 02.12.2026).
   Bildfüllende Straßen, mit Bordsteinradien, Gehwegen, Haltlinien, Leitlinien und echten Kurven.
   Reines Zeichnen auf einem Canvas (kein Netz, keine Daten). Genutzt von verkehrstafel.js.
   Eine Vorlage liegt als ein Objekt { type:"lay_<schlüssel>", x, y, scale, rot, fest:true } auf der Tafel;
   gezeichnet wird um (x,y), weit über den Bildrand hinaus (FERN), damit die Straßen immer bis an den Rand laufen.
   Maße: ein Fahrstreifen = 62 px (3,5 m), also 1 m ≈ 17,7 px – passend zu Autos (40×76) und den Bändern. */
(function (wurzel) {
  "use strict";
  const SPUR = 62, M = SPUR / 3.5, GEH = 30, FERN = 2600, R_ECKE = 40;

  function farben(nacht) {
    return nacht
      ? { gras: "#2f4a2a", gras2: "#2a4226", asph: "#33363d", geh: "#55585f", bord: "rgba(0,0,0,.45)", linie: "#d9d9d2", rad: "#6e4034", insel: "#3a5734", pflaster: "#4a4c52", baum: "#22381f", baum2: "#2b4527", dach: "#4f3d36", dach2: "#43332d", schatten: "rgba(0,0,0,.25)", gleis: "#9aa0a8", schotter: "#45474c", gruen: "#2f4a2a", bus: "#4a3f2c", planke: "#8a8f98" }
      : { gras: "#6fa960", gras2: "#67a058", asph: "#50545c", geh: "#dedad2", bord: "rgba(0,0,0,.16)", linie: "#f4f4f0", rad: "#c0634a", insel: "#8cbf72", pflaster: "#b9b4aa", baum: "#4f9147", baum2: "#5fa155", dach: "#bf7a5c", dach2: "#a8644a", schatten: "rgba(0,0,0,.12)", gleis: "#6f747c", schotter: "#a9a59c", gruen: "#7fb56a", bus: "#8a6f4a", planke: "#c9cdd3" };
  }

  /* ---------- Vektor-Hilfen ---------- */
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]], sub = (a, b) => [a[0] - b[0], a[1] - b[1]], mul = (a, k) => [a[0] * k, a[1] * k];
  const len = (a) => Math.hypot(a[0], a[1]), norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
  const rechts = (d) => [-d[1], d[0]]; // rechte Seite in Blickrichtung d (y zeigt nach unten)
  const dir = (w) => [Math.cos(w), Math.sin(w)];
  function schnitt(p, u, q, v) { // Schnitt der Geraden p+t·u und q+s·v
    const d = u[0] * v[1] - u[1] * v[0]; if (Math.abs(d) < 1e-9) return null;
    const t = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / d; return add(p, mul(u, t));
  }
  /* Linienzug versetzen (positiv = rechts in Laufrichtung) */
  function versatz(pts, d) {
    const n = pts.length, res = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      const r = rechts(norm(sub(b, a)));
      res.push(add(pts[i], mul(r, d)));
    }
    return res;
  }
  function laengen(pts) { const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + len(sub(pts[i], pts[i - 1]))); return L; }
  /* Teilstück eines Linienzugs zwischen den Längen s0 und s1 */
  function teil(pts, s0, s1) {
    const L = laengen(pts), tot = L[L.length - 1]; s0 = Math.max(0, s0); s1 = Math.min(tot, s1);
    if (s1 <= s0) return [];
    const at = (s) => { let i = 1; while (i < L.length - 1 && L[i] < s) i++; const f = (s - L[i - 1]) / ((L[i] - L[i - 1]) || 1); return add(pts[i - 1], mul(sub(pts[i], pts[i - 1]), f)); };
    const res = [at(s0)]; for (let i = 1; i < pts.length - 1; i++) if (L[i] > s0 && L[i] < s1) res.push(pts[i]); res.push(at(s1)); return res;
  }
  function punktAuf(pts, s) { const p = teil(pts, Math.max(0, s - 1), s + 1); const a = p[0] || pts[0], b = p[p.length - 1] || pts[pts.length - 1]; return { p: mul(add(a, b), 0.5), d: norm(sub(b, a)) }; }
  function bogenPunkte(c, r, a0, a1, schritt) {
    const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) * r / (schritt || 10))), res = [];
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; res.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
    return res;
  }
  /* glatte Kurve durch Stützpunkte (Catmull-Rom), für S-Kurven und Rampen */
  function glatt(pts, schritt) {
    const res = []; schritt = schritt || 10;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      const n = Math.max(2, Math.ceil(len(sub(p2, p1)) / schritt));
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t;
        res.push([0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
                  0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]);
      }
    }
    res.push(pts[pts.length - 1]); return res;
  }

  /* ---------- Baukasten: eine Vorlage sammelt Zeichen-Schritte in Ebenen ---------- */
  const EBENEN = ["gras", "deko", "geh", "bord", "asph", "belag", "linie", "oben"];
  function Bau(F) {
    const E = {}; EBENEN.forEach((e) => (E[e] = []));
    const auf = (e, f) => E[e].push(f);
    const poly = (c, pts) => { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); };
    const zug = (c, pts) => { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); };
    const B = { F, E, SPUR, M, GEH, FERN, versatz, teil, punktAuf, bogenPunkte, glatt, dir, add, sub, mul, norm, rechts, len, laengen, schnitt };

    /* Straße entlang eines Linienzugs. Querschnitt (Blick in Laufrichtung): links …, rechts …
       o: { L, R: Fahrstreifen je Seite, spur, geh (true / "L" / "R" / false), gehB, radL/radR: "schutz"|"baulich",
            mitte: "leit"|"voll"|"doppel"|"warn"|"keine"|"sperr", rand: true (Randlinie), ab, bis: Markierung nur zwischen diesen Längen,
            luecken: [[s0,s1]], spurLinie: "leit"|"voll"|"keine", kante: false (kein Bordstein, z. B. Landstraße) } */
    B.strasse = function (pts, o) {
      o = Object.assign({ L: 1, R: 1, spur: SPUR, geh: true, mitte: "leit", spurLinie: "leit", kante: true }, o || {});
      const sp = o.spur, schL = o.radL === "schutz" ? 1.5 * M * 1.0 + 6 : 0, schR = o.radR === "schutz" ? 1.5 * M + 6 : 0;
      const wl = o.L * sp + schL + (o.extraL || 0), wr = o.R * sp + schR + (o.extraR || 0);
      const radBL = o.radL === "baulich" ? 2 * M : 0, radBR = o.radR === "baulich" ? 2 * M : 0;
      const gehL = (o.geh === true || o.geh === "L") ? (o.gehB || GEH) : 0, gehR = (o.geh === true || o.geh === "R") ? (o.gehB || GEH) : 0;
      const bankett = o.kante ? 0 : 0;
      const S = { pts, o, wl, wr, gehL: gehL + radBL, gehR: gehR + radBR, L: laengen(pts) };
      S.lang = S.L[S.L.length - 1];
      // Gehweg (und baulicher Radweg) als Band neben der Fahrbahn
      if (S.gehL || S.gehR) auf("geh", (c) => {
        if (S.gehL) { c.fillStyle = F.geh; poly(c, versatz(pts, -wl - S.gehL).concat(versatz(pts, -wl + 1).reverse())); c.fill(); }
        if (S.gehR) { c.fillStyle = F.geh; poly(c, versatz(pts, wr - 1).concat(versatz(pts, wr + S.gehR).reverse())); c.fill(); }
        if (radBL) { c.fillStyle = F.rad; poly(c, versatz(pts, -wl - radBL - 4).concat(versatz(pts, -wl - 4).reverse())); c.fill(); }
        if (radBR) { c.fillStyle = F.rad; poly(c, versatz(pts, wr + 4).concat(versatz(pts, wr + radBR + 4).reverse())); c.fill(); }
      });
      // Bordstein: feine dunkle Kante entlang der Fahrbahn
      // je Seite eigener Streifen, damit er an Knoten erst ab der Ausrundung beginnt (sonst kurze Striche über dem Gehweg)
      S.bL = [0, S.lang]; S.bR = [0, S.lang];
      if (o.kante) auf("bord", (c) => { c.fillStyle = F.bord;
        const l = teil(pts, S.bL[0], S.bL[1]), r = teil(pts, S.bR[0], S.bR[1]);
        if (l.length > 1) { poly(c, versatz(l, -wl - 2.2).concat(versatz(l, -wl + 1).reverse())); c.fill(); }
        if (r.length > 1) { poly(c, versatz(r, wr - 1).concat(versatz(r, wr + 2.2).reverse())); c.fill(); } });
      auf("asph", (c) => { c.fillStyle = F.asph; poly(c, versatz(pts, -wl).concat(versatz(pts, wr).reverse())); c.fill(); });
      // Markierungen
      const ab = o.ab || 0, bis = o.bis == null ? S.lang : o.bis;
      const stuecke = () => { let st = [[ab, bis]]; (o.luecken || []).forEach(([a, b]) => { st = st.flatMap(([x, y]) => (b <= x || a >= y) ? [[x, y]] : [[x, Math.min(y, a)], [Math.max(x, b), y]].filter(([p, q]) => q - p > 4)); }); return st; };
      const linieAuf = (d, art) => stuecke().forEach(([a, b]) => B.linie(teil(versatz(pts, d), a, b), art));
      if (o.mitte === "leit") linieAuf(0, "leit");
      else if (o.mitte === "voll") linieAuf(0, "voll");
      else if (o.mitte === "warn") linieAuf(0, "warn");
      else if (o.mitte === "doppel") { linieAuf(-5, "voll"); linieAuf(5, "voll"); }
      for (let i = 1; i < o.L; i++) linieAuf(-i * sp, o.spurLinie);
      for (let i = 1; i < o.R; i++) linieAuf(i * sp, o.spurLinie);
      if (schL) linieAuf(-o.L * sp, "schmal");
      if (schR) linieAuf(o.R * sp, "schmal");
      if (o.rand) { linieAuf(-wl + 7, "rand"); linieAuf(wr - 7, "rand"); }
      return S;
    };
    /* gerade Straße von a nach b */
    B.gerade = (a, b, o) => B.strasse([a, b], o);

    /* Knoten: Bordsteinradien zwischen benachbarten Armen.
       arme: [{ s: Straße, ende: "a"|"b" }] – das Straßenende, das im Knoten liegt; P = Knotenmitte */
    B.knoten = function (P, arme, R) {
      R = R || R_ECKE;
      const A = arme.map(({ s, ende }) => {
        const p = s.pts, d = ende === "a" ? norm(sub(p[1], p[0])) : norm(sub(p[p.length - 2], p[p.length - 1]));
        // Blick aus dem Knoten hinaus: bei Ende "a" ist links = links der Straße
        const li = ende === "a" ? s.wl : s.wr, re = ende === "a" ? s.wr : s.wl;
        const gli = ende === "a" ? s.gehL : s.gehR, gre = ende === "a" ? s.gehR : s.gehL;
        return { s, ende, d, li, re, gli, gre, w: Math.atan2(d[1], d[0]), kante: s.o.kante };
      }).sort((x, y) => x.w - y.w);
      for (let i = 0; i < A.length; i++) {
        const a = A[i], b = A[(i + 1) % A.length];
        let dw = b.w - a.w; if (dw <= 0) dw += Math.PI * 2;
        if (dw > Math.PI * 0.94) continue; // fast gerade: keine Ecke
        const t = B.ecke(P, a.d, a.re, b.d, b.li, R, Math.min(a.gre, b.gli), a.kante && b.kante);
        if (t) { kanteAb(a, "re", t[0]); kanteAb(b, "li", t[1]); }
      }
      // Seiten ohne Ecke (Gegenseite einer Einmündung) behalten den durchgehenden Bordstein
    };
    function kanteAb(arm, seite, dist) { // seite im Blick aus dem Knoten hinaus
      const S = arm.s, linksDerStrasse = (arm.ende === "a") === (seite === "li");
      const k = linksDerStrasse ? S.bL : S.bR;
      if (arm.ende === "a") k[0] = Math.max(k[0], dist); else k[1] = Math.min(k[1], S.lang - dist);
    }
    /* eine Ecke zwischen der rechten Kante von Arm u und der linken Kante von Arm v */
    B.ecke = function (P, u, eu, v, ev, R, geh, kante) {
      const pu = add(P, mul(rechts(u), eu)), pv = add(P, mul(rechts(v), -ev));
      const C = schnitt(pu, u, pv, v); if (!C) return null;
      const halb = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) / 2;
      const flaeche = (c, rr, Cc) => { const t = rr / Math.tan(halb); const T1 = add(Cc, mul(u, t)), T2 = add(Cc, mul(v, t));
        c.beginPath(); c.moveTo(Cc[0], Cc[1]); c.lineTo(T1[0], T1[1]); c.arcTo(Cc[0], Cc[1], T2[0], T2[1], rr); c.closePath(); };
      if (geh) {
        const pu2 = add(P, mul(rechts(u), eu + geh)), pv2 = add(P, mul(rechts(v), -(ev + geh)));
        const C2 = schnitt(pu2, u, pv2, v);
        if (C2) auf("geh", (c) => { c.fillStyle = F.geh; flaeche(c, R + geh * 0.6, C2); c.fill(); });
      }
      if (kante !== false) auf("bord", (c) => { c.fillStyle = F.bord; flaeche(c, R - 2.2, add(C, mul(norm(add(u, v)), 2.2 / Math.sin(halb)))); c.fill(); });
      auf("asph", (c) => { c.fillStyle = F.asph; flaeche(c, R, C); c.fill(); });
      const tt = R / Math.tan(halb); // Abstand der Berührpunkte vom Knoten, längs der beiden Arme
      const T1 = add(C, mul(u, tt)), T2 = add(C, mul(v, tt));
      return [(T1[0] - P[0]) * u[0] + (T1[1] - P[1]) * u[1], (T2[0] - P[0]) * v[0] + (T2[1] - P[1]) * v[1]];
    };
    /* Kreisverkehr: Ring mit Außenradius Ra, Innenradius Ri (Insel), Arme als Winkel (Bogenmaß) */
    B.kreisel = function (Cc, Ra, Ri, arme, o) {
      o = Object.assign({ R: 34, geh: true, pflaster: 16, teiler: true, fern: FERN }, o || {});
      const S = [];
      arme.forEach((w) => {
        const d = dir(w), a = add(Cc, mul(d, Ri + 4)), b = add(Cc, mul(d, o.fern));
        const s = B.strasse([a, b], { L: 1, R: 1, mitte: o.teiler ? "keine" : "leit", geh: o.geh, ab: Ra + 70 });
        S.push(s);
        if (o.teiler) { // Fahrbahnteiler (Tropfen) mit Fußgängerfurt
          const n = rechts(d), t0 = Ra - 6, t1 = Ra + 150;
          const P0 = add(Cc, mul(d, t0)), P1 = add(Cc, mul(d, t1));
          const ins = [add(P0, mul(n, -5)), add(add(P0, mul(d, 30)), mul(n, -16)), add(P1, mul(n, -7)), add(P1, mul(d, 22)), add(P1, mul(n, 7)), add(add(P0, mul(d, 30)), mul(n, 16)), add(P0, mul(n, 5))];
          auf("oben", (c) => { c.fillStyle = F.bord; poly(c, versatz(ins, 0)); c.lineWidth = 4.4; c.strokeStyle = F.bord; c.stroke(); c.fillStyle = F.insel; poly(c, ins); c.fill(); });
          const spitzeL = add(P1, mul(d, 70));
          B.linie([add(P1, mul(d, 22)), spitzeL], "voll");
        }
        // Wartelinie (Z 205) an der Einfahrt (rechter Fahrstreifen der ankommenden Richtung = links in Blickrichtung hinaus)
        const nn = rechts(d), e0 = add(Cc, mul(d, Ra + 4));
        B.linie([add(e0, mul(nn, -8)), add(e0, mul(nn, -SPUR + 4))], "warte");
      });
      // Gehweg-Ring, Bordstein, Ring
      if (o.geh) auf("geh", (c) => { c.fillStyle = F.geh; c.beginPath(); c.arc(Cc[0], Cc[1], Ra + GEH, 0, 7); c.fill(); });
      auf("bord", (c) => { c.fillStyle = F.bord; c.beginPath(); c.arc(Cc[0], Cc[1], Ra + 2.2, 0, 7); c.fill(); });
      auf("asph", (c) => { c.fillStyle = F.asph; c.beginPath(); c.arc(Cc[0], Cc[1], Ra, 0, 7); c.fill(); });
      // Ecken zwischen Arm und Ring (Gerade–Kreis-Ausrundung)
      arme.forEach((w, i) => {
        const d = dir(w), s = S[i];
        [-1, 1].forEach((seite) => {
          const e = seite > 0 ? s.wr : s.wl, n = mul(rechts(d), seite), R = o.R;
          const kreis = (rr, ee, Rk, ebene, farbe) => {
            const q = Math.pow(Rk + rr, 2) - Math.pow(ee + rr, 2); if (q <= 0) return;
            const sQ = Math.sqrt(q), Q = add(add(Cc, mul(d, sQ)), mul(n, ee + rr));
            const T1 = add(add(Cc, mul(d, sQ)), mul(n, ee)), T2 = add(Cc, mul(sub(Q, Cc), Rk / (Rk + rr)));
            const L0 = add(add(Cc, mul(d, Math.sqrt(Math.max(0, Rk * Rk - ee * ee)))), mul(n, ee));
            auf(ebene, (c) => { c.fillStyle = farbe; c.beginPath(); c.moveTo(T1[0], T1[1]); c.lineTo(L0[0], L0[1]); c.lineTo(T2[0], T2[1]);
              const w1 = Math.atan2(T2[1] - Q[1], T2[0] - Q[0]), w2 = Math.atan2(T1[1] - Q[1], T1[0] - Q[0]);
              let dw = w2 - w1; while (dw > Math.PI) dw -= 2 * Math.PI; while (dw < -Math.PI) dw += 2 * Math.PI;
              c.arc(Q[0], Q[1], rr, w1, w2, dw < 0); c.closePath(); c.fill(); });
          };
          if (o.geh) kreis(R + GEH * 0.5, e + GEH, Ra + GEH, "geh", F.geh);
          kreis(R - 2.2, e + 2.2, Ra + 2.2, "bord", F.bord);
          kreis(R, e, Ra, "asph", F.asph);
        });
      });
      // Insel: Pflasterring (überfahrbar) und begrünte Mitte
      auf("oben", (c) => {
        c.fillStyle = F.pflaster; c.beginPath(); c.arc(Cc[0], Cc[1], Ri, 0, 7); c.fill();
        c.strokeStyle = "rgba(0,0,0,.10)"; c.lineWidth = 1; for (let r = Ri - 5; r > Ri - o.pflaster; r -= 5) { c.beginPath(); c.arc(Cc[0], Cc[1], r, 0, 7); c.stroke(); }
        c.fillStyle = F.bord; c.beginPath(); c.arc(Cc[0], Cc[1], Ri - o.pflaster + 2, 0, 7); c.fill();
        c.fillStyle = F.insel; c.beginPath(); c.arc(Cc[0], Cc[1], Ri - o.pflaster, 0, 7); c.fill();
      });
      if (o.mitte !== false) B.baum(Cc[0], Cc[1], Math.min(34, (Ri - o.pflaster) * 0.55), "oben");
      return S;
    };
    /* Linien: leit (3 m/6 m), leitAB (6 m/12 m), warn (6 m/3 m), voll, schmal (Schutzstreifen 1 m/1 m), rand (breit), block (6 m/6 m breit),
       warte (Wartelinie, Z 341), halt (Haltlinie, Z 294) */
    B.linie = function (pts, art) {
      if (!pts || pts.length < 2) return;
      const ST = { leit: [[3 * M, 6 * M], 3.4], leitAB: [[6 * M, 12 * M], 4], warn: [[6 * M, 3 * M], 3.4], voll: [[], 3.4], schmal: [[M, M], 2.6], rand: [[], 5],
        block: [[3 * M, 3 * M], 7], warte: [[0.5 * M, 0.25 * M], 9], halt: [[], 9], furt: [[0.5 * M, 0.5 * M], 5] }[art] || [[], 3];
      auf("linie", (c) => { c.save(); c.strokeStyle = F.linie; c.lineWidth = ST[1]; c.setLineDash(ST[0]); c.lineCap = "butt"; zug(c, pts); c.stroke(); c.restore(); });
    };
    /* Quer über eine Straße S bei Länge s, von seitlich q0 bis q1 (positiv = rechts) */
    B.quer = function (S, s, q0, q1, art) { const k = punktAuf(S.pts, s), n = rechts(k.d); B.linie([add(k.p, mul(n, q0)), add(k.p, mul(n, q1))], art); };
    /* Zebrastreifen (Z 293) über die ganze Fahrbahn bei Länge s */
    B.zebra = function (S, s, breite) {
      const k = punktAuf(S.pts, s), n = rechts(k.d), b = (breite || 4) * M;
      auf("linie", (c) => { c.save(); c.translate(k.p[0], k.p[1]); c.rotate(Math.atan2(n[1], n[0])); c.fillStyle = F.linie;
        for (let q = -S.wl + 6; q < S.wr - 14; q += M * 1.0) c.fillRect(q, -b / 2, M * 0.5, b); c.restore(); });
    };
    /* Fahrbahnpfeil (Z 297) bei Länge s, seitlich q; ri = +1 in Laufrichtung, -1 dagegen; art: gerade|links|rechts|geradeLinks|geradeRechts */
    B.pfeil = function (S, s, q, ri, art) {
      const k = punktAuf(S.pts, s), d = mul(k.d, ri), p = add(k.p, mul(rechts(k.d), q));
      auf("linie", (c) => { c.save(); c.translate(p[0], p[1]); c.rotate(Math.atan2(d[1], d[0]) + Math.PI / 2); c.fillStyle = F.linie; c.strokeStyle = F.linie; c.lineWidth = 6; c.lineCap = "butt";
        const kopf = (x, y, w) => { c.save(); c.translate(x, y); c.rotate(w); c.beginPath(); c.moveTo(0, -13); c.lineTo(10, 4); c.lineTo(-10, 4); c.closePath(); c.fill(); c.restore(); };
        c.beginPath(); c.moveTo(0, 46); c.lineTo(0, art === "links" || art === "rechts" ? -2 : -22); c.stroke();
        if (art === "gerade" || art === "geradeLinks" || art === "geradeRechts") kopf(0, -26, 0);
        if (art === "links" || art === "geradeLinks") { c.beginPath(); c.moveTo(0, art === "links" ? 0 : 8); c.quadraticCurveTo(0, -10, -12, -12); c.stroke(); kopf(-16, -12, -Math.PI / 2); }
        if (art === "rechts" || art === "geradeRechts") { c.beginPath(); c.moveTo(0, art === "rechts" ? 0 : 8); c.quadraticCurveTo(0, -10, 12, -12); c.stroke(); kopf(16, -12, Math.PI / 2); }
        c.restore(); });
    };
    B.flaeche = function (pts, art, ebene) {
      const farbe = { asph: F.asph, geh: F.geh, gras: F.gras, insel: F.insel, rad: F.rad, bus: F.bus, pflaster: F.pflaster, schotter: F.schotter }[art] || art;
      if (art === "insel") auf(ebene || "oben", (c) => { c.save(); c.strokeStyle = F.bord; c.lineWidth = 4.4; c.lineJoin = "round"; poly(c, pts); c.stroke(); c.fillStyle = F.geh; c.fill(); c.restore(); });
      else auf(ebene || (art === "geh" ? "geh" : art === "gras" ? "deko" : "belag"), (c) => { c.fillStyle = farbe; poly(c, pts); c.fill(); });
    };
    /* Sperrfläche (Z 298): Umriss plus Schrägstreifen */
    B.sperr = function (pts) {
      auf("linie", (c) => { c.save(); poly(c, pts); c.strokeStyle = F.linie; c.lineWidth = 3.4; c.stroke(); c.clip();
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; pts.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
        c.lineWidth = 6; for (let t = x0 - (y1 - y0); t < x1; t += 22) { c.beginPath(); c.moveTo(t, y1); c.lineTo(t + (y1 - y0), y0); c.stroke(); } c.restore(); });
    };
    B.text = function (p, w, txt, groesse) {
      auf("linie", (c) => { c.save(); c.translate(p[0], p[1]); c.rotate(w); c.fillStyle = F.linie; c.font = "800 " + (groesse || 26) + "px Arial,Helvetica,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
        c.scale(1, 1.7); c.fillText(txt, 0, 0); c.restore(); });
    };
    /* Fahrradsymbol (Z 237 als Markierung) */
    B.rad = function (p, w) {
      auf("linie", (c) => { c.save(); c.translate(p[0], p[1]); c.rotate(w); c.strokeStyle = F.linie; c.lineWidth = 2.6; c.lineCap = "round";
        c.beginPath(); c.arc(-11, 6, 7, 0, 7); c.stroke(); c.beginPath(); c.arc(11, 6, 7, 0, 7); c.stroke();
        c.beginPath(); c.moveTo(-11, 6); c.lineTo(-3, -6); c.lineTo(8, -6); c.lineTo(11, 6); c.moveTo(-3, -6); c.lineTo(1, 6); c.lineTo(8, -6); c.moveTo(8, -6); c.lineTo(6, -12); c.lineTo(11, -12); c.stroke(); c.restore(); });
    };
    /* Bahnstrecke quer über die Tafel: Schotterbett, Schwellen, zwei Schienen */
    B.gleis = function (a, b) {
      const d = norm(sub(b, a)), n = rechts(d), Lg = len(sub(b, a));
      auf("belag", (c) => { c.save(); c.translate(a[0], a[1]); c.rotate(Math.atan2(d[1], d[0]));
        c.fillStyle = F.schotter; c.fillRect(0, -46, Lg, 92);
        c.fillStyle = "#7a5a3e"; for (let x = 0; x < Lg; x += 22) c.fillRect(x, -36, 9, 72);
        c.fillStyle = F.gleis; c.fillRect(0, -27, Lg, 5); c.fillRect(0, 22, Lg, 5); c.restore(); });
    };
    B.baum = function (x, y, r, ebene) {
      auf(ebene || "deko", (c) => { c.fillStyle = F.schatten; c.beginPath(); c.arc(x + r * 0.12, y + r * 0.16, r, 0, 7); c.fill();
        c.fillStyle = F.baum; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.fillStyle = F.baum2; c.beginPath(); c.arc(x - r * 0.25, y - r * 0.25, r * 0.62, 0, 7); c.fill(); });
    };
    B.haus = function (x, y, w, h) {
      auf("deko", (c) => { c.fillStyle = F.schatten; c.fillRect(x + 5, y + 6, w, h);
        if (w >= h) { c.fillStyle = F.dach; c.fillRect(x, y, w, h / 2); c.fillStyle = F.dach2; c.fillRect(x, y + h / 2, w, h / 2); }
        else { c.fillStyle = F.dach; c.fillRect(x, y, w / 2, h); c.fillStyle = F.dach2; c.fillRect(x + w / 2, y, w / 2, h); } });
    };
    /* Bäume auf Wiesenstücken verteilen (feste Lagen, kein Zufall: gleiches Bild bei jedem Zeichnen) */
    B.baeume = function (liste) { liste.forEach(([x, y, r]) => B.baum(x, y, r || 24)); };
    /* Parkstände längs/quer als weiße Begrenzung (Z 299-ähnlich, feine Linien) */
    B.parkLaengs = function (S, seite, ab, bis, tiefe) {
      tiefe = tiefe || 2 * M; const q0 = seite > 0 ? S.wr - tiefe : -S.wl, q1 = q0 + tiefe;
      B.linie(teil(versatz(S.pts, seite > 0 ? q0 : q1), ab, bis), "schmal");
      for (let s = ab; s <= bis + 1; s += 5.5 * M) B.quer(S, s, q0, q1, "voll");
    };
    B.parkQuer = function (P, d, n, anzahl, breite, tiefe) { // Reihe von Querparkständen ab P entlang d, Tiefe in Richtung n
      for (let i = 0; i <= anzahl; i++) { const a = add(P, mul(d, i * breite)); B.linie([a, add(a, mul(n, tiefe))], "voll"); }
    };
    return B;
  }

  function zeichneEbenen(c, B) { EBENEN.forEach((e) => B.E[e].forEach((f) => f(c))); }

  /* ======================================================================
     Die Vorlagen. Alle im Querformat gedacht, Mitte (0,0). kern = Breite/Höhe, die sichtbar sein soll.
     ====================================================================== */
  const L = {};
  const F_ = FERN;
  // Wiese ganz hinten
  function wiese(B) { B.E.gras.push((c) => { c.fillStyle = B.F.gras; c.fillRect(-F_, -F_, 2 * F_, 2 * F_); }); }
  // Vier-Arm-Kreuzung aus zwei Straßen, Arme als eigene Stücke (für saubere Ecken)
  function kreuz(B, P, w1, w2, o1, o2) { // w1/w2: Richtungen (Bogenmaß) der Hauptachsen
    const arme = [];
    [[w1, o1], [w1 + Math.PI, o1], [w2, o2], [w2 + Math.PI, o2]].forEach(([w, o]) => { if (!o) return; const s = B.gerade(P, B.add(P, B.mul(B.dir(w), F_)), o); arme.push({ s, ende: "a" }); });
    B.knoten(P, arme, (o1 && o1.radius) || 40);
    return arme.map((a) => a.s);
  }

  L.einbahn = { label: "Einbahnstraße", kurz: "Einbahn", tags: "einbahnstraße z 220 einbahn", kern: [700, 520],
    bau(B) { wiese(B); const M = B.M;
      // Einbahnstraße längs (Fahrtrichtung nach oben), Querstraße normal
      const h = kreuz(B, [0, 0], 0, Math.PI / 2, { L: 1, R: 1, ab: 110 }, null);
      const nord = B.gerade([0, 0], [0, -F_], { L: 1, R: 1, mitte: "keine", ab: 110 }), sued = B.gerade([0, 0], [0, F_], { L: 1, R: 1, mitte: "keine", ab: 110 });
      B.knoten([0, 0], [{ s: h[0], ende: "a" }, { s: h[1], ende: "a" }, { s: nord, ende: "a" }, { s: sued, ende: "a" }]);
      // Pfeile in Fahrtrichtung (nach Norden) auf beiden Hälften
      B.pfeil(sued, 210, -31, -1, "gerade"); B.pfeil(sued, 210, 31, -1, "gerade"); B.pfeil(nord, 200, -31, 1, "gerade"); B.pfeil(nord, 200, 31, 1, "gerade");
      B.quer(sued, 96, -62, 62, "warte");
      B.haus(-360, -260, 150, 100); B.haus(170, 150, 120, 140); B.baeume([[-210, -180, 26], [230, -200, 30], [-260, 210, 28], [380, -150, 22], [-420, 170, 24]]);
    } };

  L.abknickend = { label: "Abknickende Vorfahrt", kurz: "abknickend", tags: "abknickende vorfahrt z 306 zusatzzeichen vorfahrtstraße knickt ab", kern: [720, 560],
    bau(B) { wiese(B);
      const P = [0, 0], o = { L: 1, R: 1, ab: 105 };
      const west = B.gerade(P, [-F_, 0], o), sued = B.gerade(P, [0, F_], o), ost = B.gerade(P, [F_, 0], o), nord = B.gerade(P, [0, -F_], o);
      B.knoten(P, [{ s: west, ende: "a" }, { s: sued, ende: "a" }, { s: ost, ende: "a" }, { s: nord, ende: "a" }], 46);
      // Vorfahrtstraße knickt von West nach Süd ab: breite Leitlinie durch den Knoten (Z 340, verbreitert) als Bogen
      B.linie(B.bogenPunkte([-100, 100], 100, -Math.PI / 2, 0, 6), "block");
      B.quer(ost, 96, -62, 0, "warte"); B.quer(nord, 96, -62, 0, "warte");
      B.baeume([[-200, -160, 30], [170, -190, 26], [220, 170, 28], [-230, 190, 22], [-380, -120, 22], [380, 180, 24]]); B.haus(140, -330, 130, 90);
    } };

  L.einmuendung_vf = { label: "Einmündung mit Vorfahrtstraße", kurz: "Einmündung", tags: "einmündung t-kreuzung vorfahrtstraße z 306 z 205 wartelinie", kern: [720, 520],
    bau(B) { wiese(B); const P = [0, -60];
      const west = B.gerade(P, [-F_, -60], { L: 1, R: 1, ab: 70 }), ost = B.gerade(P, [F_, -60], { L: 1, R: 1, ab: 70 });
      const sued = B.gerade(P, [0, F_], { L: 1, R: 1, ab: 110 });
      B.knoten(P, [{ s: west, ende: "a" }, { s: ost, ende: "a" }, { s: sued, ende: "a" }], 48);
      B.linie([[-70, -60], [70, -60]], "leit"); // Vorfahrtstraße: Leitlinie läuft durch
      B.quer(sued, 72, -62, 0, "warte");
      B.haus(-380, -330, 160, 100); B.haus(150, -330, 120, 100); B.baeume([[-200, 120, 30], [-300, 260, 26], [210, 140, 28], [320, 260, 22], [-60, -300, 24]]);
    } };

  L.mittelinsel = { label: "Mittelinsel mit Fußgängerüberweg", kurz: "Mittelinsel", tags: "mittelinsel querungshilfe fußgängerüberweg zebrastreifen z 293 z 350 z 222", kern: [700, 460],
    bau(B) { wiese(B); const M = B.M;
      // Straße quer, aufgeweitet um die Insel (Verschwenkung)
      const pts = [[-F_, 0], [-330, 0], [330, 0], [F_, 0]];
      const S = B.strasse(pts, { L: 1, R: 1, mitte: "keine", extraL: 0 });
      // Aufweitung: Asphaltflächen oben und unten zwischen -300…300
      const auf = (sy) => B.flaeche([[-330, sy * 62], [-190, sy * 92], [190, sy * 92], [330, sy * 62]], "asph", "asph");
      auf(1); auf(-1);
      // Gehweg muss der Aufweitung ausweichen: Gehweg breiter gezeichnet, dann Asphalt darüber (Ebenen-Reihenfolge erledigt das)
      // Insel
      const insel = [[-180, -14], [-60, -26], [60, -26], [180, -14], [180, 14], [60, 26], [-60, 26], [-180, 14]];
      B.flaeche(insel, "insel");
      // Linien: Sperrflächen-Keile vor der Insel und Leitlinien
      B.sperr([[-330, 0], [-180, -14], [-180, 14]]); B.sperr([[330, 0], [180, -14], [180, 14]]);
      B.linie([[-F_, 0], [-330, 0]], "leit"); B.linie([[330, 0], [F_, 0]], "leit");
      B.linie([[-330, 0], [-190, -30], [190, -30], [330, 0]], "voll"); B.linie([[-330, 0], [-190, 30], [190, 30], [330, 0]], "voll");
      // Zebrastreifen über beide Hälften (unterbrochen an der Insel)
      B.E.linie.push((c) => { c.fillStyle = B.F.linie; for (let y = -90; y < 90; y += M) { if (Math.abs(y) < 28) continue; c.fillRect(-36, y, 72, M * 0.5); } });
      B.baeume([[-260, -170, 28], [-420, 170, 26], [260, 170, 30], [420, -170, 24], [0, -190, 22], [0, 200, 22]]);
    } };

  L.parken_laengs = { label: "Straße mit Parkstreifen längs", kurz: "Parken längs", tags: "parkstreifen parken längs einparken parkstand z 314", kern: [720, 440],
    bau(B) { wiese(B); const M = B.M;
      const S = B.gerade([-F_, 0], [F_, 0], { L: 1, R: 1, extraL: 2.2 * M, extraR: 2.2 * M });
      const q = 62 + 2.2 * M;
      [-1, 1].forEach((sg) => { B.linie([[-F_, sg * 62], [F_, sg * 62]], "schmal"); for (let x = -F_ + 40; x < F_; x += 5.8 * M) B.linie([[x, sg * 62], [x, sg * q]], "voll"); });
      B.haus(-420, -330, 180, 110); B.haus(-150, -330, 120, 110); B.haus(120, -330, 160, 110); B.haus(-300, 220, 140, 110); B.haus(60, 220, 200, 110);
      B.baeume([[-460, 170, 22], [360, 170, 24], [420, -200, 22]]);
    } };

  L.parken_quer = { label: "Parkplatz mit Querparkständen", kurz: "Parken quer", tags: "parkbuchten quer parkplatz senkrecht einparken rückwärts", kern: [720, 560],
    bau(B) { wiese(B); const M = B.M;
      const S = B.gerade([-F_, 0], [F_, 0], { L: 1, R: 1, mitte: "keine" });
      const tiefe = 5 * M, br = 2.5 * M;
      [-1, 1].forEach((sg) => {
        const y0 = sg * 62, y1 = sg * (62 + tiefe);
        B.flaeche([[-F_, y0], [F_, y0], [F_, y1], [-F_, y1]], "asph", "asph");
        for (let x = -12 * br; x <= 12 * br; x += br) B.linie([[x, y0 + sg * 8], [x, y1]], "voll");
        B.linie([[-12 * br, y1 - sg * 2], [12 * br, y1 - sg * 2]], "voll");
      });
      B.E.bord.push((c) => { c.fillStyle = B.F.bord; c.fillRect(-F_, -62 - tiefe - 2.2, 2 * F_, 2 * (62 + tiefe + 2.2)); });
      B.E.geh.push((c) => { c.fillStyle = B.F.geh; c.fillRect(-F_, -62 - tiefe - 30, 2 * F_, 2 * (62 + tiefe + 30)); });
      B.baeume([[-300, -270, 28], [0, -280, 26], [300, -270, 30], [-160, 280, 24], [180, 280, 28]]);
    } };

  L.schutzstreifen = { label: "Schutzstreifen für Radfahrer", kurz: "Schutzstreifen", tags: "schutzstreifen radfahrer fahrrad rad leitlinie schmal", kern: [700, 440],
    bau(B) { wiese(B); const M = B.M;
      const S = B.gerade([-F_, 0], [F_, 0], { L: 1, R: 1, radL: "schutz", radR: "schutz", mitte: "keine" });
      [-400, 0, 400].forEach((x) => { B.rad([x - 120, -62 - 0.8 * M - 3], 0); B.rad([x + 120, 62 + 0.8 * M + 3], Math.PI); });
      B.haus(-380, -300, 160, 100); B.haus(160, 220, 180, 100); B.baeume([[-120, -220, 26], [260, -230, 30], [-300, 230, 28], [420, -200, 22]]);
    } };

  L.fahrradstrasse = { label: "Fahrradstraße", kurz: "Fahrradstraße", tags: "fahrradstraße z 244.1 radfahrer nebeneinander", kern: [700, 440],
    bau(B) { wiese(B); const M = B.M;
      const S = B.gerade([-F_, 0], [F_, 0], { L: 1, R: 1, mitte: "leit" });
      B.flaeche([[-F_, -62], [F_, -62], [F_, 62], [-F_, 62]], "rgba(192,99,74,.20)", "belag");
      [-300, 200].forEach((x) => { B.rad([x, 31], 0); B.rad([x + 250, -31], Math.PI); });
      B.haus(-420, -310, 170, 110); B.haus(90, -310, 140, 110); B.haus(-200, 210, 160, 110); B.baeume([[300, 230, 30], [440, -200, 24], [-450, 200, 26]]);
    } };

  L.busspur = { label: "Straße mit Busspur", kurz: "Busspur", tags: "busspur bussonderfahrstreifen z 245 bus taxi", kern: [720, 460],
    bau(B) { wiese(B); const M = B.M;
      const S = B.gerade([-F_, 0], [F_, 0], { L: 2, R: 2, mitte: "voll" });
      B.linie([[-F_, 124], [F_, 124]], "rand"); B.linie([[-F_, 62], [F_, 62]], "rand");
      B.flaeche([[-F_, 62], [F_, 62], [F_, 124], [-F_, 124]], "rgba(224,163,46,.14)", "belag");
      [-360, 120, 600].forEach((x) => B.text([x, 93], Math.PI / 2, "BUS", 22));
      B.haus(-420, -330, 180, 100); B.haus(120, -330, 150, 100); B.haus(-200, 250, 220, 100); B.baeume([[330, 260, 30], [-480, 260, 24]]);
    } };

  L.verkehrsberuhigt = { label: "Verkehrsberuhigter Bereich", kurz: "Spielstraße", tags: "verkehrsberuhigter bereich spielstraße z 325.1 schrittgeschwindigkeit", kern: [700, 500],
    bau(B) { wiese(B); const M = B.M;
      // Mischfläche ohne Bordstein, gepflastert, mit Pflanzinseln als Versatz
      B.E.asph.push((c) => { c.fillStyle = B.F.pflaster; c.fillRect(-F_, -110, 2 * F_, 220); c.strokeStyle = "rgba(0,0,0,.08)"; c.lineWidth = 1;
        for (let y = -110; y <= 110; y += 14) { c.beginPath(); c.moveTo(-F_, y); c.lineTo(F_, y); c.stroke(); } });
      B.E.bord.push((c) => { c.fillStyle = B.F.bord; c.fillRect(-F_, -112.2, 2 * F_, 224.4); });
      [[-300, -110, 1], [0, 110, -1], [300, -110, 1]].forEach(([x, y, sg]) => {
        B.flaeche([[x - 90, y], [x - 60, y + sg * 56], [x + 60, y + sg * 56], [x + 90, y]], "insel"); B.baum(x, y + sg * 30, 22, "oben"); });
      B.haus(-460, -330, 160, 110); B.haus(-110, -330, 160, 110); B.haus(240, -330, 160, 110); B.haus(-300, 220, 160, 110); B.haus(120, 220, 160, 110);
    } };

  L.engstelle = { label: "Engstelle", kurz: "Engstelle", tags: "engstelle verengte fahrbahn z 208 z 308 vorrang gegenverkehr", kern: [720, 440],
    bau(B) { wiese(B); const M = B.M;
      const S = B.gerade([-F_, 0], [F_, 0], { L: 1, R: 1, mitte: "keine" });
      // Einengung von unten: Gehwegnase
      B.flaeche([[-170, 62], [-90, 4], [90, 4], [170, 62], [170, 120], [-170, 120]], "insel");
      B.linie([[-F_, 0], [-200, 0]], "leit"); B.linie([[200, 0], [F_, 0]], "leit");
      B.sperr([[-250, 62], [-120, 8], [-250, 8]]); B.sperr([[250, 62], [120, 8], [250, 8]]);
      B.baum(0, 70, 22, "oben");
      B.haus(-420, -310, 170, 100); B.haus(150, -310, 170, 100); B.baeume([[-330, 220, 28], [320, 230, 26]]);
    } };

  L.baustelle = { label: "Baustelle mit Verschwenkung", kurz: "Baustelle", tags: "baustelle verschwenkung gelbe markierung z 123 bake leitbaken", kern: [760, 440],
    bau(B) { wiese(B); const M = B.M;
      const S = B.gerade([-F_, 0], [F_, 0], { L: 1, R: 1, mitte: "keine" });
      // Baustellenfläche auf der unteren Fahrbahn
      B.flaeche([[-160, 6], [160, 6], [160, 62], [-160, 62]], "#c9b48a", "belag");
      B.linie([[-F_, 0], [-260, 0]], "leit"); B.linie([[260, 0], [F_, 0]], "leit");
      // gelbe Verschwenkungslinie
      B.E.linie.push((c) => { c.save(); c.strokeStyle = "#f2c230"; c.lineWidth = 4; c.setLineDash([]); c.beginPath(); c.moveTo(-F_, 4); c.lineTo(-300, 4); c.bezierCurveTo(-240, 4, -230, -40, -170, -40); c.lineTo(170, -40); c.bezierCurveTo(230, -40, 240, 4, 300, 4); c.lineTo(F_, 4); c.stroke(); c.restore(); });
      // Leitbaken rot-weiß
      B.E.oben.push((c) => { for (let x = -190; x <= 190; x += 38) { c.save(); c.translate(x, 10); c.fillStyle = "#fff"; c.fillRect(-4, -4, 8, 14); c.fillStyle = "#d8231a"; c.fillRect(-4, -4, 8, 4); c.fillRect(-4, 4, 8, 3); c.restore(); }
        c.save(); c.translate(-140, 36); c.fillStyle = "#e0a32e"; c.fillRect(0, 0, 40, 18); c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(46, 2, 60, 12); c.restore(); });
      B.haus(-420, -310, 170, 100); B.baeume([[200, -230, 28], [-300, 230, 26], [330, 230, 24]]);
    } };

  L.landstrasse_kurve = { label: "Landstraße mit Kurve", kurz: "Landstraße", tags: "landstraße kurve außerorts s-kurve warnlinie randlinie z 103", kern: [760, 560],
    bau(B) { wiese(B); const M = B.M;
      const pts = B.glatt([[-F_, 160], [-700, 160], [-360, 150], [-120, 60], [80, -60], [330, -150], [700, -160], [F_, -160]], 8);
      const S = B.strasse(pts, { L: 1, R: 1, geh: false, kante: false, mitte: "warn", rand: true });
      // Bankett
      B.E.geh.push((c) => { c.save(); c.strokeStyle = "rgba(160,150,120,.45)"; c.lineWidth = 2 * 62 + 26; c.lineJoin = "round"; c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); pts.forEach((p) => c.lineTo(p[0], p[1])); c.stroke(); c.restore(); });
      B.E.gras.push((c) => { c.fillStyle = B.F.gras2; c.fillRect(-F_, -F_, 2 * F_, F_ - 260); });
      B.baeume([[-320, 290, 30], [-200, 340, 24], [260, 40, 30], [420, 20, 26], [-380, -60, 28], [-220, -160, 34], [200, -320, 26], [520, -330, 22]]);
    } };

  /* Autobahn 2+2: Mittelstreifen ±A, je Richtung 2 Spuren, Randstreifen e, Standstreifen. Unten = Richtung Osten. */
  function autobahn(B) {
    const M = B.M, A = 24, e = 0.6 * M, Y = A + e + 124 + e, St = 2.5 * M; // Y = Außenkante der Fahrbahn
    [-1, 1].forEach((sg) => {
      B.flaeche([[-F_, sg * A], [F_, sg * A], [F_, sg * (Y + St)], [-F_, sg * (Y + St)]], "asph", "asph");
      B.linie([[-F_, sg * (A + e / 2)], [F_, sg * (A + e / 2)]], "rand");
      B.linie([[-F_, sg * (A + e + 62)], [F_, sg * (A + e + 62)]], "leitAB");
    });
    B.E.geh.push((c) => { c.fillStyle = "rgba(160,150,120,.45)"; c.fillRect(-F_, -(Y + St + 16), 2 * F_, 16); c.fillRect(-F_, Y + St, 2 * F_, 16); });
    B.flaeche([[-F_, -A], [F_, -A], [F_, A], [-F_, A]], "gruen", "belag");
    B.E.oben.push((c) => { c.fillStyle = B.F.planke; c.fillRect(-F_, -3, 2 * F_, 6); c.fillStyle = "rgba(0,0,0,.18)"; for (let x = -F_; x < F_; x += 70) c.fillRect(x, -4, 3, 8); });
    return { A, e, Y, St };
  }
  L.autobahn_ein = { label: "Autobahn mit Einfädelungsstreifen", kurz: "Auffahrt", tags: "autobahn einfädelungsstreifen auffahrt beschleunigungsstreifen z 330.1 einfädeln", kern: [900, 600],
    bau(B) { wiese(B); const M = B.M; const { A, e, Y, St } = autobahn(B);
      const x0 = -330, x1 = 330, x2 = 520; // Streifen beginnt x0, endet x1, Keil bis x2
      // Außenkante oben ohne Einfädeln: Randlinie
      B.linie([[-F_, -(Y - e / 2)], [F_, -(Y - e / 2)]], "rand");
      B.linie([[-F_, Y - e / 2], [x0 - 120, Y - e / 2]], "rand"); B.linie([[x2, Y - e / 2], [F_, Y - e / 2]], "rand");
      // Einfädelungsstreifen
      B.flaeche([[x0 - 120, Y], [x1, Y], [x2, Y], [x1, Y + 62], [x0 - 120, Y + 62]], "asph", "asph");
      B.linie([[x0 - 120, Y - e / 2], [x1, Y - e / 2]], "block");
      B.linie([[x0 - 120, Y + 62], [x1, Y + 62], [x2, Y + 4]], "rand");
      // Rampe von links unten
      const rampe = B.glatt([[-F_, 640], [-1300, 640], [-950, 500], [-700, Y + 31], [x0 - 120, Y + 31]], 8);
      B.strasse(rampe, { L: 0, R: 0, extraL: 31, extraR: 31, geh: false, kante: false, mitte: "keine" });
      B.linie(B.versatz(rampe.filter((q) => q[0] < -700), -27), "rand"); B.linie(B.versatz(rampe, 27), "rand");
      B.sperr([[x0 - 120, Y + 3], [-720, Y + 3], [-760, Y + 22]]);
      B.baeume([[-560, 470, 30], [-200, 420, 26], [200, 430, 28], [-300, -330, 30], [120, -350, 24], [500, -340, 28], [520, 390, 24]]);
    } };

  L.autobahn_aus = { label: "Autobahn mit Ausfädelungsstreifen", kurz: "Ausfahrt", tags: "autobahn ausfädelungsstreifen ausfahrt verzögerungsstreifen z 333 ausfahren", kern: [900, 600],
    bau(B) { wiese(B); const M = B.M; const { A, e, Y, St } = autobahn(B);
      const x0 = -520, x1 = -340, x2 = 300; // Keil x0→x1, Streifen bis x2, dann Rampe
      B.linie([[-F_, -(Y - e / 2)], [F_, -(Y - e / 2)]], "rand");
      B.linie([[-F_, Y - e / 2], [x0, Y - e / 2]], "rand"); B.linie([[x2 + 160, Y - e / 2], [F_, Y - e / 2]], "rand");
      B.flaeche([[x0, Y], [x1, Y + 62], [x2 + 40, Y + 62], [x2 + 40, Y]], "asph", "asph");
      B.linie([[x1, Y - e / 2], [x2 + 160, Y - e / 2]], "block");
      const rampe = B.glatt([[x2, Y + 31], [x2 + 200, Y + 45], [x2 + 420, Y + 130], [x2 + 700, 520], [F_, 560]], 8);
      B.strasse(rampe, { L: 0, R: 0, extraL: 31, extraR: 31, geh: false, kante: false, mitte: "keine" });
      B.linie(B.versatz(rampe, 27), "rand");
      B.linie([[x0, Y + 2], [x1, Y + 62], [x2, Y + 62]], "rand");
      B.sperr([[x2 + 160, Y + 4], [x2 + 330, Y + 4], [x2 + 330, Y + 60], [x2 + 230, Y + 40]]);
      B.pfeil({ pts: [[-F_, Y + 31], [F_, Y + 31]] }, F_ - 120, 0, 1, "gerade");
      B.baeume([[-560, 430, 30], [-200, 440, 26], [0, 460, 28], [-300, -330, 30], [120, -350, 24], [500, -340, 28]]);
    } };

  L.kreisel4 = { label: "Kreisverkehr mit 4 Armen", kurz: "Kreisverkehr", tags: "kreisverkehr kreisel z 215 z 205 vier arme", kern: [700, 640],
    bau(B) { wiese(B);
      B.kreisel([0, 0], 150, 80, [0, Math.PI / 2, Math.PI, -Math.PI / 2]);
      B.baeume([[-260, -230, 30], [250, -240, 28], [260, 240, 30], [-250, 250, 26], [-430, -150, 22], [430, 160, 24]]); B.haus(-470, 180, 140, 100); B.haus(330, -340, 150, 90);
    } };

  L.kreisel2 = { label: "Zweistreifiger Kreisverkehr", kurz: "Kreisel 2-streifig", tags: "kreisverkehr zweistreifig zwei fahrstreifen z 215 großer kreisel", kern: [800, 680],
    bau(B) { wiese(B);
      B.kreisel([0, 0], 210, 100, [0, Math.PI / 2, Math.PI, -Math.PI / 2], { R: 40 });
      B.E.linie.push((c) => { c.save(); c.strokeStyle = B.F.linie; c.lineWidth = 3.4; c.setLineDash([3 * B.M, 3 * B.M]); c.beginPath(); c.arc(0, 0, 155, 0, 7); c.stroke(); c.restore(); });
      B.baeume([[-330, -300, 30], [330, -300, 28], [330, 300, 30], [-330, 300, 26]]);
    } };

  L.ampelkreuzung = { label: "Große Ampelkreuzung mit Abbiegespuren", kurz: "Ampelkreuzung", tags: "ampelkreuzung lichtzeichenanlage abbiegespur linksabbieger rechtsabbieger haltlinie pfeile z 297", kern: [900, 720],
    bau(B) { wiese(B); const M = B.M;
      // je Arm: 3 Spuren zu (links, gerade, rechts), 2 weg
      const P = [0, 0], o = { L: 3, R: 2, mitte: "voll", ab: 226, spurLinie: "leit" };
      const arme = [0, Math.PI / 2, Math.PI, -Math.PI / 2].map((w) => { const s = B.gerade(P, B.add(P, B.mul(B.dir(w), F_)), o); return { s, ende: "a" }; });
      // Achtung: Blick aus dem Knoten hinaus: rechts = Gegenrichtung (wegfahrend)… Zufahrt liegt links.
      B.knoten(P, arme.map((a) => a), 56);
      arme.forEach(({ s }) => {
        // Zufahrt links in Blickrichtung hinaus (3 Spuren, -186…0), Haltlinie bei 200
        B.quer(s, 226, -186, -4, "halt");
        // Spurbegrenzung durchgezogen vor der Haltlinie
        [-62, -124].forEach((q) => B.linie(B.teil(B.versatz(s.pts, q), 226, 460), "voll"));
        B.pfeil(s, 320, -31, -1, "links"); B.pfeil(s, 320, -93, -1, "gerade"); B.pfeil(s, 320, -155, -1, "rechts");
        B.zebra(s, 170, 3); // Fußgängerfurt nah an der Kreuzung
      });
      B.baeume([[-420, -380, 30], [420, -380, 30], [420, 380, 30], [-420, 380, 30]]);
    } };

  L.bahnuebergang = { label: "Bahnübergang", kurz: "Bahnübergang", tags: "bahnübergang andreaskreuz z 201 schranke gleis zug z 151", kern: [720, 520],
    bau(B) { wiese(B);
      const S = B.gerade([0, F_], [0, -F_], { L: 1, R: 1, geh: false, kante: false, rand: true, mitte: "voll", luecken: [[F_ - 70, F_ + 70]] });
      B.gleis([-F_, 0], [F_, 0]);
      B.E.oben.push((c) => { // Fahrbahn über das Gleis (Gummiplatten), Schienen bleiben sichtbar
        c.fillStyle = B.F.asph; c.globalAlpha = .9; c.fillRect(-62, -40, 124, 80); c.globalAlpha = 1; c.fillStyle = B.F.gleis; c.fillRect(-62, -27, 124, 5); c.fillRect(-62, 22, 124, 5); });
      B.quer(S, F_ - 150, 0, 62, "halt"); B.quer(S, F_ + 150, -62, 0, "halt");
      B.baeume([[-220, -200, 30], [240, -230, 26], [260, 200, 30], [-280, 220, 26], [-450, -160, 22], [460, 170, 24]]);
    } };

  L.versetzt = { label: "Versetzte Kreuzung", kurz: "Versetzt", tags: "versetzte kreuzung zwei einmündungen rechts vor links", kern: [760, 560],
    bau(B) { wiese(B);
      const P1 = [-130, 0], P2 = [130, 0];
      const west = B.gerade(P1, [-F_, 0], { ab: 70 }), mitte = B.gerade(P1, P2, { ab: 70, bis: 190 }), ost = B.gerade(P2, [F_, 0], { ab: 70 });
      const nord = B.gerade(P1, [-130, -F_], { ab: 70, mitte: "keine" }), sued = B.gerade(P2, [130, F_], { ab: 70, mitte: "keine" });
      B.knoten(P1, [{ s: west, ende: "a" }, { s: mitte, ende: "a" }, { s: nord, ende: "a" }], 40);
      B.knoten(P2, [{ s: mitte, ende: "b" }, { s: ost, ende: "a" }, { s: sued, ende: "a" }], 40);
      B.haus(-480, -330, 160, 110); B.haus(220, -320, 170, 110); B.haus(-430, 200, 170, 110); B.baeume([[10, -200, 28], [-20, 220, 30], [330, 230, 24]]);
    } };

  L.kreuzung_neu = { label: "Kreuzung (neu gezeichnet)", kurz: "Kreuzung", tags: "kreuzung rechts vor links gleichrangig vier arme", kern: [700, 560],
    bau(B) { wiese(B);
      kreuz(B, [0, 0], 0, Math.PI / 2, { L: 1, R: 1, ab: 100, mitte: "keine" }, { L: 1, R: 1, ab: 100, mitte: "keine" });
      B.haus(-420, -320, 160, 110); B.haus(200, -320, 150, 110); B.haus(220, 190, 170, 110); B.baeume([[-200, -170, 30], [180, -170, 26], [-220, 190, 30], [190, 170, 22], [-420, 200, 24]]);
    } };

  /* Zeichnet Vorlage key in c, Ursprung = Mitte der Vorlage (c ist schon verschoben/gedreht/skaliert) */
  const CACHE = {};
  function bau(key, nacht) {
    const k = key + (nacht ? ":n" : ":t"); if (CACHE[k]) return CACHE[k];
    const V = L[key]; if (!V) return null;
    const B = Bau(farben(nacht)); V.bau(B); CACHE[k] = B; return B;
  }
  function zeichne(c, key, nacht) { const B = bau(key, nacht); if (!B) return false; c.save(); zeichneEbenen(c, B); c.restore(); return true; }
  /* kleines Vorschaubild (für die Kacheln in der Seitenleiste) */
  const VORSCHAU = {};
  function vorschau(key, w, h) {
    const k = key + w + "x" + h; if (VORSCHAU[k]) return VORSCHAU[k];
    if (typeof document === "undefined") return "";
    const V = L[key]; if (!V) return "";
    const cv = document.createElement("canvas"), d = 2; cv.width = w * d; cv.height = h * d;
    const c = cv.getContext("2d"), s = Math.min(w / V.kern[0], h / V.kern[1]) * 1.05;
    c.setTransform(d * s, 0, 0, d * s, d * w / 2, d * h / 2); zeichne(c, key, false);
    try { VORSCHAU[k] = cv.toDataURL("image/png"); } catch (e) { VORSCHAU[k] = ""; }
    return VORSCHAU[k];
  }
  const TafelStrassen = { VORLAGEN: L, zeichne, vorschau, farben, Bau, SPUR, M, FERN };
  if (typeof module !== "undefined" && module.exports) module.exports = TafelStrassen; else wurzel.TafelStrassen = TafelStrassen;
})(typeof window !== "undefined" ? window : globalThis);
