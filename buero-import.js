/* Büro: Schüler aus einer CSV-Datei importieren (Runde 1, Team 4).
   Ablauf in einem Fenster (mit Zurück-Taste wie alle Fenster): 1 Datei wählen · 2 Spalten zuordnen und Vorschau mit Fehlern/Dubletten ·
   3 Ergebnis mit „Import rückgängig“.
   Gespeichert wird genau wie „+ Schüler anlegen“ (schuelerDialog in buero.js): gleiche Spalten, gleiche Rechte (RLS der Datenbank),
   Kundennummer vergibt weiter nur der Server (eine Kundennummer aus der Datei dient nur dem Abgleich auf Dubletten).
   Rückgängig: Jeder Import-Schüler trägt in der Büro-Notiz „CSV-Import #<Kennung> TT.MM.JJJJ HH:MM ~<Prüfsumme>“. Die Kennung gruppiert den Lauf
   (auch nach dem Neuladen und auf anderen Geräten, ohne neue Spalte), die Prüfsumme hält Name, Telefon, E-Mail, Klasse, Vertrag am, Ausbildungsart
   und Fahrlehrer fest: stimmt sie nicht mehr, wurde der Schüler seit dem Import geändert und bleibt aktiv. Es wird NIE gelöscht (an Schülern hängen
   Eltern-Mail, Prüfungen, Provisionen …): „Import rückgängig“ legt die Schüler ins Archiv, bis 24 Stunden nach dem Import, nur für den eigenen Lauf,
   nur ungeänderte Schüler, an denen nichts hängt. Archivierte zählen nicht mehr als Dubletten. */
(function () {
  "use strict";
  const MAX_ZEILEN = 2000, MAX_BYTES = 3 * 1024 * 1024;
  const MARKE = "CSV-Import ", MARKE_WEG = "CSV-Import rückgängig";

  const FELDER = [
    ["", "– nicht übernehmen –"], ["name", "Name (vollständig)"], ["vorname", "Vorname"], ["nachname", "Nachname"],
    ["telefon", "Telefon"], ["email", "E-Mail"], ["geburtsdatum", "Geburtsdatum"],
    ["anschrift", "Anschrift in einer Spalte"], ["strasse", "Straße und Hausnummer"], ["plz", "PLZ"], ["ort", "Ort"],
    ["klasse", "Klasse"], ["ausbildungsart", "Ausbildungsart"], ["vertrag_am", "Vertrag am"], ["fahrlehrer", "Fahrlehrer"], ["kundennummer", "Kundennummer (nur Abgleich)"], ["bewerbernummer", "Bewerbernummer"],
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
    ausbildungsart: ["ausbildungsart", "art", "ausbildung"],
    vertrag_am: ["vertragam", "vertragsdatum", "anmeldedatum", "anmeldung", "anmeldungam", "vertrag", "vertragsabschluss", "vertragsbeginn"],
    fahrlehrer: ["fahrlehrer", "fahrlehrerin", "lehrer", "ausbilder"],
    kundennummer: ["kundennummer", "kundennr", "kdnr", "kundenno", "kundenid"],
    bewerbernummer: ["bewerbernummer", "bewerbernr", "ruecklaufnummer", "ruecklaufnr", "bewerbernummerruecklaufnummer"],
  };
  // Kurzwörter nur als genauer Treffer („Vertragsnummer“ ist nicht „Vertrag am“, „Ausbildungsbeginn“ nicht „Ausbildungsart“)
  const NUR_EXAKT = new Set(["art", "ausbildung", "vertrag", "anmeldung", "adresse", "anschrift", "kunde", "schueler"]);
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
        if (liste.includes(n) || (!exakt && liste.some((s) => s.length >= 5 && !NUR_EXAKT.has(s) && n.startsWith(s)))) return feld;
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
  function datumLesen(t, zukunftOk) {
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
    if (j < 1900 || (!zukunftOk && iso > new Date().toISOString().slice(0, 10))) return { fehler: true };
    return { iso };
  }
  function klasseLesen(t) {
    const k = String(t || "").trim().toUpperCase().replace(/\s+/g, "");
    if (!k || k === "SCHALTER" || k === "SCHALTUNG") return "B";
    if (["AUTOMATIK", "BAUTOMATIK", "B-AUTOMATIK", "B(AUTOMATIK)"].includes(k)) return "B78";
    const kk = k.replace(/-/g, "").replace(/\(.*\)$/, "");
    return KLASSEN.some(([id]) => id === kk) ? kk : null;
  }
  // „Ersterwerb“, „ersterwerb“, „neu“ (alter Name) → Schlüssel; unbekannt → null
  function artLesen(t) {
    const n = norm(t);
    if (!n || n === "neu") return "ersterwerb";
    return Object.keys(AUSBILDUNGSARTEN).find((k) => norm(k) === n || norm(AUSBILDUNGSARTEN[k]) === n) || null;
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
    // Ein ' vor = + - @ hat der Export als Formelschutz gesetzt: beim Einlesen wieder weg (Rundlauf Export → Import)
    map.forEach((f, i) => { if (f && !(f in w && w[f] !== "")) w[f] = (zelle[i] || "").trim().replace(/^'(?=[=+\-@])/, ""); });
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
    const art = artLesen(w.ausbildungsart);
    if (art == null) fehler.push("Ausbildungsart unbekannt: " + w.ausbildungsart); else r.ausbildungsart = art;
    const vd = datumLesen(w.vertrag_am, true);
    if (vd.fehler) fehler.push("Vertrag am ungültig"); else r.vertrag_am = vd.iso || null; // fehlt die Angabe: leer (kein Importdatum, das verfälschte Reaktivierung und Statistik)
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
  // Nie endgültig löschen (an Schülern hängen Eltern-Mail, Prüfungen, Provisionen, Punkte …): immer ins Archiv, mit Vermerk.
  // Erlaubt nur für den eigenen Lauf (erstellt_von), höchstens 24 Stunden alt, und nur für Zeilen, die seit dem Import unverändert sind.
  const MARKE_RE = /^CSV-Import #([a-z0-9]{4,10}) (\d{2}\.\d{2}\.\d{4} \d{2}:\d{2})(?: ~([a-z0-9]{4,10}))?$/;
  // Prüfsumme der beim Import gespeicherten Werte (FNV-1a), in der Notiz mitgeführt: Vergleich mit der Zeile von heute zeigt jede spätere Änderung
  const stand = (o) => [o.name, o.telefon, o.email, o.klasse, o.vertrag_am, o.ausbildungsart, o.fahrlehrer_id].map((v) => String(v == null ? "" : v).trim()).join("\u0001");
  const summe = (o) => { let h = 0x811c9dc5; for (const c of stand(o)) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36).padStart(6, "0"); };
  const markeZeit = (note) => { const m = MARKE_RE.exec(String(note || "")); if (!m) return NaN; const [d, z] = m[2].split(" "); const [tt, mm, jj] = d.split("."); const [hh, mi] = z.split(":"); return new Date(+jj, +mm - 1, +tt, +hh, +mi).getTime(); };
  const STUNDEN_MAX = 24, BLOCK = 100;
  const bloecke = (liste) => { const r = []; for (let i = 0; i < liste.length; i += BLOCK) r.push(liste.slice(i, i + BLOCK)); return r; };
  const laufId = (note) => { const m = MARKE_RE.exec(String(note || "")); return m ? m[1] : null; };
  const kurzeId = () => Math.random().toString(36).slice(2, 7).padEnd(5, "0");
  function laufSchueler(id) { return S.schueler.filter((x) => laufId(x.buero_notiz) === id); }
  // letzter Lauf = Gruppe mit der Kennung, deren Schüler zuletzt angelegt wurden (Kennung steht in der Büro-Notiz)
  function letzterLauf() {
    const gruppen = new Map();
    for (const x of S.schueler) { const id = laufId(x.buero_notiz); if (id) { if (!gruppen.has(id)) gruppen.set(id, []); gruppen.get(id).push(x); } }
    let best = null;
    for (const [id, liste] of gruppen) {
      const t = liste.reduce((m, x) => (String(x.erstellt_am || "") > m ? String(x.erstellt_am || "") : m), "");
      if (!best || t > best.t) best = { id, t, liste };
    }
    return best ? { id: best.id, text: laufInfo(best.liste), ids: best.liste.map((x) => x.id), grund: laufSperre(best.liste) } : null;
  }
  const laufInfo = (liste) => (MARKE_RE.exec(liste[0].buero_notiz) || [])[2] || "";
  // Ganzer Lauf nicht mehr rückgängig machbar? (fremd oder zu alt) → Text, sonst ""
  function laufSperre(liste) {
    if (liste.some((x) => x.erstellt_von !== (S.user && S.user.id))) return "Dieser Import stammt von jemand anderem. Nur wer ihn gemacht hat, kann ihn rückgängig machen.";
    const grenze = STUNDEN_MAX * 3600 * 1000;
    const alt = liste.some((x) => (x.erstellt_am && Date.now() - Date.parse(x.erstellt_am) > grenze) || Date.now() - markeZeit(x.buero_notiz) > grenze);
    return alt ? `Der Import ist älter als ${STUNDEN_MAX} Stunden. Bitte die Schüler einzeln in der Akte ins Archiv legen.` : "";
  }
  const FELD_FEHLT = /does not exist/i; // nur „gibt es nicht“; Rechte- und Netzfehler brechen ab
  // Hängt etwas dran? Frisch aus der Datenbank, in 100er-Blöcken. Fehlt eine Tabelle oder Spalte, zählt sie nicht; jeder andere Fehler bricht ab.
  // Nur Tabellen mit Spalte schueler_id (live geprüft); der Import selbst legt in keiner davon etwas an
  const DRAN_TABELLEN = ["kalender_termine", "kalender_pruefungen", "pruefungstermine", "provisionen", "schueler_punkte", "schueler_verschiebungen", "zahlungsbelege", "zahlungs_mails", "erinnerungs_mails",
    "schueler_pakete", "schueler_notizen", "schueler_aufgaben", "schueler_eltern", "schueler_privat", "fahrschule_empfehlungen", "theorie_teilnahme"];
  async function haengtDran(ids, fort) {
    const dran = new Set();
    const lokal = ["termine", "pruefungen", "pruefungstermine", "verkaeufe", "aufgaben", "notizen", "theorie", "provisionen"];
    for (const liste of lokal) (S[liste] || []).forEach((e) => { if (e && ids.includes(e.schueler_id)) dran.add(e.schueler_id); });
    let nr = 0;
    for (const tab of DRAN_TABELLEN) {
      if (fort) fort(`Prüfe, ob etwas daran hängt … ${++nr} von ${DRAN_TABELLEN.length}`);
      for (const teil of bloecke(ids)) {
        const res = await supa.from(tab).select("schueler_id").in("schueler_id", teil);
        if (res.error) { if (FELD_FEHLT.test(res.error.message || "")) break; throw new Error(`Prüfung (${tab}): ${dbFehlerText(res.error)}`); }
        (res.data || []).forEach((z) => dran.add(z.schueler_id));
      }
    }
    return dran;
  }
  // Seit dem Import verändert? Prüfsumme in der Notiz gegen die frische Zeile. Ohne Prüfsumme (alter Lauf): nicht feststellbar → bleibt aktiv.
  function veraendert(f) {
    if (!f) return "";
    const m = MARKE_RE.exec(String(f.buero_notiz || ""));
    if (!m) return "Büro-Notiz geändert";
    if (!m[3]) return "Stand nicht feststellbar (Import ohne Prüfsumme)";
    if (summe(f) !== m[3]) return "seit dem Import geändert";
    // Die App des Fahrlehrers setzt aktualisiert_am selbst: jede spätere Änderung fällt damit auf (eine Minute Spielraum für den Import selbst)
    if (f.aktualisiert_am && f.erstellt_am && Date.parse(f.aktualisiert_am) - Date.parse(f.erstellt_am) > 60000) return "seit dem Import geändert";
    if (f.inaktiv_seit) return "liegt schon im Archiv";
    if (f.paket_id || f.theorie_bestanden_am || f.theorie_abgeschlossen_am || f.praxis_bestanden_am || f.zahlung_gesperrt_seit || f.b197_testfahrt_am) return "wurde schon bearbeitet";
    return "";
  }
  // Vorprüfung: wer käme ins Archiv, wer bleibt (mit Grund)? Frisch aus der Datenbank, in 100er-Blöcken.
  async function vorpruefung(id, fort) {
    const liste = laufSchueler(id);
    if (!liste.length) return { frei: [], bleiben: [], gesperrt: "Von diesem Import ist nichts mehr da." };
    const gesperrt = laufSperre(liste);
    if (gesperrt) return { frei: [], bleiben: [], gesperrt };
    const frisch = new Map();
    let n = 0;
    for (const teil of bloecke(liste.map((x) => x.id))) {
      if (fort) fort(`Lese Schüler … ${Math.min((n += BLOCK), liste.length)} von ${liste.length}`);
      const r = await supa.from("schueler").select("*").in("id", teil);
      if (r.error) throw new Error(dbFehlerText(r.error));
      (r.data || []).forEach((z) => frisch.set(z.id, z));
    }
    const dran = await haengtDran(liste.map((x) => x.id), fort);
    const frei = [], bleiben = [];
    for (const x of liste) {
      const f = frisch.get(x.id);
      if (!f) continue; // schon weg
      const g = veraendert(f) || (dran.has(x.id) ? "Termine, Zahlungen, Prüfungen oder Notizen hängen daran" : "");
      if (g) bleiben.push({ x: f, grund: g }); else frei.push(f);
    }
    return { frei, bleiben, gesperrt: "", id };
  }
  // Update je Fahrlehrer-Stand gruppiert, mit Bedingungen in der Abfrage (zwischen Prüfung und Schreiben kann jemand etwas ändern):
  // gleicher Fahrlehrer wie bei der Prüfung, kein Paket, nicht schon im Archiv
  async function archivieren(vp) {
    const heute = KR.todayISO();
    const neuNotiz = `${MARKE_WEG} #${vp.id} ${datumDE(heute)}`;
    const fertig = [], offen = [];
    const gruppen = new Map();
    vp.frei.forEach((f) => { const k = f.fahrlehrer_id || ""; if (!gruppen.has(k)) gruppen.set(k, []); gruppen.get(k).push(f.id); });
    for (const [fl, ids] of gruppen) {
      for (const teil of bloecke(ids)) {
        let q = supa.from("schueler").update({ inaktiv_seit: heute, buero_notiz: neuNotiz }).in("id", teil).like("buero_notiz", "CSV-Import #" + vp.id + " %").is("inaktiv_seit", null).is("paket_id", null);
        q = fl ? q.eq("fahrlehrer_id", fl) : q.is("fahrlehrer_id", null);
        const up = await q.select("*");
        if (up.error) throw new Error(dbFehlerText(up.error));
        (up.data || []).forEach((z) => { const i = S.schueler.findIndex((y) => y.id === z.id); if (i >= 0) S.schueler[i] = z; fertig.push(z.id); });
        teil.forEach((i) => { if (!fertig.includes(i)) offen.push(i); });
      }
    }
    zeichne();
    return { archiviert: fertig.length, nichtErreicht: offen.length };
  }
  const namenText = (liste, n) => { const nn = liste.slice(0, n).map((x) => x.name).join(", "); return liste.length > n ? `${nn} und ${liste.length - n} weitere` : nn; };
  function rueckText(e, bleiben) {
    const t = [];
    if (e.archiviert) t.push(`${e.archiviert} ${e.archiviert === 1 ? "Schüler" : "Schüler"} ins Archiv gelegt`);
    if (bleiben.length) t.push(`${bleiben.length} ${bleiben.length === 1 ? "bleibt" : "bleiben"} aktiv (${bleiben.slice(0, 3).map((b) => b.x.name + ": " + b.grund).join("; ")}${bleiben.length > 3 ? "; …" : ""})`);
    if (e.nichtErreicht) t.push(`${e.nichtErreicht} nicht geändert (zwischendurch bearbeitet oder keine Berechtigung)`);
    return t.length ? t.join(". ") + "." : "Nichts zu tun.";
  }
  // Ablauf für beide Knöpfe: prüfen, bestätigen (Anzahl und erste Namen), archivieren. Gibt den Ergebnistext zurück oder null (abgebrochen).
  async function laufRueckgaengig(id, fort) {
    const vp = await vorpruefung(id, fort);
    if (vp.gesperrt) { toast(vp.gesperrt, true); return vp.gesperrt; }
    if (!vp.frei.length) { const t = rueckText({ archiviert: 0, nichtErreicht: 0 }, vp.bleiben); toast(t); return t; }
    const ok = await bestaetige("Import rückgängig machen?", `${vp.frei.length} ${vp.frei.length === 1 ? "Schüler kommt" : "Schüler kommen"} ins Archiv: ${namenText(vp.frei, 5)}.` + (vp.bleiben.length ? `\n${vp.bleiben.length} bleiben aktiv, weil sie schon bearbeitet wurden oder etwas daran hängt.` : "") + "\nNichts wird gelöscht; im Archiv sind sie mit dem Schalter in der Akte wieder aktiv zu setzen.", "Ja, ins Archiv", "Nein", true);
    if (!ok) return null;
    // Während die Frage offen war, kann sich etwas geändert haben: neu prüfen, nur die Schnittmenge archivieren
    const neu = await vorpruefung(id, fort);
    if (neu.gesperrt) { toast(neu.gesperrt, true); return neu.gesperrt; }
    const vorher = new Set(vp.frei.map((f) => f.id));
    neu.frei = neu.frei.filter((f) => vorher.has(f.id));
    const e = await archivieren(neu);
    const t = rueckText(e, neu.bleiben); toast(t); return t;
  }

  // ---------- Anlegen (wie schuelerDialog, Zweig „neu“) ----------
  async function anlegen(rows, marke, fortschritt) {
    const heute = KR.todayISO();
    let adresseGeht = typeof schuelerSpalteDa === "function" ? schuelerSpalteDa("strasse") : true;
    const benutzt = new Set(S.schueler.map((x) => x.id));
    const zeile = (r) => {
      const werte = {
        name: r.name, telefon: r.telefon || null, email: r.email || null, paket_id: null, ausbildungsart: r.ausbildungsart || "ersterwerb", klasse: r.klasse || "B", vertrag_am: r.vertrag_am || null,
        buero_notiz: marke, bewerbernummer: r.bewerbernummer || null,
      };
      if (adresseGeht) Object.assign(werte, KR.adresseNorm({ strasse: r.strasse, plz: r.plz, ort: r.ort }));
      const ausb = { form: formAusKlasse(werte.klasse), umschreiber: werte.ausbildungsart === "umschreibung" };
      if (werte.ausbildungsart === "umschreibung") ausb.umschreiberVomBuero = { am: new Date().toISOString(), vorherApp: false }; // wie „Schüler anlegen“
      const fl = r.fahrlehrer_id || null;
      werte.buero_notiz = marke + " ~" + summe({ name: werte.name, telefon: werte.telefon, email: werte.email, klasse: werte.klasse, vertrag_am: werte.vertrag_am, ausbildungsart: werte.ausbildungsart, fahrlehrer_id: fl }); // Stand beim Import
      if (r.geburtsdatum) ausb.geburtsdatum = r.geburtsdatum;
      let id = neueSchuelerId();
      while (benutzt.has(id)) id = neueSchuelerId() + benutzt.size.toString(36); // 2000 Zeilen in einer Millisekunde: Zähler anhängen
      benutzt.add(id);
      return Object.assign({ id, fahrschule_id: S.fsId, fahrlehrer_id: fl, status: "aktiv", erstellt_von: S.user.id, ausbildung: ausb }, werte);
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
          let e = await einfuegen([x]);
          // „duplicate key“ nach einem Verbindungsabbruch: nachlesen, ob der Schüler doch angelegt wurde
          if (e.error && /duplicate key/i.test(e.error.message || "")) { const n = await supa.from("schueler").select("*").eq("id", x.z.id).maybeSingle(); if (n.data) e = { data: [n.data], error: null }; }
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
        ${lauf ? `<div class="imp-letzter"><p class="leise klein">Letzter Import: ${esc(lauf.text)}, ${lauf.ids.length} Schüler.${lauf.grund ? " " + esc(lauf.grund) : ""}</p>${lauf.grund ? "" : '<button type="button" class="knopf klein" data-imp-letzter>Diesen Import rückgängig machen</button>'}</div>` : ""}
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
        return `<tr class="imp-${art}" data-imp-zeile="${r.nr}"><td class="zahlspalte">${r.nr}</td><td><span class="marke-pill ${art === "fehler" ? "rot" : art === "dublette" ? "gelb" : "gruen"}">${stat}</span></td><td>${esc(r.name)}</td><td>${esc(r.telefon)}</td><td>${esc(r.email)}</td><td>${esc(r.geburtsdatum ? datumDE(r.geburtsdatum) : "")}</td><td>${esc(r.klasse || "")}</td><td>${esc(r.ausbildungsart ? AUSBILDUNGSARTEN[r.ausbildungsart] || "" : "")}</td><td>${esc(r.vertrag_am ? datumDE(r.vertrag_am) : "")}</td><td>${esc(r.fahrlehrer_id ? lehrerName(r.fahrlehrer_id) : "")}</td><td>${text ? `<span class="${art === "fehler" ? "imp-fehler" : "imp-warn"}">${esc(text)}</span>` : ""}${plus ? `<span class="leise klein"> ${esc(plus)}</span>` : ""}</td></tr>`;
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
        <div class="tabellen-kasten imp-kasten"><table class="tabelle imp-tab"><thead><tr><th class="zahlspalte">Zeile</th><th>Aktion</th><th>Name</th><th>Telefon</th><th>E-Mail</th><th>Geburtsdatum</th><th>Klasse</th><th>Art</th><th>Vertrag am</th><th>Fahrlehrer</th><th>Hinweis</th></tr></thead><tbody data-imp-tabelle></tbody></table></div>`;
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
      if (z.offen) { meld(`Anführungszeichen nicht geschlossen ab Zeile ${z.offen}. Die Datei ist so nicht lesbar: bitte das Anführungszeichen in der Datei prüfen.`); return; }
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
      bl.disabled = true;
      const zeile = s1.querySelector(".imp-letzter .leise") || s1, zeileAlt = zeile.textContent;
      try { const t = await laufRueckgaengig(lauf.id, (x) => { zeile.textContent = x; }); if (t == null) { zeile.textContent = zeileAlt; bl.disabled = false; return; } s1.querySelector(".imp-letzter").innerHTML = `<p>${esc(t)}</p>`; }
      catch (err) { zeile.textContent = zeileAlt; toast("Rückgängig ging nicht: " + (err.message || err), true); bl.disabled = false; }
    });

    const sperre = (an) => {
      if (an) dlg.dataset.festhalten = "1"; else delete dlg.dataset.festhalten;
      dlg.querySelectorAll("[data-schliessen]").forEach((b) => { b.disabled = an; });
    };
    const importieren = async () => {
      const a = anzahlen();
      if (!a.gueltig.length) return;
      knopf.disabled = true;
      sperre(true); // während „Wird angelegt …“ nicht schließbar (✕, Abbrechen, Esc, Zurück-Taste), sonst ginge die Ergebnisseite verloren
      const jetzt = new Date();
      ST.laufId = kurzeId();
      const marke = MARKE + "#" + ST.laufId + " " + datumDE(KR.todayISO()) + " " + String(jetzt.getHours()).padStart(2, "0") + ":" + String(jetzt.getMinutes()).padStart(2, "0");
      s2.querySelector("[data-imp-summe]").textContent = "Wird angelegt …";
      let erg;
      try { erg = await anlegen(a.gueltig, marke, (n, m) => { s2.querySelector("[data-imp-summe]").textContent = `Wird angelegt … ${n} von ${m}`; }); }
      catch (e) { sperre(false); toast("Import abgebrochen: " + (e.message || e), true); knopf.disabled = false; vorschau(); return; }
      sperre(false);
      zeichne();
      delete dlg.dataset.geaendert; // nichts mehr, was verloren ginge
      s3.innerHTML = `<h3>Fertig</h3><p data-imp-ergebnis><b>${erg.ok.length}</b> ${erg.ok.length === 1 ? "Schüler" : "Schüler"} angelegt${a.dub.length && ST.dubletten === "weg" ? `, <b>${a.dub.length}</b> Dubletten übersprungen` : ""}${a.fehler.length ? `, <b>${a.fehler.length}</b> Zeilen mit Fehler nicht importiert` : ""}${erg.fehl.length ? `, <b>${erg.fehl.length}</b> von der Datenbank abgelehnt` : ""}.</p>
        ${erg.fehl.length ? `<ul class="imp-liste">${erg.fehl.map((f) => `<li>Zeile ${f.nr} (${esc(f.name)}): ${esc(f.grund)}</li>`).join("")}</ul>` : ""}
        <p class="leise klein">Die Schüler tragen in der Büro-Notiz „${esc(marke)}“. Die Kennung in der Büro-Notiz bitte stehen lassen, sonst geht „Rückgängig“ für diesen Schüler nicht mehr. „Import rückgängig“ legt sie ins Archiv (24 Stunden lang, nichts wird gelöscht). Noch ohne Fahrlehrer? Die Liste „Aktiv“ zeigt sie zum Zuordnen.</p>
        <div data-imp-rueck>${erg.ok.length ? `<button type="button" class="knopf" data-imp-rueckgaengig>Import rückgängig</button>` : ""}</div>`;
      zeigeSchritt(3); knopf.textContent = "Fertig"; knopf.disabled = false;
      toast(`${erg.ok.length} ${erg.ok.length === 1 ? "Schüler" : "Schüler"} importiert`);
      const rk = s3.querySelector("[data-imp-rueckgaengig]");
      if (rk) rk.addEventListener("click", async () => {
        rk.disabled = true;
        const box = s3.querySelector("[data-imp-rueck]"); const fz = document.createElement("p"); fz.className = "leise klein"; fz.dataset.impFortschritt = "1"; box.appendChild(fz);
        try { const t = await laufRueckgaengig(ST.laufId, (x) => { fz.textContent = x; }); if (t == null) { fz.remove(); rk.disabled = false; return; } s3.querySelector("[data-imp-rueck]").innerHTML = `<p data-imp-rueckmeldung>${esc(t)}</p>`; }
        catch (err) { fz.remove(); toast("Rückgängig ging nicht: " + (err.message || err), true); rk.disabled = false; }
      });
    };
    return dlg;
  }

  window.BImport = { importDialog, darfImport, zuordnen, zeileBauen, datumLesen, klasseLesen, letzterLauf, dublettenPruefen }; // dublettenPruefen: auch für „Anmeldung übernehmen“ (R2 T2)
})();
