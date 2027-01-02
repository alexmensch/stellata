// What an erratum is: one cell one published catalogue prints wrong. See README.md.

export const RECIPIENTS = {
  'cds-simbad': 'SIMBAD, CDS',
  'cds-vizier': 'VizieR, CDS',
  'iau-wgsn': 'IAU Working Group on Star Names',
  msc: 'Multiple Star Catalog, A. Tokovinin',
  'usno-wds': 'Washington Double Star and Sixth Orbit Catalogs, USNO',
  athyg: 'AT-HYG, astronexus',
  jha: 'Journal for the History of Astronomy',
  'sai-gcvs': 'General Catalogue of Variable Stars, Sternberg Astronomical Institute',
} as const;
export type Recipient = keyof typeof RECIPIENTS;

interface Catalogue {
  readonly name: string;
  readonly recipient: Recipient;
  /** Its entry in /data/papers/index.md, null where it has none. */
  readonly paper: string | null;
  /** The columns an erratum may name: a held one is checked by this spelling. */
  readonly columns: readonly string[];
}

export const CATALOGUES = {
  simbad: { name: 'SIMBAD', recipient: 'cds-simbad', paper: 'wenger2000', columns: ['HD', 'Designation', 'WDS ident', 'object'] },
  iv25: { name: 'IV/25 (Tycho-2 to HD)', recipient: 'cds-vizier', paper: 'fabricius2002a', columns: ['HD'] },
  iv27a: { name: 'IV/27A (HD-DM-GC-HR-HIP-Bayer-Flamsteed)', recipient: 'cds-vizier', paper: 'kostjuk2002', columns: ['Designation'] },
  i239: { name: 'I/239 (Hipparcos main catalogue)', recipient: 'cds-vizier', paper: 'esa1997', columns: ['HD', 'Vmag'] },
  v70a: { name: 'V/70A (Gliese-Jahreiss)', recipient: 'cds-vizier', paper: 'gliese1991', columns: ['position', 'parallax'] },
  wgsn: { name: 'IAU WGSN star-name lists', recipient: 'iau-wgsn', paper: null, columns: ['HIP', 'Vmag', 'Designation'] },
  msc: { name: 'Multiple Star Catalog', recipient: 'msc', paper: 'tokovinin2018', columns: ['K1,K2'] },
  wds: { name: 'Washington Double Star Catalog', recipient: 'usno-wds', paper: 'mason2001', columns: ['pair'] },
  orb6: { name: 'Sixth Catalog of Orbits of Visual Binary Stars', recipient: 'usno-wds', paper: 'hartkopf2001', columns: ['P'] },
  gcvs: { name: 'General Catalogue of Variable Stars, cross-identifications', recipient: 'sai-gcvs', paper: 'samus2017', columns: ['HD', 'HIP'] },
  athyg: { name: 'AT-HYG', recipient: 'athyg', paper: null, columns: ['TYC'] },
  wagman1987: { name: "Wagman 1987, Flamsteed's Missing Stars", recipient: 'jha', paper: 'wagman1987', columns: ['HD'] },
} as const satisfies Record<string, Catalogue>;
export type CatalogueKey = keyof typeof CATALOGUES;
export type ColumnOf<K extends CatalogueKey> = (typeof CATALOGUES)[K]['columns'][number];
/** `<catalogue>/<column>`, of the columns `CATALOGUES` lists. */
export type CatalogueColumn = { [K in CatalogueKey]: `${K}/${ColumnOf<K>}` }[CatalogueKey];

/** What a cell reads: every value it holds, none where it prints nothing. */
export type Reading = readonly string[];

const ABSENT = '(absent)';
const VALUE_SEPARATOR = '|';

/** A reading's one text form, `(absent)` for a cell that prints nothing. */
export const readingText = (reading: Reading): string => (reading.length === 0 ? ABSENT : reading.join(VALUE_SEPARATOR));

/** A cell's text as its reading; an empty text, like `(absent)`, prints nothing. */
export const parseReading = (text: string): Reading => (text === '' || text === ABSENT ? [] : text.split(VALUE_SEPARATOR));

/** The cell at fault: an erratum's identity. */
interface CellOf<K extends CatalogueKey> {
  readonly catalogue: K;
  readonly object: string;
  readonly column: ColumnOf<K>;
}
export type CellAtFault = { [K in CatalogueKey]: CellOf<K> }[CatalogueKey];

export type Erratum = CellAtFault & {
  /** Shared by every catalogue that prints the same error. */
  readonly error: string;
  /** Null where the correcting row does not restate it. */
  readonly printed: Reading | null;
  readonly corrected: Reading | null;
  readonly evidence: string;
  /** The file that holds the correction, repo-relative. */
  readonly statedIn: string;
};

export const erratumId = ({ catalogue, object, column }: CellAtFault): string => `${catalogue}/${object}/${column}`;

export const defaultError = ({ object, column }: CellAtFault): string => `${object} ${column}`;

const ID = /^([^/]+)\/([^/]+)\/([^/]+)$/;

export function parseErratumId(text: string): CellAtFault {
  const [, catalogue = '', object = '', column = ''] = ID.exec(text) ?? [];
  if (!Object.hasOwn(CATALOGUES, catalogue)) {
    throw new Error(`"${text}" is no <catalogue>/<object>/<column> with a catalogue of ${Object.keys(CATALOGUES).join(', ')}`);
  }
  const { columns }: Catalogue = CATALOGUES[catalogue as CatalogueKey];
  if (!columns.includes(column)) throw new Error(`"${text}" names no column of ${catalogue}: ${columns.join('; ')}`);
  return { catalogue, object, column } as CellAtFault;
}

const OURS = 'ours';

/** A `fault` cell: `ours`, or the cells at fault. See /data/errata/README.md#the-fault-column. */
export function parseFault(cell: string): CellAtFault[] {
  if (cell === '') throw new Error(`fault is blank: name the catalogue cell at fault, or "${OURS}"`);
  return cell === OURS ? [] : cell.split('|').map(parseErratumId);
}
