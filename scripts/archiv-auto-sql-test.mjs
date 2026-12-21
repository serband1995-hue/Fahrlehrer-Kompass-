// R1/T2 (Server): Auto-Archiv nach bestandener (letzter) Praxisprüfung, Migration 20261220_r1_t2_01_archiv_auto.sql in echtem Postgres
// (PGlite), mit Rückweg. Attrappe (Tabellen, Auslöser wie live) aus scripts/w45c-sql-test.mjs / w21-sql-test.mjs. Keine echte Datenbank.
// Prüft: Büro bestanden → archiviert; Fahrlehrer über kalender_pruefungen → archiviert ohne Rechte-Fehler; B+BE / C+CE / C1+C1E nur mit allen
// Klassen; ohne Klasse bei Kombination → aktiv; zurück auf geplant/nicht bestanden → zurück, nicht wenn das Büro selbst geändert hat;
// B197 ohne Testfahrt → aktiv; abgesagt → nichts; Löschen; Fahrlehrer kann inaktiv_seit/Merker nie selbst setzen; Parität mit KR.archivStand.
// Aufruf: npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/archiv-auto-sql-test.mjs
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
const M3 = lies("supabase/migrations/20261212_w45c_03_umschreiber.sql");
const MA = lies("supabase/migrations/20261220_r1_t2_01_archiv_auto.sql"), RKA = lies("supabase/rueckweg/20261220_r1_t2_01_rueckweg.sql");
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
let f0 = ""; try { await db.exec(M3); } catch (e) { f0 = String(e.message); }
ok("Vorher eingespielt: W45c_03 (Schutz-Trigger wie live)", f0 === "", f0);

const heute = (await eins(db, "select (now() at time zone 'Europe/Berlin')::date::text d")).d;
const plus = (n) => new Date(Date.parse(heute + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const seed = async (id, o) => {
  o = o || {};
  await db.query(`insert into public.schueler (id, fahrschule_id, fahrlehrer_id, name, klasse, ausbildung, vorbesitz, b197_testfahrt_am) values ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)
    on conflict (id) do update set klasse = excluded.klasse, ausbildung = excluded.ausbildung, vorbesitz = excluded.vorbesitz, b197_testfahrt_am = excluded.b197_testfahrt_am, inaktiv_seit = null`,
    [id, FS, o.fl || U.fl1, "T " + id, o.klasse === undefined ? "B" : o.klasse, JSON.stringify(o.ausbildung || {}), JSON.stringify(o.vorbesitz || []), o.testfahrt || null]);
};
const ptNeu = async (sid, klasse, status, datum, art) => {
  const r = await als(db, U.buero, `insert into public.pruefungstermine (fahrschule_id, schueler_id, art, klasse, datum, von, fahrlehrer_id, status) values ($1,$2,$3,$4,$5,'10:00',$6,$7) returning id`,
    [FS, sid, art || "praxis", klasse, datum || plus(-1), U.fl1, status]);
  if (r.fehler) throw new Error(r.fehler); return r.rows[0].id;
};
const sz = async (id) => eins(db, `select inaktiv_seit::text d, to_jsonb(s)->>'archiv_auto_pt' m from public.schueler s where id = $1`, [id]);
const status = async (pid, st) => als(db, U.buero, `update public.pruefungstermine set status = $2 where id = $1`, [pid, st]);

// ---------- Vorher: es gibt noch kein Auto-Archiv ----------
await seed("v1"); const pv = await ptNeu("v1", "B", "geplant");
await status(pv, "bestanden");
ok("Vorher (Fehler): bestanden, Schüler bleibt aktiv", (await sz("v1")).d === null);

// ---------- Migration ----------
let fm = ""; try { await db.exec(MA); await db.exec(MA); } catch (e) { fm = String(e.message); }
ok("R1_T2_01 zweimal einspielbar", fm === "", fm);
ok("R1_T2_01 Prüf-Abfrage", JSON.stringify(await pruefAbfrage(db, MA)) === JSON.stringify({ merker_spalte: true, ausloeser_pt: true, durchlass: true }), await pruefAbfrage(db, MA));
ok("Keine Massen-Änderung: Altbestand v1 (bestanden vor der Migration) bleibt aktiv", (await sz("v1")).d === null);

// ---------- 1. Büro setzt bestanden ----------
await seed("e1"); const pe = await ptNeu("e1", "B", "geplant", plus(-2));
ok("geplant: nicht archiviert", (await sz("e1")).d === null);
let r = await status(pe, "bestanden");
let z = await sz("e1");
ok("Büro bestanden → archiviert mit Prüfungsdatum und Merker", !r.fehler && z.d === plus(-2) && z.m === pe, [r, z]);
r = await status(pe, "geplant");
z = await sz("e1");
ok("zurück auf geplant → wieder aktiv, Merker weg", !r.fehler && z.d === null && z.m === null, [r, z]);
await status(pe, "bestanden"); await status(pe, "nicht_bestanden");
ok("bestanden → nicht bestanden → wieder aktiv", (await sz("e1")).d === null);
await status(pe, "bestanden"); await status(pe, "abgesagt");
ok("bestanden → abgesagt → wieder aktiv", (await sz("e1")).d === null);
await status(pe, "bestanden");
r = await als(db, U.buero, `delete from public.pruefungstermine where id = $1`, [pe]);
ok("Prüfung gelöscht → wieder aktiv", !r.fehler && (await sz("e1")).d === null, [r, await sz("e1")]);

// ---------- 2. Büro hat selbst geändert → nicht zurückholen ----------
await seed("b1"); const pb = await ptNeu("b1", "B", "bestanden", plus(-3));
ok("Einfügen mit bestanden → archiviert", (await sz("b1")).d === plus(-3));
await als(db, U.buero, `update public.schueler set inaktiv_seit = null where id = 'b1'`);
ok("Büro holt zurück: Merker weg", (await sz("b1")).m === null && (await sz("b1")).d === null);
await status(pb, "geplant"); await status(pb, "bestanden");
ok("Büro hatte selbst zurückgeholt; erneut bestanden archiviert wieder automatisch (Merker neu)", (await sz("b1")).d === plus(-3) && (await sz("b1")).m === pb);
await als(db, U.buero, `update public.schueler set inaktiv_seit = $1 where id = 'b1'`, [plus(-9)]);
ok("Büro ändert das Archiv-Datum selbst: Merker weg", (await sz("b1")).m === null && (await sz("b1")).d === plus(-9));
await status(pb, "nicht_bestanden");
ok("Büro-Archiv bleibt trotz Statuswechsel (nichts selbst zurück)", (await sz("b1")).d === plus(-9));
await seed("b2"); await db.query(`update public.schueler set inaktiv_seit = $1 where id = 'b2'`, [plus(-20)]);
const pb2 = await ptNeu("b2", "B", "geplant"); await status(pb2, "bestanden");
ok("Büro hat schon archiviert: Datum bleibt, kein Merker", (await sz("b2")).d === plus(-20) && (await sz("b2")).m === null);

// ---------- 3. Fahrlehrer über die App (kalender_pruefungen) ----------
await seed("f1", { fl: U.fl1 }); const pf = await ptNeu("f1", "B", "geplant", plus(-1));
await db.query(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, schueler_id, datum, von, bis, art, status, geloescht, payload)
  values ('ptf1', $1, $2, 'f1', $3, '10:00', '11:30', 'pruefung', 'geplant', false, '{}')`, [FS, U.fl1, plus(-1)]);
r = await als(db, U.fl1, `insert into public.kalender_pruefungen (id, fahrschule_id, fahrlehrer_id, schueler_id, datum, result, geloescht, payload) values ('kp-f1', $1, $2, 'f1', $3, 'pass', false, '{}')`, [FS, U.fl1, plus(-1)]);
z = await sz("f1");
ok("Fahrlehrer trägt in der App „bestanden“ ein: Ergebnis gespeichert (kein Fehler)", !r.fehler, r);
ok("Fahrlehrer-Ergebnis → Büro-Prüfung bestanden und Schüler archiviert, ohne Rechte-Fehler", z.d === plus(-1) && z.m === pf, [z, await eins(db, `select status from public.pruefungstermine where id = $1`, [pf])]);
r = await als(db, U.fl1, `update public.kalender_pruefungen set result = null where id = 'kp-f1'`);
z = await sz("f1");
ok("Fahrlehrer macht „bestanden“ rückgängig → Schüler wieder aktiv", !r.fehler && z.d === null && z.m === null, [r, z]);
r = await als(db, U.fl1, `update public.schueler set inaktiv_seit = current_date where id = 'f1'`);
ok("Fahrlehrer darf inaktiv_seit weiter NICHT selbst setzen", !!r.fehler && /nur das Büro/.test(r.fehler), r);
r = await als(db, U.fl1, `update public.schueler set archiv_auto_pt = gen_random_uuid() where id = 'f1'`);
ok("Fahrlehrer darf den Merker nicht setzen", !!r.fehler, r);
r = await als(db, U.fl1, `update public.schueler set name = name || '!' where id = 'f1' returning name`);
ok("Fahrlehrer ändert sonst weiter den eigenen Schüler (Name)", !r.fehler && r.rows.length === 1, r);

// ---------- 4. Mehrere Klassen ----------
await seed("k1", { klasse: "B+BE" }); const pkB = await ptNeu("k1", "B", "bestanden", plus(-30));
ok("B+BE: nur B bestanden → aktiv", (await sz("k1")).d === null);
const pkBE = await ptNeu("k1", "BE", "geplant", plus(-4)); await status(pkBE, "bestanden");
z = await sz("k1");
ok("B+BE: B und BE bestanden → archiviert, Datum der letzten, Merker auf BE", z.d === plus(-4) && z.m === pkBE, z);
await status(pkB, "nicht_bestanden");
ok("B+BE: B-Prüfung nicht mehr bestanden → wieder aktiv", (await sz("k1")).d === null);
await seed("k2", { klasse: "B+BE" }); const pkx = await ptNeu("k2", null, "bestanden", plus(-2));
ok("B+BE: Prüfung ohne Klasse → aktiv (nicht automatisch)", (await sz("k2")).d === null);
await seed("k3", { klasse: "B+BE" }); await ptNeu("k3", "BE", "bestanden", plus(-5)); await ptNeu("k3", "BE", "bestanden", plus(-1));
ok("B+BE: zweimal BE, nie B → aktiv", (await sz("k3")).d === null);
await seed("k4", { klasse: "CE", ausbildung: { lkwWeg: "C+CE" } }); await ptNeu("k4", "C", "bestanden", plus(-12));
ok("CE (C und CE zusammen): nur C bestanden → aktiv", (await sz("k4")).d === null);
await ptNeu("k4", "CE", "bestanden", plus(-3));
ok("CE (C und CE zusammen): C und CE → archiviert", (await sz("k4")).d === plus(-3));
await seed("k5", { klasse: "CE", ausbildung: { lkwWeg: "C" } }); await ptNeu("k5", "CE", "bestanden", plus(-3));
ok("CE (von C nach CE): CE genügt → archiviert", (await sz("k5")).d === plus(-3));
await seed("k6", { klasse: "CE", vorbesitz: ["C"] }); await ptNeu("k6", "CE", "bestanden", plus(-3));
ok("CE ohne gewählten Weg, Vorbesitz C: CE genügt", (await sz("k6")).d === plus(-3));
await seed("k7", { klasse: "CE" }); await ptNeu("k7", "CE", "bestanden", plus(-3));
ok("CE ohne Weg und ohne Vorbesitz (Standard wie KR.lkwWegAusVorbesitz: eine Klasse, von C nach CE): CE genügt → archiviert", (await sz("k7")).d === plus(-3));
await seed("k7b", { klasse: "CE", vorbesitz: ["B"] }); await ptNeu("k7b", "CE", "bestanden", plus(-3));
ok("CE ohne Weg, Vorbesitz nur B (zusammen mit C): nur CE → aktiv", (await sz("k7b")).d === null);
await seed("k7c", { klasse: "C1E" }); await ptNeu("k7c", "C1E", "bestanden", plus(-3));
ok("C1E ohne Weg und ohne Vorbesitz: eine Klasse, archiviert", (await sz("k7c")).d === plus(-3));
await seed("k8", { klasse: "C1E", ausbildung: { lkwWeg: "C1+C1E" } }); await ptNeu("k8", "C1E", "bestanden", plus(-3));
ok("C1E (C1 und C1E zusammen): nur C1E → aktiv", (await sz("k8")).d === null);
await ptNeu("k8", "C1", "bestanden", plus(-8));
ok("C1E (zusammen): C1 und C1E → archiviert", (await sz("k8")).d === plus(-3));
await seed("k9", { klasse: "C", ausbildung: { lkwWeg: "B" } }); await ptNeu("k9", null, "bestanden", plus(-3));
ok("Einzelklasse C ohne Prüfungsklasse → archiviert", (await sz("k9")).d === plus(-3));
await seed("k10", { klasse: null, ausbildung: { form: "Automatik" } }); await ptNeu("k10", "B78", "bestanden", plus(-3));
ok("Klasse leer: Form aus der App („Automatik“) → Einzelklasse, archiviert", (await sz("k10")).d === plus(-3));

// ---------- 5. B197 ----------
await seed("c1", { klasse: "B197" }); const pc = await ptNeu("c1", "B197", "bestanden", plus(-6));
ok("B197 ohne Testfahrt → aktiv (offene Frage an den Betreiber)", (await sz("c1")).d === null);
r = await als(db, U.buero, `update public.schueler set b197_testfahrt_am = $1 where id = 'c1'`, [plus(-5)]);
z = await sz("c1");
ok("B197: Testfahrt später eingetragen → archiviert", !r.fehler && z.d === plus(-6) && z.m === pc, [r, z]);
await seed("c2", { klasse: "B197", testfahrt: plus(-9) }); await ptNeu("c2", "B197", "bestanden", plus(-6));
ok("B197 mit Testfahrt und bestanden → archiviert", (await sz("c2")).d === plus(-6));

// ---------- 6. Ausnahmen ----------
await seed("g1"); await ptNeu("g1", "B", "abgesagt", plus(-1));
ok("abgesagte Prüfung (neu angelegt) → nichts", (await sz("g1")).d === null);
await seed("g2"); await ptNeu("g2", "B", "bestanden", plus(-1), "theorie");
ok("Theorieprüfung bestanden → nichts (nur Praxis)", (await sz("g2")).d === null);
await seed("g3"); await ptNeu("g3", "B", "nicht_bestanden", plus(-1));
ok("nicht bestanden → nichts", (await sz("g3")).d === null);
await seed("g4"); const pg4 = await ptNeu("g4", "B", "bestanden", plus(-1)); const pg5 = await ptNeu("g4", "B", "bestanden", plus(-2));
await status(pg4, "nicht_bestanden");
ok("zwei bestandene Prüfungen: die Merker-Prüfung zurückgesetzt → aktiv (bewusst, Rückgängig gilt immer)", (await sz("g4")).d === null && (await sz("g4")).m === null, await sz("g4"));
void pg5;
await seed("g6"); await ptNeu("g6", "B", "geplant", plus(10));
ok("künftiger Termin eines Archivierten bleibt: Termine werden nie automatisch abgesagt",
  (await sz("g6")).d === null && (await eins(db, `select count(*)::int n from public.kalender_termine where schueler_id = 'g6' and status = 'abgesagt'`)).n === 0);
await seed("g7"); await db.query(`insert into public.kalender_termine (id, fahrschule_id, fahrlehrer_id, schueler_id, datum, von, bis, art, status, geloescht) values ('g7t', $1, $2, 'g7', $3, '08:00', '09:30', 'fahrstunde', 'geplant', false)`, [FS, U.fl1, plus(5)]);
await ptNeu("g7", "B", "bestanden", plus(-1));
ok("Archiviert, künftige Fahrstunde bleibt unangetastet", (await sz("g7")).d === plus(-1) && (await eins(db, `select status from public.kalender_termine where id = 'g7t'`)).status === 'geplant');

// ---------- 6a. Weiterlerner: Merker-Prüfung zurück → aktiv, auch mit alter bestandener Prüfung ----------
await seed("w1", { klasse: "B" }); const pw1 = await ptNeu("w1", "B", "bestanden", plus(-40)); await als(db, U.buero, `update public.schueler set inaktiv_seit = null where id = 'w1'`);
const pw2 = await ptNeu("w1", "BE", "geplant", plus(-3)); await status(pw2, "bestanden");
ok("Weiterlerner: alte bestandene Prüfung, neue bestanden → archiviert, Merker auf der neuen", (await sz("w1")).m === pw2, await sz("w1"));
await status(pw2, "geplant");
ok("Weiterlerner: genau die Merker-Prüfung zurück auf geplant → aktiv (trotz alter bestandener)", (await sz("w1")).d === null && (await sz("w1")).m === null, await sz("w1"));
// Merker-Prüfung auf einen anderen Schüler umgehängt: der alte Schüler wird aktiv
await seed("u1"); const pu = await ptNeu("u1", "B", "bestanden", plus(-3)); await seed("u2");
ok("Umhängen: u1 archiviert", (await sz("u1")).m === pu);
await als(db, U.buero, `update public.pruefungstermine set schueler_id = 'u2' where id = $1`, [pu]);
ok("Merker-Prüfung auf anderen Schüler umgehängt: u1 aktiv, u2 archiviert", (await sz("u1")).d === null && (await sz("u2")).d === plus(-3), [await sz("u1"), await sz("u2")]);
// ---------- 6b. Reine Bearbeitung ohne Änderung, Zukunftsdatum ----------
await seed("h1"); const ph = await ptNeu("h1", "B", "bestanden", plus(-3));
await als(db, U.buero, `update public.schueler set inaktiv_seit = null where id = 'h1'`);
r = await als(db, U.buero, `update public.pruefungstermine set pruefer = 'Y', schueler_id = schueler_id, art = art, klasse = klasse, datum = datum, status = status where id = $1`, [ph]);
ok("Büro holt zurück und bearbeitet nur den Prüfer (SET-Liste mit allen Spalten): bleibt aktiv", !r.fehler && (await sz("h1")).d === null, [r, await sz("h1")]);
r = await als(db, U.buero, `update public.pruefungstermine set datum = $2 where id = $1`, [ph, plus(-2)]);
ok("echte Datumsänderung löst weiter aus: archiviert mit neuem Datum", !r.fehler && (await sz("h1")).d === plus(-2), [r, await sz("h1")]);
await seed("h2"); await ptNeu("h2", "B", "bestanden", plus(5));
ok("bestanden mit Datum in der Zukunft: Archiv-Datum höchstens heute", (await sz("h2")).d === heute, await sz("h2"));

// ---------- 7. Fehler blockiert nie das Ergebnis ----------
await seed("x1");
const px = await ptNeu("x1", "B", "geplant");
await db.exec(`create or replace function public.archiv_auto_pruefen(p_schueler text, p_ausloeser uuid default null) returns void language plpgsql as $$ begin raise exception 'Absicht'; end $$`);
r = await status(px, "bestanden");
ok("Fehler im Auto-Archiv: Ergebnis wird trotzdem gespeichert (nur Hinweis)", !r.fehler && (await eins(db, `select status from public.pruefungstermine where id = $1`, [px])).status === "bestanden", r);
ok("Fehler im Auto-Archiv: Schüler bleibt aktiv", (await sz("x1")).d === null);

// ---------- Parität mit der Büro-Logik (kompass-rechnen.js archivStand) ----------
const KR = require("../kompass-rechnen.js");
ok("KR.archivStand ist da", typeof KR.archivStand === "function");
// Die Datenbank hat den Stand vor dem „Fehler im Auto-Archiv“-Fall; k*/c*/g*/e1/f1 sind nach den Fällen oben unverändert
for (const id of ["e1", "f1", "k1", "k2", "k3", "k4", "k5", "k6", "k7", "k7b", "k7c", "k8", "k9", "k10", "c1", "c2", "g1", "g2", "g3"]) {
  const s = await eins(db, `select id, klasse, ausbildung, vorbesitz, b197_testfahrt_am::text b197_testfahrt_am, inaktiv_seit::text d, archiv_auto_pt::text archiv_auto_pt from public.schueler where id = $1`, [id]);
  const pts = (await alle(db, `select id::text id, art, klasse, status, datum::text datum from public.pruefungstermine where schueler_id = $1`, [id]));
  const st = KR.archivStand(s, pts);
  ok(`Parität KR.archivStand ↔ Datenbank: ${id} (${s.klasse || "-"})`, st.ok === (s.d !== null) && (!st.ok || st.datum === s.d), [st, s.d]);
}

// ---------- Rückweg ----------
let fr = ""; try { await db.exec(RKA); } catch (e) { fr = String(e.message); }
ok("Rückweg einspielbar", fr === "", fr);
ok("Rückweg: Auslöser und Spalte weg", (await eins(db, `select count(*)::int n from pg_trigger where tgname in ('trg_pt_archiv_auto','trg_pt_archiv_auto_del','trg_schueler_archiv_auto_testfahrt','trg_schueler_archiv_merker_leeren')`)).n === 0
  && (await eins(db, `select count(*)::int n from information_schema.columns where table_name = 'schueler' and column_name = 'archiv_auto_pt'`)).n === 0);
ok("Rückweg: Schutz-Funktion ohne Durchlass", (await eins(db, `select position('archiv_auto' in pg_get_functiondef('public.schueler_buero_felder_schutz'::regproc)) = 0 x`)).x === true);
await seed("z1"); const pz = await ptNeu("z1", "B", "geplant"); await status(pz, "bestanden");
ok("nach Rückweg: kein Auto-Archiv mehr", (await sz("z1")).d === null);
let fz = ""; try { await db.exec(MA); } catch (e) { fz = String(e.message); }
ok("nach Rückweg wieder einspielbar", fz === "", fz);
console.log(`\nArchiv-Auto-SQL: ${faelle - fehler} ok, ${fehler} Fehler`);
process.exit(fehler ? 1 : 0);
