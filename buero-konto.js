/* Kompass Büro – Schülerkonto (Runde 2, Team 5, 21.12.2026)
   Je Schüler: Leistungen − Zahlungen = offen. NUR ANZEIGE: rechnet aus Daten, die das Büro schon lädt, und schreibt nichts.
   - Schüler-Akte › Reiter „Konto“ (kontoAkte, kontoBinde): Kacheln Leistungen / Bezahlt / Offen, Liste der Leistungen, Liste der Zahlungen.
   - Büro › Heute: Kachel „Offen gesamt“ (kontoKachel) → Seite #konto (Unterseite von Zahlungen, nicht in der Reiterzeile): wer schuldet noch etwas.
   - Die Rechnung steht in kompass-rechnen.js (KR.kontoRechnen, KR.kontoSumme). Preise kommen aus der Preisliste (bkListe),
     Zahlungen sind die Belege, Pakete die verkauften Pakete (S.verkauft). Nichts davon wird hier geändert.
   - Belege: eigene, schlanke Abfrage (nur die nötigen Spalten, beim ersten Laden; danach beim Seitenwechsel frühestens nach 30 Sekunden, sonst nach 5 Minuten) plus die
     schon geladenen S.belege (dort stehen frisch erstellte Belege). Beide werden nach id vereinigt, nichts geht beim Neuladen verloren.
   - Nur Büro, Leitung, Super-Admin (wie die Belege). Fehlt ein Preis, steht „Preis fehlt“ und das Konto gilt als unvollständig. */
"use strict";
const KONTO_VOLL = {}; // Schüler → { stand: "laden" | "ok" | "fehler", voll, am }: ganzer Terminverlauf (ältere als DATEN_TAGE Tage)
const KONTO = { fs: null, daten: null, am: 0, laedt: false, fehlerAm: 0, fehler: "", fehlt: false, besuch: false };
const KONTO_SPALTEN = "id,nummer,schueler_id,fahrschule_id,datum,betrag,zweck,storno_von,erstellt_am";
window.addEventListener("hashchange", () => { KONTO.besuch = true; }); // beim Wechsel auf Heute, Konten oder Akte frisch holen (höchstens alle 30 Sekunden)

function kontoDa() {
  return typeof KR !== "undefined" && typeof KR.kontoRechnen === "function" && typeof belegDarf === "function" && belegDarf() && typeof bkListe === "function";
}
function kontoEuro(cent) { return typeof prEuro === "function" ? prEuro(cent) : (cent / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" }); }
function kontoGrenze() { return KR.addDaysISO(KR.todayISO(), -DATEN_TAGE); }
// Preis zu Art/Bezeichnung am Tag (gleiche Suche wie beim Paket-Baukasten). Liefert { cent, einheit, angenommenAb } oder undefined.
// Liegt der Tag vor dem ersten Preis dieser Position, gilt der früheste Preis und angenommenAb nennt dessen Datum.
function kontoPreisFn(x) {
  const klasse = (typeof klasseVon === "function" && klasseVon(x)) || null;
  const zeileAm = (q, tag) => { const z = prPositionen().get(prSchluessel({ art: q.art, klasse: q.klasse, bezeichnung: q.bez })); return z ? { z, am: prZeileAm(z, tag) } : { z: null, am: null }; };
  return (art, bez, datum) => {
    const posten = { art, bezeichnung: bez };
    let q = bkListe(posten, klasse, datum), ab = null;
    if (q === undefined) {
      const spaet = bkListe(posten, klasse, "9999-12-31");
      if (spaet === undefined) return undefined;
      const f = zeileAm({ art, klasse: spaet.klasse, bez: spaet.bez }, "9999-12-31");
      if (!f.z || !f.z.length) return undefined;
      ab = f.z[0].gueltig_ab;
      q = bkListe(posten, klasse, ab);
      if (q === undefined) return undefined;
    }
    const f = zeileAm({ art, klasse: q.klasse, bez: q.bez }, ab || datum);
    return { cent: q.cent, einheit: f.am ? f.am.einheit : null, angenommenAb: ab };
  };
}
function kontoEingabe(x, termine, pruefDaten, belege, paket, termineAb) {
  const d = new Date(), vd = typeof vdVon === "function" ? vdVon(x.id) : null; // R4 C: im Vertrag vereinbarter Grundbetrag (z. B. Umschreibung) geht vor der Preisliste
  return { grundCent: vd ? vd.grund_cent : null, heute: KR.todayISO(), jetztMin: d.getHours() * 60 + d.getMinutes(), vertragAm: x.vertrag_am || "", preisTag: schuelerPreisTag(x), paket: paket || null, grundbetragPflicht: (S.preise || []).some((r) => r.art === "grundbetrag"),
    termine: termine || [], pruefDaten: pruefDaten || [], belege: belege || [], preis: kontoPreisFn(x), termineAb: termineAb || null };
}
// Alle bekannten Belege (schlanke Abfrage + S.belege), nach id vereinigt, nur dieser Fahrschule
function kontoBelege() {
  const m = new Map();
  for (const b of (KONTO.fs === S.fsId && KONTO.daten) || []) m.set(b.id, b);
  for (const b of S.belege || []) if (!b.fahrschule_id || b.fahrschule_id === S.fsId) m.set(b.id, b);
  return [...m.values()];
}
// Ein Schüler mit allem, was wir haben (voll = ganzer Verlauf aus bkVerlaufLaden, sonst nur die geladenen Termine)
function kontoFuer(x, voll) {
  const t = bkVerbrauchTermine(x, voll || null);
  return KR.kontoRechnen(kontoEingabe(x, t.termine, t.pruefDaten, kontoBelege().filter((b) => b.schueler_id === x.id), bkAktivesPaket(x.id), voll ? null : kontoGrenze()));
}
// Alle Schüler auf einmal (Termine, Belege und Prüfungen einmal gruppiert, nicht je Schüler neu durchsucht)
function kontoAlle() {
  const gr = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  const termine = new Map(), pruef = new Map(), belege = new Map(), pakete = new Map(), ab = kontoGrenze();
  for (const t of S.termine || []) if (t.schueler_id && !t.geloescht) gr(termine, t.schueler_id, bkTerminFuerZaehler(t));
  if (typeof pruefErgebnisse === "function") for (const e of pruefErgebnisse("praxis")) if (e.schueler_id) gr(pruef, e.schueler_id, e.datum);
  for (const b of kontoBelege()) if (b.schueler_id) gr(belege, b.schueler_id, b);
  for (const p of S.verkauft || []) if (!p.storniert_am && !pakete.has(p.schueler_id)) pakete.set(p.schueler_id, p); // der Verkauf erlaubt nur ein aktives Paket je Schüler (Index schueler_pakete_ein_aktives)
  return (S.schueler || []).map((x) => ({ x, k: KR.kontoRechnen(kontoEingabe(x, termine.get(x.id), pruef.get(x.id), belege.get(x.id), pakete.get(x.id), ab)) }))
    .filter((e) => e.k.status !== "leer");
}
/* Belege lesen (nur SELECT). Neu laden: beim ersten Mal; danach nach 5 Minuten, oder beim Seitenwechsel (hashchange), wenn der Stand älter als 30 Sekunden ist.
   Nie bei offenem Fenster (ein Beleg-Fenster soll nicht unter den Händen neu laden) und nie ohne gewählte Fahrschule.
   Neu gezeichnet wird nur, wenn sich etwas geändert hat: so entsteht keine Schleife. */
function kontoHolen(bereich) {
  if (!kontoDa() || !S.fsId || KONTO.laedt || document.querySelector("dialog[open]")) return;
  const da = KONTO.fs === S.fsId && KONTO.daten;
  if (KONTO.fehlt && KONTO.fs === S.fsId) return;
  if (!da && KONTO.fehlerAm && Date.now() - KONTO.fehlerAm < 30000) return;
  const alter = da ? Date.now() - KONTO.am : Infinity;
  if (da && alter < 30000) return;
  if (da && alter < 300000 && !KONTO.besuch) return;
  KONTO.besuch = false;
  KONTO.laedt = true;
  const fs = S.fsId, vorher = kontoSignatur();
  supaAlle(fs).then((res) => {
    KONTO.laedt = false;
    if (S.fsId !== fs) return;
    if (res.error) {
      KONTO.fehlerAm = Date.now(); KONTO.fehler = typeof belegFehlerText === "function" ? belegFehlerText(res.error) : String(res.error.message || "");
      if (typeof belegFehltTabelle === "function" && belegFehltTabelle(res.error)) { KONTO.fehlt = true; KONTO.fs = fs; KONTO.daten = []; }
    } else { KONTO.fs = fs; KONTO.daten = res.data || []; KONTO.am = Date.now(); KONTO.fehler = ""; KONTO.fehlerAm = 0; KONTO.fehlt = false; }
    const jetzt = document.body.dataset.bereich, paar = ["heute", "mehr"]; // „Heute“ und „Mehr“ (Handy) zeigen denselben Betrag
    if ((jetzt === bereich || (paar.includes(jetzt) && paar.includes(bereich))) && !document.querySelector("dialog[open]") && (!da || kontoSignatur() !== vorher)) zeichne();
  });
}
function supaAlle(fs) {
  return alleSeiten(() => supa.from("zahlungsbelege").select(KONTO_SPALTEN).eq("fahrschule_id", fs).order("nummer", { ascending: false }).order("id")).catch((e) => ({ error: e }));
}
function kontoSignatur() { const l = kontoBelege(); return l.length + "|" + l.reduce((a, b) => a + Math.round((Number(b.betrag) || 0) * 100), 0); }
function kontoBelegeStand() { // "da" | "laedt" | "fehlt" | "fehler" | "keinefs"
  if (!S.fsId) return "keinefs";
  if (KONTO.fehlt && KONTO.fs === S.fsId) return "fehlt";
  if (KONTO.fs === S.fsId && KONTO.daten) return "da";
  return KONTO.fehlerAm && Date.now() - KONTO.fehlerAm < 30000 ? "fehler" : "laedt";
}
function kontoVollHolen(sid) {
  const v = KONTO_VOLL[sid];
  if (v && (v.stand !== "fehler" || Date.now() - v.am < 30000)) return v;
  if (typeof bkVerlaufLaden !== "function") return { stand: "fehler", am: Date.now() };
  const e = KONTO_VOLL[sid] = { stand: "laden", am: Date.now() };
  bkVerlaufLaden(sid).then((r) => {
    if (KONTO_VOLL[sid] !== e) return; // inzwischen gelöscht oder zurückgeholt (nwMerken): dieser Stand ist alt
    KONTO_VOLL[sid] = { stand: r ? "ok" : "fehler", voll: r, am: Date.now() };
    if (document.body.dataset.bereich === "akte" && akteId() === sid && !document.querySelector("dialog[open]")) zeichne();
  });
  return KONTO_VOLL[sid];
}
function kontoSchueler(n) { return n + (n === 1 ? " Schüler hat" : " Schüler haben"); }

/* ---------- Kacheln ---------- */
function kontoKachelHTML(o) {
  const zeilen = [o.text, o.text2].filter(Boolean).map((t) => `<span class="wandel gleich"><span class="wandel-text">${esc(t)}</span></span>`).join("");
  return bdKachel({ id: o.id, href: o.href, name: o.name, wert: o.wert, wandel: zeilen, hinweis: o.hinweis })
    .replace('class="kz-kachel"', `class="kz-kachel kto-kachel${o.status ? " kto-" + o.status : ""}"`);
}
function kontoMenge(z) { return z.menge > 1 || (z.menge > 0 && z.menge < 1) ? String(Math.round(z.menge * 100) / 100).replace(".", ",") + " × " : ""; }

/* ---------- Schüler-Akte › Konto ---------- */
// Listen statt Tabellen: Datum klein über der Beschreibung, Betrag rechts fest (am Handy nichts abgeschnitten)
function kontoLeistungenHTML(k) {
  if (!k.leistungen.length) return `<p class="leise">Noch keine Leistung. Ohne Paket zählen Grundbetrag, abgehakte Fahrstunden, berechnete Ausfälle, Sonderfahrten und Prüfungen nach der Preisliste.</p>`;
  const zeilen = k.leistungen.map((z) => `<li class="kto-z"><span class="kto-t"><small class="kto-d">${esc(datumDE(z.datum))}</small><span class="kto-w">${esc(kontoMenge(z) + z.text)}</span>${z.detail ? `<span class="leise klein">${esc(z.detail)}</span>` : ""}${z.angenommen ? `<span class="marke-pill gelb">Preis vom ${esc(datumDE(z.angenommen))} angenommen</span>` : ""}</span><b class="kto-b">${z.fehlt ? `<span class="marke-pill gelb">Preis fehlt</span>` : z.entfaellt ? `<span class="leise">entfällt</span>` : esc(kontoEuro(z.cent))}</b></li>`).join("");
  return `<ul class="kto-liste">${zeilen}<li class="kto-z kto-summe"><span class="kto-t"><span class="kto-w">Leistungen zusammen</span></span><b class="kto-b">${esc(kontoEuro(k.leistungCent))}</b></li></ul>`;
}
function kontoZahlungenHTML(k) {
  if (!k.zahlungen.length) return `<p class="leise">Noch keine Zahlung. Zahlungen sind die Belege dieses Schülers.</p>`;
  const zeilen = k.zahlungen.map((z) => `<li class="kto-z"><span class="kto-t"><small class="kto-d">${esc(datumDE(z.datum))}${z.nummer != null ? ", Beleg " + esc(String(z.nummer)) : ""}</small><span class="kto-w">${esc(z.text)}${z.storno ? ` <span class="marke-pill rot">Storno</span>` : ""}${z.fremd ? ` <span class="marke-pill">zählt hier nicht (${esc(z.fremd)})</span>` : ""}</span></span><b class="kto-b${z.cent < 0 ? " minus" : ""}">${esc(kontoEuro(z.cent))}</b></li>`).join("");
  return `<ul class="kto-liste">${zeilen}<li class="kto-z kto-summe"><span class="kto-t"><span class="kto-w">Bezahlt zusammen</span></span><b class="kto-b">${esc(kontoEuro(k.bezahltCent))}</b></li></ul>`;
}
/* Vertrag älter als 6 Monate und die Preisliste ist seitdem anders: nur ein Hinweis. Gerechnet wird weiter mit den Preisen vom Vertrag,
   erhöht wird nie von selbst (Entscheidung der Hauptsitzung 23.12.2026). */
function kontoPreisHinweis(x) {
  const ohne = !x.vertrag_am, v = schuelerPreisTag(x), heute = KR.todayISO();
  if (!v || !S.preise || !istAktiv(x) || (!ohne && KR.addMonthsISO(v, 6) > heute)) return "";
  const preis = kontoPreisFn(x), cent = (art, bez, tag) => { const p = preis(art, bez, tag); return p ? p.cent : undefined; };
  const anders = [["fahrstunde", "Übungsfahrstunde"], ...PR_SONDER.map((b) => ["sonderfahrt", b]), ["pruefung_praxis", "Vorstellung zur praktischen Prüfung"]]
    .some(([art, bez]) => { const a = cent(art, bez, v), n = cent(art, bez, heute); return a != null && n != null && a !== n; });
  if (anders && ohne) return `Das Vertragsdatum fehlt. Gerechnet wird mit den Preisen vom ${datumDE(v)}, dem Tag, an dem der Schüler angelegt wurde. Seitdem hat sich die Preisliste geändert.`;
  return anders ? "Der Vertrag ist älter als 6 Monate, und die Preisliste hat sich seitdem geändert. Gerechnet wird weiter mit den Preisen vom Vertrag." : "";
}
function kontoHinweise(k) {
  const h = [];
  for (const f of Object.keys(k.fremd || {})) h.push(`${f}: ${kontoEuro(k.fremd[f])} bezahlt. Das ist eine eigene Leistung und steht nicht in dieser Rechnung.`);
  return h;
}
function kontoAkte(x) {
  if (!kontoDa()) return `<div class="karte"><p class="leer">Das Konto sehen nur Büro und Leitung.</p></div>`;
  kontoHolen("akte");
  const stand = kontoBelegeStand(), v = kontoVollHolen(x.id);
  const preisNull = S.preise === null;
  const k = kontoFuer(x, v.stand === "ok" ? v.voll : null);
  const hinweise = [];
  if (!istAktiv(x)) hinweise.push(`Der Schüler ist im Archiv (seit ${datumDE(x.inaktiv_seit)}). Das Konto bleibt sichtbar, damit nichts Offenes verloren geht.`);
  if (stand === "laedt") hinweise.push("Die Zahlungen werden geladen …");
  if (stand === "fehlt") hinweise.push("Die Belege sind noch nicht eingerichtet. Ohne sie kennt das Konto keine Zahlungen: die Zahl „Offen“ stimmt dann nicht.");
  if (stand === "fehler") hinweise.push("Die Zahlungen konnten gerade nicht geladen werden. Die Zahl „Offen“ stimmt darum nicht. Bitte die Seite später noch einmal öffnen.");
  if (stand === "keinefs") hinweise.push("Es ist keine Fahrschule gewählt. Ohne sie gibt es kein Konto.");
  if (v.stand === "laden") hinweise.push("Ältere Termine werden noch geladen …");
  if (v.stand === "fehler") hinweise.push("Ältere Termine fehlen: bei langen Ausbildungen können Fahrstunden fehlen und „Offen“ ist dann zu niedrig. Bitte die Akte später noch einmal öffnen.");
  if (k.teilweise) hinweise.push("Nur die Termine der letzten " + DATEN_TAGE + " Tage sind gerechnet, der Vertrag ist älter. Ein Guthaben wird darum nicht gezeigt.");
  if (preisNull && !k.hatPaket) hinweise.push("Die Preisliste ist noch nicht eingerichtet. Ohne Preise kann nichts gerechnet werden.");
  if (k.unvollstaendig && !preisNull) hinweise.push("Nicht gerechnet, weil etwas fehlt: " + [...new Set(k.fehlt)].join(", ") + ". „Offen“ kann zu niedrig sein.");
  for (const h of k.hinweise) hinweise.push(h);
  for (const h of kontoHinweise(k)) hinweise.push(h);
  const alt = kontoPreisHinweis(x); if (alt) hinweise.push(alt);
  const ersterB = kontoErsterBeleg(), vorBeleg = !!k.startTag && (!ersterB || k.startTag < ersterB), aus = kontoAussage();
  if (stand === "da" && vorBeleg) hinweise.push(ersterB ? "Vertrag vor dem ersten Beleg im Kompass: frühere Zahlungen können fehlen." : "Es gibt noch keinen Beleg im Kompass: frühere Zahlungen können fehlen.");
  if (stand === "da" && !aus.ok) hinweise.push(kontoAussageText(aus) + ": „Offen“ ist darum nur ein Anhaltspunkt.");
  const zahlenDa = stand === "da", unklar = zahlenDa && k.status === "unklar";
  const offenText = !zahlenDa || unklar ? "–" : kontoEuro(Math.abs(k.offenCent));
  const offenName = zahlenDa && k.offenCent < 0 && !unklar ? "Guthaben" : "Offen";
  const offenUnter = !zahlenDa ? "" : unklar ? (k.unvollstaendig ? "Preis oder Vertragsdatum fehlt, Stand unklar" : "Termine fehlen, Stand unklar") : (vorBeleg || !aus.ok) && k.status === "offen" ? "Zahlungen vor dem ersten Beleg fehlen vielleicht" : k.status === "offen" ? "noch zu zahlen" : k.status === "guthaben" ? "zu viel bezahlt" : k.status === "ausgeglichen" ? "alles bezahlt" : "";
  const nBez = k.zahlungen.filter((z) => !z.fremd).length;
  const kacheln = `<div class="kz-reihe kto-reihe" data-konto-kacheln>
    ${kontoKachelHTML({ id: "kto-leistung", name: "Leistungen", wert: kontoEuro(k.leistungCent), text: k.leistungen.length + " Posten" + (k.unvollstaendig ? ", Preis fehlt" : "") })}
    ${kontoKachelHTML({ id: "kto-bezahlt", name: "Bezahlt", wert: zahlenDa ? kontoEuro(k.bezahltCent) : "–", text: zahlenDa ? nBez + " Beleg" + (nBez === 1 ? "" : "e") : "" })}
    ${kontoKachelHTML({ id: "kto-offen", name: offenName, wert: offenText, text: offenUnter, status: zahlenDa ? (unklar || vorBeleg || !aus.ok ? "" : k.status) : "", hinweis: "Offen = Leistungen minus Bezahlt. Ist mehr bezahlt als geleistet, steht hier „Guthaben“." })}
  </div>`;
  return `<div class="akte-spalte kto-akte" data-konto-sid="${esc(x.id)}">
    ${kacheln}
    ${hinweise.length ? `<div class="karte kto-hinweise" data-konto-hinweise>${hinweise.map((h) => /Preisliste (hat sich seitdem )?geändert/.test(h) ? `<p data-konto-altpreis><b>Der alte Preis gilt weiter.</b> ${esc(h)}</p>` : `<p class="leise klein">${esc(h)}</p>`).join("")}</div>` : ""}
    <section class="karte akte-karte"><div class="karte-kopf"><h3>Leistungen</h3></div>${kontoLeistungenHTML(k)}</section>
    <section class="karte akte-karte"><div class="karte-kopf"><h3>Zahlungen</h3>${typeof belegDialog === "function" ? `<button type="button" class="knopf" data-akte-beleg>Beleg erstellen</button>` : ""}</div>${zahlenDa ? kontoZahlungenHTML(k) : `<p class="leise">${stand === "laedt" ? "Wird geladen …" : "Gerade nicht verfügbar."}</p>`}</section>
    ${typeof reAkteKarte === "function" ? reAkteKarte(x) : ""}
    <p class="leise klein">Gerechnet wird nur aus dem, was schon im Kompass steht: verkauftes Paket oder Preisliste, abgehakte Fahrstunden, berechnete Ausfälle und die Belege. Hier wird nichts geändert.</p>
  </div>`;
}
function kontoBinde(ziel, x) { if (typeof reAkteBinde === "function") reAkteBinde(ziel, x); /* „Beleg erstellen“ bindet bindeAkte über data-akte-beleg */ }

/* ---------- Büro › Heute: Kachel „Offen gesamt“ ---------- */
function kontoGesamt() {
  const alle = kontoAlle(), s = KR.kontoSumme(alle.map((e) => e.k));
  return { alle, s };
}
function kontoErsterBeleg() { let m = ""; for (const b of kontoBelege()) if (b.datum && (!m || b.datum < m)) m = String(b.datum).slice(0, 10); return m; }
// Dauerhafter Hinweis: gezählt wird nur, was als Beleg im Kompass steht
function kontoBelegText() {
  const e = kontoErsterBeleg();
  return e ? "Gezählt werden nur Zahlungen, die als Beleg im Kompass stehen (erster Beleg: " + datumDE(e) + "). Frühere Zahlungen fehlen."
    : "Es gibt noch keinen Beleg im Kompass. Gezählt werden nur Zahlungen, die als Beleg im Kompass stehen: darum erscheint alles als offen.";
}
/* Aussagekraft: Haben weniger als 20 % der aktiven Schüler einen Ausbildungs-Beleg (Reaktivierungs-Belege zählen nicht, auch nicht deren Storno),
   erfasst die Fahrschule Zahlungen noch kaum im Kompass: jede Euro-Summe „offen“ wäre falsch. Dann keine Summe und kein Rot. */
const KONTO_BELEG_ANTEIL = 0.2;
function kontoAussage() {
  const akt = (S.schueler || []).filter(istAktiv), alle = kontoBelege(), nach = new Map(alle.map((b) => [b.id, b]));
  const zweck = (b) => { let q = b, i = 0; while (q && q.storno_von && nach.has(q.storno_von) && i++ < 3) q = nach.get(q.storno_von); return String((q && q.zweck) || "").trim().toLowerCase(); };
  const mit = new Set(alle.filter((b) => b.schueler_id && !KR.kontoIstReaktivierung(zweck(b))).map((b) => b.schueler_id));
  const n = akt.filter((x) => mit.has(x.id)).length;
  return { ok: !akt.length || n / akt.length >= KONTO_BELEG_ANTEIL, mit: n, akt: akt.length };
}
function kontoWenigBelege() { return !kontoAussage().ok; }
function kontoAussageText(a) { a = a || kontoAussage(); return "Noch nicht aussagekräftig: " + a.mit + " von " + a.akt + " Schülern " + (a.mit === 1 ? "hat" : "haben") + " einen Beleg"; }
function kontoUnsicher(s) { // kurze Sätze: bei so vielen Schülern ist die Zahl nicht ganz sicher
  const l = [];
  if (s.unvollstaendig) l.push(s.unvollstaendig + " ohne Preis");
  if (s.teilweise) l.push(s.teilweise + " nur " + DATEN_TAGE + " Tage gerechnet");
  if (s.angenommen) l.push(s.angenommen + " mit angenommenem Preis");
  return l.join(", ");
}
// Offener Betrag als kurzer Text („12.060 €“) für die Zahlenzeile am Handy, sonst "": noch nicht geladen, Fehler, zu wenige Belege oder nichts offen (nie „0 €“).
// bereich = Seite, die nach dem Laden der Belege neu gezeichnet wird. Gleiche Regeln wie die Kachel am PC.
function kontoKurz(bereich = "heute") {
  if (!kontoDa()) return "";
  kontoHolen(bereich);
  if (kontoBelegeStand() !== "da" || !kontoAussage().ok) return "";
  const cent = kontoGesamt().s.offenCent;
  return cent > 0 ? cent % 100 ? kontoEuro(cent) : euro(cent / 100) : ""; // Cent nur, wenn es welche gibt
}
function kontoKachel() {
  if (!kontoDa()) return "";
  kontoHolen("heute");
  const stand = kontoBelegeStand();
  const hinweis = kontoBelegText() + " Summe aller offenen Beträge in Euro: Leistungen minus Bezahlt, nur bei Schülern, die noch etwas schulden. Guthaben werden nicht abgezogen. Gerechnet wird mit den Terminen der letzten " + DATEN_TAGE + " Tage; die Schüler-Akte zählt den ganzen Verlauf. Das ist etwas anderes als „Zahlung offen“ (Schüler, bei denen das Büro eine Sperre eingetragen hat).";
  if (stand !== "da") return kontoKachelHTML({ id: "konto", href: "#konto", name: "Offene Beträge", wert: stand === "laedt" ? "…" : "–", text: stand === "laedt" ? "wird geladen" : stand === "fehlt" ? "Belege noch nicht eingerichtet" : stand === "keinefs" ? "keine Fahrschule gewählt" : "gerade nicht abrufbar", hinweis });
  const aus = kontoAussage();
  if (!aus.ok) return kontoKachelHTML({ id: "konto", href: "#konto", name: "Offene Beträge", wert: "–", text: kontoAussageText(aus), text2: kontoBelegText(), hinweis });
  const g = kontoGesamt().s, un = kontoUnsicher(g);
  return kontoKachelHTML({ id: "konto", href: "#konto", name: "Offene Beträge", wert: kontoEuro(g.offenCent), text: g.anzahl + " Schüler mit offenem Betrag", text2: un ? "Dabei: " + un : "", status: g.offenCent > 0 ? "offen" : "", hinweis });
}

/* ---------- Seite #konto (Unterseite von Zahlungen) ---------- */
function kontoAnsicht() { const a = fristenParam("ansicht"); return ["offen", "guthaben", "alle"].includes(a) ? a : "offen"; }
function renderKonto() {
  if (!kontoDa()) return `<p class="leer">Die Konten sehen nur Büro und Leitung.</p>`;
  kontoHolen("konto");
  const stand = kontoBelegeStand();
  const kopf = `<p class="kto-zurueck"><a href="#zahlungen" class="knopf klein">‹ Zahlungen</a></p>`;
  if (stand === "laedt") return kopf + `<p class="leer">Konten werden geladen …</p>`;
  if (stand === "keinefs") return kopf + `<div class="karte"><p class="leer">Es ist keine Fahrschule gewählt. Ohne sie gibt es keine Konten.</p></div>`;
  if (stand === "fehlt") return kopf + `<div class="karte"><p class="leer">Die Belege sind noch nicht eingerichtet. Sobald die Datenbank so weit ist, erscheinen die Konten hier.</p></div>`;
  if (stand === "fehler") return kopf + `<div class="karte"><p class="fl-warnung">Zahlungen gerade nicht abrufbar: ${esc(KONTO.fehler || "")}</p></div>`;
  const ans = kontoAnsicht(), aus = kontoAussage();
  const { alle, s } = kontoGesamt();
  const liste = alle.filter((e) => ans === "alle" || (ans === "offen" ? e.k.offenCent > 0 : e.k.status === "guthaben")).sort((a, b) => ans === "guthaben" ? a.k.offenCent - b.k.offenCent : b.k.offenCent - a.k.offenCent || (a.x.name || "").localeCompare(b.x.name || "", "de"));
  const tab = (id, t) => `<a class="tab" href="#konto?ansicht=${id}"${ans === id ? ' aria-current="page"' : ""}>${t}</a>`;
  const kacheln = `<div class="kz-reihe kto-reihe">
    ${kontoKachelHTML({ id: "kto-offen", name: "Offene Beträge", wert: kontoEuro(s.offenCent), text: s.anzahl + " Schüler", status: aus.ok ? (s.offenCent > 0 ? "offen" : "ausgeglichen") : "" })}
    ${kontoKachelHTML({ id: "kto-guthaben", name: "Guthaben", wert: kontoEuro(s.guthabenCent), text: kontoSchueler(s.guthabenAnzahl) + " zu viel bezahlt", status: aus.ok && s.guthabenCent > 0 ? "guthaben" : "" })}
    ${s.unvollstaendig ? kontoKachelHTML({ id: "kto-unvollst", name: "Ohne Preis", wert: String(s.unvollstaendig), text: "Leistungen ohne Preis in der Preisliste", status: "gelb", hinweis: "Bei diesen Konten fehlt ein Preis oder das Vertragsdatum. Die Leistung zählt nicht mit." }) : ""}
  </div>`;
  const marken = (e) => `${!istAktiv(e.x) ? ` <span class="marke-pill">Archiv</span>` : ""}${e.k.unvollstaendig ? ` <span class="marke-pill gelb" title="Für eine Leistung fehlt der Preis oder das Vertragsdatum">Preis fehlt</span>` : ""}${e.k.teilweise ? ` <span class="marke-pill" title="Der Vertrag ist älter als ${DATEN_TAGE} Tage; ältere Termine sind hier nicht gerechnet">nur ${DATEN_TAGE} Tage gerechnet</span>` : ""}${e.k.angenommen.length ? ` <span class="marke-pill gelb">Preis angenommen</span>` : ""}`;
  const zeilen = liste.map((e) => `<li><a class="kto-zeile" href="${akteLink(e.x.id, "konto")}"><span class="kto-name"><b>${esc(e.x.name || "Ohne Namen")}</b>${marken(e)}</span><span class="kto-zahl nur-breit">${esc(kontoEuro(e.k.leistungCent))}</span><span class="kto-zahl nur-breit">${esc(kontoEuro(e.k.bezahltCent))}</span><b class="kto-zahl kto-betrag">${e.k.status === "unklar" ? "–" : esc(kontoEuro(Math.abs(e.k.offenCent)))}</b></a></li>`).join("");
  const kopfZeile = `<li class="kto-zeile kto-kopfzeile" aria-hidden="true"><span class="kto-name">Schüler</span><span class="kto-zahl nur-breit">Leistungen</span><span class="kto-zahl nur-breit">Bezahlt</span><span class="kto-zahl">${ans === "guthaben" ? "Guthaben" : "Offen"}</span></li>`;
  return `${kopf}<div class="karte kto-seite">
    ${aus.ok ? "" : `<p class="kto-vorsicht" data-konto-vorsicht>${esc(kontoAussageText(aus))}. Die Summen sind nur ein Anhaltspunkt.</p>`}
    <p class="kto-vorsicht" data-konto-belegtext>${esc(kontoBelegText())}</p>
    ${kacheln}
    <div class="knopfreihe"><div class="tabs klein" role="tablist">${tab("offen", "Offen (" + s.anzahl + ")")}${tab("guthaben", "Guthaben (" + s.guthabenAnzahl + ")")}${tab("alle", "Alle (" + alle.length + ")")}</div></div>
    ${liste.length ? `<ul class="kto-konten">${kopfZeile}${zeilen}</ul>` : `<p class="leer">${ans === "offen" ? "Nichts offen. Sehr gut." : ans === "guthaben" ? "Niemand hat Guthaben." : "Noch keine Konten."}</p>`}
    <p class="leise klein">Gerechnet mit den Terminen der letzten ${DATEN_TAGE} Tage, den verkauften Paketen, der Preisliste und den Belegen. Die Schüler-Akte zählt den ganzen Verlauf und kann darum bei langen Ausbildungen mehr zeigen. Hier wird nichts geändert.</p>
  </div>`;
}
function bindeKonto() { /* nur Anzeige und Links */ }
