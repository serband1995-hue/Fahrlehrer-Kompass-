/* Prüfungstestfahrt – Kern (nur reine Funktionen und Bilder, ohne App). Wird von testfahrt.js benutzt und in scripts/pruefungstestfahrt-test.mjs geprüft.
   Nicht zu verwechseln mit der B197-Testfahrt. Kein GPS, kein Ort: Das Rechnen mit Orten steht in testfahrt-gps-kern.js (window.TG).
   Ein Feld g an einer Stelle (Ort im Handy) stört hier nicht: TK.sauber streicht es vor dem Senden. */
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
  // Die sieben Bewertungen: dünner Ring mit Linienzeichen in currentColor (weiß auf Asphalt, dunkel auf Weiß und im Druck). Mit Verkehrszeichen nicht zu verwechseln.
  // Grün und Gelb sind so gewählt, dass sie auf Asphalt und auf Weiß mindestens 3 : 1 haben; eine Fläche darf sie mit --tf-gut und --tf-gelb feiner einstellen.
  const GUT = "var(--tf-gut,#2AA05C)", GELB = "var(--tf-gelb,#C07F12)", ROT = "#B3171D";
  const LINIE = (innen, farbe, dick, mal) => `<g fill="none" style="stroke:${farbe}" stroke-width="${dick}" stroke-linecap="round" stroke-linejoin="round" transform="scale(${mal}) translate(-12 -12)">${innen}</g>`;
  const HAND = '<path d="M7.5 13.2V6.3a1.6 1.6 0 0 1 3.2 0V11M10.7 10.7V4.2a1.6 1.6 0 0 1 3.2 0V10.7M13.9 10.7V5.5a1.6 1.6 0 0 1 3.2 0V11.7M17.1 11.2V8.5a1.5 1.5 0 0 1 3 0V14.5a6.9 6.9 0 0 1-6.9 6.9c-2.6 0-4.2-1.1-5.4-2.8L4 13.7a1.55 1.55 0 0 1 2.4-1.95L7.5 13.2"/>';
  const KREIS = (innen, farbe = "currentColor") => `<circle r="49" fill="none" style="stroke:${farbe}" stroke-width="3.2"/>${LINIE(innen, farbe, 1.75, 2.6)}`;
  const ROTKREIS = (dick, mal) => `<circle r="49" fill="${ROT}" stroke="#fff" stroke-width="4"/>${LINIE(HAND, "#fff", dick, mal)}`;
  const Z = {
    beo: KREIS('<path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.9"/>'),
    pos: KREIS('<path d="M3.5 3.5V20.5M20.5 3.5V6.5M20.5 10.5V13.5M20.5 17.5V20.5"/><rect x="8" y="5.5" width="8" height="13" rx="2.8"/><path d="M8.3 10C10.5 9 13.5 9 15.7 10M8.5 15.3H15.5"/>'),
    tem: KREIS('<path d="M5.3 18.5A9 9 0 1 1 18.7 18.5"/><path d="M12 12.7 16 8.6"/><circle cx="12" cy="12.7" r="1.3"/><path d="M5.7 12.5H6.7M7.5 8 8.2 8.7M12 6.2V7.2M17.3 12.5H18.3"/>'),
    ver: KREIS('<path d="M10 9.5V6.3L2.8 12 10 17.7V14.5ZM14 9.5V6.3L21.2 12 14 17.7V14.5Z"/>'),
    bed: KREIS('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12.5" r="2.3"/><path d="M3.3 10.5C7 9.3 8.5 10.3 9.9 11.5M20.7 10.5C17 9.3 15.5 10.3 14.1 11.5M12 14.8V21"/>'),
    gut: KREIS('<path d="M5 12.7 10 17.5 19.5 7"/>', GUT),
    stop: ROTKREIS(1.75, 2.6), // Eingriff: offene Hand
  };
  const TEIL = (inhalt, x, y, groesse) => `<g transform="translate(${x} ${y}) scale(${groesse / 100})">${inhalt}</g>`;
  const SVG = (inhalt) => `<svg viewBox="-54 -54 108 108" aria-hidden="true" focusable="false">${inhalt}</svg>`;
  TK.schildTeil = (k, x, y, groesse) => TEIL(Z[k] || "", x, y, groesse);
  TK.schild = (k) => SVG(Z[k] || "");
  /* Stand einer Stelle, überall dasselbe Zeichen: Haken im Kreis, Raute mit Ausrufezeichen (erheblich: rot gefüllt), Hand, gestrichelter Ring. Form und Farbe zusammen, lesbar ab 18 px. */
  const RAUTE = (fuell, rand, zeichen, r = 46, dick = 8) => `<path d="M0-${r} ${r} 0 0 ${r}-${r} 0Z" fill="${fuell}" style="stroke:${rand}" stroke-width="${dick}" stroke-linejoin="round"/><path d="M0-19V5M0 20V20.5" fill="none" style="stroke:${zeichen}" stroke-width="9" stroke-linecap="round"/>`;
  const STAND = (stand, erheblich) => {
    if (stand === "eingriff") return ROTKREIS(2.2, 2.75);
    if (stand === "fehler") return erheblich ? RAUTE(ROT, "#fff", "#fff", 50, 5) : RAUTE("none", GELB, GELB);
    if (stand === "sicher") return `<g fill="none" style="stroke:${GUT}" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round"><circle r="45"/><path d="M-19 2-5 16 20-12"/></g>`;
    return '<circle r="45" fill="none" stroke="currentColor" stroke-width="8" stroke-dasharray="15.7 12.574" opacity=".72"/>';
  };
  TK.standZeichen = (stand, erheblich) => SVG(STAND(stand, erheblich));

  /* Stellen: Verkehrssituationen. Echte Schilder aus dem Katalog (schilder/kat), fehlende selbst gezeichnet.
     Was kein Schild ist (abbiegen, umkehren, bremsen, Fahrstreifen, merken), steht auf einer weißen Karte mit dünnem Rand. Codes nur erweitern, nie umbenennen. */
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
    ["tempo30", "Tempo 30", '<circle r="49" fill="#fff" stroke="#111" stroke-width="1"/><circle r="47" fill="#C4161C"/><circle r="36" fill="#fff"/><text y="15" text-anchor="middle" class="tf-zahl" font-family="Barlow,Manrope,sans-serif" font-weight="700" font-size="43" fill="#111">30</text>'],
    ["spielstrasse", "Spielstraße", FOTO("z325p1", 108, 72), "z325p1"],
    ["fahrradstrasse", "Fahrradstraße", FOTO("z244p1", 100, 100), "z244p1"],
    ["engstelle", "Engstelle", DREIECK('<path d="M-14 26V19L-6 8V-4M14 26V19L6 8V-4" fill="none" stroke="#111" stroke-width="4.5"/>')],
    ["bahnuebergang", "Bahnübergang", FOTO("z201-50", 70, 106), "z201-50"],
    ["abbiegen_links", "Links abbiegen", KARTE('<path d="M16 27V0Q16-12 4-12H-18M-8-23-19-12-8-1"/>')],
    ["fahrstreifenwechsel", "Fahrstreifenwechsel", KARTE('<path d="M0-28V28" stroke-width="3" stroke-dasharray="8 8"/><path d="M19 27V18C19 2-17 2-17-14V-24M-26-16-17-26-8-16"/>')],
    ["einparken", "Einparken", '<rect x="-47" y="-47" width="94" height="94" rx="9" fill="#fff" stroke="#111" stroke-width="1"/><rect x="-43" y="-43" width="86" height="86" rx="6" fill="#0E84C9"/><path d="M-15 27V-27H4C17-27 24-20 24-10S17 8 4 8H-15" fill="none" stroke="#fff" stroke-width="12"/>'],
    ["abbiegen_rechts", "Rechts abbiegen", KARTE('<path d="M-16 27V0Q-16-12-4-12H18M8-23 19-12 8-1"/>')],
    ["autobahn", "Autobahn", FOTO("z330p1", 100, 100), "z330p1"],
    ["umkehren", "Umkehren", KARTE('<path d="M16 27V-6A15 15 0 0 0-14-6V17M-25 7-14 18-3 7"/>')],
    ["gefahrbremsung", "Gefahrbremsung", KARTE('<circle r="17"/><path d="M0-9V-.5M0 9V9.1M-23-19A30 30 0 0 0-23 19M23-19A30 30 0 0 1 23 19"/>')],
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
  TK.standOrt = (liste, n) => { const x = stellenVon(liste).get(n), g2 = x && TK.gruppen(liste).find((y) => y.ort === x); return g2 ? standVon(g2.teile) : "offen"; };
  TK.ortsZahlen = (liste) => {
    const z = { orte: 0, sicher: 0, fehler: 0, eingriff: 0, offen: 0 };
    const stellen = stellenVon(liste); // doppelte Nummern (nur bei kaputten Daten) zählen nicht, sie werden auch nicht gesendet
    TK.gruppen(liste).forEach((g2) => { if (g2.ort && stellen.get(g2.ort.n) === g2.ort) { z.orte++; z[standVon(g2.teile)]++; } });
    return z;
  };
  TK.ortsText = (liste) => {
    const z = TK.ortsZahlen(liste); if (!z.orte) return "";
    const t = [[z.sicher, "sicher"], [z.fehler, "mit Fehler"], [z.eingriff, "mit Eingriff"], [z.offen, "nicht bewertet"]].filter((x) => x[0]).map((x) => x[0] + " " + x[1]);
    return z.orte + (z.orte === 1 ? " Stelle: " : " Stellen: ") + t.join(", ");
  };
  // Nummer der nächsten Stelle: über allen vorhandenen. Ist oben (300) kein Platz mehr, die kleinste freie; ist alles belegt, null.
  TK.naechsteNr = (liste) => {
    const m = stellenVon(liste); let n = Math.max(0, ...m.keys()) + 1;
    if (n > NR_MAX) for (n = 1; m.has(n); n++);
    return n <= NR_MAX ? n : null;
  };
  TK.BEZUG_S = 15;
  // ab = früheste Sekunde, die noch gilt (o.bezugAb): nach Pause oder Ausfall hängt sich nichts mehr an eine Stelle von vorher.
  TK.bezug = (liste, s, ab) => {
    let l = null;
    stellenVon(liste).forEach((x) => { if (x.s <= s && x.s >= (ab || 0) && (!l || x.s >= l.s)) l = x; });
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
  /* Korrekturzüge beim Einparken: nur eine Zahl, sie ändert nie Stand, Zahlen oder Entscheidung. Steht hier und nicht im Katalog, damit sie nie von testfahrt-katalog.js abhängt. */
  TK.ZUEGE_MAX = 20;
  TK.hatZuege = (x) => TK.istOrt(x) && x.o === "einparken"; // hier gibt es den Zähler
  const istZug = (n) => Number.isInteger(n) && n >= 0 && n <= TK.ZUEGE_MAX;
  TK.zuegeText = (x) => (TK.hatZuege(x) && istZug(x.kz) ? x.kz + (x.kz === 1 ? " Korrekturzug" : " Korrekturzüge") : "");
  // + von „nicht gezählt“ auf 1; − von 1 auf 0, von 0 auf „nicht gezählt“
  TK.zuegeSetzen = (liste, i, schritt) => {
    const neu = (liste || []).slice(), x = neu[i]; if (!TK.hatZuege(x)) return neu;
    const n = istZug(x.kz) ? x.kz + schritt : schritt > 0 ? 1 : -1, y = Object.assign({}, x); delete y.kz; if (n >= 0) y.kz = Math.min(n, TK.ZUEGE_MAX); neu[i] = y; return neu;
  };
  const istSchild = (o) => typeof o === "string" && Object.prototype.hasOwnProperty.call(ORT_NAME, o);
  // Eigene Schnelltasten, wenn sie gültig sind, sonst die sechs üblichen
  TK.tasten = (l) => (Array.isArray(l) && l.length === 6 && new Set(l).size === 6 && l.includes("merken") && l.every((o) => istSchild(o)) ? l.slice() : TK.TASTEN.slice());
  // „Was war es?“: nur eine als „Hier merken“ getippte Stelle bekommt nachträglich ein Schild, auch wieder zurück. Geändert wird nur o. kz bleibt im Handy liegen (Vertippen kostet nichts), gezeigt und gesendet wird es nur bei „Einparken“.
  TK.benennbar = (x) => TK.istOrt(x) && (x.o === "merken" || x.gemerkt === true);
  TK.schildSetzen = (liste, i, o) => {
    const neu = (liste || []).slice(), x = neu[i]; if (!TK.benennbar(x) || !istSchild(o)) return neu;
    neu[i] = Object.assign({}, x, { o, gemerkt: true }); return neu;
  };

  // Fehlerpunkte zum Senden: nur Texte in der Form eines Codes, keiner doppelt, keiner aus einem anderen Bereich.
  // Einen Code, den diese Fassung nicht kennt (oder ohne Katalog-Datei nicht kennen kann), behalten: nichts fällt still weg, der Server lehnt Unbekanntes sichtbar ab.
  const sauberePunkte = (x) => [...new Set(Array.isArray(x.f) ? x.f : [])].filter((c) => {
    if (typeof c !== "string" || !/^[a-z_]{3,40}$/.test(c)) return false;
    const feld = TK.punktFeld ? TK.punktFeld(c) : null; return !feld || feld === x.k;
  });
  // Zum Senden: nur erlaubte Felder, genau wie der Server sie prüft. null = Eintrag ist unbrauchbar.
  TK.sauber = (x, max) => {
    if (!Number.isFinite(max)) max = 14400;
    if (!x || (x.k !== "ort" && !NAME[x.k])) return null;
    const y = { s: Math.max(0, Math.min(Math.floor(Number(x.s) || 0), Math.floor(max))), k: x.k };
    if (TK.istOrt(x)) return istNr(x.n) && Object.prototype.hasOwnProperty.call(ORT_NAME, x.o) ? Object.assign(y, { o: x.o, n: x.n }, TK.hatZuege(x) && istZug(x.kz) ? { kz: x.kz } : null) : null;
    if (x.e && TK.istFehler(x.k)) y.e = true;
    if (istNr(x.z)) y.z = x.z;
    if (x.k !== "gut") { const f = sauberePunkte(x); if (f.length) y.f = f; }
    return y;
  };
  TK.sauberListe = (liste, max) => {
    // Der Bezug wird vor dem Kappen geprüft, mit denselben Zeiten wie in TK.gruppen. Kappen ändert die Reihenfolge nicht.
    const s = (x) => Number(x.s) || 0, stellen = new Map(), aus = [];
    (liste || []).forEach((x) => { const y = TK.sauber(x, max); if (!y || (TK.istOrt(y) && stellen.has(y.n))) return; if (TK.istOrt(y)) stellen.set(y.n, s(x)); aus.push([y, s(x)]); });
    return aus.map(([y, zeit]) => (y.z && !(stellen.has(y.z) && stellen.get(y.z) <= zeit) ? ohneZ(y) : y));
  };

  /* Zeit */
  TK.gefahren = (o, jetzt) => Math.min(14400, Math.max(0, Math.floor((o.gefahren || 0) + (o.seit ? (jetzt - o.seit) / 1000 : 0))));
  TK.uhr = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  // Zeitraum einer Fahrt, Ortszeit des Geräts. Über Mitternacht stehen beide Tage da.
  const zwei = (n) => String(n).padStart(2, "0"), tagVon = (d) => `${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}.${d.getFullYear()}`, uhrVon = (d) => `${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
  TK.wann = (beginn, ende) => {
    const a = new Date(beginn), b = new Date(ende);
    return tagVon(a) === tagVon(b) ? `${tagVon(a)}, ${uhrVon(a)} bis ${uhrVon(b)} Uhr` : `${tagVon(a)}, ${uhrVon(a)} Uhr bis ${tagVon(b)}, ${uhrVon(b)} Uhr`;
  };
  TK.minuten = (s) => { const m = Math.floor(s / 60); return m + (m === 1 ? " Minute" : " Minuten"); };
  // War die App während der Fahrt aus (Anruf, Bildschirm gesperrt, Absturz)? Sekunden seit dem letzten Lebenszeichen, ab 15 Minuten; darunter 0.
  // Ob in der Zeit gefahren wurde, weiß nur der Fahrlehrer: die App fragt (testfahrt.js) und rechnet mit nachAusfall weiter.
  TK.ausfall = (o, jetzt) => { const s = o.phase !== "pause" && o.seit && o.zuletzt ? Math.floor((jetzt - o.zuletzt) / 1000) : 0; return s >= 900 ? s : 0; };
  // gefahren = true: die Zeit zählt mit. false: sie war Pause, die Uhr läuft ab jetzt weiter. Nach 4 Stunden ist die Fahrt vorbei.
  // bezugAb: die Sekunde nach dem Halt. Eine Stelle genau in der Sekunde des Halts gilt danach nicht mehr.
  const halt = (o) => Object.assign(o, { bezugAb: Math.floor(o.gefahren || 0) + 1 });
  TK.nachAusfall = (o, jetzt, gefahren) => {
    const alt = TK.ausfall(o, jetzt) > 14400;
    if (alt) return halt(Object.assign({}, o, { gefahren: TK.gefahren(o, o.zuletzt), seit: null, ende: new Date(o.zuletzt).toISOString(), phase: "auswertung" }));
    if (gefahren) return Object.assign({}, o, { zuletzt: jetzt, bezugAb: TK.gefahren(o, jetzt) + 1 });
    return halt(Object.assign({}, o, { gefahren: TK.gefahren(o, o.zuletzt), seit: jetzt, zuletzt: jetzt }));
  };
  TK.DAUER_MAX = 14400;
  // Pause mit Ansage: zählt nicht zur gefahrenen Zeit
  TK.pause = (o, jetzt) => halt(Object.assign({}, o, { phase: "pause", gefahren: TK.gefahren(o, jetzt), seit: null, zuletzt: jetzt }));
  TK.weiterAusPause = (o, jetzt) => halt(Object.assign({}, o, { phase: "fahrt", seit: jetzt, zuletzt: jetzt, ende: null }));

  /* Zählen */
  TK.zaehlen = (liste) => {
    const z = { leicht: 0, erheblich: 0, gut: 0, stop: 0, je: {} };
    (liste || []).forEach((e) => { if (TK.istOrt(e)) return; if (e.k === "gut") z.gut++; else if (e.k === "stop") z.stop++; else if (e.e) z.erheblich++; else z.leicht++; z.je[e.k] = (z.je[e.k] || 0) + 1; });
    return z;
  };
  // Mit unbewerteten Stellen steht nie „Keine Fehler“ da: das klänge nach Erfolg. Dann kann der Text leer sein (nur Stellen, nichts bewertet).
  TK.zahlenText = (liste) => {
    const z = TK.zaehlen(liste), t = [];
    if (z.leicht) t.push(z.leicht + " leicht"); if (z.erheblich) t.push(z.erheblich + " erheblich"); if (z.stop) t.push(z.stop + (z.stop === 1 ? " Eingriff" : " Eingriffe"));
    if (!t.length && !TK.ortsZahlen(liste).offen) t.push("Keine Fehler"); if (z.gut) t.push(z.gut + " mal gut gemacht");
    return t.join(", ");
  };
  // Beides in einem Satz, z. B. „5 Stellen: 1 mit Eingriff, 4 nicht bewertet. 1 Eingriff“; alte Fahrten wie bisher. Nie leer.
  TK.ergebnisZeilen = (liste) => [TK.ortsText(liste), TK.zahlenText(liste)].filter(Boolean); // für Karten: Stellen und Fehler je in eigener Zeile
  TK.ergebnisText = (liste) => TK.ergebnisZeilen(liste).join(". ");
  // Bereich mit dem größten Gewicht (erheblich zählt dreifach); bei Gleichstand der, der zuletzt vorkam. Nur ein Hinweis, kein Urteil.
  TK.schwerpunkt = (liste) => {
    const g2 = {}, zuletzt = {};
    (liste || []).forEach((e, i) => { if (TK.istFehler(e.k)) { g2[e.k] = (g2[e.k] || 0) + (e.e ? 3 : 1); zuletzt[e.k] = i; } });
    const k = Object.keys(g2).sort((a, b) => g2[b] - g2[a] || zuletzt[b] - zuletzt[a])[0];
    return k || null;
  };

  /* Straße: Lage der Schilder. Rückgabe [{ k, e, n, t }], t = 0 (Start) bis 1 (Ziel), der Zeit nach. Zu viele: das Wichtigste bleibt, der Rest steht in „weitere“.
     Eine Stelle ist ein Schild { k: "ort", o, stand, … }; was an ihr hängt, steht nicht noch einmal daneben. */
  TK.STRASSE_MAX = 9;
  TK.stationen = (liste, dauer, max) => {
    max = max || TK.STRASSE_MAX; const d = Math.max(1, dauer || 0);
    const st = [], stellen = stellenVon(liste);
    TK.gruppen(liste).forEach((g2) => {
      if (g2.ort && stellen.get(g2.ort.n) !== g2.ort) return;
      const x = g2.ort || g2.teile[0].x, t = Math.min(1, Math.max(0, x.s / d));
      if (g2.ort) { st.push({ k: "ort", o: x.o, stand: standVon(g2.teile), e: g2.teile.some((y) => !!y.x.e && TK.istFehler(y.x.k)), n: 1, t, bis: t }); return; }
      const l = st[st.length - 1]; // dasselbe Schild kurz hintereinander: eins mit Zahl
      if (l && l.k === x.k && !!l.e === !!x.e && t - l.bis < 1 / max) { l.n++; l.bis = t; } else st.push({ k: x.k, e: !!x.e, n: 1, t, bis: t });
    });
    const wert = (x) => (x.k === "stop" || x.stand === "eingriff" ? 4 : x.e ? 3 : x.stand === "sicher" ? 1.5 : x.stand === "offen" ? 1 : x.k === "gut" ? 0 : 2); // Stellen stehen vor losem Lob
    const bleibt = st.map((x, i) => [wert(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, max).map((x) => x[1]);
    const drauf = st.filter((x, i) => bleibt.includes(i)), weitere = st.filter((x, i) => !bleibt.includes(i)).reduce((n, x) => n + x.n, 0);
    return { drauf: drauf.map(({ bis: _, ...x }) => x), weitere };
  };

  /* Straße zeichnen */
  const baum = TK.baum = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#6FA583"/><circle cx="${x - r * 0.25}" cy="${y - r * 0.25}" r="${r * 0.55}" fill="#fff" opacity=".13"/>`;
  // Flach in drei Bahnen: unten nach rechts, Mitte nach links, oben ins Ziel. Schilder stehen nur an den geraden Stücken [von x, bis x, y], nie in der Kurve.
  const WEG = "M22 212H250C322 212 322 140 250 140H92C20 140 20 68 92 68H292", KURVE = 144; // KURVE = Länge eines Bogens
  const BAHNEN = [[62, 252, 212], [252, 94, 140], [94, 262, 68]], ABSTAND = 46;
  const LAENGE = BAHNEN.map((b) => Math.abs(b[1] - b[0])), BEGINN = LAENGE.map((_, i) => LAENGE.slice(0, i).reduce((a, b) => a + b, 0)), GANZ = LAENGE.reduce((a, b) => a + b, 0);
  const bahnVon = (u) => (u > BEGINN[2] ? 2 : u > BEGINN[1] ? 1 : 0); // u = Weg nur über die geraden Stücke; das Ende einer Bahn gehört noch zu ihr
  // Wo stehen die Schilder? Der Zeit nach, auf derselben Bahn mindestens ABSTAND auseinander. Rückgabe [{ x, y }] (y = Mitte der Bahn)
  TK.plaetze = (drauf) => {
    const lang = 228 + KURVE + 158 + KURVE + 200, start = [0, 228 + KURVE, 228 + 2 * KURVE + 158], anfang = [22, 250, 92];
    const wunsch = (t) => { const s = t * lang, i = s >= start[2] - KURVE / 2 ? 2 : s >= start[1] - KURVE / 2 ? 1 : 0, r = i === 1 ? -1 : 1, x = anfang[i] + r * (s - start[i]); return BEGINN[i] + Math.max(i ? 0.01 : 0, Math.min(LAENGE[i], (x - BAHNEN[i][0]) * r)); };
    const nach = (u) => { const i = bahnVon(u), v = u + ABSTAND; return i < 2 && v > BEGINN[i + 1] ? BEGINN[i + 1] + 0.01 : v; }, vor = (u) => { const i = bahnVon(u), v = u - ABSTAND; return i && v <= BEGINN[i] ? BEGINN[i] : v; };
    const u = []; (drauf || []).forEach((x, i) => { u[i] = i ? Math.max(wunsch(x.t), nach(u[i - 1])) : wunsch(x.t); });
    for (let i = u.length - 1; i >= 0; i--) u[i] = Math.max(0, Math.min(u[i], i === u.length - 1 ? GANZ : vor(u[i + 1])));
    return u.map((v) => { const i = bahnVon(v), b = BAHNEN[i]; return { x: Math.round((b[0] + Math.sign(b[1] - b[0]) * (v - BEGINN[i])) * 10) / 10, y: b[2] }; });
  };
  const FAHNE = '<g transform="translate(298 29)"><path d="M0 0V31" stroke="#24242A" stroke-width="1.5"/><path d="M.7 0H20.7V14H.7Z" fill="#fff" stroke="#24242A" stroke-width=".8"/><path d="M.7 0H5.7V4.7H.7ZM10.7 0H15.7V4.7H10.7ZM5.7 4.7H10.7V9.4H5.7ZM15.7 4.7H20.7V9.4H15.7ZM.7 9.4H5.7V14H.7ZM10.7 9.4H15.7V14H10.7Z" fill="#24242A"/></g>';
  TK.strasse = function (liste, dauer) { // Bild der Auswertung (App und Büro)
    const r = TK.stationen(liste, dauer), orte = TK.plaetze(r.drauf);
    const teile = r.drauf.map((x, i) => {
      const { x: X, y } = orte[i], ecke = (innen) => `<g transform="translate(${X + 15} ${y - 51})"><circle r="10.5" fill="#fff"/>${innen}</g>`;
      if (x.k === "ort") return `<path d="M${X} ${y - 35}V${y - 10}" stroke="#7D888A" stroke-width="2"/>${TK.bildTeil(x, X, y - 35, 32)}${ecke(TEIL(STAND(x.stand, x.e), 0, 0, 17.5))}`;
      // Ohne Stelle: nur das Zeichen, ohne Mast. Zahl erst ab 2; rot heißt erheblich
      const rot = x.e || x.k === "stop", mehr = x.n > 1 ? `<circle r="8.6" fill="${rot ? ROT : "#fff"}" stroke="${rot ? ROT : "#24242A"}" stroke-width="1"/><text y="3.9" text-anchor="middle" font-family="Manrope,system-ui,sans-serif" font-weight="600" font-size="11" fill="${rot ? "#fff" : "#24242A"}">${x.n}</text>` : x.e ? TEIL(STAND("fehler", true), 0, 0, 17.5) : "";
      return `<circle cx="${X}" cy="${y - 30}" r="15.5" fill="#fff"/>${TK.schildTeil(x.k, X, y - 30, 29)}${mehr ? ecke(mehr) : ""}`;
    }).join("");
    return `<svg class="tf-strasse" viewBox="4 4 326 226" role="img" aria-label="Strecke. ${TK.ergebnisText(liste)}" style="color:#24242A;--tf-gut:#1E7A45;--tf-gelb:#A86A00">${baum(23, 174, 9)}${baum(20, 26, 10)}${baum(318, 106, 8)}
      <path d="${WEG}" fill="none" stroke="#fff" stroke-width="21" stroke-linecap="round"/><path d="${WEG}" fill="none" stroke="#3A4048" stroke-width="18" stroke-linecap="round"/><path d="${WEG}" fill="none" stroke="#fff" stroke-width="1.3" stroke-dasharray="7 7" opacity=".85"/>
      <circle cx="22" cy="212" r="3.5" fill="#fff"/>${FAHNE}${teile}</svg>${r.weitere ? `<p class="tf-weitere">Und ${r.weitere} weitere in der Liste</p>` : ""}`;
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
  // Der Server nimmt nur Fahrten an, deren Beginn höchstens 60 Tage her ist (pruefungs_testfahrt_speichern, Code 22007).
  TK.ALTER_TAGE = 60;
  TK.zuAlt = (beginn, jetzt) => !!beginn && (jetzt == null ? Date.now() : jetzt) - new Date(beginn).getTime() > TK.ALTER_TAGE * 86400000;
  // Abgelehnt, kann sich aber von selbst klären: Schüler noch nicht hochgeladen (P0002), Uhr am Handy ging vor (22007). Zu alt (auch 22007) klärt sich nie.
  TK.klaertSich = (err, beginn, jetzt) => {
    const code = String((err && err.code) || "");
    return code === "P0002" || (code === "22007" && !TK.zuAlt(beginn, jetzt));
  };

  g.TK = TK;
  if (typeof module !== "undefined" && module.exports) module.exports = TK;
})(typeof window !== "undefined" ? window : globalThis);
