import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { AppButton, AppCard, AppInput, AppLabel, AppPage, AppTopBar, ChoiceChip, ScreenTitle } from '../components/ui';
import { DateSelector } from '../components/date-selector';
import { type FoodEntry, type MealType } from '../domain/nutrition';
import { useAppTheme } from '../lib/app-theme';
import { formatTodayIsoDate, parseDate } from '../lib/date-utils';
import { createRecordId } from '../lib/record-id';
import { addFoodEntry } from '../lib/nutrition-storage';

const mealTypes: { key: MealType; translation: 'meal.breakfast' | 'meal.lunch' | 'meal.dinner' | 'meal.snack' }[] = [
  { key: 'Breakfast', translation: 'meal.breakfast' },
  { key: 'Lunch', translation: 'meal.lunch' },
  { key: 'Dinner', translation: 'meal.dinner' },
  { key: 'Snack', translation: 'meal.snack' },
];

export default function LogMealScreen() {
  const { t } = useAppTheme();
  const params = useLocalSearchParams<{ date?: string }>();
  const [mealType, setMealType] = useState<MealType>('Breakfast');
  const [date, setDate] = useState(() => {
    try {
      return params.date ? parseDate(params.date).toString() : formatTodayIsoDate();
    } catch (error) {
      console.warn('Invalid meal date parameter', error);
      return formatTodayIsoDate();
    }
  });
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fats, setFats] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    const parsedCalories = Number(calories);
    if (!Number.isFinite(parsedCalories) || parsedCalories < 0) {
      Alert.alert(t('validation.required'));
      return;
    }
    setSaving(true);
    try {
      const entry: FoodEntry = {
        id: createRecordId('food'),
        date,
        mealType,
        calories: parsedCalories,
        protein: Number(protein) || 0,
        carbs: Number(carbs) || 0,
        fats: Number(fats) || 0,
        note: note.trim() || undefined,
      };
      await addFoodEntry(entry);
      router.back();
    } catch (error) {
      console.warn('Unable to save meal', error);
      Alert.alert(t('validation.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppPage keyboard>
      <AppTopBar showProfile={false} showBack />
      <ScreenTitle title={t('meal.log')} />
      <AppCard>
        <AppLabel>{t('meal.type')}</AppLabel>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {mealTypes.map(({ key, translation }) => (
            <ChoiceChip
              key={key}
              label={t(translation)}
              selected={key === mealType}
              onPress={() => setMealType(key)}
            />
          ))}
        </View>
        <AppLabel>{t('meal.date')}</AppLabel>
        <DateSelector value={date} onChange={setDate} />
        <AppLabel>{t('meal.calories')}</AppLabel>
        <AppInput value={calories} onChangeText={setCalories} keyboardType="number-pad" />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <AppLabel>{t('meal.protein')}</AppLabel>
            <AppInput value={protein} onChangeText={setProtein} keyboardType="decimal-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <AppLabel>{t('meal.carbs')}</AppLabel>
            <AppInput value={carbs} onChangeText={setCarbs} keyboardType="decimal-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <AppLabel>{t('meal.fats')}</AppLabel>
            <AppInput value={fats} onChangeText={setFats} keyboardType="decimal-pad" />
          </View>
        </View>
        <AppLabel>{t('meal.notes')}</AppLabel>
        <AppInput value={note} onChangeText={setNote} multiline style={{ minHeight: 88, textAlignVertical: 'top' }} />
      </AppCard>
      <AppButton label={saving ? t('meal.saving') : t('meal.save')} onPress={() => void handleSave()} disabled={saving} />
    </AppPage>
  );
}
