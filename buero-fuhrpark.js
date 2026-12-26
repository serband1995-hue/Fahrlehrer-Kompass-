/* Büro › Autos (W44 Fuhrpark) – Anschluss des gemeinsamen Fuhrparks (fuhrpark-kern.js, fuhrpark.js) an die Büro-Seite.
   Hier steht nur, was das Büro eigen hat: Suche und Filter über der Tabelle, die Akte als Blatt von rechts (mit Zurück-Taste und
   PIN-Sperre wie jedes Büro-Fenster), Formulare als Büro-Fenster, fällige Fristen auf „Heute“.
   Die Tabelle der Autos selbst zeichnet renderFlotte in buero.js (Doppelbelegung K18, Buchungslinks W34 bleiben dort). */
const FPB = { q: "", filter: { status: [], lehrer: [], getriebe: [], bald: false }, blatt: null };
function fpDa() { return typeof FP !== "undefined" && typeof FPK !== "undefined"; }
function fpWer() { return { id: S.user && S.user.id, alles: darfPersonenVerwalten(), buero: !!(S.profil && S.profil.rolle === "buero") }; }
function fpStart() {
  if (!fpDa() || FPB.gestartet) return;
  FPB.gestartet = true;
  FP.start({ ort: "buero", supa: () => supa, wer: fpWer, fsId: () => S.fsId, autos: () => fzAlle(),
    // frische Auto-Zeilen (Km-Stand, „ausgefallen“ nach einer Ausfall-Meldung): dieselben Listen wie ladeDaten
    autosNeu: (zeilen) => { S.fahrzeuge = zeilen.filter((f) => f.aktiv !== false); S.fahrzeugeWeg = zeilen.filter((f) => f.aktiv === false); },
    lehrer: () => S.lehrer.map((l) => ({ id: l.id, name: l.name || l.email || "" })), heute: () => KR.todayISO(),
    melde: (t, f) => toast(t, !!f), meldeUndo: (t, fn) => toastUndo(t, fn), fehlerText: (e) => dbFehlerText(e),
    formular: fpFormular, neu: fpNeu, termine7: (a) => fzNutzung()[a.id] || 0, akteExtra: fpAkteExtra, akteZu: fpAkteZu, akteOeffnen: fpAkteOeffnen });
  // Ein Klick-Verteiler für die ganze Ansicht: Auto antippen (Tabelle, „Heute“) öffnet die Akte
  FP.binden($("ansicht"), fpAkteOeffnen);
}
// Mit den Büro-Daten laden (ladeDaten wartet darauf, damit die Seite nur einmal zeichnet). Fehler bleiben still: der Rest des Büros läuft weiter.
async function fpLaden() { try { fpStart(); if (fpDa()) { await FP.laden(true); if (FP.akteOffen()) FP.akteZeichnen(); } } catch (e) { /* Zusatz */ } }
function fpNeu() {
  if (["flotte", "heute", "mehr"].includes(document.body.dataset.bereich)) zeichne();
  else if (S.geladenAm && typeof istHandy === "function" && istHandy()) zeichneNav(); // Handy: Die Zahl an „Heute“ in der Leiste zählt überfällige Autofristen mit
}
// Laden gescheitert (nicht: Tabellen fehlen noch) → Text für einen sichtbaren Hinweis, sonst ""
function fpFehler() { return fpDa() && !FP.stand().fehlt ? (FP.stand().fehler || "") : ""; }
function fpBereit() { return fpDa() && FP.stand().geladen && !FP.stand().fehlt; }

/* ---------- Suche und Filter ---------- */
function fpFilterAnzahl() { return FPK.filterAnzahl(FPB.filter); }
// Autos der Seite: gefiltert, gesucht, dringend zuerst (bei gleichem Stand in der bisherigen Reihenfolge)
function fpSicht() {
  let liste = S.fahrzeuge.slice();
  let treffer = null;
  if (fpDa() && FP.stand().geladen) {
    liste = FP.filtern(liste, FPB.filter);
    treffer = FP.suche(FPB.q);
    if (treffer) liste = liste.filter((a) => treffer.has(a.id));
    const rang = { rot: 0, gelb: 1, gruen: 2, grau: 3 }, platz = new Map(S.fahrzeuge.map((a, i) => [a.id, i]));
    liste.sort((a, b) => rang[FP.ampel(a).stufe] - rang[FP.ampel(b).stufe] || platz.get(a.id) - platz.get(b.id));
  } else if (FPB.q.trim()) {
    const q = FPB.q.trim().toLowerCase();
    liste = liste.filter((a) => String(a.name || a.bezeichnung || "").toLowerCase().includes(q));
  }
  return { liste, treffer };
}
function fpMarken() {
  const f = FPB.filter, m = [];
  f.status.forEach((s) => m.push({ id: "status:" + s, text: (FPK.STATUS[s] || {}).name || "kein Stand" }));
  f.lehrer.forEach((l) => m.push({ id: "lehrer:" + l, text: l === "ohne" ? "ohne Fahrlehrer" : l === "keiner" ? "kein Fahrlehrer" : lehrerName(l) }));
  f.getriebe.forEach((g) => m.push({ id: "getriebe:" + g, text: FPK.GETRIEBE[g] || (g === "ohne" ? "anderes Getriebe" : "kein Getriebe") }));
  if (f.bald) m.push({ id: "bald", text: "Frist bald fällig" });
  return m;
}
function fpLeisteHTML() {
  if (typeof Filterleiste === "undefined" || !fpDa()) return "";
  const n = fpFilterAnzahl();
  return Filterleiste.zeileHTML({ knopfId: "fpFilterKnopf", anzahl: n, marken: fpMarken(), zuruecksetzen: n > 0 || !!FPB.q,
    vorne: `<input type="search" class="suche" id="fpSuche" placeholder="Autos und Einträge durchsuchen" aria-label="Autos und Einträge durchsuchen" autocomplete="off" value="${esc(FPB.q)}">` });
}
function fpFilterLeeren() { FPB.q = ""; FPB.filter = { status: [], lehrer: [], getriebe: [], bald: false }; }
function fpLeisteBinden(ziel) {
  const z = ziel.querySelector("[data-fl-zeile]");
  if (!z || typeof Filterleiste === "undefined") return;
  Filterleiste.zeileBinden(z, {
    oeffnen: fpFilterBlatt,
    weg: (id) => { const [k, v] = id.split(":"); if (k === "bald") FPB.filter.bald = false; else FPB.filter[k] = FPB.filter[k].filter((x) => x !== v); zeichne(); },
    zuruecksetzen: () => { fpFilterLeeren(); zeichne(); },
  });
  const s = ziel.querySelector("#fpSuche");
  if (s) s.addEventListener("input", () => {
    FPB.q = s.value;
    clearTimeout(FPB.suchTimer);
    FPB.suchTimer = setTimeout(() => { // neu zeichnen, die Schreibmarke bleibt im Suchfeld
      const pos = s.selectionStart;
      zeichne();
      const neu = document.getElementById("fpSuche");
      if (neu) { neu.focus({ preventScroll: true }); try { neu.setSelectionRange(pos, pos); } catch (e) { /* egal */ } }
    }, 180);
  });
}
function fpFilterBlatt() {
  const f = FPB.filter;
  // „alle angehakt“ heißt: dieser Filter ist aus. Nichts angehakt: nichts passt („keiner“).
  const wahl = (liste, werte) => (liste.length ? liste.filter((x) => x !== "keiner") : werte);
  const setzen = (k, werte, alle) => { FPB.filter[k] = werte.length === alle.length ? [] : (werte.length ? werte : ["keiner"]); };
  const statusWerte = Object.keys(FPK.STATUS);
  const lehrer = S.lehrer.filter((l) => l.aktiv !== false && S.fahrzeuge.some((a) => (a.fahrlehrer_ids || []).includes(l.id)));
  const lehrerWerte = lehrer.map((l) => l.id).concat("ohne");
  const getriebeWerte = ["schalter", "automatik", "ohne"];
  Filterleiste.oeffnen({
    titel: "Filter",
    abschnitte: () => [
      { id: "bald", titel: "Fristen", mehrfach: false, eintraege: [{ wert: "alle", text: "Alle Autos" }, { wert: "bald", text: "Nur Autos mit fälliger Frist", zusatz: "überfällig oder bald fällig" }], gewaehlt: [f.bald ? "bald" : "alle"] },
      { id: "status", titel: "Stand", eintraege: statusWerte.map((s) => ({ wert: s, text: FPK.STATUS[s].name })), gewaehlt: wahl(f.status, statusWerte) },
      { id: "lehrer", titel: "Fahrlehrer", eintraege: lehrer.map((l) => ({ wert: l.id, text: l.name || l.email })).concat([{ wert: "ohne", text: "ohne Fahrlehrer" }]), gewaehlt: wahl(f.lehrer, lehrerWerte) },
      { id: "getriebe", titel: "Getriebe", eintraege: [{ wert: "schalter", text: "Schaltung" }, { wert: "automatik", text: "Automatik" }, { wert: "ohne", text: "anderes (Lkw, Anhänger …)" }], gewaehlt: wahl(f.getriebe, getriebeWerte) },
    ],
    aenderung: (id, werte) => {
      if (id === "bald") FPB.filter.bald = werte[0] === "bald";
      else setzen(id, werte, id === "status" ? statusWerte : id === "lehrer" ? lehrerWerte : getriebeWerte);
      fpTabelleNeu();
    },
    zuruecksetzen: () => { fpFilterLeeren(); fpTabelleNeu(); },
    zu: () => zeichne(),
    fokus: () => document.getElementById("fpFilterKnopf"),
  });
}
// Während das Filter-Blatt offen ist: nur die Tabelle dahinter neu (die Zeile mit den Marken zeichnet sich beim Schließen)
function fpTabelleNeu() {
  const ziel = document.getElementById("fpTabelle");
  if (!ziel || typeof fzTabelleHTML !== "function") return;
  ziel.innerHTML = fzTabelleHTML();
  if (typeof bindeFlotte === "function") bindeFlotte(ziel, true);
}

/* ---------- Akte: Blatt von rechts ---------- */
function fpAkteOeffnen(autoId, reiter) {
  if (!fpDa()) return;
  if (FPB.blatt && FPB.blatt.open) { FP.akteIn(FPB.blatt.firstElementChild, autoId, reiter); return; }
  const dlg = document.createElement("dialog");
  dlg.className = "fl-blatt fp-akte";
  dlg.setAttribute("aria-labelledby", "fpAkteTitel");
  dlg._nr = ++fensterZaehler;
  // Der Inhalt liegt in einer eigenen Hülle: Hinweise mit „Rückgängig“ hängt das Büro an das offene Fenster (undoPlatzieren),
  // sie dürfen beim Neuzeichnen der Akte nicht verschwinden.
  const huelle = document.createElement("div"); huelle.className = "fp-akte-huelle"; dlg.appendChild(huelle);
  document.body.appendChild(dlg);
  FPB.blatt = dlg;
  let druckDraussen = false;
  dlg.addEventListener("pointerdown", (e) => { druckDraussen = e.target === dlg; });
  dlg.addEventListener("click", (e) => { // Tipp auf den unscharfen Hintergrund schließt (nicht, wenn man im Blatt angefangen hat)
    if (e.target !== dlg || !druckDraussen) return;
    const r = dlg.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close();
  });
  dlg.addEventListener("click", (e) => { // Büro-eigene Knöpfe im Überblick
    const b = e.target.closest("[data-fpb]"); if (!b) return;
    const a = fzAlle().find((x) => x.id === b.dataset.auto); if (!a) return;
    if (b.dataset.fpb === "bearb") fahrzeugDialog(a);
    else if (b.dataset.fpb === "link") fzLinkKopieren(a);
    else if (b.dataset.fpb === "qr") fzQrDrucken(a);
  });
  dlg.addEventListener("close", () => {
    const i = FENSTER.indexOf(dlg); if (i >= 0) FENSTER.splice(i, 1);
    verlaufZurueck(dlg);
    FP.akteZu(); FPB.blatt = null;
    dlg.remove();
  });
  FENSTER.push(dlg); verlaufPush(dlg);
  FP.akteIn(huelle, autoId, reiter);
  dlg.showModal();
  const zu = dlg.querySelector("[data-fp-zu]"); if (zu) zu.focus({ preventScroll: true });
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) dlg.classList.add("fl-offen");
  else requestAnimationFrame(() => requestAnimationFrame(() => dlg.classList.add("fl-offen")));
}
function fpAkteZu() { if (FPB.blatt && FPB.blatt.open) FPB.blatt.close(); }
// Zusatz im Überblick: was nur das Büro hat (Buchungslink, Stammdaten)
function fpAkteExtra(a) {
  const admin = darfPersonenVerwalten();
  const link = a.aktiv !== false && fzLink(a) && (!fzHatZuordnung() || fzLehrerListe(a).some(fzBuchbar));
  if (!admin && !link) return "";
  return `<div class="fp-block"><h3>Verwalten</h3><div class="knopfreihe">${admin ? `<button class="knopf" type="button" data-fpb="bearb" data-auto="${esc(a.id)}">Auto bearbeiten</button>` : ""}${link ? `<button class="knopf" type="button" data-fpb="link" data-auto="${esc(a.id)}">Buchungslink kopieren</button><button class="knopf" type="button" data-fpb="qr" data-auto="${esc(a.id)}">QR drucken</button>` : ""}</div>
    ${a.aktiv === false ? `<p class="fp-hinweis">Dieses Auto ist entfernt. Verlauf und Fristen bleiben erhalten.</p>` : ""}</div>`;
}

/* ---------- Formulare als Büro-Fenster ---------- */
function fpFormular(spec) {
  const name = spec.auto ? FPK.autoName(spec.auto) : "";
  const dlg = oeffneDialog(spec.titel + (name ? ": " + name : ""), FP.formHTML(spec), (form) => FP.formSenden(spec, form), spec.knopf);
  FP.formBinden(spec, dlg);
  if (spec.loeschen) {
    const fuss = dlg.querySelector("footer"), b = document.createElement("button");
    b.type = "button"; b.className = "knopf gefahr fp-form-weg"; b.textContent = spec.loeschen.text;
    b.addEventListener("click", async () => { b.disabled = true; try { if ((await spec.loeschen.tun()) !== false) { delete dlg.dataset.geaendert; dlg.close(); } } finally { b.disabled = false; } });
    fuss.insertBefore(b, fuss.firstChild); fuss.style.justifyContent = "space-between";
  }
  return dlg;
}

/* ---------- „Heute“: fällige Fristen ---------- */
function fpHeuteHTML() {
  if (fpFehler()) return `<div class="karte" id="fpHeute"><div class="karte-kopf"><h2>Autos</h2><a class="knopf" href="#flotte">Alle Autos</a></div><p class="fp-meldung">Die Fristen der Autos konnten gerade nicht geladen werden. Bitte oben neu laden.</p></div>`;
  if (!fpBereit()) return "";
  const f = FP.faelligHTML(6);
  if (!f.anzahl) return "";
  return `<div class="karte${f.rot ? " warnkarte" : ""}" id="fpHeute"><div class="karte-kopf"><h2>Autos: ${f.anzahl === 1 ? "1 Frist fällig" : f.anzahl + " Fristen fällig"}</h2><a class="knopf" href="#flotte">Alle Autos</a></div>
    <ul class="fp-eintraege">${f.html}</ul>${f.anzahl > 6 ? `<p class="leise klein">und ${f.anzahl - 6} weitere unter „Autos“.</p>` : ""}</div>`;
}

// Diese Datei lädt nach buero.js: Sind die Büro-Daten dann schon da (schnelle Verbindung), den Fuhrpark jetzt nachladen.
if (typeof S !== "undefined" && S.geladenAm) fpLaden().then(fpNeu);
