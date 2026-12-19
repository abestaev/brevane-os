import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ClientLigne, Commercial, DevisEnvoye, euros, getMesDevis, getPortefeuille, initiales } from '../api';
import { Btn, C, ErrorBox, Icon, Loading, sep, T, Tag } from '../ui';

export type Onglet = 'prospects' | 'tous' | 'devis';
const ONGLETS: { id: Onglet; label: string }[] = [
  { id: 'prospects', label: 'À démarcher' },
  { id: 'tous', label: 'Tous' },
  { id: 'devis', label: 'Mes devis' },
];

function dateCourte(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function HomeScreen({
  user,
  onglet,
  onOnglet,
  onOpen,
  onLogout,
  onNouveau,
}: {
  user: Commercial;
  onglet: Onglet;
  onOnglet: (o: Onglet) => void;
  onOpen: (ref: string) => void;
  onLogout: () => void;
  onNouveau: () => void;
}) {
  const [q, setQ] = useState('');
  const [clients, setClients] = useState<ClientLigne[] | null>(null);
  const [devis, setDevis] = useState<DevisEnvoye[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tour = useRef(0);

  const load = useCallback(async () => {
    const moi = ++tour.current;
    setError(null);
    try {
      if (onglet === 'devis') {
        setDevis(null);
        const d = await getMesDevis(user.matricule);
        if (moi === tour.current) setDevis(d);
      } else {
        setClients(null);
        const c = await getPortefeuille(user.matricule, onglet, q.trim());
        if (moi === tour.current) setClients(c);
      }
    } catch (e: any) {
      if (moi === tour.current) setError(e?.message || 'Erreur inconnue.');
    }
  }, [onglet, q, user.matricule]);

  // La recherche attend une courte pause de frappe avant d'interroger le serveur.
  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  return (
    <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
      <View style={st.header}>
        <View style={{ flex: 1 }}>
          <Text style={T.caption}>Bonjour {user.prenom}</Text>
          <Text style={[T.largeTitle, { marginTop: 2 }]} accessibilityRole="header">
            Portefeuille
          </Text>
        </View>
        <Pressable
          onPress={onLogout}
          accessibilityRole="button"
          accessibilityLabel={`${user.prenom} ${user.nom}, se déconnecter`}
          style={({ pressed }) => [st.avatar, pressed && { opacity: 0.6 }]}
        >
          <Text style={st.avatarText}>{initiales(user.prenom, user.nom)}</Text>
        </Pressable>
      </View>

      <View style={st.tabs} accessibilityRole="tablist">
        {ONGLETS.map((o) => {
          const sel = o.id === onglet;
          return (
            <Pressable
              key={o.id}
              onPress={() => onOnglet(o.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: sel }}
              style={[st.tab, sel && st.tabSel]}
            >
              <Text style={[st.tabText, sel && { color: '#FFFFFF' }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {onglet !== 'devis' ? (
        <View style={st.search}>
          <Icon name="search" size={18} color={C.sub} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Rechercher un client ou une ville"
            placeholderTextColor={C.sub}
            autoCorrect={false}
            accessibilityLabel="Rechercher un client ou une ville"
            style={[st.searchInput, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null]}
          />
        </View>
      ) : null}

      {onglet === 'prospects' && !q ? (
        <Text style={[T.sub, { marginTop: 14 }]}>
          Sans contrat, au moins 3 pannes sur les 12 derniers mois. Les plus touchés d'abord.
        </Text>
      ) : null}

      {error ? <ErrorBox message={error} onRetry={load} /> : null}

      {onglet === 'devis' ? (
        <View style={{ marginTop: 12 }}>
          {!devis && !error ? <Loading label="Chargement de vos devis…" /> : null}
          {devis && devis.length === 0 ? (
            <Text style={[T.sub, st.vide]}>Aucun devis transmis pour l'instant.</Text>
          ) : null}
          {devis?.map((d, i) => (
            <View key={d.devis_id} style={[st.row, i > 0 && sep]}>
              <View style={{ flex: 1 }}>
                <Text style={T.headline}>{d.client_nom || 'Client inconnu'}</Text>
                <Text style={[T.sub, { marginTop: 2 }]}>
                  {d.objet || 'Devis'} · {dateCourte(d.created_at)}
                </Text>
              </View>
              <Text style={[T.headline, st.num]}>{euros(d.total_ht, false)} HT</Text>
            </View>
          ))}
        </View>
      ) : (
        <View style={{ marginTop: 12 }}>
          {!clients && !error ? <Loading label="Chargement du portefeuille…" /> : null}
          {clients && clients.length === 0 ? (
            <Text style={[T.sub, st.vide]}>{q ? 'Aucun client ne correspond.' : 'Aucun client dans cette liste.'}</Text>
          ) : null}
          {clients?.map((c, i) => (
            <Pressable
              key={c.client_ref}
              onPress={() => onOpen(c.client_ref)}
              accessibilityRole="button"
              style={({ pressed }) => [st.row, i > 0 && sep, pressed && { opacity: 0.5 }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={T.headline}>{c.nom}</Text>
                <Text style={[T.sub, { marginTop: 2 }]}>
                  {[c.ville, c.segment].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {c.contrat ? (
                <Tag label={c.contrat} tone="green" />
              ) : c.pannes_12m >= 3 ? (
                <Tag label={`${c.pannes_12m} pannes`} tone="hot" />
              ) : null}
              <Icon name="chevron" size={16} color={C.faint} />
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
      <View style={st.bottom}>
        <Btn label="Nouveau devis" icon="plus" onPress={onNouveau} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingTop: 32, paddingBottom: 24 },
  bottom: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'flex-end' },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.text, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
  tabs: { flexDirection: 'row', gap: 8, marginTop: 22 },
  tab: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: C.fill, alignItems: 'center', justifyContent: 'center' },
  tabSel: { backgroundColor: C.text },
  tabText: { fontSize: 15, fontWeight: '600', color: C.text },
  search: { marginTop: 16, height: 48, borderRadius: 14, backgroundColor: C.fill, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  searchInput: { flex: 1, fontSize: 16, color: C.text, padding: 0, height: 48 },
  row: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  vide: { textAlign: 'center', marginTop: 40 },
  num: { fontVariant: ['tabular-nums'] },
});
