import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';

import { AppButton, AppCard, AppInput, AppLabel, AppPage, AppTopBar, ScreenTitle, ChoiceChip } from '../components/ui';
import type { WeightEntry } from '../domain/workout';
import type { WeightUnit } from '../domain/nutrition';
import { weightFromKilograms, weightToKilograms } from '../domain/units';
import { useAppTheme } from '../lib/app-theme';
import { formatTodayIsoDate } from '../lib/date-utils';
import { createRecordId } from '../lib/record-id';
import { addWeightEntry } from '../lib/weight-storage';
import { getStoredNutritionProfile } from '../lib/profile-storage';

export default function WeightScreen() {
  const { t } = useAppTheme();
  const [weight, setWeight] = useState('');
  const [unit, setUnit] = useState<WeightUnit>('lb');
  const [date, setDate] = useState(formatTodayIsoDate());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let mounted = true;
    void getStoredNutritionProfile().then((profile) => {
      if (mounted) {
        setUnit(profile.weightUnit ?? 'lb');
      }
    }).catch((error: unknown) => {
      console.warn('Unable to load weight unit preference', error);
      Alert.alert(t('validation.saveFailed'));
    });
    return () => {
      mounted = false;
    };
  }, [t]);

  const handleSave = async () => {
    const numericWeight = Number(weight);
    if (!Number.isFinite(numericWeight) || numericWeight <= 0) {
      Alert.alert(t('validation.required'));
      return;
    }
    setSaving(true);
    try {
      const entry: WeightEntry = {
        id: createRecordId('weight'),
        date,
        weight: Number(weightFromKilograms(weightToKilograms(numericWeight, unit), 'lb').toFixed(2)),
        note: notes.trim() || undefined,
      };
      await addWeightEntry(entry);
      router.back();
    } catch (error) {
      console.warn('Unable to save weight entry', error);
      Alert.alert(t('validation.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppPage keyboard>
      <AppTopBar showProfile={false} showBack />
      <ScreenTitle title={t('weight.title')} subtitle={t('weight.subtitle')} />
      <AppCard>
        <AppLabel>{t('weight.date')}</AppLabel>
        <AppInput value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" />
        <AppLabel>{t('onboarding.weightUnit')}</AppLabel>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['lb', 'kg'] as const).map((nextUnit) => (
            <ChoiceChip
              key={nextUnit}
              label={t(nextUnit === 'lb' ? 'units.lb' : 'units.kg')}
              selected={unit === nextUnit}
              onPress={() => {
                if (weight.trim() && Number.isFinite(Number(weight))) {
                  setWeight(String(Number(weightFromKilograms(
                    weightToKilograms(Number(weight), unit),
                    nextUnit,
                  ).toFixed(1))));
                }
                setUnit(nextUnit);
              }}
            />
          ))}
        </View>
        <AppLabel>{t('weight.value')} ({t(unit === 'lb' ? 'units.lb' : 'units.kg')})</AppLabel>
        <AppInput value={weight} onChangeText={setWeight} keyboardType="decimal-pad" />
        <AppLabel>{t('weight.notes')}</AppLabel>
        <AppInput value={notes} onChangeText={setNotes} multiline style={{ minHeight: 88, textAlignVertical: 'top' }} />
      </AppCard>
      <AppButton label={saving ? t('common.loading') : t('weight.save')} onPress={() => void handleSave()} disabled={saving} />
    </AppPage>
  );
}
