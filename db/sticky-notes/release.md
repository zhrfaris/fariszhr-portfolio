# Studio Notes release checklist

Keep collection disabled during combined review. No migration, login, scheduled task or
network access is triggered by building this patch. Both the Notes API and the private expiry function trace the native
package. Keep the license files with it. Recheck Linux x64 Node 24 ABI 137, libpq 18.7,
OpenSSL 3.5.10 and the CA bundle after dependency changes. The native driver uses at
most two connections per process. Budget for all function instances and operator sessions.

## 1. Verify the locked target

Use the Neon owner account in the dedicated Studio project super-heart-28892278,
database studio_notes. Confirm the exact direct endpoint, branch and database below
in the provider console and the reviewed locked postcheck. Use the independent
read-only postcheck only while its empty, locked assumptions hold. Do not reinstall.
The four original roles start NOLOGIN NOINHERIT. An independently approved fifth expiry role must start locked too. The owner stays NOLOGIN permanently.
Check the live ACLs, fixed definer search paths, public schema restrictions, lack of
memberships and the negative tests in [the operating contract](README.md).
Never use an Archive, portfolio, shared pooler or provider-admin login in the app.

## 2. Credentials after explicit activation clearance

The database owner needs an interactive trusted terminal or provider-approved
equivalent. Use psql 18 directly with a verified CA, sslmode=verify-full,
channel_binding=require, require_auth=scram-sha-256 and gssencmode=disable.
Check the session identity and project first. Stop if the provider cannot meet
these settings. After separate approval for each existing SQL role, the owner alone
uses the provider's Reset password control in an unrecorded private session and
stores its result directly in a dedicated vault entry. The reset can disconnect
clients. Wait for completion and check the account is still locked with unchanged
grants. Stop if reset is unavailable or incompatible. Neon rejected client-generated
SCRAM verifiers. Never paste passwords into SQL, scripts, commands, tickets or chat.
Enable LOGIN only on that cleared identity. The owner role stays locked.
Verify each identity separately through a hidden prompt and metadata-only checks.
Do not run the legacy four-role postcheck after changing the role inventory or
enabling a login. Recheck the read-only security contract for all five roles.

- Backup may SELECT only notes and allocator. Require the backup preflight below.
- Moderator may read the five approved note columns and execute only moderate and
  expire_submissions. Confirm latest and search from the private CLI. Runtime,
  backup and moderator passwords must never share an environment.
- Runtime uses only CONNECT, schema USAGE and EXECUTE on in_window, lock_hall,
  replay, occupied and publish with the exact approved signatures. Verify no direct
  table or moderation access. Verify the actual branch and endpoint settings are
  visible to this role and the native client can negotiate bound SCRAM.
- Test host checks and peer headers from the deployment before accepting writes.
  Use synthetic data only in the isolated rehearsal. No production smoke write
  without separate approval.

## 3. Backup and maintenance before enabling collection

Use a clean private pg_dump 18 environment. Set PGHOST to the direct host below,
PGPORT=5432, PGDATABASE=studio_notes, PGUSER=studio_notes_backup, PGSSLMODE=verify-full,
PGSSLROOTCERT to the absolute reviewed CA file, PGCHANNELBINDING=require,
PGREQUIREAUTH=scram-sha-256, PGGSSENCMODE=disable and PGCONNECT_TIMEOUT=5.
Use a protected, identity-specific PGPASSFILE outside the checkout or an interactive
prompt. Do not inherit service, hostaddr or options overrides. Run
`psql -Xw -f scripts/studio-notes/backup-check.sql` and require verified_backup=1.
Use the same target for a data-only dump. Example with a private passfile,
a verified recipient and a new private output location, in Bash with pipefail:

```sh
set -euo pipefail
umask 077
psql -Xw -f scripts/studio-notes/backup-check.sql
pg_dump -w -Fc --data-only --no-owner --no-acl -t sticky_notes.notes -t sticky_notes.allocator |
  gpg --batch --encrypt --recipient "$BACKUP_RECIPIENT" --output "$NEW_ARCHIVE"
sha256sum "$NEW_ARCHIVE"
```

Quarantine partial output after failure. Verify decryption, archive inventory and a
restore to a fresh isolated database with the same name. Follow [recovery](README.md)
including deletion reconciliation. Do not back up sender or network markers.
Establish an actual operator, retention window and verified restore before launch.

**Quiet Hall cleanup.** Admission removes expired markers on successful writes.
Markers expire after one hour. The static studio-expire function in vercel.json
uses only schedule/v1beta. Deploy this handler only with that private trigger.
CloudEvent fields check job identity but cannot authenticate public traffic.
Never use a path target, add an HTTP trigger or merge the probe. Production
static schedules can start immediately and consume quota even with both flags
off. Confirm the owner accepts this before deploying. Verify no public route
on the actual platform with flags off, including a forged-event POST.

The original runtime has no direct EXECUTE for expiry. Use a separately approved
studio_notes_expiry role with only CONNECT on studio_notes, USAGE on sticky_notes
and EXECUTE on sticky_notes.expire_submissions(). No memberships, grant options,
table access, other Studio functions or schema creation. Check default database
reachability and residual PUBLIC privileges separately before enabling LOGIN.
Never grant expiry to runtime or put backup, moderator or owner keys in Vercel.
Production project secrets can be visible to other server functions. There is
no per-function credential isolation implied by the trigger.

Both flags must be 1 to connect. Verify the dedicated role before the single
idempotent sweep. The job and emergency moderator CLI share the transaction lock
(176669, 1). A busy lock, failed verification or transport failure returns 503.
No in-process retries. Allow 5s to connect, 5s per statement, 3s on locks,
12s transaction timeout, 15s client deadline and 30s function limit.
On-call must check actual successful sweeps, not disabled acknowledgements.

UTC minutes 07 and 37 use default Hobby jitter. Up to 45 minutes between
healthy runs implies up to 105 minutes from submission, plus dispatch and
execution. Delays and outages can extend retention. Alert at a missed run,
investigate at 50 minutes without success and pause collection at 60 minutes.
Obtain approval for the retention target. Test isolated failure, duplicate and
recovery cases before enabling. Budget 1,488 runs in 31 days before retries.
Account for Archive, deployment churn, shared usage and Neon wake costs.

Do not run two schedulers. The optional units in scripts/studio-notes/operator
are inactive alternatives for a
confirmed always-on private Linux host. Provision a dedicated unprivileged user and
a trusted root-owned checkout at /opt/studio-operator with pinned dependencies,
Node 24 at /usr/bin/node and a host-encrypted systemd credential named moderator at
the specified protected path. No environment file. Separately approve installation.
Test an immediate sweep and two scheduled runs, concurrent rejection, reboot catch-up,
failure notification and rotation before relying on it. The timer checks at UTC
minutes 07 and 37 with 15-second accuracy. It catches up once after downtime.
The service limits attempts to three per 15 minutes with 90-second restarts and a
40-second start timeout. Monitor /var/lib/studio-expire/last-success externally.
Alert after 45 minutes without success and stop collection if unresolved within
60 minutes. Recheck after outages. Normal retention is under roughly 91 minutes
including scheduling slack. Extended outages invalidate this target. No scheduler
can guarantee deletion at exactly one hour. Do not enable collection without an
approved, monitored path that also runs during quiet periods.

## 4. Vercel Production only

Use these settings only on the approved main build. Keep both flags off for review.

| Variable | Required value |
| --- | --- |
| STUDIO_NOTES_DIRECT_HOST | ep-fancy-salad-bsjzb9pb.c-7.ap-southeast-1.aws.neon.tech |
| STUDIO_NOTES_ENDPOINT | ep-fancy-salad-bsjzb9pb |
| STUDIO_NOTES_BRANCH | br-green-fog-bs47zre9 |
| STUDIO_NOTES_PASSWORD | Sensitive runtime-only secret, 16–128 ASCII letters, digits, underscore or hyphen |
| STUDIO_NOTES_SENDER_SECRET | Sensitive independent 64 lowercase hex characters |
| STUDIO_EXPIRY_PASSWORD | Sensitive, independent expiry-only password with the runtime format |
| STUDIO_EXPIRY_ENABLED | 1 only for approved hosted cleanup, absent or 0 otherwise |
| STUDIO_NOTES_ENABLED | 1 only after all checks, absent or 0 otherwise |

Require the platform-provided VERCEL=1, VERCEL_ENV and VERCEL_TARGET_ENV both
production, VERCEL_GIT_COMMIT_REF=main, VERCEL_GIT_REPO_OWNER=zhrfaris and
VERCEL_GIT_REPO_SLUG=fariszhr-portfolio. Do not spoof these. No Studio socket,
pooler, moderator, owner, maintenance or backup variables. No libpq or TLS
overrides. Confirm www.farisazhar.com is still the verified ingress. The apex
redirect must not be used to submit POST. Server configuration is checked at
build and on each request. Rotate by replacing processes, never by reusing a pool.

## 5. Release and rollback

Record the last disabled deployment and exact combined SHA. Require final review
before any production change. After activation verify static controls, HEAD 204
and an authorized window GET, without exposing visitor data. Preserve Index and
the existing Archive gate. For rollback restore the prior disabled artifact,
disable the flag for subsequent builds and verify GET/HEAD/POST 404. If necessary
the owner can lock the runtime login and drain only its sessions. Either flag off stops automated sweeps. Arrange supervised private CLI
cleanup until outstanding markers expire before rollback. Preserve the database and backups.
