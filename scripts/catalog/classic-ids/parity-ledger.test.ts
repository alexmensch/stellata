// Holds the classic-ID dispositions to the manifest. See README.md#files-in-this-area.
import { beforeAll, describe, expect, it } from 'vitest';

import { manifestDesignations, MEMBERSHIP_MANIFEST } from '../membership/membership-manifest-tsv';
import { PARKED_LEDGER } from '../distance/parallax/parked-ledger-tsv';
import { ROUTE_DISAGREEMENTS } from './route-disagreements-tsv';
import { artifactRows, isReadable, readArtifact } from '../../util/sources/source';
import { BSC5 } from './bsc5-source';
import { LABEL_FLIPS } from './label-merge/label-flips-tsv';
import { ROUTE_DISAGREEMENTS_REVIEW } from './route-disagreements-review-source';
import { pushTo } from '../../util/map-buckets-pure';
import { ascending } from '../../../src/astro-core/order-pure';

const IDENTITY_VERDICTS = new Set(['no-identity-event', 'split']);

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

const bsc5Readable = isReadable(BSC5);
const manifestReadable = isReadable(MEMBERSHIP_MANIFEST);

describe.skipIf(!manifestReadable)('withheld sibling HD numbers', () => {
  // label-merge/README.md#a-withheld-number-attaches-to-no-record-and-that-is-the-answer. Six of
  // the withheld numbers are the `hd` cell of an admitted manifest row of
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

  it('withholds 35 HD numbers, six of which a manifest row of its own carries', () => {
    expect(withheld.size).toBe(35);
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

describe.skipIf(!manifestReadable)('the HD number a correction freed', () => {
  // label-merge/README.md#what-a-freed-number-costs
  it('ships on no record', () => {
    expect([...artifactRows(MEMBERSHIP_MANIFEST)].filter((r) => [r.hd, ...r.hdAlt].includes(330122))).toEqual([]);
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

describe.skipIf(!manifestReadable)('the dispositions, against the manifest', () => {
  // Streamed in beforeAll, not in the describe body: a skipped suite still
  // runs its body to collect tests, and the manifest is 88 MB.
  let holders: Map<string, string[]>;

  beforeAll(() => {
    const disputed = new Set(review.flatMap((r) => {
      const [hd, hip] = r.key.split('\t');
      return [`hd:${hd}`, `hip:${hip}`];
    }));
    const outOfScope = new Set(HD_LESS_HR.map((hr) => `hr:${hr}`));
    holders = new Map();
    for (const record of artifactRows(MEMBERSHIP_MANIFEST)) {
      for (const d of manifestDesignations(record)) {
        if (disputed.has(d) || outOfScope.has(d)) pushTo(holders, d, record.originKey);
      }
    }
  });

  it('backs each verdict: one record holds both designations, or a split pair holds one each', () => {
    const wrong = review.filter(({ key, verdict }) => {
      const [hd, hip] = key.split('\t');
      const [ofHd, ofHip] = [holders.get(`hd:${hd}`) ?? [], holders.get(`hip:${hip}`) ?? []];
      const held = ofHd.length === 1 && ofHip.length === 1;
      return !held || (verdict === 'split') === (ofHd[0] === ofHip[0]);
    });
    expect(wrong).toEqual([]);
    expect(Object.fromEntries([...IDENTITY_VERDICTS].map((v) => [v, review.filter((r) => r.verdict === v).length])))
      .toEqual({ 'no-identity-event': 11, split: 7 });
  });

  it('backs out-of-scope: no record carries an HD-less V/50 HR number', () => {
    expect(HD_LESS_HR.filter((hr) => holders.has(`hr:${hr}`))).toEqual([]);
  });
});
