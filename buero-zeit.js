/* Büro › Arbeitszeit (R3 T3): eigene Zeit stempeln (Büro-Person mit PIN oder Leitung), Monatsübersicht aller Personen,
   Ansicht je Person mit Nachtragen/Ändern, Export als CSV und Druck.
   Rechnen und Datenbank: zeit-kern.js. Sichtbar nur, wenn eingeschaltet (Einstellungen › Zeiterfassung, Leitung).
   Fremde Zeiten ändern darf nur die Leitung (die Datenbank prüft das selbst). */
(function () {
  "use strict";
  if (!window.ZK) return;
  const Z = window.ZK;
  const B = { fs: "", an: null, offene: null, heutige: [], wer: "", monat: null, lauf: 0, beschaeftigt: false };

  const leitung = () => !!(S.profil && (S.profil.rolle === "fahrschule_admin" || S.profil.rolle === "super_admin"));
  const darfSeite = () => leitung() || !!(S.profil && S.profil.rolle === "buero");
  // Wer stempelt hier? Büro-Konto: die angemeldete Person (PIN). Leitung: sie selbst, aber nur in der eigenen Fahrschule.
  function wer() {
    if (!S.profil || !S.fsId) return null;
    if (S.profil.rolle === "buero") return S.sitzung ? { fsId: S.fsId, art: "buero", pid: S.sitzung.id, name: S.sitzung.name } : null;
    if (!leitung() || S.profil.fahrschule_id !== S.fsId) return null;
    return { fsId: S.fsId, art: "profil", pid: (S.user && S.user.id) || S.profil.id, name: S.profil.name || "Ich" };
  }
  const werKey = () => { const w = wer(); return w ? `${w.fsId}|${w.art}|${w.pid}` : String(S.fsId || ""); };
  const darfAendern = (art, pid) => leitung() || (() => { const w = wer(); return !!w && w.art === art && w.pid === pid; })();
  function sichtbar() { return !!B.an && B.fs === S.fsId && darfSeite(); }

  /* ---------- Laden ---------- */
  async function laden() {
    if (!S.fsId || !darfSeite()) { B.an = null; return; }
    const fsId = S.fsId, nr = ++B.lauf;
    const an = await Z.eingeschaltet(supa, fsId);
    if (nr !== B.lauf || fsId !== S.fsId) return;
    if (B.fs !== fsId) { B.offene = null; B.heutige = []; B.monat = null; }
    B.fs = fsId;
    if (an !== null) B.an = an;
    if (B.an) await ladeEigene();
  }
  async function ladeEigene() {
    const w = wer(), k = werKey();
    if (!w) { B.offene = null; B.heutige = []; B.wer = k; return; }
    try {
      const heute = Z.tagVon(Date.now());
      const [o, h] = await Promise.all([Z.offen(supa, w), Z.laden(supa, Object.assign({ von: heute, bis: heute }, w))]);
      if (k !== werKey()) return;
      B.offene = o; B.heutige = h; B.wer = k;
    } catch (e) { /* Zusatz: die Karte zeigt den letzten Stand */ }
  }

  /* ---------- Stempel-Karte (Heute und Seite „Arbeitszeit“) ---------- */
  function karte() {
    if (!sichtbar() || !wer()) return "";
    if (B.wer !== werKey()) { ladeEigene().then(() => { if (B.wer === werKey()) zeichne(); }); return ""; } // andere Person angemeldet
    const o = B.offene, alle = B.heutige.filter((z) => !o || z.id !== o.id).concat(o && !Z.vergessen(o) ? [o] : []);
    const t = Z.tag(alle);
    const k = (akt, text, haupt) => `<button type="button" class="knopf${haupt ? " haupt" : ""}" data-bzeit="${akt}">${text}</button>`;
    let text, knoepfe;
    if (o && Z.vergessen(o)) {
      text = `Nicht ausgestempelt: ${Z.wochentag(o.datum)} ${Z.datumDE(o.datum)} ab ${Z.uhr(o.beginn)}.`;
      knoepfe = k("nachtragen-offen", "Ende nachtragen", true) + (Date.now() - new Date(o.beginn).getTime() < 16 * 3600000 ? k("ende", "Jetzt beenden") : "");
    } else if (o) {
      const p = Z.laufendePause(o);
      text = p ? `Pause seit ${Z.uhr(p.von)}. Gearbeitet: ${Z.dauer(t.arbeit)} Std.` : `Im Dienst seit ${Z.uhr(o.beginn)}. Gearbeitet: ${Z.dauer(t.arbeit)} Std.`;
      knoepfe = (p ? k("weiter", "Pause beenden", true) : k("pause", "Pause")) + k("ende", "Arbeit beenden", !p);
    } else {
      text = Z.aktive(B.heutige).length ? `Heute ${Z.dauer(t.arbeit)} Std gearbeitet.` : "Noch nicht gestempelt.";
      knoepfe = k("beginn", "Arbeit beginnen", true);
    }
    return `<div class="karte zeit-karte"><div class="karte-kopf"><h2>Meine Arbeitszeit</h2><div class="knopfreihe">${knoepfe}</div></div>
      <p role="status">${esc(text)}</p>${t.warnung ? `<p><span class="marke-pill gelb">${esc(t.warnung)}</span></p>` : ""}</div>`;
  }
  async function stempeln(akt) {
    const w = wer(); if (!w) return;
    if (akt === "nachtragen-offen") { formular(w, B.offene); return; }
    if (B.beschaeftigt) return; B.beschaeftigt = true;
    document.querySelectorAll("[data-bzeit]").forEach((b) => { b.disabled = true; });
    try {
      await laden(); // Schalter und Stand frisch
      if (!sichtbar()) { toast("Die Zeiterfassung ist ausgeschaltet.", true); return; }
      if (akt !== "beginn" && !B.offene) toast("Inzwischen schon beendet. Die Anzeige wurde neu geladen.");
      if (akt === "beginn") { await Z.beginnen(supa, w); toast("Arbeit begonnen"); }
      else if (B.offene && akt === "pause") { await Z.pauseBeginnen(supa, B.offene); toast("Pause begonnen"); }
      else if (B.offene && akt === "weiter") { await Z.weiter(supa, B.offene); toast("Pause beendet"); }
      else if (B.offene && akt === "ende") { await Z.beenden(supa, B.offene); toast("Arbeit beendet"); }
    } catch (e) { toast(Z.fehlerText(e), true); }
    finally { try { await neu(); } finally { B.beschaeftigt = false; } }
  }
  function binde(ziel) { ziel.querySelectorAll("[data-bzeit]").forEach((b) => b.addEventListener("click", () => stempeln(b.dataset.bzeit))); }
  async function neu() { await ladeEigene(); B.monat = null; zeichne(); }

  /* ---------- Seite ---------- */
  function ort() {
    const m = location.hash.match(/[?&]monat=(\d{4}-\d{2})/), p = location.hash.match(/[?&]person=(profil|buero):([A-Za-z0-9-]+)/);
    return { monat: m ? m[1] : Z.monatVon(Z.tagVon(Date.now())), art: p ? p[1] : "", pid: p ? p[2] : "" };
  }
  const adresse = (monat, art, pid) => `#arbeitszeit?monat=${monat}${pid ? `&person=${art}:${pid}` : ""}`;
  // Alle, die in der Übersicht stehen sollen: aktive Fahrlehrer, Leitung, Büro-Personen und wer Einträge hat
  function personen(zeilen) {
    const karte = new Map();
    const dazu = (art, pid, name, rolle) => { const k = art + ":" + pid; if (!karte.has(k)) karte.set(k, { art, pid, name: name || "–", rolle }); };
    (S.lehrer || []).filter((p) => p.aktiv !== false && p.rolle !== "super_admin" && !p.ohne_app).forEach((p) => dazu("profil", p.id, p.name || p.email, p.rolle === "fahrschule_admin" ? "Leitung" : "Fahrlehrer"));
    (S.team || []).filter((p) => p.rolle === "fahrschule_admin" && p.aktiv !== false).forEach((p) => dazu("profil", p.id, p.name || p.email, "Leitung"));
    (S.personen || []).filter((p) => p.aktiv !== false).forEach((p) => dazu("buero", p.id, p.name, "Büro"));
    (zeilen || []).forEach((z) => dazu(z.person_art, z.person_id, z.person_name, z.person_art === "buero" ? "Büro" : "Fahrlehrer"));
    return [...karte.values()].sort((a, b) => a.name.localeCompare(b.name, "de"));
  }
  const schluessel = (o) => [S.fsId, o.monat, o.art, o.pid].join("|");

  function render() {
    const o = ort();
    const kopf = `<div class="knopfreihe" style="align-items:center;margin-bottom:18px;">
      <a class="knopf klein" href="${adresse(Z.monatPlus(o.monat, -1), o.art, o.pid)}" aria-label="Voriger Monat">‹</a>
      <b>${esc(Z.monatName(o.monat))}</b>
      <a class="knopf klein" href="${adresse(Z.monatPlus(o.monat, 1), o.art, o.pid)}" aria-label="Nächster Monat">›</a></div>`;
    const da = B.monat && B.monat.k === schluessel(o);
    return `<div class="zeit-seite">${karte()}${kopf}<div id="bzInhalt">${da ? inhalt(o) : `<p class="leer">Zeiten werden geladen …</p>`}</div></div>`;
  }
  function nachher(ziel) {
    binde(ziel);
    const o = ort(), k = schluessel(o);
    if (B.monat && B.monat.k === k) { bindeInhalt(ziel, o); if (Date.now() - B.monat.t < 15000) return; }
    ladeMonat(o);
  }
  async function ladeMonat(o) {
    const k = schluessel(o), [von, bis] = Z.monatGrenzen(o.monat);
    let m;
    try {
      const f = { fsId: S.fsId, von, bis, art: o.art, pid: o.pid };
      const [zeilen, fahrten] = await Promise.all([Z.laden(supa, f), o.pid && o.art === "profil" ? Z.fahrstunden(supa, f) : {}]);
      m = { k, t: Date.now(), zeilen, fahrten };
    } catch (e) { m = { k, t: 0, fehler: Z.fehlerText(e), zeilen: [], fahrten: {} }; }
    if (document.body.dataset.bereich !== "arbeitszeit" || schluessel(ort()) !== k) return;
    B.monat = m;
    const el = document.getElementById("bzInhalt");
    if (!el) return;
    el.innerHTML = inhalt(o);
    bindeInhalt(document.getElementById("ansicht"), o);
    if (typeof BExport !== "undefined") BExport.dekoriere(el); // „Als CSV“ an der Übersicht
  }
  function inhalt(o) {
    const m = B.monat;
    if (m.fehler) return `<p class="leer">${esc(m.fehler)}</p>`;
    return o.pid ? personHTML(o, m) : uebersichtHTML(o, m);
  }
  function hinweise(s) {
    const t = [];
    if (s.warnungen) t.push(`<span class="marke-pill gelb">Pause zu kurz: ${s.warnungen}</span>`);
    if (s.offen) t.push(`<span class="marke-pill rot">offen: ${s.offen}</span>`);
    if (s.nachtraeglich) t.push(`<span class="marke-pill">nachträglich: ${s.nachtraeglich}</span>`);
    return t.join(" ") || `<span class="leise zk-leer">–</span>`;
  }
  function uebersichtHTML(o, m) {
    const zeilen = personen(m.zeilen).map((p) => {
      const eigene = m.zeilen.filter((z) => z.person_art === p.art && z.person_id === p.pid), s = Z.monat(eigene);
      const weg = darfAendern(p.art, p.pid) ? eigene.filter((z) => z.geloescht_am).length : 0;
      return `<tr><td class="zk-name"><a class="textknopf" href="${adresse(o.monat, p.art, p.pid)}"><b>${esc(p.name)}</b></a></td><td data-label="Bereich">${p.rolle}</td>
        <td class="zahlspalte" data-label="Tage">${s.anzahlTage}</td><td class="zahlspalte zk-std">${Z.dauer(s.arbeit)}</td><td class="zahlspalte" data-label="Pausen">${Z.dauer(s.pause)}</td><td>${hinweise(s)}${weg ? ` <span class="marke-pill">im Papierkorb: ${weg}</span>` : ""}</td></tr>`;
    }).join("");
    return `<div class="karte"><div class="karte-kopf"><h2>Monatsübersicht</h2></div>
      ${zeilen ? `<table class="tabelle zeit-karten" data-csv="Arbeitszeit Übersicht ${esc(o.monat)}"><thead><tr><th>Name</th><th>Bereich</th><th class="zahlspalte">Tage</th><th class="zahlspalte">Arbeitszeit</th><th class="zahlspalte">Pausen</th><th>Hinweise</th></tr></thead><tbody>${zeilen}</tbody></table>` : `<p class="leer">Noch keine Personen.</p>`}
      <p class="leise klein">Auf den Namen tippen: Tage ansehen, drucken, als CSV speichern${leitung() ? ", nachtragen und ändern" : ""}.</p></div>`;
  }
  function personName(o, m) { const p = personen(m.zeilen).find((x) => x.art === o.art && x.pid === o.pid); return p ? p.name : "Unbekannt"; }
  function personHTML(o, m) {
    const darf = darfAendern(o.art, o.pid), s = Z.monat(m.zeilen), weg = m.zeilen.filter((z) => z.geloescht_am);
    const tage = s.tage.map((t) => `<tr><td class="zk-name"><b>${Z.wochentag(t.datum)}</b> ${Z.datumDE(t.datum)}</td>
      <td class="zk-voll">${t.zeilen.map((z) => `<div>${Z.uhr(z.beginn)}–${z.ende ? Z.uhr(z.ende) : Z.vergessen(z) ? '<span class="marke-pill rot">offen</span>' : "läuft"}${z.nachtraeglich ? ' <span class="leise klein">nachträglich</span>' : ""}
        ${darf ? `<button type="button" class="knopf klein" data-bzaendern="${esc(z.id)}">Ändern</button>` : `<button type="button" class="knopf klein" data-bzverlauf="${esc(z.id)}">Verlauf</button>`}</div>`).join("")}</td>
      <td class="zahlspalte" data-label="Pause">${Z.dauer(t.pause)}</td><td class="zahlspalte zk-std">${Z.dauer(t.arbeit)}</td>
      ${o.art === "profil" ? `<td class="zahlspalte" data-label="Fahrstunden">${m.fahrten[t.datum] ? Z.dauer(m.fahrten[t.datum]) : "–"}</td>` : ""}
      <td>${t.warnung ? `<span class="marke-pill gelb">${esc(t.warnung)}</span>` : ""}</td></tr>`).join("");
    return `<p><a class="knopf klein" href="${adresse(o.monat)}">‹ Alle Personen</a></p>
      <div class="karte"><div class="karte-kopf"><h2>${esc(personName(o, m))}</h2><div class="knopfreihe">
        ${darf ? '<button type="button" class="knopf haupt" id="bzNeu">Nachtragen</button>' : ""}
        <button type="button" class="knopf" id="bzDruck">Drucken / PDF</button><button type="button" class="knopf" id="bzCsv">Als CSV</button></div></div>
      <p id="bzSumme">${s.anzahlTage} ${s.anzahlTage === 1 ? "Tag" : "Tage"}, Arbeitszeit ${Z.dauer(s.arbeit)} Std, Pausen ${Z.dauer(s.pause)} Std</p>
      ${tage ? `<table class="tabelle zeit-karten"><thead><tr><th>Tag</th><th>Zeit</th><th class="zahlspalte">Pause</th><th class="zahlspalte">Arbeitszeit</th>${o.art === "profil" ? '<th class="zahlspalte">Fahrstunden</th>' : ""}<th>Hinweis</th></tr></thead><tbody>${tage}</tbody></table>` : `<p class="leer">In diesem Monat ist noch nichts eingetragen.</p>`}
      ${weg.length ? `<details><summary>Papierkorb (${weg.length})</summary><p class="leise klein">Gelöschte Zeiten werden ausgeblendet und nach 2 Jahren endgültig entfernt. Das Änderungsprotokoll bleibt.</p>
        ${weg.map((z) => `<p>${Z.datumDE(z.datum)} ${Z.uhr(z.beginn)}–${z.ende ? Z.uhr(z.ende) : "offen"} ${darf ? `<button type="button" class="knopf klein" data-bzzurueck="${esc(z.id)}">Wiederherstellen</button>` : ""}</p>`).join("")}</details>` : ""}</div>`;
  }
  function bindeInhalt(ziel, o) {
    const m = B.monat, el = ziel && ziel.querySelector("#bzInhalt");
    if (!el || !o.pid) return;
    const person = () => ({ fsId: S.fsId, art: o.art, pid: o.pid, name: personName(o, m) });
    const zeile = (id) => m.zeilen.find((z) => z.id === id);
    const nz = el.querySelector("#bzNeu");
    if (nz) nz.addEventListener("click", () => formular(person(), null));
    el.querySelector("#bzCsv").addEventListener("click", () => Z.csvSpeichern(person().name, o.monat, Z.aktive(m.zeilen)));
    el.querySelector("#bzDruck").addEventListener("click", () => Z.drucken({ name: person().name, monat: o.monat, zeilen: Z.aktive(m.zeilen), fahrschule: (S.fs && S.fs.name) || "" }));
    el.querySelectorAll("[data-bzaendern]").forEach((b) => b.addEventListener("click", () => formular(person(), zeile(b.dataset.bzaendern))));
    el.querySelectorAll("[data-bzverlauf]").forEach((b) => b.addEventListener("click", () => {
      const dlg = oeffneDialog("Änderungen", '<div id="bzProtokoll"><p class="leise">Lade …</p></div>', async () => true, "Schließen");
      dlg.classList.add("zeit-dialog");
      const ab = dlg.querySelector("footer [data-schliessen]"); if (ab) ab.remove();
      protokollZeigen(dlg, b.dataset.bzverlauf);
    }));
    el.querySelectorAll("[data-bzzurueck]").forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      try { await Z.herstellen(supa, zeile(b.dataset.bzzurueck)); toast("Wiederhergestellt"); } catch (e) { toast(Z.fehlerText(e), true); }
      neu();
    }));
  }
  function protokollZeigen(dlg, id) {
    Z.protokoll(supa, id).then((l) => {
      const p = dlg.querySelector("#bzProtokoll"); if (!p) return;
      p.innerHTML = l.length ? l.map((x) => { const t = Z.protokollText(x); return `<p class="klein"><b>${esc(t.kopf)}</b><br>${esc(t.text)}</p>`; }).join("") : `<p class="leise">Keine Einträge.</p>`;
    }).catch(() => { const p = dlg.querySelector("#bzProtokoll"); if (p) p.innerHTML = `<p class="leise">Verlauf gerade nicht abrufbar.</p>`; });
  }

  /* ---------- Nachtragen / Ändern ---------- */
  function formular(person, z) {
    const heute = Z.tagVon(Date.now());
    const feld = (name, typ, wert, label, extra = "", klasse = "") => `<label${klasse ? ` class="${klasse}"` : ""}>${label}<input type="${typ}" name="${name}" value="${esc(wert)}"${extra}></label>`;
    const pause = (p) => `<div data-pause class="voll knopfreihe" style="align-items:flex-end;">${feld("pv", "time", p.von, "Pause von")}${feld("pb", "time", p.bis, "bis")}<button type="button" class="knopf klein" data-pweg aria-label="Pause entfernen">✕</button></div>`;
    const alt = z ? (z.pausen || []).map((p) => ({ von: Z.uhr(p.von), bis: p.bis ? Z.uhr(p.bis) : "" })) : [];
    const html = `<p class="leise">${esc(person.name)}</p>
      <div class="formular">${feld("datum", "date", z ? Z.tagVon(z.beginn) : heute, "Tag", "", "voll")}${feld("beginn", "time", z ? Z.uhr(z.beginn) : "", "Beginn")}${feld("ende", "time", z && z.ende ? Z.uhr(z.ende) : "", "Ende")}
      <div data-pausen class="voll formular">${alt.map(pause).join("")}</div>
      <div class="voll"><button type="button" class="knopf klein" data-pneu>+ Pause</button></div>
      ${feld("grund", "text", "", "Grund der Änderung (freiwillig)", ' maxlength="300"', "voll")}</div>
      <p class="leise klein">Nachträge und Änderungen werden mit Name und Uhrzeit festgehalten.</p>
      ${z ? `<p><button type="button" class="knopf klein gefahr" data-weg>Eintrag löschen</button></p><h3>Änderungen</h3><div id="bzProtokoll"><p class="leise klein">Lade …</p></div>` : ""}`;
    const dlg = oeffneDialog(z ? "Zeit ändern" : "Zeit nachtragen", html, async (form) => {
      const werte = { datum: form.datum.value, beginn: form.beginn.value, ende: form.ende.value,
        pausen: [...form.querySelectorAll("[data-pause]")].map((p) => ({ von: p.querySelector('[name="pv"]').value, bis: p.querySelector('[name="pb"]').value })) };
      const r = Z.ausFormular(werte, z);
      if (r.fehler) { toast(r.fehler, true); return false; }
      if (r.frage && !(await bestaetige("Über Mitternacht?", r.frage, "Ja, speichern", "Nein, ändern", true))) return false;
      delete r.frage;
      const grund = form.grund.value.trim();
      if (grund) r.grund = grund;
      try {
        if (z) await Z.aendern(supa, z, r); else await Z.anlegen(supa, person, r);
      } catch (e) { toast(Z.fehlerText(e), true); if (e.code !== "ZEIT") return false; neu(); return true; }
      toast("Gespeichert");
      neu();
      return true;
    });
    dlg.classList.add("zeit-dialog");
    const bindeWeg = () => dlg.querySelectorAll("[data-pweg]").forEach((b) => { b.onclick = () => { b.closest("[data-pause]").remove(); dlg.dataset.geaendert = "1"; }; });
    bindeWeg();
    dlg.querySelector("[data-pneu]").addEventListener("click", () => { dlg.querySelector("[data-pausen]").insertAdjacentHTML("beforeend", pause({ von: "", bis: "" })); dlg.dataset.geaendert = "1"; bindeWeg(); });
    if (!z) return;
    protokollZeigen(dlg, z.id);
    dlg.querySelector("[data-weg]").addEventListener("click", async () => {
      try {
        const weg = await Z.loeschen(supa, z);
        dlg.close(); neu();
        toastUndo("Eintrag gelöscht (liegt im Papierkorb)", async () => {
          try { await Z.herstellen(supa, weg); toast("Wiederhergestellt"); } catch (e) { toast(Z.fehlerText(e), true); }
          await neu();
        });
      } catch (e) { toast(Z.fehlerText(e), true); }
    });
  }

  /* ---------- Schalter (Einstellungen › Zeiterfassung) ---------- */
  if (!Array.isArray(window.BUERO_EINSTELLUNGEN_THEMEN)) window.BUERO_EINSTELLUNGEN_THEMEN = [];
  window.BUERO_EINSTELLUNGEN_THEMEN.push({
    id: "zeiterfassung", titel: "Zeiterfassung", reihenfolge: 66, rollen: ["leitung", "superadmin"],
    async render(el, ctx) {
      el.innerHTML = `<p class="es-leer">Lade …</p>`;
      const an = await Z.eingeschaltet(ctx.sb, ctx.fahrschuleId);
      if (ctx.fahrschuleId !== S.fsId) return;
      if (an === null) { el.innerHTML = `<p class="es-leer">Die Zeiterfassung ist noch nicht eingerichtet oder gerade nicht erreichbar.</p>`; return; }
      el.innerHTML = `<div class="es-zeile"><div class="es-name"><span>Arbeitszeit erfassen</span><div class="es-hinweis">Fahrlehrer stempeln in der App, Büro und Leitung hier. Ausgeschaltet ist alles wie vorher, erfasste Zeiten bleiben gespeichert.</div></div>
        <div class="es-wert es-text">${an ? "An" : "Aus"}</div><button type="button" class="knopf" data-zeitschalter>${an ? "Ausschalten" : "Einschalten"}</button></div>`;
      el.querySelector("[data-zeitschalter]").addEventListener("click", async (ev) => {
        ev.target.disabled = true;
        try { await Z.schalten(ctx.sb, ctx.fahrschuleId, !an); await laden(); zeichne(); ctx.meldung("Gespeichert.", "ok"); }
        catch (e) { ev.target.disabled = false; ctx.meldung(Z.fehlerText(e), "fehler"); }
      });
    },
  });

  window.addEventListener("online", () => { if (sichtbar() && document.querySelector(".zeit-karte")) neu(); });
  window.BZeit = { laden, sichtbar, karte, binde, render, nachher };
})();
