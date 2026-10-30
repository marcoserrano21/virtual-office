#!/usr/bin/env bash
# Post a usage reading to the wall board.
#   usage.sh <percentLeft> <resetsAt ISO> [readAt ISO]
set -euo pipefail
if [[ -z "${OFFICE_URL:-}" || -z "${OFFICE_STATUS_TOKEN:-}" ]]; then
  f="${OFFICE_ENV_FILE:-$HOME/.config/virtual-office/env}"
  # shellcheck disable=SC1090
  [[ -r "$f" ]] && set -a && . "$f" && set +a
fi
[[ $# -ge 2 ]] || { echo "usage: usage.sh <percentLeft> <resetsAt ISO> [readAt ISO]" >&2; exit 2; }
: "${OFFICE_URL:?OFFICE_URL is not set}"
: "${OFFICE_STATUS_TOKEN:?OFFICE_STATUS_TOKEN is not set}"
[[ "$1" =~ ^[0-9]+(\.[0-9]+)?$ ]] || { echo "percentLeft must be a number" >&2; exit 2; }
[[ "$2" =~ ^[0-9T:.+Z-]+$ ]] || { echo "resetsAt must be ISO time" >&2; exit 2; }
read_at="${3:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"
body=$(printf '{"percentLeft":%s,"resetsAt":"%s","readAt":"%s"}' "$1" "$2" "$read_at")
printf 'header = "Authorization: Bearer %s"\n' "$OFFICE_STATUS_TOKEN" | curl -sS --fail-with-body --config - \
  -H 'content-type: application/json' --data-binary "$body" --max-time 15 "${OFFICE_URL%/}/api/usage"
echo
