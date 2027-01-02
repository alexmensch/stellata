// @reads-build

// The designation-constellation cascade, pinned against the BUILT search
// index. See README.md#the-designation-constellation.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { loadCatalog } from '../../catalog-lookup';
import { flamsteedText } from '../../flamsteed/flamsteed-text-pure';
import { pushTo } from '../../../util/map-buckets-pure';
import { angularSeparationArcsec } from '../../../../src/astro-core/equatorial-basis';
import { committedBuildCounts } from '../../build-counts';
import { flamsteedConIndex, type SearchEntry } from '../../../../src/catalog-format/record/catalog-pure';
import { starDesignations } from '../../../../src/catalog-format/naming/star-designations';
import { CON_INDEX, CONSTELLATIONS } from '../../parse/constellations/constellations';
import { publicFile } from '../../../util/paths';
import { PUBLIC_FILES } from '../../../../src/catalog-format/public-artifacts/public-artifacts';

const built = existsSync(publicFile(PUBLIC_FILES.searchIndex));

describe.skipIf(!built)('designation constellation on the wire', () => {
  const index = built
    ? (JSON.parse(readFileSync(publicFile(PUBLIC_FILES.searchIndex), 'utf-8')) as SearchEntry[])
    : [];
  const byHip = new Map(index.filter((e) => e.hip !== undefined).map((e) => [e.hip!, e]));
  const byHd = new Map(index.filter((e) => e.hd !== undefined).map((e) => [e.hd!, e]));
  const con = (code: string): number => {
    const i = CON_INDEX.get(code);
    if (i === undefined) throw new Error(`no constellation "${code}"`);
    return i;
  };

  // The star the desigConIndex / conIndex split exists for: proper motion
  // carried it into Delphinus in 1992 and every catalogue still calls it
  // ρ Aquilae. Losing this pin means it searches as "Rho Del" again, which is
  // how the regression shipped once already.
  it('gives ρ Aql / 67 Aql its Aquila designation, not its Delphinus position', () => {
    const entry = byHip.get(99742);
    expect(entry?.b).toBe('ρ');
    expect(entry?.f).toBe(67);
    expect(entry?.c).toBe(con('del'));
    expect(entry?.dc).toBe(con('aql'));
  });

  // Flamsteed numbered per Ptolemaic constellation, so the boundaries of
  // Delporte 1930 (/data/papers/index.md#delporte1930) left a whole population like
  // this one behind. IV/27A is the authority for it, and nothing in the
  // record's own position can be.
  it('keeps 15 LMi in Leo Minor though it sits in Ursa Major', () => {
    const entry = byHd.get(84737);
    expect(entry?.f).toBe(15);
    expect(entry?.c).toBe(con('uma'));
    expect(entry?.dc).toBe(con('lmi'));
  });

  // A promoted companion composes its name off the anchor's designation, so
  // the anchor's constellation has to reach it — and Fomalhaut is exactly the
  // bright star the source_id-keyed overlay cannot carry (Gaia saturates near
  // G ≈ 3), which is why this cascade keys on HD/HIP instead.
  it('names Fomalhaut C for Piscis Austrinus, not its own Aquarius position', () => {
    const entry = index.find((e) => e.p === 'Fomalhaut C');
    expect(entry?.c).toBe(con('aqr'));
    expect(entry?.dc).toBe(con('psa'));
  });

  // ../README.md#one-designation-two-hd-numbers. IV/27A gives both members of
  // each pair the designation, and neither pair carries a component letter to
  // tell them apart, so without the correction both records composed it.
  it('leaves 23 Ori and 104 Aqr on one HD each', () => {
    expect(byHd.get(35148)?.f).toBeUndefined();
    expect(byHd.get(35149)?.f).toBe(23);
    expect(byHd.get(222561)?.f).toBeUndefined();
    expect(byHd.get(222574)?.f).toBe(104);
    // The Latin-letter Bayer rides the naming ladder's own IV/27A union, so it
    // has to leave with the Flamsteed number or the wrong star keeps `m Ori`.
    expect(byHd.get(35148)?.b).toBeUndefined();
    expect(byHd.get(222561)?.b).toBeUndefined();
  });

  it('puts a Flamsteed number in its own constellation where the Bayer letter is another\'s', () => {
    const forms = (hip: number): string[] => starDesignations(byHip.get(hip)!, CONSTELLATIONS, 0n);
    expect(forms(33485)).toEqual(expect.arrayContaining(['ψ¹⁰ Aur', '16 Lyn']));
    expect(forms(7607)).toEqual(expect.arrayContaining(['υ Per', '51 And']));
  });

  it('finds one star under a number in its own constellation, and another under that number in the Bayer letter\'s', () => {
    const holders = (form: string): (number | undefined)[] => index
      .filter((e) => e.f !== undefined && `${e.f} ${CONSTELLATIONS[flamsteedConIndex(e)].code}` === form).map((e) => e.hip);
    expect(['16 Lyn', '16 Aur', '51 And', '51 Per'].map(holders)).toEqual([[33485], [24727], [7607], [19812]]);
  });

  /** Above the widest pair IV/27A prints one number on, 58 Cet at 152″, and far below 47 Oph's two stars at 7.4°. */
  const SAME_SYSTEM_ARCSEC = 180;

  it('puts one Flamsteed number on one system: linked by its WDS anchor, or a close pair', async () => {
    const catalog = await loadCatalog();
    const holders = new Map<string, SearchEntry[]>();
    for (const e of index) if (e.f !== undefined) pushTo(holders, flamsteedText({ number: e.f, conIndex: flamsteedConIndex(e) }), e);
    const parted = [...holders].flatMap(([text, [first, ...rest]]) => rest.flatMap((e) => {
      if ((e.cp ?? e.i) === (first.cp ?? first.i)) return [];
      const apart = angularSeparationArcsec(catalog.record(first.i), catalog.record(e.i));
      return apart > SAME_SYSTEM_ARCSEC ? [text] : [];
    }));
    // IV/25 puts 40 Eri B's HD number on a background star.
    expect(parted).toEqual(['40 Eri']);
  });

  it('emits dc on exactly the pinned population', () => {
    expect(index.filter((e) => e.dc !== undefined)).toHaveLength(
      committedBuildCounts().designationConMismatch,
    );
  });
});
