// Kalender-Abo (Runde 3, T4): Migration in echtem Postgres (PGlite, ohne Netz, erfundene Daten).
// Aufruf: NODE_PATH=$(npm root -g) node scripts/kalender-abo-sql-test.mjs   (braucht @electric-sql/pglite@0.2.17)
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
const require = createRequire(import.meta.url);
let PGlite;
try { ({ PGlite } = require("@electric-sql/pglite")); } catch (e) { console.error("PGlite fehlt: npm i @electric-sql/pglite@0.2.17"); process.exit(1); }
let ok = 0, schlecht = 0;
const pruefe = (name, bed, info = "") => { if (bed) { ok++; console.log("ok  " + name); } else { schlecht++; console.log("FEHLER  " + name + " " + info); } };
const SQL = readFileSync(new URL("../supabase/migrations/20261222_r3_t4_01_kalender_abo.sql", import.meta.url), "utf8");

const FS = "11111111-1111-4111-8111-111111111111";
const ID = (n) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const [LEHRER, BUERO, GESPERRT, LEITUNG] = [ID(1), ID(2), ID(3), ID(4)];
const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role ${"service" + "_role"};
  create schema auth; grant usage on schema auth to public;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create schema extensions;
  -- Ersatz für pgcrypto (in Supabase vorhanden, in PGlite nicht)
  create function extensions.gen_random_bytes(n int) returns bytea language sql volatile as $$
    select substring(sha256(convert_to(gen_random_uuid()::text, 'UTF8')) from 1 for n) $$;
  create table public.fahrschulen (id uuid primary key, name text);
  create table public.profiles (id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true);
  insert into public.fahrschulen values ('${FS}', 'Muster');
  insert into public.profiles values ('${LEHRER}', '${FS}', 'fahrlehrer', true), ('${BUERO}', '${FS}', 'buero', true),
    ('${GESPERRT}', '${FS}', 'fahrlehrer', false), ('${LEITUNG}', '${FS}', 'fahrschule_admin', true);
  create function public.w24_ausgenommen() returns text[] language sql immutable as $$ select array['fahrschule_backups', 'push_subscriptions']::text[] $$;
`);
await db.exec(SQL);
await db.exec(SQL);
pruefe("Migration wiederholbar", true);
const aus = (await db.query("select public.w24_ausgenommen() r")).rows[0].r;
pruefe("Nicht in der Sicherung: einmal angehängt, alte Einträge bleiben", aus.join() === "fahrschule_backups,push_subscriptions,kalender_abos", aus.join());

async function als(uid, sql, rolle = "authenticated") {
  await db.exec(`set role ${rolle}; set test.uid = '${uid}';`);
  try { return { rows: (await db.query(sql)).rows }; } catch (e) { return { fehler: String(e.message) }; } finally { await db.exec("reset role"); }
}
const eins = async (uid, sql) => { const r = await als(uid, sql); if (r.fehler) throw new Error(r.fehler); return r.rows[0].r; };
const status = (u) => eins(u, "select public.kalender_abo_status() r");

pruefe("Status ohne Abo", JSON.stringify(await status(LEHRER)) === JSON.stringify({ darf: true, aktiv: false }));
const n1 = await eins(LEHRER, "select public.kalender_abo_neu() r");
pruefe("Schlüssel: 64 Hex-Zeichen (32 Byte)", /^[0-9a-f]{64}$/.test(n1.token));
let z = (await db.query("select * from public.kalender_abos")).rows;
pruefe("Nur der Hash steht in der Datenbank", z.length === 1 && z[0].token_hash === createHash("sha256").update(n1.token).digest("hex") && !JSON.stringify(z).includes(n1.token));
await eins(LEHRER, "select public.kalender_abo_namen('voll') r");
const n2 = await eins(LEHRER, "select public.kalender_abo_neu() r");
z = (await db.query("select * from public.kalender_abos")).rows;
pruefe("Neu erzeugen: eine Zeile, alter Schlüssel ungültig, Einstellung bleibt", z.length === 1 && n2.token !== n1.token && z[0].namen === "voll" && z[0].token_hash === createHash("sha256").update(n2.token).digest("hex"));
const s = await status(LEHRER);
pruefe("Status zeigt weder Schlüssel noch Hash", s.aktiv === true && !("token" in s) && !("token_hash" in s));
pruefe("Unbekannte Namens-Einstellung wird abgelehnt", !!(await als(LEHRER, "select public.kalender_abo_namen('alles') r")).fehler);
pruefe("Büro darf nicht", (await status(BUERO)).darf === false && /KEIN_ZUGRIFF/.test((await als(BUERO, "select public.kalender_abo_neu()")).fehler || ""));
pruefe("Gesperrt darf nicht", /KEIN_ZUGRIFF/.test((await als(GESPERRT, "select public.kalender_abo_neu()")).fehler || ""));
pruefe("Ohne Anmeldung (anon) nichts", !!(await als("", "select public.kalender_abo_status()", "anon")).fehler);
pruefe("Tabelle direkt nicht lesbar", !!(await als(LEHRER, "select * from public.kalender_abos")).fehler && !!(await als(BUERO, "delete from public.kalender_abos")).fehler);
await eins(LEITUNG, "select public.kalender_abo_neu() r");
await als(LEITUNG, "select public.kalender_abo_aus()");
z = (await db.query("select fahrlehrer_id from public.kalender_abos")).rows;
pruefe("Ausschalten löscht nur das eigene Abo", z.length === 1 && z[0].fahrlehrer_id === LEHRER);
await als(LEHRER, "select public.kalender_abo_aus()");
pruefe("Danach: aus", (await status(LEHRER)).aktiv === false && (await db.query("select count(*)::int n from public.kalender_abos")).rows[0].n === 0);
const rueck = SQL.split("\n").filter((l) => /^--   drop /.test(l)).map((l) => l.slice(5)).join("\n");
await db.exec(rueck);
pruefe("Rückbau laut Kommentar läuft", (await db.query("select to_regclass('public.kalender_abos') r")).rows[0].r === null);
console.log(`\n${ok} ok, ${schlecht} Fehler`);
process.exit(schlecht ? 1 : 0);
