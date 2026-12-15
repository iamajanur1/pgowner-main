#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
[[ $# -eq 4 && "$2" == '--from' ]] || { echo 'Usage: bash scripts/create-update.sh 1.0.1 --from 1.0.0 --all' >&2; echo 'Targeted: bash scripts/create-update.sh 1.0.1 --from 1.0.0 PG-XXXXXXXXXX[,PG-YYYYYYYYYY]' >&2; exit 1; }
KEYDIR="${PG_UPDATE_KEY_DIR:-$HOME/.pgowner-signing}"
[[ -d "$KEYDIR" ]] || { echo 'Signing key directory missing.' >&2; exit 1; }; KEYDIR="$(cd "$KEYDIR" && pwd -P)"; case "$KEYDIR/" in "$ROOT/"*) echo 'Signing keys must stay outside the project.' >&2; exit 1;; esac
[[ -f "$KEYDIR/release-private.pem" ]] || { echo 'Signing key missing. Run setup or restore original private key.' >&2; exit 1; }
# Frontend-only release. Backend contracts and database schema must be unchanged.
bash scripts/build.sh
mkdir -p "$HOME/pgowner-updates"
python3 scripts/package-update.py "$1" "$3" "$4" backend/public/app "$KEYDIR/release-private.pem" "$HOME/pgowner-updates"
