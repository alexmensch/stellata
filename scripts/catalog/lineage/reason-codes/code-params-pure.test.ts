import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  declaredParams, decimalParam, enumParam, optional, textParam, type ParamValues,
} from './code-params-pure';
import { outcomeCode, stageCodes, withParams, type CodeParams } from './reason-codes-pure';
import { stageRow, type LineageParams, type RowParams } from '../lineage-row-pure';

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

  it('holds no params for a code declaring none', () => {
    expect(declaredParams({}, {}, () => 'w')).toEqual({});
  });
});

describe('the declaration constructors', () => {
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
