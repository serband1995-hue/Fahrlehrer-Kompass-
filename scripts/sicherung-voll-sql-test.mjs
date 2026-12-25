// R4 D: volles Zurücksetzen gegen eine Testkopie der echten Datenbank – und der Wächter, damit nie wieder eine Tabelle fehlt.
//
// Testkopie: scripts/sql/schema-kopie.json ist der Aufbau der echten Tabellen (Spalten, Schlüssel, Verknüpfungen; am 23.12.2026 nur lesend
// geholt, ohne Inhalte). Dazu kommt jede Tabelle, die eine Migration neu anlegt. Die Sicherungs-Funktionen kommen aus den Migrationen; ihre
// Prüfsummen müssen mit den echten übereinstimmen. Alle Zeilen sind erfunden und werden für JEDE Tabelle der Liste erzeugt.
// Nicht nachgebaut: Wertprüfungen (CHECK), Zugriffsregeln und die meisten Auslöser (die prüft scripts/w24-sql-test.mjs).
//
// WIRD DER TEST ROT, weil „w24_luecken“ eine Tabelle nennt: In der Migration der neuen Tabelle einen Block „do $w24$“ ergänzen (Vorlage:
// 20261223_r4_d_01), der sie in w24_tabellen_liste einträgt – oder bewusst in w24_ausgenommen, mit Begründung.
//
// Aufruf: npm i --silent --no-save --prefix /tmp/w20-pg17 @electric-sql/pglite@0.3.14
//         NODE_PATH=/tmp/w20-pg17/node_modules node scripts/sicherung-voll-sql-test.mjs
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), ".."), require = createRequire(import.meta.url), { PGlite } = require("@electric-sql/pglite");
const lies = (p) => readFileSync(join(ROOT, p), "utf8");
const MIGS = readdirSync(join(ROOT, "supabase/migrations")).filter((f) => f.endsWith(".sql")).sort(), D = "20261223_r4_d_01_sicherung_vollstaendig.sql";
const W24 = lies("supabase/migrations/20261204_w24_01_sicherung_vollstaendig.sql"), P7 = lies("supabase/migrations/20261222_p7_01_papierkorb_7_tage.sql"), RE = lies("supabase/migrations/20261222_r3_t1_01_rechnungen.sql");
const KOPIE = JSON.parse(lies("scripts/sql/schema-kopie.json"));
let faelle = 0, fehler = 0;
const ok = (name, gut, detail) => { faelle++; if (gut) console.log("ok   " + name); else { fehler++; console.log("FEHLER " + name + (detail === undefined ? "" : "\n       " + (typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 1500))); } };
for (const n of ["unhandledRejection", "uncaughtException"]) process.on(n, (e) => { console.error("ABBRUCH: " + String(e && e.message || e).slice(0, 600) + (e && e.where ? "\n  " + String(e.where).slice(0, 600) : "") + "\n" + String(e && e.stack || "").split("\n").filter((x) => /sicherung-voll/.test(x)).join("\n")); process.exit(1); });
const stueck = (s, von, bis) => { const i = s.indexOf(von); if (i < 0) throw new Error("nicht gefunden: " + von); return s.slice(i, s.indexOf(bis, i) + bis.length); };

// ---------- Tabellen aus Migrationen, die in der Kopie (noch) nicht stehen: vereinfacht, mit Spalten und Verknüpfungen ----------
const KOPIE_STAND = "20261223"; // Tag, an dem schema-kopie.json live gelesen wurde
const bezugAn = (t, sp, x) => {
  const r = x.match(/references\s+((?:public|auth)\.)?(\w+)\s*(?:\((\w+)\))?(?:[^,]*?on delete (cascade|restrict|set null|set default|no action))?/i);
  if (r && !t.regeln.some((y) => y.startsWith(`FOREIGN KEY (${sp}) `))) t.regeln.push(`FOREIGN KEY (${sp}) REFERENCES ${r[1] === "auth." ? "auth." : ""}${r[2]}(${r[3] || "id"})${r[4] ? " ON DELETE " + r[4].toUpperCase() : ""}`);
};
function neueTabellen() {
  const da = new Set(KOPIE.map((t) => t.t)), neu = new Map(), typ = (s) => (s.match(/^(uuid|text\[\]|text|jsonb|date|boolean|integer|bigint|smallint|timestamptz|numeric(?:\([\d, ]+\))?|time)\b/i) || ["text"])[0];
  for (const f of MIGS) {
    const s = lies("supabase/migrations/" + f).replace(/--[^\n]*/g, "");
    for (const m of s.matchAll(/create table (?:if not exists )?(?:public\.)?"?(\w+)"?\s*\(/gi)) {
      if (da.has(m[1]) || neu.has(m[1])) continue;
      let tiefe = 1, i = m.index + m[0].length, start = i; const teile = [];
      for (; tiefe && i < s.length; i++) { const c = s[i]; if (c === "'") { i = s.indexOf("'", i + 1); continue; } if (c === "(") tiefe++; else if (c === ")") { tiefe--; if (!tiefe) teile.push(s.slice(start, i)); } else if (c === "," && tiefe === 1) { teile.push(s.slice(start, i)); start = i + 1; } }
      const t = { t: m[1], spalten: [], regeln: [], eindeutig: [] };
      const bezug = (spalte, x) => { const r = x.match(/references\s+((?:public|auth)\.)?(\w+)\s*(?:\((\w+)\))?(?:[^,]*?on delete (cascade|restrict|set null|set default|no action))?/i); if (r) t.regeln.push(`FOREIGN KEY (${spalte}) REFERENCES ${r[1] === "auth." ? "auth." : ""}${r[2]}(${r[3] || "id"})${r[4] ? " ON DELETE " + r[4].toUpperCase() : ""}`); };
      for (const roh of teile.map((x) => x.trim()).filter(Boolean)) {
        const pk = roh.match(/^(?:constraint \w+ )?primary key\s*\(([^)]+)\)/i), fk = roh.match(/^(?:constraint \w+ )?foreign key\s*\((\w+)\)/i);
        if (pk) { t.regeln.push(`PRIMARY KEY (${pk[1]})`); continue; }
        if (fk) { bezug(fk[1], roh); continue; }
        if (/^(constraint|unique|check|exclude|like)\b/i.test(roh)) continue;
        const [, name, rest] = roh.match(/^"?(\w+)"?\s+([\s\S]*)$/) || []; if (!name) continue;
        t.spalten.push(`${name} ${typ(rest)}${/default gen_random_uuid\(\)/i.test(rest) ? " =gen_random_uuid()" : ""}`);
        if (/\bprimary key\b/i.test(rest)) t.regeln.push(`PRIMARY KEY (${name})`);
        bezug(name, rest);
      }
      neu.set(m[1], t);
    }
  }
  // Neue Spalten und Verknüpfungen an vorhandenen Tabellen („alter table … add …“), soweit sie jünger sind als die Kopie
  for (const f of MIGS) {
    if (f < KOPIE_STAND) continue;
    const s = lies("supabase/migrations/" + f).replace(/--[^\n]*/g, "");
    for (const m of s.matchAll(/alter table (?:if exists )?(?:only )?(?:public\.)?"?(\w+)"?\s+(add[^;]*);/gi)) {
      const t = neu.get(m[1]) || KOPIE.find((x) => x.t === m[1]); if (!t) continue;
      for (const c of m[2].matchAll(/\badd (?:column )?(?:if not exists )?(?!constraint|primary|foreign|unique|check|exclude)"?(\w+)"?\s+([\s\S]*?)(?=,\s*add\b|$)/gi)) {
        if (!t.spalten.some((x) => x.split(" ")[0] === c[1])) t.spalten.push(`${c[1]} ${typ(c[2])}`);
        bezugAn(t, c[1], c[2]);
      }
      for (const c of m[2].matchAll(/\bforeign key\s*\((\w+)\)([\s\S]*?)(?=,\s*add\b|$)/gi)) bezugAn(t, c[1], c[2]);
    }
  }
  return [...neu.values()];
}
const NEU = neueTabellen(), ALLE = KOPIE.concat(NEU);

// ---------- Datenbank aufbauen ----------
const FS = ["11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222"];
const uid = (x) => { const h = createHash("md5").update(x).digest("hex"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20)}`; };
const person = (k, i) => uid("person" + k + i), LEITUNG = person(0, 0);
const spalte = (s) => { const [, n, typ, fest, vorgabe] = s.match(/^(\S+) (.*?)( !)?(?: ([=@#].*))?$/s); return { n, typ, fest: !!fest, vorgabe: vorgabe || "" }; };
async function baue(mitD) {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role ${["service", "role"].join("_")} bypassrls;`);
  await db.exec(`create schema if not exists auth; create table if not exists auth.users (id uuid primary key);
    create or replace function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
    create or replace function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role' $$;`);
  for (const t of ALLE) await db.exec(`create table public.${t.t} (${t.spalten.map(spalte).map((c) => `"${c.n}" ${c.typ}${c.vorgabe.startsWith("=") ? " default " + c.vorgabe.slice(1) : c.vorgabe.startsWith("@") ? " generated always as identity" : ""}${c.fest ? " not null" : ""}`).join(", ")})`);
  for (const fremd of [false, true]) for (const t of ALLE) for (const r of t.regeln) if (/^FOREIGN/.test(r) === fremd) await db.exec(`alter table public.${t.t} add ${r}`);
  for (const t of ALLE) for (const x of t.eindeutig) await db.exec(`create unique index on public.${t.t} ${x}`);
  const rolle = (n, r) => `create function public.${n}(u uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from public.profiles where id = u and rolle = '${r}' and aktiv) $$;`;
  await db.exec(rolle("is_super_admin", "super_admin") + rolle("is_buero", "buero") + rolle("is_fahrschule_admin", "fahrschule_admin") + `
    create function public.my_fahrschule_id() returns uuid language sql stable security definer as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
    create function public.buero_bearbeiter() returns text language sql stable as $$ select null::text $$;
    create function public.termin_ist_nachweis(t public.kalender_termine) returns boolean language sql stable as $$ select false $$;`);
  await db.exec(W24);
  await db.exec(stueck(P7, "create or replace function public.termin_ist_endgueltig_weg(", "$function$;"));
  await db.exec(stueck(P7, "create or replace function public.anmeldungen_schutz()", "$function$;") + " create trigger trg_anmeldungen_schutz before update on public.anmeldungen for each row execute function public.anmeldungen_schutz();");
  await db.exec(stueck(RE, "create or replace function public.rechnungen_schutz()", "$function$;") + stueck(RE, "create trigger rechnungen_schutz before", ";") + stueck(RE, "create trigger rechnungen_schutz_leeren", ";"));
  // Alles, was spätere Migrationen an der Sicherung ändern, in ihrer Reihenfolge
  for (const f of MIGS) {
    if (f <= "20261204_w24_01_sicherung_vollstaendig.sql") continue;
    if (f === D) { if (mitD) await db.exec(lies("supabase/migrations/" + f)); continue; }
    const s = lies("supabase/migrations/" + f);
    const bloecke = [...s.matchAll(/^do \$(\w*)\$[\s\S]*?\$\1\$;/gm)].map((m) => [m.index, m[0]]), imBlock = (i) => bloecke.some(([a, t]) => i > a && i < a + t.length);
    const funktionen = [...s.matchAll(/^create or replace function public\.(?:w24_|fahrschule_backup)\w*\([\s\S]*?as (\$\w*\$)[\s\S]*?\1;/gm)].filter((m) => !imBlock(m.index)).map((m) => [m.index, m[0]]);
    for (const [, t] of bloecke.filter((b) => /w24_/.test(b[1])).concat(funktionen).sort((a, b) => a[0] - b[0])) await db.exec(t);
  }
  return db;
}
const alle = async (db, sql, p) => (await db.query(sql, p || [])).rows, eins = async (db, sql, p) => (await alle(db, sql, p))[0];
const luecken = async (db) => (await alle(db, "select tabelle || ': ' || problem x from public.w24_luecken()")).map((r) => r.x);
const frei = (db, sql, p) => db.transaction(async (tx) => { await tx.exec("set local session_replication_role = replica"); for (const s of [].concat(sql)) typeof s === "string" ? await tx.query(s, p || []) : await tx.query(s[0], s[1]); });

// ---------- erfundene Zeilen für jede Tabelle ----------
const TAB = new Map(ALLE.map((t) => [t.t, { ...t, c: t.spalten.map(spalte), fk: Object.fromEntries(t.regeln.map((r) => r.match(/^FOREIGN KEY \((\w+)\) REFERENCES (?:public\.)?((?:auth\.)?\w+)\((\w+)\)/)).filter(Boolean).map((m) => [m[1], [m[2], m[3]]])) }]));
const FEST = {
  fahrschulen: (k) => ({ id: FS[k], aktiv: true }),
  profiles: (k, i) => ({ id: person(k, i), rolle: i ? "fahrlehrer" : "fahrschule_admin", aktiv: true }),
  anmeldungen: () => ({ status: "neu", schueler_id: null, uebernommen_am: null }), anmelde_vertraege: () => ({ status: "unterschrieben" }), rechnung_zaehler: (k, i) => ({ jahr: 2024 + i }),
  rechnungen: (k, i) => ({ art: "rechnung", status: "ausgestellt", jahr: 2026, lfd: i + 1, nummer: "RE-2026-" + (i + 1) }), schueler: (k, i) => ({ kundennummer: i + 1, status: "aktiv" }), kalender_termine: () => ({ geloescht: false, payload: {} }),
  pruefungs_testfahrten: (k, i) => ({ ergebnis: i ? "runde" : "reif" }), zahlungsbelege: (k, i) => ({ nummer: i + 1 }), kunden_zaehler: () => ({ letzte: 3 }), beleg_zaehler: () => ({ letzte: 3 })
};
const LEER = /^(geloescht_am|storno_von|storno_nummer|storno_datum|admin_entfernt_am|storniert_am|zahlung_gesperrt_seit)$/;
function wert(tab, c, k, i) {
  const z = `${tab}.${c.n}.${k}.${i}`, fk = TAB.get(tab).fk[c.n];
  if (LEER.test(c.n)) return null;
  if (fk) { const [ziel, sp] = fk; if (ziel === "fahrschulen") return FS[k]; if (ziel === "profiles" || ziel === "auth.users") return person(k, i % 3); return zeile(ziel, k, i)[sp]; }
  if (c.n === "fahrschule_id") return FS[k];
  if (c.n === "schueler_id" || (tab === "schueler" && c.n === "id")) return `s${k}${i}`;
  if (c.n === "fahrlehrer_id" || c.n === "user_id") return person(k, i % 3);
  if (c.typ === "uuid") return uid(z); if (c.typ === "uuid[]") return [uid(z)]; if (c.typ === "text[]") return [z]; if (c.typ === "integer[]") return [i];
  if (c.typ === "jsonb") return { z }; if (c.typ === "boolean") return i % 2 === 0; if (c.typ === "date") return `2026-12-${String(i + 1).padStart(2, "0")}`; if (/^timestamp/.test(c.typ)) return `2026-12-${String(i + 1).padStart(2, "0")}T10:00:00Z`;
  if (/^time/.test(c.typ)) return "08:00"; if (/int|numeric/.test(c.typ)) return i + 1; return z;
}
function zeile(tab, k, i) { const t = TAB.get(tab); return Object.assign(Object.fromEntries(t.c.filter((c) => !c.vorgabe.startsWith("@")).map((c) => [c.n, wert(tab, c, k, i)])), FEST[tab] ? FEST[tab](k, i) : {}); }
const jeFs = (tab) => { const pk = (TAB.get(tab).regeln.find((r) => r.startsWith("PRIMARY")) || "").replace(/.*\(|\).*/g, ""); return pk === "fahrschule_id"; }; // eine Zeile je Fahrschule
const rein = (tab, k, i, mehr) => { const z = Object.assign(zeile(tab, k, i), mehr || {}), n = Object.keys(z), t = TAB.get(tab); return [`insert into public.${tab} (${n.map((x) => `"${x}"`)}) values (${n.map((_, j) => "$" + (j + 1))})`, n.map((x) => z[x] !== null && typeof z[x] === "object" && t.c.find((c) => c.n === x).typ === "jsonb" ? JSON.stringify(z[x]) : z[x])]; };
const LISTE = (db) => alle(db, "select * from public.w24_tabellen() where not entdeckt order by reihe");
async function fuellen(db) {
  const l = (await LISTE(db)).map((x) => x.tabelle), qr = ["theorie_qr_sitzungen", "theorie_qr_ausweise", "theorie_qr_checkins"], sql = [];
  for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) {
    sql.push(["insert into auth.users values ($1)", [person(k, i)]]);
    for (const t of [...l, ...qr]) if (!((jeFs(t) || t === "fahrschulen") && i)) sql.push(rein(t, k, i));
  }
  await frei(db, sql);
}
const stand = async (db, k) => Object.fromEntries(await Promise.all((await LISTE(db)).map(async (t) => [t.tabelle, (await eins(db, "select public.w24_zeilen($1, $2, $3, $4) z", [t.tabelle, t.bereich, t.spalte, FS[k]])).z.map((x) => JSON.stringify(x)).sort()])));
const verwaist = async (db) => { const aus = []; for (const t of ALLE) for (const [s, [ziel, sp]] of Object.entries(TAB.get(t.t).fk)) if ((await eins(db, `select count(*)::int n from public.${t.t} a where a."${s}" is not null and not exists (select 1 from ${ziel.includes(".") ? ziel : "public." + ziel} b where b."${sp}" = a."${s}")`)).n) aus.push(`${t.t}.${s}`); return aus; };
const sichern = async (db) => (await eins(db, "select public.fahrschule_backup_erstellen($1, false) id", [FS[0]])).id;
async function zurueck(db, id, modus) {
  const v = (await eins(db, "select public.fahrschule_backup_vorschau($1, $2, null) v", [id, modus])).v; if (!v.wiederherstellbar) return { grund: v.grund, v };
  try { return { v, r: (await eins(db, "select public.fahrschule_backup_wiederherstellen($1, $2, null, $3) r", [id, modus, v.code])).r }; } catch (e) { return { fehler: e.message, v }; }
}
const summe = async (db, f) => (await eins(db, `select md5(pg_get_functiondef('public.${f}'::regprocedure)) h`)).h;
const LIVE = { "w24_vorschau(uuid,text,text[])": "9caefbcfe9126f4f4cbfbcb6ef59d7d6", "fahrschule_backup_wiederherstellen(uuid,text,text[],text)": "9f42b34c47e0497e3def14109f626920", "w24_vergleich(text,text,text,uuid,jsonb,text[])": "cebba241a7f0de3ff717d706d99affc0", "w24_backup_inhalt(uuid)": "0d9b87f2e1dbb3c06c0e47d4a58f121f" };
const wieLive = async (db) => { const aus = []; for (const [f, h] of Object.entries(LIVE)) if (await summe(db, f) !== h) aus.push(f); return aus; };

// ---------- 1. Vorher: Fehler nachgestellt ----------
{
  const db = await baue(false), pg17 = /^17/.test((await eins(db, "show server_version")).server_version);
  if (pg17) { const a = await wieLive(db); ok("Testkopie: die Sicherungs-Funktionen sind Zeichen für Zeichen die echten (Prüfsummen vom 23.12.)", !a.length, a); } else console.log("--   Prüfsummen-Vergleich nur mit Postgres 17 (wie live)");
  await fuellen(db); const id = await sichern(db); await frei(db, [rein("schueler", 0, 7)]); const z = await zurueck(db, id, "komplett");
  ok("Vorher: ein neuer Schüler genügt, und „Alles auf diesen Stand setzen“ wird abgelehnt", z.grund === "folge_loeschung", z);
}

const db = await baue(true);
// ---------- 2. Wächter ----------
ok(`Wächter: keine Lücke bei ${ALLE.length} Tabellen (davon ${NEU.length} nur aus Migrationen)`, !(await luecken(db)).length, await luecken(db));
const probe = async (sql) => { await db.exec("begin; " + sql); const l = await luecken(db); await db.exec("rollback"); return l.join(" | "); };
ok("Wächter schlägt an: neue Tabelle mit fahrschule_id ohne Eintrag", /neu_eins: ohne Zuordnung/.test(await probe("create table public.neu_eins (id uuid primary key, fahrschule_id uuid)")));
ok("Wächter schlägt an: neue Tabelle, die nur über eine Verknüpfung dazugehört", /neu_zwei: ohne Zuordnung/.test(await probe("create table public.neu_zwei (nr int primary key, termin text references public.kalender_termine(id))")));
ok("Wächter schlägt an: ausgenommene Tabelle, die am Schüler hängt, blockiert das Zurücksetzen", /neu_drei: blockiert Zurücksetzen über schueler/.test(await probe("create table public.neu_drei (x text primary key references public.schueler(id) on delete cascade); create or replace function public.w24_ausgenommen() returns text[] language sql immutable as 'select array[''neu_drei'']'")));
ok("Wächter schlägt an: Beleg-Tabelle, die mit dem Schüler still verschwände", /rechnungen: ginge verloren über schueler/.test(await probe("alter table public.rechnungen add foreign key (schueler_id) references public.schueler(id) on delete cascade")));
const mitListe = (name, a, reihe, spalten) => `create table public.${name} (id uuid primary key, fahrschule_id uuid, ${spalten}); do $x$ begin execute replace(pg_get_functiondef('public.w24_tabellen_liste()'::regprocedure), '(10,  ''fahrschulen''', '(${reihe}, ''${name}'', ''fs'', ''fahrschule_id'', ''${a}''), (10,  ''fahrschulen'''); end $x$`;
ok("Wächter schlägt an: Beleg-Tabelle ohne Löschregel hält den Schüler fest", /neu_vier: blockiert Zurücksetzen über schueler/.test(await probe(mitListe("neu_vier", "anhaengen", 95, "schueler_id text references public.schueler(id)"))));
ok("Wächter schlägt an: volle Tabelle steht vor ihrer Eltern-Tabelle und sperrt sie", /neu_fuenf: blockiert Zurücksetzen über schueler/.test(await probe(mitListe("neu_fuenf", "voll", 1, "schueler_id text references public.schueler(id) on delete restrict"))));
ok("Wächter schlägt an: Beleg-Tabelle verlöre still die Verknüpfung zum Schüler", /neu_sechs: verlöre die Verknüpfung über schueler/.test(await probe(mitListe("neu_sechs", "anhaengen", 95, "schueler_id text references public.schueler(id) on delete set null"))));
ok("Wächter bleibt ruhig bei einer richtig eingetragenen Tabelle", await probe(mitListe("neu_gut", "voll", 95, "schueler_id text references public.schueler(id) on delete cascade")) === "");
ok("Wächter schlägt an: Bezug nur über eine Spalte wie anmeldung_id oder fs_id", /neu_acht: ohne.*neu_sieben: ohne/.test(await probe("create table public.neu_sieben (id uuid primary key, anmeldung_id uuid); create table public.neu_acht (id uuid primary key, fs_id uuid)")));
const NUR = (await LISTE(db)).filter((t) => t.art === "nur_sichern").map((t) => t.tabelle).sort().join();
ok("„Nur sichern“ (kommt nie zurück) gilt für genau diese Tabellen, jede weitere bewusst hier eintragen", NUR === "buero_personen,fahrschulen,lc_zuordnung,nachbesetzung_angebote,nachbesetzung_empfaenger,profiles,public_bookings,schueler_dokumente", NUR);
ok("Wächter und Helfer: weder angemeldet noch anonym aufrufbar", (await eins(db, "select bool_or(has_function_privilege(r, p.oid, 'execute')) x from pg_proc p, unnest(array['anon','authenticated']) r where p.proname in ('w24_luecken','w24_folge_erlaubt','w24_endgueltig_weg','w24_backup_inhalt','papierkorb_spur','w24_privat_tabellen','w24_ausgenommen')")).x === false);
// public_bookings: Büro und Leitung lesen die Buchungen ihrer Fahrschule samt diesen Spalten ohnehin direkt (Zugriffsregel, live geprüft)
const heikel = async (d) => (await alle(d, "select t.tabelle || '.' || a.attname x from public.w24_tabellen() t join pg_attribute a on a.attrelid = ('public.' || t.tabelle)::regclass and a.attnum > 0 and not a.attisdropped where a.attname ~ '(token|hash|unterschrift|geheim|secret|passwort)' and a.attname !~ '_am$' and t.tabelle <> all (public.w24_privat_tabellen()) and a.attname <> all (public.w24_ohne_spalten(t.tabelle)) and t.tabelle <> 'public_bookings' order by 1")).map((r) => r.x);
ok("Schlüssel und Unterschriften stehen nur im geschützten Teil (sonst sieht sie jedes Büro beim Herunterladen): neue Tabelle in w24_privat_tabellen eintragen", !(await heikel(db)).length, await heikel(db));
ok("Migration ein zweites Mal: läuft, Liste ohne Doppelte", await (async () => { const a = JSON.stringify(await LISTE(db)); await db.exec(lies("supabase/migrations/" + D)); const l = await LISTE(db); return JSON.stringify(l) === a && new Set(l.map((x) => x.tabelle)).size === l.length; })());

// ---------- 3. Volles Zurücksetzen ----------
await fuellen(db);
const LI = await LISTE(db), art = (a) => LI.filter((t) => t.art === a).map((t) => t.tabelle), AUTO = "fahrschule_fahrzeuge", VOLL = art("voll"), GENAU = VOLL.filter((t) => t !== AUTO), // Autos sind „fest“ (W46): nie gelöscht, nie überschrieben, nur ergänzt
  ANH = art("anhaengen");
ok("Jede Tabelle der Liste hat in der Probe Zeilen beider Fahrschulen", Object.values(await stand(db, 0)).every((x) => x.length) && Object.values(await stand(db, 1)).every((x) => x.length), Object.entries(await stand(db, 0)).filter((x) => !x[1].length).map((x) => x[0]));
const alt = await stand(db, 0), fremd = await stand(db, 1), id1 = await sichern(db);
const offen = JSON.stringify((await eins(db, "select daten from public.fahrschule_backups where id = $1", [id1])).daten);
ok("Rechnungen, Anmeldungen, Unterschriften und Schlüssel bleiben im geschützten Teil (nicht im Herunterladen des Büros)", ["rechnungen.", "anmeldungen.", "anmelde_vertraege.", "anmelde_links.token"].every((x) => !offen.includes(x)));
{ // In jeder Tabelle: eine Zeile weg, eine geändert, eine neu
  const sql = [];
  for (const t of VOLL) {
    const pk = TAB.get(t).regeln.find((r) => r.startsWith("PRIMARY")).replace(/.*\(|\).*/g, "").split(", "), wo = (i) => { const z = zeile(t, 0, i); return [pk.map((p, j) => `"${p}" = $${j + 1}`).join(" and "), pk.map((p) => z[p])]; };
    const c = TAB.get(t).c.find((x) => !pk.includes(x.n) && !TAB.get(t).fk[x.n] && !/_id$/.test(x.n) && /^(text|jsonb|date|integer)$/.test(x.typ) && !LEER.test(x.n)) || TAB.get(t).c.find((x) => !pk.includes(x.n) && /^timestamp|boolean/.test(x.typ));
    const neuerWert = c && (c.typ === "text" ? "'geändert'" : c.typ === "jsonb" ? `'{"neu":1}'` : c.typ === "date" ? "'2030-01-01'" : c.typ === "integer" ? "99" : c.typ === "boolean" ? `not "${c.n}"` : "'2030-01-01'");
    if (jeFs(t)) { if (c) sql.push([`update public.${t} set "${c.n}" = ${neuerWert} where ${wo(0)[0]}`, wo(0)[1]]); continue; }
    sql.push([`delete from public.${t} where ${wo(0)[0]}`, wo(0)[1]]); if (c) sql.push([`update public.${t} set "${c.n}" = ${neuerWert} where ${wo(1)[0]}`, wo(1)[1]]); sql.push(rein(t, 0, 7));
  }
  sql.push(rein("theorie_qr_ausweise", 0, 7), rein("theorie_qr_checkins", 0, 7, { sitzung_id: zeile("theorie_qr_sitzungen", 0, 0).id })); await frei(db, sql);
}
for (let n = 0; n < 6 && (await verwaist(db)).length; n++) await frei(db, (await verwaist(db)).map((x) => { // in der echten Datenbank räumen die Verknüpfungen das selbst auf
  const [t, sp] = x.split("."), [ziel, zs] = TAB.get(t).fk[sp], pflicht = TAB.get(t).c.find((c) => c.n === sp).fest || new RegExp(`\\(${sp}\\) .*CASCADE`).test(TAB.get(t).regeln.join("|"));
  return `${pflicht ? "delete from" : "update"} public.${t} a ${pflicht ? "" : `set "${sp}" = null `}where a."${sp}" is not null and not exists (select 1 from public.${ziel} b where b."${zs}" = a."${sp}")`; }));
ok("Probe ist in sich stimmig (keine losen Verknüpfungen vor dem Zurücksetzen)", !(await verwaist(db)).length, await verwaist(db));
const kaputt = await stand(db, 0), anders = VOLL.filter((t) => JSON.stringify(kaputt[t]) !== JSON.stringify(alt[t]));
ok(`Probe hat alle ${VOLL.length} „vollen“ Tabellen wirklich verändert`, VOLL.filter((t) => !anders.includes(t)).length === 0, VOLL.filter((t) => !anders.includes(t)));
{ // Rechnungen: seit der Sicherung wurden 4 und 5 ausgestellt, 5 storniert 4; das neue Jahr hat begonnen; Rechnung 2 ist (durch einen Unfall) weg
  await frei(db, [rein("rechnungen", 0, 3), rein("rechnungen", 0, 4, { art: "storno", storno_von: zeile("rechnungen", 0, 3).id }), rein("rechnungen", 0, 5, { jahr: 2027, lfd: 1, nummer: "RE-2027-1" }), ["delete from public.rechnungen where id = $1", [zeile("rechnungen", 0, 1).id]],
    ["update public.rechnung_zaehler set letzte = 5 where fahrschule_id = $1 and jahr = 2026", [FS[0]]], ["insert into public.rechnung_zaehler values ($1, 2027, 1)", [FS[0]]], ["update public.kunden_zaehler set letzte = 9 where fahrschule_id = $1", [FS[0]]],
    // Anmeldung 1 wurde seither übernommen (Schüler s07 ist neu), eine weitere kam neu dazu
    ["update public.anmeldungen set status = 'uebernommen', schueler_id = 's07', uebernommen_am = now() where id = $1", [zeile("anmeldungen", 0, 1).id]], rein("anmeldungen", 0, 7),
    // Anmeldung 2 gehört zu einem Schüler, den das Büro schon lange gelöscht hat: bleibt „übernommen“
    ["update public.anmeldungen set status = 'uebernommen', schueler_id = 's0-weg', uebernommen_am = now() where id = $1", [zeile("anmeldungen", 0, 2).id]], rein("anmelde_vertraege", 0, 7)]);
}
const vorReset = await stand(db, 0), r1 = await zurueck(db, id1, "komplett"), nach = await stand(db, 0);
ok("Volles Zurücksetzen läuft durch", !!(r1.r && r1.r.ok), r1.fehler || r1.grund || r1);
const falsch = GENAU.filter((t) => JSON.stringify(nach[t]) !== JSON.stringify(alt[t]));
ok("Autos bleiben: neues und umbenanntes unverändert, fehlendes ist zurück (W46)", kaputt[AUTO].every((x) => nach[AUTO].includes(x)) && nach[AUTO].length === kaputt[AUTO].length + 1);
ok(`Danach stehen alle ${GENAU.length} übrigen „vollen“ Tabellen Zeile für Zeile wie in der Sicherung`, !falsch.length, falsch.map((t) => [t, alt[t].filter((x) => !nach[t].includes(x)), nach[t].filter((x) => !alt[t].includes(x))]));
const zaehlerSoll = (await alle(db, "select jahr, letzte from public.rechnung_zaehler where fahrschule_id = $1 order by jahr", [FS[0]])).map((x) => x.jahr + ":" + x.letzte).join();
ok("Rechnungen: 4, 5 (Storno) und die aus 2027 sind noch da und unverändert, Nummer 2 ist zurück", (await alle(db, "select nummer from public.rechnungen where fahrschule_id = $1 order by nummer", [FS[0]])).map((x) => x.nummer).join() === "RE-2026-1,RE-2026-2,RE-2026-3,RE-2026-4,RE-2026-5,RE-2027-1" && vorReset.rechnungen.every((x) => nach.rechnungen.includes(x)));
ok("Nummernkreis springt nicht zurück: 2026 bleibt 5, 2027 bleibt 1; Kundennummern bleiben bei 9", /2026:5,2027:1$/.test(zaehlerSoll) && (await eins(db, "select letzte from public.kunden_zaehler where fahrschule_id = $1", [FS[0]])).letzte === 9, zaehlerSoll);
ok("Belege, Anmeldungen, Verträge, Protokolle: nichts gelöscht, Fehlendes ergänzt", ANH.filter((t) => t !== "anmeldungen").every((t) => vorReset[t].every((x) => nach[t].includes(x)) && nach[t].length >= alt[t].length) && nach.anmeldungen.length === 4, ANH.map((t) => [t, vorReset[t].length, nach[t].length]));
const an1 = await eins(db, "select status, schueler_id, uebernommen_am from public.anmeldungen where id = $1", [zeile("anmeldungen", 0, 1).id]);
const anm = (i) => eins(db, "select status, schueler_id from public.anmeldungen where id = $1", [zeile("anmeldungen", 0, i).id]);
ok("Anmeldung, deren neuer Schüler gerade verschwunden ist, steht wieder unter „neu“; bei einem früher gelöschten Schüler bleibt sie übernommen", an1.status === "neu" && an1.schueler_id === null && an1.uebernommen_am === null && (await anm(2)).status === "uebernommen", an1);
ok("QR-Ausweis und Check-in des verschwundenen Schülers sind mit weg, die übrigen noch da", (await eins(db, "select (select count(*)::int from public.theorie_qr_ausweise where fahrschule_id = $1) a, (select count(*)::int from public.theorie_qr_checkins where schueler_id = 's07') c", [FS[0]])).c === 0 && !!(await eins(db, "select 1 x from public.theorie_qr_ausweise where schueler_id = 's01'")));
ok("Die andere Fahrschule ist unberührt", JSON.stringify(await stand(db, 1)) === JSON.stringify(fremd));
ok("Alle Verknüpfungen stimmen, alle Auslöser sind an, nichts bleibt aufgeschoben", !(await verwaist(db)).length && (await eins(db, "select (select count(*)::int from pg_trigger where not tgisinternal and tgenabled <> 'O') + (select count(*)::int from pg_constraint where condeferrable) n")).n === 0, await verwaist(db));
const v2 = (await eins(db, "select public.fahrschule_backup_vorschau($1, 'komplett', null) v", [id1])).v;
ok("Noch einmal: nichts mehr zu tun", v2.einfuegen + v2.aendern + v2.loeschen === 0, { e: v2.einfuegen, a: v2.aendern, l: v2.loeschen });
const id0 = r1.r && r1.r.vorher_backup_id, r0 = await zurueck(db, id0, "komplett"), wieder = await stand(db, 0);
ok("Und zurück: die automatische Vorher-Sicherung stellt den Stand davor wieder her", !!(r0.r && r0.r.ok) && GENAU.every((t) => JSON.stringify(wieder[t]) === JSON.stringify(vorReset[t])), r0.fehler || r0.grund || GENAU.filter((t) => JSON.stringify(wieder[t]) !== JSON.stringify(vorReset[t])));

ok("Mit dem Schüler gilt auch seine Anmeldung wieder als übernommen", (await anm(1)).status === "uebernommen" && (await anm(1)).schueler_id === "s07", await anm(1));

// ---------- 4. Zähler verloren ----------
{
  await frei(db, ["delete from public.rechnung_zaehler where fahrschule_id = '" + FS[0] + "'", "delete from public.kunden_zaehler where fahrschule_id = '" + FS[0] + "'"]);
  const r = await zurueck(db, id1, "ergaenzen"), z = (await alle(db, "select jahr, letzte from public.rechnung_zaehler where fahrschule_id = $1 order by jahr", [FS[0]])).map((x) => x.jahr + ":" + x.letzte).join();
  const hoechste = (await eins(db, "select max(kundennummer) n from public.schueler where fahrschule_id = $1", [FS[0]])).n, kz = (await eins(db, "select letzte from public.kunden_zaehler where fahrschule_id = $1", [FS[0]]) || {}).letzte;
  ok("Zähler ganz verloren: nach dem Zurückholen mindestens die höchste vergebene Nummer (2026: 5, 2027: 1), nie doppelt", !!(r.r && r.r.ok) && /2026:5,2027:1$/.test(z) && kz >= hoechste, { r: r.fehler || r.grund, z, kz, hoechste });
}
// ---------- 5. Gelöscht bleibt gelöscht ----------
{
  const id = await sichern(db), a = zeile("anmeldungen", 0, 2).id, b = zeile("anmeldungen", 0, 0).id, spur = async (x) => (await eins(db, "select count(*)::int n from public.aenderungsprotokoll where datensatz_id = $1 and feld = 'endgueltig_geloescht'", [x])).n;
  await db.query("update public.anmeldungen set status = 'abgelehnt', geloescht_am = now() where id = $1", [a]); await db.query("delete from public.anmeldungen where id = $1", [a]);
  await db.query("delete from public.anmeldungen where id = $1", [b]); // ohne Papierkorb: ein Unfall
  const f = zeile("fahrzeug_fristen", 0, 1).id; await db.query("update public.fahrzeug_fristen set geloescht_am = now() where id = $1", [f]); await db.query("delete from public.fahrzeug_fristen where id = $1", [f]);
  // Vertrag zur Anmeldung 1 wurde neu vorbereitet: neue Kennung, gleiche Anmeldung
  await frei(db, [["update public.anmelde_vertraege set id = gen_random_uuid(), token_schueler_hash = 'neu', token_eltern_hash = 'neu2' where id = $1", [zeile("anmelde_vertraege", 0, 1).id]]]);
  ok("Endgültig gelöscht hinterlässt eine Spur ohne Inhalte, ein Unfall nicht", await spur(a) === 1 && await spur(b) === 0 && await spur(f) === 1 && !(await eins(db, "select alt || neu x from public.aenderungsprotokoll where datensatz_id = $1 and feld = 'endgueltig_geloescht'", [a])).x);
  for (const modus of ["ergaenzen", "komplett"]) {
    const r = await zurueck(db, id, modus), da = (await alle(db, "select id from public.anmeldungen where fahrschule_id = $1", [FS[0]])).map((x) => x.id);
    ok(`${modus}: endgültig Gelöschtes bleibt weg (samt Vertrag), Verlorenes kommt samt Vertrag zurück, neu vorbereiteter Vertrag stört nicht`, !!(r.r && r.r.ok) && !da.includes(a) && da.includes(b) && !(await verwaist(db)).length
      && (await eins(db, "select count(*)::int n from public.anmelde_vertraege where anmeldung_id = $1", [b])).n === 1 && !(await eins(db, "select 1 x from public.fahrzeug_fristen where id = $1", [f])), r.fehler || r.grund || da);
    await db.query("delete from public.anmeldungen where id = $1", [b]);
  }
}
// ---------- 5b. Prüfungstestfahrt: der Nachweis kommt zurück, Gelöschtes und Fahrten ohne Schüler nicht ----------
{
  // Oben lief die ältere Migration (R4 D) ein zweites Mal und hat w24_backup_inhalt neu geschrieben: in der richtigen Reihenfolge kommt T1 danach (auch das zweimal)
  const T1 = lies("supabase/migrations/20261224_t1_01_pruefungstestfahrt.sql").match(/^do \$w24\$[\s\S]*?^end \$w24\$;/m)[0], T2 = lies("supabase/migrations/20261224_t2_01_pruefungsreife_bestaetigung.sql").match(/^do \$w24\$[\s\S]*?^end \$w24\$;/m)[0]; for (const s of [T1, T1, T2, T2]) await db.exec(s);
  const best = async () => (await alle(db, "select testfahrt_id t from public.pruefungsreife_bestaetigungen where fahrschule_id = $1", [FS[0]])).map((x) => x.t);
  const [reif, weg, waise] = [0, 1, 2].map((i) => zeile("pruefungs_testfahrten", 0, i).id), da = async () => (await alle(db, "select id from public.pruefungs_testfahrten where fahrschule_id = $1", [FS[0]])).map((x) => x.id);
  await db.query("update public.pruefungs_testfahrten set schueler_id = 'gibtsnicht' where id = $1", [waise]); const id = await sichern(db);
  ok("Prüfungstestfahrten samt Unterschriften stehen nur im geschützten Teil der Sicherung", !!(await eins(db, "select 1 x from public.fahrschule_backups_privat p join public.fahrschule_backups b on b.id = p.backup_id where b.id = $1 and p.daten ? 'pruefungs_testfahrten' and not (b.daten -> 'tabellen') ? 'pruefungs_testfahrten'", [id])));
  await db.query("insert into public.aenderungsprotokoll (fahrschule_id, tabelle, datensatz_id, feld) values ($1, 'pruefungs_testfahrten', $2, 'endgueltig_geloescht')", [FS[0], weg]); // wie pruefungs_testfahrt_loeschen()
  for (const modus of ["ergaenzen", "komplett"]) {
    await db.query("delete from public.pruefungs_testfahrten where fahrschule_id = $1", [FS[0]]); const r = await zurueck(db, id, modus), jetzt = await da();
    ok(`${modus}: verlorener Nachweis kommt zurück, Gelöschtes und Fahrten ohne Schüler bleiben weg`, !!(r.r && r.r.ok) && jetzt.join() === reif, r.fehler || r.grund || jetzt);
    ok(`${modus}: die Bestätigung kommt mit ihrer Testfahrt zurück, ohne sie bleibt sie weg`, (await best()).join() === reif, await best());
  }
}
{ // Rückweg T2 und wieder hin: die Funktion ist danach zeichengenau dieselbe
  const def = async () => (await eins(db, "select pg_get_functiondef('public.w24_backup_inhalt(uuid)'::regprocedure) || pg_get_functiondef('public.w24_tabellen_liste()'::regprocedure) d")).d, mit = await def();
  const block = (p) => lies(p).match(/^do \$w24\$[\s\S]*?^end \$w24\$;/m)[0]; await db.exec(block("supabase/rueckweg/20261224_t2_01_rueckweg.sql")); const ohne = await def(); await db.exec(block("supabase/migrations/20261224_t2_01_pruefungsreife_bestaetigung.sql"));
  ok("Teil 2 zurück und wieder hin: Sicherungs-Funktionen ohne Reste", !/-- T2|pruefungsreife/.test(ohne) && /-- T1/.test(ohne) && (await def()) === mit);
}
// ---------- 5c. Orte der Testfahrt (30 Tage): nie in der Sicherung, kommen nie zurück ----------
{
  const T = "pruefungs_testfahrt_orte", fahrt = zeile("pruefungs_testfahrten", 0, 0).id, fremde = zeile("pruefungs_testfahrten", 1, 0).id, block = (p) => lies(p).match(/^do \$w24\$[\s\S]*?^end \$w24\$;/m)[0];
  const orte = async () => (await alle(db, `select testfahrt_id t, orte::text o from public.${T} order by 1`)), rein5 = () => frei(db, [fahrt, fremde].map((id) => [`insert into public.${T} (testfahrt_id, orte) values ($1, $2) on conflict (testfahrt_id) do nothing`, [id, JSON.stringify([{ n: 1, lat: 10.00252, lon: -30.00001 }])]]));
  await rein5(); const vor = await orte(), id = await sichern(db);
  const inhalt = async (x) => (await eins(db, "select b::text || coalesce((select p::text from public.fahrschule_backups_privat p where p.backup_id = b.id), '') x from public.fahrschule_backups b where b.id = $1", [x])).x;
  const sauber = async (x) => { const i = await inhalt(x); return i.includes("pruefungs_testfahrten") && ![T, "10.00252", "30.00001"].some((y) => i.includes(y)); };
  ok("Orte der Testfahrt: weder Tabellenname noch Ort steht in der Sicherung (offener und geschützter Teil)", vor.length === 2 && await sauber(id));
  await frei(db, [rein("schueler", 0, 6)]); // etwas zum Zurücksetzen, sonst entsteht keine Vorher-Sicherung
  const r0 = await zurueck(db, id, "komplett"); ok("komplett: vorhandene Orte beider Fahrschulen bleiben, auch die Vorher-Sicherung enthält keine", !!(r0.r && r0.r.ok) && JSON.stringify(await orte()) === JSON.stringify(vor) && !!r0.r.vorher_backup_id && await sauber(r0.r.vorher_backup_id), r0.fehler || r0.grund);
  for (const modus of ["ergaenzen", "komplett"]) {
    await rein5(); await db.query("delete from public.pruefungs_testfahrten where id = $1", [fahrt]); const weg = await orte(), r = await zurueck(db, id, modus), n = await orte();
    ok(`${modus}: der Nachweis kommt zurück, seine Orte nicht`, weg.length === 1 && !!(r.r && r.r.ok) && !!(await eins(db, "select 1 x from public.pruefungs_testfahrten where id = $1", [fahrt])) && n.length === 1 && n[0].t === fremde, r.fehler || r.grund || n);
  }
  const aus = async () => (await eins(db, "select public.w24_ausgenommen() a")).a, mit = await aus(); await db.exec(block("supabase/rueckweg/20261225_t5_01_rueckweg.sql")); const ohne = await aus(), l = await luecken(db);
  await db.exec(block("supabase/migrations/20261225_t5_01_testfahrt_orte.sql"));
  ok("Ausnahme zurück und wieder hin: nur dieser Name, ohne ihn schlägt der Wächter an", ohne.join() === mit.filter((x) => x !== T).join() && l.join() === T + ": ohne Zuordnung" && (await aus()).join() === mit.join() && !(await luecken(db)).length, [l, ohne]);
}
// ---------- 6. Funde der Prüfung ----------
{
  const v = zeile("anmelde_vertraege", 0, 1).anmeldung_id, da = async () => (await eins(db, "select count(*)::int n from public.anmelde_vertraege where anmeldung_id = $1", [v])).n, an = zeile("anmeldungen", 0, 1).id;
  await frei(db, [["delete from public.anmelde_vertraege where anmeldung_id = $1", [v]], rein("anmelde_vertraege", 0, 1, { status: "offen", token_schueler_hash: "alt" }),
    ["update public.anmeldungen set status = 'uebernommen', schueler_id = 's01', uebernommen_am = now(), geloescht_am = null where id = $1", [an]]]);
  const id = await sichern(db); await db.query("delete from public.anmelde_vertraege where anmeldung_id = $1", [v]);
  await frei(db, [["update public.anmeldungen set status = 'neu', schueler_id = null, uebernommen_am = null where id = $1", [an]]]);
  for (const modus of ["ergaenzen", "komplett"]) {
    const r = await zurueck(db, id, modus);
    ok(`${modus}: ein zurückgezogener Vertrag kommt nicht wieder (seine alten Links blieben sonst gültig)`, !!(r.r && r.r.ok) && await da() === 0, r.fehler || r.grund || await da());
    ok(`${modus}: bewusst „zurück auf neu“ gesetzte Anmeldung bleibt neu, der Schüler war ja da`, (await anm(1)).status === "neu", await anm(1));
  }
}
{ // Eine Sicherung von früher kennt neuere Tabellen noch nicht: „komplett“ geht trotzdem
  const NEUER = ["schueler_eltern", "theorie_teilnahme", "schueler_verschiebungen"], id = await sichern(db);
  await frei(db, [["update public.fahrschule_backups set daten = jsonb_set(daten, '{tabellen}', (daten -> 'tabellen') - $2::text[]) where id = $1", [id, NEUER]],
    ["update public.fahrschule_backups b set pruefsumme = md5(b.daten::text || '|' || (select p.daten from public.fahrschule_backups_privat p where p.backup_id = b.id)::text) where b.id = $1", [id]],
    ...["buero_personen", ...VOLL].filter((t) => !jeFs(t)).map((t) => rein(t, 0, 8))]);
  const vorher = await stand(db, 0), r = await zurueck(db, id, "komplett"), n = await stand(db, 0);
  ok("Ältere Sicherung ohne neuere Tabellen: „komplett“ läuft, nur die Zeilen des neuen Schülers gehen dort mit", !!(r.r && r.r.ok) && !(await verwaist(db)).length && NEUER.every((t) => n[t].length === vorher[t].length - 1), r.fehler || r.grund || NEUER.map((t) => [t, vorher[t].length, n[t].length]));
  const z = r.r ? await zurueck(db, r.r.vorher_backup_id, "komplett") : {}, w = await stand(db, 0);
  ok("… und die Vorher-Sicherung bringt sie wieder", !!(z.r && z.r.ok) && NEUER.every((t) => JSON.stringify(w[t]) === JSON.stringify(vorher[t])), z.fehler || z.grund);
  const eng = (await eins(db, "select public.fahrschule_backup_vorschau($1, 'komplett', array['schueler']) v", [id])).v;
  await frei(db, [rein("schueler", 0, 9)]); const eng2 = (await eins(db, "select public.fahrschule_backup_vorschau($1, 'komplett', array['schueler']) v", [id])).v;
  ok("Einzelne Tabelle zurücksetzen bleibt gesperrt, wenn dabei anderes still verschwände", eng2.grund === "folge_loeschung", [eng.grund, eng2.grund]);
  await frei(db, ["delete from public.schueler where id = 's09'"]);
}
// ---------- 7. Ganze Fahrschule löschen geht weiter, Rückweg ----------
{
  await db.exec("begin"); let f = "";
  try { await db.exec("create table w (fahrschule_id uuid references public.fahrschulen(id) on delete cascade, id uuid default gen_random_uuid(), geloescht_am timestamptz); create trigger s after delete on w for each row execute function public.papierkorb_spur(); insert into public.fahrschulen (id, name, slug) values ('33333333-3333-3333-3333-333333333333', 'x', 'x3'); insert into w values ('33333333-3333-3333-3333-333333333333', default, now()); delete from public.fahrschulen where slug = 'x3'"); } catch (e) { f = e.message; }
  await db.exec("rollback"); ok("Spur blockiert das Löschen einer ganzen Fahrschule nicht", f === "", f);
  await db.exec(lies("supabase/rueckweg/20261223_r4_d_01_rueckweg.sql")); const a = /^17/.test((await eins(db, "show server_version")).server_version) ? await wieLive(db) : [];
  ok("Rückweg: Funktionen wieder wie heute live, neue Helfer weg, Rechnungen wieder nur gesichert", !a.length && (await eins(db, "select count(*)::int n from pg_proc where proname in ('w24_luecken','w24_folge_erlaubt','w24_endgueltig_weg','papierkorb_spur')")).n === 0 && (await eins(db, "select entdeckt from public.w24_tabellen() where tabelle = 'rechnungen'")).entdeckt === true, a);
  await db.exec(lies("supabase/migrations/" + D)); ok("Danach wieder einspielbar, keine Lücke", !(await luecken(db)).length);
}
console.log(`\n${faelle - fehler} von ${faelle} Prüfpunkten grün`);
process.exit(fehler ? 1 : 0);
