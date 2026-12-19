import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ClientAChoisir, Commercial, DevisReponse, Fiche, preparerDevis } from './src/api';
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
  | { name: 'client'; user: Commercial; ref: string }
  // fiche = client connu (devis lancé depuis sa fiche) ; null = client à reconnaître dans la dictée.
  | { name: 'compose'; user: Commercial; fiche: Fiche | null; autoStart: boolean; texte?: string }
  | { name: 'pick'; user: Commercial; fiche: Fiche | null; choix: ClientAChoisir }
  | { name: 'review'; user: Commercial; fiche: Fiche | null; reponse: DevisReponse };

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
      case 'client':
        setScreen({ name: 'home', user: screen.user });
        return true;
      case 'compose':
        setScreen(
          screen.fiche
            ? { name: 'client', user: screen.user, ref: screen.fiche.client.client_ref }
            : { name: 'home', user: screen.user }
        );
        return true;
      case 'pick':
        setScreen({ name: 'compose', user: screen.user, fiche: screen.fiche, autoStart: false, texte: screen.choix.transcript });
        return true;
      case 'review':
        // Retour sur la demande, au clavier, pour la corriger sans tout redicter.
        setScreen({ name: 'compose', user: screen.user, fiche: screen.fiche, autoStart: false, texte: screen.reponse.transcript });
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
          onNouveau={() => setScreen({ name: 'compose', user: screen.user, fiche: null, autoStart: true })}
        />
      );
      break;
    case 'pick':
      content = (
        <PickClientScreen
          user={screen.user}
          cite={screen.choix.client_cite}
          suggestions={screen.choix.candidats}
          onBack={back}
          onPick={async (client_ref) => {
            // Même demande, client imposé : pas besoin de redicter.
            const r = await preparerDevis(
              { kind: 'text', text: screen.choix.transcript },
              { client_ref, commercial: screen.user.matricule }
            );
            if ('client_a_choisir' in r) throw new Error('Client introuvable.');
            setScreen({ name: 'review', user: screen.user, fiche: screen.fiche, reponse: r });
          }}
        />
      );
      break;
    case 'client':
      content = (
        <ClientScreen
          key={screen.ref}
          clientRef={screen.ref}
          onBack={back}
          onDevis={(fiche) => setScreen({ name: 'compose', user: screen.user, fiche, autoStart: true })}
        />
      );
      break;
    case 'compose':
      content = (
        <ComposeScreen
          key={`${screen.fiche?.client.client_ref ?? 'libre'}-${screen.autoStart}-${screen.texte ?? ''}`}
          user={screen.user}
          fiche={screen.fiche}
          autoStart={screen.autoStart}
          texteInitial={screen.texte}
          onBack={back}
          onResult={(reponse) => setScreen({ name: 'review', user: screen.user, fiche: screen.fiche, reponse })}
          onChoisirClient={(choix) => setScreen({ name: 'pick', user: screen.user, fiche: screen.fiche, choix })}
        />
      );
      break;
    case 'review':
      content = (
        <ReviewScreen
          user={screen.user}
          reponse={screen.reponse}
          onBack={back}
          onChangerClient={() =>
            setScreen({
              name: 'pick',
              user: screen.user,
              fiche: null,
              choix: { transcript: screen.reponse.transcript, client_a_choisir: true, client_cite: null, candidats: [] },
            })
          }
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
