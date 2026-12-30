import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { retryAfterMs } from './retry-after';

describe('retryAfterMs', () => {
  beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-12-29T21:00:00Z') }); });
  afterEach(() => { vi.useRealTimers(); });

  it('reads seconds, and an HTTP date as the time left until it', () => {
    expect(retryAfterMs('120')).toBe(120_000);
    expect(retryAfterMs('Tue, 29 Dec 2026 21:01:30 GMT')).toBe(90_000);
  });

  it('reads a wait past any date as longer than any pull waits', () => {
    expect(retryAfterMs('9'.repeat(400))).toBe(Infinity);
  });

  it('reads no header, one that is neither, no seconds and a past date as no wait', () => {
    for (const header of [null, 'soon', '0', 'Tue, 29 Dec 2026 20:59:00 GMT']) expect(retryAfterMs(header), String(header)).toBeUndefined();
  });
});
