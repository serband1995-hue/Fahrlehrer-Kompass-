/* Kompass – Lernschleife mit der Fahr-Akademie, Teil 1 (W31, 28.11.2026): der Kern ohne Oberfläche.
   Spezifikation: Akademie-Repo werkzeuge/schnittstelle-kompass-v2.md (§3 Auftrag, §4 Stand, §8 Werte und Fehlercodes).
   Die Bildschirme in der Schülerakte kommen erst nach dem Design-Umbau (W29); bis dahin legt niemand Aufträge an,
   die Warteschlange bleibt leer und diese Datei zeigt nichts an.

   Was hier steht:
   · GRUENDE: die 14 festen Gründe mit deutschem Text (für die Chips).
   · naechsteFahrstunde(): Frist-Vorschlag = nächste Fahrstunde/Sonderfahrt/Nachtfahrt, nicht abgebrochen, nicht
     „nicht erschienen“, höchstens heute + 180 Tage.
   · meldung(): Antwort der Akademie (oder Netzfehler) -> Ampel grün/gelb/rot, einfacher deutscher Satz, was als Nächstes passiert.
   · warteschlange(): Auftrag geben mit dauerhaft gespeichertem Idempotenz-Schlüssel. Netz weg, Zeitüberschreitung, 5xx und
     abgelaufene Anmeldung = bleibt in der Warteschlange und geht später mit DEMSELBEN Schlüssel raus (die Akademie legt dann
     höchstens einen Auftrag an). Nie „nicht geschickt“, solange es noch klappen kann.
   Läuft im Browser (window.Lernschleife) und in Node (module.exports) für scripts/lernschleife-test.mjs. */
(function (root) {
  "use strict";

  const GRUENDE = [
    ["zu_spaet_geschaut", "Zu spät geschaut"],
    ["zu_zoegerlich", "Zu zögerlich"],
    ["vorfahrt_unsicher", "Vorfahrt unsicher"],
    ["abstand", "Abstand halten"],
    ["spiegel", "Spiegel und Schulterblick"],
    ["geschwindigkeit", "Geschwindigkeit anpassen"],
    ["spurwahl", "Richtigen Fahrstreifen wählen"],
    ["abbiegen", "Abbiegen"],
    ["kreisverkehr", "Kreisverkehr"],
    ["einparken", "Einparken"],
    ["fussgaenger", "Fußgänger und Radfahrer"],
    ["pruefungsvorbereitung", "Vorbereitung auf die Prüfung"],
    ["wiederholen", "Zum Wiederholen"],
    ["sonstiges", "Hinweis"],
  ].map(([key, label]) => ({ key, label }));
  const SATZ_MAX = 140;
  const FRIST_TAGE = 180;
  const SPEICHER_KEY = "fk_lernschleife_v1";
  const MAX_ALTER_MS = 14 * 86400000;           // so lange versucht die App es weiter, danach rot „nicht angekommen“
  const WARTE_MIN_MS = 30000, WARTE_MAX_MS = 30 * 60000;

  // ---------- kleine Helfer ----------
  function plusTage(iso, n) {
    const d = new Date(iso + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function lokalHeute(jetzt) {
    const d = jetzt || new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function hmMin(s) {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(s || ""));
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }
  function zeichen(s) { return Array.from(String(s || "")).length; }
  function satzBereinigen(v) {
    // wie der Server: Steuerzeichen/Umbrüche -> Leerzeichen, doppelte Leerzeichen zusammen
    return typeof v === "string" ? v.replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim() : "";
  }
  function neuerSchluessel(zufall) {
    const c = root && root.crypto;
    let u = zufall ? zufall() : (c && typeof c.randomUUID === "function" ? c.randomUUID() : null);
    if (!u) {
      const b = new Uint8Array(16);
      if (c && c.getRandomValues) c.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
      b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
      const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
      u = h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
    }
    return "kmp-" + u;
  }

  // ---------- Frist: nächste Fahrstunde ----------
  // lessons = DB.lessons (sid, date, von, bis, art, status). Liefert "JJJJ-MM-TT" oder null.
  // Heute zählt nur, wenn die Stunde noch nicht angefangen hat.
  function naechsteFahrstunde(lessons, sid, jetzt) {
    const d = jetzt || new Date();
    const heute = lokalHeute(d), min = d.getHours() * 60 + d.getMinutes(), bis = plusTage(heute, FRIST_TAGE);
    let best = null;
    (lessons || []).forEach((l) => {
      if (!l || String(l.sid) !== String(sid) || l.geloescht === true) return;
      if (["fahrstunde", "sonder", "nacht"].indexOf(l.art || "fahrstunde") < 0) return;
      if (l.status === "abgebrochen" || l.status === "nicht erschienen") return;
      const t = String(l.date || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || t < heute || t > bis) return;
      if (t === heute) { const v = hmMin(l.von); if (v === null || v <= min) return; }
      if (!best || t < best) best = t;
    });
    return best;
  }

  // ---------- Auftrag prüfen, bevor er in die Warteschlange kommt ----------
  // Gleiche Regeln wie Server und Akademie; so landet nichts in der Warteschlange, das sicher abgelehnt würde.
  function auftragPruefen(a, jetzt) {
    const heute = lokalHeute(jetzt);
    if (!a || !a.kompass_schueler_id) return "kennung_fehlt";
    const v = !!a.video_id, t = !!a.tag_id;
    if (v === t) return "video_oder_thema";
    if (!GRUENDE.some((g) => g.key === a.grund)) return "grund_unbekannt";
    const satz = satzBereinigen(a.satz);
    if (zeichen(satz) > SATZ_MAX) return "satz_zu_lang";
    if (a.grund === "sonstiges" && !satz) return "satz_fehlt";
    if (a.faellig_am && !(String(a.faellig_am) >= heute && String(a.faellig_am) <= plusTage(heute, FRIST_TAGE))) return "faellig_am_ungueltig";
    return null;
  }

  // ---------- Antwort -> Ampel und Satz ----------
  // aktion: "fertig" (aus der Warteschlange), "wiederholen" (später mit demselben Schlüssel), "neuer_schluessel".
  const ROT = (text) => ({ ampel: "rot", text, aktion: "fertig" });
  const PROGRAMMFEHLER = "Nicht geschickt · Fehler im Kompass";
  const FEHLER = {
    unauthorized: { ampel: "rot", text: "Verbindung zur Akademie gestört · wird später nochmal versucht", aktion: "wiederholen" },
    method_not_allowed: ROT(PROGRAMMFEHLER), kein_json: ROT(PROGRAMMFEHLER), telefon_fehlt: ROT(PROGRAMMFEHLER),
    kennung_fehlt: ROT(PROGRAMMFEHLER), kennung_ungueltig: ROT(PROGRAMMFEHLER),
    idempotenz_schluessel_fehlt: ROT(PROGRAMMFEHLER), idempotenz_schluessel_ungueltig: ROT(PROGRAMMFEHLER),
    fahrlehrer_fehlt: ROT(PROGRAMMFEHLER), video_oder_thema: ROT(PROGRAMMFEHLER), grund_unbekannt: ROT(PROGRAMMFEHLER),
    name_fehlt: ROT("Nicht geschickt · beim Schüler fehlt der Name"),
    telefon_ungueltig: ROT("Nicht geschickt · Telefonnummer im Kompass prüfen"),
    fahrlehrer_unbekannt: ROT("Nicht geschickt · Akademie-Kürzel fehlt. Bitte in der Akademie hinterlegen."),
    video_unbekannt: ROT("Nicht geschickt · Video gibt es in der Akademie nicht (mehr)"),
    thema_unbekannt: ROT("Nicht geschickt · Video gibt es in der Akademie nicht (mehr)"),
    satz_zu_lang: ROT("Nicht geschickt · Satz höchstens 140 Zeichen"),
    satz_fehlt: ROT("Nicht geschickt · bei „Hinweis“ bitte einen Satz schreiben"),
    faellig_am_ungueltig: ROT("Nicht geschickt · Frist muss zwischen heute und in 6 Monaten liegen"),
    fahrlehrer_stimmt_nicht: ROT("Nicht geschickt · Schüler gehört in der Akademie zu einem anderen Fahrlehrer"),
    schueler_ohne_fahrlehrer: ROT("Nicht geschickt · erst in der Akademie einen Fahrlehrer zuordnen."),
    schueler_nicht_gefunden: ROT("Nicht geschickt · beim Schüler fehlt die Handynummer"),
    zuordnung_unklar: ROT("Nicht geschickt · in der Akademie nicht eindeutig zugeordnet. Bitte Akademie-Verwaltung fragen."),
    zu_viele_offene_auftraege: { ampel: "gelb", text: "Nicht geschickt · schon 5 offene Aufträge", aktion: "fertig" },
    idempotenz_konflikt: { ampel: "gelb", text: "Wird nochmal geschickt", aktion: "neuer_schluessel" },
    cooldown_aktiv: { ampel: "gelb", text: "Gerade schon geschickt, gleich nochmal", aktion: "fertig" },
    // eigene Codes der Kompass-Brücke
    nicht_eingeloggt: { ampel: "gelb", text: "Bitte neu anmelden · der Auftrag wartet und geht danach raus", aktion: "wiederholen" },
    nicht_zustaendig: ROT("Nicht geschickt · nur für eigene Schüler (oder Leitung/Büro)"),
    // Schüler steht (noch) nicht in der Cloud, z. B. gerade offline angelegt: später nochmal (höchstens 24 Stunden)
    schueler_unbekannt: { ampel: "gelb", text: "Schüler noch nicht gesichert · wird später geschickt", aktion: "wiederholen" },
    konto_gesperrt: ROT("Nicht geschickt · dein Konto ist für die Akademie nicht frei"),
    keine_fahrschule: ROT("Nicht geschickt · dein Konto ist für die Akademie nicht frei"),
  };
  const GEPARKT = {
    kein_zugang: "Gespeichert · kommt an, sobald der Schüler einen Akademie-Zugang hat",
    zuordnung_ausstehend: "Gespeichert · die Akademie muss den Schüler noch zuordnen",
    zugang_gesperrt: "Gespeichert · der Akademie-Zugang ist gesperrt",
    zugang_abgelaufen: "Gespeichert · der Akademie-Zugang ist abgelaufen",
  };
  const SPAETER = { ampel: "gelb", text: "Noch nicht angekommen · wird automatisch nochmal geschickt", aktion: "wiederholen" };

  // status: HTTP-Status oder 0/undefined bei Netzfehler; body: Antwort (JSON) oder null.
  function meldung(status, body) {
    const b = body && typeof body === "object" ? body : {};
    if (!status || status >= 500 || status === 408) {
      if (!status) return { ampel: "gelb", text: "Keine Verbindung · wird später geschickt", aktion: "wiederholen" };
      if (b.error === "secret_nicht_konfiguriert") return { ampel: "rot", text: "Verbindung zur Akademie gestört · wird später nochmal versucht", aktion: "wiederholen" };
      return SPAETER;
    }
    if (status === 200 && b.ok === true) {
      if (b.geparkt === true || b.zuordnung === "geparkt") return { ampel: "gelb", text: GEPARKT[b.grund] || "Gespeichert · kommt später beim Schüler an", aktion: "fertig" };
      if (b.wiederholt === true) return { ampel: "gruen", text: "Auftrag ist angekommen", aktion: "fertig" };
      return { ampel: "gruen", text: "Auftrag geschickt", aktion: "fertig" };
    }
    if (b.error && FEHLER[b.error]) return FEHLER[b.error];
    if (status === 401) return FEHLER.nicht_eingeloggt;
    if (status === 200) return SPAETER; // 200 ohne ok: vielleicht angekommen -> mit demselben Schlüssel nochmal fragen
    return { ampel: "rot", text: "Nicht geschickt · unbekannte Antwort der Akademie", aktion: "fertig" };
  }

  // Stand (academy-get-fortschritt): Aufträge mit Anzeige-Status und „überfällig“ (rechnet der Kompass selbst).
  const STATUS_TEXT = { offen: "Offen", angesehen: "Begonnen", erledigt: "Erledigt" };
  function standAufbereiten(body, jetzt) {
    const b = body && typeof body === "object" ? body : {};
    const heute = lokalHeute(jetzt);
    const auftraege = (Array.isArray(b.auftraege) ? b.auftraege : []).map((a) => ({
      id: a.id, idempotenz_schluessel: a.idempotenz_schluessel || null,
      video_id: a.video_id || null, tag_id: a.tag_id || null, grund: a.grund || null,
      grund_text: (GRUENDE.find((g) => g.key === a.grund) || {}).label || "",
      satz: a.satz || "", faellig_am: a.faellig_am || null, erstellt_am: a.erstellt_am || null,
      status: STATUS_TEXT[a.status] ? a.status : "offen",
      status_text: STATUS_TEXT[a.status] || "Offen",
      ueberfaellig: !!(a.faellig_am && a.faellig_am < heute && a.status !== "erledigt"),
    }));
    let hinweis = null;
    if (b.auftraege_fehler === "schueler_ohne_fahrlehrer") hinweis = "Erst in der Akademie einen Fahrlehrer zuordnen.";
    else if (b.auftraege_fehler === "fahrlehrer_stimmt_nicht") hinweis = "Schüler gehört in der Akademie zu einem anderen Fahrlehrer";
    return { auftraege_moeglich: b.auftraege_moeglich === true, auftraege, hinweis };
  }

  // ---------- Warteschlange ----------
  // opts.speicher: {get(k), set(k,v)} (Standard localStorage), opts.senden(payload) -> Promise<{status, body}>
  // (Netzfehler: status 0), opts.jetzt() -> ms, opts.onErgebnis(eintrag, meldung), opts.zufall() -> uuid (Tests),
  // opts.konto() -> Promise<Kennung des angemeldeten Kontos | null>: jeder Eintrag gehört einem Konto und geht nur mit
  // dessen Anmeldung raus (Kontowechsel am selben Gerät; beim Abmelden löscht die App den Speicher ganz).
  function warteschlange(opts) {
    const o = opts || {};
    const jetzt = o.jetzt || (() => Date.now());
    let speicherKaputt = false, imSpeicher = { offen: [], ergebnisse: [] };
    const speicher = o.speicher || {
      get: (k) => root.localStorage.getItem(k),
      set: (k, v) => root.localStorage.setItem(k, v),
    };
    function lesen() {
      // Speicher voll/gesperrt: der Stand im Arbeitsspeicher ist der neueste (sonst würde ein alter Stand ihn überschreiben)
      if (speicherKaputt) return imSpeicher;
      try {
        const roh = speicher.get(SPEICHER_KEY);
        const d = roh ? JSON.parse(roh) : null;
        // nur heile Einträge übernehmen (kaputter Speicher darf nichts ohne Schüler senden)
        const heil = (e) => e && typeof e.schluessel === "string" && e.inhalt && typeof e.inhalt === "object" && e.inhalt.kompass_schueler_id && e.inhalt.grund;
        if (d && Array.isArray(d.offen)) { imSpeicher = { offen: d.offen.filter(heil), ergebnisse: Array.isArray(d.ergebnisse) ? d.ergebnisse : [] }; }
      } catch (e) { /* kaputter Eintrag: mit dem Stand im Speicher weiter */ }
      return imSpeicher;
    }
    function schreiben(d) {
      imSpeicher = d;
      try { speicher.set(SPEICHER_KEY, JSON.stringify(d)); speicherKaputt = false; } catch (e) { speicherKaputt = true; }
    }
    let laeuft = null;

    function ergebnisMerken(d, e, m) {
      d.ergebnisse.unshift({ schluessel: e.schluessel, kompass_schueler_id: e.inhalt.kompass_schueler_id, ampel: m.ampel, text: m.text, zeit: jetzt(), auftrag_id: e.auftrag_id || null });
      d.ergebnisse = d.ergebnisse.slice(0, 30);
    }

    async function einenSenden(e) {
      const payload = Object.assign({ idempotenz_schluessel: e.schluessel }, e.inhalt);
      let r;
      try { r = await o.senden(payload); } catch (err) { r = { status: 0, body: null }; }
      return r || { status: 0, body: null };
    }

    // Arbeitet alle fälligen Einträge ab. Läuft nie doppelt (zweiter Aufruf wartet auf den ersten).
    function abarbeiten(alle) {
      if (laeuft) return laeuft;
      laeuft = (async () => {
        await null; // erst nach der Zuweisung weiterlaufen, sonst setzt finally laeuft zu früh zurück
        const fertig = [];
        try {
          let konto;
          if (o.konto) { try { konto = await o.konto(); } catch (x) { konto = null; } if (!konto) return fertig; }
          let d = lesen();
          const faellig = d.offen.filter((e) => (!o.konto || e.konto === konto) && (alle || !e.naechster || e.naechster <= jetzt())).map((e) => e.schluessel);
          for (const schl of faellig) {
            d = lesen();
            const e = d.offen.find((x) => x.schluessel === schl);
            if (!e) continue;
            const r = await einenSenden(e);
            let m = meldung(r.status, r.body);
            d = lesen();
            const e2 = d.offen.find((x) => x.schluessel === schl);
            if (!e2) { fertig.push({ eintrag: e, meldung: m, verworfen: true }); continue; } // anderer Tab hat ihn schon erledigt
            e2.versuche = (e2.versuche || 0) + 1;
            e2.letzte = { ampel: m.ampel, text: m.text, status: r.status || 0 };
            if (r.body && r.body.auftrag_id) e2.auftrag_id = r.body.auftrag_id;
            if (m.aktion === "neuer_schluessel") {
              if (e2.konflikt) m = { ampel: "rot", text: "Nicht geschickt · bitte den Auftrag neu geben", aktion: "fertig" };
              else { e2.alter_schluessel = e2.schluessel; e2.schluessel = neuerSchluessel(o.zufall); e2.konflikt = true; e2.naechster = 0; }
            }
            // Frist lief ab, während der Auftrag wartete: ohne Frist mit demselben Schlüssel nochmal (die Akademie hat nichts angelegt)
            if (r.body && r.body.error === "faellig_am_ungueltig" && e2.inhalt.faellig_am && !e2.frist_entfernt) {
              delete e2.inhalt.faellig_am; e2.frist_entfernt = true; e2.naechster = 0;
              m = { ampel: "gelb", text: "Frist war schon vorbei · wird ohne Frist geschickt", aktion: "neuer_versuch" };
            }
            if (m.aktion === "wiederholen" && r.body && r.body.error === "schueler_unbekannt" && jetzt() - e2.erstellt > 86400000) {
              m = { ampel: "rot", text: "Nicht geschickt · Schüler ist nicht in der Cloud. Bitte Sicherung prüfen.", aktion: "fertig" };
            }
            if (m.aktion === "wiederholen" && jetzt() - e2.erstellt > MAX_ALTER_MS) {
              m = { ampel: "rot", text: "Nicht angekommen · zu lange keine Verbindung. Bitte neu geben.", aktion: "fertig" };
            }
            if (m.aktion === "wiederholen") {
              e2.naechster = jetzt() + Math.min(WARTE_MAX_MS, WARTE_MIN_MS * Math.pow(2, Math.max(0, e2.versuche - 1)));
            }
            if (m.aktion === "fertig") {
              d.offen = d.offen.filter((x) => x !== e2 && x.schluessel !== e2.schluessel);
              ergebnisMerken(d, e2, m);
            } else if (!d.offen.includes(e2)) d.offen.push(e2);
            schreiben(d);
            fertig.push({ eintrag: e2, meldung: m });
            if (o.onErgebnis) { try { o.onErgebnis(e2, m); } catch (x) { /* Anzeige-Fehler stoppen die Warteschlange nicht */ } }
            if (m.aktion === "neuer_schluessel" || m.aktion === "neuer_versuch") { faellig.push(e2.schluessel); }
          }
        } finally { laeuft = null; }
        return fertig;
      })();
      return laeuft;
    }

    // Auftrag geben: Schlüssel EINMAL erzeugen, sofort dauerhaft speichern, dann senden.
    // inhalt = {kompass_schueler_id, video_id | tag_id, grund, satz?, faellig_am?}. Liefert die Meldung des ersten Versuchs.
    async function auftragGeben(inhalt) {
      const fehler = auftragPruefen(inhalt, new Date(jetzt()));
      if (fehler) return Object.assign({ schluessel: null }, FEHLER[fehler] || ROT(PROGRAMMFEHLER));
      let konto;
      if (o.konto) { try { konto = await o.konto(); } catch (x) { konto = null; } if (!konto) return Object.assign({ schluessel: null }, ROT("Nicht geschickt · bitte neu anmelden")); }
      const sauber = { kompass_schueler_id: String(inhalt.kompass_schueler_id), grund: inhalt.grund };
      if (inhalt.video_id) sauber.video_id = String(inhalt.video_id); else sauber.tag_id = String(inhalt.tag_id);
      const satz = satzBereinigen(inhalt.satz);
      if (satz) sauber.satz = satz;
      if (inhalt.faellig_am) sauber.faellig_am = String(inhalt.faellig_am);
      const d = lesen();
      // Doppeltipp: derselbe Inhalt wartet schon -> kein zweiter Auftrag
      const gleich = d.offen.find((e) => e.konto === konto && JSON.stringify(e.inhalt) === JSON.stringify(sauber));
      const e = gleich || { schluessel: neuerSchluessel(o.zufall), inhalt: sauber, erstellt: jetzt(), versuche: 0, naechster: 0 };
      if (!gleich && konto) e.konto = konto;
      if (!gleich) { d.offen.push(e); schreiben(d); }
      if (laeuft) await laeuft;
      const schl = e.schluessel;
      const st = lesen().offen.find((x) => x.schluessel === schl);
      if (st) { st.naechster = 0; schreiben(imSpeicher); }
      const erg = await abarbeiten();
      const meins = erg.filter((x) => x.eintrag.schluessel === schl || x.eintrag.alter_schluessel === schl).pop();
      if (meins) return Object.assign({ schluessel: meins.eintrag.schluessel, speicher_kaputt: speicherKaputt }, meins.meldung);
      const nochDa = lesen().offen.find((x) => x.schluessel === schl || x.alter_schluessel === schl);
      return Object.assign({ schluessel: schl, speicher_kaputt: speicherKaputt }, nochDa && nochDa.letzte ? nochDa.letzte : SPAETER, { aktion: nochDa ? "wiederholen" : "fertig" });
    }

    return {
      auftragGeben, abarbeiten,
      offene: () => lesen().offen.slice(),
      ergebnisse: () => lesen().ergebnisse.slice(),
      offenFuer: (sid) => lesen().offen.filter((e) => e.inhalt.kompass_schueler_id === String(sid)),
    };
  }

  // ---------- Senden über die Kompass-Brücke (Browser) ----------
  // supabase-js: Netzfehler = FunctionsFetchError/FunctionsRelayError (kein Status) -> 0; 4xx/5xx -> Status + Antwort.
  function sendenUeberBruecke(supa, funktion) {
    return async (payload) => {
      if (root.navigator && root.navigator.onLine === false) return { status: 0, body: null };
      try {
        const { data, error } = await supa.functions.invoke(funktion || "trigger-akademie-push", { body: payload });
        if (!error) return { status: 200, body: data };
        const ctx = error.context;
        if (ctx && typeof ctx.status === "number") {
          let body = null;
          try { body = typeof ctx.json === "function" ? await ctx.json() : null; } catch (e) { body = null; }
          return { status: ctx.status, body };
        }
        return { status: 0, body: null };
      } catch (e) { return { status: 0, body: null }; }
    };
  }

  const api = {
    GRUENDE, SATZ_MAX, FRIST_TAGE, SPEICHER_KEY,
    neuerSchluessel, naechsteFahrstunde, auftragPruefen, meldung, standAufbereiten, warteschlange, sendenUeberBruecke, satzBereinigen,
  };

  // ---------- Ladeschritt im Browser: nichts anzeigen, nur liegengebliebene Aufträge nachschicken ----------
  if (typeof window !== "undefined" && root === window) {
    let ws = null;
    const holen = () => {
      if (ws) return ws;
      if (typeof root.getSupa !== "function") return null;
      try {
        const supa = root.getSupa();
        const konto = async () => { const r = await supa.auth.getSession(); return (r && r.data && r.data.session && r.data.session.user && r.data.session.user.id) || null; };
        ws = warteschlange({ senden: sendenUeberBruecke(supa), konto });
      } catch (e) { ws = null; }
      return ws;
    };
    const nachschicken = () => {
      try {
        let roh = null;
        try { roh = root.localStorage.getItem(SPEICHER_KEY); } catch (e) { return; }
        if (!roh || roh.indexOf('"inhalt"') < 0) return; // nichts offen: keine Anfrage (nur offene Einträge haben "inhalt")
        const w = holen();
        if (w && w.offene().length) w.abarbeiten().catch(() => {});
      } catch (e) { /* still */ }
    };
    api.warteschlangeApp = holen; // für die späteren Bildschirme: dieselbe Warteschlange
    // Für die Abmelde-Warnung der App: liegen noch nicht angekommene Aufträge auf dem Gerät?
    api.offeneVorhanden = () => {
      try { if (ws && ws.offene().length) return true; } catch (e) { /* weiter mit dem Speicher */ }
      try { const d = JSON.parse(root.localStorage.getItem(SPEICHER_KEY) || "null"); return !!(d && Array.isArray(d.offen) && d.offen.length); } catch (e) { return false; }
    };
    // Vor dem Abmelden: wartende Aufträge noch einmal (höchstens ms lang) schicken. true = es wartet danach noch etwas.
    api.vorAbmelden = async (ms) => {
      try {
        if (!api.offeneVorhanden()) return false;
        const w = holen();
        if (w) await Promise.race([w.abarbeiten(true).catch(() => {}), new Promise((r) => setTimeout(r, ms || 4000))]);
      } catch (e) { /* still */ }
      return api.offeneVorhanden();
    };
    root.addEventListener("online", nachschicken);
    root.addEventListener("load", () => setTimeout(nachschicken, 8000));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) nachschicken(); });
    setInterval(nachschicken, 5 * 60000);
  }

  root.Lernschleife = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
