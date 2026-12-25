/* Kompass Büro – Rechnungen (R3 T1, 22.12.2026). Nur Büro, Leitung, Super-Admin.
   - Zahlungen › Rechnungen (#rechnungen?ansicht=liste|entwuerfe|lauf|export): ausgestellte Rechnungen, Entwürfe, Rechnungslauf, DATEV.
   - Schüler-Akte › Konto: Rechnungen dieses Schülers, „Rechnungsentwurf erstellen“.
   - Einstellungen › „Rechnungen“: Nummern-Präfix, Umsatzsteuer, Texte, Bank, DATEV-Konten. Kopf der Fahrschule = „Belege & Quittungen“.
   - Die Positionen kommen aus dem Schülerkonto (buero-konto.js / KR.kontoRechnen): hier wird nichts neu bepreist.
   - Nummer, Beträge und Steuer setzt nur die Datenbank (rechnung_ausstellen / rechnung_stornieren). Ausgestellt = fest.
   - SCHALTER: RECHNUNGEN_LIVE = false → nichts sichtbar, keine Abfrage. Im Test: window.__RECHNUNGEN_TEST = true. */
"use strict";
const RECHNUNGEN_LIVE = false;
const RE_AN = RECHNUNGEN_LIVE || window.__RECHNUNGEN_TEST === true;
const RE = { fs: null, liste: null, einst: {}, am: 0, laedt: null, fehlt: false, fehler: "", wahl: new Set(), lauf: new Set(), hinweise: [], arbeitet: false, korbOffen: false };
const RE_TAGE_KORB = 7;
const RE_ZAHLTEXT_STD = "Bitte überweise den offenen Betrag innerhalb von 14 Tagen. Bereits bezahlte Beträge werden angerechnet.";
const RE_UST = [["", "– bitte wählen –"], ["regel", "Umsatzsteuer ausweisen"], ["klein", "Kleinunternehmer (§ 19 UStG)"], ["frei", "Steuerfrei mit Hinweistext"]];

function reDa() { return RE_AN && typeof RK !== "undefined" && typeof belegDarf === "function" && belegDarf() && typeof kontoDa === "function" && kontoDa(); }
function reEuro(c) { return kontoEuro(c || 0); }
function reFehltTabelle(err) { const m = String((err && (err.message || err.code)) || ""); return /rechnung/i.test(m) && /does not exist|schema cache|Could not find|42P01/i.test(m); }
function reFehlerText(err) {
  if (reFehltTabelle(err)) return "Datenbank noch nicht bereit (Rechnungen).";
  return typeof dbFehlerText === "function" ? dbFehlerText(err) : String((err && err.message) || err);
}

/* ---------- Laden ---------- */
function reLaden(erzwingen) {
  if (!reDa() || !S.fsId) return Promise.resolve();
  const fs = S.fsId;
  if (RE.laedt && RE.laedt.fs === fs) return RE.laedt.p;
  if (!erzwingen && RE.fs === fs && RE.liste && Date.now() - RE.am < 60000) return Promise.resolve();
  const p = (async () => {
    const [l, e] = await Promise.all([
      alleSeiten(() => supa.from("rechnungen").select("*").eq("fahrschule_id", fs).order("erstellt_am", { ascending: false }).order("id")),
      supa.from("rechnung_einstellungen").select("*").eq("fahrschule_id", fs).maybeSingle(),
    ]).catch((x) => [{ error: x }, {}]);
    if (S.fsId !== fs) return;
    if (RE.fs !== fs) { RE.wahl.clear(); RE.lauf.clear(); RE.hinweise = []; }
    const err = l.error || e.error;
    if (err) {
      RE.fehlt = reFehltTabelle(err); RE.fehler = reFehlerText(err); RE.fs = fs; RE.am = Date.now();
      RE.liste = RE.fehlt ? [] : null;
      return;
    }
    RE.fehlt = false; RE.fehler = ""; RE.fs = fs; RE.am = Date.now(); RE.einst = (e.data && e.data.daten) || {};
    // Entwürfe, die länger als 7 Tage im Papierkorb liegen, endgültig entfernen (die Datenbank erlaubt nur Entwürfe)
    const grenze = new Date(Date.now() - RE_TAGE_KORB * 86400000).toISOString();
    const alt = (l.data || []).filter((r) => r.status === "entwurf" && r.geloescht_am && r.geloescht_am < grenze).map((r) => r.id);
    if (alt.length) await supa.from("rechnungen").delete().in("id", alt).eq("status", "entwurf");
    RE.liste = (l.data || []).filter((r) => !alt.includes(r.id));
  })().finally(() => { RE.laedt = null; });
  RE.laedt = { fs, p };
  return p;
}
function reBereit() { return RE.fs === S.fsId && !!RE.liste && !RE.fehlt; }
// Seite zeigt den Stand; lädt bei Bedarf nach und zeichnet dann neu (nie über ein offenes Fenster)
function reHolen(bereich) {
  if (RE.fs === S.fsId && (RE.liste || RE.fehler) && Date.now() - RE.am < 60000) return;
  // nicht neu zeichnen, solange jemand in einem Feld tippt (sonst springt der Cursor weg)
  reLaden(true).then(() => { if (document.body.dataset.bereich === bereich && !document.querySelector("dialog[open]") && !reTippt()) zeichne(); });
}
function reTippt() { const a = document.activeElement; return !!a && !!a.closest("#ansicht") && a.matches('input:not([type="checkbox"]):not([type="radio"]), textarea, select'); }
function reHinweiseHTML(sid) {
  const l = RE.hinweise.filter((h) => !sid || h.sid === sid);
  return l.length ? `<div class="fl-warnung re-hinweise" data-re-hinweise role="status"><ul>${l.map((h) => `<li>${esc(h.text)}</li>`).join("")}</ul><button type="button" class="knopf klein" data-re="hinweise-weg">Verstanden</button></div>` : "";
}
function reNeu() { if (!document.querySelector("dialog[open]")) zeichne(); }
function reFinde(id) { return (RE.liste || []).find((r) => r.id === id); }
function reSchueler(id) { return (S.schueler || []).find((x) => x.id === id); }
function reKopf() {
  const k = belegKopf();
  return Object.assign({}, k, { name: String(k.name || "").trim() || (S.fs && S.fs.name) || "", iban: RE.einst.iban || "", bank: RE.einst.bank || "" });
}
function reSumme(r) { return r.status === "ausgestellt" ? r.brutto_cent : RK.summen(r.posten, RK.steuerAus(RE.einst)).brutto_cent; }
function reStornoVon(r) { return (RE.liste || []).find((x) => x.storno_von === r.id) || null; }
const reName = (r) => (r.empfaenger || {}).schueler || (r.empfaenger || {}).name || "Ohne Namen";

/* ---------- Seite #rechnungen ---------- */
function reAnsicht() { const a = fristenParam("ansicht"); return ["liste", "entwuerfe", "lauf", "export"].includes(a) ? a : "liste"; }
function renderRechnungen() {
  if (!reDa()) return `<p class="leer">Rechnungen sehen nur Büro und Leitung.</p>`;
  reHolen("rechnungen");
  const kopf = zahlungsReiter("rechnungen");
  if (!S.fsId) return kopf + `<div class="karte"><p class="leer">Es ist keine Fahrschule gewählt.</p></div>`;
  if (RE.fs !== S.fsId || (!RE.liste && !RE.fehler)) return kopf + `<p class="leer">Rechnungen werden geladen …</p>`;
  if (RE.fehlt) return kopf + `<div class="karte"><p class="leer">Datenbank noch nicht bereit (Rechnungen). Sobald sie eingespielt ist, erscheinen die Rechnungen hier.</p></div>`;
  if (!RE.liste) return kopf + `<div class="karte re-seite"><p class="fl-warnung">Rechnungen gerade nicht abrufbar: ${esc(RE.fehler)}</p><button class="knopf haupt" type="button" data-re="nochmal">Erneut laden</button></div>`;
  const a = reAnsicht(), entw = RE.liste.filter((r) => r.status === "entwurf" && !r.geloescht_am);
  const tab = (id, t) => `<a class="tab" href="#rechnungen?ansicht=${id}"${a === id ? ' aria-current="page"' : ""}>${t}</a>`;
  const fehlt = RK.fehlendes({ empfaenger: { name: "x", anschrift: "x" }, leistung_von: "1", leistung_bis: "1", posten: [{ menge: 1, einzel_cent: 1 }] }, reKopf(), RE.einst);
  const einstHinweis = fehlt.length ? `<p class="fl-warnung" data-re-fehlt>Vor dem Ausstellen fehlt noch: ${esc(fehlt.join(", "))}. <a href="#einstellungen?thema=rechnungen">Einstellungen Rechnungen</a>, <a href="#einstellungen?thema=belege">Kopf der Fahrschule</a></p>` : "";
  const inhalt = a === "entwuerfe" ? reEntwuerfeHTML(entw) : a === "lauf" ? reLaufHTML() : a === "export" ? reExportHTML() : reListeHTML();
  return `${kopf}<div class="karte re-seite">${reHinweiseHTML()}${einstHinweis}
    <div class="knopfreihe"><div class="tabs klein" role="tablist">${tab("liste", "Ausgestellt")}${tab("entwuerfe", "Entwürfe (" + entw.length + ")")}${tab("lauf", "Rechnungslauf")}${tab("export", "DATEV-Export")}</div>
    <a class="knopf klein" href="#einstellungen?thema=rechnungen">Einstellungen</a></div>${inhalt}</div>`;
}
function reZeile(r, o) {
  o = o || {};
  const st = r.status === "ausgestellt" && r.art === "rechnung" ? reStornoVon(r) : null;
  const marken = r.art === "storno" ? ` <span class="marke-pill">Storno zu ${esc(r.storno_nummer || "")}</span>` : st ? ` <span class="marke-pill">storniert (${esc(st.nummer)})</span>` : "";
  const titel = r.status === "ausgestellt" ? r.nummer : "Entwurf";
  const unter = [r.status === "ausgestellt" ? datumDE(r.datum) : "", r.leistung_von ? "Leistung " + datumDE(r.leistung_von) + (r.leistung_bis !== r.leistung_von ? " bis " + datumDE(r.leistung_bis) : "") : ""].filter(Boolean).join(", ");
  const knoepfe = r.status === "ausgestellt"
    ? `<button type="button" class="knopf klein" data-re="pdf" data-id="${esc(r.id)}">PDF / Drucken</button>${r.art === "rechnung" && !st ? `<button type="button" class="knopf klein" data-re="storno" data-id="${esc(r.id)}">Stornieren</button>` : ""}`
    : `<button type="button" class="knopf klein haupt" data-re="bearbeiten" data-id="${esc(r.id)}">Bearbeiten</button><button type="button" class="knopf klein" data-re="pdf" data-id="${esc(r.id)}">Vorschau</button><button type="button" class="knopf klein" data-re="ausstellen" data-id="${esc(r.id)}">Ausstellen</button><button type="button" class="knopf klein" data-re="korb" data-id="${esc(r.id)}">Löschen</button>`;
  return `<li class="re-z" data-re-zeile="${esc(r.id)}">${o.wahl ? `<label class="re-wahl"><input type="checkbox" data-re-wahl="${esc(r.id)}"${RE.wahl.has(r.id) ? " checked" : ""} aria-label="${esc(reName(r))} markieren"></label>` : ""}
    <span class="re-t">${o.akte && r.status !== "ausgestellt" ? `<span class="marke-pill gelb">Entwurf</span>` : `<b>${esc(titel)}</b>`} <span>${esc(reName(r))}</span>${marken}<small class="leise">${esc(unter)}</small></span>
    <b class="re-b${reSumme(r) < 0 ? " minus" : ""}${st ? " storniert" : ""}">${esc(reEuro(reSumme(r)))}</b><span class="knopfreihe re-k">${knoepfe}</span></li>`;
}
function reListeHTML() {
  const suche = (fristenParam("suche") || "").trim().toLowerCase();
  const l = RE.liste.filter((r) => r.status === "ausgestellt").sort((a, b) => (b.jahr - a.jahr) || (b.lfd - a.lfd))
    .filter((r) => !suche || [r.nummer, reName(r), (r.empfaenger || {}).name, datumDE(r.datum)].join(" ").toLowerCase().includes(suche));
  return `<div class="filterzeile"><input type="search" class="suche" id="reSuche" placeholder="Nummer oder Name" value="${esc(fristenParam("suche") || "")}" aria-label="Rechnungen suchen"></div>
    ${l.length ? `<ul class="re-liste">${l.slice(0, 300).map((r) => reZeile(r)).join("")}</ul>` : `<p class="leer">${suche ? "Keine Rechnung gefunden." : "Noch keine ausgestellte Rechnung. Lege über „Rechnungslauf“ Entwürfe an."}</p>`}
    ${l.length > 300 ? `<p class="leise klein">Angezeigt: die neuesten 300 von ${l.length}. Bitte oben suchen.</p>` : ""}
    <p class="leise klein">Ausgestellte Rechnungen lassen sich nicht ändern und nicht löschen (Aufbewahrungspflicht). Ist etwas falsch, wird storniert: Dann entsteht eine Storno-Rechnung mit eigener Nummer.</p>`;
}
function reEntwuerfeHTML(entw) {
  const korb = RE.liste.filter((r) => r.status === "entwurf" && r.geloescht_am);
  for (const id of [...RE.wahl]) if (!entw.some((r) => r.id === id)) RE.wahl.delete(id);
  const rest = (r) => Math.max(0, Math.ceil(RE_TAGE_KORB - (Date.now() - Date.parse(r.geloescht_am)) / 86400000));
  return `${entw.length ? `<div class="filterzeile"><label class="wahl"><input type="checkbox" data-re="alle"${entw.every((r) => RE.wahl.has(r.id)) ? " checked" : ""}> Alle markieren</label>
      <button type="button" class="knopf haupt" data-re="sammel"${RE.wahl.size && !RE.arbeitet ? "" : " disabled"}>Markierte ausstellen (${RE.wahl.size})</button></div>
      <ul class="re-liste">${entw.map((r) => reZeile(r, { wahl: true })).join("")}</ul>` : `<p class="leer">Keine Entwürfe.</p>`}
    <details class="re-korb"${RE.korbOffen ? " open" : ""}><summary>Papierkorb (${korb.length})</summary>
      ${korb.length ? `<ul class="re-liste">${korb.map((r) => `<li class="re-z"><span class="re-t"><b>Entwurf</b> <span>${esc(reName(r))}</span><small class="leise">wird in ${rest(r)} Tag${rest(r) === 1 ? "" : "en"} endgültig gelöscht</small></span><b class="re-b">${esc(reEuro(reSumme(r)))}</b><span class="knopfreihe re-k"><button type="button" class="knopf klein" data-re="zurueck" data-id="${esc(r.id)}">Wiederherstellen</button><button type="button" class="knopf klein gefahr" data-re="weg" data-id="${esc(r.id)}">Endgültig löschen</button></span></li>`).join("")}</ul>` : `<p class="leer">Der Papierkorb ist leer.</p>`}
    </details>`;
}

/* ---------- Rechnungslauf ---------- */
function reZeitraum() {
  const von = fristenParam("von") || RE.einst.ab_datum || "", bis = fristenParam("bis") || KR.todayISO();
  return { von: /^\d{4}-\d\d-\d\d$/.test(von) ? von : "", bis: /^\d{4}-\d\d-\d\d$/.test(bis) ? bis : "" };
}
function reKandidaten() {
  const z = reZeitraum(), mitEntwurf = new Set(RE.liste.filter((r) => r.status === "entwurf" && !r.geloescht_am).map((r) => r.schueler_id));
  return kontoAlle().map((e) => {
    const o = RK.offenePosten(e.k, RE.liste, e.x.id, z);
    const schon = RK.ueberschneidung({ schueler_id: e.x.id, posten: o.posten }, e.k, RE.liste);
    return { x: e.x, k: e.k, schon: [...new Set(schon.flatMap((d) => d.nummern))], posten: o.posten, ohnePreis: o.ohnePreis, summe: o.posten.reduce((a, p) => a + p.cent, 0), entwurf: mitEntwurf.has(e.x.id) };
  }).filter((c) => c.posten.length).sort((a, b) => String(a.x.name || "").localeCompare(String(b.x.name || ""), "de"));
}
function reLaufHTML() {
  if (S.preise === null) return `<p class="leer">Die Preisliste ist noch nicht eingerichtet. Ohne Preise gibt es nichts zu berechnen.</p>`;
  if (S.verkauft === null) return `<p class="fl-warnung">Die verkauften Pakete sind nicht geladen. Bitte die Seite neu laden. Ohne sie wird nichts berechnet.</p>`;
  kontoHolen("rechnungen"); // Belege für „laut Konto offen“
  const zahlenDa = kontoBelegeStand() === "da", z = reZeitraum(), l = reKandidaten(), frei = l.filter((c) => !c.entwurf);
  for (const id of [...RE.lauf]) if (!frei.some((c) => c.x.id === id)) RE.lauf.delete(id);
  return `<div class="filterzeile"><label>Leistungen von <input type="date" id="reVon" value="${esc(z.von)}"></label><label>bis <input type="date" id="reBis" value="${esc(z.bis)}"></label></div>
    ${RE.einst.ab_datum ? "" : `<p class="fl-warnung">Tipp: In den Einstellungen „Rechnungen ab Datum“ eintragen. Sonst werden auch Leistungen angeboten, die schon anders abgerechnet wurden.</p>`}
    <p class="leise klein">Angezeigt wird, was laut Schülerkonto geleistet wurde und noch auf keiner Rechnung steht. Beim Erzeugen wird der ganze Verlauf des Schülers geladen.</p>
    ${l.length ? `<div class="filterzeile"><label class="wahl"><input type="checkbox" data-re="lauf-alle"${frei.length && frei.every((c) => RE.lauf.has(c.x.id)) ? " checked" : ""}> Alle markieren</label>
      <button type="button" class="knopf haupt" data-re="erzeugen"${RE.lauf.size && !RE.arbeitet ? "" : " disabled"}>Entwürfe erzeugen (${RE.lauf.size})</button></div>
      <ul class="re-liste">${l.map((c) => `<li class="re-z" data-re-kandidat="${esc(c.x.id)}"><label class="re-wahl"><input type="checkbox" data-re-lauf="${esc(c.x.id)}"${RE.lauf.has(c.x.id) ? " checked" : ""}${c.entwurf ? " disabled" : ""} aria-label="${esc(c.x.name || "")} markieren"></label>
        <span class="re-t"><b>${esc(c.x.name || "Ohne Namen")}</b>${c.entwurf ? ` <span class="marke-pill">hat schon einen Entwurf</span>` : ""}${c.ohnePreis.length ? ` <span class="marke-pill gelb">Preis fehlt</span>` : ""}${c.schon.length ? ` <span class="marke-pill rot">Bereits mit ${esc(c.schon.join(", "))} berechnet</span>` : ""}<small class="leise">${c.posten.length} Position${c.posten.length === 1 ? "" : "en"}${!zahlenDa ? "" : c.k.offenCent > 0 ? ", laut Konto offen " + esc(reEuro(c.k.offenCent)) : ", laut Konto bezahlt"}</small></span>
        <span class="re-offen"><b class="re-b">${esc(reEuro(c.summe))}</b><small class="leise">noch nicht berechnet</small></span></li>`).join("")}</ul>` : `<p class="leer">Nichts abzurechnen.</p>`}`;
}
// Aus Konto (ganzer Verlauf) einen Entwurf bauen. Ergebnis: { zeile } oder { grund }
async function reEntwurfDaten(sid, z) {
  const x = reSchueler(sid);
  if (!x) return { grund: "Schüler nicht gefunden" };
  const voll = await bkVerlaufLaden(sid);
  if (!voll) return { grund: (x.name || "Schüler") + ": ältere Termine konnten nicht geladen werden" };
  const konto = kontoFuer(x, voll);
  const o = RK.offenePosten(konto, RE.liste, sid, z);
  if (!o.posten.length) return { grund: (x.name || "Schüler") + ": nichts mehr abzurechnen" };
  const tage = o.posten.map((p) => p.datum).sort();
  const adresse = KR.adresseZeilen({ strasse: x.strasse, plz: x.plz, ort: x.ort }).join("\n");
  const schon = RK.ueberschneidung({ schueler_id: sid, posten: o.posten }, konto, RE.liste);
  return {
    zeile: {
      fahrschule_id: S.fsId, schueler_id: sid, leistung_von: tage[0], leistung_bis: tage[tage.length - 1],
      empfaenger: { name: x.name || "", anschrift: adresse, schueler: x.name || "", kundennummer: kundennummerAnzeige(x) || "" },
      posten: o.posten, zahlungstext: String(RE.einst.zahlungstext || "").trim() || RE_ZAHLTEXT_STD,
    },
    hinweise: [schon.length ? (x.name || "Schüler") + ": Bereits mit " + [...new Set(schon.flatMap((d) => d.nummern))].join(", ") + " berechnet – erst stornieren oder Betrag anpassen" : "", o.ohnePreis.length ? (x.name || "Schüler") + ": Leistungen ohne Preis fehlen auf der Rechnung" : "", konto.ohneVertrag ? (x.name || "Schüler") + ": Vertragsdatum fehlt, Grundbetrag nicht dabei" : ""].filter(Boolean),
  };
}
async function reEntwuerfeErzeugen(ids, z) {
  if (RE.arbeitet) return [];
  RE.arbeitet = true; reNeu();
  const fs = S.fsId, neu = [], meldungen = [];
  const melde = (sid, ...texte) => meldungen.push(...texte.map((text) => ({ sid, text })));
  RE.hinweise = [];
  try {
    await reLaden(true); // zweiter Büro-PC: frischer Stand, sonst zweimal derselbe Entwurf
    if (!reBereit()) throw new Error("Rechnungen gerade nicht abrufbar.");
    // Ohne Preisliste oder verkaufte Pakete würde ein Entwurf ohne Paket entstehen: lieber gar keiner
    if (S.preise === null || S.verkauft === null) throw new Error("Preisliste oder verkaufte Pakete sind nicht geladen. Bitte die Seite neu laden. Es wurde kein Entwurf erstellt.");
    for (const sid of ids) {
      if (S.fsId !== fs) break;
      if (RE.liste.some((r) => r.schueler_id === sid && r.status === "entwurf" && !r.geloescht_am)) { melde(sid, (reSchueler(sid) || {}).name + ": hat schon einen Entwurf"); continue; }
      const d = await reEntwurfDaten(sid, z);
      if (!d.zeile) { melde(sid, d.grund); continue; }
      const res = await supa.from("rechnungen").insert(d.zeile).select("*");
      if (res.error || !res.data || !res.data.length) { melde(sid, res.error ? reFehlerText(res.error) : "keine Berechtigung"); continue; }
      RE.liste.unshift(res.data[0]); neu.push(res.data[0]); RE.lauf.delete(sid);
      melde(sid, ...d.hinweise);
    }
  } catch (e) { melde(null, e.message); }
  finally { RE.arbeitet = false; }
  RE.hinweise = meldungen; // bleiben stehen, bis „Verstanden“
  const wort = neu.length === 1 ? "Entwurf" : "Entwürfe";
  toast(`${neu.length} ${wort} erstellt${meldungen.length ? ". " + meldungen.map((m) => m.text).join(" · ") : " ✓"}`, !neu.length && meldungen.length > 0);
  reNeu();
  return neu;
}

/* ---------- Ausstellen, Storno, Papierkorb ---------- */
async function reAusstellen(ids) {
  if (RE.arbeitet) return;
  RE.arbeitet = true;
  try {
    await reLaden(true);
    if (!reBereit()) { toast("Rechnungen gerade nicht abrufbar.", true); return; }
    const fs = S.fsId, bereit = [], probleme = [], warnungen = [], weg = [];
    for (const id of ids) {
      const r = reFinde(id);
      if (!r || r.status !== "entwurf" || r.geloescht_am) { probleme.push("Ein Entwurf ist nicht mehr da oder schon ausgestellt"); continue; }
      const f = RK.fehlendes(r, reKopf(), RE.einst);
      if (f.length) { probleme.push(reName(r) + ": es fehlt " + f.join(", ")); continue; }
      // Schon einmal berechnet (z. B. zweiter Entwurf, Paket nachträglich verkauft)? Nur fragen, nicht sperren.
      const x = reSchueler(r.schueler_id);
      if (x && (r.posten || []).some((p) => p.quelle)) {
        const voll = await bkVerlaufLaden(r.schueler_id);
        if (!voll) { probleme.push(reName(r) + ": ältere Termine konnten nicht geladen werden"); continue; }
        // auch gegen die anderen Entwürfe desselben Stapels prüfen
        const liste = RE.liste.map((y) => (bereit.includes(y) ? Object.assign({}, y, { status: "ausgestellt", nummer: "diesem Stapel" }) : y));
        // S1: Ist eine Fahrt inzwischen gelöscht oder storniert (auch am Handy oder an einem anderen PC)? Gezählt wird, was gerade frisch gelesen wurde
        for (const w of RK.weggefallen(r, KR.kontoRechnen(kontoEingabe(x, voll.termine.map(bkTerminFuerZaehler), [], [], null, null))))
          weg.push(`${reName(r)}: „${w.text}“ vom ${datumDE(w.datum)}: ${w.da ? `Im Konto: nur noch ${String(w.da).replace(".", ",")} statt ${String(w.menge).replace(".", ",")} Einheiten. Eine Fahrt ist wohl gelöscht, storniert oder verschoben, oder der Fahrcheck fehlt.` : "Diese Fahrt steht so nicht mehr im Konto (gelöscht, storniert, verschoben oder ohne Fahrcheck)."} Bitte den Entwurf prüfen.`);
        const konto = kontoFuer(x, voll);
        const d = RK.doppelt(r, konto, liste).concat(RK.ueberschneidung(r, konto, liste));
        if (d.length) warnungen.push(reName(r) + ": „" + d[0].text + "“: Bereits mit " + [...new Set(d.flatMap((y) => y.nummern))].join(", ") + " berechnet – erst stornieren oder Betrag anpassen");
      }
      bereit.push(r);
    }
    if (S.fsId !== fs) return;
    if (!bereit.length) { toast(probleme.join(" · ") || "Nichts auszustellen.", true); return; }
    const summe = bereit.reduce((a, r) => a + reSumme(r), 0);
    const text = `${bereit.length} Rechnung${bereit.length === 1 ? "" : "en"} über zusammen ${reEuro(summe)} jetzt ausstellen? Danach lassen sie sich nicht mehr ändern oder löschen, nur stornieren.`
      + (weg.length ? "\n\nAchtung, Fahrt passt nicht mehr zum Konto:\n" + weg.join("\n") : "") + (warnungen.length ? "\n\nAchtung, möglicherweise doppelt berechnet:\n" + warnungen.join("\n") : "") + (probleme.length ? "\n\nNicht dabei:\n" + probleme.join("\n") : "");
    if (!(await (warnungen.length || weg.length ? reTrotzdem(text) : bestaetige("Rechnung ausstellen?", text, "Ja, ausstellen", "Nein")))) return;
    let n = 0; const fehler = [];
    for (const r of bereit) {
      const res = await supa.rpc("rechnung_ausstellen", { p_id: r.id, p_stand: r.geaendert_am });
      if (res.error || !res.data) { fehler.push(reName(r) + ": " + (res.error ? reFehlerText(res.error) : "keine Antwort")); continue; }
      const i = RE.liste.findIndex((y) => y.id === r.id); if (i >= 0) RE.liste[i] = res.data; n++; RE.wahl.delete(r.id);
    }
    if (fehler.length) await reLaden(true);
    toast(fehler.length ? `${n} ausgestellt. Nicht ausgestellt: ${fehler.join(" · ")}` : `${n} Rechnung${n === 1 ? "" : "en"} ausgestellt ✓`, fehler.length > 0);
  } finally { RE.arbeitet = false; reNeu(); }
}
// Mögliche Doppelabrechnung oder gelöschte Fahrt: ausstellen erst nach ausdrücklichem Haken
function reTrotzdem(text) {
  return new Promise((ok) => {
    let ja = false;
    const dlg = oeffneDialog("Rechnung ausstellen?", `<p style="white-space:pre-line">${esc(text)}</p><div data-entwurf><label class="wahl re-trotzdem"><input type="checkbox" name="trotzdem"> Ich habe das geprüft: trotzdem ausstellen</label></div>`, (form) => {
      if (!form.trotzdem.checked) { toast("Erst den Haken setzen, oder abbrechen und den Entwurf oder die alte Rechnung prüfen.", true); return false; }
      ja = true; return true;
    }, "Ja, ausstellen", { abbrechenText: "Nein" });
    dlg.addEventListener("close", () => ok(ja));
  });
}
function reStornoDialog(id) {
  const r = reFinde(id);
  if (!r || r.status !== "ausgestellt" || r.art !== "rechnung" || reStornoVon(r)) return;
  oeffneDialog("Rechnung stornieren", `<p>Rechnung <b>${esc(r.nummer)}</b>, ${esc((r.empfaenger || {}).name || "")}, ${esc(reEuro(r.brutto_cent))}</p>
    <div class="formular"><label class="voll">Grund (steht auf der Storno-Rechnung)<input type="text" name="grund" maxlength="200" required autocomplete="off" placeholder="z. B. falscher Betrag"></label></div>
    <p class="leise klein">Die Rechnung bleibt bestehen. Es entsteht eine Storno-Rechnung mit eigener Nummer und ${esc(reEuro(-r.brutto_cent))}. Die Leistungen können danach neu abgerechnet werden.</p>`, async (form) => {
    const grund = String(form.grund.value || "").trim();
    if (!grund) { toast("Bitte einen Grund eintragen.", true); return false; }
    const res = await supa.rpc("rechnung_stornieren", { p_id: id, p_grund: grund });
    if (res.error || !res.data) { toast("Nicht storniert: " + (res.error ? reFehlerText(res.error) : "keine Antwort"), true); return false; }
    RE.liste.unshift(res.data);
    toast(`Storno-Rechnung ${res.data.nummer} erstellt ✓`);
    setTimeout(reNeu, 0);
    return true;
  }, "Stornieren");
}
async function reKorbSetzen(id, weg) {
  const r = reFinde(id);
  if (!r || r.status !== "entwurf") return false;
  const res = await supa.from("rechnungen").update({ geloescht_am: weg ? new Date().toISOString() : null }).eq("id", id).eq("status", "entwurf").select("*");
  if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? reFehlerText(res.error) : "der Entwurf wurde inzwischen geändert"), true); await reLaden(true); reNeu(); return false; }
  Object.assign(r, res.data[0]); RE.wahl.delete(id); reNeu();
  return true;
}
async function reLoeschen(id) {
  if (await reKorbSetzen(id, true)) toastUndo("Entwurf liegt 7 Tage im Papierkorb.", () => reKorbSetzen(id, false));
}
async function reEndgueltig(id) {
  const r = reFinde(id);
  if (!r || !(await bestaetige("Entwurf endgültig löschen?", "Der Entwurf wird für immer gelöscht. Ausgestellte Rechnungen sind davon nicht betroffen.", "Ja, endgültig löschen", "Nein, behalten", true))) return;
  const res = await supa.from("rechnungen").delete().eq("id", id).eq("status", "entwurf");
  if (res.error) { toast(reFehlerText(res.error), true); return; }
  RE.liste = RE.liste.filter((y) => y.id !== id); reNeu(); toast("Entwurf endgültig gelöscht.");
}

/* ---------- Entwurf bearbeiten ---------- */
const reEuroFeld = (c) => (c / 100).toFixed(2).replace(".", ",");
function reZahl(s) {
  const t = String(s || "").trim().replace(/\s|€/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  return /^-?\d+(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
}
function rePostenZeile(p) {
  return `<li class="re-pos" data-re-pos data-quelle="${esc(p.quelle || "")}" data-datum="${esc(p.datum || "")}" data-art="${esc(p.art || "sonstiges")}" data-angenommen="${esc(p.angenommen || "")}">
    <label class="re-pos-text">Leistung<input type="text" data-f="text" maxlength="200" value="${esc(p.text || "")}">${p.datum ? `<small class="leise">${esc(datumDE(p.datum))}${p.angenommen ? ", Preis vom " + esc(datumDE(p.angenommen)) + " angenommen" : ""}</small>` : ""}</label>
    <label>Menge<input type="text" data-f="menge" inputmode="decimal" value="${esc(String(p.menge).replace(".", ","))}"></label>
    <label>Einzelpreis €<input type="text" data-f="einzel" inputmode="decimal" value="${p.einzel_cent == null ? "" : esc(reEuroFeld(p.einzel_cent))}"></label>
    <button type="button" class="knopf klein" data-re-pos-weg aria-label="Position entfernen">Entfernen</button></li>`;
}
function rePostenLesen(form) {
  const aus = [];
  for (const li of form.querySelectorAll("[data-re-pos]")) {
    const f = (n) => li.querySelector(`[data-f="${n}"]`).value;
    const text = String(f("text")).trim(), menge = reZahl(f("menge")), einzel = reZahl(f("einzel"));
    if (!text && !String(f("einzel")).trim()) continue;
    if (!text || !(menge > 0) || menge > 10000 || !Number.isFinite(einzel) || Math.abs(einzel) > 100000) return null;
    const c = Math.round(einzel * 100);
    aus.push({ quelle: li.dataset.quelle || null, datum: li.dataset.datum || "", art: li.dataset.art, text, menge, einzel_cent: c, cent: RK.cent(menge, c), angenommen: li.dataset.angenommen || null });
  }
  return aus;
}
function reBearbeiten(id) {
  const r = reFinde(id);
  if (!r || r.status !== "entwurf" || r.geloescht_am) return;
  const e = r.empfaenger || {};
  const hinweise = RE.hinweise.filter((h) => h.sid === r.schueler_id).map((h) => `<p class="fl-warnung">${esc(h.text)}</p>`).join("");
  const body = `${hinweise}<div class="formular">
      <label class="voll">Empfänger (Name)<input type="text" name="ename" maxlength="120" value="${esc(e.name || "")}" autocomplete="off"></label>
      <label class="voll">Anschrift des Empfängers<textarea name="eanschrift" rows="3" maxlength="300">${esc(e.anschrift || "")}</textarea></label>
      <label>Leistung von<input type="date" name="von" value="${esc(r.leistung_von || "")}"></label>
      <label>Leistung bis<input type="date" name="bis" value="${esc(r.leistung_bis || "")}"></label>
    </div>
    <h3 class="re-h">Positionen</h3><ul class="re-posten">${(r.posten || []).map(rePostenZeile).join("")}</ul>
    <button type="button" class="knopf klein" data-re-pos-neu>Position hinzufügen</button>
    <p class="re-summe" aria-live="polite"></p>
    <div class="formular"><label class="voll">Text zur Zahlung<textarea name="zahlungstext" rows="3" maxlength="600">${esc(r.zahlungstext || "")}</textarea></label></div>`;
  const dlg = oeffneDialog("Entwurf bearbeiten", body, async (form) => {
    const posten = rePostenLesen(form);
    if (!posten) { toast("Bitte bei jeder Position Text, Menge und Preis richtig eintragen (z. B. 1 und 45,00).", true); return false; }
    const von = form.von.value, bis = form.bis.value;
    if (von && bis && von > bis) { toast("„Leistung von“ liegt nach „bis“.", true); return false; }
    const werte = { empfaenger: Object.assign({}, e, { name: form.ename.value.trim(), anschrift: form.eanschrift.value.trim() }), leistung_von: von || null, leistung_bis: bis || null, posten, zahlungstext: form.zahlungstext.value.trim() };
    const res = await supa.from("rechnungen").update(werte).eq("id", id).eq("status", "entwurf").select("*");
    if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? reFehlerText(res.error) : "der Entwurf wurde inzwischen ausgestellt"), true); return false; }
    Object.assign(r, res.data[0]);
    toast("Entwurf gespeichert ✓");
    setTimeout(reNeu, 0);
    return true;
  }, "Speichern");
  const liste = dlg.querySelector(".re-posten"), form = dlg.querySelector("form");
  const summe = () => {
    const p = rePostenLesen(form), s = p && RK.summen(p, RK.steuerAus(RE.einst));
    dlg.querySelector(".re-summe").textContent = s ? "Gesamt: " + reEuro(s.brutto_cent) + (s.satz ? " (darin " + String(s.satz).replace(".", ",") + " % USt: " + reEuro(s.steuer_cent) + ")" : "") : "Gesamt: bitte die Positionen prüfen";
  };
  form.addEventListener("input", summe);
  dlg.querySelector("[data-re-pos-neu]").addEventListener("click", () => {
    liste.insertAdjacentHTML("beforeend", rePostenZeile({ text: "", menge: 1, einzel_cent: null }));
    dlg.dataset.geaendert = "1"; liste.lastElementChild.querySelector("input").focus();
  });
  liste.addEventListener("click", (ev) => { const b = ev.target.closest("[data-re-pos-weg]"); if (b) { b.closest("[data-re-pos]").remove(); dlg.dataset.geaendert = "1"; summe(); } });
  summe();
}

/* ---------- Druck / PDF ---------- */
function reHTML(r) {
  const entwurf = r.status !== "ausgestellt";
  const k = entwurf ? reKopf() : r.aussteller || {};
  const st = entwurf ? RK.steuerAus(RE.einst) : r.steuer || {};
  const s = entwurf ? RK.summen(r.posten, st) : { brutto_cent: r.brutto_cent, netto_cent: r.netto_cent, steuer_cent: r.steuer_cent, satz: Number(st.satz) || 0 };
  const e = r.empfaenger || {};
  const zeilen = (t) => String(t || "").split("\n").map((z) => z.trim()).filter(Boolean);
  const storno = r.art === "storno";
  const titel = entwurf ? "Rechnungsentwurf" : (storno ? "Storno-Rechnung " : "Rechnung ") + r.nummer;
  const meta = [
    ["Rechnungsnummer", entwurf ? "noch keine" : r.nummer], ["Rechnungsdatum", entwurf ? "beim Ausstellen" : datumDE(r.datum)],
    ["Leistungszeitraum", r.leistung_von ? datumDE(r.leistung_von) + (r.leistung_bis !== r.leistung_von ? " bis " + datumDE(r.leistung_bis) : "") : "–"],
    e.kundennummer ? ["Kundennummer", e.kundennummer] : null, e.schueler && e.schueler !== e.name ? ["Fahrschüler", e.schueler] : null,
    storno ? ["Storno zu", r.storno_nummer + (r.storno_datum ? " vom " + datumDE(r.storno_datum) : "")] : null, storno && r.grund ? ["Grund", r.grund] : null,
  ].filter(Boolean);
  const zahl = (c) => esc(reEuro(c));
  const body = `<table class="re-meta"><tbody>${meta.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join("")}</tbody></table>
    <table><thead><tr><th>Datum</th><th>Leistung</th><th class="r">Menge</th><th class="r">Einzelpreis</th><th class="r">Betrag</th></tr></thead>
    <tbody>${(r.posten || []).map((p) => `<tr><td>${esc(p.datum ? datumDE(p.datum) : "")}</td><td>${esc(p.text)}</td><td class="r">${esc(String(p.menge).replace(".", ","))}</td><td class="r">${zahl(p.einzel_cent)}</td><td class="r">${zahl(entwurf ? RK.cent(p.menge, p.einzel_cent) : p.cent)}</td></tr>`).join("")}</tbody></table>
    <table class="re-summen"><tbody>${s.satz ? `<tr><td>Entgelt (netto)</td><td class="r">${zahl(s.netto_cent)}</td></tr><tr><td>Umsatzsteuer ${esc(String(s.satz).replace(".", ","))} %</td><td class="r">${zahl(s.steuer_cent)}</td></tr>` : ""}
    <tr class="re-gesamt"><td>${storno ? "Storno-Betrag" : "Rechnungsbetrag"}</td><td class="r">${zahl(s.brutto_cent)}</td></tr></tbody></table>
    ${st.hinweis ? `<p>${esc(st.hinweis)}</p>` : ""}
    ${!storno && r.zahlungstext ? `<p>${esc(r.zahlungstext)}</p>` : ""}
    ${!storno && k.iban ? `<p>IBAN: ${esc(k.iban)}${k.bank ? ", " + esc(k.bank) : ""}${entwurf ? "" : "<br>Verwendungszweck: " + esc(r.nummer)}</p>` : ""}`;
  return DRUCK.dokument({
    titel, fussTitel: titel, fahrschule: k.name, logo: DRUCK.logoUrl(S.fs && S.fs.slug),
    zeilen: zeilen(k.anschrift).concat(k.steuernummer ? ["Steuernummer: " + k.steuernummer] : [], k.ustid ? ["USt-IdNr.: " + k.ustid] : []),
    bezug: { wer: e.name, zeilen: zeilen(e.anschrift) },
    body: (entwurf ? `<p class="re-entwurf">ENTWURF, keine gültige Rechnung</p>` : "") + body,
    extraCss: ".dok td:first-child{white-space:nowrap}.dok .re-meta{width:auto}.dok .re-meta td{border:0;padding:.6mm 6mm .6mm 0}.dok .re-summen{width:auto;margin-left:auto;min-width:70mm}.dok .re-gesamt td{font-size:13pt;font-weight:600;border-top:.75pt solid #1c1c1c}.re-entwurf{font-size:14pt;font-weight:700;color:#7a1f1f;border:1pt solid #7a1f1f;padding:2mm 4mm;display:inline-block}",
  });
}
function rePdf(id) { const r = reFinde(id); if (r) DRUCK.rahmen(reHTML(r), { id: "rechnungDruckRahmen", titel: "Rechnung drucken" }); }

/* ---------- DATEV ---------- */
function reExportZeitraum() {
  const h = KR.todayISO(), von = fristenParam("evon") || h.slice(0, 8) + "01", bis = fristenParam("ebis") || h;
  return { von, bis };
}
function reExportHTML() {
  const z = reExportZeitraum();
  const n = RE.liste.filter((r) => r.status === "ausgestellt" && r.datum >= z.von && r.datum <= z.bis).length;
  return `<div class="filterzeile"><label>Rechnungsdatum von <input type="date" id="reEVon" value="${esc(z.von)}"></label><label>bis <input type="date" id="reEBis" value="${esc(z.bis)}"></label>
    <button type="button" class="knopf haupt" data-re="datev"${n ? "" : " disabled"}>DATEV-Datei herunterladen (${n})</button></div>
    <p class="leise klein">Datei für den Steuerberater. Bitte die erste gemeinsam prüfen.</p>`;
}
async function reDatev() {
  const z = reExportZeitraum();
  if (!z.von || !z.bis || z.von > z.bis) { toast("Bitte einen gültigen Zeitraum wählen.", true); return; }
  if (z.von.slice(0, 4) !== z.bis.slice(0, 4)) { toast("Ein DATEV-Stapel darf nur ein Kalenderjahr enthalten. Bitte jedes Jahr einzeln laden.", true); return; }
  const k = Object.assign({}, RK.DATEV_STD, RE.einst.datev || {}), warn = [];
  if (!String(k.berater || "").trim() || !String(k.mandant || "").trim()) warn.push("Beraternummer oder Mandantennummer fehlt (Einstellungen › Rechnungen). Der Steuerberater braucht beide.");
  const andere = [...new Set(RE.liste.filter((r) => r.status === "ausgestellt" && r.datum >= z.von && r.datum <= z.bis && (r.steuer || {}).modus === "regel" && Number(r.steuer.satz) !== 19).map((r) => String(r.steuer.satz).replace(".", ",") + " %"))];
  if (andere.length && String(k.konto_regel) === "8400") warn.push("Rechnungen mit " + andere.join(", ") + " Umsatzsteuer würden auf Konto 8400 gebucht. Das ist sonst das Konto für 19 %. Bitte das Erlöskonto mit dem Steuerberater klären.");
  if (warn.length && !(await bestaetige("Vor dem Export prüfen", warn.join("\n\n"), "Trotzdem herunterladen", "Abbrechen", true))) return;
  const d = RK.datevCsv(RE.liste, { von: z.von, bis: z.bis, datev: RE.einst.datev });
  const url = URL.createObjectURL(new Blob([RK.cp1252(d.text)], { type: "text/csv;charset=windows-1252" }));
  const a = document.createElement("a"); a.href = url; a.download = `EXTF_Buchungsstapel_${z.von}_${z.bis}.csv`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast(`${d.anzahl} Buchung${d.anzahl === 1 ? "" : "en"} exportiert ✓`);
}

/* ---------- Binden ---------- */
function reKlick(ev) {
  const b = ev.target.closest("[data-re]");
  if (!b || b.tagName === "INPUT") return;
  const id = b.dataset.id, w = b.dataset.re;
  if (w === "pdf") rePdf(id);
  else if (w === "storno") reStornoDialog(id);
  else if (w === "bearbeiten") reBearbeiten(id);
  else if (w === "ausstellen") reAusstellen([id]);
  else if (w === "sammel") reAusstellen([...RE.wahl]);
  else if (w === "korb") reLoeschen(id);
  else if (w === "zurueck") reKorbSetzen(id, false);
  else if (w === "weg") reEndgueltig(id);
  else if (w === "erzeugen") reEntwuerfeErzeugen([...RE.lauf], reZeitraum()).then((n) => { if (n.length && document.body.dataset.bereich === "rechnungen") location.hash = "#rechnungen?ansicht=entwuerfe"; });
  else if (w === "datev") reDatev();
  else if (w === "hinweise-weg") { RE.hinweise = []; const h = b.closest("[data-re-hinweise]"); if (h) h.remove(); }
  else if (w === "nochmal") { RE.am = 0; RE.fehler = ""; zeichne(); }
  else if (w === "neu-entwurf") reAkteEntwurf(b.dataset.sid);
}
function bindeRechnungen(ziel) {
  const box = ziel.querySelector(".re-seite"); // nie an #ansicht selbst binden: das bleibt beim Neuzeichnen stehen (sonst doppelte Klicks)
  if (!box) return;
  box.addEventListener("click", reKlick);
  box.addEventListener("change", (ev) => {
    const t = ev.target;
    if (t.matches("[data-re-wahl]")) { if (t.checked) RE.wahl.add(t.dataset.reWahl); else RE.wahl.delete(t.dataset.reWahl); zeichne(); }
    else if (t.matches("[data-re-lauf]")) { if (t.checked) RE.lauf.add(t.dataset.reLauf); else RE.lauf.delete(t.dataset.reLauf); zeichne(); }
    else if (t.matches('[data-re="alle"]')) { RE.wahl = new Set(t.checked ? RE.liste.filter((r) => r.status === "entwurf" && !r.geloescht_am).map((r) => r.id) : []); zeichne(); }
    else if (t.matches('[data-re="lauf-alle"]')) { RE.lauf = new Set(t.checked ? reKandidaten().filter((c) => !c.entwurf).map((c) => c.x.id) : []); zeichne(); }
    else if (t.id === "reVon" || t.id === "reBis") setzeFilter("rechnungen", { [t.id === "reVon" ? "von" : "bis"]: t.value });
    else if (t.id === "reEVon" || t.id === "reEBis") setzeFilter("rechnungen", { [t.id === "reEVon" ? "evon" : "ebis"]: t.value });
  });
  const korb = ziel.querySelector(".re-korb"); if (korb) korb.addEventListener("toggle", () => { RE.korbOffen = korb.open; });
  const su = ziel.querySelector("#reSuche");
  if (su) { let t = null; su.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { setzeFilter("rechnungen", { suche: su.value.trim() }); const n = $("reSuche"); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); }); }
}

/* ---------- Schüler-Akte › Konto ---------- */
function reAkteKarte(x) {
  if (!reDa() || !S.fsId) return "";
  reHolen("akte");
  if (RE.fehlt) return "";
  const bereit = reBereit();
  const l = bereit ? RE.liste.filter((r) => r.schueler_id === x.id && !r.geloescht_am) : [];
  return `<section class="karte akte-karte re-akte"><div class="karte-kopf"><h3>Rechnungen</h3>${bereit ? `<button type="button" class="knopf" data-re="neu-entwurf" data-sid="${esc(x.id)}">Rechnungsentwurf erstellen</button>` : ""}</div>
    ${reHinweiseHTML(x.id)}
    ${!bereit ? `<p class="leise">${RE.fehler ? "Rechnungen gerade nicht abrufbar." : "Wird geladen …"}</p>` : l.length ? `<ul class="re-liste">${l.map((r) => reZeile(r, { akte: true })).join("")}</ul>` : `<p class="leise">Noch keine Rechnung.</p>`}</section>`;
}
function reAkteBinde(ziel) { const b = ziel.querySelector(".re-akte"); if (b) b.addEventListener("click", reKlick); }
async function reAkteEntwurf(sid) {
  await reLaden(true);
  if (!reBereit()) { toast("Rechnungen gerade nicht abrufbar.", true); return; }
  const da = RE.liste.find((r) => r.schueler_id === sid && r.status === "entwurf" && !r.geloescht_am);
  if (da) { reBearbeiten(da.id); return; }
  const neu = await reEntwuerfeErzeugen([sid], { von: RE.einst.ab_datum || "", bis: KR.todayISO() });
  if (neu.length) { reNeu(); reBearbeiten(neu[0].id); }
}

/* ---------- Einstellungen › Rechnungen ---------- */
function reEinstHTML() {
  const e = RE.einst, d = Object.assign({}, RK.DATEV_STD, e.datev || {}), k = reKopf();
  const feld = (name, titel, wert, extra) => `<label${extra && extra.voll ? ' class="voll"' : ""}>${titel}<input type="${(extra && extra.type) || "text"}" name="${name}" maxlength="${(extra && extra.max) || 80}" value="${esc(wert || "")}"></label>`;
  return `<form class="formular" id="reEinst" novalidate>
    <h3 class="es-abschnitt voll">Kopf der Rechnung</h3>
    <p class="leise klein voll">Name, Anschrift und Steuernummer kommen aus <a href="#einstellungen?thema=belege">Belege &amp; Quittungen</a>: ${esc([k.name, String(k.anschrift || "").replace(/\n/g, ", "), k.steuernummer || k.ustid].filter(Boolean).join(" · ") || "noch leer")}.</p>
    <h3 class="es-abschnitt voll">Nummern</h3>
    ${feld("praefix", "Anfang der Rechnungsnummer", e.praefix || "RE", { max: 10 })}
    <p class="leise klein">Beispiel: ${esc((e.praefix || "RE") + "-" + KR.todayISO().slice(0, 4) + "-0001")}. Die Nummer zählt je Jahr ohne Lücke weiter.</p>
    <h3 class="es-abschnitt voll">Umsatzsteuer</h3>
    <label class="voll">Wie wird abgerechnet?<select name="ust_modus">${RE_UST.map(([v, t]) => `<option value="${v}"${(e.ust_modus || "") === v ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
    ${feld("ust_satz", "Steuersatz in % (nur beim Ausweisen)", e.ust_satz, { max: 5 })}
    ${feld("hinweis_klein", "Hinweis für Kleinunternehmer (leer = Standardtext)", e.hinweis_klein, { max: 250, voll: true })}
    ${feld("hinweis_frei", "Hinweis bei Steuerbefreiung (z. B. § 4 Nr. 21 UStG)", e.hinweis_frei, { max: 250, voll: true })}
    <p class="hinweis-kasten voll">Welche Einstellung stimmt, entscheidet nicht der Kompass. Fahrschulunterricht kann je nach Klasse steuerfrei oder steuerpflichtig sein. Bitte mit dem Steuerberater klären.</p>
    <h3 class="es-abschnitt voll">Zahlung und Start</h3>
    <label class="voll">Text zur Zahlung auf neuen Entwürfen<textarea name="zahlungstext" rows="3" maxlength="600">${esc(e.zahlungstext || RE_ZAHLTEXT_STD)}</textarea></label>
    ${feld("iban", "IBAN", e.iban, { max: 42 })}${feld("bank", "Name der Bank", e.bank, { max: 80 })}
    ${feld("ab_datum", "Rechnungen ab Datum (ältere Leistungen nicht anbieten)", e.ab_datum, { type: "date", max: 10 })}
    <h3 class="es-abschnitt voll">DATEV</h3>
    ${feld("berater", "Beraternummer", d.berater, { max: 7 })}${feld("mandant", "Mandantennummer", d.mandant, { max: 5 })}
    ${feld("kontenlaenge", "Länge der Sachkonten", d.kontenlaenge, { max: 1 })}${feld("konto_debitor", "Forderungs-/Debitorkonto", d.konto_debitor, { max: 9 })}
    ${feld("konto_regel", "Erlöskonto mit Umsatzsteuer", d.konto_regel, { max: 9 })}${feld("konto_klein", "Erlöskonto Kleinunternehmer", d.konto_klein, { max: 9 })}
    ${feld("konto_frei", "Erlöskonto steuerfrei", d.konto_frei, { max: 9 })}
    <div class="voll knopfreihe"><button class="knopf haupt" type="submit">Speichern</button></div></form>`;
}
function reEinstLesen(f) {
  const w = (n) => String(f[n].value || "").trim();
  const praefix = w("praefix").toUpperCase() || "RE", satz = w("ust_satz").replace(",", "."), modus = w("ust_modus");
  if (!/^[A-Z0-9-]{1,10}$/.test(praefix)) return { fehler: "Der Anfang der Rechnungsnummer darf nur Buchstaben, Zahlen und Bindestrich haben (höchstens 10)." };
  if (modus === "regel" && !(/^\d{1,2}(\.\d{1,2})?$/.test(satz) && Number(satz) > 0)) return { fehler: "Bitte einen Steuersatz eintragen (z. B. 19)." };
  if (modus === "frei" && !w("hinweis_frei")) return { fehler: "Bitte den Hinweistext zur Steuerbefreiung eintragen." };
  const datev = {};
  for (const n of ["berater", "mandant", "kontenlaenge", "konto_debitor", "konto_regel", "konto_klein", "konto_frei"]) {
    const v = w(n);
    if (v && !/^\d+$/.test(v)) return { fehler: "Bei DATEV sind nur Zahlen erlaubt." };
    datev[n] = v || RK.DATEV_STD[n];
  }
  return { daten: { praefix, ust_modus: modus, ust_satz: modus === "regel" ? satz : "", hinweis_klein: w("hinweis_klein"), hinweis_frei: w("hinweis_frei"), zahlungstext: w("zahlungstext"), iban: w("iban"), bank: w("bank"), ab_datum: w("ab_datum"), datev } };
}
(function () {
  if (!RE_AN) return; // Schalter aus: kein Thema in den Einstellungen
  const W = window;
  let entwurf = false, el_ = null;
  (W.BUERO_EINSTELLUNGEN_THEMEN = W.BUERO_EINSTELLUNGEN_THEMEN || []).push({
    id: "rechnungen", titel: "Rechnungen", reihenfolge: 36, rollen: ["leitung", "buero", "superadmin"],
    render(el, ctx) {
      el_ = el; entwurf = false;
      const zeigen = () => {
        if (!el.isConnected) return;
        if (!reBereit()) { el.innerHTML = `<p class="leise">${RE.fehlt ? "Datenbank noch nicht bereit (Rechnungen)." : esc(RE.fehler || "Wird geladen …")}</p>`; return; }
        el.innerHTML = reEinstHTML();
        const form = el.querySelector("#reEinst");
        form.addEventListener("input", () => { entwurf = true; });
        form.addEventListener("submit", async (ev) => {
          ev.preventDefault();
          const r = reEinstLesen(form.elements);
          if (r.fehler) { ctx.meldung(r.fehler, "fehler"); return; }
          const res = await ctx.sb.from("rechnung_einstellungen").upsert({ fahrschule_id: ctx.fahrschuleId, daten: r.daten, geaendert_am: new Date().toISOString() }, { onConflict: "fahrschule_id" });
          if (res.error) { ctx.meldung("Nicht gespeichert: " + reFehlerText(res.error), "fehler"); return; }
          RE.einst = r.daten; entwurf = false; ctx.meldung("Gespeichert.", "ok"); toast("Einstellungen gespeichert");
        });
      };
      zeigen(); reLaden(true).then(() => { if (!entwurf && el_ === el) zeigen(); });
    },
    verlassen() { return !entwurf; },
    verwerfen() { entwurf = false; },
  });
})();
