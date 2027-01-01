# Sourced by heavy.sh and build-seed.sh: ticket files named [prefix]<start ns>.<pid>, their lock and liveness, and stopping a process group.

# Runs <command…> in a subshell holding the queue's file lock. python locks the subshell's own descriptor,
# so the kernel releases it when the subshell exits, however it exits.
queue_locked() {
  local queue=$1
  shift
  (
    python3 -c 'import fcntl; fcntl.flock(9, fcntl.LOCK_EX)' || exit 1
    "$@"
  ) 9> "$queue/.lock"
}

# Call under queue_locked: the stamp is taken and the ticket written under one lock, so tickets with the same prefix appear in the order their names sort.
queue_add() {
  local queue=$1 content=$2 prefix=${3:-} stamp path
  stamp=$(python3 -c 'import time; print(time.time_ns())') || return 1
  path="$queue/$prefix$stamp.$$"
  printf '%s\n' "$content" > "$path" && echo "$path"
}

queue_live() {
  local name=${1##*/}
  grep -q "$2" <<< "$(ps -o command= -p "${name##*.}" 2>/dev/null)"
}

# Prints the process groups <$@>, and every group their members' descendants are in.
groups_under() {
  ps -axo pid=,ppid=,pgid= | awk -v roots="$*" '
    BEGIN { n = split(roots, list, " "); for (i = 1; i <= n; i++) root[list[i]] = 1 }
    { group[$1] = $3; parent[$1] = $2; if ($3 in root) under[$1] = 1 }
    END {
      do {
        grew = 0
        for (pid in parent) if (!(pid in under) && (parent[pid] in under)) { under[pid] = 1; grew = 1 }
      } while (grew)
      for (pid in under) found[group[pid]] = 1
      for (g in found) print g
    }'
}

# heavy.sh and pnpm each run their command in a group of its own, and an orphan no longer names its parent:
# so the groups are listed before each signal, and one found stays on the list until it is gone.
stop_group() {
  local live=$1 listed group
  # Resent each pass: a bash forked an instant ago can drop a TERM while it resets the traps it inherited.
  for _ in $(seq 1 "${STOP_WAIT_S:-30}"); do
    listed=$(groups_under $live)
    live=
    for group in $listed; do
      if kill -TERM -- "-$group" 2>/dev/null; then live="$live $group"; fi
    done
    [ -n "$live" ] || return 0
    sleep 1
  done
  for group in $(groups_under $live); do kill -KILL -- "-$group" 2>/dev/null || true; done
}

# Stops what the calling shell started under `set -m`. The job table holds a job from the moment it starts; a pid
# saved on the next line is still empty for a signal arriving in between, and that job would outlive its queue entry.
stop_jobs() {
  local group
  for group in $(jobs -p); do stop_group "$group"; done
}
