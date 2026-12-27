import { describe, expect, it, vi } from 'vitest';

import { createPlanAssistApi } from '../src/api';
import { autofillMessages, coverPrompts, fromBase64, parseAutofill, realDate, sniffImage } from '../../../supabase/functions/_shared/plan-assist';

const apiWith = (invoke: ReturnType<typeof vi.fn>) => createPlanAssistApi({ functions: { invoke: invoke as never } });
const BUBBLE = '6d0a3b7e-5c0f-4b52-9a57-0c3f2a9a1c11';

describe('plan-assist client', () => {
  it('returns the details found, and null when the service is not set up', async () => {
    const autofill = { title: 'Brunch', kind: null, link: null, dates: [{ date: '2030-01-05', time: '11:00', durationMinutes: 90 }], places: ['Foreign Cinema'], note: null };
    const invoke = vi.fn().mockResolvedValueOnce({ data: { available: true, autofill }, error: null }).mockResolvedValueOnce({ data: { available: false }, error: null });
    await expect(apiWith(invoke).autofill('Brunch Saturday', '2030-01-01', 'America/Los_Angeles')).resolves.toEqual(autofill);
    expect(invoke).toHaveBeenCalledWith('plan-assist', { body: { action: 'autofill', description: 'Brunch Saturday', today: '2030-01-01', timeZone: 'America/Los_Angeles' } });
    await expect(apiWith(invoke).autofill('Brunch Saturday', '2030-01-01', 'UTC')).resolves.toBeNull();
  });

  it('returns the covers, rejects a bad bubble without calling out, and a reply it does not recognise', async () => {
    const covers = [{ mediaId: BUBBLE, path: 'a/b.png' }];
    const invoke = vi.fn().mockResolvedValue({ data: { available: true, covers }, error: null });
    await expect(apiWith(invoke).makeCovers(BUBBLE, 'Brunch', 'Brunch Saturday')).resolves.toEqual(covers);
    await expect(apiWith(invoke).makeCovers('nope', 'x', 'y')).rejects.toMatchObject({ code: 'invalid_input' });
    const odd = vi.fn().mockResolvedValue({ data: { available: true, covers: [] }, error: null });
    await expect(apiWith(odd).makeCovers(BUBBLE, 'x', 'y')).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('turns the function’s message into the error', async () => {
    const error = { context: { status: 429, json: async () => ({ message: 'Wait a moment and try again.' }) } };
    const invoke = vi.fn().mockResolvedValue({ data: null, error });
    await expect(apiWith(invoke).autofill('Brunch Saturday', '2030-01-01', 'UTC')).rejects.toMatchObject({ message: 'Wait a moment and try again.' });
  });
});

describe('parseAutofill', () => {
  it('keeps what is usable and drops what is not', () => {
    const reply = JSON.stringify({
      title: ' Brunch ',
      kind: 'sideways',
      link: 'javascript:alert(1)',
      dates: [
        { date: '2030-01-12', time: '9:00', durationMinutes: 5 },
        { date: '2030-01-05', time: '11:00', durationMinutes: 90 },
        { date: '2030-01-05', time: '12:00', durationMinutes: null },
        { date: '2029-12-31', time: '11:00', durationMinutes: 60 },
        { date: '2030-02-30', time: null, durationMinutes: null },
      ],
      places: ['Foreign Cinema', 'foreign cinema', '', 4],
      note: 'Bring a jacket',
    });
    expect(parseAutofill(reply, '2030-01-01')).toEqual({
      title: 'Brunch',
      kind: null,
      link: null,
      dates: [
        { date: '2030-01-05', time: '11:00', durationMinutes: 90 },
        { date: '2030-01-12', time: null, durationMinutes: null },
      ],
      places: ['Foreign Cinema'],
      note: 'Bring a jacket',
    });
  });

  it('finds the object inside chatter, and gives nothing for a reply that is not JSON', () => {
    expect(parseAutofill('Sure! ```json\n{"title":"Hike","kind":"in_person"}\n```', '2030-01-01')).toMatchObject({ title: 'Hike', kind: 'in_person', dates: [] });
    expect(parseAutofill('no idea', '2030-01-01')).toMatchObject({ title: null, dates: [], places: [] });
    expect(parseAutofill(null, '2030-01-01').dates).toEqual([]);
  });

  it('caps dates and places', () => {
    const dates = Array.from({ length: 14 }, (_, i) => ({ date: `2030-03-${String(i + 1).padStart(2, '0')}`, time: null, durationMinutes: null }));
    const places = Array.from({ length: 14 }, (_, i) => `Place ${i}`);
    const found = parseAutofill({ dates, places }, '2030-01-01');
    expect(found.dates).toHaveLength(10);
    expect(found.places).toHaveLength(10);
  });
});

describe('prompts', () => {
  it('tells the model today’s date and weekday, and keeps the description as data', () => {
    const [system, user] = autofillMessages('Pizza on Friday', '2030-01-01', 'America/Los_Angeles');
    expect(system!.content).toContain('Tuesday 2030-01-01');
    expect(user!.content).toContain('Pizza on Friday');
  });

  it('makes three different cover prompts', () => {
    const prompts = coverPrompts('Pizza night', 'Pizza at my place');
    expect(new Set(prompts).size).toBe(3);
    expect(prompts[0]).toContain('Pizza night');
  });

  it('checks real dates', () => {
    expect(realDate('2030-02-28')).toBe('2030-02-28');
    expect(realDate('2030-02-30')).toBeNull();
    expect(realDate('tomorrow')).toBeNull();
  });
});

describe('sniffImage', () => {
  it('reads a PNG’s type and size, and refuses anything else', () => {
    const png = fromBase64(
      'iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAYAAAC56t6BAAAAEUlEQVR4nGP4z8Dwn4GBgQEAFAAC/vPFmQAAAABJRU5ErkJggg==',
    )!;
    expect(sniffImage(png)).toEqual({ contentType: 'image/png', width: 2, height: 3 });
    expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(fromBase64('%%%')).toBeNull();
  });
});
