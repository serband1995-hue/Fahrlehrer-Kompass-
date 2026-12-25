/* Kompass Büro – Vorführung und Tests
   Ersetzt die Datenbank durch eine Attrappe im Speicher des Browsers. Nichts wird gespeichert,
   nichts verlässt den Browser. Alle Namen sind erfunden (keine echten Schüler).
   - Vorführung: buero.html?vorfuehrung  (für das Teammeeting, auch ohne Internet-Datenbank)
   - Tests:      scripts/buero-test.mjs setzt vorher window.__FAKE mit eigenen Daten. */
// 24 verschiedene Vornamen, keiner gleich oder ähnlich wie bei Fahrlehrern oder Büro-Personen der Vorführung
const VORNAMEN = ["Lena", "Jonas", "Greta", "Elias", "Sofia", "Max", "Emilia", "Ben", "Hanna", "Luca", "Ella", "Finn", "Lia", "Jakob", "Ida", "Emil", "Nora", "Theo", "Clara", "Oskar", "Maja", "Leon", "Frida", "Karl"];
// Nachnamen, die die Schüler klar als erfunden kennzeichnen (im Wechsel)
const NACHNAMEN = ["Beispiel", "Probe", "Vorlage", "Muster"];

// Ein erfundener Unterschrift-Strich als PNG (keine echte Unterschrift)
const UNTERSCHRIFT_PROBE = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAAoCAAAAAAQgWH5AAAAr0lEQVR42u3W2wqAIAwG4P8h9v6vWoRBarqDjkWwXUWDfXZwE8dHgYQTTjjhK6hENExPhMJESzI82Oo6Cu4sgwxP1yJj01Xc8oeHiFaGs6uWodoqJoCRqxSUO3Sx/LucDFMX/O8sZvsyYNlZM5ZaxXCh7T3IDal9ft1EYJfNwNy7UvZk9ktN4Gll0ywQFgqDW7L2ucXv4zu/MNI3TyBr49wVDj9zBap5vE044YR/CZ9VC4/Y4oFrmgAAAABJRU5ErkJggg==";
function addTage(iso, n) { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }
function addMonate(iso, n) { const d = new Date(iso + "T12:00:00"); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 10); }

function bauDaten(heute) {
  const FS = "fs-test-1";
  const lehrer = [
    { id: "fl-1", name: "Anton Muster", email: "anton@example.org", rolle: "fahrlehrer", fahrschule_id: FS, aktiv: true, agb_akzeptiert_version: "1.0", klassen: ["B", "BE"] },
    { id: "fl-2", name: "Berta Muster", email: "berta@example.org", rolle: "fahrlehrer", fahrschule_id: FS, aktiv: true, agb_akzeptiert_version: "1.0" },
    { id: "fl-3", name: "Cem Muster", email: "cem@example.org", rolle: "fahrlehrer", fahrschule_id: FS, aktiv: true, agb_akzeptiert_version: "1.0" },
    { id: "fl-4", name: "Dario Muster (extern)", email: "dario@example.org", rolle: "fahrlehrer", fahrschule_id: FS, aktiv: true, agb_akzeptiert_version: "1.0", klassen: ["C1", "C1E", "C", "CE"], ohne_app: true },
  ];
  const buero = [
    { id: "bu-1", name: "Büro Muster", email: "buero@example.org", rolle: "buero", fahrschule_id: FS, aktiv: true, agb_akzeptiert_version: "1.0" },
    { id: "ad-1", name: "Leitung Muster", email: "leitung@example.org", rolle: "fahrschule_admin", fahrschule_id: FS, aktiv: true, agb_akzeptiert_version: "1.0" },
    { id: "sa-1", name: "Muster Betrieb", email: "super@example.org", rolle: "super_admin", fahrschule_id: FS, aktiv: true, agb_akzeptiert_version: "1.0" },
    { id: "fl-x", name: "Elif Muster", email: "fl@example.org", rolle: "fahrlehrer", fahrschule_id: FS, aktiv: true, agb_akzeptiert_version: "1.0" },
    { id: "gesperrt-1", name: "Gesperrt Test", email: "gesperrt@example.org", rolle: "buero", fahrschule_id: FS, aktiv: false, agb_akzeptiert_version: "1.0" },
    { id: "agb-1", name: "Ohne AGB", email: "agb@example.org", rolle: "buero", fahrschule_id: FS, aktiv: true, agb_akzeptiert_version: null },
  ];
  const schueler = [];
  let n = 0;
  for (let i = 0; i < 24; i++) {
    n++;
    const vor = VORNAMEN[i], nach = NACHNAMEN[i % NACHNAMEN.length];
    const fl = n % 9 === 0 ? null : lehrer[n % lehrer.length].id;
    schueler.push({
      id: "s" + n, fahrschule_id: FS, fahrlehrer_id: fl, name: `${vor} ${nach}`, telefon: "0170 000" + String(n).padStart(4, "0"),
      status: "aktiv", paket_id: n % 4 === 0 ? "p-turbo" : (n % 2 ? "p-1" : null), hat_simulator: n % 5 === 0, hat_theorie_app: n % 3 === 0,
      bogen_ausgefuellt: true,
      // W26: Kundennummer vergibt der Server; Anschrift nur teilweise gefüllt (Muster-Testdaten)
      kundennummer: n, strasse: n % 5 === 0 ? null : "Musterweg " + n, plz: n % 5 === 0 ? null : "12345", ort: n % 5 === 0 ? null : "Musterstadt",
      vertrag_am: n % 7 === 0 ? null : addTage(heute, -[400, 380, 370, 350, 340, 200, 90, 30, 500, 366, 330, 100][n % 12]),
      reakt_status: n % 10 === 0 ? "befreit" : (n % 3 === 0 ? "bezahlt" : "pruefen"),
      reakt_bezahlt_bis: n % 3 === 0 && n % 10 !== 0 ? addTage(heute, [-20, 15, 200][n % 3 === 0 ? (n / 3) % 3 : 0]) : null,
      reakt_notiz: n % 10 === 0 ? "Prüfung bestanden" : null,
      ausbildungsart: n % 11 === 0 ? "umschreibung" : (n % 13 === 0 ? "neuerteilung" : "ersterwerb"), klasse: n % 8 === 0 ? "CE" : (n % 6 === 0 ? "B197" : (n % 5 === 0 ? "B78" : "B")),
      antrag_am: n % 7 === 1 ? addTage(heute, -400) : (n % 9 === 2 ? addTage(heute, -330) : (n % 3 === 0 ? addTage(heute, -90) : null)),
      b197_testfahrt_am: n % 6 === 0 && n % 12 === 0 ? addTage(heute, -12) : null, reakt_betrag: null, inaktiv_seit: n === 10 || n === 20 ? addTage(heute, -30) : null,
      theorie_abgeschlossen_am: n % 4 === 0 ? addTage(heute, -[340, 100, 380][n % 3]) : null,
      theorie_bestanden_am: n % 8 === 0 ? addTage(heute, -50) : null,
      erstellt_am: addMonate(heute, -((n % 14) + 1)) + "T10:00:00Z", ausbildung: { form: n % 6 === 0 ? "B197" : "B" },
    });
  }
  const FAHRZEUGE = ["Golf Schalter 1", "Golf Schalter 2", "Golf Automatik 1", "Golf Automatik 2"];
  const termine = [];
  const zeiten = [["07:30", "09:00"], ["09:15", "10:45"], ["11:00", "11:45"], ["12:30", "14:00"], ["14:15", "15:45"], ["16:00", "17:30"]];
  let t = 0;
  for (let tag = -20; tag <= 10; tag++) {
    const datum = addTage(heute, tag);
    lehrer.forEach((l, li) => {
      zeiten.forEach(([von, bis], zi) => {
        if ((zi + li + tag) % 3 === 0) return;
        const s = schueler[(t * 7) % schueler.length];
        t++;
        termine.push({
          id: "t" + t, fahrschule_id: FS, fahrlehrer_id: l.id, schueler_id: s.id, datum, von, bis,
          art: zi === 5 && tag % 4 === 0 ? "sonder" : "fahrstunde", fahrzeug: FAHRZEUGE[li],
          status: "geplant", geloescht: false, payload: Object.assign(t % 13 === 0 ? { fc: "v1" } : (t % 17 === 0 ? { fc: "v2" } : {}),
            // erfundene Unterschrift (kleines Strich-Bild) bei jeder zweiten vergangenen Stunde: für den Ausbildungsnachweis
            tag < 0 && tag % 2 === 0 ? { signed: true, signedAt: datum, signatureSnap: UNTERSCHRIFT_PROBE } : {}), buero_fc_status: "offen",
        });
      });
    });
  }
  const pruefungen = [
    { id: "pr-1", fahrschule_id: FS, fahrlehrer_id: "fl-1", schueler_id: "s1", datum: addTage(heute, -14), result: "bestanden", attempt: 1, geloescht: false, payload: {} },
    { id: "pr-2", fahrschule_id: FS, fahrlehrer_id: "fl-2", schueler_id: "s2", datum: addTage(heute, -9), result: "nicht_bestanden", attempt: 1, geloescht: false, payload: { faults: ["io_vorfahrt", "gf_park"] } },
    // W20 Teil 4: weitere Durchfälle mit Gründen (Kennungen wie in kompass-fehler.js); pr-7 ist älter als 12 Monate, pr-6 hat keinen Grund eingetragen
    { id: "pr-3", fahrschule_id: FS, fahrlehrer_id: "fl-1", schueler_id: "s5", datum: addTage(heute, -60), result: "fail", attempt: 1, geloescht: false, payload: { faults: ["io_beob", "io_vorfahrt"] } },
    { id: "pr-4", fahrschule_id: FS, fahrlehrer_id: "fl-2", schueler_id: "s7", datum: addTage(heute, -45), result: "fail", attempt: 1, geloescht: false, payload: { faults: ["gf_park", "be_schalt", "io_beob"] } },
    { id: "pr-5", fahrschule_id: FS, fahrlehrer_id: "fl-1", schueler_id: "s11", datum: addTage(heute, -120), result: "fail", attempt: 1, geloescht: false, payload: { faults: ["io_beob"] } },
    { id: "pr-6", fahrschule_id: FS, fahrlehrer_id: "fl-3", schueler_id: "s12", datum: addTage(heute, -30), result: "fail", attempt: 1, geloescht: false, payload: { faults: [] } },
    { id: "pr-7", fahrschule_id: FS, fahrlehrer_id: "fl-1", schueler_id: "s13", datum: addTage(heute, -420), result: "fail", attempt: 1, geloescht: false, payload: { faults: ["t_speed"] } },
  ];
  // W20 Teil 4: Verschiebungs-Verlauf (Pool = ohne Fahrlehrer); „s-weg“ gibt es nicht mehr
  const schueler_verschiebungen = [
    { id: "vs-1", fahrschule_id: FS, schueler_id: "s3", von_fahrlehrer_id: "fl-1", zu_fahrlehrer_id: "fl-2", verschoben_von: "bu-1", erstellt_am: addTage(heute, -2) + "T09:15:00Z", gesehen_von_alt: true, gesehen_von_neu: false },
    { id: "vs-2", fahrschule_id: FS, schueler_id: "s5", von_fahrlehrer_id: null, zu_fahrlehrer_id: "fl-3", verschoben_von: "ad-1", erstellt_am: addTage(heute, -5) + "T14:40:00Z", gesehen_von_alt: true, gesehen_von_neu: true },
    { id: "vs-3", fahrschule_id: FS, schueler_id: "s7", von_fahrlehrer_id: "fl-2", zu_fahrlehrer_id: null, verschoben_von: "bu-1", erstellt_am: addTage(heute, -9) + "T11:05:00Z", gesehen_von_alt: true, gesehen_von_neu: true },
    { id: "vs-4", fahrschule_id: FS, schueler_id: "s-weg", von_fahrlehrer_id: "fl-3", zu_fahrlehrer_id: "fl-1", verschoben_von: null, erstellt_am: addTage(heute, -20) + "T08:00:00Z", gesehen_von_alt: true, gesehen_von_neu: true },
  ];
  const pruefungstermine = [
    { id: "pt-1", fahrschule_id: FS, schueler_id: "s3", fahrlehrer_id: "fl-1", art: "praxis", klasse: "B", datum: addTage(heute, 2), von: "08:00", status: "geplant", entgelt_bezahlt: true, tuev_gutschein: false, as_portal: false },
    { id: "pt-2", fahrschule_id: FS, schueler_id: "s5", fahrlehrer_id: "fl-2", art: "praxis", klasse: "B", datum: addTage(heute, 2), von: "09:15", status: "geplant", entgelt_bezahlt: true, tuev_gutschein: true, as_portal: true },
    { id: "pt-3", fahrschule_id: FS, schueler_id: "s7", fahrlehrer_id: null, art: "theorie", klasse: "B", datum: addTage(heute, 5), von: "13:00", status: "geplant", entgelt_bezahlt: false, tuev_gutschein: false, as_portal: false },
    { id: "pt-4", fahrschule_id: FS, schueler_id: "s8", fahrlehrer_id: "fl-3", art: "praxis", klasse: "CE", datum: addTage(heute, -1), von: "10:00", status: "geplant", entgelt_bezahlt: true, tuev_gutschein: true, as_portal: true },
    { id: "pt-5", fahrschule_id: FS, schueler_id: "s9", fahrlehrer_id: "fl-1", art: "praxis", klasse: "B", datum: addTage(heute, -6), von: "10:00", status: "bestanden", entgelt_bezahlt: true, tuev_gutschein: true, as_portal: true },
  ];
  const sName = (id) => (schueler.find((x) => x.id === id) || {}).name || "";
  const jetztMonat = heute.slice(0, 7) + "-03T10:00:00Z";
  const fahrschule_empfehlungen = [
    { id: "e1", fahrschule_id: FS, schueler_id: "s4", schueler_name: sName("s4"), fahrlehrer_id: "fl-1", fahrlehrer_name: "Anton Muster", typ: "akademie", status: "empfohlen", erstellt_am: jetztMonat },
    { id: "e2", fahrschule_id: FS, schueler_id: "s6", schueler_name: sName("s6"), fahrlehrer_id: "fl-2", fahrlehrer_name: "Berta Muster", typ: "simulator", status: "zugangsdaten_ausgegeben", erstellt_am: jetztMonat },
    { id: "e3", fahrschule_id: FS, schueler_id: "s10", schueler_name: sName("s10"), fahrlehrer_id: "fl-1", fahrlehrer_name: "Anton Muster", typ: "akademie", status: "bezahlt", betrag: 100, aufteilung: { fahrlehrer: 15, fahrschule: 45, plattform: 20, akademie: 20 }, erstellt_am: jetztMonat, aktualisiert_am: jetztMonat },
  ];
  const provisionen = [{ id: "pv1", fahrlehrer_id: "fl-1", fahrschule_id: FS, typ: "akademie", schueler_id: "s10", betrag: 15, status: "offen", erstellt_am: jetztMonat }];
  return {
    FS,
    konten: [...lehrer, ...buero].map((p) => ({ id: p.id, email: p.email, password: "test1234" })),
    tabellen: {
      fahrschule_empfehlungen, provisionen,
      fahrschulen: [{ id: FS, name: "Vorführ-Fahrschule", slug: "test", aktiv: true, konfiguration: { akademieVermittlung: { betragAkademie: 100, betragSimulator: 149, splitKollege: { fahrlehrer: 15, fahrschule: 45, plattform: 20, akademie: 20 } } } }, { id: "fs-test-2", name: "Zweite Testschule", slug: "test2", aktiv: true, konfiguration: {} }],
      profiles: [...lehrer, ...buero],
      schueler, kalender_termine: termine, kalender_pruefungen: pruefungen, pruefungstermine, schueler_verschiebungen,
      // Theorie-Besuch (14.10.2026): s1 hat 13 von 14 Lektionen (es fehlt 14), s2 hat Lektion 7 + 8 am selben Abend
      theorie_teilnahme: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13"].map((l, i) => ({ id: "tt-" + i, fahrschule_id: FS, schueler_id: "s1", lektion: l, datum: addTage(heute, -40 + i), bearbeiter: "Anton Muster", entfernt_am: null }))
        .concat([{ id: "tt-a", fahrschule_id: FS, schueler_id: "s2", lektion: "7", datum: addTage(heute, -3), bearbeiter: "Anton Muster", entfernt_am: null }, { id: "tt-b", fahrschule_id: FS, schueler_id: "s2", lektion: "8", datum: addTage(heute, -3), bearbeiter: "Anton Muster", entfernt_am: null }]),
      fahrschule_fahrzeuge: [
        // W44 Fuhrpark: Kennzeichen, Stand und Km sind erfunden
        { id: "fz-1", fahrschule_id: FS, name: "Golf Schalter 1", typ: "schalt", aktiv: true, erstellt_am: "2026-01-01", kennzeichen: "XX-KO 101", marke_modell: "VW Golf 8", getriebe: "schalter", status: "faehrt", km_stand: 48210, km_stand_am: addTage(heute, -2), notiz: "Zweitschlüssel liegt im Büro." },
        { id: "fz-2", fahrschule_id: FS, name: "Golf Schalter 2", typ: "schalt", aktiv: true, erstellt_am: "2026-01-02", kennzeichen: "XX-KO 102", marke_modell: "VW Golf 8", getriebe: "schalter", status: "faehrt", km_stand: null, km_stand_am: null, notiz: null },
        { id: "fz-3", fahrschule_id: FS, name: "Golf Automatik 1", typ: "automatik", aktiv: true, erstellt_am: "2026-01-03", kennzeichen: "XX-KO 203", marke_modell: "VW Golf 8", getriebe: "automatik", status: "werkstatt", km_stand: 31500, km_stand_am: addTage(heute, -20), notiz: null },
        { id: "fz-4", fahrschule_id: FS, name: "Golf Automatik 2", typ: "automatik", aktiv: true, erstellt_am: "2026-01-04", kennzeichen: null, marke_modell: null, getriebe: "automatik", status: "faehrt", km_stand: null, km_stand_am: null, notiz: null },
      ],
      fahrzeug_fristen: [
        { id: "ff-1", fahrschule_id: FS, fahrzeug_id: "fz-1", art: "hu", titel: "Hauptuntersuchung (HU)", faellig_am: addTage(heute, -4), intervall_monate: 24, erinnern_tage: [30, 7], verantwortlich: null, erledigt_am: null, erledigt_von: null, erledigt_von_name: null, notiz: null, vorgaenger_id: null, erstellt_am: "2026-01-10T09:00:00Z", erstellt_von: "ad-1", erstellt_von_name: "Leitung Muster", aktualisiert_am: "2026-01-10T09:00:00Z", geloescht_am: null, geloescht_von: null },
        { id: "ff-2", fahrschule_id: FS, fahrzeug_id: "fz-1", art: "uvv", titel: "Unfallverhütung (UVV)", faellig_am: addTage(heute, 12), intervall_monate: 12, erinnern_tage: [30, 7], verantwortlich: null, erledigt_am: null, erledigt_von: null, erledigt_von_name: null, notiz: null, vorgaenger_id: null, erstellt_am: "2026-01-10T09:01:00Z", erstellt_von: "ad-1", erstellt_von_name: "Leitung Muster", aktualisiert_am: "2026-01-10T09:01:00Z", geloescht_am: null, geloescht_von: null },
        { id: "ff-3", fahrschule_id: FS, fahrzeug_id: "fz-1", art: "reifen", titel: "Reifen wechseln", faellig_am: addTage(heute, 120), intervall_monate: null, erinnern_tage: [30, 7], verantwortlich: "fl-1", erledigt_am: null, erledigt_von: null, erledigt_von_name: null, notiz: null, vorgaenger_id: null, erstellt_am: "2026-01-10T09:02:00Z", erstellt_von: "fl-1", erstellt_von_name: "Anton Muster", aktualisiert_am: "2026-01-10T09:02:00Z", geloescht_am: null, geloescht_von: null },
        { id: "ff-4", fahrschule_id: FS, fahrzeug_id: "fz-2", art: "inspektion", titel: "Inspektion", faellig_am: addTage(heute, 200), intervall_monate: 12, erinnern_tage: [30, 7], verantwortlich: null, erledigt_am: null, erledigt_von: null, erledigt_von_name: null, notiz: null, vorgaenger_id: null, erstellt_am: "2026-01-10T09:03:00Z", erstellt_von: "ad-1", erstellt_von_name: "Leitung Muster", aktualisiert_am: "2026-01-10T09:03:00Z", geloescht_am: null, geloescht_von: null },
        { id: "ff-5", fahrschule_id: FS, fahrzeug_id: "fz-1", art: "fuehrerscheinkontrolle", titel: "Führerscheinkontrolle", faellig_am: addTage(heute, 60), intervall_monate: 6, erinnern_tage: [30, 7], verantwortlich: null, erledigt_am: null, erledigt_von: null, erledigt_von_name: null, notiz: null, vorgaenger_id: null, erstellt_am: "2026-01-10T09:04:00Z", erstellt_von: "ad-1", erstellt_von_name: "Leitung Muster", aktualisiert_am: "2026-01-10T09:04:00Z", geloescht_am: null, geloescht_von: null },
      ],
      fahrzeug_eintraege: [
        { id: "fe-1", fahrschule_id: FS, fahrzeug_id: "fz-1", art: "mangel", datum: addTage(heute, -2), km: null, text: "Wischerblatt hinten schmiert", kosten: null, mangel_status: "offen", verfasser: "fl-1", verfasser_name: "Anton Muster", erstellt_am: "2026-01-11T08:00:00Z", aktualisiert_am: "2026-01-11T08:00:00Z", geloescht_am: null, geloescht_von: null },
        { id: "fe-2", fahrschule_id: FS, fahrzeug_id: "fz-1", art: "reparatur", datum: addTage(heute, -14), km: 47900, text: "Bremsen vorn erneuert", kosten: 412.5, mangel_status: null, verfasser: "ad-1", verfasser_name: "Leitung Muster", erstellt_am: "2026-01-11T08:01:00Z", aktualisiert_am: "2026-01-11T08:01:00Z", geloescht_am: null, geloescht_von: null },
        { id: "fe-3", fahrschule_id: FS, fahrzeug_id: "fz-1", art: "km", datum: addTage(heute, -2), km: 48210, text: null, kosten: null, mangel_status: null, verfasser: "fl-1", verfasser_name: "Anton Muster", erstellt_am: "2026-01-11T08:02:00Z", aktualisiert_am: "2026-01-11T08:02:00Z", geloescht_am: null, geloescht_von: null },
        { id: "fe-4", fahrschule_id: FS, fahrzeug_id: "fz-3", art: "schaden", datum: addTage(heute, -20), km: 31500, text: "Kratzer an der Stoßstange hinten", kosten: null, mangel_status: null, verfasser: "ad-1", verfasser_name: "Leitung Muster", erstellt_am: "2026-01-11T08:03:00Z", aktualisiert_am: "2026-01-11T08:03:00Z", geloescht_am: null, geloescht_von: null },
      ],
      fahrzeug_eintrag_verursacher: [{ eintrag_id: "fe-4", fahrschule_id: FS, verursacher: "beim Einparken in der Fahrstunde", bearbeiter: "Leitung Muster", aktualisiert_am: "2026-01-11T08:03:00Z" }],
      // Werkstatt 13: mit Klasse und Posten (Paket-Baukasten). Ohne „posten“ gilt die Datenbank als alt (Reiter „Pakete“ verborgen).
      fahrschule_pakete: [
        { id: "p-1", fahrschule_id: FS, name: "Boost-Paket 1", reihenfolge: 1, aktiv: true, klasse: "B", posten: [{ art: "grundbetrag", bezeichnung: "Grundbetrag", anzahl: 1, preis_cent_fest: null }, { art: "fahrstunde", bezeichnung: "Übungsstunden", anzahl: 20, preis_cent_fest: null }], aktualisiert_am: null, bearbeiter: null },
        { id: "p-turbo", fahrschule_id: FS, name: "Turboboost", reihenfolge: 0, aktiv: true, klasse: null, posten: [], serientermine: true, aktualisiert_am: null, bearbeiter: null },
      ],
      // Büro-Personen (erfunden). _pin gibt es nur in der Attrappe; die echte Datenbank speichert die PIN verschlüsselt.
      buero_personen: [
        { id: "bp-1", fahrschule_id: FS, name: "Mia Muster", telefon: null, hat_pin: true, _pin: "5917", darf_verwalten: true, aktiv: true, gesperrt_bis: null, fehlversuche: 0 },
        { id: "bp-2", fahrschule_id: FS, name: "Noah Muster", telefon: null, hat_pin: true, _pin: "2846", darf_verwalten: true, aktiv: true, gesperrt_bis: null, fehlversuche: 0 },
        { id: "bp-3", fahrschule_id: FS, name: "Paula Muster", telefon: "0171 3920012", hat_pin: true, _pin: "7352", darf_verwalten: false, aktiv: true, gesperrt_bis: null, fehlversuche: 0 },
        { id: "bp-4", fahrschule_id: FS, name: "Tom Muster", telefon: null, hat_pin: false, _pin: null, pin_frei_bis: new Date(Date.now() + 24 * 3600000).toISOString(), darf_verwalten: false, aktiv: true, gesperrt_bis: null, fehlversuche: 0 },
      ],
    },
  };
}

/* Nur für die sichtbare Vorführung (buero.html?vorfuehrung ohne Test-Daten): ohne Test-Sonderfälle,
   dafür mit ein paar Aufgaben, Notizen und Fahrcheck-Quittungen, damit „Heute zu tun“ nach echtem Alltag aussieht.
   Die Tests (scripts/buero-test.mjs) nutzen bauDaten ohne diesen Zusatz und legen ihre Fälle selbst an. */
// Test-Sonderfälle (gesperrt, ohne AGB, Fahrlehrer-Konto im Büro) und der Super-Admin: in der Vorführung nicht zeigen
const TEST_KONTEN = ["gesperrt-1", "agb-1", "fl-x", "sa-1"];
function vorfuehrZusatz(tab, heute) {
  const FS = "fs-test-1";
  tab.profiles = tab.profiles.filter((p) => !TEST_KONTEN.includes(p.id));
  tab.fahrschule_briefkopf = [{ fahrschule_id: FS, name: "Fahrschule Muster GmbH", vertreten: "Geschäftsführung: Alex Muster", strasse: "Musterstraße 1", plz: "12345", ort: "Musterstadt", telefon: "01234 567890", email: "info@example.org", register: "", ustid: "", aufsicht: "", farbe: "", logo: null, agb_url: "www.example.org/agb", datenschutz_url: "www.example.org/datenschutz", agb_text: "", agb_stand: null, preise_hinweis: "Alle Preise inklusive Mehrwertsteuer.", preise_fest_monate: 6, abrechnung_tage: 3, theorie_wieder_prozent: 0, geaendert_am: "2026-01-01T10:00:00Z" }];
  const jetzt = Date.now();
  const vor = (tage, uhr) => { const t = new Date(addTage(heute, -tage) + "T" + uhr + ":00").getTime(); return new Date(Math.min(t, jetzt - 3600000)).toISOString(); };
  const lehrerVon = (sid) => (tab.schueler.find((s) => s.id === sid) || {}).fahrlehrer_id || null;
  // Aufgaben: überfällig, heute, dringend, an eine Büro-Person, ohne Datum, eine für später, eine gestern erledigt
  tab.schueler_aufgaben = [
    { id: "va-1", fahrschule_id: FS, schueler_id: "s3", text: "Zurückrufen wegen Termin für die Praxisprüfung", heute: false, faellig_am: addTage(heute, -2), fuer_person_id: null, von_person_id: "bp-1", bearbeiter: "Mia Muster", dringend: false, erstellt_am: vor(4, "09:10") },
    { id: "va-2", fahrschule_id: FS, schueler_id: "s6", text: "Sehtest und Erste-Hilfe-Nachweis nachfordern", heute: true, faellig_am: heute, fuer_person_id: null, von_person_id: "bp-2", bearbeiter: "Noah Muster", dringend: false, erstellt_am: vor(1, "15:40") },
    { id: "va-3", fahrschule_id: FS, schueler_id: "s13", text: "Antrag bei der Führerscheinstelle abgeben", heute: false, faellig_am: null, fuer_person_id: null, von_person_id: "bp-1", bearbeiter: "Mia Muster", dringend: true, erstellt_am: vor(1, "11:05") },
    { id: "va-4", fahrschule_id: FS, schueler_id: null, text: "Rechnung der Werkstatt für Golf Schalter 2 prüfen", heute: false, faellig_am: null, fuer_person_id: "bp-3", von_person_id: "bp-2", bearbeiter: "Noah Muster", dringend: false, erstellt_am: vor(2, "10:20") },
    { id: "va-5", fahrschule_id: FS, schueler_id: null, text: "Ordner mit den Verträgen vom Oktober ablegen", heute: false, faellig_am: null, fuer_person_id: null, von_person_id: "bp-3", bearbeiter: "Paula Muster", dringend: false, erstellt_am: vor(3, "08:45") },
    { id: "va-6", fahrschule_id: FS, schueler_id: "s7", text: "Nach der Theorieprüfung fragen", heute: false, faellig_am: addTage(heute, 6), fuer_person_id: null, von_person_id: "bp-1", bearbeiter: "Mia Muster", dringend: false, erstellt_am: vor(1, "16:30") },
    { id: "va-7", fahrschule_id: FS, schueler_id: "s2", text: "Ratenplan an die Eltern schicken", heute: false, faellig_am: addTage(heute, -1), fuer_person_id: null, von_person_id: "bp-2", bearbeiter: "Noah Muster", dringend: false, erstellt_am: vor(5, "13:00"), erledigt_am: vor(1, "12:15"), erledigt_bearbeiter: "Paula Muster" },
  ];
  // Notizen an die Fahrlehrer: eine gelesen, zwei noch nicht gelesen, eine erledigt
  tab.schueler_notizen = [
    { id: "vn-1", fahrschule_id: FS, schueler_id: "s2", text: "Reaktivierung wird gerade geprüft. Bitte vorerst keine neuen Fahrstunden planen.", art: "stopp", bearbeiter: "Mia Muster", erstellt_am: vor(1, "09:30"), erledigt_am: null },
    { id: "vn-2", fahrschule_id: FS, schueler_id: "s4", text: "Hat eine neue Handynummer, steht schon im Profil.", art: "info", bearbeiter: "Paula Muster", erstellt_am: vor(2, "14:10"), erledigt_am: null },
    { id: "vn-3", fahrschule_id: FS, schueler_id: "s5", text: "Prüfungstermin bestätigt. Bitte an die Brille erinnern.", art: "info", bearbeiter: "Noah Muster", erstellt_am: vor(0, "08:20"), erledigt_am: null },
    { id: "vn-4", fahrschule_id: FS, schueler_id: "s12", text: "Mutter ruft wegen Ratenzahlung an, bitte kurz Bescheid geben.", art: "info", bearbeiter: "Mia Muster", erstellt_am: vor(6, "11:00"), erledigt_am: vor(3, "17:45"), erledigt_bearbeiter: "Paula Muster" },
  ];
  // R2 T4: Beispieldokumente (nur Einträge im Speicher, es gibt keine echten Dateien; Ansehen zeigt eine erfundene Probeseite)
  tab.schueler_dokumente = [
    { id: "vd-1", fahrschule_id: FS, schueler_id: "s1", art: "sehtest", dateiname: "Sehtest-Beispiel.pdf", mime: "application/pdf", groesse: 182400, pfad: FS + "/s1/vd-1.pdf", erstellt_am: vor(9, "10:15"), erstellt_von: "bu-1", geloescht_am: null },
    { id: "vd-2", fahrschule_id: FS, schueler_id: "s1", art: "erste_hilfe", dateiname: "Erste-Hilfe-Bescheinigung-Beispiel.jpg", mime: "image/jpeg", groesse: 845000, pfad: FS + "/s1/vd-2.jpg", erstellt_am: vor(8, "09:40"), erstellt_von: "bu-1", geloescht_am: null },
    { id: "vd-3", fahrschule_id: FS, schueler_id: "s1", art: "vertrag", dateiname: "Ausbildungsvertrag-Beispiel.pdf", mime: "application/pdf", groesse: 412000, pfad: FS + "/s1/vd-3.pdf", erstellt_am: vor(30, "14:00"), erstellt_von: null, geloescht_am: null },
    { id: "vd-4", fahrschule_id: FS, schueler_id: "s1", art: "sonstiges", dateiname: "Doppelt-hochgeladen-Beispiel.pdf", mime: "application/pdf", groesse: 182400, pfad: FS + "/s1/vd-4.pdf", erstellt_am: vor(9, "10:20"), erstellt_von: "bu-1", geloescht_am: vor(3, "08:00") },
    { id: "vd-5", fahrschule_id: FS, schueler_id: "s2", art: "ausweis", dateiname: "Ausweis-Beispiel.png", mime: "image/png", groesse: 1250000, pfad: FS + "/s2/vd-5.png", erstellt_am: vor(5, "11:30"), erstellt_von: "ad-1", geloescht_am: null },
  ];
  tab.schueler_notiz_gelesen = [{ notiz_id: "vn-2", fahrlehrer_id: lehrerVon("s4"), gelesen_am: vor(1, "18:05") }];
  /* Fahrcheck-Quittungen im letzten abgeschlossenen Zeitraum: Anton vollständig, Berta mit einem fehlenden Zettel.
     „Erwartet“ kommt aus derselben Rechnung wie auf der Seite (KR.fcSoll). KR wird erst nach dieser Datei geladen,
     deshalb entstehen die Quittungen beim ersten Lesen der Tabelle. */
  const am = (bis) => { const t = new Date(addTage(bis, 1) + "T09:30:00").getTime(); return new Date(Math.min(t, jetzt - 3600000)).toISOString(); };
  const quittungen = () => {
    if (typeof KR === "undefined") return null;
    const [von, bis] = KR.fcVorZeitraum(KR.fcZeitraum(KR.todayISO())[0]);
    const liste = [];
    for (const [id, lid, fehltEiner] of [["vq-1", "fl-1", false], ["vq-2", "fl-2", true]]) {
      // wie fcTermin in buero.js
      const termine = tab.kalender_termine.filter((t) => t.fahrlehrer_id === lid && !t.geloescht).map((t) => { const p = t.payload || {}; return { id: t.id, datum: t.datum, von: t.von, bis: t.bis, art: t.art, status: p.status || t.status, fc: p.fc || null, nachAm: p.nachAm || null, schueler_id: t.schueler_id }; });
      const r = KR.fcSoll(termine, von, bis);
      if (!r.soll) continue;
      const mit = r.posten.filter((x) => x.n && x.fc !== "nachgereicht");
      const weg = fehltEiner ? (mit.find((x) => x.n === 1) || mit[0]) : null;
      const ist = weg ? r.soll - weg.n : r.soll;
      liste.push({ id, fahrschule_id: FS, fahrlehrer_id: lid, zeitraum_von: von, zeitraum_bis: bis, soll: r.soll, ist, fehlend: weg ? [weg.id] : [], notiz: weg ? "Ein Zettel kommt nach." : null, bestaetigt_von: "bu-1", bestaetigt_am: am(bis) });
      // Büro-Status der Stunden wie nach „Abgabe bestätigen“
      for (const x of mit) { const t = tab.kalender_termine.find((y) => y.id === x.id); if (t) t.buero_fc_status = weg && weg.id === x.id ? "fehlt" : "abgegeben"; }
    }
    return liste;
  };
  /* R2 T5 (Schülerkonto): ein Beispielkonto zum Anschauen. Preisliste, ein verkauftes Paket und ein paar Belege (alles erfunden).
     s1: Paket, teils bezahlt (offen). s3: ohne Paket, Preise aus der Liste, voll bezahlt. s4: zu viel bezahlt (Guthaben). */
  if (!tab.fahrschule_preise || !tab.fahrschule_preise.length) {
    const preis = (id, art, klasse, bez, einheit, cent) => ({ id: "vp-" + klasse + "-" + id, fahrschule_id: FS, art, klasse, bezeichnung: bez, einheit, betrag_cent: cent, gueltig_ab: "2025-01-01", angelegt_von: "ad-1", angelegt_am: "2025-01-01T08:00:00Z", bearbeiter: "Mia Muster", runde_id: null });
    tab.fahrschule_preise = [];
    for (const kl of ["B", "B78", "B197", "CE"]) {
      const zuschlag = kl === "CE" ? 4 : 1; // Lkw ist teurer (erfundene Preise)
      tab.fahrschule_preise.push(preis(1, "grundbetrag", kl, "Grundbetrag", "pauschal", 39000 * zuschlag), preis(2, "fahrstunde", kl, "Übungsfahrstunde", "45min", 5500 * zuschlag),
        preis(3, "sonderfahrt", kl, "Überlandfahrt", "45min", 6500), preis(4, "sonderfahrt", kl, "Autobahnfahrt", "45min", 6500),
        preis(5, "sonderfahrt", kl, "Fahrt bei Dämmerung oder Dunkelheit", "45min", 6500), preis(6, "pruefung_praxis", kl, "Vorstellung zur praktischen Prüfung", "pauschal", 18000 * zuschlag));
    }
  }
  if (!tab.schueler_pakete || !tab.schueler_pakete.length) {
    tab.schueler_pakete = [{ id: "vsp-1", fahrschule_id: FS, schueler_id: "s1", vorlage_id: "p-1", name: "Boost-Paket 1", klasse: "B", posten: [
      { art: "grundbetrag", bezeichnung: "Grundbetrag", anzahl: 1, preis_cent: 39000 }, { art: "fahrstunde", bezeichnung: "Übungsstunden", anzahl: 20, preis_cent: 5500 }], gesamt_cent: 149000,
      verkauft_am: addTage(heute, -60) + "T09:00:00Z", verkauft_von: "bu-1", bearbeiter: "Mia Muster", storniert_am: null, storniert_von: null }];
  }
  if (!tab.zahlungsbelege || !tab.zahlungsbelege.length) {
    const beleg = (n, sid, tage, betrag, zweck, zahlart) => ({ id: "vb-" + n, fahrschule_id: FS, nummer: n, schueler_id: sid, schueler_name: (tab.schueler.find((x) => x.id === sid) || {}).name || "", datum: addTage(heute, -tage), betrag, zweck, zahlart, fahrschule_daten: {}, steuer: null, storno_von: null, erstellt_am: addTage(heute, -tage) + "T10:00:00Z", erstellt_von: "bu-1", bearbeiter: "Mia Muster" });
    tab.zahlungsbelege = [beleg(1, "s1", 60, 500, "Paket", "ueberweisung"), beleg(2, "s1", 20, 400, "Paket", "ec"), beleg(3, "s3", 30, 390, "Grundbetrag", "ueberweisung"), beleg(4, "s4", 10, 450, "Grundbetrag", "ec"), beleg(5, "s6", 40, 100, "Grundbetrag", "bar"), beleg(6, "s8", 495, 100, "Grundbetrag", "ec"), beleg(7, "s9", 25, 100, "Grundbetrag", "ec"), beleg(8, "s11", 15, 100, "Grundbetrag", "ueberweisung"), beleg(9, "s12", 5, 100, "Grundbetrag", "ec")];
    tab.belege_zaehler_fake = [{ fs: FS, letzte: 9 }];
  }
  let fcListe = null;
  Object.defineProperty(tab, "fc_abgaben", { configurable: true, enumerable: true,
    get() { if (!fcListe) fcListe = quittungen(); return fcListe || []; }, set(v) { fcListe = v; } });
  return tab;
}

// Konten-Funktion der Vorführung (und der Tests): ahmt admin-create-account vereinfacht nach, ohne Rechteprüfung.
function vorfuehrKonto(b, F) {
  const profile = (F && F.tabellen && F.tabellen.profiles) || [];
  const ziel = b && b.target_user_id ? profile.find((p) => p.id === b.target_user_id) : null;
  const heute = new Date().toISOString().slice(0, 10);
  if (b && (b.action === "check_delete" || b.action === "delete_account")) {
    if (!ziel) throw new Error("Zugang nicht gefunden");
    const sch = ((F.tabellen.schueler) || []).filter((x) => x.fahrlehrer_id === ziel.id && x.status !== "geloescht" && !x.inaktiv_seit).length; // Archiv zählt nicht (wie der Server)
    const ter = ((F.tabellen.kalender_termine) || []).filter((x) => x.fahrlehrer_id === ziel.id && !x.geloescht && x.art !== "block" && x.datum > heute).length;
    const offen = sch || ter;
    const hinweis = offen ? `${ziel.name || "Dieser Fahrlehrer"} hat noch ${[sch ? sch + " Schüler" : "", ter ? ter + " künftige Termine" : ""].filter(Boolean).join(", ")}. Bitte zuerst einem anderen Fahrlehrer geben (Schüler öffnen und den Fahrlehrer wechseln), dann noch einmal löschen.` : null;
    if (b.action === "check_delete") return { ok: !offen, hinweis };
    if (offen) throw new Error(hinweis);
    Object.assign(ziel, { rolle: "entfernt", aktiv: false, email: "entfernt-" + ziel.id + "@entfernt.invalid", slug: null });
    return { ok: true, geloescht: true };
  }
  if (b && b.action === "update_account") {
    if (!ziel) throw new Error("Zugang nicht gefunden");
    const neu = {};
    if (b.name !== undefined) neu.name = String(b.name).trim();
    if (b.rolle) neu.rolle = b.rolle;
    if (Array.isArray(b.klassen)) neu.klassen = b.klassen.slice().sort();
    if (b.email) { neu.email = b.email; neu.ohne_app = false; }
    Object.assign(ziel, neu);
    return b.email ? { ok: true, geaendert: true, email: b.email, mail_gesendet: true } : { ok: true, geaendert: true };
  }
  return { email: (b && b.email) || "beispiel@example.org", passwort: "Vorfuehrung-1234" };
}
if (typeof module !== "undefined" && module.exports) { module.exports = { bauDaten, vorfuehrZusatz, vorfuehrKonto }; } else
(function () {
  "use strict";
  // Ohne Test-Daten: Vorführung mit erfundener Fahrschule, angemeldet als Fahrschul-Leitung
  if (!window.__FAKE) {
    const h = new Date().toISOString().slice(0, 10);
    const d = bauDaten(h);
    window.__FAKE = { tabellen: vorfuehrZusatz(d.tabellen, h), konten: d.konten, session: { user: { id: "ad-1", email: "leitung@example.org" } }, vorfuehrung: true,
      functions: { "admin-create-account": vorfuehrKonto } };
  }
  const F = window.__FAKE;
  F.log = [];
  F.tabellen = F.tabellen || {};
  F.rpcs = F.rpcs || {};
  F.functions = F.functions || {};
  // Zahlungsaufforderung (Werkstatt 11): ahmt die Funktion zahlungs-mail nach (Prüfungen wie der Server, kein Versand). Steuerbar:
  // F.fehler["zahlungs-mail"] = "zu_viele" (oder anderer Code) → Antwort { fehler: code }; F.fehler["zahlungs-mail"] = "netz" → Funktion nicht erreichbar.
  if (!F.functions["zahlungs-mail"]) F.functions["zahlungs-mail"] = (b) => {
    const f = F.fehler && F.fehler["zahlungs-mail"];
    if (f === "netz") throw new Error("Failed to fetch");
    if (f && f !== "zweite") return { fehler: f };
    const profile = F.tabellen.profiles || [];
    const ich = F.session && profile.find((p) => p.id === F.session.user.id);
    if (!ich) return { fehler: "nicht_angemeldet" };
    if (!["buero", "fahrschule_admin", "super_admin"].includes(ich.rolle)) return { fehler: "keine_berechtigung" };
    const s = (F.tabellen.schueler || []).find((x) => x.id === b.schueler_id && x.fahrschule_id === ich.fahrschule_id);
    if (!s) return { fehler: "kein_schueler" };
    if (!["pruefung", "reaktivierung", "zahlung_offen"].includes(b.art)) return { fehler: "art_unbekannt" };
    if (!Number.isInteger(b.betrag_cent) || b.betrag_cent < 100 || b.betrag_cent > 1000000) return { fehler: "betrag" };
    const w = String(b.wofuer || "").trim();
    if (!w || w.length > 80) return { fehler: "wofuer" };
    const z = (F.tabellen.fahrschule_zahlungsdaten || []).find((x) => x.fahrschule_id === ich.fahrschule_id);
    if (!z || !z.kontoinhaber || !z.iban) return { fehler: "zahlungsdaten_fehlen" };
    if (b.art === "zahlung_offen" && !s.zahlung_gesperrt_seit) return { fehler: "nicht_gesperrt" }; // wie der Server (409): die Sperre ist inzwischen weg
    if (b.art === "reaktivierung" && window.KR && window.KR.reaktInfo) { // W15 S4 wie der Server (20261128_w15_03): gleiche Regel und Warnzeiten wie die Büro-Seite
      const ri = window.KR.reaktInfo(s, window.KR.todayISO());
      if (ri.stufe === "befreit") return { fehler: "reakt_befreit" };
      if (ri.stufe === "entfaellt") return { fehler: "reakt_entfaellt" };
      if (ri.stufe === "ohne_datum") return { fehler: "reakt_ohne_datum" };
      if (ri.stufe === "ok") return { fehler: "reakt_nicht_faellig" };
    }
    if (b.erwarteter_modus !== "test" && b.erwarteter_modus !== "echt") return { fehler: "ungueltige_anfrage" }; // Pflichtfeld seit Commit 963ac7d
    if (b.erwarteter_modus !== z.modus) return { fehler: "modus_geaendert", modus: z.modus }; // wie der Server (409): nichts wird gesendet
    const heute = new Date().toISOString().slice(0, 10);
    const mails = F.tabellen.zahlungs_mails || (F.tabellen.zahlungs_mails = []);
    // W15 S5: gemeinsames Limit mit den Erinnerungs-Mails (mail_limit in der Datenbank); gescheiterte zählen nicht
    const echt = z.modus === "echt", heuteMails = [...mails, ...(F.tabellen.erinnerungs_mails || [])].filter((m) => String(m.angelegt_am || "").slice(0, 10) === heute && m.status !== "fehler");
    if (heuteMails.length >= 100) return { fehler: "zu_viele_schule" };
    if (heuteMails.filter((m) => m.schueler_id === s.id && m.modus === (echt ? "echt" : "test")).length >= 5) return { fehler: "zu_viele" }; // je Schüler, Test und Echt getrennt
    // W14: Empfänger nach der Wahl in der Akte (schueler_eltern), wie der Server; Test: nur die Test-Adresse
    const anS = String(s.email || (s.ausbildung || {}).email || "").trim().toLowerCase();
    const el = (F.tabellen.schueler_eltern || []).find((e) => e.schueler_id === s.id) || {}, anE = String(el.email || "").trim().toLowerCase();
    const wahl = anE ? (["schueler", "eltern", "beide"].includes(el.mail_an) ? el.mail_an : "beide") : "schueler";
    const alle = [];
    if ((wahl === "schueler" || wahl === "beide") && anS) alle.push(anS);
    if ((wahl === "eltern" || wahl === "beide") && anE && !alle.includes(anE)) alle.push(anE);
    const liste = echt ? alle : [z.test_email || "betreiber@example.org"];
    if (echt && !liste.length) return { fehler: "keine_email" };
    if (echt && Array.isArray(b.erwartete_empfaenger) && b.erwartete_empfaenger.map((x) => String(x).toLowerCase()).sort().join(",") !== liste.slice().sort().join(",")) return { fehler: "empfaenger_geaendert" }; // wie der Server (409)
    F.letzteEmpfaenger = liste.slice(); // für Tests: an wen die Mail ginge (je Adresse eine eigene Mail, wie der Server)
    const nichtAn = f === "zweite" && liste.length === 2 ? ["Eltern"] : undefined; // Tests: zweite Mail scheitert
    const jetzt = new Date().toISOString(), id = "zm-" + Math.random().toString(36).slice(2, 10);
    const kurz = liste.map((an) => an.slice(0, 1) + "***@" + (an.split("@")[1] || "")).join(", ");
    mails.push({ id, fahrschule_id: ich.fahrschule_id, schueler_id: s.id, art: b.art, betrag_cent: b.betrag_cent, wofuer: w, modus: echt ? "echt" : "test", empfaenger_kurz: kurz, status: "gesendet", gesendet_von: ich.id, bearbeiter: ich.name, angelegt_am: jetzt, gesendet_am: jetzt });
    return { ok: true, id, modus: echt ? "echt" : "test", gesendet_am: jetzt, empfaenger_kurz: kurz, nicht_an: nichtAn };
  };
  // W15 S5: Erinnerung ohne Zahlung – ahmt die Funktion erinnerungs-mail nach (Frist wie der Server über dieselben Regeln, kein Versand).
  // F.fehler["erinnerungs-mail"] = Code → Antwort { fehler: code }; "netz" → nicht erreichbar. Spur: F.tabellen.erinnerungs_mails.
  if (!F.tabellen.erinnerungs_mails && !(F.fehler && F.fehler.erinnerungs_mails)) F.tabellen.erinnerungs_mails = [];
  if (!F.functions["erinnerungs-mail"]) F.functions["erinnerungs-mail"] = (b) => {
    const f = F.fehler && F.fehler["erinnerungs-mail"];
    if (f === "netz") throw new Error("Failed to fetch");
    if (f) return { fehler: f };
    const ich = F.session && (F.tabellen.profiles || []).find((p) => p.id === F.session.user.id);
    if (!ich) return { fehler: "nicht_angemeldet" };
    if (!["buero", "fahrschule_admin", "super_admin"].includes(ich.rolle)) return { fehler: "keine_berechtigung" };
    const s = (F.tabellen.schueler || []).find((x) => x.id === b.schueler_id && x.fahrschule_id === ich.fahrschule_id);
    if (!s) return { fehler: "kein_schueler" };
    if (!["theorie", "antrag", "behoerde", "umschreiber"].includes(b.art)) return { fehler: "art_unbekannt" };
    if (s.inaktiv_seit) return { fehler: "nicht_aktiv" };
    const KR = window.KR, heute = KR.todayISO();
    const info = b.art === "theorie" ? KR.theorieInfo(s, heute) : b.art === "antrag" ? KR.antragInfo(s, heute) : b.art === "behoerde" ? KR.theorieFristInfo(s, heute) : KR.umschreibInfo(s, heute);
    if (["kein", "eu", "land_pruefen"].includes(info.stufe)) return { fehler: "keine_frist" };
    if (info.stufe === "erledigt") return { fehler: "erledigt" };
    if (info.stufe === "ohne_datum") return { fehler: "ohne_datum" };
    if (info.stufe === "abgelaufen") return { fehler: "abgelaufen" };
    if (info.stufe === "ok" || (info.stufe === "demnaechst" && (b.art === "antrag" || b.art === "umschreiber"))) return { fehler: "nicht_faellig" };
    const z = (F.tabellen.fahrschule_zahlungsdaten || []).find((x) => x.fahrschule_id === ich.fahrschule_id) || {};
    const modus = z.modus === "echt" ? "echt" : "test";
    if (b.erwarteter_modus !== modus) return { fehler: "modus_geaendert", modus };
    const tag = new Date().toISOString().slice(0, 10), mails = F.tabellen.erinnerungs_mails || (F.tabellen.erinnerungs_mails = []);
    const heuteAlle = [...(F.tabellen.zahlungs_mails || []), ...mails].filter((m) => String(m.angelegt_am || "").slice(0, 10) === tag && m.status !== "fehler");
    if (heuteAlle.length >= 100) return { fehler: "zu_viele_schule" };
    if (heuteAlle.filter((m) => m.schueler_id === s.id && m.modus === modus).length >= 5) return { fehler: "zu_viele" }; // gemeinsames Limit mit den Zahlungs-Mails
    const anS = String(s.email || (s.ausbildung || {}).email || "").trim().toLowerCase();
    const el = (F.tabellen.schueler_eltern || []).find((e) => e.schueler_id === s.id) || {}, anE = String(el.email || "").trim().toLowerCase();
    const wahl = anE ? (["schueler", "eltern", "beide"].includes(el.mail_an) ? el.mail_an : "beide") : "schueler";
    const alle = [];
    if ((wahl === "schueler" || wahl === "beide") && anS) alle.push(anS);
    if ((wahl === "eltern" || wahl === "beide") && anE && !alle.includes(anE)) alle.push(anE);
    const liste = modus === "echt" ? alle : [z.test_email || "betreiber@example.org"];
    if (modus === "echt" && !liste.length) return { fehler: "keine_email" };
    if (modus === "echt" && Array.isArray(b.erwartete_empfaenger) && b.erwartete_empfaenger.map((x) => String(x).toLowerCase()).sort().join(",") !== liste.slice().sort().join(",")) return { fehler: "empfaenger_geaendert" };
    F.letzteEmpfaenger = liste.slice();
    const jetzt = new Date().toISOString(), id = "em-" + Math.random().toString(36).slice(2, 10), frist = info.ablauf || info.bis;
    const kurz = liste.map((an) => an.slice(0, 1) + "***@" + (an.split("@")[1] || "")).join(", ");
    mails.push({ id, fahrschule_id: ich.fahrschule_id, schueler_id: s.id, art: b.art, vorlage: b.art === "theorie" && info.grund === "praxis" ? "erinnerung_praxis" : "erinnerung_" + b.art,
      frist_am: frist, modus, empfaenger_kurz: kurz, status: "gesendet", angelegt_am: jetzt, gesendet_am: jetzt });
    return { ok: true, id, modus, gesendet_am: jetzt, empfaenger_kurz: kurz, frist_am: frist };
  };
  // PIN-Funktionen wie in der Datenbank (vereinfacht). Der Schlüssel kommt hier aus dem Tab-Speicher statt aus der Kopfzeile.
  F.sitzungen = F.sitzungen || {};
  const zuEinfach = (p) => {
    if (!/^[0-9]{4}$/.test(p)) return true;
    const d = p.split("").map(Number);
    if (d.every((x) => x === d[0])) return true;
    let auf = true, ab = true;
    for (let i = 0; i < 3; i++) { if (d[i + 1] !== (d[i] + 1) % 10) auf = false; if (d[i + 1] !== (d[i] + 9) % 10) ab = false; }
    return auf || ab || (d[0] === d[2] && d[1] === d[3]) || (d[0] === d[1] && d[2] === d[3]);
  };
  const personen = () => tabelle("buero_personen");
  const meineSitzung = () => {
    let t = null;
    try { t = sessionStorage.getItem("buero-abmelden") || (JSON.parse(sessionStorage.getItem("buero-sitzung") || "null") || {}).token; } catch (e) { /* keine */ }
    return t && F.sitzungen[t] ? Object.assign({ token: t }, F.sitzungen[t]) : null;
  };
  const meinProfil = () => (F.tabellen.profiles || []).find((p) => F.session && p.id === F.session.user.id) || {};
  const darfVerwalten = () => { const r = meinProfil().rolle; if (r === "super_admin" || r === "fahrschule_admin") return true; const s = meineSitzung(); const p = s && personen().find((x) => x.id === s.person); return !!(p && p.darf_verwalten); };
  // Wie schueler_paket_verkaufen / schueler_paket_aktivieren (Migration 20261124_paket_01): Rolle prüfen, altes Paket stornieren,
  // neues als feste Kopie (Gesamt rechnet der Server), schueler.paket_id = Vorlage. Fehler werden wie in der Datenbank geworfen.
  const paketRolle = () => { const r = meinProfil().rolle; if (!["buero", "fahrschule_admin", "super_admin"].includes(r)) throw new Error("Pakete verkauft nur das Büro oder die Leitung."); };
  const paketBearbeiter = () => { const si = meineSitzung(); const p = si && personen().find((x) => x.id === si.person); return p ? p.name : null; };
  const R = {
    schueler_paket_verkaufen: ({ p_schueler, p_vorlage, p_name, p_klasse, p_posten }) => {
      paketRolle();
      if (!Array.isArray(p_posten) || !p_posten.length) throw new Error("Das Paket hat noch keine Posten.");
      const s = tabelle("schueler").find((x) => x.id === p_schueler);
      if (!s) throw new Error("Schüler nicht gefunden");
      if (p_vorlage && tabelle("fahrschule_pakete").some((v) => v.id === p_vorlage && v.aktiv === false)) throw new Error("Diese Vorlage ist archiviert.");
      for (const e of p_posten) if (!Number.isInteger(e.preis_cent) || !Number.isInteger(e.anzahl) || e.anzahl < 1) throw new Error('new row for relation "schueler_pakete" violates check constraint "schueler_pakete_posten_check"');
      const jetzt = new Date().toISOString();
      tabelle("schueler_pakete").filter((x) => x.schueler_id === p_schueler && !x.storniert_am).forEach((x) => { x.storniert_am = jetzt; });
      const zeile = { id: "sp-" + Math.random().toString(36).slice(2, 10), fahrschule_id: s.fahrschule_id, schueler_id: p_schueler, vorlage_id: p_vorlage || null,
        name: String(p_name || "").trim(), klasse: p_klasse || null, posten: JSON.parse(JSON.stringify(p_posten)),
        gesamt_cent: p_posten.reduce((a, e) => a + e.anzahl * e.preis_cent, 0), verkauft_am: jetzt, verkauft_von: F.session && F.session.user.id, bearbeiter: paketBearbeiter(), storniert_am: null, storniert_von: null };
      tabelle("schueler_pakete").push(zeile);
      s.paket_id = p_vorlage || null;
      return JSON.parse(JSON.stringify(zeile));
    },
    schueler_paket_aktivieren: ({ p_schueler, p_paket }) => {
      paketRolle();
      let v = null;
      if (p_paket) { const z = tabelle("schueler_pakete").find((x) => x.id === p_paket && x.schueler_id === p_schueler); if (!z) throw new Error("Paket nicht gefunden"); v = z.vorlage_id; }
      const jetzt = new Date().toISOString();
      tabelle("schueler_pakete").filter((x) => x.schueler_id === p_schueler && !x.storniert_am && x.id !== p_paket).forEach((x) => { x.storniert_am = jetzt; });
      if (p_paket) tabelle("schueler_pakete").filter((x) => x.id === p_paket).forEach((x) => { x.storniert_am = null; });
      const s = tabelle("schueler").find((x) => x.id === p_schueler); if (s) s.paket_id = v;
      return null;
    },
    // W15: wie reakt_regel in der Datenbank (gleiche Rechnung, scripts/reakt-sql-test.mjs vergleicht beide). F.reaktRegelFehlt = true: alte Datenbank
    reakt_regel: ({ p_fs }) => {
      if (F.reaktRegelFehlt) throw new Error("rpc fehlt: reakt_regel");
      // W15 S3: Monate wie reakt_monate in der Datenbank (20261127_w15_02): Einstellung fristen.reaktivierung.monate, 1–60, sonst 12
      const ein = (F.tabellen.fahrschule_einstellungen || []).find((x) => x.fahrschule_id === p_fs && x.schluessel === "fristen.reaktivierung");
      const monate = ein && window.KR.fristZahl ? window.KR.fristZahl(ein.wert && ein.wert.monate, 12, 1, 60) : (F.reaktMonate || 12);
      return window.KR.reaktRegelAusPreisen(tabelle("fahrschule_preise").filter((x) => x.fahrschule_id === p_fs), monate);
    },
    // W45c: wie fahrschule_konfig_setzen (20261212_w45c_04): nur die übergebenen Schlüssel einfügen. F.konfigRpcFehlt = true: alte Datenbank
    fahrschule_konfig_setzen: ({ p_fahrschule, p_werte }) => {
      if (F.konfigRpcFehlt) throw new Error("Could not find the function public.fahrschule_konfig_setzen in the schema cache");
      if (F.fehler && F.fehler.fahrschulen) throw new Error(F.fehler.fahrschulen);
      const f = tabelle("fahrschulen").find((x) => x.id === p_fahrschule);
      if (!f) return null;
      f.konfiguration = Object.assign({}, f.konfiguration || {}, p_werte || {});
      return JSON.parse(JSON.stringify(f.konfiguration));
    },
    // W19 Teil 3: wie punkte_kontostand und punkte_verschenken (20261202_w19_03_punkte.sql)
    punkte_kontostand: ({ p_fahrschule, p_schueler }) => punkteStand(p_fahrschule, p_schueler),
    punkte_verschenken: ({ p_fahrschule, p_von, p_an, p_punkte, p_grund }) => {
      if (!p_von || !p_an || p_von === p_an) throw new Error("Bitte zwei verschiedene Schüler wählen");
      if (!(Number(p_punkte) > 0)) throw new Error("Punkte müssen größer als 0 sein");
      if (!String(p_grund || "").trim()) throw new Error("Bitte einen Grund eintragen");
      const alt = tabelle("schueler_punkte").length;
      const f1 = punkteStempel([{ fahrschule_id: p_fahrschule, schueler_id: p_von, art: "verschenkt_ab", punkte: p_punkte, grund: p_grund, gegen_schueler_id: p_an }]);
      if (f1) throw new Error(f1);
      const f2 = punkteStempel([{ fahrschule_id: p_fahrschule, schueler_id: p_an, art: "verschenkt_an", punkte: p_punkte, grund: p_grund, gegen_schueler_id: p_von }]);
      if (f2) { F.tabellen.schueler_punkte.length = alt; throw new Error(f2); }
      return null;
    },
    buero_pin_anmelden: ({ p_person, p_pin, p_erste }) => {
      const p = personen().find((x) => x.id === p_person && x.aktiv !== false);
      if (!p) return { fehler: "unbekannt" };
      if (p.gesperrt_bis && new Date(p.gesperrt_bis) > new Date()) return { fehler: "gesperrt", bis: p.gesperrt_bis };
      if (!/^[0-9]{4}$/.test(p_pin || "")) return { fehler: "format" };
      let erst = false;
      if (!p._pin) {
        if (!p_erste) return { fehler: "keine_pin" };
        if (!p.pin_frei_bis || new Date(p.pin_frei_bis) < new Date()) return { fehler: "nicht_freigegeben" };
        if (zuEinfach(p_pin)) return { fehler: "zu_einfach" };
        p._pin = p_pin; p.hat_pin = true; p.pin_frei_bis = null; erst = true;
      } else if (p_erste) return { fehler: "hat_pin" };
      else if (p._pin !== p_pin) {
        p.fehlversuche = (p.fehlversuche || 0) + 1;
        if (p.fehlversuche >= 5) { p.fehlversuche = 0; p.gesperrt_bis = new Date(Date.now() + 15 * 60000).toISOString(); return { fehler: "gesperrt", bis: p.gesperrt_bis }; }
        return { fehler: "falsch", rest: 5 - p.fehlversuche };
      }
      p.fehlversuche = 0;
      const token = "tok-" + p.id + "-" + Math.random().toString(36).slice(2, 8);
      // wie buero_neue_sitzung (W20): höchstens 5 Sitzungen je Person, die älteste endet
      const meine = Object.keys(F.sitzungen).filter((t) => F.sitzungen[t].person === p.id);
      while (meine.length >= 5) delete F.sitzungen[meine.shift()];
      F.sitzungen[token] = { person: p.id, nurPin: !!p.pin_neu_noetig };
      return { token, id: p.id, name: p.name, pin_neu_noetig: !!p.pin_neu_noetig, darf_verwalten: !!p.darf_verwalten, erste_pin: erst };
    },
    buero_sitzung_pruefen: () => { const s = meineSitzung(); const p = s && personen().find((x) => x.id === s.person && x.aktiv !== false); return p ? { gueltig: true, id: p.id, name: p.name, pin_neu_noetig: s.nurPin, darf_verwalten: p.darf_verwalten } : { gueltig: false }; },
    buero_sitzung_beenden: () => { const s = meineSitzung(); if (s) delete F.sitzungen[s.token]; return { ok: true }; },
    buero_pin_aendern: ({ p_neu }) => {
      const s = meineSitzung(); if (!s) return { fehler: "keine_sitzung" };
      if (zuEinfach(p_neu || "")) return { fehler: "zu_einfach" };
      const p = personen().find((x) => x.id === s.person);
      if (p._pin === p_neu) return { fehler: "gleich" };
      p._pin = p_neu; p.hat_pin = true; p.pin_neu_noetig = false; F.sitzungen[s.token].nurPin = false;
      for (const t of Object.keys(F.sitzungen)) if (F.sitzungen[t].person === p.id && t !== s.token) delete F.sitzungen[t];   // W20: andere PCs abmelden
      return { ok: true };
    },
    buero_person_speichern: ({ p_id, p_fahrschule, p_name, p_telefon, p_darf_verwalten, p_aktiv }) => {
      if (!darfVerwalten()) return { fehler: "keine_berechtigung" };
      const name = String(p_name || "").trim(); if (!name || name.length > 30) return { fehler: "name" };
      if (p_aktiv !== false && personen().some((x) => x.aktiv !== false && x.id !== p_id && x.name.toLowerCase() === name.toLowerCase())) return { fehler: "doppelt" };
      const chef = ["super_admin", "fahrschule_admin"].includes(meinProfil().rolle);
      if (!p_id) { const n = { id: "bp-" + Math.random().toString(36).slice(2, 8), fahrschule_id: p_fahrschule, name, telefon: p_telefon || null, hat_pin: false, _pin: null, darf_verwalten: chef && !!p_darf_verwalten, aktiv: true, gesperrt_bis: null, fehlversuche: 0 }; personen().push(n); return { ok: true, id: n.id }; }
      const p = personen().find((x) => x.id === p_id); if (!p) return { fehler: "unbekannt" };
      Object.assign(p, { name, telefon: p_telefon || null, aktiv: p_aktiv !== false });
      if (chef && p_darf_verwalten != null) p.darf_verwalten = !!p_darf_verwalten;
      return { ok: true, id: p.id };
    },
    buero_fahrlehrer_akte: ({ p_id, p_daten }) => {
      if (!darfVerwalten()) return { fehler: "keine_berechtigung" };
      const p = (F.tabellen.profiles || []).find((x) => x.id === p_id); if (!p) return { fehler: "unbekannt" };
      const fl = (p_daten.fahrlehrerlaubnis || []).filter((k) => ["A", "BE", "CE", "DE"].includes(k)).sort();
      // wie in der Datenbank: ohne Fahrlehrerlaubnis bleiben die bisherigen Klassen (Altbestand)
      const kl = fl.length ? [...new Set(fl.flatMap((k) => ({ BE: ["B", "BE"], A: ["A"], CE: ["C1", "C1E", "C", "CE"], DE: ["D1", "D1E", "D", "DE"] })[k]))].sort() : (p.klassen || []);
      Object.assign(p, p_daten, { fahrlehrerlaubnis: fl, klassen: kl }); return { ok: true, klassen: kl };
    },
    buero_fahrlehrer_klassen: ({ p_id, p_klassen }) => {
      if (!darfVerwalten()) return { fehler: "keine_berechtigung" }; // wie in der Datenbank: nur mit Verwalten-Recht
      const p = (F.tabellen.profiles || []).find((x) => x.id === p_id); if (!p) return { fehler: "unbekannt" };
      p.klassen = [...new Set(p_klassen || [])].sort(); return { ok: true };
    },
    buero_pin_zuruecksetzen: ({ p_person }) => {
      if (!darfVerwalten()) return { fehler: "keine_berechtigung" };
      const p = personen().find((x) => x.id === p_person); if (!p) return { fehler: "unbekannt" };
      Object.assign(p, { _pin: null, hat_pin: false, pin_neu_noetig: false, fehlversuche: 0, gesperrt_bis: null, pin_frei_bis: new Date(Date.now() + 24 * 3600000).toISOString() });
      for (const [t, s] of Object.entries(F.sitzungen)) if (s.person === p.id) delete F.sitzungen[t];
      return { ok: true, name: p.name };
    },
  };
  // W21: Belegung (frei/belegt; Schüler nur eigene, Büro alle) und Tauschen
  R.pruefungstage_belegung = ({ p_von, p_bis, p_fahrschule }) => {
    const uid = (F.session && F.session.user && F.session.user.id) || null;
    const me = (F.tabellen.profiles || []).find((x) => x.id === uid); if (!me) return [];
    const alle = ["buero", "fahrschule_admin", "super_admin"].includes(me.rolle);
    const fs = p_fahrschule && me.rolle === "super_admin" ? p_fahrschule : me.fahrschule_id;
    return (F.tabellen.pruefungstage || []).filter((t) => t.fahrschule_id === fs && !t.geloescht && t.datum >= p_von && t.datum <= p_bis)
      .sort((a, b) => (a.datum + a.start).localeCompare(b.datum + b.start))
      .map((t) => Object.assign({}, t, { start: String(t.start || "08:00").slice(0, 5), belegt: (F.tabellen.pruefungstermine || []).filter((q) => q.pruefungstag_id === t.id && q.status !== "abgesagt")
        .sort((a, b) => a.fenster - b.fenster).map((q) => { const sicht = alle || q.fahrlehrer_id === uid;
          return { fenster: q.fenster, anzahl: q.fenster_anzahl || 1, status: q.status, eigen: q.fahrlehrer_id === uid, id: sicht ? q.id : null, schueler_id: sicht ? q.schueler_id : null, fahrlehrer_id: sicht ? q.fahrlehrer_id : null }; }) }));
  };
  R.pruefung_tauschen = ({ a, b }) => {
    const T = F.tabellen.pruefungstermine || [], pa = T.find((x) => x.id === a), pb = T.find((x) => x.id === b);
    if (!pa || !pb) throw new Error("W21:nicht_gefunden");
    if (!pa.pruefungstag_id || !pb.pruefungstag_id) throw new Error("W21:nur_fenster");
    const uid = (F.session && F.session.user && F.session.user.id) || null, me = (F.tabellen.profiles || []).find((x) => x.id === uid);
    if (me && me.rolle === "fahrlehrer" && (pa.fahrlehrer_id !== uid || pb.fahrlehrer_id !== uid)) throw new Error("W21:nicht_gefunden");
    const sa = JSON.parse(JSON.stringify(pa)), sb = JSON.parse(JSON.stringify(pb));
    const schritt = (ziel, werte) => { const n = Object.assign(JSON.parse(JSON.stringify(ziel)), werte); const f = w21Pruefe(n, JSON.parse(JSON.stringify(ziel))); if (f) throw new Error(f); Object.assign(ziel, n); };
    try { schritt(pa, { pruefungstag_id: null, fenster: null }); schritt(pb, { pruefungstag_id: sa.pruefungstag_id, fenster: sa.fenster }); schritt(pa, { pruefungstag_id: sb.pruefungstag_id, fenster: sb.fenster }); }
    catch (e) { Object.assign(pa, sa); Object.assign(pb, sb); if (/W21:fenster_(belegt|ungueltig)/.test(e.message)) throw new Error("W21:tausch_passt_nicht"); throw e; }
    return null;
  };
  // Preisrunde (R4_b): wie der Server, alles oder nichts
  R.preisrunde_speichern = ({ p_fahrschule, p_ab, p_stand, p_anzahl, p_preise, p_pakete }) => {
    const T = F.tabellen, runde = "runde-" + (++F.zaehler || (F.zaehler = 1)) + "-" + Date.now(), am = new Date().toISOString(), uid = (F.session && F.session.user && F.session.user.id) || null;
    const morgen = new Date(Date.now() + 86400000).toLocaleDateString("sv-SE");
    if (!p_ab || p_ab < morgen) throw new Error("Eine Preisrunde gilt frühestens ab morgen.");
    if ((T.fahrschule_preise || []).some((r) => r.fahrschule_id === p_fahrschule && (!p_stand || String(r.angelegt_am) > p_stand)) || (T.fahrschule_preise || []).filter((r) => r.fahrschule_id === p_fahrschule).length !== p_anzahl) throw new Error("Die Preisliste wurde inzwischen geändert. Bitte die Seite neu laden und noch einmal rechnen.");
    const pakete = (p_pakete || []).map((pk) => { const v = (T.fahrschule_pakete || []).find((x) => x.id === pk.id); if (!v || (v.aktualisiert_am || null) !== (pk.stand || null)) throw new Error("Das Paket wurde inzwischen geändert. Bitte die Seite neu laden und noch einmal rechnen."); return [v, pk]; });
    T.fahrschule_preise = (T.fahrschule_preise || []).concat((p_preise || []).map((r, i) => Object.assign({}, r, { id: runde + "-" + i, fahrschule_id: p_fahrschule, gueltig_ab: p_ab, runde_id: runde, angelegt_von: uid, angelegt_am: am, bearbeiter: null })));
    for (const [v, pk] of pakete) { for (const p of pk.posten) v.posten[p.i].preis_ab = (v.posten[p.i].preis_ab || []).concat({ ab: p_ab, cent: p.cent, runde }); v.aktualisiert_am = am; }
    return runde;
  };
  R.preisrunde_zurueck = ({ p_runde }) => {
    const T = F.tabellen, heute = new Date().toLocaleDateString("sv-SE"), weg = (T.fahrschule_preise || []).filter((r) => r.runde_id === p_runde);
    if (weg.some((r) => r.gueltig_ab <= heute)) throw new Error("Diese Preise gelten schon.");
    let n = weg.length;
    T.fahrschule_preise = (T.fahrschule_preise || []).filter((r) => r.runde_id !== p_runde);
    for (const v of T.fahrschule_pakete || []) for (const p of v.posten || []) if (p.preis_ab) { const rest = p.preis_ab.filter((x) => x.runde !== p_runde); n += p.preis_ab.length - rest.length; p.preis_ab = rest; }
    return n;
  };
  // Ausbildungsvertrag (R4_c): wie der Server. Das PDF baut nur der Server; in der Vorführung kommt eine Probeseite
  const avVertrag = (id) => { const v = tabelle("ausbildungsvertraege").find((x) => x.id === id); if (!v) throw new Error("Verträge macht nur das Büro oder die Leitung."); return v; };
  const avDaten = (s) => { const t = tabelle("schueler_vertragsdaten"); let d = t.find((x) => x.schueler_id === s.id); if (!d) t.push(d = { schueler_id: s.id, fahrschule_id: s.fahrschule_id, vorname: "", nachname: "", geburtsdatum: null, geburtsort: "", eltern: [], bf17: false, reakt_cent: null, reakt_am: null, reakt_mit: "", grund_cent: null }); return d; };
  // wie vertrag_neu: Datum prüfen, laufende Unterschrift nie still ersetzen, gedruckten Entwurf ersetzen
  const avPlatz = (sid, inhalt) => {
    if (inhalt.datum > KR.addDaysISO(KR.todayISO(), 31)) throw new Error("Das Vertragsdatum liegt zu weit in der Zukunft.");
    const t = tabelle("ausbildungsvertraege"); if (t.some((v) => v.schueler_id === sid && v.status === "offen")) throw new Error("Für diesen Schüler läuft schon eine Unterschrift am Handy. Bitte im Reiter „Vertrag“ nachsehen und sie dort zuerst abbrechen.");
    t.forEach((v) => { if (v.schueler_id === sid && v.status === "gedruckt") v.status = "ersetzt"; }); return t;
  };
  const AV_ARCHIV = "Der Schüler ist im Archiv. Bitte zuerst in der Akte wieder auf „Aktiv“ stellen.";
  R.vertrag_anlegen = ({ p_schueler, p_fassung, p_inhalt }) => {
    paketRolle(); const s = tabelle("schueler").find((x) => x.id === p_schueler); if (!s) throw new Error("Verträge macht nur das Büro oder die Leitung.");
    const t = avPlatz(p_schueler, p_inhalt);
    const id = "00000000-0000-4000-8000-" + String(t.length + 1).padStart(12, "0");
    t.push({ id, fahrschule_id: s.fahrschule_id, schueler_id: p_schueler, status: "gedruckt", weg: "papier", fassung: p_fassung, vertrag_am: p_inhalt.datum, inhalt: kopie(p_inhalt), unterschrieben_am: null, vorher: (({ reakt_cent, reakt_am, reakt_mit }) => ({ reakt_cent, reakt_am, reakt_mit }))(avDaten(s)), bearbeiter: paketBearbeiter(), erstellt_am: new Date().toISOString() });
    return id;
  };
  R.vertrag_unterschrieben = ({ p_vertrag, p_am, p_akte_datum }) => {
    const v = avVertrag(p_vertrag), s = tabelle("schueler").find((x) => x.id === v.schueler_id), c = v.inhalt.regeln.reaktivierung_cent;
    if (v.status !== "gedruckt") throw new Error(`Dieser Vertrag ist schon ${v.status === "ersetzt" ? "durch einen neuen ersetzt" : v.status === "offen" ? "als Link unterwegs" : "als unterschrieben eingetragen"}.`);
    if (s.vertrag_am && s.vertrag_am !== v.vertrag_am && !["ersetzen", "behalten"].includes(p_akte_datum)) return { ok: false, grund: "anderes_datum", akte: s.vertrag_am, vertrag: v.vertrag_am };
    const d = avDaten(s), a0 = v.vorher, spaeter = d.reakt_cent != null && d.reakt_mit !== "Ausbildungsvertrag" && !!a0 && (a0.reakt_cent !== d.reakt_cent || a0.reakt_am !== d.reakt_am || a0.reakt_mit !== d.reakt_mit);
    Object.assign(v, { status: "unterschrieben", unterschrieben_am: p_am, vorher: { vertrag_am: s.vertrag_am || null, reakt_cent: d.reakt_cent, reakt_am: d.reakt_am, reakt_mit: d.reakt_mit, grund_cent: d.grund_cent, druck: a0 } });
    if (!s.vertrag_am || p_akte_datum === "ersetzen") s.vertrag_am = v.vertrag_am;
    if (Number.isInteger(c) && !spaeter) Object.assign(d, { reakt_cent: c, reakt_am: v.vertrag_am, reakt_mit: "Ausbildungsvertrag" });
    d.grund_cent = Number.isInteger(v.inhalt.grund_cent) ? v.inhalt.grund_cent : null;
    return { ok: true, absprache_bleibt: spaeter && d.reakt_cent !== c ? d.reakt_cent : null };
  };
  R.vertrag_unterschrift_zurueck = ({ p_vertrag }) => {
    const v = avVertrag(p_vertrag), s = tabelle("schueler").find((x) => x.id === v.schueler_id), a = v.vorher || {}, d = avDaten(s);
    if (v.status !== "unterschrieben" || (v.weg || "papier") !== "papier") throw new Error("Das geht nur bei einem Papiervertrag, der als unterschrieben eingetragen ist.");
    if (tabelle("ausbildungsvertraege").some((y) => y.schueler_id === v.schueler_id && y.id !== v.id && (["gedruckt", "offen"].includes(y.status) || (y.status === "unterschrieben" && y.erstellt_am > v.erstellt_am)))) throw new Error("Es gibt schon einen neueren Vertrag.");
    if (s.vertrag_am === v.vertrag_am) s.vertrag_am = a.vertrag_am || null;
    if (d.reakt_mit === "Ausbildungsvertrag" && d.reakt_am === v.vertrag_am) Object.assign(d, { reakt_cent: a.reakt_cent == null ? null : a.reakt_cent, reakt_am: a.reakt_am || null, reakt_mit: a.reakt_mit || "" });
    d.grund_cent = a.grund_cent == null ? null : a.grund_cent;
    Object.assign(v, { status: "gedruckt", unterschrieben_am: null, vorher: a.druck || null }); return true;
  };
  // Unterschrift am Handy (R4_c_02): wie die Datenbank-Funktionen (Büro). Unterschreiben selbst macht der Server über vertrag.html.
  const avToken = () => Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  const avBis = (weg) => weg === "online" ? new Date(Date.now() + 14 * 864e5).toISOString() : new Date(new Date().setHours(23, 59, 59, 0)).toISOString(); // in der Fahrschule nur heute
  R.vertrag_digital_starten = ({ p_schueler, p_fassung, p_inhalt, p_weg, p_name, p_unterschrift, p_akte_datum }) => {
    paketRolle(); const s = tabelle("schueler").find((x) => x.id === p_schueler); if (!s) throw new Error("Verträge macht nur das Büro oder die Leitung.");
    if (s.inaktiv_seit) throw new Error(AV_ARCHIV);
    if (!["vor_ort", "online"].includes(p_weg) || p_inhalt.weg !== p_weg) throw new Error("Bitte wählen, wo unterschrieben wird.");
    if (String(p_name || "").trim().length < 2) throw new Error("Bitte den Namen für die Fahrschule eintragen.");
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p_unterschrift || "")) throw new Error("Bitte für die Fahrschule unterschreiben.");
    const geb = p_inhalt.schueler.geburtsdatum, heute = KR.todayISO(), jung = geb > `${+heute.slice(0, 4) - 18}${heute.slice(4)}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(geb || "")) throw new Error("Der Vertrag ist nicht vollständig.");
    if (jung && (!p_inhalt.minderjaehrig || !(p_inhalt.eltern || []).length)) throw new Error("Der Schüler ist noch nicht 18. Bitte die Eltern eintragen.");
    if (!jung && p_inhalt.minderjaehrig) throw new Error("Der Schüler ist inzwischen 18. Bitte das Fenster schließen und den Vertrag neu machen.");
    if (s.vertrag_am && s.vertrag_am !== p_inhalt.datum && !["ersetzen", "behalten"].includes(p_akte_datum)) return { ok: false, grund: "anderes_datum", akte: s.vertrag_am, vertrag: p_inhalt.datum };
    const t = avPlatz(p_schueler, p_inhalt);
    const id = "00000000-0000-4000-8000-" + String(t.length + 1).padStart(12, "0"), u = tabelle("vertrag_unterschriften"), links = [];
    t.push({ id, fahrschule_id: s.fahrschule_id, schueler_id: p_schueler, status: "offen", weg: p_weg, fassung: p_fassung, vertrag_am: p_inhalt.datum, inhalt: kopie(p_inhalt), akte_datum: p_akte_datum === "fragen" ? null : p_akte_datum, unterschrieben_am: null, vorher: null, dokument_id: null, kopie_an: null, kopie_am: null, widerrufen_am: null, widerruf_name: null, widerruf_email: null, widerruf_bestaetigt_am: null, bearbeiter: paketBearbeiter(), erstellt_am: new Date().toISOString() });
    const zeile = (rolle, nr, name, link) => { const z = { id: id.slice(0, 24) + String(u.length + 1).padStart(12, "9"), vertrag_id: id, fahrschule_id: s.fahrschule_id, rolle, nr, name, gueltig_bis: link ? avBis(p_weg) : null, am: link ? null : new Date().toISOString() }; u.push(z); if (link) links.push({ rolle, nr, name, token: avToken(), bis: z.gueltig_bis }); };
    zeile("fahrschule", 1, String(p_name).trim(), false);
    zeile("schueler", 1, `${p_inhalt.schueler.vorname} ${p_inhalt.schueler.nachname}`.trim(), true);
    if (p_inhalt.minderjaehrig) p_inhalt.eltern.forEach((n, i) => zeile("eltern", i + 1, n, true));
    return { ok: true, vertrag: id, links };
  };
  R.vertrag_link_neu = ({ p_unterschrift }) => {
    paketRolle(); const u = tabelle("vertrag_unterschriften").find((x) => x.id === p_unterschrift);
    if (!u || u.am || u.rolle === "fahrschule" || avVertrag(u.vertrag_id).status !== "offen") throw new Error("Hier wartet keine Unterschrift mehr.");
    if ((tabelle("schueler").find((x) => x.id === avVertrag(u.vertrag_id).schueler_id) || {}).inaktiv_seit) throw new Error(AV_ARCHIV);
    u.gueltig_bis = avBis(avVertrag(u.vertrag_id).weg); return { rolle: u.rolle, nr: u.nr, name: u.name, token: avToken(), bis: u.gueltig_bis };
  };
  R.vertrag_abbrechen = ({ p_vertrag }) => {
    paketRolle(); const v = avVertrag(p_vertrag); if (v.status !== "offen") throw new Error("Dieser Vertrag wartet nicht mehr auf Unterschriften.");
    v.status = "ersetzt"; return true;
  };
  if (!F.functions["public-anmeldung"] && F.vorfuehrung) F.functions["public-anmeldung"] = (b) => {
    if (b.action === "av_ablegen") { const v = avVertrag(b.vertrag_id); Object.assign(v, { dokument_id: v.dokument_id || "vorfuehrung", kopie_an: v.kopie_an == null ? (v.inhalt.schueler.email || "") : v.kopie_an, kopie_am: v.kopie_am || new Date().toISOString(), widerruf_bestaetigt_am: v.widerrufen_am ? new Date().toISOString() : null }); return { ok: true, dokument_id: v.dokument_id, mail: "gesendet" }; }
    if (b.action !== "av_pdf") return { error: "Unbekannte Aktion" };
    const text = "BT /F1 20 Tf 60 760 Td (Vorf\\374hrung) Tj /F1 12 Tf 0 -30 Td (Hier steht sp\\344ter der fertige Ausbildungsvertrag.) Tj ET", teile = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>",
      "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>", `<</Length ${text.length}>>stream\n${text}\nendstream`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>"];
    let pdf = "%PDF-1.4\n"; const ab = []; teile.forEach((t, i) => { ab.push(pdf.length); pdf += `${i + 1} 0 obj${t}endobj\n`; });
    const x = pdf.length; pdf += `xref\n0 6\n0000000000 65535 f \n${ab.map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("")}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
    return { ok: true, fassung: "vorfuehrung", dateiname: "Ausbildungsvertrag Vorführung.pdf", pdf_base64: btoa(pdf) };
  };
  for (const [k, f] of Object.entries(R)) if (!F.rpcs[k]) F.rpcs[k] = f;
  window.__FAKE = F;

  function kopie(x) { return JSON.parse(JSON.stringify(x)); }
  function tabelle(name) { if (!F.tabellen[name]) F.tabellen[name] = []; return F.tabellen[name]; }

  // S1: Spalte storniert_am und der Auslöser trg_termin_zy_papierkorb (supabase/migrations/20261225_s1_01_storniert.sql), vereinfacht.
  // Datenbank ohne die Spalte (Tests: F.spaltenFehlen): wie vorher
  const stornoSpalte = () => !((F.spaltenFehlen || {}).kalender_termine || []).includes("storniert_am");
  if (stornoSpalte()) tabelle("kalender_termine").forEach((t) => { if (!("storniert_am" in t)) t.storniert_am = null; });
  function terminPapierkorb(alt, r) {
    if (!stornoSpalte()) return;
    if (!r.geloescht) { if (alt.geloescht) { r.geloescht_am = r.storniert_am = null; if (r.payload) delete r.payload.storno; } return; }
    if (alt.geloescht) { r.geloescht_am = alt.geloescht_am; if (alt.storniert_am) Object.assign(r, kopie(alt), { aktualisiert_am: r.aktualisiert_am }); return; }
    const st = (r.payload || {}).storno, frage = KR.loeschFrage ? KR.loeschFrage(r) : "";
    r.geloescht_am = new Date().toISOString();
    r.storniert_am = frage === "unterschrieben" || (frage && !(st && st.stattgefunden === false)) ? r.geloescht_am : null;
    if (r.storniert_am && !st) r.payload = Object.assign({}, r.payload, { storno: { am: r.geloescht_am, grund: "ohne Grund", automatisch: true } });
  }
  function terminWeg(ids, darf, grund) { // endgültig löschen, mit Spur ohne Schülerdaten
    const weg = tabelle("kalender_termine").filter((t) => ids.includes(t.id) && t.geloescht && !t.admin_entfernt_am && darf(t)), si = meineSitzung(), per = si && personen().find((x) => x.id === si.person);
    F.tabellen.kalender_termine = tabelle("kalender_termine").filter((t) => !weg.includes(t));
    weg.forEach((t) => tabelle("aenderungsprotokoll").push({ id: tabelle("aenderungsprotokoll").length + 1, fahrschule_id: t.fahrschule_id, tabelle: "kalender_termine", datensatz_id: t.id, feld: "endgueltig_geloescht", alt: `${t.datum} ${t.von || ""}–${t.bis || ""}`, neu: t.art, geaendert_von: (F.session && F.session.user && F.session.user.id) || null, geaendert_am: new Date().toISOString(), bearbeiter: per ? per.name : null, grund }));
    return weg.map((t) => t.id);
  }
  const TERMIN_RPC = {
    papierkorb_leeren: () => 0,
    termine_endgueltig_loeschen: ({ p_ids }) => terminWeg(p_ids, (t) => !t.storniert_am, "Von Hand endgültig gelöscht"),
    stornierte_endgueltig_loeschen: ({ p_ids, p_grund }) => {
      if (!(KR.STORNO_WEG_GRUENDE || []).includes(p_grund)) throw new Error("Bitte einen Grund auswählen");
      if (!["fahrschule_admin", "super_admin"].includes(meinProfil().rolle)) throw new Error("Das darf nur die Leitung");
      return terminWeg(p_ids, (t) => !!t.storniert_am, "Vor Ablauf gelöscht: " + p_grund);
    },
  };
  for (const [k, f] of Object.entries(TERMIN_RPC)) if (!F.rpcs[k]) F.rpcs[k] = f;

  // Wie der Trigger trg_termin_zz_nachweis_spur (supabase/migrations/20261121_nachweis_01_termin_spur.sql)
  function terminSpur(alt, r) {
    const p = r.payload || {}; const grund = p.korrekturGrund || null; delete p.korrekturGrund;
    const si = meineSitzung(); const per = si && personen().find((x) => x.id === si.person);
    const zeile = (feld, a, n) => tabelle("aenderungsprotokoll").push({ id: tabelle("aenderungsprotokoll").length + 1, fahrschule_id: r.fahrschule_id, tabelle: "kalender_termine", datensatz_id: r.id, feld, alt: a, neu: n, geaendert_von: (F.session && F.session.user && F.session.user.id) || null, geaendert_am: new Date().toISOString(), bearbeiter: per ? per.name : null, grund });
    if (!alt) { zeile("angelegt", null, `${r.datum} ${r.von || ""}–${r.bis || ""}`); return; }
    const ap = alt.payload || {};
    if (ap.signed && ["datum", "von", "bis", "art", "schueler_id"].some((k) => alt[k] !== r[k])) {
      Object.assign(p, { signed: false, signatureSnap: null, signaturUngueltig: { am: new Date().toISOString(), alt: { datum: alt.datum, von: alt.von, bis: alt.bis, art: alt.art }, signedAt: ap.signedAt || null, snap: ap.signatureSnap || null } });
    }
    r.payload = p;
    for (const k of ["datum", "von", "bis", "art", "schueler_id", "fahrlehrer_id", "geloescht", "status"]) if (String(alt[k] ?? "") !== String(r[k] ?? "")) zeile(k, alt[k] == null ? null : String(alt[k]), r[k] == null ? null : String(r[k]));
    for (const k of ["sonderArt", "signed"]) { const a = k === "signed" ? String(!!ap[k]) : ap[k] ?? null, n = k === "signed" ? String(!!p[k]) : p[k] ?? null; if (a !== n) zeile(k, a, n); }
  }
  // Wie der Trigger fahrschule_pakete_stempel (supabase/migrations/20261124_paket_01_baukasten.sql)
  function paketStempel(zeilen) {
    const si = meineSitzung(); const p = si && personen().find((x) => x.id === si.person);
    zeilen.forEach((r) => { r.name = String(r.name || "").trim(); r.klasse = r.klasse ? String(r.klasse).trim() || null : null; r.aktualisiert_am = new Date().toISOString(); r.bearbeiter = p ? p.name : null; if (!Array.isArray(r.posten)) r.posten = []; if (r.aktiv == null) r.aktiv = true; });
  }
  // W19 Teil 2: wie supabase/migrations/20261201_w19_02_zahlungsbelege.sql (Auslöser zahlungsbelege_anlegen)
  function belegStempel(zeilen) {
    const ein = (k) => { const z = tabelle("fahrschule_einstellungen").find((e) => e.schluessel === k); return z ? z.wert : null; };
    const si = meineSitzung(); const p = si && personen().find((x) => x.id === si.person);
    for (const r of zeilen) {
      const fsZ = tabelle("belege_zaehler_fake");
      if (r.storno_von) {
        const o = tabelle("zahlungsbelege").find((x) => x.id === r.storno_von);
        if (!o) return "Beleg zum Stornieren nicht gefunden";
        if (o.storno_von) return "Ein Storno kann nicht storniert werden";
        if (tabelle("zahlungsbelege").some((x) => x.storno_von === o.id)) return "duplicate key value violates unique constraint zahlungsbelege_ein_storno";
        Object.assign(r, { kundennummer: o.kundennummer || null, schueler_adresse: o.schueler_adresse || null, schueler_id: o.schueler_id, schueler_name: o.schueler_name, zahlart: o.zahlart, betrag: -Number(o.betrag), fahrschule_daten: o.fahrschule_daten, steuer: o.steuer, zweck: "Storno zu Beleg Nr. " + o.nummer + (String(r.zweck || "").trim() ? ": " + String(r.zweck).trim() : "") });
      } else {
        if (!(Number(r.betrag) > 0)) return "Betrag muss größer als 0 sein";
        if (r.zahlart === "bar" && !((ein("beleg.bargeld") || {}).aktiv === true)) return "Bargeld-Belege sind in den Einstellungen ausgeschaltet";
        const s = tabelle("schueler").find((x) => x.id === r.schueler_id);
        if (r.schueler_id && !s) return "Schüler gehört nicht zu dieser Fahrschule";
        if (s) { r.schueler_name = s.name; r.kundennummer = s.kundennummer || null; const ad = [s.strasse, s.plz, s.ort].some(Boolean) ? { strasse: s.strasse || null, plz: s.plz || null, ort: s.ort || null } : null; r.schueler_adresse = ad; }
        const fs = tabelle("fahrschulen").find((x) => x.id === r.fahrschule_id);
        const kopf = Object.assign({}, ein("beleg.fahrschule") || {}); if (!String(kopf.name || "").trim()) kopf.name = fs ? fs.name : "";
        r.fahrschule_daten = kopf;
        const st = ein("beleg.steuer"); r.steuer = st && st.ausweisen === true ? st : null;
      }
      let z = fsZ.find((x) => x.fs === r.fahrschule_id); if (!z) { z = { fs: r.fahrschule_id, letzte: 0 }; fsZ.push(z); }
      r.nummer = ++z.letzte;
      r.erstellt_von = (F.session && F.session.user && F.session.user.id) || null; r.bearbeiter = p ? p.name : null;
      r.aussteller = p ? p.name : ((F.session && F.session.user && F.session.user.name) || null); // W26: Büro-Bearbeiter, sonst Name aus dem Profil
    }
    return null;
  }
  // W19 Teil 3: wie supabase/migrations/20261202_w19_03_punkte.sql (Auslöser schueler_punkte_anlegen): Schalter, Schüler, Vorzeichen, Kontostand, wer/wann
  function punkteStand(fs, sid) { return tabelle("schueler_punkte").filter((x) => x.fahrschule_id === fs && x.schueler_id === sid).reduce((a, x) => a + Number(x.punkte || 0), 0); }
  function punkteStempel(zeilen) {
    const ein = (k) => { const z = tabelle("fahrschule_einstellungen").find((e) => e.schluessel === k); return z ? z.wert : null; };
    const si = meineSitzung(); const p = si && personen().find((x) => x.id === si.person);
    for (const r of zeilen) {
      const sys = ein("punkte.system") || {};
      if (sys.aktiv !== true) return "Das Punktesystem ist ausgeschaltet";
      if ((r.art === "verschenkt_ab" || r.art === "verschenkt_an") && sys.verschenken !== true) return "Verschenken ist ausgeschaltet";
      if (!["vergeben", "einloesen", "verschenkt_ab", "verschenkt_an"].includes(r.art)) return "check constraint schueler_punkte_art";
      if (!tabelle("schueler").find((x) => x.id === r.schueler_id && x.fahrschule_id === r.fahrschule_id)) return "Schüler gehört nicht zu dieser Fahrschule";
      r.grund = String(r.grund || "").trim();
      if (!r.grund || r.grund.length > 200) return "check constraint schueler_punkte_grund";
      const n = Math.abs(Number(r.punkte));
      if (!(n > 0) || n > 1000000 || !Number.isInteger(n)) return "Punkte dürfen nicht 0 sein";
      r.punkte = (r.art === "vergeben" || r.art === "verschenkt_an") ? n : -n;
      if (r.art !== "verschenkt_ab" && r.art !== "verschenkt_an") r.gegen_schueler_id = null;
      if (r.punkte < 0) { const b = punkteStand(r.fahrschule_id, r.schueler_id); if (b + r.punkte < 0) return "Nicht genug Punkte: Kontostand " + b + ", gebraucht " + n; }
      r.id = r.id || ("fake-" + Math.random().toString(36).slice(2, 10));
      r.erstellt_am = new Date().toISOString(); r.erstellt_von = (F.session && F.session.user && F.session.user.id) || null; r.bearbeiter = p ? p.name : null;
      tabelle("schueler_punkte").push(r); // gleich buchen: die nächste Zeile derselben Anfrage sieht den neuen Stand
    }
    return null;
  }

  // W21: wie supabase/migrations/20261203_w21_01_pruefungstage.sql (pt_schutz, Kalender-/Ergebnis-Spiegel, RPCs). Liefert Fehlertext oder null.
  const W21_LKW = ["C1", "C1E", "C", "CE"];
  function w21Uid() { return (F.session && F.session.user && F.session.user.id) || null; }
  function w21Rolle() { const p = tabelle("profiles").find((x) => x.id === w21Uid()); return p ? p.rolle : null; }
  function w21Buero() { return ["buero", "fahrschule_admin", "super_admin"].includes(w21Rolle()) || !w21Uid(); }
  function w21Hm(m) { m = Math.min(23 * 60 + 59, m); return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }
  function w21Min(x) { const q = String(x || "0:0").split(":"); return (+q[0]) * 60 + (+(q[1] || 0)); }
  function w21Heute() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function w21Pruefe(n, alt) {
    const T = tabelle("pruefungstermine");
    if (alt && n.pruefungstag_id === alt.pruefungstag_id && n.fenster === alt.fenster && alt.pruefungstag_id && (n.datum !== alt.datum || String(n.von || "").slice(0, 5) !== String(alt.von || "").slice(0, 5))) { n.pruefungstag_id = null; n.fenster = null; }
    if (!w21Buero()) {
      if (alt) { ["entgelt_bezahlt", "tuev_gutschein", "as_portal", "notiz", "quelle", "fahrschule_id", "kalender_termin_id"].forEach((k) => { n[k] = alt[k]; }); if (n.fahrlehrer_id !== w21Uid()) return "new row violates row-level security policy"; }
      else { Object.assign(n, { entgelt_bezahlt: false, tuev_gutschein: false, as_portal: false, quelle: n.quelle === "app_alt" ? "app_alt" : "app", ergebnis_uebernommen: true, kalender_termin_id: null }); if (n.fahrlehrer_id !== w21Uid()) return "new row violates row-level security policy"; }
    }
    if (n.ergebnis_uebernommen == null) n.ergebnis_uebernommen = true;
    if (alt && n.status !== alt.status) n.ergebnis_uebernommen = !["bestanden", "nicht_bestanden"].includes(n.status) ? true : (w21AusKp ? false : w21Buero());
    if (!n.quelle) n.quelle = "buero";
    if (!n.status) n.status = "geplant";
    if (!n.fenster_anzahl) n.fenster_anzahl = 1;
    if (!n.pruefungstag_id) n.fenster = null;
    else {
      const t = tabelle("pruefungstage").find((x) => x.id === n.pruefungstag_id);
      if (!t || t.geloescht || t.fahrschule_id !== n.fahrschule_id) return "W21:tag_fehlt";
      const z = Number(t.fenster_zahl || 9);
      if (n.fenster == null || n.fenster < 0 || n.fenster + n.fenster_anzahl > z) return "W21:fenster_ungueltig";
      n.datum = t.datum; n.von = w21Hm(w21Min(t.start || "08:00") + 55 * n.fenster);
      if (n.status === "geplant" && t.pruefer) n.pruefer = t.pruefer;
      if (n.status !== "abgesagt" && T.some((q) => q.id !== n.id && q.pruefungstag_id === n.pruefungstag_id && q.status !== "abgesagt" && q.fenster != null
        && q.fenster < n.fenster + n.fenster_anzahl && n.fenster < q.fenster + (q.fenster_anzahl || 1))) return "W21:fenster_belegt";
    }
    if ((n.art || "praxis") === "praxis" && n.status !== "abgesagt" && n.schueler_id && n.datum
      && (!alt || n.schueler_id !== alt.schueler_id || n.datum !== alt.datum || alt.status === "abgesagt" || alt.art !== n.art)
      && T.some((q) => q.id !== n.id && q.schueler_id === n.schueler_id && q.datum === n.datum && (q.art || "praxis") === "praxis" && q.status !== "abgesagt")) return "W21:schueler_doppelt";
    const soll = (n.art || "praxis") === "praxis" && n.fahrlehrer_id && n.von && n.status !== "abgesagt";
    let soll2 = soll;
    if (soll) {
      const neuIm = !alt || n.datum !== alt.datum || n.schueler_id !== alt.schueler_id || (alt.status === "abgesagt" && !(alt.aktualisiert_am && Date.now() - Date.parse(alt.aktualisiert_am) < 15 * 60000));
      const s = tabelle("schueler").find((x) => x.id === n.schueler_id);
      const gesperrt = w21Uid() && n.datum >= w21Heute() && s && s.zahlung_gesperrt_seit;
      if (gesperrt && neuIm) return "Zahlung ausstehend: " + (s.zahlung_gesperrt_grund || "Zahlung ausstehend");
      if (gesperrt && !n.kalender_termin_id) soll2 = false;
    }
    if (soll2) {
      if (!n.kalender_termin_id) n.kalender_termin_id = "pt" + Math.random().toString(16).slice(2, 12) + Math.random().toString(16).slice(2, 12);
    }
    // Kalender-Spiegel
    const K = tabelle("kalender_termine");
    if (soll2) {
      const bis = w21Hm(w21Min(n.von) + ((n.fenster_anzahl === 2 || W21_LKW.includes(String(n.klasse || "").toUpperCase())) ? 85 : 55));
      let k = K.find((x) => x.id === n.kalender_termin_id);
      if (k) Object.assign(k, { fahrlehrer_id: n.fahrlehrer_id, schueler_id: n.schueler_id, datum: n.datum, von: String(n.von).slice(0, 5), bis, art: "pruefung", geloescht: false, aktualisiert_am: new Date().toISOString() });
      else K.push({ id: n.kalender_termin_id, fahrschule_id: n.fahrschule_id, fahrlehrer_id: n.fahrlehrer_id, schueler_id: n.schueler_id, datum: n.datum, von: String(n.von).slice(0, 5), bis,
        art: "pruefung", status: "geplant", geloescht: false, payload: { note: n.quelle === "app" ? "Praxisprüfung" : "Praxisprüfung (vom Büro geplant)", pruefungstermin_id: n.id }, erstellt_von: w21Uid(), aktualisiert_am: new Date().toISOString() });
      n.kalender_fehler = null;
    } else if (n.kalender_termin_id) { const k = K.find((x) => x.id === n.kalender_termin_id); if (k) k.geloescht = true; }
    return null;
  }
  // Ergebnis Büro → kalender_pruefungen
  function w21ErgebnisNachKp(n, alt) {
    if (!w21Buero()) return; // Fahrlehrer schreiben ihr Ergebnis selbst nach kalender_pruefungen
    if ((n.art || "praxis") !== "praxis" || !n.schueler_id || !n.datum) return;
    if (alt && alt.status === n.status && alt.datum === n.datum && alt.fahrlehrer_id === n.fahrlehrer_id) return;
    const KP = tabelle("kalender_pruefungen"), res = n.status === "bestanden" ? "pass" : n.status === "nicht_bestanden" ? "fail" : null;
    if (res) {
      const vorh = KP.filter((x) => x.schueler_id === n.schueler_id && x.datum === n.datum && !x.geloescht).sort((a, b) => (b.id === "pt-" + n.id) - (a.id === "pt-" + n.id))[0];
      if (vorh) { if (vorh.result !== res) { vorh.result = res; vorh.payload = Object.assign({}, vorh.payload, { buero_korrektur_am: new Date().toISOString() }); } }
      else {
        const da = KP.find((x) => x.id === "pt-" + n.id);
        if (da) Object.assign(da, { result: res, datum: n.datum, fahrlehrer_id: n.fahrlehrer_id, geloescht: false });
        else KP.push({ id: "pt-" + n.id, fahrschule_id: n.fahrschule_id, fahrlehrer_id: n.fahrlehrer_id, schueler_id: n.schueler_id, datum: n.datum, result: res, pruefer: n.pruefer || null, geloescht: false, payload: { quelle: "buero", pruefungstermin_id: n.id } });
      }
    } else { const da = KP.find((x) => x.id === "pt-" + n.id && !x.geloescht); if (da) da.geloescht = true; }
  }
  // Ergebnis App → pruefungstermine
  let w21AusKp = false;
  function w21KpNachPt(r, alt) {
    if (!r || !r.schueler_id || !r.datum) return;
    if (r.payload && r.payload.b197 && r.payload.b197 !== "false") return; // Schaltkompetenz ist keine Prüfung
    const T = tabelle("pruefungstermine"), KP = tabelle("kalender_pruefungen");
    let q = T.find((x) => x.schueler_id === r.schueler_id && x.datum === r.datum && (x.art || "praxis") === "praxis" && x.status !== "abgesagt");
    if (!q) { const nah = T.filter((x) => x.schueler_id === r.schueler_id && (x.art || "praxis") === "praxis" && x.status === "geplant" && Math.abs((new Date(x.datum) - new Date(r.datum)) / 864e5) <= 3); if (nah.length === 1) q = nah[0]; }
    if (r.geloescht || r.result == null) {
      if (q && alt && !alt.geloescht && alt.result != null && !(r.payload && r.payload.buero_korrektur_am)
        && !KP.some((k) => k.id !== r.id && k.schueler_id === r.schueler_id && k.datum === r.datum && !k.geloescht && k.result != null && !(k.payload && k.payload.b197))
        && ["bestanden", "nicht_bestanden"].includes(q.status)) q.status = "geplant";
      return;
    }
    const st = ["pass", "bestanden"].includes(r.result) ? "bestanden" : ["fail", "nicht_bestanden"].includes(r.result) ? "nicht_bestanden" : null;
    if (!st) return;
    if (!String(r.id).startsWith("pt-")) KP.forEach((k) => { if (String(k.id).startsWith("pt-") && k.id !== r.id && k.schueler_id === r.schueler_id && k.datum === r.datum && !k.geloescht) k.geloescht = true; });
    if (q && q.status !== st && ["geplant", "bestanden", "nicht_bestanden"].includes(q.status)) { q.status = st; q.ergebnis_uebernommen = false; }
  }
  function w21Einfuegen(daten) {
    const T = tabelle("pruefungstermine"), neu = [];
    for (const r of daten) {
      const f = w21Pruefe(r, null);
      if (f) { neu.forEach((x) => T.splice(T.indexOf(x), 1)); return f; }
      T.push(r); neu.push(r);
    }
    neu.forEach((r) => w21ErgebnisNachKp(r, null));
    return null;
  }
  function w21Aendern(zeilen, werte) {
    const plan = zeilen.map((r) => ({ r, alt: kopie(r), n: Object.assign(kopie(r), kopie(werte)) }));
    const T = tabelle("pruefungstermine");
    for (const x of plan) {
      const f = w21Pruefe(x.n, x.alt);
      if (f) return f;
      Object.assign(x.r, x.n); // gleich übernehmen: die nächste Zeile derselben Anfrage sieht den neuen Stand
    }
    plan.forEach((x) => w21ErgebnisNachKp(x.r, x.alt));
    void T; return null;
  }
  function w21TagPruefe(n, alt) {
    { const st = String(n.start || "08:00").split(":"); if ((+st[0]) * 60 + (+(st[1] || 0)) + Number(n.fenster_zahl || 9) * 55 > 23 * 60 + 59) return "W21:start_zu_spaet"; }
    if (!alt) { n.start = n.start || "08:00"; n.fenster_zahl = n.fenster_zahl || 9; n.geloescht = !!n.geloescht; n.erstellt_von = n.erstellt_von || w21Uid(); n.aktualisiert_am = new Date().toISOString(); return null; }
    const drin = tabelle("pruefungstermine").filter((q) => q.pruefungstag_id === alt.id && q.status !== "abgesagt");
    if (n.geloescht && !alt.geloescht && drin.length) return "W21:tag_nicht_leer";
    if ((n.start !== alt.start || n.datum !== alt.datum) && drin.some((q) => ["bestanden", "nicht_bestanden"].includes(q.status))) return "W21:tag_hat_ergebnisse";
    if (!w21Buero() && (n.start !== alt.start || n.datum !== alt.datum) && drin.some((q) => q.fahrlehrer_id !== w21Uid())) return "W21:tag_fremde_pruefungen";
    if (n.start !== alt.start) n.start_geaendert_am = new Date().toISOString();
    return null;
  }
  function w21TagNachziehen(t, alt) {
    if (t.start === alt.start && t.datum === alt.datum) { if (t.pruefer !== alt.pruefer) tabelle("pruefungstermine").forEach((q) => { if (q.pruefungstag_id === t.id && q.status === "geplant") q.pruefer = t.pruefer; }); return null; }
    for (const q of tabelle("pruefungstermine").filter((x) => x.pruefungstag_id === t.id)) { const a = kopie(q); const f = w21Pruefe(q, a); if (f) return f; }
    return null;
  }
  // Spiegel-Zeile im Kalender: Tag, Zeit, Personen, gelöscht bestimmt nur pruefungstermine (trg_termin_a_pruefung_spiegel)
  function w21KalenderSchutz(alt, r) {
    const p = tabelle("pruefungstermine").find((q) => q.kalender_termin_id === r.id);
    if (!p) return;
    ["datum", "von", "schueler_id", "art", "geloescht"].forEach((k) => { r[k] = alt[k]; });
    // Schülerwechsel nimmt eine ausstehende Prüfung mit (trg_termin_b_pruefung_fahrlehrer)
    if (p.status === "geplant" && r.fahrlehrer_id && r.fahrlehrer_id !== alt.fahrlehrer_id) p.fahrlehrer_id = r.fahrlehrer_id;
    else r.fahrlehrer_id = alt.fahrlehrer_id;
  }
  // R1/T2: Auto-Archiv wie archiv_auto_pruefen in supabase/migrations/20261220_r1_t2_01_archiv_auto.sql (gleiche Regeln: KR.archivStand).
  // Nur für die betroffenen Schüler, nie der ganze Bestand (Altbestand „bestanden, noch aktiv“ bleibt, bis das Büro „alle archivieren“ wählt).
  function archivDemo(sids) {
    const SS = tabelle("schueler"), T = tabelle("pruefungstermine");
    Array.from(new Set((sids || []).filter(Boolean))).forEach((sid) => {
      const s = SS.find((x) => x.id === sid); if (!s) return;
      const st = KR.archivStand(s, T.filter((p) => p.schueler_id === sid)); // berücksichtigt s.archiv_auto_pt: Merker-Prüfung zurück = aktiv
      if (st.ok) { if (!s.inaktiv_seit || (s.archiv_auto_pt && (s.archiv_auto_pt !== st.ptId || s.inaktiv_seit !== st.datum))) { s.inaktiv_seit = st.datum; s.archiv_auto_pt = st.ptId; } }
      else if (s.archiv_auto_pt && s.inaktiv_seit) { s.inaktiv_seit = null; s.archiv_auto_pt = null; }
    });
  }
  /* W44 Fuhrpark: Regeln und Auslöser wie in der Datenbank (Migration 20261210_w44_02): wer liest und schreibt was, Stempel vom Server,
     „erledigt → nächste Frist“, Km-Stand am Auto, Ausfall. Ergebnis null = diese Tabelle gehört nicht zum Fuhrpark. */
  const FP_TABELLEN = ["fahrzeug_fristen", "fahrzeug_eintraege", "fahrzeug_eintrag_verursacher"];
  function fpWer() {
    const p = meinProfil() || {}, si = meineSitzung(), person = si && personen().find((x) => x.id === si.person);
    return { uid: p.id || null, fs: p.fahrschule_id || null, rolle: p.rolle, buero: p.rolle === "buero", alles: p.rolle === "super_admin" || (darfVerwalten() && ["fahrschule_admin", "buero"].includes(p.rolle)), name: person ? person.name : (p.name || null) };
  }
  const fpAuto = (id) => tabelle("fahrschule_fahrzeuge").find((x) => x.id === id) || null;
  const fpPlusMonate = (iso, n) => { const d = new Date(iso + "T00:00:00Z"), tag = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(Math.min(tag, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.toISOString().slice(0, 10); };
  function fpLesbar(name, r, w) {
    const fs = r.fahrschule_id, a = name === "fahrzeug_eintrag_verursacher" ? null : fpAuto(r.fahrzeug_id);
    if (w.rolle === "super_admin") return true;
    if (!w.fs || fs !== w.fs || ["entfernt", ""].includes(w.rolle || "")) return false;
    if (w.alles || w.buero) return true;
    if (name === "fahrzeug_eintrag_verursacher") return false;
    return !!a && (a.fahrlehrer_ids || []).includes(w.uid) && !(name === "fahrzeug_fristen" && r.art === "fuehrerscheinkontrolle");
  }
  function fpSchreibbar(name, r, w) { // wie die Regeln zum Anlegen/Ändern
    if (name === "fahrzeug_eintrag_verursacher") return w.alles && (w.rolle === "super_admin" || r.fahrschule_id === w.fs);
    const a = fpAuto(r.fahrzeug_id);
    if (!a) return false;
    if (w.rolle === "super_admin" || (w.alles && a.fahrschule_id === w.fs)) return true;
    return a.fahrschule_id === w.fs && (w.buero || (a.fahrlehrer_ids || []).includes(w.uid)) && !(name === "fahrzeug_fristen" && r.art === "fuehrerscheinkontrolle");
  }
  const FP_RLS = { data: null, error: { code: "42501", message: 'new row violates row-level security policy' } };
  // „Wieder im Einsatz“ (wie die Migration): wer am Auto mitarbeiten darf, nur von „ausgefallen“ auf „faehrt“
  F.rpcs = F.rpcs || {};
  F.rpcs.fuhrpark_wieder_im_einsatz = (args) => {
    const a = fpAuto(args && args.p_fahrzeug), w = fpWer();
    if (!a || !fpSchreibbar("fahrzeug_eintraege", { fahrzeug_id: a.id }, w)) throw new Error("Dafür fehlt die Berechtigung.");
    if (a.status !== "ausgefallen") return false;
    a.status = "faehrt"; return true;
  };
  // Km-Stand am Auto = neuester nicht gelöschter Eintrag mit Km (wie die Migration)
  function fpKmNeu(autoId) {
    const a = fpAuto(autoId); if (!a) return;
    const e = tabelle("fahrzeug_eintraege").filter((x) => x.fahrzeug_id === autoId && x.km != null && !x.geloescht_am).sort((x, y) => (x.datum < y.datum ? 1 : x.datum > y.datum ? -1 : (x.erstellt_am < y.erstellt_am ? 1 : -1)))[0];
    a.km_stand = e ? e.km : null; a.km_stand_am = e ? e.datum : null;
  }
  function fuhrparkRegel(q) {
    if (!FP_TABELLEN.includes(q.name)) return null;
    const name = q.name, t = tabelle(name), w = fpWer(), jetzt = new Date().toISOString(), heuteISO = jetzt.slice(0, 10);
    const fertig = (daten) => { F.log.push({ tabelle: name, art: q.art, anzahl: daten.length, werte: q.werte || q.daten || null }); return { data: (q.art === "select" || q.nachher) ? kopie(daten) : null, error: null }; };
    const stempelVerursacher = (r) => { const e = tabelle("fahrzeug_eintraege").find((x) => x.id === r.eintrag_id); if (!e) return "Diesen Eintrag gibt es nicht."; r.fahrschule_id = e.fahrschule_id; r.verursacher = String(r.verursacher || "").trim(); r.bearbeiter = w.name; r.aktualisiert_am = jetzt; return null; };
    if (q.art === "select") {
      let daten = t.filter((r) => q.passt(r) && fpLesbar(name, r, w));
      for (const [k, auf] of q.sort.slice().reverse()) daten = daten.slice().sort((a, b) => { const x = a[k], y = b[k]; if (x == y) return 0; if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : 1) * (auf ? 1 : -1); });
      if (q.grenze != null) daten = daten.slice(q.ab || 0, (q.ab || 0) + q.grenze);
      return fertig(daten);
    }
    if (q.art === "delete") {
      const weg = t.filter((r) => q.passt(r) && fpLesbar(name, r, w) && w.alles && (name === "fahrzeug_eintrag_verursacher" || r.geloescht_am));
      F.tabellen[name] = t.filter((r) => !weg.includes(r));
      if (name === "fahrzeug_eintraege") F.tabellen.fahrzeug_eintrag_verursacher = tabelle("fahrzeug_eintrag_verursacher").filter((v) => !weg.some((e) => e.id === v.eintrag_id));
      return fertig(weg);
    }
    if (name === "fahrzeug_eintrag_verursacher") {
      const zeilen = q.art === "update" ? t.filter((r) => q.passt(r) && fpLesbar(name, r, w)) : q.daten.map(kopie);
      const aus = [];
      for (const z of zeilen) {
        const neu = q.art === "update" ? Object.assign(z, kopie(q.werte)) : z;
        const f = stempelVerursacher(neu); if (f) return { data: null, error: { message: f } };
        if (!fpSchreibbar(name, neu, w)) return FP_RLS;
        if (q.art !== "update") { const alt = t.find((x) => x.eintrag_id === neu.eintrag_id); if (alt) { if (q.art === "insert") return { data: null, error: { message: "duplicate key value" } }; Object.assign(alt, neu); aus.push(alt); } else { t.push(neu); aus.push(neu); } } else aus.push(neu);
      }
      return fertig(aus);
    }
    const istFrist = name === "fahrzeug_fristen";
    if (q.art === "insert") {
      const neu = [];
      for (const roh of q.daten) {
        const r = kopie(roh), a = fpAuto(r.fahrzeug_id);
        if (!a) return { data: null, error: { message: "Dieses Auto gibt es nicht." } };
        r.fahrschule_id = a.fahrschule_id;
        if (!fpSchreibbar(name, r, w)) return FP_RLS;
        Object.assign(r, { id: "fake-" + Math.random().toString(36).slice(2, 10), erstellt_am: jetzt, aktualisiert_am: jetzt, geloescht_am: null, geloescht_von: null });
        if (istFrist) {
          if (!String(r.titel || "").trim() || !r.faellig_am) return { data: null, error: { message: "null value violates not-null constraint" } };
          Object.assign(r, { titel: String(r.titel).trim(), erstellt_von: w.uid, erstellt_von_name: w.name, erinnern_tage: [...new Set(r.erinnern_tage || [30, 7])].filter((x) => x >= 0 && x <= 365).sort((x, y) => y - x), vorgaenger_id: null,
            intervall_monate: r.intervall_monate == null ? null : r.intervall_monate, verantwortlich: r.verantwortlich || null, notiz: r.notiz || null, erledigt_am: r.erledigt_am || null, erledigt_von: r.erledigt_am ? w.uid : null, erledigt_von_name: r.erledigt_am ? w.name : null });
        } else {
          r.text = String(r.text || "").trim() || null;
          if (r.art === "km" ? r.km == null : !r.text) return { data: null, error: { message: 'new row violates check constraint "fahrzeug_eintraege_inhalt"' } };
          Object.assign(r, { verfasser: w.uid, verfasser_name: w.name, mangel_status: r.art === "mangel" ? (r.mangel_status || "offen") : null, datum: r.datum || heuteISO, km: r.km == null ? null : r.km, kosten: r.kosten == null ? null : r.kosten });
          if (r.art === "ausfall" && ["faehrt", "werkstatt", undefined].includes(a.status)) a.status = "ausgefallen";
        }
        t.push(r); neu.push(r);
        if (!istFrist && r.km != null) fpKmNeu(r.fahrzeug_id);
      }
      return fertig(neu);
    }
    if (q.art === "update") {
      const zeilen = t.filter((r) => q.passt(r) && fpLesbar(name, r, w) && fpSchreibbar(name, r, w));
      for (const r of zeilen) {
        const alt = kopie(r), n = Object.assign(kopie(r), kopie(q.werte));
        ["fahrzeug_id", "fahrschule_id", "erstellt_am", "vorgaenger_id", istFrist ? "erstellt_von" : "verfasser", istFrist ? "erstellt_von_name" : "verfasser_name"].forEach((k) => { n[k] = alt[k]; });
        const eigen = (istFrist ? alt.erstellt_von : alt.verfasser) === w.uid;
        const fest = istFrist ? ["art", "titel", "faellig_am", "intervall_monate", "erinnern_tage", "verantwortlich", "notiz", "geloescht_am"] : ["art", "datum", "km", "text", "kosten", "geloescht_am"];
        if (!w.alles && !eigen && fest.some((k) => JSON.stringify(n[k] == null ? null : n[k]) !== JSON.stringify(alt[k] == null ? null : alt[k])))
          return { data: null, error: { message: istFrist ? "Diese Frist hat jemand anderes angelegt. Du kannst sie erledigen, aber nicht ändern oder löschen." : "Diesen Eintrag hat jemand anderes geschrieben. Du kannst ihn nicht ändern oder löschen." } };
        if (!!n.geloescht_am !== !!alt.geloescht_am) { n.geloescht_am = n.geloescht_am ? jetzt : null; n.geloescht_von = n.geloescht_am ? w.uid : null; }
        n.aktualisiert_am = jetzt;
        if (istFrist) {
          if ((n.erledigt_am || null) !== (alt.erledigt_am || null)) { n.erledigt_von = n.erledigt_am ? w.uid : null; n.erledigt_von_name = n.erledigt_am ? w.name : null; }
          Object.assign(r, n);
          if (r.erledigt_am && !alt.erledigt_am && r.intervall_monate && !r.geloescht_am && !t.some((x) => x.vorgaenger_id === r.id))
            t.push({ id: "fake-" + Math.random().toString(36).slice(2, 10), fahrschule_id: r.fahrschule_id, fahrzeug_id: r.fahrzeug_id, art: r.art, titel: r.titel, faellig_am: fpPlusMonate(r.erledigt_am, r.intervall_monate), intervall_monate: r.intervall_monate, erinnern_tage: r.erinnern_tage, verantwortlich: r.verantwortlich,
              erledigt_am: null, erledigt_von: null, erledigt_von_name: null, notiz: null, vorgaenger_id: r.id, erstellt_am: jetzt, erstellt_von: r.erstellt_von || null, erstellt_von_name: "von selbst (Folge-Frist)", aktualisiert_am: jetzt, geloescht_am: null, geloescht_von: null });
          if (!r.erledigt_am && alt.erledigt_am) { const weg = t.filter((x) => x.vorgaenger_id === r.id && !x.geloescht_am && !x.erledigt_am && x.aktualisiert_am === x.erstellt_am && x.erstellt_von_name === "von selbst (Folge-Frist)"); weg.forEach((x) => t.splice(t.indexOf(x), 1)); }
        } else {
          n.mangel_status = n.art === "mangel" ? (n.mangel_status || "offen") : null;
          Object.assign(r, n);
          if ((r.km != null || alt.km != null) && (r.km !== alt.km || r.datum !== alt.datum || !!r.geloescht_am !== !!alt.geloescht_am)) fpKmNeu(r.fahrzeug_id);
        }
      }
      return fertig(zeilen);
    }
    return null;
  }
  // R3 T3: wie die Auslöser auf arbeitszeiten (20261222_r3_t3_01), vereinfacht: Name, Tag, Stand und Protokoll
  function azSpur(alt, r) {
    const jetzt = new Date().toISOString(), si = meineSitzung(), per = si && personen().find((x) => x.id === si.person);
    const d = new Date(r.beginn); r.datum = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    r.geaendert_am = new Date(Date.now() + tabelle("arbeitszeit_protokoll").length).toISOString();
    if (!alt) {
      const p = r.person_art === "buero" ? personen().find((x) => x.id === r.person_id) : (F.tabellen.profiles || []).find((x) => x.id === r.person_id);
      Object.assign(r, { ende: r.ende || null, geloescht_am: null, grund: r.grund || null, person_name: p ? p.name : null, nachtraeglich: !!r.ende });
    }
    const stand = (x) => ({ beginn: x.beginn, ende: x.ende, pausen: x.pausen });
    // wie in der Datenbank: ein normaler Stempel fügt nur neue, frische Zeitpunkte hinzu; alles andere ist eine Korrektur
    const frisch = (x) => !x || Date.now() - new Date(x).getTime() < 15 * 60000;
    const stempel = () => alt.beginn === r.beginn && (alt.ende === r.ende || (!alt.ende && frisch(r.ende))) && (r.pausen || []).length >= (alt.pausen || []).length
      && (r.pausen || []).every((p, i) => { const a = (alt.pausen || [])[i]; return a ? a.von === p.von && (a.bis === p.bis || (!a.bis && frisch(p.bis))) : frisch(p.von) && frisch(p.bis); });
    const aktion = !alt ? (r.ende ? "nachtrag" : "stempel") : !alt.geloescht_am && r.geloescht_am ? "geloescht" : alt.geloescht_am && !r.geloescht_am ? "wiederhergestellt" : stempel() ? "stempel" : "korrektur";
    if (aktion === "korrektur") r.nachtraeglich = true;
    tabelle("arbeitszeit_protokoll").push({ id: tabelle("arbeitszeit_protokoll").length + 1, fahrschule_id: r.fahrschule_id, zeit_id: r.id, person_art: r.person_art, person_id: r.person_id, aktion, alt: alt ? stand(alt) : null, neu: stand(r), grund: r.grund || null, geaendert_von_name: per ? per.name : meinProfil().name, geaendert_am: jetzt });
  }
  class Abfrage {
    constructor(name) { this.name = name; this.filter = []; this.art = "select"; this.einzeln = null; this.sort = []; this.grenze = null; this.nachher = false; }
    select(spalten) { if (this.art !== "select") this.nachher = true; this.spalten = spalten; return this; }
    eq(k, v) { this.filter.push((r) => r[k] === v); return this; }
    neq(k, v) { this.filter.push((r) => r[k] !== v); return this; }
    in(k, l) { this.filter.push((r) => l.includes(r[k])); return this; }
    gte(k, v) { this.filter.push((r) => r[k] != null && r[k] >= v); return this; }
    lte(k, v) { this.filter.push((r) => r[k] != null && r[k] <= v); return this; }
    lt(k, v) { this.filter.push((r) => r[k] != null && r[k] < v); return this; }
    gt(k, v) { this.filter.push((r) => r[k] != null && r[k] > v); return this; }
    like(k, muster) { const re = new RegExp("^" + String(muster).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*") + "$"); this.filter.push((r) => re.test(String(r[k] == null ? "" : r[k]))); return this; }
    is(k, v) { this.filter.push((r) => (r[k] == null ? null : r[k]) === v); return this; }
    not(k, op, v) { if (op === "is") this.filter.push((r) => (r[k] == null ? null : r[k]) !== v); return this; }
    order(k, o) { this.sort.push([k, !(o && o.ascending === false)]); return this; }
    limit(n) { this.grenze = n; return this; }
    range(a, b) { this.ab = a; this.grenze = b - a + 1; return this; }
    single() { this.einzeln = "single"; return this; }
    maybeSingle() { this.einzeln = "maybe"; return this; }
    insert(rows) { this.art = "insert"; this.daten = Array.isArray(rows) ? rows : [rows]; return this; }
    upsert(rows, opt) { this.art = "upsert"; this.daten = Array.isArray(rows) ? rows : [rows]; this.konflikt = (opt && opt.onConflict) || "id"; return this; }
    update(werte) { this.art = "update"; this.werte = werte; return this; }
    delete() { this.art = "delete"; return this; }
    passt(r) { return this.filter.every((f) => f(r)); }
    ausfuehren() {
      const t = tabelle(this.name);
      if (F.fehler && F.fehler[this.name]) return { data: null, error: { message: F.fehler[this.name] } };
      // Tests: Datenbank ohne neue Spalten (F.spaltenFehlen = { tabelle: ["spalte"] })
      { const weg = F.spaltenFehlen && F.spaltenFehlen[this.name]; const w = weg && weg.find((c) => String(this.spalten || "").includes(c));
        if (w) return { data: null, error: { code: "42703", message: `column ${this.name}.${w} does not exist` } }; }
      { const fp = fuhrparkRegel(this); if (fp) return fp; } // W44
      let daten;
      if (this.art === "insert") {
        daten = this.daten.map((r) => Object.assign({ id: r.id || ("fake-" + Math.random().toString(36).slice(2, 10)), erstellt_am: new Date().toISOString() }, kopie(r)));
        // wie der Trigger in der Datenbank: wer die Aufgabe anlegt, kommt aus der PIN-Sitzung
        if (this.name === "schueler_aufgaben") { const si = meineSitzung(); const p = si && personen().find((x) => x.id === si.person); daten.forEach((r) => { r.von_person_id = si ? si.person : null; r.bearbeiter = p ? p.name : null; }); }
        // wie der Schutz-Trigger der Preisliste (K9): Verfasser und Zeit vom Server
        // wie die Vorgaben der Tabelle rechnungen (R3 T1): ein neuer Datensatz ist immer ein Entwurf
        if (this.name === "rechnungen") daten.forEach((r) => Object.assign(r, { status: "entwurf", art: "rechnung", nummer: null, lfd: null, geloescht_am: null, storno_von: null }));
        if (this.name === "fahrschule_preise") { const si = meineSitzung(); const p = si && personen().find((x) => x.id === si.person); daten.forEach((r) => { r.angelegt_von = (F.session && F.session.user && F.session.user.id) || null; r.angelegt_am = new Date().toISOString(); r.bearbeiter = p ? p.name : null; }); }
        // W26: Kundennummer vergibt nur der Server (fortlaufend je Fahrschule, nie vom Client)
        if (this.name === "schueler") daten.forEach((r) => { r.kundennummer = t.concat(daten.filter((y) => y !== r && y.kundennummer)).filter((x) => x.fahrschule_id === r.fahrschule_id).reduce((a, x) => Math.max(a, Number(x.kundennummer) || 0), 0) + 1; }); // fortlaufend auch innerhalb eines Mehrfach-Inserts (R1 T4: CSV-Import)
        // wie der Auslöser zahlungsbelege_anlegen (W19 Teil 2): Nummer, Name, Kopf und Storno vom Server, Bargeld nur mit Schalter
        if (this.name === "zahlungsbelege") { const f = belegStempel(daten); if (f) return { data: null, error: { message: f } }; }
        // wie der Auslöser schueler_punkte_anlegen (W19 Teil 3): Schalter, Vorzeichen, Kontostand; die Zeilen werden dort schon gebucht
        if (this.name === "schueler_punkte") { const f = punkteStempel(daten); if (f) return { data: null, error: { message: f } }; }
        // W21: Fenster, Doppelbelegung, Kalender-/Ergebnis-Spiegel wie pt_schutz
        else if (this.name === "pruefungstermine") { const f = w21Einfuegen(daten); if (f) return { data: null, error: { message: f } }; }
        else if (this.name === "pruefungstage") { daten.forEach((r) => w21TagPruefe(r, null)); t.push(...daten); }
        else t.push(...daten);
        if (this.name === "kalender_pruefungen") daten.forEach((r) => w21KpNachPt(r, null));
        if (this.name === "pruefungstermine" || this.name === "kalender_pruefungen") archivDemo(daten.map((r) => r.schueler_id)); // R1/T2
        // wie der Schutz-Trigger von fahrzeug_konflikt_gesehen (K18): wer und wann kommen vom Server
        if (this.name === "fahrzeug_konflikt_gesehen") { const si = meineSitzung(); const p = si && personen().find((x) => x.id === si.person); daten.forEach((r) => { r.gesehen_von = (F.session && F.session.user && F.session.user.id) || null; r.gesehen_am = new Date().toISOString(); r.bearbeiter = p ? p.name : null; }); }
        if (this.name === "zahlungs_mails") daten.forEach((r) => { r.angelegt_am = r.angelegt_am || new Date().toISOString(); });
        if (this.name === "fahrschule_pakete") paketStempel(daten);
        if (this.name === "kalender_termine") daten.forEach((r) => terminSpur(null, r));
        if (this.name === "arbeitszeiten") daten.forEach((r) => azSpur(null, r));
      } else if (this.art === "upsert") {
        const k = this.konflikt.split(",");
        daten = this.daten.map((r) => {
          const alt = t.find((x) => k.every((s) => x[s] === r[s]));
          // wie der Schutz-Trigger der Zahlungsdaten (Werkstatt 11): Zeit und Bearbeiter kommen vom Server
          const spur = (z) => { if (this.name === "fahrschule_zahlungsdaten") { const si = meineSitzung(); const p = si && personen().find((x) => x.id === si.person); z.geaendert_am = new Date().toISOString(); z.geaendert_von = (F.session && F.session.user && F.session.user.id) || null; z.bearbeiter = p ? p.name : null; } return z; };
          if (alt) { Object.assign(alt, kopie(r)); return spur(alt); }
          const neu = Object.assign(this.name === "fahrschule_zahlungsdaten" ? {} : { id: r.id || ("fake-" + Math.random().toString(36).slice(2, 10)) }, kopie(r)); t.push(neu); return spur(neu);
        });
        if (this.name === "kalender_pruefungen") daten.forEach((r) => w21KpNachPt(r, null));
        if (this.name === "kalender_pruefungen") archivDemo(daten.map((r) => r.schueler_id)); // R1/T2
      } else if (this.art === "update") {
        daten = t.filter((r) => this.passt(r));
        if (this.name === "pruefungstermine") { const f = w21Aendern(daten, this.werte); if (f) return { data: null, error: { message: f } }; }
        else if (this.name === "pruefungstage") {
          for (const r of daten) {
            const alt = kopie(r), n = Object.assign(kopie(r), kopie(this.werte));
            const f = w21TagPruefe(n, alt); if (f) return { data: null, error: { message: f } };
            Object.assign(r, n, { aktualisiert_am: new Date().toISOString() });
            const f2 = w21TagNachziehen(r, alt); if (f2) { Object.assign(r, alt); return { data: null, error: { message: f2 } }; }
          }
        } else daten.forEach((r) => { const alt = kopie(r); Object.assign(r, kopie(this.werte)); if (this.name === "kalender_termine") { w21KalenderSchutz(alt, r); terminPapierkorb(alt, r); terminSpur(alt, r); } if (this.name === "arbeitszeiten") azSpur(alt, r); if (this.name === "kalender_pruefungen") w21KpNachPt(r, alt); if (this.name === "schueler" && this.werte && "inaktiv_seit" in this.werte) r.archiv_auto_pt = null; });
        if (this.name === "pruefungstermine" || this.name === "kalender_pruefungen") archivDemo(daten.map((r) => r.schueler_id)); // R1/T2
        if (this.name === "fahrschule_pakete") paketStempel(daten);
      } else if (this.art === "delete") {
        daten = t.filter((r) => this.passt(r));
        F.tabellen[this.name] = t.filter((r) => !this.passt(r));
        if (this.name === "pruefungstermine") archivDemo(daten.map((r) => r.schueler_id)); // R1/T2
      } else {
        daten = t.filter((r) => this.passt(r));
        for (const [k, auf] of this.sort.slice().reverse()) {
          daten = daten.slice().sort((a, b) => { const x = a[k], y = b[k]; if (x == y) return 0; if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : 1) * (auf ? 1 : -1); });
        }
        if (this.grenze != null) daten = daten.slice(this.ab || 0, (this.ab || 0) + this.grenze);
      }
      F.log.push({ tabelle: this.name, art: this.art, anzahl: daten.length, werte: this.werte || this.daten || null });
      daten = kopie(daten);
      if (this.einzeln) {
        if (daten.length === 0) return this.einzeln === "single" ? { data: null, error: { message: "keine Zeile" } } : { data: null, error: null };
        return { data: daten[0], error: null };
      }
      return { data: (this.art === "select" || this.nachher) ? daten : null, error: null };
    }
    then(ok, nein) { return (F.verzoegerung ? new Promise((r) => setTimeout(r, F.verzoegerung)).then(() => this.ausfuehren()) : Promise.resolve(this.ausfuehren())).then(ok, nein); }
  }

  window.supabase = {
    createClient() {
      return {
        from: (name) => new Abfrage(name),
        rpc: async (name, args) => {
          F.log.push({ rpc: name, args });
          const f = F.rpcs[name];
          if (!f) return { data: null, error: { message: "rpc fehlt: " + name } };
          try { return { data: await f(args, F), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; }
        },
        functions: {
          invoke: async (name, opt) => {
            F.log.push({ function: name, body: opt && opt.body });
            const f = F.functions[name];
            if (!f) return { data: null, error: { message: "function fehlt: " + name } };
            try { return { data: await f(opt && opt.body, F), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; }
          }
        },
        // R2 T4: Speicher-Attrappe (nur im Speicher des Browsers, es wird nichts hochgeladen). Ansehen/Herunterladen liefert eine erfundene Probeseite.
        storage: {
          from: (bucket) => ({
            upload: async (pfad, datei) => { if (F.speicherVerzoegerung) await new Promise((r) => setTimeout(r, F.speicherVerzoegerung)); F.log.push({ storage: "upload", bucket, groesse: datei && datei.size }); (F.dateien = F.dateien || {})[pfad] = { groesse: datei && datei.size, art: datei && datei.type }; return { data: { path: pfad }, error: null }; },
            createSignedUrl: async (pfad, sek, opt) => {
              F.log.push({ storage: "signiert", bucket, sek, download: opt && opt.download });
              const html = "<!doctype html><meta charset=utf-8><title>Beispiel</title><body style='font-family:sans-serif;padding:2em'><h1>Beispiel-Dokument</h1><p>Das ist nur eine Probeseite der Vorführung. Es gibt keine echte Datei.</p>";
              return { data: { signedUrl: URL.createObjectURL(new Blob([html], { type: "text/html" })) }, error: null }; // blob: (data: darf ein Fenster nicht öffnen)
            },
            download: async (pfad) => { F.log.push({ storage: "download", bucket }); return { data: new Blob(["Beispiel-Dokument der Vorführung (keine echte Datei)."], { type: "text/plain" }), error: null }; },
            remove: async (pfade) => { F.log.push({ storage: "remove", bucket, n: (pfade || []).length }); (pfade || []).forEach((p) => { if (F.dateien) delete F.dateien[p]; }); return { data: F.entfernenLeer ? [] : (pfade || []).map((name) => ({ name })), error: null }; }, // entfernenLeer: wie ein Speicher, der die Datei nicht löschen darf
          }),
        },
        auth: {
          getSession: async () => ({ data: { session: F.session }, error: null }),
          getUser: async () => ({ data: { user: F.session && F.session.user }, error: null }),
          signInWithPassword: async ({ email, password }) => {
            const k = (F.konten || []).find((x) => x.email === email && x.password === password);
            if (!k) return { data: {}, error: { message: "Invalid login credentials" } };
            F.session = { user: { id: k.id, email } };
            return { data: { user: F.session.user, session: F.session }, error: null };
          },
          // v219: Passwort-Link und neues Passwort. Fehler je Schalter: F.linkFehler, F.passwortFehler, F.mailFehler
          setSession: async () => {
            F.log.push({ auth: "setSession" });
            if (F.linkFehler) return { data: { user: null, session: null }, error: F.linkFehler };
            const k = (F.konten || []).find((x) => x.id === F.linkKonto) || (F.konten || [])[0] || {};
            F.session = { user: { id: k.id, email: k.email } };
            return { data: { user: F.session.user, session: F.session }, error: null };
          },
          updateUser: async () => { F.log.push({ auth: "updateUser" }); return F.passwortFehler ? { data: {}, error: F.passwortFehler } : { data: { user: F.session && F.session.user }, error: null }; }, // das Passwort selbst nie festhalten
          resetPasswordForEmail: async (email, opt) => { F.log.push({ auth: "resetPasswordForEmail", redirectTo: opt && opt.redirectTo }); return { data: {}, error: F.mailFehler || null }; },
          signOut: async (opt) => { F.log.push({ auth: "signOut", scope: (opt && opt.scope) || "global" }); F.session = null; return { error: null }; },
          onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        },
      };
    },
  };
})();
