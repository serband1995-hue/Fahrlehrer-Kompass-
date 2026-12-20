/* Büro: Bausteine für Kennzahlen und Diagramme (Runde 1, Richtung B „Kennzahlen zuerst“).
   Reine Funktionen, die HTML-Text liefern; kein Zugriff auf Büro-Daten. Aussehen: buero.css, Abschnitt „Kennzahlen-Bausteine“.
   Geladen vor buero.js. Hinweise (Text bei Mausberührung) stehen als <title> im Diagramm, also ohne eigenen Skript-Code.
     bdKachel({href, symbol, name, wert, wandel, spark, hinweis})  eine Kennzahl-Kachel (Link)
     bdKachelReihe(htmlDerKacheln)                                   Raster für mehrere Kacheln
     bdWandel(aktuell, vorher, {schlecht, einheit})                  „+12 %“ grün / „−5 %“ rot (schlecht:true dreht die Farben)
     bdMini(werte, {titel})                                          Mini-Kurve (Sparkline) ohne Achsen
     bdKurve(werte, {beschriftung:[], titel, einheit})               Kurve mit flacher Fläche und Achsen
     bdDonut(teile:[{name, wert, href}], {titel, mitte})             Ring mit Legende, Teile je Klick in eine Liste
     bdSymbol(svgPfade)                                              Symbol-Quadrat (zartes Grün) */
(function () {
  "use strict";
  const e = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const zDE = (n, st) => Number(n || 0).toLocaleString("de-DE", { minimumFractionDigits: st || 0, maximumFractionDigits: st || 0 });
  const r1 = (n) => Math.round(n * 10) / 10;

  // Geglättete Linie (monotone kubische Kurve, schwingt nicht unter oder über die Werte)
  function pfad(pts) {
    const n = pts.length;
    if (n < 2) return n ? `M${r1(pts[0][0])},${r1(pts[0][1])}` : "";
    const dx = [], m = [], t = [];
    for (let i = 0; i < n - 1; i++) { dx.push(pts[i + 1][0] - pts[i][0]); m.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1)); }
    t.push(m[0]);
    for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
    t.push(m[n - 2]);
    for (let i = 0; i < n - 1; i++) {
      if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
      const a = t[i] / m[i], b = t[i + 1] / m[i], h = Math.hypot(a, b);
      if (h > 3) { t[i] = (3 * a / h) * m[i]; t[i + 1] = (3 * b / h) * m[i]; }
    }
    let d = `M${r1(pts[0][0])},${r1(pts[0][1])}`;
    for (let i = 0; i < n - 1; i++) {
      const c = dx[i] / 3;
      d += ` C${r1(pts[i][0] + c)},${r1(pts[i][1] + c * t[i])} ${r1(pts[i + 1][0] - c)},${r1(pts[i + 1][1] - c * t[i + 1])} ${r1(pts[i + 1][0])},${r1(pts[i + 1][1])}`;
    }
    return d;
  }

  function bdSymbol(svgPfade) {
    return `<span class="sym" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${svgPfade || ""}</svg></span>`;
  }

  // Veränderung zur Vorperiode. vorher 0: keine Prozentzahl (würde „unendlich“), nur die Zahl der Neuen.
  function bdWandel(aktuell, vorher, opt) {
    opt = opt || {};
    const d = aktuell - vorher, einheit = opt.einheit || "zur Vorwoche";
    if (d === 0) return `<span class="wandel gleich">±0 <span class="wandel-text">${e(einheit)}</span></span>`;
    const gut = opt.schlecht ? d < 0 : d > 0;
    const zahl = vorher > 0 ? zDE(Math.abs(d / vorher) * 100) + " %" : zDE(Math.abs(d), Math.abs(d) % 1 ? 1 : 0); // Komma-UE: eine Nachkommastelle (nicht auf ganze Zahlen runden)
    return `<span class="wandel ${gut ? "plus" : "minus"}">${d > 0 ? "+" : "\u2212"}${zahl} <span class="wandel-text">${e(einheit)}</span></span>`;
  }

  function bdMini(werte, opt) {
    opt = opt || {};
    const w = (werte || []).map((v) => Number(v) || 0);
    if (w.length < 2) return "";
    const B = 120, H = 36, rand = 3, max = Math.max(...w), min = Math.min(...w), sp = max - min || 1;
    const pts = w.map((v, i) => [rand + (i / (w.length - 1)) * (B - 2 * rand), H - rand - ((v - min) / sp) * (H - 2 * rand)]);
    return `<svg class="mini" viewBox="0 0 ${B} ${H}" preserveAspectRatio="none" role="img" aria-label="${e(opt.titel || "Verlauf")}"><path class="mini-linie" d="${pfad(pts)}" vector-effect="non-scaling-stroke"/></svg>`;
  }

  function bdKachel(o) {
    const href = o.href ? ` href="${e(o.href)}"` : "";
    const tag = o.href ? "a" : "div";
    return `<${tag} class="kz-kachel"${href}${o.hinweis ? ` title="${e(o.hinweis)}"` : ""}${o.id ? ` data-kz="${e(o.id)}"` : ""}>
      <div class="kz-kopf"><span class="kz-name">${e(o.name)}</span>${o.symbol ? bdSymbol(o.symbol) : ""}</div>
      <div class="kz-zahl">${e(o.wert)}</div>
      <div class="kz-fuss">${o.wandel || ""}${o.spark ? `<span class="kz-spark">${o.spark}</span>` : ""}</div>
    </${tag}>`;
  }
  function bdKachelReihe(html) { return `<div class="kz-reihe">${html}</div>`; }

  function bdKurve(werte, opt) {
    opt = opt || {};
    const w = (werte || []).map((v) => Number(v) || 0), beschr = opt.beschriftung || [];
    const B = 520, H = 210, links = 34, rechts = 24, oben = 16, unten = 30;
    if (!w.length) return "";
    const rohMax = Math.max(...w, 1), schr = rohMax > 40 ? 20 : 2, max = Math.ceil(rohMax / schr) * schr; // gerade ganze Zahl: Rasterwerte (0, Hälfte, Ende) sind immer ganz
    const x = (i) => links + (w.length > 1 ? (i / (w.length - 1)) : 0.5) * (B - links - rechts);
    const y = (v) => H - unten - (v / max) * (H - unten - oben);
    const pts = w.map((v, i) => [x(i), y(v)]);
    const l = pfad(pts), grund = H - unten;
    const flaeche = `${l} L${r1(pts[pts.length - 1][0])},${grund} L${r1(pts[0][0])},${grund} Z`;
    const gitter = [0, 0.5, 1].map((f) => `<line class="d-gitter" x1="${links}" x2="${B - rechts}" y1="${r1(y(max * f))}" y2="${r1(y(max * f))}"/><text class="bk-skala" x="${links - 6}" y="${r1(y(max * f)) + 4}" text-anchor="end">${zDE(max * f)}</text>`).join("");
    const jede = w.length > 8 ? Math.ceil(w.length / 6) : 1;
    const achse = beschr.map((t, i) => ((w.length - 1 - i) % jede === 0)
      ? `<text class="bk-achse" x="${r1(x(i))}" y="${H - 8}" text-anchor="middle">${e(t)}</text>` : "").join("");
    const treffer = w.map((v, i) => `<g class="bk-treffer" tabindex="0"><title>${e(((opt.hinweise || [])[i] || beschr[i] || "") + ": " + zDE(v, v % 1 ? 1 : 0) + (opt.einheit ? " " + opt.einheit : ""))}</title><rect x="${r1(x(i) - (B - links - rechts) / Math.max(w.length - 1, 1) / 2)}" y="0" width="${r1((B - links - rechts) / Math.max(w.length - 1, 1))}" height="${H}" fill="transparent"/><circle class="bk-punkt" cx="${r1(x(i))}" cy="${r1(y(v))}" r="4"/></g>`).join("");
    const letzte = pts[pts.length - 1];
    return `<svg class="bk" viewBox="0 0 ${B} ${H}" role="img" aria-label="${e(opt.titel || "Verlauf")}">${gitter}<path class="bk-flaeche" d="${flaeche}"/><path class="bk-linie" d="${l}"/><circle class="bk-ende" cx="${r1(letzte[0])}" cy="${r1(letzte[1])}" r="4.5"/>${achse}${treffer}</svg>`;
  }

  const DONUT_FARBEN = ["dn-1", "dn-2", "dn-3", "dn-4", "dn-5"];
  function bdDonut(teile, opt) {
    opt = opt || {};
    const t = (teile || []).filter((x) => x.wert > 0), summe = (teile || []).reduce((a, x) => a + (x.wert || 0), 0);
    const R = 52, W = 17, U = 2 * Math.PI * R, c = 70;
    let off = 0;
    const bogen = t.map((x) => {
      const laenge = (x.wert / summe) * U, luecke = t.length > 1 ? 2 : 0;
      const idx = (teile || []).indexOf(x) % DONUT_FARBEN.length;
      const s = `<circle class="dn-teil ${DONUT_FARBEN[idx]}" cx="${c}" cy="${c}" r="${R}" stroke-width="${W}" stroke-dasharray="${r1(Math.max(laenge - luecke, 0.5))} ${r1(U - Math.max(laenge - luecke, 0.5))}" stroke-dashoffset="${r1(-off)}" transform="rotate(-90 ${c} ${c})"><title>${e(x.name)}: ${zDE(x.wert)}</title></circle>`;
      off += laenge; return s;
    }).join("");
    const legende = (teile || []).map((x, i) => {
      const inh = `<span class="dn-punkt ${DONUT_FARBEN[i % DONUT_FARBEN.length]}"></span><span class="dn-name">${e(x.name)}</span><b class="dn-wert">${zDE(x.wert)}</b>`;
      return x.href ? `<a class="dn-zeile" href="${e(x.href)}">${inh}</a>` : `<div class="dn-zeile">${inh}</div>`;
    }).join("");
    return `<div class="dn"><svg class="dn-ring" viewBox="0 0 140 140" role="img" aria-label="${e(opt.titel || "Verteilung")}"><circle class="dn-grund" cx="${c}" cy="${c}" r="${R}" stroke-width="${W}"/>${bogen}<text class="dn-mitte" x="${c}" y="${c + 4}" text-anchor="middle">${zDE(summe)}</text><text class="dn-mitte-klein" x="${c}" y="${c + 22}" text-anchor="middle">${e(opt.mitte || "")}</text></svg><div class="dn-legende">${legende}</div></div>`;
  }

  Object.assign(window, { bdSymbol, bdWandel, bdMini, bdKachel, bdKachelReihe, bdKurve, bdDonut });
})();
