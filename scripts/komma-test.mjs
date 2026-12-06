// W38: Zahlenfelder mit Komma („1,5“) dürfen nicht still 0 werden. Prüft zahlAusText/zahlFeld aus index.html und dass die Felder sie nutzen.
// Aufruf: node scripts/komma-test.mjs
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const code = html.match(/function zahlAusText\(t\)\{[^\n]*\}\nfunction zahlFeld\(n\)\{[^\n]*\}/);
if (!code) { console.log("FEHLER zahlAusText/zahlFeld nicht gefunden"); process.exit(1); }
const { zahlAusText, zahlFeld } = new Function(code[0] + "\nreturn { zahlAusText, zahlFeld };")();
let ok = 0, fehler = 0;
const gleich = (n, a, b) => { if (Object.is(a, b)) ok++; else { fehler++; console.log("FEHLER", n, "erwartet", b, "bekommen", a); } };
const faelle = [["1,5", 1.5], ["1.5", 1.5], ["37,50", 37.5], ["37", 37], [" 49,90 € ", 49.9], ["1.299,50", 1299.5], ["1.299", 1299], ["1.500", 1500], ["33.333", 33333], ["12.5", 12.5], ["0", 0], ["0,33", 0.33], ["", null], ["   ", null], [null, null], [undefined, null], [25, 25], [1.5, 1.5], [",5", 0.5], [".5", 0.5], ["5,", 5], ["37,50 €", 37.5]];
for (const [e, w] of faelle) gleich(`zahlAusText(${JSON.stringify(e)})`, zahlAusText(e), w);
// W45b: Punkt mit genau 3 Ziffern danach = Tausender wie im Büro („1.200“ € Fixum war 1,20 €); sonst Dezimalpunkt
for (const [e, w] of [["1.200", 1200], ["1.200,50", 1200.5], ["12.345.678", 12345678], ["2.500 €", 2500], ["1.78", 1.78], ["0.333", 0.333], ["1.2345", 1.2345], ["1.20", 1.2], ["267", 267]]) gleich(`W45b zahlAusText(${JSON.stringify(e)})`, zahlAusText(e), w);
for (const e of ["abc", "1,2,3", "-5", "1,5a", "--", ",", "1..5", "1.200.5", "01.200x"]) gleich(`zahlAusText(${JSON.stringify(e)}) ungültig`, Number.isNaN(zahlAusText(e)), true);
gleich("zahlFeld(37.5)", zahlFeld(37.5), "37,5"); gleich("zahlFeld(null)", zahlFeld(null), ""); gleich("zahlFeld('')", zahlFeld(""), ""); gleich("zahlFeld(0)", zahlFeld(0), "0"); gleich("zahlFeld(49.9)", zahlFeld(49.9), "49,9");
for (const e of [1.5, 37.5, 0.33, 1299.5, 0]) gleich(`hin und zurück ${e}`, zahlAusText(zahlFeld(e)), e);
// Felder nutzen den Leser (kein +value||0 mehr) und sind Textfelder mit Komma-Tastatur
for (const id of ["vdProUE", "vdFixum", "vdFixUE", "vdBonusUE", "vdBonus", "vdZiel", "vdStartUE", "empfBetrag", "cfgBetragAkademie", "cfgBetragSimulator"]) {
  gleich(`${id} ist Textfeld mit inputmode=decimal`, new RegExp(`<input type="text" id="${id}"[^>]*inputmode="decimal"`).test(html), true);
  gleich(`${id} ohne +value||0`, new RegExp(`\\+\\(?\\$\\("#${id}"\\)\\.value`).test(html), false);
}
gleich("Verdienst speichert über zahlAusText mit Hinweis", /zahlAusText\(f\.value\)[\s\S]{0,80}Number\.isNaN\(n\)\)\{ toast\(/.test(html), true);
gleich("Akademie-Betrag: Hinweis bei Unsinn", /Betrag bitte als Zahl eintragen/.test(html), true);
console.log(`Komma-Test: ${ok} ok, ${fehler} Fehler`); process.exit(fehler ? 1 : 0);
