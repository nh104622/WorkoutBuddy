import exerciseData from '../data/exercises.json';
import type { MuscleGroup } from './workout';

export type ExerciseRecord = {
  id: string;
  name: string;
  force: string | null;
  level: string;
  mechanic: string | null;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  category: string;
  images: string[];
};

const exerciseLibrary = exerciseData as ExerciseRecord[];

export const EXERCISE_COUNT = exerciseLibrary.length;

const searchableExercises = exerciseLibrary.map((exercise) => ({
  exercise,
  searchText: [
    exercise.name,
    exercise.category,
    exercise.equipment ?? '',
    exercise.level,
    ...exercise.primaryMuscles,
    ...exercise.secondaryMuscles,
    ...exercise.instructions,
  ].join(' ').toLowerCase(),
}));

const musclesByGroup: Partial<Record<MuscleGroup, string[]>> = {
  Chest: ['chest', 'pectorals'],
  Back: ['lats', 'middle back', 'lower back', 'traps', 'neck'],
  Legs: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors'],
  Arms: ['biceps', 'triceps', 'forearms'],
  Shoulders: ['shoulders'],
  Core: ['abdominals'],
};

const levelOrder: Record<string, number> = {
  beginner: 0,
  intermediate: 1,
  expert: 2,
};

function belongsToGroup(exercise: ExerciseRecord, group: MuscleGroup): boolean {
  if (group === 'Cardio') {
    return exercise.category === 'cardio';
  }

  if (group === 'Rest') {
    return exercise.category === 'stretching';
  }

  const targetMuscles = musclesByGroup[group] ?? [];
  return exercise.primaryMuscles.some((muscle) => targetMuscles.includes(muscle.toLowerCase()))
    || exercise.secondaryMuscles.some((muscle) => targetMuscles.includes(muscle.toLowerCase()));
}

export function searchExercises(
  query: string,
  muscleGroup: MuscleGroup | 'All' = 'All',
): ExerciseRecord[] {
  const normalizedQuery = query.trim().toLowerCase();

  return searchableExercises
    .filter(({ exercise, searchText }) =>
      (muscleGroup === 'All' || belongsToGroup(exercise, muscleGroup))
      && (!normalizedQuery || searchText.includes(normalizedQuery)),
    )
    .map(({ exercise }) => exercise);
}

export function getExercisesForMuscleGroup(
  group: MuscleGroup,
  limit = 4,
  offset = 0,
): ExerciseRecord[] {
  const candidates = exerciseLibrary
    .filter((exercise) =>
      belongsToGroup(exercise, group)
      && (group === 'Cardio' || group === 'Rest'
        || (exercise.category !== 'cardio' && exercise.category !== 'stretching')),
    )
    .sort((left, right) => {
      const primaryMuscleOrder = Number(
        !left.primaryMuscles.some((muscle) => (musclesByGroup[group] ?? []).includes(muscle.toLowerCase())),
      ) - Number(
        !right.primaryMuscles.some((muscle) => (musclesByGroup[group] ?? []).includes(muscle.toLowerCase())),
      );
      if (primaryMuscleOrder !== 0) {
        return primaryMuscleOrder;
      }

      const levelDifference = (levelOrder[left.level.toLowerCase()] ?? 1)
        - (levelOrder[right.level.toLowerCase()] ?? 1);
      if (levelDifference !== 0) {
        return levelDifference;
      }

      return Number(left.mechanic !== 'compound') - Number(right.mechanic !== 'compound')
        || left.name.localeCompare(right.name);
    });

  if (candidates.length === 0 || limit <= 0) {
    return [];
  }

  const start = ((offset % candidates.length) + candidates.length) % candidates.length;
  return Array.from(
    { length: Math.min(limit, candidates.length) },
    (_, index) => candidates[(start + index) % candidates.length],
  );
}
