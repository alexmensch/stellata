import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT, lfsContentReadable } from '../../util/paths';
import { MULTIPLES_TSV } from '../multiples-tsv';
import { inheritedFrom } from '../multiples-record-pure';
import { indices } from '../resolve/resolve-fixture';
import { inheritAs, own, ownGaia } from '../resolve/components-pure';
import { componentHd, hdsOnTwoStars, manifestSharedHds } from './component-hd-pure';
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

  it('never reads an identifier copied from a sibling', () => {
    const copied = inheritedFrom('A', 'blend');
    expect(componentHd({ gaia: inheritAs(ownGaia(SOURCE, 'simbad_xid'), copied), hip: inheritAs(own(8890), copied) }, ix)).toBeNull();
  });
});

describe('hdsOnTwoStars', () => {
  it('passes an HD the manifest itself puts on two records', () => {
    const shared = manifestSharedHds([{ hd: 212697 }, { hd: 212697 }, { hd: 129989 }, { hd: null }, { hd: null }]);
    expect([...shared]).toEqual([212697]);
    expect(hdsOnTwoStars([
      { systemId: '22266-1645-AB', comp: 'A', hd: 212697, gaiaSourceId: SOURCE },
      { systemId: '22266-1645-AB', comp: 'B', hd: 212697, gaiaSourceId: OTHER },
    ], shared)).toEqual([]);
  });

  it('names an HD a system ships on two Gaia sources, and passes one source shipped twice', () => {
    expect(hdsOnTwoStars([
      { systemId: '22266-1645-AB', comp: 'A', hd: 212697, gaiaSourceId: SOURCE },
      { systemId: '22266-1645-AB', comp: 'B', hd: 212697, gaiaSourceId: OTHER },
      { systemId: '22266-1645-Aa,Ab', comp: 'Aa', hd: 212697, gaiaSourceId: SOURCE },
      { systemId: '14450+2704-AB', comp: 'A', hd: 129989, gaiaSourceId: SOURCE },
      { systemId: '14450+2704-Aa,Ab', comp: 'Aa', hd: 129989, gaiaSourceId: SOURCE },
    ], new Set())).toEqual([{ wdsId: '22266-1645', hd: 212697, sources: [SOURCE, OTHER] }]);
  });
});

const path = resolve(REPO_ROOT, MULTIPLES_TSV.file);
const manifestPath = resolve(REPO_ROOT, MEMBERSHIP_MANIFEST.file);
describe.skipIf(!lfsContentReadable(path) || !lfsContentReadable(manifestPath))('the committed multiples.tsv', () => {
  const rows = MULTIPLES_TSV.parse(readFileSync(path, 'utf8'));
  const hdOf = (systemId: string, comp: string) => rows.find((r) => r.systemId === systemId && r.comp === comp)?.hd;

  it('ships no HD on two stars of one system', () => {
    expect(hdsOnTwoStars(rows, manifestSharedHds(artifactRows(MEMBERSHIP_MANIFEST)))).toEqual([]);
  });

  it('gives every component bound to a manifest source of its own that record\'s HD', () => {
    const hdBySource = new Map([...artifactRows(MEMBERSHIP_MANIFEST)].flatMap((r) => (
      r.gaiaSourceId === null ? [] : [[r.gaiaSourceId, r.hd] as const]
    )));
    const moved = rows.filter((r) => r.gaiaSourceId !== null && r.gaiaOrigin?.kind === 'own'
      && hdBySource.has(r.gaiaSourceId) && r.hd !== hdBySource.get(r.gaiaSourceId));
    expect(moved.map((r) => `${r.systemId}/${r.comp}`)).toEqual([]);
  });

  it('gives 53 Aqr B HD 212697 and A HD 212698', () => {
    expect([hdOf('22266-1645-AB', 'A'), hdOf('22266-1645-AB', 'B')]).toEqual([212698, 212697]);
  });

  it('gives Izar A HD 129989 and Izar B HD 129988', () => {
    expect([hdOf('14450+2704-AB', 'A'), hdOf('14450+2704-AB', 'B')]).toEqual([129989, 129988]);
  });
});
