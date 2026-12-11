// A reason code's params declared at runtime: each param's name, type and optionality, the one owner its TypeScript type derives from. See README.md#declared-params.

export type ParamType =
  | { readonly kind: 'text' }
  | { readonly kind: 'decimal'; readonly places: number }
  | { readonly kind: 'enum'; readonly values: readonly string[] };

export interface ParamDeclaration<T extends ParamType = ParamType, Opt extends boolean = boolean> {
  readonly type: T;
  readonly optional: Opt;
}

/** A code's params in the order its rows write them. */
export type ParamDeclarations = Readonly<Record<string, ParamDeclaration>>;

export function textParam(): ParamDeclaration<{ readonly kind: 'text' }, false> {
  return { type: { kind: 'text' }, optional: false };
}

/** A number written with exactly `places` decimal places. */
export function decimalParam(places: number): ParamDeclaration<{ readonly kind: 'decimal'; readonly places: number }, false> {
  if (!Number.isInteger(places) || places < 1) throw new Error(`a decimal param needs a positive whole number of places, not ${places}`);
  return { type: { kind: 'decimal', places }, optional: false };
}

export function enumParam<const V extends readonly string[]>(values: V): ParamDeclaration<{ readonly kind: 'enum'; readonly values: V }, false> {
  if (values.length === 0) throw new Error('an enum param needs at least one value');
  return { type: { kind: 'enum', values }, optional: false };
}

export function optional<T extends ParamType>(param: ParamDeclaration<T, false>): ParamDeclaration<T, true> {
  return { type: param.type, optional: true };
}

type ValueOf<T extends ParamType> = T extends { readonly kind: 'enum'; readonly values: readonly (infer V extends string)[] } ? V : string;

type RequiredNames<P extends ParamDeclarations> = { [K in keyof P]: P[K]['optional'] extends true ? never : K }[keyof P];
type OptionalNames<P extends ParamDeclarations> = Exclude<keyof P, RequiredNames<P>>;

/** The param object a row of a code declaring `P` carries. */
export type ParamValues<P extends ParamDeclarations> = Flat<
  { readonly [K in RequiredNames<P>]: ValueOf<P[K]['type']> } & { readonly [K in OptionalNames<P>]?: ValueOf<P[K]['type']> }
>;

type Flat<T> = { [K in keyof T]: T[K] };

const DECIMAL_PATTERNS = new Map<number, RegExp>();

function decimalPattern(places: number): RegExp {
  let pattern = DECIMAL_PATTERNS.get(places);
  if (pattern === undefined) {
    pattern = new RegExp(`^-?\\d+\\.\\d{${places}}$`);
    DECIMAL_PATTERNS.set(places, pattern);
  }
  return pattern;
}

function matches(type: ParamType, value: string): boolean {
  switch (type.kind) {
    case 'text': return true;
    case 'decimal': return decimalPattern(type.places).test(value);
    case 'enum': return type.values.includes(value);
    default: {
      const unmapped: never = type;
      throw new Error(`param type with no check: ${JSON.stringify(unmapped)}`);
    }
  }
}

/** `params` checked against `declared` and rebuilt in declaration order; throws naming `where` on an undeclared, missing or ill-typed param. */
export function declaredParams(
  declared: ParamDeclarations, params: Readonly<Record<string, string>>, where: string,
): Readonly<Record<string, string>> {
  for (const name of Object.keys(params)) {
    if (!Object.hasOwn(declared, name)) throw new Error(`${where}: param "${name}" is not declared`);
  }
  const ordered: Record<string, string> = {};
  for (const [name, param] of Object.entries(declared)) {
    const value = params[name];
    if (value === undefined) {
      if (!param.optional) throw new Error(`${where}: required param "${name}" is missing`);
      continue;
    }
    if (!matches(param.type, value)) throw new Error(`${where}: param "${name}" = "${value}" is not a ${JSON.stringify(param.type)}`);
    ordered[name] = value;
  }
  return ordered;
}
