// The whole-table VizieR pulls as Pull values, one per step. See README.md.

import type { DeclaredOutputs } from '../../util/emit-artifacts';
import type { Pull } from '../pull/pull';
import { VIZIER } from '../pull/tap/tap-pure';
import { CLASSIC_IDS_OUTPUTS, GLIESE_OUTPUTS, HENRY_DRAPER_OUTPUTS, HIP2_OUTPUTS, HIP_VMAG_OUTPUTS, MSC_OUTPUTS, SB9_OUTPUTS } from './vizier-outputs';
import {
  BSC5, CNS5, CROSS_INDEX, GLIESE, HENRY_DRAPER, HIP2, HIP_MAIN_VMAG, MSC_COMPONENTS, MSC_ORBITS, MSC_SYSTEMS, SB9_ALIAS, SB9_MAIN, SB9_ORBITS, TYC2_HD,
  vizierRelease, type VizierTable,
} from './vizier-pure';

const vizierPull = <K extends string>(outputs: DeclaredOutputs<K>, tables: Record<K, VizierTable>): Pull<K> => ({
  archive: VIZIER, outputs, release: vizierRelease(Object.values<VizierTable>(tables)), tables,
});

export const CLASSIC_IDS_PULL = vizierPull(CLASSIC_IDS_OUTPUTS, { tyc2Hd: TYC2_HD, crossIndex: CROSS_INDEX, bsc5: BSC5, cns5: CNS5 });
export const HIP_VMAG_PULL = vizierPull(HIP_VMAG_OUTPUTS, { hipMainVmag: HIP_MAIN_VMAG });
export const GLIESE_PULL = vizierPull(GLIESE_OUTPUTS, { gliese: GLIESE });
export const HENRY_DRAPER_PULL = vizierPull(HENRY_DRAPER_OUTPUTS, { henryDraper: HENRY_DRAPER });
export const HIP2_PULL = vizierPull(HIP2_OUTPUTS, { hip2: HIP2 });
export const MSC_PULL = vizierPull(MSC_OUTPUTS, { systems: MSC_SYSTEMS, orbits: MSC_ORBITS, components: MSC_COMPONENTS });
export const SB9_PULL = vizierPull(SB9_OUTPUTS, { main: SB9_MAIN, orbits: SB9_ORBITS, alias: SB9_ALIAS });
