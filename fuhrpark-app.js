/* App › Autos (W44 Fuhrpark) – Anschluss des gemeinsamen Fuhrparks (fuhrpark-kern.js, fuhrpark.js) an die Fahrlehrer-App.
   🗣 Serband 03.12.2026: „In der Fahrlehrer-App ein Reiter ‚Autos‘ mit den Autos, die der Fahrlehrer fährt; dort kann man
   eintragen, was gemacht wurde, und Erinnerungen setzen.“
   - Menü („Mehr“) › Autos, mit Zahl bei fälligen Fristen (auch am Reiter „Mehr“).
   - Seite „Autos“: eigene Autos als Karten (Stand, nächste Frist, offene Mängel; Knöpfe Km, Mangel, Mehr), darunter die anderen
     Autos der Fahrschule nur mit Name, Stand und Belegung heute.
   - Akte als eigene Seite (Überblick · Fristen · Verlauf · Mängel), Formulare im Blatt von unten.
   - Nur mit Netz: ohne Verbindung klare Meldung, Eingaben bleiben stehen, nichts geht still verloren.
   Die Seiten selbst heißen routeAutos / routeAutoAkte und stehen in index.html (Zurück und Verlauf wie bei allen Seiten). */
(function () {
  "use strict";
  if (!window.FP || !window.FPK) return;
  const FPA = (window.FPA = {});
  const e = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ich = () => (typeof _authUser !== "undefined" && _authUser ? _authUser : null);
  const prof = () => (typeof _authProfile !== "undefined" && _authProfile ? _authProfile : null);
  const v = () => document.getElementById("view");
  let belegung = { tag: "", zeilen: null }, offen = null; // offen: was die Seite gerade zeigt („liste“ oder { id, reiter })

  function wer() {
    const p = prof(), u = ich();
    if (!p || !u || p.aktiv === false) return null;
    return { id: u.id, alles: p.rolle === "fahrschule_admin" || p.rolle === "super_admin", buero: p.rolle === "buero" };
  }
  // Namen: ich selbst und die Kollegen (kommen wie beim Kalender aus fs_kollegen)
  function lehrer() {
    const p = prof(), u = ich(), l = [];
    if (u) l.push({ id: u.id, name: (p && p.name) || "Ich" });
    try { (_w34.koll || []).forEach((k) => l.push({ id: k.id, name: k.name })); } catch (x) { /* ohne Kollegenliste */ }
    return l;
  }
  // Belegung heute für die anderen Autos (dieselbe Abfrage wie der Kalender, ohne Schülerdaten)
  async function ladeBelegung() {
    try {
      if (typeof _w34Aktiv !== "function" || !_w34Aktiv()) return;
      await _w34LadeListen();
      const tag = todayISO(), zeilen = await _w34Hole(tag, tag);
      belegung = { tag, zeilen: Array.isArray(zeilen) ? zeilen : null };
    } catch (x) { belegung = { tag: "", zeilen: null }; }
  }
  function belegungText(a) {
    const st = FPK.status(a);
    if (st === "ausgefallen") return "fällt gerade aus";
    if (st === "werkstatt") return "in der Werkstatt";
    if (!belegung.zeilen || belegung.tag !== todayISO()) return "";
    const name = KR.fahrzeugNorm(FPK.autoName(a)), jetzt = new Date(), hm = String(jetzt.getHours()).padStart(2, "0") + ":" + String(jetzt.getMinutes()).padStart(2, "0");
    const meine = belegung.zeilen.filter((r) => (r.fahrzeug_id ? r.fahrzeug_id === a.id : KR.fahrzeugNorm(r.fahrzeug) === name)).sort((x, y) => x.von.localeCompare(y.von));
    const gerade = meine.find((r) => r.von <= hm && r.bis > hm), naechster = meine.find((r) => r.von > hm);
    if (gerade) return "gerade belegt bis " + gerade.bis;
    if (naechster) return "frei bis " + naechster.von;
    return meine.length ? "heute wieder frei" : "heute frei";
  }

  FP.start({
    ort: "app", supa: () => getSupa(), wer, fsId: () => (prof() && prof().fahrschule_id) || null, lehrer, heute: () => todayISO(),
    melde: (t) => { try { toast(t); } catch (x) { /* Test ohne App */ } },
    meldeUndo: (t, fn) => { try { toastUndo(t, fn); } catch (x) { /* Test ohne App */ } },
    fehlerText: (f) => (window.KMELD ? KMELD.text(f) : String((f && f.message) || "Fehler")),
    formular, neu, belegung: belegungText,
    akteOeffnen: (id, reiter) => routeAutoAkte(id, reiter),
  });

  /* ---------- Zahl am Menü und am Reiter „Mehr“ ---------- */
  function zahlZeigen() {
    const n = wer() ? FP.faelligZahl(true) : 0;
    [["navAutosZahl", n], ["tabMehrZahl", n]].forEach(([id, z]) => {
      const el = document.getElementById(id); if (!el) return;
      el.textContent = z > 9 ? "9+" : String(z); el.hidden = !z;
      el.setAttribute("aria-label", z === 1 ? "1 Frist bei deinen Autos fällig" : z + " Fristen bei deinen Autos fällig");
    });
  }
  let zahlZeit = 0;
  async function zahlLaden(sofort) {
    if (!wer() || !(prof() && prof().fahrschule_id)) { zahlZeigen(); return; }
    if (!sofort && Date.now() - zahlZeit < 60000) return;
    zahlZeit = Date.now();
    try { await FP.laden(false); } catch (x) { /* still */ }
    zahlZeigen();
  }
  FPA.zahlLaden = zahlLaden; FPA.zahlZeigen = zahlZeigen;

  /* ---------- Seiten ---------- */
  const kopf = (titel) => { try { $("#tbTitle").textContent = titel; if (typeof setFab === "function") setFab(false); } catch (x) { /* Test */ } };
  function binde(el) { if (!el._fpGebunden) { el._fpGebunden = true; FP.binden(el, (id, reiter) => routeAutoAkte(id, reiter)); } }
  function listeZeichnen() {
    const vw = v(); if (!vw) return;
    const p = prof();
    const rumpf = !p || !p.fahrschule_id ? `<p class="fp-leer">Autos gibt es je Fahrschule. Bitte mit einem Konto einer Fahrschule öffnen.</p>` : FP.kartenHTML();
    vw.innerHTML = `<div class="view-inner fp fp-app" id="fpSeite"><h1 class="fp-titel">Autos</h1><p class="fp-zahl">${wer() && wer().alles ? "Alle Autos der Fahrschule" : "Deine Autos"}: Stand, Fristen und Mängel.</p>${rumpf}</div>`;
    binde(vw.querySelector("#fpSeite"));
    zahlZeigen();
  }
  FPA.liste = function () {
    kopf("Autos"); offen = "liste";
    try { FP.akteZu(); } catch (x) { /* egal */ }
    listeZeichnen();
    Promise.all([FP.laden(false), ladeBelegung()]).then(() => { if (offen === "liste" && document.getElementById("fpSeite")) listeZeichnen(); });
  };
  FPA.akte = function (id, reiter) {
    const vw = v(); if (!vw) return;
    kopf("Auto"); offen = { id, reiter: reiter || "ueberblick" };
    vw.innerHTML = `<div class="view-inner fp fp-app" id="fpAkte"></div>`;
    const el = vw.querySelector("#fpAkte");
    const zeigen = () => { if (document.getElementById("fpAkte") === el) FP.akteIn(el, id, offen.reiter); };
    zeigen(); vw.scrollTop = 0;
    if (!FP.stand().geladen) FP.laden(false).then(zeigen);
  };
  // nach jeder Änderung: die offene Seite neu (die Akte zeichnet der Fuhrpark selbst), Zahl am Menü auffrischen
  function neu() { if (offen === "liste" && document.getElementById("fpSeite")) listeZeichnen(); zahlZeigen(); }

  /* ---------- Formular im Blatt von unten ---------- */
  function formular(spec) {
    openSheet(`<div class="sheet-h">${e(spec.titel)}</div>${spec.auto ? `<p class="muted-p" style="margin:-8px 0 14px;overflow-wrap:anywhere">${e(FPK.autoName(spec.auto))}</p>` : ""}
      <form id="fpForm" class="fp-app" novalidate>${FP.formHTML(spec)}
        <div class="fp-form" style="margin-top:16px"><div class="fp-fuss">${spec.loeschen ? `<button type="button" class="fp-k" id="fpFormWeg">${e(spec.loeschen.text)}</button>` : "<span></span>"}<button type="submit" class="fp-k haupt" id="fpFormOk">${e(spec.knopf)}</button></div></div></form>`, { neu: true });
    const form = document.getElementById("fpForm"); if (!form) return;
    FP.formBinden(spec, form);
    let laeuft = false;
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (laeuft) return; laeuft = true; // Doppel-Tipp: nur einmal speichern
      const ok = form.querySelector("#fpFormOk"); ok.disabled = true;
      try { if (await FP.formSenden(spec, form)) closeSheet(); } finally { laeuft = false; if (ok.isConnected) ok.disabled = false; }
    });
    const weg = form.querySelector("#fpFormWeg");
    if (weg) weg.addEventListener("click", async () => { weg.disabled = true; try { if ((await spec.loeschen.tun()) !== false) closeSheet(); } finally { if (weg.isConnected) weg.disabled = false; } });
    const erstes = form.querySelector("textarea, input[type=text]"); if (erstes && window.matchMedia && !window.matchMedia("(pointer:coarse)").matches) erstes.focus();
  }

  // Abmelden / Kontowechsel (index.html ruft das in _lokaleNutzerdatenLoeschen)
  FPA.vergessen = function () { try { FP.vergessen(); } catch (x) { /* egal */ } belegung = { tag: "", zeilen: null }; offen = null; zahlZeit = 0; zahlZeigen(); };

  // Zahl: kurz nach dem Start, beim Öffnen des Menüs und alle 10 Minuten (nur wenn die App sichtbar ist)
  [4000, 12000].forEach((ms) => setTimeout(() => zahlLaden(true), ms));
  setInterval(() => { if (document.visibilityState === "visible") zahlLaden(false); }, 600000);
  document.addEventListener("click", (ev) => { if (ev.target.closest && ev.target.closest('[data-tab="mehr"], #menuBtn')) zahlLaden(false); }, true);
})();
