import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  ViewStyle,
  TextStyle,
  StyleProp,
} from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

export const C = {
  bg: '#F2F2F7',
  card: '#FFFFFF',
  text: '#1C1C1E',
  sub: '#636366',
  chipText: '#3A3A3C',
  primary: '#0066E0',
  primaryBg: '#E6F0FF',
  red: '#B42318',
  redBg: '#FDECEA',
  rec: '#D92D20',
  green: '#18794E',
  greenBg: '#E3F5EA',
  orange: '#8A4B00',
  orangeBg: '#FFF1DC',
  fill: '#EEEEF0',
  avatar: '#E3E3E8',
  line: '#E5E5EA',
  sep: '#DADADF',
  chevron: '#C4C4C7',
  disabledBg: '#E3E3E8',
};

export const T: Record<string, TextStyle> = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: '700', letterSpacing: -0.7, color: C.text },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5, color: C.text },
  h2: { fontSize: 20, lineHeight: 25, fontWeight: '700', letterSpacing: -0.2, color: C.text },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: C.text },
  body: { fontSize: 16, lineHeight: 22, color: C.text },
  sub: { fontSize: 15, lineHeight: 20, color: C.sub },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: C.sub },
};

type IconName = 'back' | 'chevron' | 'nav' | 'mic' | 'check' | 'backspace' | 'plus';

const ICONS: Record<IconName, { d: string[]; w: number }> = {
  back: { d: ['M15 5l-7 7 7 7'], w: 2.6 },
  chevron: { d: ['M9 5l7 7-7 7'], w: 2.6 },
  nav: { d: ['M3 11l18-8-8 18-2-8-8-2z'], w: 2.1 },
  mic: { d: ['M5 11a7 7 0 0 0 14 0', 'M12 18v3'], w: 2.2 },
  check: { d: ['M5 12.5l4.5 4.5L19 7.5'], w: 3 },
  plus: { d: ['M12 5v14', 'M5 12h14'], w: 2.6 },
  backspace: {
    d: ['M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7 6-7z', 'M12 9.5l5 5', 'M17 9.5l-5 5'],
    w: 1.8,
  },
};

export function Icon({ name, size = 20, color = C.text }: { name: IconName; size?: number; color?: string }) {
  const icon = ICONS[name];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {name === 'mic' ? (
        <Rect x={9} y={3} width={6} height={11} rx={3} stroke={color} strokeWidth={icon.w} />
      ) : null}
      {icon.d.map((d) => (
        <Path
          key={d}
          d={d}
          stroke={color}
          strokeWidth={icon.w}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  );
}

const pressed = { transform: [{ scale: 0.97 }], opacity: 0.9 };

type BtnProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'tinted' | 'plain';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: IconName;
};

export function Btn({ label, onPress, variant = 'primary', disabled, style, icon }: BtnProps) {
  const bg = disabled && variant === 'primary'
    ? C.disabledBg
    : variant === 'primary'
    ? C.primary
    : variant === 'tinted'
    ? C.primaryBg
    : 'transparent';
  const fg = disabled ? C.sub : variant === 'primary' ? '#FFFFFF' : C.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      style={(s) => [
        st.btn,
        variant === 'plain' && st.btnPlain,
        { backgroundColor: bg },
        s.pressed && pressed,
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={20} color={fg} /> : null}
      <Text style={[st.btnText, variant === 'plain' && { fontSize: 16, fontWeight: '500' }, { color: fg }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function CircleBtn({
  onPress,
  label,
  icon = 'back',
  disabled,
}: {
  onPress: () => void;
  label: string;
  icon?: IconName;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      style={(s) => [st.circle, disabled && { opacity: 0.4 }, s.pressed && pressed]}
    >
      <Icon name={icon} size={18} />
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[st.card, style]}>{children}</View>;
}

/** Pastille neutre ou colorée (statut, contrat, urgence). */
export function Chip({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'red' | 'green' | 'blue' | 'orange';
}) {
  const map = {
    neutral: [C.bg, C.chipText],
    red: [C.redBg, C.red],
    green: [C.greenBg, C.green],
    blue: [C.primaryBg, C.primary],
    orange: [C.orangeBg, C.orange],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[st.chip, { backgroundColor: bg }]}>
      <Text style={[st.chipText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function Avatar({
  initials,
  size = 40,
  active,
}: {
  initials: string;
  size?: number;
  active?: boolean;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: active ? C.primaryBg : C.fill,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontSize: size * 0.35, fontWeight: '600', color: active ? C.primary : C.text }}>
        {initials}
      </Text>
    </View>
  );
}

export function initiales(prenom: string, nom: string): string {
  return `${(prenom || '').charAt(0)}${(nom || '').charAt(0)}`.toUpperCase();
}

/** Ligne libellé / valeur dans une carte groupée. */
export function Row({
  label,
  value,
  first,
  valueColor,
}: {
  label: string;
  value: string;
  first?: boolean;
  valueColor?: string;
}) {
  return (
    <View style={[st.row, !first && st.rowBorder]}>
      <Text style={T.body}>{label}</Text>
      <Text
        style={[T.body, { color: valueColor || C.sub, flexShrink: 1, textAlign: 'right', marginLeft: 12 }, valueColor ? { fontWeight: '600' } : null]}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <View style={st.center}>
      <ActivityIndicator size="large" color={C.primary} />
      <Text style={[T.sub, { marginTop: 14, textAlign: 'center' }]}>{label}</Text>
    </View>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={st.errorBox} accessibilityRole="alert">
      <Text style={st.errorText}>{message}</Text>
      {onRetry ? <Btn label="Réessayer" variant="tinted" onPress={onRetry} style={{ marginTop: 12 }} /> : null}
    </View>
  );
}

const st = StyleSheet.create({
  btn: {
    minHeight: 56,
    borderRadius: 28,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  btnPlain: { minHeight: 44 },
  btnText: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  circle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { backgroundColor: C.card, borderRadius: 22 },
  chip: { borderRadius: 13, paddingHorizontal: 11, paddingVertical: 4, alignSelf: 'flex-start' },
  chipText: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  row: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 16,
  },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.sep },
  center: { padding: 40, alignItems: 'center', justifyContent: 'center' },
  errorBox: { marginBottom: 16, padding: 16, borderRadius: 20, backgroundColor: C.redBg },
  errorText: { fontSize: 16, lineHeight: 22, color: C.red, fontWeight: '600' },
});
