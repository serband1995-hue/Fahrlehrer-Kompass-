/* Kompass Büro – Aufgaben (R3 T2, 22.12.2026)
   Baut auf den vorhandenen Aufgaben (Tabelle schueler_aufgaben, Karte auf „Heute“, Block in der Akte) auf:
   Notiz, Uhrzeit, Fahrlehrer als Zuständige, Kachel und Seite #aufgaben mit Filtern, Papierkorb (7 Tage), Aufgabe aus einer Frist.
   Fristen bleiben Fristen: sie werden aus den Schülerdaten gerechnet und nie als Aufgabe gezählt. Eine Aufgabe merkt sich nur
   in frist_schluessel, aus welcher Frist sie stammt (art:id:Datum, bei Fahrlehrern art = „fahrlehrer.<Feld>“), damit dieselbe Frist nicht zweimal eine Aufgabe bekommt.
   Alles hier ist aus, solange die Datenbank die neuen Spalten nicht hat (S.aufgabenNeu, Migration 20261222_r3_t2_01_aufgaben.sql).
   Geladen vor buero.js: beim Laden wird nichts ausgeführt, was Büro-Daten braucht. */
"use strict";
const AG_FILTER = [["meine", "Meine"], ["alle", "Alle"], ["ueberfaellig", "Überfällig"], ["erledigt", "Erledigt"]];
const AG_PAPIERKORB_TAGE = 7;
const agKorbStand = { offen: false, gewaehlt: new Set() }; // Papierkorb bleibt beim Neuzeichnen offen; Markierungen für „mehrere zusammen“

function agAn() { return S.aufgabenNeu === true; }
function agJetztUhr() { const d = new Date(); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
function agUhr(a) { return a && a.faellig_um ? String(a.faellig_um).slice(0, 5) : ""; }
// überfällig: Datum vorbei, oder heute mit einer Uhrzeit, die vorbei ist
function agUeberfaellig(a) {
  if (!a.faellig_am || a.erledigt_am) return false;
  const h = KR.todayISO();
  return a.faellig_am < h || (a.faellig_am === h && !!agUhr(a) && agUhr(a) < agJetztUhr());
}
function agIstMeine(a) {
  if (a.fuer_profil_id) return !!S.user && a.fuer_profil_id === S.user.id;
  if (!a.fuer_person_id) return true;
  return !!S.sitzung && a.fuer_person_id === S.sitzung.id;
}
function agLehrer() { return S.lehrer.filter((l) => l.aktiv !== false); }

/* ---------- Fenster „Neue Aufgabe“ / „Bearbeiten“ ---------- */
// „Für wen?“: Büro-Personen (Wert = Kennung) und Fahrlehrer (Wert = „p:“ + Kennung)
function agFuerOptionen(a, personen) {
  const person = a.fuer_person_id || "", profil = a.fuer_profil_id || "";
  const p = personen.map((x) => `<option value="${esc(x.id)}"${x.id === person ? " selected" : ""}>${esc(x.name)}</option>`).join("");
  if (!agAn()) return p;
  const l = agLehrer();
  const weg = profil && !l.some((x) => x.id === profil) ? `<option value="p:${esc(profil)}" selected>${esc(lehrerName(profil))}</option>` : "";
  return p + (l.length || weg ? `<optgroup label="Fahrlehrer">${l.map((x) => `<option value="p:${esc(x.id)}"${x.id === profil ? " selected" : ""}>${esc(x.name || x.email)}</option>`).join("")}${weg}</optgroup>` : "");
}
function agFuerWerte(wert) {
  const w = String(wert || "");
  if (!agAn()) return { fuer_person_id: w || null };
  return w.startsWith("p:") ? { fuer_person_id: null, fuer_profil_id: w.slice(2) } : { fuer_person_id: w || null, fuer_profil_id: null };
}
function agZusatzFelder(a) {
  if (!agAn()) return "";
  return `<label>Uhrzeit (optional)<input type="time" name="uhr" value="${esc(agUhr(a))}"></label>
    <label class="voll">Notiz (optional)<textarea name="notiz" rows="3" maxlength="2000">${esc(a.notiz || "")}</textarea></label>`;
}
// Uhrzeit ohne Datum hat keine Bedeutung und wird nicht gespeichert
function agZusatzWerte(form, faellig) {
  if (!agAn()) return {};
  return { faellig_um: faellig && form.uhr.value ? form.uhr.value : null, notiz: form.notiz.value.trim() || null };
}

/* ---------- Kachel auf „Heute“ ---------- */
function agZaehle() {
  const offen = offeneAufgabenAlle(), h = KR.todayISO();
  return { offen: offen.length, ueber: offen.filter(agUeberfaellig).length, heute: offen.filter((a) => a.faellig_am === h && !agUeberfaellig(a)).length };
}
function agKachel() {
  if (!agAn()) return "";
  const z = agZaehle();
  return bdKachel({ id: "aufgaben", href: "#aufgaben?f=alle", name: "Aufgaben offen", wert: zahlDE(z.offen),
    symbol: '<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
    wandel: `<span class="wandel ${z.ueber ? "minus" : "gleich"}"><span class="wandel-text">heute fällig: ${z.heute} · <span${z.ueber ? ' class="ag-ueber"' : ""}>überfällig: ${z.ueber}</span></span></span>`,
    hinweis: "Offene Aufgaben von Büro und Fahrlehrern. Antippen öffnet die Liste." });
}

/* ---------- Seite #aufgaben ---------- */
function agFilterAktiv() { const f = fristenParam("f"); return AG_FILTER.some((x) => x[0] === f) ? f : "meine"; }
function agKorbListe() {
  const grenze = Date.now() - AG_PAPIERKORB_TAGE * 86400000;
  return (S.aufgabenKorb || []).filter((a) => new Date(a.geloescht_am).getTime() > grenze)
    .sort((a, b) => String(b.geloescht_am).localeCompare(String(a.geloescht_am)));
}
function agErledigtZeile(a) {
  return `<li class="notiz aufgabe-zeile erledigt"><div>${a.schueler_id ? `<b>${esc(schuelerName(a.schueler_id) || "Schüler")}:</b> ` : ""}<span class="notiz-text">${esc(a.text)}</span></div>
    ${a.notiz ? `<div class="unter">${esc(a.notiz)}</div>` : ""}
    <div class="unter">${esc(aufgabeWerAn(a))}, erledigt ${esc(datumDE(String(a.erledigt_am).slice(0, 10)))}${a.erledigt_bearbeiter ? " von " + esc(a.erledigt_bearbeiter) : ""}</div>
    <div class="notiz-aktion"><button type="button" class="knopf klein" data-hagoeffnen="${esc(a.id)}">Wieder öffnen</button><button type="button" class="knopf klein" data-hagbearb="${esc(a.id)}">Bearbeiten</button><button type="button" class="knopf klein ag-loesch" data-hagweg="${esc(a.id)}">Löschen</button></div></li>`;
}
function renderAufgaben() {
  if (!agAn()) return `<div class="karte"><p class="leer">Die Aufgaben-Seite ist noch nicht eingerichtet.</p></div>`;
  const f = agFilterAktiv(), alleOffen = sortiereAufgaben(offeneAufgabenAlle());
  const liste = f === "meine" ? alleOffen.filter(agIstMeine) : f === "ueberfaellig" ? alleOffen.filter(agUeberfaellig) : alleOffen;
  const erledigt = f === "erledigt" ? S.aufgaben.filter((a) => a.erledigt_am).sort((a, b) => String(b.erledigt_am).localeCompare(String(a.erledigt_am))) : [];
  const korb = agKorbListe();
  const tabs = AG_FILTER.map(([id, name]) => `<a class="tab" href="#aufgaben?f=${id}"${id === f ? ' aria-current="page"' : ""}>${name}</a>`).join("");
  const inhalt = f === "erledigt"
    ? (erledigt.length ? `<ul class="notizliste">${erledigt.slice(0, 100).map(agErledigtZeile).join("")}</ul>${erledigt.length > 100 ? `<p class="leise klein">Gezeigt werden die 100 zuletzt erledigten.</p>` : ""}` : `<p class="leer">Noch nichts erledigt.</p>`)
    : (liste.length ? `<ul class="notizliste">${liste.map((a) => aufgabeZeile(a, true)).join("")}</ul>` : `<p class="leer">${f === "ueberfaellig" ? "Nichts ist überfällig." : "Keine offene Aufgabe."}</p>`);
  return `<div class="karte fuer-dich" data-agseite><div class="karte-kopf"><div class="tabs klein" role="tablist" aria-label="Filter">${tabs}</div>
      <button class="knopf haupt" id="agNeu" type="button">+ Aufgabe</button></div>${inhalt}</div>
    <details class="karte" id="agKorb"${agKorbStand.offen ? " open" : ""}><summary>Papierkorb (${korb.length})</summary>
      ${korb.length ? `${pkLeisteHTML(true)}<ul class="notizliste">${korb.map((a) => `<li class="notiz aufgabe-zeile"><div>${pkKasten(a.id, "Aufgabe " + a.text.slice(0, 40), agKorbStand.gewaehlt)}<span class="notiz-text">${esc(a.text)}</span></div>
        <div class="unter">${a.schueler_id ? esc(schuelerName(a.schueler_id) || "Schüler") + ", " : ""}gelöscht am ${esc(datumDE(String(a.geloescht_am).slice(0, 10)))}, ${esc(pkRestText(a.geloescht_am))}</div>
        <div class="notiz-aktion"><button type="button" class="knopf klein" data-agzurueck="${esc(a.id)}">Wiederherstellen</button><button type="button" class="knopf klein" data-agendg="${esc(a.id)}">Endgültig löschen</button></div></li>`).join("")}</ul>` : `<p class="leer">Der Papierkorb ist leer.</p>`}
      <p class="leise klein">Gelöschte Aufgaben bleiben ${AG_PAPIERKORB_TAGE} Tage hier und werden dann endgültig entfernt.</p></details>`;
}
// endgültig: eine oder mehrere; leeren = alles im Papierkorb
async function agEndgueltig(ids, leeren) {
  const erste = (S.aufgabenKorb || []).find((a) => a.id === ids[0]);
  if (!ids.length || !(await pkFrageWeg(ids.length, ["Aufgabe", "Aufgaben"], leeren, erste ? "Die Aufgabe „" + erste.text.slice(0, 60) + "“" : ""))) return;
  const res = await supa.from("schueler_aufgaben").delete().in("id", ids).select("id");
  if (res.error || !res.data || !res.data.length) { toast("Nicht gelöscht: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return; }
  const weg = new Set(res.data.map((x) => x.id));
  S.aufgabenKorb = S.aufgabenKorb.filter((x) => !weg.has(x.id)); weg.forEach((id) => agKorbStand.gewaehlt.delete(id));
  toast(weg.size === 1 ? "Endgültig gelöscht" : `${weg.size} Aufgaben endgültig gelöscht`);
  zeichne();
}
function bindeAufgabenSeite(ziel) {
  bindeHeute(ziel); // „+ Aufgabe“, Erledigt, Bearbeiten, Löschen, Wieder öffnen, Schüler: dieselben Knöpfe wie auf „Heute“
  ziel.querySelectorAll("[data-agzurueck]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true;
    if (await agWiederherstellen(b.dataset.agzurueck)) zeichne(); else b.disabled = false;
  }));
  ziel.querySelectorAll("[data-agendg]").forEach((b) => b.addEventListener("click", () => agEndgueltig([b.dataset.agendg], false)));
  const korb = ziel.querySelector("#agKorb"); if (!korb) return;
  korb.addEventListener("toggle", () => { agKorbStand.offen = korb.open; });
  pkLeisteBinden(korb, { gewaehlt: agKorbStand.gewaehlt, zurueckGeht: () => true, weg: agEndgueltig, fertig: () => { if (document.body.dataset.bereich === "aufgaben") zeichne(); },
    zurueck: async (ids) => { for (const id of ids) { if (await agWiederherstellen(id)) agKorbStand.gewaehlt.delete(id); } zeichne(); } });
}

/* ---------- Papierkorb ---------- */
async function agInKorb(id) {
  const res = await supa.from("schueler_aufgaben").update({ geloescht_am: new Date().toISOString() }).eq("id", id).select("*");
  if (res.error || !res.data || !res.data.length) { toast("Nicht gelöscht: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
  S.aufgaben = S.aufgaben.filter((x) => x.id !== id);
  S.aufgabenKorb = [res.data[0], ...(S.aufgabenKorb || []).filter((x) => x.id !== id)];
  return true;
}
async function agWiederherstellen(id) {
  const res = await supa.from("schueler_aufgaben").update({ geloescht_am: null }).eq("id", id).select("*");
  if (res.error || !res.data || !res.data.length) { toast("Nicht wiederhergestellt: " + (res.error ? dbFehlerText(res.error) : "keine Berechtigung"), true); return false; }
  S.aufgabenKorb = (S.aufgabenKorb || []).filter((x) => x.id !== id);
  S.aufgaben = [res.data[0], ...S.aufgaben.filter((x) => x.id !== id)];
  toast("Aufgabe ist wieder da");
  return true;
}

/* ---------- Aufgabe aus einer Frist ---------- */
function agFristOffen(schluessel) { return S.aufgaben.find((a) => a.frist_schluessel === schluessel && !a.erledigt_am) || (S.aufgabenKorb || []).find((a) => a.frist_schluessel === schluessel && !a.erledigt_am); } // auch im Papierkorb: sonst nach Wiederherstellen doppelt
// wer: "schueler" | "fahrlehrer" (dann ist die Person die Zuständige); Knopf oder Link zur schon angelegten Aufgabe
function agFristKnopf(art, wer, id, datum, was) {
  if (!agAn()) return "";
  const schluessel = [art, id, datum || ""].join(":");
  if (agFristOffen(schluessel)) return `<a class="knopf klein" href="#aufgaben?f=alle" data-agfristda="${esc(schluessel)}">Aufgabe offen</a>`;
  return `<button type="button" class="knopf klein" data-agfrist="${esc(schluessel)}" data-agwer="${esc(wer)}" data-agid="${esc(id)}" data-agdatum="${esc(datum || "")}" data-agwas="${esc(was)}" title="Aufgabe aus dieser Frist anlegen">Als Aufgabe</button>`;
}
// Zeile der Schüler-Tabelle (ein Schüler, mehrere Fristen): die dringendste wird die Aufgabe
function agFristAusZeile(x) {
  const { s, r, t, a, tf, u } = x;
  const liste = [
    r.stufe === "gesperrt" && ["reaktivierung", r.faellig, "Reaktivierung überfällig"],
    tf.stufe === "abgelaufen" && ["behoerde", tf.ablauf, "Theorie-Frist der Behörde überschritten"],
    a.stufe === "abgelaufen" && ["antrag", a.ablauf, "Führerscheinantrag abgelaufen"],
    u.stufe === "abgelaufen" && ["umschreiber", u.bis, "Ausländischer Führerschein gilt nicht mehr"],
    t.stufe === "abgelaufen" && ["theorie", t.ablauf, "Theorie abgelaufen"],
    r.stufe === "pruefen_faellig" && ["reaktivierung", r.faellig, "Reaktivierung prüfen"],
    r.stufe === "bald" && ["reaktivierung", r.faellig, "Reaktivierung wird fällig"],
    tf.stufe === "bald" && ["behoerde", tf.ablauf, "Theorie-Frist der Behörde läuft ab"],
    a.stufe === "bald" && ["antrag", a.ablauf, "Führerscheinantrag läuft ab"],
    u.stufe === "bald" && ["umschreiber", u.bis, "Ausländischer Führerschein läuft aus"],
    t.stufe === "bald" && ["theorie", t.ablauf, "Theorie läuft ab"],
  ].filter(Boolean);
  if (!liste.length) return "";
  const [art, datum, was] = liste[0];
  return agFristKnopf(art, "schueler", s.id, datum ? String(datum).slice(0, 10) : "", was);
}
function agBindeFristen(ziel) {
  ziel.querySelectorAll("[data-agfrist]").forEach((b) => b.addEventListener("click", () => {
    const d = b.dataset, fahrlehrer = d.agwer === "fahrlehrer", h = KR.todayISO();
    const name = fahrlehrer ? lehrerName(d.agid) : schuelerName(d.agid);
    aufgabeDialog({
      text: `${d.agwas}: ${name}`.slice(0, 500),
      schueler_id: fahrlehrer ? null : d.agid,
      fuer_profil_id: fahrlehrer ? d.agid : null,
      faellig_am: d.agdatum && d.agdatum > h ? d.agdatum : h, // schon vorbei: heute erledigen
      frist_schluessel: d.agfrist,
    });
  }));
}
