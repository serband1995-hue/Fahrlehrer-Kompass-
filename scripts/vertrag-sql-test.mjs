// R4_c (Server): Migration 20261223_r4_c_01_vertrag.sql in echtem Postgres (PGlite), mit Rückweg.
// Prüft: Rechte (Fahrlehrer und fremde Fahrschule sehen nichts), Vertrag ist eine feste Kopie, Unterschrift trägt Datum und Reaktivierung in die Akte ein,
// anderes Vertragsdatum wird nie still überschrieben, Rückgängig, Löschen des Schülers, Protokoll, Wiederholbarkeit, Rückweg.
// Aufruf: npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/vertrag-sql-test.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const require = createRequire(import.meta.url);
let PGlite;
try { ({ PGlite } = require("@electric-sql/pglite")); } catch (e) { console.error("PGlite fehlt: npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 und NODE_PATH=/tmp/w15-pg/node_modules"); process.exit(1); }
const lies = (p) => readFileSync(join(ROOT, p), "utf8");
const MIG = lies("supabase/migrations/20261223_r4_c_01_vertrag.sql"), RUECK = lies("supabase/rueckweg/20261223_r4_c_01_rueckweg.sql");
let faelle = 0, fehler = 0;
const ok = (name, gut, detail) => { faelle++; if (gut) console.log("ok   " + name); else { fehler++; console.log("FEHLER " + name + (detail !== undefined ? "\n       " + JSON.stringify(detail) : "")); } };
const FS = "11111111-1111-1111-1111-111111111111", FS2 = "22222222-2222-2222-2222-222222222222";
const LEITUNG = "a0000000-0000-0000-0000-000000000001", BUERO = "a0000000-0000-0000-0000-000000000002", LEHRER = "a0000000-0000-0000-0000-000000000003", FREMD = "a0000000-0000-0000-0000-000000000004";
const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated;
  create schema auth; grant usage on schema auth to authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table public.fahrschulen (id uuid primary key);
  insert into public.fahrschulen values ('${FS}'), ('${FS2}');
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean);
  insert into public.profiles values ('${LEITUNG}','${FS}','fahrschule_admin',true), ('${BUERO}','${FS}','buero',true), ('${LEHRER}','${FS}','fahrlehrer',true), ('${FREMD}','${FS2}','buero',true);
  create function public.is_super_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin') $$;
  create function public.is_fahrschule_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'fahrschule_admin') $$;
  create function public.is_buero(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'buero') $$;
  create function public.my_fahrschule_id() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
  create function public.k5_meine_fahrschule() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() and coalesce(aktiv, true) $$;
  create function public.buero_bearbeiter() returns text language sql stable as $$ select 'Muster'::text $$;
  create table public.schueler (id text primary key, fahrschule_id uuid, name text, vertrag_am date);
  create table public.aenderungsprotokoll (id bigserial primary key, fahrschule_id uuid, tabelle text, datensatz_id text, feld text, alt text, neu text, geaendert_von uuid, geaendert_am timestamptz default now(), bearbeiter text, grund text);
  insert into public.schueler values ('s1','${FS}','Test Eins',null), ('s2','${FS}','Test Zwei','2026-08-14'), ('s3','${FS}','Test Drei',null);
`);
const zm = lies("supabase/migrations/20261124_zm_01_zahlungsmail.sql"); const zi = zm.indexOf("create or replace function public.zm_darf(fs uuid)");
await db.exec(zm.slice(zi, zm.indexOf("$function$;", zi) + 11)); await db.exec("grant execute on function public.zm_darf(uuid) to authenticated");
// Sicherungsliste wie zuletzt eingespielt (W44 und Zeiterfassung), damit die Ergänzung am echten Text geprüft wird
const W44 = lies("supabase/migrations/20261210_w44_02_fuhrpark.sql"), LISTE = W44.slice(W44.indexOf("create or replace function public.w24_tabellen_liste()")), R3 = lies("supabase/migrations/20261222_r3_t3_01_zeiterfassung.sql");
await db.exec(LISTE.slice(0, LISTE.indexOf("$function$;") + 11)); await db.exec(R3.slice(R3.indexOf("do $w24$"), R3.indexOf("end $w24$;") + 10));
const liste = async () => (await db.query("select reihe, tabelle, art from public.w24_tabellen_liste() order by reihe, tabelle")).rows, listeVor = await liste();
await db.exec(MIG);
const als = async (uid, f) => { await db.exec(`set test.uid = '${uid}'; set role authenticated`); try { return { wert: await f() }; } catch (e) { return { fehler: String(e.message) }; } finally { await db.exec("reset role; reset test.uid"); } };
const tag = async (n) => (await db.query(`select to_char((now() at time zone 'Europe/Berlin')::date + ${n}, 'YYYY-MM-DD') t`)).rows[0].t;
const HEUTE = await tag(0), MORGEN = await tag(1), WEIT = await tag(40);
const eins = async (sql, p = []) => (await db.query(sql, p)).rows[0];
const INHALT = (o = {}) => ({ firma: { name: "Muster" }, schueler: { vorname: "Test" }, regeln: { reaktivierung_cent: 24000 }, posten: [{ name: "Grundbetrag", cent: 34900 }], datum: HEUTE, ...o });
const anlegen = (uid, s, inhalt = INHALT()) => als(uid, async () => (await eins("select public.vertrag_anlegen($1, '2026-12', $2::jsonb) id", [s, JSON.stringify(inhalt)])).id);
const unter = (uid, id, am = HEUTE, akte = "fragen") => als(uid, async () => (await eins("select public.vertrag_unterschrieben($1,$2,$3) r", [id, am, akte])).r);
const zurueck = (uid, id) => als(uid, async () => (await eins("select public.vertrag_unterschrift_zurueck($1) r", [id])).r);
const v = (id) => eins("select *, unterschrieben_am::text u from public.ausbildungsvertraege where id = $1", [id]);
const akte = async (s) => ({ am: (await eins("select vertrag_am::text a from public.schueler where id = $1", [s])).a, r: await eins("select reakt_cent c, reakt_mit m from public.schueler_vertragsdaten where schueler_id = $1", [s]) });

ok("Fahrlehrer und fremde Fahrschule können keinen Vertrag machen", /nur das Büro/.test((await anlegen(LEHRER, "s1")).fehler || "") && /nur das Büro/.test((await anlegen(FREMD, "s1")).fehler || ""));
ok("Unvollständiger Inhalt und Datum weit in der Zukunft: abgelehnt", /nicht vollständig/.test((await anlegen(BUERO, "s1", { firma: {} })).fehler || "") && /Zukunft/.test((await anlegen(BUERO, "s1", INHALT({ datum: WEIT }))).fehler || ""));
const a1 = await anlegen(BUERO, "s1"), a2 = await anlegen(LEITUNG, "s1");
ok("Zweiter Vertrag ersetzt den ersten, noch nicht unterschriebenen", !a1.fehler && !a2.fehler && (await v(a1.wert)).status === "ersetzt" && (await v(a2.wert)).status === "gedruckt" && (await v(a2.wert)).bearbeiter === "Muster", [a1, a2]);
ok("Büro liest Verträge, Fahrlehrer und fremde Fahrschule sehen keinen", (await als(BUERO, async () => (await db.query("select 1 from public.ausbildungsvertraege")).rows.length)).wert === 2 && (await als(LEHRER, async () => (await db.query("select 1 from public.ausbildungsvertraege")).rows.length)).wert === 0 && (await als(FREMD, async () => (await db.query("select 1 from public.ausbildungsvertraege")).rows.length)).wert === 0);
ok("Direkt schreiben geht für niemanden", /permission denied/.test((await als(LEITUNG, () => db.query("update public.ausbildungsvertraege set status = 'ersetzt'"))).fehler || "") && /permission denied/.test((await als(LEITUNG, () => db.query("delete from public.ausbildungsvertraege"))).fehler || ""));
let fest = ""; try { await db.query("update public.ausbildungsvertraege set inhalt = '{}'::jsonb where id = $1", [a2.wert]); } catch (e) { fest = e.message; }
ok("Inhalt bleibt fest, auch für den Server", /nicht mehr geändert/.test(fest), fest);
ok("Unterschrift: Rechte, Datum in der Zukunft, ersetzter Vertrag", /nur das Büro/.test((await unter(LEHRER, a2.wert)).fehler || "") && /Datum der Unterschrift/.test((await unter(BUERO, a2.wert, MORGEN)).fehler || "") && /durch einen neuen ersetzt/.test((await unter(BUERO, a1.wert)).fehler || ""));
const u1 = await unter(BUERO, a2.wert), k1 = await akte("s1");
ok("Unterschrieben: Vertragsdatum und Reaktivierung 240 € stehen in der Akte", u1.wert?.ok === true && k1.am === HEUTE && k1.r.c === 24000 && k1.r.m === "Ausbildungsvertrag" && (await v(a2.wert)).u === HEUTE, [u1, k1]);
ok("Absprache steht im Protokoll", /240\.00 €/.test((await eins("select neu from public.aenderungsprotokoll where feld = 'reaktivierung_vereinbart' order by id desc limit 1"))?.neu || ""));
ok("Doppelt eintragen: klare Meldung", /schon als unterschrieben/.test((await unter(BUERO, a2.wert)).fehler || ""), await unter(BUERO, a2.wert));
const z1 = await zurueck(BUERO, a2.wert), k2 = await akte("s1");
ok("Rückgängig: Vertrag wieder gedruckt, Akte wie vorher", z1.wert === true && (await v(a2.wert)).status === "gedruckt" && k2.am === null && k2.r.c === null, [z1, k2]);
await unter(BUERO, a2.wert); await als(BUERO, () => db.query("update public.schueler_vertragsdaten set reakt_cent = 12000, reakt_am = $1, reakt_mit = 'Frau Muster' where schueler_id = 's1'", [HEUTE]));
await zurueck(BUERO, a2.wert);
ok("Rückgängig lässt eine spätere mündliche Absprache stehen", (await akte("s1")).r.c === 12000);
const u9 = await unter(BUERO, a2.wert), k9 = await akte("s1");
ok("Nach dem Drucken etwas anderes vereinbart: beim Unterschreiben gilt die spätere Absprache weiter, das Büro erfährt es", u9.wert?.ok === true && u9.wert.absprache_bleibt === 12000 && k9.r.c === 12000 && k9.r.m === "Frau Muster" && k9.am === HEUTE, [u9, k9]);
await zurueck(BUERO, a2.wert); const u10 = await unter(BUERO, a2.wert);
ok("… auch nach Rückgängig und noch einmal Eintragen", u10.wert?.absprache_bleibt === 12000 && (await akte("s1")).r.c === 12000, u10);
const a3 = await anlegen(BUERO, "s1"), u11 = await unter(BUERO, a3.wert);
ok("Absprache von vor dem Drucken: der Betrag im Vertrag gilt", u11.wert?.ok === true && u11.wert.absprache_bleibt === null && (await akte("s1")).r.c === 24000 && (await akte("s1")).r.m === "Ausbildungsvertrag", u11);
const alt11 = await zurueck(BUERO, a2.wert);
ok("Älteren Vertrag zurücknehmen geht nicht, solange ein neuerer unterschrieben ist", /neueren unterschriebenen Vertrag/.test(alt11.fehler || "") && (await v(a2.wert)).status === "unterschrieben" && (await akte("s1")).r.c === 24000, alt11);
const b1 = await anlegen(BUERO, "s2"), b2 = await unter(BUERO, b1.wert);
ok("Anderes Vertragsdatum in der Akte: nachfragen, nichts ändern", b2.wert?.ok === false && b2.wert.akte === "2026-08-14" && (await v(b1.wert)).status === "gedruckt" && (await akte("s2")).am === "2026-08-14", b2);
ok("… nach dem Ja wird ersetzt, Rückgängig holt das alte Datum zurück", (await unter(BUERO, b1.wert, HEUTE, "ersetzen")).wert?.ok === true && (await akte("s2")).am === HEUTE && (await zurueck(BUERO, b1.wert)).wert === true && (await akte("s2")).am === "2026-08-14");
ok("… oder das Datum der Akte bleibt: Vertrag gilt, Rückgängig ändert das Datum nicht", (await unter(BUERO, b1.wert, HEUTE, "behalten")).wert?.ok === true && (await akte("s2")).am === "2026-08-14" && (await v(b1.wert)).status === "unterschrieben" && (await zurueck(BUERO, b1.wert)).wert === true && (await akte("s2")).am === "2026-08-14");
const c1 = await anlegen(BUERO, "s3", INHALT({ regeln: {} })); await unter(BUERO, c1.wert);
ok("Vertrag ohne Betrag für die Reaktivierung legt keine Absprache an", (await akte("s3")).r === undefined && (await akte("s3")).am === HEUTE);
ok("Vertragsdaten: fremde Fahrschule, Fahrlehrer und falsche Zuordnung abgewiesen", /row-level security/.test((await als(LEHRER, () => db.query(`insert into public.schueler_vertragsdaten (schueler_id, fahrschule_id) values ('s2','${FS}')`))).fehler || "") && /gehört nicht/.test((await als(FREMD, () => db.query(`insert into public.schueler_vertragsdaten (schueler_id, fahrschule_id) values ('s2','${FS2}')`))).fehler || "") && (await als(LEHRER, async () => (await db.query("select 1 from public.schueler_vertragsdaten")).rows.length)).wert === 0);
ok("Betrag ohne Datum geht nicht", !!(await als(BUERO, () => db.query("update public.schueler_vertragsdaten set reakt_cent = 5, reakt_am = null where schueler_id = 's1'"))).fehler);
ok("Briefkopf: Büro schreibt, Fahrlehrer nicht, Logo nur als kleines JPEG", !(await als(BUERO, () => db.query(`insert into public.fahrschule_briefkopf (fahrschule_id, name, logo) values ('${FS}','Muster','data:image/jpeg;base64,AAAA')`))).fehler && /row-level security/.test((await als(LEHRER, () => db.query(`insert into public.fahrschule_briefkopf (fahrschule_id) values ('${FS}')`))).fehler || "") && !!(await als(BUERO, () => db.query("update public.fahrschule_briefkopf set logo = 'data:image/svg+xml;base64,AAAA'"))).fehler);
await db.query("delete from public.schueler where id in ('s2','s3')");
ok("Schüler gelöscht: Entwurf weg, unterschriebener Vertrag bleibt", !(await v(b1.wert)) && (await v(c1.wert)).status === "unterschrieben");
{ // Grundbetrag laut Vertrag (Umschreibung): das Schülerkonto braucht ihn, Rückgängig nimmt ihn zurück
  await db.exec("insert into public.schueler values ('g1','" + FS + "','Test Grund',null)");
  const grund = async () => (await eins("select grund_cent g from public.schueler_vertragsdaten where schueler_id = 'g1'"))?.g ?? null;
  const e1 = await anlegen(BUERO, "g1", INHALT({ grund_cent: 19900, regeln: { reaktivierung_cent: null } })), vor = await grund(); await unter(BUERO, e1.wert); const nach = await grund();
  ok("Grundbetrag aus dem Vertrag steht erst nach der Unterschrift in den Vertragsdaten und im Protokoll", vor === null && nach === 19900 && (await eins("select neu from public.aenderungsprotokoll where feld = 'grundbetrag_vertrag' and datensatz_id = 'g1'"))?.neu === "199.00 €", [e1, vor, nach]);
  const e2 = await anlegen(BUERO, "g1", INHALT({ grund_cent: null })); await unter(BUERO, e2.wert); const paket = await grund(); await zurueck(BUERO, e2.wert);
  ok("Neuer Vertrag mit Paket: kein eigener Grundbetrag mehr; Rückgängig holt den des früheren Vertrags zurück", paket === null && await grund() === 19900, [paket, await grund()]);
  const e3 = await anlegen(BUERO, "g1", INHALT({ grund_cent: 0 })); await unter(BUERO, e3.wert);
  ok("„Ohne Grundbetrag“ bleibt 0 und wird nicht zu „Preisliste“; Unsinn wird abgelehnt", await grund() === 0 && /Grundbetrag prüfen/.test((await anlegen(BUERO, "g1", INHALT({ grund_cent: -5 }))).fehler || ""));
}
let nochmal = true; try { await db.exec(MIG); } catch (e) { nochmal = false; console.log(e.message); }
const NEU = ["fahrschule_briefkopf", "schueler_vertragsdaten", "ausbildungsvertraege"], listeNach = await liste();
ok("Sicherung: drei Tabellen je einmal ergänzt (nach den Schülern), der Rest unverändert", listeNach.filter((x) => NEU.includes(x.tabelle)).map((x) => x.tabelle + ":" + x.art).join() === "fahrschule_briefkopf:voll,schueler_vertragsdaten:voll,ausbildungsvertraege:anhaengen" && JSON.stringify(listeNach.filter((x) => !NEU.includes(x.tabelle))) === JSON.stringify(listeVor) && listeNach.find((x) => x.tabelle === "schueler").reihe < listeNach.find((x) => x.tabelle === "schueler_vertragsdaten").reihe, listeNach);
ok("Wiederholen ohne Fehler, Daten bleiben", nochmal && (await v(c1.wert)).status === "unterschrieben");
let sperre = ""; try { await db.exec(RUECK); } catch (e) { sperre = e.message; }
ok("Rückweg bricht ab, solange es unterschriebene Verträge gibt", /erst sichern/.test(sperre), sperre);
await db.query("delete from public.ausbildungsvertraege where status = 'unterschrieben'");
let rueck = true; try { await db.exec(RUECK); await db.exec(MIG); } catch (e) { rueck = false; console.log(e.message); }
ok("Rückweg und wieder einspielen", rueck);
let nachC2 = ""; await db.exec("alter table public.ausbildungsvertraege add column pruefsumme text"); try { await db.exec(MIG); } catch (e) { nachC2 = e.message; await db.exec("rollback"); }
ok("Nach der Handy-Unterschrift (r4_c_02) nicht mehr einspielbar: nähme deren Schutz zurück", /schon eingespielt/.test(nachC2), nachC2);
console.log(`\n${faelle - fehler} von ${faelle} Prüfpunkten grün`);
process.exit(fehler ? 1 : 0);
