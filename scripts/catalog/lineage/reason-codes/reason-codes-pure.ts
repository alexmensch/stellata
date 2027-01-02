// Reason codes: each stage declares its own, closed and append-only; the committed list is generated from them. See README.md.

import type { LineageRole } from '../lineage-row-pure';
import type { ParamDeclarations, ParamValues } from './code-params-pure';
import { isIsoDate, type IsoDate } from '../../../util/iso-date-pure';

/** What a removal or re-bind does to the record's SID; `none` for every other code. */
export const CODE_EFFECTS = ['retire', 'park', 'merge', 'none'] as const;
export type CodeEffect = (typeof CODE_EFFECTS)[number];

export type CodeStatus =
  | { readonly kind: 'live' }
  | { readonly kind: 'retired'; readonly on: IsoDate }
  | { readonly kind: 'historical' };

export const LIVE = { kind: 'live' } as const satisfies CodeStatus;
export const HISTORICAL = { kind: 'historical' } as const satisfies CodeStatus;

export type Retired = Extract<CodeStatus, { kind: 'retired' }>;
export const retired = (on: IsoDate): Retired => ({ kind: 'retired', on });

/** Generic over its status and whether a line carries it, so a stage's count-block keys are known to the compiler. */
export interface CodeDeclaration<St extends CodeStatus = CodeStatus, OnRows extends boolean = boolean> {
  /** The day the author added the code. */
  readonly added: IsoDate;
  readonly description: string;
  readonly effect: CodeEffect;
  /** The one role every line carrying the code is written in. */
  readonly role: LineageRole;
  readonly status: St;
  /** False for an admission code, which no line carries. */
  readonly onRows: OnRows;
  /** The params every line carrying the code writes, checked and ordered by `stageRow`; absent on a retired code, or until the stage declares them. */
  readonly params?: ParamDeclarations;
}

/** A param name is a column name, and a name starting with a letter keeps object key order its declaration order. */
const PARAM_NAME = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

export function withParams<D extends CodeDeclaration, const P extends ParamDeclarations>(
  declaration: D, params: P,
): Omit<D, 'params'> & { readonly params: P } {
  for (const name of Object.keys(params)) {
    if (!PARAM_NAME.test(name)) throw new Error(`param "${name}" is not a lowercase snake_case word`);
  }
  return { ...declaration, params };
}

export function outcomeCode(added: IsoDate, description: string, effect?: CodeEffect): CodeDeclaration<typeof LIVE, true>;
export function outcomeCode<St extends CodeStatus>(added: IsoDate, description: string, effect: CodeEffect, status: St): CodeDeclaration<St, true>;
export function outcomeCode(added: IsoDate, description: string, effect: CodeEffect = 'none', status: CodeStatus = LIVE): CodeDeclaration {
  return { added, description, effect, role: 'outcome', status, onRows: true };
}

export function refusalCode(added: IsoDate, description: string): CodeDeclaration<typeof LIVE, true>;
export function refusalCode<St extends CodeStatus>(added: IsoDate, description: string, status: St): CodeDeclaration<St, true>;
export function refusalCode(added: IsoDate, description: string, status: CodeStatus = LIVE): CodeDeclaration {
  return { added, description, effect: 'none', role: 'refused', status, onRows: true };
}

/** A code that admits an object — a mint or reinstate event's code, a minted row's `route` — and is never a row's own code. Listed in the `outcome` role. */
export function admissionCode(added: IsoDate, description: string): CodeDeclaration<typeof LIVE, false> {
  return { added, description, effect: 'none', role: 'outcome', status: LIVE, onRows: false };
}

/** The branches of `D` a line can carry while live: a retired, historical or admission declaration is out. */
export type LiveBranch<D> = {
  [B in keyof D]: D[B] extends { readonly status: { readonly kind: 'retired' | 'historical' } } ? never
    : D[B] extends { readonly onRows: false } ? never : B
}[keyof D] & string;

export type StageCode<S extends string, B extends string> = `${S}.${B}`;

/** A snake_case tag as a code branch's dash-separated word. */
export type Kebab<T extends string> = T extends `${infer A}_${infer B}` ? `${A}-${Kebab<B>}` : T;

export function kebab<T extends string>(tag: T): Kebab<T> {
  return tag.replaceAll('_', '-') as Kebab<T>;
}

/** The dates of a set computed at run time, whose type spells tags it does not hold: the compiler cannot match the two, so a tag with no date, or a date with no tag, throws. */
export function exactDates<T extends string>(tags: readonly T[], added: Readonly<Partial<Record<T, IsoDate>>>): Readonly<Record<T, IsoDate>> {
  const undated = tags.filter((tag) => added[tag] === undefined);
  const unused = Object.keys(added).filter((tag) => !(tags as readonly string[]).includes(tag));
  if (undated.length > 0) throw new Error(`no added date for ${undated.join(', ')}`);
  if (unused.length > 0) throw new Error(`an added date for ${unused.join(', ')}, which the set does not hold`);
  return added as Readonly<Record<T, IsoDate>>;
}

/** Codes built from a list, each branch typed and every declaration's own type, its params included, kept. */
export function codeEntries<const B extends string, D extends CodeDeclaration>(entries: readonly (readonly [B, D])[]): Record<B, D> {
  return Object.fromEntries(entries) as Record<B, D>;
}

/** One code per tag of a closed set, each branch `prefix` plus the tag in dashes. `added` dates every tag, so one the set gains later states its own. */
export function taggedCodes<T extends string, P extends string, D extends CodeDeclaration>(
  prefix: P, tags: readonly T[], added: Readonly<Record<NoInfer<T>, IsoDate>>, declare: (added: IsoDate, tag: T) => D,
): Record<`${P}${Kebab<T>}`, D> {
  return codeEntries(tags.map((tag) => [`${prefix}${kebab(tag)}`, declare(added[tag], tag)] as const));
}

export interface StageCodes<
  B extends string, S extends string = string, L extends B = B,
  D extends Readonly<Record<B, CodeDeclaration>> = Readonly<Record<B, CodeDeclaration>>,
> {
  readonly stage: S;
  readonly declarations: D;
  /** Every full code, in declaration order. */
  readonly codes: readonly StageCode<S, B>[];
  /** The live codes a line can carry, in declaration order: the keys a stage's count block carries. */
  readonly live: readonly StageCode<S, L>[];
  code(branch: B): StageCode<S, B>;
  /** A live branch's code, typed as a key of the stage's count block; throws for a branch not declared live. */
  liveCode(branch: L): StageCode<S, L>;
  has(code: string): boolean;
  /** Whether a line may carry one of the stage's codes: false for an admission code; throws for any other code. */
  onRows(code: string): boolean;
  /** The declared role of one of the stage's codes; throws for any other code. */
  roleOf(code: string): LineageRole;
  /** The params one of the stage's codes declares, undefined while it declares none; throws for any other code. */
  declaredParams(code: string): ParamDeclarations | undefined;
}

/** Whether every live code of `C` a line can carry declares its params, decided by the stage alone so a generic branch still resolves. */
export type DeclaresAllParams<C> =
  C extends { readonly declarations: infer D } ? D[LiveBranch<D> & keyof D] extends { readonly params: ParamDeclarations } ? true : false : false;

/** The param object a row of branch `B` of `C` carries, derived from its declaration. */
export type CodeParams<C, B extends string> =
  C extends { readonly declarations: infer D }
    ? B extends keyof D ? D[B] extends { readonly params: infer P extends ParamDeclarations } ? ParamValues<P> : never : never
    : never;

/** The live branches of a stage's codes. */
export type LiveBranchOf<C> = C extends StageCodes<string, string, infer L> ? L : never;

/** A stage's count block: one count per live code a line can carry. */
export type StageCounts<C> = Readonly<Record<C extends { readonly live: readonly (infer K extends string)[] } ? K : never, number>>;

/** A count block read by live branch: `codeCount(codes, counts)('v.none')`. */
export function codeCount<B extends string, S extends string, L extends B>(
  codes: StageCodes<B, S, L>, counts: Readonly<Record<StageCode<S, NoInfer<L>>, number>>,
): (branch: L) => number {
  return (branch) => counts[codes.liveCode(branch)];
}

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)*$/;

export function stageCodes<D extends Record<string, CodeDeclaration>, S extends string = string>(
  stage: S, declarations: D,
): StageCodes<keyof D & string, S, LiveBranch<D>, D> {
  type B = keyof D & string;
  if (!NAME.test(stage) || stage.includes('.')) throw new Error(`lineage stage "${stage}" is not a lowercase word`);
  const full = new Map<string, StageCode<S, B>>();
  const declared = new Map<string, CodeDeclaration>();
  for (const [branch, d] of Object.entries<CodeDeclaration>(declarations)) {
    if (!NAME.test(branch)) throw new Error(`${stage}: code branch "${branch}" is not lowercase dotted words`);
    if (d.description.trim() === '' || /[\t\n\r]/.test(d.description)) {
      throw new Error(`${stage}.${branch}: a code needs a one-line description`);
    }
    if (!isIsoDate(d.added)) throw new Error(`${stage}.${branch}: added "${d.added}" is not a date`);
    if (d.status.kind === 'retired' && !(isIsoDate(d.status.on) && d.status.on >= d.added)) {
      throw new Error(`${stage}.${branch}: retired "${d.status.on}" is not a date on or after ${d.added}`);
    }
    full.set(branch, `${stage}.${branch as B}`);
    declared.set(`${stage}.${branch}`, d);
  }
  const declarationOf = (code: string): CodeDeclaration => {
    const d = declared.get(code);
    if (d === undefined) throw new Error(`${stage}: "${code}" is not a declared code`);
    return d;
  };
  const codes = [...full.values()];
  const known = new Set<string>(codes);
  const live = [...full]
    .filter(([branch]) => declarations[branch].status.kind === 'live' && declarations[branch].onRows)
    .map(([, code]) => code as StageCode<S, LiveBranch<D>>);
  const liveSet = new Set<string>(live);
  return {
    stage,
    declarations,
    codes,
    live,
    code: (branch) => {
      const code = full.get(branch);
      if (code === undefined) throw new Error(`${stage}: "${branch}" is not a declared code branch`);
      return code;
    },
    liveCode: (branch) => {
      const code = full.get(branch);
      if (code === undefined || !liveSet.has(code)) throw new Error(`${stage}: "${branch}" is not a live code branch`);
      return code as StageCode<S, LiveBranch<D>>;
    },
    has: (code) => known.has(code),
    roleOf: (code) => declarationOf(code).role,
    onRows: (code) => declarationOf(code).onRows,
    declaredParams: (code) => declarationOf(code).params,
  };
}

export function codeEffects(stages: readonly StageCodes<string>[]): ReadonlyMap<string, CodeEffect> {
  return new Map(stages.flatMap((codes) => Object.entries(codes.declarations)
    .map(([branch, d]) => [codes.code(branch), d.effect] as const)));
}
