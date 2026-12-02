/* Fahrlehrer-Kompass – Datenformat der Tafelbilder (W39, Phase 0, 02.12.2026). Reines Rechnen, kein Bildschirm, kein Netz.
   Gilt für gespeicherte Tafelbilder auf dem Gerät (DB.boards) und in der fahrschulweiten Bibliothek (fahrschule_tafelbilder.daten).
   - Version 1 = alles bis v170: { objects, strokes, marks? } ohne Versionsfeld.
   - Version 2 = gleicher Inhalt plus v: 2. Spätere Phasen (Straßenbaukasten, Szenen, Karte) erhöhen die Version und
     ergänzen hier eine Umwandlung „alt → neu“ in lesen().
   Regeln: Lesen ändert das gespeicherte Bild NIE (es gibt immer Kopien zurück). Erst wer neu speichert, schreibt Version 2.
   Ein Bild aus einer neueren App-Version wird nicht geöffnet (sonst gingen beim nächsten Speichern Teile verloren).
   Genutzt von verkehrstafel.js und vom Test scripts/verkehrstafel-test.mjs. */
(function (wurzel) {
  "use strict";
  const VERSION = 2;
  const liste = (x) => (Array.isArray(x) ? JSON.parse(JSON.stringify(x)) : []);
  const versionVon = (b) => { const n = Number(b && b.v); return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1; };

  // Ergebnis: { ok:true, version, daten:{objects,strokes,marks} } oder { ok:false, grund, text }
  function lesen(b) {
    if (!b || typeof b !== "object") return { ok: false, grund: "leer", text: "Dieses Tafelbild ist leer oder beschädigt." };
    const version = versionVon(b);
    if (version > VERSION) return { ok: false, grund: "neuer", version, text: "Dieses Tafelbild stammt aus einer neueren App-Version. Bitte die App aktualisieren." };
    // Version 1 → 2: gleicher Inhalt; fehlende Listen (sehr alte Bilder ohne marks) werden leer.
    return { ok: true, version, daten: { objects: liste(b.objects), strokes: liste(b.strokes), marks: liste(b.marks) } };
  }

  // Zum Speichern: immer die aktuelle Version, immer Kopien (die Tafel arbeitet danach weiter, ohne das Gespeicherte zu ändern)
  function schreiben(d) {
    d = d || {};
    return { v: VERSION, objects: liste(d.objects), strokes: liste(d.strokes), marks: liste(d.marks) };
  }

  const TafelFormat = { VERSION, lesen, schreiben, versionVon };
  if (typeof module !== "undefined" && module.exports) module.exports = TafelFormat; else wurzel.TafelFormat = TafelFormat;
})(typeof window !== "undefined" ? window : globalThis);
