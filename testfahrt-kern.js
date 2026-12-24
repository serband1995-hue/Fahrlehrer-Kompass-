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

  // Schilder: Mitte 0/0, Größe etwa 100 × 100
  const Z = {
    beo: '<path d="M0-44 50 42H-50Z" fill="#fff" stroke="#C4161C" stroke-width="13" stroke-linejoin="round"/><path d="M-21 20Q0-2 21 20Q0 40-21 20Z" fill="none" stroke="#111" stroke-width="5"/><circle cy="19" r="7" fill="#111"/>',
    pos: '<circle r="48" fill="#fff"/><circle r="45" fill="#0B57A4"/><path d="M-20-20 14 14M16-12V16H-12" fill="none" stroke="#fff" stroke-width="11"/>',
    tem: '<circle r="48" fill="#C4161C"/><circle r="35" fill="#fff"/><text y="15" text-anchor="middle" class="tf-zahl" font-size="43" fill="#111">50</text>',
    ver: '<rect x="-46" y="-46" width="92" height="92" rx="10" fill="#FFD100" stroke="#111" stroke-width="4"/><path d="M-7-14V14H-16V26L-37 0-16-26V-14ZM7-14V14H16V26L37 0 16-26V-14Z" fill="#111"/>',
    bed: '<rect x="-47" y="-47" width="94" height="94" rx="10" fill="#fff"/><rect x="-43" y="-43" width="86" height="86" rx="7" fill="#0B57A4"/><circle r="28" fill="none" stroke="#fff" stroke-width="8"/><circle r="8" fill="#fff"/><path d="M-26 0H26M0 0V27" stroke="#fff" stroke-width="7"/>',
    gut: '<rect x="-47" y="-47" width="94" height="94" rx="10" fill="#fff"/><rect x="-43" y="-43" width="86" height="86" rx="7" fill="#1E7A45"/><path d="M-24 2-7 20 25-18" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>',
    stop: '<path d="M-20-48H20L48-20V20L20 48H-20L-48 20V-20Z" fill="#fff"/><path d="M-18-44H18L44-18V18L18 44H-18L-44 18V-18Z" fill="#C4161C"/><text y="12" text-anchor="middle" class="tf-zahl" font-size="34" fill="#fff">STOP</text>',
  };
  TK.schildTeil = (k, x, y, groesse) => `<g transform="translate(${x} ${y}) scale(${groesse / 100})">${Z[k] || ""}</g>`;
  TK.schild = (k) => `<svg viewBox="-54 -54 108 108" aria-hidden="true" focusable="false">${Z[k] || ""}</svg>`;

  /* Zeit */
  TK.gefahren = (o, jetzt) => Math.min(14400, Math.max(0, Math.floor((o.gefahren || 0) + (o.seit ? (jetzt - o.seit) / 1000 : 0))));
  TK.uhr = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  TK.minuten = (s) => { const m = Math.floor(s / 60); return m + (m === 1 ? " Minute" : " Minuten"); };
  // War die App während der Fahrt aus (Anruf, Bildschirm gesperrt, Absturz)? Sekunden seit dem letzten Lebenszeichen, ab 15 Minuten; darunter 0.
  // Ob in der Zeit gefahren wurde, weiß nur der Fahrlehrer: die App fragt (testfahrt.js) und rechnet mit nachAusfall weiter.
  TK.ausfall = (o, jetzt) => { const s = o.seit && o.zuletzt ? Math.floor((jetzt - o.zuletzt) / 1000) : 0; return s >= 900 ? s : 0; };
  // gefahren = true: die Zeit zählt mit. false: sie war Pause, die Uhr läuft ab jetzt weiter. Nach 4 Stunden ist die Fahrt vorbei.
  TK.nachAusfall = (o, jetzt, gefahren) => {
    const alt = TK.ausfall(o, jetzt) > 14400;
    if (alt) return Object.assign({}, o, { gefahren: TK.gefahren(o, o.zuletzt), seit: null, ende: new Date(o.zuletzt).toISOString(), phase: "auswertung" });
    if (gefahren) return Object.assign({}, o, { zuletzt: jetzt });
    return Object.assign({}, o, { gefahren: TK.gefahren(o, o.zuletzt), seit: jetzt, zuletzt: jetzt });
  };
  TK.DAUER_MAX = 14400;

  /* Zählen */
  TK.zaehlen = (liste) => {
    const z = { leicht: 0, erheblich: 0, gut: 0, stop: 0, je: {} };
    (liste || []).forEach((e) => { if (e.k === "gut") z.gut++; else if (e.k === "stop") z.stop++; else if (e.e) z.erheblich++; else z.leicht++; z.je[e.k] = (z.je[e.k] || 0) + 1; });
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

  /* Straße: Lage der Schilder. Rückgabe [{ k, e, n, t }], t = 0 (Start) bis 1 (Ziel). Zu viele: das Wichtigste bleibt, der Rest steht in „weitere“. */
  TK.STRASSE_MAX = 9;
  TK.stationen = (liste, dauer, max) => {
    max = max || TK.STRASSE_MAX; const d = Math.max(1, dauer || 0);
    const st = [];
    (liste || []).slice().sort((a, b) => a.s - b.s).forEach((x) => { // dasselbe Schild kurz hintereinander: eins mit Zahl
      const l = st[st.length - 1], t = Math.min(1, Math.max(0, x.s / d));
      if (l && l.k === x.k && !!l.e === !!x.e && t - l.bis < 1 / max) { l.n++; l.bis = t; } else st.push({ k: x.k, e: !!x.e, n: 1, t, bis: t });
    });
    const wert = (x) => (x.k === "stop" ? 4 : x.e ? 3 : x.k === "gut" ? 1 : 2);
    const bleibt = st.map((x, i) => [wert(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, max).map((x) => x[1]);
    const drauf = st.filter((x, i) => bleibt.includes(i)), weitere = st.filter((x, i) => !bleibt.includes(i)).reduce((n, x) => n + x.n, 0);
    // Mindestabstand: erst nach vorn schieben, dann vom Ziel her zurück
    const ab = Math.min(0.105, 0.84 / Math.max(1, drauf.length - 1)), von = 0.09, bis = 0.93;
    drauf.forEach((x, i) => { x.t = Math.max(von + (bis - von) * x.t, i ? drauf[i - 1].t + ab : von); });
    for (let i = drauf.length - 1; i >= 0; i--) drauf[i].t = Math.min(drauf[i].t, i === drauf.length - 1 ? bis : drauf[i + 1].t - ab);
    return { drauf: drauf.map((x) => ({ k: x.k, e: x.e, n: x.n, t: x.t })), weitere };
  };

  /* Straße zeichnen */
  const baum = TK.baum = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#6FA583"/><circle cx="${x - r * 0.25}" cy="${y - r * 0.25}" r="${r * 0.55}" fill="#fff" opacity=".13"/>`;
  const WEG = "M76 560C76 470 310 486 310 400S70 352 70 262 312 236 312 150 196 74 196 74";
  const FAHNE = `<g transform="translate(196 24)"><rect x="-3" width="5" height="50" fill="#111"/><rect x="2" width="44" height="30" fill="#fff" stroke="#111" stroke-width="2"/>${[0, 1, 2, 3].map((i) => [0, 1].map((j) => ((i + j) % 2 ? "" : `<rect x="${2 + i * 11}" y="${j * 15}" width="11" height="15" fill="#111"/>`)).join("")).join("")}</g>`;
  const AUTO = `<g transform="translate(250 87) rotate(-68) scale(.72)"><rect x="-19" y="-36" width="38" height="72" rx="13" fill="#fff" stroke="#111" stroke-width="2.5"/><path d="M-13-14Q0-22 13-14L11-3H-11Z" fill="#2b3a4a"/><path d="M-12 24Q0 29 12 24L10 16H-10Z" fill="#2b3a4a"/><rect x="-14" y="1" width="28" height="11" rx="2.5" fill="#1E8E4E"/><rect x="-15" y="-36" width="8" height="5" rx="2" fill="#FFD100"/><rect x="7" y="-36" width="8" height="5" rx="2" fill="#FFD100"/></g>`;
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
      return TK.schildTeil(x.k, X, Y, 52) + (punkt ? `<circle cx="${X + 25}" cy="${Y - 24}" r="${zahl ? 15 : 10}" fill="${x.k === "gut" ? "#5BD18E" : x.e || x.k === "stop" ? "#C4161C" : "#F2B632"}" stroke="#fff" stroke-width="3"/><text x="${X + 25}" y="${Y - 17.5}" text-anchor="middle" class="tf-zahl3" font-size="19" fill="${x.e || x.k === "stop" ? "#fff" : "#24242A"}">${zahl}</text>` : "");
    }).join("");
    return `<svg class="tf-strasse" viewBox="0 0 386 600" role="img" aria-label="Strecke mit ${TK.zahlenText(liste)}">${baum(34, 402, 18)}${baum(40, 160, 16)}${baum(350, 560, 15)}${baum(216, 328, 14)}${baum(190, 208, 14)}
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
