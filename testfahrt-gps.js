/* Prüfungstestfahrt mit GPS – Gerät (window.TG.geraet): GPS des Handys und Speicher der gefahrenen Linie. Ohne Bildschirm, ohne Netz.
   Die Linie liegt nur in IndexedDB „kompass-testfahrt-gps“ (Fahrt-Kennung, Abschnitt, stetige Uhr, Ort; keine Uhrzeit, kein Name).
   Eigener Watch und eigene Datenbank: Die Strecken-Aufnahme (strecken.js, STR, „kompass-strecke“) wird nie angefasst.
   Ohne IndexedDB läuft alles im Arbeitsspeicher weiter. Nichts hier wirft Fehler oder lehnt ab: Die Fahrt geht immer vor. */
(function (g) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  if (!node && !(g.TG && g.SK)) return; // Rechenkern fehlt (halber Zwischenspeicher): Die App läuft dann wie ohne Orte
  const TG = g.TG || require("./testfahrt-gps-kern.js"), SK = g.SK || require("./strecken-kern.js");
  const G = {}, DB = "kompass-testfahrt-gps", LADEN = "punkte", WARTE_MS = 3000;

  /* ---------- Speicher der Linie ---------- */
  let db = null;
  const oeffnen = () => {
    if (db) return db;
    const p = new Promise((ok, nein) => {
      const r = g.indexedDB.open(DB, 1); // ohne IndexedDB wirft das und landet im Fänger
      r.onupgradeneeded = () => { r.result.createObjectStore(LADEN, { keyPath: ["f", "a", "m"] }); };
      r.onsuccess = () => { const d = r.result; const weg = () => { if (db === p) db = null; }; d.onclose = weg; d.onversionchange = () => { d.close(); weg(); }; ok(d); };
      r.onerror = () => nein(r.error);
    });
    db = p; p.catch(() => { if (db === p) db = null; });
    return p;
  };
  // Alle Schritte nutzen dieselbe Verbindung, der Browser arbeitet sie der Reihe nach ab: Ein Löschen erwischt jeden vorher geschriebenen Punkt.
  const einmal = async (modus, fn) => {
    const d = await oeffnen();
    return new Promise((ok, nein) => { const t = d.transaction(LADEN, modus), r = fn(t.objectStore(LADEN)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => nein(t.error); });
  };
  const tun = (modus, fn) => einmal(modus, fn).catch((e) => { if (e && e.name === "InvalidStateError") { db = null; return einmal(modus, fn); } throw e; });
  // Höchstens 3 Sekunden warten (ein hängender Speicher hält die App nicht auf); der Schritt selbst läuft weiter.
  const still = (p, sonst) => { let uhr; return Promise.race([p.catch(() => sonst), new Promise((ok) => { uhr = setTimeout(() => ok(sonst), WARTE_MS); })]).finally(() => clearTimeout(uhr)); };

  /* ---------- Zustand ---------- */
  let speicher = { f: null, punkte: [] }; // Punkte der Fahrt seit dem Laden der App
  let z = null, kennung = null, lauf = 0, letzteA = null, gesperrt = false, gut = null;
  const laeuft = new Set(); // offene Aufrufe von laden: { id, weg }
  const ort = () => { try { return g.navigator && g.navigator.geolocation; } catch (e) { return null; } };

  const punkt = (pos) => {
    const ankunft = g.performance.now(), c = (pos && pos.coords) || {};
    gesperrt = false;
    const r = TG.annehmen(z, { lat: c.latitude, lon: c.longitude, acc: c.accuracy, ts: pos && pos.timestamp }, ankunft, Date.now());
    z = r.z; letzteA = z.a;
    if (r.urteil === "ok" || r.urteil === "dicht") gut = { genau: c.accuracy, ankunft };
    if (!r.punkt) return;
    speicher.punkte.push(r.punkt);
    const x = Object.assign({ f: speicher.f }, r.punkt);
    tun("readwrite", (s) => s.put(x)).catch(() => {});
  };

  G.stopp = () => {
    lauf++; const k = kennung; kennung = null; z = null; gut = null; // Laufnummer: späte Rückrufe des alten Watch zählen nicht mehr
    try { if (k !== null) ort().clearWatch(k); } catch (e) {}
  };
  G.start = (fahrtId) => {
    G.stopp(); if (!fahrtId) return;
    if (speicher.f !== fahrtId) speicher = { f: fahrtId, punkte: [] };
    z = TG.abschnitt(Date.now(), letzteA); letzteA = z.a; gesperrt = false;
    const meiner = lauf, geo = ort();
    if (!geo) { gesperrt = true; return; }
    try {
      kennung = geo.watchPosition((pos) => { if (meiner === lauf) punkt(pos); }, (e) => { if (meiner === lauf && e && e.code === 1) gesperrt = true; }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    } catch (e) { gesperrt = true; }
  };
  // Nur brauchbare Punkte zählen: „GPS schwach“ steht nie da, während nichts aufgenommen wird.
  G.stufe = () => (gesperrt || !ort() ? "gesperrt" : gut ? SK.gpsStufe(gut.genau, g.performance.now() - gut.ankunft) : "kein");
  G.marke = () => TG.marke(z, g.performance.now(), speicher.punkte);

  G.laden = async (id) => {
    const ruf = { id, weg: false }, alle = new Map(), dazu = (p) => alle.set(p.a + "|" + p.m, { a: p.a, m: p.m, lat: p.lat, lon: p.lon });
    laeuft.add(ruf);
    const liste = id ? await still(tun("readonly", (s) => s.getAll(g.IDBKeyRange.bound([id], [id, []]))), []) : [];
    laeuft.delete(ruf); if (ruf.weg) return []; // inzwischen gelöscht: nichts Altes mehr zeigen
    (liste || []).forEach(dazu); if (id && speicher.f === id) speicher.punkte.forEach(dazu);
    return [...alle.values()].sort((x, y) => x.a - y.a || x.m - y.m);
  };
  // Löscht alles außer der genannten Fahrt, mit „ab“ auch deren Abschnitte von davor (a ist nie kleiner als die Uhrzeit beim Beginn). Ein Watch für eine gelöschte Fahrt hört auf, sonst legte er gleich neue Punkte an.
  G.raeumen = (behalte, ab) => {
    laeuft.forEach((x) => { if (!behalte || x.id !== behalte) x.weg = true; });
    if (!behalte || speicher.f !== behalte) { G.stopp(); speicher = { f: null, punkte: [] }; }
    else if (ab) speicher.punkte = speicher.punkte.filter((p) => p.a >= ab);
    return still(tun("readwrite", (s) => {
      if (!behalte) { s.clear(); return; }
      s.delete(g.IDBKeyRange.upperBound([behalte], true)); s.delete(g.IDBKeyRange.lowerBound([behalte, []], true));
      if (ab) s.delete(g.IDBKeyRange.bound([behalte], [behalte, ab]));
    }), undefined).then(() => {});
  };
  G.leeren = () => G.raeumen(null);

  TG.geraet = G;
  if (node) module.exports = G;
})(typeof window !== "undefined" ? window : globalThis);
