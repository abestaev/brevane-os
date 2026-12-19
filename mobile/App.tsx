import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Job, Technicien, VoiceResponse } from './src/api';
import { loadApiUrl, loadSavedTech, saveTech } from './src/config';
import { C, Loading } from './src/ui';
import TechScreen from './src/screens/TechScreen';
import TourneeScreen from './src/screens/TourneeScreen';
import JobScreen from './src/screens/JobScreen';
import ResultScreen from './src/screens/ResultScreen';

type Screen =
  | { name: 'boot' }
  | { name: 'techs' }
  | { name: 'tournee'; tech: Technicien }
  | { name: 'job'; tech: Technicien; job: Job }
  | { name: 'result'; tech: Technicien; job: Job; result: VoiceResponse };

export default function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'boot' });
  const [date, setDate] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      await loadApiUrl();
      const t = await loadSavedTech<Technicien>();
      setScreen(t && t.matricule ? { name: 'tournee', tech: t } : { name: 'techs' });
    })();
  }, []);

  const back = useCallback((): boolean => {
    switch (screen.name) {
      case 'tournee':
        saveTech(null);
        setDate(null);
        setScreen({ name: 'techs' });
        return true;
      case 'job':
        setScreen({ name: 'tournee', tech: screen.tech });
        return true;
      case 'result':
        setScreen({ name: 'job', tech: screen.tech, job: screen.job });
        return true;
      default:
        return false;
    }
  }, [screen]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', back);
    return () => sub.remove();
  }, [back]);

  let content: React.ReactNode;
  switch (screen.name) {
    case 'boot':
      content = <Loading label="Démarrage…" />;
      break;
    case 'techs':
      content = (
        <TechScreen
          onPick={(tech) => {
            saveTech(tech);
            setDate(null);
            setScreen({ name: 'tournee', tech });
          }}
        />
      );
      break;
    case 'tournee':
      content = (
        <TourneeScreen
          key={screen.tech.matricule}
          tech={screen.tech}
          initialDate={date}
          onDateChange={setDate}
          onBack={back}
          onOpen={(job) => setScreen({ name: 'job', tech: screen.tech, job })}
        />
      );
      break;
    case 'job':
      content = (
        <JobScreen
          tech={screen.tech}
          job={screen.job}
          onBack={back}
          onResult={(result) =>
            setScreen({ name: 'result', tech: screen.tech, job: screen.job, result })
          }
        />
      );
      break;
    case 'result':
      content = (
        <ResultScreen
          tech={screen.tech}
          job={screen.job}
          result={screen.result}
          onBack={back}
          onDone={() => setScreen({ name: 'tournee', tech: screen.tech })}
        />
      );
      break;
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={st.root} edges={['top', 'bottom']}>
        <StatusBar style="light" />
        <View style={st.inner}>{content}</View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.primary },
  inner: { flex: 1, backgroundColor: C.bg, width: '100%', maxWidth: 720, alignSelf: 'center' },
});
