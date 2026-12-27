import { describe, expect, it, vi } from 'vitest';

import { createBookApi, schemas } from '../src';
import { parseOpenLibrary } from '../../../supabase/functions/_shared/books';

const apiWith = (invoke: ReturnType<typeof vi.fn>) => createBookApi({ functions: { invoke: invoke as never } });

describe('searchBooks', () => {
  const found = { title: 'The Kite Runner', author: 'Khaled Hosseini', url: 'https://openlibrary.org/works/OL3140822W' };

  it('asks the book-search function and returns the matches', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { results: [found] }, error: null });
    await expect(apiWith(invoke).searchBooks('  kite ')).resolves.toEqual([found]);
    expect(invoke).toHaveBeenCalledWith('book-search', { body: { query: 'kite' } });
  });

  it('rejects a too-short search without calling out, and a reply it does not recognise', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { results: [{ title: 'x', author: '', url: 'http://evil' }] }, error: null });
    await expect(apiWith(invoke).searchBooks('k')).rejects.toMatchObject({ code: 'invalid_input' });
    expect(invoke).not.toHaveBeenCalled();
    await expect(apiWith(invoke).searchBooks('kite')).rejects.toMatchObject({ code: 'invalid_response' });
  });
});

describe('open library parser', () => {
  it('keeps works with a title, links to the work and drops repeats', () => {
    const docs = [
      { key: '/works/OL3140822W', title: ' The Kite Runner ', author_name: ['Khaled Hosseini', 'Other'] },
      { key: '/works/OL3140822W', title: 'The Kite Runner' },
      { key: '/authors/OL1A', title: 'Not a work' },
      { key: '/works/OL9W', title: '' },
      { key: '/works/OL10W', title: 'No author' },
      'junk',
    ];
    expect(parseOpenLibrary({ docs })).toEqual([
      { title: 'The Kite Runner', author: 'Khaled Hosseini', url: 'https://openlibrary.org/works/OL3140822W' },
      { title: 'No author', author: '', url: 'https://openlibrary.org/works/OL10W' },
    ]);
  });

  it('returns nothing for a reply it does not understand, and at most 5', () => {
    expect(parseOpenLibrary(null)).toEqual([]);
    expect(parseOpenLibrary({ docs: 'x' })).toEqual([]);
    const many = Array.from({ length: 8 }, (_, i) => ({ key: `/works/OL${i + 1}W`, title: `Book ${i}` }));
    expect(parseOpenLibrary({ docs: many })).toHaveLength(5);
  });
});

describe('title links', () => {
  it('accepts a book and a place, and rejects other sites or bad coordinates', () => {
    const ok = [
      { kind: 'book', text: 'Dune', url: 'https://openlibrary.org/works/OL893415W' },
      { kind: 'place', text: 'Dolores Park', lat: 37.7, lng: -122.4 },
    ];
    expect(schemas.activityInput.parse({ type: 'did', title: 'Dune at Dolores Park', links: ok }).links).toEqual(ok);
    expect(() => schemas.titleLink.parse({ kind: 'book', text: 'Dune', url: 'https://evil.example/works/OL1W' })).toThrow();
    expect(() => schemas.titleLink.parse({ kind: 'place', text: 'x', lat: 91, lng: 0 })).toThrow();
  });

  it('reads an activity from before links existed as having none', () => {
    expect(schemas.activity.parse({ type: 'ate', title: 'Ramen', verdict: null, rating: null }).links).toEqual([]);
  });

  it('accepts a tagged member, and only an @ name with a real id', () => {
    const tag = { kind: 'member', text: '@Suhana', userId: '00000000-0000-4000-8000-000000000002' };
    expect(schemas.titleLink.parse(tag)).toEqual(tag);
    expect(() => schemas.titleLink.parse({ ...tag, text: 'Suhana' })).toThrow();
    expect(() => schemas.titleLink.parse({ ...tag, userId: 'suhana' })).toThrow();
  });
});

describe('post labels', () => {
  it('accepts one emoji, joined ones included, and nothing else', () => {
    for (const ok of ['📖', '🧑‍🍳', '⚽', '❓', '🏃‍♀️']) expect(schemas.postEmoji.safeParse(ok).success).toBe(true);
    for (const bad of ['', 'book', '1', '📖 book', '<b>', '📖📖📖📖📖📖📖📖📖📖📖📖📖']) expect(schemas.postEmoji.safeParse(bad).success).toBe(false);
  });
});
