import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Commercial, getCommerciaux, initiales } from '../api';
import { DEFAULT_API_URL, getApiUrl, loadPin, savePin, setApiUrl } from '../config';
import { Avatar, Btn, C, ErrorBox, Icon, Loading, RoundBtn, sep, T } from '../ui';

const LEN = 4;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
type Mode = 'loading' | 'enter' | 'create' | 'confirm';

/** Code à 4 chiffres propre à chaque commercial sur cet appareil : créé au premier passage, demandé ensuite. */
function Pin({ user, onBack, onSuccess }: { user: Commercial; onBack: () => void; onSuccess: () => void }) {
  const [mode, setMode] = useState<Mode>('loading');
  const [stored, setStored] = useState<string | null>(null);
  const [first, setFirst] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadPin(user.matricule).then((p) => {
      if (!alive) return;
      setStored(p);
      setMode(p ? 'enter' : 'create');
    });
    return () => {
      alive = false;
    };
  }, [user.matricule]);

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
        await savePin(user.matricule, code);
        onSuccess();
      } catch {
        setError("Impossible d'enregistrer le code sur cet appareil.");
        setPin('');
      }
    }
  };

  const press = (k: string) => {
    if (k === 'del') return setPin((p) => p.slice(0, -1));
    if (pin.length >= LEN) return;
    setError(null);
    const next = pin + k;
    setPin(next);
    if (next.length === LEN) complete(next);
  };

  if (mode === 'loading') return <Loading label="Chargement…" />;
  const hint =
    mode === 'enter' ? 'Votre code à 4 chiffres' : mode === 'create' ? 'Choisissez un code à 4 chiffres' : 'Saisissez-le une seconde fois';

  return (
    <View style={st.pinRoot}>
      <View style={{ alignSelf: 'flex-start' }}>
        <RoundBtn onPress={onBack} label="Changer de commercial" />
      </View>
      <Text style={[T.largeTitle, { marginTop: 28, alignSelf: 'flex-start' }]} accessibilityRole="header">
        Bonjour{'\n'}
        {user.prenom}.
      </Text>
      <Text style={[T.sub, { marginTop: 8, alignSelf: 'flex-start' }]}>{hint}</Text>

      <View
        style={st.dots}
        accessible
        accessibilityLabel={`${pin.length} chiffre${pin.length > 1 ? 's' : ''} saisi${pin.length > 1 ? 's' : ''} sur ${LEN}`}
      >
        {Array.from({ length: LEN }).map((_, i) => (
          <View key={i} style={[st.dot, i < pin.length && st.dotOn]} />
        ))}
      </View>
      <Text style={st.pinError} accessibilityLiveRegion="polite">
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
              style={({ pressed }) => [st.keySlot, k !== 'del' && st.key, pressed && { backgroundColor: k === 'del' ? 'transparent' : C.fill2, opacity: k === 'del' ? 0.5 : 1 }]}
            >
              {k === 'del' ? <Icon name="backspace" size={28} /> : <Text style={st.keyText}>{k}</Text>}
            </Pressable>
          )
        )}
      </View>
    </View>
  );
}

export default function LoginScreen({ saved, onLogin }: { saved: Commercial | null; onLogin: (c: Commercial) => void }) {
  const [list, setList] = useState<Commercial[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Commercial | null>(saved);
  const [settings, setSettings] = useState(false);
  const [url, setUrl] = useState(getApiUrl());

  const load = useCallback(async () => {
    setError(null);
    setList(null);
    try {
      setList(await getCommerciaux());
    } catch (e: any) {
      setError(e?.message || 'Erreur inconnue.');
    }
  }, []);

  useEffect(() => {
    if (!picked) load();
  }, [picked, load]);

  if (picked) {
    return <Pin key={picked.matricule} user={picked} onBack={() => setPicked(null)} onSuccess={() => onLogin(picked)} />;
  }

  const saveUrl = async (v: string | null) => {
    await setApiUrl(v);
    setUrl(getApiUrl());
    setSettings(false);
    load();
  };

  const sites: { site: string; gens: Commercial[] }[] = [];
  for (const c of list || []) {
    const g = sites.find((x) => x.site === c.site);
    if (g) g.gens.push(c);
    else sites.push({ site: c.site, gens: [c] });
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={st.content}>
        <Text style={T.caption}>Brévane Devis</Text>
        <Pressable
          onLongPress={() => {
            setUrl(getApiUrl());
            setSettings(true);
          }}
          delayLongPress={1200}
        >
          <Text style={[T.largeTitle, { marginTop: 4 }]} accessibilityRole="header">
            Qui êtes-vous ?
          </Text>
        </Pressable>

        {error ? <ErrorBox message={error} onRetry={load} /> : null}
        {!list && !error ? <Loading label="Chargement des commerciaux…" /> : null}

        {sites.map((g) => (
          <View key={g.site} style={{ marginTop: 28 }}>
            <Text style={[T.caption, { marginBottom: 4 }]}>{g.site}</Text>
            {g.gens.map((c, i) => (
              <Pressable
                key={c.matricule}
                onPress={() => setPicked(c)}
                accessibilityRole="button"
                style={({ pressed }) => [st.row, i > 0 && sep, pressed && { opacity: 0.5 }]}
              >
                <Avatar initials={initiales(c.prenom, c.nom)} />
                <View style={{ flex: 1 }}>
                  <Text style={T.headline}>
                    {c.prenom} {c.nom}
                  </Text>
                  <Text style={[T.sub, { fontSize: 14 }]}>
                    {c.nb_clients} clients · {c.nb_prospects} à démarcher
                  </Text>
                </View>
                <Icon name="chevron" size={16} color={C.faint} />
              </Pressable>
            ))}
          </View>
        ))}
      </ScrollView>

      <Modal visible={settings} animationType="slide" transparent onRequestClose={() => setSettings(false)}>
        <View style={st.modalBg}>
          <View style={st.modal}>
            <Text style={T.title}>Adresse du serveur</Text>
            <Text style={[T.sub, { marginTop: 6 }]}>Par défaut : {DEFAULT_API_URL}</Text>
            <TextInput
              value={url}
              onChangeText={setUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={st.input}
              placeholder="https://…"
              placeholderTextColor={C.faint}
              accessibilityLabel="Adresse du serveur"
            />
            <Btn label="Enregistrer" onPress={() => saveUrl(url)} />
            <Btn label="Remettre par défaut" variant="soft" onPress={() => saveUrl(null)} style={{ marginTop: 10 }} />
            <Btn label="Fermer" variant="plain" onPress={() => setSettings(false)} style={{ marginTop: 4 }} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingTop: 40, paddingBottom: 40 },
  row: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 14 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 20 },
  modal: { backgroundColor: C.bg, borderRadius: 24, padding: 22 },
  input: { backgroundColor: C.fill, borderRadius: 14, fontSize: 16, paddingHorizontal: 14, paddingVertical: 12, marginVertical: 16, color: C.text },
  pinRoot: { flex: 1, alignItems: 'center', paddingHorizontal: 24, paddingTop: 28 },
  dots: { flexDirection: 'row', gap: 18, marginTop: 28, alignSelf: 'flex-start' },
  dot: { width: 16, height: 16, borderRadius: 8, backgroundColor: C.fill2 },
  dotOn: { backgroundColor: C.text },
  pinError: { marginTop: 14, minHeight: 20, fontSize: 15, lineHeight: 20, fontWeight: '600', color: C.red, alignSelf: 'flex-start' },
  pad: { marginTop: 18, width: 3 * 80 + 2 * 24, flexDirection: 'row', flexWrap: 'wrap', columnGap: 24, rowGap: 14 },
  keySlot: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center' },
  key: { backgroundColor: C.fill },
  keyText: { fontSize: 30, color: C.text },
});
