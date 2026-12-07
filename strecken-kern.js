/* W35 Strecken per GPS – Kern (🗣 Serband 29.11.2026). Reines Rechnen, kein Bildschirm, kein Netz.
   Wird von der App (strecken.js), der Büro-Seite (buero-strecken.js) und den Tests (scripts/strecken-test.mjs) genutzt.
   - Zwecke und Schild-Katalog (Schildbilder der Lernszenen: schilder/kat/*.webp; fehlende Schilder als kleine Zeichnung)
   - GPS-Punkte annehmen (ungenau > 25 m verwerfen, Sprünge verwerfen), Länge, Linie vereinfachen (Douglas-Peucker),
     Anfang/Ende kürzen, Meter je Markierung, Linie als SVG (ohne Kartenkacheln), Links zu Google Maps und anderen Karten-Apps,
     Rechte (wer darf ändern/löschen), Prüfung vor dem Speichern (gleiche Grenzen wie die Datenbank).
   Datenschutz: gespeichert werden nur Koordinaten der Linie und der Markierungen, keine Zeiten, kein Schüler. */
(function (wurzel) {
  "use strict";
  const SK = {};

  // Zwecke: feste Liste, erweiterbar (neue Schlüssel einfach anhängen; unbekannte Schlüssel aus der Datenbank werden als Text gezeigt)
  SK.ZWECKE = [
    { k: "grundfahraufgaben", t: "Grundfahraufgaben" },
    { k: "fahrstreifenwechsel", t: "Fahrstreifenwechsel" },
    { k: "pruefungsstrecke", t: "Prüfungsstrecke" },
    { k: "innerorts", t: "Innerorts" },
    { k: "ueberland", t: "Überland" },
    { k: "autobahn", t: "Autobahn" },
    { k: "dunkelheit", t: "Dunkelheit" },
    { k: "kreisverkehr", t: "Kreisverkehr" },
    { k: "vorfahrt", t: "Vorfahrt" },
    { k: "einparken", t: "Einparken" },
    { k: "sonstiges", t: "Sonstiges" },
  ];
  SK.zweckText = (k) => { const z = SK.ZWECKE.find((x) => x.k === k); return z ? z.t : String(k || ""); };

  // Kleine Zeichnungen für Schilder, die es im Katalog (schilder/kat) nicht gibt. viewBox 0 0 100 100.
  const DREIECK = (innen) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M50 6 L96 88 Q98 93 92 93 L8 93 Q2 93 4 88 Z" fill="#c1121c"/><path d="M50 22 L84 83 L16 83 Z" fill="#fff"/>${innen}</svg>`;
  const ZEICHNUNG = {
    rechts_vor_links: DREIECK('<path d="M50 44v32M36 60h28" stroke="#111" stroke-width="7" stroke-linecap="butt"/><path d="M38 48l24 24M62 48L38 72" stroke="#111" stroke-width="0"/>'),
    gefahr: DREIECK('<rect x="46" y="42" width="8" height="24" rx="2" fill="#111"/><circle cx="50" cy="73" r="4.5" fill="#111"/>'),
    kinder: DREIECK('<circle cx="42" cy="47" r="4.5" fill="#111"/><path d="M42 53l-4 13 -5 10M42 53l5 12 3 11M39 57l-7 5M44 57l6 3" stroke="#111" stroke-width="4" stroke-linecap="round" fill="none"/><circle cx="58" cy="52" r="4" fill="#111"/><path d="M58 57l-2 10 -4 9M58 57l4 10 1 9M57 60l-6 3" stroke="#111" stroke-width="3.6" stroke-linecap="round" fill="none"/>'),
    ampel: DREIECK('<rect x="42" y="40" width="16" height="40" rx="4" fill="#111"/><circle cx="50" cy="48" r="4.2" fill="#e03a2f"/><circle cx="50" cy="60" r="4.2" fill="#f2b705"/><circle cx="50" cy="72" r="4.2" fill="#2e9d52"/>'),
    baustelle: DREIECK('<circle cx="47" cy="47" r="4.5" fill="#111"/><path d="M46 53l-6 12 8 3 -2 11M46 54l10 7" stroke="#111" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M58 60l10 16M30 80h28" stroke="#111" stroke-width="4" stroke-linecap="round"/><path d="M60 72c4-1 8 1 10 5" stroke="#111" stroke-width="3" fill="none"/>'),
    tempo30: '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><circle cx="50" cy="50" r="47" fill="#c1121c"/><circle cx="50" cy="50" r="36" fill="#fff"/><text x="50" y="63" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="38" fill="#111">30</text></svg>',
    notiz: '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect x="12" y="10" width="76" height="80" rx="12" fill="#fff" stroke="#5a5a65" stroke-width="6"/><path d="M28 34h44M28 50h44M28 66h28" stroke="#5a5a65" stroke-width="6" stroke-linecap="round"/></svg>',
  };
  // Schild-Katalog. bild = Katalogbild der Lernszenen (offline im App-Zwischenspeicher), svg = eigene Zeichnung.
  SK.SCHILDER = [
    { k: "stopp", t: "Stopp", bild: "schilder/kat/z206.webp" },
    { k: "vorfahrt_achten", t: "Vorfahrt achten", bild: "schilder/kat/z205.webp" },
    { k: "vorfahrtstrasse", t: "Vorfahrtstraße", bild: "schilder/kat/z306.webp" },
    { k: "rechts_vor_links", t: "Rechts vor links", svg: ZEICHNUNG.rechts_vor_links },
    { k: "fahrradstrasse", t: "Fahrradstraße", bild: "schilder/kat/z244p1.webp" },
    { k: "zebrastreifen", t: "Zebrastreifen", bild: "schilder/kat/z350-10.webp" },
    { k: "kinder", t: "Kinder / Schule", svg: ZEICHNUNG.kinder },
    { k: "tempo30", t: "Tempo 30", svg: ZEICHNUNG.tempo30 },
    { k: "spielstrasse", t: "Spielstraße", bild: "schilder/kat/z325p1.webp" },
    { k: "ampel", t: "Ampel", svg: ZEICHNUNG.ampel },
    { k: "kreisverkehr", t: "Kreisverkehr", bild: "schilder/kat/z215.webp" },
    { k: "baustelle", t: "Baustelle", svg: ZEICHNUNG.baustelle, bis: true },
    { k: "gefahr", t: "Gefahrstelle", svg: ZEICHNUNG.gefahr },
    { k: "notiz", t: "Nur Notiz", svg: ZEICHNUNG.notiz },
  ];
  SK.NOTIZ_MAX = 140;
  SK.NAME_MAX = 80;
  SK.PUNKTE_MAX = 5000;
  SK.MARKIERUNGEN_MAX = 200;
  // W45c: Anfang und Ende werden immer mindestens so weit gekürzt (Schutz der Abholadresse, sonst sehen alle Fahrlehrer der
  // Fahrschule den genauen Startpunkt und der Maps-Link führt hin). Die Datenbank kürzt dasselbe nach (fs_strecken_schutz).
  SK.KUERZEN_MIN = 150;
  SK.REST_MIN_M = 50;              // so viel Strecke muss nach dem Kürzen übrig bleiben
  SK.kuerzWert = function (m) { const n = Number(m); return Math.max(SK.KUERZEN_MIN, isFinite(n) ? Math.round(n) : 0); };
  // Reicht die Länge für das Mindest-Kürzen? (Gesamtlänge in Metern, gewählte Kürzung vorn/hinten)
  SK.langGenug = function (punkte, vonM, bisM) { return SK.laenge(punkte || []) - SK.kuerzWert(vonM) - SK.kuerzWert(bisM) >= SK.REST_MIN_M; };
  SK.GENAU_MAX_M = 25;             // ungenauere Punkte verwerfen
  SK.ABSTAND_MIN_M = 5;            // Punkte näher als 5 m am letzten nicht speichern
  SK.TEMPO_MAX_MS = 70;            // > 250 km/h zwischen zwei Punkten = Sprung, verwerfen
  SK.schild = (k) => SK.SCHILDER.find((s) => s.k === k) || null;
  const escA = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // HTML für ein Schildbild (img oder eingebettete Zeichnung); unbekannter Typ = leere Fläche mit Rand
  SK.schildHTML = function (k, groesse, klasse) {
    const s = SK.schild(k), g = Number(groesse) || 36, cl = klasse ? ` class="${escA(klasse)}"` : "";
    if (!s) return `<span${cl} style="display:inline-block;width:${g}px;height:${g}px;border:2px dashed #b9b9c2;border-radius:8px;" aria-hidden="true"></span>`;
    if (s.bild) return `<img${cl} src="${escA(s.bild)}" alt="" width="${g}" height="${g}" style="width:${g}px;height:${g}px;object-fit:contain;" loading="lazy">`;
    return `<span${cl} style="display:inline-block;width:${g}px;height:${g}px;line-height:0;" aria-hidden="true">${s.svg}</span>`;
  };

  /* ---------- Rechnen mit Koordinaten ---------- */
  const RAD = Math.PI / 180, ERDE = 6371008.8;
  SK.runden = (x) => Math.round(Number(x) * 1e5) / 1e5; // ~1 m
  SK.abstand = function (a, b) { // Meter zwischen [lat, lon] und [lat, lon]
    const p1 = a[0] * RAD, p2 = b[0] * RAD, dp = (b[0] - a[0]) * RAD, dl = (b[1] - a[1]) * RAD;
    const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * ERDE * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  SK.laenge = function (punkte) { let m = 0; for (let i = 1; i < (punkte || []).length; i++) m += SK.abstand(punkte[i - 1], punkte[i]); return m; };
  SK.kmText = (m) => (Math.round((Number(m) || 0) / 100) / 10).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " km";
  SK.meterText = (m) => (m < 1000 ? Math.round(m / 10) * 10 + " m" : SK.kmText(m));
  SK.dauerText = function (ms) { const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000)); const h = Math.floor(s / 3600), mi = Math.floor((s % 3600) / 60), se = s % 60; return h ? `${h}:${String(mi).padStart(2, "0")}:${String(se).padStart(2, "0")}` : `${mi}:${String(se).padStart(2, "0")}`; };

  /* Neuen GPS-Punkt annehmen? pos = { lat, lon, acc (m), t (ms) }, letzter = zuletzt angenommener Punkt oder null.
     Antwort: "ok" | "ungenau" | "nah" | "sprung" | "ungueltig" */
  SK.punktPruefen = function (pos, letzter) {
    if (!pos || !isFinite(pos.lat) || !isFinite(pos.lon) || Math.abs(pos.lat) > 90 || Math.abs(pos.lon) > 180) return "ungueltig";
    if (!(Number(pos.acc) >= 0) || pos.acc > SK.GENAU_MAX_M) return "ungenau";
    if (!letzter) return "ok";
    const d = SK.abstand([letzter.lat, letzter.lon], [pos.lat, pos.lon]);
    if (d < SK.ABSTAND_MIN_M) return "nah";
    const dt = Math.max(0.001, ((pos.t || 0) - (letzter.t || 0)) / 1000);
    if (d / dt > SK.TEMPO_MAX_MS && d > 50) return "sprung";
    return "ok";
  };
  // Ampel für die Anzeige: "gut" (≤ 15 m, frisch), "schwach" (sonst), "kein" (seit 15 s nichts)
  SK.gpsStufe = function (letzteGenauigkeit, msSeitLetztem) {
    if (letzteGenauigkeit == null || msSeitLetztem > 15000) return "kein";
    return letzteGenauigkeit <= 15 && msSeitLetztem <= 6000 ? "gut" : "schwach";
  };

  // Ebene Näherung um einen Bezugspunkt (Meter), reicht für Strecken bis ~100 km
  function ebene(punkte) {
    const lat0 = punkte.length ? punkte[0][0] : 0, k = Math.cos(lat0 * RAD);
    return { x: (p) => p[1] * RAD * ERDE * k, y: (p) => p[0] * RAD * ERDE };
  }
  function abstandZuStrecke(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }
  /* Linie vereinfachen (Douglas-Peucker, Toleranz in Metern). behalten = Indizes, die bleiben müssen (z. B. bei Markierungen).
     Ohne Rekursion (lange Aufnahmen sprengen sonst den Stapel). Gibt neue Liste zurück, Anfang und Ende bleiben immer. */
  SK.vereinfachen = function (punkte, toleranz, behalten) {
    const n = (punkte || []).length; if (n <= 2) return (punkte || []).slice();
    const e = ebene(punkte), xs = punkte.map(e.x), ys = punkte.map(e.y), tol = toleranz == null ? 4 : toleranz;
    const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
    (behalten || []).forEach((i) => { if (i >= 0 && i < n) keep[i] = 1; });
    const stapel = [[0, n - 1]];
    while (stapel.length) {
      const [a, b] = stapel.pop(); let max = -1, idx = -1;
      for (let i = a + 1; i < b; i++) { const d = abstandZuStrecke(xs[i], ys[i], xs[a], ys[a], xs[b], ys[b]); if (d > max) { max = d; idx = i; } }
      if (idx > 0 && max > tol) { keep[idx] = 1; stapel.push([a, idx], [idx, b]); }
    }
    // Pflichtpunkte zwischen a und b: Abschnitte an ihnen teilen (bereits durch keep markiert)
    const aus = []; for (let i = 0; i < n; i++) if (keep[i]) aus.push(punkte[i]); return aus;
  };
  // Index des nächsten Linienpunkts zu einem Punkt
  SK.naechsterIndex = function (punkte, p) { let best = -1, bd = Infinity; for (let i = 0; i < punkte.length; i++) { const d = SK.abstand(punkte[i], p); if (d < bd) { bd = d; best = i; } } return best; };
  // Meter vom Start bis zu jedem Linienpunkt
  SK.kumuliert = function (punkte) { const c = [0]; for (let i = 1; i < punkte.length; i++) c.push(c[i - 1] + SK.abstand(punkte[i - 1], punkte[i])); return c; };
  // Meter vom Start bis zur Stelle einer Markierung (nächster Linienpunkt)
  SK.meterBei = function (punkte, p) { if (!punkte || !punkte.length) return 0; const i = SK.naechsterIndex(punkte, p); return SK.kumuliert(punkte)[i] || 0; };

  /* Anfang und Ende kürzen (Meter). Markierungen außerhalb fallen weg. Antwort { punkte, markierungen, weg } */
  SK.kuerzen = function (punkte, markierungen, vonM, bisM) {
    const c = SK.kumuliert(punkte || []), ges = c[c.length - 1] || 0, a = Math.max(0, Number(vonM) || 0), e = Math.max(0, Number(bisM) || 0);
    if (!punkte || punkte.length < 2 || a + e <= 0) return { punkte: (punkte || []).slice(), markierungen: (markierungen || []).slice(), weg: 0 };
    const lo = Math.min(a, ges), hi = Math.max(lo, ges - e);
    let p = punkte.filter((_, i) => c[i] >= lo && c[i] <= hi);
    if (p.length < 2) { const i0 = c.findIndex((x) => x >= lo); p = punkte.slice(Math.max(0, i0), Math.max(0, i0) + 2); }
    const mk = (markierungen || []).filter((m) => { const x = c[SK.naechsterIndex(punkte, [m.lat, m.lon])] || 0; return x >= lo - 1 && x <= hi + 1; });
    return { punkte: p, markierungen: mk, weg: (markierungen || []).length - mk.length };
  };

  /* Fertig machen zum Speichern: kürzen (mindestens SK.KUERZEN_MIN an jedem Ende), Markierungs-Meter berechnen, Linie
     vereinfachen (Markierungs-Stellen bleiben), runden. Antwort enthält vonM/bisM = tatsächlich gekürzte Meter. */
  SK.zumSpeichern = function (rohPunkte, rohMarkierungen, opts) {
    const o = opts || {};
    const vonM = o.ohneKuerzen ? 0 : SK.kuerzWert(o.vonM), bisM = o.ohneKuerzen ? 0 : SK.kuerzWert(o.bisM);
    const k = SK.kuerzen(rohPunkte, rohMarkierungen, vonM, bisM);
    const behalten = k.markierungen.map((m) => SK.naechsterIndex(k.punkte, [m.lat, m.lon]));
    let linie = SK.vereinfachen(k.punkte, o.toleranz == null ? 4 : o.toleranz, behalten);
    // Sehr lange Aufnahmen: Toleranz verdoppeln, bis die Grenze passt
    let tol = o.toleranz == null ? 4 : o.toleranz;
    while (linie.length > SK.PUNKTE_MAX && tol < 200) { tol *= 2; linie = SK.vereinfachen(k.punkte, tol, behalten); }
    linie = linie.map((p) => [SK.runden(p[0]), SK.runden(p[1])]);
    const markierungen = k.markierungen.map((m) => {
      const r = { typ: String(m.typ || ""), lat: SK.runden(m.lat), lon: SK.runden(m.lon), m: Math.round(SK.meterBei(linie, [m.lat, m.lon])) };
      const t = String(m.notiz || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, SK.NOTIZ_MAX); if (t) r.notiz = t;
      if (m.typ === "baustelle" && /^\d{4}-\d{2}-\d{2}$/.test(m.bis || "")) r.bis = m.bis;
      return r;
    }).sort((a, b) => a.m - b.m);
    return { punkte: linie, markierungen, laenge_m: Math.round(SK.laenge(linie)), weg: k.weg, vonM, bisM };
  };

  /* Prüfung vor dem Speichern (gleiche Grenzen wie die Datenbank). Antwort: null = ok, sonst Text für den Bildschirm */
  SK.pruefen = function (s) {
    if (!s) return "Keine Strecke.";
    const name = String(s.name || "").trim();
    if (!name) return "Bitte einen Namen eingeben.";
    if (name.length > SK.NAME_MAX) return `Der Name ist zu lang (höchstens ${SK.NAME_MAX} Zeichen).`;
    if (!Array.isArray(s.zwecke) || s.zwecke.length > 20 || s.zwecke.some((z) => typeof z !== "string" || !z || z.length > 40)) return "Zwecke bitte neu wählen.";
    if (!Array.isArray(s.punkte) || s.punkte.length < 2) return "Die Strecke ist zu kurz (zu wenige GPS-Punkte).";
    if (s.punkte.length > SK.PUNKTE_MAX) return "Die Strecke ist zu lang für eine Aufnahme.";
    if (s.punkte.some((p) => !Array.isArray(p) || p.length !== 2 || !isFinite(p[0]) || !isFinite(p[1]) || Math.abs(p[0]) > 90 || Math.abs(p[1]) > 180)) return "Ungültige GPS-Punkte.";
    const mk = s.markierungen || [];
    if (!Array.isArray(mk) || mk.length > SK.MARKIERUNGEN_MAX) return "Zu viele Markierungen.";
    for (const m of mk) {
      if (!m || !SK.schild(m.typ)) return "Bitte für jede Markierung ein Schild wählen.";
      if (!isFinite(m.lat) || !isFinite(m.lon)) return "Ungültige Markierung.";
      if (m.notiz != null && String(m.notiz).length > SK.NOTIZ_MAX) return `Notiz zu lang (höchstens ${SK.NOTIZ_MAX} Zeichen).`;
      if (m.typ === "notiz" && !String(m.notiz || "").trim()) return "Bei „Nur Notiz“ bitte einen Text eingeben.";
      if (m.bis != null && !/^\d{4}-\d{2}-\d{2}$/.test(m.bis)) return "Datum bei der Baustelle prüfen.";
    }
    return null;
  };

  /* ---------- Rechte (die Datenbank prüft dasselbe) ---------- */
  SK.VERWALTEN = ["buero", "super_admin"]; // Leitung nur ansehen (Serband 30.11.); eigene Strecken (Verfasser) darf jeder ändern
  SK.darfAendern = function (strecke, profil, uid) {
    if (!strecke || !profil || !profil.rolle || profil.rolle === "entfernt" || profil.aktiv === false) return false;
    if (profil.rolle === "super_admin") return true;
    if (strecke.fahrschule_id && profil.fahrschule_id !== strecke.fahrschule_id) return false;
    return strecke.verfasser_id === uid || SK.VERWALTEN.includes(profil.rolle);
  };

  /* ---------- Links zu Karten-Apps ---------- */
  const ll = (p) => `${SK.runden(p[0])},${SK.runden(p[1])}`;
  // Bis zu n Zwischenpunkte, gleichmäßig nach Strecke verteilt (ohne Start und Ziel); Markierungen sind keine Wegpunkte
  SK.zwischenpunkte = function (punkte, n) {
    const anz = n == null ? 8 : n; if (!punkte || punkte.length < 3 || anz <= 0) return [];
    const c = SK.kumuliert(punkte), ges = c[c.length - 1]; if (!(ges > 0)) return [];
    const aus = []; let j = 1;
    for (let i = 1; i <= anz; i++) {
      const ziel = (ges * i) / (anz + 1);
      while (j < punkte.length - 1 && c[j] < ziel) j++;
      if (j >= punkte.length - 1) break;
      const p = punkte[j]; if (!aus.length || aus[aus.length - 1] !== p) aus.push(p);
    }
    return aus;
  };
  SK.googleMapsUrl = function (punkte, n) {
    if (!punkte || punkte.length < 2) return null;
    const wp = SK.zwischenpunkte(punkte, n == null ? 8 : n);
    const q = [`api=1`, `origin=${encodeURIComponent(ll(punkte[0]))}`, `destination=${encodeURIComponent(ll(punkte[punkte.length - 1]))}`];
    if (wp.length) q.push(`waypoints=${wp.map((p) => encodeURIComponent(ll(p))).join("%7C")}`);
    q.push("travelmode=driving");
    return "https://www.google.com/maps/dir/?" + q.join("&");
  };
  // Plattform grob aus dem Browser: "ios" | "android" | "sonst"
  SK.plattform = function (ua) { const u = String(ua || ""); return /iPhone|iPad|iPod/i.test(u) ? "ios" : /Android/i.test(u) ? "android" : "sonst"; };
  // Andere Karten-App: Navigation zum Startpunkt (geo:/Apple Karten können keine Wegpunkte) – ehrlich so beschriftet
  SK.andereKarteUrl = function (punkte, plattform) {
    if (!punkte || !punkte.length) return null;
    const p = ll(punkte[0]);
    if (plattform === "ios") return `https://maps.apple.com/?daddr=${encodeURIComponent(p)}&dirflg=d`;
    if (plattform === "android") return `geo:${p}?q=${encodeURIComponent(p + "(Start)")}`;
    return `https://www.openstreetmap.org/?mlat=${SK.runden(punkte[0][0])}&mlon=${SK.runden(punkte[0][1])}#map=17/${SK.runden(punkte[0][0])}/${SK.runden(punkte[0][1])}`;
  };
  // Eine Stelle in der Karte zeigen (Markierung)
  SK.stelleUrl = function (lat, lon, plattform, label) {
    const p = `${SK.runden(lat)},${SK.runden(lon)}`;
    if (plattform === "ios") return `https://maps.apple.com/?ll=${encodeURIComponent(p)}&q=${encodeURIComponent(label || "Markierung")}`;
    if (plattform === "android") return `geo:${p}?q=${encodeURIComponent(p + "(" + String(label || "Markierung").replace(/[()]/g, "") + ")")}`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p)}`;
  };

  /* ---------- Linie als SVG (keine Kartenkacheln) ---------- */
  // Rechnet Koordinaten in ein Feld w × h mit Rand; Norden oben, Seitenverhältnis bleibt
  SK.projektion = function (punkte, w, h, rand) {
    const r = rand == null ? 10 : rand, e = ebene(punkte || [[0, 0]]);
    const xs = (punkte || []).map(e.x), ys = (punkte || []).map(e.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const bw = Math.max(1, maxX - minX), bh = Math.max(1, maxY - minY), s = Math.min((w - 2 * r) / bw, (h - 2 * r) / bh);
    const ox = (w - bw * s) / 2, oy = (h - bh * s) / 2;
    return (p) => [ox + (e.x(p) - minX) * s, h - (oy + (e.y(p) - minY) * s)];
  };
  SK.pfadD = function (punkte, proj) { return (punkte || []).map((p, i) => { const [x, y] = proj(p); return (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1); }).join(""); };
  /* Ganzes SVG. opts: { w, h, rand, klein (nur Linie, für Vorschaubilder), markierungen, nummern, farbe } */
  SK.svg = function (punkte, opts) {
    const o = opts || {}, w = o.w || 320, klein = !!o.klein;
    let h = o.h || 200;
    // hAuto: [min, max] – Höhe folgt der Form (hohe Strecken bekommen mehr Platz, flache weniger)
    if (Array.isArray(o.hAuto) && punkte && punkte.length >= 2) { const e = ebene(punkte), xs = punkte.map(e.x), ys = punkte.map(e.y); const r = (Math.max(...ys) - Math.min(...ys) + 1) / (Math.max(...xs) - Math.min(...xs) + 1); h = Math.round(Math.max(o.hAuto[0], Math.min(o.hAuto[1], w * r * 0.9 + 40))); }
    if (!punkte || punkte.length < 2) return `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Keine Linie"></svg>`;
    const proj = SK.projektion(punkte, w, h, o.rand == null ? (klein ? 7 : 22) : o.rand), d = SK.pfadD(punkte, proj);
    const s = proj(punkte[0]), z = proj(punkte[punkte.length - 1]);
    const sw = klein ? 3.2 : 5;
    let x = `<svg class="${klein ? "sk-mini" : "sk-linie"}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escA(o.label || "Form der Strecke")}">`;
    x += `<path d="${d}" fill="none" stroke="var(--sk-linie-rand,#ffffff)" stroke-width="${sw + (klein ? 2.4 : 4)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    x += `<path d="${d}" fill="none" stroke="var(--sk-linie,#2F6B47)" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (!klein && Array.isArray(o.markierungen)) o.markierungen.forEach((m, i) => {
      const [mx, my] = proj([m.lat, m.lon]);
      x += `<g class="sk-mk"><circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="11" fill="var(--sk-mk,#24242A)" stroke="#fff" stroke-width="2.5"/><text x="${mx.toFixed(1)}" y="${(my + 4.3).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="800" fill="#fff" font-family="Manrope,system-ui,sans-serif">${i + 1}</text></g>`;
    });
    const r0 = klein ? 4.2 : 9;
    x += `<circle cx="${s[0].toFixed(1)}" cy="${s[1].toFixed(1)}" r="${r0}" fill="var(--sk-start,#4caf72)" stroke="#fff" stroke-width="${klein ? 1.6 : 3}"/>`;
    if (o.jetzt) { x += `<circle cx="${z[0].toFixed(1)}" cy="${z[1].toFixed(1)}" r="16" fill="#2F7DD1" opacity=".18"/><circle cx="${z[0].toFixed(1)}" cy="${z[1].toFixed(1)}" r="8" fill="#2F7DD1" stroke="#fff" stroke-width="3"/>`; return x + `<text x="${s[0].toFixed(1)}" y="${(s[1] + 3.6).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="800" fill="#fff" font-family="Manrope,system-ui,sans-serif">S</text></svg>`; }
    x += `<rect x="${(z[0] - r0).toFixed(1)}" y="${(z[1] - r0).toFixed(1)}" width="${2 * r0}" height="${2 * r0}" rx="${klein ? 1.5 : 3}" fill="var(--sk-ziel,#24242A)" stroke="#fff" stroke-width="${klein ? 1.6 : 3}"/>`;
    if (!klein) x += `<text x="${s[0].toFixed(1)}" y="${(s[1] + 3.6).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="800" fill="#fff" font-family="Manrope,system-ui,sans-serif">S</text><text x="${z[0].toFixed(1)}" y="${(z[1] + 3.6).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="800" fill="var(--sk-ziel-t,#fff)" font-family="Manrope,system-ui,sans-serif">Z</text>`;
    return x + "</svg>";
  };

  // Suche und Filter in der Liste
  SK.filtern = function (liste, suche, zweck) {
    const q = String(suche || "").trim().toLowerCase();
    return (liste || []).filter((s) => (!zweck || (s.zwecke || []).includes(zweck)) &&
      (!q || String(s.name || "").toLowerCase().includes(q) || (s.zwecke || []).some((z) => SK.zweckText(z).toLowerCase().includes(q)) || String(s.verfasser_vorname || "").toLowerCase().includes(q)));
  };
  SK.datumText = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "")); return m ? `${m[3]}.${m[2]}.${m[1]}` : ""; };

  if (typeof module !== "undefined" && module.exports) module.exports = SK; else wurzel.SK = SK;
})(typeof window !== "undefined" ? window : globalThis);
