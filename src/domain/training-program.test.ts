import { describe, expect, it } from 'vitest';

import { getCatalogExerciseNames, getExerciseRecord, pickExercises, type EquipmentSetup } from './exercise-catalog';
import {
  createWorkoutProgram,
  getProgramVolume,
  isWorkoutProgram,
  recommendWorkoutPrograms,
  suggestStartingWeightKg,
} from './training-program';

describe('recommended training programs', () => {
  it('offers three distinct schedules for every day count from 2 to 7', () => {
    for (const count of [2, 3, 4, 5, 6, 7]) {
      for (const experience of ['beginner', 'intermediate', 'advanced'] as const) {
        const options = recommendWorkoutPrograms(count, experience);
        expect(options).toHaveLength(3);
        expect(new Set(options.map((option) => option.type)).size).toBe(3);
        for (const option of options) {
          expect(option.days).toHaveLength(7);
          const active = option.days.filter((day) => day.kind !== 'rest').length;
          expect(active).toBeGreaterThanOrEqual(count);
          const strength = option.days.filter((day) => day.kind === 'strength').length;
          expect(strength).toBeLessThanOrEqual(count);
          expect(strength).toBeGreaterThanOrEqual(Math.min(count, 6));
        }
      }
    }
  });

  it('builds the classic five-day week with a cardio day and a rest day', () => {
    const [recommended] = recommendWorkoutPrograms(5, 'intermediate');
    const plan = createWorkoutProgram(recommended, 5, 'intermediate', 'build-strength');

    expect(plan.days.map((day) => day.focusGroups)).toEqual([
      ['Chest', 'Back'],
      ['Arms', 'Shoulders'],
      ['Legs', 'Core'],
      ['Cardio'],
      ['Chest', 'Back'],
      ['Arms', 'Shoulders'],
      [],
    ]);
    expect(plan.exercises.every((exercise) =>
      plan.days.some((day) =>
        day.id === exercise.dayId && day.focusGroups.includes(exercise.muscleGroup),
      ),
    )).toBe(true);
  });

  it('supports a seven-day week with one cardio day and no empty days', () => {
    for (const option of recommendWorkoutPrograms(7, 'advanced')) {
      expect(option.days.every((day) => day.kind !== 'rest')).toBe(true);
    }
  });

  it('uses 3 sets per exercise and gives intermediates a 4-set lead lift', () => {
    const [recommended] = recommendWorkoutPrograms(4, 'intermediate');
    const plan = createWorkoutProgram(recommended, 4, 'intermediate', 'general-fitness');
    for (const day of plan.days.filter((item) => item.kind === 'strength')) {
      const sets = plan.exercises.filter((exercise) => exercise.dayId === day.id).map((exercise) => exercise.sets);
      expect(sets[0]).toBe(4);
      expect(sets.slice(1).every((value) => value === 3)).toBe(true);
    }

    const [beginnerPlan] = recommendWorkoutPrograms(3, 'beginner');
    const beginner = createWorkoutProgram(beginnerPlan, 3, 'beginner', 'general-fitness');
    expect(beginner.exercises.every((exercise) => exercise.sets === 3)).toBe(true);
  });

  it('keeps sessions a sensible size', () => {
    for (const count of [2, 3, 4, 5, 6, 7]) {
      for (const option of recommendWorkoutPrograms(count, 'intermediate')) {
        const plan = createWorkoutProgram(option, count, 'intermediate', 'general-fitness');
        for (const day of plan.days.filter((item) => item.kind === 'strength')) {
          const total = plan.exercises.filter((exercise) => exercise.dayId === day.id).length;
          expect(total).toBeGreaterThanOrEqual(4);
          expect(total).toBeLessThanOrEqual(8);
        }
      }
    }
  });

  it('validates persisted program shapes before use', () => {
    const [recommended] = recommendWorkoutPrograms(7, 'beginner');
    const plan = createWorkoutProgram(recommended, 7, 'beginner', 'build-strength');

    expect(isWorkoutProgram(plan)).toBe(true);
    expect(isWorkoutProgram({ ...plan, days: [] })).toBe(false);
    expect(isWorkoutProgram({ ...plan, equipment: { access: 'moon', style: 'mixed', items: [] } })).toBe(false);
  });
});

describe('exercise selection', () => {
  it('only references exercises that exist in the library', () => {
    for (const name of getCatalogExerciseNames()) {
      expect(getExerciseRecord(name), name).toBeDefined();
    }
  });

  it('respects the equipment a user has', () => {
    const home: EquipmentSetup = { access: 'home', style: 'mixed', items: [] };
    for (const group of ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core'] as const) {
      const picks = pickExercises(group, 3, home);
      expect(picks.length, group).toBeGreaterThan(0);
      expect(picks.every((exercise) => ['body only', 'bands', null, ''].includes(exercise.equipment))).toBe(true);
    }
    const dumbbells = pickExercises('Chest', 4, { access: 'home', style: 'mixed', items: ['dumbbells'] });
    expect(dumbbells.every((exercise) => ['dumbbell', 'body only'].includes(exercise.equipment ?? ''))).toBe(true);
  });

  it('prefers machines or free weights when asked', () => {
    const machines = pickExercises('Chest', 2, { access: 'gym', style: 'machines', items: [] });
    const free = pickExercises('Chest', 2, { access: 'gym', style: 'free', items: [] });
    expect(['machine', 'cable']).toContain(machines[0].equipment);
    expect(['barbell', 'dumbbell']).toContain(free[0].equipment);
  });

  it('rotates exercises when a muscle group repeats in the week', () => {
    const first = pickExercises('Chest', 2, { access: 'gym', style: 'mixed', items: [] }, 0).map((item) => item.name);
    const second = pickExercises('Chest', 2, { access: 'gym', style: 'mixed', items: [] }, 1).map((item) => item.name);
    expect(second).not.toEqual(first);
  });

  it('keeps push days on triceps and pull days on biceps', () => {
    const [ppl] = recommendWorkoutPrograms(6, 'advanced', 'build-strength');
    const plan = createWorkoutProgram(ppl, 6, 'advanced', 'build-strength');
    const armNames = (dayIndex: number) => plan.exercises
      .filter((exercise) => exercise.dayId === `day-${dayIndex}` && exercise.muscleGroup === 'Arms')
      .map((exercise) => getExerciseRecord(exercise.exerciseName)?.primaryMuscles[0]);
    expect(ppl.type).toBe('push-pull-legs');
    expect(armNames(1).every((muscle) => muscle === 'triceps')).toBe(true);
    expect(armNames(2).every((muscle) => muscle === 'biceps')).toBe(true);
  });
});

describe('goal-aware programming', () => {
  it('adds extra cardio days for weight loss', () => {
    const [plan] = recommendWorkoutPrograms(3, 'beginner', 'lose-weight');
    expect(plan.days.filter((day) => day.kind === 'cardio')).toHaveLength(2);
    expect(plan.days[6].kind).toBe('rest');
  });

  it('uses higher reps for toning and heavier reps for advanced strength', () => {
    expect(getProgramVolume('beginner', 'tone-up').reps).toBe(15);
    expect(getProgramVolume('advanced', 'build-strength')).toEqual({ sets: 3, leadSets: 4, reps: 6 });
  });

  it('suggests plate-friendly starting weights from body weight and experience', () => {
    const bench = { equipment: 'barbell', mechanic: 'compound' };
    const male = suggestStartingWeightKg(bench, 'Chest', {
      bodyWeightKg: 90, sex: 'male', experience: 'beginner', weightUnit: 'lb',
    });
    const female = suggestStartingWeightKg(bench, 'Chest', {
      bodyWeightKg: 90, sex: 'female', experience: 'beginner', weightUnit: 'lb',
    });
    expect((male * 2.2046226218) % 5).toBeCloseTo(0, 5);
    expect(female).toBeLessThan(male);
    expect(suggestStartingWeightKg({ equipment: 'body only', mechanic: 'compound' }, 'Chest', {
      bodyWeightKg: 90, sex: 'male', experience: 'beginner', weightUnit: 'lb',
    })).toBe(0);
    expect(suggestStartingWeightKg(bench, 'Chest', {
      sex: 'male', experience: 'beginner', weightUnit: 'lb',
    })).toBe(0);
  });
});
