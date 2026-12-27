import { describe, expect, it, vi } from 'vitest';

import { createPlaceApi } from '../src/api';
import { cleanQuery, parseNominatim } from '../../../supabase/functions/_shared/places';

const apiWith = (invoke: ReturnType<typeof vi.fn>) => createPlaceApi({ functions: { invoke: invoke as never } });

describe('searchPlaces', () => {
  const found = { name: 'Dolores Park', address: 'Mission', label: 'Dolores Park, Mission', lat: 37.76, lng: -122.43 };

  it('asks the place-search function and returns the matches', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { results: [found] }, error: null });
    await expect(apiWith(invoke).searchPlaces('  dolores ')).resolves.toEqual([found]);
    expect(invoke).toHaveBeenCalledWith('place-search', { body: { query: 'dolores' } });
  });

  it('rejects a too-short search without calling out, and a reply it does not recognise', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { results: [{ label: 'x' }] }, error: null });
    await expect(apiWith(invoke).searchPlaces('a')).rejects.toMatchObject({ code: 'invalid_input' });
    expect(invoke).not.toHaveBeenCalled();
    await expect(apiWith(invoke).searchPlaces('park')).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('turns the function’s message into the error', async () => {
    const error = { context: { status: 429, json: async () => ({ message: 'Wait a moment and search again.' }) } };
    const invoke = vi.fn().mockResolvedValue({ data: null, error });
    await expect(apiWith(invoke).searchPlaces('park')).rejects.toMatchObject({ message: 'Wait a moment and search again.' });
  });
});

const tartine = {
  lat: '37.7614552', lon: '-122.4239452', name: 'Tartine Bakery',
  display_name: 'Tartine Bakery, 600, Guerrero Street, Castro District, Mission, San Francisco, California, 94110, United States',
  address: { shop: 'Tartine Bakery', house_number: '600', road: 'Guerrero Street', city: 'San Francisco', state: 'California' },
};

describe('place search', () => {
  it('needs 2 to 120 characters and tidies spaces', () => {
    expect(cleanQuery('  tartine   sf ')).toBe('tartine sf');
    expect(cleanQuery('a')).toBeNull();
    expect(cleanQuery('x'.repeat(121))).toBeNull();
    expect(cleanQuery(42)).toBeNull();
  });

  it('reads a name, an address and where it is', () => {
    expect(parseNominatim([tartine])).toEqual([
      {
        name: 'Tartine Bakery', address: '600 Guerrero Street, San Francisco, California',
        label: 'Tartine Bakery, 600 Guerrero Street, San Francisco, California', lat: 37.7614552, lng: -122.4239452,
      },
    ]);
  });

  it('falls back to the first part of the display name, and to the town for a village', () => {
    const [park] = parseNominatim([{ lat: '1', lon: '2', display_name: 'Dolores Park, Mission, San Francisco', address: { village: 'Mission' } }]);
    expect(park).toMatchObject({ name: 'Dolores Park', address: 'Mission', label: 'Dolores Park, Mission' });
  });

  it('skips results that are not places on the map, repeats, and anything beyond 8', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ lat: '10', lon: String(i), name: `Cafe ${i}`, address: {} }));
    expect(parseNominatim([null, 'x', { lat: 'north', lon: '1', name: 'Bad' }, { lat: '95', lon: '1', name: 'Off' }, tartine, tartine])).toHaveLength(1);
    expect(parseNominatim(many)).toHaveLength(8);
    expect(parseNominatim({ error: 'rate limited' })).toEqual([]);
  });

  it('keeps a label within the 200 characters a place can have', () => {
    const [long] = parseNominatim([{ lat: '1', lon: '2', name: 'N'.repeat(150), address: { road: 'R'.repeat(150) } }]);
    expect(long!.label.length).toBe(200);
  });
});
