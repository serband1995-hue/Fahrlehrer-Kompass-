// W45c (Prüfer App/Büro, Fund 5): App speichert akademieVermittlung nur als einen Schlüssel (fahrschule_konfig_setzen),
// ohne die Funktion (alte Datenbank) wie bisher: frisch holen, ergänzen, schreiben. Ohne Browser: die Funktion aus index.html
// wird mit Attrappen ($, toast, getSupa) ausgeführt.
// Aufruf: node scripts/w45c-konfig-app-test.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const html = readFileSync(fileURLToPath(new URL("../index.html", import.meta.url)), "utf8");
const start = html.indexOf("async function saveAkademieVermittlungCfg(){");
let tiefe = 0, i = html.indexOf("{", start);
for (; i < html.length; i++) { if (html[i] === "{") tiefe++; else if (html[i] === "}") { tiefe--; if (tiefe === 0) break; } }
const quelle = html.slice(start, i + 1);
let ok = 0, bad = 0;
const pruefe = (n, b, d) => { if (b) { ok++; console.log("ok  " + n); } else { bad++; console.log("FEHLER  " + n + (d !== undefined ? ": " + JSON.stringify(d) : "")); } };
const felder = { "#cfgBetragAkademie": "100", "#cfgBetragSimulator": "49,90", "#cfgKollegeAkademie": "", "#cfgKollegeFahrschule": "", "#cfgKollegeFahrlehrer": "", "#cfgKollegePlattform": "" };
async function lauf(rpcAntwort) {
  const log = [], toasts = [];
  const tabelle = { konfiguration: { ueProWoche: 40, vomAnderenPc: 7 } };
  const supa = {
    rpc: async (name, args) => { log.push(["rpc", name, args]); if (typeof rpcAntwort === "function") return rpcAntwort(args, tabelle); return rpcAntwort; },
    from: () => ({
      select() { log.push(["select"]); return this; }, eq() { return this; },
      single: async () => ({ data: { konfiguration: JSON.parse(JSON.stringify(tabelle.konfiguration)) }, error: null }),
      update(w) { log.push(["update", w]); tabelle.konfiguration = w.konfiguration; return { eq: async () => ({ error: null }) }; },
    }),
  };
  const f = new Function("$", "toast", "getSupa", "_authProfile", "zahlAusText", "return (" + quelle + ")");
  const fn = f((sel) => ({ value: felder[sel] ?? "", focus() {} }), (t) => toasts.push(t), () => supa, { fahrschule_id: "fs-1" },
    (t) => { const s = String(t || "").trim(); return s ? Number(s.replace(",", ".")) : 0; });
  await fn();
  return { log, toasts, tabelle };
}
// 1) Neue Datenbank: nur die Funktion, nur ein Schlüssel
let r = await lauf((args, t) => { t.konfiguration = Object.assign({}, t.konfiguration, args.p_werte); return { data: t.konfiguration, error: null }; });
pruefe("mit Funktion: genau ein Aufruf mit nur akademieVermittlung, kein Lesen/Schreiben der ganzen Konfiguration",
  r.log.length === 1 && r.log[0][1] === "fahrschule_konfig_setzen" && JSON.stringify(Object.keys(r.log[0][2].p_werte)) === '["akademieVermittlung"]' && r.log[0][2].p_fahrschule === "fs-1", r.log);
pruefe("mit Funktion: andere Schlüssel bleiben, Meldung gespeichert", r.tabelle.konfiguration.vomAnderenPc === 7 && r.tabelle.konfiguration.akademieVermittlung.betragAkademie === 100 && /Gespeichert/.test(r.toasts[0]), [r.tabelle, r.toasts]);
// 2) Alte Datenbank: Funktion fehlt → alter Weg
for (const fehler of [{ code: "PGRST202", message: "Could not find the function public.fahrschule_konfig_setzen" }, { code: "42883", message: "function does not exist" }, { status: 404, message: "Not Found" }]) {
  r = await lauf({ data: null, error: fehler });
  pruefe(`ohne Funktion (${fehler.code || fehler.status}): frisch holen, ergänzen, schreiben`, r.log.some((x) => x[0] === "select") && r.log.some((x) => x[0] === "update")
    && r.tabelle.konfiguration.vomAnderenPc === 7 && r.tabelle.konfiguration.akademieVermittlung.betragSimulator === 49.9 && /Gespeichert/.test(r.toasts[0]), [r.log.map((x) => x[0]), r.toasts]);
}
// 3) Anderer Fehler / keine Berechtigung: nichts schreiben
r = await lauf({ data: null, error: { code: "42501", message: "permission denied" } });
pruefe("anderer Fehler: kein Rückfall, nichts geschrieben, Fehlermeldung", !r.log.some((x) => x[0] === "update") && /Fehler/.test(r.toasts[0]), [r.log.map((x) => x[0]), r.toasts]);
r = await lauf({ data: null, error: null });
pruefe("keine Zeile geändert (null): Meldung keine Berechtigung, nichts geschrieben", !r.log.some((x) => x[0] === "update") && /Berechtigung/.test(r.toasts[0]), r.toasts);
console.log(`\nW45c Konfig-App-Test: ${ok} ok, ${bad} Fehler`);
process.exit(bad ? 1 : 0);
