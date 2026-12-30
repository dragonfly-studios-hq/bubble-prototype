import { activityOf, titleFor } from './activity';

test.each([
  ['Finished reading Dune', 'reading'],
  ['Listening to Taylor Swift on repeat', 'listening'],
  ['Watched Oppenheimer last night', 'watching'],
  ['Played soccer with the team', 'playing'],
  ['Playing Minecraft all weekend', 'gaming'],
  ['Cooked dinner for everyone', 'cooking'],
  ['Booked a trip to Goa', 'travelling'],
])('%s is %s', (text, key) => {
  expect(activityOf(text)?.key).toBe(key);
});

test('does not guess when it is about nothing in particular', () => {
  expect(activityOf('I got the job!!', 'Start in February')).toBeUndefined();
});

test('builds a title once there is something to say', () => {
  expect(titleFor('reading', ' Dune ')).toBe('Finished reading Dune');
  expect(titleFor('playing', 'soccer')).toBe('Played soccer');
  expect(titleFor('reading', '  ')).toBe('');
  expect(titleFor(null, 'Dune')).toBe('');
});
