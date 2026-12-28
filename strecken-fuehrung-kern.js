/* Strecke nachfahren, Stufe C1 – Rechenkern. Reines Rechnen: kein Bildschirm, kein Netz, keine Uhr, kein Speicher.
   Gerechnet wird auf der gespeicherten Linie, so wie sie ist; m ist überall der Meter dieser Linie.
   Braucht strecken-kern.js (SK). Fehlt SK, entsteht kein FK. Eingaben werden nie verändert.
   Datenschutz: Der Standort wird hier weder gespeichert noch gesendet. */
(function (wurzel) {
  "use strict";
  const SK = typeof module !== "undefined" && module.exports ? require("./strecken-kern.js") : wurzel.SK;
  if (!SK) return;

  const FK = {}, RAD = Math.PI / 180, ERDE = 6371008.8;
  const dreh = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180); // Unterschied zweier Richtungen, 0 bis 180
  // Gespeicherte Linie vorbereiten, nichts wird geglättet: p = gültige Punkte in Grad, xy = Meter (Ost, Nord), c = Meter ab Start (wie das m der Schilder)
  FK.linie = (punkte) => {
    const p = (Array.isArray(punkte) ? punkte : []).filter((q) => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])); if (p.length < 2) return null;
    const k = Math.cos(p[0][0] * RAD), zu = (q) => [(q[1] - p[0][1]) * RAD * ERDE * k, (q[0] - p[0][0]) * RAD * ERDE], c = SK.kumuliert(p); if (!(c[c.length - 1] > 0)) return null;
    return { p, xy: p.map(zu), c, zu, laenge: c[c.length - 1] };
  };
  const stueck = (l, m) => { let a = 0, b = l.c.length - 1; while (b - a > 1) { const h = (a + b) >> 1; if (l.c[h] <= m) a = h; else b = h; } return a; };
  const zwischen = (l, liste, m) => { const x = Math.max(0, Math.min(l.laenge, m)), i = stueck(l, x), d = l.c[i + 1] - l.c[i], t = d ? (x - l.c[i]) / d : 0; return [0, 1].map((j) => liste[i][j] + (liste[i + 1][j] - liste[i][j]) * t); };
  FK.ort = (l, m) => zwischen(l, l.p, m).map(SK.runden); // [lat, lon] bei Meter m
  FK.xy = (l, m) => zwischen(l, l.xy, m);
  const richtung = (a, b) => (Math.atan2(b[0] - a[0], b[1] - a[1]) / RAD + 360) % 360;
  FK.kurs = (l, m, von = 10, bis = 10) => richtung(FK.xy(l, m - von), FK.xy(l, m + bis)); // 0 = Norden, 90 = Osten
  // Wo zwischen den Metern von und bis kommt die Linie dem Punkt q (Meter) näher als max? Je Vorbeifahrt eine Antwort, der Reihe nach
  const treffer = (l, q, von, bis, max) => {
    const aus = []; let b = null;
    for (let i = stueck(l, Math.max(0, von)); i < l.c.length - 1 && l.c[i] <= bis; i++) {
      const [ax, ay] = l.xy[i], dx = l.xy[i + 1][0] - ax, dy = l.xy[i + 1][1] - ay, l2 = dx * dx + dy * dy, lang = l.c[i + 1] - l.c[i];
      let t = l2 ? ((q[0] - ax) * dx + (q[1] - ay) * dy) / l2 : 0;
      if (lang) t = Math.max((von - l.c[i]) / lang, Math.min((bis - l.c[i]) / lang, t)); t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(q[0] - ax - t * dx, q[1] - ay - t * dy), m = l.c[i] + t * lang;
      if (d > max) { b = null; continue; }
      if (!b || m - b.m > 80) { b = { m, d }; aus.push(b); } else if (d < b.d) { b.m = m; b.d = d; }
    }
    return aus;
  };
  // Zustand: modus "suche" | "auf" | "neben" | "ziel", m = Fortschritt in Metern, v = Meter je Sekunde, gegen = fährt die Strecke rückwärts
  FK.neu = (m0) => ({ modus: "suche", m: Math.max(0, Number(m0) || 0), t: 0, v: 0, bekannt: false, grenze: 1.5, kurs: null, anker: null, fehlt: 0, seit: 0, gegen: false, probe: null, sprung: 0 });
  // Neue Messung f = { lat, lon, acc, t = eigene Uhr in ms beim Eintreffen, nie die Zeit aus der Messung (3.3), v = coords.speed oder null } -> neuer Zustand
  // Messungen unter 0,4 s nach der letzten zählen nicht: Hakt das Handy, kommen mehrere auf einmal, und das Tempo würde riesig
  FK.weiter = (l, z, f) => {
    if (!f || !Number.isFinite(f.lat) || !Number.isFinite(f.lon) || !(f.acc >= 0 && f.acc <= SK.GENAU_MAX_M) || !(f.t >= z.t + 400)) return z;
    const q = l.zu([f.lat, f.lon]), n = Object.assign({}, z, { t: f.t, sprung: 0 }), dt = z.t ? (f.t - z.t) / 1000 : 0;
    if (!z.anker || dt > 15) { n.anker = { q, t: f.t }; n.kurs = null; n.bekannt = false; }
    else {
      const w = Math.hypot(q[0] - z.anker.q[0], q[1] - z.anker.q[1]), s = (f.t - z.anker.t) / 1000;
      if (w > 50 && w / s > SK.TEMPO_MAX_MS) return Object.assign({}, z, z.sprung >= 2 ? { anker: null, sprung: 0 } : { sprung: z.sprung + 1 });
      if (w >= 15) { n.kurs = richtung(z.anker.q, q); n.v = (z.v + w / s) / 2; n.bekannt = true; n.anker = { q, t: f.t }; }
      else if (s >= 5) { n.v = w / s; n.bekannt = true; n.anker = { q, t: f.t }; }
    }
    const echt = Number.isFinite(f.v) && f.v >= 0; n.grenze = echt ? 0.6 : 1.5; if (echt) { n.v = f.v; n.bekannt = true; }
    const passt = (x, grad) => n.kurs != null && dreh(n.kurs, FK.kurs(l, x.m, 20, 5)) <= grad;
    if (z.modus === "auf") {
      const weit = Math.min(1500, Math.max(60, dt * Math.max(n.v, 14) * 1.5 + 40)), soll = z.m + n.v * Math.min(dt, 15), preis = (x) => x.d + 0.15 * Math.abs(x.m - soll);
      const suche = (bis) => treffer(l, q, z.m - 30, bis, 40).sort((a, b) => preis(a) - preis(b)); let alle = suche(z.m + weit);
      // Knäuel in der Linie (das GPS wanderte bei der Aufnahme im Stand): Das Auto ist schon hindurch, m noch nicht. Erst dann 150 m weiter voraus suchen
      if (!alle.length) alle = suche(z.m + weit + 150); const x = alle.find((y) => n.kurs == null || passt(y, 110));
      if (alle.length) {
        // Im Stand wandert das GPS: Fortschritt nur beim Fahren und nie schneller als das Auto, sonst gälte eine Ansage an der Ampel schon als vorbei
        if (x && n.v >= n.grenze) n.m = Math.max(z.m, Math.min(x.m, z.m + n.v * Math.max(dt, 1) * 1.5 + 5));
        if (alle.some((y) => y.d <= 30)) { n.fehlt = 0; n.seit = 0; }
        if (n.m >= l.laenge - 30) n.modus = "ziel"; return n;
      }
      n.fehlt = z.fehlt + 1; n.seit = z.seit || f.t;
      if (n.fehlt >= 3 && f.t - n.seit >= 4000) { n.modus = "neben"; n.probe = null; n.fehlt = 0; n.seit = 0; n.gegen = treffer(l, q, z.m - 400, z.m - 20, 30).some((y) => n.kurs != null && dreh(n.kurs, FK.kurs(l, y.m)) >= 135); }
      return n;
    }
    if (z.modus === "ziel") return n;
    // Einstieg nur nahe der gewählten Stelle; zurück auf die Linie überall voraus, die früheste Stelle zuerst. Zwei Messungen in Fahrtrichtung müssen passen
    const suche = z.modus === "suche", x = treffer(l, q, suche ? z.m - 300 : z.m - 50, suche ? z.m + 300 : l.laenge, suche ? 30 : 20).find((y) => passt(y, 60));
    if (!x) { n.probe = null; return n; }
    if (z.probe != null && x.m > z.probe + 2 && x.m - z.probe <= n.v * Math.max(dt, 1) * 2 + 40) { n.modus = "auf"; n.m = x.m; n.probe = null; n.gegen = false; } else n.probe = x.m;
    return n;
  };
  // Die Uhr des Handys wurde zurückgestellt: neuer Zeitbezug, Ort und modus bleiben
  FK.neueUhr = (z) => Object.assign({}, z, { t: 0, anker: null, seit: 0, fehlt: 0 });
  // Tempo der letzten Messung zum Aufheben, z = Zustand nach FK.weiter. langsam: true, false oder null (unbekannt, das ist nie ein Stand)
  FK.tempo = (z) => ({ t: z.t, langsam: z.bekannt ? z.v < z.grenze : null, eigen: z.grenze > 1 });
  // Gilt der Wert ohne Unterbrechung lange genug (3 s mit coords.speed, 5 s mit geschätztem Tempo), und ist die letzte Messung höchstens 15 s alt?
  const anhaltend = (liste, jetzt, wert) => { const e = liste[liste.length - 1]; if (!e || jetzt - e.t > 15000) return false; for (let i = liste.length - 1; i >= 0 && liste[i].langsam === wert; i--) { if (i < liste.length - 1 && liste[i + 1].t - liste[i].t > 15000) return false; if (e.t - liste[i].t >= (e.eigen ? 5000 : 3000)) return true; } return false; };
  FK.stand = (liste, jetzt) => anhaltend(liste, jetzt, true);
  FK.rollt = (liste, jetzt) => anhaltend(liste, jetzt, false);
  // Künstliche Messung für die Vorschau
  FK.probe = (l, m, v, t) => { const p = FK.ort(l, m); return { lat: p[0], lon: p[1], acc: 5, t, v }; };
  // Schilder auf die Linie legen. Das gespeicherte m entscheidet nur bei Gleichstand. Je Vorbeifahrt in gleicher Richtung ein Eintrag
  FK.stellen = (l, markierungen) => {
    const aus = [];
    (Array.isArray(markierungen) ? markierungen : []).forEach((k, i) => {
      if (!k || !Number.isFinite(k.lat) || !Number.isFinite(k.lon)) return;
      const alle = treffer(l, l.zu([k.lat, k.lon]), 0, l.laenge, 40); if (!alle.length) return;
      const nah = Math.min(...alle.map((x) => x.d)), alt = Number.isFinite(k.m) ? k.m : 0;
      const best = alle.filter((x) => x.d <= nah + 1.5).sort((a, b) => Math.abs(a.m - alt) - Math.abs(b.m - alt))[0], grad = FK.kurs(l, best.m, 20, 20);
      alle.forEach((x) => { if (x === best || (x.d <= nah + 20 && dreh(FK.kurs(l, x.m, 20, 20), grad) <= 60)) aus.push({ i, m: Math.round(x.m), haupt: x === best }); });
    });
    return aus.sort((a, b) => a.m - b.m);
  };

  /* ---------- Für den Bildschirm ---------- */
  const ortOk = (pos) => !!pos && Number.isFinite(pos.lat) && Number.isFinite(pos.lon);
  // Nächstes Schild mindestens 10 m voraus: { i, in_m } oder null. stellen aus FK.stellen, heute = "JJJJ-MM-TT" in Ortszeit
  FK.naechsteStelle = (stellen, markierungen, m, heute) => {
    const x = (stellen || []).find((s) => { const k = (markierungen || [])[s.i]; return !!k && s.m >= m + 10 && !(k.typ === "baustelle" && k.bis && k.bis < heute); });
    return x ? { i: x.i, in_m: x.m - m } : null;
  };
  // Meter der Haupt-Vorbeifahrt oder null (mehr als 40 m neben der Linie)
  FK.meterVon = (l, markierung) => { const x = l && FK.stellen(l, [markierung]).find((s) => s.haupt); return x ? x.m : null; };
  // Meter Luftlinie von der Position { lat, lon } bis zur Einstiegsstelle, null ohne Position
  FK.luftlinie = (l, m0, pos) => (ortOk(pos) ? SK.abstand([pos.lat, pos.lon], FK.ort(l, m0)) : null);
  // Google Maps bis zum Einstieg: nur das Ziel, nie die eigene Position
  FK.zumStart = (l, m0) => { const p = FK.ort(l, m0); return `https://www.google.com/maps/dir/?api=1&destination=${p[0]}%2C${p[1]}&travelmode=driving`; };
  // Alle Vorbeifahrten höchstens 30 m neben pos, höchstens 3, der Reihe nach (für „Hier einsteigen“)
  FK.einstiege = (l, pos) => (ortOk(pos) ? treffer(l, l.zu([pos.lat, pos.lon]), 0, l.laenge, 30).slice(0, 3).map((x) => Math.round(x.m)) : []);

  if (typeof module !== "undefined" && module.exports) module.exports = FK; else wurzel.FK = FK;
})(typeof window !== "undefined" ? window : globalThis);
