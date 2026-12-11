# W41: zählt verschiedene CSS-Werte in Büro-Dateien (grob, per Muster). Aufruf: python3 docs/ordnung-buero/css-zaehlen.py
import re, glob, json, collections
dateien = {"buero.css": ["buero.css"], "buero-js (inline)": ["buero.js"] + sorted(glob.glob("buero-*.js")), "index.html (App)": ["index.html"]}
props = {"border-radius": r"border-radius\s*:\s*([^;}\"']+)", "box-shadow": r"box-shadow\s*:\s*([^;}\"']+)",
         "font-size": r"font-size\s*:\s*([^;}\"']+)", "font-weight": r"font-weight\s*:\s*([^;}\"']+)",
         "padding": r"padding(?:-[a-z]+)?\s*:\s*([^;}\"']+)", "margin": r"margin(?:-[a-z]+)?\s*:\s*([^;}\"']+)", "gap": r"\bgap\s*:\s*([^;}\"']+)"}
farbe = r"#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)"
erg = {}
for name, fl in dateien.items():
    txt = "".join(open(f, encoding="utf-8").read() for f in fl)
    if name.startswith("buero-js"):  # nur CSS-Teile: style="…", <style>…, Template-CSS
        txt = "\n".join(re.findall(r"style=\"[^\"]*\"|style=\\?'[^']*'|\{[^{}]*:[^{}]*\}", txt))
    r = {}
    for p, rx in props.items():
        werte = collections.Counter(v.strip().replace("!important", "").strip() for v in re.findall(rx, txt))
        r[p] = {"verschieden": len(werte), "top": werte.most_common(8)}
    fw = collections.Counter(m.lower() for m in re.findall(farbe, txt))
    r["farben (hex/rgb)"] = {"verschieden": len(fw), "top": fw.most_common(8)}
    r["var(--…) genutzt"] = len(re.findall(r"var\(--", txt))
    erg[name] = r
for n, r in erg.items():
    print("==", n)
    for p, v in r.items():
        print(f"  {p:18} {v if isinstance(v,int) else v['verschieden']:>4}   {'' if isinstance(v,int) else ', '.join(f'{a}×{b}' for a,b in v['top'][:6])}")
json.dump(erg, open("docs/ordnung-buero/css-zahlen.json", "w"), ensure_ascii=False, indent=1)
