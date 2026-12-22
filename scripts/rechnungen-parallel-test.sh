#!/usr/bin/env bash
# R3 T1: Rechnungsnummern bei gleichzeitigem Ausstellen (echtes Postgres, mehrere Verbindungen = mehrere Büro-PCs).
# 4 „PCs“ stellen je 60 Rechnungen gleichzeitig aus, jede 5. Transaktion wird abgebrochen (Rollback); dazu zwei PCs, die
# dieselbe Rechnung zugleich ausstellen bzw. stornieren. Erwartet: Nummern 1..N ohne Lücke und ohne Doppel, Zähler = N.
# Ohne Postgres: Hinweis und Ende (kein Fehler). Aufruf: bash scripts/rechnungen-parallel-test.sh
set -euo pipefail
BIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)
if [ -z "$BIN" ] || { [ "$(id -u)" = 0 ] && ! id postgres >/dev/null 2>&1; }; then echo "Kein Postgres hier – Parallel-Test übersprungen."; exit 0; fi
ROOT=$(cd "$(dirname "$0")/.." && pwd)
DIR=$(mktemp -d /tmp/r3t1-pg.XXXXXX); chmod 755 "$DIR"; if [ "$(id -u)" = 0 ]; then chown postgres "$DIR"; fi
PORT=55433
als_pg() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
aufraeumen() { als_pg "$BIN/pg_ctl -D $DIR/data -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap aufraeumen EXIT
als_pg "$BIN/initdb -D $DIR/data -A trust -U postgres" >/dev/null
als_pg "$BIN/pg_ctl -D $DIR/data -o '-p $PORT -k $DIR -c listen_addresses=' -l $DIR/log -w start" >/dev/null
PSQL="env PGOPTIONS=-cclient_min_messages=warning psql -h $DIR -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -qAt"
A=11111111-1111-4111-8111-111111111111; BU=aaaaaaaa-0000-4000-8000-000000000001
$PSQL <<SQL
create role anon; create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as \$\$ select nullif(current_setting('test.uid', true), '')::uuid \$\$;
grant usage on schema auth to public; grant usage on schema public to authenticated, anon;
create table public.fahrschulen (id uuid primary key, name text);
create function public.zm_darf(fs uuid) returns boolean language sql stable as \$\$ select true \$\$;
create function public.buero_bearbeiter() returns text language sql stable as \$\$ select null::text \$\$;
create function public.fahrschule_einstellung(p_fs uuid, p_schluessel text) returns jsonb language sql stable as \$\$ select '{"anschrift":"Weg 1","steuernummer":"1/2/3"}'::jsonb \$\$;
insert into public.fahrschulen values ('$A','Fahrschule Muster');
SQL
$PSQL -1 -f "$ROOT/supabase/migrations/20261222_r3_t1_01_rechnungen.sql" >/dev/null
$PSQL <<SQL
insert into public.rechnung_einstellungen values ('$A', '{"ust_modus":"regel","ust_satz":"19"}');
insert into public.rechnungen (id, fahrschule_id, leistung_von, leistung_bis, empfaenger, posten)
  select ('00000000-0000-4000-8000-' || lpad((p * 1000 + i)::text, 12, '0'))::uuid, '$A', '2026-01-01', '2026-01-02',
    '{"name":"Muster","anschrift":"Weg 2"}', '[{"text":"Fahrstunde","menge":1,"einzel_cent":5500}]'
  from generate_series(1, 5) p, generate_series(1, 60) i;
SQL
pc() { # $1 = PC, $2 = Rechnungen aus Block
  for i in $(seq 1 60); do
    id=$(printf '00000000-0000-4000-8000-%012d' $(($2 * 1000 + i)))
    ende=commit; if [ $((i % 5)) = 0 ]; then ende=rollback; fi
    echo "begin; set local test.uid = '$BU'; set local role authenticated; select nummer from public.rechnung_ausstellen('$id', (select geaendert_am from public.rechnungen where id = '$id')); $ende;"
  done | $PSQL >/dev/null
}
for n in 1 2 3 4; do pc "$n" "$n" & done
wait
# zwei PCs stellen dieselben 60 Entwürfe aus: jede genau einmal
doppelt() { for i in $(seq 1 60); do id=$(printf '00000000-0000-4000-8000-%012d' $((5000 + i))); echo "select public.rechnung_ausstellen('$id', (select geaendert_am from public.rechnungen where id = '$id'));"; done | env PGOPTIONS=-cclient_min_messages=warning psql -h $DIR -p $PORT -U postgres -d postgres -qAt >/dev/null 2>&1 || true; }
doppelt & doppelt & wait
# zwei PCs stornieren dieselben 20 Rechnungen: jede genau einmal
storno() { $PSQL -c "select id from public.rechnungen where status = 'ausgestellt' and art = 'rechnung' order by lfd limit 20" | while read -r id; do echo "select public.rechnung_stornieren('$id', 'Test');"; done | env PGOPTIONS=-cclient_min_messages=warning psql -h $DIR -p $PORT -U postgres -d postgres -qAt >/dev/null 2>&1 || true; }
storno & storno & wait
ERG=$($PSQL -c "select count(*) || ' ' || count(distinct nummer) || ' ' || min(lfd) || ' ' || max(lfd) || ' ' || (select letzte from public.rechnung_zaehler) || ' ' || count(*) filter (where art='storno') || ' ' || count(distinct storno_von) from public.rechnungen where status = 'ausgestellt'")
# 4 PCs x 48 (12 abgebrochen) + 60 + 20 Stornos = 272
if [ "$ERG" = "272 272 1 272 272 20 20" ]; then echo "Parallel-Test in Ordnung: 272 Rechnungen, Nummern 1 bis 272 ohne Lücke und Doppel, 20 Stornos je einmal."; else echo "FEHLER Parallel-Test: $ERG"; exit 1; fi
