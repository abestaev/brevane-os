import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { getTechniciens, Technicien } from '../api';
import { DEFAULT_API_URL, getApiUrl, setApiUrl } from '../config';
import { Avatar, Btn, C, Card, ErrorBox, Icon, initiales, Loading, T } from '../ui';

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

  // Regroupe par ville, dans l'ordre d'arrivée.
  const groups: { ville: string; techs: Technicien[] }[] = [];
  for (const t of techs || []) {
    const v = ville(t.site);
    const g = groups.find((x) => x.ville === v);
    if (g) g.techs.push(t);
    else groups.push({ ville: v, techs: [t] });
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={st.content}>
        <Text style={T.caption}>Brévane Tech</Text>
        <Pressable
          onLongPress={() => {
            setUrl(getApiUrl());
            setSettings(true);
          }}
          delayLongPress={1200}
        >
          <Text style={[T.largeTitle, { marginTop: 2 }]} accessibilityRole="header">
            Qui êtes-vous ?
          </Text>
        </Pressable>
        <Text style={[T.sub, { marginTop: 6, marginBottom: 24 }]}>
          Touchez votre nom, puis saisissez votre code.
        </Text>

        {error ? <ErrorBox message={error} onRetry={load} /> : null}
        {!techs && !error ? <Loading label="Chargement des techniciens…" /> : null}
        {techs && techs.length === 0 ? (
          <Text style={[T.sub, { textAlign: 'center', marginTop: 30 }]}>Aucun technicien trouvé.</Text>
        ) : null}

        {groups.map((g) => (
          <View key={g.ville} style={{ marginBottom: 24 }}>
            <Text style={[T.caption, st.groupLabel]}>{g.ville}</Text>
            <Card style={{ paddingLeft: 16 }}>
              {g.techs.map((t, i) => (
                <Pressable
                  key={t.matricule}
                  onPress={() => onPick(t)}
                  accessibilityRole="button"
                  style={({ pressed }) => [st.row, i > 0 && st.rowBorder, pressed && { opacity: 0.55 }]}
                >
                  <Avatar initials={initiales(t.prenom, t.nom)} />
                  <View style={{ flex: 1 }}>
                    <Text style={T.headline}>
                      {t.prenom} {t.nom}
                    </Text>
                    <Text style={st.meta}>
                      {t.nb_jobs} intervention{t.nb_jobs > 1 ? 's' : ''}
                    </Text>
                  </View>
                  <Icon name="chevron" size={16} color={C.chevron} />
                </Pressable>
              ))}
            </Card>
          </View>
        ))}
      </ScrollView>

      <Modal visible={settings} animationType="slide" transparent onRequestClose={() => setSettings(false)}>
        <View style={st.modalBg}>
          <View style={st.modal}>
            <Text style={T.h2}>Adresse du serveur</Text>
            <Text style={[T.sub, { marginTop: 6 }]}>Par défaut : {DEFAULT_API_URL}</Text>
            <TextInput
              value={url}
              onChangeText={setUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={st.input}
              placeholder="https://…"
              placeholderTextColor="#8E8E93"
              accessibilityLabel="Adresse du serveur"
            />
            <Btn label="Enregistrer" onPress={() => saveUrl(url)} />
            <Btn label="Remettre par défaut" variant="tinted" onPress={() => saveUrl(null)} style={{ marginTop: 10 }} />
            <Btn label="Fermer" variant="plain" onPress={() => setSettings(false)} style={{ marginTop: 4 }} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 36, paddingBottom: 40 },
  groupLabel: { marginLeft: 16, marginBottom: 8 },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 16 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.sep },
  meta: { fontSize: 14, lineHeight: 18, color: C.sub },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 20 },
  modal: { backgroundColor: C.card, borderRadius: 24, padding: 20 },
  input: {
    backgroundColor: C.bg,
    borderRadius: 14,
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginVertical: 16,
    color: C.text,
  },
});
