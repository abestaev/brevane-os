import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Commercial, DevisReponse, Fiche } from './src/api';
import { loadApiUrl, loadSavedUser, saveUser } from './src/config';
import { C, Loading } from './src/ui';
import LoginScreen from './src/screens/LoginScreen';
import HomeScreen, { Onglet } from './src/screens/HomeScreen';
import ClientScreen from './src/screens/ClientScreen';
import PickClientScreen from './src/screens/PickClientScreen';
import ComposeScreen from './src/screens/ComposeScreen';
import ReviewScreen from './src/screens/ReviewScreen';

type Screen =
  | { name: 'boot' }
  | { name: 'login'; saved: Commercial | null }
  | { name: 'home'; user: Commercial }
  | { name: 'pick'; user: Commercial }
  | { name: 'client'; user: Commercial; ref: string }
  | { name: 'compose'; user: Commercial; fiche: Fiche }
  | { name: 'review'; user: Commercial; fiche: Fiche; reponse: DevisReponse };

export default function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'boot' });
  const [onglet, setOnglet] = useState<Onglet>('prospects');

  useEffect(() => {
    (async () => {
      await loadApiUrl();
      // Un commercial mémorisé doit quand même saisir son code à chaque ouverture.
      const u = await loadSavedUser<Commercial>();
      setScreen({ name: 'login', saved: u && u.matricule ? u : null });
    })();
  }, []);

  const back = useCallback((): boolean => {
    switch (screen.name) {
      case 'home':
        saveUser(null);
        setScreen({ name: 'login', saved: null });
        return true;
      case 'pick':
      case 'client':
        setScreen({ name: 'home', user: screen.user });
        return true;
      case 'compose':
        setScreen({ name: 'client', user: screen.user, ref: screen.fiche.client.client_ref });
        return true;
      case 'review':
        setScreen({ name: 'compose', user: screen.user, fiche: screen.fiche });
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
    case 'login':
      content = (
        <LoginScreen
          saved={screen.saved}
          onLogin={(user) => {
            saveUser(user);
            setOnglet('prospects');
            setScreen({ name: 'home', user });
          }}
        />
      );
      break;
    case 'home':
      content = (
        <HomeScreen
          user={screen.user}
          onglet={onglet}
          onOnglet={setOnglet}
          onLogout={back}
          onOpen={(ref) => setScreen({ name: 'client', user: screen.user, ref })}
          onNouveau={() => setScreen({ name: 'pick', user: screen.user })}
        />
      );
      break;
    case 'pick':
      content = (
        <PickClientScreen
          user={screen.user}
          onBack={back}
          onPick={(fiche) => setScreen({ name: 'compose', user: screen.user, fiche })}
        />
      );
      break;
    case 'client':
      content = (
        <ClientScreen
          key={screen.ref}
          clientRef={screen.ref}
          onBack={back}
          onDevis={(fiche) => setScreen({ name: 'compose', user: screen.user, fiche })}
        />
      );
      break;
    case 'compose':
      content = (
        <ComposeScreen
          fiche={screen.fiche}
          onBack={back}
          onResult={(reponse) => setScreen({ name: 'review', user: screen.user, fiche: screen.fiche, reponse })}
        />
      );
      break;
    case 'review':
      content = (
        <ReviewScreen
          user={screen.user}
          fiche={screen.fiche}
          reponse={screen.reponse}
          onBack={back}
          onDone={() => {
            setOnglet('devis');
            setScreen({ name: 'home', user: screen.user });
          }}
        />
      );
      break;
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={st.root} edges={['top', 'bottom']}>
        <StatusBar style="dark" />
        <View style={st.inner}>{content}</View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  inner: { flex: 1, backgroundColor: C.bg, width: '100%', maxWidth: 720, alignSelf: 'center' },
});
