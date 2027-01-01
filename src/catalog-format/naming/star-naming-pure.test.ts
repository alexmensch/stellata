import { describe, expect, it } from 'vitest';

import {
  bayerDesignation,
  designationAtTier,
  displayNamesFromSearchIndex,
  formatGcvsDesignation,
  gouldDesignation,
  isApprovedName,
  ownDesignation,
  resolveDisplayNames,
  superscript,
  withPreferredNumbers,
  type DesignationSet,
  type DisplayNameInput,
} from './star-naming-pure';

const label = (
  inputs: readonly DisplayNameInput<string>[],
  key: string,
): string | undefined => resolveDisplayNames(inputs).get(key)?.label;

describe('withPreferredNumbers', () => {
  it('shows the lowest HD and the lowest HR, the rest ascending', () => {
    expect(withPreferredNumbers({ hip: 1, hd: 300, hdAlt: [200, 100], hr: 7002, hrAlt: [7001] }))
      .toEqual({ hip: 1, hd: 100, hdAlt: [200, 300], hr: 7001, hrAlt: [7002] });
    expect(withPreferredNumbers({ hd: 100, hdAlt: [200], hr: null, hrAlt: [] }))
      .toEqual({ hd: 100, hdAlt: [200], hr: null, hrAlt: [] });
  });

  it('hands back a record with at most one of each unchanged', () => {
    const one = { hd: 300, hdAlt: [], hr: null, hrAlt: [] };
    expect(withPreferredNumbers(one)).toBe(one);
  });
});

describe('rendering', () => {
  it('renders a Bayer designation from the glyph and its index', () => {
    expect(bayerDesignation('α', undefined, 'Cen')).toBe('α Cen');
    expect(bayerDesignation('α', 1, 'Cen')).toBe('α¹ Cen');
    // NEC's deepest index; the gate's "1-9" understates it by one.
    expect(bayerDesignation('ψ', 10, 'Aur')).toBe('ψ¹⁰ Aur');
    expect(superscript(10)).toBe('¹⁰');
  });

  it('renders the Latin overflow series as the bare letter', () => {
    expect(bayerDesignation('p', undefined, 'Eri')).toBe('p Eri');
    expect(bayerDesignation('A', 2, 'Aqr')).toBe('A² Aqr');
  });

  it("carries Serpens' Gould half, which is part of the designation", () => {
    expect(gouldDesignation(4, 'Cau', 'Ser')).toBe('4 G. Ser Cau');
    expect(gouldDesignation(268, undefined, 'Cet')).toBe('268 G. Cet');
  });

  it('strips the GCVS V-number padding only at the start', () => {
    expect(formatGcvsDesignation('V0645 Cen')).toBe('V645 Cen');
    expect(formatGcvsDesignation('LMC V0471')).toBe('LMC V0471');
    expect(formatGcvsDesignation('R CrB')).toBe('R CrB');
  });
});

describe('ownDesignation', () => {
  it('renders a Flamsteed number in its own constellation, not the Bayer letter\'s', () => {
    const set: DesignationSet = { bayer: 'ψ', bayerSup: 10, flamsteed: { num: 16, dc: 'Lyn' }, dc: 'Aur' };
    expect(designationAtTier(set, 'bayer')).toBe('ψ¹⁰ Aur');
    expect(designationAtTier(set, 'flamsteed')).toBe('16 Lyn');
  });

  it('walks the ladder in order, first hit winning', () => {
    const full: DesignationSet = {
      iauName: 'Sirius', bayer: 'α', flamsteed: { num: 9, dc: 'CMa' }, gould: 5, gcvs: 'R CrB',
      hip: 32349, hd: 48915, hr: 2491, gl: 'GJ 244', dc: 'CMa',
    };
    expect(ownDesignation(full)).toEqual({ base: 'Sirius', tier: 'iau' });
    const { iauName, ...noName } = full;
    expect(ownDesignation(noName)).toEqual({ base: 'α CMa', tier: 'bayer' });
    const { bayer, ...noBayer } = noName;
    expect(ownDesignation(noBayer)).toEqual({ base: '9 CMa', tier: 'flamsteed' });
    const { flamsteed, ...noFlam } = noBayer;
    expect(ownDesignation(noFlam)).toEqual({ base: '5 G. CMa', tier: 'gould' });
    const { gould, ...noGould } = noFlam;
    expect(ownDesignation(noGould)).toEqual({ base: 'R CrB', tier: 'gcvs' });
    const { gcvs, ...noGcvs } = noGould;
    expect(ownDesignation(noGcvs)).toEqual({ base: 'HIP 32349', tier: 'catalogue' });
  });

  it('falls past the constellation-relative tiers with no dc to render against', () => {
    // A designation the wire carries no constellation for cannot be
    // rendered, so the ladder keeps walking rather than emitting a
    // half-designation.
    expect(ownDesignation({ bayer: 'α', gould: 9, hip: 1 }))
      .toEqual({ base: 'HIP 1', tier: 'catalogue' });
  });

  it('carries no Gaia or SID tier — the runtime owns that last resort', () => {
    expect(ownDesignation({})).toBeNull();
  });

  it('marks the tiers an authority approved as a name', () => {
    expect(isApprovedName('iau')).toBe(true);
    expect(isApprovedName('eponym')).toBe(true);
    expect(isApprovedName('bayer')).toBe(false);
  });
});

describe('designationAtTier', () => {
  it('answers for one tier alone, ignoring what outranks it', () => {
    const set: DesignationSet = { iauName: 'Alula Australis', flamsteed: { num: 53, dc: 'UMa' }, dc: 'UMa' };
    expect(designationAtTier(set, 'iau')).toBe('Alula Australis');
    expect(designationAtTier(set, 'flamsteed')).toBe('53 UMa');
    expect(designationAtTier(set, 'bayer')).toBeNull();
  });

  it('routes a Greek letter to the bayer tier and nothing else', () => {
    const set: DesignationSet = { bayer: 'α', dc: 'UMa' };
    expect(designationAtTier(set, 'bayer')).toBe('α UMa');
    expect(designationAtTier(set, 'bayer_latin')).toBeNull();
  });

  it('routes a Latin overflow letter to the bayer_latin tier and nothing else', () => {
    const set: DesignationSet = { bayer: 'f', dc: 'UMa' };
    expect(designationAtTier(set, 'bayer_latin')).toBe('f UMa');
    expect(designationAtTier(set, 'bayer')).toBeNull();
  });

  it('routes the uppercase overflow letters as Latin too', () => {
    // A Latin `A` collides with the component-letter namespace the composer
    // appends in, which is what makes these the sharpest half of the split.
    const set: DesignationSet = { bayer: 'A', bayerSup: 2, dc: 'Aqr' };
    expect(designationAtTier(set, 'bayer_latin')).toBe('A² Aqr');
    expect(designationAtTier(set, 'bayer')).toBeNull();
  });
});

describe('the Bayer tier split', () => {
  it('outranks Flamsteed with a Greek letter', () => {
    expect(ownDesignation({ bayer: 'α', flamsteed: { num: 50, dc: 'UMa' }, dc: 'UMa' }))
      .toEqual({ base: 'α UMa', tier: 'bayer' });
  });

  it('loses to Flamsteed with a Latin overflow letter', () => {
    // Atlases and observing lists print `15 UMa`, never `f UMa`.
    expect(ownDesignation({ bayer: 'f', flamsteed: { num: 15, dc: 'UMa' }, dc: 'UMa' }))
      .toEqual({ base: '15 UMa', tier: 'flamsteed' });
  });

  it('keeps the Latin letter where no Flamsteed number exists to lose to', () => {
    // Flamsteed catalogued only what Greenwich could see, so the far-southern
    // series has nothing above it.
    expect(ownDesignation({ bayer: 'p', dc: 'Eri' }))
      .toEqual({ base: 'p Eri', tier: 'bayer_latin' });
  });

  it('still outranks Gould and the catalogue tiers', () => {
    expect(ownDesignation({ bayer: 'f', gould: 268, hip: 1, dc: 'Pup' }))
      .toEqual({ base: 'f Pup', tier: 'bayer_latin' });
  });

  it('sites both halves in the sky, so a component prefers its system', () => {
    // A sky designation is one a reader can site; both Bayer series are.
    expect(isApprovedName('bayer_latin')).toBe(false);
    const inputs: DisplayNameInput<string>[] = [
      { key: 'a', set: { bayer: 'p', dc: 'Eri' }, component: 'A', anchorKey: 'a' },
      { key: 'b', set: { hip: 7751 }, component: 'B', anchorKey: 'a' },
    ];
    expect(label(inputs, 'b')).toBe('p Eri B');
  });
});

describe('component letters', () => {
  it('appends none to a name — the authority already said which star', () => {
    // Sirius B borrows; Sirius A wears the approved name bare.
    const inputs: DisplayNameInput<string>[] = [
      { key: 'a', set: { iauName: 'Sirius', hip: 32349 }, component: 'A', anchorKey: 'a' },
      { key: 'b', set: {}, component: 'B', anchorKey: 'a' },
    ];
    expect(label(inputs, 'a')).toBe('Sirius');
    expect(label(inputs, 'b')).toBe('Sirius B');
  });

  it('appends one where siblings own the same designation (θ¹ Ori)', () => {
    const inputs: DisplayNameInput<string>[] = ['Aa', 'B', 'C', 'D'].map((comp) => ({
      key: comp,
      set: { bayer: 'θ', bayerSup: 1, dc: 'Ori' },
      component: comp,
      anchorKey: 'Aa',
    }));
    expect(inputs.map((i) => label(inputs, i.key)))
      .toEqual(['θ¹ Ori Aa', 'θ¹ Ori B', 'θ¹ Ori C', 'θ¹ Ori D']);
  });

  it('appends none where no sibling owns the designation (β² Sco)', () => {
    // β² Sco is WDS component C of the Acrab system, and its own Bayer
    // designation already names it alone — the letter would say nothing.
    const inputs: DisplayNameInput<string>[] = [
      {
        key: 'aa', set: { iauName: 'Acrab', bayer: 'β', bayerSup: 1, dc: 'Sco' },
        component: 'Aa', anchorKey: 'aa',
      },
      {
        key: 'c', set: { bayer: 'β', bayerSup: 2, dc: 'Sco' },
        component: 'C', anchorKey: 'aa',
      },
      { key: 'b', set: {}, component: 'B', anchorKey: 'aa' },
    ];
    expect(label(inputs, 'aa')).toBe('Acrab');
    expect(label(inputs, 'c')).toBe('β² Sco');
    expect(label(inputs, 'b')).toBe('Acrab B');
  });

  it('keeps the letter where the sibling that owns the designation borrows (δ Cep A)', () => {
    // OWNERSHIP decides the letter, not label uniqueness. δ Cep's B owns
    // the same Bayer designation, then borrows the system's — so A is the
    // only record left displaying the bare base, and must still read
    // "δ Cep A" beside its lettered siblings. Reading the rule as "the
    // label has to be unique" strips the letter off 29 records.
    const inputs: DisplayNameInput<string>[] = [
      {
        key: 'a', set: { bayer: 'δ', dc: 'Cep', hip: 110991 },
        component: 'A', anchorKey: 'a',
      },
      {
        key: 'b', set: { bayer: 'δ', dc: 'Cep' }, component: 'B', anchorKey: 'a',
      },
      { key: 'c', set: {}, component: 'C', anchorKey: 'a' },
    ];
    expect(label(inputs, 'a')).toBe('δ Cep A');
    expect(label(inputs, 'b')).toBe('δ Cep B');
    expect(label(inputs, 'c')).toBe('δ Cep C');
  });

  it('appends the one the AUTHORITY attributes, with no WDS letter to go on', () => {
    // NEC lists p Eri A and B against ONE Hipparcos number and separates
    // them only by HR and HD, so WDS's own lettering reaches just one of
    // the two records. The authority's attribution carries the other.
    const inputs: DisplayNameInput<string>[] = [
      {
        key: 'a', set: { bayer: 'p', dc: 'Eri', hd: 10360 },
        statedComponent: 'A', anchorKey: 'a',
      },
      {
        key: 'b', set: { bayer: 'p', dc: 'Eri', hd: 10361 },
        component: 'A', statedComponent: 'B', anchorKey: 'b',
      },
    ];
    expect(label(inputs, 'a')).toBe('p Eri A');
    expect(label(inputs, 'b')).toBe('p Eri B');
  });
});

describe('how a label was reached', () => {
  const name = (inputs: DisplayNameInput<string>[], key: string) => resolveDisplayNames(inputs).get(key);

  it('names the reason a component borrowed', () => {
    const inputs: DisplayNameInput<string>[] = [
      { key: 'a', set: { iauName: 'Alula Australis', bayer: 'ξ', flamsteed: { num: 53, dc: 'UMa' }, dc: 'UMa' }, component: 'A', anchorKey: 'a' },
      { key: 'b', set: { flamsteed: { num: 53, dc: 'UMa' }, dc: 'UMa' }, component: 'B', anchorKey: 'a' },
      { key: 'c', set: { hip: 45064 }, component: 'C', anchorKey: 'a' },
      { key: 'd', set: {}, component: 'D', anchorKey: 'a' },
    ];
    expect(name(inputs, 'b')).toEqual({
      kind: 'borrowed', label: 'Alula Australis B', tier: 'iau', anchorKey: 'a', reason: 'system-designation', comp: 'B',
    });
    expect(name(inputs, 'c')).toMatchObject({ kind: 'borrowed', reason: 'outranked-identifier' });
    expect(name(inputs, 'd')).toMatchObject({ kind: 'borrowed', reason: 'no-own-designation' });
    expect(name(inputs, 'a')).toEqual({ kind: 'own', label: 'Alula Australis', tier: 'iau', letter: null });
  });

  it('names where an own label\'s letter came from', () => {
    const owned: DisplayNameInput<string>[] = ['Aa', 'B'].map((comp) => ({
      key: comp, set: { bayer: 'θ', bayerSup: 1, dc: 'Ori' }, component: comp, anchorKey: 'Aa',
    }));
    expect(name(owned, 'Aa')).toMatchObject({ kind: 'own', letter: { source: 'sibling-owns', comp: 'Aa' } });
    expect(name(owned, 'B')).toMatchObject({ kind: 'borrowed', reason: 'system-designation', comp: 'B' });
    const stated: DisplayNameInput<string>[] = [
      { key: 'b', set: { bayer: 'p', dc: 'Eri' }, component: 'A', statedComponent: 'B', anchorKey: 'b' },
    ];
    expect(name(stated, 'b')).toMatchObject({ kind: 'own', letter: { source: 'stated', comp: 'B' } });
  });
});

describe('borrowing the system base', () => {
  it('takes the anchor designation over a bare catalogue number (σ² UMa C)', () => {
    const inputs: DisplayNameInput<string>[] = [
      { key: 'a', set: { bayer: 'σ', bayerSup: 2, dc: 'UMa', hip: 45038 }, component: 'A', anchorKey: 'a' },
      { key: 'c', set: { hip: 45064 }, component: 'C', anchorKey: 'a' },
    ];
    expect(label(inputs, 'a')).toBe('σ² UMa');
    expect(label(inputs, 'c')).toBe('σ² UMa C');
  });

  it('takes it over an identifier-shaped GCVS serial too (λ Oph B)', () => {
    const inputs: DisplayNameInput<string>[] = [
      { key: 'a', set: { iauName: 'Marfik', hip: 84012 }, component: 'A', anchorKey: 'a' },
      { key: 'b', set: { gcvs: 'NSV 07784' }, component: 'B', anchorKey: 'a' },
    ];
    expect(label(inputs, 'b')).toBe('Marfik B');
  });

  it('leaves a sky designation of its own alone, however high the anchor (θ¹ Tau)', () => {
    // θ¹ and θ² Tau are one WDS root whose anchor carries an approved name.
    // Borrowing would rename θ¹ Tau to "Chamukuy B".
    const inputs: DisplayNameInput<string>[] = [
      {
        key: 'a', set: { iauName: 'Chamukuy', bayer: 'θ', bayerSup: 2, dc: 'Tau' },
        component: 'A', anchorKey: 'a',
      },
      {
        key: 'b', set: { bayer: 'θ', bayerSup: 1, dc: 'Tau' },
        component: 'B', anchorKey: 'a',
      },
    ];
    expect(label(inputs, 'b')).toBe('θ¹ Tau');
  });

  it('borrows where the sky designation is the SYSTEM\'s (ξ UMa B)', () => {
    // Flamsteed 53 names ξ UMa, not its B component, so B reads as the
    // system's name plus its letter rather than claiming "53 UMa".
    const inputs: DisplayNameInput<string>[] = [
      {
        key: 'a', set: { iauName: 'Alula Australis', bayer: 'ξ', flamsteed: { num: 53, dc: 'UMa' }, dc: 'UMa' },
        component: 'A', anchorKey: 'a',
      },
      { key: 'b', set: { flamsteed: { num: 53, dc: 'UMa' }, dc: 'UMa', hd: 98230 }, component: 'B', anchorKey: 'a' },
    ];
    expect(label(inputs, 'b')).toBe('Alula Australis B');
  });

  it('leaves an unrelated star listed with the anchor its own identifier, and letters it where it has none (χ Vir D, λ Cyg C)', () => {
    const inputs: DisplayNameInput<string>[] = [
      { key: 'chi', set: { bayer: 'χ', hip: 61740, dc: 'Vir' }, component: 'Aa', anchorKey: 'chi' },
      { key: 'own', set: { hip: 61721 }, component: 'D', anchorKey: 'chi', unrelated: true },
      { key: 'bare', set: {}, component: 'E', anchorKey: 'chi', unrelated: true },
      { key: 'shared', set: { hip: 61740 }, component: 'F', anchorKey: 'chi', unrelated: true },
    ];
    expect(['own', 'bare', 'shared'].map((key) => label(inputs, key))).toEqual(['HIP 61721', 'χ Vir E', 'χ Vir F']);
    expect(label(inputs.map((input) => ({ ...input, unrelated: false })), 'own')).toBe('χ Vir D');
  });

  it('trades nothing between two identifiers of one tier', () => {
    const inputs: DisplayNameInput<string>[] = [
      { key: 'a', set: { hip: 31720 }, component: 'A', anchorKey: 'a' },
      { key: 'b', set: { hip: 31722 }, component: 'B', anchorKey: 'a' },
    ];
    expect(label(inputs, 'b')).toBe('HIP 31722');
  });

  it('drops the anchor\'s own letter out of a borrowed base (Struve 2398 D)', () => {
    // AT-HYG prints "Struve 2398 A" for the A component, and appending D
    // to that reads "Struve 2398 A D".
    const inputs: DisplayNameInput<string>[] = [
      { key: 'a', set: { eponym: 'Struve 2398 A' }, component: 'A', anchorKey: 'a' },
      { key: 'd', set: {}, component: 'D', anchorKey: 'a' },
    ];
    expect(label(inputs, 'a')).toBe('Struve 2398 A');
    expect(label(inputs, 'd')).toBe('Struve 2398 D');
  });

  it('climbs no further than the anchor: a base-less anchor lends nothing', () => {
    const inputs: DisplayNameInput<string>[] = [
      { key: 'a', set: {}, component: 'A', anchorKey: 'a' },
      { key: 'b', set: {}, component: 'B', anchorKey: 'a' },
    ];
    expect(label(inputs, 'b')).toBeUndefined();
  });

  it('needs a letter to borrow with', () => {
    const inputs: DisplayNameInput<string>[] = [
      { key: 'a', set: { iauName: 'Sirius' } },
      { key: 'b', set: {}, anchorKey: 'a' },
    ];
    expect(label(inputs, 'b')).toBeUndefined();
  });
});

describe('displayNamesFromSearchIndex', () => {
  const CONS = [{ code: 'CMa' }, { code: 'Ori' }];

  it('reads the wire the build wrote, name tier included', () => {
    const composed = displayNamesFromSearchIndex([
      { i: 0, p: 'Sirius', b: 'α', c: 0, cl: 'A', cp: 0 },
      { i: 1, c: 0, cl: 'B', cp: 0 },
      { i: 2, b: 'θ', bx: 1, bc: 'C', c: 1, cl: 'C', cp: 2 },
      { i: 3, hip: 5, c: 0, cl: 'D', cp: 0, cu: 1 },
    ], CONS);
    expect(composed.get(3)?.label).toBe('HIP 5');
    expect(composed.get(0)?.label).toBe('Sirius');
    expect(composed.get(1)).toMatchObject({ kind: 'borrowed', label: 'Sirius B', anchorKey: 0 });
    expect(composed.get(2)).toMatchObject({
      kind: 'own', label: 'θ¹ Ori C', letter: { source: 'stated', comp: 'C' },
    });
  });

  it('renders against dc, never the positional constellation', () => {
    // ρ Aql sits in Delphinus and is ρ Aquilae permanently; reading the
    // positional index renames it ρ Del.
    const composed = displayNamesFromSearchIndex(
      [{ i: 0, b: 'ρ', c: 1, dc: 0 }], [{ code: 'Aql' }, { code: 'Del' }],
    );
    expect(composed.get(0)?.label).toBe('ρ Aql');
  });
});
