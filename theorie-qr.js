/* R3/T5 (22.12.2026) · Theorie-Anwesenheit per QR-Code, Seite des Fahrlehrers. Braucht die Migration 20261222_r3_t5_01_theorie_qr.sql;
   ohne sie bleibt alles unsichtbar (_tqDa false). Die öffentliche Seite der Schüler ist anwesenheit.html.
   Namen stehen nie neben dem großen Code (Leinwand), nur in eigenen Blättern auf dem Fahrlehrer-Gerät. Alle Fenster sind normale
   Blätter (openSheet): Zurück-Taste schließt sie wie jedes andere. */
window._tqDa = null; // null = noch nicht geprüft
let _tqPruefung = null, _tqNr = 0, _tqStand = null;
async function tqPruefe(supa) {
  if (window._tqDa === true) return true;
  if (_tqPruefung) return _tqPruefung;
  _tqPruefung = (async () => {
    try {
      const { data, error } = await supa.rpc("theorie_qr_sitzung_aktiv");
      if (!error && data && data.ok) window._tqDa = true;
      else if (!error || error.code === "PGRST202") window._tqDa = false;
    } catch (e) { /* offline: später nochmal */ }
    _tqPruefung = null;
    return window._tqDa === true;
  })();
  return _tqPruefung;
}
const _TQ_FEHLER = { keine_berechtigung: "Keine Berechtigung für die Theorie-Anwesenheit", datum: "Nur für den heutigen Unterricht", lektion: "Bitte 1 bis 4 Lektionen wählen",
  sitzung: "Diese Anwesenheit gibt es nicht mehr", unbekannter_schueler: "Schüler nicht gefunden oder nicht aktiv" };
async function _tqRpc(name, args) {
  const supa = getSupa();
  if (!supa || !navigator.onLine) { toast("Keine Verbindung – QR-Anwesenheit geht nur online"); return null; }
  try {
    const { data, error } = await supa.rpc(name, args);
    if (error || !data) { toast("Das hat nicht geklappt – bitte nochmal"); return null; }
    if (data.fehler) { toast(_TQ_FEHLER[data.fehler] || "Das hat nicht geklappt – bitte nochmal"); return null; }
    return data;
  } catch (e) { toast("Keine Verbindung – bitte nochmal"); return null; }
}
const _tqSeite = () => new URL("anwesenheit.html", location.href.split("#")[0]).href;
const _tqUhr = (iso) => new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const _tqLektText = (l) => (l || []).slice().sort((a, b) => _lektOrd(a) - _lektOrd(b)).map((k) => "Lektion " + k).join(" + ");

/* 1. Start: Lektion(en), Beginn und Zeitfenster */
let _tqLaeuft = false; // Doppeltipp-Sperre für Blätter, die erst den Server fragen
const _tqMerk = (k, ersatz) => { try { return parseInt(localStorage.getItem(k), 10) || ersatz; } catch (e) { return ersatz; } };
const _tqBlattOffen = () => $("#sheet").classList.contains("open");
// Laufende Sitzung nur wiederverwenden, wenn sie genau die Lektionen dieses Termins hat (sonst falsche Lektion im Nachweis)
function tqGleicheLektionen(lauf, termin) {
  if (!Array.isArray(lauf) || !termin || !termin.length) return true;
  const a = lauf.map(String).sort().join(","), b = termin.map(String).sort().join(",");
  return a === b;
}
async function tqStartBlatt({ datum, lektionen, von }) {
  if (datum !== todayISO()) { toast("QR-Code nur für den heutigen Unterricht"); return; }
  if (_tqLaeuft) return; _tqLaeuft = true;
  // Läuft schon eine Anwesenheit, direkt wieder zeigen: nichts neu starten, Zeitfenster bleibt
  const offen = _tqBlattOffen(), unten = $("#sheet").lastElementChild;
  let lauf = null;
  try { const a = await getSupa().rpc("theorie_qr_sitzung_aktiv"); if (a.data && a.data.ok && a.data.sitzung && a.data.datum === datum && tqGleicheLektionen(a.data.lektionen, lektionen)) lauf = a.data.sitzung; }
  catch (e) { /* offline: das Start-Blatt meldet es beim Starten */ }
  finally { _tqLaeuft = false; }
  if (offen && (!_tqBlattOffen() || $("#sheet").lastElementChild !== unten)) return; // inzwischen zu oder ein anderes Blatt
  if (lauf) { tqLive(lauf); return; }
  const jetzt = new Date(), beginn = /^\d{2}:\d{2}/.test(von || "") ? von.slice(0, 5) : pad2(jetzt.getHours()) + ":" + pad2(jetzt.getMinutes());
  const gewaehlt = new Set((lektionen || []).map(String));
  const alle = LEKTIONEN.map((x) => String(x.n)).concat(LKW_LEKTIONEN.map((x) => x.n));
  openSheet(`<div class="sheet-h">QR-Anwesenheit starten</div>
    <div class="ta-lekt-zeile"><span id="tqWahl"></span><button type="button" class="btn btn-ghost" id="tqLektAuf"></button></div>
    <div class="pills ta-lekt sheet-pills" id="tqLekt"${gewaehlt.size ? ' style="display:none;"' : ""}>${alle.map((k) => `<button type="button" class="pill${gewaehlt.has(k) ? " sel" : ""}" data-k="${esc(k)}" title="${esc(lektionTitel(k))}">${esc(k)}</button>`).join("")}</div>
    <div class="field" style="margin-top:8px;"><label>Beginn des Unterrichts</label><input type="time" id="tqBeginn" value="${beginn}"></div>
    <div class="field"><label>Scannen möglich ab (Minuten vor Beginn)</label><input type="number" inputmode="numeric" id="tqVor" min="0" max="120" value="${_tqMerk("tq-vor", 15)}"></div>
    <div class="field"><label>Scannen möglich bis (Minuten nach Beginn)</label><input type="number" inputmode="numeric" id="tqNach" min="1" max="240" value="${_tqMerk("tq-nach", 30)}"></div>
    <div class="btn-row sheet-knoepfe"><button class="btn btn-ghost" id="tqAbbr" style="flex:0;padding:13px 18px;">Abbrechen</button><button class="btn btn-primary" id="tqLos">QR-Code zeigen</button></div>`, { neu: true });
  // neu: die Anwesenheitsliste darunter wäre veraltet und würde beim Speichern die Gescannten wieder austragen
  $("#tqAbbr").addEventListener("click", closeSheet);
  const wahl = () => {
    const zu = $("#tqLekt").style.display === "none";
    $("#tqWahl").textContent = gewaehlt.size ? _tqLektText([...gewaehlt]) : "Lektion wählen";
    $("#tqLektAuf").textContent = zu ? "ändern" : "fertig";
  };
  $("#tqLektAuf").addEventListener("click", () => { const p = $("#tqLekt"); p.style.display = p.style.display === "none" ? "" : "none"; wahl(); });
  wahl();
  document.querySelectorAll("#tqLekt .pill").forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.k;
    if (gewaehlt.has(k)) gewaehlt.delete(k); else { if (gewaehlt.size >= 4) { toast("Höchstens 4 Lektionen je Abend"); return; } gewaehlt.add(k); }
    b.classList.toggle("sel", gewaehlt.has(k)); wahl();
  }));
  $("#tqLos").addEventListener("click", async () => {
    const zeit = $("#tqBeginn").value;
    if (!gewaehlt.size) { toast("Bitte die Lektion(en) wählen"); return; }
    if (!zeit) { toast("Bitte den Beginn eintragen"); return; }
    const knopf = $("#tqLos"); knopf.disabled = true;
    const zahl = (id, ersatz) => { const n = parseInt($(id).value, 10); return Number.isFinite(n) ? n : ersatz; };
    const r = await _tqRpc("theorie_qr_starten", { p_lektionen: [...gewaehlt], p_beginn: new Date(datum + "T" + zeit).toISOString(), p_vor: zahl("#tqVor", 15), p_nach: zahl("#tqNach", 30) });
    if (r) try { localStorage.setItem("tq-vor", zahl("#tqVor", 15)); localStorage.setItem("tq-nach", zahl("#tqNach", 30)); } catch (e) {}
    knopf.disabled = false;
    if (r && knopf.isConnected) tqLive(r.sitzung);
  });
}

/* 2. Der große Code. Ohne Namen (darf auf die Leinwand). Fragt alle 4 s den Stand ab, solange das Fenster offen ist. */
function tqLive(sitzung) {
  const nr = ++_tqNr; _tqStand = null;
  openSheet(`<div id="tqLive">
    <div class="tq-kopf"><div class="sheet-h" id="tqTitel">Anwesenheit</div><p class="muted-p">Mit der Handy-Kamera scannen</p></div>
    <div class="tq-code"><img id="tqBild" alt="QR-Code für die Theorie-Anwesenheit" hidden><p id="tqHinweis">Wird geladen …</p></div>
    <div class="tq-stand"><p id="tqZahl">0 anwesend</p><p class="muted-p" id="tqZeit"></p></div>
    <div class="tq-tasten">
      <button type="button" class="btn btn-ghost" id="tqNamen" title="Nicht auf die Leinwand">Namen ansehen</button>
      <button type="button" class="btn btn-ghost" id="tqEinrichten">Handy einrichten</button>
      <button type="button" class="btn btn-ghost" id="tqZu">Schließen</button>
      <button type="button" class="btn btn-primary" id="tqEnde">Anwesenheit beenden</button>
    </div></div>`, { neu: true });
  $("#tqZu").addEventListener("click", closeSheet);
  $("#tqNamen").addEventListener("click", () => tqNamen(sitzung));
  $("#tqEinrichten").addEventListener("click", tqEinrichten);
  $("#tqEnde").addEventListener("click", async () => {
    if (!confirm("Anwesenheit beenden? Danach kann niemand mehr scannen.")) return;
    if (await _tqRpc("theorie_qr_beenden", { p_sitzung: sitzung })) { const n = _tqStand ? _tqStand.anwesend.length : 0; closeSheet(); toast(`✓ Anwesenheit beendet: ${n} anwesend`); }
  });
  const knoten = $("#tqLive"), bild = $("#tqBild"), hinweis = $("#tqHinweis"), zahl = $("#tqZahl"), zeit = $("#tqZeit"), titel = $("#tqTitel");
  // Bildschirm anlassen; der Browser gibt die Sperre beim Wegschalten frei, darum beim Zurückkommen neu anfordern
  let sperre = null, zuEnde = false;
  const wach = () => {
    if (document.hidden || nr !== _tqNr || !_tqBlattOffen()) return;
    try { if (navigator.wakeLock) navigator.wakeLock.request("screen").then((w) => { if (zuEnde || nr !== _tqNr) w.release(); else sperre = w; }, () => {}); } catch (e) {}
  };
  document.addEventListener("visibilitychange", wach);
  const aufraeumen = () => {
    clearInterval(uhr); zuEnde = true; document.removeEventListener("visibilitychange", wach);
    if (sperre) { try { sperre.release(); } catch (e) {} sperre = null; }
    _tqEnde();
  };
  let code = null, laeuft = false, uhr = null;
  const takt = async () => {
    // Fenster zu oder neue Anzeige: aufhören. (Liegt nur ein Unterfenster darüber, ist der Knoten ausgehängt – weiterfragen.)
    if (nr !== _tqNr || !_tqBlattOffen()) { aufraeumen(); return; }
    if (laeuft || document.hidden) return; laeuft = true;
    try {
      const { data, error } = await getSupa().rpc("theorie_qr_stand", { p_sitzung: sitzung });
      if (nr !== _tqNr) return;
      if (error || !data || data.fehler) { if (!_tqStand) hinweis.textContent = "Nicht erreichbar, neuer Versuch …"; else zeit.textContent = "Keine Verbindung – der Code wird nicht erneuert"; return; }
      _tqStand = data;
      titel.textContent = _tqLektText(data.lektionen);
      zahl.textContent = data.anwesend.length + " anwesend";
      if (data.zustand === "offen") {
        if (data.code !== code) { code = data.code; bild.src = qrBild(_tqSeite() + "#s=" + sitzung + "&c=" + code, 640); }
        bild.hidden = false; hinweis.hidden = true; zeit.textContent = "Offen bis " + _tqUhr(data.bis) + " Uhr. Der Code wechselt alle 30 Sekunden.";
      } else {
        bild.hidden = true; hinweis.hidden = false; code = null;
        hinweis.textContent = data.zustand === "zu_frueh" ? "Scannen geht ab " + _tqUhr(data.ab) + " Uhr" : "Das Zeitfenster ist vorbei";
        zeit.textContent = data.zustand === "zu_frueh" ? "" : "Wer fehlt, kann unter „Namen ansehen“ nachgetragen werden.";
      }
      _tqNamenNeu();
    } catch (e) { zeit.textContent = "Keine Verbindung – der Code wird nicht erneuert"; }
    finally { laeuft = false; }
  };
  uhr = setInterval(takt, 4000); takt(); wach();
  knoten._tqTakt = takt;
}
function _tqEnde() {
  // Akte und Listen holen den neuen Stand
  if (typeof _ladeTheorieBesuch === "function") _ladeTheorieBesuch(getSupa(), (DB.students || []).map((s) => s.id));
}

/* 3. Namen (nur Fahrlehrer-Gerät): Haken = an dem Abend eingetragen. Nachtragen und Entfernen wirken sofort und lassen sich zurücknehmen. */
let _tqAlle = null;
async function _tqSchueler() {
  const supa = getSupa(); if (!supa) return null;
  const { data, error } = await supa.rpc("theorie_schuelerliste");
  if (error || !Array.isArray(data)) { toast("Schülerliste nicht geladen – bitte nochmal"); return null; }
  return data.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), "de"));
}
function _tqSuche() {
  $("#tqSuche").addEventListener("input", (e) => { const q = e.target.value.trim().toLowerCase(); document.querySelectorAll("#tqListe .ta-zeile").forEach((z) => { z.style.display = !q || z.dataset.name.includes(q) ? "" : "none"; }); });
}
function _tqNamenNeu() {
  const liste = document.querySelector("#tqListe[data-art=namen]"); if (!liste || !_tqStand) return;
  const da = new Set(_tqStand.anwesend.map((x) => x.id));
  liste.querySelectorAll("input").forEach((i) => { if (!i.disabled) i.checked = da.has(i.value); });
  const z = $("#tqNamenZahl"); if (z) z.textContent = da.size + " anwesend";
}
async function tqNamen(sitzung) {
  if (_tqLaeuft) return; _tqLaeuft = true;
  try { _tqAlle = await _tqSchueler(); } finally { _tqLaeuft = false; }
  if (!_tqAlle || !_tqStand || !_tqBlattOffen() || !$("#tqLive")) return; // Code-Fenster inzwischen zu
  const da = new Set(_tqStand.anwesend.map((x) => x.id));
  const sortiert = _tqAlle.slice().sort((a, b) => (da.has(b.id) ? 1 : 0) - (da.has(a.id) ? 1 : 0));
  openSheet(`<div class="sheet-h">Wer ist da?</div>
    <div class="field"><label><span class="ta-zahl" id="tqNamenZahl">${da.size} anwesend</span></label><input type="search" id="tqSuche" placeholder="Name suchen" autocomplete="off"></div>
    <div id="tqListe" class="ta-liste" data-art="namen" data-kein-entwurf>${sortiert.map((x) => `<label class="ta-zeile" data-name="${esc(String(x.name || "").toLowerCase())}"><input type="checkbox" value="${esc(x.id)}"${da.has(x.id) ? " checked" : ""}><span>${esc(x.name || "")}</span><small>${esc(x.klasse || "")}</small></label>`).join("") || '<p class="muted-p" style="padding:12px;">Keine aktiven Schüler.</p>'}</div>
    <p class="muted-p" style="margin:8px 0 0;font-size:13px;">Antippen trägt nach oder entfernt, sofort gespeichert. Wer entfernt wurde, kann sich nicht selbst wieder eintragen.</p>`);
  _tqSuche();
  document.querySelectorAll("#tqListe input").forEach((i) => i.addEventListener("change", async () => {
    const an = i.checked; i.disabled = true;
    const r = await _tqRpc("theorie_qr_manuell", { p_sitzung: sitzung, p_schueler: i.value, p_an: an });
    i.disabled = false;
    if (!r) { i.checked = !an; return; }
    if (_tqStand) { _tqStand.anwesend = _tqStand.anwesend.filter((x) => x.id !== i.value); if (an) _tqStand.anwesend.push({ id: i.value }); _tqNamenNeu(); }
    toast(an ? "✓ Nachgetragen" : "Entfernt");
  }));
}

/* 4. Persönlicher Theorie-Ausweis eines Schülers (einmalig aufs Handy) */
async function tqEinrichten() {
  if (_tqLaeuft) return; _tqLaeuft = true;
  let liste; try { liste = await _tqSchueler(); } finally { _tqLaeuft = false; }
  if (!liste || !_tqBlattOffen() || !$("#tqLive")) return;
  openSheet(`<div class="sheet-h">Handy einrichten</div>
    <div class="field"><label>Wessen Handy?</label><input type="search" id="tqSuche" placeholder="Name suchen" autocomplete="off"></div>
    <div id="tqListe" class="ta-liste">${liste.map((x) => `<button type="button" class="ta-zeile" data-id="${esc(x.id)}" data-name="${esc(String(x.name || "").toLowerCase())}" style="width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--line-soft);color:inherit;font:inherit;min-height:44px;"><span>${esc(x.name || "")}</span><small>${esc(x.klasse || "")}</small></button>`).join("")}</div>`);
  _tqSuche();
  document.querySelectorAll("#tqListe [data-id]").forEach((b) => b.addEventListener("click", () => tqAusweis(b.dataset.id, (liste.find((x) => x.id === b.dataset.id) || {}).name)));
}
async function tqAusweis(sid, name, neu) {
  if (_tqLaeuft) return; _tqLaeuft = true;
  const offen = _tqBlattOffen();
  let r; try { r = await _tqRpc("theorie_qr_ausweis", { p_schueler: sid, p_neu: !!neu }); } finally { _tqLaeuft = false; }
  if (!r || (offen && !_tqBlattOffen())) return;
  name = name || ((DB.students || []).find((x) => x.id === sid) || {}).name || "";
  const link = _tqSeite() + "#k=" + r.schluessel;
  const html = `<div class="sheet-h">Theorie-Ausweis</div>
    <p class="muted-p" style="margin:-6px 0 10px;">${esc(name)}: einmal mit dem eigenen Handy scannen. Nur dieser Person zeigen.</p>
    <div style="background:#fff;border-radius:14px;padding:6px;margin:0 auto;max-width:280px;"><img id="tqAusweisBild" alt="Persönlicher QR-Code" src="${qrBild(link, 640)}" style="width:100%;display:block;image-rendering:pixelated;"></div>
    <button type="button" class="btn btn-primary" id="tqTeilen" style="margin-top:12px;width:100%;">Link an ${esc(String(name).split(" ")[0] || "den Schüler")} senden</button>
    <button type="button" class="btn btn-ghost" id="tqNeu" style="margin-top:8px;width:100%;">Neuen Ausweis erzeugen (Handy verloren)</button>`;
  if (neu) { const sh = $("#sheet"); sh.innerHTML = _SHEET_KOPF + html; } else openSheet(html);
  $("#tqTeilen").addEventListener("click", async () => {
    try {
      if (navigator.share) await navigator.share({ title: "Theorie-Ausweis", text: "Dein persönlicher Theorie-Ausweis. Einmal öffnen, nicht weitergeben:", url: link });
      else { await navigator.clipboard.writeText(link); toast("Link kopiert ✓"); }
    } catch (e) { if (e && e.name !== "AbortError") toast("Senden ging nicht – bitte den QR-Code scannen lassen"); }
  });
  $("#tqNeu").addEventListener("click", () => { if (confirm("Neuen Ausweis erzeugen? Der alte geht dann nicht mehr.")) tqAusweis(sid, name, true); });
}
