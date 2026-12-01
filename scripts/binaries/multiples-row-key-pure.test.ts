import { describe, expect, it } from 'vitest';

import { componentRowKey, parseComponentRowKey } from './multiples-row-key-pure';

describe('parseComponentRowKey', () => {
  it('inverts componentRowKey, a compound pair row included', () => {
    expect(parseComponentRowKey(componentRowKey({ wdsId: '05145-0812', components: 'Ba,Bb' }, 'Bb')))
      .toEqual({ systemId: '05145-0812-Ba,Bb', comp: 'Bb' });
  });

  it('reads no other row key', () => {
    expect(parseComponentRowKey('hip:24436')).toBeNull();
    expect(parseComponentRowKey('multiples:05145-0812-AB')).toBeNull();
  });
});
