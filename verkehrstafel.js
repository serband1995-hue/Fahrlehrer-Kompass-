/* Fahrlehrer-Kompass – Verkehrstafel (Zeichenfläche / Magnettafel)
   W39 Phase 0 (02.12.2026): unverändert aus index.html hierher verschoben. Klassisches Skript (kein Modul):
   alle Namen bleiben global wie vorher (DRAW, OBJ, PRESETS …). routeDraw selbst steht als Stummel in
   index.html (sonst fehlte die Tafel im Seitenverlauf: navInstallieren umhüllt beim Start nur vorhandene route*-Funktionen). Wird direkt NACH dem großen
   App-Skript in index.html geladen, weil es dessen Hilfen ($, ICN, DB, save, toast, openSheet …) braucht.
   Datenformat der gespeicherten Tafelbilder: verkehrstafel-format.js. Test: scripts/verkehrstafel-test.mjs */
/* ============================================================
   ZEICHENFLÄCHE (Magnettafel)
   ============================================================ */
const DBIC={
  pen:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l4-1L18.5 6.5l-3-3L4 15l-1 5z"/><path d="M14 6l3 3"/></svg>`,
  erase:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4l4 4-9 9H6l-2-2 9-9z"/><path d="M9 21h11"/></svg>`,
  magnet:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v8a6 6 0 0 0 12 0V3M6 8h4M14 8h4"/></svg>`,
  undo:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-1"/></svg>`,
  trash:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg>`,
  cursor:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3l6 16 2-6 6-2z"/></svg>`,
  order:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 5h1.5v4M4 9h3"/><path d="M4 15.5A1.5 1.5 0 1 1 6 17l-2 2h3"/></svg>`,
  night:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`,
  board:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7"/><path d="M8 13h8v8H8z"/></svg>`,
  more:`<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>`,
  down:ICN.down
};
const PEN_COLORS=["#E8451F","#1d1f24","#D64534","#2F7DD1","#3FAE6B","#E0A32E"];
const PEN_WIDTHS=[3,6,12];

/* ===== Objekt-Bibliothek der Verkehrstafel ===== */
const ASPH="#3b3e44", LANE="#f3efe4";
function bush(cx,cy,s){s=s||1;return `<g transform="translate(${cx},${cy}) scale(${s})"><circle r="17" fill="#7ec24a"/><circle cx="12" cy="-6" r="12" fill="#8fd35e"/><circle cx="-10" cy="6" r="10" fill="#6bb63f"/><circle cx="-4" cy="-8" r="9" fill="#8fd35e"/><circle cx="3" cy="4" r="3.2" fill="#f2b632"/></g>`;}
const carTop=(c)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 88"><defs><linearGradient id="cg${c.replace('#','')}" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="rgba(0,0,0,0.18)"/><stop offset="30%" stop-color="rgba(255,255,255,0.08)"/><stop offset="70%" stop-color="rgba(0,0,0,0.05)"/><stop offset="100%" stop-color="rgba(0,0,0,0.2)"/></linearGradient></defs><ellipse cx="7" cy="22" rx="5.5" ry="7.5" fill="#111315"/><ellipse cx="37" cy="22" rx="5.5" ry="7.5" fill="#111315"/><ellipse cx="7" cy="66" rx="5.5" ry="7.5" fill="#111315"/><ellipse cx="37" cy="66" rx="5.5" ry="7.5" fill="#111315"/><ellipse cx="7" cy="22" rx="3.5" ry="5.5" fill="#2a2d30"/><ellipse cx="37" cy="22" rx="3.5" ry="5.5" fill="#2a2d30"/><ellipse cx="7" cy="66" rx="3.5" ry="5.5" fill="#2a2d30"/><ellipse cx="37" cy="66" rx="3.5" ry="5.5" fill="#2a2d30"/><rect x="7" y="4" width="30" height="80" rx="12" fill="${c}"/><rect x="7" y="4" width="30" height="80" rx="12" fill="url(#cg${c.replace('#','')})"/><path d="M13 20 Q22 17 31 20 L29 32 Q22 30 15 32 Z" fill="#d8f0fa" opacity="0.92"/><rect x="14" y="35" width="16" height="18" rx="4" fill="#000" opacity="0.10"/><path d="M14 68 Q22 65 30 68 L28 78 Q22 76 16 78 Z" fill="#c8e8f8" opacity="0.85"/><rect x="12" y="5" width="6" height="4" rx="2" fill="#fffbe0"/><rect x="26" y="5" width="6" height="4" rx="2" fill="#fffbe0"/><rect x="13" y="80" width="6" height="3.5" rx="1.5" fill="#e23b2e"/><rect x="25" y="80" width="6" height="3.5" rx="1.5" fill="#e23b2e"/><rect x="9" y="42" width="4" height="4" rx="1" fill="rgba(255,255,255,0.15)"/><rect x="31" y="42" width="4" height="4" rx="1" fill="rgba(255,255,255,0.15)"/></svg>`;
const lkwSVG=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 122"><rect x="2" y="20" width="8" height="16" rx="4" fill="#15171b"/><rect x="40" y="20" width="8" height="16" rx="4" fill="#15171b"/><rect x="2" y="58" width="8" height="16" rx="4" fill="#15171b"/><rect x="40" y="58" width="8" height="16" rx="4" fill="#15171b"/><rect x="2" y="92" width="8" height="16" rx="4" fill="#15171b"/><rect x="40" y="92" width="8" height="16" rx="4" fill="#15171b"/><rect x="8" y="40" width="34" height="80" rx="6" fill="#d9dde3"/><rect x="8" y="40" width="34" height="80" rx="6" fill="#000000" opacity="0.05"/><rect x="7" y="4" width="36" height="38" rx="9" fill="#2F7DD1"/><path d="M12 9 h26 v8 h-26 z" fill="#cfeaf7" opacity="0.9"/><rect x="11" y="6" width="6" height="3" rx="1.5" fill="#fff7d6"/><rect x="33" y="6" width="6" height="3" rx="1.5" fill="#fff7d6"/></svg>`;
const busSVG=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 132"><rect x="1" y="22" width="7" height="16" rx="3.5" fill="#15171b"/><rect x="40" y="22" width="7" height="16" rx="3.5" fill="#15171b"/><rect x="1" y="94" width="7" height="16" rx="3.5" fill="#15171b"/><rect x="40" y="94" width="7" height="16" rx="3.5" fill="#15171b"/><rect x="6" y="3" width="36" height="126" rx="11" fill="#E0A32E"/><path d="M11 8 h26 v9 h-26 z" fill="#cfeaf7" opacity="0.92"/><g fill="#bfe0f2" opacity="0.85"><rect x="9" y="24" width="6" height="9" rx="1.5"/><rect x="9" y="40" width="6" height="9" rx="1.5"/><rect x="9" y="56" width="6" height="9" rx="1.5"/><rect x="9" y="72" width="6" height="9" rx="1.5"/><rect x="9" y="88" width="6" height="9" rx="1.5"/><rect x="33" y="24" width="6" height="9" rx="1.5"/><rect x="33" y="40" width="6" height="9" rx="1.5"/><rect x="33" y="56" width="6" height="9" rx="1.5"/><rect x="33" y="72" width="6" height="9" rx="1.5"/><rect x="33" y="88" width="6" height="9" rx="1.5"/></g></svg>`;
const motoSVG=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 56"><defs><linearGradient id="mg" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="rgba(0,0,0,.15)"/><stop offset="35%" stop-color="rgba(255,255,255,.12)"/><stop offset="100%" stop-color="rgba(0,0,0,.22)"/></linearGradient></defs><rect x="9" y="2" width="8" height="13" rx="4" fill="#15171b"/><rect x="9" y="41" width="8" height="13" rx="4" fill="#15171b"/><line x1="6" y1="6" x2="20" y2="6" stroke="#1d1f24" stroke-width="2" stroke-linecap="round"/><circle cx="6" cy="6" r="1.6" fill="#2a2d30"/><circle cx="20" cy="6" r="1.6" fill="#2a2d30"/><rect x="10" y="13" width="6" height="30" rx="3" fill="#D64534"/><rect x="10" y="13" width="6" height="30" rx="3" fill="url(#mg)"/><circle cx="13" cy="23" r="5.5" fill="#1d1f24"/></svg>`;
const radSVG=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 52"><defs><radialGradient id="rg" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#6fa8e0"/><stop offset="60%" stop-color="#2F7DD1"/><stop offset="100%" stop-color="#1c5a8a"/></radialGradient></defs><line x1="12" y1="16" x2="12" y2="36" stroke="#4a4f57" stroke-width="2.5"/><line x1="12" y1="16" x2="7" y2="27" stroke="#4a4f57" stroke-width="2"/><line x1="12" y1="16" x2="17" y2="27" stroke="#4a4f57" stroke-width="2"/><line x1="12" y1="36" x2="7" y2="27" stroke="#4a4f57" stroke-width="2"/><line x1="12" y1="36" x2="17" y2="27" stroke="#4a4f57" stroke-width="2"/><line x1="4" y1="9" x2="20" y2="9" stroke="#1d1f24" stroke-width="2.5" stroke-linecap="round"/><circle cx="12" cy="9" r="7" fill="none" stroke="#15171b" stroke-width="2.5"/><circle cx="12" cy="43" r="7" fill="none" stroke="#15171b" stroke-width="2.5"/><rect x="8" y="24" width="8" height="4" rx="1.5" fill="#2b2e33"/><ellipse cx="12" cy="25" rx="5.5" ry="6.5" fill="url(#rg)"/><ellipse cx="6" cy="24" rx="2.4" ry="1.6" fill="#2F7DD1"/><ellipse cx="18" cy="24" rx="2.4" ry="1.6" fill="#2F7DD1"/></svg>`;
const pedSVG=(c)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><defs><radialGradient id="pg${c.replace('#','')}" cx="35%" cy="25%" r="75%"><stop offset="0%" stop-color="#fff" stop-opacity=".35"/><stop offset="45%" stop-color="${c}" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".18"/></radialGradient></defs><path d="M7 41 a15 14 0 0 1 30 0 z" fill="${c}"/><path d="M7 41 a15 14 0 0 1 30 0 z" fill="url(#pg${c.replace('#','')})"/><ellipse cx="9" cy="30" rx="3.2" ry="5.5" fill="${c}" opacity="0.9"/><ellipse cx="35" cy="30" rx="3.2" ry="5.5" fill="${c}" opacity="0.9"/><circle cx="22" cy="15" r="9.5" fill="${c}"/><circle cx="22" cy="15" r="9.5" fill="#ffffff" opacity="0.12"/><ellipse cx="18.5" cy="12" rx="2" ry="1.4" fill="#ffffff" opacity="0.25"/></svg>`;
const poliSVG=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><path d="M7 41 a15 14 0 0 1 30 0 z" fill="#27406e"/><circle cx="22" cy="15" r="9.5" fill="#2F4D8A"/><rect x="12" y="9" width="20" height="5" rx="2.5" fill="#16223f"/><rect x="30" y="18" width="10" height="4.5" rx="2.2" fill="#f3efe4"/></svg>`;
/* W40: neue, detaillierte Fahrzeuge (verkehrstafel-fahrzeuge.js); die alten Zeichnungen bleiben als Rückfall */
const FZ=(typeof window!=="undefined"&&window.TafelFahrzeuge)||null;
const ROAD={
 kreuzung:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">
  <rect x="0" y="230" width="600" height="140" fill="${ASPH}"/><rect x="230" y="0" width="140" height="600" fill="${ASPH}"/>
  <path d="M0,0 L230,0 L230,170 A60,60 0 0,0 170,230 L0,230 Z" fill="#7ec24a" stroke="#f3efe4" stroke-width="5"/>
  <path d="M600,0 L600,230 L430,230 A60,60 0 0,1 370,170 L370,0 Z" fill="#7ec24a" stroke="#f3efe4" stroke-width="5"/>
  <path d="M0,600 L0,370 L170,370 A60,60 0 0,1 230,430 L230,600 Z" fill="#7ec24a" stroke="#f3efe4" stroke-width="5"/>
  <path d="M600,600 L600,370 L430,370 A60,60 0 0,0 370,430 L370,600 Z" fill="#7ec24a" stroke="#f3efe4" stroke-width="5"/>
  ${bush(60,55)}${bush(150,42,.8)}${bush(45,150,.75)}
  ${bush(540,55)}${bush(455,40,.8)}${bush(555,150,.75)}${bush(480,140,.6)}
  ${bush(60,545)}${bush(150,558,.8)}${bush(45,450,.75)}
  ${bush(540,545)}${bush(455,558,.8)}${bush(555,450,.75)}
  </svg>`,
 kreuzung_markiert:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">
  <rect x="0" y="230" width="600" height="140" fill="${ASPH}"/><rect x="230" y="0" width="140" height="600" fill="${ASPH}"/>
  <path d="M0,0 L230,0 L230,170 A60,60 0 0,0 170,230 L0,230 Z" fill="#7ec24a" stroke="#f3efe4" stroke-width="5"/>
  <path d="M600,0 L600,230 L430,230 A60,60 0 0,1 370,170 L370,0 Z" fill="#7ec24a" stroke="#f3efe4" stroke-width="5"/>
  <path d="M0,600 L0,370 L170,370 A60,60 0 0,1 230,430 L230,600 Z" fill="#7ec24a" stroke="#f3efe4" stroke-width="5"/>
  <path d="M600,600 L600,370 L430,370 A60,60 0 0,0 370,430 L370,600 Z" fill="#7ec24a" stroke="#f3efe4" stroke-width="5"/>
  <line x1="0" y1="300" x2="600" y2="300" stroke="${LANE}" stroke-width="5" stroke-dasharray="36 28"/>
  <line x1="300" y1="0" x2="300" y2="600" stroke="${LANE}" stroke-width="5" stroke-dasharray="36 28"/>
  ${bush(60,55)}${bush(150,42,.8)}${bush(45,150,.75)}
  ${bush(540,55)}${bush(455,40,.8)}${bush(555,150,.75)}${bush(480,140,.6)}
  ${bush(60,545)}${bush(150,558,.8)}${bush(45,450,.75)}
  ${bush(540,545)}${bush(455,558,.8)}${bush(555,450,.75)}
  </svg>`,
 t_einmuendung:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 150"><rect x="0" y="0" width="220" height="76" fill="${ASPH}"/><rect x="72" y="68" width="76" height="82" fill="${ASPH}"/><path d="M72,76 L72,106 A30,30 0 0,1 42,76 Z" fill="${ASPH}"/><path d="M148,76 L148,106 A30,30 0 0,0 178,76 Z" fill="${ASPH}"/><rect x="0" y="72" width="220" height="4" fill="rgba(0,0,0,.10)"/><rect x="72" y="68" width="4" height="82" fill="rgba(0,0,0,.10)"/><rect x="144" y="68" width="4" height="82" fill="rgba(0,0,0,.10)"/></svg>`,
 kreisverkehr:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 320"><rect x="365" y="0" width="70" height="320" fill="${ASPH}"/><rect x="0" y="125" width="800" height="70" fill="${ASPH}"/><circle cx="400" cy="160" r="119" fill="${ASPH}"/><circle cx="400" cy="160" r="67" fill="#9ccf8e"/><circle cx="400" cy="160" r="119" fill="none" stroke="rgba(0,0,0,.08)" stroke-width="3"/></svg>`,
 gerade:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 900"><rect width="140" height="900" fill="#7a9c6b"/><rect x="10" y="0" width="120" height="900" fill="${ASPH}"/><rect x="10" y="0" width="4" height="900" fill="rgba(0,0,0,.10)"/><rect x="126" y="0" width="4" height="900" fill="rgba(0,0,0,.10)"/><rect x="10" y="0" width="120" height="6" fill="rgba(255,255,255,.06)"/></svg>`,
 gerade_markiert:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 900"><rect width="140" height="900" fill="#7a9c6b"/><rect x="10" y="0" width="120" height="900" fill="${ASPH}"/><rect x="10" y="0" width="4" height="900" fill="rgba(0,0,0,.10)"/><rect x="126" y="0" width="4" height="900" fill="rgba(0,0,0,.10)"/><rect x="10" y="0" width="120" height="6" fill="rgba(255,255,255,.06)"/><line x1="70" y1="0" x2="70" y2="900" stroke="${LANE}" stroke-width="4" stroke-dasharray="34 26"/></svg>`,
 kurve:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><path d="M80 0 V80 H160" fill="none" stroke="${ASPH}" stroke-width="76" stroke-linejoin="round" stroke-linecap="butt"/></svg>`,
 zebra:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 70"><g fill="${LANE}"><rect x="8" y="16" width="10" height="38"/><rect x="26" y="16" width="10" height="38"/><rect x="44" y="16" width="10" height="38"/><rect x="62" y="16" width="10" height="38"/><rect x="80" y="16" width="10" height="38"/><rect x="98" y="16" width="10" height="38"/></g></svg>`,
 kreisverkehr4:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800"><rect width="800" height="800" fill="#7ec24a"/>
  <rect x="350" y="0" width="100" height="800" fill="${ASPH}"/><rect x="0" y="350" width="800" height="100" fill="${ASPH}"/>
  <circle cx="400" cy="400" r="160" fill="${ASPH}"/>
  <circle cx="400" cy="400" r="98" fill="#8b8d91" stroke="#6f7176" stroke-width="3"/>
  <circle cx="400" cy="400" r="80" fill="#7ec24a" stroke="${LANE}" stroke-width="5"/>
  ${bush(400,400,1.3)}${bush(372,380,.8)}${bush(426,420,.7)}
  <g fill="#7ec24a" stroke="${LANE}" stroke-width="4">
   <path d="M400 562 L409 600 L405 720 L395 720 L391 600 Z"/><path d="M400 238 L391 200 L395 80 L405 80 L409 200 Z"/>
   <path d="M562 400 L600 391 L720 395 L720 405 L600 409 Z"/><path d="M238 400 L200 409 L80 405 L80 395 L200 391 Z"/>
  </g>
  <g stroke="${LANE}" stroke-width="5" stroke-dasharray="10 8" fill="none">
   <line x1="411" y1="566" x2="448" y2="566"/><line x1="389" y1="234" x2="352" y2="234"/>
   <line x1="566" y1="389" x2="566" y2="352"/><line x1="234" y1="411" x2="234" y2="448"/>
  </g>
  ${bush(90,90)}${bush(700,110,.9)}${bush(110,700,.9)}${bush(700,700)}${bush(160,60,.7)}${bush(640,740,.7)}
  </svg>`,
 mittellinie:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 220"><line x1="45" y1="0" x2="45" y2="220" stroke="${LANE}" stroke-width="3" stroke-dasharray="13 12"/></svg>`,
 parkbucht:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 220"><rect width="90" height="220" fill="${ASPH}"/><rect x="6" y="6" width="78" height="208" fill="none" stroke="${LANE}" stroke-width="5"/></svg>`
};
const SIGN={
 vz205:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><image href="data:image/png;base64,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" x="0" y="0" width="52" height="52"/></svg>`,
 vz206:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><image href="data:image/png;base64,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" x="0" y="0" width="52" height="52"/></svg>`,
 vz301:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><image href="data:image/png;base64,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" x="0" y="0" width="52" height="52"/></svg>`,
 vz306:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><defs><clipPath id="c306"><polygon points="26,1.2 50.8,26 26,50.8 1.2,26"/></clipPath></defs><image clip-path="url(#c306)" href="data:image/png;base64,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" x="0" y="0" width="52" height="52"/></svg>`,
 vz215:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><image href="data:image/png;base64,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" x="0" y="0" width="52" height="52"/></svg>`,
 vz208:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><circle cx="26" cy="26" r="23" fill="#ffffff" stroke="#d8231a" stroke-width="3.5"/><path d="M31 10 v18 h6 l-9 12 -9 -12 h6 v-18 z" fill="#d8231a"/><path d="M19 42 v-14 h-3 l4 -6 4 6 h-3 v14 z" fill="#1d1f24"/></svg>`,
 vz220:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><image href="data:image/png;base64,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" x="0" y="0" width="64" height="32"/></svg>`,
 vz30:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><circle cx="26" cy="26" r="23" fill="#ffffff" stroke="#d8231a" stroke-width="5"/><text x="26" y="34" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="800" font-size="22" fill="#1d1f24">30</text></svg>`,
 vz50:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><circle cx="26" cy="26" r="23" fill="#ffffff" stroke="#d8231a" stroke-width="5"/><text x="26" y="34" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="800" font-size="22" fill="#1d1f24">50</text></svg>`,
 vz201:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 90"><rect x="23" y="34" width="6" height="54" rx="2" fill="#8a8f98"/><g transform="translate(26,26)"><rect x="-24" y="-5" width="48" height="10" rx="2" fill="#ffffff" stroke="#d8231a" stroke-width="3" transform="rotate(45)"/><rect x="-24" y="-5" width="48" height="10" rx="2" fill="#ffffff" stroke="#d8231a" stroke-width="3" transform="rotate(-45)"/></g></svg>`,
 vz244:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><rect x="7" y="1.5" width="38" height="49" rx="3" fill="#ffffff" stroke="#1d1f24" stroke-width="1.4"/><circle cx="26" cy="18" r="13" fill="#2F7DD1" stroke="#ffffff" stroke-width="1.2"/><g stroke="#ffffff" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="19.5" cy="21.5" r="4"/><circle cx="32.5" cy="21.5" r="4"/><path d="M19.5 21.5 L24 13.5 L30 13.5 M23 13.5 L27 21.5 L32.5 21.5 M30 13.5 L32.5 21.5 M22.5 12 H25.5"/></g><text x="26" y="40.5" font-family="Arial,sans-serif" font-size="7.4" font-weight="700" text-anchor="middle" fill="#1d1f24">Fahrrad-</text><text x="26" y="48" font-family="Arial,sans-serif" font-size="7.4" font-weight="700" text-anchor="middle" fill="#1d1f24">straße</text></svg>`,
 vz325:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 40"><rect x="1.5" y="1.5" width="57" height="37" rx="3" fill="#2F7DD1" stroke="#ffffff" stroke-width="2"/><rect x="5" y="30" width="50" height="5" fill="#ffffff"/><polygon points="8,17 14,10 20,17 20,29 8,29" fill="#ffffff"/><circle cx="26" cy="14" r="2.3" fill="#ffffff"/><path d="M26 16.5 v7 M26 18.5 l-3 3 M26 18.5 l3 2 M26 23.5 l-2.5 5.5 M26 23.5 l2.5 5.5" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" fill="none"/><circle cx="33" cy="20" r="1.8" fill="#ffffff"/><path d="M33 22 v4 M33 26 l-1.8 3 M33 26 l1.8 3 M33 23.5 l2.2 -1.5" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" fill="none"/><circle cx="37.5" cy="27.5" r="1.6" fill="#ffffff"/><path d="M42 29 v-4 l3 -4 h7 l2 4 v4 z" fill="#ffffff"/><circle cx="45" cy="29.5" r="1.8" fill="#2F7DD1"/><circle cx="51.5" cy="29.5" r="1.8" fill="#2F7DD1"/></svg>`,
 vz350:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><rect x="2" y="2" width="48" height="48" rx="4" fill="#2F7DD1" stroke="#ffffff" stroke-width="2"/><polygon points="26,6.5 46,44 6,44" fill="#ffffff"/><g fill="#1d1f24"><rect x="13" y="39" width="4" height="3"/><rect x="19.5" y="39" width="4" height="3"/><rect x="26" y="39" width="4" height="3"/><rect x="32.5" y="39" width="4" height="3"/></g><circle cx="27" cy="19" r="2.6" fill="#1d1f24"/><path d="M26.5 22 l-1.5 7 M25 29 l-3.5 7 M25 29 l3 3.5 l0.5 3.5 M26.2 23.5 l-4 3 M26.2 23.5 l3.5 3.2" stroke="#1d1f24" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`,
 vz267:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><circle cx="26" cy="26" r="23" fill="#d8231a" stroke="#1d1f24" stroke-width="1"/><rect x="10" y="21" width="32" height="10" rx="1" fill="#ffffff"/></svg>`,
 vz_zone_30:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><image href="data:image/png;base64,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" x="0" y="0" width="52" height="52"/></svg>`,
 vz_zone_30_aus:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><image href="data:image/png;base64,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" x="0" y="0" width="52" height="52"/></svg>`,
 vz_kreuzung_warnung:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><image href="data:image/png;base64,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" x="0" y="0" width="52" height="52"/></svg>`,
 vz_verbot:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><defs><clipPath id="c250"><circle cx="26" cy="26" r="24.2"/></clipPath></defs><image clip-path="url(#c250)" href="data:image/png;base64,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" x="0" y="0" width="52" height="52"/></svg>`
};
const EXTRA={
 ampel:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 78"><defs><linearGradient id="ah" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#4a4e55"/><stop offset="45%" stop-color="#2b2e33"/><stop offset="100%" stop-color="#131417"/></linearGradient><radialGradient id="ar" cx="35%" cy="30%" r="65%"><stop offset="0%" stop-color="#ffb0a0"/><stop offset="45%" stop-color="#ff4530"/><stop offset="100%" stop-color="#a01c10"/></radialGradient><radialGradient id="ao" cx="35%" cy="30%" r="65%"><stop offset="0%" stop-color="#3a3d42"/><stop offset="100%" stop-color="#181a1d"/></radialGradient></defs><rect x="2" y="2" width="30" height="74" rx="9" fill="url(#ah)"/><rect x="2" y="2" width="30" height="3" rx="1.5" fill="rgba(255,255,255,.18)"/><circle cx="17" cy="18" r="13" fill="#ff3020" opacity=".25"/><circle cx="17" cy="18" r="9.3" fill="url(#ar)"/><circle cx="17" cy="39" r="9.3" fill="url(#ao)"/><circle cx="17" cy="60" r="9.3" fill="url(#ao)"/><ellipse cx="17" cy="9.5" rx="7.6" ry="3" fill="#0c0d0f"/><ellipse cx="17" cy="30.5" rx="7.6" ry="3" fill="#0c0d0f"/><ellipse cx="17" cy="51.5" rx="7.6" ry="3" fill="#0c0d0f"/></svg>`,
 fussampel:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 56"><defs><linearGradient id="fh" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#4a4e55"/><stop offset="45%" stop-color="#2b2e33"/><stop offset="100%" stop-color="#131417"/></linearGradient><radialGradient id="fr" cx="35%" cy="30%" r="65%"><stop offset="0%" stop-color="#ffb0a0"/><stop offset="45%" stop-color="#ff4530"/><stop offset="100%" stop-color="#a01c10"/></radialGradient><radialGradient id="fo" cx="35%" cy="30%" r="65%"><stop offset="0%" stop-color="#3a3d42"/><stop offset="100%" stop-color="#181a1d"/></radialGradient></defs><rect x="2" y="2" width="26" height="52" rx="8" fill="url(#fh)"/><rect x="2" y="2" width="26" height="3" rx="1.5" fill="rgba(255,255,255,.18)"/><circle cx="15" cy="16" r="12" fill="#ff3020" opacity=".25"/><circle cx="15" cy="16" r="9" fill="url(#fr)"/><circle cx="15" cy="40" r="9" fill="url(#fo)"/><ellipse cx="15" cy="8" rx="7.3" ry="2.8" fill="#0c0d0f"/><ellipse cx="15" cy="32" rx="7.3" ry="2.8" fill="#0c0d0f"/></svg>`,
 pfeil:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><path d="M30 4 L52 30 H40 V56 H20 V30 H8 Z" fill="#1d1f24"/></svg>`,
 haltelinie:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 16"><rect width="90" height="16" rx="2" fill="#f3efe4"/></svg>`,
 haus_klein:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><polygon points="40,10 70,35 70,70 10,70 10,35" fill="#d4956f" stroke="#8b4513" stroke-width="2"/><polygon points="40,10 70,35 70,35 40,10" fill="#c17d47"/><rect x="20" y="45" width="12" height="14" fill="#87ceeb" stroke="#333" stroke-width="1"/><rect x="48" y="45" width="12" height="14" fill="#87ceeb" stroke="#333" stroke-width="1"/><rect x="34" y="60" width="12" height="10" fill="#8b4513" stroke="#333" stroke-width="1"/></svg>`,
 haus_mittel:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polygon points="50,10 85,40 85,90 15,90 15,40" fill="#cd853f" stroke="#654321" stroke-width="2"/><polygon points="50,10 85,40 85,40 50,10" fill="#b8860b"/><rect x="25" y="50" width="14" height="16" fill="#87ceeb" stroke="#333" stroke-width="1"/><rect x="61" y="50" width="14" height="16" fill="#87ceeb" stroke="#333" stroke-width="1"/><rect x="42" y="72" width="16" height="18" fill="#8b4513" stroke="#333" stroke-width="1"/></svg>`,
 baum:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 60"><rect x="16" y="40" width="8" height="20" fill="#8b4513"/><circle cx="20" cy="25" r="15" fill="#228b22"/><circle cx="12" cy="20" r="10" fill="#32cd32"/><circle cx="28" cy="20" r="10" fill="#32cd32"/></svg>`
};
const OBJ_CATS=[{key:"strassen",label:"Straßen"},{key:"markierungen",label:"Fahrbahnmarkierungen"},{key:"fahrzeuge",label:"Fahrzeuge"},{key:"personen",label:"Personen"},{key:"schilder",label:"Schilder"},{key:"ampeln",label:"Ampeln"},{key:"umgebung",label:"Umgebung"}];
const OBJ=[
 {type:"band_h",cat:"strassen",label:"Straße quer",kind:"band",layer:0,w:60,h:60,dir:"h",cfg:{spurL:1,spurR:1,mitte:'gestrichelt'},svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#59a63f"/><rect x="0" y="34" width="100" height="32" fill="#4a4e57"/><rect x="6" y="49" width="14" height="2.4" fill="#f2f2ee"/><rect x="30" y="49" width="14" height="2.4" fill="#f2f2ee"/><rect x="54" y="49" width="14" height="2.4" fill="#f2f2ee"/><rect x="78" y="49" width="14" height="2.4" fill="#f2f2ee"/></svg>`},
 {type:"band_h_breit",cat:"strassen",label:"Straße quer, vierspurig",kind:"band",layer:0,w:60,h:60,dir:"h",cfg:{spurL:2,spurR:2,mitte:'durchgezogen'},svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#59a63f"/><rect x="0" y="34" width="100" height="32" fill="#4a4e57"/><rect x="0" y="49" width="100" height="2.4" fill="#f2f2ee"/></svg>`},
 {type:"band_h_rad",cat:"strassen",label:"Straße quer mit Radweg",kind:"band",layer:0,w:60,h:60,dir:"h",cfg:{spurL:1,spurR:1,mitte:'gestrichelt',radL:'baulich',radR:'baulich'},svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#59a63f"/><rect x="0" y="34" width="100" height="32" fill="#4a4e57"/><rect x="6" y="49" width="14" height="2.4" fill="#f2f2ee"/><rect x="30" y="49" width="14" height="2.4" fill="#f2f2ee"/><rect x="54" y="49" width="14" height="2.4" fill="#f2f2ee"/><rect x="78" y="49" width="14" height="2.4" fill="#f2f2ee"/><rect x="0" y="27" width="100" height="7" fill="#b2573c"/></svg>`},
 {type:"band_h_geh",cat:"strassen",label:"Straße quer mit Gehweg",kind:"band",layer:0,w:60,h:60,dir:"h",cfg:{spurL:1,spurR:1,mitte:'gestrichelt',gehL:true,gehR:true},svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#59a63f"/><rect x="0" y="34" width="100" height="32" fill="#4a4e57"/><rect x="6" y="49" width="14" height="2.4" fill="#f2f2ee"/><rect x="30" y="49" width="14" height="2.4" fill="#f2f2ee"/><rect x="54" y="49" width="14" height="2.4" fill="#f2f2ee"/><rect x="78" y="49" width="14" height="2.4" fill="#f2f2ee"/><rect x="0" y="66" width="100" height="7" fill="#d9d5cc"/></svg>`},
 {type:"band_v",cat:"strassen",label:"Straße längs",kind:"band",layer:0,w:60,h:60,dir:"v",cfg:{spurL:1,spurR:1,mitte:'gestrichelt'},svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#59a63f"/><rect x="34" y="0" width="32" height="100" fill="#4a4e57"/><rect x="49" y="6" width="2.4" height="14" fill="#f2f2ee"/><rect x="49" y="30" width="2.4" height="14" fill="#f2f2ee"/><rect x="49" y="54" width="2.4" height="14" fill="#f2f2ee"/><rect x="49" y="78" width="2.4" height="14" fill="#f2f2ee"/></svg>`},
 {type:"band_v_breit",cat:"strassen",label:"Straße längs, vierspurig",kind:"band",layer:0,w:60,h:60,dir:"v",cfg:{spurL:2,spurR:2,mitte:'durchgezogen'},svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#59a63f"/><rect x="34" y="0" width="32" height="100" fill="#4a4e57"/><rect x="49" y="0" width="2.4" height="100" fill="#f2f2ee"/></svg>`},
 {type:"band_v_rad",cat:"strassen",label:"Straße längs mit Radweg",kind:"band",layer:0,w:60,h:60,dir:"v",cfg:{spurL:1,spurR:1,mitte:'gestrichelt',radL:'baulich',radR:'baulich'},svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#59a63f"/><rect x="34" y="0" width="32" height="100" fill="#4a4e57"/><rect x="49" y="6" width="2.4" height="14" fill="#f2f2ee"/><rect x="49" y="30" width="2.4" height="14" fill="#f2f2ee"/><rect x="49" y="54" width="2.4" height="14" fill="#f2f2ee"/><rect x="49" y="78" width="2.4" height="14" fill="#f2f2ee"/><rect x="27" y="0" width="7" height="100" fill="#b2573c"/></svg>`},
 {type:"band_v_geh",cat:"strassen",label:"Straße längs mit Gehweg",kind:"band",layer:0,w:60,h:60,dir:"v",cfg:{spurL:1,spurR:1,mitte:'gestrichelt',gehL:true,gehR:true},svg:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#59a63f"/><rect x="34" y="0" width="32" height="100" fill="#4a4e57"/><rect x="49" y="6" width="2.4" height="14" fill="#f2f2ee"/><rect x="49" y="30" width="2.4" height="14" fill="#f2f2ee"/><rect x="49" y="54" width="2.4" height="14" fill="#f2f2ee"/><rect x="49" y="78" width="2.4" height="14" fill="#f2f2ee"/><rect x="66" y="0" width="7" height="100" fill="#d9d5cc"/></svg>`},
 {type:"kreuzung",cat:"strassen",alt:true,label:"Kreuzung (ohne Markierung)",kind:"road",layer:0,w:600,h:600,svg:ROAD.kreuzung},
 {type:"kreuzung_markiert",cat:"strassen",alt:true,label:"Kreuzung (mit Markierung)",kind:"road",layer:0,w:600,h:600,svg:ROAD.kreuzung_markiert},
 {type:"t_einmuendung",cat:"strassen",alt:true,label:"T-Einmündung",kind:"road",layer:0,w:200,h:136,svg:ROAD.t_einmuendung},
 {type:"kreisverkehr4",cat:"strassen",label:"Kreisverkehr (4 Arme)",kind:"road",layer:0,w:800,h:800,svg:ROAD.kreisverkehr4},
 {type:"kreisverkehr",cat:"strassen",alt:true,label:"Kreisverkehr (klein)",kind:"road",layer:0,w:800,h:320,svg:ROAD.kreisverkehr},
 {type:"gerade",cat:"strassen",alt:true,label:"Gerade (ohne Markierung)",kind:"road_v",layer:0,w:140,h:900,svg:ROAD.gerade},
 {type:"gerade_markiert",cat:"strassen",alt:true,label:"Gerade (mit Markierung)",kind:"road_v",layer:0,w:140,h:900,svg:ROAD.gerade_markiert},
 {type:"kurve",cat:"strassen",label:"Kurve",kind:"road",layer:0,w:150,h:150,svg:ROAD.kurve},
 {type:"zebra",cat:"markierungen",label:"Zebrastreifen",kind:"marking",layer:1,w:120,h:70,svg:ROAD.zebra},
 {type:"mittellinie",cat:"markierungen",label:"Mittellinie",kind:"marking",layer:1,w:80,h:200,svg:ROAD.mittellinie},
 {type:"parkbucht",cat:"markierungen",label:"Parkbucht",kind:"marking",layer:1,w:90,h:220,svg:ROAD.parkbucht},
 {type:"auto_o",cat:"fahrzeuge",label:"Dein Auto",kind:"vehicle",layer:3,w:40,h:76,svg:FZ?FZ.auto("#E8451F"):carTop("#E8451F")},
 {type:"auto_b",cat:"fahrzeuge",label:"Auto blau",kind:"vehicle",layer:3,w:40,h:76,svg:FZ?FZ.auto("#2F7DD1"):carTop("#2F7DD1")},
 {type:"auto_g",cat:"fahrzeuge",label:"Auto grau",kind:"vehicle",layer:3,w:40,h:76,svg:FZ?FZ.auto("#9aa0a6"):carTop("#9aa0a6")},
 {type:"lkw",cat:"fahrzeuge",label:"LKW",kind:"vehicle",layer:3,w:44,h:108,svg:FZ?FZ.lkw:lkwSVG},
 {type:"bus",cat:"fahrzeuge",label:"Bus",kind:"vehicle",layer:3,w:42,h:116,svg:FZ?FZ.bus:busSVG},
 {type:"motorrad",cat:"fahrzeuge",label:"Motorrad",kind:"vehicle",layer:3,w:22,h:48,svg:FZ?FZ.motorrad:motoSVG},
 {type:"fahrrad",cat:"fahrzeuge",label:"Fahrrad",kind:"vehicle",layer:3,w:20,h:44,svg:FZ?FZ.fahrrad:radSVG},
 {type:"fussgaenger",cat:"personen",label:"Fußgänger",kind:"person",layer:3,w:38,h:38,svg:pedSVG("#2b2e33")},
 {type:"kind",cat:"personen",label:"Kind",kind:"person",layer:3,w:30,h:30,svg:pedSVG("#3FAE6B")},
 {type:"polizist",cat:"personen",label:"Polizist",kind:"person",layer:3,w:40,h:40,svg:poliSVG},
 {type:"vz205",cat:"schilder",label:"Vorfahrt gewähren · Z 205",kind:"sign",layer:2,w:48,h:48,svg:SIGN.vz205},
 {type:"vz206",cat:"schilder",label:"Halt! Vorfahrt gewähren · Z 206",kind:"sign",layer:2,w:48,h:48,svg:SIGN.vz206},
 {type:"vz301",cat:"schilder",label:"Vorfahrt an der nächsten Kreuzung · Z 301",kind:"sign",layer:2,w:48,h:48,svg:SIGN.vz301},
 {type:"vz306",cat:"schilder",label:"Vorfahrtstraße · Z 306",kind:"sign",layer:2,w:48,h:48,svg:SIGN.vz306},
 {type:"vz215",cat:"schilder",label:"Kreisverkehr · Z 215",kind:"sign",layer:2,w:48,h:48,svg:SIGN.vz215},
 {type:"vz208",cat:"schilder",label:"Dem Gegenverkehr Vorrang gewähren · Z 208",kind:"sign",layer:2,w:48,h:48,svg:SIGN.vz208},
 {type:"vz220",cat:"schilder",label:"Einbahnstraße · Z 220",kind:"sign",layer:2,w:60,h:30,svg:SIGN.vz220},
 {type:"vz30",cat:"schilder",label:"Höchstgeschwindigkeit 30 · Z 274",kind:"sign",layer:2,w:48,h:48,svg:SIGN.vz30},
 {type:"vz50",cat:"schilder",label:"Höchstgeschwindigkeit 50 · Z 274",kind:"sign",layer:2,w:48,h:48,svg:SIGN.vz50},
 {type:"vz201",cat:"schilder",label:"Andreaskreuz · Z 201",kind:"sign",layer:2,w:38,h:66,svg:SIGN.vz201},
 {type:"vz244",cat:"schilder",label:"Fahrradstraße · Z 244.1",kind:"sign",layer:2,w:48,h:48,svg:SIGN.vz244},
 {type:"vz325",cat:"schilder",label:"Verkehrsberuhigter Bereich · Z 325.1",kind:"sign",layer:2,w:60,h:40,svg:SIGN.vz325},
 {type:"vz350",cat:"schilder",label:"Fußgängerüberweg · Z 350",kind:"sign",layer:2,w:48,h:48,svg:SIGN.vz350},
 {type:"vz267",cat:"schilder",label:"Verbot der Einfahrt · Z 267",kind:"sign",layer:2,w:48,h:48,svg:SIGN.vz267},
 {type:"ampel",cat:"ampeln",label:"Ampel",kind:"light",layer:2,w:34,h:78,svg:EXTRA.ampel},
 {type:"fussampel",cat:"ampeln",label:"Fußgängerampel",kind:"light",layer:2,w:30,h:56,svg:EXTRA.fussampel},
 {type:"pfeil",cat:"ampeln",label:"Pfeil",kind:"marker",layer:2,w:54,h:54,svg:EXTRA.pfeil},
 {type:"haltelinie",cat:"ampeln",label:"Haltelinie",kind:"marker",layer:1,w:84,h:14,svg:EXTRA.haltelinie},
 {type:"vz_zone_30",cat:"schilder",label:"Tempo-30-Zone · Z 274.1",kind:"sign",layer:2,w:52,h:52,svg:SIGN.vz_zone_30},
 {type:"vz_zone_30_aus",cat:"schilder",label:"Ende Tempo-30-Zone · Z 274.2",kind:"sign",layer:2,w:52,h:52,svg:SIGN.vz_zone_30_aus},
 {type:"vz_kreuzung_warnung",cat:"schilder",label:"Kreuzung, Vorfahrt von rechts · Z 102",kind:"sign",layer:2,w:52,h:52,svg:SIGN.vz_kreuzung_warnung},
 {type:"vz_verbot",cat:"schilder",label:"Verbot für Fahrzeuge aller Art · Z 250",kind:"sign",layer:2,w:52,h:52,svg:SIGN.vz_verbot},
 {type:"haus_klein",cat:"umgebung",label:"Haus (klein)",kind:"building",layer:1,w:60,h:60,svg:EXTRA.haus_klein},
 {type:"haus_mittel",cat:"umgebung",label:"Haus (mittel)",kind:"building",layer:1,w:80,h:80,svg:EXTRA.haus_mittel},
 {type:"baum",cat:"umgebung",label:"Baum",kind:"building",layer:1,w:35,h:55,svg:EXTRA.baum}
];
/* W40: Straßen-Vorlagen (bildfüllend, gezeichnet in verkehrstafel-strassen.js) als eigene Objektart „flaeche“ */
if(typeof window!=="undefined"&&window.TafelStrassen)Object.keys(TafelStrassen.VORLAGEN).forEach(k=>{const V=TafelStrassen.VORLAGEN[k];
  OBJ.push({type:"lay_"+k,cat:"vorlagen",label:V.label,kind:"flaeche",layer:0,w:V.kern[0],h:V.kern[1],svg:"",tags:V.tags});});
const OBJ_BY_TYPE={};OBJ.forEach(d=>OBJ_BY_TYPE[d.type]=d);
const OBJ_IMG={};
function preloadObjects(cb){const L=OBJ.filter(d=>d.svg);let left=L.length;if(!left){if(cb)cb();return;}L.forEach(d=>{const img=new Image();img.onload=img.onerror=()=>{if(--left<=0&&cb)cb();};img.src="data:image/svg+xml;utf8,"+encodeURIComponent(d.svg);OBJ_IMG[d.type]=img;});}

let DRAW=null;let _dragSnap=null;let _curMark=null;let _playing=false,_playRaf=0,_playT0=0,_playFrom=0;let _blinkIv=0;let _recIv=0,_recFrames=[],_recT0=0,_recLetzt="",_recBase=null,_recBaseSn=0,_filmBaseStrokes=null,_filmAktiv=null,_filmRueck=null,_filmTempo=1;
let _board,_ctx,_sCanvas,_sCtx,_W,_H,_dpr,_drag,_cur,_moved,_raf,_drawResize;
// Pinch-to-Zoom & Verschieben der Tafel (Bereich 9, Punkt 2) - reines "Reinzoomen" in
// die feste Tafelfläche (kein unendliches Canvas), daher wird der Ausschnitt an den
// Rändern geklammert. Zeichnen/Verschieben mit einem Finger bleibt unverändert.
let _view={scale:1,x:0,y:0};
const _pointers=new Map();
let _pinchStart=null;
function clampView(){
  _view.scale=Math.max(1,Math.min(3,_view.scale));
  const minX=_W-_W*_view.scale, minY=_H-_H*_view.scale;
  _view.x=Math.max(minX,Math.min(0,_view.x));
  _view.y=Math.max(minY,Math.min(0,_view.y));
  if(_view.scale<=1.001){_view.scale=1;_view.x=0;_view.y=0;}
}
function objDef(t){return OBJ_BY_TYPE[t];}
const PRESETS={
 /* Alle Szenen im Rechtsverkehr: Fahrzeuge Richtung Norden rot 0 (Fahrstreifenmitte x +31), Süden rot π (x −31),
    Osten rot π/2 (y +31), Westen rot −π/2 (y −31). Schilder stehen rechts neben der Fahrbahn der Fahrtrichtung, für die sie gelten. */
 zone30_rvl:{label:"Tempo-30-Zone · rechts vor links",thumb:"vz_zone_30",items:[{t:"band_h_geh",dy:0,cfg:{mitte:"keine"}},{t:"band_v_geh",dx:0,cfg:{mitte:"keine"}},{t:"vz_zone_30",dx:112,dy:190,s:0.85},{t:"vz_zone_30_aus",dx:-112,dy:190,s:0.85},{t:"haus_klein",dx:-230,dy:-190},{t:"haus_klein",dx:230,dy:-190},{t:"haus_klein",dx:-230,dy:180},{t:"baum",dx:-150,dy:-300},{t:"baum",dx:300,dy:150},{t:"auto_o",dx:31,dy:135,rot:0},{t:"auto_b",dx:200,dy:-31,rot:-Math.PI/2},{t:"auto_g",dx:-200,dy:31,rot:Math.PI/2}]},
 /* W40: Szenen auf den neuen Straßen-Vorlagen. dx/dy im Maß der Vorlage (Mitte 0,0, Querformat); Schilder stehen rechts der Fahrbahn,
    für die sie gelten. Am Handy im Hochformat wird alles zusammen um 90° gedreht (Schilder bleiben aufrecht). */
 sz_einbahn:{label:"Einbahnstraße · Z 220 und Z 267",lay:"einbahn",items:[{t:"vz220",dx:112,dy:170,rot:-Math.PI/2,s:0.9},{t:"vz267",dx:-112,dy:-180,s:0.8},{t:"auto_o",dx:31,dy:260,rot:0},{t:"auto_b",dx:-280,dy:31,rot:Math.PI/2}]},
 sz_abknickend:{label:"Abknickende Vorfahrt · Z 306 und Z 205",lay:"abknickend",items:[{t:"vz306",dx:-170,dy:112,s:0.8},{t:"vz306",dx:112,dy:170,s:0.8},{t:"vz205",dx:170,dy:-112,s:0.8},{t:"vz205",dx:-112,dy:-170,s:0.8},{t:"auto_o",dx:-280,dy:31,rot:Math.PI/2,props:{br:true}},{t:"auto_b",dx:-31,dy:-260,rot:Math.PI}]},
 sz_einmuendung:{label:"Einmündung mit Vorfahrtstraße · Z 306 und Z 205",lay:"einmuendung_vf",items:[{t:"vz306",dx:-170,dy:52,s:0.8},{t:"vz306",dx:170,dy:-172,s:0.8},{t:"vz205",dx:112,dy:110,s:0.8},{t:"auto_o",dx:31,dy:190,rot:0,props:{bl:true}},{t:"auto_b",dx:-300,dy:-29,rot:Math.PI/2}]},
 sz_mittelinsel:{label:"Mittelinsel mit Fußgängerüberweg · Z 350",lay:"mittelinsel",items:[{t:"vz350",dx:-90,dy:122,s:0.8},{t:"vz350",dx:90,dy:-122,s:0.8},{t:"fussgaenger",dx:0,dy:-110},{t:"auto_o",dx:-320,dy:31,rot:Math.PI/2,props:{bk:true}},{t:"auto_b",dx:330,dy:-31,rot:-Math.PI/2}]},
 sz_parken_laengs:{label:"Längs einparken",lay:"parken_laengs",items:[{t:"auto_g",dx:-150,dy:81,rot:Math.PI/2},{t:"auto_b",dx:110,dy:81,rot:Math.PI/2},{t:"auto_o",dx:30,dy:31,rot:Math.PI/2,props:{br:true}}]},
 sz_parken_quer:{label:"Rückwärts quer einparken",lay:"parken_quer",items:[{t:"auto_g",dx:66,dy:108,rot:0},{t:"auto_b",dx:-66,dy:108,rot:Math.PI},{t:"auto_o",dx:60,dy:31,rot:Math.PI/2}]},
 sz_schutzstreifen:{label:"Schutzstreifen · Radfahrer überholen",lay:"schutzstreifen",items:[{t:"fahrrad",dx:-40,dy:80,rot:Math.PI/2},{t:"auto_o",dx:-240,dy:31,rot:Math.PI/2},{t:"auto_b",dx:280,dy:-31,rot:-Math.PI/2}]},
 sz_fahrradstrasse:{label:"Fahrradstraße · Z 244.1",lay:"fahrradstrasse",items:[{t:"vz244",dx:-230,dy:112,s:0.8},{t:"vz244",dx:230,dy:-112,s:0.8},{t:"fahrrad",dx:-20,dy:18,rot:Math.PI/2},{t:"fahrrad",dx:-20,dy:46,rot:Math.PI/2},{t:"auto_o",dx:-260,dy:31,rot:Math.PI/2}]},
 sz_busspur:{label:"Busspur · Rechts abbiegen über die Busspur",lay:"busspur",items:[{t:"bus",dx:-60,dy:93,rot:Math.PI/2},{t:"auto_o",dx:-280,dy:31,rot:Math.PI/2,props:{br:true}},{t:"auto_b",dx:250,dy:-93,rot:-Math.PI/2}]},
 sz_verkehrsberuhigt:{label:"Verkehrsberuhigter Bereich · Z 325.1",lay:"verkehrsberuhigt",items:[{t:"vz325",dx:-440,dy:140,s:0.9},{t:"kind",dx:40,dy:-30},{t:"fussgaenger",dx:150,dy:30},{t:"auto_o",dx:-300,dy:10,rot:Math.PI/2}]},
 sz_engstelle:{label:"Engstelle · Z 208",lay:"engstelle",items:[{t:"vz208",dx:-300,dy:112,s:0.8},{t:"auto_o",dx:-290,dy:31,rot:Math.PI/2,props:{bk:true}},{t:"auto_b",dx:120,dy:-31,rot:-Math.PI/2}]},
 sz_baustelle:{label:"Baustelle mit Verschwenkung",lay:"baustelle",items:[{t:"auto_o",dx:-380,dy:31,rot:Math.PI/2},{t:"auto_b",dx:330,dy:-31,rot:-Math.PI/2},{t:"lkw",dx:60,dy:-31,rot:-Math.PI/2}]},
 sz_landstrasse:{label:"Landstraße mit Kurve",lay:"landstrasse_kurve",items:[{t:"auto_o",dx:-560,dy:190,rot:Math.PI/2},{t:"auto_b",dx:560,dy:-190,rot:-Math.PI/2}]},
 sz_autobahn_ein:{label:"Auf die Autobahn auffahren",lay:"autobahn_ein",items:[{t:"auto_o",dx:-160,dy:200,rot:Math.PI/2,props:{bl:true}},{t:"lkw",dx:-20,dy:128,rot:Math.PI/2},{t:"auto_b",dx:-330,dy:66,rot:Math.PI/2},{t:"auto_g",dx:200,dy:-66,rot:-Math.PI/2}]},
 sz_autobahn_aus:{label:"Von der Autobahn abfahren",lay:"autobahn_aus",items:[{t:"auto_o",dx:-120,dy:200,rot:Math.PI/2,props:{br:true}},{t:"auto_b",dx:-380,dy:128,rot:Math.PI/2},{t:"lkw",dx:200,dy:128,rot:Math.PI/2}]},
 sz_kreisel2:{label:"Zweistreifiger Kreisverkehr · Z 215",lay:"kreisel2",items:[{t:"vz215",dx:110,dy:280,s:0.8},{t:"vz205",dx:110,dy:328,s:0.8},{t:"vz215",dx:-110,dy:-280,s:0.8},{t:"vz205",dx:-110,dy:-328,s:0.8},{t:"vz215",dx:285,dy:-112,s:0.8},{t:"vz205",dx:333,dy:-112,s:0.8},{t:"vz215",dx:-285,dy:112,s:0.8},{t:"vz205",dx:-333,dy:112,s:0.8},{t:"auto_o",dx:0,dy:-128,rot:-Math.PI/2},{t:"auto_b",dx:-182,dy:0,rot:Math.PI},{t:"auto_g",dx:31,dy:330,rot:0}]},
 sz_ampel:{label:"Ampelkreuzung · Linksabbiegen mit Pfeilen",lay:"ampelkreuzung",items:[{t:"ampel",dx:222,dy:250,props:{ph:"gruen"}},{t:"ampel",dx:-222,dy:-250,props:{ph:"gruen"}},{t:"ampel",dx:-250,dy:222,props:{ph:"rot"}},{t:"ampel",dx:250,dy:-222,props:{ph:"rot"}},{t:"auto_o",dx:31,dy:290,rot:0,props:{bl:true}},{t:"auto_b",dx:-93,dy:-290,rot:Math.PI},{t:"auto_g",dx:-300,dy:93,rot:Math.PI/2,props:{bk:true}}]},
 sz_bahnuebergang:{label:"Bahnübergang · Z 201",lay:"bahnuebergang",items:[{t:"vz201",dx:105,dy:190,s:0.9},{t:"vz201",dx:-105,dy:-190,s:0.9},{t:"auto_o",dx:31,dy:240,rot:0,props:{bk:true}}]},
 sz_versetzt:{label:"Versetzte Kreuzung · rechts vor links",lay:"versetzt",items:[{t:"auto_o",dx:-330,dy:31,rot:Math.PI/2},{t:"auto_b",dx:161,dy:250,rot:0}]},
 rvl:{label:"Rechts vor links",thumb:"kreuzung",items:[{t:"band_h",dy:0,cfg:{mitte:"keine"}},{t:"band_v",dx:0,cfg:{mitte:"keine"}},{t:"auto_b",dx:31,dy:190,rot:0},{t:"auto_o",dx:190,dy:-31,rot:-Math.PI/2}]},
 vorfahrt:{label:"Vorfahrtstraße · Z 306 und Z 205",thumb:"vz306",items:[{t:"band_h",dy:0},{t:"band_v",dx:0,cfg:{mitte:"keine"}},{t:"vz306",dx:-240,dy:95,s:0.85},{t:"vz306",dx:240,dy:-95,s:0.85},{t:"vz205",dx:95,dy:200,s:0.85},{t:"vz205",dx:-95,dy:-200,s:0.85},{t:"auto_o",dx:-180,dy:31,rot:Math.PI/2},{t:"auto_b",dx:31,dy:170,rot:0}]},
 kreisel:{label:"Kreisverkehr · Z 215 mit Z 205",lay:"kreisel4",tags:"kreisel",items:[{t:"vz215",dx:110,dy:220,s:0.8},{t:"vz205",dx:110,dy:268,s:0.8},{t:"vz215",dx:-110,dy:-220,s:0.8},{t:"vz205",dx:-110,dy:-268,s:0.8},{t:"vz215",dx:225,dy:-112,s:0.8},{t:"vz205",dx:273,dy:-112,s:0.8},{t:"vz215",dx:-225,dy:112,s:0.8},{t:"vz205",dx:-273,dy:112,s:0.8},{t:"auto_o",dx:31,dy:290,rot:0,props:{br:true}},{t:"auto_b",dx:0,dy:-115,rot:-Math.PI/2}]},
 t_einm:{label:"T-Einmündung · Z 205",thumb:"t_einmuendung",items:[{t:"band_h",dy:0},{t:"band_v",dx:0,cfg:{mitte:"keine",nur:"plus"}},{t:"vz205",dx:95,dy:170,s:0.8},{t:"auto_b",dx:31,dy:190,rot:0},{t:"auto_o",dx:200,dy:-31,rot:-Math.PI/2}]},
 zebra_szene:{label:"Fußgängerüberweg · Z 293 und Z 350",thumb:"zebra",items:[{t:"band_v_geh",dx:0,cfg:{mitte:"keine"}},{t:"zebra",dx:0,dy:-20,rot:0,s:1.2},{t:"vz350",dx:112,dy:70,s:0.8},{t:"vz350",dx:-112,dy:-110,s:0.8},{t:"fussgaenger",dx:75,dy:-20},{t:"auto_o",dx:31,dy:200,rot:0}]},
 abbiegen:{label:"Abbiegen · Fahrstreifen mit Pfeilen (Z 297)",thumb:"kreuzung",items:[{t:"band_h",dy:0},{t:"band_v",dx:0,cfg:{halt:true,pfeile:true,abbL:1,abbR:true}},{t:"auto_b",dx:31,dy:115,rot:0},{t:"auto_o",dx:155,dy:115,rot:0}]},
 einbahn:{label:"Einbahnstraße · Z 220 und Z 267",thumb:"vz220",items:[{t:"band_v",dx:0},{t:"vz220",dx:98,dy:40,rot:-Math.PI/2,s:0.9},{t:"vz267",dx:-95,dy:-230,s:0.8},{t:"auto_o",dx:31,dy:170,rot:0},{t:"auto_b",dx:-31,dy:-60,rot:0}]},
 wechsel:{label:"Fahrstreifenwechsel · § 7 Abs. 5",thumb:"gerade_markiert",items:[{t:"band_v_breit",dx:0},{t:"auto_b",dx:93,dy:-70,rot:0},{t:"auto_o",dx:93,dy:150,rot:0},{t:"pfeil",dx:62,dy:40,rot:-0.5,s:0.5}]},
 doppelabbiegen:{label:"Zwei Linksabbiegestreifen",thumb:"kreuzung_markiert",items:[{t:"band_h_breit",dy:0},{t:"band_v",dx:0,cfg:{halt:true,pfeile:true,abbL:2}},{t:"auto_o",dx:31,dy:178,rot:0},{t:"auto_b",dx:93,dy:178,rot:0}]},
 linksabbiegen_vorrang:{label:"Linksabbiegen · Gegenverkehr hat Vorrang (§ 9 Abs. 3)",thumb:"kreuzung",items:[{t:"band_h",dy:0},{t:"band_v",dx:0},{t:"auto_o",dx:31,dy:170,rot:0,props:{bl:true}},{t:"auto_b",dx:-31,dy:-170,rot:Math.PI}]},
 stopschild:{label:"Halt! Vorfahrt gewähren · Z 206 mit Haltlinie",thumb:"vz206",items:[{t:"band_h",dy:0},{t:"band_v",dx:0,cfg:{mitte:"keine",nur:"plus",halt:true}},{t:"vz206",dx:95,dy:140,s:0.8},{t:"auto_o",dx:31,dy:150,rot:0},{t:"auto_b",dx:-230,dy:31,rot:Math.PI/2}]},
 rueckwaerts_ecke:{label:"Rückwärts um die Ecke nach rechts",thumb:"t_einmuendung",items:[{t:"band_h",dy:0},{t:"band_v",dx:0,cfg:{mitte:"keine",nur:"plus"}},{t:"auto_o",dx:150,dy:31,rot:Math.PI/2},{t:"pfeil",dx:80,dy:95,rot:-2.36,s:0.6}]},
 wenden:{label:"Wenden in der Straße",thumb:"gerade_markiert",items:[{t:"band_v",dx:0},{t:"auto_o",dx:31,dy:90,rot:0},{t:"pfeil",dx:0,dy:0,rot:-Math.PI/2,s:0.45},{t:"pfeil",dx:-31,dy:-70,rot:Math.PI,s:0.45}]}
};
function initDraw(){
  // Immer frisch starten — keine gespeicherte Tafel laden
  DRAW={tool:"select",color:"#E8451F",width:6,eraseSize:2,eraseStroke:false,strokes:[],objects:[],history:[],past:[],future:[],marks:[],pxPerM:76/4.5,film:null,recAn:false,selId:null,seq:1,cat:"strassen",orderMode:false,night:false,uiTab:"strassen",drawerOpen:false,loadView:false,sharedView:false,fabX:null,fabY:null,fabOpen:false,recentTypes:[],suche:"",titel:"",strassenFrei:false};
  if(!DRAW.objects)DRAW.objects=[];
  if(!DRAW.marks)DRAW.marks=[];

  if(!DRAW.uiTab)DRAW.uiTab="strassen";
  if(DRAW.drawerOpen==null)DRAW.drawerOpen=false;
  if(DRAW.loadView==null)DRAW.loadView=false;
  try{ const r=JSON.parse(localStorage.getItem("serband-tafel-recent")||"[]"); if(Array.isArray(r))DRAW.recentTypes=r; }catch(e){}
}
// Fehler-Wiederholungs-Vorschlag (Bereich 9, Punkt 4): verknüpft die zuletzt rot/gelb
// markierten Ausbildungsplan-Skills eines Schülers mit einer passenden Tafel-Vorlage.
const SKILL_PRESET_MAP={l_kreisel:"kreisel",l_stop:"stopschild",l_zebra:"zebra_szene",l_links:"linksabbiegen_vorrang",a_einbahn:"einbahn",a_wechsel:"wechsel",a_doppel:"doppelabbiegen",a_30:"zone30_rvl",g_abb1:"abbiegen",g_abb2:"abbiegen",gf_rueck:"rueckwaerts_ecke",gf_wenden:"wenden"};
let _drawSuggest=null;
function bestFehlerPreset(sid){
  const s=(DB.students||[]).find(x=>x.id===sid);if(!s||!s.plan||!s.plan.ampeln)return null;
  const amp=s.plan.ampeln;
  let best=null;
  Object.keys(SKILL_PRESET_MAP).forEach(skillId=>{
    const status=amp[skillId];if(status!=="rot"&&status!=="gelb")return;
    const rank=status==="rot"?2:1;
    if(!best||rank>best.rank)best={skillId,rank,presetKey:SKILL_PRESET_MAP[skillId],status};
  });
  if(!best)return null;
  const P=PRESETS[best.presetKey];if(!P)return null;
  return {presetKey:best.presetKey,label:P.label,status:best.status,studentName:s.name};
}
function oeffneLernszenen(){
  if(!window.Lernszenen){toast("Lernszenen werden geladen – bitte kurz warten");return;}
  try{closeTafelDrawer();}catch(e){}
  window.Lernszenen.open({onClose:()=>{try{if(document.querySelector("#board"))render();}catch(e){}}});
}
function routeDrawInnen(sid){ // W39: aufgerufen über routeDraw in index.html (Seitenverlauf/Zurück wie bei allen Seiten)
  _drawSuggest=sid?bestFehlerPreset(sid):null;
  initDraw();$("#tbTitle").textContent="Verkehrstafel";setFab(false);view.scrollTop=0;
  view.innerHTML=`<div class="draw-wrap tv" id="tvWrap">
    <header class="tv-kopf">
      <button class="tv-zurueck draw-back" id="drawBack" aria-label="Zurück">${tvIcon("zurueck")}<span class="tv-gross">Zurück</span></button>
      <div class="tv-titel"><b>Verkehrstafel</b><small id="tvUnter">Freie Tafel</small></div>
      <div class="tv-seg" role="group" aria-label="Werkzeug">
        <button id="dbSelect" aria-label="Auswahl" title="Auswahl">${tvIcon("auswahl")}<span class="tv-gross">Auswahl</span></button>
        <button id="dbPen" aria-label="Stift" title="Stift (nochmal tippen: Farbe und Stärke)">${tvIcon("stift")}<span class="tv-gross">Stift</span><i class="tv-farbpunkt" id="tvStiftFarbe"></i></button>
        <button id="dbErase" aria-label="Radierer" title="Radierer (nochmal tippen: Einstellungen)">${tvIcon("radierer")}<span class="tv-gross">Radierer</span></button>
      </div>
      <span class="tv-strich"></span>
      <button class="tv-knopf" id="dbUndo" aria-label="Rückgängig" title="Rückgängig">${tvIcon("rueck")}</button>
      <button class="tv-knopf" id="dbRedo" aria-label="Wiederholen" title="Wiederholen">${tvIcon("vor")}</button>
      <span class="tv-strich"></span>
      <button class="tv-leiste-knopf" id="tvLeisteKnopf" aria-label="Bibliothek" aria-controls="tafelDrawer">${tvIcon("leiste")}<span class="tv-gross">Bibliothek</span></button>
    </header>
    <div class="tv-feld" id="tvFeld">
      <canvas id="board"></canvas>
      ${_drawSuggest?`<div class="draw-suggest" id="drawSuggest">
        <span>💡 ${esc(_drawSuggest.studentName)} hatte zuletzt Probleme bei: <b>${esc(_drawSuggest.label)}</b></span>
        <button class="tv-fertig" id="drawSuggestGo">Einfügen</button>
        <button class="tv-knopf" id="drawSuggestX" aria-label="Schließen">${tvIcon("zu")}</button>
      </div>`:''}
      <div class="tv-objbar" id="objCtrl" hidden></div>
      <div class="tv-stiftpop" id="tvStiftPop" hidden></div>
      <div class="tv-unten">
        <button class="tv-schloss" id="tvSchloss" hidden></button>
        <div class="tv-zoom" role="group" aria-label="Zoom"><button id="tvZoomKl" aria-label="Verkleinern">−</button><span id="tvZoomWert">100 %</span><button id="tvZoomGr" aria-label="Vergrößern">+</button></div>
      </div>
      <div class="anim-bar" id="filmBar">
        <button class="an-btn an-rec" id="fmRec">● Aufnahme</button>
        <button class="an-btn an-play" id="fmPlay">▶</button>
        <span class="an-step" id="fmInfo">—</span>
        <button class="an-btn" id="fmSave" aria-label="Film speichern">💾</button>
        <button class="an-btn" id="fmDel" aria-label="Aufnahme verwerfen">🗑</button>
        <button class="an-btn an-x" id="fmOff" aria-label="Filmleiste schließen">✕</button>
      </div>
      <aside class="tv-leiste" id="tafelDrawer" aria-label="Bibliothek">
        <button class="tv-griff" id="tvGriff" aria-label="Bibliothek schließen"></button>
        <div class="tv-reiter-zeile"><nav class="tv-reiter" id="tdTabs" role="tablist">
          ${TV_REITER.map(([k,l])=>`<button class="td-tab" data-tab="${k}" role="tab">${tvIcon(k)}<span>${l}</span></button>`).join("")}
        </nav></div>
        <div class="tv-such-zeile"><label class="tv-suche">${tvIcon("suche")}<input id="tvSuche" type="search" placeholder="Suchen: Schild, Nummer …" aria-label="Suchen in der Bibliothek" autocomplete="off" enterkeyhint="search"></label><button class="tv-knopf td-close" id="tdClose" aria-label="Bibliothek schließen" title="Schließen">${tvIcon("zu")}</button></div>
        <div class="tv-liste" id="tdBody"></div>
        <section class="tv-insp" id="tvInsp" hidden aria-label="Gewähltes Objekt"></section>
      </aside>
    </div>
  </div>`;
  _board=$("#board");fitCanvas();
  // Leiste: am Tablet (breit) wie zuletzt gewählt, sonst geschlossen
  if(!tvSchmal()){let auf=($("#tvFeld").clientWidth>=1000);try{const v=localStorage.getItem("serband-tafel-leiste");if(v!=null)auf=v==="1";}catch(e){} DRAW.drawerOpen=auf;}
  preloadObjects(()=>render());
  bindDraw();setActiveTool();updateDrawerUI();updateUndoUI();filmBarUI();blinkTicker();render();
  if(_drawSuggest){
    const dsg=$("#drawSuggestGo"),dsx=$("#drawSuggestX");
    if(dsg)dsg.addEventListener("click",()=>{const el=$("#drawSuggest");if(el)el.remove();placePreset(_drawSuggest.presetKey);});
    if(dsx)dsx.addEventListener("click",()=>{const el=$("#drawSuggest");if(el)el.remove();});
  }
}
/* W40: Die Tafel endet über der Reiterleiste der App (die liegt sonst über Zoom, Schloss und Bibliothek) */
function tvHoehe(){const w=$("#tvWrap");if(!w)return;const v=w.parentElement,tb=document.querySelector(".tabbar");if(!v)return;
  let frei=v.clientHeight;
  if(tb&&getComputedStyle(tb).display!=="none"&&tb.offsetHeight){const vr=v.getBoundingClientRect(),tr=tb.getBoundingClientRect();frei=Math.min(frei,Math.max(200,tr.top-vr.top));}
  w.style.height=frei+"px";}
function fitCanvas(){
  tvHoehe();
  const wrap=$("#tvFeld")||$(".draw-wrap");_W=wrap.clientWidth||800;_H=wrap.clientHeight||600;
  _view={scale:1,x:0,y:0};
  _dpr=Math.min(window.devicePixelRatio||1,2);
  _board.width=Math.round(_W*_dpr);_board.height=Math.round(_H*_dpr);
  _board.style.width=_W+"px";_board.style.height=_H+"px";
  _ctx=_board.getContext("2d");
  _sCanvas=document.createElement("canvas");_sCanvas.width=_board.width;_sCanvas.height=_board.height;
  _sCtx=_sCanvas.getContext("2d");_sCtx.setTransform(_dpr,0,0,_dpr,0,0);_sCtx.lineCap="round";_sCtx.lineJoin="round";
  rebuildStrokes();
}
function sel(){return DRAW.objects.find(o=>o.id===DRAW.selId)||null;}
function objWH(o){const d=objDef(o.type);
  if(!d)return {w:0,h:0}; // unbekannter Typ (Bild aus neuerer Version): nicht anfassbar statt Absturz
  if(d&&d.kind==="band"){const w=bandBreite(o);return bandDir(o)==="h"?{w:_W,h:w}:{w:w,h:_H};}
  const s=o.scale||1;return {w:d.w*s,h:d.h*s};}
function toLocal(o,x,y){const dx=x-o.x,dy=y-o.y,c=Math.cos(-(o.rot||0)),s=Math.sin(-(o.rot||0));return [dx*c-dy*s,dx*s+dy*c];}
function worldOf(o,lx,ly){const c=Math.cos(o.rot||0),s=Math.sin(o.rot||0);return [o.x+lx*c-ly*s,o.y+lx*s+ly*c];}
function rebuildStrokes(){
  _sCtx.setTransform(_dpr,0,0,_dpr,0,0);_sCtx.clearRect(0,0,_W,_H);
  DRAW.strokes.forEach(st=>{
    _sCtx.globalCompositeOperation=st.erase?"destination-out":"source-over";
    _sCtx.strokeStyle=st.color;_sCtx.fillStyle=st.color;_sCtx.lineWidth=st.width;
    const p=st.pts;
    if(p.length===1){_sCtx.beginPath();_sCtx.arc(p[0][0],p[0][1],st.width/2,0,7);_sCtx.fill();}
    else{_sCtx.beginPath();_sCtx.moveTo(p[0][0],p[0][1]);for(let i=1;i<p.length;i++)_sCtx.lineTo(p[i][0],p[i][1]);_sCtx.stroke();}
  });
  _sCtx.globalCompositeOperation="source-over";
}
function drawSeg(st){
  const p=st.pts,n=p.length;
  _sCtx.globalCompositeOperation=st.erase?"destination-out":"source-over";
  _sCtx.strokeStyle=st.color;_sCtx.fillStyle=st.color;_sCtx.lineWidth=st.width;
  if(n===1){_sCtx.beginPath();_sCtx.arc(p[0][0],p[0][1],st.width/2,0,7);_sCtx.fill();}
  else{const a=p[n-2],b=p[n-1];_sCtx.beginPath();_sCtx.moveTo(a[0],a[1]);_sCtx.lineTo(b[0],b[1]);_sCtx.stroke();}
  _sCtx.globalCompositeOperation="source-over";
}
/* Andockpunkte einer Straße: die Mitten der Kanten (Fahrbahn-Enden) */
function roadAnchors(o){const d=objDef(o.type);if(!d)return[];const wh=objWH(o);
  const loc=(d.kind==="road_v")?[[0,-wh.h/2],[0,wh.h/2]]:[[0,-wh.h/2],[0,wh.h/2],[-wh.w/2,0],[wh.w/2,0]];
  return loc.map(l=>worldOf(o,l[0],l[1]));}
/* Beim Verschieben einer Straße das nächste freie Ende an ein anderes Straßenende ziehen */
function snapRoad(o){
  if(!isRoadType(o.type))return false;
  const tol=34/(_view.scale||1);
  const mine=roadAnchors(o);let best=null;
  DRAW.objects.forEach(t=>{ if(t.id===o.id||!isRoadType(t.type))return;
    roadAnchors(t).forEach(tp=>{ mine.forEach(mp=>{ const dd=dist(mp[0],mp[1],tp[0],tp[1]);
      if(dd<=tol&&(!best||dd<best.d))best={d:dd,dx:tp[0]-mp[0],dy:tp[1]-mp[1]}; }); }); });
  if(!best)return false;
  o.x+=best.dx;o.y+=best.dy;return true;}
/* Pfeile, Texte und Maßband: eigene Ebene über Objekten und Strichen */
function markMeter(px){const k=DRAW.pxPerM||(76/4.5);return px/k;}
function distSeg(px,py,x1,y1,x2,y2){const dx=x2-x1,dy=y2-y1,l2=dx*dx+dy*dy;
  if(!l2)return dist(px,py,x1,y1);
  let t=((px-x1)*dx+(py-y1)*dy)/l2;t=Math.max(0,Math.min(1,t));
  return dist(px,py,x1+t*dx,y1+t*dy);}
function hitMark(x,y){const tol=16/(_view.scale||1);const M=DRAW.marks||[];
  for(let i=M.length-1;i>=0;i--){const m=M[i];
    if(m.t==="text"){const w=(m.text||"").length*(m.size||20)*0.6,h=(m.size||20);
      if(Math.abs(x-m.x)<=w/2+tol&&Math.abs(y-m.y)<=h/2+tol)return m;}
    else if(distSeg(x,y,m.x1,m.y1,m.x2,m.y2)<=tol)return m;}
  return null;}
function drawMark(c,m){
  c.save();c.lineCap="round";c.lineJoin="round";
  if(m.t==="text"){
    c.font="700 "+(m.size||20)+"px 'Source Serif 4',Georgia,serif";
    c.textAlign="center";c.textBaseline="middle";
    const w=c.measureText(m.text||"").width+14,h=(m.size||20)+10;
    c.fillStyle=DRAW.night?"rgba(20,22,28,.82)":"rgba(255,255,255,.86)";
    c.beginPath();c.rect(m.x-w/2,m.y-h/2,w,h);c.fill();
    c.fillStyle=m.color||"#E8451F";c.fillText(m.text||"",m.x,m.y);
    c.restore();return;}
  const wd=m.width||6;c.strokeStyle=m.color||"#E8451F";c.fillStyle=m.color||"#E8451F";c.lineWidth=wd;
  const ang=Math.atan2(m.y2-m.y1,m.x2-m.x1),len=dist(m.x1,m.y1,m.x2,m.y2);
  if(m.t==="arrow"){
    const head=Math.min(26,Math.max(12,wd*3.2));
    const ex=m.x2-Math.cos(ang)*head*0.6, ey=m.y2-Math.sin(ang)*head*0.6;
    c.beginPath();c.moveTo(m.x1,m.y1);c.lineTo(ex,ey);c.stroke();
    c.beginPath();c.moveTo(m.x2,m.y2);
    c.lineTo(m.x2-Math.cos(ang-0.42)*head,m.y2-Math.sin(ang-0.42)*head);
    c.lineTo(m.x2-Math.cos(ang+0.42)*head,m.y2-Math.sin(ang+0.42)*head);
    c.closePath();c.fill();
  }else{ // Maßband
    c.setLineDash([]);c.lineWidth=Math.max(3,wd*0.7);
    c.beginPath();c.moveTo(m.x1,m.y1);c.lineTo(m.x2,m.y2);c.stroke();
    const t=12;
    [[m.x1,m.y1],[m.x2,m.y2]].forEach(pt=>{c.beginPath();
      c.moveTo(pt[0]-Math.sin(ang)*t,pt[1]+Math.cos(ang)*t);
      c.lineTo(pt[0]+Math.sin(ang)*t,pt[1]-Math.cos(ang)*t);c.stroke();});
    const mx=(m.x1+m.x2)/2,my=(m.y1+m.y2)/2;
    const lab=markMeter(len).toFixed(1).replace(".",",")+" m";
    c.font="700 17px 'Source Serif 4',Georgia,serif";c.textAlign="center";c.textBaseline="middle";
    const w=c.measureText(lab).width+14;
    c.fillStyle=DRAW.night?"rgba(20,22,28,.86)":"rgba(255,255,255,.9)";
    c.beginPath();c.rect(mx-w/2,my-14,w,26);c.fill();
    c.fillStyle=m.color||"#E8451F";c.fillText(lab,mx,my);
  }
  c.restore();}
/* ---- Straßen als durchgehende Bänder ----
   Ein Band läuft immer von Rand zu Rand. Quer und längs zusammen ergeben die Kreuzung. */
const SPUR=62, GEHW=26, RADW=30, ECKE=30;
function istBand(o){const d=objDef(o.type);return !!d&&d.kind==="band";}
function bandDir(o){const d=objDef(o.type);return (o.cfg&&o.cfg.dir)||d.dir||"h";}
function bandCfg(o){ if(!o.cfg){const d=objDef(o.type);o.cfg=Object.assign({spurL:1,spurR:1,mitte:"gestrichelt",halt:false,pfeile:false},d.cfg||{});}
  return o.cfg;}
/* Aufbau quer zur Fahrtrichtung, von der linken Außenkante aus gerechnet */
function bandBahnen(o){
  const c=bandCfg(o),b=[];
  if(c.gehL)b.push({t:"geh",w:GEHW});
  if(c.radL&&c.radL!=="keiner")b.push({t:"rad",w:RADW,art:c.radL});
  b.push({t:"fahr",w:SPUR*Math.max(1,c.spurL|| 1),n:Math.max(1,c.spurL||1),seite:"L"});
  b.push({t:"mitte",w:0});
  b.push({t:"fahr",w:SPUR*Math.max(1,c.spurR||1),n:Math.max(1,c.spurR||1),seite:"R"});
  if(c.radR&&c.radR!=="keiner")b.push({t:"rad",w:RADW,art:c.radR});
  if(c.gehR)b.push({t:"geh",w:GEHW});
  return b;}
function bandBreite(o){return bandBahnen(o).reduce((s,b)=>s+b.w,0);}
function bandAsphalt(o){ // nur Fahrbahn plus Schutzstreifen (Gehweg und baulicher Radweg zählen nicht dazu)
  let von=0,bis=0,acc=0,gefunden=false;
  bandBahnen(o).forEach(b=>{
    const zaehlt=(b.t==="fahr"||b.t==="mitte"||(b.t==="rad"&&b.art==="schutz"));
    if(zaehlt){ if(!gefunden){von=acc;gefunden=true;} bis=acc+b.w; }
    acc+=b.w;});
  return {von,bis};}
function bandMitte(o){return bandDir(o)==="h"?o.y:o.x;}
/* Straße, die an einer Querstraße endet (T-Einmündung): cfg.nur = "plus" (nur rechts/unten der Querstraße)
   oder "minus" (nur links/oben). Maßgeblich ist die Querstraße, die dem Anker des Bandes am nächsten liegt. */
function bandEndeAn(o){const c=bandCfg(o);if(c.nur!=="plus"&&c.nur!=="minus")return null;
  const dir=bandDir(o),anker=dir==="h"?o.x:o.y;let best=null;
  DRAW.objects.forEach(b=>{if(b===o||!istBand(b)||bandDir(b)===dir)return;const d=Math.abs(bandMitte(b)-anker);if(!best||d<best.d)best={b,d};});
  return best&&best.b;}
function bandAusdehnung(o){const L=bandDir(o)==="h"?_W:_H,e=bandEndeAn(o);if(!e)return [0,L];const m=bandMitte(e);return bandCfg(o).nur==="plus"?[m,L]:[0,m];}
function bandDeckt(o,v){const a=bandAusdehnung(o);return v>=a[0]-0.5&&v<=a[1]+0.5;}
function bandKante(o){const w=bandBreite(o);return [bandMitte(o)-w/2,bandMitte(o)+w/2];}
function bandRect(o){ // Trefferfläche
  const w=bandBreite(o),a=bandAusdehnung(o);
  return bandDir(o)==="h"?{x:a[0],y:o.y-w/2,w:a[1]-a[0],h:w}:{x:o.x-w/2,y:a[0],w:w,h:a[1]-a[0]};}
function baender(){return DRAW.objects.filter(istBand);}
function rasenFarbe(){return window.TafelStrassen?TafelStrassen.farben(!!DRAW.night).gras:(DRAW.night?"#2f4a2a":"#59a63f");}
function asphaltFarbe(){return window.TafelStrassen?TafelStrassen.farben(!!DRAW.night).asph:(DRAW.night?"#33363d":"#4a4e57");}
/* Querbänder, die dieses Band schneiden - dort werden Markierungen unterbrochen */
function kreuzSpannen(o){
  const dir=bandDir(o);
  return baender().filter(b=>b!==o&&bandDir(b)!==dir&&bandDeckt(b,bandMitte(o))&&bandDeckt(o,bandMitte(b))).map(b=>{
    const a=bandAsphalt(b),m=bandMitte(b),w=bandBreite(b);
    return [m-w/2+a.von,m-w/2+a.bis];}).sort((p,q)=>p[0]-q[0]);}
function inSpanne(v,spannen,luft){return spannen.some(sp=>v>=sp[0]-(luft||0)&&v<=sp[1]+(luft||0));}
/* Gestrichelte oder durchgezogene Linie entlang des Bandes, mit Lücken an den Kreuzungen */
function bandLinie(c,o,quer,art){
  const dir=bandDir(o),aus=bandAusdehnung(o),L=aus[1],spannen=kreuzSpannen(o);
  c.save();c.strokeStyle="#f2f2ee";c.lineWidth=art==="dick"?5:art==="schmal"?2.6:3.4;
  // Leitlinie (Zeichen 340) innerorts 3 m Strich / 6 m Lücke, Schutzstreifen 1 m / 1 m (1 m ≈ SPUR/3,5 px)
  const M=SPUR/3.5, strich=art==="gestrichelt"?[3*M,6*M]:art==="schmal"?[M,M]:[];
  c.setLineDash(strich);
  let start=aus[0];
  const zeichne=(a,b)=>{ if(b-a<6)return; c.beginPath();
    if(dir==="h"){c.moveTo(a,quer);c.lineTo(b,quer);} else {c.moveTo(quer,a);c.lineTo(quer,b);} c.stroke();};
  spannen.forEach(sp=>{ if(sp[1]<start)return; zeichne(start,Math.min(L,sp[0]-2)); start=sp[1]+2; });
  zeichne(start,L);
  c.restore();}
/* ---- Abbiegespuren, Haltelinien und Pfeile auf der Fahrbahn ----
   Eine Zufahrt ist die Seite einer Kreuzung, auf der ein Fahrzeug ankommt. */
const ABB_LEN=180, ABB_KEIL=70;
function bandPunkt(dir,laengs,quer){return dir==="h"?[laengs,quer]:[quer,laengs];}
/* Fahrstreifen-Gruppe einer Fahrtrichtung: [von,bis] quer zum Band */
function bandGruppe(o,vor){ // vor=true: Fahrtrichtung +x (quer) bzw. +y (längs)
  const c=bandCfg(o),k=bandKante(o)[0];let acc=0,res=null;
  bandBahnen(o).forEach(b=>{
    if(b.t==="fahr"){
      const istRechtsGruppe=(b.seite==="R");
      const passt=(bandDir(o)==="h")? (vor?istRechtsGruppe:!istRechtsGruppe)
                                    : (vor?!istRechtsGruppe:istRechtsGruppe);
      if(passt)res={von:k+acc,bis:k+acc+b.w,n:b.n,aussenUnten:istRechtsGruppe};
    }
    acc+=b.w;});
  return res;}
function zufahrten(o){ // je Kreuzung zwei Zufahrten
  const dir=bandDir(o),res=[];
  const aus=bandAusdehnung(o);
  kreuzSpannen(o).forEach(sp=>{
    if(aus[0]<sp[0]-20)res.push({stop:sp[0],vor:true, spanne:sp});   // kommt von vorne, fährt in +Richtung
    if(aus[1]>sp[1]+20)res.push({stop:sp[1],vor:false,spanne:sp});
  });
  return res;}
function drawZufahrt(c,o,z){
  const cf=bandCfg(o),dir=bandDir(o);
  const g=bandGruppe(o,z.vor); if(!g)return;
  const nL=cf.abbL===2?2:cf.abbL?1:0, extra=nL+(cf.abbR?1:0);
  const ri=z.vor?1:-1;                 // Fahrtrichtung entlang des Bandes
  const aussen=g.aussenUnten?1:-1;     // von der Bandmitte weg
  const innen=g.aussenUnten?g.von:g.bis;   // Kante an der Mittellinie
  const stop=z.stop-ri*8;              // Haltelinie kurz vor der Kreuzung
  const P=(l,q)=>bandPunkt(dir,l,q);
  const spuren=g.n+extra;              // so viele Spuren hat die Zufahrt
  const q=(i)=>innen+aussen*(i+0.5)*SPUR;  // Mitte der Spur i, von innen gezählt
  const l0=stop, l1=stop-ri*ABB_LEN, l2=stop-ri*(ABB_LEN+ABB_KEIL);
  // 1. Aufweitung für die zusätzlichen Spuren
  if(extra){
    const qa=innen+aussen*g.n*SPUR, qb=innen+aussen*spuren*SPUR;
    c.fillStyle=asphaltFarbe();c.beginPath();
    const pts=[P(l0,qa),P(l0,qb),P(l1,qb),P(l2,qa)];
    c.moveTo(pts[0][0],pts[0][1]);pts.slice(1).forEach(pp=>c.lineTo(pp[0],pp[1]));c.closePath();c.fill();
  }
  // 2. Spurtrennlinien in der Zufahrt: Fahrstreifenbegrenzung (Zeichen 295) vor der Haltlinie
  if(spuren>1){
    c.save();c.strokeStyle="#f2f2ee";c.lineWidth=3;c.setLineDash([]);
    for(let i=1;i<spuren;i++){const qq=innen+aussen*i*SPUR;
      const a=P(l1,qq),b2=P(l0,qq);c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b2[0],b2[1]);c.stroke();}
    c.restore();
  }
  // 3. Haltelinie über alle Spuren der Zufahrt
  if(cf.halt!==false){
    const p1=P(stop,innen),p2=P(stop,innen+aussen*spuren*SPUR);
    c.save();c.strokeStyle="#f2f2ee";c.lineWidth=9;c.beginPath();c.moveTo(p1[0],p1[1]);c.lineTo(p2[0],p2[1]);c.stroke();c.restore();
  }
  // 4. Pfeile: innen links, außen rechts, dazwischen geradeaus
  if(cf.pfeile!==false){
    for(let i=0;i<spuren;i++){
      let art="gerade";
      if(i<nL)art="links";
      else if(cf.abbR&&i===spuren-1)art="rechts";
      drawFahrbahnPfeil(c,dir,stop-ri*(ABB_LEN*0.55),q(i),ri,art,aussen);
    }
  }}
function drawFahrbahnPfeil(c,dir,laengs,quer,ri,art,aussen){
  const P=(l,q)=>bandPunkt(dir,l,q);
  c.save();c.strokeStyle="#f2f2ee";c.fillStyle="#f2f2ee";c.lineWidth=7;c.lineCap="round";c.lineJoin="round";
  const L=46;
  const schaft0=P(laengs-ri*L,quer), schaftM=P(laengs+ri*L*0.15,quer);
  c.beginPath();c.moveTo(schaft0[0],schaft0[1]);c.lineTo(schaftM[0],schaftM[1]);c.stroke();
  let spitze,vonPunkt;
  if(art==="gerade"){ spitze=P(laengs+ri*L*0.75,quer); vonPunkt=schaftM; }
  else{
    const seite=(art==="rechts")?aussen:-aussen;
    const knick=P(laengs+ri*L*0.15,quer);
    const ziel=P(laengs+ri*L*0.15,quer+seite*SPUR*0.42);
    c.beginPath();c.moveTo(knick[0],knick[1]);c.lineTo(ziel[0],ziel[1]);c.stroke();
    spitze=P(laengs+ri*L*0.15,quer+seite*SPUR*0.62); vonPunkt=ziel;
  }
  const dx=spitze[0]-vonPunkt[0],dy=spitze[1]-vonPunkt[1],w=Math.atan2(dy,dx),h=17;
  c.beginPath();c.moveTo(spitze[0],spitze[1]);
  c.lineTo(spitze[0]-Math.cos(w-0.45)*h,spitze[1]-Math.sin(w-0.45)*h);
  c.lineTo(spitze[0]-Math.cos(w+0.45)*h,spitze[1]-Math.sin(w+0.45)*h);
  c.closePath();c.fill();
  c.restore();}
function drawBaender(c){
  const B=baender(); if(!B.length)return;
  c.save();
  c.fillStyle=rasenFarbe();c.fillRect(0,0,_W,_H);
  // 1. Gehwege und bauliche Radwege
  B.forEach(o=>{const dir=bandDir(o),k=bandKante(o)[0];let acc=0;
    bandBahnen(o).forEach(b=>{
      if(b.t==="geh"||(b.t==="rad"&&b.art==="baulich")){
        c.fillStyle=b.t==="geh"?(DRAW.night?"#55585f":"#dedad2"):(DRAW.night?"#6e4034":"#c0634a");
        const ex=bandAusdehnung(o);
        if(dir==="h")c.fillRect(ex[0],k+acc,ex[1]-ex[0],b.w); else c.fillRect(k+acc,ex[0],b.w,ex[1]-ex[0]);}
      acc+=b.w;});});
  // 2. Fahrbahn
  B.forEach(o=>{const dir=bandDir(o),k=bandKante(o)[0],a=bandAsphalt(o),ex=bandAusdehnung(o);
    c.fillStyle=asphaltFarbe();
    if(dir==="h")c.fillRect(ex[0],k+a.von,ex[1]-ex[0],a.bis-a.von); else c.fillRect(k+a.von,ex[0],a.bis-a.von,ex[1]-ex[0]);});
  // 3. Ecken an den Kreuzungen ausrunden (Asphalt läuft im Bogen in die Wiese)
  const H=B.filter(o=>bandDir(o)==="h"),V=B.filter(o=>bandDir(o)==="v");
  c.fillStyle=asphaltFarbe();
  H.forEach(h=>{const ha=bandAsphalt(h),hk=bandKante(h)[0],y1=hk+ha.von,y2=hk+ha.bis;
    V.forEach(v=>{const va=bandAsphalt(v),vk=bandKante(v)[0],x1=vk+va.von,x2=vk+va.bis;
      if(!bandDeckt(v,bandMitte(h))||!bandDeckt(h,bandMitte(v)))return;
      [[x1,y1,-1,-1],[x2,y1,1,-1],[x1,y2,-1,1],[x2,y2,1,1]].forEach(([ex,ey,sx,sy])=>{
        // nur Ecken, an denen beide Straßen weiterlaufen (bei einer T-Einmündung fehlt eine Seite)
        if(!bandDeckt(v,bandMitte(h)+sy*(y2-y1))||!bandDeckt(h,bandMitte(v)+sx*(x2-x1)))return;
        c.beginPath();c.moveTo(ex,ey);
        c.lineTo(ex+sx*ECKE,ey);
        c.arc(ex+sx*ECKE,ey+sy*ECKE,ECKE,sy>0?-Math.PI/2:Math.PI/2,sx>0?Math.PI:0,sx*sy>0);
        c.lineTo(ex,ey+sy*ECKE);c.closePath();c.fill();});});});
  // W40: Gehweg-Ecken ausrunden (die Wiese bekommt einen Bogen statt einer spitzen Ecke)
  c.fillStyle=DRAW.night?"#55585f":"#dedad2";
  H.forEach(h=>{const hk=bandKante(h),ha=bandAsphalt(h),hk0=hk[0];
    V.forEach(v=>{const vk=bandKante(v),va=bandAsphalt(v),vk0=vk[0];
      if(!bandDeckt(v,bandMitte(h))||!bandDeckt(h,bandMitte(v)))return;
      [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([sx,sy])=>{
        const ax=sx<0?vk0+va.von:vk0+va.bis, ay=sy<0?hk0+ha.von:hk0+ha.bis; // Asphalt-Ecke
        const gx=sx<0?vk[0]:vk[1], gy=sy<0?hk[0]:hk[1];                       // Gehweg-Außenecke
        const gw=Math.min(Math.abs(gx-ax),Math.abs(gy-ay)); if(gw<4)return;
        if(!bandDeckt(v,bandMitte(h)+sy*(hk[1]-hk[0]))||!bandDeckt(h,bandMitte(v)+sx*(vk[1]-vk[0])))return;
        const r=ECKE+gw;c.beginPath();c.moveTo(gx,gy);c.lineTo(gx+sx*r,gy);
        c.arc(gx+sx*r,gy+sy*r,r,sy>0?-Math.PI/2:Math.PI/2,sx>0?Math.PI:0,sx*sy>0);
        c.lineTo(gx,gy+sy*r);c.closePath();c.fill();});});});
  // 4. Markierungen
  B.forEach(o=>{const c2=bandCfg(o),k=bandKante(o)[0];let acc=0;
    const bahnen=bandBahnen(o),iMitte=bahnen.findIndex(x=>x.t==="mitte");
    bahnen.forEach((b,bi)=>{
      if(b.t==="fahr"&&b.n>1){ for(let i=1;i<b.n;i++)bandLinie(c,o,k+acc+i*SPUR,"gestrichelt"); }
      if(b.t==="mitte"){
        if(c2.mitte==="gestrichelt")bandLinie(c,o,k+acc,"gestrichelt");
        else if(c2.mitte==="durchgezogen")bandLinie(c,o,k+acc,"voll");
        else if(c2.mitte==="doppelt"){bandLinie(c,o,k+acc-4,"voll");bandLinie(c,o,k+acc+4,"voll");}
      }
      // Schutzstreifen: Schmalstrich an der Kante zur Fahrbahn
      if(b.t==="rad"&&b.art==="schutz")bandLinie(c,o,k+acc+(bi<iMitte?b.w:0),"schmal");
      if(b.t==="rad"&&b.art==="schutz")bandLinie(c,o,k+acc+(acc<bandBahnen(o).slice(0,bandBahnen(o).indexOf(b)).reduce((s2,x)=>s2,0)?0:0)+(bandBahnen(o).indexOf(b)<bandBahnen(o).findIndex(x=>x.t==="mitte")?b.w:0),"schmal");
      acc+=b.w;});});
  // 5. Zufahrten: Abbiegespuren, Haltelinien, Pfeile
  B.forEach(o=>{const cf=bandCfg(o);
    if(cf.halt===false&&cf.pfeile===false&&!cf.abbL&&!cf.abbR)return;
    zufahrten(o).forEach(z=>drawZufahrt(c,o,z));});
  c.restore();}
function drawOrder(){const ly=(o)=>(objDef(o.type)||{layer:0}).layer;return DRAW.objects.map((o,i)=>[o,i]).sort((a,b)=>(ly(a[0])-ly(b[0]))||(a[1]-b[1])).map(p=>p[0]);}
/* W40: feste Straßen nehmen keinen Finger an – außer das Schloss ist offen oder sie sind gerade frisch gesetzt (gewählt) */
function istFest(o){return !!o.fest&&!DRAW.strassenFrei&&o.id!==DRAW.selId;}
function render(){
  if(!_ctx)return;
  const bg=DRAW.night?"#20232b":"#f6f4ef",grid=DRAW.night?"rgba(255,255,255,.06)":"rgba(0,0,0,.05)";
  _ctx.setTransform(_dpr,0,0,_dpr,0,0);
  _ctx.fillStyle=bg;_ctx.fillRect(0,0,_W,_H);
  _ctx.setTransform(_dpr*_view.scale,0,0,_dpr*_view.scale,_dpr*_view.x,_dpr*_view.y);
  _ctx.strokeStyle=grid;_ctx.lineWidth=1/_view.scale;
  for(let x=40;x<_W;x+=40){_ctx.beginPath();_ctx.moveTo(x,0);_ctx.lineTo(x,_H);_ctx.stroke();}
  for(let y=40;y<_H;y+=40){_ctx.beginPath();_ctx.moveTo(0,y);_ctx.lineTo(_W,y);_ctx.stroke();}
  drawBaender(_ctx);
  drawOrder().forEach(o=>{if(istBand(o))return;if(istFlaeche(o)){drawFlaeche(_ctx,o);return;}const img=OBJ_IMG[o.type];if(!img||!img.complete)return;const wh=objWH(o);
    _ctx.save();_ctx.translate(o.x,o.y);_ctx.rotate(o.rot||0);_ctx.drawImage(img,-wh.w/2,-wh.h/2,wh.w,wh.h);_ctx.restore();
    drawProps(_ctx,o);});
  _ctx.drawImage(_sCanvas,0,0,_W,_H);
  (DRAW.marks||[]).forEach(m=>drawMark(_ctx,m));
  if(_curMark)drawMark(_ctx,_curMark);
  DRAW.objects.forEach(o=>{if(!o.order)return;_ctx.save();_ctx.fillStyle="#E8451F";_ctx.beginPath();_ctx.arc(o.x,o.y,13,0,7);_ctx.fill();
    _ctx.fillStyle="#fff";_ctx.font="bold 16px Arial,sans-serif";_ctx.textAlign="center";_ctx.textBaseline="middle";_ctx.fillText(String(o.order),o.x,o.y+1);_ctx.restore();});
  const m=sel();
  if(m&&istFlaeche(m)){_ctx.save();_ctx.strokeStyle="#2F6B47";_ctx.lineWidth=3/_view.scale;_ctx.setLineDash([10,8]);_ctx.strokeRect(-_view.x/_view.scale+6,-_view.y/_view.scale+6,_W/_view.scale-12,_H/_view.scale-12);_ctx.restore();}
  else if(m){const wh=objWH(m),hw=wh.w/2,hh=wh.h/2;const mRoad=objDef(m.type).kind==="road"||objDef(m.type).kind==="road_v"||istBand(m);_ctx.save();_ctx.translate(m.x,m.y);_ctx.rotate(m.rot||0);
    _ctx.strokeStyle="#2F6B47";_ctx.lineWidth=2;_ctx.setLineDash([6,5]);_ctx.strokeRect(-hw-4,-hh-4,wh.w+8,wh.h+8);_ctx.setLineDash([]);
    if(!mRoad){
      _ctx.beginPath();_ctx.moveTo(0,-hh-4);_ctx.lineTo(0,-hh-24);_ctx.stroke();
      _ctx.fillStyle="#fff";_ctx.lineWidth=2;_ctx.beginPath();_ctx.arc(0,-hh-24,9,0,7);_ctx.fill();_ctx.stroke();
      _ctx.beginPath();_ctx.arc(0,-hh-24,3.5,0,7);_ctx.fillStyle="#2F6B47";_ctx.fill();
      _ctx.beginPath();_ctx.arc(hw+4,hh+4,8,0,7);_ctx.fillStyle="#fff";_ctx.fill();_ctx.strokeStyle="#2F6B47";_ctx.stroke();
      if(objDef(m.type).kind==="vehicle"){_ctx.fillStyle="rgba(232,69,31,.92)";_ctx.beginPath();_ctx.arc(0,-hh+7,5,0,7);_ctx.fill();}
    }
    _ctx.restore();}
  updateObjCtrl();updateZoomUI();updateSchloss();
}
/* W40: Straßen-Vorlage (bildfüllend) aus verkehrstafel-strassen.js */
function drawFlaeche(c,o){if(!window.TafelStrassen)return;c.save();c.translate(o.x,o.y);c.rotate(o.rot||0);c.scale(o.scale||1,o.scale||1);TafelStrassen.zeichne(c,o.type.slice(4),!!DRAW.night);c.restore();}
function scheduleRender(){if(_raf)return;_raf=requestAnimationFrame(()=>{_raf=0;render();});}
function pos(e){const r=_board.getBoundingClientRect();return [((e.clientX-r.left)-_view.x)/_view.scale,((e.clientY-r.top)-_view.y)/_view.scale];}
function dist(ax,ay,bx,by){return Math.hypot(ax-bx,ay-by);}
function hitObject(x,y){const ord=drawOrder();for(let i=ord.length-1;i>=0;i--){const o=ord[i];if(istFest(o)||!objDef(o.type))continue;const wh=objWH(o);const lp=toLocal(o,x,y);if(Math.abs(lp[0])<=wh.w/2+6&&Math.abs(lp[1])<=wh.h/2+6)return o;}return null;}
function fwd(rot){return [Math.sin(rot),-Math.cos(rot)];}
function steerTo(o,px,py){
  const wh=objWH(o),L=wh.h,half=L/2,f=fwd(o.rot||0);
  const rx=o.x-half*f[0],ry=o.y-half*f[1];
  let dx=rx-px,dy=ry-py,dl=Math.hypot(dx,dy)||1;dx/=dl;dy/=dl;
  const nrx=px+L*dx,nry=py+L*dy;
  o.x=(px+nrx)/2;o.y=(py+nry)/2;
  o.rot=Math.atan2(px-nrx,-(py-nry));
}
function toggleOrder(o){
  pushUndo();
  if(o.order){delete o.order;const list=DRAW.objects.filter(x=>x.order).sort((a,b)=>a.order-b.order);list.forEach((x,i)=>x.order=i+1);}
  else{const mx=DRAW.objects.reduce((m,x)=>Math.max(m,x.order||0),0);o.order=mx+1;}
}
function onDown(e){
  e.preventDefault();
  if(_playing)return;
  stiftPop(false);
  if(DRAW.drawerOpen&&tvSchmal()){leisteZu();return;} // Handy: Tippen auf die Tafel schließt das Blatt
  try{_board.setPointerCapture(e.pointerId);}catch(_){}
  _pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(_pointers.size>=2){
    // Zweiter Finger dazugekommen -> Pinch-Zoom startet, laufendes Zeichnen/Verschieben abbrechen
    _drag=null;_cur=null;
    const pts=[..._pointers.values()];
    const r=_board.getBoundingClientRect();
    const mx=(pts[0].x+pts[1].x)/2, my=(pts[0].y+pts[1].y)/2;
    _pinchStart={
      d0:Math.max(1,dist(pts[0].x,pts[0].y,pts[1].x,pts[1].y)),
      scale0:_view.scale,
      wfx:((mx-r.left)-_view.x)/_view.scale,
      wfy:((my-r.top)-_view.y)/_view.scale
    };
    return;
  }
  if(_pinchStart)return; // während des Pinchens keine neuen Einzel-Finger-Aktionen starten
  const a=pos(e),x=a[0],y=a[1];_moved=false;
  if(DRAW.tool==="select"){
    if(DRAW.orderMode){const o=hitObject(x,y);if(o&&objDef(o.type).kind==="vehicle"){toggleOrder(o);persistBoard();render();}return;}
    const isRoadKind=t=>{const od=objDef(t);return od&&(od.kind==="road"||od.kind==="road_v"||od.kind==="flaeche");};
    _dragSnap=boardSnap();
    const m=sel();
    if(m&&!isRoadKind(m.type)&&!istBand(m)){const wh=objWH(m);
      const rh=worldOf(m,0,-(wh.h/2+24));if(dist(x,y,rh[0],rh[1])<=20){_drag={mode:"rotate",o:m};return;}
      const sh=worldOf(m,wh.w/2+4,wh.h/2+4);if(dist(x,y,sh[0],sh[1])<=20){_drag={mode:"resize",o:m,d0:Math.max(8,dist(x,y,m.x,m.y)),sc0:m.scale||1};return;}
    }
    const o=hitObject(x,y);
    if(o){DRAW.selId=o.id;
      if(isRoadKind(o.type)){_drag={mode:"move",o,ox:x-o.x,oy:y-o.y};render();return;} // Straßen lassen sich verschieben und rasten aneinander ein
      if(objDef(o.type).kind==="vehicle"){const lp=toLocal(o,x,y),wh=objWH(o);
        if(lp[1]<-wh.h*0.18){_drag={mode:"steer",o};}else{_drag={mode:"move",o,ox:x-o.x,oy:y-o.y};}
      }else{_drag={mode:"move",o,ox:x-o.x,oy:y-o.y};}
      render();return;
    }
    if(DRAW.selId){DRAW.selId=null;render();}
    else if(DRAW.objects.some(o=>o.fest)&&!DRAW.strassenFrei){const sl=$("#tvSchloss");if(sl){sl.classList.remove("tv-wink");void sl.offsetWidth;sl.classList.add("tv-wink");}} // Hinweis: Straße ist fest
    return;
  }
  if(DRAW.tool==="erase"&&DRAW.eraseStroke){
    // Angetippten Strich ganz entfernen, sonst das angetippte Objekt
    const hitR=Math.max(14,DRAW.width*3*(DRAW.eraseSize||2));
    let removed=false;
    for(let i=DRAW.strokes.length-1;i>=0;i--){ const st=DRAW.strokes[i]; if(st.erase)continue;
      if((st.pts||[]).some(pt=>dist(pt[0],pt[1],x,y)<=hitR)){ pushUndo(); DRAW.strokes.splice(i,1); removed=true; break; }
    }
    if(!removed){ const hm=hitMark(x,y);
      if(hm){ pushUndo(); DRAW.marks=DRAW.marks.filter(m=>m!==hm); removed=true; }
    }
    if(!removed){ const ho=hitObject(x,y);
      if(ho){ pushUndo(); DRAW.objects=DRAW.objects.filter(o=>o.id!==ho.id); if(DRAW.selId===ho.id)DRAW.selId=null; removed=true; }
    }
    if(removed){ rebuildStrokes(); render(); persistBoard(); }
    return;
  }
  if(DRAW.tool==="text"){ openTextMarkSheet(x,y); return; }
  if(DRAW.tool==="arrow"||DRAW.tool==="mass"){
    _curMark={t:DRAW.tool==="arrow"?"arrow":"mass",x1:x,y1:y,x2:x,y2:y,color:DRAW.color,width:DRAW.width};
    render();return;
  }
  _cur={color:DRAW.color,width:DRAW.tool==="erase"?Math.max(12,DRAW.width*3*(DRAW.eraseSize||2)):DRAW.width,erase:DRAW.tool==="erase",pts:[[x,y]]};
  drawSeg(_cur);render();
}
function onMove(e){
  if(_pointers.has(e.pointerId))_pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(_pinchStart&&_pointers.size>=2){
    const pts=[..._pointers.values()];
    const r=_board.getBoundingClientRect();
    const d=dist(pts[0].x,pts[0].y,pts[1].x,pts[1].y);
    const mx=(pts[0].x+pts[1].x)/2, my=(pts[0].y+pts[1].y)/2;
    _view.scale=_pinchStart.scale0*(d/_pinchStart.d0);
    _view.x=(mx-r.left)-_pinchStart.wfx*_view.scale;
    _view.y=(my-r.top)-_pinchStart.wfy*_view.scale;
    clampView();
    scheduleRender();
    return;
  }
  if(_pinchStart)return; // ein Finger vom Pinch noch unten - warten bis beide los sind
  if(_drag){const a=pos(e),x=a[0],y=a[1];const o=_drag.o;
    if(_drag.mode==="move"){
      if(istBand(o)){ const w=bandBreite(o)/2;
        if(bandDir(o)==="h")o.y=Math.max(w*0.2,Math.min(_H-w*0.2,y-_drag.oy));
        else o.x=Math.max(w*0.2,Math.min(_W-w*0.2,x-_drag.ox));
      } else { o.x=x-_drag.ox;o.y=y-_drag.oy;if(isRoadType(o.type))snapRoad(o); }
    }
    else if(_drag.mode==="steer"){steerTo(o,x,y);}
    else if(_drag.mode==="rotate"){o.rot=Math.atan2(x-o.x,-(y-o.y));}
    else if(_drag.mode==="resize"){const d=dist(x,y,o.x,o.y);o.scale=Math.max(0.35,Math.min(4,_drag.sc0*(d/_drag.d0)));}
    _moved=true;scheduleRender();return;}
  if(_curMark){const a=pos(e);_curMark.x2=a[0];_curMark.y2=a[1];_moved=true;scheduleRender();return;}
  if(_cur){const a=pos(e),x=a[0],y=a[1],l=_cur.pts[_cur.pts.length-1];
    if(Math.abs(x-l[0])<1&&Math.abs(y-l[1])<1)return;_cur.pts.push([x,y]);drawSeg(_cur);scheduleRender();}
}
function onUp(e){
  if(e&&_pointers.has(e.pointerId)){_pointers.delete(e.pointerId);try{_board.releasePointerCapture(e.pointerId);}catch(_){}}
  if(_pinchStart){ if(_pointers.size<2){_pinchStart=null;render();} return; }
  if(_drag){if(_moved&&_dragSnap)pushPast(_dragSnap);_dragSnap=null;_drag=null;render();persistBoard();return;}
  if(_curMark){
    if(dist(_curMark.x1,_curMark.y1,_curMark.x2,_curMark.y2)>14){pushUndo();DRAW.marks.push(Object.assign({id:DRAW.seq++},_curMark));persistBoard();}
    _curMark=null;render();return;
  }
  if(_cur){pushUndo();DRAW.strokes.push(_cur);_cur=null;persistBoard();}
}
function isRoadType(t){const od=objDef(t);return !!od&&(od.kind==="road"||od.kind==="road_v");}
/* W40: Straßenartige Objekte (werden beim Setzen fest und von einer neuen Straße/Szene ersetzt) */
function istFlaeche(o){const d=objDef(o.type);return !!d&&d.kind==="flaeche";}
function istRoadArt(o){const d=objDef(o.type);return !!d&&(d.kind==="band"||d.kind==="road"||d.kind==="road_v"||d.kind==="flaeche");}
/* Mitte des gerade sichtbaren Ausschnitts - damit Neues auch im Zoom dort landet, wo man hinschaut (ohne die offene Leiste) */
function viewCenter(){return sichtMitte();}
function merkeZuletzt(type){DRAW.recentTypes=[type,...(DRAW.recentTypes||[]).filter(t=>t!==type)].slice(0,12);
  try{localStorage.setItem("serband-tafel-recent",JSON.stringify(DRAW.recentTypes));}catch(e){}}
function placeObject(type,an){const d=objDef(type);if(!d)return;
  if(d.kind==="flaeche"){placeLayout(type.slice(4));return;}
  if(!an&&tvSchmal()&&DRAW.drawerOpen)leisteZu(); // Handy: Blatt zu, damit das Neue mitten auf der freien Tafel landet und sichtbar ist
  let autoScale=(d.kind==="road")?((d.w===d.h)?(Math.min(_W,_H)/d.w):(_W/d.w)):(d.kind==="road_v"?(_H/d.h):1);
  pushUndo();
  // Weitere Straßenteile bekommen den Maßstab der ersten Straße, damit die Module zusammenpassen
  if(isRoadType(type)){
    const first=DRAW.objects.find(o=>isRoadType(o.type));
    if(first){ const fd=objDef(first.type);
      const fBase=(fd.kind==="road")?((fd.w===fd.h)?(Math.min(_W,_H)/fd.w):(_W/fd.w)):(_H/fd.h);
      if(fBase>0)autoScale=autoScale*((first.scale||1)/fBase);
    }
  }
  // Auf einer Vorlage (Fläche) gesetzte Objekte nehmen deren Maßstab an, damit Autos zur Straße passen
  const lay=DRAW.objects.find(istFlaeche);
  if(lay&&!isRoadType(type)&&d.kind!=="band")autoScale=lay.scale||1;
  const vc=an||viewCenter();
  merkeZuletzt(type);
  if(d.kind==="band"){
    const o2={id:DRAW.seq++,type,x:_W/2,y:_H/2,scale:1,rot:0,fest:true,cfg:Object.assign({spurL:1,spurR:1,mitte:"gestrichelt",halt:false,pfeile:false},d.cfg||{})};
    const fm=sichtMitte();o2.x=bandDir(o2)==="v"?(an?an[0]:fm[0]):_W/2;o2.y=bandDir(o2)==="h"?(an?an[1]:fm[1]):_H/2;
    DRAW.objects.push(o2);DRAW.selId=o2.id;DRAW.tool="select";setActiveTool();
    render();persistBoard();closeTafelDrawer();return;
  }
  const o={id:DRAW.seq++,type,x:vc[0],y:vc[1],scale:autoScale,rot:0};
  if(isRoadType(type))o.fest=true; // Straßenteil: jetzt noch gewählt und verschiebbar, nach „Fertig“ fest
  DRAW.objects.push(o);DRAW.selId=o.id;DRAW.tool="select";setActiveTool();
  render();persistBoard();if(isRoadType(type))closeTafelDrawer();else renderDrawerBody();}
/* Platzierung einer Vorlage: Maßstab passend zum freien Bereich, am Hochformat-Handy um 90° gedreht */
function vorlageLage(V){const f=freiBereich();let rot=0,kw=V.kern[0],kh=V.kern[1];
  if(f.h>f.w*1.15&&kw>kh*1.05){rot=-Math.PI/2; /* Querformat-Vorlage am Hochformat: Fahrtrichtung „nach rechts“ wird „nach oben“ */const t=kw;kw=kh;kh=t;}
  const k=Math.max(0.5,Math.min(1,f.w/kw,f.h/kh));return {rot,k};}
function entferneStrassen(){DRAW.objects=DRAW.objects.filter(o=>!istRoadArt(o)&&!(o.fest&&(objDef(o.type)||{}).kind==="marking"));}
/* Vor einer neuen Straße/Szene die Bibliothek zur Seite legen, damit das ganze Bild zu sehen ist (Wahl „offen“ bleibt gemerkt) */
function leisteFuerSzene(){if(DRAW.drawerOpen){DRAW.drawerOpen=false;updateDrawerUI();}}
function placeLayout(key){const V=window.TafelStrassen&&TafelStrassen.VORLAGEN[key];if(!V)return;
  pushUndo();leisteFuerSzene();entferneStrassen();filmStop();
  const c=sichtMitte(),lg=vorlageLage(V);
  const o={id:DRAW.seq++,type:"lay_"+key,x:c[0],y:c[1],rot:lg.rot,scale:lg.k,fest:true};
  DRAW.objects.unshift(o);DRAW.selId=null;DRAW.strassenFrei=false;DRAW.tool="select";setActiveTool();
  DRAW.titel=V.label;updateTitel();merkeZuletzt("lay_"+key);
  closeTafelDrawer();render();persistBoard();toast(V.label+" gesetzt · Rückgängig holt die alte Straße zurück");}
/* Hat der Nutzer selbst etwas gesetzt (Striche, Pfeile, eigene Schilder/Fahrzeuge)? Dann vor dem Ersetzen fragen. */
function eigenesAufTafel(){return DRAW.strokes.length>0||(DRAW.marks||[]).length>0||DRAW.objects.some(o=>!istRoadArt(o)&&!o.szene&&!o.fest);}
function placePreset(key,modus){const P=PRESETS[key];if(!P)return;
  if(!modus&&eigenesAufTafel()){
    openSheet(`<div class="sheet-h">Szene „${esc(P.label)}“</div>
      <p class="muted-p" style="margin:-4px 0 14px;font-size:14px;">Auf der Tafel liegen schon eigene Striche oder Objekte.</p>
      <div class="es-actions"><button class="es-act" id="szErsetzen">Ersetzen (alles neu)</button><button class="es-act" id="szDazu">Dazulegen (Eigenes bleibt)</button><button class="es-act" id="szAbbr">Abbrechen</button></div>`);
    $("#szErsetzen").addEventListener("click",()=>{closeSheet();placePreset(key,"ersetzen");});
    $("#szDazu").addEventListener("click",()=>{closeSheet();placePreset(key,"dazu");});
    $("#szAbbr").addEventListener("click",closeSheet);
    return;}
  pushUndo();filmStop();leisteFuerSzene();
  if(modus==="dazu"){entferneStrassen();DRAW.objects=DRAW.objects.filter(o=>!o.szene);}
  else{DRAW.objects=[];DRAW.marks=[];DRAW.strokes=[];rebuildStrokes();DRAW.history=DRAW.history.filter(h=>h.t!=="object");}
  DRAW.selId=null;DRAW.strassenFrei=false;
  const vc=viewCenter(),cx=vc[0],cy=vc[1];
  const neu=[];
  if(P.lay&&window.TafelStrassen&&TafelStrassen.VORLAGEN[P.lay]){
    // Szene auf einer Straßen-Vorlage: Lage der Teile im Vorlagen-Maß, mitgedreht und mitskaliert
    const lg=vorlageLage(TafelStrassen.VORLAGEN[P.lay]),k=lg.k,c=Math.cos(lg.rot),s=Math.sin(lg.rot);
    neu.push({id:DRAW.seq++,type:"lay_"+P.lay,x:cx,y:cy,rot:lg.rot,scale:k,fest:true,szene:true});
    P.items.forEach(it=>{const d=objDef(it.t);if(!d)return;const dx=(it.dx||0)*k,dy=(it.dy||0)*k;
      const aufrecht=d.kind==="sign"||d.kind==="light"||d.kind==="person"||d.kind==="building";
      const o={id:DRAW.seq++,type:it.t,x:cx+dx*c-dy*s,y:cy+dx*s+dy*c,rot:(it.rot||0)+(aufrecht?0:lg.rot),scale:(it.s||1)*k,szene:true};
      if(it.props)o.props=Object.assign({},it.props);neu.push(o);});
  }else{
    const anchor=P.items.find(it=>it.t==="kreuzung"||it.t==="kreisverkehr"||it.t==="kreisverkehr4");
    const k=anchor?(_W/objDef(anchor.t).w):1;
    P.items.forEach(it=>{const d=objDef(it.t);if(!d)return;const o={id:DRAW.seq++,type:it.t,x:cx+(it.dx||0)*k,y:cy+(it.dy||0)*k,rot:it.rot||0,scale:(it.s||1)*k,szene:true};
      if(d.kind==="band"){o.cfg=Object.assign({spurL:1,spurR:1,mitte:"gestrichelt",halt:false,pfeile:false,gehL:true,gehR:true},d.cfg||{},it.cfg||{});o.fest=true;}
      else if(it.cfg)o.cfg=Object.assign({},it.cfg);
      if(isRoadType(it.t)||d.kind==="marking")o.fest=true;
      if(it.props)o.props=Object.assign({},it.props);
      neu.push(o);});
  }
  neu.forEach(o=>{DRAW.objects.push(o);DRAW.history.push({t:"object",id:o.id});});
  DRAW.tool="select";setActiveTool();DRAW.titel=P.label;updateTitel();closeTafelDrawer();render();persistBoard();toast(P.label+" gesetzt");}
function dupSel(){const m=sel();if(!m||istRoadArt(m))return;pushUndo();const n=Object.assign({},m,{id:DRAW.seq++,x:m.x+26,y:m.y+26});delete n.order;delete n.fest;delete n.szene;if(m.props)n.props=Object.assign({},m.props);if(m.cfg)n.cfg=Object.assign({},m.cfg);DRAW.objects.push(n);DRAW.history.push({t:"object",id:n.id});DRAW.selId=n.id;render();persistBoard();}
/* Zurueck/Vor arbeiten mit Schnappschuessen der ganzen Tafel.
   Damit lassen sich auch Verschieben, Drehen und Loeschen rueckgaengig machen. */
function boardSnap(){try{return JSON.stringify({o:DRAW.objects,s:DRAW.strokes,m:DRAW.marks,q:DRAW.seq});}catch(e){return null;}}
function pushPast(js){if(!js)return;if(!_playing)_filmRueck=null; // eigene Änderung: Film-Rückweg gilt nicht mehr
  DRAW.past.push(js);if(DRAW.past.length>40)DRAW.past.shift();DRAW.future.length=0;updateUndoUI();}
function pushUndo(){pushPast(boardSnap());}
function applySnap(js){try{const d=JSON.parse(js);DRAW.objects=d.o||[];DRAW.strokes=d.s||[];DRAW.marks=d.m||[];DRAW.seq=d.q||1;}catch(e){return;}
  if(!DRAW.objects.some(o=>o.id===DRAW.selId))DRAW.selId=null;
  rebuildStrokes();render();persistBoard();updateUndoUI();}
function undo(){if(_playing||DRAW.recAn)filmStop();if(!DRAW.past.length){toast("Nichts zum Zurücknehmen");return;}const now=boardSnap();const js=DRAW.past.pop();if(now)DRAW.future.push(now);applySnap(js);}
function redo(){if(_playing||DRAW.recAn)filmStop();if(!DRAW.future.length){toast("Nichts zum Wiederholen");return;}const now=boardSnap();const js=DRAW.future.pop();if(now)DRAW.past.push(now);applySnap(js);}
function updateUndoUI(){const u=$("#dbUndo"),r=$("#dbRedo");
  if(u)u.classList.toggle("db-off",!DRAW.past.length);
  if(r)r.classList.toggle("db-off",!DRAW.future.length);}
function clearBoard(){if(!DRAW.strokes.length&&!DRAW.objects.length&&!(DRAW.marks||[]).length)return;if(!confirm("Tafel komplett leeren?"))return;pushUndo();DRAW.strokes=[];DRAW.objects=[];DRAW.marks=[];filmStop();DRAW.history=[];DRAW.selId=null;rebuildStrokes();render();persistBoard();toast("Tafel geleert");}
/* Blinker, Bremslicht, toter Winkel und Ampelphase über dem Objekt */
const AMPEL_LAMPEN={ampel:{vw:34,vh:78,cx:17,r:9.3,cy:[18,39,60]},fussampel:{vw:30,vh:56,cx:15,r:9,cy:[16,40]}};
const AMPEL_PHASEN={rot:[0],rotgelb:[0,1],gelb:[1],gruen:[2]};
const FUSS_PHASEN={rot:[0],gruen:[1]};   // Fußgängerampel: nur zwei Lampen
function blinkAn(){return Math.floor(Date.now()/450)%2===0;}
function drawProps(c,o){
  const pr=o.props||{}; if(!pr.bl&&!pr.br&&!pr.bk&&!pr.tw&&!pr.ph)return;
  const d=objDef(o.type),wh=objWH(o); if(!d)return;
  c.save();c.translate(o.x,o.y);c.rotate(o.rot||0);
  const hw=wh.w/2,hh=wh.h/2,k=(o.scale||1);
  if(pr.ph&&AMPEL_LAMPEN[o.type]){
    const fuss=o.type==="fussampel",L=AMPEL_LAMPEN[o.type],an=(fuss?FUSS_PHASEN:AMPEL_PHASEN)[pr.ph]||[],
      farbe=fuss?["#ff4530","#3ecf6a"]:["#ff4530","#f5c518","#3ecf6a"];
    L.cy.forEach((cy,i)=>{
      const x=(L.cx-L.vw/2)*(wh.w/L.vw), y=(cy-L.vh/2)*(wh.h/L.vh), r=L.r*(wh.w/L.vw);
      c.beginPath();c.arc(x,y,r,0,7);c.fillStyle=an.indexOf(i)>=0?farbe[i]:"#181a1d";c.fill();});
  }
  if(d.kind==="vehicle"){
    if(pr.tw){ // toter Winkel: die Bereiche schräg hinter dem Fahrzeug
      c.fillStyle="rgba(232,69,31,.16)";c.strokeStyle="rgba(232,69,31,.5)";c.lineWidth=1.5;
      [-1,1].forEach(sx=>{c.beginPath();
        c.moveTo(sx*hw,hh*0.1);c.lineTo(sx*hw*4.6,hh*1.5);c.lineTo(sx*hw*1.1,hh*2.6);c.closePath();
        c.fill();c.stroke();});
    }
    if(pr.bk){ // Bremslicht
      c.fillStyle="rgba(255,45,30,.95)";
      [-1,1].forEach(sx=>{c.beginPath();c.ellipse(sx*hw*0.55,hh*0.88,Math.max(3,4*k),Math.max(2,2.6*k),0,0,7);c.fill();});
    }
    if((pr.bl||pr.br)&&blinkAn()){
      const sx=pr.bl?-1:1;c.fillStyle="#ffb300";
      [[sx*hw*0.78,-hh*0.86],[sx*hw*0.78,hh*0.86]].forEach(pt=>{
        c.beginPath();c.arc(pt[0],pt[1],Math.max(3,4.2*k),0,7);c.fill();});
    }
  }
  c.restore();}
function blinkerAktiv(){return (DRAW.objects||[]).some(o=>o.props&&(o.props.bl||o.props.br));}
function blinkTicker(){
  if(_blinkIv)clearInterval(_blinkIv);
  _blinkIv=setInterval(()=>{
    if(!document.getElementById("board")){clearInterval(_blinkIv);_blinkIv=0;return;}
    if(blinkerAktiv())render();
  },450);}
/* ---- Aufnahme: alles mitschreiben, was auf der Tafel passiert ----
   Fahrzeuge, Blinker, Ampelphasen, Striche, Pfeile, Texte. */
const REC_MS=70;
function filmZustand(){
  return {o:DRAW.objects.map(o=>[o.id,Math.round(o.x*10)/10,Math.round(o.y*10)/10,Math.round((o.rot||0)*1000)/1000,o.scale||1,o.props?Object.assign({},o.props):null]),
          m:JSON.parse(JSON.stringify(DRAW.marks||[])),
          sn:DRAW.strokes.length+(_cur?1:0),
          sp:_cur?(_cur.pts||[]).length:(DRAW.strokes.length?(DRAW.strokes[DRAW.strokes.length-1].pts||[]).length:0)};}
function filmRecStart(){
  if(_playing)filmStop();
  if(!DRAW.objects.length&&!DRAW.strokes.length){toast("Erst etwas auf die Tafel legen");return;}
  DRAW.recAn=true;DRAW.filmBar=true;
  _recBase=JSON.stringify({o:DRAW.objects,m:DRAW.marks,s:DRAW.strokes,q:DRAW.seq});
  _recBaseSn=DRAW.strokes.length;
  _recFrames=[{t:0,z:filmZustand()}];
  _recT0=performance.now();_recLetzt=JSON.stringify(_recFrames[0].z);
  if(_recIv)clearInterval(_recIv);
  _recIv=setInterval(()=>{
    if(!DRAW.recAn||!document.getElementById("board")){filmRecStop();return;}
    const z=filmZustand(),js=JSON.stringify(z);
    if(js===_recLetzt)return;
    _recLetzt=js;_recFrames.push({t:Math.round(performance.now()-_recT0),z});
    if(_recFrames.length>1500){toast("Aufnahme voll, gestoppt");filmRecStop();}
    filmBarUI();
  },REC_MS);
  filmBarUI();toast("Aufnahme läuft");
}
function filmRecStop(){
  if(_recIv){clearInterval(_recIv);_recIv=0;}
  if(!DRAW.recAn)return;
  DRAW.recAn=false;
  // Schlusszustand sichern, sonst fehlt der letzte Strich oder die letzte Bewegung
  const zEnd=filmZustand();
  if(JSON.stringify(zEnd)!==_recLetzt)_recFrames.push({t:Math.round(performance.now()-_recT0),z:zEnd});
  const dauer=_recFrames.length?_recFrames[_recFrames.length-1].t:0;
  const neu=JSON.parse(JSON.stringify(DRAW.strokes.slice(_recBaseSn)));
  if(_recFrames.length<2||dauer<200){DRAW.film=null;toast("Zu kurz, nichts aufgenommen");}
  else{DRAW.film={base:_recBase,baseSn:_recBaseSn,neu,frames:_recFrames,dauer};toast("Aufnahme fertig · "+(dauer/1000).toFixed(1)+" s");}
  filmBarUI();persistBoard();
}
function filmAnwenden(z,zNext,f){
  const map={};(z.o||[]).forEach(a=>map[a[0]]=a);
  const mapN={};if(zNext)(zNext.o||[]).forEach(a=>mapN[a[0]]=a);
  DRAW.objects=DRAW.objects.filter(o=>map[o.id]);
  DRAW.objects.forEach(o=>{const a=map[o.id],b=mapN[o.id];
    if(b&&f>0){o.x=a[1]+(b[1]-a[1])*f;o.y=a[2]+(b[2]-a[2])*f;
      let d=b[3]-a[3];while(d>Math.PI)d-=Math.PI*2;while(d<-Math.PI)d+=Math.PI*2;
      o.rot=a[3]+d*f;o.scale=a[4]+(b[4]-a[4])*f;}
    else{o.x=a[1];o.y=a[2];o.rot=a[3];o.scale=a[4];}
    o.props=a[5]?Object.assign({},a[5]):{};});
  DRAW.marks=JSON.parse(JSON.stringify(z.m||[]));
  const bs=_filmBaseStrokes||[], neu=(_filmAktiv&&_filmAktiv.neu)||[];
  const arr=bs.slice(0,Math.min(bs.length,z.sn));
  for(let i=0;i<z.sn-bs.length&&i<neu.length;i++)arr.push(JSON.parse(JSON.stringify(neu[i])));
  if(arr.length){const st=arr[arr.length-1];if((st.pts||[]).length>z.sp)st.pts=st.pts.slice(0,Math.max(1,z.sp));}
  DRAW.strokes=arr;
  rebuildStrokes();render();
}
function filmFrame(ts){
  if(!_playing)return;
  if(!document.getElementById("board")){_playing=false;_playRaf=0;return;}
  if(!_playT0)_playT0=ts;
  const F=_filmAktiv.frames, ms=(ts-_playT0)*_filmTempo;
  while(_playFrom<F.length-1&&F[_playFrom+1].t<=ms)_playFrom++;
  const a=F[_playFrom],b=F[_playFrom+1];
  let f=0; if(b&&b.t>a.t)f=Math.max(0,Math.min(1,(ms-a.t)/(b.t-a.t)));
  filmAnwenden(a.z,b?b.z:null,f);
  filmBarUI();
  if(!b&&ms>=a.t){filmStop(true);return;}
  _playRaf=requestAnimationFrame(filmFrame);
}
function filmPlayFilm(film,titel){
  if(!film||!film.frames||film.frames.length<2){toast("Kein Film vorhanden");return;}
  if(DRAW.recAn)filmRecStop();
  if(_playing){filmStop();return;}
  filmZurueck(); // erst zurück zur eigenen Tafel, dann diesen Film zeigen
  _filmRueck=JSON.stringify({o:DRAW.objects,m:DRAW.marks,s:DRAW.strokes,q:DRAW.seq});
  _filmAktiv=film;
  try{const b=JSON.parse(film.base);DRAW.objects=JSON.parse(JSON.stringify(b.o||[]));
    DRAW.marks=JSON.parse(JSON.stringify(b.m||[]));DRAW.strokes=JSON.parse(JSON.stringify(b.s||[]));
    _filmBaseStrokes=JSON.parse(JSON.stringify(b.s||[]));}catch(e){_filmBaseStrokes=[];}
  DRAW.selId=null;DRAW.filmBar=true;_playing=true;_playT0=0;_playFrom=0;
  rebuildStrokes();filmBarUI();
  if(titel)toast("▶ "+titel);
  _playRaf=requestAnimationFrame(filmFrame);
}
function filmPlay(){ filmPlayFilm(DRAW.film); }
function filmStop(fertig){
  if(_recIv&&DRAW.recAn)filmRecStop();
  if(_playRaf)cancelAnimationFrame(_playRaf);
  _playRaf=0;_playT0=0;
  if(_playing){_playing=false;
    // Beim Anhalten sofort zurück zur eigenen Tafel, beim Durchlaufen bleibt das Schlussbild stehen
    if(!fertig)filmZurueck();
    else if(_filmRueck)toast("Film zu Ende · ✕ holt deine Tafel zurück");
  }
  filmBarUI();render();
}
function filmZurueck(){
  if(!_filmRueck)return;
  try{const b=JSON.parse(_filmRueck);DRAW.objects=b.o||[];DRAW.marks=b.m||[];DRAW.strokes=b.s||[];DRAW.seq=b.q||DRAW.seq;rebuildStrokes();}catch(e){}
  _filmRueck=null;render();persistBoard();}
function filmDelete(){
  if(DRAW.recAn){filmRecStop();return;}
  if(!DRAW.film){toast("Keine Aufnahme da");return;}
  if(!confirm("Aufnahme verwerfen?"))return;
  DRAW.film=null;filmBarUI();persistBoard();toast("Aufnahme verworfen");
}
function filmSaveNamed(){
  if(!DRAW.film){toast("Erst aufnehmen");return;}
  const name=((typeof prompt==="function"?prompt("Name für den Film:"):"")||"").trim();
  if(!name)return;
  if(!DB.films)DB.films=[];
  DB.films.push({id:uid(),name,ts:todayISO(),dauer:DRAW.film.dauer,base:DRAW.film.base,baseSn:DRAW.film.baseSn,neu:DRAW.film.neu,frames:DRAW.film.frames});
  save();filmBarUI();toast("Film gespeichert: "+name);
}
function openFilmListe(){
  const F=DB.films||[];
  openSheet(`<div class="sheet-h">Meine Filme</div>
    ${F.length?F.map(f=>`<div class="fm-row"><button class="fm-play" data-fp="${f.id}">▶</button>
      <div class="fm-txt"><div class="fm-name">${esc(f.name)}</div><div class="fm-sub">${(f.dauer/1000).toFixed(1)} s · ${esc(f.ts||"")}</div></div>
      <button class="fm-del" data-fd="${f.id}">🗑</button></div>`).join("")
      :`<div class="empty-min">Noch kein Film. Nimm einen auf und tippe auf 💾.</div>`}
    <div class="es-actions" style="margin-top:12px;"><button class="es-act" id="fmListOk">Fertig</button></div>`);
  $("#sheet").querySelectorAll("[data-fp]").forEach(b=>b.addEventListener("click",()=>{
    const f=(DB.films||[]).find(x=>x.id===b.dataset.fp);closeSheet();closeTafelDrawer();filmPlayFilm(f,f&&f.name);}));
  $("#sheet").querySelectorAll("[data-fd]").forEach(b=>b.addEventListener("click",()=>{
    const f=(DB.films||[]).find(x=>x.id===b.dataset.fd); if(!f)return;
    _loeschenMitRueckgaengig(()=>DB.films||(DB.films=[]),f,"Film gelöscht",()=>{ if(sheetOffen())openFilmListe(); });}));
  $("#fmListOk").addEventListener("click",closeSheet);
}
function filmBarUI(){
  const bar=$("#filmBar");if(!bar)return;
  bar.classList.toggle("on",!!DRAW.filmBar);const tw=$("#tvWrap");if(tw)tw.classList.toggle("tv-film",!!DRAW.filmBar);
  const rec=$("#fmRec"),pl=$("#fmPlay"),inf=$("#fmInfo");
  if(rec){rec.textContent=DRAW.recAn?"⏹ Stopp":"● Aufnahme";rec.classList.toggle("laeuft",!!DRAW.recAn);}
  if(pl)pl.textContent=_playing?"⏸":"▶";
  if(inf){
    if(DRAW.recAn)inf.textContent="Aufnahme "+(((_recFrames.length?_recFrames[_recFrames.length-1].t:0)/1000).toFixed(1))+" s";
    else if(_playing)inf.textContent="läuft …";
    else inf.textContent=DRAW.film?("Film "+(DRAW.film.dauer/1000).toFixed(1)+" s"):"noch nichts aufgenommen";
  }
}
/* Straße frei einstellen: Fahrstreifen, Mittellinie, Radweg, Gehweg */
function openBandSheet(o){
  const c=bandCfg(o);
  const quer=bandDir(o)==="h";
  const sw=(wert,akt,attr,lab)=>`<button class="pr-sw${wert===akt?' on':''}" data-${attr}="${wert}">${lab}</button>`;
  const seiteL=quer?"oben":"links", seiteR=quer?"unten":"rechts";
  openSheet(`<div class="sheet-h">Straße einstellen</div>
    <div class="pp-lab">Fahrstreifen ${seiteL}</div>
    <div class="pr-row">${[1,2,3].map(n=>sw(n,c.spurL||1,"sl",n)).join("")}</div>
    <div class="pp-lab" style="margin-top:14px;">Fahrstreifen ${seiteR}</div>
    <div class="pr-row">${[1,2,3].map(n=>sw(n,c.spurR||1,"sr",n)).join("")}</div>
    <div class="pp-lab" style="margin-top:14px;">Mittellinie</div>
    <div class="pr-row">${sw("keine",c.mitte,"mi","Keine")}${sw("gestrichelt",c.mitte,"mi","Gestrichelt")}</div>
    <div class="pr-row">${sw("durchgezogen",c.mitte,"mi","Durchgezogen")}${sw("doppelt",c.mitte,"mi","Doppelt")}</div>
    <div class="pp-lab" style="margin-top:14px;">Radweg ${seiteL}</div>
    <div class="pr-row">${sw("keiner",c.radL||"keiner","rl","Keiner")}${sw("schutz",c.radL||"keiner","rl","Schutzstreifen")}${sw("baulich",c.radL||"keiner","rl","Baulich")}</div>
    <div class="pp-lab" style="margin-top:14px;">Radweg ${seiteR}</div>
    <div class="pr-row">${sw("keiner",c.radR||"keiner","rr","Keiner")}${sw("schutz",c.radR||"keiner","rr","Schutzstreifen")}${sw("baulich",c.radR||"keiner","rr","Baulich")}</div>
    <div class="pp-lab" style="margin-top:14px;">Gehweg</div>
    <div class="pr-row">${sw(true,!!c.gehL,"gl",seiteL)}${sw(true,!!c.gehR,"gr",seiteR)}</div>
    <div class="pp-lab" style="margin-top:14px;">An der Kreuzung</div>
    <div class="pr-row">${sw(1,c.abbL===true||c.abbL===1?1:c.abbL||0,"al","Linksabbiegespur")}${sw(2,c.abbL||0,"al","2 Linksabbieger")}${sw(true,!!c.abbR,"ar","Rechtsabbiegespur")}</div>
    <div class="pp-lab" style="margin-top:14px;">Straßenende</div>
    <div class="pr-row">${sw("voll",c.nur||"voll","nu","Durchgehend")}${sw("minus",c.nur||"voll","nu",quer?"Nur links":"Nur oben")}${sw("plus",c.nur||"voll","nu",quer?"Nur rechts":"Nur unten")}</div>
    <div class="pr-row">${sw(true,c.halt!==false,"ha","Haltelinie")}${sw(true,c.pfeile!==false,"pf","Pfeile")}</div>
    <div class="es-actions" style="margin-top:14px;"><button class="es-act" id="bdOk">Fertig</button></div>`);
  const setz=(fn)=>{pushUndo();fn();render();persistBoard();openBandSheet(o);};
  const bind=(attr,fn)=>$("#sheet").querySelectorAll("[data-"+attr+"]").forEach(b=>b.addEventListener("click",()=>setz(()=>fn(b.dataset[attr]))));
  bind("sl",v=>c.spurL=+v); bind("sr",v=>c.spurR=+v); bind("mi",v=>c.mitte=v);
  bind("rl",v=>c.radL=v); bind("rr",v=>c.radR=v);
  bind("gl",()=>c.gehL=!c.gehL); bind("gr",()=>c.gehR=!c.gehR);
  bind("al",v=>{const n=+v,akt=c.abbL===true?1:(c.abbL||0);c.abbL=akt===n?false:n;}); bind("ar",()=>c.abbR=!c.abbR);
  bind("nu",v=>c.nur=v==="voll"?undefined:v);
  bind("ha",()=>c.halt=(c.halt===false)); bind("pf",()=>c.pfeile=(c.pfeile===false));
  $("#bdOk").addEventListener("click",closeSheet);
}
/* Lichter, toter Winkel und Ampelphase für das gewählte Objekt */
function openObjPropsSheet(o){
  const d=objDef(o.type); if(!d)return;
  if(d.kind==="band"){openBandSheet(o);return;}
  const pr=o.props||{};
  const istAmpel=!!AMPEL_LAMPEN[o.type], istFz=d.kind==="vehicle";
  if(!istAmpel&&!istFz){toast("Für dieses Objekt gibt es keine Lichter");return;}
  const sw=(k,l)=>`<button class="pr-sw${pr[k]?' on':''}" data-pk="${k}">${l}</button>`;
  const ph=(k,l)=>`<button class="pr-sw${pr.ph===k?' on':''}" data-ph="${k}">${l}</button>`;
  openSheet(`<div class="sheet-h">${esc(d.label)}</div>
    ${istFz?`<div class="pp-lab">Lichter</div>
      <div class="pr-row">${sw("bl","Blinker links")}${sw("br","Blinker rechts")}</div>
      <div class="pr-row">${sw("bk","Bremslicht")}${sw("tw","Toter Winkel")}</div>`:""}
    ${istAmpel?`<div class="pp-lab">Ampelphase</div>
      ${o.type==="fussampel"?`<div class="pr-row">${ph("rot","Rot")}${ph("gruen","Grün")}</div>`:`<div class="pr-row">${ph("rot","Rot")}${ph("rotgelb","Rot-Gelb")}</div>
      <div class="pr-row">${ph("gelb","Gelb")}${ph("gruen","Grün")}</div>`}
      <div class="pr-row">${ph("","Aus")}</div>`:""}
    <div class="es-actions" style="margin-top:12px;"><button class="es-act" id="prOk">Fertig</button></div>`);
  const anwenden=()=>{ render(); persistBoard(); };
  $("#sheet").querySelectorAll("[data-pk]").forEach(b=>b.addEventListener("click",()=>{
    pushUndo(); o.props=Object.assign({},o.props||{});
    const k=b.dataset.pk;
    o.props[k]=!o.props[k];
    if(k==="bl"&&o.props.bl)o.props.br=false;
    if(k==="br"&&o.props.br)o.props.bl=false;
    openObjPropsSheet(o); anwenden();}));
  $("#sheet").querySelectorAll("[data-ph]").forEach(b=>b.addEventListener("click",()=>{
    pushUndo(); o.props=Object.assign({},o.props||{});
    o.props.ph=b.dataset.ph||null;
    openObjPropsSheet(o); anwenden();}));
  $("#prOk").addEventListener("click",closeSheet);
}
/* Text auf die Tafel setzen */
function openTextMarkSheet(x,y){
  openSheet(`<div class="sheet-h">Text</div>
    <div class="field"><input id="tmIn" placeholder="Kurzer Text, z.B. Schulterblick" maxlength="34"></div>
    <div class="es-actions" style="margin-top:6px;"><button class="es-act" id="tmOk">Auf die Tafel setzen</button></div>`);
  const inp=$("#tmIn"); if(inp)setTimeout(()=>inp.focus(),120);
  const setzen=()=>{const t=((inp&&inp.value)||"").trim(); closeSheet(); if(!t)return;
    pushUndo();
    DRAW.marks.push({id:DRAW.seq++,t:"text",x,y,text:t,color:DRAW.color,size:Math.max(18,DRAW.width*3)});
    render();persistBoard();};
  $("#tmOk").addEventListener("click",setzen);
  if(inp)inp.addEventListener("keydown",ev=>{if(ev.key==="Enter")setzen();});
}
/* Radierer-Optionen */
function openEraseSheet(){
  const sizes=[["1","Fein"],["2","Mittel"],["4","Grob"]];
  openSheet(`<div class="sheet-h">Radierer</div>
    <div class="field"><label>Größe</label><div class="er-sizes">${sizes.map(([v,l])=>`<button class="er-size${(""+DRAW.eraseSize)===v?' on':''}" data-ersize="${v}">${l}</button>`).join("")}</div></div>
    <div class="field"><div class="toggle-row"><div><div class="tc-name" style="font-weight:800;font-size:14px;">Ganze Striche und Objekte entfernen</div><div class="tc-sub" style="font-size:12.5px;color:var(--muted);margin-top:2px;">Tippe einen Strich oder ein Objekt an, es verschwindet ganz</div></div><button class="check-toggle${DRAW.eraseStroke?' on':''}" id="erStroke"></button></div></div>
    <div class="es-actions" style="margin-top:6px;">
      <button class="es-act" id="erClearStrokes">Nur Zeichnungen löschen</button>
      <button class="es-act danger" id="erClearAll">Alles löschen (auch Objekte)</button>
    </div>`);
  document.querySelectorAll(".er-size").forEach(b=>b.addEventListener("click",()=>{ DRAW.eraseSize=+b.dataset.ersize; document.querySelectorAll(".er-size").forEach(x=>x.classList.toggle("on",x===b)); }));
  $("#erStroke").addEventListener("click",()=>{ DRAW.eraseStroke=!DRAW.eraseStroke; $("#erStroke").classList.toggle("on",DRAW.eraseStroke); });
  $("#erClearStrokes").addEventListener("click",()=>{ if(DRAW.strokes.length){ pushUndo(); DRAW.strokes=[]; rebuildStrokes(); render(); persistBoard(); toast("Zeichnungen gelöscht"); } closeSheet(); });
  $("#erClearAll").addEventListener("click",()=>{ pushUndo(); DRAW.strokes=[];DRAW.objects=[];DRAW.marks=[];filmStop();DRAW.history=[];DRAW.selId=null;rebuildStrokes();render();persistBoard();toast("Tafel geleert"); closeSheet(); });
}
function transformSel(act){const m=sel();if(!m)return;
  if(["rot","rotL","rotR","kl","gr","del","vor","hin"].indexOf(act)>=0)pushUndo();
  const Z=Math.PI*2,norm=(w)=>((w%Z)+Z)%Z;
  if(act==="rot")m.rot=((m.rot||0)+Math.PI/2)%Z;
  else if(act==="rotL")m.rot=norm((m.rot||0)-Math.PI/12);
  else if(act==="rotR")m.rot=norm((m.rot||0)+Math.PI/12);
  else if(act==="kl")m.scale=Math.max(0.35,(m.scale||1)/1.15);
  else if(act==="gr")m.scale=Math.min(4,(m.scale||1)*1.15);
  else if(act==="vor"){DRAW.objects=DRAW.objects.filter(x=>x!==m);DRAW.objects.push(m);toast("Nach vorn gelegt");}
  else if(act==="hin"){DRAW.objects=DRAW.objects.filter(x=>x!==m);DRAW.objects.unshift(m);toast("Nach hinten gelegt");}
  else if(act==="dup"){dupSel();return;}
  else if(act==="del"){DRAW.objects=DRAW.objects.filter(x=>x.id!==m.id);DRAW.history=DRAW.history.filter(o=>!(o.t==="object"&&o.id===m.id));DRAW.selId=null;}
  else if(act==="props"){openObjPropsSheet(m);return;}
  else if(act==="film"){DRAW.filmBar=true;filmBarUI();if(!DRAW.recAn)filmRecStart();return;}
  else if(act==="done"){DRAW.selId=null;}
  render();persistBoard();
}
function exportBoard(){DRAW.selId=null;const _savedView=_view;_view={scale:1,x:0,y:0};render();try{const url=_board.toDataURL("image/png");const a=document.createElement("a");a.href=url;a.download="Tafel_"+heute().d.replace(/\./g,"-")+".png";a.click();toast("Als Bild exportiert");}catch(e){toast("Export nicht möglich");}finally{_view=_savedView;render();}}
// Direkt-Teilen der Tafel z.B. per WhatsApp, mit optionaler kurzer Notiz (Bereich 9, Punkt 3)
function openShareBoardSheet(){
  openSheet(`<div class="sheet-h">Tafel teilen</div>
    <p class="muted-p" style="font-size:12.5px;margin:-4px 0 12px;">Optional: kurze Notiz, die mit dem Bild verschickt wird.</p>
    <div class="field"><textarea id="tafelShareNote" rows="2" placeholder="z. B. Kreisverkehr-Erklärung von heute" style="width:100%;background:var(--surface-2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;color:var(--txt);font-size:14px;resize:vertical;"></textarea></div>
    <div class="btn-row"><button class="btn btn-ghost" id="tafelShareCancel" style="flex:0;padding:13px 18px;">Abbrechen</button><button class="btn btn-primary" id="tafelShareGo">Teilen</button></div>`);
  $("#tafelShareCancel").addEventListener("click",closeSheet);
  $("#tafelShareGo").addEventListener("click",()=>{
    const note=($("#tafelShareNote").value||"").trim();
    closeSheet();
    _doShareBoard(note);
  });
}
function _doShareBoard(note){
  DRAW.selId=null;const _savedView=_view;_view={scale:1,x:0,y:0};render();
  try{
    _board.toBlob(blob=>{
      _view=_savedView;render();
      if(!blob){toast("Bild konnte nicht erstellt werden");return;}
      const file=new File([blob],"Tafel_"+heute().d.replace(/\./g,"-")+".png",{type:"image/png"});
      if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){
        navigator.share({files:[file],title:"Verkehrstafel",text:note||undefined}).catch(()=>{});
      }else{
        const url=URL.createObjectURL(blob);
        const a=document.createElement("a");a.href=url;a.download=file.name;
        document.body.appendChild(a);a.click();a.remove();
        URL.revokeObjectURL(url);
        toast("Teilen nicht verfügbar – als Bild gespeichert");
      }
    },"image/png");
  }catch(e){_view=_savedView;render();toast("Teilen nicht möglich");}
}
function persistBoard(){try{DB.boardCurrent={v:TafelFormat.VERSION,objects:DRAW.objects,strokes:DRAW.strokes,marks:DRAW.marks,seq:DRAW.seq,night:!!DRAW.night};save();}catch(_){}}
function saveBoard(){const name=((typeof prompt==="function"?prompt("Name für das Tafelbild:"):"")||"").trim();if(!name)return;if(!DB.boards)DB.boards=[];DB.boards.push(Object.assign({id:Date.now(),name,ts:heute().d},TafelFormat.schreiben({objects:DRAW.objects,strokes:DRAW.strokes,marks:DRAW.marks}))); /* W39: mit Version 2 */save();toast("Tafelbild gespeichert");}
function loadBoard(id){const b=(DB.boards||[]).find(x=>x.id===id);if(!b)return;const r=TafelFormat.lesen(b);if(!r.ok){toast(r.text);return;} /* W39: alte Bilder (ohne Version) öffnen unverändert, das Gespeicherte bleibt wie es ist */DRAW.objects=r.daten.objects;DRAW.strokes=r.daten.strokes;DRAW.marks=r.daten.marks;DRAW.selId=null;DRAW.seq=(DRAW.objects.reduce((m,o)=>Math.max(m,o.id||0),0)||0)+1;DRAW.loadView=false;DRAW.sharedView=false;DRAW.strassenFrei=false;DRAW.titel=b.name||"";updateTitel();rebuildStrokes();render();persistBoard();closeTafelDrawer();renderDrawerBody();toast("Tafelbild geladen");}
function deleteBoard(id){const b=(DB.boards||[]).find(x=>x.id===id);if(!b)return;_loeschenMitRueckgaengig(()=>DB.boards||(DB.boards=[]),b,"Tafelbild gelöscht",()=>{ try{ renderDrawerBody(); }catch(e){} });}

/* ===== Fahrschulweite Tafelbild-Bibliothek (Bereich 9, Punkt 5) =====
   Gute Erklär-Zeichnungen von Kollegen wiederverwenden statt jeder zeichnet alles neu.
   Sichtbar für jeden Fahrlehrer derselben Fahrschule, geteilt über Supabase (RLS: nur eigene
   Fahrschule sichtbar, Löschen nur eigene Einträge oder Büro/Admin). */
let _sharedBoardsCache=[];
async function renderSharedBoardList(){
  const g=$("#sharedList");if(!g)return;
  if(!_authUser||!_authProfile||!_authProfile.fahrschule_id){
    g.innerHTML=`<div class="tb-empty">Nur verfügbar, wenn du mit deiner Fahrschule verbunden bist.</div>`;
    return;
  }
  const supa=getSupa();
  let data,error;
  try{
    ({data,error}=await supa.from("fahrschule_tafelbilder").select("id,name,ersteller_name,erstellt_am,erstellt_von,daten").eq("fahrschule_id",_authProfile.fahrschule_id).order("erstellt_am",{ascending:false}).limit(60));
  }catch(e){
    if(!DRAW.sharedView)return;
    g.innerHTML=`<div class="tb-empty">Konnte nicht geladen werden. <button class="btn btn-ghost" style="padding:4px 10px;margin-left:6px;" onclick="renderSharedBoardList()">Erneut versuchen</button></div>`;
    return;
  }
  if(!DRAW.sharedView)return; // Nutzer hat inzwischen die Ansicht verlassen
  if(error){g.innerHTML=`<div class="tb-empty">Konnte nicht geladen werden. <button class="btn btn-ghost" style="padding:4px 10px;margin-left:6px;" onclick="renderSharedBoardList()">Erneut versuchen</button></div>`;return;}
  _sharedBoardsCache=data||[];
  g.innerHTML=`<button class="btn btn-primary" style="width:100%;margin-bottom:10px;" id="sharedPush">Aktuelle Tafel teilen</button>`+
    (_sharedBoardsCache.length?_sharedBoardsCache.map(b=>`<div class="tb-load-row"><button class="tb-load" data-sload="${b.id}"><span class="tb-name">${esc(b.name)}</span><span class="tb-date">von ${esc(b.ersteller_name||"?")}</span></button>${(b.erstellt_von===_authUser.id||isSuperAdmin())?`<button class="tb-del ic ic-rot" data-sdel="${b.id}" aria-label="Löschen">${ICN.trash}</button>`:''}</div>`).join(""):`<div class="tb-empty">Noch keine geteilten Tafelbilder in deiner Fahrschule.</div>`)+
    (_sharedBoardsCache.length>=60?`<p class="muted-p" id="sharedMehr" style="font-size:12.5px;margin:8px 0 0;">Gezeigt werden höchstens die neuesten 60 Tafelbilder.</p>`:''); // W36 (E5): sichtbar, wenn die Grenze erreicht ist
  $("#sharedPush").addEventListener("click",shareBoardToLibrary);
  g.querySelectorAll(".tb-load[data-sload]").forEach(b=>b.addEventListener("click",()=>loadSharedBoard(b.dataset.sload)));
  g.querySelectorAll(".tb-del[data-sdel]").forEach(b=>b.addEventListener("click",()=>deleteSharedBoard(b.dataset.sdel)));
}
function loadSharedBoard(id){
  const b=_sharedBoardsCache.find(x=>x.id===id);if(!b)return;
  const r=TafelFormat.lesen(b.daten||{});if(!r.ok){toast(r.text);return;} // W39: Version prüfen, alte Bilder unverändert
  DRAW.objects=r.daten.objects;
  DRAW.strokes=r.daten.strokes;
  DRAW.marks=r.daten.marks;
  DRAW.selId=null;DRAW.seq=(DRAW.objects.reduce((m,o)=>Math.max(m,o.id||0),0)||0)+1;
  DRAW.loadView=false;DRAW.sharedView=false;DRAW.strassenFrei=false;DRAW.titel=b.name||"";updateTitel(); // W40: „Mehr“ zeigt danach wieder die Liste, nicht die Bibliothek
  rebuildStrokes();render();persistBoard();closeTafelDrawer();renderDrawerBody();toast("Tafelbild von "+(b.ersteller_name||"Kollege")+" geladen");
}
async function shareBoardToLibrary(){
  if(!_authUser||!_authProfile||!_authProfile.fahrschule_id)return;
  const name=((typeof prompt==="function"?prompt("Name für das geteilte Tafelbild:"):"")||"").trim();
  if(!name)return;
  const supa=getSupa();
  const{error}=await supa.from("fahrschule_tafelbilder").insert({
    fahrschule_id:_authProfile.fahrschule_id,
    name,
    ersteller_name:_authProfile.name||_authUser.email||"Fahrlehrer",
    erstellt_von:_authUser.id,
    daten:TafelFormat.schreiben({objects:DRAW.objects,strokes:DRAW.strokes,marks:DRAW.marks}) // W39: mit Version 2
  });
  if(error){toast("Fehler: "+error.message);return;}
  toast("Mit der Fahrschule geteilt ✓");
  renderSharedBoardList();
}
async function deleteSharedBoard(id){
  await _cloudLoeschenMitRueckgaengig("fahrschule_tafelbilder",id,"Tafelbild gelöscht",()=>renderSharedBoardList());
}

/* ---------- W40: Seitenleiste „Bibliothek“ (rechts, am Handy Blatt von unten), Objekt-Bereich, Zoom, Schloss ----------
   Ersetzt den schwebenden Punkt, sein Menü und das Schubfach. Alles, was es dort gab, steht jetzt in der Leiste oben,
   in den Reitern der Bibliothek (Straßen, Schilder, Fahrzeuge & Personen, Szenen, Mehr) oder im Objekt-Bereich. */
const TV_IC={
  auswahl:'<path d="M6 3.5l12 7.2-5.3 1.3 3.3 6.1-2.3 1.2-3.3-6.1L6.5 17z"/>',
  stift:'<path d="M4 20l1-4.2L15.7 5.1a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.2 19z"/><path d="M13.8 7l3.2 3.2"/>',
  radierer:'<path d="M8.5 19.5h11"/><path d="M4.6 14.9l8.8-8.8a2 2 0 0 1 2.8 0l2.7 2.7a2 2 0 0 1 0 2.8l-7.7 7.9H8.6z"/><path d="M9.2 10.3l5.5 5.5"/>',
  rueck:'<path d="M9 14L4.5 9.5 9 5"/><path d="M4.5 9.5h10a5 5 0 0 1 0 10H11"/>',
  vor:'<path d="M15 14l4.5-4.5L15 5"/><path d="M19.5 9.5h-10a5 5 0 0 0 0 10H13"/>',
  leiste:'<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M14.5 4.5v15"/>',
  suche:'<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
  drehen:'<path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M19.5 4v4.5H15"/>',
  drehenL:'<path d="M5 12a7 7 0 1 0 2.1-5"/><path d="M4.5 4v4.5H9"/>',
  dupl:'<rect x="8.5" y="8.5" width="11" height="11" rx="2.2"/><path d="M15.5 8.5V6.2A2.2 2.2 0 0 0 13.3 4H6.2A2.2 2.2 0 0 0 4 6.2v7.1a2.2 2.2 0 0 0 2.2 2.2h2.3"/>',
  loeschen:'<path d="M4.5 7h15"/><path d="M9.5 7V5h5v2"/><path d="M6.5 7l.9 11.2A2 2 0 0 0 9.4 20h5.2a2 2 0 0 0 2-1.8L17.5 7"/><path d="M10.3 11v5.5M13.7 11v5.5"/>',
  fertig:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  zurueck:'<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  zu:'<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  strassen:'<path d="M8 3.5L5 20.5M16 3.5l3 17"/><path d="M12 4.5v2.5M12 10.5v3M12 17v2.5"/>',
  schilder:'<path d="M12 4l8.5 14.5h-17z"/><path d="M12 18.5V21"/>',
  fahrzeuge:'<path d="M5 15.5v-3.2l1.8-4.6A2 2 0 0 1 8.7 6.5h6.6a2 2 0 0 1 1.9 1.2l1.8 4.6v3.2a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="M5.5 12.5h13"/><path d="M7.5 16.5v2M16.5 16.5v2"/>',
  szenen:'<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M3.5 15l4.5-4 3.5 3 3-2.5 6 5"/><circle cx="15.5" cy="9.3" r="1.3"/>',
  mehr:'<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
  vorn:'<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M5 15V6a1 1 0 0 1 1-1h9"/>',
  hinten:'<rect x="5" y="5" width="11" height="11" rx="2"/><path d="M19 9v9a1 1 0 0 1-1 1H9"/>',
  regler:'<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  schlossZu:'<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  schlossAuf:'<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 7.6-1.7"/>',
  kleiner:'<path d="M6 12h12"/>', groesser:'<path d="M6 12h12M12 6v12"/>'
};
const tvIcon=(n)=>`<svg class="tv-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TV_IC[n]||""}</svg>`;
/* Schilder in kategorischer Reihenfolge (nur die vorhandenen 18; die große Sammlung kommt in Phase 2) */
const SCHILD_GRUPPEN=[
  {key:"vorfahrt",label:"Vorfahrt",typen:["vz205","vz206","vz301","vz306","vz208","vz201"]},
  {key:"vorschrift",label:"Verbote und Vorschriften",typen:["vz267","vz_verbot","vz30","vz50","vz_zone_30","vz_zone_30_aus","vz215","vz244"]},
  {key:"gefahr",label:"Gefahrzeichen",typen:["vz_kreuzung_warnung"]},
  {key:"richt",label:"Richtzeichen",typen:["vz220","vz325","vz350"]},
  {key:"ampeln",label:"Ampeln",typen:["ampel","fussampel"]}
];
const TV_REITER=[["strassen","Straßen"],["schilder","Schilder"],["fahrzeuge","Fahrzeuge & Personen"],["szenen","Szenen"],["mehr","Mehr"]];
function tvSchmal(){const f=$("#tvFeld");return !!f&&f.clientWidth<700&&window.innerWidth<700;}
function leisteOffen(){return !!DRAW.drawerOpen;}
/* Name und Nummer eines Objekts: „Vorfahrt gewähren · Z 205“ → ["Vorfahrt gewähren","Z 205"] */
function nameNummer(d){const t=String(d.label||"").split(" · ");return [t[0],t[1]||""];}
function kachelObj(d){const nn=nameNummer(d);
  return `<button class="tv-kachel mag-item" data-obj="${d.type}" title="${esc(d.label)}"><span class="tv-bild"><img src="data:image/svg+xml;utf8,${encodeURIComponent(d.svg)}" alt="" draggable="false"></span><b>${esc(nn[0])}</b>${nn[1]?`<small>${esc(nn[1])}</small>`:""}</button>`;}
function kachelLay(key){const V=TafelStrassen.VORLAGEN[key];
  return `<button class="tv-kachel tv-breit" data-lay="${key}" title="${esc(V.label)}"><span class="tv-bild tv-foto"><img src="${TafelStrassen.vorschau(key,132,84)}" alt="" draggable="false"></span><b>${esc(V.label)}</b></button>`;}
function kachelSzene(k){const p=PRESETS[k];let img="";
  if(p.lay&&window.TafelStrassen&&TafelStrassen.VORLAGEN[p.lay])img=`<img src="${TafelStrassen.vorschau(p.lay,132,84)}" alt="" draggable="false">`;
  else{const th=OBJ_BY_TYPE[p.thumb];img=th?`<img class="tv-symbol" src="data:image/svg+xml;utf8,${encodeURIComponent(th.svg)}" alt="" draggable="false">`:"";}
  return `<button class="tv-kachel tv-breit mag-item" data-preset="${k}" title="${esc(p.label)}"><span class="tv-bild${p.lay?" tv-foto":""}">${img}</span><b>${esc(p.label)}</b></button>`;}
function gruppe(titel,inhalt,anzahl,breit){return inhalt?`<div class="tv-gruppe"><span>${esc(titel)}</span>${anzahl!=null?`<small>${anzahl}</small>`:""}</div><div class="tv-raster${breit?" tv-raster-breit":""}">${inhalt}</div>`:"";}
function zuletztFuer(typen){const r=(DRAW.recentTypes||[]).filter(t=>typen.indexOf(t)>=0&&OBJ_BY_TYPE[t]).slice(0,6);return r.length?gruppe("Zuletzt benutzt",r.map(t=>kachelObj(OBJ_BY_TYPE[t])).join("")):"";}
const BAUTEILE=["band_h","band_v","band_h_breit","band_v_breit","band_h_rad","band_v_rad","band_h_geh","band_v_geh","kreisverkehr4","kurve"];
const MARKIERUNGEN=["zebra","mittellinie","parkbucht","haltelinie","pfeil"];
const UMGEBUNG=["haus_klein","haus_mittel","baum"];
function layKeys(){return window.TafelStrassen?Object.keys(TafelStrassen.VORLAGEN):[];}
function suchText(s){return String(s||"").toLowerCase().replace(/ß/g,"ss").replace(/[äöü]/g,m=>({ä:"a",ö:"o",ü:"u"}[m])).replace(/[^a-z0-9.]+/g," ").trim();}
function trifft(q,txt){const t=suchText(txt);return suchText(q).split(" ").every(w=>!w||t.indexOf(w)>=0||t.replace(/ /g,"").indexOf(w)>=0);}
function renderDrawerBody(){
  const b=$("#tdBody");if(!b)return;
  const q=(DRAW.suche||"").trim();
  if(q){ // Suche über alle Elemente
    const objs=OBJ.filter(d=>!d.alt&&d.kind!=="flaeche"&&trifft(q,d.label+" "+d.type.replace("vz","z ")+" "+(d.tags||"")));
    const lays=layKeys().filter(k=>trifft(q,TafelStrassen.VORLAGEN[k].label+" "+TafelStrassen.VORLAGEN[k].tags));
    const sz=Object.keys(PRESETS).filter(k=>trifft(q,PRESETS[k].label+" "+(PRESETS[k].tags||"")));
    b.innerHTML=(objs.length+lays.length+sz.length)?
      gruppe("Straßen-Vorlagen",lays.map(kachelLay).join(""),lays.length,true)+gruppe("Schilder, Fahrzeuge und mehr",objs.map(kachelObj).join(""),objs.length)+gruppe("Szenen",sz.map(kachelSzene).join(""),sz.length,true)
      :`<div class="tb-empty">Nichts gefunden zu „${esc(q)}“. Versuch es mit einer Nummer (z. B. 205) oder einem Wort (z. B. Kreisverkehr).</div>`;
  }else if(DRAW.uiTab==="strassen"){
    const L=layKeys();
    b.innerHTML=`<p class="tv-hinweis">Eine Vorlage füllt das ganze Bild und ersetzt die bisherige Straße. Sie ist danach fest.</p>`+
      gruppe("Straßen-Vorlagen",L.map(kachelLay).join(""),L.length,true)+
      zuletztFuer(BAUTEILE.concat(MARKIERUNGEN,UMGEBUNG))+
      gruppe("Bauteile zum Zusammensetzen",BAUTEILE.map(t=>OBJ_BY_TYPE[t]).filter(Boolean).map(kachelObj).join(""))+
      gruppe("Markierungen",MARKIERUNGEN.map(t=>OBJ_BY_TYPE[t]).filter(Boolean).map(kachelObj).join(""))+
      gruppe("Umgebung",UMGEBUNG.map(t=>OBJ_BY_TYPE[t]).filter(Boolean).map(kachelObj).join(""));
  }else if(DRAW.uiTab==="schilder"){
    const alle=SCHILD_GRUPPEN.reduce((a,g)=>a.concat(g.typen),[]);
    b.innerHTML=zuletztFuer(alle)+SCHILD_GRUPPEN.map(g=>{const it=g.typen.map(t=>OBJ_BY_TYPE[t]).filter(Boolean);return gruppe(g.label,it.map(kachelObj).join(""),it.length+(g.key==="ampeln"?" Ampeln":" Schilder"));}).join("");
  }else if(DRAW.uiTab==="fahrzeuge"){
    const fz=OBJ.filter(d=>d.cat==="fahrzeuge"),pe=OBJ.filter(d=>d.cat==="personen");
    b.innerHTML=zuletztFuer(fz.concat(pe).map(d=>d.type))+gruppe("Fahrzeuge",fz.map(kachelObj).join(""),fz.length)+gruppe("Personen",pe.map(kachelObj).join(""),pe.length);
  }else if(DRAW.uiTab==="szenen"){
    const neu=Object.keys(PRESETS).filter(k=>PRESETS[k].lay),alt=Object.keys(PRESETS).filter(k=>!PRESETS[k].lay);
    b.innerHTML=`<p class="tv-hinweis">Eine Szene ersetzt die ganze Tafel und bringt passende Schilder und Autos mit. „Rückgängig“ holt den alten Stand zurück.</p>`+
      gruppe("Szenen mit neuen Straßen",neu.map(kachelSzene).join(""),neu.length,true)+gruppe("Weitere Szenen",alt.map(kachelSzene).join(""),alt.length,true);
  }else{ renderMehr(b); return; }
  bindKacheln(b);
}
function bindKacheln(b){
  b.querySelectorAll("[data-obj]").forEach(k=>{k.addEventListener("click",()=>{if(k._gezogen){k._gezogen=false;return;}placeObject(k.dataset.obj);});ziehbar(k);});
  b.querySelectorAll("[data-lay]").forEach(k=>k.addEventListener("click",()=>placeLayout(k.dataset.lay)));
  b.querySelectorAll("[data-preset]").forEach(k=>k.addEventListener("click",()=>placePreset(k.dataset.preset)));
}
/* Ziehen aus der Leiste auf die Tafel (nur breite Leiste; senkrecht wird weiter gescrollt) */
function ziehbar(k){
  let sx=0,sy=0,an=false,geist=null,pid=null;
  k.addEventListener("pointerdown",e=>{if(tvSchmal())return;sx=e.clientX;sy=e.clientY;an=false;pid=e.pointerId;try{k.setPointerCapture(e.pointerId);}catch(_){}});
  k.addEventListener("pointermove",e=>{if(pid!==e.pointerId)return;const dx=e.clientX-sx,dy=e.clientY-sy;
    if(!an){if(Math.abs(dx)>14&&Math.abs(dx)>Math.abs(dy)*1.3){an=true;
        const img=k.querySelector("img");geist=document.createElement("div");geist.className="tv-geist";if(img)geist.appendChild(img.cloneNode());document.body.appendChild(geist);}else return;}
    geist.style.left=e.clientX+"px";geist.style.top=e.clientY+"px";e.preventDefault();});
  const ende=e=>{if(pid!==e.pointerId)return;pid=null;if(!an)return;an=false;if(geist){geist.remove();geist=null;}
    k._gezogen=true;setTimeout(()=>{k._gezogen=false;},400);
    const r=_board.getBoundingClientRect(),lr=$("#tafelDrawer").getBoundingClientRect();
    if(e.type==="pointerup"&&e.clientX>=r.left&&e.clientX<Math.min(r.right,lr.left)&&e.clientY>=r.top&&e.clientY<=r.bottom)
      placeObject(k.dataset.obj,[((e.clientX-r.left)-_view.x)/_view.scale,((e.clientY-r.top)-_view.y)/_view.scale]);};
  k.addEventListener("pointerup",ende);k.addEventListener("pointercancel",ende);
}
function stiftHTML(){
  const TOOLS=[["pen","Stift"],["arrow","Pfeil"],["text","Text"],["mass","Maßband"]];
  return `<div class="pp-lab">Werkzeug</div><div class="pp-tools">${TOOLS.map(([k,l])=>`<button class="tl-btn${DRAW.tool===k?' on':''}" data-tool="${k}">${l}</button>`).join("")}</div>
    <div class="pp-lab" style="margin-top:14px;">Farbe</div><div class="pp-row">${PEN_COLORS.map(c=>`<button class="sw${DRAW.color===c?' on':''}" data-col="${c}" style="background:${c}" aria-label="Farbe ${c}"></button>`).join("")}</div>
    <div class="pp-lab" style="margin-top:14px;">Stärke</div><div class="pp-row pp-w">${PEN_WIDTHS.map(w=>`<button class="ws${DRAW.width===w?' on':''}" data-w="${w}" aria-label="Stärke ${w}"><span style="width:${w+4}px;height:${w+4}px"></span></button>`).join("")}</div>`;}
function bindStift(el,neu){
  el.querySelectorAll(".tl-btn").forEach(t=>t.addEventListener("click",()=>{DRAW.tool=t.dataset.tool;DRAW.selId=null;DRAW.orderMode=false;setActiveTool();neu();render();
    toast(t.dataset.tool==="text"?"Tippe auf die Stelle für den Text":(t.dataset.tool==="mass"?"Strecke ziehen, Länge in Metern":(t.dataset.tool==="arrow"?"Pfeil ziehen":"Stift")));}));
  el.querySelectorAll(".sw").forEach(s=>s.addEventListener("click",()=>{DRAW.color=s.dataset.col;if(DRAW.tool!=="arrow"&&DRAW.tool!=="text"&&DRAW.tool!=="mass")DRAW.tool="pen";setActiveTool();neu();}));
  el.querySelectorAll(".ws").forEach(s=>s.addEventListener("click",()=>{DRAW.width=+s.dataset.w;if(DRAW.tool!=="arrow"&&DRAW.tool!=="text"&&DRAW.tool!=="mass")DRAW.tool="pen";setActiveTool();neu();}));
}
function stiftPop(auf){const p=$("#tvStiftPop");if(!p)return;if(auf==null)auf=p.hidden;p.hidden=!auf;if(auf){p.innerHTML=stiftHTML();bindStift(p,()=>stiftPop(true));}}
function renderMehr(b){
  if(DRAW.loadView){
    b.innerHTML=`<div class="td-sub-head"><button class="td-back" id="loadBack" aria-label="Zurück">${tvIcon("zurueck")}</button><div class="td-sub-title">Gespeicherte Tafelbilder</div></div><div id="loadList"></div>`;
    $("#loadBack").addEventListener("click",()=>{DRAW.loadView=false;renderDrawerBody();});renderLoadList();return;}
  if(DRAW.sharedView){
    b.innerHTML=`<div class="td-sub-head"><button class="td-back" id="sharedBack" aria-label="Zurück">${tvIcon("zurueck")}</button><div class="td-sub-title">Fahrschulweite Bibliothek</div></div><div id="sharedList"><div class="tb-empty">Lade …</div></div>`;
    $("#sharedBack").addEventListener("click",()=>{DRAW.sharedView=false;renderDrawerBody();});renderSharedBoardList();return;}
  const k=(id,txt,on,extra)=>`<button class="more-btn${on?' on':''}${extra||""}" id="${id}">${txt}</button>`;
  b.innerHTML=`<div class="tv-gruppe"><span>Stift</span></div><div class="tv-stift-inline" id="tvStiftInline">${stiftHTML()}</div>
    <div class="tv-gruppe"><span>Unterricht</span></div><div class="more-list">${k("mLern","🚗 Lernszenen (Autobahn &amp; mehr)")}${k("mQuiz","🎯 Lernzielkontrolle (Quiz)")}</div>
    <div class="tv-gruppe"><span>Film</span></div><div class="more-list">${k("mAnim","🎬 Aufnahme"+(DRAW.film?" (fertig)":""),DRAW.filmBar)}${k("mFilme","🎞 Meine Filme"+((DB.films||[]).length?" ("+(DB.films||[]).length+")":""))}</div>
    <div class="tv-gruppe"><span>Ansicht</span></div><div class="more-list">${k("mReihen","Reihenfolge 1·2·3",DRAW.orderMode)}${k("mNight","Tag / Nacht",DRAW.night)}</div>
    <div class="tv-gruppe"><span>Tafelbild</span></div><div class="more-list">${k("mSave","Tafelbild speichern")}${k("mLoad","Tafelbild laden")}${k("mSharedLib","🏫 Fahrschulweite Bibliothek")}${k("mExport","Als Bild exportieren")}${k("mShare","Teilen (WhatsApp etc.)")}${k("mClear","Tafel leeren",false," more-danger")}</div>`;
  bindStift($("#tvStiftInline"),()=>renderDrawerBody());
  $("#mLern").addEventListener("click",oeffneLernszenen);
  $("#mQuiz").addEventListener("click",()=>window.open("quiz-tafel.html","lernzielkontrolle")); // Live-Quiz: eigenes Fenster
  $("#mAnim").addEventListener("click",()=>{DRAW.filmBar=true;filmBarUI();closeTafelDrawer();renderDrawerBody();toast("Aufnahme bereit · auf ● tippen");});
  $("#mFilme").addEventListener("click",openFilmListe);
  $("#mReihen").addEventListener("click",()=>{DRAW.orderMode=!DRAW.orderMode;DRAW.tool="select";DRAW.selId=null;setActiveTool();render();closeTafelDrawer();renderDrawerBody();toast(DRAW.orderMode?"Reihenfolge-Modus an – Autos antippen":"Reihenfolge-Modus aus");});
  $("#mNight").addEventListener("click",()=>{DRAW.night=!DRAW.night;render();persistBoard();closeTafelDrawer();renderDrawerBody();toast(DRAW.night?"Nacht-Modus":"Tag-Modus");});
  $("#mSave").addEventListener("click",()=>{saveBoard();closeTafelDrawer();});
  $("#mLoad").addEventListener("click",()=>{DRAW.loadView=true;renderDrawerBody();});
  $("#mSharedLib").addEventListener("click",()=>{DRAW.sharedView=true;renderDrawerBody();});
  $("#mExport").addEventListener("click",()=>{exportBoard();closeTafelDrawer();});
  $("#mShare").addEventListener("click",()=>{closeTafelDrawer();openShareBoardSheet();});
  $("#mClear").addEventListener("click",()=>{clearBoard();closeTafelDrawer();});
}
function renderLoadList(){
  const g=$("#loadList");if(!g)return;const bs=DB.boards||[];
  g.innerHTML=bs.length?bs.map(b=>`<div class="tb-load-row"><button class="tb-load" data-load="${b.id}"><span class="tb-name">${esc(b.name)}</span><span class="tb-date">${esc(b.ts||"")}</span></button><button class="tb-del ic ic-rot" data-del="${b.id}" aria-label="Löschen">${ICN.trash}</button></div>`).join(""):`<div class="tb-empty">Noch keine Tafelbilder gespeichert.</div>`;
  g.querySelectorAll(".tb-load").forEach(b=>b.addEventListener("click",()=>loadBoard(+b.dataset.load)));
  g.querySelectorAll(".tb-del").forEach(b=>b.addEventListener("click",()=>deleteBoard(+b.dataset.del)));
}
/* Öffnen/Schließen der Leiste. closeTafelDrawer = „nach einer Aktion“: schließt nur das Handy-Blatt,
   am Tablet bleibt die Leiste offen (sie verdeckt die Mitte nicht). leisteZu() schließt immer. */
function openTafelDrawer(tab){DRAW.drawerOpen=true;if(tab&&tab!==DRAW.uiTab){DRAW.uiTab=tab;DRAW.suche="";}DRAW.loadView=false;DRAW.sharedView=false;stiftPop(false);updateDrawerUI();merkeLeiste();}
function leisteZu(){DRAW.drawerOpen=false;updateDrawerUI();merkeLeiste();}
function closeTafelDrawer(){if(tvSchmal()&&DRAW.drawerOpen)leisteZu();}
function toggleTafelDrawer(tab){if(DRAW.drawerOpen&&(!tab||DRAW.uiTab===tab))leisteZu();else openTafelDrawer(tab);}
function merkeLeiste(){if(tvSchmal())return;try{localStorage.setItem("serband-tafel-leiste",DRAW.drawerOpen?"1":"0");}catch(e){}}
function updateDrawerUI(){
  const d=$("#tafelDrawer");if(d)d.classList.toggle("open",!!DRAW.drawerOpen);
  const w=$("#tvWrap");if(w){w.classList.toggle("tv-leiste-auf",!!DRAW.drawerOpen);}
  const h=$("#tvLeisteKnopf");if(h){h.classList.toggle("on",!!DRAW.drawerOpen);h.setAttribute("aria-expanded",DRAW.drawerOpen?"true":"false");}
  document.querySelectorAll("#tdTabs .td-tab").forEach(t=>{const an=t.dataset.tab===DRAW.uiTab&&!(DRAW.suche||"").trim();t.classList.toggle("on",an);t.setAttribute("aria-selected",an?"true":"false");});
  const s=$("#tvSuche");if(s&&s.value!==(DRAW.suche||""))s.value=DRAW.suche||"";
  renderDrawerBody();updateObjCtrl();
}
function renderObjGrid(){renderDrawerBody();} // alter Name, wird noch von placeObject gerufen
/* ---- Objekt-Bereich: am Tablet unten in der offenen Leiste, sonst als Leiste oben auf der Tafel ---- */
function objKurz(o){const d=objDef(o.type)||{};const k=d.kind;return k==="vehicle"?"Fahrzeug":k==="sign"?"Schild":k==="light"?"Ampel":k==="person"?"Person":(k==="band"||k==="road"||k==="road_v"||k==="flaeche")?"Straße":k==="marking"||k==="marker"?"Markierung":"Objekt";}
function hatEigenschaften(o){const d=objDef(o.type);return !!d&&(d.kind==="vehicle"||d.kind==="band"||!!AMPEL_LAMPEN[o.type]);}
function updateObjCtrl(){
  const m=sel(),docked=!!m&&leisteOffen()&&!tvSchmal();
  const fl=$("#objCtrl"),ins=$("#tvInsp");
  if(fl){fl.hidden=!m||docked;fl.innerHTML=m&&!docked?objHTML(m,false):"";
    // Leiste dort, wo sie das gewählte Objekt nicht verdeckt: Objekt oben → Leiste unten, sonst oben
    const unten=!!m&&!docked&&(m.y*_view.scale+_view.y)<_H*0.45;fl.classList.toggle("tv-bar-unten",unten);
    const w=$("#tvWrap");if(w)w.classList.toggle("tv-bar-unten-an",unten&&!fl.hidden);}
  if(ins){ins.hidden=!docked;ins.innerHTML=docked?objHTML(m,true):"";}
  [fl,ins].forEach(el=>{if(el)el.querySelectorAll("[data-mc]").forEach(b=>b.addEventListener("click",()=>transformSel(b.dataset.mc)));});
}
function objHTML(m,gross){
  const d=objDef(m.type)||{label:m.type};const band=istBand(m),flaeche=istFlaeche(m),fest=istRoadArt(m);
  const grad=Math.round(((((m.rot||0)*180/Math.PI)%360)+360)%360),proz=Math.round((m.scale||1)*100);
  const img=d.svg?`<img src="data:image/svg+xml;utf8,${encodeURIComponent(d.svg)}" alt="">`:(flaeche&&window.TafelStrassen?`<img src="${TafelStrassen.vorschau(m.type.slice(4),60,40)}" alt="">`:"");
  const props=hatEigenschaften(m)?(band?"Straße einstellen":AMPEL_LAMPEN[m.type]?"Ampelphase":"Lichter und Blinker"):"";
  const kb=(mc,ic,txt,cls)=>`<button class="tv-ok-knopf${cls?" "+cls:""}" data-mc="${mc}" aria-label="${txt}" title="${txt}">${tvIcon(ic)}${gross?`<span>${txt}</span>`:""}</button>`;
  if(!gross){ // kompakte Leiste auf der Tafel
    return `${!band?kb("rotL","drehenL","15° nach links")+kb("rot","drehen","90° drehen"):""}${!band&&!flaeche?kb("kl","kleiner","Kleiner")+kb("gr","groesser","Größer"):""}
      ${!fest?kb("dup","dupl","Duplizieren"):""}${kb("vor","vorn","Nach vorn")}${kb("hin","hinten","Nach hinten")}${props?kb("props","regler",props):""}
      ${kb("del","loeschen","Löschen","tv-weg")}<button class="tv-fertig mc-done" data-mc="done">${tvIcon("fertig")}<span>Fertig</span></button>`;}
  return `<div class="tv-insp-kopf"><span class="tv-mini">${img}</span><div><b>${esc(nameNummer(d)[0])}</b><small>${objKurz(m)} · auf der Tafel gewählt</small></div><button class="tv-fertig mc-done" data-mc="done">Fertig</button></div>
    ${!band?`<div class="tv-zeile"><label>Drehen</label><div class="tv-stepper"><button data-mc="rotL" aria-label="15° nach links">${tvIcon("drehenL")}</button><span>${grad}°</span><button data-mc="rotR" aria-label="15° nach rechts">${tvIcon("drehen")}</button></div><button class="tv-90" data-mc="rot" aria-label="90° drehen">90°</button></div>`:""}
    ${!band&&!flaeche?`<div class="tv-zeile"><label>Größe</label><div class="tv-stepper"><button data-mc="kl" aria-label="Kleiner">${tvIcon("kleiner")}</button><span>${proz} %</span><button data-mc="gr" aria-label="Größer">${tvIcon("groesser")}</button></div></div>`:""}
    <div class="tv-zeile">${!fest?kb("dup","dupl","Duplizieren"):""}${kb("del","loeschen","Löschen","tv-weg")}</div>
    <div class="tv-zeile">${kb("vor","vorn","Nach vorn")}${kb("hin","hinten","Nach hinten")}</div>
    ${props?`<div class="tv-zeile">${kb("props","regler",props)}</div>`:""}`;
}
/* ---- Zoom: Finger (zwei), Mausrad, Knöpfe ---- */
function zoomUm(f,sx,sy){
  if(sx==null){const c=sichtMitteBild();sx=c[0];sy=c[1];}
  const wx=(sx-_view.x)/_view.scale,wy=(sy-_view.y)/_view.scale;
  _view.scale=Math.max(1,Math.min(3,_view.scale*f));_view.x=sx-wx*_view.scale;_view.y=sy-wy*_view.scale;clampView();render();}
function updateZoomUI(){const z=$("#tvZoomWert");if(z)z.textContent=Math.round(_view.scale*100)+" %";
  const k=$("#tvZoomKl");if(k)k.disabled=_view.scale<=1.001;const g=$("#tvZoomGr");if(g)g.disabled=_view.scale>=2.999;}
/* Freier Teil der Tafel (ohne offene Leiste), in Bildschirm-Punkten relativ zur Tafel */
function freiBereich(){let w=_W,h=_H;const d=$("#tafelDrawer");
  if(d&&DRAW&&DRAW.drawerOpen){const r=d.getBoundingClientRect(),b=_board.getBoundingClientRect();
    if(tvSchmal())h=Math.max(140,Math.min(_H,r.top-b.top));else w=Math.max(220,Math.min(_W,r.left-b.left));}
  return {w,h};}
function sichtMitteBild(){const f=freiBereich();return [f.w/2,f.h/2];}
function sichtMitte(){const c=sichtMitteBild();return [(c[0]-_view.x)/_view.scale,(c[1]-_view.y)/_view.scale];}
/* ---- Schloss „Straße bearbeiten“ ---- */
function updateSchloss(){const s=$("#tvSchloss");if(!s)return;const da=DRAW.objects.some(o=>o.fest);s.hidden=!da;
  s.classList.toggle("on",!!DRAW.strassenFrei);s.setAttribute("aria-pressed",DRAW.strassenFrei?"true":"false");
  s.innerHTML=DRAW.strassenFrei?`${tvIcon("schlossAuf")}<span>Straße fertig</span>`:`${tvIcon("schlossZu")}<span>Straße bearbeiten</span>`;}
function schlossUmschalten(){DRAW.strassenFrei=!DRAW.strassenFrei;
  if(!DRAW.strassenFrei){const m=sel();if(m&&m.fest)DRAW.selId=null;}
  updateSchloss();render();toast(DRAW.strassenFrei?"Straße lässt sich jetzt verschieben":"Straße ist wieder fest");}
function setActiveTool(){const s=$("#dbSelect"),p=$("#dbPen"),e=$("#dbErase");
  const an=(el,b)=>{if(el){el.classList.toggle("on",b);el.setAttribute("aria-pressed",b?"true":"false");}};
  an(s,DRAW.tool==="select");an(p,DRAW.tool==="pen"||DRAW.tool==="arrow"||DRAW.tool==="text"||DRAW.tool==="mass");an(e,DRAW.tool==="erase");
  const pk=$("#tvStiftFarbe");if(pk)pk.style.background=DRAW.color;}
function updateTitel(){const t=$("#tvUnter");if(t)t.textContent=DRAW.titel||"Freie Tafel";}
function bindDraw(){
  $("#drawBack").addEventListener("click",()=>{
    if(DRAW.recAn)filmRecStop();
    if(DRAW.film&&!confirm("Die Aufnahme ist noch nicht gespeichert. Trotzdem raus?"))return;
    filmStop();filmZurueck();routeHome();});
  _board.addEventListener("pointerdown",onDown);
  _board.addEventListener("pointermove",onMove);
  _board.addEventListener("pointerup",onUp);
  _board.addEventListener("pointercancel",onUp);
  _board.addEventListener("wheel",e=>{e.preventDefault();const r=_board.getBoundingClientRect();zoomUm(Math.exp(-e.deltaY*0.0015),e.clientX-r.left,e.clientY-r.top);},{passive:false});
  $("#dbSelect").addEventListener("click",()=>{DRAW.tool="select";DRAW.orderMode=false;setActiveTool();stiftPop(false);render();});
  $("#dbPen").addEventListener("click",()=>{if(DRAW.tool!=="pen"&&DRAW.tool!=="arrow"&&DRAW.tool!=="text"&&DRAW.tool!=="mass"){DRAW.tool="pen";DRAW.selId=null;setActiveTool();stiftPop(false);render();}else stiftPop();});
  $("#dbErase").addEventListener("click",()=>{stiftPop(false);if(DRAW.tool==="erase"){openEraseSheet();return;}DRAW.tool="erase";DRAW.selId=null;DRAW.orderMode=false;setActiveTool();render();});
  $("#dbUndo").addEventListener("click",undo);
  $("#dbRedo").addEventListener("click",redo);
  $("#fmRec").addEventListener("click",()=>DRAW.recAn?filmRecStop():filmRecStart());
  $("#fmPlay").addEventListener("click",filmPlay);
  $("#fmSave").addEventListener("click",filmSaveNamed);
  $("#fmDel").addEventListener("click",filmDelete);
  $("#fmOff").addEventListener("click",()=>{filmStop();filmZurueck();DRAW.filmBar=false;filmBarUI();});
  $("#tvLeisteKnopf").addEventListener("click",()=>toggleTafelDrawer());
  $("#tdClose").addEventListener("click",leisteZu);
  $("#tvGriff").addEventListener("click",leisteZu);
  $("#tvSchloss").addEventListener("click",schlossUmschalten);
  $("#tvZoomKl").addEventListener("click",()=>zoomUm(1/1.25));
  $("#tvZoomGr").addEventListener("click",()=>zoomUm(1.25));
  const su=$("#tvSuche");
  su.addEventListener("input",()=>{DRAW.suche=su.value;DRAW.loadView=false;DRAW.sharedView=false;updateDrawerUI();});
  document.querySelectorAll("#tdTabs .td-tab").forEach(t=>t.addEventListener("click",()=>{DRAW.uiTab=t.dataset.tab;DRAW.suche="";DRAW.loadView=false;DRAW.sharedView=false;updateDrawerUI();const b=$("#tdBody");if(b)b.scrollTop=0;}));
  if(!_drawResize){_drawResize=true;window.addEventListener("resize",()=>{clearTimeout(_board._rt);_board._rt=setTimeout(()=>{const b=document.querySelector("#board");if(!b)return;_board=b;fitCanvas();updateObjCtrl();render();},180);});}
}
