// R3/T5: Theorie-Anwesenheit per QR-Code in echtem Postgres (PGlite), mit Rückweg.
// Prüft: Rechte (anon nur einchecken, Tabellen zu), Ausweis, Zeitfenster, wechselnder Code, Doppelscan, ein Handy je Schüler,
// Entfernen/Nachtragen, Bremse, fremde Fahrschule, zweimal einspielbar.
// Aufruf: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/theorie-qr-sql-test.mjs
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
const FL = "aaaaaaaa-0000-4000-8000-000000000002", BFL = "aaaaaaaa-0000-4000-8000-000000000005", AUS = "aaaaaaaa-0000-4000-8000-000000000006";
let bad = 0;
const ok = (n, e, i) => { const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", n, "erwartet", a, "ist", b); } else console.log("ok ", n); };
const q = async (s, p) => (await db.query(s, p)).rows;
const als = async (uid, fn, rolle = "authenticated") => { await db.exec(`set test.uid = '${uid}'; set role ${rolle};`); try { return await fn(); } finally { await db.exec(`reset role; set test.uid = ''`); } };
const fehler = async (fn) => { try { await fn(); return "kein Fehler"; } catch (x) { return String(x.message); } };
const f = async (uid, call, p, rolle) => (await als(uid, () => q(`select ${call} as r`, p), rolle))[0].r;
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to public;
  create table public.fahrschulen (id uuid primary key, name text);
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true, name text);
  create table public.schueler (id text primary key, fahrschule_id uuid, name text, status text default 'aktiv', inaktiv_seit date);
  create table public.theorie_teilnahme (id uuid primary key default gen_random_uuid(), fahrschule_id uuid not null, schueler_id text not null references public.schueler(id) on delete cascade,
    lektion text not null, datum date not null, fahrlehrer_id uuid default auth.uid(), bearbeiter text, erstellt_am timestamptz default now(), entfernt_am timestamptz, unique (schueler_id, lektion, datum));
  create function public.my_fahrschule_id() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
  create function public.theorie_darf(p_fs uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.aktiv, true) and p.fahrschule_id = p_fs and p.rolle in ('fahrlehrer','buero','fahrschule_admin','super_admin')) $$;
  create function public.buero_bearbeiter() returns text language sql stable as $$ select null::text $$;
  create function public.w24_ausgenommen() returns text[] language sql immutable as $$ select array['fahrschule_backups']::text[] $$;
  grant usage on schema public to authenticated, anon;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
  insert into public.fahrschulen values ('${A}','Muster'),('${B}','Fremd');
  insert into public.profiles values ('${FL}','${A}','fahrlehrer',true,'Anton Muster'),('${BFL}','${B}','fahrlehrer',true,'Berta Fremd'),('${AUS}','${A}','fahrlehrer',false,'Weg');
  insert into public.schueler (id, fahrschule_id, name) values ('s1','${A}','Mia Beispiel'),('s2','${A}','Ben Beispiel'),('s3','${A}','Cem Beispiel'),('sb','${B}','Fremd Person');
`);
await db.exec(sql("migrations/20261222_r3_t5_01_theorie_qr.sql"));
await db.exec(sql("migrations/20261222_r3_t5_01_theorie_qr.sql"));
ok("zweimal einspielbar, 4 Tabellen mit RLS", 4, (await q(`select count(*)::int n from pg_class where relname like 'theorie_qr_%' and relkind='r' and relrowsecurity`))[0].n);

ok("Sicherung: vier QR-Tabellen ausgenommen, alte Einträge bleiben, nichts doppelt", ["fahrschule_backups", "theorie_qr_ausweise", "theorie_qr_checkins", "theorie_qr_sitzungen", "theorie_qr_versuche"],
  (await q(`select public.w24_ausgenommen() a`))[0].a.slice().sort());

for (const t of ["ausweise", "sitzungen", "checkins", "versuche"]) {
  ok(`anon/angemeldet: Tabelle ${t} ist zu`, [true, true], [
    /permission denied/.test(await fehler(() => als("", () => q(`select * from public.theorie_qr_${t}`), "anon"))),
    /permission denied/.test(await fehler(() => als(FL, () => q(`select * from public.theorie_qr_${t}`))))]);
}
const anonDarf = (await q(`select p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'theorie_qr_%' and has_function_privilege('anon', p.oid, 'execute') order by 1`)).map((r) => r.proname);
ok("anon darf nur einchecken", ["theorie_qr_einchecken"], anonDarf);

// Ausweis
const k1 = (await f(FL, "public.theorie_qr_ausweis('s1')")).schluessel;
const k2 = (await f(FL, "public.theorie_qr_ausweis('s2')")).schluessel;
const k3 = (await f(FL, "public.theorie_qr_ausweis('s3')")).schluessel;
ok("Ausweis: 64 Zeichen, beim zweiten Mal derselbe", [64, true], [k1.length, (await f(FL, "public.theorie_qr_ausweis('s1')")).schluessel === k1]);
ok("Ausweis fremder Schüler: nein", "unbekannter_schueler", (await f(FL, "public.theorie_qr_ausweis('sb')")).fehler);
ok("abgeschalteter Zugang: keine Berechtigung", "keine_berechtigung", (await f(AUS, "public.theorie_qr_ausweis('s1')")).fehler);
ok("Ausweis fremde Fahrschule: nein", "unbekannter_schueler", (await f(BFL, "public.theorie_qr_ausweis('s1')")).fehler);

// Sitzung
const start = (uid, lekt, versatzMin, vor = 15, nach = 30) => f(uid, `public.theorie_qr_starten($1::text[], now() + make_interval(mins => $2), $3, $4)`, [lekt, versatzMin, vor, nach]);
ok("Lektion falsch", "lektion", (await start(FL, ["99"], 0)).fehler);
ok("Datum morgen: nein", "datum", (await f(FL, "public.theorie_qr_starten(array['1'], now() + interval '1 day')")).fehler);
ok("Datum weit weg", "datum", (await f(FL, "public.theorie_qr_starten(array['1'], now() - interval '5 days')")).fehler);
const S = (await start(FL, ["1", "2"], 0)).sitzung;
ok("Start liefert Sitzung", true, !!S);
ok("Neustart derselben Stunde: dieselbe Sitzung", S, (await start(FL, ["2", "1"], 0)).sitzung);
const fenster = async () => (await q(`select ab, bis from public.theorie_qr_sitzungen where id='${S}'`)).map((r) => [+r.ab, +r.bis])[0];
await start(FL, ["1", "2"], 0, 15, 90);
const lang = await fenster();
await start(FL, ["1", "2"], 0, 0, 30);
ok("laufendes Fenster wird nie verkürzt", lang, await fenster());
ok("aktive Sitzung wird gefunden", S, (await f(FL, "public.theorie_qr_sitzung_aktiv()")).sitzung);
const stand = () => f(FL, "public.theorie_qr_stand($1)", [S]);
const code = async () => (await stand()).code;
ok("Stand: offen mit 10-stelligem Code, niemand da", ["offen", 10, 0], await stand().then((r) => [r.zustand, r.code.length, r.anwesend.length]));
ok("Stand fremde Fahrschule: nichts", "sitzung", (await f(BFL, "public.theorie_qr_stand($1)", [S])).fehler);

const G = (n) => String(n).repeat(32).slice(0, 32);
const ein = (s, c, k, g) => f("", "public.theorie_qr_einchecken($1,$2,$3,$4)", [s, c, k, g], "anon");
const C = await code();
ok("falscher Code", "code_alt", (await ein(S, "0000000000", k1, G(1))).fehler);
ok("unbekannter Ausweis", "ausweis", (await ein(S, C, "f".repeat(64), G(9))).fehler);
const e1 = await ein(S, C, k1, G(1));
ok("Einchecken: ok, nur eigener Vorname", [true, false, "Mia", ["1", "2"]], [e1.ok, e1.schon, e1.vorname, e1.lektionen]);
ok("Antwort enthält keine anderen Daten", ["lektionen", "ok", "schon", "vorname"], Object.keys(e1).sort());
ok("Doppelscan zählt einmal", [true, true], await ein(S, C, k1, G(1)).then((r) => [r.ok, r.schon]));
ok("Teilnahme: 2 Zeilen, Fahrlehrer als Bearbeiter", [2, "Anton Muster", FL], await q(`select count(*)::int n, min(bearbeiter) b, min(fahrlehrer_id::text) f from public.theorie_teilnahme where schueler_id='s1'`).then((r) => [r[0].n, r[0].b, r[0].f]));
ok("zweiter Schüler vom selben Handy: nein", "handy", (await ein(S, C, k2, G(1))).fehler);
ok("zweiter Schüler vom eigenen Handy: ja", true, (await ein(S, C, k2, G(2))).ok);
// voriger Takt gilt, der davor nicht
const alt = async (n) => (await q(`select public.theorie_qr_code_fuer(geheim, floor(extract(epoch from now())/30)::bigint - ${n}) c from public.theorie_qr_sitzungen where id='${S}'`))[0].c;
ok("Code von vor 2 Takten: abgelehnt", "code_alt", (await ein(S, await alt(2), k3, G(3))).fehler);
ok("voriger Code gilt noch", true, (await ein(S, await alt(1), k3, G(3))).ok);
ok("Liste: 3 anwesend", ["Ben Beispiel", "Cem Beispiel", "Mia Beispiel"], (await stand()).anwesend.map((x) => x.name));

// Entfernen / Nachtragen
ok("Entfernen", true, (await f(FL, "public.theorie_qr_manuell($1,'s3',false)", [S])).ok);
ok("nach Entfernen 2", 2, (await stand()).anwesend.length);
ok("Entfernter kann nicht selbst zurück", "entfernt", (await ein(S, await code(), k3, G(3))).fehler);
ok("Nachtragen von Hand", true, (await f(FL, "public.theorie_qr_manuell($1,'s3',true)", [S])).ok);
ok("danach wieder 3, keine doppelten Zeilen", [3, 2], [(await stand()).anwesend.length, (await q(`select count(*)::int n from public.theorie_teilnahme where schueler_id='s3'`))[0].n]);
ok("Manuell fremde Fahrschule: nein", "sitzung", (await f(BFL, "public.theorie_qr_manuell($1,'sb',true)", [S])).fehler);
ok("Manuell fremder Schüler: nein", "unbekannter_schueler", (await f(FL, "public.theorie_qr_manuell($1,'sb',true)", [S])).fehler);

// Zeitfenster
const Sf = (await start(FL, ["3"], 0)).sitzung;
ok("Fenster: 15 Minuten vor bis 30 Minuten nach Beginn", [15, 30], await q(`select extract(epoch from beginn - ab)::int / 60 v, extract(epoch from bis - beginn)::int / 60 n from public.theorie_qr_sitzungen where id = '${Sf}'`).then((r) => [r[0].v, r[0].n]));
// Beginn in 60 Minuten: direkt setzen. Über „starten“ wäre das ab 23 Uhr schon morgen, und morgen lehnt der Server ab (24.12.2026: Test war deshalb nachts rot)
await db.query(`update public.theorie_qr_sitzungen set beginn = now() + interval '60 minutes', ab = now() + interval '45 minutes', bis = now() + interval '90 minutes' where id = $1`, [Sf]);
ok("zu früh", "zu_frueh", (await ein(Sf, "0000000000", k1, G(4))).fehler);
ok("zu früh: Stand ohne Code", ["zu_frueh", null], await f(FL, "public.theorie_qr_stand($1)", [Sf]).then((r) => [r.zustand, r.code]));
await db.query(`update public.theorie_qr_sitzungen set ab = now() - interval '2 hours', bis = now() - interval '1 minute' where id = $1`, [Sf]);
ok("nach dem Fenster abgelehnt", "vorbei", (await ein(Sf, "0000000000", k1, G(4))).fehler);
ok("Beenden", true, (await f(FL, "public.theorie_qr_beenden($1)", [S])).ok);
ok("nach Beenden abgelehnt", "vorbei", (await ein(S, C, k1, G(1))).fehler);

// Bremse, inaktive Schüler, neuer Ausweis
const S2 = (await start(FL, ["4"], 0)).sitzung;
for (let i = 0; i < 10; i++) await ein(S2, "0000000000", k1, G(5));
ok("Bremse je Handy/Schüler", ["zu_oft", "zu_oft"], [(await ein(S2, "0000000000", k1, G(5))).fehler, (await ein(S2, "0000000000", k1, G(6))).fehler]);
ok("andere Schüler trotzdem ok", true, (await ein(S2, (await f(FL, "public.theorie_qr_stand($1)", [S2])).code, k2, G(2))).ok);
await db.query(`delete from public.theorie_qr_versuche`);
await db.query(`insert into public.theorie_qr_versuche (sitzung_id, geraet) select $1, 'flut' || g from generate_series(1, 300) g`, [S2]);
ok("Flut ohne Ausweis: neues Handy wird gebremst", "zu_oft", (await ein(S2, "0000000000", "f".repeat(64), G(7))).fehler);
for (let i = 0; i < 10; i++) await ein(S2, "0000000000", k2, G(8));
ok("während der Flut greift die Bremse je Schüler trotzdem", "zu_oft", (await ein(S2, "0000000000", k2, G(8))).fehler);
ok("während der Flut: anderer Schüler kommt rein", true, (await ein(S2, (await f(FL, "public.theorie_qr_stand($1)", [S2])).code, k1, G(1))).ok);
await db.query(`delete from public.theorie_qr_versuche`);
await db.query(`update public.schueler set inaktiv_seit = current_date where id='s3'`);
ok("inaktiver Schüler: abgelehnt", "ausweis", (await ein(S2, (await f(FL, "public.theorie_qr_stand($1)", [S2])).code, k3, G(3))).fehler);
const k1neu = (await f(FL, "public.theorie_qr_ausweis('s1', true)")).schluessel;
ok("neuer Ausweis: alter gilt nicht", ["ausweis", true], [(await ein(S2, (await f(FL, "public.theorie_qr_stand($1)", [S2])).code, k1, G(1))).fehler, (await ein(S2, (await f(FL, "public.theorie_qr_stand($1)", [S2])).code, k1neu, G(1))).ok]);

// Rückweg
await db.exec(sql("rueckweg/20261222_r3_t5_01_rueckweg.sql"));
ok("Rückweg: QR weg, Anwesenheiten bleiben", [0, true], [(await q(`select count(*)::int n from pg_proc where proname like 'theorie_qr_%'`))[0].n, (await q(`select count(*)::int n from public.theorie_teilnahme`))[0].n > 0]);
console.log(bad ? `${bad} Abweichungen` : "Alles gut.");
process.exit(bad ? 1 : 0);
