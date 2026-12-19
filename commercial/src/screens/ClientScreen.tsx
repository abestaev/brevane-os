import React, { useCallback, useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { euros, Fiche, getFiche } from '../api';
import { Btn, C, ErrorBox, Icon, Loading, RoundBtn, sep, T, Tag } from '../ui';

const STATUTS: Record<string, { label: string; tone: 'neutral' | 'green' | 'red' | 'hot' }> = {
  accepte: { label: 'Accepté', tone: 'green' },
  refuse: { label: 'Refusé', tone: 'red' },
  sans_reponse: { label: 'Sans réponse', tone: 'neutral' },
  en_attente: { label: 'En attente', tone: 'neutral' },
  a_envoyer: { label: 'À envoyer', tone: 'hot' },
  transmis: { label: 'Transmis', tone: 'neutral' },
};

export default function ClientScreen({
  clientRef,
  onBack,
  onDevis,
}: {
  clientRef: string;
  onBack: () => void;
  onDevis: (f: Fiche) => void;
}) {
  const [fiche, setFiche] = useState<Fiche | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toutLeParc, setToutLeParc] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setFiche(await getFiche(clientRef));
    } catch (e: any) {
      setError(e?.message || 'Erreur inconnue.');
    }
  }, [clientRef]);

  useEffect(() => {
    load();
  }, [load]);

  if (!fiche) {
    return (
      <View style={st.content}>
        <View style={{ alignSelf: 'flex-start' }}>
          <RoundBtn onPress={onBack} label="Retour au portefeuille" />
        </View>
        {error ? <ErrorBox message={error} onRetry={load} /> : <Loading label="Chargement du client…" />}
      </View>
    );
  }

  const c = fiche.client;
  const actif = fiche.contrat?.statut === 'actif';
  const prospect = !actif && fiche.pannes_12m >= 3;
  const adresse = [c.adresse, [c.cp, c.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const parc = toutLeParc ? fiche.equipements : fiche.equipements.slice(0, 5);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={st.content}>
        <View style={st.top}>
          <RoundBtn onPress={onBack} label="Retour au portefeuille" />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {adresse ? (
              <RoundBtn
                icon="pin"
                label="Voir l'adresse sur la carte"
                onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(adresse)}`)}
              />
            ) : null}
            {c.telephone ? (
              <RoundBtn
                icon="phone"
                label={`Appeler le ${c.telephone}`}
                onPress={() => Linking.openURL(`tel:${c.telephone!.replace(/\s/g, '')}`)}
              />
            ) : null}
          </View>
        </View>

        <Text style={[T.title, { marginTop: 22 }]} accessibilityRole="header">
          {c.nom}
        </Text>
        <Text style={[T.sub, { marginTop: 6 }]}>{[c.segment, adresse].filter(Boolean).join(' · ')}</Text>

        {prospect ? (
          <View style={st.alerte}>
            <Text style={st.alerteTitre}>{fiche.pannes_12m} pannes en 12 mois, sans contrat</Text>
            <Text style={st.alerteTexte}>Un bon moment pour proposer un contrat de maintenance.</Text>
          </View>
        ) : null}

        <View style={st.stats}>
          <View style={st.stat}>
            <Text style={st.statNum}>{fiche.pannes_12m}</Text>
            <Text style={st.statLabel}>pannes sur 12 mois</Text>
          </View>
          <View style={st.stat}>
            <Text style={st.statNum}>{fiche.equipements.length}</Text>
            <Text style={st.statLabel}>équipements</Text>
          </View>
          <View style={st.stat}>
            <Text style={[st.statNum, { fontSize: 20, lineHeight: 34 }]} numberOfLines={1}>
              {actif ? fiche.contrat!.formule : 'Aucun'}
            </Text>
            <Text style={st.statLabel}>
              {actif ? 'contrat actif' : fiche.contrat ? `contrat ${fiche.contrat.statut}` : 'contrat'}
            </Text>
          </View>
        </View>

        <Text style={[T.caption, st.section]}>Parc</Text>
        {fiche.equipements.length === 0 ? <Text style={T.sub}>Aucun équipement connu.</Text> : null}
        {parc.map((e, i) => (
          <View key={e.equipement_id} style={[st.row, i > 0 && sep]}>
            <View style={{ flex: 1 }}>
              <Text style={T.body}>{e.type}</Text>
              <Text style={[T.sub, { fontSize: 14 }]}>
                {[e.marque, e.modele, e.annee].filter(Boolean).join(' · ')}
              </Text>
            </View>
            {e.sous_contrat ? <Tag label="Sous contrat" tone="green" /> : null}
          </View>
        ))}
        {fiche.equipements.length > 5 ? (
          <Pressable onPress={() => setToutLeParc((v) => !v)} accessibilityRole="button" style={st.plus}>
            <Text style={st.plusText}>
              {toutLeParc ? 'Réduire la liste' : `Voir les ${fiche.equipements.length - 5} autres`}
            </Text>
          </Pressable>
        ) : null}

        {fiche.devis.length > 0 ? (
          <>
            <Text style={[T.caption, st.section]}>Derniers devis</Text>
            {fiche.devis.map((d, i) => {
              const s = STATUTS[d.statut] || { label: d.statut, tone: 'neutral' as const };
              return (
                <View key={d.devis_id} style={[st.row, i > 0 && sep]}>
                  <View style={{ flex: 1 }}>
                    <Text style={T.body}>{d.objet || 'Devis'}</Text>
                    <Text style={[T.sub, { fontSize: 14 }]}>
                      {[d.date ? d.date.split('-').reverse().join('/') : null, euros(d.montant_ht, false) + ' HT'].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <Tag label={s.label} tone={s.tone} />
                </View>
              );
            })}
          </>
        ) : null}
      </ScrollView>

      <View style={st.bottom}>
        <Btn label="Nouveau devis" icon="plus" onPress={() => onDevis(fiche)} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 24 },
  top: { flexDirection: 'row', justifyContent: 'space-between' },
  alerte: { marginTop: 18, padding: 16, borderRadius: 18, backgroundColor: C.hotBg },
  alerteTitre: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: C.hot },
  alerteTexte: { fontSize: 15, lineHeight: 20, color: C.hot, marginTop: 2 },
  stats: { flexDirection: 'row', gap: 10, marginTop: 18 },
  stat: { flex: 1, backgroundColor: C.fill, borderRadius: 18, paddingVertical: 14, paddingHorizontal: 12 },
  statNum: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.6, color: C.text, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 13, lineHeight: 17, color: C.sub, marginTop: 2 },
  section: { marginTop: 28, marginBottom: 4 },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  plus: { minHeight: 44, justifyContent: 'center' },
  plusText: { fontSize: 15, fontWeight: '600', color: C.text, textDecorationLine: 'underline' },
  bottom: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16 },
});
