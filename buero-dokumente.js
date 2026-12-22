/* Kompass Büro – Dokumente am Schüler (R2 T4, 21.12.2026)
   In der Schüler-Akte (#akte?id=…&reiter=dokumente): Sehtest, Erste Hilfe, Ausweis, Vertrag und Sonstiges als Datei hochladen,
   ansehen, herunterladen, umbenennen / Art ändern, in den Papierkorb legen, wiederherstellen und (nur Leitung/Super-Admin) endgültig löschen.
   - Dateien liegen im privaten Supabase-Bucket „schueler-dokumente“, Pfad <fahrschule_id>/<schueler_id>/<uuid>.<endung>.
   - Ansehen und Herunterladen nur über eine signierte Adresse, die nach 60 Sekunden abläuft. Es gibt keinen öffentlichen Link.
   - Tabelle public.schueler_dokumente (supabase/migrations/20261221_r2_t4_01_dokumente.sql). Fehlt sie noch: Hinweis „Datenbank noch nicht bereit“.
   - Größe (10 MB) und Typ (PDF, JPG, PNG, HEIC, WebP) werden schon im Browser geprüft; die Datenbank prüft sie noch einmal.
   - Datenschutz: Dateinamen und Schülernamen kommen in keine Konsole und kein Protokoll.
   - Die Seite zeichnet sich bei Aktionen nur im Bereich #dokInhalt neu (kein zeichne()), damit nichts während eines Uploads verloren geht. */
"use strict";
const DOK_BUCKET = "schueler-dokumente";
const DOK_MAX = 10 * 1024 * 1024;
const DOK_ARTEN = [["sehtest", "Sehtest"], ["erste_hilfe", "Erste Hilfe"], ["ausweis", "Ausweis"], ["vertrag", "Vertrag"], ["sonstiges", "Sonstiges"]];
const DOK_TYPEN = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic", "image/heif": "heif", "image/webp": "webp" };
const DOK_ENDUNG = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", heic: "image/heic", heif: "image/heif", webp: "image/webp" };
const DOK_TYP_NAME = { "application/pdf": "PDF", "image/jpeg": "JPG", "image/png": "PNG", "image/heic": "HEIC", "image/heif": "HEIF", "image/webp": "WebP" };
const DOK_LAEUFT = {}; // Schüler-ID → Upload läuft gerade
const DOK_ART_MERK = {}; // zuletzt gewählte Art je Schüler (bleibt beim Neuaufbau)
const DOK = {}; // je Schüler: { fs, liste, am, fehlt, fehler }

// Für buero.js (akteEntwurfOffen): Dateien gewählt oder Upload läuft → die Akte wird nicht neu aufgebaut
function dokEntwurfOffen(ziel) {
  const f = ziel.querySelector("#dokDatei"), k = ziel.querySelector("#dokInhalt");
  return !!((f && f.files && f.files.length) || (k && DOK_LAEUFT[k.dataset.sid]));
}
// ein einziger Lauscher: „⋯“-Menüs schließen bei Klick daneben
if (!window.__dokMenueZu) { window.__dokMenueZu = true; document.addEventListener("click", (e) => document.querySelectorAll("#dokInhalt details.dok-mehr[open]").forEach((m) => { if (!m.contains(e.target)) m.open = false; })); }
function dokDarf() { return !!(S.profil && ["buero", "fahrschule_admin", "super_admin"].includes(S.profil.rolle)); }
function dokLeitung() { return !!(S.profil && ["fahrschule_admin", "super_admin"].includes(S.profil.rolle)); }
function dokArtName(a) { const x = DOK_ARTEN.find((y) => y[0] === a); return x ? x[1] : "Sonstiges"; }
function dokGroesseText(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + " Byte";
  if (n < 1024 * 1024) return Math.round(n / 1024).toLocaleString("de-DE") + " KB";
  return (n / 1024 / 1024).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " MB";
}
function dokFehltTabelle(err) { const m = String((err && (err.message || err.code)) || ""); return /schueler_dokumente/.test(m) && /does not exist|schema cache|Could not find|42P01/i.test(m); }
function dokFehlerText(err) {
  const m = String((err && err.message) || "");
  if (dokFehltTabelle(err)) return "Datenbank noch nicht bereit (Dokumente). Bitte später noch einmal versuchen.";
  if (/Bucket not found|bucket.*not found/i.test(m)) return "Der Speicher für Dokumente ist noch nicht bereit. Bitte später noch einmal versuchen.";
  if (/exceeded the maximum allowed size|Payload too large|too large/i.test(m)) return "Die Datei ist zu groß (höchstens 10 MB).";
  if (/mime type .* is not supported|not supported/i.test(m)) return "Dieser Dateityp ist nicht erlaubt (nur PDF, JPG, PNG, HEIC, WebP).";
  if (/row-level security|not authorized|Unauthorized|permission denied/i.test(m)) return "Dafür fehlt dir die Berechtigung.";
  return typeof dbFehlerText === "function" ? dbFehlerText(err) : m;
}
// Typ der Datei: erst der Browser, sonst die Endung (HEIC kommt oft ohne Typ). null = nicht erlaubt
function dokTyp(f) {
  const t = String(f.type || "").toLowerCase();
  if (DOK_TYPEN[t]) return t;
  const m = /\.([a-z0-9]+)$/i.exec(f.name || "");
  return m && DOK_ENDUNG[m[1].toLowerCase()] ? DOK_ENDUNG[m[1].toLowerCase()] : null;
}
// Grenzen im Browser: null = in Ordnung, sonst ein einfacher Satz
function dokPruefe(f) {
  if (!f || !f.size) return "Die Datei „" + (f && f.name || "") + "“ ist leer.";
  if (f.size > DOK_MAX) return "Die Datei „" + f.name + "“ ist zu groß (" + dokGroesseText(f.size) + "). Erlaubt sind höchstens 10 MB.";
  if (!dokTyp(f)) return "Die Datei „" + f.name + "“ hat einen Typ, der nicht erlaubt ist. Erlaubt sind PDF, JPG, PNG, HEIC und WebP.";
  return null;
}
function dokName(n) { return String(n || "Dokument").replace(/[\u0000-\u001f\u007f/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) || "Dokument"; }
function dokUuid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  const h = [...Array(16)].map(() => Math.floor(Math.random() * 256));
  h[6] = (h[6] & 15) | 64; h[8] = (h[8] & 63) | 128;
  const x = h.map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

/* ---------- Laden ---------- */
async function dokLaden(sid, erzwingen) {
  if (!dokDarf() || !S.fsId) return DOK[sid] || null;
  const alt = DOK[sid];
  if (!erzwingen && alt && alt.fs === S.fsId && !alt.fehler && Date.now() - alt.am < 60000) return alt;
  const fs = S.fsId;
  const res = await alleSeiten(() => supa.from("schueler_dokumente").select("*").eq("fahrschule_id", fs).eq("schueler_id", sid).order("erstellt_am", { ascending: false }).order("id"));
  if (S.fsId !== fs) return null; // inzwischen andere Fahrschule (Super-Admin)
  if (res.error) {
    DOK[sid] = dokFehltTabelle(res.error) ? { fs, liste: [], am: Date.now(), fehlt: true } : { fs, liste: alt && alt.fs === fs ? alt.liste : [], am: Date.now(), fehler: dokFehlerText(res.error) };
    return DOK[sid];
  }
  DOK[sid] = { fs, liste: res.data || [], am: Date.now() };
  return DOK[sid];
}

/* ---------- Anzeige ---------- */
const DOK_PFLICHT = [["sehtest", "Sehtest"], ["erste_hilfe", "Erste Hilfe"], ["ausweis", "Ausweis"]];
function dokZeileHTML(d, korb) {
  const von = d.erstellt_von ? lehrerName(d.erstellt_von) : "Online-Anmeldung";
  const wann = d.erstellt_am ? datumDE(String(d.erstellt_am).slice(0, 10)) : "";
  const info = [DOK_TYP_NAME[d.mime] || "", dokGroesseText(d.groesse), wann, von].filter(Boolean).join(" · ");
  const knoepfe = korb
    ? `<button type="button" class="knopf klein" data-dok-zurueck="${esc(d.id)}">Wiederherstellen</button>${dokLeitung() ? `<button type="button" class="knopf klein gefahr" data-dok-endgueltig="${esc(d.id)}">Endgültig löschen</button>` : ""}`
    : `<button type="button" class="knopf klein haupt" data-dok-ansehen="${esc(d.id)}">Ansehen</button>
       <details class="dok-mehr"><summary class="knopf klein" aria-label="Weitere Aktionen für dieses Dokument" title="Weitere Aktionen">⋯</summary><div class="dok-menue">
         <button type="button" class="knopf klein" data-dok-laden="${esc(d.id)}">Herunterladen</button><button type="button" class="knopf klein" data-dok-name="${esc(d.id)}">Umbenennen</button><button type="button" class="knopf klein" data-dok-korb="${esc(d.id)}">In den Papierkorb</button></div></details>`;
  return `<li class="dok-zeile${korb ? " dok-im-korb" : ""}" data-dok="${esc(d.id)}">${korb ? pkKasten(d.id, d.dateiname, dokGewaehlt(d.schueler_id)) : ""}
      <div class="dok-info"><div class="dok-kopf"><span class="marke-pill">${esc(dokArtName(d.art))}</span><strong class="dok-name">${esc(d.dateiname)}</strong></div><div class="leise klein dok-meta">${esc(info)}${korb ? "<br>" + esc(pkRestText(d.geloescht_am)) : ""}</div></div>
      <div class="dok-knoepfe">${knoepfe}</div></li>`;
}
// Pflichtnachweise: Status zuerst (Farbe UND Text), fehlende mit „Hochladen“
function dokStatusHTML(aktiv) {
  const n = (k) => aktiv.filter((d) => d.art === k).length;
  const fehlen = DOK_PFLICHT.filter(([k]) => !n(k));
  const kopf = fehlen.length ? `<p class="dok-status-text"><span class="status-punkt gelb" aria-hidden="true"></span>${fehlen.length === 1 ? "1 Nachweis fehlt" : fehlen.length + " Nachweise fehlen"}: ${esc(fehlen.map((f) => f[1]).join(", "))}</p>`
    : `<p class="dok-status-text"><span class="status-punkt gruen" aria-hidden="true"></span>Alle Nachweise sind abgelegt</p>`;
  const zeile = ([k, t], pflicht) => {
    const z = n(k);
    return `<li class="dok-pf${z ? " da" : " fehlt"}${pflicht ? "" : " optional"}" data-dok-pf="${k}"><span class="dok-pf-name">${esc(t)}${pflicht ? "" : ' <span class="leise klein">(freiwillig)</span>'}</span>
      <span class="dok-pf-stand">${z ? `<span class="dok-haken" aria-hidden="true">✓</span> ${z === 1 ? "abgelegt" : z + " Dateien"}` : "fehlt"}</span>
      ${z ? "" : `<button type="button" class="knopf klein" data-dok-hoch="${k}" aria-label="${esc(t)} hochladen">Hochladen</button>`}</li>`;
  };
  return `<section class="karte akte-karte dok-stand" aria-label="Nachweise">${kopf}<ul class="dok-pfliste">${DOK_PFLICHT.map((a) => zeile(a, true)).join("")}${zeile(["vertrag", "Vertrag"], false)}</ul></section>`;
}
function dokInhaltHTML(sid) {
  const c = DOK[sid];
  if (!c || c.fs !== S.fsId) return `<p class="leer">Dokumente werden geladen …</p>`;
  if (c.fehlt) return `<div class="karte"><p class="leer">Datenbank noch nicht bereit (Dokumente). Sobald sie eingespielt ist, kannst du hier Dateien ablegen.</p></div>`;
  const aktiv = c.liste.filter((d) => !d.geloescht_am), korb = c.liste.filter((d) => d.geloescht_am);
  const fehler = c.fehler ? `<p class="fl-warnung" role="alert">Dokumente gerade nicht abrufbar: ${esc(c.fehler)} <button type="button" class="knopf klein" data-dok-nochmal>Erneut laden</button></p>` : "";
  return `${fehler}${dokStatusHTML(aktiv)}
    <section class="karte akte-karte dok-karte"><div class="karte-kopf"><h3>Abgelegte Dokumente</h3><span class="leise klein">${aktiv.length} ${aktiv.length === 1 ? "Datei" : "Dateien"}</span></div>
      ${aktiv.length ? `<ul class="dok-liste">${aktiv.map((d) => dokZeileHTML(d, false)).join("")}</ul>` : `<p class="leer">Noch keine Dokumente. Oben „Dokument hochladen“ öffnen und eine Datei wählen.</p>`}
    </section>
    <details class="karte akte-karte dok-korb" id="dokKorb"${korb.length && c.korbOffen ? " open" : ""}><summary>Papierkorb (${korb.length})</summary>
      ${korb.length ? `${pkLeisteHTML(dokLeitung())}<ul class="dok-liste">${korb.map((d) => dokZeileHTML(d, true)).join("")}</ul><p class="leise klein">Nach ${PK_TAGE} Tagen wird ein Dokument hier von selbst endgültig gelöscht.${dokLeitung() ? "" : " Früher endgültig löschen darf nur die Leitung."}</p>` : `<p class="leer">Der Papierkorb ist leer.</p>`}
    </details>`;
}
// Reiter „Dokumente“ der Schüler-Akte: Hülle mit Upload-Formular; Inhalt füllt bindeAkteDokumente
function akteDokumente(x) {
  if (!dokDarf()) return `<div class="karte"><p class="leer">Dokumente sehen nur Büro und Leitung.</p></div>`;
  return `<div class="dok-seite">
    <details class="karte akte-karte dok-neu" id="dokUpload"><summary class="knopf haupt dok-auf">Dokument hochladen</summary>
      <form class="dok-form" id="dokForm" novalidate>
        <label class="dok-feld"><span>Art</span><select id="dokArt" class="dok-wahl">${DOK_ARTEN.map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join("")}</select></label>
        <div class="dok-feld dok-datei"><span id="dokDateiLabel">Datei (PDF, JPG, PNG, HEIC, WebP, höchstens 10 MB)</span>
          <div class="dok-dateizeile"><label class="knopf dok-dateiknopf" for="dokDatei">Datei wählen</label><span class="leise dok-dateiname" id="dokDateiName">Keine Datei gewählt</span></div>
          <input type="file" class="dok-versteckt" id="dokDatei" aria-labelledby="dokDateiLabel" multiple accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,.webp,application/pdf,image/jpeg,image/png,image/heic,image/heif,image/webp"></div>
        <button type="submit" class="knopf haupt" id="dokHoch">Hochladen</button>
      </form>
      <p class="leise klein" id="dokStatus" role="status" aria-live="polite"></p>
    </details>
    <div id="dokInhalt" data-sid="${esc(x.id)}">${dokInhaltHTML(x.id)}</div></div>`;
}

/* ---------- Aktionen ---------- */
async function dokUrl(d) {
  const res = await supa.storage.from(DOK_BUCKET).createSignedUrl(d.pfad, 60);
  if (res.error || !res.data || !res.data.signedUrl) throw new Error(res.error ? dokFehlerText(res.error) : "Die Datei konnte nicht geöffnet werden.");
  return res.data.signedUrl;
}
async function dokAnsehen(d) {
  const w = window.open("about:blank", "_blank"); // sofort öffnen (Klick zählt), die Adresse folgt
  if (w) { try { w.opener = null; } catch (e) { /* egal */ } }
  try {
    const url = await dokUrl(d);
    if (w) w.location.href = url;
    else toast("Der Browser hat das neue Fenster blockiert. Bitte „Herunterladen“ nehmen.", true);
  } catch (e) { if (w) w.close(); toast(dokFehlerText(e), true); }
}
async function dokHerunterladen(d) {
  // Als Blob laden und mit dem echten Dateinamen speichern (bei fremder Adresse ignoriert der Browser das download-Attribut)
  try {
    const res = await supa.storage.from(DOK_BUCKET).download(d.pfad);
    if (res.error || !res.data) throw new Error(res.error ? dokFehlerText(res.error) : "Die Datei konnte nicht heruntergeladen werden.");
    const url = URL.createObjectURL(res.data);
    const a = document.createElement("a");
    a.href = url; a.download = d.dateiname; a.rel = "noopener"; a.style.display = "none";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000); // nicht zu früh: der Browser liest die Datei erst nach dem Klick
  } catch (e) { toast(dokFehlerText(e), true); }
}
async function dokHochladen(x, art, dateien, status) {
  const sid = x.id, fs = S.fsId;
  const fehler = [];
  let geschafft = 0;
  const liste = [...dateien];
  for (let i = 0; i < liste.length; i++) {
    const f = liste[i];
    const problem = dokPruefe(f);
    if (problem) { fehler.push(problem); continue; }
    if (status) status.textContent = `Lade ${i + 1} von ${liste.length} hoch …`;
    const mime = dokTyp(f), id = dokUuid(), pfad = `${fs}/${sid}/${id}.${DOK_TYPEN[mime]}`;
    const up = await supa.storage.from(DOK_BUCKET).upload(pfad, f, { contentType: mime, upsert: false });
    if (up.error) { fehler.push("Die Datei „" + f.name + "“ konnte nicht hochgeladen werden: " + dokFehlerText(up.error)); continue; }
    const ins = await supa.from("schueler_dokumente").insert({ id, fahrschule_id: fs, schueler_id: sid, art, dateiname: dokName(f.name), mime, groesse: f.size, pfad }).select("*");
    if (ins.error || !ins.data || !ins.data[0]) {
      const weg = await supa.storage.from(DOK_BUCKET).remove([pfad]); // keine Datei ohne Eintrag zurücklassen (Büro darf Dateien ohne Eintrag löschen)
      if (weg.error || !weg.data || !weg.data.length) console.warn("[Kompass] Dokument: Datei ohne Eintrag konnte nicht entfernt werden");
      fehler.push("Die Datei „" + f.name + "“ konnte nicht gespeichert werden: " + (ins.error ? dokFehlerText(ins.error) : "keine Antwort"));
      continue;
    }
    const c = DOK[sid] && DOK[sid].fs === fs ? DOK[sid] : (DOK[sid] = { fs, liste: [], am: Date.now() });
    c.liste.unshift(ins.data[0]); c.fehlt = false; geschafft++;
  }
  return { geschafft, fehler };
}
async function dokAendern(sid, id, werte) {
  const res = await supa.from("schueler_dokumente").update(werte).eq("id", id).select("*");
  if (res.error) throw new Error(dokFehlerText(res.error));
  if (!res.data || !res.data.length) throw new Error("Das Dokument konnte nicht geändert werden (keine Berechtigung oder schon weg).");
  const c = DOK[sid], i = c ? c.liste.findIndex((d) => d.id === id) : -1;
  if (i >= 0) c.liste[i] = res.data[0];
  return res.data[0];
}
function dokUmbenennenDialog(x, d, neuZeichnen) {
  const dlg = oeffneDialog("Dokument umbenennen", `<div class="formular"><label class="voll"><span>Name</span><input id="dokNeuName" type="text" maxlength="200" value="${esc(d.dateiname)}"></label>
    <label class="voll"><span>Art</span><select id="dokNeuArt">${DOK_ARTEN.map(([k, t]) => `<option value="${k}"${k === d.art ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label></div>`, async () => {
    let name = dokName(dlg.querySelector("#dokNeuName").value);
    const endung = /\.[A-Za-z0-9]{1,5}$/, alt = endung.exec(d.dateiname);
    if (alt && !endung.test(name)) name += alt[0]; // ohne Endung getippt: die alte bleibt, damit die Datei sich öffnen lässt
    const art = dlg.querySelector("#dokNeuArt").value;
    if (!dlg.querySelector("#dokNeuName").value.trim()) { toast("Bitte einen Namen eingeben.", true); return false; }
    if (name === d.dateiname && art === d.art) return true;
    try { await dokAendern(x.id, d.id, { dateiname: name, art }); toast("Gespeichert."); neuZeichnen(); } catch (e) { toast(e.message, true); return false; }
  }, "Speichern");
}
async function dokInKorb(x, d, neuZeichnen) {
  try { await dokAendern(x.id, d.id, { geloescht_am: new Date().toISOString() }); } catch (e) { toast(e.message, true); return; }
  if (DOK[x.id]) DOK[x.id].korbOffen = false;
  neuZeichnen();
  toastUndo("Dokument liegt im Papierkorb.", async () => { await dokAendern(x.id, d.id, { geloescht_am: null }); neuZeichnen(); toast("Wieder da."); });
}
async function dokWiederherstellen(x, d, neuZeichnen) {
  try { await dokAendern(x.id, d.id, { geloescht_am: null }); toast("Dokument ist wieder da."); neuZeichnen(); } catch (e) { toast(e.message, true); }
}
// Endgültig: erst die Zeile (Papierkorb-Regel der Datenbank), dann die Datei. So kann ein zweiter Büro-PC, der gerade wiederherstellt, nie ein
// Dokument ohne Datei zurückbekommen. Scheitert das Löschen der Datei danach, sagt die Seite es offen.
const DOK_WAHL = {}; // markierte Dokumente im Papierkorb je Schüler
function dokGewaehlt(sid) { return DOK_WAHL[sid] || (DOK_WAHL[sid] = new Set()); }
function dokNameVon(sid, id) { const d = ((DOK[sid] && DOK[sid].liste) || []).find((y) => y.id === id); return d ? `„${d.dateiname}“` : ""; }
async function dokVieleZurueck(x, ids, neuZeichnen) {
  let n = 0, fehler = "";
  for (const id of ids) { try { await dokAendern(x.id, id, { geloescht_am: null }); n++; } catch (e) { fehler = e.message; } }
  neuZeichnen();
  if (fehler) toast(`${n} wieder da, ${ids.length - n} nicht: ${fehler}`, true); else toast(n === 1 ? "Dokument ist wieder da." : `${n} Dokumente sind wieder da.`);
}
async function dokVieleWeg(x, ids, neuZeichnen, leeren) {
  if (!dokLeitung()) { toast("Endgültig löschen darf nur die Leitung.", true); return; }
  if (!ids.length || !(await pkFrageWeg(ids.length, ["Dokument", "Dokumente"], leeren, dokNameVon(x.id, ids[0])))) return;
  try {
    const del = await supa.from("schueler_dokumente").delete().in("id", ids).not("geloescht_am", "is", null).select("id,pfad");
    if (del.error) throw new Error(dokFehlerText(del.error));
    const weg = del.data || [], raus = new Set(weg.map((z) => z.id));
    const c = DOK[x.id]; if (c) { c.liste = c.liste.filter((y) => !raus.has(y.id)); c.korbOffen = true; }
    // Dateien gleich mitlöschen; was hier scheitert, holt der Server stündlich nach (Merkliste sd_datei_muell)
    if (weg.length) { try { await supa.storage.from(DOK_BUCKET).remove(weg.map((z) => z.pfad)); } catch (e) { /* Server holt es nach */ } }
    if (weg.length < ids.length) { await dokLaden(x.id, true); if (DOK[x.id]) DOK[x.id].korbOffen = true; neuZeichnen(); toast(`${weg.length} endgültig gelöscht, ${ids.length - weg.length} nicht (inzwischen geändert).`, true); return; }
    neuZeichnen(); toast(weg.length === 1 ? "Dokument endgültig gelöscht." : `${weg.length} Dokumente endgültig gelöscht.`);
  } catch (e) { toast(e.message, true); }
}
async function dokEndgueltig(x, d, neuZeichnen) {
  if (!dokLeitung()) { toast("Endgültig löschen darf nur die Leitung.", true); return; }
  const ja = await bestaetige("Dokument endgültig löschen?", `„${d.dateiname}“ wird jetzt für immer gelöscht, die Datei und der Eintrag. Das lässt sich nicht rückgängig machen.`, "Ja, endgültig löschen", "Nein, behalten", true);
  if (!ja) return;
  try {
    const del = await supa.from("schueler_dokumente").delete().eq("id", d.id).select("id");
    if (del.error) throw new Error(dokFehlerText(del.error));
    if (!del.data || !del.data.length) throw new Error("Der Eintrag konnte nicht gelöscht werden (keine Berechtigung, nicht mehr im Papierkorb, oder schon weg).");
    const c = DOK[x.id]; if (c) { c.liste = c.liste.filter((y) => y.id !== d.id); c.korbOffen = true; }
    neuZeichnen();
    const rm = await supa.storage.from(DOK_BUCKET).remove([d.pfad]);
    if (rm.error || !rm.data || !rm.data.length) { toast("Der Eintrag ist gelöscht. Die Datei löscht der Server innerhalb der nächsten Stunde."); return; }
    toast("Dokument endgültig gelöscht.");
  } catch (e) { toast(e.message, true); }
}

/* ---------- Einhängen in die Akte ---------- */
function bindeAkteDokumente(ziel, x) {
  const kasten = ziel.querySelector("#dokInhalt"), form = ziel.querySelector("#dokForm");
  if (!kasten || !form) return;
  const sid = x.id;
  const neuZeichnen = () => { const k = document.querySelector("#dokInhalt"); if (k && k.dataset.sid === sid) { const offen = k.querySelector("#dokKorb"); if (offen && DOK[sid]) DOK[sid].korbOffen = offen.open; k.innerHTML = dokInhaltHTML(sid); korbLeiste(k); } };
  const korbLeiste = (k) => pkLeisteBinden(k, { gewaehlt: dokGewaehlt(sid), zurueckGeht: () => true, zurueck: (ids) => dokVieleZurueck(x, ids, neuZeichnen), weg: (ids, leeren) => dokVieleWeg(x, ids, neuZeichnen, leeren), fertig: neuZeichnen });
  korbLeiste(kasten);
  const finde = (id) => ((DOK[sid] && DOK[sid].liste) || []).find((d) => d.id === id);
  const laden = (erz) => dokLaden(sid, erz).then(() => { if (document.body.dataset.bereich === "akte" && kasten.isConnected) neuZeichnen(); });
  laden(false);
  const up = ziel.querySelector("#dokUpload"); if (up && window.innerWidth >= 900) up.open = true; // am PC gleich offen, am Handy erst nach Tipp
  const tab = ziel.querySelector('.akte-tabs [aria-current="page"]'); if (tab && tab.scrollIntoView) tab.scrollIntoView({ block: "nearest", inline: "center" });
  ziel.querySelector("#dokDatei").addEventListener("change", (e) => { const f = e.target.files; ziel.querySelector("#dokDateiName").textContent = !f || !f.length ? "Keine Datei gewählt" : f.length === 1 ? f[0].name : f.length + " Dateien gewählt"; });
  kasten.addEventListener("toggle", (e) => { if (e.target.id === "dokKorb" && DOK[sid]) DOK[sid].korbOffen = e.target.open; }, true);
  kasten.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = (a) => finde(b.dataset[a]);
    if (b.hasAttribute("data-dok-nochmal")) { laden(true); return; }
    if (b.dataset.dokHoch) { const up = ziel.querySelector("#dokUpload"); up.open = true; ziel.querySelector("#dokArt").value = b.dataset.dokHoch; up.scrollIntoView({ block: "nearest" }); ziel.querySelector("#dokDatei").focus(); return; }
    const mehr = b.closest("details.dok-mehr"); if (mehr) mehr.open = false;
    if (b.dataset.dokAnsehen) { const z = d("dokAnsehen"); if (z) dokAnsehen(z); }
    else if (b.dataset.dokLaden) { const z = d("dokLaden"); if (z) dokHerunterladen(z); }
    else if (b.dataset.dokName) { const z = d("dokName"); if (z) dokUmbenennenDialog(x, z, neuZeichnen); }
    else if (b.dataset.dokKorb) { const z = d("dokKorb"); if (z) dokInKorb(x, z, neuZeichnen); }
    else if (b.dataset.dokZurueck) { const z = d("dokZurueck"); if (z) dokWiederherstellen(x, z, neuZeichnen); }
    else if (b.dataset.dokEndgueltig) { const z = d("dokEndgueltig"); if (z) dokEndgueltig(x, z, neuZeichnen); }
  });
  const status = ziel.querySelector("#dokStatus"), knopf = ziel.querySelector("#dokHoch"), feld = ziel.querySelector("#dokDatei"), artFeld = ziel.querySelector("#dokArt");
  if (DOK_ART_MERK[sid]) artFeld.value = DOK_ART_MERK[sid];
  artFeld.addEventListener("change", () => { DOK_ART_MERK[sid] = artFeld.value; });
  if (DOK_LAEUFT[sid]) { knopf.disabled = true; status.textContent = "Der Upload läuft noch …"; } // Reiter gewechselt und zurück: Formular gesperrt, bis er fertig ist
  // aktuelle Elemente suchen (die Seite kann sich währenddessen neu aufgebaut haben)
  const jetzt = (idn) => { const k = document.querySelector("#dokInhalt"); return k && k.dataset.sid === sid ? document.querySelector(idn) : null; };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (DOK_LAEUFT[sid]) return;
    if (!feld.files || !feld.files.length) { status.textContent = "Bitte zuerst eine Datei auswählen."; toast("Bitte zuerst eine Datei auswählen.", true); return; }
    const dateien = [...feld.files], art = artFeld.value;
    DOK_LAEUFT[sid] = true; knopf.disabled = true; status.textContent = "";
    const st = () => jetzt("#dokStatus") || { textContent: "" };
    try {
      if (!DOK[sid] || DOK[sid].fehlt || DOK[sid].fs !== S.fsId) await dokLaden(sid, true);
      if (DOK[sid] && DOK[sid].fehlt) { st().textContent = "Datenbank noch nicht bereit (Dokumente)."; toast("Datenbank noch nicht bereit (Dokumente).", true); return; }
      const r = await dokHochladen(x, art, dateien, { set textContent(t) { st().textContent = t; } });
      const f2 = jetzt("#dokDatei");
      if (r.geschafft && f2) { f2.value = ""; const n = jetzt("#dokDateiName"); if (n) n.textContent = "Keine Datei gewählt"; }
      const satz = r.geschafft ? (r.geschafft === 1 ? "1 Dokument gespeichert" : r.geschafft + " Dokumente gespeichert") : "";
      if (r.fehler.length) {
        const text = (satz ? satz + ", " + r.fehler.length + " nicht: " : "") + r.fehler.join(" ");
        st().textContent = text; toast(text, true);
      } else { st().textContent = ""; if (satz) toast(satz.replace("gespeichert", "gespeichert") + "."); }
      neuZeichnen();
    } catch (err) { st().textContent = dokFehlerText(err); toast(dokFehlerText(err), true); }
    finally { DOK_LAEUFT[sid] = false; const k2 = jetzt("#dokHoch"); if (k2) k2.disabled = false; }
  });
}
