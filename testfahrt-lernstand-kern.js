/* Fahrlehrer-Kompass – Lernstand aus den Prüfungstestfahrten (Stufe D). Reine Rechnung: kein DOM, kein Netz, kein Speicher.
   Liest nur, ändert nie eine Fahrt. Geprüft in scripts/testfahrt-lernstand-kern-test.mjs. Braucht testfahrt-kern.js; testfahrt-katalog.js darf fehlen. */
(function (g) {
  "use strict";
  const TK = g.TK || (typeof require === "function" ? require("./testfahrt-kern.js") : null);
  const TL = {};
  const STUFE = ["eingriff", "erheblich", "wiederholt", "einmal"];
  const SCHWERE = { sicher: 0, fehler: 1, erheblich: 2, eingriff: 3 };
  const zwei = (n) => String(n).padStart(2, "0");
  const ms = (f) => { const t = new Date(f && f.beginn).getTime(); return isNaN(t) ? 0 : t; };
  const nr = (o) => { const i = TK.ORTE.findIndex((x) => (x.o || x) === o); return i < 0 ? 999 : i; };
  // Eine Situation ist ein bekanntes Schild. „Hier merken“ und unbekannte Codes sind keine.
  TL.istSituation = (o) => typeof o === "string" && o !== "merken" && nr(o) < 999;
  TL.tag = (b) => { const d = new Date(b); return b == null || isNaN(d.getTime()) ? "" : zwei(d.getDate()) + "." + zwei(d.getMonth() + 1) + "."; };
  const eintraege = (f) => (Array.isArray(f.eintraege) ? f.eintraege : []).filter((x) => x && typeof x === "object").map((x) => Object.assign({}, x, { s: Number(x.s) || 0 }));

  /* Eine Fahrt: jede angetippte Stelle ist eine Bewertung. Ohne Bewertung zählt sie nur als offen. */
  TL.ausFahrt = (f) => {
    const liste = eintraege(f), a = { id: f.id, beginn: f.beginn, klasse: f.klasse, dauer: Math.max(0, Number(f.dauer_s) || 0), soll: Math.max(0, Number(f.soll_min) || 0), wartet: !!f.wartet,
      eingriffe: 0, erheblich: 0, leicht: 0, bewertet: 0, offen: 0, sit: {}, ohne: {}, eingriffeOhne: 0, punkte: {}, bereiche: {} };
    // Doppelte Nummer (kaputter Datensatz): es zählt die Stelle, die auch TK.ortsZahlen zählt (die erste in der Liste)
    const erste = new Map(); liste.forEach((x) => { if (TK.istOrt(x) && Number.isInteger(x.n) && x.n >= 1 && x.n <= 300 && !erste.has(x.n)) erste.set(x.n, x); });
    TK.gruppen(liste).forEach((g2) => {
      const o = g2.ort ? g2.ort.o : null, teile = g2.teile.map((t) => t.x), fehler = teile.filter((x) => TK.istFehler(x.k));
      const stop = teile.filter((x) => x.k === "stop").length, schwer = fehler.filter((x) => x.e).length;
      a.eingriffe += stop; a.erheblich += schwer; a.leicht += fehler.length - schwer;
      const codes = {};
      fehler.forEach((x) => {
        a.bereiche[x.k] = (a.bereiche[x.k] || 0) + 1;
        new Set((Array.isArray(x.f) ? x.f : []).filter((c) => typeof c === "string")).forEach((c) => { codes[c] = (codes[c] || 0) + 1; a.punkte[c] = (a.punkte[c] || 0) + 1; });
      });
      const stand = stop ? "eingriff" : schwer ? "erheblich" : fehler.length ? "fehler" : teile.some((x) => x.k === "gut") ? "sicher" : "offen";
      if (g2.ort && erste.get(g2.ort.n) !== g2.ort) return; // hat nie Einträge: TK.gruppen hängt sie an die erste
      if (g2.ort) a[stand === "offen" ? "offen" : "bewertet"]++;
      if (g2.ort && TL.istSituation(o)) {
        const s = a.sit[o] || (a.sit[o] = { mal: 0, sicher: 0, fehler: 0, eingriff: 0, offen: 0, stand: null, punkte: {} });
        if (stand === "offen") { s.offen++; return; }
        s.mal++; s[stand === "erheblich" ? "fehler" : stand]++;
        if (s.stand === null || SCHWERE[stand] > SCHWERE[s.stand]) s.stand = stand; // die Fahrt zählt mit ihrer schwersten Stelle
        Object.keys(codes).forEach((c) => { s.punkte[c] = (s.punkte[c] || 0) + codes[c]; });
      } else {
        a.eingriffeOhne += stop;
        fehler.forEach((x) => { const b = a.ohne[x.k] || (a.ohne[x.k] = { n: 0, erheblich: 0 }); b.n++; if (x.e) b.erheblich++; });
      }
    });
    return a;
  };

  const rang = (z) => Object.keys(z).map((k) => ({ k, n: z[k] })).sort((a, b) => b.n - a.n || (a.k < b.k ? -1 : 1));
  const dazu = (ziel, q) => Object.keys(q).forEach((k) => { ziel[k] = (ziel[k] || 0) + q[k]; });

  /* Lernstand für die Klasse, in der der Schüler jetzt fährt. fahrten: wie TF.fahrten(sid), Reihenfolge egal. */
  TL.lernstand = (fahrten, klasse) => {
    const ids = new Set(), alle = (Array.isArray(fahrten) ? fahrten : []).filter((f) => f && typeof f === "object" && !(f.id != null && ids.has(f.id)) && (ids.add(f.id), true));
    const eigene = klasse ? alle.filter((f) => f.klasse === klasse).sort((a, b) => ms(a) - ms(b)).map(TL.ausFahrt) : []; // älteste zuerst
    const L = { klasse: klasse || null, fahrten: eigene, n: eigene.length, andere: alle.length - eigene.length, letzte: eigene[eigene.length - 1] || null,
      eingriffe: 0, eingriffeOhne: 0, erheblich: 0, leicht: 0, bewertet: 0, offen: 0, punkte: [], bereiche: [], situationen: [] };
    const punkte = {}, bereiche = {}, sit = {};
    eigene.forEach((a) => {
      ["eingriffe", "eingriffeOhne", "erheblich", "leicht", "bewertet", "offen"].forEach((k) => { L[k] += a[k]; }); dazu(punkte, a.punkte); dazu(bereiche, a.bereiche);
      Object.keys(a.sit).forEach((o) => {
        const q = a.sit[o], s = sit[o] || (sit[o] = { o, name: TK.ortName(o), mal: 0, sicher: 0, fehler: 0, eingriff: 0, offen: 0, verlauf: [], punkte: {} });
        ["mal", "sicher", "fehler", "eingriff", "offen"].forEach((k) => { s[k] += q[k]; }); dazu(s.punkte, q.punkte);
        if (q.stand) s.verlauf.push({ id: a.id, beginn: a.beginn, stand: q.stand, punkte: q.punkte }); // nur Fahrten mit Bewertung
      });
    });
    L.punkte = rang(punkte); L.bereiche = rang(bereiche);
    L.situationen = Object.keys(sit).map((o) => { const s = sit[o]; s.punkte = rang(s.punkte); return Object.assign(s, TL.lage(s.verlauf)); }).filter((s) => s.mal)
      .sort((a, b) => (a.stufe < 0 ? 9 : a.stufe) - (b.stufe < 0 ? 9 : b.stufe) || nr(a.o) - nr(b.o));
    return L;
  };

  /* Was ist gerade offen? Zwei Fahrten hintereinander sicher: Frühere Fehler zählen für Vorschläge nicht mehr.
     Eine einzelne sichere Fahrt reicht dafür nicht. stufe -1 = nichts offen. */
  TL.lage = (verlauf) => {
    let ab = 0; verlauf.forEach((v, i) => { if (i > 0 && v.stand === "sicher" && verlauf[i - 1].stand === "sicher") ab = i + 1; });
    const fenster = verlauf.slice(ab), schlecht = fenster.filter((v) => v.stand !== "sicher");
    if (!schlecht.length) return { stufe: -1, von: fenster.length, mit: 0, seit: null };
    const mitStand = (k) => schlecht.filter((v) => v.stand === k), e = mitStand("eingriff"), s = mitStand("erheblich");
    const stufe = e.length ? 0 : s.length ? 1 : schlecht.length > 1 ? 2 : 3, l = e.length ? e : s.length ? s : schlecht;
    return { stufe, von: fenster.length, mit: schlecht.length, treffer: l.length, seit: l[l.length - 1].beginn, sicherDanach: fenster[fenster.length - 1].stand === "sicher" };
  };

  // Der häufigste Fehlerpunkt, aber nur aus den Fahrten, die den Vorschlag begründen. Punkte aus einem neueren Katalog, die dieses Handy
  // noch nicht kennt, stehen hinten an: Sie haben hier keinen Text. Ohne Katalog zählt nur die Häufigkeit.
  TL.punktVon = (s) => { const z = {}; s.verlauf.slice(s.verlauf.length - s.von).filter((v) => v.stand !== "sicher").forEach((v) => dazu(z, v.punkte)); const r = rang(z), p = (TK.punktFeld && r.find((x) => TK.punktFeld(x.k))) || r[0]; return p ? p.k : null; };

  // Der Satz, warum etwas vorgeschlagen wird. Nur Zählbares. „der letzten“, sobald nicht alle Fahrten gemeint sind; kam die Stelle dazwischen nicht vor, steht auch das da.
  TL.grund = (v) => {
    const t = TL.tag(v.seit), am = t ? " am " + t : "", wann = t ? ", zuletzt" + am : "";
    const in_ = (n) => (!(v.von < v.alle) ? `in ${n} von ${v.von} Fahrten` : (n === v.von ? `in den letzten ${n} Fahrten` : `in ${n} der letzten ${v.von} Fahrten`) + (v.amStueck ? "" : " mit dieser Stelle"));
    const satz = v.stufe === 0 ? (v.treffer > 1 ? `Eingriff ${in_(v.treffer)}${wann}` : "Eingriff" + am)
      : v.stufe === 1 ? (v.treffer > 1 ? `Erheblicher Fehler ${in_(v.treffer)}${wann}` : "Erheblicher Fehler" + am)
      : v.stufe === 2 ? (v.o || v.mit > 1 ? `Fehler ${in_(v.mit)}${wann}` : `${v.zahl} Fehler${am}`) : "Fehler" + am;
    return satz + (v.sicherDanach ? ", danach einmal sicher" : "");
  };

  /* „Als Nächstes üben“: höchstens zwei. Situationen zuerst; Fehler ohne Schild (auch alte Fahrten) als Bereich aus den letzten zwei Fahrten,
     nur bei einem erheblichen Fehler oder mindestens zwei Fehlern. Nie aus unbewerteten Stellen. */
  TL.vorschlaege = (L, max) => {
    const l = L.situationen.filter((s) => s.stufe >= 0).map((s) => ({ art: "situation", o: s.o, name: s.name, stufe: s.stufe, von: s.von, mit: s.mit, treffer: s.treffer, seit: s.seit, sicherDanach: s.sicherDanach, punkt: TL.punktVon(s), alle: L.n, amStueck: s.von <= L.n && s.verlauf.slice(-s.von).every((v, i) => v.id === L.fahrten[L.n - s.von + i].id), platz: nr(s.o) }));
    const zwei2 = L.fahrten.slice(-2);
    TK.FELDER.map((x) => ({ k: x[0], name: x[1] })).filter((f) => TK.istFehler(f.k)).forEach((f, i) => {
      const da = zwei2.filter((a) => a.ohne[f.k]), n = da.reduce((x, a) => x + a.ohne[f.k].n, 0), s = da.filter((a) => a.ohne[f.k].erheblich); if (!s.length && n < 2) return;
      const t = s.length ? s : da;
      l.push({ art: "bereich", k: f.k, name: f.name, stufe: s.length ? 1 : 2, von: zwei2.length, mit: da.length, treffer: t.length, zahl: n, seit: t[t.length - 1].beginn, sicherDanach: false, punkt: null, alle: L.n, amStueck: true, platz: 100 + i });
    });
    return l.sort((a, b) => a.stufe - b.stufe || (a.art === b.art ? 0 : a.art === "situation" ? -1 : 1) || b.mit - a.mit || ms({ beginn: b.seit }) - ms({ beginn: a.seit }) || a.platz - b.platz)
      .slice(0, max || 2).map((v) => Object.assign(v, { grund: TL.grund(v), warum: STUFE[v.stufe] }));
  };

  // Text für „Nächster Fokus“ in der Akte: nur Namen, kein Wort über Fehler. In die Nachricht an den Schüler kommt er vorerst nicht (index.html, fokusAusLernstand).
  TL.fokusText = (v) => v.slice(0, 2).map((x) => x.name).join(" und ");

  /* Fakten, Eingriffe zuerst. art: ernst | fehlt | da | neutral. Kein Urteil, kein Prozentwert, keine Summe über alles.
     akte (alles freiwillig): { umschreiber, sonder: [{ name, ist, soll }], theorie: true|false } */
  TL.fakten = (L, akte) => {
    const z = [], l = L.letzte, a = akte || {}, inAllen = (n) => (L.n > 1 && n ? `, zusammen ${n} in ${L.n} Fahrten` : "");
    if (l) {
      z.push({ k: "eingriffe", name: "Eingriffe", wert: `${l.eingriffe || "keine"}${inAllen(L.eingriffe)}`, art: l.eingriffe ? "ernst" : "neutral" });
      z.push({ k: "erheblich", name: "Erhebliche Fehler", wert: `${l.erheblich || "keine"}${inAllen(L.erheblich)}`, art: l.erheblich ? "ernst" : "neutral" });
      const min = Math.floor(l.dauer / 60), soll = l.soll;
      z.push({ k: "zeit", name: "Dauer", wert: soll > 0 ? `${min} von ${soll} Minuten` : TK.minuten(l.dauer), art: soll > 0 && min < soll ? "fehlt" : "neutral" });
      z.push({ k: "stellen", name: "Stellen", wert: !l.bewertet && !l.offen ? "keine angetippt" : `${l.bewertet} bewertet${l.offen ? `, ${l.offen} nicht bewertet` : ""}`, art: l.offen || !l.bewertet ? "fehlt" : "neutral" });
    } else z.push({ k: "keine", name: "Testfahrt", wert: "noch keine", art: "fehlt" });
    if (a.umschreiber) z.push({ k: "sonder", name: "Sonderfahrten", wert: "Umschreiber, entfallen", art: "neutral" });
    else (Array.isArray(a.sonder) ? a.sonder : []).filter((s) => s && s.soll > 0).forEach((s) => z.push({ k: "sonder", name: s.name, wert: `${Math.min(s.ist, s.soll)} von ${s.soll}`, art: s.ist < s.soll ? "fehlt" : "da" }));
    if (typeof a.theorie === "boolean") z.push({ k: "theorie", name: "Theorie", wert: a.theorie ? "bestanden" : "noch offen", art: a.theorie ? "da" : "fehlt" });
    return z;
  };

  /* Strecken nach Schildern. ziele: Codes der Vorschläge, wichtigster zuerst. arten: Codes, die es auf Strecken als Schild gibt.
     Dasselbe Schild näher als 40 m zählt einmal (zweite Runde, doppelt getippt). Mehr als drei Stellen je Schild bringen keinen Vorsprung. */
  const RAD = Math.PI / 180, weit = (a, b) => { const y = (a.lat - b.lat) * RAD, x = (a.lon - b.lon) * RAD * Math.cos(((a.lat + b.lat) / 2) * RAD); return Math.sqrt(x * x + y * y) * 6371000; };
  TL.schilder = (s, o) => {
    const da = []; (Array.isArray(s.markierungen) ? s.markierungen : []).forEach((m) => {
      if (!m || m.typ !== o || typeof m.lat !== "number" || typeof m.lon !== "number") return; if (!da.some((d) => weit(d, m) < 40)) da.push(m); }); return da.length;
  };
  TL.strecken = (ziele, strecken, arten) => {
    const alle = (Array.isArray(strecken) ? strecken : []).filter((s) => s && s.id), kann = ziele.filter((o) => arten.includes(o));
    const r = { stand: "", ohneSchild: ziele.filter((o) => !arten.includes(o)), nichtDabei: [], liste: [] };
    if (!ziele.length) return Object.assign(r, { stand: "kein_ziel" });
    if (!kann.length) return Object.assign(r, { stand: "kein_schild_moeglich" });
    if (!alle.length) return Object.assign(r, { stand: "keine_strecke" });
    if (!alle.some((s) => arten.some((o) => TL.schilder(s, o)))) return Object.assign(r, { stand: "keine_schilder", anzahl: alle.length });
    const l = alle.map((s) => { const t = kann.map((o) => ({ o, n: TL.schilder(s, o) })); return { id: s.id, name: s.name || "Strecke", laenge: Number(s.laenge_m) || 0, treffer: t.filter((x) => x.n), fehlt: t.filter((x) => !x.n).map((x) => x.o), punkte: t.reduce((x, y) => x + Math.min(3, y.n), 0), erstes: t[0].n > 0 }; })
      .filter((s) => s.treffer.length)
      .sort((a, b) => b.treffer.length - a.treffer.length || b.erstes - a.erstes || b.punkte - a.punkte || a.laenge - b.laenge || String(a.name).localeCompare(String(b.name), "de") || String(a.id).localeCompare(String(b.id)));
    r.nichtDabei = kann.filter((o) => !l.some((s) => s.treffer.some((t) => t.o === o)));
    return Object.assign(r, { stand: l.length ? "passt" : "nichts_passend", anzahl: alle.length, liste: l.slice(0, 2) });
  };
  TL.streckenGrund = (s) => s.treffer.map((t) => `${TK.ortName(t.o)} ${t.n} Mal`).join(", ") + (s.fehlt.length ? ". Ohne " + s.fehlt.map(TK.ortName).join(" und ") : "");

  if (typeof module !== "undefined" && module.exports) module.exports = TL;
  g.TL = TL;
})(typeof window !== "undefined" ? window : globalThis);
