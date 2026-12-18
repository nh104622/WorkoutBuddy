import { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import { AppCard, AppInput, AppLabel, AppTopBar, ScreenTitle } from '../components/ui';
import { EXERCISE_COUNT, searchExercises, type ExerciseRecord } from '../domain/exercises';
import { ALL_MUSCLE_GROUPS, type MuscleGroup } from '../domain/workout';
import { localizeMuscleGroup, useAppTheme } from '../lib/app-theme';

const muscleGroupOptions: (MuscleGroup | 'All')[] = ['All', ...ALL_MUSCLE_GROUPS.filter((day) => day !== 'Rest')];

export default function ExerciseLibraryScreen() {
  const { theme, t } = useAppTheme();
  const [query, setQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<MuscleGroup | 'All'>('All');
  const [expandedExerciseId, setExpandedExerciseId] = useState<string | null>(null);
  const results = useMemo(() => searchExercises(query, selectedGroup), [query, selectedGroup]);

  return (
    <FlatList
      data={results}
      keyExtractor={(exercise) => exercise.id}
      extraData={expandedExerciseId}
      initialNumToRender={12}
      windowSize={7}
      contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32, gap: 12, backgroundColor: theme.background }}
      ListHeaderComponent={(
        <View style={{ gap: 16, marginBottom: 4 }}>
          <AppTopBar showProfile={false} showBack />
          <ScreenTitle title={t('library.title')} subtitle={`${t('library.subtitle')} · ${EXERCISE_COUNT}`} />
          <AppCard>
            <AppLabel>{t('library.filter')}</AppLabel>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {muscleGroupOptions.map((option) => (
                <Pressable
                  key={option}
                  accessibilityRole="button"
                  accessibilityState={{ selected: option === selectedGroup }}
                  onPress={() => setSelectedGroup(option)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 12,
                    backgroundColor: option === selectedGroup ? theme.accentSoft : theme.surfaceMuted,
                    borderWidth: 1,
                    borderColor: option === selectedGroup ? theme.accent : theme.border,
                  }}
                >
                  <Text style={{ color: option === selectedGroup ? theme.accent : theme.text }}>
                    {option === 'All' ? t('library.all') : localizeMuscleGroup(t, option)}
                  </Text>
                </Pressable>
              ))}
            </View>
            <AppLabel>{t('library.search')}</AppLabel>
            <AppInput value={query} onChangeText={setQuery} placeholder={t('library.search')} />
          </AppCard>
          <Text style={{ color: theme.textSecondary }}>{t('library.results', { count: results.length })}</Text>
        </View>
      )}
      ListEmptyComponent={(
        <AppCard>
          <Text style={{ color: theme.textSecondary }}>{t('library.empty')}</Text>
        </AppCard>
      )}
      renderItem={({ item }: { item: ExerciseRecord }) => (
        <ExerciseCard
          exercise={item}
          expanded={expandedExerciseId === item.id}
          onPress={() => setExpandedExerciseId((current) => current === item.id ? null : item.id)}
        />
      )}
      ListFooterComponent={
        <Text style={{ color: theme.textSecondary, fontSize: 12, marginTop: 12 }}>
          {t('library.attribution')}
        </Text>
      }
    />
  );
}

function ExerciseCard({
  exercise,
  expanded,
  onPress,
}: {
  exercise: ExerciseRecord;
  expanded: boolean;
  onPress: () => void;
}) {
  const { theme, t } = useAppTheme();
  return (
    <View style={{ backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, borderRadius: 18, padding: 16, gap: 8 }}>
      <Text style={{ color: theme.text, fontSize: 16, fontWeight: '700' }}>{exercise.name}</Text>
      <Text style={{ color: theme.textSecondary, lineHeight: 20 }}>
        {exercise.primaryMuscles.join(', ')} · {exercise.equipment ?? '—'} · {exercise.level}
      </Text>
      {expanded ? exercise.instructions.length > 0
        ? exercise.instructions.map((instruction, index) => (
          <Text key={`${exercise.id}-${index}`} style={{ color: theme.textSecondary, lineHeight: 20 }}>
            {index + 1}. {instruction}
          </Text>
        ))
        : <Text style={{ color: theme.textSecondary }}>{t('library.noInstructions')}</Text>
        : null}
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${exercise.name}, ${expanded ? t('library.hide') : t('library.show')}`}
        hitSlop={8}
      >
        <Text style={{ color: theme.accent, fontWeight: '600', paddingVertical: 4 }}>
          {expanded ? t('library.hide') : t('library.show')}
        </Text>
      </Pressable>
    </View>
  );
}
