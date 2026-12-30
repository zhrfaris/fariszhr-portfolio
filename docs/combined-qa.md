# Protected combined rehearsal

This checkout is disposable. Keep it off main. Vercel Authentication must remain enabled with no public bypass. Only the reviewed SHA on preview/sticky-notes-qa and its immutable deployment host qualify. The maximum window is 30 minutes, ending no later than 2026-12-31 04:00 UTC. A new window requires another operator review. Never use the old Archive overlay, worker, operator backup, activation or grant scripts for this sandbox.

Add two Preview overrides only for `preview/sticky-notes-qa` before building. Set `RESEND_API_KEY=qa-mock-no-external-delivery` and `RESEND_EMAIL_DOMAIN=qa-mock.invalid` with `ARCHIVE_DELIVERY=mock`. Keep inherited integration settings intact. Missing or different overrides close the sandbox. If the integration prevents branch overrides, stop before pushing.

The build keeps the previous 195-file authenticated staging contract. The Studio stays static. Visiting /archive-review after SSO opens the password form. A successful login opens /archive. Open / on the same deployment in the same browser to test Notes. A signed Secure HttpOnly SameSite=Strict cookie lasts at most ten minutes. Reopen the form if it expires. Only bounded login counters can be written before authentication. The two limits count all login attempts, with five per IP pseudonym and thirty total per ten minutes.

Use synthetic content only. The only mock address is qa@example.invalid. Open /archive-preview/recipient in that browser after submission to read the latest mock postcard. This build has no external delivery path. Do not configure a mail provider. The development outbox and private origin adapters remain outside the active route graph. No service worker or cleanup job is required.

One isolated neondb, two non-inheriting runtime roles. Connections use the pinned Singapore pool endpoint with certificate and hostname validation. Every operation verifies the server identity, role, schema markers, deadline and permissions in the transaction performing the operation. No runtime owner, migrations or generic connection URLs. Login failures and privilege drift fail closed. Stop access and close pools at expiry. Password validity alone does not close open sessions.

Run npm test, npm run lint, npm run typecheck, npm run build and npm run check:output in a clean local environment. Run node --conditions=react-server --import tsx --test tests/notes/{ingress,sandbox}.integration.ts in Bash. Database integration suites require disposable local PostgreSQL fixtures. Never point a fixture or test runner at Neon.
