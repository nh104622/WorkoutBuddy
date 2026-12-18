import { searchExercises, type ExerciseRecord } from './exercises';
import type { MuscleGroup } from './workout';

export type EquipmentLocation = 'gym' | 'home';
export type LiftingStyle = 'mixed' | 'free' | 'machines';
export type HomeItem = 'dumbbells' | 'barbell' | 'kettlebell' | 'bands' | 'pullup-bar' | 'bench';
export type EquipmentSetup = { access: EquipmentLocation; style: LiftingStyle; items: HomeItem[] };

export const HOME_ITEMS: readonly HomeItem[] = [
  'dumbbells',
  'barbell',
  'kettlebell',
  'bands',
  'pullup-bar',
  'bench',
];
export const DEFAULT_EQUIPMENT: EquipmentSetup = { access: 'gym', style: 'mixed', items: [] };

export function isEquipmentSetup(value: unknown): value is EquipmentSetup {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const setup = value as Partial<EquipmentSetup>;
  return (setup.access === 'gym' || setup.access === 'home')
    && (setup.style === 'mixed' || setup.style === 'free' || setup.style === 'machines')
    && Array.isArray(setup.items)
    && setup.items.every((item) => HOME_ITEMS.includes(item));
}

type Gear = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bar' | 'bodyweight' | 'band' | 'kettlebell' | 'bench';
type ArmFocus = 'biceps' | 'triceps';
type CatalogEntry = { name: string; needs: Gear[]; arm?: ArmFocus };

const entry = (name: string, needs: Gear | Gear[], arm?: ArmFocus): CatalogEntry => ({
  name,
  needs: Array.isArray(needs) ? needs : [needs],
  arm,
});

// Each list is ordered by priority: big compound lifts first, then accessories and
// isolation work, with bodyweight fallbacks last. An exercise is only offered when the
// user has every piece of gear it needs. Names must match the bundled exercise library.
const CATALOG: Partial<Record<MuscleGroup, CatalogEntry[]>> = {
  Chest: [
    entry('Barbell Bench Press - Medium Grip', ['barbell', 'bench']),
    entry('Incline Dumbbell Press', ['dumbbell', 'bench']),
    entry('Machine Bench Press', 'machine'),
    entry('Dumbbell Bench Press', ['dumbbell', 'bench']),
    entry('Cable Crossover', 'cable'),
    entry('Dumbbell Flyes', 'dumbbell'),
    entry('Butterfly', 'machine'),
    entry('One-Arm Kettlebell Floor Press', 'kettlebell'),
    entry('Bench Press - With Bands', 'band'),
    entry('Cross Over - With Bands', 'band'),
    entry('Pushups', 'bodyweight'),
    entry('Push-Ups With Feet Elevated', 'bodyweight'),
    entry('Incline Push-Up', 'bodyweight'),
    entry('Pushups (Close and Wide Hand Positions)', 'bodyweight'),
  ],
  Back: [
    entry('Wide-Grip Lat Pulldown', 'cable'),
    entry('Bent Over Barbell Row', 'barbell'),
    entry('Seated Cable Rows', 'cable'),
    entry('One-Arm Dumbbell Row', 'dumbbell'),
    entry('Pullups', 'bar'),
    entry('Close-Grip Front Lat Pulldown', 'cable'),
    entry('Bent Over Two-Dumbbell Row', 'dumbbell'),
    entry('One-Arm Kettlebell Row', 'kettlebell'),
    entry('Two-Arm Kettlebell Row', 'kettlebell'),
    entry('V-Bar Pullup', 'bar'),
    entry('Hyperextensions (Back Extensions)', 'machine'),
    entry('Reverse Grip Bent-Over Rows', 'barbell'),
    entry('Dumbbell Shrug', 'dumbbell'),
    entry('Inverted Row', 'bodyweight'),
    entry('Superman', 'bodyweight'),
    entry('Hyperextensions With No Hyperextension Bench', 'bodyweight'),
  ],
  Legs: [
    entry('Barbell Squat', 'barbell'),
    entry('Leg Press', 'machine'),
    entry('Romanian Deadlift', 'barbell'),
    entry('Lying Leg Curls', 'machine'),
    entry('Goblet Squat', 'dumbbell'),
    entry('Goblet Squat', 'kettlebell'),
    entry('Barbell Hip Thrust', ['barbell', 'bench']),
    entry('Standing Calf Raises', 'machine'),
    entry('Dumbbell Lunges', 'dumbbell'),
    entry('Leg Extensions', 'machine'),
    entry('Stiff-Legged Dumbbell Deadlift', 'dumbbell'),
    entry('Kettlebell One-Legged Deadlift', 'kettlebell'),
    entry('Dumbbell Step Ups', 'dumbbell'),
    entry('Hack Squat', 'machine'),
    entry('Seated Leg Curl', 'machine'),
    entry('Seated Calf Raise', 'machine'),
    entry('One-Arm Kettlebell Swings', 'kettlebell'),
    entry('Squats - With Bands', 'band'),
    entry('Hip Extension with Bands', 'band'),
    entry('Calf Raises - With Bands', 'band'),
    entry('Bodyweight Squat', 'bodyweight'),
    entry('Bodyweight Walking Lunge', 'bodyweight'),
    entry('Single Leg Glute Bridge', 'bodyweight'),
    entry('Step-up with Knee Raise', 'bodyweight'),
  ],
  Shoulders: [
    entry('Dumbbell Shoulder Press', 'dumbbell'),
    entry('Side Lateral Raise', 'dumbbell'),
    entry('Machine Shoulder (Military) Press', 'machine'),
    entry('Reverse Machine Flyes', 'machine'),
    entry('Face Pull', 'cable'),
    entry('Cable Seated Lateral Raise', 'cable'),
    entry('Barbell Shoulder Press', 'barbell'),
    entry('Reverse Flyes', 'dumbbell'),
    entry('Arnold Dumbbell Press', 'dumbbell'),
    entry('Front Dumbbell Raise', 'dumbbell'),
    entry('Kettlebell Arnold Press', 'kettlebell'),
    entry('Two-Arm Kettlebell Military Press', 'kettlebell'),
    entry('Shoulder Press - With Bands', 'band'),
    entry('Lateral Raise - With Bands', 'band'),
    entry('Back Flyes - With Bands', 'band'),
    entry('Band Pull Apart', 'band'),
    entry('Upright Row - With Bands', 'band'),
    entry('Push-Ups With Feet Elevated', 'bodyweight'),
  ],
  // Biceps and triceps alternate so any prefix of the list stays balanced.
  Arms: [
    entry('Dumbbell Bicep Curl', 'dumbbell', 'biceps'),
    entry('Triceps Pushdown - Rope Attachment', 'cable', 'triceps'),
    entry('Hammer Curls', 'dumbbell', 'biceps'),
    entry('Dumbbell One-Arm Triceps Extension', 'dumbbell', 'triceps'),
    entry('Barbell Curl', 'barbell', 'biceps'),
    entry('Lying Triceps Press', ['barbell', 'bench'], 'triceps'),
    entry('Machine Bicep Curl', 'machine', 'biceps'),
    entry('Machine Triceps Extension', 'machine', 'triceps'),
    entry('Cable Hammer Curls - Rope Attachment', 'cable', 'biceps'),
    entry('Standing Dumbbell Triceps Extension', 'dumbbell', 'triceps'),
    entry('Incline Dumbbell Curl', ['dumbbell', 'bench'], 'biceps'),
    entry('Concentration Curls', 'dumbbell', 'biceps'),
    entry('Chin-Up', 'bar', 'biceps'),
    entry('Kettlebell Overhead Triceps Extension', 'kettlebell', 'triceps'),
    entry('Band Skull Crusher', 'band', 'triceps'),
    entry('Speed Band Overhead Triceps', 'band', 'triceps'),
    entry('Bench Dips', 'bodyweight', 'triceps'),
    entry('Push-Ups - Close Triceps Position', 'bodyweight', 'triceps'),
    entry('Standing Towel Triceps Extension', 'bodyweight', 'triceps'),
  ],
  Core: [
    entry('Plank', 'bodyweight'),
    entry('Cable Crunch', 'cable'),
    entry('Hanging Leg Raise', 'bar'),
    entry('Ab Crunch Machine', 'machine'),
    entry('Russian Twist', 'bodyweight'),
    entry('Reverse Crunch', 'bodyweight'),
    entry('Dead Bug', 'bodyweight'),
    entry('Side Bridge', 'bodyweight'),
    entry('Crunches', 'bodyweight'),
  ],
};

const GYM_GEAR: readonly Gear[] = ['barbell', 'dumbbell', 'machine', 'cable', 'bar', 'bench', 'bodyweight'];
const HOME_GEAR: Record<HomeItem, Gear> = {
  dumbbells: 'dumbbell',
  barbell: 'barbell',
  kettlebell: 'kettlebell',
  bands: 'band',
  'pullup-bar': 'bar',
  bench: 'bench',
};

function availableGear(setup: EquipmentSetup): ReadonlySet<Gear> {
  return setup.access === 'gym'
    ? new Set(GYM_GEAR)
    : new Set<Gear>(['bodyweight', ...setup.items.map((item) => HOME_GEAR[item])]);
}

const isFree = (gear: Gear) => gear === 'barbell' || gear === 'dumbbell' || gear === 'kettlebell';
const isMachine = (gear: Gear) => gear === 'machine' || gear === 'cable';
const STYLE_RANK: Record<Exclude<LiftingStyle, 'mixed'>, (gear: Gear) => number> = {
  free: (gear) => isFree(gear) ? 0 : isMachine(gear) ? 1 : 2,
  machines: (gear) => isMachine(gear) ? 0 : isFree(gear) ? 1 : 2,
};

function rankedEntries(group: MuscleGroup, setup: EquipmentSetup, armFocus?: ArmFocus): CatalogEntry[] {
  const gear = availableGear(setup);
  const seen = new Set<string>();
  const usable = (CATALOG[group] ?? []).filter((item) => {
    if (seen.has(item.name) || !item.needs.every((need) => gear.has(need))) {
      return false;
    }
    seen.add(item.name);
    return true;
  });
  const focused = armFocus ? usable.filter((item) => item.arm === armFocus) : usable;
  // Fall back to any arm work when the user's gear has nothing for the focused muscle.
  const entries = focused.length > 0 ? focused : usable;
  if (setup.access !== 'gym' || setup.style === 'mixed') {
    return entries;
  }
  const rank = STYLE_RANK[setup.style];
  const primary = (item: CatalogEntry) => item.needs.find((need) => need !== 'bench') ?? 'bodyweight';
  return entries
    .map((item, index) => ({ item, index }))
    .sort((left, right) =>
      rank(primary(left.item)) - rank(primary(right.item)) || left.index - right.index)
    .map(({ item }) => item);
}

// Muscle groups where the chosen equipment leaves too few exercise options.
export function getLimitedGroups(setup: EquipmentSetup): MuscleGroup[] {
  const groups: MuscleGroup[] = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms'];
  return groups.filter((group) => rankedEntries(group, setup).length < 4);
}

const recordsByName = new Map<string, ExerciseRecord>();

export function getExerciseRecord(name: string): ExerciseRecord | undefined {
  if (recordsByName.size === 0) {
    for (const record of searchExercises('')) {
      recordsByName.set(record.name, record);
    }
  }
  return recordsByName.get(name);
}

// `occurrence` rotates the picks when the same muscle group is trained more than once
// per week so the second session uses different exercises. `exclude` removes exercises
// already used earlier the same day.
export function pickExercises(
  group: MuscleGroup,
  count: number,
  setup: EquipmentSetup,
  occurrence = 0,
  armFocus?: ArmFocus,
  exclude: ReadonlySet<string> = new Set(),
): ExerciseRecord[] {
  const entries = rankedEntries(group, setup, armFocus).filter((item) => !exclude.has(item.name));
  const take = Math.min(count, entries.length);
  if (take === 0) {
    return [];
  }
  const offset = (occurrence * Math.ceil(take / 2)) % entries.length;
  return Array.from({ length: take }, (_, index) => entries[(offset + index) % entries.length])
    .flatMap((item) => {
      const record = getExerciseRecord(item.name);
      return record ? [record] : [];
    });
}

export function getCatalogExerciseNames(): string[] {
  return Object.values(CATALOG).flatMap((items) => items.map((item) => item.name));
}
