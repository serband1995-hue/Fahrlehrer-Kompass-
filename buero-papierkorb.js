/* Fahrlehrer-Kompass Büro – gemeinsame Teile aller Papierkörbe (P7, 22.12.2026): Termine (buero-nachweis.js), Dokumente
   (buero-dokumente.js), Anmeldungen (buero-anmeldung.js). Lädt VOR diesen Dateien und vor buero.js, damit ein direkt geöffneter
   Reiter sie beim ersten Zeichnen schon hat. Benutzt esc() und bestaetige() aus buero.js erst beim Aufruf. */
"use strict";
const PK_TAGE = 7;
// Resttage ab dem Löschen; Text für alle Papierkörbe im Büro (Termine, Dokumente, Anmeldungen)
function pkRestTage(ab) { const z = Date.parse(ab || ""); return isNaN(z) ? PK_TAGE : Math.max(0, PK_TAGE - Math.floor((Date.now() - z) / 86400000)); }
function pkRestText(ab) { const n = pkRestTage(ab); return n > 1 ? `wird in ${n} Tagen endgültig gelöscht` : n === 1 ? "wird morgen endgültig gelöscht" : "wird heute endgültig gelöscht"; }
/* Markieren und gemeinsam handeln: gleiche Leiste für Termine, Dokumente und Anmeldungen.
   pkLeisteHTML(endgueltig) zeichnet sie, pkLeisteBinden(box, o) hält Kästchen, Zähler und Knöpfe zusammen.
   o = { gewaehlt: Set, zurueckGeht(id), zurueck(ids), weg(ids, leeren), fertig(): neu zeichnen, falls die Leiste inzwischen ersetzt wurde } */
function pkKasten(id, name, gewaehlt) { return `<label class="pk-kasten"><input type="checkbox" data-pkwahl="${esc(id)}"${gewaehlt.has(id) ? " checked" : ""} aria-label="${esc(name)} markieren"></label>`; }
function pkLeisteHTML(endgueltig) {
  return `<div class="pk-leiste"><label class="pk-alle"><input type="checkbox" data-pkalle> <span>Alle markieren</span></label>
    <span class="pk-tun"><button type="button" class="knopf klein" data-pkviele="zurueck" disabled>Wiederherstellen</button>${endgueltig ? `<button type="button" class="knopf klein gefahr" data-pkviele="weg" disabled>Endgültig löschen</button><button type="button" class="knopf klein gefahr" data-pkviele="leeren">Papierkorb leeren</button>` : ""}</span></div>`;
}
function pkLeisteBinden(box, o) {
  const leiste = box.querySelector(".pk-leiste"); if (!leiste) return;
  const kaesten = () => [...box.querySelectorAll("[data-pkwahl]")], alle = leiste.querySelector("[data-pkalle]");
  const knopf = (k) => leiste.querySelector(`[data-pkviele="${k}"]`);
  const stand = () => {
    if (o.gewaehlt.laeuft) { leiste.querySelectorAll("button").forEach((x) => { x.disabled = true; }); return; } // läuft noch, auch wenn inzwischen neu gezeichnet wurde
    leiste.querySelectorAll("button").forEach((x) => { x.disabled = false; });
    const ids = kaesten().map((k) => k.dataset.pkwahl); [...o.gewaehlt].forEach((id) => { if (!ids.includes(id)) o.gewaehlt.delete(id); });
    const n = o.gewaehlt.size, z = [...o.gewaehlt].filter((id) => o.zurueckGeht(id)).length;
    alle.checked = n > 0 && n === ids.length; alle.indeterminate = n > 0 && n < ids.length;
    knopf("zurueck").disabled = !z; knopf("zurueck").textContent = z ? `Wiederherstellen (${z})` : "Wiederherstellen";
    const w = knopf("weg"); if (w) { w.disabled = !n; w.textContent = n ? `Endgültig löschen (${n})` : "Endgültig löschen"; }
  };
  kaesten().forEach((k) => k.addEventListener("change", () => { if (k.checked) o.gewaehlt.add(k.dataset.pkwahl); else o.gewaehlt.delete(k.dataset.pkwahl); stand(); }));
  alle.addEventListener("change", () => { kaesten().forEach((k) => { k.checked = alle.checked; if (alle.checked) o.gewaehlt.add(k.dataset.pkwahl); else o.gewaehlt.delete(k.dataset.pkwahl); }); stand(); });
  leiste.querySelectorAll("[data-pkviele]").forEach((b) => b.addEventListener("click", async () => {
    if (o.gewaehlt.laeuft) return;
    const ids = b.dataset.pkviele === "leeren" ? kaesten().map((k) => k.dataset.pkwahl) : [...o.gewaehlt];
    o.gewaehlt.laeuft = true; stand();
    try { if (b.dataset.pkviele === "zurueck") await o.zurueck(ids.filter((id) => o.zurueckGeht(id))); else await o.weg(ids, b.dataset.pkviele === "leeren"); }
    finally { o.gewaehlt.laeuft = false; if (leiste.isConnected) stand(); else if (o.fertig) o.fertig(); } // neu gezeichnet: dort die Knöpfe wieder freigeben
  }));
  stand();
}
// Eine Rückfrage für alles Endgültige (lässt sich nicht rückgängig machen)
function pkFrageWeg(n, was, leeren, einzeln) {
  return bestaetige(leeren ? "Papierkorb leeren?" : "Endgültig löschen?", `${n === 1 ? (einzeln || "1 " + was[0]) + " wird" : n + " " + was[1] + " werden"} jetzt für immer gelöscht.\nDas lässt sich nicht rückgängig machen.`, "Ja, endgültig löschen", "Nein, behalten", true);
}
