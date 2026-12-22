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
  | { art: "unterschrift"; rolle: string; name: string; zeit: string; jpeg: Uint8Array | null };
export type Dok = { fuss: string; titel: string; blocks: Block[] };

const SEITE_B = 595, SEITE_H = 842, RAND = 56, INNEN = SEITE_B - 2 * RAND;

export function baueDokument(d: Dok): Uint8Array {
  type Seite = { ops: string[]; bilder: number[] };
  const seiten: Seite[] = [];
  const bilder: { jpeg: Uint8Array; info: { w: number; h: number; komp: number } }[] = [];
  let s!: Seite; let y = 0;
  const neueSeite = () => { s = { ops: [], bilder: [] }; seiten.push(s); y = SEITE_H - RAND; };
  const text = (x: number, yy: number, t: string, gr: number, fett = false, grau = 0) => {
    s.ops.push(`BT /${fett ? "F2" : "F1"} ${gr} Tf ${grau} g ${x.toFixed(2)} ${yy.toFixed(2)} Td (${esc(winAnsi(t))}) Tj ET`);
  };
  const platz = (h: number) => { if (y - h < RAND + 24) neueSeite(); };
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
      platz(34); y -= 12; text(RAND, y - 11, b.text, 11.5, true); y -= 18;
    } else if (b.art === "absatz") {
      const z = umbrechen(b.text, 10, INNEN);
      for (const l of z) { platz(14); y -= 13.5; text(RAND, y, l, 10); }
      y -= 4;
    } else if (b.art === "zeile") {
      const lw = 120, z = umbrechen(b.wert, 10, INNEN - lw);
      platz(14 * z.length);
      y -= 13.5; text(RAND, y, b.label, 10, true);
      z.forEach((l, i) => { if (i) { platz(14); y -= 13.5; } text(RAND + lw, y, l, 10); });
    } else if (b.art === "abstand") {
      y -= b.hoehe;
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
    text(RAND, 30, d.fuss, 8, false, 0.4);
    const n = `Seite ${i + 1} von ${seiten.length}`;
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
