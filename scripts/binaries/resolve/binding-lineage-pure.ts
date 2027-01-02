// Each multiples.tsv component's Gaia and HIP binding provenance as a lineage stage: its reason codes and the one serialiser. See README.md#binding-lineage.

import { stageLines, stageRow, type LineageLine, type LineageRow } from '../../catalog/lineage/lineage-row-pure';
import { textParam, textParams } from '../../catalog/lineage/reason-codes/code-params-pure';
import { outcomeCode, stageCodes, taggedCodes, withParams, type StageCounts } from '../../catalog/lineage/reason-codes/reason-codes-pure';
import type { IsoDate } from '../../util/iso-date-pure';
import { hipDesignation } from '../../sid/sid-pure';
import { rowKeyText } from '../../util/sources/row-ref-pure';
import { MULTIPLES_ROW_KEY } from '../multiples-row-key-pure';
import {
  INHERITANCE_KINDS, type IdentifierWithOrigin, type InheritanceKind, type MultiplesRecord,
} from '../multiples-record-pure';
import { BINDING_LINEAGE } from '../../../src/catalog-format/pipeline-outputs/lineage-files';

export const BINDING_LINEAGE_BUDGET = { gzipBytes: 1_100_000, writeMs: 2_000 };

const IDENTIFIERS = { gaia: 'Gaia DR3 source', hip: 'HIP number' } as const;
type Identifier = keyof typeof IDENTIFIERS;

const COPIED: Record<InheritanceKind, string> = {
  blend: 'from the primary of the ρ = 0 pair it is the secondary of',
  letter: 'from its sub-letter (A ← Aa)',
  parent: 'from its parent token (Aa ← A)',
  partner: 'from its pair\'s primary at a measured or unmeasured ρ',
};

interface OriginDates {
  readonly own: IsoDate;
  readonly inherited: Readonly<Record<InheritanceKind, IsoDate>>;
  readonly unbound: IsoDate;
}

function identifierCodes<const I extends Identifier>(id: I, added: OriginDates) {
  const what = IDENTIFIERS[id];
  const value = textParams(id);
  return {
    ...taggedCodes(`${id}.`, ['own'], added, (on) => withParams(outcomeCode(on, `The component bound its ${what} itself.`), value)),
    ...taggedCodes(`${id}.inherited.`, INHERITANCE_KINDS, added.inherited, (on, how) => withParams(
      outcomeCode(on, `The component's ${what} is copied ${COPIED[how]}.`), { ...value, from: textParam() },
    )),
    ...taggedCodes(`${id}.`, ['unbound'], added, (on) => withParams(outcomeCode(on, `The component has no ${what}.`), {})),
  };
}

const ADDED: OriginDates = {
  own: '2026-11-14', unbound: '2026-11-14',
  inherited: { blend: '2026-11-14', letter: '2026-11-14', parent: '2026-11-14', partner: '2026-11-14' },
};

export const BINDING_CODES = stageCodes(BINDING_LINEAGE.stage, {
  ...identifierCodes('gaia', ADDED),
  ...identifierCodes('hip', ADDED),
});

/** Binding's count block: its lines folded per live code. */
export type BindingCounts = StageCounts<typeof BINDING_CODES>;

const VALUE_PARAMS = {
  gaia: (gaia: string) => ({ gaia }),
  hip: (hip: string) => ({ hip }),
} as const satisfies Record<Identifier, (value: string) => object>;

function identifierRow(key: string, id: Identifier, bound: IdentifierWithOrigin<string> | null): LineageRow {
  if (bound === null) return stageRow(BINDING_CODES, key, `${id}.unbound`, {}, []);
  const { value, origin } = bound;
  const params = VALUE_PARAMS[id](value);
  if (origin.kind === 'own') return stageRow(BINDING_CODES, key, `${id}.own`, params, []);
  return stageRow(BINDING_CODES, key, `${id}.inherited.${origin.how}`, { ...params, from: origin.from }, []);
}

export function* bindingLineageRows(records: readonly MultiplesRecord[]): Generator<LineageRow> {
  for (const r of records) {
    const key = rowKeyText(MULTIPLES_ROW_KEY, r);
    yield identifierRow(key, 'gaia', r.gaiaSourceId === null ? null : { value: r.gaiaSourceId, origin: r.gaiaOrigin });
    yield identifierRow(key, 'hip', r.hip === null ? null : { value: hipDesignation(r.hip), origin: r.hipOrigin });
  }
}

export function bindingLineageLines(records: readonly MultiplesRecord[]): LineageLine[] {
  return stageLines(BINDING_CODES, bindingLineageRows(records));
}
