import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  declaredParams, decimalParam, enumParam, optional, optionalTexts, textParam, textParams, type ParamValues,
} from './code-params-pure';
import { outcomeCode, retired, stageCodes, taggedCodes, withParams, type CodeParams } from './reason-codes-pure';
import { rowParamsAs, stageRow, type LineageParams, type RowParams } from '../lineage-row-pure';

const DECLARED = {
  absmag: decimalParam(2),
  kind: enumParam(['a', 'b']),
  note: optional(textParam()),
};

describe('declaredParams', () => {
  it('rebuilds the params in declaration order, leaving an absent optional out', () => {
    expect(Object.keys(declaredParams(DECLARED, { kind: 'a', absmag: '1.25' }, () => 'w'))).toEqual(['absmag', 'kind']);
    expect(declaredParams(DECLARED, { note: 'x', kind: 'b', absmag: '-0.50' }, () => 'w'))
      .toEqual({ absmag: '-0.50', kind: 'b', note: 'x' });
  });

  it('refuses an undeclared param', () => {
    expect(() => declaredParams(DECLARED, { absmag: '1.00', kind: 'a', extra: 'x' }, () => 'w'))
      .toThrow('w: param "extra" is not declared');
  });

  it('refuses a missing required param', () => {
    expect(() => declaredParams(DECLARED, { absmag: '1.00' }, () => 'w')).toThrow('w: required param "kind" is missing');
  });

  it('refuses a value outside its enum', () => {
    expect(() => declaredParams(DECLARED, { absmag: '1.00', kind: 'c' }, () => 'w')).toThrow('param "kind" = "c"');
  });

  it('refuses a decimal with other than its declared places', () => {
    for (const absmag of ['1.0', '1.000', '1', 'NaN', '1e3']) {
      expect(() => declaredParams(DECLARED, { absmag, kind: 'a' }, () => 'w')).toThrow(`param "absmag" = "${absmag}"`);
    }
  });

  it('refuses an empty text, required or optional', () => {
    expect(() => declaredParams(textParams('note'), { note: '' }, () => 'w')).toThrow('w: param "note" = ""');
    expect(() => declaredParams(DECLARED, { absmag: '1.00', kind: 'a', note: '' }, () => 'w')).toThrow('w: param "note" = ""');
  });

  it('holds no params for a code declaring none', () => {
    expect(declaredParams({}, {}, () => 'w')).toEqual({});
  });
});

describe('the declaration constructors', () => {
  it('declares a required text param per name, in order', () => {
    expect(Object.entries(textParams('b', 'a'))).toEqual([['b', textParam()], ['a', textParam()]]);
    expectTypeOf<ParamValues<ReturnType<typeof textParams<'a' | 'b'>>>>().toEqualTypeOf<{ readonly a: string; readonly b: string }>();
  });

  it('declares an optional text param per name, in order', () => {
    expect(Object.entries(optionalTexts('b', 'a'))).toEqual([['b', optional(textParam())], ['a', optional(textParam())]]);
    expectTypeOf<ParamValues<ReturnType<typeof optionalTexts<'a' | 'b'>>>>().toEqualTypeOf<{ readonly a?: string; readonly b?: string }>();
  });

  it('refuses a decimal with no places and an enum with no values', () => {
    expect(() => decimalParam(0)).toThrow();
    expect(() => enumParam([])).toThrow();
  });
});

describe('the param type derives from the declaration', () => {
  it('types required, optional and enum params', () => {
    expectTypeOf<ParamValues<typeof DECLARED>>().toEqualTypeOf<
      { readonly absmag: string; readonly kind: 'a' | 'b'; readonly note?: string }
    >();
  });

  it('types stageRow\'s params by declaration only in a stage whose every code declares', () => {
    const declaring = stageCodes('demo', { declared: withParams(outcomeCode('2026-01-01', 'A declared code.'), DECLARED) });
    const mixed = stageCodes('demo', {
      declared: withParams(outcomeCode('2026-01-01', 'A declared code.'), DECLARED), undeclared: outcomeCode('2026-01-01', 'An undeclared code.'),
    });
    expectTypeOf<RowParams<typeof declaring, 'declared'>>().toEqualTypeOf<ParamValues<typeof DECLARED>>();
    expectTypeOf<RowParams<typeof mixed, 'declared'>>().toEqualTypeOf<LineageParams>();
  });

  it('admits no param of a code declaring none', () => {
    const codes = stageCodes('demo', { bare: withParams(outcomeCode('2026-01-01', 'A code with no params.'), {}) });
    // @ts-expect-error the code declares no params
    expect(() => stageRow(codes, 'k', 'bare', { extra: 'x' }, [])).toThrow('param "extra" is not declared');
  });

  it('asks no params of a retired code, which no live row carries', () => {
    const codes = stageCodes('demo', {
      declared: withParams(outcomeCode('2026-01-01', 'A declared code.'), DECLARED),
      gone: outcomeCode('2026-01-01', 'A retired code.', 'none', retired('2026-01-02')),
    });
    expectTypeOf<RowParams<typeof codes, 'declared'>>().toEqualTypeOf<ParamValues<typeof DECLARED>>();
    expectTypeOf<RowParams<typeof codes, 'gone'>>().toEqualTypeOf<never>();
  });

  it('keeps the declaration of a code built per tag', () => {
    const codes = stageCodes('demo', taggedCodes('by.', ['one_way', 'other'], { one_way: '2026-01-01', other: '2026-01-01' },
      (added, tag) => withParams(outcomeCode(added, `Decided ${tag}.`), DECLARED)));
    expectTypeOf<RowParams<typeof codes, 'by.one-way'>>().toEqualTypeOf<ParamValues<typeof DECLARED>>();
  });

  it('reads a stage code\'s declared params', () => {
    const codes = stageCodes('demo', { declared: withParams(outcomeCode('2026-01-01', 'A declared code.'), DECLARED) });
    expectTypeOf<CodeParams<typeof codes, 'declared'>>().toEqualTypeOf<ParamValues<typeof DECLARED>>();
  });
});

describe('stageRow over a code that declares its params', () => {
  const codes = stageCodes('demo', {
    declared: withParams(outcomeCode('2026-01-01', 'A declared code.'), DECLARED),
    undeclared: outcomeCode('2026-01-01', 'A code not yet declaring its params.'),
  });

  it('writes the params in declaration order', () => {
    expect(stageRow(codes, 'k', 'declared', { kind: 'a', absmag: '1.25' }, []).params).toBe('{"absmag":"1.25","kind":"a"}');
  });

  it('refuses params its declaration does not admit, naming the code and key', () => {
    expect(() => stageRow(codes, 'k', 'declared', { kind: 'z', absmag: '1.25' }, [])).toThrow('demo.declared (key k): param "kind"');
  });

  it('reads a row back under its own code only', () => {
    const row = stageRow(codes, 'k', 'declared', { kind: 'a', absmag: '1.25' }, []);
    expect(rowParamsAs(codes, row, 'declared')).toEqual({ kind: 'a', absmag: '1.25' });
    expect(() => rowParamsAs(codes, row, 'undeclared')).toThrow('k: demo.declared read as undeclared');
  });

  it('writes an undeclared code\'s params as given', () => {
    expect(stageRow(codes, 'k', 'undeclared', { b: '1', a: '2' }, []).params).toBe('{"b":"1","a":"2"}');
  });
});

describe('withParams', () => {
  it('refuses a param name that is not lowercase snake_case', () => {
    for (const name of ['2', 'Absmag', 'class-index', '_x', 'a__b']) {
      expect(() => withParams(outcomeCode('2026-01-01', 'A code.'), { [name]: textParam() })).toThrow(`param "${name}"`);
    }
  });
});
