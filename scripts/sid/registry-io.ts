// The committed SID registry: every partition read and structurally validated, and one partition's files rewritten with an allocation's appends.

import { isIsoDate, type IsoDate } from '../util/iso-date-pure';
import { artifactText, readArtifact } from '../util/sources/source';
import { LEDGERS } from './ledger-tsv';
import type { EventRow } from './events-pure';
import { EVENTS } from './events-tsv';
import { REASON_CODES } from '../catalog/lineage/reason-codes/reason-codes-tsv';
import { unionLedger, validateRegistry, type PartitionRows } from './registry-pure';
import { computeLedgerHead, type LedgerRow, type SameasEdge } from './sid-pure';
import { loadStoredEdges } from './stored-edges';
import {
  registryKeys, type RegistryKey, REGISTRY_PARTITIONS, type RegistryPartition,
} from '../../src/catalog-format/pipeline-outputs/data-files';

export interface Registry {
  /** Every partition's rows, by sid: the sequence each allocation mints past. */
  ledger: LedgerRow[];
  /** Every partition's events. */
  events: EventRow[];
  storedEdges: SameasEdge[];
}

type RegistryUnion = Pick<Registry, 'ledger' | 'events'>;

const readPartitions = (): PartitionRows[] => REGISTRY_PARTITIONS.map((partition) => ({
  partition,
  ledger: readArtifact(LEDGERS[partition]),
  events: readArtifact(EVENTS[partition]),
}));

const unionOf = (parts: readonly PartitionRows[]): RegistryUnion => (
  { ledger: unionLedger(parts), events: parts.flatMap((p) => p.events) }
);

/** Every partition's ledger rows and events, unvalidated: for a reader that only looks SIDs up. */
export function readRegistryUnion(): RegistryUnion {
  return unionOf(readPartitions());
}

export function loadRegistry(): Registry {
  const parts = readPartitions();
  const codes = new Set(readArtifact(REASON_CODES).map((e) => e.code));
  const errors = validateRegistry(parts, (code) => codes.has(code));
  if (errors.length > 0) {
    throw new Error(`SID registry is structurally invalid:\n  ${errors.join('\n  ')}`);
  }
  return { ...unionOf(parts), storedEdges: loadStoredEdges() };
}

/** The date this run's mints and events carry. */
export function allocationDate(): IsoDate {
  const today = new Date().toISOString().slice(0, 10);
  if (!isIsoDate(today)) throw new Error(`the clock reads "${today}", not a date`);
  return today;
}

/** One partition's ledger and events with the allocation's rows appended, never a committed line rewritten, and its head recomputed over both. */
export function registryTexts<P extends RegistryPartition>(
  partition: P, minted: readonly LedgerRow[], events: readonly EventRow[],
): Record<RegistryKey<P>, string> {
  const ledgerArtifact = LEDGERS[partition];
  const eventsArtifact = EVENTS[partition];
  const ledger = artifactText(ledgerArtifact) + minted.map((r) => `${ledgerArtifact.encodeLine(r)}\n`).join('');
  const eventsText = artifactText(eventsArtifact) + events.map((e) => `${eventsArtifact.encodeLine(e)}\n`).join('');
  const keys = registryKeys(partition);
  return {
    [keys.ledger]: ledger,
    [keys.events]: eventsText,
    [keys.head]: `${JSON.stringify(computeLedgerHead(ledger, eventsText), null, 2)}\n`,
  } as Record<RegistryKey<P>, string>;
}
