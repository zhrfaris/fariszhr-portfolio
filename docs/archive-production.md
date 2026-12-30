# The Archive • journal live, postcard candidate offline

The journal uses exactly two production variables, ARCHIVE_PUBLIC=enabled and ARCHIVE_PUBLIC_SHA256 matching the checked-in public projection. Preserve both. The native integration adds no deployment switches, scheduler registration or role activation. Keep intake, reader, worker and feedback disabled until their separate prerequisites are verified.

## 1. Journal baseline

Node 24, HTTPS, www.farisazhar.com, production only. Server media validation pins the public projection. Run the normal build against the checked-in projection. Do not regenerate the manifest, run project.ts on populated media, or include private photography in the repository or worker. The protected journal preview flag remains branch-specific.

## Native package

The source baseline is preview/studio-native at e5e1e9b1e8fdc879b865bd8f1afcdf168ef4925c. The Archive candidate reuses the same 20 vendor files and adds no probe route. Keep the modified shared link and transaction modules when reconciling Studio. Do not duplicate the native dependency. The Studio preview used its own branch and passed native linkage only. Its credentials and schema are separate.

Linux x64 Node 24 ABI 137, libpq 18.7 and OpenSSL 3.5.10. Check scripts/archive-release/vendor.sha256 and run node vendor/studio-pq/link-check.cjs before packaging. The Next server trace must include the vendor directory in the Archive action route. The separate worker copies only the allowlisted bytes into its server bundle. Neither package compiles another addon. Include the vendor license notices and keep the upstream source and build recipe available to maintainers.

Both roles use a direct pinned endpoint with verified hostname and CA roots, SCRAM with required channel binding, TLS 1.2 or newer, no pooler, no passfile and no password fallback. Reject inherited libpq overrides. The connection validates the project, branch and endpoint fingerprint and the server-side TLS view before the transaction body. These pins must be reviewed if the service changes. The scoped transaction checks role identity, effective ACLs and RLS before application work. The web process must never see worker credentials. Preserve the SQL-only parameter boundary, no automatic transaction retry, and one scoped transaction per store operation.

## 2. Dedicated database

The dedicated Archive bootstrap and read-only postcheck were reported complete by the owner-side operator. Do not rerun the installation or change provider defaults. Expected layout and ACL fingerprint: d8e6a1a28652d046b54b95da1a985642467d6c45a6d9e43818bb9f9f7ab3c763. Recheck effective privileges with each runtime identity after separate activation. The following are inventory queries only.

```sql
SELECT datname,datistemplate,datallowconn,pg_get_userbyid(datdba),datacl FROM pg_database;
SELECT rolname,rolinherit,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole,rolreplication,
  ARRAY(SELECT roleid::regrole FROM pg_auth_members WHERE member=r.oid)
FROM pg_roles r WHERE rolname IN ('archive_api','archive_worker','archive_owner');
SELECT current_database(),session_user,current_user,datname,
  has_database_privilege(oid,'CONNECT'),has_database_privilege(oid,'TEMP'),
  has_database_privilege(oid,'CREATE') FROM pg_database;
SELECT nspname,has_schema_privilege(oid,'USAGE'),has_schema_privilege(oid,'CREATE')
FROM pg_namespace;
SELECT schemaname,tablename,tableowner,rowsecurity FROM pg_tables
WHERE schemaname NOT IN ('pg_catalog','information_schema');
```

Repeat effective privilege checks as each runtime login. Inspect non-system relations, views, extensions, functions, grants and owners in every permitted catalog with an authorized auditor. Verify no user data or writable shared schemas there. postgres and genuine template0/1 may retain default CONNECT. The guard permits neon_maintenance only if inaccessible. Any extra app database, unrecognized provider database, unverifiable catalog, elevated membership including neon_superuser, or unexpected grants block release. Runtime checks cannot inspect another database's contents. Investigate drift before reopening.

Keep archive_owner NOLOGIN. Runtime roles start NOLOGIN, NOINHERIT, without memberships, database CREATE/TEMP, public schema access or admin attributes. At a separate activation gate, use a different login secret per runtime, delivered directly through the approved secret manager. Set ARCHIVE_DATABASE_URL to the corresponding postgresql URL for neondb, port 5432, with only ?sslmode=verify-full. Percent-encode the password. Set ARCHIVE_DATABASE_HOST to the exact direct DNS name. Do not use the owner role. Do not set ARCHIVE_DB_VERIFIED=yes until both runtime attestations and negative permission tests pass. The bootstrap NOLOGIN fingerprint alone does not establish runtime access.

## 3. Worker and delivery

Build a separate project offline with node scripts/archive-release/package-worker.mjs NEW_EXTERNAL_DIR. Check emitted file list and lock. Use Vercel Other, Node 24, public output, no framework, no inherited variables. Only api/wake.js is a function. Verify Hobby eligibility including personal use, function execution, transfer, invocations, platform protection, Neon and Resend Free allowances across all usage. No paid overages. Stop if uncertain.

Both projects need their own DB login, persistent ARCHIVE_CARD_KEY (32 random bytes, base64url), pinned ARCHIVE_WORKER_HOST (dedicated stable project.vercel.app), verified DB flag and independent switches ARCHIVE_PUBLIC, ARCHIVE_READ and ARCHIVE_FEEDBACK set to enabled for sending. Only web has ARCHIVE_WAKE_SIGN (Ed25519 PKCS8 DER base64) and ARCHIVE_WEBHOOK_KEY. Only worker has ARCHIVE_WAKE_VERIFY (matching public SPKI DER base64), ARCHIVE_WORKER=enabled, ARCHIVE_SEND_KEY (send only), ARCHIVE_FROM on postcards.farisazhar.com, ARCHIVE_FREE_LIMIT (1–1240, actual remaining 31-day budget) and ARCHIVE_DISPATCH=enabled. No web key inheritance. Use no tracking, request-body logs, referrers, analytics or session replay. Retain the encryption key for outstanding links and suppression HMACs.

Enable reads and verify https://www.farisazhar.com/archive/recipient#CAPABILITY with synthetic data. Browser POSTs to /api/archive/letter and /api/archive/send require the exact www Origin and a trusted single client IP. Verify signed bounce and complaint events at https://www.farisazhar.com/api/archive/feedback and suppression. Keep feedback available during intake shutdown. Require abuse controls, edge throttling including worker traffic, quota alarms and redaction before setting ARCHIVE_ABUSE_GUARD=verified. These flags record operator verification. Monitor runtime health separately.

Every committed pending intake requests one immediate empty HTTPS POST to /api/wake. No job ID or personal payload travels there. Signature covers method, endpoint, timestamp and UUID. Reject outside 30 seconds, persist nonce once, prune after two minutes. Public network reachability still consumes function invocations. Worker claims one oldest due lease, runs bounded cleanup, reserves before provider I/O. Web limits wakes to one per job per ten seconds and 120 per 24-hour bucket. Provider ceiling is one per second, 40 per rolling day and the rolling cap including failures. Only persisted provider acceptance with an ID shows success. Timeouts remain unconfirmed. Retry the unchanged draft with its original key. Reload loses in-memory state.

## 4. Recovery and rollback

This package registers no scheduler or queue. Classic daily cron cannot guarantee prompt retries. Confirm beta entitlement and actual free limits before considering Schedules. A retry or later intake can wake backlog. Before opening intake require an approved reliable recovery owner and runner within verified free limits. Run signer(process.env)() from the trusted web environment on a bounded cadence, including quiet periods. Monitor counts, oldest lease, failures and spend. Reconcile uncertain receipts within 24 hours. Verify recovery independently with synthetic failures and set ARCHIVE_WORKER_VERIFIED=yes and ARCHIVE_RECOVERY_VERIFIED=yes on web only. Until recovery is proven keep ARCHIVE_ACCEPT unset. Enable it last only with approval.

Pause intake then dispatch. Preserve receipts, outbox, media, reads, feedback and keys. A 60-second lease, six-try ceiling and 24-hour cutoff constrain retries. Do not replay stale jobs. Signed wakes with dispatch disabled still clean expired cards (720 hours), quotas and 31-day attempt records. Monitor cleanup even when closed. Approve suppression, backup and provider retention. Emergency public closure suspends links. Restore the prior build without dropping data.

## Local proof

Use an unprivileged Linux account with Node 24, OpenSSL, initdb, pg_ctl and psql on PATH. Run bash tests/archive-native-local.sh from the checkout root in a clean local environment. It creates an isolated temporary PostgreSQL cluster on loopback and a private socket, tests both roles with synthetic data and a stub transport, restarts without TLS for rejection testing, and removes the cluster. Port 57492 must be free. Never supply hosted credentials. Run the repository tests, lint, typecheck, package checks and build separately. The disposable database test is skipped by default in npm test.
