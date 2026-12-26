import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { REPO_ROOT, lfsContentReadable } from '../../util/paths';
import { MULTIPLES_TSV } from '../multiples-tsv';
import { inheritedFrom, OWN, type MultiplesRecord } from '../multiples-record-pure';
import { indices } from '../resolve/resolve-fixture';
import { inheritAs, own, ownGaia } from '../resolve/components-pure';
import { componentHd, hdsOffTheirSource, hdsOnTwoStars, manifestSharedHds, type HdRow } from './component-hd-pure';
import { MEMBERSHIP_MANIFEST } from '../../catalog/membership/membership-manifest-tsv';
import { artifactRows } from '../../util/sources/source';

const SOURCE = '100';
const OTHER = '200';
const ix = indices({
  manifestHds: { bySource: new Map([[SOURCE, 129988], [OTHER, null]]), bySourcelessHip: new Map([[8890, 8890]]) },
  hipToManifestGaia: new Map([[72105, OTHER]]),
});

describe('componentHd', () => {
  it('takes the record bound to its own Gaia source', () => {
    expect(componentHd({ gaia: ownGaia(SOURCE, 'simbad_xid'), hip: own(72105) }, ix)).toBe(129988);
  });

  it('stops at a record bound to its source that carries no HD', () => {
    expect(componentHd({ gaia: ownGaia(OTHER, 'simbad_xid'), hip: own(8890) }, ix)).toBeNull();
  });

  it('takes a source-less record by its own HIP', () => {
    expect(componentHd({ gaia: null, hip: own(8890) }, ix)).toBe(8890);
  });

  it('never reads a HIP whose record binds a Gaia source', () => {
    expect(componentHd({ gaia: null, hip: own(72105) }, ix)).toBeNull();
  });

  it('never falls through a copied source to its own HIP (Rasalgethi Ba)', () => {
    const c = { gaia: inheritAs(ownGaia(SOURCE, 'simbad_xid'), inheritedFrom('B', 'parent')), hip: own(8890) };
    expect(componentHd(c, ix)).toBeNull();
  });

  it('takes a source-less record by its own HIP where no record holds its own source (AT Mic B)', () => {
    expect(componentHd({ gaia: ownGaia('300', 'simbad_xid'), hip: own(8890) }, ix)).toBe(8890);
  });

  it('never reads an identifier copied from a sibling', () => {
    const copied = inheritedFrom('A', 'blend');
    expect(componentHd({ gaia: inheritAs(ownGaia(SOURCE, 'simbad_xid'), copied), hip: inheritAs(own(8890), copied) }, ix)).toBeNull();
  });
});

describe('hdsOffTheirSource', () => {
  const hds = new Map<string, number | null>([[SOURCE, 156015], [OTHER, null]]);
  const row = (hd: number | null, gaiaSourceId: string, copied = false): HdRow => (
    { systemId: '17146+1423-Ba,Bb', comp: 'Ba', hd, gaiaSourceId, gaiaOrigin: copied ? inheritedFrom('B', 'parent') : OWN });

  it('names a wrong HD on any source, and a missing one only on a source of the row\'s own', () => {
    const off = [row(156014, SOURCE), row(156014, SOURCE, true), row(null, SOURCE), row(1, OTHER)];
    const kept: HdRow[] = [
      row(156015, SOURCE), row(null, SOURCE, true), row(null, OTHER), row(7, '300'),
      { systemId: '17146+1423-AB', comp: 'A', hd: 156014, gaiaSourceId: null, gaiaOrigin: null },
    ];
    expect(hdsOffTheirSource([...off, ...kept], hds)).toEqual(off);
  });
});

describe('hdsOnTwoStars', () => {
  it('passes an HD the manifest itself puts on two records', () => {
    const shared = manifestSharedHds([{ hd: 212697 }, { hd: 212697 }, { hd: 129989 }, { hd: null }, { hd: null }]);
    expect([...shared]).toEqual([212697]);
    expect(hdsOnTwoStars([
      { systemId: '22266-1645-AB', comp: 'A', hd: 212697, gaiaSourceId: SOURCE, gaiaOrigin: OWN },
      { systemId: '22266-1645-AB', comp: 'B', hd: 212697, gaiaSourceId: OTHER, gaiaOrigin: OWN },
    ], shared)).toEqual([]);
  });

  it('names an HD a system ships on two Gaia sources, and passes one source shipped twice', () => {
    expect(hdsOnTwoStars([
      { systemId: '22266-1645-AB', comp: 'A', hd: 212697, gaiaSourceId: SOURCE, gaiaOrigin: OWN },
      { systemId: '22266-1645-AB', comp: 'B', hd: 212697, gaiaSourceId: OTHER, gaiaOrigin: OWN },
      { systemId: '22266-1645-Aa,Ab', comp: 'Aa', hd: 212697, gaiaSourceId: SOURCE, gaiaOrigin: OWN },
      { systemId: '14450+2704-AB', comp: 'A', hd: 129989, gaiaSourceId: SOURCE, gaiaOrigin: OWN },
      { systemId: '14450+2704-Aa,Ab', comp: 'Aa', hd: 129989, gaiaSourceId: SOURCE, gaiaOrigin: OWN },
    ], new Set())).toEqual([{ wdsId: '22266-1645', hd: 212697, sources: [SOURCE, OTHER] }]);
  });
});

const path = resolve(REPO_ROOT, MULTIPLES_TSV.file);
const manifestPath = resolve(REPO_ROOT, MEMBERSHIP_MANIFEST.file);
describe.skipIf(!lfsContentReadable(path) || !lfsContentReadable(manifestPath))('the committed multiples.tsv', () => {
  let rows: readonly MultiplesRecord[];
  let hdBySource: Map<string, number | null>;
  let sharedHds: ReadonlySet<number>;
  const hdOf = (systemId: string, comp: string) => rows.find((r) => r.systemId === systemId && r.comp === comp)?.hd;

  beforeAll(() => {
    rows = MULTIPLES_TSV.parse(readFileSync(path, 'utf8'));
    hdBySource = new Map();
    const hds: { hd: number | null }[] = [];
    for (const { gaiaSourceId, hd } of artifactRows(MEMBERSHIP_MANIFEST)) {
      hds.push({ hd });
      if (gaiaSourceId !== null) hdBySource.set(gaiaSourceId, hd);
    }
    sharedHds = manifestSharedHds(hds);
  });

  it('ships no HD on two stars of one system', () => {
    expect(hdsOnTwoStars(rows, sharedHds)).toEqual([]);
  });

  it('ships no HD that is not the one of the manifest record on the row\'s source', () => {
    expect(hdsOffTheirSource(rows, hdBySource).map((r) => `${r.systemId}/${r.comp}`)).toEqual([]);
  });

  it('gives 53 Aqr B HD 212697 and A HD 212698', () => {
    expect([hdOf('22266-1645-AB', 'A'), hdOf('22266-1645-AB', 'B')]).toEqual([212698, 212697]);
  });

  it('gives Izar A HD 129989 and Izar B HD 129988', () => {
    expect([hdOf('14450+2704-AB', 'A'), hdOf('14450+2704-AB', 'B')]).toEqual([129989, 129988]);
  });
});
