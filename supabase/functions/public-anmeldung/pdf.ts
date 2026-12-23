// Kleiner PDF-Schreiber ohne Fremdbibliothek (Runde 2, T2): Text in Helvetica (Standard-Schrift, nicht eingebettet) plus JPEG-Bilder (Unterschriften).
// Läuft unverändert in Deno (Edge Function) und in Node (Test). Keine Lizenz nötig, keine Abhängigkeit. Absichtlich schlicht:
// A4, Fließtext mit Umbruch, Überschriften, ein Fußtext je Seite, Unterschriftsblöcke. Text wird in WinAnsi (Windows-1252) geschrieben, damit ä ö ü ß € stimmen.

// Zeichenbreiten der Helvetica (1000er-Einheiten) für ASCII 32–126; Umlaute nutzen die Breite des Grundbuchstabens, Rest 556
const W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,
  667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,
  556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const GRUND: Record<string, string> = { "ä": "a", "ö": "o", "ü": "u", "Ä": "A", "Ö": "O", "Ü": "U", "é": "e", "è": "e", "ê": "e", "á": "a", "à": "a", "â": "a", "í": "i", "ó": "o", "ú": "u", "ç": "c", "ñ": "n", "ß": "s" };
const CP1252: Record<string, number> = { "Š": 0x8A, "š": 0x9A, "Œ": 0x8C, "œ": 0x9C, "Ž": 0x8E, "ž": 0x9E, "Ÿ": 0x9F, "ƒ": 0x83, "ˆ": 0x88, "˜": 0x98, "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "‰": 0x89, "‹": 0x8B, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "›": 0x9B, "™": 0x99 };

// Windows-1252-Bytes als „Binärtext“ (jedes Zeichen = ein Byte). Unbekanntes wird zu ?
// Zeichen, die es in Windows-1252 nicht gibt, aber einen lesbaren Ersatz haben (Ł → L, ę → e …): erst Sonderfälle, dann Grundbuchstabe ohne Akzent
const ERSATZ: Record<string, string> = { "Ł": "L", "ł": "l", "Đ": "D", "đ": "d", "ı": "i", "Ħ": "H", "ħ": "h", "Ŀ": "L", "ŀ": "l", "Ŋ": "N", "ŋ": "n", "Ŧ": "T", "ŧ": "t", "Ə": "E", "ə": "e", "ẞ": "SS" };
function ersatzZeichen(ch: string): string | null {
  if (ERSATZ[ch]) return ERSATZ[ch];
  const g = ch.normalize("NFD").charAt(0);
  return g && g !== ch && g.charCodeAt(0) >= 32 && g.charCodeAt(0) <= 126 ? g : null;
}
export function winAnsi(t: string): string {
  let o = "";
  for (const ch0 of t.normalize("NFC")) {
    let ch = ch0;
    const c0 = ch.codePointAt(0)!;
    if (!(c0 >= 32 && c0 <= 126) && !(c0 >= 0xA0 && c0 <= 0xFF) && CP1252[ch] === undefined) { const e = ersatzZeichen(ch); if (e) { o += e; continue; } }
    const c = ch.codePointAt(0)!;
    if (c >= 32 && c <= 126) o += ch;
    else if (c >= 0xA0 && c <= 0xFF) o += ch;
    else if (CP1252[ch] !== undefined) o += String.fromCharCode(CP1252[ch]);
    else if (c === 9 || c === 10 || c === 13) o += " ";
    else o += "?";
  }
  return o;
}
export function breite(t: string, gr: number, fett = false): number {
  let s = 0;
  for (const ch of t) {
    const c = ch.codePointAt(0)!;
    let w = 556;
    if (c >= 32 && c <= 126) w = W[c - 32];
    else if (GRUND[ch]) w = W[GRUND[ch].charCodeAt(0) - 32];
    s += w;
  }
  return (s * gr / 1000) * (fett ? 1.06 : 1);
}
// Genaue Breite für rechtsbündige Beträge und den Briefkopf (Helvetica-Bold hat eigene Breiten; breite() oben schätzt Fettschrift nur)
const WF = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,
  722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,
  556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
export function breiteGenau(t: string, gr: number, fett = false): number {
  let s = 0;
  for (const ch of t) {
    const g = GRUND[ch] && ch !== "ß" ? GRUND[ch] : ch, c = g.codePointAt(0)!;
    s += ch === "ß" ? 611 : ch === "·" ? 278 : c >= 32 && c <= 126 ? (fett ? WF : W)[c - 32] : 556;
  }
  return s * gr / 1000;
}
const esc = (b: string) => b.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

// Zeilenumbruch nach Wörtern; ein überlanges Wort wird hart getrennt
export function umbrechen(text: string, gr: number, max: number, fett = false): string[] {
  const zeilen: string[] = [];
  for (const absatz of text.split("\n")) {
    let akt = "";
    for (const wort0 of absatz.split(" ")) {
      let wort = wort0;
      while (breite(wort, gr, fett) > max) {
        let n = wort.length;
        while (n > 1 && breite(wort.slice(0, n), gr, fett) > max) n--;
        if (akt) { zeilen.push(akt); akt = ""; }
        zeilen.push(wort.slice(0, n)); wort = wort.slice(n);
      }
      const probe = akt ? akt + " " + wort : wort;
      if (breite(probe, gr, fett) <= max) akt = probe; else { if (akt) zeilen.push(akt); akt = wort; }
    }
    zeilen.push(akt);
  }
  return zeilen;
}

// Größe und Farbraum eines JPEG (Start-of-Frame lesen)
export function jpegInfo(b: Uint8Array): { w: number; h: number; komp: number } | null {
  if (b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xFF) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xFF) { i++; continue; }
    if (m === 0xD8 || (m >= 0xD0 && m <= 0xD7) || m === 0x01) { i += 2; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    if ((m >= 0xC0 && m <= 0xCF) && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
      const h = (b[i + 5] << 8) | b[i + 6], w = (b[i + 7] << 8) | b[i + 8], komp = b[i + 9];
      return w > 0 && h > 0 && (komp === 1 || komp === 3) ? { w, h, komp } : null;
    }
    i += 2 + len;
  }
  return null;
}

export type Block =
  | { art: "titel"; text: string }
  | { art: "hinweis"; text: string }            // hervorgehobener Kasten (z. B. „Entwurf“)
  | { art: "ueberschrift"; text: string }
  | { art: "absatz"; text: string }
  | { art: "zeile"; label: string; wert: string } // „Name: Mia Muster“
  | { art: "abstand"; hoehe: number }
  | { art: "platz"; hoehe: number } // so viel muss noch auf die Seite passen, sonst neue Seite (hält Zusammengehöriges zusammen)
  | { art: "unterschrift"; rolle: string; name: string; zeit: string; jpeg: Uint8Array | null }
  // Ausbildungsvertrag (Runde 4, C): Briefkopf, Kasten je Partei, Preistabelle, Ankreuzzeilen, Unterschriftsfelder zum Ausdrucken
  | { art: "kopf"; logo: Uint8Array | null; name: string; zeilen: string[] }
  | { art: "untertitel"; text: string; rechts?: string }
  | { art: "parteien"; weit?: boolean; spalten: { titel: string; zeilen: [string, string][] }[] }
  | { art: "tabelle"; kopf: string[]; breiten: number[]; rechts: boolean[]; zeilen: TabZeile[] }
  | { art: "haken"; text: string; an: boolean; klein?: string }
  | { art: "felder"; felder: Feld[] }          // je zwei nebeneinander
  | { art: "klein"; text: string }
  | { art: "seite" };                           // neue Seite beginnen
export type TabZeile = { z: string[]; fett?: boolean; gruppe?: boolean };
export type Feld = { rolle: string; name: string; ortDatum: string; jpeg: Uint8Array | null; stempel?: boolean };
// dicht = enger gesetzt (der Vertrag passt damit auf ein Blatt, Vorder- und Rückseite)
// farbe = Akzentfarbe der Fahrschule (#RRGGBB), quer = blasser Schriftzug über jede Seite (z. B. „MUSTER“)
export type Dok = { fuss: string; titel: string; blocks: Block[]; farbe?: string; quer?: string; dicht?: boolean };
const rgb = (h: string | undefined) => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h || ""); return (m ? [m[1], m[2], m[3]].map((x) => (parseInt(x, 16) / 255).toFixed(3)) : ["0.150", "0.150", "0.150"]).join(" "); };

const SEITE_B = 595, SEITE_H = 842, RAND = 56, INNEN = SEITE_B - 2 * RAND;

export function baueDokument(d: Dok): Uint8Array {
  type Seite = { ops: string[]; bilder: number[] };
  const seiten: Seite[] = [];
  const bilder: { jpeg: Uint8Array; info: { w: number; h: number; komp: number } }[] = [];
  let s!: Seite; let y = 0;
  const akzent = rgb(d.farbe), dicht = !!d.dicht, unten = dicht ? 46 : RAND + 24; // unten = tiefste Stelle über dem Fußtext
  const TG = dicht ? 9.3 : 10, ZH = dicht ? 11.8 : 13.5;                        // Schriftgröße und Zeilenhöhe im Fließtext
  const neueSeite = () => {
    s = { ops: [], bilder: [] }; seiten.push(s); y = SEITE_H - (dicht ? 42 : RAND);
    if (d.quer) { // zuerst zeichnen, damit der Text darüber liegt
      const g = Math.min(96, Math.floor(700 / breite(d.quer, 1, true))), b = breite(d.quer, g, true) * 0.7071; // lange Schriftzüge kleiner, damit sie auf die Seite passen
      s.ops.push(`BT /F2 ${g} Tf 0.93 g 0.7071 0.7071 -0.7071 0.7071 ${((SEITE_B - b) / 2 + 24).toFixed(2)} ${((SEITE_H - b) / 2 - 24).toFixed(2)} Tm (${esc(winAnsi(d.quer))}) Tj ET 0 g`);
    }
  };
  const linie = (x1: number, yy: number, x2: number, grau = 0.75, dicke = 0.6) => s.ops.push(`${grau} G ${dicke} w ${x1.toFixed(2)} ${yy.toFixed(2)} m ${x2.toFixed(2)} ${yy.toFixed(2)} l S 0 G`);
  const bild = (jpeg: Uint8Array, x: number, oben: number, maxB: number, maxH: number): number => {
    const info = jpegInfo(jpeg); if (!info) return 0;
    let bw = maxB, bh = bw * info.h / info.w; if (bh > maxH) { bh = maxH; bw = bh * info.w / info.h; }
    let nr = bilder.findIndex((q) => q.jpeg === jpeg); if (nr < 0) { bilder.push({ jpeg, info }); nr = bilder.length - 1; }
    if (!s.bilder.includes(nr)) s.bilder.push(nr);
    s.ops.push(`q ${bw.toFixed(2)} 0 0 ${bh.toFixed(2)} ${x.toFixed(2)} ${(oben - bh).toFixed(2)} cm /Im${nr} Do Q`);
    return bh;
  };
  const text = (x: number, yy: number, t: string, gr: number, fett = false, grau = 0) => {
    s.ops.push(`BT /${fett ? "F2" : "F1"} ${gr} Tf ${grau} g ${x.toFixed(2)} ${yy.toFixed(2)} Td (${esc(winAnsi(t))}) Tj ET`);
  };
  const platz = (h: number) => { if (y - h < unten) neueSeite(); };
  neueSeite();
  for (const b of d.blocks) {
    if (b.art === "titel") {
      platz(34); y -= 22; text(RAND, y, b.text, 20, true); y -= 12;
    } else if (b.art === "hinweis") {
      const z = umbrechen(b.text, 10.5, INNEN - 20, true), h = z.length * 14 + 12;
      platz(h + 8);
      s.ops.push(`0.98 0.93 0.82 rg ${RAND} ${(y - h).toFixed(2)} ${INNEN} ${h} re f 0 g`);
      s.ops.push(`0.70 0.44 0.10 RG 0.8 w ${RAND} ${(y - h).toFixed(2)} ${INNEN} ${h} re S 0 G`);
      let yy = y - 16; for (const l of z) { text(RAND + 10, yy, l, 10.5, true); yy -= 14; }
      y -= h + 10;
    } else if (b.art === "ueberschrift") {
      platz(d.farbe ? 58 : 34); y -= dicht ? 5 : 12; // mit Akzentfarbe (neuer Vertrag) bleibt die Überschrift bei ihrem Absatz
      if (d.farbe) { s.ops.push(`${akzent} rg ${RAND} ${(y - 12).toFixed(2)} 3 11 re f 0 g`); text(RAND + 9, y - 11, b.text, 11, true); } else text(RAND, y - 11, b.text, 11.5, true);
      y -= dicht ? 14.5 : 18;
    } else if (b.art === "absatz") {
      const z = umbrechen(b.text, TG, INNEN);
      for (const l of z) { platz(ZH + 0.5); y -= ZH; text(RAND, y, l, TG); }
      y -= dicht ? 2.5 : 4;
    } else if (b.art === "zeile") {
      const lw = 120, z = umbrechen(b.wert, 10, INNEN - lw);
      platz(14 * z.length);
      y -= 13.5; text(RAND, y, b.label, 10, true);
      z.forEach((l, i) => { if (i) { platz(14); y -= 13.5; } text(RAND + lw, y, l, 10); });
    } else if (b.art === "abstand") {
      y -= b.hoehe;
    } else if (b.art === "seite") {
      neueSeite();
    } else if (b.art === "kopf") {
      const oben = y + (dicht ? 10 : 14);
      if (b.logo) bild(b.logo, RAND, oben, 150, 54); else text(RAND, oben - 18, b.name, 14, true);
      let yy = oben - 9;
      [b.name, ...b.zeilen].forEach((l, i) => { const t = l, g = i ? 8 : 8.5; text(SEITE_B - RAND - breiteGenau(t, g, !i), yy, t, g, !i, i ? 0.3 : 0); yy -= 10.5; });
      y = Math.min(oben - 60, yy - 2);
      s.ops.push(`${akzent} RG 1.4 w ${RAND} ${y.toFixed(2)} m ${SEITE_B - RAND} ${y.toFixed(2)} l S 0 G`); y -= 8;
    } else if (b.art === "untertitel") {
      platz(18); y -= 6; text(RAND, y, b.text, 11, false, 0.25);
      if (b.rechts) text(SEITE_B - RAND - breiteGenau(b.rechts, 10), y, b.rechts, 10, false, 0.25);
      y -= 10;
    } else if (b.art === "klein") {
      for (const l of umbrechen(b.text, 8.5, INNEN)) { platz(12); y -= 11; text(RAND, y, l, 8.5, false, 0.3); }
      y -= 4;
    } else if (b.art === "parteien") {
      const luecke = 12, n = b.spalten.length, bw = (INNEN - luecke * (n - 1)) / n;
      const inhalt = b.spalten.map((sp) => sp.zeilen.flatMap(([l, w]) => { const lw = l ? 62 : 0; return umbrechen(w, 9.5, bw - 20 - lw).map((t, i) => ({ l: i ? "" : l, t, lw })); }));
      const zh = b.weit ? 19 : 13, h = Math.max(...inhalt.map((z) => z.length)) * zh + 28; // weit = Platz für Handschrift
      platz(h + 8);
      b.spalten.forEach((sp, i) => {
        const x = RAND + i * (bw + luecke);
        s.ops.push(`0.80 G 0.7 w ${x.toFixed(2)} ${(y - h).toFixed(2)} ${bw.toFixed(2)} ${h.toFixed(2)} re S 0 G`);
        text(x + 10, y - 15, sp.titel, 9, true, 0.35);
        let yy = y - (b.weit ? 34 : 30); for (const z of inhalt[i]) { if (z.l) text(x + 10, yy, z.l, 8.5, false, 0.4); text(x + 10 + z.lw, yy, z.t, 9.5); yy -= zh; }
      });
      y -= h + 8;
    } else if (b.art === "tabelle") {
      const summe = b.breiten.reduce((a, x) => a + x, 0), bx = b.breiten.map((x) => x / summe * INNEN);
      const zeile = (z: string[], fett: boolean, gruppe: boolean, grau = 0) => {
        const gr = gruppe ? 9 : 9.5, teile = gruppe ? [umbrechen(z[0], gr, INNEN - 12, true)] : z.map((t, i) => umbrechen(t, gr, bx[i] - 12, fett));
        const zh = dicht ? 11 : 12, h = Math.max(...teile.map((t) => t.length)) * zh + (dicht ? 3.6 : 5);
        if (y - h < unten) { neueSeite(); if (!gruppe) kopf(); }
        if (gruppe) s.ops.push(`0.95 g ${RAND} ${(y - h).toFixed(2)} ${INNEN} ${h.toFixed(2)} re f 0 g`);
        let x = RAND;
        teile.forEach((t, i) => { t.forEach((l, k) => text(!gruppe && b.rechts[i] ? x + bx[i] - 6 - breiteGenau(l, gr, fett) : x + 6, y - (dicht ? 10.3 : 11.5) - k * zh, l, gr, fett || gruppe, gruppe ? 0.25 : grau)); x += bx[i]; });
        y -= h; linie(RAND, y, SEITE_B - RAND, fett ? 0.4 : 0.85, fett ? 0.9 : 0.5);
      };
      const kopf = () => zeile(b.kopf, true, false, 0);
      platz(60); y -= 2; kopf();
      b.zeilen.forEach((z, i) => {
        if (z.gruppe && y - 48 < unten) { neueSeite(); } // Gruppen-Überschrift nie allein unten auf der Seite
        if (z.fett && i && y - 20 < unten) { neueSeite(); }
        zeile(z.z, !!z.fett, !!z.gruppe);
      });
      y -= 8;
    } else if (b.art === "platz") {
      platz(b.hoehe);
    } else if (b.art === "haken") {
      const z = umbrechen(b.text, 10, INNEN - 20), k = b.klein ? umbrechen(b.klein, 8.5, INNEN - 20) : [];
      platz(z.length * 13.5 + k.length * 11 + 4);
      y -= 13.5; s.ops.push(`0.3 G 0.9 w ${RAND + 0.5} ${(y - 1.2).toFixed(2)} 9.5 9.5 re S 0 G`);
      if (b.an) s.ops.push(`1.4 w ${RAND + 2.4} ${(y + 3.4).toFixed(2)} m ${RAND + 4.6} ${(y + 0.9).toFixed(2)} l ${RAND + 8.4} ${(y + 6.4).toFixed(2)} l S`);
      z.forEach((l, i) => { if (i) y -= 13.5; text(RAND + 20, y, l, 10); });
      k.forEach((l) => { y -= 11; text(RAND + 20, y, l, 8.5, false, 0.35); });
      y -= 4;
    } else if (b.art === "felder") {
      const je = b.felder.length === 3 ? 3 : 2, luecke = je === 3 ? 16 : 28, bw = (INNEN - luecke * (je - 1)) / je, h = 102; // drei Felder passen nebeneinander, sonst je zwei
      for (let i = 0; i < b.felder.length; i += je) {
        platz(h);
        b.felder.slice(i, i + je).forEach((f, k) => {
          const x = RAND + k * (bw + luecke), strich = y - 66;
          text(x, y - 10, f.rolle, 9.5, true);
          if (f.stempel) { s.ops.push(`0.78 G 0.7 w [3 3] 0 d ${x.toFixed(2)} ${strich.toFixed(2)} ${bw.toFixed(2)} 50 re S [] 0 d 0 G`); text(x + 6, strich + 40, "Stempel und Unterschrift", 7.5, false, 0.55); }
          if (f.jpeg) bild(f.jpeg, x + 4, y - 20, bw - 8, 42);
          linie(x, strich, x + bw, 0.35, 0.7);
          const nz = umbrechen(f.name, 8.5, bw).slice(0, 2);
          nz.forEach((l, n) => text(x, strich - 11 - n * 10, l, 8.5)); text(x, strich - 11 - nz.length * 10, f.ortDatum, 8.5, false, 0.35);
        });
        y -= h;
      }
    } else if (b.art === "unterschrift") {
      const bildH = 52, h = bildH + 58;
      platz(h + 6);
      y -= 6;
      text(RAND, y - 10, b.rolle, 10, true);
      const oben = y - 16;
      if (b.jpeg) {
        const info = jpegInfo(b.jpeg);
        if (info) {
          let bw = 190, bh = bw * info.h / info.w;
          if (bh > bildH) { bh = bildH; bw = bh * info.w / info.h; }
          bilder.push({ jpeg: b.jpeg, info }); s.bilder.push(bilder.length - 1);
          s.ops.push(`q ${bw.toFixed(2)} 0 0 ${bh.toFixed(2)} ${RAND} ${(oben - bh).toFixed(2)} cm /Im${bilder.length - 1} Do Q`);
        }
      }
      s.ops.push(`0.4 G 0.6 w ${RAND} ${(oben - bildH - 3).toFixed(2)} m ${RAND + 220} ${(oben - bildH - 3).toFixed(2)} l S 0 G`);
      text(RAND, oben - bildH - 15, b.name, 10); text(RAND, oben - bildH - 28, b.zeit, 9, false, 0.35);
      y -= h;
    }
  }
  // Fuß: auf jeder Seite
  seiten.forEach((p, i) => {
    s = p;
    const n = `Seite ${i + 1} von ${seiten.length}`, platzFuss = INNEN - breite(n, 8) - 12;
    let fuss = d.fuss; if (breite(fuss, 8) > platzFuss) { while (fuss.length > 4 && breite(fuss + "...", 8) > platzFuss) fuss = fuss.slice(0, -1); fuss = fuss.trimEnd() + "..."; } // sehr langer Name: nie in die Seitenzahl
    text(RAND, 30, fuss, 8, false, 0.4);
    text(SEITE_B - RAND - breite(n, 8), 30, n, 8, false, 0.4);
  });
  // Objekte schreiben: 1 Katalog, 2 Seiten, 3 F1, 4 F2, 5.. Bilder, danach je Seite (Inhalt, Seite)
  const teile: (string | Uint8Array)[] = [];
  const pos: number[] = [];
  let laenge = 0;
  const add = (t: string | Uint8Array) => { teile.push(t); laenge += typeof t === "string" ? t.length : t.length; };
  const obj = (nr: number, inhalt: string | (string | Uint8Array)[]) => {
    pos[nr] = laenge;
    add(`${nr} 0 obj\n`);
    if (typeof inhalt === "string") add(inhalt); else inhalt.forEach(add);
    add("\nendobj\n");
  };
  const bildNr = (i: number) => 5 + i;
  const ersteSeiteNr = 5 + bilder.length;
  add("%PDF-1.4\n%" + String.fromCharCode(0xE2, 0xE3, 0xCF, 0xD3) + "\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Count ${seiten.length} /Kids [${seiten.map((_, i) => `${ersteSeiteNr + 2 * i + 1} 0 R`).join(" ")}] >>`);
  obj(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  obj(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  bilder.forEach((b, i) => obj(bildNr(i), [`<< /Type /XObject /Subtype /Image /Width ${b.info.w} /Height ${b.info.h} /ColorSpace /${b.info.komp === 1 ? "DeviceGray" : "DeviceRGB"} /BitsPerComponent 8 /Filter /DCTDecode /Length ${b.jpeg.length} >>\nstream\n`, b.jpeg, "\nendstream"]));
  seiten.forEach((p, i) => {
    const inhalt = p.ops.join("\n");
    obj(ersteSeiteNr + 2 * i, `<< /Length ${inhalt.length} >>\nstream\n${inhalt}\nendstream`);
    const xo = p.bilder.length ? ` /XObject << ${p.bilder.map((k) => `/Im${k} ${bildNr(k)} 0 R`).join(" ")} >>` : "";
    obj(ersteSeiteNr + 2 * i + 1, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${SEITE_B} ${SEITE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xo} >> /Contents ${ersteSeiteNr + 2 * i} 0 R >>`);
  });
  const anz = ersteSeiteNr + 2 * seiten.length;
  const xref = laenge;
  add(`xref\n0 ${anz}\n0000000000 65535 f \n`);
  for (let n = 1; n < anz; n++) add(String(pos[n]).padStart(10, "0") + " 00000 n \n");
  add(`trailer\n<< /Size ${anz} /Root 1 0 R /Info << /Title (${esc(winAnsi(d.titel))}) /Producer (Fahrlehrer-Kompass) >> >>\nstartxref\n${xref}\n%%EOF\n`);
  // zusammensetzen (Text-Teile sind Binärtext: ein Zeichen = ein Byte)
  const out = new Uint8Array(laenge);
  let o = 0;
  for (const t of teile) {
    if (typeof t === "string") { for (let i = 0; i < t.length; i++) out[o++] = t.charCodeAt(i) & 0xFF; } else { out.set(t, o); o += t.length; }
  }
  return out;
}
