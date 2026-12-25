/* Startansicht der App je Rolle (Werkstatt 16, 24.11.2026; seit v219 ohne Büro).
   App und Büro sind getrennt (🗣 Serband 25.12.2026): Das Büro hat eine eigene Seite mit eigener Anmeldung, und kein Weg führt von
   der einen zur anderen. Hier geht es nur noch darum, ob die App in der „Fahrlehrer-Ansicht“ oder in „Fahrschule“ startet.
   - Fahrlehrer: nur die Fahrlehrer-Ansicht. Reine Leitung: nur die Fahrschule. Büro: keine Ansicht (die App zeigt nur einen Hinweis).
   - Leitung, die selbst fährt, und Super-Admin mit Fahrschule wählen in den Einstellungen.
   Gespeichert wird je Gerät und Konto nur ein Wort (eigen oder gesamt) unter der Konto-ID, keine Schülerdaten. Ein früher
   gespeichertes „buero“ bleibt liegen und zählt nicht mehr, dann gilt die Vorgabe.
   Alle früheren Namen bleiben in KS_START, damit eine alte buero.js oder index.html aus dem Zwischenspeicher nicht abstürzt.
   Schnittstelle: KS_START.einbauen(kasten, profil[, optionen]). */
(function (g) {
  "use strict";
  var KEY = "kompass-startseite";        // { "<konto-id>": "eigen" | "gesamt" }
  var WEITER_KEY = "kompass-weiterleitung"; // nur noch der Name (alte Fassungen lesen ihn), wird nicht mehr geschrieben
  var HINWEIS_KEY = "kompass-start-hinweis"; // ebenso
  var MAX_KONTEN = 8;
  var TEXTE = {
    eigen: { titel: "Fahrlehrer-Ansicht", text: "Deine Schüler und Termine" },
    gesamt: { titel: "Fahrschule", text: "Alle Fahrlehrer und Schüler" }
  };

  // Welche Startseiten eine Person haben kann. Die erste ist die Vorgabe (so startet die App heute schon).
  function erlaubt(p) {
    if (!p || p.aktiv === false || !p.rolle) return [];
    if (p.rolle === "super_admin") return p.fahrschule_id ? ["eigen", "gesamt"] : ["eigen"];
    if (p.rolle === "fahrschule_admin") return p.faehrt_selbst === true ? ["eigen", "gesamt"] : ["gesamt"];
    if (p.rolle === "fahrlehrer") return ["eigen"];
    return []; // Büro (arbeitet nicht in der App), unbekannte oder leere Rolle
  }
  function standard(p) { return erlaubt(p)[0] || null; }
  function hatWahl(p) { return erlaubt(p).length > 1; }

  function _alle() {
    try {
      var m = JSON.parse(g.localStorage.getItem(KEY) || "{}");
      return m && typeof m === "object" && !Array.isArray(m) ? m : {};
    } catch (e) { return {}; }
  }
  // Gemerkte Startseite; passt sie nicht (mehr) zur Rolle (auch ein altes „buero“), gilt die Vorgabe.
  function lesen(p) {
    var e = erlaubt(p);
    if (!e.length) return null;
    var w = p.id ? _alle()[p.id] : null;
    return e.indexOf(w) >= 0 ? w : e[0];
  }
  function setzen(p, wert) {
    if (!p || !p.id || erlaubt(p).indexOf(wert) < 0) return false;
    var m = _alle();
    delete m[p.id];
    m[p.id] = wert; // zuletzt gesetzt steht hinten; die ältesten fallen bei mehr als MAX_KONTEN weg
    var k = Object.keys(m);
    while (k.length > MAX_KONTEN) { delete m[k.shift()]; }
    try { g.localStorage.setItem(KEY, JSON.stringify(m)); return true; } catch (e) { return false; }
  }

  function _aufBuero() { return /\/buero(\.html)?$/.test(g.location.pathname); } // auch /buero ohne Endung (GitHub Pages)

  // Früher führten diese Funktionen von der App ins Büro und zurück. Seit v219 tun sie nichts mehr und fassen location nie an.
  function _nein() { return false; }
  function _nichts() { return null; }
  function appTitel(ziel) { return ziel === "gesamt" ? "Fahrschul-Ansicht" : "Fahrlehrer-Ansicht"; }

  function _esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  function _stil() {
    if (g.document.getElementById("ks-start-stil")) return;
    var st = g.document.createElement("style");
    st.id = "ks-start-stil";
    st.textContent =
      ".ks-start{display:grid;gap:10px;text-align:left;}" +
      ".ks-start .ks-kopf b{display:block;font-size:15px;font-weight:800;color:var(--txt,inherit);}" +
      ".ks-start .ks-kopf span{display:block;font-size:13px;line-height:1.4;color:var(--muted,#5a5a65);margin-top:2px;}" +
      ".ks-start .ks-kopf h4{margin:0;}.ks-start .ks-kopf p{margin:4px 0 0;}" +
      ".ks-start .ks-wahl .ks-hier{grid-column:1;font-size:12px;font-weight:700;color:var(--muted,#5a5a65);}" +
      ".ks-start .ks-wahl[aria-pressed=true] .ks-hier{display:none;}" +
      ".ks-start .ks-liste{display:grid;gap:8px;}" +
      ".ks-start .ks-wahl{display:grid;grid-template-columns:1fr auto;align-items:center;column-gap:10px;row-gap:1px;width:100%;box-sizing:border-box;min-height:52px;margin:0;padding:8px 14px;" +
      "border-radius:12px;border:1.5px solid var(--line,#cdcdd5);background:var(--surface,transparent);color:var(--txt,inherit);font:inherit;text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent;}" +
      ".ks-start .ks-wahl .ks-t{grid-column:1;font-weight:700;font-size:15px;line-height:1.25;}" +
      ".ks-start .ks-wahl .ks-s{grid-column:1;font-size:12.5px;line-height:1.35;color:var(--muted,#5a5a65);}" +
      ".ks-start .ks-wahl .ks-haken{grid-column:2;grid-row:1 / span 3;font-size:12.5px;font-weight:800;color:var(--akzent-bright,var(--akzent,#2f6b47));visibility:hidden;white-space:nowrap;}" +
      ".ks-start .ks-wahl[aria-pressed=true]{border-color:var(--akzent,#2f6b47);box-shadow:inset 0 0 0 1.5px var(--akzent,#2f6b47);}" +
      ".ks-start .ks-wahl[aria-pressed=true] .ks-haken{visibility:visible;}" +
      ".ks-start .ks-wahl:focus-visible{outline:3px solid var(--fokus,var(--akzent,#2f6b47));outline-offset:2px;}" +
      ".ks-start .ks-wahl:disabled{opacity:.6;cursor:default;}" +
      ".ks-start.ks-kompakt .ks-wahl{min-height:44px;padding:6px 12px;}" +
      ".ks-start.ks-kompakt .ks-wahl .ks-t{font-size:14px;}" +
      ".ks-start.ks-kompakt .ks-wahl .ks-haken{grid-row:1 / span 2;}" +
      ".ks-start.ks-kompakt .ks-wahl .ks-t{font-weight:600;}" +
      ".ks-start .ks-meldung{margin:0;font-size:13px;line-height:1.4;color:var(--muted,#5a5a65);}" +
      ".ks-start .ks-meldung:empty{display:none;}";
    (g.document.head || g.document.documentElement).appendChild(st);
  }

  // Zeichnet die Wahl in „kasten“. optionen:
  //   hier:     wo man gerade ist ("eigen" oder "gesamt"); Vorgabe: die gemerkte Startseite
  //   wechseln: function(wert) – führt den Wechsel aus (die App wechselt die Ansicht)
  //   kompakt:  true = ohne Erklärzeilen
  // Auf der Büro-Seite (alte buero.js aus dem Zwischenspeicher) bleibt der Kasten leer.
  function einbauen(kasten, profil, optionen) {
    if (!kasten) return false;
    var o = optionen || {};
    var wahl = erlaubt(profil);
    if (wahl.length < 2 || _aufBuero()) { kasten.innerHTML = ""; kasten.hidden = true; return false; }
    _stil();
    var aktuell = lesen(profil);
    var hier = o.hier || aktuell; // wo man gerade ist, kann von der Startseite abweichen (Design-Prüfung W16)
    var kopfId = "ks-kopf-" + Math.random().toString(36).slice(2, 8);
    kasten.hidden = false;
    kasten.innerHTML = '<div class="ks-start' + (o.kompakt ? " ks-kompakt" : "") + '" role="group" aria-labelledby="' + kopfId + '">' +
      (o.kompakt
        ? '<div class="ks-kopf"><b id="' + kopfId + '">Startseite auf diesem Gerät</b><span>Ein Tipp wechselt sofort.</span></div>'
        : '<div class="ks-kopf"><h4 id="' + kopfId + '">Startseite</h4><p>Wo der Kompass auf diesem Gerät startet. Ein Tipp wechselt sofort dorthin.</p></div>') +
      '<div class="ks-liste">' + wahl.map(function (w) {
        return '<button type="button" class="ks-wahl" data-ks-start="' + w + '" aria-pressed="' + (w === aktuell) + '">' +
          '<span class="ks-t">' + _esc(TEXTE[w].titel) + "</span>" +
          (o.kompakt ? "" : '<span class="ks-s">' + _esc(TEXTE[w].text) + "</span>") +
          (w === hier ? '<span class="ks-hier">du bist hier</span>' : "") +
          '<span class="ks-haken">✓ Startseite</span></button>';
      }).join("") + "</div>" +
      '<p class="ks-meldung" role="status" aria-live="polite"></p></div>';
    var meldung = kasten.querySelector(".ks-meldung");
    var knoepfe = [].slice.call(kasten.querySelectorAll("[data-ks-start]"));
    var laeuft = false;
    knoepfe.forEach(function (b) {
      b.addEventListener("click", function () {
        if (laeuft) return; // Doppeltipp: der erste Wechsel läuft noch
        var wert = b.getAttribute("data-ks-start");
        var vorher = lesen(profil);
        var markiere = function (w) { knoepfe.forEach(function (x) { x.setAttribute("aria-pressed", String(x.getAttribute("data-ks-start") === w)); }); };
        var gemerkt = setzen(profil, wert);
        markiere(wert);
        meldung.textContent = (gemerkt ? "Startseite: " : "Nicht gemerkt (Gerätespeicher voll): ") + TEXTE[wert].titel + (wert === hier ? (gemerkt ? ". Gemerkt." : ".") : ". Wechsle …");
        if (wert === hier) return;
        laeuft = true;
        knoepfe.forEach(function (x) { x.disabled = true; });
        // wechseln() gibt false zurück, wenn der Wechsel abgebrochen wurde (z. B. ungespeicherte Eingabe): dann gilt die alte Startseite wieder
        var fertig = function (ergebnis) {
          laeuft = false; knoepfe.forEach(function (x) { x.disabled = false; });
          if (ergebnis === false) { setzen(profil, vorher); markiere(vorher); meldung.textContent = "Nicht gewechselt. Startseite bleibt: " + TEXTE[vorher].titel + "."; }
        };
        try {
          var r = typeof o.wechseln === "function" ? o.wechseln(wert) : false;
          if (r && typeof r.then === "function") r.then(fertig, function () { fertig(); }); else fertig(r);
        } catch (e) { fertig(); }
      });
    });
    return true;
  }

  g.KS_START = { erlaubt: erlaubt, standard: standard, hatWahl: hatWahl, lesen: lesen, ziel: lesen, setzen: setzen, einbauen: einbauen,
    weiter: _nein, weiterMoeglich: _nein, gehe: _nein, zurApp: _nein, appZiel: _nichts, hinweisNehmen: _nichts, appTitel: appTitel,
    HINWEIS_KEY: HINWEIS_KEY, TEXTE: TEXTE, KEY: KEY, WEITER_KEY: WEITER_KEY, bueroNurBueroseite: true };
})(window);
