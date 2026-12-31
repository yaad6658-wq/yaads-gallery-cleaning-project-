import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { hebrew, t as label } from './i18n';

export const c = {
  bg: '#FFF4E4',
  card: '#FFFFFF',
  ink: '#23153C',
  soft: '#66587F',
  line: '#EBDCC6',
  yellow: '#FFC83D',
  coral: '#FF7A6B',
  green: '#4FD08A',
  purple: '#B79BFF',
  sky: '#8AD4FF',
};
export const sp = { xs: 4, s: 8, m: 16, l: 24, xl: 32 };
const fonts = { body: 'Fredoka_400Regular', bold: 'Fredoka_600SemiBold' };

type TxtProps = TextProps & { size?: number; bold?: boolean; color?: string; center?: boolean };
export function Txt({ size = 16, bold, color = c.ink, center, style, ...rest }: TxtProps) {
  return (
    <Text
      maxFontSizeMultiplier={1.35}
      {...rest}
      style={[
        { fontFamily: bold ? fonts.bold : fonts.body, fontSize: size, lineHeight: Math.round(size * 1.35), color },
        { writingDirection: hebrew ? 'rtl' : 'ltr', textAlign: center ? 'center' : 'auto' } as TextStyle,
        style,
      ]}
    />
  );
}

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
export const Icon = ({ name, size = 24, color = c.ink }: { name: IconName; size?: number; color?: string }) => (
  <MaterialCommunityIcons name={name} size={size} color={color} accessibilityElementsHidden importantForAccessibility="no" />
);

/** The house style: thick ink outline on a solid ink ledge. Pressing pushes the face down onto the ledge. */
export function Chunky({
  children, onPress, color = c.card, label, disabled, radius = 20, style, face, depth = 5,
}: {
  children: ReactNode; onPress?: () => void; color?: string; label?: string; disabled?: boolean;
  radius?: number; style?: StyleProp<ViewStyle>; face?: StyleProp<ViewStyle>; depth?: number;
}) {
  const body = (pressed: boolean) => (
    <View style={{ backgroundColor: c.ink, borderRadius: radius, paddingBottom: depth, flexGrow: 1 }}>
      <View
        style={[
          { backgroundColor: color, borderRadius: radius, borderWidth: 2.5, borderColor: c.ink, flexGrow: 1 },
          face,
          pressed && { transform: [{ translateY: depth - 1 }] },
        ]}
      >
        {children}
      </View>
    </View>
  );
  if (!onPress) return <View style={style}>{body(false)}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[style, disabled && { opacity: 0.45 }]}
    >
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
}

export function Button({ title, icon, onPress, color = c.yellow, disabled, style }: {
  title: string; icon?: IconName; onPress: () => void; color?: string; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  return (
    <Chunky onPress={onPress} color={color} disabled={disabled} label={title} style={style} face={s.button}>
      {icon && <Icon name={icon} size={22} />}
      <Txt bold size={18} center style={{ flexShrink: 1 }}>{title}</Txt>
    </Chunky>
  );
}

export function Round({ icon, label, onPress, color = c.card, size = 52, disabled }: {
  icon: IconName; label: string; onPress: () => void; color?: string; size?: number; disabled?: boolean;
}) {
  return (
    <Chunky onPress={onPress} color={color} label={label} disabled={disabled} radius={size / 2 + 4} depth={4}
      face={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={Math.round(size * 0.48)} />
    </Chunky>
  );
}

export function Header({ title, sub, onClose, end }: { title: string; sub?: string; onClose: () => void; end?: ReactNode }) {
  return (
    <View style={s.header}>
      <View style={{ flex: 1 }}>
        <Txt bold size={30} accessibilityRole="header">{title}</Txt>
        {sub && <Txt color={c.soft}>{sub}</Txt>}
      </View>
      {end}
      <Round icon="close" label={label.close} onPress={onClose} size={48} />
    </View>
  );
}

const s = StyleSheet.create({
  button: { minHeight: 56, paddingHorizontal: 20, paddingVertical: 10, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 },
});
