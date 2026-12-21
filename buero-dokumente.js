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
const DOK = {}; // je Schüler: { fs, liste, am, fehlt, fehler }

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
function dokZeileHTML(d, korb) {
  const von = d.erstellt_von ? lehrerName(d.erstellt_von) : "automatisch (Online-Anmeldung)";
  const wann = d.erstellt_am ? datumDE(String(d.erstellt_am).slice(0, 10)) : "";
  const info = [DOK_TYP_NAME[d.mime] || "", dokGroesseText(d.groesse), wann && "hochgeladen " + wann, "von " + von].filter(Boolean).join(" · ");
  const knoepfe = korb
    ? `<button type="button" class="knopf klein" data-dok-zurueck="${esc(d.id)}">Wiederherstellen</button>${dokLeitung() ? `<button type="button" class="knopf klein gefahr" data-dok-endgueltig="${esc(d.id)}">Endgültig löschen</button>` : ""}`
    : `<button type="button" class="knopf klein" data-dok-ansehen="${esc(d.id)}">Ansehen</button><button type="button" class="knopf klein" data-dok-laden="${esc(d.id)}">Herunterladen</button><button type="button" class="knopf klein" data-dok-name="${esc(d.id)}">Umbenennen</button><button type="button" class="knopf klein" data-dok-korb="${esc(d.id)}">In den Papierkorb</button>`;
  return `<li class="dok-zeile${korb ? " dok-im-korb" : ""}" data-dok="${esc(d.id)}">
      <div class="dok-info"><div class="dok-kopf"><span class="marke-pill">${esc(dokArtName(d.art))}</span><strong class="dok-name">${esc(d.dateiname)}</strong></div><div class="leise klein dok-meta">${esc(info)}</div></div>
      <div class="dok-knoepfe">${knoepfe}</div></li>`;
}
function dokKacheln(aktiv) {
  if (typeof bdKachel !== "function") return "";
  const kachel = ([k, t]) => {
    const n = aktiv.filter((d) => d.art === k).length;
    return bdKachel({ id: "dok-" + k, name: t, wert: n ? (n === 1 ? "1 Datei" : n + " Dateien") : "fehlt", hinweis: n ? t + ": " + n + " Datei(en) abgelegt" : t + ": noch nichts abgelegt" });
  };
  return bdKachelReihe(DOK_ARTEN.filter((a) => a[0] !== "sonstiges").map(kachel).join(""));
}
function dokInhaltHTML(sid) {
  const c = DOK[sid];
  if (!c || c.fs !== S.fsId) return `<p class="leer">Dokumente werden geladen …</p>`;
  if (c.fehlt) return `<div class="karte"><p class="leer">Datenbank noch nicht bereit (Dokumente). Sobald sie eingespielt ist, kannst du hier Dateien ablegen.</p></div>`;
  const aktiv = c.liste.filter((d) => !d.geloescht_am), korb = c.liste.filter((d) => d.geloescht_am);
  const fehler = c.fehler ? `<p class="fl-warnung" role="alert">Dokumente gerade nicht abrufbar: ${esc(c.fehler)} <button type="button" class="knopf klein" data-dok-nochmal>Erneut laden</button></p>` : "";
  return `${fehler}${dokKacheln(aktiv)}
    <section class="karte akte-karte dok-karte"><div class="karte-kopf"><h3>Abgelegte Dokumente</h3><span class="leise klein">${aktiv.length} ${aktiv.length === 1 ? "Datei" : "Dateien"}</span></div>
      ${aktiv.length ? `<ul class="dok-liste">${aktiv.map((d) => dokZeileHTML(d, false)).join("")}</ul>` : `<p class="leer">Noch keine Dokumente. Oben eine Datei auswählen und „Hochladen“ tippen.</p>`}
    </section>
    <details class="karte akte-karte dok-korb" id="dokKorb"${korb.length && c.korbOffen ? " open" : ""}><summary>Papierkorb (${korb.length})</summary>
      ${korb.length ? `<ul class="dok-liste">${korb.map((d) => dokZeileHTML(d, true)).join("")}</ul><p class="leise klein">${dokLeitung() ? "Aus dem Papierkorb kannst du Dokumente wiederherstellen oder endgültig löschen. Endgültig gelöscht ist nicht rückgängig zu machen." : "Aus dem Papierkorb kannst du Dokumente wiederherstellen. Endgültig löschen darf nur die Leitung."}</p>` : `<p class="leer">Der Papierkorb ist leer.</p>`}
    </details>`;
}
// Reiter „Dokumente“ der Schüler-Akte: Hülle mit Upload-Formular; Inhalt füllt bindeAkteDokumente
function akteDokumente(x) {
  if (!dokDarf()) return `<div class="karte"><p class="leer">Dokumente sehen nur Büro und Leitung.</p></div>`;
  return `<div class="dok-seite">
    <section class="karte akte-karte dok-neu"><div class="karte-kopf"><h3>Dokument hochladen</h3></div>
      <form class="dok-form" id="dokForm" novalidate>
        <label class="dok-feld"><span>Art</span><select id="dokArt">${DOK_ARTEN.map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join("")}</select></label>
        <label class="dok-feld dok-datei"><span>Datei (PDF, JPG, PNG, HEIC, WebP, höchstens 10 MB)</span><input type="file" id="dokDatei" multiple accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,.webp,application/pdf,image/jpeg,image/png,image/heic,image/heif,image/webp"></label>
        <button type="submit" class="knopf haupt" id="dokHoch">Hochladen</button>
      </form>
      <p class="leise klein" id="dokStatus" role="status" aria-live="polite"></p>
    </section>
    <div id="dokInhalt" data-sid="${esc(x.id)}">${dokInhaltHTML(x.id)}</div></div>`;
}

/* ---------- Aktionen ---------- */
async function dokUrl(d, herunterladen) {
  const res = await supa.storage.from(DOK_BUCKET).createSignedUrl(d.pfad, 60, herunterladen ? { download: d.dateiname } : undefined);
  if (res.error || !res.data || !res.data.signedUrl) throw new Error(res.error ? dokFehlerText(res.error) : "Die Datei konnte nicht geöffnet werden.");
  return res.data.signedUrl;
}
async function dokAnsehen(d) {
  const w = window.open("about:blank", "_blank"); // sofort öffnen (Klick zählt), die Adresse folgt
  if (w) { try { w.opener = null; } catch (e) { /* egal */ } }
  try {
    const url = await dokUrl(d, false);
    if (w) w.location.href = url;
    else toast("Der Browser hat das neue Fenster blockiert. Bitte „Herunterladen“ nehmen.", true);
  } catch (e) { if (w) w.close(); toast(dokFehlerText(e), true); }
}
async function dokHerunterladen(d) {
  try {
    const url = await dokUrl(d, true);
    const a = document.createElement("a");
    a.href = url; a.download = d.dateiname; a.rel = "noopener"; a.style.display = "none";
    document.body.appendChild(a); a.click(); a.remove();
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
      await supa.storage.from(DOK_BUCKET).remove([pfad]); // keine Datei ohne Eintrag zurücklassen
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
    const name = dokName(dlg.querySelector("#dokNeuName").value), art = dlg.querySelector("#dokNeuArt").value;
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
// Endgültig: erst die Datei im Speicher, dann die Zeile. Bleibt die Zeile übrig, kann man es erneut versuchen.
async function dokEndgueltig(x, d, neuZeichnen) {
  if (!dokLeitung()) { toast("Endgültig löschen darf nur die Leitung.", true); return; }
  const ja = await bestaetige("Dokument endgültig löschen?", `„${d.dateiname}“ wird jetzt für immer gelöscht, die Datei und der Eintrag. Das lässt sich nicht rückgängig machen.`, "Ja, endgültig löschen", "Nein, behalten", true);
  if (!ja) return;
  try {
    const rm = await supa.storage.from(DOK_BUCKET).remove([d.pfad]);
    if (rm.error) throw new Error(dokFehlerText(rm.error));
    const del = await supa.from("schueler_dokumente").delete().eq("id", d.id).select("id");
    if (del.error) throw new Error(dokFehlerText(del.error));
    if (!del.data || !del.data.length) throw new Error("Der Eintrag konnte nicht gelöscht werden (keine Berechtigung, oder nicht im Papierkorb).");
    const c = DOK[x.id]; if (c) { c.liste = c.liste.filter((y) => y.id !== d.id); c.korbOffen = true; }
    toast("Dokument endgültig gelöscht."); neuZeichnen();
  } catch (e) { toast(e.message, true); }
}

/* ---------- Einhängen in die Akte ---------- */
function bindeAkteDokumente(ziel, x) {
  const kasten = ziel.querySelector("#dokInhalt"), form = ziel.querySelector("#dokForm");
  if (!kasten || !form) return;
  const sid = x.id;
  const neuZeichnen = () => { if (!kasten.isConnected) return; const k = ziel.querySelector("#dokInhalt"); if (k && k.dataset.sid === sid) { const offen = k.querySelector("#dokKorb"); if (offen && DOK[sid]) DOK[sid].korbOffen = offen.open; k.innerHTML = dokInhaltHTML(sid); } };
  const finde = (id) => ((DOK[sid] && DOK[sid].liste) || []).find((d) => d.id === id);
  const laden = (erz) => dokLaden(sid, erz).then(() => { if (document.body.dataset.bereich === "akte" && kasten.isConnected) neuZeichnen(); });
  laden(false);
  kasten.addEventListener("toggle", (e) => { if (e.target.id === "dokKorb" && DOK[sid]) DOK[sid].korbOffen = e.target.open; }, true);
  kasten.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = (a) => finde(b.dataset[a]);
    if (b.hasAttribute("data-dok-nochmal")) { laden(true); return; }
    if (b.dataset.dokAnsehen) { const z = d("dokAnsehen"); if (z) dokAnsehen(z); }
    else if (b.dataset.dokLaden) { const z = d("dokLaden"); if (z) dokHerunterladen(z); }
    else if (b.dataset.dokName) { const z = d("dokName"); if (z) dokUmbenennenDialog(x, z, neuZeichnen); }
    else if (b.dataset.dokKorb) { const z = d("dokKorb"); if (z) dokInKorb(x, z, neuZeichnen); }
    else if (b.dataset.dokZurueck) { const z = d("dokZurueck"); if (z) dokWiederherstellen(x, z, neuZeichnen); }
    else if (b.dataset.dokEndgueltig) { const z = d("dokEndgueltig"); if (z) dokEndgueltig(x, z, neuZeichnen); }
  });
  const status = ziel.querySelector("#dokStatus"), knopf = ziel.querySelector("#dokHoch"), feld = ziel.querySelector("#dokDatei");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (knopf.disabled) return;
    if (!feld.files || !feld.files.length) { status.textContent = "Bitte zuerst eine Datei auswählen."; toast("Bitte zuerst eine Datei auswählen.", true); return; }
    const dateien = [...feld.files];
    knopf.disabled = true; status.textContent = "";
    try {
      if (!DOK[sid] || DOK[sid].fehlt || DOK[sid].fs !== S.fsId) await dokLaden(sid, true);
      if (DOK[sid] && DOK[sid].fehlt) { status.textContent = "Datenbank noch nicht bereit (Dokumente)."; toast("Datenbank noch nicht bereit (Dokumente).", true); return; }
      const r = await dokHochladen(x, ziel.querySelector("#dokArt").value, dateien, status);
      if (r.geschafft) { feld.value = ""; toast(r.geschafft === 1 ? "Dokument gespeichert." : r.geschafft + " Dokumente gespeichert."); }
      status.textContent = r.fehler.join(" ");
      if (r.fehler.length) toast(r.fehler[0], true);
      neuZeichnen();
    } catch (err) { status.textContent = dokFehlerText(err); toast(dokFehlerText(err), true); }
    finally { knopf.disabled = false; }
  });
}
