import { describe, expect, it } from 'vitest';

import {
  buildWorkoutTemplate,
  calculateProgressDelta,
  createWorkoutSessionSummary,
  getActivityTimeline,
  getAdaptiveWorkoutRecommendation,
  getBodyMeasurementSummary,
  getConsistencySummary,
  getExerciseProgressAnalytics,
  getHabitTrackingSummary,
  getLatestWeight,
  getWorkoutMilestone,
  getWeightDelta,
  getWeightProgressSummary,
  getWeightTrendSeries,
  normalizeSplit,
  recommendNextWorkout,
  toWorkoutHistoryEntry,
  type BodyMeasurementEntry,
  type WorkoutHistoryEntry,
  type WorkoutSession,
  type WeightEntry,
} from './workout';
import { searchExercises } from './exercises';
import { createRecordId } from '../lib/record-id';

describe('buildWorkoutTemplate', () => {
  it('creates a weekly split with exercises for each selected day', () => {
    const plan = buildWorkoutTemplate('strength', ['Chest', 'Legs', 'Back', 'Rest']);

    expect(plan).toHaveLength(4);
    expect(plan[0].name).toBe('Chest');
    expect(plan[0].exercises).toContain('Barbell Bench Press - Medium Grip');
    expect(plan[1].name).toBe('Legs');
    expect(plan[2].name).toBe('Back');
    expect(plan[3].name).toBe('Rest');
  });
});

describe('createRecordId', () => {
  it('creates distinct ids for records written at the same time', () => {
    expect(createRecordId('workout')).not.toBe(createRecordId('workout'));
  });
});

describe('workout milestones', () => {
  it('celebrates unlocked workout counts and reports progress to the next reward', () => {
    expect(getWorkoutMilestone(0)).toEqual({ achieved: 0, next: 1, progress: 0 });
    expect(getWorkoutMilestone(4)).toEqual({ achieved: 1, next: 5, progress: 75 });
    expect(getWorkoutMilestone(5)).toEqual({ achieved: 5, next: 10, progress: 0 });
  });
});

describe('recommendNextWorkout', () => {
  it('prioritizes the muscle group the user last trained when a split includes it', () => {
    const history: WorkoutHistoryEntry[] = [
      {
        workoutId: 'w1',
        day: 'Legs',
        completedAt: '2026-10-10T18:00:00.000Z',
        focus: 'Lower body strength',
      },
      {
        workoutId: 'w2',
        day: 'Chest',
        completedAt: '2026-10-11T18:30:00.000Z',
        focus: 'Upper body push',
      },
    ];

    const recommendation = recommendNextWorkout(history, ['Chest', 'Back', 'Legs', 'Rest']);

    expect(recommendation.name).toBe('Back');
  });
});

describe('calculateProgressDelta', () => {
  it('returns the change in weight across workout history', () => {
    expect(calculateProgressDelta(135, 150)).toBe(15);
    expect(calculateProgressDelta(155, 150)).toBe(-5);
  });
});

describe('workout logging domain', () => {
  it('summarizes total work from a completed workout session', () => {
    const session: WorkoutSession = {
      id: 'session-1',
      day: 'Legs',
      date: '2026-10-15',
      durationMinutes: 52,
      notes: 'Felt strong',
      exercises: [
        { id: 'e1', name: 'Back Squat', sets: 5, reps: 5, weight: 185 },
        { id: 'e2', name: 'Leg Press', sets: 3, reps: 10, weight: 220 },
      ],
    };

    expect(createWorkoutSessionSummary(session)).toEqual({
      totalSets: 8,
      totalReps: 55,
      totalWeight: 11225,
      volume: 11225,
    });
  });

  it('builds a history entry from the workout session', () => {
    const session: WorkoutSession = {
      id: 'session-2',
      day: 'Chest',
      date: '2026-10-15',
      durationMinutes: 45,
      exercises: [{ id: 'e3', name: 'Bench Press', sets: 4, reps: 8, weight: 135 }],
    };

    expect(toWorkoutHistoryEntry(session)).toEqual({
      workoutId: 'session-2',
      day: 'Chest',
      completedAt: '2026-10-15T00:00:00.000Z',
      focus: 'Chest workout',
    });
  });

  it('removes duplicate or invalid days and preserves custom ordering', () => {
    expect(normalizeSplit(['Legs', 'Legs', 'Chest', 'Rest', 'Cardio'])).toEqual([
      'Legs',
      'Chest',
      'Rest',
      'Cardio',
    ]);
  });

  it('tracks the latest weight and the delta from the previous entry', () => {
    const entries: WeightEntry[] = [
      { id: 'w1', date: '2026-10-01', weight: 170 },
      { id: 'w2', date: '2026-10-10', weight: 168 },
      { id: 'w3', date: '2026-10-15', weight: 166.5 },
    ];

    expect(getLatestWeight(entries)).toBe(166.5);
    expect(getWeightDelta(entries)).toBe(-3.5);
  });

  it('handles empty or insufficient weight history gracefully', () => {
    expect(getLatestWeight([])).toBeNull();
    expect(getWeightDelta([])).toBe(0);
    expect(getWeightDelta([{ id: 'only', date: '2026-10-01', weight: 170 }])).toBe(0);
  });

  it('falls back to a starter plan when a custom split is empty or invalid', () => {
    expect(buildWorkoutTemplate('strength', [])).toEqual(
      buildWorkoutTemplate('strength', ['Chest', 'Back', 'Legs', 'Arms', 'Rest']),
    );

    expect(buildWorkoutTemplate('general', ['Unknown as day', 'Also invalid'] as any)).toEqual(
      buildWorkoutTemplate('general', ['Chest', 'Back', 'Legs', 'Shoulders', 'Rest']),
    );
  });

  it('returns the recovery or cardio focus labels for those day types', () => {
    expect(buildWorkoutTemplate('general', ['Rest'])[0]).toMatchObject({
      name: 'Rest',
      focus: 'Recovery and mobility',
    });

    expect(buildWorkoutTemplate('general', ['Cardio'])[0]).toMatchObject({
      name: 'Cardio',
      focus: 'Low-impact conditioning',
    });
  });

  it('uses the first valid training day when history is empty or does not match the split', () => {
    expect(recommendNextWorkout([], ['Legs', 'Chest', 'Back'])).toMatchObject({
      name: 'Legs',
    });

    expect(
      recommendNextWorkout(
        [{ workoutId: 'ghost', day: 'Shoulders', completedAt: '2026-10-09T00:00:00.000Z', focus: 'Shoulders' }],
        ['Legs', 'Chest', 'Back'],
      ),
    ).toMatchObject({ name: 'Legs' });
  });

  it('returns a rest day when the split is all recovery', () => {
    expect(recommendNextWorkout([], ['Rest'])).toMatchObject({ name: 'Rest' });
  });

  it('reschedules missed workouts and suggests a lighter recovery day when training load is heavy', () => {
    const staleHistory: WorkoutHistoryEntry[] = [
      { workoutId: 'w1', day: 'Legs', completedAt: '2026-10-01T18:00:00.000Z', focus: 'Lower body' },
      { workoutId: 'w2', day: 'Chest', completedAt: '2026-10-03T18:00:00.000Z', focus: 'Upper body push' },
      { workoutId: 'w3', day: 'Back', completedAt: '2026-10-05T18:00:00.000Z', focus: 'Pull' },
    ];

    const adaptive = getAdaptiveWorkoutRecommendation(staleHistory, ['Chest', 'Back', 'Legs', 'Rest']);

    expect(adaptive.isRecovery).toBe(true);
    expect(adaptive.reason).toContain('recovery');
    expect(adaptive.day.name).toBe('Rest');

    const recentHistory: WorkoutHistoryEntry[] = [
      { workoutId: 'r1', day: 'Chest', completedAt: '2026-10-11T18:00:00.000Z', focus: 'Push' },
      { workoutId: 'r2', day: 'Back', completedAt: '2026-10-12T18:00:00.000Z', focus: 'Pull' },
      { workoutId: 'r3', day: 'Legs', completedAt: '2026-10-13T18:00:00.000Z', focus: 'Lower body' },
    ];

    const next = getAdaptiveWorkoutRecommendation(recentHistory, ['Chest', 'Back', 'Legs', 'Rest']);
    expect(next.day.name).toBe('Rest');
    expect(next.reason.toLowerCase()).toContain('recovery');
  });

  it('covers all adaptive recommendation fallback and recovery branches', () => {
    expect(getAdaptiveWorkoutRecommendation([], [])).toMatchObject({
      isRecovery: true,
      reason: expect.stringContaining('recovery'),
    });

    expect(getAdaptiveWorkoutRecommendation([], ['Chest', 'Back', 'Legs'])).toMatchObject({
      isRecovery: false,
      day: { name: 'Chest' },
    });

    const now = Date.now();
    const recentHistory: WorkoutHistoryEntry[] = [
      { workoutId: 'r1', day: 'Chest', completedAt: new Date(now - 86400000).toISOString(), focus: 'Push' },
      { workoutId: 'r2', day: 'Back', completedAt: new Date(now - 2 * 86400000).toISOString(), focus: 'Pull' },
      { workoutId: 'r3', day: 'Legs', completedAt: new Date(now - 3 * 86400000).toISOString(), focus: 'Lower body' },
    ];

    expect(getAdaptiveWorkoutRecommendation(recentHistory, ['Chest', 'Back', 'Legs', 'Cardio'])).toMatchObject({
      isRecovery: true,
      reason: expect.stringContaining('recovery'),
      day: { name: 'Cardio' },
    });

    const missedHistory: WorkoutHistoryEntry[] = [
      { workoutId: 'm1', day: 'Chest', completedAt: new Date(now - 5 * 86400000).toISOString(), focus: 'Push' },
    ];

    expect(getAdaptiveWorkoutRecommendation(missedHistory, ['Chest', 'Back', 'Legs', 'Rest'])).toMatchObject({
      isRecovery: true,
      day: { name: 'Rest' },
      reason: expect.stringContaining('missed'),
    });

    const normalHistory: WorkoutHistoryEntry[] = [
      { workoutId: 'n1', day: 'Chest', completedAt: new Date(now - 86400000).toISOString(), focus: 'Push' },
    ];

    expect(getAdaptiveWorkoutRecommendation(normalHistory, ['Chest', 'Back', 'Legs', 'Rest'])).toMatchObject({
      isRecovery: false,
      day: { name: 'Back' },
    });
  });

  it('searches exercises by query and filters by muscle group', () => {
    expect(searchExercises('bench').map((exercise) => exercise.name))
      .toContain('Barbell Bench Press - Medium Grip');
    expect(searchExercises('row', 'Back').some((exercise) => exercise.name.includes('Row'))).toBe(true);
    expect(searchExercises('zzz')).toEqual([]);
  });

  it('loads a broad, structured exercise catalog for workout recommendations', () => {
    const plan = buildWorkoutTemplate('strength', ['Chest', 'Back', 'Legs', 'Arms']);
    const chestExercises = searchExercises('', 'Chest');

    expect(chestExercises.length).toBeGreaterThan(50);
    expect(chestExercises[0]).toMatchObject({
      id: expect.any(String),
      name: expect.any(String),
      primaryMuscles: expect.any(Array),
      instructions: expect.any(Array),
    });
    expect(plan[0].exercises).toHaveLength(4);
    expect(plan[0].exercises.every((name) =>
      chestExercises.some((exercise) => exercise.name === name),
    )).toBe(true);
    expect(plan[0].exercises.every((name) =>
      chestExercises.find((exercise) => exercise.name === name)?.category !== 'stretching',
    )).toBe(true);
  });

  it('rotates through the catalog so later recommendations vary exercises', () => {
    const firstWorkout = buildWorkoutTemplate('strength', ['Chest'], 0)[0];
    const nextWorkout = buildWorkoutTemplate('strength', ['Chest'], 1)[0];

    expect(nextWorkout.exercises).not.toEqual(firstWorkout.exercises);
    expect(nextWorkout.exercises).toHaveLength(4);
  });

  it('summarizes overall weight trend and average body weight', () => {
    const entries: WeightEntry[] = [
      { id: 'w1', date: '2026-10-01', weight: 172 },
      { id: 'w2', date: '2026-10-08', weight: 170 },
      { id: 'w3', date: '2026-10-15', weight: 168.5 },
    ];

    expect(getWeightProgressSummary(entries)).toEqual({
      currentWeight: 168.5,
      averageWeight: 170.17,
      delta: -3.5,
      weeklyChange: -1.5,
      trend: 'down',
    });

    expect(getWeightProgressSummary([{ id: 'w4', date: '2026-10-01', weight: 170 }, { id: 'w5', date: '2026-10-15', weight: 172 }])).toEqual({
      currentWeight: 172,
      averageWeight: 171,
      delta: 2,
      weeklyChange: 2,
      trend: 'up',
    });

    expect(getWeightProgressSummary([{ id: 'w6', date: '2026-10-01', weight: 170 }, { id: 'w7', date: '2026-10-15', weight: 170 }])).toEqual({
      currentWeight: 170,
      averageWeight: 170,
      delta: 0,
      weeklyChange: 0,
      trend: 'flat',
    });

    expect(getWeightProgressSummary([])).toEqual({
      currentWeight: null,
      averageWeight: null,
      delta: 0,
      weeklyChange: 0,
      trend: 'flat',
    });
  });

  it('summarizes body measurement changes over time', () => {
    const entries = [
      { id: 'm1', date: '2026-10-01', type: 'Waist', value: 38 },
      { id: 'm2', date: '2026-10-08', type: 'Waist', value: 37.5 },
      { id: 'm3', date: '2026-10-15', type: 'Waist', value: 36.5 },
    ] as const;

    expect(getBodyMeasurementSummary(entries, 'Waist')).toEqual({
      current: 36.5,
      average: 37.33,
      delta: -1.5,
      trend: 'down',
    });

    expect(getBodyMeasurementSummary([], 'Waist')).toEqual({
      current: null,
      average: null,
      delta: 0,
      trend: 'flat',
    });
  });

  it('scores training consistency and streaks over the last week', () => {
    const now = Date.now();
    const history: WorkoutHistoryEntry[] = [
      { workoutId: 'c1', day: 'Chest', completedAt: new Date(now - 1 * 86400000).toISOString(), focus: 'Push' },
      { workoutId: 'c2', day: 'Back', completedAt: new Date(now - 2 * 86400000).toISOString(), focus: 'Pull' },
      { workoutId: 'c3', day: 'Legs', completedAt: new Date(now - 4 * 86400000).toISOString(), focus: 'Lower body' },
    ];

    expect(getConsistencySummary(history)).toEqual({
      score: 75,
      completedSessions: 3,
      expectedSessions: 4,
      streak: 2,
      label: 'Good',
    });

    expect(getConsistencySummary([])).toEqual({
      score: 0,
      completedSessions: 0,
      expectedSessions: 4,
      streak: 0,
      label: 'Low',
    });

    expect(getConsistencySummary([
      { workoutId: 'c4', day: 'Chest', completedAt: new Date(now - 86400000).toISOString(), focus: 'Push' },
      { workoutId: 'c5', day: 'Back', completedAt: new Date(now - 3 * 86400000).toISOString(), focus: 'Pull' },
    ], 7, 4).label).toBe('Fair');

    expect(getConsistencySummary([
      { workoutId: 'c6', day: 'Chest', completedAt: new Date(now - 86400000).toISOString(), focus: 'Push' },
      { workoutId: 'c7', day: 'Back', completedAt: new Date(now - 2 * 86400000).toISOString(), focus: 'Pull' },
      { workoutId: 'c8', day: 'Legs', completedAt: new Date(now - 3 * 86400000).toISOString(), focus: 'Lower body' },
      { workoutId: 'c9', day: 'Arms', completedAt: new Date(now - 4 * 86400000).toISOString(), focus: 'Arms' },
      { workoutId: 'c10', day: 'Shoulders', completedAt: new Date(now - 5 * 86400000).toISOString(), focus: 'Shoulders' },
    ], 7, 4).label).toBe('Excellent');
  });

  it('summarizes a recent workout habit trend and streak', () => {
    const now = new Date();
    const history: WorkoutHistoryEntry[] = [
      { workoutId: 'h1', day: 'Chest', completedAt: new Date(now.getTime() - 2 * 86400000).toISOString(), focus: 'Push' },
      { workoutId: 'h2', day: 'Back', completedAt: new Date(now.getTime() - 3 * 86400000).toISOString(), focus: 'Pull' },
      { workoutId: 'h3', day: 'Legs', completedAt: new Date(now.getTime() - 4 * 86400000).toISOString(), focus: 'Lower body' },
      { workoutId: 'h4', day: 'Arms', completedAt: new Date(now.getTime() - 6 * 86400000).toISOString(), focus: 'Arms' },
    ];

    expect(getHabitTrackingSummary(history, 7)).toMatchObject({
      streak: 3,
      bestStreak: 3,
      completedDays: 4,
      totalDays: 7,
      trend: 'up',
    });
  });

  it('builds a recent activity timeline from workouts, weight entries, and measurements', () => {
    const sessions: WorkoutSession[] = [
      {
        id: 's1',
        day: 'Legs',
        date: '2026-10-15',
        durationMinutes: 50,
        exercises: [{ id: 'e1', name: 'Squat', sets: 4, reps: 5, weight: 135 }],
      },
    ];
    const weights: WeightEntry[] = [
      { id: 'w1', date: '2026-10-12', weight: 171 },
    ];
    const measurements: BodyMeasurementEntry[] = [
      { id: 'm1', date: '2026-10-10', type: 'Waist', value: 36.5 },
    ];

    expect(getActivityTimeline(sessions, weights, measurements, [], 3)).toMatchObject([
      { type: 'workout', title: 'Legs workout' },
      { type: 'weight', title: 'Weight logged: 171 lb' },
      { type: 'measurement', title: 'Waist: 36.5 in' },
    ]);
  });

  it('builds a compact trend series for weight tracking', () => {
    const weights: WeightEntry[] = [
      { id: 'w1', date: '2026-10-01', weight: 170 },
      { id: 'w2', date: '2026-10-06', weight: 168 },
      { id: 'w3', date: '2026-10-12', weight: 166 },
    ];

    expect(getWeightTrendSeries(weights)).toEqual([
      { label: 'Oct 1', value: 170 },
      { label: 'Oct 6', value: 168 },
      { label: 'Oct 12', value: 166 },
    ]);
  });

  it('tracks the strongest lift and recent progress across logged sessions', () => {
    const sessions: WorkoutSession[] = [
      {
        id: 's1',
        day: 'Chest',
        date: '2026-10-01',
        durationMinutes: 45,
        exercises: [{ id: 'e1', name: 'Bench Press', sets: 5, reps: 5, weight: 135 }],
      },
      {
        id: 's2',
        day: 'Chest',
        date: '2026-10-11',
        durationMinutes: 50,
        exercises: [{ id: 'e2', name: 'Bench Press', sets: 5, reps: 5, weight: 155 }],
      },
      {
        id: 's3',
        day: 'Legs',
        date: '2026-10-15',
        durationMinutes: 55,
        exercises: [{ id: 'e3', name: 'Bench Press', sets: 3, reps: 5, weight: 145 }],
      },
      {
        id: 's4',
        day: 'Arms',
        date: '2026-10-15',
        durationMinutes: 40,
        exercises: [{ id: 'e4', name: 'Curl', sets: 4, reps: 8, weight: 45 }],
      },
    ];

    expect(getExerciseProgressAnalytics(sessions)).toEqual([
      {
        name: 'Bench Press',
        bestWeight: 155,
        latestWeight: 145,
        delta: 10,
        sessions: 3,
      },
      {
        name: 'Curl',
        bestWeight: 45,
        latestWeight: 45,
        delta: 0,
        sessions: 1,
      },
    ]);
  });

  it('excludes cardio activities from strength progress analytics', () => {
    const sessions: WorkoutSession[] = [
      {
        id: 'strength',
        day: 'Legs',
        date: '2026-10-15',
        durationMinutes: 45,
        exercises: [{ id: 'squat', name: 'Squat', sets: 3, reps: 8, weight: 100 }],
      },
      {
        id: 'cardio',
        day: 'Cardio',
        date: '2026-10-16',
        durationMinutes: 30,
        exercises: [{ id: 'run', name: 'Running', sets: 0, reps: 0, weight: 0 }],
      },
    ];

    expect(getExerciseProgressAnalytics(sessions).map(({ name }) => name)).toEqual(['Squat']);
  });
});
