// Loads the frozen primary tables AT-HYG merged, for the primaries audit and
// the membership manifest build. See README.md#the-primaries-audit.

import { WGSN_DESIGNATIONS } from '../naming/wgsn-designations-tsv';
import { WGSN_NAMES } from '../naming/wgsn-names-tsv';
import { GAIA_HIP_XMATCH } from '../parse/gaia-hip-xmatch-source';
import { GAIA_TYC_XMATCH } from '../parse/gaia-tyc-xmatch-source';
import { BSC5 } from '../classic-ids/bsc5-source';
import { TYC2_HD } from '../classic-ids/tyc2-hd-source';
import { CNS5 } from '../classic-ids/cns5-source';
import { CROSS_INDEX } from '../classic-ids/cross-index-source';
import { GLIESE } from '../gliese-source';
import { SIMBAD_SPTYPE } from '../spectral/simbad-sptype-source';
import { classifySimbadFlamsteed } from '../simbad/simbad-flamsteed-pure';
import { SIMBAD_IDENTS } from '../simbad/simbad-idents-source';
import { HIP2 } from '../sources/hip2-source';
import { HIP_PHOTOMETRY } from '../photometry/hip-photometry-source';
import { artifactRows } from '../../util/sources/source';
import { TYCHO2 } from '../tycho2-source';
import { loadStoredEdges } from '../../sid/stored-edges';
import { pairRuleTycHdRequest } from '../membership/merge-derivation/merge-derivation-pure';
import {
  addKeyed, glAliasesFromEdges,
  type BindingTables, type PrimaryTables, type WgsnKeys,
} from './primaries-audit-pure';

function readWgsn(): WgsnKeys {
  const names = new Set<string>();
  const hd = new Set<number>();
  const hip = new Set<number>();
  const flamByHd = new Map<number, Set<number>>();
  const flamByHip = new Map<number, Set<number>>();
  for (const row of artifactRows(WGSN_NAMES)) {
    names.add(row.name);
    for (const alias of row.aliases) if (alias) names.add(alias);
    if (row.hip !== null) hip.add(row.hip);
    if (row.hd !== null) hd.add(row.hd);
  }
  for (const row of artifactRows(WGSN_DESIGNATIONS)) {
    if (row.hip !== null) hip.add(row.hip);
    if (row.hd !== null) hd.add(row.hd);
    if (row.kind !== 'flamsteed' || row.num === null) continue;
    if (row.hd !== null) addKeyed(flamByHd, row.hd, row.num);
    if (row.hip !== null) addKeyed(flamByHip, row.hip, row.num);
  }
  return { names, hd, hip, flamByHd, flamByHip };
}

/** The binding derivation's inputs alone. `keepTycs` narrows the 2.5 M-row TYC
 *  cross-walk to the Tycho ids the caller will look up. */
export async function loadBindingTables(keepTycs: ReadonlySet<string>): Promise<BindingTables> {
  const sptype = SIMBAD_SPTYPE.read();
  return {
    cns5: CNS5.read(),
    glAliases: glAliasesFromEdges(loadStoredEdges()),
    tycToSource: await GAIA_TYC_XMATCH.read(keepTycs),
    hipToSource: GAIA_HIP_XMATCH.read().sources,
    simbadBySourceId: sptype.xids,
    simbadSourceless: sptype.sourcelessXids,
  };
}

/** `keepTycs` narrows the 2.5 M-row TYC cross-walk to the Tycho ids the caller
 *  will look up — IV/25's, the caller's, and every entry the pair rule weighs. */
export async function loadPrimaryTables(keepTycs: Iterable<string>): Promise<PrimaryTables> {
  const iv25 = TYC2_HD.read();
  const tycho2 = TYCHO2.read();
  const keep = new Set<string>(pairRuleTycHdRequest(iv25.map((r) => r.tyc), tycho2));
  for (const tyc of keepTycs) keep.add(tyc);
  const i239 = HIP_PHOTOMETRY.read();
  const iv27a = CROSS_INDEX.read();
  const simbadObjects = SIMBAD_IDENTS.read();
  const simbadHdsByHip = new Map<number, Set<number>>();
  for (const o of simbadObjects) for (const hip of o.hips) for (const hd of o.hds) addKeyed(simbadHdsByHip, hip, hd);
  return {
    ...await loadBindingTables(keep),
    iv25,
    v50: BSC5.read(),
    iv27a,
    gliese: GLIESE.read(),
    hipI239: i239.hips,
    hdI239: i239.hds,
    i239HipHd: i239.hdByHip,
    simbadHdsByHip,
    hip2: HIP2.read(),
    wgsn: readWgsn(),
    tycho2,
    simbadFlamsteed: classifySimbadFlamsteed(simbadObjects, iv27a),
  };
}
