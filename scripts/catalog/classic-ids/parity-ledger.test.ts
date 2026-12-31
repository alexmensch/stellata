// The swap parity ledger's committed gates: the route-disagreement review
// join, the canonical-key audit over the label delta, and the V/50 HD-less
// out-of-scope pin. See ../spine/README.md#the-swap-parity-ledger.
import { beforeAll, describe, expect, it } from 'vitest';

import { ADDITIONS_LEDGER } from '../membership/additions-ledger-tsv';
import { MEMBERSHIP_MANIFEST } from '../membership/membership-manifest-tsv';
import { PARKED_LEDGER } from '../distance/parallax/parked-ledger-tsv';
import { ROUTE_DISAGREEMENTS } from './route-disagreements-tsv';
import { SAMEAS_OVERRIDES } from '../../sid/sameas-source';
import { artifactRows, isReadable, readArtifact } from '../../util/sources/source';
import { LEDGERS } from '../../sid/ledger-tsv';
import { glDesignation } from '../../sid/sid-pure';
import { INHERITED_SPINE } from '../spine/inherited-spine-tsv';
import { BSC5 } from './bsc5-source';
import {
  confirmsLabel, spineDesignationsRemovedBy, type LabelField,
} from './label-merge/label-merge-pure';
import { MERGE_DIVERGENCE } from '../membership/merge-divergence-tsv';
import { labelRemovalOf } from '../membership/membership-lineage-pure';
import { LABEL_FLIPS } from './label-merge/label-flips-tsv';
import { ROUTE_DISAGREEMENTS_REVIEW } from './route-disagreements-review-source';
import { CATALOG_PARTITION } from '../../../src/catalog-format/pipeline-outputs/data-files';
import { ascending } from '../../../src/astro-core/order-pure';

const IDENTITY_VERDICTS = new Set(['no-identity-event', 'merge', 'split']);

/** V/50's HD-less entries — novae/supernovae, four clusters (47 Tuc,
 *  NGC 2281, M 67, NGC 2808) and M 31. Out of scope by class, so the pin is
 *  both that V/50 still carries exactly these and that none is a record. */
const HD_LESS_HR = [
  92, 95, 182, 1057, 1841, 2472, 2496, 3515, 3671, 6309, 6515, 7189, 7539, 8296,
];

const queueKeys = readArtifact(ROUTE_DISAGREEMENTS).map((d) => `${d.hd}\t${d.hip}`);

const review = ROUTE_DISAGREEMENTS_REVIEW.read();

describe('HD/HIP route-disagreement review', () => {
  it('disposes every queue row, and nothing else', () => {
    expect(review.map((r) => r.key).sort()).toEqual([...queueKeys].sort());
    expect(queueKeys).toHaveLength(18);
  });

  it('uses closed verdicts, and notes every identity event', () => {
    for (const r of review) {
      expect(IDENTITY_VERDICTS.has(r.verdict), `verdict "${r.verdict}"`).toBe(true);
      if (r.verdict !== 'no-identity-event') expect(r.note).not.toBeNull();
    }
  });
});

const ledgerReadable = isReadable(LEDGERS[CATALOG_PARTITION]);
const bsc5Readable = isReadable(BSC5);
const spineReadable = isReadable(INHERITED_SPINE);

describe.skipIf(!ledgerReadable)('label delta vs the SID ledger', () => {
  // A spine designation the merge moves off its record stops feeding that
  // record's same-as class. Where it is also a ledger canonical key, the row
  // resolves only through a sameas-overrides bridge — the Gliese renumberings
  // are the shipped shape (/docs/catalog-driver.md#4-how-hd-reaches-gaia).
  it('bridges every canonical key the merge removes from its record', () => {
    const canonical = new Set(
      readArtifact(LEDGERS[CATALOG_PARTITION]).map((r) => r.canonicalKey),
    );
    const bridgeEndpoints = new Set(
      SAMEAS_OVERRIDES.read().flatMap((e) => [e.a, e.b]),
    );
    const flips = readArtifact(LABEL_FLIPS);
    // The derivation's label edits run after the merge, so they are not label
    // flips (../membership/merge-derivation/README.md#settling-a-derived-only-cell).
    const removals = readArtifact(MERGE_DIVERGENCE).flatMap((r) => {
      const m = labelRemovalOf(r);
      return m === null ? [] : [m];
    });
    expect(removals.map((m) => `${m.cell} ${m.value}`).sort()).toEqual([
      'gl GJ 1017', 'gl GJ 1054B', 'gl GJ 1141A', 'gl GJ 1141B', 'gl GJ 1150', 'gl GJ 3005', 'gl GJ 3491', 'gl GJ 369',
      'gl GJ 3765', 'gl GJ 3838', 'gl GJ 4103', 'gl GJ 4231', 'gl GJ 42991', 'gl GJ 4327', 'gl GJ 854', 'gl GJ 9342',
      'gl GJ 9433', 'gl GJ 9793', 'gl Gl 114.1A', 'gl Gl 508.1', 'gl Gl 542.2', 'gl Gl 806.1A', 'gl Gl 836.9A', 'gl Gl 914B',
      'hd 133031', 'hd 15146', 'hd 157789', 'hd 210604', 'hd 2973', 'hd 54649',
    ]);
    const keyValue = (d: string) => d.slice(d.indexOf(':') + 1).replace(/_/g, ' ');
    const removedByEdits = [...canonical].filter((d) => removals.some((m) =>
      d.startsWith(`${m.cell}:`) && confirmsLabel(m.cell as LabelField, m.value, keyValue(d))));
    const removedCanonical = [
      ...spineDesignationsRemovedBy(flips).filter((d) => canonical.has(d)),
      ...removedByEdits,
    ];

    // A removed key the primaries then ADMIT is not an orphan needing a
    // bridge — it is the merge handing a mis-attributed designation back to
    // the star that owns it, which the manifest admits as its own record.
    // Bridging one would declare two distinct stars the same object. HD 164668
    // is the shape: the spine printed it on HIP 88267 (Bodu), the overlay
    // flipped that record to 164669, and the primaries admit 164668 itself.
    const admitted = new Set(
      readArtifact(ADDITIONS_LEDGER)
        .filter((l) => l.reason.startsWith('admitted:'))
        .flatMap(({ hd, gl }) => [
          ...(hd === null ? [] : [`hd:${hd}`]), ...(gl === null ? [] : [glDesignation(gl)]),
        ]),
    );
    const reOwned = removedCanonical.filter((d) => admitted.has(d));
    const orphaned = removedCanonical.filter((d) => !admitted.has(d));

    expect(orphaned.filter((d) => !bridgeEndpoints.has(d))).toEqual([]);
    expect(orphaned.sort()).toEqual([
      'gl:GJ_3196A',
      'gl:GJ_4378A',
      'gl:Gl_157.1',
      'gl:Gl_181.1',
      'gl:Gl_223.2',
      'gl:Gl_226.1',
      'gl:Gl_231.3',
    ]);
    // Pinned, not merely allowed: every one of these is a designation two
    // records could answer to, so any change to the set is a collision-guard
    // question, not routine drift.
    expect(reOwned.sort()).toEqual([
      'gl:GJ_3005', 'gl:GJ_3491', 'gl:GJ_3765', 'gl:GJ_3838',
      'hd:100286', 'hd:126128', 'hd:138917', 'hd:139891', 'hd:155885', 'hd:164668',
      'hd:165189', 'hd:169051', 'hd:182219', 'hd:257415', 'hd:266432',
      'hd:297632', 'hd:32447', 'hd:42126', 'hd:4757', 'hd:5788', 'hd:58634',
      'hd:71150', 'hd:76369', 'hd:82383', 'hd:93340',
      'hd:99044', 'hd:99103',
    ]);
    expect(reOwned.filter((d) => bridgeEndpoints.has(d))).toEqual([]);
  });
});


describe.skipIf(!isReadable(MEMBERSHIP_MANIFEST))('withheld sibling HD numbers', () => {
  // label-merge/README.md#a-withheld-number-attaches-to-no-record-and-that-is-the-answer. Six of
  // the withheld numbers are the display cell of an admitted manifest row of
  // their own, and every one of those rows parks — which is what says the
  // numbers are unreachable for want of a distance rather than a label rule.
  // One of them shipping is the signal to revisit that section, so it fails
  // here rather than ageing the prose.
  const WITHHELD_ON_THEIR_OWN_ROW = [25008, 33884, 124588, 136416, 186204, 198811];

  let withheld: Set<number>;
  let carriedBy: Map<number, string>;

  beforeAll(() => {
    withheld = new Set(
      readArtifact(LABEL_FLIPS)
        .filter((f) => f.disposition === 'extra-sibling-rendered' && f.field === 'hd')
        .map((f) => Number(f.applied)),
    );
    carriedBy = new Map();
    for (const { hd, tyc } of artifactRows(MEMBERSHIP_MANIFEST)) {
      if (hd !== null && withheld.has(hd)) carriedBy.set(hd, tyc ?? '');
    }
  });

  it('withholds 34 HD numbers, six of which a manifest row of its own carries', () => {
    expect(withheld.size).toBe(34);
    expect([...carriedBy.keys()].sort(ascending)).toEqual(WITHHELD_ON_THEIR_OWN_ROW);
  });

  it('parks every one of those six for want of a published parallax', () => {
    const parked = new Map<string, string>(
      readArtifact(PARKED_LEDGER).map((e) => [e.tyc ?? '', e.reason]),
    );
    expect([...carriedBy.values()].map((tyc) => parked.get(tyc))).toEqual(
      WITHHELD_ON_THEIR_OWN_ROW.map(() => 'no_parallax_published'),
    );
  });
});

describe.skipIf(!isReadable(MEMBERSHIP_MANIFEST))('HD numbers the close-pair rule frees', () => {
  // label-merge/README.md#what-a-freed-number-costs. The close-pair rule
  // hands the neighbour's number back, and where the row that takes it does
  // not build, the number resolves NOWHERE — worse reach than before the
  // correction, which is the price the section states. The suite above keys on
  // `extra-sibling-rendered` and so cannot see these; the two shapes end in
  // the same place and one fix has to cover both.
  const FREED = ['12446', '24071', '68255', '138917', '157778', '200496', '213051', '330122'];
  const SHIPS: Record<string, string> = {
    '24071': '7570-1586-1',
    '138917': '933-1239-1',
    '200496': '5204-1584-2',
    '68255': '1381-1641-1',
    '213051': '5226-1605-2',
    '157778': '2604-1776-1',
  };
  const PARKED: Record<string, string> = { '12446': '40-1338-2' };
  // No second Tycho entry names it, so no primary admits it.
  const NO_ROW = ['330122'];

  let freed: string[];
  let rowsByHd: Map<string, { tyc: string; sourceId: string }>;
  let parkedReason: Map<string, string>;

  beforeAll(() => {
    const flips = readArtifact(LABEL_FLIPS).filter((f) => f.field === 'hd');
    // A mutual swap frees nothing: whatever moves the partner takes the value
    // the other vacates.
    const taken = new Set(flips.map((f) => f.applied));
    freed = flips
      .filter((f) => f.disposition === 'close-pair')
      .map((f) => f.spine)
      .filter((v): v is string => v !== null && v !== '' && !taken.has(v))
      .sort((a, b) => Number(a) - Number(b));

    rowsByHd = new Map();
    for (const row of artifactRows(MEMBERSHIP_MANIFEST)) {
      const hd = row.hd === null ? '' : String(row.hd);
      if (freed.includes(hd)) {
        rowsByHd.set(hd, { tyc: row.tyc ?? '', sourceId: row.gaiaSourceId ?? '' });
      }
    }

    parkedReason = new Map(
      readArtifact(PARKED_LEDGER).map((e) => [e.tyc ?? '', e.reason]),
    );
  });

  it('frees eight numbers, the mutual swap and the record keeping its own freeing none', () => {
    expect(freed).toEqual(FREED);
  });

  it('gives six of them a row that ships', () => {
    for (const [hd, tyc] of Object.entries(SHIPS)) {
      expect(rowsByHd.get(hd)?.tyc, `HD ${hd}`).toBe(tyc);
      expect(rowsByHd.get(hd)?.sourceId, `HD ${hd} binds a source`).not.toBe('');
      expect(parkedReason.get(tyc), `HD ${hd} ships`).toBeUndefined();
    }
  });

  // The ratchet: each of these is a designation that resolved before the
  // correction and resolves nowhere after it. One more is a finding, not
  // drift — say why here and move the number, or give the row a distance.
  it('leaves two resolving nowhere, one on a parked row and one on no row at all', () => {
    for (const [hd, tyc] of Object.entries(PARKED)) {
      expect(rowsByHd.get(hd), `HD ${hd}`).toEqual({ tyc, sourceId: '' });
      expect(parkedReason.get(tyc), `HD ${hd} parks`).toBe('no_parallax_published');
    }
    for (const hd of NO_ROW) expect(rowsByHd.has(hd), `HD ${hd}`).toBe(false);
    expect(Object.keys(SHIPS).length + Object.keys(PARKED).length + NO_ROW.length)
      .toBe(FREED.length);
  });
});

describe.skipIf(!bsc5Readable)('V/50 HD-less entries', () => {
  it('pins the out-of-scope set', () => {
    const hdless = BSC5.read()
      .filter((r) => r.hd === null)
      .map((r) => r.hr);
    expect(hdless).toEqual(HD_LESS_HR);
  });
});

describe.skipIf(!spineReadable)('the dispositions, against the spine', () => {
  // Streamed in beforeAll, not in the describe body: a skipped suite still
  // runs its body to collect tests, and the spine is 42 MB.
  let pairHolders: Map<string, number>;
  let hrHolders: string[];

  beforeAll(() => {
    const noIdentityEvent = review.filter((r) => r.verdict === 'no-identity-event');
    pairHolders = new Map(noIdentityEvent.map((r) => [r.key, 0]));
    const outOfScope = new Set(HD_LESS_HR.map(String));
    hrHolders = [];
    for (const row of artifactRows(INHERITED_SPINE)) {
      const pair = `${row.hd}\t${row.hip}`;
      const held = pairHolders.get(pair);
      if (held !== undefined) pairHolders.set(pair, held + 1);
      if (outOfScope.has(row.hr)) hrHolders.push(row.hr);
    }
  });

  it('backs no-identity-event: one record holds both of a disagreement\'s designations', () => {
    expect([...pairHolders].filter(([, holders]) => holders !== 1)).toEqual([]);
    expect(pairHolders.size).toBe(18);
  });

  it('backs out-of-scope: no record carries an HD-less V/50 HR number', () => {
    expect(hrHolders).toEqual([]);
  });
});
