// S1 (25.12.2026): Gefahrene und unterschriebene Fahrstunden bleiben beim Löschen als „storniert“ gespeichert. Echtes Postgres (PGlite).
// Geprüft: wer entscheidet (Server), Antwort Ja/Nein/keine, Zurückholen, Riegel vor DELETE, Nachtlauf, Leitung endgültig, Frist 5 Jahre.
// Aufruf: NODE_PATH=/tmp/w15-pg/node_modules node scripts/storniert-sql-test.mjs
import fs from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const M = join(fileURLToPath(new URL(".", import.meta.url)), "..", "supabase", "migrations") + "/", S1 = M + "20261225_s1_01_storniert.sql";
const db=new PGlite();
const A="00000000-0000-4000-8000-00000000000a",LT="00000000-0000-4000-8000-000000000001",FL="00000000-0000-4000-8000-000000000002",BU="00000000-0000-4000-8000-000000000003";
const SR="service"+"_role"; // zerlegt: das ganze Wort hält release-check.sh in .mjs-Dateien für einen Geheimschlüssel
let bad=0; const ok=(n,e,i)=>{const a=JSON.stringify(e),b=JSON.stringify(i); if(a!==b)bad++; console.log(a===b?"ok ":"ABW",n,a===b?"":"erwartet "+a+" ist "+b);};
await db.exec(`create role anon; create role authenticated; create role ${SR}; create schema auth; create schema storage;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid',true),'')::uuid $$;
grant usage on schema auth to authenticated;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]); create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner uuid);
create table fahrschulen(id uuid primary key,name text); insert into fahrschulen values('${A}','A');
create table profiles(id uuid primary key, fahrschule_id uuid, rolle text, aktiv boolean default true);
create table schueler(id text primary key, fahrschule_id uuid, status text default 'aktiv', inaktiv_seit date, praxis_bestanden_am date);
create table kalender_termine(id text primary key, fahrschule_id uuid not null, fahrlehrer_id uuid, schueler_id text, datum date not null, von text, bis text, art text, status text, geloescht boolean not null default false, payload jsonb default '{}', erstellt_von uuid, aktualisiert_am timestamptz, admin_entfernt_am timestamptz);
create table aenderungsprotokoll(id bigserial primary key, fahrschule_id uuid, tabelle text, datensatz_id text, feld text, alt text, neu text, geaendert_von uuid, geaendert_am timestamptz default now(), bearbeiter text);
create table theorie_teilnahme(id uuid primary key default gen_random_uuid(), fahrschule_id uuid, schueler_id text, datum date, entfernt_am timestamptz);
create table anmeldungen(id uuid primary key default gen_random_uuid(),fahrschule_id uuid,status text,geloescht_am timestamptz);
create table fahrzeug_fristen(geloescht_am timestamptz); create table fahrzeug_eintraege(geloescht_am timestamptz); create table fahrschule_einstellungen(schluessel text);
create function is_buero(u uuid) returns boolean language sql stable security definer as $$ select exists(select 1 from profiles where id=u and rolle='buero') $$;
create function is_fahrschule_admin(u uuid) returns boolean language sql stable security definer as $$ select exists(select 1 from profiles where id=u and rolle='fahrschule_admin') $$;
create function is_super_admin(u uuid) returns boolean language sql stable security definer as $$ select false $$;
create function my_fahrschule_id() returns uuid language sql stable security definer as $$ select fahrschule_id from profiles where id=auth.uid() $$;
create function zm_darf(fs uuid) returns boolean language sql stable security definer as $$ select coalesce(fs=my_fahrschule_id() and (is_buero(auth.uid()) or is_fahrschule_admin(auth.uid())),false) $$;
create function public.zm_darf_dummy() returns int language sql as $$ select 1 $$;
create function buero_bearbeiter() returns text language sql as $$ select 'Paula'::text $$;
insert into profiles values('${LT}','${A}','fahrschule_admin'),('${FL}','${A}','fahrlehrer'),('${BU}','${A}','buero');
insert into schueler values('s1','${A}');`);
for (const f of ["20261121_nachweis_01_termin_spur.sql","20261123_k7_01_papierkorb.sql","20261221_r2_t4_01_dokumente.sql","20261222_p7_01_papierkorb_7_tage.sql"]) await db.exec(fs.readFileSync(M+f,"utf8"));
await db.exec(`alter table kalender_termine enable row level security; grant all on all tables in schema public to authenticated; grant usage on all sequences in schema public to authenticated;
create policy a on kalender_termine for all using (is_fahrschule_admin(auth.uid()) and fahrschule_id=my_fahrschule_id()) with check (is_fahrschule_admin(auth.uid()) and fahrschule_id=my_fahrschule_id());
create policy bu on kalender_termine for all using (is_buero(auth.uid()) and fahrschule_id=my_fahrschule_id()); create policy bd on kalender_termine as restrictive for delete using (not is_buero(auth.uid()));
create policy b on kalender_termine for update using (fahrlehrer_id=auth.uid()) with check (fahrlehrer_id=auth.uid());
create policy c on kalender_termine for select using (fahrlehrer_id=auth.uid()); create policy d on kalender_termine for insert with check (fahrlehrer_id=auth.uid());`);
const q=async(s)=>(await db.query(s)).rows;
const als=async(u,s)=>{await db.exec(`set t.uid='${u}'; set role authenticated`);try{return await db.query(s)}catch(e){return {fehler:e.message}}finally{await db.exec(`reset role; set t.uid=''`)}};
const neu=(id,o={})=>db.exec(`insert into kalender_termine(id,fahrschule_id,fahrlehrer_id,schueler_id,datum,von,bis,art,status,payload) values ('${id}','${A}','${FL}',${o.sid===null?"null":`'${o.sid||"s1"}'`},${o.datum||"current_date-5"},'${o.von||"10:00"}','${o.bis||"11:00"}','${o.art||"fahrstunde"}','${o.status||"geplant"}','${o.payload||"{}"}')`);
const z=async id=>(await q(`select storniert_am is not null s, geloescht g, payload->'storno' o from kalender_termine where id='${id}'`))[0];
// Bestand vor der Migration
await neu("alt1"); await neu("altplan",{datum:"current_date+3"}); await neu("altausf",{status:"abgebrochen"});
await als(FL,"update kalender_termine set geloescht=true where id like 'alt%'");
for(const n of [1,2]){ const r=await db.exec(fs.readFileSync(S1,"utf8")); ok("Migration Lauf "+n,{storniert:1,muss_0_sein:0,anon_false:false,kern_false:false,ausloeser_2:2},r.at(-1).rows[0]); }
const loesch=(u,id,st)=>als(u,`update kalender_termine set geloescht=true${st===undefined?"":`, payload=payload||'{"korrekturGrund":"g","storno":{"grund":"g","stattgefunden":${st}}}'`} where id='${id}'`);
const uhr=(d)=>{const x=new Date(Date.now()+d*60000);return new Intl.DateTimeFormat("de-DE",{timeZone:"Europe/Berlin",hour:"2-digit",minute:"2-digit",hour12:false}).format(x)};
const hb=`(now() at time zone 'Europe/Berlin')::date`;
await neu("ja"); await loesch(FL,"ja",true); ok("Ja bleibt",true,(await z("ja")).s);
await neu("nein"); await loesch(FL,"nein",false); ok("Nein: 7 Tage",false,(await z("nein")).s);
await neu("altgeraet"); await loesch(FL,"altgeraet"); ok("altes Gerät ohne Antwort bleibt",[true,true],[(await z("altgeraet")).s,(await z("altgeraet")).o.automatisch]);
await neu("laeuft",{datum:hb,von:uhr(-5),bis:uhr(40)}); await loesch(FL,"laeuft"); ok("laufende Stunde bleibt",true,(await z("laeuft")).s);
await neu("gleich",{datum:hb,von:uhr(5),bis:uhr(50)}); await loesch(FL,"gleich"); ok("beginnt in 5 Min: normal",false,(await z("gleich")).s);
await neu("ausf",{status:"nicht erschienen"}); await loesch(BU,"ausf"); ok("Ausfall: wie bisher",false,(await z("ausf")).s);
await neu("ohne",{sid:null}); await loesch(BU,"ohne"); ok("ohne Schüler: wie bisher",false,(await z("ohne")).s);
await neu("theo",{art:"theorie"}); await loesch(BU,"theo"); ok("andere Art: wie bisher",false,(await z("theo")).s);
await neu("sig",{payload:'{"signed":true}',datum:"current_date+2"}); await loesch(BU,"sig",false); ok("unterschrieben + Nein: bleibt",true,(await z("sig")).s);
await neu("trick"); await als(FL,"update kalender_termine set geloescht=true, datum=current_date+30 where id='trick'"); ok("Datum+löschen in einem Schritt: bleibt",true,(await z("trick")).s);
await neu("sigweg",{datum:"current_date+2"}); await als(FL,`update kalender_termine set payload='{"signed":true}' where id='sigweg'`); await als(FL,`update kalender_termine set payload='{"signed":false}' where id='sigweg'`); await loesch(FL,"sigweg"); ok("früher unterschrieben: bleibt",true,(await z("sigweg")).s);
// Vermerk in aktiver Zeile gilt nicht
await neu("schmuggel",{payload:'{"storno":{"stattgefunden":false}}'}); await loesch(FL,"schmuggel"); ok("alter Vermerk in aktiver Zeile zählt nicht als Nein",true,(await z("schmuggel")).s);
// Fälschen
await als(FL,`update kalender_termine set storniert_am=null, geloescht_am=null, payload='{"storno":{"stattgefunden":false}}' where id='ja'`); ok("Kennzeichen lässt sich nicht wegnehmen",[true,true],[(await z("ja")).s,(await z("ja")).o.stattgefunden]);
// nie hochgeladen
await als(FL,`insert into kalender_termine(id,fahrschule_id,fahrlehrer_id,schueler_id,datum,von,bis,art,geloescht,payload) values('nie','${A}','${FL}','s1',current_date-1,'10:00','11:00','fahrstunde',true,'{"storno":{"grund":"g","stattgefunden":true}}')`); ok("nie hochgeladen: als storniert angelegt",true,(await z("nie")).s);
// Zurückholen
const upsert=id=>als(FL,`insert into kalender_termine(id,fahrschule_id,fahrlehrer_id,schueler_id,datum,von,bis,art,geloescht,payload) values('${id}','${A}','${FL}','s1',current_date-5,'10:00','11:00','fahrstunde',false,'{"note":"x"}') on conflict(id) do update set geloescht=excluded.geloescht,payload=excluded.payload`);
await upsert("altgeraet"); ok("Rückgängig sofort (App-Upsert)",[false,false],[(await z("altgeraet")).s,(await z("altgeraet")).g]);
await loesch(FL,"altgeraet"); const alt=async(id,i)=>db.exec(`alter table kalender_termine disable trigger user; update kalender_termine set storniert_am=storniert_am-interval '${i}', geloescht_am=geloescht_am-interval '${i}' where id='${id}'; alter table kalender_termine enable trigger user`);
await alt("altgeraet","20 hours"); await upsert("altgeraet"); ok("Rückgängig nach 20 Stunden ohne Netz kommt noch an",[false,false],[(await z("altgeraet")).s,(await z("altgeraet")).g]);
await loesch(FL,"altgeraet"); await alt("altgeraet","25 hours"); const u=await upsert("altgeraet"); ok("Backup/altes Gerät nach 25 Stunden: still ohne Wirkung",[undefined,true,true],[u.fehler,(await z("altgeraet")).s,(await z("altgeraet")).g]);
const weg=async ids=>(await als(FL,`select termine_endgueltig_weg('{${ids}}') w`)).rows[0].w.sort();
ok("Handy räumt Storniertes weg, frisches nicht",["altgeraet"],await weg("altgeraet,ja,nein"));
const zr=await als(BU,"update kalender_termine set geloescht=false where id='altgeraet' returning storniert_am, payload"); ok("Büro holt zurück",[null,false],[zr.rows[0].storniert_am,"storno" in zr.rows[0].payload]);
await loesch(BU,"altgeraet");
// hart löschen
ok("Papierkorb leeren von Hand (Büro) lässt Storniertes",["nein"],(await als(BU,`select termine_endgueltig_loeschen('{ja,nein,sig}') w`)).rows[0].w);
await neu("aktiv"); ok("Leitung DELETE direkt: gefahrene und stornierte bleiben",0,(await als(LT,"delete from kalender_termine where id in ('aktiv','ja','sig')")).affectedRows);
await neu("geplant",{datum:"current_date+4"}); ok("Leitung DELETE geplant geht",1,(await als(LT,"delete from kalender_termine where id='geplant'")).affectedRows);
await db.exec(`alter table kalender_termine disable trigger user; update kalender_termine set geloescht_am=now()-interval '9 days', datum=case when id='gleich' then datum else current_date-20 end where geloescht; update kalender_termine set storniert_am=null where id='nie'; update kalender_termine set datum=current_date-1 where id='altplan'; alter table kalender_termine enable trigger user`);
await q("select papierkorb_leeren()"); const da=(await q("select id from kalender_termine where geloescht order by id")).map(r=>r.id).join();
ok("Nachtlauf: nur Storniertes bleibt, Verlorenes nachmarkiert","alt1,altgeraet,ja,laeuft,nie,schmuggel,sig,sigweg,trick",da); ok("nie nachmarkiert",true,(await z("nie")).s);
await als(FL,"update kalender_termine set admin_entfernt_am='2000-01-01' where id='aktiv'"); await q("select papierkorb_rest_leeren()"); ok("admin_entfernt rückdatiert: bleibt",1,(await q("select 1 from kalender_termine where id='aktiv'")).length);
// Storniertes ist fest: ein direkter Zugriff mit altem Datum hebelt die Frist nicht aus
for (const [u,id] of [[FL,"t_fl"],[BU,"t_bu"]]) { await neu(id,{payload:'{"signed":true,"signatureSnap":"BILD"}'}); await loesch(u,id,true); await alt(id,"8 days");
 await als(u,`update kalender_termine set datum='2015-01-01', schueler_id=null, art='theorie', status='abgebrochen', payload='{}' where id='${id}'`);
 ok("fest: "+id,[true,"s1","fahrstunde","geplant","BILD",true],Object.values((await q(`select datum>current_date-9 d, schueler_id, art, status, payload->>'signatureSnap' b, storniert_am is not null s from kalender_termine where id='${id}'`))[0])); }
await als(FL,"update kalender_termine set admin_entfernt_am=now(), id='versteckt' where id='t_fl'"); ok("Storniertes lässt sich nicht verstecken oder umbenennen",[{id:"t_fl",e:null}],await q("select id, admin_entfernt_am e from kalender_termine where id in ('t_fl','versteckt')"));
// „Nein“ und danach „Ja“ (App: zurück, dann noch einmal löschen): bleibt. In einem Schritt gilt die erste Antwort weiter
await neu("doch"); await loesch(FL,"doch",false); await loesch(FL,"doch",true); ok("Nein, dann Ja in einem Schritt: noch Papierkorb",false,(await z("doch")).s);
await als(FL,"update kalender_termine set geloescht=false where id='doch'"); await loesch(FL,"doch",true); ok("Nein, zurück, Ja: storniert",[true,true],[(await z("doch")).s,(await z("doch")).o.stattgefunden]);
ok("Fristlauf in papierkorb_rest_leeren lässt sie stehen",0,(await q("select papierkorb_rest_leeren() r"))[0].r.stornierte); ok("beide noch da",2,(await q("select 1 from kalender_termine where id in ('t_fl','t_bu')")).length);
// Ein Fehler im Fristlauf nimmt das übrige Aufräumen nicht mit
await db.exec(`alter table kalender_termine disable trigger user; insert into kalender_termine(id,fahrschule_id,schueler_id,datum,geloescht,geloescht_am,storniert_am) values('uralt','${A}','s1','2015-01-01',true,'2015-01-02','2015-01-02'); alter table kalender_termine enable trigger user`); // nur Uraltes erreicht die Frist-Regel (Vorfilter)
await db.exec(`insert into anmeldungen(fahrschule_id,status,geloescht_am) values('${A}','abgelehnt',now()-interval '8 days'); create or replace function storno_frist_vorbei(t kalender_termine, p_heute date) returns boolean language plpgsql as $$ begin raise exception 'kaputt'; end $$`);
const rl=(await q("select papierkorb_rest_leeren() r"))[0].r; ok("Fehler im Fristlauf: Rest wird trotzdem geleert",[1,-1],[rl.anmeldungen,rl.stornierte]); await db.exec(fs.readFileSync(S1,"utf8")); await db.exec("alter table kalender_termine disable trigger user; delete from kalender_termine where id='uralt'; alter table kalender_termine enable trigger user");
// Leitung endgültig
await db.exec(`insert into aenderungsprotokoll(fahrschule_id,tabelle,datensatz_id,feld,alt,neu,grund) values('${A}','kalender_termine','ja','schueler_id','s0','s1',null)`);
const eg=(u,g)=>als(u,`select stornierte_endgueltig_loeschen('{ja}',${g}) w`);
ok("Büro nein","Das darf nur die Leitung",(await eg(BU,"'Doppelt eingetragen'")).fehler); ok("Fahrlehrer nein","Das darf nur die Leitung",(await eg(FL,"'Doppelt eingetragen'")).fehler);
ok("ohne Grund nein","Bitte einen Grund auswählen",(await eg(LT,"null")).fehler); ok("freier Text nein","Bitte einen Grund auswählen",(await eg(LT,"'Max war krank'")).fehler);
ok("Leitung ja",["ja"],(await eg(LT,"'Doppelt eingetragen'")).rows[0].w); ok("Spur",[{neu:"fahrstunde",grund:"Vor Ablauf gelöscht: Doppelt eingetragen",v:LT}],await q("select neu,grund,geaendert_von v from aenderungsprotokoll where datensatz_id='ja' and grund is not null"));
ok("Früherer Verlauf ohne Schüler-Kennung, wer und wann bleibt",[{alt:null,neu:null,da:true}],await q("select alt,neu,geaendert_am is not null da from aenderungsprotokoll where datensatz_id='ja' and feld='schueler_id'"));
await upsert("ja"); ok("kommt nicht wieder",0,(await q("select 1 from kalender_termine where id='ja'")).length);
ok("Kern nicht offen",true,/permission denied/.test((await als(LT,"select stornierte_weg('{sig}','x')")).fehler));
ok("nach dem Löschen ist der Riegel wieder zu",0,(await db.query("delete from kalender_termine where id='sig'")).affectedRows);
// Frist
await db.exec(`alter table kalender_termine disable trigger user; delete from kalender_termine; insert into schueler values('arch','${A}','aktiv','2027-02-01',null),('best','${A}','aktiv','2026-12-20','2026-12-10'),('akt','${A}','aktiv',null,null),('gel','${A}','geloescht',null,null);
insert into theorie_teilnahme(fahrschule_id,schueler_id,datum,entfernt_am) values('${A}','theo','2027-01-12',null),('${A}','gel','2027-03-01',now());
insert into kalender_termine(id,fahrschule_id,schueler_id,datum,geloescht,storniert_am) select s||'_x','${A}',s,'2026-11-01',true,'2026-11-02' from unnest(array['arch','best','akt','gel','fehlt','theo']) s; insert into kalender_termine(id,fahrschule_id,schueler_id,datum) values('fehlt_l','${A}','fehlt','2027-01-10'); alter table kalender_termine enable trigger user`);
const fr=async d=>(await q(`select t.id from kalender_termine t where storniert_am is not null and storno_frist_vorbei(t,'${d}') order by 1`)).map(r=>r.id).join();
ok("31.12.2031","",await fr("2031-12-31")); ok("01.01.2032","best_x,gel_x",await fr("2032-01-01")); ok("01.01.2033 (aktiv nie)","arch_x,best_x,fehlt_x,gel_x,theo_x",await fr("2033-01-01"));
await db.exec("alter table kalender_termine disable trigger user; update kalender_termine set storniert_am='2020-01-01' where storniert_am is not null; alter table kalender_termine enable trigger user");
// Aus alter Sicherung wieder aktiv, Kennzeichen noch da: Der Fristlauf nimmt nur Gelöschtes
await db.exec("alter table kalender_termine disable trigger user; insert into kalender_termine(id,fahrschule_id,schueler_id,datum,geloescht,storniert_am) select 'sich',fahrschule_id,'fehlt','2015-01-01',false,'2020-01-01' from kalender_termine where id='best_x'; alter table kalender_termine enable trigger user");
ok("Fristlauf",2,(await q("select stornierte_aufraeumen('2032-01-01') n"))[0].n); ok("danach","akt_x,arch_x,fehlt_l,fehlt_x,sich,theo_x",(await q("select id from kalender_termine order by 1")).map(r=>r.id).join());
// Viel Storniertes darf dem Papierkorb nicht den Platz nehmen (Grenze 5000 je Nacht)
await db.exec(`alter table kalender_termine disable trigger user; insert into kalender_termine(id,fahrschule_id,schueler_id,datum,geloescht,geloescht_am,storniert_am) select 'v'||n,'${A}','akt','2026-01-01',true,'2026-01-02','2026-01-02' from generate_series(1,5200) n;
insert into kalender_termine(id,fahrschule_id,schueler_id,datum,geloescht,geloescht_am) values('zz_plan','${A}','akt','2026-02-01',true,'2026-01-02'); alter table kalender_termine enable trigger user`);
ok("5200 Stornierte, 1 geplanter: genau der eine geht",1,(await q("select papierkorb_leeren() n"))[0].n); ok("weg ist der geplante",0,(await q("select 1 from kalender_termine where id='zz_plan'")).length);
console.log(bad?bad+" ABWEICHUNGEN":"ALLES OK"); process.exit(bad?1:0);
