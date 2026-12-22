/* Fahrlehrer-Kompass – Büro: Nachbesetzung bei Absage (Runde 2, Team T3).
   Wird ein Fahrstunden-Termin frei (Schüler hat online abgesagt, Büro oder Fahrlehrer hat abgesagt), kann das Büro den freien Termin
   per Knopf „Freien Termin anbieten“ passenden Schülern schicken. Wer zuerst bestätigt, bekommt ihn; alle anderen sehen „schon vergeben“.
   Seite #angebote (Unterseite von „Kalender“, Reiter „Angebote“): oben Kennzahlen (frei zum Anbieten, offen, vergeben, abgelaufen),
   darunter die frei gewordenen Termine (aus dem Papierkorb: künftige, abgesagte Fahrstunden, deren Zeit noch frei ist) und alle Angebote.
   Gesendet wird NUR per Knopf, nach Anzeige der Schüler-Liste (einzelne abwählbar, höchstens 10 auf einmal). Eine Automatik gibt es nur als
   Einstellung je Fahrschule (Einstellungen, Thema „Nachbesetzung“), Standard AUS.
   Server: Edge Function public-booking (offer_create, offer_info, offer_accept), Datenbank-Funktionen nachbesetzung_* (Migration 20261221_r2_t3_01).
   Regeln, wer passt: nachbesetzung-kern.js (gleich wie auf dem Server). Alles Neue ist zurücknehmbar: Angebot zurückziehen und wieder öffnen. */
"use strict";
const NB = { fs: null, angebote: null, empf: [], buch: {}, laedt: false, fehler: "", nichtDa: false, zeit: 0 };
const NB_MAX = 10;
const NB_ROLLEN = ["buero", "fahrschule_admin", "super_admin"];
function nbDarf() { return !!(S.profil && NB_ROLLEN.includes(S.profil.rolle)); }
function nbJetzt() { const n = new Date(); return KR.pad2(n.getHours()) + ":" + KR.pad2(n.getMinutes()); }
function nbTag(iso) { return typeof maTagText === "function" ? maTagText(iso) : datumDE(iso); }
function nbZeitText(iso) { try { return new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) + " Uhr"; } catch (e) { return ""; } }

/* ---------- Laden ---------- */
// Angebote und Empfänger der Fahrschule. Fehlt die Tabelle (Migration noch nicht eingespielt), steht „noch nicht freigeschaltet“.
async function nbLaden() {
  if (NB.laedt || !S.fsId) return;
  NB.laedt = true;
  const fs = S.fsId;
  try {
    const a = await supa.from("nachbesetzung_angebote").select("*").eq("fahrschule_id", fs).order("erstellt_am", { ascending: false }).limit(100);
    if (fs !== S.fsId) return;
    if (a.error) { NB.nichtDa = /does not exist|schema cache|42P01|PGRST205/i.test(String(a.error.message) + String(a.error.code)); NB.fs = fs; NB.fehler = a.error.message; NB.angebote = NB.angebote || []; NB.zeit = Date.now(); return; }
    const liste = a.data || [];
    let empf = [];
    for (let i = 0; i < liste.length; i += 50) {
      const e = await supa.from("nachbesetzung_empfaenger").select("id, angebot_id, schueler_id, name, email, status, mail_gesendet_am, mail_fehler").in("angebot_id", liste.slice(i, i + 50).map((x) => x.id));
      if (e.error) { NB.fehler = e.error.message; break; }
      empf = empf.concat(e.data || []);
    }
    // Buchungen der vergebenen Angebote: hat der Gewinner wieder abgesagt, ist der Termin erneut anbietbar
    const buch = {}, bids = liste.filter((x) => x.status === "vergeben" && x.buchung_id).map((x) => x.buchung_id);
    for (let i = 0; i < bids.length; i += 50) { const b = await supa.from("public_bookings").select("id, status").in("id", bids.slice(i, i + 50)); if (!b.error) for (const r of b.data || []) buch[r.id] = r.status; }
    NB.buch = buch;
    NB.fs = fs; NB.angebote = liste; NB.empf = empf; NB.fehler = NB.fehler && !empf.length && liste.length ? NB.fehler : ""; NB.nichtDa = false; NB.zeit = Date.now();
  } catch (e) { NB.fehler = (e && e.message) || "Fehler"; NB.angebote = NB.angebote || []; }
  finally { NB.laedt = false; }
}
// Stand zum Anzeigen: Frist abgelaufene offene Angebote gelten als abgelaufen, eine hängende Reservierung (> 2 Minuten) als offen
function nbStand(a) {
  const jetzt = Date.now();
  let st = a.status;
  if (st === "reserviert" && jetzt - Date.parse(a.reserviert_am || 0) > 120000) st = "offen";
  if (st === "offen" && Date.parse(a.ablauf_am) <= jetzt) st = "abgelaufen";
  return st === "reserviert" ? "vergeben" : st;
}
const NB_STAND_TEXT = { offen: "Offen", vergeben: "Vergeben", abgelaufen: "Abgelaufen", zurueckgezogen: "Zurückgezogen" };
const NB_STAND_PILL = { offen: "blau", vergeben: "gruen", abgelaufen: "gelb", zurueckgezogen: "" };

/* ---------- Welche Termine sind frei geworden? ---------- */
// Abgesagte (gelöschte) künftige Fahrstunden aus dem Papierkorb, deren Zeit im Kalender noch frei ist und die nicht schon angeboten werden
function nbFreieTermine() {
  const alle = (typeof PK !== "undefined" && PK.daten) || [];
  const heute = KR.todayISO(), jetzt = nbJetzt();
  // „vergeben“ zählt nur, solange die Buchung des Gewinners noch gilt (storniert er, ist der Termin wieder anbietbar)
  const offen = (NB.angebote || []).filter((a) => { const st = nbStand(a); return st === "offen" || (st === "vergeben" && !(a.buchung_id && NB.buch[a.buchung_id] && NB.buch[a.buchung_id] !== "bestaetigt")); });
  const aktiv = S.termine.filter((t) => !t.geloescht);
  return alle.filter((t) => {
    if (!KR.FAHR_ARTEN.includes(t.art || "fahrstunde") || !t.fahrlehrer_id || !t.datum || !t.von || !t.bis) return false;
    if (t.datum < heute || (t.datum === heute && String(t.von) <= jetzt)) return false;
    const p = t.payload || {};
    if (p.signed || (typeof nwStorno === "function" && nwStorno(t))) return false;
    const l = S.lehrer.find((x) => x.id === t.fahrlehrer_id);
    if (!l || (typeof fzBuchbar === "function" && !fzBuchbar(l))) return false;
    if (aktiv.some((x) => x.fahrlehrer_id === t.fahrlehrer_id && x.datum === t.datum && String(x.von) < String(t.bis) && String(x.bis) > String(t.von))) return false; // Zeit ist schon wieder belegt
    if (offen.some((a) => a.fahrlehrer_id === t.fahrlehrer_id && String(a.datum).slice(0, 10) === t.datum && a.von === String(t.von).slice(0, 5))) return false;
    return true;
  }).sort((a, b) => (a.datum + a.von).localeCompare(b.datum + b.von));
}

/* ---------- Wer passt? ---------- */
function nbKandidatenListe(t, auchAndere) {
  const heute = KR.todayISO(), bis = KR.addDaysISO(heute, NBKern.BEDARF_TAGE);
  const anzahl = {};
  for (const x of S.termine) {
    if (!x.schueler_id || x.geloescht || !KR.FAHR_ARTEN.includes(x.art || "fahrstunde") || ["abgebrochen", "nicht erschienen", "storniert", "abgesagt"].includes(x.status)) continue;
    if (x.datum >= heute && x.datum <= bis) anzahl[x.schueler_id] = (anzahl[x.schueler_id] || 0) + 1;
  }
  // Schüler mit „Zahlung ausstehend“ bekommen keine Angebote (Online-Buchung ist für sie gesperrt)
  const gesperrt = (x) => (typeof zahlungSperre === "function" && zahlungSperre(x)) || (typeof bueroGesperrt === "function" && bueroGesperrt(x));
  const liste = aktiveSchueler().filter((x) => x.id !== t.schueler_id && !gesperrt(x)).map((x) => ({ id: x.id, name: x.name || "Schüler", email: x.email, telefon: x.telefon, aktiv: true, fahrlehrer_id: x.fahrlehrer_id,
    wartet: wartetArt(x), kuenftig: anzahl[x.id] || 0 }));
  return NBKern.waehleKandidaten(liste, t.fahrlehrer_id, { auchAndere: !!auchAndere, alle: true });
}
// Fahrzeugtyp des Termins (Schalter/Automatik) aus dem Auto, sonst Schalter
function nbTyp(t) {
  const f = typeof terminAuto === "function" ? terminAuto(t) : null;
  const g = f && typeof FPK !== "undefined" && FPK.getriebe ? FPK.getriebe(f) : "";
  return g === "automatik" ? "automatik" : "schalt";
}

/* ---------- Seite ---------- */
function nbZeile(t) {
  const sch = t.schueler_id ? schuelerName(t.schueler_id) : "";
  return `<tr><td><b>${esc(nbTag(t.datum))}</b><div class="unter">${esc(String(t.von).slice(0, 5))}–${esc(String(t.bis).slice(0, 5))}</div></td>
    <td>${esc(lehrerName(t.fahrlehrer_id))}${sch ? `<div class="unter">abgesagt: ${esc(sch)}</div>` : ""}</td>
    <td class="aktionen"><button type="button" class="knopf klein haupt" data-nb-anbieten="${esc(t.id)}">Freien Termin anbieten</button></td></tr>`;
}
function nbAngebotZeile(a) {
  const st = nbStand(a), emp = NB.empf.filter((e) => e.angebot_id === a.id);
  const gew = a.gewinner_id ? emp.find((e) => e.id === a.gewinner_id) : null;
  const mails = emp.filter((e) => e.mail_gesendet_am).length, fehl = emp.filter((e) => e.mail_fehler).length;
  const grund = st === "zurueckgezogen" ? (a.grund === "belegt" ? "Zeit war nicht mehr frei" : "von dir zurückgezogen") : "";
  const knopf = st === "offen" ? `<button type="button" class="knopf klein" data-nb-zurueck="${esc(a.id)}">Zurückziehen</button>`
    : st === "zurueckgezogen" && Date.parse(a.ablauf_am) > Date.now() && a.grund !== "belegt" ? `<button type="button" class="knopf klein" data-nb-wieder="${esc(a.id)}">Wieder öffnen</button>` : "";
  return `<tr data-nb-angebot="${esc(a.id)}"><td><b>${esc(nbTag(String(a.datum).slice(0, 10)))}</b><div class="unter">${esc(a.von)}–${esc(a.bis)}</div></td>
    <td>${esc(lehrerName(a.fahrlehrer_id))}${a.automatisch ? `<div class="unter">automatisch angeboten</div>` : ""}</td>
    <td><span class="marke-pill ${NB_STAND_PILL[st] || ""}">${NB_STAND_TEXT[st] || st}</span>${grund ? `<div class="unter">${esc(grund)}</div>` : ""}${st === "offen" ? `<div class="unter">bis ${esc(nbZeitText(a.ablauf_am))}</div>` : ""}</td>
    <td>${gew ? `<b>${esc(gew.name)}</b><div class="unter">hat bestätigt</div>` : `${emp.length} Schüler${mails ? `<div class="unter">${mails} E-Mail${mails === 1 ? "" : "s"} gesendet${fehl ? `, ${fehl} nicht` : ""}</div>` : ""}`}</td>
    <td class="aktionen">${knopf}</td></tr>`;
}
function renderAngebote() {
  const reiter = `<p class="nb-zurueck"><a class="knopf klein" href="#kalender">‹ Zurück zum Kalender</a></p>`; // eigener Weg: Kalender „⋯“ und Papierkorb; nicht in der Reiterzeile Wer hat Platz / Urlaub / Schichtplan
  if (!nbDarf()) return reiter + `<p class="leer">Das darfst du nicht sehen.</p>`;
  if (NB.fs !== S.fsId && !NB.laedt) { NB.angebote = null; NB.empf = []; NB.fehler = ""; NB.nichtDa = false; NB.zeit = 0; }
  return reiter + `<div id="nbSeite">${nbInhalt()}</div>`;
}
function nbInhalt() {
  if (NB.nichtDa) return `<section class="karte nb-karte"><h2>Angebote</h2><p class="leer">Diese Funktion ist noch nicht freigeschaltet. Bitte später nochmal schauen.</p></section>`;
  if (!NB.angebote) return `<p class="leer">Angebote werden geladen …</p>`;
  const frei = nbFreieTermine(), stand = NB.angebote.map(nbStand);
  const n = (s) => stand.filter((x) => x === s).length;
  const kacheln = bdKachelReihe(
    bdKachel({ id: "frei", name: "Frei zum Anbieten", wert: frei.length, hinweis: "Abgesagte Fahrstunden, deren Zeit noch frei ist" })
    + bdKachel({ id: "offen", name: "Offen", wert: n("offen"), hinweis: "Warten auf eine Antwort" })
    + bdKachel({ id: "vergeben", name: "Vergeben", wert: n("vergeben"), hinweis: "Jemand hat bestätigt" })
    + bdKachel({ id: "abgelaufen", name: "Abgelaufen", wert: n("abgelaufen"), hinweis: "Niemand hat rechtzeitig bestätigt" }));
  const freiHtml = frei.length
    ? `<table class="tabelle nb-tab"><thead><tr><th>Wann</th><th>Fahrlehrer</th><th></th></tr></thead><tbody>${frei.map(nbZeile).join("")}</tbody></table>`
    : `<p class="leer">Gerade ist kein abgesagter Termin frei. Sagst du einen Termin ab, taucht er hier auf.</p>`;
  const angHtml = NB.angebote.length
    ? `<table class="tabelle nb-tab"><thead><tr><th>Termin</th><th>Fahrlehrer</th><th>Stand</th><th>Schüler</th><th></th></tr></thead><tbody>${NB.angebote.map(nbAngebotZeile).join("")}</tbody></table>`
    : `<p class="leer">Noch kein Angebot gesendet.</p>`;
  return `${kacheln}
    <section class="karte nb-karte"><div class="karte-kopf"><h2>Frei geworden</h2><button type="button" class="knopf klein" data-nb-neu>Neu laden</button></div>
      <p class="leise klein">Hier stehen abgesagte Fahrstunden, die noch frei sind. Mit „Freien Termin anbieten“ siehst du zuerst, wer passt. Es wird nichts gesendet, bevor du es bestätigst. Sagt ein Schüler online ab, erscheint die Stunde hier, sobald die App des Fahrlehrers das nächste Mal offen war.</p>${freiHtml}</section>
    <section class="karte nb-karte"><h2>Angebote</h2>${NB.fehler ? `<p class="leise klein">Nicht alles konnte geladen werden: ${esc(NB.fehler)}</p>` : ""}${angHtml}</section>`;
}
function bindeAngebote(ziel) {
  if (!nbDarf()) return;
  const seite = ziel.querySelector("#nbSeite"); if (!seite) return;
  const neu = () => { if (seite.isConnected) { seite.innerHTML = nbInhalt(); } };
  const holen = async () => {
    const aufgaben = [nbLaden()];
    if (typeof pkHolen === "function" && typeof PK !== "undefined") { if (PK.fs !== S.fsId) { PK.fs = S.fsId; PK.daten = null; PK.zeit = 0; PK.geleert = false; PK.fehler = ""; } aufgaben.push(pkHolen()); }
    await Promise.all(aufgaben); neu();
  };
  if (!NB.angebote || Date.now() - NB.zeit > 30000 || (typeof PK !== "undefined" && (!PK.daten || Date.now() - PK.zeit > 60000))) holen();
  seite.addEventListener("click", async (e) => {
    const an = e.target.closest("[data-nb-anbieten]");
    if (an) { const t = (PK.daten || []).find((x) => x.id === an.dataset.nbAnbieten); if (t) nbAnbietenSicher(t); return; }
    if (e.target.closest("[data-nb-neu]")) { if (typeof PK !== "undefined") PK.zeit = 0; NB.zeit = 0; await holen(); return; }
    const zu = e.target.closest("[data-nb-zurueck]");
    if (zu) { zu.disabled = true; await nbZurueckziehen(zu.dataset.nbZurueck, false); await holen(); return; }
    const wi = e.target.closest("[data-nb-wieder]");
    if (wi) { wi.disabled = true; await nbZurueckziehen(wi.dataset.nbWieder, true); await holen(); }
  });
}
const NB_ZUR_TEXT = { vergeben: "Zu spät: Jemand hat den Termin schon bestätigt.", laeuft: "Gerade bestätigt jemand den Termin. Bitte gleich nochmal schauen.", abgelaufen: "Das Angebot ist schon abgelaufen.",
  schon_angeboten: "Dieser Termin wird schon mit einem anderen Angebot angeboten.", nichts: "Daran gibt es nichts zu ändern.", keine_rechte: "Dafür fehlt dir die Berechtigung." };
// Zurückziehen (offen → zurückgezogen) und Wieder öffnen (Rückgängig); beides über die Datenbank-Funktion, die Rolle und Stand prüft
async function nbZurueckziehen(id, wieder) {
  const r = await supa.rpc("nachbesetzung_zurueckziehen", { p_angebot: id, p_wieder: !!wieder });
  if (r.error) { toast("Ging nicht: " + (typeof dbFehlerText === "function" ? dbFehlerText(r.error) : r.error.message), true); return false; }
  if (r.data !== "ok") { toast(NB_ZUR_TEXT[r.data] || "Ging nicht.", true); return false; }
  NB.zeit = 0;
  if (wieder) { toast("Angebot ist wieder offen"); return true; }
  toastUndo("Angebot zurückgezogen. Der Link zeigt jetzt „nicht mehr verfügbar“.", async () => { if (await nbZurueckziehen(id, true)) { await nbLaden(); const s = document.getElementById("nbSeite"); if (s) s.innerHTML = nbInhalt(); } });
  return true;
}

/* ---------- Anbieten (Fenster mit der Liste) ---------- */
// Erst die Angebote laden (der Papierkorb kennt sie sonst nicht), dann prüfen, ob der Termin noch anbietbar ist
async function nbAnbietenSicher(t) {
  if (!NB.angebote || NB.fs !== S.fsId || Date.now() - NB.zeit > 30000) { NB.laedt = false; await nbLaden(); }
  if (!nbFreieTermine().some((x) => x.id === t.id)) { toast("Dieser Termin wird schon angeboten oder ist nicht mehr frei.", true); return; }
  nbAnbieten(t);
}
// Ist das Auto des Termins mehreren Fahrlehrern zugeordnet? (Belegung durch Kollegen prüft das Angebot nicht)
function nbGeteilt(t) { const f = typeof terminAuto === "function" ? terminAuto(t) : null; return !!(f && Array.isArray(f.fahrlehrer_ids) && f.fahrlehrer_ids.length > 1); }
function nbAnbieten(t) {
  if (document.querySelector("dialog[open] .nb-liste")) return; // Doppelklick: nur ein Fenster
  const l = S.lehrer.find((x) => x.id === t.fahrlehrer_id);
  const z = { andere: false, sel: new Set(), liste: [], laeuft: false };
  const startAuswahl = () => { z.sel = new Set(z.liste.filter((k) => k.gleicherLehrer || z.andere).slice(0, NB_MAX).map((k) => k.id)); };
  const body = `<p class="nb-kopf"><b>${esc(nbTag(t.datum))}, ${esc(String(t.von).slice(0, 5))}–${esc(String(t.bis).slice(0, 5))} Uhr</b><br><span class="leise">${esc(l ? l.name || l.email : "")}${t.schueler_id ? ", abgesagt: " + esc(schuelerName(t.schueler_id)) : ""}</span></p>
    <p class="leise">Schüler, die in den nächsten ${NBKern.BEDARF_TAGE} Tagen noch wenig Fahrstunden haben. Nimm weg, wen du nicht anschreiben willst (höchstens ${NB_MAX} auf einmal). Wer zuerst bestätigt, bekommt den Termin.</p>
    <div class="nb-felder">
      <label class="nb-auto"><span>Getriebe des Termins</span><select name="typ"><option value="schalt"${nbTyp(t) === "schalt" ? " selected" : ""}>Schalter</option><option value="automatik"${nbTyp(t) === "automatik" ? " selected" : ""}>Automatik</option></select></label>
      <label class="nb-haken"><input type="checkbox" name="andere"> Auch Schüler anderer Fahrlehrer der Fahrschule zeigen</label>
    </div>
    <div class="nb-mailbox"><label class="nb-haken"><input type="checkbox" name="mail" checked><span><b>E-Mail an die Schüler senden</b><br><span class="leise">Ohne Haken wird nichts gesendet. Du bekommst nur die Links zum Weitergeben, z. B. per WhatsApp.</span></span></label></div>
    <p class="nb-alle"><button type="button" class="knopf klein" data-nb-alle>Alle abwählen</button></p>
    ${nbGeteilt(t) ? `<p class="fl-warnung bald">Dieses Auto fahren mehrere Fahrlehrer. Ob es zu der Zeit frei ist, wird nicht geprüft. Bitte schau selbst im Kalender.</p>` : ""}
    <div class="nb-liste" aria-live="polite"></div>
    <p class="leise klein nb-zaehler" role="status"></p>
    <p class="leise klein">Eine gesendete E-Mail kann man nicht zurückholen. Du kannst das Angebot danach aber zurückziehen, dann zeigt der Link „nicht mehr verfügbar“.</p>
    <div class="fl-warnung bald" data-nb-fehler role="alert" hidden></div>`;
  const dlg = oeffneDialog("Freien Termin anbieten", body, async (form) => {
    if (z.laeuft) return false;
    const ids = [...z.sel];
    if (!ids.length) { toast("Bitte mindestens einen Schüler anhaken.", true); return false; }
    z.laeuft = true;
    const box = dlg.querySelector("[data-nb-fehler]"); box.hidden = true;
    ok.disabled = true; ok.textContent = "Wird gesendet …"; dlg.querySelectorAll("[data-schliessen]").forEach((b) => { b.disabled = true; }); // nichts doppelt senden, nicht mittendrin schließen
    try {
      const mail = dlg.querySelector("[name=mail]").checked;
      const r = await nbSenden({ fahrlehrer_id: t.fahrlehrer_id, datum: t.datum, von: String(t.von).slice(0, 5), bis: String(t.bis).slice(0, 5), typ: dlg.querySelector("[name=typ]").value, quelle_termin_id: t.id, schueler_ids: ids, mail });
      if (!r.ok) { if (!dlg.isConnected || !dlg.open) toast(r.fehler, true); box.hidden = false; box.textContent = r.fehler; return false; } // Fenster schon zu: Hinweis als Meldung
      NB.zeit = 0; NB.angebote = null; // neu laden: der Termin ist jetzt „angeboten“
      setTimeout(() => nbErgebnis(t, r.daten, mail), 300);
      return true;
    } finally { z.laeuft = false; dlg.querySelectorAll("[data-schliessen]").forEach((b) => { b.disabled = false; }); stand(); }
  }, "Angebot senden");
  dlg.classList.add("nb-dialog");
  const ok = dlg.querySelector("footer button[value=ok]");
  const zeichneListe = () => {
    z.liste = nbKandidatenListe(t, z.andere);
    for (const id of [...z.sel]) if (!z.liste.some((k) => k.id === id)) z.sel.delete(id);
    dlg.querySelector(".nb-liste").innerHTML = z.liste.length ? z.liste.map((k) => `<label class="nb-zeile${k.email ? "" : " ohne"}"><input type="checkbox" data-nb-s="${esc(k.id)}"${z.sel.has(k.id) ? " checked" : ""}>
        <span class="nb-name"><b>${esc(k.name)}</b><span class="leise">${esc(k.grund)}${k.gleicherLehrer ? "" : ", Fahrlehrer: " + esc(lehrerName((S.schueler.find((s) => s.id === k.id) || {}).fahrlehrer_id))}</span></span>
        <span class="nb-mail">${k.email ? "E-Mail ✓" : "keine E-Mail"}</span></label>`).join("")
      : `<p class="leer">Gerade passt niemand: Alle aktiven Schüler haben genug Fahrstunden oder warten auf die Theorie.${z.andere ? "" : " Du kannst oben auch Schüler anderer Fahrlehrer zeigen."}</p>`;
    stand();
  };
  const stand = () => {
    dlg.querySelectorAll("[data-nb-s]").forEach((c) => { c.checked = z.sel.has(c.dataset.nbS); c.disabled = !c.checked && z.sel.size >= NB_MAX; });
    const n = z.sel.size, mehr = z.liste.length - NB_MAX;
    const mailen = dlg.querySelector("[name=mail]").checked;
    ok.textContent = n ? (mailen ? (n === 1 ? "An 1 Schüler mailen" : `An ${n} Schüler mailen`) : (n === 1 ? "Link für 1 Schüler erzeugen" : `Links für ${n} Schüler erzeugen`)) : "Schüler wählen";
    ok.disabled = !n;
    dlg.querySelector(".nb-zaehler").textContent = `${n} von höchstens ${NB_MAX} gewählt${z.liste.length > NB_MAX ? `. Es passen ${z.liste.length} Schüler, mehr als ${NB_MAX} auf einmal geht nicht.` : "."}${mehr > 0 ? "" : ""}`;
  };
  dlg.addEventListener("click", (e) => { if (e.target.closest("[data-nb-alle]")) { z.sel.clear(); stand(); } });
  dlg.addEventListener("change", (e) => {
    const c = e.target.closest("[data-nb-s]");
    if (c) { if (c.checked) { if (z.sel.size < NB_MAX) z.sel.add(c.dataset.nbS); } else z.sel.delete(c.dataset.nbS); stand(); return; }
    if (e.target.name === "mail") { stand(); return; }
    if (e.target.name === "andere") { z.andere = e.target.checked; startAuswahl(); zeichneListe(); }
  });
  z.liste = nbKandidatenListe(t, false); startAuswahl();
  zeichneListe();
  return dlg;
}
async function nbSenden(daten) {
  try {
    const { data: sd } = await supa.auth.getSession();
    const token = sd && sd.session && sd.session.access_token;
    if (!token) return { ok: false, fehler: "Du bist nicht angemeldet. Bitte neu anmelden." };
    const r = await fetch(SUPA_URL + "/functions/v1/public-booking?action=offer_create", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify(daten) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) return { ok: false, fehler: j.error || "Das Angebot konnte nicht gesendet werden. Bitte später nochmal." };
    return { ok: true, daten: j };
  } catch (e) { return { ok: false, fehler: "Keine Verbindung. Es wurde nichts gesendet." }; }
}
const NB_MAIL_TEXT = { gesendet: "E-Mail gesendet", fehler: "E-Mail ging nicht raus", keine_adresse: "keine E-Mail-Adresse", nicht_gesendet: "nicht gesendet (nur Link)" };
function nbErgebnis(t, d, mail) {
  const n = (d.empfaenger || []).length, ok = (d.empfaenger || []).filter((e) => e.mail === "gesendet").length;
  const zeilen = (d.empfaenger || []).map((e, i) => `<li class="nb-erg"><span><b>${esc(e.name)}</b></span><span class="nb-st leise">${esc(NB_MAIL_TEXT[e.mail] || "")}</span><button type="button" class="knopf klein" data-nb-kopie="${i}">Link kopieren</button></li>`).join("");
  const dlg = typeof luInfoFenster === "function" ? luInfoFenster("Angebot ist raus", `<p>${mail ? `<b>Angebot an ${ok} von ${n} Schülern per E-Mail gesendet.</b>` : `<b>Es wurde keine E-Mail gesendet.</b> ${n === 1 ? "Der Link ist" : "Die " + n + " Links sind"} unten zum Kopieren.`} Wer zuerst bestätigt, bekommt den Termin am ${esc(datumDE(t.datum))} um ${esc(String(t.von).slice(0, 5))} Uhr. Der Link gilt bis ${esc(nbZeitText(d.ablauf_am))}.</p>
    <ul class="nb-ergebnis">${zeilen}</ul><p class="leise klein">Die Links sind persönlich und gelten nur einmal. Du siehst sie nur jetzt: Kopiere sie, bevor du dieses Fenster schließt, später sind sie nicht mehr abrufbar. Unter „Angebote“ siehst du, wer bestätigt hat, und kannst das Angebot zurückziehen.</p>`) : null;
  if (!dlg) return;
  dlg.addEventListener("click", (e) => { const k = e.target.closest("[data-nb-kopie]"); if (k) { const x = d.empfaenger[Number(k.dataset.nbKopie)]; if (x) luKopieren(x.link); } });
  if (typeof zeichne === "function") zeichne();
}

/* ---------- Einstellung: Automatik (Standard AUS) ---------- */
(function () {
  const W = window, SCHLUESSEL = "fahrstunden.nachbesetzung";
  const Z = { el: null, ctx: null, laeuft: false };
  const gespeichert = () => NBKern.leseEinstellung(W.KE && typeof W.KE.wert === "function" ? W.KE.wert(SCHLUESSEL, {}) : {});
  function melde(text, art) { const c = Z.ctx; if (c && typeof c.meldung === "function") c.meldung(text, art); else toast(text, art === "fehler"); }
  async function schreibe(an) { if (an) await W.KE.setze(Z.ctx.sb, Z.ctx.fahrschuleId, SCHLUESSEL, { automatik: true }); else await W.KE.zuruecksetzen(Z.ctx.sb, Z.ctx.fahrschuleId, SCHLUESSEL); }
  function zeichneThema() {
    const el = Z.el, ctx = Z.ctx; if (!el || !ctx) return;
    const darf = !!ctx.darfSchreiben && !!(W.KE && W.KE.setze), an = gespeichert().automatik;
    el.innerHTML = `<h2 class="es-abschnitt">Nachbesetzung</h2>
      <p class="es-hinweis es-satz">Wird ein Fahrstunden-Termin frei, kannst du ihn im Büro (Kalender, Reiter „Angebote“) per Knopf passenden Schülern anbieten. Wer zuerst bestätigt, bekommt ihn. Es wird nur gesendet, wenn du den Knopf drückst.</p>
      <form data-nb-form autocomplete="off">
        <label class="ob-schalter"><input type="checkbox" name="automatik"${an ? " checked" : ""}${darf ? "" : " disabled"}><span>Automatisch anbieten, wenn ein Schüler online absagt</span></label>
        <p class="es-hinweis es-satz">Standard: aus. Wenn an, bekommen bis zu ${NBKern.MAX_EMPFAENGER} passende Schüler des Fahrlehrers (aktiv, mit E-Mail-Adresse, noch wenig Fahrstunden) <b>ohne dass du fragst</b> eine E-Mail mit dem freien Termin. Es gelten deine Regeln unter „Online-Buchung“ (so früh vorher, erlaubte Zeiten). Gilt nur für Absagen von online gebuchten Terminen. Alle anderen Absagen bietest du selbst per Knopf an.</p>
        <div class="es-fuss">${darf ? `<span class="leise klein" data-nb-status role="status"></span><button class="knopf haupt" type="submit" data-nb-speichern disabled>Speichern</button>` : `<span class="leise klein">Das darfst du nicht ändern.</span>`}</div>
      </form>`;
    const f = el.querySelector("form[data-nb-form]"); if (!darf) return;
    const sp = f.querySelector("[data-nb-speichern]"), st = f.querySelector("[data-nb-status]");
    const pruefen = () => { const neu = f.automatik.checked !== an; sp.disabled = Z.laeuft || !neu; st.textContent = neu ? "Geändert, noch nicht gespeichert." : ""; };
    f.addEventListener("input", pruefen);
    f.addEventListener("submit", async (e) => {
      e.preventDefault(); if (Z.laeuft) return;
      const neu = f.automatik.checked, vorher = an;
      Z.laeuft = true; pruefen();
      try { await schreibe(neu); } catch (err) { Z.laeuft = false; pruefen(); melde((err && err.message) || "Nicht gespeichert", "fehler"); return; }
      Z.laeuft = false; zeichneThema();
      const zurueck = async () => { try { await schreibe(vorher); } catch (err) { melde((err && err.message) || "Nicht zurückgenommen", "fehler"); return; } if (Z.el && Z.el.isConnected) zeichneThema(); melde("Nachbesetzung wie vorher", "ok"); };
      if (typeof W.toastUndo === "function") W.toastUndo(neu ? "Automatik ist an" : "Automatik ist aus", zurueck); else melde(neu ? "Automatik ist an" : "Automatik ist aus", "ok");
    });
    pruefen();
  }
  const thema = {
    id: "nachbesetzung", titel: "Nachbesetzung", reihenfolge: 63,
    render(el, ctx) { Z.el = el; Z.ctx = ctx; Z.laeuft = false; zeichneThema(); },
    verlassen() { const f = Z.el && Z.el.isConnected && Z.el.querySelector("form[data-nb-form]"); return !f || !Z.ctx || !Z.ctx.darfSchreiben || f.automatik.checked === gespeichert().automatik; },
    verwerfen() { if (Z.el && Z.el.querySelector("form[data-nb-form]")) zeichneThema(); },
  };
  (W.BUERO_EINSTELLUNGEN_THEMEN = W.BUERO_EINSTELLUNGEN_THEMEN || []).push(thema);
  W.addEventListener("ke:geladen", () => { if (Z.el && Z.el.isConnected && !Z.laeuft) { const f = Z.el.querySelector("form[data-nb-form]"); if (!f || f.automatik.checked === gespeichert().automatik) zeichneThema(); } });
  W.BUERO_NACHBESETZUNG = { lesen: gespeichert, SCHLUESSEL, kandidaten: (...a) => nbKandidatenListe(...a), freieTermine: () => nbFreieTermine(), stand: nbStand };
})();
// Papierkorb (buero-nachweis.js): bei einer abgesagten, noch freien künftigen Fahrstunde ein zweiter Knopf neben „Wiederherstellen“
function nbPapierkorbKnopf(t) {
  if (!nbDarf() || !nbFreieTermine().some((x) => x.id === t.id)) return "";
  return `<button type="button" class="knopf klein" data-nb-pk="${esc(t.id)}">Freien Termin anbieten</button>`;
}
