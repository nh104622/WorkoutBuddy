import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  Text,
  View,
} from 'react-native';

import { AppButton, AppCard, AppIconButton, AppInput, AppLabel, AppPage, AppText, AppTopBar, ChoiceChip, Collapsible, InlineExerciseSelect, NumberSelect, ScreenTitle } from '../components/ui';
import type { WeightUnit } from '../domain/nutrition';
import { weightFromKilograms, weightToKilograms } from '../domain/units';
import { ALL_MUSCLE_GROUPS, type MuscleGroup, type WorkoutSession } from '../domain/workout';
import { searchExercises } from '../domain/exercises';
import type { TranslationKey } from '../lib/app-messages';
import { localizeMuscleGroup, useAppTheme } from '../lib/app-theme';
import { formatTodayIsoDate } from '../lib/date-utils';
import { createRecordId } from '../lib/record-id';
import { getStoredRoutine } from '../lib/routine-storage';
import { parseExerciseName } from '../lib/text-validation';
import { addWorkoutSession, getStoredWorkoutSessions } from '../lib/workout-storage';
import { detectPersonalRecords } from '../domain/progress';
import { getStoredWorkoutTargets } from '../lib/workout-target-storage';
import { getStoredNutritionProfile } from '../lib/profile-storage';
import { getStoredWorkoutProgram } from '../lib/program-storage';

type ExerciseDraft = {
  id: string;
  day: MuscleGroup;
  name: string;
  custom: boolean;
  sets: string;
  reps: string;
  weight: string;
};

const cardioOptions = [
  'workout.cardioTreadmill',
  'workout.cardioRun',
  'workout.cardioBike',
  'workout.cardioElliptical',
  'workout.cardioRowing',
  'workout.cardioStairs',
  'workout.cardioSwimming',
  'workout.cardioJumpRope',
] as const satisfies readonly TranslationKey[];

export default function LogWorkoutScreen() {
  const { theme, t } = useAppTheme();
  const params = useLocalSearchParams<{ routineDayId?: string }>();
  const [day, setDay] = useState<MuscleGroup>('Chest');
  const [exerciseName, setExerciseName] = useState('');
  const [customExercise, setCustomExercise] = useState(false);
  const [exerciseSearch, setExerciseSearch] = useState('');
  const [sessionExercises, setSessionExercises] = useState<ExerciseDraft[]>([]);
  const [exerciseListMode, setExerciseListMode] = useState(false);
  const [expandedExerciseId, setExpandedExerciseId] = useState<string | null>(null);
  const [sets, setSets] = useState('3');
  const [reps, setReps] = useState('8');
  const [weight, setWeight] = useState('0');
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('lb');
  const [durationMinutes, setDurationMinutes] = useState('45');
  const [saving, setSaving] = useState(false);
  const isCardio = day === 'Cardio';
  const getExerciseOptions = (group: MuscleGroup) => group === 'Cardio'
    ? cardioOptions.map((key) => ({ id: key, name: t(key) })).filter((item) => item.name.toLowerCase().includes(exerciseSearch.toLowerCase()))
    : searchExercises(exerciseSearch, group)
      .filter((exercise) => exercise.category !== 'cardio' && exercise.category !== 'stretching');

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      const [routine, targets, profile] = await Promise.all([
        getStoredRoutine(),
        getStoredWorkoutTargets(),
        getStoredNutritionProfile(),
      ]);
      const program = await getStoredWorkoutProgram(routine);
      if (!mounted) {
        return;
      }
      const requestedDay = program.days.find((candidate) => candidate.id === params.routineDayId);
      const routineTargets = targets.filter((target) => target.dayId === requestedDay?.id);
      if (requestedDay?.kind === 'strength' && routineTargets.length > 0) {
        const drafts = routineTargets.map((target, index): ExerciseDraft => ({
          id: `${target.dayId}-${index}-${target.exerciseName}`,
          day: target.day,
          name: target.exerciseName,
          custom: !searchExercises(target.exerciseName, target.day)
            .some((exercise) => exercise.name === target.exerciseName),
          sets: String(target.sets),
          reps: String(target.reps),
          weight: String(Number(weightFromKilograms(
            weightToKilograms(target.weight, 'lb'),
            profile.weightUnit ?? 'lb',
          ).toFixed(1))),
        }));
        setSessionExercises(drafts);
        setExerciseListMode(true);
        setDay(drafts[0].day);
        setWeightUnit(profile.weightUnit ?? 'lb');
        return;
      }
      const initialDay = requestedDay?.focusGroups[0]
        ?? routine.find((candidate) => candidate !== 'Rest')
        ?? 'Chest';
      setDay(initialDay);
      setWeightUnit(profile.weightUnit ?? 'lb');
      const initialTarget = targets.find((target) => target.dayId === requestedDay?.id)
        ?? targets.find((target) => target.day === initialDay);
      if (initialDay === 'Cardio') {
        setExerciseName(t('workout.cardioRun'));
        setCustomExercise(false);
      } else if (initialTarget) {
        setExerciseName(initialTarget.exerciseName);
        setCustomExercise(
          !searchExercises(initialTarget.exerciseName, initialDay)
            .some((exercise) =>
              exercise.name === initialTarget.exerciseName
              && exercise.category !== 'cardio'
              && exercise.category !== 'stretching'),
        );
        setSets(String(initialTarget.sets));
        setReps(String(initialTarget.reps));
        setWeight(String(Number(weightFromKilograms(
          weightToKilograms(initialTarget.weight, 'lb'),
          profile.weightUnit ?? 'lb',
        ).toFixed(1))));
      }
    };
    void load().catch((error: unknown) => {
      console.warn('Unable to load workout starting point', error);
      Alert.alert(t('validation.saveFailed'));
    });
    return () => {
      mounted = false;
    };
  }, [params.routineDayId, t]);

  const updateDay = async (nextDay: MuscleGroup) => {
    setDay(nextDay);
    setCustomExercise(false);
    const target = (await getStoredWorkoutTargets()).find((item) => item.day === nextDay);
    const isTargetInLibrary = target
      ? searchExercises(target.exerciseName, nextDay)
        .some((exercise) =>
          exercise.name === target.exerciseName
          && exercise.category !== 'cardio'
          && exercise.category !== 'stretching')
      : false;
    setExerciseName(nextDay === 'Cardio'
      ? t('workout.cardioRun')
      : target?.exerciseName ?? '');
    setCustomExercise(Boolean(target && !isTargetInLibrary && nextDay !== 'Cardio'));
    setSets(String(target?.sets ?? 3));
    setReps(String(target?.reps ?? 8));
    const profile = await getStoredNutritionProfile();
    setWeightUnit(profile.weightUnit ?? 'lb');
    setWeight(String(target
      ? Number(weightFromKilograms(weightToKilograms(target.weight, 'lb'), profile.weightUnit ?? 'lb').toFixed(1))
      : 0));
  };

  const handleSave = async () => {
    const validExerciseName = parseExerciseName(exerciseName);
    const numericSets = Number(sets);
    const numericReps = Number(reps);
    const numericWeight = Number(weight);
    const numericDuration = Number(durationMinutes);
    const invalidDraft = sessionExercises.find((exercise) =>
      !parseExerciseName(exercise.name)
      || !Number.isFinite(Number(exercise.sets))
      || Number(exercise.sets) < 1
      || !Number.isFinite(Number(exercise.reps))
      || Number(exercise.reps) < 1
      || !Number.isFinite(Number(exercise.weight))
      || Number(exercise.weight) < 0);

    if (
      (exerciseListMode ? sessionExercises.length === 0 : !validExerciseName)
      || !Number.isFinite(numericDuration)
      || numericDuration < 1
      || (!isCardio && !exerciseListMode && (
        !Number.isFinite(numericSets)
        || numericSets < 1
        || !Number.isFinite(numericReps)
        || numericReps < 1
        || !Number.isFinite(numericWeight)
        || numericWeight < 0
      ))
      || invalidDraft
    ) {
      if (invalidDraft) {
        setExpandedExerciseId(invalidDraft.id);
      }
      Alert.alert((!exerciseListMode && customExercise && !validExerciseName)
        || sessionExercises.some((exercise) => exercise.custom && !parseExerciseName(exercise.name))
        ? t('workout.exerciseNameInvalid')
        : t('validation.required'));
      return;
    }

    setSaving(true);
    try {
      const session: WorkoutSession = {
        id: createRecordId('session'),
        date: formatTodayIsoDate(),
        day: sessionExercises[0]?.day ?? day,
        durationMinutes: numericDuration,
        exercises: sessionExercises.length > 0
          ? sessionExercises.map((exercise) => ({
            id: createRecordId('exercise'),
            name: parseExerciseName(exercise.name) ?? '',
            sets: Number(exercise.sets),
            reps: Number(exercise.reps),
            weight: weightFromKilograms(weightToKilograms(Number(exercise.weight), weightUnit), 'lb'),
          }))
          : [{
            id: createRecordId('exercise'),
            name: validExerciseName ?? '',
            sets: isCardio ? 0 : numericSets,
            reps: isCardio ? 0 : numericReps,
            weight: isCardio ? 0 : weightFromKilograms(weightToKilograms(numericWeight, weightUnit), 'lb'),
          }],
      };
      const history = await getStoredWorkoutSessions();
      await addWorkoutSession(session);
      const records = detectPersonalRecords(history, session);
      const xp = 100 + session.exercises.length * 10 + records.length * 50;
      const displayWeight = (pounds: number) =>
        Number(weightFromKilograms(weightToKilograms(pounds, 'lb'), weightUnit).toFixed(1));
      const recordLines = records.map((record) => t('workout.recordLine', {
        name: record.exerciseName,
        weight: displayWeight(record.weight),
        unit: weightUnit,
        previous: displayWeight(record.previousWeight),
      }));
      Alert.alert(
        t('workout.savedTitle', { xp }),
        records.length > 0 ? [t('workout.recordTitle'), ...recordLines].join('\n') : undefined,
      );
      router.back();
    } catch (error) {
      console.warn('Unable to save workout', error);
      Alert.alert(t('validation.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppPage keyboard>
      <AppTopBar showProfile={false} showBack />
      <ScreenTitle title={t('workout.log')} />
      <AppCard>
        {!exerciseListMode ? (
          <>
            <AppLabel>{t('workout.day')}</AppLabel>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {ALL_MUSCLE_GROUPS.filter((candidate) => candidate !== 'Rest').map((candidate) => (
                <ChoiceChip
                  key={candidate}
                  label={localizeMuscleGroup(t, candidate)}
                  selected={candidate === day}
                  onPress={() => void updateDay(candidate)}
                />
              ))}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <AppLabel>{t('workout.exercise')}</AppLabel>
              {!isCardio ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <AppIconButton name="trash-2" accessibilityLabel={t('workout.removeNamedExercise', { name: exerciseName || t('workout.exercise') })} onPress={() => {
                    setExerciseListMode(true);
                    setSessionExercises([]);
                    setExpandedExerciseId(null);
                  }} />
                  <AppIconButton name="plus" accessibilityLabel={t('workout.addExercise')} onPress={() => {
                    const id = createRecordId('exercise-draft');
                    setSessionExercises([
                      { id: createRecordId('exercise-draft'), day, name: exerciseName, custom: customExercise, sets, reps, weight },
                      { id, day, name: '', custom: false, sets: '3', reps: '8', weight: '0' },
                    ]);
                    setExerciseListMode(true);
                    setExpandedExerciseId(id);
                  }} />
                </View>
              ) : null}
            </View>
            <InlineExerciseSelect
              value={exerciseName}
              placeholder={t('workout.selectExercise')}
              searchPlaceholder={t('workout.searchExercises')}
              search={exerciseSearch}
              onSearch={setExerciseSearch}
              options={getExerciseOptions(day)}
              onSelect={(id) => {
                const option = getExerciseOptions(day).find((item) => item.id === id);
                if (option) { setExerciseName(option.name); setCustomExercise(false); }
              }}
              onCustom={isCardio ? undefined : () => { setExerciseName(''); setCustomExercise(true); }}
            />
            {customExercise ? (
              <>
                <AppLabel>{t('workout.customExerciseHint')}</AppLabel>
                <AppInput
                  value={exerciseName}
                  onChangeText={setExerciseName}
                  placeholder={t('workout.exerciseName')}
                  maxLength={80}
                  autoCapitalize="words"
                />
              </>
            ) : null}
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <AppText style={{ fontWeight: '800' }}>
                {t('workout.exerciseCount', { count: sessionExercises.length })}
              </AppText>
              <AppIconButton
                name="plus"
                accessibilityLabel={t('workout.addExercise')}
                onPress={() => {
                  const id = createRecordId('exercise-draft');
                  setSessionExercises((current) => [...current, {
                    id,
                    day,
                    name: '',
                    custom: false,
                    sets: '3',
                    reps: '8',
                    weight: '0',
                  }]);
                  setExpandedExerciseId(id);
                }}
              />
            </View>
            {sessionExercises.map((exercise) => (
              <Collapsible
                key={exercise.id}
                title={exercise.name || t('workout.selectExercise')}
                summary={`${localizeMuscleGroup(t, exercise.day)} · ${exercise.sets} × ${exercise.reps} · ${exercise.weight} ${weightUnit}`}
                expanded={expandedExerciseId === exercise.id}
                onToggle={() => setExpandedExerciseId((current) => current === exercise.id ? null : exercise.id)}
                trailing={<AppIconButton
                  name="trash-2"
                  accessibilityLabel={t('workout.removeNamedExercise', { name: exercise.name || t('workout.exercise') })}
                  onPress={() => {
                    setSessionExercises((current) => current.filter((item) => item.id !== exercise.id));
                    setExpandedExerciseId((current) => current === exercise.id ? null : current);
                  }}
                />}
              >
                <AppLabel>{localizeMuscleGroup(t, exercise.day)}</AppLabel>
                <InlineExerciseSelect
                  value={exercise.custom ? t('workout.customExercise') : exercise.name}
                  placeholder={t('workout.selectExercise')}
                  searchPlaceholder={t('workout.searchExercises')}
                  search={exerciseSearch}
                  onSearch={setExerciseSearch}
                  options={expandedExerciseId === exercise.id ? getExerciseOptions(exercise.day) : []}
                  onSelect={(id) => {
                    const option = getExerciseOptions(exercise.day).find((item) => item.id === id);
                    if (option) setSessionExercises((current) => current.map((item) =>
                      item.id === exercise.id ? { ...item, name: option.name, custom: false } : item));
                  }}
                  onCustom={() => setSessionExercises((current) => current.map((item) =>
                    item.id === exercise.id ? { ...item, name: '', custom: true } : item))}
                />
                {exercise.custom ? (
                  <>
                    <AppLabel>{t('workout.customExerciseHint')}</AppLabel>
                    <AppInput
                      value={exercise.name}
                      onChangeText={(name) => setSessionExercises((current) =>
                        current.map((item) => item.id === exercise.id ? { ...item, name } : item),
                      )}
                      maxLength={80}
                      autoCapitalize="words"
                    />
                  </>
                ) : null}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <NumberSelect label={t('workout.sets')} value={Number(exercise.sets)} max={8} onChange={(value) => setSessionExercises((current) =>
                    current.map((item) => item.id === exercise.id ? { ...item, sets: String(value) } : item))} />
                  <NumberSelect label={t('workout.reps')} value={Number(exercise.reps)} max={30} onChange={(value) => setSessionExercises((current) =>
                    current.map((item) => item.id === exercise.id ? { ...item, reps: String(value) } : item))} />
                </View>
                <AppLabel>{t('workout.weight')} ({t(weightUnit === 'lb' ? 'units.lb' : 'units.kg')})</AppLabel>
                <AppInput
                  value={exercise.weight}
                  onChangeText={(value) => setSessionExercises((current) =>
                    current.map((item) => item.id === exercise.id ? { ...item, weight: value } : item),
                  )}
                  keyboardType="decimal-pad"
                />
              </Collapsible>
            ))}
          </>
        )}
        {!isCardio && !exerciseListMode ? (
          <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <NumberSelect label={t('workout.sets')} value={Number(sets)} max={8} onChange={(value) => setSets(String(value))} />
              <NumberSelect label={t('workout.reps')} value={Number(reps)} max={30} onChange={(value) => setReps(String(value))} />
            </View>
            <AppLabel>{t('workout.weight')} ({t(weightUnit === 'lb' ? 'units.lb' : 'units.kg')})</AppLabel>
            <AppInput value={weight} onChangeText={setWeight} keyboardType="decimal-pad" />
          </>
        ) : null}
        <AppLabel>{t('workout.minutes')}</AppLabel>
        <AppInput value={durationMinutes} onChangeText={setDurationMinutes} keyboardType="number-pad" />
      </AppCard>
      <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{t('workout.logged')}</Text>
      <AppButton label={saving ? t('workout.saving') : t('workout.save')} onPress={() => void handleSave()} disabled={saving} />

    </AppPage>
  );
}
