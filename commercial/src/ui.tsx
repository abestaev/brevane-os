import React from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

// Brévane Devis : fond blanc, encre noire, aplats gris clair, une seule couleur chaude pour les prospects.
export const C = {
  bg: '#FFFFFF',
  fill: '#F4F4F5',
  fill2: '#E7E7EA',
  text: '#111113',
  sub: '#6B6B70',
  faint: '#A1A1A8',
  line: '#E4E4E7',
  hot: '#C2410C',
  hotBg: '#FFF1EA',
  green: '#15803D',
  greenBg: '#E8F6EC',
  red: '#B42318',
  redBg: '#FDECEA',
  rec: '#D92D20',
};

export const T: Record<string, TextStyle> = {
  display: { fontSize: 44, lineHeight: 48, fontWeight: '700', letterSpacing: -1.4, color: C.text },
  largeTitle: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.9, color: C.text },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -0.5, color: C.text },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: C.text },
  body: { fontSize: 16, lineHeight: 22, color: C.text },
  sub: { fontSize: 15, lineHeight: 20, color: C.sub },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: C.sub },
};

export type IconName = 'back' | 'chevron' | 'mic' | 'check' | 'backspace' | 'search' | 'phone' | 'pin' | 'plus';

export function Icon({ name, size = 20, color = C.text }: { name: IconName; size?: number; color?: string }) {
  const p = { stroke: color, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {name === 'back' ? <Path d="M15 5l-7 7 7 7" strokeWidth={2.6} {...p} /> : null}
      {name === 'chevron' ? <Path d="M9 5l7 7-7 7" strokeWidth={2.6} {...p} /> : null}
      {name === 'check' ? <Path d="M5 12.5l4.5 4.5L19 7.5" strokeWidth={3} {...p} /> : null}
      {name === 'plus' ? <Path d="M12 5v14M5 12h14" strokeWidth={2.6} {...p} /> : null}
      {name === 'mic' ? (
        <>
          <Rect x={9} y={3} width={6} height={11} rx={3} strokeWidth={2.2} {...p} />
          <Path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeWidth={2.2} {...p} />
        </>
      ) : null}
      {name === 'backspace' ? (
        <Path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7 6-7zM12 9.5l5 5M17 9.5l-5 5" strokeWidth={1.8} {...p} />
      ) : null}
      {name === 'search' ? (
        <>
          <Circle cx={11} cy={11} r={6.5} strokeWidth={2.2} {...p} />
          <Path d="M16 16l4.5 4.5" strokeWidth={2.2} {...p} />
        </>
      ) : null}
      {name === 'phone' ? (
        <Path
          d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"
          strokeWidth={2}
          {...p}
        />
      ) : null}
      {name === 'pin' ? (
        <>
          <Path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" strokeWidth={2} {...p} />
          <Circle cx={12} cy={9.5} r={2.5} strokeWidth={2} {...p} />
        </>
      ) : null}
    </Svg>
  );
}

const enfonce = { transform: [{ scale: 0.97 }], opacity: 0.85 };

export function Btn({
  label,
  onPress,
  variant = 'primary',
  disabled,
  style,
  icon,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'soft' | 'plain';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: IconName;
}) {
  const bg = variant === 'primary' ? (disabled ? C.fill2 : C.text) : variant === 'soft' ? C.fill : 'transparent';
  const fg = disabled ? C.sub : variant === 'primary' ? '#FFFFFF' : C.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      style={(s) => [st.btn, variant === 'plain' && { minHeight: 44 }, { backgroundColor: bg }, s.pressed && enfonce, style]}
    >
      {icon ? <Icon name={icon} size={20} color={fg} /> : null}
      <Text style={[st.btnText, variant === 'plain' && { fontSize: 16, fontWeight: '500' }, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function RoundBtn({
  onPress,
  label,
  icon = 'back',
  disabled,
  size = 44,
  dark,
}: {
  onPress: () => void;
  label: string;
  icon?: IconName;
  disabled?: boolean;
  size?: number;
  dark?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={(s) => [
        { width: size, height: size, borderRadius: size / 2, backgroundColor: dark ? C.text : C.fill, alignItems: 'center', justifyContent: 'center' },
        disabled && { opacity: 0.4 },
        s.pressed && enfonce,
      ]}
    >
      <Icon name={icon} size={size * 0.42} color={dark ? '#FFFFFF' : C.text} />
    </Pressable>
  );
}

export function Tag({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'hot' | 'green' | 'red' }) {
  const map = {
    neutral: [C.fill, C.text],
    hot: [C.hotBg, C.hot],
    green: [C.greenBg, C.green],
    red: [C.redBg, C.red],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[st.tag, { backgroundColor: bg }]}>
      <Text style={[st.tagText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function Avatar({ initials, size = 44, dark }: { initials: string; size?: number; dark?: boolean }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: dark ? C.text : C.fill,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontSize: size * 0.36, fontWeight: '600', color: dark ? '#FFFFFF' : C.text }}>{initials}</Text>
    </View>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <View style={st.center}>
      <ActivityIndicator size="large" color={C.text} />
      <Text style={[T.sub, { marginTop: 14, textAlign: 'center' }]}>{label}</Text>
    </View>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={st.errorBox} accessibilityRole="alert">
      <Text style={st.errorText}>{message}</Text>
      {onRetry ? <Btn label="Réessayer" variant="soft" onPress={onRetry} style={{ marginTop: 12, backgroundColor: '#FFFFFF' }} /> : null}
    </View>
  );
}

export const sep = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#D4D4D8' } as const;

const st = StyleSheet.create({
  btn: {
    minHeight: 56,
    borderRadius: 28,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  btnText: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  tag: { borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4, alignSelf: 'flex-start' },
  tagText: { fontSize: 13, lineHeight: 17, fontWeight: '600' },
  center: { padding: 40, alignItems: 'center', justifyContent: 'center' },
  errorBox: { marginVertical: 12, padding: 16, borderRadius: 18, backgroundColor: C.redBg },
  errorText: { fontSize: 16, lineHeight: 22, color: C.red, fontWeight: '600' },
});
