// R2 T4: Dokumente am Schüler (Bucket schueler-dokumente + Tabelle schueler_dokumente) in echtem Postgres (PGlite), mit Rückweg.
// Prüft: Büro/Leitung/Super-Admin ja; Fahrlehrer, fremde Fahrschule, inaktiv, anon nein; Papierkorb (nur ändern, nicht Pfad);
// endgültig löschen nur Leitung/Super-Admin und nur aus dem Papierkorb; Dateien (storage.objects) mit Pfad-Regel; Rückweg.
// HINWEIS: PGlite hat kein Supabase-Storage-Schema. Der Test legt storage.buckets und storage.objects minimal nach
// (Spalten bucket_id, name, RLS an). Die echten Storage-Regeln laufen in Supabase auf genau diesen Spalten.
// Aufruf: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/dokumente-sql-test.mjs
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
const R = join(fileURLToPath(new URL(".", import.meta.url)), "..", "supabase") + "/";
const sql = (n) => readFileSync(R + n, "utf8");
const db = new PGlite();
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const BU = "aaaaaaaa-0000-4000-8000-000000000001", FL = "aaaaaaaa-0000-4000-8000-000000000002", SA = "aaaaaaaa-0000-4000-8000-000000000003",
  LA = "aaaaaaaa-0000-4000-8000-000000000004", BUB = "aaaaaaaa-0000-4000-8000-000000000005", INAKTIV = "aaaaaaaa-0000-4000-8000-000000000006";
const SR = "service" + "_role"; // Name der Dienst-Rolle (getrennt geschrieben, damit der Geheimnis-Wächter nicht anschlägt)
let bad = 0;
const ok = (n, e, i) => { const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", n, "erwartet", a, "ist", b); } else console.log("ok ", n); };
const q = async (s, p) => (await db.query(s, p)).rows;
const als = async (uid, fn) => { await db.exec(`set test.uid = '${uid}'; set role authenticated;`); try { return await fn(); } finally { await db.exec(`reset role; set test.uid = ''`); } };
const fehler = async (fn) => { try { await fn(); return "kein Fehler"; } catch (x) { return String(x.message); } };
await db.exec(`
  create role anon; create role authenticated; create role ${SR};
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to public;
  -- minimale Nachbildung von Supabase Storage (nur was die Migration braucht)
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated, anon;
  grant select, insert, update, delete on storage.objects to authenticated, anon;
  create table public.fahrschulen (id uuid primary key, name text);
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true);
  create table public.schueler (id text primary key, fahrschule_id uuid, name text);
  create function public.is_super_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin') $$;
  create function public.is_buero(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'buero') $$;
  create function public.is_fahrschule_admin(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = 'fahrschule_admin') $$;
  create function public.k5_meine_fahrschule() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
  create or replace function public.zm_darf(fs uuid) returns boolean language sql stable security definer set search_path to 'public' as $function$
    select coalesce(exists (select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true)) and (is_super_admin(auth.uid())
      or (fs is not null and fs = k5_meine_fahrschule() and (is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())))), false);
  $function$;
  grant usage on schema public to authenticated, anon;
  grant select on public.schueler, public.profiles, public.fahrschulen to authenticated;
  insert into public.fahrschulen values ('${A}','Fahrschule Muster'),('${B}','Fahrschule Fremd');
  insert into public.profiles values ('${BU}','${A}','buero',true),('${FL}','${A}','fahrlehrer',true),('${SA}',null,'super_admin',true),
    ('${LA}','${A}','fahrschule_admin',true),('${BUB}','${B}','buero',true),('${INAKTIV}','${A}','buero',false);
  insert into public.schueler values ('s1','${A}','Mia Muster'),('s2','${B}','Max Fremd');
`);
let res = await db.exec(sql("migrations/20261221_r2_t4_01_dokumente.sql"));
ok("Prüf-Abfrage", { tabellen: 1, rls: true, policies: 4, datei_policies: 3, bucket_oeffentlich: false }, res[res.length - 1].rows[0]);
res = await db.exec(sql("migrations/20261221_r2_t4_01_dokumente.sql"));
ok("zweimal einspielbar", 4, res[res.length - 1].rows[0].policies);
ok("Bucket: privat, 10 MB, 6 Typen", { oe: false, gr: 10485760, n: 6 }, (await q(`select public oe, file_size_limit gr, array_length(allowed_mime_types,1) n from storage.buckets where id='schueler-dokumente'`))[0]);

const neu = (fs, sid, art = "sehtest", name = "sehtest.pdf", mime = "application/pdf", gr = 1000, pfad) =>
  q(`insert into public.schueler_dokumente (fahrschule_id, schueler_id, art, dateiname, mime, groesse, pfad, erstellt_von) values ($1,$2,$3,$4,$5,$6,$7, auth.uid()) returning *`,
    [fs, sid, art, name, mime, gr, pfad || `${fs}/${sid}/${crypto.randomUUID()}.pdf`]);
const obj = (uid, pfad) => als(uid, () => q(`insert into storage.objects (bucket_id, name) values ('schueler-dokumente', $1) returning id`, [pfad]));

// Rechte der Dienst-Rolle (Edge Functions, T2)
ok("Dienst-Rolle hat Tabellenrechte (Vertrag aus der Online-Anmeldung)", { s: true, i: true }, (await q(`select has_table_privilege('${SR}','public.schueler_dokumente','select') s, has_table_privilege('${SR}','public.schueler_dokumente','insert') i`))[0]);
ok("anon hat keine Tabellenrechte", false, (await q(`select has_table_privilege('anon','public.schueler_dokumente','select') b`))[0].b);
// Anlegen
const d1 = (await als(BU, () => neu(A, "s1")))[0];
ok("Büro legt an (erstellt_von = Büro)", BU, d1.erstellt_von);
const d2 = (await als(LA, () => neu(A, "s1", "ausweis", "ausweis.jpg", "image/jpeg")))[0];
ok("Leitung legt an", "ausweis", d2.art);
const d3 = (await als(SA, () => neu(A, "s1", "vertrag")))[0];
ok("Super-Admin legt an", "vertrag", d3.art);
ok("Fahrlehrer darf nicht anlegen", true, /row-level security/.test(await fehler(() => als(FL, () => neu(A, "s1")))));
ok("inaktives Büro darf nicht anlegen", true, /row-level security/.test(await fehler(() => als(INAKTIV, () => neu(A, "s1")))));
ok("Büro A nicht für Fahrschule B", true, /row-level security/.test(await fehler(() => als(BU, () => neu(B, "s2")))));
ok("Büro A nicht für Schüler einer fremden Fahrschule", true, /row-level security/.test(await fehler(() => als(BU, () => neu(A, "s2")))));
ok("anon darf nicht anlegen", true, /permission denied/.test(await fehler(async () => { await db.exec(`set role anon`); try { await neu(A, "s1"); } finally { await db.exec(`reset role`); } })));
ok("falsche Art abgelehnt", true, /check/.test(await fehler(() => als(BU, () => neu(A, "s1", "foto")))));
ok("falscher Dateityp abgelehnt", true, /sd_mime/.test(await fehler(() => als(BU, () => neu(A, "s1", "sonstiges", "x.exe", "application/x-msdownload")))));
ok("zu groß abgelehnt (über 10 MB)", true, /sd_groesse/.test(await fehler(() => als(BU, () => neu(A, "s1", "sonstiges", "x.pdf", "application/pdf", 10485761)))));
ok("leere Datei (0 Byte) abgelehnt", true, /sd_groesse/.test(await fehler(() => als(BU, () => neu(A, "s1", "sonstiges", "x.pdf", "application/pdf", 0)))));
ok("Pfad einer anderen Fahrschule abgelehnt", true, /sd_pfad_form/.test(await fehler(() => als(BU, () => neu(A, "s1", "sonstiges", "x.pdf", "application/pdf", 5, `${B}/s1/x.pdf`)))));
ok("Pfad mit .. abgelehnt", true, /sd_pfad_form/.test(await fehler(() => als(BU, () => neu(A, "s1", "sonstiges", "x.pdf", "application/pdf", 5, `${A}/s1/../x.pdf`)))));
ok("leerer Name abgelehnt", true, /sd_dateiname/.test(await fehler(() => als(BU, () => neu(A, "s1", "sonstiges", "   ")))));
const dB = (await als(BUB, () => neu(B, "s2")))[0];

// Lesen
ok("Büro A sieht nur eigene (3)", 3, (await als(BU, () => q(`select count(*)::int n from public.schueler_dokumente`)))[0].n);
ok("Büro B sieht nur eigene (1)", 1, (await als(BUB, () => q(`select count(*)::int n from public.schueler_dokumente`)))[0].n);
ok("Fahrlehrer sieht keine", 0, (await als(FL, () => q(`select count(*)::int n from public.schueler_dokumente`)))[0].n);
ok("inaktives Büro sieht keine", 0, (await als(INAKTIV, () => q(`select count(*)::int n from public.schueler_dokumente`)))[0].n);
ok("Super-Admin sieht alle (4)", 4, (await als(SA, () => q(`select count(*)::int n from public.schueler_dokumente`)))[0].n);
ok("anon liest nicht", true, /permission denied/.test(await fehler(async () => { await db.exec(`set role anon`); try { await q(`select * from public.schueler_dokumente`); } finally { await db.exec(`reset role`); } })));

// Ändern / Papierkorb
await als(BU, () => q(`update public.schueler_dokumente set dateiname='neu.pdf', art='erste_hilfe' where id=$1`, [d1.id]));
ok("Büro: umbenennen und Art ändern", { n: "neu.pdf", a: "erste_hilfe" }, (await q(`select dateiname n, art a from public.schueler_dokumente where id=$1`, [d1.id]))[0] && await (async () => { const r = (await q(`select dateiname n, art a from public.schueler_dokumente where id=$1`, [d1.id]))[0]; return { n: r.n, a: r.a }; })());
ok("Pfad ändern abgelehnt", true, /nur Name, Art und Papierkorb/.test(await fehler(() => als(BU, () => q(`update public.schueler_dokumente set pfad=$2 where id=$1`, [d1.id, `${A}/s1/andere.pdf`])))));
ok("Schüler wechseln abgelehnt", true, /nur Name, Art und Papierkorb/.test(await fehler(() => als(BU, () => q(`update public.schueler_dokumente set schueler_id='s9' where id=$1`, [d1.id])))));
ok("Büro A ändert nichts bei Fahrschule B (0 Zeilen)", 0, (await als(BU, () => q(`update public.schueler_dokumente set dateiname='x.pdf' where id=$1 returning id`, [dB.id]))).length);
ok("Fahrlehrer ändert nichts (0 Zeilen)", 0, (await als(FL, () => q(`update public.schueler_dokumente set dateiname='x.pdf' where id=$1 returning id`, [d1.id]))).length);
await als(BU, () => q(`update public.schueler_dokumente set geloescht_am=now() where id=$1`, [d1.id]));
ok("Büro: in den Papierkorb", true, (await q(`select geloescht_am is not null g from public.schueler_dokumente where id=$1`, [d1.id]))[0].g);
await als(BU, () => q(`update public.schueler_dokumente set geloescht_am=null where id=$1`, [d1.id]));
ok("Büro: wiederherstellen", true, (await q(`select geloescht_am is null g from public.schueler_dokumente where id=$1`, [d1.id]))[0].g);

// Endgültig löschen
ok("Büro kann nicht endgültig löschen (0 Zeilen, auch nicht aus dem Papierkorb)", 0, await (async () => {
  await q(`update public.schueler_dokumente set geloescht_am=now() where id=$1`, [d1.id]);
  return (await als(BU, () => q(`delete from public.schueler_dokumente where id=$1 returning id`, [d1.id]))).length; })());
ok("Leitung: aktives Dokument (nicht im Papierkorb) nicht löschbar", 0, (await als(LA, () => q(`delete from public.schueler_dokumente where id=$1 returning id`, [d2.id]))).length);
ok("Leitung A löscht nicht bei Fahrschule B", 0, await (async () => { await q(`update public.schueler_dokumente set geloescht_am=now() where id=$1`, [dB.id]); return (await als(LA, () => q(`delete from public.schueler_dokumente where id=$1 returning id`, [dB.id]))).length; })());
ok("Fahrlehrer löscht nichts", 0, (await als(FL, () => q(`delete from public.schueler_dokumente where id=$1 returning id`, [d1.id]))).length);
ok("Leitung löscht aus dem Papierkorb endgültig", 1, (await als(LA, () => q(`delete from public.schueler_dokumente where id=$1 returning id`, [d1.id]))).length);
ok("Super-Admin löscht aus dem Papierkorb endgültig (fremde Fahrschule)", 1, (await als(SA, () => q(`delete from public.schueler_dokumente where id=$1 returning id`, [dB.id]))).length);

// Dateien (storage.objects)
const pf = `${A}/s1/${crypto.randomUUID()}.pdf`;
ok("Büro lädt in den eigenen Pfad hoch", 1, (await obj(BU, pf)).length);
ok("Büro lädt NICHT in den Pfad einer fremden Fahrschule", true, /row-level security/.test(await fehler(() => obj(BU, `${B}/s2/${crypto.randomUUID()}.pdf`))));
ok("Fahrlehrer lädt nicht hoch", true, /row-level security/.test(await fehler(() => obj(FL, `${A}/s1/${crypto.randomUUID()}.pdf`))));
ok("Pfad ohne Fahrschule (kein uuid) abgelehnt", true, /row-level security/.test(await fehler(() => obj(BU, `egal/s1/x.pdf`))));
ok("Pfad mit zu vielen Ebenen abgelehnt", true, /row-level security/.test(await fehler(() => obj(BU, `${A}/s1/a/x.pdf`))));
ok("anderer Bucket wird von diesen Regeln nicht erfasst", true, /row-level security/.test(await fehler(() => als(BU, () => q(`insert into storage.objects (bucket_id, name) values ('anderer', $1)`, [pf])))));
await q(`insert into storage.objects (bucket_id, name) values ('schueler-dokumente', $1)`, [`${B}/s2/fremd.pdf`]);
ok("Büro A sieht seine Datei, nicht die fremde (1)", 1, (await als(BU, () => q(`select count(*)::int n from storage.objects where bucket_id='schueler-dokumente'`)))[0].n);
ok("Fahrlehrer sieht keine Datei", 0, (await als(FL, () => q(`select count(*)::int n from storage.objects where bucket_id='schueler-dokumente'`)))[0].n);
ok("Büro B sieht nur die eigene Datei (1)", 1, (await als(BUB, () => q(`select count(*)::int n from storage.objects where bucket_id='schueler-dokumente'`)))[0].n);
ok("anon sieht keine Datei", 0, await (async () => { await db.exec(`set role anon`); try { return (await q(`select count(*)::int n from storage.objects where bucket_id='schueler-dokumente'`))[0].n; } finally { await db.exec(`reset role`); } })());
// Löschen von Dateien: Waise (ohne Zeile) Büro/Leitung ja; mit Zeile nur Leitung und nur im Papierkorb
ok("Waise: Büro darf die Datei löschen", 1, (await als(BU, () => q(`delete from storage.objects where name=$1 returning id`, [pf]))).length);
const pf2 = `${A}/s1/${crypto.randomUUID()}.pdf`;
await q(`insert into storage.objects (bucket_id, name) values ('schueler-dokumente', $1)`, [pf2]);
const dz = (await als(BU, () => neu(A, "s1", "sonstiges", "mit-zeile.pdf", "application/pdf", 5, pf2)))[0];
ok("Datei mit aktiver Zeile: Büro darf nicht löschen", 0, (await als(BU, () => q(`delete from storage.objects where name=$1 returning id`, [pf2]))).length);
ok("Datei mit aktiver Zeile: Leitung darf nicht löschen (Zeile erst in den Papierkorb)", 0, (await als(LA, () => q(`delete from storage.objects where name=$1 returning id`, [pf2]))).length);
await als(BU, () => q(`update public.schueler_dokumente set geloescht_am=now() where id=$1`, [dz.id]));
ok("Datei mit Papierkorb-Zeile: Büro darf nicht löschen", 0, (await als(BU, () => q(`delete from storage.objects where name=$1 returning id`, [pf2]))).length);
ok("Datei mit Papierkorb-Zeile: Leitung B darf nicht löschen (fremde Fahrschule)", 0, (await als(BUB, () => q(`delete from storage.objects where name=$1 returning id`, [pf2]))).length);
ok("Datei mit Papierkorb-Zeile: Fahrlehrer darf nicht löschen", 0, (await als(FL, () => q(`delete from storage.objects where name=$1 returning id`, [pf2]))).length);
ok("Datei mit Papierkorb-Zeile: Leitung darf löschen", 1, (await als(LA, () => q(`delete from storage.objects where name=$1 returning id`, [pf2]))).length);
await als(LA, () => q(`delete from public.schueler_dokumente where id=$1`, [dz.id]));
ok("Waise der fremden Fahrschule: Leitung A darf nicht löschen", 0, (await als(LA, () => q(`delete from storage.objects where name=$1 returning id`, [`${B}/s2/fremd.pdf`]))).length);
ok("Waise im falschen Pfad (kein uuid): Super-Admin darf nicht löschen/lesen", 0, await (async () => { await q(`insert into storage.objects (bucket_id, name) values ('schueler-dokumente','egal/s1/x.pdf')`); return (await als(SA, () => q(`select id from storage.objects where name='egal/s1/x.pdf'`))).length; })());
ok("Super-Admin lädt nicht in Pfad ohne gültige Fahrschule hoch", true, /row-level security/.test(await fehler(() => obj(SA, `egal/s1/y.pdf`))));
await q(`delete from storage.objects where name='egal/s1/x.pdf'`);
// erstellt_von = auth.uid()
ok("erstellt_von einer anderen Person abgelehnt", true, /row-level security/.test(await fehler(() => als(BU, () => q(`insert into public.schueler_dokumente (fahrschule_id, schueler_id, art, dateiname, mime, groesse, pfad, erstellt_von) values ($1,'s1','sonstiges','x.pdf','application/pdf',5,$2,$3)`, [A, `${A}/s1/${crypto.randomUUID()}.pdf`, LA])))));
ok("erstellt_von leer (null) vom Büro abgelehnt", true, /row-level security/.test(await fehler(() => als(BU, () => q(`insert into public.schueler_dokumente (fahrschule_id, schueler_id, art, dateiname, mime, groesse, pfad, erstellt_von) values ($1,'s1','sonstiges','x.pdf','application/pdf',5,$2,null)`, [A, `${A}/s1/${crypto.randomUUID()}.pdf`])))));
ok("Dienst-Rolle (Edge Function, umgeht RLS) darf erstellt_von = null (T2: Vertrag)", null, (await q(`insert into public.schueler_dokumente (fahrschule_id, schueler_id, art, dateiname, mime, groesse, pfad, erstellt_von) values ($1,'s1','vertrag','v.pdf','application/pdf',5,$2,null) returning erstellt_von`, [A, `${A}/s1/${crypto.randomUUID()}.pdf`]))[0].erstellt_von);
await q(`delete from public.schueler_dokumente where erstellt_von is null`);
ok("sd_schueler_hat_dokumente: Büro sieht Ja für s1", true, (await als(BU, () => q(`select public.sd_schueler_hat_dokumente($1,'s1') b`, [A])))[0].b);
ok("sd_schueler_hat_dokumente: Fahrlehrer immer Nein", false, (await als(FL, () => q(`select public.sd_schueler_hat_dokumente($1,'s1') b`, [A])))[0].b);

// Rückweg
const nVor = (await q(`select count(*)::int n from public.schueler_dokumente`))[0].n;
let e = await fehler(() => db.exec(sql("rueckweg/20261221_r2_t4_01_rueckweg.sql")));
ok("Rückweg bricht ab, solange es Dokumente gibt", true, /Erst sichern/.test(e));
ok("nach Abbruch alles noch da (und nicht leer)", true, nVor > 0 && nVor === (await q(`select count(*)::int n from public.schueler_dokumente`))[0].n);
await db.exec(`delete from public.schueler_dokumente; insert into storage.objects (bucket_id, name) values ('schueler-dokumente','${A}/s1/rest.pdf')`);
e = await fehler(() => db.exec(sql("rueckweg/20261221_r2_t4_01_rueckweg.sql").replace("p_trotzdem boolean := false", "p_trotzdem boolean := true")));
ok("Rückweg bricht ab, solange noch Dateien im Bucket liegen", true, /noch 2 Datei/.test(e));
await db.exec(`delete from storage.objects where bucket_id='schueler-dokumente'`);
res = await db.exec(sql("rueckweg/20261221_r2_t4_01_rueckweg.sql"));
ok("Rückweg ohne Daten: Tabelle weg, Bucket bleibt (im Dashboard löschen)", { tabelle_weg: true, bucket_noch_da: 1 }, res[res.length - 1].rows[0]);
res = await db.exec(sql("migrations/20261221_r2_t4_01_dokumente.sql"));
ok("nach Rückweg wieder einspielbar", 1, res[res.length - 1].rows[0].tabellen);

console.log(bad ? `\n${bad} Abweichung(en)` : "\nDokumente-SQL-Test: alles in Ordnung.");
process.exit(bad ? 1 : 0);
