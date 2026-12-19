import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ClientCourt, Commercial, getPortefeuille } from '../api';
import { C, ErrorBox, Icon, Loading, RoundBtn, sep, T } from '../ui';

/**
 * Choix du client d'un devis déjà dicté : quand le serveur ne l'a pas reconnu avec certitude,
 * ou quand le commercial veut le corriger. Le devis est ensuite rechiffré avec le même texte.
 */
export default function PickClientScreen({
  user,
  cite,
  suggestions,
  onBack,
  onPick,
}: {
  user: Commercial;
  /** Nom entendu dans la dictée, s'il y en avait un. */
  cite: string | null;
  suggestions: ClientCourt[];
  onBack: () => void;
  onPick: (client_ref: string) => Promise<void>;
}) {
  const [q, setQ] = useState('');
  const [trouves, setTrouves] = useState<ClientCourt[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [travail, setTravail] = useState(false);
  const tour = useRef(0);

  const chercher = useCallback(async () => {
    const moi = ++tour.current;
    setError(null);
    if (!q.trim()) {
      setTrouves(null);
      return;
    }
    try {
      const c = await getPortefeuille(user.matricule, 'tous', q.trim());
      if (moi === tour.current) setTrouves(c);
    } catch (e: any) {
      if (moi === tour.current) setError(e?.message || 'Erreur inconnue.');
    }
  }, [q, user.matricule]);

  useEffect(() => {
    const t = setTimeout(chercher, 300);
    return () => clearTimeout(t);
  }, [chercher]);

  const choisir = async (ref: string) => {
    setError(null);
    setTravail(true);
    try {
      await onPick(ref);
    } catch (e: any) {
      setError(e?.message || 'Erreur inconnue.');
      setTravail(false);
    }
  };

  const liste = q.trim() ? trouves : suggestions;
  const intro = q.trim()
    ? null
    : suggestions.length > 0
    ? cite
      ? `J'ai entendu « ${cite} ». Lequel est-ce ?`
      : 'Les clients les plus proches de votre demande.'
    : cite
    ? `Je n'ai pas trouvé « ${cite} ». Cherchez-le dans votre portefeuille.`
    : 'Cherchez le client dans votre portefeuille.';

  return (
    <ScrollView contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
      <View style={{ alignSelf: 'flex-start' }}>
        <RoundBtn onPress={onBack} label="Retour à la demande" disabled={travail} />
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
          accessibilityLabel="Rechercher un client ou une ville"
          style={[st.searchInput, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null]}
        />
      </View>
      {intro ? <Text style={[T.sub, { marginTop: 14 }]}>{intro}</Text> : null}

      {error ? <ErrorBox message={error} /> : null}
      {travail ? <Loading label="Préparation du devis…" /> : null}
      {!travail && q.trim() && !trouves && !error ? <Loading label="Recherche…" /> : null}
      {!travail && liste && liste.length === 0 && q.trim() ? (
        <Text style={[T.sub, { textAlign: 'center', marginTop: 40 }]}>Aucun client ne correspond.</Text>
      ) : null}
      {!travail
        ? liste?.map((c, i) => (
            <Pressable
              key={c.client_ref}
              onPress={() => choisir(c.client_ref)}
              accessibilityRole="button"
              style={({ pressed }) => [st.row, i > 0 && sep, pressed && { opacity: 0.5 }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={T.headline}>{c.nom}</Text>
                {c.ville ? <Text style={[T.sub, { marginTop: 2 }]}>{c.ville}</Text> : null}
              </View>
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
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
});
