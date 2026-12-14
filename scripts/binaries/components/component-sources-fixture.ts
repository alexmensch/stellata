// Test-only: ComponentSources from the rows a test names.

import { buildWgsnIndex, type WgsnNameRow } from '../../catalog/naming/wgsn-index-pure';
import type { PrintedHipValue } from '../../catalog/photometry/hip-photometry-parse-pure';
import { HIP_PHOTOMETRY } from '../../catalog/photometry/hip-photometry-source';
import { SIMBAD_SPTYPE } from '../../catalog/spectral/simbad-sptype-source';
import { parseSimbadSptypeTsv } from '../../catalog/spectral/spectral-resolve';
import { sourceRowRef } from '../../util/sources/row-ref-pure';
import type { ComponentSources } from './component-sources';

export interface SimbadSptypeSpec {
  readonly sourceId?: string;
  readonly hip?: number;
  readonly spType: string;
}

const SPTYPE_HEADER = 'simbad_oid\tsimbad_main_id\tsp_type\tsp_qual\tsp_bibcode\totype\thip\tsource_id\ttyc\tgj';

export function printed(hip: number, value: number): [number, PrintedHipValue] {
  return [hip, { value, ref: sourceRowRef(HIP_PHOTOMETRY, hip) }];
}

export function wgsnName(over: Partial<WgsnNameRow> & Pick<WgsnNameRow, 'name'>): WgsnNameRow {
  return {
    aliases: [], hip: null, hipComponent: null, hr: null, hd: null, hdComponent: null, vmag: null,
    source: 'nec', srcId: over.name, ...over,
  };
}

export function componentSources(over: {
  simbad?: readonly SimbadSptypeSpec[];
  hipV?: readonly [number, PrintedHipValue][];
  hipBv?: readonly [number, PrintedHipValue][];
  names?: readonly WgsnNameRow[];
} = {}): ComponentSources {
  const lines = (over.simbad ?? []).map((r, i) =>
    [i + 1, `obj ${i + 1}`, r.spType, 'C', '', '*', r.hip ?? '', r.sourceId ?? '', '', ''].join('\t'));
  return {
    simbadSpectral: parseSimbadSptypeTsv([SPTYPE_HEADER, ...lines].join('\n') + '\n', SIMBAD_SPTYPE).spectral,
    hipV: new Map(over.hipV ?? []),
    hipBv: new Map(over.hipBv ?? []),
    wgsn: buildWgsnIndex(over.names ?? [], []),
  };
}
