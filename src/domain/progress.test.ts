import { describe, expect, it } from 'vitest';

import {
  detectPersonalRecords,
  countPersonalRecords,
  getLevelProgress,
  getProgressSummary,
  getWeekStreak,
  getWeeklyTrainingSummaries,
  getWeeklyGoalProgress,
} from './progress';
import type { WorkoutSession } from './workout';

const session = (id: string, date: string, weight: number, name = 'Bench Press'): WorkoutSession => ({
  id,
  day: 'Chest',
  date,
  durationMinutes: 45,
  exercises: [{ id: `${id}-e`, name, sets: 3, reps: 10, weight }],
});

describe('progress and rewards', () => {
  it('counts unique training days through today toward the weekly goal', () => {
    expect(getWeeklyGoalProgress([
      session('a', '2026-10-19', 100),
      session('b', '2026-10-19', 110),
      session('future', '2026-10-22', 120),
      session('previous', '2026-10-18', 90),
    ], 3, '2026-10-21')).toEqual({ completed: 1, target: 3, met: false });
  });
  it('summarizes weekly frequency and lifted volume, including empty weeks and excluding future sessions', () => {
    const cardio: WorkoutSession = { ...session('c', '2026-10-21', 100), day: 'Cardio' };
    expect(getWeeklyTrainingSummaries([
      session('a', '2026-10-12', 100),
      session('b', '2026-10-21', 110),
      cardio,
      session('future', '2026-10-22', 200),
    ], '2026-10-21', 3)).toEqual([
      { weekStart: '2026-10-05', sessions: 0, volume: 0 },
      { weekStart: '2026-10-12', sessions: 1, volume: 3000 },
      { weekStart: '2026-10-19', sessions: 2, volume: 3300 },
    ]);
  });

  it('detects a record only when a prior lift exists and is beaten', () => {
    const first = session('a', '2026-10-05', 100);
    expect(detectPersonalRecords([], first)).toEqual([]);
    expect(detectPersonalRecords([first], session('b', '2026-10-07', 105))).toEqual([
      { exerciseName: 'Bench Press', weight: 105, previousWeight: 100 },
    ]);
    expect(detectPersonalRecords([first], session('c', '2026-10-07', 100))).toEqual([]);
  });

  it('counts records per exercise and excludes earlier entries with the same session id', () => {
    const first = session('a', '2026-10-05', 100);
    const repeat = session('a', '2026-10-06', 110);
    const next = session('b', '2026-10-07', 120);
    next.exercises.push({ ...next.exercises[0], id: 'b-2', name: ' BENCH PRESS ', weight: 125 });
    expect(countPersonalRecords([next, repeat, first])).toBe(1);
  });

  it('levels up with quadratic XP thresholds', () => {
    expect(getLevelProgress(0).level).toBe(1);
    expect(getLevelProgress(100).level).toBe(2);
    expect(getLevelProgress(50).percent).toBe(50);
  });

  it('counts consecutive weeks that met the goal without breaking on an in-progress week', () => {
    const sessions = [
      session('a', '2026-10-05', 100), session('b', '2026-10-07', 100),
      session('c', '2026-10-12', 100), session('d', '2026-10-14', 100),
      session('e', '2026-10-19', 100),
    ];
    expect(getWeekStreak(sessions, 2, '2026-10-21')).toBe(2);
    expect(getWeekStreak(sessions, 2, '2026-10-22')).toBe(2);
    expect(getWeekStreak([...sessions, session('f', '2026-10-21', 100)], 2, '2026-10-21')).toBe(3);
  });

  it('awards badges and XP from history', () => {
    const summary = getProgressSummary(
      [session('a', '2026-10-19', 100), session('b', '2026-10-21', 110)],
      2,
      '2026-10-21',
    );
    expect(summary.weeklyGoal.met).toBe(true);
    expect(summary.recordCount).toBe(1);
    expect(summary.level.xp).toBe(2 * 100 + 2 * 10 + 50);
    expect(summary.badges.filter((badge) => badge.earned).map((badge) => badge.id))
      .toEqual(['first-workout', 'first-pr', 'week-goal']);
  });
});
