import { describe, expect, it } from 'vitest';

import { inheritedFrom } from '../../../binaries/multiples-record-pure';
import { MULTIPLES_ROW_KEY } from '../../../binaries/multiples-row-key-pure';
import { invariantCheck, invariantViolations } from '../../lineage/invariants/lineage-invariant-pure';
import {
  foldStageLines, paramsOf, sortLineageLines, stageLineageLine, stageLineageText, type LineageLine,
} from '../../lineage/lineage-row-pure';
import { SEEDED_BRANCH, seededCodeCheck } from '../../lineage/count-block-fixture';
import { makeStar } from '../../parse/star-fixture';
import { sourceRowRef } from '../../../util/sources/row-ref-pure';
import { TYCHO2 } from '../../tycho2-source';
import type { RadiusResolution } from '../../../../src/catalog-format/spectral/physical-radius';
import type {
  LitBrightness, PromotedRow, PromotionStats, RecordRewrite, RowOutcome,
} from '../promotion-outcome';
import { multiplesRow } from '../multiples-fixture';
import {
  decisionRows, PROMOTION_CODES, PROMOTION_INVARIANTS, promotionDecision, promotionLineage, promotionOriginKey, promotionSummary, ownMotionRows, rewriteRows, stillMemberRow,
} from './promotion-lineage-pure';
import { enterPhase } from '../../record/record-phase';

const NO_MOTIONS = { own: new Map(), still: [] };

const row = multiplesRow({ systemId: '22266-1645-AB', comp: 'B' });
const rowOnOwnSource = multiplesRow({ systemId: '22266-1645-AB', comp: 'B', gaiaSourceId: '2595284016771502080' });
const promoted = (outcome: RowOutcome, anchors: Partial<PromotedRow> = {}): PromotedRow => (
  { row, via: 'secondary', outcome, anchor: 'spine:7', systemAnchor: 'spine:7', synthKey: 'synth-22266-1645-B', ...anchors }
);
const recordKey = (idx: number): string => `spine:${idx}`;
const own: LitBrightness = { source: 'own', spectMsFromOwnAbsmag: false, ci: 'own', av: 0.12345, adjustment: null };
const rowsOf = (outcome: RowOutcome, anchors: Partial<PromotedRow> = {}) => decisionRows(promotionDecision(promoted(outcome, anchors), recordKey));
const outcomeRow = (outcome: RowOutcome, anchors: Partial<PromotedRow> = {}) => rowsOf(outcome, anchors)[0];

const OUTCOMES: RowOutcome[] = [
  { kind: 'dropped', reason: 'compound-comp' },
  { kind: 'dropped', reason: 'parked-record', parked: 'spine:2', viaGaia5p: true, ownedFit: true },
  { kind: 'dropped', reason: 'parked-record', parked: 'spine:2', viaGaia5p: false, ownedFit: false },
  { kind: 'adopted', idx: 3, via: 'earlier-mint' },
  { kind: 'adopted', idx: 4, via: 'own-hip', desigConFromAnchor: true, recurated: null },
  { kind: 'minted', idx: 5, synthetic: true, place: 'wds-pair', brightness: { source: 'wds_mag', spectMsFromOwnAbsmag: true, ci: 'spectral_derived', av: 0.5, adjustment: null }, constellationSplit: true },
  { kind: 'minted', idx: 6, synthetic: false, place: 'wds-pair', brightness: own, constellationSplit: false },
  { kind: 'primary-unresolved' },
  { kind: 'unpaired' },
  { kind: 'pair-anchor', ownStar: true },
];
const LINES = OUTCOMES.flatMap((o) => rowsOf(o, { row: rowOnOwnSource })).map((r) => stageLineageLine(PROMOTION_CODES, r));

describe('promotionDecision', () => {
  it('keys every row on its multiples.tsv row', () => {
    expect(promotionOriginKey(row)).toBe('multiples:22266-1645-AB/B');
    expect(rowsOf({ kind: 'pair-anchor', ownStar: true }).map((r) => r.key)).toEqual(['multiples:22266-1645-AB/B']);
  });

  it('writes each variant\'s outcome code first, then one facet row per flag it carries', () => {
    expect(OUTCOMES.map((o) => rowsOf(o, { row: rowOnOwnSource }).map((r) => r.code))).toEqual([
      ['promotion.dropped.compound-comp'],
      ['promotion.dropped.parked-record.gaia-5p', 'promotion.fit.owned'],
      ['promotion.dropped.parked-record.other-route'],
      ['promotion.adopted.earlier-mint'],
      ['promotion.adopted.own-hip', 'promotion.desig-con.from-anchor'],
      [
        'promotion.minted.synthetic', 'promotion.place.wds-pair', 'promotion.brightness.wds-mag', 'promotion.spectral.ms-from-own-absmag',
        'promotion.colour.spectral-derived', 'promotion.dust.edenhofer2024.absmag-only',
        'promotion.constellation.split-from-anchor',
      ],
      [
        'promotion.minted.keyed', 'promotion.place.wds-pair', 'promotion.brightness.own', 'promotion.colour.own',
        'promotion.dust.edenhofer2024.absmag-and-ci',
      ],
      ['promotion.parked.primary-unresolved'],
      ['promotion.parked.unpaired'],
      ['promotion.pair-anchor.own-star'],
    ]);
    expect(() => stageLineageText(PROMOTION_CODES, sortLineageLines(LINES))).not.toThrow();
  });

  it('names a mint on its own motion, and what each member with none was lent', () => {
    const refs = [sourceRowRef(TYCHO2, '1-1-1'), sourceRowRef(TYCHO2, '1-1-1')];
    const cited = { motion: makeStar().motion, via: 'tycho2_pm' as const, evidence: refs };
    expect(ownMotionRows({ originKey: 'spine:7', motion: cited.motion }, cited).map((r) => [r.key, r.code, r.params, r.evidence])).toEqual([
      ['spine:7', 'promotion.motion.own', '{"via":"tycho2_pm"}', ['i259:1-1-1']],
    ]);
    expect(ownMotionRows({ originKey: 'spine:7', motion: makeStar().motion }, cited)).toEqual([]);
    const star = makeStar({ originKey: 'spine:8' });
    const other = makeStar({ originKey: 'spine:9' });
    expect([
      stillMemberRow({ kind: 'lent', star, from: other }), stillMemberRow({ kind: 'none-moves', star }),
      stillMemberRow({ kind: 'beyond-tidal-limit', star, nearest: other }),
    ].map((r) => [r.key, r.code, r.evidence])).toEqual([
      ['spine:8', 'promotion.motion.lent', ['spine:9']],
      ['spine:8', 'promotion.motion.unlent.none-moves', []],
      ['spine:8', 'promotion.motion.unlent.beyond-tidal-limit', ['spine:9']],
    ]);
  });

  it('writes a no-light mint\'s one brightness facet, and no colour or dust row', () => {
    expect(rowsOf({ kind: 'minted', idx: 7, synthetic: true, place: 'wds-pair', brightness: { source: 'no_light' }, constellationSplit: true })
      .map((r) => r.code)).toEqual([
      'promotion.minted.synthetic', 'promotion.place.wds-pair', 'promotion.brightness.unlit', 'promotion.constellation.split-from-anchor',
    ]);
  });

  it('writes a facet row with no evidence, and params only on the dust row', () => {
    const facets = rowsOf(OUTCOMES[6]).slice(1);
    expect(facets.map((r) => [r.code, paramsOf(r), r.evidence])).toEqual([
      ['promotion.place.wds-pair', {}, []],
      ['promotion.brightness.own', {}, []],
      ['promotion.colour.own', {}, []],
      ['promotion.dust.edenhofer2024.absmag-and-ci', { av: '0.1235' }, []],
    ]);
  });

  it('writes the post-pass that changed the minted absmag beside its source', () => {
    const adjusted = (brightness: LitBrightness) => rowsOf({
      kind: 'minted', idx: 6, synthetic: false, place: 'wds-pair', constellationSplit: false, brightness,
    }).slice(2, 4).map((r) => [r.code, paramsOf(r)]);
    expect(adjusted({ ...own, adjustment: { pass: 'blend-split', n: 3 } })).toEqual([
      ['promotion.brightness.own', {}],
      ['promotion.brightness.blend-split', { n: '3' }],
    ]);
    expect(adjusted({ ...own, source: 'dmag_imputed', adjustment: { pass: 'anchor-re-split', anchorIdx: 2 } })).toEqual([
      ['promotion.brightness.dmag-imputed', {}],
      ['promotion.brightness.anchor-re-split', { record: 'spine:2' }],
    ]);
  });

  it('names which values the A_V corrected: absmag unless class-derived, B−V only when observed', () => {
    const dust = (source: 'own' | 'spectral', ci: 'own' | 'spectral_derived' | 'none'): string | undefined => rowsOf({
      kind: 'minted', idx: 6, synthetic: false, place: 'wds-pair', constellationSplit: false,
      brightness: { source, spectMsFromOwnAbsmag: false, ci, av: 0, adjustment: null },
    }).find((r) => r.code.startsWith('promotion.dust.'))?.code;
    expect([
      dust('own', 'own'), dust('own', 'none'), dust('spectral', 'own'), dust('spectral', 'spectral_derived'),
    ]).toEqual([
      'promotion.dust.edenhofer2024.absmag-and-ci', 'promotion.dust.edenhofer2024.absmag-only',
      'promotion.dust.edenhofer2024.ci-only', 'promotion.dust.edenhofer2024.not-applied',
    ]);
  });

  it('names an adopted record by its origin key and the re-curation it took', () => {
    const r = outcomeRow({ kind: 'adopted', idx: 4, via: 'own-id', desigConFromAnchor: false, recurated: 'wds_mag' });
    expect(paramsOf(r)).toEqual({ via: 'secondary', record: 'spine:4', recurated: 'wds_mag' });
  });

  it('codes a held record adopted through copied identifiers alone apart', () => {
    const copied = multiplesRow({ systemId: '16492+4559-BC', comp: 'C', gaiaSourceId: '7', gaiaOrigin: inheritedFrom('A', 'blend') });
    const adopt = (via: 'own-id' | 'own-hip' | 'sameas-bridge') => outcomeRow({ kind: 'adopted', idx: 4, via, desigConFromAnchor: false, recurated: null }, { row: copied });
    expect([adopt('own-id').code, adopt('own-hip').code, adopt('sameas-bridge').code]).toEqual([
      'promotion.adopted.copied-id', 'promotion.adopted.copied-id', 'promotion.adopted.sameas-bridge',
    ]);
  });

  it('names, as a merge, the record a pair anchor is the row\'s star, and decides nothing when the record is another', () => {
    const own = outcomeRow({ kind: 'pair-anchor', ownStar: true }, { anchor: 'gaia-dr3:9' });
    expect([own.code, paramsOf(own)]).toEqual(['promotion.pair-anchor.own-star', { via: 'secondary', record: 'gaia-dr3:9' }]);
    expect(outcomeRow({ kind: 'pair-anchor', ownStar: false }, { anchor: 'gaia-dr3:9' }).code).toBe('promotion.pair-anchor.other-record');
    expect(() => outcomeRow({ kind: 'pair-anchor', ownStar: true }, { anchor: null })).toThrow(/pair anchor with no record/);
  });

  it('names the record a merge-effect drop merges into', () => {
    const r = outcomeRow({ kind: 'dropped', reason: 'anchor-is-component', idx: 7 });
    expect(r.code).toBe('promotion.dropped.anchor-is-component');
    expect(paramsOf(r)).toEqual({ via: 'secondary', record: 'spine:7' });
  });

  it('cites the parked record whose refused parallax the row would re-serve', () => {
    const r = outcomeRow({ kind: 'dropped', reason: 'parked-record', parked: 'spine:2', viaGaia5p: false, ownedFit: false });
    expect(r.evidence).toEqual(['spine:7', 'spine:2']);
  });

  it('cites the anchor and a distinct system anchor, never the row itself', () => {
    const cite = (anchors: Partial<PromotedRow>): readonly string[] => outcomeRow({ kind: 'primary-unresolved' }, anchors).evidence;
    expect(cite({})).toEqual(['spine:7']);
    expect(cite({ anchor: 'gaia-dr3:9', systemAnchor: 'spine:7' })).toEqual(['gaia-dr3:9', 'spine:7']);
    expect(cite({ anchor: null, systemAnchor: null })).toEqual([]);
    expect(cite({ anchor: 'multiples:22266-1645-AB/B' })).toEqual(['spine:7']);
  });
});

describe('promotion count block', () => {
  it('folds each outcome and facet onto its code, every live code a key', () => {
    const counts = foldStageLines(PROMOTION_CODES, LINES);
    expect(Object.keys(counts)).toEqual([...PROMOTION_CODES.live]);
    expect(counts['promotion.dropped.parked-record.gaia-5p']).toBe(1);
    expect(counts['promotion.dropped.parked-record.other-route']).toBe(1);
    expect(counts['promotion.fit.owned']).toBe(1);
    expect(counts['promotion.minted.synthetic']).toBe(1);
    expect(counts['promotion.minted.keyed']).toBe(1);
    expect(counts['promotion.brightness.wds-mag']).toBe(1);
    expect(counts['promotion.brightness.anchor-collocated']).toBe(0);
    expect(counts['promotion.desig-con.from-anchor']).toBe(1);
  });

  it('a new code reaches the snapshot as a key, and fails the check until the snapshot is refreshed', () => {
    const { drift, refreshed } = seededCodeCheck(PROMOTION_CODES, LINES);
    expect(drift.drifted).toBe(true);
    expect(drift.report).toContain(`promotion.${SEEDED_BRANCH}`);
    expect(refreshed.drifted).toBe(false);
  });

  it('summarises the families as the build log has them', () => {
    const derived: PromotionStats = {
      companionRepositionedInnerToParent: 0,
      companionAnchorNoLight: 0,
      companionBlendDimSkipped: 0, companionBlendDimUnfit: 0, companionBlendDimOutside: 0,
      companionBlendDimGaiaResolved: 0, companionBlendDimBeyondSeparation: 0, companionBlendDimMisfit: 0,
    };
    const summary = promotionSummary(foldStageLines(PROMOTION_CODES, LINES), derived, 7);
    expect(summary).toContain('scanned 7 pair rows; promoted 2 (1 via synthetic ID); already-in-catalog 2 ');
    expect(summary).toContain('refused-parked=2 (via gaia_5p 1, owned fit 1)');
    expect(summary).toContain('(re-curated dmag_imputed=0, wds_mag=0, spectral=0, held=0, ');
  });
});

describe('promotionLineage identity', () => {
  const stars = [
    makeStar(),
    makeStar({
      originKey: 'multiples:22266-1645-AB/B', hip: null, gaiaSourceId: '2595463996992115840',
      syntheticId: 'synth-22266-1645-B',
    }),
  ];

  it('writes one identity row per minted record, and none for a row whose every designation a mint carries', () => {
    const { identity } = promotionLineage([
      promoted({ kind: 'minted', idx: 1, synthetic: false, place: 'wds-pair', brightness: own, constellationSplit: false }),
      promoted({ kind: 'adopted', idx: 0, via: 'earlier-mint' }),
      promoted({ kind: 'pair-anchor', ownStar: true }),
    ], enterPhase('promoted', stars), new Set(), new Map(), NO_MOTIONS);
    expect(identity).toEqual([{
      key: 'multiples:22266-1645-AB/B', tyc: '', hip: '', hd: '', gl: '',
      gaia_source_id: '2595463996992115840',
      designations: ['synth:22266-1645-B', 'gaia_dr3:2595463996992115840'],
    }]);
  });

  it('keys a parked or retired row on the identifier cells it arrived with, and skips one whose every designation is founded', () => {
    const standalone = multiplesRow({ systemId: '19082+3829-_C', comp: 'C', hip: 42, gaiaSourceId: '2099222754064121216' });
    const { identity } = promotionLineage([
      { row: standalone, via: 'unpaired', outcome: { kind: 'unpaired' }, anchor: null, systemAnchor: null, synthKey: 'synth-19082+3829-C' },
      promoted({ kind: 'dropped', reason: 'no-absmag' }),
    ], enterPhase('promoted', stars), new Set(['synth:22266-1645-B']), new Map(), NO_MOTIONS);
    expect(identity).toEqual([
      {
        key: 'multiples:19082+3829-_C/C', tyc: '', hip: '42', hd: '', gl: '',
        gaia_source_id: '2099222754064121216',
        designations: ['hip:42', 'synth:19082+3829-C', 'gaia_dr3:2099222754064121216'],
      },
    ]);
  });

  it('keys a removed or merged row, a pair anchor on its own star among them, on the synthetic key a mint from it would carry; and an anchor on another record on nothing', () => {
    const { identity } = promotionLineage([
      promoted({ kind: 'dropped', reason: 'no-absmag' }, { synthKey: 'synth-22266-1645-B' }),
      promoted({ kind: 'adopted', idx: 1, via: 'sameas-bridge', desigConFromAnchor: false, recurated: null }, {
        row: multiplesRow({ systemId: '22266-1645-AC', comp: 'C' }), synthKey: 'synth-22266-1645-C',
      }),
      promoted({ kind: 'pair-anchor', ownStar: true }, { row: multiplesRow({ systemId: '22266-1645-AD', comp: 'A' }), synthKey: 'synth-22266-1645-A' }),
      promoted({ kind: 'pair-anchor', ownStar: false }, { row: multiplesRow({ systemId: '22266-1645-AE', comp: 'A' }), synthKey: 'synth-22266-1645-Ax' }),
    ], enterPhase('promoted', stars), new Set(), new Map(), NO_MOTIONS);
    expect(identity.map((r) => [r.key, r.designations])).toEqual([
      ['multiples:22266-1645-AB/B', ['synth:22266-1645-B']],
      ['multiples:22266-1645-AC/C', ['synth:22266-1645-C']],
      ['multiples:22266-1645-AD/A', ['synth:22266-1645-A']],
    ]);
  });

  it('carries a keyed mint\'s row synthetic key on its identity row', () => {
    const keyed = makeStar({ originKey: 'multiples:22266-1645-AB/B', hip: null, gaiaSourceId: '2595463996992115840', syntheticId: null });
    const { identity } = promotionLineage([
      promoted({ kind: 'minted', idx: 0, synthetic: false, place: 'wds-pair', brightness: own, constellationSplit: false }),
    ], enterPhase('promoted', [keyed]), new Set(), new Map(), NO_MOTIONS);
    expect(identity.map((r) => r.designations)).toEqual([['gaia_dr3:2595463996992115840', 'synth:22266-1645-B']]);
  });

  it('names each minted record\'s row synthetic key by the record\'s origin key, a keyed mint\'s included', () => {
    const keyed = makeStar({ originKey: 'multiples:22266-1645-AB/B', hip: null, gaiaSourceId: '2595463996992115840', syntheticId: null });
    const { mintSynth } = promotionLineage([
      promoted({ kind: 'minted', idx: 0, synthetic: false, place: 'wds-pair', brightness: own, constellationSplit: false }),
      promoted({ kind: 'dropped', reason: 'no-absmag' }, { synthKey: 'synth-22266-1645-C' }),
    ], enterPhase('promoted', [keyed]), new Set(), new Map(), NO_MOTIONS);
    expect([...mintSynth]).toEqual([['multiples:22266-1645-AB/B', 'synth:22266-1645-B']]);
  });

  it('keys a removed row on no designation membership or a mint of this stage already founds', () => {
    const unpaired = (comp: string, cells: { hip?: number; gaiaSourceId?: string }): PromotedRow => ({
      row: multiplesRow({ systemId: '21050+1243-_X', comp, ...cells }),
      via: 'unpaired', outcome: { kind: 'unpaired' }, anchor: null, systemAnchor: null, synthKey: `synth-21050+1243-${comp}`,
    });
    const { identity } = promotionLineage([
      promoted({ kind: 'minted', idx: 1, synthetic: false, place: 'wds-pair', brightness: own, constellationSplit: false }),
      unpaired('A', { hip: 104066 }),
      unpaired('B', { gaiaSourceId: '2595463996992115840' }),
      unpaired('C', { hip: 104066, gaiaSourceId: '77' }),
    ], enterPhase('promoted', stars), new Set(['hip:104066', 'synth:21050+1243-A', 'synth:21050+1243-B']), new Map(), NO_MOTIONS);
    expect(identity.map((r) => [r.key, r.hip, r.gaia_source_id, r.designations])).toEqual([
      ['multiples:22266-1645-AB/B', '', '2595463996992115840', ['synth:22266-1645-B', 'gaia_dr3:2595463996992115840']],
      ['multiples:21050+1243-_X/C', '', '77', ['synth:21050+1243-C', 'gaia_dr3:77']],
    ]);
  });
});

describe('rewriteRows', () => {
  const classTeff: RadiusResolution = {
    route: 'class-teff', rSun: 1.2, absmag: 4.56789, teffK: 5800, classIndex: 'stated', clamp: null, refusedTeff: null,
  };
  const whiteDwarf: RadiusResolution = { route: 'white-dwarf', rSun: 0.013, refusedTeff: null };
  const rows = (rewrite: RecordRewrite) => rewriteRows('spine:3', rewrite, recordKey);

  it('keys every row on the rewritten record, uncited, its last sizing pass first with that radius\'s route params', () => {
    const [size] = rows({ sizing: { pass: 'blend-split', radius: classTeff }, brightness: [] });
    expect(size).toMatchObject({ key: 'spine:3', role: 'outcome', code: 'promotion.size.blend-split', evidence: [] });
    expect(paramsOf(size)).toEqual({ route: 'class-teff', absmag: '4.5679', class_index: 'stated' });
    expect(paramsOf(rows({ sizing: { pass: 'mint', radius: whiteDwarf }, brightness: [] })[0])).toEqual({ route: 'white-dwarf' });
  });

  it('writes each change to a held record\'s brightness with the value that pass set and its inputs, a dimmed anchor citing the members it lost', () => {
    const out = rows({
      sizing: { pass: 'anchor-re-split', radius: classTeff },
      brightness: [
        { pass: 'recurated', source: 'wds_mag', absmag: 11.36, av: 0.012345, ci: 'own' },
        { pass: 'anchor-re-split', anchorIdx: 7, absmag: 11.4 },
      ],
    });
    expect(out.map((r) => r.code)).toEqual([
      'promotion.size.anchor-re-split', 'promotion.existing.recurated.wds-mag', 'promotion.existing.anchor-re-split',
    ]);
    expect(paramsOf(out[1])).toEqual({ absmag: '11.3600', av: '0.0123', ci_via: 'own' });
    expect(paramsOf(out[2])).toEqual({ absmag: '11.4000', record: 'spine:7' });
    const [, held, dimmed] = rows({
      sizing: { pass: 'anchor-dimmed', radius: classTeff },
      brightness: [
        { pass: 'recurated', source: 'held', absmag: 9, fromPc: 10, toPc: 12.5, avFrom: 0.1, avTo: 0.2 },
        { pass: 'anchor-dimmed', absmag: 1.2, members: ['spine:9', 'multiples:S-AB/B'] },
      ],
    });
    expect(held.code).toBe('promotion.existing.recurated.held');
    expect(paramsOf(held)).toEqual({ absmag: '9.0000', from_pc: '10', to_pc: '12.5', av_from: '0.1000', av_to: '0.2000' });
    expect(dimmed.code).toBe('promotion.existing.anchor-dimmed');
    expect(paramsOf(dimmed)).toEqual({ absmag: '1.2000' });
    expect(dimmed.evidence).toEqual(['multiples:S-AB/B', 'spine:9']);
  });

  it('adds the rewrites to the stage\'s lines, each a code the writer accepts', () => {
    const star = makeStar({ originKey: 'spine:3' });
    const { lineage } = promotionLineage([], enterPhase('promoted', [star]), new Set(), new Map([[star, {
      sizing: { pass: 'recurated', radius: classTeff },
      brightness: [{ pass: 'recurated', source: 'spectral', absmag: 5, av: 0, ci: 'spectral_derived' }],
    }]]), NO_MOTIONS);
    expect(lineage.map((r) => r.code)).toEqual(['promotion.size.recurated', 'promotion.existing.recurated.spectral']);
    const lines = sortLineageLines(lineage.map((r) => stageLineageLine(PROMOTION_CODES, r)));
    expect(() => stageLineageText(PROMOTION_CODES, lines)).not.toThrow();
  });
});

describe('PROMOTION_INVARIANTS', () => {
  const violations = (lines: LineageLine[]) => invariantViolations(PROMOTION_INVARIANTS, lines);
  const [, bridged, , unlent] = violations([]).map((v) => v.stale.map((s) => s.name));
  const rowAt = (key: string) => {
    const [systemId, comp] = key.slice(`${MULTIPLES_ROW_KEY.id}:`.length).split('/');
    return multiplesRow({ systemId, comp });
  };
  const linesOf = (keys: readonly string[], outcome: RowOutcome) => keys.flatMap((key) =>
    decisionRows(promotionDecision({ ...promoted(outcome), row: rowAt(key) }, recordKey)).map((r) => stageLineageLine(PROMOTION_CODES, r)));
  const anchorIsComponent: RowOutcome = { kind: 'dropped', reason: 'anchor-is-component', idx: 7 };
  const sameasBridge: RowOutcome = { kind: 'adopted', idx: 3, via: 'sameas-bridge', desigConFromAnchor: false, recurated: null };

  const mover = makeStar({ originKey: 'spine:9' });
  const unlentLines = (keys: readonly string[]) => keys.map((originKey) => (
    stageLineageLine(PROMOTION_CODES, stillMemberRow({ kind: 'beyond-tidal-limit', star: makeStar({ originKey }), nearest: mover }))
  ));

  it('excepts the 6 same-as bridged rows and the 8 unlent records by key, and nothing else', () => {
    expect(bridged).toHaveLength(6);
    expect(unlent).toHaveLength(8);
    expect(PROMOTION_INVARIANTS.map((v) => v.exceptions.kind)).toEqual(['rule', 'named', 'rule', 'named', 'rule']);
  });

  it('holds over exactly the named rows', () => {
    const lines = [...linesOf(bridged, sameasBridge), ...unlentLines(unlent)];
    expect(violations(lines).map(invariantCheck).map((c) => c.kind)).toEqual(['pass', 'pass', 'pass', 'pass', 'pass']);
  });

  it('names every row onto its anchor\'s own record, every anchor-collocated mint, every unlent member and every adoption through a copied id', () => {
    const anchorCollocated: LitBrightness = { ...own, source: 'anchor_collocated' };
    const lines = [
      ...linesOf(['multiples:00001+0001-AB/B'], anchorIsComponent), ...linesOf(bridged, sameasBridge),
      ...linesOf(['multiples:00002+0002-AB/B'], { kind: 'minted', idx: 5, synthetic: true, place: 'wds-pair', brightness: anchorCollocated, constellationSplit: false }),
      ...linesOf(['multiples:00003+0003-BC/C'], { kind: 'adopted', idx: 3, via: 'own-id', desigConFromAnchor: false, recurated: null }),
      ...unlentLines([...unlent, 'spine:4']),
    ];
    expect(violations(lines).map((v) => v.rows.map((r) => r.key))).toEqual([
      ['multiples:00001+0001-AB/B'], [], ['multiples:00002+0002-AB/B'], ['spine:4'],
      ['multiples:00003+0003-BC/C'],
    ]);
  });
});
