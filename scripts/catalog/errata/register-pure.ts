// The register: every erratum with its verdict, and the rules that hold the two together. See /data/errata/README.md#what-fails-the-build.

import { CATALOGUES, erratumId, parseErratumId, readingText, type CatalogueColumn, type Erratum, type Reading } from './erratum-pure';
import { statusOf, type Status, type Verdict } from './verdicts-pure';

export type RegisterRow = Erratum & {
  readonly id: string;
  readonly status: Status;
  readonly verifiedAgainst: string | null;
};

/** What a held table prints for an object, by `<catalogue>/<column>`. */
export type HeldCells = ReadonlyMap<CatalogueColumn, (object: string) => Reading>;

const sameReading = (a: Reading, b: Reading): boolean => new Set([...a, ...b]).size === new Set(a).size && new Set(a).size === new Set(b).size;

function unprinted(errata: readonly Erratum[], held: HeldCells): string[] {
  return errata.flatMap((e) => {
    const cells = held.get(`${e.catalogue}/${e.column}` as CatalogueColumn)?.(e.object);
    if (cells === undefined || e.printed === null || sameReading(cells, e.printed)) return [];
    return [`${erratumId(e)}: the catalogue no longer prints ${readingText(e.printed)} (it prints ${readingText(cells)}): close the entry in ${e.statedIn}`];
  });
}

function duplicates(errata: readonly Erratum[]): string[] {
  const held = new Map<string, string>();
  return errata.flatMap((e) => {
    const id = erratumId(e);
    const first = held.get(id);
    held.set(id, first ?? e.statedIn);
    return first === undefined ? [] : [`${id} is stated in ${first} and again in ${e.statedIn}`];
  });
}

/** Why a verdict does not stand, by the errata its error has. */
function unsound(verdict: Verdict, errata: readonly Erratum[], papers: ReadonlyMap<string, string>): string[] {
  const { id, verified, sent, outcome } = verdict;
  const own = errata.find((e) => erratumId(e) === id);
  const out: string[] = [];
  if (own === undefined && outcome === null) {
    out.push(sent === null ? `${id}: no correction states this error; remove its verdict`
      : `${id} was reported and its correction is gone: say whether it was fixed or withdrawn`);
  }
  if (own !== undefined && outcome?.kind === 'fixed') {
    out.push(`${id} is marked fixed, and ${own.statedIn} still corrects it: re-pull the catalogue and remove the correction`);
  }
  if (verified === null) return out;
  const carriers = own === undefined ? [parseErratumId(id)] : errata.filter((e) => e.error === own.error);
  if (!papers.has(verified.against)) out.push(`${id}: verified against "${verified.against}", no key of the citation index`);
  const carrier = carriers.find((c) => CATALOGUES[c.catalogue].paper === verified.against);
  if (carrier !== undefined) {
    out.push(`${id}: verified against ${verified.against}, which is ${CATALOGUES[carrier.catalogue].name} itself and prints the error`);
  }
  return out;
}

export function buildRegister(
  errata: readonly Erratum[], verdicts: readonly Verdict[], papers: ReadonlyMap<string, string>, held: HeldCells,
): RegisterRow[] {
  const problems = [
    ...duplicates(errata),
    ...unprinted(errata, held),
    ...verdicts.flatMap((v) => unsound(v, errata, papers)),
  ];
  if (problems.length > 0) throw new Error(`The errata register does not hold together (data/errata/README.md):\n${problems.map((p) => `  ${p}`).join('\n')}`);
  const byId = new Map(verdicts.map((v) => [v.id, v]));
  return errata.map((e) => {
    const id = erratumId(e);
    const verdict = byId.get(id);
    return { ...e, id, status: statusOf(verdict), verifiedAgainst: verdict?.verified?.against ?? null };
  });
}
