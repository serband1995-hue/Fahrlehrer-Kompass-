// Reine Logik (ohne Deno), damit scripts/papierkorb-dateien-test.mjs sie prüfen kann.
export const BUCKET = "schueler-dokumente";
export const JE_LAUF = 40; // die Pfade stehen in der Adresse der Abfrage: klein halten

// deno-lint-ignore no-explicit-any
export async function aufraeumen(supa: any): Promise<{ geloescht: number; behalten: number; fehler?: string }> {
  const { data: liste, error } = await supa.from("sd_datei_muell").select("pfad").order("erfasst_am").limit(JE_LAUF);
  if (error) return { geloescht: 0, behalten: 0, fehler: "Merkliste nicht lesbar" };
  const pfade: string[] = (liste || []).map((z: { pfad: string }) => z.pfad);
  if (!pfade.length) return { geloescht: 0, behalten: 0 };
  // Gibt es wieder eine Zeile zu dem Pfad (z. B. aus einer Sicherung), bleibt die Datei. Lesefehler: gar nichts löschen.
  const { data: noch, error: e2 } = await supa.from("schueler_dokumente").select("pfad").in("pfad", pfade);
  if (e2) return { geloescht: 0, behalten: 0, fehler: "Dokumente nicht lesbar" };
  const lebt = new Set((noch || []).map((z: { pfad: string }) => z.pfad));
  const weg = pfade.filter((p) => !lebt.has(p));
  if (weg.length) {
    // Schon fehlende Dateien (im Büro direkt mitgelöscht) meldet die Schnittstelle nicht als Fehler.
    const { error: e3 } = await supa.storage.from(BUCKET).remove(weg);
    if (e3) return { geloescht: 0, behalten: lebt.size, fehler: "Dateien nicht gelöscht" }; // Merkliste bleibt, nächster Lauf versucht es wieder
  }
  const { error: e4 } = await supa.from("sd_datei_muell").delete().in("pfad", pfade);
  if (e4) return { geloescht: weg.length, behalten: lebt.size, fehler: "Merkliste nicht geleert" };
  return { geloescht: weg.length, behalten: lebt.size };
}
