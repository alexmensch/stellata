// The star ObjectKindModule — catalog + search-index load and the star
// kind's capability legs. The render layers are StarPipeline's. See ./README.md.

import * as THREE from 'three';
import {
  CATALOG_MANIFEST_FILENAME,
  type SearchEntry,
} from '../../catalog-format/record/catalog-pure';
import type { BinariesData } from '../binaries/binaries-loader';
import * as starPhysics from '../camera/controls/star-physics';
import type { FocusableProvider } from '../camera/focus/focus-target';
import { chartPlateauDistancePc } from '../chart-mode/chart-disc-pure';
import type { FocusCardProvider } from '../focus-card/focus-card-types';
import { createStarFocusProvider } from '../focus-card/star-focus-provider';
import { resolveStarName } from '../format/star-companion-format';
import { formatStarHover } from '../hover/formatters/star-hover-format';
import type { HoverHit, HoverProvider } from '../hover/hover-types';
import type {
  KindContext,
  KindLoadProgress,
  KindSearchEntry,
  ObjectKindModule,
} from '../kinds/kind-module';
import { isDecodedRecord, loadCatalog, type Catalog } from '../loaders/catalog-loader';
import type { SceneLayer } from '../scene/scene-layer';
import { StarShardTable } from './shards/star-shard-table';
import { catalogShard } from './shards/star-shards-pure';
import { tToJdUt } from '../solar-system/time/time';
import { buildStarLabels, seedStarLabelsFromNames } from '../typeahead/star-name-tables';
import { loadSearchIndex } from '../typeahead/search-index-host';
import type { SearchIndexPayload } from '../typeahead/search-index-payload';
import { MIN_PHYSICAL_RADIUS_R_SUN, R_SUN_PC } from '../../astro-core/astronomy-constants';
import type { Late, LateState } from '../util/late/late';
import { catalogSidDomain } from '../loaders/catalog-sid-domain';
import { PUBLIC_FILES } from '../../catalog-format/public-artifacts/public-artifacts';
import { recordHasLight } from '../../catalog-format/record/catalog-pure';

export interface StarModuleRuntime {
  /** Local-frame position of star `idx` into `out` (StarFrame). */
  localPositionInto(idx: number, out: THREE.Vector3): THREE.Vector3;
  /** Where star `idx` is drawn, float64 absolute (FocusController). */
  starLiveAbsoluteInto(idx: number, out: THREE.Vector3): THREE.Vector3;
  /** Auto-park distance for star `idx` (FocusController). */
  parkDistForStar(idx: number): number;
  /** Rendered disc diameter in CSS px — the shader-sizing CPU mirror. */
  renderedSizePx(idx: number): number;
  /** Peak-amplitude opaque-disc diameter in CSS px (`renderedDiscPxAtPeak`). */
  peakDiscSizePx(idx: number): number;
  /** The Picker's star pick, shared by hover and the click FSM. */
  pickStarHit(clientX: number, clientY: number, pixelThreshold: number): HoverHit | null;
  /** The observe-anchor hide (StarPipeline); null unhides. */
  setHiddenStar(idx: number | null): void;
  /** Orbital elements for the companion lines. Read per format call — the
   *  shell attaches binaries after the card provider is built. */
  binaries: Late<BinariesData>;
}

export interface StarKindModule extends ObjectKindModule<'star'> {
  /** Valid after `load`. */
  readonly catalog: Catalog;
  /** The kind's population shards mapped into flat Target.idx space —
   *  the catalog is shard 0. Valid after `load`. */
  readonly shardTable: StarShardTable;
  /** Valid after `load`. */
  readonly searchIndex: SearchEntry[];
  /** Star idx → display label, derived from the search index. One map
   *  instance for the module's lifetime, filled in place when the index
   *  lands, so a consumer that captured it at boot sees the labels appear.
   *  Chart mode and the planet card's host breadcrumb read the same
   *  table the module's own name ladder does. */
  readonly starLabels: Map<number, string>;
  /** Fills into `starLabels` and its sibling tables, counted
   *  (`../focus-card/README.md#surfaces-retained-over-a-growing-catalogue`).
   * */
  derivedGeneration(): number;
  /** Valid after `ready` — `../typeahead/README.md#the-search-index-worker`.
   * */
  readonly searchTables: SearchIndexPayload;
  /** Settles when the whole catalogue and the search index have landed and
   *  every table derived from them is built. `load` resolves far earlier —
   *  on the catalogue's first chunk — so anything needing the COMPLETE
   *  population waits here instead (`../loaders/README.md#progressive-catalog-load`).
   * */
  readonly ready: Promise<void>;
  /** Absolute V magnitude + floored physical radius (pc) of star `idx`;
   *  null out of range or before load. Backs `KindContext.starPhotometry`
   *  — the module owns the catalog, so the formula lives here only. */
  photometry(idx: number): { absMag: number; radiusPc: number } | null;
  setRuntime(runtime: StarModuleRuntime): void;
}

export function createStarKindModule(): StarKindModule {
  let catalog: Catalog | null = null;
  let shardTable: StarShardTable | null = null;
  let searchIndex: SearchEntry[] | null = null;
  let ctx: KindContext | null = null;
  let runtime: StarModuleRuntime | null = null;
  let ready: Promise<void> = Promise.resolve();
  let offRecords: (() => void) | null = null;
  let offBinaries: (() => void) | null = null;
  let searchTables: SearchIndexPayload | null = null;
  // Filled in place rather than reassigned — every card provider, chart
  // binding and hover formatter captures these at boot, before the search
  // index has landed.
  const starLabels = new Map<number, string>();
  const spectralMap = new Map<number, string>();
  const searchEntryById = new Map<number, SearchEntry>();
  let derivedGeneration = 0;
  const tmpLocal = new THREE.Vector3();

  const nameCtx = () => ({
    starLabels,
    gaiaSourceId: catalog!.gaiaSourceId,
    sid: catalog!.sid,
  });

  const binariesState = (): LateState<BinariesData> =>
    (runtime ? runtime.binaries.state() : { status: 'pending' });

  // A no-light star is not focusable, pinnable or photometric: README.md#no-light-stars.
  const isDrawnStar = (cat: Catalog, idx: number): boolean =>
    isDecodedRecord(cat, idx) && recordHasLight(cat.flags[idx]);

  const photometryOf = (idx: number) => (catalog && isDrawnStar(catalog, idx)
    ? {
      absMag: catalog.absmag[idx],
      radiusPc: Math.max(catalog.physicalRadius[idx], MIN_PHYSICAL_RADIUS_R_SUN) * R_SUN_PC,
    }
    : null);

  return {
    kind: 'star',
    critical: true,

    get catalog(): Catalog {
      if (!catalog) throw new Error('star module read before load');
      return catalog;
    },
    get shardTable(): StarShardTable {
      if (!shardTable) throw new Error('star module read before load');
      return shardTable;
    },
    get searchIndex(): SearchEntry[] {
      if (!searchIndex) throw new Error('star module read before load');
      return searchIndex;
    },
    get starLabels(): Map<number, string> {
      if (!catalog) throw new Error('star module read before load');
      return starLabels;
    },
    get ready(): Promise<void> { return ready; },
    derivedGeneration: () => derivedGeneration,
    get searchTables(): SearchIndexPayload {
      if (!searchTables) throw new Error('star module search tables read before ready');
      return searchTables;
    },
    photometry: photometryOf,
    setRuntime(rt) {
      offBinaries?.();
      runtime = rt;
      // The card's `ready` reads the binaries state, so its settle is a fill.
      offBinaries = rt.binaries.observe(() => { derivedGeneration++; });
    },

    /** Resolves on the catalogue's FIRST chunk, so boot can paint. The
     *  search index is deliberately not awaited here — it is 4.4 MB gzipped
     *  and feeds only search, chart labels and designations, none of which
     *  is on the first-paint path. Both land under `ready`. */
    async load(baseUrl: string, onProgress?: (p: KindLoadProgress) => void): Promise<void> {
      const indexBytes = fetch(`${baseUrl}${PUBLIC_FILES.searchIndex}`).then((r) => {
        if (!r.ok) throw new Error(`${PUBLIC_FILES.searchIndex}: HTTP ${r.status}`);
        return r.arrayBuffer();
      });
      // Handled-marker only — README.md, the star-module.ts bullet.
      indexBytes.catch(() => {});
      catalog = await loadCatalog(
        `${baseUrl}${CATALOG_MANIFEST_FILENAME}`,
        `${baseUrl}${PUBLIC_FILES.constellations}`,
        onProgress,
      );
      shardTable = new StarShardTable([catalogShard(catalog)]);
      // Names ride chunk 0 and every chunk after it, so the label ladder's
      // authority tier is live from first paint — a focused Sol shows
      // "Sol", not the SID fallback, while the search index is still on the
      // wire.
      seedStarLabelsFromNames(catalog, starLabels);
      derivedGeneration++;
      offRecords?.();
      offRecords = catalog.onRecordsDecoded(() => {
        seedStarLabelsFromNames(catalog!, starLabels);
        derivedGeneration++;
      });
      const loaded = catalog;
      const derived = indexBytes.then((b) => loadSearchIndex(b, loaded.constellations));
      ready = (async () => {
        const [, { raw, tables }] = await Promise.all([loaded.whenComplete, derived]);
        searchIndex = raw;
        // The per-chunk seeding has done its job.
        offRecords?.();
        offRecords = null;
        buildStarLabels(loaded, tables.composedLabels, starLabels);
        for (const [idx, spect] of tables.spectral) spectralMap.set(idx, spect);
        for (const e of raw) searchEntryById.set(e.i, e);
        searchTables = tables;
        derivedGeneration++;
      })();
    },

    attach(kindCtx: KindContext): SceneLayer | null {
      ctx = kindCtx;
      // The star render layers are StarPipeline's, not a module scene layer.
      return null;
    },

    focusable: (): FocusableProvider => ({
      focusable: (idx) => catalog !== null && isDrawnStar(catalog, idx),
      anchorInto: (idx, out) => {
        if (!catalog || !runtime || !isDecodedRecord(catalog, idx)) return false;
        runtime.starLiveAbsoluteInto(idx, out);
        return true;
      },
      localPositionInto: (idx, out) => {
        if (!catalog || !runtime || !isDecodedRecord(catalog, idx)) return false;
        runtime.localPositionInto(idx, out);
        return true;
      },
      focusParkDistance: (idx) => runtime?.parkDistForStar(idx) ?? 0,
      orbitFloor: (idx) => (catalog && ctx
        ? starPhysics.minOrbitDistForStar({
          catalog,
          idx,
          fovMinorRad: starPhysics.fovMinorRad(ctx.camera),
        })
        : 0),
      arrivalRadiusPc: (idx) => photometryOf(idx)?.radiusPc ?? null,
      renderedSizePx: (idx) => runtime?.renderedSizePx(idx) ?? 0,
      peakDiscSizePx: (idx) => runtime?.peakDiscSizePx(idx) ?? 0,
      chartPlateauDistance: (idx, magBright) => {
        const photometry = photometryOf(idx);
        return photometry ? chartPlateauDistancePc(photometry.absMag, magBright) : null;
      },
      planetSystemHost: (idx) => idx,
    }),

    // The one leg that throws rather than answering absence: every row
    // it builds needs the catalog and the clock, and a card built
    // pre-attach would read t=0 (J2000) as if it were the sim time.
    card: (): FocusCardProvider<'star'> => {
      const cat = catalog;
      const attached = ctx;
      if (!cat || !attached) throw new Error('star module card read before load + attach');
      return createStarFocusProvider({
        catalog: cat,
        starLabels,
        spectralMap,
        searchEntries: searchEntryById,
        binaries: binariesState,
        tablesComplete: () => searchTables !== null,
        cameraDistancePc: (idx) => (runtime
          ? runtime.localPositionInto(idx, tmpLocal).distanceTo(attached.camera.position)
          : 0),
        nowJd: () => tToJdUt(attached.getT()),
      });
    },

    hover: (): HoverProvider<'star'> => ({
      kind: 'star',
      pick: (x, y, pxThreshold) => runtime?.pickStarHit(x, y, pxThreshold) ?? null,
      // `nowJd` is sampled fresh so the Tier-1 live separation tracks
      // the sim clock.
      format: (hit) => (catalog && ctx
        ? formatStarHover(hit.idx, hit.cameraDistancePc, {
          ...nameCtx(),
          spectralMap,
          spectClass: catalog.spectClass,
          luminosityClass: catalog.luminosityClass,
          flags: catalog.flags,
          constellation: catalog.constellation,
          constellations: catalog.constellations,
          varType: catalog.varType,
          periodDays: catalog.periodDays,
          amplitudeMag: catalog.amplitudeMag,
          binaries: binariesState(),
          nowJd: tToJdUt(ctx.getT()),
          membership: ctx.systemMembership,
        })
        : null),
    }),

    pinnable: (idx) =>
      catalog !== null && isDrawnStar(catalog, idx) && catalog.sid[idx] !== 0,

    // The star corpus enters through buildSearchIndex's richer channel
    // (designation-tier fuzzy labels + the direct-lookup ID maps that
    // KindSearchEntry rows cannot carry) — createSearchRunner takes the
    // raw index directly, so this leg answers empty rather than
    // double-entering the stars.
    searchEntries: (): KindSearchEntry[] => [],

    displayName: (idx) => (catalog ? resolveStarName(nameCtx(), idx) : ''),

    sidDomain: () => (catalog ? catalogSidDomain(catalog) : null),

    setFocalHidden: (idx) => runtime?.setHiddenStar(idx),
  };
}
