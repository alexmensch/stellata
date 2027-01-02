// Where each lineage stage's files live and how they are named, as output declarations. See README.md.

export interface LineageLayout {
  readonly current: string;
  readonly previous: string;
  readonly diff: string;
}

export function lineageLayout(buildDir: string): LineageLayout {
  return { current: `${buildDir}/lineage`, previous: `${buildDir}/lineage.previous`, diff: `${buildDir}/lineage-diff` };
}

/** Repo-relative. */
export const LINEAGE_REPO_LAYOUT = lineageLayout('build');

/** A stage's files by stem: `<stem>.tsv.gz` each, one `<stage>.header.json`. */
export interface StageLineageSpec<F extends string, S extends string = string> {
  readonly stage: S;
  readonly files: readonly F[];
  /** The stem holding identity rows: the records the stage founds, and those its removals name. */
  readonly identity?: F;
}

/** A stage that writes identity rows. */
export type IdentityStageSpec<F extends string, S extends string = string> = StageLineageSpec<F, S> & { readonly identity: F };

export const BINDING_LINEAGE: StageLineageSpec<'component-binding', 'component-binding'> = {
  stage: 'component-binding',
  files: ['component-binding'],
};

export const RESOLVE_LINEAGE: StageLineageSpec<'resolve', 'resolve'> = {
  stage: 'resolve',
  files: ['resolve'],
};

export const ASTROMETRY_LINEAGE: StageLineageSpec<'astrometry', 'astrometry'> = {
  stage: 'astrometry',
  files: ['astrometry'],
};

export const ORBITS_LINEAGE: StageLineageSpec<'orbits', 'orbits'> = {
  stage: 'orbits',
  files: ['orbits'],
};

export const SYSTEM_PLACEMENT_LINEAGE: StageLineageSpec<'system-placement', 'system-placement'> = {
  stage: 'system-placement',
  files: ['system-placement'],
};

export const PAIRS_LINEAGE: IdentityStageSpec<'pairs' | 'pairs.identity', 'pairs'> = {
  stage: 'pairs',
  files: ['pairs', 'pairs.identity'],
  identity: 'pairs.identity',
};

export const ANCHORS_LINEAGE: StageLineageSpec<'anchors', 'anchors'> = {
  stage: 'anchors',
  files: ['anchors'],
};

export const MASSES_LINEAGE: StageLineageSpec<'masses', 'masses'> = {
  stage: 'masses',
  files: ['masses'],
};

export const CLASSIC_IDS_LINEAGE: StageLineageSpec<'classic-ids', 'classic-ids'> = {
  stage: 'classic-ids',
  files: ['classic-ids'],
};

export const MEMBERSHIP_LINEAGE: IdentityStageSpec<'membership' | 'identity', 'membership'> = {
  stage: 'membership',
  files: ['membership', 'identity'],
  identity: 'identity',
};

export const PLACEMENT_LINEAGE: StageLineageSpec<'placement', 'placement'> = {
  stage: 'placement',
  files: ['placement'],
};

export const BRIGHTNESS_COLOUR_LINEAGE: StageLineageSpec<'brightness-colour', 'brightness-colour'> = {
  stage: 'brightness-colour',
  files: ['brightness-colour'],
};

export const SIZE_LINEAGE: StageLineageSpec<'size', 'size'> = {
  stage: 'size',
  files: ['size'],
};

export const COHERENCE_LINEAGE: StageLineageSpec<'coherence', 'coherence'> = {
  stage: 'coherence',
  files: ['coherence'],
};

export const PROMOTION_LINEAGE: IdentityStageSpec<'promotion' | 'promotion.identity', 'promotion'> = {
  stage: 'promotion',
  files: ['promotion', 'promotion.identity'],
  identity: 'promotion.identity',
};

export const OVERLAP_LINEAGE: StageLineageSpec<'overlap', 'overlap'> = {
  stage: 'overlap',
  files: ['overlap'],
};

export const MULTIPLICITY_LINEAGE: StageLineageSpec<'multiplicity', 'multiplicity'> = {
  stage: 'multiplicity',
  files: ['multiplicity'],
};

/** Allocation's key -> SID file: not `identity`, which names the rows of records a stage founds. */
export const ALLOCATION_SIDS_STEM = 'allocation.sids';

export const ALLOCATION_LINEAGE: StageLineageSpec<'allocation' | typeof ALLOCATION_SIDS_STEM, 'allocation'> = {
  stage: 'allocation',
  files: ['allocation', ALLOCATION_SIDS_STEM],
};

export const NAMING_LINEAGE: StageLineageSpec<'naming', 'naming'> = {
  stage: 'naming',
  files: ['naming'],
};

export const RUNTIME_PAIRS_LINEAGE: StageLineageSpec<'runtime-pairs', 'runtime-pairs'> = {
  stage: 'runtime-pairs',
  files: ['runtime-pairs'],
};

/** A sibling build's allocation stage: its rows, and identity rows carrying each object's designation. */
export function siblingAllocationLineage<S extends string>(stage: S): StageLineageSpec<S | `${S}.identity`, S> {
  return { stage, files: [stage, `${stage}.identity`], identity: `${stage}.identity` };
}

export const CLOUDS_ALLOCATION_LINEAGE = siblingAllocationLineage('allocation-clouds');
export const LOCAL_GROUP_ALLOCATION_LINEAGE = siblingAllocationLineage('allocation-local-group');

/** Keyed by stage as well as stem, so two stages can share one emitArtifacts call. */
export type StageOutputKey<F extends string, S extends string = string> = `lineage:${F}` | `lineage:${S}.header`;

export const stageFileName = (stem: string): string => `${stem}.tsv.gz`;
export const stageHeaderName = (stage: string): string => `${stage}.header.json`;
export const stageDiffName = (stage: string): string => `${stage}.tsv`;

export function stageNames<F extends string>(spec: StageLineageSpec<F>): string[] {
  return [...spec.files.map(stageFileName), stageHeaderName(spec.stage)];
}

export function stageFile(dir: string, stem: string): string {
  return `${dir}/${stageFileName(stem)}`;
}

export function stageHeaderFile(dir: string, stage: string): string {
  return `${dir}/${stageHeaderName(stage)}`;
}

/** The stage's current files, as `declareOutputs` keys. */
export function stageOutputFiles<F extends string, S extends string>(
  layout: LineageLayout, spec: StageLineageSpec<F, S>,
): Record<StageOutputKey<F, S>, string> {
  const files = Object.fromEntries(
    spec.files.map((f) => [`lineage:${f}`, stageFile(layout.current, f)]),
  ) as Record<StageOutputKey<F, S>, string>;
  files[`lineage:${spec.stage}.header`] = stageHeaderFile(layout.current, spec.stage);
  return files;
}

type SpecOutputKey<T> = T extends StageLineageSpec<infer F, infer S> ? StageOutputKey<F, S> : never;

/** Several stages' current files as one set of `declareOutputs` keys, typed so a stage left out of the emission fails to compile. */
export function stagesOutputFiles<const T extends readonly StageLineageSpec<string>[]>(
  layout: LineageLayout, specs: T,
): Record<SpecOutputKey<T[number]>, string> {
  return Object.assign({}, ...specs.map((spec) => stageOutputFiles(layout, spec)));
}

/** The baseline copies and the stage diff, as `declareOutputs` families: emitted
 *  when they exist, deleted when a run does not emit them, and no other stage's
 *  file ever matches. */
export function stageFamilies<F extends string>(layout: LineageLayout, spec: StageLineageSpec<F>) {
  return [
    { dir: layout.previous, member: stageNames(spec), stamped: false },
    { dir: layout.diff, member: [stageDiffName(spec.stage)], stamped: false },
  ];
}
