/* Kompass Büro – Online-Anmeldung (Runde 2, Team T2).
   Schüler füllen anmelden.html selbst aus (Link und QR-Code je Fahrschule). Die Anmeldung landet hier als „Neue Anmeldung“.
   - Seite #anmeldungen: Kacheln, Reiter Neu | Übernommen | Papierkorb, je Anmeldung Ansehen/Ändern, Übernehmen (ein Klick), Ablehnen (Papierkorb, rückgängig).
   - Übernehmen legt den Schüler mit derselben Anlage-Logik an wie „+ Schüler anlegen“ (schuelerDialog in buero.js, mit Vorgabe); Dubletten-Hinweis wie im CSV-Import (BImport).
   - Einstellungen › „Online-Anmeldung“: Link an/aus, kopieren, QR-Code ansehen und herunterladen, neuer Link. Standard: AUS.
   - Ausbildungsvertrag (ENTWURF): vorbereiten, Links für Schüler und Eltern (unter 18), PDF laden, in der Schüler-Akte ablegen.
     Solange VERTRAG_FUER_ALLE false ist, sieht nur der Super-Admin diesen Teil.
   Datenbank: supabase/migrations/20261221_r2_t2_01_anmeldung.sql. Fehlt sie, erscheint nur ein Hinweis „Datenbank noch nicht bereit“.
   Server: supabase/functions/public-anmeldung (PDF-Erzeugung und Ablage). */
(function () {
  "use strict";
  const W = window;
  // Schalter wie RECHTSTEXTE_FUER_ALLE. An allen Stellen gleich umstellen: anmelden.html, diese Datei, public-anmeldung/regeln.ts, SQL vertrag_fuer_alle().
  const VERTRAG_FUER_ALLE = false;
  const BASIS = "https://serband1995-hue.github.io/Fahrlehrer-Kompass-/anmelden.html";
  const ROLLEN = ["buero", "fahrschule_admin", "super_admin"];
  const AN = { da: null, fs: null, liste: [], vertraege: [], link: null, am: 0, laeuft: false, fehler: "", dubl: null };
  const hat = (f) => typeof f === "function";
  const darf = () => !!(S && S.profil && ROLLEN.includes(S.profil.rolle));
  const vertragSichtbar = () => VERTRAG_FUER_ALLE || !!(S && S.profil && S.profil.rolle === "super_admin");
  const fehltTabelle = (err) => { const m = String((err && (err.message || err.code)) || ""); return /anmeldungen|anmelde_links|anmelde_vertraege|anmeldung_/.test(m) && /does not exist|schema cache|Could not find|42P01|PGRST20[25]/i.test(m); };
  const KLASSE_NAME = () => Object.fromEntries((typeof KLASSEN !== "undefined" ? KLASSEN : []).map(([k, n]) => [k, n]));
  const SY = {
    schueler: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.5-3.4 2.7-5 5.5-5s5 1.6 5.5 5"/><circle cx="17.5" cy="9" r="2.4"/><path d="M16.5 14.2c2.4-.3 4 1.2 4.5 4.3"/>',
    haken: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    korb: '<path d="M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  };
  const name = (a) => `${a.vorname} ${a.nachname}`.trim();
  const alter = (iso) => { const g = String(iso || "").slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(g)) return null; const h = KR.todayISO(); return +h.slice(0, 4) - +g.slice(0, 4) - (h.slice(5) < g.slice(5) ? 1 : 0); };
  const zeitDE = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) + " Uhr"; };
  const tagBerlin = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(d); };

  /* ---------- Laden ---------- */
  const VERTRAG_SPALTEN = "id,anmeldung_id,status,eltern_noetig,eltern_bis,schueler_unterschrieben_am,eltern_unterschrieben_am,eltern_name,dokument_id,pdf_am,text_version,erstellt_am";
  const SPALTEN = "id,fahrschule_id,status,vorname,nachname,geburtsdatum,telefon,email,strasse,plz,ort,klasse,vorbesitz,nachricht,datenschutz_am,eingegangen_am,schueler_id,uebernommen_am,geloescht_am,geaendert_am"; // ohne ip_hash (für das Büro gesperrt)
  async function laden(erzwingen) {
    if (!darf() || !S.fsId || AN.laeuft) return false;
    if (!erzwingen && AN.fs === S.fsId && Date.now() - AN.am < 120000) return false;
    AN.laeuft = true;
    AN.am = Date.now(); // auch bei Fehler: höchstens alle 2 Minuten neu versuchen (sonst Abruf und Neuzeichnen jede Sekunde)
    const fs = S.fsId;
    try {
      const res = await alleSeiten(() => supa.from("anmeldungen").select(SPALTEN).eq("fahrschule_id", fs).order("eingegangen_am", { ascending: false }).order("id"));
      if (S.fsId !== fs) return false;
      if (res.error) {
        if (fehltTabelle(res.error)) { AN.da = false; AN.liste = []; AN.fs = fs; AN.fehler = ""; return true; }
        AN.fehler = typeof dbFehlerText === "function" ? dbFehlerText(res.error) : String(res.error.message || ""); return false; // alter Stand bleibt stehen
      }
      AN.da = true; AN.fehler = "";
      const vor = JSON.stringify([AN.liste.map((a) => [a.id, a.status, a.geaendert_am]), AN.vertraege.map((v) => [v.id, v.status, v.dokument_id, v.liegtBei])]);
      AN.liste = res.data || [];
      if (vertragSichtbar()) {
        const v = await supa.from("anmelde_vertraege").select(VERTRAG_SPALTEN).eq("fahrschule_id", fs);
        AN.vertraege = v.error ? [] : (v.data || []);
        // Bei wem liegt das PDF? Nach „Zurück auf neu“ und erneutem Übernehmen gehört die alte dokument_id noch zum früheren Schüler
        const ids = AN.vertraege.map((x) => x.dokument_id).filter(Boolean);
        const d = ids.length ? await alleSeiten(() => supa.from("schueler_dokumente").select("id,schueler_id").eq("fahrschule_id", fs).eq("art", "vertrag").is("geloescht_am", null).order("id")) : { data: [] };
        AN.vertraege.forEach((x) => { x.liegtBei = x.dokument_id ? ((d.data || []).find((y) => y.id === x.dokument_id) || {}).schueler_id || null : null; });
      } else AN.vertraege = [];
      const l = await supa.from("anmelde_links").select("*").eq("fahrschule_id", fs).maybeSingle();
      AN.link = l.error ? null : (l.data || null);
      AN.fs = fs; AN.am = Date.now();
      AN.dubl = null;
      return vor !== JSON.stringify([AN.liste.map((a) => [a.id, a.status, a.geaendert_am]), AN.vertraege.map((v) => [v.id, v.status, v.dokument_id, v.liegtBei])]);
    } catch (e) { AN.fehler = "Anmeldungen gerade nicht abrufbar."; return false; }
    finally { AN.laeuft = false; }
  }
  // Hinweiszeile oben auf „Schüler“ und „Heute“ (Anmeldungen sind eine Unterseite von „Schüler“, kein eigener Punkt in der Leiste)
  function hinweis() {
    const n = AN.da === true && AN.fs === S.fsId ? AN.liste.filter((a) => a.status === "neu").length : 0;
    return n ? `<p class="an-hinweis"><a class="knopf klein haupt" href="#anmeldungen">${n} neue ${n === 1 ? "Anmeldung" : "Anmeldungen"} ansehen</a><span class="leise klein"> Schüler, die sich online angemeldet haben</span></p>` : "";
  }
  const sichtbar = () => darf() && AN.da !== false; // gleich da (die Leiste springt nicht); fehlt die Tabelle, verschwindet der Punkt nach dem ersten Laden
  const zaehler = () => (AN.da === true && AN.fs === S.fsId ? AN.liste.filter((a) => a.status === "neu").length || "" : "");
  // Zähler in der Leiste schon vor dem ersten Öffnen der Seite: erst wenn die Büro-Daten geladen sind, dann alle 2 Minuten leise nachladen
  setInterval(() => {
    if (!S || !S.geladenAm || !darf() || document.hidden || AN.laeuft) return;
    const neu = AN.fs !== S.fsId;
    if (Date.now() - AN.am < (neu ? 0 : 120000) || (neu && AN.fehler && Date.now() - AN.am < 120000)) return;
    laden(true).then((geaendert) => { if ((neu || geaendert) && !document.querySelector("dialog[open]") && !W.__anBeschaeftigt && ["heute", "schueler", "anmeldungen"].includes(document.body.dataset.bereich)) zeichne(); }); // nur dort, wo Hinweis/Liste stehen: andere Seiten (z. B. Einstellungen mit Eingaben) nie unter den Händen neu zeichnen
  }, 1000);

  /* ---------- Dubletten (wie im CSV-Import) ---------- */
  // Dublette zwischen zwei NEUEN Anmeldungen (z. B. jemand meldet sich zweimal mit anderer Schreibweise an, oder ein Fremder nutzt die Daten eines anderen)
  function zwischen(a) {
    const ziff = (t) => String(t || "").replace(/\D/g, "").slice(-9), nm = (x) => (name(x) + "|" + String(x.geburtsdatum).slice(0, 10)).toLowerCase();
    for (const o of AN.liste) {
      if (o.id === a.id || o.status !== "neu") continue;
      if (nm(o) === nm(a)) return { grund: "Name und Geburtsdatum", mit: name(o) + " (andere Anmeldung)" };
      if (ziff(a.telefon).length >= 7 && ziff(o.telefon) === ziff(a.telefon)) return { grund: "Telefonnummer", mit: name(o) + " (andere Anmeldung)" };
      if (o.email && o.email === a.email) return { grund: "E-Mail", mit: name(o) + " (andere Anmeldung)" };
    }
    return null;
  }
  // Rückgabe: Treffer-Objekt, null = geprüft und nichts gefunden, undefined = Prüfung nicht möglich (fehlt oder wirft)
  function dublette(a) {
    if (!W.BImport || !hat(W.BImport.dublettenPruefen)) return undefined;
    const z = { nr: 1, fehler: [], name: name(a), telefon: a.telefon || "", email: a.email || "", geburtsdatum: String(a.geburtsdatum || "").slice(0, 10), bewerbernummer: "", kundennummer: "" };
    try { W.BImport.dublettenPruefen([z]); } catch (e) { return undefined; }
    return z.dublette || null;
  }

  /* ---------- Seite ---------- */
  const gewaehlt = new Set(); // markiert im Papierkorb
  function reiter() { const m = location.hash.match(/[?&]reiter=([a-z]+)/); return m && ["neu", "uebernommen", "abgelehnt"].includes(m[1]) ? m[1] : "neu"; }
  const vertragVon = (a) => AN.vertraege.find((v) => v.anmeldung_id === a.id) || null;
  function vertragMarke(v) {
    if (!v) return "";
    if (v.status === "unterschrieben") return `<span class="marke-pill gruen">Vertrag unterschrieben</span>`;
    const teile = []; teile.push(v.schueler_unterschrieben_am ? "Schüler ✓" : "Schüler offen"); if (v.eltern_noetig) teile.push(v.eltern_unterschrieben_am ? "Eltern ✓" : "Eltern offen");
    return `<span class="marke-pill gelb">Vertrag: ${esc(teile.join(", "))}</span>`;
  }
  function renderAnmeldungen() {
    if (!darf()) return `<p class="leer">Anmeldungen sehen nur Büro und Leitung.</p>`;
    if (AN.da === null || AN.fs !== S.fsId) {
      if (AN.fehler && !AN.laeuft) return `<div class="karte"><p class="fl-warnung">Anmeldungen gerade nicht abrufbar: ${esc(AN.fehler)}</p><button class="knopf haupt" type="button" id="anNochmal">Erneut laden</button></div>`;
      laden(true).then(() => { if (document.body.dataset.bereich === "anmeldungen") zeichne(); });
      return `<p class="leer">Anmeldungen werden geladen …</p>`;
    }
    if (AN.da === false) return `<div class="karte"><p class="leer">Datenbank noch nicht bereit (Online-Anmeldung). Sobald sie eingespielt ist, erscheinen die Anmeldungen hier.</p></div>`;
    const r = reiter(), L = AN.liste;
    const neu = L.filter((a) => a.status === "neu"), uebern = L.filter((a) => a.status === "uebernommen"), weg = L.filter((a) => a.status === "abgelehnt");
    const vor30 = KR.addDaysISO(KR.todayISO(), -30);
    const uebern30 = uebern.filter((a) => tagBerlin(a.uebernommen_am || a.geaendert_am) >= vor30).length;
    const an = !!(AN.link && AN.link.aktiv);
    const kacheln = bdKachelReihe(
      bdKachel({ id: "an-neu", href: "#anmeldungen?reiter=neu", symbol: SY.schueler, name: "Neue Anmeldungen", wert: String(neu.length), hinweis: "Online angemeldet, noch nicht in der Schülerliste." }) +
      bdKachel({ id: "an-uebern", href: "#anmeldungen?reiter=uebernommen", symbol: SY.haken, name: "Übernommen (30 Tage)", wert: String(uebern30) }) +
      bdKachel({ id: "an-weg", href: "#anmeldungen?reiter=abgelehnt", symbol: SY.korb, name: "Im Papierkorb", wert: String(weg.length), hinweis: "Abgelehnte Anmeldungen. Nach 7 Tagen für immer weg." }) +
      bdKachel({ id: "an-link", href: "#einstellungen?thema=anmeldung", symbol: SY.link, name: "Online-Anmeldung", wert: an ? "An" : "Aus", hinweis: "Link und QR-Code stehen in den Einstellungen." }));
    const tab = (id, t, n) => `<a class="tab" href="#anmeldungen?reiter=${id}"${r === id ? ' aria-current="page"' : ""}>${t}${n ? ` <span class="zahl">${n}</span>` : ""}</a>`;
    const liste = r === "neu" ? neu : r === "uebernommen" ? uebern : weg;
    const KN = KLASSE_NAME();
    const zeilen = liste.map((a) => {
      const d = r === "neu" ? (dublette(a) || zwischen(a)) : null, v = vertragSichtbar() ? vertragVon(a) : null, al = alter(a.geburtsdatum);
      const marken = [d ? `<span class="marke-pill gelb" title="${esc(`Gleicher ${d.grund} wie ${d.mit}`)}">Schon da? ${esc(d.grund)}: ${esc(d.mit)}</span>` : "", al != null && al < 18 ? `<span class="marke-pill gelb">unter 18</span>` : "", vertragMarke(v)].filter(Boolean).join(" ");
      const aktion = r === "neu"
        ? `<button class="knopf klein haupt" type="button" data-an-uebernehmen="${esc(a.id)}">Übernehmen</button><button class="knopf klein" type="button" data-an-ansehen="${esc(a.id)}">Ansehen / ändern</button><button class="knopf klein" type="button" data-an-ablehnen="${esc(a.id)}">Ablehnen</button>`
        : r === "uebernommen"
          ? `${W.BVertrag && BVertrag.da() && a.schueler_id && S.schueler.some((s) => s.id === a.schueler_id) && !(v && v.status === "unterschrieben") ? `<a class="knopf klein haupt" href="${akteLink(a.schueler_id, "vertrag")}">Vertrag</a>` : ""}<button class="knopf klein" type="button" data-an-ansehen="${esc(a.id)}">Ansehen</button><button class="knopf klein" type="button" data-an-zurueck="${esc(a.id)}">Zurück auf „neu“</button>`
          : `<button class="knopf klein" type="button" data-an-ansehen="${esc(a.id)}">Ansehen</button><button class="knopf klein haupt" type="button" data-an-holen="${esc(a.id)}">Wiederherstellen</button><button class="knopf klein gefahr" type="button" data-an-weg="${esc(a.id)}">Endgültig löschen</button>`;
      return `<tr data-an-zeile="${esc(a.id)}">
        <td>${r === "abgelehnt" ? pkKasten(a.id, "Anmeldung von " + name(a), gewaehlt) : ""}<b>${esc(name(a))}</b><div class="unter">${esc(datumDE(String(a.geburtsdatum).slice(0, 10)))}${al != null ? ` (${al} Jahre)` : ""}</div></td>
        <td class="nur-breit">${esc(a.telefon || "")}<div class="unter">${esc(a.email || "")}</div></td>
        <td>${esc(KN[a.klasse] || a.klasse)}${(a.vorbesitz || []).length ? `<div class="unter">hat: ${esc(a.vorbesitz.join(", "))}</div>` : ""}</td>
        <td class="zeitspalte">${esc(zeitDE(a.eingegangen_am))}${r === "abgelehnt" ? `<div class="unter">${esc(pkRestText(a.geloescht_am))}</div>` : ""}${marken ? `<div class="unter an-marken">${marken}</div>` : ""}</td>
        <td class="aktionen"><div class="aktionen-box">${aktion}</div></td></tr>`;
    }).join("");
    const leer = { neu: "Keine neuen Anmeldungen.", uebernommen: "Noch nichts übernommen.", abgelehnt: "Der Papierkorb ist leer." }[r];
    return `<p class="an-zurueck"><a href="#schueler">‹ Zur Schülerliste</a></p>${kacheln}
      <div class="karte an-karte">
        <div class="tabs an-reiter" role="tablist" aria-label="Anmeldungen">${tab("neu", "Neu", neu.length)}${tab("uebernommen", "Übernommen", uebern.length)}${tab("abgelehnt", "Papierkorb", weg.length)}</div>
        ${AN.fehler ? `<p class="fl-warnung">${esc(AN.fehler)}</p>` : ""}
        ${r === "abgelehnt" && liste.length ? pkLeisteHTML(true) : ""}
        ${liste.length ? `<table class="tabelle an-tabelle" data-csv="Anmeldungen"><thead><tr><th>Name</th><th class="nur-breit">Kontakt</th><th>Klasse</th><th>Eingegangen</th><th></th></tr></thead><tbody>${zeilen}</tbody></table>` : `<p class="leer">${leer}</p>`}
        ${!an && !L.length ? `<p class="leise klein">Die Online-Anmeldung ist ausgeschaltet. Einschalten, Link und QR-Code: <a href="#einstellungen?thema=anmeldung">Einstellungen › Online-Anmeldung</a>.</p>` : ""}
        <p class="leise klein">„Übernehmen“ legt den Schüler in der Schülerliste an (Fahrlehrer wählst du danach in der Akte). „Ablehnen“ legt die Anmeldung in den Papierkorb. Dort kannst du sie 7 Tage lang zurückholen, danach ist sie für immer weg.</p>
      </div>`;
  }
  function bindeAnmeldungen(ziel) {
    const n = ziel.querySelector("#anNochmal"); if (n) n.addEventListener("click", () => { AN.fehler = ""; AN.da = null; zeichne(); });
    const nach = (sel, fn) => ziel.querySelectorAll(sel).forEach((b) => b.addEventListener("click", () => fn(b.dataset[Object.keys(b.dataset).find((k) => k.startsWith("an"))])));
    nach("[data-an-uebernehmen]", (id) => uebernehmen(id, true)); nach("[data-an-ansehen]", dialog); nach("[data-an-ablehnen]", ablehnen);
    nach("[data-an-holen]", holen); nach("[data-an-zurueck]", zurueckAufNeu); nach("[data-an-weg]", (id) => endgueltig([id]));
    pkLeisteBinden(ziel, { gewaehlt, zurueckGeht: () => true, zurueck: vieleHolen, weg: endgueltig, fertig: () => { if (document.body.dataset.bereich === "anmeldungen") zeichne(); } });
  }

  /* ---------- Ändern, ablehnen, zurückholen ---------- */
  const findA = (id) => AN.liste.find((a) => a.id === id);
  async function setze(id, werte, bedingung) {
    let q = supa.from("anmeldungen").update(werte).eq("id", id);
    if (bedingung) for (const [k, v] of Object.entries(bedingung)) q = v === null ? q.is(k, null) : q.eq(k, v);
    const res = await q.select(SPALTEN); // nie „*“: ip_hash ist für das Büro gesperrt
    if (res.error) { toast("Nicht gespeichert: " + (typeof dbFehlerText === "function" ? dbFehlerText(res.error) : res.error.message), true); return null; }
    if (!res.data || !res.data.length) { toast("Das hat sich inzwischen geändert (anderer PC?). Die Liste wird neu geladen.", true); await laden(true); zeichne(); return null; }
    const i = AN.liste.findIndex((a) => a.id === id); if (i >= 0) AN.liste[i] = res.data[0];
    return res.data[0];
  }
  async function ablehnen(id) {
    const a = findA(id); if (!a) return;
    const z = await setze(id, { status: "abgelehnt", geloescht_am: new Date().toISOString() }, { status: "neu" }); if (!z) return;
    zeichne();
    toastUndo(`Anmeldung von ${name(a)} abgelehnt (liegt im Papierkorb)`, async () => { await setze(id, { status: "neu", geloescht_am: null }, { status: "abgelehnt" }); zeichne(); });
  }
  async function holen(id) {
    const a = findA(id); if (!a) return;
    if (!(await setze(id, { status: "neu", geloescht_am: null }, { status: "abgelehnt" }))) return;
    zeichne(); toast(`${name(a)} ist wieder bei den neuen Anmeldungen`);
  }
  async function vieleHolen(ids) {
    let n = 0;
    for (const id of ids) { if (await setze(id, { status: "neu", geloescht_am: null }, { status: "abgelehnt" })) { n++; gewaehlt.delete(id); } }
    zeichne(); if (n === ids.length) toast(n === 1 ? "1 Anmeldung ist wieder bei „Neu“" : `${n} Anmeldungen sind wieder bei „Neu“`);
    else toast(`${n} wieder bei „Neu“, ${ids.length - n} nicht (inzwischen geändert)`, true);
  }
  async function endgueltig(ids, leeren) {
    if (!ids.length || !(await pkFrageWeg(ids.length, ["Anmeldung", "Anmeldungen"], leeren, findA(ids[0]) ? "Die Anmeldung von " + name(findA(ids[0])) : ""))) return;
    const res = await supa.rpc("anmeldungen_endgueltig_loeschen", { p_ids: ids });
    if (res.error) { toast("Nicht gelöscht: " + (typeof dbFehlerText === "function" ? dbFehlerText(res.error) : res.error.message), true); return; }
    const weg = new Set(res.data || []); AN.liste = AN.liste.filter((a) => !weg.has(a.id)); weg.forEach((id) => gewaehlt.delete(id));
    if (weg.size < ids.length) { await laden(true); toast(`${weg.size} endgültig gelöscht, ${ids.length - weg.size} nicht (inzwischen geändert).`, true); }
    else toast(weg.size === 1 ? "Endgültig gelöscht" : `${weg.size} Anmeldungen endgültig gelöscht`);
    zeichne();
  }
  async function zurueckAufNeu(id) {
    const a = findA(id); if (!a) return;
    if (!(await bestaetige("Zurück auf „neu“", `Die Anmeldung von ${name(a)} wird wieder als neu geführt.\nDer Schüler in der Schülerliste bleibt bestehen und wird nicht gelöscht.`, "Ja, zurücksetzen"))) return;
    if (!(await setze(id, { status: "neu", schueler_id: null, uebernommen_am: null }, { status: "uebernommen" }))) return;
    zeichne(); toast("Zurückgesetzt. Die Anmeldung steht wieder bei „Neu“.");
  }

  /* ---------- Übernehmen: gleiche Anlage-Logik wie „+ Schüler anlegen“ ---------- */
  async function uebernehmen(id, direkt) {
    const a = findA(id); if (!a || a.status !== "neu") return;
    if (!hat(W.schuelerDialog) && typeof schuelerDialog !== "function") { toast("Schüler anlegen ist gerade nicht verfügbar.", true); return; }
    const d = dublette(a);
    if (d && !(await bestaetige("Schüler schon vorhanden?", `${name(a)}: ${d.grund} wie bei ${d.mit}.\nTrotzdem als neuen Schüler anlegen?`, "Ja, anlegen", "Nein, nachsehen"))) return;
    const notiz = ("Online-Anmeldung " + datumDE(tagBerlin(a.eingegangen_am)) + (a.nachricht ? ": " + a.nachricht.replace(/\s+/g, " ") : "")).slice(0, 500);
    const v = vertragVon(a), vertragAm = v && v.status === "unterschrieben" ? tagBerlin(v.eltern_unterschrieben_am || v.schueler_unterschrieben_am) : "";
    const vorgabe = {
      werte: { name: name(a), telefon: a.telefon, email: a.email, strasse: a.strasse, plz: a.plz, ort: a.ort, klasse: a.klasse, vorbesitz: (a.vorbesitz || []).slice(), buero_notiz: notiz, vertrag_am: vertragAm },
      geburtsdatum: String(a.geburtsdatum).slice(0, 10), dublettenGefragt: d !== undefined, // Telefon, E-Mail, Name+Geburtsdatum wurden oben schon geprüft: keine zweite Rückfrage
      vorAnlegen: async () => { // frisch nachsehen: nicht zwei Schüler aus einer Anmeldung (zweiter PC, inzwischen abgelehnt/übernommen)
        const r = await supa.from("anmeldungen").select("id,status").eq("id", id).maybeSingle();
        if (!r.error && r.data && r.data.status === "neu") return true;
        toast(r.error ? "Die Anmeldung konnte nicht geprüft werden. Es wurde nichts angelegt." : "Diese Anmeldung wurde inzwischen übernommen oder abgelehnt. Es wurde kein Schüler angelegt.", true);
        await laden(true); zeichne(); return false;
      },
      nachAnlegen: async (s) => {
        const z = await setze(id, { status: "uebernommen", schueler_id: s.id, uebernommen_am: new Date().toISOString() }, { status: "neu" });
        if (!z) return;
        if (W.BVertrag) await BVertrag.ausAnmeldung(s, a); // R4 C: Vorname, Nachname und Geburtsdatum für den Ausbildungsvertrag
        await laden(true); const vv = vertragVon(a); // frischer Stand (der Vertrag kann inzwischen fertig sein)
        if (vv && vv.status === "unterschrieben") { const r = await edge("vertrag_ablegen", id); toast(r.ok ? "Der Vertrag liegt jetzt bei den Dokumenten des Schülers." : "Vertrag noch nicht abgelegt: " + r.text, !r.ok); await laden(true); } // auch mit alter dokument_id: nach „Zurück auf neu“ ist es ein anderer Schüler
        zeichne();
      },
    };
    W.__anBeschaeftigt = true;
    const dlg = schuelerDialog(null, vorgabe);
    if (dlg) dlg.addEventListener("close", () => { W.__anBeschaeftigt = false; }, { once: true }); else W.__anBeschaeftigt = false;
    // „Übernehmen“ mit einem Klick: das Anlege-Fenster speichert sofort mit denselben Prüfungen (fehlt etwas, bleibt es offen)
    if (direkt && dlg) dlg.querySelector("form").requestSubmit();
  }

  /* ---------- Fenster: ansehen / ändern ---------- */
  const FELD = (n, t, v, extra = "") => `<label${/voll/.test(extra) ? ' class="voll"' : ""}>${t}<input type="text" name="${n}" value="${esc(v || "")}" ${extra.replace("voll", "")}></label>`;
  function dialog(id) {
    const a = findA(id); if (!a) return;
    const aenderbar = a.status === "neu";
    const KL = typeof KLASSEN !== "undefined" ? KLASSEN : [];
    const vb = typeof VORBESITZ_KLASSEN !== "undefined" ? VORBESITZ_KLASSEN : [];
    const v = vertragSichtbar() ? vertragVon(a) : null;
    const al = alter(a.geburtsdatum);
    const status = { neu: "Neu", uebernommen: "In die Schülerliste übernommen" + (a.uebernommen_am ? " am " + datumDE(tagBerlin(a.uebernommen_am)) : ""), abgelehnt: "Im Papierkorb" }[a.status];
    const ro = aenderbar ? "" : " readonly";
    const kopf = `<p class="leise klein an-kopf">Eingegangen ${esc(zeitDE(a.eingegangen_am))} · Datenschutzhinweis bestätigt ${esc(zeitDE(a.datenschutz_am))} · Stand: <b>${esc(status)}</b>${al != null && al < 18 ? ` · <b>unter 18</b> (Eltern müssen den Vertrag mit unterschreiben)` : ""}</p>`;
    const body = `${kopf}<div class="formular an-formular">
      ${FELD("vorname", "Vorname", a.vorname, `maxlength="60" required${ro}`)}${FELD("nachname", "Nachname", a.nachname, `maxlength="60" required${ro}`)}
      <label>Geburtsdatum<input type="date" name="geburtsdatum" value="${esc(String(a.geburtsdatum).slice(0, 10))}" required${ro}></label>
      <label>Telefon<input type="tel" name="telefon" value="${esc(a.telefon)}" maxlength="40" required${ro}></label>
      <label class="voll">E-Mail<input type="email" name="email" value="${esc(a.email)}" maxlength="200" required${ro}></label>
      ${FELD("strasse", "Straße und Hausnummer", a.strasse, `maxlength="120" required${ro} voll`)}
      <label>PLZ<input type="text" name="plz" value="${esc(a.plz)}" maxlength="5" inputmode="numeric" pattern="[0-9]{5}" required${ro}></label>${FELD("ort", "Ort", a.ort, `maxlength="80" required${ro}`)}
      <label>Klasse<select name="klasse"${aenderbar ? "" : " disabled"}>${KL.map(([k, n]) => `<option value="${esc(k)}"${a.klasse === k ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
      <div class="voll"><div class="feld-titel">Vorbesitz (Klassen, die er schon hat)</div><div class="vorbesitz-wahl">${vb.map((k) => `<label class="wahl"><input type="checkbox" name="vorbesitz" value="${k}"${(a.vorbesitz || []).includes(k) ? " checked" : ""}${aenderbar ? "" : " disabled"}> ${k}</label>`).join("")}</div></div>
      <label class="voll">Nachricht des Schülers<textarea name="nachricht" rows="3" maxlength="1000"${ro}>${esc(a.nachricht || "")}</textarea></label>
    </div>
    ${aenderbar ? `<div class="knopfreihe an-weiter"><button type="button" class="knopf haupt" data-an-speichern-uebernehmen>Speichern und in die Schülerliste übernehmen …</button><span class="leise klein">Öffnet „Schüler anlegen“ mit diesen Angaben. Dort kannst du noch den Fahrlehrer wählen.</span></div>` : ""}
    ${vertragSichtbar() ? `<div class="an-vertrag" id="anVertrag">${vertragHTML(a, v)}</div>` : ""}`;
    let dlg;
    const speichern = async (form) => {
      if (!aenderbar) return true;
      const d = Object.fromEntries(new FormData(form).entries());
      const f = pruefe(d); if (f) { toast(f, true); return false; }
      const werte = { vorname: d.vorname.trim(), nachname: d.nachname.trim(), geburtsdatum: d.geburtsdatum, telefon: d.telefon.trim(), email: d.email.trim().toLowerCase(), strasse: d.strasse.trim(), plz: d.plz.trim(), ort: d.ort.trim(), klasse: d.klasse,
        vorbesitz: [...form.querySelectorAll("input[name=vorbesitz]:checked")].map((i) => i.value), nachricht: (d.nachricht || "").trim() || null };
      const aendert = Object.keys(werte).some((k) => JSON.stringify(werte[k]) !== JSON.stringify(k === "geburtsdatum" ? String(a[k]).slice(0, 10) : a[k]));
      if (!aendert) { toast("Nichts geändert"); return true; }
      const z = await setze(id, werte, { status: "neu" }); if (!z) return false;
      toast(vertragVon(a) && vertragVon(a).status !== "unterschrieben" ? "Gespeichert. Der Vertrag zeigt noch die alten Angaben: bitte neue Links erzeugen." : "Gespeichert");
      zeichne(); return true;
    };
    dlg = aenderbar ? oeffneDialog(`Anmeldung: ${name(a)}`, body, speichern, "Speichern") : luInfoFenster(`Anmeldung: ${name(a)}`, body);
    if (aenderbar) {
      dlg.querySelector("[data-an-speichern-uebernehmen]").addEventListener("click", async () => {
        const form = dlg.querySelector("form"); if (!form.reportValidity()) return;
        if (!(await speichern(form))) return;
        dlg.dataset.geaendert = ""; dlg.close(); uebernehmen(id, false);
      });
    }
    bindeVertrag(dlg, a);
  }
  function pruefe(d) {
    if (!d.vorname.trim() || !d.nachname.trim()) return "Bitte Vor- und Nachnamen eintragen.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.geburtsdatum) || d.geburtsdatum > KR.todayISO()) return "Bitte das Geburtsdatum prüfen.";
    if (!/^[+\d][\d\s()/.\-+]*$/.test(d.telefon.trim()) || d.telefon.replace(/\D/g, "").length < 6) return "Bitte eine gültige Telefonnummer eintragen.";
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(d.email.trim())) return "Bitte eine gültige E-Mail-Adresse eintragen.";
    if (!d.strasse.trim() || !/^\d{5}$/.test(d.plz.trim()) || !d.ort.trim()) return "Bitte Straße, PLZ (5 Ziffern) und Ort prüfen.";
    return "";
  }

  /* ---------- Ausbildungsvertrag (Entwurf) ---------- */
  function vertragHTML(a, v) {
    const kopf = `<h3>Ausbildungsvertrag <span class="marke-pill gelb">Entwurf – vom Anwalt prüfen lassen</span></h3>${VERTRAG_FUER_ALLE ? "" : `<p class="leise klein">Nur für den Super-Admin sichtbar und zum Testen. Die Anmeldung selbst läuft ohne Vertrag.</p>`}`;
    if (a.status === "abgelehnt") return kopf + `<p class="leise">Für Anmeldungen im Papierkorb gibt es keinen Vertrag.</p>`;
    if (!v) return `${kopf}<p class="leise klein">Der Vertrag setzt die Angaben der Anmeldung ein. Der Schüler unterschreibt am Handy. Unter 18 unterschreibt auch ein Elternteil über einen eigenen Link (14 Tage gültig).</p>
      <div class="knopfreihe"><button type="button" class="knopf" data-an-vertrag="vorbereiten">Vertrag vorbereiten</button></div><div id="anLinks"></div>`;
    const zeile = (wer, am, name) => `<li><b>${wer}:</b> ${am ? `unterschrieben am ${esc(zeitDE(am))}${name ? " (" + esc(name) + ")" : ""}` : "noch offen"}</li>`;
    const fertig = v.status === "unterschrieben";
    const abg = v.eltern_bis && !v.eltern_unterschrieben_am && Date.parse(v.eltern_bis) < Date.now();
    return `${kopf}<ul class="an-sign">${zeile("Schüler", v.schueler_unterschrieben_am)}${v.eltern_noetig ? zeile("Eltern", v.eltern_unterschrieben_am, v.eltern_name) : ""}</ul>
      <p class="${fertig ? "" : "leise klein"}">${fertig ? `<span class="marke-pill gruen">Der Vertrag gilt: alle nötigen Unterschriften sind da.</span>` : `Der Vertrag gilt erst mit allen nötigen Unterschriften.${abg ? " <b>Der Eltern-Link ist abgelaufen.</b>" : ""}`}</p>
      <div class="knopfreihe">${fertig
        ? `<button type="button" class="knopf" data-an-vertrag="pdf">PDF herunterladen</button>${a.status === "uebernommen" && v.liegtBei && v.liegtBei === a.schueler_id ? `<span class="marke-pill gruen">Bei den Dokumenten des Schülers abgelegt</span>` : a.status === "uebernommen" ? `<button type="button" class="knopf haupt" data-an-vertrag="ablegen">In der Schüler-Akte ablegen</button>` : `<span class="leise klein">Wird bei „Übernehmen“ automatisch in der Schüler-Akte abgelegt.</span>`}`
        : `<button type="button" class="knopf" data-an-vertrag="vorbereiten">Neue Links erzeugen</button><button type="button" class="knopf" data-an-vertrag="zurueckziehen">Vertrag zurückziehen</button>`}</div><div id="anLinks"></div>`;
  }
  async function edge(action, anmeldungId) {
    let data = null, error = null;
    try { ({ data, error } = await supa.functions.invoke("public-anmeldung", { body: { action, anmeldung_id: anmeldungId } })); } catch (e) { error = e || new Error("Netz"); }
    let fehler = (data && data.error) || null;
    if (!fehler && error) { try { const b = await error.context.json(); fehler = (b && b.error) || null; } catch (e) { /* keine Erklärung */ } }
    if (fehler || error || !data || data.ok === false) return { ok: false, text: fehler || "Gerade nicht erreichbar. Bitte später noch einmal versuchen." };
    return { ok: true, data };
  }
  function pdfSpeichern(base64, dateiname) {
    const bin = atob(base64), b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    const u = URL.createObjectURL(new Blob([b], { type: "application/pdf" })), l = document.createElement("a");
    l.href = u; l.download = dateiname || "Ausbildungsvertrag.pdf"; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
  }
  function linkZeilen(titel, link, extra) {
    return `<div class="lu-link"><span class="lu-link-typ">${esc(titel)}</span><input type="text" readonly value="${esc(link)}" aria-label="Link ${esc(titel)}" data-entwurf><button type="button" class="knopf klein" data-an-kopie="${esc(link)}">Kopieren</button></div>${extra ? `<p class="leise klein">${extra}</p>` : ""}`;
  }
  function bindeVertrag(dlg, a) {
    const box = dlg.querySelector("#anVertrag"); if (!box) return;
    box.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-an-vertrag],[data-an-kopie]"); if (!b) return;
      if (b.dataset.anKopie) { luKopieren(b.dataset.anKopie); return; }
      const was = b.dataset.anVertrag; b.disabled = true;
      try {
        if (was === "vorbereiten") {
          if (vertragVon(a) && !(await bestaetige("Neue Links erzeugen", `Die alten Links und alle bisherigen Unterschriften werden ungültig${vertragVon(a) && vertragVon(a).schueler_unterschrieben_am ? " (auch die schon geleistete Unterschrift des Schülers)" : ""}. Der Vertrag zeigt dann die aktuellen Angaben.`, "Ja, neu erzeugen"))) return;
          const r = await supa.rpc("anmeldung_vertrag_vorbereiten", { p_anmeldung: a.id });
          if (r.error) { toast("Nicht möglich: " + (typeof dbFehlerText === "function" ? dbFehlerText(r.error) : r.error.message), true); return; }
          const t = r.data || {};
          box.querySelector("#anLinks").innerHTML = `<div class="an-links"><p><b>Diese Links siehst du nur jetzt.</b> Gib sie dem Schüler (und bei unter 18 den Eltern) weiter. Später kannst du neue erzeugen.</p>
            ${linkZeilen("Schüler", `${BASIS}?v=${t.schueler_token}`)}${t.eltern_token ? linkZeilen("Eltern", `${BASIS}?v=${t.eltern_token}`, `Der Eltern-Link gilt bis ${esc(datumDE(tagBerlin(t.eltern_bis)))} (14 Tage).`) : ""}</div>`;
          await laden(true); zeichne();
          // Fenster bleibt offen: Links wieder anzeigen (zeichne() ändert nur die Seite dahinter)
          const nb = dlg.querySelector("#anVertrag"); if (nb) { nb.innerHTML = vertragHTML(findA(a.id) || a, vertragVon(a)); nb.querySelector("#anLinks").innerHTML = `<div class="an-links"><p><b>Diese Links siehst du nur jetzt.</b> Gib sie dem Schüler (und bei unter 18 den Eltern) weiter.</p>${linkZeilen("Schüler", `${BASIS}?v=${t.schueler_token}`)}${t.eltern_token ? linkZeilen("Eltern", `${BASIS}?v=${t.eltern_token}`, `Der Eltern-Link gilt bis ${esc(datumDE(tagBerlin(t.eltern_bis)))} (14 Tage).`) : ""}</div>`; }
        } else if (was === "zurueckziehen") {
          if (!(await bestaetige("Vertrag zurückziehen", "Die Links werden ungültig. Du kannst jederzeit einen neuen Vertrag vorbereiten.", "Ja, zurückziehen"))) return;
          const r = await supa.rpc("anmeldung_vertrag_zurueckziehen", { p_anmeldung: a.id });
          if (r.error) { toast("Nicht möglich: " + (typeof dbFehlerText === "function" ? dbFehlerText(r.error) : r.error.message), true); return; }
          await laden(true); toast("Vertrag zurückgezogen"); const nb = dlg.querySelector("#anVertrag"); if (nb) nb.innerHTML = vertragHTML(a, null); zeichne();
        } else if (was === "pdf") {
          const r = await edge("vertrag_pdf", a.id);
          if (!r.ok) { toast(r.text, true); return; }
          pdfSpeichern(r.data.pdf_base64, r.data.dateiname);
        } else if (was === "ablegen") {
          const r = await edge("vertrag_ablegen", a.id);
          if (!r.ok) { toast(r.text, true); return; }
          toast("Der Vertrag liegt jetzt bei den Dokumenten des Schülers."); await laden(true); const nb = dlg.querySelector("#anVertrag"); if (nb) nb.innerHTML = vertragHTML(findA(a.id) || a, vertragVon(a)); zeichne();
        }
      } finally { b.disabled = false; }
    });
  }

  /* ---------- Einstellungen › Online-Anmeldung ---------- */
  const linkUrl = (t) => `${BASIS}?t=${t}`;
  function qrBlatt(link, fsName) {
    const q = typeof luQrMatrix === "function" ? luQrMatrix(link) : null; if (!q) return null;
    const c = document.createElement("canvas"); c.width = 1200; c.height = 1500; const x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, 1200, 1500); x.fillStyle = "#111"; x.textAlign = "center";
    x.font = "bold 92px system-ui, sans-serif"; x.fillText("Online anmelden", 600, 150);
    x.font = "48px system-ui, sans-serif"; x.fillText("QR-Code mit der Handy-Kamera scannen", 600, 230);
    luQrMalen(x, q, 120, 290, 960);
    x.fillStyle = "#111"; let gr = 64; const unter = fsName || "";
    do { x.font = `bold ${gr}px system-ui, sans-serif`; gr -= 4; } while (gr >= 28 && x.measureText(unter).width > 1100);
    x.fillText(unter, 600, 1360, 1100);
    return c.toDataURL("image/png");
  }
  function bildSpeichern(url, dateiname) { const l = document.createElement("a"); l.href = url; l.download = dateiname; document.body.appendChild(l); l.click(); l.remove(); }
  const thema = {
    id: "anmeldung", titel: "Online-Anmeldung", reihenfolge: 64, rollen: ["leitung", "buero", "superadmin"],
    async render(el, ctx) {
      const fs = ctx.fahrschuleId || S.fsId;
      const zeichneSeite = async () => {
        let link = null, fehler = "";
        const r = await supa.from("anmelde_links").select("*").eq("fahrschule_id", fs).maybeSingle();
        if (r.error) { if (fehltTabelle(r.error)) { el.innerHTML = `<p class="es-leer">Datenbank noch nicht bereit (Online-Anmeldung).</p>`; return; } fehler = typeof dbFehlerText === "function" ? dbFehlerText(r.error) : r.error.message; } else link = r.data;
        if (!el.isConnected) return;
        const an = !!(link && link.aktiv), url = link ? linkUrl(link.token) : "";
        const fsName = (S.fs && S.fs.name) || ((S.schulen || []).find((s) => s.id === fs) || {}).name || "";
        const bild = link && typeof luQrBild === "function" ? luQrBild(url, 420) : null;
        el.innerHTML = `<p class="es-text an-einleitung">Neue Schüler melden sich selbst am Handy an. Du schickst den Link oder hängst den QR-Code auf. Jede Anmeldung erscheint im Büro unter „Anmeldungen“, du übernimmst sie dort mit einem Klick.</p>
          ${fehler ? `<p class="fl-warnung">${esc(fehler)}</p>` : ""}
          <div class="es-zeile"><div class="es-name"><span>Online-Anmeldung <span class="marke-pill ${an ? "gruen" : ""}">${an ? "an" : "aus"}</span></span><div class="es-hinweis">Aus: der Link zeigt „gerade ausgeschaltet“, es kann sich niemand anmelden.</div></div>
            ${link ? `<button class="knopf es-knopf${an ? "" : " haupt"}" type="button" data-an-schalter="${an ? "aus" : "an"}"${ctx.darfSchreiben ? "" : " disabled"}>${an ? "Ausschalten" : "Einschalten"}</button>` : `<button class="knopf haupt es-knopf" type="button" data-an-schalter="neu"${ctx.darfSchreiben ? "" : " disabled"}>Link erstellen</button>`}</div>
          ${link ? `<div class="an-block an-link-zeile"><div class="es-name"><span>Anmelde-Link</span><div class="es-hinweis">Nur dieser Link führt zum Formular deiner Fahrschule.</div></div>
            <div class="an-link-wert"><input type="text" readonly value="${esc(url)}" aria-label="Anmelde-Link" data-entwurf><button class="knopf" type="button" data-an-kopie="${esc(url)}">Kopieren</button></div></div>
            <div class="an-block an-qr"><div class="es-name"><span>QR-Code</span><div class="es-hinweis">Zum Ausdrucken oder Weiterschicken. Er führt zum selben Link.</div></div>
              <div class="an-qr-inhalt">${bild ? `<img class="lu-qr-bild" src="${bild}" alt="QR-Code zum Anmelde-Link">` : `<p class="es-leer">Der QR-Code kann hier nicht erzeugt werden. Bitte den Link kopieren.</p>`}
                <div class="knopfreihe"><button class="knopf" type="button" data-an-qr="${bild ? "" : "x"}"${bild ? "" : " disabled"}>QR-Bild herunterladen</button></div></div></div>
            <div class="es-zeile"><div class="es-name"><span>Neuer Link</span><div class="es-hinweis">Wenn der Link in falsche Hände geraten ist: Der alte Link und sein QR-Code gehen sofort nicht mehr. Der neue Link ist erst einmal aus.</div></div>
              <button class="knopf es-knopf" type="button" data-an-schalter="erneuern"${ctx.darfSchreiben ? "" : " disabled"}>Neuen Link erzeugen</button></div>` : ""}
          <h2 class="es-abschnitt">Was der Schüler ausfüllt</h2>
          <p class="es-text">Vorname, Nachname, Geburtsdatum, Handynummer, E-Mail, Anschrift, gewünschte Klasse, schon vorhandene Klassen und eine freiwillige Nachricht. Dazu ein Haken „Datenschutzhinweis gelesen“. Mehr nicht. Gegen Spam: unsichtbares Feld, Zeitsperre und Begrenzung je Gerät.</p>`;
        el.onclick = async (e) => {
          const k = e.target.closest("[data-an-kopie]"); if (k) { luKopieren(k.dataset.anKopie); return; }
          const q = e.target.closest("[data-an-qr]"); if (q && link) { const b = qrBlatt(url, fsName); if (b) bildSpeichern(b, "anmeldung-qr.png"); return; }
          const s = e.target.closest("[data-an-schalter]"); if (!s) return;
          const was = s.dataset.anSchalter; s.disabled = true;
          try {
            let res;
            if (was === "neu") res = await supa.rpc("anmeldung_link_holen", { p_fs: fs });
            else if (was === "erneuern") {
              if (!(await bestaetige("Neuen Link erzeugen", "Der alte Link und sein QR-Code gehen sofort nicht mehr. Schon ausgedruckte QR-Codes musst du ersetzen. Der neue Link ist erst einmal ausgeschaltet.", "Ja, neuen Link erzeugen", "Abbrechen", true))) return;
              res = await supa.rpc("anmeldung_link_erneuern", { p_fs: fs });
            } else res = await supa.rpc("anmeldung_link_schalten", { p_fs: fs, p_aktiv: was === "an" });
            if (res.error) { toast("Nicht gespeichert: " + (typeof dbFehlerText === "function" ? dbFehlerText(res.error) : res.error.message), true); return; }
            toast(was === "an" ? "Online-Anmeldung ist an" : was === "aus" ? "Online-Anmeldung ist aus" : was === "erneuern" ? "Neuer Link erzeugt (ausgeschaltet)" : "Link erstellt (noch ausgeschaltet)");
            await laden(true); await zeichneSeite(); zeichne();
          } finally { s.disabled = false; }
        };
      };
      await zeichneSeite();
    },
  };
  (W.BUERO_EINSTELLUNGEN_THEMEN = W.BUERO_EINSTELLUNGEN_THEMEN || []).push(thema);

  W.BAnmeldung = { hinweis, render: renderAnmeldungen, binde: bindeAnmeldungen, sichtbar, zaehler, laden, uebernehmen, dublette, VERTRAG_FUER_ALLE, _stand: AN };
})();
