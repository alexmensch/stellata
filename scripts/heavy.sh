#!/usr/bin/env bash
# Runs <command…> once it holds one of HEAVY_SLOTS machine-wide slots, --landing first, then arrival order, and load is below the core count.
set -uo pipefail

landing=
[ "${1:-}" = --landing ] && { landing=1; shift; }
[ $# -gt 0 ] || { echo 'usage: heavy.sh [--landing] <command…>' >&2; exit 2; }
. "$(dirname "$0")/run-queue.sh"

queue=${HEAVY_DIR:-${TMPDIR:-/tmp}/stellata-heavy}
slots=${HEAVY_SLOTS:-2}
cores=${HEAVY_CORES:-$(getconf _NPROCESSORS_ONLN)}
poll_s=${HEAVY_POLL_S:-5}
load_wait_s=${HEAVY_LOAD_WAIT_S:-600}

load() {
  if [ -n "${HEAVY_LOAD_CMD:-}" ]; then sh -c "$HEAVY_LOAD_CMD"
  elif [ -r /proc/loadavg ]; then cut -d' ' -f1 /proc/loadavg
  else sysctl -n vm.loadavg | awk '{print $2}'
  fi
}

mkdir -p "$queue"
me=
child=
cleanup() {
  [ -n "$child" ] && stop_group "$child"
  [ -n "$me" ] && rm -f "$me"
}
trap 'cleanup; exit 143' TERM
trap 'cleanup; exit 130' INT
trap 'cleanup; exit 129' HUP

command_line=$*
waiting=waiting
waiting_landing=waiting-landing
running=running
# Sorts a landing ticket ahead of every nanosecond stamp.
landing_prefix=0
no_slot=10
load_high=11

state() { tail -n 1 "$1" 2>/dev/null; }

must_join_in_arrival_order() {
  local entry
  for entry in "$queue"/*; do
    case $(state "$entry") in
      "$waiting" | "$running") continue ;;
      "$waiting_landing") case ${entry##*/} in "$landing_prefix"*) continue ;; esac ;;
    esac
    queue_live "$entry" heavy.sh && return 0
  done
  return 1
}

enter() {
  local prefix= state=$waiting
  if [ -n "$landing" ]; then
    state=$waiting_landing
    # A ticket with no state is from a heavy.sh that counts only the names before its own:
    # one sorting in ahead of it could start while it runs unseen. A landing job that joined
    # behind one keeps its place, so later landing jobs join behind it in turn.
    if must_join_in_arrival_order; then
      echo 'heavy: --landing joins in arrival order: an older heavy.sh is queued, or a landing job that joined behind one' >&2
    else
      prefix=$landing_prefix
    fi
  fi
  queue_add "$queue" "$command_line"$'\n'"$state" "$prefix"
}

slot_free() {
  local n=0 behind= entry
  for entry in "$queue"/*; do
    [ "$entry" = "$me" ] && { behind=1; continue; }
    [ -n "$behind" ] && [ "$(state "$entry")" != "$running" ] && continue
    if ! queue_live "$entry" heavy.sh; then
      echo "heavy: clearing the dead holder ${entry##*.} ($(head -n 1 "$entry" 2>/dev/null))" >&2
      rm -f "$entry"
      continue
    fi
    # With slots free but load high, whoever polled first as load dips would start.
    [ "$(state "$entry")" = "$waiting_landing" ] && return 1
    n=$((n + 1))
    [ "$n" -ge "$slots" ] && return 1
  done
  return 0
}

claim() {
  slot_free || return "$no_slot"
  if ! awk -v l="$(load)" -v c="$cores" 'BEGIN { exit !(l < c) }'; then
    [ $((SECONDS - ${load_wait_start:-$SECONDS})) -ge "$load_wait_s" ] || return "$load_high"
    echo "heavy: load $(load) still at or above $cores after ${load_wait_s}s; running anyway" >&2
  fi
  printf '%s\n%s\n' "$command_line" "$running" > "$me"
}

me=$(queue_locked "$queue" enter) || { echo "heavy: cannot join the queue in $queue" >&2; exit 1; }

load_wait_start=
while :; do
  claimed=0
  queue_locked "$queue" claim || claimed=$?
  case $claimed in
    0) break ;;
    "$no_slot") load_wait_start= ;;
    "$load_high") load_wait_start=${load_wait_start:-$SECONDS} ;;
    *) echo "heavy: cannot claim a slot in $queue" >&2; cleanup; exit 1 ;;
  esac
  sleep "$poll_s"
done

echo "heavy: running $*" >&2
# Job control gives the command its own process group, so stop_group reaches every descendant.
set -m
"$@" &
child=$!
status=0
wait "$child" || status=$?
child=
rm -f "$me"
exit "$status"
