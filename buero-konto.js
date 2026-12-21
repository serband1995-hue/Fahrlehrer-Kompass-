/* Kompass Büro – Schülerkonto (Runde 2, Team 5, 21.12.2026)
   Je Schüler: Leistungen − Zahlungen = offen. NUR ANZEIGE: rechnet aus Daten, die das Büro schon lädt, und schreibt nichts.
   - Schüler-Akte › Reiter „Konto“ (kontoAkte, kontoBinde): Kacheln Leistungen / Bezahlt / Offen, Liste der Leistungen, Liste der Zahlungen.
   - Büro › Heute: Kachel „Offen gesamt“ (kontoKachel) → Seite #konto (Zahlungen › Konten): alle Schüler mit offenem Betrag.
   - Die Rechnung steht in kompass-rechnen.js (KR.kontoRechnen, KR.kontoSumme). Preise kommen aus der Preisliste (bkListenCent),
     Zahlungen sind die Belege (S.belege), Pakete die verkauften Pakete (S.verkauft). Nichts davon wird hier geändert.
   - Nur Büro, Leitung, Super-Admin (wie die Belege). Fehlt ein Preis, steht „Preis fehlt“ und das Konto gilt als unvollständig. */
"use strict";
const KONTO_EURO_SYMBOL = '<path d="M17 7.5A6 6 0 1 0 17 16.5"/><path d="M5 10.5h8M5 13.5h8"/>';
const KONTO_VOLL = {}; // Schüler → { stand: "laden" | "ok" | "fehler", voll, am }: ganzer Terminverlauf (ältere als DATEN_TAGE Tage)
let kontoBelegLaedt = false;

function kontoDa() {
  return typeof KR !== "undefined" && typeof KR.kontoRechnen === "function" && typeof belegDarf === "function" && belegDarf() && typeof bkListenCent === "function";
}
function kontoEuro(cent) { return typeof prEuro === "function" ? prEuro(cent) : (cent / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" }); }
// Preis in Cent für Art/Bezeichnung am Tag; undefined = nicht in der Preisliste, null = „entfällt“ (gleiche Suche wie beim Paket-Baukasten)
function kontoPreisFn(x) {
  const klasse = (typeof klasseVon === "function" && klasseVon(x)) || null;
  return (art, bez, datum) => bkListenCent({ art, bezeichnung: bez }, klasse, datum);
}
function kontoEingabe(x, termine, pruefDaten, belege, paket) {
  const d = new Date();
  return { heute: KR.todayISO(), jetztMin: d.getHours() * 60 + d.getMinutes(), vertragAm: x.vertrag_am || "", paket: paket || null, grundbetragPflicht: (S.preise || []).some((r) => r.art === "grundbetrag"), termine: termine || [], pruefDaten: pruefDaten || [], belege: belege || [], preis: kontoPreisFn(x) };
}
// Ein Schüler mit allem, was wir haben (voll = ganzer Verlauf aus bkVerlaufLaden, sonst nur die geladenen Termine)
function kontoFuer(x, voll) {
  const t = bkVerbrauchTermine(x, voll || null);
  return KR.kontoRechnen(kontoEingabe(x, t.termine, t.pruefDaten, (S.belege || []).filter((b) => b.schueler_id === x.id), bkAktivesPaket(x.id)));
}
// Alle Schüler auf einmal (Termine, Belege und Prüfungen einmal gruppiert, nicht je Schüler neu durchsucht)
function kontoAlle() {
  const gr = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  const termine = new Map(), pruef = new Map(), belege = new Map(), pakete = new Map();
  for (const t of S.termine || []) if (t.schueler_id && !t.geloescht) gr(termine, t.schueler_id, bkTerminFuerZaehler(t));
  if (typeof pruefErgebnisse === "function") for (const e of pruefErgebnisse("praxis")) if (e.schueler_id) gr(pruef, e.schueler_id, e.datum);
  for (const b of S.belege || []) if (b.schueler_id) gr(belege, b.schueler_id, b);
  for (const p of S.verkauft || []) if (!p.storniert_am && !pakete.has(p.schueler_id)) pakete.set(p.schueler_id, p);
  return (S.schueler || []).map((x) => ({ x, k: KR.kontoRechnen(kontoEingabe(x, termine.get(x.id), pruef.get(x.id), belege.get(x.id), pakete.get(x.id))) }))
    .filter((e) => e.k.status !== "leer");
}
// Belege laden (nur lesen), frisch halten wie die Belege-Seite (höchstens 1 Minute alt), danach die Seite neu zeichnen; kein Fehler löst eine Schleife aus
function kontoBelegeHolen(bereich) {
  if (typeof belegeLaden !== "function" || typeof belegDarf !== "function" || !belegDarf() || kontoBelegLaedt) return;
  const frisch = S.belege && S.belegeFs === S.fsId;
  if (frisch && Date.now() - (S.belegeAm || 0) < 60000) return;
  if (S.belegeFehlt || (S.belegeFehler && Date.now() - (S.belegeFehlerAm || 0) < 30000)) return;
  kontoBelegLaedt = true;
  belegeLaden(!!frisch).finally(() => { kontoBelegLaedt = false; if (document.body.dataset.bereich === bereich && !document.querySelector("dialog[open]")) zeichne(); });
}
function kontoBelegeStand() { // "da" | "laedt" | "fehlt" | "fehler"
  if (S.belegeFehlt) return "fehlt";
  if (S.belege && S.belegeFs === S.fsId) return "da";
  return S.belegeFehler ? "fehler" : "laedt";
}
function kontoVollHolen(sid) {
  const v = KONTO_VOLL[sid];
  if (v && (v.stand !== "fehler" || Date.now() - v.am < 30000)) return v;
  if (typeof bkVerlaufLaden !== "function") return { stand: "fehler", am: Date.now() };
  KONTO_VOLL[sid] = { stand: "laden", am: Date.now() };
  bkVerlaufLaden(sid).then((r) => {
    KONTO_VOLL[sid] = { stand: r ? "ok" : "fehler", voll: r, am: Date.now() };
    if (document.body.dataset.bereich === "akte" && akteId() === sid && !document.querySelector("dialog[open]")) zeichne();
  });
  return KONTO_VOLL[sid];
}

/* ---------- Kacheln ---------- */
function kontoKachelHTML(o) {
  return bdKachel({ id: o.id, href: o.href, name: o.name, wert: o.wert, symbol: o.symbol, wandel: o.text ? `<span class="wandel gleich"><span class="wandel-text">${esc(o.text)}</span></span>` : "", hinweis: o.hinweis })
    .replace('class="kz-kachel"', `class="kz-kachel kto-kachel${o.status ? " kto-" + o.status : ""}"`);
}

/* ---------- Schüler-Akte › Konto ---------- */
function kontoLeistungenHTML(k) {
  if (!k.leistungen.length) return `<p class="leise">Noch keine Leistung. Ohne Paket zählen Grundbetrag, abgehakte Fahrstunden, Sonderfahrten und Prüfungen nach der Preisliste.</p>`;
  const zeilen = k.leistungen.map((z) => `<tr><td>${esc(datumDE(z.datum))}</td><td>${esc(z.text)}${z.detail ? `<div class="leise klein">${esc(z.detail)}</div>` : ""}</td><td class="r">${z.menge !== 1 ? esc(String(z.menge).replace(".", ",")) : ""}</td><td class="r">${z.fehlt ? `<span class="marke-pill gelb">Preis fehlt</span>` : z.entfaellt ? `<span class="leise">entfällt</span>` : esc(kontoEuro(z.cent))}</td></tr>`).join("");
  return `<div class="tabellen-kasten"><table class="tabelle akte-tab kto-tab"><thead><tr><th>Datum</th><th>Leistung</th><th class="r">Anzahl</th><th class="r">Betrag</th></tr></thead><tbody>${zeilen}</tbody><tfoot><tr><td colspan="3"><b>Leistungen zusammen</b></td><td class="r"><b>${esc(kontoEuro(k.leistungCent))}</b></td></tr></tfoot></table></div>`;
}
function kontoZahlungenHTML(k) {
  if (!k.zahlungen.length) return `<p class="leise">Noch keine Zahlung. Zahlungen sind die Belege dieses Schülers.</p>`;
  const zeilen = k.zahlungen.map((z) => `<tr><td>${z.nummer != null ? esc(String(z.nummer)) : ""}</td><td>${esc(datumDE(z.datum))}</td><td>${esc(z.text)}${z.storno ? ` <span class="marke-pill rot">Storno</span>` : ""}${z.reakt ? ` <span class="marke-pill">zählt hier nicht</span>` : ""}</td><td class="r${z.cent < 0 ? " minus" : ""}">${esc(kontoEuro(z.cent))}</td></tr>`).join("");
  return `<div class="tabellen-kasten"><table class="tabelle akte-tab kto-tab"><thead><tr><th>Nr.</th><th>Datum</th><th>Wofür</th><th class="r">Betrag</th></tr></thead><tbody>${zeilen}</tbody><tfoot><tr><td colspan="3"><b>Bezahlt zusammen</b></td><td class="r"><b>${esc(kontoEuro(k.bezahltCent))}</b></td></tr></tfoot></table></div>`;
}
function kontoAkte(x) {
  if (!kontoDa()) return `<div class="karte"><p class="leer">Das Konto sehen nur Büro und Leitung.</p></div>`;
  kontoBelegeHolen("akte");
  const stand = kontoBelegeStand(), v = kontoVollHolen(x.id);
  const preisNull = S.preise === null;
  const k = kontoFuer(x, v.stand === "ok" ? v.voll : null);
  const hinweise = [];
  if (!istAktiv(x)) hinweise.push(`Der Schüler ist im Archiv (seit ${datumDE(x.inaktiv_seit)}). Das Konto bleibt sichtbar, damit nichts Offenes verloren geht.`);
  if (stand === "laedt") hinweise.push("Die Zahlungen werden geladen …");
  if (stand === "fehlt") hinweise.push("Die Belege sind noch nicht eingerichtet. Ohne sie kennt das Konto keine Zahlungen: die Zahl „Offen“ stimmt dann nicht.");
  if (stand === "fehler") hinweise.push("Die Zahlungen konnten gerade nicht geladen werden. Die Zahl „Offen“ stimmt darum nicht. Bitte die Seite später noch einmal öffnen.");
  if (v.stand === "laden") hinweise.push("Ältere Termine werden noch geladen …");
  if (v.stand === "fehler") hinweise.push("Ältere Termine fehlen: bei langen Ausbildungen können Fahrstunden fehlen und „Offen“ ist dann zu niedrig. Bitte die Akte später noch einmal öffnen.");
  if (preisNull && !k.hatPaket) hinweise.push("Die Preisliste ist noch nicht eingerichtet. Ohne Preise kann nichts gerechnet werden.");
  if (k.unvollstaendig && !preisNull) hinweise.push("Für " + k.fehlt.length + " Leistung" + (k.fehlt.length === 1 ? "" : "en") + " steht kein Preis in der Preisliste (" + [...new Set(k.fehlt)].join(", ") + "). Sie zählen noch nicht mit: „Offen“ kann zu niedrig sein.");
  for (const h of k.hinweise) hinweise.push(h);
  if (k.reaktCent) hinweise.push("Reaktivierung: " + kontoEuro(k.reaktCent) + " bezahlt. Sie ist eine eigene Leistung und steht nicht in dieser Rechnung.");
  const zahlenDa = stand === "da";
  const offenText = !zahlenDa ? "–" : kontoEuro(Math.abs(k.offenCent));
  const offenName = zahlenDa && k.offenCent < 0 ? "Guthaben" : "Offen";
  const offenUnter = !zahlenDa ? "" : k.status === "offen" ? "noch zu zahlen" : k.status === "guthaben" ? "zu viel bezahlt" : k.status === "ausgeglichen" ? "alles bezahlt" : "";
  const kacheln = `<div class="kz-reihe kto-reihe" data-konto-kacheln>
    ${kontoKachelHTML({ id: "kto-leistung", name: "Leistungen", wert: kontoEuro(k.leistungCent), symbol: KONTO_EURO_SYMBOL, text: k.leistungen.length + (k.leistungen.length === 1 ? " Posten" : " Posten") + (k.unvollstaendig ? ", Preis fehlt" : "") })}
    ${kontoKachelHTML({ id: "kto-bezahlt", name: "Bezahlt", wert: zahlenDa ? kontoEuro(k.bezahltCent) : "–", symbol: KONTO_EURO_SYMBOL, text: zahlenDa ? k.zahlungen.filter((z) => !z.reakt).length + " Beleg" + (k.zahlungen.filter((z) => !z.reakt).length === 1 ? "" : "e") : "" })}
    ${kontoKachelHTML({ id: "kto-offen", name: offenName, wert: offenText, symbol: KONTO_EURO_SYMBOL, text: offenUnter, status: zahlenDa ? k.status : "", hinweis: "Offen = Leistungen minus Bezahlt. Ist mehr bezahlt als geleistet, steht hier „Guthaben“." })}
  </div>`;
  const kopf = `<div class="karte-kopf"><h3>Konto</h3>${typeof belegDialog === "function" ? `<button type="button" class="knopf" data-akte-beleg>Beleg erstellen</button>` : ""}</div>`;
  return `<div class="akte-spalte kto-akte" data-konto-sid="${esc(x.id)}">
    ${kacheln}
    ${hinweise.length ? `<div class="karte kto-hinweise" data-konto-hinweise>${hinweise.map((h) => `<p class="leise klein">${esc(h)}</p>`).join("")}</div>` : ""}
    <div class="kto-zwei">
      <section class="karte akte-karte"><div class="karte-kopf"><h3>Leistungen</h3></div>${kontoLeistungenHTML(k)}</section>
      <section class="karte akte-karte">${kopf.replace("<h3>Konto</h3>", "<h3>Zahlungen</h3>")}${zahlenDa ? kontoZahlungenHTML(k) : `<p class="leise">${stand === "laedt" ? "Wird geladen …" : "Gerade nicht verfügbar."}</p>`}</section>
    </div>
    <p class="leise klein">Gerechnet wird nur aus dem, was schon im Kompass steht: verkauftes Paket oder Preisliste, abgehakte Fahrstunden und die Belege. Hier wird nichts geändert.</p>
  </div>`;
}
function kontoBinde(ziel, x) { /* nur Anzeige: die Knöpfe („Beleg erstellen“) bindet bindeAkte über data-akte-beleg */ }

/* ---------- Büro › Heute: Kachel „Offen gesamt“ ---------- */
function kontoGesamt() {
  const alle = kontoAlle(), s = KR.kontoSumme(alle.map((e) => e.k));
  s.archiv = alle.filter((e) => e.k.offenCent > 0 && !istAktiv(e.x)).length;
  return { alle, s };
}
function kontoKachel() {
  if (!kontoDa()) return "";
  kontoBelegeHolen("heute");
  const stand = kontoBelegeStand();
  const hinweis = "Summe aller offenen Beträge: Leistungen minus Bezahlt, nur bei Schülern, die noch etwas schulden. Guthaben werden nicht abgezogen. Gerechnet wird mit den Terminen der letzten 400 Tage; die Schüler-Akte zählt den ganzen Verlauf. Das ist etwas anderes als „Zahlung offen“ (Schüler, bei denen das Büro eine Sperre eingetragen hat).";
  if (stand !== "da") return kontoKachelHTML({ id: "konto", href: "#konto", name: "Offen gesamt", wert: stand === "laedt" ? "…" : "–", symbol: KONTO_EURO_SYMBOL, text: stand === "laedt" ? "wird geladen" : stand === "fehlt" ? "Belege noch nicht eingerichtet" : "gerade nicht abrufbar", hinweis });
  const g = kontoGesamt().s;
  const text = g.anzahl + (g.anzahl === 1 ? " Schüler" : " Schüler") + " mit offenem Betrag" + (g.unvollstaendig ? ", bei " + g.unvollstaendig + " fehlt ein Preis" : "");
  return kontoKachelHTML({ id: "konto", href: "#konto", name: "Offen gesamt", wert: kontoEuro(g.offenCent), symbol: KONTO_EURO_SYMBOL, text, hinweis });
}

/* ---------- Seite #konto (Zahlungen › Konten) ---------- */
function kontoAnsicht() { const a = fristenParam("ansicht"); return ["offen", "guthaben", "alle"].includes(a) ? a : "offen"; }
function renderKonto() {
  if (!kontoDa()) return `<p class="leer">Die Konten sehen nur Büro und Leitung.</p>`;
  kontoBelegeHolen("konto");
  const stand = kontoBelegeStand();
  if (stand === "laedt") return `<p class="leer">Konten werden geladen …</p>`;
  if (stand === "fehlt") return `<div class="karte"><p class="leer">Die Belege sind noch nicht eingerichtet. Sobald die Datenbank so weit ist, erscheinen die Konten hier.</p></div>`;
  if (stand === "fehler") return `<div class="karte"><p class="fl-warnung">Zahlungen gerade nicht abrufbar: ${esc(S.belegeFehler || "")}</p></div>`;
  const ans = kontoAnsicht();
  const { alle, s } = kontoGesamt();
  const liste = alle.filter((e) => ans === "alle" || (ans === "offen" ? e.k.offenCent > 0 : e.k.offenCent < 0)).sort((a, b) => ans === "guthaben" ? a.k.offenCent - b.k.offenCent : b.k.offenCent - a.k.offenCent || (a.x.name || "").localeCompare(b.x.name || "", "de"));
  const tab = (id, t) => `<a class="tab" href="#konto?ansicht=${id}"${ans === id ? ' aria-current="page"' : ""}>${t}</a>`;
  const kacheln = `<div class="kz-reihe kto-reihe">
    ${kontoKachelHTML({ id: "kto-offen", name: "Offen gesamt", wert: kontoEuro(s.offenCent), symbol: KONTO_EURO_SYMBOL, text: s.anzahl + " Schüler", status: s.offenCent > 0 ? "offen" : "ausgeglichen" })}
    ${kontoKachelHTML({ id: "kto-guthaben", name: "Guthaben", wert: kontoEuro(s.guthabenCent), symbol: KONTO_EURO_SYMBOL, text: s.guthabenAnzahl + " Schüler haben zu viel bezahlt" })}
    ${kontoKachelHTML({ id: "kto-unvollst", name: "Preis fehlt", wert: String(s.unvollstaendig), symbol: KONTO_EURO_SYMBOL, text: "Konten, die noch nicht ganz stimmen" })}
  </div>`;
  const zeilen = liste.map((e) => `<tr><td><a href="${akteLink(e.x.id, "konto")}"><b>${esc(e.x.name || "Ohne Namen")}</b></a>${!istAktiv(e.x) ? ` <span class="marke-pill">Archiv</span>` : ""}${e.k.unvollstaendig ? ` <span class="marke-pill gelb" title="Für eine Leistung fehlt der Preis">Preis fehlt</span>` : ""}</td><td class="r nur-breit">${esc(kontoEuro(e.k.leistungCent))}</td><td class="r nur-breit">${esc(kontoEuro(e.k.bezahltCent))}</td><td class="r"><b>${esc(kontoEuro(Math.abs(e.k.offenCent)))}</b></td></tr>`).join("");
  return `${zahlungsReiter("konto")}<div class="karte kto-seite">
    ${kacheln}
    <div class="knopfreihe"><div class="tabs klein" role="tablist">${tab("offen", "Offen (" + s.anzahl + ")")}${tab("guthaben", "Guthaben (" + s.guthabenAnzahl + ")")}${tab("alle", "Alle (" + alle.length + ")")}</div></div>
    ${liste.length ? `<div class="tabellen-kasten"><table class="tabelle akte-tab kto-tab"><thead><tr><th>Schüler</th><th class="r nur-breit">Leistungen</th><th class="r nur-breit">Bezahlt</th><th class="r">${ans === "guthaben" ? "Guthaben" : "Offen"}</th></tr></thead><tbody>${zeilen}</tbody></table></div>` : `<p class="leer">${ans === "offen" ? "Nichts offen. Sehr gut." : ans === "guthaben" ? "Niemand hat Guthaben." : "Noch keine Konten."}</p>`}
    <p class="leise klein">Gerechnet mit den Terminen der letzten 400 Tage, den verkauften Paketen, der Preisliste und den Belegen. Die Schüler-Akte zählt den ganzen Verlauf und kann darum bei langen Ausbildungen mehr zeigen. Hier wird nichts geändert.</p>
  </div>`;
}
function bindeKonto() { /* nur Anzeige und Links */ }
