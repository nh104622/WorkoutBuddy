import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { AppButton, AppCard, AppPage, AppTopBar, ScreenTitle, SectionTitle } from '../../components/ui';
import { DateSelector } from '../../components/date-selector';
import { summarizeNutritionForDate, type FoodEntry } from '../../domain/nutrition';
import { localizeMealType, useAppTheme } from '../../lib/app-theme';
import { formatTodayIsoDate } from '../../lib/date-utils';
import { subscribeToLocalDataChanges } from '../../lib/data-change-events';
import { getStoredFoodEntries } from '../../lib/nutrition-storage';

export default function NutritionScreen() {
  const { theme, t } = useAppTheme();
  const [entries, setEntries] = useState<FoodEntry[]>([]);
  const [date, setDate] = useState(formatTodayIsoDate());

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      const stored = await getStoredFoodEntries();
      if (mounted) {
        setEntries(stored);
      }
    };
    void load();
    const unsubscribe = subscribeToLocalDataChanges(() => void load());
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const summary = summarizeNutritionForDate(entries, date);
  const dateEntries = entries.filter((entry) => entry.date === date);

  return (
    <AppPage>
      <AppTopBar />
      <ScreenTitle title={t('meal.title')} subtitle={t('meal.subtitle')} />
      <DateSelector value={date} onChange={setDate} />
      <AppCard style={{ alignItems: 'center', paddingVertical: 22 }}>
        <Text style={{ color: theme.textSecondary }}>{t('meal.dailyTotal')}</Text>
        <Text style={{ color: theme.text, fontSize: 36, fontWeight: '800' }}>{summary.calories}</Text>
        <Text style={{ color: theme.textSecondary }}>{t('meal.calories').toLowerCase()}</Text>
        <View style={{ flexDirection: 'row', gap: 18, marginTop: 6 }}>
          <Text style={{ color: theme.textSecondary }}>{t('meal.protein')}: {summary.protein}</Text>
          <Text style={{ color: theme.textSecondary }}>{t('meal.carbs')}: {summary.carbs}</Text>
          <Text style={{ color: theme.textSecondary }}>{t('meal.fats')}: {summary.fats}</Text>
        </View>
      </AppCard>

      <AppButton
        label={t('meal.log')}
        icon="plus"
        onPress={() => router.push({ pathname: '/log-meal', params: { date } })}
      />

      <View style={{ gap: 12 }}>
        <SectionTitle>{t('meal.dailyMeals')}</SectionTitle>
        {dateEntries.length === 0 ? (
          <AppCard>
            <Text style={{ color: theme.textSecondary }}>{t('meal.empty')}</Text>
          </AppCard>
        ) : (
          dateEntries.map((entry) => (
            <AppCard key={entry.id} style={{ padding: 14 }}>
              <Text style={{ color: theme.text, fontWeight: '700' }}>{localizeMealType(t, entry.mealType)}</Text>
              <Text style={{ color: theme.textSecondary }}>{entry.calories} kcal</Text>
              {entry.note ? <Text style={{ color: theme.textSecondary }}>{entry.note}</Text> : null}
            </AppCard>
          ))
        )}
      </View>
    </AppPage>
  );
}
