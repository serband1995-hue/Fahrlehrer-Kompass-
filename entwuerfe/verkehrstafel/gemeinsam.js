/* Verkehrstafel – Entwürfe (nur Attrappen, kein App-Code).
   Gemeinsame Bausteine für alle vier Richtungen: Kreuzung als Inline-SVG, Elemente für das Raster,
   Linien-Symbole und das Platzieren des Auswahlrahmens um das gewählte Auto. */
(function () {
  "use strict";
  const SCH = "../../schilder/kat/";

  /* ---------- Farbwelten der Tafel ---------- */
  const PAL = {
    // wie heute in der App (drawBaender): Wiese #59a63f, Asphalt #4a4e57
    real:   { gras: "#59a63f", asphalt: "#4a4e57", geh: "#d9d5cc", linie: "#f2f2ee", baum: "#3e8a37", baum2: "#4f9c45", dach: "#b9694a", dach2: "#9d543a", stift: "#E8451F" },
    // etwas ruhiger, gleiche Ordnung
    ruhig:  { gras: "#6fa960", asphalt: "#50545c", geh: "#dedad2", linie: "#f4f4f0", baum: "#4f9147", baum2: "#5fa155", dach: "#bf7a5c", dach2: "#a8644a", stift: "#2F6B47" },
    // Papier: zurückgenommen, warm
    papier: { gras: "#c7d3ae", asphalt: "#67645f", geh: "#ebe5d8", linie: "#fbf8f1", baum: "#9fb486", baum2: "#b0c497", dach: "#d6a990", dach2: "#c3937a", stift: "#2a4d8f" },
    // Kreide: dunkle Tafel, helle Linien
    kreide: { kreide: true, gras: "#26352f", asphalt: "#2f403a", geh: "#2b3b35", linie: "rgba(244,241,230,.92)", baum: "#3a5a4a", baum2: "#44685a", dach: "#3d4e47", dach2: "#4a5d55", stift: "#f2d16b" }
  };

  /* ---------- Fahrzeuge (Draufsicht, wie carTop in der App) ---------- */
  function auto(c, id) {
    return `<symbol id="${id}" viewBox="0 0 44 88"><defs><linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="rgba(0,0,0,0.18)"/><stop offset="30%" stop-color="rgba(255,255,255,0.08)"/><stop offset="70%" stop-color="rgba(0,0,0,0.05)"/><stop offset="100%" stop-color="rgba(0,0,0,0.2)"/></linearGradient></defs>
<ellipse cx="7" cy="22" rx="5.5" ry="7.5" fill="#111315"/><ellipse cx="37" cy="22" rx="5.5" ry="7.5" fill="#111315"/><ellipse cx="7" cy="66" rx="5.5" ry="7.5" fill="#111315"/><ellipse cx="37" cy="66" rx="5.5" ry="7.5" fill="#111315"/>
<rect x="7" y="4" width="30" height="80" rx="12" fill="${c}"/><rect x="7" y="4" width="30" height="80" rx="12" fill="url(#${id}g)"/>
<path d="M13 20 Q22 17 31 20 L29 32 Q22 30 15 32 Z" fill="#d8f0fa" opacity="0.92"/><rect x="14" y="35" width="16" height="18" rx="4" fill="#000" opacity="0.10"/>
<path d="M14 68 Q22 65 30 68 L28 78 Q22 76 16 78 Z" fill="#c8e8f8" opacity="0.85"/><rect x="12" y="5" width="6" height="4" rx="2" fill="#fffbe0"/><rect x="26" y="5" width="6" height="4" rx="2" fill="#fffbe0"/>
<rect x="13" y="80" width="6" height="3.5" rx="1.5" fill="#e23b2e"/><rect x="25" y="80" width="6" height="3.5" rx="1.5" fill="#e23b2e"/></symbol>`;
  }
  const autoSVG = (c) => `<svg viewBox="0 0 44 88" xmlns="http://www.w3.org/2000/svg"><defs>${auto(c, "a" + c.slice(1))}</defs><use href="#a${c.slice(1)}" width="44" height="88"/></svg>`;
  const LKW = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 122"><rect x="2" y="20" width="8" height="16" rx="4" fill="#15171b"/><rect x="40" y="20" width="8" height="16" rx="4" fill="#15171b"/><rect x="2" y="58" width="8" height="16" rx="4" fill="#15171b"/><rect x="40" y="58" width="8" height="16" rx="4" fill="#15171b"/><rect x="2" y="92" width="8" height="16" rx="4" fill="#15171b"/><rect x="40" y="92" width="8" height="16" rx="4" fill="#15171b"/><rect x="8" y="40" width="34" height="80" rx="6" fill="#d9dde3"/><rect x="7" y="4" width="36" height="38" rx="9" fill="#2F7DD1"/><path d="M12 9 h26 v8 h-26 z" fill="#cfeaf7" opacity="0.9"/></svg>`;
  const BUS = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 132"><rect x="1" y="22" width="7" height="16" rx="3.5" fill="#15171b"/><rect x="40" y="22" width="7" height="16" rx="3.5" fill="#15171b"/><rect x="1" y="94" width="7" height="16" rx="3.5" fill="#15171b"/><rect x="40" y="94" width="7" height="16" rx="3.5" fill="#15171b"/><rect x="6" y="3" width="36" height="126" rx="11" fill="#E0A32E"/><path d="M11 8 h26 v9 h-26 z" fill="#cfeaf7" opacity="0.92"/><g fill="#bfe0f2" opacity="0.85"><rect x="9" y="24" width="6" height="9" rx="1.5"/><rect x="9" y="40" width="6" height="9" rx="1.5"/><rect x="9" y="56" width="6" height="9" rx="1.5"/><rect x="9" y="72" width="6" height="9" rx="1.5"/><rect x="33" y="24" width="6" height="9" rx="1.5"/><rect x="33" y="40" width="6" height="9" rx="1.5"/><rect x="33" y="56" width="6" height="9" rx="1.5"/><rect x="33" y="72" width="6" height="9" rx="1.5"/></g></svg>`;
  const MOTO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 56"><rect x="9" y="2" width="8" height="13" rx="4" fill="#15171b"/><rect x="9" y="41" width="8" height="13" rx="4" fill="#15171b"/><line x1="6" y1="6" x2="20" y2="6" stroke="#1d1f24" stroke-width="2" stroke-linecap="round"/><rect x="10" y="13" width="6" height="30" rx="3" fill="#D64534"/><circle cx="13" cy="23" r="5.5" fill="#1d1f24"/></svg>`;
  const RAD = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 52"><line x1="12" y1="16" x2="12" y2="36" stroke="#4a4f57" stroke-width="2.5"/><line x1="4" y1="9" x2="20" y2="9" stroke="#1d1f24" stroke-width="2.5" stroke-linecap="round"/><circle cx="12" cy="9" r="7" fill="none" stroke="#15171b" stroke-width="2.5"/><circle cx="12" cy="43" r="7" fill="none" stroke="#15171b" stroke-width="2.5"/><ellipse cx="12" cy="25" rx="5.5" ry="6.5" fill="#2F7DD1"/></svg>`;
  const PERSON = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><path d="M7 41 a15 14 0 0 1 30 0 z" fill="${c}"/><ellipse cx="9" cy="30" rx="3.2" ry="5.5" fill="${c}" opacity="0.9"/><ellipse cx="35" cy="30" rx="3.2" ry="5.5" fill="${c}" opacity="0.9"/><circle cx="22" cy="15" r="9.5" fill="${c}"/></svg>`;

  /* ---------- kleine Straßenstücke fürs Raster ---------- */
  function stueck(art, p) {
    const g = p.gras, a = p.asphalt, l = p.linie, k = p.kreide;
    const rand = k ? `stroke="${l}" stroke-width="2"` : "";
    const fl = k ? "none" : a;
    const bg = k ? "" : `<rect width="100" height="100" fill="${g}"/>`;
    const dash = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${l}" stroke-width="2.4" stroke-dasharray="9 7"/>`;
    let s = "";
    switch (art) {
      case "gerade": s = `<rect x="32" y="-2" width="36" height="104" fill="${fl}" ${rand}/>${dash(50, 4, 50, 98)}`; break;
      case "vierspurig": s = `<rect x="22" y="-2" width="56" height="104" fill="${fl}" ${rand}/><line x1="50" y1="0" x2="50" y2="100" stroke="${l}" stroke-width="2.4"/>${dash(36, 4, 36, 98)}${dash(64, 4, 64, 98)}`; break;
      case "kurve": s = `<path d="M32 102 V72 A40 40 0 0 1 72 32 H102 V68 H72 A4 4 0 0 0 68 72 V102 Z" fill="${fl}" ${rand}/><path d="M50 100 V72 A22 22 0 0 1 72 50 H100" fill="none" stroke="${l}" stroke-width="2.4" stroke-dasharray="9 7"/>`; break;
      case "kreuzung": s = k
        ? `<path d="M32 -2 V24 A8 8 0 0 1 24 32 H-2 M-2 68 H24 A8 8 0 0 1 32 76 V102 M68 102 V76 A8 8 0 0 1 76 68 H102 M102 32 H76 A8 8 0 0 1 68 24 V-2" fill="none" stroke="${l}" stroke-width="2"/>${dash(50, 2, 50, 26)}${dash(50, 74, 50, 98)}${dash(2, 50, 26, 50)}${dash(74, 50, 98, 50)}`
        : `<rect x="32" y="0" width="36" height="100" fill="${a}"/><rect x="0" y="32" width="100" height="36" fill="${a}"/>${dash(50, 2, 50, 26)}${dash(50, 74, 50, 98)}${dash(2, 50, 26, 50)}${dash(74, 50, 98, 50)}`; break;
      case "t": s = k
        ? `<path d="M-2 32 H102 M-2 68 H24 A8 8 0 0 1 32 76 V102 M68 102 V76 A8 8 0 0 1 76 68 H102" fill="none" stroke="${l}" stroke-width="2"/>${dash(2, 50, 98, 50)}${dash(50, 74, 50, 98)}`
        : `<rect x="0" y="32" width="100" height="36" fill="${a}"/><rect x="32" y="50" width="36" height="50" fill="${a}"/>${dash(2, 50, 98, 50)}${dash(50, 74, 50, 98)}`; break;
      case "kreisel": if (k) { s = `<path d="M38 -2 V22 M62 -2 V22 M38 102 V78 M62 102 V78 M-2 38 H22 M-2 62 H22 M102 38 H78 M102 62 H78" stroke="${l}" stroke-width="2"/><circle cx="50" cy="50" r="29" fill="none" stroke="${l}" stroke-width="2" stroke-dasharray="40 6"/><circle cx="50" cy="50" r="13" fill="none" stroke="${l}" stroke-width="2"/>`; break; }
        s = `<rect x="38" y="-2" width="24" height="104" fill="${fl}" ${k ? "" : ""}/><rect x="-2" y="38" width="104" height="24" fill="${fl}"/><circle cx="50" cy="50" r="30" fill="${fl}" ${rand}/><circle cx="50" cy="50" r="14" fill="${k ? "none" : g}" ${k ? `stroke="${l}" stroke-width="2"` : `stroke="${l}" stroke-width="2"`}/>`; break;
      case "zebra": s = `<rect x="32" y="-2" width="36" height="104" fill="${fl}" ${rand}/>` + [0, 1, 2, 3, 4].map(i => `<rect x="${35 + i * 6.6}" y="36" width="3.6" height="28" fill="${l}"/>`).join(""); break;
      case "rad": s = `<rect x="32" y="-2" width="36" height="104" fill="${fl}" ${rand}/><rect x="24" y="-2" width="8" height="104" fill="${k ? "none" : "#b2573c"}" ${k ? `stroke="${l}" stroke-width="1.4" stroke-dasharray="3 3"` : ""}/>${dash(50, 4, 50, 98)}`; break;
      case "geh": s = `<rect x="32" y="-2" width="36" height="104" fill="${fl}" ${rand}/><rect x="68" y="-2" width="9" height="104" fill="${k ? "none" : p.geh}" ${k ? `stroke="${l}" stroke-width="1.4"` : ""}/>${dash(50, 4, 50, 98)}`; break;
      case "parken": s = `<rect x="32" y="-2" width="36" height="104" fill="${fl}" ${rand}/><rect x="38" y="16" width="24" height="68" fill="none" stroke="${l}" stroke-width="2.4"/>`; break;
      case "haltelinie": s = `<rect x="32" y="-2" width="36" height="104" fill="${fl}" ${rand}/><rect x="50" y="40" width="18" height="5" fill="${l}"/>${dash(50, 50, 50, 98)}`; break;
      case "pfeile": s = `<rect x="22" y="-2" width="56" height="104" fill="${fl}" ${rand}/><path d="M36 76 V44 M30 52 L36 42 L42 52" stroke="${l}" stroke-width="3" fill="none"/><path d="M64 76 V52 Q64 42 54 42 M58 36 L52 42 L58 48" stroke="${l}" stroke-width="3" fill="none"/>`; break;
    }
    return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">${bg}${s}</svg>`;
  }

  /* ---------- Katalog fürs Raster ---------- */
  const img = (f, l) => `<img src="${SCH}${f}" alt="${l}" draggable="false">`;
  const KAT = {
    schilder: [
      { gruppe: "Vorfahrt", z: "Z 205", label: "Vorfahrt gewähren", html: img("z205.webp", "Vorfahrt gewähren") },
      { gruppe: "Vorfahrt", z: "Z 206", label: "Halt! Vorfahrt gewähren", html: img("z206.webp", "Halt") },
      { gruppe: "Vorfahrt", z: "Z 306", label: "Vorfahrtstraße", html: img("z306.webp", "Vorfahrtstraße") },
      { gruppe: "Vorfahrt", z: "Z 215", label: "Kreisverkehr", html: img("z215.webp", "Kreisverkehr") },
      { gruppe: "Vorfahrt", z: "Z 201", label: "Andreaskreuz", html: img("z201-50.webp", "Andreaskreuz") },
      { gruppe: "Vorfahrt", z: "Z 220", label: "Einbahnstraße", html: img("z220-20.webp", "Einbahnstraße") },
      { gruppe: "Verbote", z: "Z 267", label: "Verbot der Einfahrt", html: img("z267.webp", "Verbot der Einfahrt") },
      { gruppe: "Verbote", z: "Z 250", label: "Verbot für Fahrzeuge", html: img("z250.webp", "Verbot für Fahrzeuge") },
      { gruppe: "Verbote", z: "Z 274", label: "Höchst\u00adgeschwin\u00addigkeit", html: img("z274.webp", "Höchstgeschwindigkeit") },
      { gruppe: "Verbote", z: "Z 276", label: "Überholverbot", html: img("z276.webp", "Überholverbot") },
      { gruppe: "Verbote", z: "Z 283", label: "Absolutes Haltverbot", html: img("z283.webp", "Haltverbot") },
      { gruppe: "Verbote", z: "Z 286", label: "Einge\u00adschränktes Haltverbot", html: img("z286.webp", "Eingeschränktes Haltverbot") },
      { gruppe: "Hinweise", z: "Z 350", label: "Fußgängerüberweg", html: img("z350-10.webp", "Fußgängerüberweg") },
      { gruppe: "Hinweise", z: "Z 274.1", label: "Tempo-30-Zone", html: img("z274p1.webp", "Tempo-30-Zone") },
      { gruppe: "Hinweise", z: "Z 325.1", label: "Verkehrsberuhigter Bereich", html: img("z325p1.webp", "Verkehrsberuhigter Bereich") },
      { gruppe: "Hinweise", z: "Z 224", label: "Haltestelle", html: img("z224.webp", "Haltestelle") },
      { gruppe: "Hinweise", z: "Z 244.1", label: "Fahrradstraße", html: img("z244p1.webp", "Fahrradstraße") },
      { gruppe: "Hinweise", z: "Z 330.1", label: "Autobahn", html: img("z330p1.webp", "Autobahn") }
    ],
    strassen: [
      ["gerade", "Gerade"], ["kurve", "Kurve"], ["kreuzung", "Kreuzung"], ["t", "Einmündung"], ["kreisel", "Kreisverkehr"],
      ["vierspurig", "Vierspurig"], ["rad", "Mit Radweg"], ["geh", "Mit Gehweg"], ["zebra", "Zebrastreifen"], ["parken", "Parkbucht"],
      ["haltelinie", "Haltlinie"], ["pfeile", "Pfeile"]
    ].map(([k, l]) => ({ art: k, label: l, gruppe: ["gerade", "kurve", "kreuzung", "t", "kreisel", "vierspurig"].includes(k) ? "Straßen" : "Markierungen" })),
    fahrzeuge: [
      { label: "Fahrschulauto", html: autoSVG("#E8451F") }, { label: "Auto blau", html: autoSVG("#2F7DD1") }, { label: "Auto grau", html: autoSVG("#9aa0a6") },
      { label: "Lkw", html: LKW }, { label: "Bus", html: BUS }, { label: "Motorrad", html: MOTO }, { label: "Fahrrad", html: RAD },
      { label: "Fußgänger", html: PERSON("#2b2e33") }, { label: "Kind", html: PERSON("#3FAE6B") }
    ]
  };

  /* ---------- Kreuzung (Inline-SVG) ----------
     Waagerecht: Vorfahrtstraße (Z 306), senkrecht: Vorfahrt gewähren (Z 205).
     Rechtsverkehr: nach Norden x 531, nach Süden x 469, nach Osten y 531, nach Westen y 469. */
  function szene(pk, opt) {
    opt = opt || {};
    const p = PAL[pk], k = !!p.kreide;
    const vb = opt.viewBox || "120 120 760 760";
    const A1 = 438, A2 = 562, G1 = 412, G2 = 588, R = 30, RG = 56;
    const fillet = (cx, cy, sx, sy, r, col) => {
      const x1 = cx + sx * r, y1 = cy + sy * r;
      const sweep = sx * sy > 0 ? 0 : 1;
      return `<path d="M${cx} ${cy} L${x1} ${cy} A${r} ${r} 0 0 ${sweep} ${cx} ${y1} Z" fill="${col}" stroke="${col}" stroke-width="1"/>`;
    };
    const ecken = (r, col, a1, a2) => [[a1, a1, -1, -1], [a2, a1, 1, -1], [a1, a2, -1, 1], [a2, a2, 1, 1]].map(([x, y, sx, sy]) => fillet(x, y, sx, sy, r, col)).join("");
    const strich = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${p.linie}" stroke-width="${k ? 3 : 4}" stroke-dasharray="26 22" stroke-linecap="${k ? "round" : "butt"}"/>`;
    const baum = (x, y, r) => k
      ? `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="rgba(244,241,230,.35)" stroke-width="2" stroke-dasharray="5 4"/>`
      : `<circle cx="${x + 3}" cy="${y + 4}" r="${r}" fill="rgba(0,0,0,.10)"/><circle cx="${x}" cy="${y}" r="${r}" fill="${p.baum}"/><circle cx="${x - r * .25}" cy="${y - r * .25}" r="${r * .62}" fill="${p.baum2}"/>`;
    const haus = (x, y, w, h) => k
      ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="none" stroke="rgba(244,241,230,.4)" stroke-width="2"/><line x1="${x}" y1="${y + h / 2}" x2="${x + w}" y2="${y + h / 2}" stroke="rgba(244,241,230,.3)" stroke-width="1.5"/>`
      : `<rect x="${x + 4}" y="${y + 5}" width="${w}" height="${h}" rx="2" fill="rgba(0,0,0,.10)"/><rect x="${x}" y="${y}" width="${w}" height="${h / 2}" rx="2" fill="${p.dach}"/><rect x="${x}" y="${y + h / 2}" width="${w}" height="${h / 2}" rx="2" fill="${p.dach2}"/>`;
    const schild = (f, x, y, s, w, h) => {
      w = w || s; h = h || s;
      return k
        ? `<g><circle cx="${x}" cy="${y}" r="${s * .62}" fill="rgba(244,241,230,.10)"/><image href="${SCH}${f}" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}"/></g>`
        : `<g><ellipse cx="${x + 2}" cy="${y + s * .48}" rx="${s * .42}" ry="${s * .1}" fill="rgba(0,0,0,.16)"/><image href="${SCH}${f}" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}"/></g>`;
    };
    const fz = (sym, x, y, rot, id) => `<g ${id ? `id="${id}"` : ""} transform="translate(${x} ${y}) rotate(${rot})"><ellipse cx="0" cy="3" rx="22" ry="40" fill="rgba(0,0,0,${k ? 0 : .16})"/><use href="#${sym}" x="-21" y="-42" width="42" height="84"/></g>`;

    let s = `<svg class="tv-szene" xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" preserveAspectRatio="xMidYMid slice" aria-label="Kreuzung mit Vorfahrtstraße">`;
    s += `<defs>${auto("#E8451F", "s-o")}${auto("#2F7DD1", "s-b")}${auto("#9aa0a6", "s-g")}
      <marker id="pfeilspitze" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${p.stift}"/></marker></defs>`;
    s += `<rect x="-2000" y="-2000" width="5000" height="5000" fill="${p.gras}"/>`;
    if (k) {
      // Kreide: nur Kanten und Mittellinien, Fahrbahn ganz leicht aufgehellt
      s += `<g fill="${p.asphalt}"><rect x="-2000" y="${A1}" width="5000" height="${A2 - A1}"/><rect x="${A1}" y="-2000" width="${A2 - A1}" height="5000"/></g>`;
      s += ecken(R, p.asphalt, A1, A2);
      const l = p.linie;
      const kante = (d) => `<path d="${d}" fill="none" stroke="${l}" stroke-width="3" stroke-linecap="round"/>`;
      s += kante(`M-2000 ${A1} H${A1 - R} A${R} ${R} 0 0 0 ${A1} ${A1 - R} V-2000`);
      s += kante(`M3000 ${A1} H${A2 + R} A${R} ${R} 0 0 1 ${A2} ${A1 - R} V-2000`);
      s += kante(`M-2000 ${A2} H${A1 - R} A${R} ${R} 0 0 1 ${A1} ${A2 + R} V3000`);
      s += kante(`M3000 ${A2} H${A2 + R} A${R} ${R} 0 0 0 ${A2} ${A2 + R} V3000`);
      // Gehweg-Kante gestrichelt
      const gk = (d) => `<path d="${d}" fill="none" stroke="rgba(244,241,230,.32)" stroke-width="1.6" stroke-dasharray="4 6"/>`;
      s += gk(`M-2000 ${G1} H${G1 - 4} M${G1} -2000 V${G1 - 4}`) + gk(`M3000 ${G1} H${G2 + 4} M${G2} -2000 V${G1 - 4}`) + gk(`M-2000 ${G2} H${G1 - 4} M${G1} 3000 V${G2 + 4}`) + gk(`M3000 ${G2} H${G2 + 4} M${G2} 3000 V${G2 + 4}`);
    } else {
      s += `<g fill="${p.geh}"><rect x="-2000" y="${G1}" width="5000" height="${G2 - G1}"/><rect x="${G1}" y="-2000" width="${G2 - G1}" height="5000"/></g>`;
      s += ecken(RG, p.geh, G1, G2);
      s += `<g fill="${p.asphalt}"><rect x="-2000" y="${A1}" width="5000" height="${A2 - A1}"/><rect x="${A1}" y="-2000" width="${A2 - A1}" height="5000"/></g>`;
      s += ecken(R, p.asphalt, A1, A2);
      // Bordstein als feine Linie
      s += `<g fill="none" stroke="rgba(0,0,0,.10)" stroke-width="1.5"><path d="M-2000 ${A1} H${A1 - R} A${R} ${R} 0 0 0 ${A1} ${A1 - R} V-2000 M3000 ${A1} H${A2 + R} A${R} ${R} 0 0 1 ${A2} ${A1 - R} V-2000 M-2000 ${A2} H${A1 - R} A${R} ${R} 0 0 1 ${A1} ${A2 + R} V3000 M3000 ${A2} H${A2 + R} A${R} ${R} 0 0 0 ${A2} ${A2 + R} V3000"/></g>`;
    }
    // Mittellinien (Vorfahrtstraße gestrichelt, Nebenstraße gestrichelt)
    s += strich(-2000, 500, A1 - 14, 500) + strich(A2 + 14, 500, 3000, 500) + strich(500, -2000, 500, A1 - 14) + strich(500, A2 + 14, 500, 3000);
    // Wartelinien (Z 205) an der Nebenstraße
    s += `<g stroke="${p.linie}" stroke-width="7" stroke-dasharray="11 7"><line x1="503" y1="${A2 + 10}" x2="560" y2="${A2 + 10}"/><line x1="440" y1="${A1 - 10}" x2="497" y2="${A1 - 10}"/></g>`;
    // Umgebung
    s += baum(100, 130, 26) + baum(160, 84, 17) + baum(930, 170, 28) + baum(990, 250, 19) + haus(1060, 110, 130, 92) + baum(1110, 300, 30) + baum(1250, 210, 24)
      + haus(860, 650, 104, 132) + baum(1010, 700, 28) + baum(1150, 790, 26) + baum(1280, 660, 22) + haus(1180, 880, 120, 80)
      + baum(96, 905, 30) + baum(40, 760, 20) + haus(30, 120, 90, 120) + baum(-40, 300, 26) + baum(-60, 700, 30) + baum(640, 930, 24) + baum(330, 940, 20) + baum(680, 60, 22) + baum(300, 70, 18);
    s += baum(262, 258, 30) + baum(318, 206, 22) + baum(212, 330, 20) + haus(640, 196, 120, 84) + baum(800, 330, 26) + baum(236, 676, 28) + haus(214, 760, 110, 72) + baum(724, 720, 32) + baum(800, 790, 22) + baum(664, 800, 18);
    // Schilder: rechts neben der Fahrbahn der Richtung, für die sie gelten
    s += schild("z205.webp", 612, 628, 46, 46, 40) + schild("z205.webp", 388, 372, 46, 46, 40);
    s += schild("z306.webp", 372, 612, 44) + schild("z306.webp", 628, 388, 44);
    // Stift-Strich: Weg des blauen Autos (rechts abbiegen)
    s += `<path d="M531 606 C531 572 548 540 590 533 L646 531" fill="none" stroke="${p.stift}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#pfeilspitze)" opacity=".95"/>`;
    // Fahrzeuge
    s += fz("s-b", 531, 660, 0) + fz("s-g", 712, 469, -90) + fz("s-o", 322, 531, 90, "tvAuswahl");
    s += `</svg>`;
    return s;
  }

  /* ---------- Linien-Symbole (24er Raster, 1,7 px) ---------- */
  const IC = {
    auswahl: '<path d="M6 3.5l12 7.2-5.3 1.3 3.3 6.1-2.3 1.2-3.3-6.1L6.5 17z"/>',
    stift: '<path d="M4 20l1-4.2L15.7 5.1a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.2 19z"/><path d="M13.8 7l3.2 3.2"/>',
    radierer: '<path d="M8.5 19.5h11"/><path d="M4.6 14.9l8.8-8.8a2 2 0 0 1 2.8 0l2.7 2.7a2 2 0 0 1 0 2.8l-7.7 7.9H8.6z"/><path d="M9.2 10.3l5.5 5.5"/>',
    rueck: '<path d="M9 14L4.5 9.5 9 5"/><path d="M4.5 9.5h10a5 5 0 0 1 0 10H11"/>',
    vor: '<path d="M15 14l4.5-4.5L15 5"/><path d="M19.5 9.5h-10a5 5 0 0 0 0 10H13"/>',
    bibliothek: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><path d="M16.75 13.5v6.5M13.5 16.75H20"/>',
    suche: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
    drehen: '<path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M19.5 4v4.5H15"/>',
    duplizieren: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.2"/><path d="M15.5 8.5V6.2A2.2 2.2 0 0 0 13.3 4H6.2A2.2 2.2 0 0 0 4 6.2v7.1a2.2 2.2 0 0 0 2.2 2.2h2.3"/>',
    loeschen: '<path d="M4.5 7h15"/><path d="M9.5 7V5h5v2"/><path d="M6.5 7l.9 11.2A2 2 0 0 0 9.4 20h5.2a2 2 0 0 0 2-1.8L17.5 7"/><path d="M10.3 11v5.5M13.7 11v5.5"/>',
    fertig: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    zurueck: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
    schliessen: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    strassen: '<path d="M8 3.5L5 20.5M16 3.5l3 17"/><path d="M12 4.5v2.5M12 10.5v3M12 17v2.5"/>',
    schilder: '<path d="M12 4l8.5 14.5h-17z"/><path d="M12 18.5V21"/>',
    fahrzeuge: '<path d="M5 15.5v-3.2l1.8-4.6A2 2 0 0 1 8.7 6.5h6.6a2 2 0 0 1 1.9 1.2l1.8 4.6v3.2a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="M5.5 12.5h13"/><path d="M7.5 16.5v2M16.5 16.5v2"/>',
    szenen: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M3.5 15l4.5-4 3.5 3 3-2.5 6 5"/><circle cx="15.5" cy="9.3" r="1.3"/>',
    karte: '<path d="M9 4.5L3.8 6.6v13l5.2-2.1 6 2.1 5.2-2.1v-13L15 6.6z"/><path d="M9 4.5v13M15 6.6v13"/>',
    menschen: '<circle cx="12" cy="7" r="3"/><path d="M6 20a6 6 0 0 1 12 0"/>',
    mehr: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
    seitenleiste: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M14.5 4.5v15"/>',
    teilen: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M6 12.5V18a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-5.5"/>',
    pfeilR: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
    lupePlus: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5M8 10.5h5M10.5 8v5"/>',
    groesse: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>',
    stern: '<path d="M12 4.2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.6l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z"/>',
    uhr: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
    form: '<path d="M4 19.5L19.5 4"/><path d="M14 4h5.5v5.5"/>'
  };
  const icon = (n, cls) => `<svg class="ic ${cls || ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n] || ""}</svg>`;

  /* ---------- Auswahlrahmen um das gewählte Auto legen ---------- */
  function platziere(board, rahmen, aktionen, opt) {
    opt = opt || {};
    const auto = board.querySelector("#tvAuswahl");
    if (!auto || !rahmen) return;
    const b = board.getBoundingClientRect(), r = auto.getBoundingClientRect();
    const pad = opt.pad || 10;
    const x = r.left - b.left - pad, y = r.top - b.top - pad, w = r.width + pad * 2, h = r.height + pad * 2;
    Object.assign(rahmen.style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px", display: "block" });
    if (!aktionen) return;
    aktionen.style.display = "flex";
    const aw = aktionen.offsetWidth, ah = aktionen.offsetHeight, rand = opt.rand || 12;
    let ax = x + w / 2 - aw / 2;
    ax = Math.max(rand, Math.min(ax, b.width - aw - rand - (opt.rechtsFrei || 0)));
    let ay = y + h + (opt.abstand || 16);
    if (opt.zuerstOben || ay + ah > b.height - (opt.untenFrei || 0) - rand) ay = y - (opt.oben || 56) - ah;
    Object.assign(aktionen.style, { left: ax + "px", top: ay + "px" });
  }

  /* Tafel zeichnen: rechnen(W,H) liefert {mx,my,s}: Pixelstelle der Kreuzungsmitte und Pixel je Einheit */
  function male(board, pk, rechnen) {
    const fl = board.querySelector(".tv-flaeche");
    const W = fl.clientWidth, H = fl.clientHeight, m = rechnen(W, H);
    const vb = `${(500 - m.mx / m.s).toFixed(1)} ${(500 - m.my / m.s).toFixed(1)} ${(W / m.s).toFixed(1)} ${(H / m.s).toFixed(1)}`;
    fl.innerHTML = szene(pk, { viewBox: vb });
  }

  const param = (n, d) => { const v = new URLSearchParams(location.search).get(n); return v == null ? d : v; };

  window.TV = { PAL, szene, male, stueck, KAT, icon, platziere, param, autoSVG };
})();
