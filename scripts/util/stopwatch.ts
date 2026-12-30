// Elapsed time for a step's log lines, off the monotonic clock, which states no date. See README.md.

/** Started now; each read is the whole milliseconds since, as `12ms`. */
export function stopwatch(): () => string {
  const started = performance.now();
  return () => `${(performance.now() - started).toFixed(0)}ms`;
}
