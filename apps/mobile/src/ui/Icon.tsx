import { Image } from 'expo-image';

import { colors } from '@/theme';

type IconProps = { name: string; size?: number; color?: string };

/** An SF Symbol, tinted. Decorative: the control around it carries the accessibility label. */
export function Icon({ name, size = 22, color = colors.quiet }: IconProps) {
  return <Image accessible={false} source={`sf:${name}`} tintColor={color} contentFit="contain" style={{ width: size, height: size }} />;
}
