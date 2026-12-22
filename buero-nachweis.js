/* Kompass Büro – Ausbildungsnachweis (🗣 Serband 21.11.2026, Wunsch Nr. 3 aus dem Boost-Termin)
   Kleiner Knopf „Ausbildungsnachweis“ in der Schüler-Akte → Übersicht je Schüler (Fahrstunden, Sonderfahrten, Theorie,
   Unterschriften, was noch fehlt), Fahrstunden ändern / nachtragen / löschen (immer mit Spur), Papierkorb, Verlauf
   und „Ausbildungsnachweis erstellen“ (A4, Drucken oder als PDF speichern).
   Recht (Vault-Recherche 10.11.2026): heute Muster Anlage 3 DV-FahrlG (Datum, Art und Inhalt, Beginn, Minuten, Fahrlehrer,
   Unterschriften), Unterschrift elektronisch erlaubt, Übergabe digital erlaubt (§ 6 Abs. 2 FahrschAusbO), Teil-Nachweis bei
   Abbruch oder Wechsel, 5 Jahre aufbewahren (§ 31 FahrlG). Ab 01.07.2027 (BT-Drs. 21/7404): kein Muster, keine
   Unterschrift des Schülers, Aufzeichnung „in geeigneter Form“ → NACHWEIS_NEU_AB schaltet das Druckbild um.
   Spur in der Datenbank: Trigger trg_termin_zz_nachweis_spur (supabase/migrations/20261121_nachweis_01_termin_spur.sql).
   Ändert jemand Datum, Uhrzeit, Art oder Schüler einer unterschriebenen Stunde, setzt der Trigger signed=false und
   legt den alten Abdruck in payload.signaturUngueltig ab. Gelöscht wird nie hart (geloescht=true, Papierkorb). */
"use strict";
const NACHWEIS_NEU_AB = "2027-07-01";
let nwAlle = []; // Stunden des offenen Nachweises (für die Doppel-Prüfung beim Nachtragen)
const NW_FAHRT_ARTEN = ["fahrstunde", "sonder", "nacht", "schalt"];
const NW_SONDER = [["ueberland", "Überlandfahrt"], ["autobahn", "Autobahnfahrt"], ["nacht", "Fahrt bei Dämmerung oder Dunkelheit"]];
const NW_ART_WAHL = [["fahrstunde", "Übungsfahrt (Grundausbildung)"], ["ueberland", "Sonderfahrt Überland"], ["autobahn", "Sonderfahrt Autobahn"], ["nacht", "Sonderfahrt Dämmerung/Dunkelheit"], ["schalt", "Schaltkompetenz"]];

function nwNeuesRecht(heute) { return String(heute || KR.todayISO()) >= NACHWEIS_NEU_AB; }
// W13 PR 2: über Mitternacht (22:30–00:00) zählt mit, wie im Ausbildungsplan der App (KR.terminMinuten)
function nwMinuten(t) { if (!t.von || !t.bis) return 0; return KR.terminMinuten ? KR.terminMinuten(t.von, t.bis) : Math.max(0, KR.hm2min(t.bis) - KR.hm2min(t.von)); }
// Art der Sonderfahrt: Büro-Eintrag (payload.sonderArt), sonst der Ausbildungsplan der App (srcSonder „sid:gruppe:nr“)
function nwSonderArt(t) {
  if (t.art === "nacht") return "nacht";
  if (t.art !== "sonder") return "";
  const p = t.payload || {};
  if (p.sonderArt) return p.sonderArt;
  const g = String(p.srcSonder || "").split(":")[1] || "";
  return ["ueberland", "autobahn", "nacht"].includes(g) ? g : "";
}
// "" = Sonderfahrt ohne Art: das Büro muss die Art erst wählen
function nwArtWahl(t) { return t.art === "schalt" ? "schalt" : (nwSonderArt(t) || (t.art === "sonder" ? "" : "fahrstunde")); }
function nwArtText(t) {
  const s = nwSonderArt(t);
  if (s) return (NW_SONDER.find((x) => x[0] === s) || [, "Sonderfahrt"])[1];
  if (t.art === "sonder") return "Sonderfahrt (Art fehlt)";
  if (t.art === "schalt") return "Schaltkompetenz";
  return "Übungsfahrt (Grundausbildung)";
}
function nwAusgefallen(t) { const st = (t.payload || {}).status || t.status; return st === "abgebrochen" || st === "nicht erschienen"; }
// Stunde ist gelaufen: Datum vorbei, oder heute und schon zu Ende
function nwVorbei(t, heute, jetztMin) { return t.datum < heute || (t.datum === heute && t.bis && KR.terminEndeMin(t.von, t.bis) <= jetztMin); } // über Mitternacht: erst morgen vorbei
// Unterschrift: ok | neu (nach Änderung neu nötig) | offen
function nwUnterschrift(t) {
  const p = t.payload || {};
  if (p.signed && p.signatureSnap) return "ok";
  return p.signaturUngueltig && !p.signaturUngueltig.erledigt ? "neu" : "offen";
}
function nwBildUrl(u) { return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(u || "")) ? u : ""; }

// Daten eines Schülers frisch aus der Datenbank (das Büro hält sonst nur die letzten Monate im Speicher)
async function nwLaden(sid) {
  const res = await alleSeiten(() => supa.from("kalender_termine").select("*").eq("schueler_id", sid).order("datum").order("id"));
  if (res.error) return { fehler: res.error.message };
  const alle = (res.data || []).filter((t) => NW_FAHRT_ARTEN.includes(t.art || "fahrstunde"));
  const ids = alle.map((t) => t.id);
  let spur = [], spurFehlt = false;
  for (let i = 0; i < ids.length; i += 150) {
    // W33: seitenweise – vorher höchstens 500 Änderungen je 150 Termine, der Rest fehlte still im Nachweis
    const teil = ids.slice(i, i + 150);
    const r = await alleSeiten(() => supa.from("aenderungsprotokoll").select("*").eq("tabelle", "kalender_termine").in("datensatz_id", teil).order("geaendert_am", { ascending: false }).order("id"));
    if (r.error) { spurFehlt = true; break; }
    spur.push(...(r.data || []));
  }
  spur.sort((a, b) => String(b.geaendert_am).localeCompare(String(a.geaendert_am)));
  return { aktiv: alle.filter((t) => !t.geloescht), papierkorb: alle.filter((t) => t.geloescht), spur, spurFehlt };
}

// Kennzahlen für Übersicht und Druck
function nwStand(x, d) {
  const heute = KR.todayISO(), jetzt = new Date(), jetztMin = jetzt.getHours() * 60 + jetzt.getMinutes();
  const gelaufen = d.aktiv.filter((t) => t.datum && nwVorbei(t, heute, jetztMin) && !nwAusgefallen(t)).sort((a, b) => (a.datum + (a.von || "")).localeCompare(b.datum + (b.von || "")));
  const geplant = d.aktiv.filter((t) => t.datum && !nwVorbei(t, heute, jetztMin) && !nwAusgefallen(t));
  const form = formAusKlasse(klasseVon(x) || "B");
  const soll = istUmschreiber(x) ? [0, 0, 0] : KR.sonderSoll(form, lkwWegBuero(x));
  const ist = { ueberland: 0, autobahn: 0, nacht: 0 };
  let grundMin = 0, sonderOhneArt = 0, schaltMin = 0;
  for (const t of gelaufen) {
    const a = nwSonderArt(t), m = nwMinuten(t);
    if (a) ist[a] += KR.sonderEinheitenAusMinuten(m); // W13: Länge einer Sonderfahrt-Einheit je Fahrschule (Vorgabe 45)
    else if (t.art === "sonder") sonderOhneArt++;
    else if (t.art === "schalt") schaltMin += m;
    else grundMin += m;
  }
  // Ausbildungsplan der App: abgehakte Sonderfahrten ohne Kalendertermin (die fehlen im Nachweis)
  const plan = ((x.ausbildung || {}).plan || {}).sonder || {};
  // Richter W13 (Kann 2): nur Kästchen bis heute; eine geplante Fahrt ist noch nicht „ohne Termin abgehakt“
  const planIst = {}; for (const [k] of NW_SONDER) planIst[k] = (plan[k] || []).filter((o) => o && o.iso && String(o.iso).slice(0, 10) <= heute).length;
  const unterschrift = { ok: 0, neu: 0, offen: 0 };
  for (const t of gelaufen) unterschrift[nwUnterschrift(t)]++;
  const theorie = typeof theorieStandVon === "function" ? theorieStandVon(x) : null;
  const fehlt = [];
  // dringend = jetzt handeln (rot), sonst nur noch offen
  const kurz = { ueberland: "Überland", autobahn: "Autobahn", nacht: "Nacht" };
  if (!nwNeuesRecht(heute) && (unterschrift.offen + unterschrift.neu)) fehlt.push({ t: `${unterschrift.offen + unterschrift.neu} Unterschrift${unterschrift.offen + unterschrift.neu === 1 ? "" : "en"} des Schülers${unterschrift.neu ? ` (${unterschrift.neu} nach Änderung neu)` : ""}`, dringend: true });
  if (sonderOhneArt) fehlt.push({ t: `${sonderOhneArt} Sonderfahrt${sonderOhneArt === 1 ? "" : "en"} ohne Art (bitte ändern)`, dringend: true });
  NW_SONDER.forEach(([k], i) => { if (ist[k] < soll[i]) fehlt.push({ t: `${kurz[k]}: noch ${soll[i] - ist[k]} × ${KR.sonderMinuten()} Min.` }); });
  if (theorie && theorie.geladen && theorie.pflicht && !theorie.fertig && !theorie.bestanden) fehlt.push({ t: `Theorie: ${theorie.ist} von ${theorie.soll} Doppelstunden` });
  if (!x.theorie_bestanden_am) fehlt.push({ t: "Theorieprüfung" });
  if (!x.praxis_bestanden_am) fehlt.push({ t: "Praxisprüfung" });
  return { heute, gelaufen, geplant, soll, ist, grundMin, schaltMin, sonderOhneArt, planIst, unterschrift, theorie, fehlt };
}

function nwMin(m) { const h = Math.floor(m / 60), r = m % 60; return h ? `${h} Std.${r ? " " + r + " Min." : ""}` : `${r} Min.`; }
const NW_FELD = { datum: "Datum", von: "Beginn", bis: "Ende", art: "Art", schueler_id: "Schüler", fahrlehrer_id: "Fahrlehrer", geloescht: "Gelöscht", status: "Status", sonderArt: "Sonderfahrt", signed: "Unterschrift", angelegt: "Nachgetragen" };
function nwSpurWert(p, v) {
  if (v == null || v === "") return "–";
  if (p.feld === "geloescht" || p.feld === "signed") return v === "true" ? "ja" : "nein";
  if (p.feld === "fahrlehrer_id") return lehrerName(v) || "–";
  if (p.feld === "schueler_id") return schuelerName(v) || "anderer Schüler";
  if (p.feld === "art") return ARTEN[v] || v;
  if (p.feld === "sonderArt") return (NW_SONDER.find((x) => x[0] === v) || [, v])[1];
  if (/^\d{4}-\d\d-\d\d/.test(v)) return datumDE(v.slice(0, 10)) + v.slice(10);
  return v;
}
// P0001 = Termin wurde von der Leitung entfernt (termin_entfernt_schutz) oder (K8) Zahlung ausstehend – verständlich statt Fehlertext
function nwFehlerText(e, sonst) {
  if (!e) return sonst;
  if (/Zahlung ausstehend/.test(e.message || "")) return typeof ZAHLUNG_MELDUNG === "string" ? ZAHLUNG_MELDUNG : "Zahlung ausstehend";
  return e.code === "P0001" ? "die Leitung hat diesen Termin entfernt" : e.message;
}
// P7 (22.12.2026): Gelöscht ist gelöscht. Alles liegt höchstens 7 Tage im Papierkorb, auch gefahrene und unterschriebene Stunden, dann löscht es
// der Server endgültig (papierkorb_leeren). Kein Archiv, keine einstellbare Frist mehr.
const PK_TAGE = 7;
function nwStorno(t) { const s = (t.payload || {}).storno; return s && typeof s === "object" ? s : null; }
// Resttage ab dem Löschen; Text für alle Papierkörbe im Büro (Termine, Dokumente, Anmeldungen)
function pkRestTage(ab) { const z = Date.parse(ab || ""); return isNaN(z) ? PK_TAGE : Math.max(0, PK_TAGE - Math.floor((Date.now() - z) / 86400000)); }
function pkRestText(ab) { const n = pkRestTage(ab); return n > 1 ? `wird in ${n} Tagen endgültig gelöscht` : n === 1 ? "wird morgen endgültig gelöscht" : "wird heute endgültig gelöscht"; }
function nwPapierkorbText(t) {
  const st = nwStorno(t);
  const g = st && !st.automatisch && st.grund && st.grund !== "ohne Grund" ? st.grund : ""; // der automatische Vermerk des Servers hat keinen echten Grund
  return (t.geloescht_am ? pkRestText(t.geloescht_am) : "liegt im Papierkorb") + (g ? `, Grund: „${g}“` : "");
}
/* Markieren und gemeinsam handeln: gleiche Leiste für Termine, Dokumente und Anmeldungen.
   pkLeisteHTML(anzahl, o) zeichnet sie, pkLeisteBinden(box, o) hält Kästchen, Zähler und Knöpfe zusammen.
   o = { gewaehlt: Set, endgueltig: darf endgültig löschen, zurueckGeht(id), zurueck(ids), weg(ids), alleIds() } */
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
    const ids = kaesten().map((k) => k.dataset.pkwahl); [...o.gewaehlt].forEach((id) => { if (!ids.includes(id)) o.gewaehlt.delete(id); });
    const n = o.gewaehlt.size, z = [...o.gewaehlt].filter((id) => o.zurueckGeht(id)).length;
    alle.checked = n > 0 && n === ids.length; alle.indeterminate = n > 0 && n < ids.length;
    knopf("zurueck").disabled = !z; knopf("zurueck").textContent = z ? `Wiederherstellen (${z})` : "Wiederherstellen";
    const w = knopf("weg"); if (w) { w.disabled = !n; w.textContent = n ? `Endgültig löschen (${n})` : "Endgültig löschen"; }
  };
  kaesten().forEach((k) => k.addEventListener("change", () => { if (k.checked) o.gewaehlt.add(k.dataset.pkwahl); else o.gewaehlt.delete(k.dataset.pkwahl); stand(); }));
  alle.addEventListener("change", () => { kaesten().forEach((k) => { k.checked = alle.checked; if (alle.checked) o.gewaehlt.add(k.dataset.pkwahl); else o.gewaehlt.delete(k.dataset.pkwahl); }); stand(); });
  leiste.querySelectorAll("[data-pkviele]").forEach((b) => b.addEventListener("click", async () => {
    const ids = b.dataset.pkviele === "leeren" ? kaesten().map((k) => k.dataset.pkwahl) : [...o.gewaehlt];
    const knoepfe = [...leiste.querySelectorAll("button")]; knoepfe.forEach((x) => { x.disabled = true; });
    try { if (b.dataset.pkviele === "zurueck") await o.zurueck(ids.filter((id) => o.zurueckGeht(id))); else await o.weg(ids, b.dataset.pkviele === "leeren"); }
    finally { if (leiste.isConnected) { knoepfe.forEach((x) => { x.disabled = false; }); stand(); } }
  }));
  stand();
}
// Eine Rückfrage für alles Endgültige (lässt sich nicht rückgängig machen)
function pkFrageWeg(n, was, leeren) {
  return bestaetige(leeren ? "Papierkorb leeren?" : "Endgültig löschen?", `${n === 1 ? "1 " + was[0] + " wird" : n + " " + was[1] + " werden"} jetzt für immer gelöscht.\nDas lässt sich nicht rückgängig machen.`, "Ja, endgültig löschen", "Nein, behalten", true);
}
function nwSpurWer(p) { return p.bearbeiter || (teamPerson(p.geaendert_von) || {}).name || (p.geaendert_von ? "unbekannt" : "System"); }
function nwSpurZeile(p, t) {
  const wann = new Date(p.geaendert_am).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" });
  const was = p.feld === "angelegt" ? `Fahrstunde nachgetragen (${esc(nwSpurWert(p, p.neu))})`
    : p.feld === "geloescht" ? (p.neu === "true" ? "in den Papierkorb gelegt" : "aus dem Papierkorb zurückgeholt")
    : p.feld === "endgueltig_geloescht" ? `endgültig gelöscht (${esc(nwSpurWert(p, p.alt))})`
    : p.feld === "signed" ? (p.neu === "true" ? "vom Schüler unterschrieben" : "Unterschrift ungültig oder entfernt")
    : `${esc(NW_FELD[p.feld] || p.feld)} ${esc(nwSpurWert(p, p.alt))} → ${esc(nwSpurWert(p, p.neu))}`;
  return `${esc(wann)}, ${esc(nwSpurWer(p))}: ${t ? `Stunde vom ${esc(datumDE(t.datum))}, ` : ""}${was}${p.grund ? `, Grund: „${esc(p.grund)}“` : ""}`;
}

// Die Kennzahlen-Kacheln (Übungsfahrten, Sonderfahrten, Theorie, Unterschriften): im Nachweis und auf der Übersicht der Akte
function nwKachelnHTML(x, st) {
  const kurz = { ueberland: "Überland", autobahn: "Autobahn", nacht: "Nacht" };
  const sonderIst = NW_SONDER.reduce((a, [k], i) => a + Math.min(st.ist[k], st.soll[i] || st.ist[k]), 0), sonderSoll = st.soll.reduce((a, b) => a + b, 0);
  const sonder = NW_SONDER.map(([k], i) => `${kurz[k]} ${st.ist[k]}/${st.soll[i]}${st.ist[k] >= st.soll[i] ? " ✓" : ""}`).join(", ");
  const u = st.unterschrift, alt = !nwNeuesRecht(st.heute);
  return `<div class="nw-kacheln">
      <div class="nw-kachel"><span class="leise klein">Übungsfahrten</span><b>${nwMin(st.grundMin)}</b><span class="leise klein">${st.gelaufen.filter((t) => !nwSonderArt(t) && t.art !== "sonder" && t.art !== "schalt").length} Termine</span></div>
      <div class="nw-kachel nw-sonder"><span class="leise klein">Sonderfahrten (je ${KR.sonderMinuten()} Min.)</span><b>${sonderSoll ? `${sonderIst}/${sonderSoll}` : "–"}</b><span class="leise klein">${sonderSoll ? esc(sonder) : "keine nötig"}</span></div>
      <div class="nw-kachel"><span class="leise klein">Theorie</span><b>${st.theorie && st.theorie.geladen && st.theorie.pflicht ? `${st.theorie.ist}/${st.theorie.soll}` : "–"}</b><span class="leise klein">${x.theorie_bestanden_am ? "Prüfung bestanden " + esc(datumDE(x.theorie_bestanden_am)) : "Prüfung offen"}</span></div>
      ${alt ? `<div class="nw-kachel"><span class="leise klein">Unterschriften</span><b>${st.gelaufen.length ? `${u.ok}/${st.gelaufen.length}` : "–"}</b><span class="leise klein">${!st.gelaufen.length ? "noch keine Stunde" : u.neu ? `${u.neu} neu nötig` : u.offen ? `${u.offen} offen` : "vollständig"}</span></div>` : ""}
    </div>`;
}
function nwUebersichtHTML(x, d, st) {
  const pill = (txt, gut) => `<span class="marke-pill${gut ? " gruen" : ""}">${txt}</span>`;
  const planHinweis = NW_SONDER.filter(([k]) => st.planIst[k] > st.ist[k]).map(([k, n]) => `${n}: ${st.planIst[k] - st.ist[k]} im Ausbildungsplan abgehakt, aber ohne Termin im Kalender`);
  const alt = !nwNeuesRecht(st.heute);
  const zeilen = st.gelaufen.slice().reverse().map((t) => {
    const us = nwUnterschrift(t);
    const usTxt = !alt ? "" : us === "ok" ? `<span class="marke-pill gruen">✓ unterschrieben</span>` : us === "neu" ? `<span class="marke-pill rot" title="Nach der Unterschrift geändert">neu unterschreiben</span>` : `<span class="marke-pill gelb">offen</span>`;
    return `<li class="nw-zeile"><span class="nw-wann"><b>${esc(datumDE(t.datum))}</b> ${esc(t.von || "")}–${esc(t.bis || "")}</span>
      <span class="nw-was">${esc(nwArtText(t))}, <span class="nw-nb">${nwMinuten(t)} Min.</span>, <span class="nw-nb">${esc(lehrerName(t.fahrlehrer_id) || "–")}</span></span>
      <span class="nw-us">${usTxt}</span>
      <span class="nw-knoepfe"><button type="button" class="knopf klein" data-nwaendern="${esc(t.id)}">Ändern</button><button type="button" class="knopf klein" data-nwloeschen="${esc(t.id)}" aria-label="Fahrstunde vom ${esc(datumDE(t.datum))} löschen">Löschen</button></span></li>`;
  }).join("");
  const termin = (id) => d.aktiv.concat(d.papierkorb).find((t) => t.id === id);
  return `${nwKachelnHTML(x, st)}
    ${st.fehlt.length ? `<div class="nw-fehlt"><b>Noch offen</b><ul>${st.fehlt.map((f) => `<li${f.dringend ? ' class="dringend"' : ""}>${esc(f.t)}</li>`).join("")}</ul></div>` : `<p class="nw-fehlt gut"><b>✓ Alles da.</b></p>`}
    ${planHinweis.length ? `<p class="fl-warnung bald">${planHinweis.map(esc).join("<br>")}. Im Nachweis stehen nur Fahrten mit Datum und Uhrzeit: bitte nachtragen.</p>` : ""}
    ${st.geplant.length ? `<p class="leise klein">Noch geplant: ${st.geplant.length} Termin${st.geplant.length === 1 ? "" : "e"} (zählen erst, wenn sie gefahren sind).</p>` : ""}
    <div class="nw-kopf"><h3>Gefahrene Stunden (${st.gelaufen.length})</h3><button type="button" class="knopf klein" id="nwNeu">+ Fahrstunde nachtragen</button></div>
    ${zeilen ? `<ul class="nw-liste">${zeilen}</ul>` : `<p class="leise klein">Noch keine gefahrene Stunde im Kalender.</p>`}
    <details class="nw-details"><summary>Papierkorb (${d.papierkorb.length})</summary>
      ${d.papierkorb.length ? `<ul class="nw-liste">${d.papierkorb.map((t) => `<li class="nw-zeile"><span class="nw-wann">${esc(datumDE(t.datum))} ${esc(t.von || "")}–${esc(t.bis || "")}</span><span class="nw-was">${esc(nwArtText(t))}, ${esc(lehrerName(t.fahrlehrer_id) || "–")}<br><span class="leise klein">${esc(nwPapierkorbText(t))}</span></span><span class="nw-knoepfe"><button type="button" class="knopf klein" data-nwzurueck="${esc(t.id)}">Wiederherstellen</button></span></li>`).join("")}</ul>` : `<p class="leise klein">Leer. Gelöschte Stunden landen hier und lassen sich 7 Tage lang zurückholen.</p>`}
    </details>
    <details class="nw-details"><summary>Verlauf der Änderungen (${d.spur.length})</summary>
      ${d.spurFehlt ? `<p class="leise klein">Verlauf konnte nicht geladen werden.</p>` : d.spur.length ? `<ul class="nw-spur">${d.spur.map((p) => `<li>${nwSpurZeile(p, termin(p.datensatz_id))}</li>`).join("")}</ul>` : `<p class="leise klein">Noch keine Änderung. Jede Änderung wird hier mit Name, Zeit, altem und neuem Wert festgehalten.</p>`}
    </details>
    <label class="wahl nw-teil"><input type="checkbox" id="nwTeil"> Teil-Nachweis (Ausbildung abgebrochen oder Fahrschule gewechselt)</label>`;
}

/* Inhalt des Nachweises (Übersicht, Stunden ändern/nachtragen/löschen, Papierkorb, Verlauf, Teil-Nachweis-Haken).
   Wird vom Fenster (nachweisDialog) und von der Schüler-Akte (Reiter „Ausbildungsnachweis“, buero.js) benutzt.
   ziel = Element, in das gezeichnet wird; opt.teilZiel = optionaler Platz für den Haken „Teil-Nachweis“ (sonst steht er unten im Inhalt).
   Rückgabe: { bereit: Promise, neu(): Promise, drucken(): Boolean }. Merkt sich den zuletzt geladenen Stand je Schüler (NW), damit ein
   Neuzeichnen der Seite sofort wieder Inhalt zeigt (kein Flackern) und danach still auffrischt. */
const NW = { stand: {}, lauf: {}, merk: 0, teil: {}, key: null, laeuft: false, sperreBis: 0 };
// Gemerkter Stand gilt nur für diese Fahrschule und diese angemeldete Person; sonst leer (Fahrschul-Wechsel, Abmelden, Personwechsel)
function nwSchluessel() { let p = ""; try { p = (PIN && PIN.person && PIN.person.id) || ""; } catch (e) {} return [S.fsId || "", (S.user && S.user.id) || "", p].join("|"); }
function nwPruefeSchluessel() { const k = nwSchluessel(); if (NW.key !== k) { NW.key = k; NW.stand = {}; NW.lauf = {}; NW.teil = {}; } }
// Löschen und Ändern kurz sperren (Doppelklick)
function nwKnoepfeSperren() { if (Date.now() >= NW.sperreBis) return; document.querySelectorAll("[data-nwloeschen],[data-nwaendern]").forEach((b) => { b.disabled = true; setTimeout(() => { if (b.isConnected) b.disabled = false; }, Math.max(0, NW.sperreBis - Date.now()) + 20); }); }
function nwLadenGeteilt(sid) {
  nwPruefeSchluessel();
  // Eine Ladung, die nach der letzten Änderung gestartet wurde, gilt für alle, die gleichzeitig fragen
  const l = NW.lauf[sid];
  if (l && l.start > NW.merk) return l.p;
  const e = { start: Date.now() };
  const k = NW.key;
  e.p = nwLaden(sid).then((d) => { if (NW.lauf[sid] === e) delete NW.lauf[sid]; if (!d.fehler && NW.key === k) { d.geladenAm = Date.now(); NW.stand[sid] = d; } return d; });
  NW.lauf[sid] = e;
  return e.p;
}
function nwInhalt(ziel, sid, opt) {
  opt = opt || {};
  nwPruefeSchluessel();
  const x = S.schueler.find((y) => y.id === sid);
  let d = null, st = null, frisch = false;
  ziel.dataset.sid = sid;
  if (opt.knopf) opt.knopf.disabled = true; // „Nachweis erstellen“ erst mit frisch geladenen Stunden
  // Wurde die Seite inzwischen neu gezeichnet: ins neue Element, aber nur, wenn es zu demselben Schüler gehört (sonst nichts zeichnen)
  const hier = () => (ziel.isConnected ? ziel : (() => { const e = ziel.id && document.getElementById(ziel.id); return e && e.dataset.sid === sid ? e : null; })());
  // Haken-Platz und Knopf: nach einem Neuzeichnen der Seite im neuen Abschnitt über die id neu suchen (sonst stünde der Haken zweimal im Dokument)
  const nah = (el) => { if (!el) return null; if (el.isConnected) return el; const z = hier(), sec = z && z.closest("section"); return (el.id && sec && sec.querySelector("#" + el.id)) || null; };
  const teilBox = () => { const z = hier(); if (!z) return null; return (nah(opt.teilZiel) || z).querySelector("#nwTeil"); };
  const zeichneNw = (daten) => {
    const z = hier(); if (!z) return;
    const offen = [...z.querySelectorAll("details")].map((e) => e.open);
    d = daten; nwAlle = d.aktiv || [];
    st = nwStand(x, d);
    z.innerHTML = nwUebersichtHTML(x, d, st);
    z.querySelectorAll("details").forEach((e, i) => { if (offen[i]) e.open = true; });
    if (opt.teilZiel) { const l = z.querySelector(".nw-teil"); const t = nah(opt.teilZiel); if (l && t) { t.replaceChildren(l); } }
    const box = teilBox();
    if (box) { box.checked = !!NW.teil[sid]; box.addEventListener("change", () => { NW.teil[sid] = box.checked; }); } // Haken je Schüler merken
    z.querySelector("#nwNeu").addEventListener("click", () => nwStundeDialog(x, null, neu));
    z.querySelectorAll("[data-nwaendern]").forEach((b) => b.addEventListener("click", () => nwStundeDialog(x, d.aktiv.find((t) => t.id === b.dataset.nwaendern), neu)));
    z.querySelectorAll("[data-nwloeschen]").forEach((b) => b.addEventListener("click", () => nwLoeschen(d.aktiv.find((t) => t.id === b.dataset.nwloeschen), neu)));
    z.querySelectorAll("[data-nwzurueck]").forEach((b) => b.addEventListener("click", () => nwWiederherstellen(d.papierkorb.find((t) => t.id === b.dataset.nwzurueck), neu)));
    nwKnoepfeSperren();
  };
  const neu = async () => {
    if (!x) return;
    const daten = await nwLadenGeteilt(sid);
    const z = hier();
    if (!z) return;
    if (daten.fehler) { z.innerHTML = `<p class="fl-warnung">Fahrstunden konnten nicht geladen werden: ${esc(window.KMELD ? KMELD.inText(daten.fehler) : daten.fehler)}</p>`; d = null; return; }
    zeichneNw(daten);
    frisch = true; const kn = nah(opt.knopf); if (kn) kn.disabled = false;
  };
  if (!x) return { bereit: Promise.resolve(), neu, drucken: () => false };
  if (NW.stand[sid]) zeichneNw(NW.stand[sid]); // sofort der letzte Stand, danach frisch laden
  else ziel.innerHTML = `<p class="leise">Lade alle Fahrstunden …</p>`;
  const bereit = neu();
  const drucken = () => {
    if (!d) { toast("Daten sind noch nicht geladen.", true); return false; }
    if (!frisch) { toast("Die Fahrstunden werden noch aktualisiert. Einen Moment bitte.", true); return false; } // nie den Zwischenspeicher drucken
    nwDrucken(x, d, nwStand(x, d), !!(teilBox() || {}).checked);
    return true;
  };
  return { bereit, neu, drucken };
}

// Hauptfenster: Übersicht je Schüler
async function nachweisDialog(sid) {
  const x = S.schueler.find((y) => y.id === sid); if (!x) return;
  let nw = null;
  const dlg = oeffneDialog(`Ausbildungsnachweis: ${x.name}`, `<div id="nwInhalt" data-entwurf></div>`, async () => {
    if (nw) nw.drucken();
    return false; // Fenster bleibt offen
  }, "Nachweis erstellen", { abbrechenText: "Schließen" });
  dlg.classList.add("dialog-breit");
  nw = nwInhalt(dlg.querySelector("#nwInhalt"), sid);
  await nw.bereit;
}

// Büro-Kalender im Speicher nachziehen (nur Termine im geladenen Zeitraum)
function nwMerken(zeile) {
  NW.merk = Date.now(); // laufende Ladungen sind ab jetzt zu alt
  if (!zeile) return;
  const c = NW_FAHRT_ARTEN.includes(zeile.art || "fahrstunde") ? NW.stand[zeile.schueler_id] : null; // gemerkten Stand sofort nachziehen (kein altes Bild beim Neuzeichnen)
  if (c) {
    c.aktiv = c.aktiv.filter((t) => t.id !== zeile.id); c.papierkorb = c.papierkorb.filter((t) => t.id !== zeile.id);
    (zeile.geloescht ? c.papierkorb : c.aktiv).push(zeile);
    c.aktiv.sort((a, b) => String(a.datum).localeCompare(String(b.datum)) || String(a.id).localeCompare(String(b.id)));
  }
  const i = S.termine.findIndex((t) => t.id === zeile.id);
  if (zeile.geloescht) { if (i >= 0) S.termine.splice(i, 1); }
  else if (i >= 0) S.termine[i] = zeile;
  else if (zeile.datum >= KR.addDaysISO(KR.todayISO(), -DATEN_TAGE)) S.termine.push(zeile);
}
// payload frisch lesen, damit eine Unterschrift oder ein Fahrcheck aus der App nicht überschrieben wird
// Mit Zeitstempel: geschrieben wird nur, wenn die Stunde inzwischen nicht von der App geändert wurde (sonst ginge z. B. eine frische Unterschrift verloren)
async function nwFrisch(id) {
  const r = await supa.from("kalender_termine").select("payload,aktualisiert_am").eq("id", id).maybeSingle();
  return r && !r.error && r.data ? { payload: r.data.payload || {}, am: r.data.aktualisiert_am } : null;
}
async function nwFrischePayload(id) { const f = await nwFrisch(id); return f ? f.payload : null; }

// Ändern oder nachtragen (t = null)
function nwStundeDialog(x, t, nachher) {
  const neu = !t;
  const v = t || { datum: KR.todayISO(), von: "", bis: "", art: "fahrstunde", fahrlehrer_id: x.fahrlehrer_id, payload: {} };
  const unterschrieben = !neu && nwUnterschrift(v) === "ok";
  const body = `<div class="formular">
      <label>Datum<input type="date" name="datum" required value="${esc(v.datum || "")}" max="${esc(KR.addDaysISO(KR.todayISO(), 365))}"></label>
      <label>Fahrlehrer<select name="fahrlehrer_id" required>${lehrerAuswahl(v.fahrlehrer_id).map((l) => `<option value="${esc(l.id)}"${l.id === v.fahrlehrer_id ? " selected" : ""}>${esc(l.name || l.email)}</option>`).join("")}</select></label>
      <label>Beginn<input type="time" name="von" required value="${esc(v.von || "")}"></label>
      <label>Ende<input type="time" name="bis" required value="${esc(v.bis || "")}"></label>
      <label class="voll">Art und Inhalt<select name="artwahl" required>${nwArtWahl(v) === "" ? '<option value="" selected>– bitte wählen –</option>' : ""}${NW_ART_WAHL.map(([k, n]) => `<option value="${k}"${nwArtWahl(v) === k ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
      <label class="voll">Grund (freiwillig, steht im Verlauf)<input type="text" name="grund" maxlength="200" placeholder="${neu ? "z. B. Fahrlehrer hat die Stunde nicht eingetragen" : "z. B. Uhrzeit war falsch eingetragen"}"></label>
      ${unterschrieben ? `<p class="voll fl-warnung bald">Diese Stunde ist schon unterschrieben. Ändern Sie Datum, Uhrzeit oder Art, wird die Unterschrift ungültig und der Schüler muss in der App neu unterschreiben. Der alte Stand bleibt im Verlauf.</p>` : ""}
    </div>
    <p class="leise klein">${neu ? "Die Stunde erscheint innerhalb einer Minute auch in der App des Fahrlehrers." : "Jede Änderung wird mit Ihrem Namen und der Uhrzeit festgehalten."}</p>`;
  oeffneDialog(neu ? `Fahrstunde nachtragen: ${x.name}` : `Fahrstunde vom ${datumDE(v.datum)} ändern`, body, async (form) => {
    const f = Object.fromEntries(new FormData(form).entries());
    if (!f.datum || !f.von || !f.bis || !f.fahrlehrer_id) { toast("Bitte Datum, Beginn, Ende und Fahrlehrer eintragen.", true); return false; }
    if (KR.hm2min(f.bis) <= KR.hm2min(f.von)) { toast("„Ende“ muss nach „Beginn“ liegen.", true); return false; }
    // Art nicht angefasst: Spalte und payload so lassen, wie sie sind (z. B. Nacht-Sonderfahrt der App = art „sonder“ + srcSonder)
    const artGleich = !neu && f.artwahl === nwArtWahl(v);
    // Sonderfahrten wie im Termin-Fenster: art „sonder“ + payload.sonderArt (auch Nacht)
    if (!f.artwahl) { toast("Bitte die Art der Fahrt wählen.", true); return false; }
    const istSonder = ["ueberland", "autobahn", "nacht"].includes(f.artwahl);
    // W22 (Gesamtprüfung): Umschreiber machen keine Sonderfahrten – wie Termin-Fenster und Serie; eine schon eingetragene bleibt änderbar
    if (istSonder && !artGleich && typeof istUmschreiber === "function" && istUmschreiber(x)) { toast("Umschreiber: keine Sonderfahrten. Bitte eine andere Art wählen.", true); return false; }
    const art = artGleich ? v.art : istSonder ? "sonder" : f.artwahl;
    const sonderArt = artGleich ? (((v.payload || {}).sonderArt) || null) : istSonder ? f.artwahl : null;
    const grund = (f.grund || "").trim();
    const jetzt = new Date().toISOString();
    // W16 Teil 3: Urlaub des Fahrlehrers (buero-verwaltung.js), wenn Tag oder Fahrlehrer neu sind; vergangene Tage warnen nicht (Liste ab heute)
    if (typeof vwUrlaubWarnen === "function" && (neu || f.datum !== v.datum || f.fahrlehrer_id !== v.fahrlehrer_id)
      && !(await vwUrlaubWarnen(f.fahrlehrer_id, f.datum))) return false;
    if (neu) {
      const gleich = (nwAlle || []).find((y) => !y.geloescht && y.datum === f.datum && y.von && y.bis && KR.hm2min(y.von) < KR.hm2min(f.bis) && KR.hm2min(y.bis) > KR.hm2min(f.von));
      if (gleich && !(await bestaetige("Zeit schon belegt", `Am ${datumDE(f.datum)} gibt es schon eine Stunde ${gleich.von}–${gleich.bis}. Trotzdem nachtragen?`, "Ja, nachtragen"))) return false;
      const payload = sonderArt ? { sonderArt } : {};
      if (grund) payload.korrekturGrund = grund;
      const zeile = { id: "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), fahrschule_id: S.fsId, fahrlehrer_id: f.fahrlehrer_id, schueler_id: x.id,
        datum: f.datum, von: f.von, bis: f.bis, art, status: "geplant", geloescht: false, payload, erstellt_von: S.user.id, aktualisiert_am: jetzt };
      const res = await supa.from("kalender_termine").insert(zeile).select("*");
      if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? (typeof dbFehlerText === "function" ? dbFehlerText(res.error) : res.error.message) : "keine Berechtigung"), true); return false; }
      nwMerken(res.data[0]);
      toast("Fahrstunde nachgetragen");
    } else {
      const zeitNeu = f.datum !== v.datum || f.von !== v.von || f.bis !== v.bis || !artGleich;
      if (unterschrieben && zeitNeu && !(await bestaetige("Unterschrift wird ungültig", "Die Stunde ist schon unterschrieben. Nach der Änderung muss der Schüler neu unterschreiben. Trotzdem ändern?", "Ja, ändern"))) return false;
      const werte = { datum: f.datum, von: f.von, bis: f.bis, art, fahrlehrer_id: f.fahrlehrer_id, aktualisiert_am: jetzt };
      const sonderGeaendert = !artGleich && sonderArt !== (((v.payload || {}).sonderArt) || null);
      const ungueltig = zeitNeu; // Datum, Zeit oder Art geändert
      let frisch = null;
      if (grund || sonderGeaendert || ungueltig) {
        frisch = await nwFrisch(v.id);
        if (!frisch) { toast("Nicht gespeichert: Stunde konnte nicht gelesen werden.", true); return false; }
        const p = frisch.payload;
        // null statt löschen: die App übernimmt nur vorhandene Schlüssel (sonst bliebe ihr alter Wert stehen)
        werte.payload = Object.assign({}, p, sonderGeaendert ? { sonderArt } : {});
        // Wie der Datenbank-Trigger (und auch ohne ihn): unterschriebene Stunde geändert → Unterschrift ungültig, Abdruck bleibt
        if (ungueltig && p.signed) Object.assign(werte.payload, { signed: false, signatureSnap: null,
          signaturUngueltig: { am: new Date().toISOString(), alt: { datum: v.datum, von: v.von, bis: v.bis, art: v.art }, signedAt: p.signedAt || null, snap: p.signatureSnap || null } });
        if (grund) werte.payload.korrekturGrund = grund;
      }
      let q = supa.from("kalender_termine").update(werte).eq("id", v.id);
      if (frisch && frisch.am) q = q.eq("aktualisiert_am", frisch.am);
      const res = await q.select("*");
      if (!res.error && res.data && !res.data.length && frisch) { toast("Die Stunde wurde gerade in der App geändert. Bitte noch einmal öffnen und speichern.", true); nachher(); return true; }
      if (res.error || !res.data || !res.data.length) { toast("Nicht gespeichert: " + (res.error ? (typeof dbFehlerText === "function" ? dbFehlerText(res.error) : res.error.message) : "keine Berechtigung"), true); return false; }
      nwMerken(res.data[0]);
      // Online gebuchte, künftige Stunde: Schüler bekommt wie beim Kalender eine E-Mail (Vergangenes nicht)
      if ((f.datum !== v.datum || f.von !== v.von || f.bis !== v.bis) && f.datum >= KR.todayISO() && typeof onlineBuchungMelden === "function") onlineBuchungMelden(v.id, "changed", { new_date: f.datum, new_von: f.von, new_bis: f.bis });
      toast(unterschrieben && zeitNeu ? "Gespeichert. Der Schüler muss neu unterschreiben." : "Gespeichert");
    }
    zeichne(); nachher(); nwKurzSperren(); return true;
  });
}
// Doppeltipp auf „Speichern“ soll nicht den gleich platzierten Knopf des Nachweis-Fensters darunter treffen
function nwKurzSperren() {
  const k = [...document.querySelectorAll("dialog[open] footer button")];
  k.forEach((b) => { b.disabled = true; });
  setTimeout(() => k.forEach((b) => { if (b.isConnected) b.disabled = false; }), 400);
}

/* K7 / 🗣 Serband 18.12.2026 („Ich will nichts stornieren. Hat die Fahrstunde nicht stattgefunden, muss ‚Löschen‘ dran stehen.“):
   Der Knopf heißt immer „Löschen“, keine Grund-Abfrage. Nicht unterschriebene Stunde: sofort weg, „Rückgängig“. Unterschriebene Stunde:
   eine kurze Rückfrage. Geschrieben wird nur geloescht=true; gelaufene oder unterschriebene Stunden bewahrt die Datenbank selbst auf
   (trg_termin_zy_papierkorb, termin_ist_nachweis: 5 Jahre, § 31 FahrlG). So geht auch keine Unterschrift aus der App verloren. */
function nwIstNachweis(t) {
  const p = t.payload || {};
  if (p.signed || (p.signaturUngueltig && typeof p.signaturUngueltig === "object")) return true;
  const j = new Date();
  if (!t.datum || !nwVorbei(t, KR.todayISO(), j.getHours() * 60 + j.getMinutes())) return false;
  // Ausfall mit Berechnung ist Abrechnungs-Beleg (wie App und Datenbank)
  if (p.noshow || (typeof p.tatsaechlicheDauer === "number" && p.tatsaechlicheDauer > 0)) return true;
  return !nwAusgefallen(t);
}
function nwIstUnterschrieben(t) { const p = t.payload || {}; return !!p.signed || !!(p.signaturUngueltig && typeof p.signaturUngueltig === "object"); }
async function nwLoeschen(t, nachher) {
  if (!t) return;
  // Doppelklick: die nächste Zeile rückt beim Neuzeichnen unter den Finger. Während einer Löschung und 500 ms danach gilt kein zweiter Klick.
  if (NW.laeuft || Date.now() < NW.sperreBis) return;
  NW.laeuft = true;
  try { await nwLoeschenEcht(t, nachher); } finally { NW.laeuft = false; NW.sperreBis = Date.now() + 500; nwKnoepfeSperren(); }
}
async function nwLoeschenEcht(t, nachher) {
  if (nwIstUnterschrieben(t) && !(await bestaetige("Unterschriebene Stunde löschen?", "Sie verschwindet aus dem Nachweis und aus der Zählung.", "Löschen", "Abbrechen", true))) return;
  const res = await supa.from("kalender_termine").update({ geloescht: true, aktualisiert_am: new Date().toISOString() }).eq("id", t.id).select("*");
  if (res.error || !res.data || !res.data.length) { toast("Nicht gelöscht: " + nwFehlerText(res.error, "keine Berechtigung oder gerade geändert"), true); return; }
  PK.zeit = 0; nwMerken(res.data[0]); zeichne(); nachher();
  toastUndo("Fahrstunde gelöscht", async () => { await nwWiederherstellen(res.data[0], nachher, true); });
}
async function nwWiederherstellen(t, nachher, still) {
  if (!t) return;
  const res = await supa.from("kalender_termine").update({ geloescht: false, aktualisiert_am: new Date().toISOString() }).eq("id", t.id).select("*");
  if (res.error || !res.data || !res.data.length) { toast("Zurückholen ging nicht: " + nwFehlerText(res.error, "keine Berechtigung"), true); return; }
  PK.zeit = 0; nwMerken(res.data[0]); zeichne(); nachher();
  toast(still ? "Fahrstunde ist wieder da" : "Fahrstunde wiederhergestellt");
}
/* ---------- Druck (A4) ---------- */
function nwDruckHTML(x, d, st, teil) {
  const neuRecht = nwNeuesRecht(st.heute);
  const fs = S.fs || {};
  const logo = DRUCK.logoUrl(fs.slug);
  const kn = x.kundennummer ? KR.kundennummerText(x.kundennummer) : "";
  const adr = KR.adresseZeilen({ strasse: x.strasse, plz: x.plz, ort: x.ort });
  const titel = neuRecht ? "Aufzeichnung über die fahrpraktische Ausbildung" : (teil ? "Ausbildungsnachweis (Teil-Nachweis)" : "Ausbildungsnachweis");
  const grundlage = neuRecht ? "Aufzeichnung in geeigneter Form nach dem Fahrlehrergesetz (Fassung ab 01.07.2027)" : "nach § 6 FahrschAusbO, Muster Anlage 3 DV-FahrlG (Abweichungen für die maschinelle Erstellung zulässig, Fußnote zu Anlage 3)";
  const lehrer = [...new Set(st.gelaufen.map((t) => t.fahrlehrer_id).filter(Boolean))];
  const lehrerNr = Object.fromEntries(lehrer.map((id, i) => [id, i + 1]));
  const zeilen = st.gelaufen.map((t, i) => {
    const bild = nwBildUrl((t.payload || {}).signatureSnap), us = nwUnterschrift(t);
    return `<tr><td class="r">${i + 1}</td><td>${esc(datumDE(t.datum))}</td><td>${esc(t.von || "")}</td><td class="r">${nwMinuten(t)}</td><td>${esc(nwArtText(t))}</td><td class="r">${lehrerNr[t.fahrlehrer_id] || ""}</td>${neuRecht ? "" : `<td class="us">${us === "ok" && bild ? `<img src="${bild}" alt="Unterschrift">` : ""}</td>`}</tr>`;
  }).join("");
  const th = st.theorie;
  const theorieZeilen = th && th.geladen && th.pflicht && th.erfasst ? (S.theorie || []).filter((b) => b.schueler_id === x.id).sort((a, b) => lektOrd(a.lektion) - lektOrd(b.lektion) || String(a.datum).localeCompare(String(b.datum))) : [];
  // Änderungs-Spur steht nur im Büro („Verlauf“), nicht im gedruckten Nachweis (🗣 Serband 21.11.2026)
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${esc(titel)} ${esc(x.name)}</title>
<style>
${DRUCK.seite({ titel: titel + " " + x.name, rand: "14mm 12mm 18mm" })}
*{box-sizing:border-box}body{font-family:system-ui,"Segoe UI",Helvetica,Arial,sans-serif;font-variant-numeric:tabular-nums;color:#111;margin:0;font-size:10pt;line-height:1.4;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.blatt{max-width:186mm;margin:0 auto;padding:10px}
.leiste{position:sticky;top:0;background:#f3f4f6;border-bottom:1px solid #ccc;padding:10px;display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
.leiste button,.leiste a{font:inherit;font-size:15px;min-height:44px;padding:0 16px;border-radius:8px;border:1px solid #888;background:#fff;color:#111;text-decoration:none;display:inline-flex;align-items:center;cursor:pointer}
.leiste .haupt{background:#2f6b47;border-color:#2f6b47;color:#fff}.hinweis{text-align:center;font-size:12px;color:#555;margin:6px 0 0}
.fs{font-weight:700;font-size:11pt;margin-bottom:2px}.stand{text-align:right;white-space:nowrap}
header{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;border-bottom:.75pt solid #777;padding-bottom:6px;margin-bottom:10px;break-inside:avoid}.dlogo{display:block;max-width:44mm;max-height:20mm;width:auto;height:auto;object-fit:contain;margin:0 0 3px auto}.kopf .voll{grid-column:1/-1}
h1{font-size:16pt;font-weight:600;margin:0}h2{font-size:11.5pt;margin:14px 0 6px;border-bottom:.5pt solid #999;padding-bottom:2px;break-after:avoid}
.klein{font-size:9pt;color:#444}
.kopf{display:grid;grid-template-columns:1fr 1fr;gap:4px 16px;margin-bottom:6px}.kopf div{border-bottom:1px dotted #999;padding:2px 0}.kopf b{display:inline-block;min-width:34mm;font-weight:600}
table{border-collapse:collapse;width:100%;font-size:9.5pt}th,td{border:.6pt solid #888;padding:3px 5px;vertical-align:middle;text-align:left;overflow-wrap:anywhere}th{background:#eee;font-weight:600}
td.r,th.r{text-align:right}td.us{width:34mm;height:11mm;padding:1px}td.us img{max-height:10mm;max-width:33mm;display:block}
.neu{font-size:8pt;color:#a00}tr{break-inside:avoid}thead{display:table-header-group}
.summen{display:flex;flex-wrap:wrap;gap:6px 18px;margin:6px 0}.summen span b{font-weight:700}
.sig{display:grid;grid-template-columns:1fr 1fr;gap:18mm;margin-top:18mm;break-inside:avoid}.sig div{border-top:.6pt solid #555;padding-top:3px;font-size:9pt}
ul{margin:4px 0;padding-left:18px}li{margin:1px 0}
footer{margin-top:10mm;font-size:8pt;color:#555;border-top:.5pt solid #ccc;padding-top:4px;break-inside:avoid}
@media print{.leiste,.leiste-hinweis{display:none}.blatt{padding:0;max-width:none}}
@media screen{.breit{overflow-x:auto}}
@media (max-width:600px){.kopf{grid-template-columns:1fr}td.us{width:auto;min-width:24mm}.sig{grid-template-columns:1fr;gap:12mm}table{font-size:8.5pt}}
</style></head><body>
<div class="leiste"><button class="haupt" id="nwDruck">Drucken / als PDF speichern</button>${x.email ? `<a href="mailto:${encodeURIComponent(x.email)}?subject=${encodeURIComponent(titel)}&body=${encodeURIComponent("Hallo " + x.name + ",\n\nanbei " + (neuRecht ? "deine " : "dein ") + titel + " als PDF.\n\nViele Grüße\n" + (fs.name || ""))}">E-Mail vorbereiten</a>` : ""}<button id="nwZu">Schließen</button></div>
<p class="hinweis leiste-hinweis">Für die E-Mail: erst als PDF speichern, dann die PDF an die E-Mail anhängen.</p>
<div class="blatt">
<header><div><div class="fs">${esc(fs.name || "")}</div><h1>${esc(titel)}</h1>${neuRecht ? "" : `<div class="klein">Muster Anlage 3 DV-FahrlG</div>`}</div><div class="klein stand">${logo ? `<img class="dlogo" src="${esc(logo)}" alt="">` : ""}Stand ${esc(datumDE(st.heute))}</div></header>
<div class="kopf">
<div><b>Fahrschüler</b>${esc(x.name)}</div><div><b>Klasse</b>${esc(klasseVon(x) || "B")}${istUmschreiber(x) ? " (Umschreibung)" : ""}</div>
<div><b>Ausbildungsart</b>${esc(artName(x.ausbildungsart))}</div><div><b>Vertrag vom</b>${x.vertrag_am ? esc(datumDE(x.vertrag_am)) : "–"}</div>
${x.bewerbernummer ? `<div><b>Bewerbernummer</b>${esc(x.bewerbernummer)}</div>` : ""}${kn ? `<div><b>Kundennummer</b>${esc(kn)}</div>` : ""}<div><b>Fahrschule</b>${esc(fs.name || "")}</div>
${adr.length ? `<div class="voll"><b>Anschrift</b>${adr.map(esc).join(", ")}</div>` : ""}
</div>
<h2>Theoretischer Unterricht</h2>
${th && th.geladen && th.pflicht ? `<p>${th.ist} von ${th.soll} Doppelstunden${th.fertig ? " – vollständig" : ""}${x.theorie_bestanden_am ? ` · Theorieprüfung bestanden am ${esc(datumDE(x.theorie_bestanden_am))}` : ""}</p>
${theorieZeilen.length ? `<table><thead><tr><th>Lektion</th><th>Datum</th><th>Fahrlehrer</th></tr></thead><tbody>${theorieZeilen.map((b) => `<tr><td>${esc(b.lektion)}</td><td>${esc(datumDE(b.datum))}</td><td>${esc(b.bearbeiter || "")}</td></tr>`).join("")}</tbody></table>` : `<p class="klein">Keine Anwesenheit im Kompass erfasst.</p>`}`
    : `<p>${th && th.grund ? esc(th.grund) : "Nicht erfasst"}${x.theorie_bestanden_am ? ` · Theorieprüfung bestanden am ${esc(datumDE(x.theorie_bestanden_am))}` : ""}</p>`}
<h2>Praktischer Unterricht</h2>
<div class="summen"><span>Übungsfahrten: <b>${nwMin(st.grundMin)}</b></span>${NW_SONDER.map(([k, n], i) => `<span>${esc(n)}: <b>${st.ist[k]}</b> × ${KR.sonderMinuten()} Min.${st.soll[i] ? ` (Soll ${st.soll[i]})` : ""}</span>`).join("")}${st.schaltMin ? `<span>Schaltkompetenz: <b>${nwMin(st.schaltMin)}</b></span>` : ""}</div>
${zeilen ? `<div class="breit"><table><thead><tr><th class="r">Nr.</th><th>Datum</th><th>Beginn</th><th class="r">Min.</th><th>Art und Inhalt</th><th class="r">FL</th>${neuRecht ? "" : "<th>Unterschrift Fahrschüler</th>"}</tr></thead><tbody>${zeilen}</tbody></table></div>` : `<p>Noch keine gefahrene Stunde.</p>`}
<p class="klein">FL = Fahrlehrer: ${lehrer.map((id) => `${lehrerNr[id]} ${esc(lehrerName(id) || "–")}`).join(" · ") || "–"}</p>
${x.praxis_bestanden_am ? `<p>Praktische Prüfung bestanden am ${esc(datumDE(x.praxis_bestanden_am))}.</p>` : ""}
${teil ? `<h2>Teil-Nachweis</h2><p>Die Ausbildung wurde nicht abgeschlossen (Abbruch oder Wechsel der Fahrschule). Bestätigt werden die oben aufgeführten absolvierten Ausbildungsteile.</p>` : ""}
<div class="sig"><div>Ort, Datum, Unterschrift Fahrlehrer / Fahrschule</div>${neuRecht ? "" : "<div>Unterschrift Fahrschüler</div>"}</div>
<footer>Grundlage: ${esc(grundlage)}.<br>Erstellt mit dem Fahrlehrer-Kompass am ${esc(new Date().toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }))}. Aufbewahrung durch die Fahrschule: 5 Jahre nach Ende des Jahres, in dem die Ausbildung abgeschlossen wurde (§ 31 FahrlG).${neuRecht ? "" : " Elektronische Unterschrift nach § 6 Abs. 2 FahrschAusbO."}</footer>
</div></body></html>`;
}
function nwDrucken(x, d, st, teil) {
  const w = DRUCK.fenster("Ausbildungsnachweis", nwDruckHTML(x, d, st, teil), { auto: false, blockiert: "Bitte Pop-ups für den Ausbildungsnachweis erlauben." });
  if (!w) return;
  const k = (id, f) => { const b = w.document.getElementById(id); if (b) b.addEventListener("click", f); };
  k("nwDruck", () => DRUCK.drucken(w)); k("nwZu", () => w.close());
}

/* ---------- K7/P7: Papierkorb der ganzen Fahrschule (unten im Kalender, einklappbar) ----------
   Alle gelöschten Termine, höchstens 7 Tage lang (Datenbank-Funktion papierkorb_leeren, täglich und beim Laden).
   Einzeln oder markiert: wiederherstellen oder sofort endgültig löschen (termine_endgueltig_loeschen); „Papierkorb leeren“ nimmt alles, was gezeigt wird. */
const PK_MAX = 300;
const PK = { fs: null, voll: false, daten: null, zeit: 0, laedt: false, offen: false, geleert: false, fehler: "", gewaehlt: new Set() };
async function pkHolen() {
  if (PK.laedt) return; PK.laedt = true;
  const fs = S.fsId;
  try {
    if (!PK.geleert) { PK.geleert = true; try { await supa.rpc("papierkorb_leeren"); } catch (e) { /* alte Datenbank: ohne */ } }
    const spalten = "id,datum,von,bis,art,fahrlehrer_id,schueler_id,status,payload,aktualisiert_am";
    const hol = (sp) => supa.from("kalender_termine").select(sp).eq("fahrschule_id", S.fsId).eq("geloescht", true).order("aktualisiert_am", { ascending: false }).limit(PK_MAX);
    let r = await hol(spalten + ",geloescht_am,admin_entfernt_am");
    if (r.error) r = await hol(spalten + ",geloescht_am");
    if (r.error) r = await hol(spalten);
    if (fs !== S.fsId) return; // während des Ladens Fahrschule gewechselt
    if (r.error) { PK.fehler = r.error.message; PK.daten = PK.daten || []; }
    // Von der Leitung entfernte Termine gehören nicht in den Papierkorb (gesperrt, lassen sich nicht zurückholen)
    else { PK.fehler = ""; PK.voll = (r.data || []).length >= PK_MAX; PK.daten = (r.data || []).filter((t) => t.art !== "block" && !t.admin_entfernt_am); }
    PK.zeit = Date.now();
  } finally { PK.laedt = false; }
}
function pkArt(t) { return NW_FAHRT_ARTEN.includes(t.art || "fahrstunde") ? nwArtText(t) : (ARTEN[t.art] || t.art || "Termin"); }
// Abgesagte Prüfung (Prüfungstafel hat die Verknüpfung gelöst) und online gebuchte Stunde (Absage ist raus): nicht zurückholen
function pkNichtZurueck(t) { return t.art === "pruefung" ? "Prüfung: bitte auf der Prüfungstafel neu planen" : (t.payload || {}).onlineBookingId ? "online gebucht: Absage ist raus, bitte neu buchen" : ""; }
function pkZeile(t) {
  const nein = pkNichtZurueck(t), kurz = `${pkArt(t)} vom ${datumDE(t.datum)}`;
  return `<li class="nw-zeile pk-zeile">${pkKasten(t.id, kurz, PK.gewaehlt)}<span class="nw-wann"><b>${esc(datumDE(t.datum))}</b> ${esc(t.von || "")}–${esc(t.bis || "")}</span>
    <span class="nw-was">${esc(pkArt(t))}, ${esc(schuelerName(t.schueler_id) || "ohne Schüler")}, ${esc(lehrerName(t.fahrlehrer_id) || "–")}<br><span class="leise klein">${esc(nwPapierkorbText(t))}${nein ? "<br>" + esc(nein) : ""}</span></span>
    <span class="nw-knoepfe">${nein ? "" : `<button type="button" class="knopf klein" data-pkzurueck="${esc(t.id)}">Wiederherstellen</button>`}${typeof nbPapierkorbKnopf === "function" ? nbPapierkorbKnopf(t) : ""}<button type="button" class="knopf klein gefahr" data-pkweg="${esc(t.id)}" aria-label="${esc(kurz)} endgültig löschen">Endgültig löschen</button></span></li>`;
}
function pkHTML() {
  const alle = PK.daten || [];
  return `<details class="karte nw-details pk-karte" id="pkKarte"${PK.offen ? " open" : ""}><summary>Papierkorb (${PK.daten ? alle.length + (PK.voll ? "+" : "") : "…"})</summary>
    ${PK.fehler ? `<p class="leise klein">Papierkorb konnte nicht geladen werden.</p>` : !PK.daten ? `<p class="leise klein">Lädt …</p>` : `
    <p class="leise klein">Gelöschte Termine liegen hier höchstens ${PK_TAGE} Tage. Danach sind sie für immer weg, auch gefahrene und unterschriebene Stunden.</p>
    ${PK.voll ? `<p class="leise klein">Gezeigt werden die letzten ${PK_MAX} gelöschten Termine.</p>` : ""}
    ${alle.length ? pkLeisteHTML(true) + `<ul class="nw-liste">${alle.map(pkZeile).join("")}</ul>` : `<p class="leise klein">Keine gelöschten Termine.</p>`}`}
  </details>`;
}
// Mehrere zurückholen: nacheinander, damit eine Sperre (Zahlung ausstehend, Doppelbuchung) nur den einen Termin trifft
async function pkZurueckholen(ids) {
  const da = [], nicht = [];
  for (const id of ids) {
    const t = (PK.daten || []).find((x) => x.id === id); if (!t || pkNichtZurueck(t)) continue;
    const res = await supa.from("kalender_termine").update({ geloescht: false, aktualisiert_am: new Date().toISOString() }).eq("id", id).eq("geloescht", true).select("*");
    if (res.error || !res.data || !res.data.length) { nicht.push(`${datumDE(t.datum)} ${t.von || ""}: ${nwFehlerText(res.error, "nicht mehr im Papierkorb")}`); continue; }
    da.push(t); PK.daten = PK.daten.filter((x) => x.id !== id); PK.gewaehlt.delete(id); nwMerken(res.data[0]);
  }
  if (da.length) zeichne();
  if (nicht.length) { PK.zeit = 0; toast(`${da.length ? da.length + " wieder da, " : ""}${nicht.length} nicht zurückgeholt. ${nicht[0]}`, true); if (!da.length) zeichne(); }
  else if (da.length) toast(da.length === 1 ? `${pkArt(da[0])} vom ${datumDE(da[0].datum)} ist wieder da` : `${da.length} Termine sind wieder da`);
}
async function pkEndgueltig(ids, leeren) {
  if (!ids.length || !(await pkFrageWeg(ids.length, ["Termin", "Termine"], leeren))) return;
  const res = await supa.rpc("termine_endgueltig_loeschen", { p_ids: ids });
  if (res.error) { toast("Nicht gelöscht: " + nwFehlerText(res.error, "keine Berechtigung"), true); return; }
  const weg = new Set(res.data || []);
  PK.daten = (PK.daten || []).filter((x) => !weg.has(x.id)); weg.forEach((id) => PK.gewaehlt.delete(id));
  if (weg.size < ids.length || PK.voll) PK.zeit = 0; // etwas blieb liegen (inzwischen zurückgeholt?) oder es gibt noch mehr: neu laden
  zeichne();
  if (weg.size < ids.length) toast(`${weg.size} endgültig gelöscht, ${ids.length - weg.size} nicht (inzwischen geändert). Die Liste wird neu geladen.`, true);
  else toast(weg.size === 1 ? "Endgültig gelöscht" : `${weg.size} Termine endgültig gelöscht`);
}
function pkZeigen(ziel) {
  if (!ziel || !S.fsId) return;
  if (PK.fs !== S.fsId) { PK.fs = S.fsId; PK.daten = null; PK.zeit = 0; PK.geleert = false; PK.fehler = ""; PK.gewaehlt.clear(); } // andere Fahrschule: nichts von der vorigen zeigen
  let box = ziel.querySelector("#buPapierkorb");
  if (!box) { box = document.createElement("div"); box.id = "buPapierkorb"; ziel.appendChild(box); }
  const neu = () => {
    box.innerHTML = pkHTML();
    const k = box.querySelector("#pkKarte"); if (k) k.addEventListener("toggle", () => { PK.offen = k.open; });
    pkLeisteBinden(box, { gewaehlt: PK.gewaehlt, zurueckGeht: (id) => { const t = (PK.daten || []).find((x) => x.id === id); return !!t && !pkNichtZurueck(t); }, zurueck: pkZurueckholen, weg: pkEndgueltig });
    box.querySelectorAll("[data-pkweg]").forEach((b) => b.addEventListener("click", () => pkEndgueltig([b.dataset.pkweg])));
    box.querySelectorAll("[data-nb-pk]").forEach((b) => b.addEventListener("click", () => { const t = (PK.daten || []).find((x) => x.id === b.dataset.nbPk); if (t && typeof nbAnbietenSicher === "function") nbAnbietenSicher(t); })); // R2/T3: Freien Termin anbieten
    box.querySelectorAll("[data-pkzurueck]").forEach((b) => b.addEventListener("click", async () => { b.disabled = true; await pkZurueckholen([b.dataset.pkzurueck]); if (b.isConnected) b.disabled = false; }));
  };
  neu();
  if (!PK.daten || Date.now() - PK.zeit > 60000) pkHolen().then(() => { if (box.isConnected) neu(); });
}
