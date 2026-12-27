import { Alert, Pressable } from 'react-native';

import { colors } from '@/theme';
import { Icon } from './Icon';

type Props = { title: string; message: string };

/** A small (i) that explains something that isn't obvious, instead of a line of text on the page. */
export function InfoButton({ title, message }: Props) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`About ${title}`} hitSlop={12} onPress={() => Alert.alert(title, message)}>
      <Icon name="info.circle" size={18} color={colors.quiet} />
    </Pressable>
  );
}
