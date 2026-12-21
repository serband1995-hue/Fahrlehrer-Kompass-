/* Nachbesetzung bei Absage (R2/T3): reine Regeln ohne Oberfläche und ohne Datenbank, damit sie mit Node getestet werden können.
   GLEICHE Regeln wie supabase/functions/public-booking/nachbesetzung.ts (bedarfGrund, waehleKandidaten, leseEinstellung);
   scripts/nachbesetzung-test.mjs prüft, dass beide dasselbe ergeben. Wer passt: aktiv, wartet nicht auf die Theorie, und weniger als 2 Fahrstunden
   in den nächsten 14 Tagen (oder „Theorie bestanden, wartet auf Fahrstunden“). Gleicher Fahrlehrer zuerst. */
(function (root) {
  "use strict";
  const BEDARF_GRENZE = 2, BEDARF_TAGE = 14, MAX_EMPFAENGER = 10;
  // k = { id, name, email, telefon, aktiv, fahrlehrer_id, wartet ("", "theorie", "nach_theorie", "praxis"), kuenftig }
  function bedarfGrund(k) {
    if (!k || !k.aktiv) return null;
    if (k.wartet === "theorie") return null;
    if (k.wartet === "nach_theorie") return { text: "Theorie bestanden, wartet auf Fahrstunden", rang: 0 };
    const n = Math.max(0, Math.floor(Number(k.kuenftig) || 0));
    if (n >= BEDARF_GRENZE) return null;
    if (k.wartet === "praxis") return { text: "Wartet auf die Praxisprüfung" + (n === 0 ? ", keine Fahrstunde geplant" : ""), rang: 2 };
    return { text: n === 0 ? `Keine Fahrstunde in den nächsten ${BEDARF_TAGE} Tagen` : `Nur 1 Fahrstunde in den nächsten ${BEDARF_TAGE} Tagen`, rang: n === 0 ? 1 : 3 };
  }
  // opt.max: Standard 10, höchstens 10 (Senden); opt.alle: ohne Kappung (nur für die Anzeige im Büro)
  function waehleKandidaten(liste, fahrlehrerId, opt) {
    opt = opt || {};
    const max = opt.alle ? Infinity : Math.max(0, Math.min(MAX_EMPFAENGER, opt.max == null ? MAX_EMPFAENGER : Math.floor(opt.max)));
    const aus = [];
    for (const k of liste || []) {
      const b = bedarfGrund(k);
      if (!b) continue;
      const gleich = !!k.fahrlehrer_id && k.fahrlehrer_id === fahrlehrerId;
      if (!gleich && !opt.auchAndere) continue;
      const mail = k.email && String(k.email).trim() ? String(k.email).trim() : null;
      if (opt.nurMitMail && !mail) continue;
      aus.push({ id: k.id, name: k.name, email: mail, telefon: k.telefon ? String(k.telefon) : null, grund: b.text, gleicherLehrer: gleich, rang: b.rang });
    }
    aus.sort((a, b) => (a.gleicherLehrer === b.gleicherLehrer ? 0 : a.gleicherLehrer ? -1 : 1) || a.rang - b.rang || String(a.name).localeCompare(String(b.name), "de"));
    return aus.slice(0, max);
  }
  // Fehlt der Eintrag oder ist er kaputt: Automatik AUS
  function leseEinstellung(wert) {
    const o = wert && typeof wert === "object" && !Array.isArray(wert) ? wert : {};
    return { automatik: o.automatik === true };
  }
  const api = { BEDARF_GRENZE, BEDARF_TAGE, MAX_EMPFAENGER, bedarfGrund, waehleKandidaten, leseEinstellung };
  root.NBKern = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
