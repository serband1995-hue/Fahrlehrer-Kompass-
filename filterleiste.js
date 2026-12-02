/* Filterleiste (W42, „Ordnung im Büro“ Schritt 1) – ein wiederverwendbarer Baustein ohne Abhängigkeiten.
   Zwei Teile:
   1. Die Zeile über einer Liste/einem Kalender: vorne z. B. die Suche, dann der Knopf „Filter (n)“, dann die aktiven
      Filter als kleine Marken mit ✕ und „Zurücksetzen“. Die Zeile bricht nie um: was nicht passt, wird zu „+n“.
        html = Filterleiste.zeileHTML({ knopfId, anzahl, marken: [{ id, text, wegbar }], vorne, zuruecksetzen })
        Filterleiste.zeileBinden(element, { oeffnen(), weg(id), zuruecksetzen() })
   2. Das Filter-Blatt: schiebt sich von rechts herein, die Seite dahinter wird unscharf. Abschnitte mit Mehrfach- oder
      Einfachwahl, Suche ab 8 Einträgen, „Alle / Keinen“. Jede Änderung wirkt sofort (Rückruf aenderung).
        Filterleiste.oeffnen({ titel, abschnitte: () => [...], aenderung(id, werte, abschnitt), zuruecksetzen(), zu(grund), fokus: () => element })
        Abschnitt: { id, titel, mehrfach (Standard true), eintraege: [{ wert, text, farbe, zusatz }], gewaehlt: [wert…], hinweis }
      Schließen: „Fertig“, ✕, Tippen auf den Hintergrund, Esc, Zurück-Taste (eigener Verlaufseintrag, die Seite bleibt).
   Die Seite muss die Design-Werte (--a1…--a6, --r-feld/--r-karte/--r-marke, --schatten-auf, --s-klein…--s-seite) und die
   Farben (--surface, --txt, --muted, --line-soft, --feld, --akzent, --akzent-dark, --bg, --surface-2) bereitstellen (buero.css). */
(function (W) {
  "use strict";
  const D = W.document;
  const SUCHE_AB = 8;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const wenigBewegung = () => !!(W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const TRICHTER = '<svg class="fl-symbol" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M4 5h16l-6.2 7.4V19l-3.6-1.8v-4.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';

  let blatt = null;        // das offene Blatt
  let nrZaehler = 0;
  let wartePop = null;     // nach eigenem history.back(): Rückruf, sobald der Verlauf zurück ist

  /* ---------- 1. Zeile ---------- */
  function zeileHTML(o) {
    const marken = o.marken || [];
    const n = o.anzahl || 0;
    const offen = !!blatt;
    return `<div class="fl-zeile filterzeile" data-fl-zeile>
      ${o.vorne ? `<div class="fl-vorne">${o.vorne}</div>` : ""}
      <button type="button" class="fl-knopf${n ? " fl-aktiv" : ""}" id="${esc(o.knopfId || "flKnopf")}" aria-haspopup="dialog" aria-expanded="${offen}" aria-label="Filter${n ? ", " + n + " aktiv" : ""}">${TRICHTER}<span>Filter</span>${n ? `<span class="fl-zahl" aria-hidden="true">${n}</span>` : ""}</button>
      ${marken.length ? '<span class="fl-umbruch" aria-hidden="true"></span>' : ""}
      ${marken.length ? `<ul class="fl-marken" aria-label="Aktive Filter">${marken.map((m) => `<li class="fl-marke${m.wegbar === false ? " fl-fest" : ""}"><span class="fl-marke-text">${esc(m.text)}</span>${m.wegbar === false ? "" : `<button type="button" class="fl-weg" data-fl-weg="${esc(m.id)}" aria-label="${esc(m.text)}: Filter entfernen">✕</button>`}</li>`).join("")}</ul><span class="fl-mehr-li" hidden><button type="button" class="fl-mehr" data-fl-mehr>+0</button></span>` : ""}
      ${o.zuruecksetzen ? `<button type="button" class="fl-reset" data-fl-reset>Zurücksetzen</button>` : ""}
    </div>`;
  }
  let ro = null, roZiel = null;
  function zeileBinden(z, h) {
    if (!z) return;
    const k = z.querySelector(".fl-knopf");
    if (k) k.addEventListener("click", () => h.oeffnen && h.oeffnen());
    z.querySelectorAll("[data-fl-weg]").forEach((b) => b.addEventListener("click", () => h.weg && h.weg(b.dataset.flWeg)));
    const m = z.querySelector("[data-fl-mehr]"); if (m) m.addEventListener("click", () => h.oeffnen && h.oeffnen());
    const r = z.querySelector("[data-fl-reset]"); if (r) r.addEventListener("click", () => h.zuruecksetzen && h.zuruecksetzen());
    passen(z);
    // Größe ändert sich (Fenster, Drehen, Schrift geladen): neu einpassen. Immer nur die aktuelle Zeile beobachten.
    if (W.ResizeObserver) {
      if (!ro) ro = new W.ResizeObserver(() => { if (roZiel && roZiel.isConnected) passen(roZiel); });
      if (roZiel) ro.unobserve(roZiel);
      roZiel = z; ro.observe(z);
    }
  }
  // Eine Zeile: zuerst alle Marken; passt es nicht, von hinten Marken zu „+n“ zusammenfassen; reicht das nicht, „Zurücksetzen“ ausblenden
  // (das gibt es auch im Blatt).
  function passen(z) {
    const liste = z.querySelector(".fl-marken");
    const reset = z.querySelector(".fl-reset");
    const marken = liste ? [...liste.querySelectorAll(".fl-marke")] : [];
    const mehrLi = z.querySelector(".fl-mehr-li"), mehr = mehrLi && mehrLi.querySelector(".fl-mehr");
    // gemessen an den Kästen selbst (die vergrößerte Tippfläche des ✕ ragt absichtlich über die Marke hinaus)
    const passt = () => {
      if (z.scrollWidth > z.clientWidth + 1) return false;
      // nichts darf in eine weitere Zeile rutschen (am Handy gilt das für die Zeile unter der Suche)
      const um = z.querySelector(".fl-umbruch"), umAn = um && um.offsetParent !== null;
      const kinder = [...z.children].filter((x) => x.offsetParent !== null && !x.classList.contains("fl-umbruch"));
      const zeile = umAn ? kinder.filter((x) => x.compareDocumentPosition(um) & Node.DOCUMENT_POSITION_PRECEDING) : kinder;
      const mitte = (x) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; };
      if (zeile.length && zeile.some((x) => Math.abs(mitte(x) - mitte(zeile[0])) > 2)) return false;
      if (!liste || liste.hidden) return true;
      const rechts = liste.getBoundingClientRect().right + 1;
      return marken.every((m) => m.hidden || m.getBoundingClientRect().right <= rechts);
    };
    const setze = (n) => {
      marken.forEach((x, i) => { x.hidden = i >= n; });
      if (liste) liste.hidden = n <= 0; // leere Liste nimmt sonst einen Abstand weg
      if (mehrLi) {
        const rest = marken.length - n;
        mehrLi.hidden = rest <= 0;
        mehr.textContent = "+" + rest;
        mehr.setAttribute("aria-label", rest === 1 ? "1 weiterer Filter, Filter öffnen" : rest + " weitere Filter, Filter öffnen");
      }
    };
    // Vorrang: möglichst viele Marken mit „Zurücksetzen“; dann lieber eine Marke ohne „Zurücksetzen“ (das gibt es auch im Blatt);
    // zuletzt nur „+n“
    const versuche = (mitReset, ab) => { if (reset) reset.hidden = !mitReset; for (let n = marken.length; n >= ab; n--) { setze(n); if (passt()) return true; } return false; };
    if (versuche(true, Math.min(1, marken.length))) return;
    if (reset && versuche(false, Math.min(1, marken.length))) return;
    if (versuche(true, 0)) return;
    if (reset) versuche(false, 0);
  }

  /* ---------- 2. Blatt ---------- */
  function abschnittHTML(a, i, nr) {
    const mehrfach = a.mehrfach !== false;
    const g = new Set(a.gewaehlt || []);
    const name = `fl${nr}-${i}`;
    const suche = a.eintraege.length >= (a.sucheAb || SUCHE_AB)
      ? `<input type="search" class="fl-suche" data-fl-suche placeholder="${esc(a.titel)} suchen" aria-label="${esc(a.titel)} suchen" autocomplete="off">` : "";
    const kurz = mehrfach ? `<span class="fl-kurz"><button type="button" class="fl-textknopf" data-fl-alle>Alle</button><button type="button" class="fl-textknopf" data-fl-keine>Keinen</button></span>` : "";
    const zeilen = a.eintraege.map((e) => `<label class="fl-wahl" data-fl-such="${esc(String(e.text || "").toLowerCase())}"><input type="${mehrfach ? "checkbox" : "radio"}" name="${name}" value="${esc(e.wert)}"${g.has(e.wert) ? " checked" : ""}>${e.farbe ? `<span class="fl-punkt" style="background:${esc(e.farbe)}" aria-hidden="true"></span>` : ""}<span class="fl-wahl-text">${esc(e.text)}${e.zusatz ? ` <span class="fl-zusatz">${esc(e.zusatz)}</span>` : ""}</span></label>`).join("");
    return `<section class="fl-abschnitt" data-fl-abschnitt="${i}" data-fl-id="${esc(a.id)}" aria-labelledby="${name}-t">
      <div class="fl-abschnitt-kopf"><h3 id="${name}-t">${esc(a.titel)}</h3><span class="fl-stand" data-fl-stand></span></div>
      ${a.hinweis ? `<p class="fl-hinweis">${esc(a.hinweis)}</p>` : ""}
      ${suche || kurz ? `<div class="fl-werkzeug">${suche}${kurz}</div>` : ""}
      <div class="fl-liste" role="group" aria-labelledby="${name}-t">${zeilen}</div>
      <p class="fl-leer" data-fl-leer hidden>Nichts gefunden.</p>
    </section>`;
  }
  function standText(a) {
    const n = a.eintraege.length, w = (a.gewaehlt || []).length;
    if (a.mehrfach === false) { const e = a.eintraege.find((x) => x.wert === (a.gewaehlt || [])[0]); return e ? e.text : ""; }
    return w >= n ? "alle" : (w === 0 ? "keiner" : `${w} von ${n}`);
  }
  function inhaltZeichnen(b, behalteScroll) {
    const inhalt = b.dlg.querySelector("[data-fl-inhalt]");
    const y = inhalt.scrollTop;
    b.abschnitte = b.opts.abschnitte() || [];
    inhalt.innerHTML = b.abschnitte.map((a, i) => abschnittHTML(a, i, b.nr)).join("") || '<p class="fl-leer">Hier gibt es nichts zu filtern.</p>';
    b.abschnitte.forEach((a, i) => standSetzen(b, i));
    if (behalteScroll) inhalt.scrollTop = y;
  }
  function standSetzen(b, i) {
    const s = b.dlg.querySelector(`[data-fl-abschnitt="${i}"] [data-fl-stand]`);
    if (s) s.textContent = standText(b.abschnitte[i]);
  }
  function werteLesen(sec) { return [...sec.querySelectorAll(".fl-liste input:checked")].map((x) => x.value); }
  function melden(b, sec) {
    const i = Number(sec.dataset.flAbschnitt), a = b.abschnitte[i];
    if (!a) return;
    a.gewaehlt = werteLesen(sec);
    standSetzen(b, i);
    if (b.opts.aenderung) b.opts.aenderung(a.id, a.gewaehlt.slice(), a);
  }
  function fokusierbar(dlg) {
    return [...dlg.querySelectorAll("button,input,select,textarea,a[href],[tabindex]:not([tabindex='-1'])")].filter((x) => !x.disabled && !x.closest("[hidden]") && x.offsetParent !== null);
  }

  function oeffnen(opts) {
    if (blatt) schliessen("neu");
    const nr = ++nrZaehler;
    const dlg = D.createElement("dialog");
    dlg.className = "fl-blatt";
    dlg.setAttribute("aria-labelledby", "flTitel" + nr);
    dlg.innerHTML = `<div class="fl-innen">
      <header class="fl-kopf"><h2 id="flTitel${nr}">${esc(opts.titel || "Filter")}</h2><button type="button" class="fl-x" data-fl-zu aria-label="Filter schließen">✕</button></header>
      <div class="fl-inhalt" data-fl-inhalt></div>
      <footer class="fl-fuss"><button type="button" class="fl-fuss-reset" data-fl-blatt-reset>Zurücksetzen</button><button type="button" class="fl-fertig" data-fl-zu>Fertig</button></footer>
    </div>`;
    D.body.appendChild(dlg);
    const b = blatt = { nr, dlg, opts, abschnitte: [], gepusht: false, zu: false, seit: Date.now(), druckDraussen: false };
    inhaltZeichnen(b);
    dlg.addEventListener("change", (e) => { const sec = e.target.closest && e.target.closest(".fl-abschnitt"); if (sec && e.target.matches(".fl-liste input")) melden(b, sec); });
    dlg.addEventListener("input", (e) => {
      if (!e.target.matches("[data-fl-suche]")) return;
      const sec = e.target.closest(".fl-abschnitt"), q = e.target.value.trim().toLowerCase();
      let sichtbar = 0;
      sec.querySelectorAll(".fl-wahl").forEach((l) => { const an = !q || l.dataset.flSuch.includes(q); l.hidden = !an; if (an) sichtbar++; });
      sec.querySelector("[data-fl-leer]").hidden = sichtbar > 0;
    });
    dlg.addEventListener("click", (e) => {
      const t = e.target;
      if (t === dlg) { // Tipp auf den unscharfen Hintergrund (::backdrop gehört zum Dialog)
        // nicht beim zweiten Tipp eines Doppel-Tipps auf „Filter“ und nicht, wenn man im Blatt angefangen hat (Ziehen nach draußen)
        if (Date.now() - b.seit < 400 || !b.druckDraussen) return;
        const r = dlg.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) schliessen("hintergrund");
        return;
      }
      if (t.closest("[data-fl-zu]")) { schliessen(t.closest(".fl-fertig") ? "fertig" : "x"); return; }
      if (t.closest("[data-fl-blatt-reset]")) { if (opts.zuruecksetzen) opts.zuruecksetzen(); inhaltZeichnen(b, true); return; }
      const alle = t.closest("[data-fl-alle]"), keine = t.closest("[data-fl-keine]");
      if (alle || keine) { // wirkt auf die sichtbaren Einträge (bei Suche nur die Treffer)
        const sec = t.closest(".fl-abschnitt");
        let geaendert = false;
        sec.querySelectorAll(".fl-wahl:not([hidden]) input").forEach((x) => { if (x.checked !== !!alle) { x.checked = !!alle; geaendert = true; } });
        if (geaendert) melden(b, sec);
      }
    });
    dlg.addEventListener("pointerdown", (e) => { b.druckDraussen = e.target === dlg; });
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); schliessen("esc"); });
    dlg.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); schliessen("esc"); return; }
      if (e.key !== "Tab") return; // Fokus bleibt im Blatt
      const f = fokusierbar(dlg); if (!f.length) return;
      const erst = f[0], letzt = f[f.length - 1];
      if (e.shiftKey && D.activeElement === erst) { e.preventDefault(); letzt.focus(); }
      else if (!e.shiftKey && D.activeElement === letzt) { e.preventDefault(); erst.focus(); }
    });
    // Von außen geschlossen (Seitenwechsel, Sperre): aufräumen wie beim normalen Schließen
    dlg.addEventListener("close", () => { if (!b.zu) schliessen("fremd"); });
    // Kurz nach dem Öffnen keine Tipps im Blatt: der zweite Tipp eines Doppel-Tipps auf „Filter“ würde sonst einen Eintrag umschalten
    dlg.classList.add("fl-sperre"); setTimeout(() => dlg.classList.remove("fl-sperre"), 400);
    try { dlg.showModal(); } catch (e) { dlg.setAttribute("open", ""); }
    if (opts.verlauf !== false) { try { W.history.pushState({ fenster: "filterblatt", filterblatt: nr }, ""); b.gepusht = true; } catch (e) { /* ohne Verlauf weiter */ } }
    const erstes = dlg.querySelector(".fl-liste input") || dlg.querySelector(".fl-x");
    if (erstes) erstes.focus({ preventScroll: true });
    if (wenigBewegung()) dlg.classList.add("fl-offen");
    else W.requestAnimationFrame(() => W.requestAnimationFrame(() => { if (!b.zu) dlg.classList.add("fl-offen"); }));
    const k = opts.fokus && opts.fokus(); if (k) k.setAttribute("aria-expanded", "true");
  }

  function schliessen(grund) {
    const b = blatt;
    if (!b || b.zu) return;
    b.zu = true; blatt = null;
    const dlg = b.dlg;
    dlg.classList.remove("fl-offen");
    const weg = () => {
      if (dlg.open) { try { dlg.close(); } catch (e) { /* egal */ } }
      dlg.remove();
      // Der Browser gibt den Fokus beim Schließen an den alten Knopf zurück; der ist nach dem Neuzeichnen oft schon ersetzt
      if (grund !== "fremd" && (!D.activeElement || D.activeElement === D.body)) { const k = b.opts.fokus && b.opts.fokus(); if (k) k.focus({ preventScroll: true }); }
    };
    if (wenigBewegung() || grund === "fremd" || !dlg.open) weg();
    else {
      let fertig = false;
      const f = () => { if (!fertig) { fertig = true; weg(); } };
      dlg.addEventListener("transitionend", (e) => { if (e.target === dlg) f(); });
      setTimeout(f, 320);
    }
    const danach = () => {
      if (b.opts.zu) b.opts.zu(grund);
      const k = b.opts.fokus && b.opts.fokus();
      if (k) { k.setAttribute("aria-expanded", "false"); if (grund !== "fremd") k.focus({ preventScroll: true }); }
    };
    // Eigenen Verlaufseintrag zurücknehmen (die Adresse ist dieselbe: es gibt keinen Seitenwechsel)
    const eigener = W.history.state && W.history.state.filterblatt === b.nr;
    if (b.gepusht && grund !== "zurueck" && eigener) {
      wartePop = danach;
      try { W.history.back(); } catch (e) { wartePop = null; danach(); return; }
      setTimeout(() => { if (wartePop === danach) { wartePop = null; danach(); } }, 700);
    } else danach();
  }
  W.addEventListener("popstate", () => {
    if (wartePop) { const f = wartePop; wartePop = null; f(); return; }
    if (blatt && blatt.gepusht && !(W.history.state && W.history.state.filterblatt === blatt.nr)) { blatt.gepusht = false; schliessen("zurueck"); }
  });

  W.Filterleiste = {
    zeileHTML, zeileBinden, passen, oeffnen, schliessen,
    istOffen: () => !!blatt,
    // Abschnitte im offenen Blatt neu lesen (z. B. wenn neue Daten kamen)
    auffrischen: () => { if (blatt) inhaltZeichnen(blatt, true); },
  };
})(window);
