// The replacement parity gate over the committed membership artifacts:
// spine → manifest (i), additions ledger (ii), built catalogue (iii).
// See README.md#the-parity-gate.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { REPO_ROOT, lfsContentReadable, publicFile } from '../../util/paths';
import { readArtifact } from '../../util/sources/source';
import { BAYER_DROPS } from '../naming/bayer-drops-source';
import { normaliseIv27aBayer } from '../naming/wgsn-normalise-pure';
import { EPONYMS, NAME_DROPS } from '../naming/string-designations-source';
import {
  buildStringDesignationIndex, stringDesignationFailures, stringDesignationReach, type StringDesignationRow,
} from '../naming/string-designations-pure';
import { WGSN_DESIGNATIONS } from '../naming/wgsn-designations-tsv';
import { WGSN_NAMES } from '../naming/wgsn-names-tsv';
import { buildWgsnIndex } from '../naming/wgsn-index-pure';
import { SAMEAS_OVERRIDES } from '../../sid/sameas-source';
import { catalogRecordDesignations } from '../../sid/catalog-designations';
import {
  SYNTH_RUNTIME_PREFIX, canonicalKeyOf, compareDesignations,
  syntheticGaiaBridges,
} from '../../sid/sid-pure';
import { loadStoredEdges } from '../../sid/stored-edges';
import { loadCatalog } from '../catalog-lookup';
import {
  FLAG_BINARY_COMPANION_ONLY, type SearchEntry, CATALOG_MANIFEST_FILENAME,
} from '../../../src/catalog-format/record/catalog-pure';
import { recordKey } from '../lineage/identity/identity-pure';
import { PARKED_LEDGER, parseParkedRecordsTsv } from '../distance/parallax/parked-ledger-tsv';
import {
  spineDesignations,
  type SpineRow,
} from '../spine/inherited-spine-pure';
import { INHERITED_SPINE, spineLine } from '../spine/inherited-spine-tsv';
import { ASTROMETRY_REQUEST_OUTPUTS } from '../astrometry-request/astrometry-request-outputs';
import { readSourceIdRequest, unrequestedBindings } from '../astrometry-request/export-astrometry-request-pure';
import { BINDING_REVIEW_DISPOSITIONS } from './binding/binding-review-dispositions-source';
import { indexSimbadSources } from './binding/binding-derivation-pure';
import type { MeasuredPositions } from './binding/binding-gate-pure';
import { measuredPositions } from './binding/binding-evidence';
import { TYCHO2 } from '../tycho2-source';
import { HIP2 } from '../sources/hip2-source';
import { GAIA_ASTROMETRY } from '../sources/gaia-astrometry-source';
import { GAIA_HIP_XMATCH } from '../parse/gaia-hip-xmatch-source';
import { readFloorSelection } from './magnitude-term/magnitude-selection';
import { HIPPARCOS_EPOCH_JYEAR } from '../../../src/astro-core/astronomy-constants';
import { pushTo } from '../../util/map-buckets-pure';
import { carriedTo, isMoving, separationArcsec, type MovingPosition } from '../measured-position/measured-position-pure';
import { gaiaPosition } from '../measured-position/source-positions-pure';
import { HIPPARCOS_FORWARD_TOLERANCE_ARCSEC, hipparcosAstrometry, hipReadings, placedSources, type HipReadings } from './positional-witness/positional-witness-pure';
import type { NearSource } from './positional-witness/positional-witness-pure';
import { SIMBAD_SPTYPE } from '../spectral/simbad-sptype-source';
import { MEMBERSHIP_COUNTS } from './membership-manifest-expected-json';
import { committedSnapshot } from '../../util/sources/source';
import { matchSpineToManifest, withSpineDiffs, type SpineMatch } from './spine-match-pure';
import { MERGE_DIVERGENCE } from './merge-divergence-tsv';
import {
  MEMBERSHIP_CODES, membershipTotals, type MembershipCounts, type MembershipDerivedCounts,
} from './membership-lineage-pure';
import { flattenStages } from '../../util/counts/count-stages-pure';
import { ADDITIONS_LEDGER } from './additions-ledger-tsv';
import { ADDITION_REASONS, COMPONENT_REASON_PREFIX, LABEL_DROP_REASONS } from './ledger-rows-pure';
import { confirmsLabel } from '../classic-ids/label-merge/label-merge-pure';
import { BINDING_REVIEW } from './binding-review-tsv';
import { bindingReviewKey } from './ledger-rows-pure';
import { LABEL_DROPS } from './label-drops-tsv';
import { CELL_DISPOSITIONS } from './merge-derivation/cell-dispositions-source';
import { pairEntries } from './merge-derivation/pair-rule/pair-rule-pure';
import { SIMBAD_TYC_HD } from '../simbad/simbad-tyc-hd-source';
import { hdNumbers } from '../simbad/simbad-tyc-hd-parse';
import {
  isSolRecord,
  MEMBERSHIP_MANIFEST,
  manifestDesignations,
  type ManifestRecord,
} from './membership-manifest-tsv';
import { PUBLIC_FILES } from '../../../src/catalog-format/public-artifacts/public-artifacts';
import { BUILD_FILES } from '../../../src/catalog-format/pipeline-outputs/build-files';
import { ascending, compareCodeUnits } from '../../../src/astro-core/order-pure';

const SPINE_PATH = resolve(REPO_ROOT, INHERITED_SPINE.file);
const MANIFEST_PATH = resolve(REPO_ROOT, MEMBERSHIP_MANIFEST.file);
const LEDGER_PATH = resolve(REPO_ROOT, ADDITIONS_LEDGER.file);
const REQUEST_PATH = ASTROMETRY_REQUEST_OUTPUTS.files.request;
const committedRequest = (): Set<string> => new Set(readSourceIdRequest(
  readFileSync(REQUEST_PATH, 'utf-8'), { file: REQUEST_PATH, hint: 'Run `pnpm run build:astrometry-request`.' },
).map(String));
const POSITION_NAMED_ROWS = 231;
const POSITION_DISPUTED_ROWS = 1;
// Each is a magnitude refusal: binding/README.md#the-star-a-hips-position-names.
const PLACED_ELSEWHERE_HIPS: readonly number[] = [14669, 23873, 88745];
// merge-derivation/pair-rule/README.md#simbads-name-for-the-entry
const PAIR_HDS_SIMBAD_CONTRADICTS: readonly number[] = [3885, 13914, 78727, 88404, 96858, 107241];
// Close pairs whose WGSN HIP and HR name different components; a new name here is a mislettered pair to fix, not to list.
const WGSN_HIP_HR_SPLIT = ['Guniibuu', 'Tegmine'];

const queue = BINDING_REVIEW.parse(readFileSync(resolve(REPO_ROOT, BINDING_REVIEW.file), 'utf-8'));
const dispositions = BINDING_REVIEW_DISPOSITIONS.read();

const inputsReadable = [SPINE_PATH, MANIFEST_PATH, LEDGER_PATH].every(lfsContentReadable);
const built = [
  publicFile(CATALOG_MANIFEST_FILENAME),
  publicFile(PUBLIC_FILES.searchIndex),
  resolve(REPO_ROOT, BUILD_FILES.catalogRowIndexMap),
].every(existsSync);

const snapshot = flattenStages(committedSnapshot(MEMBERSHIP_COUNTS)) as MembershipCounts & MembershipDerivedCounts;
const expected = membershipTotals(snapshot);

function tally(sets: Iterable<readonly string[]>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const set of sets) {
    for (const d of set) counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  return counts;
}

function differences(a: Map<string, number>, b: Map<string, number>): string[] {
  return [...new Set([...a.keys(), ...b.keys()])]
    .filter((d) => (a.get(d) ?? 0) !== (b.get(d) ?? 0))
    .map((d) => `${d}: ${a.get(d) ?? 0} vs ${b.get(d) ?? 0}`)
    .sort();
}

// Both files are regular git, so this runs in every job.
describe('binding review dispositions', () => {
  it('disposes every review-queue row on the id the row states', () => {
    expect(queue).toHaveLength(expected.reviewRows);
    const queued = new Map(queue.map((r) => [bindingReviewKey(r), r]));
    for (const [key, d] of dispositions) {
      expect(queued.has(key), key).toBe(true);
      expect(d.derived_source_id, key).toEqual(queued.get(key)!.derived_source_id);
    }
    expect(dispositions.size).toBe(
      Object.values(expected.dispositions).reduce((a, n) => a + n, 0),
    );
    const byVerdict = new Map<string, number>();
    for (const row of queue) byVerdict.set(row.verdict, (byVerdict.get(row.verdict) ?? 0) + 1);
    expect(Object.fromEntries(byVerdict)).toEqual(
      Object.fromEntries(Object.entries(expected.reviewByVerdict).filter(([, n]) => n > 0)),
    );
  });
});

/** Measured 2026-12-29. */
const MOTIONLESS_NAMED_HIPS = 1806;
const MOTIONLESS_DISPUTED_HIPS = 49;

describe.skipIf(!inputsReadable)('membership manifest ↔ inherited spine', () => {
  let spine: SpineRow[];
  let manifest: ManifestRecord[];
  /** The spine with every cell its record ships otherwise, off merge-divergence.tsv. */
  let shipped: SpineRow[];
  let match: SpineMatch;
  /** SIMBAD's one source per HIP, as the identity witness reads it. */
  let simbadByHip: Map<number, string | null>;
  let positions: MeasuredPositions;
  let readings: HipReadings;

  beforeAll(() => {
    const hip2 = HIP2.read().astrometry;
    readings = hipReadings(hip2, TYCHO2.read());
    positions = measuredPositions(GAIA_ASTROMETRY.read(), hip2, readings, GAIA_HIP_XMATCH.read().sources);
    const sptype = SIMBAD_SPTYPE.read();
    simbadByHip = indexSimbadSources(sptype.xids, sptype.sourcelessXids).byHip;
    spine = INHERITED_SPINE.parse(readFileSync(SPINE_PATH, 'utf-8'));
    manifest = MEMBERSHIP_MANIFEST.parse(readFileSync(MANIFEST_PATH, 'utf-8'));
    const lineOf = new Map(manifest.flatMap((r) => (r.originKey.startsWith('spine:') ? [[recordKey(r), Number(r.originKey.slice('spine:'.length)) - spineLine(0)]] : [])));
    shipped = withSpineDiffs(spine, readArtifact(MERGE_DIVERGENCE), (d) => lineOf.get(recordKey(d)) ?? -1);
    match = matchSpineToManifest(
      shipped.map(spineDesignations),
      manifest,
      SAMEAS_OVERRIDES.read(),
    );
  }, 180_000);

  // see binding/README.md#identity-outranks-a-blended-magnitude
  it('draws no HIP\'s SIMBAD-named star twice outside the review queue, but where the HIP\'s position names another star', () => {
    const onBrightness = new Set(manifest.filter((r) => r.term === 'magnitude').map((r) => r.gaiaSourceId));
    const queuedHips = new Set(queue.map((r) => Number(r.hip)));
    const twice = manifest.filter((r) => r.term === 'primaries' && r.hip !== null
      && positions.placed(r.hip)?.sourceId !== r.gaiaSourceId
      && onBrightness.has(simbadByHip.get(r.hip) ?? null)).map((r) => r.hip);
    expect(twice.filter((hip) => !queuedHips.has(hip!))).toEqual([]);
    expect(twice).toHaveLength(16);
    expect(queue.filter((r) => r.verdict === 'unconfirmed')).toHaveLength(16);
    const identified = Object.entries(snapshot as Readonly<Record<string, number>>)
      .filter(([code]) => /binding\.identified\./.test(code))
      .reduce((total, [, n]) => total + n, 0);
    expect(identified).toBe(30);
  });

  // binding/README.md#the-star-a-hips-position-names
  it('ships every HIP on the source its position names, but the rows the magnitude gate keeps off it', () => {
    const elsewhere = manifest.filter((r) => r.term === 'primaries' && r.hip !== null).flatMap((r) => {
      const placed = positions.placed(r.hip!);
      return placed === null || placed.sourceId === r.gaiaSourceId ? [] : [r.hip];
    });
    expect(elsewhere.sort((a, b) => a! - b!)).toEqual(PLACED_ELSEWHERE_HIPS);
  });

  // positional-witness/README.md#a-source-with-no-motion
  it('pins the HIPs whose named source has no motion of its own, and those another motion took it from', () => {
    const sources = new Map([...GAIA_ASTROMETRY.read()].map(([sourceId, row]) => [sourceId, gaiaPosition(row)]));
    const motionless = (r: HipReadings) => [...placedSources(sources, r).values()].filter((p) => !isMoving(sources.get(p.sourceId)!)).length;
    const named = motionless(readings);
    expect(named).toBe(MOTIONLESS_NAMED_HIPS);
    expect(motionless({ ...readings, others: [], othersNear: () => [] }) - named).toBe(MOTIONLESS_DISPUTED_HIPS);
  });

  // The index searches at one epoch and tests each pair at its own: a pair it never offers is lost without a word.
  it('finds every HIP a search eight times as wide finds within the tolerance', () => {
    const REACH_ARCSEC = 32;
    const cell = (c: number) => Math.floor(c / ((REACH_ARCSEC / 3600) * (Math.PI / 180)));
    const cells = new Map<string, { hip: number; position: MovingPosition }[]>();
    for (const [hip, row] of HIP2.read().astrometry) {
      const position = hipparcosAstrometry(row);
      if (position === null) continue;
      const u = carriedTo(position, HIPPARCOS_EPOCH_JYEAR);
      pushTo(cells, `${cell(u.x)},${cell(u.y)},${cell(u.z)}`, { hip, position });
    }
    const near = [-1, 0, 1];
    const missed: string[] = [];
    let found = 0;
    for (const [sourceId, row] of GAIA_ASTROMETRY.read()) {
      const source = gaiaPosition(row);
      if (!isMoving(source)) continue;
      const u = carriedTo(source, HIPPARCOS_EPOCH_JYEAR);
      const wide = near.flatMap((dx) => near.flatMap((dy) => near.flatMap((dz) => (
        cells.get(`${cell(u.x) + dx},${cell(u.y) + dy},${cell(u.z) + dz}`) ?? []))))
        .filter(({ position }) => separationArcsec(source, position) <= HIPPARCOS_FORWARD_TOLERANCE_ARCSEC);
      found += wide.length;
      const offered = new Set(wide.length === 0 ? [] : readings.own(source).map(({ hip }) => hip));
      missed.push(...wide.filter(({ hip }) => !offered.has(hip)).map(({ hip }) => `${sourceId} HIP ${hip}`));
    }
    expect(missed).toEqual([]);
    expect(found).toBeGreaterThan(100_000);
  }, 120_000);

  it('binds the pinned rows on position alone, no link proposing the source', () => {
    expect(expected.bindingByClass.position_witnessed).toBe(POSITION_NAMED_ROWS);
    expect(manifest.filter((r) => r.binding === 'position_witnessed')).toHaveLength(POSITION_NAMED_ROWS);
  });

  describe('the position witness', () => {
    let keptNearHip: Map<number, NearSource[]>;
    let nearHipSourceIds: Set<string>;

    beforeAll(async () => {
      ({ keptNearHip, nearHipSourceIds } = (await readFloorSelection(readings))!);
    }, 180_000);

    // ../astrometry-request/README.md: an unpulled rival leaves a HIP's position weighed over too few.
    it('requests every source a HIP\'s position is weighed over', () => {
      const requested = committedRequest();
      expect(nearHipSourceIds.size).toBeGreaterThan(0);
      expect([...nearHipSourceIds].filter((id) => !requested.has(id))).toEqual([]);
    });

    // see binding/README.md#the-position-witness
    it('draws no unbound HIP\'s floor source as a record of its own', () => {
      const onBrightness = new Set(manifest.filter((r) => r.term === 'magnitude').map((r) => r.gaiaSourceId!));
      const disposed = new Set([...dispositions.values()].map((d) => Number(d.hip)));
      const near = manifest.filter((r) => r.term === 'primaries' && r.hip !== null && r.gaiaSourceId === null
        && !disposed.has(r.hip)).map((r) => ({
        hip: r.hip!, sources: (keptNearHip.get(r.hip!) ?? []).filter((s) => onBrightness.has(s.sourceId)),
      })).filter((r) => r.sources.length > 0);
      expect(near.map((r) => r.hip)).toEqual([]);
    });

    it('binds f Pup (HIP 37096) to its one source, drawn once', () => {
      expect(manifest.filter((r) => r.hip === 37096 && r.term === 'primaries').map((r) => [r.gaiaSourceId, r.binding]))
        .toEqual([['5588312348336552576', 'position_witnessed']]);
      expect(manifest.filter((r) => r.gaiaSourceId === '5588312348336552576')).toHaveLength(1);
    });

    it('binds HIP 84102 to the star it measured, whatever letter SIMBAD gives it, drawn once', () => {
      expect(manifest.filter((r) => r.gaiaSourceId === '1341225274729847424').map((r) => [r.hip, r.binding]))
        .toEqual([[84102, 'position_witnessed']]);
    });

    it('queues the rows Gaia\'s HIP cross-match disputes', () => {
      expect(snapshot['membership.binding.position-disputed'] + snapshot['membership.addition-binding.position-disputed'])
        .toBe(POSITION_DISPUTED_ROWS);
    });
  });

  // binding/README.md#a-hip-on-neither-component-is-the-systems: SIMBAD files
  // HIP 40476 on the system HD 69445, and every witness names A's source.
  it('keeps HIP 40476 on HD 69445 A\'s source, with B its own record', () => {
    expect(simbadByHip.has(40476)).toBe(false);
    const record = manifest.filter((r) => r.hip === 40476);
    expect(record.map((r) => [r.tyc, r.gaiaSourceId])).toEqual([['7122-1231-1', '5548310466041819392']]);
    expect(manifest.filter((r) => r.gaiaSourceId === '5548310466056188416').map((r) => [r.hip, r.term]))
      .toEqual([[null, 'magnitude']]);
  });

  // merge-derivation/pair-rule/README.md#disposing-a-queued-pair
  it('puts HIP 84405 on 36 Oph B, and leaves A its own names', () => {
    expect(manifest.filter((r) => r.tyc === '6820-326-1' || r.tyc === '6820-326-2')
      .map((r) => [r.tyc, r.hip, r.hd, r.hr, r.gl])
      .sort(([a], [b]) => compareCodeUnits(String(a), String(b)))).toEqual([
      ['6820-326-1', null, 155886, 6402, 'Gl 663A'],
      ['6820-326-2', 84405, 155885, 6401, null],
    ]);
  });

  // seeding/README.md#the-hd-of-a-seed: IV/25 and SIMBAD give HD 224598 to the other star.
  it('splits a row AT-HYG made of two stars, and keeps an HD SIMBAD names on both stars of a pair with the HIP', () => {
    const at = (of: (r: ManifestRecord) => boolean) => manifest.filter((r) => r.term === 'primaries' && of(r)).map((r) => [r.tyc, r.hip, r.hd, r.gaiaSourceId]);
    expect(at((r) => r.hd === 224598)).toEqual([['4289-758-1', null, 224598, '2017236741826492032']]);
    expect(at((r) => r.hip === 118240)).toEqual([['4289-638-1', 118240, null, '2017236707466750464']]);
    expect(at((r) => r.hd === 222834 || r.hip === 117081).map(([tyc, hip, hd]) => [tyc, hip, hd]).sort()).toEqual([['6984-1487-1', 117081, 222834]]);
  });

  it('ships an HD SIMBAD gives another star on no pair entry a HIP was placed on, but the pinned ones', () => {
    const cells = CELL_DISPOSITIONS.read();
    const placedOn = new Set([...pairEntries(TYCHO2.read()), ...cells.flatMap((d) => (d.divergence === 'unlinked' && d.cell === 'hip' ? [d.tyc] : []))]);
    const disposed = new Set(cells.flatMap((d) => (d.divergence === 'differs' ? [d.tyc] : [])));
    const simbad = SIMBAD_TYC_HD.read();
    const contradicted = manifest.flatMap(({ tyc, hip, hd }) => {
      if (tyc === null || hip === null || hd === null || !placedOn.has(tyc) || disposed.has(tyc)) return [];
      const answer = simbad.get(tyc);
      return answer === undefined || hdNumbers(answer).includes(hd) ? [] : [hip];
    });
    expect(contradicted.sort(ascending)).toEqual(PAIR_HDS_SIMBAD_CONTRADICTS);
  });

  it('marks one row the Sun, on no identifier', () => {
    expect(manifest.filter(isSolRecord).map(manifestDesignations)).toEqual([['sol:sun']]);
  });

  it('matches the pinned row counts', () => {
    expect(manifest).toHaveLength(expected.manifestRows);
    expect(spine).toHaveLength(expected.spineRows);
  });

  // (i) Every spine row resolves through its designation class to exactly one
  // manifest row — the same SID by construction. The retirement drops no
  // record (/docs/catalog-driver.md#31-retiring-the-spine--the-membership-rule-measured-against-the-primaries: the residual is zero), so there is
  // no drop list for a spine row to land on instead.
  //
  // A FOLD is the one way two spine rows may share a manifest row: AT-HYG carried
  // VV Lyn twice, once as a GJ alone. The pair is named, so no other can arrive.
  it('(i) maps every spine row to exactly one manifest row', () => {
    expect(match.unmatched.slice(0, 20).map((i) => spine[i])).toEqual([]);
    expect(match.multiple.slice(0, 20).map((i) => spine[i])).toEqual([]);
    const targets = match.manifestIndex.filter((i): i is number => i !== null);
    expect(targets.length - new Set(targets).size).toBe(snapshot[MEMBERSHIP_CODES.liveCode('fold')]);
    const byTarget = new Map<number, number[]>();
    match.manifestIndex.forEach((target, line) => { if (target !== null) byTarget.set(target, [...(byTarget.get(target) ?? []), line]); });
    expect([...byTarget.values()].filter((lines) => lines.length > 1).map((lines) => lines.map((l) => spine[l].gl))).toEqual([['Gl 277A', 'Gl 277A']]);
  });

  // (ii) Every manifest row no spine row reaches is on the additions ledger
  // under a closed reason, and every ledger row is one of those — or a
  // `component:` row naming the manifest record it resolved onto.
  it('(ii) ledgers every addition, and nothing else, under the record-parity enum', () => {
    const ledger = ADDITIONS_LEDGER.parse(readFileSync(LEDGER_PATH, 'utf-8'));
    const admitted = ledger.filter((l) => !l.reason.startsWith(COMPONENT_REASON_PREFIX));
    const components = ledger.filter((l) => l.reason.startsWith(COMPONENT_REASON_PREFIX));

    // The magnitude term is unreached by construction and carries no ledger
    // row: its `term` column is the whole ledger for that cohort, since every
    // row of it has the same admission reason
    // (magnitude-term/README.md#the-column-is-the-ledger).
    const unreachedKeys = match.unreached
      .filter((i) => manifest[i].term === 'primaries')
      .map((i) => recordKey(manifest[i]))
      .sort();
    expect(admitted.map(recordKey).sort()).toEqual(unreachedKeys);
    for (const l of admitted) {
      expect((ADDITION_REASONS as readonly string[]).includes(l.reason), l.reason).toBe(true);
    }
    const byReason = new Map<string, number>();
    for (const l of admitted) byReason.set(l.reason, (byReason.get(l.reason) ?? 0) + 1);
    expect(Object.fromEntries(byReason)).toEqual(expected.additionsByReason);

    const manifestKeys = new Set(manifest.map(recordKey));
    const manifestTycs = new Set(manifest.map((r) => r.tyc).filter((t) => t !== null));
    const designations = new Set(manifest.flatMap(manifestDesignations));
    expect(components).toHaveLength(snapshot[MEMBERSHIP_CODES.liveCode('component')]);
    for (const c of components) {
      expect(manifestKeys.has(recordKey(c)), `component row is a manifest row: ${c.tyc}`).toBe(false);
      if (c.tyc !== null) expect(manifestTycs.has(c.tyc), `component TYC admitted: ${c.tyc}`).toBe(false);
      const anchor = c.reason.slice(COMPONENT_REASON_PREFIX.length);
      expect(designations.has(anchor), `anchor ${anchor} is a manifest designation`).toBe(true);
    }
  });

  it('keys every row on a designation and carries no duplicate source_id', () => {
    const ids = manifest.map((r) => r.gaiaSourceId).filter((s) => s !== null);
    expect(new Set(ids).size).toBe(ids.length);
    expect(manifest.filter((r) => manifestDesignations(r).length === 0)).toEqual([]);
    expect(manifest.filter((r) => manifestDesignations(r).includes('sol:sun'))).toHaveLength(1);
  });

  // build:astrometry-request reads no manifest, so nothing in its construction
  // says a binding's source was requested; this is what does.
  it.skipIf(!lfsContentReadable(REQUEST_PATH))('requests every primaries row\'s source', () => {
    const unrequested = unrequestedBindings(manifest, committedRequest()).map(recordKey);
    expect(unrequested.slice(0, 20)).toEqual([]);
    expect(unrequested).toHaveLength(0);
  });

  // see ../naming/README.md#string-designations
  describe('↔ the naming authority', () => {
    const designations = readArtifact(WGSN_DESIGNATIONS);
    const index = buildWgsnIndex(readArtifact(WGSN_NAMES), designations);
    const eponyms = EPONYMS.read();
    const drops = NAME_DROPS.read();
    const stringIndex = buildStringDesignationIndex(eponyms, drops);
    const stringRows: readonly StringDesignationRow[] = [...eponyms, ...drops];
    const failures = (records: readonly ManifestRecord[]) => stringDesignationFailures(
      stringRows, stringDesignationReach(stringIndex, records, (r) => index.namesOf(r).length > 0),
    );

    it('keys every eponym and dropped name on exactly one record the authority does not name', () => {
      expect(failures(manifest)).toEqual([]);
    });

    it('ships each WGSN name\'s HR on the record carrying its HIP, but for the pinned pairs it splits', () => {
      const byHip = new Map(manifest.filter((r) => r.hip !== null).map((r) => [r.hip, r]));
      const split = readArtifact(WGSN_NAMES).filter((n) => n.hip !== null && n.hr !== null).flatMap((n) => {
        const record = byHip.get(n.hip!);
        return record !== undefined && (record.hr === n.hr || record.hrAlt.includes(n.hr!)) ? [] : [n.name];
      });
      expect(split.sort()).toEqual(WGSN_HIP_HR_SPLIT);
    });

    it('fails on a row whose record has gone', () => {
      const withoutRoss128 = manifest.filter((r) => r.hip !== 57548);
      expect(failures(withoutRoss128)).toEqual(['Ross 128 (hip:57548) reaches 0 records, not 1']);
    });

    it('ledgers Bayer drops only on records the build gives no Bayer designation, and a sibling holds each', () => {
      const drops = BAYER_DROPS.read();
      expect(drops).toHaveLength(1);
      const bayerOf = (r: ManifestRecord) => index.bayerOf(r);
      for (const drop of drops) {
        const rows = manifest.filter((r) => r.hd === drop.hd);
        expect(rows, `hd ${drop.hd}`).toHaveLength(1);
        expect(bayerOf(rows[0])?.letter ?? null, `hd ${drop.hd}`).toBeNull();

        const [field, cst] = drop.bayer.split(' ');
        const printed = normaliseIv27aBayer(field, cst);
        expect(printed.class, drop.bayer).toBe('bayer');
        if (printed.class !== 'bayer') continue;
        const { letter, sup, dc } = printed.bayer;
        const holders = manifest.filter((r) => {
          const held = bayerOf(r);
          return held !== null && held.letter === letter && held.sup === sup && held.dc === dc;
        });
        expect(holders.length, `${drop.bayer} is held by another record`).toBe(1);
        expect(holders[0]).not.toBe(rows[0]);
      }
    });
  });

  it('ends no gl cell on a null marker or other punctuation', () => {
    expect(manifest.map((r) => r.gl).filter((gl) => gl !== null && /[^A-Za-z0-9.]$/.test(gl))).toEqual([]);
  });

  // A designation two rows carry keys neither of them (/docs/sid.md#41-same-as-equivalence-graph), so
  // the row it would have keyed falls to its next rung — the Gaia id, or
  // nothing. Admission refuses one an existing record answers to, which leaves
  // the spine's own pairs: those key on a HIP the merge left alone, and the
  // count pins them so a label change that makes a new one is visible.
  it('admits no designation another record already answers to', () => {
    const owners = new Map<string, number[]>();
    manifest.forEach((row, i) => {
      for (const d of new Set(manifestDesignations(row))) {
        const list = owners.get(d);
        if (list) list.push(i);
        else owners.set(d, [i]);
      }
    });
    const additions = new Set(match.unreached);
    const shared = [...owners].filter(([, rows]) => rows.length > 1);
    const reachingAnAddition = shared
      .filter(([, rows]) => rows.some((i) => additions.has(i)))
      .map(([d, rows]) => `${d}: ${rows.map((i) => manifest[i].tyc || '(no tyc)').join(', ')}`);
    expect(reachingAnAddition.slice(0, 20)).toEqual([]);
    expect(shared).toHaveLength(snapshot.sharedDesignations);
  });

  // Every disposed row ships the value its disposition settled on, under
  // `reviewed`, or none — and no `reviewed` binding exists without one.
  it('carries every disposed binding as reviewed, and no other', () => {
    // Keyed on the seeded cells, whose GJ the label merge can still replace and whose HD may be an alias since.
    const bySeed = (r: { tyc: string; hip: string; hd: string; gl: string }) => manifest.filter((m) => m.term === 'primaries'
      && (r.tyc === '' ? m.tyc === null : m.tyc === r.tyc) && (r.hip === '' || m.hip === Number(r.hip))
      && (r.tyc !== '' || r.hip !== '' || (m.gl !== null && confirmsLabel('gl', r.gl, m.gl))));
    for (const [key, d] of dispositions) {
      const [row, ...others] = bySeed(d);
      expect([row === undefined, others.length], key).toEqual([false, 0]);
      const value = d.keep_source_id;
      expect([row.gaiaSourceId, row.binding], key)
        .toEqual([value === '' ? null : value, value === '' ? 'none' : 'reviewed']);
    }
    expect(manifest.filter((r) => r.binding === 'reviewed')).toHaveLength(
      [...dispositions.values()].filter((d) => d.keep_source_id !== '').length,
    );
  });

  // Label parity (/docs/catalog-driver.md#62-label-parity): every spine label the manifest leaves out is on the label ledger,
  // keyed on the manifest row it left, under a closed reason.
  it('ledgers every dropped spine label onto its manifest row', () => {
    const drops = LABEL_DROPS.parse(readFileSync(resolve(REPO_ROOT, LABEL_DROPS.file), 'utf-8'));
    const manifestKeys = new Set(manifest.map(recordKey));
    for (const d of drops) {
      expect(manifestKeys.has(recordKey(d)), `label drop keys a manifest row: ${recordKey(d)}`).toBe(true);
      expect(d.cell).toBe('flam');
    }
    expect(Object.fromEntries(LABEL_DROP_REASONS.map((reason) => [reason, drops.filter((d) => d.reason === reason).length])))
      .toEqual(expected.labelDropsByReason);
  });

  // A dropped label is a designation leaving a record, so the identity rules (/docs/catalog-driver.md#7-identity-and-ordering-rules) ask whether it
  // was the one keying it. A Flamsteed number is no designation at all, and an
  // HD only keys a record no higher-laddered cell reaches — but "the row that
  // lost one happened to carry a HIP" is a fact about today's data, not a rule.
  // This is the rule: whatever keys the row now already outranked the cell it
  // lost, so the drop cannot have moved a canonical key.
  it('drops no label that was keying its record', () => {
    const drops = LABEL_DROPS.parse(readFileSync(resolve(REPO_ROOT, LABEL_DROPS.file), 'utf-8'));
    const byKey = new Map(manifest.map((r) => [recordKey(r), r]));
    const moved: string[] = [];
    for (const d of drops) {
      if (d.cell === 'flam') {
        expect(manifestDesignations(byKey.get(recordKey(d))!)
          .some((x) => x.startsWith('flam:'))).toBe(false);
        continue;
      }
      const key = canonicalKeyOf(manifestDesignations(byKey.get(recordKey(d))!));
      if (compareDesignations(key, `hd:${d.value}`) >= 0) moved.push(`${key} vs hd:${d.value}`);
    }
    expect(moved).toEqual([]);
  });

  // (iii) The built catalogue's designation multiset equals the manifest's
  // over the records the build produces: every manifest row less the parked
  // ledger, matched on the five identifier cells both files carry.
  describe.skipIf(!built)('↔ built catalogue', () => {
    it('(iii) ships exactly the manifest\'s designations', async () => {
      const catalog = await loadCatalog();
      const searchIndex = JSON.parse(readFileSync(publicFile(PUBLIC_FILES.searchIndex), 'utf-8')) as SearchEntry[];
      const { bySynth } = JSON.parse(readFileSync(resolve(REPO_ROOT, BUILD_FILES.catalogRowIndexMap), 'utf-8')) as {
        bySynth: Record<string, number>;
      };
      const parked = new Set(parseParkedRecordsTsv(
        readFileSync(resolve(REPO_ROOT, PARKED_LEDGER.file), 'utf-8'),
      ).map((r) => r.recordKey));
      // A stored same-as edge is a THIRD source of designation, beside the
      // manifest and promotion: it states that a synthetic component key and a
      // Gaia source name one star, and the addressing sidecar carries the key
      // onto that record so the naming ladder and binaries.bin can reach the
      // component. The manifest never carries a synth key, so without this the
      // gate reads the registry's own assertion as an invention. A synth key no
      // edge names still fails.
      const bridgedSynthByGaia = new Map<string, string>();
      for (const [synthId, gaiaId] of syntheticGaiaBridges(loadStoredEdges())) {
        bridgedSynthByGaia.set(
          gaiaId, `synth:${synthId.slice(SYNTH_RUNTIME_PREFIX.length)}`,
        );
      }
      const withBridgedSynth = (row: ManifestRecord): string[] => {
        const designations = manifestDesignations(row);
        for (const d of designations) {
          if (!d.startsWith('gaia_dr3:')) continue;
          const synth = bridgedSynthByGaia.get(d.slice('gaia_dr3:'.length));
          if (synth !== undefined) return [...designations, synth];
        }
        return designations;
      };
      const bridgedSynth = new Set(bridgedSynthByGaia.values());
      // A row placement defers ships as the companion promotion mints for its Gaia source (/scripts/catalog/parse/README.md#per-row-pipeline).
      const manifestGaia = new Set(manifest.filter((row) => !parked.has(recordKey(row)))
        .flatMap(manifestDesignations).filter((d) => d.startsWith('gaia_dr3:')));
      const fromBuild = tally(
        catalogRecordDesignations(catalog, searchIndex, bySynth).flatMap((r) => {
          if ((r.flags & FLAG_BINARY_COMPANION_ONLY) === 0) return [r.designations];
          return r.designations.some((d) => manifestGaia.has(d))
            ? [r.designations.filter((d) => !d.startsWith('synth:') || bridgedSynth.has(d))] : [];
        }),
      );
      const fromManifest = tally(
        manifest.filter((row) => !parked.has(recordKey(row))).map(withBridgedSynth),
      );
      const diff = differences(fromBuild, fromManifest);
      expect(diff.slice(0, 20)).toEqual([]);
      expect(diff).toHaveLength(0);
    }, 180_000);
  });
});
