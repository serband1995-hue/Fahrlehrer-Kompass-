// R4_b (Server): Migration 20261223_r4_b_01_preisrunde.sql in echtem Postgres (PGlite), mit Rückweg.
// Prüft: alles oder nichts, nur Zukunft, Rechte und fremde Fahrschule, veralteter Bildschirm, Paketpreise mit Verlauf, Zurücknehmen (nur die eigene Runde,
// nicht mehr ab dem Tag), verkaufte Pakete ohne Verlauf, Wiederholbarkeit, Rückweg.
// Aufruf: npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/preisrunde-sql-test.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const require = createRequire(import.meta.url);
let PGlite;
try { ({ PGlite } = require("@electric-sql/pglite")); } catch (e) { console.error("PGlite fehlt: npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 und NODE_PATH=/tmp/w15-pg/node_modules"); process.exit(1); }
const lies = (p) => readFileSync(join(ROOT, p), "utf8");
const MIG = lies("supabase/migrations/20261223_r4_b_01_preisrunde.sql"), RUECK = lies("supabase/rueckweg/20261223_r4_b_01_rueckweg.sql");
const K9 = lies("supabase/migrations/20261123_k9_01_preisliste.sql"), PAKET = lies("supabase/migrations/20261124_paket_01_baukasten.sql");
let faelle = 0, fehler = 0;
const ok = (name, gut, detail) => { faelle++; if (gut) console.log("ok   " + name); else { fehler++; console.log("FEHLER " + name + (detail !== undefined ? "\n       " + JSON.stringify(detail) : "")); } };
const FS = "11111111-1111-1111-1111-111111111111", FS2 = "22222222-2222-2222-2222-222222222222";
const LEITUNG = "a0000000-0000-0000-0000-000000000001", BUERO = "a0000000-0000-0000-0000-000000000002", LEHRER = "a0000000-0000-0000-0000-000000000003", FREMD = "a0000000-0000-0000-0000-000000000004";
const P1 = "b0000000-0000-0000-0000-000000000001", P2 = "b0000000-0000-0000-0000-000000000002";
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
  create function public.buero_bearbeiter() returns text language sql stable as $$ select null::text $$;
  create table public.schueler (id text primary key, fahrschule_id uuid, fahrlehrer_id uuid, paket_id uuid, name text);
  create table public.fahrschule_pakete (id uuid primary key default gen_random_uuid(), fahrschule_id uuid, name text not null, reihenfolge integer, aktiv boolean default true);
  alter table public.fahrschule_pakete enable row level security;
  create policy lesen on public.fahrschule_pakete for select to authenticated using (fahrschule_id = my_fahrschule_id());
  grant select, insert, update on public.fahrschule_pakete to authenticated;
  create table public.aenderungsprotokoll (id bigserial primary key, fahrschule_id uuid, tabelle text, datensatz_id text, feld text, alt text, neu text, geaendert_von uuid, geaendert_am timestamptz default now(), bearbeiter text, grund text);
`);
const zm = lies("supabase/migrations/20261124_zm_01_zahlungsmail.sql"); const zi = zm.indexOf("create or replace function public.zm_darf(fs uuid)");
await db.exec(K9); await db.exec(PAKET); await db.exec(zm.slice(zi, zm.indexOf("$function$;", zi) + 11));
await db.exec("grant execute on function public.zm_darf(uuid) to authenticated");
await db.exec(`insert into public.schueler values ('s1','${FS}',null,null,'Test')`);
await db.exec(MIG);
const als = async (uid, f) => { await db.exec(`set test.uid = '${uid}'; set role authenticated`); try { return { wert: await f() }; } catch (e) { return { fehler: String(e.message) }; } finally { await db.exec("reset role; reset test.uid"); } };
const tag = async (n) => (await db.query(`select to_char((now() at time zone 'Europe/Berlin')::date + ${n}, 'YYYY-MM-DD') t`)).rows[0].t;
const IN10 = await tag(10), IN20 = await tag(20), HEUTE = await tag(0);
await als(LEITUNG, async () => {
  await db.query(`insert into public.fahrschule_preise (fahrschule_id, art, klasse, bezeichnung, einheit, betrag_cent, gueltig_ab) values ('${FS}','fahrstunde','B','Übungsfahrstunde','45min',6000,'${HEUTE}'), ('${FS}','grundbetrag','B','Grundbetrag','pauschal',34900,'${HEUTE}')`);
  await db.query(`insert into public.fahrschule_pakete (id, fahrschule_id, name, klasse, posten) values ('${P1}','${FS}','Paket B','B','[{"art":"grundbetrag","bezeichnung":"Grundbetrag","anzahl":1,"preis_cent_fest":29900},{"art":"fahrstunde","bezeichnung":"Übungsfahrstunde","anzahl":10,"preis_cent_fest":null}]')`);
});
await db.query(`insert into public.fahrschule_pakete (id, fahrschule_id, name, posten) values ('${P2}','${FS2}','Fremd','[{"art":"grundbetrag","bezeichnung":"G","anzahl":1,"preis_cent_fest":100}]')`);
const stand = async (fs = FS) => (await db.query(`select max(angelegt_am)::text m from public.fahrschule_preise where fahrschule_id = $1`, [fs])).rows[0].m;
const pstand = async (id = P1) => (await db.query(`select aktualisiert_am::text m, posten from public.fahrschule_pakete where id = $1`, [id])).rows[0];
const zahl = async () => (await db.query("select count(*)::int n from public.fahrschule_preise")).rows[0].n;
const PREISE = [{ art: "fahrstunde", klasse: "B", bezeichnung: "Übungsfahrstunde", einheit: "45min", inhalt: null, paket_id: null, betrag_cent: 6300 }, { art: "grundbetrag", klasse: "B", bezeichnung: "Grundbetrag", einheit: "pauschal", inhalt: null, paket_id: null, betrag_cent: 36600 }];
const fszahl = async (fs) => { await db.exec("reset role"); const n = (await db.query("select count(*)::int n from public.fahrschule_preise where fahrschule_id = $1", [fs])).rows[0].n; await db.exec("set role authenticated"); return n; };
const speichern = (uid, o) => als(uid, async () => (await db.query("select public.preisrunde_speichern($1,$2,$3,$4,$5,$6) r", [o.fs || FS, o.ab || IN10, o.stand, o.anzahl ?? (await fszahl(o.fs || FS)), JSON.stringify(o.preise || []), JSON.stringify(o.pakete || [])])).rows[0].r);
const zurueck = (uid, r, fs = FS) => als(uid, async () => (await db.query("select public.preisrunde_zurueck($1,$2) n", [fs, r])).rows[0].n);

const s0 = await stand(), p0 = await pstand();
const pakete = async (cent = 31400, i = 0) => [{ id: P1, stand: (await pstand()).m, posten: [{ i, cent }] }];
ok("Fahrlehrer darf nicht", /nur Büro und Leitung/.test((await speichern(LEHRER, { stand: s0, preise: PREISE })).fehler || ""));
ok("Fremde Fahrschule darf nicht", /nur Büro und Leitung/.test((await speichern(FREMD, { stand: s0, preise: PREISE })).fehler || ""));
ok("Heute oder früher geht nicht", /frühestens ab morgen/.test((await speichern(BUERO, { stand: s0, ab: HEUTE, preise: PREISE })).fehler || ""));
ok("Ohne Änderung geht nicht", /ändert sich kein Preis/.test((await speichern(BUERO, { stand: s0 })).fehler || ""));
const v1 = await speichern(BUERO, { stand: s0, preise: PREISE, pakete: [{ id: P1, stand: "2020-01-01T00:00:00Z", posten: [{ i: 0, cent: 1 }] }] });
ok("Paket inzwischen geändert: nichts gespeichert (alles oder nichts)", /inzwischen geändert/.test(v1.fehler || "") && await zahl() === 2, v1);
const v2 = await speichern(BUERO, { stand: s0, preise: PREISE, pakete: await pakete(1, 1) });
ok("Posten ohne eigenen Preis (folgt der Liste): abgelehnt, nichts gespeichert", /passt nicht/.test(v2.fehler || "") && await zahl() === 2, v2);
ok("Paket einer anderen Fahrschule: nicht gefunden", /nicht gefunden/.test((await speichern(BUERO, { stand: s0, pakete: [{ id: P2, stand: (await pstand(P2)).m, posten: [{ i: 0, cent: 5 }] }] })).fehler || ""));
ok("Preis ohne Betrag: abgelehnt", /fehlt der Betrag/.test((await speichern(BUERO, { stand: s0, preise: [Object.assign({}, PREISE[0], { betrag_cent: null })] })).fehler || ""));
const r1 = await speichern(BUERO, { stand: s0, preise: PREISE, pakete: await pakete() });
const p1 = await pstand();
ok("Büro trägt eine Runde ein: 2 Preise und der Paketpreis, gemeinsame Runde", !r1.fehler && await zahl() === 4 && JSON.stringify(p1.posten[0].preis_ab) === JSON.stringify([{ ab: IN10, cent: 31400, runde: r1.wert }]) && p1.posten[0].preis_cent_fest === 29900 && !p1.posten[1].preis_ab, [r1, p1]);
ok("Verfasser vom Server", (await db.query(`select count(*)::int n from public.fahrschule_preise where runde_id = $1 and angelegt_von = '${BUERO}'`, [r1.wert])).rows[0].n === 2);
ok("Veralteter Bildschirm: abgelehnt", /inzwischen geändert/.test((await speichern(LEITUNG, { stand: s0, preise: PREISE })).fehler || ""));
ok("Veralteter Bildschirm: andere Zahl von Preisen (Runde inzwischen zurückgenommen) abgelehnt", /inzwischen geändert/.test((await speichern(LEITUNG, { stand: await stand(), anzahl: 5, ab: IN20, preise: [PREISE[0]] })).fehler || ""));
const r2 = await speichern(LEITUNG, { stand: await stand(), ab: IN20, preise: [PREISE[0]], pakete: await pakete(33000) });
ok("Zweite Runde später: beide stehen im Verlauf", !r2.fehler && (await pstand()).posten[0].preis_ab.length === 2, r2);
ok("Zurücknehmen: Fahrlehrer und fremde Fahrschule dürfen nicht", /nur Büro/.test((await zurueck(LEHRER, r1.wert)).fehler || "") && /nur Büro/.test((await zurueck(FREMD, r1.wert)).fehler || "") && /gibt es nicht mehr/.test((await zurueck(FREMD, r1.wert, FS2)).fehler || ""));
const z1 = await zurueck(BUERO, r1.wert), p2 = await pstand();
ok("Zurücknehmen: nur diese Runde weg, die andere bleibt", z1.wert === 3 && await zahl() === 3 && p2.posten[0].preis_ab.length === 1 && p2.posten[0].preis_ab[0].runde === r2.wert && p2.posten[1].bezeichnung === "Übungsfahrstunde", [z1, p2]);
ok("Zurücknehmen steht im Protokoll", (await db.query("select neu, alt from public.aenderungsprotokoll where feld = 'preisrunde'")).rows[0]?.neu === "zurückgenommen");
ok("Zweimal zurücknehmen: klare Meldung", /gibt es nicht mehr/.test((await zurueck(BUERO, r1.wert)).fehler || ""));
await db.query(`alter table public.fahrschule_preise disable trigger user`); await db.query(`update public.fahrschule_preise set gueltig_ab = '${HEUTE}' where runde_id = $1`, [r2.wert]); await db.query(`alter table public.fahrschule_preise enable trigger user`);
ok("Ab dem Tag geht Zurücknehmen nicht mehr", /gelten schon/.test((await zurueck(BUERO, r2.wert)).fehler || "") && await zahl() === 3);
await db.query(`alter table public.fahrschule_preise disable trigger user`); await db.query(`update public.fahrschule_preise set gueltig_ab = '${IN20}' where runde_id = $1`, [r2.wert]); await db.query(`alter table public.fahrschule_preise enable trigger user`);
// Alte offene Büro-Seite kennt preis_ab nicht und schickt den Posten ohne diesen Schlüssel zurück
const altSpeichern = async (posten) => { const r = await als(LEITUNG, async () => (await db.query("update public.fahrschule_pakete set posten = $1::jsonb where id = $2 returning posten", [JSON.stringify(posten), P1])).rows[0].posten); return r.wert || r; };
const ohneVerlauf = (l) => l.map((p) => { const q = { ...p }; delete q.preis_ab; return q; });
const vorAlt = (await pstand()).posten, geplant = JSON.stringify(vorAlt[0].preis_ab);
const a1 = await altSpeichern(ohneVerlauf(vorAlt).map((p, i) => i === 1 ? { ...p, anzahl: 12 } : p));
ok("Alte Seite speichert das Paket: geplanter Preis bleibt, ihre Änderung auch", JSON.stringify(a1[0].preis_ab) === geplant && a1[1].anzahl === 12 && !("preis_ab" in a1[1]), a1);
const mitHeute = await altSpeichern(vorAlt.map((p, i) => i === 0 ? { ...p, preis_ab: [{ ab: HEUTE, cent: 30000, runde: null }, ...p.preis_ab] } : p));
const a2 = await altSpeichern(ohneVerlauf(mitHeute).map((p, i) => i === 0 ? { ...p, preis_cent_fest: 30500 } : p));
ok("Alte Seite ändert den Preis: der neue gilt, nur der geplante spätere bleibt", a2[0].preis_cent_fest === 30500 && JSON.stringify(a2[0].preis_ab) === geplant, a2);
const a3 = await altSpeichern([{ ...vorAlt[0], preis_ab: [] }, vorAlt[1]]);
ok("Neue Seite sagt mit [] ausdrücklich „kein Verlauf“: bleibt leer", Array.isArray(a3[0].preis_ab) && a3[0].preis_ab.length === 0, a3);
ok("Posten entfernt oder Liste leer: kein Fehler", (await altSpeichern([ohneVerlauf(vorAlt)[1]])).length === 1 && (await altSpeichern([])).length === 0);
await altSpeichern(vorAlt);
const r2z = await zurueck(BUERO, r2.wert); const p3 = await pstand();
ok("Letzte Runde zurück: Paket genau wie am Anfang", r2z.wert === 2 && JSON.stringify(ohneVerlauf(p3.posten)) === JSON.stringify(p0.posten) && p3.posten[0].preis_ab.length === 0, p3.posten);
const post = async (j, fest) => (await db.query("select public.paket_posten_ok($1::jsonb, $2) o", [JSON.stringify([j]), fest])).rows[0].o;
const B = { art: "fahrstunde", bezeichnung: "x", anzahl: 1, preis_cent_fest: 100 };
ok("Prüfregel Verlauf: gut erlaubt, falsches Datum/Zahl/Feld und Verlauf ohne eigenen Preis abgewiesen", await post({ ...B, preis_ab: [{ ab: "2027-01-01", cent: 5, runde: null }] }, false) && !(await post({ ...B, preis_ab: [{ ab: "01.01.2027", cent: 5 }] }, false))
  && !(await post({ ...B, preis_ab: [{ ab: "2027-01-01", cent: 5.5 }] }, false)) && !(await post({ ...B, preis_ab: [{ ab: "2027-01-01", cent: 5, x: 1 }] }, false)) && !(await post({ ...B, preis_cent_fest: null, preis_ab: [] }, false)));
ok("Verkauftes Paket kennt keinen Verlauf", !(await post({ art: "fahrstunde", bezeichnung: "x", anzahl: 1, preis_cent: 100, preis_ab: [] }, true)));
ok("Einheit „flat“ erlaubt, Unsinn nicht", !(await als(LEITUNG, () => db.query(`insert into public.fahrschule_preise (fahrschule_id, art, bezeichnung, einheit, betrag_cent, gueltig_ab) values ('${FS}','simulator','Simulator-Flat','flat',14900,'${HEUTE}')`))).fehler
  && !!(await als(LEITUNG, () => db.query(`insert into public.fahrschule_preise (fahrschule_id, art, bezeichnung, einheit, betrag_cent, gueltig_ab) values ('${FS}','simulator','S2','monat',1,'${HEUTE}')`))).fehler);
ok("Fahrlehrer kann geplante Preise nicht direkt löschen", (await als(LEHRER, async () => (await db.query("delete from public.fahrschule_preise returning id")).rows.length)).wert === 0);
let nochmal = true; try { await db.exec(MIG); } catch (e) { nochmal = false; console.log(e.message); }
ok("Wiederholen ohne Fehler", nochmal && await zahl() === 3);
let gesperrt = ""; try { await db.exec(RUECK); } catch (e) { gesperrt = e.message; await db.exec("rollback").catch(() => {}); }
ok("Rückweg bricht ab, solange es Flat-Preise gibt (kein stiller Verlust)", /flat/.test(gesperrt), gesperrt);
await db.exec("delete from public.fahrschule_preise where einheit = 'flat'");
let rueck = true; try { await db.exec(RUECK); await db.exec(MIG); } catch (e) { rueck = false; console.log(e.message); }
ok("Rückweg und wieder einspielen", rueck);
console.log(`\n${faelle - fehler} von ${faelle} Prüfpunkten grün`);
process.exit(fehler ? 1 : 0);
