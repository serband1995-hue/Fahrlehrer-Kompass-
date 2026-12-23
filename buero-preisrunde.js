/* Kompass Büro – Preisrunde (Runde 4, Teil B, 23.12.2026)
   🗣 Serband: „Ab nächstes Jahr sollen unsere Preise erhöht werden also so intelligent bauen das man die Preise überall jederzeit anpassen kann.“
   Zahlungen › Preise › „Preisrunde“: viele Preise auf einmal ab einem Tag in der Zukunft ändern (um % oder €, mit Runden, oder einzeln
   eintippen), Preisliste UND eigene Preise in den Paketen. Vorschau alt → neu, gespeichert wird alles in einem Schritt
   (rpc preisrunde_speichern). Zurücknehmen geht, bis der Tag da ist (rpc preisrunde_zurueck).
   Verträge und verkaufte Pakete behalten immer ihren Preis: sie sind feste Kopien bzw. rechnen mit dem Vertragsdatum.
   Fremde Gebühren (TÜV) sind nicht angehakt: die legt nicht die Fahrschule fest.
   Datenbank: supabase/migrations/20261223_r4_b_01_preisrunde.sql. Fehlt sie, gibt es den Knopf nicht. */
"use strict";
// Datenbank kennt Preisrunden? Zu erkennen an der Spalte runde_id (oder an einem Paketpreis mit Verlauf)
function prRundeDa() {
  return S.prRundeFs === S.fsId || (S.preise || []).some((r) => r && "runde_id" in r) || (S.pakete || []).some((v) => bkPosten(v).some((p) => p.preis_ab));
}
// Noch kein Preis eingetragen: keine Zeile, an der man die Spalte erkennt. Dann einmal nachfragen (sonst gäbe es beim ersten Preis kein „Flat“).
let rdProbeFs = null;
async function rdSpaltenProbe() {
  if (!S.preise || S.preise.length || prRundeDa() || !S.fsId || rdProbeFs === S.fsId) return;
  const fs = rdProbeFs = S.fsId, r = await supa.from("fahrschule_preise").select("id,runde_id").eq("fahrschule_id", fs).limit(1);
  if (r && !r.error && fs === S.fsId) { S.prRundeFs = fs; zeichne(); }
}
function rdFremd(r) { return r.art === "sonstiges" && /t[üu]e?v|dekra|\bgeb[üu]e?hr/i.test(String(r.bezeichnung || "")); }
/* Runden auf step Cent (0 = auf den Cent genau). Ein Preis über 0 € wird durch Runden nie 0 €. */
function rdRechne(cent, art, wert, step) {
  if (!(cent > 0) || !isFinite(wert)) return cent;
  let n = cent;
  if (art === "+%") n = cent * (100 + wert) / 100;
  else if (art === "-%") n = cent * (100 - wert) / 100;
  else if (art === "+€") n = cent + wert * 100;
  else if (art === "-€") n = cent - wert * 100;
  else return cent;
  n = Math.round(Math.round(n * 1000) / 1000); // Kommafehler (z. B. 70,35 × 100) vor dem Runden wegnehmen
  if (step > 1) n = Math.round(n / step) * step;
  n = art[0] === "+" ? Math.max(n, cent) : Math.min(n, cent); // „erhöhen“ senkt durch Runden nie und umgekehrt
  return Math.max(Math.min(step > 1 ? step : 1, cent), Math.min(n, 10000000));
}
/* Alle Preise, die eine Runde ab „ab“ ändern kann, in Gruppen. alt = Preis, der an diesem Tag ohne die Runde gelten würde. */
function rdGruppen(ab) {
  const gruppen = [], je = new Map();
  const gruppe = (id, name, an, hinweis) => { if (!je.has(id)) { const g = { id, name, an, hinweis: hinweis || "", zeilen: [] }; je.set(id, g); gruppen.push(g); } return je.get(id); };
  const pos = [...prPositionen().values()];
  for (const [art, artName] of PR_ARTEN) {
    if (art === "paket" && bkDa()) continue; // zählt beim Verkauf nicht („nur Übersicht“)
    for (const z of pos.filter((q) => q[0].art === art).sort((a, b) => a[0].bezeichnung.localeCompare(b[0].bezeichnung, "de") || (a[0].klasse || "").localeCompare(b[0].klasse || ""))) {
      const gilt = prZeileAm(z, ab), r = gilt || z[z.length - 1];
      if (!gilt || gilt.betrag_cent == null) continue; // gilt dann noch nicht oder entfällt
      const danach = z.find((x) => x.gueltig_ab > ab);
      const g = rdFremd(r) ? gruppe("fremd", "Fremde Gebühren (TÜV)", false, "Nur ändern, wenn der TÜV seine Preise ändert.") : gruppe(art, artName, true);
      g.zeilen.push({ typ: "preis", zeile: r, name: r.bezeichnung, klasse: r.klasse || "", einheit: r.einheit, alt: gilt.betrag_cent, neu: gilt.betrag_cent, danach: danach || null });
    }
  }
  gruppen.sort((a, b) => (a.id === "fremd") - (b.id === "fremd"));
  for (const v of bkSortiert((S.pakete || []).filter((p) => p.aktiv !== false && !bkIstEinzel(p) && bkPosten(p).length))) {
    gruppe("pk-" + v.id, v.name, true).paket = v; // auch ohne eigenen Preis: dann nur zur Ansicht, weil es der Preisliste folgt
    bkPosten(v).forEach((p, i) => {
      if (p.preis_cent_fest == null) return; // folgt der Preisliste von selbst
      const alt = bkFestCent(p, ab), danach = (p.preis_ab || []).filter((x) => x.ab > ab).sort((a, b) => a.ab < b.ab ? -1 : 1)[0];
      gruppe("pk-" + v.id, v.name, true).zeilen.push({ typ: "paket", paket: v, i, anzahl: Number(p.anzahl) || 0, name: p.bezeichnung, klasse: "", einheit: "", alt, neu: alt, danach: danach ? { gueltig_ab: danach.ab, betrag_cent: danach.cent } : null });
    });
  }
  return gruppen;
}
// Zeile der Runde, aus der ein Posten ohne eigenen Preis am Tag „ab“ seinen Preis bekommt (gleiche Suche wie beim Verkauf)
function rdListenZeile(gruppen, posten, klasse, ab) {
  const q = bkListe(posten, klasse, ab); if (!q) return null;
  const k = prSchluessel({ art: posten.art, klasse: q.klasse, bezeichnung: q.bez });
  for (const g of gruppen) if (!g.paket) for (const z of g.zeilen) if (prSchluessel(z.zeile) === k) return { g, z };
  return null;
}
// Gesamtpreis eines Pakets am Tag „ab“, ohne die Runde (alt) und mit ihr (neu): eigene Preise UND Posten, die der Preisliste folgen
function rdPaketSumme(gruppen, g, ab) {
  let alt = 0, neu = 0;
  bkPosten(g.paket).forEach((p, i) => {
    const n = Number(p.anzahl) || 0, z = g.zeilen.find((y) => y.i === i), l = z ? null : rdListenZeile(gruppen, p, g.paket.klasse || null, ab), vorher = bkEinzelCent(p, g.paket.klasse || null, ab) || 0;
    alt += n * vorher;
    neu += n * (z ? (g.an && !z.ungueltig ? z.neu : z.alt) : l && l.g.an && !l.z.ungueltig ? l.z.neu : vorher);
  });
  return { alt, neu };
}
function rdWieViele(preise, pakete) {
  return [preise ? `${preise} ${preise === 1 ? "Preis" : "Preise"}` : "", pakete ? `${pakete} ${pakete === 1 ? "Paket" : "Pakete"}` : ""].filter(Boolean).join(" und ");
}
// So viele Pakete kosten ab diesem Tag etwas anderes als am Tag davor (für „Geplant“)
function rdPaketeAb(ab) {
  return (S.pakete || []).filter((v) => v.aktiv !== false && !bkIstEinzel(v) && bkPosten(v).length && bkSumme(bkPosten(v), v.klasse || null, ab).cent !== bkSumme(bkPosten(v), v.klasse || null, KR.addDaysISO(ab, -1)).cent).length;
}
function rdNaechstesJahr() { return (Number(KR.todayISO().slice(0, 4)) + 1) + "-01-01"; }

function rdEditor() {
  const morgen = KR.addDaysISO(KR.todayISO(), 1);
  const st = { gruppen: rdGruppen(rdNaechstesJahr()), art: "+%", wert: NaN, step: 100, stand: rdStand(), anzahl: S.preise.length, stepSelbst: false };
  const inhalt = `<div class="formular rd-kopf">
      <label>Gültig ab<input type="date" name="ab" required min="${esc(morgen)}" value="${esc(rdNaechstesJahr())}"></label>
      <label>Was tun<select name="art"><option value="+%">% erhöhen</option><option value="+€">€ erhöhen</option><option value="-%">% senken</option><option value="-€">€ senken</option><option value="einzeln">nur einzeln</option></select></label>
      <label data-rd-wertfeld>Um wie viel<input type="text" name="wert" inputmode="decimal" autocomplete="off" maxlength="8" placeholder="z. B. 5"></label>
      <label data-rd-rundefeld>Runden auf<select name="step"><option value="100">ganze Euro</option><option value="50">50 Cent</option><option value="500">5 Euro</option><option value="1000">10 Euro</option><option value="1">nicht runden</option></select></label>
    </div>
    <p class="leise klein">Alte Verträge behalten ihren Preis.</p>
    <p class="klein rd-schon" data-rd-schon hidden></p>
    <div class="rd-liste" data-rd-liste></div>
    <div class="bk-gesamt rd-summe" aria-live="polite"><span data-rd-summe></span></div>`;
  const dlg = oeffneDialog("Preisrunde", inhalt, async (form) => {
    const ab = form.ab.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ab) || ab < morgen) { toast("Bitte einen Tag ab morgen wählen.", true); return false; }
    if (st.wertFalsch) { toast(`Bitte bei „Um wie viel“ eine Zahl eintragen${st.art === "+%" ? " (höchstens 100 %)" : st.art === "-%" ? " (höchstens 90 %)" : ""}.`, true); form.wert.focus(); return false; }
    for (const [gi, g] of st.gruppen.entries()) {
      const zi = g.an ? g.zeilen.findIndex((z) => z.ungueltig) : -1; if (zi < 0) continue;
      const z = g.zeilen[zi], feld = liste.querySelector(`[data-rd-neu="${gi}-${zi}"]`);
      toast(`Bitte bei „${z.name}${z.klasse ? ", Klasse " + z.klasse : ""}“ einen gültigen Preis eintragen, z. B. 65,00.`, true);
      if (feld) { feld.closest("details").open = true; feld.focus(); }
      return false;
    }
    const w = rdAenderungen(st.gruppen);
    if (!w.anzahl) { toast("Es ändert sich noch kein Preis.", true); return false; }
    const fs = S.fsId, was = rdWieViele(w.preise.length, paketeAnders());
    dlg.dataset.geaendert = ""; // „Abbrechen“ während des Speicherns fragt nicht mehr „verwerfen?“
    const r = await supa.rpc("preisrunde_speichern", { p_fahrschule: fs, p_ab: ab, p_stand: st.stand, p_anzahl: st.anzahl, p_preise: w.preise, p_pakete: w.pakete });
    if (r.error || !r.data) dlg.dataset.geaendert = "1";
    if (r.error && dlg.isConnected && S.fsId === fs && (r.error.code === "40001" || /inzwischen geändert/.test(r.error.message || ""))) { // jemand anderes hat Preise geändert: neu holen, Handarbeit behalten
      await ladeDaten();
      st.stand = rdStand(); st.anzahl = S.preise.length; neueGruppen(ab);
      toast("Die Preise wurden inzwischen geändert. Wir haben neu gerechnet. Bitte prüfen und noch einmal eintragen.", true);
      return false;
    }
    if (r.error || !r.data) { toast("Nicht gespeichert: " + (r.error ? dbFehlerText(r.error) : "keine Berechtigung"), true); return false; }
    await ladeDaten();
    if (S.fsId !== fs) return true;
    const oben = document.querySelector(".rd-geplant"); if (oben) oben.scrollIntoView({ block: "center" });
    toastUndo(`Ab ${datumDE(ab)} eingetragen: ${was}`, () => rdZurueck(r.data, true));
    return true;
  }, "Eintragen");
  dlg.classList.add("bk-dialog", "rd-dialog");
  const form = dlg.querySelector("form"), liste = dlg.querySelector("[data-rd-liste]");
  const zeilenVon = () => st.gruppen.flatMap((g) => g.zeilen);

  function rechne() { // Vorschlag für alle Zeilen, die nicht von Hand geändert sind
    for (const z of zeilenVon()) if (!z.eigen) { z.neu = rdRechne(z.alt, st.art, st.wert, st.step); z.ungueltig = false; }
  }
  const paketeAnders = () => st.gruppen.filter((g) => { if (!g.paket) return false; const s = rdPaketSumme(st.gruppen, g, form.ab.value); return s.alt !== s.neu; }).length;
  const euroKurz = (c) => (c / 100).toLocaleString("de-DE", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
  function kopfText(g) {
    if (g.paket) {
      const s = rdPaketSumme(st.gruppen, g, form.ab.value);
      return (s.neu !== s.alt ? `${esc(prEuro(s.alt))} → <b>${esc(prEuro(s.neu))}</b>` : `${esc(prEuro(s.alt))}, bleibt`) + (g.zeilen.length ? "" : ", folgt der Preisliste");
    }
    if (!g.an) return g.id === "fremd" ? "bleibt, das legt der TÜV fest" : "bleibt, nicht angehakt";
    const um = g.zeilen.filter((z) => !z.ungueltig && z.neu !== z.alt).map((z) => z.neu - z.alt), n = um.length;
    if (n && (um.every((x) => x > 0) || um.every((x) => x < 0))) {
      const b = um.map(Math.abs).sort((x, y) => x - y), v = um[0] > 0 ? "+" : "−", von = euroKurz(b[0]), bis = euroKurz(b[n - 1]);
      return `<b>${n} ${n === 1 ? "Preis" : "Preise"} ${um[0] > 0 ? "teurer" : "billiger"}</b>: ${von === bis ? `${v}${von} €` : `${v}${von} bis ${v}${bis} €`}`;
    }
    return n ? `<b>${n} von ${g.zeilen.length}</b> ändern sich` : `${g.zeilen.length} ${g.zeilen.length === 1 ? "Preis bleibt" : "Preise bleiben"}`;
  }
  function neueGruppen(ab) { // andere Preise als Grundlage (neuer Tag oder neu geladen): Handarbeit, auch unlesbare, und Haken bleiben
    const k = (g, z) => [g.id, z.name, z.klasse, z.i == null ? "" : z.i].join("|");
    const alt = new Map(st.gruppen.flatMap((g) => g.zeilen.map((z) => [k(g, z), z]))), an = new Map(st.gruppen.map((g) => [g.id, g.an]));
    st.gruppen = rdGruppen(ab);
    for (const g of st.gruppen) { if (an.has(g.id)) g.an = an.get(g.id); for (const z of g.zeilen) { const v = alt.get(k(g, z)); if (v && v.eigen) { z.eigen = true; z.ungueltig = v.ungueltig; z.roh = v.roh; if (!v.ungueltig) z.neu = v.neu; } } }
    rechne(); zeichne2();
  }
  function zahlen() { // nur Texte und nicht angefasste Felder erneuern (der Zeiger bleibt im Feld)
    st.gruppen.forEach((g, gi) => {
      const k = liste.querySelector(`[data-rd-info="${gi}"]`); if (k) k.innerHTML = kopfText(g);
      g.zeilen.forEach((z, zi) => {
        const f = liste.querySelector(`[data-rd-neu="${gi}-${zi}"]`); if (!f) return;
        f.disabled = !g.an;
        if (document.activeElement !== f) f.value = z.ungueltig && g.an ? z.roh || "" : bkEuroFeld(g.an ? z.neu : z.alt);
        f.classList.toggle("eigen", !!z.eigen && g.an);
        f.setAttribute("aria-invalid", z.ungueltig && g.an ? "true" : "false");
        const li = f.closest(".rd-zeile"), hand = li.querySelector("[data-rd-hand]");
        li.classList.toggle("anders", g.an && z.neu !== z.alt);
        hand.hidden = !(z.eigen && g.an); hand.querySelector("button").textContent = st.art === "einzeln" || !(st.wert > 0) ? "Alten Preis lassen" : "Vorschlag nehmen";
      });
    });
    const w = rdAenderungen(st.gruppen), ab = form.ab.value, pk = paketeAnders();
    const schon = rdGeplant().filter((e) => e.ab === ab), sEl = dlg.querySelector("[data-rd-schon]");
    sEl.hidden = !schon.length; sEl.textContent = schon.length ? `Ab ${datumDE(ab)} ist schon etwas geplant. Die alten Preise hier sind diese geplanten Preise, die neue Runde kommt oben drauf.` : "";
    dlg.querySelector("[data-rd-summe]").innerHTML = w.anzahl
      ? `<b>${rdWieViele(w.preise.length, pk)}</b> ${w.preise.length + pk === 1 ? "ändert" : "ändern"} sich${ab ? " ab " + esc(datumDE(ab)) : ""}.`
      : `<span class="leise">${st.wertFalsch ? "Bitte oben bei „Um wie viel“ eine gültige Zahl eintragen." : "Noch ändert sich nichts. Oben eintragen, um wie viel."}</span>`;
  }
  function zeichne2() {
    const offen = new Set([...liste.querySelectorAll("details[open]")].map((d) => d.dataset.rdG));
    const ersterPk = st.gruppen.findIndex((g) => g.paket);
    liste.innerHTML = st.gruppen.map((g, gi) => `${gi === ersterPk ? `<h3 class="bk-zwischen">Pakete</h3>` : ""}<details class="rd-gruppe" data-rd-g="${esc(g.id)}"${offen.has(g.id) ? " open" : ""}>
      <summary>${g.zeilen.length ? `<label class="rd-haken"><input type="checkbox" data-rd-an="${gi}"${g.an ? " checked" : ""} aria-label="${esc(g.name)} mitändern"></label>` : `<span class="rd-haken" aria-hidden="true"></span>`}<span class="rd-g-name"><b>${esc(g.name)}</b><span class="klein" data-rd-info="${gi}"></span></span></summary>
      ${g.hinweis ? `<p class="leise klein">${esc(g.hinweis)}</p>` : ""}
      <ul>${g.zeilen.map((z, zi) => { const kurz = !g.paket && !!z.klasse && z.name === g.name; return `<li class="rd-zeile${kurz ? " kurz" : ""}"><span class="rd-name">${z.anzahl > 1 ? z.anzahl + " × " : ""}${kurz ? "" : esc(z.name) + " "}${z.klasse ? `<span class="${kurz ? "" : "pr-klasse"}">Klasse ${esc(z.klasse)}</span>` : ""}${z.danach ? `<span class="leise klein rd-danach">Danach schon geplant: ab ${esc(datumDE(z.danach.gueltig_ab))} ${esc(prEuro(z.danach.betrag_cent))}</span>` : ""}</span>
        <span class="rd-alt">${esc(prEuro(z.alt))}</span><span class="rd-pfeil" aria-hidden="true">→</span>
        <label class="bk-preisfeld"><span class="nur-leser">Neuer Preis für ${esc(z.name)}${z.klasse ? " Klasse " + esc(z.klasse) : ""} in €</span><input type="text" inputmode="decimal" autocomplete="off" maxlength="12" data-rd-neu="${gi}-${zi}"><span aria-hidden="true">€</span></label>
        <span class="rd-hand klein" data-rd-hand hidden>von Hand geändert <button class="knopf klein" type="button" data-rd-vorschlag="${gi}-${zi}">Vorschlag nehmen</button></span></li>`; }).join("")}</ul>
      ${g.paket && bkPosten(g.paket).some((p) => p.preis_cent_fest == null) ? `<p class="leise klein">${g.zeilen.length ? "Die übrigen Posten folgen" : "Alle Posten folgen"} der Preisliste.</p>` : ""}
    </details>`).join("") || `<p class="leer">An diesem Tag gilt noch kein Preis.</p>`;
    zahlen();
  }
  function wertLesen() {
    let roh = String(form.wert.value || "").replace(/[%€\s]/g, "");
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(roh)) roh = roh.replace(/\./g, ""); // 1.000 = tausend
    roh = roh.replace(",", ".");
    const n = /^\d+(\.\d+)?$/.test(roh) ? Number(roh) : NaN;
    const grenze = st.art === "+%" ? 100 : st.art === "-%" ? 90 : 100000;
    st.wert = n <= grenze ? n : NaN;
    st.wertFalsch = st.art !== "einzeln" && roh !== "" && !(n <= grenze);
    form.wert.setAttribute("aria-invalid", st.wertFalsch ? "true" : "false");
  }
  form.addEventListener("input", (e) => {
    const d = e.target.dataset || {};
    if (d.rdNeu) {
      const [gi, zi] = d.rdNeu.split("-").map(Number), z = st.gruppen[gi].zeilen[zi];
      const leer = String(e.target.value).trim() === "", c = leer ? null : bkCentAusText(e.target.value);
      z.eigen = !leer; z.roh = e.target.value; z.ungueltig = !leer && !(Number.isInteger(c) && c > 0); // 0 € nie hier: „entfällt“ geht einzeln über „Ändern“
      if (leer) z.neu = rdRechne(z.alt, st.art, st.wert, st.step); else if (!z.ungueltig) z.neu = c;
      dlg.dataset.geaendert = "1"; zahlen();
    } else if (e.target.name === "wert") { wertLesen(); rechne(); zahlen(); }
  });
  form.addEventListener("change", (e) => {
    const t = e.target, d = t.dataset || {};
    if (d.rdAn != null) { st.gruppen[+d.rdAn].an = t.checked; dlg.dataset.geaendert = "1"; zahlen(); }
    else if (d.rdNeu) zahlen();
    else if (t.name === "art" || t.name === "step") {
      if (t.name === "step") st.stepSelbst = true;
      else if (!st.stepSelbst) form.step.value = /€/.test(form.art.value) ? "1" : "100"; // „um 0,50 €“ soll genau 0,50 € sein
      st.art = form.art.value; st.step = Number(form.step.value);
      const einzeln = st.art === "einzeln";
      dlg.querySelector("[data-rd-wertfeld]").hidden = einzeln; dlg.querySelector("[data-rd-rundefeld]").hidden = einzeln;
      if (einzeln) for (const g of liste.querySelectorAll("details")) g.open = g.dataset.rdG !== "fremd";
      wertLesen(); rechne(); zahlen();
    } else if (t.name === "ab" && t.value >= morgen) neueGruppen(t.value); // anderer Tag: die Preise davor können andere sein
  });
  liste.addEventListener("click", (e) => {
    const h = e.target.closest(".rd-haken"), v = e.target.closest("[data-rd-vorschlag]");
    if (h && !e.target.matches("input")) { e.preventDefault(); const c = h.querySelector("input"); if (c) c.click(); } // die ganze Fläche um den Haken schaltet, sie klappt nichts auf
    if (v) {
      const [gi, zi] = v.dataset.rdVorschlag.split("-").map(Number), z = st.gruppen[gi].zeilen[zi];
      z.eigen = false; z.ungueltig = false; z.roh = ""; rechne(); zahlen(); liste.querySelector(`[data-rd-neu="${gi}-${zi}"]`).focus();
    }
  });
  liste.addEventListener("focusout", (e) => { if (e.target.dataset && e.target.dataset.rdNeu) setTimeout(zahlen, 0); });
  form.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input[type=text]")) { e.preventDefault(); e.target.blur(); } }); // „Los“ auf dem Handy speichert nicht aus Versehen
  zeichne2();
}
// Neueste Preiszeile, die dieser Bildschirm kennt (der Server lehnt ab, wenn inzwischen eine neuere da ist)
function rdStand() { return (S.preise || []).reduce((m, r) => String(r.angelegt_am || "") > m ? String(r.angelegt_am) : m, "") || null; }
function rdAenderungen(gruppen) {
  const preise = [], pakete = new Map();
  for (const g of gruppen) if (g.an) for (const z of g.zeilen) {
    if (z.neu === z.alt || z.ungueltig) continue;
    if (z.typ === "preis") preise.push({ art: z.zeile.art, klasse: z.zeile.klasse || null, bezeichnung: z.zeile.bezeichnung, einheit: z.zeile.einheit, inhalt: z.zeile.inhalt || null, paket_id: z.zeile.paket_id || null, betrag_cent: z.neu });
    else { if (!pakete.has(z.paket.id)) pakete.set(z.paket.id, { id: z.paket.id, stand: z.paket.aktualisiert_am || null, posten: [] }); pakete.get(z.paket.id).posten.push({ i: z.i, cent: z.neu }); }
  }
  const pk = [...pakete.values()];
  return { preise, pakete: pk, anzahl: preise.length + pk.reduce((a, p) => a + p.posten.length, 0) };
}

/* ---------- Geplante Runden anzeigen und zurücknehmen ---------- */
// Alles, was erst später gilt, nach Runde: [{ runde, ab, preise, pakete, am, wer }]
function rdGeplant() {
  const heute = KR.todayISO(), m = new Map();
  const hole = (id, ab) => { if (!m.has(id)) m.set(id, { runde: id, ab, preise: 0, pakete: new Set(), am: "", wer: "", zeile: null }); return m.get(id); };
  for (const r of S.preise || []) if (r.runde_id && r.gueltig_ab > heute) {
    const e = hole(r.runde_id, r.gueltig_ab); e.preise++; e.zeile = r;
    e.am = String(r.angelegt_am || "").slice(0, 10); e.wer = r.bearbeiter || (r.angelegt_von ? prWer(r.angelegt_von) : "");
  }
  for (const v of S.pakete || []) for (const p of bkPosten(v)) for (const x of p.preis_ab || []) if (x.runde && x.ab > heute) hole(x.runde, x.ab).pakete.add(v.id);
  return [...m.values()].sort((a, b) => a.ab < b.ab ? -1 : a.ab > b.ab ? 1 : 0);
}
function rdKartenHTML(darf) {
  return rdGeplant().map((e) => {
    const pk = Math.max(e.pakete.size, rdPaketeAb(e.ab)), was = rdWieViele(e.preise, pk);
    const name = e.preise === 1 && !pk && e.zeile ? `${e.zeile.bezeichnung}${e.zeile.klasse ? ", Klasse " + e.zeile.klasse : ""}: ${prEuro(e.zeile.betrag_cent)}` : was;
    return `<li class="rd-plan"><span><b>Ab ${esc(datumDE(e.ab))}</b> <span>${esc(name)}</span>${e.am ? `<span class="leise klein">eingetragen ${esc(datumDE(e.am))}${e.wer ? " von " + esc(e.wer) : ""}</span>` : ""}</span>${darf ? `<button class="knopf klein" type="button" data-rd-zurueck="${esc(e.runde)}">Zurücknehmen</button>` : ""}</li>`;
  }).join("");
}
function rdGeplantHTML(darf) {
  const z = rdKartenHTML(darf);
  return z ? `<div class="rd-geplant"><h3 class="bk-zwischen">Geplant</h3><ul>${z}</ul></div>` : "";
}
async function rdZurueck(runde, ohneFrage) {
  const e = rdGeplant().find((x) => x.runde === runde);
  if (!ohneFrage && !(await bestaetige("Geplante Preise zurücknehmen?", `Ab ${e ? datumDE(e.ab) : "diesem Tag"} gelten dann weiter die Preise von vorher.`, "Zurücknehmen", "Behalten"))) return;
  const r = await supa.rpc("preisrunde_zurueck", { p_fahrschule: S.fsId, p_runde: runde });
  if (r.error) { toast("Nicht zurückgenommen: " + dbFehlerText(r.error), true); return; }
  await ladeDaten();
  toast("Geplante Preise zurückgenommen");
}
function rdBinde(ziel) {
  const b = ziel.querySelector("#prRunde"); if (b) b.addEventListener("click", rdEditor);
  ziel.querySelectorAll("[data-rd-zurueck]").forEach((k) => k.addEventListener("click", () => { if (!k.disabled) { k.disabled = true; rdZurueck(k.dataset.rdZurueck).finally(() => { k.disabled = false; }); } }));
}
