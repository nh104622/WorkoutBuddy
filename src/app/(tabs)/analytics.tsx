import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { AppButton, AppCard, AppPage, AppTopBar, ScreenTitle, SectionTitle } from '../../components/ui';
import {
  getConsistencySummary,
  getExerciseProgressAnalytics,
  getLatestWeight,
  getWorkoutMilestone,
  getWeightProgressSummary,
  toWorkoutHistoryEntry,
  type WeightEntry,
  type WorkoutSession,
} from '../../domain/workout';
import { useAppTheme } from '../../lib/app-theme';
import { subscribeToLocalDataChanges } from '../../lib/data-change-events';
import { loadFitnessData } from '../../lib/fitness-data';
import type { WeightUnit } from '../../domain/nutrition';
import { weightFromKilograms, weightToKilograms } from '../../domain/units';
import { getWeeklyTrainingSummaries } from '../../domain/progress';
import { formatTodayIsoDate } from '../../lib/date-utils';

export default function ProgressScreen() {
  const { theme, t } = useAppTheme();
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [weights, setWeights] = useState<WeightEntry[]>([]);
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('lb');

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      const data = await loadFitnessData();
      if (mounted) {
        setSessions(data.sessions);
        setWeights(data.weightEntries);
        setWeightUnit(data.profile.weightUnit ?? 'lb');
      }
    };
    void load();
    const unsubscribe = subscribeToLocalDataChanges(() => void load());
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const consistency = useMemo(
    () => getConsistencySummary(sessions.map(toWorkoutHistoryEntry)),
    [sessions],
  );
  const weightTrend = getWeightProgressSummary(weights);
  const latestWeight = getLatestWeight(weights);
  const milestone = getWorkoutMilestone(sessions.length);
  const weeklyTraining = useMemo(() => getWeeklyTrainingSummaries(sessions, formatTodayIsoDate()), [sessions]);
  const exerciseTrends = useMemo(() => getExerciseProgressAnalytics(sessions), [sessions]);
  const displayWeight = (value: number) =>
    Number(weightFromKilograms(weightToKilograms(value, 'lb'), weightUnit).toFixed(1));

  return (
    <AppPage>
      <AppTopBar />
      <ScreenTitle title={t('progress.title')} subtitle={t('progress.subtitle')} />

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <AppCard style={{ flex: 1 }}>
          <Text style={{ color: theme.textSecondary }}>{t('progress.weight')}</Text>
          <Text style={{ color: theme.text, fontSize: 24, fontWeight: '800' }}>
            {latestWeight === null ? '—' : `${displayWeight(latestWeight)} ${weightUnit}`}
          </Text>
          <Text style={{ color: theme.textSecondary }}>
            {latestWeight === null
              ? t('progress.noWeight')
              : `${weightTrend.delta > 0 ? '+' : ''}${displayWeight(weightTrend.delta)} ${weightUnit}`}
          </Text>
        </AppCard>
        <AppCard style={{ flex: 1 }}>
          <Text style={{ color: theme.textSecondary }}>{t('progress.consistency')}</Text>
          <Text style={{ color: theme.text, fontSize: 24, fontWeight: '800' }}>
            {consistency.score}%
          </Text>
          <Text style={{ color: theme.textSecondary }}>{consistency.completedSessions} {t('progress.sessions').toLowerCase()}</Text>
        </AppCard>
      </View>

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <AppCard style={{ flex: 1 }}>
          <Text style={{ color: theme.textSecondary }}>{t('progress.streak')}</Text>
          <Text style={{ color: theme.text, fontSize: 24, fontWeight: '800' }}>{consistency.streak}</Text>
        </AppCard>
        <AppCard style={{ flex: 1 }}>
          <Text style={{ color: theme.textSecondary }}>{t('progress.sessions')}</Text>
          <Text style={{ color: theme.text, fontSize: 24, fontWeight: '800' }}>{sessions.length}</Text>
        </AppCard>
      </View>

      <AppCard>
        <Text style={{ color: theme.text, fontWeight: '800' }}>{t('progress.achievement')}</Text>
        <Text style={{ color: theme.accent, fontSize: 18, fontWeight: '800', marginTop: 6 }}>
          {milestone.achieved === 0
            ? t('progress.firstWorkout')
            : t('progress.achievedMilestone', { count: milestone.achieved })}
        </Text>
        <Text style={{ color: theme.textSecondary, marginTop: 4 }}>
          {t('progress.nextMilestone', { count: milestone.next })}
        </Text>
        <View style={{ height: 8, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.surfaceMuted, marginTop: 10 }}>
          <View style={{ width: `${milestone.progress}%`, height: 8, backgroundColor: theme.accent }} />
        </View>
      </AppCard>

      <AppCard>
        <SectionTitle>{t('progress.weeklyTraining')}</SectionTitle>
        <Text style={{ color: theme.textSecondary }}>{t('progress.weeklyTrainingHint')}</Text>
        {weeklyTraining.map((week) => (
          <View key={week.weekStart} style={{ gap: 3, paddingVertical: 6 }}>
            <Text style={{ color: theme.text, fontWeight: '700' }}>{t('progress.weekOf', { date: week.weekStart })}</Text>
            <Text style={{ color: theme.textSecondary }}>
              {week.sessions} {t('progress.sessions').toLowerCase()} · {t('progress.volume')}: {displayWeight(week.volume)} {weightUnit}
            </Text>
          </View>
        ))}
      </AppCard>

      <AppCard>
        <SectionTitle>{t('progress.exerciseTrends')}</SectionTitle>
        <Text style={{ color: theme.textSecondary }}>{t('progress.exerciseTrendHint')}</Text>
        {exerciseTrends.length === 0 ? <Text style={{ color: theme.textSecondary }}>{t('progress.noLift')}</Text> : exerciseTrends.map((exercise) => (
          <View key={exercise.name} style={{ gap: 3, paddingVertical: 6 }}>
            <Text style={{ color: theme.text, fontWeight: '700' }}>{exercise.name}</Text>
            <Text style={{ color: theme.textSecondary }}>{t('progress.exerciseTrend', {
              latest: displayWeight(exercise.latestWeight),
              best: displayWeight(exercise.bestWeight),
              change: `${exercise.delta > 0 ? '+' : ''}${displayWeight(exercise.delta)}`,
              unit: weightUnit,
            })}</Text>
          </View>
        ))}
      </AppCard>

      <SectionTitle>{t('progress.recent')}</SectionTitle>
      {sessions.length === 0 ? (
        <AppCard>
          <Text style={{ color: theme.textSecondary, lineHeight: 21 }}>{t('progress.empty')}</Text>
        </AppCard>
      ) : (
        sessions.slice(0, 5).map((session) => {
          const firstExercise = session.exercises[0];
          return (
            <AppCard key={session.id} style={{ padding: 14 }}>
              <Text style={{ color: theme.text, fontWeight: '700' }}>
                {firstExercise?.name ?? session.day}
              </Text>
              <Text style={{ color: theme.textSecondary }}>
                {session.date}{firstExercise && session.day !== 'Cardio'
                  ? ` · ${displayWeight(firstExercise.weight)} ${weightUnit} × ${firstExercise.reps}`
                  : session.day === 'Cardio'
                    ? ` · ${session.durationMinutes} ${t('workout.minutes').toLowerCase()}`
                    : ''}
              </Text>
            </AppCard>
          );
        })
      )}

      <AppButton
        label={t('progress.logWeight')}
        icon="scale"
        variant="secondary"
        onPress={() => router.push('/weight')}
      />
      <AppButton
        label={t('progress.logMeasurements')}
        icon="ruler"
        variant="quiet"
        onPress={() => router.push('/measurements')}
      />
    </AppPage>
  );
}
