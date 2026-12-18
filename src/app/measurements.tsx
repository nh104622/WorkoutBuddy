import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';

import { AppButton, AppCard, AppInput, AppLabel, AppPage, AppTopBar, ChoiceChip, ScreenTitle } from '../components/ui';
import type { BodyMeasurementEntry, BodyMeasurementType } from '../domain/workout';
import type { HeightUnit } from '../domain/nutrition';
import { useAppTheme } from '../lib/app-theme';
import { formatTodayIsoDate } from '../lib/date-utils';
import { createRecordId } from '../lib/record-id';
import { addBodyMeasurementEntry } from '../lib/measurement-storage';
import { getStoredNutritionProfile } from '../lib/profile-storage';

const measurementTypes: { value: BodyMeasurementType; translation: 'measurement.waist' | 'measurement.chest' | 'measurement.arm' | 'measurement.thigh' | 'measurement.hip' }[] = [
  { value: 'Waist', translation: 'measurement.waist' },
  { value: 'Chest', translation: 'measurement.chest' },
  { value: 'Arm', translation: 'measurement.arm' },
  { value: 'Thigh', translation: 'measurement.thigh' },
  { value: 'Hip', translation: 'measurement.hip' },
];

export default function MeasurementsScreen() {
  const { t } = useAppTheme();
  const [selectedType, setSelectedType] = useState<BodyMeasurementType>('Waist');
  const [value, setValue] = useState('');
  const [unit, setUnit] = useState<HeightUnit>('ft-in');
  const [date, setDate] = useState(formatTodayIsoDate());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let mounted = true;
    void getStoredNutritionProfile().then((profile) => {
      if (mounted) {
        setUnit(profile.heightUnit ?? 'ft-in');
      }
    }).catch((error: unknown) => {
      console.warn('Unable to load measurement unit preference', error);
      Alert.alert(t('validation.saveFailed'));
    });
    return () => {
      mounted = false;
    };
  }, [t]);

  const handleSave = async () => {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      Alert.alert(t('validation.required'));
      return;
    }
    setSaving(true);
    try {
      const entry: BodyMeasurementEntry = {
        id: createRecordId('measurement'),
        date,
        type: selectedType,
        value: Number((unit === 'cm' ? numericValue / 2.54 : numericValue).toFixed(2)),
        note: notes.trim() || undefined,
      };
      await addBodyMeasurementEntry(entry);
      router.back();
    } catch (error) {
      console.warn('Unable to save body measurement', error);
      Alert.alert(t('validation.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppPage keyboard>
      <AppTopBar showProfile={false} showBack />
      <ScreenTitle title={t('measurement.title')} subtitle={t('measurement.subtitle')} />
      <AppCard>
        <AppLabel>{t('measurement.region')}</AppLabel>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {measurementTypes.map(({ value: type, translation }) => (
            <ChoiceChip
              key={type}
              label={t(translation)}
              selected={selectedType === type}
              onPress={() => setSelectedType(type)}
            />
          ))}
        </View>
        <AppLabel>{t('weight.date')}</AppLabel>
        <AppInput value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" />
        <AppLabel>{t('measurement.value')} ({t(unit === 'cm' ? 'units.cm' : 'units.in')})</AppLabel>
        <AppInput value={value} onChangeText={setValue} keyboardType="decimal-pad" />
        <AppLabel>{t('weight.notes')}</AppLabel>
        <AppInput value={notes} onChangeText={setNotes} multiline style={{ minHeight: 88, textAlignVertical: 'top' }} />
      </AppCard>
      <AppButton label={saving ? t('common.loading') : t('measurement.save')} onPress={() => void handleSave()} disabled={saving} />
    </AppPage>
  );
}
