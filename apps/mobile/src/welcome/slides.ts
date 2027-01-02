import type { BubbleTheme } from '@bubble/shared';

export type ArtKey = 'bubble' | 'updates' | 'ask' | 'plans' | 'memories';

export type Slide = { key: ArtKey; /** The color the page takes at the top, from the bubble colors. */ theme: BubbleTheme; title: string; body: string };

/** What a new member is shown before Home: five things a bubble is for, in the order they usually happen. */
export const SLIDES: readonly Slide[] = [
  { key: 'bubble', theme: 'pearl', title: 'Your people, your bubble', body: 'A bubble is a private place for one group of friends. Only the people you let in can see inside.' },
  { key: 'updates', theme: 'lagoon', title: 'Share what’s going on', body: 'Post a life update, a photo or a little win. Your bubble is there to cheer you on.' },
  { key: 'ask', theme: 'butter', title: 'Ask. Get recommendations.', body: 'Need a dentist, a ramen spot or a good book? Ask your bubble, then rate what you try.' },
  { key: 'plans', theme: 'cherry', title: 'Make plans that happen', body: 'Pick a day, see who’s in and lock it in. No more “we should hang out sometime”.' },
  { key: 'memories', theme: 'moss', title: 'Relive the memories', body: 'Every plan can become an album. Scroll back through the nights you had together.' },
];
