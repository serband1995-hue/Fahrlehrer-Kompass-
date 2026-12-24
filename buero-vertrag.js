/* Kompass Büro – Ausbildungsvertrag (Runde 4, Teil C, 23.12.2026)
   🗣 Serband: „einen fertigen Ausbildungsvertrag als Vorlage erstellen der sofort ausgedruckt werden kann wenn alle Daten eingetragen wurden
   mit Logo und allem was rechtlich ist.“
   - Schüler-Akte › Reiter „Vertrag“: Stand (kein Vertrag, gedruckt, unterschrieben), Vertrag machen, Unterschrift eintragen, Reaktivierung vereinbaren.
   - Vertrag machen: Angaben prüfen und ergänzen. „Vertrag drucken“ geht erst, wenn nichts mehr fehlt; was fehlt, steht darüber.
   - Preise kommen aus dem verkauften Paket oder der Preisliste am Vertragstag und werden mit dem Vertrag eingefroren (ausbildungsvertraege.inhalt).
     Eine spätere Preisrunde ändert keinen Vertrag.
   - Führerscheinstelle: Bestätigung der Fahrschule und Checkliste zum Mitnehmen (Behörden je Fahrschule in den Einstellungen).
   - Leeres Formular zum Ausfüllen von Hand (Klasse und Preise wählbar).
   - Einstellungen › „Vertrag & Briefkopf“: Firmendaten, Logo, AGB. Keine Fahrschule steht fest im Code.
   - Unterschrift am Handy (Teil C2, 20261223_r4_c_02_unterschrift.sql): im Fenster wählbar (Papier / hier am Gerät / Link nach Hause), das Büro unterschreibt
     zuerst, dann je Person ein Link mit QR-Code (vertrag.html). Im Reiter: wartet, neuer Link, abbrechen, nachholen, Widerruf. Fehlt die Tabelle, ist alles wie vorher.
   Den Text und das PDF baut nur der Server (supabase/functions/public-anmeldung, Aktion av_pdf). Solange er nicht freigegeben ist, steht ENTWURF darauf.
   Datenbank: supabase/migrations/20261223_r4_c_01_vertrag.sql. Fehlt sie, gibt es den Reiter nicht. */
(function () {
  "use strict";
  const W = window;
  const V = { bk: null, bkFs: null, liste: {}, entwurf: null, logoNeu: undefined, behNeu: undefined, el: null, ctx: null, tab: null }; // bk = Briefkopf der Fahrschule bkFs
  const darf = () => !!(S.profil && ["buero", "fahrschule_admin", "super_admin"].includes(S.profil.rolle));
  const da = () => darf() && Array.isArray(S.vertragsdaten);
  const t = (x) => String(x == null ? "" : x).trim();
  const alter = (geb, am) => /^\d{4}-\d{2}-\d{2}$/.test(geb || "") ? +am.slice(0, 4) - +geb.slice(0, 4) - (am.slice(5) < geb.slice(5) ? 1 : 0) : null;
  // Alter für den Vertrag: auf Papier am Vertragstag, bei einem Datum in der Zukunft schon heute (unterschrieben wird vielleicht vorher).
  // Am Handy zählt immer heute, der Tag der Unterschrift (wie auf dem Server).
  const alterVertrag = (geb, datum, weg) => { const h = KR.todayISO(); return alter(geb, datum && datum < h && weg !== "vor_ort" && weg !== "online" ? datum : h); };
  const centAus = (x) => { const r = t(x).replace(/[€\s]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."); return /^\d+(\.\d{1,2})?$/.test(r) ? Math.round(Number(r) * 100) : null; };
  const centFeld = (c) => (c / 100).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });

  /* ---------- Vertragsdaten je Schüler (S.vertragsdaten, geladen in ladeDaten) ---------- */
  W.vdHolen = async (fs) => {
    const holen = () => alleSeiten(() => supa.from("schueler_vertragsdaten").select("*").eq("fahrschule_id", fs).order("schueler_id")).catch((e) => ({ error: e }));
    const r = await holen(); return r && r.error && !prTabelleFehlt(r.error) ? holen() : r; // ein Aussetzer: einmal gleich noch einmal
  };
  W.vdUebernehmen = (r) => { // null = Tabelle fehlt (alte Datenbank); ein kurzer Ladefehler behält den letzten Stand
    if (r && !r.error) S.vertragsdaten = r.data || [];
    else if (!Array.isArray(S.vertragsdaten) || prTabelleFehlt(r && r.error)) S.vertragsdaten = null;
    // kurzer Aussetzer gleich beim ersten Laden: sagen, sonst gälte überall still der Betrag der Preisliste statt der Absprache
    if (r && r.error && S.vertragsdaten === null && !prTabelleFehlt(r.error)) toast("Vertragsdaten konnten nicht geladen werden. Absprachen zur Reaktivierung fehlen gerade. Bitte oben auf „Neu laden“ tippen.", true);
  };
  W.vdVon = (sid) => (S.vertragsdaten || []).find((v) => v.schueler_id === sid) || null;
  function vdMerken(zeile) { const i = S.vertragsdaten.findIndex((v) => v.schueler_id === zeile.schueler_id); if (i >= 0) S.vertragsdaten[i] = zeile; else S.vertragsdaten.push(zeile); }
  /* Speichert nur geänderte Felder. Hat inzwischen jemand anderes DASSELBE Feld geändert, wird nichts überschrieben. Ergebnis: true oder false (Meldung steht).
     stand = Kopie vom Öffnen des Fensters (vdStand): sonst holt das Laden im Hintergrund die fremde Änderung und sie würde still überschrieben. */
  const vdStand = (sid) => JSON.parse(JSON.stringify(W.vdVon(sid) || {}));
  async function vdSpeichern(x, werte, stand) {
    const basis = stand || W.vdVon(x.id) || {}, gleich = (a, b) => JSON.stringify(a == null || a === "" ? null : a) === JSON.stringify(b == null || b === "" ? null : b);
    const neu = Object.fromEntries(Object.entries(werte).filter(([k, w]) => !gleich(w, Array.isArray(w) && !w.length && !basis[k] ? [] : basis[k])));
    if (!Object.keys(neu).length) return true;
    const frisch = await supa.from("schueler_vertragsdaten").select("*").eq("schueler_id", x.id).maybeSingle();
    if (frisch.error) { toast("Nicht gespeichert: " + dbFehlerText(frisch.error), true); return false; }
    const f = frisch.data;
    if (f && Object.keys(neu).some((k) => !gleich(f[k], basis[k]) && !gleich(f[k], neu[k]))) {
      vdMerken(f); toast("Jemand anderes hat diese Angaben gerade geändert. Bitte das Fenster schließen und neu öffnen.", true); return false;
    }
    const r = f ? await supa.from("schueler_vertragsdaten").update(neu).eq("schueler_id", x.id).select("*") : await supa.from("schueler_vertragsdaten").insert(Object.assign({ schueler_id: x.id, fahrschule_id: x.fahrschule_id }, neu)).select("*");
    if (r.error || !r.data || !r.data.length) { toast("Nicht gespeichert: " + (r.error ? dbFehlerText(r.error) : "keine Berechtigung"), true); return false; }
    vdMerken(r.data[0]); return true;
  }

  /* ---------- Briefkopf ---------- */
  const BK_FELDER = [
    ["name", "Name der Fahrschule (wie im Handelsregister)", 160, true], ["vertreten", "Vertreten durch", 160, false, "z. B. Geschäftsführung: Vor- und Nachname"],
    ["strasse", "Straße und Hausnummer", 120, true], ["plz", "PLZ", 5, true], ["ort", "Ort", 80, true], ["telefon", "Telefon", 40], ["email", "E-Mail", 200],
    ["register", "Handelsregister", 120, false, "z. B. HRB 12345"], ["ustid", "USt-IdNr.", 40], ["aufsicht", "Aufsichtsbehörde", 160],
    ["agb_url", "Adresse der AGB im Internet", 200, false, "z. B. www.fahrschule.de/agb"], ["datenschutz_url", "Adresse der Datenschutzhinweise", 200], ["preise_hinweis", "Satz unter den Preisen", 200, false, "z. B. Alle Preise inklusive Mehrwertsteuer."],
  ];
  async function bkLaden(neu) {
    if (!neu && V.bk && V.bkFs === S.fsId) return V.bk;
    const fs = S.fsId, r = await supa.from("fahrschule_briefkopf").select("*").eq("fahrschule_id", fs).maybeSingle();
    if (r.error) throw new Error(dbFehlerText(r.error));
    if (fs === S.fsId) { V.bk = r.data || {}; V.bkFs = fs; }
    return r.data || {};
  }
  // Vor dem Öffnen eines Fensters: ein zweiter Tipp öffnet kein zweites, und wer inzwischen woanders ist, bekommt keins mehr
  async function bkFuerFenster() {
    if (V.oeffnet) return null;
    V.oeffnet = true; const ort = location.hash;
    try { const b = await bkLaden(true); return location.hash === ort ? b : null; }
    catch (e) { toast("Die Angaben der Fahrschule konnten nicht geladen werden: " + e.message, true); return null; }
    finally { V.oeffnet = false; }
  }
  const bkFertig = (b) => !!(b && t(b.name) && t(b.strasse) && t(b.plz) && t(b.ort) && (t(b.agb_text) || t(b.agb_url)));

  /* ---------- Preise für den Vertrag ---------- */
  const KL_NAME = { B: "B (Schaltwagen)", B78: "B (nur Automatik, Schlüsselzahl 78)", B197: "B197 (Automatik und Schaltung)", "B+BE": "B und BE" };
  const klName = (k) => KL_NAME[k] || k || "";
  const LKW = (k) => /^C/.test(k || ""), PKW_FAMILIE = (k) => (/^(B78|B197|B\+BE)$/.test(k || "") ? "B" : LKW(k) ? "C" : null);
  const istGrund = (r) => r.art === "grundbetrag" || (r.art === "sonstiges" && /grundbetrag/i.test(r.bezeichnung));
  // Preis, der am Tag gilt. Gab es an dem Tag noch keinen Eintrag, der erste (die Preisliste beginnt erst später als mancher Vertrag): vorher = true
  function zeilen(datum) {
    const aus = [];
    for (const z of prPositionen().values()) {
      const gilt = prZeileAm(z, datum), r = gilt || (z[0].gueltig_ab <= KR.todayISO() ? z[0] : null);
      if (r && r.betrag_cent != null) aus.push(Object.assign({}, r, { vorher: !gilt }));
    }
    return aus;
  }
  // Auswahl „Grundbetrag“: der normale der Klasse und besondere (Umschreibung, Auffrischung, Wechsel, mit Simulator …)
  function grundWahl(klasse, datum) {
    const f = PKW_FAMILIE(klasse);
    return zeilen(datum).filter((r) => istGrund(r) && (!r.klasse ? r.art === "sonstiges" : r.klasse === klasse || (r.art === "sonstiges" && r.klasse === f && /umschreib|auffrisch|wechsel/i.test(r.bezeichnung))))
      .sort((a, b) => (a.art !== "grundbetrag") - (b.art !== "grundbetrag") || a.bezeichnung.localeCompare(b.bezeichnung, "de"));
  }
  function grundVorschlag(wahl, art) {
    const s = art === "umschreibung" ? wahl.find((r) => /umschreib/i.test(r.bezeichnung)) : art === "auffrischung" ? wahl.find((r) => /auffrisch/i.test(r.bezeichnung)) : null;
    return s || wahl.find((r) => !/umschreib|auffrisch|wechsel/i.test(r.bezeichnung)) || null; // Ersterwerb: nie von selbst „Umschreibung“, dann muss das Büro wählen
  }
  const EINHEIT = (r) => /^pruefung/.test(r.art) ? "je Prüfung" : r.einheit === "45min" ? "je 45 Minuten" : r.einheit === "fahrt" ? "je Fahrt" : r.einheit === "paket" ? "je Paket" : rdFremd(r) ? "je Prüfung" : "einmalig";
  /* o = { klasse, datum, paket (verkauft oder Vorlage mit festen Preisen) | null, grund (Preiszeile), umschreiber, weg, briefkopf, reakt (Cent|null), leer } – leer: Vorbesitz unbekannt, davon hängen beim Lkw die Pflichtfahrten ab */
  function preise(o) {
    const alle = zeilen(o.datum), p = (r, name, anzahl) => ({ bezeichnung: name || r.bezeichnung, einheit: EINHEIT(r), anzahl: anzahl || 1, preis_cent: r.betrag_cent });
    // Preis der Klasse geht vor dem allgemeinen mit gleichem Namen (wie im Konto), sonst stünde die Position doppelt da
    const je = (art) => { const k = alle.filter((r) => r.art === art && r.klasse === o.klasse), n = new Set(k.map((r) => r.bezeichnung.toLowerCase())); return k.concat(alle.filter((r) => r.art === art && !r.klasse && !n.has(r.bezeichnung.toLowerCase()))); };
    const fremd = (r) => rdFremd(r), eigene = alle.filter((r) => r.art === "sonstiges" && r.klasse === o.klasse && !istGrund(r) && !fremd(r)); // z. B. Testfahrt B197, Unterweisung am Fahrzeug
    const zusatz = alle.filter((r) => !r.klasse && !istGrund(r) && !fremd(r) && ["sonstiges", "lernapp", "simulator"].includes(r.art));
    const theorie = je("pruefung_theorie")[0], praxis = je("pruefung_praxis")[0], fahr = je("fahrstunde"), sonder = je("sonderfahrt");
    const posten = [], bedarf = []; let grund = null;
    if (o.paket) {
      for (const q of o.paket.posten) posten.push({ bezeichnung: q.bezeichnung, einheit: "", anzahl: q.anzahl, preis_cent: q.preis_cent });
      grund = (o.paket.posten.find((q) => q.art === "grundbetrag") || {}).preis_cent || null;
      fahr.forEach((r) => bedarf.push(p(r, "Weitere " + r.bezeichnung)));
      if (theorie) bedarf.push(p(theorie, "Weitere " + theorie.bezeichnung));
      if (praxis) bedarf.push(p(praxis, "Weitere " + praxis.bezeichnung));
      eigene.filter((r) => !o.paket.posten.some((q) => q.bezeichnung === r.bezeichnung)).forEach((r) => bedarf.push(p(r)));
    } else {
      if (o.grund) { posten.push(p(o.grund)); grund = o.grund.betrag_cent; }
      fahr.forEach((r) => posten.push(p(r)));
      const soll = o.umschreiber || o.klasse === "B+BE" || (o.leer && LKW(o.klasse)) ? null : KR.sonderSoll(formAusKlasse(o.klasse || "B"), o.weg);
      const pflicht = (r) => { if (!soll) return ""; const n = /überland/i.test(r.bezeichnung) ? soll[0] : /autobahn/i.test(r.bezeichnung) ? soll[1] : /dunkel|nacht|dämmer/i.test(r.bezeichnung) ? soll[2] : 0; return n ? ` (${n} vorgeschrieben)` : ""; };
      const ord = (r) => (/überland/i.test(r.bezeichnung) ? 0 : /autobahn/i.test(r.bezeichnung) ? 1 : 2);
      sonder.sort((a, b) => ord(a) - ord(b)).forEach((r) => (o.umschreiber ? bedarf : posten).push(p(r, r.bezeichnung + pflicht(r))));
      eigene.forEach((r) => posten.push(p(r)));
      if (theorie) posten.push(p(theorie));
      if (praxis) posten.push(p(praxis));
    }
    zusatz.forEach((r) => bedarf.push(p(r)));
    const proz = Number(o.briefkopf.theorie_wieder_prozent) || 0;
    if (proz > 0 && grund && theorie) bedarf.push({ bezeichnung: `Weiterer Theorieunterricht nach nicht bestandener Theorieprüfung (${proz} % des Grundbetrags)`, einheit: "einmalig", anzahl: 1, preis_cent: Math.round(grund * proz / 100) });
    if (o.reakt != null) bedarf.push({ bezeichnung: `Reaktivierung nach ${KR.reaktMonate()} Monaten (siehe Punkt 5)`, einheit: "einmalig", anzahl: 1, preis_cent: o.reakt });
    const gebuehren = alle.filter((r) => fremd(r) && (!r.klasse || r.klasse === o.klasse) && !(/lkw/i.test(r.bezeichnung) && !LKW(o.klasse)) && !(/pkw/i.test(r.bezeichnung) && LKW(o.klasse)) && !(/theorie/i.test(r.bezeichnung) && !theorie))
      .sort((a, b) => /theorie/i.test(b.bezeichnung) - /theorie/i.test(a.bezeichnung)).map((r) => p(r));
    return { posten, bei_bedarf: bedarf, gebuehren, vorher: !o.paket && alle.some((r) => r.vorher), grundpreis: !!grund, fahrstunde: fahr.length > 0 };
  }

  /* ---------- Vertrag zusammensetzen (wird genau so eingefroren) ---------- */
  function regeln(b, reakt) {
    const r = W.BUERO_TERMINREGELN ? W.BUERO_TERMINREGELN.lesen() : { absage_std: 24, absage_ab: "termin" };
    return { absage_std: r.absage_std, absage_ab: r.absage_ab, preise_fest_monate: Number(b.preise_fest_monate) || 6, laufzeit_monate: KR.reaktMonate(), reaktivierung_cent: reakt, abrechnung_tage: b.abrechnung_tage == null ? 3 : Number(b.abrechnung_tage) };
  }
  function firma(b) { const f = {}; for (const [k] of BK_FELDER) f[k] = t(b[k]); f.farbe = t(b.farbe); f.logo = b.logo || null; return f; }
  // f = Werte aus dem Fenster
  function inhalt(x, f, b) {
    const jung = alterVertrag(f.geburtsdatum, f.datum, f.art), paket = f.paket, pr = preise({ klasse: f.klasse, datum: f.datum, paket, grund: f.grund, umschreiber: istUmschreiber(x), weg: lkwWegBuero(x), briefkopf: b, reakt: f.reakt });
    if (!paket && !pr.fahrstunde) pr.posten = []; // ohne Preis für die Fahrstunde ist die Preisliste dieser Klasse nicht vollständig: „Preise … fehlen“ (Büro und Server)
    return {
      datum: f.datum, weg: f.art === "online" || f.art === "zuhause" ? f.art : "vor_ort", firma: firma(b), klasse: f.klasse, klasse_name: klName(f.klasse), vorbesitz: Array.isArray(x.vorbesitz) ? x.vorbesitz.slice() : [],
      schueler: { vorname: f.vorname, nachname: f.nachname, geburtsdatum: f.geburtsdatum, geburtsort: f.geburtsort, strasse: f.strasse, plz: f.plz, ort: f.ort, telefon: f.telefon, email: f.email },
      minderjaehrig: jung != null && jung < 18, eltern: jung != null && jung < 18 ? f.eltern.filter(Boolean) : [], bf17: !!f.bf17 && jung != null && jung < 18,
      paket: paket ? { name: paket.name } : null, grund_cent: paket ? null : f.grund ? f.grund.betrag_cent : 0, posten: pr.posten, bei_bedarf: pr.bei_bedarf, gebuehren: pr.gebuehren, regeln: regeln(b, f.reakt), agb: t(b.agb_text) ? { text: b.agb_text, stand: b.agb_stand || "" } : null,
    };
  }
  // Was fehlt noch? [Text, Feldname]. Gleiche Liste prüft der Server noch einmal (fehlt() in ausbildungsvertrag.ts, scripts/vertrag-test.mjs vergleicht beide)
  const fremd = (x) => /(?!\p{Script=Latin})\p{L}/u.test(x || ""); // Kyrillisch usw. kann das PDF nicht drucken
  function fehlt(v) {
    const l = [], s = v.schueler, a = v.firma, n = (w, feld, wenn) => { if (wenn) l.push([w, feld]); };
    n("Name und Anschrift der Fahrschule (Einstellungen)", "thema:vertrag", !a.name || !a.strasse || !a.plz || !a.ort);
    n("E-Mail der Fahrschule für den Widerruf (Einstellungen)", "thema:vertrag", v.weg !== "vor_ort" && !a.email);
    n("Vor- und Nachname", s.vorname ? "nachname" : "vorname", !s.vorname || !s.nachname);
    n("Namen und Anschrift in lateinischen Buchstaben (wie im Ausweis)", fremd(s.vorname) ? "vorname" : fremd(s.nachname) ? "nachname" : fremd(s.geburtsort) ? "geburtsort" : fremd(s.strasse) ? "strasse" : fremd(s.ort) ? "ort" : "eltern1", [s.vorname, s.nachname, s.geburtsort, s.strasse, s.ort, ...v.eltern].some(fremd));
    n("Geburtsdatum", "geburtsdatum", !/^\d{4}-\d{2}-\d{2}$/.test(s.geburtsdatum));
    n("Anschrift", !s.strasse ? "strasse" : !s.plz ? "plz" : "ort", !s.strasse || !s.plz || !s.ort);
    n("Telefon oder E-Mail", "telefon", !s.telefon && !s.email);
    n("E-Mail (für die Unterschrift am Handy)", "email", v.weg === "online" && !s.email);
    n("Führerscheinklasse", "", !v.klasse);
    n("AGB der Fahrschule (Einstellungen)", "thema:vertrag", !v.agb && !a.agb_url);
    n("Preise für diese Klasse oder ein Paket", "thema:preise", !v.posten.length || v.posten.some((p) => !(p.preis_cent >= 0) || !(p.anzahl > 0)));
    n("Name eines Elternteils", "eltern1", v.minderjaehrig && !v.eltern.length);
    return l;
  }

  /* ---------- PDF vom Server ---------- */
  async function pdfHolen(body) {
    let data = null, error = null;
    try { ({ data, error } = await supa.functions.invoke("public-anmeldung", { body: Object.assign({ action: "av_pdf" }, body) })); } catch (e) { error = e || new Error("Netz"); }
    let f = data && data.error;
    if (!f && error) { try { const b = await error.context.json(); f = b && b.error; } catch (e) { /* keine Erklärung vom Server */ } }
    if ((error && error.context && error.context.status === 401) || f === "Nicht berechtigt") return { ok: false, text: "Die Anmeldung ist abgelaufen. Bitte abmelden, neu anmelden und dann noch einmal versuchen." };
    if (f || error || !data || !data.pdf_base64) return { ok: false, text: f === "Unbekannte Aktion" ? "Der Vertragsdruck ist auf dem Server noch nicht bereit. Bitte später noch einmal versuchen." : f || "Gerade nicht erreichbar. Bitte noch einmal versuchen." };
    const bin = atob(data.pdf_base64), b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return { ok: true, blob: new Blob([b], { type: "application/pdf" }), name: data.dateiname || "Ausbildungsvertrag.pdf", fassung: data.fassung };
  }
  // Das Fenster muss sofort beim Tippen aufgehen (sonst sperrt der Browser es), das PDF folgt
  function fensterAuf() {
    const w = W.open("about:blank", "_blank");
    if (w) { try { w.document.title = "Vertrag"; w.document.body.style.cssText = "font:18px system-ui,sans-serif;padding:24px"; w.document.body.textContent = "Der Vertrag wird erstellt …"; } catch (e) { /* egal */ } }
    return w;
  }
  function pdfZeigen(w, r) {
    const url = URL.createObjectURL(r.blob);
    if (w && !w.closed) { try { w.opener = null; w.document.body.textContent = "Das PDF ist fertig. Zeigt dein Gerät es hier nicht an, liegt es bei den Downloads."; } catch (e) { /* egal */ } w.location.href = url; setTimeout(() => URL.revokeObjectURL(url), 600000); return; }
    const l = document.createElement("a"); l.href = url; l.download = r.name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast("Das PDF liegt bei den Downloads.");
  }
  async function pdfOeffnen(body, knopf) {
    const w = fensterAuf(); if (knopf) knopf.disabled = true;
    try {
      const r = await pdfHolen(body);
      if (!r.ok) { if (w) w.close(); toast(r.text, true); return false; }
      pdfZeigen(w, r); return true;
    } finally { if (knopf) knopf.disabled = false; }
  }

  /* ---------- Wo wird unterschrieben? Zu Hause unterschrieben heißt: Vertrag mit Widerrufsrecht und Belehrung. Nichts ist vorgewählt, sonst druckt man schnell den falschen Satz. ---------- */
  const wegWahl = (l, titel) => `<fieldset class="voll av-weg"><legend>${titel || "Wo wird unterschrieben?"}</legend>${l.map(([w, n]) => `<label class="wahl"><input type="radio" name="av_weg" value="${w}"> ${n}</label>`).join("")}
          <p class="leise klein" data-av-zuhause hidden>Dann steht ein Widerrufsrecht von 14 Tagen im Vertrag. Die Belehrung mit Formular wird mitgedruckt.</p></fieldset>`;
  const WEGE = [["papier", "Hier in der Fahrschule"], ["zuhause", "Zu Hause, der Vertrag wird mitgenommen"]];
  const WEGE_DIGITAL = [["papier", "Auf Papier, hier in der Fahrschule"], ["zuhause", "Auf Papier, der Vertrag wird mit nach Hause genommen"], ["vor_ort", "Am Handy oder Tablet, hier in der Fahrschule"], ["online", "Per Link von zu Hause"]];

  const amGeraet = (f) => f.art === "vor_ort" || f.art === "online"; // digital, sonst Papier

  /* ---------- Fenster „Vertrag machen“ ---------- */
  function nameTeilen(n) { const w = t(n).split(/\s+/); return w.length > 1 ? [w.slice(0, -1).join(" "), w[w.length - 1]] : ["", w[0] || ""]; }
  async function vertragDialog(sid) {
    const x = S.schueler.find((y) => y.id === sid); if (!x) return;
    const b = await bkFuerFenster(); if (!b) return;
    const digital = digitalDarf() && (await tabDa()) === true; // sonst sieht das Fenster aus wie immer (nur Papier)
    let stand0 = vdStand(sid);
    const vd = W.vdVon(sid) || {}, [vn, nn] = nameTeilen(x.name), geteilt = !vd.vorname && !vd.nachname, klasse = klasseVon(x) || "";
    const paket = bkAktivesPaket(sid), basis = JSON.parse(JSON.stringify(x)), heute = KR.todayISO();
    const start = { datum: t(x.vertrag_am).slice(0, 10) || heute, geb: t(vd.geburtsdatum || (x.ausbildung || {}).geburtsdatum).slice(0, 10) };
    // Reaktivierung: die Absprache, sonst der Preis vom Vertragsdatum (wie in der Akte); null = entfällt
    const reaktAm = (tag) => vd.reakt_cent != null ? vd.reakt_cent : preisAm("reaktivierung", null, null, tag) === null ? null : Math.round(reaktBetrag({ vertrag_am: tag }) * 100);
    // Name oder Geburtsdatum später in der Akte oder App geändert: sagen, denn im Vertrag steht der Stand vom letzten Speichern hier
    const glatt = (n) => t(n).replace(/\s+/g, " ").toLowerCase(), appGeb = t((x.ausbildung || {}).geburtsdatum).slice(0, 10);
    const gebAusApp = (g) => !!g && g === appGeb; // steht schon so in der Akte: nicht kopieren, sonst bleibt hier der alte Stand, wenn der Fahrlehrer es berichtigt
    const andererName = !geteilt && glatt(vd.vorname + " " + vd.nachname) !== glatt(x.name), andereGeb = !!(vd.geburtsdatum && /^\d{4}-\d{2}-\d{2}$/.test(appGeb) && appGeb !== t(vd.geburtsdatum).slice(0, 10));
    const e = Array.isArray(vd.eltern) ? vd.eltern : [];
    const feld = (n, l, v, extra, voll) => `<label${voll ? ' class="voll"' : ""}>${l}<input name="${n}" value="${esc(v || "")}" ${extra || 'type="text"'}></label>`;
    const body = `<div class="formular av-form">
        ${andererName || andereGeb ? `<p class="voll av-hinweis" data-av-anders><span>In der Akte steht jetzt: <b>${esc([andererName ? x.name : "", andereGeb ? "geboren am " + datumDE(appGeb) : ""].filter(Boolean).join(", "))}</b>.</span> <button type="button" class="knopf klein" data-av-ausakte>In den Vertrag übernehmen</button></p>` : ""}
        ${feld("vorname", "Vorname", vd.vorname || vn, 'type="text" maxlength="60" autocomplete="off"')}${feld("nachname", "Nachname", vd.nachname || nn, 'type="text" maxlength="60" autocomplete="off"')}
        ${geteilt && t(x.name).split(/\s+/).length > 2 ? `<p class="voll leise klein av-kurz">Bitte prüfen, ob Vor- und Nachname richtig getrennt sind.</p>` : ""}
        ${feld("geburtsdatum", "Geburtsdatum", start.geb, `type="date" min="1920-01-01" max="${esc(heute)}"`)}${feld("geburtsort", "Geburtsort (freiwillig)", vd.geburtsort, 'type="text" maxlength="80" autocomplete="off"')}
        ${feld("strasse", "Straße und Hausnummer", x.strasse, 'type="text" maxlength="120" autocomplete="off"', true)}
        ${feld("plz", "PLZ", x.plz, 'type="text" maxlength="5" inputmode="numeric" pattern="[0-9]{5}" autocomplete="off"')}${feld("ort", "Ort", x.ort, 'type="text" maxlength="80" autocomplete="off"')}
        ${feld("telefon", "Telefon", x.telefon, 'type="tel" maxlength="40" autocomplete="off"')}${feld("email", "E-Mail", x.email, 'type="email" maxlength="200" autocomplete="off"')}
        <fieldset class="voll av-eltern" data-av-eltern hidden><legend>Noch nicht 18: Eltern unterschreiben mit</legend>
          ${feld("eltern1", "Name Elternteil", e[0], 'type="text" maxlength="100" autocomplete="off"')}${feld("eltern2", "Zweiter Elternteil (wenn beide unterschreiben)", e[1], 'type="text" maxlength="100" autocomplete="off"')}
          <label class="wahl"${/^B/.test(klasse) && klasse !== "BE" ? "" : " hidden"}><input type="checkbox" name="bf17"${vd.bf17 ? " checked" : ""}> Begleitetes Fahren ab 17</label></fieldset>
        <div class="voll av-preis"><p><b>${klasse ? "Klasse " + esc(klName(klasse)) : "Noch keine Klasse"}</b>, ${paket ? `Paket „${esc(paket.name)}“, ${esc(prEuro(paket.gesamt_cent))}` : "Einzelpreise aus der Preisliste"}</p><p class="leise klein">Klasse oder Paket ändern: Fenster schließen, dann oben „Bearbeiten“.</p></div>
        ${paket ? "" : `<label class="voll">Grundbetrag<select name="grund"></select></label>`}
        ${feld("datum", "Vertragsdatum", start.datum, `type="date" required max="${esc(KR.addDaysISO(heute, 31))}"`)}
        ${feld("reakt", `Reaktivierung nach ${KR.reaktMonate()} Monaten (€)`, "", 'type="text" inputmode="decimal" maxlength="9" autocomplete="off"')}
        <p class="voll leise klein" data-av-hinweis hidden></p>
        ${wegWahl(digital ? WEGE_DIGITAL : WEGE, digital ? "Wie wird unterschrieben?" : "")}
      </div>`;
    const dlg = oeffneDialog("Ausbildungsvertrag", body, async (form, art) => {
      const f = werte(), v = inhalt(x, f, b), offen = offenVon(v);
      if (offen.length || f.fehler) { toast(f.fehler || "Es fehlt noch: " + offen.map((q) => q[0]).join(", "), true); return false; }
      if (amGeraet(f)) { // zuerst speichern und vom Server prüfen lassen, dann unterschreibt das Büro (Fenster darüber)
        let p; sperre(true, "Wird geprüft …");
        try {
          if (!(await datenSpeichern(f))) return false;
          p = await pdfHolen({ inhalt: v });
          if (!p.ok) { toast(p.text, true); return false; }
        } finally { sperre(false); }
        firmaUnterschreiben(x, v, p.fassung, dlg);
        return false;
      }
      const w = fensterAuf(); let gut = false;
      sperre(true, "Wird erstellt …");
      try {
        if (!(await datenSpeichern(f))) return false;
        const p = await pdfHolen({ inhalt: v }); // zuerst prüfen und bauen, dann festschreiben: so gibt es nie einen Vertrag, den der Server nicht drucken kann
        if (!p.ok) { toast(p.text, true); return false; }
        const r = await supa.rpc("vertrag_anlegen", { p_schueler: sid, p_fassung: p.fassung, p_inhalt: v });
        if (r.error || !r.data) { toast("Nicht gespeichert: " + (r.error ? dbFehlerText(r.error) : "keine Antwort"), true); return false; }
        pdfZeigen(w, p); gut = true;
        delete V.liste[sid]; zeichne();
        toast("Der Vertrag ist fertig. Nach dem Unterschreiben im Reiter „Vertrag“ auf „Ist unterschrieben“ tippen.");
        return true;
      } finally { sperre(false); if (!gut && w) w.close(); }
    }, "Vertrag drucken", { abbrechenText: "Schließen" });
    dlg.classList.add("av-dialog");
    // Was fehlt, steht fest über den Knöpfen: sonst ist „Vertrag drucken“ grau und der Grund liegt außer Sicht
    dlg.querySelector("footer").insertAdjacentHTML("beforebegin", `<div class="av-stand" data-av-stand role="status"></div>`);
    const form = dlg.querySelector("form"), ok = dlg.querySelector("footer button[value=ok]"), stand = dlg.querySelector("[data-av-stand]");
    dlg.querySelector("footer").insertAdjacentHTML("afterbegin", `<button class="knopf" type="button" data-av-speichern>Nur speichern</button>`);
    // Solange gespeichert und gedruckt wird: nichts tippen, nicht schließen (✕, Esc, Zurück-Taste). Sonst entsteht der Vertrag, obwohl man „verwerfen“ gesagt hat.
    function sperre(an, was) {
      if (an) dlg.dataset.festhalten = "1"; else delete dlg.dataset.festhalten;
      dlg.querySelector(".dialog-inhalt").inert = an; stand.inert = an;
      dlg.querySelectorAll("header button, footer button").forEach((k) => { k.disabled = an; });
      if (an && was) ok.textContent = was;
      if (!an) pruefen(); // setzt auch die Beschriftung wieder
    }
    let wahl = [];
    function grundListe() {
      if (!form.grund) return;
      const alt = form.grund.value; wahl = grundWahl(klasse, form.datum.value || heute);
      const v = wahl.find((r) => prSchluessel(r) === alt) || (alt === "ohne" ? null : grundVorschlag(wahl, x.ausbildungsart));
      form.grund.innerHTML = (v || alt === "ohne" ? "" : `<option value="">Bitte wählen</option>`) + wahl.map((r) => `<option value="${esc(prSchluessel(r))}"${r === v ? " selected" : ""}>${esc(r.bezeichnung)}, ${esc(prEuro(r.betrag_cent))}</option>`).join("") + `<option value="ohne"${!v && alt === "ohne" ? " selected" : ""}>Ohne Grundbetrag</option>`;
    }
    let reaktGetippt = false;
    function reaktSetzen() { // solange niemand selbst einen Betrag eingetippt hat, folgt er dem Vertragsdatum
      if (reaktGetippt) return;
      const c = reaktAm(form.datum.value || heute); form.reakt.value = c == null ? "" : centFeld(c); form.reakt.closest("label").hidden = c == null;
    }
    const mitReakt = () => !form.reakt.closest("label").hidden;
    function werte() {
      const g = (n) => t(form[n] && form[n].value), reakt = mitReakt() ? centAus(g("reakt")) : null, datum = g("datum"), geb = g("geburtsdatum");
      const f = { vorname: g("vorname"), nachname: g("nachname"), geburtsdatum: geb, geburtsort: g("geburtsort"), strasse: g("strasse"), plz: g("plz"), ort: g("ort"), telefon: g("telefon"), email: g("email"), eltern: [g("eltern1"), g("eltern2")].filter(Boolean),
        bf17: form.bf17.checked, art: form.av_weg.value, klasse, paket, datum, grund: wahl.find((r) => prSchluessel(r) === g("grund")) || null, reakt, fehler: "" };
      const a = alterVertrag(geb, datum, f.art);
      if (!datum) f.fehler = "Bitte das Vertragsdatum eintragen.";
      else if (f.plz && !KR.plzOk(f.plz)) f.fehler = "Die PLZ hat 5 Ziffern.";
      else if (a != null && (a < 14 || a > 100)) f.fehler = "Bitte das Geburtsdatum prüfen.";
      else if (mitReakt() && reakt == null) f.fehler = "Bitte bei „Reaktivierung“ einen Betrag eintragen, zum Beispiel 240,00.";
      return f;
    }
    const offenVon = (v) => fehlt(v).concat(form.grund && !form.grund.value ? [["Grundbetrag", "grund"]] : [], form.av_weg.value ? [] : [["Wo unterschrieben wird", "av_weg"]], amGeraet({ art: form.av_weg.value }) && x.inaktiv_seit ? [["Der Schüler ist im Archiv. Für die Unterschrift am Handy bitte zuerst in der Akte wieder auf „Aktiv“ stellen"]] : []);
    async function datenSpeichern(f) {
      const erg = await speichereAkteSicher(sid, basis, Object.assign({ telefon: f.telefon || null, email: f.email || null }, KR.adresseNorm({ strasse: f.strasse, plz: f.plz, ort: f.ort })));
      if (!erg.ok) return false;
      if (erg.zeile) { akteNachziehen(sid, basis, erg.zeile); Object.assign(basis, JSON.parse(JSON.stringify(erg.zeile))); } // beim digitalen Weg bleibt das Fenster offen: neuer Vergleichsstand
      if (erg.konflikte.length) { toast("Telefon, E-Mail oder Anschrift hat gerade jemand anderes geändert. Bitte das Fenster schließen und neu öffnen.", true); return false; }
      if (!(await vdSpeichern(x, { vorname: f.vorname, nachname: f.nachname, geburtsdatum: gebAusApp(f.geburtsdatum) ? null : f.geburtsdatum || null, geburtsort: f.geburtsort, eltern: f.eltern, bf17: f.bf17 }, stand0))) return false;
      stand0 = vdStand(sid); dlg.dataset.geaendert = ""; return true; // ab hier ist nichts Eingetipptes mehr ungespeichert
    }
    let standAlt = null;
    function pruefen() {
      const f = werte(), v = inhalt(x, f, b), offen = offenVon(v), jung = v.minderjaehrig, hin = dlg.querySelector("[data-av-hinweis]");
      dlg.querySelector("[data-av-eltern]").hidden = !jung;
      const pr = preise({ klasse, datum: f.datum || heute, paket, grund: f.grund, briefkopf: b, reakt: f.reakt });
      hin.hidden = !(pr.vorher && f.datum); hin.textContent = pr.vorher ? `Am ${datumDE(f.datum)} gab es noch keine Preisliste. Im Vertrag stehen die ersten eingetragenen Preise.` : "";
      ok.disabled = !!(offen.length || f.fehler);
      ok.textContent = amGeraet(f) ? "Weiter zur Unterschrift" : "Vertrag drucken";
      dlg.querySelector("[data-av-zuhause]").hidden = f.art !== "zuhause";
      stand.classList.toggle("fertig", !ok.disabled);
      const neu = f.fehler && !offen.length ? `<p>${esc(f.fehler)}</p>` : offen.length ? `<p><b>Es fehlt noch:</b></p><ul>${offen.map(([w, n]) => `<li>${n ? `<button type="button" class="av-fehlt" data-av-feld="${n}">${esc(w)}</button>` : esc(w)}</li>`).join("")}</ul>`
        : `<p><b>Alles da.</b> <button type="button" class="knopf klein" data-av-ansehen>Vorher ansehen</button></p>`;
      if (standAlt !== neu) { stand.innerHTML = neu; standAlt = neu; } // nur bei Änderung: sonst verschwindet der Knopf beim Verlassen eines Feldes unter dem Finger und der Tipp geht ins Leere
    }
    form.addEventListener("input", (ev) => { if (ev.target.name === "reakt") reaktGetippt = true; pruefen(); });
    form.addEventListener("change", (ev) => { if (ev.target.name === "datum") { grundListe(); reaktSetzen(); } pruefen(); if (ev.target.value === "zuhause") dlg.querySelector("[data-av-zuhause]").scrollIntoView({ block: "nearest" }); });
    const ausAkte = dlg.querySelector("[data-av-ausakte]");
    if (ausAkte) ausAkte.addEventListener("click", () => {
      if (andererName) { form.vorname.value = vn; form.nachname.value = nn; }
      if (andereGeb) form.geburtsdatum.value = appGeb;
      dlg.querySelector("[data-av-anders]").hidden = true; form.vorname.focus(); form.dispatchEvent(new Event("input", { bubbles: true }));
    });
    stand.addEventListener("click", (ev) => {
      const k = ev.target.closest("[data-av-feld]");
      if (k && k.dataset.avFeld.startsWith("thema:")) { zuThema(k.dataset.avFeld.slice(6)); return; }
      if (k) { const n = form[k.dataset.avFeld], i = n instanceof RadioNodeList ? n[0] : n; if (i) { i.scrollIntoView({ block: "center" }); i.focus(); } return; }
      const a = ev.target.closest("[data-av-ansehen]"); if (a) pdfOeffnen({ inhalt: inhalt(x, werte(), b) }, a);
    });
    // Fehlt etwas in den Einstellungen: Eingaben zuerst speichern, dann dorthin
    async function zuThema(thema) {
      const f = werte(); if (f.fehler) { toast(f.fehler, true); return; }
      let gut = false; sperre(true);
      try { gut = await datenSpeichern(f); } finally { sperre(false); }
      if (!gut) return;
      let weg = false; const hin = () => { if (weg) return; weg = true; W.removeEventListener("popstate", hin); location.hash = `#einstellungen?thema=${thema}`; };
      W.addEventListener("popstate", hin); setTimeout(hin, 700); // das Schließen geht im Verlauf einen Schritt zurück, erst danach weiter
      dlg.close();
    }
    dlg.querySelector("[data-av-speichern]").addEventListener("click", async (ev) => {
      const f = werte(); if (f.fehler) { toast(f.fehler, true); return; }
      let gut = false; sperre(true);
      try { gut = await datenSpeichern(f); } finally { sperre(false); }
      if (gut) { toast("Gespeichert"); dlg.close(); zeichne(); }
    });
    grundListe(); reaktSetzen(); pruefen();
    return dlg;
  }

  /* ---------- Unterschrift am Handy oder Tablet ---------- */
  // Gleicher Schalter wie die Online-Anmeldung (buero-anmeldung.js): solange er aus ist, nur der Super-Admin
  const digitalDarf = () => !!((W.BAnmeldung && W.BAnmeldung.VERTRAG_FUER_ALLE) || (S.profil && S.profil.rolle === "super_admin"));
  // Gibt es die Tabelle schon? false = alte Datenbank, null = gerade nicht erreichbar
  async function tabDa() {
    if (V.tab && V.tab.fs === S.fsId) return V.tab.da;
    const fs = S.fsId, r = await supa.from("vertrag_unterschriften").select("id").eq("fahrschule_id", fs).limit(1);
    if (r.error && !prTabelleFehlt(r.error)) return null;
    V.tab = { fs, da: !r.error };
    return V.tab.da;
  }
  const PERSON_SPALTEN = "id,vertrag_id,rolle,nr,name,gueltig_bis,am"; // nie das Unterschriftsbild und nie die Link-Prüfsumme
  const personen = (l) => (l || []).filter((u) => u.rolle !== "fahrschule").sort((a, b) => (a.rolle !== "schueler") - (b.rolle !== "schueler") || (a.nr || 1) - (b.nr || 1));
  const rolleText = (r) => (r === "eltern" ? "Elternteil" : "Schüler");
  const zeitVon = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" }); };
  const linkVon = (token) => new URL("vertrag.html?u=" + encodeURIComponent(token), location.href.split("#")[0]).href;
  // Kurz warten, bis ein gerade geschlossenes Fenster seinen Verlaufseintrag zurückgenommen hat
  const pause = () => new Promise((ok) => setTimeout(ok, 150));

  const meldungWeg = (dlg) => { const m = dlg.querySelector(".dialog-meldung"), t = document.getElementById("toast"); if (m) m.remove(); if (t && t.classList.contains("fehler")) t.classList.remove("zeigen"); };

  // Schritt 2: erst unterschreibt die Person im Büro für die Fahrschule
  function firmaUnterschreiben(x, v, fassung, erstes) {
    const ich = t((S.sitzung && S.sitzung.name) || S.werAnzeige || (S.profil && S.profil.name));
    let feld = null;
    const dlg = oeffneDialog("Für die Fahrschule unterschreiben", `<div class="formular">
        <label class="voll">Dein Name<input type="text" name="av_name" maxlength="120" autocomplete="off" value="${esc(ich)}"></label>
        <div class="voll"><div class="av-feldkopf"><b>Deine Unterschrift</b><button type="button" class="knopf klein" data-av-leeren>Löschen</button></div>
          <canvas class="av-zeichenfeld" role="img" aria-label="Feld für die Unterschrift der Fahrschule"></canvas></div>
      </div><p class="leise klein">Danach ${v.minderjaehrig ? "bekommen der Schüler und die Eltern je einen eigenen Link" : "bekommt der Schüler seinen Link"}. Deine Unterschrift steht nur auf diesem Vertrag.</p>`, async (form) => {
      const name = t(form.av_name.value);
      if (name.length < 2) { toast("Bitte deinen Namen eintragen.", true); form.av_name.focus(); return false; }
      if (!feld.hatInhalt()) { toast("Bitte im Feld unterschreiben.", true); return false; }
      const bild = feld.jpeg();
      // Während gespeichert wird, geht das Fenster nicht zu: sonst entsteht der Vertrag, obwohl man „verwerfen“ gesagt hat
      const halten = (an) => { if (an) dlg.dataset.festhalten = "1"; else delete dlg.dataset.festhalten; dlg.querySelector(".dialog-inhalt").inert = an; dlg.querySelectorAll("header button, footer button").forEach((k) => { k.disabled = an; }); };
      const ruf = (akte) => supa.rpc("vertrag_digital_starten", { p_schueler: x.id, p_fassung: fassung, p_inhalt: v, p_weg: v.weg, p_name: name, p_unterschrift: bild, p_akte_datum: akte });
      let r; halten(true);
      try {
        r = await ruf("fragen");
        if (!r.error && r.data && r.data.grund === "anderes_datum") {
          const a = await frageDrei("Welches Vertragsdatum gilt?", `In der Akte steht ${datumDE(r.data.akte)}, auf dem Vertrag ${datumDE(r.data.vertrag)}. Nach diesem Datum richten sich Preise und Reaktivierung.`, `${datumDE(r.data.vertrag)} übernehmen`, `${datumDE(r.data.akte)} behalten`);
          if (!a) return false;
          await pause(); r = await ruf(a === "ja" ? "ersetzen" : "behalten");
        }
      } finally { halten(false); }
      if (r.error || !r.data || !r.data.ok) { toast("Nicht gespeichert: " + (r.error ? dbFehlerText(r.error) : "keine Antwort"), true); return false; }
      meldungWeg(dlg); delete V.liste[x.id];
      linkFenster(x, { id: r.data.vertrag, weg: v.weg, firma: v.firma.name, personen: r.data.links });
      erstes.dataset.geaendert = ""; erstes.close();
      zeichne();
      return true;
    }, "Unterschreiben und weiter", { abbrechenText: "Zurück" });
    dlg.classList.add("av-zeichnen");
    feld = W.KompassUnterschrift(dlg.querySelector("canvas"), { onChange: () => {
      if (!feld || !feld.hatInhalt()) return;
      dlg.dataset.geaendert = "1"; meldungWeg(dlg); // „Bitte im Feld unterschreiben“ stimmt dann nicht mehr
    } });
    dlg.querySelector("[data-av-leeren]").addEventListener("click", () => feld.leeren());
    dlg.addEventListener("close", () => feld.ende());
    if (document.activeElement) document.activeElement.blur(); // am Handy nicht gleich die Tastatur aufklappen
  }

  // Schritt 3: je Person eine Karte mit QR-Code und Link. Die Links gibt es nur jetzt (die Datenbank kennt nur die Prüfsumme).
  // o = { id (Vertrag), weg, firma, personen: [{ rolle, nr, name, am?, token?, bis? }] }
  function linkFenster(x, o) {
    const schluessel = (p) => p.rolle + (p.nr || 1), liste = personen(o.personen), bis = (liste.find((p) => p.token) || {}).bis;
    const vorOrt = o.weg === "vor_ort";
    const karte = (p) => {
      let innen = "";
      if (p.token) {
        const url = linkVon(p.token), eltern = p.rolle === "eltern", qr = typeof luQrBild === "function" ? luQrBild(url, 440) : null;
        const text = eltern ? `Guten Tag ${p.name}, hier ist der Ausbildungsvertrag von ${o.firma} zum Unterschreiben (bis ${datumDE(tagIso(p.bis))}): ${url}` : `Hallo ${luVorname(p.name)}, hier ist dein Ausbildungsvertrag von ${o.firma} zum Unterschreiben (bis ${datumDE(tagIso(p.bis))}): ${url}`;
        const mail = `mailto:${eltern ? "" : encodeURIComponent(x.email || "").replace(/%40/g, "@")}?subject=${encodeURIComponent("Ausbildungsvertrag zum Unterschreiben")}&body=${encodeURIComponent(text)}`;
        // Von zu Hause: schicken steht vorn, das Gerät zugeklappt darunter. In der Fahrschule wird nichts verschickt: zu Hause unterschrieben bräuchte es Belehrung und Widerruf.
        const hier = `${qr ? `<img class="av-qr" src="${qr}" alt="QR-Code zum Unterschreiben für ${esc(p.name)}">` : ""}<button type="button" class="knopf${vorOrt ? " haupt" : ""}" data-av-auf="${esc(url)}">Auf diesem Gerät unterschreiben</button><p class="leise klein">Das Büro bleibt auf diesem Gerät offen. Bitte bleib daneben.</p>`;
        const schicken = `<a class="knopf${vorOrt ? "" : " haupt"}" data-av-wa href="${esc(luWaLink(eltern ? "" : x.telefon, text))}" target="_blank" rel="noopener">WhatsApp</a><a class="knopf" data-av-mail href="${esc(mail)}">E-Mail</a><button type="button" class="knopf" data-av-kopieren="${esc(url)}">Link kopieren</button>
          <input class="av-linkfeld" type="text" readonly value="${esc(url)}" aria-label="Link für ${esc(p.name)}">`;
        innen = `<div class="av-kinhalt"><div class="av-kknoepfe">${vorOrt ? hier : schicken}</div>${vorOrt ? "" : `
          <details class="av-anders"><summary>Doch auf diesem Gerät unterschreiben</summary><div class="av-kknoepfe">${hier}</div></details>`}</div>`;
      }
      const kopf = `<span class="av-kk"><b>${esc(p.name)}</b> <span class="leise">${rolleText(p.rolle)}</span></span><span class="av-kstand"></span>`;
      return innen ? `<details class="av-karte" name="av-karte" data-av-person="${esc(schluessel(p))}"><summary>${kopf}</summary>${innen}</details>` : `<section class="av-karte" data-av-person="${esc(schluessel(p))}">${kopf}</section>`;
    };
    const dlg = oeffneDialog("Zur Unterschrift", `<p class="av-alle" data-av-alle role="status"></p>
        <p class="leise klein">${vorOrt ? "Mit dem Handy den QR-Code scannen oder direkt auf diesem Gerät unterschreiben. Der Code gilt nur heute und nur hier." : `Schick jeder Person ihren Link. Die Links siehst du nur jetzt${bis ? `, sie gelten bis ${esc(datumDE(tagIso(bis)))}` : ""}.`} Später machst du im Reiter „Vertrag“ einen neuen.</p>
        <div class="av-karten">${liste.map(karte).join("")}</div>`, async () => true, "Fertig", { festhalten: true });
    dlg.classList.add("av-links"); dlg._parken = true; // nach der Bildschirmsperre wieder da: die Links gibt es nur hier
    // Immer nur eine Person offen, damit niemand den falschen Code scannt
    const naechste = () => { const k = dlg.querySelector("details.av-karte:not(.da)"); if (k) k.open = true; };
    naechste();
    dlg.querySelectorAll("details.av-karte").forEach((k) => k.addEventListener("toggle", () => { if (k.open) dlg.querySelectorAll("details.av-karte[open]").forEach((a) => { if (a !== k) a.open = false; }); }));
    const zeigStand = (l, status) => {
      for (const p of l) {
        const k = dlg.querySelector(`[data-av-person="${schluessel(p)}"]`); if (!k) continue;
        const neuDa = !!p.am && !k.classList.contains("da");
        k.classList.toggle("da", !!p.am);
        if (neuDa && k.open) { k.open = false; naechste(); }
        k.querySelector(".av-kstand").textContent = p.am ? `✓ Unterschrieben am ${tagVon(p.am)} um ${zeitVon(p.am)} Uhr` : p.token || liste.some((q) => q.token && schluessel(q) === schluessel(p)) ? "Wartet auf die Unterschrift" : "Wartet auf die Unterschrift (mit dem früher geschickten Link)";
      }
      const alle = dlg.querySelector("[data-av-alle]"), fehlen = l.filter((p) => !p.am).length;
      alle.classList.toggle("fertig", status === "unterschrieben");
      alle.textContent = status === "unterschrieben" ? "Alles unterschrieben. Der Vertrag gilt." : status === "widerrufen" ? "Der Vertrag wurde widerrufen. Die Unterschrift ist damit hinfällig." : status === "ersetzt" ? "Dieser Vertrag wurde ersetzt oder abgebrochen. Die Links gehen nicht mehr." : fehlen === 1 ? "Es fehlt noch 1 Unterschrift." : `Es fehlen noch ${fehlen} Unterschriften.`;
    };
    zeigStand(liste, "offen");
    dlg.addEventListener("click", (e) => {
      const auf = e.target.closest("[data-av-auf]"), kop = e.target.closest("[data-av-kopieren]"), feld = e.target.closest(".av-linkfeld");
      if (auf) W.open(auf.dataset.avAuf, "_blank", "noopener");
      else if (kop) luKopieren(kop.dataset.avKopieren);
      else if (feld) feld.select();
    });
    // Solange das Fenster offen ist, alle paar Sekunden nachsehen
    const fs = S.fsId; let laeuft = false, takt = 0;
    const halt = () => clearInterval(takt);
    takt = setInterval(async () => {
      if (!dlg.isConnected || fs !== S.fsId) { halt(); return; }
      if (laeuft || document.hidden || !dlg.open) return; // zu, aber noch da = Bildschirm gesperrt
      laeuft = true;
      try {
        const [u, v] = await Promise.all([supa.from("vertrag_unterschriften").select(PERSON_SPALTEN).eq("vertrag_id", o.id), supa.from("ausbildungsvertraege").select("status" + SPALTEN_DIGITAL).eq("id", o.id).maybeSingle()]);
        if (u.error || v.error || !v.data || !dlg.open) return;
        zeigStand(personen(u.data), v.data.widerrufen_am ? "widerrufen" : v.data.status);
        if (v.data.status !== "offen" || v.data.widerrufen_am) { halt(); if (v.data.status === "unterschrieben") await akteNeuHolen(x.id); }
      } finally { laeuft = false; }
    }, 4000);
    dlg.addEventListener("close", () => { if (dlg.isConnected) return; halt(); delete V.liste[x.id]; zeichne(); });
    return dlg;
  }
  const tagIso = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }); };

  async function linkNeu(x, v, p) {
    if (!(await bestaetige("Neuen Link machen?", `Der alte Link für ${p.name} geht dann nicht mehr.`, "Neuen Link machen", "Nicht jetzt"))) return;
    await pause();
    const r = await supa.rpc("vertrag_link_neu", { p_unterschrift: p.id });
    if (r.error || !r.data || !r.data.token) { toast("Kein neuer Link: " + (r.error ? dbFehlerText(r.error) : "keine Antwort"), true); delete V.liste[x.id]; zeichne(); return; }
    let b; try { b = await bkLaden(); } catch (e) { b = {}; }
    linkFenster(x, { id: v.id, weg: v.weg, firma: t(b.name) || "der Fahrschule", personen: personen(v.personen).map((q) => (q.id === p.id ? Object.assign({}, q, r.data) : q)) });
  }
  async function abbrechen(x, v) {
    if (!(await bestaetige("Unterschrift abbrechen?", "Die Links gehen dann nicht mehr, und bisherige Unterschriften zählen nicht.", "Ja, abbrechen", "Nein", true))) return;
    const r = await supa.rpc("vertrag_abbrechen", { p_vertrag: v.id });
    if (r.error) toast("Nicht abgebrochen: " + dbFehlerText(r.error), true); else toast("Abgebrochen. Die Links gehen nicht mehr.");
    await akteNeuHolen(x.id);
  }
  // PDF bei den Dokumenten ablegen und Kopie per E-Mail schicken, wenn das beim Unterschreiben nicht geklappt hat
  async function nachholen(x, id, knopf) {
    knopf.disabled = true;
    let data = null, error = null;
    try { ({ data, error } = await supa.functions.invoke("public-anmeldung", { body: { action: "av_ablegen", vertrag_id: id } })); } catch (e) { error = e || new Error("Netz"); }
    let f = data && data.error;
    if (!f && error) { try { const b = await error.context.json(); f = b && b.error; } catch (e) { /* keine Erklärung */ } }
    knopf.disabled = false;
    if (f || error || !data || !data.ok) { toast(f || "Gerade nicht erreichbar. Bitte noch einmal versuchen.", true); return; }
    toast(data.mail === "keine_adresse" ? "Abgelegt. Für die Kopie fehlt eine E-Mail-Adresse." : data.mail === "fehler" ? "Die E-Mail ging gerade nicht raus. Bitte später noch einmal." : data.mail === "gesendet" ? (knopf.dataset.avWas === "widerruf" ? "Erledigt. Die Bestätigung ist verschickt." : "Erledigt. Die Kopie ist verschickt.") : "Erledigt.", data.mail === "fehler");
    delete V.liste[x.id]; zeichne();
  }

  /* ---------- Leeres Formular ---------- */
  async function leerDialog() {
    const b = await bkFuerFenster(); if (!b) return;
    const dlg = oeffneDialog("Leeres Formular drucken", `<div class="formular">
        <label class="voll">Klasse<select name="klasse"><option value="">Von Hand eintragen</option>${KLASSEN.filter(([k]) => k !== "BKF").map(([k]) => `<option value="${k}">${esc(klName(k))}</option>`).join("")}</select></label>
        <label class="voll" data-av-pk hidden>Preise<select name="paket"></select></label>
        ${wegWahl(WEGE)}
      </div><p class="leise klein">Name, Anschrift und Unterschrift trägst du von Hand ein. Danach die Angaben bitte auch hier in der Akte eintragen.</p>`, async (form) => {
      if (!bkFertig(b)) { toast("Bitte zuerst in den Einstellungen unter „Vertrag & Briefkopf“ die Angaben der Fahrschule eintragen.", true); return false; }
      const zuhause = form.av_weg.value === "zuhause";
      if (!form.av_weg.value) { toast("Bitte wählen, wo unterschrieben wird.", true); form.av_weg[0].focus(); return false; }
      if (zuhause && !t(b.email)) { toast("Bitte zuerst in den Einstellungen unter „Vertrag & Briefkopf“ die E-Mail der Fahrschule eintragen. Sie steht in der Widerrufsbelehrung.", true); return false; }
      const klasse = form.klasse.value, heute = KR.todayISO(), vor = (S.pakete || []).find((p) => p.id === form.paket.value), fest = vor ? bkFest(bkPosten(vor), vor.klasse || klasse) : null;
      if (fest && fest.fehlt.length) { toast("In diesem Paket fehlen Preise: " + fest.fehlt.join(", "), true); return false; }
      const reakt = reaktHeuteText() === "entfällt" ? null : Math.round(reaktBetrag() * 100);
      const pr = klasse ? preise({ klasse, datum: heute, paket: vor ? { name: vor.name, posten: fest.posten } : null, grund: grundVorschlag(grundWahl(klasse, heute)), weg: null, leer: true, briefkopf: b, reakt }) : { posten: [], bei_bedarf: [], gebuehren: [] };
      if (klasse && !vor && !(pr.fahrstunde && pr.grundpreis)) { toast("Für diese Klasse fehlen Preise in der Preisliste. Bitte dort ergänzen oder „Von Hand eintragen“ wählen.", true); return false; }
      return pdfOeffnen({ inhalt: { leer: true, weg: zuhause ? "zuhause" : "vor_ort", firma: firma(b), klasse, klasse_name: klName(klasse), paket: vor ? { name: vor.name } : null, posten: pr.posten, bei_bedarf: pr.bei_bedarf, gebuehren: pr.gebuehren, regeln: regeln(b, reakt), agb: t(b.agb_text) ? { text: b.agb_text, stand: b.agb_stand || "" } : null } });
    }, "Drucken");
    const form = dlg.querySelector("form"), nach = () => {
      const k = form.klasse.value, l = bkVorlagenZumVerkauf().filter((p) => p.klasse === k && bkPosten(p).length);
      dlg.querySelector("[data-av-pk]").hidden = !k;
      form.paket.innerHTML = `<option value="">Einzelpreise</option>` + l.map((p) => `<option value="${esc(p.id)}">Paket „${esc(p.name)}“</option>`).join("");
    };
    form.klasse.addEventListener("change", nach); nach();
    form.addEventListener("change", () => { dlg.querySelector("[data-av-zuhause]").hidden = form.av_weg.value !== "zuhause"; });
  }

  /* ---------- Führerscheinstelle: Bestätigung und Checkliste ---------- */
  async function behoerdeDialog(x, vertragId) {
    const b = await bkFuerFenster(); if (!b) return;
    const l = Array.isArray(b.behoerden) ? b.behoerden : [], passt = l.findIndex((h) => t(h.plz).split(/[\s,;]+/).some((p) => p && t(x.plz).startsWith(p)));
    oeffneDialog("Für die Führerscheinstelle", `<div class="formular">
        <label class="voll">Zuständige Behörde (nach dem Wohnort)<select name="amt">${l.map((h, i) => `<option value="${i}"${i === passt ? " selected" : ""}>${esc(h.name)}</option>`).join("")}<option value=""${passt < 0 ? " selected" : ""}>Andere, ohne Namen drucken</option></select></label>
        <label>Prüfort<input type="text" name="pruefort" maxlength="80" autocomplete="off" value="${esc(b.pruefort || "")}"></label><label>Prüfstelle<input type="text" name="pruefstelle" maxlength="80" autocomplete="off" value="${esc(b.pruefstelle || "")}"></label>
      </div><p class="leise klein">Gedruckt werden die Bestätigung der Fahrschule (bitte unterschreiben und stempeln) und eine Checkliste für den Schüler. Den amtlichen Antrag ersetzt das nicht.${l.length ? "" : " Deine Führerscheinstellen kannst du unter Einstellungen › „Vertrag & Briefkopf“ eintragen."}</p>`,
      async (form) => pdfOeffnen({ vertrag_id: vertragId, behoerde: l[Number(form.amt.value || -1)] || {}, pruefort: t(form.pruefort.value), pruefstelle: t(form.pruefstelle.value) }), "Drucken");
  }

  /* ---------- Unterschrift und Absprache ---------- */
  async function akteNeuHolen(sid) {
    const [s, v] = await Promise.all([supa.from("schueler").select("*").eq("id", sid).maybeSingle(), supa.from("schueler_vertragsdaten").select("*").eq("schueler_id", sid).maybeSingle()]);
    const i = S.schueler.findIndex((y) => y.id === sid);
    if (s.data && i >= 0) S.schueler[i] = s.data;
    if (v.data) vdMerken(v.data);
    delete V.liste[sid]; zeichne();
  }
  function unterschriebenDialog(x, v) {
    const heute = KR.todayISO();
    $("toast").classList.remove("zeigen"); // der Hinweis vom Drucken ist damit erledigt
    oeffneDialog("Vertrag ist unterschrieben", `<div class="formular">
        <label class="voll">Unterschrieben am<input type="date" name="am" required value="${esc(heute)}" max="${esc(heute)}"></label>
        <label class="voll">Foto oder Scan vom Vertrag (freiwillig)<input type="file" name="datei" multiple accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,.webp,application/pdf,image/*"></label>
      </div><p class="leise klein">Die Datei liegt danach bei den Dokumenten. Das Papier bitte trotzdem aufheben.</p>`, async (form) => {
      const ruf = (akte) => supa.rpc("vertrag_unterschrieben", { p_vertrag: v.id, p_am: form.am.value, p_akte_datum: akte });
      let r = await ruf("fragen");
      if (!r.error && r.data && r.data.grund === "anderes_datum") {
        const wahl = await frageDrei("Welches Vertragsdatum gilt?", `In der Akte steht ${datumDE(r.data.akte)}, auf dem Vertrag ${datumDE(r.data.vertrag)}. Nach diesem Datum richten sich Preise und Reaktivierung.`, `${datumDE(r.data.vertrag)} übernehmen`, `${datumDE(r.data.akte)} behalten`);
        if (!wahl) return false; // abgebrochen: nichts eintragen
        r = await ruf(wahl === "ja" ? "ersetzen" : "behalten");
      }
      if (r.error || !r.data || !r.data.ok) { toast("Nicht eingetragen: " + (r.error ? dbFehlerText(r.error) : "keine Antwort"), true); return false; }
      const dateien = form.datei.files, hoch = dateien.length ? await dokHochladen(x, "vertrag", dateien) : null;
      await akteNeuHolen(x.id);
      toastUndo(r.data.absprache_bleibt != null ? `Unterschrieben. Die spätere Absprache zur Reaktivierung (${prEuro(r.data.absprache_bleibt)}) gilt weiter.` : "Vertrag ist als unterschrieben eingetragen", async () => {
        const z = await supa.rpc("vertrag_unterschrift_zurueck", { p_vertrag: v.id });
        toast(z.error ? "Nicht zurückgenommen: " + dbFehlerText(z.error) : "Zurückgenommen", !!z.error); await akteNeuHolen(x.id);
      });
      if (hoch && hoch.fehler.length) toast(hoch.fehler.join(" "), true);
      return true;
    }, "Eintragen");
  }
  function reaktDialog(x) {
    const vd = vdStand(x.id), heute = KR.todayISO();
    const dlg = oeffneDialog("Reaktivierung vereinbaren", `<div class="formular">
        <label>Betrag (€)<input type="text" name="betrag" inputmode="decimal" maxlength="9" autocomplete="off" required value="${esc(centFeld(vd.reakt_cent != null ? vd.reakt_cent : Math.round(reaktBetrag(x) * 100)))}"></label>
        <label>Vereinbart am<input type="date" name="am" required max="${esc(heute)}" value="${esc(heute)}"></label>
        <label class="voll">Mit wem vereinbart<input type="text" name="mit" maxlength="100" required autocomplete="off" value="" placeholder="z. B. Schüler am Telefon"></label>
      </div><p class="leise klein">Dieser Betrag gilt nur für ${esc(x.name)} und geht vor der Preisliste.</p>`, async (form) => {
      const c = centAus(form.betrag.value); if (c == null) { toast("Bitte einen Betrag eintragen, zum Beispiel 120,00.", true); form.betrag.focus(); return false; }
      if (!(await vdSpeichern(x, { reakt_cent: c, reakt_am: form.am.value, reakt_mit: t(form.mit.value) }, vd))) return false;
      toast("Absprache gespeichert"); zeichne(); return true;
    });
    if (vd.reakt_cent != null) {
      dlg.classList.add("av-dialog");
      dlg.querySelector("footer").insertAdjacentHTML("afterbegin", `<button class="knopf" type="button" data-av-reaktweg>Preisliste gilt wieder</button>`);
      dlg.querySelector("[data-av-reaktweg]").addEventListener("click", async () => { if (await vdSpeichern(x, { reakt_cent: null, reakt_am: null, reakt_mit: "" }, vd)) { dlg.dataset.geaendert = ""; dlg.close(); toast("Es gilt wieder die Preisliste"); zeichne(); } });
    }
  }

  /* ---------- Reiter „Vertrag“ in der Akte ---------- */
  const SPALTEN = "id,schueler_id,status,weg,fassung,vertrag_am,unterschrieben_am,bearbeiter,erstellt_am";
  const SPALTEN_DIGITAL = ",dokument_id,kopie_an,widerrufen_am,widerruf_name,widerruf_email,widerruf_bestaetigt_am"; // erst mit 20261223_r4_c_02
  async function listeLaden(sid) {
    const fs = S.fsId, vorher = V.liste[sid], neu = await tabDa();
    let r = neu === null ? { error: { message: "Failed to fetch" } } : await supa.from("ausbildungsvertraege").select(SPALTEN + (neu ? SPALTEN_DIGITAL : "")).eq("fahrschule_id", fs).eq("schueler_id", sid).order("erstellt_am", { ascending: false });
    const wartet = neu && !r.error && (r.data || []).find((v) => v.status === "offen");
    if (wartet) {
      const u = await supa.from("vertrag_unterschriften").select(PERSON_SPALTEN).eq("vertrag_id", wartet.id);
      if (u.error) r = u; else wartet.personen = u.data || [];
    }
    // Vertrag aus der Online-Anmeldung oder ein hochgeladener Scan: liegt bei den Dokumenten, nicht in dieser Tabelle
    const d = r.error || r.data && r.data.some((v) => v.status === "unterschrieben") ? null : await supa.from("schueler_dokumente").select("id,erstellt_am").eq("schueler_id", sid).eq("art", "vertrag").order("erstellt_am", { ascending: false }).limit(1);
    if (fs !== S.fsId) return;
    V.liste[sid] = { fs, dok: d && !d.error && d.data && d.data[0] || null, am: Date.now(), fehler: r.error ? dbFehlerText(r.error) : "", liste: r.error ? [] : r.data || [] };
    // Inzwischen hat der Kunde unterschrieben: Vertragsdatum und Absprache in der Akte neu holen
    const fertigNeu = vorher && V.liste[sid].liste.some((v) => v.status === "unterschrieben" && vorher.liste.some((a) => a.id === v.id && a.status === "offen"));
    if (fertigNeu) await akteNeuHolen(sid);
  }
  function wartetHTML(v, x) {
    const zeile = (u) => u.am ? `unterschrieben am ${tagVon(u.am)}` : u.rolle === "fahrschule" ? "offen" : new Date(u.gueltig_bis) < new Date() ? `Link abgelaufen am ${tagVon(u.gueltig_bis)}` : `offen, Link gilt bis ${tagVon(u.gueltig_bis)}`;
    const alle = (v.personen || []).filter((u) => u.rolle === "fahrschule").concat(personen(v.personen));
    return `<p class="av-status">${aktePunkt("gelb", "Wartet auf Unterschrift")}</p><p class="leise klein">${v.weg === "online" ? "Per Link von zu Hause" : "Am Handy oder Tablet in der Fahrschule"}. Vertragsdatum ${esc(datumDE(v.vertrag_am))}.</p>${x.inaktiv_seit ? `<p class="fl-warnung">Der Schüler ist im Archiv. Unterschreiben geht erst wieder, wenn er in der Akte auf „Aktiv“ steht.</p>` : ""}
      <ul class="av-wer">${alle.map((u) => `<li><span><b>${esc(u.name)}</b> <span class="leise">${u.rolle === "fahrschule" ? "Fahrschule" : rolleText(u.rolle)}</span><br>${esc(zeile(u))}</span>${u.rolle !== "fahrschule" && !u.am ? `<button type="button" class="knopf klein" data-av-link="${esc(u.id)}">Neuer Link</button>` : ""}</li>`).join("")}</ul>
      <div class="knopfreihe"><button type="button" class="knopf" data-av-neuladen>Stand neu laden</button><button type="button" class="knopf" data-av-druck="${esc(v.id)}">Vertrag ansehen</button></div>
      <div class="knopfreihe av-abbruch"><button type="button" class="knopf" data-av-abbrechen="${esc(v.id)}">Unterschrift abbrechen</button></div>`;
  }
  const widerrufHTML = (v, zusatz) => `<p class="av-widerruf" role="alert"><b>Der Vertrag wurde widerrufen${zusatz ? ", " + zusatz : ""}.</b> Eingegangen am ${esc(tagVon(v.widerrufen_am))} um ${esc(zeitVon(v.widerrufen_am))} Uhr von ${esc(v.widerruf_name || "ohne Namen")}${v.widerruf_email ? `, ${esc(v.widerruf_email)}` : ""}.${zusatz ? "" : " Bitte prüfen und Geld zurückzahlen."}</p>${v.widerruf_bestaetigt_am ? "" : `<p class="av-nach">Die Bestätigung per E-Mail ist noch nicht verschickt. <button type="button" class="knopf klein" data-av-nachholen="${esc(v.id)}" data-av-was="widerruf">Nachholen</button></p>`}`;
  function digitalHTML(v, amt) { // am Handy oder per Link unterschrieben
    const weg = v.widerrufen_am;
    const fehlt = [!v.dokument_id && "Das PDF liegt noch nicht bei den Dokumenten.", v.kopie_an == null && "Die Kopie per E-Mail ist noch nicht verschickt."].filter(Boolean);
    return `<p class="av-status">${weg ? aktePunkt("rot", `Widerrufen am ${tagVon(weg)}`) : aktePunkt("gruen", `Unterschrieben am ${datumDE(v.unterschrieben_am)}`)}</p>
      ${weg ? widerrufHTML(v) + `<p class="leise klein">Unterschrieben am ${esc(datumDE(v.unterschrieben_am))}.</p>` : ""}
      <p class="leise klein">${v.weg === "online" ? "Per Link von zu Hause" : "Am Handy oder Tablet in der Fahrschule"}. Vertragsdatum ${esc(datumDE(v.vertrag_am))}. Preise und Text dieses Vertrags ändern sich nicht mehr.</p>
      ${!weg && fehlt.length ? `<p class="av-nach">${fehlt.join(" ")} <button type="button" class="knopf klein" data-av-nachholen="${esc(v.id)}">Nachholen</button></p>` : ""}
      ${!weg && v.kopie_an === "" ? `<p class="leise klein">Im Vertrag steht keine E-Mail-Adresse. Bitte das PDF ausdrucken und mitgeben.</p>` : ""}
      <div class="knopfreihe"><button type="button" class="knopf" data-av-druck="${esc(v.id)}">Vertrag als PDF</button>${weg ? "" : amt(v)}<button type="button" class="knopf" data-av-machen>Neuer Vertrag</button></div>`;
  }
  const tagVon = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : datumDE(d.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" })); };
  function akteVertrag(x) {
    const c = V.liste[x.id], vd = W.vdVon(x.id) || {}, da = c && c.fs === S.fsId;
    const gedruckt = da && c.liste.find((v) => v.status === "gedruckt"), offen = da && c.liste.find((v) => v.status === "offen"), fertig = da && c.liste.find((v) => v.status === "unterschrieben"), akt = offen || gedruckt || fertig;
    const amt = (v) => `<button type="button" class="knopf" data-av-amt="${esc(v.id)}">Für die Führerscheinstelle</button>`;
    const punkt = (f, txt) => `<p class="av-status">${aktePunkt(f, txt)}</p>`;
    const gilt = fertig && !fertig.widerrufen_am ? `<div class="av-gilt">${punkt("gruen", `Bis dahin gilt der Vertrag vom ${datumDE(fertig.vertrag_am)}, unterschrieben am ${datumDE(fertig.unterschrieben_am)}`)}<div class="knopfreihe"><button type="button" class="knopf" data-av-druck="${esc(fertig.id)}">Diesen drucken</button>${amt(fertig)}</div></div>` : ""; // neben einem neuen, noch nicht unterschriebenen Vertrag
    const kopf = !da ? `<p class="leer">Wird geladen …</p>` : c.fehler ? `<p class="fl-warnung" role="alert">Gerade nicht abrufbar: ${esc(c.fehler)} <button type="button" class="knopf klein" data-av-neuladen>Erneut laden</button></p>`
      : offen ? wartetHTML(offen, x) + gilt
      : gedruckt ? `${punkt("gelb", `Gedruckt am ${tagVon(gedruckt.erstellt_am)}, wartet auf die Unterschrift`)}<div class="knopfreihe"><button type="button" class="knopf haupt" data-av-unterschrieben>Ist unterschrieben</button><button type="button" class="knopf" data-av-druck="${esc(gedruckt.id)}">Noch einmal drucken</button><button type="button" class="knopf" data-av-machen>Neu machen</button></div>${gilt}`
      : fertig && fertig.weg && fertig.weg !== "papier" ? digitalHTML(fertig, amt)
      : fertig ? `${punkt("gruen", `Unterschrieben am ${datumDE(fertig.unterschrieben_am)}`)}<p class="leise klein">Vertragsdatum ${esc(datumDE(fertig.vertrag_am))}. Preise und Text dieses Vertrags ändern sich nicht mehr.</p><div class="knopfreihe"><button type="button" class="knopf" data-av-druck="${esc(fertig.id)}">Noch einmal drucken</button>${amt(fertig)}<button type="button" class="knopf" data-av-machen>Neuer Vertrag</button></div>`
      : `${c.dok ? `${punkt("gruen", "Ein Vertrag liegt schon bei den Dokumenten")}<p class="leise klein">Abgelegt am ${esc(tagVon(c.dok.erstellt_am))}. <a href="${akteLink(x.id, "dokumente")}">Dokumente öffnen</a></p>` : x.vertrag_am ? punkt("", `Vertrag vom ${datumDE(x.vertrag_am)}, nicht im Kompass gemacht`) : punkt("rot", "Noch kein Vertrag")}<div class="knopfreihe"><button type="button" class="knopf${c.dok ? "" : " haupt"}" data-av-machen>${c.dok ? "Neuen Vertrag machen" : "Vertrag machen"}</button><button type="button" class="knopf" data-av-leer>Leeres Formular</button></div>`;
    // Widerrufen, bevor alle unterschrieben hatten: der Vertrag steht als „ersetzt“ da, die Meldung muss trotzdem oben stehen (bis ein neuer gemacht wird)
    const frueh = da && c.liste[0] && c.liste[0].status === "ersetzt" && c.liste[0].widerrufen_am ? c.liste[0] : null;
    const alte = da ? c.liste.filter((v) => v !== akt) : [];
    const reakt = vd.reakt_cent != null ? `<p><b>${esc(prEuro(vd.reakt_cent))}</b>, vereinbart am ${esc(datumDE(vd.reakt_am))}${vd.reakt_mit ? (vd.reakt_mit === "Ausbildungsvertrag" ? " im Ausbildungsvertrag" : ", " + esc(vd.reakt_mit)) : ""}</p>` : `<p><b>${reaktHeuteText() === "entfällt" ? "entfällt" : esc(prEuro(Math.round(reaktBetrag(x) * 100)))}</b> nach Preisliste</p>`;
    return `<div class="av-seite"><section class="karte akte-karte"><h3>Ausbildungsvertrag</h3>${frueh ? widerrufHTML(frueh, "bevor alle unterschrieben hatten. Er gilt nicht") : ""}${kopf}</section>
      <section class="karte akte-karte"><div class="karte-kopf"><h3>Reaktivierung</h3><button type="button" class="knopf klein" data-av-reakt>Absprache eintragen</button></div>${reakt}</section>
      ${alte.length ? `<details class="karte akte-karte av-alte"><summary>Frühere Verträge (${alte.length})</summary><ul>${alte.map((v) => `<li>${v.status === "unterschrieben" ? "Unterschrieben am " + esc(datumDE(v.unterschrieben_am)) + (v.widerrufen_am ? ", widerrufen am " + esc(tagVon(v.widerrufen_am)) : "") : (v.weg && v.weg !== "papier" ? "Am Handy angefangen am " : "Gedruckt am ") + esc(tagVon(v.erstellt_am)) + (v.widerrufen_am ? ", widerrufen am " + esc(tagVon(v.widerrufen_am)) : ", nicht unterschrieben")}${v.status === "unterschrieben" ? ` <button type="button" class="knopf klein" data-av-druck="${esc(v.id)}">Drucken</button>` : ""}</li>`).join("")}</ul></details>` : ""}</div>`;
  }
  function bindeAkteVertrag(ziel, x) {
    const c = V.liste[x.id];
    const frisch = c && c.liste.some((v) => v.status === "offen") ? 15000 : 120000; // wartet eine Unterschrift, öfter nachsehen
    if (!c || c.fs !== S.fsId || (!c.fehler && Date.now() - c.am > frisch)) listeLaden(x.id).then(() => { if (document.body.dataset.bereich === "akte" && akteId() === x.id) zeichne(); });
    const kasten = ziel.querySelector(".av-seite"); if (!kasten) return;
    kasten.addEventListener("click", (e) => {
      const k = e.target.closest("button"); if (!k) return;
      if ("avMachen" in k.dataset) vertragDialog(x.id);
      else if ("avLeer" in k.dataset) leerDialog();
      else if (k.dataset.avDruck) pdfOeffnen({ vertrag_id: k.dataset.avDruck }, k);
      else if (k.dataset.avAmt) behoerdeDialog(x, k.dataset.avAmt);
      else if ("avUnterschrieben" in k.dataset) unterschriebenDialog(x, V.liste[x.id].liste.find((v) => v.status === "gedruckt"));
      else if (k.dataset.avLink) { const v = V.liste[x.id].liste.find((q) => q.status === "offen"); linkNeu(x, v, v.personen.find((u) => u.id === k.dataset.avLink)); }
      else if (k.dataset.avAbbrechen) abbrechen(x, { id: k.dataset.avAbbrechen });
      else if (k.dataset.avNachholen) nachholen(x, k.dataset.avNachholen, k);
      else if ("avReakt" in k.dataset) reaktDialog(x);
      else if ("avNeuladen" in k.dataset) { delete V.liste[x.id]; zeichne(); }
    });
  }

  /* ---------- Einstellungen › Vertrag & Briefkopf ---------- */
  // Logo → kleines JPEG auf weißem Grund (der Server druckt nur JPEG). Seitenverhältnis bleibt.
  function logoKlein(datei) {
    return new Promise((gut, schlecht) => {
      const url = URL.createObjectURL(datei), b = new Image();
      b.onerror = () => { URL.revokeObjectURL(url); schlecht(new Error("Dieses Bild lässt sich nicht lesen. Bitte PNG oder JPG nehmen.")); };
      b.onload = () => {
        const w0 = b.naturalWidth || 600, h0 = b.naturalHeight || 200;
        for (const [max, q] of [[900, 0.92], [700, 0.88], [500, 0.82], [360, 0.75]]) {
          const f = Math.min(1, max / Math.max(w0, h0)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w0 * f)); c.height = Math.max(1, Math.round(h0 * f));
          const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height);
          const u = c.toDataURL("image/jpeg", q); if (u.length <= 290000) { URL.revokeObjectURL(url); gut(u); return; }
        }
        URL.revokeObjectURL(url); schlecht(new Error("Das Logo ist zu groß. Bitte ein kleineres Bild nehmen."));
      };
      b.src = url;
    });
  }
  const bkForm = () => V.el && V.el.isConnected && V.el.querySelector("form[data-av-bk]");
  const behLesen = (f) => [...f.querySelectorAll("[data-av-bh]")].map((k) => { const h = {}; k.querySelectorAll("[data-bh]").forEach((i) => { h[i.dataset.bh] = i.type === "checkbox" ? i.checked : t(i.value); }); return h; });
  const behHTML = (h, i) => { const feld = (k, l, m, bsp, voll) => `<label${voll ? ' class="voll"' : ""}>${l}<input type="text" data-bh="${k}" maxlength="${m}" value="${esc(h[k] || "")}"${bsp ? ` placeholder="${esc(bsp)}"` : ""}></label>`;
    return `<fieldset class="av-eltern av-bh" data-av-bh><legend>Führerscheinstelle ${i + 1}</legend>${feld("name", "Name", 160, "z. B. Führerscheinstelle Stadt Musterstadt", 1)}${feld("plz", "Zuständig für PLZ", 200, "z. B. 12345, 1236")}${feld("termin", "Termin buchen unter", 200)}${feld("antrag", "Wo gibt es den Antrag?", 200, "", 1)}
      <label class="wahl"><input type="checkbox" data-bh="stempelfeld"${h.stempelfeld ? " checked" : ""}> Auf dem Antrag ist ein Feld für unseren Stempel</label><button type="button" class="knopf klein" data-av-bhweg="${i}">Entfernen</button></fieldset>`; };
  function bkWerte(f) {
    const w = {}; for (const [k] of BK_FELDER) w[k] = t(f[k].value);
    Object.assign(w, { farbe: f.farbe_an.checked ? f.farbe.value : "", agb_text: f.agb_text.value.replace(/\r\n/g, "\n").trim(), agb_stand: f.agb_stand.value || null, preise_fest_monate: Number(f.preise_fest_monate.value), abrechnung_tage: Number(f.abrechnung_tage.value), theorie_wieder_prozent: Number(f.theorie_wieder_prozent.value) });
    w.pruefort = t(f.pruefort.value); w.pruefstelle = t(f.pruefstelle.value); w.behoerden = behLesen(f).filter((h) => h.name || h.plz || h.termin || h.antrag);
    w.logo = V.logoNeu === undefined ? (V.bk && V.bk.logo) || null : V.logoNeu;
    return w;
  }
  const bkStd = { preise_fest_monate: 6, abrechnung_tage: 3, theorie_wieder_prozent: 0 };
  const bkGeaendert = () => { const f = bkForm(); if (!f || V.bkFs !== S.fsId) return false; const w = bkWerte(f), b = V.bk || {}; const n = (x) => JSON.stringify((x || []).map((h) => [h.name, h.plz, h.termin, h.antrag, !!h.stempelfeld].map((q) => q || "")));
    if (n(w.behoerden) !== n(b.behoerden)) return true; return Object.keys(w).some((k) => k !== "behoerden" && String(w[k] == null ? "" : w[k]) !== String(b[k] == null ? (bkStd[k] == null ? "" : bkStd[k]) : b[k])); };
  async function bkZeichne(neu) {
    const el = V.el, ctx = V.ctx; if (!el || !ctx) return;
    if (!V.bk || V.bkFs !== S.fsId || neu) { el.innerHTML = `<h2 class="es-abschnitt">Vertrag & Briefkopf</h2><p class="leer">Wird geladen …</p>`; try { await bkLaden(true); } catch (e) { el.innerHTML = `<h2 class="es-abschnitt">Vertrag & Briefkopf</h2><p class="leer">${S.vertragsdaten === null ? "Das kommt mit dem nächsten Datenbank-Update." : esc(e.message)}</p>`; return; } if (V.el !== el || !el.isConnected) return; }
    const b = V.bk, logo = V.logoNeu === undefined ? b.logo : V.logoNeu;
    const zahl = (n, l, min, max, einheit, h) => `<div class="es-zeile"><div class="es-name"><label for="av_${n}">${l}</label><div class="es-hinweis">${h}</div></div><label class="es-wert"><input id="av_${n}" type="number" name="${n}" inputmode="numeric" min="${min}" max="${max}" step="1" required value="${esc(b[n] == null ? bkStd[n] : b[n])}"><span class="es-einheit">${einheit}</span></label></div>`;
    el.innerHTML = `<h2 class="es-abschnitt">Vertrag & Briefkopf</h2><p class="es-hinweis es-satz">Diese Angaben stehen auf jedem Ausbildungsvertrag. Schon gedruckte Verträge ändern sich nicht.</p>
      <form data-av-bk autocomplete="off"><h3 class="es-abschnitt">Logo</h3>
        <div class="av-logo"><span data-av-logobild>${logo ? `<img src="${esc(logo)}" alt="Logo der Fahrschule">` : `<span class="leise">Noch kein Logo. Dann steht nur der Name oben.</span>`}</span>
          <span class="knopfreihe"><label class="knopf klein" for="avLogo">Logo wählen</label><input type="file" id="avLogo" class="dok-versteckt" accept="image/png,image/jpeg,image/webp,image/svg+xml"><button type="button" class="knopf klein" data-av-logoweg${logo ? "" : " hidden"}>Entfernen</button></span></div>
        <label class="wahl"><input type="checkbox" name="farbe_an"${b.farbe ? " checked" : ""}> Eigene Farbe für Linien <input type="color" name="farbe" value="${esc(b.farbe || "#2f6b47")}" aria-label="Farbe"></label>
        <h3 class="es-abschnitt">Fahrschule</h3><div class="formular">${BK_FELDER.map(([k, l, m, pflicht, bsp]) => `<label${["name", "vertreten", "strasse", "agb_url", "datenschutz_url", "preise_hinweis", "aufsicht"].includes(k) ? ' class="voll"' : ""}>${l}<input type="${k === "email" ? "email" : "text"}" name="${k}" maxlength="${m}"${k === "plz" ? ' inputmode="numeric" pattern="[0-9]{5}"' : ""}${pflicht ? " required" : ""} value="${esc(b[k] || "")}"${bsp ? ` placeholder="${esc(bsp)}"` : ""}></label>`).join("")}</div>
        <h3 class="es-abschnitt">Regeln im Vertrag</h3>
        ${zahl("preise_fest_monate", "Preise gelten fest", 1, 36, "Monate", "So lange ab Vertragsdatum bleiben die Preise gleich.")}
        ${zahl("abrechnung_tage", "Alles bezahlt vor der Prüfung", 0, 60, "Tage", "So viele Tage vor der praktischen Prüfung.")}
        ${zahl("theorie_wieder_prozent", "Weiterer Theorieunterricht", 0, 50, "%", "Anteil vom Grundbetrag, wenn die Theorieprüfung nicht bestanden ist. 0 = steht nicht im Vertrag. Mehr als 50 % sind nicht erlaubt.")}
        <p class="es-hinweis es-satz">Die Absagefrist kommt aus „Online-Buchung“, die Reaktivierung aus „Preise & Pakete“.</p>
        <h3 class="es-abschnitt">Führerscheinstellen</h3><p class="es-hinweis es-satz">Für die Bestätigung der Fahrschule und die Checkliste, die der Schüler mitnimmt. Vorgeschlagen wird die Behörde, deren PLZ zum Wohnort passt. Ein Anfang wie „123“ reicht.</p>
        <div class="av-bhs">${(V.behNeu || b.behoerden || []).map(behHTML).join("")}</div><button type="button" class="knopf klein" data-av-bhneu>Führerscheinstelle hinzufügen</button>
        <div class="formular av-pruefort"><label>Prüfort<input type="text" name="pruefort" maxlength="80" value="${esc(b.pruefort || "")}"></label><label>Prüfstelle<input type="text" name="pruefstelle" maxlength="80" value="${esc(b.pruefstelle || "")}" placeholder="z. B. TÜV"></label></div>
        <h3 class="es-abschnitt">AGB</h3><div class="formular"><label class="voll">Text der AGB (wird hinten angehängt)<textarea name="agb_text" rows="8" maxlength="60000">${esc(b.agb_text || "")}</textarea></label><label>Stand der AGB<input type="date" name="agb_stand" value="${esc(b.agb_stand || "")}"></label></div>
        <div class="es-fuss"><button type="button" class="knopf" data-av-leer>Leeres Formular drucken</button><button class="knopf haupt" type="submit">Speichern</button></div></form>`;
    const f = bkForm();
    if (V.entwurf && V.entwurf.fs === S.fsId) for (const i of f.querySelectorAll("input[name],textarea[name]")) if (i.name in V.entwurf.w) { if (i.type === "checkbox") i.checked = V.entwurf.w[i.name]; else i.value = V.entwurf.w[i.name]; }
    const merke = () => { const w = {}; for (const i of f.querySelectorAll("input[name],textarea[name]")) w[i.name] = i.type === "checkbox" ? i.checked : i.value; V.entwurf = bkGeaendert() ? { fs: S.fsId, w } : null; };
    f.addEventListener("input", (e) => { if (e.target.dataset.bh) V.behNeu = behLesen(f); merke(); });
    const behSetzen = (l) => { V.behNeu = l; merke(); if (!V.entwurf) V.entwurf = { fs: S.fsId, w: {} }; bkZeichne(); };
    f.querySelector("[data-av-bhneu]").addEventListener("click", () => { behSetzen(behLesen(f).concat({})); const n = bkForm().querySelectorAll("[data-av-bh]"); n[n.length - 1].querySelector("input").focus(); });
    f.querySelectorAll("[data-av-bhweg]").forEach((k) => k.addEventListener("click", () => behSetzen(behLesen(f).filter((h, i) => i !== Number(k.dataset.avBhweg)))));
    f.querySelector("#avLogo").addEventListener("change", async (e) => { const d = e.target.files[0]; if (!d) return; try { V.logoNeu = await logoKlein(d); merke(); bkZeichne(); } catch (x) { ctx.meldung(x.message, "fehler"); } });
    f.querySelector("[data-av-logoweg]").addEventListener("click", () => { V.logoNeu = null; merke(); bkZeichne(); });
    f.querySelector("[data-av-leer]").addEventListener("click", () => { if (bkGeaendert()) ctx.meldung("Bitte zuerst speichern.", "fehler"); else leerDialog(); });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const w = bkWerte(f), fs = S.fsId, vorher = V.bk || {}, k = f.querySelector("button[type=submit]");
      if (w.agb_text && !w.agb_stand) { ctx.meldung("Bitte auch den Stand der AGB eintragen.", "fehler"); f.agb_stand.focus(); return; }
      const ohne = w.behoerden.length ? behLesen(f).findIndex((h) => !h.name && (h.plz || h.termin || h.antrag)) : -1;
      if (ohne >= 0) { ctx.meldung("Bitte auch den Namen der Führerscheinstelle eintragen.", "fehler"); f.querySelectorAll("[data-av-bh]")[ohne].querySelector("[data-bh=name]").focus(); return; }
      k.disabled = true;
      // Hat inzwischen jemand anderes gespeichert, nichts überschreiben
      const jetzt = await supa.from("fahrschule_briefkopf").select("fahrschule_id,geaendert_am").eq("fahrschule_id", fs).maybeSingle();
      if (!jetzt.error && jetzt.data && jetzt.data.geaendert_am !== vorher.geaendert_am) {
        // neuen Stand holen, nur die eigenen Änderungen darüberlegen
        const eigene = {}, neu = Object.keys(w).filter((n) => n !== "behoerden" && n !== "logo" && String(w[n] == null ? "" : w[n]) !== String(vorher[n] == null ? (bkStd[n] == null ? "" : bkStd[n]) : vorher[n]));
        for (const n of neu) { if (f[n]) eigene[n] = f[n].value; if (n === "farbe") eigene.farbe_an = f.farbe_an.checked; }
        try { await bkLaden(true); } catch (x) { k.disabled = false; ctx.meldung("Jemand anderes hat diese Angaben gerade geändert. Bitte gleich noch einmal versuchen.", "fehler"); return; }
        if (S.fsId !== fs) return;
        V.entwurf = { fs, w: eigene }; bkZeichne();
        ctx.meldung("Jemand anderes hat gerade etwas geändert. Der neue Stand ist geladen, deine Eingaben stehen noch da. Bitte prüfen und noch einmal speichern.", "fehler"); return;
      }
      const r = jetzt.data ? await supa.from("fahrschule_briefkopf").update(w).eq("fahrschule_id", fs).select("*") : await supa.from("fahrschule_briefkopf").insert(Object.assign({ fahrschule_id: fs }, w)).select("*");
      k.disabled = false;
      if (r.error || !r.data || !r.data.length) { ctx.meldung("Nicht gespeichert: " + (r.error ? dbFehlerText(r.error) : "keine Berechtigung"), "fehler"); return; }
      V.bk = r.data[0]; V.bkFs = fs; V.entwurf = null; V.logoNeu = undefined; V.behNeu = undefined; ctx.meldung("Gespeichert", "ok"); bkZeichne();
    });
  }
  (W.BUERO_EINSTELLUNGEN_THEMEN = W.BUERO_EINSTELLUNGEN_THEMEN || []).push({
    id: "vertrag", titel: "Vertrag & Briefkopf", reihenfolge: 25,
    render(el, ctx) { V.el = el; V.ctx = ctx; bkZeichne(!V.entwurf && V.logoNeu === undefined); },
    verlassen: () => !bkGeaendert(), verwerfen: () => { V.entwurf = null; V.logoNeu = undefined; V.behNeu = undefined; if (bkForm()) bkZeichne(); },
  });

  // Online-Anmeldung übernommen: Namen und Geburtsdatum stehen dort schon getrennt, also gleich mitnehmen
  async function ausAnmeldung(s, a) { if (da()) await vdSpeichern(s, { vorname: t(a.vorname), nachname: t(a.nachname), geburtsdatum: t(a.geburtsdatum).slice(0, 10) || null }); }
  function leeren() { S.vertragsdaten = null; V.bk = null; V.bkFs = null; V.liste = {}; V.entwurf = null; V.logoNeu = undefined; V.behNeu = undefined; V.tab = null; } // andere Fahrschule
  W.BVertrag = { da, akteVertrag, bindeAkteVertrag, vertragDialog, leerDialog, ausAnmeldung, leeren, vdSpeichern, ungespeichert: () => !!V.entwurf || V.logoNeu !== undefined || V.behNeu !== undefined || bkGeaendert(), _test: { preise, grundWahl, grundVorschlag, inhalt, fehlt, regeln, centAus, nameTeilen, zeilen, V } };
})();
