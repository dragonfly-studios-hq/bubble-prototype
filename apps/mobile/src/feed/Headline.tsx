import type { Activity } from '@bubble/shared';
import { Linking, Text, type TextStyle } from 'react-native';

import { colors } from '@/theme';

import { activityLabel } from './rules';

type Link = Activity['links'][number];

const target = (link: Link) =>
  link.kind === 'book' ? link.url : link.kind === 'place' ? `https://maps.apple.com/?ll=${link.lat},${link.lng}&q=${encodeURIComponent(link.text)}` : '';

/** Splits a title around the words that carry a link, in the order they appear. A link whose words are gone is skipped. */
export function splitTitle(title: string, links: Link[]): (string | Link)[] {
  const spots = links
    .map((link) => ({ link, at: title.indexOf(link.text) }))
    .filter((spot) => spot.at >= 0)
    .sort((a, b) => a.at - b.at);
  const parts: (string | Link)[] = [];
  let cursor = 0;
  for (const { link, at } of spots) {
    if (at < cursor) continue;
    if (at > cursor) parts.push(title.slice(cursor, at));
    parts.push(link);
    cursor = at + link.text.length;
  }
  if (cursor < title.length) parts.push(title.slice(cursor));
  return parts;
}

/**
 * The headline of an activity: its label, then its words, with books and places as links (a place gets a pin) and
 * tagged people in bold.
 */
export function Headline({ activity, style }: { activity: Pick<Activity, 'type' | 'title' | 'links' | 'emoji'>; style: TextStyle }) {
  const sentence = activity.type === 'did' || activity.type === 'ask';
  return (
    <Text style={style}>
      {activity.emoji ? `${activity.emoji} ` : ''}
      {sentence ? '' : `${activityLabel(activity.type)} `}
      {splitTitle(activity.title, activity.links ?? []).map((part, i) =>
        typeof part === 'string' ? (
          part
        ) : part.kind === 'member' ? (
          <Text key={i} style={{ fontWeight: '800' }}>
            {part.text}
          </Text>
        ) : (
          <Text
            key={i}
            accessibilityRole="link"
            accessibilityHint={part.kind === 'book' ? 'Opens the book’s page' : 'Opens the place in Maps'}
            onPress={() => void Linking.openURL(target(part))}
            style={{ color: colors.ink, textDecorationLine: 'underline' }}>
            {part.kind === 'place' ? '📍 ' : ''}
            {part.text}
          </Text>
        ),
      )}
    </Text>
  );
}
