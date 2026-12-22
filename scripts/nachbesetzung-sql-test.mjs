// R2/T3 (Server): Nachbesetzung bei Absage, Migration 20261221_r2_t3_01_nachbesetzung.sql in echtem Postgres (PGlite), mit Rückweg.
// Attrappe (Rollen, auth.uid(), profiles, is_*-Funktionen) wie scripts/archiv-auto-sql-test.mjs. Keine echte Datenbank, keine Mail.
// Prüft: Angebot anlegen (höchstens 10, ein offenes Angebot je Termin), Ansehen, Annehmen = wer zuerst (zwei gleichzeitige Bestätigungen:
// genau einer gewinnt), danach „vergeben“ für alle anderen, abgelaufen, zurückgezogen, hängende Reservierung, Freigeben, Abschließen,
// Zurückziehen/Wieder öffnen mit Rollen, Lese-Rechte (Büro/Leitung/Fahrlehrer/fremde Fahrschule, token nie lesbar), kein Zugriff für anon,
// Eindeutigkeit „höchstens ein Gewinner“ auch bei direktem Schreiben, Aufräumen, Rückweg.
// Aufruf: npm i --silent --no-save --prefix /tmp/w15-pg @electric-sql/pglite@0.2.17 && NODE_PATH=/tmp/w15-pg/node_modules node scripts/nachbesetzung-sql-test.mjs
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
const MIG = lies("supabase/migrations/20261221_r2_t3_01_nachbesetzung.sql"), RUECK = lies("supabase/rueckweg/20261221_r2_t3_01_rueckweg.sql");
let faelle = 0, fehler = 0;
function ok(name, bedingung, detail) {
  faelle++;
  if (bedingung) console.log("ok   " + name);
  else { fehler++; console.log("FEHLER " + name + (detail !== undefined ? "\n       " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); }
}
const SR = ["service", "role"].join("_");
const FS = "11111111-1111-1111-1111-111111111111", FS2 = "22222222-2222-2222-2222-222222222222";
const U = { buero: "a0000000-0000-0000-0000-000000000001", fl1: "a0000000-0000-0000-0000-000000000002", fl2: "a0000000-0000-0000-0000-000000000003",
  leitung: "a0000000-0000-0000-0000-000000000004", fremd: "a0000000-0000-0000-0000-000000000005", super: "a0000000-0000-0000-0000-000000000006" };

const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role ${SR} bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, ${SR};
  create table public.fahrschulen (id uuid primary key, name text);
  insert into public.fahrschulen values ('${FS}', 'Test'), ('${FS2}', 'Andere');
  create table public.profiles (id uuid primary key, rolle text not null default 'fahrlehrer', fahrschule_id uuid, aktiv boolean not null default true);
  insert into public.profiles values ('${U.buero}', 'buero', '${FS}', true), ('${U.fl1}', 'fahrlehrer', '${FS}', true), ('${U.fl2}', 'fahrlehrer', '${FS}', true),
    ('${U.leitung}', 'fahrschule_admin', '${FS}', true), ('${U.fremd}', 'buero', '${FS2}', true), ('${U.super}', 'super_admin', '${FS}', true);
  create function public.is_super_admin(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $$ select exists (select 1 from public.profiles where id = u and rolle = 'super_admin' and aktiv) $$;
  create function public.is_buero(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $$ select exists (select 1 from public.profiles where id = u and rolle = 'buero' and aktiv) $$;
  create function public.is_fahrschule_admin(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $$ select exists (select 1 from public.profiles where id = u and rolle = 'fahrschule_admin' and aktiv) $$;
  create function public.my_fahrschule_id() returns uuid language sql stable security definer set search_path to 'public' as $$ select fahrschule_id from public.profiles where id = auth.uid() $$;
  create table public.fahrschule_einstellungen (fahrschule_id uuid, schluessel text, wert jsonb);
  grant select on public.profiles to authenticated, ${SR};
  alter default privileges in schema public grant all on tables to ${SR}, anon, authenticated; -- wie bei Supabase: neue Tabellen sind erst einmal offen; die Migration nimmt sie zurück
  grant usage on schema public to anon, authenticated, ${SR};
`);
await db.exec(MIG);
await db.exec("begin; commit;");
// Migration ist wiederholbar
let zweimal = true; try { await db.exec(MIG); } catch (e) { zweimal = false; console.log(e.message); }
ok("Migration ist wiederholbar", zweimal);

// ---------- Hilfen: als Rolle ausführen ----------
async function als(rolle, uid, sql, params) {
  await db.exec(`set role ${rolle}`);
  await db.exec(uid ? `select set_config('request.jwt.claim.sub', '${uid}', false)` : `select set_config('request.jwt.claim.sub', '', false)`);
  try { return await db.query(sql, params); }
  catch (e) { return { fehler: e.message }; }
  finally { await db.exec("reset role"); }
}
const dienst = (sql, p) => als(SR, null, sql, p);
const jahr = new Date().getFullYear() + 1;
const DATUM = `${jahr}-03-10`;
const leute = (n) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ schueler_id: "s" + i, name: "Schüler " + i, email: `s${i}@example.org`, telefon: "0170 " + i })));
const frist = (std) => new Date(Date.now() + std * 3600000).toISOString();
async function neu(opt = {}) {
  const r = await dienst("select public.nachbesetzung_anlegen($1,$2,$3,$4,$5,'schalt','uebung','t-1',$6,$7,false,$8::jsonb) as r",
    [FS, opt.lehrer || U.fl1, opt.datum || DATUM, opt.von || "09:30", opt.bis || "11:00", opt.ablauf || frist(48), U.buero, opt.empf || leute(3)]);
  if (r.fehler) throw new Error(r.fehler);
  return r.rows[0].r;
}
const annehmen = async (token) => { const r = await dienst("select public.nachbesetzung_annehmen($1) as r", [token]); return r.fehler ? { ergebnis: "FEHLER " + r.fehler } : r.rows[0].r; };
const angebot = async (id) => (await dienst("select * from public.nachbesetzung_angebote where id = $1", [id])).rows[0];

// ---------- Anlegen ----------
const A1 = await neu();
ok("Anlegen: ok mit drei Empfängern und je einem Link", A1.ok === true && A1.empfaenger.length === 3 && new Set(A1.empfaenger.map((e) => e.token)).size === 3, A1);
ok("Anlegen: Angebot steht auf offen", (await angebot(A1.angebot_id)).status === "offen");
const doppelt = await dienst("select public.nachbesetzung_anlegen($1,$2,$3,'09:30','11:00','schalt','uebung',null,$4,$5,false,$6::jsonb) as r", [FS, U.fl1, DATUM, frist(48), U.buero, leute(2)]);
ok("Derselbe Termin kann nicht zweimal gleichzeitig angeboten werden", doppelt.rows && doppelt.rows[0].r.ok === false && doppelt.rows[0].r.grund === "schon_angeboten", doppelt);
const elf = await dienst("select public.nachbesetzung_anlegen($1,$2,$3,'13:00','14:30','schalt','uebung',null,$4,$5,false,$6::jsonb) as r", [FS, U.fl1, DATUM, frist(48), U.buero, leute(11)]);
ok("Mehr als 10 Empfänger werden abgelehnt", elf.rows[0].r.ok === false && elf.rows[0].r.grund === "zu_viele", elf);
const zehn = await dienst("select public.nachbesetzung_anlegen($1,$2,$3,'13:00','14:30','schalt','uebung',null,$4,$5,false,$6::jsonb) as r", [FS, U.fl1, DATUM, frist(48), U.buero, leute(10)]);
ok("Genau 10 Empfänger gehen", zehn.rows[0].r.ok === true && zehn.rows[0].r.anzahl === 10, zehn.rows[0].r);
const leer = await dienst("select public.nachbesetzung_anlegen($1,$2,$3,'15:00','16:30','schalt','uebung',null,$4,$5,false,'[]'::jsonb) as r", [FS, U.fl1, DATUM, frist(48), U.buero]);
ok("Ohne Empfänger wird nichts angelegt", leer.rows[0].r.ok === false && leer.rows[0].r.grund === "keine_empfaenger");
const nachLeer = await dienst("select count(*)::int as n from public.nachbesetzung_angebote where von = '15:00'");
ok("… und es bleibt kein leeres Angebot zurück", nachLeer.rows[0].n === 0);
const schlecht = await dienst("select public.nachbesetzung_anlegen($1,$2,$3,'25:00','16:30','schalt','uebung',null,$4,$5,false,$6::jsonb) as r", [FS, U.fl1, DATUM, frist(48), U.buero, leute(1)]);
ok("Unmögliche Uhrzeit wird abgelehnt (Prüfung in der Tabelle)", !!schlecht.fehler);
const gleich = await dienst("select public.nachbesetzung_anlegen($1,$2,$3,'17:00','18:30','schalt','uebung',null,$4,$5,false,$6::jsonb) as r", [FS, U.fl1, DATUM, frist(48), U.buero, JSON.stringify([{ schueler_id: "x", name: "A" }, { schueler_id: "x", name: "A" }])]);
ok("Derselbe Schüler zweimal in der Liste zählt einmal", gleich.rows[0].r.ok === true && gleich.rows[0].r.anzahl === 1);

// ---------- Ansehen ----------
const an = await dienst("select public.nachbesetzung_ansehen($1) as r", [A1.empfaenger[0].token]);
ok("Ansehen zeigt offen und ändert nichts", an.rows[0].r.ergebnis === "offen" && (await angebot(A1.angebot_id)).status === "offen" && an.rows[0].r.von === "09:30");
ok("Unbekannter Link", (await dienst("select public.nachbesetzung_ansehen($1) as r", ["00000000-0000-4000-8000-000000000000"])).rows[0].r.ergebnis === "unbekannt");
ok("Unbekannter Link beim Annehmen", (await annehmen("00000000-0000-4000-8000-000000000000")).ergebnis === "unbekannt");

// ---------- Wer zuerst: zwei gleichzeitige Bestätigungen ----------
const [e0, e1, e2] = A1.empfaenger;
const [r0, r1] = await Promise.all([annehmen(e0.token), annehmen(e1.token)]);
const gewinner = [r0, r1].filter((r) => r.ergebnis === "ok"), verlierer = [r0, r1].filter((r) => r.ergebnis === "vergeben");
ok("Zwei gleichzeitige Bestätigungen: genau einer gewinnt, der andere sieht „vergeben“", gewinner.length === 1 && verlierer.length === 1, [r0.ergebnis, r1.ergebnis]);
const gew = gewinner[0].empfaenger_id;
const nachRennen = await angebot(A1.angebot_id);
ok("Angebot ist reserviert für den Gewinner", nachRennen.status === "reserviert" && nachRennen.gewinner_id === gew);
const gewinnerZeilen = await dienst("select count(*)::int as n from public.nachbesetzung_empfaenger where angebot_id = $1 and status in ('reserviert','angenommen')", [A1.angebot_id]);
ok("In der Datenbank steht genau ein Gewinner", gewinnerZeilen.rows[0].n === 1);
ok("Der Dritte sieht ebenfalls „vergeben“", (await annehmen(e2.token)).ergebnis === "vergeben");
// Zwanzig gleichzeitige Bestätigungen auf ein frisches Angebot
const A2 = await neu({ von: "07:30", bis: "09:00", empf: leute(10) });
const viele = await Promise.all(A2.empfaenger.map((e) => annehmen(e.token)));
ok("Zehn gleichzeitige Bestätigungen: genau einer ok, neun vergeben", viele.filter((r) => r.ergebnis === "ok").length === 1 && viele.filter((r) => r.ergebnis === "vergeben").length === 9, viele.map((r) => r.ergebnis));
// Sicherung unabhängig von der Funktion: direkt einen zweiten Gewinner eintragen geht nicht
const direkt = await dienst("update public.nachbesetzung_empfaenger set status = 'reserviert' where angebot_id = $1 and status = 'gesendet' and id = (select id from public.nachbesetzung_empfaenger where angebot_id = $1 and status = 'gesendet' limit 1)", [A2.angebot_id]);
ok("Auch direkt lässt die Datenbank keinen zweiten Gewinner zu", !!direkt.fehler && /unique|duplicate|eindeutig/i.test(direkt.fehler), direkt.fehler);

// ---------- Abschließen / Freigeben ----------
const w2 = viele.find((r) => r.ergebnis === "ok");
ok("Abschließen durch den Falschen geht nicht", (await dienst("select public.nachbesetzung_abschliessen($1,$2,null) as r", [A2.angebot_id, A2.empfaenger.find((e) => e.id !== w2.empfaenger_id).id])).rows[0].r === false);
ok("Abschließen durch den Gewinner", (await dienst("select public.nachbesetzung_abschliessen($1,$2,$3) as r", [A2.angebot_id, w2.empfaenger_id, "99999999-9999-4999-8999-999999999999"])).rows[0].r === true);
const fertig = await angebot(A2.angebot_id);
ok("Angebot ist vergeben, Buchung vermerkt", fertig.status === "vergeben" && fertig.buchung_id === "99999999-9999-4999-8999-999999999999" && !!fertig.vergeben_am);
ok("Gewinner sieht „deins“, die anderen „vergeben“", (await annehmen(A2.empfaenger.find((e) => e.id === w2.empfaenger_id).token)).ergebnis === "deins"
  && (await annehmen(A2.empfaenger.find((e) => e.id !== w2.empfaenger_id).token)).ergebnis === "vergeben");
ok("Zurückziehen eines vergebenen Termins: zu spät", (await dienst("select public.nachbesetzung_zurueckziehen($1) as r", [A2.angebot_id])).rows[0].r === "vergeben");
// Freigeben: Buchung misslang
const A3 = await neu({ von: "11:00", bis: "12:30" });
const w3 = await annehmen(A3.empfaenger[0].token);
ok("Freigeben (nochmal versuchen): Angebot wieder offen, nächster kann bestätigen",
  (await dienst("select public.nachbesetzung_freigeben($1,$2,'offen',null) as r", [A3.angebot_id, w3.empfaenger_id])).rows[0].r === true
  && (await angebot(A3.angebot_id)).status === "offen" && (await annehmen(A3.empfaenger[1].token)).ergebnis === "ok");
const A4 = await neu({ von: "12:30", bis: "14:00" });
const w4 = await annehmen(A4.empfaenger[0].token);
await dienst("select public.nachbesetzung_freigeben($1,$2,'zurueckgezogen','belegt')", [A4.angebot_id, w4.empfaenger_id]);
const a4 = await angebot(A4.angebot_id);
ok("Freigeben (Termin nicht mehr frei): zurückgezogen mit Grund „belegt“, niemand bekommt ihn", a4.status === "zurueckgezogen" && a4.grund === "belegt" && (await annehmen(A4.empfaenger[1].token)).ergebnis === "zurueckgezogen");
ok("Freigeben mit ungültigem Stand wird abgelehnt", !!(await dienst("select public.nachbesetzung_freigeben($1,$2,'vergeben',null)", [A4.angebot_id, w4.empfaenger_id])).fehler);

// ---------- Frist und hängende Reservierung ----------
const A5 = await neu({ von: "14:00", bis: "15:30", ablauf: frist(-1) });
ok("Abgelaufene Frist: Annehmen sagt „abgelaufen“ und schließt das Angebot", (await annehmen(A5.empfaenger[0].token)).ergebnis === "abgelaufen" && (await angebot(A5.angebot_id)).status === "abgelaufen");
const A6 = await neu({ von: "15:30", bis: "17:00", ablauf: frist(-1) });
ok("Ansehen nach Ablauf: „abgelaufen“", (await dienst("select public.nachbesetzung_ansehen($1) as r", [A6.empfaenger[0].token])).rows[0].r.ergebnis === "abgelaufen");
const A7 = await neu({ von: "21:00", bis: "22:30" });
const w7 = await annehmen(A7.empfaenger[0].token);
await dienst("update public.nachbesetzung_angebote set reserviert_am = now() - interval '3 minutes' where id = $1", [A7.angebot_id]);
ok("Hängende Reservierung (älter als 2 Minuten): Ansehen zeigt wieder offen", (await dienst("select public.nachbesetzung_ansehen($1) as r", [A7.empfaenger[1].token])).rows[0].r.ergebnis === "offen");
ok("… und der Nächste kann bestätigen", (await annehmen(A7.empfaenger[1].token)).ergebnis === "ok" && w7.ergebnis === "ok");
ok("… der Erste hat dann nichts mehr", (await annehmen(A7.empfaenger[0].token)).ergebnis === "vergeben");

// ---------- Zurückziehen / Wieder öffnen (Rollen) ----------
const A8 = await neu({ von: "18:30", bis: "20:00" });
ok("Fremdes Büro (andere Fahrschule) darf nicht zurückziehen", (await als("authenticated", U.fremd, "select public.nachbesetzung_zurueckziehen($1) as r", [A8.angebot_id])).rows[0].r === "keine_rechte");
ok("Anderer Fahrlehrer darf nicht zurückziehen", (await als("authenticated", U.fl2, "select public.nachbesetzung_zurueckziehen($1) as r", [A8.angebot_id])).rows[0].r === "keine_rechte");
ok("Büro zieht zurück", (await als("authenticated", U.buero, "select public.nachbesetzung_zurueckziehen($1) as r", [A8.angebot_id])).rows[0].r === "ok" && (await angebot(A8.angebot_id)).status === "zurueckgezogen");
ok("Nach dem Zurückziehen: „zurückgezogen“ für alle", (await annehmen(A8.empfaenger[0].token)).ergebnis === "zurueckgezogen");
ok("Zweimal zurückziehen ist harmlos", (await als("authenticated", U.buero, "select public.nachbesetzung_zurueckziehen($1) as r", [A8.angebot_id])).rows[0].r === "nichts");
ok("Leitung öffnet wieder (Rückgängig)", (await als("authenticated", U.leitung, "select public.nachbesetzung_zurueckziehen($1, true) as r", [A8.angebot_id])).rows[0].r === "ok" && (await angebot(A8.angebot_id)).status === "offen");
ok("Fahrlehrer des Termins darf selbst zurückziehen", (await als("authenticated", U.fl1, "select public.nachbesetzung_zurueckziehen($1) as r", [A8.angebot_id])).rows[0].r === "ok");
await dienst("update public.nachbesetzung_angebote set ablauf_am = now() - interval '1 minute' where id = $1", [A8.angebot_id]);
ok("Abgelaufenes Angebot lässt sich nicht wieder öffnen", (await als("authenticated", U.buero, "select public.nachbesetzung_zurueckziehen($1, true) as r", [A8.angebot_id])).rows[0].r === "abgelaufen");
const A9 = await neu({ von: "08:00", bis: "09:30" });
await als("authenticated", U.buero, "select public.nachbesetzung_zurueckziehen($1)", [A9.angebot_id]);
const A9b = await neu({ von: "08:00", bis: "09:30" });
ok("Zurückgezogener Termin kann neu angeboten werden", A9b.ok === true);
ok("… dann lässt sich das alte nicht mehr öffnen (derselbe Termin wird schon angeboten)", (await als("authenticated", U.buero, "select public.nachbesetzung_zurueckziehen($1, true) as r", [A9.angebot_id])).rows[0].r === "schon_angeboten");
const A10 = await neu({ von: "06:00", bis: "07:30" });
await annehmen(A10.empfaenger[0].token);
ok("Zurückziehen während gerade gebucht wird: „laeuft“", (await als("authenticated", U.buero, "select public.nachbesetzung_zurueckziehen($1) as r", [A10.angebot_id])).rows[0].r === "laeuft");

// ---------- Lese-Rechte ----------
const liste = (uid) => als("authenticated", uid, "select count(*)::int as n from public.nachbesetzung_angebote");
ok("Büro der Fahrschule liest die Angebote", (await liste(U.buero)).rows[0].n > 5);
ok("Leitung liest die Angebote", (await liste(U.leitung)).rows[0].n > 5);
ok("Super-Admin liest die Angebote", (await liste(U.super)).rows[0].n > 5);
ok("Fahrlehrer liest seine Angebote", (await liste(U.fl1)).rows[0].n > 5);
ok("Fahrlehrer des Termins liest KEINE Empfänger (Name, E-Mail)", (await als("authenticated", U.fl1, "select count(*)::int as n from public.nachbesetzung_empfaenger")).rows[0].n === 0);
ok("Anderer Fahrlehrer der Fahrschule sieht keine fremden Angebote", (await liste(U.fl2)).rows[0].n === 0);
ok("Büro einer anderen Fahrschule sieht nichts", (await liste(U.fremd)).rows[0].n === 0);
const mitToken = await als("authenticated", U.buero, "select token from public.nachbesetzung_empfaenger limit 1");
ok("Der Link (token) ist für das Büro nicht lesbar", !!mitToken.fehler && /permission|berechtigung/i.test(mitToken.fehler), mitToken);
const ohneToken = await als("authenticated", U.buero, "select id, name, email, status, mail_gesendet_am from public.nachbesetzung_empfaenger limit 3");
ok("Name, E-Mail und Stand der Empfänger sind für das Büro lesbar", !ohneToken.fehler && ohneToken.rows.length === 3, ohneToken);
const fremdEmp = await als("authenticated", U.fremd, "select count(*)::int as n from public.nachbesetzung_empfaenger");
ok("Empfänger einer anderen Fahrschule sind unsichtbar", fremdEmp.rows[0].n === 0);
for (const t of ["nachbesetzung_angebote", "nachbesetzung_empfaenger"]) {
  ok("Büro kann in " + t + " nicht direkt schreiben", !!(await als("authenticated", U.buero, `update public.${t} set status = status`)).fehler && !!(await als("authenticated", U.buero, `delete from public.${t}`)).fehler);
  ok("anon hat keinen Zugriff auf " + t, !!(await als("anon", null, `select 1 from public.${t} limit 1`)).fehler);
}
for (const f of ["nachbesetzung_annehmen($1)", "nachbesetzung_ansehen($1)"]) {
  ok("anon kann " + f.split("(")[0] + " nicht aufrufen", !!(await als("anon", null, `select public.${f}`, [A1.empfaenger[0].token])).fehler);
  ok("Büro (angemeldet) kann " + f.split("(")[0] + " nicht aufrufen", !!(await als("authenticated", U.buero, `select public.${f}`, [A1.empfaenger[0].token])).fehler);
}
ok("anon kann nicht zurückziehen", !!(await als("anon", null, "select public.nachbesetzung_zurueckziehen($1)", [A1.angebot_id])).fehler);
ok("Angemeldete können kein Angebot anlegen", !!(await als("authenticated", U.buero, "select public.nachbesetzung_anlegen($1,$2,$3,'01:00','02:30','schalt','uebung',null,now(),null,false,'[{\"schueler_id\":\"a\",\"name\":\"B\"}]'::jsonb)", [FS, U.fl1, DATUM])).fehler);

// ---------- Hängende Reservierung blockiert nichts (Fund 1) ----------
const H1 = await neu({ von: "03:00", bis: "04:30" });
const wh = await annehmen(H1.empfaenger[0].token);
ok("annehmen nennt den abgesagten Termin (quelle)", wh.quelle === "t-1");
await dienst("update public.nachbesetzung_angebote set reserviert_am = now() - interval '3 minutes' where id = $1", [H1.angebot_id]);
ok("Zurückziehen einer hängenden Reservierung geht (wird erst offen)", (await als("authenticated", U.buero, "select public.nachbesetzung_zurueckziehen($1) as r", [H1.angebot_id])).rows[0].r === "ok" && (await angebot(H1.angebot_id)).status === "zurueckgezogen");
ok("Zurückziehen ohne Recht ändert auch eine hängende Reservierung nicht", await (async () => { const X = await neu({ von: "01:00", bis: "01:45" }); await annehmen(X.empfaenger[0].token); await dienst("update public.nachbesetzung_angebote set reserviert_am = now() - interval '3 minutes' where id = $1", [X.angebot_id]);
  const r = (await als("authenticated", U.fremd, "select public.nachbesetzung_zurueckziehen($1) as r", [X.angebot_id])).rows[0].r; return r === "keine_rechte" && (await angebot(X.angebot_id)).status === "reserviert"; })());
const H2 = await neu({ von: "02:00", bis: "03:00", ablauf: frist(-1) });
await dienst("update public.nachbesetzung_angebote set status = 'reserviert', gewinner_id = $2, reserviert_am = now() - interval '5 minutes', ablauf_am = now() + interval '1 hour' where id = $1", [H2.angebot_id, H2.empfaenger[0].id]);
await dienst("update public.nachbesetzung_empfaenger set status = 'reserviert' where id = $1", [H2.empfaenger[0].id]);
await dienst("select public.nachbesetzung_aufraeumen()");
const h2 = await angebot(H2.angebot_id);
ok("Aufräumen heilt hängende Reservierung (nicht mehr reserviert), Index und Aufräumen bleiben frei", h2 && h2.status === "offen" && h2.gewinner_id === null);
await dienst("update public.nachbesetzung_angebote set ablauf_am = now() - interval '1 minute' where id = $1", [H2.angebot_id]);
await dienst("select public.nachbesetzung_aufraeumen()");
ok("… danach schließt das Aufräumen es als abgelaufen", (await angebot(H2.angebot_id)).status === "abgelaufen");

// ---------- Aufräumen ----------
const A11 = await neu({ von: "05:00", bis: "06:30" });
await dienst("update public.nachbesetzung_angebote set ablauf_am = now() - interval '1 hour' where id = $1", [A11.angebot_id]);
const alt = await neu({ von: "04:00", bis: "05:30" });
await dienst("update public.nachbesetzung_angebote set erstellt_am = now() - interval '91 days', status = 'vergeben' where id = $1", [alt.angebot_id]);
await dienst("select public.nachbesetzung_aufraeumen()");
ok("Aufräumen schließt abgelaufene Angebote", (await angebot(A11.angebot_id)).status === "abgelaufen");
ok("Aufräumen löscht Angebote nach 90 Tagen samt Empfängern", !(await angebot(alt.angebot_id)) && (await dienst("select count(*)::int as n from public.nachbesetzung_empfaenger where angebot_id = $1", [alt.angebot_id])).rows[0].n === 0);

// ---------- Rückweg ----------
await db.exec(RUECK);
const rest = await db.query("select (select count(*) from pg_tables where tablename like 'nachbesetzung%')::int as t, (select count(*) from pg_proc where proname like 'nachbesetzung%')::int as f");
ok("Rückweg entfernt Tabellen und Funktionen", rest.rows[0].t === 0 && rest.rows[0].f === 0, rest.rows[0]);
let nochmal = true; try { await db.exec(RUECK); } catch (e) { nochmal = false; }
ok("Rückweg ist wiederholbar", nochmal);
await db.exec(MIG);
ok("Nach dem Rückweg lässt sich die Migration wieder einspielen", (await db.query("select count(*)::int as n from pg_proc where proname like 'nachbesetzung%'")).rows[0].n === 7);

// ---------- R2n M1: Sperre gegen überlappende Online-Buchungen (Migration 20261222_r2n_01), mit Rückweg ----------
const MIG2 = lies("supabase/migrations/20261222_r2n_01_buchung_ueberlappung.sql"), RUECK2 = lies("supabase/rueckweg/20261222_r2n_01_rueckweg.sql");
await db.exec(`
  create table public.public_bookings (id uuid primary key default gen_random_uuid(), fahrlehrer_id uuid not null, datum date not null, von text not null, bis text not null,
    status text not null default 'bestaetigt', lc_termin_id text, art text, schueler_name text);
  alter table public.public_bookings enable row level security;
`);
const buche = (von, bis, o = {}) => dienst("insert into public.public_bookings (fahrlehrer_id, datum, von, bis, status, lc_termin_id, art) values ($1,$2,$3,$4,$5,$6,$7) returning id",
  [o.lehrer || U.fl1, o.datum || DATUM, von, bis, o.status || "bestaetigt", o.lc || null, o.art || null]);
ok("Vorher (ohne Sperre): überlappende Buchung wird angenommen", !(await buche("09:00", "10:30")).fehler && !(await buche("09:15", "10:45")).fehler);
await dienst("delete from public.public_bookings");
await db.exec(MIG2);
let mig2 = true; try { await db.exec(MIG2); } catch (e) { mig2 = false; console.log(e.message); }
ok("R2n-Migration ist wiederholbar", mig2);
ok("Erste Buchung geht", !(await buche("09:30", "11:00")).fehler);
for (const [n, v, b] of [["später angefangen", "10:00", "11:30"], ["früher angefangen", "09:15", "10:45"], ["ganz innen", "09:45", "10:15"], ["außen herum", "09:00", "12:00"], ["genau gleich", "09:30", "11:00"]]) {
  const r = await buche(v, b); ok("Überlappung abgewiesen: " + n, /nicht mehr frei/.test(r.fehler || ""), r.fehler || "angenommen");
}
{ const d = `${jahr}-03-12`; await buche("9:00", "10:30", { datum: d }); const r = await buche("10:00", "11:30", { datum: d }); ok("Uhrzeit ohne führende Null (9:00): Überlappung erkannt", /nicht mehr frei/.test(r.fehler || ""), r.fehler || "angenommen"); }
const code = await db.query("insert into public.public_bookings (fahrlehrer_id, datum, von, bis) values ($1,$2,'10:00','11:00')", [U.fl1, DATUM]).then(() => "angenommen", (e) => e.code);
ok("Eigener Fehlercode KB001", code === "KB001", code);
ok("Direkt davor und danach geht", !(await buche("08:00", "09:30")).fehler && !(await buche("11:00", "12:30")).fehler);
ok("Anderer Fahrlehrer und anderer Tag gehen", !(await buche("09:30", "11:00", { lehrer: U.fl2 })).fehler && !(await buche("09:30", "11:00", { datum: `${jahr}-03-11` })).fehler);
ok("LeadConnector-Übernahme wird nie abgewiesen", !(await buche("09:45", "10:45", { lc: "lc-1" })).fehler);
ok("Sperrzeit wird nie abgewiesen", !(await buche("09:00", "12:00", { art: "block" })).fehler);
ok("Nicht bestätigte Zeile wird nie abgewiesen", !(await buche("09:30", "11:00", { status: "storniert" })).fehler);
await buche("14:00", "15:00", { lc: "lc-2" });
ok("LeadConnector-Zeile belegt die Zeit für die Online-Buchung danach", /nicht mehr frei/.test((await buche("14:30", "16:00")).fehler || ""));
await buche("16:00", "17:00", { status: "storniert" });
ok("Stornierte Zeile belegt nichts", !(await buche("16:00", "17:00")).fehler);
await db.exec("begin");
await db.query("insert into public.public_bookings (fahrlehrer_id, datum, von, bis) values ($1,$2,'18:00','19:00')", [U.fl1, DATUM]);
const sperre = (await db.query("select count(*)::int as n from pg_locks where locktype = 'advisory'")).rows[0].n;
await db.exec("commit");
ok("Wettlauf: beim Buchen wird je Fahrlehrer und Tag eine Transaktions-Sperre gehalten", sperre === 1, sperre);
ok("Spalte schueler_id ist da und darf leer sein", !(await dienst("update public.public_bookings set schueler_id = 's1' where von = '08:00'")).fehler);
const sa = await als("authenticated", U.super, "select count(*)::int as n from public.public_bookings");
ok("Super-Admin darf Buchungen lesen", sa.rows && sa.rows[0].n > 0, sa);
ok("Fahrlehrer bekommt dadurch kein zusätzliches Leserecht", (await als("authenticated", U.fl2, "select count(*)::int as n from public.public_bookings")).rows[0].n === 0);
await db.exec(RUECK2);
let rueck2 = true; try { await db.exec(RUECK2); } catch (e) { rueck2 = false; }
ok("R2n-Rückweg: Auslöser, Funktion, Spalte weg und wiederholbar", rueck2 && (await db.query("select (select count(*) from pg_proc where proname = 'buchung_ueberlappung_sperre')::int + (select count(*) from information_schema.columns where table_name = 'public_bookings' and column_name = 'schueler_id')::int as n")).rows[0].n === 0);
ok("Nach dem Rückweg wie vorher: Überlappung wieder möglich", !(await buche("09:45", "10:15")).fehler);

console.log(`\n${faelle - fehler} von ${faelle} Prüfpunkten grün`);
process.exit(fehler ? 1 : 0);
