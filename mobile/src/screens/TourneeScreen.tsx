import React, { useCallback, useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getTournee, Job, mapsDirectionsUrl, Technicien } from '../api';
import { Badge, Btn, C, ErrorBox, Header, Loading, T } from '../ui';

export const DATES = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

function dateLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${JOURS[wd]} ${d} déc.`;
}

export function openMaps(stops: { lat: number; lon: number }[]) {
  const url = mapsDirectionsUrl(stops);
  if (url) Linking.openURL(url);
}

export function equipementTexte(j: Job): string {
  if (!j.equipement) return 'Équipement non renseigné';
  return `${j.equipement.type} ${j.equipement.marque}`.trim();
}

export function JobBadges({ job }: { job: Job }) {
  const urgent = job.priorite === 'P1';
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
      {urgent ? <Badge label="URGENT" color="#FFFFFF" bg={C.red} /> : null}
      {job.statut === 'en_cours' ? (
        <Badge label="En cours" color={C.primary} bg={C.blueBg} />
      ) : job.statut === 'en_attente_piece' ? (
        <Badge
          label={`Attente pièce${job.piece_attendue ? ' : ' + job.piece_attendue : ''}`}
          color={C.orange}
          bg={C.orangeBg}
        />
      ) : (
        <Badge label={job.statut_label || 'Prévue'} color={C.sub} bg="#EEF1F4" />
      )}
      {job.contrat ? (
        <Badge label={`Sous contrat ${job.contrat.formule}`} color={C.green} bg={C.greenBg} />
      ) : (
        <Badge label="Hors contrat" color={C.sub} bg="#EEF1F4" />
      )}
    </View>
  );
}

type DayState = { loading: boolean; error?: string; jobs?: Job[] };

export default function TourneeScreen({
  tech,
  onBack,
  onOpen,
  initialDate,
  onDateChange,
}: {
  tech: Technicien;
  onBack: () => void;
  onOpen: (j: Job) => void;
  initialDate: string | null;
  onDateChange: (d: string) => void;
}) {
  const [days, setDays] = useState<Record<string, DayState>>({});
  const [date, setDate] = useState<string | null>(initialDate);

  const loadDay = useCallback(
    async (d: string) => {
      setDays((p) => ({ ...p, [d]: { loading: true } }));
      try {
        const t = await getTournee(tech.matricule, d);
        setDays((p) => ({ ...p, [d]: { loading: false, jobs: t.jobs || [] } }));
        return t.jobs || [];
      } catch (e: any) {
        setDays((p) => ({ ...p, [d]: { loading: false, error: e?.message || 'Erreur.' } }));
        return null;
      }
    },
    [tech.matricule]
  );

  const loadAll = useCallback(async () => {
    const results = await Promise.all(DATES.map(loadDay));
    if (!initialDate) {
      const idx = results.findIndex((r) => r && r.length > 0);
      const d = DATES[idx >= 0 ? idx : 0];
      setDate(d);
      onDateChange(d);
    }
  }, [loadDay, initialDate, onDateChange]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const day = date ? days[date] : undefined;
  const jobs = day?.jobs || [];
  const stops = jobs
    .filter((j) => typeof j.lat === 'number' && typeof j.lon === 'number')
    .map((j) => ({ lat: j.lat as number, lon: j.lon as number }));

  return (
    <View style={{ flex: 1 }}>
      <Header
        title="Ma tournée"
        subtitle={`${tech.prenom} ${tech.nom}`}
        onBack={onBack}
        backLabel="← Changer de technicien"
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, backgroundColor: C.card, borderBottomWidth: 1, borderColor: C.border }}
        contentContainerStyle={{ padding: 10 }}
      >
        {DATES.map((d) => {
          const sel = d === date;
          const n = days[d]?.jobs?.length;
          return (
            <Pressable
              key={d}
              onPress={() => {
                setDate(d);
                onDateChange(d);
              }}
              style={[st.chip, sel && st.chipSel]}
              accessibilityRole="button"
            >
              <Text style={[st.chipText, sel && { color: '#FFFFFF' }]}>{dateLabel(d)}</Text>
              <Text style={[st.chipCount, sel && { color: '#DCE8F5' }]}>
                {typeof n === 'number' ? `${n} interv.` : days[d]?.loading ? '…' : ' '}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {!date || !day || day.loading ? <Loading label="Chargement de la tournée…" /> : null}
        {date && day?.error ? <ErrorBox message={day.error} onRetry={() => loadDay(date)} /> : null}
        {day && !day.loading && !day.error && jobs.length === 0 ? (
          <Text style={[T.body, { textAlign: 'center', marginTop: 30 }]}>
            Aucune intervention ce jour-là.
          </Text>
        ) : null}
        {stops.length > 0 ? (
          <Btn
            label={`🧭 Itinéraire de la journée (${stops.length} arrêt${stops.length > 1 ? 's' : ''})`}
            onPress={() => openMaps(stops)}
            style={{ marginBottom: 16 }}
          />
        ) : null}
        {jobs.map((j, i) => (
          <View key={j.planif_id} style={[st.card, j.priorite === 'P1' && { borderColor: C.red }]}>
            <Text style={st.creneau}>
              {i + 1}. {j.creneau} · {j.type_label}
            </Text>
            <Text style={st.client}>{j.client_nom}</Text>
            <Text style={T.sub}>
              {j.adresse}
              {j.ville ? `, ${j.ville}` : ''}
            </Text>
            <Text style={[T.body, { marginTop: 6 }]}>{equipementTexte(j)}</Text>
            <JobBadges job={j} />
            <View style={{ flexDirection: 'row', marginTop: 12 }}>
              {typeof j.lat === 'number' && typeof j.lon === 'number' ? (
                <Btn
                  label="Y aller"
                  variant="secondary"
                  onPress={() => openMaps([{ lat: j.lat as number, lon: j.lon as number }])}
                  style={{ flex: 1, marginRight: 10 }}
                />
              ) : null}
              <Btn label="Ouvrir" onPress={() => onOpen(j)} style={{ flex: 1 }} />
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: C.primary,
    marginRight: 10,
    minWidth: 100,
    alignItems: 'center',
  },
  chipSel: { backgroundColor: C.primary },
  chipText: { fontSize: 18, fontWeight: '800', color: C.primary },
  chipCount: { fontSize: 14, color: C.sub, marginTop: 2 },
  card: {
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 2,
    borderColor: C.border,
  },
  creneau: { fontSize: 18, fontWeight: '800', color: C.primary },
  client: { fontSize: 24, fontWeight: '900', color: C.text, marginTop: 4 },
});
