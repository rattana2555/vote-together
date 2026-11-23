#!/usr/bin/env bash
# Publish VOTE TOGETHER into the company apps repo: rattanaphaiboon/app → /vote-together/
# Live at https://rattanaphaiboon.github.io/app/vote-together/
#
# Builds here, copies dist/ into a sparse worktree of D:/Calude/rattanaphaiboon-app (so the shared
# clone's own working tree and staged files are never touched), commits only vote-together/, then
# rebases on origin/main and pushes. The app repo's hooks (pre-commit / pre-push) still run.
#
# Usage (Git Bash, from the project root):  bash scripts/publish-app.sh "v4.10 — what changed"
set -euo pipefail

MSG="${1:?give a commit message, e.g. \"VOTE TOGETHER v4.10 — ...\"}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP_CLONE="/d/Calude/rattanaphaiboon-app"
WT="$ROOT/.publish"
DEST="vote-together"

export VITE_BASE="/app/$DEST/"
export VITE_API_BASE="${VITE_API_BASE:-$(gh variable get VITE_API_BASE -R rattana2555/vote-together)}"
export VITE_LIFF_ID="${VITE_LIFF_ID:-$(gh variable get VITE_LIFF_ID -R rattana2555/vote-together)}"
export VITE_MOCK=0

cd "$ROOT"
# Git Bash would turn /app/... into a Windows path when handing it to node: switch that off for the build only
MSYS_NO_PATHCONV=1 MSYS2_ENV_CONV_EXCL="VITE_BASE" npm run build --silent

git -C "$APP_CLONE" fetch -q origin main
if [ ! -d "$WT/.git" ] && [ ! -f "$WT/.git" ]; then
  git -C "$APP_CLONE" worktree add -q --no-checkout --detach "$WT" origin/main
  git -C "$WT" sparse-checkout set "$DEST"
fi
git -C "$WT" checkout -q --detach origin/main

rm -rf "${WT:?}/$DEST"
mkdir -p "$WT/$DEST"
cp -r dist/. "$WT/$DEST/"

cd "$WT"
git add -A -- "$DEST"
if git diff --cached --quiet; then
  echo "nothing changed in $DEST"
  exit 0
fi
git commit -q -m "$MSG

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
# Shared repo: others push often, so rebase and retry a few times.
for i in 1 2 3 4 5; do
  git pull -q --rebase origin main
  if git push -q origin HEAD:main; then break; fi
  [ "$i" = 5 ] && { echo "push failed 5 times"; exit 1; }
  sleep 5
done
echo "pushed $(git rev-parse --short HEAD) → https://rattanaphaiboon.github.io/app/$DEST/"
