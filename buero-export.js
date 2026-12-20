/* Büro: CSV lesen und schreiben, gemeinsamer Baustein (Runde 1, Team 4).
   Export: „Als CSV“ an Tabellen. Excel-tauglich: UTF-8 mit BOM, Semikolon, deutsche Zahlen und Daten.
   Import: Datei lesen (UTF-8, Excel „CSV UTF-8“, Windows-1252, UTF-16), Trennzeichen erkennen, Zeilen zerlegen.
   Keine Bibliothek, keine Datenbank: nur reine Funktionen und das Herunterladen. Der Schüler-Import steht in buero-import.js.
   Tabellen bekommen den Knopf über data-csv="Dateiname" (mehrere Tabellen mit gleichem Namen = eine Datei, ein Knopf);
   data-csv-tag="Text" setzt eine erste Spalte „Tag“ (z. B. die Überschrift über einer Tagestabelle). */
(function (wurzel) {
  "use strict";
  const TRENNER = ";";

  // ---------- Schreiben ----------
  // Zellen, die Excel als Formel läse (= + - @), bekommen ein ' davor (CSV-Einschleusung). Echte Zahlen bleiben Zahlen.
  function sicher(w) {
    let t = w == null ? "" : String(w);
    // Zahlen und Telefonnummern (+49 171 …) bleiben unverändert
    if (/^[=+\-@\t\r]/.test(t) && !/^[+-]?\d[\d.,]*(\s?(%|€|EUR))?$/.test(t.trim()) && !/^\+[\d ()/-]+$/.test(t.trim())) t = "'" + t;
    return t;
  }
  function zelle(w) {
    const t = sicher(w);
    return /[";\r\n]/.test(t) || /^\s|\s$/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }
  function zeile(felder) { return felder.map(zelle).join(TRENNER); }
  // kopf: [Text], zeilen: [[Wert]] → Text mit \r\n (Excel), ohne BOM (den setzt herunterladen)
  function csvText(kopf, zeilen) {
    return [kopf].concat(zeilen).map(zeile).join("\r\n") + "\r\n";
  }
  function datumDE(iso) {
    const m = String(iso || "").slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso || "");
  }
  // 12.5 → "12,5" (ohne Tausenderpunkt, damit Excel eine Zahl erkennt)
  function zahlDE(n, stellen) {
    if (n == null || n === "" || isNaN(Number(n))) return "";
    return (stellen != null ? Number(n).toFixed(stellen) : String(Number(n))).replace(".", ",");
  }
  function dateiname(name) {
    const heute = new Date().toISOString().slice(0, 10);
    return String(name || "export").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + heute + ".csv";
  }
  function herunterladen(name, text) {
    const blob = new Blob(["\ufeff", text], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = dateiname(name); a.style.display = "none";
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return a.download;
  }

  // ---------- Tabellen auf der Seite ----------
  const sauber = (el) => (el.textContent || "").replace(/\s+/g, " ").trim();
  // Spalten ohne Überschrift (Knöpfe) und reine Knopf-Zellen bleiben draußen
  function tabelleLesen(tab) {
    const ths = [...tab.querySelectorAll("thead th")];
    const behalten = ths.map((th, i) => (sauber(th) ? i : -1)).filter((i) => i >= 0);
    const kopf = behalten.map((i) => { const c = ths[i].cloneNode(true); c.querySelectorAll(".th-unter").forEach((u) => u.remove()); return sauber(c); });
    const zeilen = [...tab.querySelectorAll("tbody tr")].map((tr) => {
      const tds = [...tr.children];
      if ((tds.length === 1 && tds[0].colSpan > 1) || tr.classList.contains("pt-frei")) return null; // Trennzeile, freies Prüfungsfenster
      return behalten.map((i) => {
        const td = tds[i]; if (!td) return "";
        const c = td.cloneNode(true);
        c.querySelectorAll("button, .knopf, [data-csv-weg]").forEach((b) => { if (!b.classList.contains("namenknopf") && !b.classList.contains("textknopf")) b.remove(); });
        return sauber(c);
      });
    }).filter(Boolean);
    return { kopf, zeilen };
  }
  function gruppeLesen(tabellen) {
    let kopf = null, mitTag = tabellen.some((t) => t.dataset.csvTag), zeilen = [];
    for (const tab of tabellen) {
      const d = tabelleLesen(tab), tag = tab.dataset.csvTag || "";
      if (!d.kopf.length) continue;
      if (!kopf) kopf = d.kopf;
      else if (d.kopf.join("|") !== kopf.join("|")) zeilen.push([], d.kopf); // andere Spalten: Leerzeile und eigener Kopf
      d.zeilen.forEach((z) => zeilen.push(mitTag ? [tag].concat(z) : z));
    }
    if (!kopf) return { kopf: [], zeilen: [] };
    return { kopf: mitTag ? ["Tag"].concat(kopf) : kopf, zeilen };
  }
  // Knopf „Als CSV“ vor die erste Tabelle jeder Gruppe (data-csv); idempotent beim Neuzeichnen
  function dekoriere(wurzelEl) {
    const alle = [...wurzelEl.querySelectorAll("table[data-csv]")];
    const gruppen = new Map();
    alle.forEach((t) => { const k = t.dataset.csv; if (!gruppen.has(k)) gruppen.set(k, []); gruppen.get(k).push(t); });
    wurzelEl.querySelectorAll(".csv-leiste").forEach((l) => l.remove());
    for (const [name, tabs] of gruppen) {
      const leiste = document.createElement("div");
      leiste.className = "csv-leiste nicht-drucken";
      leiste.innerHTML = '<button type="button" class="knopf klein" data-csv-knopf>Als CSV</button>';
      leiste.querySelector("button").addEventListener("click", () => {
        const d = gruppeLesen(tabs.filter((t) => t.isConnected));
        if (!d.kopf.length) return;
        herunterladen(name, csvText(d.kopf, d.zeilen));
      });
      const erste = tabs[0];
      const ziel = erste.closest(".tabellen-kasten") || erste;
      ziel.parentNode.insertBefore(leiste, ziel);
    }
  }

  // ---------- Lesen ----------
  // Bytes → Text: UTF-8-BOM, UTF-16-BOM, gültiges UTF-8, sonst Windows-1252 (alte Excel-Dateien, deutsche Umlaute)
  function dekodiere(bytes) {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (u[0] === 0xEF && u[1] === 0xBB && u[2] === 0xBF) return { text: new TextDecoder("utf-8").decode(u.subarray(3)), kodierung: "UTF-8" };
    if (u[0] === 0xFF && u[1] === 0xFE) return { text: new TextDecoder("utf-16le").decode(u.subarray(2)), kodierung: "UTF-16" };
    if (u[0] === 0xFE && u[1] === 0xFF) return { text: new TextDecoder("utf-16be").decode(u.subarray(2)), kodierung: "UTF-16" };
    try { return { text: new TextDecoder("utf-8", { fatal: true }).decode(u), kodierung: "UTF-8" }; }
    catch (e) { return { text: new TextDecoder("windows-1252").decode(u), kodierung: "Windows-1252" }; }
  }
  // Trennzeichen aus der ersten Zeile (außerhalb von Anführungszeichen): ; , Tab
  function erkenneTrenner(text) {
    const erste = text.replace(/^sep=.\r?\n/i, "").split(/\r?\n/).find((z) => z.trim()) || "";
    const n = { ";": 0, ",": 0, "\t": 0 };
    let in_ = false;
    for (const c of erste) { if (c === '"') in_ = !in_; else if (!in_ && c in n) n[c]++; }
    return n[";"] >= n[","] && n[";"] >= n["\t"] && n[";"] > 0 ? ";" : n["\t"] > n[","] ? "\t" : n[","] > 0 ? "," : ";";
  }
  // RFC 4180: Anführungszeichen, "" als ", Zeilenumbruch in Feldern; leere Zeilen fallen weg
  function zerlege(text, trenner) {
    text = text.replace(/^sep=.\r?\n/i, "");
    const sep = trenner || erkenneTrenner(text);
    const versatz = /^sep=./i.test(arguments[0]) ? 1 : 0; // eine entfernte sep=-Zeile zählt als Dateizeile
    const zeilen = []; let z = [], f = "", q = false, i = 0, istFeld = false, qStart = 0;
    const feldEnde = () => { z.push(f); f = ""; istFeld = false; };
    const zeileEnde = () => { feldEnde(); if (z.some((x) => x.trim() !== "")) zeilen.push(z); z = []; };
    while (i < text.length) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i += 2; continue; } q = false; i++; continue; }
        f += c; i++; continue;
      }
      if (c === '"' && (f === "" && !istFeld || /^\s*$/.test(f))) { q = true; qStart = i; istFeld = true; f = ""; i++; continue; }
      if (c === sep) { feldEnde(); i++; continue; }
      if (c === "\r") { if (text[i + 1] === "\n") i++; zeileEnde(); i++; continue; }
      if (c === "\n") { zeileEnde(); i++; continue; }
      f += c; i++;
    }
    if (f !== "" || z.length || istFeld) zeileEnde();
    // Anführungszeichen geöffnet und nie geschlossen: der Rest der Datei steckte im letzten Feld
    const offen = q ? text.slice(0, qStart).split("\n").length + versatz : 0;
    return { trenner: sep, zeilen: zeilen.map((r) => r.map((x) => x.trim())), offen };
  }

  const api = { csvText, zeile, zelle, datumDE, zahlDE, dateiname, herunterladen, tabelleLesen, gruppeLesen, dekoriere, dekodiere, erkenneTrenner, zerlege };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else wurzel.BExport = api;
})(typeof window !== "undefined" ? window : globalThis);
