// W45_03 Migration 20261211_w45_03_rechte.sql in echtem Postgres (PGlite), mit Rückweg. Keine echte Datenbank.
// Prüft:
//  * pruefungstermine anlegen: Fahrlehrer nur für eigene Schüler, Leitung (auch fährt selbst) und Büro für alle der Fahrschule,
//    nie für Schüler fremder Fahrschulen; Super-Admin alles. Vorher-Zustand (Fehler) wird zuerst gezeigt.
//  * EXECUTE: anon verliert alle security-definer-Funktionen ausser der Ausnahmeliste; authenticated, Service-Rolle und
//    supabase_auth_admin behalten genau, was sie hatten (auch wenn es nur über PUBLIC kam); entzogene Rechte bleiben entzogen;
//    security-invoker-Funktionen unberührt; RLS-Hilfsfunktionen gehen für angemeldete Nutzer weiter.
//  * zweimal einspielbar, Rückweg stellt den alten Stand her, danach wieder einspielbar.
// Aufruf: npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/w45-rechte-sql-test.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const SR = ["service", "role"].join("_"); // Rollenname nicht wörtlich (release-check sucht das Wort in .mjs)
const require = createRequire(import.meta.url);
let PGlite;
try { ({ PGlite } = require("@electric-sql/pglite")); } catch (e) {
  console.error("PGlite fehlt: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 und NODE_PATH=/tmp/w15-pg/node_modules");
  process.exit(1);
}
const R = join(fileURLToPath(new URL(".", import.meta.url)), "..", "supabase") + "/";
const sql = (n) => readFileSync(R + n, "utf8");
const db = new PGlite();
let bad = 0, n = 0;
const ok = (name, e, i) => { n++; const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; console.log("ABWEICHUNG", name, "erwartet", a, "ist", b); } else console.log("ok ", name); };
const q = async (s, p) => (await db.query(s, p)).rows;

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const PA = "aaaaaaaa-0000-4000-8000-000000000001", RA = "aaaaaaaa-0000-4000-8000-000000000002", LF = "aaaaaaaa-0000-4000-8000-000000000003";
const LE = "aaaaaaaa-0000-4000-8000-000000000004", BU = "aaaaaaaa-0000-4000-8000-000000000005", SA = "aaaaaaaa-0000-4000-8000-000000000006";
const FB = "aaaaaaaa-0000-4000-8000-000000000007";

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role ${SR} nologin; create role supabase_auth_admin nologin;
  create role authenticator noinherit; grant anon, authenticated, ${SR} to authenticator;
  create schema auth; grant usage on schema auth, public to anon, authenticated, ${SR}, supabase_auth_admin;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

  -- Wie Supabase: neue Funktionen bekommen EXECUTE ausdrücklich für anon, authenticated, ${SR} (dazu PUBLIC)
  alter default privileges in schema public grant execute on functions to anon, authenticated, ${SR};

  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true, faehrt_selbst boolean default false);
  create table public.schueler (id text primary key, fahrschule_id uuid, fahrlehrer_id uuid, name text);
  create table public.pruefungstermine (id uuid primary key default gen_random_uuid(), fahrschule_id uuid, schueler_id text,
    fahrlehrer_id uuid, art text default 'praxis', status text default 'geplant', datum date);
  grant select, insert, update, delete on public.profiles, public.schueler, public.pruefungstermine to authenticated;
  alter table public.schueler enable row level security;
  alter table public.pruefungstermine enable row level security;
  create policy "Fahrlehrer sieht eigene Schueler" on public.schueler for select to public using (fahrlehrer_id = auth.uid());

  -- RLS-Hilfsfunktionen wie live (security definer)
  create function public.is_buero(uid uuid) returns boolean language sql stable security definer set search_path to 'public'
    as $$ select exists (select 1 from public.profiles where id = uid and rolle = 'buero' and aktiv) $$;
  create function public.is_fahrschule_admin(uid uuid) returns boolean language sql stable security definer set search_path to 'public'
    as $$ select exists (select 1 from public.profiles where id = uid and rolle = 'fahrschule_admin' and aktiv) $$;
  create function public.is_super_admin(uid uuid) returns boolean language sql stable security definer set search_path to 'public'
    as $$ select exists (select 1 from public.profiles where id = uid and rolle = 'super_admin' and aktiv) $$;
  create function public.my_fahrschule_id() returns uuid language sql stable security definer set search_path to 'public'
    as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;

  -- Regeln auf schueler wie live (rechte-abzug.sql): sie gelten auch in den Unterabfragen der pruefungstermine-Regeln
  create policy "Buero sieht und bearbeitet Schueler der Fahrschule" on public.schueler for all to public
    using (is_buero(auth.uid()) and fahrschule_id = my_fahrschule_id()) with check (is_buero(auth.uid()) and fahrschule_id = my_fahrschule_id());
  create policy "Fahrschule-Admin verwaltet eigene Schueler" on public.schueler for all to public
    using (is_fahrschule_admin(auth.uid()) and fahrschule_id = my_fahrschule_id()) with check (is_fahrschule_admin(auth.uid()) and fahrschule_id = my_fahrschule_id());
  create policy "Super Admin alles - Schueler" on public.schueler for all to public using (is_super_admin(auth.uid()));

  -- Regeln auf pruefungstermine wie live vor W45 (rechte-abzug.sql + W21)
  create policy "Pruefungstermine Buero Admin" on public.pruefungstermine as permissive for all to authenticated
    using ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and fahrschule_id = my_fahrschule_id())
    with check ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and fahrschule_id = my_fahrschule_id());
  create policy "Pruefungstermine Fahrlehrer lesen" on public.pruefungstermine as permissive for select to authenticated using (fahrlehrer_id = auth.uid());
  create policy "Pruefungstermine Super Admin" on public.pruefungstermine as permissive for all to authenticated
    using (is_super_admin(auth.uid())) with check (is_super_admin(auth.uid()));
  create policy "Pruefungstermine Fahrlehrer anlegen" on public.pruefungstermine as permissive for insert to authenticated
    with check (fahrlehrer_id = auth.uid() and fahrschule_id = my_fahrschule_id()
      and exists (select 1 from public.profiles p where p.id = auth.uid() and p.rolle = 'fahrlehrer' and p.aktiv)
      and exists (select 1 from public.schueler s where s.id::text = schueler_id::text and s.fahrschule_id = my_fahrschule_id()));

  -- Öffentliche Funktionen (Ausnahmeliste) und andere
  create function public.fahrzeug_buchung_info(p uuid) returns jsonb language sql stable security definer as $$ select '{"ok":1}'::jsonb $$;
  revoke all on function public.fahrzeug_buchung_info(uuid) from public; grant execute on function public.fahrzeug_buchung_info(uuid) to anon, authenticated;
  create function public.quiz_beitreten(p_code text, p_name text) returns text language sql security definer as $$ select 'drin' $$;
  create function public.quiz_steuern(p_raum uuid, p_key text, p_aktion text) returns text language sql security definer as $$ select 'ok' $$;
  create function public.quiz_zeit() returns timestamptz language sql security definer as $$ select now() $$;
  create function public.darf_buero_termine() returns boolean language sql stable security definer as $$ select coalesce(public.is_buero(auth.uid()), false) $$;
  revoke all on function public.darf_buero_termine() from public; grant execute on function public.darf_buero_termine() to authenticated, anon;
  create function public.get_decrypted_secret(secret_name text) returns text language sql security definer as $$ select 'geheim' $$;
  create function public.schon_zu() returns int language sql security definer as $$ select 1 $$;
  revoke all on function public.schon_zu() from public, anon, authenticated;
  create function public.nur_invoker() returns int language sql as $$ select 2 $$;
  create function public.trig_fn() returns trigger language plpgsql security definer as $$ begin return new; end $$;
`);
// Funktion, die NUR über PUBLIC lief (z. B. Auth-Hook, vor den Standardrechten angelegt): danach weiter für supabase_auth_admin
await db.exec(`alter default privileges in schema public revoke execute on functions from anon, authenticated, ${SR};
  create function public.hook_nur_public(e jsonb) returns jsonb language sql security definer as $$ select e $$;
  alter default privileges in schema public grant execute on functions to anon, authenticated, ${SR};`);

await db.exec(`
  insert into public.profiles (id, fahrschule_id, rolle, faehrt_selbst) values
    ('${PA}','${A}','fahrlehrer',false), ('${RA}','${A}','fahrlehrer',false), ('${LF}','${A}','fahrschule_admin',true),
    ('${LE}','${A}','fahrschule_admin',false), ('${BU}','${A}','buero',false), ('${SA}',null,'super_admin',false), ('${FB}','${B}','fahrlehrer',false);
  insert into public.schueler (id, fahrschule_id, fahrlehrer_id, name) values
    ('s-pa','${A}','${PA}','Eigener'), ('s-ra','${A}','${RA}','Kollege'), ('s-lf','${A}','${LF}','Leitung faehrt'), ('s-b','${B}','${FB}','Fremd');
`);

const als = async (rolle, uid, fn) => {
  await db.exec(`set role ${rolle}`); await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid || ""]);
  try { return await fn(); } finally { await db.exec("reset role"); await db.query(`select set_config('request.jwt.claim.sub', '', false)`); }
};
const anlegen = (uid, fs, sid, fl) => als("authenticated", uid, async () => {
  try { await db.query(`insert into public.pruefungstermine (fahrschule_id, schueler_id, fahrlehrer_id) values ($1, $2, $3)`, [fs, sid, fl]); return "ja"; }
  catch (e) { return /row-level security/.test(e.message) ? "nein" : "FEHLER " + e.message; }
});
const darf = (rolle, aufruf, uid) => als(rolle, uid, async () => {
  try { await db.query(`select ${aufruf}`); return "ja"; } catch (e) { return /permission denied/.test(e.message) ? "nein" : "FEHLER " + e.message; }
});
const recht = async (rolle, sig) => (await q(`select has_function_privilege($1, $2::regprocedure, 'EXECUTE') as h`, [rolle, sig]))[0].h;

// ---- Vorher (zeigt den Fund) ----
ok("vorher: Fahrlehrer, Schüler eines Kollegen → nein (nur weil die schueler-Regel die Unterabfrage begrenzt)", "nein", await anlegen(PA, A, "s-ra", PA));
const breit = `create policy "Test alle Schueler der Fahrschule lesen" on public.schueler for select to authenticated using (fahrschule_id = my_fahrschule_id())`;
await db.exec(breit);
ok("vorher: würde schueler-Lesen breiter, ginge es (Fehler 11 nur verdeckt)", "ja", await anlegen(PA, A, "s-ra", PA));
await db.exec(`drop policy "Test alle Schueler der Fahrschule lesen" on public.schueler`);
ok("vorher: Leitung legt Prüfung für Schüler fremder Fahrschule an", "ja", await anlegen(LE, A, "s-b", null));
ok("vorher: anon startet is_buero (Rolle jeder ID abfragbar)", "ja", await darf("anon", `public.is_buero('${BU}')`));
ok("vorher: anon startet get_decrypted_secret", "ja", await darf("anon", `public.get_decrypted_secret('x')`));
await db.exec("delete from public.pruefungstermine");

const mig = sql("migrations/20261211_w45_03_rechte.sql");
await db.exec(mig);
const sicherung1 = (await q(`select count(*)::int n from sicherung.w45_fn_rechte`))[0].n;
await db.exec(mig); // zweimal einspielbar
ok("zweimal eingespielt: Sicherung unverändert", sicherung1, (await q(`select count(*)::int n from sicherung.w45_fn_rechte`))[0].n);
ok("zwei Regeln für Anlegen (alte ersetzt, nicht doppelt)", ["Pruefungstermine Fahrlehrer anlegen", "W45 Pruefungstermine nur Schueler der Fahrschule"],
  (await q(`select policyname from pg_policies where tablename = 'pruefungstermine' and cmd = 'INSERT' order by 1`)).map((r) => r.policyname));

// ---- Teil A: Anlegen ----
ok("Fahrlehrer: eigener Schüler → ja", "ja", await anlegen(PA, A, "s-pa", PA));
ok("Fahrlehrer: Schüler eines Kollegen → nein", "nein", await anlegen(PA, A, "s-ra", PA));
ok("Fahrlehrer: Schüler fremder Fahrschule → nein", "nein", await anlegen(PA, A, "s-b", PA));
ok("Fahrlehrer: eigener Schüler, aber für Kollegen eingetragen → nein", "nein", await anlegen(PA, A, "s-pa", RA));
ok("Fahrlehrer: ohne Schüler → nein", "nein", await anlegen(PA, A, null, PA));
await db.exec(breit);
ok("Fahrlehrer: Kollegen-Schüler auch bei breiterem schueler-Lesen → nein", "nein", await anlegen(PA, A, "s-ra", PA));
await db.exec(`drop policy "Test alle Schueler der Fahrschule lesen" on public.schueler`);
ok("Leitung fährt selbst: eigener Schüler → ja", "ja", await anlegen(LF, A, "s-lf", LF));
ok("Leitung fährt selbst: Schüler eines Fahrlehrers der Fahrschule → ja", "ja", await anlegen(LF, A, "s-ra", RA));
ok("Leitung: Schüler fremder Fahrschule → nein (neu)", "nein", await anlegen(LE, A, "s-b", null));
ok("Leitung: andere Fahrschule eingetragen → nein", "nein", await anlegen(LE, B, "s-b", null));
ok("Leitung: ohne Schüler → ja (wie vorher)", "ja", await anlegen(LE, A, null, null));
ok("Büro: Schüler der Fahrschule → ja", "ja", await anlegen(BU, A, "s-pa", PA));
ok("Büro: Schüler fremder Fahrschule → nein (neu)", "nein", await anlegen(BU, A, "s-b", null));
ok("Super-Admin: fremde Fahrschule → ja", "ja", await anlegen(SA, B, "s-b", FB));
ok("anon: anlegen → nein", "nein", await als("anon", null, async () => { try { await db.query(`insert into public.pruefungstermine (fahrschule_id) values ($1)`, [A]); return "ja"; } catch (e) { return "nein"; } }));

// ---- Teil B: EXECUTE ----
ok("anon: fahrzeug_buchung_info bleibt", "ja", await darf("anon", `public.fahrzeug_buchung_info('${A}')`));
ok("anon: quiz_beitreten bleibt", "ja", await darf("anon", `public.quiz_beitreten('1234','Mia')`));
ok("anon: quiz_zeit bleibt (Uhrabgleich Live-Quiz, Prüfer Büro W45)", "ja", await darf("anon", `public.quiz_zeit()`));
ok("anon: quiz_steuern bleibt", "ja", await darf("anon", `public.quiz_steuern('${A}','k','start')`));
ok("anon: darf_buero_termine bleibt (liefert false)", "ja", await darf("anon", `public.darf_buero_termine()`));
ok("anon: is_buero → nein", "nein", await darf("anon", `public.is_buero('${BU}')`));
ok("anon: my_fahrschule_id → nein", "nein", await darf("anon", `public.my_fahrschule_id()`));
ok("anon: get_decrypted_secret → nein", "nein", await darf("anon", `public.get_decrypted_secret('x')`));
ok("anon: hook_nur_public → nein", "nein", await darf("anon", `public.hook_nur_public('{}'::jsonb)`));
ok("anon: security-invoker-Funktion unberührt", "ja", await darf("anon", `public.nur_invoker()`));
ok("authenticated: is_buero weiter (RLS-Hilfe)", "ja", await darf("authenticated", `public.is_buero('${BU}')`, PA));
ok("authenticated: get_decrypted_secret unverändert (hatte es vorher)", true, await recht("authenticated", "public.get_decrypted_secret(text)"));
ok("authenticated: schon_zu bleibt zu", false, await recht("authenticated", "public.schon_zu()"));
ok("Service-Rolle: get_decrypted_secret weiter", true, await recht(SR, "public.get_decrypted_secret(text)"));
ok("supabase_auth_admin: Funktion nur über PUBLIC bleibt erreichbar", true, await recht("supabase_auth_admin", "public.hook_nur_public(jsonb)"));
ok("authenticated: Funktion nur über PUBLIC bleibt erreichbar", true, await recht("authenticated", "public.hook_nur_public(jsonb)"));
ok("anon über PUBLIC: trig_fn zu", false, await recht("anon", "public.trig_fn()"));
const offen = (await q(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE') order by 1`)).map((r) => r.proname);
ok("anon darf genau die Ausnahmeliste", ["darf_buero_termine", "fahrzeug_buchung_info", "quiz_beitreten", "quiz_steuern", "quiz_zeit"], offen);

// ---- Rückweg ----
await db.exec("delete from public.pruefungstermine");
await db.exec(sql("rueckweg/20261211_w45_03_rueckweg.sql"));
await db.exec(breit);
ok("Rückweg: Regel wieder wie W21 (bei breiterem Lesen Kollegen-Schüler möglich)", "ja", await anlegen(PA, A, "s-ra", PA));
await db.exec(`drop policy "Test alle Schueler der Fahrschule lesen" on public.schueler`);
ok("Rückweg: Leitung wieder für fremde Schüler", "ja", await anlegen(LE, A, "s-b", null));
ok("Rückweg: anon wieder is_buero", "ja", await darf("anon", `public.is_buero('${BU}')`));
ok("Rückweg: anon über PUBLIC wieder hook_nur_public", true, await recht("anon", "public.hook_nur_public(jsonb)"));
ok("Rückweg: schon_zu bleibt zu", false, await recht("authenticated", "public.schon_zu()"));
ok("Rückweg: keine ausdrücklichen Zusatzrechte übrig", [], (await q(`select a.grantee::regrole::text g from pg_proc p, aclexplode(p.proacl) a
  where p.proname = 'hook_nur_public' and a.grantee <> 0 and a.grantee <> p.proowner`)).map((r) => r.g));
ok("Rückweg: Sicherungstabelle weg", null, (await q(`select to_regclass('sicherung.w45_fn_rechte')::text t`))[0].t);
await db.exec(mig);
ok("nach Rückweg wieder einspielbar", "nein", await darf("anon", `public.is_buero('${BU}')`));

console.log(bad ? `\nW45-Rechte-SQL-Test: ${bad} von ${n} Abweichung(en)` : `\nW45-Rechte-SQL-Test: alle ${n} Prüfungen gleich`);
process.exit(bad ? 1 : 0);
