// How a pull's requests fail and how often a service is asked again: the error classes, the waits, `withRetry`. See README.md.

export interface RetryDeps {
  readonly sleep: (ms: number) => Promise<void>;
  /** Elapsed milliseconds, off a clock that never runs back and states no date. */
  readonly now: () => number;
  readonly log: (line: string) => void;
}

/** A wait a service asked for. */
export interface AskedWait {
  readonly forMs: number;
  /** When it ends, on `RetryDeps.now`'s clock. */
  readonly untilMs: number;
}

export const askedWait = (forMs: number, nowMs: number): AskedWait => ({ forMs, untilMs: nowMs + forMs });

/** More rows than the query's limit: permanent, since every mirror truncates the same query alike. */
export class TapOverflow extends Error {
  override name = 'TapOverflow';
}

/** The archive refused the query itself, or the reply is not one a retry can change. */
export class TapRefused extends Error {
  override name = 'TapRefused';
}

export class TapTransient extends Error {
  override name = 'TapTransient';
  readonly askedWait: AskedWait | undefined;

  constructor(private readonly refusal: string, askedWait?: AskedWait) {
    super(askedWait === undefined ? refusal : `${refusal} (asks for no request for ${Math.ceil(askedWait.forMs / 1_000)} s)`);
    this.askedWait = askedWait;
  }

  /** This refusal, of its own class, stating what is left of its wait; `undefined` once the wait is over. */
  stillAsking(nowMs: number): TapTransient | undefined {
    const leftMs = this.askedWait === undefined ? 0 : this.askedWait.untilMs - nowMs;
    return leftMs > 0 ? new (this.constructor as typeof TapTransient)(this.refusal, askedWait(leftMs, nowMs)) : undefined;
  }
}

export class TapQueueFull extends TapTransient {
  override name = 'TapQueueFull';
}

/** The service gave up on a query it took: one of fewer ids may still answer. */
export class TapTimedOut extends TapTransient {
  override name = 'TapTimedOut';
}

export const TOO_MANY_REQUESTS = 429;

/** A plain file's reply unless it is a 200: a 5xx or a 429 is transient, any other status refused. */
export function assertFileAnswered(url: string, { status, askedWait }: { readonly status: number; readonly askedWait?: AskedWait }): void {
  if (status === 200) return;
  const report = `${url}: HTTP ${status}`;
  if (status >= 500 || status === TOO_MANY_REQUESTS) throw new TapTransient(report, askedWait);
  throw new TapRefused(report);
}

/** A `TapQueueFull`'s schedule: README.md#schedules. */
export const QUEUE_FULL_DELAYS_MS: readonly number[] = [2_000, 4_000, 8_000, 16_000, 32_000, 60_000, ...Array<number>(4).fill(120_000)];

export const fatal = (err: unknown): boolean => err instanceof TapRefused || err instanceof TapOverflow;
const totalMs = (delaysMs: readonly number[]): number => delaysMs.reduce((total, ms) => total + ms, 0);
export const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** The most a wait is lengthened by, as a share of it: README.md#waits. */
export const RETRY_SPREAD = 0.2;

/** `ms` lengthened by `random` (0 to 1) of the spread; never shortened, so no service is asked sooner than it said. */
export const spreadWait = (ms: number, random: number): number => ms * (1 + RETRY_SPREAD * random);

/** The longest a service's `Retry-After` stretches one call's waits to in all: README.md#waits. */
export const LONGEST_ASKED_WAIT_MS = 600_000;
/** A schedule adding up to this or more is announced in the log when its first wait starts. */
const LONG_SCHEDULE_MS = 60_000;

/**
 * `run`, again until it answers, after the next delay of the schedule `delaysFor` its error or the longer wait the
 * service asked for. Each schedule counts its own tries, under one limit on the call's waits. An error `final`
 * accepts is thrown at once.
 */
export async function withRetry<T>(
  run: () => Promise<T>, delaysFor: (err: unknown) => readonly number[], { sleep, now, log }: RetryDeps,
  final: (err: unknown) => boolean = fatal,
): Promise<T> {
  const tries = new Map<readonly number[], number>();
  let waitedMs = 0;
  for (;;) {
    try {
      return await run();
    } catch (err) {
      if (final(err)) throw err;
      const delaysMs = delaysFor(err);
      const tried = tries.get(delaysMs) ?? 0;
      if (tried >= delaysMs.length) throw err;
      tries.set(delaysMs, tried + 1);
      const askedMs = err instanceof TapTransient && err.askedWait !== undefined ? err.askedWait.untilMs - now() : 0;
      const waitMs = Math.max(delaysMs[tried], askedMs);
      waitedMs += waitMs;
      if (waitedMs > Math.max(LONGEST_ASKED_WAIT_MS, totalMs([...tries.keys()].flat()))) throw err;
      const longestMs = spreadWait(totalMs(delaysMs), 1);
      if (tried === 0 && longestMs >= LONG_SCHEDULE_MS) log(`  ${errorText(err)}: retrying for up to ${Math.round(longestMs / 60_000)} minutes`);
      if (waitMs > delaysMs[tried]) log(`  ${errorText(err)}: waiting ${Math.ceil(waitMs / 1_000)} s, as it asks`);
      await sleep(waitMs);
    }
  }
}
