/* Prüfungstestfahrt, Teil 1 (🗣 Serband 24.12.2026: „Ja, Schilderwald während der Fahrt und Straße für die Auswertung“, „Ja, Teil 1 bauen“).
   Ablauf: Schülerakte › Prüfungstestfahrt › Schilderwald (ein Tipp auf ein Schild = ein Eintrag) › Straße (Auswertung) › der Fahrlehrer entscheidet:
   „Noch eine Runde“ oder „Prüfungsreif“ mit Nachweis und zwei Unterschriften. Die App rechnet nie selbst ein Ergebnis aus.
   - Sichtbar nur, wenn der Server es erlaubt (pruefungs_testfahrt_stand: vorerst nur Super-Admin). Fehlt die Funktion, bleibt alles unsichtbar.
   - Läuft ohne Internet: Fahrt und fertige Ergebnisse liegen im Handy, bis der Server sie bestätigt.
   - Kein GPS, kein Ort. Datenbank: supabase/migrations/20261224_t1_01_pruefungstestfahrt.sql. Rechnen und Schilder: testfahrt-kern.js.
   Nicht zu verwechseln mit der B197-Testfahrt. */
(function () {
  "use strict";
  if (typeof TK === "undefined") return;
  const TF = (window.TF = {});
  const K_FAHRT = "kompass-testfahrt-v1", K_OFFEN = "kompass-testfahrt-offen-v1", K_LISTE = "kompass-testfahrt-liste-v1";
  const FELDER = "id,schueler_id,schueler_name,fahrlehrer_id,fahrlehrer_name,klasse,beginn,ende,dauer_s,soll_min,fahrzeit_min,eintraege,ergebnis,fahrten,gespeichert_am";
  const e = (s) => esc(s), el = (id) => document.getElementById(id);
  const uid = () => (typeof _authUser !== "undefined" && _authUser ? _authUser.id : null);
  const prof = () => (typeof _authProfile !== "undefined" && _authProfile ? _authProfile : null);
  const agg = () => typeof _fsAgg !== "undefined" && !!_fsAgg;
  const supa = () => { try { return getSupa(); } catch (x) { return null; } };
  const schueler = (sid) => (DB.students || []).find((x) => x.id === sid);
  const vorname = (n) => String(n || "").trim().split(/\s+/)[0] || "";
  const pad = (n) => String(n).padStart(2, "0");
  const tag = (iso) => { const d = new Date(iso); return pad(d.getDate()) + "." + pad(d.getMonth() + 1) + "." + d.getFullYear(); };
  const zeit = (iso) => { const d = new Date(iso); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };

  /* ---------- Speicher im Handy (gehört immer einem Konto) ---------- */
  function lies(k) { try { const o = JSON.parse(localStorage.getItem(k) || "null"); return o && o.uid && o.uid === uid() ? o : null; } catch (x) { return null; } }
  function schreib(k, o) { try { localStorage.setItem(k, JSON.stringify(Object.assign({ uid: uid() }, o))); return true; } catch (x) { return false; } }
  const weg = (k) => { try { localStorage.removeItem(k); } catch (x) {} };
  const fahrt = () => lies(K_FAHRT), offen = () => (lies(K_OFFEN) || { liste: [] }).liste || [];
  const merke = (o) => schreib(K_FAHRT, o);
  TF.laeuft = (sid) => { const o = fahrt(); return !!o && (!sid || o.sid === sid); };
  // Abmelden: was noch nicht beim Server ist, ginge verloren
  TF.vergessen = () => { stopp(); zu(); [K_FAHRT, K_OFFEN, K_LISTE].forEach(weg); st = null; };
  TF.vorAbmelden = async (ms) => {
    if (offen().length) { try { await Promise.race([TF.senden(true), new Promise((r) => setTimeout(r, ms == null ? 4000 : ms))]); } catch (x) {} }
    return !!(offen().length || fahrt());
  };

  /* ---------- Stand vom Server: darf ich, welche Dauer gilt, welche Fahrten gibt es ---------- */
  let st = null; // { an, regeln, je: { sid: [Fahrten] }, zeit }
  const stand = () => { if (!st || st.uid !== uid()) st = Object.assign({ an: false, regeln: null, je: {}, zeit: 0 }, lies(K_LISTE) || {}, { uid: uid(), zeit: 0 }); return st; };
  function standMerken() { // höchstens 60 Schüler, neueste zuerst; voll: lieber keinen als einen alten Stand
    const s = stand(), k = Object.keys(s.je); while (k.length > 60) delete s.je[k.shift()];
    if (!schreib(K_LISTE, { an: s.an, regeln: s.regeln, jahre: s.jahre, je: s.je })) weg(K_LISTE);
  }
  TF.an = () => !!(uid() && prof() && !agg() && stand().an);
  let standLaedt = null;
  TF.standLaden = (sofort) => {
    const s = stand(), sb = supa(), u = uid();
    if (!u || !sb || agg()) return Promise.resolve(false);
    if (!sofort && Date.now() - s.zeit < 300000) return Promise.resolve(true);
    if (standLaedt) return standLaedt;
    const lauf = (async () => {
      try {
        const r = await sb.rpc("pruefungs_testfahrt_stand");
        if (uid() !== u) return false;
        if (r.error) { if (["PGRST202", "42883"].includes(String(r.error.code))) { s.an = false; s.zeit = Date.now(); standMerken(); } return false; }
        s.an = !!(r.data && r.data.an); s.regeln = (r.data && r.data.regeln) || null; s.jahre = (r.data && Number(r.data.jahre)) || 0; s.zeit = Date.now(); standMerken(); return true;
      } catch (x) { return false; }
    })();
    standLaedt = lauf; return lauf.then((r) => { if (standLaedt === lauf) standLaedt = null; return r; });
  };
  const veraltet = new Set(); // Schüler, deren letztes Laden scheiterte: Dann steht dabei, von wann der Stand der Leitung ist
  TF.listeLaden = async (sid) => {
    const s = stand(), sb = supa(), u = uid(); if (!u || !TF.an()) return false; let ok = false;
    if (sb) try {
      const [r, l] = await Promise.all([sb.from("pruefungs_testfahrten").select(FELDER).eq("schueler_id", sid).order("beginn", { ascending: false }).limit(50),
        Promise.race([Promise.resolve(sb.rpc("pruefungsreife_stand", { p_schueler: sid })), new Promise((ja) => setTimeout(() => ja({ error: { code: "" } }), 5000))]).catch(() => ({ error: { code: "" } }))]); // hängt nur dieser Teil: nach 5 s ohne ihn weiter
      if (uid() !== u) return false;
      if (!r.error && Array.isArray(r.data)) {
        // Stand der Leitung an die Fahrt hängen. Nur sein Teil fehlt: den bekannten behalten. Gibt es die Funktion noch nicht: nichts wissen, nichts zeigen.
        const alt = new Map((s.je[sid] || []).map((f) => [f.id, f.leitung])), fehlt = l.error && ["PGRST202", "42883"].includes(String(l.error.code)), da = !l.error && Array.isArray(l.data), jetzt = new Date().toISOString();
        const neu = r.data.map((f) => { const x = da && l.data.find((y) => y.testfahrt_id === f.id), g = x ? { stand: x.stand, am: x.am, grund: x.grund, laufend: x.laufend !== false, geladen: jetzt } : da || fehlt ? null : alt.get(f.id); return g ? Object.assign({}, f, { leitung: g }) : f; });
        delete s.je[sid]; s.je[sid] = neu; standMerken(); ok = da || !!fehlt;
        if (ok) veraltet.delete(sid); else veraltet.add(sid); return true;
      }
    } catch (x) {}
    if (uid() === u) veraltet.add(sid); return false;
  };
  // Was die Leitung zu dieser Fahrt gesagt hat, für alle Stellen gleich. null = nichts zu sagen oder nicht bekannt
  function leitung(f) {
    const l = f && !f.wartet && f.ergebnis === "reif" && f.leitung; if (!l) return null;
    const neuere = fahrten(f.schueler_id).some((y) => y.klasse === f.klasse && new Date(y.beginn) > new Date(f.beginn)); // auch eine, die noch im Handy wartet
    if (l.stand === "zurueck") return { art: "weg", kurz: "Bestätigung zurückgezogen", text: "Bestätigung zurückgezogen am " + tag(l.am), grund: l.grund || "" };
    if (neuere) return { art: "alt", kurz: "", text: (l.stand === "bestaetigt" ? "War bestätigt. " : "") + "Es zählt die neuere Testfahrt." };
    if (!l.stand) return null;
    return l.stand === "bestaetigt" ? { art: "gut", kurz: "von der Leitung bestätigt", text: "Von der Leitung bestätigt am " + tag(l.am) } : { art: "offen", kurz: "Leitung muss noch bestätigen", text: "Von der Leitung noch nicht bestätigt" };
  }
  // „Bestätigt“ kann inzwischen zurückgezogen sein: Solange nicht in den letzten 10 Minuten geladen, steht dabei, von wann der Stand ist
  const frisch = (f) => !veraltet.has(f.schueler_id) && Date.now() - new Date(f.leitung.geladen).getTime() < 600000;
  const standVom = (f) => (!f.leitung || !f.leitung.geladen || frisch(f) ? "" : `${veraltet.has(f.schueler_id) ? "Nicht neu geladen. " : ""}Stand vom ${tag(f.leitung.geladen)}, ${zeit(f.leitung.geladen)} Uhr`);
  const leitungSelbst = () => typeof _authProfile !== "undefined" && !!_authProfile && ["fahrschule_admin", "super_admin"].includes(_authProfile.rolle);
  // Was jetzt zu tun ist: nur solange der Schüler noch in Ausbildung ist
  const wasNun = (f, l) => (l.art === "weg" && f.leitung.laufend ? (leitungSelbst() ? "Neu bestätigen: Büro, Schüler-Akte, Prüfungen" : "Bitte kläre mit der Leitung, wie es weitergeht.") : l.art === "offen" && leitungSelbst() ? "Bestätigen: Büro, Schüler-Akte, Prüfungen" : "");
  // Karte und Kopf gelten für die Klasse, in der der Schüler jetzt fährt (nach dem Umstufen zählt die alte nicht)
  const letzte = (sid) => { const s = schueler(sid), kl = s && TK.klasse(s.form); return fahrten(sid).find((x) => x.klasse === kl); };
  const andereKlasse = (sid, kl) => !!kl && fahrten(sid).length > 0;
  const jahre = () => (stand().jahre || 5) + " Jahre";
  const alsZeile = (x) => Object.assign({}, x.p, { schueler_name: x.name, fahrlehrer_name: x.lehrer, fahrlehrer_id: uid(), soll_min: x.soll.gesamt, fahrzeit_min: x.soll.fahrzeit });
  // Alle Fahrten eines Schülers, noch nicht gesendete zuerst
  function fahrten(sid) {
    const da = stand().je[sid] || [], wartet = offen().filter((x) => x.p.schueler_id === sid && !da.some((d) => d.id === x.p.id));
    return wartet.map((x) => Object.assign(alsZeile(x), { wartet: true, fehler: x.fehler || "" }))
      .concat(da).sort((a, b) => String(b.beginn).localeCompare(String(a.beginn)));
  }
  const finde = (id) => { for (const sid of new Set(Object.keys(stand().je).concat(offen().map((x) => x.p.schueler_id)))) { const f = fahrten(sid).find((x) => x.id === id); if (f) return f; } return null; };

  /* ---------- Senden: erst im Handy, dann zum Server; dort zählt die Kennung nur einmal ---------- */
  let sendet = null;
  TF.senden = (allesNochmal) => {
    if (sendet) return allesNochmal ? sendet.then(() => TF.senden(true)) : sendet;
    const sb = supa(), u = uid(); if (!sb || !u || !offen().length) return Promise.resolve(false);
    const lauf = (async () => {
      let neu = false; const dran = new Set();
      for (;;) { // jede einmal; auch eine, die während des Sendens dazukommt
        const x = offen().find((y) => !dran.has(y.p.id) && (!y.fehler || y.klaert || allesNochmal)); if (!x) break; dran.add(x.p.id);
        let r; try { r = await sb.rpc("pruefungs_testfahrt_speichern", { p: x.p }); } catch (f) { break; }
        if (uid() !== u) return false;
        const o = lies(K_OFFEN) || { liste: [] };
        if (!r.error) { o.liste = o.liste.filter((y) => y.p.id !== x.p.id); if (o.liste.length) schreib(K_OFFEN, { liste: o.liste }); else weg(K_OFFEN); neu = true; angekommen(x); await TF.listeLaden(x.p.schueler_id); }
        else if (TK.abgelehnt(r.error)) { const y = o.liste.find((z) => z.p.id === x.p.id); if (y) { y.fehler = String(r.error.message || "Der Server hat abgelehnt.").slice(0, 200); y.klaert = TK.klaertSich(r.error); schreib(K_OFFEN, { liste: o.liste }); neu = true; } }
        else break; // keine Verbindung: später weiter
      }
      return neu;
    })().catch(() => false);
    sendet = lauf; // erst nach dem Start setzen und außen leeren: ist nichts zu tun, endet der Lauf sofort und bliebe sonst für immer „unterwegs“
    return lauf.then((neu) => { if (sendet === lauf) sendet = null; if (neu) auffrischen(); return neu; });
  };
  // Der Server hat sie: gleich in die Liste (auch wenn das Nachladen scheitert). Erst jetzt gilt der Schüler als prüfungsreif markiert.
  function angekommen(x) {
    const z = alsZeile(x), sid = z.schueler_id, je = stand().je, da = (je[sid] || []).find((d) => d.id === z.id); if (da && da.leitung) z.leitung = da.leitung; delete z.unterschrift_lehrer; delete z.unterschrift_schueler;
    je[sid] = [z].concat((je[sid] || []).filter((d) => d.id !== z.id)); standMerken();
    const s = schueler(sid); if (s && z.ergebnis === "reif" && !s.pruefungsreifManuell) { s.pruefungsreifManuell = true; save(); }
  }
  // Seite neu zeichnen, wenn sie gerade zu sehen ist
  function auffrischen() {
    const s = document.querySelector("#view .tf-seite[data-sid]"); if (s && !TF.offen()) { const y = view.scrollTop; TF.seite(s.dataset.sid, true); view.scrollTop = y; }
    const l = el("tfLeitung"), f = l && finde(l.dataset.tf); if (f) { l.innerHTML = leitungHTML(f); const lt = leitung(f); if (lt && ["weg", "alt"].includes(lt.art)) l.parentElement.prepend(l); } // offene Ansicht einer Fahrt: zählt sie nicht mehr, nach oben über das Schild
    TF.karte(); TF.heute();
  }
  window.addEventListener("online", () => TF.senden());
  window.addEventListener("load", () => setTimeout(() => TF.standLaden().then(() => { TF.senden(); TF.karte(); TF.heute(); }), 7000));

  /* ---------- Eingang: Karte in der Schülerakte und Hinweis auf „Heute“ ---------- */
  TF.karteHTML = (s) => (agg() || !TK.klasse(s.form) ? "" : `<div id="tfKarte" data-sid="${e(s.id)}" hidden></div>`);
  function status(sid) {
    const o = fahrt(); if (o && o.sid === sid) return o.phase === "fahrt" ? "Läuft gerade" : "Noch nicht entschieden";
    const f = letzte(sid), s = schueler(sid), kl = s && TK.klasse(s.form); if (!f) return andereKlasse(sid, kl) ? "Noch keine in Klasse " + kl : "Noch keine";
    const l = leitung(f);
    return l && l.art === "weg" ? l.kurz : f.ergebnis === "reif" ? "Prüfungsreif seit " + tag(f.ende) + (l && l.kurz && frisch(f) ? ", " + l.kurz : "") : "Letzte am " + tag(f.ende) + ": noch eine Runde";
  }
  function karteMalen(k) {
    k.hidden = !TF.an(); if (k.hidden) { k.innerHTML = ""; return; }
    const f = letzte(k.dataset.sid), l = f && !(fahrt() && fahrt().sid === k.dataset.sid) && leitung(f);
    k.innerHTML = `<button class="tf-karte${l && l.art === "weg" ? " tf-achtung" : ""}" type="button"><span class="tf-karte-bild">${TK.schild("bed")}</span><span class="tf-karte-t"><b>Prüfungstestfahrt</b><span>${e(status(k.dataset.sid))}</span></span></button>`;
    k.firstElementChild.addEventListener("click", () => routeTestfahrt(k.dataset.sid));
  }
  TF.karte = () => {
    const k = el("tfKarte"); if (!k) return; karteMalen(k);
    if (k.dataset.geladen) return; k.dataset.geladen = "1";
    TF.standLaden().then(async () => { if (TF.an() && k.isConnected) await TF.listeLaden(k.dataset.sid); if (k.isConnected) karteMalen(k); });
  };
  TF.heute = () => {
    const h = el("tfHeute"); if (!h) return; const o = fahrt(), f = offen().filter((x) => x.fehler)[0];
    h.hidden = agg() || (!o && !f); if (h.hidden) { h.innerHTML = ""; return; }
    h.innerHTML = `<button class="h2-fortsetzen h2-start" type="button"><span>${o ? `Prüfungstestfahrt mit ${e(vorname(o.name))} ${o.phase === "fahrt" ? "fortsetzen" : "auswerten"}` : `Prüfungstestfahrt mit ${e(vorname(f.name))} wurde nicht gespeichert`}</span></button>`;
    h.firstElementChild.addEventListener("click", () => { if (o) TF.weiter(); else routeTestfahrtAnsehen(f.p.id); });
  };

  /* ---------- Startseite je Schüler ---------- */
  const baum = TK.baum;
  TF.seite = (sid, ohneLaden) => {
    const s = schueler(sid); if (!s || agg()) { routeHome(); return; }
    $("#tbTitle").textContent = "Testfahrt"; setFab(false); view.scrollTop = 0;
    const kl = TK.klasse(s.form), regel = kl && TK.regel(stand().regeln, kl), liste = fahrten(sid), o = fahrt(), meine = o && o.sid === sid, f = letzte(sid), lt = !meine && leitung(f);
    const kopf = meine ? [status(sid), o.phase === "fahrt" ? "Die Uhr läuft weiter." : "Es fehlt noch deine Entscheidung."]
      : lt && lt.art === "weg" ? [lt.kurz, "Am " + tag(f.leitung.am) + " von der Leitung", "Grund: " + lt.grund, wasNun(f, lt)]
      : f && f.ergebnis === "reif" ? ["Prüfungsreif", "Festgestellt am " + tag(f.ende), lt && lt.text, lt && wasNun(f, lt)] : ["Noch nicht prüfungsreif", f ? "Letzte Testfahrt: noch eine Runde" : liste.length ? `In ${kl ? "Klasse " + kl : "der jetzigen Klasse"} gab es noch keine Prüfungstestfahrt.` : "Es gab noch keine Prüfungstestfahrt."];
    view.innerHTML = `<div class="view-inner tf-seite fade-up" data-sid="${e(sid)}">
      <h1 class="tf-name">${e(s.name)}</h1>
      <section class="tf-kasten${lt && lt.art === "weg" ? " tf-achtung" : ""}" id="tfKopf"><b>${e(kopf[0])}</b>${kopf.slice(1).concat(lt ? standVom(f) : "").filter(Boolean).map((z) => `<span>${e(z)}</span>`).join("")}</section>
      ${liste.length ? `<section class="tf-kasten tf-liste">${liste.map((x, i) => `<button type="button" data-tf="${e(x.id)}"><span><b>Testfahrt ${liste.length - i}</b><span>${x.klasse !== kl ? "Klasse " + e(x.klasse) + ", " : ""}${tag(x.beginn)}, ${x.ergebnis === "reif" ? "prüfungsreif" : "noch eine Runde"}</span><span>${e(TK.zahlenText(x.eintraege))}</span>${((l) => (l && (meine || x !== f) ? `<span>${e(l.text)}</span>` : ""))(leitung(x))}${x.wartet ? `<span class="tf-wartet">${x.fehler ? "Nicht gespeichert: " + e(x.fehler) : "Wird übertragen, sobald Internet da ist"}</span>` : ""}</span><span class="tf-link">Ansehen</span></button>`).join("")}</section>` : ""}
      ${!regel ? `<section class="tf-kasten"><span>Für diese Klasse gibt es die Prüfungstestfahrt noch nicht.</span></section>` : meine ? "" : `<section class="tf-kasten"><b>Vor dem Start</b><span>Handy in die Halterung stecken</span><span>${regel.gesamt} Minuten, davon ${regel.fahrzeit} reine Fahrzeit</span><span>Zwei Fahrstunden einplanen</span><span>Kein Standort wird gespeichert</span>${s.form === "B197" ? "<span>Das ist nicht die B197-Testfahrt</span>" : ""}</section>`}
      ${regel ? `<div class="tf-start"><button type="button" class="tf-ort" id="tfStart">${meine ? (o.phase === "fahrt" ? "Testfahrt fortsetzen" : "Testfahrt auswerten") : "Testfahrt starten"}</button>
        <svg viewBox="0 0 386 210" aria-hidden="true" preserveAspectRatio="xMidYMin slice"><path d="M118 210 168 0H218L268 210Z" fill="#3A4048"/><path d="M193 8V210" stroke="#fff" stroke-width="6" stroke-dasharray="22 16"/>${baum(54, 64, 22)}${baum(334, 104, 26)}</svg></div>` : ""}
    </div>`;
    const b = el("tfStart"); if (b) b.addEventListener("click", () => (meine ? TF.weiter() : TF.start(sid)));
    view.querySelectorAll("[data-tf]").forEach((x) => x.addEventListener("click", () => routeTestfahrtAnsehen(x.dataset.tf)));
    if (!ohneLaden) TF.standLaden().then(() => TF.listeLaden(sid)).then((neu) => { if (neu || veraltet.has(sid)) auffrischen(); TF.senden(); });
  };

  /* ---------- Vollbild ---------- */
  let ansicht = "", sig = null, takt = null, wach = null, letzterTipp = { k: "", t: 0 };
  // Nach jedem Bildwechsel zählt kurz kein Tipp: ein Doppeltipp träfe sonst den Knopf, der gerade an dieselbe Stelle gerückt ist
  let sperreBis = 0; TF.sperreMs = 550;
  const sperren = () => { sperreBis = performance.now() + TF.sperreMs; };
  document.addEventListener("click", (ev) => { if (performance.now() < sperreBis) { ev.stopPropagation(); ev.preventDefault(); } }, true);
  const dahinter = (aus) => ["#view", "#tabbar", "#fab", ".topbar"].forEach((i) => { const x = document.querySelector(i); if (x) x.inert = aus; }); // Tastatur und Vorlesen bleiben im Vollbild
  TF.offen = () => { const d = el("tfVoll"); return !!(d && !d.hidden); };
  function voll(klasse, name) {
    let d = el("tfVoll"); if (!d) { d = document.createElement("div"); d.id = "tfVoll"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.tabIndex = -1; document.body.appendChild(d); }
    if (sig) { sig.forEach((x) => x.ende()); sig = null; }
    if (d.hidden || !d.contains(document.activeElement)) setTimeout(() => { if (!d.hidden && !d.contains(document.activeElement)) d.focus({ preventScroll: true }); }, 0);
    d.hidden = false; d.className = klasse; d.setAttribute("aria-label", name); dahinter(true); sperren(); return d;
  }
  function zu() { const d = el("tfVoll"); if (d && !d.hidden) { d.hidden = true; d.innerHTML = ""; dahinter(false); sperren(); } if (sig) { sig.forEach((x) => x.ende()); sig = null; } ansicht = ""; }
  function stopp() { clearInterval(takt); takt = null; if (wach) { try { wach.release(); } catch (x) {} } wach = null; }
  async function wachHalten() { try { if (wach || !("wakeLock" in navigator)) return; const w = await navigator.wakeLock.request("screen"); wach = w; w.addEventListener("release", () => { if (wach === w) wach = null; }); if (ansicht !== "fahrt") stopp(); } catch (x) {} }
  document.addEventListener("visibilitychange", () => { if (document.hidden) return; if (ansicht === "fahrt") { if (!ausfallFragen()) wachHalten(); } TF.senden(); if (!TF.offen()) nachsehen(); });
  // App kommt wieder nach vorn: Die Leitung kann inzwischen zurückgezogen haben. Erst neu zeichnen (dann steht die Zeit dabei), dann frisch laden.
  function nachsehen() {
    const l = el("tfLeitung"), s = document.querySelector("#view .tf-seite[data-sid]"), k = el("tfKarte"), f = l && finde(l.dataset.tf), sid = f ? f.schueler_id : s ? s.dataset.sid : k && !k.hidden ? k.dataset.sid : null;
    if (!sid || !TF.an()) return; auffrischen(); TF.listeLaden(sid).then(() => { if (!TF.offen()) auffrischen(); });
  }
  const hinweis = (t) => { const h = el("tfHinweis"); if (h) { h.textContent = t; h.hidden = !t; if (t) h.scrollIntoView({ block: "nearest" }); } else toast(t); };

  /* ---------- Schilderwald (während der Fahrt) ---------- */
  TF.start = (sid) => {
    const s = schueler(sid), kl = s && TK.klasse(s.form), soll = kl && TK.regel(stand().regeln, kl); if (!s || !soll || !TF.an()) return;
    const o = fahrt(); if (o) { if (o.sid !== sid) toast(`Die Testfahrt mit ${vorname(o.name)} ist noch nicht entschieden.`); TF.weiter(); return; }
    const jetzt = Date.now(), id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
    if (!merke({ id, sid, name: s.name, umschreiber: !!s.umschreiber, klasse: kl, soll: { gesamt: soll.gesamt, fahrzeit: soll.fahrzeit }, phase: "fahrt", beginn: new Date(jetzt).toISOString(), ende: null, seit: jetzt, gefahren: 0, zuletzt: jetzt, eintraege: [] })) { toast("Der Speicher im Handy ist voll. Bitte erst Platz schaffen."); return; }
    TF.weiter();
  };
  TF.weiter = () => { const o = fahrt(); if (!o || agg()) return; if (o.phase === "fahrt") fahrtMalen(); else auswertung(); };
  function ausfallFragen() {
    const o = fahrt(), s = o ? TK.ausfall(o, Date.now()) : 0; if (!s || o.phase !== "fahrt") return false;
    if (s > TK.DAUER_MAX) { merke(TK.nachAusfall(o, Date.now(), false)); stopp(); auswertung(); hinweis("Die App war lange zu. Gezählt ist nur die Zeit bis dahin."); return true; }
    stopp(); ansicht = "frage";
    const d = voll("tf-dunkel tf-frage", "Testfahrt fortsetzen");
    d.innerHTML = `<div class="tf-frage-k"><b>Die App war ${TK.minuten(s)} zu.</b><span>Seid ihr in der Zeit weitergefahren?</span><button type="button" class="tf-voll" data-ja="1">Ja, weitergefahren</button><button type="button" class="tf-leer" data-ja="">Nein, das war Pause</button></div>`;
    d.querySelectorAll("[data-ja]").forEach((b) => b.addEventListener("click", () => { const x = fahrt(); if (x) merke(TK.nachAusfall(x, Date.now(), !!b.dataset.ja)); TF.weiter(); }));
    return true;
  }
  function fahrtMalen() {
    if (ausfallFragen()) return;
    const o = fahrt(); ansicht = "fahrt";
    const d = voll("tf-dunkel tf-fahrt", "Prüfungstestfahrt läuft");
    d.innerHTML = `<header class="tf-kopf"><div><b>${e(o.name)}</b><span>Testfahrt, Klasse ${e(o.klasse)}</span></div><div class="tf-uhr"><b id="tfUhr" role="timer"></b><span id="tfVon"></span></div></header>
      <div class="tf-wald">${TK.FELDER.map(([k, n]) => `<button type="button" class="tf-schild" data-k="${k}"><span class="tf-bild">${TK.schild(k)}<i class="tf-zahl2" hidden></i></span><span class="tf-tafel">${n}</span></button>`).join("")}</div>
      <div class="tf-unten"><div class="tf-leiste"><span class="tf-letzt" id="tfLetzt" role="status"></span><button type="button" id="tfZurueck" aria-label="Letzten Eintrag löschen">Löschen</button><button type="button" class="rot" id="tfSchwer"></button></div>
      <button type="button" class="tf-ort tf-ortsende" id="tfEnde"><span>Testfahrt beenden</span></button></div>`;
    d.querySelectorAll("[data-k]").forEach((b) => b.addEventListener("click", () => tipp(b.dataset.k)));
    el("tfZurueck").addEventListener("click", () => { const x = fahrt(); if (!x || !x.eintraege.length) return; const w = x.eintraege.pop(); x.frisch = false; merke(x); zahlen(TK.name(w.k) + " gelöscht"); });
    el("tfSchwer").addEventListener("click", () => { const x = fahrt(), l = x && x.eintraege[x.eintraege.length - 1]; if (!l || !TK.istFehler(l.k)) return; if (l.e) delete l.e; else l.e = true; merke(x); zahlen(); });
    el("tfEnde").addEventListener("click", () => { const x = fahrt(); if (!x) return; const j = Date.now(), g2 = TK.gefahren(x, j); /* Uhr unterwegs zurückgestellt: Ende nie vor Beginn plus gefahrener Zeit */ merke(Object.assign(x, { gefahren: g2, seit: null, zuletzt: j, ende: new Date(Math.max(j, new Date(x.beginn).getTime() + g2 * 1000 + 1000)).toISOString(), phase: "auswertung" })); stopp(); auswertung(); });
    zahlen(); uhr(); clearInterval(takt); takt = setInterval(uhr, 1000); wachHalten();
  }
  function tipp(k) {
    const j = Date.now(); if (letzterTipp.k === k && j - letzterTipp.t < 450) return; letzterTipp = { k, t: j }; // Doppeltipp auf holpriger Straße
    const o = fahrt(); if (!o || o.eintraege.length >= 300) return;
    o.eintraege.push({ s: TK.gefahren(o, j), k }); o.frisch = true; o.zuletzt = j;
    if (!merke(o)) { zahlen("Der Speicher im Handy ist voll"); return; }
    try { if (navigator.vibrate) navigator.vibrate(30); } catch (x) {}
    zahlen();
  }
  function zahlen(text) {
    const o = fahrt(); if (!o || ansicht !== "fahrt") return; const z = TK.zaehlen(o.eintraege), l = o.frisch && !text ? o.eintraege[o.eintraege.length - 1] : null;
    document.querySelectorAll("#tfVoll [data-k]").forEach((b) => { const k = b.dataset.k, n = z.je[k] || 0, i = b.querySelector(".tf-zahl2"); i.hidden = !n; i.textContent = n; i.classList.toggle("rot", o.eintraege.some((x) => x.k === k && x.e)); i.classList.toggle("gruen", k === "gut"); b.setAttribute("aria-label", TK.name(k) + (n ? ", " + n + " mal" : "")); });
    el("tfLetzt").innerHTML = text ? e(text) : l ? `<b>${TK.name(l.k)}</b>${TK.istFehler(l.k) ? `<small${l.e ? ' class="rot"' : ""}>${l.e ? "erheblich" : "leicht"}</small>` : ""}` : "Schild antippen, wenn etwas auffällt";
    el("tfZurueck").hidden = !l; const s = el("tfSchwer"); s.hidden = !l || !TK.istFehler(l.k); s.textContent = l && l.e ? "War leicht" : "War erheblich";
  }
  function uhr() {
    const u = el("tfUhr"), o = fahrt(); if (!u) { stopp(); return; }
    if (!o || o.phase !== "fahrt") { stopp(); if (o) TF.weiter(); else schliessen(); return; } // in einem zweiten Fenster beendet oder entschieden
    const j = Date.now(), s = TK.gefahren(o, j), voll2 = s >= o.soll.gesamt * 60;
    if (TK.ausfall(o, j)) { ausfallFragen(); return; }
    u.textContent = TK.uhr(s); const v = el("tfVon"), t = voll2 ? o.soll.gesamt + " Min. erreicht" : "von " + o.soll.gesamt + " Min.";
    if (v.textContent !== t) { v.textContent = t; v.classList.toggle("voll", voll2); }
    if (voll2 && !o.gemeldet) { o.gemeldet = true; o.zuletzt = j; merke(o); try { if (navigator.vibrate) navigator.vibrate([80, 80, 80]); } catch (x) {} } else if (j - o.zuletzt > 10000) { o.zuletzt = j; merke(o); }
  }

  /* ---------- Straße (Auswertung) ---------- */
  const strasseHTML = TK.strasse;
  const schwerText = (liste) => { const k = TK.schwerpunkt(liste); return k ? "Hier noch aufpassen: " + TK.name(k) : TK.zaehlen(liste).stop ? "Es gab einen Eingriff" : "Nichts Auffälliges eingetragen"; };
  const X_KNOPF = `<button type="button" class="tf-x" id="tfZu" aria-label="Schließen, später entscheiden"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6 18 18M18 6 6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>`;
  const kopfZurueck = (t) => `<header class="tf-titel"><h2>${t}</h2><button type="button" class="tf-textlink" id="tfZu">Zur Strecke</button></header>`;
  function auswertung() {
    const o = fahrt(); if (!o) { zu(); return; } stopp(); ansicht = "auswertung";
    const s = o.gefahren, fehlt = o.soll.gesamt * 60 - s, d = voll("tf-gruen", "Auswertung der Testfahrt");
    d.innerHTML = `<div class="tf-roll tf-aus"><div class="tf-bildteil"><header class="tf-titel"><div><h2>Deine Strecke</h2><span>${e(vorname(o.name))}, ${TK.minuten(s)}</span></div>${X_KNOPF}</header>${strasseHTML(o.eintraege, s)}</div>
      <div class="tf-textteil"><section class="tf-kasten"><b>${e(schwerText(o.eintraege))}</b><span>${e(TK.zahlenText(o.eintraege))}</span><button type="button" class="tf-textlink" id="tfStellen">Alle Stellen ansehen</button>${fehlt > 0 ? "" : `<button type="button" class="tf-textlink" id="tfWeiter">Doch noch weiterfahren</button>`}</section>
      ${fehlt > 0 ? `<section class="tf-kasten"><b>${Math.floor(s / 60)} von ${o.soll.gesamt} Minuten gefahren</b><span>Für „Prüfungsreif“ müsst ihr noch weiterfahren.</span><button type="button" class="tf-textlink" id="tfWeiter">Weiterfahren</button></section>` : ""}
      <p class="tf-hinweis" id="tfHinweis" role="status" hidden></p></div></div>
      <footer class="tf-fuss"><button type="button" class="tf-leer" id="tfRunde">Noch eine Runde</button><button type="button" class="tf-leer" id="tfReif">Prüfungsreif</button></footer>`;
    el("tfZu").addEventListener("click", schliessen); el("tfStellen").addEventListener("click", stellen);
    const w = el("tfWeiter"); if (w) w.addEventListener("click", weiterfahren);
    el("tfRunde").addEventListener("click", () => { if (fehlt > 0 || confirm("„Noch eine Runde“ speichern? Diese Fahrt kann danach nicht mehr „Prüfungsreif“ werden.")) fertig("runde"); });
    el("tfReif").addEventListener("click", () => { if (fehlt > 0) hinweis(`Für „Prüfungsreif“ fehlen noch ${TK.minuten(Math.ceil(fehlt / 60) * 60)}.`); else nachweis(); });
  }
  function weiterfahren() { const o = fahrt(); if (!o) return; const j = Date.now(); merke(Object.assign(o, { phase: "fahrt", seit: j, zuletzt: j, frisch: false, ende: null })); fahrtMalen(); }
  function schliessen() { const o = fahrt(); zu(); if (o && schueler(o.sid)) routeTestfahrt(o.sid); else routeDashboard(); }
  const stelle = (x) => `<span class="tf-mini">${TK.schild(x.k)}</span><span class="tf-stelle-t"><b>${TK.name(x.k)}${TK.istFehler(x.k) ? ", " + (x.e ? "erheblich" : "leicht") : ""}</b><span>in Minute ${Math.floor(x.s / 60) + 1}</span></span>`;
  const sichern = (o) => { const x = fahrt(); if (x && x.id === o.id && x.phase === "auswertung") merke(o); }; // in einem zweiten Fenster schon entschieden: nicht wieder anlegen
  function stellen() {
    const o = fahrt(); if (!o) { zu(); routeDashboard(); return; } if (o.phase === "fahrt") { fahrtMalen(); return; } ansicht = "stellen"; const d = voll("tf-gruen", "Alle Stellen");
    d.innerHTML = `<div class="tf-roll">${kopfZurueck("Alle Stellen")}
      ${o.eintraege.length ? o.eintraege.map((x, i) => `<section class="tf-kasten tf-stelle">${stelle(x)}<span class="tf-stelle-k">${TK.istFehler(x.k) ? `<button type="button" data-schwer="${i}">War ${x.e ? "leicht" : "erheblich"}</button>` : ""}<button type="button" data-weg="${i}" aria-label="${TK.name(x.k)} löschen">Löschen</button></span></section>`).join("") : `<section class="tf-kasten"><span>Nichts eingetragen.</span></section>`}
      <div class="tf-reihe"><button type="button" class="tf-leer" id="tfWeiter">Weiterfahren</button><button type="button" class="tf-leer rot" id="tfVerwerfen">Testfahrt verwerfen</button></div></div>`;
    const nochmal = () => { const y = d.querySelector(".tf-roll").scrollTop; stellen(); const r = ansicht === "stellen" && d.querySelector(".tf-roll"); if (r) r.scrollTop = y; };
    el("tfZu").addEventListener("click", auswertung); el("tfWeiter").addEventListener("click", weiterfahren);
    d.querySelectorAll("[data-schwer]").forEach((b) => b.addEventListener("click", () => { const x = o.eintraege[+b.dataset.schwer]; if (x.e) delete x.e; else x.e = true; sichern(o); nochmal(); }));
    d.querySelectorAll("[data-weg]").forEach((b) => b.addEventListener("click", () => { o.eintraege.splice(+b.dataset.weg, 1); sichern(o); nochmal(); }));
    el("tfVerwerfen").addEventListener("click", () => { if (!confirm("Diese Testfahrt wirklich verwerfen? Sie ist dann weg.")) return; weg(K_FAHRT); zu(); if (schueler(o.sid)) routeTestfahrt(o.sid); else routeDashboard(); });
  }

  /* ---------- Nachweis (prüfungsreif) ---------- */
  function pflichtText(o) { // Hilfe zum Haken: was im Ausbildungsplan steht
    const s = schueler(o.sid); try { return s && s.plan && s.plan.sonder ? "Im Ausbildungsplan: " + sonderDefFuer(s).map((d) => `${d.label.replace("fahrt", "")} ${sfCount(s.plan.sonder[d.key])} von ${d.soll}`).join(", ") : ""; } catch (x) { return ""; }
  }
  const gruenKopf = (name, kl, reif) => `<div class="tf-gross${reif ? "" : " runde"}"><b>${reif ? "Prüfungsreif" : "Noch eine Runde"}</b><span>${e(name)}, Klasse ${e(kl)}</span></div>`;
  const zeilen = (l) => `<section class="tf-kasten tf-daten">${l.filter((x) => x[1]).map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join("")}</section>`;
  const wann = (a, b) => `${tag(a)}, ${zeit(a)} bis ${zeit(b)} Uhr`;
  const ich = () => (prof() && String(prof().name || "").trim()) || "Fahrlehrer";
  function nachweis() {
    const o = fahrt(); if (!o) return; ansicht = "nachweis"; const z = TK.zaehlen(o.eintraege), d = voll("tf-hell", "Nachweis der Prüfungsreife"), achtung = [z.erheblich && (z.erheblich === 1 ? "einen erheblichen Fehler" : z.erheblich + " erhebliche Fehler"), z.stop && (z.stop === 1 ? "einen Eingriff" : z.stop + " Eingriffe")].filter(Boolean).join(" und ");
    d.innerHTML = `<div class="tf-roll">${kopfZurueck("Nachweis")}${gruenKopf(o.name, o.klasse, true)}
      ${achtung ? `<section class="tf-kasten tf-achtung"><b>In dieser Fahrt gab es ${achtung}.</b><span>Du entscheidest, ob ${e(vorname(o.name))} trotzdem bereit ist.</span></section>` : ""}
      ${zeilen([["Testfahrt", wann(o.beginn, o.ende)], ["Gefahren", TK.minuten(o.gefahren)], ["Ergebnis", e(TK.zahlenText(o.eintraege))], ["Fahrlehrer", e(ich())]])}
      <section class="tf-kasten"><label class="tf-haken"><input type="checkbox" id="tfFz"><span>Mindestens ${o.soll.fahrzeit} Minuten waren reine Fahrzeit, ohne Übungen im Stand</span></label>
      ${o.umschreiber ? "" : `<label class="tf-haken"><input type="checkbox" id="tfPf"><span>Überland, Autobahn und Nacht sind gefahren<small>${e(pflichtText(o))}</small></span></label>`}</section>
      ${[["Fahrlehrer", "L"], ["Schüler", "S"]].map(([n, k]) => `<section class="tf-kasten tf-sig"><div><b>Unterschrift ${n}</b><button type="button" data-leer="${k}" hidden>Nochmal</button></div><span class="tf-hier">Hier unterschreiben</span><canvas id="tfSig${k}" aria-label="Unterschrift ${n}, hier mit dem Finger unterschreiben"></canvas></section>`).join("")}
      <p class="tf-klein">Danach ist der Nachweis fest gespeichert. Er bleibt ${jahre()} und lässt sich nicht ändern oder löschen.</p><p class="tf-hinweis" id="tfHinweis" role="status" hidden></p></div>
      <footer class="tf-fuss"><button type="button" class="tf-voll" id="tfSpeichern">Speichern</button></footer>`;
    const [L, S] = ["L", "S"].map((k) => { const c = el("tfSig" + k), feld = c.closest(".tf-sig"), zeig = (da) => { feld.querySelector(".tf-hier").hidden = da; feld.querySelector("[data-leer]").hidden = !da; }; c.addEventListener("pointerdown", () => zeig(true)); feld.querySelector("[data-leer]").addEventListener("click", () => zeig(false)); return KompassUnterschrift(c); }); sig = [L, S];
    d.querySelectorAll("[data-leer]").forEach((b) => b.addEventListener("click", () => (b.dataset.leer === "L" ? L : S).leeren()));
    el("tfZu").addEventListener("click", nachweisZu);
    el("tfSpeichern").addEventListener("click", () => {
      const pf = el("tfPf"), a = { dauer_s: o.gefahren, soll: o.soll, fahrzeit_ok: el("tfFz").checked, fahrten: o.umschreiber ? "entfaellt" : pf.checked ? "ja" : null, sigL: L.hatInhalt(), sigS: S.hatInhalt() }, f = TK.fehlt(a);
      if (f.length) { hinweis("Es fehlt noch: " + f.join(", ")); return; }
      fertig("reif", { fahrzeit_ok: true, fahrten: a.fahrten, unterschrift_lehrer: L.jpeg(), unterschrift_schueler: S.jpeg() });
    });
  }
  function nachweisZu() { if (((sig && sig.some((x) => x.hatInhalt())) || document.querySelector("#tfVoll .tf-haken :checked")) && !confirm("Zurück zur Strecke? Haken und Unterschriften sind dann weg.")) return; auswertung(); }
  let speichert = false;
  async function fertig(ergebnis, mehr) {
    const o = fahrt(); if (!o || speichert) return; speichert = true;
    try {
      const p = Object.assign({ id: o.id, schueler_id: o.sid, klasse: o.klasse, beginn: o.beginn, ende: o.ende, dauer_s: o.gefahren, ergebnis, eintraege: o.eintraege.map((x) => Object.assign({ s: Math.min(x.s, o.gefahren), k: x.k }, x.e ? { e: true } : {})) }, mehr || {});
      const x = { p, name: o.name, lehrer: ich(), soll: o.soll }, q = offen().filter((y) => y.p.id !== o.id);
      if (!schreib(K_OFFEN, { liste: q.concat([x]) })) { // Handy voll: direkt senden, sonst bleibt alles offen
        const sb = supa(); let r = null; try { r = sb && (await sb.rpc("pruefungs_testfahrt_speichern", { p })); } catch (f) {}
        if (!r || r.error) { hinweis("Nicht gespeichert: Der Speicher im Handy ist voll und der Server ist nicht erreichbar."); return; }
        angekommen(x);
      }
      weg(K_FAHRT); zu();
      const s = schueler(o.sid), n = offen().length; if (s) routeTestfahrt(o.sid); else routeDashboard();
      await Promise.race([TF.senden(), new Promise((r) => setTimeout(r, 6000))]);
      const y = offen().find((a) => a.p.id === o.id);
      toast(!n || !y ? (ergebnis === "reif" ? "Nachweis gespeichert" : "Testfahrt gespeichert") : y.fehler ? "Der Server hat die Testfahrt nicht angenommen." : "Im Handy gespeichert. Wird übertragen, sobald Internet da ist.");
    } finally { speichert = false; }
  }

  /* ---------- Gespeicherte Fahrt ansehen ---------- */
  const BILD = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
  function leitungHTML(f) {
    const l = leitung(f); if (!l) return "";
    return `<section class="tf-kasten${l.art === "weg" ? " tf-achtung" : ""}"><b>${e(l.text)}</b>${[l.grund && "Grund: " + l.grund, standVom(f)].filter(Boolean).map((z) => `<span>${e(z)}</span>`).join("")}</section>`;
  }
  TF.ansehen = (id) => {
    $("#tbTitle").textContent = "Testfahrt ansehen"; setFab(false); view.scrollTop = 0; const f = agg() ? null : finde(id);
    if (!f) { view.innerHTML = `<div class="view-inner tf-seite"><section class="tf-kasten"><span>Diese Testfahrt gibt es nicht mehr.</span></section></div>`; return; }
    const reif = f.ergebnis === "reif", meins = f.fahrlehrer_id === uid();
    // Zählt die Fahrt nicht mehr (zurückgezogen, neuere Fahrt), steht das über dem grünen Schild
    const lt = leitung(f), vor = !!lt && ["weg", "alt"].includes(lt.art), kasten = `<div id="tfLeitung" data-tf="${e(f.id)}">${leitungHTML(f)}</div>`;
    view.innerHTML = `<div class="view-inner tf-seite fade-up">${vor ? kasten : ""}${gruenKopf(f.schueler_name, f.klasse, reif)}
      ${f.wartet ? `<section class="tf-kasten tf-achtung"><b>${f.fehler ? "Nicht gespeichert" : "Noch nicht übertragen"}</b><span>${f.fehler ? e(f.fehler) : "Das passiert von selbst, sobald Internet da ist."}</span><button type="button" class="tf-textlink" id="tfNochmal">Jetzt senden</button></section>` : ""}
      ${vor ? "" : kasten}
      ${zeilen([["Testfahrt", wann(f.beginn, f.ende)], ["Gefahren", TK.minuten(f.dauer_s)], ["Ergebnis", e(TK.zahlenText(f.eintraege))], ["Fahrlehrer", e(f.fahrlehrer_name)], reif ? ["Vom Fahrlehrer bestätigt", `Mindestens ${Number(f.fahrzeit_min) || 0} Minuten reine Fahrzeit${f.fahrten === "ja" ? "; Überland, Autobahn und Nacht gefahren" : ""}`] : ["", ""]])}
      ${reif ? `<section class="tf-kasten tf-sigbild" id="tfBilder"><span>Unterschriften laden</span></section>` : ""}
      <section class="tf-kasten tf-gruenbild">${strasseHTML(f.eintraege, f.dauer_s)}</section>
      ${(f.eintraege || []).length ? `<section class="tf-kasten">${f.eintraege.map((x) => `<div class="tf-stelle nurlesen">${stelle({ k: x.k, e: x.e, s: Number(x.s) || 0 })}</div>`).join("")}</section>` : ""}
      ${reif && !f.wartet ? `<p class="tf-klein">Fest gespeichert. Der Nachweis bleibt ${jahre()}.</p>` : (f.wartet && f.fehler) || (!f.wartet && !reif && meins) ? `<button type="button" class="tf-leer rot" id="tfLoeschen">Testfahrt löschen</button>` : ""}</div>`;
    const n = el("tfNochmal"); if (n) n.addEventListener("click", async () => { n.disabled = true; await TF.senden(true); const g2 = offen().find((x) => x.p.id === id); toast(!g2 ? "Gespeichert" : g2.fehler ? "Der Server hat wieder abgelehnt." : "Gerade keine Verbindung."); if (n.isConnected) TF.ansehen(id); });
    const l = el("tfLoeschen"); if (l) l.addEventListener("click", () => loeschen(f));
    if (reif) bilder(f);
  };
  async function bilder(f) {
    let a = f.unterschrift_lehrer, b = f.unterschrift_schueler;
    if (!a) { try { const r = await supa().from("pruefungs_testfahrten").select("unterschrift_lehrer,unterschrift_schueler").eq("id", f.id).maybeSingle(); if (r.data) { a = r.data.unterschrift_lehrer; b = r.data.unterschrift_schueler; } } catch (x) {} }
    const k = el("tfBilder"); if (!k) return;
    k.innerHTML = BILD.test(a || "") && BILD.test(b || "") ? `<div><img src="${a}" alt="Unterschrift Fahrlehrer"><span>${e(f.fahrlehrer_name)}, Fahrlehrer</span></div><div><img src="${b}" alt="Unterschrift Schüler"><span>${e(f.schueler_name)}</span></div>` : `<span>Die Unterschriften lassen sich nur mit Internet zeigen.</span>`;
  }
  async function loeschen(f) {
    if (!confirm(f.ergebnis === "reif" ? "Dieser Nachweis ist nicht beim Server angekommen. Wirklich löschen? Er ist dann endgültig weg." : "Diese Testfahrt endgültig löschen?")) return;
    if (f.wartet) { const l = offen().filter((x) => x.p.id !== f.id); if (l.length) schreib(K_OFFEN, { liste: l }); else weg(K_OFFEN); }
    else {
      let r = null; try { r = await supa().rpc("pruefungs_testfahrt_loeschen", { p_id: f.id }); } catch (x) {}
      if (!r || r.error) { toast(r && TK.abgelehnt(r.error) ? r.error.message : "Löschen geht nur mit Internet."); return; }
      stand().je[f.schueler_id] = (stand().je[f.schueler_id] || []).filter((x) => x.id !== f.id); standMerken();
    }
    toast("Gelöscht"); if (!schueler(f.schueler_id)) routeDashboard(); else if (_navStack.length > 1 && _navStack[_navStack.length - 2].name === "routeTestfahrt") navZurueck(); else routeTestfahrt(f.schueler_id);
  }

  /* ---------- Zurück-Taste (true = erledigt) ---------- */
  TF.zurueck = () => {
    if (!TF.offen()) return false;
    if (ansicht === "fahrt") zahlen("Zum Beenden unten tippen"); else if (ansicht === "stellen") auswertung(); else if (ansicht === "nachweis") nachweisZu(); else if (ansicht === "auswertung") schliessen();
    return true; // Frage nach dem Ausfall: muss beantwortet werden
  };

  /* ---------- Aussehen ---------- */
  const css = document.createElement("style"); css.id = "tf-css"; css.textContent = `
.tf-seite,.tf-seite *:not(svg):not(svg *),#tfVoll,#tfVoll *:not(svg):not(svg *),.tf-karte,.tf-karte *:not(svg):not(svg *){font-family:"Manrope",system-ui,sans-serif !important;}
.tf-seite .tf-ort,#tfVoll .tf-ort,#tfVoll .tf-ort *,#tfVoll .tf-tafel,.tf-gross,.tf-gross *,.tf-zahl{font-family:"Barlow","Manrope",system-ui,sans-serif !important;font-weight:700;}
.tf-zahl3{font-family:"Manrope",system-ui,sans-serif;font-weight:800;}
.tf-karte{display:flex;align-items:center;gap:12px;width:100%;min-height:64px;margin-top:12px;padding:8px 14px;text-align:left;background:var(--surface);color:var(--txt);border:1px solid var(--line);border-radius:14px;}
.tf-karte-bild{flex:0 0 42px;height:42px;}.tf-karte-bild svg,.tf-mini svg{width:100%;height:100%;display:block;}
.tf-karte-t{min-width:0;}.tf-karte-t b{display:block;font-size:15.5px;font-weight:800;}.tf-karte-t span{display:block;font-size:13.5px;color:var(--muted);}
.tf-seite{--tf-k:#fff;--tf-r:#CDCDD5;--tf-t:#24242A;--tf-t2:#5A5A65;--tf-g:#2F6B47;--tf-rot:#A3161B;display:flex;flex-direction:column;gap:12px;color:var(--tf-t);}
body:not(.light) .tf-seite{--tf-k:var(--surface);--tf-r:var(--line);--tf-t:var(--txt);--tf-t2:#b2bac7;--tf-g:#7fcf9a;--tf-rot:#f6a79f;}
#tfVoll{--tf-k:#fff;--tf-r:#CDCDD5;--tf-t:#24242A;--tf-t2:#5A5A65;--tf-g:#2F6B47;--tf-rot:#A3161B;position:fixed;inset:0;z-index:50;display:flex;flex-direction:column;color:var(--tf-t);overflow:hidden;-webkit-user-select:none;user-select:none;}
#tfVoll[hidden]{display:none;}#tfVoll:focus{outline:none;}#tfVoll button,.tf-seite button{color:inherit;cursor:pointer;}
#tfVoll.tf-dunkel{background:#3A4048;color:#fff;}#tfVoll.tf-gruen{background:#CFE3D1;}#tfVoll.tf-hell{background:#F1F1F4;}
.tf-name{font-size:25px;font-weight:800;letter-spacing:-.01em;margin:4px 0 0;overflow-wrap:anywhere;}
.tf-kasten{background:var(--tf-k);border:1px solid var(--tf-r);border-radius:16px;padding:14px 16px;font-size:16px;line-height:1.45;color:var(--tf-t);}
.tf-kasten>b,.tf-kasten>span{display:block;overflow-wrap:anywhere;}.tf-kasten b{font-weight:800;}
#tfLeitung:empty{display:none;}.tf-liste{padding:2px 16px;}.tf-liste button{display:flex;align-items:center;gap:12px;width:100%;min-height:62px;padding:10px 0;background:none;border:0;text-align:left;font-size:15px;}
.tf-liste button+button{border-top:1px solid var(--tf-r);}.tf-liste button>span:first-child{flex:1;min-width:0;}.tf-liste b,.tf-liste button>span:first-child>span{display:block;}.tf-liste button>span:first-child>span{font-size:14px;color:var(--tf-t2);}
.tf-seite .tf-wartet{color:var(--tf-rot) !important;}.tf-link,.tf-textlink{color:var(--tf-g) !important;font-weight:800;}
.tf-textlink{display:block;min-height:44px;margin:0 0 -10px;padding:0;background:none;border:0;font-size:16px;text-align:left;}
body:has(.tf-start) #view{background:#DDEBDD;}body:not(.light):has(.tf-start) #view{background:#1E2B23;}
#view .tf-seite:has(.tf-start){min-height:100%;padding-bottom:0;box-sizing:border-box;}.tf-start{flex:1 0 auto;display:flex;flex-direction:column;margin-top:10px;text-align:center;}.tf-start .tf-ort{flex:0 0 auto;}.tf-start svg{display:block;width:100%;flex:1 0 190px;height:190px;}
.tf-ort{display:block;width:min(100%,312px);min-height:78px;margin:0 auto;padding:8px 14px;background:#FFD100;color:#111 !important;border:3px solid #111;border-radius:12px;outline:3px solid #FFD100;font-size:27px;line-height:1.1;}
.tf-karte:focus-visible,.tf-seite button:focus-visible,#tfVoll button:focus-visible{outline:3px solid #0B57A4;outline-offset:2px;}#tfVoll.tf-dunkel button:focus-visible{outline-color:#FFD100;}
/* Schilderwald */
.tf-fahrt{background-image:linear-gradient(#fff,#fff),linear-gradient(#fff,#fff) !important;background-size:3px 100%,3px 100% !important;background-position:6px 0,calc(100% - 6px) 0 !important;background-repeat:no-repeat !important;}
.tf-kopf{display:flex;gap:12px;padding:calc(12px + env(safe-area-inset-top)) 20px 6px;}.tf-kopf>div:first-child{flex:1;min-width:0;}.tf-kopf b{display:block;font-size:20px;font-weight:800;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}.tf-kopf span{font-size:14px;}
.tf-uhr{text-align:right;}.tf-uhr b{font-size:28px;line-height:1.05;font-variant-numeric:tabular-nums;}.tf-uhr .voll{color:#8BE3AE;font-weight:800;}
.tf-wald{flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:repeat(4,minmax(0,1fr));gap:4px 8px;padding:4px 18px;}
.tf-schild{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:0;min-width:0;padding:0;background:none;border:0;border-radius:14px;touch-action:manipulation;}
.tf-schild:last-child{grid-column:1/-1;justify-self:center;width:50%;}.tf-schild:active{background:rgba(255,255,255,.16);}
.tf-bild{position:relative;flex:0 1 96px;min-height:0;aspect-ratio:1;display:block;}.tf-bild svg{display:block;width:100%;height:100%;}
.tf-tafel{flex:0 0 auto;min-width:min(142px,100%);padding:3px 8px;background:#fff;color:#111;border-radius:6px;font-size:19px;line-height:1.2;text-align:center;}
.tf-zahl2{position:absolute;top:-2px;right:-14px;min-width:30px;height:30px;padding:0 7px;display:flex;align-items:center;justify-content:center;border-radius:15px;border:3px solid #fff;background:#F2B632;color:#24242A;font-size:16px;font-weight:800;font-style:normal;}
.tf-zahl2[hidden]{display:none;}.tf-zahl2.rot{background:#C4161C;color:#fff;}.tf-zahl2.gruen{background:#5BD18E;color:#0E2A1B;}
.tf-unten{padding:6px 18px calc(14px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:12px;}
.tf-leiste{display:flex;align-items:center;gap:4px;min-height:54px;padding:0 6px 0 14px;background:#fff;color:#24242A;border-radius:14px;}
.tf-letzt{flex:1;min-width:0;font-size:15px;font-weight:600;line-height:1.2;}.tf-letzt b{font-weight:800;}.tf-letzt small{display:block;font-size:14px;font-weight:700;color:#4A4A55;}.tf-letzt small.rot{color:#A3161B;}
.tf-leiste button{flex:0 0 auto;min-height:48px;padding:0 9px;background:none;border:0;font-size:15px;font-weight:800;color:#2F6B47 !important;white-space:nowrap;}.tf-leiste button.rot{color:#A3161B !important;}.tf-leiste button[hidden]{display:none;}
.tf-unten .tf-ort{width:min(calc(100% - 6px),312px);min-height:58px;font-size:22px;}
.tf-ortsende{background:linear-gradient(to top right,#FFD100 calc(50% - 3px),#E38C1B calc(50% - 3px),#E38C1B calc(50% + 3px),#FFD100 calc(50% + 3px));}
.tf-frage{align-items:center;justify-content:center;padding:20px;}.tf-frage-k{width:100%;max-width:380px;display:flex;flex-direction:column;gap:12px;font-size:18px;}.tf-frage-k b{font-size:22px;font-weight:800;}
/* Auswertung, Stellen, Nachweis */
.tf-roll{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;gap:12px;padding:calc(12px + env(safe-area-inset-top)) 16px 16px;}.tf-roll>*{flex:0 0 auto;width:100%;max-width:560px;margin-left:auto;margin-right:auto;}
.tf-titel{display:flex;align-items:flex-start;gap:10px;}.tf-titel>:first-child{flex:1;min-width:0;}.tf-titel h2{margin:0;font-size:23px;font-weight:800;letter-spacing:-.01em;line-height:1.3;}.tf-titel span{font-size:15px;}
.tf-x{flex:0 0 44px;width:44px;height:44px;padding:11px;border-radius:22px;background:#fff;color:#24242A;border:1px solid #CDCDD5;}.tf-x svg{display:block;width:100%;height:100%;}
.tf-strasse{display:block;width:100%;height:auto;max-height:max(250px,calc(100dvh - 370px));}.tf-weitere{margin:4px 0 0;text-align:center;font-size:14px;font-weight:700;}
.tf-textteil{display:flex;flex-direction:column;gap:12px;}
.tf-hinweis{margin:0;padding:12px 14px;border-radius:12px;background:#FFF0CC;color:#5C3A00;font-size:15px;font-weight:700;}.tf-hinweis[hidden]{display:none;}
.tf-fuss{display:flex;gap:10px;padding:10px 16px calc(14px + env(safe-area-inset-bottom));justify-content:center;}.tf-fuss button{flex:1;max-width:275px;}
.tf-voll,.tf-leer{min-height:56px;padding:0 12px;border-radius:14px;font-size:17px;font-weight:800;}.tf-fuss .tf-voll{max-width:560px;}
.tf-voll{background:#24242A;color:#fff !important;border:1.5px solid #24242A;}.tf-dunkel .tf-voll{background:#fff;color:#24242A !important;border-color:#fff;}
.tf-leer{background:var(--tf-k);border:1.5px solid var(--tf-t);}.tf-leer.rot{color:var(--tf-rot) !important;border-color:var(--tf-rot);}.tf-dunkel .tf-leer{background:transparent;border-color:#fff;}
.tf-reihe{display:flex;flex-wrap:wrap;gap:10px;}.tf-reihe button{flex:1 1 150px;}
.tf-stelle{display:flex;align-items:center;flex-wrap:wrap;gap:4px 12px;padding:10px 14px;}.tf-stelle.nurlesen{padding:7px 0;}.tf-mini{flex:0 0 38px;height:38px;}.tf-stelle-t{flex:1 1 130px;min-width:0;}.tf-stelle-t b,.tf-stelle-t span{display:block;font-size:15.5px;line-height:1.3;}.tf-stelle-t span{font-size:14px;color:var(--tf-t2);}
.tf-stelle-k{display:flex;gap:4px;margin-left:auto;}.tf-stelle-k button{min-height:44px;padding:0 8px;background:none;border:0;font-size:14.5px;font-weight:800;color:var(--tf-g) !important;}.tf-stelle-k [data-weg]{color:var(--tf-rot) !important;}
.tf-gross{padding:20px 22px;background:#1E7A45;color:#fff;border-radius:12px;border:3px solid #1E7A45;box-shadow:inset 0 0 0 2px #fff;}.tf-gross b{display:block;font-size:30px;line-height:1.1;}.tf-gross span{font-size:18px;overflow-wrap:anywhere;}.tf-gross.runde{background:#0B57A4;border-color:#0B57A4;}
.tf-daten{padding:4px 16px;}.tf-daten>div{padding:9px 0;}.tf-daten>div+div{border-top:1px solid var(--tf-r);}.tf-daten span{display:block;font-size:14px;color:var(--tf-t2);}.tf-daten b{font-size:16px;font-weight:700;overflow-wrap:anywhere;}
.tf-achtung{border-color:#E0A73E;background:#FFF6E0;color:#4A3000;}.tf-karte.tf-achtung .tf-karte-t span{color:#4A3000;}.tf-achtung .tf-textlink{color:#2F6B47 !important;}
.tf-haken{display:flex;align-items:center;gap:12px;min-height:52px;font-size:15.5px;font-weight:600;line-height:1.35;}.tf-haken input{flex:0 0 26px;width:26px;height:26px;margin:0;accent-color:#2F6B47;}.tf-haken small{display:block;font-size:13px;color:var(--tf-t2);}
.tf-sig{padding:8px 16px 14px;}.tf-sig>div{display:flex;align-items:center;justify-content:space-between;min-height:44px;}.tf-sig button{min-width:44px;min-height:44px;background:none;border:0;font-size:15px;font-weight:800;color:var(--tf-g) !important;}
.tf-sig{position:relative;}.tf-sig canvas{position:relative;display:block;width:100%;height:130px;border-bottom:2px solid #8a8a95;}.tf-hier{position:absolute;left:16px;bottom:24px;font-size:16px;color:var(--tf-t2);pointer-events:none;}.tf-hier[hidden],.tf-sig [data-leer][hidden]{display:none;}
.tf-klein{margin:0;font-size:14px;line-height:1.45;color:var(--tf-t2);}.tf-gruenbild{background:#CFE3D1;color:#24242A;}.tf-gruenbild .tf-strasse{max-height:440px;}
.tf-sigbild{display:flex;gap:14px;}.tf-sigbild>div{flex:1;min-width:0;}.tf-sigbild img{display:block;width:100%;height:auto;background:#fff;border-radius:6px;}.tf-sigbild div span{font-size:13px;}
@media (max-width:374px){.tf-fuss .tf-leer{font-size:15.5px;padding:0 6px;}.tf-leiste{padding:0 2px 0 12px;gap:0;}.tf-leiste button{padding:0 7px;}}
@media (max-width:349px){.tf-letzt{font-size:13px;}.tf-leiste{padding-left:9px;}.tf-leiste button{font-size:13.5px;padding:0 5px;}}
@media (min-width:600px) and (min-height:700px){.tf-wald{width:100%;max-width:640px;margin:0 auto;}.tf-bild{flex-basis:150px;}.tf-tafel{min-width:200px;font-size:24px;}.tf-unten{width:100%;max-width:640px;margin:0 auto;}}
/* Quer */
@media (orientation:landscape) and (max-height:560px){
  .tf-fahrt .tf-kopf{padding-top:calc(6px + env(safe-area-inset-top));padding-bottom:0;}.tf-uhr b{font-size:22px;}
  .tf-wald{grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));gap:2px 6px;}.tf-schild:last-child{grid-column:auto;width:100%;}.tf-tafel{min-width:min(120px,100%);padding:1px 6px;font-size:17px;}
  .tf-unten{flex-direction:row;align-items:center;padding-top:4px;padding-bottom:calc(8px + env(safe-area-inset-bottom));}.tf-leiste{flex:1;}.tf-unten .tf-ort{width:220px;margin:0 3px;font-size:19px;min-height:52px;}
  .tf-aus{flex-direction:row;}.tf-aus>*{flex:1 1 0;width:auto;margin:0;max-width:none;}.tf-aus .tf-strasse{max-height:calc(100dvh - 168px);}
}`;
  document.head.appendChild(css);
})();
