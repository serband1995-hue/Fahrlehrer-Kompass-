/* Büro: Schüler aus einer CSV-Datei importieren (Runde 1, Team 4).
   Ablauf in einem Fenster (mit Zurück-Taste wie alle Fenster): 1 Datei wählen · 2 Spalten zuordnen und Vorschau mit Fehlern/Dubletten ·
   3 Ergebnis mit „Import rückgängig“.
   Gespeichert wird genau wie „+ Schüler anlegen“ (schuelerDialog in buero.js): gleiche Spalten, gleiche Rechte (RLS der Datenbank),
   Kundennummer vergibt weiter nur der Server (eine Kundennummer aus der Datei dient nur dem Abgleich auf Dubletten).
   Rückgängig: Jeder Import-Schüler trägt in der Büro-Notiz „CSV-Import TT.MM.JJJJ HH:MM“. Daran findet man den letzten Lauf auch nach dem
   Neuladen, ohne neue Spalte. Entfernt wird nur, woran noch nichts hängt (Termine, Zahlungen, Notizen …). Das Büro darf in der Datenbank
   nicht endgültig löschen (Regel „Buero loescht nicht endgueltig“): dann kommen die Schüler ins Archiv, mit Vermerk, und zählen nicht mehr
   als Dubletten. Die Leitung darf löschen. */
(function () {
  "use strict";
  const MAX_ZEILEN = 2000, MAX_BYTES = 3 * 1024 * 1024;
  const MARKE = "CSV-Import ", MARKE_WEG = "CSV-Import rückgängig";

  const FELDER = [
    ["", "– nicht übernehmen –"], ["name", "Name (vollständig)"], ["vorname", "Vorname"], ["nachname", "Nachname"],
    ["telefon", "Telefon"], ["email", "E-Mail"], ["geburtsdatum", "Geburtsdatum"],
    ["anschrift", "Anschrift in einer Spalte"], ["strasse", "Straße und Hausnummer"], ["plz", "PLZ"], ["ort", "Ort"],
    ["klasse", "Klasse"], ["fahrlehrer", "Fahrlehrer"], ["kundennummer", "Kundennummer (nur Abgleich)"], ["bewerbernummer", "Bewerbernummer"],
  ];
  const SYN = {
    name: ["name", "vollername", "schuelername", "schueler", "kunde", "kundenname", "teilnehmer", "fahrschueler"],
    vorname: ["vorname", "firstname", "givenname"],
    nachname: ["nachname", "familienname", "zuname", "surname", "lastname"],
    telefon: ["telefon", "tel", "telefonnummer", "handy", "mobil", "mobilnummer", "handynummer", "mobiltelefon", "phone", "rufnummer", "telefonmobil"],
    email: ["email", "emailadresse", "mail", "mailadresse", "emailadr"],
    geburtsdatum: ["geburtsdatum", "geburtstag", "geboren", "gebdatum", "gebdat", "geburtsdat", "gebam", "dob", "birthday"],
    anschrift: ["anschrift", "adresse"],
    strasse: ["strasse", "strassenr", "strasseundhausnummer", "strassehausnummer", "str", "street", "strassehnr"],
    plz: ["plz", "postleitzahl", "zip"],
    ort: ["ort", "stadt", "wohnort", "city"],
    klasse: ["klasse", "fuehrerscheinklasse", "fsklasse", "klassen", "fuehrerschein"],
    fahrlehrer: ["fahrlehrer", "fahrlehrerin", "lehrer", "ausbilder"],
    kundennummer: ["kundennummer", "kundennr", "kdnr", "kundenno", "kundenid"],
    bewerbernummer: ["bewerbernummer", "bewerbernr", "ruecklaufnummer", "ruecklaufnr", "bewerbernummerruecklaufnummer"],
  };
  const norm = (s) => String(s == null ? "" : s).toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]/g, "");
  const namensSchluessel = (s) => String(s || "").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").split(/[^a-z0-9]+/).filter(Boolean).sort().join(" ");
  const ziffern = (s) => String(s || "").replace(/\D/g, "");

  const darfImport = () => !!(typeof S !== "undefined" && S.profil && ["buero", "fahrschule_admin", "super_admin"].includes(S.profil.rolle));

  // Spaltenüberschriften → Felder (jedes Feld höchstens einmal, die erste passende Spalte gewinnt)
  function zuordnen(kopf) {
    const map = kopf.map(() => ""), belegt = new Set();
    const finde = (n, exakt) => {
      for (const [feld, liste] of Object.entries(SYN)) {
        if (belegt.has(feld)) continue;
        if (liste.includes(n) || (!exakt && liste.some((s) => s.length >= 5 && n.startsWith(s)))) return feld;
      }
      return "";
    };
    for (const exakt of [true, false]) kopf.forEach((k, i) => {
      if (map[i]) return;
      const f = finde(norm(k), exakt);
      if (f) { map[i] = f; belegt.add(f); }
    });
    return map;
  }

  // 31.12.1999 · 31.12.99 · 1999-12-31 · 31/12/1999 · Excel-Zahl → ISO oder null
  function datumLesen(t) {
    t = String(t || "").trim();
    if (!t) return { leer: true };
    let j, m, d, a;
    if ((a = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/))) { j = +a[1]; m = +a[2]; d = +a[3]; }
    else if ((a = t.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/))) { d = +a[1]; m = +a[2]; j = +a[3]; }
    else if ((a = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2})$/))) { d = +a[1]; m = +a[2]; const yy = +a[3], jetzt = new Date().getFullYear() % 100; j = yy > jetzt ? 1900 + yy : 2000 + yy; }
    else if (/^\d{5}$/.test(t) && +t > 1000 && +t < 80000) { const dt = new Date(Date.UTC(1899, 11, 30) + +t * 86400000); j = dt.getUTCFullYear(); m = dt.getUTCMonth() + 1; d = dt.getUTCDate(); }
    else return { fehler: true };
    const dt = new Date(Date.UTC(j, m - 1, d));
    if (dt.getUTCFullYear() !== j || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return { fehler: true };
    const iso = `${String(j).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (j < 1900 || iso > new Date().toISOString().slice(0, 10)) return { fehler: true };
    return { iso };
  }
  function klasseLesen(t) {
    const k = String(t || "").trim().toUpperCase().replace(/\s+/g, "");
    if (!k || k === "SCHALTER" || k === "SCHALTUNG") return "B";
    if (["AUTOMATIK", "BAUTOMATIK", "B-AUTOMATIK", "B(AUTOMATIK)"].includes(k)) return "B78";
    const kk = k.replace(/-/g, "").replace(/\(.*\)$/, "");
    return KLASSEN.some(([id]) => id === kk) ? kk : null;
  }
  function lehrerFinden(t) {
    const n = namensSchluessel(t);
    if (!n) return null;
    const l = S.lehrer.filter((x) => x.aktiv !== false);
    return l.find((x) => namensSchluessel(x.name) === n) || l.find((x) => String(x.email || "").toLowerCase() === String(t).trim().toLowerCase()) || null;
  }

  // Eine Zeile der Datei → geprüfte Werte
  function zeileBauen(zelle, map, nr) {
    const w = {}; // erstes nicht leeres Feld je Zuordnung
    map.forEach((f, i) => { if (f && !(f in w && w[f] !== "")) w[f] = (zelle[i] || "").trim(); });
    const fehler = [], hinweise = [], r = { nr, fehler, hinweise };
    const name = (w.name || [w.vorname, w.nachname].filter(Boolean).join(" ")).replace(/\s+/g, " ").trim();
    if (!name) fehler.push("Name fehlt"); else if (name.length > 100) fehler.push("Name zu lang (höchstens 100 Zeichen)");
    r.name = name;
    r.telefon = (w.telefon || "").trim();
    if (r.telefon && (!/^[+\d][\d\s()/.\-+]*$/.test(r.telefon) || ziffern(r.telefon).length < 6 || r.telefon.length > 40)) fehler.push("Telefon ungültig");
    r.email = (w.email || "").trim();
    if (r.email && (r.email.length > 200 || !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(r.email))) fehler.push("E-Mail ungültig");
    const g = datumLesen(w.geburtsdatum);
    if (g.fehler) fehler.push("Geburtsdatum ungültig"); else r.geburtsdatum = g.iso || "";
    let strasse = w.strasse || "", plz = w.plz || "", ort = w.ort || "";
    if (w.anschrift && !strasse && !plz && !ort) {
      const a = w.anschrift.match(/^(.*?)[,;]\s*(\d{5})\s+(.+)$/);
      if (a) { strasse = a[1].trim(); plz = a[2]; ort = a[3].trim(); } else strasse = w.anschrift;
    }
    if (plz && /^\d{4}$/.test(plz)) { plz = "0" + plz; hinweise.push("PLZ mit 0 ergänzt"); }
    if (plz && !KR.plzOk(plz)) fehler.push("PLZ hat nicht 5 Ziffern");
    if (strasse.length > 120) fehler.push("Straße zu lang");
    if (ort.length > 80) fehler.push("Ort zu lang");
    r.strasse = strasse; r.plz = plz; r.ort = ort;
    const kl = klasseLesen(w.klasse);
    if (kl == null) fehler.push("Klasse unbekannt: " + w.klasse); else r.klasse = kl;
    r.fahrlehrer_id = null;
    if (w.fahrlehrer) {
      const l = lehrerFinden(w.fahrlehrer);
      if (l) r.fahrlehrer_id = l.id; else hinweise.push("Fahrlehrer „" + w.fahrlehrer + "“ nicht gefunden, kommt ohne Fahrlehrer");
    }
    r.bewerbernummer = (w.bewerbernummer || "").trim();
    if (r.bewerbernummer.length > 40) fehler.push("Bewerbernummer zu lang");
    r.kundennummer = ziffern(w.kundennummer);
    return r;
  }

  function gebVon(x) { return String((x.ausbildung || {}).geburtsdatum || x.geburtsdatum || ""); }
  // Dubletten: gleicher Name + Geburtsdatum, gleiche Telefonnummer (letzte 9 Ziffern), gleiche E-Mail, gleiche Bewerber-/Kundennummer.
  // Gegen vorhandene Schüler (ohne rückgängig gemachte Importe) und gegen frühere gültige Zeilen der Datei.
  function dublettenPruefen(zeilen) {
    const vorhanden = S.schueler.filter((x) => !String(x.buero_notiz || "").startsWith(MARKE_WEG))
      .map((x) => ({ wer: x.name, nk: namensSchluessel(x.name), geb: gebVon(x).slice(0, 10), tel: ziffern(x.telefon).slice(-9), mail: String(x.email || "").toLowerCase(), bn: String(x.bewerbernummer || "").toLowerCase(), kn: x.kundennummer ? String(x.kundennummer) : "" }));
    const gesehen = [];
    for (const r of zeilen) {
      const k = { wer: "Zeile " + r.nr + " der Datei", nk: namensSchluessel(r.name), geb: r.geburtsdatum || "", tel: ziffern(r.telefon).slice(-9), mail: r.email.toLowerCase(), bn: r.bewerbernummer.toLowerCase(), kn: r.kundennummer };
      const treffer = (v) => {
        if (k.nk && k.geb && v.nk === k.nk && v.geb === k.geb) return "Name und Geburtsdatum";
        if (k.tel.length >= 7 && v.tel === k.tel) return "Telefonnummer";
        if (k.mail && v.mail === k.mail) return "E-Mail";
        if (k.bn && v.bn === k.bn) return "Bewerbernummer";
        if (k.kn && v.kn === k.kn) return "Kundennummer";
        return "";
      };
      for (const v of vorhanden) { const g = treffer(v); if (g) { r.dublette = { mit: v.wer, grund: g, inDatei: false }; break; } }
      if (!r.dublette) for (const v of gesehen) { const g = treffer(v); if (g) { r.dublette = { mit: v.wer, grund: g, inDatei: true }; break; } }
      if (!r.fehler.length && !r.dublette) gesehen.push(k);
    }
  }

  // ---------- Rückgängig ----------
  function letzterLauf() {
    const gruppen = new Map();
    for (const x of S.schueler) {
      const n = String(x.buero_notiz || "");
      if (!n.startsWith(MARKE) || n.startsWith(MARKE_WEG)) continue;
      if (!gruppen.has(n)) gruppen.set(n, []);
      gruppen.get(n).push(x);
    }
    let best = null;
    for (const [note, liste] of gruppen) {
      const t = liste.reduce((m, x) => (String(x.erstellt_am || "") > m ? String(x.erstellt_am || "") : m), "");
      if (!best || t > best.t || (t === best.t && note > best.note)) best = { note, t, ids: liste.map((x) => x.id) };
    }
    return best ? { text: best.note.slice(MARKE.length), ids: best.ids } : null;
  }
  async function haengtDran(ids) {
    const dran = new Set();
    const lokal = [["termine", "schueler_id"], ["pruefungen", "schueler_id"], ["pruefungstermine", "schueler_id"], ["verkaeufe", "schueler_id"], ["aufgaben", "schueler_id"], ["notizen", "schueler_id"], ["theorie", "schueler_id"]];
    for (const [liste, feld] of lokal) (S[liste] || []).forEach((e) => { if (e && ids.includes(e[feld])) dran.add(e[feld]); });
    ids.forEach((id) => { const x = S.schueler.find((y) => y.id === id); if (x && typeof zahlungSperre === "function" && zahlungSperre(x)) dran.add(id); if (x && x.paket_id) dran.add(id); });
    // Frisch aus der Datenbank (andere Geräte): Termine, Belege, Pakete. Fehlt eine Tabelle, zählt sie nicht.
    for (const tab of ["kalender_termine", "zahlungsbelege", "schueler_pakete", "schueler_notizen", "schueler_aufgaben"]) {
      try {
        const res = await supa.from(tab).select("schueler_id").in("schueler_id", ids);
        if (res.error) { if (!/does not exist|schema cache|relation/i.test(res.error.message || "")) throw new Error(res.error.message); continue; }
        (res.data || []).forEach((z) => dran.add(z.schueler_id));
      } catch (e) { throw new Error("Prüfung vor dem Rückgängig ging nicht (" + tab + "): " + (e.message || e)); }
    }
    return dran;
  }
  async function rueckgaengig(ids) {
    const dran = await haengtDran(ids);
    const frei = ids.filter((id) => !dran.has(id));
    let geloescht = [], archiviert = [];
    if (frei.length) {
      const res = await supa.from("schueler").delete().in("id", frei).select("id");
      if (res.error) throw new Error(dbFehlerText(res.error));
      geloescht = (res.data || []).map((x) => x.id);
      const rest = frei.filter((id) => !geloescht.includes(id));
      if (rest.length) {
        const heute = KR.todayISO();
        const up = await supa.from("schueler").update({ inaktiv_seit: heute, buero_notiz: MARKE_WEG + " " + datumDE(heute) }).in("id", rest).select("*");
        if (up.error) throw new Error(dbFehlerText(up.error));
        archiviert = (up.data || []).map((x) => x.id);
        (up.data || []).forEach((z) => { const i = S.schueler.findIndex((y) => y.id === z.id); if (i >= 0) S.schueler[i] = z; });
      }
      S.schueler = S.schueler.filter((x) => !geloescht.includes(x.id));
    }
    zeichne();
    return { geloescht: geloescht.length, archiviert: archiviert.length, bleiben: dran.size, nichtErreicht: frei.length - geloescht.length - archiviert.length };
  }
  function rueckText(e) {
    const t = [];
    if (e.geloescht) t.push(e.geloescht + (e.geloescht === 1 ? " Schüler entfernt" : " Schüler entfernt"));
    if (e.archiviert) t.push(e.archiviert + " ins Archiv gelegt (das Büro darf nicht endgültig löschen; die Leitung kann sie dort löschen)");
    if (e.bleiben) t.push(e.bleiben + (e.bleiben === 1 ? " bleibt, weil schon Termine, Zahlungen oder Notizen daran hängen" : " bleiben, weil schon Termine, Zahlungen oder Notizen daran hängen"));
    if (e.nichtErreicht) t.push(e.nichtErreicht + " nicht geändert (Berechtigung)");
    return t.join(". ") + (t.length ? "." : "Nichts zu tun.");
  }

  // ---------- Anlegen (wie schuelerDialog, Zweig „neu“) ----------
  async function anlegen(rows, marke, fortschritt) {
    const heute = KR.todayISO();
    let adresseGeht = typeof schuelerSpalteDa === "function" ? schuelerSpalteDa("strasse") : true;
    const zeile = (r) => {
      const werte = {
        name: r.name, telefon: r.telefon || null, email: r.email || null, paket_id: null, ausbildungsart: "ersterwerb", klasse: r.klasse || "B", vertrag_am: heute,
        buero_notiz: marke, bewerbernummer: r.bewerbernummer || null,
      };
      if (adresseGeht) Object.assign(werte, KR.adresseNorm({ strasse: r.strasse, plz: r.plz, ort: r.ort }));
      const ausb = { form: formAusKlasse(werte.klasse), umschreiber: false };
      if (r.geburtsdatum) ausb.geburtsdatum = r.geburtsdatum;
      return Object.assign({ id: neueSchuelerId(), fahrschule_id: S.fsId, fahrlehrer_id: r.fahrlehrer_id || null, status: "aktiv", erstellt_von: S.user.id, ausbildung: ausb }, werte);
    };
    const ok = [], fehl = [];
    const einfuegen = async (liste) => supa.from("schueler").insert(liste.map((x) => x.z)).select("*");
    const spalteFehlt = (err) => typeof adresseSpalteFehlt === "function" && adresseSpalteFehlt(err);
    let alle = rows.map((r) => ({ r, z: zeile(r) }));
    for (let i = 0; i < alle.length; i += 50) {
      const teil = alle.slice(i, i + 50);
      let res = await einfuegen(teil);
      if (res.error && spalteFehlt(res.error) && teil.some((x) => "strasse" in x.z)) {
        adresseGeht = false; // Datenbank ohne Adress-Spalten: ohne Anschrift weiter, wie beim einzelnen Anlegen
        alle.forEach((x) => { ["strasse", "plz", "ort"].forEach((k) => { delete x.z[k]; }); });
        res = await einfuegen(teil);
      }
      if (!res.error && res.data && res.data.length === teil.length) { res.data.forEach((z) => { S.schueler.push(z); ok.push(z); }); }
      else {
        // ein Teil ging nicht: einzeln, damit nur die wirklich fehlerhaften Zeilen fehlen (halb Eingefügtes gibt es nicht: ein Insert ist alles oder nichts)
        for (const x of teil) {
          const e = await einfuegen([x]);
          if (!e.error && e.data && e.data.length) { S.schueler.push(e.data[0]); ok.push(e.data[0]); }
          else fehl.push({ nr: x.r.nr, name: x.r.name, grund: e.error ? dbFehlerText(e.error) : "keine Berechtigung" });
        }
      }
      if (fortschritt) fortschritt(Math.min(i + 50, alle.length), alle.length);
    }
    return { ok, fehl };
  }

  // ---------- Fenster ----------
  function importDialog() {
    if (!darfImport()) return;
    const ST = { datei: "", kodierung: "", trenner: "", kopf: [], daten: [], map: [], zeilen: [], schritt: 1, dubletten: "weg", lauf: null, rueck: false };
    const lauf = letzterLauf();
    const body = `<div data-imp-schritt1>
        <p>Eine Tabelle mit Schülern als CSV-Datei wählen (Excel: „Speichern unter“ → „CSV UTF-8“; Semikolon und Komma gehen, auch alte Dateien mit Umlauten). Höchstens ${MAX_ZEILEN} Zeilen.</p>
        <label class="voll">Datei<input type="file" id="impDatei" accept=".csv,.txt,text/csv,text/plain"></label>
        <p class="leise klein">Die erste Zeile muss die Spaltennamen enthalten. Pflicht ist nur der Name (eine Spalte „Name“ oder „Vorname“ und „Nachname“). Die Kundennummer vergibt das System; eine Kundennummer aus der Datei hilft nur beim Erkennen von Dubletten.</p>
        <div data-imp-meldung role="alert"></div>
        ${lauf ? `<div class="imp-letzter"><p class="leise klein">Letzter Import: ${esc(lauf.text)}, ${lauf.ids.length} Schüler.</p><button type="button" class="knopf klein" data-imp-letzter>Diesen Import rückgängig machen</button></div>` : ""}
      </div>
      <div data-imp-schritt2 hidden></div>
      <div data-imp-schritt3 hidden></div>`;
    const dlg = oeffneDialog("Schüler importieren", body, async (form) => {
      if (ST.schritt === 1) { if (!ST.zeilen.length) { meld("Bitte zuerst eine Datei wählen."); return false; } return false; }
      if (ST.schritt === 2) { await importieren(); return false; }
      return true; // Schritt 3: Fertig
    }, "Importieren");
    dlg.classList.add("imp-dialog");
    const knopf = dlg.querySelector("footer button[value=ok]");
    const s1 = dlg.querySelector("[data-imp-schritt1]"), s2 = dlg.querySelector("[data-imp-schritt2]"), s3 = dlg.querySelector("[data-imp-schritt3]");
    const meld = (t) => { s1.querySelector("[data-imp-meldung]").innerHTML = t ? `<p class="fl-warnung">${esc(t)}</p>` : ""; };
    const zeigeSchritt = (n) => {
      ST.schritt = n; s1.hidden = n !== 1; s2.hidden = n !== 2; s3.hidden = n !== 3;
      knopf.hidden = n === 1;
      const abbr = dlg.querySelector("footer [data-schliessen]"); if (abbr) abbr.hidden = n === 3;
    };
    zeigeSchritt(1);

    const rechnen = () => {
      ST.zeilen = ST.daten.map((z, i) => zeileBauen(z, ST.map, i + 2));
      dublettenPruefen(ST.zeilen.filter((r) => true));
    };
    const anzahlen = () => {
      const fehler = ST.zeilen.filter((r) => r.fehler.length), dub = ST.zeilen.filter((r) => !r.fehler.length && r.dublette);
      const gueltig = ST.zeilen.filter((r) => !r.fehler.length && (!r.dublette || ST.dubletten === "an"));
      return { fehler, dub, gueltig };
    };
    const vorschau = () => {
      const a = anzahlen();
      const mitName = ST.map.includes("name") || (ST.map.includes("vorname") || ST.map.includes("nachname"));
      s2.querySelector("[data-imp-summe]").innerHTML = `<b>${ST.zeilen.length}</b> Zeilen: <b>${a.gueltig.length}</b> werden importiert, <b>${a.dub.length}</b> Dubletten${ST.dubletten === "an" ? " (werden mit angelegt)" : " (werden übersprungen)"}, <b>${a.fehler.length}</b> mit Fehler (werden nicht importiert).${mitName ? "" : " <span class=\"imp-fehler\">Ohne Spalte „Name“ oder „Vorname“/„Nachname“ geht kein Import.</span>"}`;
      s2.querySelector("[data-imp-tabelle]").innerHTML = ST.zeilen.map((r) => {
        const art = r.fehler.length ? "fehler" : r.dublette ? "dublette" : "ok";
        const text = r.fehler.length ? r.fehler.join(", ") : r.dublette ? `Dublette: ${r.dublette.grund} wie ${r.dublette.mit}` + (ST.dubletten === "an" ? " (wird angelegt)" : "") : "";
        const plus = r.hinweise.length ? r.hinweise.join("; ") : "";
        const stat = art === "fehler" ? "Fehler" : art === "dublette" ? (ST.dubletten === "an" ? "Anlegen" : "Überspringen") : "Anlegen";
        return `<tr class="imp-${art}" data-imp-zeile="${r.nr}"><td class="zahlspalte">${r.nr}</td><td><span class="marke-pill ${art === "fehler" ? "rot" : art === "dublette" ? "gelb" : "gruen"}">${stat}</span></td><td>${esc(r.name)}</td><td>${esc(r.telefon)}</td><td>${esc(r.email)}</td><td>${esc(r.geburtsdatum ? datumDE(r.geburtsdatum) : "")}</td><td>${esc(r.klasse || "")}</td><td>${esc(r.fahrlehrer_id ? lehrerName(r.fahrlehrer_id) : "")}</td><td>${text ? `<span class="${art === "fehler" ? "imp-fehler" : "imp-warn"}">${esc(text)}</span>` : ""}${plus ? `<span class="leise klein"> ${esc(plus)}</span>` : ""}</td></tr>`;
      }).join("");
      knopf.textContent = a.gueltig.length === 1 ? "1 Schüler importieren" : a.gueltig.length + " Schüler importieren";
      knopf.disabled = !a.gueltig.length || !mitName;
    };
    const zuordnungHTML = () => ST.kopf.map((k, i) => `<label class="imp-spalte"><span class="imp-spaltenname">${esc(k || "(ohne Name)")}</span><span class="leise klein">${esc((ST.daten.find((z) => (z[i] || "").trim()) || [])[i] || "")}</span>
        <select data-imp-spalte="${i}" aria-label="Spalte ${esc(k)} zuordnen">${FELDER.map(([id, n]) => `<option value="${id}"${ST.map[i] === id ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`).join("");
    const schritt2 = () => {
      s2.innerHTML = `<p class="leise klein">${esc(ST.datei)} · ${ST.daten.length} Zeilen · Trennzeichen ${ST.trenner === ";" ? "Semikolon" : ST.trenner === "\t" ? "Tabulator" : "Komma"} · Zeichensatz ${esc(ST.kodierung)}</p>
        <h3>Spalten zuordnen</h3><div class="imp-zuordnung" data-imp-zuordnung>${zuordnungHTML()}</div>
        <fieldset class="imp-dub"><legend>Dubletten (gleicher Name und Geburtsdatum, gleiche Telefonnummer oder E-Mail, in der Datei oder schon vorhanden)</legend>
          <label class="wahl"><input type="radio" name="impDub" value="weg"${ST.dubletten === "weg" ? " checked" : ""}> Überspringen (empfohlen)</label>
          <label class="wahl"><input type="radio" name="impDub" value="an"${ST.dubletten === "an" ? " checked" : ""}> Trotzdem anlegen</label></fieldset>
        <h3>Vorschau</h3><p data-imp-summe></p>
        <div class="tabellen-kasten imp-kasten"><table class="tabelle imp-tab"><thead><tr><th class="zahlspalte">Zeile</th><th>Aktion</th><th>Name</th><th>Telefon</th><th>E-Mail</th><th>Geburtsdatum</th><th>Klasse</th><th>Fahrlehrer</th><th>Hinweis</th></tr></thead><tbody data-imp-tabelle></tbody></table></div>`;
      s2.querySelectorAll("[data-imp-spalte]").forEach((s) => s.addEventListener("change", () => {
        ST.map[+s.dataset.impSpalte] = s.value;
        // ein Feld nur einmal: wird es woanders gewählt, dort auf „nicht übernehmen“
        if (s.value) ST.map.forEach((f, j) => { if (j !== +s.dataset.impSpalte && f === s.value) { ST.map[j] = ""; const o = s2.querySelector(`[data-imp-spalte="${j}"]`); if (o) o.value = ""; } });
        rechnen(); vorschau();
      }));
      s2.querySelectorAll("[name=impDub]").forEach((r) => r.addEventListener("change", () => { ST.dubletten = r.value; vorschau(); }));
      rechnen(); vorschau();
      zeigeSchritt(2);
    };

    const dateiLesen = async (datei) => {
      meld("");
      if (!datei) return;
      if (datei.size > MAX_BYTES) { meld("Die Datei ist zu groß (höchstens 3 MB)."); return; }
      let bytes;
      try { bytes = new Uint8Array(await datei.arrayBuffer()); } catch (e) { meld("Die Datei lässt sich nicht lesen."); return; }
      const d = BExport.dekodiere(bytes);
      const z = BExport.zerlege(d.text);
      if (z.zeilen.length < 2) { meld("In der Datei stehen keine Schüler (nur eine Kopfzeile oder leer)."); return; }
      if (z.zeilen.length - 1 > MAX_ZEILEN) { meld(`Die Datei hat ${z.zeilen.length - 1} Zeilen. Es gehen höchstens ${MAX_ZEILEN} auf einmal: bitte in mehrere Dateien teilen.`); return; }
      ST.datei = datei.name; ST.kodierung = d.kodierung; ST.trenner = z.trenner;
      ST.kopf = z.zeilen[0]; ST.daten = z.zeilen.slice(1);
      ST.map = zuordnen(ST.kopf);
      schritt2();
    };
    dlg.querySelector("#impDatei").addEventListener("change", (e) => dateiLesen(e.target.files && e.target.files[0]));
    const bl = dlg.querySelector("[data-imp-letzter]");
    if (bl) bl.addEventListener("click", async () => {
      if (!(await bestaetige("Letzten Import rückgängig machen?", `${lauf.ids.length} Schüler aus dem Import vom ${lauf.text} werden entfernt, soweit noch nichts daran hängt.`, "Ja, rückgängig", "Nein", true))) return;
      bl.disabled = true;
      try { const e = await rueckgaengig(lauf.ids); s1.querySelector(".imp-letzter").innerHTML = `<p>${esc(rueckText(e))}</p>`; toast(rueckText(e)); }
      catch (err) { toast("Rückgängig ging nicht: " + (err.message || err), true); bl.disabled = false; }
    });

    const importieren = async () => {
      const a = anzahlen();
      if (!a.gueltig.length) return;
      knopf.disabled = true;
      const jetzt = new Date();
      const marke = MARKE + datumDE(KR.todayISO()) + " " + String(jetzt.getHours()).padStart(2, "0") + ":" + String(jetzt.getMinutes()).padStart(2, "0");
      s2.querySelector("[data-imp-summe]").textContent = "Wird angelegt …";
      let erg;
      try { erg = await anlegen(a.gueltig, marke, (n, m) => { s2.querySelector("[data-imp-summe]").textContent = `Wird angelegt … ${n} von ${m}`; }); }
      catch (e) { toast("Import abgebrochen: " + (e.message || e), true); knopf.disabled = false; vorschau(); return; }
      ST.lauf = erg.ok.map((x) => x.id);
      zeichne();
      delete dlg.dataset.geaendert; // nichts mehr, was verloren ginge
      s3.innerHTML = `<h3>Fertig</h3><p data-imp-ergebnis><b>${erg.ok.length}</b> ${erg.ok.length === 1 ? "Schüler" : "Schüler"} angelegt${a.dub.length && ST.dubletten === "weg" ? `, <b>${a.dub.length}</b> Dubletten übersprungen` : ""}${a.fehler.length ? `, <b>${a.fehler.length}</b> Zeilen mit Fehler nicht importiert` : ""}${erg.fehl.length ? `, <b>${erg.fehl.length}</b> von der Datenbank abgelehnt` : ""}.</p>
        ${erg.fehl.length ? `<ul class="imp-liste">${erg.fehl.map((f) => `<li>Zeile ${f.nr} (${esc(f.name)}): ${esc(f.grund)}</li>`).join("")}</ul>` : ""}
        <p class="leise klein">Die Schüler tragen in der Büro-Notiz „${esc(marke)}“. Noch ohne Fahrlehrer? Die Liste „Aktiv“ zeigt sie zum Zuordnen.</p>
        <div data-imp-rueck>${erg.ok.length ? `<button type="button" class="knopf" data-imp-rueckgaengig>Import rückgängig</button>` : ""}</div>`;
      zeigeSchritt(3); knopf.textContent = "Fertig"; knopf.disabled = false;
      toast(`${erg.ok.length} ${erg.ok.length === 1 ? "Schüler" : "Schüler"} importiert`);
      const rk = s3.querySelector("[data-imp-rueckgaengig]");
      if (rk) rk.addEventListener("click", async () => {
        if (!(await bestaetige("Import rückgängig machen?", `${ST.lauf.length} Schüler dieses Imports werden entfernt, soweit noch nichts daran hängt.`, "Ja, rückgängig", "Nein", true))) return;
        rk.disabled = true;
        try { const e = await rueckgaengig(ST.lauf); s3.querySelector("[data-imp-rueck]").innerHTML = `<p data-imp-rueckmeldung>${esc(rueckText(e))}</p>`; toast(rueckText(e)); }
        catch (err) { toast("Rückgängig ging nicht: " + (err.message || err), true); rk.disabled = false; }
      });
    };
    return dlg;
  }

  window.BImport = { importDialog, darfImport, zuordnen, zeileBauen, datumLesen, klasseLesen, letzterLauf };
})();
