import { describe, expect, it } from 'vitest';

import { isIsoDate } from './iso-date-pure';

describe('isIsoDate', () => {
  it('takes a calendar day written in full', () => {
    expect(['2026-12-29', '2024-02-29'].map(isIsoDate)).toEqual([true, true]);
  });

  it('holds each month to its own length, in common, leap and century years', () => {
    const daysHeld = (year: number) => Array.from({ length: 14 }, (_, month) => Array.from({ length: 33 }, (_, day) => day)
      .filter((day) => isIsoDate(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`)).length);
    expect(daysHeld(2025)).toEqual([0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31, 0]);
    expect([2024, 2000, 1900].map((year) => daysHeld(year)[2])).toEqual([29, 29, 28]);
  });

  it('refuses a short form, a time, and a day the calendar does not hold', () => {
    expect(['2026-1-2', '2026-12-29T00:00:00Z', '', '2026-13-01', '2026-02-30', '2025-02-29'].map(isIsoDate))
      .toEqual([false, false, false, false, false, false]);
  });
});
