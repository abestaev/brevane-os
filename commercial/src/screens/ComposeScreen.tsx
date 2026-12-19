import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { DevisReponse, Fiche, preparerDevis, Saisie } from '../api';
import { Btn, C, ErrorBox, Loading, RoundBtn, T } from '../ui';

type Phase = 'idle' | 'recording' | 'sending';

export default function ComposeScreen({
  fiche,
  onBack,
  onResult,
}: {
  fiche: Fiche;
  onBack: () => void;
  onResult: (r: DevisReponse) => void;
}) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [phase, setPhase] = useState<Phase>('idle');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
    },
    []
  );

  // Amorces construites sur la fiche du client : un contrat s'il n'en a pas, un remplacement de son plus vieil appareil.
  const nb = fiche.equipements.length;
  const vieux = fiche.equipements[0];
  const amorces = [
    fiche.contrat?.statut === 'actif'
      ? null
      : `Contrat Confort pour ${nb > 1 ? `ses ${nb} équipements` : 'son équipement'}`,
    vieux ? `Remplacement de ${/^[aeiouh]/i.test(vieux.type) ? "l'" : 'la '}${vieux.type.toLowerCase()}${vieux.annee ? ` de ${vieux.annee}` : ''}` : null,
    'Ajout de matériel',
  ].filter(Boolean) as string[];

  const send = async (saisie: Saisie) => {
    setError(null);
    setPhase('sending');
    try {
      const r = await preparerDevis(saisie, fiche.client.client_ref);
      setPhase('idle');
      onResult(r);
    } catch (e: any) {
      setError(e?.message || 'Erreur inconnue.');
      setPhase('idle');
    }
  };

  const start = async () => {
    setError(null);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setError("Le micro n'est pas autorisé. Autorisez-le dans les réglages, ou écrivez votre demande.");
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setSeconds(0);
      timer.current = setInterval(() => setSeconds((s) => s + 1), 1000);
      setPhase('recording');
    } catch {
      setError("Impossible de démarrer l'enregistrement. Écrivez plutôt votre demande.");
    }
  };

  const stop = async () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    try {
      await recorder.stop();
      try {
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      } catch {}
      const uri = recorder.uri;
      if (!uri) {
        setPhase('idle');
        setError("L'enregistrement est vide. Recommencez.");
        return;
      }
      await send({ kind: 'audio', uri });
    } catch {
      setPhase('idle');
      setError("Problème pendant l'enregistrement. Recommencez.");
    }
  };

  if (phase === 'sending') {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Loading label="Préparation du devis…" />
      </View>
    );
  }

  const mm = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
        <View style={{ alignSelf: 'flex-start' }}>
          <RoundBtn onPress={onBack} label="Retour au client" disabled={phase === 'recording'} />
        </View>
        <Text style={[T.caption, { marginTop: 22 }]}>{fiche.client.nom}</Text>
        <Text style={[T.largeTitle, { marginTop: 2 }]} accessibilityRole="header">
          Nouveau devis
        </Text>

        {error ? <ErrorBox message={error} /> : null}

        {phase === 'recording' ? (
          <View style={st.rec}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={st.recDot} />
              <Text style={[T.caption, { color: C.red }]}>Enregistrement</Text>
            </View>
            <Text style={st.timer} accessibilityLabel={`${seconds} secondes`}>
              {mm}
            </Text>
            <Text style={T.sub}>Dites ce que vous voulez proposer au client.</Text>
          </View>
        ) : (
          <>
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              style={[st.input, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null]}
              accessibilityLabel="Ce que vous voulez proposer au client"
              placeholder="Que voulez-vous proposer ? Ex. : contrat Confort pour tout le parc, avec 5 % de remise."
              placeholderTextColor={C.sub}
            />
            <Text style={[T.caption, { marginTop: 20, marginBottom: 8 }]}>Pour aller vite</Text>
            <View style={{ gap: 8 }}>
              {amorces.map((a) => (
                <Pressable
                  key={a}
                  onPress={() => setText(a)}
                  accessibilityRole="button"
                  style={({ pressed }) => [st.amorce, pressed && { backgroundColor: C.fill2 }]}
                >
                  <Text style={T.body}>{a}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </ScrollView>

      <View style={st.bottom}>
        {phase === 'recording' ? (
          <Btn label="Terminer et préparer le devis" onPress={stop} style={{ backgroundColor: C.rec }} />
        ) : (
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <RoundBtn icon="mic" label="Dicter la demande" onPress={start} size={56} />
            <Btn
              label="Préparer le devis"
              disabled={text.trim().length < 3}
              onPress={() => send({ kind: 'text', text: text.trim() })}
              style={{ flex: 1 }}
            />
          </View>
        )}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 24 },
  input: {
    marginTop: 20,
    minHeight: 150,
    borderRadius: 18,
    backgroundColor: C.fill,
    padding: 16,
    fontSize: 18,
    lineHeight: 25,
    color: C.text,
    textAlignVertical: 'top',
  },
  amorce: { minHeight: 48, borderRadius: 14, backgroundColor: C.fill, paddingHorizontal: 16, paddingVertical: 12, justifyContent: 'center' },
  rec: { marginTop: 48, alignItems: 'center' },
  recDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: C.rec },
  timer: { fontSize: 88, lineHeight: 96, fontWeight: '300', letterSpacing: -3, color: C.text, fontVariant: ['tabular-nums'], marginVertical: 6 },
  bottom: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16 },
});
