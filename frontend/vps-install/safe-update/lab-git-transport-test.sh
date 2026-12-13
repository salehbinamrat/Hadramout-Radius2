#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname "$0")/lab-git-transport.sh"
d=$(mktemp -d);trap 'rm -rf -- "$d"' EXIT
real=$(command -v git)
git init --quiet -b main "$d/src"
git -C "$d/src" -c user.name=Fixture -c user.email=fixture@example.invalid commit --allow-empty -qm init
git clone --quiet --bare "$d/src" "$d/mirror.git"
canonical=https://github.com/salehbinamrat/Hadramout-Radius2.git
g(){ lab_git_dispatch "$real" "$d/mirror.git" "$@"; }
g -c http.followRedirects=false -c fetch.fsckObjects=true clone --no-checkout --single-branch --branch main "$canonical" "$d/clone"
[ "$(g -C "$d/clone" remote get-url --all origin)" = "$canonical" ]
g -C "$d/clone" fetch --quiet origin refs/heads/main:refs/remotes/origin/main
[ "$(g -C "$d/clone" rev-parse refs/remotes/origin/main)" = "$(git -C "$d/src" rev-parse HEAD)" ]
if g clone --no-checkout --single-branch --branch main https://example.invalid/other.git "$d/wrong"; then exit 1; fi
if g -C "$d/clone" push origin main; then exit 1; fi
g -C "$d/clone" remote set-url origin "$d/mirror.git"
if g -C "$d/clone" fetch --quiet origin refs/heads/main:refs/remotes/origin/main; then exit 1; fi
echo 'PASS: canonical clone/fetch via fixture and refusal of alternate source and push.'
