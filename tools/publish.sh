#!/usr/bin/env bash
# The way this site is published: every node test first, then a plain push to main, then wait until the live files match.
# Nothing else runs the tests before a push, so three went red on 18 Dec 2026 and stayed red on main until 2 Jan 2027.
#   hwq run --gb 8 --label "garage publish" -- bash tools/publish.sh [--check]     (--check: tests only, no push)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
stop() { echo "NOT PUBLISHED: $*"; exit 1; }
[ -z "$(git status --porcelain)" ] || stop "uncommitted changes"
git fetch -q origin main
git merge-base --is-ancestor origin/main HEAD || stop "main has moved on: merge origin/main first"
changed=$(git diff --name-only origin/main HEAD)
tip=$(git rev-parse HEAD)
log=$(mktemp)
node --test --test-concurrency=6 tests/*.test.mjs > "$log" 2>&1 || { grep -aE '^\s*✖' "$log" | sort -u; stop "a test is red ($log)"; }
# a test that skipped, for want of its songs say, has proved nothing
for t in loud_bold loud_calm loud_simple loud_page; do [ -f "tests/$t.test.mjs" ] || stop "tests/$t.test.mjs is gone"; done
grep -qaE '^ℹ skipped 0$' "$log" || { grep -aE '^\s*﹣' "$log"; stop "a test skipped: run this on the machine that holds the songs"; }
grep -aE '^ℹ (pass|fail|skipped|todo)' "$log"; rm -f "$log"
[ "${1:-}" != --check ] || { echo "TESTS PASS $tip, nothing pushed"; exit 0; }
[ -n "$changed" ] || { echo "main already has $tip"; exit 0; }
git push -q origin "$tip:refs/heads/main"
live=https://lotron-electrical.github.io/lotron-garage
# only files the site serves: Pages leaves out nothing else this repo changes often
files=$(echo "$changed" | grep -E '^(index\.html|(director|mus)/.*\.(mjs|js|html|css))$' || true)
for _ in $(seq 40); do
  left=$(for f in $files; do git cat-file -e "$tip:$f" 2>/dev/null || continue
    [ "$(git show "$tip:$f" | sha1sum)" = "$(curl -s -m 20 "$live/$f?c=$RANDOM" | sha1sum)" ] || echo "$f"; done)
  [ -n "$left" ] || { echo "LIVE $tip"; exit 0; }
  sleep 15
done
echo "PUSHED $tip, but the live page still serves the old: $left"; exit 1
