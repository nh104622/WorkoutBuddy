import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AppCard, AppIconButton, AppPage, AppTopBar, AppText, Collapsible, ScreenTitle } from '../components/ui';
import type { WorkoutProgram } from '../domain/training-program';
import { localizeMuscleGroup, useAppTheme } from '../lib/app-theme';
import { getStoredRoutine } from '../lib/routine-storage';
import { getStoredWorkoutProgram } from '../lib/program-storage';
import { subscribeToLocalDataChanges } from '../lib/data-change-events';

export default function RoutineScreen() {
  const { t } = useAppTheme();
  const [program, setProgram] = useState<WorkoutProgram | null>(null);
  const [expandedDayId, setExpandedDayId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      const routine = await getStoredRoutine();
      const storedProgram = await getStoredWorkoutProgram(routine);
      if (mounted) {
        setProgram(storedProgram);
      }
    };
    void load().catch((error: unknown) => {
      console.warn('Unable to load workout program', error);
    });
    const unsubscribe = subscribeToLocalDataChanges(() => {
      void load().catch((error: unknown) => console.warn('Unable to load workout program', error));
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  return (
    <AppPage>
      <AppTopBar showProfile={false} showBack />
      <ScreenTitle
        title={t('routine.title')}
        subtitle={t('routine.subtitle')}
        trailing={<AppIconButton name="pencil" accessibilityLabel={t('workout.editRoutine')} onPress={() => router.push({ pathname: '/welcome', params: { step: '2', edit: '1' } })} />}
      />
      {program?.days.map((day) => (
        <AppCard key={day.id}>
          <Collapsible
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
              <AppText key={exercise.id} style={{ fontSize: 14 }}>
                {exercise.exerciseName} · {exercise.sets} × {exercise.reps}
              </AppText>
            ))}
          </Collapsible>
        </AppCard>
      ))}
    </AppPage>
  );
}
