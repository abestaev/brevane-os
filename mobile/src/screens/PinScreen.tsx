import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Technicien } from '../api';
import { loadPin, savePin } from '../config';
import { Avatar, C, CircleBtn, Icon, initiales, Loading, T } from '../ui';

const LEN = 4;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

type Mode = 'loading' | 'enter' | 'create' | 'confirm';

/**
 * Code PIN à 4 chiffres, propre à chaque technicien sur cet appareil.
 * Premier passage : le technicien choisit son code puis le confirme.
 * Ensuite : le code est demandé à chaque ouverture de sa tournée.
 */
export default function PinScreen({
  tech,
  onBack,
  onSuccess,
}: {
  tech: Technicien;
  onBack: () => void;
  onSuccess: () => void;
}) {
  const [mode, setMode] = useState<Mode>('loading');
  const [stored, setStored] = useState<string | null>(null);
  const [first, setFirst] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadPin(tech.matricule).then((p) => {
      if (!alive) return;
      setStored(p);
      setMode(p ? 'enter' : 'create');
    });
    return () => {
      alive = false;
    };
  }, [tech.matricule]);

  const complete = async (code: string) => {
    if (mode === 'enter') {
      if (code === stored) return onSuccess();
      setError('Code incorrect. Réessayez.');
      setPin('');
    } else if (mode === 'create') {
      setFirst(code);
      setPin('');
      setMode('confirm');
    } else if (mode === 'confirm') {
      if (code !== first) {
        setError('Les deux codes sont différents. Recommencez.');
        setFirst('');
        setPin('');
        setMode('create');
        return;
      }
      try {
        await savePin(tech.matricule, code);
        onSuccess();
      } catch {
        setError("Impossible d'enregistrer le code sur cet appareil.");
        setPin('');
      }
    }
  };

  const press = (k: string) => {
    if (k === 'del') {
      setPin((p) => p.slice(0, -1));
      return;
    }
    if (pin.length >= LEN) return;
    setError(null);
    const next = pin + k;
    setPin(next);
    if (next.length === LEN) complete(next);
  };

  if (mode === 'loading') return <Loading label="Chargement…" />;

  const hint =
    mode === 'enter'
      ? 'Saisissez votre code à 4 chiffres'
      : mode === 'create'
      ? 'Choisissez un code à 4 chiffres'
      : 'Saisissez-le une seconde fois';

  return (
    <View style={st.root}>
      <View style={{ alignSelf: 'flex-start' }}>
        <CircleBtn onPress={onBack} label="Changer de technicien" />
      </View>

      <View style={{ marginTop: 20 }}>
        <Avatar initials={initiales(tech.prenom, tech.nom)} size={64} active />
      </View>
      <Text style={[T.title, { marginTop: 16, textAlign: 'center' }]} accessibilityRole="header">
        Bonjour {tech.prenom}
      </Text>
      <Text style={[T.sub, { marginTop: 6, textAlign: 'center' }]}>{hint}</Text>

      <View
        style={st.dots}
        accessible
        accessibilityLabel={`${pin.length} chiffre${pin.length > 1 ? 's' : ''} saisi${pin.length > 1 ? 's' : ''} sur ${LEN}`}
      >
        {Array.from({ length: LEN }).map((_, i) => (
          <View key={i} style={[st.dot, i < pin.length && st.dotOn]} />
        ))}
      </View>

      <Text style={st.error} accessibilityLiveRegion="polite">
        {error || ' '}
      </Text>

      <View style={st.pad}>
        {KEYS.map((k, i) =>
          k === '' ? (
            <View key={i} style={st.keySlot} />
          ) : (
            <Pressable
              key={i}
              onPress={() => press(k)}
              accessibilityRole="button"
              accessibilityLabel={k === 'del' ? 'Effacer le dernier chiffre' : k}
              style={({ pressed }) => [
                st.keySlot,
                k !== 'del' && st.key,
                pressed && { backgroundColor: k === 'del' ? 'transparent' : C.avatar, opacity: k === 'del' ? 0.5 : 1 },
              ]}
            >
              {k === 'del' ? <Icon name="backspace" size={28} /> : <Text style={st.keyText}>{k}</Text>}
            </Pressable>
          )
        )}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', paddingHorizontal: 20, paddingTop: 28 },
  dots: { flexDirection: 'row', gap: 20, marginTop: 28 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: '#8E8E93' },
  dotOn: { backgroundColor: C.primary, borderColor: C.primary },
  error: { marginTop: 14, minHeight: 20, fontSize: 15, lineHeight: 20, fontWeight: '600', color: C.red, textAlign: 'center' },
  pad: {
    marginTop: 14,
    width: 3 * 76 + 2 * 28,
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 28,
    rowGap: 16,
  },
  keySlot: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  key: { backgroundColor: C.card },
  keyText: { fontSize: 30, color: C.text },
});
