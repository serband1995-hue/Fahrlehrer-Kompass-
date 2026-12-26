/* Prüfungstestfahrt – Fehlerkatalog (nur Texte und reine Funktionen, ohne App). Erweitert window.TK aus testfahrt-kern.js. Geprüft in scripts/testfahrt-katalog-test.mjs.
   Codes nur erweitern, nie umbenennen und nie in einen anderen Bereich schieben: Sie stehen 5 Jahre in gespeicherten Nachweisen.
   Dieselbe Liste steht im Server (pruefungs_testfahrt_speichern, zuletzt 20261225_t6_01). Ein neuer Code braucht zuerst eine Migration.
   Texte nur sprachlich glätten, nie die Bedeutung ändern: Sonst sagt ein alter Nachweis im Druck später etwas anderes. */
(function (g) {
  "use strict";
  const TK = g.TK || (typeof require === "function" ? require("./testfahrt-kern.js") : null);
  if (!TK) return;
  // Bereich -> Code -> Text
  const PUNKTE = {
    beo: {
      kreuzung_spaet: "Kreuzung zu spät erkannt",
      querverkehr: "Querverkehr nicht genug beobachtet",
      vorfahrt: "Vorfahrt oder Vorrang nicht beachtet",
      gegenverkehr: "Gegenverkehr nicht beachtet",
      rad_fuss: "Radfahrer oder Fußgänger übersehen",
      schild_ampel: "Schild oder Ampel übersehen", // ergänzt
      rotlicht: "Bei Rot gefahren", // ergänzt
      spiegel: "Spiegelblick fehlt",
      schulterblick: "Schulterblick fehlt",
      umschauen: "Nicht genug umgeschaut",
      luecke: "Falsche Lücke gewählt",
      ausfahrt_spaet: "Ausfahrt zu spät erkannt",
      andere_gefaehrdet: "Andere behindert oder gefährdet",
    },
    pos: {
      zu_weit_vor: "Zu weit in die Kreuzung gefahren",
      sichtlinie: "Sichtlinie nicht beachtet",
      haltlinie: "Nicht an der Haltlinie gehalten",
      einordnen: "Falsch eingeordnet",
      bogen: "Bogen zu eng oder zu weit",
      abstand_vorn: "Zu dicht aufgefahren",
      abstand_seite: "Seitlich zu wenig Abstand",
      abstand_rad: "Zu wenig Abstand zu Radfahrern",
      spur: "Spur unsicher gehalten",
      rechtsfahrgebot: "Nicht rechts gefahren",
      linie: "Fahrbahnmarkierung überfahren",
      bordstein: "Bordstein berührt",
      ansatz: "Falsche Ausgangsposition",
      bordstein_abstand: "Zu nah oder zu weit vom Bordstein",
      parkstand: "Schräg oder über der Markierung",
      stelle_falsch: "Ungeeignete Stelle gewählt",
    },
    tem: {
      zu_schnell: "Zu schnell",
      zu_langsam: "Ohne Grund zu langsam", // ergänzt
      bremsbereit: "Nicht bremsbereit",
      nicht_gehalten: "Nicht ganz angehalten",
      grundlos_gehalten: "Ohne Grund angehalten oder gewartet",
      beschleunigt: "Zu wenig beschleunigt",
      ausfahrt_bremse: "Zu früh vor der Ausfahrt gebremst",
    },
    ver: {
      blinker: "Blinker fehlt oder zu spät",
      blinker_falsch: "Falsch oder zu lange geblinkt", // ergänzt
      zeichen_andere: "Zeichen anderer nicht beachtet", // ergänzt
      absprache: "Nicht klar verständigt", // ergänzt
    },
    bed: {
      lenkung: "Falsch eingelenkt",
      korrekturzuege: "Zu viele Korrekturzüge",
      nicht_allein: "Aufgabe nicht allein geschafft",
      bremse_schwach: "Zu schwach gebremst",
      bremse_spaet: "Zu spät reagiert",
      bremse_geloest: "Bremse zu früh gelöst",
      nicht_beherrscht: "Auto nicht sicher beherrscht",
      motor_aus: "Motor abgewürgt", // ergänzt
      gang: "Falscher Gang", // ergänzt
      ruckartig: "Ruckartig gefahren oder gebremst", // ergänzt
      geraete: "Licht oder Wischer falsch bedient", // ergänzt
    },
    stop: {
      ein_worte: "Mit Worten",
      ein_bremse: "Mit der Bremse",
      ein_lenkung: "Am Lenkrad",
      ein_anders: "Auf andere Weise",
    },
  };
  // Situation -> was dort typisch ist, höchstens 8. Alle anderen Situationen: ALLGEMEIN.
  const ABBIEGEN = ["spiegel", "schulterblick", "rad_fuss", "einordnen", "bogen", "zu_schnell", "blinker"];
  const LISTEN = {
    rechts_vor_links: ["kreuzung_spaet", "querverkehr", "vorfahrt", "zu_schnell", "bremsbereit", "grundlos_gehalten", "sichtlinie", "zu_weit_vor"],
    stopp: ["nicht_gehalten", "haltlinie", "sichtlinie", "querverkehr", "vorfahrt", "rad_fuss"],
    vorfahrt_achten: ["querverkehr", "vorfahrt", "rad_fuss", "zu_schnell", "bremsbereit", "grundlos_gehalten", "sichtlinie"],
    kreisverkehr: ["querverkehr", "vorfahrt", "rad_fuss", "schulterblick", "zu_schnell", "spur", "blinker", "blinker_falsch"],
    zebrastreifen: ["rad_fuss", "vorfahrt", "zu_schnell", "bremsbereit", "grundlos_gehalten"],
    engstelle: ["gegenverkehr", "abstand_seite", "abstand_rad", "zu_schnell", "bremsbereit", "grundlos_gehalten", "absprache"],
    abbiegen_links: ["gegenverkehr"].concat(ABBIEGEN),
    abbiegen_rechts: ABBIEGEN,
    fahrstreifenwechsel: ["spiegel", "schulterblick", "luecke", "andere_gefaehrdet", "abstand_vorn", "blinker"],
    autobahn: ["beschleunigt", "schulterblick", "luecke", "abstand_vorn", "rechtsfahrgebot", "zu_schnell", "ausfahrt_spaet", "ausfahrt_bremse"],
    einparken: ["ansatz", "umschauen", "lenkung", "bordstein_abstand", "parkstand", "bordstein", "korrekturzuege", "andere_gefaehrdet"],
    umkehren: ["stelle_falsch", "umschauen", "korrekturzuege", "bordstein", "andere_gefaehrdet", "nicht_allein"],
    ampel: ["rotlicht", "schild_ampel", "nicht_gehalten", "haltlinie", "grundlos_gehalten", "zu_schnell", "bremsbereit", "rad_fuss"],
    gefahrbremsung: ["bremse_spaet", "bremse_schwach", "bremse_geloest", "nicht_beherrscht"],
    // Diese fünf Listen nennt die Quelle nicht: ergänzt
    einbahnstrasse: ["schild_ampel", "einordnen", "spiegel", "schulterblick", "rad_fuss", "abstand_seite", "zu_schnell", "blinker"],
    vorfahrtstrasse: ["schild_ampel", "gegenverkehr", "spiegel", "schulterblick", "rad_fuss", "einordnen", "zu_schnell", "blinker"],
    bahnuebergang: ["schild_ampel", "umschauen", "zu_schnell", "bremsbereit", "nicht_gehalten", "haltlinie"],
    tempo30: ["zu_schnell", "bremsbereit", "umschauen", "kreuzung_spaet", "vorfahrt", "rad_fuss", "schild_ampel", "abstand_seite"],
    spielstrasse: ["zu_schnell", "bremsbereit", "umschauen", "rad_fuss", "vorfahrt", "abstand_seite", "schild_ampel"],
  };
  const ALLGEMEIN = ["schild_ampel", "schulterblick", "rad_fuss", "abstand_seite", "spur", "zu_schnell", "blinker", "motor_aus"];
  // Für einen einzelnen Fehler: allgemeine Punkte seines Bereichs, zusätzlich zu denen der Stelle. Nie kürzen, sonst ist ein Punkt nirgends antippbar
  const BEREICH = {
    beo: ["schild_ampel", "spiegel", "schulterblick", "querverkehr", "gegenverkehr", "rad_fuss", "kreuzung_spaet", "vorfahrt"],
    pos: ["abstand_vorn", "abstand_seite", "abstand_rad", "spur", "einordnen", "rechtsfahrgebot", "linie", "bordstein"],
    tem: ["zu_schnell", "zu_langsam", "bremsbereit", "nicht_gehalten", "grundlos_gehalten"],
    ver: ["blinker", "blinker_falsch", "zeichen_andere", "absprache"],
    bed: ["motor_aus", "gang", "ruckartig", "lenkung", "nicht_beherrscht", "geraete"],
    stop: ["ein_worte", "ein_bremse", "ein_lenkung", "ein_anders"],
  };
  const FELD = {}, TEXT = {};
  Object.keys(PUNKTE).forEach((k) => Object.keys(PUNKTE[k]).forEach((c) => { FELD[c] = k; TEXT[c] = PUNKTE[k][c]; }));
  const hat = (o, c) => typeof c === "string" && Object.prototype.hasOwnProperty.call(o, c);
  TK.PUNKTE = PUNKTE; TK.PUNKTLISTEN = LISTEN; TK.PUNKTE_ALLGEMEIN = ALLGEMEIN; TK.PUNKTE_BEREICH = BEREICH;
  TK.punktFeld = (c) => (hat(FELD, c) ? FELD[c] : null);
  // Unbekannt = Fahrt aus einer neueren Fassung: nie still weglassen
  TK.punktText = (c) => (hat(TEXT, c) ? TEXT[c] : "Weiterer Punkt, bitte neu laden");
  TK.punkteVon = (x) => (x && !TK.istOrt(x) && Array.isArray(x.f) ? x.f : []);
  TK.punkteSatz = (x) => TK.punkteVon(x).map(TK.punktText).join(" · ");

  const anStelle = (liste, ort) => liste.filter((y) => !TK.istOrt(y) && y.z === ort.n);
  // Was bei Eintrag i zur Auswahl steht: [{ c, text, k, an }]
  TK.punkteFuer = (liste, i) => {
    const x = liste[i]; if (!x || x.k === "gut") return [];
    let codes, an;
    if (TK.istOrt(x)) { codes = hat(LISTEN, x.o) ? LISTEN[x.o] : ALLGEMEIN; an = new Set([].concat(...anStelle(liste, x).map(TK.punkteVon))); }
    else {
      const ort = liste.find((y) => TK.istOrt(y) && y.n === x.z), eigene = ((ort && hat(LISTEN, ort.o) && LISTEN[ort.o]) || []).filter((c) => FELD[c] === x.k);
      const da = TK.punkteVon(x).filter((c) => TK.punktFeld(c) === x.k), alle = [...new Set(eigene.concat(BEREICH[x.k] || []))];
      an = new Set(da); codes = alle.concat(da.filter((c) => !alle.includes(c))); // schon Gesetztes bleibt immer abwählbar
    }
    return codes.map((c) => ({ c, text: TEXT[c], k: FELD[c], an: an.has(c) }));
  };
  // Haken setzen oder nehmen, Rückgabe neue Liste. i = Stelle oder Fehler/Eingriff. An einer Stelle ohne passenden Fehler entsteht ein leichter (neu: true, nur im Handy).
  // Der letzte Haken weg: Nur beim Abwählen an der Stelle verschwindet der so angelegte Fehler. Am aufgeklappten Fehler selbst bleibt er stehen (sonst zeigt der Bildschirm auf den falschen Eintrag) und gilt ab da wie von Hand gedrückt.
  TK.punktSetzen = (liste, i, c, an) => {
    const neu = (liste || []).slice(), x = neu[i], k = TK.punktFeld(c), istStelle = TK.istOrt(x); if (!x || !k || (istStelle ? k === "stop" : x.k !== k)) return neu;
    const passt = (y) => (istStelle ? !TK.istOrt(y) && y.k === k && y.z === x.n : y === x);
    if (an) {
      if (neu.some((y) => passt(y) && TK.punkteVon(y).includes(c))) return neu;
      let j = neu.findIndex(passt);
      if (j < 0) { j = i + 1; neu.forEach((y, m) => { if ((Number(y.s) || 0) <= (Number(x.s) || 0)) j = Math.max(j, m + 1); }); neu.splice(j, 0, { s: x.s, k, z: x.n, neu: true }); } // der Zeit nach einreihen
      neu[j] = Object.assign({}, neu[j], { f: TK.punkteVon(neu[j]).concat([c]) }); return neu;
    }
    return neu.map((y) => {
      if (!passt(y) || !TK.punkteVon(y).includes(c)) return y;
      const z = Object.assign({}, y, { f: y.f.filter((d) => d !== c) }); if (!z.f.length) { delete z.f; if (!istStelle) delete z.neu; else if (z.neu && !z.e) return null; } return z;
    }).filter(Boolean);
  };

  g.TK = TK;
  if (typeof module !== "undefined" && module.exports) module.exports = TK;
})(typeof window !== "undefined" ? window : globalThis);
