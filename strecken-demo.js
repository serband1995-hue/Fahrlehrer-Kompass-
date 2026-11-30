/* W35 Strecken: erfundene Vorführ-Strecken in Offenbach (keine echte Aufnahme, keine Personen außer erfundenen Vornamen).
   Die Linien entstehen aus Abschnitten (Richtung in Grad, Länge in m, Kurve in Grad je 100 m) und sehen aus wie Straßen.
   Genutzt von scripts/strecken-vorschau.mjs (Vorschaubilder), scripts/strecken-test.mjs und buero-vorfuehrung.js (Vorführung). */
(function (wurzel) {
  "use strict";
  function linie(start, teile) {
    const pk = [[start[0], start[1]]]; let lat = start[0], lon = start[1];
    const mLat = 111320, mLon = 111320 * Math.cos(start[0] * Math.PI / 180);
    let z = 1;
    const zufall = () => { z = (z * 16807) % 2147483647; return z / 2147483647 - 0.5; };
    teile.forEach(([richtung, laenge, kurve]) => {
      let r = richtung; const schritt = 12, n = Math.max(1, Math.round(laenge / schritt));
      for (let i = 0; i < n; i++) {
        r += (kurve || 0) * schritt / 100 + zufall() * 1.2;
        lat += Math.cos(r * Math.PI / 180) * schritt / mLat; lon += Math.sin(r * Math.PI / 180) * schritt / mLon;
        pk.push([Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5]);
      }
    });
    return pk;
  }
  // Ecke: kurzer Bogen statt harter Knick
  const ecke = (von, nach) => { const d = ((nach - von + 540) % 360) - 180; return [von, 24, d / 0.24 / 1]; };
  const ROH = [
    { name: "Kaiserlei – Spurwechsel auf der Berliner Straße", zwecke: ["fahrstreifenwechsel", "innerorts"], wer: "Serban", tage: 2, start: [50.1046, 8.7432],
      teile: [[95, 600, 0], ecke(95, 120), [120, 900, -1], [118, 500, 0], ecke(118, 30), [30, 420, 0], ecke(30, 300), [300, 1100, 0.6], ecke(300, 250), [250, 400, 0]],
      mk: [[0.12, "ampel"], [0.33, "vorfahrtstrasse"], [0.55, "notiz", "Zweispurig: früh Schulterblick links"], [0.74, "ampel"], [0.9, "zebrastreifen"]] },
    { name: "Grundfahraufgaben Hafen-Parkplatz", zwecke: ["grundfahraufgaben", "einparken"], wer: "Jelena", tage: 5, start: [50.1102, 8.7768],
      teile: [[80, 180, 0], ecke(80, 170), [170, 120, 0], ecke(170, 260), [260, 160, 0], ecke(260, 350), [350, 90, 0], ecke(350, 80), [80, 60, 0]],
      mk: [[0.2, "notiz", "Rückwärts einparken: Lücke vor dem Kiosk"], [0.5, "spielstrasse"], [0.8, "stopp"]] },
    { name: "Prüfungsstrecke Bieber – Rumpenheim", zwecke: ["pruefungsstrecke", "ueberland", "vorfahrt"], wer: "Serban", tage: 9, start: [50.0905, 8.8031],
      teile: [[10, 700, 0.4], ecke(10, 340), [340, 1300, -0.3], [355, 900, 0.5], ecke(355, 60), [60, 1200, 0], ecke(60, 15), [15, 1500, -0.5], ecke(15, 290), [290, 700, 0], ecke(290, 200), [200, 600, 0]],
      mk: [[0.08, "vorfahrt_achten"], [0.2, "tempo30"], [0.31, "kinder"], [0.46, "rechts_vor_links"], [0.6, "kreisverkehr"], [0.72, "gefahr", "Wildwechsel am Waldrand"], [0.85, "stopp"], [0.95, "baustelle", "", "2027-01-31"]] },
    { name: "Innenstadt: rechts vor links üben", zwecke: ["vorfahrt", "innerorts"], wer: "Murat", tage: 12, start: [50.1031, 8.7611],
      teile: [[0, 260, 0], ecke(0, 90), [90, 240, 0], ecke(90, 180), [180, 200, 0], ecke(180, 90), [90, 300, 0], ecke(90, 0), [0, 380, 0], ecke(0, 270), [270, 520, 0], ecke(270, 180), [180, 160, 0]],
      mk: [[0.1, "rechts_vor_links"], [0.24, "rechts_vor_links"], [0.38, "fahrradstrasse"], [0.52, "rechts_vor_links"], [0.7, "zebrastreifen"], [0.86, "tempo30"]] },
    { name: "Kreisverkehre Lauterborn", zwecke: ["kreisverkehr", "innerorts"], wer: "Lisa", tage: 20, start: [50.0871, 8.7578],
      teile: [[100, 500, 0], [100, 120, 300], [100, 600, -0.5], ecke(95, 200), [200, 400, 0], [200, 110, -320], [200, 500, 0.8], ecke(240, 330), [330, 700, 0]],
      mk: [[0.18, "kreisverkehr"], [0.5, "kreisverkehr"], [0.75, "vorfahrt_achten"]] },
    { name: "Dunkelfahrt Richtung Heusenstamm", zwecke: ["dunkelheit", "ueberland"], wer: "Jelena", tage: 33, start: [50.0812, 8.7811],
      teile: [[170, 900, 0.3], [178, 1400, -0.4], ecke(170, 210), [210, 1600, 0.2], ecke(220, 120), [120, 800, 0]],
      mk: [[0.3, "gefahr", "Unbeleuchtet, Fernlicht üben"], [0.82, "stopp"]] },
  ];
  function datum(tageZurueck) { const d = new Date(Date.UTC(2026, 10, 29)); d.setUTCDate(d.getUTCDate() - tageZurueck); return d.toISOString().slice(0, 10); }
  const VERFASSER = { Serban: "fl-demo-1", Jelena: "fl-demo-2", Murat: "fl-demo-3", Lisa: "fl-demo-4" };
  function strecken(SK, fs) {
    return ROH.map((r, i) => {
      const roh = linie(r.start, r.teile), c = SK.kumuliert(roh), ges = c[c.length - 1];
      const merk = r.mk.map(([anteil, typ, notiz, bis]) => { const j = c.findIndex((x) => x >= anteil * ges); const p = roh[Math.max(0, j)]; return { lat: p[0], lon: p[1], typ, notiz, bis }; });
      const f = SK.zumSpeichern(roh, merk, {});
      return { id: "str-demo-" + (i + 1), fahrschule_id: fs || "fs-test-1", name: r.name, zwecke: r.zwecke, punkte: f.punkte, markierungen: f.markierungen, laenge_m: f.laenge_m,
        verfasser_id: VERFASSER[r.wer], verfasser_vorname: r.wer, erstellt_am: datum(r.tage), geaendert_am: datum(r.tage) };
    });
  }
  // Roh-Linie (wie aufgenommen) für die Aufnahme-Vorschau
  function rohLinie(nr) { const r = ROH[nr || 0]; return linie(r.start, r.teile); }
  const API = { strecken, rohLinie, VERFASSER };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else wurzel.STRECKEN_DEMO = API;
})(typeof window !== "undefined" ? window : globalThis);
