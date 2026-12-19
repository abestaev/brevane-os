import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { Job, sendVoice, Technicien, VoiceInput, VoiceResponse } from '../api';
import { Btn, C, Card, Chip, CircleBtn, ErrorBox, Icon, Loading, Row, T } from '../ui';
import { hasCoords, openMaps } from './TourneeScreen';

type Phase = 'idle' | 'recording' | 'sending' | 'text';

const BARS = [0.35, 0.6, 0.45, 0.85, 0.55, 1, 0.7, 0.9, 0.5, 0.75, 0.4, 0.6, 0.3];

/** Barres animées pendant l'enregistrement (décor : ne mesure pas le niveau sonore). */
function Wave() {
  const anims = useRef(BARS.map(() => new Animated.Value(0.4))).current;
  useEffect(() => {
    let loops: Animated.CompositeAnimation[] = [];
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (!alive || reduce) return;
        loops = anims.map((v, i) =>
          Animated.loop(
            Animated.sequence([
              Animated.timing(v, {
                toValue: 1,
                duration: 380 + (i % 4) * 90,
                easing: Easing.inOut(Easing.quad),
                useNativeDriver: true,
              }),
              Animated.timing(v, {
                toValue: 0.4,
                duration: 380 + (i % 3) * 110,
                easing: Easing.inOut(Easing.quad),
                useNativeDriver: true,
              }),
            ])
          )
        );
        loops.forEach((l) => l.start());
      });
    return () => {
      alive = false;
      loops.forEach((l) => l.stop());
    };
  }, [anims]);
  return (
    <View style={st.wave} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {BARS.map((h, i) => (
        <Animated.View
          key={i}
          style={[st.bar, { height: 64 * h, transform: [{ scaleY: anims[i] }] }]}
        />
      ))}
    </View>
  );
}

function Mentions({ left }: { left?: boolean }) {
  return (
    <View style={{ alignItems: left ? 'flex-start' : 'center', gap: 10 }}>
      <Text style={[T.caption, { fontWeight: '500' }, left ? { marginLeft: 16 } : null]}>À mentionner</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {['Travaux', 'Pièces', 'Temps passé'].map((m) => (
          <View key={m} style={st.mention}>
            <Text style={st.mentionText}>{m}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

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

  // ---- Dictée en cours : écran dédié, presque vide ----
  if (phase === 'recording') {
    return (
      <View style={st.recRoot}>
        <View style={{ alignItems: 'center' }}>
          <Text style={[T.headline, { textAlign: 'center' }]}>{job.client_nom}</Text>
          <Text style={[T.sub, { marginTop: 2 }]}>Compte rendu vocal</Text>
        </View>

        <View style={{ alignItems: 'center', gap: 28 }}>
          <View style={{ alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <View style={st.recDot} />
              <Text style={[T.caption, { color: C.red }]}>Enregistrement</Text>
            </View>
            <Text style={st.timer} accessibilityLabel={`${seconds} secondes`}>
              {mm}
            </Text>
            <Text style={[T.sub, { fontSize: 17, lineHeight: 22 }]}>Je vous écoute</Text>
          </View>
          <Wave />
          <Mentions />
        </View>

        <View style={{ alignItems: 'center', gap: 10 }}>
          <Pressable
            onPress={stop}
            accessibilityRole="button"
            accessibilityLabel="Terminer l'enregistrement"
            style={({ pressed }) => [st.stop, pressed && { transform: [{ scale: 0.95 }] }]}
          >
            <View style={st.stopSquare} />
          </Pressable>
          <Text style={[T.sub, { fontWeight: '600', color: C.text }]}>Terminer</Text>
        </View>
      </View>
    );
  }

  if (phase === 'sending') {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Loading
          label={
            lastInput.current?.kind === 'text'
              ? 'Préparation de la facture en cours…'
              : 'Transcription en cours…'
          }
        />
      </View>
    );
  }

  // ---- Saisie au clavier ----
  if (phase === 'text') {
    return (
      <View style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
          <View style={{ alignSelf: 'flex-start' }}>
            <CircleBtn
              label="Retour à l'intervention"
              onPress={() => {
                setError(null);
                setPhase('idle');
              }}
            />
          </View>
          <Text style={[T.caption, { color: C.primary, marginTop: 16 }]}>{job.client_nom}</Text>
          <Text style={[T.largeTitle, { marginTop: 4, marginBottom: 20 }]} accessibilityRole="header">
            Compte rendu
          </Text>
          {error ? (
            <ErrorBox
              message={error}
              onRetry={lastInput.current ? () => send(lastInput.current as VoiceInput) : undefined}
            />
          ) : null}
          <Card style={{ borderRadius: 20, padding: 16 }}>
            <Text style={T.caption}>Ce que vous avez fait</Text>
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              autoFocus={Platform.OS !== 'web'}
              style={[st.input, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null]}
              accessibilityLabel="Ce que vous avez fait"
              placeholder="Ex. : remplacé le ventilateur, 1 h 30 sur place, tout refroidit."
              placeholderTextColor="#8E8E93"
            />
          </Card>
          <View style={{ marginTop: 16 }}>
            <Mentions left />
          </View>
        </ScrollView>
        <View style={st.bottom}>
          <Btn
            label="Envoyer"
            disabled={text.trim().length < 3}
            onPress={() => send({ kind: 'text', text: text.trim() })}
          />
          <Btn
            label="Dicter plutôt"
            variant="plain"
            onPress={() => {
              setError(null);
              setPhase('idle');
            }}
          />
        </View>
      </View>
    );
  }

  // ---- Fiche intervention ----
  const eq = job.equipement;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={st.content}>
        <View style={{ alignSelf: 'flex-start' }}>
          <CircleBtn label="Retour à la tournée" onPress={onBack} />
        </View>

        <View style={st.metaRow}>
          <Text style={[T.caption, { color: C.primary }]}>
            {job.creneau} · {job.type_label}
          </Text>
          {job.priorite === 'P1' ? <Chip label="Urgent" tone="red" /> : null}
        </View>
        <Text style={st.title} accessibilityRole="header">
          {job.client_nom}
        </Text>
        <Text style={[T.sub, { marginTop: 6 }]}>
          {job.adresse}
          {job.ville ? `, ${job.ville}` : ''}
        </Text>

        {error ? (
          <View style={{ marginTop: 20 }}>
            <ErrorBox
              message={error}
              onRetry={lastInput.current ? () => send(lastInput.current as VoiceInput) : undefined}
            />
          </View>
        ) : null}

        {hasCoords(job) ? (
          <Pressable
            onPress={() => openMaps([{ lat: job.lat as number, lon: job.lon as number }])}
            accessibilityRole="button"
            style={({ pressed }) => [st.tile, pressed && { opacity: 0.6 }]}
          >
            <Icon name="nav" size={18} color={C.primary} />
            <Text style={st.tileText}>Itinéraire</Text>
          </Pressable>
        ) : null}

        <Card style={{ borderRadius: 20, paddingLeft: 16, marginTop: 20 }}>
          <Row first label="Équipement" value={eq ? eq.type : 'Non renseigné'} />
          {eq?.marque ? <Row label="Marque" value={eq.marque} /> : null}
          {eq?.modele ? <Row label="Modèle" value={eq.modele} /> : null}
          <Row
            label="Contrat"
            value={job.contrat ? job.contrat.formule : 'Hors contrat'}
            valueColor={job.contrat ? C.green : undefined}
          />
          <Row
            label="Statut"
            value={
              job.statut === 'en_cours'
                ? 'En cours'
                : job.statut === 'en_attente_piece'
                ? `Attente pièce${job.piece_attendue ? ' : ' + job.piece_attendue : ''}`
                : job.statut_label || 'Prévue'
            }
          />
        </Card>

        {job.notes_dispatch ? (
          <Card style={{ borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16, marginTop: 12 }}>
            <Text style={T.caption}>Message du bureau</Text>
            <Text style={[T.body, { marginTop: 4 }]}>{job.notes_dispatch}</Text>
          </Card>
        ) : null}
      </ScrollView>

      <View style={st.bottom}>
        <Btn label="Dicter le compte rendu" icon="mic" onPress={start} />
        <Btn
          label="Écrire plutôt"
          variant="plain"
          onPress={() => {
            setError(null);
            setPhase('text');
          }}
        />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 28, paddingBottom: 24 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16, minHeight: 26 },
  title: { marginTop: 6, fontSize: 30, lineHeight: 34, fontWeight: '700', letterSpacing: -0.6, color: C.text },
  tile: {
    marginTop: 20,
    height: 56,
    borderRadius: 18,
    backgroundColor: C.card,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  tileText: { fontSize: 16, fontWeight: '600', color: C.primary },
  bottom: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, gap: 4 },
  input: {
    minHeight: 190,
    marginTop: 6,
    padding: 0,
    fontSize: 17,
    lineHeight: 24,
    color: C.text,
    textAlignVertical: 'top',
  },
  recRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 40,
    paddingBottom: 32,
  },
  recDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.rec },
  timer: {
    fontSize: 84,
    lineHeight: 92,
    fontWeight: '300',
    letterSpacing: -2.5,
    color: C.text,
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  wave: { height: 64, flexDirection: 'row', alignItems: 'center', gap: 5 },
  bar: { width: 3, borderRadius: 2, backgroundColor: C.primary },
  mention: { backgroundColor: C.card, borderRadius: 17, paddingHorizontal: 14, paddingVertical: 7 },
  mentionText: { fontSize: 15, lineHeight: 20, fontWeight: '500', color: C.text },
  stop: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: C.card,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  stopSquare: { width: 30, height: 30, borderRadius: 8, backgroundColor: C.rec },
});
