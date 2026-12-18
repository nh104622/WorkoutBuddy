import { compareDateStrings, sortByDateAscending, toUtcInstantString } from '../lib/date-utils';
import { getExercisesForMuscleGroup } from './exercises';

export type UserGoal = 'strength' | 'fat-loss' | 'general';

export type MuscleGroup =
  | 'Chest'
  | 'Back'
  | 'Legs'
  | 'Arms'
  | 'Shoulders'
  | 'Core'
  | 'Cardio'
  | 'Rest';

export type WorkoutDay = {
  name: MuscleGroup;
  focus: string;
  exercises: string[];
};

export type WorkoutHistoryEntry = {
  workoutId: string;
  day: MuscleGroup;
  completedAt: string;
  focus: string;
};

export type ExerciseLog = {
  id: string;
  name: string;
  sets: number;
  reps: number;
  weight: number;
};

export type WorkoutSession = {
  id: string;
  day: MuscleGroup;
  date: string;
  durationMinutes: number;
  caloriesBurned?: number;
  notes?: string;
  exercises: ExerciseLog[];
};

export type WeightEntry = {
  id: string;
  date: string;
  weight: number;
  note?: string;
};

export type BodyMeasurementType = 'Waist' | 'Chest' | 'Arm' | 'Thigh' | 'Hip';

export type BodyMeasurementEntry = {
  id: string;
  date: string;
  type: BodyMeasurementType;
  value: number;
  note?: string;
};

export type BodyMeasurementSummary = {
  current: number | null;
  average: number | null;
  delta: number;
  trend: 'up' | 'down' | 'flat';
};

export type ExerciseProgress = {
  name: string;
  bestWeight: number;
  latestWeight: number;
  delta: number;
  sessions: number;
};

export type WeightProgressSummary = {
  currentWeight: number | null;
  averageWeight: number | null;
  delta: number;
  weeklyChange: number;
  trend: 'up' | 'down' | 'flat';
};

export type ConsistencySummary = {
  score: number;
  completedSessions: number;
  expectedSessions: number;
  streak: number;
  label: 'Excellent' | 'Good' | 'Fair' | 'Low';
};

export type HabitTrackingDay = {
  label: string;
  count: number;
  active: boolean;
};

export type HabitTrackingSummary = {
  streak: number;
  bestStreak: number;
  completedDays: number;
  totalDays: number;
  trend: 'up' | 'down' | 'flat';
  weeklyActivity: HabitTrackingDay[];
};

export type ActivityTimelineType = 'workout' | 'weight' | 'measurement' | 'meal';

export type ActivityTimelineItem = {
  id: string;
  type: ActivityTimelineType;
  title: string;
  detail: string;
  date: string;
};

export type TrendSeriesPoint = {
  label: string;
  value: number;
};

export type AdaptiveWorkoutRecommendation = {
  day: WorkoutDay;
  reason: string;
  isRecovery: boolean;
};

export type WorkoutMilestone = {
  achieved: number;
  next: number;
  progress: number;
};

export const ALL_MUSCLE_GROUPS: MuscleGroup[] = [
  'Chest',
  'Back',
  'Legs',
  'Arms',
  'Shoulders',
  'Core',
  'Cardio',
  'Rest',
];

export const DEFAULT_STRENGTH_SPLIT: readonly MuscleGroup[] = [
  'Chest',
  'Back',
  'Legs',
  'Arms',
  'Rest',
];

const goalDefaultSplits: Record<UserGoal, readonly MuscleGroup[]> = {
  strength: DEFAULT_STRENGTH_SPLIT,
  'fat-loss': ['Legs', 'Chest', 'Shoulders', 'Cardio', 'Rest'],
  general: ['Chest', 'Back', 'Legs', 'Shoulders', 'Rest'],
};

export function normalizeSplit(split: MuscleGroup[]): MuscleGroup[] {
  const seen = new Set<MuscleGroup>();

  return split.filter((day) => {
    if (!ALL_MUSCLE_GROUPS.includes(day) || seen.has(day)) {
      return false;
    }

    seen.add(day);
    return true;
  });
}

export function buildWorkoutTemplate(
  goal: UserGoal,
  split: MuscleGroup[] = [...goalDefaultSplits[goal]],
  exerciseRotation = 0,
): WorkoutDay[] {
  const normalizedSplit = normalizeSplit(split);
  const selectedSplit = normalizedSplit.length > 0 ? normalizedSplit : [...goalDefaultSplits[goal]];

  return selectedSplit.map((day) => {
    const focus =
      day === 'Rest'
        ? 'Recovery and mobility'
        : day === 'Cardio'
          ? 'Low-impact conditioning'
          : `${day} emphasis`;

    return {
      name: day,
      focus,
      exercises: getExercisesForMuscleGroup(day, 4, exerciseRotation * 4)
        .map((exercise) => exercise.name),
    };
  });
}

export function recommendNextWorkout(
  history: WorkoutHistoryEntry[],
  split: MuscleGroup[],
): WorkoutDay {
  const validSplit = split.filter((day) => day !== 'Rest');

  if (validSplit.length === 0) {
    return buildWorkoutTemplate('general', ['Rest'])[0];
  }

  const newestEntry = [...history].sort((left, right) => compareDateStrings(right.completedAt, left.completedAt))[0];

  if (!newestEntry) {
    return buildWorkoutTemplate('general', [validSplit[0]], history.length)[0];
  }

  const lastIndex = split.indexOf(newestEntry.day);

  if (lastIndex === -1) {
    return buildWorkoutTemplate('general', [validSplit[0]], history.length)[0];
  }

  const nextDay = split[(lastIndex + 1) % split.length] ?? validSplit[0];
  return buildWorkoutTemplate('general', [nextDay], history.length)[0];
}

export function calculateProgressDelta(previousWeight: number, currentWeight: number): number {
  const delta = currentWeight - previousWeight;
  return Number.isFinite(delta) ? Number(delta.toFixed(2)) : 0;
}

export function getLatestWeight(entries: WeightEntry[]): number | null {
  if (entries.length === 0) {
    return null;
  }

  const latest = sortByDateAscending(entries).at(-1);

  return latest?.weight ?? null;
}

export function getWeightDelta(entries: WeightEntry[]): number {
  if (entries.length < 2) {
    return 0;
  }

  const sorted = sortByDateAscending(entries);
  const startingWeight = sorted[0]?.weight ?? 0;
  const currentWeight = sorted[sorted.length - 1]?.weight ?? 0;

  return calculateProgressDelta(startingWeight, currentWeight);
}

export function createWorkoutSessionSummary(session: WorkoutSession): {
  totalSets: number;
  totalReps: number;
  totalWeight: number;
  volume: number;
} {
  const totalSets = session.exercises.reduce((sum, exercise) => sum + exercise.sets, 0);
  const totalReps = session.exercises.reduce(
    (sum, exercise) => sum + exercise.sets * exercise.reps,
    0,
  );
  const totalWeight = session.exercises.reduce(
    (sum, exercise) => sum + exercise.sets * exercise.reps * exercise.weight,
    0,
  );

  return {
    totalSets,
    totalReps,
    totalWeight,
    volume: totalWeight,
  };
}

export function getExerciseProgressAnalytics(sessions: WorkoutSession[]): ExerciseProgress[] {
  const recordsByExercise = new Map<string, Array<{ date: string; weight: number }>>();

  for (const session of sortByDateAscending([...sessions].filter((item) => item.day !== 'Cardio'))) {
    for (const exercise of session.exercises) {
      const existing = recordsByExercise.get(exercise.name) ?? [];
      existing.push({ date: session.date, weight: exercise.weight });
      recordsByExercise.set(exercise.name, existing);
    }
  }

  return [...recordsByExercise.entries()]
    .map(([name, entries]) => {
      const sortedEntries = [...entries].sort((left, right) => compareDateStrings(left.date, right.date));
      const firstEntry = sortedEntries[0];
      const latestEntry = sortedEntries[sortedEntries.length - 1];
      const bestWeight = sortedEntries.reduce((max, entry) => Math.max(max, entry.weight), 0);
      const delta = Number((latestEntry.weight - (firstEntry?.weight ?? latestEntry.weight)).toFixed(2));

      return {
        name,
        bestWeight,
        latestWeight: latestEntry.weight,
        delta,
        sessions: sortedEntries.length,
      };
    })
    .sort((left, right) => right.bestWeight - left.bestWeight || left.name.localeCompare(right.name));
}

export function getWeightProgressSummary(entries: WeightEntry[]): WeightProgressSummary {
  if (entries.length === 0) {
    return {
      currentWeight: null,
      averageWeight: null,
      delta: 0,
      weeklyChange: 0,
      trend: 'flat',
    };
  }

  const sortedEntries = sortByDateAscending(entries);
  const currentWeight = sortedEntries[sortedEntries.length - 1]?.weight ?? null;
  const averageWeight = Number(
    (sortedEntries.reduce((sum, entry) => sum + entry.weight, 0) / sortedEntries.length).toFixed(2),
  );
  const delta = Number((currentWeight! - (sortedEntries[0]?.weight ?? currentWeight!)).toFixed(2));

  const latestDate = new Date(sortedEntries[sortedEntries.length - 1]?.date ?? '1970-01-01');
  const cutoffDate = new Date(latestDate);
  cutoffDate.setDate(cutoffDate.getDate() - 7);

  const previousWeight = sortedEntries.filter((entry) => new Date(entry.date) <= cutoffDate).at(-1)?.weight ?? currentWeight;
  const weeklyChange = Number((currentWeight! - previousWeight).toFixed(2));

  const trend = delta > 0.5 ? 'up' : delta < -0.5 ? 'down' : 'flat';

  return {
    currentWeight,
    averageWeight,
    delta,
    weeklyChange,
    trend,
  };
}

export function getBodyMeasurementSummary(
  entries: ReadonlyArray<BodyMeasurementEntry>,
  type: BodyMeasurementType,
): BodyMeasurementSummary {
  const typedEntries = sortByDateAscending([...entries.filter((entry) => entry.type === type)]);

  if (typedEntries.length === 0) {
    return {
      current: null,
      average: null,
      delta: 0,
      trend: 'flat',
    };
  }

  const current = typedEntries[typedEntries.length - 1]?.value ?? null;
  const average = Number(
    (typedEntries.reduce((sum, entry) => sum + entry.value, 0) / typedEntries.length).toFixed(2),
  );
  const delta = Number(((current ?? 0) - (typedEntries[0]?.value ?? current ?? 0)).toFixed(2));

  return {
    current,
    average,
    delta,
    trend: delta > 0.5 ? 'up' : delta < -0.5 ? 'down' : 'flat',
  };
}

export function getConsistencySummary(
  history: WorkoutHistoryEntry[],
  windowDays: number = 7,
  expectedSessions: number = 4,
): ConsistencySummary {
  const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000;
  const recentHistory = history.filter((entry) => new Date(entry.completedAt).getTime() >= cutoff);
  const completedSessions = recentHistory.length;
  const score = Math.min(100, Math.round((completedSessions / expectedSessions) * 100));

  const uniqueDates = [...new Set(recentHistory.map((entry) => new Date(entry.completedAt).toISOString().slice(0, 10)))];
  const sortedDates = [...uniqueDates].sort((left, right) => right.localeCompare(left));

  let streak = 0;
  if (sortedDates.length > 0) {
    let current = new Date(sortedDates[0]);
    while (true) {
      const key = current.toISOString().slice(0, 10);
      if (!uniqueDates.includes(key)) {
        break;
      }

      streak += 1;
      current.setDate(current.getDate() - 1);
    }
  }

  let label: ConsistencySummary['label'] = 'Low';
  if (score >= 80) {
    label = 'Excellent';
  } else if (score >= 60) {
    label = 'Good';
  } else if (score >= 40) {
    label = 'Fair';
  }

  return {
    score,
    completedSessions,
    expectedSessions,
    streak,
    label,
  };
}

export function getHabitTrackingSummary(
  history: WorkoutHistoryEntry[],
  days: number = 7,
): HabitTrackingSummary {
  const counts = new Map<string, number>();

  for (const entry of history) {
    const dayKey = new Date(entry.completedAt).toISOString().slice(0, 10);
    counts.set(dayKey, (counts.get(dayKey) ?? 0) + 1);
  }

  const startDate = new Date();
  startDate.setHours(0, 0, 0, 0);

  const weeklyActivity: HabitTrackingDay[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(startDate);
    date.setDate(startDate.getDate() - offset);
    const key = date.toISOString().slice(0, 10);
    const count = counts.get(key) ?? 0;

    weeklyActivity.push({
      label: date.toLocaleDateString('en-US', { weekday: 'short' }),
      count,
      active: count > 0,
    });
  }

  let streak = 0;
  for (let index = weeklyActivity.length - 1; index >= 0; index -= 1) {
    if (weeklyActivity[index].active) {
      streak += 1;
      continue;
    }

    if (streak > 0) {
      break;
    }
  }

  let bestStreak = 0;
  let currentStreak = 0;
  for (const day of weeklyActivity) {
    if (day.active) {
      currentStreak += 1;
      bestStreak = Math.max(bestStreak, currentStreak);
    } else {
      currentStreak = 0;
    }
  }

  const trend = streak >= 2 ? 'up' : streak === 0 ? 'down' : 'flat';

  return {
    streak,
    bestStreak,
    completedDays: weeklyActivity.filter((day) => day.active).length,
    totalDays: days,
    trend,
    weeklyActivity,
  };
}

export function getWeightTrendSeries(entries: WeightEntry[], limit: number = 7): TrendSeriesPoint[] {
  return sortByDateAscending(entries)
    .slice(-limit)
    .map((entry) => ({
      label: new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${entry.date}T00:00:00Z`)),
      value: entry.weight,
    }));
}

export function getActivityTimeline(
  sessions: WorkoutSession[],
  weightEntries: WeightEntry[],
  measurements: BodyMeasurementEntry[],
  foodEntries: Array<{ id: string; date: string; mealType: string; calories: number }>,
  limit: number = 6,
): ActivityTimelineItem[] {
  const items: ActivityTimelineItem[] = [
    ...sessions.map((session) => ({
      id: `workout-${session.id}`,
      type: 'workout' as const,
      title: `${session.day} workout`,
      detail: `${session.exercises.length} exercises • ${session.durationMinutes} min`,
      date: session.date,
    })),
    ...weightEntries.map((entry) => ({
      id: `weight-${entry.id}`,
      type: 'weight' as const,
      title: `Weight logged: ${entry.weight} lb`,
      detail: entry.note ?? 'Body weight entry',
      date: entry.date,
    })),
    ...measurements.map((entry) => ({
      id: `measurement-${entry.id}`,
      type: 'measurement' as const,
      title: `${entry.type}: ${entry.value} in`,
      detail: entry.note ?? 'Body measurement entry',
      date: entry.date,
    })),
    ...foodEntries.map((entry) => ({
      id: `meal-${entry.id}`,
      type: 'meal' as const,
      title: `${entry.mealType} logged: ${entry.calories} kcal`,
      detail: 'Nutrition log',
      date: entry.date,
    })),
  ];

  return [...items]
    .sort((left, right) => compareDateStrings(right.date, left.date))
    .slice(0, limit);
}

export function getAdaptiveWorkoutRecommendation(
  history: WorkoutHistoryEntry[],
  split: MuscleGroup[],
): AdaptiveWorkoutRecommendation {
  const validSplit = normalizeSplit(split);

  if (validSplit.length === 0) {
    const recovery = buildWorkoutTemplate('general', ['Rest'], history.length)[0];
    return {
      day: recovery,
      reason: 'No valid plan available — recovery day recommended.',
      isRecovery: true,
    };
  }

  if (history.length === 0) {
    const starter = buildWorkoutTemplate('general', [validSplit[0]], history.length)[0];
    return {
      day: starter,
      reason: 'Starting your split with the first scheduled session.',
      isRecovery: false,
    };
  }

  const sortedHistory = [...history].sort((left, right) => compareDateStrings(right.completedAt, left.completedAt));
  const latest = sortedHistory[0];
  const lastWorkoutDate = new Date(latest.completedAt);
  const gapDays = Math.max(0, Math.floor((Date.now() - lastWorkoutDate.getTime()) / 86400000));
  const recentWorkouts = sortedHistory.filter((entry) => {
    const ageDays = Math.max(0, Math.floor((Date.now() - new Date(entry.completedAt).getTime()) / 86400000));
    return ageDays <= 7;
  });

  const recoveryDay = validSplit.includes('Rest') ? 'Rest' : validSplit.includes('Cardio') ? 'Cardio' : validSplit[0];

  if (gapDays >= 4 || recentWorkouts.length >= 3) {
    const recovery = buildWorkoutTemplate('general', [recoveryDay], history.length)[0];
    return {
      day: recovery,
      reason: gapDays >= 4
        ? 'You have missed a few sessions — recovery and momentum are the priority.'
        : 'High recent training load detected — recovery day recommended.',
      isRecovery: true,
    };
  }

  const nextWorkout = recommendNextWorkout(history, split);
  return {
    day: nextWorkout,
    reason: 'Following your planned split with the next scheduled session.',
    isRecovery: false,
  };
}

export function toWorkoutHistoryEntry(session: WorkoutSession): WorkoutHistoryEntry {
  return {
    workoutId: session.id,
    day: session.day,
    completedAt: toUtcInstantString(session.date),
    focus: `${session.day} workout`,
  };
}

export function getWorkoutMilestone(sessionCount: number): WorkoutMilestone {
  const milestones = [1, 5, 10, 25, 50, 100, 250, 500];
  const safeCount = Math.max(0, Math.floor(sessionCount));
  const achieved = milestones.filter((milestone) => safeCount >= milestone).at(-1) ?? 0;
  const next = milestones.find((milestone) => milestone > safeCount) ?? milestones[milestones.length - 1];
  const previous = milestones[milestones.indexOf(next) - 1] ?? 0;
  return {
    achieved,
    next,
    progress: Math.min(100, Math.round(((safeCount - previous) / (next - previous)) * 100)),
  };
}
