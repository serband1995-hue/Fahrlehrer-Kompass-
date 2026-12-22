// R3 T2: Migration 20261222_r3_t2_01_aufgaben.sql in echtem Postgres (PGlite): Rechte je Rolle, Auslöser, Papierkorb, Rückweg.
// Aufruf:  NODE_PATH=<ordner mit @electric-sql/pglite> node scripts/aufgaben-sql-test.mjs
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
const require = createRequire(import.meta.url);
const { PGlite } = require("@electric-sql/pglite");
const lies = (p) => readFile(new URL("../" + p, import.meta.url), "utf8");
const db = new PGlite();
let fehler = 0;
const ok = (b, t) => { if (b) console.log("ok ", t); else { fehler++; console.log("FEHLER:", t); } };

const FS = "00000000-0000-0000-0000-00000000000a", FS2 = "00000000-0000-0000-0000-00000000000b";
const BU = "00000000-0000-0000-0000-0000000000b1", FL = "00000000-0000-0000-0000-0000000000f1", FL2 = "00000000-0000-0000-0000-0000000000f2", FREMD = "00000000-0000-0000-0000-0000000000f9";
const P = "00000000-0000-0000-0000-0000000000c1";
await db.exec(`
create role anon; create role authenticated; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create table profiles (id uuid primary key, fahrschule_id uuid, rolle text, name text, aktiv boolean default true);
create table buero_personen (id uuid primary key, name text, aktiv boolean default true);
create table buero_sitzungen (id uuid primary key default gen_random_uuid(), person_id uuid, user_id uuid, token_hash text, laeuft_ab timestamptz, nur_pin_aendern boolean default false);
create schema extensions; -- Ersatz für pgcrypto digest() (nur sha256 wird gebraucht)
create function extensions.digest(t text, art text) returns bytea language sql immutable as $$ select sha256(convert_to(t, 'UTF8')) $$;
grant usage on schema extensions to authenticated;
create function my_fahrschule_id() returns uuid language sql stable security definer as $$ select fahrschule_id from profiles where id = auth.uid() $$;
create function is_buero(u uuid) returns boolean language sql stable security definer as $$ select exists(select 1 from profiles where id=u and rolle='buero') $$;
create function is_fahrschule_admin(u uuid) returns boolean language sql stable security definer as $$ select exists(select 1 from profiles where id=u and rolle='fahrschule_admin') $$;
create function is_super_admin(u uuid) returns boolean language sql stable security definer as $$ select exists(select 1 from profiles where id=u and rolle='super_admin') $$;
-- ab hier 1:1 wie live (oectrvkjunntzsggyhxv, gelesen 22.12.2026)
CREATE OR REPLACE FUNCTION public.buero_sitzung_zeile(p_auch_pin_aendern boolean DEFAULT false)
 RETURNS buero_sitzungen
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  select s.* from public.buero_sitzungen s join public.buero_personen p on p.id = s.person_id
  where s.token_hash = encode(digest(coalesce((nullif(current_setting('request.headers', true), '')::json)->>'x-buero-sitzung', ''), 'sha256'), 'hex')
    and s.user_id = auth.uid() and s.laeuft_ab > now() and p.aktiv
    and (p_auch_pin_aendern or not s.nur_pin_aendern)
  limit 1
$function$;
revoke all on function public.buero_sitzung_zeile(boolean) from public;
CREATE OR REPLACE FUNCTION public.buero_bearbeiter()
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare n text; r text;
begin
  select p.name into n from public.buero_personen p where p.id = (public.buero_sitzung_zeile()).person_id;
  if n is not null then return left(n, 40); end if;
  select pr.rolle, pr.name into r, n from public.profiles pr where pr.id = auth.uid();
  if r is null or r = 'buero' then return null; end if;
  return left(n, 40);
end $function$;
create table schueler_aufgaben (id uuid primary key default gen_random_uuid(), fahrschule_id uuid not null, schueler_id text, text text not null, heute boolean not null default false,
  faellig_am date, erstellt_von uuid, bearbeiter text, erstellt_am timestamptz not null default now(), erledigt_am timestamptz, erledigt_von uuid, erledigt_bearbeiter text,
  fuer_person_id uuid, von_person_id uuid, dringend boolean not null default false, gelesen_am timestamptz);
CREATE OR REPLACE FUNCTION public.notizen_bearbeiter()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if tg_op = 'INSERT' then
    new.bearbeiter := public.buero_bearbeiter();
    new.erledigt_bearbeiter := case when new.erledigt_am is not null then public.buero_bearbeiter() end;
  else
    new.bearbeiter := old.bearbeiter;
    -- Text und Zeitpunkt bleiben, wie sie geschrieben wurden (sonst stünde ein fremder Text unter dem alten Namen)
    new.text := old.text;
    new.erstellt_am := old.erstellt_am;
    if new.erledigt_am is not null and old.erledigt_am is null then
      new.erledigt_bearbeiter := public.buero_bearbeiter();
    else
      new.erledigt_bearbeiter := case when new.erledigt_am is null then null else old.erledigt_bearbeiter end;
    end if;
  end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.aufgaben_von_person()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
begin
  if tg_op = 'INSERT' then
    new.von_person_id := (public.buero_sitzung_zeile()).person_id;
  else
    new.von_person_id := old.von_person_id;
    -- „gelesen“ setzt nur die Person, an die die Aufgabe geht
    if new.gelesen_am is distinct from old.gelesen_am
       and (old.fuer_person_id is null or (public.buero_sitzung_zeile()).person_id is distinct from old.fuer_person_id) then
      new.gelesen_am := old.gelesen_am;
    end if;
  end if;
  return new;
end $function$;
create trigger trg_aufgaben_bearbeiter before insert or update on schueler_aufgaben for each row execute function notizen_bearbeiter();
create trigger trg_aufgaben_von_person before insert or update on schueler_aufgaben for each row execute function aufgaben_von_person();
alter table schueler_aufgaben enable row level security;
create policy "Aufgaben Buero und Leitung" on schueler_aufgaben for all using ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and fahrschule_id = my_fahrschule_id())
  with check ((is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())) and fahrschule_id = my_fahrschule_id());
grant usage on schema public, auth to authenticated;
grant select, insert, update, delete on schueler_aufgaben to authenticated;
grant select on profiles to authenticated;
insert into profiles values ('${BU}','${FS}','buero','Büro Muster',true),('${FL}','${FS}','fahrlehrer','Lehrer Muster',true),('${FL2}','${FS}','fahrlehrer','Andere Muster',true),('${FREMD}','${FS2}','fahrlehrer','Fremd Muster',true);
insert into buero_personen values ('${P}','Paula Muster');
insert into buero_sitzungen (person_id, user_id, token_hash, laeuft_ab) values ('${P}','${BU}', encode(sha256(convert_to('sitzung-muster','UTF8')),'hex'), now() + interval '1 day');
`);
// Gegenprobe mit dem Live-Stand: der alte Auslöser verwirft eine Textänderung
const alt = await als(BU, "insert into schueler_aufgaben (fahrschule_id,text) values ($1,'alt') returning id", [FS]);
ok((await als(BU, "update schueler_aufgaben set text='neu' where id=$1 returning text", [alt[0].id]))[0].text === "alt", "Live-Stand vorher: Textänderung geht verloren");
await db.query("delete from schueler_aufgaben");
const sql = await lies("supabase/migrations/20261222_r3_t2_01_aufgaben.sql");
await db.exec(sql);
await db.exec(sql); ok(true, "Migration läuft zweimal (idempotent)");

async function als(uid, q, args) {
  // nur das Büro hat eine PIN-Sitzung (Kopfzeile x-buero-sitzung)
  const kopf = uid === BU ? '{"x-buero-sitzung":"sitzung-muster"}' : "";
  await db.exec(`reset role; select set_config('t.uid','${uid}',false); select set_config('request.headers','${kopf}',false); set role authenticated;`);
  try { return (await db.query(q, args)).rows; } catch (e) { return { fehler: e.message }; } finally { await db.exec("reset role"); }
}
const eins = (await als(BU, "insert into schueler_aufgaben (fahrschule_id,text,fuer_profil_id,notiz,faellig_am,faellig_um) values ($1,'Titel',$2,'Notiz','2026-12-24','09:30') returning *", [FS, FL]));
ok(Array.isArray(eins) && eins[0].bearbeiter === "Paula Muster" && eins[0].von_person_id === P, "Büro legt Aufgabe für Fahrlehrer an (Name und Person aus der PIN-Sitzung)");
const id = eins[0].id;
await als(BU, "insert into schueler_aufgaben (fahrschule_id,text,fuer_person_id) values ($1,'nur Büro',$2)", [FS, P]);
const neuerText = (await als(BU, "update schueler_aufgaben set text='Neuer Titel' where id=$1 returning *", [id]))[0];
ok(neuerText.text === "Neuer Titel" && neuerText.bearbeiter === "Paula Muster" && neuerText.von_person_id === P, "Büro ändert den Text: gespeichert, Verfasser bleibt");
ok(/nicht zur Fahrschule/.test((await als(BU, "insert into schueler_aufgaben (fahrschule_id,text,fuer_profil_id) values ($1,'x',$2)", [FS, FREMD])).fehler || ""), "fremder Fahrlehrer wird abgelehnt");
ok(/aufgaben_eine_zustaendige/.test((await als(BU, "update schueler_aufgaben set fuer_person_id=$2 where id=$1", [id, P])).fehler || ""), "nicht Büro-Person und Fahrlehrer zugleich");

const sieht = await als(FL, "select text from schueler_aufgaben");
ok(sieht.length === 1 && sieht[0].text === "Neuer Titel", "Fahrlehrer sieht nur die eigene Aufgabe");
ok((await als(FL2, "select * from schueler_aufgaben")).length === 0, "anderer Fahrlehrer sieht nichts");
ok((await als(FREMD, "select * from schueler_aufgaben")).length === 0, "Fahrlehrer anderer Fahrschule sieht nichts");
const ab = await als(FL, "update schueler_aufgaben set erledigt_am='2000-01-01', text='gehackt', fuer_profil_id=$2, geloescht_am=now() where id=$1 returning *", [id, FL2]);
ok(ab.length === 1 && ab[0].text === "Neuer Titel" && ab[0].fuer_profil_id === FL && !ab[0].geloescht_am, "Fahrlehrer kann Titel, Person und Papierkorb nicht ändern");
ok(ab[0].erledigt_am && new Date(ab[0].erledigt_am).getFullYear() > 2020 && ab[0].erledigt_von === FL && ab[0].erledigt_bearbeiter === "Lehrer Muster", "Abhaken: Zeit und Name kommen vom Server");
ok(ab[0].von_person_id === P && ab[0].bearbeiter === "Paula Muster", "Abhaken: Auftraggeber bleibt");
const auf = await als(FL, "update schueler_aufgaben set erledigt_am=null where id=$1 returning *", [id]);
ok(auf.length === 1 && !auf[0].erledigt_am && !auf[0].erledigt_von && !auf[0].erledigt_bearbeiter, "Fahrlehrer kann wieder öffnen");
ok((await als(FL2, "update schueler_aufgaben set erledigt_am=now() where id=$1 returning id", [id])).length === 0, "fremde Aufgabe nicht abhakbar");
ok((await als(FL, "delete from schueler_aufgaben where id=$1 returning id", [id])).length === 0, "Fahrlehrer kann nicht löschen");
ok(!!(await als(FL, "insert into schueler_aufgaben (fahrschule_id,text,fuer_profil_id) values ($1,'x',$2)", [FS, FL])).fehler, "Fahrlehrer kann nichts anlegen");
ok(!!(await als(FL, "select aufgaben_papierkorb_leeren()")).fehler, "Papierkorb leeren ist für Nutzer gesperrt");

const weg = await als(BU, "update schueler_aufgaben set geloescht_am='2000-01-01' where id=$1 returning *", [id]);
ok(new Date(weg[0].geloescht_am).getFullYear() > 2020 && weg[0].geloescht_von === BU, "Papierkorb: Zeit und Wer vom Server");
ok((await als(FL, "select * from schueler_aufgaben")).length === 0, "Fahrlehrer sieht Gelöschtes nicht");
ok((await db.query("select aufgaben_papierkorb_leeren() n")).rows[0].n === 0, "frisch Gelöschtes bleibt");
await db.exec("alter table schueler_aufgaben disable trigger user");
await db.query("update schueler_aufgaben set geloescht_am = now() - interval '8 days' where id=$1", [id]);
await db.exec("alter table schueler_aufgaben enable trigger user");
ok((await db.query("select aufgaben_papierkorb_leeren() n")).rows[0].n === 1, "nach 7 Tagen endgültig weg");

await db.exec(await lies("supabase/rueckweg/20261222_r3_t2_01_rueckweg.sql"));
ok((await db.query("select count(*)::int n from pg_policies where tablename='schueler_aufgaben'")).rows[0].n === 1, "Rückweg: nur die alte Regel bleibt");
ok((await als(FL, "select * from schueler_aufgaben")).length === 0, "Rückweg: Fahrlehrer sieht nichts mehr");
console.log(fehler ? `${fehler} Fehler` : "Alles in Ordnung");
process.exit(fehler ? 1 : 0);
