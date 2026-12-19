import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  Devis,
  euros,
  Facture,
  Job,
  Ligne,
  postDevis,
  postFacture,
  recompute,
  Technicien,
  VoiceResponse,
} from '../api';
import { Badge, Btn, C, ErrorBox, T } from '../ui';
import { Header } from '../ui';

const RESULTATS: Record<string, { label: string; color: string; bg: string }> = {
  resolu: { label: 'Panne réglée', color: C.green, bg: C.greenBg },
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
  return (
    <View>
      {doc.lignes.map((l, i) => (
        <View key={i} style={st.line}>
          <Text style={st.lineLabel}>{l.libelle}</Text>
          <View style={st.lineRow}>
            {editable ? (
              <View style={st.qtyBox}>
                <Pressable
                  style={st.qtyBtn}
                  accessibilityLabel="Diminuer"
                  onPress={() => {
                    const q = Math.max(step(l), Math.round((l.quantite - step(l)) * 100) / 100);
                    onChange(doc.lignes.map((x, j) => (j === i ? { ...x, quantite: q } : x)));
                  }}
                >
                  <Text style={st.qtyBtnText}>−</Text>
                </Pressable>
                <Text style={st.qty}>{fmtQte(l.quantite)}</Text>
                <Pressable
                  style={st.qtyBtn}
                  accessibilityLabel="Augmenter"
                  onPress={() => {
                    const q = Math.round((l.quantite + step(l)) * 100) / 100;
                    onChange(doc.lignes.map((x, j) => (j === i ? { ...x, quantite: q } : x)));
                  }}
                >
                  <Text style={st.qtyBtnText}>+</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={st.qtyStatic}>Qté {fmtQte(l.quantite)}</Text>
            )}
            <Text style={st.pu}>× {euros(l.prix_unitaire_ht)}</Text>
            <Text style={st.lineTotal}>{euros(l.total_ht)}</Text>
          </View>
          {editable ? (
            <Pressable
              onPress={() => onChange(doc.lignes.filter((_, j) => j !== i))}
              style={st.del}
              accessibilityRole="button"
            >
              <Text style={st.delText}>🗑 Retirer cette ligne</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      <View style={st.totals}>
        <Row label="Total HT" value={euros(doc.total_ht)} />
        <Row label="TVA 20 %" value={euros(doc.tva)} />
        <Row label="Total TTC" value={euros(doc.total_ttc)} big />
      </View>
    </View>
  );
}

function Row({ label, value, big }: { label: string; value: string; big?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
      <Text style={[T.body, big && { fontWeight: '900', fontSize: 22 }]}>{label}</Text>
      <Text style={[T.body, { fontWeight: big ? '900' : '700' }, big && { fontSize: 22 }]}>
        {value}
      </Text>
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

  const validerFacture = async () => {
    if (!facture) return;
    setFState({ busy: true });
    try {
      const r = await postFacture({
        planif_id: job.planif_id,
        technicien: tech.matricule,
        transcript: result.transcript,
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

  const busy = fState.busy || dState.busy;

  return (
    <View style={{ flex: 1 }}>
      <Header
        title="Compte rendu"
        subtitle={job.client_nom}
        onBack={busy ? undefined : onBack}
        backLabel="← Refaire la note"
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {res ? <Badge label={res.label} color={res.color} bg={res.bg} /> : null}
        {result.resume ? <Text style={[T.body, { marginVertical: 8 }]}>{result.resume}</Text> : null}

        <Pressable
          onPress={() => setShowTranscript((v) => !v)}
          style={st.transcriptToggle}
          accessibilityRole="button"
        >
          <Text style={st.transcriptToggleText}>
            {showTranscript ? '▼ Masquer ce que vous avez dit' : '▶ Voir ce que vous avez dit'}
          </Text>
        </Pressable>
        {showTranscript ? (
          <View style={st.transcript}>
            <Text style={[T.body, { fontStyle: 'italic' }]}>« {result.transcript} »</Text>
          </View>
        ) : null}

        {/* FACTURE */}
        <View style={st.block}>
          <Text style={st.blockTitle}>Facture</Text>
          {facture ? (
            <>
              {facture.regle ? (
                <View style={st.rule}>
                  <Text style={st.ruleText}>{facture.regle}</Text>
                </View>
              ) : null}
              <Lignes
                doc={facture}
                editable={!fState.numero && !fState.busy}
                onChange={(l) => setFacture(recompute(facture, l))}
              />
              {fState.numero ? (
                <View style={st.success}>
                  <Text style={st.successText}>✅ Facture enregistrée</Text>
                  <Text style={st.successNum}>N° {fState.numero}</Text>
                </View>
              ) : (
                <>
                  {fState.error ? <ErrorBox message={fState.error} /> : null}
                  <Btn
                    label={
                      fState.busy
                        ? 'Enregistrement…'
                        : fState.error
                        ? 'Réessayer'
                        : '✅ Valider la facture'
                    }
                    variant="success"
                    disabled={fState.busy || facture.lignes.length === 0}
                    onPress={validerFacture}
                    style={{ marginTop: 12 }}
                  />
                </>
              )}
            </>
          ) : (
            <Text style={T.body}>Pas de facture pour cette intervention.</Text>
          )}
        </View>

        {/* DEVIS */}
        {devis ? (
          <View style={st.block}>
            <Text style={st.blockTitle}>Devis</Text>
            {devis.objet ? <Text style={[T.body, { fontWeight: '700', marginBottom: 6 }]}>{devis.objet}</Text> : null}
            <Lignes
              doc={devis}
              editable={!dState.id && !dState.busy}
              onChange={(l) => setDevis(recompute(devis, l))}
            />
            {dState.id ? (
              <View style={st.success}>
                <Text style={st.successText}>📨 Devis envoyé</Text>
                <Text style={st.successNum}>N° {dState.id}</Text>
              </View>
            ) : (
              <>
                {dState.error ? <ErrorBox message={dState.error} /> : null}
                <Btn
                  label={dState.busy ? 'Envoi…' : dState.error ? 'Réessayer' : '📨 Envoyer le devis'}
                  disabled={dState.busy || devis.lignes.length === 0}
                  onPress={envoyerDevis}
                  style={{ marginTop: 12 }}
                />
              </>
            )}
          </View>
        ) : null}

        {fState.numero && (!devis || dState.id) ? (
          <Btn label="Retour à ma tournée" onPress={onDone} style={{ marginTop: 8 }} />
        ) : null}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  transcriptToggle: { paddingVertical: 12 },
  transcriptToggleText: { fontSize: 19, color: C.primary, fontWeight: '800' },
  transcript: {
    backgroundColor: C.card,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 8,
  },
  block: {
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 16,
    marginTop: 16,
    borderWidth: 2,
    borderColor: C.border,
  },
  blockTitle: { fontSize: 26, fontWeight: '900', color: C.text, marginBottom: 8 },
  rule: {
    backgroundColor: C.blueBg,
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    borderLeftWidth: 6,
    borderLeftColor: C.primary,
  },
  ruleText: { fontSize: 18, color: C.primaryDark, fontWeight: '700' },
  line: { paddingVertical: 10, borderBottomWidth: 1, borderColor: C.border },
  lineLabel: { fontSize: 19, fontWeight: '700', color: C.text },
  lineRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6, flexWrap: 'wrap' },
  qtyBox: { flexDirection: 'row', alignItems: 'center', marginRight: 10 },
  qtyBtn: {
    width: 48,
    height: 48,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: C.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnText: { fontSize: 28, fontWeight: '900', color: C.primary, lineHeight: 32 },
  qty: { fontSize: 20, fontWeight: '800', minWidth: 44, textAlign: 'center', color: C.text },
  qtyStatic: { fontSize: 18, color: C.sub, marginRight: 10 },
  pu: { fontSize: 17, color: C.sub, flex: 1 },
  lineTotal: { fontSize: 19, fontWeight: '800', color: C.text },
  del: { paddingVertical: 8, alignSelf: 'flex-start' },
  delText: { fontSize: 16, color: C.red, fontWeight: '700' },
  totals: { marginTop: 10 },
  success: {
    marginTop: 12,
    padding: 16,
    borderRadius: 12,
    backgroundColor: C.greenBg,
    borderWidth: 2,
    borderColor: C.green,
  },
  successText: { fontSize: 21, fontWeight: '900', color: C.green },
  successNum: { fontSize: 20, fontWeight: '800', color: C.text, marginTop: 4 },
});
