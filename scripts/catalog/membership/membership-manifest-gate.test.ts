// See README.md#the-parity-gate.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { REPO_ROOT, lfsContentReadable, publicFile } from '../../util/paths';
import { isReadable, readArtifact } from '../../util/sources/source';
import { BAYER_DROPS } from '../naming/bayer-drops-source';
import { normaliseIv27aBayer } from '../naming/wgsn-normalise-pure';
import { BSC5 } from '../classic-ids/bsc5-source';
import { flamsteedText } from '../flamsteed/flamsteed-text-pure';
import { flamsteedCatalogue, starNumbers } from '../flamsteed/wagman-pure';
import { WAGMAN_COUNTS, WAGMAN_STARS } from '../flamsteed/wagman-source';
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
  SYNTH_RUNTIME_PREFIX,
  syntheticGaiaBridges,
} from '../../sid/sid-pure';
import { loadStoredEdges } from '../../sid/stored-edges';
import { loadCatalog } from '../catalog-lookup';
import {
  FLAG_BINARY_COMPANION_ONLY, type SearchEntry, CATALOG_MANIFEST_FILENAME,
} from '../../../src/catalog-format/record/catalog-pure';
import { recordKey } from '../lineage/identity/identity-pure';
import { PARKED_LEDGER, parseParkedRecordsTsv } from '../distance/parallax/parked-ledger-tsv';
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
import { unaccounted } from './release-baseline/release-changes-pure';
import { RELEASE_CHANGE_LIST } from './release-baseline/release-changes-tsv';
import { RELEASE_REKEYS } from './release-baseline/release-rekeys-tsv';
import { RELEASE_MANIFEST } from './release-baseline/release-manifest-source';
import {
  MEMBERSHIP_CODES, membershipTotals, type MembershipCounts, type MembershipDerivedCounts,
} from './membership-lineage-pure';
import { flattenStages } from '../../util/counts/count-stages-pure';
import { ADDITIONS_LEDGER } from './additions-ledger-tsv';
import { ADDITION_REASONS, COMPONENT_REASON_PREFIX } from './ledger-rows-pure';
import { confirmsLabel } from '../classic-ids/label-merge/label-merge-pure';
import { BINDING_REVIEW } from './binding-review-tsv';
import { bindingReviewKey } from './ledger-rows-pure';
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
import { GLIESE } from '../gliese-source';
import { lookupGlieseOwnRow } from '../gliese-parse-pure';
import { V70A_LISTED } from './v70a-listed-tsv';
import { ORIGIN_KEYS } from './origin-keys';
import { v70aRowsByNumber } from './seeding/seed-records-pure';
import { PUBLIC_FILES } from '../../../src/catalog-format/public-artifacts/public-artifacts';
import { BUILD_FILES } from '../../../src/catalog-format/pipeline-outputs/build-files';
import { ascending, compareCodeUnits } from '../../../src/astro-core/order-pure';

const MANIFEST_PATH = resolve(REPO_ROOT, MEMBERSHIP_MANIFEST.file);
const LEDGER_PATH = resolve(REPO_ROOT, ADDITIONS_LEDGER.file);
const REQUEST_PATH = ASTROMETRY_REQUEST_OUTPUTS.files.request;
const committedRequest = (): Set<string> => new Set(readSourceIdRequest(
  readFileSync(REQUEST_PATH, 'utf-8'), { file: REQUEST_PATH, hint: 'Run `pnpm run build:astrometry-request`.' },
).map(String));
const POSITION_NAMED_ROWS = 230;
const POSITION_DISPUTED_ROWS = 1;
// Each is a magnitude refusal: binding/README.md#the-star-a-hips-position-names.
const PLACED_ELSEWHERE_HIPS: readonly number[] = [14669, 23873, 88745];
// merge-derivation/pair-rule/README.md#simbads-name-for-the-entry
const PAIR_HDS_SIMBAD_CONTRADICTS: readonly number[] = [3885, 13914, 78727, 88404, 96858, 107241];
// Close pairs whose WGSN HIP and HR name different components; a new name here is a mislettered pair to fix, not to list.
const WGSN_HIP_HR_SPLIT = ['Guniibuu', 'Tegmine'];

const queue = BINDING_REVIEW.parse(readFileSync(resolve(REPO_ROOT, BINDING_REVIEW.file), 'utf-8'));
const dispositions = BINDING_REVIEW_DISPOSITIONS.read();

const inputsReadable = [MANIFEST_PATH, LEDGER_PATH].every(lfsContentReadable);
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

describe.skipIf(!inputsReadable)('membership manifest', () => {
  let manifest: ManifestRecord[];
  /** The additions ledger's admitted records. */
  let additionKeys: Set<string>;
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
    manifest = MEMBERSHIP_MANIFEST.parse(readFileSync(MANIFEST_PATH, 'utf-8'));
    additionKeys = new Set(readArtifact(ADDITIONS_LEDGER).filter((l) => !l.reason.startsWith(COMPONENT_REASON_PREFIX)).map(recordKey));
  });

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
  });

  it('binds the pinned rows on position alone, no link proposing the source', () => {
    expect(expected.bindingByClass.position_witnessed).toBe(POSITION_NAMED_ROWS);
    expect(manifest.filter((r) => r.binding === 'position_witnessed')).toHaveLength(POSITION_NAMED_ROWS);
  });

  it('ships every number Flamsteed gave a star, and no other', () => {
    const shipped = new Set(manifest.flatMap(({ flam }) => (flam === null ? [] : [flamsteedText(flam)])));
    const his = starNumbers(flamsteedCatalogue(WAGMAN_STARS.read(), WAGMAN_COUNTS.read(), BSC5.read()));
    expect([...his].filter((text) => !shipped.has(text))).toEqual([]);
    expect([...shipped].filter((text) => !his.has(text))).toEqual([]);
    expect(his.size).toBe(2828);
  });

  describe('the position witness', () => {
    let keptNearHip: Map<number, NearSource[]>;
    let nearHipSourceIds: Set<string>;

    beforeAll(async () => {
      ({ keptNearHip, nearHipSourceIds } = (await readFloorSelection(readings))!);
    });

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
  });

  // release-baseline/README.md#the-gate
  it.skipIf(!isReadable(RELEASE_MANIFEST) || !isReadable(RELEASE_REKEYS))('(i) lists every difference from the last release, and no other', () => {
    const problems = unaccounted(RELEASE_MANIFEST.read(), manifest, {
      changes: readArtifact(RELEASE_CHANGE_LIST), rekeys: readArtifact(RELEASE_REKEYS),
    }, SAMEAS_OVERRIDES.read());
    expect(problems.slice(0, 20)).toEqual([]);
    expect(problems).toHaveLength(0);
  });

  it('(ii) ledgers every addition, and nothing else, under the record-parity enum', () => {
    const ledger = ADDITIONS_LEDGER.parse(readFileSync(LEDGER_PATH, 'utf-8'));
    const admitted = ledger.filter((l) => !l.reason.startsWith(COMPONENT_REASON_PREFIX));
    const components = ledger.filter((l) => l.reason.startsWith(COMPONENT_REASON_PREFIX));

    const primaries = new Set(manifest.filter((r) => r.term === 'primaries').map(recordKey));
    expect(admitted.map(recordKey).filter((key) => !primaries.has(key))).toEqual([]);
    expect(additionKeys.size).toBe(admitted.length);
    expect(manifest.filter((r) => r.term !== 'magnitude' && !additionKeys.has(recordKey(r)))).toHaveLength(expected.seededAdmits);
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

  // seeding/README.md#the-rows-it-lists
  it.skipIf(!isReadable(GLIESE))('puts every V/70A row on a record or on the coded list, never both', () => {
    const gliese = GLIESE.read();
    const answered = new Set(manifest.flatMap(({ gl }) => lookupGlieseOwnRow(gliese, gl)?.ref.row ?? []));
    const founding = new Set(manifest.map(({ originKey }) => originKey));
    const listed = new Set(readArtifact(V70A_LISTED).map((r) => `${r.name}|${r.comp}`));
    const stars = [...v70aRowsByNumber(gliese).values()].flat();
    const misfiled = stars.filter((r) => (answered.has(r.ref.row) || founding.has(ORIGIN_KEYS.v70a(r.ref.row))) === listed.has(`${r.name}|${r.comp}`));
    expect(misfiled.map((r) => `${r.name}${r.comp}`)).toEqual([]);
    expect(stars.filter((r) => listed.has(`${r.name}|${r.comp}`))).toHaveLength(listed.size);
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
  // the roster's own pairs: those key on a HIP the merge left alone, and the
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
    const shared = [...owners].filter(([, rows]) => rows.length > 1);
    const reachingAnAddition = shared
      .filter(([, rows]) => rows.some((i) => additionKeys.has(recordKey(manifest[i]))))
      .map(([d, rows]) => `${d}: ${rows.map((i) => manifest[i].tyc || '(no tyc)').join(', ')}`);
    expect(reachingAnAddition.slice(0, 20)).toEqual([]);
    expect(shared).toHaveLength(snapshot.sharedDesignations);
  });

  // Every disposed row ships the value its disposition settled on, under
  // `reviewed`, or none — and no `reviewed` binding exists without one.
  it('carries every disposed binding as reviewed, and no other', () => {
    // Keyed on the seeded cells, whose GJ the label merge can still replace and whose HD may be an alias since.
    const bySeed = (r: { tyc: string; hip: string; hd: string; gl: string }) => {
      const placed = manifest.filter((m) => m.term === 'primaries'
        && (r.tyc === '' ? m.tyc === null : m.tyc === r.tyc) && (r.hip === '' || m.hip === Number(r.hip)));
      if (r.tyc !== '' || r.hip !== '') return placed;
      const exact = placed.filter((m) => m.gl === r.gl);
      return exact.length > 0 ? exact : placed.filter((m) => m.gl !== null && confirmsLabel('gl', r.gl, m.gl));
    };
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
    });
  });
});
