// W44 Fuhrpark Phase 0: Migration 20261209_w44_01 in echtem Postgres (PGlite), mit Rückweg und einmaliger Zuordnung.
// Prüft: Spalte + Fremdschlüssel (Auto gelöscht → Verbindung leer, Text bleibt); EINE Regel hält id und Text zusammen
// (id vom Büro wird geprüft, Text allein bestimmt die id nur bei genau einem Auto, alte App-Version bleibt richtig);
// alte Termine bleiben unberührt; Belegung nennt das Auto nach der id; einmalige Zuordnung nur nach Liste; zweimal einspielbar; Rückweg.
// Aufruf: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/w44-sql-test.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let PGlite;
try { ({ PGlite } = require("@electric-sql/pglite")); } catch (e) {
  console.error("PGlite fehlt: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 und NODE_PATH=/tmp/w15-pg/node_modules");
  process.exit(1);
}
const WURZEL = join(fileURLToPath(new URL(".", import.meta.url)), "..") + "/";
const sql = (n) => readFileSync(WURZEL + "supabase/" + n, "utf8");
const db = new PGlite();
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const BU = "aaaaaaaa-0000-4000-8000-000000000001", PA = "aaaaaaaa-0000-4000-8000-000000000002", RA = "aaaaaaaa-0000-4000-8000-000000000003", FREMD = "aaaaaaaa-0000-4000-8000-000000000006";
const Q2 = "bbbbbbbb-0000-4000-8000-000000000001", A1 = "bbbbbbbb-0000-4000-8000-000000000002", ALT = "bbbbbbbb-0000-4000-8000-000000000003",
  FZB = "bbbbbbbb-0000-4000-8000-000000000004", DOP1 = "bbbbbbbb-0000-4000-8000-000000000005", DOP2 = "bbbbbbbb-0000-4000-8000-000000000006", WEGAUTO = "bbbbbbbb-0000-4000-8000-000000000007";
let bad = 0;
const ok = (n, e, i) => { const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", n, "erwartet", a, "ist", b); } else console.log("ok ", n); };
const q = async (s, p) => (await db.query(s, p)).rows;
const als = async (uid, fn) => { await db.exec(`set test.uid = '${uid}'; set role authenticated;`); try { return await fn(); } finally { await db.exec(`reset role; set test.uid = ''`); } };
const fehler = async (fn) => { try { await fn(); return "kein Fehler"; } catch (x) { return /row-level security/.test(String(x.message)) ? "RLS" : String(x.message); } };
const t = async (id) => (await q(`select fahrzeug, fahrzeug_id from public.kalender_termine where id = $1`, [id]))[0];
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to public;
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true, name text, email text);
  create table public.fahrschule_fahrzeuge (id uuid primary key, fahrschule_id uuid, name text, typ text, aktiv boolean default true, erstellt_am timestamptz default now(), klasse text, fahrlehrer_ids uuid[] not null default '{}');
  create table public.kalender_termine (id text primary key, fahrschule_id uuid, fahrlehrer_id uuid, schueler_id text, datum date, von text, bis text, art text,
    fahrzeug text, status text, geloescht boolean default false, payload jsonb, admin_entfernt_am timestamptz, aktualisiert_am timestamptz);
  alter table public.kalender_termine enable row level security;
  alter table public.fahrschule_fahrzeuge enable row level security;
  create function public.is_buero(uid uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = uid and rolle = 'buero') $$;
  create function public.my_fahrschule_id() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
  create function public.k6_meine_fahrschule() returns uuid language sql stable security definer set search_path to 'public' as $$
    select p.fahrschule_id from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true) and coalesce(p.rolle, '') not in ('entfernt', '') $$;
  create function public.termin_art_nur_buero(p_art text) returns boolean language sql immutable as $$ select coalesce(p_art = any (array['vortest', 'simulator', 'beratung', 'mpu']), false) $$;
  -- Regeln wie live: Fahrlehrer nur eigene Termine, Büro alle der Fahrschule; Autos lesen alle der Fahrschule
  create policy "Fahrlehrer eigene Termine" on public.kalender_termine for all to public using (fahrlehrer_id = auth.uid()) with check (fahrlehrer_id = auth.uid());
  create policy "Buero Termine der Fahrschule" on public.kalender_termine for all to public using (is_buero(auth.uid()) and fahrschule_id = my_fahrschule_id()) with check (is_buero(auth.uid()) and fahrschule_id = my_fahrschule_id());
  create policy "Autos lesen" on public.fahrschule_fahrzeuge for select to public using (fahrschule_id = my_fahrschule_id());
  grant usage on schema public to authenticated, anon;
  grant select, insert, update, delete on public.kalender_termine to authenticated;
  grant select on public.fahrschule_fahrzeuge, public.profiles to authenticated;
  insert into public.profiles values
    ('${BU}','${A}','buero',true,'Büro Muster','b@x.de'), ('${PA}','${A}','fahrlehrer',true,'Patrick Muster','p@x.de'),
    ('${RA}','${A}','fahrlehrer',true,'Rami Beispiel','r@x.de'), ('${FREMD}','${B}','fahrlehrer',true,'Fremd Muster','f@x.de');
  insert into public.fahrschule_fahrzeuge (id, fahrschule_id, name, typ, aktiv) values
    ('${Q2}','${A}','Q2 Schalter','schalt',true), ('${A1}','${A}','A1 Automatik','automatik',true),
    ('${ALT}','${A}','Altes Auto','schalt',false), ('${FZB}','${B}','Q2 Schalter','automatik',true),
    ('${DOP1}','${A}','Golf','schalt',true), ('${DOP2}','${A}','golf','automatik',true), ('${WEGAUTO}','${A}','Leihwagen','automatik',true);
  -- alte Termine (vor der Migration): nur Text
  insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, art, fahrzeug, admin_entfernt_am) values
    ('alt1','${A}','${PA}','2026-12-03','10:00','11:30','fahrstunde','Q2 Schalter',null),
    ('alt2','${A}','${PA}','2026-12-03','12:00','13:30','fahrstunde','Audi A1',null),
    ('alt3','${A}','${RA}','2026-12-03','14:00','15:30','fahrstunde','  audi   a1 ',null),
    ('alt4','${A}','${RA}','2026-12-04','14:00','15:30','fahrstunde','Audi A1','2026-11-29'),
    ('alt5','${A}','${RA}','2026-12-04','16:00','17:30','fahrstunde','Cupra privat',null),
    ('fremd1','${B}','${FREMD}','2026-12-03','10:00','11:30','fahrstunde','Audi A1',null);
`);
const PRUEF = { spalte: 1, fremdschluessel: 1, index: 1, ausloeser: 2, funktionen: 5, belegung_mit_id: 1, alte_termine_verbunden: 0 };
let res = await db.exec(sql("migrations/20261209_w44_01_termin_fahrzeug_id.sql"));
ok("Prüf-Abfrage", PRUEF, res[res.length - 1].rows[0]);
res = await db.exec(sql("migrations/20261209_w44_01_termin_fahrzeug_id.sql"));
ok("zweimal einspielbar", PRUEF, res[res.length - 1].rows[0]);
ok("alte Termine unberührt (nur Text)", { fahrzeug: "Q2 Schalter", fahrzeug_id: null }, await t("alt1"));

// --- Regel b) nur Text (App, alte Versionen) ---
await als(PA, () => q(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug) values ('n1','${A}','${PA}','2026-12-10','10:00','11:30','q2  SCHALTER ')`));
ok("neu, nur Text, genau ein Auto → id gesetzt, Text bleibt wie geschrieben", { fahrzeug: "q2  SCHALTER ", fahrzeug_id: Q2 }, await t("n1"));
await als(PA, () => q(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug) values ('n2','${A}','${PA}','2026-12-10','12:00','13:30','Mein Privatwagen')`));
ok("neu, unbekannter Text → bleibt Text", { fahrzeug: "Mein Privatwagen", fahrzeug_id: null }, await t("n2"));
await als(PA, () => q(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug) values ('n3','${A}','${PA}','2026-12-10','14:00','15:30','Golf')`));
ok("neu, zwei Autos heißen gleich → nichts geraten", { fahrzeug: "Golf", fahrzeug_id: null }, await t("n3"));
await als(PA, () => q(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug) values ('n4','${A}','${PA}','2026-12-10','16:00','17:30','Altes Auto')`));
ok("neu, nur ein entferntes Auto heißt so → dieses", { fahrzeug: "Altes Auto", fahrzeug_id: ALT }, await t("n4"));
// --- Phase 1 (Fable-Richter 04.12.2026): Die App schickt fahrzeug_id nur mit, wenn sie das Auto kennt – nie als null ---
{
  const golf = (await q(`select id from public.fahrschule_fahrzeuge where fahrschule_id = '${A}' and lower(btrim(name)) = 'golf' order by id limit 1`))[0].id;
  await q(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug, fahrzeug_id) values ('r1','${A}','${PA}','2026-12-11','10:00','11:30','Golf','${golf}')`);
  // Upsert der App OHNE die Spalte (Zeit geändert): die Wahl des Büros bleibt
  await als(PA, () => q(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug) values ('r1','${A}','${PA}','2026-12-11','10:15','11:45','Golf')
    on conflict (id) do update set von = excluded.von, bis = excluded.bis, fahrzeug = excluded.fahrzeug`));
  ok("Upsert ohne die Spalte (Name doppelt, Büro hat gewählt) lässt die Verbindung stehen", { fahrzeug: "Golf", fahrzeug_id: golf }, await t("r1"));
  // Upsert MIT der richtigen id (App kennt das Auto): bleibt
  await als(PA, () => q(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug, fahrzeug_id) values ('n1','${A}','${PA}','2026-12-10','10:00','11:30','q2  SCHALTER ','${Q2}')
    on conflict (id) do update set von = excluded.von, fahrzeug = excluded.fahrzeug, fahrzeug_id = excluded.fahrzeug_id`));
  ok("Upsert mit der id des Autos: Verbindung bleibt", { fahrzeug: "q2  SCHALTER ", fahrzeug_id: Q2 }, await t("n1"));
  // Zur Warnung festgehalten: ein mitgeschicktes null löst die Verbindung – deshalb schickt die App es nie
  await als(PA, () => q(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug, fahrzeug_id) values ('r1','${A}','${PA}','2026-12-11','10:15','11:45','Golf', null)
    on conflict (id) do update set fahrzeug = excluded.fahrzeug, fahrzeug_id = excluded.fahrzeug_id`));
  ok("(Grund der Regel) Upsert mit null löst die Verbindung bei doppeltem Namen", { fahrzeug: "Golf", fahrzeug_id: null }, await t("r1"));
  await q(`delete from public.kalender_termine where id = 'r1'`);
}
await als(PA, () => q(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis) values ('n5','${A}','${PA}','2026-12-10','18:00','19:30')`));
ok("neu, ohne Auto → beides leer", { fahrzeug: null, fahrzeug_id: null }, await t("n5"));
await als(FREMD, () => q(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug) values ('fn1','${B}','${FREMD}','2026-12-10','10:00','11:30','Q2 Schalter')`));
ok("andere Fahrschule, gleicher Autoname → deren eigenes Auto", FZB, (await t("fn1")).fahrzeug_id);
// alte App-Version: Upsert ohne fahrzeug_id (PostgREST setzt nur die mitgeschickten Spalten)
const upsert = (id, fz, bis = "11:30") => als(PA, () => q(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug) values ($1,'${A}','${PA}','2026-12-10','10:00',$3,$2)
  on conflict (id) do update set datum = excluded.datum, von = excluded.von, bis = excluded.bis, fahrzeug = excluded.fahrzeug`, [id, fz, bis]));
await upsert("n1", "A1 Automatik");
ok("alte App wechselt das Auto (nur Text) → id folgt, nichts bleibt veraltet", { fahrzeug: "A1 Automatik", fahrzeug_id: A1 }, await t("n1"));
await upsert("n1", "Mein Privatwagen");
ok("alte App wählt ein Auto, das das Büro nicht kennt → Verbindung leer", { fahrzeug: "Mein Privatwagen", fahrzeug_id: null }, await t("n1"));
await upsert("n1", null);
ok("alte App nimmt das Auto heraus → beides leer", { fahrzeug: null, fahrzeug_id: null }, await t("n1"));

// --- Regel a) id vom Büro ---
await als(BU, () => q(`update public.kalender_termine set fahrzeug = 'Q2 Schalter', fahrzeug_id = '${Q2}' where id = 'n1'`));
ok("Büro schreibt beides", { fahrzeug: "Q2 Schalter", fahrzeug_id: Q2 }, await t("n1"));
await als(BU, () => q(`update public.kalender_termine set fahrzeug = 'Golf', fahrzeug_id = '${DOP2}' where id = 'n3'`));
ok("Büro wählt eines von zwei gleichnamigen Autos → genau dieses", { fahrzeug: "Golf", fahrzeug_id: DOP2 }, await t("n3"));
await als(BU, () => q(`update public.kalender_termine set fahrzeug_id = '${A1}' where id = 'n5'`));
ok("nur id, Text leer → Name wird eingetragen", { fahrzeug: "A1 Automatik", fahrzeug_id: A1 }, await t("n5"));
ok("id einer fremden Fahrschule → Abbruch", "Dieses Auto gehört nicht zu dieser Fahrschule.", await fehler(() => als(BU, () => q(`update public.kalender_termine set fahrzeug_id = '${FZB}' where id = 'n5'`))));
ok("unbekannte id → Abbruch", "Dieses Auto gehört nicht zu dieser Fahrschule.", await fehler(() => als(BU, () => q(`update public.kalender_termine set fahrzeug_id = 'bbbbbbbb-0000-4000-8000-0000000000ff' where id = 'n5'`))));
ok("nach dem Abbruch unverändert", { fahrzeug: "A1 Automatik", fahrzeug_id: A1 }, await t("n5"));
await als(BU, () => q(`update public.kalender_termine set fahrzeug = null, fahrzeug_id = null where id = 'n5'`));
ok("Büro nimmt das Auto heraus → beides leer", { fahrzeug: null, fahrzeug_id: null }, await t("n5"));

// --- Regel c) nichts am Auto geändert ---
await upsert("n3", "Golf", "12:00");
ok("alte App ändert nur die Zeit → gewählte Verbindung bleibt (kein Raten bei gleichem Namen)", { fahrzeug: "Golf", fahrzeug_id: DOP2 }, await t("n3"));
// Auto umbenannt: künftige verbundene Termine bekommen den neuen Namen, vergangene und entfernte nicht
await db.exec(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug, fahrzeug_id, admin_entfernt_am, geloescht) values
  ('u1','${A}','${PA}', current_date + 30, '10:00','11:00','Q2 Schalter','${Q2}', null, false),
  ('u2','${A}','${PA}', current_date - 30, '10:00','11:00','Q2 Schalter','${Q2}', null, false),
  ('u3','${A}','${PA}', current_date + 30, '12:00','13:00','Q2 Schalter','${Q2}', now(), false),
  ('u4','${A}','${PA}', current_date + 30, '14:00','15:00','Q2 Schalter','${Q2}', null, true),
  ('u5','${A}','${PA}', current_date + 30, '16:00','17:00','Q2 privat', null, null, false)`);
await db.exec(`update public.kalender_termine set datum = current_date + 30 where id = 'n1'`);
await db.exec(`grant update on public.fahrschule_fahrzeuge to authenticated`);
await db.exec(`create policy "Buero Autos" on public.fahrschule_fahrzeuge for update to public using (is_buero(auth.uid()) and fahrschule_id = my_fahrschule_id())`);
await als(BU, () => q(`update public.fahrschule_fahrzeuge set name = 'Q2 Schalter neu' where id = '${Q2}'`));
ok("Auto umbenannt: künftiger verbundener Termin bekommt den neuen Namen", { fahrzeug: "Q2 Schalter neu", fahrzeug_id: Q2 }, await t("u1"));
ok("… und aktualisiert_am ist gesetzt (Apps holen die Änderung)", true, (await q("select aktualisiert_am is not null as a from public.kalender_termine where id = 'u1'"))[0].a);
ok("… vergangener Termin behält seinen Text, Verbindung bleibt", { fahrzeug: "Q2 Schalter", fahrzeug_id: Q2 }, await t("u2"));
ok("… von der Leitung entfernter Termin unberührt", { fahrzeug: "Q2 Schalter", fahrzeug_id: Q2 }, await t("u3"));
ok("… Termin im Papierkorb unberührt", { fahrzeug: "Q2 Schalter", fahrzeug_id: Q2 }, await t("u4"));
ok("… unverbundener Termin (nur Text) unberührt", { fahrzeug: "Q2 privat", fahrzeug_id: null }, await t("u5"));
ok("… auch der vom Büro verbundene Termin n1", { fahrzeug: "Q2 Schalter neu", fahrzeug_id: Q2 }, await t("n1"));
await db.exec(`update public.fahrschule_fahrzeuge set name = 'Q2  schalter NEU' where id = '${Q2}'`);
ok("nur Schreibweise (Groß/Klein, Leerzeichen) geändert: Termine bleiben", "Q2 Schalter neu", (await t("u1")).fahrzeug);
await db.exec(`update public.fahrschule_fahrzeuge set name = 'Q2 Schalter neu' where id = '${Q2}'`);
// Umbenennen auf einen Namen, den ein anderes Auto schon trägt: Verbindung bleibt (kein Raten, kein Verlust)
await db.exec(`update public.fahrschule_fahrzeuge set name = 'Golf' where id = '${A1}'`);
await db.exec(`update public.kalender_termine set fahrzeug = 'A1 Automatik', fahrzeug_id = '${A1}', datum = current_date + 30 where id = 'n5'`);
await db.exec(`update public.fahrschule_fahrzeuge set name = 'A1 Automatik' where id = '${A1}'`);
await db.exec(`update public.fahrschule_fahrzeuge set name = 'Golf' where id = '${A1}'`);
ok("Auto bekommt einen Namen, den zwei andere schon tragen: Termin bleibt fest am Auto, Text zieht mit", { fahrzeug: "Golf", fahrzeug_id: A1 }, await t("n5"));
await db.exec(`update public.fahrschule_fahrzeuge set name = 'A1 Automatik' where id = '${A1}'`);
await db.exec(`update public.kalender_termine set fahrzeug = null, fahrzeug_id = null where id = 'n5'`);
await db.exec(`update public.kalender_termine set fahrzeug = 'Q2 Schalter', datum = '2026-12-10' where id = 'n1'`); await db.exec(`update public.kalender_termine set fahrzeug_id = '${Q2}' where id = 'n1'`);
await upsert("n1", "Q2 Schalter", "12:00");
ok("Auto umbenannt, alte App speichert mit altem Text → Verbindung bleibt", { fahrzeug: "Q2 Schalter", fahrzeug_id: Q2 }, await t("n1"));
// Büro benennt künftige Termine mit (wie fahrzeugDialog: nur der Text)
await als(BU, () => q(`update public.kalender_termine set fahrzeug = 'Q2 Schalter neu' where fahrschule_id = '${A}' and fahrzeug = 'Q2 Schalter' and id = 'n1'`));
ok("Büro benennt den Termin mit → Verbindung zum selben Auto", { fahrzeug: "Q2 Schalter neu", fahrzeug_id: Q2 }, await t("n1"));

// --- Belegung nennt das Auto nach der id ---
const bel = (uid) => als(uid, () => q(`select * from public.fs_fahrzeug_belegung('2026-12-01','2026-12-31')`));
const zeilen = await bel(RA);
ok("Belegung: Spalten wie W34 + fahrzeug_id am Ende", ["id", "datum", "von", "bis", "art", "fahrzeug", "fahrlehrer_id", "fahrlehrer_name", "eigen", "fahrzeug_id"], Object.keys(zeilen[0]));
await db.exec(`update public.kalender_termine set fahrzeug = 'q2 schalter' where id = 'n1'`); // alter Text, Verbindung steht
await db.exec(`update public.kalender_termine set fahrzeug_id = '${Q2}' where id = 'n1'`);
ok("Belegung: verbundener Termin zeigt den aktuellen Autonamen", { fahrzeug: "Q2 Schalter neu", fahrzeug_id: Q2 }, (({ fahrzeug, fahrzeug_id }) => ({ fahrzeug, fahrzeug_id }))((await bel(RA)).find((r) => r.id === "n1")));
ok("Belegung: unverbundener Termin zeigt den Text", { fahrzeug: "Audi A1", fahrzeug_id: null }, (({ fahrzeug, fahrzeug_id }) => ({ fahrzeug, fahrzeug_id }))((await bel(RA)).find((r) => r.id === "alt2")));
ok("Belegung: fremde Fahrschule sieht nur eigene", ["fremd1", "fn1"], (await bel(FREMD)).map((r) => r.id));
await db.exec("set role anon");
ok("anon: Belegung verboten", "permission denied for function fs_fahrzeug_belegung", await fehler(() => q("select * from public.fs_fahrzeug_belegung('2026-12-01','2026-12-31')")));
await db.exec("reset role");
ok("Hilfsfunktion nicht direkt aufrufbar", "permission denied for function fahrzeug_id_aus_text", await fehler(() => als(PA, () => q(`select public.fahrzeug_id_aus_text('${B}', 'Q2 Schalter')`))));

// --- Auto endgültig gelöscht: Verbindung leer, Text bleibt ---
await als(BU, () => q(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, datum, von, bis, fahrzeug, fahrzeug_id) values ('l1','${A}','${PA}','2026-12-11','10:00','11:30','Leihwagen','${WEGAUTO}')`));
await db.exec(`delete from public.fahrschule_fahrzeuge where id = '${WEGAUTO}'`);
ok("Auto gelöscht → Verbindung leer, Text bleibt", { fahrzeug: "Leihwagen", fahrzeug_id: null }, await t("l1"));

// --- Einmalige Zuordnung alter Texte (nur nach Liste) ---
const lesen = await db.exec(readFileSync(WURZEL + "scripts/sql/w44-1-lesen.sql", "utf8"));
const vorschlag = lesen[0].rows.filter((r) => r.fahrschule_id === A).map((r) => [r.text_im_termin, Number(r.termine), r.vorschlag_name]).sort((x, y) => (x[0] < y[0] ? -1 : 1));
ok("Lesen: alte Texte mit Anzahl und Vorschlag (umbenanntes Auto: kein Vorschlag)", [["Audi A1", 2, null], ["Cupra privat", 1, null], ["Leihwagen", 1, null], ["Mein Privatwagen", 1, null], ["Q2 Schalter", 1, null], ["Q2 privat", 1, null], ["audi   a1", 1, null]], vorschlag);
const zuordnung = readFileSync(WURZEL + "scripts/sql/w44-2-zuordnung.sql", "utf8");
ok("Zuordnungs-Datei trägt von selbst nichts ein (Zeilen sind auskommentiert)", false, /^\s*insert into w44_zuordnung/m.test(zuordnung));
await db.exec(zuordnung);
ok("leere Liste: nichts geändert", { fahrzeug: "Audi A1", fahrzeug_id: null }, await t("alt2"));
const mit = (zeilen) => zuordnung.replace("-- ▲▲▲ ENDE ▲▲▲", `insert into w44_zuordnung values ${zeilen};\n-- ▲▲▲ ENDE ▲▲▲`);
ok("Auto einer fremden Fahrschule in der Liste → Abbruch", true, /nennen ein Auto, das es in dieser Fahrschule nicht gibt/.test(await fehler(() => db.exec(mit(`('${A}','Audi A1','${FZB}')`)))));
await db.exec("rollback");
ok("Schreibweise doppelt in der Liste → Abbruch", true, /stehen doppelt/.test(await fehler(() => db.exec(mit(`('${A}','Audi A1','${A1}'), ('${A}','audi  a1','${Q2}')`)))));
await db.exec("rollback");
ok("nach den Abbrüchen nichts geändert", { fahrzeug: "Audi A1", fahrzeug_id: null }, await t("alt2"));
await db.exec(mit(`('${A}','Audi A1','${A1}'), ('${A}','Q2 Schalter','${Q2}')`));
ok("Zuordnung: Text bleibt, Verbindung gesetzt", { fahrzeug: "Audi A1", fahrzeug_id: A1 }, await t("alt2"));
ok("Zuordnung: andere Schreibweise (Groß/Klein, Leerzeichen) geht mit", { fahrzeug: "  audi   a1 ", fahrzeug_id: A1 }, await t("alt3"));
ok("Zuordnung: zweites Auto", { fahrzeug: "Q2 Schalter", fahrzeug_id: Q2 }, await t("alt1"));
ok("Zuordnung: von der Leitung entfernter Termin bleibt unberührt", { fahrzeug: "Audi A1", fahrzeug_id: null }, await t("alt4"));
ok("Zuordnung: nicht genannter Text bleibt Text", { fahrzeug: "Cupra privat", fahrzeug_id: null }, await t("alt5"));
ok("Zuordnung: andere Fahrschule mit gleichem Text bleibt unberührt", { fahrzeug: "Audi A1", fahrzeug_id: null }, await t("fremd1"));
const merk = Number((await q("select count(*) as n from public.w44_zuordnung_lauf"))[0].n);
ok("Merkliste: 3 Termine", 3, merk);
await db.exec(mit(`('${A}','Audi A1','${A1}'), ('${A}','Q2 Schalter','${Q2}')`));
ok("zweiter Lauf ändert nichts", 3, Number((await q("select count(*) as n from public.w44_zuordnung_lauf"))[0].n));
ok("Merkliste für Angemeldete gesperrt", "permission denied for table w44_zuordnung_lauf", await fehler(() => als(BU, () => q("select * from public.w44_zuordnung_lauf"))));
// Rückgängig wie am Ende der Datei beschrieben
await db.exec(`update public.kalender_termine t set fahrzeug_id = null from public.w44_zuordnung_lauf l where l.termin_id = t.id and t.fahrzeug_id = l.fahrzeug_id;`);
ok("Rückgängig der Zuordnung: wieder nur Text", { fahrzeug: "Audi A1", fahrzeug_id: null }, await t("alt2"));

// --- Rückweg ---
res = await db.exec(sql("rueckweg/20261209_w44_01_rueckweg.sql"));
ok("Rückweg Prüf-Abfrage", { spalte: 0, ausloeser: 0, funktionen: 0 }, res[res.length - 1].rows[0]);
ok("Rückweg: Text vollständig da", "Audi A1", (await q("select fahrzeug from public.kalender_termine where id = 'alt2'"))[0].fahrzeug);
ok("Rückweg: Belegung wieder wie W34", ["id", "datum", "von", "bis", "art", "fahrzeug", "fahrlehrer_id", "fahrlehrer_name", "eigen"], Object.keys((await bel(RA))[0]));
ok("Rückweg: Merkliste weg", 0, Number((await q("select count(*) as n from pg_tables where tablename = 'w44_zuordnung_lauf'"))[0].n));
res = await db.exec(sql("rueckweg/20261209_w44_01_rueckweg.sql"));
ok("Rückweg zweimal", { spalte: 0, ausloeser: 0, funktionen: 0 }, res[res.length - 1].rows[0]);
res = await db.exec(sql("migrations/20261209_w44_01_termin_fahrzeug_id.sql"));
ok("nach dem Rückweg wieder einspielbar", PRUEF, res[res.length - 1].rows[0]);

console.log(bad ? `\n${bad} ABWEICHUNG(EN)` : "\nAlles grün.");
process.exit(bad ? 1 : 0);
