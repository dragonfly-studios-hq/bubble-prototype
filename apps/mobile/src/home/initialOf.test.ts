import { initialOf } from './initialOf';

describe('initialOf', () => {
  it('takes the first letter, in capitals', () => {
    expect(initialOf('sf janta')).toBe('S');
  });

  it('skips leading spaces and keeps a whole emoji', () => {
    expect(initialOf('  Book club')).toBe('B');
    expect(initialOf('🎉 Party')).toBe('🎉');
  });

  it('is empty for a blank name', () => {
    expect(initialOf('   ')).toBe('');
  });
});
