// `pnpm run build:errata`: the errata register. See README.md.

import { emitArtifacts } from '../../util/emit-artifacts';
import { ERRATA_OUTPUTS } from './errata-outputs';
import { ERRATA_REGISTER } from './errata-tsv';
import { readRegister } from './read-register';

export async function main(): Promise<void> {
  const { rows } = readRegister();
  emitArtifacts({ outputs: ERRATA_OUTPUTS, files: { errata: ERRATA_REGISTER.serialize(rows) } });
  console.log(`errata.tsv: ${rows.length} rows`);
}
