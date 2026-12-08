#!/usr/bin/env bash
# Cut a release: bump VERSION, sync frontend/package.json, open a CHANGELOG
# section, commit and tag. Push yourself afterwards.
#
#   scripts/release.sh patch      1.2.3 -> 1.2.4   bug fixes
#   scripts/release.sh minor      1.2.3 -> 1.3.0   new features
#   scripts/release.sh major      1.2.3 -> 2.0.0   breaking changes
#   scripts/release.sh 1.4.0      an exact version
set -euo pipefail
cd "$(dirname "$0")/.."

part="${1:-}"
cur="$(tr -d '[:space:]' < VERSION)"
IFS=. read -r MA MI PA <<< "$cur"

case "$part" in
  patch) new="$MA.$MI.$((PA + 1))" ;;
  minor) new="$MA.$((MI + 1)).0" ;;
  major) new="$((MA + 1)).0.0" ;;
  [0-9]*.[0-9]*.[0-9]*) new="$part" ;;
  *) echo "usage: $0 patch|minor|major|X.Y.Z   (current: $cur)" >&2; exit 2 ;;
esac

if [ -n "$(git status --porcelain)" ]; then
  echo "Working tree is not clean; commit or stash first." >&2; exit 1
fi
if git rev-parse -q --verify "refs/tags/v$new" >/dev/null; then
  echo "Tag v$new already exists." >&2; exit 1
fi

echo "$new" > VERSION
# keep the npm package version in step (no npm needed)
# and the README badge
python3 - "$new" <<'PY'
import re, sys
v = sys.argv[1]
for p, pat, rep in [
    ("frontend/package.json", r'"version":\s*"[^"]*"', f'"version": "{v}"'),
    ("README.md", r'badge/version-[0-9.]+-', f'badge/version-{v}-'),
]:
    s = open(p, encoding="utf-8").read()
    open(p, "w", encoding="utf-8").write(re.sub(pat, rep, s, count=1))
PY

# new changelog section: the commits since the last tag, under today's date
last="$(git describe --tags --abbrev=0 2>/dev/null || true)"
range="${last:+$last..}HEAD"
notes="$(git log --no-merges --format='- %s' $range)"
{
  sed -n '1,/^## /{/^## /!p;}' CHANGELOG.md
  printf '## [%s] - %s\n\n%s\n\n' "$new" "$(date +%Y-%m-%d)" "${notes:-- No changes recorded}"
  sed -n '/^## /,$p' CHANGELOG.md
} > CHANGELOG.md.tmp && mv CHANGELOG.md.tmp CHANGELOG.md

echo "Edit CHANGELOG.md now if you want to tidy the notes, then press Enter."
read -r _ || true

git add VERSION frontend/package.json CHANGELOG.md README.md
git commit -m "Release v$new"
git tag -a "v$new" -m "RemoteFly Mission Control v$new"
echo "Released v$new. Publish with:  git push && git push origin v$new"
