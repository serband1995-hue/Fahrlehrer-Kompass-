// R4_c2 (Server): Migration 20261223_r4_c_02_unterschrift.sql in echtem Postgres (PGlite), auf C1 aufgesetzt, mit Rückweg.
// Prüft: Rechte und Schalter, Fahrschule unterschreibt zuerst, eigener Link je Person (nur Hash gespeichert), Eltern bei Minderjährigen, Ablauf, neuer Link,
// Unterschriebenes bleibt fest, Akte bekommt Datum und Reaktivierung, Widerruf nur online mit Aufgabe fürs Büro, Löschen des Schülers, Rückweg.
// Aufruf: npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/vertrag-unterschrift-sql-test.mjs
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const SR = ["service", "role"].join("_");
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const require = createRequire(import.meta.url);
let PGlite;
try { ({ PGlite } = require("@electric-sql/pglite")); } catch (e) { console.error("PGlite fehlt: npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 und NODE_PATH=/tmp/w15-pg/node_modules"); process.exit(1); }
const lies = (p) => readFileSync(join(ROOT, p), "utf8");
const MIG = lies("supabase/migrations/20261223_r4_c_01_vertrag.sql"), MIG2 = lies("supabase/migrations/20261223_r4_c_02_unterschrift.sql"), RUECK2 = lies("supabase/rueckweg/20261223_r4_c_02_rueckweg.sql");
let faelle = 0, fehler = 0;
const ok = (name, gut, detail) => { faelle++; if (gut) console.log("ok   " + name); else { fehler++; console.log("FEHLER " + name + (detail !== undefined ? "\n       " + JSON.stringify(detail) : "")); } };
const FS = "11111111-1111-1111-1111-111111111111", FS2 = "22222222-2222-2222-2222-222222222222";
const LEITUNG = "a0000000-0000-0000-0000-000000000001", BUERO = "a0000000-0000-0000-0000-000000000002", LEHRER = "a0000000-0000-0000-0000-000000000003", FREMD = "a0000000-0000-0000-0000-000000000004", SUPER = "a0000000-0000-0000-0000-000000000005";
const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role ${SR} bypassrls;
  create schema auth; grant usage on schema auth to authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table public.fahrschulen (id uuid primary key);
  insert into public.fahrschulen values ('${FS}'), ('${FS2}');
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean);
  insert into public.profiles values ('${LEITUNG}','${FS}','fahrschule_admin',true), ('${BUERO}','${FS}','buero',true), ('${LEHRER}','${FS}','fahrlehrer',true), ('${FREMD}','${FS2}','buero',true), ('${SUPER}',null,'super_admin',true);
  create function public.vertrag_fuer_alle() returns boolean language sql immutable as $$ select false $$;
  create table public.schueler_aufgaben (id bigserial primary key, fahrschule_id uuid, schueler_id text, text text, heute boolean, faellig_am date);
  create function public.is_super_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin') $$;
  create function public.is_fahrschule_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'fahrschule_admin') $$;
  create function public.is_buero(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'buero') $$;
  create function public.my_fahrschule_id() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
  create function public.k5_meine_fahrschule() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() and coalesce(aktiv, true) $$;
  create function public.buero_bearbeiter() returns text language sql stable as $$ select case when auth.uid() is not null then 'Muster' end $$; -- wie live: ohne Anmeldung (Server) niemand
  create table public.schueler (id text primary key, fahrschule_id uuid, name text, vertrag_am date, inaktiv_seit date);
  create table public.aenderungsprotokoll (id bigserial primary key, fahrschule_id uuid, tabelle text, datensatz_id text, feld text, alt text, neu text, geaendert_von uuid, geaendert_am timestamptz default now(), bearbeiter text, grund text);
  insert into public.schueler values ('s1','${FS}','Test Eins',null), ('s2','${FS}','Test Zwei','2026-08-14'), ('s3','${FS}','Test Drei',null);
`);
const zm = lies("supabase/migrations/20261124_zm_01_zahlungsmail.sql"); const zi = zm.indexOf("create or replace function public.zm_darf(fs uuid)");
await db.exec(zm.slice(zi, zm.indexOf("$function$;", zi) + 11)); await db.exec("grant execute on function public.zm_darf(uuid) to authenticated");
const p7 = lies("supabase/migrations/20261222_p7_01_papierkorb_7_tage.sql"), pi = p7.indexOf("create table if not exists public.sd_datei_muell"); await db.exec(p7.slice(pi, p7.indexOf(");", pi) + 2));
const W44 = lies("supabase/migrations/20261210_w44_02_fuhrpark.sql"), LISTE = W44.slice(W44.indexOf("create or replace function public.w24_tabellen_liste()")); await db.exec(LISTE.slice(0, LISTE.indexOf("$function$;") + 11));
const W24 = lies("supabase/migrations/20261204_w24_01_sicherung_vollstaendig.sql"), PRIVAT = W24.slice(W24.indexOf("create or replace function public.w24_privat_tabellen()")); await db.exec(PRIVAT.slice(0, PRIVAT.indexOf("$function$;") + 11));
const DOK = lies("supabase/migrations/20261221_r2_t4_01_dokumente.sql"), fn = (n) => { const i = DOK.indexOf("create or replace function public." + n); return DOK.slice(i, DOK.indexOf("$function$;", i) + 11); };
await db.exec("create table public.schueler_dokumente (id uuid primary key, pfad text, geloescht_am timestamptz);" + fn("sd_leitung(") + fn("sd_pfad_fs(") + fn("sd_datei_loeschbar("));
await db.exec(MIG); await db.exec(MIG2);
await db.exec(`grant all on all tables in schema public to ${SR}`); // wie bei Supabase voreingestellt
const als = async (uid, f) => { await db.exec(`set test.uid = '${uid}'; set role authenticated`); try { return { wert: await f() }; } catch (e) { return { fehler: String(e.message) }; } finally { await db.exec("reset role; reset test.uid"); } };
const server = async (f) => { await db.exec("set role " + SR); try { return { wert: await f() }; } catch (e) { return { fehler: String(e.message) }; } finally { await db.exec("reset role"); } };
const tag = async (n) => (await db.query(`select to_char((now() at time zone 'Europe/Berlin')::date + ${n}, 'YYYY-MM-DD') t`)).rows[0].t;
const HEUTE = await tag(0), JUNG = await tag(-6000), eins = async (sql, p = []) => (await db.query(sql, p)).rows[0];
const hash = (t) => createHash("sha256").update(t).digest("hex"), SUMME = hash("text"), ANDERE = hash("anders"), BILD = "data:image/jpeg;base64,/9j/AAAA";
const INHALT = (o = {}) => ({ firma: { name: "Muster" }, schueler: { vorname: "Test", nachname: "Eins", geburtsdatum: "2001-02-03" }, regeln: { reaktivierung_cent: 24000 }, grund_cent: 19900, posten: [], eltern: [], minderjaehrig: false, weg: "vor_ort", datum: HEUTE, ...o });
const KIND = (o = {}) => INHALT({ schueler: { vorname: "Kim", nachname: "Jung", geburtsdatum: JUNG }, eltern: ["Petra Jung", "Paul Jung"], minderjaehrig: true, weg: "online", ...o });
const start = (uid, s, inhalt = INHALT(), o = {}) => als(uid, async () => (await eins("select public.vertrag_digital_starten($1,'2026-12',$2::jsonb,$3,$4,$5,$6) r", [s, JSON.stringify(inhalt), o.weg || inhalt.weg, o.name ?? "Berta Büro", o.bild ?? BILD, o.akte || "fragen"])).r);
const unter = (token, summe = SUMME, sofort = null) => server(async () => (await eins("select public.vertrag_unterschrift_speichern($1,$2,$3,$4) r", [hash(token), BILD, sofort, summe])).r);
const widerruf = (token) => server(async () => (await eins("select public.vertrag_widerrufen($1,'Kim Jung','kim@example.org') r", [hash(token)])).r);
const v = (id) => eins("select *, unterschrieben_am::text u from public.ausbildungsvertraege where id = $1", [id]);
const sig = async (id) => (await db.query("select *, bild is not null da from public.vertrag_unterschriften where vertrag_id = $1 order by rolle, nr", [id])).rows;
const akte = async (s) => ({ am: (await eins("select vertrag_am::text a from public.schueler where id = $1", [s])).a, r: (await eins("select reakt_cent c from public.schueler_vertragsdaten where schueler_id = $1", [s]))?.c, g: (await eins("select grund_cent g from public.schueler_vertragsdaten where schueler_id = $1", [s]))?.g });
const nein = (r, re) => re.test(r.fehler || "");

ok("Starten: Fahrlehrer und fremde Fahrschule nicht, Büro und Leitung noch nicht (Schalter aus)", nein(await start(LEHRER, "s1"), /nur das Büro/) && nein(await start(FREMD, "s1"), /nur das Büro/) && nein(await start(BUERO, "s1"), /noch nicht freigegeben/) && nein(await start(LEITUNG, "s1"), /noch nicht freigegeben/));
await db.exec("create or replace function public.vertrag_fuer_alle() returns boolean language sql immutable as $$ select true $$");
ok("Starten: ohne Ort, Name oder Unterschrift der Fahrschule nicht", nein(await start(BUERO, "s1", INHALT(), { weg: "papier" }), /wo unterschrieben/) && nein(await start(BUERO, "s1", INHALT(), { weg: "online" }), /wo unterschrieben/) && nein(await start(BUERO, "s1", INHALT(), { name: " " }), /Namen/) && nein(await start(BUERO, "s1", INHALT(), { bild: "data:image/png;base64,AA" }), /unterschreiben/));
ok("Unter 18 ohne Eltern oder als volljährig ausgegeben: abgelehnt", nein(await start(BUERO, "s1", KIND({ eltern: [] })), /Eltern/) && nein(await start(BUERO, "s1", KIND({ minderjaehrig: false })), /Eltern/));
const papier = await als(BUERO, async () => (await eins("select public.vertrag_anlegen('s1','2026-12',$1::jsonb) id", [JSON.stringify(INHALT())])).id);
const a = await start(BUERO, "s1"), aid = a.wert?.vertrag, la = a.wert?.links || [];
ok("Erwachsen, vor Ort: ein Link, die Fahrschule hat schon unterschrieben, der gedruckte Entwurf ist ersetzt", a.wert?.ok === true && la.length === 1 && la[0].rolle === "schueler" && la[0].name === "Test Eins" && /^[0-9a-f]{64}$/.test(la[0].token) && (await v(aid)).status === "offen" && (await v(papier.wert)).status === "ersetzt" && (await sig(aid)).map((x) => x.rolle + x.da).join() === "fahrschuletrue,schuelerfalse", a);
const bisTag = async (id, r) => (await eins("select to_char(gueltig_bis at time zone 'Europe/Berlin', 'YYYY-MM-DD HH24:MI') b from public.vertrag_unterschriften where vertrag_id = $1 and rolle = $2 and nr = 1", [id, r])).b;
ok("In der Fahrschule gilt der Link nur bis heute Mitternacht", await bisTag(aid, "schueler") === HEUTE + " 23:59", await bisTag(aid, "schueler"));
const beweis = `${FS}/s1/${aid}-ohne-unterschrift.pdf`, weg = (u, p) => als(u, async () => (await eins("select public.sd_datei_loeschbar($1) r", [p])).r);
ok("Das Beweis-PDF löscht niemand über die Seite, andere Reste schon", (await weg(BUERO, beweis)).wert === false && (await weg(LEITUNG, beweis)).wert === false && (await weg(BUERO, `${FS}/s1/rest.pdf`)).wert === true && (await weg(FREMD, `${FS}/s1/rest.pdf`)).wert === false);
ok("Der Link steht nur als Hash in der Datenbank", !JSON.stringify([await v(aid), await sig(aid)]).includes(la[0].token));
ok("Papier-Knopf und Rückgängig greifen beim Link nicht", nein(await als(BUERO, () => db.query("select public.vertrag_unterschrieben($1,$2,'ersetzen')", [aid, HEUTE])), /als Link unterwegs/) && nein(await als(BUERO, () => db.query("select public.vertrag_unterschrift_zurueck($1)", [aid])), /Papiervertrag/));
ok("Unterschreiben und widerrufen kann nur der Server, nicht das Büro", nein(await als(BUERO, () => db.query("select public.vertrag_unterschrift_speichern($1,$2,null,$3)", [hash(la[0].token), BILD, SUMME])), /permission denied/) && nein(await als(LEITUNG, () => db.query("select public.vertrag_widerrufen($1,'a','b')", [hash(la[0].token)])), /permission denied/) && nein(await als(BUERO, () => db.query("update public.vertrag_unterschriften set bild = $1, am = now()", [BILD])), /permission denied/) && nein(await als(BUERO, () => db.query("select public.vertrag_neu('s1','x','{}'::jsonb,'papier',null)")), /permission denied/));
ok("Unterschriften liest nur das Büro der eigenen Fahrschule", (await als(BUERO, async () => (await db.query("select 1 from public.vertrag_unterschriften")).rows.length)).wert === 2 && (await als(LEHRER, async () => (await db.query("select 1 from public.vertrag_unterschriften")).rows.length)).wert === 0 && (await als(FREMD, async () => (await db.query("select 1 from public.vertrag_unterschriften")).rows.length)).wert === 0);
const n = await als(BUERO, async () => (await eins("select public.vertrag_link_neu($1) r", [(await eins("select id from public.vertrag_unterschriften where vertrag_id = $1 and rolle = 'schueler'", [aid])).id])).r);
ok("Neuer Link: der alte ist sofort tot", n.wert?.token && n.wert.token !== la[0].token && (await unter(la[0].token)).wert?.grund === "fehlt", n);
const ua = await unter(n.wert.token);
ok("Letzte Unterschrift: Vertrag gilt, Datum, Grundbetrag und Reaktivierung stehen in der Akte", ua.wert?.fertig === true && (await v(aid)).status === "unterschrieben" && (await v(aid)).u === HEUTE && (await v(aid)).pruefsumme === SUMME && (await akte("s1")).am === HEUTE && (await akte("s1")).r === 24000 && (await akte("s1")).g === 19900, [ua, await v(aid)]);
const spur = (await db.query("select feld, bearbeiter, geaendert_von from public.aenderungsprotokoll where datensatz_id = 's1' and geaendert_von is null")).rows;
ok("Im Verlauf steht „Unterschrift am Handy“, nicht „Büro“", spur.length > 0 && spur.every((x) => x.bearbeiter === "Unterschrift am Handy" && !x.geaendert_von), spur);
ok("Zweimal unterschreiben, neuer Link und Abbrechen danach: nein", (await unter(n.wert.token)).wert?.grund === "schon" && nein(await als(BUERO, async () => db.query("select public.vertrag_link_neu($1)", [(await sig(aid))[1].id])), /wartet keine/) && nein(await als(BUERO, () => db.query("select public.vertrag_abbrechen($1)", [aid])), /wartet nicht mehr/));
await db.query("update public.ausbildungsvertraege set pdf_summe = $2 where id = $1", [aid, SUMME]); const fest = []; for (const q of ["update public.ausbildungsvertraege set status = 'ersetzt' where id = $1", "update public.ausbildungsvertraege set pruefsumme = '" + ANDERE + "' where id = $1", "update public.ausbildungsvertraege set inhalt = '{}'::jsonb where id = $1", "update public.ausbildungsvertraege set pdf_summe = '" + ANDERE + "' where id = $1", "update public.vertrag_unterschriften set name = 'Wer Anders' where vertrag_id = $1", "update public.vertrag_unterschriften set bild = null, am = null where vertrag_id = $1"]) { try { await db.query(q, [aid]); fest.push(q); } catch (e) { if (!/nicht mehr geändert/.test(e.message)) fest.push(e.message); } }
ok("Unterschriebenes bleibt fest, auch für den Server (samt Prüfsumme des fertigen PDF)", !fest.length, fest);
await server(() => db.query("update public.ausbildungsvertraege set dokument_id = gen_random_uuid(), kopie_an = 'a@example.org', kopie_am = now() where id = $1", [aid]));
ok("Ablage und Kopie darf der Server nachtragen", !!(await v(aid)).dokument_id && (await v(aid)).kopie_an === "a@example.org");
ok("Vor Ort gibt es keinen Widerruf über den Link", (await widerruf(n.wert.token)).wert?.grund === "zu");

const frage = await start(BUERO, "s2", KIND());
ok("Anderes Vertragsdatum in der Akte: erst nachfragen, nichts anlegen", frage.wert?.grund === "anderes_datum" && frage.wert.akte === "2026-08-14" && !(await eins("select 1 from public.ausbildungsvertraege where schueler_id = 's2'")), frage);
const k = await start(BUERO, "s2", KIND(), { akte: "behalten" }), kid = k.wert?.vertrag, lk = k.wert?.links || [];
ok("Unter 18, online: Links für Schüler und beide Eltern mit Namen aus dem Vertrag", lk.map((x) => x.rolle + x.nr + x.name).join() === "schueler1Kim Jung,eltern1Petra Jung,eltern2Paul Jung" && new Set(lk.map((x) => x.token)).size === 3 && await bisTag(kid, "eltern") === (await tag(14)) + (await bisTag(kid, "eltern")).slice(10), k);
const k1 = await unter(lk[1].token), k2 = await unter(lk[0].token, ANDERE), k3 = await unter(lk[0].token, SUMME, true);
ok("Reihenfolge ist egal; anderer Text als bei der ersten Unterschrift wird nicht unterschrieben", k1.wert?.ok && k1.wert.fertig === false && k2.wert?.grund === "geaendert" && k3.wert?.fertig === false && (await v(kid)).status === "offen", [k1, k2, k3]);
ok("Wer selbst noch nicht unterschrieben hat, kann nichts widerrufen", (await widerruf(lk[2].token)).wert?.grund === "zu" && (await v(kid)).status === "offen");
await db.query("update public.vertrag_unterschriften set gueltig_bis = now() - interval '1 minute' where vertrag_id = $1 and nr = 2", [kid]);
ok("Abgelaufener Link nimmt keine Unterschrift an", (await unter(lk[2].token)).wert?.grund === "abgelaufen");
await db.query("update public.vertrag_unterschriften set gueltig_bis = now() + interval '1 day' where vertrag_id = $1 and nr = 2", [kid]);
const k4 = await unter(lk[2].token, SUMME, true);
ok("Alle da: Vertrag gilt, „Datum der Akte behalten“ bleibt, Wunsch „sofort beginnen“ zählt nur von den Eltern", k4.wert?.fertig === true && (await akte("s2")).am === "2026-08-14" && (await sig(kid)).map((x) => x.rolle + x.sofort_beginn).join() === "elternfalse,elterntrue,fahrschulenull,schuelernull", [k4, await sig(kid)]);
const w1 = await widerruf(lk[1].token), w2 = await widerruf(lk[0].token), auf = await eins("select text, heute from public.schueler_aufgaben");
ok("Widerruf: Zeitpunkt steht fest, zweiter Klick ändert nichts, Büro bekommt eine Aufgabe, Akte bleibt", w1.wert?.ok && w1.wert.schon === false && w2.wert?.schon === true && w2.wert.am === w1.wert.am && /^Vertrag widerrufen am \d\d\.\d\d\.\d{4}/.test(auf?.text || "") && auf.heute === true && (await db.query("select 1 from public.schueler_aufgaben")).rows.length === 1 && (await v(kid)).status === "unterschrieben" && (await akte("s2")).am === "2026-08-14", [w1, w2, auf]);
let wf = ""; try { await db.query("update public.ausbildungsvertraege set widerrufen_am = null where id = $1", [kid]); } catch (e) { wf = e.message; }
ok("Ein Widerruf kann nicht gelöscht werden", /nicht mehr geändert/.test(wf));

const c = await start(BUERO, "s3", INHALT({ weg: "online" })), cid = c.wert?.vertrag;
ok("Abbrechen: Link tot", (await als(BUERO, async () => (await eins("select public.vertrag_abbrechen($1) r", [cid])).r)).wert === true && (await unter(c.wert.links[0].token)).wert?.grund === "zu" && nein(await als(FREMD, () => db.query("select public.vertrag_abbrechen($1)", [cid])), /nur das Büro/));
// Archiv: der Link wäre für den Kunden tot (unterschrift.ts), also gar nicht erst anfangen
await db.exec("update public.schueler set inaktiv_seit = current_date where id = 's3'"); const arch = await start(BUERO, "s3", INHALT({ weg: "online" })); await db.exec("update public.schueler set inaktiv_seit = null where id = 's3'");
const d = await start(BUERO, "s3", INHALT({ weg: "online" })), neuerLink = (id) => als(BUERO, async () => (await eins("select public.vertrag_link_neu($1) r", [id])).r), dUnt = (await sig(d.wert.vertrag)).find((x) => x.rolle === "schueler").id;
await db.exec("update public.schueler set inaktiv_seit = current_date where id = 's3'"); const archLink = await neuerLink(dUnt); await db.exec("update public.schueler set inaktiv_seit = null where id = 's3'");
ok("Schüler im Archiv: kein Vertrag am Handy und kein neuer Link, der alte Vertrag bleibt", nein(arch, /im Archiv/) && nein(archLink, /im Archiv/) && (await v(d.wert.vertrag)).status === "offen", [arch, archLink]);
const still = [await start(BUERO, "s3", INHALT({ weg: "online" })), await als(BUERO, () => db.query("select public.vertrag_anlegen('s3','2026-12',$1::jsonb)", [JSON.stringify(INHALT({ weg: "papier" }))]))];
ok("Läuft schon eine Unterschrift, wird sie nicht still ersetzt (weder Link noch Papier)", still.every((x) => nein(x, /läuft schon eine Unterschrift/)) && (await v(d.wert.vertrag)).status === "offen", still);
await als(BUERO, () => db.query("select public.vertrag_abbrechen($1)", [d.wert.vertrag])); const d2 = await start(BUERO, "s3", INHALT({ weg: "online" }));
ok("Abgebrochen und neu gemacht: der alte Link ist tot", (await unter(d.wert.links[0].token)).wert?.grund === "zu" && (await v(d2.wert.vertrag)).status === "offen");
await unter(d2.wert.links[0].token);
await db.exec("alter table public.ausbildungsvertraege disable trigger trg_ausbildungsvertrag_fest"); await db.query("update public.ausbildungsvertraege set unterschrieben_am = unterschrieben_am - 22 where id = $1", [d2.wert.vertrag]); await db.exec("alter table public.ausbildungsvertraege enable trigger trg_ausbildungsvertrag_fest");
ok("Widerruf nach mehr als 21 Tagen: nicht mehr über den Link", (await widerruf(d2.wert.links[0].token)).wert?.grund === "frist");
const g = await start(BUERO, "s3", INHALT(), { akte: "behalten" }); await db.query("insert into public.schueler_vertragsdaten (schueler_id, fahrschule_id, reakt_cent, reakt_am, reakt_mit) values ('s3',$1,9900,$2,'Mutter') on conflict (schueler_id) do update set reakt_cent = 9900, reakt_am = excluded.reakt_am, reakt_mit = 'Mutter'", [(await v(g.wert.vertrag)).fahrschule_id, HEUTE]);
const g1 = await unter(g.wert.links[0].token);
ok("Absprache, die nach dem Verschicken des Links vereinbart wurde, bleibt nach der Unterschrift bestehen", g1.wert?.fertig === true && (await eins("select reakt_cent c, reakt_mit m from public.schueler_vertragsdaten where schueler_id = 's3'")).c === 9900, g1);
const f = await start(BUERO, "s3", KIND({ schueler: { vorname: "Test", nachname: "Drei", geburtsdatum: JUNG } }), { akte: "behalten" }), fl = f.wert?.links || []; await unter(fl[0].token); await db.query("delete from public.schueler_aufgaben");
const fw = await widerruf(fl[0].token), fa = await eins("select text from public.schueler_aufgaben");
ok("Widerruf, bevor die Eltern unterschrieben haben: Vertrag kommt nicht zustande, Büro erfährt es, niemand kann mehr unterschreiben", fw.wert?.ok && (await v(f.wert.vertrag)).status === "ersetzt" && !!(await v(f.wert.vertrag)).widerrufen_am && /bevor alle unterschrieben hatten/.test(fa?.text || "") && (await unter(fl[1].token)).wert?.grund === "zu", [f, fw, fa]);
const e = await start(BUERO, "s1", INHALT(), { akte: "ersetzen" }); await db.query("delete from public.schueler where id = 's1'");
const muell = (await db.query("select pfad from public.sd_datei_muell")).rows.map((x) => x.pfad);
ok("Schüler gelöscht: auch die Datei ohne Unterschriften kommt auf die Lösch-Liste, die des unterschriebenen Vertrags nicht", muell.some((x) => x.endsWith(`/s1/${e.wert.vertrag}-ohne-unterschrift.pdf`)) && !muell.some((x) => x.includes(aid)), muell);
ok("Schüler gelöscht: offener Vertrag samt Links weg, unterschriebener bleibt", e.wert?.ok && !(await v(e.wert.vertrag)) && !(await sig(e.wert.vertrag)).length && (await v(aid)).status === "unterschrieben", e);
await db.query("delete from public.schueler where id = 's3'");
ok("Schüler gelöscht: auch ein Widerruf vor der letzten Unterschrift bleibt als Nachweis", (await v(f.wert.vertrag))?.status === "ersetzt" && !!(await v(f.wert.vertrag)).widerrufen_am && !(await v(d.wert.vertrag)), f);
let nochmal = ""; try { await db.exec(MIG2); } catch (x) { nochmal = x.message; }
ok("Heute 18, aber der Vertragstext sagt „noch nicht 18“: abgelehnt, das Fenster muss neu auf", nein(await start(BUERO, "s2", INHALT({ eltern: ["Petra Eins"], minderjaehrig: true }), { akte: "behalten" }), /inzwischen 18/));
ok("Sicherung: Unterschriften und Link-Schlüssel im geschützten Teil, die bisherigen bleiben dort", (await eins("select public.w24_privat_tabellen() p")).p.join() === "lc_zuordnung,schueler_privat,snapshots,vertrag_unterschriften", (await eins("select public.w24_privat_tabellen() p")).p);
const sich = (await db.query("select reihe, tabelle, art from public.w24_tabellen_liste() where tabelle in ('ausbildungsvertraege','vertrag_unterschriften') order by reihe")).rows;
ok("Sicherung holt auch die Unterschriften zurück, nach den Verträgen, je einmal", sich.map((x) => x.tabelle + ":" + x.art).join() === "ausbildungsvertraege:anhaengen,vertrag_unterschriften:anhaengen", sich);
ok("Wiederholen ohne Fehler, Daten bleiben", !nochmal && (await sig(kid)).length === 4, nochmal);
let sperre = ""; try { await db.exec(RUECK2); } catch (x) { sperre = x.message; }
ok("Rückweg bricht ab, solange es digital unterschriebene Verträge gibt", /erst sichern/.test(sperre), sperre);
await db.exec("alter table public.ausbildungsvertraege disable trigger user; delete from public.ausbildungsvertraege where status = 'unterschrieben'"); sperre = ""; try { await db.exec(RUECK2); } catch (x) { sperre = x.message; }
ok("… und auch, solange es einen früh widerrufenen gibt", /widerrufene/.test(sperre) && !!(await v(f.wert.vertrag)), sperre);
await db.exec("delete from public.ausbildungsvertraege; alter table public.ausbildungsvertraege enable trigger user");
let rueck = ""; let leer = null; try { await db.exec(RUECK2); leer = (await eins("select (select count(*)::int from public.w24_tabellen_liste() where tabelle = 'vertrag_unterschriften') + (select count(*)::int from unnest(public.w24_privat_tabellen()) x where x = 'vertrag_unterschriften') n")).n; await db.exec(MIG); await db.exec(MIG2); } catch (x) { rueck = x.message; }
ok("Rückweg (auch aus der Sicherungsliste), C1 und C2 wieder einspielen", !rueck && leer === 0, [rueck, leer]);
console.log(`\n${faelle - fehler} von ${faelle} Prüfpunkten grün`);
process.exit(fehler ? 1 : 0);
