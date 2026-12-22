/* App › Zeiterfassung (R3 T3): Stempel-Karte auf „Heute“ und die Seite „Zeiterfassung“ (eigene Zeiten).
   Rechnen und Datenbank: zeit-kern.js. Nur sichtbar, wenn die Leitung die Zeiterfassung im Büro eingeschaltet hat
   (sonst ist die App wie vorher). Die Seite heißt routeZeiterfassung und steht in index.html (Zurück wie bei allen Seiten).
   Bewusst nur mit Netz: ohne Verbindung klare Meldung, nichts wird still gemerkt oder verloren; man trägt dann nach. */
(function () {
  "use strict";
  if (!window.ZK) return;
  const Z = window.ZK;
  const ZAPP = (window.ZAPP = {});
  const e = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const el = (id) => document.getElementById(id);
  let an = false, offene = null, heutige = [], geladen = false, monat = "", zeilen = [], fahrten = {}, lauf = 0, beschaeftigt = false, schule = { id: "", name: "" };

  function wer() {
    const p = typeof _authProfile !== "undefined" ? _authProfile : null, u = typeof _authUser !== "undefined" ? _authUser : null;
    if (!p || !u || p.aktiv === false || !p.fahrschule_id || p.rolle === "buero" || !p.rolle) return null; // Büro stempelt auf der Büro-Seite
    return { fsId: p.fahrschule_id, art: "profil", pid: u.id, name: p.name || u.email || "Ich" };
  }
  const merkKey = (w) => "zeit-an:" + w.pid;
  function setzeAn(x) {
    an = x;
    if (x) document.body.dataset.zeit = "1"; else delete document.body.dataset.zeit; // blendet den Menüpunkt ein/aus
    document.querySelectorAll('.nav-item[data-nav="zeit"]').forEach((b) => { b.hidden = !x; });
  }

  // Schalter, laufende Zeit und heutige Einträge laden
  async function lade() {
    const w = wer();
    if (!w) { setzeAn(false); geladen = false; offene = null; heutige = []; return; }
    const nr = ++lauf, sb = getSupa();
    let x = await Z.eingeschaltet(sb, w.fsId);
    if (x === null) { try { x = localStorage.getItem(merkKey(w)) === "1"; } catch (f) { x = false; } } // ohne Netz: letzter Stand
    else { try { localStorage.setItem(merkKey(w), x ? "1" : "0"); } catch (f) { /* egal */ } }
    if (nr !== lauf) return;
    setzeAn(x);
    if (!x) { geladen = false; return; }
    try {
      const heute = Z.tagVon(Date.now());
      const [o, h] = await Promise.all([Z.offen(sb, w), Z.laden(sb, Object.assign({ von: heute, bis: heute }, w))]);
      if (nr !== lauf) return;
      offene = o; heutige = h; geladen = true;
    } catch (f) { if (nr === lauf) geladen = false; }
  }

  /* ---------- Stempel-Karte ---------- */
  function statusText() {
    if (!geladen) return "Stand gerade nicht abrufbar (keine Verbindung).";
    if (!offene) { const t = Z.tag(heutige); return Z.aktive(heutige).length ? `Heute ${Z.dauer(t.arbeit)} Std gearbeitet.` : "Noch nicht gestempelt."; }
    if (Z.vergessen(offene)) return `Nicht ausgestempelt: ${Z.wochentag(offene.datum)} ${Z.datumDE(offene.datum)} ab ${Z.uhr(offene.beginn)}.`;
    const p = Z.laufendePause(offene), alle = heutige.filter((z) => z.id !== offene.id).concat(offene);
    return p ? `Pause seit ${Z.uhr(p.von)}. Gearbeitet: ${Z.dauer(Z.tag(alle).arbeit)} Std.` : `Im Dienst seit ${Z.uhr(offene.beginn)}. Gearbeitet: ${Z.dauer(Z.tag(alle).arbeit)} Std.`;
  }
  function knoepfe() {
    const k = (akt, text, haupt) => `<button type="button" class="es-act${haupt ? " primary" : ""}" data-zeit="${akt}" style="flex:1 1 120px;min-height:48px;text-align:center;">${text}</button>`;
    if (!geladen) return k("neu-laden", "Erneut versuchen");
    if (!offene) return k("beginn", "Arbeit beginnen", true);
    if (Z.vergessen(offene)) return k("nachtragen-offen", "Ende nachtragen", true) + (Date.now() - new Date(offene.beginn).getTime() < 16 * 3600000 ? k("ende", "Jetzt beenden") : "");
    return (Z.laufendePause(offene) ? k("weiter", "Pause beenden", true) : k("pause", "Pause")) + k("ende", "Arbeit beenden", !Z.laufendePause(offene));
  }
  // Laufend: fett mit grünem Punkt (wie „Jetzt dran“), Pause: gelber Punkt, vergessen auszustempeln: rot
  function statusZeile() {
    const art = !geladen || !offene ? "" : Z.vergessen(offene) ? "rot" : Z.laufendePause(offene) ? "gelb" : "gruen";
    if (!art) return `<p class="muted-p" role="status" style="margin:0 0 10px;">${e(statusText())}</p>`;
    return `<p role="status" data-stand="${art}" style="display:flex;gap:8px;align-items:baseline;margin:0 0 10px;font-weight:800;color:${art === "rot" ? "var(--rot)" : "var(--txt)"};">
      <span class="h2-live" aria-hidden="true" style="background:var(--${art});${art === "gruen" ? "" : "animation:none;"}"></span><span>${e(statusText())}</span></p>`;
  }
  function karteHTML(mitLink) {
    const warn = geladen ? Z.tag(heutige.filter((z) => !offene || z.id !== offene.id).concat(offene && !Z.vergessen(offene) ? [offene] : [])).warnung : "";
    return `<div class="res-block" style="animation:none;">
      <h4 style="margin-bottom:4px;">Arbeitszeit</h4>
      ${statusZeile()}
      ${warn ? `<p class="muted-p" style="margin:0 0 10px;font-weight:700;">Hinweis: ${e(warn)}.</p>` : ""}
      <div style="display:flex;flex-wrap:wrap;gap:8px;">${knoepfe()}</div>
      ${mitLink ? `<button type="button" class="btn btn-ghost" data-zeit="seite" style="margin-top:8px;width:100%;">Meine Zeiten</button>` : ""}
    </div>`;
  }
  function zeichneKarte() {
    const k = el("zeitKarte");
    if (!k) return;
    k.hidden = !an || !wer();
    k.innerHTML = k.hidden ? "" : karteHTML(!el("zeitSeite"));
    binde(k);
  }
  ZAPP.karte = function () { zeichneKarte(); lade().then(zeichneKarte); };

  function binde(wurzel) {
    wurzel.querySelectorAll("[data-zeit]").forEach((b) => b.addEventListener("click", () => tun(b.dataset.zeit)));
  }
  async function neuAlles() {
    await lade();
    if (el("zeitSeite")) await seiteLaden(); else zeichneKarte();
  }
  async function tun(akt) {
    const w = wer(); if (!w) return;
    if (akt === "seite") { routeZeiterfassung(); return; }
    if (akt === "neu-laden") { neuAlles(); return; }
    if (akt === "nachtragen-offen") { formular(offene); return; }
    if (beschaeftigt) return; beschaeftigt = true; // Doppel-Tipp
    document.querySelectorAll("[data-zeit]").forEach((b) => { b.disabled = true; });
    try {
      await lade(); // Schalter und Stand frisch: die Leitung kann inzwischen ausgeschaltet haben
      if (!an) { toast("Die Zeiterfassung ist ausgeschaltet."); return; }
      const sb = getSupa();
      if (geladen && akt !== "beginn" && !offene) toast("Inzwischen schon beendet. Die Anzeige wurde neu geladen.");
      if (akt === "beginn") { await Z.beginnen(sb, w); toast("Arbeit begonnen ✓"); }
      else if (offene && akt === "pause") { await Z.pauseBeginnen(sb, offene); toast("Pause begonnen"); }
      else if (offene && akt === "weiter") { await Z.weiter(sb, offene); toast("Pause beendet ✓"); }
      else if (offene && akt === "ende") { await Z.beenden(sb, offene); toast("Arbeit beendet ✓"); }
    } catch (f) { toast(Z.fehlerText(f)); }
    finally { try { await neuAlles(); } finally { beschaeftigt = false; } }
  }

  /* ---------- Seite ---------- */
  ZAPP.seite = function () {
    $("#tbTitle").textContent = "Zeiterfassung"; setFab(false); view.scrollTop = 0;
    if (!monat) monat = Z.monatVon(Z.tagVon(Date.now()));
    view.innerHTML = `<div class="view-inner view-read" id="zeitSeite"><p class="muted-p">Lade …</p></div>`;
    lade().then(seiteLaden);
  };
  async function seiteLaden() {
    const s = el("zeitSeite"); if (!s) return;
    const w = wer();
    if (!w || !an) { s.innerHTML = `<p class="muted-p">Die Zeiterfassung ist nicht eingeschaltet. Die Leitung schaltet sie auf der Büro-Seite unter Einstellungen ein.</p>`; return; }
    const [von, bis] = Z.monatGrenzen(monat), m = monat, sb = getSupa();
    try {
      const [l, f] = await Promise.all([Z.laden(sb, Object.assign({ von, bis }, w)), Z.fahrstunden(sb, { fsId: w.fsId, pid: w.pid, von, bis })]);
      if (m !== monat || !s.isConnected) return;
      zeilen = l; fahrten = f;
    } catch (x) {
      if (s.isConnected) { s.innerHTML = `<p class="muted-p">${e(Z.fehlerText(x))}</p><button type="button" class="btn btn-ghost" data-zeit="neu-laden">Erneut versuchen</button>`; binde(s); }
      return;
    }
    seiteZeichnen();
  }
  function seiteZeichnen() {
    const s = el("zeitSeite"); if (!s) return;
    const sum = Z.monat(zeilen), weg = zeilen.filter((z) => z.geloescht_am);
    const tage = sum.tage.slice().reverse().map((t) => `<div class="az-block">
        <div class="az-toggle-h"><span class="az-h" style="margin:0;">${Z.wochentag(t.datum)} ${Z.datumDE(t.datum)}</span><b>${Z.dauer(t.arbeit)} Std</b></div>
        ${t.zeilen.map((z) => `<button type="button" class="es-act" data-zeile="${e(z.id)}" style="display:flex;justify-content:space-between;gap:8px;width:100%;margin-top:8px;min-height:48px;align-items:center;">
          <span>${Z.uhr(z.beginn)}–${z.ende ? Z.uhr(z.ende) : Z.vergessen(z) ? `<b style="color:var(--rot);">offen</b>` : "läuft"}${!Z.vergessen(z) && Z.block(z).pause ? `, Pause ${Z.dauer(Z.block(z).pause)}` : ""}${z.nachtraeglich ? `<br><span class="muted-p" style="font-size:12px;">nachträglich geändert</span>` : ""}</span><span style="color:var(--akzent-bright);font-weight:700;">Ändern</span></button>`).join("")}
        ${fahrten[t.datum] ? `<p class="muted-p" style="margin:8px 0 0;font-size:12.5px;">Fahrstunden laut Kalender: ${Z.dauer(fahrten[t.datum])} Std</p>` : ""}
        ${t.warnung ? `<p class="muted-p" style="margin:6px 0 0;font-size:12.5px;font-weight:700;">Hinweis: ${e(t.warnung)}.</p>` : ""}
      </div>`).join("");
    s.innerHTML = `<div class="sec-h" style="margin:4px 0 8px;">Zeit<span class="o">erfassung</span></div>
      <div id="zeitKarte"></div>
      <div style="display:flex;align-items:center;gap:8px;margin:16px 0 10px;">
        <button type="button" class="es-act" id="zeitZurueckM" aria-label="Voriger Monat" style="min-width:48px;min-height:48px;text-align:center;">‹</button>
        <b style="flex:1;text-align:center;">${Z.monatName(monat)}</b>
        <button type="button" class="es-act" id="zeitVorM" aria-label="Nächster Monat" style="min-width:48px;min-height:48px;text-align:center;"${monat >= Z.monatVon(Z.tagVon(Date.now())) ? " disabled" : ""}>›</button>
      </div>
      <p class="muted-p" id="zeitSumme" style="margin:0 0 12px;">${sum.anzahlTage} ${sum.anzahlTage === 1 ? "Tag" : "Tage"}, Arbeitszeit ${Z.dauer(sum.arbeit)} Std, Pausen ${Z.dauer(sum.pause)} Std</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
        <button type="button" class="es-act primary" id="zeitNeu" style="flex:1 1 130px;min-height:48px;text-align:center;">Nachtragen</button>
        <button type="button" class="es-act" id="zeitDruck" style="flex:1 1 130px;min-height:48px;text-align:center;">Drucken / PDF</button>
        <button type="button" class="es-act" id="zeitCsv" style="flex:1 1 90px;min-height:48px;text-align:center;">CSV</button>
      </div>
      ${tage || `<p class="muted-p">In diesem Monat ist noch nichts eingetragen.</p>`}
      ${weg.length ? `<details style="margin-top:14px;"><summary style="min-height:44px;cursor:pointer;">Papierkorb (${weg.length})</summary><p class="muted-p" style="font-size:12.5px;">Gelöschte Zeiten werden ausgeblendet und nach 2 Jahren endgültig entfernt. Das Änderungsprotokoll bleibt.</p>
        ${weg.map((z) => `<button type="button" class="es-act" data-zurueck="${e(z.id)}" style="display:flex;justify-content:space-between;gap:8px;width:100%;margin-top:8px;min-height:48px;align-items:center;"><span>${Z.datumDE(z.datum)} ${Z.uhr(z.beginn)}–${z.ende ? Z.uhr(z.ende) : "offen"}</span><span style="color:var(--akzent-bright);font-weight:700;">Wiederherstellen</span></button>`).join("")}</details>` : ""}`;
    zeichneKarte();
    const wechsel = (n) => { monat = Z.monatPlus(monat, n); seiteLaden(); };
    el("zeitZurueckM").addEventListener("click", () => wechsel(-1));
    el("zeitVorM").addEventListener("click", () => wechsel(1));
    el("zeitNeu").addEventListener("click", () => formular(null));
    el("zeitCsv").addEventListener("click", () => Z.csvSpeichern(wer().name, monat, Z.aktive(zeilen)));
    el("zeitDruck").addEventListener("click", drucken);
    s.querySelectorAll("[data-zeile]").forEach((b) => b.addEventListener("click", () => formular(zeilen.find((z) => z.id === b.dataset.zeile))));
    s.querySelectorAll("[data-zurueck]").forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      try { await Z.herstellen(getSupa(), zeilen.find((z) => z.id === b.dataset.zurueck)); toast("Wiederhergestellt ✓"); } catch (x) { toast(Z.fehlerText(x)); }
      neuAlles();
    }));
    schulName(); // schon vor dem Tipp auf „Drucken“ holen: das Druckfenster muss direkt beim Tipp aufgehen
  }
  async function schulName() {
    const w = wer(); if (!w || schule.id === w.fsId) return;
    try { const r = await getSupa().from("fahrschulen").select("name").eq("id", w.fsId).maybeSingle(); schule = { id: w.fsId, name: (r && r.data && r.data.name) || "" }; } catch (x) { /* ohne Namen drucken */ }
  }
  function drucken() {
    const w = wer(); if (!w) return;
    Z.drucken({ name: w.name, monat, zeilen: Z.aktive(zeilen), fahrschule: schule.id === w.fsId ? schule.name : "" });
  }

  /* ---------- Nachtragen / Ändern (Blatt von unten) ---------- */
  function formular(z) {
    const w = wer(); if (!w) return;
    const heute = Z.tagVon(Date.now());
    const feld = (id, typ, wert, label) => `<label style="display:block;flex:1 1 130px;font-size:13px;">${label}<input type="${typ}" id="${id}" value="${e(wert)}" style="display:block;width:100%;box-sizing:border-box;min-height:48px;margin-top:4px;background:var(--bg-soft);border:1px solid var(--feld);border-radius:10px;padding:10px;color:var(--txt);font-size:16px;font-family:inherit;"></label>`;
    const pause = (p, i) => `<div data-pause style="display:flex;gap:8px;align-items:flex-end;margin-top:10px;">${feld("zfPv" + i, "time", p.von, "Pause von")}${feld("zfPb" + i, "time", p.bis, "bis")}<button type="button" class="es-act" data-pweg aria-label="Pause entfernen" style="min-width:48px;min-height:48px;text-align:center;">✕</button></div>`;
    const alt = z ? (z.pausen || []).map((p) => ({ von: Z.uhr(p.von), bis: p.bis ? Z.uhr(p.bis) : "" })) : [];
    openSheet(`<div class="sheet-h">${z ? "Zeit ändern" : "Zeit nachtragen"}</div>
      <form id="zeitForm" novalidate>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">${feld("zfDatum", "date", z ? Z.tagVon(z.beginn) : heute, "Tag")}</div>
        <div style="display:flex;gap:8px;margin-top:10px;">${feld("zfBeginn", "time", z ? Z.uhr(z.beginn) : "", "Beginn")}${feld("zfEnde", "time", z && z.ende ? Z.uhr(z.ende) : "", "Ende")}</div>
        <div id="zfPausen">${alt.map(pause).join("")}</div>
        <button type="button" class="btn btn-ghost" id="zfPauseNeu" style="margin-top:10px;width:100%;">+ Pause</button>
        <div style="display:flex;margin-top:10px;">${feld("zfGrund", "text", "", "Grund der Änderung (freiwillig)")}</div>
        <p class="muted-p" style="font-size:12.5px;margin:10px 0;">Nachträge und Änderungen werden mit Name und Uhrzeit festgehalten.</p>
        <div class="btn-row"><button type="submit" class="btn btn-primary" id="zfOk">Speichern</button></div>
        ${z ? `<button type="button" class="es-act danger" id="zfWeg" style="width:100%;margin-top:10px;min-height:48px;text-align:center;">Eintrag löschen</button><div id="zfProtokoll" style="margin-top:14px;"></div>` : ""}
      </form>`, { neu: true });
    const form = el("zeitForm"); if (!form) return;
    let naechste = alt.length;
    const bindeWeg = () => form.querySelectorAll("[data-pweg]").forEach((b) => { b.onclick = () => { b.closest("[data-pause]").remove(); }; });
    bindeWeg();
    el("zfPauseNeu").addEventListener("click", () => { el("zfPausen").insertAdjacentHTML("beforeend", pause({ von: "", bis: "" }, naechste++)); bindeWeg(); });
    let laeuft = false;
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (laeuft) return;
      const werte = { datum: el("zfDatum").value, beginn: el("zfBeginn").value, ende: el("zfEnde").value,
        pausen: [...form.querySelectorAll("[data-pause]")].map((p) => { const i = p.querySelectorAll("input"); return { von: i[0].value, bis: i[1].value }; }) };
      const r = Z.ausFormular(werte, z);
      if (r.fehler) { toast(r.fehler); return; }
      if (r.frage && !confirm(r.frage)) return;
      delete r.frage;
      const grund = el("zfGrund").value.trim().slice(0, 300);
      if (grund) r.grund = grund;
      laeuft = true; el("zfOk").disabled = true;
      try {
        if (z) await Z.aendern(getSupa(), z, r); else await Z.anlegen(getSupa(), w, r);
        closeSheet(); toast("Gespeichert ✓"); monat = Z.monatVon(Z.tagVon(r.beginn)); neuAlles();
      } catch (x) { toast(Z.fehlerText(x)); if (x.code === "ZEIT") { closeSheet(); neuAlles(); } }
      finally { laeuft = false; const ok = el("zfOk"); if (ok) ok.disabled = false; }
    });
    if (!z) return;
    el("zfWeg").addEventListener("click", async () => {
      try {
        const neu = await Z.loeschen(getSupa(), z);
        closeSheet(); neuAlles();
        toastUndo("Eintrag gelöscht (liegt im Papierkorb)", async () => {
          try { await Z.herstellen(getSupa(), neu); toast("Wiederhergestellt ✓"); } catch (x) { toast(Z.fehlerText(x)); }
          neuAlles();
        });
      } catch (x) { toast(Z.fehlerText(x)); }
    });
    Z.protokoll(getSupa(), z.id).then((l) => {
      const p = el("zfProtokoll"); if (!p || !p.isConnected || !l.length) return;
      p.innerHTML = `<p class="az-h">Änderungen</p>${l.map((x) => { const t = Z.protokollText(x); return `<p class="muted-p" style="font-size:12.5px;margin:0 0 8px;"><b>${e(t.kopf)}</b><br>${e(t.text)}</p>`; }).join("")}`;
    }).catch(() => { /* Protokoll ist nur Anzeige */ });
  }

  // Abmelden / Kontowechsel (index.html ruft das in _lokaleNutzerdatenLoeschen)
  ZAPP.vergessen = function () { lauf++; setzeAn(false); offene = null; heutige = []; zeilen = []; fahrten = {}; geladen = false; monat = ""; schule = { id: "", name: "" }; };
  ZAPP.pruefen = () => lade().then(zeichneKarte);

  // Laufende Zeit jede Minute neu; nach dem Zurückkommen in die App frisch laden
  setInterval(() => { if (an && offene && document.visibilityState === "visible" && el("zeitKarte") && !el("zeitKarte").contains(document.activeElement)) zeichneKarte(); }, 60000);
  // Zurück in der App oder wieder online: Karte (und offene Seite „Zeiterfassung“) frisch laden
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && el("zeitKarte")) neuAlles(); });
  window.addEventListener("online", () => { if (el("zeitKarte")) neuAlles(); });
  [3000, 9000].forEach((t) => setTimeout(() => { if (!geladen && wer()) ZAPP.pruefen(); }, t));
})();
