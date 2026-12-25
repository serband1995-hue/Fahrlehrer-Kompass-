/* Kompass Büro – Rechnungen: reine Rechen- und Textbausteine (R3 T1, 22.12.2026). Ohne Oberfläche, ohne Datenbank (Node-Tests).
   - Offene Posten kommen aus dem Schülerkonto (KR.kontoRechnen): hier wird NICHTS neu bepreist, nur ausgewählt, was noch auf keiner Rechnung steht.
   - Summen rechnet die Datenbank beim Ausstellen selbst noch einmal (gleiche Formel, maßgeblich).
   - DATEV: Buchungsstapel im EXTF-Format (Version 700, Kategorie 21), siehe datevCsv(). */
(function (root) {
  "use strict";

  /* Geld in ganzen Cent, gerundet wie Postgres round(numeric): halb weg von null, ohne Gleitkomma-Fehler (0,29 × 50 = 14,5 → 15). */
  function dezimal(x) {
    const n = Number(x) || 0;
    let t = String(n);
    if (/e/i.test(t)) t = n.toFixed(12);
    const neg = t[0] === "-", [ganz, nach = ""] = t.replace("-", "").split(".");
    return { v: BigInt(ganz + nach) * (neg ? BigInt(-1) : BigInt(1)), s: nach.length };
  }
  const zehnHoch = (s) => BigInt("1" + "0".repeat(s));
  function teileRunden(zaehler, nenner) { // nenner > 0
    const zwei = BigInt(2), a = zaehler < 0 ? -zaehler : zaehler, q = (a * zwei + nenner) / (nenner * zwei);
    return Number(zaehler < 0 ? -q : q);
  }
  function cent(menge, einzel) {
    const a = dezimal(menge), b = dezimal(einzel);
    return teileRunden(a.v * b.v, zehnHoch(a.s + b.s));
  }

  /* Schlüssel einer Leistung aus dem Konto, damit sie nicht zweimal auf eine Rechnung kommt.
     Grundbetrag: einmal je Schüler (auch wenn sich das Vertragsdatum ändert). Paket: je Verkauf. Ausfall: eigener Schlüssel. Sonst: Art + Tag. */
  function quelle(z) {
    if (z.art === "grundbetrag") return "grundbetrag";
    if (z.art === "paket") return "paket|" + z.datum + "|" + z.text;
    if (z.flat) return z.art + "|flat"; // Simulator-Flat: einmal je Schüler, egal an welchem Tag die erste Sitzung war
    if (z.ausfall) return "ausfall|" + z.art + "|" + z.datum; // nicht erschienen oder zu spät abgesagt, berechnet
    return z.art + "|" + z.datum;
  }

  const gueltig = (r) => r && !r.geloescht_am;
  // Ids ausgestellter Rechnungen, zu denen es eine Storno-Rechnung gibt
  function stornierteIds(rechnungen) {
    const s = new Set();
    for (const r of rechnungen || []) if (r && r.art === "storno" && r.status === "ausgestellt" && r.storno_von) s.add(r.storno_von);
    return s;
  }
  /* Schon berechnete Menge je Schlüssel für einen Schüler: ausgestellte, nicht stornierte Rechnungen und (mitEntwuerfen) Entwürfe.
     Ergebnis: Map Schlüssel → { menge, nummern:[…] } */
  function berechnet(rechnungen, sid, o) {
    o = o || {};
    const storniert = stornierteIds(rechnungen), m = new Map();
    for (const r of rechnungen || []) {
      if (!gueltig(r) || r.schueler_id !== sid || r.art === "storno" || r.id === o.ohneId) continue;
      if (r.status === "ausgestellt" ? storniert.has(r.id) : !o.mitEntwuerfen) continue;
      for (const p of r.posten || []) {
        if (!p || !p.quelle) continue;
        const e = m.get(p.quelle) || { menge: 0, nummern: [] };
        e.menge = Math.round((e.menge + (Number(p.menge) || 0)) * 100) / 100;
        e.nummern.push(r.nummer || "Entwurf");
        m.set(p.quelle, e);
      }
    }
    return m;
  }

  /* Leistungen aus dem Konto, die noch auf keiner Rechnung/keinem Entwurf stehen, im Zeitraum von–bis (leer = offen).
     Ohne Preis oder „entfällt“: nicht berechenbar (ohnePreis nennt sie). */
  function offenePosten(konto, rechnungen, sid, o) {
    o = o || {};
    const schon = berechnet(rechnungen, sid, { mitEntwuerfen: true, ohneId: o.ohneId });
    const rest = new Map([...schon].map(([k, v]) => [k, v.menge]));
    const posten = [], ohnePreis = [];
    for (const z of (konto && konto.leistungen) || []) {
      const k = quelle(z);
      let menge = Number(z.menge) || 0;
      const weg = Math.min(menge, rest.get(k) || 0);
      if (weg > 0) { rest.set(k, Math.round((rest.get(k) - weg) * 100) / 100); menge = Math.round((menge - weg) * 100) / 100; }
      if (menge <= 0) continue;
      if ((o.von && z.datum < o.von) || (o.bis && z.datum > o.bis)) continue;
      if (z.fehlt) { ohnePreis.push(z); continue; }
      if (z.entfaellt || !z.einzelCent) continue;
      posten.push({ quelle: k, datum: z.datum, art: z.art, text: z.text + (z.detail ? " (" + z.detail + ")" : ""), menge, einzel_cent: z.einzelCent, cent: cent(menge, z.einzelCent), angenommen: z.angenommen || null });
    }
    return { posten, ohnePreis };
  }

  /* Liegt für eine Leistung dieses Entwurfs schon eine ausgestellte Rechnung vor (mehr berechnet als im Konto)? → Liste { text, nummern } */
  function doppelt(entwurf, konto, rechnungen) {
    // Fahrt und Ausfall desselben Tages gemeinsam zählen: Wird eine berechnete Fahrt später zu „nicht erschienen“ (oder umgekehrt),
    // steht im Konto nur eine der beiden, auf den Rechnungen stünden sonst beide.
    const g = (k) => k.replace(/^ausfall\|/, ""), hat = new Map(), schon = new Map(), jetzt = new Map(), nummern = new Map();
    const plus = (m, k, n) => m.set(k, Math.round(((m.get(k) || 0) + (Number(n) || 0)) * 100) / 100);
    for (const z of (konto && konto.leistungen) || []) plus(hat, g(quelle(z)), z.menge);
    for (const [k, v] of berechnet(rechnungen, entwurf.schueler_id, { ohneId: entwurf.id })) { plus(schon, g(k), v.menge); nummern.set(g(k), (nummern.get(g(k)) || []).concat(v.nummern)); }
    for (const p of entwurf.posten || []) if (p.quelle) plus(jetzt, g(p.quelle), p.menge);
    const aus = [];
    for (const [k, menge] of jetzt) {
      if (!schon.has(k) || schon.get(k) + menge <= (hat.get(k) || 0) + 1e-9) continue;
      aus.push({ text: (entwurf.posten.find((p) => p.quelle && g(p.quelle) === k) || {}).text || k, nummern: [...new Set(nummern.get(k))] });
    }
    return aus;
  }

  /* Fahrten dieses Entwurfs, die es (so oft) nicht mehr gibt: Stunde inzwischen gelöscht, storniert oder verschoben (S1).
     konto = Konto OHNE Paket gerechnet, sonst fehlten auch Fahrten, die nur im Paket stecken. Fahrt und Ausfall desselben Tages zählen gemeinsam.
     → Liste { text, datum, menge, da } (da = so viel steht noch im Konto) */
  function weggefallen(entwurf, konto) {
    const g = (k) => k.replace(/^ausfall\|/, ""), hat = new Map(), jetzt = new Map();
    const plus = (m, k, n) => m.set(k, Math.round(((m.get(k) || 0) + (Number(n) || 0)) * 100) / 100);
    for (const z of (konto && konto.leistungen) || []) plus(hat, g(quelle(z)), z.menge);
    for (const p of entwurf.posten || []) if (p && p.quelle && /^(fahrstunde|ueberland|autobahn|nacht)\|\d{4}-/.test(g(p.quelle))) plus(jetzt, g(p.quelle), p.menge);
    return [...jetzt].filter(([k, n]) => n > (hat.get(k) || 0) + 1e-9)
      .map(([k, n]) => ({ text: (entwurf.posten.find((p) => p && p.quelle && g(p.quelle) === k) || {}).text || k, datum: k.split("|")[1], menge: n, da: hat.get(k) || 0 }));
  }

  /* Dieselbe Leistung über eine andere Quelle schon ausgestellt (nicht storniert)? Paket ↔ Einzelleistung/Grundbetrag/anderes Paket.
     Erlaubt ist nur „über das Paket hinaus“ zu einem berechneten Paket, das im Konto noch gilt. Hier wird nichts verrechnet, nur gemeldet.
     → Liste { text, nummern } */
  function ueberschneidung(entwurf, konto, rechnungen) {
    const istPaket = (q) => q.startsWith("paket|"); // ein Ausfall zählt wie eine Fahrt: er wird zuerst aus dem Paket genommen
    const aktiv = new Set(((konto && konto.leistungen) || []).filter((z) => z.art === "paket").map(quelle));
    const schon = berechnet(rechnungen, entwurf.schueler_id, { ohneId: entwurf.id });
    const aus = [];
    for (const p of entwurf.posten || []) {
      if (!p || !p.quelle) continue;
      const nummern = [];
      for (const [k, v] of schon) {
        if (k === p.quelle) continue; // gleiche Quelle prüft doppelt()
        const hinaus = aktiv.has(k) && p.quelle !== "grundbetrag" && /über das Paket hinaus/.test(p.text || "");
        if (istPaket(p.quelle) || (istPaket(k) && !hinaus)) nummern.push(...v.nummern);
      }
      if (nummern.length) aus.push({ text: p.text || p.quelle, nummern: [...new Set(nummern)] });
    }
    return aus;
  }

  function summen(posten, steuer) {
    const brutto = (posten || []).reduce((a, p) => a + cent(p.menge, p.einzel_cent), 0);
    const satz = steuer && steuer.modus === "regel" ? Number(steuer.satz) || 0 : 0;
    let netto = brutto;
    if (satz > 0) { const s = dezimal(satz), hundert = BigInt(100) * zehnHoch(s.s); netto = teileRunden(BigInt(brutto) * hundert, hundert + s.v); }
    return { brutto_cent: brutto, netto_cent: netto, steuer_cent: brutto - netto, satz };
  }

  const KLEIN_STD = "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet (Kleinunternehmer).";
  // Steuer-Angaben aus den Einstellungen; modus "" = noch nicht gewählt (dann kann nicht ausgestellt werden)
  function steuerAus(einst) {
    const e = einst || {}, m = e.ust_modus;
    if (m === "regel") return { modus: "regel", satz: Number(String(e.ust_satz == null ? "" : e.ust_satz).replace(",", ".")) || 0, hinweis: "" };
    if (m === "klein") return { modus: "klein", satz: 0, hinweis: String(e.hinweis_klein || "").trim() || KLEIN_STD };
    if (m === "frei") return { modus: "frei", satz: 0, hinweis: String(e.hinweis_frei || "").trim() };
    return { modus: "", satz: 0, hinweis: "" };
  }

  // Was fehlt noch, bevor ausgestellt werden kann? (Die Datenbank prüft dasselbe noch einmal.)
  function fehlendes(r, kopf, einst) {
    const l = [], k = kopf || {}, e = r.empfaenger || {}, st = steuerAus(einst);
    if (!String(k.anschrift || "").trim()) l.push("Anschrift der Fahrschule");
    if (!String(k.steuernummer || "").trim() && !String(k.ustid || "").trim()) l.push("Steuernummer oder USt-IdNr. der Fahrschule");
    if (!st.modus) l.push("Umsatzsteuer-Einstellung für Rechnungen");
    if (st.modus === "regel" && !(st.satz > 0 && st.satz < 100)) l.push("Steuersatz");
    if (st.modus === "frei" && !st.hinweis) l.push("Hinweistext zur Steuerbefreiung");
    if (!String(e.name || "").trim()) l.push("Name des Empfängers");
    if (!String(e.anschrift || "").trim()) l.push("Anschrift des Empfängers");
    if (!r.leistung_von || !r.leistung_bis || r.leistung_von > r.leistung_bis) l.push("Leistungszeitraum");
    if (!(r.posten || []).length) l.push("mindestens eine Position");
    else if (!(summen(r.posten, st).brutto_cent > 0)) l.push("Betrag größer als 0 €");
    return l;
  }

  /* ---------- DATEV ---------- */
  const DATEV_STD = { berater: "", mandant: "", konto_debitor: "10000", konto_regel: "8400", konto_klein: "8195", konto_frei: "8100", kontenlaenge: "4" };
  const DATEV_SPALTEN = ["Umsatz (ohne Soll/Haben-Kz)", "Soll/Haben-Kennzeichen", "WKZ Umsatz", "Kurs", "Basis-Umsatz", "WKZ Basis-Umsatz", "Konto", "Gegenkonto (ohne BU-Schlüssel)", "BU-Schlüssel", "Belegdatum", "Belegfeld 1", "Belegfeld 2", "Skonto", "Buchungstext"];
  // Text in Anführungszeichen; führende Formelzeichen entfernen (Tabellenprogramme), Zeilenumbrüche raus
  const txt = (s, max) => '"' + String(s == null ? "" : s).replace(/[\r\n;]+/g, " ").replace(/ {2,}/g, " ").replace(/^[\s=+\-@]+/, "").slice(0, max || 60).replace(/"/g, '""') + '"';
  const betrag = (c) => (Math.abs(c) / 100).toFixed(2).replace(".", ",");
  const ziffern = (s) => String(s || "").replace(/\D/g, "");
  /* Buchungsstapel: eine Zeile je ausgestellter Rechnung mit Datum in [von, bis] (gleiches Kalenderjahr, Wirtschaftsjahr = Kalenderjahr).
     Soll = Forderung (Debitorkonto) an Erlöskonto (Brutto, Automatikkonto, ohne BU-Schlüssel); Storno: gleiches Konto, Kennzeichen H. */
  function datevCsv(rechnungen, o) {
    const e = Object.assign({}, DATEV_STD, o.datev || {});
    const liste = (rechnungen || []).filter((r) => r.status === "ausgestellt" && r.datum >= o.von && r.datum <= o.bis)
      .sort((a, b) => (a.datum + a.nummer).localeCompare(b.datum + b.nummer));
    const d8 = (iso) => String(iso).slice(0, 10).replace(/-/g, "");
    const jetzt = o.jetzt || new Date();
    const zwei = (n, l) => String(n).padStart(l || 2, "0");
    const stempel = "" + jetzt.getFullYear() + zwei(jetzt.getMonth() + 1) + zwei(jetzt.getDate()) + zwei(jetzt.getHours()) + zwei(jetzt.getMinutes()) + zwei(jetzt.getSeconds()) + zwei(jetzt.getMilliseconds(), 3);
    const kopf = ['"EXTF"', 700, 21, '"Buchungsstapel"', 13, stempel, "", '"RE"', '""', '""', ziffern(e.berater), ziffern(e.mandant), o.von.slice(0, 4) + "0101", Number(ziffern(e.kontenlaenge)) || 4, d8(o.von), d8(o.bis), '"Rechnungen"', '""', 1, 0, 0, '"EUR"', "", '""', "", "", '""', "", "", '""', '""'];
    const zeilen = liste.map((r) => {
      const st = r.steuer || {};
      const erloes = st.modus === "regel" ? e.konto_regel : st.modus === "klein" ? e.konto_klein : e.konto_frei;
      const name = (r.empfaenger || {}).name || "";
      return [betrag(r.brutto_cent), r.brutto_cent < 0 ? '"H"' : '"S"', '"EUR"', "", "", '""', ziffern(e.konto_debitor), ziffern(erloes), '""', zwei(Number(r.datum.slice(8, 10))) + zwei(Number(r.datum.slice(5, 7))),
        txt(r.nummer, 36), txt(r.art === "storno" ? r.storno_nummer : "", 36), "", txt((r.art === "storno" ? "Storno " : "") + name, 60)].join(";");
    });
    return { text: [kopf.join(";"), DATEV_SPALTEN.join(";")].concat(zeilen).join("\r\n") + "\r\n", anzahl: liste.length };
  }
  // DATEV erwartet ANSI (Windows-1252), nicht UTF-8
  const CP1252 = { "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "Š": 0x8a, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "–": 0x96, "—": 0x97, "š": 0x9a, "Ž": 0x8e, "ž": 0x9e, "Œ": 0x8c, "œ": 0x9c, "Ÿ": 0x9f };
  function cp1252(text) {
    const aus = [];
    for (const c of String(text).normalize("NFC")) {
      const n = c.codePointAt(0);
      if (n < 0x80 || (n >= 0xa0 && n <= 0xff)) aus.push(n);
      else if (CP1252[c]) aus.push(CP1252[c]);
      else { const b = c.normalize("NFD")[0], m = b.codePointAt(0); aus.push(m < 0x80 ? m : c === "ł" ? 0x6c : c === "Ł" ? 0x4c : c === "đ" ? 0x64 : 0x3f); }
    }
    return Uint8Array.from(aus);
  }

  const api = { quelle, berechnet, offenePosten, doppelt, weggefallen, ueberschneidung, stornierteIds, summen, steuerAus, fehlendes, cent, datevCsv, cp1252, DATEV_STD, DATEV_SPALTEN, KLEIN_STD };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RK = api;
})(typeof self !== "undefined" ? self : this);
