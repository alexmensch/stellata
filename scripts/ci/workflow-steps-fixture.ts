// Reads the steps of a workflow or composite action as text, for the tests that pin them.

/** Each step of a list whose dashes sit `indent` spaces in: 6 in a workflow job, 4 in a composite action. */
export const stepsOf = (text: string, indent: number): string[] => text.split(new RegExp(`^ {${indent}}- `, 'm')).slice(1);

export function only<T>(matches: readonly T[]): T {
  if (matches.length !== 1) throw new Error(`expected exactly one match, got ${matches.length}`);
  return matches[0];
}

export const stepWhere = (steps: readonly string[], pattern: RegExp): string => only(steps.filter((step) => pattern.test(step)));

/** The value of a step's `key: value` line, or null where it has none. */
export const field = (step: string, key: string): string | null => step.match(new RegExp(`^\\s*${key}: (.+)$`, 'm'))?.[1].trim() ?? null;

/** Each job of a workflow by id. */
export const jobsOf = (text: string): Map<string, string> =>
  new Map(text.split(/^jobs:$/m)[1].split(/^ {2}(?=[\w-]+:$)/m).slice(1).map((job) => [job.slice(0, job.indexOf(':')), job]));
