/* Fahrzeug-Zeichnungen der Verkehrstafel (Draufsicht, Front oben). Eigene SVGs, keine Abhaengigkeiten.
   window.TafelFahrzeuge = { auto(farbe), lkw, bus, motorrad, fahrrad } */
(function(){
"use strict";
var NS='xmlns="http://www.w3.org/2000/svg"';
function f(n){return Math.round(n*100)/100;}
/* Farbe abdunkeln/aufhellen (hex -> hex) */
function shade(hex,k){
  var h=String(hex).replace('#','');
  if(h.length===3)h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
  var r=parseInt(h.substr(0,2),16),g=parseInt(h.substr(2,2),16),b=parseInt(h.substr(4,2),16);
  if(isNaN(r)||isNaN(g)||isNaN(b)){r=232;g=69;b=31;}
  function m(v){return k<0?v*(1+k):v+(255-v)*k;}
  function x(v){v=Math.max(0,Math.min(255,Math.round(m(v))));return (v<16?'0':'')+v.toString(16);}
  return '#'+x(r)+x(g)+x(b);
}
function idOf(c){return String(c).replace(/[^0-9a-zA-Z]/g,'');}
/* Symmetrische Kontur: rechte Haelfte als Liste [c1x,c1y,c2x,c2y,px,py], Start oben Mitte */
function sym(w,sx,sy,segs){
  var d='M'+f(sx)+' '+f(sy),pts=[[sx,sy]],i,s;
  for(i=0;i<segs.length;i++){s=segs[i];d+='C'+f(s[0])+' '+f(s[1])+' '+f(s[2])+' '+f(s[3])+' '+f(s[4])+' '+f(s[5]);pts.push([s[4],s[5]]);}
  for(i=segs.length-1;i>=0;i--){s=segs[i];d+='C'+f(w-s[2])+' '+f(s[3])+' '+f(w-s[0])+' '+f(s[1])+' '+f(w-pts[i][0])+' '+f(pts[i][1]);}
  return d+'Z';
}
function svg(vb,inner){return '<svg '+NS+' viewBox="'+vb+'">'+inner+'</svg>';}
var GLASS='#27384a', GLASS2='#4b6a86';

function auto(farbe){
  var c=farbe||'#E8451F', id=idOf(c), dk=shade(c,-0.38), lt=shade(c,0.45);
  var body=sym(44,22,2.6,[[28,2.2,33,3,36,6.5],[38.4,10,38,16,37.6,24],[37.2,33,37,40,37,46],[37,56,38,66,37,74],[36.5,80,33,84.5,27,85.2],[24,85.5,20,85.5,22,85.5]]);
  var glass=sym(44,22,27.5,[[27,26.5,31,28.5,32.5,32],[33.5,40,33.5,52,32.5,60],[31,63,27,64.5,22,64.5]]);
  var roof=sym(44,22,38,[[26.5,37.6,29,38.8,29.6,42],[30,47,30,51,29.2,54.5],[28.2,56.6,25.5,57,22,57]]);
  var hood=sym(44,22,8,[[27,8,31,9,33,13],[34,17,34,22,33.4,26]]);
  var s='';
  s+='<defs>'
   +'<linearGradient id="fa'+id+'" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="'+dk+'"/><stop offset=".28" stop-color="'+c+'"/><stop offset=".5" stop-color="'+lt+'"/><stop offset=".72" stop-color="'+c+'"/><stop offset="1" stop-color="'+dk+'"/></linearGradient>'
   +'<linearGradient id="fg'+id+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset=".8" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>'
   +'<linearGradient id="fs'+id+'" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d6e6f2"/><stop offset=".6" stop-color="#9db6c9"/><stop offset="1" stop-color="#7690a6"/></linearGradient>'
   +'<filter id="fb'+id+'" x="-20%" y="-10%" width="140%" height="120%"><feGaussianBlur stdDeviation="1.6"/></filter>'
   +'</defs>';
  s+='<ellipse cx="22.6" cy="46" rx="18.2" ry="40.4" fill="#000" opacity=".26" filter="url(#fb'+id+')"/>';
  /* Raeder, knapp sichtbar */
  s+='<g fill="#15171a"><rect x="3.6" y="14.5" width="5.6" height="13.5" rx="2.4"/><rect x="34.8" y="14.5" width="5.6" height="13.5" rx="2.4"/><rect x="3.6" y="60" width="5.6" height="13.5" rx="2.4"/><rect x="34.8" y="60" width="5.6" height="13.5" rx="2.4"/></g>';
  /* Karosserie */
  s+='<path d="'+body+'" fill="url(#fa'+id+')"/>';
  s+='<path d="'+body+'" fill="url(#fg'+id+')"/>';
  s+='<path d="'+body+'" fill="none" stroke="'+dk+'" stroke-width=".7" opacity=".9"/>';
  /* Motorhaube: nur feine Mittelkante */
  s+='<path d="M22 6 V23" stroke="'+dk+'" stroke-width=".4" opacity=".45"/>';
  s+='<path d="M13 11 Q22 9.4 31 11" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="1.2" stroke-linecap="round"/>';
  /* Windschutzscheibe: helles blaugraues Glas */
  s+='<path d="M11.2 24.4 Q22 21.6 32.8 24.4 L30.6 35.2 Q22 33.6 13.4 35.2Z" fill="url(#fs'+id+')" stroke="'+dk+'" stroke-width=".4"/>';
  s+='<path d="M14 26 Q22 24 30 26 L29.4 28 Q22 26.2 14.6 28Z" fill="#fff" opacity=".35"/>';
  /* Seitenscheiben: schmale dunkle Streifen */
  s+='<path d="M10.6 36 L13.2 35.6 L13.2 60.6 L11.2 60.2Z" fill="'+GLASS+'"/><path d="M33.4 36 L30.8 35.6 L30.8 60.6 L32.8 60.2Z" fill="'+GLASS+'"/>';
  /* Dach in Wagenfarbe, etwas heller */
  s+='<rect x="12.6" y="35" width="18.8" height="26.4" rx="4.5" fill="'+lt+'"/>';
  s+='<rect x="12.6" y="35" width="18.8" height="26.4" rx="4.5" fill="url(#fa'+id+')" opacity=".55"/>';
  s+='<rect x="12.6" y="35" width="18.8" height="26.4" rx="4.5" fill="none" stroke="'+dk+'" stroke-width=".5" opacity=".7"/>';
  s+='<ellipse cx="19" cy="43" rx="3" ry="5.5" fill="#fff" opacity=".18"/>';
  /* Heckscheibe, kleiner */
  s+='<path d="M13.2 61.8 Q22 63.4 30.8 61.8 L29 70 Q22 71.4 15 70Z" fill="#2e4256" stroke="'+dk+'" stroke-width=".4"/>';
  s+='<path d="M15.6 64 Q22 65.2 28.4 64" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width=".8"/>';
  /* Kofferraum-Kante */
  s+='<path d="M14 75 Q22 73.8 30 75" fill="none" stroke="'+dk+'" stroke-width=".5" opacity=".6"/>';
  /* Spiegel */
  s+='<g fill="'+c+'" stroke="'+dk+'" stroke-width=".5"><ellipse cx="6.8" cy="28.2" rx="2" ry="1.4" transform="rotate(-25 6.8 28.2)"/><ellipse cx="37.2" cy="28.2" rx="2" ry="1.4" transform="rotate(25 37.2 28.2)"/></g>';
  /* Scheinwerfer vorn */
  s+='<g fill="#fffbe6" stroke="#b9b49a" stroke-width=".4"><path d="M9 8.2 Q9.6 5.2 13.6 4.4 L16.6 5.6 Q14.4 8.4 9 8.8Z"/><path d="M35 8.2 Q34.4 5.2 30.4 4.4 L27.4 5.6 Q29.6 8.4 35 8.8Z"/></g>';
  s+='<path d="M18.6 3.6 L25.4 3.6" stroke="#1b1d20" stroke-width="1.2" stroke-linecap="round" opacity=".75"/>';
  /* Ruecklichter hinten */
  s+='<g fill="#d8261b" stroke="#7d130c" stroke-width=".4"><path d="M9.6 80.2 Q9.8 83.4 14.6 84.2 L16.4 82.2 Q13 82 9.6 80.2Z"/><path d="M34.4 80.2 Q34.2 83.4 29.4 84.2 L27.6 82.2 Q31 82 34.4 80.2Z"/></g>';
  return svg('0 0 44 88',s);
}

function lkw(){
  var cab='#2F7DD1', cdk=shade(cab,-0.38), clt=shade(cab,0.4);
  var cabP=sym(50,25,3,[[31,2.4,38,3.4,41.4,7.4],[43.2,10,43.4,16,43.4,24],[43.4,32,43.2,37,42.6,40.5],[38,41.8,30,42,25,42]]);
  var wind=sym(50,25,10.5,[[30.5,10,35,10.8,36.6,13],[37,16,36.8,19,36,22],[31,21,28,20.8,25,20.8]]);
  var s='<defs>'
   +'<linearGradient id="la" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="'+cdk+'"/><stop offset=".3" stop-color="'+cab+'"/><stop offset=".5" stop-color="'+clt+'"/><stop offset=".72" stop-color="'+cab+'"/><stop offset="1" stop-color="'+cdk+'"/></linearGradient>'
   +'<linearGradient id="lb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b9c0ca"/><stop offset=".25" stop-color="#e3e7ec"/><stop offset=".5" stop-color="#f4f6f8"/><stop offset=".75" stop-color="#e0e4ea"/><stop offset="1" stop-color="#b3bac4"/></linearGradient>'
   +'<linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="'+GLASS2+'"/><stop offset=".6" stop-color="'+GLASS+'"/><stop offset="1" stop-color="#1b2735"/></linearGradient>'
   +'<filter id="lf" x="-20%" y="-10%" width="140%" height="120%"><filter/><feGaussianBlur stdDeviation="1.8"/></filter>'
   +'</defs>';
  s=s.replace('<filter/>','');
  s+='<rect x="6.5" y="6" width="37.5" height="114" rx="8" fill="#000" opacity=".24" filter="url(#lf)"/>';
  s+='<g fill="#15171a"><rect x="2.4" y="20" width="6" height="15" rx="2.4"/><rect x="41.6" y="20" width="6" height="15" rx="2.4"/><rect x="2.4" y="62" width="6" height="15" rx="2.4"/><rect x="41.6" y="62" width="6" height="15" rx="2.4"/><rect x="2.4" y="90" width="6" height="15" rx="2.4"/><rect x="41.6" y="90" width="6" height="15" rx="2.4"/></g>';
  /* Fahrgestell zwischen Kabine und Koffer */
  s+='<rect x="14" y="38" width="22" height="9" rx="2" fill="#2a2d32"/>';
  /* Koffer */
  s+='<rect x="8" y="44" width="34" height="76" rx="4.5" fill="url(#lb)" stroke="#8d949f" stroke-width=".7"/>';
  s+='<rect x="10.5" y="46.5" width="29" height="71" rx="3" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width=".8"/>';
  s+='<path d="M25 47 V117" stroke="#9aa1ac" stroke-width=".7"/>';
  s+='<g stroke="#a3aab5" stroke-width=".7"><path d="M10 62 H40"/><path d="M10 80 H40"/><path d="M10 98 H40"/></g>';
  s+='<g fill="#8d949f"><rect x="8.6" y="58" width="1.8" height="8" rx=".9"/><rect x="39.6" y="58" width="1.8" height="8" rx=".9"/><rect x="8.6" y="94" width="1.8" height="8" rx=".9"/><rect x="39.6" y="94" width="1.8" height="8" rx=".9"/></g>';
  s+='<rect x="12" y="114" width="26" height="4" rx="1.6" fill="#3a3e45"/>';
  s+='<g fill="#d8261b" stroke="#7d130c" stroke-width=".4"><rect x="9" y="112.6" width="6.4" height="4.4" rx="1.4"/><rect x="34.6" y="112.6" width="6.4" height="4.4" rx="1.4"/></g>';
  /* Fahrerhaus */
  s+='<path d="'+cabP+'" fill="url(#la)" stroke="'+cdk+'" stroke-width=".7"/>';
  s+='<path d="'+wind+'" fill="url(#lg)"/>';
  s+='<path d="M14.6 14 Q25 11.4 35.4 14 L35 16.6 Q25 14.2 15 16.6Z" fill="#fff" opacity=".22"/>';
  s+='<rect x="12" y="24.5" width="26" height="14" rx="4" fill="'+clt+'" stroke="'+cdk+'" stroke-width=".5" opacity=".95"/>';
  s+='<ellipse cx="21" cy="29" rx="5" ry="2.6" fill="#fff" opacity=".22"/>';
  s+='<path d="M11.6 8 Q25 5.6 38.4 8" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="1" stroke-linecap="round"/>';
  /* Spiegel */
  s+='<g fill="#20242a" stroke="#0e1013" stroke-width=".4"><rect x="1.6" y="10" width="4.2" height="9" rx="1.6"/><rect x="44.2" y="10" width="4.2" height="9" rx="1.6"/></g>';
  s+='<g stroke="#20242a" stroke-width=".8"><path d="M5.8 13 H8"/><path d="M44.2 13 H42"/></g>';
  /* Scheinwerfer + Kuehlergrill */
  s+='<g fill="#fffbe6" stroke="#b9b49a" stroke-width=".4"><rect x="8.4" y="4.8" width="7.6" height="3.8" rx="1.6"/><rect x="34" y="4.8" width="7.6" height="3.8" rx="1.6"/></g>';
  s+='<rect x="19" y="4" width="12" height="2.4" rx="1.1" fill="#1b1d20" opacity=".8"/>';
  return svg('0 0 50 122',s);
}

function bus(){
  var c='#E0A32E', dk=shade(c,-0.36), lt=shade(c,0.4);
  var bodyP=sym(48,24,3,[[32,2.6,38.5,3.6,41,8.5],[42.3,11,42.4,16,42.3,24],[42.2,50,42.2,90,42.2,114],[42.2,121,41,125,37,127.2],[33,129.2,28,129.2,24,129.2]]);
  var s='<defs>'
   +'<linearGradient id="ba" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="'+dk+'"/><stop offset=".25" stop-color="'+c+'"/><stop offset=".5" stop-color="'+lt+'"/><stop offset=".75" stop-color="'+c+'"/><stop offset="1" stop-color="'+dk+'"/></linearGradient>'
   +'<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="'+GLASS2+'"/><stop offset=".6" stop-color="'+GLASS+'"/><stop offset="1" stop-color="#1b2735"/></linearGradient>'
   +'<filter id="bf" x="-20%" y="-10%" width="140%" height="120%"><feGaussianBlur stdDeviation="2"/></filter>'
   +'</defs>';
  s+='<rect x="6.5" y="6" width="36" height="125" rx="9" fill="#000" opacity=".24" filter="url(#bf)"/>';
  s+='<g fill="#15171a"><rect x="1.4" y="21" width="6" height="16" rx="2.4"/><rect x="40.6" y="21" width="6" height="16" rx="2.4"/><rect x="1.4" y="94" width="6" height="16" rx="2.4"/><rect x="40.6" y="94" width="6" height="16" rx="2.4"/></g>';
  s+='<path d="'+bodyP+'" fill="url(#ba)" stroke="'+dk+'" stroke-width=".7"/>';
  /* Frontscheibe */
  s+='<path d="M10.4 9.6 Q24 6.4 37.6 9.6 L37 18 Q24 15.4 11 18Z" fill="url(#bg)"/>';
  s+='<path d="M12.6 11 Q24 8.6 35.4 11 L35.2 12.8 Q24 10.6 12.8 12.8Z" fill="#fff" opacity=".22"/>';
  /* Fensterbaender seitlich */
  var i,y,ws='';
  for(i=0;i<6;i++){y=23+i*14.4;ws+='<rect x="7.6" y="'+f(y)+'" width="4.4" height="11.4" rx="1.4"/><rect x="36" y="'+f(y)+'" width="4.4" height="11.4" rx="1.4"/>';}
  s+='<g fill="url(#bg)" stroke="'+dk+'" stroke-width=".4">'+ws+'</g>';
  /* Dach: Mittelrippe, Luefter, Klimaanlage */
  s+='<rect x="14.5" y="22" width="19" height="92" rx="5" fill="'+lt+'" opacity=".5"/>';
  s+='<rect x="14.5" y="22" width="19" height="92" rx="5" fill="none" stroke="'+dk+'" stroke-width=".5" opacity=".7"/>';
  s+='<path d="M24 24 V112" stroke="'+dk+'" stroke-width=".5" opacity=".6"/>';
  s+='<g fill="#aeb4bc" fill-opacity=".55" stroke="'+dk+'" stroke-width=".4" stroke-opacity=".6"><rect x="18" y="35" width="12" height="6" rx="2"/><rect x="18" y="60" width="12" height="6" rx="2"/></g>';
  s+='<rect x="17" y="84" width="14" height="18" rx="3" fill="#b9bfc7" fill-opacity=".7" stroke="'+dk+'" stroke-width=".4" stroke-opacity=".6"/>';
  s+='<g stroke="#8e959e" stroke-width=".5"><path d="M19 89 H29"/><path d="M19 93 H29"/><path d="M19 97 H29"/></g>';
  /* Heckscheibe */
  s+='<path d="M12 118.4 Q24 116.4 36 118.4 L35 125 Q24 126.6 13 125Z" fill="url(#bg)"/>';
  /* Spiegel */
  s+='<g fill="#20242a" stroke="#0e1013" stroke-width=".4"><rect x="1" y="11" width="4.4" height="9" rx="1.6"/><rect x="42.6" y="11" width="4.4" height="9" rx="1.6"/></g>';
  /* Scheinwerfer, Ruecklichter */
  s+='<g fill="#fffbe6" stroke="#b9b49a" stroke-width=".4"><rect x="9" y="4.4" width="7.6" height="3.4" rx="1.5"/><rect x="31.4" y="4.4" width="7.6" height="3.4" rx="1.5"/></g>';
  s+='<g fill="#d8261b" stroke="#7d130c" stroke-width=".4"><rect x="8.6" y="126" width="6.6" height="3" rx="1.3"/><rect x="32.8" y="126" width="6.6" height="3" rx="1.3"/></g>';
  return svg('0 0 48 132',s);
}

function motorrad(){
  var c='#D64534', dk=shade(c,-0.4), lt=shade(c,0.45), jk='#2d3238';
  var s='<defs>'
   +'<linearGradient id="ma" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="'+dk+'"/><stop offset=".4" stop-color="'+lt+'"/><stop offset="1" stop-color="'+dk+'"/></linearGradient>'
   +'<radialGradient id="mh" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#8a9099"/><stop offset=".55" stop-color="#3b4048"/><stop offset="1" stop-color="#1c1f24"/></radialGradient>'
   +'<filter id="mf" x="-60%" y="-10%" width="220%" height="120%"><feGaussianBlur stdDeviation=".9"/></filter>'
   +'</defs>';
  s+='<ellipse cx="13.4" cy="29" rx="6.4" ry="25" fill="#000" opacity=".26" filter="url(#mf)"/>';
  /* Reifen */
  s+='<rect x="11" y="1.6" width="4" height="12" rx="2" fill="#15171a"/><rect x="10.2" y="42" width="5.6" height="12" rx="2.6" fill="#15171a"/>';
  /* Gabel, Frontverkleidung, Scheinwerfer */
  s+='<path d="M13 8 V15" stroke="#8d949f" stroke-width="1.5"/>';
  s+='<path d="M10 4.2 Q13 2.6 16 4.2 L15.6 9 Q13 8 10.4 9Z" fill="'+c+'" stroke="'+dk+'" stroke-width=".4"/>';
  s+='<rect x="11" y="4.6" width="4" height="1.6" rx=".8" fill="#fffbe6"/>';
  /* Lenker */
  s+='<path d="M3.6 15 Q13 12.6 22.4 15" fill="none" stroke="#1d1f24" stroke-width="1.8" stroke-linecap="round"/>';
  s+='<circle cx="3.6" cy="15.2" r="1.5" fill="#2a2d30"/><circle cx="22.4" cy="15.2" r="1.5" fill="#2a2d30"/>';
  /* Hinterteil: Sitz, Heck, Ruecklicht */
  s+='<path d="M9.6 37 Q13 35.6 16.4 37 L16 45 Q13 46.4 10 45Z" fill="#1c1f23"/>';
  s+='<path d="M10.4 45 Q13 44.6 15.6 45 L15 52 Q13 52.8 11 52Z" fill="'+c+'" stroke="'+dk+'" stroke-width=".4"/>';
  s+='<rect x="10.8" y="51.2" width="4.4" height="2.2" rx="1" fill="#e23b2e"/>';
  /* Tank vorn, deutlich sichtbar */
  s+='<path d="M13 16 C17.6 16 19.2 19 18.8 22.4 C18.4 26 16.4 27.6 13 27.6 C9.6 27.6 7.6 26 7.2 22.4 C6.8 19 8.4 16 13 16Z" fill="url(#ma)" stroke="'+dk+'" stroke-width=".5"/>';
  s+='<ellipse cx="10.8" cy="19.6" rx="1.3" ry="2.4" fill="#fff" opacity=".5"/>';
  /* Arme zum Lenker */
  s+='<path d="M7.6 33 Q4.6 25 4.2 16.2" fill="none" stroke="'+jk+'" stroke-width="3" stroke-linecap="round"/><path d="M18.4 33 Q21.4 25 21.8 16.2" fill="none" stroke="'+jk+'" stroke-width="3" stroke-linecap="round"/>';
  /* Fahrer: runde Schultern, Ruecken, Helm */
  s+='<ellipse cx="13" cy="34.4" rx="7.4" ry="4.8" fill="'+jk+'"/><ellipse cx="10.6" cy="32.6" rx="3.2" ry="1.7" fill="#fff" opacity=".14"/>';
  s+='<path d="M9 38.6 Q13 41.4 17 38.6 L16 36.6 Q13 38 10 36.6Z" fill="#232830"/>';
  s+='<circle cx="13" cy="29.4" r="4.3" fill="url(#mh)" stroke="#14171a" stroke-width=".5"/>';
  s+='<path d="M10.2 27.4 Q13 25.8 15.8 27.4" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".9" stroke-linecap="round"/>';
  return svg('0 0 26 56',s);
}

function fahrrad(){
  var b='#2F7DD1', bd=shade(b,-0.35), bl=shade(b,0.45);
  var s='<defs>'
   +'<radialGradient id="rh" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="'+bl+'"/><stop offset="1" stop-color="'+b+'"/></radialGradient>'
   +'<radialGradient id="rj" cx=".4" cy=".3" r=".9"><stop offset="0" stop-color="'+bl+'"/><stop offset=".6" stop-color="'+b+'"/><stop offset="1" stop-color="'+bd+'"/></radialGradient>'
   +'<filter id="rf" x="-60%" y="-10%" width="220%" height="120%"><feGaussianBlur stdDeviation=".8"/></filter>'
   +'</defs>';
  s+='<ellipse cx="12.4" cy="26" rx="6.6" ry="22.5" fill="#000" opacity=".2" filter="url(#rf)"/>';
  /* Raeder */
  s+='<rect x="10.6" y="2" width="3.4" height="14" rx="1.7" fill="#15171b"/><rect x="10.6" y="36" width="3.4" height="14" rx="1.7" fill="#15171b"/>';
  s+='<path d="M12.3 3 V15 M12.3 37 V49" stroke="#8d949f" stroke-width=".5"/>';
  /* Rahmen */
  s+='<path d="M12.3 14 V37" stroke="#3b4048" stroke-width="1.6"/><path d="M12.3 16 L9.6 27 L12.3 38 M12.3 16 L15 27 L12.3 38" fill="none" stroke="#6b727c" stroke-width="1"/>';
  /* Lenker, Lampe */
  s+='<path d="M3.6 13.4 Q12.3 11.2 21 13.4" fill="none" stroke="#1d1f24" stroke-width="1.8" stroke-linecap="round"/>';
  s+='<rect x="10.6" y="4.2" width="3.4" height="1.8" rx=".8" fill="#fffbe6"/>';
  /* Sattel */
  s+='<path d="M10.6 33 Q12.3 31.4 14 33 L13.4 38 Q12.3 39 11.2 38Z" fill="#22252a"/>';
  s+='<rect x="11.2" y="48.4" width="2.2" height="1.6" rx=".7" fill="#e23b2e"/>';
  /* Fahrer: breite Schultern, Arme zum Lenker, kleinerer Helm */
  s+='<path d="M6 25.4 Q3.6 19 4 13.8" fill="none" stroke="'+bd+'" stroke-width="2.8" stroke-linecap="round"/><path d="M18.6 25.4 Q21 19 20.6 13.8" fill="none" stroke="'+bd+'" stroke-width="2.8" stroke-linecap="round"/>';
  s+='<circle cx="4" cy="13.8" r="1.4" fill="#2a2d30"/><circle cx="20.6" cy="13.8" r="1.4" fill="#2a2d30"/>';
  s+='<ellipse cx="12.3" cy="27.4" rx="8" ry="4.6" fill="url(#rj)" stroke="'+bd+'" stroke-width=".5"/>';
  s+='<path d="M8.6 31 Q12.3 34 16 31" fill="none" stroke="'+bd+'" stroke-width=".5" opacity=".8"/>';
  s+='<circle cx="12.3" cy="22.8" r="3.4" fill="url(#rh)" stroke="'+bd+'" stroke-width=".5"/>';
  s+='<path d="M9.9 21.8 Q12.3 20.6 14.7 21.8" fill="none" stroke="'+bd+'" stroke-width=".5" opacity=".7"/>';
  return svg('0 0 24 52',s);
}

window.TafelFahrzeuge={auto:auto,lkw:lkw(),bus:bus(),motorrad:motorrad(),fahrrad:fahrrad()};
})();
