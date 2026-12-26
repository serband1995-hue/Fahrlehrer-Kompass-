-- Abzug der Zugriffsregeln (RLS) und Trigger der Kompass-Datenbank (Projekt oectrvkjunntzsggyhxv), NUR ZUM LESEN.
-- Stand: 21.11.2026, nach Migration 20261121_zugang_01. Nicht ausführen – die Datenbank ist die Quelle.
-- Zweck (Fable-Prüfung 21.11.2026): Prüfer ohne Datenbank-Zugang sollen sehen, wer was lesen und schreiben darf.
-- Bei jeder Migration, die Rechte ändert, neu ziehen (lesend, z. B. per Supabase-Werkzeug):
--   select format('create policy %I on %I.%I as %s for %s to %s ...', ...) from pg_policies where schemaname in ('public','storage');
--   select pg_get_triggerdef(oid) from pg_trigger where not tgisinternal;
-- Hilfsfunktionen: is_super_admin(uid) / is_fahrschule_admin(uid) / is_buero(uid) = Rolle in profiles;
--   my_fahrschule_id() = fahrschule_id des Angemeldeten. Rolle 'entfernt' (gelöschter Zugang) erfüllt keine davon.
-- W18 (Migration 20261130_w18_01, aus der Datei nachgetragen, nicht live gezogen): 14 Büro-/Leitungsregeln prüfen die Rolle jetzt auch im
--   WITH CHECK (= USING). Vorher konnte jeder Fahrlehrer Zeilen mit der fahrlehrer_id eines Kollegen anlegen (Einfügen prüft nur WITH CHECK).
-- R1/T2 (Migration 20261220_r1_t2_01, aus der Datei nachgetragen, nicht live gezogen): keine Zugriffsregeln (RLS) geändert. Neu: Spalte schueler.archiv_auto_pt (uuid, Merker),
--   Auslöser trg_pt_archiv_auto / trg_pt_archiv_auto_del auf pruefungstermine (security definer, rufen archiv_auto_pruefen), trg_schueler_archiv_auto_testfahrt (B197) und
--   trg_schueler_archiv_merker_leeren (before update auf schueler). schueler_buero_felder_schutz lässt inaktiv_seit/archiv_auto_pt durch, wenn kompass.archiv_auto = '1'
--   (nur innerhalb von archiv_auto_pruefen gesetzt, am Ende zurückgenommen); archiv_auto_pt darf ein Fahrlehrer nie selbst ändern. Funktionen ohne EXECUTE für anon/authenticated.
-- R2 T4 (Migration 20261221_r2_t4_01, NUR als Datei nachgetragen, NICHT live): Dokumente am Schüler. Neu: privater Bucket schueler-dokumente (10 MB, PDF/JPG/PNG/HEIC/WebP),
--   Tabelle schueler_dokumente (RLS an). Lesen/Anlegen/Ändern = zm_darf(fahrschule_id) (aktives Konto, Büro/Leitung der EIGENEN Fahrschule oder Super-Admin; Fahrlehrer und anon nichts);
--   Löschen = sd_leitung(fahrschule_id) (nur Leitung/Super-Admin) und nur aus dem Papierkorb (geloescht_am nicht leer). Ändern darf nur Name, Art, Papierkorb (Auslöser sd_nur_name_art_papierkorb).
--   storage.objects (nur bucket_id = schueler-dokumente): lesen/hochladen = zm_darf(erstes Pfadsegment = Fahrschule), Pfad genau <fahrschule>/<schüler>/<datei>; löschen = sd_datei_loeschbar (Waise: Büro/Leitung; mit Zeile: Leitung, nur Papierkorb; Hilfsfunktion sd_leitung); kein UPDATE.
-- R2/T3 (Migration 20261221_r2_t3_01, aus der Datei nachgetragen, nicht live gezogen): Nachbesetzung bei Absage. Neu: Tabellen nachbesetzung_angebote und
--   nachbesetzung_empfaenger (RLS an). anon: kein Recht. authenticated: nur SELECT (Büro und Leitung der Fahrschule, Fahrlehrer des Termins, Super-Admin);
--   die Empfänger-Zeilen (Name, E-Mail) lesen nur Büro, Leitung, Super-Admin, nicht der Fahrlehrer; die Spalte token ist für authenticated NICHT lesbar (Spaltenrecht). Schreiben nur über Funktionen: nachbesetzung_anlegen/ansehen/annehmen/
--   abschliessen/freigeben/aufraeumen nur für die Service-Rolle (Edge Function public-booking); nachbesetzung_zurueckziehen zusätzlich für authenticated
--   (prüft Rolle und Fahrschule selbst). „Wer zuerst“: nachbesetzung_annehmen sperrt die Zeile des Angebots (FOR UPDATE), dazu ein eindeutiger Index
--   „höchstens ein Gewinner je Angebot“.
-- R2/T2 (Migration 20261221_r2_t2_01, aus der Datei nachgetragen, nicht live gezogen): Online-Anmeldung. Drei neue Tabellen, RLS an, anon KEIN Zugriff (revoke all).
--   * anmelde_links (ein Link je Fahrschule, standardmäßig aus): SELECT nur zm_darf(fahrschule_id) (Büro/Leitung der eigenen Fahrschule, Super-Admin); Schreiben nur über
--     die Funktionen anmeldung_link_holen/_schalten/_erneuern (security definer, prüfen zm_darf). Kein INSERT/UPDATE/DELETE-Recht für Clients.
--   * anmeldungen: SELECT und UPDATE für zm_darf(fahrschule_id) (USING und WITH CHECK, Rolle also auch beim Schreiben geprüft); KEIN INSERT (nur Edge Function public-anmeldung mit
--     Service-Rolle), KEIN DELETE (Papierkorb: status 'abgelehnt' + geloescht_am). Auslöser trg_anmeldungen_schutz hält fahrschule_id, eingegangen_am, ip_hash, datenschutz_am fest.
--   * anmelde_vertraege: SELECT für zm_darf; Anlegen nur über anmeldung_vertrag_vorbereiten (security definer; solange vertrag_fuer_alle() = false nur Super-Admin),
--     Unterschriften schreibt nur die Edge Function. Links bestehen aus Zufalls-Schlüsseln, gespeichert wird nur der SHA-256-Hash.
--   * anmeldung_ip_aufraeumen(): ohne EXECUTE für anon/authenticated (nur Service-Rolle).
-- W20 (Migrationen 20261201_w20_01/_02, aus der Datei nachgetragen, nicht live gezogen):
--   * Tabellenrechte: anon hat auf KEINER Tabelle/Sicht in public mehr Rechte, ausser SELECT auf quiz_raeume/quiz_spieler (Quiz ohne
--     Konto, Realtime). anon und authenticated haben nirgends TRUNCATE/TRIGGER/REFERENCES. authenticated behaelt SELECT/INSERT/UPDATE/
--     DELETE wie vorher; RLS-Regeln unveraendert. Kuenftige Tabellen der Rolle postgres: nichts fuer anon (ausdruecklich GRANTen).
--     Vorher-Stand in sicherung.w20_rechte_vorher. Funktionen (EXECUTE) nicht angefasst.
--   * Buero-Sitzungen: bis zu 5 je Person gleichzeitig (aelteste endet), PIN aendern beendet die anderen Sitzungen der Person,
--     taeglicher pg_cron-Auftrag buero_sitzungen_aufraeumen. buero_neue_sitzung nur intern (kein EXECUTE fuer anon/authenticated).
-- W28 (Migration 20261206_w28_01, eingespielt 28.11.2026 als Version 20261128035729, Stand 69ceb87): kalender_termine hat jetzt
--   11 Regeln (7 bestehende + 4 RESTRICTIVE „W28 Buero-Termine … nur Buero und Leitung“, select/insert/update/delete, to public):
--   not termin_art_nur_buero(art) or (select darf_buero_termine()). darf_buero_termine() = is_buero(auth.uid()) or
--   is_fahrschule_admin(auth.uid()) or is_super_admin(auth.uid()) (dieselben Hilfsfunktionen wie die bestehenden Regeln).
--   Arten vortest/simulator/beratung/mpu nur fuer Buero, Leitung und Super-Admin; Fahrlehrer koennen sie weder lesen noch
--   schreiben. Andere Arten unveraendert. Rueckweg: supabase/rueckweg/20261206_w28_01_rueckweg.sql
-- W34 (Migration 20261207_w34_01, aus der Datei nachgetragen, eingespielt 30.11.2026): Fahrzeuge für alle.
--   * fahrschule_fahrzeuge.fahrlehrer_ids uuid[] (Standard leer): welche Fahrlehrer das Auto fahren. Schreiben wie bisher nur Büro,
--     Leitung, Super-Admin (bestehende Regeln „Buero/Leitung verwaltet Fahrzeuge“ unverändert, keine neue Regel).
--   * fs_fahrzeug_belegung(p_von date, p_bis date) SECURITY DEFINER, EXECUTE nur authenticated (nie anon): Belegung ALLER Termine der
--     eigenen Fahrschule (k6_meine_fahrschule()) für jeden aktiven Zugang. Nur id, Datum, Zeit, Art, Auto, Fahrlehrer-ID/-Name, eigen;
--     KEINE Schülerspalten, keine Nur-Büro-Arten (W28), keine gelöschten/abgebrochenen; höchstens 62 Tage je Aufruf. Die Regeln für
--     kalender_termine bleiben: ein Fahrlehrer liest fremde Zeilen weiterhin nicht.
--   * fahrzeug_buchung_info(p_fahrzeug uuid) SECURITY DEFINER, EXECUTE anon + authenticated (öffentliche Buchungsseite): nur Autoname, Typ
--     und je zugeordnetem aktivem Fahrlehrer (nicht „ohne App“, mit Link-Namen) Vorname + slug. Seit W37b (20261208_w37b_01) zählt eine
--     Leitung (fahrschule_admin) nur mit profiles.faehrt_selbst; vorher jede Leitung. Unbekanntes/entferntes Auto → null.
-- W35 (Migration 20261207_w35_01, aus der Datei nachgetragen, eingespielt 30.11.2026): neue Tabelle fs_strecken (Strecken per GPS).
--   4 Regeln: lesen = gleiche Fahrschule (fs_strecken_meine_fahrschule(): aktives Konto, nicht „entfernt“) oder Super-Admin;
--   anlegen = gleiche Fahrschule (oder Super-Admin) und verfasser_id = auth.uid(); ändern/löschen = gleiche Fahrschule und
--   (Verfasser oder fs_strecken_darf_verwalten(): Büro/Super-Admin seit W37b_02 (vorher auch Leitung), aktiv) oder Super-Admin. anon: keine Rechte.
--   Trigger trg_fs_strecken_schutz (BEFORE INSERT OR UPDATE): Verfasser/Vorname/Datum vom Server, Fahrschule/Verfasser/Erstelldatum fest,
--   Markierungen nur mit Feldern typ/lat/lon/m/notiz(≤140)/bis. Nur Datum, keine Uhrzeit. Rückweg: supabase/rueckweg/20261207_w35_01_rueckweg.sql
-- W37b (Migration 20261208_w37b_01_auto_link_leitung.sql, eingespielt am 01.12.2026): ersetzt nur fahrzeug_buchung_info
--   (gleiche Signatur und Rechte): Leitung nur mit faehrt_selbst buchbar, wie fs_kollegen/Urlaub. Rückweg: supabase/rueckweg/20261208_w37b_01_rueckweg.sql
-- W37b S1 (Migration 20261208_w37b_02_strecken_leitung_ansehen.sql, eingespielt am 01.12.2026): fs_strecken_darf_verwalten()
--   nur noch buero und super_admin (ohne fahrschule_admin). Leitung sieht Strecken nur an; ändern/löschen: Verfasser, Büro, Super-Admin.
--   Rückweg: supabase/rueckweg/20261208_w37b_02_rueckweg.sql
-- R2n (Migration 20261222_r2n_01, NUR als Datei nachgetragen, NICHT live): public_bookings.schueler_id; Auslöser trg_buchung_ueberlappung (BEFORE INSERT,
--   keine überlappenden bestätigten Buchungen je Fahrlehrer und Tag, außer lc_termin_id/art gesetzt); neue Regel „Super Admin liest Buchungen“ (select).
-- R4_a (Migration 20261223_r4_a_01, NUR als Datei nachgetragen, NICHT live): public_bookings.absage_std/absage_ab (zugesagte Absagefrist),
--   fahrschule_pakete.serientermine. Keine neuen Regeln, Rechte oder Auslöser. Rückweg: supabase/rueckweg/20261223_r4_a_01_rueckweg.sql
-- Wichtig zu wissen:
--   * profiles: jeder darf sein EIGENES Profil ändern („Eigenes Profil ändern“). Rolle, Fahrschule, E-Mail, aktiv
--     (und ab Migration 20261121_zugang_02 faehrt_selbst) schützt der Trigger profil_schutz (nur Super-Admin oder Server).
--   * Schreibregeln prüfen NICHT profiles.aktiv: Ein gesperrter Zugang mit noch gültigem Anmelde-Token (bis ~1 h)
--     kann eigene Zeilen noch ändern. Gelöschte Zugänge sind zusätzlich im Anmeldekonto gebannt.

-- ===== Trigger =====
CREATE TRIGGER trg_fc_abgaben_bearbeiter BEFORE INSERT ON public.fc_abgaben FOR EACH ROW EXECUTE FUNCTION fc_abgaben_bearbeiter();
CREATE TRIGGER trg_pruefung_verschiebung_schutz BEFORE UPDATE ON public.kalender_pruefungen FOR EACH ROW EXECUTE FUNCTION termin_verschiebung_schutz();
-- W13 (Migration 20261125_w13_01, aus der Datei nachgetragen): neue Spalte buero_fc_anzahl (vom Büro gewählte Zahl der
-- Fahrchecks). buero_fc_status / buero_fc_anzahl / buero_fc_nachgereicht_am ändern nur Büro, Leitung, Super-Admin (sonst bleibt
-- der alte Wert still stehen; neuer Termin startet „offen“ ohne Zahl). Ändert ein Fahrlehrer an einer abgehakten Stunde
-- Vermerk (payload.fc), Uhrzeit, Art oder Schüler, springt der Haken auf „offen“ zurück; Zahl und Nachreich-Datum werden geleert.
-- Für alle: ohne „abgegeben“ keine Zahl.
CREATE TRIGGER trg_termin_c_fc_haken BEFORE INSERT OR UPDATE ON public.kalender_termine FOR EACH ROW EXECUTE FUNCTION termin_fc_haken_schutz();
-- W44 (Migration 20261209_w44_01): hält kalender_termine.fahrzeug_id (Verbindung zum Auto) und den Text fahrzeug zusammen.
CREATE TRIGGER trg_fahrzeug_name_nachziehen AFTER UPDATE OF name ON public.fahrschule_fahrzeuge FOR EACH ROW EXECUTE FUNCTION fahrzeug_name_nachziehen(); -- künftige verbundene Termine bekommen den neuen Namen als Text
CREATE TRIGGER trg_termin_d_fahrzeug BEFORE INSERT OR UPDATE ON public.kalender_termine FOR EACH ROW EXECUTE FUNCTION termin_fahrzeug_verbinden();
CREATE TRIGGER trg_termin_entfernt_schutz BEFORE UPDATE ON public.kalender_termine FOR EACH ROW EXECUTE FUNCTION termin_entfernt_schutz();
CREATE TRIGGER trg_termin_verschiebung_schutz BEFORE UPDATE ON public.kalender_termine FOR EACH ROW EXECUTE FUNCTION termin_verschiebung_schutz();
-- ab Migration 20261123_k8_01 (Sperre bei offener Zahlung):
CREATE TRIGGER trg_termin_zx_zahlung BEFORE INSERT OR UPDATE ON public.kalender_termine FOR EACH ROW EXECUTE FUNCTION termin_zahlung_sperre();
-- P7 (Migration 20261222_p7_01, aus der Datei nachgetragen): Gelöscht = höchstens 7 Tage im Papierkorb, dann endgültig weg, OHNE Ausnahme
-- (auch gefahren/unterschrieben; ersetzt die Frist und das Archiv unten). papierkorb_leeren() wie bisher aufrufbar.
-- termine_endgueltig_loeschen(text[]) / anmeldungen_endgueltig_loeschen(uuid[]): authenticated, je Zeile zm_darf(fahrschule_id), nur Papierkorb.
-- termine_endgueltig_weg(text[]): authenticated, nur eigene Fahrschule, liefert Kennungen. papierkorb_rest_leeren(): nur Zeitplan.
-- sd_datei_muell: RLS an, keine Regel, nur Service-Rolle (select, delete); Auslöser sd_datei_merken AFTER DELETE ON schueler_dokumente.
-- K7 (Migration 20261123_k7_01): Papierkorb. geloescht_am setzt nur der Server; gelaufene/unterschriebene Nachweis-Stunden
-- bekommen beim Löschen payload.storno (nie endgültig weg). papierkorb_leeren() (security definer, Büro/Leitung/Super-Admin
-- nur eigene Fahrschule, pg_cron alle) löscht endgültig nur nach der Frist der Fahrschule (W11 20261128: papierkorb.tage 7–90, Vorgabe 30) im Papierkorb, ohne Storno, nie unterschrieben.
CREATE TRIGGER trg_termin_zy_papierkorb BEFORE INSERT OR UPDATE ON public.kalender_termine FOR EACH ROW EXECUTE FUNCTION termin_papierkorb();
-- K9 (Migration 20261123_k9_01, nach der Datei nachgetragen, nicht live gezogen): Verfasser/Zeit/PIN-Person setzt der Server,
-- Rückdatieren nur Super-Admin, Paket muss zur eigenen Fahrschule gehören.
CREATE TRIGGER fahrschule_preise_schutz BEFORE INSERT ON public.fahrschule_preise FOR EACH ROW EXECUTE FUNCTION fahrschule_preise_schutz();
-- Paket-Baukasten (Migration 20261124_paket_01, aus der Datei nachgetragen): Vorlagen bekommen Zeit/Bearbeiter vom Server;
-- verkaufte Pakete bleiben fest (nur „storniert“ ändert sich), Gesamtpreis rechnet der Server, Spur ins aenderungsprotokoll.
CREATE TRIGGER fahrschule_pakete_stempel BEFORE INSERT OR UPDATE ON public.fahrschule_pakete FOR EACH ROW EXECUTE FUNCTION fahrschule_pakete_stempel();
CREATE TRIGGER schueler_pakete_schutz BEFORE INSERT OR UPDATE ON public.schueler_pakete FOR EACH ROW EXECUTE FUNCTION schueler_pakete_schutz();
CREATE TRIGGER schueler_pakete_spur AFTER INSERT OR UPDATE ON public.schueler_pakete FOR EACH ROW EXECUTE FUNCTION schueler_pakete_spur();
-- Auftrag 4 Zahlungsmail (Migration 20261124_zm_01, aus der Datei nachgetragen, nicht live gezogen): Verfasser/Zeit/PIN-Person
-- setzt der Server, IBAN-Prüfziffer, Texte ohne Steuerzeichen, „echt“ nur mit Kontoinhaber+IBAN; jede Änderung in aenderungsprotokoll.
CREATE TRIGGER fahrschule_zahlungsdaten_schutz BEFORE INSERT OR UPDATE ON public.fahrschule_zahlungsdaten FOR EACH ROW EXECUTE FUNCTION fahrschule_zahlungsdaten_schutz();
CREATE TRIGGER fahrschule_zahlungsdaten_spur AFTER INSERT OR UPDATE ON public.fahrschule_zahlungsdaten FOR EACH ROW EXECUTE FUNCTION fahrschule_zahlungsdaten_spur();
CREATE TRIGGER trg_profil_schutz BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION profil_schutz();
CREATE TRIGGER trg_akademie_sync AFTER INSERT OR DELETE OR UPDATE ON public.schueler FOR EACH STATEMENT EXECUTE FUNCTION akademie_sync_anstossen();
CREATE TRIGGER trg_schueler_bogen_entfernen BEFORE INSERT OR UPDATE ON public.schueler FOR EACH ROW EXECUTE FUNCTION schueler_bogen_entfernen();
CREATE TRIGGER trg_schueler_buero_felder_schutz BEFORE INSERT OR UPDATE ON public.schueler FOR EACH ROW EXECUTE FUNCTION schueler_buero_felder_schutz();
CREATE TRIGGER trg_schueler_protokoll AFTER UPDATE ON public.schueler FOR EACH ROW EXECUTE FUNCTION schueler_protokoll();
CREATE TRIGGER trg_schueler_verschiebung_schutz BEFORE UPDATE ON public.schueler FOR EACH ROW EXECUTE FUNCTION schueler_verschiebung_schutz();
-- ab Migration 20261123_k8_01: zahlung_gesperrt_* nur Büro/Leitung/Super-Admin; Spur ins aenderungsprotokoll; Online-Buchung gesperrter Schüler neutral abgewiesen
CREATE TRIGGER trg_schueler_zahlung_schutz BEFORE INSERT OR UPDATE ON public.schueler FOR EACH ROW EXECUTE FUNCTION schueler_zahlung_schutz();
CREATE TRIGGER trg_schueler_zahlung_spur AFTER UPDATE ON public.schueler FOR EACH ROW EXECUTE FUNCTION schueler_zahlung_spur();
CREATE TRIGGER trg_buchung_zahlung_sperre BEFORE INSERT ON public.public_bookings FOR EACH ROW EXECUTE FUNCTION buchung_zahlung_sperre();
CREATE TRIGGER trg_aufgaben_bearbeiter BEFORE INSERT OR UPDATE ON public.schueler_aufgaben FOR EACH ROW EXECUTE FUNCTION notizen_bearbeiter();
CREATE TRIGGER trg_aufgaben_von_person BEFORE INSERT OR UPDATE ON public.schueler_aufgaben FOR EACH ROW EXECUTE FUNCTION aufgaben_von_person();
CREATE TRIGGER trg_notizen_bearbeiter BEFORE INSERT OR UPDATE ON public.schueler_notizen FOR EACH ROW EXECUTE FUNCTION notizen_bearbeiter();
CREATE TRIGGER trg_snapshots_server_zeit BEFORE INSERT OR UPDATE ON public.snapshots FOR EACH ROW EXECUTE FUNCTION snapshots_set_server_zeit();
CREATE TRIGGER theorie_dateien_grenze BEFORE INSERT ON public.theorie_dateien FOR EACH ROW EXECUTE FUNCTION theorie_dateien_grenze();
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- ===== Zugriffsregeln (RLS) =====
create policy "Protokoll lesen Buero Admin" on public.aenderungsprotokoll as PERMISSIVE for SELECT to authenticated
  using (((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id())));
create policy "Protokoll lesen Super Admin" on public.aenderungsprotokoll as PERMISSIVE for SELECT to authenticated
  using (is_super_admin(auth.uid()));
create policy "Personen lesen" on public.buero_personen as PERMISSIVE for SELECT to public
  using ((is_super_admin(auth.uid()) OR ((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id()))));
create policy "Fahrschule-Admin/Buero erstellt eigene Backups" on public.fahrschule_backups as PERMISSIVE for INSERT to public
  with check (((is_fahrschule_admin(auth.uid()) OR is_buero(auth.uid())) AND (fahrschule_id = my_fahrschule_id())));
create policy "Fahrschule-Admin/Buero sieht eigene Backups" on public.fahrschule_backups as PERMISSIVE for SELECT to public
  using (((is_fahrschule_admin(auth.uid()) OR is_buero(auth.uid())) AND (fahrschule_id = my_fahrschule_id())));
create policy "Super Admin alles - Backups" on public.fahrschule_backups as PERMISSIVE for ALL to public
  using (is_super_admin(auth.uid()));
create policy "Buero/Admin verwaltet Empfehlungen" on public.fahrschule_empfehlungen as PERMISSIVE for UPDATE to public
  using (((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id())))
  with check (((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id())));  -- ab 20261130_w18_01 (vorher nur fahrschule_id = my_fahrschule_id())
create policy "Fahrlehrer legt eigene Empfehlung an" on public.fahrschule_empfehlungen as PERMISSIVE for INSERT to public
  with check (((fahrschule_id = my_fahrschule_id()) AND (fahrlehrer_id = auth.uid()) AND (status = 'empfohlen') AND (betrag IS NULL)));  -- ab 20261124_rechte_03
create policy "Buero/Admin legt Empfehlungen an" on public.fahrschule_empfehlungen as PERMISSIVE for INSERT to public
  with check (((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id())));  -- ab 20261124_rechte_03
create policy "Fahrlehrer sieht Empfehlungen seiner Fahrschule" on public.fahrschule_empfehlungen as PERMISSIVE for SELECT to public
  using ((fahrschule_id = my_fahrschule_id()));
create policy "Fahrlehrer storniert eigene offene Empfehlung" on public.fahrschule_empfehlungen as PERMISSIVE for UPDATE to public
  using (((fahrlehrer_id = auth.uid()) AND (status = 'empfohlen'::text) AND (fahrschule_id = my_fahrschule_id())))
  with check (((fahrschule_id = my_fahrschule_id()) AND (status = 'storniert'::text)));
create policy "Super Admin alles - Empfehlungen" on public.fahrschule_empfehlungen as PERMISSIVE for ALL to public
  using (is_super_admin(auth.uid()));
create policy "Buero mit Verwalten-Recht verwaltet Fahrzeuge" on public.fahrschule_fahrzeuge as PERMISSIVE for ALL to public
  using ((is_buero(auth.uid()) AND (fahrschule_id = my_fahrschule_id()) AND buero_darf_verwalten(fahrschule_id)))
  with check ((is_buero(auth.uid()) AND (fahrschule_id = my_fahrschule_id()) AND buero_darf_verwalten(fahrschule_id)));
create policy "Fahrlehrer sieht Fahrzeuge seiner Fahrschule" on public.fahrschule_fahrzeuge as PERMISSIVE for SELECT to public
  using ((fahrschule_id = my_fahrschule_id()));
create policy "Fahrschule-Admin verwaltet eigene Fahrzeuge" on public.fahrschule_fahrzeuge as PERMISSIVE for ALL to public
  using ((is_fahrschule_admin(auth.uid()) AND (fahrschule_id = my_fahrschule_id())))
  with check ((is_fahrschule_admin(auth.uid()) AND (fahrschule_id = my_fahrschule_id())));  -- ab 20261130_w18_01 (vorher nur fahrschule_id = my_fahrschule_id())
create policy "Super Admin alles - Fahrzeuge" on public.fahrschule_fahrzeuge as PERMISSIVE for ALL to public
  using (is_super_admin(auth.uid()));
create policy "Fahrlehrer sieht Pakete seiner Fahrschule" on public.fahrschule_pakete as PERMISSIVE for SELECT to public
  using ((fahrschule_id = my_fahrschule_id()));
-- ab 20261124_paket_01 (Werkstatt 13, aus der Datei nachgetragen, nicht live gezogen): with check auch mit Rolle (vorher konnte
-- jeder Fahrlehrer Vorlagen anlegen); Büro darf anlegen und ändern, nicht löschen (Archiv = aktiv false).
create policy "Fahrschule-Admin verwaltet eigene Pakete" on public.fahrschule_pakete as PERMISSIVE for ALL to public
  using ((is_fahrschule_admin(auth.uid()) AND (fahrschule_id = my_fahrschule_id())))
  with check ((is_fahrschule_admin(auth.uid()) AND (fahrschule_id = my_fahrschule_id())));
create policy "Super Admin alles - Pakete" on public.fahrschule_pakete as PERMISSIVE for ALL to public
  using (is_super_admin(auth.uid()));
create policy "Buero legt Pakete an" on public.fahrschule_pakete as PERMISSIVE for INSERT to authenticated
  with check ((is_buero(auth.uid()) AND (fahrschule_id = k5_meine_fahrschule())));
create policy "Buero aendert Pakete" on public.fahrschule_pakete as PERMISSIVE for UPDATE to authenticated
  using ((is_buero(auth.uid()) AND (fahrschule_id = k5_meine_fahrschule())))
  with check ((is_buero(auth.uid()) AND (fahrschule_id = k5_meine_fahrschule())));
-- schueler_pakete (verkaufte Pakete, feste Kopie): kein DELETE; anon keine Rechte, authenticated select/insert/update.
-- Schreiben am besten über schueler_paket_verkaufen()/schueler_paket_aktivieren() (security invoker, Rolle geprüft, Schüler gesperrt).
create policy "Pakete Schueler lesen Buero Leitung" on public.schueler_pakete as PERMISSIVE for SELECT to authenticated
  using ((is_super_admin(auth.uid()) OR ((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = k5_meine_fahrschule()))));
create policy "Pakete Schueler lesen Fahrlehrer" on public.schueler_pakete as PERMISSIVE for SELECT to authenticated
  using ((EXISTS (SELECT 1 FROM schueler s WHERE ((s.id = schueler_pakete.schueler_id) AND (s.fahrlehrer_id = auth.uid())))));
create policy "Pakete Schueler verkaufen" on public.schueler_pakete as PERMISSIVE for INSERT to authenticated
  with check ((is_super_admin(auth.uid()) OR ((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = k5_meine_fahrschule()))));
create policy "Pakete Schueler stornieren" on public.schueler_pakete as PERMISSIVE for UPDATE to authenticated
  using ((is_super_admin(auth.uid()) OR ((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = k5_meine_fahrschule()))))
  with check ((is_super_admin(auth.uid()) OR ((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = k5_meine_fahrschule()))));
-- K9 fahrschule_preise (nach der Migration nachgetragen): kein UPDATE; anon keine Rechte, authenticated nur select/insert/delete.
create policy "Preise lesen Fahrschule" on public.fahrschule_preise as PERMISSIVE for SELECT to authenticated
  using (((fahrschule_id = k5_meine_fahrschule()) OR is_super_admin(auth.uid())));
create policy "Preise anlegen Buero Leitung" on public.fahrschule_preise as PERMISSIVE for INSERT to authenticated
  with check ((is_super_admin(auth.uid()) OR ((fahrschule_id = k5_meine_fahrschule()) AND COALESCE((is_fahrschule_admin(auth.uid()) OR is_buero(auth.uid())), false))));
create policy "Preise loeschen nur Super-Admin" on public.fahrschule_preise as PERMISSIVE for DELETE to authenticated
  using (is_super_admin(auth.uid()));
-- Auftrag 4 (nach der Migration nachgetragen): zm_darf(fs) = aktives Konto UND (Super-Admin ODER eigene Fahrschule als Büro/Leitung).
-- fahrschule_zahlungsdaten: anon nichts, authenticated nur select/insert/update, kein Löschen.
create policy "Zahlungsdaten lesen Buero Leitung" on public.fahrschule_zahlungsdaten as PERMISSIVE for SELECT to authenticated
  using (zm_darf(fahrschule_id));
create policy "Zahlungsdaten anlegen Buero Leitung" on public.fahrschule_zahlungsdaten as PERMISSIVE for INSERT to authenticated
  with check (zm_darf(fahrschule_id));
create policy "Zahlungsdaten aendern Buero Leitung" on public.fahrschule_zahlungsdaten as PERMISSIVE for UPDATE to authenticated
  using (zm_darf(fahrschule_id)) with check (zm_darf(fahrschule_id));
-- zahlungs_mails: nur lesen (authenticated select); schreiben nur zahlungs_mail_vorbereiten() (security definer: Rolle, Fahrschule,
-- Limit 5 je Schüler und Modus / 100 je Fahrschule in 24 h, Empfänger im Test NUR Test-Adresse) und die Edge-Funktion zahlungs-mail.
create policy "Zahlungsmails lesen Buero Leitung" on public.zahlungs_mails as PERMISSIVE for SELECT to authenticated
  using (zm_darf(fahrschule_id));
create policy "Fahrlehrer sieht Schichten seiner Fahrschule" on public.fahrschule_schichten as PERMISSIVE for SELECT to public
  using ((fahrschule_id = my_fahrschule_id()));
create policy "Fahrschule-Admin/Buero verwaltet Schichten" on public.fahrschule_schichten as PERMISSIVE for ALL to public
  using (((is_fahrschule_admin(auth.uid()) OR is_buero(auth.uid())) AND (fahrschule_id = my_fahrschule_id())))
  with check (((is_fahrschule_admin(auth.uid()) OR is_buero(auth.uid())) AND (fahrschule_id = my_fahrschule_id())));  -- ab 20261130_w18_01 (vorher nur fahrschule_id = my_fahrschule_id())
create policy "Super Admin alles - Schichten" on public.fahrschule_schichten as PERMISSIVE for ALL to public
  using (is_super_admin(auth.uid()));
create policy "Fahrlehrer loescht eigenes Tafelbild" on public.fahrschule_tafelbilder as PERMISSIVE for DELETE to public
  using (((fahrschule_id = my_fahrschule_id()) AND (erstellt_von = auth.uid())));
create policy "Fahrlehrer sieht Tafelbilder seiner Fahrschule" on public.fahrschule_tafelbilder as PERMISSIVE for SELECT to public
  using ((fahrschule_id = my_fahrschule_id()));
create policy "Fahrlehrer teilt eigenes Tafelbild" on public.fahrschule_tafelbilder as PERMISSIVE for INSERT to public
  with check (((fahrschule_id = my_fahrschule_id()) AND (erstellt_von = auth.uid())));  -- ab 20261124_rechte_01; Trigger trg_tafelbild_eigener_eintrag setzt erstellt_von/ersteller_name
create policy "Fahrschule-Admin/Buero verwaltet Tafelbilder" on public.fahrschule_tafelbilder as PERMISSIVE for ALL to public
  using (((is_fahrschule_admin(auth.uid()) OR is_buero(auth.uid())) AND (fahrschule_id = my_fahrschule_id())))
  with check (((is_fahrschule_admin(auth.uid()) OR is_buero(auth.uid())) AND (fahrschule_id = my_fahrschule_id())));  -- ab 20261130_w18_01 (vorher nur fahrschule_id = my_fahrschule_id())
create policy "Super Admin alles - Tafelbilder" on public.fahrschule_tafelbilder as PERMISSIVE for ALL to public
  using (is_super_admin(auth.uid()));
create policy "Fahrlehrer sieht Urlaub seiner Fahrschule" on public.fahrschule_urlaub as PERMISSIVE for SELECT to public
  using ((fahrschule_id = my_fahrschule_id()));
create policy "Fahrlehrer traegt eigenen Urlaub ein" on public.fahrschule_urlaub as PERMISSIVE for INSERT to public
  with check (((fahrschule_id = my_fahrschule_id()) AND (erstellt_von = auth.uid())));  -- ab 20261124_rechte_01; Trigger trg_urlaub_eigener_eintrag setzt erstellt_von/mitarbeiter_name (eigener Profilname)
create policy "Fahrschule-Admin/Buero verwaltet Urlaub" on public.fahrschule_urlaub as PERMISSIVE for ALL to public
  using (((is_fahrschule_admin(auth.uid()) OR is_buero(auth.uid())) AND (fahrschule_id = my_fahrschule_id())))
  with check (((is_fahrschule_admin(auth.uid()) OR is_buero(auth.uid())) AND (fahrschule_id = my_fahrschule_id())));  -- ab 20261130_w18_01 (vorher nur fahrschule_id = my_fahrschule_id())
create policy "Super Admin alles - Urlaub" on public.fahrschule_urlaub as PERMISSIVE for ALL to public
  using (is_super_admin(auth.uid()));
create policy "Eigene Fahrschule lesen" on public.fahrschulen as PERMISSIVE for SELECT to public
  using ((id = my_fahrschule_id()));
create policy "Super Admin alles" on public.fahrschulen as PERMISSIVE for ALL to public
  using (is_super_admin(auth.uid()));
create policy "FC-Abgaben Buero Admin anlegen" on public.fc_abgaben as PERMISSIVE for INSERT to authenticated
  with check (((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id()) AND (bestaetigt_von = auth.uid())));
create policy "FC-Abgaben Buero Admin lesen" on public.fc_abgaben as PERMISSIVE for SELECT to authenticated
  using (((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id())));
create policy "FC-Abgaben Fahrlehrer liest eigene" on public.fc_abgaben as PERMISSIVE for SELECT to authenticated
  using ((fahrlehrer_id = auth.uid()));
create policy "FC-Abgaben Super Admin anlegen" on public.fc_abgaben as PERMISSIVE for INSERT to authenticated
  with check ((is_super_admin(auth.uid()) AND (bestaetigt_von = auth.uid())));
create policy "FC-Abgaben Super Admin lesen" on public.fc_abgaben as PERMISSIVE for SELECT to authenticated
  using (is_super_admin(auth.uid()));
create policy "Buero loescht nicht endgueltig" on public.kalender_pruefungen as RESTRICTIVE for DELETE to public
  using ((NOT is_buero(auth.uid())));
create policy "Buero sieht und bearbeitet Pruefungen der Fahrschule" on public.kalender_pruefungen as PERMISSIVE for ALL to public
  using ((is_buero(auth.uid()) AND (fahrschule_id = my_fahrschule_id())))
  with check ((is_buero(auth.uid()) AND (fahrschule_id = my_fahrschule_id())));  -- ab 20261130_w18_01 (vorher nur fahrschule_id = my_fahrschule_id())
create policy "Fahrlehrer bearbeitet eigene Pruefungen" on public.kalender_pruefungen as PERMISSIVE for UPDATE to public
  using ((fahrlehrer_id = auth.uid()))
  with check ((fahrlehrer_id = auth.uid()));
create policy "Fahrlehrer legt eigene Pruefungen an" on public.kalender_pruefungen as PERMISSIVE for INSERT to public
  with check (((fahrlehrer_id = auth.uid()) AND (fahrschule_id = my_fahrschule_id())));
create policy "Fahrlehrer sieht eigene Pruefungen" on public.kalender_pruefungen as PERMISSIVE for SELECT to public
  using ((fahrlehrer_id = auth.uid()));
create policy "Fahrschule-Admin verwaltet eigene Pruefungen" on public.kalender_pruefungen as PERMISSIVE for ALL to public
  using ((is_fahrschule_admin(auth.uid()) AND (fahrschule_id = my_fahrschule_id())))
  with check ((is_fahrschule_admin(auth.uid()) AND (fahrschule_id = my_fahrschule_id())));  -- ab 20261130_w18_01 (vorher nur fahrschule_id = my_fahrschule_id())
create policy "Super Admin alles - Pruefungen" on public.kalender_pruefungen as PERMISSIVE for ALL to public
  using (is_super_admin(auth.uid()));
create policy "Buero loescht nicht endgueltig" on public.kalender_termine as RESTRICTIVE for DELETE to public
  using ((NOT is_buero(auth.uid())));
create policy "Buero sieht und bearbeitet Termine der Fahrschule" on public.kalender_termine as PERMISSIVE for ALL to public
  using ((is_buero(auth.uid()) AND (fahrschule_id = my_fahrschule_id())))
  with check ((is_buero(auth.uid()) AND (fahrschule_id = my_fahrschule_id())));  -- ab 20261130_w18_01 (vorher nur fahrschule_id = my_fahrschule_id())
create policy "Fahrlehrer bearbeitet eigene Termine" on public.kalender_termine as PERMISSIVE for UPDATE to public
  using ((fahrlehrer_id = auth.uid()))
  with check ((fahrlehrer_id = auth.uid()));
create policy "Fahrlehrer legt eigene Termine an" on public.kalender_termine as PERMISSIVE for INSERT to public
  with check (((fahrlehrer_id = auth.uid()) AND (fahrschule_id = my_fahrschule_id())));
create policy "Fahrlehrer sieht eigene Termine" on public.kalender_termine as PERMISSIVE for SELECT to public
  using ((fahrlehrer_id = auth.uid()));
create policy "Fahrschule-Admin verwaltet eigene Termine" on public.kalender_termine as PERMISSIVE for ALL to public
  using ((is_fahrschule_admin(auth.uid()) AND (fahrschule_id = my_fahrschule_id())))
  with check ((is_fahrschule_admin(auth.uid()) AND (fahrschule_id = my_fahrschule_id())));  -- ab 20261130_w18_01 (vorher nur fahrschule_id = my_fahrschule_id())
create policy "Super Admin alles - Termine" on public.kalender_termine as PERMISSIVE for ALL to public
  using (is_super_admin(auth.uid()));
create policy lc_eingang_admin on public.lc_eingang as PERMISSIVE for ALL to authenticated
  using (is_super_admin(auth.uid())) with check (is_super_admin(auth.uid()));
create policy lc_zuordnung_admin on public.lc_zuordnung as PERMISSIVE for ALL to authenticated
  using (is_super_admin(auth.uid())) with check (is_super_admin(auth.uid()));
create policy "Buero sieht Profile der Fahrschule" on public.profiles as PERMISSIVE for SELECT to authenticated
  using ((is_buero(auth.uid()) AND (fahrschule_id = my_fahrschule_id())));
create policy "Eigenes Profil lesen" on public.profiles as PERMISSIVE for SELECT to public
  using ((auth.uid() = id));
create policy "Eigenes Profil ändern" on public.profiles as PERMISSIVE for UPDATE to public
  using ((auth.uid() = id));
create policy "Fahrschule-Admin sieht eigene Fahrlehrer" on public.profiles as PERMISSIVE for SELECT to public
  using ((is_fahrschule_admin(auth.uid()) AND (fahrschule_id = my_fahrschule_id())));
create policy "Fahrschule-Admin verwaltet eigene Fahrlehrer" on public.profiles as PERMISSIVE for UPDATE to public
  using ((is_fahrschule_admin(auth.uid()) AND (fahrschule_id = my_fahrschule_id()) AND (rolle = 'fahrlehrer'::text)))
  with check (((fahrschule_id = my_fahrschule_id()) AND (rolle = 'fahrlehrer'::text)));
create policy "Super Admin alles lesen" on public.profiles as PERMISSIVE for SELECT to public
  using (is_super_admin(auth.uid()));
create policy "Super Admin alles ändern" on public.profiles as PERMISSIVE for ALL to public
  using (is_super_admin(auth.uid()));
create policy "Buero loescht nicht endgueltig" on public.provisionen as RESTRICTIVE for DELETE to public
  using ((NOT is_buero(auth.uid())));
create policy "Buero sieht und bearbeitet Provisionen der Fahrschule" on public.provisionen as PERMISSIVE for ALL to public
  using ((is_buero(auth.uid()) AND (fahrschule_id = my_fahrschule_id())))
  with check ((is_buero(auth.uid()) AND (fahrschule_id = my_fahrschule_id())));  -- ab 20261130_w18_01 (vorher nur fahrschule_id = my_fahrschule_id())
create policy "Fahrlehrer sieht eigene Provisionen" on public.provisionen as PERMISSIVE for SELECT to public
  using ((fahrlehrer_id = auth.uid()));
create policy "Fahrschule-Admin verwaltet eigene Provisionen" on public.provisionen as PERMISSIVE for ALL to public
  using ((is_fahrschule_admin(auth.uid()) AND (fahrschule_id = my_fahrschule_id())))
  with check ((is_fahrschule_admin(auth.uid()) AND (fahrschule_id = my_fahrschule_id())));  -- ab 20261130_w18_01 (vorher nur fahrschule_id = my_fahrschule_id())
create policy "Super Admin alles - Provisionen" on public.provisionen as PERMISSIVE for ALL to public
  using (is_super_admin(auth.uid()));
create policy "Pruefungstermine Buero Admin" on public.pruefungstermine as PERMISSIVE for ALL to authenticated
  using (((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id())))
  with check (((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id())));
create policy "Pruefungstermine Fahrlehrer lesen" on public.pruefungstermine as PERMISSIVE for SELECT to authenticated
  using ((fahrlehrer_id = auth.uid()));
create policy "Pruefungstermine Super Admin" on public.pruefungstermine as PERMISSIVE for ALL to authenticated
  using (is_super_admin(auth.uid())) with check (is_super_admin(auth.uid()));
create policy "Buero Admin lesen Buchungen der Fahrschule" on public.public_bookings as PERMISSIVE for SELECT to authenticated
  using (((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (EXISTS ( SELECT 1 FROM profiles p
    WHERE ((p.id = public_bookings.fahrlehrer_id) AND (p.fahrschule_id = my_fahrschule_id()))))));
create policy "Nachbesetzung Angebote lesen" on public.nachbesetzung_angebote as PERMISSIVE for SELECT to authenticated
  using ((is_super_admin(auth.uid()) OR ((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id())) OR (fahrlehrer_id = auth.uid())));
create policy "Nachbesetzung Empfaenger lesen" on public.nachbesetzung_empfaenger as PERMISSIVE for SELECT to authenticated
  using ((is_super_admin(auth.uid()) OR ((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id()))));
create policy fahrlehrer_liest_eigene_bookings on public.public_bookings as PERMISSIVE for SELECT to public
  using ((auth.uid() = fahrlehrer_id));
create policy fahrlehrer_updated_eigene_bookings on public.public_bookings as PERMISSIVE for UPDATE to public
  using ((auth.uid() = fahrlehrer_id)) with check ((auth.uid() = fahrlehrer_id));
create policy user_manages_eigene_subscriptions on public.push_subscriptions as PERMISSIVE for ALL to public
  using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "quiz_raeume lesen" on public.quiz_raeume as PERMISSIVE for SELECT to anon, authenticated using (true);
create policy "quiz_spieler lesen" on public.quiz_spieler as PERMISSIVE for SELECT to anon, authenticated using (true);
create policy "Buero loescht nicht endgueltig" on public.schueler as RESTRICTIVE for DELETE to public
  using ((NOT is_buero(auth.uid())));
create policy "Buero sieht und bearbeitet Schueler der Fahrschule" on public.schueler as PERMISSIVE for ALL to public
  using ((is_buero(auth.uid()) AND (fahrschule_id = my_fahrschule_id())))
  with check ((is_buero(auth.uid()) AND (fahrschule_id = my_fahrschule_id())));  -- ab 20261130_w18_01 (vorher nur fahrschule_id = my_fahrschule_id())
create policy "Fahrlehrer bearbeitet eigene Schueler" on public.schueler as PERMISSIVE for UPDATE to public
  using ((fahrlehrer_id = auth.uid())) with check ((fahrlehrer_id = auth.uid()));
create policy "Fahrlehrer legt eigene Schueler an" on public.schueler as PERMISSIVE for INSERT to public
  with check (((fahrlehrer_id = auth.uid()) AND (fahrschule_id = my_fahrschule_id())));
create policy "Fahrlehrer sieht eigene Schueler" on public.schueler as PERMISSIVE for SELECT to public
  using ((fahrlehrer_id = auth.uid()));
create policy "Fahrschule-Admin verwaltet eigene Schueler" on public.schueler as PERMISSIVE for ALL to public
  using ((is_fahrschule_admin(auth.uid()) AND (fahrschule_id = my_fahrschule_id())))
  with check ((is_fahrschule_admin(auth.uid()) AND (fahrschule_id = my_fahrschule_id())));  -- ab 20261130_w18_01 (vorher nur fahrschule_id = my_fahrschule_id())
create policy "Super Admin alles - Schueler" on public.schueler as PERMISSIVE for ALL to public
  using (is_super_admin(auth.uid()));
create policy "Aufgaben Buero und Leitung" on public.schueler_aufgaben as PERMISSIVE for ALL to public
  using (((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id())))
  with check (((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id())));
create policy "Aufgaben Super Admin" on public.schueler_aufgaben as PERMISSIVE for ALL to public
  using (is_super_admin(auth.uid())) with check (is_super_admin(auth.uid()));
create policy "Gelesen Buero loescht" on public.schueler_notiz_gelesen as PERMISSIVE for DELETE to authenticated
  using ((is_super_admin(auth.uid()) OR (EXISTS ( SELECT 1 FROM schueler_notizen n
    WHERE ((n.id = schueler_notiz_gelesen.notiz_id) AND (is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (n.fahrschule_id = my_fahrschule_id()))))));
create policy "Gelesen Buero sieht" on public.schueler_notiz_gelesen as PERMISSIVE for SELECT to authenticated
  using ((EXISTS ( SELECT 1 FROM schueler_notizen n
    WHERE ((n.id = schueler_notiz_gelesen.notiz_id) AND (is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (n.fahrschule_id = my_fahrschule_id())))));
create policy "Gelesen Fahrlehrer eigene" on public.schueler_notiz_gelesen as PERMISSIVE for SELECT to authenticated
  using ((fahrlehrer_id = auth.uid()));
create policy "Gelesen Fahrlehrer eintragen" on public.schueler_notiz_gelesen as PERMISSIVE for INSERT to authenticated
  with check (((fahrlehrer_id = auth.uid()) AND (EXISTS ( SELECT 1 FROM (schueler_notizen n JOIN schueler s ON ((s.id = n.schueler_id)))
    WHERE ((n.id = schueler_notiz_gelesen.notiz_id) AND (s.fahrlehrer_id = auth.uid()))))));
create policy "Gelesen Super Admin" on public.schueler_notiz_gelesen as PERMISSIVE for SELECT to authenticated
  using (is_super_admin(auth.uid()));
create policy "Notizen Buero und Leitung" on public.schueler_notizen as PERMISSIVE for ALL to authenticated
  using (((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id())))
  with check (((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id())));
create policy "Notizen Fahrlehrer lesen eigene Schueler" on public.schueler_notizen as PERMISSIVE for SELECT to authenticated
  using ((EXISTS ( SELECT 1 FROM schueler s WHERE ((s.id = schueler_notizen.schueler_id) AND (s.fahrlehrer_id = auth.uid())))));
create policy "Notizen Super Admin" on public.schueler_notizen as PERMISSIVE for ALL to authenticated
  using (is_super_admin(auth.uid())) with check (is_super_admin(auth.uid()));
create policy "Zugeordneter Fahrlehrer aendert Bogen" on public.schueler_privat as PERMISSIVE for UPDATE to authenticated
  using ((EXISTS ( SELECT 1 FROM schueler s WHERE ((s.id = schueler_privat.schueler_id) AND (s.fahrlehrer_id = auth.uid())))))
  with check ((EXISTS ( SELECT 1 FROM schueler s WHERE ((s.id = schueler_privat.schueler_id) AND (s.fahrlehrer_id = auth.uid())))));
create policy "Zugeordneter Fahrlehrer legt Bogen an" on public.schueler_privat as PERMISSIVE for INSERT to authenticated
  with check ((EXISTS ( SELECT 1 FROM schueler s WHERE ((s.id = schueler_privat.schueler_id) AND (s.fahrlehrer_id = auth.uid())))));
create policy "Zugeordneter Fahrlehrer liest Bogen" on public.schueler_privat as PERMISSIVE for SELECT to authenticated
  using (((EXISTS ( SELECT 1 FROM schueler s WHERE ((s.id = schueler_privat.schueler_id) AND (s.fahrlehrer_id = auth.uid())))) OR is_super_admin(auth.uid())));
create policy "Fahrlehrer quittiert eigene Benachrichtigung" on public.schueler_verschiebungen as PERMISSIVE for UPDATE to public
  using (((von_fahrlehrer_id = auth.uid()) OR (zu_fahrlehrer_id = auth.uid())));
create policy "Fahrlehrer sieht eigene Benachrichtigungen" on public.schueler_verschiebungen as PERMISSIVE for SELECT to public
  using (((von_fahrlehrer_id = auth.uid()) OR (zu_fahrlehrer_id = auth.uid())));
create policy "Fahrschule-Admin sieht eigene Verschiebungen" on public.schueler_verschiebungen as PERMISSIVE for ALL to public
  using ((is_fahrschule_admin(auth.uid()) AND (fahrschule_id = my_fahrschule_id())))
  with check (((is_fahrschule_admin(auth.uid()) OR is_buero(auth.uid())) AND (fahrschule_id = my_fahrschule_id())));  -- ab 20261130_w18_01 (vorher nur fahrschule_id = my_fahrschule_id(); Büro schreibt hier den Übergabe-Hinweis)
create policy "Super Admin alles - Verschiebungen" on public.schueler_verschiebungen as PERMISSIVE for ALL to public
  using (is_super_admin(auth.uid()));
create policy "Eigener Snapshot lesen" on public.snapshots as PERMISSIVE for SELECT to public using ((auth.uid() = user_id));
create policy "Eigener Snapshot schreiben" on public.snapshots as PERMISSIVE for INSERT to public with check ((auth.uid() = user_id));
create policy "Eigener Snapshot updaten" on public.snapshots as PERMISSIVE for UPDATE to public using ((auth.uid() = user_id));
create policy "Super Admin snapshots lesen" on public.snapshots as PERMISSIVE for SELECT to public using (is_super_admin(auth.uid()));
create policy theorie_dateien_eigen on public.theorie_dateien as PERMISSIVE for ALL to authenticated
  using (((owner = auth.uid()) AND theorie_aktiv()))
  with check (((owner = auth.uid()) AND theorie_aktiv() AND (pfad ~~ (('eigene/'::text || (auth.uid())::text) || '/%'::text))));
create policy theorie_folien_lesen on public.theorie_folien as PERMISSIVE for SELECT to authenticated using (theorie_darf_bibliothek());
create policy theorie_freigabe_lesen on public.theorie_freigabe as PERMISSIVE for SELECT to authenticated
  using (((fahrschule_id = my_fahrschule_id()) OR is_super_admin(auth.uid())));
create policy theorie_klassen_lesen on public.theorie_klassen as PERMISSIVE for SELECT to authenticated using (true);
create policy theorie_lektionen_lesen on public.theorie_lektionen as PERMISSIVE for SELECT to authenticated using ((aktiv AND theorie_darf_bibliothek()));
create policy "Buero und Leitung sehen Theorie-Teilnahme" on public.theorie_teilnahme as PERMISSIVE for SELECT to authenticated
  using ((is_super_admin(auth.uid()) OR ((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id()))));
create policy "Fahrlehrer sieht Theorie-Teilnahme eigener Schueler" on public.theorie_teilnahme as PERMISSIVE for SELECT to authenticated
  using (((fahrlehrer_id = auth.uid()) OR (EXISTS ( SELECT 1 FROM schueler s WHERE ((s.id = theorie_teilnahme.schueler_id) AND (s.fahrlehrer_id = auth.uid()))))));
create policy theorie_unterrichte_eigen on public.theorie_unterrichte as PERMISSIVE for ALL to authenticated
  using (((owner = auth.uid()) AND theorie_aktiv())) with check (((owner = auth.uid()) AND theorie_aktiv()));
create policy "Nur Super Admin Trinkgeld" on public.trinkgeld_privat as PERMISSIVE for ALL to public using (is_super_admin(auth.uid()));
-- storage.objects (Bucket „theorie“): theorie_bib_lesen, theorie_eigene_hochladen, theorie_eigene_lesen, theorie_eigene_loeschen
--   (nur eigener Ordner eigene/<uid>/, Bibliothek nur mit theorie_darf_bibliothek()).

-- K18 (Migration 20261124_k18_01): Doppelbelegung „gesehen“. Nur Büro/Leitung der eigenen Fahrschule und Super-Admin.
create policy "Buero Leitung sehen Konflikt-Vermerke" on public.fahrzeug_konflikt_gesehen as PERMISSIVE for SELECT to authenticated using (is_super_admin(auth.uid()) or ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and fahrschule_id = my_fahrschule_id()));
create policy "Buero Leitung markieren Konflikte" on public.fahrzeug_konflikt_gesehen as PERMISSIVE for INSERT to authenticated with check (is_super_admin(auth.uid()) or ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and fahrschule_id = my_fahrschule_id()));
create policy "Buero Leitung nehmen Konflikt-Vermerke zurueck" on public.fahrzeug_konflikt_gesehen as PERMISSIVE for DELETE to authenticated using (is_super_admin(auth.uid()) or ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and fahrschule_id = my_fahrschule_id()));
CREATE TRIGGER trg_konflikt_gesehen_setzen BEFORE INSERT ON public.fahrzeug_konflikt_gesehen FOR EACH ROW EXECUTE FUNCTION konflikt_gesehen_setzen();
CREATE TRIGGER trg_konflikt_gesehen_spur AFTER INSERT OR DELETE ON public.fahrzeug_konflikt_gesehen FOR EACH ROW EXECUTE FUNCTION konflikt_gesehen_spur();

-- ab 20261124_rechte_01/02/03 (Werkstatt 12):
CREATE TRIGGER trg_urlaub_eigener_eintrag BEFORE INSERT ON public.fahrschule_urlaub FOR EACH ROW EXECUTE FUNCTION eigener_eintrag_setzen();
-- W14 (Migration 20261125_w14_01, aus der Datei nachgetragen): Urlaub über fahrschule_urlaub.fahrlehrer_id. Fahrlehrer: immer die eigene ID;
-- Büro/Leitung/Super-Admin: ID muss ein Zugang derselben Fahrschule sein (Name kommt aus dem Profil), auch bei UPDATE.
CREATE TRIGGER trg_urlaub_fahrlehrer BEFORE INSERT OR UPDATE ON public.fahrschule_urlaub FOR EACH ROW EXECUTE FUNCTION urlaub_fahrlehrer_setzen();
CREATE TRIGGER trg_tafelbild_eigener_eintrag BEFORE INSERT ON public.fahrschule_tafelbilder FOR EACH ROW EXECUTE FUNCTION eigener_eintrag_setzen();
CREATE TRIGGER trg_empfehlung_schutz BEFORE INSERT OR UPDATE ON public.fahrschule_empfehlungen FOR EACH ROW EXECUTE FUNCTION empfehlung_schutz();
-- schueler_buero_felder_schutz (02): Ausnahme – der eigene Fahrlehrer setzt theorie_bestanden_am bis heute (Berlin),
-- zurücknehmen/ändern nur, wenn er den jetzigen Wert selbst heute gesetzt hat (letzter Spur-Eintrag nach id).

-- ab Migration 20261125_einst_01: fahrschule_einstellungen – lesen alle aktiven Mitglieder der eigenen Fahrschule, schreiben/löschen zm_darf (Büro/Leitung/Super-Admin); fahrschule_einstellung*() nur für Server-Funktionen.
CREATE TRIGGER fahrschule_einstellungen_spur AFTER INSERT OR DELETE OR UPDATE ON public.fahrschule_einstellungen FOR EACH ROW EXECUTE FUNCTION fahrschule_einstellungen_spur();
CREATE TRIGGER fahrschule_einstellungen_stempel BEFORE INSERT OR UPDATE ON public.fahrschule_einstellungen FOR EACH ROW EXECUTE FUNCTION fahrschule_einstellungen_stempel();
create policy "Einstellungen aendern Buero Leitung" on public.fahrschule_einstellungen as PERMISSIVE for UPDATE to authenticated
  using (zm_darf(fahrschule_id)) with check (zm_darf(fahrschule_id));
create policy "Einstellungen anlegen Buero Leitung" on public.fahrschule_einstellungen as PERMISSIVE for INSERT to authenticated with check (zm_darf(fahrschule_id));
create policy "Einstellungen lesen Mitglieder" on public.fahrschule_einstellungen as PERMISSIVE for SELECT to authenticated
  using (COALESCE(((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND COALESCE(p.aktiv, true)))) AND (is_super_admin(auth.uid()) OR (fahrschule_id = k5_meine_fahrschule()))), false));
create policy "Einstellungen loeschen Buero Leitung" on public.fahrschule_einstellungen as PERMISSIVE for DELETE to authenticated
  using (zm_darf(fahrschule_id));

-- ===== W21 (Migration 20261203_w21_01, aus der Datei nachgetragen, nicht live gezogen) =====
-- Neue Tabelle pruefungstage (Prüfungstag = ein Prüfer, Fenster à 55 Min). Rechte nur authenticated (select/insert/update), nie anon, kein DELETE.
create policy "Pruefungstage Buero Leitung" on public.pruefungstage as PERMISSIVE for ALL to authenticated
  using (((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id())))
  with check (((is_buero(auth.uid()) OR is_fahrschule_admin(auth.uid())) AND (fahrschule_id = my_fahrschule_id())));
create policy "Pruefungstage Super Admin" on public.pruefungstage as PERMISSIVE for ALL to authenticated
  using (is_super_admin(auth.uid())) with check (is_super_admin(auth.uid()));
create policy "Pruefungstage Fahrlehrer lesen" on public.pruefungstage as PERMISSIVE for SELECT to authenticated
  using (((fahrschule_id = my_fahrschule_id()) AND (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.rolle = 'fahrlehrer' AND p.aktiv))));
create policy "Pruefungstage Fahrlehrer anlegen" on public.pruefungstage as PERMISSIVE for INSERT to authenticated
  with check (((fahrschule_id = my_fahrschule_id()) AND (erstellt_von = auth.uid()) AND (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.rolle = 'fahrlehrer' AND p.aktiv))));
create policy "Pruefungstage Fahrlehrer eigene aendern" on public.pruefungstage as PERMISSIVE for UPDATE to authenticated
  using (((erstellt_von = auth.uid()) AND (fahrschule_id = my_fahrschule_id())))
  with check (((erstellt_von = auth.uid()) AND (fahrschule_id = my_fahrschule_id()) AND (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.rolle = 'fahrlehrer' AND p.aktiv))));
-- pruefungstermine: Fahrlehrer dürfen eigene Prüfungen anlegen/ändern (vorher nur lesen). Haken/Notiz/quelle schützt der Auslöser pt_schutz.
create policy "Pruefungstermine Fahrlehrer anlegen" on public.pruefungstermine as PERMISSIVE for INSERT to authenticated
  with check (((fahrlehrer_id = auth.uid()) AND (fahrschule_id = my_fahrschule_id()) AND (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.rolle = 'fahrlehrer' AND p.aktiv))
    AND (EXISTS (SELECT 1 FROM schueler s WHERE s.id::text = schueler_id::text AND s.fahrschule_id = my_fahrschule_id()))));
create policy "Pruefungstermine Fahrlehrer eigene aendern" on public.pruefungstermine as PERMISSIVE for UPDATE to authenticated
  using ((fahrlehrer_id = auth.uid()))
  with check (((fahrlehrer_id = auth.uid()) AND (fahrschule_id = my_fahrschule_id()) AND (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.rolle = 'fahrlehrer' AND p.aktiv))
    AND (EXISTS (SELECT 1 FROM schueler s WHERE s.id::text = schueler_id::text AND s.fahrschule_id = my_fahrschule_id()))));
CREATE TRIGGER trg_pruefungstag_schutz BEFORE INSERT OR UPDATE ON public.pruefungstage FOR EACH ROW EXECUTE FUNCTION pruefungstag_schutz();
CREATE TRIGGER trg_pruefungstag_nachziehen AFTER UPDATE ON public.pruefungstage FOR EACH ROW EXECUTE FUNCTION pruefungstag_nachziehen();
CREATE TRIGGER trg_pt_schutz BEFORE INSERT OR UPDATE ON public.pruefungstermine FOR EACH ROW EXECUTE FUNCTION pt_schutz();   -- Fenster, Doppelbelegung, Zahlungssperre, Kalender-Spiegel
CREATE TRIGGER trg_pt_ergebnis_spiegel AFTER INSERT OR UPDATE ON public.pruefungstermine FOR EACH ROW EXECUTE FUNCTION pt_ergebnis_spiegel();   -- Büro-Ergebnis → kalender_pruefungen
CREATE TRIGGER trg_kp_ergebnis_spiegel AFTER INSERT OR UPDATE ON public.kalender_pruefungen FOR EACH ROW EXECUTE FUNCTION kp_ergebnis_spiegel();   -- App-Ergebnis → pruefungstermine.status
CREATE TRIGGER trg_termin_a_pruefung_spiegel BEFORE UPDATE ON public.kalender_termine FOR EACH ROW EXECUTE FUNCTION kt_pruefung_spiegel();   -- Spiegelzeile: Tag/Zeit/Personen/gelöscht nur aus pruefungstermine
-- RPCs (EXECUTE nur authenticated): pruefung_tauschen(a,b) security invoker; pruefungstage_belegung(von,bis) security definer (fremde Schüler nie sichtbar).

-- ───────── W44 Fuhrpark (Migration 20261210_w44_02, aus der Datei nachgetragen, nicht live gezogen) ─────────
-- Neue Tabellen fahrzeug_fristen, fahrzeug_eintraege, fahrzeug_eintrag_verursacher (alle mit RLS). Hilfsfunktionen (security definer,
-- fester search_path): fuhrpark_darf_alles(fahrschule) = Super-Admin, Leitung oder Büro mit Verwalten-Recht der Fahrschule;
-- fuhrpark_darf_mit(fahrzeug) = darf_alles, Büro der Fahrschule oder Fahrlehrer, der das Auto fährt (fahrlehrer_ids);
-- fuhrpark_ist_buero(fahrschule) = Büro, Leitung oder Super-Admin (liest Führerscheinkontrolle und Verursacher).
-- Fahrlehrer: liest und schreibt nur an eigenen Autos, ändert/löscht nur Eigenes, nie Führerscheinkontrolle/Verursacher.
-- Löschen = geloescht_am (Papierkorb); endgültig nur darf_alles und nur, was schon im Papierkorb liegt.
-- fuhrpark_wieder_im_einsatz(fahrzeug) (security definer, EXECUTE nur authenticated): wer am Auto mitarbeiten darf, setzt den
--   Stand von „ausgefallen“ auf „faehrt“ zurück – sonst nichts. Die Auto-Zeile selbst bleibt für Fahrlehrer gesperrt.
-- Autos werden nie endgültig gelöscht (Fremdschlüssel der neuen Tabellen: restrict).
-- fahrschule_fahrzeuge: Regeln unverändert (alle der Fahrschule lesen die Zeile, also auch Kennzeichen und Notiz).
create trigger trg_fahrzeug_fristen_a_stempel before insert or update on public.fahrzeug_fristen for each row execute function public.fahrzeug_fristen_stempel();
create trigger trg_fahrzeug_fristen_z_folge after insert or update on public.fahrzeug_fristen for each row execute function public.fahrzeug_fristen_folge();
create trigger trg_fahrzeug_eintraege_a_stempel before insert or update on public.fahrzeug_eintraege for each row execute function public.fahrzeug_eintraege_stempel();
create trigger trg_fahrzeug_eintraege_z_folge after insert or update on public.fahrzeug_eintraege for each row execute function public.fahrzeug_eintraege_folge();
create trigger trg_fahrzeug_verursacher_stempel before insert or update on public.fahrzeug_eintrag_verursacher for each row execute function public.fahrzeug_verursacher_stempel();
create trigger trg_fahrzeug_status_spur after update of status on public.fahrschule_fahrzeuge for each row execute function public.fahrzeug_status_spur();
create policy "Fuhrpark Fristen lesen" on public.fahrzeug_fristen for select to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id) or public.fuhrpark_ist_buero(fahrschule_id) or (public.fuhrpark_darf_mit(fahrzeug_id) and art <> 'fuehrerscheinkontrolle'));
create policy "Fuhrpark Fristen anlegen" on public.fahrzeug_fristen for insert to authenticated
  with check (public.fuhrpark_darf_alles(fahrschule_id) or (public.fuhrpark_darf_mit(fahrzeug_id) and art <> 'fuehrerscheinkontrolle'));
create policy "Fuhrpark Fristen aendern" on public.fahrzeug_fristen for update to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id) or (public.fuhrpark_darf_mit(fahrzeug_id) and art <> 'fuehrerscheinkontrolle'))
  with check (public.fuhrpark_darf_alles(fahrschule_id) or (public.fuhrpark_darf_mit(fahrzeug_id) and art <> 'fuehrerscheinkontrolle'));
create policy "Fuhrpark Fristen endgueltig loeschen" on public.fahrzeug_fristen for delete to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id) and geloescht_am is not null);
create policy "Fuhrpark Eintraege lesen" on public.fahrzeug_eintraege for select to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id) or public.fuhrpark_darf_mit(fahrzeug_id));
create policy "Fuhrpark Eintraege anlegen" on public.fahrzeug_eintraege for insert to authenticated
  with check (public.fuhrpark_darf_alles(fahrschule_id) or public.fuhrpark_darf_mit(fahrzeug_id));
create policy "Fuhrpark Eintraege aendern" on public.fahrzeug_eintraege for update to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id) or public.fuhrpark_darf_mit(fahrzeug_id))
  with check (public.fuhrpark_darf_alles(fahrschule_id) or public.fuhrpark_darf_mit(fahrzeug_id));
create policy "Fuhrpark Eintraege endgueltig loeschen" on public.fahrzeug_eintraege for delete to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id) and geloescht_am is not null);
create policy "Fuhrpark Verursacher lesen nur Buero und Leitung" on public.fahrzeug_eintrag_verursacher for select to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id) or public.fuhrpark_ist_buero(fahrschule_id));
create policy "Fuhrpark Verursacher schreiben" on public.fahrzeug_eintrag_verursacher for all to authenticated
  using (public.fuhrpark_darf_alles(fahrschule_id)) with check (public.fuhrpark_darf_alles(fahrschule_id));
-- R2 T4 (Datei, nicht live): Dokumente am Schüler
create policy "Dokumente lesen Buero Leitung" on public.schueler_dokumente for select to authenticated
  using (public.zm_darf(fahrschule_id));
create policy "Dokumente anlegen Buero Leitung" on public.schueler_dokumente for insert to authenticated
  with check (public.zm_darf(fahrschule_id) and geloescht_am is null and erstellt_von = auth.uid()
    and exists (select 1 from public.schueler s where s.id = schueler_dokumente.schueler_id and s.fahrschule_id = schueler_dokumente.fahrschule_id));
create policy "Dokumente aendern Buero Leitung" on public.schueler_dokumente for update to authenticated
  using (public.zm_darf(fahrschule_id)) with check (public.zm_darf(fahrschule_id));
create policy "Dokumente endgueltig loeschen Leitung" on public.schueler_dokumente for delete to authenticated
  using (public.sd_leitung(fahrschule_id) and geloescht_am is not null);
create policy "sd Dateien lesen" on storage.objects for select to authenticated
  using (bucket_id = 'schueler-dokumente' and public.sd_pfad_fs(name) is not null and public.zm_darf(public.sd_pfad_fs(name)));
create policy "sd Dateien hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'schueler-dokumente' and public.sd_pfad_fs(name) is not null and public.zm_darf(public.sd_pfad_fs(name)) and name ~ '^[^/]+/[^/]+/[^/]+$');
create policy "sd Dateien loeschen" on storage.objects for delete to authenticated
  using (bucket_id = 'schueler-dokumente' and public.sd_datei_loeschbar(name));  -- Waise: Büro/Leitung; mit Zeile: Leitung, nur Papierkorb

-- T1 (Migration 20261224_t1_01, live seit 24.12.2026): Prüfungstestfahrt. Neue Tabelle pruefungs_testfahrten, RLS an, anon KEIN Zugriff,
--   authenticated nur select; geschrieben wird nur über pruefungs_testfahrt_speichern/_loeschen (security definer). Schalter pruefungs_testfahrt_fuer_alle() = false: nur Super-Admin speichert.
create policy "Pruefungstestfahrten lesen" on public.pruefungs_testfahrten as PERMISSIVE for SELECT to authenticated
  using (pruefungs_testfahrt_lesbar(fahrschule_id, fahrlehrer_id, schueler_id));  -- eigener oder jetziger Fahrlehrer, Büro und Leitung der Fahrschule, Super-Admin
-- Trigger: trg_ptf_fest (before update, nichts änderbar), trg_ptf_schueler_weg (after delete on schueler: Fahrten ohne Nachweis gehen mit)

-- T2 (Migration 20261224_t2_01, live seit 24.12.2026): Bestätigung der Prüfungsreife. Neue Tabelle pruefungsreife_bestaetigungen, RLS an, anon KEIN Zugriff,
--   authenticated nur select; geschrieben wird nur über pruefungsreife_bestaetigen/_zurueckziehen (security definer, prüfen mit pruefungsreife_darf: Leitung der Fahrschule oder Super-Admin,
--   solange pruefungs_testfahrt_fuer_alle() = false nur Super-Admin).
create policy "Pruefungsreife Bestaetigung lesen" on public.pruefungsreife_bestaetigungen as PERMISSIVE for SELECT to authenticated
  using (public.zm_darf(fahrschule_id));  -- Büro und Leitung der Fahrschule, Super-Admin
-- Trigger: trg_prb_fest (before update, nur einmal zurückziehen)

-- T3 (Migration 20261224_t3_01, live seit 24.12.2026): keine neue Lese-Regel, kein neues Schreibrecht. Neue Funktion pruefungsreife_stand(text), security definer,
--   nur authenticated: gibt je Testfahrt nur Stand, Datum, Grund und „laufend“, gefiltert mit pruefungs_testfahrt_lesbar (dieselbe Prüfung wie die Lese-Regel aus T1).
--   Neue Spalte pruefungs_testfahrten.ausbildung_ende, von außen nicht beschreibbar. pruefungs_testfahrt_hebt_auf: nur intern.
-- Trigger: trg_ptf_fest lässt nur dieses Datum zu, nur nach hinten; auf schueler trg_ptf_schueler_weg (after delete) und neu trg_ptf_schueler_wechsel (after update of fahrschule_id, status)

-- S1 (Migration 20261225_s1_01, live seit 25.12.2026): keine neue Lese-Regel, kein neues Schreibrecht. Neue Spalte kalender_termine.storniert_am, setzt nur der Auslöser
--   (gefahrene und unterschriebene Stunden bleiben beim Löschen gespeichert). Zurückholen: wer die Zeile ändern darf; ein Hochladen vom Handy (Upsert) wirkt nur 24 Stunden lang.
--   stornierte_endgueltig_loeschen(text[], text), security definer, nur authenticated, prüft mit sd_leitung: Leitung der Fahrschule oder Super-Admin, nur mit festem Grund.
--   Nur intern: termin_ist_gefahren, termin_muss_bleiben, stornierte_weg, storno_frist_vorbei, stornierte_aufraeumen. papierkorb_leeren, termine_endgueltig_loeschen, papierkorb_rest_leeren und
--   termine_endgueltig_weg ersetzt, Rechte wie vorher.
-- Trigger: trg_termin_storno_riegel (before delete auf kalender_termine): solche Stunden bleiben auch bei direktem DELETE der Leitung stehen; trg_termin_zy_papierkorb wie bisher, Funktion ersetzt

-- T5 (Migration 20261225_t5_01, aus der Datei nachgetragen, seit 25.12.2026 live): Ort je Stelle einer Prüfungstestfahrt. Neue Tabelle pruefungs_testfahrt_orte, RLS an, bewusst KEINE Zugriffsregel
--   und kein Recht für anon oder authenticated: Zugriff nur über pruefungs_testfahrt_orte_speichern/_lesen/_loeschen (security definer, nur authenticated).
--   Sehen (pruefungs_testfahrt_ort_darf): Fahrlehrer der Fahrt und jetziger Fahrlehrer des Schülers, beide aktiv und in der Fahrschule der Fahrt, dazu Super-Admin. Leitung und Büro nicht.
--   Speichern: nur der Fahrlehrer der Fahrt. Löschen: Fahrlehrer der Fahrt und Super-Admin. Solange pruefungs_testfahrt_fuer_alle() = false nur Super-Admin.
--   Frist nur in pruefungs_testfahrt_ort_tage() (30 Tage ab Fahrtende), täglich 03:53 gelöscht, nicht in der Sicherung (w24_ausgenommen).
--   Nur intern: pruefungs_testfahrt_ort_tage, _ort_darf, _ort_schueler_da, _ort_bis, _orte_aufraeumen. pruefungs_testfahrt_stand liefert zusätzlich ort_tage und fuer_alle, Rechte wie vorher. Keine neuen Trigger.

-- T6 (Migration 20261225_t6_01, aus der Datei nachgetragen, noch NICHT live): Fehlerpunkte, Korrekturzüge und vier neue Situationen in den Einträgen der Prüfungstestfahrt.
--   Nur pruefungs_testfahrt_speichern und pruefungs_testfahrt_stand (liefert zusätzlich punkte) neu gefasst, Rechte wie vorher (nur authenticated, anon nichts). Keine Tabelle, keine Zugriffsregel, keine Trigger.
