#!/usr/bin/env bash
set -euo pipefail
if [[ "${VERCEL_ENV:-}" != preview || "${VERCEL_GIT_COMMIT_REF:-}" != feature/mpmd-case-study-preview ]]; then
  echo 'Preview-only build refused outside approved branch' >&2
  exit 1
fi
cd "$(dirname "$0")"
npm ci --ignore-scripts
npm run build:index-preview
