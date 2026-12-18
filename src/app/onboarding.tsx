import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';

import { AppButton, AppCard, AppInput, AppLabel, AppPage, AppTopBar, ChoiceChip, ScreenTitle } from '../components/ui';
import {
  normalizeNutritionProfile,
  type FitnessGoal,
  type HeightUnit,
  type NutritionProfile,
  type Sex,
  type TrainingExperience,
  type WeightUnit,
} from '../domain/nutrition';
import { heightToCentimeters, weightFromKilograms, weightToKilograms } from '../domain/units';
import { useAppTheme } from '../lib/app-theme';
import { DEFAULT_PROFILE, getStoredNutritionProfile, saveNutritionProfile } from '../lib/profile-storage';

const goals: { value: FitnessGoal; key: 'profile.buildStrength' | 'profile.loseWeight' | 'profile.toneUp' | 'profile.generalFitness' }[] = [
  { value: 'build-strength', key: 'profile.buildStrength' },
  { value: 'lose-weight', key: 'profile.loseWeight' },
  { value: 'tone-up', key: 'profile.toneUp' },
  { value: 'general-fitness', key: 'profile.generalFitness' },
];

export default function ProfileScreen() {
  const { t } = useAppTheme();
  const [age, setAge] = useState(String(DEFAULT_PROFILE.age));
  const [heightCm, setHeightCm] = useState(String(DEFAULT_PROFILE.heightCm));
  const [heightFeet, setHeightFeet] = useState('5');
  const [heightInches, setHeightInches] = useState('11');
  const [weight, setWeight] = useState(String(weightFromKilograms(DEFAULT_PROFILE.weightKg, 'lb').toFixed(1)));
  const [targetWeightKg, setTargetWeightKg] = useState('');
  const [fitnessGoal, setFitnessGoal] = useState<FitnessGoal>('general-fitness');
  const [experience, setExperience] = useState<TrainingExperience>('beginner');
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('lb');
  const [heightUnit, setHeightUnit] = useState<HeightUnit>('ft-in');
  const [sex, setSex] = useState<Sex>(DEFAULT_PROFILE.sex);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let mounted = true;
    void getStoredNutritionProfile().then((profile) => {
      if (mounted) {
        setAge(String(profile.age));
        setHeightCm(String(profile.heightCm));
        setWeight(String(Number(weightFromKilograms(profile.weightKg, profile.weightUnit ?? 'lb').toFixed(1))));
        setTargetWeightKg(profile.targetWeightKg === undefined
          ? ''
          : String(Number(weightFromKilograms(profile.targetWeightKg, profile.weightUnit ?? 'lb').toFixed(1))));
        setWeightUnit(profile.weightUnit ?? 'lb');
        setHeightUnit(profile.heightUnit ?? 'ft-in');
        const totalInches = Math.round(profile.heightCm / 2.54);
        setHeightFeet(String(Math.floor(totalInches / 12)));
        setHeightInches(String(totalInches % 12));
        setExperience(profile.trainingExperience ?? 'beginner');
        setFitnessGoal(profile.fitnessGoal ?? (
          profile.goal === 'fat-loss'
            ? 'lose-weight'
            : profile.goal === 'muscle-gain'
              ? 'build-strength'
              : 'general-fitness'
        ));
        setSex(profile.sex);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSave = async () => {
    const parsedWeightKg = weightToKilograms(Number(weight), weightUnit);
    const parsedTargetWeight = targetWeightKg.trim()
      ? weightToKilograms(Number(targetWeightKg), weightUnit)
      : undefined;
    const parsedHeight = heightUnit === 'cm'
      ? Number(heightCm)
      : heightToCentimeters((Number(heightFeet) || 0) + (Number(heightInches) || 0) / 12, 'ft-in');
    if (
      !Number.isFinite(parsedWeightKg) || parsedWeightKg < 30 || parsedWeightKg > 400
      || !Number.isFinite(parsedHeight) || parsedHeight < 100 || parsedHeight > 250
      || (parsedTargetWeight !== undefined
        && (!Number.isFinite(parsedTargetWeight) || parsedTargetWeight < 30 || parsedTargetWeight > 400))
    ) {
      Alert.alert(t('onboarding.invalidProfile'));
      return;
    }

    const goal = fitnessGoal === 'build-strength'
      ? 'muscle-gain'
      : fitnessGoal === 'lose-weight'
        ? 'fat-loss'
        : 'maintenance';
    const profile: NutritionProfile = normalizeNutritionProfile({
      age: Number(age),
      heightCm: parsedHeight,
      weightKg: parsedWeightKg,
      goal,
      sex,
      fitnessGoal,
      trainingExperience: experience,
      weightUnit,
      heightUnit,
      ...(parsedTargetWeight === undefined ? {} : { targetWeightKg: parsedTargetWeight }),
    });
    setSaving(true);
    try {
      await saveNutritionProfile(profile);
    } catch (error) {
      console.warn('Unable to save fitness profile', error);
      Alert.alert(t('validation.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppPage keyboard>
      <AppTopBar showProfile={false} showBack />
      <ScreenTitle title={t('profile.title')} subtitle={t('profile.subtitle')} />
      <AppCard>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <AppLabel>{t('profile.age')}</AppLabel>
            <AppInput value={age} onChangeText={setAge} keyboardType="number-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <AppLabel>{t('profile.sex')}</AppLabel>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {([
                ['male', 'profile.male'],
                ['female', 'profile.female'],
              ] as const).map(([value, label]) => (
                <ChoiceChip key={value} label={t(label)} selected={sex === value} onPress={() => setSex(value)} />
              ))}
            </View>
          </View>
        </View>
        <AppLabel>{t('onboarding.weightUnit')}</AppLabel>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['lb', 'kg'] as const).map((unit) => (
            <ChoiceChip
              key={unit}
              label={t(unit === 'lb' ? 'units.lb' : 'units.kg')}
              selected={weightUnit === unit}
              onPress={() => {
                setWeight(String(Number(weightFromKilograms(weightToKilograms(Number(weight), weightUnit), unit).toFixed(1))));
                if (targetWeightKg.trim()) {
                  setTargetWeightKg(String(Number(weightFromKilograms(weightToKilograms(Number(targetWeightKg), weightUnit), unit).toFixed(1))));
                }
                setWeightUnit(unit);
              }}
            />
          ))}
        </View>
        <AppLabel>{t('profile.weight')} ({t(weightUnit === 'lb' ? 'units.lb' : 'units.kg')})</AppLabel>
        <AppInput value={weight} onChangeText={setWeight} keyboardType="decimal-pad" />
        <AppLabel>{t('profile.targetWeight')} ({t(weightUnit === 'lb' ? 'units.lb' : 'units.kg')})</AppLabel>
        <AppInput
          value={targetWeightKg}
          onChangeText={setTargetWeightKg}
          keyboardType="decimal-pad"
          placeholder="—"
        />
        <AppLabel>{t('onboarding.heightUnit')}</AppLabel>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['ft-in', 'cm'] as const).map((unit) => (
            <ChoiceChip
              key={unit}
              label={t(unit === 'cm' ? 'units.cm' : 'units.ftIn')}
              selected={heightUnit === unit}
              onPress={() => {
                if (unit !== heightUnit) {
                  if (unit === 'cm') {
                    setHeightCm(String(heightToCentimeters((Number(heightFeet) || 0) + (Number(heightInches) || 0) / 12, 'ft-in')));
                  } else {
                    const totalInches = Math.round(Number(heightCm) / 2.54);
                    setHeightFeet(String(Math.floor(totalInches / 12)));
                    setHeightInches(String(totalInches % 12));
                  }
                  setHeightUnit(unit);
                }
              }}
            />
          ))}
        </View>
        {heightUnit === 'cm' ? (
          <>
            <AppLabel>{t('profile.height')} ({t('units.cm')})</AppLabel>
            <AppInput value={heightCm} onChangeText={setHeightCm} keyboardType="decimal-pad" />
          </>
        ) : (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <AppLabel>{t('onboarding.heightFeet')}</AppLabel>
              <AppInput value={heightFeet} onChangeText={setHeightFeet} keyboardType="number-pad" />
            </View>
            <View style={{ flex: 1 }}>
              <AppLabel>{t('onboarding.heightInches')}</AppLabel>
              <AppInput value={heightInches} onChangeText={setHeightInches} keyboardType="number-pad" />
            </View>
          </View>
        )}
        <AppLabel>{t('onboarding.experience')}</AppLabel>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {([
            ['beginner', 'onboarding.beginner'],
            ['intermediate', 'onboarding.intermediate'],
            ['advanced', 'onboarding.advanced'],
          ] as const).map(([value, label]) => (
            <ChoiceChip
              key={value}
              label={t(label)}
              selected={experience === value}
              onPress={() => setExperience(value)}
            />
          ))}
        </View>
        <AppLabel>{t('profile.goal')}</AppLabel>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {goals.map(({ value, key }) => (
            <ChoiceChip
              key={value}
              label={t(key)}
              selected={fitnessGoal === value}
              onPress={() => setFitnessGoal(value)}
            />
          ))}
        </View>
      </AppCard>
      <AppButton label={saving ? t('common.loading') : t('profile.save')} onPress={() => void handleSave()} disabled={saving} />
    </AppPage>
  );
}
