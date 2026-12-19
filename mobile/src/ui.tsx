import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  ViewStyle,
  TextStyle,
} from 'react-native';

export const C = {
  bg: '#F2F4F7',
  card: '#FFFFFF',
  text: '#0B1726',
  sub: '#3D4B5C',
  primary: '#0B4F8A',
  primaryDark: '#083B67',
  red: '#B3261E',
  redBg: '#FDE7E5',
  green: '#1B6E3A',
  greenBg: '#E2F4E8',
  orange: '#8A4B00',
  orangeBg: '#FFF0D9',
  blueBg: '#E3EEF9',
  border: '#C9D2DD',
};

type BtnProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'success';
  disabled?: boolean;
  style?: ViewStyle;
  small?: boolean;
};

export function Btn({ label, onPress, variant = 'primary', disabled, style, small }: BtnProps) {
  const bg =
    variant === 'primary'
      ? C.primary
      : variant === 'danger'
      ? C.red
      : variant === 'success'
      ? C.green
      : C.card;
  const fg = variant === 'secondary' ? C.primary : '#FFFFFF';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.btn,
        small && s.btnSmall,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        variant === 'secondary' && { borderWidth: 2, borderColor: C.primary },
        style,
      ]}
    >
      <Text style={[s.btnText, small && { fontSize: 18 }, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ label, color, bg }: { label: string; color: string; bg: string }) {
  return (
    <View style={[s.badge, { backgroundColor: bg, borderColor: color }]}>
      <Text style={[s.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <View style={s.center}>
      <ActivityIndicator size="large" color={C.primary} />
      <Text style={s.loadingText}>{label}</Text>
    </View>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={s.errorBox}>
      <Text style={s.errorText}>⚠️ {message}</Text>
      {onRetry ? <Btn label="Réessayer" onPress={onRetry} style={{ marginTop: 12 }} /> : null}
    </View>
  );
}

export function Header({
  title,
  onBack,
  backLabel = '← Retour',
  onLongPressTitle,
  subtitle,
}: {
  title: string;
  onBack?: () => void;
  backLabel?: string;
  onLongPressTitle?: () => void;
  subtitle?: string;
}) {
  return (
    <View style={s.header}>
      {onBack ? (
        <Pressable onPress={onBack} style={s.back} accessibilityRole="button" hitSlop={12}>
          <Text style={s.backText}>{backLabel}</Text>
        </Pressable>
      ) : null}
      <Pressable onLongPress={onLongPressTitle} delayLongPress={1200} disabled={!onLongPressTitle}>
        <Text style={s.title}>{title}</Text>
      </Pressable>
      {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

export const T: Record<string, TextStyle> = {
  h2: { fontSize: 22, fontWeight: '800', color: C.text },
  body: { fontSize: 19, color: C.text },
  sub: { fontSize: 17, color: C.sub },
};

const s = StyleSheet.create({
  btn: {
    minHeight: 64,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSmall: { minHeight: 52, paddingVertical: 10 },
  btnText: { fontSize: 21, fontWeight: '800', textAlign: 'center' },
  badge: {
    borderWidth: 2,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginRight: 8,
    marginBottom: 6,
    alignSelf: 'flex-start',
  },
  badgeText: { fontSize: 15, fontWeight: '800' },
  center: { padding: 40, alignItems: 'center', justifyContent: 'center' },
  loadingText: { marginTop: 16, fontSize: 20, color: C.text, textAlign: 'center' },
  errorBox: {
    margin: 16,
    padding: 18,
    borderRadius: 14,
    backgroundColor: C.redBg,
    borderWidth: 2,
    borderColor: C.red,
  },
  errorText: { fontSize: 19, color: C.red, fontWeight: '700' },
  header: {
    backgroundColor: C.primary,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 16,
  },
  back: { paddingVertical: 8, marginBottom: 4, alignSelf: 'flex-start' },
  backText: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '900' },
  subtitle: { color: '#DCE8F5', fontSize: 18, marginTop: 4 },
});
