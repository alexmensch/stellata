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

/** Free text, never empty: a param with no value is declared optional and left out. */
export function textParam(): ParamDeclaration<{ readonly kind: 'text' }, false> {
  return { type: { kind: 'text' }, optional: false };
}

/** The one declaration under each name, in order. */
export function paramPerName<const K extends string, D extends ParamDeclaration>(names: readonly K[], param: D): { readonly [N in K]: D } {
  return Object.fromEntries(names.map((name) => [name, param])) as { readonly [N in K]: D };
}

/** A required text param per name, in order. */
export function textParams<const K extends string>(...names: readonly K[]) {
  return paramPerName(names, textParam());
}

/** An optional text param per name, in order. */
export function optionalTexts<const K extends string>(...names: readonly K[]) {
  return paramPerName(names, optional(textParam()));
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
export type OptionalNames<P extends ParamDeclarations> = Exclude<keyof P, RequiredNames<P>>;

/** The param object a row of a code declaring `P` carries: no key at all where it declares none, which `{}` would not say. */
export type ParamValues<P extends ParamDeclarations> = [keyof P] extends [never] ? Record<string, never> : Flat<
  { readonly [K in RequiredNames<P>]: ValueOf<P[K]['type']> } & { readonly [K in OptionalNames<P>]?: ValueOf<P[K]['type']> }
>;

type Flat<T> = { [K in keyof T]: T[K] };

interface CompiledParam {
  readonly name: string;
  readonly optional: boolean;
  readonly type: ParamType;
  readonly accepts: (value: string) => boolean;
}

function checker(type: ParamType): (value: string) => boolean {
  switch (type.kind) {
    case 'text': return (value) => value !== '';
    case 'decimal': {
      const pattern = new RegExp(`^-?\\d+\\.\\d{${type.places}}$`);
      return (value) => pattern.test(value);
    }
    case 'enum': {
      const values = new Set(type.values);
      return (value) => values.has(value);
    }
    default: {
      const unmapped: never = type;
      throw new Error(`param type with no check: ${JSON.stringify(unmapped)}`);
    }
  }
}

const COMPILED = new WeakMap<ParamDeclarations, readonly CompiledParam[]>();

function compiled(declared: ParamDeclarations): readonly CompiledParam[] {
  let params = COMPILED.get(declared);
  if (params === undefined) {
    params = Object.entries(declared).map(([name, p]) => ({ name, optional: p.optional, type: p.type, accepts: checker(p.type) }));
    COMPILED.set(declared, params);
  }
  return params;
}

/** `params` checked against `declared` and rebuilt in declaration order; throws naming `where()` on an undeclared, missing or ill-typed param. */
export function declaredParams(
  declared: ParamDeclarations, params: Readonly<Record<string, string>>, where: () => string,
): Readonly<Record<string, string>> {
  const ordered: Record<string, string> = {};
  for (const param of compiled(declared)) {
    const value = params[param.name];
    if (value === undefined) {
      if (!param.optional) throw new Error(`${where()}: required param "${param.name}" is missing`);
      continue;
    }
    if (!param.accepts(value)) throw new Error(`${where()}: param "${param.name}" = "${value}" is not a ${JSON.stringify(param.type)}`);
    ordered[param.name] = value;
  }
  for (const name in params) {
    if (!Object.hasOwn(declared, name)) throw new Error(`${where()}: param "${name}" is not declared`);
  }
  return ordered;
}
