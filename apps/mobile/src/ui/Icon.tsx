import { Image } from 'expo-image';
import { useColorScheme, type ColorValue } from 'react-native';

import { colors, plain } from '@/theme';

type IconProps = { name: string; size?: number; color?: ColorValue };

/** An SF Symbol, tinted. Decorative: the control around it carries the accessibility label. */
export function Icon({ name, size = 22, color = colors.quiet }: IconProps) {
  const mode = useColorScheme() === 'dark' ? 'dark' : 'light';
  return <Image accessible={false} source={`sf:${name}`} tintColor={plain(color, mode)} contentFit="contain" style={{ width: size, height: size }} />;
}
