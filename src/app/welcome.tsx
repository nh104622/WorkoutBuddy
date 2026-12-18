import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  BackHandler,
  PanResponder,
  Pressable,
  Text,
  View,
} from 'react-native';

import { AppButton, AppCard, AppInput, AppLabel, AppPage, AppText, AppTopBar, ChoiceChip, Collapsible, InlineExerciseSelect, NumberSelect, ScreenTitle } from '../components/ui';
import { searchExercises } from '../domain/exercises';
import {
  normalizeNutritionProfile,
  type FitnessGoal,
  type NutritionGoal,
  type TrainingExperience,
  type Sex,
  type WeightUnit,
  type HeightUnit,
} from '../domain/nutrition';
import {
  createWorkoutProgram,
  recommendWorkoutPrograms,
  suggestStartingWeightKg,
  type ProgramBlueprint,
  type ProgramExercise,
  type WorkoutProgram,
} from '../domain/training-program';
import type { ExerciseRecord } from '../domain/exercises';
import { DEFAULT_EQUIPMENT, HOME_ITEMS, getLimitedGroups, type EquipmentSetup, type HomeItem } from '../domain/exercise-catalog';
import { heightToCentimeters, weightFromKilograms, weightToKilograms } from '../domain/units';
import { parseExerciseName } from '../lib/text-validation';
import { localizeMuscleGroup, useAppTheme } from '../lib/app-theme';
import { getStoredNutritionProfile, saveNutritionProfile } from '../lib/profile-storage';
import { getStoredRoutine, saveRoutine } from '../lib/routine-storage';
import { getStoredWorkoutProgram, saveWorkoutProgram } from '../lib/program-storage';
import { saveWorkoutTargets } from '../lib/workout-target-storage';

const goalOptions: readonly { value: FitnessGoal; label: 'profile.buildStrength' | 'profile.loseWeight' | 'profile.toneUp' | 'profile.generalFitness' }[] = [
  { value: 'build-strength', label: 'profile.buildStrength' },
  { value: 'lose-weight', label: 'profile.loseWeight' },
  { value: 'tone-up', label: 'profile.toneUp' },
  { value: 'general-fitness', label: 'profile.generalFitness' },
];
const experienceOptions: readonly { value: TrainingExperience; label: 'onboarding.beginner' | 'onboarding.intermediate' | 'onboarding.advanced' }[] = [
  { value: 'beginner', label: 'onboarding.beginner' },
  { value: 'intermediate', label: 'onboarding.intermediate' },
  { value: 'advanced', label: 'onboarding.advanced' },
];
const programTitleKeys = {
  'full-body': 'onboarding.fullBody',
  'upper-lower': 'onboarding.upperLower',
  'chest-back-arms': 'onboarding.chestBackArms',
  'push-pull-legs': 'onboarding.pushPullLegs',
  'body-part': 'onboarding.bodyPart',
  'torso-limbs': 'onboarding.torsoLimbs',
  'hybrid': 'onboarding.hybrid',
} as const;
const accessOptions = [
  { value: 'gym', label: 'onboarding.equipment.gym' },
  { value: 'home', label: 'onboarding.equipment.home' },
] as const;
const homeItemLabels = {
  dumbbells: 'onboarding.homeItem.dumbbells',
  barbell: 'onboarding.homeItem.barbell',
  kettlebell: 'onboarding.homeItem.kettlebell',
  bands: 'onboarding.homeItem.bands',
  'pullup-bar': 'onboarding.homeItem.pullup-bar',
  bench: 'onboarding.homeItem.bench',
} as const;
const styleOptions = [
  { value: 'mixed', label: 'onboarding.style.mixed' },
  { value: 'free', label: 'onboarding.style.free' },
  { value: 'machines', label: 'onboarding.style.machines' },
] as const;
const trainingDays = [2, 3, 4, 5, 6, 7] as const;

type Step = 0 | 1 | 2 | 3;

export default function WelcomeScreen() {
  const { theme, t, completeOnboarding } = useAppTheme();
  const params = useLocalSearchParams<{ step?: string; edit?: string; dayId?: string }>();
  const isEditing = params.edit === '1';
  const [step, setStep] = useState<Step>(isEditing && params.step === '3' ? 3 : isEditing || params.step === '2' ? 2 : params.step === '1' ? 1 : 0);
  const [fitnessGoal, setFitnessGoal] = useState<FitnessGoal>('general-fitness');
  const [experience, setExperience] = useState<TrainingExperience>('beginner');
  const [sex, setSex] = useState<Sex>('male');
  const [age, setAge] = useState('');
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('lb');
  const [heightUnit, setHeightUnit] = useState<HeightUnit>('ft-in');
  const [weight, setWeight] = useState('');
  const [targetWeight, setTargetWeight] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [heightFeet, setHeightFeet] = useState('');
  const [heightInches, setHeightInches] = useState('');
  const [daysPerWeek, setDaysPerWeek] = useState<number>(3);
  const [equipment, setEquipment] = useState<EquipmentSetup>(DEFAULT_EQUIPMENT);
  const [selectedScheduleIndex, setSelectedScheduleIndex] = useState(0);
  const [program, setProgram] = useState<WorkoutProgram>(() => createWorkoutProgram(
    recommendWorkoutPrograms(3, 'beginner', 'general-fitness')[0],
    3,
    'beginner',
    'general-fitness',
  ));
  const [saving, setSaving] = useState(false);
  const [loadingProgram, setLoadingProgram] = useState(isEditing);
  const [loadFailed, setLoadFailed] = useState(false);
  const [exerciseSearch, setExerciseSearch] = useState('');
  const [showBodyStats, setShowBodyStats] = useState(false);
  const [showAllSchedules, setShowAllSchedules] = useState(false);
  const [expandedDayId, setExpandedDayId] = useState<string | null>(params.dayId ?? null);
  const [expandedExerciseId, setExpandedExerciseId] = useState<string | null>(null);
  const firstStep: Step = isEditing ? (params.step === '3' ? 3 : 2) : 0;
  const [seenStepParam, setSeenStepParam] = useState(params.step);
  if (params.step !== seenStepParam) {
    setSeenStepParam(params.step);
    if (!isEditing && params.step === '1' && step === 0) {
      setStep(1);
    }
  }

  useEffect(() => {
    if (!isEditing) {
      return;
    }
    let mounted = true;
    const load = async () => {
      const [profile, routine] = await Promise.all([
        getStoredNutritionProfile(),
        getStoredRoutine(),
      ]);
      const storedProgram = await getStoredWorkoutProgram(routine);
      if (!mounted) {
        return;
      }
      const savedGoal = profile.fitnessGoal ?? (
        profile.goal === 'fat-loss' ? 'lose-weight'
          : profile.goal === 'muscle-gain' ? 'build-strength'
            : 'general-fitness'
      );
      const storedExperience = profile.trainingExperience ?? storedProgram.experience;
      const templates = recommendWorkoutPrograms(storedProgram.daysPerWeek, storedExperience, savedGoal);
      setFitnessGoal(savedGoal);
      setExperience(storedExperience);
      setSex(profile.sex);
      setAge(String(profile.age));
      setWeightUnit(profile.weightUnit ?? 'lb');
      setHeightUnit(profile.heightUnit ?? 'ft-in');
      setWeight(String(Number(weightFromKilograms(profile.weightKg, profile.weightUnit ?? 'lb').toFixed(1))));
      setTargetWeight(profile.targetWeightKg === undefined
        ? ''
        : String(Number(weightFromKilograms(profile.targetWeightKg, profile.weightUnit ?? 'lb').toFixed(1))));
      setHeightCm(String(profile.heightCm));
      const totalInches = Math.round(profile.heightCm / 2.54);
      setHeightFeet(String(Math.floor(totalInches / 12)));
      setHeightInches(String(totalInches % 12));
      setDaysPerWeek(storedProgram.daysPerWeek);
      setEquipment(storedProgram.equipment ?? DEFAULT_EQUIPMENT);
      setSelectedScheduleIndex(Math.max(0, templates.findIndex((template) => template.type === storedProgram.type)));
      setProgram(storedProgram);
      setLoadingProgram(false);
    };
    void load().catch((error: unknown) => {
      console.warn('Unable to load workout plan for editing', error);
      setLoadFailed(true);
      Alert.alert(t('validation.saveFailed'));
    });
    return () => {
      mounted = false;
    };
  }, [isEditing, t]);

  const scheduleOptions = useMemo(
    () => recommendWorkoutPrograms(daysPerWeek, experience, fitnessGoal),
    [daysPerWeek, experience, fitnessGoal],
  );
  const canGoBack = step > firstStep;
  const goBack = useCallback(() => {
    setStep((current) => (current > firstStep ? current - 1 : current) as Step);
  }, [firstStep]);

  // Android hardware/gesture back steps through setup instead of leaving it.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!canGoBack) {
        return false;
      }
      goBack();
      return true;
    });
    return () => subscription.remove();
  }, [canGoBack, goBack]);

  const panResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_event, gesture) =>
      canGoBack && gesture.dx > 70 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
    onPanResponderRelease: (_event, gesture) => {
      if (gesture.dx > 70) {
        goBack();
      }
    },
  }), [canGoBack, goBack]);

  const getBodyWeightKg = (): number | undefined => {
    const value = weight.trim() ? weightToKilograms(Number(weight), weightUnit) : undefined;
    return value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;
  };

  const buildProgram = (
    blueprint: ProgramBlueprint,
    count: number,
    nextExperience: TrainingExperience,
    nextGoal: FitnessGoal,
    nextEquipment: EquipmentSetup = equipment,
  ) => createWorkoutProgram(blueprint, count, nextExperience, nextGoal, {
    bodyWeightKg: getBodyWeightKg(),
    sex,
    weightUnit,
    equipment: nextEquipment,
  });

  const changeEquipment = (patch: Partial<EquipmentSetup>) => {
    const next = { ...equipment, ...patch };
    setEquipment(next);
    setProgram(buildProgram(
      scheduleOptions[selectedScheduleIndex] ?? scheduleOptions[0],
      daysPerWeek,
      experience,
      fitnessGoal,
      next,
    ));
  };

  const toggleHomeItem = (item: HomeItem) => {
    changeEquipment({
      items: equipment.items.includes(item)
        ? equipment.items.filter((value) => value !== item)
        : [...equipment.items, item],
    });
  };

  const limitedGroups = equipment.access === 'home' ? getLimitedGroups(equipment) : [];

  const changeGoal = (nextGoal: FitnessGoal) => {
    const nextOptions = recommendWorkoutPrograms(daysPerWeek, experience, nextGoal);
    setFitnessGoal(nextGoal);
    setProgram(buildProgram(nextOptions[selectedScheduleIndex] ?? nextOptions[0], daysPerWeek, experience, nextGoal));
  };

  const changeExperience = (nextExperience: TrainingExperience) => {
    const nextOptions = recommendWorkoutPrograms(daysPerWeek, nextExperience, fitnessGoal);
    setExperience(nextExperience);
    setSelectedScheduleIndex(0);
    setProgram(buildProgram(nextOptions[0], daysPerWeek, nextExperience, fitnessGoal));
  };

  const chooseDayCount = (count: number) => {
    const nextOptions = recommendWorkoutPrograms(count, experience, fitnessGoal);
    setDaysPerWeek(count);
    setSelectedScheduleIndex(0);
    setProgram(buildProgram(nextOptions[0], count, experience, fitnessGoal));
  };

  const chooseSchedule = (index: number) => {
    setSelectedScheduleIndex(index);
    setProgram(buildProgram(scheduleOptions[index], daysPerWeek, experience, fitnessGoal));
  };

  const continueFromBaseline = () => {
    // Body weight drives the suggested starting loads, so rebuild with the final values.
    if (!isEditing) {
      setProgram(buildProgram(scheduleOptions[selectedScheduleIndex], daysPerWeek, experience, fitnessGoal));
    }
    setStep(2);
  };

  const pickExercise = (exerciseId: string, record: ExerciseRecord) => {
    const target = program.exercises.find((exercise) => exercise.id === exerciseId);
    if (!target) {
      return;
    }
    updateExercise(exerciseId, {
      exerciseName: record.name,
      custom: false,
      weightKg: suggestStartingWeightKg(record, target.muscleGroup, {
        bodyWeightKg: getBodyWeightKg(),
        sex,
        experience,
        weightUnit,
      }),
    });
  };

  const updateExercise = (id: string, patch: Partial<ProgramExercise>) => {
    setProgram((current) => ({
      ...current,
      exercises: current.exercises.map((exercise) =>
        exercise.id === id ? { ...exercise, ...patch } : exercise,
      ),
    }));
  };

  const getEnteredHeightCm = (): number | undefined => {
    if (heightUnit === 'cm') {
      return heightCm.trim() ? Number(heightCm) : undefined;
    }
    if (!heightFeet.trim() && !heightInches.trim()) {
      return undefined;
    }
    const feet = Number(heightFeet) || 0;
    const inches = Number(heightInches) || 0;
    return heightToCentimeters(feet + inches / 12, 'ft-in');
  };

  const changeWeightUnit = (unit: WeightUnit) => {
    if (unit !== weightUnit) {
      if (weight.trim()) {
        setWeight(String(Number(weightFromKilograms(weightToKilograms(Number(weight), weightUnit), unit).toFixed(1))));
      }
      if (targetWeight.trim()) {
        setTargetWeight(String(Number(weightFromKilograms(weightToKilograms(Number(targetWeight), weightUnit), unit).toFixed(1))));
      }
      setWeightUnit(unit);
    }
  };

  const changeHeightUnit = (unit: HeightUnit) => {
    if (unit === heightUnit) {
      return;
    }
    const currentCm = getEnteredHeightCm();
    if (currentCm !== undefined) {
      if (unit === 'cm') {
        setHeightCm(String(Math.round(currentCm * 10) / 10));
      } else {
        const totalInches = Math.round(currentCm / 2.54);
        setHeightFeet(String(Math.floor(totalInches / 12)));
        setHeightInches(String(totalInches % 12));
      }
    }
    setHeightUnit(unit);
  };

  const finish = async (saveExercises = true, includeProfile = true) => {
    const enteredWeightKg = weight.trim() ? weightToKilograms(Number(weight), weightUnit) : undefined;
    const enteredTargetKg = targetWeight.trim() ? weightToKilograms(Number(targetWeight), weightUnit) : undefined;
    const enteredHeight = getEnteredHeightCm();
    const enteredAge = age.trim() ? Number(age) : undefined;
    const invalidExercise = saveExercises ? program.exercises.find((exercise) =>
      exercise.sets < 1 || exercise.sets > 8
      || exercise.reps < 1 || exercise.reps > 30
      || exercise.weightKg < 0
      || (exercise.custom && !parseExerciseName(exercise.exerciseName))) : undefined;
    if (
      (enteredAge !== undefined && (!Number.isInteger(enteredAge) || enteredAge < 13 || enteredAge > 100))
      || (enteredWeightKg !== undefined && (!Number.isFinite(enteredWeightKg) || enteredWeightKg < 30 || enteredWeightKg > 400))
      || (enteredTargetKg !== undefined && (!Number.isFinite(enteredTargetKg) || enteredTargetKg < 30 || enteredTargetKg > 400))
      || (enteredHeight !== undefined && (!Number.isFinite(enteredHeight) || enteredHeight < 100 || enteredHeight > 250))
      || invalidExercise
    ) {
      if (invalidExercise) {
        setExpandedDayId(invalidExercise.dayId);
        setExpandedExerciseId(invalidExercise.id);
      }
      Alert.alert(t('onboarding.invalidProfile'));
      return;
    }

    setSaving(true);
    try {
      if (includeProfile) {
        const profile = await getStoredNutritionProfile();
        const nutritionGoal: NutritionGoal = fitnessGoal === 'build-strength'
          ? 'muscle-gain'
          : fitnessGoal === 'lose-weight'
            ? 'fat-loss'
            : 'maintenance';
        await saveNutritionProfile(normalizeNutritionProfile({
          ...profile,
          fitnessGoal,
          trainingExperience: experience,
          sex,
          ...(enteredAge !== undefined ? { age: enteredAge } : {}),
          weightUnit,
          heightUnit,
          goal: nutritionGoal,
          ...(enteredWeightKg !== undefined ? { weightKg: enteredWeightKg } : {}),
          ...(enteredTargetKg !== undefined ? { targetWeightKg: enteredTargetKg } : {}),
          ...(enteredHeight !== undefined ? { heightCm: enteredHeight } : {}),
        }));
      }

      const selectedProgram = saveExercises
        ? program
        : { ...program, exercises: [] };
      const scheduleGroups = [...new Set(selectedProgram.days
        .filter((day) => day.kind === 'strength')
        .flatMap((day) => day.focusGroups))];
      await saveRoutine([...scheduleGroups, 'Rest']);
      await saveWorkoutProgram(selectedProgram);
      const targets = selectedProgram.exercises.map((exercise) => ({
        day: exercise.muscleGroup,
        dayId: exercise.dayId,
        exerciseName: exercise.custom
          ? parseExerciseName(exercise.exerciseName) ?? ''
          : exercise.exerciseName,
        sets: exercise.sets,
        reps: exercise.reps,
        weight: weightFromKilograms(exercise.weightKg, 'lb'),
      }));
      await saveWorkoutTargets(targets);
      if (isEditing) {
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/routine');
        }
      } else {
        await completeOnboarding();
        router.replace('/');
      }
    } catch (error) {
      console.warn('Unable to finish Workout Buddy setup', error);
      Alert.alert(t('validation.saveFailed'));
      setSaving(false);
    }
  };

  const title = isEditing
    ? t(step === 2 ? 'workout.editRoutine' : 'workout.editExercises')
    : step === 0
    ? t('onboarding.welcome')
    : step === 1
      ? t('onboarding.goalTitle')
      : step === 2
        ? t('onboarding.routineTitle')
        : t('onboarding.exercisesTitle');

  if (loadingProgram) {
    return (
      <AppPage>
        <AppTopBar showProfile={false} showBack onBack={() => router.back()} />
        <AppText>{t(loadFailed ? 'validation.saveFailed' : 'common.loading')}</AppText>
      </AppPage>
    );
  }

  return (
    <View style={{ flex: 1 }} {...panResponder.panHandlers}>
      <Stack.Screen options={{ gestureEnabled: !canGoBack }} />
      <AppPage keyboard>
        <AppTopBar showProfile={false} showBack={canGoBack || isEditing} onBack={canGoBack ? goBack : () => {
          if (router.canGoBack()) router.back();
          else router.replace('/routine');
        }} />
        {!isEditing ? <View style={{ flexDirection: 'row', gap: 6 }}>
          {[0, 1, 2, 3].map((index) => (
            <View
              key={index}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 2,
                backgroundColor: index <= step ? theme.accent : theme.border,
              }}
            />
          ))}
        </View> : null}
        <ScreenTitle
          eyebrow={isEditing ? undefined : `${step + 1} / 4`}
          title={title}
          subtitle={isEditing
            ? t(step === 2 ? 'workout.editRoutineSubtitle' : 'workout.editExercisesSubtitle')
            : step === 0
            ? t('onboarding.intro')
            : step === 1
              ? t('onboarding.goalSubtitle')
              : step === 2
                ? t('onboarding.routineSubtitle')
                : t('onboarding.exercisesSubtitle')}
        />

        {step === 0 ? (
          <AppCard>
            <AppButton label={t('onboarding.getStarted')} onPress={() => setStep(1)} />
            <AppButton
              label={t('onboarding.haveAccount')}
              icon="user-round"
              variant="secondary"
              onPress={() => router.push({ pathname: '/account', params: { next: 'welcome' } })}
            />
            <AppButton label={t('onboarding.skip')} variant="quiet" onPress={() => void finish(true, false)} disabled={saving} />
          </AppCard>
        ) : null}

        {step === 1 ? (
          <>
            <AppCard>
              <AppLabel>{t('profile.goal')}</AppLabel>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {goalOptions.map(({ value, label }) => (
                  <ChoiceChip
                    key={value}
                    label={t(label)}
                    selected={fitnessGoal === value}
                    onPress={() => changeGoal(value)}
                  />
                ))}
              </View>
              <AppLabel>{t('onboarding.experience')}</AppLabel>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {experienceOptions.map(({ value, label }) => (
                  <ChoiceChip
                    key={value}
                    label={t(label)}
                    selected={experience === value}
                    onPress={() => changeExperience(value)}
                  />
                ))}
              </View>
            </AppCard>
            <AppCard>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showBodyStats }}
                onPress={() => setShowBodyStats((value) => !value)}
                style={{ gap: 4 }}
              >
                <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>
                  {t('onboarding.moreAboutYou')} {showBodyStats ? '⌃' : '⌄'}
                </Text>
                <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 18 }}>
                  {t('onboarding.moreAboutYouHint')}
                </Text>
              </Pressable>
              {showBodyStats ? (
              <>
              <AppLabel>{t('profile.sex')}</AppLabel>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['male', 'female'] as const).map((value) => (
                  <ChoiceChip
                    key={value}
                    label={t(value === 'male' ? 'profile.male' : 'profile.female')}
                    selected={sex === value}
                    onPress={() => setSex(value)}
                  />
                ))}
              </View>
              <AppLabel>{t('profile.age')}</AppLabel>
              <AppInput value={age} onChangeText={setAge} keyboardType="number-pad" placeholder="—" maxLength={3} />
              <AppLabel>{t('onboarding.weightUnit')}</AppLabel>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['lb', 'kg'] as const).map((unit) => (
                  <ChoiceChip
                    key={unit}
                    label={t(unit === 'lb' ? 'units.lb' : 'units.kg')}
                    selected={weightUnit === unit}
                    onPress={() => changeWeightUnit(unit)}
                  />
                ))}
              </View>
              <AppLabel>{t('onboarding.currentWeight')} ({t(weightUnit === 'lb' ? 'units.lb' : 'units.kg')})</AppLabel>
              <AppInput value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder="—" />
              <AppLabel>{t('onboarding.targetWeight')} ({t(weightUnit === 'lb' ? 'units.lb' : 'units.kg')})</AppLabel>
              <AppInput value={targetWeight} onChangeText={setTargetWeight} keyboardType="decimal-pad" placeholder="—" />
              <AppLabel>{t('onboarding.heightUnit')}</AppLabel>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['ft-in', 'cm'] as const).map((unit) => (
                  <ChoiceChip
                    key={unit}
                    label={t(unit === 'cm' ? 'units.cm' : 'units.ftIn')}
                    selected={heightUnit === unit}
                    onPress={() => changeHeightUnit(unit)}
                  />
                ))}
              </View>
              {heightUnit === 'cm' ? (
                <>
                  <AppLabel>{t('onboarding.height')} ({t('units.cm')})</AppLabel>
                  <AppInput value={heightCm} onChangeText={setHeightCm} keyboardType="decimal-pad" placeholder="—" />
                </>
              ) : (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <AppLabel>{t('onboarding.heightFeet')}</AppLabel>
                    <AppInput value={heightFeet} onChangeText={setHeightFeet} keyboardType="number-pad" placeholder="—" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppLabel>{t('onboarding.heightInches')}</AppLabel>
                    <AppInput value={heightInches} onChangeText={setHeightInches} keyboardType="number-pad" placeholder="—" />
                  </View>
                </View>
              )}
              </>
              ) : null}
            </AppCard>
            <AppButton label={t('common.next')} onPress={continueFromBaseline} />
            <AppButton
              label={t('onboarding.goalSkip')}
              variant="quiet"
              onPress={() => {
                setFitnessGoal('general-fitness');
                setExperience('beginner');
                setWeight('');
                setTargetWeight('');
                setHeightCm('');
                setHeightFeet('');
                setHeightInches('');
                setDaysPerWeek(3);
                setSelectedScheduleIndex(0);
                setProgram(createWorkoutProgram(
                  recommendWorkoutPrograms(3, 'beginner', 'general-fitness')[0],
                  3,
                  'beginner',
                  'general-fitness',
                ));
                setStep(2);
              }}
            />
          </>
        ) : null}

        {step === 2 ? (
          <>
            <AppCard>
              <Text style={{ color: theme.accent, fontSize: 13, fontWeight: '700' }}>
                {t('onboarding.scheduleBecause', {
                  goal: t(goalOptions.find((option) => option.value === fitnessGoal)?.label ?? 'profile.generalFitness'),
                  level: t(experienceOptions.find((option) => option.value === experience)?.label ?? 'onboarding.beginner'),
                })}
              </Text>
              <AppLabel>{t('onboarding.equipmentTitle')}</AppLabel>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {accessOptions.map(({ value, label }) => (
                  <ChoiceChip
                    key={value}
                    label={t(label)}
                    selected={equipment.access === value}
                    onPress={() => changeEquipment({ access: value })}
                  />
                ))}
              </View>
              {equipment.access === 'home' ? (
                <>
                  <AppLabel>{t('onboarding.homeItemsTitle')}</AppLabel>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {HOME_ITEMS.map((item) => (
                      <ChoiceChip
                        key={item}
                        label={t(homeItemLabels[item])}
                        selected={equipment.items.includes(item)}
                        onPress={() => toggleHomeItem(item)}
                      />
                    ))}
                  </View>
                  <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 18 }}>
                    {t('onboarding.homeItemsHint')}
                  </Text>
                  {limitedGroups.length > 0 ? (
                    <Text style={{ color: theme.accent, fontSize: 13, lineHeight: 18 }}>
                      {t('onboarding.limitedGear', {
                        groups: limitedGroups.map((group) => localizeMuscleGroup(t, group)).join(', '),
                      })}
                    </Text>
                  ) : null}
                </>
              ) : null}
              {equipment.access === 'gym' ? (
                <>
                  <AppLabel>{t('onboarding.styleTitle')}</AppLabel>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {styleOptions.map(({ value, label }) => (
                      <ChoiceChip
                        key={value}
                        label={t(label)}
                        selected={equipment.style === value}
                        onPress={() => changeEquipment({ style: value })}
                      />
                    ))}
                  </View>
                </>
              ) : null}
              <AppLabel>{t('onboarding.trainingDays', { count: daysPerWeek })}</AppLabel>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {trainingDays.map((count) => (
                  <ChoiceChip
                    key={count}
                    label={String(count)}
                    selected={daysPerWeek === count}
                    onPress={() => chooseDayCount(count)}
                  />
                ))}
              </View>
              {scheduleOptions.map((schedule, index) => (showAllSchedules || index === selectedScheduleIndex) ? (
                <Pressable
                  key={`${schedule.type}-${index}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedScheduleIndex === index }}
                  onPress={() => chooseSchedule(index)}
                  style={{
                    padding: 14,
                    gap: 8,
                    borderWidth: 1,
                    borderColor: selectedScheduleIndex === index ? theme.accent : theme.border,
                    borderRadius: 14,
                    backgroundColor: selectedScheduleIndex === index ? theme.accentSoft : theme.surfaceMuted,
                  }}
                >
                  <Text style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>
                    {t(index === 0 ? 'onboarding.scheduleRecommended' : 'onboarding.scheduleAlternative')}
                    {' · '}
                    {t(programTitleKeys[schedule.type])}
                  </Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 18 }}>
                    {t(`onboarding.scheduleDesc.${schedule.type}` as const)}
                  </Text>
                  {selectedScheduleIndex === index ? schedule.days.map((day, dayIndex) => (
                    <Text key={dayIndex} style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 19 }}>
                      {t('onboarding.dayNumber', { count: dayIndex + 1 })}: {
                        day.kind === 'rest'
                          ? t('onboarding.restDay')
                          : day.kind === 'cardio'
                            ? t('onboarding.optionalCardio')
                            : day.focusGroups.map((group) => localizeMuscleGroup(t, group)).join(' + ')
                      }
                    </Text>
                  )) : null}
                </Pressable>
              ) : null)}
              {scheduleOptions.length > 1 ? (
                <AppButton
                  label={t(showAllSchedules ? 'onboarding.hideOptions' : 'onboarding.showOptions')}
                  variant="quiet"
                  onPress={() => setShowAllSchedules((value) => !value)}
                />
              ) : null}
            </AppCard>
            <AppText>{t('onboarding.scheduleGuidance')}</AppText>
            <AppButton label={t('common.next')} onPress={() => setStep(3)} />
          </>
        ) : null}

        {step === 3 ? (
          <>
            <AppText>{t(isEditing ? 'workout.editReviewHint' : 'onboarding.reviewHint')}</AppText>
            <AppButton
              label={saving || loadingProgram ? t('common.loading') : t(isEditing ? 'common.save' : 'onboarding.saveFinish')}
              onPress={() => void finish()}
              disabled={saving || loadingProgram}
            />
            {program.days.filter((day) => day.kind === 'strength').map((day) => (
              <AppCard key={day.id}>
                <Collapsible
                  title={`${t('onboarding.dayNumber', { count: day.dayNumber })} · ${day.focusGroups.map((group) => localizeMuscleGroup(t, group)).join(' + ')}`}
                  summary={t('workout.exerciseCount', { count: program.exercises.filter((exercise) => exercise.dayId === day.id).length })}
                  expanded={expandedDayId === day.id}
                  onToggle={() => {
                    setExpandedDayId((current) => current === day.id ? null : day.id);
                    setExpandedExerciseId(null);
                  }}
                >
                {program.exercises.filter((exercise) => exercise.dayId === day.id).map((exercise) => (
                  <Collapsible
                    key={exercise.id}
                    title={exercise.exerciseName || t('onboarding.selectExercise')}
                    summary={`${localizeMuscleGroup(t, exercise.muscleGroup)} · ${exercise.sets} × ${exercise.reps} · ${Number(weightFromKilograms(exercise.weightKg, weightUnit).toFixed(1))} ${weightUnit}`}
                    expanded={expandedExerciseId === exercise.id}
                    onToggle={() => setExpandedExerciseId((current) => current === exercise.id ? null : exercise.id)}
                  >
                    <AppLabel>{localizeMuscleGroup(t, exercise.muscleGroup)}</AppLabel>
                    <InlineExerciseSelect
                      value={exercise.custom ? t('onboarding.customExercise') : exercise.exerciseName}
                      placeholder={t('onboarding.selectExercise')}
                      searchPlaceholder={t('onboarding.searchExercises')}
                      search={exerciseSearch}
                      onSearch={setExerciseSearch}
                      options={expandedExerciseId === exercise.id ? searchExercises(exerciseSearch, exercise.muscleGroup) : []}
                      onSelect={(id) => {
                        const record = searchExercises(exerciseSearch, exercise.muscleGroup).find((item) => item.id === id);
                        if (record) pickExercise(exercise.id, record);
                      }}
                      onCustom={() => updateExercise(exercise.id, { exerciseName: '', custom: true })}
                    />
                    {exercise.custom ? (
                      <>
                        <AppLabel>{t('onboarding.customExerciseHint')}</AppLabel>
                        <AppInput
                          value={exercise.exerciseName}
                          onChangeText={(exerciseName) => updateExercise(exercise.id, { exerciseName })}
                          maxLength={80}
                          autoCapitalize="words"
                        />
                      </>
                    ) : null}
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <NumberSelect label={t('onboarding.sets')} value={exercise.sets} max={8} onChange={(sets) => updateExercise(exercise.id, { sets })} />
                      <NumberSelect label={t('onboarding.reps')} value={exercise.reps} max={30} onChange={(reps) => updateExercise(exercise.id, { reps })} />
                    </View>
                    <AppLabel>{t('onboarding.startingWeight')} ({t(weightUnit === 'lb' ? 'units.lb' : 'units.kg')})</AppLabel>
                    <AppInput
                      value={String(Number(weightFromKilograms(exercise.weightKg, weightUnit).toFixed(1)))}
                      onChangeText={(value) => updateExercise(exercise.id, {
                        weightKg: weightToKilograms(Number(value) || 0, weightUnit),
                      })}
                      keyboardType="decimal-pad"
                    />
                  </Collapsible>
                ))}
                </Collapsible>
              </AppCard>
            ))}
            <AppText>{t('onboarding.startingWeightHint')}</AppText>
            <AppText>{t('onboarding.progressTip')}</AppText>
            <AppButton
              label={t(isEditing ? 'common.cancel' : 'onboarding.skipTargets')}
              variant="quiet"
              onPress={() => {
                if (isEditing) {
                  router.back();
                } else {
                  void finish(false);
                }
              }}
              disabled={saving}
            />
          </>
        ) : null}

      </AppPage>
    </View>
  );
}
