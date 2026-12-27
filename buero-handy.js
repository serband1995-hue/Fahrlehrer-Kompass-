/* Kompass Büro – Handy-Ansicht „Posteingang“ (bis 900 px Breite, 25.12.2026)
   Leiste unten, „Heute“ als Eingang, Gespräch zu einer Aufgabe, Schülerliste, „Mehr“ als Seite. Aussehen: buero-handy.css.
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
    telefon: sym('<path d="M6.500 3.500h3l1.500 4-2 1.500a12 12 0 0 0 6 6l1.500-2 4 1.500v3a2 2 0 0 1-2 2A15.500 15.500 0 0 1 4.500 5.500a2 2 0 0 1 2-2z"/>'),
  };
  let leiste = null, lupe = null, handy = false, druckt = false, zumSuchen = false, tippDavor = null, neuesBild = 0, warte = 0, anTag = "", P = null, ortSeite = null, ortGlocke = null, pcInstall = "", schuelerCss = false, autosWarten = { stand: null, ab: 0 };

  /* ---------- Umschalten Handy / PC ---------- */
  function start() {
    const html = document.documentElement;
    if (getComputedStyle(html).getPropertyValue("--h-da").trim() !== "1") return; // buero-handy.css fehlt oder ist alt
    schuelerCss = getComputedStyle(html).getPropertyValue("--h-schueler").trim() === "1";
    html.classList.add("h-an");
    pcInstall = $("installieren").textContent;
    ortSeite = document.querySelector("#app > .seite"); ortGlocke = $("glocke").parentElement;
    bauen(); platz();
    window.addEventListener("click", doppeltipp, true);
    document.addEventListener("close", bildWechsel, true); // ein Fenster ging zu
    window.matchMedia("screen and (max-width:900px)").addEventListener("change", wechsel);
    window.addEventListener("scroll", () => { gerollt = { w: innerWidth, y: window.scrollY }; }, { passive: true });
    window.addEventListener("resize", stelleHalten);
    window.addEventListener("beforeprint", () => { druckt = true; });
    window.addEventListener("afterprint", () => { druckt = false; setTimeout(wechsel, 0); });
    window.addEventListener("hashchange", () => { // läuft nach dem Zeichnen in buero.js
      const s = zumSuchen && $("sSuche"); zumSuchen = false;
      if (s) s.focus({ preventScroll: true });
    });
    // Zurück auf der Seite (anderer Tab, Bildschirm war aus): Uhrzeiten der Fahrlehrer stimmen wieder
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && istHandy() && S.geladenAm && document.body.dataset.bereich === "heute" && !document.querySelector("dialog[open]")) zeichne();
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
    const bild = [[...document.querySelectorAll("dialog[open]")].pop(), document.body.dataset.bereich, $("wer").hidden];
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
      else if (a.getAttribute("href") === location.hash) window.scrollTo(0, 0);
    });
    lupe = document.createElement("a");
    lupe.className = "knopf klein kopf-ik h-suche"; lupe.href = "#schueler"; lupe.setAttribute("aria-label", "Schüler suchen");
    lupe.innerHTML = SYM.suche;
    lupe.addEventListener("click", () => { zumSuchen = true; });
  }
  // Zwei vorhandene Teile wechseln den Platz (ihre Klick-Funktionen bleiben dran), Leiste und Lupe gibt es nur am Handy
  function platz() {
    const an = istHandy();
    if (an === handy) return false;
    handy = an;
    const app = $("app"), rechts = document.querySelector(".kopf-rechts"), wer = document.querySelector(".wer-kopf");
    if (an) { rechts.prepend(lupe); rechts.append($("glocke")); app.append(ortSeite, leiste); }
    else {
      lupe.remove(); leiste.remove(); ortGlocke.append($("glocke")); app.prepend(ortSeite);
      $("status").removeAttribute("data-tag"); if (wer) wer.removeAttribute("data-kurz");
      ortSeite.querySelectorAll(".h-zusatz").forEach((x) => x.remove());
    }
    $("installieren").textContent = an ? "Als App auf dem Handy installieren" : pcInstall;
    return true;
  }
  // Drehen: Der Browser hält fest, was ganz oben steht. Das ist die klebende Suche, quer sitzt sie am Seitenanfang, die Stelle wäre weg.
  // „resize“ kommt vor dem Rollen, die Meldung für wechsel() erst danach
  let gerollt = null;
  function stelleHalten() { if (gerollt && gerollt.w !== innerWidth && istHandy() && schuelerSeite()) { window.scrollTo(0, gerollt.y); gerollt.w = innerWidth; } } // Breite merken: Steht die Seite schon richtig, kommt kein „scroll“
  // Drehen oder Fenster ziehen: Seiten mit Eingaben werden nie neu gezeichnet. Ausnahme: die Übersicht der Akte, dort hängen Knöpfe an der
  // Breite. Angefangener Text bleibt auch da stehen (akteEntwurfOffen in zeichne()), bei offenem Fenster ändert sich nichts
  function wechsel() {
    if (druckt || window.matchMedia("print").matches || !platz() || $("app").hidden) return;
    menueOffen(false); if (!document.querySelector(".fl-blatt[open]")) undoPlatzieren(); // im Filter-Blatt deckte der Hinweis alles zu und ginge mit ihm weg
    const b = document.body.dataset.bereich, cursor = b === "schueler" && document.activeElement === $("sSuche") ? $("sSuche").selectionStart : null;
    if (b === "schueler" && schuelerSeite()) slAdresse(); // Schülerliste: Suche und Filter stehen in der Adresse, beim Neuzeichnen geht nichts verloren
    if (S.geladenAm && (["heute", "mehr", "zahlen"].includes(b) || (b === "schueler" && schuelerDa()) || (b === "akte" && document.querySelector("#ansicht .akte-zahl-knoepfe") && !document.querySelector("dialog[open]")))) zeichne(); else zeichneNav();
    const st = b === "akte" && document.querySelector("#ansicht .akte-status"), x = st && schuelerVon(akteId()); if (x) st.outerHTML = akteStatus(x); // der Hinweis im Kopf steht nur am Handy, auch in den anderen Reitern
    if (cursor != null) { const su = $("sSuche"); su.focus({ preventScroll: true }); su.setSelectionRange(cursor, cursor); }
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
  function vorname(l) { return String(l.name || l.email || "").trim().split(/[\s@]/)[0]; }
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
      return `<a href="#kalender?lehrer=${encodeURIComponent(l.id)}"><span class="h-ring" aria-hidden="true"><svg viewBox="0 0 62 62" width="58" height="58"><circle class="spur" cx="31" cy="31" r="29"/>${t ? `<circle class="lauf" cx="31" cy="31" r="29" stroke-dasharray="${(u * teil).toFixed(1)} ${u.toFixed(1)}"/>` : ""}</svg><b>${esc(kuerzel(l.name || l.email))}</b>${t ? `<em>${t.bis ? "<span>bis </span>" + esc(uhr(t.bis)) : "läuft"}</em>` : ""}</span>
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
    if (akte) akte.addEventListener("click", () => {
      // Das Schließen geht im Verlauf einen Schritt zurück. Erst danach weiter, sonst führt „Zurück“ aus der Akte ins Leere (wie buero-vertrag.js).
      let weg = false; const hin = () => { if (weg) return; weg = true; window.removeEventListener("popstate", hin); location.hash = akteLink(x.id); };
      window.addEventListener("popstate", hin); setTimeout(hin, 700);
      dlg.close();
    });
  }
  return { start, an: () => handy, autoFristen: () => fristenAutos().length, nav, kopf, heute, heuteBinden, schuelerDa, schueler, schuelerBinden, schuelerNeu, schuelerDruck };
})();
