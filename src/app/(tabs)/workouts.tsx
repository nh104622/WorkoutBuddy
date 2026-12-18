import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { AppButton, AppCard, AppIconButton, AppPage, AppTopBar, Collapsible, ScreenTitle, SectionTitle } from '../../components/ui';
import type { WorkoutProgram } from '../../domain/training-program';
import type { WorkoutSession } from '../../domain/workout';
import { localizeMuscleGroup, useAppTheme } from '../../lib/app-theme';
import { subscribeToLocalDataChanges } from '../../lib/data-change-events';
import { loadFitnessData } from '../../lib/fitness-data';

export default function WorkoutsScreen() {
  const { theme, t, language } = useAppTheme();
  const [program, setProgram] = useState<WorkoutProgram | null>(null);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [expandedDayId, setExpandedDayId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      const data = await loadFitnessData();
      if (mounted) {
        setProgram(data.program);
        setSessions(data.sessions);
      }
    };
    void load();
    const unsubscribe = subscribeToLocalDataChanges(() => void load());
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  return (
    <AppPage>
      <AppTopBar />
      <ScreenTitle title={t('workout.title')} subtitle={t('workout.subtitle')} />
      <AppButton
        label={t('workout.recordSession')}
        icon="plus"
        onPress={() => router.push('/log-workout')}
      />

      <AppCard>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <SectionTitle>{t('workout.routine')}</SectionTitle>
          <AppIconButton name="pencil" accessibilityLabel={t('workout.editRoutine')} onPress={() => router.push({ pathname: '/welcome', params: { step: '2', edit: '1' } })} />
        </View>
        <View style={{ gap: 8 }}>
          {program?.days.map((day) => (
            <Collapsible
              key={day.id}
              title={`${t('onboarding.dayNumber', { count: day.dayNumber })} · ${day.kind === 'rest'
                ? t('onboarding.restDay')
                : day.kind === 'cardio'
                  ? t('onboarding.optionalCardio')
                  : day.focusGroups.map((group) => localizeMuscleGroup(t, group)).join(' + ')}`}
              summary={t('workout.exerciseCount', { count: program.exercises.filter((exercise) => exercise.dayId === day.id).length })}
              expanded={expandedDayId === day.id}
              onToggle={() => setExpandedDayId((current) => current === day.id ? null : day.id)}
            >
              {day.kind === 'strength' ? (
                <View style={{ alignItems: 'flex-end' }}>
                  <AppIconButton name="pencil" accessibilityLabel={t('workout.editDay')} onPress={() => router.push({ pathname: '/welcome', params: { step: '3', edit: '1', dayId: day.id } })} />
                </View>
              ) : null}
              {program.exercises.filter((exercise) => exercise.dayId === day.id).map((exercise) => (
                <Text key={exercise.id} style={{ color: theme.textSecondary, fontSize: 13 }}>
                  {exercise.exerciseName} · {exercise.sets} × {exercise.reps}
                </Text>
              ))}
            </Collapsible>
          ))}
        </View>
      </AppCard>

      <AppButton
        label={t('workout.library')}
        icon="book-open"
        variant="secondary"
        onPress={() => router.push('/exercises')}
      />

      <View style={{ gap: 12 }}>
        <SectionTitle>{t('workout.recent')}</SectionTitle>
        {sessions.length === 0 ? (
          <AppCard>
            <Text style={{ color: theme.textSecondary, lineHeight: 21 }}>{t('workout.empty')}</Text>
          </AppCard>
        ) : (
          sessions.slice(0, 4).map((session) => (
            <AppCard key={session.id} style={{ padding: 14 }}>
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 16 }}>
                {localizeMuscleGroup(t, session.day)}
              </Text>
              <Text style={{ color: theme.textSecondary }}>
                {new Date(`${session.date}T00:00:00Z`).toLocaleDateString(language)}
              </Text>
              {session.exercises[0] ? (
                <Text style={{ color: theme.textSecondary }}>
                  {session.day === 'Cardio'
                    ? `${session.exercises[0].name} · ${session.durationMinutes} ${t('workout.minutes').toLowerCase()}`
                    : `${session.exercises[0].name} · ${session.exercises[0].sets} × ${session.exercises[0].reps}`}
                </Text>
              ) : null}
            </AppCard>
          ))
        )}
      </View>
    </AppPage>
  );
}
