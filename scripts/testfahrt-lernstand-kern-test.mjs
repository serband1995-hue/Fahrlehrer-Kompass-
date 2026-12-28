// Prüfungstestfahrt, Stufe D: Lernstand rechnen (testfahrt-lernstand-kern.js) gegen die echten Dateien testfahrt-kern.js, testfahrt-katalog.js und strecken-kern.js.
// Beispiele B1 bis B15 aus dem Bauvertrag D, dazu K16 bis K22. Nur erfundene Fahrten, kein Netz.   Aufruf: node scripts/testfahrt-lernstand-kern-test.mjs
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import vm from "node:vm";
const require = createRequire(import.meta.url), ROOT = join(fileURLToPath(new URL(".", import.meta.url)), ".."), KERN = join(ROOT, "testfahrt-lernstand-kern.js");
const TK = (globalThis.TK = require(join(ROOT, "testfahrt-kern.js"))); if (!process.env.OHNE_KATALOG) require(join(ROOT, "testfahrt-katalog.js"));
const TL = require(KERN), SK = require(join(ROOT, "strecken-kern.js")), ARTEN = SK.SCHILDER.map((x) => x.k).filter(TL.istSituation);
let ok = 0, rot = 0; const eq = (n, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) { ok++; console.log("ok   " + n); } else { rot++; console.log("FEHLER " + n + "\n  ist  " + x + "\n  soll " + y); } };
const d=t=>`2026-12-${t}T12:00:00.000Z`;
let nr=0; const F=(tag,e,x)=>Object.assign({id:"f"+(++nr),klasse:"B",beginn:d(tag),dauer_s:3060,soll_min:50,ergebnis:"runde",eintraege:e},x);
const O=(n,o,s)=>({s:s||n*60,k:"ort",o,n}), X=(k,z,x)=>Object.assign({s:(z||1)*60+5,k},z?{z}:{},x);
const V=L=>TL.vorschlaege(L).map(v=>[v.name,v.grund]), W=l=>l.map(z=>z.name+": "+z.wert+" ["+z.art+"]");
// B1 keine Fahrt
let L=TL.lernstand([],"B"); eq("B1",[L.n,L.situationen,V(L),W(TL.fakten(L))],[0,[],[],["Testfahrt: noch keine [fehlt]"]]); eq("B1 leer",[TL.lernstand(null,null).n,TL.lernstand(undefined,"B").n,TL.lernstand([{klasse:"B"}],"B").n],[0,0,1]);
// B2 eine Fahrt
const f2=F("20",[O(1,"rechts_vor_links"),X("beo",1,{f:["schulterblick"]}),O(2,"zebrastreifen"),X("stop",2),O(3,"stopp"),X("gut",3),O(4,"kreisverkehr"),O(5,"merken"),X("tem",5)]);
L=TL.lernstand([f2],"B");
eq("B2 Zahlen",[L.n,L.eingriffe,L.eingriffeOhne,L.erheblich,L.leicht,L.bewertet,L.offen],[1,1,0,0,2,4,1]);
eq("B2 Vorschlag",V(L),[["Zebrastreifen","Eingriff am 20.12."],["Rechts vor links","Fehler am 20.12."]]);
eq("B2 Punkt",TL.vorschlaege(L)[1].punkt,"schulterblick"); eq("B2 Reihenfolge",L.situationen.map(s=>s.o),["zebrastreifen","rechts_vor_links","stopp"]);
eq("B2 Fakten",W(TL.fakten(L,{theorie:false,sonder:[{name:"Überland",ist:5,soll:5},{name:"Nacht",ist:1,soll:3}]})),["Eingriffe: 1 [ernst]","Erhebliche Fehler: keine [neutral]","Dauer: 51 von 50 Minuten [neutral]","Stellen: 4 bewertet, 1 nicht bewertet [fehlt]","Überland: 5 von 5 [da]","Nacht: 1 von 3 [fehlt]","Theorie: noch offen [fehlt]"]);
// B3 zwei Fahrten: einmal sicher reicht nicht
const f3=F("22",[O(1,"zebrastreifen"),X("gut",1),O(2,"rechts_vor_links"),X("beo",2)]);
L=TL.lernstand([f3,f2],"B"); eq("B3",V(L),[["Zebrastreifen","Eingriff am 20.12., danach einmal sicher"],["Rechts vor links","Fehler in 2 von 2 Fahrten, zuletzt am 22.12."]]);
eq("B3 Verlauf",L.situationen[0].verlauf.map(v=>v.stand),["eingriff","sicher"]); eq("B3 Fakten",W(TL.fakten(L)).slice(0,1),["Eingriffe: keine, zusammen 1 in 2 Fahrten [neutral]"]);
// B4 zweimal hintereinander sicher
const f4=F("24",[O(1,"zebrastreifen"),X("gut",1)]);
L=TL.lernstand([f2,f3,f4],"B"); eq("B4",V(L).map(x=>x[0]),["Rechts vor links"]); eq("B4 Lage",L.situationen.find(s=>s.o==="zebrastreifen").stufe,-1);
const f4b=F("25",[O(1,"zebrastreifen"),X("pos",1)]); L=TL.lernstand([f2,f3,f4,f4b],"B"); eq("B4 wieder",V(L)[1],["Zebrastreifen","Fehler am 25.12."]);
// B5 alte Fahrt ohne Stellen und Punkte
L=TL.lernstand([F("10",[{s:5,k:"beo"},{s:9,k:"beo"},{s:12,k:"tem",e:true},{s:20,k:"gut"},{s:"30",k:"pos"}])],"B");
eq("B5",[L.situationen.length,L.leicht,L.erheblich,L.bereiche.map(x=>x.k+x.n),L.punkte,V(L)],[0,3,1,["beo2","pos1","tem1"],[],[["Tempo","Erheblicher Fehler am 10.12."],["Beobachtung","2 Fehler am 10.12."]]]);
eq("B5 Stellen",W(TL.fakten(L))[3],"Stellen: keine angetippt [fehlt]");
// B6 Masterprompt Test 8: 0 Minuten, 2 Eingriffe, offene Stellen
L=TL.lernstand([F("11",[O(1,"ampel"),O(2,"stopp"),{s:3,k:"stop"},{s:4,k:"stop"}],{dauer_s:0})],"B");
eq("B6",[V(L),L.eingriffeOhne,W(TL.fakten(L))],[[],2,["Eingriffe: 2 [ernst]","Erhebliche Fehler: keine [neutral]","Dauer: 0 von 50 Minuten [fehlt]","Stellen: 0 bewertet, 2 nicht bewertet [fehlt]"]]);
// B7 kaputte und unbekannte Daten
L=TL.lernstand([null,F("12",[null,7,O(1,"zukunft"),X("beo",1,{f:["neu_neu",3,"neu_neu"]}),O(2,"ampel"),O(2,"stopp",200),X("ver",2),{s:1,k:"quatsch"},X("beo",99)]),F("13","kaputt"),F("xx",[O(1,"ampel"),X("gut",1)])],"B");
eq("B7",[L.n,L.leicht,L.punkte,L.situationen.map(s=>s.o+s.mal),L.eingriffe],[3,3,[{k:"neu_neu",n:1}],["ampel2"],0]);
L=TL.lernstand([F("12",[{s:1,k:"ort",o:"ampel"},{s:2,k:"ort",o:"ampel",n:0}])],"B"); eq("B7 ohne Nummer",[L.offen,L.bewertet],[0,0]);
// B8 andere Klasse, doppelte Fahrt
L=TL.lernstand([f2,f2,F("21",[O(1,"einparken"),X("stop",1)],{klasse:"BE"})],"B"); eq("B8",[L.n,L.andere,L.eingriffe],[1,1,1]);
// B9 mehrmals dieselbe Situation in einer Fahrt: die schwerste zählt für die Fahrt
L=TL.lernstand([F("14",[O(1,"ampel"),X("gut",1),O(2,"ampel"),X("beo",2,{e:true}),O(3,"ampel"),X("gut",3)])],"B"); eq("B9",[L.situationen[0].mal,L.situationen[0].sicher,L.situationen[0].fehler,L.situationen[0].verlauf.length,V(L)],[3,2,1,1,[["Ampel","Erheblicher Fehler am 14.12."]]]);
// B10 Fokus, Umschreiber
eq("B10",[TL.fokusText([{name:"Ampel"},{name:"Stopp"},{name:"x"}]),TL.fokusText([{name:"Ampel"}])],["Ampel und Stopp","Ampel"]);
eq("B10 U",W(TL.fakten(TL.lernstand([],"B"),{umschreiber:true,sonder:[{name:"Nacht",ist:0,soll:3}],theorie:true})),["Testfahrt: noch keine [fehlt]","Sonderfahrten: Umschreiber, entfallen [neutral]","Theorie: bestanden [da]"]);
// B11 Strecken
const m=(typ,i,x)=>({typ,lat:50+i*0.001,lon:8.7,m:i,...x}), S=(id,ms,l)=>({id,name:"Strecke "+id,laenge_m:l||5000,markierungen:ms}), z=["zebrastreifen","rechts_vor_links"];
const st=(a,b)=>TL.strecken(a,b,ARTEN).stand;
eq("B11 Stände",[st([],[]),st(["einparken"],[S("a",[])]),st(z,[]),st(z,[S("a",[]),S("b",[m("notiz",1)])]),st(z,[S("a",[m("stopp",1)])])],["kein_ziel","kein_schild_moeglich","keine_strecke","keine_schilder","nichts_passend"]);
const r=TL.strecken(z.concat("einparken"),[S("a",[m("zebrastreifen",1),m("zebrastreifen",1.1),m("zebrastreifen",5)]),S("b",[m("rechts_vor_links",1),m("zebrastreifen",3)]),S("c",[m("rechts_vor_links",1),m("rechts_vor_links",2),m("rechts_vor_links",3),m("rechts_vor_links",4)]),S("d",[m("ampel",1)])],ARTEN);
eq("B11 Liste",[r.stand,r.liste.map(s=>s.id+": "+TL.streckenGrund(s)),r.ohneSchild],["passt",["b: Zebrastreifen 1 Mal, Rechts vor links 1 Mal","a: Zebrastreifen 2 Mal. Ohne Rechts vor links"],["einparken"]]);
eq("B11 Arten",ARTEN.length,10); eq("B11 10x gleich",TL.schilder(S("e",Array(10).fill(m("stopp",1))),"stopp"),1);
const s2=TL.strecken(z,[S("a",[m("zebrastreifen",1)])],ARTEN); eq("B11 nicht dabei",[s2.stand,s2.nichtDabei],["passt",["rechts_vor_links"]]);
// B12 ändert nichts, Summen gleich TK
const vorher=JSON.stringify(f2); Object.freeze(f2); f2.eintraege.forEach(Object.freeze); TL.lernstand([f2,f3],"B"); eq("B12",JSON.stringify(f2),vorher);
[f2,f3,f4].forEach(f=>{const a=TL.ausFahrt(f),o=TK.ortsZahlen(f.eintraege),t=TK.zaehlen(f.eintraege);eq("B12 TK "+f.id,[a.bewertet,a.offen,a.eingriffe,a.leicht,a.erheblich],[o.sicher+o.fehler+o.eingriff,o.offen,t.stop,t.leicht,t.erheblich]);});
// B13 kein Prozent, kein Urteil im ganzen Kern
const q=fs.readFileSync(KERN,"utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm,""); eq("B13",/%"|%`|prozent|prüfungsreif|bestehen|durchgefallen|bereit/i.test(q),false);
// B14 im Browser-Stil (window) laden
const c={window:{TK}}; vm.runInNewContext(fs.readFileSync(KERN,"utf8"),c); eq("B14",typeof c.window.TL.lernstand,"function");
// B15 Zufall gegen TK (1000 Fahrten)
let zz=1; const R=n=>(zz=(zz*48271)%2147483647)%n; let schlecht=0; for(let i=0;i<1000;i++){const e=[];for(let j=0;j<R(25);j++){const k=R(3);e.push(k===0?{s:R(900),k:"ort",o:TK.ORTE[R(22)].o,n:R(8)+1}:{s:R(900),k:["beo","pos","tem","ver","bed","gut","stop"][R(7)],...(R(2)?{z:R(8)+1}:{}),...(R(3)?{}:{e:true})});}
 const f=F("15",e),a=TL.ausFahrt(f),o=TK.ortsZahlen(e),t=TK.zaehlen(e);if(a.bewertet!==o.sicher+o.fehler+o.eingriff||a.offen!==o.offen||a.eingriffe!==t.stop||a.leicht!==t.leicht||a.erheblich!==t.erheblich||TL.vorschlaege(TL.lernstand([f],"B")).length>2)schlecht++;} eq("B15",schlecht,0);

// K16 Abstand von 40 m: dieselbe Stelle oder zwei
const M = 1 / 111194.93, zweiSchilder = (m) => TL.schilder({ markierungen: [{ typ: "stopp", lat: 50, lon: 8.7 }, { typ: "stopp", lat: 50 + m * M, lon: 8.7 }] }, "stopp");
eq("K16 39 m zählt einmal, 41 m zweimal", [zweiSchilder(39), zweiSchilder(41)], [1, 2]);
// K18 Der Fehlerpunkt kommt nur aus den Fahrten, die den Vorschlag begründen
const amp = (tag, x) => F(tag, [O(1, "ampel"), x]), SB = { f: ["schulterblick"] };
L = TL.lernstand([amp("01", X("beo", 1, SB)), amp("02", X("beo", 1, SB)), amp("03", X("gut", 1)), amp("04", X("gut", 1)), amp("05", X("beo", 1))], "B");
eq("K18 alter Schulterblick begründet den neuen Fehler nicht", TL.vorschlaege(L).map((v) => [v.grund, v.punkt]), [["Fehler am 05.12.", null]]);
eq("K18 die Gesamtliste behält ihn", [L.punkte, L.situationen[0].punkte], [[{ k: "schulterblick", n: 2 }], [{ k: "schulterblick", n: 2 }]]);
L = TL.lernstand([amp("01", X("beo", 1, SB)), amp("02", X("beo", 1, { f: ["spiegel"] })), amp("03", X("beo", 1, SB))], "B"); eq("K18 der häufigste im Fenster", TL.vorschlaege(L)[0].punkt, "schulterblick");
// K23 Punkte aus einem neueren Katalog verdrängen keinen bekannten. Ohne Katalog (OHNE_KATALOG=1) zählt nur die Häufigkeit.
L = TL.lernstand([amp("01", X("beo", 1, { f: ["neu_neu", "schulterblick"] })), amp("02", X("beo", 1, { f: ["neu_neu"] }))], "B"); eq("K23 unbekannter Punkt häufiger: der bekannte steht da", TL.vorschlaege(L)[0].punkt, process.env.OHNE_KATALOG ? "neu_neu" : "schulterblick");
eq("K23 gezählt wird er weiter", L.punkte, [{ k: "neu_neu", n: 2 }, { k: "schulterblick", n: 1 }]);
eq("K23 nur ein unbekannter", TL.vorschlaege(TL.lernstand([amp("01", X("beo", 1, { f: ["neu_neu"] }))], "B"))[0].punkt, "neu_neu");
{ const feld = TK.punktFeld; delete TK.punktFeld; try { eq("K23 ohne Katalog läuft der Kern weiter", TL.vorschlaege(L)[0].punkt, "neu_neu"); } finally { if (feld) TK.punktFeld = feld; } }
// K19 „der letzten“, wenn nicht alle Fahrten gemeint sind
const g = (t) => amp(t, X("gut", 1)), fe = (t, x) => amp(t, X("tem", 1, x)), leer = (t) => F(t, []);
const satz = (...l) => V(TL.lernstand(l, "B"))[0][1];
eq("K19 alle Fahrten", satz(fe("01"), g("02"), fe("03")), "Fehler in 2 von 3 Fahrten, zuletzt am 03.12.");
eq("K19 nur die letzten", satz(fe("01"), g("02"), g("03"), fe("04"), g("05"), fe("06"), g("07")), "Fehler in 2 der letzten 4 Fahrten, zuletzt am 06.12., danach einmal sicher");
eq("K19 jede der letzten", satz(g("01"), g("02"), fe("03", { e: true }), fe("04", { e: true })), "Erheblicher Fehler in den letzten 2 Fahrten, zuletzt am 04.12.");
eq("K19 dazwischen kam die Stelle nicht vor", satz(fe("01"), leer("02"), g("03"), leer("04"), fe("05")), "Fehler in 2 der letzten 3 Fahrten mit dieser Stelle, zuletzt am 05.12.");
eq("K19 Bereich aus den letzten zwei", satz(leer("01"), F("02", [X("pos")]), F("03", [X("pos")])), "Fehler in den letzten 2 Fahrten, zuletzt am 03.12.");
// K20 Datum fehlt oder ist kaputt: nie der 01.01.
eq("K20 Tag", [TL.tag(null), TL.tag(undefined), TL.tag("kaputt"), TL.tag(d("20"))], ["", "", "", "20.12."]); eq("K20 Satz", satz(fe("01", {}), F("02", [], { beginn: null })), "Fehler am 01.12.");
eq("K20 Vorschlag ohne Datum", V(TL.lernstand([F("01", [O(1, "ampel"), X("stop", 1)], { beginn: null })], "B")), [["Ampel", "Eingriff"]]);
// K21 Fakten: nichts zusammenzählen, wo nichts ist; Sonderfahrten höchstens bis zum Soll
eq("K21", W(TL.fakten(TL.lernstand([leer("01"), leer("02")], "B"), { sonder: [{ name: "Nacht", ist: 5, soll: 3 }] })), ["Eingriffe: keine [neutral]", "Erhebliche Fehler: keine [neutral]", "Dauer: 51 von 50 Minuten [neutral]", "Stellen: keine angetippt [fehlt]", "Nacht: 3 von 3 [da]"]);
// K22 Fokus bleibt ein Name
eq("K22 kein Wort über Fehler im Fokus", TK.ORTE.map((x) => x.o).filter(TL.istSituation).some((o) => /fehler|eingriff/i.test(TL.fokusText([{ name: TK.ortName(o) }]))), false);
console.log(`\nLernstand-Kern-Test: ${ok} ok, ${rot} Fehler`); process.exit(rot ? 1 : 0);
