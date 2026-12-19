import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  completerFacture,
  Devis,
  euros,
  Facture,
  Job,
  Ligne,
  postDevis,
  postFacture,
  recompute,
  Technicien,
  VoiceInput,
  VoiceResponse,
} from '../api';
import Complement from '../Complement';
import { Btn, C, Card, CircleBtn, ErrorBox, Icon, T } from '../ui';

const RESULTATS: Record<string, { label: string; color: string; bg: string; ok?: boolean }> = {
  resolu: { label: 'Panne réglée', color: C.green, bg: C.greenBg, ok: true },
  piece_a_commander: { label: 'Pièce à commander', color: C.orange, bg: C.orangeBg },
  devis_a_faire: { label: 'Devis à faire', color: C.orange, bg: C.orangeBg },
  non_resolu: { label: 'Pas encore réglé', color: C.red, bg: C.redBg },
};

function fmtQte(q: number): string {
  return Number.isInteger(q) ? String(q) : String(q).replace('.', ',');
}

function Lignes({
  doc,
  editable,
  onChange,
}: {
  doc: Facture;
  editable: boolean;
  onChange: (lignes: Ligne[]) => void;
}) {
  const step = (l: Ligne) => (Number.isInteger(l.quantite) ? 1 : 0.5);
  const setQte = (i: number, q: number) =>
    onChange(doc.lignes.map((x, j) => (j === i ? { ...x, quantite: q } : x)));
  return (
    <>
      <Card style={{ borderRadius: 20, paddingLeft: 16 }}>
        {doc.lignes.length === 0 ? (
          <Text style={[T.sub, { paddingVertical: 14, paddingRight: 16 }]}>Aucune ligne.</Text>
        ) : null}
        {doc.lignes.map((l, i) => (
          <View key={i} style={[st.line, i > 0 && st.border]}>
            <Text style={T.headline}>{l.libelle}</Text>
            <Text style={st.lineMeta}>
              {l.ref ? `${l.ref} · ` : ''}
              {euros(l.prix_unitaire_ht)} l'unité
            </Text>
            <View style={st.lineRow}>
              {editable ? (
                <View style={st.stepper}>
                  <Pressable
                    style={st.stepBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Diminuer la quantité"
                    onPress={() =>
                      setQte(i, Math.max(step(l), Math.round((l.quantite - step(l)) * 100) / 100))
                    }
                  >
                    <Text style={st.stepText}>−</Text>
                  </Pressable>
                  <View style={st.stepSep} />
                  <Pressable
                    style={st.stepBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Augmenter la quantité"
                    onPress={() => setQte(i, Math.round((l.quantite + step(l)) * 100) / 100)}
                  >
                    <Text style={st.stepText}>+</Text>
                  </Pressable>
                </View>
              ) : null}
              <Text style={[T.body, { color: C.sub, flex: 1 }]}>Qté {fmtQte(l.quantite)}</Text>
              <Text style={[T.headline, st.num]}>{euros(l.total_ht)}</Text>
            </View>
            {editable ? (
              <Pressable
                onPress={() => onChange(doc.lignes.filter((_, j) => j !== i))}
                style={st.del}
                accessibilityRole="button"
                hitSlop={6}
              >
                <Text style={st.delText}>Retirer cette ligne</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
      </Card>

      <Card style={{ borderRadius: 20, paddingHorizontal: 16, paddingVertical: 6, marginTop: 12 }}>
        <View style={st.total}>
          <Text style={[T.body, { color: C.sub }]}>Total HT</Text>
          <Text style={[T.body, st.num, { color: C.sub }]}>{euros(doc.total_ht)}</Text>
        </View>
        <View style={st.total}>
          <Text style={[T.body, { color: C.sub }]}>TVA 20 %</Text>
          <Text style={[T.body, st.num, { color: C.sub }]}>{euros(doc.tva)}</Text>
        </View>
        <View style={[st.total, st.border, { minHeight: 48 }]}>
          <Text style={st.ttc}>Total TTC</Text>
          <Text style={[st.ttc, st.num]}>{euros(doc.total_ttc)}</Text>
        </View>
      </Card>
    </>
  );
}

function Done({ label, numero }: { label: string; numero: string }) {
  return (
    <View style={st.done} accessibilityRole="alert">
      <Icon name="check" size={20} color={C.green} />
      <View style={{ flex: 1 }}>
        <Text style={[T.headline, { color: C.green }]}>{label}</Text>
        <Text style={[T.sub, { color: C.green }]}>N° {numero}</Text>
      </View>
    </View>
  );
}

export default function ResultScreen({
  tech,
  job,
  result,
  onBack,
  onDone,
}: {
  tech: Technicien;
  job: Job;
  result: VoiceResponse;
  onBack: () => void;
  onDone: () => void;
}) {
  const [showTranscript, setShowTranscript] = useState(false);
  const [facture, setFacture] = useState<Facture | null>(result.facture);
  const [devis, setDevis] = useState<Devis | null>(result.devis);
  const [fState, setFState] = useState<{ busy?: boolean; error?: string; numero?: string }>({});
  const [dState, setDState] = useState<{ busy?: boolean; error?: string; id?: string }>({});
  const res = RESULTATS[result.resultat];
  // Compléments dictés après coup : gardés avec la note d'origine.
  const [complements, setComplements] = useState<string[]>([]);
  const [ajoute, setAjoute] = useState<string | null>(null);
  const note = [result.transcript, ...complements.map((c) => `+ ${c}`)].join('\n');

  const completer = async (input: VoiceInput) => {
    if (!facture) return;
    const r = await completerFacture(input, job.planif_id, facture);
    setFacture(r.facture);
    setComplements((c) => [...c, r.transcript]);
    setAjoute(r.ajouts.join(', '));
  };

  const validerFacture = async () => {
    if (!facture) return;
    setFState({ busy: true });
    try {
      const r = await postFacture({
        planif_id: job.planif_id,
        technicien: tech.matricule,
        transcript: note,
        facture,
      });
      setFState({ numero: r.numero });
    } catch (e: any) {
      setFState({ error: e?.message || 'Erreur inconnue.' });
    }
  };

  const envoyerDevis = async () => {
    if (!devis) return;
    setDState({ busy: true });
    try {
      const r = await postDevis({
        planif_id: job.planif_id,
        technicien: tech.matricule,
        transcript: result.transcript,
        devis,
      });
      setDState({ id: r.devis_id });
    } catch (e: any) {
      setDState({ error: e?.message || 'Erreur inconnue.' });
    }
  };

  const busy = !!(fState.busy || dState.busy);

  return (
    <ScrollView contentContainerStyle={st.content}>
      <View style={{ alignSelf: 'flex-start' }}>
        <CircleBtn label="Refaire la note" onPress={onBack} disabled={busy} />
      </View>
      <Text style={[T.caption, { color: C.primary, marginTop: 16 }]}>{job.client_nom}</Text>
      <Text style={[T.largeTitle, { marginTop: 4 }]} accessibilityRole="header">
        Compte rendu
      </Text>

      <Card style={{ borderRadius: 20, marginTop: 16 }}>
        <View style={st.summary}>
          {res ? (
            <View style={[st.badge, { backgroundColor: res.bg }]}>
              {res.ok ? <Icon name="check" size={16} color={res.color} /> : <View style={[st.badgeDot, { backgroundColor: res.color }]} />}
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            {res ? <Text style={T.headline}>{res.label}</Text> : null}
            {result.resume ? <Text style={[T.sub, { marginTop: 2 }]}>{result.resume}</Text> : null}
          </View>
        </View>
        <Pressable
          onPress={() => setShowTranscript((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showTranscript }}
          style={({ pressed }) => [st.toggle, st.border, pressed && { opacity: 0.55 }]}
        >
          <Text style={[T.body, { color: C.primary, fontWeight: '500' }]}>
            {showTranscript ? 'Masquer la transcription' : 'Voir la transcription'}
          </Text>
          <View style={showTranscript ? { transform: [{ rotate: '90deg' }] } : null}>
            <Icon name="chevron" size={16} color={C.chevron} />
          </View>
        </Pressable>
        {showTranscript ? (
          <Text style={[T.body, st.transcript]}>« {note} »</Text>
        ) : null}
      </Card>

      {/* FACTURE */}
      <Text style={[T.caption, st.section]}>Facture</Text>
      {facture ? (
        <>
          <Lignes
            doc={facture}
            editable={!fState.numero && !fState.busy}
            onChange={(l) => setFacture(recompute(facture, l))}
          />
          {facture.regle ? <Text style={st.footnote}>{facture.regle}</Text> : null}
          {fState.numero || fState.busy ? null : (
            <Complement
              onSaisie={completer}
              exemple="« J'ai aussi changé un joint de porte. »"
              suggestions={['Un joint de porte', 'Une sonde de température', 'Une demi-heure de plus']}
            />
          )}
          {ajoute ? (
            <Text style={st.ajoute} accessibilityLiveRegion="polite">
              Ajouté : {ajoute}
            </Text>
          ) : null}
          <View style={{ marginTop: 14 }}>
            {fState.numero ? (
              <Done label="Facture enregistrée" numero={fState.numero} />
            ) : (
              <>
                {fState.error ? <ErrorBox message={fState.error} /> : null}
                <Btn
                  label={fState.busy ? 'Enregistrement…' : fState.error ? 'Réessayer' : 'Valider la facture'}
                  disabled={fState.busy || facture.lignes.length === 0}
                  onPress={validerFacture}
                />
              </>
            )}
          </View>
        </>
      ) : (
        <Card style={{ borderRadius: 20, padding: 16 }}>
          <Text style={T.sub}>Pas de facture pour cette intervention.</Text>
        </Card>
      )}

      {/* DEVIS */}
      {devis ? (
        <>
          <Text style={[T.caption, st.section]}>Devis</Text>
          {devis.objet ? <Text style={[T.headline, { marginLeft: 16, marginBottom: 8 }]}>{devis.objet}</Text> : null}
          <Lignes
            doc={devis}
            editable={!dState.id && !dState.busy}
            onChange={(l) => setDevis(recompute(devis, l))}
          />
          <View style={{ marginTop: 14 }}>
            {dState.id ? (
              <Done label="Devis envoyé" numero={dState.id} />
            ) : (
              <>
                {dState.error ? <ErrorBox message={dState.error} /> : null}
                <Btn
                  label={dState.busy ? 'Envoi…' : dState.error ? 'Réessayer' : 'Envoyer le devis'}
                  disabled={dState.busy || devis.lignes.length === 0}
                  onPress={envoyerDevis}
                />
              </>
            )}
          </View>
        </>
      ) : null}

      {fState.numero && (!devis || dState.id) ? (
        <Btn label="Retour à la tournée" variant="tinted" onPress={onDone} style={{ marginTop: 12 }} />
      ) : null}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 28, paddingBottom: 40 },
  border: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.sep },
  summary: { flexDirection: 'row', gap: 12, paddingVertical: 14, paddingHorizontal: 16 },
  badge: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  badgeDot: { width: 10, height: 10, borderRadius: 5 },
  toggle: {
    minHeight: 44,
    marginLeft: 16,
    paddingRight: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  transcript: { fontStyle: 'italic', color: C.sub, paddingHorizontal: 16, paddingBottom: 14 },
  section: { marginTop: 24, marginBottom: 8, marginLeft: 16 },
  ajoute: { marginTop: 10, marginHorizontal: 16, fontSize: 15, lineHeight: 20, fontWeight: '600', color: C.green },
  footnote: { marginTop: 8, marginHorizontal: 16, fontSize: 13, lineHeight: 18, color: C.sub },
  line: { paddingVertical: 14, paddingRight: 16 },
  lineMeta: { marginTop: 2, fontSize: 13, lineHeight: 18, color: C.sub },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.fill, borderRadius: 12 },
  stepBtn: { width: 46, height: 44, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 22, lineHeight: 26, color: C.text },
  stepSep: { width: 1, height: 18, backgroundColor: '#CFCFD4' },
  num: { fontVariant: ['tabular-nums'] },
  del: { marginTop: 10, alignSelf: 'flex-start' },
  delText: { fontSize: 15, lineHeight: 20, color: C.red, fontWeight: '500' },
  total: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ttc: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3, color: C.text },
  done: {
    minHeight: 56,
    borderRadius: 20,
    backgroundColor: C.greenBg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
});
