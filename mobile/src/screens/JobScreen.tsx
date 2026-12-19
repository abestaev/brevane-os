import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { Job, sendVoice, Technicien, VoiceInput, VoiceResponse } from '../api';
import { Btn, C, ErrorBox, Header, Loading, T } from '../ui';
import { equipementTexte, JobBadges, openMaps } from './TourneeScreen';

type Phase = 'idle' | 'recording' | 'sending' | 'text';

export default function JobScreen({
  tech,
  job,
  onBack,
  onResult,
}: {
  tech: Technicien;
  job: Job;
  onBack: () => void;
  onResult: (r: VoiceResponse) => void;
}) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [text, setText] = useState('');
  const lastInput = useRef<VoiceInput | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
    },
    []
  );

  const send = async (input: VoiceInput) => {
    lastInput.current = input;
    setError(null);
    setPhase('sending');
    try {
      const r = await sendVoice(input, job.planif_id, tech.matricule);
      setPhase('idle');
      onResult(r);
    } catch (e: any) {
      setError(e?.message || 'Erreur inconnue.');
      setPhase(input.kind === 'text' ? 'text' : 'idle');
    }
  };

  const start = async () => {
    setError(null);
    lastInput.current = null;
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setError("Le micro n'est pas autorisé. Autorisez-le dans les réglages, ou écrivez plutôt.");
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setSeconds(0);
      timer.current = setInterval(() => setSeconds((s) => s + 1), 1000);
      setPhase('recording');
    } catch (e: any) {
      setError("Impossible de démarrer l'enregistrement. Essayez « Écrire plutôt ».");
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
    } catch (e: any) {
      setPhase('idle');
      setError("Problème pendant l'enregistrement. Recommencez.");
    }
  };

  const mm = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <View style={{ flex: 1 }}>
      <Header
        title={job.client_nom}
        subtitle={`${job.creneau} · ${job.type_label}`}
        onBack={phase === 'recording' || phase === 'sending' ? undefined : onBack}
        backLabel="← Ma tournée"
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={st.card}>
          <Text style={T.sub}>
            {job.adresse}
            {job.ville ? `, ${job.ville}` : ''}
          </Text>
          <Text style={[T.body, { marginTop: 6, fontWeight: '700' }]}>{equipementTexte(job)}</Text>
          {job.equipement?.modele ? (
            <Text style={T.sub}>Modèle : {job.equipement.modele}</Text>
          ) : null}
          <JobBadges job={job} />
          {job.notes_dispatch ? (
            <View style={st.notes}>
              <Text style={st.notesTitle}>Message du bureau</Text>
              <Text style={T.body}>{job.notes_dispatch}</Text>
            </View>
          ) : null}
          {typeof job.lat === 'number' && typeof job.lon === 'number' && phase === 'idle' ? (
            <Btn
              label="Y aller"
              variant="secondary"
              small
              onPress={() => openMaps([{ lat: job.lat as number, lon: job.lon as number }])}
              style={{ marginTop: 12 }}
            />
          ) : null}
        </View>

        {error ? (
          <ErrorBox
            message={error}
            onRetry={lastInput.current ? () => send(lastInput.current as VoiceInput) : undefined}
          />
        ) : null}

        {phase === 'sending' ? (
          <Loading
            label={
              lastInput.current?.kind === 'text'
                ? 'Préparation de la facture en cours…'
                : 'Transcription en cours…'
            }
          />
        ) : null}

        {phase === 'idle' || phase === 'recording' ? (
          <View style={{ alignItems: 'center', marginTop: 10 }}>
            <Text style={[T.body, { textAlign: 'center', marginBottom: 16 }]}>
              {phase === 'recording'
                ? 'Je vous écoute… Dites ce que vous avez fait, les pièces et le temps passé.'
                : "À la fin de l'intervention, racontez ce que vous avez fait."}
            </Text>
            <Pressable
              onPress={phase === 'recording' ? stop : start}
              accessibilityRole="button"
              style={({ pressed }) => [
                st.mic,
                { backgroundColor: phase === 'recording' ? C.red : C.primary },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text style={st.micIcon}>{phase === 'recording' ? '■' : '🎤'}</Text>
              <Text style={st.micText}>
                {phase === 'recording' ? `Terminer\n${mm}` : 'Appuyer\npour parler'}
              </Text>
            </Pressable>
            {phase === 'idle' ? (
              <Btn
                label="✏️ Écrire plutôt"
                variant="secondary"
                onPress={() => {
                  setError(null);
                  setPhase('text');
                }}
                style={{ marginTop: 24, alignSelf: 'stretch' }}
              />
            ) : null}
          </View>
        ) : null}

        {phase === 'text' ? (
          <View>
            <Text style={[T.body, { marginBottom: 8 }]}>
              Écrivez ce que vous avez fait (pièces, temps passé, résultat) :
            </Text>
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              autoFocus={Platform.OS !== 'web'}
              style={st.input}
              placeholder="Ex. : remplacé le ventilateur, 1 h 30 sur place, tout refroidit."
              placeholderTextColor="#6B7785"
            />
            <Btn
              label="Envoyer"
              disabled={text.trim().length < 3}
              onPress={() => send({ kind: 'text', text: text.trim() })}
            />
            <Btn
              label="🎤 Parler plutôt"
              variant="secondary"
              onPress={() => {
                setError(null);
                setPhase('idle');
              }}
              style={{ marginTop: 12 }}
            />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  card: {
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 2,
    borderColor: C.border,
  },
  notes: {
    marginTop: 12,
    padding: 12,
    backgroundColor: C.orangeBg,
    borderRadius: 10,
    borderLeftWidth: 6,
    borderLeftColor: C.orange,
  },
  notesTitle: { fontSize: 16, fontWeight: '800', color: C.orange, marginBottom: 4 },
  mic: {
    width: 220,
    height: 220,
    borderRadius: 110,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
  micIcon: { fontSize: 56, color: '#FFFFFF' },
  micText: { fontSize: 22, fontWeight: '900', color: '#FFFFFF', textAlign: 'center', marginTop: 6 },
  input: {
    minHeight: 160,
    borderWidth: 2,
    borderColor: C.border,
    borderRadius: 12,
    backgroundColor: C.card,
    fontSize: 19,
    padding: 12,
    marginBottom: 14,
    textAlignVertical: 'top',
    color: C.text,
  },
});
