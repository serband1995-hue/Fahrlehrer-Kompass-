/* Fahrlehrer-Kompass – Büro: Thema „Online-Buchung“ in den Einstellungen (Runde 1, Team T3).
   Terminregeln je Fahrschule, statt fest im Programm:
     1. Buchungsvorlauf: mindestens X Stunden vor dem Termin buchen, höchstens Y Tage im Voraus
     2. Absagefrist für Schüler (bisher fest 24 Stunden), gezählt ab Termin oder ab Beginn des Termintags
     3. erlaubte Buchungszeiten je Wochentag (z. B. Mo–Fr 7–20 Uhr, Sa 8–14 Uhr)
   Ablage: fahrschule_einstellungen, Schlüssel „fahrstunden.buchung“ (KE, kompass-einstellungen.js). Lesen: Server-Funktion
   public-booking (supabase/functions/public-booking/regeln.ts, gleiche Prüfregeln). Ohne Eintrag gilt das bisherige Verhalten.
   Ändern dürfen Büro, Leitung und Super-Admin (wie alle Einstellungen). Speichern mit „Rückgängig“, „Auf Standard zurück“,
   Rückfrage beim Verlassen mit ungespeicherten Eingaben (Rahmen: buero-einstellungen.js). */
(function () {
  "use strict";
  const W = window, SCHLUESSEL = "fahrstunden.buchung";
  const STD = { vorlauf_min_std: 0, vorlauf_max_tage: 0, absage_std: 24 };
  const GR = { vorlauf_min_std: [0, 720], vorlauf_max_tage: [0, 730], absage_std: [0, 720] };
  const NAME = { vorlauf_min_std: "Mindestens vorher buchen", vorlauf_max_tage: "Höchstens im Voraus", absage_std: "Absage durch Schüler bis" };
  const TAGE = [["mo", "Montag"], ["di", "Dienstag"], ["mi", "Mittwoch"], ["do", "Donnerstag"], ["fr", "Freitag"], ["sa", "Samstag"], ["so", "Sonntag"]];
  const STD_FENSTER = { von: "07:00", bis: "20:00" };
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const RE_ZEIT = /^([01]\d|2[0-3]):[0-5]\d$/;
  const min = (z) => Number(z.slice(0, 2)) * 60 + Number(z.slice(3, 5));
  const Z = { el: null, ctx: null, laeuft: false, entwurf: null }; // entwurf: { fs, werte } = ungespeicherte Eingaben (überstehen das Neuzeichnen)

  // Gespeicherten Stand lesen (ungültige Werte = Standard, wie auf dem Server)
  function gespeichert() {
    const roh = W.KE && typeof W.KE.wert === "function" ? W.KE.wert(SCHLUESSEL, {}) : {};
    const r = { vorlauf_min_std: STD.vorlauf_min_std, vorlauf_max_tage: STD.vorlauf_max_tage, absage_std: STD.absage_std, absage_ab: roh.absage_ab === "tag" ? "tag" : "termin", fenster: null };
    for (const k of Object.keys(STD)) {
      const t = typeof roh[k] === "number" ? (Number.isInteger(roh[k]) ? String(roh[k]) : "") : roh[k];
      if (typeof t === "string" && /^[0-9]{1,6}$/.test(t) && Number(t) >= GR[k][0] && Number(t) <= GR[k][1]) r[k] = Number(t);
    }
    if (roh.fenster && typeof roh.fenster === "object" && !Array.isArray(roh.fenster)) {
      const f = {}; let da = false;
      for (const [t] of TAGE) {
        const e = roh.fenster[t];
        if (e && typeof e.von === "string" && typeof e.bis === "string" && RE_ZEIT.test(e.von) && RE_ZEIT.test(e.bis) && min(e.von) < min(e.bis)) { f[t] = { von: e.von, bis: e.bis }; da = true; } else f[t] = null;
      }
      if (da) r.fenster = f;
    }
    return r;
  }
  const istStandard = (r) => r.vorlauf_min_std === STD.vorlauf_min_std && r.vorlauf_max_tage === STD.vorlauf_max_tage && r.absage_std === STD.absage_std && r.absage_ab !== "tag" && !r.fenster;
  const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const alsObjekt = (r) => { const o = { vorlauf_min_std: r.vorlauf_min_std, vorlauf_max_tage: r.vorlauf_max_tage, absage_std: r.absage_std }; if (r.absage_ab === "tag") o.absage_ab = "tag"; if (r.fenster) o.fenster = r.fenster; return o; };

  function stil() {
    if (document.getElementById("ob-stil")) return;
    const s = document.createElement("style");
    s.id = "ob-stil";
    s.textContent = `
.ob-tag{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid var(--line-soft);}
.ob-tag .ob-name{flex:1 1 150px;display:flex;align-items:center;gap:10px;font-weight:600;min-height:44px;}
.ob-tag .ob-name input{width:22px;height:22px;flex:0 0 auto;}
.ob-tag .es-wert{flex:0 0 auto;}
.ob-tag .es-wert{min-width:9.5em;}
.ob-tag .es-wert input{width:8em;}
.ob-bis{color:var(--muted);}
.ob-zu{color:var(--muted);font-size:14px;}
.ob-schalter{display:flex;align-items:center;gap:10px;min-height:44px;font-weight:600;margin:6px 0;}
.ob-schalter input{width:22px;height:22px;flex:0 0 auto;}
@media (max-width:600px){.ob-tag .ob-name{flex:1 1 100%;}.ob-tag .es-wert{flex:1 1 40%;min-width:0;}.ob-tag .es-wert input{width:100%;min-width:0;}}
.es-wert.ob-breit{flex-basis:max(190px,min(240px,42%));}`;
    document.head.appendChild(s);
  }

  function zeileHTML(k, wert, darf, einheit, hinweis) {
    const id = "ob_" + k;
    return `<div class="es-zeile"><div class="es-name"><label for="${id}">${esc(NAME[k])}</label><div class="es-hinweis">${hinweis}</div></div>
      <label class="es-wert"><input id="${id}" type="number" name="${k}" inputmode="numeric" min="${GR[k][0]}" max="${GR[k][1]}" step="1" value="${wert}"${darf ? "" : " disabled"}><span class="es-einheit">${einheit}</span></label></div>`;
  }
  // Ab wann die Absagefrist gezählt wird (Boost-AGB: 48 Stunden vor Beginn des Termintags)
  function abHTML(ab, darf) {
    return `<div class="es-zeile"><div class="es-name"><label for="ob_absage_ab">Gezählt ab</label><div class="es-hinweis">Beispiel mit 48 Stunden, Termin am Dienstag um 14 Uhr:<br>Terminbeginn: bis Sonntag, 14 Uhr<br>Termintag: bis Samstag, 23:59 Uhr</div></div>
      <label class="es-wert ob-breit"><select id="ob_absage_ab" name="absage_ab"${darf ? "" : " disabled"}><option value="termin"${ab === "tag" ? "" : " selected"}>Terminbeginn</option><option value="tag"${ab === "tag" ? " selected" : ""}>Termintag, 0 Uhr</option></select></label></div>`;
  }
  function tagHTML(t, name, f, darf) {
    const an = !!f, v = f || STD_FENSTER;
    return `<div class="ob-tag" data-ob-tag="${t}"><label class="ob-name"><input type="checkbox" name="tag_${t}"${an ? " checked" : ""}${darf ? "" : " disabled"}><span>${name}</span></label>
      <label class="es-wert"><input type="time" name="von_${t}" value="${v.von}" aria-label="${name}: von"${darf && an ? "" : " disabled"}></label><span class="ob-bis">bis</span>
      <label class="es-wert"><input type="time" name="bis_${t}" value="${v.bis}" aria-label="${name}: bis"${darf && an ? "" : " disabled"}></label><span class="es-einheit">Uhr</span>
      <span class="ob-zu"${an ? " hidden" : ""}>nicht buchbar</span></div>`;
  }
  function melde(text, art) {
    const c = Z.ctx;
    if (c && typeof c.meldung === "function") c.meldung(text, art);
    else if (typeof W.toast === "function") W.toast(text, art === "fehler");
  }

  // Eingaben lesen und prüfen → { r, fehler: [text] }
  function lesen() {
    const f = Z.el && Z.el.querySelector("form[data-ob]");
    const fehler = [], r = { fenster: null };
    if (!f) return { r: gespeichert(), fehler };
    for (const k of Object.keys(STD)) {
      const t = String(f[k].value).trim();
      if (!/^[0-9]{1,3}$/.test(t) || Number(t) < GR[k][0] || Number(t) > GR[k][1]) { fehler.push(`${NAME[k]}: bitte eine ganze Zahl von ${GR[k][0]} bis ${GR[k][1]}`); f[k].setAttribute("aria-invalid", "true"); r[k] = STD[k]; } else { f[k].removeAttribute("aria-invalid"); r[k] = Number(t); }
    }
    if (r.vorlauf_max_tage > 0 && r.vorlauf_min_std > r.vorlauf_max_tage * 24) { fehler.push(`„${NAME.vorlauf_min_std}“ (${r.vorlauf_min_std} Std.) ist länger als „${NAME.vorlauf_max_tage}“ (${r.vorlauf_max_tage} Tage = ${r.vorlauf_max_tage * 24} Std.). So könnte niemand buchen`); f.vorlauf_min_std.setAttribute("aria-invalid", "true"); }
    r.absage_ab = f.absage_ab.value === "tag" ? "tag" : "termin";
    if (f.fenster_an.checked) {
      const fe = {}; let offen = 0;
      for (const [t, name] of TAGE) {
        if (!f["tag_" + t].checked) { fe[t] = null; continue; }
        const von = f["von_" + t].value, bis = f["bis_" + t].value;
        if (!RE_ZEIT.test(von) || !RE_ZEIT.test(bis) || min(von) >= min(bis)) { fehler.push(`${name}: bitte „von“ und „bis“ eintragen („von“ vor „bis“)`); f["von_" + t].setAttribute("aria-invalid", "true"); fe[t] = null; continue; }
        f["von_" + t].removeAttribute("aria-invalid"); fe[t] = { von, bis }; offen++;
      }
      if (!offen && !fehler.length) fehler.push("Mindestens ein Tag muss buchbar sein (sonst kann niemand online buchen)");
      r.fenster = fe;
    }
    return { r, fehler };
  }
  const geaendert = () => { const { r, fehler } = lesen(); return !!fehler.length || !gleich(alsObjekt(r), alsObjekt(gespeichert())); };

  function pruefen() {
    const el = Z.el; if (!el) return;
    const f = el.querySelector("form[data-ob]"); if (!f) return;
    // Tage: Zeitfelder nur bei angehaktem Tag, „nicht buchbar“-Text
    const darf = !!(Z.ctx && Z.ctx.darfSchreiben), an = f.fenster_an.checked;
    f.querySelector("[data-ob-tage]").hidden = !an;
    for (const [t] of TAGE) {
      const tag = f["tag_" + t].checked;
      f["von_" + t].disabled = f["bis_" + t].disabled = !(darf && tag);
      f.querySelector(`[data-ob-tag="${t}"] .ob-zu`).hidden = tag;
    }
    const { r, fehler } = lesen();
    const box = el.querySelector("[data-ob-fehler]");
    box.hidden = !fehler.length; box.textContent = fehler.join(". ");
    const neu = !gleich(alsObjekt(r), alsObjekt(gespeichert()));
    const sp = f.querySelector("[data-ob-speichern]"); if (sp) sp.disabled = Z.laeuft || !!fehler.length || !neu;
    const st = f.querySelector("[data-ob-status]"); if (st) st.textContent = fehler.length ? "" : neu ? "Geändert, noch nicht gespeichert." : "";
    const sd = f.querySelector("[data-ob-standard]"); if (sd) sd.disabled = Z.laeuft || istStandard(gespeichert()) && !neu ? true : false;
  }

  async function schreibe(r) {
    const KE = W.KE, c = Z.ctx;
    if (istStandard(r)) await KE.zuruecksetzen(c.sb, c.fahrschuleId, SCHLUESSEL);
    else await KE.setze(c.sb, c.fahrschuleId, SCHLUESSEL, alsObjekt(r));
  }
  async function speichern(r, text) {
    if (Z.laeuft) return;
    const vorher = gespeichert(), c = Z.ctx, el = Z.el;
    Z.laeuft = true; pruefen();
    try { await schreibe(r); Z.entwurf = null; } catch (e) {
      Z.laeuft = false; pruefen();
      const box = el && el.querySelector("[data-ob-fehler]");
      const t = (e && e.message) || "Nicht gespeichert";
      if (box && box.isConnected) { box.hidden = false; box.textContent = t; } else melde(t, "fehler");
      return;
    }
    Z.laeuft = false;
    if (Z.ctx === c && Z.el && Z.el.isConnected) zeichne();
    const zurueck = async () => {
      const c2 = Z.ctx; Z.ctx = c; // zurück in die Fahrschule, in der gespeichert wurde
      try { await schreibe(vorher); } catch (e) { Z.ctx = c2; melde((e && e.message) || "Nicht zurückgenommen", "fehler"); return; }
      Z.ctx = c2;
      if (Z.el && Z.el.isConnected) zeichne();
      melde("Online-Buchung wie vorher", "ok");
    };
    if (typeof W.toastUndo === "function") W.toastUndo(text, zurueck);
    else melde(text, "ok");
  }

  function zeichne() {
    const el = Z.el, ctx = Z.ctx; if (!el || !ctx) return;
    stil();
    const darf = !!ctx.darfSchreiben && !!(W.KE && W.KE.setze), r = gespeichert();
    const wert = (k) => r[k];
    el.innerHTML = `<h2 class="es-abschnitt">Online-Buchung</h2>
      <p class="es-hinweis es-satz">Diese Regeln gelten für die Buchungsseite deiner Fahrschule (die Links und QR-Codes der Fahrlehrer). Wer nichts einstellt, behält die bisherigen Regeln.</p>
      <form data-ob autocomplete="off" novalidate>
        <h3 class="es-abschnitt">Wie früh und wie weit im Voraus</h3>
        ${zeileHTML("vorlauf_min_std", wert("vorlauf_min_std"), darf, "Stunden", "So viele Stunden vor dem Termin ist die letzte Buchung möglich. 0 = bis zum Beginn des Termins.")}
        ${zeileHTML("vorlauf_max_tage", wert("vorlauf_max_tage"), darf, "Tage", "So weit im Voraus kann man höchstens buchen. 0 = so weit wie bisher (bis zu 24 Monate).")}
        <h3 class="es-abschnitt">Absagen durch Schüler</h3>
        ${zeileHTML("absage_std", wert("absage_std"), darf, "Stunden", "Bis dahin kann der Schüler mit seinem Link selbst absagen. Danach nur noch telefonisch, die Stunde wird berechnet. Bisher fest 24. 0 = bis zum Beginn des Termins oder Termintags. Wer schon gebucht hat, behält die Frist aus seiner Mail.")}
        ${abHTML(r.absage_ab, darf)}
        <h3 class="es-abschnitt">Erlaubte Buchungszeiten</h3>
        <label class="ob-schalter"><input type="checkbox" name="fenster_an"${r.fenster ? " checked" : ""}${darf ? "" : " disabled"}><span>Buchungszeiten einschränken</span></label>
        <p class="es-hinweis es-satz">Ohne Haken kann zu allen freien Zeiten gebucht werden. Mit Haken nur an den angehakten Tagen und nur, wenn die ganze Fahrstunde in die Zeit passt.</p>
        <div data-ob-tage${r.fenster ? "" : " hidden"}>${TAGE.map(([t, n]) => tagHTML(t, n, r.fenster ? r.fenster[t] : null, darf)).join("")}</div>
        <div class="es-kefehler" data-ob-fehler role="alert" hidden></div>
        <div class="es-fuss">${darf ? `<span class="leise klein" data-ob-status role="status"></span><button class="knopf es-std" type="button" data-ob-standard>Auf Standard zurück</button><button class="knopf haupt" type="submit" data-ob-speichern>Speichern</button>` : `<span class="leise klein">Das darfst du nicht ändern.</span>`}</div>
      </form>`;
    const f = el.querySelector("form[data-ob]");
    if (!darf) return;
    if (Z.entwurf && Z.entwurf.fs === ctx.fahrschuleId) { // Neuzeichnen im Hintergrund: Eingaben behalten
      for (const i of f.querySelectorAll("input[name],select[name]")) if (i.name in Z.entwurf.werte) { if (i.type === "checkbox") i.checked = Z.entwurf.werte[i.name]; else i.value = Z.entwurf.werte[i.name]; }
    } else Z.entwurf = null;
    const merke = () => { const w = {}; for (const i of f.querySelectorAll("input[name],select[name]")) w[i.name] = i.type === "checkbox" ? i.checked : i.value; Z.entwurf = geaendert() ? { fs: ctx.fahrschuleId, werte: w } : null; };
    f.addEventListener("input", () => { pruefen(); merke(); });
    f.addEventListener("change", (ev) => {
      // Haken zum ersten Mal gesetzt, noch kein Tag gewählt: Mo–Fr 07:00–20:00 vorbelegen (sonst sofort der Fehler „Mindestens ein Tag“)
      if (ev.target === f.fenster_an && f.fenster_an.checked && !TAGE.some(([t]) => f["tag_" + t].checked)) {
        for (const [t] of TAGE.slice(0, 5)) { f["tag_" + t].checked = true; f["von_" + t].value = STD_FENSTER.von; f["bis_" + t].value = STD_FENSTER.bis; }
      }
      pruefen(); merke();
    });
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const { r: neu, fehler } = lesen();
      if (fehler.length) { pruefen(); return; }
      speichern(neu, "Online-Buchung gespeichert");
    });
    f.querySelector("[data-ob-standard]").addEventListener("click", () => speichern({ vorlauf_min_std: STD.vorlauf_min_std, vorlauf_max_tage: STD.vorlauf_max_tage, absage_std: STD.absage_std, absage_ab: "termin", fenster: null }, "Wieder die bisherigen Regeln"));
    pruefen();
  }

  const thema = {
    id: "buchung", titel: "Online-Buchung", reihenfolge: 62,
    render(el, ctx) {
      // Fahrschulwechsel (Super-Admin): Entwurf gehört zur alten Schule und fällt weg
      Z.el = el; Z.ctx = ctx; Z.laeuft = false;
      zeichne();
    },
    verlassen() {
      if (!Z.el || !Z.el.isConnected || !Z.ctx || !Z.ctx.darfSchreiben || !Z.el.querySelector("form[data-ob]")) return true;
      return !geaendert();
    },
    verwerfen() { Z.entwurf = null; if (Z.el && Z.el.querySelector("form[data-ob]")) zeichne(); },
  };
  (W.BUERO_EINSTELLUNGEN_THEMEN = W.BUERO_EINSTELLUNGEN_THEMEN || []).push(thema);
  // Einstellungen neu geladen (zweiter PC, Schulwechsel): offenes Thema zeigt den neuen Stand, solange nichts eingetippt ist
  W.addEventListener("ke:geladen", () => { if (Z.el && Z.el.isConnected && !Z.laeuft && !geaendert()) zeichne(); });
  // Prüffunktionen für Tests
  W.BUERO_TERMINREGELN = { lesen: gespeichert, SCHLUESSEL };
})();
