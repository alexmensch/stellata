import { describe, expect, it } from 'vitest';

import { isIsoDate } from './iso-date-pure';

describe('isIsoDate', () => {
  it('takes a calendar day written in full', () => {
    expect(['2026-12-29', '2024-02-29'].map(isIsoDate)).toEqual([true, true]);
  });

  it('refuses a short form, a time, and a day the calendar does not hold', () => {
    expect(['2026-1-2', '2026-12-29T00:00:00Z', '', '2026-13-01', '2026-02-30', '2025-02-29'].map(isIsoDate))
      .toEqual([false, false, false, false, false, false]);
  });
});
