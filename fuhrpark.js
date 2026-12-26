/* Fuhrpark – Daten und Bildschirme (W44). EINE Datei für Büro (buero.html) und App (index.html).
   Aufbau (siehe auch fuhrpark-kern.js):
     1. Zustand und Laden          – Autos, Fristen, Einträge, Verursacher aus der Datenbank (Rechte prüft die Datenbank)
     2. Speichern                  – jede Änderung einzeln, danach frisch laden; ohne Netz klare Meldung, nichts geht still verloren
     3. Bausteine                  – Ampel, Marke, Eintragszeile
     4. Akte                       – Überblick · Fristen · Verlauf · Mängel (derselbe Inhalt in Büro-Blatt und App-Seite)
     5. Listen                     – Büro: Zeilen der Tabelle · App: Karten der eigenen Autos, darunter die anderen Autos
     6. Formulare                  – Eintrag, Mangel, Km, Frist/Erinnerung (ein Aufbau für beide Seiten)
     7. Ereignisse                 – ein Klick-Verteiler je Bereich
   Die Seite, die den Fuhrpark zeigt, gibt beim Start ihre Umgebung mit (FP.start(um)):
     um.ort            "buero" | "app"
     um.supa()         Supabase-Verbindung
     um.wer()          { id, alles, buero }  – alles: Büro mit Verwalten-Recht, Leitung, Super-Admin
     um.fsId()         Fahrschule
     um.autos()        (nur Büro) die Autos der Seite; um.autosNeu(zeilen) nimmt frisch geladene Auto-Zeilen entgegen
     um.lehrer()       [{ id, name }]
     um.heute()        „JJJJ-MM-TT“
     um.melde(text, fehler)          kurzer Hinweis        um.meldeUndo(text, rueckgaengig)   Hinweis mit „Rückgängig“
     um.fehlerText(err)              Datenbank-Fehler in einfachen Worten
     um.formular(spec)               zeigt ein Formular (Büro: Fenster, App: Blatt von unten); spec siehe Abschnitt 6
     um.neu()                        Seite neu zeichnen (nach jeder Änderung)
     um.termine7(auto)               (optional) Termine in den nächsten 7 Tagen
     um.belegung(auto)               (optional, App) kurzer Satz zur Belegung heute
     um.akteExtra(auto)              (optional, Büro) zusätzlicher Block im Überblick (Buchungslink, Auto bearbeiten)
     um.akteZu()                     (optional) Akte schließen */
(function (W) {
  "use strict";
  const K = W.FPK;
  if (!K) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let um = null;

  /* ================= 1. Zustand und Laden ================= */
  const leer = () => ({ geladen: false, laedt: null, fehlt: false, fehler: "", autos: [], fristen: [], eintraege: [], verursacher: new Map(), zeit: 0, fs: null });
  let st = leer();
  let akte = null; // offene Akte: { autoId, reiter, el, art }
  const fehltTabelle = (x) => !!x && (["42P01", "PGRST205", "42703", "PGRST204"].includes(x.code) || x.status === 404 || /does not exist|could not find the (table|column)|schema cache/i.test(String(x.message || "")));
  const online = () => (um && um.online ? um.online() : (typeof navigator === "undefined" || navigator.onLine !== false));
  const OHNE_NETZ = "Keine Verbindung zum Internet. Nichts wurde gespeichert. Bitte später noch einmal versuchen.";
  const wer = () => (um && um.wer && um.wer()) || null;
  const heute = () => (um && um.heute ? um.heute() : new Date().toISOString().slice(0, 10));
  const alleAutos = () => (um && um.autos ? um.autos() : st.autos) || [];
  const auto = (id) => alleAutos().find((a) => a.id === id) || null;
  const lehrerName = (id) => { const l = ((um && um.lehrer && um.lehrer()) || []).find((x) => x.id === id); return l ? l.name : ""; };
  const lehrerNamen = (a) => (a.fahrlehrer_ids || []).map(lehrerName).filter(Boolean).join(", ");

  // Lädt Fristen, Einträge (und in der App die Autos). frisch = true: auch wenn gerade erst geladen.
  function laden(frisch) {
    if (!um) return Promise.resolve(false);
    const fs = um.fsId && um.fsId();
    if (!fs) { st = leer(); return Promise.resolve(false); }
    if (st.fs !== fs) st = Object.assign(leer(), { fs });
    // Läuft schon ein Abruf? Ohne „frisch“ reicht dessen Antwort. Mit „frisch“ (nach dem Speichern) kann sie älter sein als das
    // Gespeicherte: dann genau einen weiteren Abruf anhängen (sonst fehlte der neue Eintrag auf dem Bildschirm → Doppeleingabe).
    if (st.laedt) {
      if (!frisch) return st.laedt;
      if (!st.danach) { const mein = st; st.danach = st.laedt.then(() => { mein.danach = null; return st === mein ? laden(true) : false; }); }
      return st.danach;
    }
    if (!frisch && st.geladen && Date.now() - st.zeit < 60000) return Promise.resolve(true);
    const supa = um.supa();
    // mein: der Speicher dieses Kontos/dieser Fahrschule. Kommt die Antwort erst nach Abmelden oder Wechsel, wird sie verworfen.
    const mein = st;
    // Supabase liefert höchstens 1000 Zeilen je Anfrage → seitenweise holen, sonst fielen bei langen Verläufen still Zeilen weg
    const alle = async (abfrage) => {
      const zeilen = [];
      for (let von = 0; von < 20000; von += 1000) {
        const r = await abfrage().range(von, von + 999);
        if (r.error) return r;
        zeilen.push(...(r.data || []));
        if (!r.data || r.data.length < 1000) break;
      }
      return { data: zeilen, error: null };
    };
    mein.laedt = (async () => {
      try {
        if (!online()) { mein.fehler = "Ohne Internet kann der Fuhrpark nicht geladen werden."; return false; }
        // Jede Anfrage als eigene async-Funktion: wirft eine schon beim Aufbau, bleibt keine der anderen als
        // unbehandelter Fehler zurück (Promise.all fängt alle).
        const [fr, ei, au, vu] = await Promise.all([
          async () => alle(() => supa.from("fahrzeug_fristen").select("*").eq("fahrschule_id", fs).order("faellig_am").order("id")),
          async () => alle(() => supa.from("fahrzeug_eintraege").select("*").eq("fahrschule_id", fs).order("datum", { ascending: false }).order("id")),
          async () => supa.from("fahrschule_fahrzeuge").select("*").eq("fahrschule_id", fs).order("erstellt_am"), // auch im Büro: Km-Stand und „ausgefallen“ setzt die Datenbank
          async () => ((wer() && (wer().alles || wer().buero)) ? alle(() => supa.from("fahrzeug_eintrag_verursacher").select("*").eq("fahrschule_id", fs).order("eintrag_id")) : null),
        ].map((f) => f()));
        if (st !== mein || (um.fsId && um.fsId() !== mein.fs)) return false; // abgemeldet oder Fahrschule gewechselt: Antwort verwerfen
        if ((fr && fr.error && fehltTabelle(fr.error)) || (ei && ei.error && fehltTabelle(ei.error))) { mein.fehlt = true; mein.fehler = ""; mein.fristen = []; mein.eintraege = []; if (au && !au.error) autosSetzen(au.data || []); mein.geladen = true; mein.zeit = Date.now(); return true; }
        const kaputt = [fr, ei, au].find((r) => r && r.error);
        if (kaputt) { mein.fehler = "Der Fuhrpark konnte nicht geladen werden: " + um.fehlerText(kaputt.error); return false; }
        mein.fehlt = false; mein.fehler = "";
        mein.fristen = fr.data || []; mein.eintraege = ei.data || [];
        autosSetzen(au.data || []);
        mein.verursacher = new Map(((vu && !vu.error && vu.data) || []).map((v) => [v.eintrag_id, v.verursacher]));
        mein.geladen = true; mein.zeit = Date.now();
        return true;
      } catch (e) { mein.fehler = "Der Fuhrpark konnte nicht geladen werden. Bitte später noch einmal versuchen."; return false; }
      finally { mein.laedt = null; }
    })();
    return mein.laedt;
  }
  // Büro: die frischen Auto-Zeilen an die Seite zurückgeben (um.autosNeu), sonst selbst merken
  function autosSetzen(zeilen) { if (um.autosNeu) um.autosNeu(zeilen); else st.autos = zeilen; }
  function vergessen() { st = leer(); akte = null; }

  /* ================= 2. Speichern ================= */
  // tun: () => Supabase-Anfrage. Ergebnis true/false; bei Fehler steht die Meldung in fehler.text
  async function schreibe(tun, fehler) {
    if (!online()) { if (fehler) fehler.text = OHNE_NETZ; else um.melde(OHNE_NETZ, true); return false; }
    let r;
    try { r = await tun(); } catch (e) { r = { error: e }; }
    if (!r || r.error || (Array.isArray(r.data) && !r.data.length)) {
      const t = "Nicht gespeichert: " + (r && r.error ? um.fehlerText(r.error) : "keine Berechtigung");
      if (fehler) fehler.text = t; else um.melde(t, true);
      return false;
    }
    await laden(true);
    return true;
  }
  const tab = (name) => um.supa().from(name);
  const fristAendern = (id, werte, fehler) => schreibe(() => tab("fahrzeug_fristen").update(werte).eq("id", id).select("id"), fehler);
  const eintragAendern = (id, werte, fehler) => schreibe(() => tab("fahrzeug_eintraege").update(werte).eq("id", id).select("id"), fehler);

  // Auto nach einem Ausfall zurückmelden (Datenbank-Funktion: nur „ausgefallen“ → „im Einsatz“)
  async function wiederImEinsatz(a) {
    const gut = await schreibe(async () => { const r = await um.supa().rpc("fuhrpark_wieder_im_einsatz", { p_fahrzeug: a.id }); return r.error ? r : { data: [r.data] }; });
    if (gut) { um.melde(K.autoName(a) + " ist wieder im Einsatz."); neu(); }
  }
  async function fristErledigen(f) {
    // W45 7b: „Nächste Frist … angelegt“ nur, wenn der Server wirklich eine neue angelegt hat (nach dem Speichern frisch geladen).
    // Keine neue z. B. bei einmaliger Frist, wenn es schon eine Folge-Frist gibt oder wenn das Laden danach scheitert.
    const vorher = new Set(st.fristen.map((x) => x.id));
    if (!(await fristAendern(f.id, { erledigt_am: heute() }))) return;
    const n = st.fristen.find((x) => x.vorgaenger_id === f.id && !vorher.has(x.id) && K.istOffen(x));
    um.meldeUndo(n ? `Erledigt. Nächste Frist am ${K.datumDE(n.faellig_am)} angelegt.` : "Erledigt.", async () => { const jetzt = st.fristen.find((x) => x.id === f.id) || f; if (await fristOeffnen(jetzt)) { um.melde("Die Frist ist wieder offen."); neu(); } });
    neu();
  }
  // W45 7c: „Wieder offen“ nur, wenn danach nicht zwei offene Fristen gleicher Art am Auto stünden (die Datenbank prüft dasselbe)
  async function fristOeffnen(f) {
    const k = K.wiederOffenKonflikt(f, st.fristen);
    if (k) { um.melde(`Nicht wieder geöffnet: Es gibt schon die offene Frist „${K.fristName(k)}“ (fällig am ${K.datumDE(k.faellig_am)}). Bitte diese ändern.`, true); return false; }
    return fristAendern(f.id, { erledigt_am: null });
  }
  async function fristOffen(f) { if (await fristOeffnen(f)) { um.melde("Die Frist ist wieder offen."); neu(); } }
  async function loeschen(tabelle, zeile, was) {
    const aendern = tabelle === "fahrzeug_fristen" ? fristAendern : eintragAendern;
    if (!(await aendern(zeile.id, { geloescht_am: new Date().toISOString() }))) return false;
    um.meldeUndo(was + " gelöscht.", async () => { if (await aendern(zeile.id, { geloescht_am: null })) { um.melde(was + " ist wieder da."); neu(); } });
    neu();
    return true;
  }
  async function zurueckholen(tabelle, id) { const aendern = tabelle === "fahrzeug_fristen" ? fristAendern : eintragAendern; if (await aendern(id, { geloescht_am: null })) { um.melde("Wieder da."); neu(); } }
  async function endgueltig(tabelle, id) { if (await schreibe(() => tab(tabelle).delete().eq("id", id).select("id"))) { um.melde("Endgültig gelöscht."); neu(); } }
  async function mangelStand(e, stand) {
    const alt = e.mangel_status;
    if (!(await eintragAendern(e.id, { mangel_status: stand }))) return;
    um.meldeUndo(stand === "erledigt" ? "Mangel behoben." : stand === "in_arbeit" ? "Mangel ist in Arbeit." : "Mangel ist wieder offen.", async () => { if (await eintragAendern(e.id, { mangel_status: alt })) neu(); });
    neu();
  }
  function neu() { if (akte && akte.el && akte.el.isConnected) akteZeichnen(); if (um && um.neu) um.neu(); }

  /* ================= 3. Bausteine ================= */
  const IK = {
    eintrag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h10l4 4v12H5z"/><path d="M9 12h6M9 16h6"/></svg>',
    mangel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.5"/></svg>',
    km: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5"/></svg>',
    erinnerung: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg>',
    akte: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h6l2 2h8v10H4z"/></svg>',
  };
  // kurzer Name für enge Stellen: „HU“ statt „Hauptuntersuchung (HU)“, solange der Titel der Vorschlag der Art ist
  const ampelVon = (a) => K.ampel(a, st.fristen, st.eintraege, heute());
  const ampelHTML = (x) => `<span class="fp-ampel ${x.stufe}">${esc(x.wort)}</span>`;
  const statusHTML = (a) => { const s = K.STATUS[K.status(a)]; return `<span class="fp-marke ${s.farbe}">${esc(s.name)}</span>`; };
  const unterzeile = (a) => `<span class="fp-unter">${[a.kennzeichen ? `<span class="fp-kz">${esc(a.kennzeichen)}</span>` : "", esc([K.getriebeName(a), a.klasse].filter(Boolean).join(", "))].filter(Boolean).join(" ")}</span>`;
  function fristZeile(f, kurz) {
    const s = K.fristStand(f, heute()), w = wer(), a = auto(f.fahrzeug_id);
    const mit = a && K.darfFristErledigen(f, a, w);
    const worte = s.stufe === "erledigt" ? esc(s.text)
      : `${s.wort ? `<b class="fp-wort ${s.stufe === "rot" ? "rot" : "gelb"}">${esc(s.wort)}</b> ` : ""}${esc(s.text)}${kurz ? "" : ", " + esc(K.intervallText(f))}${!kurz && f.verantwortlich && lehrerName(f.verantwortlich) ? ", zuständig: " + esc(lehrerName(f.verantwortlich)) : ""}`;
    const knoepfe = s.stufe === "erledigt"
      ? (mit ? `<button type="button" class="fp-k" data-fp-offen="${esc(f.id)}">Wieder offen</button>` : "")
      : `${mit ? `<button type="button" class="fp-k${s.stufe === "rot" ? " haupt" : ""}" data-fp-erledigt="${esc(f.id)}">Erledigt</button>` : ""}${!kurz && K.darfFristAendern(f, w) ? `<button type="button" class="fp-k" data-fp-frist="${esc(f.id)}">Ändern</button>` : ""}`;
    return `<li class="fp-eintrag ${s.stufe === "erledigt" ? "" : s.stufe}" data-fp-zeile="${esc(f.id)}"><span class="fp-wann">${esc(K.datumDE(s.stufe === "erledigt" ? f.erledigt_am : f.faellig_am))}</span>
      <span class="fp-was"><b>${esc(K.fristName(f))}</b><span class="fp-unter">${worte}</span>${!kurz && f.notiz ? `<span class="fp-unter">${esc(f.notiz)}</span>` : ""}</span>
      <span class="fp-neben">${knoepfe}</span></li>`;
  }
  function eintragZeile(e, alsMangel, kurz) {
    const w = wer(), a = auto(e.fahrzeug_id), mit = a && K.darfMit(a, w);
    const offen = e.art === "mangel" && e.mangel_status !== "erledigt";
    const neben = [K.kmText(e.art === "km" ? null : e.km), K.geldText(e.kosten), e.verfasser_name ? "von " + e.verfasser_name : "", st.verursacher.get(e.id) ? "Verursacher: " + st.verursacher.get(e.id) : ""].filter(Boolean).join(", ");
    let knoepfe = "";
    if (e.art === "mangel" && mit) {
      knoepfe += e.mangel_status === "erledigt" ? `<button type="button" class="fp-k" data-fp-mangel="${esc(e.id)}" data-stand="offen">Wieder offen</button>`
        : `<button type="button" class="fp-k haupt" data-fp-mangel="${esc(e.id)}" data-stand="erledigt">Behoben</button>${e.mangel_status === "offen" && !kurz ? `<button type="button" class="fp-k" data-fp-mangel="${esc(e.id)}" data-stand="in_arbeit">In Arbeit setzen</button>` : ""}`;
    }
    if (K.darfEintragAendern(e, w) && !kurz) knoepfe += `<button type="button" class="fp-k" data-fp-eintrag="${esc(e.id)}">Ändern</button>`;
    return `<li class="fp-eintrag ${offen ? "gelb" : ""}" data-fp-zeile="${esc(e.id)}"><span class="fp-wann">${esc(K.datumDE(e.datum))}</span>
      <span class="fp-was"><b>${esc(K.eintragTitel(e))}</b><span class="fp-unter">${alsMangel ? esc(K.MANGEL_STATUS[e.mangel_status] || "") : `<span class="fp-marke">${esc(K.EINTRAG_ARTEN[e.art] || e.art)}</span>${e.art === "mangel" ? " " + esc(K.MANGEL_STATUS[e.mangel_status] || "") : ""}`}${neben ? ", " + esc(neben) : ""}</span></span>
      <span class="fp-neben">${knoepfe}</span></li>`;
  }
  function korbHTML(tabelle, zeilen, titel) {
    if (!zeilen.length) return "";
    const w = wer();
    return `<details class="fp-korb"><summary>Papierkorb (${zeilen.length})</summary><ul class="fp-eintraege">${zeilen.map((z) => `<li class="fp-eintrag"><span class="fp-wann">${esc(K.datumDE(String(z.geloescht_am).slice(0, 10)))}</span>
      <span class="fp-was"><b>${esc(titel(z))}</b><span class="fp-unter">gelöscht</span></span>
      <span class="fp-neben">${(tabelle === "fahrzeug_fristen" ? K.darfFristAendern(z, w) : K.darfEintragAendern(z, w)) ? `<button type="button" class="fp-k" data-fp-zurueck="${esc(z.id)}" data-tab="${tabelle}">Zurückholen</button>` : ""}${w && w.alles ? `<button type="button" class="fp-k" data-fp-endgueltig="${esc(z.id)}" data-tab="${tabelle}">Endgültig löschen</button>` : ""}</span></li>`).join("")}</ul><p class="fp-hinweis">Nach 7 Tagen wird alles hier von selbst endgültig gelöscht.</p></details>`;
  }
  const tunKnoepfe = (id, kurz) => kurz
    ? `<div class="fp-tun"><button type="button" data-fp-tun="km" data-auto="${esc(id)}">${IK.km}<span>Km</span></button><button type="button" data-fp-tun="mangel" data-auto="${esc(id)}">${IK.mangel}<span>Mangel</span></button><button type="button" data-fp-auto="${esc(id)}" aria-label="Mehr: Akte öffnen, Eintrag, Erinnerung">${IK.akte}<span>Mehr</span></button></div>`
    : `<div class="fp-tun"><button type="button" data-fp-tun="eintrag" data-auto="${esc(id)}">${IK.eintrag}<span>Eintrag</span></button><button type="button" data-fp-tun="mangel" data-auto="${esc(id)}">${IK.mangel}<span>Mangel melden</span></button><button type="button" data-fp-tun="km" data-auto="${esc(id)}">${IK.km}<span>Km eintragen</span></button><button type="button" data-fp-tun="frist" data-auto="${esc(id)}">${IK.erinnerung}<span>Erinnerung</span></button></div>`;

  /* ================= 4. Akte ================= */
  const REITER = [["ueberblick", "Überblick"], ["fristen", "Fristen"], ["verlauf", "Verlauf"], ["maengel", "Mängel"]];
  function akteHTML(autoId, reiter, verlaufArt) {
    const a = auto(autoId);
    if (!a) return `<p class="fp-leer">Dieses Auto gibt es nicht mehr.</p>`;
    const w = wer(), mit = K.darfMit(a, w), amp = ampelVon(a);
    // Fremdes Auto (Fahrlehrer fährt es nicht): nur Name und Stand – kein Kennzeichen, keine Reiter, keine Daten
    if (!mit && !(w && w.alles)) {
      const fremd = `<p class="fp-hinweis">Dieses Auto fährst du nicht. Du siehst nur Name und Stand.</p>`;
      return um.ort === "app" ? `<div class="fp-akte-kopf"><h2 class="fp-titel">${esc(K.autoName(a))}</h2><div class="fp-akte-zeile">${statusHTML(a)}</div></div>${fremd}`
        : `<div class="fl-innen"><header class="fl-kopf"><div class="fp-akte-titel"><h2 id="fpAkteTitel">${esc(K.autoName(a))}</h2><div class="fp-akte-zeile">${statusHTML(a)}</div></div><button type="button" class="fl-x" data-fp-zu aria-label="Akte schließen">✕</button></header><div class="fl-inhalt">${fremd}</div></div>`;
    }
    const offen = K.offeneFristen(st.fristen, a.id), staende = offen.map((f) => K.fristStand(f, heute()));
    const nRot = staende.filter((s) => s.stufe === "rot").length, nGelb = staende.filter((s) => s.stufe === "gelb").length;
    const offeneM = K.offeneMaengel(st.eintraege, a.id);
    const zaehler = { fristen: nRot ? `<span class="fp-n rot" title="${nRot} überfällig" aria-label="${nRot} überfällig">${nRot}</span>` : nGelb ? `<span class="fp-n gelb" title="${nGelb} bald fällig" aria-label="${nGelb} bald fällig">${nGelb}</span>` : "",
      maengel: offeneM.length ? `<span class="fp-n gelb" title="${offeneM.length} offen" aria-label="${offeneM.length} offen">${offeneM.length}</span>` : "" };
    const kopf = um.ort === "app"
      ? `<div class="fp-akte-kopf"><h2 class="fp-titel">${esc(K.autoName(a))}</h2><div class="fp-akte-zeile">${unterzeile(a)} ${statusHTML(a)}</div><div>${ampelHTML(amp)}</div></div>`
      : `<header class="fl-kopf"><div class="fp-akte-titel"><h2 id="fpAkteTitel">${esc(K.autoName(a))}</h2><div class="fp-akte-zeile">${unterzeile(a)} ${statusHTML(a)} ${ampelHTML(amp)}</div></div><button type="button" class="fl-x" data-fp-zu aria-label="Akte schließen">✕</button></header>`;
    const leiste = `<div class="fp-reiter" role="tablist" aria-label="Bereiche der Akte">${REITER.map(([k, n]) => `<button type="button" role="tab" data-fp-reiter="${k}" aria-selected="${k === reiter}">${n}${zaehler[k] || ""}</button>`).join("")}</div>`;
    // Ausfall gemeldet: Wer am Auto mitarbeitet, meldet es hier auch wieder zurück (sonst bliebe es für Fahrlehrer dauerhaft rot)
    const ausfall = !st.fehlt && K.status(a) === "ausgefallen" && (mit || (w && w.alles))
      ? `<p class="fp-meldung fp-ausfall">Das Auto ist als ausgefallen gemeldet. <button type="button" class="fp-k haupt" data-fp-einsatz="${esc(a.id)}">Wieder im Einsatz</button></p>` : "";
    let inhalt = "";
    if (st.fehlt) inhalt = `<p class="fp-meldung">Der Fuhrpark wird gerade eingerichtet. Fristen, Verlauf und Mängel gibt es in Kürze.</p>`;
    else if (reiter === "fristen") {
      const erledigt = K.erledigteFristen(st.fristen, a.id).slice(0, 12);
      const weg = st.fristen.filter((f) => f.fahrzeug_id === a.id && f.geloescht_am);
      inhalt = `<div class="fp-block"><h3>Offen${mit ? `<button type="button" class="fp-textknopf" data-fp-tun="frist" data-auto="${esc(a.id)}">+ Frist oder Erinnerung</button>` : ""}</h3>
          ${offen.length ? `<ul class="fp-eintraege">${offen.map((f) => fristZeile(f)).join("")}</ul>` : `<p class="fp-leer">Keine offene Frist. ${mit ? "Mit „+ Frist oder Erinnerung“ legst du eine an, zum Beispiel die HU." : ""}</p>`}</div>
        ${erledigt.length ? `<div class="fp-block"><h3>Erledigt</h3><ul class="fp-eintraege">${erledigt.map((f) => fristZeile(f)).join("")}</ul></div>` : ""}
        ${korbHTML("fahrzeug_fristen", weg, K.fristName)}`;
    } else if (reiter === "verlauf") {
      const alle = K.verlauf(st.eintraege, a.id), arten = Object.keys(K.EINTRAG_ARTEN).filter((k) => alle.some((e) => e.art === k));
      const art = arten.includes(verlaufArt) ? verlaufArt : "";
      const liste = art ? alle.filter((e) => e.art === art) : alle;
      const weg = st.eintraege.filter((e) => e.fahrzeug_id === a.id && e.geloescht_am);
      inhalt = `<div class="fp-block"><h3>Verlauf${mit ? `<button type="button" class="fp-textknopf" data-fp-tun="eintrag" data-auto="${esc(a.id)}">+ Eintrag</button>` : ""}</h3>
          ${arten.length > 1 ? `<div class="fp-chips" role="group" aria-label="Nach Art zeigen"><button type="button" class="fp-chip" data-fp-art="" aria-pressed="${!art}">Alle</button>${arten.map((k) => `<button type="button" class="fp-chip" data-fp-art="${k}" aria-pressed="${k === art}">${esc(K.EINTRAG_ARTEN[k])}</button>`).join("")}</div>` : ""}
          ${liste.length ? `<ul class="fp-eintraege">${liste.map((e) => eintragZeile(e)).join("")}</ul>` : `<p class="fp-leer">Noch kein Eintrag. Hier steht später, was am Auto gemacht wurde.</p>`}</div>
        ${korbHTML("fahrzeug_eintraege", weg, (e) => (K.EINTRAG_ARTEN[e.art] || "") + ": " + K.eintragTitel(e))}`;
    } else if (reiter === "maengel") {
      const alle = K.maengel(st.eintraege, a.id), erl = alle.filter((e) => e.mangel_status === "erledigt").slice(0, 12);
      inhalt = `<div class="fp-block"><h3>Offen${mit ? `<button type="button" class="fp-textknopf" data-fp-tun="mangel" data-auto="${esc(a.id)}">+ Mangel melden</button>` : ""}</h3>
          ${offeneM.length ? `<ul class="fp-eintraege">${offeneM.map((e) => eintragZeile(e, true)).join("")}</ul>` : `<p class="fp-leer">Kein offener Mangel.</p>`}</div>
        ${erl.length ? `<div class="fp-block"><h3>Behoben</h3><ul class="fp-eintraege">${erl.map((e) => eintragZeile(e, true)).join("")}</ul></div>` : ""}`;
    } else {
      const t7 = um.termine7 ? um.termine7(a) : null;
      const daten = [["Marke und Modell", esc(a.marke_modell || "–")], ["Getriebe, Klasse", esc([K.getriebeName(a), a.klasse].filter(Boolean).join(", ") || "–")],
        ["Km-Stand", a.km_stand != null ? `${esc(K.kmText(a.km_stand))}${a.km_stand_am ? ` <span class="fp-unter">(${esc(K.datumDE(a.km_stand_am))})</span>` : ""}` : "–"],
        ["Fahrlehrer", esc(lehrerNamen(a) || "–")]].concat(t7 == null ? [] : [["Termine in den nächsten 7 Tagen", esc(String(t7))]]).concat(a.notiz ? [["Notiz", esc(a.notiz)]] : []);
      inhalt = `${tunKnoepfe(a.id)}
        ${`<div class="fp-block"><h3>Als Nächstes fällig<button type="button" class="fp-textknopf" data-fp-reiter="fristen">Alle Fristen</button></h3>
          ${offen.length ? `<ul class="fp-eintraege">${offen.slice(0, 3).map((f) => fristZeile(f, true)).join("")}</ul>` : `<p class="fp-leer">Keine offene Frist.</p>`}</div>
        <div class="fp-block"><h3>Offene Mängel<button type="button" class="fp-textknopf" data-fp-reiter="maengel">Alle Mängel</button></h3>
          ${offeneM.length ? `<ul class="fp-eintraege">${offeneM.slice(0, 3).map((e) => eintragZeile(e, true, true)).join("")}</ul>` : `<p class="fp-leer">Kein offener Mangel.</p>`}</div>`}
        <div class="fp-block"><h3>Auto</h3><dl class="fp-daten">${daten.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl></div>
        ${um.akteExtra ? um.akteExtra(a) : ""}`;
    }
    return um.ort === "app" ? `${kopf}${leiste}<div class="fp-seite">${ausfall}${inhalt}</div>` : `<div class="fl-innen">${kopf}${leiste}<div class="fl-inhalt">${ausfall}${inhalt}</div></div>`;
  }
  // Akte in einen Behälter zeichnen (Büro: das Blatt, App: die Seite). Bleibt aktuell, bis akteZu() gerufen wird.
  function akteIn(el, autoId, reiter) {
    akte = { el, autoId, reiter: REITER.some((r) => r[0] === reiter) ? reiter : "ueberblick", art: "" };
    if (!el._fpGebunden) { el._fpGebunden = true; binden(el); }
    akteZeichnen();
  }
  function akteZeichnen() {
    if (!akte || !akte.el) return;
    const inhalt = akte.el.querySelector(".fl-inhalt, .fp-seite"), y = inhalt ? inhalt.scrollTop : 0;
    akte.el.innerHTML = akteHTML(akte.autoId, akte.reiter, akte.art);
    const neuInhalt = akte.el.querySelector(".fl-inhalt, .fp-seite"); if (neuInhalt && y) neuInhalt.scrollTop = y;
  }
  function akteZu() { akte = null; }

  /* ================= 5. Listen ================= */
  // Büro: Zusatz-Zellen je Auto für die Tabelle der Seite „Autos“ (die Tabelle selbst baut buero.js)
  function zeileBuero(a, treffer, unterHTML) {
    const amp = ampelVon(a), n = K.naechsteFrist(st.fristen, a.id), s = n ? K.fristStand(n, heute()) : null;
    const m = K.offeneMaengel(st.eintraege, a.id).length;
    return {
      stufe: amp.stufe,
      name: `<button type="button" class="fp-auto" data-fp-auto="${esc(a.id)}" aria-label="Akte öffnen: ${esc(K.autoName(a))}"><b>${esc(K.autoName(a))}</b>${a.kennzeichen || unterHTML ? `<span class="fp-unter">${a.kennzeichen ? `<span class="fp-kz">${esc(a.kennzeichen)}</span> ` : ""}${unterHTML || ""}</span>` : ""}${treffer && treffer.length ? `<span class="fp-treffer">Treffer: ${esc(treffer.join(", "))}</span>` : ""}</button>`,
      stand: `<div class="fp-stand">${ampelHTML(amp)}<span class="fp-unter">${esc(K.STATUS[K.status(a)].name)}${n ? ", " + esc(K.fristKurz(n)) + " " + esc(s.wort === "heute fällig" ? "heute" : s.text) : ""}${m ? ", Mängel: " + m : ""}</span></div>`,
    };
  }
  // App: eigene Autos als Karten, darunter die anderen Autos der Fahrschule (nur Name, Stand, Belegung)
  function kartenHTML() {
    const w = wer(), alle = K.sortiert(alleAutos().filter((a) => a.aktiv !== false || K.status(a) === "verkauft"), st.fristen, st.eintraege, heute());
    const meine = alle.filter((a) => K.darfMit(a, w) && K.status(a) !== "verkauft"), andere = alle.filter((a) => !meine.includes(a) && a.aktiv !== false);
    if (st.fehler && !st.geladen) return `<p class="fp-meldung">${esc(st.fehler)}</p><p><button type="button" class="fp-k" data-fp-neu-laden>Noch einmal versuchen</button></p>`;
    if (!st.geladen) return `<p class="fp-leer">Autos laden …</p>`;
    const karte = (a) => {
      const amp = ampelVon(a), n = K.naechsteFrist(st.fristen, a.id), s = n ? K.fristStand(n, heute()) : null, m = K.offeneMaengel(st.eintraege, a.id).length;
      const fristSatz = !n ? "" : s.stufe === "rot" ? `<span class="fp-ampel rot">${esc(K.fristKurz(n))} ${esc(s.wort === "heute fällig" ? "heute fällig" : "überfällig " + s.text)}</span>`
        : `<span class="fp-ampel ${s.stufe === "gelb" ? "gelb" : ""}">Nächste Frist: ${esc(K.fristKurz(n))} ${esc(s.text)}</span>`;
      return `<div class="fp-karte ${amp.stufe}"><button type="button" class="fp-karte-kopf" data-fp-auto="${esc(a.id)}" aria-label="Akte öffnen: ${esc(K.autoName(a))}"><span class="fp-name"><b>${esc(K.autoName(a))}</b>${unterzeile(a)}</span>${statusHTML(a)}</button>
        <div class="fp-karte-infos">${K.status(a) === "ausgefallen" ? `<span class="fp-ampel rot">Das Auto fällt gerade aus</span>` : ""}${fristSatz}${m ? `<span class="fp-ampel gelb">${m === 1 ? "1 offener Mangel" : m + " offene Mängel"}</span>` : ""}${!fristSatz && !m && K.status(a) !== "ausgefallen" ? `<span class="fp-ampel">Alles in Ordnung</span>` : ""}</div>
        ${st.fehlt ? "" : tunKnoepfe(a.id, true)}</div>`;
    };
    return `${st.fehler ? `<p class="fp-meldung">${esc(st.fehler)}</p>` : ""}${st.fehlt ? `<p class="fp-meldung">Der Bereich „Autos“ wird gerade eingerichtet. Bald kannst du hier Einträge und Erinnerungen setzen.</p>` : ""}
      ${meine.length ? `<div class="fp-karten">${meine.map(karte).join("")}</div>` : `<p class="fp-leer">Dir ist noch kein Auto zugeordnet. Das Büro trägt ein, wer welches Auto fährt.</p>`}
      ${andere.length ? `<h3 class="fp-zwischen">Andere Autos der Fahrschule</h3><ul class="fp-andere">${andere.map((a) => `<li><span><b>${esc(K.autoName(a))}</b>${um.belegung ? `<br><span class="fp-unter">${esc(um.belegung(a) || "")}</span>` : ""}</span>${statusHTML(a)}</li>`).join("")}</ul>` : ""}`;
  }
  // Fällige Fristen (überfällig, heute, bald) der Autos, ohne entfernte und verkaufte, älteste zuerst: Zeilen { f: Frist, s: Stand (stufe, wort, text), a: Auto }
  function faelligListe() {
    return K.offeneFristen(st.fristen).map((f) => ({ f, s: K.fristStand(f, heute()), a: auto(f.fahrzeug_id) })).filter((x) => x.a && x.a.aktiv !== false && K.status(x.a) !== "verkauft" && ["rot", "gelb"].includes(x.s.stufe));
  }
  // Dieselben als kurze Liste (Büro-Startseite „Heute“ am PC)
  function faelligHTML(max) {
    const offen = faelligListe();
    return { anzahl: offen.length, rot: offen.filter((x) => x.s.stufe === "rot").length,
      html: offen.slice(0, max || 6).map((x) => `<li class="fp-eintrag ${x.s.stufe}"><span class="fp-wann">${esc(K.datumDE(x.f.faellig_am))}</span><span class="fp-was"><b>${esc(K.autoName(x.a))}: ${esc(K.fristName(x.f))}</b><span class="fp-unter"><b class="fp-wort ${x.s.stufe === "rot" ? "rot" : "gelb"}">${esc(x.s.wort)}</b> ${esc(x.s.text)}</span></span><span class="fp-neben"><button type="button" class="fp-k" data-fp-auto="${esc(x.a.id)}" data-reiter="fristen">Öffnen</button></span></li>`).join("") };
  }
  const faelligZahl = (nurMeine) => (st.fehlt ? 0 : K.faelligZahl(st.fristen, heute(), alleAutos().filter((a) => a.aktiv !== false && K.status(a) !== "verkauft" && (!nurMeine || K.darfMit(a, wer()))).map((a) => a.id)));

  /* ================= 6. Formulare =================
     spec = { titel, knopf, felder: [{ name, label, typ: text|date|zahl|select|textarea, wert, optionen: [[wert, text]], pflicht, voll, hinweis, platz }],
              speichern(werte, fehler) → true/false,  loeschen: { text, tun() } (optional),  aenderung(name, werte, form) (optional) } */
  function formHTML(spec) {
    return `<div class="fp-form">${spec.felder.map((f) => {
      const a = `name="${esc(f.name)}" id="fpF_${esc(f.name)}"${f.pflicht ? ' aria-required="true"' : ""}${f.platz ? ` placeholder="${esc(f.platz)}"` : ""}`;
      const feld = f.typ === "select" ? `<select ${a}>${f.optionen.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(f.wert == null ? "" : f.wert) ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`
        : f.typ === "textarea" ? `<textarea ${a} maxlength="2000" rows="3">${esc(f.wert || "")}</textarea>`
        : `<input ${a} type="${f.typ === "date" ? "date" : "text"}"${f.typ === "zahl" ? ' inputmode="decimal" autocomplete="off"' : ""} maxlength="${f.max || 120}" value="${esc(f.wert == null ? "" : f.wert)}">`;
      return `<label class="fp-feld${f.voll ? " voll" : ""}" data-fp-feld="${esc(f.name)}"><span>${esc(f.label)}</span>${feld}<span class="fp-hinweis" data-fp-hinweis>${esc(f.hinweis || "")}</span></label>`;
    }).join("")}<p class="fp-fehler" role="alert" data-fp-fehler></p></div>`;
  }
  function formWerte(wurzel) { const w = {}; wurzel.querySelectorAll(".fp-form [name]").forEach((x) => { w[x.name] = x.value; }); return w; }
  function formBinden(spec, wurzel) {
    if (!spec.aenderung) return;
    wurzel.addEventListener("change", (e) => { if (e.target.name) spec.aenderung(e.target.name, formWerte(wurzel), wurzel); });
  }
  // true = gespeichert (Formular schließen). Bei false steht die Meldung im Formular und die Eingaben bleiben stehen.
  async function formSenden(spec, wurzel) {
    const fehler = { text: "" }, ziel = wurzel.querySelector("[data-fp-fehler]");
    if (ziel) ziel.textContent = "";
    const gut = await spec.speichern(formWerte(wurzel), fehler);
    if (!gut && ziel) ziel.textContent = fehler.text || "Nicht gespeichert.";
    return !!gut;
  }
  const setze = (form, name, wert) => { const x = form.querySelector(`[name="${name}"]`); if (x) x.value = wert == null ? "" : wert; };
  const hinweis = (form, name, text) => { const x = form.querySelector(`[data-fp-feld="${name}"] [data-fp-hinweis]`); if (x) x.textContent = text || ""; };
  // Datum: vorhanden und in einem sinnvollen Rahmen (ein Tippfehler wie 0026 oder 2206 gäbe sonst „überfällig seit 2000 Jahren“)
  const pruefeDatum = (d, fehler, was) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) { fehler.text = "Bitte " + was + " eintragen."; return false; }
    const jahr = Number(d.slice(0, 4)), jetzt = Number(heute().slice(0, 4));
    if (jahr < 2000 || jahr > jetzt + 30) { fehler.text = "Bitte das Jahr prüfen: " + K.datumDE(d) + " kann nicht stimmen."; return false; }
    return true;
  };
  // W45 7d: Km-Stand, der nicht zum Verlauf passt (kleiner als der letzte, größer als ein späterer, mehr als 5.000 km Sprung).
  // Fahrlehrer: abgewiesen mit Erklärung (die Datenbank weist ihn ab 20261211_w45_02 ebenso ab).
  // Büro und Leitung: einmal nachfragen, beim zweiten Tipp speichern (Tacho getauscht, lange nichts eingetragen).
  let kmBestaetigt = "";
  function kmUnklar(a, km, datum, fehler, ohneId) {
    if (km == null) return false;
    const p = K.kmPruefen(st.eintraege, a.id, km, datum, ohneId);
    if (!p.art) return false;
    const w = wer();
    if (!(w && (w.alles || w.buero))) {
      fehler.text = p.text + (p.art === "sprung" ? " So einen großen Sprung trägt das Büro oder die Leitung ein. Bitte dort Bescheid sagen."
        : " Bitte Zahl und Datum prüfen. Ist ein älterer Stand falsch, bitte dem Büro Bescheid sagen.");
      return true;
    }
    const merk = [a.id, km, datum, ohneId || ""].join("|");
    if (kmBestaetigt === merk) return false;
    kmBestaetigt = merk;
    fehler.text = p.text + " Bitte prüfen. Stimmt die Zahl, tippe noch einmal auf Speichern.";
    return true;
  }

  function formEintrag(a, art, e) {
    const w = wer(), fest = art === "mangel" || art === "km";
    const felder = [];
    if (!fest) felder.push({ name: "art", label: "Was war es?", typ: "select", wert: e ? e.art : (art || "wartung"), optionen: ["wartung", "reparatur", "reifen", "schaden", "ausfall", "notiz"].map((k) => [k, K.EINTRAG_ARTEN[k]]), hinweis: !e && art === "ausfall" ? "Das Auto wird auf „ausgefallen“ gesetzt. In der Akte meldest du es mit „Wieder im Einsatz“ zurück." : "" });
    felder.push({ name: "datum", label: "Datum", typ: "date", wert: e ? e.datum : heute(), pflicht: true });
    if (art === "km") felder.push({ name: "km", label: "Km-Stand", typ: "zahl", wert: e ? e.km : "", pflicht: true, platz: a.km_stand != null ? "zuletzt " + K.zahlDE(a.km_stand) : "z. B. 48.210", max: 9 });
    else {
      felder.push({ name: "text", label: art === "mangel" ? "Was ist nicht in Ordnung?" : "Was wurde gemacht?", typ: "textarea", wert: e ? e.text : "", pflicht: true, voll: true, platz: art === "mangel" ? "z. B. Wischerblatt hinten schmiert" : "z. B. Bremsen vorn erneuert" });
      felder.push({ name: "km", label: "Km-Stand (wenn bekannt)", typ: "zahl", wert: e ? e.km : "", max: 9 });
      if (!fest) felder.push({ name: "kosten", label: "Kosten in Euro (wenn bekannt)", typ: "zahl", wert: e && e.kosten != null ? String(e.kosten).replace(".", ",") : "", max: 12 });
      if (w && w.alles && !fest) felder.push({ name: "verursacher", label: "Verursacher (sehen nur Büro und Leitung)", typ: "text", wert: e ? (st.verursacher.get(e.id) || "") : "", voll: true, max: 200 });
    }
    return {
      titel: e ? "Eintrag ändern" : art === "mangel" ? "Mangel melden" : art === "km" ? "Km eintragen" : "Eintrag", knopf: e ? "Speichern" : art === "mangel" ? "Mangel melden" : "Eintragen", felder, auto: a,
      aenderung: fest ? null : (name, werte, form) => { if (name === "art") hinweis(form, "art", !e && werte.art === "ausfall" ? "Das Auto wird auf „ausgefallen“ gesetzt. In der Akte meldest du es mit „Wieder im Einsatz“ zurück." : ""); },
      loeschen: e && K.darfEintragAendern(e, w) ? { text: "Löschen", tun: () => loeschen("fahrzeug_eintraege", e, "Eintrag") } : null,
      speichern: async (werte, fehler) => {
        const artNeu = fest ? art : werte.art;
        if (!pruefeDatum(werte.datum, fehler, "ein Datum")) return false;
        if (werte.datum > heute()) { fehler.text = "Das Datum liegt in der Zukunft. Für später bitte eine Erinnerung anlegen."; return false; }
        const km = K.zahlAus(werte.km), kosten = K.zahlAus(werte.kosten);
        if (isNaN(km) || (km != null && (km % 1 || km > 2000000))) { fehler.text = "Bitte den Km-Stand als ganze Zahl eintragen."; return false; }
        if (artNeu === "km" && km == null) { fehler.text = "Bitte den Km-Stand eintragen."; return false; }
        if (km != null && km < 1) { fehler.text = "Bitte den Km-Stand eintragen (mehr als 0)."; return false; }
        if ((!e || km !== e.km || werte.datum !== e.datum) && kmUnklar(a, km, werte.datum, fehler, e && e.id)) return false;
        if (isNaN(kosten)) { fehler.text = "Bitte die Kosten als Zahl eintragen, zum Beispiel 412,50."; return false; }
        const text = String(werte.text || "").trim();
        if (artNeu !== "km" && !text) { fehler.text = "Bitte kurz beschreiben."; return false; }
        const zeile = { art: artNeu, datum: werte.datum, km, text: artNeu === "km" ? null : text, kosten: fest ? null : kosten };
        let id = e && e.id;
        const gut = await schreibe(async () => {
          const r = e ? await tab("fahrzeug_eintraege").update(zeile).eq("id", e.id).select("id") : await tab("fahrzeug_eintraege").insert(Object.assign({ fahrzeug_id: a.id, fahrschule_id: a.fahrschule_id }, zeile)).select("id");
          if (!r.error && r.data && r.data[0]) id = r.data[0].id;
          return r;
        }, fehler);
        if (!gut) return false;
        if (w && w.alles && !fest && "verursacher" in werte && id) {
          const v = String(werte.verursacher || "").trim(), alt = e ? (st.verursacher.get(e.id) || "") : "";
          if (v !== alt && !(await schreibe(() => (v ? tab("fahrzeug_eintrag_verursacher").upsert({ eintrag_id: id, fahrschule_id: a.fahrschule_id, verursacher: v }, { onConflict: "eintrag_id" }).select("eintrag_id") : tab("fahrzeug_eintrag_verursacher").delete().eq("eintrag_id", id).select("eintrag_id").then((r) => (r.error ? r : { data: [1] }))), { text: "" }))) {
            // Der Eintrag selbst ist gespeichert: Fenster schließen (sonst entstünde beim zweiten Tipp ein Doppel), aber deutlich sagen, was fehlt
            um.melde("Der Eintrag ist gespeichert. Der Verursacher wurde nicht gespeichert – bitte den Eintrag öffnen und noch einmal eintragen.", true);
            neu();
            return true;
          }
        }
        um.melde(e ? "Gespeichert." : artNeu === "mangel" ? "Mangel gemeldet." : artNeu === "km" ? "Km-Stand eingetragen." : "Eingetragen.");
        neu();
        return true;
      },
    };
  }
  // Die Ampel wird immer spätestens 30 Tage vorher gelb; wählbar ist nur, ob sie früher gelb werden soll
  const ERINNERN = [["30,7", "30 Tage vorher (üblich)"], ["60,30,7", "60 Tage vorher"], ["90,30,7", "90 Tage vorher"]];
  function formFrist(a, f) {
    const w = wer(), arten = K.fristArtenFuer(w);
    const art0 = f ? f.art : "eigene", erin = f ? (f.erinnern_tage || []).join(",") : "30,7";
    const lehrer = ((um.lehrer && um.lehrer()) || []).filter((l) => l.name);
    return {
      titel: f ? "Frist ändern" : "Frist oder Erinnerung", knopf: f ? "Speichern" : "Anlegen", auto: a,
      felder: [
        { name: "art", label: "Art", typ: "select", wert: art0, optionen: (arten.includes(art0) ? arten : arten.concat(art0)).map((k) => [k, K.FRIST_ARTEN[k].name]), hinweis: K.FRIST_ARTEN[art0].hinweis },
        { name: "titel", label: "Bezeichnung", typ: "text", wert: f ? f.titel : "", pflicht: true, platz: "z. B. Ölwechsel", max: 120 },
        { name: "faellig_am", label: "Fällig am", typ: "date", wert: f ? f.faellig_am : "", pflicht: true },
        { name: "intervall_monate", label: "Wiederholen alle … Monate", typ: "zahl", wert: f ? (f.intervall_monate || "") : "", hinweis: "Leer lassen = einmalig.", max: 3 },
        { name: "erinnern", label: "Erinnern", typ: "select", wert: erin, optionen: ERINNERN.some((x) => x[0] === erin) ? ERINNERN : ERINNERN.concat([[erin, erin.split(",").join(", ") + " Tage vorher"]]) },
        { name: "verantwortlich", label: "Zuständig", typ: "select", wert: f ? (f.verantwortlich || "") : "", optionen: [["", "Büro"]].concat(lehrer.map((l) => [l.id, l.name])) },
        { name: "notiz", label: "Notiz (wenn nötig)", typ: "textarea", wert: f ? f.notiz : "", voll: true },
      ],
      aenderung: (name, werte, form) => {
        if (name !== "art") return;
        const art = K.FRIST_ARTEN[werte.art] || K.FRIST_ARTEN.eigene;
        hinweis(form, "art", art.hinweis);
        const bisher = String(werte.titel || "").trim();
        if (!bisher || Object.values(K.FRIST_ARTEN).some((x) => x.name === bisher)) setze(form, "titel", werte.art === "eigene" ? "" : art.name);
        if (!f) setze(form, "intervall_monate", art.intervall || ""); // nur ein Vorschlag, bleibt änderbar
      },
      loeschen: f && K.darfFristAendern(f, w) ? { text: "Löschen", tun: () => loeschen("fahrzeug_fristen", f, "Frist") } : null,
      speichern: async (werte, fehler) => {
        const titel = String(werte.titel || "").trim();
        if (!titel) { fehler.text = "Bitte eine Bezeichnung eintragen."; return false; }
        if (!pruefeDatum(werte.faellig_am, fehler, "das Datum „Fällig am“")) return false;
        const iv = K.zahlAus(werte.intervall_monate);
        if (isNaN(iv) || (iv != null && (iv % 1 || iv < 1 || iv > 120))) { fehler.text = "Bitte bei „Wiederholen“ eine ganze Zahl von 1 bis 120 eintragen oder das Feld leer lassen."; return false; }
        const zeile = { art: werte.art, titel, faellig_am: werte.faellig_am, intervall_monate: iv, erinnern_tage: String(werte.erinnern || "").split(",").filter(Boolean).map(Number), verantwortlich: werte.verantwortlich || null, notiz: String(werte.notiz || "").trim() || null };
        const gut = await schreibe(() => (f ? tab("fahrzeug_fristen").update(zeile).eq("id", f.id).select("id") : tab("fahrzeug_fristen").insert(Object.assign({ fahrzeug_id: a.id, fahrschule_id: a.fahrschule_id }, zeile)).select("id")), fehler);
        if (!gut) return false;
        um.melde(f ? "Gespeichert." : "Angelegt. Die Erinnerung erscheint rechtzeitig bei den Autos.");
        neu();
        return true;
      },
    };
  }

  /* ================= 7. Ereignisse ================= */
  // Ein Klick-Verteiler für einen Bereich (Tabelle, Karten, Akte). oeffne(autoId, reiter) zeigt die Akte (kommt von der Seite).
  function binden(wurzel, oeffne) {
    wurzel.addEventListener("click", (ev) => {
      const t = ev.target.closest("[data-fp-auto],[data-fp-tun],[data-fp-reiter],[data-fp-erledigt],[data-fp-einsatz],[data-fp-offen],[data-fp-frist],[data-fp-eintrag],[data-fp-mangel],[data-fp-art],[data-fp-zurueck],[data-fp-endgueltig],[data-fp-zu],[data-fp-neu-laden]");
      if (!t || !wurzel.contains(t)) return;
      const d = t.dataset;
      if ("fpZu" in d) { if (um.akteZu) um.akteZu(); return; }
      if ("fpNeuLaden" in d) { laden(true).then(() => um.neu && um.neu()); return; }
      if ("fpReiter" in d) { if (akte) { akte.reiter = d.fpReiter; akteZeichnen(); const r = akte.el.querySelector(`.fp-reiter [data-fp-reiter="${d.fpReiter}"]`); if (r) r.focus({ preventScroll: true }); } return; }
      if ("fpArt" in d) { if (akte) { akte.art = d.fpArt; akteZeichnen(); } return; }
      if ("fpAuto" in d) { const o = oeffne || (um && um.akteOeffnen); if (o) o(d.fpAuto, d.reiter || "ueberblick"); return; }
      if ("fpTun" in d) { const a = auto(d.auto); if (!a) return; um.formular(d.fpTun === "frist" ? formFrist(a, null) : formEintrag(a, d.fpTun === "eintrag" ? "" : d.fpTun, null)); return; }
      if (t.disabled) return;
      const sperren = async (fn) => { t.disabled = true; try { await fn(); } finally { if (t.isConnected) t.disabled = false; } }; // Doppel-Tipp
      const f = (id) => st.fristen.find((x) => x.id === id), e = (id) => st.eintraege.find((x) => x.id === id);
      if ("fpEinsatz" in d) { const a = auto(d.fpEinsatz); if (a) sperren(() => wiederImEinsatz(a)); return; }
      if ("fpErledigt" in d) { const x = f(d.fpErledigt); if (x) sperren(() => fristErledigen(x)); return; }
      if ("fpOffen" in d) { const x = f(d.fpOffen); if (x) sperren(() => fristOffen(x)); return; }
      if ("fpFrist" in d) { const x = f(d.fpFrist), a = x && auto(x.fahrzeug_id); if (a) um.formular(formFrist(a, x)); return; }
      if ("fpEintrag" in d) { const x = e(d.fpEintrag), a = x && auto(x.fahrzeug_id); if (a) um.formular(formEintrag(a, x.art === "mangel" || x.art === "km" ? x.art : "", x)); return; }
      if ("fpMangel" in d) { const x = e(d.fpMangel); if (x) sperren(() => mangelStand(x, d.stand)); return; }
      if ("fpZurueck" in d) { sperren(() => zurueckholen(d.tab, d.fpZurueck)); return; }
      if ("fpEndgueltig" in d) { sperren(() => endgueltig(d.tab, d.fpEndgueltig)); return; }
    });
  }

  W.FP = {
    start(umgebung) { um = umgebung; return W.FP; },
    laden, vergessen, binden,
    akteHTML, akteIn, akteZeichnen, akteZu, akteOffen: () => (akte ? akte.autoId : null),
    zeileBuero, kartenHTML, faelligListe, faelligHTML, faelligZahl,
    formHTML, formBinden, formSenden, formEintrag, formFrist,
    stand: () => st, ampel: ampelVon,
    suche: (q) => K.suche(q, alleAutos(), st.fristen, st.eintraege),
    filtern: (autos, filter) => K.filtern(autos, filter, st.fristen, heute()),
    sortiert: (autos) => K.sortiert(autos, st.fristen, st.eintraege, heute()),
    zusammenfassung: (autos) => K.zusammenfassung(autos, st.fristen, st.eintraege, heute()),
  };
})(window);
