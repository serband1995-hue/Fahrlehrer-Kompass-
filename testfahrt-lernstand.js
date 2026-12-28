/* Prüfungstestfahrt, Stufe D: die Seite „Lernstand“ eines Schülers und die Zeile „Üben: …“ auf der Karte in der Akte.
   - Rechnet nichts selbst: Alles kommt aus testfahrt-lernstand-kern.js (window.TL), die Fahrten aus testfahrt.js (TF.fahrten).
   - Ändert nie eine Fahrt. In die Akte kommt etwas nur auf Tipp (fokusSetzen in index.html) und geht wieder heraus.
   - Kein Urteil und kein Prozentwert: Der Fahrlehrer entscheidet. Sichtbar nur, wo die Testfahrt sichtbar ist (TF.an).
   - Die Seite trägt data-stand, nie data-sid: Sonst zeichnete testfahrt.js hier die Testfahrt-Seite hinein. */
(function () {
  "use strict";
  // Eine der anderen Dateien fehlt oder ist noch alt: lieber gar kein Lernstand. Nach dem nächsten Öffnen ist alles da.
  if (typeof TK === "undefined" || typeof TL === "undefined" || !TL.punktVon || !window.TF || !TF.fahrten || typeof fokusSetzen !== "function") return;
  const TLS = {};
  const e = (s) => esc(s), el = (id) => document.getElementById(id);
  const uid = () => (typeof _authUser !== "undefined" && _authUser ? _authUser.id : null);
  const schueler = (sid) => (DB.students || []).find((x) => x.id === sid);
  const da = () => document.querySelector("#view .tls-seite[data-stand]");
  const klasse = (s) => TK.klasse(s.form), mal = (n) => (n === 1 ? "einmal" : n + " Mal");
  const gross = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const PFEIL = '<svg class="tf-li" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9.5 5.5 16 12 9.5 18.5"/></svg>', AUF = PFEIL.replace("M9.5 5.5 16 12 9.5 18.5", "M6 9.5 12 15.5 18 9.5");
  const lage = (sid) => { const s = schueler(sid); return s ? TL.lernstand(TF.fahrten(sid), klasse(s)) : null; };

  // Für die Karte in der Akte. Ein Fehler hier darf die Karte nie aufhalten.
  TLS.kurz = (sid) => { try { const L = lage(sid), v = L ? TL.vorschlaege(L) : []; return v.length ? "Üben: " + TL.fokusText(v) : ""; } catch (x) { return ""; } };
  // Die Zeile auf der Testfahrt-Seite, unten im obersten Kasten. ueben: auch zeigen, was zu üben ist. Leer, solange es in dieser Klasse keine Fahrt gibt.
  TLS.zeile = (sid, ueben) => { try { const L = lage(sid), t = ueben ? TLS.kurz(sid) : ""; return L && L.n ? `<button type="button" class="tls-zeile" id="tfLernstand"><span><b>Lernstand</b>${t ? `<span class="tls-kurz">${e(t)}</span>` : ""}</span>${PFEIL}</button>` : ""; } catch (x) { return ""; } };

  // Offene Klappen je Konto und Schüler, nur im Arbeitsspeicher. Sonst merkt sich diese Datei nichts.
  let klappen = new Map(), gemalt = "", strecken = ""; // strecken: "neu" = gerade vom Server, "alt" = Abruf ging nicht, "" = noch keine Antwort
  const offen = (sid) => { const k = uid() + "|" + sid; if (!klappen.has(k)) klappen.set(k, new Set()); return klappen.get(k); };
  TLS.vergessen = () => { klappen = new Map(); gemalt = ""; strecken = ""; };

  /* ---------- Teile der Seite ---------- */
  const hinweise = (sid, L) => {
    const w = TF.fahrten(sid).filter((f) => f.wartet && f.klasse === L.klasse), nein = w.filter((f) => f.fehler).length, n = w.length - nein, z = [];
    if (TF.nichtNeu && TF.nichtNeu(sid)) z.push("Stand aus dem Handy");
    if (n) z.push(n === 1 ? "Eine Fahrt wartet noch auf Internet und zählt schon mit." : `${n} Fahrten warten noch auf Internet und zählen schon mit.`);
    if (nein) z.push(nein === 1 ? "Eine Fahrt wurde nicht gespeichert, zählt hier aber mit." : `${nein} Fahrten wurden nicht gespeichert, zählen hier aber mit.`);
    return z.map((t) => `<p class="tf-klein">${t}</p>`).join("");
  };
  const bildVon = (v) => (v.art === "situation" ? TK.bild({ k: "ort", o: v.o }) : TK.schild(v.k));
  const punktVon = (c) => (c && TK.punktFeld && TK.punktFeld(c) ? TK.punktText(c) : "");

  function uebenHTML(s, L, v) {
    // Eingriffe ohne Schild: Die App weiß nicht, wobei eingegriffen wurde. Sie rät nicht, sondern zeigt auf die Fahrt.
    const ohne = L.fahrten.slice(-2).filter((a) => a.eingriffeOhne > 0).reverse();
    const text = TL.fokusText(v), steht = String(s.next || ""), gleich = !!text && steht === text;
    return `<section class="tf-kasten tls-ueben"><b>Als Nächstes üben</b>
      ${ohne.map((a) => { const t = TL.tag(a.beginn); const satz = `${a.eingriffeOhne === 1 ? "1 Eingriff" : a.eingriffeOhne + " Eingriffe"} ohne Schild${t ? " am " + t : ""}`; return `<button type="button" class="tls-ohne" data-fahrt="${e(a.id)}" aria-label="${satz}, Fahrt ansehen"><span>${satz.replace("am ", "am\u00a0")}</span>${PFEIL}</button>`; }).join("")}
      ${v.map((x) => { const p = punktVon(x.punkt); return `<div class="tls-punkt"><span class="tls-bild">${bildVon(x)}</span><span class="tls-text"><b>${e(x.name)}</b><span>${e(x.grund.replace(/ am (?=\d)/g, " am\u00a0"))}</span>${p ? `<span>${e(p)}</span>` : ""}</span></div>`; }).join("")}
      ${v.length ? `<span class="tls-satz">${L.n === 1 ? "Aus einer Fahrt" : `Aus ${L.n} Fahrten`}. Du entscheidest.</span>` : ohne.length ? "" : `<span class="tls-satz">${L.bewertet || L.leicht || L.erheblich ? "Gerade fällt nichts auf." : "Noch keine Stelle bewertet."}</span>`}
      ${v.length && !gleich ? `<button type="button" class="tf-voll tls-knopf" id="tlsNehmen" data-text="${e(text)}">Als nächsten Fokus nehmen</button>` : ""}
      ${steht ? `<div class="tls-akte"><span>${gleich ? "Steht in der Akte" : `In der Akte steht: ${e(_fokusAnzeige(steht))}`}</span><button type="button" class="tf-textlink" id="tlsWeg">${gleich ? "Entfernen" : "Aus der Akte entfernen"}</button></div>` : ""}
    </section>`;
  }

  function faktenHTML(s, L) {
    const a = { umschreiber: !!s.umschreiber }; // dieselben Quellen wie in der Akte
    try { if (s.plan && s.plan.sonder) a.sonder = sonderDefFuer(s).map((d) => ({ name: d.label.replace("fahrt", ""), ist: sfCount(s.plan.sonder[d.key]), soll: d.soll })); if (s.plan) a.theorie = !!s.plan.theorie; } catch (x) {}
    const z = TL.fakten(L, a).filter((x) => x.k !== "keine"); if (!z.length) return "";
    const kurz = (x) => x.k === "sonder" || x.k === "theorie";
    const zeile = (x) => `<div class="tls-${x.art}"><span>${e(x.name)}</span><b>${e(x.wert)}</b></div>`;
    const oben = z.filter((x) => !kurz(x)), unten = z.filter(kurz);
    return `<section class="tf-kasten tls-fakten"><b>${L.n ? "Letzte Testfahrt" : "Ausbildung"}</b>${oben.length ? `<div class="tls-lang">${oben.map(zeile).join("")}</div>` : ""}${unten.length ? `${oben.length ? '<p class="tls-zwischen">Ausbildung</p>' : ""}<div class="tls-paar">${unten.map(zeile).join("")}</div>` : ""}</section>`;
  }

  function streckeHTML(v) {
    if (typeof SK === "undefined" || !window.STR || !STR.aktiv || !STR.aktiv() || !STR.liste_) return "";
    const r = TL.strecken(v.filter((x) => x.o).map((x) => x.o), STR.liste_(), SK.SCHILDER.map((x) => x.k).filter(TL.istSituation)); if (r.stand === "kein_ziel" || r.stand === "kein_schild_moeglich") return "";
    // „Es gibt keine“ stimmt nur mit frischem Stand. Ohne Antwort vom Server steht hier lieber nichts.
    if (strecken !== "neu" && (r.stand === "keine_strecke" || (strecken === "alt" && r.stand !== "passt"))) return "";
    const namen = (l) => l.map(TK.ortName);
    const satz = { keine_strecke: "Noch keine Strecke angelegt.",
      keine_schilder: `${r.anzahl === 1 ? "Auf eurer Strecke" : `Auf euren ${r.anzahl} Strecken`} sind noch keine Schilder eingetragen. Mit Schildern steht hier die passende Strecke.`, nichts_passend: `Auf keiner Strecke gibt es: ${namen(r.nichtDabei).join(", ")}.` }[r.stand];
    // Was auf keiner Strecke vorkommt, steht einmal unten und nicht noch einmal bei jeder Strecke
    const knopf = (x) => `<button type="button" class="tls-strecke" data-strecke="${e(x.id)}"><span class="tls-text"><b>${e(x.name)}</b><span>${e(TL.streckenGrund(Object.assign({}, x, { fehlt: x.fehlt.filter((o) => !r.nichtDabei.includes(o)) })))}</span><span>${SK.kmText(x.laenge)}</span></span>${PFEIL}</button>`;
    return `<section class="tf-kasten tls-strecken"><b>Passende Strecke</b>${satz ? `<span>${e(satz)}</span><button type="button" class="tf-textlink" id="tlsStrecken">Strecken öffnen</button>`
      : `${knopf(r.liste[0])}${r.liste[1] ? `<span class="tls-oder">Oder</span>${knopf(r.liste[1])}` : ""}${r.nichtDabei.length ? `<span class="tls-satz">Auf keiner Strecke: ${e(namen(r.nichtDabei).join(", "))}</span>` : ""}<p class="tf-klein">Nach den Schildern, die ihr eingetragen habt.</p>`}</section>`;
  }

  const WORT = { sicher: "sicher", fehler: "Fehler", erheblich: "erheblicher Fehler", eingriff: "Eingriff" };
  function klappenHTML(sid, L) {
    const auf = offen(sid), klappe = (k, name, inhalt) => `<details class="tls-klappe" data-k="${k}"${auf.has(k) ? " open" : ""}><summary><span>${name}</span>${AUF}</summary><div>${inhalt}</div></details>`;
    const zahlen = (s) => { const t = [[s.fehler, "mit Fehler"], [s.eingriff, "mit Eingriff"]].filter((x) => x[0]);
      return !t.length ? gross(mal(s.sicher)) + " sicher" : s.mal === 1 ? "Einmal " + t[0][1] : [`${s.mal} Mal bewertet`].concat(t.map((x) => mal(x[0]) + " " + x[1])).join(", "); };
    const zeichen = (s) => { const l = s.verlauf.slice(-5); return l.length < 2 ? "" : `<span class="tls-verlauf" role="img" aria-label="${e(l.map((x) => (TL.tag(x.beginn) + " " + WORT[x.stand]).trim()).join(", "))}">${l.map((x) => TK.standZeichen(x.stand === "erheblich" ? "fehler" : x.stand, x.stand === "erheblich")).join("")}</span>`; };
    const punkte = L.punkte.filter((p) => punktVon(p.k)).slice(0, 5), t = [];
    if (L.situationen.length) t.push(klappe("sit", "Alle Situationen", L.situationen.map((s) => `<div class="tls-punkt"><span class="tls-bild tls-klein">${TK.bild({ k: "ort", o: s.o })}</span><span class="tls-text"><b>${e(s.name)}</b><span>${zahlen(s)}</span>${zeichen(s)}</span></div>`).join("")));
    if (L.bereiche.length) t.push(klappe("fehler", "Häufigste Fehler", punkte.map((p) => `<p>${e(TK.punktText(p.k))}, ${mal(p.n)}</p>`).join("") + `<p class="tls-zwischen">Nach Bereich</p>${L.bereiche.map((b) => `<p class="tls-bereich"><span>${e(TK.name(b.k))}</span><span>${mal(b.n)}</span></p>`).join("")}`));
    return t.length ? `<section class="tf-kasten tls-mehr">${t.join("")}</section>` : "";
  }

  function html(s) {
    const L = TL.lernstand(TF.fahrten(s.id), klasse(s)), v = TL.vorschlaege(L);
    return `<h1 class="tf-name">${e(s.name)}</h1>${hinweise(s.id, L)}
      ${L.n ? uebenHTML(s, L, v) : `<section class="tf-kasten"><span>Noch keine Testfahrt in dieser Klasse. Danach siehst du hier, was ihr üben könnt.</span><button type="button" class="tf-voll tls-knopf" id="tlsFahrt">Zur Testfahrt</button></section>`}
      ${faktenHTML(s, L)}${L.n ? streckeHTML(v) + klappenHTML(s.id, L) : ""}
      ${L.andere ? `<p class="tf-klein">${L.andere === 1 ? "Eine Fahrt in einer anderen Klasse zählt" : L.andere + " Fahrten in einer anderen Klasse zählen"} hier nicht mit.</p>` : ""}`;
  }

  /* ---------- Zeichnen ---------- */
  TLS.seite = (sid) => {
    const s = schueler(sid); if (!s || (typeof _fsAgg !== "undefined" && _fsAgg)) { routeHome(); return; } if (!TF.an()) { routeDetail(sid); return; }
    $("#tbTitle").textContent = "Lernstand"; setFab(false); view.scrollTop = 0;
    view.innerHTML = `<div class="view-inner tf-seite tls-seite fade-up" data-stand="${e(sid)}"></div>`; gemalt = ""; malen(s); laden(sid);
  };
  function malen(s) {
    const d = da(), neu = html(s), vergleich = neu.replace(/" open>/g, '">'); if (!d || vergleich === gemalt) return; // nichts anders: Klappen, Tastatur-Fokus und Stelle bleiben unberührt
    const y = view.scrollTop, fokus = d.contains(document.activeElement) ? document.activeElement.id : ""; gemalt = vergleich; d.innerHTML = neu; const sid = s.id;
    const tipp = (id, f) => { const b = el(id); if (b) b.addEventListener("click", f); };
    tipp("tlsNehmen", () => nehmen(sid, el("tlsNehmen").dataset.text)); tipp("tlsWeg", () => fokusSetzen(sid, "", "Aus der Akte entfernt")); tipp("tlsFahrt", () => routeTestfahrt(sid)); tipp("tlsStrecken", () => routeStrecken());
    d.querySelectorAll("[data-fahrt]").forEach((b) => b.addEventListener("click", () => routeTestfahrtAnsehen(b.dataset.fahrt)));
    d.querySelectorAll("[data-strecke]").forEach((b) => b.addEventListener("click", () => routeStreckeDetail(b.dataset.strecke)));
    d.querySelectorAll("details").forEach((k) => k.addEventListener("toggle", () => { if (k.isConnected) offen(sid)[k.open ? "add" : "delete"](k.dataset.k); }));
    view.scrollTop = y; if (fokus && el(fokus)) el(fokus).focus({ preventScroll: true });
  }
  TLS.auffrischen = () => {
    const d = da(); if (!d || TF.offen()) return; const s = schueler(d.dataset.stand); // Objekt immer neu holen, der Abgleich ersetzt es
    if (!s || !TF.an()) return; malen(s);
  };
  // Erst das, was im Handy liegt, dann frisch vom Server. Eine späte Antwort zeichnet nur, wenn noch dieselbe Seite und dasselbe Konto da sind.
  function laden(sid) {
    const u = uid(), seite = da(), gilt = () => uid() === u && seite.isConnected && da() === seite;
    TF.standLaden().then(() => (gilt() && TF.an() ? TF.listeLaden(sid) : false)).then(() => { if (!gilt()) return; if (!TF.an()) routeDetail(sid); else TLS.auffrischen(); }).catch(() => {});
    if (window.STR && STR.laden) Promise.resolve(STR.laden()).catch(() => false).then((da2) => { if (uid() === u) strecken = da2 ? "neu" : "alt"; if (gilt()) TLS.auffrischen(); }).catch(() => {});
  }
  function nehmen(sid, text) { // text: genau das, was auf dem Schirm stand
    const s = schueler(sid); if (!s || !text || !TF.an()) return;
    const steht = String(s.next || ""); if (steht && steht !== text && !confirm(`In der Akte steht: „${_fokusAnzeige(steht)}“. Ersetzen?`)) return;
    fokusSetzen(sid, text, "Steht jetzt in der Akte");
  }

  /* ---------- Aussehen: Alle eigenen Klassen beginnen mit tls-, denn diese Regeln hängen bei jedem Nutzer in der Seite ---------- */
  const css = document.createElement("style"); css.id = "tls-css"; css.textContent = `
.tls-kurz{display:-webkit-box !important;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;}
.tls-seite b{font-weight:600;}
.tls-zeile:is(.tf-seite *){display:flex;align-items:center;gap:10px;width:calc(100% + 4px);min-height:52px;margin:10px 0 -7px;padding:9px 0;background:none;border:0;border-top:1px solid var(--tf-r);text-align:left;}.tls-zeile>span{flex:1;min-width:0;}.tls-zeile b{display:block;font-size:15px;line-height:1.4;color:var(--tf-g);}.tls-zeile .tls-kurz{-webkit-line-clamp:none;font-size:13.5px;font-weight:500;line-height:1.45;color:var(--tf-t2);}
.tls-zeile:is(.tf-achtung *){border-top-color:#E0A73E;}.tls-zeile:is(.tf-achtung *) b{color:#2F6B47;}.tls-zeile:is(.tf-achtung *) .tls-kurz,.tls-zeile:is(.tf-achtung *) .tf-li{color:#4A3000;}
.tls-punkt{display:flex;align-items:center;gap:14px;padding:11px 0;}.tls-punkt+.tls-punkt{border-top:1px solid var(--tf-r);}
.tls-bild{flex:0 0 42px;height:42px;}.tls-bild svg{display:block;width:100%;height:100%;}.tls-bild.tls-klein{flex-basis:32px;height:32px;}
.tls-text{flex:1;min-width:0;}.tls-text b,.tls-text span{display:block;overflow-wrap:anywhere;}.tls-text b{font-size:15.5px;line-height:1.35;hyphens:auto;}.tls-text span{font-size:13.5px;line-height:1.45;color:var(--tf-t2);}
.tls-ueben .tls-text b{font-size:18px;line-height:1.3;}.tls-ueben>.tls-satz,.tls-strecken>.tls-satz{font-size:13.5px;color:var(--tf-t2);}.tls-ueben>.tls-punkt~.tls-satz{padding-top:9px;border-top:1px solid var(--tf-r);}
.tls-seite .tls-ohne{display:flex;align-items:center;gap:10px;width:100%;min-height:48px;padding:6px 0;background:none;border:0;text-align:left;font-size:15px;line-height:1.4;font-weight:600;color:var(--tf-rot);}.tls-ohne>span{flex:1;min-width:0;}.tls-seite .tls-ohne+.tls-ohne{border-top:1px solid var(--tf-r);}.tls-ohne:last-child{margin-bottom:-8px;}.tls-ohne+.tls-punkt{border-top:1px solid var(--tf-r);}
.tls-seite .tls-knopf{width:100%;margin-top:12px;}
.tls-knopf+.tls-akte{padding-top:10px;}.tls-akte{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0 16px;margin-bottom:-8px;font-size:14px;line-height:1.4;color:var(--tf-t2);}.tls-akte span{min-width:0;overflow-wrap:anywhere;}.tls-seite .tls-akte .tf-textlink{margin:0;font-size:14.5px;}
.tls-lang>div,.tls-paar>div{min-width:0;padding:8px 0;}.tls-lang>div{border-bottom:1px solid var(--tf-r);}.tls-fakten div>span{display:block;font-size:13px;line-height:1.4;color:var(--tf-t2);}.tls-fakten div>b{display:block;font-size:15px;font-weight:500;line-height:1.4;overflow-wrap:anywhere;}
.tls-paar{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,8.2em),1fr));gap:0 16px;}.tls-fakten .tls-ernst>b{font-weight:600;color:var(--tf-rot);}.tls-seite .tls-zwischen{margin:0;padding:12px 0 2px;font-size:13px;font-weight:600;line-height:1.4;color:var(--tf-t2);}.tls-fakten .tls-lang>div:last-child{border-bottom:0;}.tls-fakten .tls-lang+.tls-zwischen{border-top:1px solid var(--tf-r);}
.tls-seite .tls-strecke{display:flex;align-items:center;gap:10px;width:100%;min-height:56px;padding:9px 0;background:none;border:0;text-align:left;color:var(--tf-t);}.tls-strecke .tf-li,.tls-ohne .tf-li,.tls-zeile .tf-li,.tls-klappe .tf-li{flex:none;width:19px;height:19px;color:var(--tf-t2);}
.tls-oder{font-size:13px;color:var(--tf-t2);}.tls-strecken>.tf-klein{margin-top:4px;}
.tls-mehr{padding-top:2px;padding-bottom:2px;}.tls-klappe+.tls-klappe{border-top:1px solid var(--tf-r);}.tls-klappe summary{display:flex;align-items:center;gap:8px;min-height:48px;list-style:none;font-weight:600;color:var(--tf-g);cursor:pointer;}
.tls-klappe summary::-webkit-details-marker{display:none;}.tls-klappe summary>span{flex:1;min-width:0;}.tls-klappe[open] summary .tf-li{transform:rotate(180deg);}.tls-klappe>div{padding-bottom:8px;}.tls-klappe p{margin:0;padding:6px 0;font-size:14.5px;line-height:1.4;}
.tls-klappe .tls-punkt{gap:12px;padding:9px 0;}.tls-text .tls-verlauf{display:flex;gap:4px;margin-top:5px;}.tls-verlauf svg{display:block;width:20px;height:20px;}
.tls-klappe p+.tls-zwischen{margin-top:6px;border-top:1px solid var(--tf-r);}.tls-klappe .tls-bereich{display:flex;flex-wrap:wrap;gap:0 16px;}.tls-bereich>span{min-width:0;overflow-wrap:anywhere;}.tls-bereich>span+span{flex:none;margin-left:auto;color:var(--tf-t2);}`;
  document.head.appendChild(css);
  window.TLS = TLS;
})();
