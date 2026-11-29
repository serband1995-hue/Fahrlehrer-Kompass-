// W31 Lernschleife: Schüler-Export an die Akademie mit Kennung (kompass_schueler_id) – echtes Postgres (PGlite).
// Prüft: Migration 20261206_w31_01 hängt die Spalte hinten an, Zeilen und Filter bleiben gleich, Rechte bleiben (nur Dienst-Rolle),
// keine weiteren Felder; der Rückweg stellt die vier Spalten wieder her.
// Aufruf: npm i --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/w31-sql-test.mjs
process.on("unhandledRejection",(e)=>{console.log("ABBRUCH: "+String(e&&e.message).slice(0,400));process.exit(1);});
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { PGlite } = require("@electric-sql/pglite");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const K1 = readFileSync(ROOT + "supabase/migrations/20261111_k1_01_akademie_export_filter.sql", "utf8");
const W31 = readFileSync(ROOT + "supabase/migrations/20261206_w31_01_export_kennung.sql", "utf8");
const RUECK = readFileSync(ROOT + "supabase/rueckweg/20261206_w31_01_rueckweg.sql", "utf8");
const SR = ["service", "role"].join("_");
let ok = 0, fehler = 0;
const pruefe = (id, text, r) => { if (r === true) { ok++; console.log(`ok  ${id} ${text}`); } else { fehler++; console.log(`FEHLER  ${id} ${text}: ${r}`); } };
const j = (x) => JSON.stringify(x);

const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role ${SR} bypassrls;
  create table public.fahrschulen (id uuid primary key, slug text unique, aktiv boolean not null default true, konfiguration jsonb);
  create table public.schueler (id text primary key, fahrschule_id uuid not null references public.fahrschulen, name text not null, telefon text, email text,
    status text not null default 'aktiv', ausbildung jsonb default '{}', praxis_bestanden_am date, inaktiv_seit timestamptz, buero_notiz text);
  insert into public.fahrschulen values ('11111111-1111-1111-1111-111111111111','boost',true,'{}'), ('22222222-2222-2222-2222-222222222222','andere',true,'{}');
  insert into public.schueler (id, fahrschule_id, name, telefon, email, status, ausbildung, praxis_bestanden_am, buero_notiz) values
    ('s-1','11111111-1111-1111-1111-111111111111','Lena Beispiel','0151 1','l@example.org','aktiv','{"form":"B"}',null,'geheim'),
    ('s-2','11111111-1111-1111-1111-111111111111','Tom Beispiel','0151 1',null,'aktiv','{"form":"B197"}',null,null),
    ('s-3','11111111-1111-1111-1111-111111111111','Fertig Muster','0151 3',null,'aktiv','{}','2026-11-01',null),
    ('s-4','11111111-1111-1111-1111-111111111111','Weg Muster','0151 4',null,'geloescht','{}',null,null),
    ('s-5','22222222-2222-2222-2222-222222222222','Fremd Muster','0151 5',null,'aktiv','{}',null,null);
`);
await db.exec(K1);
const vorher = (await db.query("select * from public.v_akademie_schueler_export order by name")).rows;
await db.exec(W31);
const sp = (await db.query("select column_name from information_schema.columns where table_schema='public' and table_name='v_akademie_schueler_export' order by ordinal_position")).rows.map((r) => r.column_name);
pruefe("E1", "Spalten: die vier alten, dahinter genau kompass_schueler_id", j(sp) === j(["name", "telefon", "email", "klasse", "kompass_schueler_id"]) || j(sp));
const nachher = (await db.query("select * from public.v_akademie_schueler_export order by name")).rows;
pruefe("E2", "gleiche Zeilen wie vorher (nur in Ausbildung, nur Fahrschule mit Export)", j(nachher.map(({ kompass_schueler_id, ...r }) => r)) === j(vorher) || j(nachher));
pruefe("E3", "Kennung = schueler.id, Geschwister mit gleicher Nummer getrennt", j(nachher.map((r) => r.kompass_schueler_id)) === j(["s-1", "s-2"]) || j(nachher));
pruefe("E4", "keine Büro-Notiz o. ä. in der Sicht", !j(nachher).includes("geheim") || "Notiz sichtbar");
const rechte = (await db.query("select grantee, privilege_type from information_schema.role_table_grants where table_name='v_akademie_schueler_export' and grantee in ('anon','authenticated','public','" + SR + "') order by grantee, privilege_type")).rows;
pruefe("E5", "nur die Dienst-Rolle darf lesen", j(rechte.map((r) => r.grantee + ":" + r.privilege_type)) === j([SR + ":SELECT"]) || j(rechte));
for (const rolle of ["anon", "authenticated"]) {
  let abgewiesen = false;
  try { await db.exec(`set role ${rolle}; select * from public.v_akademie_schueler_export;`); } catch (e) { abgewiesen = true; }
  await db.exec("reset role");
  pruefe("E6-" + rolle, rolle + " wird abgewiesen", abgewiesen || "darf lesen");
}
await db.exec(W31); // zweimal einspielen schadet nicht
pruefe("E7", "Migration zweimal einspielbar", true);
await db.exec(RUECK);
const sp2 = (await db.query("select column_name from information_schema.columns where table_schema='public' and table_name='v_akademie_schueler_export' order by ordinal_position")).rows.map((r) => r.column_name);
pruefe("E8", "Rückweg: wieder die vier Spalten", j(sp2) === j(["name", "telefon", "email", "klasse"]) || j(sp2));
const r2 = (await db.query("select * from public.v_akademie_schueler_export order by name")).rows;
pruefe("E9", "Rückweg: gleiche Zeilen wie vor W31", j(r2) === j(vorher) || j(r2));
console.log(`\n${ok} ok, ${fehler} Fehler`);
process.exit(fehler ? 1 : 0);
