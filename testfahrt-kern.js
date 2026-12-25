/* Prüfungstestfahrt – Kern (nur reine Funktionen und Bilder, ohne App). Wird von testfahrt.js benutzt und in scripts/pruefungstestfahrt-test.mjs geprüft.
   Nicht zu verwechseln mit der B197-Testfahrt. Kein GPS, kein Ort. */
(function (g) {
  "use strict";
  const TK = {};
  // Vorgabe, bis der Server seine Regel schickt (pruefungs_testfahrt_regeln). Minuten: gesamt, davon reine Fahrzeit.
  TK.REGELN = { B: { gesamt: 50, fahrzeit: 25 }, BE: { gesamt: 50, fahrzeit: 25 } };
  TK.klasse = (form) => ({ B: "B", B197: "B", Automatik: "B", BE: "BE" })[form || "B"] || null;
  TK.regel = (regeln, klasse) => { const r = (regeln && regeln[klasse]) || TK.REGELN[klasse]; return r && r.gesamt > 0 && r.fahrzeit > 0 ? r : TK.REGELN[klasse] || null; };

  /* Die fünf Bereiche der praktischen Prüfung, dazu Lob und Eingriff */
  TK.FELDER = [["beo", "Beobachtung"], ["pos", "Position"], ["tem", "Tempo"], ["ver", "Verständigung"], ["bed", "Bedienung"], ["gut", "Gut gemacht"], ["stop", "Eingriff"]];
  const NAME = Object.fromEntries(TK.FELDER);
  TK.name = (k) => NAME[k] || "";
  TK.istFehler = (k) => k !== "gut" && k !== "stop" && !!NAME[k];

  // Bilder: Mitte 0/0, Größe etwa 100 × 100.
  // Die sieben Bewertungen sind weich gerundete Flächen mit heller Zeichnung: mit Verkehrszeichen nicht zu verwechseln.
  const FLAECHE = (farbe, innen) => `<rect x="-47" y="-47" width="94" height="94" rx="30" fill="#fff"/><rect x="-44" y="-44" width="88" height="88" rx="27" fill="${farbe}"/><g fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">${innen}</g>`;
  const GRAU = "#353D49";
  const Z = {
    beo: FLAECHE(GRAU, '<path d="M-31 0Q-16-19 0-19T31 0Q16 19 0 19T-31 0Z"/><circle r="9.5"/><circle r="3" fill="#fff" stroke="none"/>'),
    pos: FLAECHE(GRAU, '<path d="M-27-29V29M27-29V29"/><rect x="-13" y="-23" width="26" height="46" rx="9"/><path d="M-7-9Q0-13 7-9M-7 13H7"/>'),
    tem: FLAECHE(GRAU, '<path d="M-24.2 22A31 31 0 1 1 24.2 22"/><path d="M-27 2H-21M-18.4-16.4-14.2-12.2M0-24V-18M18.4-16.4 14.2-12.2M27 2H21" stroke-width="3"/><path d="M0 4 10.5-6"/><circle cy="4" r="4.5" fill="#fff" stroke="none"/>'),
    ver: FLAECHE(GRAU, '<path d="M-8-9V-20L-31 0-8 20V9ZM8-9V-20L31 0 8 20V9Z"/>'),
    bed: FLAECHE(GRAU, '<circle r="29"/><circle r="7.5"/><path d="M-28-5Q-17-7-7-2M28-5Q17-7 7-2M0 8V28"/>'),
    gut: FLAECHE("#1E7A45", '<path d="M-23 2-7 18 24-17" stroke-width="8"/>'),
    // Eingriff: offene Hand
    stop: FLAECHE("#B0181F", '<g transform="translate(-2 0)"><path d="M-11.5 6V-18M-1.5 5V-25M8.5 5V-22M18.5 8V-13M-10 17-23 4" stroke-width="7.4"/><path d="M-15.2 4H22.2V12C22.2 23 15 30 4 30C-5 30-9 26-15.2 18Z" fill="#fff" stroke="none"/></g>'),
  };
  const TEIL = (inhalt, x, y, groesse) => `<g transform="translate(${x} ${y}) scale(${groesse / 100})">${inhalt}</g>`;
  const SVG = (inhalt) => `<svg viewBox="-54 -54 108 108" aria-hidden="true" focusable="false">${inhalt}</svg>`;
  TK.schildTeil = (k, x, y, groesse) => TEIL(Z[k] || "", x, y, groesse);
  TK.schild = (k) => SVG(Z[k] || "");

  /* Stellen: Verkehrssituationen. Echte Schilder aus dem Katalog (schilder/kat), fehlende selbst gezeichnet.
     Was kein Schild ist (abbiegen, Fahrstreifen, merken), steht auf einer weißen Karte mit dünnem Rand. Codes nur erweitern, nie umbenennen. */
  const FOTO = (datei, b, h) => `<image href="schilder/kat/${datei}.webp" x="${-b / 2}" y="${-h / 2}" width="${b}" height="${h}" preserveAspectRatio="xMidYMid meet"/>`;
  const DREIECK = (innen) => `<path d="M0-45 49 40H-49Z" fill="#111" stroke="#111" stroke-width="10" stroke-linejoin="round"/><path d="M0-45 49 40H-49Z" fill="#fff" stroke="#fff" stroke-width="8" stroke-linejoin="round"/><path d="M0-44 48 39.5H-48Z" fill="#C4161C" stroke="#C4161C" stroke-width="4" stroke-linejoin="round"/><path d="M0-23 30 29H-30Z" fill="#fff"/>${innen}`;
  const KARTE = (innen) => `<rect x="-45" y="-45" width="90" height="90" rx="18" fill="#fff" stroke="#353D49" stroke-width="2.5"/><g fill="none" stroke="#24242A" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">${innen}</g>`;
  const ORTE = [
    ["rechts_vor_links", "Rechts vor links", DREIECK('<path d="M-11 4 11 25M11 4-11 25" fill="none" stroke="#111" stroke-width="7"/>')],
    ["stopp", "STOP-Schild", FOTO("z206", 100, 100), "z206"],
    ["vorfahrt_achten", "Vorfahrt gewähren", FOTO("z205", 104, 92), "z205"],
    ["anlieger_frei", "Anlieger frei", FOTO("z1020-30", 106, 59), "z1020-30"],
    ["einbahnstrasse", "Einbahnstraße", FOTO("z220-20", 108, 42), "z220-20"],
    ["merken", "Hier merken", KARTE('<path d="M-15-25H15V26L0 13-15 26Z"/>')],
    ["vorfahrtstrasse", "Vorfahrtstraße", FOTO("z306", 104, 104), "z306"],
    ["kreisverkehr", "Kreisverkehr", FOTO("z215", 100, 100), "z215"],
    ["ampel", "Ampel", DREIECK('<rect x="-7" y="-8" width="14" height="35" rx="4" fill="#111"/><circle cy="-1" r="3.8" fill="#E03A2F"/><circle cy="9.5" r="3.8" fill="#F2B705"/><circle cy="20" r="3.8" fill="#2E9D52"/>')],
    ["zebrastreifen", "Zebrastreifen", FOTO("z350-10", 100, 100), "z350-10"],
    ["tempo30", "Tempo 30", '<circle r="49" fill="#fff" stroke="#111" stroke-width="1"/><circle r="47" fill="#C4161C"/><circle r="36" fill="#fff"/><text y="15" text-anchor="middle" class="tf-zahl" font-size="43" fill="#111">30</text>'],
    ["spielstrasse", "Spielstraße", FOTO("z325p1", 108, 72), "z325p1"],
    ["fahrradstrasse", "Fahrradstraße", FOTO("z244p1", 100, 100), "z244p1"],
    ["engstelle", "Engstelle", DREIECK('<path d="M-14 26V19L-6 8V-4M14 26V19L6 8V-4" fill="none" stroke="#111" stroke-width="4.5"/>')],
    ["bahnuebergang", "Bahnübergang", FOTO("z201-50", 70, 106), "z201-50"],
    ["abbiegen_links", "Links abbiegen", KARTE('<path d="M16 27V0Q16-12 4-12H-18M-8-23-19-12-8-1"/>')],
    ["fahrstreifenwechsel", "Fahrstreifenwechsel", KARTE('<path d="M0-28V28" stroke-width="3" stroke-dasharray="8 8"/><path d="M19 27V18C19 2-17 2-17-14V-24M-26-16-17-26-8-16"/>')],
    ["einparken", "Einparken", '<rect x="-47" y="-47" width="94" height="94" rx="9" fill="#fff" stroke="#111" stroke-width="1"/><rect x="-43" y="-43" width="86" height="86" rx="6" fill="#0E84C9"/><path d="M-15 27V-27H4C17-27 24-20 24-10S17 8 4 8H-15" fill="none" stroke="#fff" stroke-width="12"/>'],
  ];
  const ORT_BILD = Object.fromEntries(ORTE.map((x) => [x[0], x[2]])), ORT_NAME = Object.fromEntries(ORTE.map((x) => [x[0], x[1]]));
  TK.ORTE = ORTE.map(([o, name, inhalt, datei]) => Object.assign({ o, name }, datei ? { bild: `schilder/kat/${datei}.webp` } : { svg: SVG(inhalt) }));
  TK.TASTEN = ["rechts_vor_links", "stopp", "vorfahrt_achten", "anlieger_frei", "einbahnstrasse", "merken"];
  TK.istOrt = (x) => !!x && x.k === "ort";
  TK.ortName = (o) => (Object.prototype.hasOwnProperty.call(ORT_NAME, o) ? ORT_NAME[o] : "Stelle");
  TK.titel = (x) => (TK.istOrt(x) ? TK.ortName(x.o) : TK.name(x && x.k));
  const inhaltVon = (x) => (TK.istOrt(x) ? (Object.prototype.hasOwnProperty.call(ORT_BILD, x.o) ? ORT_BILD[x.o] : ORT_BILD.merken) : Z[x && x.k] || "");
  TK.bild = (x) => SVG(inhaltVon(x));
  TK.bildTeil = (x, X, Y, groesse) => TEIL(inhaltVon(x), X, Y, groesse);

  /* Stellen und ihre Einträge. Ein Bezug z zählt nur, wenn es die Stelle in derselben Liste gibt und sie nicht später liegt. */
  const NR_MAX = 300;
  const istNr = (n) => Number.isInteger(n) && n >= 1 && n <= NR_MAX;
  const stellenVon = (liste) => { const m = new Map(); (liste || []).forEach((x) => { if (TK.istOrt(x) && istNr(x.n) && !m.has(x.n)) m.set(x.n, x); }); return m; };
  TK.gruppen = (liste) => {
    const nach = (liste || []).map((x, i) => ({ x, i })).sort((a, b) => a.x.s - b.x.s || a.i - b.i), stellen = stellenVon(liste), je = new Map(), gruppen = [];
    nach.forEach(({ x, i }) => { if (!TK.istOrt(x)) return; const g2 = { ort: x, i, teile: [] }; if (stellen.get(x.n) === x) je.set(x.n, g2); gruppen.push(g2); });
    nach.forEach(({ x, i }) => {
      if (TK.istOrt(x)) return;
      const g2 = je.get(x.z);
      if (g2 && g2.ort.s <= x.s) g2.teile.push({ x, i }); else gruppen.push({ ort: null, i: null, teile: [{ x, i }] });
    });
    const zeit = (g2) => (g2.ort ? g2.ort.s : g2.teile[0].x.s), platz = (g2) => (g2.ort ? g2.i : g2.teile[0].i);
    return gruppen.sort((a, b) => zeit(a) - zeit(b) || platz(a) - platz(b));
  };
  // Vorrang: Eingriff vor Fehler vor „sicher“. Ohne Eintrag bleibt die Stelle offen (weder Fehler noch Erfolg).
  const standVon = (teile) => (teile.some((t) => t.x.k === "stop") ? "eingriff" : teile.some((t) => TK.istFehler(t.x.k)) ? "fehler" : teile.some((t) => t.x.k === "gut") ? "sicher" : "offen");
  TK.standOrt = (liste, n) => { const g2 = TK.gruppen(liste).find((y) => y.ort && y.ort.n === n); return g2 ? standVon(g2.teile) : "offen"; };
  TK.ortsZahlen = (liste) => {
    const z = { orte: 0, sicher: 0, fehler: 0, eingriff: 0, offen: 0 };
    TK.gruppen(liste).forEach((g2) => { if (g2.ort) { z.orte++; z[standVon(g2.teile)]++; } });
    return z;
  };
  TK.ortsText = (liste) => {
    const z = TK.ortsZahlen(liste); if (!z.orte) return "";
    const t = [[z.sicher, "sicher"], [z.fehler, "mit Fehler"], [z.eingriff, "mit Eingriff"], [z.offen, "nicht bewertet"]].filter((x) => x[0]).map((x) => x[0] + " " + x[1]);
    return z.orte + (z.orte === 1 ? " Stelle: " : " Stellen: ") + t.join(", ");
  };
  // Nummer der nächsten Stelle: über allen vorhandenen. Ist oben (300) kein Platz mehr, die kleinste freie.
  TK.naechsteNr = (liste) => {
    const m = stellenVon(liste); let n = Math.max(0, ...m.keys()) + 1;
    if (n > NR_MAX) for (n = 1; n < NR_MAX && m.has(n); n++);
    return n;
  };
  TK.BEZUG_S = 15;
  TK.bezug = (liste, s) => {
    let l = null;
    stellenVon(liste).forEach((x) => { if (x.s <= s && (!l || x.s >= l.s)) l = x; });
    return l && s - l.s <= TK.BEZUG_S ? l.n : null;
  };
  const ohneZ = (x) => { const y = Object.assign({}, x); delete y.z; return y; };
  TK.loeschen = (liste, i) => {
    const weg = (liste || [])[i], neu = (liste || []).filter((x, j) => j !== i);
    return TK.istOrt(weg) && !stellenVon(neu).has(weg.n) ? neu.map((x) => (!TK.istOrt(x) && x.z === weg.n ? ohneZ(x) : x)) : neu;
  };
  TK.umhaengen = (liste, i, n) => {
    const neu = (liste || []).slice(), x = neu[i];
    if (!x || TK.istOrt(x)) return neu;
    if (n === null) neu[i] = ohneZ(x);
    else { const ziel = stellenVon(neu).get(n); if (ziel && ziel.s <= x.s) neu[i] = Object.assign({}, x, { z: n }); }
    return neu;
  };
  // Zum Senden: nur erlaubte Felder, genau wie der Server sie prüft. null = Eintrag ist unbrauchbar.
  TK.sauber = (x, max) => {
    if (!x || (x.k !== "ort" && !NAME[x.k])) return null;
    const y = { s: Math.max(0, Math.min(Math.floor(Number(x.s) || 0), Math.floor(max))), k: x.k };
    if (TK.istOrt(x)) return istNr(x.n) && Object.prototype.hasOwnProperty.call(ORT_NAME, x.o) ? Object.assign(y, { o: x.o, n: x.n }) : null;
    if (x.e && TK.istFehler(x.k)) y.e = true;
    if (istNr(x.z)) y.z = x.z;
    return y;
  };
  TK.sauberListe = (liste, max) => {
    const sauber = (liste || []).map((x) => TK.sauber(x, max)).filter(Boolean), stellen = new Map();
    const aus = sauber.filter((y) => { if (!TK.istOrt(y)) return true; if (stellen.has(y.n)) return false; stellen.set(y.n, y.s); return true; });
    return aus.map((y) => (y.z && !(stellen.has(y.z) && stellen.get(y.z) <= y.s) ? ohneZ(y) : y));
  };

  /* Zeit */
  TK.gefahren = (o, jetzt) => Math.min(14400, Math.max(0, Math.floor((o.gefahren || 0) + (o.seit ? (jetzt - o.seit) / 1000 : 0))));
  TK.uhr = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  TK.minuten = (s) => { const m = Math.floor(s / 60); return m + (m === 1 ? " Minute" : " Minuten"); };
  // War die App während der Fahrt aus (Anruf, Bildschirm gesperrt, Absturz)? Sekunden seit dem letzten Lebenszeichen, ab 15 Minuten; darunter 0.
  // Ob in der Zeit gefahren wurde, weiß nur der Fahrlehrer: die App fragt (testfahrt.js) und rechnet mit nachAusfall weiter.
  TK.ausfall = (o, jetzt) => { const s = o.phase !== "pause" && o.seit && o.zuletzt ? Math.floor((jetzt - o.zuletzt) / 1000) : 0; return s >= 900 ? s : 0; };
  // gefahren = true: die Zeit zählt mit. false: sie war Pause, die Uhr läuft ab jetzt weiter. Nach 4 Stunden ist die Fahrt vorbei.
  TK.nachAusfall = (o, jetzt, gefahren) => {
    const alt = TK.ausfall(o, jetzt) > 14400;
    if (alt) return Object.assign({}, o, { gefahren: TK.gefahren(o, o.zuletzt), seit: null, ende: new Date(o.zuletzt).toISOString(), phase: "auswertung" });
    if (gefahren) return Object.assign({}, o, { zuletzt: jetzt });
    return Object.assign({}, o, { gefahren: TK.gefahren(o, o.zuletzt), seit: jetzt, zuletzt: jetzt });
  };
  TK.DAUER_MAX = 14400;
  // Pause mit Ansage: zählt nicht zur gefahrenen Zeit
  TK.pause = (o, jetzt) => Object.assign({}, o, { phase: "pause", gefahren: TK.gefahren(o, jetzt), seit: null, zuletzt: jetzt });
  TK.weiterAusPause = (o, jetzt) => Object.assign({}, o, { phase: "fahrt", seit: jetzt, zuletzt: jetzt, ende: null });

  /* Zählen */
  TK.zaehlen = (liste) => {
    const z = { leicht: 0, erheblich: 0, gut: 0, stop: 0, je: {} };
    (liste || []).forEach((e) => { if (TK.istOrt(e)) return; if (e.k === "gut") z.gut++; else if (e.k === "stop") z.stop++; else if (e.e) z.erheblich++; else z.leicht++; z.je[e.k] = (z.je[e.k] || 0) + 1; });
    return z;
  };
  TK.zahlenText = (liste) => {
    const z = TK.zaehlen(liste), t = [];
    if (z.leicht) t.push(z.leicht + " leicht"); if (z.erheblich) t.push(z.erheblich + " erheblich"); if (z.stop) t.push(z.stop + (z.stop === 1 ? " Eingriff" : " Eingriffe"));
    if (!t.length) t.push("Keine Fehler"); if (z.gut) t.push(z.gut + " mal gut gemacht");
    return t.join(", ");
  };
  // Bereich mit dem größten Gewicht (erheblich zählt dreifach); bei Gleichstand der, der zuletzt vorkam. Nur ein Hinweis, kein Urteil.
  TK.schwerpunkt = (liste) => {
    const g2 = {}, zuletzt = {};
    (liste || []).forEach((e, i) => { if (TK.istFehler(e.k)) { g2[e.k] = (g2[e.k] || 0) + (e.e ? 3 : 1); zuletzt[e.k] = i; } });
    const k = Object.keys(g2).sort((a, b) => g2[b] - g2[a] || zuletzt[b] - zuletzt[a])[0];
    return k || null;
  };

  /* Straße: Lage der Schilder. Rückgabe [{ k, e, n, t }], t = 0 (Start) bis 1 (Ziel). Zu viele: das Wichtigste bleibt, der Rest steht in „weitere“.
     Eine Stelle ist ein Schild { k: "ort", o, stand, … }; was an ihr hängt, steht nicht noch einmal daneben. */
  TK.STRASSE_MAX = 9;
  TK.stationen = (liste, dauer, max) => {
    max = max || TK.STRASSE_MAX; const d = Math.max(1, dauer || 0);
    const st = [];
    TK.gruppen(liste).forEach((g2) => {
      const x = g2.ort || g2.teile[0].x, t = Math.min(1, Math.max(0, x.s / d));
      if (g2.ort) { st.push({ k: "ort", o: x.o, stand: standVon(g2.teile), e: g2.teile.some((y) => !!y.x.e && TK.istFehler(y.x.k)), n: 1, t, bis: t }); return; }
      const l = st[st.length - 1]; // dasselbe Schild kurz hintereinander: eins mit Zahl
      if (l && l.k === x.k && !!l.e === !!x.e && t - l.bis < 1 / max) { l.n++; l.bis = t; } else st.push({ k: x.k, e: !!x.e, n: 1, t, bis: t });
    });
    const wert = (x) => (x.k === "stop" || x.stand === "eingriff" ? 4 : x.e ? 3 : x.k === "gut" || x.stand === "sicher" ? 1 : x.stand === "offen" ? 0 : 2);
    const bleibt = st.map((x, i) => [wert(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, max).map((x) => x[1]);
    const drauf = st.filter((x, i) => bleibt.includes(i)), weitere = st.filter((x, i) => !bleibt.includes(i)).reduce((n, x) => n + x.n, 0);
    // Mindestabstand: erst nach vorn schieben, dann vom Ziel her zurück
    const ab = Math.min(0.105, 0.84 / Math.max(1, drauf.length - 1)), von = 0.09, bis = 0.93;
    drauf.forEach((x, i) => { x.t = Math.max(von + (bis - von) * x.t, i ? drauf[i - 1].t + ab : von); });
    for (let i = drauf.length - 1; i >= 0; i--) drauf[i].t = Math.min(drauf[i].t, i === drauf.length - 1 ? bis : drauf[i + 1].t - ab);
    return { drauf: drauf.map(({ bis: _, ...x }) => x), weitere };
  };

  /* Straße zeichnen */
  const baum = TK.baum = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#6FA583"/><circle cx="${x - r * 0.25}" cy="${y - r * 0.25}" r="${r * 0.55}" fill="#fff" opacity=".13"/>`;
  const WEG = "M76 560C76 470 310 486 310 400S70 352 70 262 312 236 312 150 196 74 196 74";
  const FAHNE = `<g transform="translate(196 24)"><rect x="-3" width="5" height="50" fill="#111"/><rect x="2" width="44" height="30" fill="#fff" stroke="#111" stroke-width="2"/>${[0, 1, 2, 3].map((i) => [0, 1].map((j) => ((i + j) % 2 ? "" : `<rect x="${2 + i * 11}" y="${j * 15}" width="11" height="15" fill="#111"/>`)).join("")).join("")}</g>`;
  const AUTO = `<g transform="translate(250 87) rotate(-68) scale(.72)"><rect x="-19" y="-36" width="38" height="72" rx="13" fill="#fff" stroke="#111" stroke-width="2.5"/><path d="M-13-14Q0-22 13-14L11-3H-11Z" fill="#2b3a4a"/><path d="M-12 24Q0 29 12 24L10 16H-10Z" fill="#2b3a4a"/><rect x="-14" y="1" width="28" height="11" rx="2.5" fill="#1E8E4E"/><rect x="-15" y="-36" width="8" height="5" rx="2" fill="#FFD100"/><rect x="7" y="-36" width="8" height="5" rx="2" fill="#FFD100"/></g>`;
  // Kleines Zeichen oben rechts am Schild einer Stelle: Hand (Eingriff), Ausrufezeichen (Fehler), Haken (sicher), Strich (nicht bewertet)
  const STAND_ZEICHEN = (stand, erheblich) => {
    const kreis = (farbe, rand, innen) => `<circle r="12.5" fill="${farbe}" stroke="${rand}" stroke-width="2.5"/>${innen}`;
    if (stand === "eingriff") return kreis("#B0181F", "#fff", '<path d="M-3.6 1V-4.6M-.6 0V-6.6M2.4 .5V-5.6M5.2 1.5V-3M-3.8 4.5-6.8 1" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><path d="M-4.8 0H6.4V3C6.4 6.5 4.2 8 1 8S-3 7-4.8 4.5Z" fill="#fff"/>');
    if (stand === "fehler") { const hell = erheblich ? "#fff" : "#24242A"; return kreis(erheblich ? "#C4161C" : "#F2B632", "#fff", `<path d="M0-6V1.5" stroke="${hell}" stroke-width="3.2" stroke-linecap="round"/><circle cy="6.3" r="1.9" fill="${hell}"/>`); }
    if (stand === "sicher") return kreis("#1E7A45", "#fff", '<path d="M-5.5.5-1.5 4.5 6-3.5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>');
    return kreis("#fff", "#8A8F98", '<path d="M-4.5 0H4.5" stroke="#5A5A65" stroke-width="2.6" stroke-linecap="round"/>');
  };
  // Punkte auf dem Weg messen (einmal), auch wenn das Bild gerade nicht zu sehen ist
  let punkte = null;
  function wegPunkt(t) {
    if (!punkte) { const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", WEG); const l = p.getTotalLength(); punkte = Array.from({ length: 101 }, (_, i) => { const q = p.getPointAtLength((l * i) / 100); return [q.x, q.y]; }); }
    const i = Math.min(99, Math.max(1, Math.round(t * 100))), a = punkte[i - 1], b = punkte[i + 1], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { x: punkte[i][0], y: punkte[i][1], nx: (b[1] - a[1]) / n, ny: -(b[0] - a[0]) / n };
  }
  TK.strasse = function (liste, dauer) { // Bild der Auswertung (App und Büro); braucht einen Browser
    const r = TK.stationen(liste, dauer);
    const teile = r.drauf.map((x, i) => {
      const p = wegPunkt(x.t), seite = i % 2 ? -1 : 1, X = Math.min(350, Math.max(36, p.x + p.nx * 24 * seite)), Y = Math.min(566, Math.max(66, p.y + p.ny * 24 * seite)), zahl = x.n > 1 ? x.n : "", punkt = zahl || x.e; // Zahl erst ab 2; ein roter Punkt heißt erheblich
      if (x.k === "ort") return TK.bildTeil(x, X, Y, 52) + `<g transform="translate(${X + 24} ${Y - 23})">${STAND_ZEICHEN(x.stand, x.e)}</g>`;
      return TK.schildTeil(x.k, X, Y, 52) + (punkt ? `<circle cx="${X + 25}" cy="${Y - 24}" r="${zahl ? 15 : 10}" fill="${x.k === "gut" ? "#5BD18E" : x.e || x.k === "stop" ? "#C4161C" : "#F2B632"}" stroke="#fff" stroke-width="3"/><text x="${X + 25}" y="${Y - 17.5}" text-anchor="middle" class="tf-zahl3" font-size="19" fill="${x.e || x.k === "stop" ? "#fff" : "#24242A"}">${zahl}</text>` : "");
    }).join("");
    return `<svg class="tf-strasse" viewBox="0 0 386 600" role="img" aria-label="Strecke mit ${[TK.ortsText(liste), TK.zahlenText(liste)].filter(Boolean).join(". ")}">${baum(34, 402, 18)}${baum(40, 160, 16)}${baum(350, 560, 15)}${baum(216, 328, 14)}${baum(190, 208, 14)}
      <path d="${WEG}" fill="none" stroke="#fff" stroke-width="54" stroke-linecap="round"/><path d="${WEG}" fill="none" stroke="#3A4048" stroke-width="46" stroke-linecap="round"/><path d="${WEG}" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="15 13"/>
      ${AUTO}<circle cx="76" cy="560" r="9" fill="#fff"/>${FAHNE}${teile}</svg>${r.weitere ? `<p class="tf-weitere">Und ${r.weitere} weitere in der Liste</p>` : ""}`;
  };

  /* Was fehlt noch für „Prüfungsreif“? Leere Liste = alles da. */
  TK.fehlt = (o) => {
    const f = [];
    if (o.dauer_s < o.soll.gesamt * 60) f.push(`mindestens ${o.soll.gesamt} Minuten Testfahrt`);
    if (!o.fahrzeit_ok) f.push("Haken bei der Fahrzeit");
    if (!o.fahrten) f.push("Haken bei den Pflichtfahrten");
    if (!o.sigL) f.push("Unterschrift Fahrlehrer"); if (!o.sigS) f.push("Unterschrift Schüler");
    return f;
  };
  // Antwort des Servers: abgelehnt (nochmal senden hilft nicht) oder nur keine Verbindung?
  // „permission denied“ (auch 42501) heißt: Anmeldung gerade abgelaufen. Das ist keine Ablehnung, nach dem Erneuern klappt es.
  TK.abgelehnt = (err) => !!err && !/permission denied/i.test(String(err.message || "")) && ["22023", "42501", "22P02", "23514", "23502", "P0002", "22007"].includes(String(err.code || ""));
  // Abgelehnt, kann sich aber von selbst klären: Schüler noch nicht hochgeladen, Uhr am Handy ging vor
  TK.klaertSich = (err) => !!err && ["P0002", "22007"].includes(String(err.code || ""));

  g.TK = TK;
  if (typeof module !== "undefined" && module.exports) module.exports = TK;
})(typeof window !== "undefined" ? window : globalThis);
