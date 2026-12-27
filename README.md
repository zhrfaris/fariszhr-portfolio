# Project Origin

This Next.js App Router and TypeScript site runs without database services. Public copy and routes live in code. Full cases are read only on the server after authorization. See [content management](docs/content-workflow.md) and [architecture and release boundaries](docs/architecture.md).

See the [route map, hosted configuration and rollback procedure](docs/launch.md).

## Build

Use Node 24 and npm. The local build needs no environment file, database, assets from a private provider or network access after dependency installation.

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npm start -- -H 127.0.0.1 -p 3326
```

The public pages and password screens work without any secrets. Without configured credentials, restricted cases stay locked. Do not deploy a public case unless its complete content has been cleared for public access.

## Private local review

Set the two paths below to operator-owned locations outside the checkout. The packages folder contains the approved study directories. The parent of the access folder must exist. Create a fresh local access directory once. The script refuses to overwrite an existing one.

```sh
export CASE_STUDY_ROOT=/absolute/private/packages
export REVIEW_ACCESS=/absolute/private/access
npm run check:packages
npm run review:access -- "$REVIEW_ACCESS"
npm run build
npm run check:output
node --env-file="$REVIEW_ACCESS/local.env" node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3326
```

Open `/` for Studio or `/index` for the directory. Use the matching password in the private `review.txt` file. Keep that file off Git and out of chat, logs and screenshots. Use the same local.env for restarts. For a fresh independent review, generate a new directory. The credentials are only for this local preview.

Against the disposable review server, use Python Playwright and Chromium at /usr/bin/chromium for the access and navigation checks. These tests make an intentional incorrect attempt for each case. Do not run them on a live service.

```sh
python3 tests/preview.py "$CASE_STUDY_ROOT" "$REVIEW_ACCESS/review.txt" --port 3326
```

The approved reference notes for [The Index](docs/index-preview.md) and [Studio](docs/studio-preview.md) describe their original review. Historical tooling and deploy steps remain in the parent commit.
