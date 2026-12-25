// Startseiten-Test (Werkstatt 16, 24.11.2026): prüft startseite.js ohne Browser.
// Wer welche Startansicht haben kann, was gemerkt wird, dass ein altes „buero“ nicht mehr zählt, und dass startseite.js die Seite nie
// wechselt (v220: App und Büro sind getrennt; die alten Funktionsnamen bleiben für alte Fassungen aus dem Zwischenspeicher).
// Aufruf:  node scripts/startseite-test.mjs        (auch in der GitHub-Prüfung)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import vm from "node:vm";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const CODE = readFileSync(join(ROOT, "startseite.js"), "utf8");
let ok = 0, fehler = 0;
function pruefe(id, text, ergebnis) {
  if (ergebnis === true || ergebnis == null) { ok++; console.log(`ok  ${id} ${text}`); return; }
  fehler++; console.log(`FEHLER  ${id} ${text}: ${ergebnis}`);
}
function speicher(kaputt) {
  const m = new Map();
  return { getItem: (k) => { if (kaputt) throw new Error("gesperrt"); return m.has(k) ? m.get(k) : null; }, setItem: (k, v) => { if (kaputt) throw new Error("voll"); m.set(k, String(v)); },
    removeItem: (k) => m.delete(k), _m: m };
}
// Neue Umgebung: pfad = aktuelle Seite; ziele sammelt jeden Versuch, die Seite zu wechseln (replace, assign, reload, href)
function umgebung(pfad = "/Fahrlehrer-Kompass-/index.html", { kaputt = false } = {}) {
  const ziele = [];
  const location = { pathname: pfad, replace: (u) => ziele.push("replace " + u), assign: (u) => ziele.push("assign " + u), reload: () => ziele.push("reload") };
  Object.defineProperty(location, "href", { get: () => "https://example.org" + pfad, set: (u) => ziele.push("href " + u) });
  const g = { localStorage: speicher(kaputt), sessionStorage: speicher(kaputt), location, document: null, performance: { getEntriesByType: () => [{ type: "navigate" }] } };
  g.window = g;
  vm.runInContext(CODE, vm.createContext(Object.assign(g, { Date, JSON, Math, String, Object, Array })));
  return { KS: g.KS_START, ziele, g };
}
const P = {
  fahrlehrer: { id: "f1", rolle: "fahrlehrer", fahrschule_id: "s1", aktiv: true },
  buero: { id: "b1", rolle: "buero", fahrschule_id: "s1", aktiv: true },
  leitung: { id: "l1", rolle: "fahrschule_admin", fahrschule_id: "s1", aktiv: true },
  leitungFaehrt: { id: "l2", rolle: "fahrschule_admin", faehrt_selbst: true, fahrschule_id: "s1", aktiv: true },
  sa: { id: "a1", rolle: "super_admin", fahrschule_id: "s1", aktiv: true },
  saOhne: { id: "a2", rolle: "super_admin", fahrschule_id: null, aktiv: true },
  gesperrt: { id: "g1", rolle: "buero", fahrschule_id: "s1", aktiv: false },
  leer: { id: "u1", rolle: "", aktiv: true },
  fremd: { id: "u2", rolle: "irgendwas", aktiv: true },
};

// 1) Wer welche Startseite haben kann (erste = Vorgabe = so startet die App schon heute)
{
  const { KS } = umgebung();
  const erwartet = { fahrlehrer: "eigen", buero: "", leitung: "gesamt", leitungFaehrt: "eigen,gesamt", sa: "eigen,gesamt", saOhne: "eigen", gesperrt: "", leer: "", fremd: "" };
  for (const [k, w] of Object.entries(erwartet)) pruefe("S1", `${k}: ${w || "nichts"}`, KS.erlaubt(P[k]).join() === w || "ist " + KS.erlaubt(P[k]).join());
  pruefe("S1", "ohne Profil: nichts", KS.erlaubt(null).length === 0 || "nicht leer");
  pruefe("S1", "Wahl nur bei Leitung, die selbst fährt, und Super-Admin mit Fahrschule", ["leitungFaehrt", "sa"].every((k) => KS.hatWahl(P[k])) && ["leitung", "saOhne", "fahrlehrer", "buero", "gesperrt", "leer"].every((k) => !KS.hatWahl(P[k])) || "falsch");
}
// 2) Merken je Konto, Vorgabe, unpassende Werte
{
  const { KS, g } = umgebung();
  pruefe("S2", "ohne Wahl gilt die Vorgabe", KS.lesen(P.sa) === "eigen" && KS.lesen(P.leitung) === "gesamt" && KS.lesen(P.buero) === null || "falsch");
  pruefe("S2", "setzen + lesen", KS.setzen(P.sa, "gesamt") && KS.lesen(P.sa) === "gesamt" || "nicht gemerkt");
  pruefe("S2", "anderes Konto auf demselben Gerät bleibt bei seiner Vorgabe", KS.lesen(P.leitungFaehrt) === "eigen" || "ist " + KS.lesen(P.leitungFaehrt));
  pruefe("S2", "unpassender Wert wird nicht gemerkt (reine Leitung „eigen“, „buero“ bei jeder Rolle)", !KS.setzen(P.leitung, "eigen") && Object.values(P).every((p) => KS.setzen(p, "buero") === false) && !KS.setzen(P.sa, "quatsch") || "gemerkt");
  // Rolle hat sich geändert: gemerkter Wert passt nicht mehr → Vorgabe
  g.localStorage.setItem(KS.KEY, JSON.stringify({ l1: "eigen", f1: "buero" }));
  pruefe("S2", "gemerkter Wert passt nicht mehr zur Rolle → Vorgabe", KS.lesen(P.leitung) === "gesamt" && KS.lesen(P.fahrlehrer) === "eigen" || "falsch");
  // v220: Ein früher gespeichertes „buero“ zählt nicht mehr, bleibt aber liegen (falls die Fassung zurückgenommen wird)
  const alt = JSON.stringify({ l1: "buero", l2: "buero", a1: "buero", a2: "buero", b1: "buero" });
  g.localStorage.setItem(KS.KEY, alt);
  pruefe("S2", "alter Wert „buero“ → Vorgabe je Rolle", ["leitung", "leitungFaehrt", "sa", "saOhne", "buero"].map((k) => KS.ziel(P[k])).join() === "gesamt,eigen,eigen,eigen," || ["leitung", "leitungFaehrt", "sa", "saOhne", "buero"].map((k) => KS.ziel(P[k])).join());
  pruefe("S2", "alter Wert wird beim Lesen nicht gelöscht", g.localStorage.getItem(KS.KEY) === alt || g.localStorage.getItem(KS.KEY));
  g.localStorage.setItem(KS.KEY, "kaputt{");
  pruefe("S2", "kaputter Speicher → Vorgabe", KS.lesen(P.sa) === "eigen" || "ist " + KS.lesen(P.sa));
  for (let i = 0; i < 12; i++) KS.setzen({ id: "x" + i, rolle: "super_admin", fahrschule_id: "s1" }, "gesamt");
  const m = JSON.parse(g.localStorage.getItem(KS.KEY));
  pruefe("S2", "höchstens 8 Konten je Gerät, die neuesten bleiben", Object.keys(m).length === 8 && m.x11 === "gesamt" && !m.x0 || JSON.stringify(m));
  const { KS: K2 } = umgebung(undefined, { kaputt: true });
  pruefe("S2", "Gerätespeicher gesperrt: Vorgabe, setzen meldet false", K2.lesen(P.sa) === "eigen" && K2.setzen(P.sa, "gesamt") === false || "falsch");
}
// 3) Kein Wechsel zwischen App und Büro mehr: auf keiner Adresse, bei keiner Rolle, auch nicht mit alten Merkern
for (const pfad of ["/Fahrlehrer-Kompass-/index.html", "/Fahrlehrer-Kompass-/", "/Fahrlehrer-Kompass-/buero.html", "/Fahrlehrer-Kompass-/buero"]) for (const kaputt of [false, true]) {
  const { KS, ziele, g } = umgebung(pfad, { kaputt });
  if (!kaputt) {
    g.localStorage.setItem(KS.KEY, JSON.stringify({ l1: "buero", l2: "buero", a1: "buero" }));
    g.sessionStorage.setItem(KS.WEITER_KEY, JSON.stringify({ nach: "buero", t: Date.now() }));
    g.sessionStorage.setItem(KS.HINWEIS_KEY, JSON.stringify({ t: Date.now(), id: "a1", ziel: "eigen", text: "Startseite auf diesem Gerät: Fahrlehrer-Ansicht." }));
  }
  const falsch = [];
  for (const nach of ["buero", "app", "woanders", undefined]) for (const f of ["weiter", "weiterMoeglich", "gehe"]) if (KS[f](nach) !== false) falsch.push(f + "(" + nach + ")");
  for (const p of [...Object.values(P), null]) { if (KS.zurApp(p) !== false) falsch.push("zurApp"); if (KS.appZiel(p) !== null) falsch.push("appZiel"); if (KS.hinweisNehmen(p) !== null) falsch.push("hinweisNehmen"); }
  pruefe("S3", `${pfad}${kaputt ? ", Speicher gesperrt" : ""}: kein Weg zwischen App und Büro, die Seite wird nie gewechselt`, !falsch.length && !ziele.length || falsch.concat(ziele).join());
}
// 4) Alte Fassungen aus dem Zwischenspeicher: alle Namen sind noch da, „Büro-Seite“ steht nirgends mehr zur Wahl
{
  const { KS } = umgebung();
  const namen = "erlaubt,standard,hatWahl,lesen,ziel,setzen,weiter,weiterMoeglich,gehe,einbauen,appZiel,appTitel,zurApp,hinweisNehmen,HINWEIS_KEY,TEXTE,KEY,WEITER_KEY,bueroNurBueroseite".split(",");
  pruefe("S4", "alle bisherigen Namen in KS_START vorhanden", namen.every((n) => KS[n] !== undefined) || namen.filter((n) => KS[n] === undefined).join());
  pruefe("S4", "appTitel wie bisher, keine Texte zur Büro-Seite", KS.appTitel("gesamt") === "Fahrschul-Ansicht" && KS.appTitel("eigen") === "Fahrlehrer-Ansicht" && Object.keys(KS.TEXTE).join() === "eigen,gesamt" || Object.keys(KS.TEXTE).join());
}
// 5) einbauen: auf der Büro-Seite bleibt der Kasten leer (alte buero.js), ohne Wahl ebenso
{
  const kasten = () => ({ innerHTML: "alt", hidden: false });
  const b = umgebung("/Fahrlehrer-Kompass-/buero.html"), k1 = kasten();
  pruefe("S5", "auf buero.html: Kasten leer und versteckt", b.KS.einbauen(k1, P.sa) === false && k1.innerHTML === "" && k1.hidden === true || JSON.stringify(k1));
  const a = umgebung();
  for (const r of ["leitung", "saOhne", "fahrlehrer", "buero"]) { const k = kasten(); pruefe("S5", `App, ${r}: ohne Wahl kein Kasten`, a.KS.einbauen(k, P[r]) === false && k.innerHTML === "" && k.hidden === true || JSON.stringify(k)); }
}
console.log(`\nStartseiten-Test: ${ok} ok, ${fehler} Fehler`);
process.exit(fehler ? 1 : 0);
