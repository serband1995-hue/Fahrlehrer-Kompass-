/* Fuhrpark (W44) – Inhalt der Entwurfsbilder für Phase 1. Erfundene Daten, keine Schüler, keine echten Namen/Kennzeichen. */
(function (W) {
  const IK = {
    eintrag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h10l4 4v12H5z"/><path d="M9 12h6M9 16h6"/></svg>',
    mangel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.5"/></svg>',
    km: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5"/></svg>',
    erinnerung: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg>',
  };
  const tunKurz = `<div class="fp-tun fp-tun-kurz">
    <button type="button">${IK.km}<span>Km</span></button><button type="button">${IK.mangel}<span>Mangel</span></button><button type="button" aria-label="Mehr: Eintrag, Erinnerung, Akte öffnen"><span class="fp-punkte" aria-hidden="true">⋯</span><span>Mehr</span></button></div>`;
  const tun = `<div class="fp-tun">
    <button type="button">${IK.eintrag}<span>Eintrag</span></button><button type="button">${IK.mangel}<span>Mangel melden</span></button>
    <button type="button">${IK.km}<span>Km eintragen</span></button><button type="button">${IK.erinnerung}<span>Erinnerung</span></button></div>`;
  const AUTOS = [
    { a: "rot", wort: "Frist überfällig", name: "Golf Schalter 1", kz: "OF-KO 101", art: "Schaltung · B", status: ["gruen", "im Einsatz"], fl: "Anton Muster, Berta Beispiel", frist: "HU · seit 4 Tagen fällig", mangel: "1 offen" },
    { a: "rot", wort: "ausgefallen", name: "Golf Automatik 2", kz: "OF-KO 204", art: "Automatik · B", status: ["rot", "ausgefallen"], fl: "Cem Muster", frist: "Inspektion · in 41 Tagen", mangel: "2 offen" },
    { a: "gelb", wort: "Frist bald fällig", name: "Golf Schalter 2", kz: "OF-KO 102", art: "Schaltung · B", status: ["gruen", "im Einsatz"], fl: "Berta Beispiel", frist: "UVV-Prüfung · in 12 Tagen", mangel: "–" },
    { a: "gelb", wort: "offener Mangel", name: "Golf Automatik 1", kz: "OF-KO 203", art: "Automatik · B", status: ["gelb", "Werkstatt"], fl: "Anton Muster", frist: "Reifen · in 58 Tagen", mangel: "1 offen" },
    { a: "gruen", wort: "alles in Ordnung", name: "Transporter C1", kz: "OF-KO 310", art: "Transporter · C1", status: ["gruen", "im Einsatz"], fl: "Dora Muster", frist: "HU · in 7 Monaten", mangel: "–" },
  ];
  const zeile = (x) => `<li><button type="button" class="fp-zeile ${x.a}">
      <span class="fp-name"><b>${x.name}</b><span class="fp-unter"><span class="fp-kz">${x.kz}</span> · ${x.art}</span></span>
      <span class="fp-spalte"><span class="fp-kopf">Stand</span><span><span class="fp-ampel ${x.a}">${x.wort}</span></span><span class="fp-unter">${x.status[1]}${x.mangel !== "–" ? " · Mängel: " + x.mangel : ""}</span></span>
      <span class="fp-spalte"><span class="fp-kopf">Nächste Frist</span><span>${x.frist}</span></span>
      <span class="fp-spalte"><span class="fp-kopf">Fahrlehrer</span><span>${x.fl}</span></span>
      <span class="fp-pfeil" aria-hidden="true">›</span></button></li>`;
  const TRICHTER = '<svg class="fl-symbol" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 5h16l-6.2 7.4V19l-3.6-1.8v-4.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
  W.FP_ENTWURF = {
    bueroListe: `
      <div class="fl-zeile filterzeile"><div class="fl-vorne"><input type="search" class="suche" placeholder="Autos und Einträge durchsuchen" aria-label="Suche"></div>
        <button type="button" class="fl-knopf fl-aktiv">${TRICHTER}<span>Filter</span><span class="fl-zahl">1</span></button>
        <ul class="fl-marken"><li class="fl-marke"><span class="fl-marke-text">Frist bald fällig</span><button type="button" class="fl-weg" aria-label="Filter entfernen">✕</button></li></ul>
        <button type="button" class="fl-reset">Zurücksetzen</button></div>
      <div class="karte">
        <div class="karte-kopf"><div><h2>Alle Autos (5)</h2><p class="fp-zahl">2 dringend · 2 bald fällig · 1 in Ordnung</p></div><div class="knopfreihe"><button class="knopf" type="button">Papierkorb</button><button class="knopf haupt" type="button">+ Auto</button></div></div>
        <p class="fp-hinweis fp-legende">Rot: Frist überfällig oder Auto ausgefallen. Gelb: Frist in den nächsten 30 Tagen oder offener Mangel.</p>
        <ul class="fp-liste">${AUTOS.map(zeile).join("")}</ul>
      </div>
      <div class="karte"><div class="karte-kopf"><h2>Doppelbelegung</h2></div><p class="leer">In den nächsten 14 Tagen ist kein Auto doppelt belegt.</p></div>`,
    akte: (reiter) => `<div class="fl-innen">
      <header class="fl-kopf"><div class="fp-akte-titel"><h2>Golf Schalter 1</h2>
        <div class="fp-akte-zeile"><span class="fp-kz">OF-KO 101</span><span class="marke-pill gruen">im Einsatz</span><span class="fp-ampel rot">Frist überfällig</span></div></div>
        <button type="button" class="fl-x" aria-label="Akte schließen">✕</button></header>
      <div class="fp-reiter" role="tablist">
        <button role="tab" aria-selected="${reiter === "ueberblick"}">Überblick</button>
        <button role="tab" aria-selected="${reiter === "fristen"}">Fristen<span class="fp-n rot" title="1 überfällig" aria-label="1 überfällig">1</span></button>
        <button role="tab" aria-selected="${reiter === "verlauf"}">Verlauf</button>
        <button role="tab" aria-selected="${reiter === "maengel"}">Mängel<span class="fp-n gelb" title="1 offen" aria-label="1 offen">1</span></button></div>
      <div class="fl-inhalt">${reiter === "fristen" ? `
        <div class="fp-block"><h3>Offen</h3><ul class="fp-eintraege">
          <li class="fp-eintrag rot"><span class="fp-wann">29.11.2026</span><span class="fp-was"><b>Hauptuntersuchung (HU)</b><span class="fp-unter"><b class="fp-wort rot">überfällig</b> seit 4 Tagen · alle 24 Monate</span></span><span class="fp-neben"><button class="knopf klein haupt" type="button">Erledigt</button><button class="fp-ik" type="button" aria-label="Mehr">⋯</button></span></li>
          <li class="fp-eintrag gelb"><span class="fp-wann">15.12.2026</span><span class="fp-was"><b>Unfallverhütung (UVV)</b><span class="fp-unter"><b class="fp-wort gelb">bald</b> in 12 Tagen · alle 12 Monate</span></span><span class="fp-neben"><button class="knopf klein" type="button">Erledigt</button><button class="fp-ik" type="button" aria-label="Mehr">⋯</button></span></li>
          <li class="fp-eintrag gruen"><span class="fp-wann">01.04.2027</span><span class="fp-was"><b>Reifen wechseln (Sommer)</b><span class="fp-unter">in 4 Monaten · einmalig</span></span><span class="fp-neben"><button class="knopf klein" type="button">Erledigt</button><button class="fp-ik" type="button" aria-label="Mehr">⋯</button></span></li></ul>
          <p style="margin-top:var(--a3)"><button class="knopf" type="button">+ Frist oder Erinnerung</button></p></div>
        <div class="fp-block"><h3>Erledigt</h3><ul class="fp-eintraege">
          <li class="fp-eintrag"><span class="fp-wann">02.11.2026</span><span class="fp-was"><b>Inspektion</b><span class="fp-unter">erledigt von Büro · nächste am 02.11.2027 angelegt</span></span><span></span></li></ul></div>` : `
        ${tun}
        <div class="fp-block"><h3>Als Nächstes fällig <button type="button" class="fp-mehr">Alle Fristen</button></h3><ul class="fp-eintraege">
          <li class="fp-eintrag rot"><span class="fp-wann">29.11.2026</span><span class="fp-was"><b>Hauptuntersuchung (HU)</b><span class="fp-unter"><b class="fp-wort rot">überfällig</b> seit 4 Tagen</span></span><span class="fp-neben"><button class="knopf klein haupt" type="button">Erledigt</button></span></li>
          <li class="fp-eintrag gelb"><span class="fp-wann">15.12.2026</span><span class="fp-was"><b>Unfallverhütung (UVV)</b><span class="fp-unter"><b class="fp-wort gelb">bald</b> in 12 Tagen</span></span><span class="fp-neben"><button class="knopf klein" type="button">Erledigt</button></span></li></ul></div>
        <div class="fp-block"><h3>Offene Mängel <button type="button" class="fp-mehr">Alle Mängel</button></h3><ul class="fp-eintraege">
          <li class="fp-eintrag gelb"><span class="fp-wann">01.12.2026</span><span class="fp-was"><b>Wischerblatt hinten schmiert</b><span class="fp-unter">offen · gemeldet von Anton Muster</span></span><span class="fp-neben"><button class="knopf klein" type="button">Behoben</button><button class="fp-ik" type="button" aria-label="Mehr: in Arbeit setzen, ändern, löschen">⋯</button></span></li></ul></div>
        <div class="fp-block"><h3>Auto</h3><dl class="fp-daten">
          <div><dt>Marke und Modell</dt><dd>VW Golf 8</dd></div><div><dt>Getriebe · Klasse</dt><dd>Schaltung · B</dd></div>
          <div><dt>Km-Stand</dt><dd>48.210 km <span class="fp-unter">(01.12.2026)</span></dd></div><div><dt>Fahrlehrer</dt><dd>Anton Muster, Berta Beispiel</dd></div>
          <div><dt>Termine in den nächsten 7 Tagen</dt><dd>23</dd></div><div><dt>Notiz</dt><dd>Zweitschlüssel liegt im Büro.</dd></div></dl>
          <p style="margin-top:var(--a3)"><button class="knopf" type="button">Auto bearbeiten</button></p></div>`}
      </div></div>`,
    appListe: `
      <div class="fp-karten">
        <div class="fp-karte rot"><button type="button" class="fp-karte-kopf"><span class="fp-name"><b>Golf Schalter 1</b><span class="fp-unter"><span class="fp-kz">OF-KO 101</span> · Schaltung</span></span><span class="marke-pill gruen">im Einsatz</span></button>
          <div class="fp-karte-infos"><span><span class="fp-ampel rot">HU seit 4 Tagen fällig</span></span><span><span class="fp-ampel gelb">1 offener Mangel</span></span></div>${tunKurz}</div>
        <div class="fp-karte gelb"><button type="button" class="fp-karte-kopf"><span class="fp-name"><b>Golf Automatik 1</b><span class="fp-unter"><span class="fp-kz">OF-KO 203</span> · Automatik</span></span><span class="marke-pill gelb">Werkstatt</span></button>
          <div class="fp-karte-infos"><span><span class="fp-ampel">Nächste Frist: Reifen in 58 Tagen</span></span><span><span class="fp-ampel gelb">1 offener Mangel</span></span></div>${tunKurz}</div>
      </div>
      <h3 class="fp-zwischen">Andere Autos der Fahrschule</h3>
      <ul class="fp-andere"><li><span><b>Golf Schalter 2</b><br><span class="fp-unter">heute frei ab 14:15</span></span><span class="marke-pill gruen">im Einsatz</span></li>
        <li><span><b>Golf Automatik 2</b><br><span class="fp-unter">fällt gerade aus</span></span><span class="marke-pill rot">ausgefallen</span></li>
        <li><span><b>Transporter C1</b><br><span class="fp-unter">heute frei</span></span><span class="marke-pill gruen">im Einsatz</span></li></ul>`,
  };
})(window);
