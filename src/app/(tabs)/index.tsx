import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { AppButton, AppCard, AppPage, AppTopBar, ScreenTitle, SectionTitle } from '../../components/ui';
import type { WorkoutProgram } from '../../domain/training-program';
import type { WorkoutSession } from '../../domain/workout';
import { localizeMuscleGroup, useAppTheme } from '../../lib/app-theme';
import { formatTodayIsoDate } from '../../lib/date-utils';
import { subscribeToLocalDataChanges } from '../../lib/data-change-events';
import { loadFitnessData } from '../../lib/fitness-data';
import { getWeeklyGoalProgress, getWeeklyTrainingSummaries } from '../../domain/progress';
import type { WeightUnit } from '../../domain/nutrition';
import { weightFromKilograms, weightToKilograms } from '../../domain/units';

function ProgressCard({ sessions, weeklyTarget, weightUnit }: { sessions: WorkoutSession[]; weeklyTarget: number; weightUnit: WeightUnit }) {
  const { theme, t } = useAppTheme();
  const today = formatTodayIsoDate();
  const weeklyGoal = getWeeklyGoalProgress(sessions, weeklyTarget, today);
  const week = getWeeklyTrainingSummaries(sessions, today, 1)[0];
  const volume = Number(weightFromKilograms(weightToKilograms(week.volume, 'lb'), weightUnit).toFixed(1));
  const percent = Math.min(100, Math.round((weeklyGoal.completed / weeklyGoal.target) * 100));

  return (
    <AppCard>
      <Text style={{ color: theme.text, fontSize: 20, fontWeight: '800' }}>{t('today.weeklyProgress')}</Text>
      <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>
        {t('today.weeklyDays', { done: weeklyGoal.completed, target: weeklyGoal.target })}
      </Text>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }} style={{ height: 8, borderRadius: 4, backgroundColor: theme.surfaceMuted, overflow: 'hidden' }}>
        <View style={{ width: `${percent}%`, height: 8, backgroundColor: theme.accent }} />
      </View>
      <Text style={{ color: theme.textSecondary, lineHeight: 20 }}>
        {weeklyGoal.met ? t('today.weekGoalMet') : t('today.weeklyRemaining', { count: weeklyGoal.target - weeklyGoal.completed })}
      </Text>
      <Text style={{ color: theme.textSecondary, lineHeight: 20 }}>
        {t('today.weeklyDetails', { count: week.sessions, volume, unit: weightUnit })}
      </Text>
      <AppButton label={t('today.viewProgress')} variant="quiet" icon="chart-no-axes-column-increasing" onPress={() => router.push('/analytics')} />
    </AppCard>
  );
}

export default function TodayScreen() {
  const { theme, t } = useAppTheme();
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [program, setProgram] = useState<WorkoutProgram | null>(null);
  const [todayMeals, setTodayMeals] = useState(0);
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('lb');

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      const data = await loadFitnessData();
      if (!mounted) {
        return;
      }
      setSessions(data.sessions);
      setProgram(data.program);
      setWeightUnit(data.profile.weightUnit ?? 'lb');
      setTodayMeals(data.foodEntries.filter((entry) => entry.date === formatTodayIsoDate()).length);
    };
    void load();
    const unsubscribe = subscribeToLocalDataChanges(() => void load());
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const dayIndex = (new Date().getDay() + 6) % 7;
  const plannedDay = program?.days[dayIndex];
  const plannedExercises = plannedDay
    ? program?.exercises.filter((exercise) => exercise.dayId === plannedDay.id) ?? []
    : [];
  const todaySessions = sessions.filter((session) => session.date === formatTodayIsoDate()).length;
  const isRestDay = plannedDay?.kind === 'rest';
  const isCardioDay = plannedDay?.kind === 'cardio';
  const plannedTitle = isRestDay
    ? t('today.restDay')
    : isCardioDay
      ? t('onboarding.optionalCardio')
      : plannedDay?.focusGroups.map((group) => localizeMuscleGroup(t, group)).join(' + ')
        ?? t('today.recommendationEmpty');

  return (
    <AppPage>
      <AppTopBar />
      <ScreenTitle title={t('today.greeting')} subtitle={t('today.subtitle')} />

      <AppCard style={{ backgroundColor: theme.accentSoft, borderColor: theme.accentSoft }}>
        <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 }}>
          {t('today.nextWorkout')}
        </Text>
        <Text style={{ color: theme.text, fontSize: 25, fontWeight: '800' }}>
          {plannedTitle}
        </Text>
        <Text style={{ color: theme.textSecondary, fontSize: 15, lineHeight: 21 }}>
          {isRestDay ? t('today.restDescription') : t('today.recommendation')}
        </Text>
        {!isRestDay && !isCardioDay && plannedExercises.length > 0 ? (
          <Text style={{ color: theme.text, fontSize: 14, lineHeight: 21 }}>
            {plannedExercises.slice(0, 3).map((exercise) => exercise.exerciseName).join(' · ')}
          </Text>
        ) : null}
        <AppButton
          label={t('today.startWorkout')}
          icon="dumbbell"
          onPress={() => router.push({
            pathname: '/log-workout',
            ...(plannedDay ? { params: { routineDayId: plannedDay.id } } : {}),
          })}
        />
      </AppCard>

      <ProgressCard sessions={sessions} weeklyTarget={program?.daysPerWeek ?? 3} weightUnit={weightUnit} />

      <View style={{ gap: 12 }}>
        <SectionTitle>{t('today.todaySummary')}</SectionTitle>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <AppCard style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ color: theme.text, fontSize: 24, fontWeight: '800' }}>{todaySessions}</Text>
            <Text style={{ color: theme.textSecondary }}>{t('today.workouts')}</Text>
          </AppCard>
          <AppCard style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ color: theme.text, fontSize: 24, fontWeight: '800' }}>{todayMeals}</Text>
            <Text style={{ color: theme.textSecondary }}>{t('today.meals')}</Text>
          </AppCard>
        </View>
      </View>

      <AppButton
        label={t('today.logMeal')}
        icon="utensils"
        variant="secondary"
        onPress={() => router.push('/nutrition')}
      />
    </AppPage>
  );
}
