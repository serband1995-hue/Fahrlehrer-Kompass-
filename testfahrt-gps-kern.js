/* Prüfungstestfahrt mit GPS – Kern (nur Rechnen und Bild, ohne App, ohne Gerät). Wird von testfahrt-gps.js und testfahrt.js benutzt, geprüft in scripts/testfahrt-gps-kern-test.mjs.
   Braucht strecken-kern.js (SK) und testfahrt-kern.js (TK).
   - Zeit: Alles rechnet mit m, den Millisekunden der stetigen Uhr (performance.now) innerhalb eines Abschnitts a. Ein Abschnitt beginnt mit jedem GPS-Start.
     Zwischen zwei Abschnitten wird nie gerechnet, auch nicht über Lücken: Ohne guten Punkt gibt es keinen Ort.
   - Punkt der Linie: { a, m, lat, lon }. Ort an einer Stelle: g = { a, m, v, p } mit m = Tipp, v = Korrektur in Sekunden, p = [lat, lon] oder null.
   Datenschutz: Die Linie verlässt das Handy nie, zum Server gehen nur die Orte aus TG.zumSenden. */
(function (g) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const SK = g.SK || (node ? require("./strecken-kern.js") : null), TK = g.TK || (node ? require("./testfahrt-kern.js") : null);
  const TG = {};
  TG.TOLERANZ_MS = 3000;       // so weit darf ein Punkt höchstens vom Tipp entfernt oder verspätet sein
  TG.LUECKE_MS = 5000;         // längere Pause zwischen zwei Punkten: die Linie bricht ab
  TG.DICHT_MS = 800;           // höchstens ein Punkt je 0,8 Sekunden
  TG.VERSATZ = [0, 2, 5, 10];  // „Zu spät getippt?“ in Sekunden
  TG.LINIE_TAGE = 7;           // so lange bleibt die Linie höchstens im Handy
  const UHR_SPRUNG_MS = 2000, REIHE = 3, FELD_MIN_M = 200;
  const zahl = Number.isFinite, istP = (p) => Array.isArray(p) && p.length === 2 && zahl(p[0]) && zahl(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;

  /* ---------- Punkte annehmen ---------- */
  // alt = letzter Abschnitt (Zustand oder seine Kennung). a ist nur eine Kennung, größer als die vorige.
  // Die drei Zähler gelten für Fälle nacheinander: ältere Zeitstempel, zu späte Punkte, Sprünge.
  TG.abschnitt = (jetzt, alt) => {
    const vor = alt && typeof alt === "object" ? alt.a : alt;
    return { a: zahl(vor) ? Math.max(vor + 1, jetzt) : jetzt, basis: null, ts: null, letzter: null, alt: 0, spaet: 0, spruenge: 0 };
  };
  /* fix = { lat, lon, acc, ts }, ankunft = performance.now() beim Rückruf, jetzt = Date.now() (nur für die Kennung eines neuen Abschnitts).
     basis = kleinster Abstand zwischen Ankunft und Zeitstempel. Damit gilt für jeden angenommenen Punkt: ankunft - TOLERANZ_MS <= m <= ankunft. */
  TG.annehmen = (z, fix, ankunft, jetzt) => {
    const nein = (urteil, neu) => ({ z: Object.assign({}, z, neu), punkt: null, urteil });
    if (!fix || !zahl(fix.ts) || !zahl(ankunft) || !istP([fix.lat, fix.lon])) return nein("ungueltig");
    if (!zahl(fix.acc) || fix.acc < 0 || fix.acc > SK.GENAU_MAX_M) return nein("ungenau");
    const d = ankunft - fix.ts;
    // Erster Punkt eines neuen Abschnitts: gilt immer, seine Ankunft ist der Bezug
    const neuerAbschnitt = () => TG.annehmen(TG.abschnitt(jetzt, z), fix, ankunft, jetzt);
    if (z.ts !== null && fix.ts <= z.ts) {
      const n = z.alt + (fix.ts < z.ts ? 1 : 0); // gleicher Zeitstempel: nur eine Wiederholung
      return n >= REIHE ? neuerAbschnitt() : nein("alt", { alt: n });
    }
    if (z.basis !== null && z.basis - d > UHR_SPRUNG_MS) return neuerAbschnitt(); // der erste Punkt war veraltet
    const basis = z.basis === null ? d : Math.min(z.basis, d), neu = { ts: fix.ts, basis, alt: 0 };
    if (d - basis > TG.TOLERANZ_MS) return z.spaet + 1 >= REIHE ? neuerAbschnitt() : nein("spaet", Object.assign(neu, { spaet: z.spaet + 1 }));
    neu.spaet = 0;
    const m = Math.round(fix.ts + basis), l = z.letzter;
    if (l && m - l.t < TG.DICHT_MS) return nein("dicht", neu);
    const lat = SK.runden(fix.lat), lon = SK.runden(fix.lon);
    if (SK.punktPruefen({ lat, lon, acc: fix.acc, t: m }, l) === "sprung") return z.spruenge + 1 >= REIHE ? neuerAbschnitt() : nein("sprung", Object.assign(neu, { spruenge: z.spruenge + 1 }));
    return { z: Object.assign({}, z, neu, { spruenge: 0, letzter: { lat, lon, t: m } }), punkt: { a: z.a, m, lat, lon }, urteil: "ok" }; // „nah“ gilt: Auch im Stand muss der Ort bekannt sein
  };

  /* ---------- Ort einer Stelle ---------- */
  // Zeitlich nächster Punkt desselben Abschnitts, bei Gleichstand der frühere. Nichts wird gemittelt oder geschätzt.
  TG.ortBei = (punkte, a, m) => {
    let best = null, weit = Infinity;
    (punkte || []).forEach((p) => {
      if (p.a !== a) return;
      const d = Math.abs(p.m - m);
      if (d <= TG.TOLERANZ_MS && (d < weit || (d === weit && p.m < best.m))) { best = p; weit = d; }
    });
    return best ? [best.lat, best.lon] : null;
  };
  TG.marke = (z, ankunft, punkte) => { if (!z) return null; const m = Math.round(ankunft); return { a: z.a, m, v: 0, p: TG.ortBei(punkte, z.a, m) }; };
  // Immer vom ursprünglichen Tipp aus, nie von der letzten Korrektur
  const ortMit = (punkte, x, v) => TG.ortBei(punkte, x.a, x.m - v * 1000);
  TG.moeglich = (punkte, x) => Object.fromEntries(TG.VERSATZ.map((v) => [v, !!x && !!ortMit(punkte, x, v)]));
  TG.versetzen = (punkte, x, v) => {
    const p = x && TG.VERSATZ.includes(v) ? ortMit(punkte, x, v) : null;
    return p ? Object.assign({}, x, { v, p }) : x;
  };
  // Beim Öffnen der Auswertung: Orte neu aus der Linie, mit der gewählten Korrektur (zählt auch einen Punkt, der erst kurz nach dem Tipp kam).
  // Unveränderte Einträge bleiben dieselben Objekte, so ist eine Änderung leicht zu erkennen.
  TG.auffrischen = (liste, punkte) => (liste || []).map((x) => {
    if (!TK.istOrt(x) || !x.g) return x;
    const p = ortMit(punkte, x.g, x.g.v || 0), alt = x.g.p;
    return !p || (istP(alt) && alt[0] === p[0] && alt[1] === p[1]) ? x : Object.assign({}, x, { g: Object.assign({}, x.g, { p }) });
  });

  /* ---------- Linie und Bild ---------- */
  TG.linie = (punkte) => {
    const stuecke = []; let l = null;
    (punkte || []).slice().sort((x, y) => x.a - y.a || x.m - y.m).forEach((p) => {
      if (!l || p.a !== l.a || p.m - l.m > TG.LUECKE_MS) stuecke.push([]);
      stuecke[stuecke.length - 1].push([p.lat, p.lon]); l = p;
    });
    return stuecke.filter((s) => s.length > 1).map((s) => SK.vereinfachen(s, 4));
  };
  // Kleines Feld (Stand an der Ampel) auf 200 m erweitern, sonst wird das Zittern riesig. Zwei gedachte Ecken genügen.
  const ecken = (alle) => {
    const la = alle.map((p) => p[0]), lo = alle.map((p) => p[1]), grenze = (l) => l.reduce(([a, b], x) => [Math.min(a, x), Math.max(b, x)], [Infinity, -Infinity]);
    const [s, n] = grenze(la), [w, o] = grenze(lo), mLat = (s + n) / 2, mLon = (w + o) / 2;
    if (Math.max(SK.abstand([s, mLon], [n, mLon]), SK.abstand([mLat, w], [mLat, o])) >= FELD_MIN_M) return [];
    const jeGrad = 111195, dLat = FELD_MIN_M / 2 / jeGrad, dLon = dLat / Math.max(0.01, Math.cos((mLat * Math.PI) / 180));
    return [[mLat - dLat, mLon - dLon], [mLat + dLat, mLon + dLon]];
  };
  // dieselbe Fahne wie am Ziel in TK.strasse, Fuß des Mastes auf 0/0, mit weißem Rand (sonst im Dunkeln nicht zu sehen)
  const FAHNE = '<path d="M0 0V-31H20.7V-17H0" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/><path d="M0 0V-31" stroke="#24242A" stroke-width="1.5"/><path d="M.7-31H20.7V-17H.7Z" fill="#fff" stroke="#24242A" stroke-width=".8"/><path d="M.7-31H5.7V-26.3H.7ZM10.7-31H15.7V-26.3H10.7ZM5.7-26.3H10.7V-21.6H5.7ZM15.7-26.3H20.7V-21.6H15.7ZM.7-21.6H5.7V-17H.7ZM10.7-21.6H15.7V-17H10.7Z" fill="#24242A"/>';
  const RAND = 44, STAND = 16;
  /* stuecke aus TG.linie, stellen = [{ x: Eintrag, p, stand, e }], wahl = Nummer der gewählten Stelle. Gibt es weder Linie noch Ort: "".
     Tippflächen: Kreise mit data-stelle="<n>" ganz oben, die der gewählten Stelle darunter, damit enge Nachbarn erreichbar bleiben. */
  TG.bild = (stuecke, stellen, opts) => {
    const o = opts || {}, w = o.w > 0 ? o.w : 328, h = o.h > 0 ? o.h : 300, linien = (stuecke || []).filter((s) => s && s.length);
    const orte = (stellen || []).filter((s) => s && s.x && Number.isInteger(s.x.n) && istP(s.p));
    const alle = [].concat(...linien, orte.map((s) => s.p)); if (!alle.length) return "";
    const proj = SK.projektion(alle.concat(ecken(alle)), w, h, RAND), r1 = (x) => Math.round(x * 10) / 10, auf = (p) => proj(p).map(r1);
    const pfade = linien.map((s) => SK.pfadD(s, proj)), zug = (d, farbe, dick) => `<path class="tf-zug" d="${d}" fill="none" stroke="${farbe}" stroke-width="${dick}" stroke-linecap="round" stroke-linejoin="round"/>`;
    let start = "", ziel = "";
    if (linien.length) {
      const l = linien[linien.length - 1], [ax, ay] = auf(linien[0][0]), [zx, zy] = auf(l[l.length - 1]);
      start = `<circle cx="${ax}" cy="${ay}" r="7" fill="#fff"/><circle cx="${ax}" cy="${ay}" r="4.5" fill="#fff" stroke="#3A4048" stroke-width="2"/>`; ziel = `<g transform="translate(${zx} ${zy})">${FAHNE}</g>`;
    }
    const teil = (inhalt, x, y, groesse) => inhalt.replace("<svg ", `<svg x="${r1(x - groesse / 2)}" y="${r1(y - groesse / 2)}" width="${groesse}" height="${groesse}" `);
    const zeichen = (s) => { const [x, y] = auf(s.p); return `<circle cx="${x}" cy="${y}" r="10" fill="#fff"/>${teil(TK.standZeichen(s.stand, s.e), x, y, STAND)}`; };
    const mitSchild = (s) => {
      const [x, y] = auf(s.p), hoch = y >= 58 ? -1 : 1, mitte = r1(y + hoch * 38); // oben kein Platz: Schild unter die Stelle
      return `<g class="tf-gewaehlt"><path d="M${x} ${y}V${mitte}" stroke="#fff" stroke-width="5"/><path d="M${x} ${y}V${mitte}" stroke="#5B6567" stroke-width="2.4"/>${TK.bildTeil(s.x, x, mitte, 34)}<circle cx="${x}" cy="${y}" r="14.5" fill="#fff"/><circle cx="${x}" cy="${y}" r="12.7" fill="#24242A"/>${zeichen(s)}</g>`;
    };
    const gewaehlt = orte.filter((s) => s.x.n === o.wahl), andere = orte.filter((s) => s.x.n !== o.wahl);
    const tippen = gewaehlt.concat(andere).map((s) => { const [x, y] = auf(s.p); return `<circle data-stelle="${s.x.n}" cx="${x}" cy="${y}" r="22" fill="transparent"/>`; }).join("");
    const label = `${linien.length ? "Gefahrene Linie" : "Orte der Stellen"}${orte.length ? `, ${orte.length} ${orte.length === 1 ? "Stelle" : "Stellen"} mit Ort` : ""}`;
    return `<svg class="tf-linienbild" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}" style="color:#24242A;--tf-gut:#1E7A45;--tf-gelb:#A86A00"><g pointer-events="none">${pfade.map((d) => zug(d, "#fff", 9)).join("")}${pfade.map((d) => zug(d, "#3A4048", 6)).join("")}${start}${ziel}${andere.map(zeichen).join("")}${gewaehlt.map(mitSchild).join("")}</g>${tippen}</svg>`;
  };

  /* ---------- Senden, Löschen, Karte ---------- */
  // gesendet = Einträge des Nachweises (TK.sauberListe). Nur Stellen mit Ort, jede Nummer einmal, nur n, lat, lon.
  TG.zumSenden = (eintraege, gesendet) => {
    const frei = new Set((gesendet || []).filter(TK.istOrt).map((x) => x.n)), aus = [];
    (eintraege || []).forEach((x) => {
      if (!TK.istOrt(x) || !TK.sauber(x) || !frei.has(x.n)) return;
      frei.delete(x.n); // wie im Nachweis zählt bei doppelter Nummer die erste Stelle
      if (x.g && istP(x.g.p)) aus.push({ n: x.n, lat: SK.runden(x.g.p[0]), lon: SK.runden(x.g.p[1]) });
    });
    return aus;
  };
  TG.ohneOrte = (eintraege) => (eintraege || []).map((x) => { const y = Object.assign({}, x); delete y.g; return y; });
  // Im Zweifel abgelaufen: Frist 0, keine Frist oder kein lesbares Datum
  TG.abgelaufen = (iso, tage, jetzt) => { const seit = new Date(iso).getTime(); return !(tage > 0) || !zahl(seit) || jetzt - seit >= tage * 86400000; };
  // Nur die Zahlen, ohne Bezeichnung: Google erfährt weder Schild noch Name
  TG.kartenUrl = (p) => SK.stelleUrl(p[0], p[1], "sonst");

  g.TG = TG;
  if (node) module.exports = TG;
})(typeof window !== "undefined" ? window : globalThis);
