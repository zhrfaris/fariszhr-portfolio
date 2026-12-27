#!/usr/bin/env bash
# Run from the repository root. The review build uses only committed files.
set -euo pipefail
root="$PWD"
work=$(mktemp -d)
mkdir "$work/app" "$work/reference"
git archive HEAD | tar -xf - -C "$work/app"
git archive 746f7aa88a4d4272809a7157025fc129b2be468e preview/case-study-site |
  tar -xf - -C "$work/reference"
ln -s "$root/node_modules" "$work/app/node_modules"
cp "$work/app/preview/qa/case-db.ts" "$work/app/lib/db.ts"
echo "Synthetic build in $work"
cd "$work/app"
export CASE_PORT="${CASE_PORT:-3280}"
run_next() {
  env -i PATH="$PATH" HOME="$work" NEXT_TELEMETRY_DISABLED=1 \
    AUTH_TRUST_HOST=true AUTH_SECRET="$fixture_secret" \
    ENCRYPTION_KEY=0123456789abcdef0123456789abcdef \
    BASE_URL="http://127.0.0.1:$CASE_PORT" \
    node_modules/.bin/next "$@"
}
fixture_secret=$(node -p 'require("crypto").randomBytes(32).toString("hex")')
run_next build
python3 -m http.server 3279 --bind 127.0.0.1 \
  --directory "$work/reference/preview/case-study-site" &
ref_pid=$!
trap 'kill "$ref_pid" 2>/dev/null || true' EXIT
run_next start -H 127.0.0.1 -p "$CASE_PORT"
