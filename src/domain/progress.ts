import { LocalDate } from '@js-joda/core';

import { createWorkoutSessionSummary, type WorkoutSession } from './workout';

export type PersonalRecord = {
  exerciseName: string;
  weight: number;
  previousWeight: number;
};

export type WeeklyGoalProgress = {
  completed: number;
  target: number;
  met: boolean;
};

export type LevelProgress = {
  xp: number;
  level: number;
  levelStartXp: number;
  nextLevelXp: number;
  percent: number;
};

export type BadgeId =
  | 'first-workout'
  | 'five-workouts'
  | 'ten-workouts'
  | 'twenty-five-workouts'
  | 'first-pr'
  | 'week-goal'
  | 'streak-4';

export type Badge = { id: BadgeId; earned: boolean };

export type ProgressSummary = {
  totalSessions: number;
  weeklyGoal: WeeklyGoalProgress;
  weekStreak: number;
  recordCount: number;
  level: LevelProgress;
  badges: Badge[];
};

export type WeeklyTrainingSummary = {
  weekStart: string;
  sessions: number;
  volume: number;
};

export function getWeeklyTrainingSummaries(
  sessions: WorkoutSession[],
  today: string,
  weeks = 4,
): WeeklyTrainingSummary[] {
  const currentWeek = LocalDate.parse(weekKey(today));
  return Array.from({ length: weeks }, (_, index) => {
    const start = currentWeek.minusWeeks(weeks - index - 1);
    const end = start.plusWeeks(1);
    const weekSessions = sessions.filter((session) =>
      session.date >= start.toString() && session.date < end.toString() && session.date <= today);
    return {
      weekStart: start.toString(),
      sessions: weekSessions.length,
      volume: weekSessions.reduce((total, session) => total + (session.day === 'Cardio' ? 0
        : createWorkoutSessionSummary(session).volume), 0),
    };
  });
}

const XP_PER_SESSION = 100;
const XP_PER_EXERCISE = 10;
const XP_PER_RECORD = 50;

function weekKey(date: string): string {
  const parsed = LocalDate.parse(date);
  return parsed.minusDays(parsed.dayOfWeek().value() - 1).toString();
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

// A record is a heavier load than any earlier session for the same exercise.
// The first time an exercise is logged sets the baseline and is not a record.
export function detectPersonalRecords(
  history: WorkoutSession[],
  session: WorkoutSession,
): PersonalRecord[] {
  const best = new Map<string, number>();
  for (const past of history) {
    if (past.id === session.id) {
      continue;
    }
    for (const exercise of past.exercises) {
      const key = normalizeName(exercise.name);
      best.set(key, Math.max(best.get(key) ?? 0, exercise.weight));
    }
  }

  return findRecords(best, session);
}

function findRecords(best: Map<string, number>, session: WorkoutSession): PersonalRecord[] {
  const records = new Map<string, PersonalRecord>();
  for (const exercise of session.exercises) {
    const key = normalizeName(exercise.name);
    const previous = best.get(key);
    if (previous !== undefined && previous > 0 && exercise.weight > previous) {
      const existing = records.get(key);
      if (!existing || exercise.weight > existing.weight) {
        records.set(key, {
          exerciseName: exercise.name,
          weight: exercise.weight,
          previousWeight: previous,
        });
      }
    }
  }
  return [...records.values()];
}

export function countPersonalRecords(sessions: WorkoutSession[]): number {
  const ordered = [...sessions].sort((left, right) => left.date.localeCompare(right.date));
  const best = new Map<string, number>();
  const seenIds = new Set<string>();
  let total = 0;
  ordered.forEach((session, index) => {
    total += seenIds.has(session.id)
      ? detectPersonalRecords(ordered.slice(0, index), session).length
      : findRecords(best, session).length;
    for (const exercise of session.exercises) {
      const key = normalizeName(exercise.name);
      best.set(key, Math.max(best.get(key) ?? 0, exercise.weight));
    }
    seenIds.add(session.id);
  });
  return total;
}

export function getLevelProgress(xp: number): LevelProgress {
  const safeXp = Math.max(0, Math.floor(xp));
  const level = Math.floor(Math.sqrt(safeXp / 100)) + 1;
  const levelStartXp = 100 * (level - 1) ** 2;
  const nextLevelXp = 100 * level ** 2;
  return {
    xp: safeXp,
    level,
    levelStartXp,
    nextLevelXp,
    percent: Math.round(((safeXp - levelStartXp) / (nextLevelXp - levelStartXp)) * 100),
  };
}

export function getWeeklyGoalProgress(
  sessions: WorkoutSession[],
  target: number,
  today: string,
): WeeklyGoalProgress {
  const currentWeek = weekKey(today);
  const completedDays = new Set(
    sessions.filter((session) => session.date <= today && weekKey(session.date) === currentWeek).map((session) => session.date),
  );
  const safeTarget = Math.max(1, Math.round(target));
  return {
    completed: completedDays.size,
    target: safeTarget,
    met: completedDays.size >= safeTarget,
  };
}

// Consecutive weeks in which the weekly training goal was met. The current week
// only extends the streak once met, so an in-progress week never breaks it.
export function getWeekStreak(sessions: WorkoutSession[], target: number, today: string): number {
  const safeTarget = Math.max(1, Math.round(target));
  const daysByWeek = new Map<string, Set<string>>();
  for (const session of sessions) {
    const key = weekKey(session.date);
    daysByWeek.set(key, (daysByWeek.get(key) ?? new Set()).add(session.date));
  }

  const metWeek = (key: string) => (daysByWeek.get(key)?.size ?? 0) >= safeTarget;
  let cursor = LocalDate.parse(weekKey(today));
  let streak = 0;
  if (metWeek(cursor.toString())) {
    streak += 1;
  }
  cursor = cursor.minusWeeks(1);
  while (metWeek(cursor.toString())) {
    streak += 1;
    cursor = cursor.minusWeeks(1);
  }
  return streak;
}

export function getProgressSummary(
  sessions: WorkoutSession[],
  weeklyTarget: number,
  today: string,
): ProgressSummary {
  const totalSessions = sessions.length;
  const recordCount = countPersonalRecords(sessions);
  const exerciseCount = sessions.reduce((total, session) => total + session.exercises.length, 0);
  const weeklyGoal = getWeeklyGoalProgress(sessions, weeklyTarget, today);
  const weekStreak = getWeekStreak(sessions, weeklyTarget, today);
  const xp = totalSessions * XP_PER_SESSION + exerciseCount * XP_PER_EXERCISE + recordCount * XP_PER_RECORD;

  return {
    totalSessions,
    weeklyGoal,
    weekStreak,
    recordCount,
    level: getLevelProgress(xp),
    badges: [
      { id: 'first-workout', earned: totalSessions >= 1 },
      { id: 'five-workouts', earned: totalSessions >= 5 },
      { id: 'ten-workouts', earned: totalSessions >= 10 },
      { id: 'twenty-five-workouts', earned: totalSessions >= 25 },
      { id: 'first-pr', earned: recordCount >= 1 },
      { id: 'week-goal', earned: weekStreak >= 1 || weeklyGoal.met },
      { id: 'streak-4', earned: weekStreak >= 4 },
    ],
  };
}
