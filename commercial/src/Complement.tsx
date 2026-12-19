import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { Saisie } from './api';
import { Btn, C, Icon, T } from './ui';

type Phase = 'idle' | 'recording' | 'text' | 'busy';

/**
 * Compléter un devis déjà chiffré : à la voix (l'enregistrement part tout de suite) ou au clavier.
 * `onSaisie` envoie la demande au serveur ; s'il rejette, le message est affiché ici.
 */
export default function Complement({
  onSaisie,
  suggestions,
  exemple,
}: {
  onSaisie: (s: Saisie) => Promise<void>;
  suggestions: string[];
  exemple: string;
}) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [phase, setPhase] = useState<Phase>('idle');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTimer = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stopTimer, []);

  const envoyer = async (s: Saisie, retour: Phase) => {
    setError(null);
    setPhase('busy');
    try {
      await onSaisie(s);
      setText('');
      setPhase('idle');
    } catch (e: any) {
      setError(e?.message || 'Erreur inconnue.');
      setPhase(retour);
    }
  };

  const dicter = async () => {
    setError(null);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setError("Le micro n'est pas autorisé. Écrivez plutôt votre complément.");
        setPhase('text');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setSeconds(0);
      stopTimer();
      timer.current = setInterval(() => setSeconds((x) => x + 1), 1000);
      setPhase('recording');
    } catch {
      setError("Impossible de démarrer l'enregistrement. Écrivez plutôt votre complément.");
      setPhase('text');
    }
  };

  const arreter = async (): Promise<string | null> => {
    stopTimer();
    await recorder.stop();
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    } catch {}
    return recorder.uri;
  };

  const terminer = async () => {
    try {
      const uri = await arreter();
      if (!uri) {
        setError("L'enregistrement est vide. Recommencez.");
        setPhase('idle');
        return;
      }
      await envoyer({ kind: 'audio', uri }, 'idle');
    } catch {
      setError("Problème pendant l'enregistrement. Recommencez.");
      setPhase('idle');
    }
  };

  const annuler = async () => {
    if (phase === 'recording') {
      try {
        await arreter();
      } catch {}
    }
    setError(null);
    setPhase('idle');
  };

  const mm = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <View style={st.root}>
      {error ? (
        <Text style={st.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      {phase === 'idle' ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Btn label="Compléter à la voix" icon="mic" onPress={dicter} style={{ flex: 1, minHeight: 52, paddingHorizontal: 12 }} />
          <Pressable
            onPress={() => {
              setError(null);
              setPhase('text');
            }}
            accessibilityRole="button"
            accessibilityLabel="Ajouter un élément en l'écrivant"
            style={({ pressed }) => [st.plus, pressed && { backgroundColor: C.fill2 }]}
          >
            <Icon name="plus" size={22} />
          </Pressable>
        </View>
      ) : null}

      {phase === 'recording' ? (
        <View style={st.rec}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={st.recDot} />
            <Text style={[T.caption, { color: C.red }]}>Je vous écoute</Text>
            <Text style={st.timer} accessibilityLabel={`${seconds} secondes`}>
              {mm}
            </Text>
          </View>
          <Text style={[T.sub, { marginTop: 6, fontStyle: 'italic' }]}>{exemple}</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            <Btn label="Terminer" onPress={terminer} style={{ flex: 1, minHeight: 50, backgroundColor: C.rec }} />
            <Btn label="Annuler" variant="soft" onPress={annuler} style={{ minHeight: 50, backgroundColor: '#FFFFFF' }} />
          </View>
        </View>
      ) : null}

      {phase === 'text' ? (
        <View>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            style={[st.input, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null]}
            accessibilityLabel="Élément à ajouter"
            placeholder={`Ex. : ${exemple.replace(/[«»]/g, '').trim()}`}
            placeholderTextColor={C.sub}
          />
          <View style={st.chips}>
            {suggestions.map((s) => (
              <Pressable
                key={s}
                onPress={() => setText(s)}
                accessibilityRole="button"
                style={({ pressed }) => [st.chip, pressed && { backgroundColor: C.fill2 }]}
              >
                <Text style={st.chipText}>{s}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <Btn
              label="Ajouter"
              disabled={text.trim().length < 3}
              onPress={() => envoyer({ kind: 'text', text: text.trim() }, 'text')}
              style={{ flex: 1, minHeight: 50 }}
            />
            <Btn label="Annuler" variant="soft" onPress={annuler} style={{ minHeight: 50 }} />
          </View>
        </View>
      ) : null}

      {phase === 'busy' ? (
        <View style={st.busy}>
          <ActivityIndicator color={C.text} />
          <Text style={T.sub}>Ajout en cours…</Text>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  root: { marginTop: 16 },
  error: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: C.red, marginBottom: 10 },
  plus: { width: 52, height: 52, borderRadius: 26, backgroundColor: C.fill, alignItems: 'center', justifyContent: 'center' },
  rec: { borderRadius: 18, backgroundColor: C.fill, padding: 16 },
  recDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: C.rec },
  timer: { marginLeft: 'auto', fontSize: 20, fontWeight: '600', color: C.text, fontVariant: ['tabular-nums'] },
  input: { minHeight: 88, borderRadius: 16, backgroundColor: C.fill, padding: 14, fontSize: 17, lineHeight: 23, color: C.text, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { minHeight: 40, borderRadius: 12, backgroundColor: C.fill, paddingHorizontal: 12, justifyContent: 'center' },
  chipText: { fontSize: 15, color: C.text },
  busy: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
});
