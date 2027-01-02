// The file each request-scoped Gaia pull writes, as its emitArtifacts declaration. See README.md.

import { DATA_FILES } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { declareOutputs } from '../../util/emit-artifacts';

export const GAIA_ASTROMETRY_OUTPUTS = declareOutputs({ astrometry: DATA_FILES.gaiaAstrometry, asked: DATA_FILES.gaiaAstrometryAsked });
export const GAIA_GSPC_OUTPUTS = declareOutputs({ gspc: DATA_FILES.gaiaGspc, asked: DATA_FILES.gaiaGspcAsked });
export const GAIA_DR2_NEIGHBOURHOOD_OUTPUTS = declareOutputs({ neighbourhood: DATA_FILES.gaiaDr2Neighbourhood });
export const GAIA_VARIABILITY_OUTPUTS = declareOutputs({
  summary: DATA_FILES.gaiaVariSummary,
  eclipsing_binary: DATA_FILES.gaiaVariEclipsingBinary,
  long_period_variable: DATA_FILES.gaiaVariLongPeriodVariable,
  ms_oscillator: DATA_FILES.gaiaVariMsOscillator,
  rotation_modulation: DATA_FILES.gaiaVariRotationModulation,
  asked: DATA_FILES.gaiaVariSummaryAsked,
});
