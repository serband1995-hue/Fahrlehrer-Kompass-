/* Unterschriftfeld für Finger, Stift und Maus, gemeinsam für vertrag.html (Kunde) und das Büro (buero-vertrag.js).
   Die Striche werden als Punkte gemerkt, nicht als Bild: Dreht man das Gerät oder ändert sich die Größe, wird neu gezeichnet und
   bei Bedarf verkleinert. Es geht nichts verloren. Ausgabe als JPEG 600 × 200 auf weißem Grund (passt ins PDF).
   Benutzung: const u = KompassUnterschrift(canvas, { onChange }); u.hatInhalt(); u.jpeg(); u.leeren(); u.ende(); */
(function () {
  "use strict";
  const TINTE = "#14143c", STIFT = 2.6, RAND = 6;

  window.KompassUnterschrift = function (c, o) {
    const opt = o || {};
    let striche = [], offen = null, zeiger = null, w = 0, h = 0, x = null;
    let sicht = { k: 1, x: 0, y: 0 };                 // Anzeige = gemerkter Punkt * k + Versatz
    c.style.touchAction = "none";                     // Zeichnen statt Scrollen

    function rahmen() {
      let l = 1e9, r = -1e9, o2 = 1e9, u = -1e9;
      for (const s of striche) for (const p of s) { l = Math.min(l, p.x); r = Math.max(r, p.x); o2 = Math.min(o2, p.y); u = Math.max(u, p.y); }
      return striche.length ? { l, r, o: o2, u, b: r - l, h: u - o2 } : null;
    }
    // Passt alles so ins Feld, bleibt es stehen; sonst wird verkleinert und hineingeschoben
    function ausrichten() {
      const q = rahmen(); sicht = { k: 1, x: 0, y: 0 };
      if (!q || !w) return;
      const k = Math.min(1, (w - 2 * RAND) / Math.max(q.b, 1), (h - 2 * RAND) / Math.max(q.h, 1));
      const schieb = (von, bis, platz) => (von * k < RAND ? RAND - von * k : bis * k > platz - RAND ? platz - RAND - bis * k : 0);
      sicht = { k, x: schieb(q.l, q.r, w), y: schieb(q.o, q.u, h) };
    }
    function strich(ctx, s, fx, fy, dick) {
      ctx.lineWidth = dick;
      ctx.beginPath();
      if (s.length === 1) { ctx.arc(fx(s[0].x), fy(s[0].y), dick / 2, 0, 7); ctx.fill(); return; }
      ctx.moveTo(fx(s[0].x), fy(s[0].y));
      for (let i = 1; i < s.length; i++) ctx.lineTo(fx(s[i].x), fy(s[i].y));
      ctx.stroke();
    }
    const stil = (ctx) => { ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = TINTE; ctx.fillStyle = TINTE; };
    function malen() {
      if (!x) return;
      x.clearRect(0, 0, w, h); stil(x);
      for (const s of striche) strich(x, s, (v) => v * sicht.k + sicht.x, (v) => v * sicht.k + sicht.y, STIFT);
    }
    function einrichten() {
      const bw = c.clientWidth, bh = c.clientHeight;
      if (!bw || !bh || (bw === w && bh === h)) return; // unsichtbar oder unverändert
      w = bw; h = bh; offen = null; zeiger = null;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      x = c.getContext("2d"); x.setTransform(dpr, 0, 0, dpr, 0, 0);
      ausrichten(); malen();
    }
    const punkt = (e) => {
      const r = c.getBoundingClientRect();
      return { x: (e.clientX - r.left - c.clientLeft - sicht.x) / sicht.k, y: (e.clientY - r.top - c.clientTop - sicht.y) / sicht.k };
    };
    function ab(e) {
      if (zeiger !== null || (e.pointerType === "mouse" && e.button !== 0)) return; // nur ein Finger zählt (Handballen)
      e.preventDefault(); einrichten();
      zeiger = e.pointerId; try { c.setPointerCapture(e.pointerId); } catch (x2) { /* egal */ }
      offen = [punkt(e)]; striche.push(offen); malen();
    }
    function weiter(e) { if (e.pointerId !== zeiger || !offen) return; e.preventDefault(); offen.push(punkt(e)); malen(); }
    function hoch(e) { if (e.pointerId !== zeiger) return; zeiger = null; offen = null; if (opt.onChange) opt.onChange(); }
    c.addEventListener("pointerdown", ab); c.addEventListener("pointermove", weiter);
    c.addEventListener("pointerup", hoch); c.addEventListener("pointercancel", hoch);
    const beobachter = window.ResizeObserver ? new ResizeObserver(einrichten) : null;
    if (beobachter) beobachter.observe(c); else window.addEventListener("resize", einrichten);
    einrichten();

    return {
      leeren() { striche = []; offen = null; zeiger = null; sicht = { k: 1, x: 0, y: 0 }; malen(); if (opt.onChange) opt.onChange(); },
      // Ein Punkt oder kurzer Wisch ist keine Unterschrift
      hatInhalt() {
        const q = rahmen(); if (!q || q.b < 30) return false;
        let weg = 0; for (const s of striche) for (let i = 1; i < s.length; i++) weg += Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y);
        return weg >= 60;
      },
      jpeg() {
        const q = rahmen(), aus = document.createElement("canvas"); aus.width = 600; aus.height = 200;
        const z = aus.getContext("2d"); z.fillStyle = "#fff"; z.fillRect(0, 0, 600, 200); stil(z);
        if (q) {
          const k = Math.min(4, 576 / Math.max(q.b, 1), 176 / Math.max(q.h, 1)), dx = (600 - q.b * k) / 2 - q.l * k, dy = (200 - q.h * k) / 2 - q.o * k;
          for (const s of striche) strich(z, s, (v) => v * k + dx, (v) => v * k + dy, Math.max(2.5, Math.min(6, STIFT * k)));
        }
        return aus.toDataURL("image/jpeg", 0.85);
      },
      ende() { if (beobachter) beobachter.disconnect(); else window.removeEventListener("resize", einrichten); },
    };
  };
})();
