#!/bin/bash
# Only disposable loopback and private sockets. Run as an unprivileged user.
set -euo pipefail
umask 077
ulimit -c 0
test -z "${VERCEL:-}" && test "$(id -u)" != 0
export PATH="${PATH:?}"
work=$(mktemp -d /tmp/archive-native.XXXXXXXX)
cleanup() {
 if test -f "$work/db/postmaster.pid"; then pg_ctl -D "$work/db" stop -m fast >/dev/null || return 1; fi
 rm -rf -- "$work"
}
trap cleanup EXIT
initdb -D "$work/db" -U harness --no-locale -E UTF8 --auth-local=trust --auth-host=reject >/dev/null
for cert in server wrong; do
 openssl req -new -x509 -nodes -newkey rsa:2048 -days 1 -subj /CN=localhost -addext subjectAltName=DNS:localhost -out "$work/$cert.crt" -keyout "$work/$cert.key" 2>/dev/null
done
cat >"$work/db/pg_hba.conf" <<'HBA'
local all all trust
hostssl neondb no_scram 127.0.0.1/32 trust
host neondb archive_api,archive_worker 127.0.0.1/32 scram-sha-256
host all all all reject
HBA
pg_ctl -D "$work/db" -l "$work/log" -o "-h 127.0.0.1 -p 57492 -k $work -c cluster_name=archive_disposable_test -c ssl=on -c ssl_cert_file=$work/server.crt -c ssl_key_file=$work/server.key -c password_encryption=scram-sha-256" start >/dev/null
psql -Xq -v ON_ERROR_STOP=1 -h "$work" -p 57492 -U harness -d postgres <<'SQL'
CREATE DATABASE neondb;
\connect neondb
CREATE ROLE archive_owner NOLOGIN NOINHERIT;
CREATE ROLE archive_api NOLOGIN NOINHERIT;
CREATE ROLE archive_worker NOLOGIN NOINHERIT;
CREATE ROLE no_scram LOGIN NOINHERIT;
REVOKE ALL ON DATABASE neondb FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE neondb TO archive_api,archive_worker,no_scram;
GRANT CREATE ON DATABASE neondb TO archive_owner;
SET ROLE archive_owner;
\i scripts/archive-release/001-archive.sql
\i scripts/archive-release/002-wake.sql
RESET ROLE;
REVOKE CREATE ON DATABASE neondb FROM archive_owner;
ALTER ROLE archive_api LOGIN;
ALTER ROLE archive_worker LOGIN;
SQL
env -i PATH="$PATH" HOME="$work" ARCHIVE_TEST_NATIVE_TLS=1 ARCHIVE_TEST_SOCKET="$work" node --import tsx --test tests/archive-local-pg.test.ts
# Force TCP SCRAM on a plaintext-only listener, even for a client that would normally upgrade.
pg_ctl -D "$work/db" -m fast stop >/dev/null
pg_ctl -D "$work/db" -l "$work/log" -o "-h 127.0.0.1 -p 57492 -k $work -c ssl=off -c cluster_name=archive_disposable_test" start >/dev/null
env -i PATH="$PATH" HOME="$work" node --import tsx --input-type=module <<'JS'
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {randomBytes} from "node:crypto";
const require=createRequire(import.meta.url);
const {nativePool}=require("./lib/sticky-notes/native.ts");
const root=require("postgres")({host:process.env.HOME,port:57492,database:"neondb",username:"harness",ssl:false});
const [p]=await root`SELECT current_setting('ssl')='off' AND inet_server_addr() IS NULL AND current_setting('cluster_name')='archive_disposable_test' AS safe`;
assert.equal(p.safe,true);
const secret=randomBytes(24).toString("hex");
await root.unsafe("ALTER ROLE archive_api PASSWORD '"+secret+"'");
await root.end();
const opts="host=localhost hostaddr=127.0.0.1 port=57492 user=archive_api dbname=neondb password="+secret+
  " sslrootcert="+process.env.HOME+"/server.crt channel_binding=require require_auth=scram-sha-256 connect_timeout=3";
for (const mode of ["verify-full","disable"]) {
 const pool=nativePool(opts+" sslmode="+mode);
 try { await assert.rejects(pool.begin("read only",async()=>true),/transport unavailable/); }
 finally {pool.end();}
}
console.log("PASS plaintext-only server refused with strict binding");
JS
