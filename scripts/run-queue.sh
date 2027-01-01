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

stop_group() {
  # Resent each pass: a bash forked an instant ago can drop a TERM while it resets the traps it inherited.
  for _ in $(seq 1 30); do
    kill -TERM -- "-$1" 2>/dev/null || return 0
    sleep 1
  done
  kill -KILL -- "-$1" 2>/dev/null || true
}

# Stops what the calling shell started under `set -m`. The job table holds a job from the moment it starts; a pid
# saved on the next line is still empty for a signal arriving in between, and that job would outlive its queue entry.
stop_jobs() {
  local group
  for group in $(jobs -p); do stop_group "$group"; done
}
