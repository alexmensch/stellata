// The TYCs the manifest and IV/25 mention: refresh:tycho2's request with the re-keyed corrections' entries and the manifest's HIPs added, and refresh:simbad-tyc-hd's with the pair rule's entries added. See README.md#the-request-set.

import { TYC2_HD_CORRECTIONS } from '../../catalog/classic-ids/crossed-hd/tyc2-hd-corrections-source';
import { TYC2_HD } from '../../catalog/classic-ids/tyc2-hd-source';
import { MEMBERSHIP_MANIFEST } from '../../catalog/membership/membership-manifest-tsv';
import { pairRuleTycs } from '../../catalog/membership/merge-derivation/pair-rule/pair-rule-pure';
import { TYCHO2 } from '../../catalog/tycho2-source';
import { artifactRows } from '../../util/sources/source';
import { parseTyc, tycho2Request, type Tyc, type Tycho2Inputs, type Tycho2PullInputs } from './tycho2-pure';

function tycsOf(file: string, cells: readonly string[]): Tyc[] {
  return cells.map((cell): Tyc => {
    const tyc = parseTyc(cell);
    if (tyc === null) throw new Error(`${file}: ${cell} is not a TYC`);
    return tyc;
  });
}

export function tycInputs(
  manifest: readonly { tyc: string | null }[], asked: readonly string[], askedFrom: Tycho2Inputs['requestFrom'],
): Tycho2Inputs {
  return {
    request: tycho2Request(manifest.map((record) => record.tyc), tycsOf(TYC2_HD.file, asked)),
    requestFrom: [MEMBERSHIP_MANIFEST, TYC2_HD, ...askedFrom],
  };
}

const iv25Tycs = (): string[] => TYC2_HD.read().map((row) => row.tyc);

/** The entries IV/25 prints a re-keyed HD on, which only the correction names. */
const rekeyedFromTycs = (): string[] => TYC2_HD_CORRECTIONS.read().flatMap((c) => (c.op === 'rekey' ? [c.printedOn] : []));

/** README.md#the-request-set */
export const readTycRequest = (): Tycho2Inputs => tycInputs(
  [...artifactRows(MEMBERSHIP_MANIFEST)],
  pairRuleTycs(iv25Tycs(), TYCHO2.read()),
  [TYCHO2],
);

export function readTycho2Inputs(): Tycho2PullInputs {
  const manifest = [...artifactRows(MEMBERSHIP_MANIFEST)];
  const hips = new Set<number>();
  for (const record of manifest) if (record.hip !== null) hips.add(record.hip);
  return { ...tycInputs(manifest, [...iv25Tycs(), ...rekeyedFromTycs()], []), hips };
}
