/* Kompass Büro – Handy-Ansicht „Posteingang“ (bis 900 px Breite, 25.12.2026)
   Leiste unten, „Heute“ als Eingang, Gespräch zu einer Aufgabe, Schülerliste, Kalender, „Mehr“ als Seite. Aussehen: buero-handy.css.
   Lädt vor buero.js und tut beim Laden nichts. Erst buero.js schaltet mit BHandy.start() um (Klasse „h-an“ am <html>).
   Fehlt diese Datei oder die passende buero-handy.css (alter Zwischenspeicher), bleibt am Handy das alte Aufklapp-Menü.
   Hier wird nichts gerechnet und nichts gespeichert: Zahlen, Warnungen, Aufgaben und Fenster kommen aus den vorhandenen Funktionen.
   Alle Texte aus Daten laufen durch esc(). */
"use strict";
window.BHandy = (() => {
  const JE_GRUPPE = 8; // so viele Zeilen je Gruppe, der Rest unter „Alle N zeigen“
  const FILTER = [["alles", "Alles"], ["eilig", "Eilig"], ["aufgaben", "Aufgaben"], ["termine", "Termine"]];
  const FAELLT_AUS = ["abgesagt", "abgebrochen", "nicht erschienen"];
  const OHNE_ENDE_MIN = 45; // Termin ohne Ende-Zeit: gilt 45 Minuten lang als laufend, eine Uhrzeit wird dafür nie angezeigt
  const sym = (inhalt) => `<svg class="h-sym" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inhalt}</svg>`;
  const SYM = {
    eingang: sym('<path d="M3 13l3-8h12l3 8v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 13h5l1.5 3h5L16 13h5"/>'),
    leute: sym('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M16 4.8a3.500 3.500 0 0 1 0 6.400M18 14.5c2 .8 3.200 2.600 3.500 5.500"/>'),
    kalender: sym('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.500 10h17M8 2.800v4M16 2.800v4"/>'),
    plus: sym('<path d="M12 5v14M5 12h14"/>'),
    mehr: sym('<path d="M4 7h16M4 12h16M4 17h16"/>'),
    suche: sym('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.500 4.500"/>'),
    haken: sym('<path d="M5 12.500l4.500 4.500L19 7.500"/>'),
    holen: sym('<path d="M8 5L4 9l4 4M4 9h10.500a5 5 0 0 1 0 10H9"/>'),
    filter: sym('<path d="M4 6h16M7 12h10M10 18h4"/>'),
    blatt: sym('<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M8 8.500h8M8 12h8M8 15.500h5"/>'),
    zurueck: sym('<path d="M14.500 5.500L8 12l6.500 6.500"/>'), weiter: sym('<path d="M9.500 5.500L16 12l-6.500 6.500"/>'),
    mehrdazu: sym('<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.900"/><circle cx="12" cy="12" r="1.900"/><circle cx="19" cy="12" r="1.900"/></g>'),
    telefon: sym('<path d="M6.500 3.500h3l1.500 4-2 1.500a12 12 0 0 0 6 6l1.500-2 4 1.500v3a2 2 0 0 1-2 2A15.500 15.500 0 0 1 4.500 5.500a2 2 0 0 1 2-2z"/>'),
  };
  let leiste = null, lupe = null, handy = false, druckt = false, druckFest = false, zumSuchen = false, tippDavor = null, neuesBild = 0, warte = 0, anTag = "", P = null, ortSeite = null, ortGlocke = null, pcInstall = "", schuelerCss = false, kalenderCss = false, khFilter = null, autosWarten = { stand: null, ab: 0 };

  /* ---------- Umschalten Handy / PC ---------- */
  function start() {
    const html = document.documentElement;
    if (getComputedStyle(html).getPropertyValue("--h-da").trim() !== "1") return; // buero-handy.css fehlt oder ist alt
    schuelerCss = getComputedStyle(html).getPropertyValue("--h-schueler").trim() === "1";
    // Kalender: nur, wenn auch buero.js neu genug ist. Sonst steht dort weiter die gewohnte Seite, mit allen Knöpfen im Kopf
    kalenderCss = getComputedStyle(html).getPropertyValue("--h-kalender").trim() === "1" && typeof kHandy === "function" && typeof kTerminInfo === "function";
    html.classList.add("h-an");
    pcInstall = $("installieren").textContent;
    ortSeite = document.querySelector("#app > .seite"); ortGlocke = $("glocke").parentElement;
    bauen(); platz();
    window.addEventListener("click", doppeltipp, true);
    document.addEventListener("close", bildWechsel, true); // ein Fenster ging zu
    window.matchMedia("screen and (max-width:900px)").addEventListener("change", wechsel);
    gerollt = { w: innerWidth, y: 0, m: null }; // auch gedreht, ohne je gerollt zu haben: Der Kalender muss die neue Breite füllen
    window.addEventListener("scroll", () => { gerollt = { w: innerWidth, y: window.scrollY, m: khMinuteOben() }; }, { passive: true });
    window.addEventListener("resize", stelleHalten);
    // Zwischen beforeprint und afterprint zählt die Meldung von matchMedia nicht: Manche Druckwege melden dazwischen kurz „kein Druck“, dann käme die Handy-Ansicht
    // zurück, ehe die Blätter gezählt sind, und späte Termine fehlten auf dem Papier. Kommt nie ein afterprint, heilt der nächste Tipp
    window.addEventListener("beforeprint", () => { druckFest = true; drucken(true); });
    const druckAus = () => { druckFest = false; drucken(false); };
    window.addEventListener("afterprint", () => { druckAus(); setTimeout(wechsel, 0); });
    window.matchMedia("print").addEventListener("change", (e) => { if (!druckFest) drucken(e.matches); });
    window.addEventListener("pointerdown", () => { if (druckFest && !window.matchMedia("print").matches) druckAus(); }, true);
    window.addEventListener("hashchange", () => { // läuft nach dem Zeichnen in buero.js
      const s = zumSuchen && $("sSuche"); zumSuchen = false;
      if (s) s.focus({ preventScroll: true });
    });
    // Zurück auf der Seite (anderer Tab, Bildschirm war aus): Uhrzeiten der Fahrlehrer stimmen wieder
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && istHandy() && S.geladenAm && document.body.dataset.bereich === "heute" && !document.querySelector("dialog[open]")) zeichne();
      if (!document.hidden) khUhr();
    });
  }
  // Doppeltipp: Hat der erste Tipp das Bild gewechselt (Gespräch auf oder zu, Zeile weg, andere Seite), träfe der zweite etwas ganz anderes,
  // zum Beispiel „Aufgabe löschen“, den nächsten Haken oder die Leiste. Er zählt dann nicht. Derselbe Knopf darf schnell wieder (Blättern, Zurück).
  // Gemessen wird auch ab dem Bildwechsel (langsames Netz) und nie ab einem gesperrten Tipp: Zügiges Abhaken an derselben Stelle geht weiter.
  // Liegt das PIN-Fenster darüber, zählt ein Bildwechsel dahinter nicht: Sonst ginge die erste Ziffer verloren, die unter dem eben getippten Namen liegt.
  const bildWechsel = () => { neuesBild = new Event("x").timeStamp; }; // dieselbe Uhr wie die Tipps
  function doppeltipp(e) {
    if (!e.isTrusted || !e.detail || !istHandy()) return; // Tastatur und Vorlese-Programme bleiben frei
    const ziel = e.target.closest("a,button,summary") || e.target, d = tippDavor;
    const bild = [[...document.querySelectorAll("dialog[open]")].pop(), document.body.dataset.bereich, $("wer").hidden, kh.wechsel];
    if (d && ziel !== d.ziel && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 30) {
      const seit = e.timeStamp - d.zeit;
      if ((seit < 500 && bild.some((x, i) => x !== d.bild[i])) || ($("wer").hidden && neuesBild >= d.zeit && e.timeStamp - neuesBild < 250 && seit < 4000)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    }
    tippDavor = { ziel, bild, zeit: e.timeStamp, x: e.clientX, y: e.clientY };
  }
  function bauen() {
    leiste = document.createElement("nav");
    leiste.className = "h-leiste"; leiste.setAttribute("aria-label", "Hauptbereiche");
    const punkt = (id, bild, text) => `<a href="#${id}" data-hpunkt="${id}"><span class="h-bild" aria-hidden="true">${bild}<span class="h-zahl" hidden></span></span><span>${text}</span><span class="h-vorlesen"></span></a>`;
    leiste.innerHTML = punkt("heute", SYM.eingang, "Heute") + punkt("schueler", SYM.leute, "Schüler")
      + `<button type="button" data-hneu><span class="h-bild">${SYM.plus}</span><span data-hneutext>Aufgabe</span></button>`
      + punkt("kalender", SYM.kalender, "Kalender") + punkt("mehr", SYM.mehr, "Mehr");
    leiste.addEventListener("click", (e) => {
      if (e.target.closest("[data-hneu]")) { neu(); return; }
      const a = e.target.closest("[data-hpunkt]"), b = document.body.dataset.bereich;
      if (!a) return;
      // schon auf dieser Seite: nach oben, bei „Heute“ auch der Filter zurück auf „Alles“ (keine neue Seite im Verlauf)
      if (a.dataset.hpunkt === b && ["heute", "mehr"].includes(b)) {
        e.preventDefault();
        if (b === "heute" && filter() !== "alles") filtern("alles");
        window.scrollTo(0, 0);
      } else if (b === "schueler" && a.dataset.hpunkt === b && schuelerSeite()) { e.preventDefault(); slSetzen(SL_LEER); window.scrollTo(0, 0); }
      else if (b === "kalender" && a.dataset.hpunkt === b && kalenderSeite()) { e.preventDefault(); khHeute(); }
      else if (a.getAttribute("href") === location.hash) window.scrollTo(0, 0);
    });
    lupe = document.createElement("a");
    lupe.className = "knopf klein kopf-ik h-suche"; lupe.href = "#schueler"; lupe.setAttribute("aria-label", "Schüler suchen");
    lupe.innerHTML = SYM.suche;
    lupe.addEventListener("click", () => { zumSuchen = true; });
    if (kalenderCss && window.Filterleiste) {
      khFilter = Object.assign(document.createElement("button"), { type: "button", className: "h-filterknopf kh-filterknopf", id: "kFilterKnopf", hidden: true });
      khFilter.setAttribute("aria-haspopup", "dialog"); khFilter.setAttribute("aria-expanded", "false");
      khFilter.innerHTML = SYM.filter + '<span class="h-zahl" hidden></span>';
      khFilter.addEventListener("click", khFiltern);
      if (window.ResizeObserver) new ResizeObserver(khTitelPassen).observe($("titel"));
    }
  }
  // Zwei vorhandene Teile wechseln den Platz (ihre Klick-Funktionen bleiben dran), Leiste und Lupe gibt es nur am Handy
  function platz() {
    const an = istHandy();
    if (an === handy) return false;
    handy = an; document.documentElement.classList.toggle("h-kalender", an && kalenderCss); // am PC steht die Klasse nie da
    const app = $("app"), rechts = document.querySelector(".kopf-rechts"), wer = document.querySelector(".wer-kopf");
    if (an) { rechts.prepend(lupe); if (khFilter) lupe.after(khFilter); rechts.append($("glocke")); app.append(ortSeite, leiste); }
    else {
      lupe.remove(); if (khFilter) khFilter.remove(); leiste.remove(); $("titel").style.fontSize = ""; ortGlocke.append($("glocke")); app.prepend(ortSeite);
      $("status").removeAttribute("data-tag"); if (wer) wer.removeAttribute("data-kurz");
      ortSeite.querySelectorAll(".h-zusatz").forEach((x) => x.remove());
    }
    $("installieren").textContent = an ? "Als App auf dem Handy installieren" : pcInstall;
    return true;
  }
  // Drehen: Der Browser hält fest, was ganz oben steht. Das ist die klebende Suche, quer sitzt sie am Seitenanfang, die Stelle wäre weg.
  // „resize“ kommt vor dem Rollen, die Meldung für wechsel() erst danach
  let gerollt = null;
  function stelleHalten() {
    if (gerollt && gerollt.w !== innerWidth && document.body.dataset.bereich === "kalender" && kalenderCss) { // Kalender: dieselbe Uhrzeit bleibt oben. Wechselt dabei die Ansicht (900 px), macht wechsel() weiter
      khHalt = { m: gerollt.m, y: gerollt.y }; gerollt.w = innerWidth;
      if (handy && istHandy() && kalenderSeite()) { khMalen(); khZuMinute(khHalt); }
    }
    if (gerollt && gerollt.w !== innerWidth && istHandy() && schuelerSeite()) { window.scrollTo(0, gerollt.y); gerollt.w = innerWidth; }
  } // Breite merken: Steht die Seite schon richtig, kommt kein „scroll“
  // Drehen oder Fenster ziehen: Seiten mit Eingaben werden nie neu gezeichnet. Ausnahme: die Übersicht der Akte, dort hängen Knöpfe an der
  // Breite. Angefangener Text bleibt auch da stehen (akteEntwurfOffen in zeichne()), bei offenem Fenster ändert sich nichts
  function wechsel() {
    if (druckt || window.matchMedia("print").matches || !platz() || $("app").hidden) return;
    menueOffen(false); if (!document.querySelector(".fl-blatt[open]")) undoPlatzieren(); // im Filter-Blatt deckte der Hinweis alles zu und ginge mit ihm weg
    const b = document.body.dataset.bereich, suchfeld = { schueler: "sSuche", kalender: "kSuche" }[b], cursor = suchfeld && document.activeElement && document.activeElement === $(suchfeld) ? $(suchfeld).selectionStart : null;
    if (b === "kalender") khSucheJetzt();
    if (b === "schueler" && schuelerSeite()) slAdresse(); // Schülerliste: Suche und Filter stehen in der Adresse, beim Neuzeichnen geht nichts verloren
    if (S.geladenAm && (["heute", "mehr", "zahlen"].includes(b) || (b === "schueler" && schuelerDa()) || (b === "kalender" && kalenderCss) || (b === "akte" && document.querySelector("#ansicht .akte-zahl-knoepfe") && !document.querySelector("dialog[open]")))) zeichne(); else zeichneNav();
    const st = b === "akte" && document.querySelector("#ansicht .akte-status"), x = st && schuelerVon(akteId()); if (x) st.outerHTML = akteStatus(x); // der Hinweis im Kopf steht nur am Handy, auch in den anderen Reitern
    if (cursor != null && $(suchfeld)) { const su = $(suchfeld); su.focus({ preventScroll: true }); su.setSelectionRange(cursor, cursor); }
    if (b === "kalender" && khHalt) { khZuMinute(khHalt); khHalt = null; }
  }

  /* ---------- Leiste, Kopf, „Mehr“ ---------- */
  function neu() { // Plus: je nach Seite Schüler, Termin oder Aufgabe
    if (document.querySelector("dialog[open]")) return;
    if (!S.geladenAm) { toast(S.ladeFehlerGemeldet ? "Keine Verbindung. Bitte erst neu laden." : "Einen Moment, die Daten werden noch geladen."); return; }
    const b = document.body.dataset.bereich;
    if (b === "schueler") schuelerDialog(null);
    else if (b === "kalender") terminDialog(null, kNeuTerminVorgabe());
    else aufgabeDialog(b === "akte" ? { schueler_id: akteId() } : undefined);
  }
  function setzeZahl(id, n, was) {
    const a = leiste.querySelector(`[data-hpunkt="${id}"]`), z = a.querySelector(".h-zahl");
    z.textContent = n > 99 ? "99+" : n ? String(n) : ""; z.hidden = !n;
    a.querySelector(".h-vorlesen").textContent = n ? `, ${n} ${was}` : "";
  }
  function nav(aktivId) { // am Ende von zeichneNav()
    if (!istHandy()) return;
    P = S.geladenAm ? posten() : null;
    const aktiv = ["heute", "schueler", "kalender"].includes(aktivId) ? aktivId : "mehr", b = document.body.dataset.bereich;
    leiste.querySelectorAll("[data-hpunkt]").forEach((a) => { if (a.dataset.hpunkt === aktiv) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    setzeZahl("heute", P ? P.rot.length : 0, "überfällig oder dringend");
    setzeZahl("schueler", P ? Number(BEREICHE.find((x) => x.id === "schueler").zahl()) || 0 : 0, "ohne Fahrlehrer");
    const text = b === "schueler" ? ["Neu", "Neuer Schüler"] : b === "kalender" ? ["Termin", "Neuer Termin"] : ["Aufgabe", "Neue Aufgabe"];
    leiste.querySelector("[data-hneutext]").textContent = text[0];
    leiste.querySelector("[data-hneu]").setAttribute("aria-label", text[1]);
    lupe.hidden = !["heute", "mehr"].includes(b); // hier und nicht in kopf(): läuft auch nach dem Drehen
    if (b === "mehr") mehrZusatz();
  }
  function kopf(b) { // am Anfang jeder Seite, nach nav()
    if (!istHandy()) return;
    if (b.id === "aufgaben") queueMicrotask(bildWechsel); // auch dort rückt nach dem Erledigen die nächste Zeile nach. Gemessen wird, wenn die Liste fertig dasteht, nicht davor
    if (b.id === "heute" && S.geladenAm) nachsehen();
    const st = $("status");
    khKopf(b);
    if (b.id === "kalender" && kalenderDa()) return;
    if (b.id === "heute") st.dataset.tag = new Date().toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" }) + ","; else st.removeAttribute("data-tag");
    if (b.id === "heute" && P) {
      const n = P.rot.length + P.gelb.length + P.ohne.length;
      $("titel").textContent = n ? `Noch ${n} offen` : sicher() ? "Alles erledigt" : "Heute";
    }
  }
  // Stand ist frisch und vollständig? Nur dann darf „Alles erledigt“ dastehen
  function sicher() { return !luecke() && !laedtNoch(); }
  const anStand = () => window.BAnmeldung && BAnmeldung.sichtbar() && BAnmeldung._stand ? BAnmeldung._stand : null; // null = gibt es hier nicht
  function luecke() { const an = anStand(); return !!(S.ladeFehlerGemeldet || S.aufgabenFehler || S.notizenFehler || (S.gekappt || []).length || (an && (an.fehler || (an.laeuft && Date.now() - an.am > 30000))) || autosHaengen()); } // nach 30 Sekunden ohne Antwort nicht mehr „wird geladen“
  // Autofristen: FP merkt sich keinen Beginn. Es zählt der Stand der Büro-Daten, bei dem sie zum ersten Mal fehlten (das Nachladen alle 2 Minuten fängt nicht neu an)
  const autosFehlen = () => { const fp = typeof fpDa === "function" && fpDa() ? FP.stand() : null; return fp && !fp.geladen && !fp.fehlt && !fp.fehler ? fp : null; }; // ein Fehler der Autos ist eine eigene Zeile
  function autosHaengen() {
    const fp = autosFehlen(); if (!fp || !S.geladenAm) return false;
    if (autosWarten.stand !== fp) autosWarten = { stand: fp, ab: S.geladenAm.getTime() };
    return Date.now() - autosWarten.ab > 30000;
  }
  // Anmeldungen und Autofristen kommen kurz nach den übrigen Daten. Ein Stand von gestern zählt auch nicht (Handy war über Nacht aus)
  function laedtNoch() {
    const an = anStand(), heute = KR.todayISO();
    if (an && !an.laeuft && KR.dateISO(new Date(an.am)) === heute) anTag = heute; // Anmeldungen von heute waren schon einmal da
    return KR.dateISO(S.geladenAm) !== heute || !!(an && !(an.da === true && an.fs === S.fsId && anTag === heute)) || !!autosFehlen();
  }
  // Fehlt noch etwas, „Heute“ neu zeichnen, sobald es da ist (buero-anmeldung.js lässt das bei offenem Fenster aus)
  function nachsehen() {
    clearTimeout(warte); if (luecke() || !laedtNoch()) return;
    const schau = () => {
      if (!istHandy() || document.body.dataset.bereich !== "heute") return;
      if (document.querySelector("dialog[open]") || (laedtNoch() && !luecke())) warte = setTimeout(schau, 1000); else zeichne();
    };
    warte = setTimeout(schau, 1000);
  }
  const mz = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
  // Zweite Zeile unter den Punkten von „Mehr“. Regel: Der Satz erklärt die Zahl rechts daneben.
  function mehrZusatz() {
    const wer = document.querySelector(".wer-kopf"); if (wer) wer.dataset.kurz = kuerzel(S.werAnzeige || "");
    const t = S.geladenAm ? mehrTexte() : {};
    document.querySelectorAll("#nav .nav-punkt").forEach((a) => {
      const text = t[a.getAttribute("href").slice(1)] || "", alt = a.querySelector(".h-zusatz");
      if (!text) { if (alt) alt.remove(); return; }
      const z = alt || a.appendChild(Object.assign(document.createElement("span"), { className: "h-zusatz" }));
      if (z.textContent !== text) z.textContent = text;
    });
  }
  function mehrTexte() {
    const satz = (...l) => l.filter(Boolean).join(", ");
    const p = zaehlePruefungen(), f = zaehleFristen(), z = heuteZahlen(), ue = f.gesperrt + f.antragAb + f.fristAb + f.umAb;
    const verk = offeneVerkaeufe(), betrag = typeof kontoKurz === "function" ? kontoKurz("mehr") : "", fc = fcOffeneAbgaben().length, dop = fahrzeugKonflikte().length;
    const autos = fristenAutos().length, fl = S.lehrer.filter((l) => l.aktiv !== false).map((l) => vorname(l)).filter(Boolean);
    return {
      pruefungen: p.handeln ? satz(p.ohneErgebnis && `${p.ohneErgebnis} ohne Ergebnis`, p.offeneHaken && `${p.offeneHaken} mit offenen Haken`, p.appNeu && `${p.appNeu} aus der App`) : z.prDiese ? `${z.prDiese} bis Sonntag` : "",
      fristen: satz(ue && `${ue} überfällig oder abgelaufen`, f.pruefen && `${f.pruefen} zu prüfen`, f.umBald && `${f.umBald} bald`, f.manuell && mz(f.manuell, "Zahlung offen", "Zahlungen offen")),
      zahlungen: satz(verk && mz(verk, "neue Empfehlung", "neue Empfehlungen"), betrag && `${betrag} offen`),
      fahrchecks: fc ? `${mz(fc, "Abgabe", "Abgaben")} nicht bestätigt` : "",
      zahlen: `${mz(z.aktiv, "aktiver", "aktive")} Schüler, ${ueText(z.fahrHeute)} UE heute`,
      team: fl.length > 4 ? `${fl.length} Fahrlehrer` : fl.join(", ").replace(/, ([^,]*)$/, " und $1"),
      flotte: satz(dop && mz(dop, "Doppelbuchung", "Doppelbuchungen"), autos && mz(autos, "Frist fällig", "Fristen fällig")),
    };
  }

  /* ---------- Was ist offen? (eine Liste für Titel, Leiste und Seite) ---------- */
  function fristenAutos() { return typeof fpBereit === "function" && fpBereit() && typeof FP.faelligListe === "function" ? FP.faelligListe() : []; }
  // rot = Überfällig, gelb = Heute dran, ohne = Ohne Eile, dazu spaeter (nur unter „Aufgaben“) und hinweis (weitere Hinweise).
  // Je Eintrag { a: Aufgabe } oder { html } einer fertigen Zeile
  function posten() {
    const p = { rot: [], gelb: [], ohne: [], spaeter: [], hinweis: [] };
    for (const a of fuerMich()) { const st = aufgabeStufe(a); (st === "rot" ? p.rot : st === "heute" ? p.gelb : a.faellig_am ? p.spaeter : p.ohne).push({ a }); }
    const autoGeht = typeof fpFehler === "function";
    if (autoGeht && fpFehler()) p.gelb.push({ html: warnZeile({ gruppe: "gelb", titel: "Autos", satz: "Fristen konnten nicht geladen werden", bild: ICONS.flotte, attr: `href="#flotte"` }) });
    for (const x of fristenAutos()) {
      const heute = x.s.wort === "heute fällig", rot = x.s.stufe === "rot", g = rot && !heute ? "rot" : heute ? "gelb" : "hinweis";
      p[g].push({ html: warnZeile({ gruppe: g, titel: FPK.autoName(x.a), satz: FPK.fristName(x.f).replace(/ \([^()]*\)$/, "") + (g === "rot" ? " überfällig" : g === "gelb" ? " fällig" : ""), wann: heute ? "heute" : x.s.text, bild: ICONS.flotte, attr: `data-fp-auto="${esc(x.a.id)}" data-reiter="fristen"` }) });
    }
    const neue = window.BAnmeldung ? Number(BAnmeldung.zaehler()) || 0 : 0;
    if (neue) p.gelb.push({ html: anmeldungZeile(neue) });
    for (const w of heuteWarnungen()) {
      const t = document.createElement("template"); t.innerHTML = w.html;
      const el = t.content.firstElementChild, ziel = el.getAttribute("href") || "#heute", lu = el.dataset.luliste, h = w.handy;
      const g = h ? h.gruppe : el.classList.contains("rot") ? "rot" : "hinweis";
      p[g].push({ html: warnZeile({ gruppe: g, titel: h ? h.titel : "", satz: h ? h.satz : el.textContent.trim(), wann: h && h.seit ? "seit " + kurzDatum(h.seit) : "", zahl: h && h.zahl, bild: warnBild(ziel, h ? h.titel : "", lu), attr: `href="${esc(ziel)}"${lu ? ` data-luliste="${esc(lu)}"` : ""}` }) });
    }
    return p;
  }
  function warnBild(ziel, titel, lu) {
    if (lu) return lu === "ersthilfe" ? ICONS.zahlungen : ICONS.flotte;
    if (/Reaktivierung/.test(titel)) return ICONS.zahlungen;
    const b = ziel.slice(1).split("?")[0];
    return { schueler: ICONS.schueler, team: ICONS.schueler, verkaeufe: ICONS.zahlungen }[b] || ICONS[b] || SYM.blatt;
  }

  /* ---------- Kleine Texte ---------- */
  const jahr = () => KR.todayISO().slice(0, 4);
  function kurzDatum(iso) { const s = String(iso || ""), z = s.length > 10 ? new Date(s) : null, d = z && !isNaN(z) ? KR.dateISO(z) : s.slice(0, 10); return d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4) === jahr() ? "" : d.slice(2, 4)}` : ""; }
  function kuerzel(name) { return String(name).split(/[\s@.-]+/).filter(Boolean).map((w) => [...w][0]).slice(0, 2).join("").toUpperCase(); }
  const LEHRER_VORNE = /^Fahrlehrer(in)?\s+/i; // „Fahrlehrerin Berta“ heißt im Kreis „Berta“
  function vorname(l) { return String(l.name || l.email || "").trim().replace(LEHRER_VORNE, "").split(/[\s@]/)[0]; }
  // Vorname; bei gleichen Vornamen mit Anfangsbuchstabe des Nachnamens („Anton M.“)
  function lehrerKurz(l) {
    const v = vorname(l), nach = String(l.name || "").trim().split(/\s+/).slice(1).filter((x) => !x.startsWith("(")).pop();
    return v + (nach && S.lehrer.some((x) => x.id !== l.id && x.aktiv !== false && vorname(x) === v) ? " " + nach[0] + "." : "");
  }
  function lehrerText(id) { const l = S.lehrer.find((x) => x.id === id); return l ? lehrerKurz(l) : lehrerName(id); }
  function beiLehrer(id) { const n = lehrerText(id); return n === "ohne Fahrlehrer" ? n : "bei " + n; }
  function ueText(n) { return zahlDE(n, n % 1 ? 1 : 0); }
  const uhr = (t) => String(t || "").slice(0, 5);
  function schuelerVon(id) { return id ? S.schueler.find((x) => x.id === id) : null; }
  // Kreis links: beim Schüler die Klasse, sonst ein Symbol
  function kreis(x, bild, farbe) {
    const k = x ? klasseVon(x) || kuerzel(x.name) : "";
    return `<span class="h-kreis ${farbe || ""}${k.length > 2 ? k.length > 3 ? " lang" : " drei" : ""}" aria-hidden="true">${x ? esc(k.slice(0, 5)) : bild}</span>`;
  }
  function wannText(a) {
    const uhrzeit = uhr(a.faellig_um);
    if (a.faellig_am && a.faellig_am < KR.todayISO()) return "seit " + kurzDatum(a.faellig_am);
    if (typeof agUeberfaellig === "function" && agUeberfaellig(a)) return "seit " + uhrzeit + " Uhr";
    if (a.dringend) return "dringend";
    if (aufgabeStufe(a) === "heute") return a.faellig_am && uhrzeit ? "um " + uhrzeit + " Uhr" : "heute";
    return a.faellig_am ? "am " + kurzDatum(a.faellig_am) : "vom " + kurzDatum(a.erstellt_am);
  }
  const vonAn = (a) => "von " + aufgabeWerAn(a).replace(" → ", " an ");
  // Für jemand Bestimmtes, und das bin nicht ich: Die Zeile nennt den Namen
  function anWen(a) {
    if (a.fuer_profil_id) return S.user && a.fuer_profil_id === S.user.id ? "" : "an " + lehrerName(a.fuer_profil_id);
    return a.fuer_person_id && !(S.sitzung && a.fuer_person_id === S.sitzung.id) ? "an " + (personName(a.fuer_person_id) || "?") : "";
  }

  /* ---------- Zeilen ---------- */
  function warnZeile(o) {
    const inhalt = `${kreis(null, o.bild, o.gruppe)}<span class="h-mitte">${o.titel ? `<span class="h-name">${esc(o.titel)}</span><span class="h-satz">${esc(o.satz)}</span>` : `<span class="h-satz voll">${esc(o.satz)}</span>`}</span><span class="h-rechts ${o.gruppe}">${o.wann ? esc(o.wann) : o.zahl != null ? `<span class="h-menge">${esc(o.zahl)}</span>` : ""}</span>`;
    return o.attr.startsWith("href") ? `<a class="h-zeile" ${o.attr}>${inhalt}</a>` : `<button type="button" class="h-zeile" ${o.attr}>${inhalt}</button>`;
  }
  const anmeldungZeile = (n) => warnZeile({ gruppe: "gelb", titel: n === 1 ? "Neue Anmeldung" : "Neue Anmeldungen", satz: `${n} online angemeldet`, bild: ICONS.anmeldungen, attr: `href="#anmeldungen"` });
  function aufgabeZeileHandy(a, farbe, mitGelesen) {
    const x = schuelerVon(a.schueler_id), name = a.schueler_id ? schuelerName(a.schueler_id) || "Schüler" : "", wann = wannText(a);
    const an = anWen(a) + (mitGelesen && a.fuer_person_id ? a.gelesen_am ? ", gelesen" : ", noch nicht gelesen" : "");
    const mitte = name ? `<span class="h-name">${esc(name)}</span><span class="h-satz">${esc(a.text)}</span>${an ? `<span class="h-satz">${esc(an)}</span>` : ""}`
      : `<span class="h-name mehrzeilig">${esc(a.text)}</span><span class="h-satz">${esc(mitGelesen ? an : vonAn(a))}</span>`;
    return `<div class="h-zeile"><button type="button" class="h-oeffner" data-hgespraech="${esc(a.id)}" aria-label="${esc((name ? name + ", " : "") + a.text + ", " + wann)}"></button>${kreis(x, SYM.blatt, farbe)}<span class="h-mitte" aria-hidden="true">${mitte}</span>
      <span class="h-rechts ${farbe}"><span aria-hidden="true">${esc(wann)}</span><button type="button" class="h-haken" data-hagerledigt="${esc(a.id)}" aria-label="${esc((name || a.text) + ": Erledigt")}">${SYM.haken}</button></span></div>`;
  }
  const zeile = (e, farbe) => e.html || aufgabeZeileHandy(e.a, farbe);
  function gruppe(titel, farbe, zeilen) {
    if (!zeilen.length) return "";
    const rest = zeilen.slice(JE_GRUPPE);
    return `<h2 class="h-gruppe ${farbe}">${esc(titel)} <span>${zeilen.length}</span></h2><div class="h-liste">${zeilen.slice(0, JE_GRUPPE).join("")}</div>
      ${rest.length ? `<details class="h-rest"><summary><span class="zu">Alle ${zeilen.length} zeigen</span><span class="auf">Weniger zeigen</span><span class="h-vorlesen">, ${esc(titel)}</span></summary><div class="h-liste">${rest.join("")}</div></details>` : ""}`;
  }
  function klappe(titel, satz, bild, inhalt) {
    return `<details class="h-klappe"><summary class="h-zeile">${kreis(null, bild)}<span class="h-mitte"><span class="h-name">${esc(titel)}</span><span class="h-satz"><span class="zu">${satz ? esc(satz) + ", zum" : "Zum"} Anzeigen tippen</span><span class="auf">Zum Ausblenden tippen</span></span></span></summary><div class="h-liste">${inhalt}</div></details>`;
  }

  /* ---------- Termine von heute und Kreise der Fahrlehrer ---------- */
  const terminStatus = (t) => (t.payload || {}).status || t.status || "";
  function termineHeute() {
    const heute = KR.todayISO();
    return S.termine.filter((t) => t.datum === heute && t.art !== "block").sort((a, b) => uhr(a.von).localeCompare(uhr(b.von)) || uhr(a.bis).localeCompare(uhr(b.bis)));
  }
  // von/bis in Minuten. Ohne Ende: 45 Minuten ab Beginn. Ende vor Beginn (über Mitternacht): bis Tagesende
  function spanne(t) {
    const von = KR.hm2min(uhr(t.von)), bis = t.bis ? KR.hm2min(uhr(t.bis)) : von + OHNE_ENDE_MIN;
    return { von, bis: bis <= von ? 24 * 60 : bis };
  }
  function lage(t) { // "ohne" (keine Uhrzeit), "laeuft", "kommt", "vorbei"
    if (!t.von) return "ohne";
    const j = KR.hm2min(agJetztUhr()), s = spanne(t);
    if (s.von > j) return "kommt";
    return s.bis > j && !FAELLT_AUS.includes(terminStatus(t)) ? "laeuft" : "vorbei";
  }
  function terminZeile(t) {
    const l = lage(t), x = schuelerVon(t.schueler_id), art = ARTEN[t.art] || t.art || "Termin", name = schuelerName(t.schueler_id) || t.interessent_name || art, aus = FAELLT_AUS.includes(terminStatus(t));
    const satz = [aus ? terminStatus(t) : "", (name !== art && t.art !== "fahrstunde" ? art + " " : "") + beiLehrer(t.fahrlehrer_id), terminAutoName(t)].filter(Boolean).join(", ");
    const zeit = l === "ohne" ? "ohne Uhrzeit" : l === "laeuft" ? (t.bis ? "bis " + uhr(t.bis) : "läuft") : uhr(t.von);
    return `<button type="button" class="h-zeile" data-htermin="${esc(t.id)}">${kreis(x, ICONS.kalender, l === "laeuft" ? "gruen" : "")}<span class="h-mitte"><span class="h-name">${esc(name)}</span><span class="h-satz">${esc(satz)}</span></span><span class="h-rechts${l === "laeuft" ? " gruen" : ""}"><span>${esc(zeit)}</span>${l !== "laeuft" && l !== "ohne" && t.bis ? ` <span>bis ${esc(uhr(t.bis))}</span>` : ""}</span></button>`;
  }
  // Ein Kreis je Fahrlehrer: Laufende zuerst, dann wer als Nächstes dran ist. Laufen zwei Termine zugleich, zählt der, der zuletzt endet.
  function kreise(alle) {
    const j = KR.hm2min(agJetztUhr()), zaehlt = alle.filter((t) => t.von && !FAELLT_AUS.includes(terminStatus(t)));
    const liste = S.lehrer.filter((l) => l.aktiv !== false).map((l) => {
      const t = zaehlt.filter((x) => x.fahrlehrer_id === l.id), jetzt = t.filter((x) => lage(x) === "laeuft").sort((a, b) => spanne(b).bis - spanne(a).bis)[0];
      return { l, da: t.length > 0, jetzt, dann: t.find((x) => lage(x) === "kommt") };
    }).filter((x) => x.da || x.l.rolle !== "super_admin");
    if (!liste.some((x) => x.da)) return "";
    const rang = (x) => x.jetzt ? spanne(x.jetzt).bis : x.dann ? 2000 + spanne(x.dann).von : x.da ? 4000 : 5000;
    liste.sort((a, b) => rang(a) - rang(b) || String(a.l.name || "").localeCompare(String(b.l.name || ""), "de"));
    const u = 2 * Math.PI * 29;
    return `<nav class="h-kreise${liste.length > 4 ? " viele" : ""}" aria-label="Fahrlehrer heute">${liste.map(({ l, da, jetzt: t, dann }) => {
      const s = t && spanne(t), teil = t ? Math.min(1, Math.max(0.03, (j - s.von) / (s.bis - s.von))) : 0;
      const mit = t ? t.schueler_id && schuelerName(t.schueler_id) ? "mit " + schuelerName(t.schueler_id).split(" ")[0] : ARTEN[t.art] || "Termin" : "";
      const frei = dann ? ["kein Termin", "bis " + uhr(dann.von)] : da ? ["heute", "nichts mehr"] : ["heute", "keine Termine"];
      return `<a href="#kalender?lehrer=${encodeURIComponent(l.id)}"><span class="h-ring" aria-hidden="true"><svg viewBox="0 0 62 62" width="58" height="58"><circle class="spur" cx="31" cy="31" r="29"/>${t ? `<circle class="lauf" cx="31" cy="31" r="29" stroke-dasharray="${(u * teil).toFixed(1)} ${u.toFixed(1)}"/>` : ""}</svg><b>${esc(lehrerKuerzel(l))}</b>${t ? `<em>${t.bis ? "<span>bis </span>" + esc(uhr(t.bis)) : "läuft"}</em>` : ""}</span>
        <strong>${esc(lehrerKurz(l))}</strong> ${t ? `<span>${esc(mit)}</span>${t.bis ? `<span class="h-vorlesen">, bis ${esc(uhr(t.bis))} Uhr</span>` : ""}` : `<span>${frei[0]}</span> <span>${esc(frei[1])}</span>`}</a>`;
    }).join("")}</nav>`;
  }

  /* ---------- Seite „Heute“ ---------- */
  function filter() { const f = fristenParam("f"); return FILTER.some((x) => x[0] === f) ? f : fristenParam("alle") === "1" ? "aufgaben" : "alles"; }
  // Filter steht in der Adresse, aber nicht im Verlauf: Zurück verlässt die Seite, statt durch die Filter zu blättern
  function filtern(f) {
    history.replaceState(null, "", "#heute" + (f === "alles" ? "" : "?f=" + f));
    zeichne();
    const reihe = document.querySelector(".h-filter"); if (!reihe) return;
    const oben = reihe.previousElementSibling ? reihe.previousElementSibling.getBoundingClientRect().bottom + window.scrollY : 0;
    if (window.scrollY > oben) window.scrollTo(0, oben);
    const b = reihe.querySelector(`[data-hfilter="${f}"]`); if (b) b.focus({ preventScroll: true });
  }
  function zahlenZeile() {
    const z = heuteZahlen(), betrag = typeof kontoKurz === "function" ? kontoKurz() : "", t = [];
    const dazu = (n, text) => t.push(`<b>${esc(n)}</b> ${text}`);
    dazu(zahlDE(z.aktiv), z.aktiv === 1 ? "aktiver Schüler" : "aktive Schüler"); dazu(ueText(z.fahrHeute), "UE heute");
    if (z.prDiese) dazu(z.prDiese, z.prDiese === 1 ? "Prüfung bis Sonntag" : "Prüfungen bis Sonntag");
    if (z.offen) dazu(z.offen, z.offen === 1 ? "Zahlung ausstehend" : "Zahlungen ausstehend");
    if (betrag) dazu(betrag, "offene Beträge");
    return `<p class="h-zahlen">${t.join(", ")}</p>`;
  }
  function leer(titel, text) { return `<div class="h-leer"><span class="h-kreis gruen" aria-hidden="true">${SYM.haken}</span><h2>${titel}</h2><p>${text}</p></div>`; }
  function heute() {
    const f = filter(), p = P || posten(), alle = termineHeute(), nurA = (l) => f === "aufgaben" ? l.filter((e) => e.a) : l;
    const schule = S.profil && S.profil.rolle === "super_admin" && (S.schulen || []).length > 1 && S.fs ? `<p class="h-schule">${esc(S.fs.name)}</p>` : "";
    let h = schule + zahlenZeile() + (window.BZeit ? BZeit.karte() : "")
      + `<div class="h-filter" role="group" aria-label="Eingang filtern">${FILTER.map(([id, t]) => `<button type="button" data-hfilter="${id}" aria-pressed="${id === f}">${t}</button>`).join("")}</div>`;
    if (f === "termine") return h + termineAlle(alle);
    if (f === "alles") h += kreise(alle);
    const rot = nurA(p.rot), gelb = nurA(p.gelb), ohne = f === "eilig" ? [] : nurA(p.ohne);
    if (!rot.length && !gelb.length && !ohne.length) {
      const stand = S.geladenAm.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
      h += !luecke() && laedtNoch() ? `<div class="h-leer"><h2>Einen Moment</h2><p>Es wird noch geladen.</p></div>`
        : !sicher() ? `<div class="h-leer"><h2>Nichts offen</h2><p>Das ist der Stand von ${stand} Uhr${S.ladeFehlerGemeldet ? ", gerade ohne Verbindung" : ", es ist nicht alles geladen"}. Bitte neu laden.</p></div>`
        : f === "eilig" ? leer("Nichts Eiliges mehr", "Den Rest findest du unter „Alles“.") : f === "aufgaben" ? leer("Aufgaben geschafft", "Warnungen findest du unter „Alles“.") : leer("Der Eingang ist leer", "Alle Aufgaben und Warnungen von heute sind erledigt.");
    }
    const dringend = rot.some((e) => e.a && e.a.dringend && !(e.a.faellig_am && e.a.faellig_am < KR.todayISO()));
    const nurDringend = rot.length && rot.every((e) => e.a && wannText(e.a) === "dringend");
    h += gruppe(nurDringend ? "Dringend" : dringend ? "Überfällig und dringend" : "Überfällig", "rot", rot.map((e) => zeile(e, "rot")));
    h += gruppe("Heute dran", "gelb", gelb.map((e) => zeile(e, "gelb"))) + gruppe("Ohne Eile", "", ohne.map((e) => zeile(e, "")));
    if (f === "aufgaben") {
      const vonMir = aufgabenVonMir();
      h += gruppe("Später", "", p.spaeter.map((e) => zeile(e, "")));
      if (vonMir.length) h += klappe(`Von dir an andere vergeben (${vonMir.length})`, "Noch offen", ICONS.team, vonMir.map((a) => aufgabeZeileHandy(a, "", true)).join(""));
      if (typeof agAn === "function" && agAn()) h += `<p class="h-fuss"><a class="knopf" href="#aufgaben?f=alle">Alle offenen Aufgaben</a></p>`;
    }
    if (f === "alles") {
      if (p.hinweis.length) h += klappe(mz(p.hinweis.length, "weiterer Hinweis", "weitere Hinweise"), "Weniger eilig", SYM.eingang, p.hinweis.map((e) => e.html).join(""));
      const naechste = alle.filter((t) => lage(t) === "kommt" && !FAELLT_AUS.includes(terminStatus(t))).slice(0, 3);
      if (naechste.length) h += gruppe(naechste.length === 1 ? "Nächster Termin" : "Nächste Termine", "", naechste.map(terminZeile));
      h += alle.length ? `<p class="h-fuss"><button type="button" class="knopf" data-hfilter="termine">${alle.length === 1 ? "1 Termin heute" : `Alle ${alle.length} Termine`}</button></p>` : `<p class="h-fuss">Heute stehen keine Termine im Kalender.</p>`;
    }
    const fertig = f === "eilig" ? [] : aufgabenKuerzlich(false);
    if (fertig.length) h += klappe(`Kürzlich erledigt, 7 Tage (${fertig.length})`, "", SYM.haken, fertig.map(fertigZeile).join(""));
    return h;
  }
  function fertigZeile(a) {
    const name = a.schueler_id ? schuelerName(a.schueler_id) || "Schüler" : "";
    const wann = `erledigt am ${kurzDatum(a.erledigt_am)}${a.erledigt_bearbeiter ? " von " + a.erledigt_bearbeiter : ""}`;
    return `<div class="h-zeile">${kreis(null, SYM.haken)}<span class="h-mitte"><span class="h-name${name ? "" : " mehrzeilig"}">${esc(name || a.text)}</span>${name ? `<span class="h-satz">${esc(a.text)}</span>` : ""}<span class="h-satz">${esc(wann)}</span></span><span class="h-rechts"><button type="button" class="h-holen" data-hagoeffnen="${esc(a.id)}" aria-label="${esc((name || a.text) + ": Zurückholen")}">${SYM.holen}</button></span></div>`;
  }
  function termineAlle(alle) {
    if (!alle.length) return `<div class="h-leer"><h2>Keine Termine</h2><p>Heute stehen keine Termine im Kalender.</p></div>`;
    return [["ohne", "Ohne Uhrzeit"], ["laeuft", "Läuft gerade"], ["kommt", "Kommt noch"], ["vorbei", "Schon vorbei"]].map(([l, t]) => gruppeGanz(t, alle.filter((x) => lage(x) === l).map(terminZeile))).join("");
  }
  // Unter „Termine“ stehen immer alle Zeilen da
  function gruppeGanz(titel, zeilen) { return zeilen.length ? `<h2 class="h-gruppe">${titel} <span>${zeilen.length}</span></h2><div class="h-liste">${zeilen.join("")}</div>` : ""; }
  function heuteBinden(ziel) { // Erledigt und Zurückholen bindet bindeHeute() (buero.js)
    bildWechsel();
    ziel.querySelectorAll("[data-hfilter]").forEach((b) => b.addEventListener("click", () => filtern(b.dataset.hfilter)));
    ziel.querySelectorAll("[data-hgespraech]").forEach((b) => b.addEventListener("click", () => gespraech(b.dataset.hgespraech)));
    ziel.querySelectorAll("[data-htermin]").forEach((b) => b.addEventListener("click", () => { if (!document.querySelector("dialog[open]")) terminDialog(b.dataset.htermin); }));
  }

  /* ---------- Seite „Schüler“ ----------
     Auswahl, Hinweis und Suche rechnet buero.js (schuelerWahl, schuelerFiltern, schuelerHinweis), dieselben wie für die Tabelle am PC.
     Suchfeld und Filter-Knöpfe werden einmal gezeichnet und bleiben stehen, danach wechselt nur der Inhalt von #sListe: Der Cursor geht nie verloren. */
  const SL_LEER = { suche: "", sicht: "", klasse: "", lehrer: "", notiz: "", hinweis: "" };
  const SL_NOTIZ = [["", "Alle"], ["offen", "Mit offener Notiz"], ["ungelesen", "Notiz nicht gelesen"], ["theorie", "Theorie nicht vollständig"]];
  let slBlatt = null, slTippt = 0; // slBlatt: Wahl im offenen Filter-Blatt (kommt erst beim Schließen in die Adresse, sonst ginge der Verlauf durcheinander)
  const schuelerDa = () => schuelerCss && typeof schuelerFiltern === "function"; // Dateien passen zusammen (kurz nach einem Update liegt manchmal noch eine alte im Browser)
  const schuelerSeite = () => document.querySelector("#ansicht>.h-klebt");
  function schueler() {
    const knopf = (id, t) => `<button type="button" data-hsl="${id}" aria-pressed="false">${t}</button>`;
    return `<div class="h-klebt"><div class="h-suchzeile"><label class="h-suchfeld">${SYM.suche}<input type="search" id="sSuche" placeholder="Name oder Telefon" aria-label="Schüler suchen, nach Name, Telefon, Kunden- oder Bewerbernummer" value="${esc(fristenParam("suche"))}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search"></label>
        ${window.Filterleiste ? `<button type="button" class="h-filterknopf" id="sFilter" aria-haspopup="dialog" aria-expanded="false">${SYM.filter}<span class="h-zahl" hidden></span></button>` : ""}</div>
      <div class="h-filter" role="group" aria-label="Schüler filtern">${knopf("", "Alle")}${knopf("hinweis", "Mit Hinweis")}${knopf("ohne", "Ohne Fahrlehrer")}</div>
      <p class="h-gewaehlt" hidden><span></span><button type="button" data-hslweg>Zurücksetzen</button></p></div><p class="h-vorlesen" role="status" id="sStand"></p><div id="sListe"></div>`;
  }
  function schuelerBinden(ziel) {
    const su = ziel.querySelector("#sSuche");
    clearTimeout(slTippt); slTippt = 0;
    const spaeter = () => { clearTimeout(slTippt); slTippt = setTimeout(() => { slTippt = 0; if (!su.isConnected || document.body.dataset.bereich !== "schueler") return; if (document.querySelector("dialog[open]")) { spaeter(); return; } slAdresse(); slNachOben(); slMalen(); }, 200); };
    su.addEventListener("input", spaeter);
    su.addEventListener("blur", () => { if (su.isConnected && document.body.dataset.bereich === "schueler") slAdresse(); }); // Tipp auf eine Zeile gleich nach dem Schreiben: Zurück führt zur Suche
    su.addEventListener("keydown", (e) => { if (e.key === "Enter") su.blur(); }); // Tastatur zu, die Liste ist frei
    ziel.querySelectorAll("[data-hsl]").forEach((b) => b.addEventListener("click", () => slSetzen(b.dataset.hsl === "" ? { sicht: "", klasse: "", lehrer: "", notiz: "", hinweis: "" } : { hinweis: b.dataset.hsl === "hinweis" ? "1" : "", ...(b.dataset.hsl === "ohne" ? { lehrer: "ohne" } : schuelerWahl().lehrer === "ohne" ? { lehrer: "" } : {}) })));
    ziel.querySelector("[data-hslweg]").addEventListener("click", () => { slSetzen({ sicht: "", klasse: "", lehrer: "", notiz: "" }); const k = $("sFilter"); if (k) k.focus({ preventScroll: true }); });
    const fk = ziel.querySelector("#sFilter"); if (fk) fk.addEventListener("click", slFilterBlatt);
    slMalen();
  }
  // zeichne() in buero.js fragt hier zuerst: Steht die Seite schon da, nur die Liste neu füllen
  function schuelerNeu(ziel) { if (!ziel.querySelector(":scope>.h-klebt")) return false; slMalen(); return true; }
  // Adresse ersetzen statt neuer Seite: Zurück verlässt die Schüler, statt durch die Filter zu blättern
  function slAdresse(werte) {
    const su = $("sSuche"), w = { ...(su && !slBlatt ? { suche: su.value.trim() } : {}), ...werte };
    const neu = linkMit("schueler", w); if (neu !== location.hash && !slBlatt) history.replaceState(null, "", neu);
  }
  function slSetzen(werte) {
    clearTimeout(slTippt); slTippt = 0;
    if ("suche" in werte) $("sSuche").value = werte.suche;
    slAdresse(werte); slNachOben(); slMalen(); bildWechsel();
  }
  function slNachOben() { const oben = $("ansicht").getBoundingClientRect().top + window.scrollY; if (window.scrollY > oben) window.scrollTo(0, oben); }
  const slLehrer = (id) => id === "ohne" ? "ohne Fahrlehrer" : S.lehrer.some((l) => l.id === id) ? lehrerText(id) : "unbekannter Fahrlehrer";
  function slGewaehlt(w) { // was aus dem Blatt gerade gilt, als Worte
    const t = [{ warte: "Warteliste", inaktiv: "Archiv", alle: "alle Listen" }[w.sicht], w.klasse && "Klasse " + w.klasse, w.lehrer && slLehrer(w.lehrer), w.notiz && SL_NOTIZ.find((x) => x[0] === w.notiz)[1].replace("Mit ", "mit ")].filter(Boolean);
    if (t.length) t[0] = t[0][0].toUpperCase() + t[0].slice(1);
    return t;
  }
  function slMalen() {
    const ziel = $("sListe"), su = $("sSuche"), w = schuelerWahl(slBlatt), liste = schuelerFiltern(w), n = liste.length, d = hinweisDaten(), wahl = slGewaehlt(w);
    if (!slTippt && !slBlatt && su.value.trim() !== fristenParam("suche").trim()) su.value = fristenParam("suche"); // andere Adresse (Link, Zurück)
    if (w.hinweis) { const r = new Map(liste.map((x) => [x, ["rot", "gelb", ""].indexOf(schuelerHinweis(x, d).stufe)])); liste.sort((a, b) => r.get(a) - r.get(b)); } // Dringendes zuerst, darin weiter nach Namen
    slCsvListe = { liste, sicht: w.sicht }; // „Liste als CSV“ nimmt genau das, was zu sehen ist
    const titel = !n && S.ladeFehlerGemeldet ? "Schüler" : w.sicht === "inaktiv" ? `${zahlDE(n)} im Archiv` : w.sicht === "warte" ? `${zahlDE(n)} auf der Warteliste` : `${zahlDE(n)} Schüler`;
    $("titel").textContent = titel; if ($("sStand").textContent !== titel) $("sStand").textContent = titel;
    const ohne = w.lehrer === "ohne", an = { "": !w.hinweis && !wahl.length, hinweis: w.hinweis, ohne };
    document.querySelectorAll("[data-hsl]").forEach((b) => b.setAttribute("aria-pressed", String(an[b.dataset.hsl])));
    const fk = $("sFilter"), zeile = document.querySelector(".h-gewaehlt");
    if (fk) { const z = fk.querySelector(".h-zahl"); z.textContent = wahl.length || ""; z.hidden = !wahl.length; fk.setAttribute("aria-label", "Filter" + (wahl.length ? `, ${wahl.length} aktiv` : "")); }
    zeile.hidden = !wahl.length; zeile.firstElementChild.textContent = wahl.join(", ");
    const neue = !w.suche && !w.hinweis && !wahl.length && window.BAnmeldung ? Number(BAnmeldung.zaehler()) || 0 : 0; // nur über der ganzen Liste, sonst stünde sie zwischen den Treffern
    const satz = { warte: "Sie warten auf die Theorie oder die Praxisprüfung und zählen nicht in der Auslastung.", inaktiv: "Bestanden oder nicht mehr dabei. Fristen und Auslastung zählen sie nicht mit." }[w.sicht] || "";
    const zeilen = (neue ? anmeldungZeile(neue) : "") + liste.map((x) => schuelerZeile(x, schuelerHinweis(x, d), w.suche)).join("");
    ziel.innerHTML = `<div class="h-schueler"><p class="h-erklaert" data-zahl-schueler>${n ? satz : ""}</p>${zeilen ? `<div class="h-liste">${zeilen}</div>` : ""}${n ? "" : slLeer(w, wahl)}${slWoanders(w)}</div>
      <p class="h-fuss h-zwei-knoepfe">${typeof BExport !== "undefined" && n ? '<button type="button" class="knopf" id="sCsv">Liste als CSV</button>' : ""}${typeof BImport !== "undefined" && BImport.darfImport() && (n || !(w.suche || w.hinweis || wahl.length)) ? '<button type="button" class="knopf" id="sImport">CSV importieren</button>' : ""}</p>`;
    const bei = (wo, fn) => ziel.querySelectorAll(wo).forEach((b) => b.addEventListener("click", () => fn(b)));
    bei("#sCsv", () => schuelerCsv()); bei("#sImport", () => BImport.importDialog()); bei("[data-hslneu]", () => neu());
    bei("[data-hslalles]", () => slSetzen(SL_LEER)); bei("[data-hslsicht]", (b) => slSetzen({ sicht: b.dataset.hslsicht }));
    if (window.BTF && (w.sicht === "inaktiv" || (w.sicht === "alle" && w.suche))) BTF.ohneAkte(ziel.querySelector(".h-schueler"), { suche: w.suche, nurTreffer: w.sicht === "alle" }); // Nachweise ohne Akte, wie am PC
  }
  function schuelerZeile(x, h, suche) {
    const wo = suche ? schuelerTreffer(x, suche) : "", fl = x.fahrlehrer_id ? lehrerText(x.fahrlehrer_id) : "ohne Fahrlehrer";
    const zwei = { kundennummer: kundennummerAnzeige(x), telefon: x.telefon, bewerbernummer: "Bewerbernr. " + x.bewerbernummer }[wo] || fl, kl = klasseVon(x);
    return `<a class="h-zeile h-kontakt" href="${akteLink(x.id)}" aria-label="${esc([x.name, kl && "Klasse " + kl, zwei, h && h.text].filter(Boolean).join(", "))}">${kreis(x, "", h ? h.stufe : "")}<span class="h-mitte"><span class="h-name">${esc(x.name || "Ohne Namen")}</span><span class="h-zwei"><span>${esc(zwei)}</span>${h ? `<span class="h-hinweis ${h.stufe}">${esc(h.text)}</span>` : ""}</span></span></a>`;
  }
  function slLeer(w, wahl) {
    const knopf = (attr, t, haupt) => `<p><button type="button" class="knopf${haupt ? " haupt" : ""}" ${attr}>${t}</button></p>`, nur = !w.suche && !w.hinweis && !w.klasse && !w.lehrer && !w.notiz, leerHTML = (h, p, k) => `<div class="h-leer"><h2>${h}</h2><p>${p}</p>${k}</div>`;
    if (S.ladeFehlerGemeldet) return leerHTML("Nichts gefunden", `Gerade ohne Verbindung, das ist der Stand von ${S.geladenAm.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr. Bitte neu laden.`, nur ? "" : knopf("data-hslalles", "Filter zurücksetzen"));
    if (nur && w.sicht === "inaktiv") return leerHTML("Das Archiv ist leer", "Hier stehen Schüler, die bestanden haben oder nicht mehr dabei sind.", knopf("data-hslalles", "Aktive Schüler zeigen"));
    if (nur && w.sicht === "warte") return leerHTML("Die Warteliste ist leer", "Gerade wartet niemand auf die Theorie oder die Praxisprüfung.", knopf("data-hslalles", "Aktive Schüler zeigen"));
    if (nur) return leerHTML(S.schueler.length ? "Keine aktiven Schüler" : "Noch keine Schüler", "Lege den ersten Schüler an, dann steht er hier.", knopf("data-hslneu", "Schüler anlegen", true));
    if (w.suche) return leerHTML("Niemand gefunden", `Zu „${esc(w.suche)}“ passt ${wahl.length || w.hinweis ? "mit diesen Filtern " : ""}kein Schüler.`, knopf("data-hslalles", wahl.length || w.hinweis ? "Suche und Filter zurücksetzen" : "Suche löschen"));
    // „Alles gut“ nur, wenn es auch für die Warteliste stimmt (die Zahl an „Schüler“ zählt Wartende mit) und Aufgaben und Notizen geladen sind
    const nurHinweis = w.hinweis && !wahl.length, nurOhne = w.lehrer === "ohne" && wahl.length === 1 && !w.hinweis;
    if ((nurHinweis || nurOhne) && w.sicht === "aktiv" && schuelerFiltern({ ...w, sicht: "warte" }).length) return leerHTML("Bei den Aktiven niemand", "Auf der Warteliste schon.", knopf("data-hslalles", "Alle Schüler zeigen"));
    if (nurHinweis && (S.aufgabenFehler || S.notizenFehler || (S.gekappt || []).length)) return leerHTML("Kein Hinweis gefunden", "Es ist aber nicht alles geladen. Bitte neu laden.", knopf("data-hslalles", "Alle Schüler zeigen"));
    if (nurHinweis) return leerHTML("Kein Hinweis offen", "Bei keinem Schüler ist gerade etwas zu tun.", knopf("data-hslalles", "Alle Schüler zeigen"));
    if (nurOhne) return leerHTML("Alle versorgt", "Jeder Schüler hat einen Fahrlehrer.", knopf("data-hslalles", "Alle Schüler zeigen"));
    return leerHTML("Niemand gefunden", "Zu diesen Filtern passt kein Schüler.", knopf("data-hslalles", "Filter zurücksetzen"));
  }
  // Unter der Liste der Aktiven: Dieselbe Suche oder derselbe Filter trifft auch auf der Warteliste oder (nur bei einer Suche) im Archiv jemanden.
  // Sonst passen die Zahlen nicht zu „Heute“, dort zählen Wartende mit.
  function slWoanders(w) {
    if (w.sicht !== "aktiv" || !(w.suche || w.hinweis || w.klasse || w.lehrer || w.notiz)) return "";
    const t = [["warte", "auf der Warteliste"], ["inaktiv", "im Archiv"]].map(([sicht, wo]) => { const n = sicht === "inaktiv" && !w.suche ? 0 : schuelerFiltern({ ...w, sicht }).length; return n ? `<button type="button" class="knopf" data-hslsicht="${sicht}">${n} ${wo} zeigen</button>` : ""; }).join("");
    return t ? `<p class="h-fuss h-zwei-knoepfe">${t}</p>` : "";
  }
  function slFilterBlatt() {
    if (!window.Filterleiste || document.querySelector("dialog[open]")) return;
    clearTimeout(slTippt); slTippt = 0; slAdresse(); // angefangene Suche jetzt übernehmen, sonst ersetzt sie später den Eintrag des Blatts
    slBlatt = {}; slMalen();
    const beimOeffnen = location.hash;
    Filterleiste.oeffnen({ titel: "Filter", fokus: () => $("sFilter"),
      abschnitte: () => {
        const w = schuelerWahl(slBlatt), z = schuelerZahlen(), eine = (id, titel, liste, da, sucheAb) => ({ id, titel, mehrfach: false, sucheAb, gewaehlt: [da], eintraege: liste.map(([wert, text, zahl]) => ({ wert, text, zusatz: zahl == null ? "" : String(zahl) })) });
        return [eine("sicht", "Liste", [["", "Aktiv", z.aktiv], ["warte", "Warteliste", z.warte], ["inaktiv", "Archiv", z.inaktiv], ["alle", "Alle", S.schueler.length]], w.sicht === "aktiv" ? "" : w.sicht, 99),
          eine("lehrer", "Fahrlehrer", [["", "Alle"], ["ohne", "Ohne Fahrlehrer"], ...S.lehrer.map((l) => [l.id, l.name || l.email])], w.lehrer, 12),
          eine("klasse", "Klasse", [["", "Alle"], ...KLASSEN.filter(([k]) => k === w.klasse || S.schueler.some((x) => klasseVon(x) === k)).map(([k, t]) => [k, t.replace("Schaltk", "Schalt\u00adk")])], w.klasse, 99),
          eine("notiz", "Notizen und Theorie", SL_NOTIZ, w.notiz, 99)];
      },
      aenderung: (id, werte) => { slBlatt = { ...slBlatt, [id]: werte[0] || "" }; slZeigen(); },
      zuruecksetzen: () => { slBlatt = { sicht: "", lehrer: "", klasse: "", notiz: "" }; slZeigen(); },
      zu: (grund) => {
        const e = slBlatt || {}; slBlatt = null;
        // Von außen geschlossen, und die Adresse ist inzwischen eine andere (Link, Seitenwechsel): Die neue Adresse gilt
        if ((grund === "fremd" && location.hash !== beimOeffnen) || aktuellerBereich().id !== "schueler" || !Object.keys(e).length) { if (schuelerSeite()) slMalen(); return; }
        if (schuelerSeite()) slSetzen(e); else setzeFilter("schueler", e); // inzwischen gedreht: Es steht die Tabelle vom PC da
      } });
  }
  // Was gerade gefiltert ist, für den Kopf beim Drucken: Sonst sähe das Blatt aus wie die ganze Liste
  function schuelerDruck() {
    if (!schuelerSeite()) return [];
    const w = schuelerWahl(slBlatt), su = $("sSuche").value.trim(), wahl = slGewaehlt(w).join(", ");
    return [w.hinweis && "Mit Hinweis", wahl, su && "Suche: „" + su + "“"].filter(Boolean);
  }
  function slZeigen() { if (schuelerSeite()) { slNachOben(); slMalen(); } }

  /* ---------- Seite „Kalender“ ----------
     Auswahl (Fahrlehrer, Termine, Arten, Autos), Bereich des Tages, Spalten bei Überschneidung und Monats- und Jahreszahlen rechnet buero.js, dieselben Funktionen
     wie am PC. Hier steht nur das Aussehen. Das Gerüst (Ansichten, Suchfeld) bleibt stehen, khMalen() füllt den Rest neu: Suche, Stelle und Cursor gehen nicht verloren. */
  const KH = { px: 1.2, oben: 10, achse: 50, luecke: 4, spalte: 72, halb: 82, tipp: 44, breit: 130, dicht: 14 }; // px = Pixel pro Minute (45 Minuten = 54), halb = je Termin, wenn sich zwei oder mehr eine Spalte teilen, tipp = kleinste Höhe eines Blocks, dicht = Zeile, wenn sonst ein Wort wegfiele
  const khRand = () => document.documentElement.clientWidth < 380 ? 4 : 10; // wie --kh-rand: Am schmalen Handy zählt jeder Punkt für die Namen
  const KH_KURZ = { sonder: "Sonder", nacht: "Nacht", schalt: "Schalten", beratung: "Beratung", mpu: "MPU", ersthilfe: "Erste H.", simulator: "Simul." };
  const KH_AUS = { "nicht erschienen": "fehlte", abgebrochen: "Abbruch" }; // kurz für schmale Blöcke, sonst steht das ganze Wort da
  const kh = { wechsel: 0, kreis: "", schrift: false, ansicht: "", suche: false, tippt: 0, x: 0, raum: 0, xKopf: 0, uhr: 0, tag: "", neu: true }; // wechsel: zählt, wenn unter dem Finger etwas anderes liegt (Doppeltipp-Schutz)
  let khHalt = null;
  const kalenderDa = () => kalenderCss && !druckt;
  const kalenderSeite = () => document.querySelector("#ansicht>.kh");
  const khWechsel = () => { kh.wechsel++; bildWechsel(); };
  const hm = (min) => KR.pad2(Math.floor(min / 60)) + ":" + KR.pad2(min % 60);
  const lang = (iso, o) => KR.parseISO(iso).toLocaleDateString("de-DE", o);
  const tagMonat = (iso) => lang(iso, { day: "numeric", month: "long", ...(iso.slice(0, 4) === jahr() ? {} : { year: "numeric" }) });
  // Breite eines Textes, damit im schmalen Block nie ein Name zerfällt, den eine kleinere Schrift retten kann
  const messen = (() => { let c = null; return (text, px, dicke) => { c = c || document.createElement("canvas").getContext("2d"); c.font = `${dicke} ${px}px "Plus Jakarta Sans", sans-serif`; return c.measureText(text).width; }; })();

  // Beim allerersten Öffnen ist die Schrift oft noch nicht da, dann wäre mit der falschen gemessen: Sobald sie da ist, einmal neu füllen
  function khSchrift() {
    const f = document.fonts, alle = [400, 600, 700].map((g) => `${g} 14px "Plus Jakarta Sans"`), text = "aäşł"; if (!f || kh.schrift || alle.every((x) => f.check(x, text))) return;
    kh.schrift = true; const neu = () => { if (kHandy() && kalenderSeite()) khMalen(); }; Promise.all(alle.map((x) => f.load(x, text))).then(neu, neu);
  }

  /* Kopf: Titel, zweite Zeile, Filter-Knopf */
  function khKopf(b) {
    const da = b.id === "kalender" && kalenderDa(), st = $("status");
    if (khFilter) {
      khFilter.hidden = !da || !S.geladenAm;
      const n = da && S.geladenAm ? kFilterStand(kAnsicht()).anzahl : 0, z = khFilter.lastElementChild;
      z.textContent = n || ""; z.hidden = !n; khFilter.setAttribute("aria-label", "Filter" + (n ? `, ${n} aktiv` : ""));
    }
    if (!da) { $("titel").style.fontSize = ""; return; }
    const ansicht = kAnsicht(), tag = kTag(), montag = montagVon(tag), sonntag = KR.addDaysISO(montag, 6), kurz = (iso, ohne) => iso.slice(8) + "." + iso.slice(5, 7) + "." + ([jahr(), ohne].includes(iso.slice(0, 4)) ? "" : iso.slice(0, 4)); // das Jahr steht höchstens einmal da
    $("titel").textContent = ansicht === "tag" ? tagMonat(tag) : ansicht === "woche" ? `${kurz(montag, sonntag.slice(0, 4))}–${kurz(sonntag)}` : ansicht === "monat" ? lang(tag, { month: "long", year: "numeric" }) : tag.slice(0, 4);
    const zwei = ansicht === "tag" ? lang(tag, { weekday: "long" }) : ansicht === "woche" ? "Woche " + kWochenNr(montag) : "";
    if (zwei) st.dataset.tag = zwei + ","; else st.removeAttribute("data-tag");
    khTitelPassen();
  }
  // Der Titel bleibt auf einer Zeile, auch neben Zurück, Filter, Sperren und Glocke: lieber etwas kleiner
  function khTitelPassen() {
    const h = $("titel"); if (document.body.dataset.bereich !== "kalender" || !istHandy()) return;
    h.style.fontSize = ""; let px = parseFloat(getComputedStyle(h).fontSize);
    while (h.scrollWidth > h.clientWidth + 1 && px > 17) { px -= 1; h.style.fontSize = px + "px"; }
  }

  /* Gerüst und Klicks */
  function kalender() {
    return `<div class="kh"><div class="kh-zeile" id="khZeile"></div>
      <div class="kh-suche" id="khSuche" hidden><label class="h-suchfeld">${SYM.suche}<input type="search" id="kSuche" placeholder="Schüler suchen" aria-label="Schüler im Kalender suchen" value="${esc(fristenParam("ksuche"))}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search"></label><button type="button" class="kh-text" data-khsuchezu>Schließen</button></div>
      <div id="khTreffer"></div><p class="h-vorlesen" role="status" id="khStand"></p><div id="khInhalt"></div></div>`;
  }
  function kalenderBinden(ziel) {
    const seite = ziel.querySelector(".kh"), su = seite.querySelector("#kSuche");
    clearTimeout(kh.tippt); kh.tippt = 0;
    const spaeter = () => { clearTimeout(kh.tippt); kh.tippt = setTimeout(() => { if (!su.isConnected || document.body.dataset.bereich !== "kalender") { kh.tippt = 0; return; } if (document.querySelector("dialog[open]")) { spaeter(); return; } khSucheJetzt(); khTreffer(); }, 250); };
    su.addEventListener("input", spaeter);
    su.addEventListener("blur", () => { if (su.isConnected) khSucheJetzt(); });
    su.addEventListener("keydown", (e) => { if (e.key === "Enter") { khSucheJetzt(); khTreffer(); su.blur(); } });
    seite.addEventListener("click", khKlick);
    if (typeof pkZeigen === "function") pkZeigen(ziel); // Papierkorb und Storniert, wie am PC
    khMalen(); khSchrift();
    if (kh.neu) { kh.neu = false; kalenderVonVorn(); } // Start auf dem Kalender
  }
  function kalenderNeu(ziel) { // zeichne() in buero.js fragt hier zuerst: Steht die Seite schon da, nur neu füllen
    if (!ziel.querySelector(":scope>.kh")) return false;
    if (typeof pkZeigen === "function") pkZeigen(ziel);
    khMalen(); return true;
  }
  function khKlick(e) {
    if (document.querySelector("dialog[open]")) return;
    if (e.target.classList.contains("k-flaeche")) { khSucheJetzt(); kFreieStelle(e.target, e.clientY, KH.px); return; }
    const a = e.target.closest(".kh-ansichten a"); if (a) { khSucheJetzt(); a.href = khAdresse({ ansicht: (a.hash.match(/ansicht=(\w+)/) || ["", ""])[1] }); return; }
    const b = e.target.closest("button"), d = b && b.dataset; if (!b) return;
    if (d.termin) { khSucheJetzt(); terminDialog(d.termin); }
    else if (d.ktag || d.khtag) khZuTag(d.ktag || d.khtag);
    else if (d.khheute != null) { khZuTag(KR.todayISO()); khZurJetztLinie(); }
    else if (d.khl) { khWechsel(); setzeFilter("kalender", { lehrer: kGewaehlteLehrer().join() === d.khl ? "" : d.khl }); }
    else if (d.khalle != null) { kh.kreis = kGewaehlteLehrer()[0]; khWechsel(); setzeFilter("kalender", { lehrer: "" }); }
    else if (d.khweg != null) { khWechsel(); kFilterZuruecksetzen(); }
    else if (d.khfiltern != null) khFiltern();
    else if (d.khsuchezu != null) { kh.suche = false; clearTimeout(kh.tippt); kh.tippt = 0; $("kSuche").value = ""; khWechsel(); setzeFilter("kalender", { ksuche: "" }); }
    else if (d.ksprung) { khWechsel(); kh.suche = false; location.hash = khAdresse({ ansicht: "", tag: khTagWert(d.ksprung), ksuche: "" }); } // eigene Seite: Zurück führt wieder zum Monat oder zur Suche
  }
  // Nur „#kalender“ heißt für buero.js: Er kommt über die Leiste, zeig wieder den zuletzt gemerkten Tag. Führt ein Knopf im Kalender dorthin (heute, Tagesansicht, ohne Filter), darf das nicht gelten
  function khAdresse(aender) { const h = linkMit("kalender", aender); if (h === "#kalender") buKalenderZuletzt = ""; return h; }
  // Heute steht ohne Datum in der Adresse: Am nächsten Morgen öffnet „Kalender“ den neuen Tag, nicht den alten
  const khTagWert = (iso) => iso === KR.todayISO() ? "" : iso;
  function khZuTag(iso) { khSucheJetzt(); setzeFilter("kalender", { tag: khTagWert(iso) }); }
  function khHeute() { // „Kalender“ in der Leiste, wenn man schon dort ist: heute, Tagesansicht, Jetzt-Linie. Filter bleiben (sie stehen in der Zeile unter den Kreisen)
    kh.suche = false; clearTimeout(kh.tippt); kh.tippt = 0; $("kSuche").value = ""; khWechsel();
    setzeFilter("kalender", { tag: "", ansicht: "", ksuche: "" }); window.scrollTo(0, 0); kalenderVonVorn();
  }
  function khFiltern() { khSucheJetzt(); if (!document.querySelector("dialog[open]")) kFilterOeffnen(); }
  // Angefangene Suche in die Adresse (ersetzt sie). Nie bei offenem Fenster: Das hat einen eigenen Eintrag im Verlauf
  function khSucheJetzt() {
    const su = kalenderSeite() && $("kSuche"); if (!su || !kh.tippt || document.querySelector("dialog[open]")) return;
    clearTimeout(kh.tippt); kh.tippt = 0; if (aktuellerBereich().id !== "kalender") return; // Zurück-Taste gleich nach dem Schreiben: Die Adresse gehört schon der anderen Seite
    const neu = linkMit("kalender", { ksuche: su.value.trim() }); if (neu === location.hash) return;
    history.replaceState(null, "", neu); buKalenderZuletzt = neu.split("?")[1] || "";
  }
  function khTreffer() {
    const h = kSuchErgebnis(), z = $("khTreffer"); if (z.innerHTML !== h) z.innerHTML = h;
  }

  /* Blatt „Mehr“: alles, was am PC im Kopf und im Menü „⋯“ steht */
  function kalenderMehr() {
    khSucheJetzt();
    const da = (id) => { const x = BEREICHE.find((y) => y.id === id); return !!x && (!x.wenn || x.wenn()); }, knopf = (attr, t) => `<button type="button" ${attr}>${t}</button>`;
    const dlg = oeffneDialog("Mehr zum Kalender", `<div class="ma-menue">${knopf("data-khm=\"suche\"", "Schüler im Kalender suchen")}<label data-entwurf>Zu einem Tag springen</label>${knopf("data-mamenue=\"absagen\"", "Mehrere Termine absagen")}${typeof nbDarf === "function" && nbDarf() ? knopf("data-mamenue=\"angebote\"", "Freie Termine anbieten") : ""}${da("urlaub") ? knopf("data-khm=\"urlaub\"", "Urlaub") : ""}${da("schichtplan") ? knopf("data-khm=\"schichtplan\"", "Schichtplan") : ""}</div>`, () => {}, "Schließen");
    dlg.classList.add("kh-mehr");
    // Das Datumsfeld kommt erst jetzt dazu: Sonst bekäme es den Cursor und manche Handys klappen gleich den Kalender auf
    const datum = Object.assign(document.createElement("input"), { type: "date", id: "kDatum", value: kTag() }); dlg.querySelector("label").append(datum);
    datum.addEventListener("change", () => { if (datum.value) { const w = datum.value; zuUndDann(dlg, () => khZuTag(w)); } });
    const wege = { suche: () => { kh.suche = true; khMalen(); window.scrollTo(0, 0); $("kSuche").focus(); }, absagen: () => maOeffnen(null) };
    dlg.querySelectorAll("button[data-khm],button[data-mamenue]").forEach((b) => b.addEventListener("click", () => { const w = b.dataset.khm || b.dataset.mamenue; zuUndDann(dlg, wege[w] || (() => { location.hash = "#" + w; })); }));
    dlg.querySelector(".ma-menue button").focus({ preventScroll: true });
  }

  /* Zeichnen */
  // Seitliche Stelle merken. Passt gerade alles ins Bild (quer), gibt es keine: Dann gilt nach dem Zurückdrehen weiter die alte
  function khSeitlich(r) { if (r && r.isConnected && r.clientWidth === kh.raum && r.scrollWidth > r.clientWidth + 1) kh.x = r.scrollLeft; } // raum: Breite beim Zeichnen. Gleich nach dem Drehen steht noch das alte Gitter da, das zählt nicht
  function khMalen() {
    const ansicht = kAnsicht(), tag = kTag(), y = window.scrollY, fokus = khFokus();
    if (kh.ansicht && ansicht !== kh.ansicht) { khWechsel(); kh.x = 0; }
    kh.ansicht = ansicht; kh.tag = KR.todayISO();
    const alt = [$("khRollt"), $("khKoepfe")]; khSeitlich(alt[0]); if (alt[1]) kh.xKopf = alt[1].scrollLeft;
    const schritt = (n) => ansicht === "monat" ? KR.addMonthsISO(tag, n) : ansicht === "jahr" ? KR.addMonthsISO(tag, 12 * n) : KR.addDaysISO(tag, 7 * n), was = { monat: ["r Monat", "r Monat"], jahr: ["s Jahr", "s Jahr"] }[ansicht] || [" Woche", " Woche"];
    $("khZeile").innerHTML = `<nav class="kh-ansichten" aria-label="Ansicht">${K_ANSICHTEN.map(([id, n]) => `<a href="${linkMit("kalender", { ansicht: id === "tag" ? "" : id })}"${id === ansicht ? ' aria-current="page"' : ""}><span>${n}</span></a>`).join("")}</nav>
      <button type="button" class="kh-ik" data-ktag="${schritt(-1)}" aria-label="Vorige${was[0]}">${SYM.zurueck}</button><button type="button" class="kh-ik" data-ktag="${schritt(1)}" aria-label="Nächste${was[1]}">${SYM.weiter}</button>
      <button type="button" class="kh-ik" id="kMehr" aria-haspopup="dialog" aria-label="Mehr zum Kalender">${SYM.mehrdazu}</button>`;
    const su = $("kSuche"), q = fristenParam("ksuche");
    if (!kh.tippt && su.value.trim() !== q.trim()) su.value = q;
    $("khSuche").hidden = !(kh.suche || q); khTreffer();
    $("khInhalt").innerHTML = ansicht === "tag" ? khTag(tag) : ansicht === "woche" ? khWoche(tag) : ansicht === "monat" ? khMonat(tag) : khJahr(tag);
    const st = $("khStand"), text = $("titel").textContent; if (st.textContent !== text) st.textContent = text; // Vorlese-Programme sagen den neuen Tag
    const rollt = $("khRollt"), koepfe = $("khKoepfe");
    if (rollt) { kh.raum = rollt.clientWidth; rollt.scrollLeft = kh.x; rollt.addEventListener("scroll", () => khSeitlich(rollt), { passive: true }); }
    if (koepfe) {
      const zusammen = !koepfe.dataset.eigen; koepfe.scrollLeft = zusammen ? kh.x : kh.xKopf;
      if (zusammen) { const mit = (a, b) => a.addEventListener("scroll", () => { if (Math.abs(a.scrollLeft - b.scrollLeft) > .5) b.scrollLeft = a.scrollLeft; }, { passive: true }); mit(rollt, koepfe); mit(koepfe, rollt); }
      else { const g = koepfe.querySelector('[aria-pressed="true"]'); if (g) { const l = g.offsetLeft - koepfe.offsetLeft; if (l < koepfe.scrollLeft || l + g.offsetWidth > koepfe.scrollLeft + koepfe.clientWidth) koepfe.scrollLeft = l - 40; } }
    }
    const klebt = document.querySelector(".kh-klebt"), reihe = klebt && klebt.querySelector(".kh-kopfreihe"); if (klebt) klebt.style.setProperty("--kh-weg", (reihe ? reihe.offsetTop : klebt.offsetHeight) + "px"); // flach quer: Nur die Köpfe bleiben stehen, was darüber steht, rollt weg
    khUhr(true);
    for (const wo of fokus) { const f = [...kalenderSeite().querySelectorAll(wo)].find((x) => x.checkVisibility()); if (f) { f.focus({ preventScroll: true }); break; } }
    if (window.scrollY !== y) window.scrollTo(0, y);
  }
  // Tastatur und Vorlese-Programm: Derselbe Knopf behält nach dem Neuzeichnen den Fokus. Gibt es ihn nicht mehr („Heute“, „Alle zeigen“), bekommt ihn der Knopf, um den es ging. Immer nur einer aus der Liste, der erste, den es gibt
  function khFokus() {
    const a = document.activeElement; if (!a || !a.closest || !a.closest("#khInhalt,#khZeile,#khSuche,#khTreffer") || a.id === "kSuche") return [];
    const n = ["khtag", "khl", "termin"].find((x) => a.dataset[x]), kreis = a.dataset.khalle != null && kh.kreis;
    return [a.dataset.ktag ? `[aria-label="${a.getAttribute("aria-label")}"]` : n ? `[data-${n}="${CSS.escape(a.dataset[n])}"]` : a.id ? "#" + a.id : "", kreis && `[data-khl="${CSS.escape(kreis)}"]`, a.dataset.khsuchezu != null && "#kMehr", '[data-khtag][aria-pressed="true"]', ".kh-ansichten [aria-current]"].filter(Boolean);
  }
  // Was gerade gefiltert ist, als eine Zeile. Ein einzelner Fahrlehrer steht mit seiner Zahl da
  function khFilterZeile(ansicht, einer, termine) {
    const marken = kFilterStand(ansicht).marken, woche = ansicht === "woche", rest = marken.filter((m) => m.id !== "lehrer" && m.id !== "wl");
    if (!marken.length) return "";
    const worte = marken.map((m) => {
      if (m.id === "wl") return m.text.replace("Fahrlehrer: ", "");
      if (m.id === "lehrer" && einer) return (einer.name || einer.email) + (ansicht === "tag" ? ", " + mz(termine, "Termin", "Termine") : "");
      return m.text.replace("Fahrlehrer: keiner", "Kein Fahrlehrer").replace("Auto: keins", "kein Auto").replace("Terminart: keine", "keine Terminart").replace(/^(Fahrlehrer|Autos|Terminarten): (\d+ von \d+)$/, "$2 $1").replace(/( von \d+ Fahrlehrer)$/, "$1n").replace(/^(Auto|Terminart): /, "");
    });
    const weg = rest.length || (!woche && !einer) ? '<button type="button" class="kh-text" data-khweg>Zurücksetzen</button>' : "";
    return `<div class="kh-filter"><span>${esc(worte.join(", "))}</span>${woche && !weg ? '<button type="button" class="kh-text" data-khfiltern>Wechseln</button>' : ""}${weg || (einer && !woche ? '<button type="button" class="kh-text" data-khalle>Alle zeigen</button>' : "")}</div>`;
  }
  // Ein Satz, wenn nichts zu sehen ist. „Kein Termin“ steht nur da, wenn das auch stimmt
  function khSatz(ansicht, von, bis, spalten, gezeigt) {
    const satz = (t) => `<p class="kh-satz">${t}</p>`, wo = ansicht === "tag" ? "An diesem Tag" : ansicht === "woche" ? "In dieser Woche" : "Hier";
    if (!S.lehrer.some((l) => l.aktiv !== false && (spalten || l.rolle !== "super_admin"))) return satz("Noch kein Fahrlehrer vorhanden. Lege unter „Mehr“, „Fahrlehrer & Büro“ zuerst einen an.");
    if (!spalten) return satz("Kein Fahrlehrer gewählt. Oben auf „Zurücksetzen“ tippen, dann sind alle wieder da.");
    if (kArtAktiv().includes(K_ART_KEINE)) return satz("Alle Terminarten sind ausgeblendet. Oben im Filter wieder auswählen.");
    const autos = S.fahrzeuge.filter((f) => f.aktiv !== false); if (kAutoWahl().length && autos.length && !autos.some((f) => kAutoWahl().includes(f.id))) return satz("Kein Auto gewählt: Es werden keine Termine gezeigt. Oben im Filter wieder auswählen.");
    const grenze = KR.addDaysISO(KR.dateISO(S.geladenAm), -DATEN_TAGE);
    if (bis < grenze) return satz(`So weit zurück lädt das Büro keine Termine, nur ab dem ${tagMonat(grenze)}. Ältere Stunden stehen in der Akte des Schülers.`);
    if (von < grenze && ansicht !== "jahr") return satz(`Termine sind erst ab dem ${tagMonat(grenze)} geladen.`);
    if (gezeigt || ansicht === "monat" || ansicht === "jahr") return "";
    if (S.ladeFehlerGemeldet) return satz(`${wo} ist nichts zu sehen. Gerade ohne Verbindung, das ist der Stand von ${S.geladenAm.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr.`);
    if (kFilterStand(ansicht).anzahl) return satz(`${wo} gibt es mit diesem Filter keinen Termin.`);
    // ohne Uhrzeit, ohne Fahrlehrer oder bei einem abgeschalteten: Der Kalender zeigt sie nicht, auch am PC. Der Satz nennt nur, was wirklich zutrifft
    const weg = ansicht === "tag" ? kTermineAm(von) : [], bei = (t) => S.lehrer.find((l) => l.id === t.fahrlehrer_id), n = weg.length;
    const grund = [weg.some((t) => !t.von) && "keine Uhrzeit", weg.some((t) => !bei(t)) && "keinen Fahrlehrer", weg.some((t) => bei(t) && bei(t).aktiv === false) && "einen Fahrlehrer, der nicht mehr aktiv ist"].filter(Boolean).join(" oder ");
    return satz(n && grund ? `${wo} ${n === 1 ? "hat 1 Termin" : `haben ${n} Termine`} ${grund}, deshalb ${n === 1 ? "steht er" : "stehen sie"} hier nicht.` : `${wo} steht kein Termin im Kalender.`);
  }
  // Was gefiltert ist, steht unter den Kreisen: So bleiben sie beim Tippen stehen, und der zweite Tipp an derselben Stelle zeigt wieder alle
  function khTag(tag) {
    const gewaehlt = kGewaehlteLehrer(), termine = kTermineAm(tag), heute = KR.todayISO(), montag = montagVon(tag);
    // Wie bei den Kreisen auf „Heute“: Der Super-Admin steht nur da, wenn er an dem Tag etwas hat oder gewählt ist
    const ohneLeere = (l) => l.filter((x) => x.rolle !== "super_admin" || S.termine.some((t) => t.datum === tag && t.fahrlehrer_id === x.id));
    const lehrer = gewaehlt.length ? kLehrerListe() : ohneLeere(kLehrerListe()), einer = gewaehlt.length && lehrer.length === 1 ? lehrer[0] : null;
    khBereich(termine, tag === heute);
    const spalten = lehrer.map((l) => ({ lehrer: l.id, datum: tag, termine: termine.filter((t) => t.fahrlehrer_id === l.id && t.von) })), zahl = (s) => s.termine.filter((t) => t.art !== "block").length;
    const m = khMasse(spalten, !!einer), kreise = einer ? ohneLeere(S.lehrer.filter((l) => l.aktiv !== false)) : lehrer; if (einer && !kreise.includes(einer)) kreise.push(einer);
    const kopf = kreise.map((l) => {
      const s = spalten.find((x) => x.lehrer === l.id), an = !!einer && l === einer, name = l.name || l.email || "", teile = lehrerKurz(l).match(/^(.*?)( \S\.)?$/);
      return `<button type="button" data-khl="${esc(l.id)}" aria-pressed="${an}" aria-label="${esc(an ? `${name}, alle Fahrlehrer zeigen` : `${name}${s ? ", " + mz(zahl(s), "Termin", "Termine") : ""}, nur diesen Kalender zeigen`)}"><span class="kh-fl"><span class="kh-kreis">${esc(lehrerKuerzel(l))}</span><span class="kh-name"><span>${esc(teile[1])}</span>${esc(teile[2] || "")}</span></span></button>`;
    }).join("");
    const streifen = Array.from({ length: 7 }, (_, i) => { const d = KR.addDaysISO(montag, i); return `<button type="button" data-khtag="${d}"${d === heute ? ' class="heute"' : ""} aria-pressed="${d === tag}" aria-label="${esc(lang(d, { weekday: "long", day: "numeric", month: "long" }))}${d === heute ? ", heute" : ""}">${WOCHENTAGE_KURZ[i]}<b>${Number(d.slice(8))}</b></button>`; }).join("");
    return `<div class="kh-klebt"><div class="kh-woche" role="group" aria-label="Tag wählen">${streifen}</div>
        ${khKoepfe(kopf, einer ? khMasse(kreise.map(() => ({ termine: [] })), false).breiten : m.breiten, !!einer, tag !== heute)}${khFilterZeile("tag", einer, einer ? zahl(spalten[0]) : 0)}</div>
      ${khSatz("tag", tag, tag, lehrer.length, spalten.some((s) => s.termine.length))}${khGitter(spalten, m, tag === heute, !!einer)}`;
  }
  function khWoche(tag) {
    const wer = kWocheLehrer(), montag = montagVon(tag), sonntag = KR.addDaysISO(montag, 6), heute = KR.todayISO(), termine = kTermineWoche(wer, montag);
    const l = wer && wer.rolle === "super_admin" && !termine.length && !S.lehrer.some((x) => x.aktiv !== false && x.rolle !== "super_admin") ? null : wer; // wie am Tag: noch kein Fahrlehrer da
    khBereich(termine, heute >= montag && heute <= sonntag);
    const spalten = l ? Array.from({ length: 7 }, (_, i) => { const d = KR.addDaysISO(montag, i); return { lehrer: l.id, datum: d, termine: termine.filter((t) => t.datum === d && t.von) }; }) : [], m = khMasse(spalten, false);
    const kopf = spalten.map((s, i) => `<div class="kh-wtag${s.datum === heute ? " heute" : ""}"><span class="h-vorlesen">${esc(lang(s.datum, { weekday: "long", day: "numeric", month: "long" }))}</span><span aria-hidden="true">${WOCHENTAGE_KURZ[i]}</span><b aria-hidden="true">${Number(s.datum.slice(8))}</b><span>${mz(s.termine.filter((t) => t.art !== "block").length, "Termin", "Termine")}</span></div>`).join("");
    return `<div class="kh-klebt">${khFilterZeile("woche", l, 0)}${khKoepfe(kopf, m.breiten, false, !(heute >= montag && heute <= sonntag))}</div>${khSatz("woche", montag, sonntag, spalten.length, termine.some((t) => t.von))}${khGitter(spalten, m, false, false)}`;
  }
  // Köpfe stehen über ihren Spalten. Links daneben, über den Uhrzeiten, ist Platz für „Heute“
  function khKoepfe(kopf, breiten, eigen, heuteKnopf) {
    if (!kopf) return "";
    return `<div class="kh-kopfreihe">${heuteKnopf ? '<button type="button" class="kh-heute" data-khheute>Heute</button>' : ""}<div class="kh-koepfe" id="khKoepfe"${eigen ? " data-eigen" : ""}><div class="kh-reihe" style="grid-template-columns:${breiten.map((b) => b.toFixed(2) + "px").join(" ")}">${kopf}</div></div></div>`;
  }
  // Bereich des Tages wie am PC. Über Mitternacht zählt bis 24 Uhr, ohne Ende 45 Minuten
  // Ist heute dabei, gehört auch die jetzige Stunde dazu, sonst fehlte früh und spät die Jetzt-Linie. Von 0 bis 5 Uhr nicht: Das wären nur leere Stunden
  const KH_FRUEH = 300;
  function khBereich(termine, heuteDabei) { const j = KR.hm2min(agJetztUhr()); kBereichSetzen(termine.filter((t) => t.von).map((t) => { const s = spanne(t); return { von: hm(s.von), bis: hm(Math.min(s.bis, 1440)) }; }).concat(heuteDabei && j >= KH_FRUEH ? { von: hm(j), bis: hm(j + 1) } : [])); }
  // Nebeneinander: Überschneidungen (Regel vom PC, KR.spaltenLayout) und kurze Termine, deren Block (mindestens 44 px) sonst in den nächsten ragt
  function khLayout(termine) {
    if (!kfDa()) return new Map();
    return KR.spaltenLayout(termine.map((t) => { const s = spanne(t); return { id: t.id, von: hm(s.von), bis: hm(Math.max(s.bis, s.von + Math.ceil(KH.tipp / KH.px))) }; }));
  }
  // Breite je Spalte. Passen alle, füllen sie die Breite. Sonst rollt nur das Gitter seitlich, und die letzte Spalte schaut deutlich angeschnitten hervor
  function khMasse(spalten, einer) {
    const da = document.documentElement.clientWidth - KH.achse, frei = da - khRand(), n = spalten.length || 1;
    const lays = spalten.map((s) => khLayout(s.termine)), noetig = lays.map((l) => { const x = Math.max(1, ...[...l.values()].map((v) => v.spalten)); return x > 1 ? x * KH.halb : 0; });
    if (einer || n === 1) return { lays, breiten: [Math.max(frei, noetig[0] || 0)] };
    let g = 0; for (let i = 0; i < 4; i++) { const fest = noetig.filter((b) => b > g), rest = n - fest.length; g = rest ? (frei - (n - 1) * KH.luecke - fest.reduce((a, b) => a + b, 0)) / rest : KH.spalte; }
    const breiten = (x) => noetig.map((b) => Math.max(x, b)), summe = (l) => l.reduce((a, b) => a + b + KH.luecke, -KH.luecke);
    if (g >= KH.spalte - .1 && summe(breiten(g)) <= frei + .5) return { lays, breiten: breiten(g) };
    for (let x = KH.spalte; x <= 120; x += .5) { let links = 0; for (const b of breiten(x)) { if (links + b > da) { const t = (da - links) / b; if (t >= .3 && t <= .7) return { lays, breiten: breiten(x), rollt: true }; break; } links += b + KH.luecke; } }
    return { lays, breiten: breiten(KH.spalte + 12), rollt: true };
  }
  function khGitter(spalten, m, jetzt, einer) {
    if (!spalten.length) return "";
    const h = (K_ENDE - K_START) * KH.px, heute = KR.todayISO(), std = [];
    for (let x = K_START; x <= K_ENDE; x += 60) std.push(`<div class="kh-stunde" data-khmin="${x}" style="top:${(KH.oben + (x - K_START) * KH.px).toFixed(1)}px"><span>${KR.pad2(x / 60)}</span></div>`);
    let unten = h;
    const inhalt = spalten.map((s, i) => {
      const l = s.termine.slice().sort((a, b) => uhr(a.von).localeCompare(uhr(b.von)) || uhr(a.bis).localeCompare(uhr(b.bis)));
      return `<div class="k-spalte${s.datum === heute ? " heute" : ""}"><div class="k-flaeche" data-lehrer="${esc(s.lehrer)}" data-datum="${esc(s.datum)}" style="height:${h}px">${!jetzt && s.datum === heute ? '<i class="kh-strich" data-khjetzt></i>' : ""}${l.map((t) => { const b = khBlock(t, m.lays[i].get(t.id), m.breiten[i], einer); unten = Math.max(unten, b.unten); return b.html; }).join("")}</div></div>`;
    }).join("");
    const linie = jetzt || spalten.some((s) => s.datum === heute) ? `<div class="kh-jetzt${jetzt ? "" : " nur-uhr"}" data-khjetzt><span></span></div>` : "";
    return `<div class="kh-gitter${m.rollt ? " kh-weiter" : ""}">${std.join("")}${linie}<div class="kh-rollt" id="khRollt"><div class="kh-reihe" style="grid-template-columns:${m.breiten.map((b) => b.toFixed(2) + "px").join(" ")};height:${Math.ceil(unten)}px">${inhalt}</div></div></div>`;
  }
  // Lage eines Blocks: aus = findet nicht statt, sonst vorbei, laeuft, kommt
  function khLage(t, s) {
    const heute = KR.todayISO(), j = KR.hm2min(agJetztUhr());
    if (FAELLT_AUS.includes(terminStatus(t))) return "aus";
    return t.datum < heute ? "vorbei" : t.datum > heute ? "kommt" : s.bis <= j ? "vorbei" : s.von <= j ? "laeuft" : "kommt";
  }
  /* Ein Termin. Alles, was die Farbe sagt, steht auch als Wort da, das Wichtigste zuerst: ausgefallen, Prüfung, Überschneidung, Zahlung, andere Art, Notiz.
     Schmal (unter 130 px): Vorname, Nachname, Uhrzeit, kurze Wörter. Breit: ganze Uhrzeit, Auto und ganze Wörter. Reicht die Höhe nicht, entfällt zuerst die Uhrzeit (die Stelle zeigt sie),
     dann steht der Name auf einer Zeile, dann rücken die Zeilen zusammen, dann steht für die Überschneidung das Zeichen ⇄ vom PC neben dem Namen. Kein Wort fällt still weg: „+1“ sagt, dass noch eins fehlt. */
  function khBlock(t, lay, spalte, einer) {
    const s = spanne(t), i = kTerminInfo(t), sperre = t.art === "block", n = lay ? lay.spalten : 1, w = (spalte - (n - 1) * 3) / n, h = Math.max((s.bis - s.von) * KH.px - 2, KH.tipp), oben = (s.von - K_START) * KH.px;
    const art = ARTEN[t.art] || t.art || "Termin", note = sperre && i.name !== art ? i.name : "", name = sperre ? "Blockiert" : i.name || art, aus = FAELLT_AUS.includes(terminStatus(t)) ? terminStatus(t) : "", auto = terminAutoName(t);
    const zeit = t.bis ? `${uhr(t.von)} bis ${uhr(t.bis)}` : `ab ${uhr(t.von)}`, zeigArt = !sperre && name !== art && (einer || t.art !== "fahrstunde"), breit = w >= KH.breit, lage = khLage(t, s);
    const laut = [zeit, name, note, name !== art && !sperre && art, aus, lage === "laeuft" && "läuft gerade", auto, i.gesperrt && "Zahlung ausstehend", i.kf && "Überschneidung", lehrerText(t.fahrlehrer_id)].filter(Boolean).join(", ");
    const kurz = h < 60, platz = Math.floor((h - (kurz ? 3 : 10)) / (kurz ? 16 : breit ? 19 : 17)), enge = Math.floor((h - 1) / KH.dicht), innen = w - (breit ? 22 : w < 80 ? 8 : 10) - (sperre ? 2 : 0), person = !sperre && !!(schuelerName(t.schueler_id) || t.interessent_name);
    const px = breit ? kurz ? { b: 15, w: 14 } : { b: 16, w: 15 } : { b: 14, w: 13 };
    // Jedes Wort: [Fassungen von lang nach kurz, Klasse]
    const artWort = [[...(breit ? [art] : []), KH_KURZ[t.art] || art], ""], pruefung = t.art === "pruefung";
    const worte = [aus && [[...(breit ? [aus] : []), KH_AUS[aus] || aus], ""], zeigArt && pruefung && artWort, i.kf && [[...(breit ? ["Überschneidung"] : []), "Konflikt"], "gelb kf-zeichen kf-ecke"],
      i.gesperrt && [[...(breit ? ["Zahlung ausstehend", "Zahlung offen"] : []), "unbezahlt"], "rot"], zeigArt && !pruefung && artWort, note && [[note], platz > 4 ? "still umbruch" : "still"]].filter(Boolean);
    const span = (c, x) => `<span class="${c}">${x}</span>`, wort = ([x, c]) => span("kh-w" + (c ? " " + c : ""), esc(x)), zeile = (l) => l.length > 1 ? span("kh-zusammen", l.map(wort).join("")) : wort(l[0]);
    const zeitHtml = (x) => span("k-zeit" + (messen(x, px.w === 13 ? 14 : px.w, 400) > innen ? " eng" : ""), esc(x));
    const namen = (zwei, raum = innen) => khName(name, person, raum, zwei, px.b), nameHtml = (l) => l.map(([x, eng]) => `<b class="k-name${eng ? " eng" : ""}">${esc(x)}</b>`).join("");
    // Wörter auf höchstens max Zeilen: jedes für sich, sonst kurze nebeneinander. null = passt nicht
    const reihen = (l, max, g = px.w) => {
      const b = (x) => messen(x, g, 600), aufJeEine = l.map(([f, c]) => [[f.find((x) => b(x) <= innen) || f[f.length - 1], c]]); if (l.length <= max) return aufJeEine;
      const aus = []; let frei = 0; for (const [f, c] of l) { const x = f[f.length - 1], m = b(x); if (aus.length && m + 8 <= frei) { aus[aus.length - 1].push([x, c]); frei -= m + 8; } else { aus.push([[x, c]]); frei = innen - m; } }
      return aus.length <= max ? aus : null;
    };
    // Versuche von schön nach eng, der erste gilt, in den alles passt. w = Zeilen mit Wörtern oder null
    const bau = (kopf, w) => w ? kopf + w.map(zeile).join("") : "", eine = namen(false), versuche = [];
    if (breit) {
      const beides = auto && messen(`${zeit}, ${auto}`, px.w, 400) <= innen ? `${zeit}, ${auto}` : "", mitte = zeitHtml(beides || zeit), zwei = namen(true);
      if (messen(name, px.b, 700) > innen && zwei.length > 1 && platz >= 3 + worte.length) versuche.push(() => bau(nameHtml(zwei) + mitte, reihen(worte, platz - 3)));
      if (auto && !beides && platz >= 3 + worte.length) versuche.push(() => bau(nameHtml(eine) + mitte + zeitHtml(auto), reihen(worte, platz - 3)));
      versuche.push(() => bau(nameHtml(eine) + mitte, reihen(worte, platz - 2)));
      versuche.push(() => { // wenig Höhe: Uhrzeit und Wörter nebeneinander
        const l = worte.map(([f, c]) => [f[f.length - 1], c]), z = [zeit, uhr(t.von)].find((x) => messen(x, px.w, 400) + l.reduce((a, [y]) => a + messen(y, px.w, 600) + 8, 0) <= innen);
        return z ? nameHtml(eine) + span("kh-zusammen", zeitHtml(z) + l.map(wort).join("")) : "";
      });
    } else for (const l of [namen(true), eine]) versuche.push(() => { const w = reihen(worte, platz - l.length); return bau(nameHtml(l) + (w && l.length + w.length < platz ? zeitHtml(uhr(t.von)) : ""), w); });
    versuche.push(() => bau(nameHtml(eine), reihen(worte, platz - 1)));
    const locker = versuche.length, neben = (x, c, l) => bau(span("kh-oben", nameHtml(namen(false, innen - 4 - messen(x, 13, 600))) + wort([x, c])), reihen(l, enge - 1, 13));
    versuche.push(() => bau(nameHtml(eine), reihen(worte, enge - 1, 13)));
    if (i.kf) versuche.push(() => neben("⇄", "gelb", worte.filter((x) => !/kf-ecke/.test(x[1]))));
    for (let k = worte.length - 1; k > 0; k--) versuche.push(() => neben("+" + (worte.length - k), "", worte.slice(0, k)));
    let r = "", v = 0; while (!r && v < versuche.length) r = versuche[v++]();
    const dicht = v > locker;
    const lage2 = n > 1 ? `left:${(lay.spalte * (w + 3)).toFixed(1)}px;width:${w.toFixed(1)}px` : "left:0;right:0";
    return { unten: oben + h, html: `<button type="button" class="k-termin kh-block ${lage}${sperre ? " block" : ""}${i.gesperrt ? " gesperrt" : ""}${i.kf ? " kf-ueber" : ""}${n > 1 ? " k-schmal" : ""}${breit ? " breit" : w < 80 ? " knapp" : ""}${kurz ? " kurz" : ""}${dicht ? " dicht" : ""}" data-termin="${esc(t.id)}"${i.gesperrt ? " data-zahlung-hinweis" : ""} style="top:${oben.toFixed(1)}px;height:${h.toFixed(1)}px;${lage2}" aria-label="${esc(laut)}">${r}</button>` };
  }
  // Name in höchstens zwei Zeilen: Vorname, Nachname. Ist nur eine frei: „Paul P.“. Passt ein Teil nicht, wird er erst enger (13 px), dann abgekürzt („Zimmerm.“), nie mitten im Wort mit drei Punkten.
  // Ganz steht er im Vorlese-Text und im Termin. Notizen brechen am Wort um. Ergebnis: [[Text, eng], …]
  function khName(name, person, innen, zwei, px) {
    const eng = (x) => messen(x, px, 700) > innen, passt = (x) => messen(x, 13, 700) - x.length * .325 <= innen, fertig = (l) => l.map((x) => [x, eng(x)]), w = name.trim().split(/\s+/);
    const kuerze = (x) => { if (!person || passt(x)) return x; let k = x; while (k.length > 3 && !passt(k + ".")) k = k.slice(0, -1).replace(/[^\p{L}]+$/u, ""); return k + "."; };
    if (w.length < 2) return fertig([kuerze(name)]);
    if (!person) { let a = w[0], k = 1; while (k < w.length && passt(a + " " + w[k])) a += " " + w[k++]; return fertig(zwei && k < w.length ? [a, w.slice(k).join(" ")] : [zwei ? a : name]); }
    const nach = w[w.length - 1], alle = w.slice(0, -1).join(" "), vor = passt(alle) ? alle : passt(w[0]) ? w[0] : kuerze(w[0].split("-")[0]);
    if (zwei) return fertig([vor, kuerze(nach)]);
    return fertig([passt(name) ? name : passt(`${vor} ${nach[0]}.`) ? `${vor} ${nach[0]}.` : vor]);
  }
  function lehrerKuerzel(l) { return kuerzel(String(l.name || l.email || "").replace(LEHRER_VORNE, "")); }
  /* Monat und Jahr: dieselben Tage, Zahlen und Farben wie am PC (kalenderMonat, kalenderJahr in buero.js), nur ohne den Kopf vom PC */
  function khAusPc(html, wo) { const t = document.createElement("template"); t.innerHTML = html; return t.content.querySelector(wo); }
  function khOben(ansicht, von, bis) {
    const l = kLehrerListe(), heute = KR.todayISO(), drin = heute >= von && heute <= bis, zeile = khFilterZeile(ansicht, kGewaehlteLehrer().length && l.length === 1 ? l[0] : null, 0);
    return zeile + (drin ? "" : `<div class="kh-filter"><span>Heute ist der ${tagMonat(heute)}.</span><button type="button" class="kh-text" data-khheute>Zu heute</button></div>`) + khSatz(ansicht, von, bis, l.length, 1);
  }
  function khMonat(tag) {
    const m = khAusPc(kalenderMonat(tag), ".monat"), von = tag.slice(0, 8) + "01", bis = KR.addDaysISO(KR.addMonthsISO(von, 1), -1), doppelt = (k, g) => `<span class="kh-knapp">${k}</span><span class="kh-lang">${g}</span>`;
    m.querySelectorAll(".m-tag").forEach((b) => {
      const a = b.querySelector(".m-anz"), u = b.querySelector(".m-ue"); if (!a) return;
      const n = parseInt(a.textContent, 10), ue = parseFloat(u.textContent), g = mz(n, "Termin", "Termine");
      a.innerHTML = doppelt(n, g); u.innerHTML = doppelt(Math.round(ue) + " UE", ueText(ue) + " UE");
      b.setAttribute("aria-label", `${lang(b.dataset.ksprung, { weekday: "long", day: "numeric", month: "long" })}, ${g}, ${ueText(ue)} UE`);
    });
    return `${khOben("monat", von, bis)}<div class="kh-monat">${m.outerHTML}<p class="h-erklaert"><span class="kh-knapp">Unter jedem Tag: Zahl der Termine und die UE, gerundet. </span>Je voller der Tag, desto kräftiger die Farbe. Tippe auf einen Tag, um ihn zu öffnen.</p></div>`;
  }
  function khJahr(tag) {
    const j = tag.slice(0, 4), grenze = KR.addDaysISO(KR.dateISO(S.geladenAm), -DATEN_TAGE);
    return `${khOben("jahr", j + "-01-01", j + "-12-31")}<div class="kh-jahr"><p class="h-erklaert">Je voller der Tag, desto kräftiger die Farbe. Tippe auf einen Tag oder auf den Namen des Monats, um ihn zu öffnen.${grenze > j + "-01-01" ? ` Termine sind ab dem ${tagMonat(grenze)} geladen.` : ""}</p>${khAusPc(kalenderJahr(tag), ".jahr").outerHTML}</div>`;
  }

  /* Uhr: Linie, Uhrzeit und „läuft“ wandern jede Minute mit, ohne die Seite neu zu zeichnen. Nach Mitternacht kommt der neue Tag */
  function khUhr(gerade) {
    clearTimeout(kh.uhr); if (!istHandy() || !kalenderSeite()) return;
    kh.uhr = setTimeout(khUhr, 60000 - (Date.now() % 60000) + 50);
    if (gerade !== true && KR.todayISO() !== kh.tag) { if (document.querySelector("dialog[open]") || kh.tippt) return; zeichne(); return; }
    const jetzt = agJetztUhr(), j = KR.hm2min(jetzt), oben = (j - K_START) * KH.px, da = j >= K_START && j <= K_ENDE, linien = document.querySelectorAll("[data-khjetzt]");
    if (!da && gerade !== true && linien.length && j >= KH_FRUEH && !document.querySelector("dialog[open]") && !kh.tippt) { zeichne(); return; } // die Uhr läuft über den Rand des Kalenders: eine Stunde mehr
    linien.forEach((x) => { x.hidden = !da; x.style.top = (oben + (x.classList.contains("kh-strich") ? 0 : KH.oben) - 1).toFixed(1) + "px"; const u = x.querySelector("span"); if (u) u.textContent = uhr(jetzt); });
    document.querySelectorAll(".kh-stunde").forEach((x) => { x.classList.toggle("verdeckt", da && linien.length > 0 && Math.abs(Number(x.dataset.khmin) - j) * KH.px < 21); });
    if (gerade !== true) document.querySelectorAll("#khInhalt .k-termin").forEach((b) => { const t = S.termine.find((x) => x.id === b.dataset.termin); if (!t) return; const l = khLage(t, spanne(t)); if (!b.classList.contains(l)) { b.classList.remove("vorbei", "laeuft", "kommt"); b.classList.add(l); } });
  }
  // Neue Seite (nicht Zurück): seitlich von vorn, bei heute zur Jetzt-Linie, in der Woche zum gewählten Tag, im Jahr zum gewählten Monat
  function kalenderVonVorn() {
    if (!kalenderSeite()) return;
    const r = $("khRollt"), k = $("khKoepfe"), tag = kTag(); kh.neu = false; kh.x = 0;
    if (r && kAnsicht() === "woche") { const s = r.querySelector(`.k-flaeche[data-datum="${tag}"]`); if (s) kh.x = Math.max(0, s.parentElement.offsetLeft - 28); } // der Tag davor schaut ein Stück hervor
    if (r) { r.scrollLeft = kh.x; if (k && !k.dataset.eigen) k.scrollLeft = kh.x; kh.x = r.scrollLeft; }
    if (kAnsicht() === "jahr") { const m = document.querySelectorAll("#khInhalt .j-monat")[Number(tag.slice(5, 7)) - 1], z = $("khZeile"); if (m && $("khSuche").hidden) { const unten = m.getBoundingClientRect().bottom, frei = leiste.getBoundingClientRect().top; if (unten > frei) window.scrollTo(0, window.scrollY + m.getBoundingClientRect().top - (getComputedStyle(z).position === "sticky" ? z.offsetHeight : 0)); } }
    khZurJetztLinie();
  }
  const khKlebtHoch = () => { const k = document.querySelector(".kh-klebt"); return k && getComputedStyle(k).position === "sticky" ? k.offsetHeight + parseFloat(getComputedStyle(k).top) : 0; };
  function khZurJetztLinie() { // rollt nur, wenn die Linie nicht schon gut zu sehen ist
    const j = document.querySelector(".kh-jetzt:not([hidden])"); if (!j || !$("khSuche").hidden) return; // eine offene Suche bleibt oben stehen
    const y = j.getBoundingClientRect().top, unten = leiste.getBoundingClientRect().top, k = khKlebtHoch();
    if (y > unten - 120) window.scrollTo(0, window.scrollY + y - k - (unten - k) * .3);
  }
  // Drehen: Welche Uhrzeit steht oben im Bild? Geht für beide Fassungen (Handy und PC), null = noch über dem Kalender
  function khOrt() { const g = document.querySelector("#ansicht .kh-gitter"), a = g ? null : document.querySelector("#ansicht .kalender .k-achse"); return g ? { oben: g.getBoundingClientRect().top + KH.oben, px: KH.px, rand: khKlebtHoch() } : a ? { oben: a.getBoundingClientRect().top, px: K_PX, rand: 0 } : null; }
  function khMinuteOben() { if (document.body.dataset.bereich !== "kalender") return null; const o = khOrt(); return o && o.oben < o.rand - 1 ? K_START + (o.rand - o.oben) / o.px : null; }
  function khZuMinute(halt) { const o = halt.m == null ? null : khOrt(); window.scrollTo(0, o ? window.scrollY + o.oben + (halt.m - K_START) * o.px - o.rand : halt.y); }
  // Drucken: Auf Papier kommt die gewohnte Kalender-Seite, danach steht die Handy-Ansicht wieder an derselben Stelle
  let druckStelle = 0;
  function drucken(an) {
    if (druckt === an) return;
    const da = handy && kalenderCss && S.geladenAm && document.body.dataset.bereich === "kalender";
    if (da && an) { khSucheJetzt(); druckStelle = gerollt ? gerollt.y : window.scrollY; } // zuletzt gemeldete Stelle: Im Druck ist der Kalender schon ausgeblendet, der Browser steht dann oben
    druckt = an; if (!da) return;
    zeichne(); if (!an) window.scrollTo(0, druckStelle);
  }

  /* ---------- Gespräch zu einer Aufgabe (ein Büro-Fenster in voller Größe) ---------- */
  function fakten(x) { // höchstens zwei: nächste Prüfung, Termin heute
    const h = KR.todayISO(), l = [], bei = (id) => " " + beiLehrer(id);
    const p = S.pruefungstermine.filter((y) => y.schueler_id === x.id && y.status === "geplant" && y.datum >= h).sort((a, b) => (a.datum + uhr(a.von)).localeCompare(b.datum + uhr(b.von)))[0];
    if (p) l.push(`${p.art === "praxis" ? "Praxisprüfung" : "Theorieprüfung"} ${p.datum === h ? "heute" : `am ${wochentag(p.datum)}, ${kurzDatum(p.datum)}`}${p.von ? ", " + uhr(p.von) + " Uhr" : ""}${bei(p.fahrlehrer_id)}`);
    const t = termineHeute().filter((y) => y.schueler_id === x.id && !FAELLT_AUS.includes(terminStatus(y)) && !(p && p.datum === h && y.art === "pruefung"));
    const n = t.find((y) => lage(y) !== "vorbei") || t[t.length - 1];
    if (n) l.push(`Heute ${n.von ? uhr(n.von) + (n.bis ? " bis " + uhr(n.bis) : "") + " Uhr " : ""}${ARTEN[n.art] || "Termin"}${bei(n.fahrlehrer_id)}${lage(n) === "vorbei" ? ", schon vorbei" : lage(n) === "laeuft" ? ", läuft gerade" : ""}`);
    return l;
  }
  function gespraech(id) {
    const a = S.aufgaben.find((x) => x.id === id);
    if (!a || document.querySelector("dialog[open]")) return;
    const x = schuelerVon(a.schueler_id), st = aufgabeStufe(a), farbe = st === "rot" ? "rot" : st === "heute" ? "gelb" : "", name = a.schueler_id ? schuelerName(a.schueler_id) || "Schüler" : "Aufgabe";
    const [von, an] = aufgabeWerAn(a).split(" → "), am = new Date(a.erstellt_am), ok = !isNaN(am), faellig = aufgabeFaellig(a);
    const frist = [a.dringend ? "dringend" : "", faellig].filter(Boolean).join(", ") || "ohne festes Datum", f = x ? fakten(x) : [];
    const gelesen = a.fuer_person_id && !(S.sitzung && a.fuer_person_id === S.sitzung.id) ? a.gelesen_am ? ", gelesen" : ", noch nicht gelesen" : "";
    const nr = x ? String(x.telefon || "").trim() : "";
    const dlg = oeffneDialog(name, `<div class="h-gespraech-inhalt">
        ${ok ? `<p class="h-tag">${esc(am.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" }))}</p>` : ""}
        <div class="h-blase"><b>${esc(von)}</b><span>${esc(a.text)}</span>${a.notiz ? `<span class="h-notiz">${esc(a.notiz)}</span>` : ""}<small>${ok ? esc(am.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })) + " Uhr, " : ""}an ${esc(an + gelesen)}</small></div>
        ${f.length ? `<p class="h-tag">Dazu im Kompass</p>${f.map((t) => `<div class="h-blase">${esc(t)}</div>`).join("")}` : ""}
        <p class="h-tag ${farbe}">${esc(frist[0].toUpperCase() + frist.slice(1))}</p>
        <button type="button" class="textknopf h-weg">Aufgabe löschen</button></div>`,
      () => erledigeAufgabe(id, zeichne), "Erledigt");
    dlg.classList.add("h-gespraech"); undoPlatzieren(); // ein „Rückgängig“ von eben bekommt hier eine eigene Zeile
    const h = dlg.querySelector("header"), titel = h.querySelector("h2"), wer = document.createElement("div");
    const zu = h.querySelector("[data-schliessen]"); zu.setAttribute("aria-label", "Zurück");
    wer.className = "h-wer"; titel.replaceWith(wer);
    wer.append(titel); if (x && klasseVon(x)) wer.insertAdjacentHTML("beforeend", `<p>Klasse ${esc(klasseVon(x))}</p>`);
    h.prepend(zu); zu.insertAdjacentHTML("afterend", kreis(x, SYM.blatt, farbe));
    if (x) h.insertAdjacentHTML("beforeend", `<div class="h-wege">${nr ? `<a class="knopf" href="tel:${esc(nr.replace(/[^\d+]/g, ""))}">${SYM.telefon}${esc(nr)}</a>` : ""}<button type="button" class="knopf" data-hakte>Akte öffnen</button></div>`);
    // Fuß: „Bearbeiten“ statt „Abbrechen“ (zu geht es oben links oder mit der Zurück-Taste)
    const abbr = dlg.querySelector("footer [data-schliessen]"), be = document.createElement("button");
    be.type = "button"; be.className = "knopf"; be.textContent = "Bearbeiten"; abbr.replaceWith(be);
    const zuUndNeu = () => { zeichne(); if (dlg.open) dlg.close(); };
    be.addEventListener("click", () => bearbeiteAufgabe(id, zuUndNeu)); // liegt über dem Gespräch, beim Speichern gehen beide zu
    dlg.querySelector(".h-weg").addEventListener("click", async (e) => { e.target.disabled = true; if (!(await loescheAufgabe(id, zuUndNeu))) e.target.disabled = false; });
    const akte = dlg.querySelector("[data-hakte]");
    if (akte) akte.addEventListener("click", () => zuUndDann(dlg, () => { location.hash = akteLink(x.id); }));
  }
  // Das Schließen geht im Verlauf einen Schritt zurück. Erst danach weiter, sonst führt „Zurück“ von dort ins Leere (wie buero-vertrag.js).
  function zuUndDann(dlg, fn) {
    let weg = false; const hin = () => { if (weg) return; weg = true; window.removeEventListener("popstate", hin); fn(); };
    window.addEventListener("popstate", hin); setTimeout(hin, 700);
    dlg.close();
  }
  return { start, an: () => handy, autoFristen: () => fristenAutos().length, nav, kopf, heute, heuteBinden, schuelerDa, schueler, schuelerBinden, schuelerNeu, schuelerDruck, kalenderDa, kalender, kalenderBinden, kalenderNeu, kalenderVonVorn, kalenderMehr };
})();
