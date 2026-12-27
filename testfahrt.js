/* Prüfungstestfahrt, Teil 1 (🗣 Serband 24.12.2026: „Ja, Schilderwald während der Fahrt und Straße für die Auswertung“, „Ja, Teil 1 bauen“).
   Ablauf: Schülerakte › Prüfungstestfahrt › Fahrt (Schild antippen = Stelle, Zeichen antippen = Bewertung dazu) › Pause › Straße (Auswertung) › der Fahrlehrer entscheidet:
   „Noch eine Runde“ oder „Prüfungsreif“ mit Nachweis und zwei Unterschriften. Die App rechnet nie selbst ein Ergebnis aus.
   - Sichtbar nur, wenn der Server es erlaubt (pruefungs_testfahrt_stand: vorerst nur Super-Admin). Fehlt die Funktion, bleibt alles unsichtbar.
   - Läuft ohne Internet: Fahrt und fertige Ergebnisse liegen im Handy, bis der Server sie bestätigt.
   - Orte (Teil A2) nur, wenn der Server sie kann (ort_tage) und der Fahrlehrer „Orte merken“ für diese Fahrt einschaltet. Zum Server gehen nur die Orte der Stellen, getrennt vom Nachweis.
     Die gefahrene Linie bleibt im Handy und ist nach der Entscheidung weg. Rechnen: testfahrt-gps-kern.js, GPS und Speicher der Linie: testfahrt-gps.js.
   - Fehlerpunkte, Korrekturzüge und eigene Schnelltasten (Teil A3) nur, wenn der Server sie kann (punkte). Was schon in einer Fahrt steht, bleibt immer lesbar. Texte und Listen: testfahrt-katalog.js.
   - Datenbank: supabase/migrations/20261224_t1_01_pruefungstestfahrt.sql, Stellen 20261225_t4_01, Orte 20261225_t5_01, Fehlerpunkte 20261225_t6_01. Rechnen und Schilder: testfahrt-kern.js.
   Nicht zu verwechseln mit der B197-Testfahrt. */
(function () {
  "use strict";
  if (typeof TK === "undefined" || !TK.zuAlt) return; // auch mit einem älteren Rechenkern aus dem Zwischenspeicher lieber gar nichts als eine halbe Fahrt; nach dem nächsten Öffnen ist alles da
  const TF = (window.TF = {});
  const K_FAHRT = "kompass-testfahrt-v1", K_OFFEN = "kompass-testfahrt-offen-v1", K_LISTE = "kompass-testfahrt-liste-v1", K_ORTE = "kompass-testfahrt-orte-v1", K_TASTEN = "kompass-testfahrt-tasten-v1";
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
  // Fehlen die GPS-Dateien (alter Zwischenspeicher), läuft alles wie ohne Orte
  const hatGps = typeof TG !== "undefined" && !!TG.geraet, nichts = () => Promise.resolve();
  const geraet = hatGps ? TG.geraet : { start() {}, stopp() {}, stufe: () => "kein", marke: () => null, laden: () => Promise.resolve([]), leeren: nichts, raeumen: nichts };
  const zeit = (iso) => { const d = new Date(iso); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };

  let speichert = false; // eine Entscheidung wird gerade gespeichert: Niemand sonst schreibt in die Fahrt

  /* ---------- Speicher im Handy (gehört immer einem Konto) ---------- */
  function lies(k) { try { const o = JSON.parse(localStorage.getItem(k) || "null"); return o && o.uid && o.uid === uid() ? o : null; } catch (x) { return null; } }
  function schreib(k, o) { try { localStorage.setItem(k, JSON.stringify(Object.assign({ uid: uid() }, o))); return true; } catch (x) { return false; } }
  const weg = (k) => { try { localStorage.removeItem(k); } catch (x) {} };
  const fahrt = () => { const o = lies(K_FAHRT); if (o && !Array.isArray(o.eintraege)) o.eintraege = []; return o; }, offen = () => (lies(K_OFFEN) || { liste: [] }).liste || [];
  // Handy voll: erst die nur zwischengespeicherte Liste opfern (sie kommt wieder vom Server), dann noch einmal
  const merke = (o) => schreib(K_FAHRT, o) || (weg(K_LISTE), schreib(K_FAHRT, o));
  TF.laeuft = (sid) => { const o = fahrt(); return !!o && (!sid || o.sid === sid); };
  // Abmelden: was noch nicht beim Server ist, ginge verloren
  TF.vergessen = () => { stopp(); zu(); const l = orteOffen().filter((x) => x.weg); [K_FAHRT, K_OFFEN, K_LISTE, K_ORTE].forEach(weg); if (l.length) orteSchreiben(l); /* zugesagtes Löschen holt die nächste Anmeldung nach; darin steht nur die Kennung der Fahrt */ st = null; linieWeg(); if (window.TLS) TLS.vergessen(); };
  TF.vorAbmelden = async (ms) => {
    if (offen().length || orteOffen().length) { try { await Promise.race([TF.senden(true), new Promise((r) => setTimeout(r, ms == null ? 4000 : ms))]); } catch (x) {} }
    return !!(offen().length || fahrt()); // nach wartenden Orten wird nicht gefragt
  };

  /* ---------- Orte im Handy: Warteschlange getrennt vom Nachweis, dazu das Wegräumen von Resten ---------- */
  const orteOffen = () => (lies(K_ORTE) || { liste: [] }).liste || [], orteSchreiben = (l) => (l.length ? schreib(K_ORTE, { liste: l }) : (weg(K_ORTE), true));
  // Ein Eintrag hat entweder „orte“ (noch zu senden) oder „weg“ (Löschwunsch: bleibt, bis der Server das Löschen bestätigt hat)
  const orteRaus = (id, art) => { const l = orteOffen(), passt = (x) => x.id === id && (art === undefined || !!x.weg === art); if (l.some(passt)) orteSchreiben(l.filter((x) => !passt(x))); };
  const ortAn = () => hatGps && stand().ortTage > 0;
  // Frist in Tagen, nur vom Server. Noch nie gehört (null): vorsichtshalber so kurz wie bei der Linie
  const ortFrist = () => { const t = stand().ortTage; return t == null ? TG.LINIE_TAGE : t; };
  let linieDa = null; // geladene Linie: { id, punkte, stuecke }
  const linieWeg = () => { linieDa = null; return geraet.leeren(); };
  const roh = (k) => { try { const o = JSON.parse(localStorage.getItem(k) || "null"); return o && typeof o === "object" ? o : null; } catch (x) { return null; } };
  // Beim Laden der Datei und bei jeder Rückkehr, auch ohne Anmeldung: Es bleibt nur die Linie der Fahrt, die noch nicht entschieden und höchstens 7 Tage alt ist
  function reste() {
    if (!hatGps) return; const o = roh(K_FAHRT);
    if (o && o.gps === true && o.id && !TG.abgelaufen(o.zuletzt, TG.LINIE_TAGE, Date.now())) geraet.raeumen(o.id, Date.now() - TG.LINIE_TAGE * 864e5); else linieWeg(); // nach „Doch noch weiterfahren“ gehen alte Abschnitte trotzdem nach 7 Tagen
  }
  // Sobald das Konto bekannt ist: Orte eines anderen Kontos und Orte nach Ablauf der Frist
  function orteAufraeumen() {
    const u = uid(); if (!hatGps || !u || speichert) return; const o = roh(K_FAHRT), q = roh(K_ORTE), hat = !!o && Array.isArray(o.eintraege) && o.eintraege.some((x) => x && x.g);
    if (o && o.uid !== u) linieWeg();
    if (hat && (o.uid !== u || TG.abgelaufen(o.zuletzt, ortFrist(), Date.now()))) { try { localStorage.setItem(K_FAHRT, JSON.stringify(Object.assign({}, o, { eintraege: TG.ohneOrte(o.eintraege) }))); } catch (x) {} }
    if (q && q.uid !== u) weg(K_ORTE);
    else if (q) { const l = orteOffen(), gilt = l.filter((x) => (x.weg ? !TK.zuAlt(x.ende) : !TG.abgelaufen(x.ende, ortFrist(), Date.now()))); if (gilt.length < l.length) orteSchreiben(gilt); }
  }

  /* ---------- Stand vom Server: darf ich, welche Dauer gilt, welche Fahrten gibt es ---------- */
  let st = null; // { an, regeln, je: { sid: [Fahrten] }, zeit, ortTage (null = noch nie vom Server gehört), punkte (0 = der Server kennt keine Fehlerpunkte) }
  const stand = () => { if (!st || st.uid !== uid()) st = Object.assign({ an: false, regeln: null, je: {}, zeit: 0, ortTage: null, punkte: 0 }, lies(K_LISTE) || {}, { uid: uid(), zeit: 0 }); return st; };
  function standMerken() { // höchstens 60 Schüler, neueste zuerst; voll: lieber keinen als einen alten Stand
    const s = stand(), k = Object.keys(s.je); while (k.length > 60) delete s.je[k.shift()];
    if (!schreib(K_LISTE, { an: s.an, regeln: s.regeln, jahre: s.jahre, ortTage: s.ortTage, punkte: s.punkte, fuerAlle: s.fuerAlle, je: s.je })) weg(K_LISTE);
  }
  TF.an = () => !!(uid() && prof() && !agg() && stand().an);
  // Ändern (Haken, Zähler, „Was war es?“, eigene Tasten) nur, wenn Server und beide Dateien es können. Zeigen hängt nie daran.
  const a3 = () => !!(TK.punktFeld && TK.zuegeText) && stand().punkte > 0;
  const punkteZeile = (x) => (TK.punktFeld ? TK.punkteSatz(x) : Array.isArray(x.f) && x.f.length ? "Einzelne Punkte gerade nicht geladen" : ""); // Katalog-Datei fehlt: sagen statt verschweigen
  // Rechenkern noch alt, in der Fahrt stehen aber schon neuere Angaben: Er würde sie beim Senden still streichen. Dann erst neu laden, vorher nichts entscheiden
  const NEU_LADEN = "Bitte die App schließen und neu öffnen. Deine Angaben bleiben im Handy.";
  const kernZuAlt = (o) => !TK.zuegeText && o.eintraege.some((x) => x && (x.f || x.kz != null || (x.k === "ort" && !TK.ORTE.some((y) => y.o === x.o))));
  const zuegeZeile = (x) => (TK.zuegeText ? TK.zuegeText(x) : "");
  let standLaedt = null;
  TF.standLaden = (sofort) => {
    const s = stand(), sb = supa(), u = uid(); orteAufraeumen();
    if (!u || !sb || agg()) return Promise.resolve(false);
    if (!sofort && Date.now() - s.zeit < 300000) return Promise.resolve(true);
    if (standLaedt) return standLaedt;
    const lauf = (async () => {
      try {
        const r = await sb.rpc("pruefungs_testfahrt_stand");
        if (uid() !== u) return false;
        if (r.error) { if (["PGRST202", "42883"].includes(String(r.error.code))) { s.an = false; s.ortTage = s.punkte = 0; s.zeit = Date.now(); standMerken(); } return false; }
        s.an = !!(r.data && r.data.an); s.regeln = (r.data && r.data.regeln) || null; s.jahre = (r.data && Number(r.data.jahre)) || 0;
        s.ortTage = Math.max(0, (r.data && Number(r.data.ort_tage)) || 0); s.punkte = Math.max(0, (r.data && Number(r.data.punkte)) || 0); s.fuerAlle = !!(r.data && r.data.fuer_alle); s.zeit = Date.now(); standMerken(); orteAufraeumen(); return true;
      } catch (x) { return false; }
    })();
    standLaedt = lauf; return lauf.then((r) => { if (standLaedt === lauf) standLaedt = null; return r; });
  };
  const veraltet = new Set(); // Schüler, deren letztes Laden scheiterte: Dann steht dabei, von wann der Stand der Leitung ist
  const nichtNeu = new Set(); // Schüler, deren Fahrten zuletzt gar nicht kamen (für den Lernstand)
  TF.nichtNeu = (sid) => nichtNeu.has(sid);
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
        delete s.je[sid]; s.je[sid] = neu; standMerken(); nichtNeu.delete(sid); ok = da || !!fehlt;
        if (ok) veraltet.delete(sid); else veraltet.add(sid); return true;
      }
    } catch (x) {}
    if (uid() === u) { veraltet.add(sid); nichtNeu.add(sid); } return false;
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
    return wartet.map((x) => Object.assign(alsZeile(x), { wartet: true, fehler: x.klaert && TK.zuAlt(x.p.beginn) ? ZU_ALT : x.fehler || "" }))
      .concat(da).sort((a, b) => String(b.beginn).localeCompare(String(a.beginn)));
  }
  TF.fahrten = (sid) => fahrten(sid).slice(); // für den Lernstand: nur lesen
  const finde = (id) => { for (const sid of new Set(Object.keys(stand().je).concat(offen().map((x) => x.p.schueler_id)))) { const f = fahrten(sid).find((x) => x.id === id); if (f) return f; } return null; };

  /* ---------- Senden: erst im Handy, dann zum Server; dort zählt die Kennung nur einmal ---------- */
  const ZU_ALT = `Die Fahrt ist älter als ${TK.ALTER_TAGE} Tage. Der Server nimmt sie nicht mehr an.`;
  let sendet = null;
  TF.senden = (allesNochmal) => nachweiseSenden(allesNochmal).then(async (neu) => { await orteSenden(); return neu; }); // erst die Nachweise, dann ihre Orte
  function nachweiseSenden(allesNochmal) {
    if (sendet) return allesNochmal ? sendet.then(() => nachweiseSenden(true)) : sendet;
    const sb = supa(), u = uid(); if (!sb || !u || !offen().length) return Promise.resolve(false);
    const lauf = (async () => {
      let neu = false; const dran = new Set();
      for (;;) { // jede einmal; auch eine, die während des Sendens dazukommt
        const x = offen().find((y) => !dran.has(y.p.id) && (!y.fehler || (y.klaert && !TK.zuAlt(y.p.beginn)) || allesNochmal)); if (!x) break; dran.add(x.p.id);
        let r; try { r = await sb.rpc("pruefungs_testfahrt_speichern", { p: x.p }); } catch (f) { break; }
        if (uid() !== u) return false;
        const o = lies(K_OFFEN) || { liste: [] };
        if (!r.error) { o.liste = o.liste.filter((y) => y.p.id !== x.p.id); if (o.liste.length) schreib(K_OFFEN, { liste: o.liste }); else weg(K_OFFEN); neu = true; angekommen(x); await TF.listeLaden(x.p.schueler_id); }
        else if (TK.abgelehnt(r.error)) { const y = o.liste.find((z) => z.p.id === x.p.id); if (y) { y.fehler = String(r.error.code) === "22007" && TK.zuAlt(x.p.beginn) ? ZU_ALT : String(r.error.message || "Der Server hat abgelehnt.").slice(0, 200); y.klaert = TK.klaertSich(r.error, x.p.beginn, Date.now()); schreib(K_OFFEN, { liste: o.liste }); neu = true; } }
        else break; // keine Verbindung: später weiter
      }
      return neu;
    })().catch(() => false);
    sendet = lauf; // erst nach dem Start setzen und außen leeren: ist nichts zu tun, endet der Lauf sofort und bliebe sonst für immer „unterwegs“
    return lauf.then((neu) => { if (sendet === lauf) sendet = null; if (neu) auffrischen(); return neu; });
  }
  // Orte: eigener Lauf, damit ein Fehler oder Hänger hier nie einen Nachweis aufhält. Keine Meldung, höchstens Schweigen.
  let ortLauf = null, ortNein = ""; // ortNein: Der Server hat das Löschen abgelehnt
  function orteSenden() {
    if (ortLauf) return ortLauf; const sb = supa(), u = uid(); if (!hatGps || !sb || !u || !orteOffen().length) return Promise.resolve(); orteAufraeumen();
    const lauf = (async () => {
      const dran = new Set();
      for (;;) {
        const x = orteOffen().find((y) => !dran.has(y.id + !!y.weg) && !offen().some((z) => z.p.id === y.id)); if (!x) return; dran.add(x.id + !!x.weg); // Nachweis noch nicht da: später
        let r; try { r = await (x.weg ? sb.rpc("pruefungs_testfahrt_orte_loeschen", { p_id: x.id }) : sb.rpc("pruefungs_testfahrt_orte_speichern", { p_id: x.id, p_orte: x.orte })); } catch (f) { return; }
        if (uid() !== u) return; const code = r.error ? String(r.error.code || "") : "";
        if (!r.error || (TK.abgelehnt(r.error) && code !== "P0002")) { // nur diesen Eintrag: Kam beim Speichern ein Löschwunsch dazu, ist er als Nächstes dran
          if (x.weg && r.error) ortNein = String(r.error.message || "Der Server hat abgelehnt."); orteRaus(x.id, !!x.weg); const f = finde(x.id); if (f) orteZeigen(f, !!x.weg && !r.error);
        }
        else if (!["P0002", "23503"].includes(code)) return; // keine Verbindung oder Funktion fehlt: später weiter
      }
    })().catch(() => {});
    ortLauf = lauf; return lauf.then(() => { if (ortLauf === lauf) ortLauf = null; });
  }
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
    TF.karte(); TF.heute(); if (window.TLS) TLS.auffrischen();
  }
  window.addEventListener("online", () => TF.senden());
  window.addEventListener("load", () => setTimeout(() => TF.standLaden().then(() => { TF.senden(); TF.karte(); TF.heute(); }), 7000));

  /* ---------- Eingang: Karte in der Schülerakte und Hinweis auf „Heute“ ---------- */
  TF.karteHTML = (s) => (agg() || !TK.klasse(s.form) ? "" : `<div id="tfKarte" data-sid="${e(s.id)}" hidden></div>`);
  function status(sid) {
    const o = fahrt(); if (o && o.sid === sid) return o.phase === "fahrt" ? "Läuft gerade" : o.phase === "pause" ? "Pause" : "Noch nicht entschieden";
    const f = letzte(sid), s = schueler(sid), kl = s && TK.klasse(s.form); if (!f) return andereKlasse(sid, kl) ? "Noch keine in Klasse " + kl : "Noch keine";
    const l = leitung(f);
    return l && l.art === "weg" ? l.kurz : f.ergebnis === "reif" ? "Prüfungsreif seit " + tag(f.ende) + (l && l.kurz && frisch(f) ? ", " + l.kurz : "") : "Letzte am " + tag(f.ende) + ": noch eine Runde";
  }
  function karteMalen(k) {
    k.hidden = !TF.an(); if (k.hidden) { k.innerHTML = ""; return; }
    const o = fahrt(), dran = o && o.sid === k.dataset.sid ? o : null, f = letzte(k.dataset.sid), l = f && !dran && leitung(f), ueben = window.TLS && f && !dran && f.ergebnis !== "reif" ? TLS.kurz(k.dataset.sid) : "";
    k.innerHTML = `<button class="tf-karte${l && l.art === "weg" ? " tf-achtung" : dran ? " tf-jetzt" : ""}" type="button"><span class="tf-karte-bild">${TK.schild("bed")}</span><span class="tf-karte-t"><b>Prüfungstestfahrt</b><span>${e(status(k.dataset.sid))}${dran && dran.phase === "pause" ? ", tippen zum Weiterfahren" : ""}</span>${ueben ? `<span class="tls-kurz">${e(ueben)}</span>` : ""}</span>${WEITER_BILD}</button>`;
    k.firstElementChild.addEventListener("click", () => routeTestfahrt(k.dataset.sid));
  }
  TF.karte = () => {
    const k = el("tfKarte"); if (!k) return; karteMalen(k);
    if (k.dataset.geladen) return; k.dataset.geladen = "1";
    TF.standLaden().then(async () => { if (TF.an() && k.isConnected) await TF.listeLaden(k.dataset.sid); if (k.isConnected) karteMalen(k); });
  };
  TF.heute = () => {
    orteAufraeumen(); const h = el("tfHeute"); if (!h) return; const o = fahrt(), f = offen().filter((x) => x.fehler)[0];
    h.hidden = agg() || (!o && !f); if (h.hidden) { h.innerHTML = ""; return; }
    h.innerHTML = `<button class="h2-fortsetzen h2-start" type="button"><span>${o && o.phase === "pause" ? `Testfahrt mit ${e(vorname(o.name))}: Pause</span><span class="h2-fs-zeit">Weiter` : o ? `Prüfungstestfahrt mit ${e(vorname(o.name))} ${o.phase === "fahrt" ? "fortsetzen" : "auswerten"}` : `Prüfungstestfahrt mit ${e(vorname(f.name))} wurde nicht gespeichert`}</span></button>`;
    h.firstElementChild.addEventListener("click", () => { if (o) TF.weiter(); else routeTestfahrtAnsehen(f.p.id); });
  };

  /* ---------- Startseite je Schüler ---------- */
  // Kleines Straßenbild über dem Startknopf: dieselben Schilder wie in der Fahrt
  const STARTBILD = () => `<svg viewBox="0 0 360 96" aria-hidden="true">${TK.baum(26, 40, 13)}${TK.baum(338, 30, 15)}${TK.baum(312, 52, 8)}<path d="M-10 84H370" stroke="#fff" stroke-width="21"/><path d="M-10 84H370" stroke="#3A4048" stroke-width="18"/><path d="M-10 84H370" stroke="#fff" stroke-width="1.3" stroke-dasharray="7 7" opacity=".85"/>${[["rechts_vor_links", 92], ["stopp", 180], ["vorfahrt_achten", 268]].map(([o, x]) => `<path d="M${x} 44V73" stroke="#7D888A" stroke-width="2"/>${TK.bildTeil({ k: "ort", o }, x, 34, 42)}`).join("")}</svg>`;
  let ortWahl = false; // „Orte merken“: immer erst aus, gilt nur für die nächste Fahrt und wird nirgends gemerkt
  const nurProbe = () => (prof() || {}).rolle === "super_admin" && !stand().fuerAlle; // Solange der Schalter für alle aus ist, kommt nur der Super-Admin hierher
  const punkt = (...z) => z.filter(Boolean).map((t) => `<span>${t}</span>`).join("");
  const ortWahlHTML = (s) => `<div class="tf-ortz"><span id="tfOrtName">Orte merken</span><span class="tf-wahl tf-seg" role="group" aria-labelledby="tfOrtName"><button type="button" id="tfOrtAn" aria-pressed="${ortWahl}">An</button><button type="button" id="tfOrtAus" aria-pressed="${!ortWahl}">Aus</button></span></div>
    <div class="tf-ortsatz">${!ortWahl ? punkt("Kein Standort wird gespeichert") : `${nurProbe() ? '<b class="tf-ernst">Noch nicht mit echten Schülern nutzen. Der Datenschutz-Text fehlt noch.</b>' : ""}${punkt(`Jede angetippte Stelle bekommt ihren Ort. Er wird ${stand().ortTage} Tage nach dem Ende der Fahrt gelöscht, die gefahrene Linie im Handy gleich nach der Auswertung.`, `Lass die App offen, sonst fehlen Orte. Sag ${e(vorname(s.name))} vorher Bescheid.`)}`}</div>`;
  function ortWahlMalen(s, fokus) {
    const k = el("tfOrtWahl"); if (!k) return; k.innerHTML = ortWahlHTML(s);
    [["tfOrtAn", true], ["tfOrtAus", false]].forEach(([id, an]) => el(id).addEventListener("click", () => { ortWahl = an; ortWahlMalen(s, id); if (an) k.scrollIntoView({ block: "nearest" }); /* die Sätze ganz zeigen, nicht halb unter dem Startknopf */ }));
    if (fokus) el(fokus).focus({ preventScroll: true });
  }
  TF.seite = (sid, ohneLaden) => {
    const s = schueler(sid); if (!s || agg()) { routeHome(); return; } if (!ohneLaden) ortWahl = false;
    $("#tbTitle").textContent = "Testfahrt"; setFab(false); view.scrollTop = 0;
    const kl = TK.klasse(s.form), regel = kl && TK.regel(stand().regeln, kl), liste = fahrten(sid), o = fahrt(), meine = o && o.sid === sid, f = letzte(sid), lt = !meine && leitung(f);
    const kopf = meine ? [status(sid), o.phase === "fahrt" ? "Die Uhr läuft weiter." : o.phase === "pause" ? TK.minuten(o.gefahren) + " gefahren, die Uhr steht." : "Es fehlt noch deine Entscheidung."]
      : lt && lt.art === "weg" ? [lt.kurz, "Am " + tag(f.leitung.am) + " von der Leitung", "Grund: " + lt.grund, wasNun(f, lt)]
      : f && f.ergebnis === "reif" ? ["Prüfungsreif", "Festgestellt am " + tag(f.ende), lt && lt.text, lt && wasNun(f, lt)] : ["Noch nicht prüfungsreif", f ? "Letzte Testfahrt: noch eine Runde" : liste.length ? `In ${kl ? "Klasse " + kl : "der jetzigen Klasse"} gab es noch keine Prüfungstestfahrt.` : "Es gab noch keine Prüfungstestfahrt."];
    view.innerHTML = `<div class="view-inner tf-seite fade-up" data-sid="${e(sid)}">
      <h1 class="tf-name">${e(s.name)}</h1>
      <section class="tf-kasten${lt && lt.art === "weg" ? " tf-achtung" : ""}" id="tfKopf"><b>${e(kopf[0])}</b>${kopf.slice(1).concat(lt ? standVom(f) : "").filter(Boolean).map((z) => `<span>${e(z)}</span>`).join("")}</section>
      ${window.TLS && typeof routeTestfahrtStand === "function" && TLS.hat(sid) ? `<section class="tf-kasten tf-einzeln">${zeile("tfLernstand", "Lernstand")}</section>` : ""}
      ${liste.length ? `<section class="tf-kasten tf-liste">${liste.map((x, i) => `<button type="button" data-tf="${e(x.id)}"><span><b>Testfahrt ${liste.length - i}</b><span>${x.klasse !== kl ? "Klasse " + e(x.klasse) + ", " : ""}${tag(x.beginn)}, ${x.ergebnis === "reif" ? "prüfungsreif" : "noch eine Runde"}</span>${TK.ergebnisZeilen(eintraege(x)).map((z) => `<span>${e(z)}</span>`).join("")}${((l) => (l && (meine || x !== f) ? `<span>${e(l.text)}</span>` : ""))(leitung(x))}${x.wartet ? `<span class="tf-wartet">${x.fehler ? "Nicht gespeichert: " + e(x.fehler) : "Wird übertragen, sobald Internet da ist"}</span>` : ""}</span>${WEITER_BILD}</button>`).join("")}</section>` : ""}
      ${meine ? "" : !regel ? `<section class="tf-kasten"><span>Für diese Klasse gibt es die Prüfungstestfahrt noch nicht.</span></section>` : `<section class="tf-kasten tf-vor"><b>Vor dem Start</b><span>Handy in die Halterung stecken</span><span>${regel.gesamt} Minuten, davon ${regel.fahrzeit} reine Fahrzeit</span><span>Zwei Fahrstunden einplanen</span>${ortAn() ? "" : "<span>Kein Standort wird gespeichert</span>"}${s.form === "B197" ? "<span>Das ist nicht die B197-Testfahrt</span>" : ""}${ortAn() ? '<div id="tfOrtWahl"></div>' : ""}${a3() ? zeile("tfTasten", "Schnelltasten ändern") : ""}</section>`}
      ${regel || meine ? `<div class="tf-start${!meine && (ortAn() || a3()) ? " eng" : ""}">${STARTBILD()}<button type="button" class="tf-voll" id="tfStart">${!meine ? "Testfahrt starten" : o.phase === "fahrt" || o.phase === "pause" ? "Testfahrt fortsetzen" : "Testfahrt auswerten"}</button></div>` : ""}
    </div>`;
    ortWahlMalen(s); const b = el("tfStart"); if (b) b.addEventListener("click", () => (meine ? TF.weiter() : TF.start(sid)));
    const ls = el("tfLernstand"); if (ls) ls.addEventListener("click", () => routeTestfahrtStand(sid));
    const ta = el("tfTasten"); if (ta) ta.addEventListener("click", () => tasten(sid));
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
  function stopp() { clearInterval(takt); takt = null; geraet.stopp(); if (wach) { try { wach.release(); } catch (x) {} } wach = null; }
  async function wachHalten() { try { if (wach || !("wakeLock" in navigator)) return; const w = await navigator.wakeLock.request("screen"); wach = w; w.addEventListener("release", () => { if (wach === w) wach = null; }); if (ansicht !== "fahrt") stopp(); } catch (x) {} }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { geraet.stopp(); return; } // im Hintergrund nimmt nichts auf
    reste(); orteAufraeumen();
    if (ansicht === "fahrt" && !ausfallFragen()) { wachHalten(); const o = fahrt(); if (o && o.gps && o.phase === "fahrt") geraet.start(o.id); }
    abgleich(); TF.senden(); if (!TF.offen()) nachsehen();
  });
  // App kommt wieder nach vorn: Die Leitung kann inzwischen zurückgezogen haben. Erst neu zeichnen (dann steht die Zeit dabei), dann frisch laden.
  function nachsehen() {
    const l = el("tfLeitung"), s = document.querySelector("#view .tf-seite[data-sid]"), k = el("tfKarte"), f = l && finde(l.dataset.tf), sid = f ? f.schueler_id : s ? s.dataset.sid : k && !k.hidden ? k.dataset.sid : null;
    if (!sid || !TF.an()) return; auffrischen(); TF.listeLaden(sid).then(() => { if (!TF.offen()) auffrischen(); });
  }
  const hinweis = (t) => { const h = el("tfHinweis"); if (h) { h.textContent = t; h.hidden = !t; if (t) { const w = ansicht === "auswertung" && el("tfWeiter"); if (w) w.scrollIntoView({ block: "nearest" }); /* „Doch noch weiterfahren“ nicht unter dem Hinweis */ h.scrollIntoView({ block: "nearest" }); } } else toast(t); };

  /* ---------- Fahrt: links am Rand die Schilder (Stellen), rechts auf der Fahrbahn die Bewertungen ---------- */
  const VOLL = "Der Speicher im Handy ist voll", HOECHSTENS = 300; // mehr Einträge nimmt der Server nicht an, Stellen zählen mit
  const strich = (innen, box = 24) => `<svg class="tf-li" viewBox="0 0 ${box} ${box}" aria-hidden="true" focusable="false">${innen}</svg>`;
  const X_BILD = strich('<path d="M6 6 18 18M18 6 6 18"/>'), ZURUECK_BILD = strich('<path d="M14.5 5.5 8 12 14.5 18.5"/>'), WEITER_BILD = strich('<path d="M9.5 5.5 16 12 9.5 18.5"/>'), AUF_BILD = strich('<path d="M6 9.5 12 15.5 18 9.5"/>'), HAKEN_BILD = strich('<path d="M5 12.7 10 17.5 19.5 7"/>');
  // Weiche Trennstellen: nur bei großer Schrift oder schmalem Handy sichtbar
  const TRENN = { Beobachtung: "Beob&shy;achtung", Verständigung: "Verstän&shy;digung", Bedienung: "Bedie&shy;nung", "Einbahnstraße": "Einbahn&shy;straße", Fahrstreifenwechsel: "Fahr&shy;streifen&shy;wechsel", Bahnübergang: "Bahn&shy;übergang", Vorfahrtstraße: "Vorfahrt&shy;straße", Gefahrbremsung: "Gefahr&shy;bremsung", Fahrradstraße: "Fahrrad&shy;straße", Zebrastreifen: "Zebra&shy;streifen", Kreisverkehr: "Kreis&shy;verkehr", Spielstraße: "Spiel&shy;straße", Einparken: "Ein&shy;parken" };
  const trenn = (n) => TRENN[n] || e(n);
  // Flache Schilder: nur ihr Ausschnitt, damit sie größer stehen können
  const BREIT = ["anlieger_frei", "einbahnstrasse"], tastenBild = (o) => { const b = TK.bild({ k: "ort", o }); return BREIT.includes(o) ? b.replace('viewBox="-54 -54 108 108"', 'viewBox="-54 -31 108 62"') : b; };
  const fahrtKopf = (o, mehr, mitGps) => `<header class="tf-kopf"><div class="tf-wer"><b>${e(o.name)}</b><span><i class="tf-kl">Klasse </i>${e(o.klasse)}${mitGps ? '<span id="tfGps"></span>' : ""}</span></div>${mehr}</header>`;
  // GPS-Ampel: Form und Wort, nie nur Farbe
  const AMPEL = { gut: ['<circle cx="6" cy="6" r="4.6" fill="#8BE3AE"/>', "GPS"], schwach: ['<circle cx="6" cy="6" r="4" fill="none" stroke="#F2B632" stroke-width="1.4"/><path d="M6 2A4 4 0 0 0 6 10Z" fill="#F2B632"/>', "GPS schwach"], kein: ['<circle cx="6" cy="6" r="4" fill="none" stroke="#fff" stroke-width="1.4"/>', "kein GPS"] };
  AMPEL.gesperrt = [AMPEL.kein[0], "GPS gesperrt"];
  function ampel() { const a = el("tfGps"); if (!a) return; const s = geraet.stufe(); if (a.dataset.stufe === s) return; a.dataset.stufe = s; a.innerHTML = `<svg viewBox="0 0 12 12" aria-hidden="true">${AMPEL[s][0]}</svg>${AMPEL[s][1]}`; }
  TF.start = (sid) => {
    const s = schueler(sid), kl = s && TK.klasse(s.form), soll = kl && TK.regel(stand().regeln, kl); if (!s || !soll || !TF.an()) return;
    const o = fahrt(); if (o) { if (o.sid !== sid) toast(`Die Testfahrt mit ${vorname(o.name)} ist noch nicht entschieden.`); TF.weiter(); return; }
    const jetzt = Date.now(), id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
    const gps = ortAn() && ortWahl; ortWahl = false; linieDa = null; geraet.raeumen(gps ? id : null);
    if (!merke({ id, sid, gps, name: s.name, umschreiber: !!s.umschreiber, klasse: kl, soll: { gesamt: soll.gesamt, fahrzeit: soll.fahrzeit }, tasten: a3() ? meineTasten() : TK.TASTEN.slice(), phase: "fahrt", beginn: new Date(jetzt).toISOString(), ende: null, seit: jetzt, gefahren: 0, zuletzt: jetzt, eintraege: [] })) { toast(VOLL + ". Bitte erst Platz schaffen."); return; }
    TF.weiter();
  };
  TF.weiter = () => { const o = fahrt(); if (!o || agg()) return; if (o.phase === "fahrt") fahrtMalen(); else if (o.phase === "pause") pauseMalen(); else auswertung(); };
  // Was ein zweites Fenster ändert, gilt auch hier: Pause, Ende, Entscheidung, gelöschte Stelle
  function abgleich() {
    if (!TF.offen() || ["frage", "tasten", "tausch"].includes(ansicht)) return; const o = fahrt(); // die Schnelltasten gehören zu keiner Fahrt
    if (!o) { stopp(); linieWeg(); schliessen(); return; }
    if (ansicht === "fahrt" && o.id !== gezeigt) { TF.weiter(); return; } // dort schon die nächste Fahrt begonnen
    const soll = ansicht === "fahrt" || ansicht === "pause" ? ansicht : "auswertung";
    if ((o.phase === "fahrt" || o.phase === "pause" ? o.phase : "auswertung") !== soll) { TF.weiter(); return; }
    if (ansicht === "fahrt") zahlen(); else if (ansicht === "auswertung") auswertung(); else if (ansicht === "stellen") blattNeu(); else if (ansicht === "linie") linieHolen(o.id); else if (ansicht === "nachweis") nachweisAlt(o);
  }
  window.addEventListener("storage", (ev) => { if (ev.key === K_FAHRT || ev.key === null) abgleich(); if (ansicht === "tasten" && ev.key === K_TASTEN) tastenMalen(); });
  function ausfallFragen() {
    const o = fahrt(), s = o ? TK.ausfall(o, Date.now()) : 0; if (!s || o.phase !== "fahrt") return false;
    if (s > TK.DAUER_MAX) { if (!merke(TK.nachAusfall(o, Date.now(), false))) return false; stopp(); auswertung(); hinweis("Die App war lange zu. Gezählt ist nur die Zeit bis dahin."); return true; }
    stopp(); ansicht = "frage";
    const d = voll("tf-dunkel tf-frage", "Testfahrt fortsetzen");
    d.innerHTML = `<div class="tf-frage-k"><b>Die App war ${TK.minuten(s)} zu.</b><span>Seid ihr in der Zeit weitergefahren?</span><button type="button" class="tf-voll" data-ja="1">Ja, weitergefahren</button><button type="button" class="tf-leer" data-ja="">Nein, das war Pause</button></div>`;
    d.querySelectorAll("[data-ja]").forEach((b) => b.addEventListener("click", () => { const x = fahrt(); if (x && x.phase === "fahrt") merke(Object.assign(TK.nachAusfall(x, Date.now(), !!b.dataset.ja), { frisch: false })); if (x) TF.weiter(); else schliessen(); }));
    return true;
  }
  let gezeigt = null; // Kennung der Fahrt im Schilderwald
  function fahrtMalen() {
    if (ausfallFragen()) return;
    const o = fahrt(); ansicht = "fahrt"; gezeigt = o.id; linieDa = null; if (o.gps) geraet.start(o.id); // jedes Öffnen beginnt einen neuen Abschnitt
    const d = voll("tf-dunkel tf-fahrt", "Prüfungstestfahrt läuft");
    d.innerHTML = `${fahrtKopf(o, `<div class="tf-uhr"><b id="tfUhr" role="timer"></b><span id="tfVon"></span></div><button type="button" class="tf-pauseknopf" id="tfPause" aria-label="Pause"><svg class="tf-li" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20.5" opacity=".62"/><path d="M18 15.5V28.5M26 15.5V28.5" stroke-width="2.2"/></svg></button>`, o.gps)}
      <div class="tf-zonen"><div class="tf-rand" role="group" aria-label="Stellen">${(TK.tasten ? TK.tasten(o.tasten) : TK.TASTEN).map((k) => `<button type="button" class="tf-schild${BREIT.includes(k) ? " breit" : ""}" data-o="${k}"><span class="tf-steht"><span class="tf-bild">${tastenBild(k)}<i class="tf-zahl2" hidden></i></span><span class="tf-tafel"><span>${trenn(TK.ortName(k))}</span></span></span></button>`).join("")}</div>
      <div class="tf-bahn" role="group" aria-label="Bewertungen">${TK.FELDER.filter((x) => x[0] !== "stop").map(([k, n]) => `<button type="button" class="tf-wert" data-k="${k}"><span class="tf-kreis">${TK.schild(k)}<i class="tf-zahl2" hidden></i></span><span class="tf-wort">${trenn(n)}</span></button>`).join("")}</div></div>
      <div class="tf-unten"><div class="tf-leiste"><span class="tf-letztbild" id="tfLetztBild"></span><span class="tf-letzt" id="tfLetzt" role="status"></span><button type="button" class="tf-schwer" id="tfSchwer" aria-pressed="false"><span>${HAKEN_BILD}Erheblich</span></button><button type="button" class="tf-rueck" id="tfZurueck" aria-label="Letzten Eintrag löschen">${strich('<path d="M9 5 4.5 9.5 9 14M5 9.5H14.5a5 5 0 0 1 0 10H9"/>')}</button></div>
      <button type="button" class="tf-eingriff" data-k="stop">${TK.schild("stop")}<span>Eingriff</span><i class="tf-zahl2" hidden></i></button></div>`;
    d.querySelectorAll("[data-k],[data-o]").forEach((b) => b.addEventListener("click", () => tipp(b.dataset.k || "ort", b.dataset.o)));
    el("tfZurueck").addEventListener("click", () => { const x = fahrt(); if (!x || !x.eintraege.length) return; const i = x.eintraege.length - 1, w = x.eintraege[i]; x.eintraege = TK.loeschen(x.eintraege, i); x.frisch = false; zahlen(merke(x) ? TK.titel(w) + " gelöscht" : VOLL); });
    el("tfSchwer").addEventListener("click", () => { const x = fahrt(), l = x && x.eintraege[x.eintraege.length - 1]; if (!l || !TK.istFehler(l.k)) return; if (l.e) delete l.e; else l.e = true; merke(x); zahlen(); });
    el("tfPause").addEventListener("click", () => {
      if (ausfallFragen()) return; const x = fahrt(); if (!x || x.phase !== "fahrt") { abgleich(); return; }
      if (merke(Object.assign(TK.pause(x, Date.now()), { frisch: false }))) pauseMalen(); else zahlen(VOLL);
    });
    zahlen(); uhr(); clearInterval(takt); takt = setInterval(uhr, 1000); wachHalten();
  }
  function tipp(k, ort) {
    if (ausfallFragen()) return; // erst die Frage, dann der Eintrag
    const j = Date.now(), t = ort ? "ort " + ort : k; if (letzterTipp.k === t && j - letzterTipp.t < 450) return; letzterTipp = { k: t, t: j }; // Doppeltipp auf holpriger Straße
    const o = fahrt(); if (!o || o.phase !== "fahrt") { abgleich(); return; }
    if (o.eintraege.length >= HOECHSTENS) { zahlen(`Mehr als ${HOECHSTENS} Einträge gehen nicht`); return; }
    const s = TK.gefahren(o, j), x = { s, k };
    if (ort) { x.o = ort; x.n = TK.naechsteNr(o.eintraege); if (o.bezugAb > s) o.bezugAb = s; /* gleich in der ersten Sekunde nach der Pause */ const g = o.gps ? geraet.marke() : null; if (g) x.g = g; } else { const z = TK.bezug(o.eintraege, s, o.bezugAb); if (z) x.z = z; }
    o.eintraege.push(x); o.frisch = true; o.zuletzt = j;
    if (!merke(o)) { zahlen(VOLL); return; }
    try { if (navigator.vibrate) navigator.vibrate(30); } catch (f) {}
    zahlen();
  }
  function zahlen(text) {
    const o = fahrt(); if (!o || ansicht !== "fahrt") return; const z = TK.zaehlen(o.eintraege), l = o.frisch && !text ? o.eintraege[o.eintraege.length - 1] : null, ist = !!l && TK.istFehler(l.k);
    document.querySelectorAll("#tfVoll [data-k],#tfVoll [data-o]").forEach((b) => { const { k, o: ort } = b.dataset, n = ort ? o.eintraege.filter((x) => TK.istOrt(x) && x.o === ort).length : z.je[k] || 0, i = b.querySelector(".tf-zahl2"); i.hidden = !n; i.textContent = n; b.setAttribute("aria-label", (ort ? TK.ortName(ort) : TK.name(k)) + (n ? ", " + n + " mal" : "")); });
    const zu2 = l && l.z && o.eintraege.find((x) => TK.istOrt(x) && x.n === l.z);
    el("tfLetzt").innerHTML = text ? e(text) : l ? `<b>${e(TK.titel(l))}${zu2 ? "," : ""}</b>${zu2 ? `<span> zu ${trenn(TK.titel(zu2))}</span>` : ""}` : "Schild oder Zeichen antippen";
    const b = el("tfLetztBild"); b.hidden = !l; b.innerHTML = l ? TK.bild(l) : "";
    el("tfZurueck").hidden = !l; const s = el("tfSchwer"); s.hidden = !ist; s.setAttribute("aria-pressed", String(ist && !!l.e));
    dran(o);
  }
  // Das Schild, zu dem der nächste Tipp gehört: gelber Name und gelbe Linie, bis die 15 Sekunden um sind
  function dran(o) {
    const n = TK.bezug(o.eintraege, TK.gefahren(o, Date.now()), o.bezugAb), x = n && o.eintraege.find((y) => TK.istOrt(y) && y.n === n);
    document.querySelectorAll("#tfVoll [data-o]").forEach((b) => b.classList.toggle("dran", !!x && b.dataset.o === x.o));
  }
  function uhr() {
    const u = el("tfUhr"), o = fahrt(); if (!u) { stopp(); return; }
    if (!o || o.phase !== "fahrt") { stopp(); if (o) TF.weiter(); else { linieWeg(); schliessen(); } return; } // in einem zweiten Fenster angehalten oder entschieden
    const j = Date.now(), s = TK.gefahren(o, j), voll2 = s >= o.soll.gesamt * 60;
    if (TK.ausfall(o, j)) { ausfallFragen(); return; }
    u.textContent = TK.uhr(s); dran(o); ampel(); const v = el("tfVon"), t = voll2 ? o.soll.gesamt + " Min. erreicht" : "von " + o.soll.gesamt + " Min.";
    if (v.textContent !== t) { v.textContent = t; v.classList.toggle("voll", voll2); }
    if (voll2 && !o.gemeldet) { o.gemeldet = true; o.zuletzt = j; merke(o); try { if (navigator.vibrate) navigator.vibrate([80, 80, 80]); } catch (x) {} } else if (j - o.zuletzt > 10000) { o.zuletzt = j; merke(o); }
  }

  /* ---------- Pause: die Uhr steht. Nur von hier aus wird die Fahrt beendet ---------- */
  const PAUSENBILD = `<svg viewBox="0 0 190 260" preserveAspectRatio="xMaxYMid meet" aria-hidden="true"><g opacity=".5">${TK.baum(38, 30, 17)}${TK.baum(24, 214, 20)}${TK.baum(62, 246, 11)}</g><path d="M190 34 96 74V192L190 232Z" fill="#3A4048"/><path d="M190 34 96 74V192L190 232" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.5"/><path d="M189 40V228" stroke="#fff" stroke-width="2" stroke-dasharray="9 9" opacity=".85"/><g transform="translate(134 133)"><rect x="-19" y="-38" width="38" height="76" rx="13" fill="#fff"/><path d="M-13.5-13Q0-21 13.5-13L11-2H-11ZM-12 26Q0 31 12 26L10 18H-10ZM-15.5-6-13.5 4V14L-15.5 20ZM15.5-6 13.5 4V14L15.5 20Z" fill="#35424D"/><path d="M-20-9-24-6.5V-4H-19ZM20-9 24-6.5V-4H19Z" fill="#fff"/><path d="M-14-35.5-7-37M14-35.5 7-37" stroke="#FFD100" stroke-width="2.5" stroke-linecap="round"/></g></svg>`;
  function pauseMalen() {
    const o = fahrt(); if (!o) { schliessen(); return; } stopp(); ansicht = "pause";
    const d = voll("tf-dunkel tf-pause", "Prüfungstestfahrt, Pause"), n = TK.ortsZahlen(o.eintraege).orte;
    d.innerHTML = `${fahrtKopf(o, `<button type="button" class="tf-x" id="tfZu" aria-label="Schließen, die Fahrt bleibt in der Pause">${X_BILD}</button>`)}
      <div class="tf-mitte"><div class="tf-haelt">${PAUSENBILD}</div><div class="tf-ruhe"><h2>Pause</h2><b>${TK.uhr(o.gefahren)}</b><span>gefahren, die Uhr steht</span><span>${n ? n + (n === 1 ? " Stelle" : " Stellen") + " eingetragen" : "Noch keine Stelle eingetragen"}</span>${tag(o.beginn) === tag(new Date().toISOString()) ? "" : `<span>Begonnen am ${tag(o.beginn)}</span>`}</div></div>
      <p class="tf-hinweis" id="tfHinweis" role="status" hidden></p>
      <div class="tf-unten"><button type="button" class="tf-voll" id="tfWeiter">Weiterfahren</button><button type="button" class="tf-leer" id="tfEnde">Testfahrt beenden</button></div>`;
    if (TK.zuAlt(o.beginn)) hinweis(ZU_ALT);
    el("tfZu").addEventListener("click", schliessen); el("tfWeiter").addEventListener("click", weiterfahren);
    el("tfEnde").addEventListener("click", () => {
      const x = fahrt(); if (!x || x.phase !== "pause") { abgleich(); return; }
      // Ende ist der Beginn der Pause. Uhr unterwegs zurückgestellt: Ende nie vor Beginn plus gefahrener Zeit
      const ende = new Date(Math.max(x.zuletzt, new Date(x.beginn).getTime() + x.gefahren * 1000 + 1000)).toISOString();
      if (merke(Object.assign(x, { seit: null, ende, phase: "auswertung" }))) auswertung(); else hinweis(VOLL + ".");
    });
  }

  /* ---------- Auswertung: Zahlen oben, darunter die Straße ---------- */
  const strasseHTML = TK.strasse;
  const eintraege = (f) => (Array.isArray(f.eintraege) ? f.eintraege : []).map((x) => Object.assign({}, x, { s: Number(x.s) || 0 })); // auch sehr alte Fahrten
  const STAENDE = [["sicher", "sicher"], ["fehler", "mit Fehler"], ["eingriff", "mit Eingriff"], ["offen", "nicht bewertet"]], STAND = Object.fromEntries(STAENDE);
  const grad = (x) => (TK.istFehler(x.k) ? (x.e ? "erheblich" : "leicht") : "");
  const hatSchwer = (teile) => teile.some((t) => TK.istFehler(t.x.k) && t.x.e);
  // Bis zwei verschiedene Einträge mit Namen, sonst nur gezählt
  function ohneStelle(liste) {
    const l = TK.gruppen(liste).filter((g) => !g.ort).map((g) => g.teile[0].x), je = new Map(); l.forEach((x) => { const t = TK.name(x.k) + (grad(x) ? ", " + grad(x) : ""); je.set(t, (je.get(t) || 0) + 1); });
    return !l.length ? "" : je.size > 2 ? TK.zahlenText(l) : [...je].map(([t, n]) => (n > 1 ? n + " mal " : "") + t).join(" und ");
  }
  // Mit Stellen nennt sonst nichts auf dem Bild, wie viele Fehler erheblich waren (ohne Stellen steht es in TK.zahlenText)
  const schwerSatz = (liste) => { const n = TK.zaehlen(liste).erheblich; return !n || !liste.some(TK.istOrt) ? "" : `<span class="tf-ernst">${n === 1 ? "1 erheblicher Fehler" : n + " erhebliche Fehler"}</span>`; };
  function saetze(liste) {
    const orte = TK.ortsZahlen(liste).orte, ohne = ohneStelle(liste), k = TK.schwerpunkt(liste);
    return [orte ? ohne && "Dazu ohne Stelle: " + ohne : liste.length ? TK.zahlenText(liste) : "Nichts eingetragen", k && "Hier noch aufpassen: " + TK.name(k)].filter(Boolean);
  }
  function zahlenHTML(liste, s) {
    const z = TK.ortsZahlen(liste), m = Math.floor(s / 60), schwer = TK.gruppen(liste).some((g) => g.ort && !g.teile.some((t) => t.x.k === "stop") && hatSchwer(g.teile));
    return `<section class="tf-zahlen"><div class="tf-zwei"><div><b>${m}</b> <span>${m === 1 ? "Minute" : "Minuten"} gefahren</span></div>${z.orte ? `<div><b>${z.orte}</b> <span>${z.orte === 1 ? "Stelle" : "Stellen"}</span></div>` : ""}</div>
      ${z.orte ? `<div class="tf-stand4">${STAENDE.map(([k, n]) => `<div${z[k] ? "" : ' class="null"'}><div>${TK.standZeichen(k, schwer)}<b>${z[k]}</b></div><span>${n}</span></div>`).join("")}</div>` : ""}${((t) => (t ? `<div class="tf-saetze">${t}</div>` : ""))(schwerSatz(liste) + saetze(liste).map((x) => `<span>${e(x)}</span>`).join(""))}</section>`;
  }
  const alle = (liste) => (liste.some(TK.istOrt) ? "Alle Stellen" : "Alle Einträge");
  const zeile = (id, t) => `<button type="button" class="tf-wegzeile" id="${id}"><span>${t}</span>${WEITER_BILD}</button>`;
  const kopfZurueck = (t) => `<header class="tf-titel"><button type="button" class="tf-x" id="tfZu" aria-label="Zurück zur Strecke">${ZURUECK_BILD}</button><h2>${t}</h2></header>`;
  function auswertung() {
    const o = fahrt(); if (!o) { zu(); return; } stopp(); ansicht = "auswertung";
    const s = o.gefahren, fehlt = o.soll.gesamt * 60 - s, l = eintraege(o), mitLinie = !!o.gps && hatGps, d = voll("tf-gruen tf-auswertung" + (mitLinie ? " mitlinie" : ""), "Auswertung der Testfahrt");
    d.innerHTML = `<header class="tf-titel"><div><h2>Deine Strecke</h2><span>${e(o.name)}, Klasse ${e(o.klasse)}</span></div><button type="button" class="tf-x" id="tfZu" aria-label="Schließen, später entscheiden">${X_BILD}</button></header>
      <div class="tf-aus">${zahlenHTML(l, s)}<div class="tf-strecke">${strasseHTML(l, s)}</div><div class="tf-wege">${mitLinie ? zeile("tfLinie", "Gefahrene Linie ansehen") : ""}${zeile("tfStellen", alle(l) + " ansehen")}${zeile("tfWeiter", "Doch noch weiterfahren")}</div></div>
      <footer class="tf-fuss"><p class="tf-hinweis" id="tfHinweis" role="status" hidden></p><button type="button" class="tf-leer" id="tfRunde">Noch eine Runde</button><button type="button" class="tf-leer" id="tfReif">Prüfungsreif</button></footer>`;
    // Zu alt: gleich sagen, nicht erst nach den Unterschriften
    const alt = () => { if (!TK.zuAlt(o.beginn)) return false; hinweis(`${ZU_ALT} Verwerfen geht unter „${alle(l)} ansehen“.`); return true; }; alt();
    if (mitLinie) { el("tfLinie").addEventListener("click", () => linie("auswertung")); linieHolen(o.id); }
    const gilt = () => { const x = fahrt(); if (x && x.id === o.id && x.phase === "auswertung") { if (kernZuAlt(x)) { hinweis(NEU_LADEN); return false; } return !alt(); } abgleich(); return false; };
    el("tfZu").addEventListener("click", schliessen); el("tfStellen").addEventListener("click", () => { offenTeil = null; stellen(); }); el("tfWeiter").addEventListener("click", weiterfahren);
    el("tfRunde").addEventListener("click", () => { if (gilt() && (fehlt > 0 || confirm("„Noch eine Runde“ speichern? Diese Fahrt kann danach nicht mehr „Prüfungsreif“ werden."))) fertig("runde"); });
    el("tfReif").addEventListener("click", () => { if (!gilt()) return; if (fehlt > 0) hinweis(`Für „Prüfungsreif“ fehlen noch ${TK.minuten(Math.ceil(fehlt / 60) * 60)}.`); else nachweis(); });
  }
  function weiterfahren() {
    const o = fahrt(); if (!o) { schliessen(); return; } if (o.phase === "fahrt") { fahrtMalen(); return; } // läuft schon (zweites Fenster): Uhr nicht neu stellen
    if (merke(Object.assign(TK.weiterAusPause(o, Date.now()), { frisch: false }))) fahrtMalen(); else hinweis(VOLL + ".");
  }
  function schliessen() { const o = fahrt(); zu(); if (o && schueler(o.sid)) routeTestfahrt(o.sid); else routeDashboard(); }

  /* ---------- Alle Stellen: ein Blatt, die Straße läuft links mit. Auch in der gespeicherten Fahrt, dort nur zum Lesen ---------- */
  let offenTeil = null, offenX = null; // Nummer des aufgeklappten Eintrags in der Liste und der Eintrag selbst, wie zuletzt gezeichnet
  const minute = (x) => "Minute " + (Math.floor(x.s / 60) + 1);
  const gradHTML = (x) => `<small${x.e && grad(x) ? ' class="tf-ernst"' : ""}>${grad(x)}</small>`;
  const mitOrt = (x) => !!(x.g && x.g.p);
  const leise = (t) => (t ? `<span class="tf-punkte">${e(t)}</span>` : "");
  const schwerHTML = (x, i, name) => `<div class="tf-feldz"><span>${name ? `<small>Wie schwer?</small>${trenn(TK.name(x.k))}` : "Wie schwer?"}</span><span class="tf-wahl">${[["", "leicht"], ["1", "erheblich"]].map(([w, t]) => `<button type="button" data-schwer="${i}" data-wert="${w}" aria-pressed="${!!x.e === !!w}">${t}</button>`).join("")}</span></div>`;
  // Fehlerpunkte zum Abhaken, an der Stelle und am einzelnen Eintrag
  const punkteHTML = (liste, i, titel) => ((l) => (!l.length ? "" : `<div class="tf-plist"><h3 id="tfWas">${titel}</h3><div role="group" aria-labelledby="tfWas">${l.map((p) => `<button type="button" class="tf-punkt" role="checkbox" aria-checked="${p.an}" data-punkt="${i}" data-code="${p.c}" aria-label="${e(p.text)}, ${e(TK.name(p.k))}"><span class="tf-ring">${HAKEN_BILD}</span><span>${e(p.text)}</span>${p.k === "stop" ? "" : `<span class="tf-pz">${TK.schild(p.k)}</span>`}</button>`).join("")}</div></div>`))(TK.punkteFuer(liste, i));
  // „Hier merken“ nachträglich benennen: zuerst, was auf den üblichen Tasten fehlt
  const ZUERST = ["einparken", "umkehren", "autobahn", "gefahrbremsung", "abbiegen_links", "abbiegen_rechts"];
  const schildHTML = (x, i) => { const platz = (o) => (ZUERST.indexOf(o) + 1 || 99), l = TK.ORTE.filter((y) => y.o !== "merken").sort((a, b) => platz(a.o) - platz(b.o));
    return `<label class="tf-feldz"><span>Was war es?</span><span class="tf-bezug"><select data-schild="${i}"><option value="merken">noch nicht gewählt</option>${l.map((y) => `<option value="${y.o}"${y.o === x.o ? " selected" : ""}>${e(y.name)}</option>`).join("")}</select>${AUF_BILD}</span></label>`; };
  const zugHTML = (x, i) => { const t = TK.zuegeText(x), knopf = (schritt, name, bild, aus) => `<button type="button" data-zug="${i}" data-schritt="${schritt}" aria-label="${name}"${aus ? " disabled" : ""}><span>${bild}</span></button>`;
    return `<div class="tf-zug" role="group" aria-label="Korrekturzüge">${knopf(-1, "Ein Korrekturzug weniger", strich('<path d="M6 12H18"/>'), !t)}<span aria-live="polite">${t ? `<b>${x.kz}</b> ${e(t.replace(/^\d+ /, ""))}` : "Korrekturzüge nicht gezählt"}</span>${knopf(1, "Ein Korrekturzug mehr", strich('<path d="M6 12H18M12 6V18"/>'), t && x.kz >= TK.ZUEGE_MAX)}${t ? "" : "<p>Kein Korrekturzug? Tippe einmal Plus und einmal Minus.</p>"}</div>`; };
  // Aufgeklappte Stelle: was war es, was war hier, wie schwer, Korrekturzüge
  const stelleHTML = (liste, x, i, teile) => { const schwer = teile.filter((t) => TK.istFehler(t.x.k) && TK.punkteVon(t.x).length);
    return `${TK.benennbar(x) ? schildHTML(x, i) : ""}${punkteHTML(liste, i, "Was war hier?")}<p class="tf-satz">Ein Haken zählt als leichter Fehler. Wie schwer er war, stellst du darunter ein.</p>${schwer.length ? `<div class="tf-schwere${schwer.length < 3 ? " haftet" : ""}">${schwer.map((t) => schwerHTML(t.x, t.i, true)).join("")}</div>` : ""}${TK.hatZuege(x) ? zugHTML(x, i) : ""}`; };
  function blattHTML(liste, lesen, gps) {
    const orte = liste.filter(TK.istOrt).sort((a, b) => a.s - b.s), mehr = !lesen && a3();
    const kopf = (i, klasse, innen) => (lesen ? `<div class="${klasse}">${innen}</div>` : `<button type="button" class="${klasse}" data-auf="${i}" aria-expanded="${offenTeil === i}">${innen}${AUF_BILD}</button>`);
    const feld = (x, i, teile) => {
      if (lesen || offenTeil !== i) return ""; const n = e(TK.titel(x)), ziele = orte.filter((y) => y.s <= x.s), jetzt = ziele.some((y) => y.n === x.z) ? x.z : 0;
      return `<div class="tf-feld">${TK.istFehler(x.k) ? schwerHTML(x, i) : ""}${!mehr ? "" : TK.istOrt(x) ? stelleHTML(liste, x, i, teile) : punkteHTML(liste, i, x.k === "stop" ? "Wie hast du eingegriffen?" : "Was genau?")}
        ${TK.istOrt(x) ? (!gps ? "" : mitOrt(x) ? `<button type="button" class="tf-feldz weiter" data-ort="${i}"><span>Ort auf der Linie zeigen</span>${WEITER_BILD}</button>` : `<div class="tf-feldz leise">Ohne Ort</div>`) : `<label class="tf-feldz"><span>Gehört zu</span><span class="tf-bezug"><select data-bezug="${i}"><option value="">keiner Stelle</option>${ziele.map((y) => `<option value="${y.n}"${y.n === jetzt ? " selected" : ""}>${e(TK.titel(y))}, Min. ${Math.floor(y.s / 60) + 1}</option>`).join("")}</select>${AUF_BILD}</span></label>`}
        <button type="button" class="tf-feldz rot" data-weg="${i}">${n} löschen</button>${teile && teile.length ? `<p>Die Bewertungen bleiben, dann ohne Stelle.</p>` : ""}</div>`;
    };
    return `<section class="tf-blatt${lesen ? " nurlesen" : ""}">${TK.gruppen(liste).map((g) => {
      if (!g.ort) { const { x, i } = g.teile[0]; return `<div class="tf-gruppe">${kopf(i, "tf-gk", `<span class="tf-gb klein">${TK.schild(x.k)}</span><span class="tf-gt"><b>${trenn(TK.name(x.k))}</b><span>${minute(x)}${orte.length ? ", ohne Stelle" : ""}</span>${leise(punkteZeile(x))}</span>${gradHTML(x)}`)}${feld(x, i)}</div>`; }
      const st = TK.standOrt(liste, g.ort.n);
      return `<div class="tf-gruppe">${kopf(g.i, "tf-gk", `<span class="tf-gb">${TK.bild(g.ort)}</span><span class="tf-gt"><b>${trenn(TK.titel(g.ort))}</b><span>${minute(g.ort)}${((t) => (t ? `, <span class="tf-nb">${t.replace("Korrekturzü", "Korrektur&shy;zü")}</span>` : ""))(zuegeZeile(g.ort))}</span></span><span class="tf-st">${TK.standZeichen(st, hatSchwer(g.teile))}<span>${STAND[st]}</span></span>${lesen ? `<span class="tf-kplatz" data-platz="${g.ort.n}" hidden></span>` : ""}`)}${feld(g.ort, g.i, g.teile)}
        ${g.teile.map(({ x, i }) => kopf(i, "tf-teil", `<span class="tf-ki">${TK.schild(x.k)}</span><span>${trenn(TK.name(x.k))}${leise(punkteZeile(x))}</span>${gradHTML(x)}`) + feld(x, i)).join("")}</div>`;
    }).join("")}</section>`;
  }
  function stellen() {
    const o = fahrt(); if (!o) { zu(); routeDashboard(); return; } if (o.phase !== "auswertung") { TF.weiter(); return; } ansicht = "stellen"; const d = voll("tf-gruen", "Alle Stellen");
    d.innerHTML = `${kopfZurueck("Alle Stellen")}<div class="tf-roll"><p class="tf-klein" id="tfBlattSatz" hidden></p><div id="tfBlatt"></div><p class="tf-hinweis" id="tfHinweis" role="status" hidden></p><div class="tf-ende"><button type="button" id="tfWeiter">Weiterfahren</button><button type="button" class="rot" id="tfVerwerfen">Testfahrt verwerfen</button></div></div>`;
    el("tfZu").addEventListener("click", auswertung); el("tfWeiter").addEventListener("click", weiterfahren);
    el("tfVerwerfen").addEventListener("click", () => { if (!confirm("Diese Testfahrt wirklich verwerfen? Sie ist dann weg.")) return; const x = fahrt(); if (x && x.id === o.id) { weg(K_FAHRT); linieWeg(); } zu(); if (schueler(o.sid)) routeTestfahrt(o.sid); else routeDashboard(); });
    blattMalen();
  }
  // Die aufgeklappte Stelle zeigen. Ist sie höher als der Platz, steht ihr Name oben, damit man immer weiß, worum es geht
  function feldZeigen() {
    const f = document.querySelector("#tfBlatt .tf-feld"), r = f && f.closest(".tf-roll"), k = f && f.previousElementSibling; if (!r || !k) return;
    const hoch = f.getBoundingClientRect().bottom - k.getBoundingClientRect().top > r.clientHeight; (hoch ? k : f).scrollIntoView({ block: hoch ? "start" : "nearest" });
  }
  // Das haftende „Wie schwer?“ wächst mit jedem Bereich: Die gerade angetippte Zeile bleibt darüber sichtbar
  function zeileFrei(b) {
    const h = b && b.closest(".tf-feld").querySelector(".tf-schwere.haftet"), zuviel = h ? b.getBoundingClientRect().bottom - h.getBoundingClientRect().top : 0;
    if (zuviel > 0) b.closest(".tf-roll").scrollTop += Math.ceil(zuviel);
  }
  // Ein zweites Fenster oder die Linie hat die Liste geändert: neu zeichnen, aber nie, solange hier eine Auswahlliste offen sein kann. Aufgeklappt bleibt derselbe Eintrag, nicht dieselbe Nummer.
  let blattWartet = false;
  const auswahlOffen = () => { const a = document.activeElement; return !!a && a.tagName === "SELECT" && !!a.closest("#tfBlatt"); };
  function blattNeu() { if (auswahlOffen()) { blattWartet = true; return; } offenFolgen(); blattMalen(); }
  document.addEventListener("focusout", () => { if (blattWartet) setTimeout(() => { if (blattWartet && ansicht === "stellen") blattNeu(); }, 300); }); // erst nach dem Tipp, der die Auswahl verlassen hat
  const kennung = (x) => JSON.stringify([Number(x.s) || 0, x.k, x.o, x.n, x.z, !!x.e, x.f, x.kz]);
  function offenFolgen() {
    const o = fahrt(), l = o ? eintraege(o) : [], x = offenX; if (offenTeil === null || !x) { offenTeil = null; return; }
    const alle2 = l.map((y, i) => [y, i]).filter(([y]) => (TK.istOrt(x) ? TK.istOrt(y) && y.n === x.n : y.k === x.k && y.s === x.s)), genau = alle2.filter(([y]) => kennung(y) === kennung(x)), t = alle2.length === 1 ? alle2 : genau;
    offenTeil = t.length === 1 ? t[0][1] : null;
  }
  function blattMalen(fokus) {
    const k = el("tfBlatt"), o = fahrt(); if (!k) return; blattWartet = false; if (!o || o.phase !== "auswertung") { stellen(); return; }
    const l = eintraege(o), titel = document.querySelector("#tfVoll .tf-titel h2"), rolle = k.closest(".tf-roll"), oben = rolle.scrollTop; if (titel) titel.textContent = alle(l);
    const satz = el("tfBlattSatz"); satz.hidden = !l.length || !a3(); satz.textContent = `Tippe ${l.some(TK.istOrt) ? "eine Stelle" : "einen Eintrag"} an und hake ab, was war.`;
    offenX = offenTeil === null ? null : l[offenTeil] || null; k.innerHTML = l.length ? blattHTML(l, false, !!o.gps && hatGps) : `<section class="tf-kasten"><span>Nichts eingetragen.</span></section>`; rolle.scrollTop = oben; // die Liste springt beim Abhaken nicht
    // Immer mit dem Stand im Speicher rechnen; in einem zweiten Fenster schon entschieden: nicht wieder anlegen. Steht dort inzwischen etwas anderes: nichts ändern, neu zeichnen
    const aendern = (i, tun) => {
      const x = fahrt(), alt = l[i], y = x && x.eintraege[i]; if (!x || x.id !== o.id || x.phase !== "auswertung") { stellen(); return false; }
      if (!y || kennung(y) !== kennung(alt)) { offenFolgen(); blattMalen(); return false; }
      const neu = tun(x.eintraege, y); if (neu.length > HOECHSTENS && neu.length > x.eintraege.length) { hinweis(`Mehr als ${HOECHSTENS} Einträge gehen nicht.`); return false; }
      x.eintraege = neu; if (merke(x)) hinweis(""); else hinweis(VOLL + "."); return true;
    };
    const an = (attr, art, tun) => k.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener(art, () => tun(+b.dataset[attr], b)));
    an("auf", "click", (i) => { offenTeil = offenTeil === i ? null : i; blattMalen(`[data-auf="${i}"]`); feldZeigen(); });
    an("schwer", "click", (i, b) => { if (aendern(i, (li, y) => { if (b.dataset.wert) y.e = true; else delete y.e; return li; })) blattMalen(`[data-schwer="${i}"][data-wert="${b.dataset.wert}"]`); });
    an("bezug", "change", (i, b) => { if (aendern(i, (li) => TK.umhaengen(li, i, b.value ? Number(b.value) : null))) { blattMalen(`[data-bezug="${i}"]`); feldZeigen(); } });
    an("weg", "click", (i) => { if (aendern(i, (li) => TK.loeschen(li, i))) { offenTeil = null; sperren(); blattMalen(); el("tfVoll").focus({ preventScroll: true }); } });
    an("ort", "click", (i) => linie("stellen", l[i].n));
    // Gewünscht ist das Gegenteil dessen, was hier gezeichnet ist, nicht dessen, was im Speicher steht
    an("punkt", "click", (i, b) => { const c = b.dataset.code; if (aendern(i, (li) => TK.punktSetzen(li, i, c, b.getAttribute("aria-checked") !== "true"))) { if (TK.istOrt(l[i])) offenFolgen(); const da = `[data-punkt="${offenTeil}"][data-code="${c}"]`; blattMalen(da); zeileFrei(k.querySelector(da)); } });
    an("zug", "click", (i, b) => { const w = Number(b.dataset.schritt); if (aendern(i, (li) => TK.zuegeSetzen(li, i, w))) { blattMalen(`[data-zug="${i}"][data-schritt="${w}"]:enabled`); if (!k.contains(document.activeElement)) k.querySelector(`[data-zug="${i}"]:enabled`).focus({ preventScroll: true }); } });
    an("schild", "change", (i, b) => { if (aendern(i, (li) => TK.schildSetzen(li, i, b.value))) blattMalen(`[data-schild="${i}"]`); });
    const f = fokus && k.querySelector(fokus); if (f) f.focus({ preventScroll: true });
  }

  /* ---------- Schnelltasten: welche sechs Schilder in der nächsten Fahrt stehen. Liegt im Handy, je Konto, ohne Schülerdaten; bleibt beim Abmelden ---------- */
  let tastenSid = null, tastenWahl = null, tastenOben = 0; // Schüler, von dem man kam; gewählter Platz (0 bis 5); Rollstand dort
  const tastenAlle = () => { const o = roh(K_TASTEN); return o && !Array.isArray(o) ? o : {}; };
  const meineTasten = () => { try { return TK.tasten(tastenAlle()[uid()]); } catch (x) { return TK.TASTEN.slice(); } }; // Kaputtes stört nie eine Fahrt
  function tastenMerken(l) { // null = wie am Anfang
    const o = tastenAlle(); if (l) o[uid()] = l; else delete o[uid()];
    try { localStorage.setItem(K_TASTEN, JSON.stringify(o)); hinweis(""); return true; } catch (x) { hinweis(VOLL + "."); return false; }
  }
  function tasten(sid) {
    if (sid) { tastenSid = sid; tastenWahl = null; tastenOben = view.scrollTop; } ansicht = "tasten";
    const d = voll("tf-hell tf-tasten", "Schnelltasten"); d.innerHTML = `${kopfZurueck("Schnelltasten")}<p class="tf-nurvor" id="tfPlatz" role="status"></p><div class="tf-tk" id="tfTk"></div><p class="tf-hinweis" id="tfHinweis" role="status" hidden></p>`;
    el("tfZu").setAttribute("aria-label", "Zurück"); el("tfZu").addEventListener("click", tastenZu); tastenMalen(sid ? "" : "wahl");
  }
  function tastenZu() { const sid = tastenSid; zu(); TF.seite(sid, true); view.scrollTop = tastenOben; const b = el("tfTasten"); if (b) b.focus({ preventScroll: true }); }
  // Nur der Inhalt: ohne Tippsperre, damit schnelles Verschieben jeden Tipp zählt
  function tastenMalen(fokus) {
    const k = el("tfTk"); if (!k) return; const l = meineTasten(), w = tastenWahl, o = w === null ? null : l[w], fest = o === "merken";
    k.innerHTML = `<p class="tf-klein tf-tksatz">Tippe auf eine Taste. Dann kannst du sie verschieben oder austauschen.</p>
      <div class="tf-tkfeld" role="group" aria-label="Die sechs Schnelltasten">${l.map((c, i) => `<button type="button" data-taste="${i}" aria-pressed="${i === w}" aria-label="${e(TK.ortName(c))}, Platz ${i + 1} von 6"><i>${i + 1}</i><span class="tf-tkbild">${tastenBild(c)}</span><span class="tf-tkname">${trenn(TK.ortName(c))}</span></button>`).join("")}</div>
      <div class="tf-tkseite"><div class="tf-tkzeile"><span class="tf-klein">${fest ? "Hier merken bleibt immer dabei." : "Gilt ab der nächsten Fahrt."}</span>${l.join() === TK.TASTEN.join() ? "" : '<button type="button" id="tfTastenAnfang">Wie am Anfang</button>'}</div>
      <div class="tf-tkunten"><button type="button" class="tf-leer" id="tfVor6"${w ? "" : " disabled"}>${ZURUECK_BILD}<span>Nach vorn</span></button><button type="button" class="tf-leer" id="tfNach6"${w === null || w === 5 ? " disabled" : ""}><span>Nach hinten</span>${WEITER_BILD}</button><button type="button" class="tf-leer" id="tfTausch"${w === null || fest ? " disabled" : ""}>Austauschen</button></div></div>`;
    const sagen = () => { const i = tastenWahl; el("tfPlatz").textContent = i === null ? "" : `${TK.ortName(meineTasten()[i])}, Platz ${i + 1} von 6`; };
    // In einem zweiten Fenster geändert: erst neu zeichnen
    const gilt = () => { if (meineTasten().join() === l.join()) return true; tastenWahl = null; tastenMalen("wahl"); return false; };
    k.querySelectorAll("[data-taste]").forEach((b) => b.addEventListener("click", () => { if (!gilt()) return; tastenWahl = Number(b.dataset.taste); tastenMalen("wahl"); sagen(); }));
    const schieben = (id, um) => el(id).addEventListener("click", () => { if (!gilt()) return; const n = l.slice(); [n[w], n[w + um]] = [n[w + um], n[w]]; if (tastenMerken(n)) { tastenWahl = w + um; tastenMalen("#" + id); sagen(); } }); schieben("tfVor6", -1); schieben("tfNach6", 1);
    el("tfTausch").addEventListener("click", () => { if (gilt()) tausch(); });
    const a = el("tfTastenAnfang"); if (a) a.addEventListener("click", () => { if (tastenMerken(null)) { tastenWahl = null; tastenMalen("wahl"); el("tfPlatz").textContent = "Wie am Anfang"; } });
    if (!fokus) return; const f = fokus !== "wahl" && k.querySelector(fokus + ":enabled"); (f || k.querySelector('[data-taste][aria-pressed="true"]') || el("tfVoll")).focus({ preventScroll: true });
  }
  function tausch() {
    const l = meineTasten(), w = tastenWahl; if (w === null || l[w] === "merken") return; ansicht = "tausch";
    const d = voll("tf-hell tf-tausch", "Womit austauschen?"); d.innerHTML = `${kopfZurueck("Womit austauschen?")}<div class="tf-roll"><p class="tf-statt">Statt ${e(TK.ortName(l[w]))}</p><p class="tf-klein">Keine Taste frei? Tippe in der Fahrt auf „Hier merken“ und wähle danach aus, was es war.</p>
      <div class="tf-tkwahl" role="group" aria-label="Schilder">${TK.ORTE.filter((x) => !l.includes(x.o)).map((x) => `<button type="button" data-neu="${x.o}"><span class="tf-tkbild">${tastenBild(x.o)}</span><span class="tf-tkname">${trenn(x.name)}</span></button>`).join("")}</div></div>`;
    el("tfZu").setAttribute("aria-label", "Zurück zu den Schnelltasten"); el("tfZu").addEventListener("click", () => tasten());
    d.querySelectorAll("[data-neu]").forEach((b) => b.addEventListener("click", () => {
      const n = meineTasten(), gleich = n.join() === l.join(); n[w] = b.dataset.neu; if (!gleich) tastenWahl = null;
      tasten(); if (gleich && tastenMerken(n)) { tastenMalen("wahl"); el("tfPlatz").textContent = `${TK.ortName(n[w])}, Platz ${w + 1} von 6`; }
    }));
  }

  /* ---------- Gefahrene Linie: nur im Handy, nur bis zur Entscheidung ---------- */
  let linieVon = "auswertung", linieWahl = null; // woher man kam, Nummer der gewählten Stelle
  // Orte neu aus der Linie (zählt auch einen Punkt kurz nach dem Tipp). Nach dem Warten nur auf die frische Fahrt schreiben, nie auf eine entschiedene.
  async function linieHolen(id) {
    const p = await geraet.laden(id), o = fahrt(); if (!o || o.id !== id || o.phase !== "auswertung") return;
    linieDa = { id, punkte: p, stuecke: TG.linie(p) }; let neu = false;
    if (!speichert) { const l = TG.auffrischen(o.eintraege, p); neu = l.some((x, i) => x !== o.eintraege[i]); if (neu) { o.eintraege = l; merke(o); } }
    if (ansicht === "linie") linieMalen(); else if (neu && ansicht === "stellen") blattNeu();
  }
  function linie(von, n) {
    const o = fahrt(); if (!o || o.phase !== "auswertung" || !o.gps || !hatGps) { abgleich(); return; }
    const orte = eintraege(o).filter(TK.istOrt).sort((a, b) => a.s - b.s), erste = orte.find(mitOrt) || orte[0]; linieVon = von; linieWahl = n || (erste ? erste.n : null); ansicht = "linie";
    const d = voll("tf-gruen tf-liniensicht", "Gefahrene Linie");
    d.innerHTML = `${kopfZurueck("Gefahrene Linie")}<div class="tf-lbild" id="tfLinieBild"></div><p class="tf-klein tf-lsatz" id="tfLinieSatz"></p><section class="tf-ortfeld" id="tfOrtFeld"></section>`;
    el("tfZu").setAttribute("aria-label", "Zurück"); el("tfZu").addEventListener("click", linieZu);
    el("tfLinieBild").addEventListener("click", (ev) => { const c = ev.target.closest("[data-stelle]"); if (c) { linieWahl = Number(c.dataset.stelle); linieMalen(); } });
    linieMalen(); if (!linieDa || linieDa.id !== o.id) linieHolen(o.id);
  }
  function linieZu() { if (linieVon !== "stellen") { auswertung(); return; } stellen(); feldZeigen(); }
  function linieMalen(fokus) {
    const o = fahrt(), feld = el("tfOrtFeld"); if (!feld) return; if (!o || o.phase !== "auswertung") { abgleich(); return; }
    const l = eintraege(o), orte = l.filter(TK.istOrt).sort((a, b) => a.s - b.s), da = linieDa && linieDa.id === o.id ? linieDa : null, was = !!da && (da.stuecke.length > 0 || orte.some(mitOrt));
    let i = orte.findIndex((x) => x.n === linieWahl); if (i < 0 && orte.length) { i = 0; linieWahl = orte[0].n; } const x = orte[i], alt = TG.abgelaufen(o.zuletzt, TG.LINIE_TAGE, Date.now());
    el("tfLinieSatz").innerHTML = !was ? "" : punkt(da.stuecke.length ? "Die Linie wird nach deiner Entscheidung gelöscht." : alt && `Die Linie ist nach ${TG.LINIE_TAGE} Tagen gelöscht.`, da.stuecke.length > 1 && "Lücken: Dort gab es kein GPS oder die App war nicht offen.");
    feld.hidden = !was;
    if (was && !x) feld.innerHTML = `<p class="tf-ortleer">Keine Stelle eingetragen.</p>`;
    else if (was) {
      const geht = TG.moeglich(da.punkte, x.g), v = (x.g && x.g.v) || 0;
      feld.innerHTML = `<div class="tf-blaettern"><button type="button" class="tf-x" id="tfVor" aria-label="Vorige Stelle"${i ? "" : " disabled"}>${ZURUECK_BILD}</button><span class="tf-gb">${TK.bild(x)}</span><span class="tf-gt" role="status"><b>${trenn(TK.titel(x))}</b><span>${minute(x)}</span></span><button type="button" class="tf-x" id="tfNach" aria-label="Nächste Stelle"${i < orte.length - 1 ? "" : " disabled"}>${WEITER_BILD}</button></div>
        <div class="tf-ortmehr">${!mitOrt(x) ? `<p class="tf-ortleer">${alt && !x.g ? "Der Ort ist schon gelöscht." : "Hier gab es kein GPS."}</p>` : `<span id="tfSpaet">Zu spät getippt?</span><div class="tf-wahl tf-seg" role="group" aria-labelledby="tfSpaet">${TG.VERSATZ.map((w) => `<button type="button" data-versatz="${w}" aria-pressed="${w === v}"${geht[w] ? "" : " disabled"}${w ? ` aria-label="${w} Sekunden"` : ""}>${w ? w + " s" : "nein"}</button>`).join("")}</div>
        <a class="tf-maps" id="tfMaps" href="${e(TG.kartenUrl(x.g.p))}" target="_blank" rel="noopener noreferrer">In Google Maps öffnen</a>`}</div>`;
      const blaettern = (id, wohin) => el(id).addEventListener("click", () => { linieWahl = orte[wohin].n; linieMalen("#" + id); }); blaettern("tfVor", i - 1); blaettern("tfNach", i + 1);
      feld.querySelectorAll("[data-versatz]").forEach((b) => b.addEventListener("click", () => versetzen(o.id, x.n, Number(b.dataset.versatz))));
    }
    linieBild(); const f = fokus && feld.querySelector(fokus); if (f) (f.disabled ? el("tfVoll") : f).focus({ preventScroll: true });
  }
  // Nach dem Feld darunter, denn das Bild füllt den Rest
  function linieBild() {
    const k = el("tfLinieBild"), o = fahrt(); if (!k || !o) return; const da = linieDa && linieDa.id === o.id ? linieDa : null, l = eintraege(o), r = k.getBoundingClientRect();
    const stellen = l.filter(TK.istOrt).map((x) => { const g = TK.gruppen(l).find((y) => y.ort === x); return { x, p: x.g && x.g.p, stand: TK.standOrt(l, x.n), e: !!g && hatSchwer(g.teile) }; });
    k.innerHTML = !da ? `<p role="status">Linie wird geladen</p>` : TG.bild(da.stuecke, stellen, { w: Math.round(r.width) || 328, h: Math.round(r.height) || 300, wahl: linieWahl }) || `<p>${TG.abgelaufen(o.zuletzt, TG.LINIE_TAGE, Date.now()) ? `Die Linie ist nach ${TG.LINIE_TAGE} Tagen gelöscht.` : "Auf dieser Fahrt gab es kein GPS." + (geraet.stufe() === "gesperrt" ? " Erlaube der App den Standort, dann klappt es beim nächsten Mal." : "")}</p>`;
  }
  window.addEventListener("resize", () => { if (ansicht === "linie") linieBild(); });
  // Ändert nur den Ort, nie Zeit, Bezug oder Nachweis. Lesen, rechnen und schreiben ohne Warten dazwischen.
  function versetzen(id, n, v) {
    const o = fahrt(); if (speichert) return; if (!o || o.id !== id || o.phase !== "auswertung") { abgleich(); return; }
    const x = o.eintraege.find((y) => TK.istOrt(y) && y.n === n), g = x && x.g && linieDa ? TG.versetzen(linieDa.punkte, x.g, v) : null;
    if (g && g !== x.g) { x.g = g; if (!merke(o)) toast(VOLL + "."); } linieMalen(`[data-versatz="${v}"]`);
  }

  /* ---------- Nachweis (prüfungsreif) ---------- */
  function pflichtText(o) { // Hilfe zum Haken: was im Ausbildungsplan steht
    const s = schueler(o.sid); try { return s && s.plan && s.plan.sonder ? "Im Ausbildungsplan: " + sonderDefFuer(s).map((d) => `${d.label.replace("fahrt", "")} ${sfCount(s.plan.sonder[d.key])} von ${d.soll}`).join(", ") : ""; } catch (x) { return ""; }
  }
  const gruenKopf = (name, kl, reif) => `<div class="tf-gross${reif ? "" : " runde"}"><b>${reif ? "Prüfungsreif" : "Noch eine Runde"}</b><span>${e(name)}, Klasse ${e(kl)}</span></div>`;
  const zeilen = (l) => `<section class="tf-kasten tf-daten">${l.filter((x) => x[1]).map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join("")}</section>`;
  const ich = () => (prof() && String(prof().name || "").trim()) || "Fahrlehrer";
  // Was gespeichert würde. Ändert es sich, während hier unterschrieben wird, gelten die Unterschriften nicht mehr
  let nachweisVon = ""; const nachweisStand = (o) => o.id + JSON.stringify(TK.sauberListe(o.eintraege, o.gefahren));
  function nachweisAlt(o) { if (nachweisStand(o) === nachweisVon) return false; auswertung(); hinweis("Die Fahrt wurde geändert. Bitte noch einmal ansehen und neu unterschreiben."); return true; }
  function nachweis() {
    const o = fahrt(); if (!o) return; ansicht = "nachweis"; nachweisVon = nachweisStand(o); const z = TK.zaehlen(o.eintraege), d = voll("tf-hell", "Nachweis der Prüfungsreife"), achtung = [z.erheblich && (z.erheblich === 1 ? "einen erheblichen Fehler" : z.erheblich + " erhebliche Fehler"), z.stop && (z.stop === 1 ? "einen Eingriff" : z.stop + " Eingriffe")].filter(Boolean).join(" und ");
    d.innerHTML = `${kopfZurueck("Nachweis")}<div class="tf-roll">${gruenKopf(o.name, o.klasse, true)}
      ${achtung ? `<section class="tf-kasten tf-achtung"><b>In dieser Fahrt gab es ${achtung}.</b><span>Du entscheidest, ob ${e(vorname(o.name))} trotzdem bereit ist.</span></section>` : ""}
      ${zeilen([["Testfahrt", TK.wann(o.beginn, o.ende)], ["Gefahren", TK.minuten(o.gefahren)], ["Ergebnis", e(TK.ergebnisText(eintraege(o)))], ["Fahrlehrer", e(ich())]])}${TK.sauberListe(o.eintraege, o.gefahren).some((x) => x.f || "kz" in x) ? `
      <p class="tf-klein">Die Einzelheiten stehen unter „${alle(o.eintraege)}“.</p>` : ""}
      <section class="tf-kasten"><label class="tf-haken"><input type="checkbox" id="tfFz"><span>Mindestens ${o.soll.fahrzeit} Minuten waren reine Fahrzeit, ohne Übungen im Stand</span></label>
      ${o.umschreiber ? "" : `<label class="tf-haken"><input type="checkbox" id="tfPf"><span>Überland, Autobahn und Nacht sind gefahren<small>${e(pflichtText(o))}</small></span></label>`}</section>
      ${[["Fahrlehrer", "L"], ["Schüler", "S"]].map(([n, k]) => `<section class="tf-kasten tf-sig"><div><b>Unterschrift ${n}</b><button type="button" data-leer="${k}" hidden>Nochmal</button></div><span class="tf-hier">Hier unterschreiben</span><canvas id="tfSig${k}" aria-label="Unterschrift ${n}, hier mit dem Finger unterschreiben"></canvas></section>`).join("")}
      <p class="tf-klein">Danach ist der Nachweis fest gespeichert. Er bleibt ${jahre()} und lässt sich nicht ändern oder löschen.</p></div>
      <footer class="tf-fuss"><p class="tf-hinweis" id="tfHinweis" role="status" hidden></p><button type="button" class="tf-voll" id="tfSpeichern">Speichern</button></footer>`;
    const [L, S] = ["L", "S"].map((k) => { const c = el("tfSig" + k), feld = c.closest(".tf-sig"), zeig = (da) => { feld.querySelector(".tf-hier").hidden = da; feld.querySelector("[data-leer]").hidden = !da; }; c.addEventListener("pointerdown", () => zeig(true)); feld.querySelector("[data-leer]").addEventListener("click", () => zeig(false)); return KompassUnterschrift(c); }); sig = [L, S];
    d.querySelectorAll("[data-leer]").forEach((b) => b.addEventListener("click", () => (b.dataset.leer === "L" ? L : S).leeren()));
    el("tfZu").addEventListener("click", nachweisZu);
    el("tfSpeichern").addEventListener("click", () => {
      const jetzt = fahrt(); if (jetzt && jetzt.phase === "auswertung" && nachweisAlt(jetzt)) return;
      const pf = el("tfPf"), a = { dauer_s: o.gefahren, soll: o.soll, fahrzeit_ok: el("tfFz").checked, fahrten: o.umschreiber ? "entfaellt" : pf.checked ? "ja" : null, sigL: L.hatInhalt(), sigS: S.hatInhalt() }, f = TK.fehlt(a);
      if (f.length) { hinweis("Es fehlt noch: " + f.join(", ")); return; }
      fertig("reif", { fahrzeit_ok: true, fahrten: a.fahrten, unterschrift_lehrer: L.jpeg(), unterschrift_schueler: S.jpeg() });
    });
  }
  function nachweisZu() { if (((sig && sig.some((x) => x.hatInhalt())) || document.querySelector("#tfVoll .tf-haken :checked")) && !confirm("Zurück zur Strecke? Haken und Unterschriften sind dann weg.")) return; auswertung(); }
  async function fertig(ergebnis, mehr) {
    const o = fahrt(); if (speichert) return; if (!o || o.phase !== "auswertung") { abgleich(); return; } if (TK.zuAlt(o.beginn)) { hinweis(ZU_ALT); return; } if (kernZuAlt(o)) { hinweis(NEU_LADEN); return; } speichert = true; // in einem zweiten Fenster schon entschieden oder weitergefahren
    try {
      const p = Object.assign({ id: o.id, schueler_id: o.sid, klasse: o.klasse, beginn: o.beginn, ende: o.ende, dauer_s: o.gefahren, ergebnis, eintraege: TK.sauberListe(o.eintraege, o.gefahren).slice(0, HOECHSTENS) }, mehr || {});
      const orte = o.gps && hatGps ? TG.zumSenden(o.eintraege, p.eintraege) : [];
      const x = { p, name: o.name, lehrer: ich(), soll: o.soll }, q = offen().filter((y) => y.p.id !== o.id);
      if (!schreib(K_OFFEN, { liste: q.concat([x]) })) { // Handy voll: direkt senden, sonst bleibt alles offen
        const sb = supa(); let r = null; try { r = sb && (await sb.rpc("pruefungs_testfahrt_speichern", { p })); } catch (f) {}
        if (!r || r.error) { hinweis("Nicht gespeichert: Der Speicher im Handy ist voll und der Server ist nicht erreichbar."); return; }
        angekommen(x);
      }
      weg(K_FAHRT);
      if (orte.length && !TG.abgelaufen(o.ende, ortFrist(), Date.now())) schreib(K_ORTE, { liste: orteOffen().filter((y) => y.id !== o.id).concat([{ id: o.id, ende: o.ende, orte }]) }); // Handy voll: ohne Orte weiter, der Nachweis geht vor
      linieWeg(); zu();
      const s = schueler(o.sid), n = offen().length; if (s) routeTestfahrt(o.sid); else routeDashboard();
      const lauf = nachweiseSenden(); lauf.then(orteSenden);
      await Promise.race([lauf, new Promise((r) => setTimeout(r, 6000))]);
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
      ${zeilen([["Testfahrt", TK.wann(f.beginn, f.ende)], ["Gefahren", TK.minuten(f.dauer_s)], ["Ergebnis", e(TK.ergebnisText(eintraege(f)))], ["Fahrlehrer", e(f.fahrlehrer_name)], reif ? ["Vom Fahrlehrer bestätigt", `Mindestens ${Number(f.fahrzeit_min) || 0} Minuten reine Fahrzeit${f.fahrten === "ja" ? "; Überland, Autobahn und Nacht gefahren" : ""}`] : ["", ""]])}
      ${reif ? `<section class="tf-kasten tf-sigbild" id="tfBilder"><span>Unterschriften laden</span></section>` : ""}
      <section class="tf-kasten tf-wiese">${strasseHTML(eintraege(f), f.dauer_s)}</section>
      ${eintraege(f).length ? blattHTML(eintraege(f), true) + `<div id="tfOrte" data-tf="${e(f.id)}"></div>` : ""}
      ${reif && !f.wartet ? `<p class="tf-klein">Fest gespeichert. Der Nachweis bleibt ${jahre()}.</p>` : (f.wartet && f.fehler) || (!f.wartet && !reif && meins) ? `<button type="button" class="tf-leer rot" id="tfLoeschen">Testfahrt löschen</button>` : ""}</div>`;
    const n = el("tfNochmal"); if (n) n.addEventListener("click", async () => { n.disabled = true; await TF.senden(true); const g2 = offen().find((x) => x.p.id === id); toast(!g2 ? "Gespeichert" : g2.fehler ? "Der Server hat wieder abgelehnt." : "Gerade keine Verbindung."); if (n.isConnected) TF.ansehen(id); });
    const l = el("tfLoeschen"); if (l) l.addEventListener("click", () => loeschen(f));
    if (reif) bilder(f); orteZeigen(f);
  };
  // Orte einer gespeicherten Fahrt: nur anzeigen, nie im Handy ablegen. Wer sie sehen darf, entscheidet allein der Server.
  async function orteZeigen(f, leer) { // leer: gerade gelöscht, nicht erst nachfragen
    const k = el("tfOrte"), u = uid(); if (!k || k.dataset.tf !== f.id || !hatGps || !eintraege(f).some(TK.istOrt)) return; const nr = (k.dataset.lauf = String(Number(k.dataset.lauf || 0) + 1));
    const zeig = (orte, satz, loeschbar) => {
      const je = new Map((orte || []).map((x) => [Number(x.n), [Number(x.lat), Number(x.lon)]]));
      document.querySelectorAll("#view .tf-blatt [data-platz]").forEach((s) => { const n = Number(s.dataset.platz), p = je.get(n); s.hidden = !je.size; /* leer bleibt der Platz stehen, damit die Zeilen fluchten */ s.innerHTML = p && p.every(Number.isFinite) ? `<a data-karte="${n}" href="${e(TG.kartenUrl(p))}" target="_blank" rel="noopener noreferrer">Karte</a>` : ""; });
      k.innerHTML = satz ? `<p class="tf-klein">${e(satz)}</p>${loeschbar ? `<button type="button" class="tf-textlink rot" id="tfOrteWeg">Orte jetzt löschen</button>` : ""}` : "";
      const b = el("tfOrteWeg"); if (b) b.addEventListener("click", () => orteLoeschen(f, b));
    };
    if (leer) { zeig(); return; }
    const w = orteOffen().find((x) => x.id === f.id); if (w && w.weg) { zeig(null, ORTE_SPAETER); return; } if (w) { zeig(w.orte, "Die Orte werden noch übertragen.", true); return; }
    if (f.wartet || !ortAn()) { zeig(); return; }
    let r; try { r = await supa().rpc("pruefungs_testfahrt_orte_lesen", { p_id: f.id }); } catch (x) { r = { error: { code: "" } }; }
    if (!k.isConnected || k.dataset.lauf !== nr || uid() !== u) return;
    const d = r.data || {}, nurKurz = (t) => `Orte gibt es nur ${t} Tage lang.`;
    if (r.error) zeig(null, r.error.code ? "" : TG.abgelaufen(f.ende, stand().ortTage, Date.now()) ? nurKurz(stand().ortTage) : "Orte lassen sich nur mit Internet zeigen.");
    else if (d.stand === "da" && Array.isArray(d.orte)) zeig(d.orte, `Orte sichtbar bis ${tag(d.bis)}. Danach werden sie von selbst gelöscht.`, f.fahrlehrer_id === u || (prof() || {}).rolle === "super_admin");
    else zeig(null, d.stand === "abgelaufen" && d.tage > 0 ? nurKurz(Number(d.tage)) : "");
  }
  const ORTE_SPAETER = "Die Orte werden gelöscht, sobald Internet da ist.";
  async function orteLoeschen(f, b) {
    if (!confirm("Die Orte dieser Fahrt jetzt löschen? Die Testfahrt selbst bleibt.")) return;
    // Liegt der Nachweis noch im Handy, war auch kein Ort unterwegs. Sonst zählt nur, was der Server bestätigt: Auch ein Ort, der hier noch wartet, kann dort schon angekommen sein.
    const u = uid(), rest = orteOffen().filter((x) => x.id !== f.id), l = offen().some((x) => x.p.id === f.id) ? rest : rest.concat([{ id: f.id, ende: f.ende, weg: true }]);
    if (!orteSchreiben(l) && (weg(K_LISTE), !orteSchreiben(l))) { toast(VOLL + "."); return; }
    b.disabled = true; ortNein = "";
    if (l !== rest) await Promise.race([ortLauf ? ortLauf.then(orteSenden) : orteSenden(), new Promise((r) => setTimeout(r, 6000))]);
    if (uid() !== u) return; const wartet = orteOffen().some((x) => x.id === f.id);
    toast(ortNein || (wartet ? ORTE_SPAETER : "Orte gelöscht")); orteZeigen(f, !wartet && !ortNein);
  }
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
    orteRaus(f.id);
    toast("Gelöscht"); if (!schueler(f.schueler_id)) routeDashboard(); else if (_navStack.length > 1 && _navStack[_navStack.length - 2].name === "routeTestfahrt") navZurueck(); else routeTestfahrt(f.schueler_id);
  }

  /* ---------- Zurück-Taste (true = erledigt) ---------- */
  TF.zurueck = () => {
    if (!TF.offen()) return false;
    if (ansicht === "fahrt") zahlen("Zum Beenden erst auf Pause tippen"); else if (ansicht === "pause") schliessen(); else if (ansicht === "stellen") auswertung(); else if (ansicht === "nachweis") nachweisZu(); else if (ansicht === "linie") linieZu(); else if (ansicht === "tausch") tasten(); else if (ansicht === "tasten") tastenZu(); else if (ansicht === "auswertung") schliessen();
    return true; // Frage nach dem Ausfall: muss beantwortet werden
  };

  /* ---------- Aussehen ---------- */
  const css = document.createElement("style"); css.id = "tf-css"; css.textContent = `
.tf-seite,.tf-seite *:not(svg):not(svg *),#tfVoll,#tfVoll *:not(svg):not(svg *),.tf-karte,.tf-karte *:not(svg):not(svg *){font-family:"Manrope",system-ui,sans-serif !important;}
#tfVoll .tf-tafel,#tfVoll .tf-tafel *,.tf-seite .tf-gross,.tf-seite .tf-gross *,#tfVoll .tf-gross,#tfVoll .tf-gross *{font-family:"Barlow","Manrope",system-ui,sans-serif !important;}.tf-zahl{font-family:"Barlow","Manrope",system-ui,sans-serif !important;font-weight:700;}
.tf-li{display:block;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;}
/* Karte in der Akte */
.tf-karte{--tf-gut:#1E7A45;--tf-gelb:#A86A00;display:flex;align-items:center;gap:12px;width:100%;min-height:64px;margin-top:12px;padding:10px 12px 10px 14px;text-align:left;background:var(--surface);color:var(--txt);border:1px solid var(--line);border-radius:14px;}
.tf-karte-bild{flex:0 0 40px;height:40px;}.tf-karte-bild svg{width:100%;height:100%;display:block;}.tf-karte>.tf-li{flex:0 0 20px;width:20px;height:20px;opacity:.6;}
.tf-karte-t{flex:1;min-width:0;overflow-wrap:anywhere;}.tf-karte-t b{display:block;font-size:15.5px;font-weight:600;line-height:1.35;}.tf-karte-t span{display:block;font-size:13.5px;font-weight:500;line-height:1.4;color:var(--muted);}
.tf-karte.tf-jetzt{border-color:#2F6B47;}.tf-jetzt .tf-karte-t span{color:#2F6B47;font-weight:600;}body:not(.light) .tf-karte.tf-jetzt{border-color:#8FD6A8;}body:not(.light) .tf-jetzt .tf-karte-t span{color:#8FD6A8;}
/* Farben: Seiten (Startseite, Ansehen) und Vollbild */
.tf-seite,#tfVoll{--tf-k:#fff;--tf-r:#DCE2DD;--tf-t:#24242A;--tf-t2:#53585A;--tf-g:#2F6B47;--tf-rot:#A3161B;--tf-feld:#F2F6F2;--tf-gut:#1E7A45;--tf-gelb:#A86A00;--tf-wiese:#DCEADD;font-weight:500;color:var(--tf-t);}
body:not(.light) .tf-seite,body:not(.light) #tfVoll:not(.tf-dunkel){--tf-k:#263029;--tf-r:#3B4A40;--tf-t:#EEF2EE;--tf-t2:#B4C0B7;--tf-g:#8FD6A8;--tf-rot:#F6A79F;--tf-feld:#2F3B33;--tf-gut:#6FD39A;--tf-gelb:#E9B04A;--tf-wiese:#1B2620;}
.tf-seite{display:flex;flex-direction:column;gap:12px;}
#tfVoll{position:fixed;inset:0;z-index:50;display:flex;flex-direction:column;overflow:hidden;-webkit-user-select:none;user-select:none;--tf-asphalt:#3A4048;--tf-rand:#35463E;--tf-strich:rgba(255,255,255,.88);--tf-fein:rgba(255,255,255,.2);--tf-teil:53%;}
#tfVoll[hidden],#tfVoll [hidden],.tf-seite [hidden]{display:none !important;}#tfVoll:focus{outline:none;}#tfVoll button,.tf-seite button{color:inherit;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;}
#tfVoll.tf-gruen,#tfVoll.tf-hell{background:var(--tf-wiese);}
#tfVoll.tf-dunkel{color:#fff;background:var(--tf-asphalt);--tf-gut:#8BE3AE;--tf-gelb:#F2B632;}
#tfVoll.tf-fahrt,#tfVoll.tf-pause{background:linear-gradient(90deg,var(--tf-rand) var(--tf-teil),var(--tf-strich) var(--tf-teil),var(--tf-strich) calc(var(--tf-teil) + 2px),var(--tf-asphalt) calc(var(--tf-teil) + 2px));}
.tf-karte:focus-visible,.tf-seite button:focus-visible,#tfVoll button:focus-visible,#tfVoll select:focus-visible{outline:2px solid #0B57A4;outline-offset:2px;}body:not(.light) .tf-seite button:focus-visible,body:not(.light) #tfVoll button:focus-visible,#tfVoll.tf-dunkel button:focus-visible{outline-color:#FFD100;}
/* Fahrt */
.tf-kopf{display:flex;align-items:center;min-height:62px;box-sizing:border-box;padding:calc(7px + env(safe-area-inset-top)) 0 6px;background:var(--tf-asphalt);border-bottom:1px solid var(--tf-fein);}
.tf-wer{flex:0 0 var(--tf-teil);box-sizing:border-box;min-width:0;padding:0 8px 0 16px;}.tf-wer b{display:block;font-size:16px;font-weight:600;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}.tf-wer span,.tf-uhr span{display:block;font-size:13px;line-height:1.35;color:rgba(255,255,255,.78);}
.tf-uhr{flex:1;min-width:0;padding-left:14px;}.tf-uhr b{display:block;font-size:23px;font-weight:500;line-height:1.1;letter-spacing:-.02em;font-variant-numeric:tabular-nums;}.tf-uhr .voll{color:#8BE3AE;font-weight:600;}
#tfVoll .tf-pauseknopf{flex:0 0 48px;width:48px;height:48px;margin-right:10px;padding:2px;background:none;border:0;border-radius:24px;}.tf-pauseknopf svg{width:44px;height:44px;stroke-width:1.25;}
.tf-zonen{flex:1;min-height:0;display:flex;}
.tf-rand{flex:0 0 var(--tf-teil);box-sizing:border-box;display:grid;grid-template:repeat(3,minmax(0,1fr))/repeat(2,minmax(0,1fr));padding:8px 1px 4px;}
.tf-bahn{flex:1;min-width:0;display:grid;grid-template:repeat(6,minmax(0,1fr))/minmax(0,1fr);margin-left:2px;}
.tf-schild{container-type:size;position:relative;min-width:0;min-height:0;padding:0;background:none;border:0;border-radius:10px;transition:background .12s;}
.tf-schild:active,.tf-wert:active{background:rgba(255,255,255,.12) !important;}
.tf-steht{position:absolute;inset:0;margin:auto;max-height:196px;display:flex;flex-direction:column;align-items:center;}
.tf-steht::before{content:"";position:absolute;top:12%;bottom:0;left:50%;width:3px;margin-left:-1.5px;background:linear-gradient(90deg,#8E999C,#D5DBDC 45%,#8E999C);}.breit .tf-steht::before{top:calc((100% - 46px)*.24);}
.tf-steht::after{content:"";position:absolute;bottom:0;left:50%;width:26px;height:1px;margin-left:-13px;background:rgba(255,255,255,.28);}
.tf-bild{position:relative;flex:none;width:min(80cqw,calc(100cqh - 54px),108px);aspect-ratio:1;display:block;}.tf-bild svg{display:block;width:100%;height:100%;}.breit .tf-bild{display:flex;align-items:center;}.breit .tf-bild svg{flex:none;width:116%;height:auto;margin:0 -8%;}
.tf-tafel{position:relative;flex:none;letter-spacing:-.01em;display:flex;align-items:center;justify-content:center;max-width:100%;min-height:36px;margin-top:4px;padding:1px 0 2px;box-sizing:border-box;background:var(--tf-rand);font-size:14.5px;font-weight:500;line-height:1.14;text-align:center;text-wrap:balance;transition:color .14s;}.tf-tafel>span{min-width:0;}
.tf-tafel::after{content:"";position:absolute;left:50%;bottom:-3px;width:min(44px,100%);height:2px;transform:translateX(-50%);border-radius:1px;background:transparent;transition:background .14s;}
.dran .tf-tafel{color:#FFD100;}.dran .tf-tafel::after{background:#FFD100;}
.tf-zahl2{position:absolute;top:-3px;right:-5px;min-width:21px;height:21px;padding:0 5px;box-sizing:border-box;border-radius:11px;background:#fff;color:#24242A;font-size:12.5px;font-weight:600;font-style:normal;line-height:21px;text-align:center;font-variant-numeric:tabular-nums;}
.tf-wert{display:flex;align-items:center;gap:7px;min-width:0;min-height:0;padding:0 2px 0 8px;background:none;border:0;text-align:left;font-size:14.5px;font-weight:500;letter-spacing:-.01em;line-height:1.2;transition:background .12s;}.tf-wert+.tf-wert{border-top:1px solid rgba(255,255,255,.13);}
.tf-kreis{position:relative;flex:none;width:48px;height:48px;}.tf-kreis svg{display:block;width:100%;height:100%;}.tf-wort{min-width:0;}
.tf-unten{display:flex;flex-direction:column;padding:0 12px calc(14px + env(safe-area-inset-bottom));background:var(--tf-asphalt);border-top:1px solid var(--tf-fein);}
.tf-leiste{display:flex;align-items:center;box-sizing:border-box;min-height:56px;padding:4px 0;}
.tf-letztbild{flex:0 0 38px;width:38px;height:38px;margin-right:10px;}.tf-letztbild svg{display:block;width:100%;height:100%;}
.tf-letzt{flex:1;min-width:0;font-size:14.5px;line-height:1.25;overflow-wrap:break-word;}.tf-letzt b{display:block;font-weight:600;}.tf-letzt span{display:block;font-size:13px;color:rgba(255,255,255,.8);}
#tfVoll .tf-schwer{flex:none;height:48px;padding:0;background:none;border:0;}.tf-schwer span{display:flex;align-items:center;gap:5px;padding:6px 12px;border:1.25px solid rgba(255,255,255,.5);border-radius:17px;font-size:13.5px;font-weight:500;line-height:19px;transition:background .12s;}.tf-schwer svg{display:none;width:15px;height:15px;stroke-width:2.6;}
.tf-schwer[aria-pressed=true] span{background:#C4161C;border-color:#fff;font-weight:600;}.tf-schwer[aria-pressed=true] svg{display:block;}
#tfVoll .tf-rueck{flex:0 0 48px;width:48px;height:48px;margin:0 -6px 0 10px;padding:12px;background:none;border:0;border-radius:24px;}.tf-rueck svg{width:24px;height:24px;}
#tfVoll .tf-eingriff{position:relative;flex:none;min-height:64px;display:flex;align-items:center;justify-content:center;gap:12px;border:0;border-radius:14px;background:#B3171D;font-size:19px;font-weight:600;transition:background .12s;}#tfVoll .tf-eingriff:active{background:#8F1015;}.tf-eingriff svg{width:40px;height:40px;}.tf-eingriff .tf-zahl2{position:static;min-width:24px;height:24px;line-height:24px;border-radius:12px;font-size:13.5px;color:#A3161B;}
/* Pause, Ausfallfrage */
.tf-pause .tf-wer{flex:1;}.tf-pause .tf-x{margin-right:8px;}.tf-mitte{flex:1;min-height:0;display:flex;}
.tf-haelt{flex:none;width:calc(var(--tf-teil) + 2px);min-height:0;overflow:hidden;}.tf-haelt svg{display:block;width:100%;height:100%;}
.tf-ruhe{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;padding:0 12px 0 20px;}.tf-ruhe h2{margin:0;font-size:26px;font-weight:600;letter-spacing:-.02em;line-height:1.2;}.tf-ruhe b{margin-top:14px;font-size:23px;font-weight:500;letter-spacing:-.02em;line-height:1.2;font-variant-numeric:tabular-nums;}.tf-ruhe span{font-size:14px;line-height:1.45;color:rgba(255,255,255,.8);}.tf-ruhe span+span{margin-top:14px;}
.tf-pause .tf-unten{gap:10px;padding-top:14px;}.tf-pause .tf-hinweis{margin:0;border-radius:0;}
.tf-voll,.tf-leer{min-height:56px;padding:6px 14px;box-sizing:border-box;border-radius:14px;font-size:16.5px;font-weight:600;line-height:1.25;}
#tfVoll .tf-voll,.tf-seite .tf-voll{background:#24242A;color:#fff;border:0;}#tfVoll.tf-dunkel .tf-voll,body:not(.light) .tf-seite .tf-voll,body:not(.light) #tfVoll .tf-voll{background:#fff;color:#24242A;}
#tfVoll .tf-leer,.tf-seite .tf-leer{background:transparent;border:1.25px solid var(--tf-t);}#tfVoll.tf-dunkel .tf-leer{border-color:rgba(255,255,255,.55);}#tfVoll.tf-gruen .tf-leer{background:rgba(255,255,255,.5);}body:not(.light) #tfVoll.tf-gruen .tf-leer{background:transparent;}.tf-seite .tf-leer.rot{color:var(--tf-rot);border-color:var(--tf-rot);}
#tfVoll.tf-frage{align-items:center;justify-content:center;padding:20px;box-sizing:border-box;}.tf-frage-k{width:100%;max-width:380px;display:flex;flex-direction:column;gap:12px;font-size:16.5px;line-height:1.4;}.tf-frage-k b{font-size:22px;font-weight:600;letter-spacing:-.01em;line-height:1.25;}.tf-frage-k .tf-voll{margin-top:12px;}
/* Auswertung */
.tf-titel{flex:none;display:flex;align-items:center;gap:6px;box-sizing:border-box;padding:calc(10px + env(safe-area-inset-top)) 8px 4px 18px;}.tf-titel>div{flex:1;min-width:0;}.tf-titel h2{margin:0;font-size:22px;font-weight:600;letter-spacing:-.02em;line-height:1.25;}.tf-titel span{display:block;font-size:14px;line-height:1.35;color:var(--tf-t2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}.tf-titel>.tf-x:first-child{margin-left:-12px;}
#tfVoll .tf-x{flex:0 0 48px;width:48px;height:48px;padding:12px;background:none;border:0;border-radius:24px;}.tf-x svg{width:24px;height:24px;}
.tf-aus{flex:1;min-height:0;display:flex;flex-direction:column;overflow-y:auto;-webkit-overflow-scrolling:touch;}
.tf-zahlen{flex:none;margin:4px 16px 0;padding:12px 4px;background:var(--tf-k);border-radius:16px;}
.tf-zwei{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 28px;padding:0 14px 8px;}.tf-zwei b{margin-right:1px;font-size:25px;font-weight:500;line-height:1.2;letter-spacing:-.03em;font-variant-numeric:tabular-nums;}.tf-zwei span{font-size:14px;color:var(--tf-t2);}
.tf-stand4{display:grid;grid-template-columns:.85fr 1fr 1.12fr 1fr;padding-top:10px;border-top:1px solid var(--tf-r);}.tf-stand4>div{min-width:0;text-align:center;font-size:13px;line-height:1.2;color:var(--tf-t2);}.tf-stand4>div>div{display:flex;align-items:center;justify-content:center;gap:6px;margin-bottom:3px;color:var(--tf-t);}.tf-stand4 b{font-size:18px;font-weight:600;font-variant-numeric:tabular-nums;}.tf-stand4 svg,.tf-st svg{flex:none;display:block;width:22px;height:22px;}.tf-stand4 .null b{font-weight:500;color:var(--tf-t2);}.tf-stand4 .null svg{opacity:.5;}
.tf-saetze{margin-top:10px;padding:9px 14px 0;border-top:1px solid var(--tf-r);font-size:14px;line-height:1.45;}.tf-saetze span{display:block;}.tf-saetze .tf-ernst,.tf-blatt small.tf-ernst{color:var(--tf-rot);font-weight:600;}
.tf-strecke{flex:1 1 auto;min-height:150px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:6px 14px 4px;}.tf-strasse{display:block;width:100%;height:auto;}.tf-strecke .tf-strasse{flex:1 1 0;min-height:0;height:100%;max-height:340px;}.tf-weitere{flex:none;margin:2px 0 0;text-align:center;font-size:13px;line-height:1.35;color:#53585A;}
body:not(.light) .tf-strecke{margin:10px 16px;background:#C3D6C6;border-radius:16px;}
.tf-wege{flex:none;margin:0 16px;border-top:1px solid rgba(47,107,71,.24);}#tfVoll .tf-wegzeile{display:flex;align-items:center;gap:8px;width:100%;min-height:48px;padding:0 2px;background:none;border:0;text-align:left;font-size:15px;font-weight:600;color:var(--tf-g);}.tf-wegzeile span{flex:1;}.tf-wegzeile svg{width:19px;height:19px;}#tfVoll .tf-wegzeile+.tf-wegzeile{border-top:1px solid rgba(47,107,71,.24);}body:not(.light) .tf-wege,body:not(.light) #tfVoll .tf-wegzeile+.tf-wegzeile{border-color:var(--tf-r);}
.tf-fuss{flex:none;display:flex;flex-wrap:wrap;gap:10px;padding:8px 16px calc(14px + env(safe-area-inset-bottom));}.tf-fuss button{flex:1 1 0;min-width:0;}#tfVoll .tf-fuss .tf-leer{font-size:15.5px;padding:6px 8px;}
.tf-hinweis{flex:none;margin:0;padding:11px 14px;border-radius:12px;background:#FFF0CC;color:#5C3A00;font-size:14.5px;font-weight:600;line-height:1.4;}.tf-fuss .tf-hinweis{flex:1 0 100%;box-sizing:border-box;}
/* Alle Stellen */
.tf-roll{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;gap:12px;padding:4px 16px calc(18px + env(safe-area-inset-bottom));}.tf-roll>*{flex:0 0 auto;box-sizing:border-box;width:100%;max-width:620px;margin-left:auto;margin-right:auto;}
.tf-blatt{position:relative;padding-right:6px;background:var(--tf-k);border-radius:16px;overflow:hidden;}
.tf-blatt::before{content:"";position:absolute;left:0;top:0;bottom:0;width:14px;background:#3A4048;}.tf-blatt::after{content:"";position:absolute;left:6.25px;top:0;bottom:0;width:1.5px;background:repeating-linear-gradient(#fff 0 9px,transparent 9px 17px);}
.tf-gruppe{margin-left:14px;padding:8px 0 8px 12px;}.tf-gruppe+.tf-gruppe{border-top:1px solid var(--tf-r);}
.tf-gk,.tf-teil{display:flex;align-items:center;gap:12px;box-sizing:border-box;width:100%;min-height:52px;padding:2px 6px 2px 0;background:none;border:0;border-radius:10px;text-align:left;font-size:14.5px;font-weight:500;line-height:1.3;}.tf-teil{min-height:48px;}
.tf-gb{flex:none;width:42px;height:42px;}.tf-gb.klein{padding:4px;box-sizing:border-box;}.tf-gb svg,.tf-ki svg{display:block;width:100%;height:100%;}.tf-ki{flex:none;width:32px;height:32px;margin:0 5px;}
.tf-gt,.tf-teil>span:nth-child(2){flex:1;min-width:0;overflow-wrap:break-word;}.tf-gt b{display:block;font-size:15.5px;font-weight:600;}.tf-gt span{font-size:13px;color:var(--tf-t2);}.tf-gk small,.tf-teil small{flex:none;font-size:13px;color:var(--tf-t2);}
.tf-st{flex:none;display:flex;align-items:center;gap:6px;font-size:13px;line-height:1.2;}.tf-gk>.tf-li,.tf-teil>.tf-li{flex:none;width:18px;height:18px;margin-left:-4px;color:var(--tf-t2);transition:transform .14s;}[aria-expanded=true]>.tf-li{transform:rotate(180deg);}
.tf-feld{margin:2px 6px 8px 0;padding:0 12px;background:var(--tf-feld);border-radius:12px;font-size:14.5px;}.tf-feld p{margin:0;padding:0 0 10px;font-size:13px;line-height:1.4;color:var(--tf-t2);}
.tf-feldz{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0 12px;width:100%;min-height:50px;box-sizing:border-box;}.tf-feldz+.tf-feldz{border-top:1px solid var(--tf-r) !important;}#tfVoll button.tf-feldz{padding:0;background:none;border:0;text-align:left;font-size:14.5px;font-weight:600;color:var(--tf-rot);}
.tf-wahl{display:flex;margin-right:-4px;}#tfVoll .tf-wahl button{display:grid;place-items:center;min-width:48px;height:50px;padding:0 14px;position:relative;z-index:0;background:none;border:0;font-size:14px;font-weight:500;}.tf-wahl button::before{content:"";position:absolute;z-index:-1;inset:7px 0;background:var(--tf-k);border-radius:18px;}.tf-wahl button:first-child::before{right:-18px;border-radius:18px 0 0 18px;}.tf-wahl button[aria-pressed=true]{z-index:1 !important;}#tfVoll .tf-wahl button[aria-pressed=true]::before{right:0;border-radius:18px;background:#24242A;}#tfVoll .tf-wahl button[aria-pressed=true]{color:#fff;font-weight:600;}#tfVoll .tf-wahl [data-wert="1"][aria-pressed=true]::before{background:#B3171D;}body:not(.light) #tfVoll .tf-wahl [data-wert=""][aria-pressed=true]{color:#24242A;}body:not(.light) #tfVoll .tf-wahl [data-wert=""][aria-pressed=true]::before{background:#EEF2EE;}
.tf-bezug{position:relative;flex:1 1 150px;min-width:0;display:flex;align-items:center;}.tf-bezug select{-webkit-appearance:none;appearance:none;width:100%;min-width:0;height:48px;padding:0 24px 0 0;background:transparent;border:0;color:var(--tf-g);font-size:14px;letter-spacing:-.01em;font-weight:600;text-align:right;text-align-last:right;text-overflow:ellipsis;}.tf-bezug option{background:#fff;color:#24242A;}.tf-bezug svg{position:absolute;right:0;width:17px;height:17px;color:var(--tf-g);pointer-events:none;}
.tf-ende{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 20px;}#tfVoll .tf-ende button{min-height:48px;padding:0 2px;background:none;border:0;font-size:15px;font-weight:600;color:var(--tf-g);}#tfVoll .tf-ende .rot{color:var(--tf-rot);}
/* Auswahl in einer Reihe (Orte merken, zu spät getippt) */
.tf-seg{position:relative;margin:0;}.tf-seg::before{content:"";position:absolute;inset:6px 0;background:var(--tf-feld);border-radius:18px;}
#tfVoll .tf-seg button,.tf-seite .tf-seg button{position:relative;z-index:0;display:grid;place-items:center;min-width:56px;height:48px;padding:0 12px;background:none;border:0;font-size:14.5px;font-weight:500;}.tf-seg button::before{content:none !important;}
#tfVoll .tf-seg button[aria-pressed=true],.tf-seite .tf-seg button[aria-pressed=true]{color:#fff;font-weight:600;}#tfVoll .tf-seg button[aria-pressed=true]::before,.tf-seite .tf-seg button[aria-pressed=true]::before{content:"" !important;position:absolute;z-index:-1;inset:6px 0;border-radius:18px;background:#24242A;}
body:not(.light) #tfVoll .tf-seg button[aria-pressed=true],body:not(.light) .tf-seite .tf-seg button[aria-pressed=true]{color:#24242A;}body:not(.light) #tfVoll .tf-seg button[aria-pressed=true]::before,body:not(.light) .tf-seite .tf-seg button[aria-pressed=true]::before{background:#EEF2EE;}
#tfVoll .tf-seg button:disabled{color:var(--tf-t2);opacity:.5;cursor:default;}#tfVoll .tf-seg button[aria-pressed=true]:disabled{color:#fff;opacity:1;}body:not(.light) #tfVoll .tf-seg button[aria-pressed=true]:disabled{color:#24242A;}
.tf-ortz{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0 12px;padding-top:3px;border-top:1px solid var(--tf-r);}.tf-ortz>span:first-child{color:var(--tf-t);font-weight:600;}
.tf-ortsatz{padding-bottom:7px;font-size:14px;line-height:1.4;color:var(--tf-t2);}.tf-ortsatz>*{display:block;}.tf-ortsatz>*+*{margin-top:7px;}.tf-ortsatz .tf-ernst{color:var(--tf-rot);}
/* Gefahrene Linie */
.tf-kl{font-style:normal;}.tf-wer>span:has(#tfGps){display:flex;flex-wrap:wrap;gap:0 9px;}.tf-wer>span:has(#tfGps) .tf-kl{margin-right:-5px;}#tfGps{display:block;white-space:nowrap;}#tfGps svg{display:inline-block;width:11px;height:11px;margin-right:4px;vertical-align:-1px;}
.tf-lbild{flex:1 1 0;min-height:0;display:flex;align-items:center;justify-content:center;margin:0 16px;}.tf-lbild p{margin:0;padding:0 24px;text-align:center;font-size:15px;color:var(--tf-t2);}.tf-linienbild{display:block;width:100%;height:100%;}.tf-linienbild [data-stelle]{cursor:pointer;}
body:not(.light) .tf-lbild:has(svg){background:#C3D6C6;border-radius:16px;}
.tf-lsatz{flex:none;padding:8px 18px 10px;}.tf-lsatz:empty{padding:0;}.tf-lsatz span{display:block;}
.tf-ortfeld{flex:none;margin:0 16px calc(16px + env(safe-area-inset-bottom));padding:6px 14px 4px;background:var(--tf-k);border-radius:16px;}
.tf-blaettern{display:flex;align-items:center;gap:12px;min-height:56px;}.tf-blaettern .tf-x:first-child{margin-left:-12px;margin-right:-8px;}.tf-blaettern .tf-x:last-child{margin-right:-12px;}#tfVoll .tf-blaettern .tf-x:disabled{opacity:.28;cursor:default;}
.tf-ortmehr{min-height:127px;display:flex;flex-direction:column;justify-content:center;}.tf-ortmehr>span{padding:6px 0 0;border-top:1px solid var(--tf-r);font-size:14px;color:var(--tf-t2);}.tf-ortmehr .tf-seg button{flex:1;}
.tf-ortleer{margin:0;padding:12px 0;text-align:center;font-size:15px;color:var(--tf-t2);}
.tf-maps,.tf-kplatz a{display:flex;align-items:center;justify-content:center;min-width:48px;min-height:48px;font-size:15px;font-weight:600;color:var(--tf-g);text-decoration:none;}.tf-kplatz{flex:none;min-width:48px;margin:0 -2px 0 auto;}.tf-gk:has(.tf-kplatz:not([hidden])){flex-wrap:wrap;gap:0 10px;}.tf-gk:has(.tf-kplatz:not([hidden])) .tf-gt{flex:1 1 84px;min-width:min-content;}.tf-gk:has(.tf-kplatz:not([hidden])) .tf-st{margin-left:auto;}.tf-kplatz a{font-size:14px;}
#tfVoll a:focus-visible,.tf-seite a:focus-visible{outline:2px solid #0B57A4;outline-offset:-2px;border-radius:10px;}body:not(.light) #tfVoll a:focus-visible,body:not(.light) .tf-seite a:focus-visible{outline-color:#FFD100;}
#tfVoll button.tf-feldz.weiter{color:var(--tf-g);}.tf-feldz.weiter svg{width:18px;height:18px;}.tf-feldz.leise{color:var(--tf-t2);}
#tfOrte:empty{display:none;}.tf-seite .tf-textlink.rot{margin:0;color:var(--tf-rot);}
.mitlinie .tf-strecke{min-height:116px;}#tfVoll.mitlinie:has(#tfHinweis:not([hidden])) .tf-strecke{min-height:84px;}
/* Fehlerpunkte, Korrekturzüge */
#tfVoll .tf-bezug select:focus-visible{outline-color:var(--tf-g);}
.tf-punkte{display:block;font-size:13px;font-weight:500;line-height:1.4;color:var(--tf-t2);overflow-wrap:break-word;}.tf-gt .tf-nb{display:inline-block;max-width:100%;}@media (max-width:349px){.tf-blatt .tf-gk{gap:7px;}.tf-blatt .tf-st{gap:4px;}}.tf-roll{overflow-anchor:none;}.tf-roll>.tf-hinweis{position:sticky;bottom:0;z-index:2;}.tf-roll>.tf-klein{margin-left:auto;margin-right:auto;}
@supports (overflow:clip){#tfVoll .tf-blatt{overflow:clip;}} /* sonst haftet „Wie schwer?“ nicht */
.tf-feld>*+.tf-plist,.tf-feld>*+.tf-feldz,.tf-schwere,.tf-zug{border-top:1px solid var(--tf-r) !important;}
.tf-plist h3{margin:0;padding:9px 0 3px;font-size:13px;font-weight:500;line-height:1.4;color:var(--tf-t2);}.tf-plist>div{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:0 24px;overflow:hidden;}
#tfVoll .tf-punkt{display:flex;align-items:center;gap:11px;min-width:0;min-height:48px;margin-top:-1px;padding:4px 0;box-sizing:border-box;background:none;border:0;border-top:1px solid var(--tf-r);text-align:left;font-size:14.5px;font-weight:500;line-height:1.3;}#tfVoll .tf-punkt:focus-visible{outline-offset:-2px;}.tf-punkt>span:nth-child(2){flex:1;min-width:0;overflow-wrap:break-word;}
.tf-ring{flex:none;width:22px;height:22px;box-sizing:border-box;border:1.5px solid var(--tf-t2);border-radius:11px;color:var(--tf-feld);}.tf-ring svg{width:19px;height:19px;stroke-width:2.2;visibility:hidden;}[aria-checked=true]>.tf-ring{background:var(--tf-t);border-color:var(--tf-t);}[aria-checked=true]>.tf-ring svg{visibility:visible;}.tf-pz{flex:none;width:23px;height:23px;color:var(--tf-t2);}.tf-pz svg{display:block;width:100%;height:100%;}
.tf-feld .tf-satz{padding:7px 0 9px;}.tf-schwere{background:var(--tf-feld);}.tf-schwere small{display:block;font-size:12.5px;line-height:1.3;color:var(--tf-t2);}
.tf-zug{display:grid;grid-template-columns:48px minmax(0,1fr) 48px;align-items:center;padding:4px 0;text-align:center;}.tf-zug>span{font-size:14px;line-height:1.3;color:var(--tf-t2);}.tf-zug b{margin-right:2px;font-size:20px;font-weight:600;color:var(--tf-t);font-variant-numeric:tabular-nums;}.tf-feld .tf-zug p{grid-column:1/-1;padding:0 0 7px;}
#tfVoll .tf-zug button{width:48px;height:48px;padding:5px;background:none;border:0;}.tf-zug button span{display:grid;place-items:center;height:36px;border:1.25px solid var(--tf-t2);border-radius:19px;}.tf-zug svg{width:20px;height:20px;}.tf-zug button:disabled{opacity:.35;cursor:default;}
@media (orientation:portrait) and (min-height:600px){.tf-schwere.haftet{position:sticky;bottom:calc(-18px - env(safe-area-inset-bottom));z-index:1;}}
/* Schnelltasten */
.tf-nurvor{position:absolute;width:1px;height:1px;margin:0;overflow:hidden;clip-path:inset(50%);}
.tf-tk{flex:1;min-height:0;box-sizing:border-box;width:100%;max-width:652px;margin:0 auto;overflow-y:auto;display:flex;flex-direction:column;padding:2px 16px calc(14px + env(safe-area-inset-bottom));}.tf-tasten>.tf-hinweis{margin:0 16px 12px;}
.tf-tksatz{flex:none;padding:0 2px 10px;}.tf-tkfeld{flex:1 0 auto;display:grid;grid-template:repeat(3,minmax(92px,1fr))/repeat(2,minmax(0,1fr));gap:8px;max-height:560px;}
#tfVoll .tf-tkfeld button,#tfVoll .tf-tkwahl button{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-width:0;padding:8px 6px;box-sizing:border-box;background:var(--tf-k);border:1px solid var(--tf-r);border-radius:14px;}
#tfVoll .tf-tkfeld button[aria-pressed=true]{border-color:var(--tf-g);box-shadow:inset 0 0 0 .75px var(--tf-g);}.tf-tkfeld i{position:absolute;top:6px;left:10px;font-size:13px;font-style:normal;font-weight:500;line-height:1.3;color:var(--tf-t2);font-variant-numeric:tabular-nums;}
.tf-tkbild{flex:none;display:flex;align-items:center;justify-content:center;width:100%;height:50px;}.tf-tkbild svg{display:block;max-width:86px;height:100%;}.tf-tkname{max-width:100%;font-size:14px;font-weight:500;line-height:1.2;text-align:center;overflow-wrap:break-word;text-wrap:balance;}
.tf-tkseite{flex:none;}.tf-tkzeile{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0 12px;min-height:48px;padding:2px;}#tfVoll .tf-tkzeile button{min-height:48px;padding:0;background:none;border:0;font-size:14.5px;font-weight:600;color:var(--tf-g);}
.tf-tkunten{flex:none;display:grid;grid-template-columns:1fr 1fr;gap:8px;}#tfVoll .tf-tkunten button{display:flex;align-items:center;justify-content:center;gap:4px;min-width:0;min-height:50px;padding:4px 8px;font-size:15px;}.tf-tkunten svg{flex:none;width:18px;height:18px;}#tfTausch{grid-column:1/-1;}#tfVoll .tf-tkunten button:disabled{opacity:.38;cursor:default;}
.tf-statt{margin:0 0 2px;font-size:15px;font-weight:600;line-height:1.4;overflow-wrap:break-word;}.tf-tkwahl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:minmax(104px,auto);gap:8px;}
@media (orientation:portrait) and (max-height:759px){.tf-schild[data-o=fahrstreifenwechsel] .tf-bild{width:min(84cqw,calc(100cqh - 76px),116px);}} /* drei Zeilen bei großer Schrift */
@media (orientation:portrait) and (min-height:760px){.tf-tkfeld .tf-tkbild{height:68px;}.tf-tkfeld .tf-tkbild svg{max-width:112px;}.tf-tkfeld .tf-tkname{font-size:15px;}}
@media (min-width:600px) and (min-height:600px){.tf-tkfeld .tf-tkbild{height:92px;}.tf-tkfeld .tf-tkbild svg{max-width:150px;}.tf-tkfeld .tf-tkname{font-size:17px;}.tf-tkwahl .tf-tkbild{height:68px;}.tf-tkwahl{grid-auto-rows:minmax(130px,auto);}}
/* Startseite, Nachweis, Ansehen */
.tf-seite .tf-wegzeile{display:flex;align-items:center;gap:8px;width:100%;min-height:48px;margin-bottom:-6px;padding:0;background:none;border:0;border-top:1px solid var(--tf-r);text-align:left;font-size:15px;font-weight:600;color:var(--tf-g);}
.tf-seite .tf-einzeln{padding-top:2px;padding-bottom:2px;}.tf-seite .tf-einzeln .tf-wegzeile{margin:0;border-top:0;}
.tf-name{margin:4px 0 0;font-size:24px;font-weight:600;letter-spacing:-.02em;line-height:1.25;overflow-wrap:anywhere;}
.tf-kasten{box-sizing:border-box;padding:13px 16px;background:var(--tf-k);border-radius:16px;font-size:15px;line-height:1.5;}.tf-kasten>b,.tf-kasten>span{display:block;overflow-wrap:anywhere;}.tf-kasten b{font-weight:600;}.tf-kasten>b{font-size:16px;}.tf-kasten>b~span{color:var(--tf-t2);}
#tfLeitung:empty{display:none;}.tf-liste{padding:2px 12px 2px 16px;}.tf-seite .tf-liste button{display:flex;align-items:center;gap:10px;width:100%;min-height:62px;padding:10px 0;background:none;border:0;text-align:left;font-size:15px;font-weight:500;line-height:1.4;}.tf-seite .tf-liste button+button{border-top:1px solid var(--tf-r);}
.tf-liste button>span{flex:1;min-width:0;}.tf-liste b,.tf-liste button>span>span{display:block;}.tf-liste button>span>span{font-size:13.5px;color:var(--tf-t2);}.tf-liste .tf-li{flex:none;width:19px;height:19px;color:var(--tf-t2);}.tf-seite .tf-wartet{color:var(--tf-rot) !important;}
.tf-seite .tf-textlink{display:block;min-height:48px;margin:0 0 -10px;padding:0;background:none;border:0;font-size:15px;font-weight:600;text-align:left;color:var(--tf-g);}
.tf-vor>span{padding:5px 0;border-top:1px solid var(--tf-r);}.tf-vor>b{padding-bottom:6px;}.tf-vor{padding-bottom:6px;}
body:has(.tf-start) #view{background:#DCEADD;}body:not(.light):has(.tf-start) #view{background:#1B2620;}
#view .tf-seite:has(.tf-start){min-height:100%;box-sizing:border-box;padding-bottom:16px;}.tf-start{flex:1 0 auto;display:flex;flex-direction:column;justify-content:flex-end;padding-top:8px;}.tf-start svg{display:block;width:100%;max-width:440px;height:auto;margin:auto auto 0;}.tf-start .tf-voll{width:100%;max-width:440px;margin:10px auto 0;}
/* Mit „Orte merken“ oder „Schnelltasten ändern“ ist der Kasten höher: Der Knopf haftet über der Reiterleiste, das Bild kommt nur, wo Platz ist */
.tf-start.eng{position:sticky;bottom:calc(80px + env(safe-area-inset-bottom));z-index:2;}.tf-start.eng::before{content:"";position:absolute;z-index:-1;inset:-6px -16px -90px;background:linear-gradient(transparent,var(--tf-wiese) 12px);pointer-events:none;}#tfOrtWahl{scroll-margin:12px 0 calc(158px + env(safe-area-inset-bottom));}@media (max-height:819px){.tf-start.eng svg{display:none;}}
.tf-gross{box-sizing:border-box;padding:18px 20px;background:#1E7A45;color:#fff;border:2px solid #1E7A45;border-radius:12px;box-shadow:inset 0 0 0 1.5px #fff;}.tf-gross b{display:block;font-size:27px;font-weight:600;line-height:1.15;}.tf-gross span{font-size:17px;font-weight:500;overflow-wrap:anywhere;}.tf-gross.runde{background:#0B57A4;border-color:#0B57A4;}
.tf-daten{padding:4px 16px;}.tf-daten>div{padding:9px 0;}.tf-daten>div+div{border-top:1px solid var(--tf-r);}.tf-daten span{display:block;font-size:13px;color:var(--tf-t2);}.tf-daten b{font-size:15px;overflow-wrap:anywhere;}
.tf-seite .tf-achtung,#tfVoll .tf-achtung,.tf-karte.tf-achtung{background:#FFF6E0;color:#4A3000;}.tf-karte.tf-achtung{border-color:#E0A73E;}.tf-kasten.tf-achtung>b~span,.tf-karte.tf-achtung .tf-karte-t span{color:#4A3000;}.tf-seite .tf-achtung .tf-textlink{color:#2F6B47;}
.tf-haken{display:flex;align-items:center;gap:12px;min-height:54px;padding:8px 0;box-sizing:border-box;font-size:15px;line-height:1.35;}.tf-haken+.tf-haken{border-top:1px solid var(--tf-r);}.tf-haken input{flex:0 0 24px;width:24px;height:24px;margin:0;accent-color:#2F6B47;}.tf-haken small{display:block;font-size:13px;color:var(--tf-t2);}.tf-haken small:empty{display:none;}
#tfVoll .tf-sig{position:relative;padding:4px 16px 14px;background:#fff;color:#24242A;}.tf-sig>div{display:flex;align-items:center;justify-content:space-between;min-height:48px;}#tfVoll .tf-sig button{min-width:48px;min-height:48px;padding:0;background:none;border:0;font-size:15px;font-weight:600;color:#2F6B47;}.tf-sig canvas{position:relative;display:block;width:100%;height:130px;border-bottom:1px solid #8a8a95;}#tfVoll .tf-hier{position:absolute;left:16px;bottom:24px;font-size:15px;color:#5A5A65;pointer-events:none;}
.tf-klein{margin:0;font-size:13.5px;line-height:1.45;color:var(--tf-t2);}.tf-wiese{padding:12px 10px;background:#DCEADD;}body:not(.light) .tf-wiese{background:#C3D6C6;}.tf-wiese .tf-strasse{max-width:440px;margin:0 auto;}
.tf-sigbild{display:flex;gap:14px;}.tf-sigbild>div{flex:1;min-width:0;}.tf-sigbild img{display:block;width:100%;height:auto;background:#fff;border-radius:6px;}.tf-sigbild div span{font-size:13px;color:var(--tf-t2);}
/* Schmal, hoch, Tablet, quer */
@media (max-width:419px){.tf-st span{max-width:5.3em;}}
@media (max-height:600px){.tf-strecke{min-height:116px;}}
@media (max-width:379px){.tf-gk:has(.tf-kplatz:not([hidden])){flex-wrap:nowrap;}.tf-gk:has(.tf-kplatz:not([hidden])) .tf-st span{font-size:0;}} /* „Karte“ passt so in die Zeile ihrer Stelle; das Wort bleibt zum Vorlesen */
@media (max-width:379px){.tf-kopf:has(#tfGps) .tf-wer{padding-left:14px;padding-right:4px;}#tfGps{letter-spacing:-.01em;}}
@media (max-width:349px){.tf-kopf:has(#tfGps) .tf-kl{display:none;}.tf-letztbild{display:none;}.tf-wert{padding-left:6px;gap:6px;font-size:13.5px;letter-spacing:-.02em;}.tf-kreis{width:44px;height:44px;}.tf-tafel{font-size:13.5px;}.tf-uhr{padding-left:8px;}#tfVoll .tf-pauseknopf{margin-right:6px;}}
@media (orientation:portrait) and (min-height:760px){.tf-kreis{width:52px;height:52px;}.tf-wert{gap:10px;font-size:15px;}.tf-rand{padding-left:4px;padding-right:4px;}.tf-tafel{font-size:15.5px;}.tf-bild{width:min(84cqw,calc(100cqh - 58px),116px);}#tfVoll .tf-eingriff{min-height:72px;}.tf-leiste{min-height:62px;}.tf-zahlen{padding:16px 4px;}.tf-zwei{padding-bottom:13px;}.tf-stand4{padding-top:14px;}}
@media (min-width:600px) and (min-height:600px){.tf-kreis{width:64px;height:64px;}.tf-wert{gap:18px;padding-left:30px;font-size:19px;}.tf-tafel{min-height:44px;font-size:20px;}.tf-steht{max-height:270px;}.tf-bild{width:min(72cqw,calc(100cqh - 66px),150px);}.tf-zahl2{min-width:26px;height:26px;border-radius:13px;font-size:15px;line-height:26px;}.tf-uhr{padding-left:30px;}.tf-letzt{font-size:16px;}.tf-letzt span,.tf-schwer span{font-size:15px;}.tf-ruhe{padding-left:40px;}
  .tf-pause .tf-unten{align-items:center;}.tf-pause .tf-unten button{width:100%;max-width:560px;}.tf-gruen>.tf-titel,.tf-hell>.tf-titel,.tf-auswertung .tf-aus,.tf-fuss{width:100%;max-width:652px;box-sizing:border-box;margin-left:auto;margin-right:auto;}.tf-strecke .tf-strasse{max-height:420px;}
  .tf-liniensicht>*:not(.tf-titel){width:calc(100% - 32px);max-width:620px;box-sizing:border-box;margin-left:auto;margin-right:auto;}}
@media (orientation:landscape) and (max-height:560px){
  #tfVoll{--tf-teil:50%;}.tf-kopf{min-height:50px;padding:calc(1px + env(safe-area-inset-top)) 0 0;}.tf-wer b{display:inline;font-size:15px;}.tf-wer span{display:inline;margin-left:8px;}.tf-wer{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}.tf-uhr{display:flex;align-items:baseline;gap:8px;}.tf-uhr b{font-size:21px;}
  .tf-rand{grid-template:repeat(2,minmax(0,1fr))/repeat(3,minmax(0,1fr));padding:5px 4px 2px;}.tf-bahn{grid-template:repeat(3,minmax(0,1fr))/minmax(0,1fr) minmax(0,1.05fr);grid-auto-flow:column;}.tf-wert{font-size:14px;gap:6px;padding:0 2px 0 8px;}.tf-wert:nth-child(4){border-top:0;}
  .tf-tafel{min-height:30px;margin-top:2px;font-size:14px;line-height:1.05;}.tf-bild{width:min(72cqw,calc(100cqh - 44px),120px);}.tf-schild[data-o=fahrstreifenwechsel] .tf-bild{width:min(72cqw,max(36px,calc(100cqh - 63px)),120px);}.breit .tf-steht::before{top:18%;}.breit .tf-bild svg{width:128%;margin:0 -14%;}
  .tf-fahrt .tf-unten{flex-direction:row;align-items:center;padding:4px 12px calc(8px + env(safe-area-inset-bottom)) 14px;}.tf-fahrt .tf-leiste{flex:0 0 calc(50% - 14px);min-width:0;box-sizing:border-box;padding-right:12px;}.tf-letztbild{flex-basis:32px;width:32px;height:32px;margin-right:8px;}.tf-schwer span{padding:6px 9px;}#tfVoll .tf-rueck{margin-left:4px;}#tfVoll .tf-eingriff{flex:1;margin-left:14px;}
  .tf-wer:has(#tfGps){display:flex;align-items:baseline;}.tf-wer:has(#tfGps) b{flex:0 1 auto;min-width:0;}.tf-wer:has(#tfGps)>span{flex:none;}
  .tf-liniensicht:not([hidden]){display:grid !important;grid-template:auto minmax(0,1fr) auto/minmax(0,1fr) minmax(0,1fr);}.tf-liniensicht .tf-titel{grid-area:1/1/2/2;padding:calc(2px + env(safe-area-inset-top)) 8px 0 18px;}.tf-liniensicht .tf-lbild{grid-area:2/1/4/2;margin:0 0 12px 16px;}.tf-lbild:has(p){grid-column-end:3 !important;margin-right:16px !important;}.tf-liniensicht .tf-lsatz{grid-area:3/2/4/3;padding:8px 16px 10px 18px;line-height:1.35;}.tf-liniensicht .tf-ortfeld{grid-area:1/2/3/3;align-self:start;margin:calc(10px + env(safe-area-inset-top)) 16px 0 14px;}
  #tfVoll.mitlinie{grid-template-rows:auto minmax(min-content,1fr) auto auto auto;}.mitlinie .tf-wege{display:contents;}.mitlinie .tf-wegzeile{width:auto !important;margin:0 18px 0 16px;}.mitlinie #tfStellen{grid-area:3/2/4/3;border-top:0 !important;}.mitlinie #tfWeiter{grid-area:4/2/5/3;}.mitlinie #tfLinie{grid-area:5/1/6/2;align-self:end;margin:0 8px calc(10px + env(safe-area-inset-bottom)) 18px;}.mitlinie .tf-strecke{padding-bottom:4px !important;}.mitlinie .tf-fuss{grid-area:5/2/6/3 !important;}
  #tfVoll.tf-tasten:not([hidden]){display:grid;grid-template:auto minmax(min-content,1fr) auto auto auto/minmax(0,1fr) 210px;gap:0 14px;padding-right:16px;overflow-y:auto;}.tf-tasten .tf-titel{grid-area:1/1/2/2;margin:0;padding:calc(2px + env(safe-area-inset-top)) 8px 0 18px;}.tf-tasten>.tf-hinweis{grid-area:5/1/6/3;margin-right:0;}
  .tf-tk{display:contents;}.tf-tkfeld{grid-area:2/1/5/2;grid-template:repeat(2,minmax(92px,1fr))/repeat(3,minmax(0,1fr));margin:2px 0 calc(12px + env(safe-area-inset-bottom)) 16px;}.tf-tksatz{grid-area:1/2/3/3;padding:calc(14px + env(safe-area-inset-top)) 0 4px;}.tf-tkseite{grid-area:3/2/5/3;align-self:end;}.tf-tkzeile{display:block;min-height:0;padding:2px 0 6px;}.tf-tkzeile span{display:block;}.tf-tksatz:has(~* .tf-tkzeile button){display:none;} /* schon einmal geändert: der Platz gehört „Wie am Anfang“ */
  .tf-tkunten{grid-template-columns:1fr;padding-bottom:calc(12px + env(safe-area-inset-bottom));}.tf-tkwahl{grid-template-columns:repeat(5,minmax(0,1fr));}
  .tf-ruhe{padding-left:26px;}.tf-ruhe h2{font-size:23px;}.tf-ruhe b,.tf-ruhe span+span{margin-top:8px;}.tf-pause .tf-unten{flex-direction:row-reverse;padding-top:10px;padding-bottom:calc(10px + env(safe-area-inset-bottom));}.tf-pause .tf-unten button{flex:1;}
  #tfVoll.tf-auswertung{display:grid;grid-template:auto minmax(min-content,1fr) auto auto/minmax(0,1fr) minmax(0,1fr);overflow-y:auto;}.tf-auswertung .tf-aus{display:contents;}.tf-auswertung .tf-titel{grid-area:1/1/2/2;align-self:start;padding:calc(4px + env(safe-area-inset-top)) 4px 0 18px;}
  .tf-auswertung .tf-strecke{grid-area:2/1/5/2;min-height:170px;padding:0 0 12px 14px;}body:not(.light) .tf-auswertung .tf-strecke{margin:4px 0 14px 16px;padding:6px 8px;}.tf-auswertung .tf-zahlen{grid-area:1/2/3/3;align-self:start;margin:calc(10px + env(safe-area-inset-top)) 16px 0 14px;padding:7px 2px;}.tf-zwei{padding-bottom:4px;}.tf-stand4{padding-top:7px;}.tf-saetze{margin-top:6px;padding-top:5px;font-size:13px;line-height:1.35;}
  .tf-auswertung .tf-wege{grid-area:3/2/4/3;margin:0 18px 0 16px;border-top:0;}.tf-auswertung .tf-fuss{position:sticky;bottom:0;background:var(--tf-wiese);grid-area:4/2/5/3;gap:8px;padding:2px 16px calc(10px + env(safe-area-inset-bottom)) 14px;}#tfVoll .tf-auswertung .tf-fuss .tf-leer,#tfVoll.tf-auswertung .tf-fuss .tf-leer{min-height:52px;font-size:14.5px;letter-spacing:-.01em;padding:4px 6px;}
}
@media (orientation:landscape) and (max-height:560px) and (max-width:699px){.tf-letztbild{display:none;}}
@media (orientation:landscape) and (max-height:560px) and (max-width:599px){.tf-letzt b{font-size:13.5px;letter-spacing:-.02em;}.tf-schwer span{padding:6px 7px;gap:3px;}}
@media (orientation:landscape) and (max-height:340px){.tf-zwei{gap:0 12px;padding:0 10px 2px;}.tf-zwei b{font-size:21px;}.tf-zwei span,.tf-stand4>div{font-size:12.5px;}.tf-saetze{padding-left:10px;padding-right:10px;font-size:12.5px;letter-spacing:-.01em;}}
@media (prefers-reduced-motion:reduce){#tfVoll *,.tf-seite *{transition:none !important;}}`;
  document.head.appendChild(css);
  reste(); // sofort beim Laden, auch ohne Anmeldung: holt ein beim Abmelden abgeschnittenes Löschen nach
})();
