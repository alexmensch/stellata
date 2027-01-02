// Runs a step's stages in order, each handed only what the one before it returned. See README.md#a-step-is-a-chain-of-stages.

type Stage = (handOff: never) => unknown;

type HandOff<S> = S extends (handOff: never) => infer O ? Awaited<O> : never;
type Reads<S> = S extends (handOff: infer I) => unknown ? I : never;

/** `Next` itself when it takes what `Prev` returns and declares every field of it; otherwise a type naming the fields at fault. */
type Follows<Prev, Next> = [HandOff<Prev>] extends [Reads<Next>]
  ? [Exclude<keyof HandOff<Prev>, keyof Reads<Next>>] extends [never]
    ? Next
    : { readonly heldButNotDeclared: Exclude<keyof HandOff<Prev>, keyof Reads<Next>> }
  : { readonly notHandedOn: Reads<Next> };

type Chained<S extends readonly unknown[]> = S extends readonly [infer A, infer B, ...infer Rest]
  ? [A, ...Chained<[Follows<A, B>, ...Rest]>]
  : S;

type Last<S extends readonly unknown[]> = S extends readonly [...unknown[], infer L] ? L : never;

/** Resolves to the last stage's hand-off; every earlier one is unreachable once the stage that read it returns. */
export async function stageChain<const S extends readonly [() => unknown, ...Stage[]]>(
  ...stages: S & Chained<S>
): Promise<HandOff<Last<S>>> {
  const [first, ...rest] = stages as unknown as readonly [() => unknown, ...((handOff: unknown) => unknown)[]];
  let handOff = await first();
  for (const stage of rest) handOff = await stage(handOff);
  return handOff as HandOff<Last<S>>;
}
