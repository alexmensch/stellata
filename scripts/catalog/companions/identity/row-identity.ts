// Which record a pair row names: one already held, one minted earlier this build, a refusal, or a new one. See README.md#row-identity.

import { nameOneStar, ownStarGaia, ownStarHip, type NamedByIdentifier } from '../../../binaries/identifier-stars/identifier-stars-pure';
import type { NamedStar } from '../../parse/stars-parse';
import type { MultiplesTsvRow } from '../multiples-row';
import type { HeldVia, RowOutcome } from '../promotion-outcome';
import { hasIndependentFitRoute } from '../placement/placement';
import { refusalStated, type RefusalIndex } from './refusal-index';
import type { SystemIndex } from './system-index';

/** The records promotion minted this build, by the ids they carry. */
export class MintedIds {
  private readonly byGaia = new Map<string, number>();
  private readonly byHip = new Map<number, number>();
  private readonly bySynth = new Map<string, number>();

  register(idx: number, ids: { gaia: string | null; hip: number | null; synth: string | null }): void {
    if (ids.synth !== null) this.bySynth.set(ids.synth, idx);
    if (ids.gaia) this.byGaia.set(ids.gaia, idx);
    if (ids.hip !== null) this.byHip.set(ids.hip, idx);
  }

  onSynth(key: string): number | null {
    return this.bySynth.get(key) ?? null;
  }

  /** A row's earlier mint by its Gaia source, else its HIP. */
  lookup(row: MultiplesTsvRow): number | null {
    const onGaia = row.gaiaSourceId ? this.onGaia(row.gaiaSourceId) : null;
    if (onGaia !== null) return onGaia;
    return row.hip !== null && row.hip > 0 ? this.onHip(row.hip) : null;
  }

  /** The mint that is the row's own star: by its synthetic key, else an identifier of its own. */
  ownOf(row: MultiplesTsvRow, synthKey: string): number | null {
    const gaia = ownStarGaia(row);
    const hip = ownStarHip(row);
    return this.onSynth(synthKey) ?? (gaia === null ? null : this.onGaia(gaia)) ?? (hip === null ? null : this.onHip(hip));
  }

  onGaia(sourceId: string): number | null {
    return this.byGaia.get(sourceId) ?? null;
  }

  onHip(hip: number): number | null {
    return this.byHip.get(hip) ?? null;
  }
}

export interface RowAnchor {
  /** The anchor primary's multiples row — the inheritance gates' reference; null for a star of no anchor's system. */
  primaryRow: MultiplesTsvRow | null;
  star: NamedStar | null;
  catalogIdx: number | null;
}

export interface IdentitySources {
  index: SystemIndex;
  minted: MintedIds;
  refusals: RefusalIndex;
  synthGaiaBridges: ReadonlyMap<string, string>;
}

type DecidedOutcome = Extract<RowOutcome, { reason: 'anchor-is-component' | 'parked-record' } | { via: 'earlier-mint' }>;

export type RowIdentity =
  /** Decided here: a refusal, or an earlier mint. */
  | { kind: 'decided'; outcome: DecidedOutcome }
  /** A record the catalogue already holds IS this component. */
  | { kind: 'held'; idx: number; via: HeldVia }
  /** A new record, carrying the ids that survive the inheritance gates. */
  | {
    kind: 'new';
    gaia: string | null;
    hip: number | null;
    /** Neither id survives: addressed by its synthetic key alone. */
    synthetic: boolean;
    /** README.md#gaia-and-hip-inheritance-gates. */
    idsInheritedFromAnchor: boolean;
  };

type RecordKeys = Pick<NamedStar, 'gaiaSourceId' | 'hip' | 'syntheticId'>;

/** The record is the row's star: it carries the row's own Gaia source or HIP, or the row's synthetic key `synthKey`. */
export function isRowStar(star: RecordKeys, row: MultiplesTsvRow, synthKey: string): boolean {
  const gaia = ownStarGaia(row);
  const hip = ownStarHip(row);
  return (gaia !== null && star.gaiaSourceId === gaia) || (hip !== null && star.hip === hip) || star.syntheticId === synthKey;
}

/** The record carries an identifier the row and another component are both marked to own. */
function claimsRecord(row: MultiplesTsvRow, star: RecordKeys): boolean {
  return (row.stars.gaia?.claim === 'contested' && star.gaiaSourceId === row.gaiaSourceId)
    || (row.stars.hip?.claim === 'contested' && star.hip === row.hip);
}

/** The row carries an identifier of its anchor's star. */
export function copiesAnchor(row: MultiplesTsvRow, anchorRow: MultiplesTsvRow | null): boolean {
  if (anchorRow === null) return false;
  const copied = (mine: NamedByIdentifier | null, anchors: NamedByIdentifier | null): boolean => (
    mine !== null && mine.claim !== 'own' && (mine.owner === anchors?.owner || nameOneStar(mine.owner, anchorRow.comp))
  );
  return copied(row.stars.gaia, anchorRow.stars.gaia) || copied(row.stars.hip, anchorRow.stars.hip);
}

export function resolveRowIdentity(
  row: MultiplesTsvRow,
  anchor: RowAnchor,
  canonicalComp: string,
  synthKey: string,
  sources: IdentitySources,
): RowIdentity {
  const { index, minted } = sources;
  const held = index.findOwn(row);
  if (held !== null && held.idx !== anchor.catalogIdx) {
    return { kind: 'held', idx: held.idx, via: held.on === 'hip' && row.gaiaSourceId !== null ? 'own-hip' : 'own-id' };
  }
  if (anchor.catalogIdx !== null && anchor.star?.bayerComponent === canonicalComp
      && (held !== null || claimsRecord(row, anchor.star))) {
    return { kind: 'decided', outcome: { kind: 'dropped', reason: 'anchor-is-component', idx: anchor.catalogIdx } };
  }
  // README.md#gaia-and-hip-inheritance-gates: one record ships an identifier.
  const unlessAnchors = <T>(id: T | null, record: (id: T) => number | null | undefined): T | null => (
    id === null || (anchor.catalogIdx !== null && record(id) === anchor.catalogIdx) ? null : id
  );
  const gaia = unlessAnchors(ownStarGaia(row), (id) => index.existingOnGaia(id) ?? minted.onGaia(id));
  const hip = unlessAnchors(ownStarHip(row), (id) => index.existingOnHip(id) ?? minted.onHip(id));
  const mintedOnGaia = gaia === null ? null : minted.onGaia(gaia);
  if (mintedOnGaia !== null) {
    return { kind: 'decided', outcome: { kind: 'adopted', idx: mintedOnGaia, via: 'earlier-mint' } };
  }
  const mintedOnHip = hip !== null && gaia === null ? minted.onHip(hip) : null;
  if (mintedOnHip !== null) {
    return { kind: 'decided', outcome: { kind: 'adopted', idx: mintedOnHip, via: 'earlier-mint' } };
  }
  // On the ids as the row carries them, copies included, which it recognises a sibling by — README.md#refused-parallax-refusal.
  const parked = refusalStated(sources.refusals, row);
  if (parked !== null) {
    return {
      kind: 'decided',
      outcome: {
        kind: 'dropped',
        reason: 'parked-record',
        parked,
        viaGaia5p: row.astrometryVia === 'gaia_5p',
        ownedFit: hasIndependentFitRoute(row, anchor.primaryRow),
      },
    };
  }
  const synthetic = gaia === null && hip === null;
  if (synthetic) {
    const mintedOnSynth = minted.onSynth(synthKey);
    if (mintedOnSynth !== null) {
      return { kind: 'decided', outcome: { kind: 'adopted', idx: mintedOnSynth, via: 'earlier-mint' } };
    }
    const bridged = sources.synthGaiaBridges.get(synthKey);
    const bridgedIdx = bridged === undefined ? undefined : index.existingOnGaia(bridged);
    if (bridgedIdx !== undefined) return { kind: 'held', idx: bridgedIdx, via: 'sameas-bridge' };
  }
  const stripped = gaia !== ownStarGaia(row) || hip !== ownStarHip(row);
  return { kind: 'new', gaia, hip, synthetic, idsInheritedFromAnchor: stripped || copiesAnchor(row, anchor.primaryRow) };
}
