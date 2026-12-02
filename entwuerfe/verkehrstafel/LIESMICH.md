# Verkehrstafel – vier Design-Entwürfe

Nur Attrappen, kein App-Code. Jede Datei zeigt dieselbe Lage: eine Kreuzung mit Vorfahrtstraße (Z 306) und Nebenstraße (Z 205), drei Autos, einen Stift-Strich (Weg zum Rechtsabbiegen) und das gewählte Fahrschulauto mit Griffen.

- Öffnen: `a-glas.html`, `b-inspektor.html`, `c-kreide.html`, `d-papier.html` (lokal über einen Server, da die Schilder aus `../../schilder/kat/` kommen).
- Zustand per Adresse: `?leiste=zu` (Seitenleiste geschlossen), `?auswahl=0` (nichts gewählt).
- Gemeinsame Teile: `gemeinsam.js` (Kreuzung als Inline-SVG, Raster-Inhalte, Linien-Symbole, Auswahlrahmen).
- Fotos: `NODE_PATH=$(npm root -g) node entwuerfe/verkehrstafel/fotos.mjs [a b c d]` → `kontrolle-bilder/verkehrstafel-entwurf/`.

## A – Glas-Inseln (`a-glas.html`)
- **Idee:** Die Tafel geht bis an alle Ränder. Darüber schweben helle Glas-Inseln: Titel oben links, Werkzeug-Kapsel unten in der Mitte, Bibliothek als schwebendes Fach rechts (am Handy als Blatt von unten). Bei geschlossener Leiste ersetzt der Knopf „Bibliothek“ oben rechts den orangen Punkt.
- **Charakter:** iPadOS/Freeform, leicht, modern. Die dunkle Aktionsleiste an der Auswahl wirkt wie das Kontextmenü von Apple.
- **Vorteile:** Maximal viel Tafel, sehr „Apple“. Vertraut für iPad-Nutzer.
- **Nachteile:** Glas über bunter Wiese wird grünstichig und unruhig, Text auf Glas ist weniger klar. Die Inseln liegen immer über der Zeichnung. Viele Schilder und später Karte/Szenen passen schlechter in ein schwebendes Fach.

## B – Inspektor (`b-inspektor.html`)
- **Idee:** Feste helle Kopfleiste (Zurück, Titel, Auswahl/Stift/Radierer, Rückgängig/Wiederholen, Knopf „Bibliothek“) und eine feste weiße Seitenleiste rechts wie in Keynote: Reiter mit Symbol (Straßen, Schilder, Fahrzeuge, Szenen, später Karte), Suche, Filter, Raster in Gruppen mit Z-Nummer. Ist ein Objekt gewählt, erscheint unten in der Leiste der Bereich „Fahrschulauto“ mit Drehen (±15°), Größe, Duplizieren, Löschen, Fertig. Am Handy: zweite Zeile für die Werkzeuge, Leiste als Blatt von unten, Aktionen als kleine Leiste an der Auswahl.
- **Charakter:** Ruhig, ordentlich, ganz im Stil „Fein & Hell“ (Waldgrün, Haarlinien, Manrope/Playfair).
- **Vorteile:** Wächst am besten mit: Straßenbaukasten (Einstellungen für Spuren, Radweg usw. im Inspektor), viele Schilder (Gruppen, Filter, Suche nach Nummer), Szenen und Karte als weitere Reiter. Genaues Drehen/Vergrößern mit Tippflächen statt nur mit Fingergriffen. Tafel wird nie verdeckt.
- **Nachteile:** Kostet auf dem iPad dauerhaft ~360 px Breite (darum ein- und ausklappbar). Wirkt eher „Werkzeug“ als „Tafel“.

## C – Kreidetafel mit Schiene (`c-kreide.html`)
- **Idee:** Dunkle Schiefer-Tafel, Straßen als helle Kreidelinien. Rechts eine schmale Schiene mit allen Fächern (oben) und allen Werkzeugen (unten). Tippt man auf ein Fach, klappt daneben ein dunkles Fach auf (hier: Straßen-Baukasten). Am Handy wird die Schiene zum Dock unten.
- **Charakter:** Klassenzimmer, stark, mit Mint-Akzent. Fühlt sich am Beamer/Fernseher gut an.
- **Vorteile:** Eine einzige Stelle für alles; die geschlossene Schiene ist sehr schmal. Kontrast für die Leinwand im Unterrichtsraum sehr hoch.
- **Nachteile:** Passt nicht zu „Fein & Hell“ (bricht mit dem Rest der App). Echte Schilder und farbige Autos wirken auf dunkler Tafel wie aufgeklebt; Wiese/Gehweg sind kaum zu lesen. Am Handy viele kleine Beschriftungen im Dock.

## D – Papier und Zeichenbrett (`d-papier.html`)
- **Idee:** Warmes Off-White, die Tafel liegt als Blatt auf dem Zeichenbrett (feiner Rand, weicher Schatten, Maßstab). Werkzeuge oben als feine Textleiste mit Unterstrich. Die Bibliothek ist ein zweites Blatt rechts (am Handy von unten), geführt wie ein Nachschlagewerk: Schild, Name in Serifenschrift, Z-Nummer. Geschlossen: ein dunkles Lesezeichen „Bibliothek“ am rechten Rand.
- **Charakter:** Leise, hochwertig, fast wie ein Lehrbuch. Gedämpfte Farben auf der Tafel.
- **Vorteile:** Sehr ruhig, gut lesbar, eigenständig. Die Katalog-Liste mit Z-Nummern ist ideal für viele Schilder.
- **Nachteile:** Die gedämpften Farben (Wiese, Asphalt) sind weiter weg vom heutigen Kompass; im Unterricht am Beamer weniger Kraft. Zwei Spalten Text sind am iPad schmal (lange Namen brechen um). Textleiste braucht am Handy eine zweite Zeile.

## Empfehlung: **B – Inspektor**, mit zwei Anleihen
B passt am besten zu „ruhig, hochwertig, viel Platz, Tablet, Fein & Hell“: gleiche Farben und Schriften wie die übrige App, feste Ordnung statt schwebender Teile, alle Tippflächen ≥ 44 px, und die Leiste lässt sich für mehr Zeichenfläche ganz einklappen. Vor allem trägt B die fünf Phasen: der Inspektor-Bereich wird zum Straßenbaukasten (Spuren, Radweg, Gehweg einstellen), die Schilder-Liste skaliert mit Gruppen, Filtern und Suche nach Nummer, und „Szenen“ und „Karte“ sind einfach weitere Reiter.

Übernehmen würde ich:
- aus **D** die Katalog-Darstellung mit Z-Nummer und Namen (als zweite Ansicht „Liste“ neben dem Raster) und das Lesezeichen als Griff, wenn die Leiste zu ist;
- aus **A** die kleine Aktionsleiste direkt an der Auswahl am Handy (hat B schon).

C würde ich nur als zusätzliches „Beamer-Thema“ (dunkel) später anbieten, nicht als Grundform.
