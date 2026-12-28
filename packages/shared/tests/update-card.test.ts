import { describe, expect, it } from 'vitest';

import { cardMessages, parseCard } from '../../../supabase/functions/_shared/update-card';
import { schemas } from '../src';

describe('reading a message into a card', () => {
  it('keeps a known kind and a name, tidied', () => {
    const card = parseCard('```json\n{"type":"read","title":" Harry  Potter ","body":"Loved it"}\n```');
    expect(card).toEqual({ type: 'read', title: 'Harry Potter', body: 'Loved it' });
    expect(schemas.updateDraftReply.parse({ available: true, card })).toBeTruthy();
  });

  it('makes no card out of anything else', () => {
    for (const raw of [null, 'no', '{"type":null,"title":"x"}', '{"type":"ask","title":"x"}', '{"type":"read","title":""}', '[]', 'null']) expect(parseCard(raw)).toBeNull();
  });

  it('sends the message as data', () => {
    expect(cardMessages('x'.repeat(5000))[1]!.content.length).toBeLessThan(2100);
  });
});
