#!/bin/sh
# Vercel's "Ignored Build Step" for this project: exit 0 = SKIP the build, anything else = build.
#
# The wiki is built from files OUTSIDE its own folder (data/parsed, src/data ...), so Vercel's own detection cannot be used. This
# script used to compare HEAD^ with HEAD, one commit. A push usually carries several, and its last one is the version banner,
# which touches no data: the pushes of v1.98b, c, d and e were all skipped and the live wiki stayed on v1.98a (found 2026-12-26).
#
# So: compare with the commit the live wiki was BUILT from, which Vercel gives as VERCEL_GIT_PREVIOUS_SHA, over exactly the paths
# vendor.mjs copies. When that commit is unknown (first deployment, or older than Vercel's shallow clone) the wiki is built.
#
# Run from the wiki/ directory (Vercel's working directory for this command). scripts/check_wiki_rebuild.cjs tests it.
ROOT=$(git rev-parse --show-toplevel) || exit 1
BUILT=$VERCEL_GIT_PREVIOUS_SHA
[ -n "$BUILT" ] || exit 1
git cat-file -e "$BUILT^{commit}" 2>/dev/null || exit 1
PATHS=$(node scripts/vendor.mjs --list) || exit 1
[ -n "$PATHS" ] || exit 1
# From the repository root the listed paths need no prefix. No path has a space in it.
cd "$ROOT" || exit 1
git diff --quiet "$BUILT" HEAD -- wiki $PATHS
