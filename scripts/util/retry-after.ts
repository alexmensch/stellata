// The wait a `Retry-After` header asks for: the one place a pull reads the wall clock to wait, handing out a duration and never a date. See README.md.

/** Milliseconds from now, for a header in seconds or as an HTTP date; `undefined` when it asks for no wait or is neither. */
export function retryAfterMs(header: string | null): number | undefined {
  if (header === null) return undefined;
  const ms = /^\s*\d+\s*$/.test(header) ? Number(header) * 1_000 : Date.parse(header) - Date.now();
  return ms > 0 ? ms : undefined;
}
