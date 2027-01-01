// Test-only: every committed input a full runStages reads, for the suites that run it.
import { BAILER_JONES } from '../catalog/distance/refinement/bailer-jones-source';
import { GAIA_HIP_XMATCH } from '../catalog/parse/gaia-hip-xmatch-source';
import { GAIA_TYC_XMATCH } from '../catalog/parse/gaia-tyc-xmatch-source';
import { GAIA_NSS } from '../catalog/sources/gaia-nss-source';
import { HIP2 } from '../catalog/sources/hip2-source';
import { HIP_CCDM } from '../catalog/multiplicity/hip-ccdm-source';
import { HIP_PHOTOMETRY } from '../catalog/photometry/hip-photometry-source';
import { SIMBAD_WDS_XIDS } from '../catalog/membership/binding/simbad-wds-xids-source';
import { GAIA_ASTROMETRY } from '../catalog/sources/gaia-astrometry-source';
import { MEMBERSHIP_MANIFEST } from '../catalog/membership/membership-manifest-tsv';
import { MAGNITUDE_PULL } from '../catalog/membership/magnitude-term/magnitude-pull-source';
import { TYCHO2 } from '../catalog/tycho2-source';
import { ORB6, WDS_SUMM } from '../wds/wds-source';
import {
  COMPONENT_SPTYPE_OVERRIDES, OPTICAL_PAIR_REJECTIONS, ORB6_COMPONENT_OVERRIDES,
} from './load/curated-source';
import { COINCIDENT_COMPANIONS } from './load/coincident/coincident-companions-source';
import { ASTROMETRY_EXCLUSIONS } from './load/astrometry-exclusions-source';
import { WIDE_BINARIES } from './optical/wide-binaries-source';
import { MSC_COMPONENTS, MSC_ORBITS, MSC_SYSTEMS } from './load/msc-source';
import { SIMBAD_WDS_SPTYPE } from './load/simbad-wds-sptype-source';

export const BUILD_BINARIES_INPUTS = [
  WDS_SUMM, ORB6, ORB6_COMPONENT_OVERRIDES, COMPONENT_SPTYPE_OVERRIDES, ASTROMETRY_EXCLUSIONS, OPTICAL_PAIR_REJECTIONS, COINCIDENT_COMPANIONS,
  MSC_SYSTEMS, MSC_ORBITS, MSC_COMPONENTS, GAIA_ASTROMETRY, SIMBAD_WDS_SPTYPE, SIMBAD_WDS_XIDS,
  HIP_PHOTOMETRY, HIP_CCDM, HIP2, GAIA_HIP_XMATCH, GAIA_TYC_XMATCH, GAIA_NSS, MEMBERSHIP_MANIFEST, MAGNITUDE_PULL, TYCHO2,
  WIDE_BINARIES, BAILER_JONES,
];

/** A hang detector, about ten times a full run alone (/tests/README.md#suite-wide-timeouts). */
export const FULL_RUN_TIMEOUT_MS = 300_000;
