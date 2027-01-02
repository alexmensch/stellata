#!/usr/bin/env bash
# Stops every older build:seed in this checkout, pushes the beads database, then runs `worktree:include` and `build:data --verify-committed`, the latter through heavy.sh's gate.
set -euo pipefail
# Job control gives each job its own process group, which stop_group needs to signal it without signalling this script.
set -m

cd "$(dirname "$0")/.."
. scripts/run-queue.sh
runs=build/build-seed
SYNC_FAILED=75
SYNC_TIMEOUT_S=${SYNC_TIMEOUT_S:-300}
mkdir -p "$runs"
me=

stop_run() {
  stop_jobs
  if [ -n "$me" ]; then rm -f "$me"; fi
}
trap 'stop_run; echo "build:seed: superseded by a newer build:seed"; exit 0' TERM
trap 'stop_run; exit 130' INT
trap 'stop_run; exit 129' HUP

# Register before scanning: of two concurrent runs, at least one then sees the other.
me=$(queue_locked "$runs" queue_add "$runs" '')
ticket=${me##*/}
ticket=${ticket%.*}
for entry in "$runs"/*; do
  [ "$entry" = "$me" ] && continue
  name=${entry##*/}
  pid=${name##*.}
  if ! queue_live "$entry" build-seed.sh; then
    rm -f "$entry"
  elif [ "${name%.*}" -gt "$ticket" ]; then
    rm -f "$me"
    echo "build:seed: superseded by a newer build:seed"
    exit 0
  else
    echo "build:seed: stopping the older build:seed ($pid)"
    kill -TERM "$pid" 2>/dev/null || true
    while kill -0 "$pid" 2>/dev/null; do sleep 1; done
  fi
done

timeout -k 10 "$SYNC_TIMEOUT_S" bd dolt push &
synced=0
wait $! || synced=$?

{ pnpm run worktree:include && bash scripts/heavy.sh pnpm run build:data --verify-committed; } &
status=0
wait $! || status=$?
rm -f "$me"
if [ "$synced" != 0 ]; then
  echo "build:seed: beads sync failed: bd dolt push exited $synced"
  [ "$status" != 0 ] || status=$SYNC_FAILED
fi
exit "$status"
