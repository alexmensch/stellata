// A calendar date as committed files write it, `YYYY-MM-DD`: its type and its check. See README.md.

export type IsoDate = `${number}-${number}-${number}`;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const FEBRUARY = 2;

const isLeapYear = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** Checked by arithmetic: a `Date` per cell costs the SID ledger's million rows most of their parse. */
export function isIsoDate(text: string): text is IsoDate {
  const match = ISO_DATE_RE.exec(text);
  if (match === null) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > DAYS_IN_MONTH.length || day < 1) return false;
  return day <= DAYS_IN_MONTH[month - 1] + (month === FEBRUARY && isLeapYear(year) ? 1 : 0);
}
