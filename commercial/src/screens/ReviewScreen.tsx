import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { chiffrer, Commercial, completerDevis, Devis, DevisReponse, envoyerDevis, euros, Saisie } from '../api';
import Complement from '../Complement';
import { Btn, C, ErrorBox, Icon, RoundBtn, sep, T } from '../ui';

const fmtQte = (q: number) => (Number.isInteger(q) ? String(q) : String(q).replace('.', ','));

export default function ReviewScreen({
  user,
  reponse,
  onBack,
  onDone,
  onChangerClient,
}: {
  user: Commercial;
  reponse: DevisReponse;
  onBack: () => void;
  onDone: () => void;
  onChangerClient: () => void;
}) {
  const client = reponse.client;
  const [devis, setDevis] = useState<Devis>(reponse.devis);
  const [etat, setEtat] = useState<{ busy?: boolean; error?: string; id?: string }>({});
  const [dictee, setDictee] = useState(false);
  // Compléments ajoutés après coup : gardés avec la demande d'origine pour l'ADV.
  const [complements, setComplements] = useState<string[]>([]);
  const [ajoute, setAjoute] = useState<string | null>(null);
  const demande = [reponse.transcript, ...complements.map((c) => `+ ${c}`)].join('\n');

  const completer = async (s: Saisie) => {
    const r = await completerDevis(s, client.client_ref, devis);
    setDevis(r.devis);
    setComplements((c) => [...c, r.transcript]);
    setAjoute(r.ajouts.join(', '));
  };
  const fige = !!etat.busy || !!etat.id;

  const setQte = (i: number, q: number) =>
    setDevis((d) => chiffrer(d, d.lignes.map((l, j) => (j === i ? { ...l, quantite: Math.max(1, q) } : l)), d.remise_pct));
  const setRemise = (pct: number) => setDevis((d) => chiffrer(d, d.lignes, pct));

  const envoyer = async () => {
    setEtat({ busy: true });
    try {
      const r = await envoyerDevis({
        client_ref: client.client_ref,
        commercial: user.matricule,
        transcript: demande,
        devis,
      });
      setEtat({ id: r.devis_id });
    } catch (e: any) {
      setEtat({ error: e?.message || 'Erreur inconnue.' });
    }
  };

  const remises = devis.remise_max > 0 ? [0, 5, devis.remise_max] : [];

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={st.content}>
        <View style={{ alignSelf: 'flex-start' }}>
          <RoundBtn onPress={onBack} label="Modifier la demande" disabled={fige} />
        </View>

        <Pressable
          onPress={onChangerClient}
          disabled={fige}
          accessibilityRole="button"
          accessibilityLabel={`Client : ${client.nom}. Changer de client`}
          style={({ pressed }) => [st.client, pressed && { backgroundColor: C.fill2 }]}
        >
          <View style={{ flex: 1 }}>
            <Text style={T.caption}>{reponse.client_detecte ? 'Client reconnu dans votre demande' : 'Client'}</Text>
            <Text style={[T.headline, { marginTop: 2 }]}>{client.nom}</Text>
            {client.ville ? <Text style={[T.sub, { fontSize: 14 }]}>{client.ville}</Text> : null}
          </View>
          {fige ? null : <Text style={st.changer}>Changer</Text>}
        </Pressable>

        <Text style={[T.caption, { marginTop: 22 }]}>{devis.objet}</Text>
        <Text style={[T.display, st.num, { marginTop: 4 }]} accessibilityRole="header">
          {euros(devis.total_ttc)}
        </Text>
        <Text style={[T.sub, st.num, { marginTop: 2 }]}>
          TTC · {euros(devis.total_ht)} HT + {euros(devis.tva)} de TVA
        </Text>

        {reponse.resume ? <Text style={[T.body, { marginTop: 16 }]}>{reponse.resume}</Text> : null}

        <Text style={[T.caption, st.section]}>Détail</Text>
        {devis.lignes.map((l, i) => (
          <View key={i} style={[st.line, i > 0 && sep]}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
              <Text style={[T.body, { flex: 1, fontWeight: '600' }, l.remise && { color: C.green }]}>{l.libelle}</Text>
              <Text style={[T.body, st.num, { fontWeight: '600' }, l.remise && { color: C.green }]}>{euros(l.total_ht)}</Text>
            </View>
            {l.remise ? null : (
              <View style={st.lineRow}>
                {fige || l.fixe ? null : (
                  <View style={st.stepper}>
                    <Pressable
                      style={st.stepBtn}
                      accessibilityRole="button"
                      accessibilityLabel={`Diminuer la quantité de ${l.libelle}`}
                      onPress={() => setQte(i, l.quantite - 1)}
                    >
                      <Text style={st.stepText}>−</Text>
                    </Pressable>
                    <View style={st.stepSep} />
                    <Pressable
                      style={st.stepBtn}
                      accessibilityRole="button"
                      accessibilityLabel={`Augmenter la quantité de ${l.libelle}`}
                      onPress={() => setQte(i, l.quantite + 1)}
                    >
                      <Text style={st.stepText}>+</Text>
                    </Pressable>
                  </View>
                )}
                <Text style={[T.sub, st.num]}>
                  {fmtQte(l.quantite)} × {euros(l.prix_unitaire_ht)}
                </Text>
              </View>
            )}
          </View>
        ))}

        {fige ? null : (
          <Complement
            onSaisie={completer}
            exemple="« Ajoute deux heures de main-d'œuvre. »"
            suggestions={["1 h de main-d'œuvre", 'Déplacement', "Contrôle d'étanchéité", 'Contrat Confort']}
          />
        )}
        {ajoute ? (
          <Text style={st.ajoute} accessibilityLiveRegion="polite">
            Ajouté : {ajoute}
          </Text>
        ) : null}

        {remises.length > 0 ? (
          <>
            <Text style={[T.caption, st.section]}>Remise commerciale</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {remises.map((p) => {
                const sel = devis.remise_pct === p;
                return (
                  <Pressable
                    key={p}
                    onPress={() => setRemise(p)}
                    disabled={fige}
                    accessibilityRole="button"
                    accessibilityState={{ selected: sel, disabled: fige }}
                    style={[st.remise, sel && { backgroundColor: C.text }]}
                  >
                    <Text style={[st.remiseText, sel && { color: '#FFFFFF' }]}>{p === 0 ? 'Aucune' : `${p} %`}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={st.note}>Maximum autorisé : {devis.remise_max} %.</Text>
          </>
        ) : null}

        <Text style={[st.note, { marginTop: 20 }]}>{devis.regle}</Text>

        <Pressable
          onPress={() => setDictee((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: dictee }}
          style={st.toggle}
        >
          <Text style={st.toggleText}>{dictee ? 'Masquer votre demande' : 'Voir votre demande'}</Text>
        </Pressable>
        {dictee ? <Text style={[T.sub, { fontStyle: 'italic' }]}>« {demande} »</Text> : null}

        {etat.error ? <ErrorBox message={etat.error} /> : null}
      </ScrollView>

      <View style={st.bottom}>
        {etat.id ? (
          <>
            <View style={st.done} accessibilityRole="alert">
              <Icon name="check" size={20} color={C.green} />
              <View style={{ flex: 1 }}>
                <Text style={[T.headline, { color: C.green }]}>Devis transmis à l'ADV</Text>
                <Text style={[T.sub, { color: C.green }]}>N° {etat.id}</Text>
              </View>
            </View>
            <Btn label="Retour au portefeuille" variant="soft" onPress={onDone} style={{ marginTop: 10 }} />
          </>
        ) : (
          <Btn
            label={etat.busy ? 'Envoi…' : etat.error ? 'Réessayer' : 'Transmettre le devis'}
            disabled={etat.busy || devis.lignes.length === 0}
            onPress={envoyer}
          />
        )}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 24 },
  num: { fontVariant: ['tabular-nums'] },
  ajoute: { marginTop: 10, fontSize: 15, lineHeight: 20, fontWeight: '600', color: C.green },
  client: { marginTop: 18, borderRadius: 18, backgroundColor: C.fill, paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  changer: { fontSize: 15, fontWeight: '600', color: C.text, textDecorationLine: 'underline' },
  section: { marginTop: 28, marginBottom: 6 },
  line: { paddingVertical: 14 },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.fill, borderRadius: 12 },
  stepBtn: { width: 46, height: 44, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 22, lineHeight: 26, color: C.text },
  stepSep: { width: 1, height: 18, backgroundColor: '#CFCFD4' },
  remise: { flex: 1, minHeight: 48, borderRadius: 14, backgroundColor: C.fill, alignItems: 'center', justifyContent: 'center' },
  remiseText: { fontSize: 16, fontWeight: '600', color: C.text },
  note: { fontSize: 13, lineHeight: 18, color: C.sub, marginTop: 8 },
  toggle: { minHeight: 44, justifyContent: 'center', marginTop: 8 },
  toggleText: { fontSize: 15, fontWeight: '600', color: C.text, textDecorationLine: 'underline' },
  bottom: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16 },
  done: { minHeight: 56, borderRadius: 18, backgroundColor: C.greenBg, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 10 },
});
