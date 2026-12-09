#!/bin/bash
# Recrée une base locale et applique toutes les migrations : ./run_local.sh [fichier_de_test.sql]
set -e
export PATH=/usr/lib/postgresql/16/bin:$PATH
D=/tmp/elengi-pg; S=/tmp/elengi-sock
if ! su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D $D status" >/dev/null 2>&1; then
  rm -rf $D $S; mkdir -p $D $S; chown postgres $D $S
  su postgres -c "/usr/lib/postgresql/16/bin/initdb -D $D -U postgres --auth=trust -E UTF8 --locale=C.UTF-8" >/dev/null
  su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D $D -o '-p 5433 -k $S' -l $D/log start -w" >/dev/null
fi
P="psql -h $S -p 5433 -U postgres -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists elengi" -c "create database elengi"
DIR=$(cd "$(dirname "$0")" && pwd)
$P -d elengi -f $DIR/supabase_stub.sql >/dev/null
for f in $DIR/../migrations/*.sql; do echo "▶ $(basename $f)"; $P -d elengi --single-transaction -f "$f" >/dev/null; done
for t in "$@"; do echo "▶ test $(basename $t)"; $P -d elengi -f "$t"; done
