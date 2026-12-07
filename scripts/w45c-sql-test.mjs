// W45c Punkte 23, 24, 25, 26 (Server): Migrationen 20261212_w45c_02 bis _04 in echtem Postgres (PGlite), mit Rückweg.
// Prüft: Fahrlehrer ändert nur Prüfungen eigener Schüler und nie den Schüler (Büro/Leitung alles); Weitergeben nimmt geplante
// Prüfungen ohne Kalender-Spiegel mit; Fensterzahl nie unter ein belegtes Fenster; Umschreiber im Überblick nur aus
// ausbildungsart; Fahrlehrer legt Schüler nie mit Büro-Feldern an; Einstellungen: nur geänderte Schlüssel (jsonb-Merge).
// Die Attrappe (Tabellen, Auslöser wie live) ist aus scripts/w21-sql-test.mjs übernommen. Keine echte Datenbank.
// Aufruf: npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/w45c-sql-test.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const require = createRequire(import.meta.url);
let PGlite;
try { ({ PGlite } = require("@electric-sql/pglite")); } catch (e) {
  console.error("PGlite fehlt: npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 und NODE_PATH=/tmp/w15-pg/node_modules");
  process.exit(1);
}
process.on("unhandledRejection", (e) => { console.error("ABBRUCH: " + (e && e.message)); process.exit(1); });
const lies = (p) => readFileSync(join(ROOT, p), "utf8");
const LIVE = lies("scripts/sql/w21-live-ausloeser.sql");
const W21 = lies("supabase/migrations/20261203_w21_01_pruefungstage.sql"), W45 = lies("supabase/migrations/20261211_w45_03_rechte.sql");
const K6 = lies("supabase/migrations/20261122_k6_01_schueler_ueberblick.sql"), R02 = lies("supabase/migrations/20261124_rechte_02_theorie_fahrlehrer.sql");
const M2 = lies("supabase/migrations/20261212_w45c_02_pruefungen.sql"), M3 = lies("supabase/migrations/20261212_w45c_03_umschreiber.sql"), M4 = lies("supabase/migrations/20261212_w45c_04_konfig_merge.sql");
const RK2 = lies("supabase/rueckweg/20261212_w45c_02_rueckweg.sql"), RK3 = lies("supabase/rueckweg/20261212_w45c_03_rueckweg.sql"), RK4 = lies("supabase/rueckweg/20261212_w45c_04_rueckweg.sql");
let faelle = 0, fehler = 0;
function ok(name, bedingung, detail) {
  faelle++;
  if (bedingung) console.log("ok   " + name);
  else { fehler++; console.log("FEHLER " + name + (detail !== undefined ? "\n       " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); }
}
const SR = ["service", "role"].join("_");
const FS = "11111111-1111-1111-1111-111111111111", FS2 = "22222222-2222-2222-2222-222222222222";
const U = { buero: "a0000000-0000-0000-0000-000000000001", fl1: "a0000000-0000-0000-0000-000000000002", fl2: "a0000000-0000-0000-0000-000000000003",
  leitung: "a0000000-0000-0000-0000-000000000004", fremd: "a0000000-0000-0000-0000-000000000005" };

// ---------- Attrappe (aus w21-sql-test.mjs) ----------
async function baueDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role ${SR} bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    create table auth.users (instance_id uuid, id uuid primary key, aud text, role text, email text unique, encrypted_password text,
      email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz);
    create table public.fahrschulen (id uuid primary key, name text, slug text not null unique);
    insert into public.fahrschulen values ('${FS}', 'Test', 'test'), ('${FS2}', 'Andere', 'andere');
    create table public.profiles (id uuid primary key, email text, name text, rolle text not null default 'fahrlehrer', fahrschule_id uuid, aktiv boolean not null default true, faehrt_selbst boolean default false);
    create function public.handle_new_user() returns trigger language plpgsql security definer set search_path to 'public' as $$
      begin insert into public.profiles (id, email, rolle, aktiv) values (new.id, new.email, 'fahrlehrer', true); return new; end $$;
    create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
    insert into public.profiles (id, rolle, fahrschule_id, aktiv, faehrt_selbst) values ('${U.buero}', 'buero', '${FS}', true, false), ('${U.fl1}', 'fahrlehrer', '${FS}', true, false),
      ('${U.fl2}', 'fahrlehrer', '${FS}', true, false), ('${U.leitung}', 'fahrschule_admin', '${FS}', true, true), ('${U.fremd}', 'fahrlehrer', '${FS2}', true, false);
    create function public.is_super_admin(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin' and aktiv) $$;
    create function public.is_buero(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $$ select exists (select 1 from public.profiles where id = u and rolle = 'buero' and aktiv) $$;
    create function public.is_fahrschule_admin(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $$ select exists (select 1 from public.profiles where id = u and rolle = 'fahrschule_admin' and aktiv) $$;
    create function public.my_fahrschule_id() returns uuid language sql stable security definer set search_path to 'public' as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
    alter table public.profiles enable row level security;
    grant select on public.profiles to authenticated;
    create policy "Eigenes Profil lesen" on public.profiles for select using (auth.uid() = id);
    create table public.schueler (id text primary key, fahrschule_id uuid, fahrlehrer_id uuid, name text, zahlung_gesperrt_seit timestamptz, zahlung_gesperrt_grund text);
    create function public.schueler_reakt_gesperrt(s public.schueler) returns boolean language sql stable as $$ select false $$;
    -- Tabellen wie LIVE (Lese-SQL w21-1-lesen, 27.11.2026): Uhrzeiten als Text 'HH:MM' mit CHECK, Pflichtspalten, ID-Format
    create table public.kalender_termine (id text primary key check (id ~ '^[A-Za-z0-9_-]{1,64}$'), fahrschule_id uuid not null, fahrlehrer_id uuid not null,
      schueler_id text check (schueler_id is null or schueler_id ~ '^[A-Za-z0-9_-]{1,64}$'), datum date not null, von text, bis text,
      art text, fahrzeug text, status text, geloescht boolean not null default false, payload jsonb default '{}', erstellt_von uuid, aktualisiert_am timestamptz default now(),
      buero_fc_status text default 'offen', buero_fc_nachgereicht_am date, theorie_bestanden boolean, theorie_gesperrt_bis date, interessent_name text,
      interessent_telefon text, kurs_bezahlt boolean default false, admin_entfernt_am timestamptz, geloescht_am timestamptz,
      buero_fc_anzahl smallint check (buero_fc_anzahl is null or buero_fc_anzahl between 0 and 20),
      constraint kalender_termine_zeit_format check ((von is null or von ~ '^[0-9]{1,2}:[0-5][0-9]$') and (bis is null or bis ~ '^[0-9]{1,2}:[0-5][0-9]$')));
    create table public.kalender_pruefungen (id text primary key check (id ~ '^[A-Za-z0-9_-]{1,64}$'), fahrschule_id uuid not null, fahrlehrer_id uuid not null,
      schueler_id text check (schueler_id is null or schueler_id ~ '^[A-Za-z0-9_-]{1,64}$'), datum date, result text, pruefer text,
      attempt int, geloescht boolean not null default false, payload jsonb default '{}', erstellt_von uuid, aktualisiert_am timestamptz default now());
    create table public.pruefungstermine (id uuid primary key default gen_random_uuid(), fahrschule_id uuid not null references public.fahrschulen(id) on delete cascade,
      schueler_id text not null, fahrlehrer_id uuid references public.profiles(id) on delete set null, art text not null check (art in ('theorie', 'praxis')), klasse text,
      datum date not null, von text check (von is null or von ~ '^[0-9]{1,2}:[0-5][0-9]$'), pruefer text,
      status text not null default 'geplant' check (status in ('geplant', 'bestanden', 'nicht_bestanden', 'abgesagt')),
      entgelt_bezahlt boolean not null default false, tuev_gutschein boolean not null default false, as_portal boolean not null default false,
      kalender_termin_id text, notiz text, erstellt_von uuid default auth.uid(), erstellt_am timestamptz not null default now(), aktualisiert_am timestamptz not null default now());
    create table public.aenderungsprotokoll (id bigserial primary key, fahrschule_id uuid, tabelle text, datensatz_id text, feld text, alt text, neu text,
      geaendert_von uuid, bearbeiter text, grund text, erstellt_am timestamptz default now());
    create function public.termin_ist_nachweis(t public.kalender_termine) returns boolean language sql stable as $$ select false $$;
    create function public.buero_bearbeiter() returns text language sql stable as $$ select null::text $$;
    alter table public.kalender_termine enable row level security;
    alter table public.kalender_pruefungen enable row level security;
    alter table public.pruefungstermine enable row level security;
    alter table public.schueler enable row level security;
    grant select, insert, update, delete on public.kalender_termine, public.kalender_pruefungen, public.pruefungstermine, public.schueler to authenticated;
    create policy "Pruefungstermine Buero Admin" on public.pruefungstermine as permissive for all to authenticated
      using (((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and (fahrschule_id = my_fahrschule_id())))
      with check (((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and (fahrschule_id = my_fahrschule_id())));
    create policy "Pruefungstermine Fahrlehrer lesen" on public.pruefungstermine as permissive for select to authenticated using ((fahrlehrer_id = auth.uid()));
    create policy "Buero alle Termine" on public.kalender_termine for all to authenticated using ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and fahrschule_id = my_fahrschule_id())
      with check ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and fahrschule_id = my_fahrschule_id());
    create policy "Fahrlehrer eigene Termine" on public.kalender_termine for all to authenticated using (fahrlehrer_id = auth.uid()) with check (fahrlehrer_id = auth.uid());
    create policy "Buero alle Pruefungen" on public.kalender_pruefungen for all to authenticated using ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and fahrschule_id = my_fahrschule_id())
      with check ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and fahrschule_id = my_fahrschule_id());
    create policy "Fahrlehrer eigene Pruefungen" on public.kalender_pruefungen for all to authenticated using (fahrlehrer_id = auth.uid()) with check (fahrlehrer_id = auth.uid());
    create policy "Schueler lesen" on public.schueler for select to authenticated using (fahrschule_id = my_fahrschule_id());
    insert into public.schueler (id, fahrschule_id, fahrlehrer_id, name) select 's' || g, '${FS}', case when g <= 6 then '${U.fl1}'::uuid else '${U.fl2}'::uuid end, 'Schüler ' || g from generate_series(1, 14) g;
    insert into public.schueler (id, fahrschule_id, fahrlehrer_id, name, zahlung_gesperrt_seit, zahlung_gesperrt_grund) values ('sg', '${FS}', '${U.fl1}', 'Gesperrt', now(), 'Rechnung offen');
    insert into public.schueler (id, fahrschule_id, fahrlehrer_id, name) values ('sx', '${FS2}', '${U.fremd}', 'Fremd');
  `);
  await db.exec(`create function public.schueler_buchung_gesperrt(sid text) returns text language sql stable security definer set search_path to 'public' as $$
    select case when s.zahlung_gesperrt_seit is not null then coalesce(nullif(btrim(s.zahlung_gesperrt_grund), ''), 'Zahlung ausstehend') end from public.schueler s where s.id::text = sid $$;`);
  // Auslöser auf kalender_termine/kalender_pruefungen wörtlich wie live (Lese-Ergebnis 27.11.2026)
  await db.exec(LIVE);
  // Altbestand vor der Migration: eine Büro-Prüfung mit freier Uhrzeit und Kalender-Spiegel (wie abgleichKalender)
  await db.exec(`insert into public.pruefungstermine (id, fahrschule_id, schueler_id, art, klasse, datum, von, fahrlehrer_id, status, kalender_termin_id)
      values ('00000000-0000-0000-0000-0000000000a1', '${FS}', 's14', 'praxis', 'B', current_date + 20, '10:30', '${U.fl2}', 'geplant', 'ptalt00000000000000001');
    insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, schueler_id, datum, von, bis, art, status, geloescht, payload)
      values ('ptalt00000000000000001', '${FS}', '${U.fl2}', 's14', current_date + 20, '10:30', '12:00', 'pruefung', 'geplant', false, '{"note":"Praxisprüfung (vom Büro geplant)"}');`);
  return db;
}

async function als(db, uid, sql, params) {
  try {
    await db.exec("begin");
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [uid || ""]);
    await db.exec(uid === null ? "set local role anon" : "set local role authenticated");
    const r = await db.query(sql, params || []);
    await db.exec("commit");
    return { rows: r.rows, n: r.affectedRows };
  } catch (e) {
    try { await db.exec("rollback"); } catch (e2) {}
    return { fehler: String(e.message || e) };
  }
}
const eins = async (db, sql, p) => (await db.query(sql, p || [])).rows[0];
const alle = async (db, sql, p) => (await db.query(sql, p || [])).rows;
const pruefAbfrage = async (db, m) => (await db.query(m.slice(m.lastIndexOf("\nselect") + 1))).rows[0];

const db = await baueDb();
// Ergänzungen für K6, Rechte_02 und Einstellungen (Spalten wie live, soweit die Funktionen sie brauchen)
await db.exec(`
  alter table public.profiles add column if not exists klassen text[];
  alter table public.schueler add column status text default 'aktiv', add column aktualisiert_am timestamptz default now(), add column ausbildung jsonb default '{}'::jsonb,
    add column klasse text, add column ausbildungsart text not null default 'neu', add column vorbesitz jsonb, add column theorie_bestanden_am date,
    add column theorie_abgeschlossen_am date, add column inaktiv_seit date, add column vertrag_am date, add column auslands_fs jsonb, add column wohnsitz_de_seit date,
    add column reakt_status text not null default 'pruefen', add column reakt_bezahlt_bis date, add column reakt_notiz text, add column reakt_betrag numeric,
    add column b197_testfahrt_am date, add column antrag_am date, add column praxis_bestanden_am date, add column theorie_frist_bis date, add column erstellt_von uuid;
  create table public.schueler_verschiebungen (id bigserial primary key, schueler_id text, von_fahrlehrer_id uuid, zu_fahrlehrer_id uuid, verschoben_von uuid, fahrschule_id uuid, am timestamptz default now());
  create table public.theorie_teilnahme (schueler_id text, lektion text, entfernt_am timestamptz);
  create policy "Fahrlehrer legt Schueler an" on public.schueler for insert to authenticated with check (fahrschule_id = my_fahrschule_id());
  create policy "Buero aendert Schueler" on public.schueler for update to authenticated using ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and fahrschule_id = my_fahrschule_id());
  create policy "Fahrlehrer aendert eigene Schueler" on public.schueler for update to authenticated using (fahrlehrer_id = auth.uid());
  alter table public.fahrschulen add column konfiguration jsonb;
  alter table public.fahrschulen enable row level security;
  grant select, update on public.fahrschulen to authenticated;
  create policy "Fahrschule lesen" on public.fahrschulen for select to authenticated using (id = my_fahrschule_id());
  create policy "Leitung Buero aendert Fahrschule" on public.fahrschulen for update to authenticated
    using ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and id = my_fahrschule_id()) with check (id = my_fahrschule_id());
`);
for (const [n, m] of [["W21", W21], ["W45_03", W45], ["K6", K6], ["Rechte_02", R02]]) {
  let f = ""; try { await db.exec(m); } catch (e) { f = String(e.message); }
  ok("Vorher eingespielt: " + n, f === "", f);
}
await db.exec(`create trigger trg_schueler_buero_felder_schutz before insert or update on public.schueler for each row execute function public.schueler_buero_felder_schutz();`);
await db.exec(`update public.schueler set ausbildungsart = 'ersterwerb', ausbildung = '{"umschreiber": true}' where id = 's5';
               update public.schueler set ausbildungsart = 'umschreibung' where id = 's6';`);

// Prüfungen anlegen (Büro), Fahrlehrer fl1 hat s1–s6, fl2 hat s7–s14
const pt = async (werte) => {
  const k = Object.keys(werte), r = await als(db, U.buero, `insert into public.pruefungstermine (${k.join(", ")}) values (${k.map((_, i) => "$" + (i + 1)).join(", ")}) returning *`, k.map((x) => werte[x]));
  if (r.fehler) throw new Error(r.fehler); return r.rows[0];
};
const heute = (await eins(db, "select (now() at time zone 'Europe/Berlin')::date::text d")).d;
const plus = (n) => new Date(Date.parse(heute + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const p1 = await pt({ fahrschule_id: FS, schueler_id: "s1", art: "praxis", klasse: "B", datum: plus(10), von: "10:00", fahrlehrer_id: U.fl1 });
const pFremd = await pt({ fahrschule_id: FS, schueler_id: "s7", art: "praxis", klasse: "B", datum: plus(11), von: "10:00", fahrlehrer_id: U.fl1 }); // Schüler von fl2, Prüfung bei fl1

// ---------- Vorher (Fund 23 gezeigt) ----------
let r = await als(db, U.fl1, `update public.pruefungstermine set schueler_id = 's8' where id = $1 returning schueler_id`, [p1.id]);
ok("Vorher (Fehler): Fahrlehrer schreibt eigene Prüfung auf Kollegen-Schüler um", !r.fehler && r.rows[0] && r.rows[0].schueler_id === "s8", r);
await db.query(`update public.pruefungstermine set schueler_id = 's1' where id = $1`, [p1.id]);

// ---------- Migrationen ----------
for (const [n, m] of [["02", M2], ["03", M3], ["04", M4]]) {
  let f = ""; try { await db.exec(m); await db.exec(m); } catch (e) { f = String(e.message); }
  ok(`W45c_${n} zweimal einspielbar`, f === "", f);
}
ok("W45c_02 Prüf-Abfrage", JSON.stringify(await pruefAbfrage(db, M2)) === JSON.stringify({ aendern_regel: true, fahrlehrer_fest: true, schueler_fest: 1, weitergeben_pruefungen: true, schueler_mitnehmen: 1, fensterzahl: true }), await pruefAbfrage(db, M2));
ok("W45c_03 Prüf-Abfrage", JSON.stringify(await pruefAbfrage(db, M3)) === JSON.stringify({ erinnerung_ohne_echo: true, ueberblick_ohne_echo: true, anlegen_geschuetzt: true, ungeschuetzt_not_null: "" }), await pruefAbfrage(db, M3));
ok("W45c_04 Prüf-Abfrage", JSON.stringify(await pruefAbfrage(db, M4)) === JSON.stringify({ funktion: 1, invoker: true, fuer_anon: false }), await pruefAbfrage(db, M4));

// ---------- Punkt 23: Ändern ----------
r = await als(db, U.fl1, `update public.pruefungstermine set schueler_id = 's8' where id = $1 returning schueler_id`, [p1.id]);
ok("23: Fahrlehrer kann den Schüler nicht auf einen Kollegen-Schüler umschreiben", !!r.fehler, r);
r = await als(db, U.fl1, `update public.pruefungstermine set schueler_id = 's2' where id = $1 returning schueler_id`, [p1.id]);
ok("23: Fahrlehrer kann den Schüler auch nicht auf einen eigenen anderen Schüler umschreiben (W45c:schueler_fest)", /W45c:schueler_fest/.test(r.fehler || ""), r);
r = await als(db, U.fl1, `update public.pruefungstermine set von = '11:00' where id = $1 returning von`, [p1.id]);
ok("23: Fahrlehrer ändert die Uhrzeit seiner Prüfung (eigener Schüler)", !r.fehler && r.rows.length === 1 && String(r.rows[0].von).startsWith("11:00"), r);
r = await als(db, U.fl1, `update public.pruefungstermine set status = 'nicht_bestanden' where id = $1 returning status`, [pFremd.id]);
ok("23 (Prüfer App/Büro): Prüfungs-Fahrlehrer (vom Büro gewählt) trägt Ergebnis beim Schüler eines Kollegen ein", !r.fehler && r.rows.length === 1, r);
await db.query(`update public.pruefungstermine set status = 'geplant' where id = $1`, [pFremd.id]);
const pKollege = await pt({ fahrschule_id: FS, schueler_id: "s8", art: "praxis", klasse: "B", datum: plus(13), von: "10:00", fahrlehrer_id: U.fl2 });
r = await als(db, U.fl1, `update public.pruefungstermine set status = 'abgesagt' where id = $1 returning id`, [pKollege.id]);
ok("23: fremder Fahrlehrer (weder Prüfung noch Schüler) ändert nichts", !!r.fehler || r.rows.length === 0, r);
r = await als(db, U.fl1, `update public.pruefungstermine set fahrlehrer_id = $2 where id = $1 returning id`, [p1.id, U.fl2]);
ok("23: Fahrlehrer setzt den Fahrlehrer einer Prüfung nicht um (W45c:fahrlehrer_fest)", /W45c:fahrlehrer_fest/.test(r.fehler || ""), r);
r = await als(db, U.fl2, `update public.pruefungstermine set fahrlehrer_id = $2 where id = $1 returning id`, [pFremd.id, U.fl2]);
ok("23: auch der Fahrlehrer des Schülers zieht die Prüfung nicht an sich", !!r.fehler || r.rows.length === 0, r);
r = await als(db, U.fl1, `insert into public.pruefungstermine (fahrschule_id, schueler_id, art, klasse, datum, von, fahrlehrer_id) values ($1, 's9', 'praxis', 'B', $2, '09:00', $3) returning id`, [FS, plus(14), U.fl1]);
ok("23: Anlegen für einen fremden Schüler weiter verboten (W45_03)", !!r.fehler, r);
r = await als(db, U.buero, `update public.pruefungstermine set schueler_id = 's2' where id = $1 returning schueler_id`, [p1.id]);
ok("23: Büro darf den Schüler ändern", !r.fehler && r.rows[0].schueler_id === "s2", r);
r = await als(db, U.leitung, `update public.pruefungstermine set schueler_id = 's1' where id = $1 returning schueler_id`, [p1.id]);
ok("23: Leitung (fährt selbst) darf den Schüler ändern", !r.fehler && r.rows[0].schueler_id === "s1", r);
r = await als(db, U.fremd, `update public.pruefungstermine set von = '12:00' where id = $1 returning id`, [p1.id]);
ok("23: fremde Fahrschule ändert nichts", !!r.fehler || r.rows.length === 0, r);
r = await als(db, U.fl1, `insert into public.pruefungstermine (fahrschule_id, schueler_id, art, klasse, datum, von, fahrlehrer_id) values ($1, 's3', 'praxis', 'B', $2, '09:00', $3) returning id`, [FS, plus(12), U.fl1]);
ok("23: Anlegen für eigenen Schüler geht weiter (W45_03)", !r.fehler && r.rows.length === 1, r);

// ---------- Punkt 25: Weitergeben ----------
const ohneSpiegel = await pt({ fahrschule_id: FS, schueler_id: "s4", art: "theorie", datum: plus(5), fahrlehrer_id: U.fl1 });
const mitSpiegel = await pt({ fahrschule_id: FS, schueler_id: "s4", art: "praxis", klasse: "B", datum: plus(8), von: "09:00", fahrlehrer_id: U.fl1 });
const vorbei = await pt({ fahrschule_id: FS, schueler_id: "s4", art: "theorie", datum: plus(-3), fahrlehrer_id: U.fl1 });
const fertig = await pt({ fahrschule_id: FS, schueler_id: "s4", art: "theorie", datum: plus(6), fahrlehrer_id: U.fl1, status: "bestanden" });
const heuteFrueh = await pt({ fahrschule_id: FS, schueler_id: "s4", art: "theorie", datum: plus(0), von: "00:00", fahrlehrer_id: U.fl1 }); // heute schon begonnen
ok("25: Vorbereitung: Theorie-Prüfung ohne Kalender-Spiegel, Praxis mit", ohneSpiegel.kalender_termin_id === null && !!mitSpiegel.kalender_termin_id, [ohneSpiegel.kalender_termin_id, mitSpiegel.kalender_termin_id]);
r = await als(db, U.fl1, `select public.schueler_weitergeben('s4', $1) r`, [U.fl2]);
const w = r.rows && r.rows[0].r;
ok("25: Weitergeben ok, 1 Termin (Kalender) und 1 Prüfung ohne Spiegel", !r.fehler && w && w.ok === true && w.termine === 1 && w.pruefungen === 1, r.fehler || w);
const nach = Object.fromEntries((await alle(db, `select id, fahrlehrer_id from public.pruefungstermine where schueler_id = 's4'`)).map((x) => [x.id, x.fahrlehrer_id]));
ok("25: geplante Prüfungen (mit und ohne Spiegel) beim neuen Fahrlehrer", nach[ohneSpiegel.id] === U.fl2 && nach[mitSpiegel.id] === U.fl2, nach);
ok("25: vergangene und erledigte Prüfungen bleiben beim alten Fahrlehrer", nach[vorbei.id] === U.fl1 && nach[fertig.id] === U.fl1, nach);
ok("25 (Prüf-Team): heute schon begonnene, noch „geplant“ markierte Prüfung bleibt beim alten Fahrlehrer (Zeitregel wie Termine)", nach[heuteFrueh.id] === U.fl1, nach);
r = await als(db, U.fl2, `update public.pruefungstermine set von = null, datum = $2 where id = $1 returning id`, [ohneSpiegel.id, plus(7)]);
ok("25: neuer Fahrlehrer kann die übernommene Prüfung ändern", !r.fehler && r.rows.length === 1, r);
r = await als(db, U.fl2, `select public.schueler_weitergeben('s1', $1) r`, [U.fl2]);
ok("25: fremden Schüler weitergeben weiter verboten", r.rows && r.rows[0].r.fehler === "nicht_deiner", r);
// Prüf-Team: Büro und Leitung geben direkt über schueler.fahrlehrer_id weiter (Büro verschiebeSchueler, App schuelerVerschieben)
for (const [wer, sid] of [["Büro", "s5"], ["Leitung", "s6"]]) {
  const ohne = await pt({ fahrschule_id: FS, schueler_id: sid, art: "theorie", datum: plus(9), fahrlehrer_id: U.fl1 });
  const frueh = await pt({ fahrschule_id: FS, schueler_id: sid, art: "theorie", datum: plus(0), von: "00:00", fahrlehrer_id: U.fl1 });
  const alt2 = await pt({ fahrschule_id: FS, schueler_id: sid, art: "theorie", datum: plus(-2), fahrlehrer_id: U.fl1 });
  r = await als(db, wer === "Büro" ? U.buero : U.leitung, `update public.schueler set fahrlehrer_id = $2 where id = $1 returning fahrlehrer_id`, [sid, U.fl2]);
  const z = Object.fromEntries((await alle(db, `select id, fahrlehrer_id from public.pruefungstermine where id in ($1, $2, $3)`, [ohne.id, frueh.id, alt2.id])).map((x) => [x.id, x.fahrlehrer_id]));
  ok(`25 (Prüf-Team): ${wer} stellt Schüler um → künftige Prüfung ohne Spiegel geht mit, heute begonnene und vergangene bleiben`,
    !r.fehler && r.rows.length === 1 && z[ohne.id] === U.fl2 && z[frueh.id] === U.fl1 && z[alt2.id] === U.fl1, r.fehler || z);
  r = await als(db, U.fl2, `update public.pruefungstermine set datum = $2 where id = $1 returning id`, [ohne.id, plus(10)]);
  ok(`25 (Prüf-Team): neuer Fahrlehrer kann die Prüfung danach ändern (${wer})`, !r.fehler && r.rows.length === 1, r);
}

// ---------- Punkt 26: Fensterzahl ----------
const tag = (await als(db, U.buero, `insert into public.pruefungstage (fahrschule_id, datum, pruefer) values ($1, $2, 'XY') returning *`, [FS, plus(20)])).rows[0];
const f7 = await pt({ fahrschule_id: FS, schueler_id: "s9", art: "praxis", klasse: "B", pruefungstag_id: tag.id, fenster: 7, fahrlehrer_id: U.fl2 });
const f5 = await pt({ fahrschule_id: FS, schueler_id: "s10", art: "praxis", klasse: "B", pruefungstag_id: tag.id, fenster: 5, fahrlehrer_id: U.fl2 });
r = await als(db, U.buero, `update public.pruefungstage set fenster_zahl = 7 where id = $1 returning fenster_zahl`, [tag.id]);
ok("26: Fensterzahl unter belegtes Fenster → klarer Fehler W21:fenster_zahl_belegt", /W21:fenster_zahl_belegt/.test(r.fehler || ""), r);
r = await als(db, U.buero, `update public.pruefungstage set fenster_zahl = 8 where id = $1 returning fenster_zahl`, [tag.id]);
ok("26: Fensterzahl bis zum letzten belegten Fenster geht", !r.fehler && r.rows[0].fenster_zahl === 8, r);
await als(db, U.buero, `update public.pruefungstermine set status = 'abgesagt' where id = $1`, [f7.id]);
r = await als(db, U.buero, `update public.pruefungstage set fenster_zahl = 6, start = '08:30' where id = $1 returning fenster_zahl`, [tag.id]);
ok("26: abgesagte Prüfung in wegfallendem Fenster blockiert nicht mehr", !r.fehler && r.rows[0].fenster_zahl === 6, r);
const z5 = await eins(db, `select von, status from public.pruefungstermine where id = $1`, [f5.id]);
ok("26: verbliebene Prüfung rückt mit dem Start mit (08:30 + 5 × 55 = 13:05)", String(z5.von).startsWith("13:05"), z5);
ok("26: abgesagte bleibt abgesagt", (await eins(db, `select status from public.pruefungstermine where id = $1`, [f7.id])).status === "abgesagt");
// Rückweg-Gegenprobe zu Teil C weiter unten

// ---------- Punkt 24: Umschreiber + Anlegen ----------
r = await als(db, U.fl1, `select id, umschreiber from public.fs_schueler_ueberblick() where id in ('s5', 's6') order by id`);
ok("24: Überblick: nur ausbildungsart zählt (s5 mit App-Echo = kein Umschreiber, s6 Büro = Umschreiber)", !r.fehler && JSON.stringify(r.rows.map((x) => x.umschreiber)) === "[false,true]", r);
r = await als(db, U.fl1, `insert into public.schueler (id, fahrschule_id, fahrlehrer_id, name, klasse, ausbildungsart, vertrag_am, auslands_fs, wohnsitz_de_seit, reakt_status)
  values ('n1', $1, $2, 'Neu Muster', 'CE', 'umschreibung', $3, '[{"land":"Türkei"}]', $3, 'befreit') returning klasse, ausbildungsart, vertrag_am, auslands_fs, wohnsitz_de_seit, reakt_status`, [FS, U.fl1, plus(-30)]);
ok("24: Fahrlehrer legt an: Büro-Felder bekommen den Standardwert (neu / leer)", !r.fehler && JSON.stringify(r.rows[0]) === JSON.stringify({ klasse: null, ausbildungsart: "neu", vertrag_am: null, auslands_fs: null, wohnsitz_de_seit: null, reakt_status: "pruefen" }), r.fehler || r.rows[0]);
r = await als(db, U.fl1, `insert into public.schueler (id, fahrschule_id, fahrlehrer_id, name) values ('n2', $1, $2, 'Ohne Muster') returning ausbildungsart`, [FS, U.fl1]);
ok("24: Fahrlehrer legt ohne Büro-Felder an wie bisher", !r.fehler && r.rows[0].ausbildungsart === "neu", r);
r = await als(db, U.buero, `insert into public.schueler (id, fahrschule_id, fahrlehrer_id, name, klasse, ausbildungsart, vertrag_am, wohnsitz_de_seit) values ('n3', $1, $2, 'Buero Muster', 'B', 'umschreibung', $3, $3) returning klasse, ausbildungsart, vertrag_am`, [FS, U.fl1, plus(-30)]);
ok("24: Büro legt mit Büro-Feldern an (bleiben)", !r.fehler && r.rows[0].ausbildungsart === "umschreibung" && r.rows[0].klasse === "B" && !!r.rows[0].vertrag_am, r);
r = await als(db, U.leitung, `insert into public.schueler (id, fahrschule_id, fahrlehrer_id, name, ausbildungsart) values ('n4', $1, $2, 'Leitung Muster', 'umschreibung') returning ausbildungsart`, [FS, U.leitung]);
ok("24: Leitung (fährt selbst) legt mit Ausbildungsart an (bleibt)", !r.fehler && r.rows[0].ausbildungsart === "umschreibung", r);
r = await als(db, U.fl1, `update public.schueler set wohnsitz_de_seit = $1 where id = 'n1' returning wohnsitz_de_seit`, [plus(-10)]);
ok("24: Ändern von „Wohnsitz seit“ durch den eigenen Fahrlehrer bleibt erlaubt (wie bisher)", !r.fehler && r.rows.length === 1, r);
r = await als(db, U.fl1, `update public.schueler set ausbildungsart = 'umschreibung' where id = 'n1' returning id`);
ok("24: Ausbildungsart ändern bleibt Büro-Sache (wie bisher)", /nur das Büro/.test(r.fehler || ""), r);
// Prüf-Team: Spalte NOT NULL ohne Standard → Wert bleibt stehen (sonst könnte kein Fahrlehrer mehr anlegen)
await db.exec(`update public.schueler set klasse = 'B' where klasse is null; alter table public.schueler alter column klasse set not null;`);
ok("24 (Prüf-Team): Prüf-Abfrage nennt die ungeschützte Spalte", (await pruefAbfrage(db, M3)).ungeschuetzt_not_null === "klasse", await pruefAbfrage(db, M3));
r = await als(db, U.fl1, `insert into public.schueler (id, fahrschule_id, fahrlehrer_id, name, klasse, ausbildungsart) values ('n5', $1, $2, 'Pflicht Muster', 'CE', 'umschreibung') returning klasse, ausbildungsart`, [FS, U.fl1]);
ok("24 (Prüf-Team): NOT NULL ohne Standard: Anlegen klappt, Wert bleibt; andere Felder trotzdem auf Standard", !r.fehler && r.rows[0].klasse === "CE" && r.rows[0].ausbildungsart === "neu", r.fehler || r.rows[0]);
await db.exec(`alter table public.schueler alter column klasse drop not null;`);

// ---------- Punkt 26: Einstellungen jsonb-Merge ----------
await db.query(`update public.fahrschulen set konfiguration = '{"ueProWoche": 40, "akademieVermittlung": {"an": true}}' where id = $1`, [FS]);
r = await als(db, U.buero, `select public.fahrschule_konfig_setzen($1, '{"reaktivierungBetrag": 79}') k`, [FS]);
ok("26: Büro setzt einen Schlüssel, die anderen bleiben", !r.fehler && r.rows[0].k.ueProWoche === 40 && r.rows[0].k.reaktivierungBetrag === 79 && r.rows[0].k.akademieVermittlung.an === true && Object.keys(r.rows[0].k).length === 3, r.fehler || r.rows[0].k);
await db.query(`update public.fahrschulen set konfiguration = konfiguration || '{"vomAnderenPc": 7}' where id = $1`, [FS]); // anderer PC dazwischen
r = await als(db, U.leitung, `select public.fahrschule_konfig_setzen($1, '{"ueProWoche": 45}') k`, [FS]);
ok("26: zweiter PC dazwischen: nichts geht verloren", !r.fehler && r.rows[0].k.vomAnderenPc === 7 && r.rows[0].k.ueProWoche === 45 && r.rows[0].k.reaktivierungBetrag === 79, r.fehler || r.rows[0].k);
r = await als(db, U.fl1, `select public.fahrschule_konfig_setzen($1, '{"ueProWoche": 1}') k`, [FS]);
ok("26: Fahrlehrer ändert nichts (Regeln der Tabelle gelten, null)", !r.fehler && r.rows[0].k === null && (await eins(db, `select konfiguration->>'ueProWoche' u from public.fahrschulen where id = $1`, [FS])).u === "45", r);
r = await als(db, U.buero, `select public.fahrschule_konfig_setzen($1, '{"ueProWoche": 1}') k`, [FS2]);
ok("26: fremde Fahrschule: null, nichts geändert", !r.fehler && r.rows[0].k === null, r);
r = await als(db, U.buero, `select public.fahrschule_konfig_setzen($1, '[1]') k`, [FS]);
ok("26: kein Objekt → Fehler", !!r.fehler, r);
r = await als(db, null, `select public.fahrschule_konfig_setzen($1, '{"a": 1}') k`, [FS]);
ok("26: ohne Anmeldung kein Aufruf", !!r.fehler, r);

// ---------- Rückwege ----------
for (const [n, m] of [["02", RK2], ["03", RK3], ["04", RK4]]) {
  let f = ""; try { await db.exec(m); } catch (e) { f = String(e.message); }
  ok(`Rückweg ${n} läuft`, f === "", f);
}
ok("Rückweg 02: alte Regel, kein Auslöser, Weitergeben ohne Prüfungen", (await eins(db, `select
    (select position('s.fahrlehrer_id = auth.uid()' in with_check) = 0 from pg_policies where tablename = 'pruefungstermine' and policyname = 'Pruefungstermine Fahrlehrer eigene aendern') a,
    (select count(*)::int from pg_trigger where tgname = 'trg_pt_a_schueler_fest') = 0 b,
    position('pruefungen' in pg_get_functiondef('public.schueler_weitergeben(text, uuid)'::regprocedure)) = 0 c,
    position('fenster_zahl_belegt' in pg_get_functiondef('public.pruefungstag_schutz'::regproc)) = 0 d`).then((x) => x.a && x.b && x.c && x.d)) === true);
r = await als(db, U.fl1, `update public.pruefungstermine set schueler_id = 's8' where id = $1 returning schueler_id`, [p1.id]);
ok("Rückweg 02: alter Stand wieder da (Fehler wieder möglich)", !r.fehler && r.rows.length === 1, r);
await db.query(`update public.pruefungstermine set schueler_id = 's1' where id = $1`, [p1.id]);
r = await als(db, U.fl1, `select id, umschreiber from public.fs_schueler_ueberblick() where id = 's5'`);
ok("Rückweg 03: Überblick zählt das App-Echo wieder", !r.fehler && r.rows[0].umschreiber === true, r);
ok("Rückweg 02: Auslöser schueler_pruefungen_mit weg", (await eins(db, `select count(*)::int n from pg_trigger where tgname = 'trg_schueler_pruefungen_mit'`)).n === 0);
ok("Rückweg 04: Funktion weg", (await eins(db, `select to_regprocedure('public.fahrschule_konfig_setzen(uuid, jsonb)') is null x`)).x === true);
for (const [n, m] of [["02", M2], ["03", M3], ["04", M4]]) {
  let f = ""; try { await db.exec(m); } catch (e) { f = String(e.message); }
  ok(`nach Rückweg wieder einspielbar: ${n}`, f === "", f);
}
console.log(`\nW45c-SQL: ${faelle - fehler} ok, ${fehler} Fehler`);
process.exit(fehler ? 1 : 0);
