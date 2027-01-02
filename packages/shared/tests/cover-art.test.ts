import { describe, expect, it, vi } from 'vitest';

import { createCoverArtApi } from '../src';
import { cleanQuery, parseItunes, searchParams, trustedArtwork, upgradeArtwork } from '../../../supabase/functions/_shared/cover-art';

const apiWith = (invoke: ReturnType<typeof vi.fn>) => createCoverArtApi({ functions: { invoke: invoke as never } });
const input = { bubbleId: '11111111-1111-4111-8111-111111111111', query: 'Blinding Lights', kind: 'music' as const };
const cover = { mediaId: '22222222-2222-4222-8222-222222222222', path: 'b/u/m.jpg', title: 'Blinding Lights', subtitle: 'The Weeknd' };

describe('createCoverArtApi', () => {
  it('asks the cover-art function and returns the covers', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { available: true, covers: [cover] }, error: null });
    await expect(apiWith(invoke).find(input)).resolves.toEqual({ available: true, covers: [cover] });
    expect(invoke).toHaveBeenCalledWith('cover-art', { body: input });
  });

  it('says nothing is available on a function error, a thrown error or a reply it does not recognise', async () => {
    const none = { available: false };
    await expect(apiWith(vi.fn().mockResolvedValue({ data: null, error: new Error('down') })).find(input)).resolves.toEqual(none);
    await expect(apiWith(vi.fn().mockRejectedValue(new Error('offline'))).find(input)).resolves.toEqual(none);
    await expect(apiWith(vi.fn().mockResolvedValue({ data: { available: true, covers: [{ ...cover, mediaId: 'x' }] }, error: null })).find(input)).resolves.toEqual(none);
    await expect(apiWith(vi.fn().mockResolvedValue({ data: { available: true, covers: Array(4).fill(cover) }, error: null })).find(input)).resolves.toEqual(none);
  });
});

describe('cover-art helpers', () => {
  const art = (name: string) => `https://is1-ssl.mzstatic.com/image/thumb/${name}/100x100bb.jpg`;

  it('cleans the query to 2-120 characters', () => {
    expect(cleanQuery('  Blinding   Lights ')).toBe('Blinding Lights');
    expect(cleanQuery('a')).toBeNull();
    expect(cleanQuery('a'.repeat(121))).toBeNull();
    expect(cleanQuery(7)).toBeNull();
  });

  it('sends only the words and the kind to the service', () => {
    expect(Object.fromEntries(searchParams('Blinding Lights', 'show'))).toEqual({ term: 'Blinding Lights', media: 'tvShow', entity: 'tvSeason', limit: '5' });
  });

  it('upgrades the picture and takes up to three distinct results that have one', () => {
    expect(upgradeArtwork(art('a'))).toContain('600x600bb');
    const results = [
      { trackName: 'One', artistName: 'A', artworkUrl100: art('1') },
      { trackName: 'NoArt', artistName: 'A' },
      { trackName: 'One again', artistName: 'A', artworkUrl100: art('1') },
      { trackName: 'Two', artistName: 'B', artworkUrl100: art('2') },
      { trackName: 'Three', artistName: 'C', artworkUrl100: art('3') },
      { trackName: 'Four', artistName: 'D', artworkUrl100: art('4') },
    ];
    const found = parseItunes({ results }, 'music');
    expect(found.map((item) => item.title)).toEqual(['One', 'Two', 'Three']);
    expect(found[0]).toEqual({ title: 'One', subtitle: 'A', artwork: upgradeArtwork(art('1')) });
  });

  it('names a show or podcast by its collection, and ignores pictures from other hosts', () => {
    const results = [
      { trackName: 'Episode', collectionName: 'The Show', artistName: 'Studio', artworkUrl100: art('s') },
      { trackName: 'Evil', artworkUrl100: 'https://evil.example/100x100bb.jpg' },
      { trackName: 'Plain', artworkUrl100: 'http://is1-ssl.mzstatic.com/x/100x100bb.jpg' },
    ];
    expect(parseItunes({ results }, 'show').map((item) => item.title)).toEqual(['The Show']);
    expect(trustedArtwork('https://evil.example/a.jpg')).toBe(false);
    expect(trustedArtwork('https://notmzstatic.com/a.jpg')).toBe(false);
    expect(trustedArtwork('http://covers.test/a.jpg', ['covers.test'])).toBe(true);
    expect(parseItunes(null, 'music')).toEqual([]);
    expect(parseItunes({ results: 'no' }, 'music')).toEqual([]);
  });
});
