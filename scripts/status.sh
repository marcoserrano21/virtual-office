#!/usr/bin/env bash
# Push a bot status to the office.
#   status.sh <botId> <working|waiting|blocked|error|done|idle> "<short line>" ["meeting:<botId>,<botId>" | "handoff:<botId>" | "blockedOn:<botId>"]
# The 4th argument is optional (1.5.0). Leave it off and nothing changes from 1.4.
# Phase 1: state blocked means stuck on another bot, not on Marco. It needs blockedOn:<botId>
# naming who (the server answers 400 without it), and blockedOn only goes with blocked.
# Reads OFFICE_URL and OFFICE_STATUS_TOKEN from the environment. If they are not
# set, it sources ~/.config/virtual-office/env (or $OFFICE_ENV_FILE) if present.
# The token goes through a curl config on stdin, so it never shows up in ps.
set -euo pipefail

if [[ -z "${OFFICE_URL:-}" || -z "${OFFICE_STATUS_TOKEN:-}" ]]; then
  f="${OFFICE_ENV_FILE:-$HOME/.config/virtual-office/env}"
  # shellcheck disable=SC1090
  [[ -r "$f" ]] && set -a && . "$f" && set +a
fi

if [[ $# -lt 2 ]]; then
  echo "usage: status.sh <botId> <working|waiting|blocked|error|done|idle> \"<short line>\" [meeting:<botId>,<botId>|handoff:<botId>|blockedOn:<botId>]" >&2
  echo "       blocked needs blockedOn:<botId> as the 4th argument" >&2
  exit 2
fi
: "${OFFICE_URL:?OFFICE_URL is not set}"
: "${OFFICE_STATUS_TOKEN:?OFFICE_STATUS_TOKEN is not set}"

bot="$1"; state="$2"; line="${3:-}"; with="${4:-}"
case "$state" in working|waiting|blocked|error|done|idle) ;; *) echo "bad state: $state" >&2; exit 2 ;; esac

json_escape() {
  local s="$1"
  s="${s//\\/\\\\}"; s="${s//\"/\\\"}"
  s="${s//$'\n'/ }"; s="${s//$'\r'/ }"; s="${s//$'\t'/ }"
  printf '%s' "$s"
}

# with: bot ids only, checked again by the server against the roster
if [[ -n "$with" && ! "$with" =~ ^((meeting|handoff|blockedOn|blockedon):)?[A-Za-z0-9-]+(,[A-Za-z0-9-]+)*$ ]]; then
  echo "bad with: use meeting:<botId>,<botId>, handoff:<botId> or blockedOn:<botId>" >&2; exit 2
fi
if [[ "$with" =~ ^[Bb]locked[Oo]n: && "$state" != "blocked" ]]; then
  echo "blockedOn only goes with state blocked" >&2; exit 2
fi
if [[ "$state" == "blocked" && ! "$with" =~ ^[Bb]locked[Oo]n: ]]; then
  echo "state blocked needs a 4th argument blockedOn:<botId> naming who you're stuck on" >&2; exit 2
fi

if [[ -n "$with" ]]; then
  body=$(printf '{"botId":"%s","state":"%s","line":"%s","with":"%s"}' "$(json_escape "$bot")" "$state" "$(json_escape "$line")" "$with")
else
  body=$(printf '{"botId":"%s","state":"%s","line":"%s"}' "$(json_escape "$bot")" "$state" "$(json_escape "$line")")
fi

printf 'header = "Authorization: Bearer %s"\n' "$OFFICE_STATUS_TOKEN" | curl -sS --fail-with-body \
  --config - \
  -H 'content-type: application/json' \
  --data-binary "$body" \
  --max-time 15 \
  "${OFFICE_URL%/}/api/status"
echo
