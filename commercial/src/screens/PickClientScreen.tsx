import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ClientLigne, Commercial, Fiche, getFiche, getPortefeuille } from '../api';
import { C, ErrorBox, Icon, Loading, RoundBtn, sep, T, Tag } from '../ui';

/** Nouveau devis depuis l'accueil : on choisit d'abord le client, puis on passe à la saisie. */
export default function PickClientScreen({
  user,
  onBack,
  onPick,
}: {
  user: Commercial;
  onBack: () => void;
  onPick: (f: Fiche) => void;
}) {
  const [q, setQ] = useState('');
  const [clients, setClients] = useState<ClientLigne[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ouverture, setOuverture] = useState<string | null>(null);
  const tour = useRef(0);

  const load = useCallback(async () => {
    const moi = ++tour.current;
    setError(null);
    setClients(null);
    try {
      // Sans recherche : les prospects à démarcher d'abord ; avec : tout le portefeuille.
      const c = await getPortefeuille(user.matricule, q.trim() ? 'tous' : 'prospects', q.trim());
      if (moi === tour.current) setClients(c);
    } catch (e: any) {
      if (moi === tour.current) setError(e?.message || 'Erreur inconnue.');
    }
  }, [q, user.matricule]);

  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const choisir = async (ref: string) => {
    setError(null);
    setOuverture(ref);
    try {
      onPick(await getFiche(ref));
    } catch (e: any) {
      setError(e?.message || 'Erreur inconnue.');
      setOuverture(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
      <View style={{ alignSelf: 'flex-start' }}>
        <RoundBtn onPress={onBack} label="Retour au portefeuille" disabled={!!ouverture} />
      </View>
      <Text style={[T.caption, { marginTop: 22 }]}>Nouveau devis</Text>
      <Text style={[T.largeTitle, { marginTop: 2 }]} accessibilityRole="header">
        Pour quel client ?
      </Text>

      <View style={st.search}>
        <Icon name="search" size={18} color={C.sub} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Rechercher un client ou une ville"
          placeholderTextColor={C.sub}
          autoCorrect={false}
          autoFocus={Platform.OS !== 'web'}
          accessibilityLabel="Rechercher un client ou une ville"
          style={[st.searchInput, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null]}
        />
      </View>
      {!q ? <Text style={[T.sub, { marginTop: 14 }]}>Vos clients à démarcher. Cherchez pour voir tout le portefeuille.</Text> : null}

      {error ? <ErrorBox message={error} onRetry={load} /> : null}
      {ouverture ? <Loading label="Ouverture du client…" /> : null}
      {!ouverture && !clients && !error ? <Loading label="Chargement…" /> : null}
      {!ouverture && clients && clients.length === 0 ? (
        <Text style={[T.sub, { textAlign: 'center', marginTop: 40 }]}>Aucun client ne correspond.</Text>
      ) : null}
      {!ouverture
        ? clients?.map((c, i) => (
            <Pressable
              key={c.client_ref}
              onPress={() => choisir(c.client_ref)}
              accessibilityRole="button"
              style={({ pressed }) => [st.row, i > 0 && sep, pressed && { opacity: 0.5 }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={T.headline}>{c.nom}</Text>
                <Text style={[T.sub, { marginTop: 2 }]}>{[c.ville, c.segment].filter(Boolean).join(' · ')}</Text>
              </View>
              {c.contrat ? <Tag label={c.contrat} tone="green" /> : c.pannes_12m >= 3 ? <Tag label={`${c.pannes_12m} pannes`} tone="hot" /> : null}
              <Icon name="chevron" size={16} color={C.faint} />
            </Pressable>
          ))
        : null}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 40 },
  search: { marginTop: 18, height: 48, borderRadius: 14, backgroundColor: C.fill, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  searchInput: { flex: 1, fontSize: 16, color: C.text, padding: 0, height: 48 },
  row: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
});
