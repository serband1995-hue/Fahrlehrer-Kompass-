/* Fahrlehrer-Kompass – Zeiterfassung (R3 T3): Rechnen, Export und Datenbank-Zugriff, gemeinsam für App und Büro.
   Ohne Oberfläche (die steht in zeit-app.js und buero-zeit.js). Läuft auch in node (Tests).
   Tabellen: arbeitszeit_einstellungen, arbeitszeiten, arbeitszeit_protokoll (Migration 20261222_r3_t3_01).
   Fehlen die Tabellen oder ist der Schalter aus, bleibt alles wie vorher.
   Ein Eintrag = ein Arbeitsblock: {beginn, ende|null, pausen:[{von, bis|null}]} als Zeitstempel.
   Regeln, Rechte und das Protokoll (wer, wann, alt/neu) macht die Datenbank; hier wird nichts davon nachgebaut. */
(function (W) {
  "use strict";
  const PAUSE_MIN = 15; // Pausen und Lücken ab 15 Minuten zählen für den Pausen-Hinweis
  const WT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  const zwei = (n) => String(n).padStart(2, "0");
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------- Zeit ---------- */
  const ms = (t) => new Date(t).getTime();
  const tagVon = (t) => { const d = new Date(t); return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`; };
  const uhr = (t) => { if (!t) return ""; const d = new Date(t); return `${zwei(d.getHours())}:${zwei(d.getMinutes())}`; };
  const datumDE = (iso) => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}.${m[2]}.${m[1]}` : ""; };
  const wochentag = (iso) => WT[new Date(iso + "T12:00:00").getDay()];
  const tagPlus = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return tagVon(d); };
  // „2026-12-22“ + „07:30“ → Zeitstempel (Ortszeit des Geräts)
  function zeitpunkt(datum, hhmm) {
    const m = String(hhmm || "").match(/^(\d{1,2}):(\d{2})/), t = String(datum || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m || !t || +m[1] > 23 || +m[2] > 59) return null;
    return new Date(+t[1], +t[2] - 1, +t[3], +m[1], +m[2], 0, 0).toISOString();
  }
  const dauer = (min) => { const m = Math.max(0, Math.round(min || 0)); return `${Math.floor(m / 60)}:${zwei(m % 60)}`; };
  const monatVon = (datum) => String(datum).slice(0, 7);
  const monatPlus = (monat, n) => { const [j, m] = monat.split("-").map(Number); const d = new Date(j, m - 1 + n, 1, 12); return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}`; };
  const monatName = (monat) => { const [j, m] = monat.split("-").map(Number); return `${MONATE[m - 1]} ${j}`; };
  const monatGrenzen = (monat) => { const [j, m] = monat.split("-").map(Number); return [`${monat}-01`, `${monat}-${zwei(new Date(j, m, 0).getDate())}`]; };

  /* ---------- Rechnen ---------- */
  const pausen = (z) => (Array.isArray(z && z.pausen) ? z.pausen : []);
  const laufendePause = (z) => { const p = pausen(z); return p.length && !p[p.length - 1].bis ? p[p.length - 1] : null; };
  const status = (z) => (!z || z.ende || z.geloescht_am ? "aus" : laufendePause(z) ? "pause" : "arbeit");
  // Gerechnet wird in ganzen Minuten wie angezeigt (uhr() lässt Sekunden weg): 08:00–16:00 sind immer 8:00
  const minute = (t) => Math.floor(ms(t) / 60000);
  function block(z, jetzt) {
    const bis = z.ende ? minute(z.ende) : minute(jetzt || Date.now());
    const pause = pausen(z).reduce((s, p) => s + Math.max(0, (p.bis ? minute(p.bis) : bis) - minute(p.von)), 0);
    const brutto = Math.max(0, bis - minute(z.beginn));
    return { arbeit: Math.max(0, brutto - pause), pause: Math.min(pause, brutto), brutto };
  }
  // Vergessen auszustempeln: läuft noch, Beginn an einem früheren Tag (Fahrt über Mitternacht: erst nach 8 Stunden)
  function vergessen(z, jetzt) {
    const t = jetzt || Date.now();
    return !!z && !z.ende && !z.geloescht_am && tagVon(z.beginn) < tagVon(t) && t - ms(z.beginn) > 8 * 3600000;
  }
  const aktive = (zeilen) => (zeilen || []).filter((z) => !z.geloescht_am).sort((a, b) => ms(a.beginn) - ms(b.beginn));
  // Ein Tag: Summen und Pausen-Hinweis (§ 4 ArbZG), nur anzeigen, nie erzwingen.
  // Vergessene Einträge (offen über das Tagesende) zählen weder als Arbeit noch als Pause, sie sind nur „offen“.
  function tag(zeilen, jetzt) {
    const alle = aktive(zeilen), l = alle.filter((z) => !vergessen(z, jetzt));
    let arbeit = 0, pause = 0, zaehlt = 0;
    l.forEach((z, i) => {
      const b = block(z, jetzt);
      arbeit += b.arbeit; pause += b.pause;
      pausen(z).forEach((p) => { const m = minute(p.bis || z.ende || jetzt || Date.now()) - minute(p.von); if (m >= PAUSE_MIN) zaehlt += m; });
      const vor = l[i - 1];
      if (vor && vor.ende) { const luecke = minute(z.beginn) - minute(vor.ende); if (luecke >= PAUSE_MIN) zaehlt += luecke; }
    });
    const soll = arbeit > 9 * 60 ? 45 : arbeit > 6 * 60 ? 30 : 0;
    const warnung = zaehlt < soll ? `Mehr als ${soll === 45 ? 9 : 6} Stunden ohne ${soll} Minuten Pause` : "";
    return { arbeit, pause, warnung, gezaehlt: l.length > 0, offen: alle.some((z) => !z.ende), nachtraeglich: alle.some((z) => z.nachtraeglich) };
  }
  // Monat einer Person: je Tag und Summen
  function monat(zeilen, jetzt) {
    const karte = new Map();
    aktive(zeilen).forEach((z) => { if (!karte.has(z.datum)) karte.set(z.datum, []); karte.get(z.datum).push(z); });
    const tage = [...karte.keys()].sort().map((d) => Object.assign({ datum: d, zeilen: karte.get(d) }, tag(karte.get(d), jetzt)));
    return {
      tage, anzahlTage: tage.filter((t) => t.gezaehlt).length,
      arbeit: tage.reduce((s, t) => s + t.arbeit, 0), pause: tage.reduce((s, t) => s + t.pause, 0),
      warnungen: tage.filter((t) => t.warnung).length, offen: tage.filter((t) => t.offen).length, nachtraeglich: tage.filter((t) => t.nachtraeglich).length,
    };
  }
  // Fahrstunden je Tag in Minuten (nur zur Info neben der Arbeitszeit; ändert nichts an UE oder Verdienst)
  const FAHRT_ARTEN = ["fahrstunde", "sonder", "nacht", "schalt"];
  function fahrMinuten(termine) {
    const je = {};
    (termine || []).forEach((t) => {
      const st = (t.payload && t.payload.status) || t.status;
      if (t.geloescht || !t.datum || !t.von || !t.bis || !FAHRT_ARTEN.includes(t.art || "fahrstunde") || st === "abgebrochen" || st === "nicht erschienen") return;
      const [a, b] = [t.von, t.bis].map((x) => { const [h, m] = String(x).split(":").map(Number); return h * 60 + m; });
      const min = b > a ? b - a : b + 1440 - a;
      if (min > 0 && min < 1440) je[t.datum] = (je[t.datum] || 0) + min;
    });
    return je;
  }

  /* ---------- Formular (Nachtragen und Ändern) ---------- */
  // werte: {datum, beginn, ende, pausen:[{von, bis}]} in „HH:MM“. alt: der bisherige Eintrag.
  // Unveränderte Felder behalten ihren genauen Zeitstempel (sonst gälte jedes Speichern als Änderung).
  // Zeiten vor dem Beginn liegen am Folgetag. Liefert {beginn, ende, pausen} oder {fehler}.
  function ausFormular(werte, alt, jetzt) {
    const t = jetzt || Date.now();
    const d = werte.datum;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return { fehler: "Bitte das Datum eintragen." };
    const gleichTag = !!alt && tagVon(alt.beginn) === d;
    const wert = (hhmm, altZeit, ab) => {
      if (gleichTag && altZeit && uhr(altZeit) === hhmm) return altZeit;
      let z = zeitpunkt(d, hhmm);
      if (z && ab && ms(z) < ms(ab) - 59999) z = zeitpunkt(tagPlus(d, 1), hhmm);
      return z;
    };
    const beginn = wert(werte.beginn, alt && alt.beginn);
    if (!beginn) return { fehler: "Bitte den Beginn eintragen." };
    let ende = null;
    if (werte.ende) {
      ende = wert(werte.ende, alt && alt.ende, beginn);
      if (!ende || ms(ende) <= ms(beginn)) return { fehler: "Das Ende muss nach dem Beginn liegen." };
      if (ms(ende) - ms(beginn) > 24 * 3600000) return { fehler: "Ein Eintrag darf höchstens 24 Stunden dauern." };
    } else if ((alt && alt.ende) || d < tagVon(t - 8 * 3600000)) return { fehler: "Bitte das Ende eintragen." };
    if (ms(beginn) > t + 60000 || (ende && ms(ende) > t + 60000)) return { fehler: "Zeiten in der Zukunft sind nicht möglich." };
    const liste = [];
    const altP = pausen(alt);
    for (let i = 0; i < (werte.pausen || []).length; i++) {
      const p = werte.pausen[i];
      if (!p.von && !p.bis) continue;
      if (!p.von) return { fehler: "Bei einer Pause fehlt der Anfang." };
      const von = wert(p.von, altP[i] && altP[i].von, beginn);
      const bis = p.bis ? wert(p.bis, altP[i] && altP[i].bis, von) : null;
      if (!bis && (ende || i < werte.pausen.length - 1)) return { fehler: "Bei einer Pause fehlt das Ende." };
      if (bis && ms(bis) <= ms(von)) return { fehler: "Eine Pause muss nach ihrem Anfang enden." };
      if ((ende && (bis ? ms(bis) : ms(von)) > ms(ende) + 59999) || ms(von) < ms(beginn) - 59999) return { fehler: "Die Pause liegt nicht in der Arbeitszeit." };
      liste.push({ von: ms(von) < ms(beginn) ? beginn : von, bis: bis && ende && ms(bis) > ms(ende) ? ende : bis });
    }
    liste.sort((a, b) => ms(a.von) - ms(b.von));
    for (let i = 1; i < liste.length; i++) if (!liste[i - 1].bis || ms(liste[i].von) < ms(liste[i - 1].bis)) return { fehler: "Zwei Pausen überschneiden sich." };
    // Ende vor Beginn getippt: meist ein Tippfehler. Lange „Nachtschichten“ erst nachfragen (nur bei neu getippten Zeiten).
    const geaendert = !alt || beginn !== alt.beginn || ende !== alt.ende;
    const frage = ende && geaendert && tagVon(ende) !== d && ms(ende) - ms(beginn) > 12 * 3600000
      ? `Über Mitternacht, ${dauer((ms(ende) - ms(beginn)) / 60000)} Std. Richtig?` : "";
    return Object.assign({ beginn, ende, pausen: liste }, frage ? { frage } : {});
  }

  /* ---------- Export ---------- */
  const KOPF = ["Datum", "Tag", "Beginn", "Ende", "Pause (Std:Min)", "Arbeitszeit (Std:Min)", "Arbeitszeit (Stunden)", "Nachträglich geändert", "Begründung"];
  function exportZeilen(zeilen, jetzt) {
    const m = monat(zeilen, jetzt);
    const dez = (min) => (min / 60).toFixed(2).replace(".", ",");
    const liste = [];
    m.tage.forEach((t) => t.zeilen.forEach((z) => {
      const b = block(z, z.ende ? undefined : ms(z.beginn)); // laufende Zeit zählt im Nachweis nicht
      liste.push([datumDE(z.datum), wochentag(z.datum), uhr(z.beginn), z.ende ? uhr(z.ende) + (tagVon(z.ende) !== z.datum ? " (Folgetag)" : "") : "offen",
        z.ende ? dauer(b.pause) : "", z.ende ? dauer(b.arbeit) : "", z.ende ? dez(b.arbeit) : "", z.nachtraeglich ? "ja" : "", z.grund || ""]);
    }));
    const fertig = monat(aktive(zeilen).filter((z) => z.ende), jetzt);
    const summe = ["Summe", `${fertig.anzahlTage} ${fertig.anzahlTage === 1 ? "Tag" : "Tage"}`, "", "", dauer(fertig.pause), dauer(fertig.arbeit), dez(fertig.arbeit), "", ""];
    return { kopf: KOPF, zeilen: liste, summe, offen: m.offen };
  }
  function csv(zeilen) {
    const e = exportZeilen(zeilen);
    return W.BExport.csvText(e.kopf, e.zeilen.concat([e.summe]));
  }
  function csvSpeichern(name, monatStr, zeilen) { return W.BExport.herunterladen(`arbeitszeit ${name} ${monatStr}`, csv(zeilen)); }
  // Arbeitszeitnachweis zum Drucken / als PDF speichern (kompass-druck.js)
  function druckHTML(o) {
    const e = exportZeilen(o.zeilen);
    const zeile = (z, t) => `<tr>${z.map((x, i) => `<${t}${i >= 4 && i <= 6 ? ' class="r"' : ""}>${esc(x)}</${t}>`).join("")}</tr>`;
    const body = `<table><thead>${zeile(e.kopf, "th")}</thead><tbody>${e.zeilen.map((z) => zeile(z, "td")).join("")}${zeile(e.summe.map((x) => x), "td")}</tbody></table>
${e.offen ? `<p class="dklein">${e.offen} Tag(e) sind noch nicht abgeschlossen und zählen nicht in der Summe.</p>` : ""}
<div class="dunterschrift"><div>Datum, Unterschrift ${esc(o.name)}</div><div>Datum, Unterschrift Fahrschule</div></div>`;
    // Datum und Summen nie umbrechen; am Handy lässt sich die Vorschau seitlich schieben
    const extraCss = ".dok td:first-child,.dok th:first-child,.dok tr:last-child td{white-space:nowrap;word-break:normal;overflow-wrap:normal}@media screen{.dseite{overflow-x:auto}}";
    return W.DRUCK.dokument({ extraCss, titel: "Arbeitszeitnachweis", untertitel: monatName(o.monat), fahrschule: o.fahrschule || "", bezug: { wer: o.name }, body, quer: true, leiste: true });
  }
  function drucken(o) { return W.DRUCK.fenster("Arbeitszeitnachweis", druckHTML(o), { auto: false }); }

  /* ---------- Datenbank ---------- */
  const fehlt = (e) => !!e && (e.code === "42P01" || e.code === "PGRST205" || e.status === 404 || /schema cache|relation .* does not exist/i.test(String(e.message || "")));
  function fehlerText(e) {
    const c = (e && e.code) || "", t = String((e && e.message) || e || "");
    if (c === "23505") return "Es läuft schon eine Zeit. Bitte zuerst beenden.";
    if (c === "23P01") return "Das überschneidet sich mit einem anderen Eintrag.";
    if (c === "23514" || c === "22007") return "Die Zeiten passen nicht zusammen.";
    if (c === "22023" || c === "ZEIT") return t;
    if (c === "42501" || /row-level security|permission denied/i.test(t)) return "Dafür fehlt die Berechtigung.";
    if (/fetch|network|offline|timeout|Load failed/i.test(t)) return "Keine Verbindung – nicht gespeichert. Später noch einmal versuchen oder nachtragen.";
    return fehlt(e) ? "Die Zeiterfassung ist noch nicht eingerichtet." : "Nicht gespeichert. Bitte noch einmal versuchen.";
  }
  const pruefe = (r) => { if (r && r.error) throw r.error; return (r && r.data) || []; };
  const geaendertInzwischen = () => Object.assign(new Error("Inzwischen geändert (zweites Gerät?). Die Anzeige wurde neu geladen."), { code: "ZEIT" });

  // true = eingeschaltet, false = aus, null = nicht eingerichtet oder nicht erreichbar
  async function eingeschaltet(supa, fsId) {
    try {
      const r = await supa.from("arbeitszeit_einstellungen").select("aktiv").eq("fahrschule_id", fsId);
      if (r.error) return null;
      return !!((r.data || [])[0] || {}).aktiv;
    } catch (e) { return null; }
  }
  async function schalten(supa, fsId, an) {
    pruefe(await supa.from("arbeitszeit_einstellungen").upsert({ fahrschule_id: fsId, aktiv: !!an, geaendert_am: new Date().toISOString() }, { onConflict: "fahrschule_id" }).select());
  }
  // wer: {fsId, art: 'profil'|'buero', pid}
  async function offen(supa, wer) {
    return pruefe(await supa.from("arbeitszeiten").select("*").eq("fahrschule_id", wer.fsId).eq("person_art", wer.art).eq("person_id", wer.pid)
      .is("ende", null).is("geloescht_am", null).order("beginn", { ascending: false }))[0] || null;
  }
  // Alle Einträge eines Zeitraums (mit Papierkorb); ohne pid: alle Personen, die man lesen darf
  async function laden(supa, f) {
    const alle = [];
    for (let von = 0; von < 20000; von += 1000) {
      let q = supa.from("arbeitszeiten").select("*").eq("fahrschule_id", f.fsId).gte("datum", f.von).lte("datum", f.bis);
      if (f.pid) q = q.eq("person_art", f.art).eq("person_id", f.pid);
      const d = pruefe(await q.order("beginn").order("id").range(von, von + 999));
      alle.push(...d);
      if (d.length < 1000) break;
    }
    return alle;
  }
  async function anlegen(supa, wer, werte) {
    const zeile = Object.assign({ fahrschule_id: wer.fsId, person_art: wer.art, person_id: wer.pid, datum: tagVon(werte.beginn), pausen: [] }, werte);
    return pruefe(await supa.from("arbeitszeiten").insert(zeile).select())[0];
  }
  // Nur ändern, wenn niemand dazwischen war (zweites Gerät, Leitung)
  async function aendern(supa, z, werte) {
    const d = pruefe(await supa.from("arbeitszeiten").update(werte).eq("id", z.id).eq("geaendert_am", z.geaendert_am).select());
    if (!d.length) throw geaendertInzwischen();
    return d[0];
  }
  const jetztISO = () => new Date().toISOString();
  const beginnen = (supa, wer) => anlegen(supa, wer, { beginn: jetztISO() });
  const pauseBeginnen = (supa, z) => aendern(supa, z, { pausen: pausen(z).concat([{ von: jetztISO(), bis: null }]) });
  function pausenZu(z, bis) {
    return pausen(z).map((p) => (p.bis ? p : { von: p.von, bis })).filter((p) => ms(p.bis) > ms(p.von));
  }
  const weiter = (supa, z) => aendern(supa, z, { pausen: pausenZu(z, jetztISO()) });
  function beenden(supa, z) {
    const t = jetztISO();
    return aendern(supa, z, { ende: t, pausen: pausenZu(z, t) });
  }
  const loeschen = (supa, z) => aendern(supa, z, { geloescht_am: jetztISO() });
  const herstellen = (supa, z) => aendern(supa, z, { geloescht_am: null });
  async function protokoll(supa, zeitId) {
    return pruefe(await supa.from("arbeitszeit_protokoll").select("*").eq("zeit_id", zeitId).order("geaendert_am", { ascending: false }));
  }
  async function fahrstunden(supa, f) {
    try {
      return fahrMinuten(pruefe(await supa.from("kalender_termine").select("datum,von,bis,art,payload,geloescht").eq("fahrschule_id", f.fsId)
        .eq("fahrlehrer_id", f.pid).eq("geloescht", false).gte("datum", f.von).lte("datum", f.bis)));
    } catch (e) { return {}; } // nur Info
  }
  // Protokoll-Zeile in einfachen Worten
  const AKTION = { stempel: "gestempelt", korrektur: "geändert", nachtrag: "nachgetragen", geloescht: "gelöscht (Papierkorb)", wiederhergestellt: "wiederhergestellt", endgueltig_geloescht: "endgültig gelöscht" };
  function stand(x) {
    if (!x || !x.beginn) return "";
    const p = (x.pausen || []).map((q) => `${uhr(q.von)}–${q.bis ? uhr(q.bis) : "läuft"}`).join(", ");
    return `${datumDE(tagVon(x.beginn))} ${uhr(x.beginn)}–${x.ende ? uhr(x.ende) : "läuft"}${p ? `, Pause ${p}` : ""}`;
  }
  function protokollText(p) {
    const wann = `${datumDE(tagVon(p.geaendert_am))} ${uhr(p.geaendert_am)}`;
    const aenderung = p.alt && p.neu && JSON.stringify(p.alt) !== JSON.stringify(p.neu) ? `alt: ${stand(p.alt)} · neu: ${stand(p.neu)}` : stand(p.neu || p.alt);
    return { kopf: `${wann}, ${p.geaendert_von_name || "System"}: ${AKTION[p.aktion] || p.aktion}`, text: aenderung + (p.grund ? ` · Grund: ${p.grund}` : "") };
  }

  const api = {
    tagVon, uhr, datumDE, wochentag, tagPlus, zeitpunkt, dauer, monatVon, monatPlus, monatName, monatGrenzen,
    status, laufendePause, block, vergessen, tag, monat, aktive, fahrMinuten, ausFormular, exportZeilen, csv, csvSpeichern, druckHTML, drucken,
    fehlt, fehlerText, eingeschaltet, schalten, offen, laden, anlegen, aendern, beginnen, pauseBeginnen, weiter, beenden, loeschen, herstellen, protokoll, fahrstunden, protokollText,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else W.ZK = api;
})(typeof window !== "undefined" ? window : globalThis);
