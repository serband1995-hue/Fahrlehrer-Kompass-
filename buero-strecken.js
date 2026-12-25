/* W35 Strecken per GPS – Büro-Seite (🗣 Serband 29.11.2026): einfache Liste aller Strecken der Fahrschule.
   Lesen für alle (Büro, Leitung, Super-Admin), „In Google Maps öffnen“, Löschen für Büro, Leitung und Super-Admin
   (dieselbe Regel wie die Datenbank, Migration 20261207_w35_01_strecken.sql). Aufnehmen geht nur in der App (Handy mit GPS).
   Wird von buero.js über BEREICHE aufgerufen (renderStrecken / bindeStrecken). Nutzt dessen Globale (S, supa, esc, toast, zeichne, bestaetige).
   Lädt die Strecken selbst beim ersten Öffnen (nicht in ladeDaten: die Seite braucht sie selten). Fehlt die Tabelle: Hinweis. */
"use strict";
const STB = { daten: null, laedt: false, fehlt: false, fehler: false, fs: null, q: "", zweck: "", stand: 0 };
const STB_ALT_MS = 60000; // älter als 60 s: beim Öffnen des Bereichs im Hintergrund neu laden
(function () {
  if (document.getElementById("stbCss")) return;
  const s = document.createElement("style"); s.id = "stbCss";
  s.textContent = `
.stb-kopf{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px;}
.stb-kopf input{flex:1 1 220px;min-height:40px;}
.stb-zwecke{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px;}
.stb-z{min-height:44px;padding:0 12px;border-radius:999px;border:1px solid var(--rand,#cdcdd5);background:var(--karte,#fff);font-weight:700;font-size:13px;cursor:pointer;color:inherit;}
.stb-z[aria-pressed=true]{background:#24242a;color:#fff;border-color:#24242a;}
.stb-z b{opacity:.6;margin-left:4px;}
.stb-zeile{border:1px solid var(--rand,#cdcdd5);border-radius:14px;margin-bottom:8px;background:var(--karte,#fff);}
.stb-zeile>summary{list-style:none;display:grid;grid-template-columns:64px minmax(0,2.4fr) minmax(0,2fr) 80px 90px 110px 24px;gap:14px;align-items:center;padding:8px 14px 8px 8px;cursor:pointer;}
.stb-zeile>summary::-webkit-details-marker{display:none;}
.stb-zeile>summary::after{content:"›";font-size:20px;color:#888;transition:transform .15s;}
.stb-zeile[open]>summary::after{transform:rotate(90deg);}
.stb-bild{width:64px;height:64px;border-radius:10px;background:#EEF2EC;display:flex;align-items:center;justify-content:center;overflow:hidden;}
.stb-bild svg{width:64px;height:64px;}
.stb-name{font-weight:800;font-size:15px;}
.stb-chips{display:flex;flex-wrap:wrap;gap:4px;}
.stb-chip{font-size:12px;font-weight:700;padding:2px 9px;border-radius:999px;background:#E9E9EE;white-space:nowrap;}
.stb-zahl{font-variant-numeric:tabular-nums;font-weight:700;}
.stb-leise{color:var(--text2,#5a5a65);font-size:13px;}
.stb-innen{display:grid;grid-template-columns:minmax(280px,1.1fr) minmax(0,1fr);gap:18px;padding:4px 16px 16px;}
.stb-innen .sk-linie{width:100%;height:auto;background:#EEF2EC;border-radius:12px;display:block;}
.stb-mk{display:flex;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid #eee;}
.stb-mk:last-child{border-bottom:0;}
.stb-mk-nr{flex:0 0 22px;height:22px;border-radius:50%;background:#24242a;color:#fff;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;}
.stb-knoepfe{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;}
@media (max-width:900px){.stb-zeile>summary{grid-template-columns:56px minmax(0,1fr) 24px;}.stb-zeile>summary>.stb-weg{display:none;}.stb-innen{grid-template-columns:1fr;}}
`;
  document.head.appendChild(s);
})();

function stbDarfLoeschen(s) { return typeof SK !== "undefined" && SK.darfAendern(s, S.profil, S.user && S.user.id); }
async function stbLaden(still) {
  if (STB.laedt) return;
  STB.laedt = true; const fs = S.fsId; const vorher = still && STB.daten ? JSON.stringify(STB.daten) : null; let neuZeichnen = true;
  try {
    // Vorführung: erfundene Strecken in Offenbach (strecken-demo.js), nichts wird gespeichert
    if (window.__FAKE && window.__FAKE.vorfuehrung && window.STRECKEN_DEMO && !window.__FAKE.tabellen.fs_strecken) window.__FAKE.tabellen.fs_strecken = STRECKEN_DEMO.strecken(SK, fs);
    const r = await supa.from("fs_strecken").select("id,fahrschule_id,name,zwecke,punkte,markierungen,laenge_m,verfasser_id,verfasser_vorname,erstellt_am").eq("fahrschule_id", fs).order("erstellt_am", { ascending: false }).limit(500);
    if (fs !== S.fsId) return;
    if (r.error) {
      const fehlt = r.error.code === "42P01" || r.error.code === "PGRST205" || /does not exist|Could not find the table/i.test(r.error.message || "");
      if (vorher !== null && !fehlt) { neuZeichnen = false; return; } // stilles Auffrischen gescheitert (Netz): die Liste bleibt stehen (Bedienungs-Prüfer W37b)
      STB.fehlt = fehlt; STB.fehler = !fehlt; STB.daten = [];
    }
    else { STB.daten = r.data || []; STB.fehlt = false; STB.fehler = false; STB.stand = Date.now(); }
    if (vorher !== null && !STB.fehler && JSON.stringify(STB.daten) === vorher) neuZeichnen = false; // nichts Neues: offene Zeilen nicht zuklappen
    STB.fs = fs;
  } catch (e) { if (vorher !== null) neuZeichnen = false; else { STB.fehler = true; STB.daten = STB.daten || []; } }
  finally { STB.laedt = false; if (neuZeichnen && aktuellerBereich().id === "strecken") zeichne(); }
}
function stbZeileHTML(s) {
  const mk = s.markierungen || [], z = s.zwecke || [];
  return `<details class="stb-zeile" data-stbid="${esc(s.id)}"><summary>
      <span class="stb-bild">${SK.svg(s.punkte, { w: 64, h: 64, klein: true, label: "Form der Strecke " + s.name })}</span>
      <span><span class="stb-name">${esc(s.name)}</span><br><span class="stb-leise">${esc(s.verfasser_vorname || "")}${s.erstellt_am ? ", " + esc(SK.datumText(s.erstellt_am)) : ""}</span></span>
      <span class="stb-chips stb-weg">${z.map((k) => `<span class="stb-chip">${esc(SK.zweckText(k))}</span>`).join("")}</span>
      <span class="stb-zahl stb-weg">${esc(SK.kmText(s.laenge_m))}</span>
      <span class="stb-leise stb-weg">${mk.length ? mk.length + (mk.length === 1 ? " Schild" : " Schilder") : "Noch nicht erfasst"}</span>
      <span class="stb-weg"><button class="knopf klein" type="button" data-stbmaps="${esc(s.id)}">Google Maps</button></span></summary>
    <div class="stb-innen"><div>${SK.svg(s.punkte, { w: 420, h: 280, markierungen: mk, label: "Form der Strecke mit Markierungen" })}
        <p class="stb-leise" style="margin:8px 2px 0;">Grün = Start, dunkles Quadrat = Ziel. Google kann die Route leicht anders legen.</p></div>
      <div>${mk.length ? mk.map((m, i) => { const sc = SK.schild(m.typ); return `<div class="stb-mk"><span class="stb-mk-nr">${i + 1}</span>${SK.schildHTML(m.typ, 30)}<span><b>${esc(sc ? sc.t : "Markierung")}</b> <span class="stb-leise">${esc(SK.meterText(m.m || 0))} nach dem Start${m.bis ? ", gilt bis " + esc(SK.datumText(m.bis)) : ""}</span>${m.notiz ? `<br><span class="stb-leise">${esc(m.notiz)}</span>` : ""}</span></div>`; }).join("") : `<p class="stb-leise">Keine Markierungen.</p>`}
        <div class="stb-knoepfe"><button class="knopf haupt" type="button" data-stbmaps="${esc(s.id)}">In Google Maps öffnen</button>${stbDarfLoeschen(s) ? `<button class="knopf gefahr" type="button" data-stbweg="${esc(s.id)}">Löschen</button>` : ""}</div></div></div></details>`;
}
function renderStrecken() {
  if (typeof SK === "undefined") return `<p class="leer">Bitte die Seite neu laden.</p>`;
  if (STB.fs !== S.fsId) { STB.daten = null; STB.fs = S.fsId; }
  if (!STB.daten) { stbLaden(); return `<p class="leer">Strecken werden geladen …</p>`; }
  if (!STB.laedt && Date.now() - STB.stand > STB_ALT_MS) { STB.stand = Date.now(); stbLaden(true); } // Hintergrund-Auffrischen, die alte Liste bleibt stehen
  if (STB.fehlt) return `<div class="karte"><h2>Strecken</h2><p class="leise">Die Strecken werden gerade eingerichtet. Danach erscheinen hier alle Strecken, die Fahrlehrer in der App aufnehmen.</p></div>`;
  const alle = STB.daten, zaehl = {};
  alle.forEach((s) => (s.zwecke || []).forEach((k) => { zaehl[k] = (zaehl[k] || 0) + 1; }));
  if (STB.zweck && !zaehl[STB.zweck]) STB.zweck = "";
  const liste = SK.filtern(alle, STB.q, STB.zweck);
  const zw = SK.ZWECKE.filter((z) => zaehl[z.k]);
  return `<div class="karte"><div class="karte-kopf"><h2>Strecken (${alle.length})</h2></div>
    <p class="leise klein" style="margin-top:0;">Aufgenommen von den Fahrlehrern in der App (Reiter „Strecken“). Alle Fahrlehrer der Fahrschule sehen dieselben Strecken.</p>
    ${STB.fehler ? `<p class="leise">Die Strecken konnten gerade nicht geladen werden. <button class="knopf klein" type="button" id="stbNeu">Nochmal</button></p>` : ""}
    ${alle.length ? `<div class="stb-kopf"><input type="search" id="stbSuche" placeholder="Strecke suchen …" value="${esc(STB.q)}" aria-label="Strecke suchen"></div>
    <div class="stb-zwecke" role="group" aria-label="Nach Zweck filtern"><button class="stb-z" type="button" data-stbzweck="" aria-pressed="${!STB.zweck}">Alle<b>${alle.length}</b></button>${zw.map((z) => `<button class="stb-z" type="button" data-stbzweck="${esc(z.k)}" aria-pressed="${STB.zweck === z.k}">${esc(z.t)}<b>${zaehl[z.k]}</b></button>`).join("")}</div>
    <div id="stbListe">${liste.length ? liste.map(stbZeileHTML).join("") : `<p class="leer">Keine Strecke passt.</p>`}</div>`
    : `<p class="leer">Noch keine Strecken. Fahrlehrer nehmen sie in der App im Reiter „Strecken“ auf.</p>`}</div>`;
}
function bindeStrecken(ziel) {
  ziel.querySelectorAll("[data-stbzweck]").forEach((b) => b.addEventListener("click", () => { STB.zweck = b.dataset.stbzweck; zeichne(); }));
  const q = ziel.querySelector("#stbSuche");
  if (q) q.addEventListener("input", () => { STB.q = q.value; const l = ziel.querySelector("#stbListe"); const t = SK.filtern(STB.daten, STB.q, STB.zweck); l.innerHTML = t.length ? t.map(stbZeileHTML).join("") : `<p class="leer">Keine Strecke passt.</p>`; bindeZeilen(l); });
  const n = ziel.querySelector("#stbNeu"); if (n) n.addEventListener("click", () => { STB.daten = null; zeichne(); });
  bindeZeilen(ziel);
  function bindeZeilen(w) {
    w.querySelectorAll("[data-stbmaps]").forEach((b) => b.addEventListener("click", (e) => {
      e.preventDefault(); e.stopPropagation();
      const s = STB.daten.find((x) => x.id === b.dataset.stbmaps); const u = s && SK.googleMapsUrl(s.punkte, 8); if (u) window.open(u, "_blank", "noopener");
    }));
    w.querySelectorAll("[data-stbweg]").forEach((b) => b.addEventListener("click", async () => {
      const s = STB.daten.find((x) => x.id === b.dataset.stbweg); if (!s) return;
      if (!(await bestaetige("Strecke löschen?", `„${s.name}“ verschwindet für alle Fahrlehrer.`, "Ja, löschen", "Abbrechen", true))) return;
      const r = await supa.from("fs_strecken").delete().eq("id", s.id).select("id");
      if (r.error) { toast(dbFehlerText(r.error), true); return; }
      if (!r.data || !r.data.length) {
        // nichts gelöscht: gibt es die Strecke noch (dann fehlt die Berechtigung) oder hat sie schon jemand gelöscht?
        const da = await supa.from("fs_strecken").select("id").eq("id", s.id).limit(1);
        const weg = !da.error && (!da.data || !da.data.length);
        toast(weg ? "Diese Strecke gibt es nicht mehr." : "Löschen ging nicht (keine Berechtigung).", true);
        if (weg) { STB.daten = STB.daten.filter((x) => x.id !== s.id); STB.stand = 0; zeichne(); }
        return;
      }
      STB.daten = STB.daten.filter((x) => x.id !== s.id); toast("Strecke gelöscht ✓"); zeichne();
    }));
  }
}
