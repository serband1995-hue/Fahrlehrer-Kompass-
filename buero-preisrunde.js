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
  return (S.preise || []).some((r) => r && "runde_id" in r) || (S.pakete || []).some((v) => bkPosten(v).some((p) => p.preis_ab));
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
  return Math.max(step > 1 ? step : 1, Math.min(n, 10000000));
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
      const g = rdFremd(r) ? gruppe("fremd", "Fremde Gebühren (TÜV)", false, "Legt nicht die Fahrschule fest. Nur ändern, wenn der TÜV seine Preise ändert.") : gruppe(art, artName, true);
      g.zeilen.push({ typ: "preis", zeile: r, name: r.bezeichnung, klasse: r.klasse || "", einheit: r.einheit, alt: gilt.betrag_cent, neu: gilt.betrag_cent, danach: danach || null });
    }
  }
  gruppen.sort((a, b) => (a.id === "fremd") - (b.id === "fremd"));
  for (const v of bkSortiert((S.pakete || []).filter((p) => p.aktiv !== false))) {
    bkPosten(v).forEach((p, i) => {
      if (p.preis_cent_fest == null) return; // folgt der Preisliste von selbst
      const alt = bkFestCent(p, ab), danach = (p.preis_ab || []).filter((x) => x.ab > ab).sort((a, b) => a.ab < b.ab ? -1 : 1)[0];
      gruppe("pk-" + v.id, `Paket „${v.name}“`, true).zeilen.push({ typ: "paket", paket: v, i, anzahl: Number(p.anzahl) || 0, name: p.bezeichnung, klasse: "", einheit: "", alt, neu: alt, danach: danach ? { gueltig_ab: danach.ab, betrag_cent: danach.cent } : null });
    });
  }
  return gruppen;
}
function rdNaechstesJahr() { return (Number(KR.todayISO().slice(0, 4)) + 1) + "-01-01"; }

function rdEditor() {
  const morgen = KR.addDaysISO(KR.todayISO(), 1);
  const st = { gruppen: rdGruppen(rdNaechstesJahr()), art: "+%", wert: NaN, step: 100, stand: rdStand() };
  const inhalt = `<div class="formular rd-kopf">
      <label>Gültig ab<input type="date" name="ab" required min="${esc(morgen)}" value="${esc(rdNaechstesJahr())}"></label>
      <label>Was tun<select name="art"><option value="+%">um % erhöhen</option><option value="+€">um € erhöhen</option><option value="-%">um % senken</option><option value="-€">um € senken</option><option value="einzeln">nur einzeln eintippen</option></select></label>
      <label data-rd-wertfeld>Um wie viel<input type="text" name="wert" inputmode="decimal" autocomplete="off" maxlength="8" placeholder="z. B. 5"></label>
      <label data-rd-rundefeld>Runden auf<select name="step"><option value="100">ganze Euro</option><option value="50">50 Cent</option><option value="500">5 Euro</option><option value="1000">10 Euro</option><option value="1">nicht runden</option></select></label>
    </div>
    <p class="leise klein">Verträge und schon verkaufte Pakete behalten ihren Preis. Jeden neuen Preis kannst du unten noch selbst ändern.</p>
    <div class="rd-liste" data-rd-liste></div>
    <div class="bk-gesamt rd-summe" aria-live="polite"><span data-rd-summe></span></div>`;
  const dlg = oeffneDialog("Preisrunde", inhalt, async (form) => {
    const ab = form.ab.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ab) || ab < morgen) { toast("Bitte einen Tag ab morgen wählen.", true); return false; }
    const f = st.gruppen.flatMap((g) => g.an ? g.zeilen : []).find((z) => z.ungueltig);
    if (f) { toast(`Bitte bei „${f.name}“ einen gültigen Preis eintragen, z. B. 65,00.`, true); return false; }
    const w = rdAenderungen(st.gruppen);
    if (!w.anzahl) { toast("Es ändert sich noch kein Preis.", true); return false; }
    const fs = S.fsId;
    const r = await supa.rpc("preisrunde_speichern", { p_fahrschule: fs, p_ab: ab, p_stand: st.stand, p_preise: w.preise, p_pakete: w.pakete });
    if (r.error || !r.data) { toast("Nicht gespeichert: " + (r.error ? dbFehlerText(r.error) : "keine Berechtigung"), true); return false; }
    await ladeDaten();
    if (S.fsId !== fs) return true;
    toastUndo(`Preisrunde ab ${datumDE(ab)} eingetragen (${w.anzahl} ${w.anzahl === 1 ? "Preis" : "Preise"})`, () => rdZurueck(r.data, true));
    return true;
  }, "Eintragen");
  dlg.classList.add("bk-dialog", "rd-dialog");
  const form = dlg.querySelector("form"), liste = dlg.querySelector("[data-rd-liste]");
  const zeilenVon = () => st.gruppen.flatMap((g) => g.zeilen);

  function rechne() { // Vorschlag für alle Zeilen, die nicht von Hand geändert sind
    for (const z of zeilenVon()) if (!z.eigen) { z.neu = rdRechne(z.alt, st.art, st.wert, st.step); z.ungueltig = false; }
  }
  function kopfText(g) {
    const n = g.an ? g.zeilen.filter((z) => z.neu !== z.alt).length : 0;
    if (g.id.startsWith("pk-")) {
      const s = (k) => g.zeilen[0].paket.posten.reduce((a, p, i) => { const z = g.zeilen.find((y) => y.i === i); const c = z ? (g.an ? z[k] : z.alt) : bkEinzelCent(p, g.zeilen[0].paket.klasse, form.ab.value); return a + (Number(p.anzahl) || 0) * (c || 0); }, 0);
      return n ? `${prEuro(s("alt"))} → <b>${esc(prEuro(s("neu")))}</b>` : `${esc(prEuro(s("alt")))}, bleibt`;
    }
    return n ? `<b>${n} von ${g.zeilen.length}</b> ändern sich` : `${g.zeilen.length} ${g.zeilen.length === 1 ? "Preis bleibt" : "Preise bleiben"}`;
  }
  function zahlen() { // nur Texte und nicht angefasste Felder erneuern (der Zeiger bleibt im Feld)
    st.gruppen.forEach((g, gi) => {
      const k = liste.querySelector(`[data-rd-info="${gi}"]`); if (k) k.innerHTML = kopfText(g);
      g.zeilen.forEach((z, zi) => {
        const f = liste.querySelector(`[data-rd-neu="${gi}-${zi}"]`); if (!f) return;
        f.disabled = !g.an;
        if (document.activeElement !== f && !z.ungueltig) f.value = bkEuroFeld(g.an ? z.neu : z.alt);
        f.classList.toggle("eigen", !!z.eigen && g.an);
        f.setAttribute("aria-invalid", z.ungueltig ? "true" : "false");
        f.closest(".rd-zeile").classList.toggle("anders", g.an && z.neu !== z.alt);
      });
    });
    const w = rdAenderungen(st.gruppen), ab = form.ab.value;
    dlg.querySelector("[data-rd-summe]").innerHTML = w.anzahl
      ? `<b>${w.preise.length} ${w.preise.length === 1 ? "Preis" : "Preise"} in der Liste</b>${w.pakete.length ? ` und <b>${w.pakete.length} ${w.pakete.length === 1 ? "Paket" : "Pakete"}</b>` : ""} ändern sich${ab ? " ab " + esc(datumDE(ab)) : ""}.`
      : `<span class="leise">Noch ändert sich nichts. Oben eintragen, um wie viel.</span>`;
  }
  function zeichne2() {
    const offen = new Set([...liste.querySelectorAll("details[open]")].map((d) => d.dataset.rdG));
    liste.innerHTML = st.gruppen.map((g, gi) => `<details class="rd-gruppe" data-rd-g="${esc(g.id)}"${offen.has(g.id) ? " open" : ""}>
      <summary><input type="checkbox" data-rd-an="${gi}"${g.an ? " checked" : ""} aria-label="${esc(g.name)} mitändern"><span class="rd-g-name"><b>${esc(g.name)}</b><span class="leise klein" data-rd-info="${gi}"></span></span></summary>
      ${g.hinweis ? `<p class="leise klein">${esc(g.hinweis)}</p>` : ""}
      <ul>${g.zeilen.map((z, zi) => `<li class="rd-zeile"><span class="rd-name">${z.anzahl > 1 ? z.anzahl + " × " : ""}${esc(z.name)}${z.klasse ? ` <span class="pr-klasse">Klasse ${esc(z.klasse)}</span>` : ""}${z.danach ? `<span class="leise klein rd-danach">Danach schon geplant: ab ${esc(datumDE(z.danach.gueltig_ab))} ${esc(prEuro(z.danach.betrag_cent))}</span>` : ""}</span>
        <span class="rd-alt">${esc(prEuro(z.alt))}</span><span class="rd-pfeil" aria-hidden="true">→</span>
        <label class="bk-preisfeld"><span class="nur-leser">Neuer Preis für ${esc(z.name)}${z.klasse ? " Klasse " + esc(z.klasse) : ""} in €</span><input type="text" inputmode="decimal" autocomplete="off" maxlength="12" data-rd-neu="${gi}-${zi}"><span aria-hidden="true">€</span></label></li>`).join("")}</ul>
    </details>`).join("") || `<p class="leer">An diesem Tag gilt noch kein Preis.</p>`;
    zahlen();
  }
  function wertLesen() {
    const roh = String(form.wert.value || "").replace(/[%€\s]/g, "").replace(",", ".");
    const n = /^\d+(\.\d+)?$/.test(roh) ? Number(roh) : NaN;
    const grenze = st.art === "+%" ? 100 : st.art === "-%" ? 90 : 100000;
    st.wert = n <= grenze ? n : NaN;
    form.wert.setAttribute("aria-invalid", roh !== "" && !(n <= grenze) ? "true" : "false");
  }
  form.addEventListener("input", (e) => {
    const d = e.target.dataset || {};
    if (d.rdNeu) {
      const [gi, zi] = d.rdNeu.split("-").map(Number), z = st.gruppen[gi].zeilen[zi];
      const leer = String(e.target.value).trim() === "", c = leer ? null : bkCentAusText(e.target.value);
      z.eigen = !leer; z.ungueltig = !leer && !Number.isInteger(c);
      if (leer) z.neu = rdRechne(z.alt, st.art, st.wert, st.step); else if (!z.ungueltig) z.neu = c;
      dlg.dataset.geaendert = "1"; zahlen();
    } else if (e.target.name === "wert") { wertLesen(); rechne(); zahlen(); }
  });
  form.addEventListener("change", (e) => {
    const t = e.target, d = t.dataset || {};
    if (d.rdAn != null) { st.gruppen[+d.rdAn].an = t.checked; dlg.dataset.geaendert = "1"; zahlen(); }
    else if (d.rdNeu) zahlen();
    else if (t.name === "art" || t.name === "step") {
      st.art = form.art.value; st.step = Number(form.step.value);
      const einzeln = st.art === "einzeln";
      dlg.querySelector("[data-rd-wertfeld]").hidden = einzeln; dlg.querySelector("[data-rd-rundefeld]").hidden = einzeln;
      if (einzeln) for (const g of liste.querySelectorAll("details")) g.open = g.dataset.rdG !== "fremd";
      wertLesen(); rechne(); zahlen();
    } else if (t.name === "ab" && t.value >= morgen) { // anderer Tag: die Preise davor können andere sein; Handarbeit und Haken bleiben
      const alt = new Map(st.gruppen.flatMap((g) => g.zeilen.map((z) => [g.id + "|" + z.name + "|" + z.klasse + "|" + (z.i == null ? "" : z.i), z]))), an = new Map(st.gruppen.map((g) => [g.id, g.an]));
      st.gruppen = rdGruppen(t.value);
      for (const g of st.gruppen) { if (an.has(g.id)) g.an = an.get(g.id); for (const z of g.zeilen) { const v = alt.get(g.id + "|" + z.name + "|" + z.klasse + "|" + (z.i == null ? "" : z.i)); if (v && v.eigen && !v.ungueltig) { z.eigen = true; z.neu = v.neu; } } }
      rechne(); zeichne2();
    }
  });
  liste.addEventListener("click", (e) => { if (e.target.matches("[data-rd-an]")) e.stopPropagation(); }); // Haken klappt die Gruppe nicht auf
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
    const was = [e.preise ? `${e.preise} ${e.preise === 1 ? "Preis" : "Preise"}` : "", e.pakete.size ? `${e.pakete.size} ${e.pakete.size === 1 ? "Paket" : "Pakete"}` : ""].filter(Boolean).join(" und ");
    const name = e.preise === 1 && !e.pakete.size && e.zeile ? `${e.zeile.bezeichnung}${e.zeile.klasse ? ", Klasse " + e.zeile.klasse : ""}: ${prEuro(e.zeile.betrag_cent)}` : was;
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
