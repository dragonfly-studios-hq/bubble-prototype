// TRIAL: what someone was up to. It gives tea a title to start from and a picture to wear on the card.
export type Activity = { key: string; label: string; icon: string; /** Turns "Dune" into a title. */ title(subject: string): string; match: RegExp };

// Order matters: the first match wins, so the narrower ones (gaming) come before the broader ones (playing).
export const ACTIVITIES: Activity[] = [
  { key: 'reading', label: 'Reading', icon: 'book.closed', title: (x) => `Finished reading ${x}`, match: /\b(read|reading|book|novel|chapter)\b/i },
  { key: 'listening', label: 'Listening', icon: 'music.note', title: (x) => `Listening to ${x}`, match: /\b(listen(?:ed|ing)?|song|album|podcast|playlist|concert)\b/i },
  { key: 'watching', label: 'Watching', icon: 'film', title: (x) => `Watched ${x}`, match: /\b(watch(?:ed|ing)?|movie|film|series|episode|show)\b/i },
  { key: 'gaming', label: 'Gaming', icon: 'gamecontroller', title: (x) => `Playing ${x}`, match: /\b(gaming|video ?game|xbox|playstation|nintendo|switch|fortnite|minecraft)\b/i },
  { key: 'playing', label: 'Playing', icon: 'figure.run', title: (x) => `Played ${x}`, match: /\b(play(?:ed|ing)?|soccer|football|tennis|basketball|cricket|badminton|volleyball|run|ran|gym)\b/i },
  { key: 'cooking', label: 'Cooking', icon: 'fork.knife', title: (x) => `Made ${x}`, match: /\b(cook(?:ed|ing)?|bak(?:ed|ing)|recipe|dinner|brunch)\b/i },
  { key: 'travelling', label: 'Travelling', icon: 'airplane', title: (x) => `Went to ${x}`, match: /\b(trip|travel(?:l?ed|l?ing)?|flight|flew|hike|hiking|vacation)\b/i },
];

export const activityByKey = (key?: string) => ACTIVITIES.find((a) => a.key === key);

/** The activity a bit of tea is about, or undefined when it is about nothing in particular. */
export const activityOf = (...texts: string[]) => {
  const text = texts.join(' ');
  return ACTIVITIES.find((a) => a.match.test(text));
};

/** "Finished reading Dune" from the activity picked and what it was. Empty until there is something to say. */
export const titleFor = (key: string | null, subject: string) => {
  const what = subject.trim();
  const activity = activityByKey(key ?? undefined);
  return activity && what ? activity.title(what) : '';
};
