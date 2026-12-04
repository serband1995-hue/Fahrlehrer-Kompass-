/* Fuhrpark – Kern (W44, 🗣 Serband 03.12.2026: „schöne geordnete Struktur, saubere Architektur“).
   Reine Rechenregeln ohne Bildschirm und ohne Datenbank – EINE Datei für Büro (buero.html) und App (index.html), auch in Node testbar.
   Aufbau des Fuhrparks:
     fuhrpark-kern.js  – Regeln: Arten, Ampel, Fristen-Stand, Suche, Filter, Zahl am Reiter   (diese Datei)
     fuhrpark.js       – Daten laden/speichern und Bildschirme (Liste, Karten, Akte als Blatt, Formulare, Papierkorb)
     fuhrpark.css      – Aussehen, nur feste Design-Werte
   Datenbank: supabase/migrations/20261210_w44_02_fuhrpark.sql (Tabellen fahrzeug_fristen, fahrzeug_eintraege, fahrzeug_eintrag_verursacher).
   Datumsangaben sind immer „JJJJ-MM-TT“. */
(function (wurzel) {
  "use strict";

  /* ---------- Feste Listen ---------- */
  // intervall = Vorschlag in Monaten (leer = einmalig). Nichts davon ist fest: jede Frist trägt ihren eigenen Abstand.
  const FRIST_ARTEN = {
    hu: { name: "Hauptuntersuchung (HU)", kurz: "HU", intervall: 24, hinweis: "Vorschlag: alle 24 Monate. Bitte beim TÜV prüfen, ob für Fahrschulwagen ein kürzerer Abstand gilt." },
    uvv: { name: "Unfallverhütung (UVV)", kurz: "UVV", intervall: 12, hinweis: "Vorschlag: einmal im Jahr. Bitte prüfen, ob die UVV-Prüfung für eure Autos gilt." },
    inspektion: { name: "Inspektion", kurz: "Inspektion", intervall: 12, hinweis: "" },
    reifen: { name: "Reifen wechseln", kurz: "Reifen", intervall: 6, hinweis: "" },
    versicherung: { name: "Versicherung", kurz: "Versicherung", intervall: 12, hinweis: "" },
    leasing_ende: { name: "Leasing endet", kurz: "Leasing", intervall: null, hinweis: "" },
    fuehrerscheinkontrolle: { name: "Führerscheinkontrolle", kurz: "Führerschein", intervall: 6, nurBuero: true, hinweis: "Nur ein Vermerk „geprüft am … von …“. Keine Kopie des Führerscheins. Fahrlehrer sehen diese Frist nicht." },
    eigene: { name: "Eigene Erinnerung", kurz: "Erinnerung", intervall: null, hinweis: "" },
  };
  const EINTRAG_ARTEN = {
    wartung: "Wartung", reparatur: "Reparatur", schaden: "Schaden", reifen: "Reifen", km: "Km-Stand", mangel: "Mangel", notiz: "Notiz", ausfall: "Ausfall",
  };
  // Stand des Autos. farbe = Marken-Farbe (Klassen aus buero.css), stufe = Wirkung auf die Ampel
  const STATUS = {
    faehrt: { name: "im Einsatz", farbe: "gruen", stufe: "gruen" },
    werkstatt: { name: "Werkstatt", farbe: "gelb", stufe: "gelb" },
    ausgefallen: { name: "ausgefallen", farbe: "rot", stufe: "rot" },
    verkauft: { name: "verkauft", farbe: "", stufe: "grau" },
  };
  const MANGEL_STATUS = { offen: "offen", in_arbeit: "in Arbeit", erledigt: "erledigt" };
  const GETRIEBE = { schalter: "Schaltung", automatik: "Automatik" };
  const BALD_TAGE = 30; // gelb, wenn die Frist in höchstens so vielen Tagen fällig ist (oder früher erinnert werden soll)
  const RANG = { rot: 0, gelb: 1, gruen: 2, grau: 3 };

  /* ---------- Kleine Helfer ---------- */
  const text = (x) => String(x == null ? "" : x);
  const norm = (x) => text(x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/\s+/g, " ").trim();
  function tagNr(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text(iso)); return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000) : NaN; }
  // Tage von heute bis datum (negativ = vorbei)
  function tageBis(datum, heute) { return tagNr(datum) - tagNr(heute); }
  function datumDE(iso) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text(iso)); return m ? `${m[3]}.${m[2]}.${m[1]}` : ""; }
  function plusMonate(iso, monate) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text(iso)); if (!m || !monate) return text(iso).slice(0, 10);
    const ziel = new Date(Date.UTC(+m[1], +m[2] - 1 + Number(monate), 1));
    const letzter = new Date(Date.UTC(ziel.getUTCFullYear(), ziel.getUTCMonth() + 1, 0)).getUTCDate();
    ziel.setUTCDate(Math.min(+m[3], letzter)); // wie Postgres: 31.01. + 1 Monat = 28./29.02.
    return ziel.toISOString().slice(0, 10);
  }
  function zahlDE(n) { return n == null || n === "" || isNaN(Number(n)) ? "" : Number(n).toLocaleString("de-DE"); }
  function kmText(n) { const z = zahlDE(n); return z ? z + " km" : ""; }
  function geldText(n) { return n == null || n === "" || isNaN(Number(n)) ? "" : Number(n).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €"; }
  // „1.234,50“, „1234.5“, „48 000“ → Zahl; leer → null; Unsinn → NaN
  function zahlAus(eingabe) {
    let s = text(eingabe).replace(/\s|€|km/gi, ""); if (!s) return null;
    if (/,/.test(s)) s = s.replace(/\./g, "").replace(",", "."); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
    return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
  }
  function dauerText(tage) {
    const t = Math.abs(tage);
    if (t === 1) return "1 Tag";
    if (t < 60) return t + " Tagen";
    const monate = Math.round(t / 30.4);
    return monate < 24 ? monate + " Monaten" : Math.round(monate / 12) + " Jahren";
  }

  /* ---------- Auto ---------- */
  function autoName(a) { return text(a && (a.name || a.bezeichnung)).trim(); }
  // Getriebe: die neue Spalte, sonst aus der alten Art (uneinheitlich geschrieben: „Automatik“, „automatik“, „schalt“, „Schalter“)
  function getriebe(a) {
    if (a && GETRIEBE[a.getriebe]) return a.getriebe;
    const t = norm(a && a.typ);
    return t === "schalt" || t === "schalter" ? "schalter" : t === "automatik" ? "automatik" : "";
  }
  function getriebeName(a) { return GETRIEBE[getriebe(a)] || ""; }
  function status(a) { return a && STATUS[a.status] ? a.status : "faehrt"; }
  function faehrt(a, uid) { return !!(a && uid && Array.isArray(a.fahrlehrer_ids) && a.fahrlehrer_ids.includes(uid)); }

  /* ---------- Fristen ---------- */
  // Kurzname für enge Stellen (App-Karte): „HU“ statt „Hauptuntersuchung (HU)“, ein eigener Titel bleibt
  function fristKurz(f) { const a = FRIST_ARTEN[f && f.art] || FRIST_ARTEN.eigene, t = text(f && f.titel).trim(); return !t || t === a.name ? a.kurz : t; }
  function fristName(f) { return text(f && f.titel).trim() || (FRIST_ARTEN[f && f.art] || FRIST_ARTEN.eigene).name; }
  function baldAb(f) { const t = (f && Array.isArray(f.erinnern_tage) ? f.erinnern_tage : []).filter((x) => x >= 0); return Math.max(BALD_TAGE, ...t); }
  // { stufe: rot | gelb | gruen | erledigt | weg, tage, wort, text }
  function fristStand(f, heute) {
    if (!f || f.geloescht_am) return { stufe: "weg", tage: null, wort: "", text: "" };
    if (f.erledigt_am) return { stufe: "erledigt", tage: null, wort: "erledigt", text: "erledigt am " + datumDE(f.erledigt_am) + (f.erledigt_von_name ? " von " + f.erledigt_von_name : "") };
    const t = tageBis(f.faellig_am, heute);
    if (isNaN(t)) return { stufe: "gruen", tage: null, wort: "", text: "" };
    if (t < 0) return { stufe: "rot", tage: t, wort: "überfällig", text: "seit " + dauerText(t) };
    if (t === 0) return { stufe: "rot", tage: 0, wort: "heute fällig", text: "" };
    if (t <= baldAb(f)) return { stufe: "gelb", tage: t, wort: "bald", text: "in " + dauerText(t) };
    return { stufe: "gruen", tage: t, wort: "", text: "in " + dauerText(t) };
  }
  function istOffen(f) { return !!f && !f.geloescht_am && !f.erledigt_am; }
  function offeneFristen(fristen, autoId) {
    return (fristen || []).filter((f) => istOffen(f) && (!autoId || f.fahrzeug_id === autoId)).sort((a, b) => text(a.faellig_am).localeCompare(text(b.faellig_am)) || fristName(a).localeCompare(fristName(b)));
  }
  function erledigteFristen(fristen, autoId) {
    return (fristen || []).filter((f) => f && !f.geloescht_am && f.erledigt_am && (!autoId || f.fahrzeug_id === autoId)).sort((a, b) => text(b.erledigt_am).localeCompare(text(a.erledigt_am)));
  }
  function naechsteFrist(fristen, autoId) { return offeneFristen(fristen, autoId)[0] || null; }
  function intervallText(f) { const n = f && f.intervall_monate; return !n ? "einmalig" : n === 12 ? "jedes Jahr" : n % 12 === 0 ? "alle " + n / 12 + " Jahre" : n === 1 ? "jeden Monat" : "alle " + n + " Monate"; }
  // Wann wäre die nächste fällig, wenn heute (oder am) erledigt wird? (dieselbe Regel wie die Datenbank: ab dem Erledigt-Datum)
  function folgeDatum(f, erledigtAm) { return f && f.intervall_monate ? plusMonate(erledigtAm, f.intervall_monate) : ""; }

  /* ---------- Einträge ---------- */
  function sichtbar(e) { return !!e && !e.geloescht_am; }
  function verlauf(eintraege, autoId, art) {
    return (eintraege || []).filter((e) => sichtbar(e) && (!autoId || e.fahrzeug_id === autoId) && (!art || e.art === art))
      .sort((a, b) => text(b.datum).localeCompare(text(a.datum)) || text(b.erstellt_am).localeCompare(text(a.erstellt_am)));
  }
  function maengel(eintraege, autoId) { return verlauf(eintraege, autoId, "mangel"); }
  function offeneMaengel(eintraege, autoId) { return maengel(eintraege, autoId).filter((e) => e.mangel_status !== "erledigt"); }
  function eintragTitel(e) { return e.art === "km" ? kmText(e.km) : text(e.text); }

  /* ---------- Ampel je Auto ---------- */
  // rot = Frist überfällig oder Auto ausgefallen · gelb = Frist bald fällig, offener Mangel oder Werkstatt · grau = verkauft
  function ampel(auto, fristen, eintraege, heute) {
    const st = status(auto);
    if (st === "verkauft") return { stufe: "grau", wort: "verkauft", gruende: ["verkauft"] };
    const rot = [], gelb = [];
    if (st === "ausgefallen") rot.push("ausgefallen");
    const offen = offeneFristen(fristen, auto.id).map((f) => fristStand(f, heute));
    const ueber = offen.filter((s) => s.stufe === "rot").length, bald = offen.filter((s) => s.stufe === "gelb").length;
    if (ueber) rot.push(ueber === 1 ? "Frist überfällig" : ueber + " Fristen überfällig");
    if (bald) gelb.push(bald === 1 ? "Frist bald fällig" : bald + " Fristen bald fällig");
    const m = offeneMaengel(eintraege, auto.id).length;
    if (m) gelb.push(m === 1 ? "offener Mangel" : m + " offene Mängel");
    if (st === "werkstatt") gelb.push("in der Werkstatt");
    if (rot.length) return { stufe: "rot", wort: rot[0], gruende: rot.concat(gelb) };
    if (gelb.length) return { stufe: "gelb", wort: gelb[0], gruende: gelb };
    return { stufe: "gruen", wort: "alles in Ordnung", gruende: [] };
  }
  function zusammenfassung(autos, fristen, eintraege, heute) {
    const z = { rot: 0, gelb: 0, gruen: 0, grau: 0 };
    (autos || []).forEach((a) => { z[ampel(a, fristen, eintraege, heute).stufe]++; });
    const teile = [];
    if (z.rot) teile.push(z.rot + " dringend");
    if (z.gelb) teile.push(z.gelb + " bald fällig oder mit Mangel");
    if (z.gruen) teile.push(z.gruen + " in Ordnung");
    if (z.grau) teile.push(z.grau + " verkauft");
    return { zahlen: z, text: teile.join(" · ") };
  }
  // Zahl am Reiter: offene Fristen, die überfällig oder bald fällig sind (nur für die genannten Autos; ohne Liste: alle)
  function faelligZahl(fristen, heute, autoIds) {
    const nur = autoIds ? new Set(autoIds) : null;
    return offeneFristen(fristen).filter((f) => (!nur || nur.has(f.fahrzeug_id)) && ["rot", "gelb"].includes(fristStand(f, heute).stufe)).length;
  }
  // Reihenfolge der Liste: dringend zuerst, dann nach Name
  function sortiert(autos, fristen, eintraege, heute) {
    return (autos || []).slice().sort((a, b) => RANG[ampel(a, fristen, eintraege, heute).stufe] - RANG[ampel(b, fristen, eintraege, heute).stufe] || autoName(a).localeCompare(autoName(b), "de"));
  }

  /* ---------- Suche und Filter ---------- */
  // Sucht in Autos (Name, Kennzeichen, Marke/Modell, Notiz) UND in Fristen und Einträgen. Alle Wörter müssen irgendwo am Auto vorkommen.
  // Ergebnis: Map autoId → { auto: true/false, treffer: [kurzer Text, …] }. Leere Suche: null (= alles).
  function suche(q, autos, fristen, eintraege) {
    const worte = norm(q).split(" ").filter(Boolean);
    if (!worte.length) return null;
    const erg = new Map();
    (autos || []).forEach((a) => {
      const kopf = norm([autoName(a), a.kennzeichen, a.marke_modell, a.notiz, getriebeName(a), STATUS[status(a)].name].join(" "));
      const teile = [];
      (fristen || []).forEach((f) => { if (f.fahrzeug_id === a.id && !f.geloescht_am) teile.push({ t: norm([fristName(f), (FRIST_ARTEN[f.art] || {}).name, f.notiz].join(" ")), zeige: fristName(f) }); });
      (eintraege || []).forEach((e) => { if (e.fahrzeug_id === a.id && sichtbar(e)) teile.push({ t: norm([EINTRAG_ARTEN[e.art], e.text, e.verfasser_name, e.km].join(" ")), zeige: (EINTRAG_ARTEN[e.art] || "") + (e.text ? ": " + e.text : "") }); });
      const alles = kopf + " " + teile.map((x) => x.t).join(" ");
      if (!worte.every((w) => alles.includes(w))) return;
      const imKopf = worte.every((w) => kopf.includes(w));
      const treffer = imKopf ? [] : teile.filter((x) => worte.some((w) => x.t.includes(w))).map((x) => x.zeige).slice(0, 3);
      erg.set(a.id, { auto: imKopf, treffer });
    });
    return erg;
  }
  // filter: { status: [..], lehrer: [..], getriebe: [..], bald: true/false }  – leere Liste = egal
  function filtern(autos, filter, fristen, heute) {
    const f = filter || {};
    return (autos || []).filter((a) => {
      if (f.status && f.status.length && !f.status.includes(status(a))) return false;
      if (f.getriebe && f.getriebe.length && !f.getriebe.includes(getriebe(a) || "ohne")) return false;
      if (f.lehrer && f.lehrer.length && !(a.fahrlehrer_ids || []).some((id) => f.lehrer.includes(id)) && !(f.lehrer.includes("ohne") && !(a.fahrlehrer_ids || []).length)) return false;
      if (f.bald && !offeneFristen(fristen, a.id).some((x) => ["rot", "gelb"].includes(fristStand(x, heute).stufe))) return false;
      return true;
    });
  }
  function filterAnzahl(f) { return ["status", "lehrer", "getriebe"].reduce((n, k) => n + ((f && f[k] && f[k].length) ? 1 : 0), 0) + (f && f.bald ? 1 : 0); }

  /* ---------- Rechte auf dem Bildschirm (die Datenbank prüft dasselbe noch einmal) ---------- */
  // wer: { id, alles: Büro mit Verwalten-Recht/Leitung/Super-Admin, buero: Büro-Konto }
  function darfMit(auto, wer) { return !!wer && (wer.alles || wer.buero || faehrt(auto, wer.id)); }
  // „Erledigt“/„Wieder offen“: wer am Auto mitarbeiten darf; die Führerscheinkontrolle nur mit vollem Recht (wie die Datenbank)
  function darfFristErledigen(f, auto, wer) { return darfMit(auto, wer) && (!(FRIST_ARTEN[f.art] && FRIST_ARTEN[f.art].nurBuero) || !!wer.alles); }
  function darfFristAendern(f, wer) { return !!wer && (wer.alles || (!!f.erstellt_von && f.erstellt_von === wer.id)); }
  function darfEintragAendern(e, wer) { return !!wer && (wer.alles || (!!e.verfasser && e.verfasser === wer.id)); }
  function fristArtenFuer(wer) { return Object.keys(FRIST_ARTEN).filter((k) => !FRIST_ARTEN[k].nurBuero || (wer && wer.alles)); }

  const api = { FRIST_ARTEN, EINTRAG_ARTEN, STATUS, MANGEL_STATUS, GETRIEBE, BALD_TAGE,
    norm, tageBis, datumDE, plusMonate, zahlDE, kmText, geldText, zahlAus, dauerText,
    autoName, getriebe, getriebeName, status, faehrt,
    fristName, fristKurz, fristStand, istOffen, offeneFristen, erledigteFristen, naechsteFrist, intervallText, folgeDatum,
    verlauf, maengel, offeneMaengel, eintragTitel,
    ampel, zusammenfassung, faelligZahl, sortiert, suche, filtern, filterAnzahl,
    darfMit, darfFristErledigen, darfFristAendern, darfEintragAendern, fristArtenFuer };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else wurzel.FPK = api;
})(typeof window !== "undefined" ? window : globalThis);
