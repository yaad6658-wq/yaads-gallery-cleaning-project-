import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { hebrew, t as label } from './i18n';

/** Taken from the logo: night blue behind a pink-to-orange flame. */
export const c = {
  bg: '#14102B',
  card: '#251D47',
  line: '#43386F', // Tracks, dividers and the edge of dark surfaces
  text: '#FFFFFF',
  soft: '#BDB3DA',
  ink: '#1A0B26', // Text and icons on bright surfaces
  pink: '#FF4D85',
  coral: '#FF7259',
  orange: '#FF9A3D',
  green: '#3DDC97',
};
export const flame = ['#FF4D85', '#FF7259', '#FF9F2E'] as const;
/** The darker ledge under each surface. */
const edges: Record<string, string> = { [c.card]: c.line, [c.pink]: '#9C1F50', [c.coral]: '#A23322', [c.orange]: '#A8540F', [c.green]: '#16805A' };
const FLAME_EDGE = '#A32A3F';

const Foreground = createContext(c.text);
export const sp = { xs: 4, s: 8, m: 16, l: 24, xl: 32 };
const fonts = { body: 'Fredoka_400Regular', bold: 'Fredoka_600SemiBold' };

type TxtProps = TextProps & { size?: number; bold?: boolean; color?: string; center?: boolean };
export function Txt({ size = 16, bold, color, center, style, ...rest }: TxtProps) {
  const inherited = useContext(Foreground);
  return (
    <Text
      maxFontSizeMultiplier={1.35}
      {...rest}
      style={[
        { fontFamily: bold ? fonts.bold : fonts.body, fontSize: size, lineHeight: Math.round(size * 1.35), color: color ?? inherited },
        { writingDirection: hebrew ? 'rtl' : 'ltr', textAlign: center ? 'center' : 'auto' } as TextStyle,
        style,
      ]}
    />
  );
}

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color?: string }) {
  const inherited = useContext(Foreground);
  return <MaterialCommunityIcons name={name} size={size} color={color ?? inherited} accessibilityElementsHidden importantForAccessibility="no" />;
}

/** The house style: a thick outline on a solid ledge. 'flame' is the logo's gradient, kept for the main action. Pressing pushes the face down onto the ledge. */
export function Chunky({
  children, onPress, color = c.card, label, disabled, radius = 20, style, face, depth = 5,
}: {
  children: ReactNode; onPress?: () => void; color?: string; label?: string; disabled?: boolean;
  radius?: number; style?: StyleProp<ViewStyle>; face?: StyleProp<ViewStyle>; depth?: number;
}) {
  const edge = color === 'flame' ? FLAME_EDGE : edges[color] ?? c.line;
  const body = (pressed: boolean) => (
    <View style={{ backgroundColor: edge, borderRadius: radius, paddingBottom: depth }}>
      <View
        style={[
          { backgroundColor: color === 'flame' ? c.coral : color, borderRadius: radius, borderWidth: 2.5, borderColor: edge },
          face,
          pressed && { transform: [{ translateY: depth - 1 }] },
        ]}
      >
        {color === 'flame' && (
          <LinearGradient colors={flame} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: radius - 3 }]} pointerEvents="none" />
        )}
        <Foreground.Provider value={color === c.card ? c.text : c.ink}>{children}</Foreground.Provider>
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

export function Button({ title, icon, onPress, color = 'flame', disabled, style }: {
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
