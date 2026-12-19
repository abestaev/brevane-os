import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { getTechniciens, Technicien } from '../api';
import { DEFAULT_API_URL, getApiUrl, setApiUrl } from '../config';
import { Btn, C, ErrorBox, Header, Loading, T } from '../ui';

function ville(site: string): string {
  if (/genn/i.test(site)) return 'Paris';
  if (/v[ée]ni/i.test(site)) return 'Lyon';
  return site;
}

export default function TechScreen({ onPick }: { onPick: (t: Technicien) => void }) {
  const [techs, setTechs] = useState<Technicien[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const [url, setUrl] = useState(getApiUrl());

  const load = useCallback(async () => {
    setError(null);
    setTechs(null);
    try {
      setTechs(await getTechniciens());
    } catch (e: any) {
      setError(e?.message || 'Erreur inconnue.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveUrl = async (v: string | null) => {
    await setApiUrl(v);
    setUrl(getApiUrl());
    setSettings(false);
    load();
  };

  return (
    <View style={{ flex: 1 }}>
      <Header
        title="Qui êtes-vous ?"
        subtitle="Touchez votre nom pour voir votre tournée"
        onLongPressTitle={() => {
          setUrl(getApiUrl());
          setSettings(true);
        }}
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {error ? <ErrorBox message={error} onRetry={load} /> : null}
        {!techs && !error ? <Loading label="Chargement des techniciens…" /> : null}
        {techs && techs.length === 0 ? (
          <Text style={[T.body, { textAlign: 'center', marginTop: 30 }]}>
            Aucun technicien trouvé.
          </Text>
        ) : null}
        {techs?.map((t) => (
          <Pressable
            key={t.matricule}
            onPress={() => onPick(t)}
            accessibilityRole="button"
            style={({ pressed }) => [st.card, pressed && { backgroundColor: C.blueBg }]}
          >
            <Text style={st.name}>
              {t.prenom} {t.nom}
            </Text>
            <Text style={st.meta}>
              {ville(t.site)} · {t.nb_jobs} intervention{t.nb_jobs > 1 ? 's' : ''}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <Modal visible={settings} animationType="slide" transparent onRequestClose={() => setSettings(false)}>
        <View style={st.modalBg}>
          <View style={st.modal}>
            <Text style={T.h2}>Réglages (adresse du serveur)</Text>
            <Text style={[T.sub, { marginTop: 6 }]}>Par défaut : {DEFAULT_API_URL}</Text>
            <TextInput
              value={url}
              onChangeText={setUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={st.input}
              placeholder="https://…"
            />
            <Btn label="Enregistrer" onPress={() => saveUrl(url)} />
            <Btn
              label="Remettre par défaut"
              variant="secondary"
              onPress={() => saveUrl(null)}
              style={{ marginTop: 10 }}
            />
            <Btn
              label="Fermer"
              variant="secondary"
              onPress={() => setSettings(false)}
              style={{ marginTop: 10 }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  card: {
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 20,
    marginBottom: 14,
    borderWidth: 2,
    borderColor: C.border,
    minHeight: 88,
  },
  name: { fontSize: 26, fontWeight: '900', color: C.text },
  meta: { fontSize: 19, color: C.sub, marginTop: 4 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 16 },
  modal: { backgroundColor: C.card, borderRadius: 16, padding: 20 },
  input: {
    borderWidth: 2,
    borderColor: C.border,
    borderRadius: 10,
    fontSize: 18,
    padding: 12,
    marginVertical: 14,
    color: C.text,
  },
});
