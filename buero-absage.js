/* Fahrlehrer-Kompass – Büro: mehrere Termine hintereinander absagen (W43, 🗣 Serband 02.12.2026:
   „viele Termine hintereinander absagen … schnell zu finden“).
   Zwei Einstiege: „⋯“ oben rechts im Kalender („Mehrere Termine absagen“) und im Termin-Fenster der Knopf
   „Weitere Termine mit absagen“ (der Termin ist dann schon angehakt).
   Ausführen = derselbe Weg wie die Einzel-Absage im Termin-Fenster: sageTermineAb() aus buero.js
   (geloescht: true, ein Rückgängig-Hinweis, Absage-Mail an online Buchende erst nach Ablauf, Papierkorb).
   Angeboten wird nur, was man einzeln im Termin-Fenster absagen könnte: kommend, keine Sperrzeit, keine Prüfung aus der
   Prüfungstafel (die sagt man dort ab), keine unterschriebene oder schon begonnene Stunde (die wird einzeln gelöscht, mit Frage und Grund).
   Prüfungen (Kalender-Art „Prüfung“) nie in der Schnellwahl. Doku: docs/mehrfach-absage.md */
"use strict";
let maLaeuft = false;
function maJetzt() { const n = new Date(); return KR.pad2(n.getHours()) + ":" + KR.pad2(n.getMinutes()); }
function maTagText(iso) { return WOCHENTAGE_KURZ[(KR.parseISO(iso).getDay() + 6) % 7] + " " + datumDE(iso).slice(0, 6); }
function maTageText(liste) {
  const tage = [...new Set(liste.map((t) => t.datum))].sort();
  if (!tage.length) return "";
  if (tage.length <= 3) return "am " + tage.map(maTagText).join(", ").replace(/, ([^,]*)$/, " und $1");
  return `an ${tage.length} Tagen (${maTagText(tage[0])} bis ${maTagText(tage[tage.length - 1])})`;
}
function maMontag(iso) { const d = KR.parseISO(iso); return KR.addDaysISO(iso, -((d.getDay() + 6) % 7)); }
// Darf dieser Termin hier einzeln abgesagt werden? (gleiche Regeln wie das Häkchen „Termin absagen“ im Termin-Fenster)
function maAbsagbar(t) {
  if (!t || t.geloescht || !t.datum || t.art === "block" || pruefungZuSpiegel(t)) return false;
  const heute = KR.todayISO();
  return t.datum > heute || (t.datum === heute && (t.bis || t.von || "") > maJetzt());
}
// S1: "" | "unterschrieben" | "begonnen" – solche Stunden löscht man einzeln (buero-nachweis.js)
function maGesperrt(t) { return typeof nwEinzeln === "function" ? nwEinzeln(t) : ""; }
// W44: Auto über die feste Verbindung (fahrzeug_id), sonst der Text im Termin
function maAutoName(t) { return typeof terminAutoName === "function" ? terminAutoName(t) : String(t.fahrzeug || ""); }
function maKandidaten(z) {
  return S.termine.filter((t) => t.datum >= z.von && t.datum <= z.bis && maAbsagbar(t) && kArtSichtbar(t)
      && (z.lehrer ? t.fahrlehrer_id === z.lehrer : (!z.lehrerMenge || z.lehrerMenge.includes(t.fahrlehrer_id)))
      && (!z.auto || (KR.fahrzeugNorm ? KR.fahrzeugNorm(maAutoName(t)) === KR.fahrzeugNorm(z.auto) : maAutoName(t).trim().toLowerCase() === z.auto.trim().toLowerCase())))
    .sort((a, b) => (a.datum + (a.von || "")).localeCompare(b.datum + (b.von || "")) || lehrerName(a.fahrlehrer_id).localeCompare(lehrerName(b.fahrlehrer_id)));
}
// herkunftId: Termin aus dem Termin-Fenster (angehakt) oder null („⋯“ im Kalender)
function maOeffnen(herkunftId) {
  if (document.querySelector("dialog[open] .ma-liste")) return; // Doppelklick: nur ein Fenster
  const h = herkunftId ? S.termine.find((t) => t.id === herkunftId) : null;
  let ref = h ? h.datum : kTag(); if (ref < KR.todayISO()) ref = KR.todayISO();
  const wl = typeof kParam === "function" ? kParam("wl") : fristenParam("wl");
  const gew = kGewaehlteLehrer();
  const lehrerVorgabe = h ? (h.fahrlehrer_id || "") : (kAnsicht() === "woche" ? (wl || "") : (gew.length === 1 ? gew[0] : ""));
  const z = { ref, ab: h ? (h.von || "") : "", von: maMontag(ref), bis: KR.addDaysISO(maMontag(ref), (KR.parseISO(ref).getDay() + 6) % 7 >= 5 ? 13 : 6), lehrer: lehrerVorgabe, lehrerMenge: !h && kAnsicht() !== "woche" && gew.length > 1 ? gew : null, auto: "", sel: new Set(), liste: [] };
  if (h && maAbsagbar(h) && !maGesperrt(h)) z.sel.add(h.id);
  const lehrer = S.lehrer.filter((l) => l.aktiv !== false || (h && l.id === h.fahrlehrer_id));
  const autos = S.fahrzeuge.filter((f) => f.aktiv !== false).map((f) => kAutoName(f)).filter(Boolean);
  const body = `<p class="leise">Hake an, was ausfallen soll. Gezeigt wird, was der Kalender zeigt (Terminarten- und Auto-Filter gelten), ab jetzt.</p>
    <div class="formular ma-filter">
      <label>Fahrlehrer<select data-mafl data-entwurf><option value="">${z.lehrerMenge ? "Die im Kalender gewählten (" + z.lehrerMenge.length + ")" : "Alle Fahrlehrer"}</option>${lehrer.map((l) => `<option value="${esc(l.id)}"${l.id === z.lehrer ? " selected" : ""}>${esc(l.name || l.email)}</option>`).join("")}</select></label>
      <label>Auto<select data-maauto data-entwurf><option value="">Alle Autos</option>${autos.map((a) => `<option>${esc(a)}</option>`).join("")}</select></label>
    </div>
    <div class="ma-schnell" role="group" aria-label="Schnellwahl"></div>
    <div class="ma-liste" aria-live="polite"></div>
    <button type="button" class="knopf ma-mehr" data-mamehr></button>
    <p class="fl-warnung bald" data-maprwarn hidden>Achtung: Du hast eine Prüfung angehakt. Sie wird mit abgesagt.</p>`;
  const dlg = oeffneDialog("Mehrere Termine absagen", body, async () => {
    const wahl = z.liste.filter((t) => z.sel.has(t.id) && !maGesperrt(t));
    if (!wahl.length) { toast("Bitte mindestens einen Termin anhaken.", true); return false; }
    if (!(await maBestaetigen(wahl))) return false; // „Zurück“: Auswahl bleibt offen
    return (await maAusfuehren(wahl)) !== null;
  }, "Termine absagen");
  dlg.classList.add("ma-dialog");
  const ok = dlg.querySelector("footer button[value=ok]");
  ok.classList.add("gefahr-haupt");
  const zeichneListe = () => {
    z.liste = maKandidaten(z);
    for (const id of [...z.sel]) if (!z.liste.some((t) => t.id === id && !maGesperrt(t))) z.sel.delete(id);
    const restAb = z.ab; // ohne Ausgangstermin wäre „Rest des Tages“ = „Ganzer Tag“
    dlg.querySelector(".ma-schnell").innerHTML = `<button type="button" class="knopf klein" data-maschnell="tag">Ganzer Tag ${esc(maTagText(z.ref))}</button>`
      + (restAb ? `<button type="button" class="knopf klein" data-maschnell="rest">Rest des Tages ab ${esc(restAb)}</button>` : "")
      + `<button type="button" class="knopf klein" data-maschnell="woche">Diese Woche</button><button type="button" class="knopf klein" data-maschnell="alle">Alle</button><button type="button" class="knopf klein" data-maschnell="keine">Keinen</button>`;
    const tage = [...new Set(z.liste.map((t) => t.datum))];
    const zeile = (t) => {
      const sch = t.schueler_id && S.schueler.find((x) => x.id === t.schueler_id);
      const gesperrt = maGesperrt(t), pr = t.art === "pruefung";
      return `<label class="ma-zeile${gesperrt ? " aus" : ""}${pr ? " pr" : ""}"><input type="checkbox" data-entwurf data-maid="${esc(t.id)}"${z.sel.has(t.id) ? " checked" : ""}${gesperrt ? " disabled" : ""}>
        <span class="ma-zeit">${esc(t.von || "")}–${esc(t.bis || "")}</span>
        <span class="ma-was"><b>${esc(sch ? sch.name : (t.interessent_name || ARTEN[t.art] || t.art || "Termin"))}</b>
        <span>${esc(ARTEN[t.art] || t.art || "")}, ${esc(lehrerName(t.fahrlehrer_id))}${maAutoName(t) ? ", " + esc(maAutoName(t)) : ""}${(t.payload || {}).onlineBookingId ? ", online gebucht" : ""}</span>
        ${gesperrt ? `<span class="ma-hinweis">${esc(NW_EINZELN[gesperrt])}</span>` : ""}${pr ? `<span class="ma-hinweis">Prüfung – nur bewusst einzeln anhaken</span>` : ""}</span></label>`;
    };
    dlg.querySelector(".ma-liste").innerHTML = z.liste.length
      ? tage.map((d) => `<div class="ma-tag"><span>${esc(KR.parseISO(d).toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "2-digit" }))}</span><button type="button" class="knopf klein" data-matag="${esc(d)}">Alle am Tag</button></div>${z.liste.filter((t) => t.datum === d).map(zeile).join("")}`).join("")
      : `<p class="leer">Keine kommenden Termine bis ${esc(maTagText(z.bis))}${z.lehrer || z.auto || kArtAktiv().length || kAutoWahl().length ? " (Filter beachten)" : ""}</p>`;
    dlg.querySelector("[data-mamehr]").textContent = `Nächste Woche dazu nehmen (bis ${maTagText(KR.addDaysISO(z.bis, 7))})`;
    stand();
  };
  const stand = () => {
    dlg.querySelectorAll("[data-maid]").forEach((c) => { c.checked = z.sel.has(c.dataset.maid); });
    const n = z.sel.size;
    ok.textContent = n ? (n === 1 ? "1 Termin absagen" : n + " Termine absagen") : "Termine wählen";
    ok.disabled = !n;
    dlg.querySelector("[data-maprwarn]").hidden = !z.liste.some((t) => t.art === "pruefung" && z.sel.has(t.id));
  };
  const frei = () => z.liste.filter((t) => !maGesperrt(t) && t.art !== "pruefung");
  const sperreBis = Date.now() + 500; // Doppelklick auf den Einstieg darf nichts an- oder abhaken
  dlg.addEventListener("click", (e) => { if (Date.now() < sperreBis && e.target.closest(".ma-liste,.ma-schnell,footer")) { e.preventDefault(); e.stopPropagation(); } }, true);
  dlg.addEventListener("change", (e) => {
    const c = e.target.closest("[data-maid]");
    if (c) { if (c.checked) z.sel.add(c.dataset.maid); else z.sel.delete(c.dataset.maid); stand(); return; }
    if (e.target.matches("[data-mafl]")) { z.lehrer = e.target.value; zeichneListe(); }
    if (e.target.matches("[data-maauto]")) { z.auto = e.target.value; zeichneListe(); }
  });
  dlg.addEventListener("click", (e) => {
    const s = e.target.closest("[data-maschnell]");
    if (s) {
      const a = s.dataset.maschnell, f = frei();
      let w = [];
      if (a === "tag") w = f.filter((t) => t.datum === z.ref);
      else if (a === "rest") { const ab = z.ab || (z.ref === KR.todayISO() ? maJetzt() : "00:00"); w = f.filter((t) => t.datum === z.ref && (t.bis || t.von || "") > ab); }
      else if (a === "woche") { const m = maMontag(z.ref), so = KR.addDaysISO(m, 6); w = f.filter((t) => t.datum >= m && t.datum <= so); }
      else if (a === "alle") w = f;
      z.sel = new Set(w.map((t) => t.id)); stand(); return;
    }
    const tg = e.target.closest("[data-matag]");
    if (tg) { const am = frei().filter((t) => t.datum === tg.dataset.matag); const alle = am.length && am.every((t) => z.sel.has(t.id)); am.forEach((t) => (alle ? z.sel.delete(t.id) : z.sel.add(t.id))); stand(); return; }
    if (e.target.closest("[data-mamehr]")) { z.bis = KR.addDaysISO(z.bis, 7); zeichneListe(); }
    dlg.querySelector("[data-mamehr]").hidden = KR.addDaysISO(z.von, 7 * 12) <= z.bis; // höchstens 12 Wochen, wie in der App
  });
  zeichneListe();
  return dlg;
}
// Bestätigung mit allen Folgen in einfachen Worten (genau die der Einzel-Absage im Termin-Fenster), gleiche Worte wie in der App.
// Absagen ist der rote Hauptknopf, „Zurück“ führt zur Auswahl (wie in der App).
// W45: Wer bekommt wirklich eine Absage-E-Mail? Dieselbe Quelle wie der Server (public_bookings: mit diesem Termin zusammengeführt,
// noch bestätigt, mit E-Mail, nicht aus Google-Kalender/LeadConnector). null = nicht lesbar → wie bisher das Merkmal am Termin.
async function maMailIds(wahl) {
  const ids = wahl.map((t) => t.id);
  if (!ids.length || navigator.onLine === false) return null;
  try {
    const out = new Set();
    const lesen = (async () => {
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error } = await supa.from("public_bookings").select("merged_lesson_id, schueler_email, art, lc_termin_id").in("merged_lesson_id", ids.slice(i, i + 100)).eq("status", "bestaetigt");
        if (error) return null;
        for (const b of data || []) if (b.schueler_email && !b.art && !b.lc_termin_id) out.add(b.merged_lesson_id);
      }
      return out;
    })();
    return await Promise.race([lesen, new Promise((r) => setTimeout(() => r(null), 2500))]);
  } catch (e) { return null; }
}
async function maBestaetigen(wahl) {
  const n = wahl.length;
  const mailIds = await maMailIds(wahl);
  const online = mailIds ? wahl.filter((t) => mailIds.has(t.id)).length : wahl.filter((t) => (t.payload || {}).onlineBookingId).length, rest = n - online;
  const pr = wahl.filter((t) => t.art === "pruefung").length;
  const nurBuero = wahl.every((t) => typeof nurBueroArt === "function" && nurBueroArt(t.art));
  // Prüfer Büro W43: wie #appHinweis im Termin-Fenster – kein App-Satz für Fahrlehrer ohne App und für reine Büro-Arten
  const mitApp = wahl.filter((t) => !(typeof nurBueroArt === "function" && nurBueroArt(t.art)) && !((S.lehrer.find((l) => l.id === t.fahrlehrer_id) || {}).ohne_app));
  const sek = Math.round((typeof undoMsFuer === "function" ? undoMsFuer(n) : undoMs()) / 1000); // W45: mehr als 5 → mindestens 15 s
  const folgen = [
    nurBuero ? "Die Termine fallen aus. Sie liegen danach im Papierkorb." : "Die Termine fallen aus und zählen nicht mehr (kein Verdienst, keine UE). Sie liegen danach im Papierkorb.",
    mitApp.length ? (mitApp.length === wahl.length ? "Der Fahrlehrer sieht das in seiner App innerhalb einer Minute." : "Fahrlehrer mit App sehen das dort innerhalb einer Minute.") : "",
    online ? `${online === 1 ? "1 Schüler hat" : online + " Schüler haben"} online gebucht und ${online === 1 ? "bekommt" : "bekommen"} nach dem Rückgängig eine Absage-E-Mail.` : "",
    rest ? `${online ? "Die anderen Schüler bekommen" : (n === 1 ? "Der Schüler bekommt" : "Die Schüler bekommen")} keine Nachricht. Bitte selbst Bescheid sagen.` : "",
    pr ? `Darunter ${pr === 1 ? "1 Prüfung" : pr + " Prüfungen"}.` : "",
    `${sek} Sekunden lang kannst du alles mit „Rückgängig“ zurückholen.`,
  ].filter(Boolean);
  return new Promise((ok) => {
    let ja = false;
    const knopf = n === 1 ? "1 Termin absagen" : n + " Termine absagen";
    const dlg = oeffneDialog(`${n === 1 ? "1 Termin" : n + " Termine"} ${maTageText(wahl)} absagen?`, `<ul class="ma-folgen">${folgen.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`,
      () => { ja = true; }, knopf, { abbrechenText: "Zurück" });
    dlg.classList.add("ma-dialog");
    const okKnopf = dlg.querySelector("footer button[value=ok]");
    okKnopf.classList.add("gefahr-haupt");
    // Richter W43: liegt der Knopf an derselben Stelle wie „absagen“ der Auswahl (niedriges Fenster), darf ein Doppelklick nicht bestätigen
    okKnopf.disabled = true; setTimeout(() => { okKnopf.disabled = false; }, 600);
    dlg.addEventListener("close", () => ok(ja));
  });
}
// Ausführen über sageTermineAb (wie das Häkchen „Termin absagen“). Ergebnis: { ab, nicht } oder null (läuft schon / nichts gesendet)
async function maAusfuehren(wahl) {
  if (maLaeuft) return null;
  maLaeuft = true;
  try {
    const erg = {};
    const text = (ab, nicht, grund) => (nicht ? `${ab} abgesagt, ${nicht} nicht (${grund || "keine Berechtigung oder schon weg"})` : (ab === 1 ? "1 Termin abgesagt" : ab + " Termine abgesagt"));
    const gut = await sageTermineAb(wahl, text, erg);
    if (!gut) return erg.fehler ? null : { ab: [], nicht: wahl.map((t) => t.id) };
    // W45: bleibt stehen, bis man es schließt – erst nach dem Schließen des Auswahl-Fensters öffnen (eigener Verlaufseintrag)
    if ((erg.nicht || []).length) { const nicht = wahl.filter((t) => erg.nicht.includes(t.id)), g = erg.grund; setTimeout(() => maNichtZeigen(nicht, g), 400); }
    return { ab: erg.ab || [], nicht: erg.nicht || [] };
  } finally { maLaeuft = false; }
}
// W45: Teilfehler dauerhaft sichtbar: Fenster mit den NICHT abgesagten Terminen und dem Grund (der Rückgängig-Hinweis läuft weiter)
function maNichtZeigen(liste, grund) {
  const zeile = (t) => { const sch = t.schueler_id && S.schueler.find((x) => x.id === t.schueler_id);
    return `<li>${esc(maTagText(t.datum))} ${esc(t.von || "")}–${esc(t.bis || "")}, ${esc(sch ? sch.name : (t.interessent_name || ARTEN[t.art] || "Termin"))}, ${esc(lehrerName(t.fahrlehrer_id))}</li>`; };
  const dlg = oeffneDialog(liste.length === 1 ? "1 Termin wurde nicht abgesagt" : liste.length + " Termine wurden nicht abgesagt",
    `<p>Grund: ${esc(grund || "keine Berechtigung oder schon weg")}</p><ul class="ma-folgen ma-nicht">${liste.map(zeile).join("")}</ul>
     <p class="leise klein">Diese Termine stehen weiter im Kalender. Bitte nochmal versuchen oder einzeln absagen.</p>`, () => {}, "Verstanden");
  dlg.classList.add("ma-dialog");
  const ab = dlg.querySelector("footer [data-schliessen]"); if (ab) ab.remove();
  return dlg;
}
// „⋯“ oben im Kalender: kleines Menü
function maMenue(knopf) {
  const alt = document.querySelector(".ma-menue");
  if (alt) { alt.remove(); knopf.setAttribute("aria-expanded", "false"); return; }
  const m = document.createElement("div");
  m.className = "ma-menue"; m.setAttribute("role", "menu");
  m.innerHTML = `<button type="button" role="menuitem" data-mamenue="absagen">Mehrere Termine absagen</button>${typeof nbDarf === "function" && nbDarf() ? `<button type="button" role="menuitem" data-mamenue="angebote">Freie Termine anbieten</button>` : ""}`;
  document.body.appendChild(m);
  const r = knopf.getBoundingClientRect();
  m.style.top = Math.round(r.bottom + 6 + window.scrollY) + "px";
  m.style.right = Math.max(8, Math.round(document.documentElement.clientWidth - r.right)) + "px";
  // Richter W43: steht „⋯“ weit links (Handy, umgebrochen), ragte das rechts verankerte Menü links hinaus → links verankern
  if (m.getBoundingClientRect().left < 8) { m.style.right = "auto"; m.style.left = Math.max(8, Math.round(r.left)) + "px"; }
  knopf.setAttribute("aria-expanded", "true");
  const zu = () => { m.remove(); knopf.setAttribute("aria-expanded", "false"); document.removeEventListener("click", aussen, true); document.removeEventListener("keydown", esc_); };
  const aussen = (e) => { if (!m.contains(e.target) && e.target !== knopf && !knopf.contains(e.target)) zu(); };
  const esc_ = (e) => { if (e.key === "Escape") { zu(); knopf.focus(); } };
  setTimeout(() => document.addEventListener("click", aussen, true), 0);
  document.addEventListener("keydown", esc_);
  m.querySelector("[data-mamenue=absagen]").addEventListener("click", () => { zu(); maOeffnen(null); });
  const ang = m.querySelector("[data-mamenue=angebote]"); // R2/T3: Seite „Angebote“ (Nachbesetzung bei Absage)
  if (ang) ang.addEventListener("click", () => { zu(); location.hash = "#angebote"; });
  m.querySelector("button").focus();
}
document.addEventListener("click", (e) => {
  const k = e.target.closest("#kMehr");
  if (k && !document.querySelector("dialog[open]")) { if (typeof kHandy === "function" && kHandy()) BHandy.kalenderMehr(); else maMenue(k); } // Handy: dasselbe als Blatt von unten, mit allem, was am PC daneben steht
});
window.addEventListener("hashchange", () => { const m = document.querySelector(".ma-menue"); if (m) m.remove(); });
