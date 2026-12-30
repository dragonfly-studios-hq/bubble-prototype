import { newTag } from './newTag';

describe('newTag', () => {
  it('is empty when nothing is new', () => {
    expect(newTag(0)).toBeNull();
  });

  it('shows the count, and caps it at 9+', () => {
    expect(newTag(1)).toBe('1');
    expect(newTag(9)).toBe('9');
    expect(newTag(10)).toBe('9+');
  });
});
