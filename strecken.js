/* W35 Strecken per GPS – App (🗣 Serband 29.11.2026)
   „Mach das Vorschaubild für die Strecken in Version 1. Wir arbeiten mit GPS und echten Daten, sodass die Leute, wenn sie
   draufklicken, direkt zu Google Maps oder anderen Diensten weitergeleitet werden. … Die Strecken müssen für alle Fahrlehrer
   sichtbar sein … Wir können die Strecken benennen. Da kann man Grundfahraufgaben üben. Hier Fahrstreifenwechsel.“
   - Reiter „Strecken“ unten (🗣 30.11.2026, vorher unter Mehr): Liste aller Strecken der Fahrschule (Vorschaubild = Form der Linie), Filter nach Zweck, Suche.
   - Aufnahme (Vollbild): Bildschirm wach (Wake Lock), GPS-Ampel, km/Dauer, großer Knopf „Hier merken“, „Fertig“.
     Punkte landen laufend im Handy (IndexedDB „kompass-strecke“); nach Absturz: „Unfertige Aufnahme gefunden“.
   - Speichern: Name, Zwecke, Anfang/Ende kürzen, je Merk-Punkt ein Schild. Linie wird vereinfacht (strecken-kern.js).
   - Detail: Linie als SVG ohne Kartenkacheln (kein fremder Server), Markierungen, „In Google Maps öffnen“.
   - Datenbank: Tabelle fs_strecken (Migration supabase/migrations/20261207_w35_01_strecken.sql). Fehlt sie: Hinweis statt Liste.
   Datenschutz: kein Schüler, kein Termin, keine Uhrzeiten; der Server speichert nur das Erstelldatum. */
(function () {
  "use strict";
  if (typeof SK === "undefined") return;
  const STR = (window.STR = {});
  const CACHE = "kompass-strecken-v1";
  let st = { aktiv: false, fehlt: false, uid: null, fs: null, liste: [], zeit: 0, laedt: false };
  let filter = { q: "", zweck: "" };
  let ansicht = "liste"; // "liste" | "karte" (Gebietskarte, strecken-gebiet.js); nach App-Start und Abmelden immer die Liste
  const ich = () => (typeof _authUser !== "undefined" && _authUser ? _authUser : null);
  const prof = () => (typeof _authProfile !== "undefined" && _authProfile ? _authProfile : null);
  const supa = () => { try { return typeof getSupa === "function" ? getSupa() : null; } catch (e) { return null; } };
  const e = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const meldung = (t) => { try { toast(t); } catch (x) { /* Test ohne App */ } };
  const fehltTabelle = (x) => !!x && (x.code === "42P01" || x.code === "PGRST205" || /does not exist|Could not find the table/i.test(x.message || ""));
  // W45c: Spalte gekuerzt_anfang_m/gekuerzt_ende_m fehlt (alte Datenbank)
  const spalteFehlt = (x) => !!x && (x.code === "PGRST204" || x.code === "42703" || (/gekuerzt_/.test(x.message || "") && /column|schema cache|does not exist|Could not find/i.test(x.message || "")));
  const plattform = () => SK.plattform(typeof navigator !== "undefined" ? navigator.userAgent : "");
  const v = () => document.getElementById("view");

  /* ---------- Aussehen (eigene Klassen, gleicher Stil wie Schüler/Heute) ---------- */
  (function css() {
    if (document.getElementById("strCss")) return;
    const s = document.createElement("style"); s.id = "strCss";
    s.textContent = `
.str2{--sk-linie:var(--k-akzent,#2F6B47);--sk-mk:var(--k-tinte,#24242A);--sk-ziel:var(--k-tinte,#24242A);--sk-linie-rand:#fff;}
body:not(.light) .str2{--sk-linie:#7fcf9a;--sk-ziel-t:#1b1f27;--sk-mk:#3d4a5e;--sk-ziel:#eceff4;--sk-linie-rand:#232933;}
#view .str2 .sl-titel,#view[data-seite2] .str2 .sl-titel,#view[data-seite2] .str2 .str-d-titel{font-family:var(--k-font-titel,Georgia,serif) !important;}
.str2 .sl-titel{font-size:30px;font-weight:700;margin:0;letter-spacing:-.01em;}
.str-zwecke{display:flex;gap:8px;overflow-x:auto;margin:0 -16px 14px;padding:2px 16px 4px;scrollbar-width:none;}
.str-zwecke::-webkit-scrollbar{display:none;}
.str-z{flex:0 0 auto;min-height:44px;padding:0 14px;border-radius:999px;font-size:13.5px;font-weight:700;background:var(--s2-karte,#fff);color:var(--s2-tinte,#24242A);border:1px solid var(--s2-rand,#CDCDD5);white-space:nowrap;}
.str-z.on{background:var(--s2-on,#24242A);color:var(--s2-on-t,#fff);border-color:var(--s2-on,#24242A);}
.str-z b{font-weight:700;opacity:.6;margin-left:4px;}
.str-karte{display:flex;gap:14px;align-items:center;width:100%;text-align:left;background:var(--s2-karte,#fff);border:1px solid var(--s2-rand,#CDCDD5);border-radius:18px;padding:10px 12px 10px 10px;margin:0 0 10px;color:var(--s2-tinte,#24242A);min-height:92px;}
.str-karte:active{transform:scale(.985);}
.str-bild{flex:0 0 76px;width:76px;height:76px;border-radius:14px;background:var(--str-bild-grund,#EEF2EC);display:flex;align-items:center;justify-content:center;overflow:hidden;}
body:not(.light) .str-bild{--str-bild-grund:#2b323e;}
.str-bild svg{width:76px;height:76px;display:block;}
.str-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px;}
.str-name{font-size:16px;font-weight:800;line-height:1.25;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;}
.str-meta{font-size:13px;color:var(--s2-text2,#5A5A65);font-weight:600;}
.str-chips{display:flex;flex-wrap:wrap;gap:5px;}
.str-chip{font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:999px;background:var(--k-akzent-hell,#E9E9EE);color:var(--s2-tinte,#24242A);white-space:nowrap;}
body:not(.light) .str-chip{background:#2f3846;}
.str-pfeil{color:var(--s2-text2,#5A5A65);font-size:20px;flex:0 0 auto;}
.str-leer{text-align:center;padding:26px 12px;color:var(--s2-text2,#5A5A65);font-size:14.5px;line-height:1.5;}
.str-hinweis{background:var(--k-gelb,#FBEFD9);color:var(--k-gelb-text,#7A4508);border-radius:16px;padding:12px 14px;font-size:14px;line-height:1.45;margin:0 0 12px;}
body:not(.light) .str-hinweis{background:rgba(207,154,62,.16);color:#f1d29a;}
.str-hinweis .btn-row{margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;}
.str-hinweis button{min-height:44px;padding:0 14px;border-radius:12px;font-weight:800;font-size:14px;border:1px solid currentColor;background:transparent;color:inherit;}
.str-hinweis button.voll{background:var(--k-gelb-text,#7A4508);color:#fff;border-color:transparent;}
/* Umschalter Liste | Gebietskarte */
.str2 .str-ansicht{margin-bottom:14px;}
.str-vorlesen{position:absolute;width:1px;height:1px;margin:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;}
/* Detail */
.str-d-meta{font-size:14px;color:var(--s2-text2,#5A5A65);font-weight:600;margin:4px 0 10px;}
.str-d-titel{font-family:var(--k-font-titel,Georgia,serif);font-size:28px;font-weight:700;line-height:1.15;margin:4px 0 0;letter-spacing:-.01em;overflow-wrap:anywhere;}
.str-feld{background:var(--s2-karte,#fff);border:1px solid var(--s2-rand,#CDCDD5);border-radius:18px;padding:8px;margin:12px 0;}
.str-feld .sk-linie{width:100%;height:auto;display:block;background:var(--str-bild-grund,#EEF2EC);border-radius:12px;}
body:not(.light) .str-feld .sk-linie{--str-bild-grund:#2b323e;}
.str-legende{display:flex;gap:14px;font-size:12px;color:var(--s2-text2,#5A5A65);font-weight:700;padding:8px 6px 2px;flex-wrap:wrap;}
.str-legende i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px;vertical-align:-1px;}
.str-maps{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:54px;border-radius:16px;border:0;background:var(--k-akzent,#2F6B47);color:#fff;font-size:16px;font-weight:800;}
.str-maps svg{width:20px;height:20px;}
.str-ehrlich{font-size:12.5px;color:var(--s2-text2,#5A5A65);text-align:center;margin:8px 4px 4px;line-height:1.4;}
.str-zweit{width:100%;min-height:48px;border-radius:14px;background:var(--s2-karte,#fff);border:1px solid var(--s2-rand,#CDCDD5);color:var(--s2-tinte,#24242A);font-weight:800;font-size:14.5px;margin-top:8px;}
.str-nf .sk-linie{max-height:max(150px,calc(100vh - 470px));} /* „Nachfahren“ darunter soll ohne Rollen zu sehen sein */
.str-zweit svg{width:18px;height:18px;vertical-align:-4px;margin-right:8px;}
.str-gemerkt{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:14px 0 0;padding:12px 0 0;border-top:1px solid var(--s2-rand,#CDCDD5);font-size:14px;color:var(--s2-tinte,#24242A);}
.str-gemerkt span{flex:1 1 100%;} .str-gemerkt button{flex:1 1 auto;min-height:46px;padding:4px 14px;border-radius:13px;border:1px solid var(--s2-rand,#CDCDD5);background:transparent;color:inherit;font-size:14px;font-weight:600;}
.str-abschnitt{font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--s2-text2,#5A5A65);margin:22px 2px 8px;display:flex;justify-content:space-between;}
.str-mk{display:flex;align-items:center;gap:12px;background:var(--s2-karte,#fff);border:1px solid var(--s2-rand,#CDCDD5);border-radius:16px;padding:10px 10px 10px 12px;margin-bottom:8px;}
.str-mk-nr{flex:0 0 24px;height:24px;border-radius:50%;background:var(--sk-mk);color:#fff;font-size:12px;font-weight:800;display:flex;align-items:center;justify-content:center;}
.str-mk-bild{flex:0 0 40px;display:flex;align-items:center;justify-content:center;}
.str-mk-t{flex:1;min-width:0;}
.str-mk-t b{display:block;font-size:15px;font-weight:800;}
.str-mk-t span{display:block;font-size:13px;color:var(--s2-text2,#5A5A65);overflow-wrap:anywhere;}
.str-mk-karte{flex:0 0 auto;min-height:44px;padding:0 12px;border-radius:12px;background:transparent;border:1px solid var(--s2-rand,#CDCDD5);color:var(--k-akzent,#2F6B47);font-weight:800;font-size:13.5px;}
body:not(.light) .str-mk-karte{color:var(--mint-ok,#7fcf9a);}
.str-fuss{display:flex;gap:10px;margin:18px 0 8px;}
.str-fuss button{flex:1;min-height:48px;border-radius:14px;font-weight:800;font-size:14.5px;background:transparent;border:1px solid var(--s2-rand,#CDCDD5);color:var(--s2-tinte,#24242A);}
.str-fuss button.rot{color:#9E2F22;}
body:not(.light) .str-fuss button.rot{color:#f6b0a3;}
/* Vollbild: Aufnahme und Speichern */
#strVoll{position:fixed;inset:0;z-index:50;background:var(--k-grund,#F1F1F4);color:var(--k-tinte,#24242A);display:flex;flex-direction:column;font-family:var(--k-font-text,system-ui,sans-serif);
  --sk-linie:var(--k-akzent,#2F6B47);--sk-mk:var(--k-tinte,#24242A);--sk-ziel:var(--k-tinte,#24242A);--sk-linie-rand:#fff;--s2-karte:#fff;--s2-rand:#CDCDD5;--s2-tinte:#24242A;--s2-text2:#5A5A65;--s2-on:#24242A;--s2-on-t:#fff;}
body:not(.light) #strVoll{background:var(--bg,#1b1f27);color:var(--txt,#eceff4);--sk-linie:#7fcf9a;--sk-ziel-t:#1b1f27;--sk-mk:#3d4a5e;--sk-ziel:#eceff4;--sk-linie-rand:#232933;--s2-karte:var(--surface);--s2-rand:var(--line);--s2-tinte:var(--txt);--s2-text2:#b2bac7;--s2-on:#3d4a5e;--s2-on-t:#fff;}
#strVoll[hidden]{display:none;}
/* Aufnahme immer dunkel wie der Fahrstunden-Modus (Empfehlung a, HS10 29.11.2026): blendet beim Fahren nicht, auch nachts */
#strVoll.sa-dunkel{background:#1b1f27;color:#eceff4;--sk-linie:#7fcf9a;--sk-mk:#3d4a5e;--sk-ziel:#eceff4;--sk-ziel-t:#1b1f27;--sk-linie-rand:#232933;--s2-karte:#232933;--s2-rand:#38414f;--s2-tinte:#eceff4;--s2-text2:#b2bac7;--k-akzent:#3f7f58;}
#strVoll.sa-dunkel .sa-fertig{border-color:#eceff4;}
#strVoll.sa-dunkel .sa-merken{box-shadow:0 8px 22px rgba(0,0,0,.4);}
#strVoll,#strVoll *:not(svg):not(svg *){font-family:var(--k-font-text,"Manrope",system-ui,sans-serif) !important;}
.sw-blatt,.sw-blatt *:not(svg):not(svg *){font-family:var(--k-font-text,"Manrope",system-ui,sans-serif) !important;}
.sa-kopf{display:flex;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top)) 14px 8px;}
.sa-x{width:44px;height:44px;border-radius:22px;border:1px solid var(--s2-rand);background:var(--s2-karte);color:var(--s2-tinte);font-size:18px;font-weight:700;}
.sa-titel{flex:1;font-weight:800;font-size:15px;display:flex;align-items:center;gap:8px;min-width:0;}
.sa-live{width:13px;height:13px;border-radius:50%;background:#ff5a47;box-shadow:0 0 0 3px rgba(255,90,71,.28);flex:0 0 auto;animation:saPuls 1.4s infinite;}
@keyframes saPuls{0%,100%{opacity:1}50%{opacity:.55}}
.sa-gps{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 12px;border-radius:999px;font-size:13px;font-weight:800;border:1px solid var(--s2-rand);background:var(--s2-karte);}
.sa-gps i{width:10px;height:10px;border-radius:50%;background:#9aa0aa;}
.sa-gps.gut i{background:#2e9d52;} .sa-gps.schwach i{background:#e0a020;} .sa-gps.kein i{background:#cf3a2a;}
.sa-zahlen{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;padding:6px 14px 0;}
.sa-zahl{background:var(--s2-karte);border:1px solid var(--s2-rand);border-radius:16px;padding:10px 10px 8px;text-align:center;}
.sa-zahl b{display:block;font-size:26px;font-weight:800;font-variant-numeric:tabular-nums;line-height:1.1;}
.sa-zahl span{font-size:12px;font-weight:700;color:var(--s2-text2);text-transform:uppercase;letter-spacing:.06em;}
.sa-linie{flex:1 1 auto;min-height:90px;margin:10px 14px 0;border-radius:18px;background:var(--s2-karte);border:1px solid var(--s2-rand);display:flex;align-items:center;justify-content:center;overflow:hidden;}
.sa-linie svg{width:100%;height:100%;}
.sa-leer{font-size:14px;color:var(--s2-text2);padding:10px;text-align:center;}
.sa-merken{margin:12px 14px 0;flex:0 0 auto;min-height:min(32vh,240px);border-radius:28px;border:0;background:var(--k-akzent,#2F6B47);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;font-size:30px;font-weight:800;box-shadow:0 8px 22px rgba(47,107,71,.28);}
.sa-merken small{font-size:15px;font-weight:700;opacity:.85;}
.sa-merken svg{width:42px;height:42px;}
.sa-merken:active{transform:scale(.98);}
.sa-fuss{display:flex;gap:10px;padding:12px 14px calc(12px + env(safe-area-inset-bottom));}
.sa-fertig{flex:1;min-height:58px;border-radius:18px;border:2px solid var(--s2-tinte);background:var(--s2-karte);color:var(--s2-tinte);font-size:18px;font-weight:800;}
.sa-hinweis.an{color:#7fcf9a;}
.sa-hinweis{font-size:14px;font-weight:700;color:var(--s2-tinte);text-align:center;padding:8px 14px 0;line-height:1.35;}
.sa-wach{font-size:12.5px;padding:8px 12px;margin:8px 14px 0;border-radius:12px;background:var(--k-gelb,#FBEFD9);color:var(--k-gelb-text,#7A4508);}
.sa-rumpf{display:flex;flex-direction:column;flex:1;min-height:0;}
.sa-links{display:flex;flex-direction:column;min-height:0;flex:1;}
@media (orientation:landscape) and (max-height:520px){
  .sa-rumpf{display:grid;grid-template-columns:1fr 1fr;gap:0;flex:1;min-height:0;}
  .sa-merken{min-height:0;margin-top:10px;} .sa-linie{min-height:0;}
}
/* Speichern */
.ss-rumpf{flex:1;overflow-y:auto;padding:0 16px 20px;-webkit-overflow-scrolling:touch;}
.ss-rumpf .str-feld{margin-top:4px;}
.ss-lab{display:block;font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--s2-text2);margin:18px 2px 8px;}
.ss-name{width:100%;min-height:50px;border-radius:14px;border:1px solid var(--feld,#85858f);background:var(--s2-karte);color:var(--s2-tinte);font-size:16px;padding:0 14px;font-family:inherit;}
.ss-zwecke{display:flex;flex-wrap:wrap;gap:8px;}
.ss-zwecke .str-z{min-height:44px;}
.ss-kurz{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
.ss-kurz label{background:var(--s2-karte);border:1px solid var(--s2-rand);border-radius:14px;padding:10px 12px;font-size:13px;font-weight:700;color:var(--s2-text2);}
.ss-kurz b{color:var(--s2-tinte);float:right;}
.ss-kurz input{width:100%;height:44px;margin:4px 0 0;accent-color:var(--k-akzent,#2F6B47);background:transparent;-webkit-appearance:none;appearance:none;}
.ss-kurz input::-webkit-slider-runnable-track{height:8px;border-radius:4px;background:var(--s2-rand);}
.ss-kurz input::-webkit-slider-thumb{-webkit-appearance:none;width:30px;height:30px;margin-top:-11px;border-radius:50%;background:var(--k-akzent,#2F6B47);border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.3);}
.ss-kurz input::-moz-range-track{height:8px;border-radius:4px;background:var(--s2-rand);}
.ss-kurz input::-moz-range-thumb{width:26px;height:26px;border-radius:50%;background:var(--k-akzent,#2F6B47);border:3px solid #fff;}
.ss-mk{display:flex;align-items:center;gap:10px;background:var(--s2-karte);border:1px solid var(--s2-rand);border-radius:16px;padding:8px 10px;margin-bottom:8px;}
.ss-mk-wahl{flex:1;display:flex;align-items:center;gap:10px;min-height:52px;background:transparent;border:0;color:var(--s2-tinte);text-align:left;padding:0;min-width:0;}
.ss-mk-wahl .leer{font-weight:800;color:var(--k-akzent,#2F6B47);}
body:not(.light) .ss-mk-wahl .leer{color:var(--mint-ok,#7fcf9a);}
.ss-mk-wahl b{display:block;font-size:15px;}
.ss-mk-wahl span span{display:block;font-size:12.5px;color:var(--s2-text2);font-weight:600;overflow-wrap:anywhere;}
.ss-mk-weg{width:44px;height:44px;border-radius:12px;border:1px solid var(--s2-rand);background:transparent;color:var(--s2-text2);font-size:16px;flex:0 0 auto;}
.ss-fuss{display:flex;gap:10px;padding:10px 16px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--s2-rand);background:var(--k-grund,#F1F1F4);}
body:not(.light) .ss-fuss{background:var(--bg,#1b1f27);}
.ss-fuss button{min-height:54px;border-radius:16px;font-weight:800;font-size:16px;}
.ss-verwerfen{flex:0 0 auto;padding:0 18px;background:transparent;border:1px solid var(--s2-rand);color:var(--s2-tinte);}
.ss-speichern{flex:1;border:0;background:var(--k-akzent,#2F6B47);color:#fff;}
.ss-dsgvo{font-size:12.5px;color:var(--s2-text2);margin:16px 2px 0;line-height:1.45;}
/* Schild nachtragen (große Linie, Marker, Schieber) */
.ss-nachtragen{margin:0 0 4px;} .ss-nachtragen:disabled{opacity:.55;}
.sn-rumpf{flex:1;min-height:0;display:flex;flex-direction:column;}
.sn-feld{flex:1 1 auto;min-height:0;position:relative;margin:2px 16px 0;border-radius:18px;background:var(--str-bild-grund,#EEF2EC);box-shadow:inset 0 0 0 1px var(--s2-rand);overflow:hidden;touch-action:manipulation;-webkit-tap-highlight-color:transparent;cursor:pointer;}
body:not(.light) .sn-feld{--str-bild-grund:#2b323e;}
.sn-feld svg{position:absolute;inset:0;width:100%;height:100%;display:block;}
.sn-bedien{flex:0 0 auto;padding:12px 16px 2px;}
.sn-wo{display:flex;align-items:baseline;justify-content:space-between;gap:10px;} .sn-wo b{font-size:17px;font-weight:800;} .sn-wo span{font-size:12.5px;font-weight:600;color:var(--s2-text2);font-variant-numeric:tabular-nums;white-space:nowrap;}
.sn-schieber{display:block;width:100%;height:44px;margin:2px 0 0;background:transparent;-webkit-appearance:none;appearance:none;}
.sn-schieber::-webkit-slider-runnable-track{height:6px;border-radius:3px;background:var(--s2-rand);}
.sn-schieber::-webkit-slider-thumb{-webkit-appearance:none;width:28px;height:28px;margin-top:-11px;border-radius:50%;background:#2F7DD1;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.3);}
.sn-schieber::-moz-range-track{height:6px;border-radius:3px;background:var(--s2-rand);}
.sn-schieber::-moz-range-thumb{width:24px;height:24px;border-radius:50%;background:#2F7DD1;border:3px solid #fff;}
.sn-schritt{display:flex;gap:8px;} .sn-schritt button{flex:1 1 0;min-width:0;padding:0 4px;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:manipulation;min-height:44px;border-radius:13px;border:1px solid var(--s2-rand);background:var(--s2-karte);color:var(--s2-tinte);font-size:13.5px;font-weight:700;} .sn-schritt button[hidden]{display:none;}
.sn-tipp{margin:1px 0 0;font-size:12.5px;line-height:1.35;font-weight:600;color:var(--s2-text2);}
.sn-maps{display:block;width:100%;min-height:44px;margin-top:2px;padding:0;border:0;background:transparent;color:var(--k-akzent,#2F6B47);font-size:13.5px;font-weight:800;}
body:not(.light) .sn-maps{color:var(--mint-ok,#7fcf9a);}
.sn-fuss{padding-top:10px;} .sn-fuss .ss-speichern:disabled{opacity:.55;}
@media (orientation:landscape) and (max-height:520px){
  .sn-rumpf{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);} .sn-feld{margin:0 0 8px 16px;} .sn-bedien{padding:0 16px;overflow-y:auto;} .sn-schieber{margin:0;} .sn-wo{flex-wrap:wrap;gap:0 10px;}
  .sn-fuss{padding-top:6px;padding-bottom:calc(6px + env(safe-area-inset-bottom));} .sn-fuss button{min-height:46px;}
}
/* Schild-Auswahl (Fenster) */
.sw-raster{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;}
.sw-s{display:flex;flex-direction:column;align-items:center;gap:6px;min-height:96px;padding:10px 4px 8px;border-radius:14px;border:1px solid var(--line);background:var(--surface);color:var(--txt);font-size:12.5px;font-weight:700;text-align:center;line-height:1.2;}
.sw-s.on{border:2px solid var(--k-akzent,#2F6B47);background:var(--k-akzent-hell,#E9E9EE);}
body:not(.light) .sw-s.on{background:#2f3846;border-color:var(--mint-ok,#7fcf9a);}
.sw-zusatz{margin-top:12px;}
.sw-zusatz textarea,.sw-zusatz input{width:100%;border-radius:12px;border:1px solid var(--feld,#85858f);background:var(--surface);color:var(--txt);font:inherit;font-size:16px;padding:10px 12px;}
.sw-zusatz textarea{min-height:72px;resize:vertical;}
.sw-rest{font-size:12px;color:var(--muted);text-align:right;margin-top:4px;}
`;
    document.head.appendChild(s);
  })();

  /* ---------- Laden und Zwischenspeicher ---------- */
  STR.aktiv = () => { const u = ich(), p = prof(); return !!(u && p && p.fahrschule_id && st.uid === u.id && st.fs === p.fahrschule_id); };
  function cacheLesen() {
    const u = ich(), p = prof(); if (!u || !p || !p.fahrschule_id) return false;
    try { const o = JSON.parse(localStorage.getItem(CACHE) || "null"); if (!o || o.uid !== u.id || o.fs !== p.fahrschule_id) return false; st = Object.assign(st, { uid: o.uid, fs: o.fs, liste: o.liste || [], zeit: 0 }); return true; } catch (x) { return false; }
  }
  function cacheSchreiben() { try { const j = JSON.stringify({ uid: st.uid, fs: st.fs, liste: st.liste });
      // Höchstens ~300 KB: der Platz im Handy-Speicher gehört vor allem den Schülerdaten
      if (j.length > 300000) { localStorage.removeItem(CACHE); return; } localStorage.setItem(CACHE, j); } catch (x) { try { localStorage.removeItem(CACHE); } catch (y) {} /* voll: lieber keinen als einen alten Stand */ } }
  STR.vergessen = function () { try { if (window.SF) window.SF.vergessen(); } catch (x) {} ansicht = "liste"; filter = { q: "", zweck: "" }; try { if (window.GB) window.GB.vergessen(); } catch (x) {} st = { aktiv: false, fehlt: false, uid: null, fs: null, liste: [], zeit: 0, laedt: false }; try { localStorage.removeItem(CACHE); } catch (x) {} if (E && E.id) { E = null; N = null; vollZu(); } entwuerfeAufraeumen(true); }; // offenes Bearbeiten zu, sonst merkte es sich im nächsten Konto
  STR.laden = async function (sofort) {
    const u = ich(), p = prof(), s = supa();
    if (!u || !p || !p.fahrschule_id) return false;
    if (st.uid !== u.id || st.fs !== p.fahrschule_id) { st.liste = []; cacheLesen(); }
    if (!s || st.laedt || (!sofort && Date.now() - st.zeit < 30000)) return st.uid === u.id;
    st.laedt = true;
    try {
      const r = await s.from("fs_strecken").select("id,fahrschule_id,name,zwecke,punkte,markierungen,laenge_m,verfasser_id,verfasser_vorname,erstellt_am,geaendert_am").eq("fahrschule_id", p.fahrschule_id).order("erstellt_am", { ascending: false }).limit(500);
      if (r.error) { if (fehltTabelle(r.error)) st.fehlt = true; return false; }
      if (!ich() || ich().id !== u.id) return false;
      st = Object.assign(st, { uid: u.id, fs: p.fahrschule_id, liste: Array.isArray(r.data) ? r.data : [], zeit: Date.now(), fehlt: false });
      cacheSchreiben(); entwuerfeAufraeumen(); try { if (window.SF) window.SF.aufraeumen(st.liste); } catch (x) {}
      return true;
    } catch (x) { return false; } finally { st.laedt = false; }
  };
  // Für Vorschau und Tests: fester Stand ohne Datenbank
  STR.setzen = function (liste, fehlt) { const u = ich(), p = prof(); st = Object.assign(st, { uid: u && u.id, fs: p && p.fahrschule_id, liste: liste || [], zeit: Date.now(), fehlt: !!fehlt }); };
  STR.liste_ = () => st.liste;

  /* ---------- Handy-Speicher für die laufende Aufnahme (IndexedDB) ---------- */
  const IDB = { db: null };
  IDB.oeffnen = function () {
    if (IDB.db) return Promise.resolve(IDB.db);
    return new Promise((ok, nein) => {
      if (typeof indexedDB === "undefined") { nein(new Error("kein IndexedDB")); return; }
      const r = indexedDB.open("kompass-strecke", 1);
      r.onupgradeneeded = () => { const d = r.result; d.createObjectStore("meta"); d.createObjectStore("punkte", { autoIncrement: true }); d.createObjectStore("merk", { autoIncrement: true }); };
      r.onsuccess = () => { IDB.db = r.result; ok(IDB.db); }; r.onerror = () => nein(r.error);
    });
  };
  IDB.tun = async function (laden, modus, fn) {
    const d = await IDB.oeffnen();
    return new Promise((ok, nein) => { const t = d.transaction(laden, modus); let erg; Promise.resolve(fn(t)).then((x) => { erg = x; }); t.oncomplete = () => ok(erg); t.onerror = () => nein(t.error); t.onabort = () => nein(t.error); });
  };
  const anfrage = (r) => new Promise((ok, nein) => { r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error); });
  IDB.meta = (wert) => IDB.tun(["meta"], "readwrite", (t) => { t.objectStore("meta").put(wert, "a"); });
  IDB.punkt = (p) => IDB.tun(["punkte"], "readwrite", (t) => { t.objectStore("punkte").add(p); });
  IDB.merk = (p) => IDB.tun(["merk"], "readwrite", (t) => { t.objectStore("merk").add(p); });
  IDB.alles = () => IDB.tun(["meta", "punkte", "merk"], "readonly", async (t) => {
    const [m, p, k] = await Promise.all([anfrage(t.objectStore("meta").get("a")), anfrage(t.objectStore("punkte").getAll()), anfrage(t.objectStore("merk").getAll())]);
    return { meta: m || null, punkte: p || [], merk: k || [] };
  });
  IDB.merkErsetzen = (liste) => IDB.tun(["merk"], "readwrite", (t) => { const o = t.objectStore("merk"); o.clear(); liste.forEach((m) => o.add({ lat: m.lat, lon: m.lon })); });
  IDB.leeren = () => IDB.tun(["meta", "punkte", "merk"], "readwrite", (t) => { ["meta", "punkte", "merk"].forEach((n) => t.objectStore(n).clear()); });
  STR._idb = IDB;

  /* ---------- Liste (Reiter „Strecken“) ---------- */
  let unfertig = null; // { meta, punkte, merk } aus dem Handy-Speicher
  async function unfertigPruefen() {
    try { const a = await IDB.alles(); const u = ich() && ich().id;
      unfertig = a && a.meta && (!a.meta.uid || a.meta.uid === u) && (a.punkte.length || a.merk.length || a.meta.phase === "speichern") ? a : null; } catch (x) { unfertig = null; }
    return unfertig;
  }
  function karteHTML(s) {
    const z = (s.zwecke || []).slice(0, 3), mehr = (s.zwecke || []).length - z.length, n = (s.markierungen || []).length;
    return `<button class="str-karte" data-str="${e(s.id)}" aria-label="${e(s.name)} öffnen">
      <span class="str-bild">${SK.svg(s.punkte, { w: 76, h: 76, klein: true, label: "Form der Strecke " + s.name })}</span>
      <span class="str-txt"><span class="str-name">${e(s.name)}</span>
        ${z.length ? `<span class="str-chips">${z.map((k) => `<span class="str-chip">${e(SK.zweckText(k))}</span>`).join("")}${mehr > 0 ? `<span class="str-chip">+${mehr}</span>` : ""}</span>` : ""}
        <span class="str-meta">${SK.kmText(s.laenge_m)}, ${n ? n + (n === 1 ? " Schild" : " Schilder") : "Noch nicht erfasst"}${s.verfasser_vorname ? ", " + e(s.verfasser_vorname) : ""}</span></span>
      <span class="str-pfeil" aria-hidden="true">›</span></button>`;
  }
  function unfertigHTML() {
    if (!unfertig) return "";
    const km = SK.kmText(SK.laenge(unfertig.punkte.map((p) => [p.lat, p.lon]))), n = unfertig.merk.length;
    return `<div class="str-hinweis" role="status"><b>Unfertige Aufnahme gefunden</b> (${km}, ${n} gemerkt). Weiter aufnehmen oder speichern?
      <div class="btn-row"><button class="voll" id="strWeiterSp">Speichern …</button><button id="strWeiterAuf">Weiter aufnehmen</button><button id="strWeiterWeg">Verwerfen</button></div></div>`;
  }
  STR.liste = function () {
    const vw = v(); if (!vw) return;
    try { $("#tbTitle").textContent = "Strecken"; } catch (x) {}
    const p = prof();
    // Aufnehmen nur in der eigenen Ansicht mit Fahrschule (Gesamtansicht und Super-Admin ohne Fahrschule: nur ansehen)
    // Gebietskarte: nur mit Fahrschule, vorhandener Tabelle und beiden Dateien (halb geladenes Update: Liste wie immer)
    const mitGebiet = !!(p && p.fahrschule_id && !st.fehlt && gebietDa());
    if (!mitGebiet) ansicht = "liste";
    if (typeof setFab === "function") setFab(ansicht === "liste" && darfAufnehmen() ? "strecke" : false);
    const alle = st.liste || [];
    const zaehl = {}; alle.forEach((s) => (s.zwecke || []).forEach((k) => { zaehl[k] = (zaehl[k] || 0) + 1; }));
    const zwecke = SK.ZWECKE.filter((z) => zaehl[z.k]).concat(Object.keys(zaehl).filter((k) => !SK.ZWECKE.some((z) => z.k === k)).map((k) => ({ k, t: k })));
    if (filter.zweck && !zaehl[filter.zweck]) filter.zweck = "";
    gezeichnet = standJetzt();
    if (ansicht === "karte") { const neuOffen = !document.getElementById("strGebiet"); gebietSeite(vw); if (neuOffen) karteInsBild(vw); return; }
    const treffer = SK.filtern(alle, filter.q, filter.zweck);
    let rumpf;
    if (!p || !p.fahrschule_id) rumpf = `<p class="str-leer">Strecken gibt es je Fahrschule. Bitte mit einem Konto einer Fahrschule öffnen.</p>`;
    else if (st.fehlt) rumpf = `<p class="str-leer">Die Strecken werden gerade eingerichtet. Bald kannst du hier Strecken aufnehmen und mit allen Kollegen teilen.</p>`;
    else if (!alle.length) rumpf = `<p class="str-leer">Noch keine Strecken.<br>Tippe auf <b>Strecke aufnehmen</b> und fahre eine Runde. Alle Fahrlehrer der Fahrschule sehen sie danach.</p>`;
    else if (!treffer.length) rumpf = `<p class="str-leer">Keine Strecke passt zu dieser Suche.</p>`;
    else rumpf = treffer.map(karteHTML).join("");
    vw.innerHTML = `<div class="view-inner view-wide fade-up str2 schueler2">${mitGebiet ? umschalterHTML() : ""}
      <div class="sl-kopf"><h1 class="sl-titel">Strecken</h1><span class="sl-zahl">${alle.length} ${alle.length === 1 ? "Strecke" : "Strecken"}</span></div>
      ${unfertigHTML()}
      ${alle.length ? `<div class="search-wrap" style="margin:0 0 12px;"><span class="search-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg></span><input id="strSuche" type="search" placeholder="Strecke suchen …" autocomplete="off" value="${e(filter.q)}"></div>
      <div class="str-zwecke" role="group" aria-label="Nach Zweck filtern"><button class="str-z${filter.zweck ? "" : " on"}" data-zweck="" aria-pressed="${!filter.zweck}">Alle<b>${alle.length}</b></button>${zwecke.map((z) => `<button class="str-z${filter.zweck === z.k ? " on" : ""}" data-zweck="${e(z.k)}" aria-pressed="${filter.zweck === z.k}">${e(z.t)}<b>${zaehl[z.k]}</b></button>`).join("")}</div>` : ""}
      <div id="strListe">${rumpf}</div>
      <div style="height:150px" aria-hidden="true"></div></div>`;
    umschalterBinden(vw);
    vw.querySelectorAll("[data-str]").forEach((b) => b.addEventListener("click", () => routeStreckeDetail(b.dataset.str)));
    vw.querySelectorAll("[data-zweck]").forEach((b) => b.addEventListener("click", () => { filter.zweck = b.dataset.zweck; STR.liste(); }));
    const q = document.getElementById("strSuche");
    if (q) q.addEventListener("input", () => { filter.q = q.value; const t = SK.filtern(alle, filter.q, filter.zweck); const l = document.getElementById("strListe"); if (l) { l.innerHTML = t.length ? t.map(karteHTML).join("") : `<p class="str-leer">Keine Strecke passt zu dieser Suche.</p>`; l.querySelectorAll("[data-str]").forEach((b) => b.addEventListener("click", () => routeStreckeDetail(b.dataset.str))); } });
    const w1 = document.getElementById("strWeiterSp"), w2 = document.getElementById("strWeiterAuf"), w3 = document.getElementById("strWeiterWeg");
    if (w1) w1.addEventListener("click", () => speichernOeffnen(entwurfAusSpeicher(unfertig)));
    if (w2) w2.addEventListener("click", () => { STR.ausFahrstunde = false; STR.aufnahme(true); });
    if (w3) w3.addEventListener("click", async () => { if (!confirm("Die unfertige Aufnahme wirklich verwerfen?")) return; try { await IDB.leeren(); } catch (x) {} unfertig = null; STR.liste(); });
    // Im Hintergrund: unfertige Aufnahme suchen und frischen Stand holen (danach einmal neu zeichnen, wenn die Seite noch offen ist)
    const vorher = JSON.stringify([unfertig && unfertig.meta, st.liste.length, st.zeit, st.fehlt]);
    Promise.all([unfertigPruefen(), STR.laden(false)]).then(() => {
      const jetzt = JSON.stringify([unfertig && unfertig.meta, st.liste.length, st.zeit, st.fehlt]);
      if (jetzt !== vorher && document.getElementById("strListe") && !document.getElementById("strSuche")?.matches(":focus")) STR.liste();
      else if (document.getElementById("strGebiet")) gebietNachLaden(); // inzwischen auf die Gebietskarte gewechselt
    });
  };

  /* ---------- Gebietskarte (Anschluss an strecken-gebiet.js) ---------- */
  let gezeichnet = "", gebietLaedt = false, nochmalLaeuft = false;
  const gebietDa = () => !!(window.GK && window.GB && typeof window.GB.zeichnen === "function");
  const standJetzt = () => JSON.stringify([st.liste.length, st.zeit, st.fehlt]);
  const darfAufnehmen = () => { const p = prof(); return !(typeof _fsAgg !== "undefined" && _fsAgg) && !!(p && p.fahrschule_id) && !st.fehlt; };
  function umschalterHTML() {
    const k = (a, t) => `<button type="button" class="seg-i${ansicht === a ? " on" : ""}" role="tab" aria-selected="${ansicht === a}" data-ansicht="${a}">${t}</button>`;
    return `<div class="seg str-ansicht" role="tablist" aria-label="Ansicht">${k("liste", "Liste")}${k("karte", "Gebietskarte")}</div>`;
  }
  function umschalterBinden(vw) {
    vw.querySelectorAll("[data-ansicht]").forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.ansicht === ansicht) return;
      ansicht = b.dataset.ansicht; STR.liste();
      const neu = vw.querySelector(`[data-ansicht="${ansicht}"]`); if (neu) neu.focus({ preventScroll: true });
    }));
    try { _titelDoppeltPruefen(); } catch (x) {} // „Strecken“ steht in der Kopfzeile, sobald die große Überschrift fehlt
  }
  function gebietSeite(vw) {
    vw.innerHTML = `<div class="view-inner view-wide str2 schueler2">${umschalterHTML()}
      <h1 class="str-vorlesen">Gebietskarte der Strecken</h1>
      <div id="strGebiet"></div></div>`;
    umschalterBinden(vw);
    gebietZeichnen(st.laedt || !st.zeit); // ohne frischen Stand wird unten gleich geladen
    STR.laden(false).then(gebietNachLaden, gebietNachLaden);
  }
  // Quer ist die Karte beim Öffnen sonst kaum zu sehen: so weit rollen, dass sie samt Plus und Minus im Bild ist
  function karteInsBild(vw) {
    const k = document.getElementById("gbKarte"), l = document.getElementById("tabbar"); if (!k || !matchMedia("(orientation:landscape) and (max-height:520px)").matches) return; // hochkant bliebe sonst der Hinweis oben nicht stehen
    const r = k.getBoundingClientRect(), v0 = vw.getBoundingClientRect(), lo = l ? l.getBoundingClientRect() : null;
    const unten = lo && lo.height && lo.top > v0.top + 100 ? Math.min(lo.top, v0.bottom) : v0.bottom;
    if (r.bottom + 8 > unten) vw.scrollTop += Math.max(0, r.top - v0.top - 10);
  }
  function gebietZeichnen(laedt) {
    const feld = document.getElementById("strGebiet"); if (!feld || !gebietDa()) return;
    gebietLaedt = laedt;
    const alle = st.liste || [], such = String(filter.q || "").trim();
    window.GB.zeichnen(feld, { strecken: SK.filtern(alle, filter.q, filter.zweck), quelle: st.liste, alle: alle.length,
      filterText: [filter.zweck ? SK.zweckText(filter.zweck) : "", such ? `Suche „${such}“` : ""].filter(Boolean).join(", "),
      frisch: st.zeit > 0, laedt, darfAufnehmen: darfAufnehmen() }, {
      alleZeigen: () => { filter = { q: "", zweck: "" }; STR.liste(); },
      aufnehmen: () => { STR.ausFahrstunde = false; STR.aufnahme(); },
      laden: nochmalLaden,
      oeffnen: (id) => routeStreckeDetail(id),
    });
  }
  // Läuft schon ein Laden, kehrt STR.laden sofort zurück. Dann warten, höchstens 15 s. Geklappt hat es nur, wenn st.zeit > 0 ist.
  async function ladenAbwarten() { for (let i = 0; i < 75 && st.laedt; i++) await new Promise((ok) => setTimeout(ok, 200)); }
  async function gebietNachLaden() { await ladenAbwarten(); if (!nochmalLaeuft) gebietNeu(); }
  function gebietNeu() {
    if (!document.getElementById("strGebiet") || !gebietDa()) return;
    window.GB.danach(() => { // liegt ein Finger auf der Karte, erst nach dem Loslassen
      if (!document.getElementById("strGebiet")) return;
      if (standJetzt() !== gezeichnet) STR.liste();
      else if (gebietLaedt) gebietZeichnen(false); // nichts bekommen: nur das Feld neu, sonst lädt es endlos
    });
  }
  async function nochmalLaden() {
    if (nochmalLaeuft) return; nochmalLaeuft = true;
    try { gebietZeichnen(true); if (st.laedt) await ladenAbwarten(); else await STR.laden(true); } finally { nochmalLaeuft = false; }
    if (!document.getElementById("strGebiet")) return;
    gebietNeu();
    if (!st.zeit && !st.fehlt) meldung("Gerade kein Internet.");
  }

  /* ---------- Detail ---------- */
  const MAPS_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.6"/></svg>';
  const oeffne = (url) => { if (!url) return; try { window.open(url, "_blank", "noopener"); } catch (x) { location.href = url; } };
  // Nachfahren (strecken-fuehrung.js): null, solange es für dieses Konto nicht freigegeben ist oder eine Datei fehlt
  function nachfahren(s, darf) {
    const F = window.SF, K = window.FK; if (!F || !K || !F.darf() || !K.linie(s.punkte)) return null;
    return { da: darf ? F.gemerkt(s.id) : [], pfeil: F.PFEIL };
  }
  STR.detail = function (id) {
    const vw = v(); if (!vw) return;
    const s = (st.liste || []).find((x) => x.id === id);
    try { $("#tbTitle").textContent = "Strecke"; } catch (x) {}
    if (typeof setFab === "function") setFab(false);
    if (!s) { vw.innerHTML = `<div class="view-inner view-read fade-up str2"><p class="str-leer">Diese Strecke gibt es nicht mehr.</p></div>`; return; }
    const mk = s.markierungen || [], darf = SK.darfAendern(s, prof(), ich() && ich().id) && !(typeof _fsAgg !== "undefined" && _fsAgg), pf = plattform(), nf = nachfahren(s, darf);
    vw.innerHTML = `<div class="view-inner view-read fade-up str2">
      <h1 class="str-d-titel">${e(s.name)}</h1>
      <div class="str-d-meta">${SK.kmText(s.laenge_m)}, ${mk.length} ${mk.length === 1 ? "Markierung" : "Markierungen"}${s.verfasser_vorname ? ", von " + e(s.verfasser_vorname) : ""}${s.erstellt_am ? ", " + SK.datumText(s.erstellt_am) : ""}</div>
      ${(s.zwecke || []).length ? `<div class="str-chips">${s.zwecke.map((k) => `<span class="str-chip" style="font-size:13px;padding:5px 11px;">${e(SK.zweckText(k))}</span>`).join("")}</div>` : ""}
      <div class="str-feld${nf ? " str-nf" : ""}">${SK.svg(s.punkte, { w: 340, hAuto: [200, 360], markierungen: mk, label: "Form der Strecke mit " + mk.length + " Markierungen" })}
        <div class="str-legende"><span><i style="background:var(--sk-start,#4caf72)"></i>Start</span><span><i style="background:var(--sk-ziel);border-radius:2px"></i>Ziel</span>${mk.length ? `<span><i style="background:var(--sk-mk)"></i>Markierung</span>` : ""}</div></div>
      ${nf ? `<button class="str-maps" id="strNachfahren">${nf.pfeil}Nachfahren</button>${nf.da.length ? `<div class="str-gemerkt"><span>${nf.da.length === 1 ? "1 gemerkte Stelle" : nf.da.length + " gemerkte Stellen"} ohne Schild</span><button id="strGemSchild">${nf.da.length === 1 ? "Schild" : "Schilder"} wählen</button><button id="strGemWeg">Verwerfen</button></div>` : ""}
      ` : ""}<button class="${nf ? "str-zweit" : "str-maps"}" id="strMaps">${MAPS_IC}In Google Maps öffnen</button>
      <p class="str-ehrlich">Google legt die Route evtl. etwas anders als die Linie oben.</p>
      <button class="str-zweit" id="strAndere">${pf === "ios" ? "Start in Apple Karten" : "Start in anderer Karten-App"}</button>
      ${mk.length ? `<div class="str-abschnitt"><span>Markierungen</span><span>${mk.length}</span></div>
      ${mk.map((m, i) => { const sc = SK.schild(m.typ); const zus = [SK.meterText(m.m || 0) + " nach dem Start", m.bis ? "gilt bis " + SK.datumText(m.bis) : "", m.notiz || ""].filter(Boolean);
        return `<div class="str-mk"><span class="str-mk-nr">${i + 1}</span><span class="str-mk-bild">${SK.schildHTML(m.typ, 36)}</span><span class="str-mk-t"><b>${e(sc ? sc.t : "Markierung")}</b>${zus.map((t) => `<span>${e(t)}</span>`).join("")}</span><button class="str-mk-karte" data-mkkarte="${i}" aria-label="Markierung ${i + 1} in der Karte zeigen">Karte ›</button></div>`; }).join("")}` : ""}
      ${darf ? `<div class="str-fuss"><button id="strBearb">Bearbeiten</button><button class="rot" id="strLoeschen">Löschen</button></div>` : ""}
      <div style="height:24px"></div></div>`;
    if (nf) {
      document.getElementById("strNachfahren").addEventListener("click", () => window.SF.start(s));
      const gs = document.getElementById("strGemSchild"), gw = document.getElementById("strGemWeg");
      if (gs) gs.addEventListener("click", () => STR.bearbeiten(s.id, window.SF.gemerkt(s.id)));
      if (gw) gw.addEventListener("click", () => { if (!confirm(nf.da.length === 1 ? "Die gemerkte Stelle verwerfen?" : `Die ${nf.da.length} gemerkten Stellen verwerfen?`)) return; window.SF.gemerktWeg(s.id); entwurfOhneGemerkte(s.id); const y = vw.scrollTop; STR.detail(id); vw.scrollTop = y; });
    }
    document.getElementById("strMaps").addEventListener("click", () => oeffne(SK.googleMapsUrl(s.punkte, 8)));
    document.getElementById("strAndere").addEventListener("click", () => { const u = SK.andereKarteUrl(s.punkte, pf); if (/^geo:/.test(u)) location.href = u; else oeffne(u); });
    vw.querySelectorAll("[data-mkkarte]").forEach((b) => b.addEventListener("click", () => { const m = mk[+b.dataset.mkkarte], sc = SK.schild(m.typ); const u = SK.stelleUrl(m.lat, m.lon, pf, sc ? sc.t : "Markierung"); if (/^geo:/.test(u)) location.href = u; else oeffne(u); }));
    const be = document.getElementById("strBearb"); if (be) be.addEventListener("click", () => bearbeitenOeffnen(s));
    const lo = document.getElementById("strLoeschen"); if (lo) lo.addEventListener("click", () => loeschen(s));
  };
  async function loeschen(s) {
    if (!confirm(`Strecke „${s.name}“ für alle Kollegen löschen?`)) return;
    const sb = supa(); if (!sb) { meldung("Ohne Verbindung geht Löschen nicht"); return; }
    try {
      const r = await sb.from("fs_strecken").delete().eq("id", s.id).select("id");
      if (r.error) throw r.error;
      if (!r.data || !r.data.length) {
        // W37b (Bedienungs-Prüfer): schon gelöscht → eigene Meldung, aus der Liste und zurück; sonst keine Berechtigung
        const da = await sb.from("fs_strecken").select("id").eq("id", s.id).limit(1);
        if (!da.error && (!da.data || !da.data.length)) {
          st.liste = st.liste.filter((x) => x.id !== s.id); cacheSchreiben(); entwurfWeg(s.id);
          meldung("Diese Strecke gibt es nicht mehr.");
          if (typeof navZurueck === "function" && typeof _navStack !== "undefined" && _navStack.length > 1) navZurueck(); else routeStrecken();
          STR.laden(true).catch(() => {}); return;
        }
        meldung("Löschen ging nicht (keine Berechtigung)."); return;
      }
      st.liste = st.liste.filter((x) => x.id !== s.id); cacheSchreiben(); entwurfWeg(s.id);
      meldung("Strecke gelöscht ✓");
      if (typeof navZurueck === "function" && typeof _navStack !== "undefined" && _navStack.length > 1) navZurueck(); else routeStrecken();
    } catch (x) { meldung("Löschen ging nicht – bitte später nochmal"); }
  }

  /* ---------- Vollbild (Aufnahme und Speichern) ---------- */
  function voll() {
    let d = document.getElementById("strVoll");
    if (!d) { d = document.createElement("div"); d.id = "strVoll"; d.hidden = true; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); document.body.appendChild(d); }
    return d;
  }
  STR.offen = () => { const d = document.getElementById("strVoll"); return !!(d && !d.hidden); };
  function vollZu() { const d = document.getElementById("strVoll"); if (d) { d.hidden = true; d.innerHTML = ""; d.classList.remove("sa-dunkel"); } }

  /* ---------- Aufnahme ---------- */
  const A = { laeuft: false, watch: null, takt: null, wach: null, wachFehler: false, start: 0, dauerVorher: 0, punkte: [], merk: [], letzte: null, letzteZeit: 0, letzteGenau: null, verworfen: 0 };
  STR._a = A;
  async function wachHalten() {
    try {
      if (!("wakeLock" in navigator)) { A.wachFehler = true; return; }
      A.wach = await navigator.wakeLock.request("screen"); A.wachFehler = false;
      A.wach.addEventListener("release", () => { A.wach = null; });
    } catch (x) { A.wachFehler = true; }
    aufnahmeZahlen();
  }
  document.addEventListener("visibilitychange", () => { if (A.laeuft && document.visibilityState === "visible" && !A.wach) wachHalten(); });
  STR.aufnahme = async function (weiter) {
    if (window.SF && window.SF.offen()) return; // beim Nachfahren läuft schon ein GPS
    if (typeof _fsAgg !== "undefined" && _fsAgg) { meldung("In der Gesamtansicht gibt es keine Aufnahme"); return; }
    if (!("geolocation" in navigator)) { meldung("Dieses Handy gibt keinen Standort her"); return; }
    if (A.laeuft) { aufnahmeZeichnen(); return; }
    const pp = prof();
    if (!pp || !pp.fahrschule_id) { meldung("Strecken gibt es nur mit einem Konto einer Fahrschule."); return; }
    if (A.startet) return; // Prüf-Team: Doppeltipp startete sonst zwei GPS-Messungen (eine lief nach dem Speichern weiter)
    A.startet = true;
    try {
      // Richter: nicht aufnehmen lassen, wenn Speichern sicher nicht geht (Tabelle fehlt). Ohne Netz darf man aufnehmen (bleibt im Handy).
      if (!st.zeit && !st.fehlt) { try { await Promise.race([STR.laden(true), new Promise((r) => setTimeout(r, 4000))]); } catch (x) {} } // schlechtes Netz: höchstens 4 s warten
      if (st.fehlt) { meldung("Strecken werden gerade eingerichtet – Aufnehmen geht bald."); STR.ausFahrstunde = false; return; }
      await aufnahmeStarten(weiter);
    } finally { A.startet = false; }
  };
  async function aufnahmeStarten(weiter) {
    let alt = null; try { alt = await IDB.alles(); } catch (x) { alt = null; }
    const meinUid = ich() && ich().id;
    const fremd = alt && alt.meta && alt.meta.uid && alt.meta.uid !== meinUid;
    if (alt && alt.meta && (alt.punkte.length || alt.merk.length) && (fremd || !weiter)) {
      if (!confirm(fremd ? "Auf diesem Handy liegt eine unfertige Aufnahme eines anderen Kontos. Verwerfen und neu anfangen?" : "Es gibt noch eine unfertige Aufnahme. Diese verwerfen und neu anfangen?\n\n(Abbrechen = alte behalten)")) { ansicht = "liste"; routeStrecken(); return; } // in der Liste steht der Hinweis auf die alte Aufnahme
      alt = null; try { await IDB.leeren(); } catch (x) {}
    }
    A.punkte = alt && weiter ? alt.punkte.map((p) => ({ lat: p.lat, lon: p.lon, t: p.t })) : [];
    A.merk = alt && weiter ? alt.merk.map((m) => ({ lat: m.lat, lon: m.lon })) : [];
    A.dauerVorher = alt && weiter && alt.meta ? Number(alt.meta.dauer) || 0 : 0;
    A.form = alt && weiter && alt.meta && alt.meta.form ? alt.meta.form : null; // Richter: Name, Zwecke, Schilder beim Weiter-Aufnehmen behalten
    A.letzte = A.punkte[A.punkte.length - 1] || null; A.letzteGenau = null; A.letzteZeit = 0; A.verworfen = 0;
    A.start = Date.now(); A.laeuft = true;
    try { await IDB.meta({ phase: "aufnahme", dauer: A.dauerVorher, uid: meinUid, form: A.form || undefined }); } catch (x) {}
    aufnahmeZeichnen();
    wachHalten();
    if (A.watch != null) { try { navigator.geolocation.clearWatch(A.watch); } catch (x) {} }
    clearInterval(A.takt);
    A.watch = navigator.geolocation.watchPosition(gpsPunkt, gpsFehler, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    A.takt = setInterval(aufnahmeZahlen, 1000);
  }
  function gpsPunkt(pos) {
    if (!A.laeuft) return; // nach „Fertig“ nichts mehr annehmen
    const c = pos.coords, p = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, t: pos.timestamp || Date.now() };
    A.letzteGenau = c.accuracy; A.letzteZeit = Date.now(); A.letzterFix = p;
    const urteil = SK.punktPruefen(p, A.letzte);
    if (urteil === "ok") {
      const q = { lat: p.lat, lon: p.lon, t: p.t }; A.punkte.push(q); A.letzte = q;
      IDB.punkt(q).catch(() => {});
      linieNeu();
    } else if (urteil === "ungenau" || urteil === "sprung") A.verworfen++;
    aufnahmeZahlen();
  }
  function gpsFehler(err) {
    if (err && err.code === 1) { meldung("Standort ist nicht erlaubt. Bitte in den Handy-Einstellungen erlauben."); aufnahmeStopp(); }
    aufnahmeZahlen();
  }
  function aufnahmeStopp() {
    if (A.watch != null) { try { navigator.geolocation.clearWatch(A.watch); } catch (x) {} } A.watch = null;
    clearInterval(A.takt); A.takt = null;
    if (A.wach) { try { A.wach.release(); } catch (x) {} } A.wach = null;
    if (A.laeuft) { A.dauerVorher += Date.now() - A.start; A.laeuft = false; }
  }
  STR._stopp = aufnahmeStopp;
  STR._aufnahmeZeigen = () => { aufnahmeZeichnen(); };
  function merken() {
    const f = A.letzterFix, frisch = f && Date.now() - A.letzteZeit < 10000;
    const p = frisch && f.acc <= 40 ? f : A.letzte;
    if (!p) { saHinweis("Noch kein GPS – bitte kurz warten"); return; }
    const vor = A.merk[A.merk.length - 1];
    if (vor && Date.now() - (A._merkZeit || 0) < 2500 && SK.abstand([vor.lat, vor.lon], [p.lat, p.lon]) < 15) { saHinweis(`Schon gemerkt (${A.merk.length})`); return; } // Doppeltipp
    A._merkZeit = Date.now();
    const m = { lat: p.lat, lon: p.lon }; A.merk.push(m); IDB.merk(m).catch(() => {});
    try { if (navigator.vibrate) navigator.vibrate(40); } catch (x) {}
    saHinweis(`✓ Gemerkt (${A.merk.length}) – Schild später im Stand wählen`);
    aufnahmeZahlen(); linieNeu();
  }
  // Meldungen während der Aufnahme in der Hinweiszeile (ein Toast läge auf dem Knopf „Hier merken“)
  let hinweisT = null;
  function saHinweis(t) {
    const h = document.getElementById("saHinweis"); if (!h) { meldung(t); return; }
    h.textContent = t; h.classList.add("an"); clearTimeout(hinweisT);
    hinweisT = setTimeout(() => { h.textContent = "Handy in die Halterung. Nur im Stand bedienen."; h.classList.remove("an"); }, 2600);
  }
  function linieNeu() {
    const b = document.getElementById("saLinie"); if (!b) return;
    const pk = A.punkte.map((p) => [p.lat, p.lon]);
    b.innerHTML = pk.length >= 2 ? SK.svg(pk, { w: 320, h: 260, markierungen: A.merk, jetzt: true, label: "Bisher gefahrene Linie" }) : `<div class="sa-leer">Die Linie erscheint, sobald du losfährst.</div>`;
  }
  function aufnahmeZahlen() {
    const km = document.getElementById("saKm"); if (!km) return;
    km.textContent = SK.kmText(SK.laenge(A.punkte.map((p) => [p.lat, p.lon]))).replace(" km", "");
    document.getElementById("saDauer").textContent = SK.dauerText(A.dauerVorher + (A.laeuft ? Date.now() - A.start : 0));
    document.getElementById("saMerk").textContent = String(A.merk.length);
    const stufe = SK.gpsStufe(A.letzteGenau, A.letzteZeit ? Date.now() - A.letzteZeit : Infinity), g = document.getElementById("saGps");
    g.className = "sa-gps " + stufe; g.innerHTML = `<i></i>${stufe === "gut" ? "GPS gut" : stufe === "schwach" ? "GPS schwach" : "Kein GPS"}`;
    const w = document.getElementById("saWach"); if (w) w.hidden = !A.wachFehler;
    // Dauer im Handy-Speicher nachführen (alle 15 s reicht)
    if (A.laeuft && Date.now() - (A._metaZeit || 0) > 15000) { A._metaZeit = Date.now(); IDB.meta({ phase: "aufnahme", dauer: A.dauerVorher + (Date.now() - A.start), uid: ich() && ich().id, form: A.form || undefined }).catch(() => {}); }
  }
  function aufnahmeZeichnen() {
    const d = voll(); d.hidden = false; d.classList.add("sa-dunkel");
    d.innerHTML = `<div class="sa-kopf"><button class="sa-x" id="saAbbr" aria-label="Aufnahme abbrechen">✕</button>
        <div class="sa-titel"><span class="sa-live"></span><span>Strecke wird aufgenommen</span></div><span class="sa-gps kein" id="saGps" role="status"><i></i>Kein GPS</span></div>
      <div class="sa-wach" id="saWach" hidden>Der Bildschirm bleibt evtl. nicht an. Bitte die App offen lassen – sonst stoppt das GPS.</div>
      <div class="sa-rumpf"><div class="sa-links">
        <div class="sa-zahlen"><div class="sa-zahl"><b id="saKm">0,0</b><span>km</span></div><div class="sa-zahl"><b id="saDauer">0:00</b><span>Dauer</span></div><div class="sa-zahl"><b id="saMerk">0</b><span>gemerkt</span></div></div>
        <div class="sa-linie" id="saLinie"></div></div>
        <button class="sa-merken" id="saMerken"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><path d="M12 7v5M9.5 9.5h5"/></svg>Hier merken<small>Schild später im Stand wählen</small></button></div>
      <p class="sa-hinweis" id="saHinweis" role="status" aria-live="polite">Handy in die Halterung. Nur im Stand bedienen.</p>
      <div class="sa-fuss"><button class="sa-fertig" id="saFertig">✓ Fertig</button></div>`;
    linieNeu(); aufnahmeZahlen();
    document.getElementById("saMerken").addEventListener("click", merken);
    document.getElementById("saFertig").addEventListener("click", fertig);
    document.getElementById("saAbbr").addEventListener("click", async () => {
      if ((A.punkte.length > 1 || A.merk.length) && !confirm("Aufnahme abbrechen und alles verwerfen?")) return;
      aufnahmeStopp(); try { await IDB.leeren(); } catch (x) {} vollZu(); danach(null);
    });
  }
  async function fertig() {
    aufnahmeStopp();
    if (A.punkte.length < 2) {
      if (confirm("Es wurde (noch) keine Strecke aufgenommen – das GPS war zu ungenau oder du bist nicht gefahren.\n\nWeiter aufnehmen? (Abbrechen = verwerfen)")) { STR.aufnahme(true); return; }
      try { await IDB.leeren(); } catch (x) {} vollZu(); routeStrecken(); return;
    }
    const f = A.form || {};
    speichernOeffnen({ punkte: A.punkte.map((p) => [p.lat, p.lon]), merk: A.merk.map((m, i) => Object.assign({ lat: m.lat, lon: m.lon, typ: "" }, (f.merk || [])[i] || {})),
      name: f.name || "", zwecke: f.zwecke || [], vonM: SK.kuerzWert(f.vonM), bisM: SK.kuerzWert(f.bisM), neuId: f.neuId || null });
  }
  function entwurfAusSpeicher(a) {
    const f = (a && a.meta && a.meta.form) || {};
    const merk = (a ? a.merk : []).map((m, i) => Object.assign({ lat: m.lat, lon: m.lon, typ: "" }, (f.merk || [])[i] || {}));
    return { punkte: (a ? a.punkte : []).map((p) => [p.lat, p.lon]), merk, name: f.name || "", zwecke: f.zwecke || [], vonM: SK.kuerzWert(f.vonM), bisM: SK.kuerzWert(f.bisM), neuId: f.neuId || null };
  }

  /* ---------- Speichern (nach „Fertig“ oder beim Bearbeiten) ---------- */
  let E = null; // Entwurf
  STR._entwurf = () => E;
  function formMerken() { if (E && E.id) entwurfMerken(); if (!E || E.id) return; IDB.meta({ phase: "speichern", dauer: A.dauerVorher, uid: ich() && ich().id, form: { neuId: E.neuId, name: E.name, zwecke: E.zwecke, vonM: E.vonM, bisM: E.bisM, merk: E.merk.map((m) => ({ typ: m.typ, notiz: m.notiz, bis: m.bis })) } }).catch(() => {}); }
  function speichernOeffnen(entwurf, meter) {
    E = entwurf; N = null;
    if (E.id) {
      // Stand beim Öffnen: zum Nachfragen vor dem Verwerfen und zum Zusammenführen beim Speichern. _b = Platz im Stand beim Öffnen
      if (!E.basis) { E.basis = { name: E.name, zwecke: E.zwecke.slice(), markierungen: E.merk.map((m) => Object.assign({}, m)) }; E.merk.forEach((m, i) => { m._b = i; }); }
      E.vorher = JSON.stringify([E.basis.name, E.basis.zwecke, E.basis.markierungen.map((m, i) => Object.assign({}, m, { _b: i }))]);
      // Nur dazugelegt ist noch nichts geändert: Schließen fragt dann nicht nach, das Gemerkte bleibt ja im Handy
      const vor = E.wieder ? null : bearbStand(); gemerkteDazu(meter); E.dazu = vor === E.vorher ? bearbStand() : null;
    }
    // Feste Kennung für die neue Strecke: geht die Antwort im Funkloch verloren, entsteht beim zweiten Speichern keine Doppelte
    if (!E.id && !E.neuId) E.neuId = neueId();
    if (!E.id) formMerken();
    speichernZeichnen();
  }
  STR._speichernOeffnen = speichernOeffnen;
  /* Bearbeiten mit gemerkten Stellen (Meter auf der Linie, vom Nachfahren): Sie kommen als Stellen ohne Schild dazu.
     E.gemerkt = übernommene Meter. Liegt noch ein Entwurf im Handy, sind seine schon übernommenen nicht doppelt drin. */
  STR.bearbeiten = function (id, meter) {
    const s = (st.liste || []).find((x) => x.id === id);
    if (!s) { meldung("Diese Strecke gibt es nicht mehr."); return false; }
    if (STR.offen() || !(SK.darfAendern(s, prof(), ich() && ich().id) && !(typeof _fsAgg !== "undefined" && _fsAgg))) return false;
    bearbeitenOeffnen(s, meter); return true;
  };
  function gemerkteDazu(meter) {
    const l = window.FK && window.FK.linie(E.punkte), da = E.gemerkt || []; if (!l) return;
    const neu = (meter || []).filter((m) => !da.includes(m)).slice(0, Math.max(0, SK.MARKIERUNGEN_MAX - E.merk.length)); if (!neu.length) return;
    neu.forEach((m) => { const p = window.FK.ort(l, m); E.merk.push({ lat: p[0], lon: p[1], typ: "", m }); });
    E.gemerkt = da.concat(neu);
  }
  /* Ging beim Speichern nur die Antwort verloren, steht das Schild schon in der Strecke, die Stelle gilt aber noch als gemerkt. Liegt ein
     Schild an derselben Stelle und beim selben Meter (je bis 2 m), ist sie erledigt: nicht noch einmal dazulegen. Eine zweite Runde hat einen anderen Meter und bleibt. */
  function ohneFertige(s, meter) {
    const l = window.FK && window.FK.linie(s.punkte); if (!l || !Array.isArray(meter) || !meter.length) return meter;
    const X = { fest: true, punkte: s.punkte }, da = (s.markierungen || []).filter((k) => SK.schild(k.typ)).map((k) => ({ k, m: genauM(k, X) })).filter((x) => x.m != null);
    const fertig = meter.filter((m) => { const p = window.FK.ort(l, m); return da.some((x) => Math.abs(x.m - m) <= 2 && SK.abstand(p, [x.k.lat, x.k.lon]) <= 2); });
    if (fertig.length) {
      if (window.SF) window.SF.gemerktWeg(s.id, fertig); meldung("An dieser Stelle steht schon ein Schild.");
      if (document.getElementById("strGemSchild")) { const vw = v(), y = vw.scrollTop; STR.detail(s.id); vw.scrollTop = y; } // die Zeile im Detail dahinter
    }
    return meter.filter((m) => !fertig.includes(m));
  }
  function bearbeitenOeffnen(s, meter) {
    meter = ohneFertige(s, meter);
    const neu = { id: s.id, punkte: s.punkte.slice(), fest: true, merk: (s.markierungen || []).map((m) => Object.assign({}, m)), name: s.name, zwecke: (s.zwecke || []).slice(), vonM: 0, bisM: 0 };
    const alt = entwurfLesen(s.id);
    if (alt && inhalt(alt.name, alt.zwecke, alt.merk) !== inhalt(neu.name, neu.zwecke, neu.merk)) Object.assign(neu, { name: alt.name, zwecke: alt.zwecke, merk: alt.merk, basis: alt.basis, gemerkt: alt.gemerkt, wieder: true });
    else entwurfWeg(s.id);
    speichernOeffnen(neu, meter);
  }
  /* Ungespeicherte Änderungen beim Bearbeiten: Auf dem Weg zu Google Maps und zurück kann Android die App beenden. Deshalb im
     Handy merken, je Konto und Strecke, höchstens 7 Tage. Geht das Merken nicht (Speicher voll), läuft alles weiter wie ohne. */
  const ENTWURF = "kompass-strecke-entwurf-v1:", ENTWURF_MS = 7 * 86400000;
  const entwurfName = (id) => ENTWURF + ((ich() || {}).id || "") + ":" + id;
  function entwurfWeg(id) { try { localStorage.removeItem(entwurfName(id)); } catch (x) {} }
  function entwurfMerken() {
    if (!E || !E.id || !ich()) return;
    if (unveraendert()) { entwurfWeg(E.id); return; }
    try { localStorage.setItem(entwurfName(E.id), JSON.stringify({ zeit: Date.now(), name: E.name, zwecke: E.zwecke, merk: E.merk, basis: E.basis, gemerkt: E.gemerkt })); } catch (x) {}
  }
  const entwurfAlt = (o) => !o || !(Math.abs(Date.now() - o.zeit) < ENTWURF_MS);
  function entwurfLesen(id) {
    try {
      const o = JSON.parse(localStorage.getItem(entwurfName(id)) || "null"), mk = (l) => Array.isArray(l) && l.every((m) => m && isFinite(m.lat) && isFinite(m.lon));
      if (entwurfAlt(o) || !Array.isArray(o.zwecke) || !mk(o.merk) || !o.basis || !Array.isArray(o.basis.zwecke) || !mk(o.basis.markierungen)) return null;
      return { name: String(o.name || ""), zwecke: o.zwecke, merk: o.merk, basis: o.basis, gemerkt: Array.isArray(o.gemerkt) ? o.gemerkt : undefined };
    } catch (x) { return null; }
  }
  // Gemerktes im Detail verworfen: die daraus übernommenen Stellen ohne Schild auch aus dem gemerkten Entwurf nehmen
  function entwurfOhneGemerkte(id) {
    const o = entwurfLesen(id); if (!o || !o.gemerkt) return;
    const weg = (m) => m._b == null && !SK.schild(m.typ) && o.gemerkt.includes(m.m), raus = o.merk.filter(weg).map((m) => m.m); if (!raus.length) return;
    const merk = o.merk.filter((m) => !weg(m));
    if (inhalt(o.name, o.zwecke, merk) === inhalt(o.basis.name, o.basis.zwecke, o.basis.markierungen)) { entwurfWeg(id); return; }
    try { const roh = JSON.parse(localStorage.getItem(entwurfName(id))); localStorage.setItem(entwurfName(id), JSON.stringify(Object.assign(roh, { merk, gemerkt: o.gemerkt.filter((m) => !raus.includes(m)) }))); } catch (x) {}
  }
  // Nach dem Laden: Entwürfe weg, die zu alt sind oder deren Strecke es nicht mehr gibt. alle = Abmelden
  function entwuerfeAufraeumen(alle) {
    try {
      const mein = entwurfName("");
      Object.keys(localStorage).filter((k) => k.startsWith(ENTWURF)).forEach((k) => {
        let weg = !!alle;
        if (!weg) { try { weg = entwurfAlt(JSON.parse(localStorage.getItem(k))); } catch (x) { weg = true; } }
        if (!weg && k.startsWith(mein) && st.liste.length < 500) weg = !st.liste.some((s) => s.id === k.slice(mein.length));
        if (weg) localStorage.removeItem(k);
      });
    } catch (x) {}
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") entwurfMerken(); });
  /* Zwei Handys ändern dieselbe Strecke: Vor dem Speichern wird die Zeile frisch geholt und mit dem Stand beim Öffnen (basis)
     zusammengeführt. Meine neuen, geänderten und entfernten Schilder kommen auf den frischen Stand. Name und Zwecke: Meins gilt nur,
     wenn ich es geändert habe. konflikt = beide haben dasselbe verschieden geändert, dann gilt meins. */
  const notizSauber = (t) => String(t || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, SK.NOTIZ_MAX); // wie SK.zumSpeichern
  const mkFelder = (m) => ({ typ: String(m.typ || ""), notiz: notizSauber(m.notiz), bis: m.typ === "baustelle" && /^\d{4}-\d{2}-\d{2}$/.test(m.bis || "") ? m.bis : "" });
  const mkOrt = (m) => SK.runden(m.lat) + " " + SK.runden(m.lon);
  const mkInhalt = (m) => { const f = mkFelder(m); return [mkOrt(m), f.typ, f.notiz, f.bis].join("|"); };
  const zweckInhalt = (z) => JSON.stringify((z || []).slice().sort());
  const inhalt = (name, zwecke, merk) => JSON.stringify([String(name || "").trim(), zweckInhalt(zwecke), (merk || []).map(mkInhalt).sort()]);
  function zusammenfuehren(basis, mein, frisch) {
    const alt = basis.markierungen, neu = (frisch.markierungen || []).map((m) => Object.assign({}, m)), partner = alt.map(() => -1), frei = new Set(neu.keys());
    // Wer ist wer? Erst ganz gleich, dann gleicher Inhalt, gleicher Ort und gleiches Schild, zuletzt gleicher Ort
    for (const f of [(m) => mkInhalt(m) + "|" + Math.round(m.m || 0), mkInhalt, (m) => mkOrt(m) + "|" + m.typ, mkOrt]) {
      const k = neu.map(f);
      alt.forEach((m, i) => { if (partner[i] >= 0) return; const s = f(m); for (const j of frei) if (k[j] === s) { partner[i] = j; frei.delete(j); break; } });
    }
    let konflikt = false; const raus = new Set(), dazu = [], meine = new Map();
    mein.merk.forEach((m) => { if (m._b != null) meine.set(m._b, m); });
    alt.forEach((b, i) => {
      const j = partner[i], m = meine.get(i);
      if (!m) { if (j >= 0) { if (mkInhalt(neu[j]) !== mkInhalt(b)) konflikt = true; raus.add(j); } return; }
      if (mkInhalt(m) === mkInhalt(b)) return; // von mir nicht geändert: der frische Stand gilt
      if (j < 0) { konflikt = true; dazu.push(m); return; } // woanders gelöscht, von mir geändert: meins bleibt, mit Hinweis
      const fb = mkFelder(b), fm = mkFelder(m), fn = mkFelder(neu[j]);
      for (const x of ["typ", "notiz", "bis"]) if (fm[x] !== fb[x]) { if (fn[x] !== fb[x] && fn[x] !== fm[x]) konflikt = true; neu[j][x] = fm[x] || undefined; }
      if (neu[j].typ === "notiz" && !notizSauber(neu[j].notiz)) neu[j].notiz = fm.notiz; // „Nur Notiz“ braucht einen Text
    });
    mein.merk.forEach((m) => {
      if (m._b != null) return;
      for (const j of frei) if (mkInhalt(neu[j]) === mkInhalt(m)) { frei.delete(j); return; } // schon da (Antwort ging verloren)
      dazu.push(m);
    });
    const wert = (b, m, f, gleich) => { if (gleich(m) === gleich(b)) return f; if (gleich(f) !== gleich(b) && gleich(f) !== gleich(m)) konflikt = true; return m; }, text = (x) => String(x || "").trim();
    return { name: wert(basis.name, mein.name, frisch.name, text), zwecke: wert(basis.zwecke, mein.zwecke, frisch.zwecke || [], zweckInhalt), merk: neu.filter((_, j) => !raus.has(j)).concat(dazu), konflikt };
  }
  STR._zusammenfuehren = zusammenfuehren;
  // Der zweite Tipp eines Doppeltipps darf auf dem neuen Schirm nichts auslösen (wie bewusst() in strecken-gebiet.js)
  let sperreBis = 0;
  const schirmNeu = () => { sperreBis = Date.now() + 350; };
  document.addEventListener("click", (ev) => { if (ev.detail && Date.now() < sperreBis && ev.target.closest && ev.target.closest("#strVoll,#sheet,#sheetScrim")) { ev.preventDefault(); ev.stopPropagation(); } }, true);
  const bearbStand = () => JSON.stringify([E.name, E.zwecke, E.merk]);
  const unveraendert = () => { const j = bearbStand(); return j === E.vorher || j === E.dazu; };
  const verwerfenOk = () => { const ja = unveraendert() || confirm("Deine Änderungen sind noch nicht gespeichert. Verwerfen?"); if (ja) entwurfWeg(E.id); return ja; };
  /* Meter einer Stelle beim Bearbeiten: Liegt der gemerkte Wert m wirklich auf dieser Stelle der Linie, gilt er. SK.meterBei kennt
     nur die gespeicherten Linienpunkte (auf geraden Stücken weit auseinander) und bei Schleifen nicht den richtigen Ast. */
  function genauM(m, X = E) {
    if (!X.fest) return null;
    if (window.GK && window.GK.punktBei && typeof m.m === "number" && isFinite(m.m)) { const p = window.GK.punktBei(X.punkte, m.m); if (p && SK.abstand(p, [m.lat, m.lon]) <= 5) return m.m; }
    // Sonst die nächste Stelle auf der Linie (auch zwischen zwei Linienpunkten). null: mehr als 40 m daneben
    if (!window.FK) return null; if (X.fkVon !== X.punkte) { X.fkVon = X.punkte; X.fk = window.FK.linie(X.punkte); }
    return window.FK.meterVon(X.fk, m);
  }
  const meterVon = (m) => { const g = genauM(m); return g == null ? SK.meterBei(E.punkte, [m.lat, m.lon]) : g; };
  function vorschau() {
    // _i = Platz in E.merk (zwei Stellen am selben Ort sind trotzdem zwei Zeilen)
    const mitI = E.merk.map((m, i) => Object.assign({}, m, { _i: i }));
    if (E.fest) return { punkte: E.punkte, markierungen: mitI.map((m) => Object.assign(m, { m: meterVon(m) })).sort((a, b) => a.m - b.m), laenge_m: Math.round(SK.laenge(E.punkte)), weg: 0 };
    const k = SK.kuerzen(E.punkte, mitI, SK.kuerzWert(E.vonM), SK.kuerzWert(E.bisM)); // W45c: mindestens 150 m an jedem Ende
    return { punkte: k.punkte, markierungen: k.markierungen.map((m) => Object.assign(m, { m: SK.meterBei(k.punkte, [m.lat, m.lon]) })).sort((a, b) => a.m - b.m), laenge_m: Math.round(SK.laenge(k.punkte)), weg: k.weg };
  }
  function speichernZeichnen() {
    const d = voll(); d.hidden = false; d.classList.remove("sa-dunkel");
    if (!E.fest) { E.vonM = SK.kuerzWert(E.vonM); E.bisM = SK.kuerzWert(E.bisM); }
    const vs = vorschau(), ges = Math.round(SK.laenge(E.punkte)), maxK = Math.max(0, Math.floor((ges - SK.REST_MIN_M) / 2 / 10) * 10);
    const kurzMin = SK.KUERZEN_MIN, schieber = !E.fest && maxK > kurzMin;
    const zuKurz = !E.fest && !SK.langGenug(E.punkte, E.vonM, E.bisM); // W45c (Design): vorher sichtbar, Knopf gesperrt
    const minGes = 2 * kurzMin + SK.REST_MIN_M;
    const scrollAlt = (document.querySelector("#strVoll .ss-rumpf") || {}).scrollTop || 0;
    d.innerHTML = `<div class="sa-kopf"><button class="sa-x" id="ssZu" aria-label="Schließen">‹</button><div class="sa-titel">${E.id ? "Strecke bearbeiten" : "Strecke speichern"}</div><span class="sa-gps" style="border:0;background:transparent;">${SK.kmText(zuKurz ? ges : vs.laenge_m)}</span></div>
      <div class="ss-rumpf">
        ${E.wieder ? `<div class="str-hinweis" role="status">Deine Änderungen vom letzten Mal sind wieder da. Sie sind noch nicht gespeichert.<div class="btn-row"><button type="button" id="ssWieder">Änderungen verwerfen</button></div></div>` : ""}
        <div class="str-feld">${SK.svg(vs.punkte, { w: 340, hAuto: [170, 260], markierungen: vs.markierungen, label: "Vorschau der Strecke" })}</div>
        ${nachtragenDa() ? `<button type="button" class="str-zweit ss-nachtragen" id="ssNachtragen"${E.merk.length >= SK.MARKIERUNGEN_MAX ? " disabled" : ""}>Schild nachtragen</button>${E.merk.length >= SK.MARKIERUNGEN_MAX ? `<p class="ss-dsgvo" style="margin:0 2px 10px;">${VOLL_TEXT}</p>` : ""}` : ""}
        <label class="ss-lab" for="ssName">Name</label>
        <input class="ss-name" id="ssName" maxlength="${SK.NAME_MAX}" placeholder="z. B. Runde Industriegebiet" value="${e(E.name)}" autocomplete="off" enterkeyhint="done">
        <span class="ss-lab">Wofür? (mehrere möglich)</span>
        <div class="ss-zwecke">${SK.ZWECKE.map((z) => `<button class="str-z${E.zwecke.includes(z.k) ? " on" : ""}" data-sszweck="${z.k}" aria-pressed="${E.zwecke.includes(z.k)}">${E.zwecke.includes(z.k) ? "✓ " : ""}${e(z.t)}</button>`).join("")}</div>
        ${!E.fest ? `<span class="ss-lab">Anfang und Ende kürzen</span>
        ${schieber ? `<div class="ss-kurz"><label>Anfang <b id="ssVonT">${SK.meterText(E.vonM)}</b><input type="range" id="ssVon" min="${kurzMin}" max="${maxK}" step="10" value="${Math.min(E.vonM, maxK)}" aria-label="Anfang kürzen in Metern"></label>
          <label>Ende <b id="ssBisT">${SK.meterText(E.bisM)}</b><input type="range" id="ssBis" min="${kurzMin}" max="${maxK}" step="10" value="${Math.min(E.bisM, maxK)}" aria-label="Ende kürzen in Metern"></label></div>` : ""}
        <p class="ss-dsgvo${zuKurz ? " ss-zukurz" : ""}" style="margin-top:6px;${zuKurz ? "background:#FFF3C4;color:#5C4400;border-radius:10px;padding:10px 12px;font-weight:700;" : ""}" id="ssKurzHinweis" role="${zuKurz ? "alert" : "note"}">${zuKurz ? `Zu kurz zum Speichern: mindestens ${SK.meterText(minGes)} nötig, diese Strecke hat ${SK.meterText(ges)}. Anfang und Ende werden je ${kurzMin} m gekürzt (Schutz der Abholadresse).` : SK.langGenug(E.punkte, E.vonM, E.bisM) ? `Anfang und Ende werden immer mindestens ${kurzMin} m gekürzt. So sieht niemand, wo der Schüler abgeholt wurde.` : `Die Strecke ist zu kurz zum Speichern: Anfang und Ende werden je ${kurzMin} m gekürzt (Schutz der Abholadresse).`}</p>
        ${vs.weg ? `<p class="ss-dsgvo" style="margin-top:8px;">${vs.weg} ${vs.weg === 1 ? "Markierung fällt" : "Markierungen fallen"} durch das Kürzen weg.</p>` : ""}` : ""}
        <span class="ss-lab">Gemerkte Stellen, Schild wählen</span>
        ${E.merk.length ? vs.markierungen.map((m) => { const i = m._i; const sc = SK.schild(m.typ); const zus = [SK.meterText(m.m || 0) + " nach dem Start", m.bis ? "bis " + SK.datumText(m.bis) : "", m.notiz || ""].filter(Boolean);
          return `<div class="ss-mk"><span class="str-mk-nr" style="--sk-mk:var(--s2-on)">${vs.markierungen.indexOf(m) + 1}</span><button class="ss-mk-wahl" data-ssmk="${i}">${SK.schildHTML(m.typ, 40)}<span>${sc ? `<b>${e(sc.t)}</b>` : `<b class="leer">Schild wählen ›</b>`}${zus.map((t) => `<span>${e(t)}</span>`).join("")}</span></button><button class="ss-mk-weg" data-ssweg="${i}" aria-label="Stelle ${vs.markierungen.indexOf(m) + 1} entfernen">✕</button></div>`; }).join("")
          : `<p class="ss-dsgvo" style="margin-top:0;">Keine Stelle gemerkt. Du kannst die Strecke trotzdem speichern.</p>`}
        <p class="ss-dsgvo">Gespeichert werden nur die Linie, die Schilder und das Datum – kein Schüler, keine Uhrzeit. Alle Fahrlehrer der Fahrschule sehen die Strecke.</p>
      </div>
      <div class="ss-fuss"><button class="ss-verwerfen" id="ssWeg">${E.id ? "Abbrechen" : "Verwerfen"}</button><button class="ss-speichern" id="ssOk"${zuKurz ? " disabled" : ""}>${zuKurz ? "Zu kurz" : "Speichern"}</button></div>`;
    const rumpf = d.querySelector(".ss-rumpf"); if (rumpf) rumpf.scrollTop = scrollAlt;
    const nm = document.getElementById("ssName"); nm.addEventListener("input", () => { E.name = nm.value; formMerkenSpaeter(); });
    d.querySelectorAll("[data-sszweck]").forEach((b) => b.addEventListener("click", () => { const k = b.dataset.sszweck; E.zwecke = E.zwecke.includes(k) ? E.zwecke.filter((x) => x !== k) : E.zwecke.concat(k); formMerken(); speichernZeichnen(); }));
    const von = document.getElementById("ssVon"), bis = document.getElementById("ssBis");
    if (von) { von.addEventListener("input", () => { document.getElementById("ssVonT").textContent = SK.meterText(+von.value); }); von.addEventListener("change", () => { E.vonM = +von.value; formMerken(); speichernZeichnen(); }); }
    if (bis) { bis.addEventListener("input", () => { document.getElementById("ssBisT").textContent = SK.meterText(+bis.value); }); bis.addEventListener("change", () => { E.bisM = +bis.value; formMerken(); speichernZeichnen(); }); }
    d.querySelectorAll("[data-ssmk]").forEach((b) => b.addEventListener("click", () => schildWahl(+b.dataset.ssmk)));
    d.querySelectorAll("[data-ssweg]").forEach((b) => b.addEventListener("click", () => { if (!confirm("Diese Stelle entfernen?")) return; E.merk.splice(+b.dataset.ssweg, 1);
      // Prüf-Team Daten: auch im Handy-Speicher entfernen, sonst sitzen nach einem Neustart die Schilder an falschen Stellen
      if (!E.id) IDB.merkErsetzen(E.merk).then(formMerken, formMerken); else entwurfMerken(); speichernZeichnen(); }));
    const na = document.getElementById("ssNachtragen"); if (na) na.addEventListener("click", () => { if (laedtHoch) return; N = { m: 0, rollen: rumpf ? rumpf.scrollTop : 0 }; nachtragZeichnen(); schirmNeu(); });
    const wi = document.getElementById("ssWieder"); if (wi) wi.addEventListener("click", () => { if (laedtHoch || !confirm("Deine Änderungen wirklich verwerfen?")) return; const s = st.liste.find((x) => x.id === E.id); entwurfWeg(E.id); const g = window.SF && E.gemerkt ? window.SF.gemerkt(E.id) : null; if (s) bearbeitenOeffnen(s, g); else { vollZu(); E = null; } });
    document.getElementById("ssZu").addEventListener("click", () => STR.zurueck());
    document.getElementById("ssWeg").addEventListener("click", verwerfen);
    document.getElementById("ssOk").addEventListener("click", hochladen);
  }
  let fmT = null; function formMerkenSpaeter() { clearTimeout(fmT); fmT = setTimeout(formMerken, 400); }
  async function verwerfen() {
    if (E && E.id) { if (!verwerfenOk()) return; vollZu(); E = null; N = null; return; }
    if (!confirm("Diese Aufnahme wirklich verwerfen? Sie ist dann weg.")) return;
    try { await IDB.leeren(); } catch (x) {}
    E = null; unfertig = null; vollZu(); danach(null);
  }
  /* Android-Zurück im Vollbild: Aufnahme nie still beenden; Speichern-Seite schließen (Entwurf bleibt im Handy) */
  STR.zurueck = function () {
    if (!STR.offen()) return false;
    if (A.laeuft) { meldung("Zum Beenden auf „Fertig“ tippen"); return true; }
    if (N) { nachtragZu(); return true; } // zuerst „Schild nachtragen“; gesetzte Schilder bleiben im Entwurf
    if (E && E.id) { if (verwerfenOk()) { vollZu(); E = null; } return true; }
    if (confirm("Ohne Speichern schließen? Die Aufnahme bleibt im Handy und kann im Reiter „Strecken“ gespeichert werden.")) { vollZu(); E = null; routeStrecken(); }
    return true;
  };
  /* ---------- Schild nachtragen (nur beim Bearbeiten; gespeichert wird erst mit „Speichern“) ---------- */
  let N = null; // { m: Meter nach dem Start, ges, pk, zu, von }
  const VOLL_TEXT = `Mehr als ${SK.MARKIERUNGEN_MAX} Stellen gehen bei einer Strecke nicht.`;
  const nachtragenDa = () => !!(E && E.id && E.fest && window.GK && window.GK.punktBei && window.GK.meterNahe);
  function nachtragZu() {
    const y = (N && N.rollen) || 0; N = null; if (snRo) { snRo.disconnect(); snRo = null; }
    speichernZeichnen(); const rumpf = document.querySelector("#strVoll .ss-rumpf"); if (rumpf) rumpf.scrollTop = y;
    schirmNeu();
  }
  let snRo = null;
  const NAH_M = 600; // „Näher“: so viel ist zu sehen, und so weit reicht dann der Schieber
  // Auf 10 m genau, damit man jeden Schritt sieht
  const snText = (m) => { const z = Math.round(m / 10) * 10; return (z < 1000 ? z + " m" : (z / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " km") + " nach dem Start"; };
  function nachtragZeichnen() {
    const d = voll(); d.hidden = false; d.classList.remove("sa-dunkel");
    N.ges = SK.laenge(E.punkte); N.m = Math.max(0, Math.min(N.ges, N.m)); N.nahAn = null;
    const vollB = E.merk.length >= SK.MARKIERUNGEN_MAX;
    d.innerHTML = `<div class="sa-kopf"><button class="sa-x" id="snZu" aria-label="Zurück zum Bearbeiten">‹</button><div class="sa-titel">Schild nachtragen</div><span class="sa-gps" style="border:0;background:transparent;" id="snZahl">${E.merk.length} ${E.merk.length === 1 ? "Schild" : "Schilder"}</span></div>
      <div class="sn-rumpf"><div class="sn-feld" id="snFeld"></div>
      <div class="sn-bedien">
        <div class="sn-wo"><b id="snWo" role="status"></b><span id="snGenau">von ${SK.kmText(N.ges)}</span></div>
        <p class="sn-tipp" id="snTipp">${unveraendert() ? "Tippe auf die Linie oder schiebe." : "Noch nicht gespeichert"}</p>
        <input type="range" class="sn-schieber" id="snSchieber" min="0" max="${Math.ceil(N.ges)}" step="1" value="${Math.round(N.m)}" aria-label="Stelle auf der Strecke">
        <div class="sn-schritt"><button type="button" data-sn="-10">10 m zurück</button><button type="button" id="snNah" hidden></button><button type="button" data-sn="10">10 m vor</button></div>
        <button type="button" class="sn-maps" id="snMaps">Hier in Google Maps ansehen</button>
        ${vollB ? `<p class="ss-dsgvo" style="margin:0 0 6px;">${VOLL_TEXT}</p>` : ""}
      </div></div>
      <div class="ss-fuss sn-fuss"><button class="ss-verwerfen" id="snFertig">Fertig</button><button class="ss-speichern" id="snWahl"${vollB ? " disabled" : ""}>Schild wählen</button></div>`;
    const feld = document.getElementById("snFeld"), sch = document.getElementById("snSchieber");
    const auf = (m) => { N.m = Math.max(0, Math.min(N.ges, m)); nachtragBereich(); sch.value = String(m >= N.ges ? sch.max : Math.round(N.m)); nachtragStelle(); };
    sch.addEventListener("input", () => { N.m = Math.min(N.ges, +sch.value); nachtragStelle(); });
    sch.addEventListener("change", () => { if (N) nachtragBereich(); });
    d.querySelectorAll("[data-sn]").forEach((b) => {
      const schritt = () => auf(N.m + Number(b.dataset.sn)); let uhr = null, gehalten = false;
      const halt = () => { clearInterval(uhr); uhr = null; };
      b.addEventListener("pointerdown", () => { halt(); gehalten = false; uhr = setTimeout(() => { gehalten = true; uhr = setInterval(() => { if (!N || !b.isConnected) halt(); else schritt(); }, 110); }, 450); });
      ["pointerup", "pointercancel", "pointerleave"].forEach((x) => b.addEventListener(x, halt));
      b.addEventListener("contextmenu", (ev) => ev.preventDefault());
      b.addEventListener("click", () => { if (gehalten) { gehalten = false; return; } schritt(); }); // nach dem Halten nicht noch einmal
    });
    document.getElementById("snNah").addEventListener("click", () => { N.nah = !N.nah; nachtragLinie(feld); });
    feld.addEventListener("click", (ev) => { if (!N.von) return; const r = feld.getBoundingClientRect(); const m = window.GK.meterNahe(E.punkte, N.von(ev.clientX - r.left, ev.clientY - r.top)); if (m != null) auf(m); });
    document.getElementById("snMaps").addEventListener("click", () => { entwurfMerken(); const p = window.GK.punktBei(E.punkte, N.m); oeffne(SK.stelleUrl(p[0], p[1], "sonst")); });
    document.getElementById("snZu").addEventListener("click", () => STR.zurueck());
    document.getElementById("snFertig").addEventListener("click", () => STR.zurueck());
    document.getElementById("snWahl").addEventListener("click", () => { const p = window.GK.punktBei(E.punkte, N.m); schildWahl(-1, { lat: p[0], lon: p[1], typ: "", m: Math.round(N.m) }); });
    if (snRo) snRo.disconnect();
    snRo = typeof ResizeObserver === "function" ? new ResizeObserver(() => { if (!feld.isConnected || !N) { if (snRo) snRo.disconnect(); snRo = null; return; } nachtragLinie(feld); }) : null;
    if (snRo) snRo.observe(feld);
    nachtragLinie(feld);
  }
  /* Bereich des Schiebers: die ganze Strecke, bei „Näher“ ein Stück von 600 m. Das Stück bleibt beim Schieben stehen und rückt erst
     nach dem Loslassen nach, wenn man an seinem Rand ist. So läuft der Knopf nie unter dem Finger weg. */
  function nachtragBereich(neu) {
    const sch = document.getElementById("snSchieber"); if (!sch || !N) return;
    let ab = 0, bis = Math.ceil(N.ges);
    if (N.nahAn) {
      const rand = NAH_M * 0.08, a0 = +sch.min, b0 = +sch.max;
      if (!neu && (N.m >= a0 + rand || a0 <= 0) && (N.m <= b0 - rand || b0 >= bis)) return;
      const l = Math.min(NAH_M, N.ges); ab = Math.max(0, Math.min(N.ges - l, N.m - l / 2)); bis = Math.ceil(ab + l); ab = Math.floor(ab);
    } else if (!neu) return;
    sch.min = String(ab); sch.max = String(bis); sch.value = String(N.m >= N.ges ? bis : Math.round(N.m));
  }
  // Große Linie in echten Pixeln; fertige Schilder darauf. Bei „Näher“ steht der Marker in der Mitte und die Linie wandert (snWelt).
  function nachtragLinie(feld) {
    const w = feld.clientWidth, h = feld.clientHeight; if (w < 60 || h < 60) return;
    const ganz = SK.projektion(E.punkte, w, h, 30), a = E.punkte[0], g0 = ganz(a), nord = [a[0] + 0.01, a[1]];
    const mal = Math.min(w, h) / NAH_M / (Math.abs(ganz(nord)[1] - g0[1]) / SK.abstand(a, nord)), lohnt = mal > 1.3, nah = !!N.nah && lohnt;
    const zu = nah ? (p) => { const q = ganz(p); return [(q[0] - g0[0]) * mal, (q[1] - g0[1]) * mal]; } : ganz, q0 = zu(a), q1 = zu([a[0] + 0.01, a[1] + 0.01]);
    N.zu = zu; N.w = w; N.h = h; N.versatz = [0, 0];
    N.von = (x, y) => [a[0] + (y - N.versatz[1] - q0[1]) / (q1[1] - q0[1]) * 0.01, a[1] + (x - N.versatz[0] - q0[0]) / (q1[0] - q0[0]) * 0.01];
    N.c = SK.kumuliert(E.punkte); N.schilder = E.merk.filter((m) => SK.schild(m.typ)).map((m) => zu([m.lat, m.lon]));
    const kn = document.getElementById("snNah"); kn.hidden = !lohnt; kn.textContent = nah ? "Ganze Strecke" : "Näher";
    if (N.nahAn !== nah) { N.nahAn = nah; nachtragBereich(true); }
    const voll_ = SK.pfadD(E.punkte, zu), s = q0, z = zu(E.punkte[E.punkte.length - 1]);
    const schild = (m) => { const [x, y] = zu([m.lat, m.lon]), sc = SK.schild(m.typ); if (!sc) return ""; const o = `x="${(x - 10).toFixed(1)}" y="${(y - 10).toFixed(1)}" width="20" height="20"`;
      return `<g class="sn-schild"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="13" fill="#fff" stroke="#C4C4CC"/>${sc.bild ? `<image href="${e(sc.bild)}" ${o}/>` : sc.svg.replace("<svg ", `<svg ${o} `)}</g>`; };
    const ende = (p, t, f, tf) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="8" fill="${f}" stroke="#fff" stroke-width="2"/><text x="${p[0].toFixed(1)}" y="${(p[1] + 3.3).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="800" fill="${tf}">${t}</text>`;
    // Marker: ein offener Ring, damit das Schild darunter zu sehen bleibt. Der Punkt in der Mitte nur, wenn dort kein Schild liegt.
    feld.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Linie der Strecke mit ${E.merk.length} ${E.merk.length === 1 ? "Schild" : "Schildern"}"><g id="snWelt"><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${voll_}" stroke="var(--sk-linie-rand,#fff)" stroke-width="7"/><path d="${voll_}" stroke="var(--sk-linie)" stroke-width="3.5" opacity=".38"/><path id="snWeg" stroke="var(--sk-linie)" stroke-width="3.5"/></g>
      ${ende(z, "Z", "var(--sk-ziel)", "var(--sk-ziel-t,#fff)")}${ende(s, "S", "var(--sk-start,#4caf72)", "#fff")}${E.merk.map(schild).join("")}</g>
      <g id="snMarker"><circle r="18" fill="none" stroke="#fff" stroke-width="5"/><circle r="18" fill="none" stroke="#2F7DD1" stroke-width="2.5"/><circle id="snPunkt" r="5.5" fill="#2F7DD1" stroke="#fff" stroke-width="2"/></g></svg>`;
    nachtragStelle();
  }
  function nachtragStelle() {
    if (!N) return; const p = window.GK.punktBei(E.punkte, N.m), wo = snText(N.m);
    document.getElementById("snWo").textContent = wo;
    document.getElementById("snSchieber").setAttribute("aria-valuetext", wo);
    const mk = document.getElementById("snMarker"); if (!mk || !N.zu) return;
    const q = N.zu(p); N.versatz = N.nahAn ? [N.w / 2 - q[0], N.h / 2 - q[1]] : [0, 0];
    const schieb = (x, y) => `translate(${x.toFixed(1)} ${y.toFixed(1)})`;
    document.getElementById("snWelt").setAttribute("transform", schieb(...N.versatz)); mk.setAttribute("transform", schieb(q[0] + N.versatz[0], q[1] + N.versatz[1]));
    document.getElementById("snPunkt").setAttribute("opacity", N.schilder.some((s) => Math.hypot(s[0] - q[0], s[1] - q[1]) < 19) ? "0" : "1");
    // Der schon gefahrene Teil ist kräftig: So sieht man bei Schleifen und Kreuzungen, welcher Ast gemeint ist
    document.getElementById("snWeg").setAttribute("d", SK.pfadD(E.punkte.filter((_, i) => N.c[i] < N.m).concat([p]), N.zu));
  }
  function schildWahl(i, neu) {
    const m = neu || E.merk[i]; if (!m) return;
    let wahl = m.typ || "", notiz = m.notiz || "", bis = m.bis || "";
    const zeichne = () => {
      const sc = SK.schild(wahl), sh = document.getElementById("sheet"), y = wahl && sh && sh.classList.contains("open") ? sh.scrollTop : 0;
      openSheet(`<div class="sheet-h">Welches Schild?</div>
        <div class="sw-blatt"><div class="sw-raster">${SK.SCHILDER.map((s) => `<button class="sw-s${wahl === s.k ? " on" : ""}" data-swk="${s.k}" aria-pressed="${wahl === s.k}">${SK.schildHTML(s.k, 46)}<span>${e(s.t)}</span></button>`).join("")}</div>
        <div class="sw-zusatz">${sc && sc.bis ? `<label class="ss-lab" for="swBis" style="margin-top:6px;">Gilt bis (Baustelle)</label><input type="date" id="swBis" value="${e(bis)}">` : ""}
          <label class="ss-lab" for="swNotiz" style="margin-top:12px;">${wahl === "notiz" ? "Notiz" : "Notiz (freiwillig)"}</label>
          <p class="ss-dsgvo" id="swNotizHinweis" style="margin:0 0 6px;">Keine Namen und keine Adressen eintragen – alle Fahrlehrer der Fahrschule sehen die Notiz.</p>
          <textarea id="swNotiz" maxlength="${SK.NOTIZ_MAX}" placeholder="z. B. Schild schlecht zu sehen" aria-describedby="swNotizHinweis">${e(notiz)}</textarea><div class="sw-rest" id="swRest">${notiz.length}/${SK.NOTIZ_MAX}</div>
</div>
        </div><div class="btn-row sheet-knoepfe sw-blatt"><button class="btn btn-ghost" id="swAbbr">Abbrechen</button><button class="btn btn-primary" id="swOk">Übernehmen</button></div>`, { neu: true }); // kein Stapel: Zurück zeigte sonst ein anderes Schild an, als übernommen wird
      if (y && sh) sh.scrollTop = y;
      document.querySelectorAll("[data-swk]").forEach((b) => b.addEventListener("click", () => { notiz = document.getElementById("swNotiz").value; const bi = document.getElementById("swBis"); if (bi) bis = bi.value; wahl = b.dataset.swk; zeichne(); }));
      const nz = document.getElementById("swNotiz"); nz.addEventListener("input", () => { document.getElementById("swRest").textContent = nz.value.length + "/" + SK.NOTIZ_MAX; });
      document.getElementById("swAbbr").addEventListener("click", () => { closeSheet(); schirmNeu(); });
      document.getElementById("swOk").addEventListener("click", () => {
        notiz = nz.value.trim(); const bi = document.getElementById("swBis"); bis = bi ? bi.value : "";
        if (!wahl) { meldung("Bitte ein Schild antippen"); return; }
        if (wahl === "notiz" && !notiz) { meldung("Bitte eine Notiz eingeben"); return; }
        m.typ = wahl; m.notiz = notiz || undefined; m.bis = SK.schild(wahl).bis && bis ? bis : undefined;
        if (neu && E.merk.length < SK.MARKIERUNGEN_MAX) E.merk.push(m);
        closeSheet(); formMerken(); if (N) nachtragZeichnen(); else speichernZeichnen();
        schirmNeu();
      });
    };
    zeichne(); schirmNeu();
  }
  let laedtHoch = false;
  const NICHT_GESPEICHERT = "Deine Änderungen sind noch nicht gespeichert. Lass die Seite offen und tippe später nochmal auf Speichern.";
  // Nach Speichern/Verwerfen: aus dem Fahrstunden-Modus gestartet → zurück zur laufenden Fahrstunde, sonst Strecke bzw. Liste
  function danach(id) {
    const ausFs = STR.ausFahrstunde; STR.ausFahrstunde = false;
    let fm = null; try { fm = ausFs && typeof _fmLaden === "function" ? _fmLaden() : null; } catch (x) { fm = null; }
    if (fm && fm.lid && typeof routeFahrstunde === "function") { routeFahrstunde(fm.lid); return; }
    if (id) routeStreckeDetail(id); else routeStrecken();
  }
  function neueId() {
    try { if (crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (x) {}
    const h = [...Array(32)].map(() => Math.floor(Math.random() * 16).toString(16)).join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
  }
  // Meter genau statt vom nächsten Linienpunkt (siehe genauM); alles andere bleibt, wie SK.zumSpeichern es liefert
  function mitGenauM(liste, merk, X) {
    const offen = merk.map((m) => ({ k: mkInhalt(m), g: genauM(m, X) }));
    liste.forEach((r) => { const k = mkInhalt(r), i = offen.findIndex((o) => o.k === k); if (i < 0) return; const o = offen.splice(i, 1)[0]; if (o.g != null) r.m = Math.round(o.g); });
    return liste.sort((a, b) => a.m - b.m);
  }
  // Zeile beim Bearbeiten: Die Linie bleibt, wie sie ist
  const zeileFest = (X, name, zwecke, merk) => ({ name: String(name || "").trim(), zwecke: zwecke.slice(), punkte: X.punkte, markierungen: mitGenauM(SK.zumSpeichern(X.punkte, merk, { toleranz: 0, ohneKuerzen: true }).markierungen, merk, X), laenge_m: Math.round(SK.laenge(X.punkte)) });
  function gibtsNichtMehr(X) {
    st.liste = st.liste.filter((x) => x.id !== X.id); cacheSchreiben(); entwurfWeg(X.id); if (E && E !== X) return; E = null; vollZu();
    meldung("Diese Strecke gibt es nicht mehr."); STR.laden(true).then(() => { try { routeStrecken(); } catch (y) {} }); routeStrecken();
  }
  async function hochladen() {
    if (laedtHoch) return;
    E.name = (document.getElementById("ssName") || {}).value || E.name;
    if (vorschau().markierungen.some((m) => !SK.schild(m.typ))) { meldung("Bitte für jede gemerkte Stelle ein Schild wählen (oder die Stelle mit ✕ entfernen)."); return; }
    if (!E.fest && !SK.langGenug(E.punkte, E.vonM, E.bisM)) { meldung(`Die Strecke ist zu kurz: Anfang und Ende werden je ${SK.KUERZEN_MIN} m gekürzt.`); return; }
    const fertigS = E.fest ? null : SK.zumSpeichern(E.punkte, E.merk, { vonM: E.vonM, bisM: E.bisM });
    let zeile = E.fest ? zeileFest(E, E.name, E.zwecke, E.merk) : { name: String(E.name || "").trim(), zwecke: E.zwecke.slice(), punkte: fertigS.punkte, markierungen: fertigS.markierungen, laenge_m: fertigS.laenge_m };
    // W45c: der Server kürzt nach, was hier fehlt (mindestens 150 m). Er muss wissen, wie viel schon gekürzt ist.
    const gekuerzt = E.fest ? null : { gekuerzt_anfang_m: Math.min(20000, fertigS.vonM), gekuerzt_ende_m: Math.min(20000, fertigS.bisM) }; // Prüfregel der Datenbank: 0–20000
    const f = SK.pruefen(zeile); if (f) { meldung(f); return; }
    const p = prof(), sb = supa();
    if (!p || !p.fahrschule_id || !sb) { meldung("Ohne Anmeldung oder Netz geht Speichern nicht. " + (E.id ? NICHT_GESPEICHERT : "Die Aufnahme bleibt im Handy.")); return; }
    const X = E; // schließt jemand während des Speicherns das Vollbild, ist E schon leer
    laedtHoch = true; const knopf = document.getElementById("ssOk"); if (knopf) { knopf.disabled = true; knopf.textContent = "Speichert …"; }
    const rumpf = document.querySelector("#strVoll .ss-rumpf"); if (rumpf) rumpf.inert = true; // was man jetzt noch änderte, käme nicht mehr mit
    let hinweis = "";
    try {
      if (X.id) {
        // Bleibt ein kleines Zeitfenster zwischen Holen und Speichern: geaendert_am ist nur ein Datum, damit lässt es sich nicht schließen
        const fr = await sb.from("fs_strecken").select("id,name,zwecke,markierungen").eq("id", X.id).limit(1);
        if (fr.error) throw fr.error;
        const frisch = (fr.data || [])[0]; if (!frisch) { gibtsNichtMehr(X); return; }
        const da = inhalt(frisch.name, frisch.zwecke, frisch.markierungen), z = zusammenfuehren(X.basis, X, frisch);
        if (z.merk.length > SK.MARKIERUNGEN_MAX) { const zuviel = z.merk.length - SK.MARKIERUNGEN_MAX; meldung(`Woanders kamen Schilder dazu. Zusammen sind es ${z.merk.length}, höchstens ${SK.MARKIERUNGEN_MAX} gehen. Entferne ${zuviel} und speichere nochmal.`); return; }
        zeile = zeileFest(X, z.name, z.zwecke, z.merk); const f2 = SK.pruefen(zeile); if (f2) { meldung(f2); return; }
        if (da !== inhalt(X.basis.name, X.basis.zwecke, X.basis.markierungen) && da !== inhalt(X.name, X.zwecke, X.merk)) hinweis = "Gespeichert ✓ Die Strecke wurde auch woanders geändert. " + (z.konflikt ? "Wo beide dasselbe geändert haben, gilt deine Änderung." : "Beides ist jetzt drin.");
      }
      const neueZeile = (mit) => Object.assign({ id: X.neuId, fahrschule_id: p.fahrschule_id, verfasser_id: ich().id }, zeile, mit && gekuerzt ? gekuerzt : {});
      let r = X.id ? await sb.from("fs_strecken").update(zeile).eq("id", X.id).select("*") : await sb.from("fs_strecken").insert(neueZeile(true)).select("*");
      // Datenbank ohne die neuen Spalten (Migration w45c_01 noch nicht eingespielt): ohne sie speichern (die Linie ist hier schon gekürzt)
      if (!X.id && r.error && spalteFehlt(r.error)) r = await sb.from("fs_strecken").insert(neueZeile(false)).select("*");
      // Schon da (erstes Speichern kam an, nur die Antwort ging verloren): die gespeicherte Strecke holen
      if (r.error && r.error.code === "23505" && !X.id) r = await sb.from("fs_strecken").select("*").eq("id", X.neuId);
      if (r.error) throw r.error;
      const neu = Array.isArray(r.data) ? r.data[0] : r.data;
      if (!neu && X.id) {
        // Änderung ohne Treffer: gelöscht (dann Liste neu laden) oder keine Berechtigung
        const da = await sb.from("fs_strecken").select("id").eq("id", X.id).limit(1);
        if (!da.error && (!da.data || !da.data.length)) { gibtsNichtMehr(X); return; }
        meldung("Ändern ging nicht (keine Berechtigung)."); return;
      }
      if (!neu) throw new Error("keine Zeile");
      st.liste = [neu].concat(st.liste.filter((x) => x.id !== neu.id)); cacheSchreiben();
      if (!X.id) { try { await IDB.leeren(); } catch (x) {} unfertig = null; } else { entwurfWeg(X.id); if (X.gemerkt && window.SF) window.SF.gemerktWeg(X.id, X.gemerkt); }
      const warBearb = !!X.id, nochOffen = E === X; if (nochOffen) { E = null; N = null; vollZu(); }
      meldung(hinweis ? hinweis : warBearb ? "Strecke geändert ✓" : "Strecke gespeichert ✓ – alle Kollegen sehen sie");
      if (nochOffen) danach(neu.id);
    } catch (x) {
      const t = (x && x.message) || "";
      if (X.id) { meldung((/fetch|network|netz/i.test(t) ? "Kein Netz. " : "Speichern ging nicht. ") + NICHT_GESPEICHERT); return; } // beim Bearbeiten liegt nichts im Handy
      meldung(fehltTabelle(x) ? "Strecken sind noch nicht eingerichtet. Die Aufnahme bleibt im Handy." : /fetch|network|netz/i.test(t) ? "Kein Netz. Die Aufnahme bleibt im Handy – später nochmal speichern." : "Speichern ging nicht. Die Aufnahme bleibt im Handy.");
    } finally { laedtHoch = false; if (rumpf) rumpf.inert = false; const k2 = document.getElementById("ssOk"); if (k2) { k2.disabled = false; k2.textContent = "Speichern"; } }
  }

  // Abmelden: index.html ruft STR.vergessen() (in _lokaleNutzerdatenLoeschen). Die unfertige Aufnahme bleibt im Gerät, ist aber dem Konto zugeordnet (meta.uid).
})();
