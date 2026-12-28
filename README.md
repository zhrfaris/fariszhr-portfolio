# Project Origin

The site uses Next.js App Router and TypeScript. The Studio renders at `/`. The Index at `/index` is the directory for Studio, Archive and Lab. Archive and Lab share the existing Coming Soon screen. MPMD, ATLAS and Saved Address are public static articles. The current build and runtime require no credentials, CMS, database, private bucket or firewall configuration.

The approved production origin is [farisazhar.com](https://farisazhar.com). The connected Vercel project builds `main` for Production. Check [deployment and rollback](docs/launch.md) when changing release settings.

## Local production preview

Use Node 24 and npm from the checkout.

```sh
npm ci
npm run check:release
npm run check:packages
npm run build
npm run typecheck
npm run lint
npm test
npm run check:output
npm start -- -H 127.0.0.1 -p 3310
```

In another terminal with Python Playwright and Chromium installed, run `python3 tests/preview.py --port 3310`. The script uses /usr/bin/chromium and loopback only. For editing use `npm run dev -- -H 127.0.0.1`.

See [the content workflow](docs/content-workflow.md), [launch and rollback steps](docs/launch.md), [decisions](docs/decisions.md), and [the optional restricted delivery path](docs/architecture.md). Historical design references in docs describe previous routes and builds. Never run a legacy database build script.
