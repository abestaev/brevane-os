import React, { useCallback, useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getTournee, Job, mapsDirectionsUrl, Technicien } from '../api';
import { Btn, C, Card, Chip, ErrorBox, Icon, initiales, Loading, T } from '../ui';

export const DATES = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const MOIS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

function parts(iso: string): { jour: string; d: number; mois: string } {
  const [y, m, d] = iso.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { jour: JOURS[wd], d, mois: MOIS[m - 1] };
}

export function openMaps(stops: { lat: number; lon: number }[]) {
  const url = mapsDirectionsUrl(stops);
  if (url) Linking.openURL(url);
}

export function equipementTexte(j: Job): string {
  if (!j.equipement) return 'Équipement non renseigné';
  return `${j.equipement.type} ${j.equipement.marque}`.trim();
}

export function hasCoords(j: Job): boolean {
  return typeof j.lat === 'number' && typeof j.lon === 'number';
}

/** Pastilles contrat + statut d'une intervention. */
export function JobChips({ job }: { job: Job }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {job.contrat ? (
        <Chip label={`Contrat ${job.contrat.formule}`} tone="green" />
      ) : (
        <Chip label="Hors contrat" />
      )}
      {job.statut === 'en_cours' ? (
        <Chip label="En cours" tone="blue" />
      ) : job.statut === 'en_attente_piece' ? (
        <Chip
          label={`Attente pièce${job.piece_attendue ? ' : ' + job.piece_attendue : ''}`}
          tone="orange"
        />
      ) : (
        <Chip label={job.statut_label || 'Prévue'} />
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
  const stops = jobs.filter(hasCoords).map((j) => ({ lat: j.lat as number, lon: j.lon as number }));
  const [head, ...rest] = jobs;
  const p = date ? parts(date) : null;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={st.content}>
        <View style={st.header}>
          <View style={{ flex: 1 }}>
            <Text style={T.caption}>{p ? `${p.jour} ${p.d} ${p.mois}` : ' '}</Text>
            <Text style={[T.largeTitle, { marginTop: 2 }]} accessibilityRole="header">
              Tournée
            </Text>
          </View>
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel={`${tech.prenom} ${tech.nom}, changer de technicien`}
            style={({ pressed }) => [st.avatar, pressed && { opacity: 0.6 }]}
          >
            <Text style={st.avatarText}>{initiales(tech.prenom, tech.nom)}</Text>
          </Pressable>
        </View>

        <View style={st.week}>
          {DATES.map((d) => {
            const sel = d === date;
            const dp = parts(d);
            const n = days[d]?.jobs?.length;
            return (
              <Pressable
                key={d}
                onPress={() => {
                  setDate(d);
                  onDateChange(d);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: sel }}
                accessibilityLabel={`${dp.jour} ${dp.d}, ${
                  typeof n === 'number' ? (n ? `${n} intervention${n > 1 ? 's' : ''}` : 'aucune intervention') : 'chargement'
                }`}
                style={st.day}
              >
                <Text style={[st.dayName, sel && { color: C.primary }]}>{dp.jour.slice(0, 3)}</Text>
                <View style={[st.dayNum, sel && { backgroundColor: C.primary }]}>
                  <Text style={[st.dayNumText, sel && { color: '#FFFFFF', fontWeight: '600' }]}>{dp.d}</Text>
                </View>
                <View
                  style={[
                    st.dayDot,
                    n ? { backgroundColor: sel ? C.primary : '#8E8E93' } : null,
                  ]}
                />
              </Pressable>
            );
          })}
        </View>

        {!date || !day || day.loading ? <Loading label="Chargement de la tournée…" /> : null}
        {date && day?.error ? <ErrorBox message={day.error} onRetry={() => loadDay(date)} /> : null}
        {day && !day.loading && !day.error && jobs.length === 0 ? (
          <Text style={[T.sub, { textAlign: 'center', marginTop: 40 }]}>
            Aucune intervention ce jour-là.
          </Text>
        ) : null}

        {head ? (
          <Card style={st.hero}>
            <View style={st.heroTop}>
              <Text style={[T.caption, { color: C.primary, flex: 1 }]}>
                {head.creneau} · {head.type_label}
              </Text>
              {head.priorite === 'P1' ? <Chip label="Urgent" tone="red" /> : null}
            </View>
            <Text style={st.heroName}>{head.client_nom}</Text>
            <Text style={[T.sub, { marginTop: 4 }]}>{equipementTexte(head)}</Text>
            <Text style={T.sub}>
              {head.adresse}
              {head.ville ? `, ${head.ville}` : ''}
            </Text>
            <View style={{ marginTop: 14 }}>
              <JobChips job={head} />
            </View>
            <View style={st.heroActions}>
              <Btn label="Ouvrir" onPress={() => onOpen(head)} style={{ flex: 1, minHeight: 50 }} />
              {hasCoords(head) ? (
                <Pressable
                  onPress={() => openMaps([{ lat: head.lat as number, lon: head.lon as number }])}
                  accessibilityRole="button"
                  accessibilityLabel="Y aller"
                  style={({ pressed }) => [st.navBtn, pressed && { opacity: 0.6 }]}
                >
                  <Icon name="nav" size={22} color={C.primary} />
                </Pressable>
              ) : null}
            </View>
          </Card>
        ) : null}

        {rest.length > 0 ? (
          <>
            <Text style={[T.h2, { marginTop: 28, marginBottom: 10 }]}>Ensuite</Text>
            <Card>
              {rest.map((j, i) => (
                <Pressable
                  key={j.planif_id}
                  onPress={() => onOpen(j)}
                  accessibilityRole="button"
                  style={({ pressed }) => [pressed && { opacity: 0.55 }]}
                >
                  {i > 0 ? <View style={st.sep} /> : null}
                  <View style={st.item}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 }}>
                        <Text style={st.itemMeta}>
                          {j.creneau} · {j.type_label}
                        </Text>
                        {j.priorite === 'P1' ? (
                          <Text style={[st.itemMeta, { color: C.red }]}>Urgent</Text>
                        ) : j.statut === 'en_cours' ? (
                          <Text style={[st.itemMeta, { color: C.primary }]}>En cours</Text>
                        ) : null}
                      </View>
                      <Text style={[T.headline, { marginTop: 2 }]}>{j.client_nom}</Text>
                      <Text style={[T.sub, { marginTop: 2 }]}>
                        {j.equipement ? j.equipement.type : 'Équipement non renseigné'}
                        {j.ville ? ` · ${j.ville}` : ''}
                      </Text>
                    </View>
                    <Icon name="chevron" size={16} color={C.chevron} />
                  </View>
                </Pressable>
              ))}
            </Card>
          </>
        ) : null}
      </ScrollView>

      {stops.length > 0 ? (
        <View style={st.floating} pointerEvents="box-none">
          <Pressable
            onPress={() => openMaps(stops)}
            accessibilityRole="button"
            style={({ pressed }) => [st.pill, pressed && { transform: [{ scale: 0.97 }] }]}
          >
            <Icon name="nav" size={18} color={C.primary} />
            <Text style={st.pillText}>
              Itinéraire · {stops.length} arrêt{stops.length > 1 ? 's' : ''}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 36, paddingBottom: 110 },
  header: { flexDirection: 'row', alignItems: 'flex-end' },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.avatar,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 15, fontWeight: '600', color: C.text },
  week: { flexDirection: 'row', marginTop: 20, marginBottom: 24 },
  day: { flex: 1, alignItems: 'center', gap: 6 },
  dayName: { fontSize: 13, lineHeight: 16, fontWeight: '600', color: C.sub },
  dayNum: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dayNumText: { fontSize: 19, fontWeight: '500', color: C.text },
  dayDot: { width: 5, height: 5, borderRadius: 3 },
  hero: { borderRadius: 24, padding: 20 },
  heroTop: { flexDirection: 'row', alignItems: 'center', minHeight: 26, gap: 8 },
  heroName: { marginTop: 8, fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3, color: C.text },
  heroActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  navBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: C.primaryBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: C.sep, marginLeft: 20 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 14, paddingLeft: 20, paddingRight: 16 },
  itemMeta: { fontSize: 13, lineHeight: 16, fontWeight: '600', color: C.sub },
  floating: { position: 'absolute', left: 0, right: 0, bottom: 20, alignItems: 'center' },
  pill: {
    height: 52,
    paddingHorizontal: 24,
    borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.96)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.14,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  pillText: { fontSize: 16, fontWeight: '600', color: C.primary },
});
