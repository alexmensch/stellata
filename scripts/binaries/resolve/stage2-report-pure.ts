// Stage 2's build-log lines, read off the Stage2Result it returned.

import { count, countsListed } from '../build-log-pure';
import { BINDING_INTEGRITY_COUNT_KEYS, bindingIntegrityCounts } from './binding-audit/binding-audit-pure';
import { refusalTally, type Stage2Result } from './resolve-pairs';

export function stage2Report(result: Stage2Result): string[] {
  const rejected = refusalTally(result);
  const audit = bindingIntegrityCounts(result.verdicts);
  return [
    `ORB6 coordinate check: ${count(rejected.orb6_hip_off_coord)} ORB6 HIPs off the pair's WDS coordinate`,
    `sibling-identity rejections: ${count(rejected.manifest_hip_sibling_claimed)} manifest HIP sources SIMBAD gives another letter, `
      + `${count(rejected.ccdm_sibling_owned)} CCDM candidates owned by another letter, `
      + `${count(rejected.position_match_sibling_claimed)} manifest position matches onto a star another letter already binds, `
      + `${count(rejected.position_match_primary_source)} wide-pair secondary matches onto the star holding the primary's source, `
      + `${count(rejected.hip_of_disjoint_star)} HIPs whose star another letter holds, `
      + `${count(rejected.hip_manifest_elsewhere)} cross-walk HIPs the manifest binds to another component's source, `
      + `${count(rejected.hip_not_hipparcos_reference)} HIPs Hipparcos and Gaia place on another letter`,
    `seeded ${count(result.synthesizedSeeds.length)} synthesized-pair component bindings`,
    `binding-integrity audit (enforced): ${countsListed(Object.fromEntries(BINDING_INTEGRITY_COUNT_KEYS.map((k) => [k, audit[k]])))}`,
  ];
}
