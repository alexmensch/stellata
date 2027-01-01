// The fuzzy corpus and the exact-match identifier maps behind star search.
// See README.md.

import {
  buildAliasedIdIndex,
  designationConIndex,
  flamsteedConIndex,
  NO_CONSTELLATION_INDEX,
  type SearchEntry,
} from '../record/catalog-pure';
import { GREEK_SPELLINGS } from './greek-forms';
import {
  bayerDesignation,
  displayNamesFromSearchIndex,
  flamsteedDesignation,
  gouldDesignation,
  isLettered,
} from './star-naming-pure';
import { formatGcvsDesignation } from './star-designations';
export interface FuzzyEntry<Kind extends string = 'star'> {
  kind: Kind;
  index: number;
  label: string;        // what Fuse matches on
  primary: string;      // shown in dropdown primary line
  displayCon: string;   // shown in dropdown secondary line
  /** Label is a constellation-name expansion ("Gamma Andromeda",
   *  "V366 Andromeda", "20 Andromeda") — kept fuzzy-searchable but
   *  ranked below plain names/aliases at equal score, so a query that
   *  IS a constellation name surfaces the objects named for it (the
   *  Andromeda Galaxy) above every star in the constellation. */
  conExpansion?: boolean;
}

interface Constellation { readonly code: string; readonly name: string }

/** A string a star is found by; `conExpansion` as on `FuzzyEntry`. */
export interface SearchLabel { readonly label: string; readonly conExpansion: boolean }

const isConExpansion = (label: string, conName: string): boolean => conName !== '' && label.includes(conName);

// "Gliese" precedes "Gl" in the alternation so it isn't clipped to a stray
// "iese". One source for both readers below: the dispatcher decides whether a
// query is Gliese at all and the normaliser strips the same prefix off the
// stored cell, so a spelling added to only one of them half-works in silence.
const GL_PREFIX = '(?:Gliese|GJ|Gl)';

// The query form the runner dispatches on. A Gliese designation is not a
// number — it carries an optional decimal series and a run of component
// letters ("Gl 563.2A", "GJ 2060AB", "GJ 3193ABC").
export const GL_QUERY_RE = new RegExp(`^${GL_PREFIX}\\s*(\\d+(?:\\.\\d+)?\\s*[a-z]*)$`, 'i');

// Canonical Gliese lookup key: strip the prefix and all whitespace, lowercase.
// Shared by the index builder (keys the map from the stored `gl` field) and
// the query dispatcher (keys the typed query) so "Gl 551" / "GJ 551" /
// "Gliese 551" all resolve one star.
const GL_PREFIX_RE = new RegExp(`^\\s*${GL_PREFIX}\\s*`, 'i');
export function normalizeGlKey(raw: string): string {
  return raw.replace(GL_PREFIX_RE, '').replace(/\s+/g, '').toLowerCase();
}

// Each Bayer'd star gets several fuzzy-index entries so the user can type any
// of "Alpha Cen", "Alp Cen", "Alf Cen", "α Cen", or "Alpha Centaurus" and
// find the star. Every spelling is DERIVED from the glyph the wire carries
// (/docs/star-naming.md#5-aliases--ship-what-cannot-be-derived-derive-what-can) — `GREEK_SPELLINGS` is the one table, shared
// with the build's normalisers, so a convention added for either side
// reaches both. The Latin overflow series (p Eri, A Aqr) has no ASCII
// alternative and emits the letter alone.
//
// The superscript is deliberately NOT in the search labels — users type
// "Alpha Cen" to mean the system, not "Alpha 1 Cen". Both α¹ and α² emit the
// same labels and both appear in the results, letting the user pick; the
// display form keeps the superscript to disambiguate.
export function buildBayerLabels(
  glyph: string,
  conCode: string,
  conName: string,
): string[] {
  const labels = new Set<string>([`${glyph} ${conCode}`, `${glyph} ${conName}`]);
  const spellings = GREEK_SPELLINGS[glyph];
  if (spellings === undefined) return [...labels];
  labels.add(`${spellings.full} ${conCode}`);
  labels.add(`${spellings.full} ${conName}`);
  labels.add(`${spellings.abbr} ${conCode}`);
  for (const variant of spellings.variants) {
    const titled = variant.charAt(0).toUpperCase() + variant.slice(1);
    labels.add(`${titled} ${conCode}`);
    labels.add(`${titled} ${conName}`);
  }
  return [...labels];
}

// Fuzzy-search labels for a GCVS designation: the designation itself
// (V-number padding stripped) plus a constellation-name-expanded variant
// (trailing IAU abbreviation → full name), mirroring buildBayerLabels so
// "V645 Cen" and "V645 Centaurus" both resolve.
//
// The expansion is gated on the trailing token BEING an IAU abbreviation: NSV
// serials and Magellanic field numbers end in something else, and rewriting
// that token invents a designation that does not exist.
export const constellationsByCode = (constellations: readonly Constellation[]): ReadonlyMap<string, Constellation> => (
  new Map(constellations.map((con) => [con.code.toLowerCase(), con])));

export function buildGcvsLabels(designation: string, byCode: ReadonlyMap<string, Constellation>): SearchLabel[] {
  const desig = formatGcvsDesignation(designation);
  const con = byCode.get(desig.split(/\s+/).pop()?.toLowerCase() ?? '');
  return [
    { label: desig, conExpansion: false },
    ...(con === undefined ? [] : [{ label: desig.replace(/\s+\S+$/, ` ${con.name}`), conExpansion: true }]),
  ];
}

// Search labels for a multiple-star component: "<system designation> <letter>"
// across every Bayer variant of the SYSTEM PRIMARY ("α Cen C", "Alpha Cen C",
// "Alf Cen C", …) plus the Flamsteed form. Proper names are excluded on
// purpose — an approved NAME designates component A, not the system.
export function buildComponentLabels(primary: SearchEntry, constellations: readonly Constellation[], comp: string): SearchLabel[] {
  const con = designationCon(primary, constellations);
  const flamCon = constellationAt(flamsteedConIndex(primary), constellations);
  const labels = new Map<string, boolean>();
  const add = (base: string, conName: string): void => {
    labels.set(`${base} ${comp}`, isConExpansion(base, conName));
  };
  if (primary.b && con.code) {
    for (const base of buildBayerLabels(primary.b, con.code, con.name)) add(base, con.name);
  }
  if (primary.f !== undefined && flamCon.code) {
    for (const name of [flamCon.code, flamCon.name]) add(flamsteedDesignation(primary.f, name), flamCon.name);
  }
  if (primary.gd !== undefined && con.code) add(gouldDesignation(primary.gd, primary.gh, con.code), con.name);
  return [...labels].map(([label, conExpansion]) => ({ label, conExpansion }));
}

/** The constellation a designation on this entry is NAMED for, which is
 *  what every derived label is built against — byte 34 is only where the
 *  star sits (`/src/catalog-format/record/README.md#search-index-publicsearch-indexjson`). Resolved per
 *  entry, so a component's aliases are built against its ANCHOR's, the
 *  same source the display-name composer takes the base from. */
function designationCon(
  entry: SearchEntry,
  constellations: readonly Constellation[],
): Constellation {
  return constellationAt(designationConIndex(entry.dc, entry.c), constellations);
}

function constellationAt(idx: number, constellations: readonly Constellation[]): Constellation {
  const con = idx !== NO_CONSTELLATION_INDEX ? constellations[idx] : null;
  return { code: con?.code ?? '', name: con?.name ?? '' };
}

export interface SearchIndex<Kind extends string = 'star'> {
  fuzzyEntries: FuzzyEntry<Kind>[];
  hipMap: Map<number, number>;
  hdMap: Map<number, number>;
  hrMap: Map<number, number>;
  glMap: Map<string, number>;
  // Flamsteed keys map to every component sharing that number+constellation,
  // so an exact "61 Cyg" query returns each of A/B/C… rather than collapsing
  // to whichever star was indexed last.
  flamMap: Map<string, FuzzyEntry<Kind>[]>;
}

// Build the direct-lookup maps + the fuzzy-search corpus (star entries only;
// callers append cloud entries). The display form is the display-name
// composer's, so a dropdown row reads exactly what the focus card and the
// chart label read; where a star carries both a name and a Bayer
// designation the row shows "ProperName (α¹ Cen)". The Bayer portion keeps
// its superscript to disambiguate α¹ / α² even though the search labels
// drop it (see buildBayerLabels).
export function buildSearchIndex<Kind extends string = 'star'>(
  raw: readonly SearchEntry[],
  constellations: { code: string; name: string }[],
  /** `../../client/typeahead/README.md#the-search-index-worker`. */
  precomposed?: ReturnType<typeof displayNamesFromSearchIndex>,
): SearchIndex<Kind | 'star'> {
  const hipMap = buildAliasedIdIndex(raw, (e) => e.hip);
  const hdMap = buildAliasedIdIndex(raw, (e) => e.hd, (e) => e.hda);
  const hrMap = buildAliasedIdIndex(raw, (e) => e.hr, (e) => e.hra);
  const glMap = buildAliasedIdIndex(
    raw,
    (e) => (e.gl !== undefined ? normalizeGlKey(e.gl) || undefined : undefined),
  );
  const flamMap = new Map<string, FuzzyEntry<Kind | 'star'>[]>();
  const fuzzyEntries: FuzzyEntry<Kind | 'star'>[] = [];

  // Component aliases (below) read the system primary's designation by its
  // record index (SearchEntry.cp), so index the corpus up front.
  const byIndex = new Map<number, SearchEntry>();
  for (const entry of raw) byIndex.set(entry.i, entry);

  // The composer's two relational rules need every entry in hand
  // (/docs/star-naming.md#6-rendering--glyphs-everywhere-no-fallback-path).
  const composed = precomposed ?? displayNamesFromSearchIndex(raw, constellations);

  const addFlam = (key: string, e: FuzzyEntry<Kind | 'star'>) => {
    const arr = flamMap.get(key);
    if (arr) arr.push(e);
    else flamMap.set(key, [e]);
  };

  const conByCode = constellationsByCode(constellations);
  for (const entry of raw) {
    // Every alias below is a DESIGNATION, so it is built against the
    // designation's constellation; `displayCon` is the dropdown's context
    // line and stays positional. The two differ only where a boundary has
    // moved past a named star (ρ Aql reads Delphinus, searches as 67 Aql).
    const { code: conCode, name: conName } = designationCon(entry, constellations);
    const posConIdx = entry.c ?? NO_CONSTELLATION_INDEX;
    const displayCon = posConIdx !== NO_CONSTELLATION_INDEX
      ? constellations[posConIdx]?.name ?? '' : '';

    const properName = entry.p ?? null;
    const bayerDisplay = entry.b && conCode
      ? bayerDesignation(entry.b, entry.bx, conCode) : null;
    const display = composed.get(entry.i);
    const primary = properName !== null && bayerDisplay !== null
      ? `${properName} (${bayerDisplay})`
      : display?.label ?? null;
    // Fuzzy-indexed only where no other path emits the label: a NAME, or a
    // component composite ("θ¹ Ori C", "HIP 82676 Ab") that exists nowhere
    // else.
    const indexedLabel = display !== undefined
      && (properName !== null || isLettered(display))
      ? display.label : null;
    const hasNamedDisplay = properName !== null || bayerDisplay !== null;

    if (primary !== null) {
      if (indexedLabel !== null) {
        fuzzyEntries.push({
          kind: 'star', index: entry.i, label: indexedLabel, primary, displayCon,
        });
      }
      // Published spellings the ladder displaced. Only strings no structure
      // implies reach the wire; every derivable form is derived below.
      for (const alias of entry.al ?? []) {
        fuzzyEntries.push({ kind: 'star', index: entry.i, label: alias, primary, displayCon });
      }
      if (entry.b && conCode) {
        for (const label of buildBayerLabels(entry.b, conCode, conName)) {
          fuzzyEntries.push({
            kind: 'star', index: entry.i, label, primary, displayCon,
            conExpansion: isConExpansion(label, conName),
          });
        }
      }
      if (entry.gd !== undefined && conCode) {
        fuzzyEntries.push({
          kind: 'star', index: entry.i, primary, displayCon,
          label: gouldDesignation(entry.gd, entry.gh, conCode),
        });
      }
    }

    // GCVS variable-star designations (R CrB, VY CMa, V645 Cen). Emitted for
    // every named variable (~15.2k, a superset of the period-matched set) —
    // many (VY CMa, RR Lyr) carry no proper/Bayer/Flamsteed name and are
    // otherwise findable only by HIP/HD, so the primary line falls back to the
    // designation for those.
    if (entry.g) {
      const gcvsPrimary = primary ?? formatGcvsDesignation(entry.g);
      for (const label of buildGcvsLabels(entry.g, conByCode)) {
        fuzzyEntries.push({ kind: 'star', index: entry.i, ...label, primary: gcvsPrimary, displayCon });
      }
    }

    // Multiple-star component aliases: "<system> <letter>" → this component.
    // Base designation comes from the WDS root anchor (entry.cp), so it is
    // built against the ANCHOR's designation constellation — the composer
    // takes the base from the same place, and reading this entry's would
    // spell the anchor's letter against the wrong constellation. The labels
    // fall through to the component's own display, or the first alias when
    // it is otherwise anonymous.
    if (entry.cl && entry.cp !== undefined) {
      const primaryEntry = byIndex.get(entry.cp);
      if (primaryEntry) {
        const labels = buildComponentLabels(primaryEntry, constellations, entry.cl);
        if (labels.length > 0) {
          const compDisplay = primary ?? labels[0].label;
          for (const label of labels) {
            fuzzyEntries.push({ kind: 'star', index: entry.i, ...label, primary: compDisplay, displayCon });
          }
        }
      }
    }

    // Flamsteed is keyed by number+constellation (the same number recurs
    // across constellations), under both the 3-letter code and full name.
    // Anonymous Flamsteed stars (no proper, no Bayer) fall back to the
    // canonical "<num> <Con>" designation as their display, so they stay
    // findable without echoing the raw query.
    const flamCon = constellationAt(flamsteedConIndex(entry), constellations);
    if (entry.f !== undefined && flamCon.code) {
      const desig = flamsteedDesignation(entry.f, flamCon.code);
      const flamEntry: FuzzyEntry<Kind | 'star'> = {
        kind: 'star', index: entry.i, label: desig, primary: primary ?? desig, displayCon,
      };
      for (const con of [flamCon.code, flamCon.name]) addFlam(flamsteedDesignation(entry.f, con.toLowerCase()), flamEntry);
      if (hasNamedDisplay) {
        fuzzyEntries.push(flamEntry);
        fuzzyEntries.push({
          ...flamEntry,
          label: flamsteedDesignation(entry.f, flamCon.name),
          conExpansion: flamCon.name !== '',
        });
      }
    }
  }

  return { fuzzyEntries, hipMap, hdMap, hrMap, glMap, flamMap };
}
