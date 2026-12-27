/* Strecke nachfahren, Stufe C1 – Bildschirm (SF). Gerechnet wird in strecken-fuehrung-kern.js (FK).
   - Startseite: Wo steigst du ein? Vorschau oder Losfahren.
   - Unterwegs: eigene Position auf der gespeicherten Linie, Fahrtrichtung oben, Rest-Kilometer, „Hier merken“ für den Beifahrer.
   - Danach: gemerkte Stellen im Stand mit Schildern versehen (STR.bearbeiten).
   Keine Navigation: Die App kennt nur die Linie, keine Straßen.
   Datenschutz: Der eigene Standort steht nur im Arbeitsspeicher, solange das Nachfahren läuft. Er wird weder gespeichert noch
   gesendet. Gemerkt wird nur „Meter auf dieser Strecke“, und nur auf Tipp. Kein Schüler, keine Uhrzeit.
   SF.FREI = false: Nur der Super-Admin mit Fahrschule sieht etwas davon. Vor true muss der Datenschutz-Satz live sein. */
(function () {
  "use strict";
  if (typeof SK === "undefined" || typeof FK === "undefined") return;
  const SF = (window.SF = {});
  SF.FREI = false;
  SF._uhr = () => Date.now(); // die einzige Uhr hier; Tests ersetzen sie. Die Uhr der Messung wird nie benutzt.
  const MERK = "kompass-strecke-merk-v1", STILL_MS = 15000, KEIN_GPS_MS = 60000, PAUSE_MS = 60000, NOTAUSGANG_MS = 10000, SCHRITT_M = 13.9;
  const el = (id) => document.getElementById(id);
  const e = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ich = () => (typeof _authUser !== "undefined" && _authUser ? _authUser : null);
  const prof = () => (typeof _authProfile !== "undefined" && _authProfile ? _authProfile : null);
  const gesamt = () => !!(typeof _fsAgg !== "undefined" && _fsAgg);
  const meldung = (t) => { try { toast(t); } catch (x) { /* Test ohne App */ } };
  const zittern = (muster) => { try { if (navigator.vibrate) navigator.vibrate(muster); } catch (x) {} };
  const oeffne = (url) => { try { window.open(url, "_blank", "noopener"); } catch (x) { location.href = url; } };

  /* ---------- Rechte ---------- */
  SF.darf = function () {
    const u = ich(), p = prof();
    if (!u || !p || !p.fahrschule_id || p.aktiv === false || gesamt()) return false;
    if (p.rolle === "super_admin") return true;
    return SF.FREI === true && (p.rolle === "fahrlehrer" || (p.rolle === "fahrschule_admin" && p.faehrt_selbst === true));
  };
  const darfMerken = (s) => SF.darf() && SK.darfAendern(s, prof(), ich().id);

  /* ---------- Gemerkte Stellen: nur Meter auf der Strecke, je Konto und Fahrschule ---------- */
  const merkKonto = () => ((ich() || {}).id || "") + "/" + ((prof() || {}).fahrschule_id || "");
  function merkLesen() { try { const o = JSON.parse(localStorage.getItem(MERK) || "null"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (x) { return {}; } }
  const merkMein = (alles) => { const o = alles[merkKonto()]; return o && typeof o === "object" && !Array.isArray(o) ? o : {}; };
  function merkSchreiben(id, liste) {
    const alles = merkLesen(), mein = Object.assign({}, merkMein(alles)); if (liste.length) mein[id] = liste; else delete mein[id];
    if (Object.keys(mein).length) alles[merkKonto()] = mein; else delete alles[merkKonto()];
    try { if (Object.keys(alles).length) localStorage.setItem(MERK, JSON.stringify(alles)); else localStorage.removeItem(MERK); return true; } catch (x) { return false; }
  }
  SF.gemerkt = (id) => { const l = merkMein(merkLesen())[id]; return Array.isArray(l) ? l.filter((m) => Number.isFinite(m) && m >= 0).sort((a, b) => a - b) : []; };
  // Ohne meter: alles zu dieser Strecke. Mit meter: nur diese, inzwischen neu Gemerktes bleibt
  SF.gemerktWeg = (id, meter) => merkSchreiben(id, Array.isArray(meter) ? SF.gemerkt(id).filter((m) => !meter.includes(m)) : []);
  // Nach einem erfolgreichen Laden aus dem Netz: Gemerktes zu gelöschten Strecken weg, nur für dieses Konto und diese Fahrschule
  SF.aufraeumen = function (strecken) { if (!Array.isArray(strecken) || strecken.length >= 500) return; const da = new Set(strecken.map((s) => s.id)); Object.keys(merkMein(merkLesen())).forEach((id) => { if (!da.has(id)) merkSchreiben(id, []); }); };

  /* ---------- Aussehen ---------- */
  (function css() {
    if (el("sfCss")) return;
    const s = document.createElement("style"); s.id = "sfCss";
    s.textContent = `
#sfVoll{position:fixed;inset:0;z-index:50;display:flex;flex-direction:column;background:var(--k-grund,#F1F1F4);color:var(--nf-tinte);outline:none;
  --nf-karte:#fff;--nf-rand:#CDCDD5;--nf-tinte:#24242A;--nf-leise:#5A5A65;--nf-akzent:var(--k-akzent,#2F6B47);--nf-linie:var(--k-akzent,#2F6B47);--nf-feld:#EEF2EC;}
body:not(.light) #sfVoll{background:var(--bg,#1b1f27);--nf-karte:var(--surface,#232933);--nf-rand:var(--line,#38414f);--nf-tinte:var(--txt,#eceff4);--nf-leise:#b2bac7;--nf-linie:#7fcf9a;--nf-feld:#2b323e;}
#sfVoll.nf-dunkel,body:not(.light) #sfVoll.nf-dunkel{background:#1b1f27;--nf-karte:#232933;--nf-rand:#38414f;--nf-tinte:#eceff4;--nf-leise:#b2bac7;--nf-akzent:#3f7f58;--nf-linie:#7fcf9a;--nf-feld:#20262f;}
#sfVoll[hidden],#sfVoll [hidden]{display:none !important;}
#sfVoll,#sfVoll *:not(svg):not(svg *){font-family:var(--k-font-text,"Manrope",system-ui,sans-serif) !important;}
#sfVoll button{font-size:15px;font-weight:600;color:inherit;-webkit-tap-highlight-color:transparent;touch-action:manipulation;}
#sfVoll p{margin:0;}
.nf-kopf{flex:0 0 auto;display:flex;align-items:center;gap:10px;min-height:56px;padding:calc(6px + env(safe-area-inset-top)) 14px 6px;}
.nf-x{flex:0 0 44px;width:44px;height:44px;border-radius:22px;border:1px solid var(--nf-rand);background:transparent;display:flex;align-items:center;justify-content:center;padding:0;}
.nf-x svg{width:18px;height:18px;}
.nf-name{flex:1;min-width:0;font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.nf-gps{flex:0 0 auto;display:inline-flex;align-items:center;gap:7px;font-size:13px;font-weight:600;color:var(--nf-leise);white-space:nowrap;}
.nf-gps i{width:9px;height:9px;border-radius:50%;background:#2e9d52;} .nf-gps.schwach i{border-radius:2px;background:#e0a020;transform:rotate(45deg);} .nf-gps.kein i{background:transparent;border:2px solid #e0a020;} .nf-gps.kein.rot i{border-color:#e0705f;}
.nf-streifen{flex:0 0 auto;font-size:13px;line-height:1.35;color:var(--nf-leise);padding:0 16px 6px;}
.nf-rumpf{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;}
/* Startseite und Danach */
.nf-seite{padding:2px 16px 18px;max-width:640px;width:100%;margin:0 auto;box-sizing:border-box;}
.nf-titel{font-size:19px;font-weight:600;line-height:1.3;overflow-wrap:anywhere;}
.nf-meta{font-size:14px;color:var(--nf-leise);margin-top:3px !important;}
.nf-bild{margin:12px 0 0;border-radius:16px;background:var(--nf-feld);overflow:hidden;line-height:0;} .nf-bild svg{width:100%;height:auto;display:block;}
.nf-bau{display:flex;gap:9px;font-size:14px;line-height:1.4;margin-top:7px !important;} .nf-bau svg{flex:0 0 18px;width:18px;height:18px;margin-top:1px;}
.nf-frage-t{font-size:15px;font-weight:600;margin:18px 0 8px !important;}
.nf-wahl{display:grid;grid-template-columns:1fr 1fr;gap:8px;}
.nf-wahl button{min-height:50px;border-radius:14px;border:1px solid var(--nf-rand);background:var(--nf-karte);padding:4px 8px;}
.nf-wahl button[aria-pressed="true"]{border-color:var(--nf-linie);box-shadow:inset 0 0 0 1px var(--nf-linie);color:var(--nf-linie);}
.nf-ab{display:flex;justify-content:space-between;font-size:14.5px;margin-top:12px !important;}
.nf-schieber{display:block;width:100%;height:44px;margin:0;background:transparent;-webkit-appearance:none;appearance:none;}
.nf-schieber::-webkit-slider-runnable-track{height:4px;border-radius:2px;background:var(--nf-rand);}
.nf-schieber::-webkit-slider-thumb{-webkit-appearance:none;width:28px;height:28px;margin-top:-12px;border-radius:50%;background:var(--nf-linie);border:3px solid var(--nf-karte);box-shadow:0 1px 4px rgba(0,0,0,.3);}
.nf-schieber::-moz-range-track{height:4px;border-radius:2px;background:var(--nf-rand);}
.nf-schieber::-moz-range-thumb{width:24px;height:24px;border-radius:50%;background:var(--nf-linie);border:3px solid var(--nf-karte);}
#sfVoll .nf-link{display:block;min-height:44px;margin-top:8px;padding:4px 0;border:0;background:transparent;color:var(--nf-linie);text-align:left;text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px;}
.nf-klein{font-size:13px;line-height:1.45;color:var(--nf-leise);margin-top:6px !important;} .nf-link + .nf-klein{margin-top:0 !important;}
.nf-schalter{display:flex;align-items:center;gap:14px;width:100%;min-height:52px;margin-top:14px;padding:4px 0;border:0;background:transparent;text-align:left;}
.nf-schalter span{flex:1;min-width:0;}
.nf-schalter i{flex:0 0 46px;height:28px;border-radius:14px;border:1px solid var(--nf-leise);position:relative;} .nf-schalter i::after{content:"";position:absolute;left:4px;top:4px;width:18px;height:18px;border-radius:50%;background:var(--nf-leise);}
.nf-schalter[aria-checked="true"] i{background:var(--nf-akzent);border-color:var(--nf-akzent);} .nf-schalter[aria-checked="true"] i::after{left:23px;background:#fff;}
.nf-hinweise{margin-top:16px;padding-top:4px;border-top:1px solid var(--nf-rand);} .nf-hinweise p{font-size:13.5px;line-height:1.5;color:var(--nf-leise);padding:8px 0 0 28px;position:relative;}
#sfVoll .nf-danach{margin-top:18px;padding-top:18px;border-top:1px solid var(--nf-rand);font-size:16px;line-height:1.45;}
.nf-hinweise svg{position:absolute;left:0;top:9px;width:18px;height:18px;}
.nf-fuss{flex:0 0 auto;display:flex;flex-wrap:wrap;gap:10px;padding:10px 16px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--nf-rand);}
.nf-fuss button,.nf-voll{min-height:54px;border-radius:16px;padding:6px 16px;}
#sfVoll .nf-voll{flex:1 1 auto;border:0;background:var(--nf-akzent);color:#fff;font-size:17px;}
.nf-still{flex:0 1 auto;border:1px solid var(--nf-rand);background:transparent;}
/* Unterwegs */
.nf-fahrt{flex:1;min-height:0;display:flex;flex-direction:column;overflow-y:auto;padding:0 14px calc(10px + env(safe-area-inset-bottom));}
.nf-lage{flex:0 0 auto;display:flex;align-items:center;gap:12px;min-height:80px;padding:4px 2px 8px;}
.nf-lage>div{flex:1;min-width:0;} .nf-schild{flex:0 0 40px;line-height:0;}
.nf-gross{display:block;font-size:22px;font-weight:700;line-height:1.22;overflow-wrap:anywhere;font-variant-numeric:tabular-nums;}
.nf-klar{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:15px;line-height:1.35;color:var(--nf-leise);margin-top:3px !important;overflow-wrap:anywhere;}
.nf-knoepfe{flex:0 0 auto;display:flex;flex-wrap:wrap;gap:8px;padding:0 0 10px;}
/* Schmaler Balken vor der großen Zeile: gelb = nicht wie geplant, rot nur ohne Erlaubnis */
.nf-lage.gelb>div,.nf-lage.rot>div{border-left:3px solid #e0a020;padding-left:12px;} .nf-lage.rot>div{border-left-color:#e0705f;}
.nf-knoepfe button{flex:1 1 92px;min-height:56px;border-radius:15px;border:1px solid var(--nf-linie);background:var(--nf-karte);padding:6px 10px;} .nf-knoepfe .breit{flex-basis:100%;}
.nf-karte{flex:1 1 220px;min-height:150px;position:relative;border-radius:18px;background:var(--nf-feld);overflow:hidden;pointer-events:none;}
.nf-karte svg.nf-netz{position:absolute;inset:0;width:100%;height:100%;display:block;}
.nf-dreh{transition:transform .6s ease;} .nf-gleit{transition:transform .95s linear;} .nf-schnell .nf-gleit{transition:none;}
.nf-mass{position:absolute;right:6px;bottom:5px;padding:4px 7px 3px;border-radius:9px;background:var(--nf-feld);text-align:center;font-size:12px;line-height:1.3;color:var(--nf-leise);} .nf-mass i{display:block;height:5px;margin:0 auto;border:1px solid var(--nf-leise);border-top:0;}
.nf-rest{flex:0 0 auto;display:flex;align-items:center;gap:14px;padding:10px 2px;} .nf-rest b{font-size:21px;line-height:1.2;font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums;}
.nf-balken{flex:1;height:5px;border-radius:3px;background:var(--nf-rand);overflow:hidden;} .nf-balken i{display:block;height:100%;width:100%;background:var(--nf-linie);transform-origin:0 0;}
.nf-unten{flex:0 0 auto;text-align:center;position:sticky;bottom:0;z-index:1;padding-top:2px;background:#1b1f27;} /* klebt unten: bei großer Schrift rollt der Rest darunter, der Knopf bleibt ganz */
#sfVoll .nf-merken{width:100%;min-height:72px;border:0;border-radius:20px;background:var(--nf-akzent);color:#fff;font-size:21px;}
#sfVoll .nf-merken.leer{background:transparent;border:1px solid var(--nf-rand);color:var(--nf-leise);}
#sfVoll .nf-merken.nein{background:rgba(224,160,32,.14);border:1px solid #e0a020;color:#f0c04a;}
.nf-merken svg{width:22px;height:22px;vertical-align:-4px;margin-right:9px;stroke-width:2.2;} .nf-merken *{pointer-events:none;}
.nf-hoer{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;}
.nf-merken:active{opacity:.85;} .nf-unten .nf-klein{font-size:12.5px;}
.nf-spiel{display:grid;grid-template-columns:1fr 1fr;gap:8px;} .nf-spiel button{min-height:50px;border-radius:14px;border:1px solid var(--nf-rand);background:var(--nf-karte);padding:4px 8px;} .nf-spiel .nf-schieber{grid-column:1/-1;}
.nf-nachfrage{position:absolute;z-index:2;left:0;right:0;bottom:0;padding:18px 16px calc(16px + env(safe-area-inset-bottom));background:var(--nf-karte);border-top:1px solid var(--nf-rand);border-radius:20px 20px 0 0;box-shadow:0 -10px 30px rgba(0,0,0,.35);}
.nf-nachfrage p{font-size:18px;font-weight:600;margin-bottom:14px !important;} .nf-nachfrage div{display:flex;flex-wrap:wrap;gap:10px;} .nf-nachfrage button{min-height:60px;border-radius:16px;padding:6px 14px;}
@media (orientation:landscape) and (max-height:520px){
  .nf-kopf{min-height:50px;padding-top:calc(2px + env(safe-area-inset-top));padding-bottom:2px;}
  .nf-fahrt{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);grid-template-rows:max-content max-content 1fr max-content max-content;column-gap:16px;}
  .nf-karte{grid-column:1;grid-row:1/6;min-height:200px;} .nf-lage,.nf-knoepfe,.nf-rest,.nf-unten{grid-column:2;}
  .nf-lage{grid-row:1;min-height:72px;} .nf-knoepfe{grid-row:2;} .nf-rest{grid-row:4;} .nf-unten{grid-row:5;}
  .nf-fuss{padding-top:6px;padding-bottom:calc(6px + env(safe-area-inset-bottom));} .nf-fuss button{min-height:48px;}
}
@media (orientation:landscape) and (max-height:520px){
  .nf-seite.nf-zwei{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:22px;max-width:980px;} .nf-zwei .nf-frage-t{margin-top:4px !important;} .nf-zwei .nf-bild{margin-top:8px;} .nf-zwei .nf-bild svg{max-height:110px;}
}
/* Knöpfe zur Wahl im Stand: Auf niedrigen Bildern geht „Hier merken“ solange weg, wenn man dort ohnehin nichts merken kann */
@media (max-height:600px){ .nf-wahl-da .nf-unten .nf-klein,.nf-wahl-da.nf-merkt-nicht .nf-unten{display:none;} }
@media (prefers-reduced-motion:reduce){ .nf-dreh,.nf-gleit{transition:none;} }
`;
    document.head.appendChild(s);
  })();
  const IC_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
  const IC_HANDY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2.4"/><path d="M11 18.6h2"/></svg>';
  const ic = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC_BAU = ic('<path d="M12 4l9 16H3zM12 10v4.6M12 17.4v.1"/>'), IC_HAKEN = ic('<path d="M5 12.8l4.6 4.6L19 7.6"/>'), IC_LINIE = ic('<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7"/>'), IC_ORT = ic('<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>');
  SF.PFEIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 17.5-7-4-7 4z"/></svg>';

  /* ---------- Zustand und Vollbild ---------- */
  let F = null; // alles zur offenen Strecke; art: "start" | "fahrt" | "vorschau" | "ende"
  SF._ = () => F;
  SF.offen = () => { const d = el("sfVoll"); return !!(d && !d.hidden); };
  const dahinter = (aus) => ["#view", "#tabbar", "#fab", ".topbar"].forEach((i) => { const x = document.querySelector(i); if (x) x.inert = aus; });
  // Fliegt irgendwo eine Ausnahme: alles aus. Der Fehlertext kommt nicht in die Konsole, er könnte eine Position enthalten.
  const sicher = (fn) => (...a) => { try { return fn(...a); } catch (x) { alleAus(); weg(); nachholen(); console.warn("Nachfahren: unerwarteter Fehler, beendet."); meldung("Das Nachfahren ist unerwartet zu Ende. Bitte neu starten."); return undefined; } };
  // Der zweite Tipp eines Doppeltipps löst auf dem neuen Bild nichts aus, nach dem Schließen auch nicht auf der Seite dahinter (ueberall)
  let gesperrt = null, ueberall = false;
  const schirmNeu = (alles) => { clearTimeout(gesperrt); ueberall = alles === true; gesperrt = setTimeout(() => { gesperrt = null; ueberall = false; }, 350); };
  document.addEventListener("click", (ev) => { if (ev.detail && gesperrt && (ueberall || (ev.target.closest && ev.target.closest("#sfVoll")))) { ev.preventDefault(); ev.stopPropagation(); } }, true);
  function voll(dunkel, html) {
    let d = el("sfVoll");
    if (!d) { d = document.createElement("div"); d.id = "sfVoll"; d.hidden = true; d.tabIndex = -1; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", "Strecke nachfahren"); document.body.appendChild(d); }
    const neu = d.hidden; d.hidden = false; d.className = dunkel ? "nf-dunkel" : ""; d.innerHTML = html; dahinter(true); if (neu) d.focus({ preventScroll: true });
    return d;
  }
  function weg() { if (F && F.ro) F.ro.disconnect(); if (F) { clearInterval(F.takt); clearInterval(F.spiel); clearTimeout(F.hinweisT); } F = null; const d = el("sfVoll"); if (d && !d.hidden) { d.hidden = true; d.innerHTML = ""; dahinter(false); } }
  // Was während der Fahrt gewartet hat, kommt jetzt. Jede Stelle prüft selbst, ob es etwas zu zeigen gibt.
  function nachholen() { ["zeigeBueroNotizPopup", "_toastNachholen", "_tabHinweis"].forEach((n) => { try { if (typeof window[n] === "function") window[n](); } catch (x) {} }); }
  function schliessen(ohneNachholen) {
    if (!F) return; const id = F.s.id, neu = SF.gemerkt(id).length !== F.gemerktVorher; alleAus(); weg(); schirmNeu(true);
    // Das Detail dahinter kennt die neuen Stellen noch nicht
    if (neu && el("strNachfahren")) { const vw = el("view"), y = vw.scrollTop; window.STR.detail(id); vw.scrollTop = y; }
    const k = el("strNachfahren"); if (k) k.focus({ preventScroll: true });
    if (!ohneNachholen) nachholen();
  }
  function alleAus() { if (!F) return; gpsAus(); const w = F.wach; F.wach = null; if (w) { try { const r = w.release(); if (r && r.catch) r.catch(() => {}); } catch (x) {} } clearInterval(F.spiel); F.spiel = null; }
  SF.vergessen = function () { if (!F) return; alleAus(); weg(); }; // Abmelden, Kontowechsel: sofort und ohne Nachfrage. Gemerktes bleibt für dieses Konto.
  const kontoPasst = () => SF.darf() && ich().id === F.uid && prof().fahrschule_id === F.fs;

  SF.start = sicher(function (strecke) {
    if (!strecke || !SF.darf() || SF.offen()) return false;
    if (typeof TF !== "undefined" && TF.offen && TF.offen()) { meldung("Beende zuerst die Testfahrt."); return false; }
    if (window.STR && STR.offen && STR.offen()) { meldung("Beende zuerst die Aufnahme."); return false; }
    const l = FK.linie(strecke.punkte); if (!l) { meldung("Diese Strecke hat keine Linie zum Nachfahren."); return false; }
    const mk = (strecke.markierungen || []).slice();
    F = { s: strecke, l, mk, stellen: FK.stellen(l, mk), uid: ich().id, fs: prof().fahrschule_id, art: "start", unterwegs: false, m0: 0, ab: Math.max(0, Math.round((l.laenge / 2) / 100) * 100), schilder: false, darfMerken: darfMerken(strecke), gemerktVorher: SF.gemerkt(strecke.id).length };
    F.maxAb = Math.floor((l.laenge - 100) / 10) * 10; F.ab = Math.max(0, Math.min(F.maxAb, F.ab)); // näher am Ende wäre man beim Einsteigen schon am Ziel
    F.takt = setInterval(takt, 1000);
    startZeichnen(); schirmNeu(); return true;
  });
  const takt = sicher(() => {
    if (!F) return; if (!kontoPasst()) { SF.vergessen(); nachholen(); return; }
    if (F.art !== "fahrt") return; uhrPruefen(); regeln(); if (F && F.art === "fahrt") zeigen();
  });

  /* ---------- Startseite ---------- */
  const heute = () => { const d = new Date(SF._uhr()); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  // „bei km 0,2“ ist eine Stelle, „in 200 m“ eine Entfernung. Sind zwei Stellen gerundet gleich, stehen beide mit zwei Nachkommastellen da
  const kmZahl = (m, n) => (m / 1000).toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n });
  const beiKm = (liste) => { const t = liste.map((m) => kmZahl(m, 1)); return (new Set(t).size < t.length ? liste.map((m) => kmZahl(m, 2)) : t).map((x) => "bei km " + x); };
  function startBild() {
    const w = 340, h = 150, zu = SK.projektion(F.l.p, w, h, 20), d = SK.pfadD(F.l.p, zu), n = (p) => p[0].toFixed(1) + " " + p[1].toFixed(1), z = zu(F.l.p[F.l.p.length - 1]);
    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Form der Strecke mit deinem Einstieg"><path d="${d}" fill="none" stroke="var(--nf-linie)" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
      <rect x="${(z[0] - 4).toFixed(1)}" y="${(z[1] - 4).toFixed(1)}" width="8" height="8" rx="1.5" fill="var(--nf-tinte)"/><g id="sfEin" transform="translate(${n(zu(FK.ort(F.l, F.m0)))})"><circle r="9" fill="var(--nf-feld)" stroke="#2F7DD1" stroke-width="2.4"/><circle r="3.4" fill="#2F7DD1"/></g></svg>`;
  }
  function startZeichnen() {
    F.art = "start"; F.m0 = F.unterwegs ? F.ab : 0; if (F.ro) { F.ro.disconnect(); F.ro = null; }
    const n = F.mk.length, tag = heute(), alt = document.querySelector("#sfVoll .nf-rumpf"), y = alt && alt.dataset.start ? alt.scrollTop : 0;
    const bau = F.mk.map((k, i) => ({ k, s: F.stellen.find((x) => x.i === i) })).filter((x) => x.s && x.k.typ === "baustelle" && !(x.k.bis && x.k.bis < tag));
    const bauKm = beiKm(bau.map((x) => x.s.m)), hier = beiKm([F.ab])[0];
    const d = voll(false, `<div class="nf-kopf"><button class="nf-x" id="sfX" aria-label="Schließen">${IC_X}</button><div class="nf-name">Nachfahren</div></div>
      <div class="nf-rumpf" data-start="1"><div class="nf-seite nf-zwei"><div>
        <h2 class="nf-titel" style="margin:0;">${e(F.s.name)}</h2><p class="nf-meta">${SK.kmText(F.l.laenge)}, ${n ? n + (n === 1 ? " Markierung" : " Markierungen") : "noch keine Markierungen"}</p>
        ${bau.map((x, i) => `<p class="nf-bau">${IC_BAU}<span>Baustelle ${fest(bauKm[i])}${x.k.bis ? `, eingetragen bis ${e(SK.datumText(x.k.bis))}` : " eingetragen"}</span></p>`).join("")}
        <div class="nf-bild" id="sfBild">${startBild()}</div></div><div>
        ${F.maxAb >= 100 ? `<p class="nf-frage-t" id="sfWo">Wo steigst du ein?</p>
        <div class="nf-wahl" role="group" aria-labelledby="sfWo"><button data-sfein="0" aria-pressed="${!F.unterwegs}">Am Anfang</button><button data-sfein="1" aria-pressed="${F.unterwegs}">Unterwegs</button></div>
        ${F.unterwegs ? `<p class="nf-ab" id="sfAb">${hier}</p><input type="range" class="nf-schieber" id="sfSchieber" min="0" max="${F.maxAb}" step="10" value="${F.ab}" aria-label="Einstieg auf der Strecke" aria-valuetext="${hier}">` : ""}` : ""}
        <button class="nf-link" id="sfHin">Zum Einstieg mit Google Maps</button>
        <p class="nf-klein">Die Linie kann etwas nach dem echten Start beginnen.</p>
        ${n ? `<button class="nf-schalter" id="sfSchilder" role="switch" aria-checked="${F.schilder}" aria-describedby="sfSchKlein"><span>Schilder und Hinweise zeigen</span><i></i></button>
        <p class="nf-klein" id="sfSchKlein" style="margin-top:0 !important;">Aus lassen, wenn der Schüler selbst erkennen soll, was kommt.</p>` : ""}
        <div class="nf-hinweise">
          <p>${IC_HANDY}Handy in die Halterung. Unterwegs tippt nur der Beifahrer. Fährst du allein, tippe nur im Stand.</p>
          <p>${IC_LINIE}Die App kennt nur diese Linie, keine Straßen und keine Sperrungen. Schilder und Verkehr gehen immer vor.</p>
          <p>${IC_ORT}Dein Standort bleibt im Handy und wird nicht gespeichert.</p></div>
      </div></div></div>
      <div class="nf-fuss"><button class="nf-still" id="sfVorschau">Vorschau</button><button class="nf-voll" id="sfLos">Losfahren</button></div>`);
    d.querySelector(".nf-rumpf").scrollTop = y;
    el("sfX").addEventListener("click", () => schliessen());
    d.querySelectorAll("[data-sfein]").forEach((b) => b.addEventListener("click", sicher(() => { const u = b.dataset.sfein === "1"; if (u === F.unterwegs) return; F.unterwegs = u; startZeichnen(); document.querySelector(`#sfVoll [data-sfein="${u ? 1 : 0}"]`).focus({ preventScroll: true }); })));
    const sch = el("sfSchieber"); if (sch) sch.addEventListener("input", sicher(() => { F.ab = F.m0 = +sch.value; const t = beiKm([F.ab])[0]; el("sfAb").textContent = t; sch.setAttribute("aria-valuetext", t); el("sfBild").innerHTML = startBild(); }));
    el("sfHin").addEventListener("click", sicher(() => oeffne(FK.zumStart(F.l, F.m0))));
    const s = el("sfSchilder"); if (s) s.addEventListener("click", () => { F.schilder = !F.schilder; s.setAttribute("aria-checked", String(F.schilder)); });
    el("sfVorschau").addEventListener("click", sicher(vorschau)); el("sfLos").addEventListener("click", sicher(losfahren));
  }

  /* ---------- Fahrt ---------- */
  const jetzt = () => (F.art === "vorschau" ? F.vt : SF._uhr());
  function neueFahrt(art, m) { Object.assign(F, { art, z: FK.neu(m), m0: m, liste: [], gut: null, letzte: 0, seit: 0, acc: null, accT: 0, pos: null, verboten: false, wunsch: null, frage: null, hinweis: "", merkText: "", merkArt: "", pause: false, vorher: 0, warAuf: false, sicht: null, wach: null, wachFehler: false, watch: null, knoepfe: [], gemalt: {} }); }
  function losfahren() {
    if (!("geolocation" in navigator)) { el("sfLos").disabled = true; el("sfLos").textContent = "Kein Standort"; return; }
    neueFahrt("fahrt", F.m0); F.seit = SF._uhr(); fahrtZeichnen(); schirmNeu(); gpsAn(); wachHalten();
  }
  function gpsAn() {
    if (!F || F.art !== "fahrt" || F.watch != null || document.hidden) return; const dies = F;
    F.watch = navigator.geolocation.watchPosition((pos) => { if (F === dies && F.watch != null) SF._messung(pos); }, sicher((err) => { if (F !== dies || F.watch == null) return; if (err && err.code === 1) { F.verboten = true; gpsAus(); F.liste = []; } zeigen(); }), { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  }
  function gpsAus() { if (F && F.watch != null) { try { navigator.geolocation.clearWatch(F.watch); } catch (x) {} F.watch = null; } }
  async function wachHalten() {
    const dies = F; if (!dies || dies.wachLaeuft) return; dies.wachLaeuft = true;
    try {
      const w = await navigator.wakeLock.request("screen");
      if (F !== dies || F.art !== "fahrt" || document.hidden) { w.release().catch(() => {}); return; }
      dies.wach = w; dies.wachFehler = false; w.addEventListener("release", () => { if (dies.wach !== w) return; dies.wach = null; if (!document.hidden) { dies.wachFehler = true; wachZeigen(); } });
    } catch (x) { dies.wachFehler = true; } finally { dies.wachLaeuft = false; }
    wachZeigen();
  }
  function wachZeigen() { const w = el("sfWach"); if (w && F && F.art === "fahrt") w.hidden = !F.wachFehler; }
  document.addEventListener("visibilitychange", sicher(() => {
    if (!F || F.art !== "fahrt") return;
    // Im Hintergrund kein GPS. Der Stand der Fahrt bleibt, Tempo und Position gelten danach als unbekannt.
    if (document.hidden) { gpsAus(); F.liste = []; F.gut = null; F.acc = null; F.wunsch = null; F.frage = null; return; }
    F.seit = SF._uhr(); F.verboten = false; gpsAn(); if (!F.wach) wachHalten(); zeigen();
  }));
  // Uhr des Handys zurückgestellt: neuer Bezug, sonst bliebe die Anzeige so lange stehen
  function uhrPruefen() {
    const t = SF._uhr(); if (F.wunsch > t) F.wunsch = t; if (F.frage && F.frage.bis > t + NOTAUSGANG_MS) F.frage.bis = t + NOTAUSGANG_MS;
    if (F.seit > t) F.seit = t; if (F.gut > t) F.gut = t; if (F.accT > t) F.accT = t; if (F.letzte > t) F.letzte = t; if (F.sicht && F.sicht.t > t) F.sicht.t = t;
    if (t < F.z.t) { F.z = FK.neueUhr(F.z); F.liste = []; }
  }
  // Test-Haken und einziger Eingang für echtes GPS
  SF._messung = sicher((pos) => {
    if (!F || F.art !== "fahrt" || !kontoPasst()) return; uhrPruefen(); const c = pos.coords, t = SF._uhr();
    F.acc = c.accuracy; F.accT = t; F.verboten = false; rechnen({ lat: c.latitude, lon: c.longitude, acc: c.accuracy, t, v: c.speed }); regeln(); if (F && F.art === "fahrt") zeigen();
  });
  function rechnen(f) {
    const alt = F.z; F.z = FK.weiter(F.l, alt, f); if (F.z.t === alt.t) return; // ungenau, zu schnell danach oder ein Sprung: zählt nicht
    F.liste.push(FK.tempo(F.z)); if (F.liste.length > 30) F.liste.shift();
    // Nach einer langen Pause kann das Auto weitergefahren sein. Führt die Strecke hier mehrmals vorbei, ist die Runde dann unklar.
    if (F.letzte && f.t - F.letzte >= PAUSE_MS && alt.modus !== "suche") F.pause = true;
    F.pos = { lat: f.lat, lon: f.lon }; F.gut = F.letzte = f.t; if (F.z.modus === "auf") F.warAuf = true;
    if (F.pause && passende().length === 1) F.pause = false;
  }
  const dreh = (a, b) => (((((b - a) % 360) + 540) % 360) - 180); // von a nach b auf dem kürzeren Weg, -180 bis 180
  // Stellen der Linie hier, ohne die, an denen es in die andere Richtung geht
  const passende = () => FK.einstiege(F.l, F.pos).filter((m) => F.z.kurs == null || Math.abs(dreh(F.z.kurs, FK.kurs(F.l, m, 20, 20))) <= 110);
  const stand = () => F.art === "fahrt" && FK.stand(F.liste, jetzt());
  const ohneGps = () => F.verboten || F.gut == null || jetzt() - F.gut >= STILL_MS;
  // Notausgang ohne Nachfrage: Standort verboten oder wirklich seit 15 s keine gute Messung. Nach der Rückkehr in die App zählt die Zeit ab da
  const langeOhneGps = () => F.verboten || jetzt() - (F.gut == null ? F.seit : F.gut) >= STILL_MS;
  function regeln() {
    if (F.z.modus === "ziel" && stand()) { ende(); return; }
    if (F.frage && (ohneGps() || FK.rollt(F.liste, jetzt())) && jetzt() >= F.frage.bis) F.frage = null;
    if (F.wunsch != null && !F.frage && stand()) { F.wunsch = null; F.frage = { bis: 0 }; }
  }
  // ✕ und Android-Zurück
  function beenden() {
    if (F.art === "start") { schliessen(); return; }
    if (F.art === "ende") { schliessen(); return; }
    if (F.art === "vorschau") { clearInterval(F.spiel); F.spiel = null; startZeichnen(); schirmNeu(); return; }
    if (F.frage) { F.frage = null; zeigen(); schirmNeu(); return; }
    if (langeOhneGps() || F.z.modus === "ziel") { ende(); return; }
    if (stand()) F.frage = { bis: 0 };
    else if (F.wunsch == null) F.wunsch = jetzt();
    else if (jetzt() - F.wunsch >= NOTAUSGANG_MS) { F.wunsch = null; F.frage = { bis: jetzt() + NOTAUSGANG_MS }; } // Notausgang: Der Stand wird bei schlechtem GPS manchmal nie erkannt
    else F.wunsch = null;
    zeigen(); schirmNeu();
  }
  SF.zurueck = function () { if (!SF.offen()) return false; if (!gesperrt) sicher(beenden)(); return true; };
  function einsteigen(m) { if (F.warAuf) F.vorher += Math.max(0, F.z.m - F.m0); Object.assign(F, { z: FK.neu(m), m0: m, pause: false, warAuf: false, sicht: null }); zeigen(); schirmNeu(); }

  const kannMerken = () => { const t = SF._uhr(), z = F.z; return z.modus === "auf" && t - z.t <= 3000 && t >= z.t; };
  // Die Antwort steht 2,6 s am Knopf selbst, bei „Nicht gemerkt“ der Grund oben. Jeder neue Tipp zählt auch in dieser Zeit
  function merken() {
    const t = SF._uhr(), z = F.z, da = SF.gemerkt(F.s.id), nein = (grund) => { zittern([40, 70, 40, 70, 40]); antwort("nein", "Nicht gemerkt", grund); };
    if (!kannMerken()) { nein("Das geht nur mit GPS und auf der Strecke."); return; }
    const m = Math.round(z.m); if (da.includes(m) || (F.merkM != null && Math.abs(m - F.merkM) < 15 && Math.abs(t - F.merkT) < 2500 && da.includes(F.merkM))) { antwort("ja", `Schon gemerkt (${da.length})`); return; }
    if (F.mk.length + da.length >= SK.MARKIERUNGEN_MAX) { nein(`Mehr als ${SK.MARKIERUNGEN_MAX} Stellen gehen nicht.`); return; }
    if (!merkSchreiben(F.s.id, da.concat(m))) { nein("Der Speicher im Handy ist voll."); return; }
    F.merkM = m; F.merkT = t; zittern(40); antwort("ja", `Gemerkt (${da.length + 1})`);
  }
  function antwort(art, text, grund) { clearTimeout(F.hinweisT); const setzen = (a, x, g) => Object.assign(F, { merkArt: a, merkText: x, hinweis: g }); setzen(art, text, grund || ""); const dies = F; F.hinweisT = setTimeout(sicher(() => { if (F !== dies) return; setzen("", "", ""); if (F.art === "fahrt") zeigen(); }), 2600); zeigen(); }

  /* ---------- Was steht da? Eine Zeile groß, eine leise, Knöpfe nur im gemessenen Stand ---------- */
  const entf = (m) => { if (m >= 1000) return SK.kmText(m); const r = m < 200 ? Math.round(m / 10) * 10 : Math.round(m / 50) * 50; return r < 1000 ? r + " m" : SK.kmText(r); };
  // Stellen zur Wahl: gleiche Knöpfe beim Einsteigen und nach einer langen Pause. Die Frage dazu ist die große Zeile
  const auswahl = (meter, frage) => beiKm(meter).map((t, i) => ({ t: meter.length === 1 ? "Ja, " + t : t, sprich: `${frage} ${meter.length === 1 ? "Ja, " : ""}${t}`, breit: meter.length === 1, tun: () => einsteigen(meter[i]) }));
  function lage() {
    const z = F.z, l = F.l, aus = (g, k, mehr) => Object.assign({ g, k: k || "", warn: "", knoepfe: [] }, mehr);
    if (z.modus === "ziel") return aus("Geschafft", "Die Linie endet hier.");
    if (F.verboten) return aus("Standort nicht erlaubt", "Bitte in den Handy-Einstellungen erlauben.", { warn: "rot" });
    if (ohneGps()) return jetzt() - (F.gut == null ? F.seit : F.gut) >= KEIN_GPS_MS ? aus("Kein GPS", "Ist der Standort am Handy an?", { warn: "gelb" }) : aus("Position wird gesucht", "Die Anzeige wartet.");
    const st = stand(), google = (t, m) => ({ t, breit: true, tun: () => oeffne(FK.zumStart(l, m)) });
    if (z.modus === "suche") {
      const d = FK.luftlinie(l, F.m0, F.pos), nah = d != null && d <= 300, a = nah ? aus("Gleich geht es los", "Fahr auf der Linie in Pfeilrichtung.") : aus("Fahr zum Einstieg", "Luftlinie " + entf(d));
      if (!st || nah) return a; // Schon am gewählten Einstieg: nichts anderes anbieten, auch wenn die Linie hier später noch einmal vorbeikommt
      const w = auswahl(FK.einstiege(l, F.pos).filter((m) => Math.abs(m - F.m0) > 300), "Hier einsteigen?");
      return w.length ? aus("Hier einsteigen?", "Luftlinie " + entf(d) + " zum gewählten Einstieg", { knoepfe: w.concat(google("Mit Google Maps", F.m0)) }) : Object.assign(a, { knoepfe: [google("Mit Google Maps", F.m0)] });
    }
    let a;
    if (z.modus === "neben") a = z.gegen ? aus("Andere Richtung als die Strecke", "Fahr in Ruhe weiter. Dreh nur um, wo es erlaubt ist.", { warn: "gelb" }) : aus("Neben der Strecke", "Fahr in Ruhe weiter. Auf der Linie geht es weiter.", { warn: "gelb" });
    else {
      const n = F.art === "vorschau" || F.schilder ? FK.naechsteStelle(F.stellen, F.mk, z.m, heute()) : null;
      if (!n) a = aus("Auf der Strecke");
      else { const k = F.mk[n.i], sc = SK.schild(k.typ), name = k.typ === "notiz" ? "Notiz" : sc ? sc.t : "Markierung"; a = aus(name + (n.in_m < 30 ? " gleich" : " in " + entf(n.in_m)), k.notiz || "", { schild: k.typ, zahl: true }); }
    }
    if (st && F.pause) { const p = passende(); if (p.length > 1) return aus("Wo bist du?", a.g, { knoepfe: auswahl(p, "Wo bist du?") }); }
    if (st && z.modus === "neben") a.knoepfe = [google("Zurück zur Strecke mit Google Maps", Math.min(l.laenge, z.m + 500))];
    return a;
  }
  // Nur schreiben, was sich geändert hat: Ein Knopf darf nicht unter dem Finger neu entstehen
  const setze = (id, html, text) => { const g = F.gemalt; if (g[id] === html) return; g[id] = html; const x = el(id); if (text) x.textContent = html; else x.innerHTML = html; };

  function fahrtZeichnen() {
    const vs = F.art === "vorschau";
    const d = voll(true, `<div class="nf-kopf"><button class="nf-x" id="sfX" aria-label="${vs ? "Vorschau schließen" : "Nachfahren beenden"}">${IC_X}</button><div class="nf-name">${e(F.s.name)}</div>${vs ? "" : '<span class="nf-gps kein" id="sfGps"></span>'}</div>
      ${vs ? '<p class="nf-streifen">Vorschau, kein GPS</p>' : '<p class="nf-streifen" id="sfWach" role="status" hidden>Der Bildschirm geht vielleicht aus. Dann wartet das Nachfahren.</p>'}
      <div class="nf-fahrt">
        <div class="nf-lage" id="sfLage"><span class="nf-schild" id="sfSchild" hidden></span><div><b class="nf-gross" id="sfGross" role="status"></b><p class="nf-klar" id="sfLeise" role="status"></p></div></div>
        <div class="nf-knoepfe" id="sfKnoepfe" hidden></div>
        <div class="nf-karte" id="sfKarte" aria-hidden="true"></div>
        <div class="nf-rest"><div class="nf-balken"><i id="sfBalken"></i></div><b id="sfRest"></b></div>
        ${vs ? `<div class="nf-unten nf-spiel"><input type="range" class="nf-schieber" id="sfSpielOrt" min="0" max="${Math.max(0, F.maxAb)}" step="1" value="0" aria-label="Stelle in der Vorschau"><button id="sfPause"></button><button id="sfTempo"></button></div>`
          : F.darfMerken ? '<div class="nf-unten"><button class="nf-merken leer" id="sfMerken">Hier merken</button><span class="nf-hoer" id="sfHoer" role="status"></span><p class="nf-klein">Für den Beifahrer. Schild später im Stand wählen.</p></div>' : ""}
      </div>
      <div class="nf-nachfrage" id="sfFrage" role="alertdialog" aria-labelledby="sfFrageT" hidden><p id="sfFrageT">Nachfahren beenden?</p><div><button class="nf-voll" id="sfWeiter">Weiterfahren</button><button class="nf-still" id="sfEnde">Beenden</button></div></div>`);
    F.gemalt = {}; F.sicht = null;
    el("sfX").addEventListener("click", sicher(beenden));
    el("sfKnoepfe").addEventListener("click", sicher((ev) => { const b = ev.target.closest("[data-sfk]"), k = b && F.knoepfe[+b.dataset.sfk]; if (k) k.tun(); }));
    el("sfWeiter").addEventListener("click", sicher(() => { F.frage = null; zeigen(); schirmNeu(); })); el("sfEnde").addEventListener("click", sicher(ende));
    if (el("sfMerken")) el("sfMerken").addEventListener("click", sicher(merken));
    if (vs) {
      const o = el("sfSpielOrt"); o.addEventListener("input", () => { F.zieht = true; }); o.addEventListener("change", sicher(() => { F.zieht = false; springen(+o.value); }));
      el("sfPause").addEventListener("click", sicher(() => { if (F.fertig) springen(F.ein); else if (F.spiel) { clearInterval(F.spiel); F.spiel = null; } else spielen(); zeigen(); }));
      el("sfTempo").addEventListener("click", sicher(() => { F.mal = F.mal === 1 ? 10 : 1; if (F.spiel) spielen(); zeigen(); }));
    }
    if (F.ro) F.ro.disconnect(); const dies = F;
    F.ro = typeof ResizeObserver === "function" ? new ResizeObserver(sicher(() => { if (F === dies && el("sfKarte") && F.z) karte(); })) : null; if (F.ro) F.ro.observe(el("sfKarte"));
    d.classList.toggle("nf-schnell", vs && F.mal > 1); zeigen();
  }
  // „110 m“ bleibt in einer Zeile
  const fest = (t) => t.replace(/(\d) (k?m)\b/g, "$1\u00a0$2").replace(/\bkm (\d)/g, "km\u00a0$1");
  function zeigen() {
    if (!F || !F.z || !el("sfGross")) return;
    const a = lage(), z = F.z, l = F.l, vs = F.art === "vorschau"; F.knoepfe = a.knoepfe;
    el("sfGross").setAttribute("aria-live", a.zahl ? "off" : "polite"); setze("sfGross", fest(a.g), true);
    setze("sfLeise", F.hinweis || (F.wunsch != null ? "Endet, sobald du stehst." : fest(a.k)), true);
    setze("sfSchild", a.schild ? SK.schildHTML(a.schild, 40) : ""); el("sfSchild").hidden = !a.schild;
    setze("sfKnoepfe", a.knoepfe.map((k, i) => `<button data-sfk="${i}"${k.breit ? ' class="breit"' : ""}${k.sprich ? ` aria-label="${e(k.sprich)}"` : ""}>${e(fest(k.t))}</button>`).join("")); el("sfKnoepfe").hidden = !a.knoepfe.length;
    el("sfLage").className = "nf-lage " + a.warn; const V = el("sfVoll").classList, kann = !vs && kannMerken(), mk = el("sfMerken"); V.toggle("nf-wahl-da", a.knoepfe.length > 0); V.toggle("nf-merkt-nicht", !kann);
    if (mk) { mk.className = "nf-merken " + (F.merkArt || (kann ? "" : "leer")); setze("sfMerken", F.merkArt ? (F.merkArt === "ja" ? IC_HAKEN : "") + e(F.merkText) : "Hier merken"); setze("sfHoer", F.merkText, true); }
    const m = z.modus === "ziel" ? l.laenge : z.m, rest = l.laenge - m; el("sfBalken").style.transform = `scaleX(${(m / l.laenge).toFixed(4)})`; setze("sfRest", z.modus === "ziel" ? "Ende der Linie" : "noch " + entf(rest), true);
    if (vs) {
      setze("sfPause", F.fertig ? "Nochmal" : F.spiel ? "Pause" : "Weiter", true); setze("sfTempo", F.mal === 1 ? "Tempo 1x" : "Tempo 10x", true);
      if (!F.zieht) el("sfSpielOrt").value = String(Math.round(m)); el("sfVoll").classList.toggle("nf-schnell", F.mal > 1);
    } else {
      const stufe = SK.gpsStufe(F.acc, F.acc == null ? Infinity : SF._uhr() - F.accT); el("sfGps").className = "nf-gps " + stufe + (F.verboten ? " rot" : ""); setze("sfGps", `<i></i>${stufe === "gut" ? "GPS gut" : stufe === "schwach" ? "GPS schwach" : "Kein GPS"}`);
      const f = el("sfFrage"), auf = !!F.frage; if (f.hidden === auf) { f.hidden = !auf; if (auf) el("sfWeiter").focus({ preventScroll: true }); else if (document.activeElement === document.body) el("sfVoll").focus({ preventScroll: true }); }
      wachZeigen();
    }
    karte();
  }

  /* ---------- Karte: Fahrtrichtung oben, drei Ausschnitte, dreht nur bei echten Abbiegungen ---------- */
  // Nächste Stelle der Linie ab Meter von: { m, xy }
  function naechste(l, q, von) {
    let b = null;
    for (let i = 0; i < l.c.length - 1; i++) {
      if (l.c[i + 1] < von) continue; const [ax, ay] = l.xy[i], dx = l.xy[i + 1][0] - ax, dy = l.xy[i + 1][1] - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((q[0] - ax) * dx + (q[1] - ay) * dy) / l2)) : 0;
      const p = [ax + t * dx, ay + t * dy], d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (!b || d < b.d) b = { d, xy: p, m: l.c[i] + t * (l.c[i + 1] - l.c[i]) };
    }
    return b;
  }
  const px = (x, y) => `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  function karte() {
    const feld = el("sfKarte"); if (!feld || !F.z) return; const w = feld.clientWidth, h = feld.clientHeight; if (w < 60 || h < 60) return;
    const l = F.l, z = F.z, t = jetzt(), auf = z.modus === "auf" || z.modus === "ziel", basis = 0.75 * h / 200; // Meter zu Pixel in der nächsten Stufe
    const pos = F.pos ? l.zu([F.pos.lat, F.pos.lon]) : null, auto = auf ? FK.xy(l, z.m) : pos;
    const ab = auf ? { m: z.m, xy: FK.xy(l, z.m) } : z.modus === "neben" && pos ? naechste(l, pos, z.m - 50) : { m: F.m0, xy: FK.xy(l, F.m0) };
    let s = F.sicht; const neu = !s; if (neu) s = F.sicht = { kurs: FK.kurs(l, ab.m, 20, 50), auto: 0, stufe: 1, t: -1e9, modus: "" };
    // Drehen: nur auf der Linie, nur ab 25 Grad Unterschied, auf dem kürzeren Weg
    if (auf) { const k = FK.kurs(l, z.m, 20, 50), d = dreh(s.kurs, k); if (Math.abs(d) >= 25) s.kurs += d; }
    const fahrt = auf ? FK.kurs(l, z.m, 10, 15) : z.kurs; if (fahrt != null) s.auto += dreh(s.auto, fahrt);
    // Ausschnitt: 200, 400 oder 800 m voraus. Im Stand bleibt er. Abseits der Linie so weit, dass Auto und Linie zu sehen sind.
    const modus = auf ? "auf" : z.modus; let stufe = s.stufe, mitte = ab.xy, y = 0.75 * h;
    if (auf) { const v = z.v * 20, eng = v <= 200 ? 0 : v <= 400 ? 1 : 2; if (s.modus !== "auf") stufe = z.bekannt && z.v >= 2 ? eng : Math.min(stufe, 2); else if (z.v >= 2 && t - s.t >= 5000) { if (eng > stufe) stufe = eng; else if (eng < stufe && v < 170 * 2 ** (stufe - 1)) stufe = eng; } }
    else if (pos) {
      const r = s.kurs * Math.PI / 180, dx = pos[0] - ab.xy[0], dy = pos[1] - ab.xy[1], qx = Math.abs(dx * Math.cos(r) - dy * Math.sin(r)), qy = Math.abs(dx * Math.sin(r) + dy * Math.cos(r)), platz = Math.min((w - 90) / Math.max(qx, 1), (h - 90) / Math.max(qy, 1));
      const n = Math.max(0, Math.min(12, Math.ceil(Math.log2(basis / platz)))); if (n > stufe || s.modus !== modus || t - s.t >= 5000) stufe = n; mitte = [ab.xy[0] + dx / 2, ab.xy[1] + dy / 2]; y = h / 2;
    }
    if (stufe !== s.stufe || s.modus !== modus) s.t = t; s.stufe = stufe; s.modus = modus;
    const f = basis / 2 ** stufe, voraus = 200 * 2 ** stufe, bis = Math.min(l.laenge, ab.m + voraus * 1.8), d = (liste) => liste.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + (-p[1]).toFixed(1)).join("");
    if (!feld.firstChild) {
      const end = l.xy[l.xy.length - 1];
      feld.innerHTML = `<svg class="nf-netz"><g class="nf-dreh" id="sfDreh"><g class="nf-gleit" id="sfWelt"><g fill="none" stroke="var(--nf-linie)" stroke-linecap="round" stroke-linejoin="round"><path id="sfAlles" d="${d(l.xy)}" opacity=".3"/><path id="sfVor"/></g>
        <g id="sfPfeile" fill="none" stroke="#eceff4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></g>
        <g style="transform:${px(end[0], -end[1])}"><g class="nf-dreh nf-steht"><circle r="7" fill="#1b1f27" stroke="#eceff4" stroke-width="2"/><circle r="2.4" fill="#eceff4"/></g></g>
        <g id="sfTor"><g class="nf-dreh nf-steht"><circle r="12" fill="none" stroke="#5aa4ee" stroke-width="2.4"/></g></g><g id="sfSchilderK"></g>
        <g class="nf-gleit" id="sfAuto"><g class="nf-dreh" id="sfAutoD"><path id="sfAutoP" stroke="#1b1f27" stroke-width="1.6" stroke-linejoin="round" fill="#fff"/></g></g></g></g></svg><div class="nf-mass"><i id="sfMassB"></i><span id="sfMass"></span></div>`;
    }
    el("sfDreh").style.transform = `${px(w / 2, y)} rotate(${(-s.kurs).toFixed(1)}deg) scale(${f.toFixed(5)})`; el("sfWelt").style.transform = px(-mitte[0], mitte[1]);
    el("sfAlles").setAttribute("stroke-width", (3 / f).toFixed(2)); const vor = el("sfVor"); vor.setAttribute("stroke-width", (5 / f).toFixed(2));
    vor.setAttribute("d", d([FK.xy(l, ab.m)].concat(l.xy.filter((_, i) => l.c[i] > ab.m && l.c[i] < bis), [FK.xy(l, bis)])));
    // Kleine Winkel an festen Stellen der Linie zeigen die Richtung. An Ecken (15 m, auf der Übersicht 14 Bildpunkte) stünden sie schief: weglassen
    const r = Math.max(15, 14 / f), ecke = (m) => Math.abs(dreh(FK.kurs(l, m, r * 1.3, 0), FK.kurs(l, m, 0, r * 1.3))) > 15;
    const schritt = voraus / 4, pfeile = []; for (let m = Math.ceil((ab.m + schritt * 0.4) / schritt) * schritt; m < Math.min(bis, l.laenge - 5) && pfeile.length < 6; m += schritt) { if (ecke(m)) continue; const p = FK.xy(l, m); pfeile.push(`<path d="M-5 3L0-3L5 3" transform="translate(${p[0].toFixed(1)} ${(-p[1]).toFixed(1)}) rotate(${FK.kurs(l, m).toFixed(0)}) scale(${(1 / f).toFixed(3)})"/>`); }
    setze("sfPfeile", pfeile.join(""));
    const tor = el("sfTor"); tor.style.display = z.modus === "suche" ? "" : "none"; tor.style.transform = px(ab.xy[0], -ab.xy[1]);
    const zeig = F.art === "vorschau" || F.schilder, tag = heute(), da = new Set();
    setze("sfSchilderK", !zeig ? "" : F.stellen.filter((x) => { const k = F.mk[x.i]; if (da.has(x.i) || x.m < ab.m - 5 || x.m > bis || (k.typ === "baustelle" && k.bis && k.bis < tag)) return false; da.add(x.i); return !!SK.schild(k.typ); }).reverse().map((x) => {
      const p = FK.xy(l, x.m), sc = SK.schild(F.mk[x.i].typ), o = 'x="-10" y="-10" width="20" height="20"';
      return `<g style="transform:${px(p[0], -p[1])}"><g class="nf-dreh nf-steht"><circle r="14" fill="#fff"/>${sc.bild ? `<image href="${e(sc.bild)}" ${o}/>` : sc.svg.replace("<svg ", `<svg ${o} `)}</g></g>`; }).join(""));
    feld.querySelectorAll(".nf-steht").forEach((g) => { g.style.transform = `rotate(${s.kurs.toFixed(1)}deg) scale(${(1 / f).toFixed(4)})`; });
    const au = el("sfAuto"); au.style.display = auto ? "" : "none"; if (auto) { au.style.transform = px(auto[0], -auto[1]); el("sfAutoD").style.transform = `rotate(${(fahrt == null ? s.kurs : s.auto).toFixed(1)}deg) scale(${(1 / f).toFixed(4)})`; el("sfAutoP").setAttribute("d", fahrt == null ? "M-7 0a7 7 0 1 0 14 0a7 7 0 1 0-14 0z" : "M0-15L10 11L0 5.5L-10 11z"); }
    const mass = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000].find((x) => x * f >= 36) || 500000; el("sfMassB").style.width = Math.round(mass * f) + "px"; setze("sfMass", mass < 1000 ? mass + " m" : mass / 1000 + " km", true);
  }

  /* ---------- Vorschau: dieselbe Anzeige mit künstlichen Messungen, eigene Zeit, kein Standort ---------- */
  function vorschau() { const m = F.m0; neueFahrt("vorschau", m); Object.assign(F, { vt: 1000, vm: m, ein: m, mal: 1, fertig: false, zieht: false }); fahrtZeichnen(); schirmNeu(); springen(m); }
  // Immer ein Schritt = 1 s Fahrzeit = 13,9 m, auch bei 10x
  const schritt = sicher(() => {
    if (!F || F.art !== "vorschau") return; rechnen(FK.probe(F.l, F.vm, SCHRITT_M, F.vt));
    if (F.vm >= F.l.laenge) { F.fertig = true; clearInterval(F.spiel); F.spiel = null; }
    zeigen(); if (F.fertig) return; F.vm = Math.min(F.l.laenge, F.vm + SCHRITT_M); F.vt += 1000;
  });
  function spielen() { clearInterval(F.spiel); F.spiel = setInterval(schritt, 1000 / F.mal); }
  function springen(m) { const x = Math.max(0, Math.min(F.maxAb, m)); Object.assign(F, { z: FK.neu(x), m0: x, vm: x, liste: [], pause: false, letzte: 0, fertig: false, sicht: null }); schritt(); spielen(); zeigen(); }

  /* ---------- Danach ---------- */
  function ende() {
    const z = F.z, l = F.l, fertig = z.modus === "ziel", war = F.warAuf || F.vorher > 0, n = F.darfMerken ? SF.gemerkt(F.s.id).length : 0;
    alleAus(); if (!war && !n) { schliessen(); return; } // gar nicht erst losgekommen
    const weg_ = F.vorher + (F.warAuf ? Math.max(0, (fertig ? l.laenge : z.m) - F.m0) : 0);
    F.art = "ende"; if (F.ro) { F.ro.disconnect(); F.ro = null; } clearTimeout(F.hinweisT);
    voll(true, `<div class="nf-kopf"><button class="nf-x" id="sfX" aria-label="Schließen">${IC_X}</button><div class="nf-name">${e(F.s.name)}</div></div>
      <div class="nf-rumpf"><div class="nf-seite" style="padding-top:22px;"><b class="nf-gross" id="sfGross" role="status">${fertig ? "Geschafft" : "Beendet"}</b><p class="nf-klar">${SK.kmText(Math.min(l.laenge, weg_)).replace(" km", "")} von ${SK.kmText(l.laenge)} gefahren</p>
        ${n ? `<p class="nf-danach">${n === 1 ? "1 Stelle gemerkt. Wähle jetzt im Stand das Schild." : n + " Stellen gemerkt. Wähle jetzt im Stand die Schilder."}</p>` : ""}</div></div>
      <div class="nf-fuss">${n ? '<button class="nf-still" id="sfSpaeter">Später</button><button class="nf-voll" id="sfWaehlen">Schilder wählen</button>' : '<button class="nf-voll" id="sfSpaeter">Fertig</button>'}</div>`);
    el("sfX").addEventListener("click", () => schliessen()); el("sfSpaeter").addEventListener("click", () => schliessen());
    // Zuerst ganz schließen, dann bearbeiten: Sonst schlösse Android-Zurück das Falsche
    if (n) el("sfWaehlen").addEventListener("click", () => { const id = F.s.id; schliessen(true); window.STR.bearbeiten(id, SF.gemerkt(id)); nachholen(); });
    schirmNeu();
  }
})();
