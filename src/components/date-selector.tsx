import { LocalDate } from '@js-joda/core';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { getCalendarDays } from '../lib/date-utils';
import { useAppTheme } from '../lib/app-theme';
import { AppIconButton } from './ui';

export function DateSelector({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { theme, t, language } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => LocalDate.parse(value).withDayOfMonth(1));
  const selected = LocalDate.parse(value);
  const localDate = (date: LocalDate) => new Date(date.year(), date.monthValue() - 1, date.dayOfMonth(), 12);
  const monthLabel = localDate(month).toLocaleDateString(language, { month: 'long', year: 'numeric' });
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    localDate(LocalDate.of(2024, 1, 1).plusDays(index)).toLocaleDateString(language, { weekday: 'short' }));

  return (
    <View style={{ gap: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('meal.date')}: ${localDate(selected).toLocaleDateString(language, { dateStyle: 'long' })}`}
        accessibilityState={{ expanded: open }}
        onPress={() => { setMonth(selected.withDayOfMonth(1)); setOpen((current) => !current); }}
        style={{ minHeight: 50, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surfaceMuted }}
      >
        <Text style={{ color: theme.text, fontSize: 15 }}>{localDate(selected).toLocaleDateString(language, { dateStyle: 'long' })}</Text>
      </Pressable>
      {open ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
            <AppIconButton name="chevron-left" accessibilityLabel={t('date.previousMonth')} onPress={() => setMonth((current) => current.minusMonths(1))} />
            <Text style={{ color: theme.text, fontWeight: '700', flexShrink: 1 }}>{monthLabel}</Text>
            <AppIconButton name="chevron-right" accessibilityLabel={t('date.nextMonth')} onPress={() => setMonth((current) => current.plusMonths(1))} />
          </View>
          <View style={{ flexDirection: 'row' }}>
            {weekdays.map((day, index) => <Text key={index} style={{ width: `${100 / 7}%`, textAlign: 'center', color: theme.textSecondary, fontSize: 12 }}>{day}</Text>)}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {getCalendarDays(month.toString()).map((date, index) => date ? (
              <Pressable
                key={date}
                accessibilityRole="button"
                accessibilityLabel={localDate(LocalDate.parse(date)).toLocaleDateString(language, { dateStyle: 'full' })}
                accessibilityState={{ selected: date === value }}
                onPress={() => { onChange(date); setOpen(false); }}
                style={{ width: `${100 / 7}%`, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: date === value ? theme.accent : 'transparent' }}>
                  <Text style={{ color: date === value ? theme.onAccent : theme.text }}>{LocalDate.parse(date).dayOfMonth()}</Text>
                </View>
              </Pressable>
            ) : <View key={`empty-${index}`} style={{ width: `${100 / 7}%`, minHeight: 44 }} />)}
          </View>
        </View>
      ) : null}
    </View>
  );
}
