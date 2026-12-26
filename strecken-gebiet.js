/* Gebietskarte – Bildschirm (Bauvertrag B, Abschnitte 4 und 5). Alle Strecken der Fahrschule auf einem Bild, mit den Stellen,
   an denen Schilder eingetragen sind. Eine Zeichnung ohne Straßen, ohne Kartendienst, ohne eigene Abfrage: Alles kommt aus der
   Liste, die strecken.js schon geladen hat. Gerechnet wird in strecken-gebiet-kern.js (GK), hier wird gezeichnet und bedient.
   Aufruf nur aus strecken.js: GB.zeichnen(feld, angaben, rueckrufe), GB.beruehrt(), GB.danach(fn), GB.vergessen(). */
(function () {
  "use strict";
  if (typeof window === "undefined" || !window.SK || !window.GK) return;
  const SK = window.SK, GK = window.GK, GB = {};
  const e = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const S_MAX = 1.5, TIPP_PX = 8, STILL_MS = 120, DOPPELT_MS = 350;
  const r1 = (x) => Math.round(x * 10) / 10;

  /* ---------- Aussehen ---------- */
  (function css() {
    if (document.getElementById("gbCss")) return;
    const s = document.createElement("style"); s.id = "gbCss";
    s.textContent = `
.gb-karte{position:relative;overflow:hidden;overflow:clip;isolation:isolate;height:clamp(230px,calc(100vh - 330px),560px);height:clamp(230px,calc(100dvh - 330px),560px);border-radius:18px;background:var(--str-bild-grund,#EEF2EC);box-shadow:inset 0 0 0 1px var(--s2-rand,#CDCDD5);touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;cursor:grab;--gb-ring:var(--k-akzent,#2F6B47);}
body:not(.light) .gb-karte{--str-bild-grund:#2b323e;--gb-ring:var(--mint-ok,#7fcf9a);}
@media (max-height:520px){.gb-karte{height:max(138px,calc(100vh - 180px));height:max(138px,calc(100dvh - 180px - env(safe-area-inset-bottom)));}}
.gb-karte:focus{outline:none;} .gb-karte:focus-visible{outline:2.5px solid var(--gb-ring);outline-offset:2px;}
.gb-ebene{position:absolute;inset:0;transform-origin:0 0;z-index:1;}
.gb-ebene svg{position:absolute;display:block;max-width:none;overflow:visible;touch-action:none;}
.gb-inhalt{pointer-events:none;} .gb-z:focus{outline:none;} .gb-fokus{opacity:0;} .gb-z:focus-visible .gb-fokus{opacity:1;}
.gb-z text{font-family:var(--k-font-text,"Manrope",system-ui,sans-serif);font-weight:800;}
.gb-nord,.gb-mass{position:absolute;z-index:0;pointer-events:none;color:var(--s2-text2,#5A5A65);}
.gb-nord{left:10px;top:10px;width:20px;height:20px;} .gb-nord svg{width:20px;height:20px;display:block;}
.gb-mass{left:12px;bottom:10px;font-size:11px;font-weight:700;line-height:1;}
.gb-mass i{display:block;height:5px;margin-top:3px;border:1.5px solid currentColor;border-top:0;box-sizing:border-box;}
.gb-k{position:absolute;z-index:2;width:44px;height:44px;padding:0;border:0;background:transparent;color:var(--s2-tinte,#24242A);display:flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:800;letter-spacing:-.01em;-webkit-text-size-adjust:none;text-size-adjust:none;}
.gb-k::before{content:"";position:absolute;inset:3px;z-index:-1;border-radius:12px;background:var(--s2-karte,#fff);box-shadow:0 0 0 1px var(--s2-rand,#CDCDD5);}
.gb-k:active::before{filter:brightness(.94);}
.gb-k svg{width:16px;height:16px;} .gb-k:disabled{color:var(--s2-text2,#5A5A65);} .gb-k:disabled svg{opacity:.35;}
.gb-k:focus{outline:none;} .gb-k:focus-visible::before{box-shadow:0 0 0 2.5px var(--gb-ring);}
.gb-alles{right:6px;top:6px;} .gb-plus{right:6px;bottom:6px;} .gb-minus{right:52px;bottom:6px;}
.gb-nur{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 2px 8px;font-size:13.5px;font-weight:600;color:var(--s2-text2,#5A5A65);}
.gb-nur span{min-width:0;overflow-wrap:anywhere;}
.gb-nur button{flex:0 0 auto;min-height:44px;padding:0 4px;border:0;background:transparent;color:var(--k-akzent,#2F6B47);font-weight:800;font-size:13.5px;}
body:not(.light) .gb-nur button,body:not(.light) .gb-link{color:var(--mint-ok,#7fcf9a);}
.gb-chips{margin-bottom:10px;}
.gb-chips .str-z{display:inline-flex;align-items:center;gap:7px;padding:0 13px 0 11px;} .gb-chips .str-z:first-child{padding:0 14px;}
.gb-chips .str-z b{margin-left:0;} .gb-chips img,.gb-chips .str-z>span{flex:0 0 auto;}
.gb-text{margin:12px 2px 0;font-size:13px;line-height:1.45;color:var(--s2-text2,#5A5A65);}
.gb-text p{margin:0 0 5px;} .gb-text .gb-zahl{font-size:14.5px;font-weight:700;color:var(--s2-tinte,#24242A);} .gb-text .gb-vor{color:var(--s2-tinte,#24242A);font-weight:600;}
.gb-anfang{padding:13px 15px;border-radius:16px;background:var(--s2-karte,#fff);border:1px solid var(--s2-rand,#CDCDD5);margin:0 0 12px;color:var(--s2-tinte,#24242A);}
.gb-anfang b{display:block;font-size:15.5px;font-weight:800;line-height:1.3;} .gb-anfang p{margin:3px 0 0;font-size:13.5px;line-height:1.45;color:var(--s2-text2,#5A5A65);}
@media (orientation:landscape) and (max-height:520px){.gb-neben{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.7fr);gap:12px;} .gb-neben .gb-anfang{margin:0;align-self:start;}}
.gb-link{display:inline-flex;align-items:center;min-height:44px;margin:0 2px;padding:0;border:0;background:transparent;color:var(--k-akzent,#2F6B47);font-size:13.5px;font-weight:800;text-align:left;}
.gb-statt{text-align:center;padding:34px 14px 14px;color:var(--s2-text2,#5A5A65);font-size:14.5px;line-height:1.5;} .gb-statt p{margin:0 auto 14px;max-width:34em;}
.gb-blatt,.gb-blatt *:not(svg):not(svg *){font-family:var(--k-font-text,"Manrope",system-ui,sans-serif) !important;}
.gb-blatt{color:var(--txt);}
.gb-kopf{display:flex;align-items:center;gap:14px;margin:0 40px 14px 0;min-height:46px;} .gb-kopf>div{min-width:0;}
.gb-kopf h2{margin:0;font-size:19px;font-weight:800;line-height:1.2;color:var(--txt);overflow-wrap:anywhere;}
.gb-kopf p{margin:3px 0 0;font-size:13.5px;line-height:1.35;color:var(--muted);}
.gb-zeile{display:flex;align-items:center;gap:12px;width:100%;min-height:56px;padding:9px 4px;border:0;border-top:1px solid var(--line);background:transparent;color:var(--txt);text-align:left;box-sizing:border-box;}
.gb-zeile:last-of-type{border-bottom:1px solid var(--line);}
.gb-zeile>span{flex:1;min-width:0;} .gb-zeile>.gb-bild{flex:0 0 36px;line-height:0;}
.gb-zeile b{display:block;font-size:14.5px;font-weight:700;line-height:1.3;overflow-wrap:anywhere;} .gb-zeile small{display:block;margin-top:2px;font-size:13px;line-height:1.35;color:var(--muted);overflow-wrap:anywhere;}
.gb-zeile i{flex:0 0 auto;font-style:normal;color:var(--muted);font-size:20px;}
.gb-zur{flex:0 0 auto;min-height:44px;padding:0 13px;border-radius:12px;border:1px solid var(--line);background:var(--surface);color:var(--txt);font-size:13.5px;font-weight:800;white-space:nowrap;}
.gb-ansehen{width:100%;min-height:48px;margin-top:14px;border-radius:14px;border:1px solid var(--line);background:var(--surface);color:var(--txt);font-size:14.5px;font-weight:800;}
`;
    document.head.appendChild(s);
  })();

  /* ---------- Zustand (nur im Arbeitsspeicher) ---------- */
  let daten = null;   // { quelle, filterText, kennung, bau, stellen }
  let aus = null;     // gemerkter Ausschnitt { lat, lon, s, filterText }
  let chip = "";      // gewählte Schildart, "" = alle, ANDERE = unbekannte Arten
  let wahl = null;    // { art: "stelle", typ, orte } | { art: "linie", ids }
  let fokus = null;   // Tastatur: { art: "karte" } | { art: "knopf", k } | { art: "stelle", … }
  let ro = null;      // höchstens ein Beobachter für die Größe
  let B = null;       // laufendes Bild { feld, karte, ebene, w, h, a, g, gruppen, stellen, o, cb, sMin }
  let warte = null;   // läuft nach dem Loslassen
  const finger = new Map(); let geste = null, bildAngefordert = 0, stillUhr = null;
  let blattSeit = 0;
  const ANDERE = "?";
  const chipVon = (typ) => (SK.schild(typ) ? typ : ANDERE);
  const nameVon = (typ) => { if (typ === "notiz") return "Notiz"; const s = SK.schild(typ); return s ? s.t : "Anderes Schild"; };
  const anzahl = (n, eins, viele) => n + " " + (n === 1 ? eins : viele);
  const eingetragen = (st) => "in " + anzahl(st.strecken, "Strecke", "Strecken") + " eingetragen";
  const gross = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const heute = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  function oeffne(url) { if (!url) return; try { window.open(url, "_blank", "noopener"); } catch (x) { location.href = url; } }

  function datenHolen(o) {
    if (daten && daten.quelle === o.quelle && daten.filterText === o.filterText) return;
    // Zählt, was gezeigt wird: die gefilterte Liste. geaendert_am ist nur ein Datum, deshalb die Schilder selbst.
    const kennung = JSON.stringify((o.strecken || []).map((s) => (s ? [s.id, s.name, s.laenge_m, Array.isArray(s.punkte) ? s.punkte.length : 0, JSON.stringify(s.markierungen)] : null)));
    if (daten && daten.kennung === kennung) { daten.quelle = o.quelle; daten.filterText = o.filterText; return; }
    const bau = GK.bauen(o.strecken);
    daten = { quelle: o.quelle, filterText: o.filterText, kennung, bau, stellen: GK.stellen(bau.marken) };
  }
  // Eine Stelle an ihren Einträgen wiedererkennen. Die Nummer reicht nicht: Sie verschiebt sich, wenn jemand ein Schild entfernt.
  const eintragNr = (x) => x.sid + " " + x.lat + " " + x.lon;
  const merkmal = (st) => ({ art: "stelle", typ: st.typ, orte: new Set(st.eintraege.map(eintragNr)) });
  const istStelle = (st, w) => !!w && w.art === "stelle" && st.typ === w.typ && st.eintraege.some((x) => w.orte.has(eintragNr(x)));

  /* ---------- Schnittstelle ---------- */
  GB.beruehrt = () => finger.size > 0 && !!B && B.karte.isConnected;
  GB.danach = function (fn) { if (!GB.beruehrt()) { fn(); return; } warte = fn; };
  GB.vergessen = function () { abbauen(); daten = null; aus = null; chip = ""; wahl = null; fokus = null; };
  function abbauen() {
    if (ro) { ro.disconnect(); ro = null; }
    clearTimeout(stillUhr); stillUhr = null; if (bildAngefordert) cancelAnimationFrame(bildAngefordert); bildAngefordert = 0;
    finger.clear(); geste = null; warte = null; B = null;
  }

  GB.zeichnen = function (feld, o, cb) {
    abbauen();
    if (!feld) return;
    const strecken = o.strecken || [], filterText = o.filterText || "";
    datenHolen({ strecken, quelle: o.quelle, filterText });
    const { bau, stellen } = daten;
    const nur = (knopf) => (filterText ? `<div class="gb-nur"><span>Nur: ${e(filterText)}</span>${knopf ? `<button type="button" data-gb="alle">Alle zeigen</button>` : ""}</div>` : "");
    const statt = (text, art, knopf, zeile) => { feld.innerHTML = `${zeile || ""}<div class="gb-statt" role="status"><p>${text}</p>${art ? `<button type="button" class="str-zweit" data-gb="${art}">${knopf}</button>` : ""}</div>`; knoepfe(feld, cb); };
    if (!strecken.length) {
      if (o.alle) statt("Keine Strecke passt zu dieser Auswahl.", "alle", "Alle zeigen", nur(false));
      else if (o.frisch) statt("Noch keine Karte. Nimm eine Strecke auf und merke dir unterwegs die Schilder. Daraus entsteht hier die Karte für alle Kollegen.", o.darfAufnehmen ? "aufnehmen" : "", "Strecke aufnehmen");
      else if (o.laedt) statt("Strecken laden …");
      else statt("Die Strecken sind gerade nicht da. Dafür braucht die App einmal Internet.", "laden", "Nochmal laden");
      return;
    }
    if (!bau.linien.length) { statt("Diese Strecken lassen sich nicht zeichnen.", "", "", nur(true)); return; }

    const zahl = new Map(); stellen.forEach((st) => { const k = chipVon(st.typ); zahl.set(k, (zahl.get(k) || 0) + 1); });
    if (chip && !zahl.has(chip)) chip = "";
    const arten = SK.SCHILDER.map((s) => s.k).concat(ANDERE).filter((k) => zahl.has(k));
    const chipHTML = (k, innen) => `<button type="button" class="str-z${chip === k ? " on" : ""}" data-gbchip="${e(k)}" aria-pressed="${chip === k}">${innen}</button>`, leer = !stellen.length;
    feld.innerHTML = `${nur(true)}
      ${stellen.length ? `<div class="str-zwecke gb-chips" role="group" aria-label="Nach Schild filtern">${chipHTML("", `Alle<b>${stellen.length}</b>`)}${arten.map((k) => chipHTML(k, `${SK.schildHTML(k, 20)}${e(k === ANDERE ? "Anderes" : nameVon(k))}<b>${zahl.get(k)}</b>`)).join("")}</div>` : ""}
      <div${leer ? ' class="gb-neben"' : ""}>${leer ? `<div class="gb-anfang" role="note"><b>Noch keine Schilder</b><p>Öffne eine eigene Strecke, tippe auf Bearbeiten und dann auf Schild nachtragen.</p></div>` : ""}
      <div class="gb-karte" id="gbKarte" tabindex="0" role="group" aria-label="Gebietskarte. Pfeiltasten schieben, Plus und Minus vergrößern und verkleinern, Null zeigt alles.">
        <div class="gb-nord" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="M10 1.5 14 9.5 10 7.6 6 9.5Z" fill="currentColor"/><text x="10" y="18.6" text-anchor="middle" font-size="9" font-weight="800" fill="currentColor">N</text></svg></div>
        <div class="gb-mass" aria-hidden="true"><span></span><i></i></div>
        <div class="gb-ebene"></div>
        <button type="button" class="gb-k gb-alles" data-gbk="alles" aria-label="Alles zeigen">Alles</button>
        <button type="button" class="gb-k gb-minus" data-gbk="minus" aria-label="Verkleinern"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8h11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
        <button type="button" class="gb-k gb-plus" data-gbk="plus" aria-label="Vergrößern"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8h11M8 2.5v11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
      </div></div>
      <div class="gb-text"></div>
      <button type="button" class="gb-link" data-gb="google">Diese Gegend in Google Maps</button>
      ${o.darfAufnehmen ? `<button type="button" class="str-zweit" data-gb="aufnehmen">Strecke aufnehmen</button>` : ""}`;
    knoepfe(feld, cb);
    const karte = feld.querySelector(".gb-karte"), ebene = karte.querySelector(".gb-ebene");
    B = { feld, karte, ebene, w: 0, h: 0, a: null, g: null, gruppen: [], o: { strecken, filterText, alle: o.alle || 0, frisch: !!o.frisch }, cb, sMin: 0 };
    // Je Schildart steht das Bild nur einmal da, jedes Zeichen holt es sich mit <use>. Beim Nachzeichnen bleibt es stehen.
    ebene.innerHTML = `<svg aria-hidden="false"><defs>${SK.SCHILDER.filter((s) => zahl.has(s.k)).map((s) => `<symbol id="gb-${s.k}" viewBox="0 0 100 100">${s.bild ? `<image href="${e(s.bild)}" width="100" height="100" preserveAspectRatio="xMidYMid meet"/>` : s.svg}</symbol>`).join("")}</defs><g class="gb-inhalt"></g></svg>`;
    chipFilter(); bedienen(B);
    feld.querySelectorAll("[data-gbchip]").forEach((b) => b.addEventListener("click", () => {
      chip = b.dataset.gbchip; feld.querySelectorAll("[data-gbchip]").forEach((x) => { const an = x.dataset.gbchip === chip; x.classList.toggle("on", an); x.setAttribute("aria-pressed", String(an)); });
      chipFilter(); if (B.a) { if (chip && !treffer()) aufTreffer(); else male(); }
    }));
    { const an = feld.querySelector(".gb-chips .on"); if (an && chip) an.parentNode.scrollLeft = Math.max(0, an.offsetLeft - 60); }
    messen();
    if (typeof ResizeObserver === "function") { const mein = new ResizeObserver(() => { if (!feld.isConnected || !B || B.karte !== karte) { mein.disconnect(); if (ro === mein) ro = null; return; } messen(); }); ro = mein; mein.observe(karte); }
    fokusZurueck();
  };
  // Liegt eine passende Stelle im Bild? Sonst den Ausschnitt auf alle Treffer setzen, mindestens 1 km breit.
  const treffer = () => B.stellen.some((st) => GK.sichtbar(B.a, { minX: st.x, maxX: st.x, minY: st.y, maxY: st.y }, B.w, B.h, 0, 0));
  function aufTreffer() {
    const x = B.stellen.map((st) => st.x), y = B.stellen.map((st) => st.y), rand = (l) => { const a = Math.min(...l), b = Math.max(...l), m = (a + b) / 2, h = Math.max(500, (b - a) / 2); return [m - h, m + h]; };
    const [minX, maxX] = rand(x), [minY, maxY] = rand(y); setzen(GK.passend({ minX, maxX, minY, maxY }, B.w, B.h), true);
  }
  function chipFilter() { B.stellen = chip ? daten.stellen.filter((st) => chipVon(st.typ) === chip) : daten.stellen; }

  function knoepfe(feld, cb) {
    feld.querySelectorAll("[data-gb]").forEach((b) => b.addEventListener("click", () => {
      const k = b.dataset.gb;
      if (k === "alle") cb.alleZeigen(); else if (k === "aufnehmen") cb.aufnehmen(); else if (k === "laden") cb.laden(); else if (k === "google") gegend();
    }));
  }
  // Mitte der Nutzfläche (ohne den Rand für die Knöpfe) in Pixeln
  function mitte() { const r = GK.rand(B.h); return [(r.links + B.w - r.rechts) / 2, (r.oben + B.h - r.unten) / 2]; }
  function ortBei(px, py) { return daten.bau.ebene.von([B.a.x + (px - B.w / 2) / B.a.s, B.a.y - (py - B.h / 2) / B.a.s]); }
  function gegend() {
    if (!B || !B.a) return;
    const [x, y] = mitte(), p = ortBei(x, y), z = Math.log2(156543.03 * Math.cos(p[0] * Math.PI / 180) * B.a.s);
    oeffne(`https://www.google.com/maps/@?api=1&map_action=map&center=${SK.runden(p[0])},${SK.runden(p[1])}&zoom=${Math.max(10, Math.min(18, Math.round(z)))}`);
  }

  /* ---------- Größe und Ausschnitt ---------- */
  function messen() {
    const w = B.karte.clientWidth, h = B.karte.clientHeight;
    if (w < 1 || h < 1 || (w === B.w && h === B.h)) return;
    const { bau, stellen } = daten; B.w = w; B.h = h;
    const passend = GK.passend(bau.grenzen, w, h), anfang = GK.anfang(stellen, bau.grenzen, w, h);
    B.sMin = passend.s;
    let a = B.a;
    if (!a && aus && aus.filterText === B.o.filterText) {
      const [x, y] = bau.ebene.zu([aus.lat, aus.lon]), alt = GK.begrenzen({ x, y, s: aus.s }, bau.grenzen, w, h);
      if (bau.linien.some((l) => GK.sichtbar(alt, l.box, w, h, 0, 0))) a = alt;
    }
    B.a = a ? GK.begrenzen(a, bau.grenzen, w, h) : anfang;
    if (geste) gesteNeu();
    male();
  }
  function merken() { const p = daten.bau.ebene.von([B.a.x, B.a.y]); aus = { lat: p[0], lon: p[1], s: B.a.s, filterText: B.o.filterText }; }

  // Ist gerade das ganze Gebiet im Bild? Und steht darin eine Zahl? Danach richtet sich ein Satz unter der Karte.
  function allesDa() { const g = daten.bau.grenzen, a = B.a, x = B.w / 2 / a.s + 1 / a.s, y = B.h / 2 / a.s + 1 / a.s; return g.minX >= a.x - x && g.maxX <= a.x + x && g.minY >= a.y - y && g.maxY <= a.y + y; }
  const zahlDa = () => B.gruppen.some((g) => g.stellen.length > 1 && !g.reihe && GK.sichtbar(B.a, { minX: g.x, maxX: g.x, minY: g.y, maxY: g.y }, B.w, B.h, 0, 0));
  function texte() {
    const { bau, stellen } = daten, o = B.o, n = o.strecken.length, t = [];
    if (!stellen.length) t.push(["", `${n === 1 ? "Das ist 1 Strecke" : `Das sind ${n} Strecken`} der Fahrschule von oben, ohne Straßen.`]);
    else {
      if (n <= 3 && !o.filterText) t.push(["gb-vor", "Das ist erst ein kleiner Teil vom Prüfungsgebiet. Mit jeder Strecke wächst die Karte."]);
      t.push(["gb-zahl", `${anzahl(n, "Strecke", "Strecken")}, ${anzahl(stellen.length, "Stelle", "Stellen")} erfasst.`]);
      if (zahlDa()) t.push(["", "Eine Zahl heißt: so viele Stellen. Tippe darauf."]);
      else if (!allesDa()) t.push(["", "Tippe auf „Alles“, dann siehst du das ganze Gebiet."]);
      if (bau.ohne) t.push(["", `Gestrichelt: Hier hat noch niemand Schilder eingetragen (${anzahl(bau.ohne, "Strecke", "Strecken")}).`]);
      t.push(["", "Wo nichts steht, weiß die App nichts. Dort können trotzdem Schilder sein."]);
      t.push(["", "Die Zeichen zeigen die Stelle nur ungefähr, nicht genau das Schild."]);
    }
    if (o.alle >= 500) t.push(["", "Gezeigt werden die 500 neuesten Strecken."]);
    if (!o.frisch) t.push(["", "Das ist der zuletzt geladene Stand."]);
    const html = t.map(([k, x]) => `<p${k ? ` class="${k}"` : ""}>${e(x)}</p>`).join("");
    if (html !== B.text) { B.text = html; B.feld.querySelector(".gb-text").innerHTML = html; }
  }

  /* ---------- Zeichnen ----------
     Gezeichnet wird um eine Kartenbreite und Kartenhöhe über den Rand hinaus (B.g = gezeichneter Stand).
     Beim Schieben und Zoomen bewegt sich nur die Ebene; käme ungezeichnete Fläche ins Bild, wird sofort neu gezeichnet. */
  function male() {
    const { w, h, a } = B, { bau } = daten;
    const alt = document.activeElement, altZ = alt && alt.closest && B.ebene.contains(alt) ? alt.closest("[data-gbz]") : null;
    const altMerk = altZ ? merkmal(B.gruppen[+altZ.dataset.gbz].stellen[0]) : null;
    B.g = { x: a.x, y: a.y, s: a.s }; B.gruppen = GK.gruppen(B.stellen, a.s);
    const svg = B.ebene.querySelector("svg");
    svg.setAttribute("viewBox", `${-w} ${-h} ${3 * w} ${3 * h}`); svg.setAttribute("width", 3 * w); svg.setAttribute("height", 3 * h); svg.style.left = -w + "px"; svg.style.top = -h + "px";
    let voll = "", punkt = "", wVoll = "", wPunkt = "";
    for (const l of bau.linien) {
      if (!GK.sichtbar(a, l.box, w, h, w, h)) continue;
      const pk = GK.liniePx(l, a, bau.ebene); let d = "";
      for (let i = 0; i < pk.length; i++) d += (i ? "L" : "M") + r1(pk[i][0] + w / 2) + " " + r1(pk[i][1] + h / 2);
      if (l.leer) punkt += d; else voll += d;
      if (wahl && wahl.art === "linie" && wahl.ids.includes(l.id)) { if (l.leer) wPunkt += d; else wVoll += d; }
    }
    const pfad = (d, farbe, breite, strich) => (d ? `<path d="${d}" stroke="${farbe}" stroke-width="${breite}"${strich ? ` stroke-dasharray="${strich}"` : ""}/>` : "");
    const LINIE = "var(--sk-linie,#2F6B47)", RAND = "var(--sk-linie-rand,#fff)";
    B.karte.querySelector(".gb-inhalt").innerHTML = `<g class="gb-linien" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g opacity=".8">${pfad(voll + punkt, RAND, 4)}${pfad(voll, LINIE, 2)}${pfad(punkt, LINIE, 2.5, "3 5")}</g>${pfad(wVoll + wPunkt, RAND, 7)}${pfad(wVoll, LINIE, 4)}${pfad(wPunkt, LINIE, 4, "4 8")}</g><g class="gb-zeichen">${B.gruppen.map(zeichen).join("")}</g>`;
    lage();
    const m = GK.massstab(a.s, 90), mass = B.karte.querySelector(".gb-mass"); mass.firstElementChild.textContent = m.text; mass.lastElementChild.style.width = Math.round(m.px) + "px";
    B.karte.querySelector(".gb-plus").disabled = a.s >= S_MAX - 1e-6; B.karte.querySelector(".gb-minus").disabled = a.s <= B.sMin * (1 + 1e-6);
    merken(); texte();
    if (altMerk) { const neu = zeichenZu(altMerk); (neu || B.karte).focus({ preventScroll: true }); }
  }
  const schildAn = (typ, x, y, g) => (SK.schild(typ) ? `<use href="#gb-${typ}" x="${r1(x - g / 2)}" y="${r1(y - g / 2)}" width="${g}" height="${g}"/>`
    : `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(g / 2 - 2)}" fill="none" stroke="#85858f" stroke-width="2" stroke-dasharray="4 3"/>`);
  function zeichen(g, i) {
    const { w, h, a } = B, x = (g.x - a.x) * a.s + w / 2, y = (a.y - g.y) * a.s + h / 2;
    if (x < -w - 45 || x > 2 * w + 45 || y < -h - 25 || y > 2 * h + 25) return "";
    const st = g.stellen, n = st.length, da = x >= 0 && x <= w && y >= 0 && y <= h, GRAU = "#C4C4CC";
    const gewaehlt = st.some((q) => istStelle(q, wahl)), tag = heute();
    let name, bild, halbB = 16, halbH = 16;
    if (n === 1) {
      name = nameVon(st[0].typ) + ", " + eingetragen(st[0]);
      bild = `<circle r="16" fill="#fff" stroke="${GRAU}"/>${schildAn(st[0].typ, 0, 0, 26)}`;
      if (GK.vorbei(st[0], tag)) bild = `<g opacity=".45">${bild}</g>`;
    } else {
      name = anzahl(n, "Stelle", "Stellen") + (n <= 3 ? ": " + st.map((q) => nameVon(q.typ)).join(", ") : "");
      if (g.reihe) {
        halbB = n * 12 + 3;
        bild = `<rect x="${-halbB}" y="-16" width="${2 * halbB}" height="32" rx="16" fill="#fff" stroke="${GRAU}"/>${st.map((q, j) => `<g${GK.vorbei(q, tag) ? ' opacity=".45"' : ""}>${schildAn(q.typ, (j - (n - 1) / 2) * 24, 0, 22)}</g>`).join("")}`;
      } else {
        halbB = halbH = 17; const t = String(n);
        if (st.every((q) => q.typ === st[0].typ)) { const b = Math.max(18, 8 + t.length * 7); bild = `<circle r="17" fill="#fff" stroke="${GRAU}"/>${schildAn(st[0].typ, 0, 0, 25)}<rect x="${19 - b}" y="4" width="${b}" height="17" rx="8.5" fill="#24242A" stroke="#fff" stroke-width="1.5"/><text x="${19 - b / 2}" y="16.2" text-anchor="middle" font-size="11" fill="#fff">${t}</text>`; }
        else bild = `<circle r="17" fill="#fff" stroke="${GRAU}"/><text y="${t.length > 2 ? 4.3 : 5}" text-anchor="middle" font-size="${t.length > 2 ? 12 : 14}" fill="#24242A">${t}</text>`;
      }
    }
    const ring = (kl, weit) => `<rect class="${kl}" x="${-halbB - weit}" y="${-halbH - weit}" width="${2 * (halbB + weit)}" height="${2 * (halbH + weit)}" rx="${halbH + weit}" fill="none" stroke="var(--gb-ring)" stroke-width="2.5"/>`;
    return `<g class="gb-z" data-gbz="${i}" data-n="${n}" role="button"${da ? ' tabindex="0"' : ' aria-hidden="true"'} aria-label="${e(name)}" transform="translate(${r1(x)} ${r1(y)})">${ring("gb-fokus", 4.5)}${gewaehlt ? ring("gb-ring", 1.5) : ""}${bild}</g>`;
  }
  // Ebene vom gezeichneten Stand auf den jetzigen Ausschnitt schieben: Bild = f * Punkt + t
  function versatz(a) { const f = a.s / B.g.s; return { f, x: (B.g.x - a.x) * a.s + B.w / 2 * (1 - f), y: (a.y - B.g.y) * a.s + B.h / 2 * (1 - f) }; }
  const alsCss = (v) => `matrix(${v.f},0,0,${v.f},${v.x},${v.y})`;
  function lage() { const v = versatz(B.a), still = v.f === 1 && !v.x && !v.y; B.ebene.style.transform = still ? "none" : alsCss(v); return v; }
  const gedeckt = (v) => -v.x / v.f >= -B.w && (B.w - v.x) / v.f <= 2 * B.w && -v.y / v.f >= -B.h && (B.h - v.y) / v.f <= 2 * B.h;

  function setzen(a, sanft) {
    const vor = B.a; clearTimeout(stillUhr);
    B.a = GK.begrenzen(a, daten.bau.grenzen, B.w, B.h); male();
    if (!sanft || !B.ebene.animate || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    const v = versatz(vor); if (!gedeckt(v)) return; // sonst wäre am Rand kurz Leere zu sehen
    B.ebene.animate([{ transform: alsCss(v) }, { transform: "matrix(1,0,0,1,0,0)" }], { duration: 170, easing: "ease-out" });
  }
  function knopf(k) {
    if (!B || !B.a) return;
    if (k === "alles") { setzen(GK.passend(daten.bau.grenzen, B.w, B.h), true); return; }
    const [x, y] = mitte(); setzen(GK.zoomen(B.a, k === "plus" ? 2 : 0.5, x, y, B.w, B.h), true);
  }

  /* ---------- Finger, Maus, Tastatur ---------- */
  function gesteNeu() { const p = [...finger.values()].slice(0, 2).map((q) => ({ x: q.x, y: q.y })); geste = Object.assign(geste || { tipp: false }, { a: B.a, p }); }
  function bedienen(b) {
    const k = b.karte, imKnopf = (t) => !!(t && t.closest && t.closest("button"));
    const ort = (ev) => { const r = k.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
    k.addEventListener("pointerdown", (ev) => {
      if (B !== b || !b.a || imKnopf(ev.target) || (ev.pointerType === "mouse" && ev.button !== 0)) return;
      try { k.setPointerCapture(ev.pointerId); } catch (x) { /* Zeiger schon wieder weg */ }
      finger.set(ev.pointerId, ort(ev));
      if (finger.size === 1) geste = { tipp: true }; else geste.tipp = false;
      gesteNeu();
    });
    k.addEventListener("pointermove", (ev) => {
      if (B !== b || !finger.has(ev.pointerId)) return;
      finger.set(ev.pointerId, ort(ev));
      if (!bildAngefordert) bildAngefordert = requestAnimationFrame(() => { bildAngefordert = 0; if (B === b) bewegen(); });
    });
    const los = (ev, tippErlaubt) => {
      if (B !== b || !finger.has(ev.pointerId)) return;
      if (tippErlaubt) finger.set(ev.pointerId, ort(ev));
      if (bildAngefordert) { cancelAnimationFrame(bildAngefordert); bildAngefordert = 0; }
      bewegen();
      const p = finger.get(ev.pointerId), tipp = tippErlaubt && geste.tipp && finger.size === 1;
      finger.delete(ev.pointerId);
      if (finger.size) { gesteNeu(); return; }
      geste = null; clearTimeout(stillUhr);
      if (b.a.x !== b.g.x || b.a.y !== b.g.y || b.a.s !== b.g.s) male();
      if (warte) { const f = warte; warte = null; f(); if (!tipp) return; }
      if (tipp && B && B.a) tippen(p.x, p.y);
    };
    k.addEventListener("pointerup", (ev) => los(ev, true));
    k.addEventListener("pointercancel", (ev) => los(ev, false));
    k.addEventListener("lostpointercapture", (ev) => los(ev, false));
    // Kein nachgeschobener Klick: Er träfe sonst das Blatt, das der Tipp gerade geöffnet hat. Die Zeichen fangen deshalb selbst
    // keinen Finger (pointer-events:none): Das Antippen zeichnet neu, und ein entferntes Ziel meldete sein touchend nicht mehr.
    k.addEventListener("touchend", (ev) => { if (!imKnopf(ev.target) && ev.cancelable) ev.preventDefault(); }, { passive: false });
    k.addEventListener("contextmenu", (ev) => ev.preventDefault());
    k.addEventListener("scroll", () => { k.scrollTop = 0; k.scrollLeft = 0; });
    k.querySelectorAll("[data-gbk]").forEach((x) => x.addEventListener("click", () => { if (B === b) knopf(x.dataset.gbk); }));
    // Vorlesehilfen lösen am Zeichen einen Klick ohne Finger aus
    k.addEventListener("click", (ev) => { const z = !ev.detail && ev.target.closest && ev.target.closest("[data-gbz]"); if (z && B === b && b.a) gruppeAuf(b.gruppen[+z.dataset.gbz], true); });
    k.addEventListener("keydown", (ev) => {
      if (B !== b || !b.a || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const z = ev.target.closest && ev.target.closest("[data-gbz]"), weg = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
      if (weg) setzen(GK.schieben(b.a, weg[0] * 0.6 * b.w, weg[1] * 0.6 * b.h), true);
      else if (ev.key === "+" || ev.key === "=") knopf("plus"); else if (ev.key === "-") knopf("minus"); else if (ev.key === "0") knopf("alles");
      else if (z && (ev.key === "Enter" || ev.key === " ")) gruppeAuf(b.gruppen[+z.dataset.gbz], true);
      else return;
      ev.preventDefault();
    });
    // Tastatur-Fokus merken: Ein Neuzeichnen der Seite nimmt ihn sonst weg
    b.feld.addEventListener("focusin", (ev) => {
      const z = ev.target.closest("[data-gbz]"), kn = ev.target.closest("[data-gbk]");
      fokus = z && b.gruppen[+z.dataset.gbz] ? merkmal(b.gruppen[+z.dataset.gbz].stellen[0]) : kn ? { art: "knopf", k: kn.dataset.gbk } : ev.target === k ? { art: "karte" } : null;
    });
    b.feld.addEventListener("focusout", () => { const war = fokus; setTimeout(() => { if (b.feld.isConnected && !b.feld.contains(document.activeElement) && fokus === war) fokus = null; }, 0); });
  }
  const zeichenZu = (m) => { const i = B.gruppen.findIndex((g) => g.stellen.some((st) => istStelle(st, m))); return i < 0 ? null : B.ebene.querySelector(`[data-gbz="${i}"][tabindex]`); };
  function fokusZurueck() {
    if (!fokus || !B || (document.activeElement && document.activeElement !== document.body)) return;
    const f = fokus, ziel = f.art === "karte" ? B.karte : f.art === "knopf" ? B.karte.querySelector(`[data-gbk="${f.k}"]`) : (B.a && zeichenZu(f)) || B.karte;
    if (ziel) ziel.focus({ preventScroll: true });
  }

  function bewegen() {
    if (!geste || !B.a) return;
    const p = [...finger.values()].slice(0, 2), q = geste.p; let a;
    if (p.length !== q.length || !p.length) return;
    if (geste.tipp) { if (Math.hypot(p[0].x - q[0].x, p[0].y - q[0].y) < TIPP_PX) return; geste.tipp = false; }
    if (p.length === 1) a = GK.schieben(geste.a, p[0].x - q[0].x, p[0].y - q[0].y);
    else {
      const d0 = Math.max(10, Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y)), d1 = Math.max(10, Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y));
      const s = Math.max(B.sMin, Math.min(S_MAX, geste.a.s * d1 / d0)), mx = (q[0].x + q[1].x) / 2, my = (q[0].y + q[1].y) / 2;
      a = GK.schieben(GK.zoomen(geste.a, s / geste.a.s, mx, my, B.w, B.h), (p[0].x + p[1].x) / 2 - mx, (p[0].y + p[1].y) / 2 - my);
    }
    B.a = GK.begrenzen(a, daten.bau.grenzen, B.w, B.h);
    const v = lage();
    if (!gedeckt(v) || v.f >= 1.5 || v.f <= 1 / 1.5) male();
    else if (p.length === 2 && v.f !== 1) { const b = B; clearTimeout(stillUhr); stillUhr = setTimeout(() => { if (B === b && finger.size) male(); }, STILL_MS); }
  }

  function tippen(x, y) {
    const t = GK.treffer(B.gruppen, daten.bau.linien, B.a, x, y, B.w, B.h);
    if (!t) return;
    if (Array.isArray(t)) blattLinien(t); else gruppeAuf(t, false);
  }
  function gruppeAuf(g, tastatur) {
    if (!g) return;
    if (g.stellen.length === 1) { blattStelle(g.stellen[0], tastatur); return; }
    // So weit vergrößern, bis sich die Gruppe teilt
    let s = B.a.s, geteilt = false;
    while (s < S_MAX - 1e-9 && !geteilt) { s = Math.min(S_MAX, s * 1.35); const n = g.stellen.length, ids = new Set(g.stellen); geteilt = GK.gruppen(B.stellen, s).filter((x) => x.stellen.some((st) => ids.has(st))).length > 1 && n > 1; }
    if (s > B.a.s) { const [mx, my] = mitte(); setzen({ x: g.x - (mx - B.w / 2) / s, y: g.y + (my - B.h / 2) / s, s }, true); }
    if (!geteilt) blattAuswahl(g.stellen, tastatur);
  }

  /* ---------- Blätter ---------- */
  function blatt(html, zu, tastatur) {
    openSheet(`<div class="gb-blatt">${html}</div>`);
    // Erst jetzt: openSheet leert den Haken. Er läuft bei Knopf, Zurück, Tippen daneben und Wischen.
    try { _sheetBeimSchliessen = zu; } catch (x) { /* ohne App */ }
    blattSeit = Date.now();
    const bl = document.querySelector("#sheet .gb-blatt");
    if (tastatur && bl) { const b = bl.querySelector("button"); if (b) b.focus({ preventScroll: true }); }
    return bl;
  }
  // Der zweite Tipp eines Doppeltipps darf keine Strecke öffnen
  const bewusst = (fn) => (ev) => { if (ev.detail && Date.now() - blattSeit < DOPPELT_MS) return; fn(ev); };
  function waehlen(w) { wahl = w; if (B && B.a && !finger.size) male(); }
  const zurueckZu = (m) => { if (B && B.a) { const z = zeichenZu(m); if (z) z.focus({ preventScroll: true }); } };
  function zurStrecke(id) { const cb = B && B.cb; closeSheet(); if (cb) cb.oeffnen(id); else if (typeof routeStreckeDetail === "function") routeStreckeDetail(id); }
  const bisText = (bis) => (!bis ? "" : bis < heute() ? `war bis ${SK.datumText(bis)} eingetragen, vielleicht vorbei` : `gilt bis ${SK.datumText(bis)}`);

  function blattStelle(st, tastatur) {
    const bau = st.typ === "baustelle", tage = bau ? st.eintraege.map((x) => x.bis || "") : [], gleich = bau && tage.every((t) => t === tage[0]);
    const m = merkmal(st);
    const bl = blatt(`<div class="gb-kopf">${SK.schildHTML(st.typ, 46)}<div><h2>${e(nameVon(st.typ))}</h2><p>${gross(eingetragen(st))}</p>${gleich && tage[0] ? `<p>${e(bisText(tage[0]))}</p>` : ""}</div></div>
      ${st.eintraege.map((x) => `<div class="gb-zeile"><span><b>${e(x.name || "Strecke")}</b>${bau && !gleich && x.bis ? `<small>${e(bisText(x.bis))}</small>` : ""}${x.notiz ? `<small>${e(x.notiz)}</small>` : ""}</span><button type="button" class="gb-zur" data-gbstr="${e(x.sid)}" aria-label="Strecke ${e(x.name)} öffnen">Strecke ›</button></div>`).join("")}
      <button type="button" class="gb-ansehen">In Google Maps ansehen</button>`, () => { waehlen(null); if (tastatur) zurueckZu(m); }, tastatur);
    waehlen(m); if (!bl) return;
    bl.querySelectorAll("[data-gbstr]").forEach((b) => b.addEventListener("click", bewusst(() => zurStrecke(b.dataset.gbstr))));
    bl.querySelector(".gb-ansehen").addEventListener("click", bewusst(() => { const x = st.eintraege[0]; oeffne(SK.stelleUrl(x.lat, x.lon, "sonst")); }));
  }
  function blattAuswahl(liste, tastatur) {
    const m = merkmal(liste[0]);
    const bl = blatt(`<div class="gb-kopf"><div><h2>${anzahl(liste.length, "Stelle", "Stellen")}</h2><p>Sie liegen dicht beieinander.</p></div></div>
      ${liste.map((st, i) => `<button type="button" class="gb-zeile" data-gbst="${i}"><span class="gb-bild">${SK.schildHTML(st.typ, 36)}</span><span><b>${e(nameVon(st.typ))}</b><small>${gross(eingetragen(st))}</small></span><i aria-hidden="true">›</i></button>`).join("")}`, () => { if (tastatur) zurueckZu(m); }, tastatur);
    if (bl) bl.querySelectorAll("[data-gbst]").forEach((b) => b.addEventListener("click", bewusst((ev) => blattStelle(liste[+b.dataset.gbst], !ev.detail))));
  }
  function blattLinien(linien) {
    const n = linien.length, zu = (id) => B.o.strecken.find((s) => s && s.id === id) || {};
    const wie = (l) => { const k = daten.bau.marken.filter((m) => m.sid === l.id).length; return `${SK.kmText(zu(l.id).laenge_m)}, ${k ? anzahl(k, "Schild", "Schilder") : "Noch keine Schilder"}`; };
    const zeile = (l, oben, unten) => `<button type="button" class="gb-zeile" data-gbstr="${e(l.id)}"><span><b>${e(oben)}</b>${unten ? `<small>${e(unten)}</small>` : ""}</span><i aria-hidden="true">›</i></button>`;
    const bl = blatt(n === 1 ? `<div class="gb-kopf"><div><h2>${e(linien[0].name || "Strecke")}</h2><p>${e(wie(linien[0]))}</p></div></div>${zeile(linien[0], "Strecke öffnen")}`
      : `<div class="gb-kopf"><div><h2>${n} Strecken liegen hier</h2></div></div>${linien.map((l) => zeile(l, l.name || "Strecke", wie(l))).join("")}`, () => waehlen(null));
    waehlen({ art: "linie", ids: linien.map((l) => l.id) });
    if (bl) bl.querySelectorAll("[data-gbstr]").forEach((b) => b.addEventListener("click", bewusst(() => zurStrecke(b.dataset.gbstr))));
  }

  // Nur für den Test: Einblick in Ausschnitt, Gruppen und Daten
  GB._ = () => (B ? { a: B.a, g: B.g, w: B.w, h: B.h, gruppen: B.gruppen, daten, chip, wahl, ro } : null);
  window.GB = GB;
})();
