import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { ClientAChoisir, Commercial, DevisReponse, Fiche, preparerDevis, Saisie } from '../api';
import { Btn, C, ErrorBox, Loading, RoundBtn, T } from '../ui';

type Phase = 'idle' | 'recording' | 'sending';

/**
 * Nouveau devis. L'écran s'ouvre sur la dictée (enregistrement lancé, pas de clavier).
 * Sans client connu, le commercial le cite à l'oral et le serveur le reconnaît.
 */
export default function ComposeScreen({
  user,
  fiche,
  autoStart,
  texteInitial,
  onBack,
  onResult,
  onChoisirClient,
}: {
  user: Commercial;
  fiche: Fiche | null;
  autoStart: boolean;
  texteInitial?: string;
  onBack: () => void;
  onResult: (r: DevisReponse) => void;
  onChoisirClient: (c: ClientAChoisir) => void;
}) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [phase, setPhase] = useState<Phase>('idle');
  const [text, setText] = useState(texteInitial || '');
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const lance = useRef(false);

  const stopTimer = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stopTimer, []);

  const send = async (saisie: Saisie) => {
    setError(null);
    setPhase('sending');
    try {
      const r = await preparerDevis(saisie, { client_ref: fiche?.client.client_ref, commercial: user.matricule });
      setPhase('idle');
      if ('client_a_choisir' in r) {
        setText(r.transcript);
        onChoisirClient(r);
      } else {
        onResult(r);
      }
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
      stopTimer();
      timer.current = setInterval(() => setSeconds((s) => s + 1), 1000);
      setPhase('recording');
    } catch {
      setError("Impossible de démarrer l'enregistrement. Écrivez plutôt votre demande.");
    }
  };

  // La dictée démarre toute seule à l'ouverture de l'écran.
  useEffect(() => {
    if (autoStart && !lance.current) {
      lance.current = true;
      start();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const ecrirePlutot = async () => {
    try {
      await arreter();
    } catch {}
    setPhase('idle');
  };

  if (phase === 'sending') {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Loading label="Préparation du devis…" />
      </View>
    );
  }

  const mm = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  // ---- Dictée en cours ----
  if (phase === 'recording') {
    return (
      <View style={st.recRoot}>
        <View style={{ alignItems: 'center' }}>
          <Text style={T.caption}>{fiche ? fiche.client.nom : 'Nouveau devis'}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 28 }}>
            <View style={st.recDot} />
            <Text style={[T.caption, { color: C.red }]}>Je vous écoute</Text>
          </View>
          <Text style={st.timer} accessibilityLabel={`${seconds} secondes`}>
            {mm}
          </Text>
        </View>

        <View style={st.guide}>
          <Text style={T.caption}>Dites simplement</Text>
          {fiche ? null : <Text style={st.guideLigne}>1. Le client, avec sa ville</Text>}
          <Text style={st.guideLigne}>{fiche ? '1' : '2'}. Ce que vous proposez</Text>
          <Text style={st.guideLigne}>{fiche ? '2' : '3'}. La remise, s'il y en a une</Text>
          <Text style={[T.sub, { marginTop: 10, fontStyle: 'italic' }]}>
            {fiche
              ? '« Contrat Confort pour tout le parc, avec 5 % de remise. »'
              : '« Pour Pausa Café Paris 18e, contrat Confort avec 5 % de remise. »'}
          </Text>
        </View>

        <View style={{ alignSelf: 'stretch', gap: 4 }}>
          <Btn label="Terminer" onPress={terminer} style={{ backgroundColor: C.rec }} />
          <Btn label="Écrire plutôt" variant="plain" onPress={ecrirePlutot} />
        </View>
      </View>
    );
  }

  // ---- Saisie au clavier (sur demande, ou si le micro est refusé) ----
  const nb = fiche?.equipements.length ?? 0;
  const vieux = fiche?.equipements[0];
  const amorces = fiche
    ? ([
        fiche.contrat?.statut === 'actif' ? null : `Contrat Confort pour ${nb > 1 ? `ses ${nb} équipements` : 'son équipement'}`,
        vieux
          ? `Remplacement de ${/^[aeiouh]/i.test(vieux.type) ? "l'" : 'la '}${vieux.type.toLowerCase()}${vieux.annee ? ` de ${vieux.annee}` : ''}`
          : null,
        'Ajout de matériel',
      ].filter(Boolean) as string[])
    : [];

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
        <View style={{ alignSelf: 'flex-start' }}>
          <RoundBtn onPress={onBack} label="Retour" />
        </View>
        <Text style={[T.caption, { marginTop: 22 }]}>{fiche ? fiche.client.nom : 'Client à préciser dans votre demande'}</Text>
        <Text style={[T.largeTitle, { marginTop: 2 }]} accessibilityRole="header">
          Nouveau devis
        </Text>

        {error ? <ErrorBox message={error} /> : null}

        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          style={[st.input, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null]}
          accessibilityLabel="Votre demande de devis"
          placeholder={
            fiche
              ? 'Que voulez-vous proposer ? Ex. : contrat Confort pour tout le parc, avec 5 % de remise.'
              : 'Ex. : pour Pausa Café Paris 18e, contrat Confort avec 5 % de remise.'
          }
          placeholderTextColor={C.sub}
        />
        {amorces.length > 0 ? (
          <>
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
        ) : null}
      </ScrollView>

      <View style={st.bottom}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <RoundBtn icon="mic" label="Dicter la demande" onPress={start} size={56} dark />
          <Btn
            label="Préparer le devis"
            variant="soft"
            disabled={text.trim().length < 3}
            onPress={() => send({ kind: 'text', text: text.trim() })}
            style={{ flex: 1 }}
          />
        </View>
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
  recRoot: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 36, paddingBottom: 16 },
  recDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: C.rec },
  timer: { fontSize: 88, lineHeight: 96, fontWeight: '300', letterSpacing: -3, color: C.text, fontVariant: ['tabular-nums'], marginTop: 4 },
  guide: { alignSelf: 'stretch', backgroundColor: C.fill, borderRadius: 20, padding: 18 },
  guideLigne: { fontSize: 17, lineHeight: 26, fontWeight: '600', color: C.text, marginTop: 4 },
  bottom: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16 },
});
