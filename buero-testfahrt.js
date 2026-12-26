/* Kompass Büro – Prüfungstestfahrt, Teil 2 (🗣 Serband 24.12.2026: „Ja, Teil 2 bauen“)
   Schüler-Akte › Prüfungen: Testfahrten ansehen und drucken, die Leitung bestätigt die Prüfungsreife, Blatt für Schüler und Prüfer.
   - Sichtbar nur, wenn der Server es erlaubt (pruefungs_testfahrt_stand, Teil 1: vorerst nur Super-Admin). Fehlt etwas in der Datenbank, bleibt es unsichtbar.
   - Bestätigen und zurückziehen nur Leitung oder Super-Admin; das Büro sieht und druckt. Es entscheidet immer der Server (20261224_t2_01).
   - Eine Bestätigung ist festgeschrieben. Gedruckt wird die Kopie vom Tag der Bestätigung, nicht der heutige Stand der Akte.
   - Der Ausbildungsnachweis wird nur gelesen (gefahrene Pflichtfahrten), nie geändert.
   - Kein Paragraf im Ausdruck: Die neuen Regeln gelten voraussichtlich ab 01.07.2027 und sind noch nicht verkündet.
   Rechnen, Schilder und Straße: testfahrt-kern.js (gemeinsam mit der App). Fahrten mit Stellen werden in Fenster und Ausdruck nach Stelle gruppiert.
   Fehlerpunkte, Korrekturzüge und neue Schilder (A3) werden nur gelesen. Ist etwas davon hier nicht lesbar, sagt es das Fenster und gedruckt wird nicht: Ein Ausdruck zeigt nie still weniger als der Nachweis. */
(function () {
  "use strict";
  const FAHRT = "id,schueler_id,schueler_name,fahrlehrer_id,fahrlehrer_name,klasse,beginn,ende,dauer_s,soll_min,fahrzeit_min,eintraege,ergebnis,fahrten";
  let T = { key: null, an: false, jahre: 5, standZeit: 0, je: {}, laeuft: {} };
  const key = () => [S.fsId || "", (S.user && S.user.id) || ""].join("|");
  const st = () => { if (T.key !== key()) T = { key: key(), an: false, jahre: 5, standZeit: 0, je: {}, laeuft: {} }; return T; };
  const darfSehen = () => typeof TK !== "undefined" && !!(S.profil && ["buero", "fahrschule_admin", "super_admin"].includes(S.profil.rolle));
  const darfBestaetigen = () => istAdmin();
  const pad = (n) => String(n).padStart(2, "0");
  const tag = (iso) => { const d = new Date(iso); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; };
  const tagIso = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const uhrzeit = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const wann = (f) => (TK.wann ? TK.wann(f.beginn, f.ende) : `${tag(f.beginn)}, ${uhrzeit(f.beginn)} bis ${uhrzeit(f.ende)} Uhr`); /* ohne: kurz nach einem Update liegt noch der ältere Rechenkern im Browser */ // über Mitternacht stehen beide Tage da, wie in der App
  const minuten = (f) => TK.minuten(Number(f.dauer_s) || 0), ergebnis = (f) => (f.ergebnis === "reif" ? "Prüfungsreif" : "Noch eine Runde");
  const BILD = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;

  /* ---------- Laden ---------- */
  async function standHolen(t) { // false: Funktion fehlt oder kein Netz, dann nichts zeigen und beim nächsten Öffnen neu fragen
    if (t.standZeit && Date.now() - t.standZeit <= 300000) return true;
    const r = await supa.rpc("pruefungs_testfahrt_stand"); if (r.error) { if (!t.standZeit) t.an = false; return false; }
    t.an = !!(r.data && r.data.an); t.jahre = (r.data && Number(r.data.jahre)) || 5; t.standZeit = Date.now(); return true;
  }
  function laden(sid, frisch) {
    const t = st(); if (!darfSehen()) return Promise.resolve(null);
    if (t.laeuft[sid]) return frisch ? t.laeuft[sid].then(() => laden(sid)) : t.laeuft[sid];
    const lauf = (async () => {
      if (!(await standHolen(t))) { if (t.je[sid]) t.je[sid].fehler = true; return t.je[sid] || null; }
      if (!t.an) return null;
      const [f, b] = await Promise.all([supa.from("pruefungs_testfahrten").select(FAHRT).eq("fahrschule_id", S.fsId).eq("schueler_id", sid).order("beginn", { ascending: false }).limit(50),
        supa.from("pruefungsreife_bestaetigungen").select("*").eq("fahrschule_id", S.fsId).eq("schueler_id", sid).order("bestaetigt_am", { ascending: false }).limit(50)]);
      if (f.error) { t.je[sid] = Object.assign({ fahrten: [], best: [] }, t.je[sid], { fehler: true }); return t.je[sid]; }
      // Tabelle der Bestätigungen fehlt noch: Fahrten zeigen, ohne Bestätigen. Nur ein Aussetzer: sagen, sonst sähe eine bestätigte Fahrt unbestätigt aus.
      const fehlt = !!b.error && prTabelleFehlt(b.error);
      t.je[sid] = { fahrten: f.data || [], best: b.error ? [] : b.data || [], ohneBest: fehlt, fehler: !!b.error && !fehlt };
      return t.je[sid];
    })().catch(() => { const d = t.je[sid]; if (d) d.fehler = true; return d || null; });
    t.laeuft[sid] = lauf; return lauf.then((d) => { if (t.laeuft[sid] === lauf) delete t.laeuft[sid]; return d; });
  }

  /* ---------- Karte im Reiter „Prüfungen“ ---------- */
  const gueltige = (d, f) => d.best.find((b) => b.testfahrt_id === f.id && !b.zurueck_am);
  const neuere = (d, f) => d.fahrten.some((y) => y.klasse === f.klasse && y.beginn > f.beginn); // es zählt die letzte Testfahrt der Klasse
  // Akte „B+BE“ mischt die Fahrten beider Klassen: auch dann keine Zahlen zeigen oder festschreiben
  const klasseAnders = (x, f) => klasseVon(x) === "B+BE" || !!klasseVon(x) && TK.klasse(formAusKlasse(klasseVon(x))) !== f.klasse;
  const fertig = (x, f) => !istAktiv(x) || (!!x.praxis_bestanden_am && x.praxis_bestanden_am >= tagIso(f.beginn)); // Archiv oder Prüfung schon bestanden: nichts mehr zu bestätigen
  function pflicht(x) { // gefahrene Pflichtfahrten aus dem Ausbildungsnachweis: { ueberland: [ist, soll], … } oder null, solange er nicht geladen ist
    if (typeof nwPruefeSchluessel === "function") nwPruefeSchluessel();
    const d = typeof NW !== "undefined" && NW.stand[x.id]; if (!d || typeof nwStand !== "function") return null;
    const s = nwStand(x, d); return Object.fromEntries(["ueberland", "autobahn", "nacht"].map((k, i) => [k, [Math.floor(s.ist[k]), s.soll[i]]]));
  }
  const PF = [["ueberland", "Überland"], ["autobahn", "Autobahn"], ["nacht", "Nacht"]];
  const pflichtText = (p) => PF.map(([k, n]) => `${n} ${p[k][0]} von ${p[k][1]}`).join(", ");
  const ohneArt = (x) => { const n = nwStand(x, NW.stand[x.id]).sonderOhneArt; return n ? ` ${n === 1 ? "Eine Sonderfahrt zählt" : n + " Sonderfahrten zählen"} nicht mit, weil die Art fehlt.` : ""; };
  const pflichtFehlt = (p) => !!p && PF.some(([k]) => p[k][0] < p[k][1]);
  const gutHTML = (b, ueberholt) => (!b ? "" : `<div class="btf-gut${ueberholt ? " alt" : ""}"><div><b>Bestätigt von ${esc(b.bestaetigt_name)}</b><span>am ${tag(b.bestaetigt_am)}</span>${ueberholt ? `<span>Danach gab es eine neuere Testfahrt. Es zählt die letzte.</span>` : ""}</div><div class="knopfreihe">${ueberholt ? "" : `<button type="button" class="knopf haupt" data-btf-druck="${esc(b.id)}">Bestätigung drucken</button>`}${darfBestaetigen() ? `<button type="button" class="knopf" data-btf-zurueck="${esc(b.id)}">Zurückziehen</button>` : ""}</div></div>`);
  const altHTML = (d, f) => d.best.filter((y) => y.testfahrt_id === f.id && y.zurueck_am).map((y) => `<p class="btf-alt">Bestätigung vom ${tag(y.bestaetigt_am)} zurückgezogen am ${tag(y.zurueck_am)} von ${esc(y.zurueck_name)}. Grund: ${esc(y.zurueck_grund)}</p>`).join("");
  function karteHTML(x, d) {
    const zeilen = d.fahrten.map((f) => {
      const b = gueltige(d, f);
      const offen = f.ergebnis === "reif" && !neuere(d, f) && !fertig(x, f) && !b && !d.ohneBest && !d.fehler;
      return `<li class="btf-zeile"><div class="btf-kopf"><div><b>${ergebnis(f)}</b><span>${tag(f.beginn)}, ${minuten(f)}, ${esc(f.fahrlehrer_name)}</span>${TK.ergebnisZeilen(f.eintraege).map((z) => `<span>${esc(z)}</span>`).join("")}</div><button type="button" class="knopf" data-btf-ansehen="${esc(f.id)}">Ansehen</button></div>
        ${gutHTML(b, b && neuere(d, f))}
        ${offen ? `<div class="btf-offen"><b>${darfBestaetigen() ? "Bitte noch bestätigen" : "Die Leitung muss noch bestätigen"}</b><span data-btf-pflicht>${offenText(x, f)}</span>${darfBestaetigen() ? `<button type="button" class="knopf haupt" data-btf-best="${esc(f.id)}">Prüfen und bestätigen</button>` : ""}</div>` : ""}
        ${altHTML(d, f)}</li>`;
    }).join("");
    return `<h3>Prüfungstestfahrten</h3>${klasseVon(x) === "B197" ? `<p class="leise">Das ist nicht die B197-Testfahrt.</p>` : ""}${d.fehler ? `<p class="leise">Gerade nicht vollständig geladen. <button type="button" class="knopf" data-btf-neu>Neu laden</button></p>` : ""}${zeilen ? `<ul class="btf-liste">${zeilen}</ul>` : d.fehler ? "" : `<p class="leise">Noch keine. Die Testfahrt startet der Fahrlehrer in der App.</p>`}`;
  }
  const offenText = (x, f) => { if (klasseAnders(x, f)) return `Testfahrt in Klasse ${esc(f.klasse)}, in der Akte steht ${esc(klasseVon(x))}`; if (typeof istUmschreiber === "function" && istUmschreiber(x)) return "Umschreiber, ohne Pflichtfahrten"; const p = pflicht(x); return p ? "Pflichtfahrten: " + esc(pflichtText(p)) : "Pflichtfahrten werden geladen"; };
  // Platz in der Akte: sofort gefüllt, wenn der Stand schon da ist (kein Flackern beim Neuzeichnen)
  function slot(x) { const t = st(), d = t.an && t.je[x.id]; return `<section class="karte akte-karte" id="btfKarte"${d ? "" : " hidden"}>${d ? karteHTML(x, d) : ""}</section>`; }
  const hier = (sid) => { const k = document.getElementById("btfKarte"); return k && akteId() === sid ? k : null; };
  function malen(x) { const k = hier(x.id), t = st(), d = t.an && t.je[x.id]; if (!k) return; k.hidden = !d; k.innerHTML = d ? karteHTML(x, d) : ""; if (d) knoepfe(k, x, d); }
  // Beim direkten Öffnen einer Akte zeichnet buero.js, bevor buero-nachweis.js geladen ist: erst danach nach den Pflichtfahrten fragen
  const seiteFertig = document.readyState === "complete" ? Promise.resolve() : new Promise((ja) => document.addEventListener("DOMContentLoaded", ja, { once: true }));
  function binde(ziel, x) {
    if (!ziel.querySelector("#btfKarte") || !darfSehen()) return;
    malen(x);
    Promise.all([laden(x.id), seiteFertig]).then(([d]) => {
      malen(x); // Pflichtfahrten nachladen, wenn sie gebraucht werden
      const k = hier(x.id), stand = pflicht(x) && NW.stand[x.id];
      if (!d || !k || !k.querySelector("[data-btf-pflicht]") || typeof nwLadenGeteilt !== "function" || (stand && stand.geladenAm >= (S.geladenAm ? S.geladenAm.getTime() : 0))) return;
      nwLadenGeteilt(x.id).then((r) => { if (!r.fehler) return malen(x); const k2 = hier(x.id); if (k2 && !pflicht(x)) k2.querySelectorAll("[data-btf-pflicht]").forEach((s) => { s.textContent = "Pflichtfahrten gerade nicht abrufbar"; }); });
    });
  }
  function knoepfe(k, x, d) {
    const an = (n, f) => k.querySelectorAll(`[data-btf-${n}]`).forEach((b) => b.addEventListener("click", () => f(b.getAttribute("data-btf-" + n), b)));
    an("ansehen", (id) => ansehen(d.fahrten.find((f) => f.id === id))); an("druck", (id) => bestaetigungDrucken(x, id));
    an("best", (id) => { if (oeffnet) return; oeffnet = true; bestaetigenDialog(x, d.fahrten.find((f) => f.id === id)).finally(() => { oeffnet = false; }); }); an("zurueck", (id) => zurueckDialog(x, d.best.find((b) => b.id === id)));
    an("neu", (_, b) => { b.disabled = true; laden(x.id, true).then(() => malen(x)); });
  }

  /* ---------- Bestätigen und zurückziehen (nur Leitung und Super-Admin) ---------- */
  const fehlerText = (r) => (r.error ? dbFehlerText(r.error) : "keine Antwort");
  // Beim Senden: Knopf zeigt es an, die Zurück-Taste fragt nicht mehr nach „verwerfen“. Nach dem Ja des Servers sofort schließen, die Karte lädt im Hintergrund nach.
  async function senden(form, text, abfrage) {
    const k = form.querySelector("footer [value=ok]"), alt = k.textContent, dlg = form.closest("dialog"); k.disabled = true; k.textContent = text; delete dlg.dataset.geaendert;
    const r = await abfrage; k.textContent = alt; if (r.error) dlg.dataset.geaendert = "1"; return r;
  }
  let oeffnet = false; // langsames Netz: nicht zwei Fenster
  async function bestaetigenDialog(x, f) {
    if (!f) return; const um = typeof istUmschreiber === "function" && istUmschreiber(x);
    const anders = klasseAnders(x, f);
    // Pflichtfahrten immer frisch: Was hier steht, wird festgeschrieben
    const [nw, bk] = await Promise.all([!um && !anders && typeof nwLadenGeteilt === "function" ? nwLadenGeteilt(x.id) : null, supa.from("fahrschule_briefkopf").select("strasse").eq("fahrschule_id", S.fsId).maybeSingle().then((r) => r, () => ({ error: true }))]);
    if (!hier(x.id)) return; // inzwischen woanders
    const p = um || anders || !nw || nw.fehler ? null : pflicht(x), geb = schuelerGeb(x), z = TK.zaehlen(f.eintraege);
    const warnung = [anders && `Die Testfahrt war Klasse ${f.klasse}, in der Akte steht Klasse ${klasseVon(x)}. Bitte die Pflichtfahrten im Ausbildungsnachweis prüfen.`, String(x.name || "").trim() !== f.schueler_name && `In der Testfahrt steht der Name „${f.schueler_name}“. Auf das Blatt kommt der Name aus der Akte.`,
      pflichtFehlt(p) && "Im Ausbildungsnachweis fehlen noch Pflichtfahrten." + ohneArt(x), !um && !anders && !p && "Die Pflichtfahrten konnten gerade nicht geladen werden. Bitte im Reiter „Ausbildungsnachweis“ nachsehen.", !/^\d{4}-\d{2}-\d{2}$/.test(geb) && "Das Geburtsdatum fehlt in der Akte. Auf dem Blatt bleibt dafür eine Zeile zum Ausfüllen.",
      !bk.error && !String((bk.data || {}).strasse || "").trim() && "Die Anschrift der Fahrschule fehlt auf dem Blatt. Bitte zuerst unter Einstellungen › „Vertrag & Briefkopf“ eintragen.",
      (z.erheblich || z.stop) && `In der Testfahrt gab es ${[z.erheblich && (z.erheblich === 1 ? "einen erheblichen Fehler" : z.erheblich + " erhebliche Fehler"), z.stop && (z.stop === 1 ? "einen Eingriff" : z.stop + " Eingriffe")].filter(Boolean).join(" und ")}.`].filter(Boolean);
    const dlg = oeffneDialog("Prüfungsreife bestätigen", `${akteDl([["Schüler", x.name || f.schueler_name], ["Geburtsdatum", /^\d{4}-\d{2}-\d{2}$/.test(geb) ? datumDE(geb) : "", false, true], ["Prüfungstestfahrt", `Klasse ${f.klasse}${!anders && klasseVon(x) && klasseVon(x) !== f.klasse ? ` (Akte: ${klasseVon(x)})` : ""}, ${tag(f.beginn)}, ${minuten(f)}`], ["Festgestellt von", f.fahrlehrer_name], ["Pflichtfahrten", um ? "entfallen (Umschreiber)" : p ? pflichtText(p) : "", false, true]])}
      ${warnung.length ? `<div class="btf-offen">${warnung.map((w) => `<span>${esc(w)}</span>`).join("")}</div>` : ""}
      <p class="btf-vor">Bestätigen darf nur, wer die Fahrschule besitzt oder verantwortlich leitet. Danach ist nichts mehr zu ändern, nur mit Grund zurückzuziehen.</p>
      <label class="btf-haken"><input type="checkbox" name="ok"><span>Die praktische Ausbildung ist abgeschlossen</span></label>`, async (form) => {
      if (!form.ok.checked) { toast("Bitte den Haken setzen: Die praktische Ausbildung ist abgeschlossen.", true); form.ok.focus(); return false; }
      const r = await senden(form, "Wird bestätigt …", supa.rpc("pruefungsreife_bestaetigen", { p_testfahrt: f.id, p_ok: true, p_stand: p }));
      if (r.error || !r.data || !r.data.ok) { toast("Nicht bestätigt: " + fehlerText(r), true); laden(x.id, true).then(() => malen(x)); return false; }
      laden(x.id, true).then(() => malen(x)); toast(r.data.neu ? "Prüfungsreife bestätigt" : "War schon bestätigt"); return true;
    }, "Bestätigen");
    dlg.querySelector(".dialog-inhalt").scrollTop = 0; // kleine Handys: oben anfangen, nicht beim Haken
  }
  const akteDa = (sid) => S.schueler.some((s) => s.id === sid);
  function zurueckDialog(x, b, danach) {
    if (!b) return;
    oeffneDialog("Bestätigung zurückziehen", `<p>Die Bestätigung vom ${tag(b.bestaetigt_am)} gilt dann nicht mehr. Ausgedruckte Blätter bitte einsammeln.</p>${akteDa(x.id) && x.fahrlehrer_id ? `<p>Sag bitte auch ${esc(lehrerName(x.fahrlehrer_id))} Bescheid, besonders wenn die Prüfung bald ist.</p>` : ""}<div class="formular"><label class="voll">${akteDa(x.id) ? "Grund, auch in der App zu lesen" : "Grund"}<input type="text" name="grund" required minlength="3" maxlength="300" autocomplete="off" placeholder="z. B. falscher Schüler"></label></div>`, async (form) => {
      const r = await senden(form, "Wird zurückgezogen …", supa.rpc("pruefungsreife_zurueckziehen", { p_id: b.id, p_grund: form.grund.value }));
      if (r.error) { toast("Nicht zurückgezogen: " + fehlerText(r), true); return false; }
      laden(x.id, true).then(() => (danach ? danach() : malen(x))); toast(r.data === false ? "War schon zurückgezogen" : "Bestätigung zurückgezogen"); return true;
    }, "Zurückziehen");
  }

  /* ---------- Nachweise ohne Akte: Schüler › Archiv, unter der Tabelle (das Suchfeld darf beim Tippen nicht springen), mit Hinweis neben der Schülerzahl. Nur da, wenn es welche gibt. Die Suche der Seite gilt auch hier ---------- */
  let ohneOffen = false, ohneMale = null; // ohneMale: zeichnet den Kasten, der gerade zu sehen ist
  const frageJe = async (ids, abfrage) => { const alle = []; for (let i = 0; i < ids.length; i += 50) { const r = await alleSeiten(() => abfrage(ids.slice(i, i + 50))); if (r.error) return r; alle.push(...r.data); } return { data: alle }; };
  async function ohneAkteHolen() { // Liste der Schüler-Ids; null = nichts zu zeigen, false = nicht geladen
    const t = st(), fs = S.fsId, kannte = t.an; if (!darfSehen()) return null;
    if (!(await standHolen(t))) return kannte ? false : null; if (!t.an) return null;
    const a = await alleSeiten(() => supa.from("pruefungs_testfahrten").select("id,schueler_id").eq("fahrschule_id", fs).eq("ergebnis", "reif").order("id")); if (a.error) return false;
    let weg = [...new Set(a.data.map((f) => f.schueler_id))].filter((id) => !akteDa(id)); if (!weg.length) return [];
    // frisch nachsehen: Ein eben erst angelegter Schüler hat eine Akte, die hier noch nicht geladen ist
    const s = await frageJe(weg, (l) => supa.from("schueler").select("id,status").eq("fahrschule_id", fs).in("id", l).order("id")); if (s.error) return false;
    const da = new Set(s.data.filter((y) => y.status !== "geloescht").map((y) => y.id)); weg = weg.filter((id) => !da.has(id)); if (!weg.length) return [];
    const [f, b] = await Promise.all([frageJe(weg, (l) => supa.from("pruefungs_testfahrten").select(FAHRT).eq("fahrschule_id", fs).in("schueler_id", l).order("beginn", { ascending: false }).order("id")),
      frageJe(weg, (l) => supa.from("pruefungsreife_bestaetigungen").select("*").eq("fahrschule_id", fs).in("schueler_id", l).order("bestaetigt_am", { ascending: false }).order("id"))]);
    if (f.error || (b.error && !prTabelleFehlt(b.error)) || st() !== t) return false;
    for (const id of weg) t.je[id] = { fahrten: f.data.filter((y) => y.schueler_id === id), best: (b.data || []).filter((y) => y.schueler_id === id), ohneBest: !!b.error, fehler: false };
    return weg;
  }
  // o.suche: Text der Schülersuche. o.nurTreffer: Reiter „Alle“, dort nur zeigen, wenn die Suche hier etwas findet
  function ohneAkte(karte, o) {
    if (!darfSehen() || !karte) return; const box = document.createElement("div"), suche = String((o && o.suche) || "").trim().toLowerCase(); box.id = "btfOhne"; karte.after(box);
    const zahl = karte.querySelector("[data-zahl-schueler]"), hin = document.createElement("div"); hin.id = "btfOhneHin"; if (zahl) zahl.after(hin);
    const holen = () => { const t = st(), los = Date.now(); return ohneAkteHolen().catch(() => false).then((weg) => { if (st() !== t) return; if (weg) { t.ohne = weg; t.ohneZeit = los; } if (ohneMale) ohneMale(weg || t.ohne || [], weg === false); }); }; // Fahrschule inzwischen gewechselt: verwerfen
    const male = ohneMale = (weg, halb) => {
      if (!box.isConnected) return; const t = st(), liste = weg.filter((id) => t.je[id] && !akteDa(id)).flatMap((id) => t.je[id].fahrten.filter((f) => f.ergebnis === "reif").map((f) => [id, t.je[id], f])).filter(([, , f]) => !suche || f.schueler_name.toLowerCase().includes(suche)).sort((a, b) => a[2].schueler_name.localeCompare(b[2].schueler_name, "de") || (a[2].beginn < b[2].beginn ? 1 : -1));
      if (!liste.length && (!halb || (o && o.nurTreffer))) { box.innerHTML = hin.innerHTML = ""; return; }
      hin.innerHTML = liste.length ? `<button type="button" class="knopf">${liste.length === 1 ? "1 Nachweis" : liste.length + " Nachweise"} ohne Akte weiter unten</button>` : "";
      if (liste.length) hin.firstElementChild.addEventListener("click", () => { ohneOffen = box.firstElementChild.open = true; box.scrollIntoView({ block: "start" }); box.querySelector("summary").focus({ preventScroll: true }); });
      box.innerHTML = `<details class="karte nw-details"${ohneOffen || (suche && liste.length) ? " open" : ""}><summary>Prüfungsreife ohne Akte${liste.length ? ` (${liste.length})` : ""}</summary>
        <p class="leise">Diese Schüler sind gelöscht oder in einer anderen Fahrschule. Der unterschriebene Nachweis bleibt noch ${t.jahre} Jahre nach dem Jahr, in dem die Ausbildung hier endete. Danach wird er von selbst gelöscht.</p>
        ${halb ? `<p class="leise">Gerade nicht vollständig geladen. <button type="button" class="knopf" data-btf-neu>Neu laden</button></p>` : ""}
        <ul class="btf-liste">${liste.map(([, d, f]) => `<li class="btf-zeile"><div class="btf-kopf"><div><b>${esc(f.schueler_name)}</b><span>Klasse ${esc(f.klasse)}, Testfahrt am ${tag(f.beginn)}, ${esc(f.fahrlehrer_name)}</span></div><button type="button" class="knopf" data-btf-ansehen="${esc(f.id)}">Ansehen</button></div>${gutHTML(gueltige(d, f), neuere(d, f))}${gueltige(d, f) || d.ohneBest ? "" : neuere(d, f) ? `<p class="btf-alt">Danach gab es eine neuere Testfahrt. Es zählt die letzte.</p>` : altHTML(d, f) ? "" : `<p class="btf-alt">Nicht bestätigt</p>`}${altHTML(d, f)}</li>`).join("")}</ul></details>`;
      const an = (n, fn) => box.querySelectorAll(`[data-btf-${n}]`).forEach((b) => b.addEventListener("click", () => fn(b.getAttribute("data-btf-" + n), b))), vonBest = (id) => liste.find(([, d]) => d.best.some((b) => b.id === id));
      box.querySelector("summary").addEventListener("click", () => { ohneOffen = !box.firstElementChild.open; });
      an("ansehen", (id) => ansehen(liste.find(([, , f]) => f.id === id)[2])); an("druck", (id) => bestaetigungDrucken({ id: vonBest(id)[0] }, id, holen));
      an("zurueck", (id) => { const [sid, d] = vonBest(id); zurueckDialog({ id: sid }, d.best.find((b) => b.id === id), holen); }); an("neu", (_, b) => { b.disabled = true; holen(); });
    };
    const t = st(); if (t.an && t.ohne) male(t.ohne); // sofort aus dem Gemerkten: kein Flackern beim Suchen
    if (!t.ohneZeit || Date.now() - t.ohneZeit > 300000 || (S.geladenAm && S.geladenAm.getTime() > t.ohneZeit)) seiteFertig.then(holen);
  }

  /* ---------- Ansehen und drucken ---------- */
  const minute = (e) => `Minute ${Math.floor((Number(e.s) || 0) / 60) + 1}`, schwere = (e) => (TK.istFehler(e.k) ? (e.e ? "erheblich" : "leicht") : "");
  const stellen = (f) => (f.eintraege || []).map((e) => [minute(e), TK.titel(e), schwere(e)]);
  // Mit Stellen wird nach Stelle gruppiert; alte Fahrten (ohne Stelle) bleiben die Liste wie bisher
  const STAND = { sicher: "sicher", fehler: "mit Fehler", eingriff: "mit Eingriff", offen: "nicht bewertet" };
  const mitStellen = (f) => (f.eintraege || []).some(TK.istOrt);
  const gruppen = (f) => TK.gruppen(f.eintraege).map((g) => Object.assign(g, g.ort && { stand: TK.standOrt(f.eintraege, g.ort.n), erheblich: g.teile.some((t) => !!t.x.e && TK.istFehler(t.x.k)) }));
  /* Angaben aus A3: Punkte f am Fehler oder Eingriff, Korrekturzüge kz und neue Schilder an der Stelle. Fahrten ohne solche Angaben laufen genau wie vorher. */
  const SEITE = "Einige Angaben dieser Fahrt konnten nicht geladen werden. Bitte die Seite neu laden.", LAEDT = "Die einzelnen Fehlerpunkte werden geladen.", OHNE = "Die einzelnen Fehlerpunkte konnten nicht geladen werden.", OHNE_DRUCK = "Die Fehlerpunkte konnten gerade nicht geladen werden. Bitte noch einmal versuchen.";
  const eintraege = (f) => f.eintraege || [], fremdesSchild = (e) => TK.istOrt(e) && !TK.ORTE.some((y) => y.o === e.o);
  const neueAngaben = (f) => eintraege(f).some((e) => e.f != null || e.kz != null || fremdesSchild(e)), hatPunkte = (f) => eintraege(f).some((e) => e.f != null);
  const unlesbar = (e) => fremdesSchild(e) || (e.kz != null && !TK.zuegeText(e)) || (e.f != null && (TK.istOrt(e) || !Array.isArray(e.f) || !e.f.length || (!!TK.punktFeld && e.f.some((c) => !TK.punktFeld(c)))));
  // Was fehlt gerade? "" = alles lesbar. Der ältere Rechenkern (kurz nach einem Update noch im Browser) kennt TK.zuegeText nicht: das zuerst prüfen.
  const fehltText = (f) => (!neueAngaben(f) ? "" : !TK.zuegeText || eintraege(f).some(unlesbar) ? SEITE : hatPunkte(f) && !TK.punktFeld ? OHNE : "");
  const brauchtKatalog = (f) => !!TK.zuegeText && !TK.punktFeld && hatPunkte(f);
  let katalogLauf = null; // Fehlerkatalog erst laden, wenn eine Fahrt ihn braucht. Misslungen: der nächste Versuch lädt neu
  const katalog = () => katalogLauf || (katalogLauf = new Promise((ja, nein) => {
    const sk = document.createElement("script"); sk.src = "testfahrt-katalog.js"; setTimeout(nein, 10000); // kein Netz darf den Knopf nicht für immer festhalten
    sk.onload = () => (TK.punktFeld ? ja() : nein()); sk.onerror = nein; document.head.appendChild(sk);
  }).catch(() => { katalogLauf = null; }));
  const punkteSatz = (e) => (TK.punkteSatz && e.f != null ? TK.punkteSatz(e) : ""), zuegeSatz = (e) => (TK.zuegeText ? TK.zuegeText(e) : "");
  const klein = (t) => (t ? `<small class="btf-punkte">${esc(t)}</small>` : ""), ortZeit = (e) => minute(e) + (zuegeSatz(e) ? ", " + zuegeSatz(e) : "");
  const stand = (g) => `<span class="btf-stand">${TK.standZeichen(g.stand, g.erheblich)}<span>${STAND[g.stand]}</span></span>`;
  function listeHTML(f) {
    if (!mitStellen(f)) { const l = stellen(f); return l.length ? `<ul class="btf-stellen">${f.eintraege.map((e, i) => `<li><span class="btf-mini">${TK.bild(e)}</span><span><b>${l[i][1]}${l[i][2] ? ", " + l[i][2] : ""}</b> in ${l[i][0]}${klein(punkteSatz(e))}</span></li>`).join("")}</ul>` : ""; }
    const zl = (e, was, rest) => `<div class="btf-zl"><span class="btf-mini">${TK.bild(e)}</span><span class="btf-was">${was}</span>${rest}</div>`, grad = (e) => (schwere(e) ? `<span class="btf-grad${e.e ? " ernst" : ""}">${schwere(e)}</span>` : "");
    return `<ul class="btf-gruppen">${gruppen(f).map((g) => { if (!g.ort) { const e = g.teile[0].x; return `<li>${zl(e, `<b>${esc(TK.titel(e))}</b><span>${minute(e)}, ohne Stelle</span>${klein(punkteSatz(e))}`, grad(e))}</li>`; }
      return `<li>${zl(g.ort, `<b>${esc(TK.titel(g.ort))}</b><span>${ortZeit(g.ort)}</span>`, stand(g))}${g.teile.length ? `<ul>${g.teile.map(({ x }) => `<li>${zl(x, esc(TK.titel(x)) + klein(punkteSatz(x)), grad(x))}</li>`).join("")}</ul>` : ""}</li>`; }).join("")}</ul>`;
  }
  // Im Druck stehen echte Schilder als <img> mit voller Adresse: Nur darauf wartet DRUCK vor dem Drucken (Bilder in einem SVG zählt es nicht).
  function druckBild(e) {
    const o = TK.istOrt(e) && TK.ORTE.find((y) => y.o === e.o);
    return `<span class="btf-z">${o && o.bild ? `<img src="${DRUCK.esc(new URL(o.bild, location.href).href)}" alt="">` : TK.bild(e)}</span>`;
  }
  const druckSchwere = (e) => (schwere(e) === "erheblich" ? "<b>erheblich</b>" : schwere(e)); // auch schwarzweiß gedruckt zu erkennen
  const druckKlein = (t) => (t ? `<small class="btf-punkte">${DRUCK.esc(t)}</small>` : "");
  function druckListe(f) {
    if (!mitStellen(f)) { const l = stellen(f); return l.length ? `<h2>Einträge</h2><table><thead><tr><th>Zeit</th><th>Bereich</th><th>Schwere</th></tr></thead><tbody>${l.map(([zeit, name], i) => `<tr><td>${DRUCK.esc(zeit)}</td><td>${DRUCK.esc(name)}${druckKlein(punkteSatz(f.eintraege[i]))}</td><td>${druckSchwere(f.eintraege[i])}</td></tr>`).join("")}</tbody></table>` : ""; }
    const tr = (klasse, zeit, e, name, rechts) => `<tr class="${klasse}"><td>${zeit}</td><td><div>${druckBild(e)}<span>${name}</span></div></td><td>${rechts}</td></tr>`;
    return `<h2>Stellen und Einträge</h2><table class="btf-druck"><thead><tr><th>Zeit</th><th>Stelle und Bereich</th><th>Stand und Schwere</th></tr></thead>${gruppen(f).map((g) => { if (!g.ort) { const e = g.teile[0].x; return `<tbody>${tr("", minute(e), e, DRUCK.esc(TK.titel(e)) + ", ohne Stelle" + druckKlein(punkteSatz(e)), druckSchwere(e))}</tbody>`; }
      return `<tbody>${tr("btf-ort", minute(g.ort), g.ort, `<b>${DRUCK.esc(TK.titel(g.ort))}</b>${druckKlein(zuegeSatz(g.ort))}`, stand(g))}${g.teile.map(({ x }) => tr("btf-teil", minute(x) === minute(g.ort) ? "" : minute(x), x, DRUCK.esc(TK.titel(x)) + druckKlein(punkteSatz(x)), druckSchwere(x))).join("")}</tbody>`; }).join("")}</table>`;
  }
  // Tempo 30 ist selbst gezeichnet und braucht seine Schrift auch im Druckfenster
  const druckCss = () => `@font-face{font-family:Barlow;font-weight:700;src:url("${new URL("fonts/barlow-latin-700-normal.woff2", location.href).href}") format("woff2")}.btf-druck{--tf-gut:#1E7A45;--tf-gelb:#A86A00}.dok .btf-druck tbody{break-inside:avoid}.dok .btf-druck td{vertical-align:middle}.dok .btf-druck td:first-child{width:24mm}.dok .btf-druck td:last-child{width:40mm}.btf-druck td>div{display:flex;align-items:center;gap:2.5mm}.btf-z{flex:0 0 8mm;height:8mm;display:flex;align-items:center;justify-content:center}.btf-z img,.btf-z svg{display:block;width:100%;height:100%;object-fit:contain}.btf-druck .btf-teil td:nth-child(2){padding-left:6mm}.btf-druck .btf-teil .btf-z{flex-basis:6mm;height:6mm}.btf-druck .btf-stand{display:flex;align-items:center;gap:1.5mm}.btf-druck .btf-stand svg{flex:0 0 5mm;width:5mm;height:5mm}`;
  const PUNKTE_CSS = ".dok .btf-punkte{display:block;margin-top:.6mm;font-size:8.5pt;font-weight:400;line-height:1.4;color:#333}";
  async function unterschriften(f) { if (f.ergebnis !== "reif") return null; const r = await supa.from("pruefungs_testfahrten").select("unterschrift_lehrer,unterschrift_schueler").eq("id", f.id).maybeSingle(); const u = r.data; return u && BILD.test(u.unterschrift_lehrer || "") && BILD.test(u.unterschrift_schueler || "") ? u : false; }
  const daten = (f) => [["Testfahrt", wann(f)], ["Gefahren", minuten(f)], ["Ergebnis", TK.ergebnisText(f.eintraege)], ["Fahrlehrer", f.fahrlehrer_name], f.ergebnis === "reif" && ["Bestätigt vom Fahrlehrer", `Mindestens ${Number(f.fahrzeit_min) || 0} Minuten reine Fahrzeit${f.fahrten === "ja" ? "; Überland, Autobahn und Nacht gefahren" : ""}`]].filter(Boolean);
  function ansehen(f) {
    if (!f) return; let u = null, laedt = brauchtKatalog(f);
    // Nur Fahrten mit Angaben aus A3 bekommen den Rahmen: Er wird neu gezeichnet, sobald der Katalog da ist
    const liste = () => { const t = laedt ? LAEDT : fehltText(f); return (t ? `<p class="leise btf-hinweis" role="status">${t}</p>` : "") + listeHTML(f); };
    const maleListe = () => { const k = dlg.querySelector("[data-btf-liste]"); if (k) k.innerHTML = liste(); };
    const holeKatalog = () => (brauchtKatalog(f) ? katalog() : Promise.resolve()).then(() => { laedt = false; maleListe(); });
    const zeigeSig = (r) => { const k = dlg.querySelector("[data-btf-sig]"); if (k) k.innerHTML = r ? `<figure><img src="${r.unterschrift_lehrer}" alt="Unterschrift Fahrlehrer"><figcaption>${esc(f.fahrlehrer_name)}, Fahrlehrer</figcaption></figure><figure><img src="${r.unterschrift_schueler}" alt="Unterschrift Schüler"><figcaption>${esc(f.schueler_name)}</figcaption></figure>` : `<p class="leise">Die Unterschriften konnten nicht geladen werden.</p>`; };
    const dlg = oeffneDialog(ergebnis(f), `<p><b>${esc(f.schueler_name)}</b>, Klasse ${esc(f.klasse)}</p>${akteDl(daten(f))}<div class="btf-bild">${TK.strasse(f.eintraege, f.dauer_s)}</div>
      ${neueAngaben(f) ? `<div data-btf-liste>${liste()}</div>` : listeHTML(f)}
      ${f.ergebnis === "reif" ? `<div class="btf-sig" data-btf-sig><p class="leise">Unterschriften werden geladen</p></div>` : ""}`, async () => { if (neueAngaben(f)) await holeKatalog(); const fehlt = fehltText(f); if (fehlt) { toast(fehlt === OHNE ? OHNE_DRUCK : fehlt, true); return false; } if (u === null && f.ergebnis === "reif") u = await unterschriften(f).catch(() => false); if (u === false) { toast("Die Unterschriften konnten gerade nicht geladen werden. Bitte noch einmal versuchen.", true); u = null; return false; } if (u) zeigeSig(u); testfahrtDrucken(f, u); return false; }, "Drucken", { abbrechenText: "Schließen" });
    dlg.classList.add("btf-dialog"); if (laedt) holeKatalog();
    if (f.ergebnis === "reif") unterschriften(f).catch(() => false).then((r) => { u = r || null; zeigeSig(r); });
  }
  const tabelle = (l) => `<table class="btf-t"><tbody>${l.map(([a, b]) => `<tr><td>${DRUCK.esc(a)}</td><td>${b === null ? '<span class="btf-frei"></span>' : DRUCK.esc(b)}</td></tr>`).join("")}</tbody></table>`;
  const EXTRA = `@media screen and (max-width:600px){.dok .btf-t td:first-child{width:38% !important}}.dok .btf-t td:first-child{width:52mm;color:#555}.dok .btf-t td{font-size:11pt;padding:2.6mm 2mm 2.6mm 0}.btf-frei{display:inline-block;width:60mm;border-bottom:.6pt solid #666;height:1.1em}.btf-bilder{display:flex;gap:14mm;margin-top:8mm;break-inside:avoid}.btf-bilder div{flex:1;font-size:8.5pt;color:#555}.btf-bilder img{display:block;width:100%;max-height:26mm;object-fit:contain;border-bottom:.6pt solid #666}.btf-satz{font-size:11.5pt;margin-top:8mm !important}.dunterschrift{margin-top:26mm}`;
  const fenster = (titel, html) => DRUCK.fenster(titel, html, { auto: false, blockiert: "Bitte Pop-ups für das Drucken erlauben." });
  function testfahrtDrucken(f, u) {
    fenster("Prüfungstestfahrt", DRUCK.dokument({ titel: "Prüfungstestfahrt", untertitel: ergebnis(f), fussTitel: "Prüfungstestfahrt " + f.schueler_name, fahrschule: (S.fs && S.fs.name) || "", logo: DRUCK.logoUrl(S.fs && S.fs.slug), bezug: { wer: f.schueler_name, zeilen: ["Klasse " + f.klasse] }, extraCss: EXTRA + druckCss() + (neueAngaben(f) ? PUNKTE_CSS : ""), leiste: true,
      body: tabelle(daten(f)) + druckListe(f)
        + (u ? `<div class="btf-bilder"><div><img src="${u.unterschrift_lehrer}" alt="">${DRUCK.esc(f.fahrlehrer_name)}, Fahrlehrer</div><div><img src="${u.unterschrift_schueler}" alt="">${DRUCK.esc(f.schueler_name)}</div></div>` : "") }));
  }
  function bestaetigungHTML(b) {
    const i = b.inhalt || {}, geb = /^\d{4}-\d{2}-\d{2}$/.test(i.geburtsdatum || "") ? datumDE(i.geburtsdatum) : null;
    return DRUCK.dokument({ titel: "Bestätigung der Prüfungsreife", fussTitel: "Prüfungsreife " + (i.schueler || ""), fahrschule: i.fahrschule || "", zeilen: [i.strasse, i.ort], logo: DRUCK.logoUrl(S.fs && S.fs.slug), extraCss: EXTRA, leiste: true,
      body: tabelle([["Fahrschüler", i.schueler || ""], ["Geboren am", geb], ["Klasse", i.klasse || ""], ["Prüfungstestfahrt", `${datumDE(i.testfahrt_am)}, ${i.minuten} Minuten`], ["Festgestellt von", `${i.fahrlehrer || ""}, Fahrlehrer`], ["Bestätigt am", tag(b.bestaetigt_am)]])
        + `<p class="btf-satz">Wir bestätigen: Die praktische Ausbildung ist abgeschlossen und die Prüfungsreife ist festgestellt.</p><div class="dunterschrift"><div>Ort, Datum</div><div>${DRUCK.esc(b.bestaetigt_name)}, Inhaber oder verantwortliche Leitung</div></div>` });
  }
  async function bestaetigungDrucken(x, id, danach) { // vorher kurz nachsehen: ein anderer Platz kann sie zurückgezogen haben (ohne Antwort nach 3 s gilt der Stand auf dem Schirm)
    const d = (await Promise.race([laden(x.id, true), new Promise((ja) => setTimeout(ja, 3000))])) || st().je[x.id], b = d && d.best.find((y) => y.id === id), f = b && d.fahrten.find((y) => y.id === b.testfahrt_id);
    if (!b || b.zurueck_am || (f && neuere(d, f))) { danach ? danach() : malen(x); toast(!b && d && d.fehler ? "Die Bestätigung ist gerade nicht abrufbar. Bitte noch einmal versuchen." : "Diese Bestätigung gilt nicht mehr.", true); return; }
    fenster("Bestätigung der Prüfungsreife", bestaetigungHTML(b));
    if (!(b.inhalt || {}).strasse) toast("Auf dem Blatt fehlt die Anschrift der Fahrschule. Sie steht unter Einstellungen › „Vertrag & Briefkopf“ und gilt für die nächste Bestätigung.");
  }

  const css = document.createElement("style"); css.textContent = `
#btfOhneHin:not(:empty){margin:8px 0;}#btfOhne summary::after{content:"";flex:0 0 9px;height:9px;margin:0 6px 4px auto;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg);}#btfOhne details[open] summary::after{margin-bottom:-4px;transform:rotate(225deg);}
.btf-liste,.btf-stellen{list-style:none;margin:0;padding:0;}.btf-zeile{padding:14px 0;border-top:1px solid var(--line);}.btf-zeile:first-child{border-top:0;}
.btf-kopf,.btf-gut{display:flex;align-items:center;gap:12px;flex-wrap:wrap;}.btf-kopf>div:first-child,.btf-gut>div:first-child{flex:1 1 200px;min-width:0;}.btf-zeile b,.btf-kopf span,.btf-gut span,.btf-offen span,.btf-offen b{display:block;overflow-wrap:anywhere;}.btf-kopf span,.btf-gut span{color:var(--muted);}
.btf-gut,.btf-offen{margin-top:12px;padding:12px 14px;border-radius:12px;border:1px solid var(--line);}.btf-offen{background:#FFF6E0;border-color:#E0A73E;color:#4A3000;}.btf-offen .knopf{margin-top:10px;background:#24242A;border-color:#24242A;color:#fff;}.btf-gut{background:var(--gruen-soft);border-color:var(--gruen);}.btf-gut.alt{background:none;border-color:var(--line);}.btf-gut .knopfreihe{margin:0;}.btf-vor{margin:14px 0 0;}.btf-alt{margin:10px 0 0;color:var(--muted);overflow-wrap:anywhere;}
.btf-haken{display:flex;align-items:center;gap:12px;min-height:48px;margin:14px 0 6px;font-weight:700;cursor:pointer;}.btf-haken input{flex:0 0 24px;width:24px;height:24px;margin:0;accent-color:var(--gruen);}
.btf-bild{background:#CFE3D1;color:#24242A;border-radius:12px;padding:12px;margin:14px 0;}.btf-bild svg{display:block;width:100%;max-height:340px;}.btf-bild .tf-weitere{text-align:center;margin:6px 0 0;}
.btf-stellen li{display:flex;align-items:center;gap:12px;padding:6px 0;}.btf-mini{flex:0 0 34px;height:34px;}.btf-mini svg{display:block;width:100%;height:100%;}
.btf-stellen,.btf-gruppen{--tf-gut:#1E7A45;--tf-gelb:#A86A00;}@media (prefers-color-scheme:dark) and (min-width:901px) and (min-height:501px),(prefers-color-scheme:dark) and (min-width:901px) and (pointer:fine){.btf-stellen,.btf-gruppen{--tf-gut:#8BE3AE;--tf-gelb:#F2B632;}}
.btf-gruppen,.btf-gruppen ul{list-style:none;margin:0;padding:0;}.btf-gruppen>li{padding:8px 0;border-top:1px solid var(--line);}.btf-gruppen ul{padding-left:20px;}
.btf-zl{display:flex;align-items:center;gap:12px;min-height:44px;}.btf-was{flex:1;min-width:0;overflow-wrap:anywhere;}.btf-was b,.btf-was>span{display:block;}.btf-was>span,.btf-grad{color:var(--muted);}.btf-grad.ernst{color:var(--rot);font-weight:700;}
.btf-gruppen ul .btf-mini{flex-basis:28px;height:28px;}.btf-stand{display:flex;align-items:center;gap:6px;white-space:nowrap;}.btf-stand svg{flex:0 0 20px;width:20px;height:20px;}
@media (max-width:520px){.btf-gruppen>li>.btf-zl{flex-wrap:wrap;row-gap:2px;}.btf-gruppen>li>.btf-zl .btf-stand{flex:0 0 100%;padding-left:46px;box-sizing:border-box;}}
.btf-gruppen ul .btf-was{padding:5px 0;}.btf-punkte{display:block;margin-top:2px;font-size:13px;font-weight:400;line-height:1.45;color:var(--muted);overflow-wrap:anywhere;}.btf-stellen li>span:last-child{min-width:0;}.btf-hinweis{margin:0 0 8px;}
.btf-sig{display:flex;gap:16px;flex-wrap:wrap;margin-top:12px;}.btf-sig figure{flex:1 1 180px;min-width:0;margin:0;}.btf-sig img{display:block;width:100%;background:#fff;border-radius:6px;}.btf-sig figcaption{color:var(--muted);overflow-wrap:anywhere;}`;
  document.head.appendChild(css);
  window.BTF = { slot, binde, ohneAkte, _test: { bestaetigungHTML, laden, st } };
})();
