// A calendar date as committed files write it, `YYYY-MM-DD`: its type and its check. See README.md.

export type IsoDate = `${number}-${number}-${number}`;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(text: string): text is IsoDate {
  if (!ISO_DATE_RE.test(text)) return false;
  const day = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text);
}
