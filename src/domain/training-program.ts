import type { FitnessGoal, Sex, TrainingExperience, WeightUnit } from './nutrition';
import type { ExerciseRecord } from './exercises';
import { DEFAULT_EQUIPMENT, isEquipmentSetup, pickExercises, type EquipmentSetup } from './exercise-catalog';
import { weightFromKilograms, weightToKilograms } from './units';
import type { MuscleGroup } from './workout';

export type ProgramType =
  | 'full-body'
  | 'upper-lower'
  | 'chest-back-arms'
  | 'push-pull-legs'
  | 'body-part'
  | 'torso-limbs'
  | 'hybrid';
export type TrainingDayKind = 'strength' | 'cardio' | 'rest';

export const PROGRAM_TYPES: readonly ProgramType[] = [
  'full-body',
  'upper-lower',
  'chest-back-arms',
  'push-pull-legs',
  'body-part',
  'torso-limbs',
  'hybrid',
];

export type ProgramDay = {
  id: string;
  dayNumber: number;
  kind: TrainingDayKind;
  focusGroups: MuscleGroup[];
};

export type ProgramExercise = {
  id: string;
  dayId: string;
  muscleGroup: MuscleGroup;
  exerciseName: string;
  custom: boolean;
  sets: number;
  reps: number;
  weightKg: number;
};

export type WorkoutProgram = {
  daysPerWeek: number;
  experience: TrainingExperience;
  type: ProgramType;
  days: ProgramDay[];
  exercises: ProgramExercise[];
  equipment?: EquipmentSetup;
};

export type ProgramBlueprint = {
  type: ProgramType;
  days: { kind: TrainingDayKind; focusGroups: MuscleGroup[] }[];
};

type WeekSlot = MuscleGroup[] | 'rest' | 'cardio';

const REST: WeekSlot = 'rest';
const CARDIO: WeekSlot = 'cardio';

const week = (type: ProgramType, slots: WeekSlot[]): ProgramBlueprint => ({
  type,
  days: slots.map((slot) => slot === 'rest'
    ? { kind: 'rest' as TrainingDayKind, focusGroups: [] }
    : slot === 'cardio'
      ? { kind: 'cardio' as TrainingDayKind, focusGroups: ['Cardio'] as MuscleGroup[] }
      : { kind: 'strength' as TrainingDayKind, focusGroups: slot }),
});

const CHEST_BACK: MuscleGroup[] = ['Chest', 'Back'];
const ARMS_SHOULDERS: MuscleGroup[] = ['Arms', 'Shoulders'];
const LEGS_CORE: MuscleGroup[] = ['Legs', 'Core'];
const UPPER: MuscleGroup[] = ['Chest', 'Back', 'Shoulders', 'Arms'];
const PUSH: MuscleGroup[] = ['Chest', 'Shoulders', 'Arms'];
const PULL: MuscleGroup[] = ['Back', 'Arms'];
const FULL_A: MuscleGroup[] = ['Chest', 'Back', 'Legs', 'Core'];
const FULL_B: MuscleGroup[] = ['Chest', 'Back', 'Legs', 'Arms'];
const FULL_C: MuscleGroup[] = ['Chest', 'Back', 'Legs', 'Shoulders', 'Core'];

// Rest days that can host extra cardio, in order of preference. Day 7 stays a true rest day.
const CARDIO_CANDIDATES = [3, 5, 1, 4, 2];

function withCardio(plan: ProgramBlueprint, goal: FitnessGoal): ProgramBlueprint {
  const targetCardioDays = goal === 'lose-weight' ? 2 : goal === 'tone-up' ? 1 : 0;
  const days = plan.days.map((day) => ({ ...day }));
  let cardioDays = days.filter((day) => day.kind === 'cardio').length;
  for (const index of CARDIO_CANDIDATES) {
    if (cardioDays >= targetCardioDays) {
      break;
    }
    if (days[index].kind === 'rest') {
      days[index] = { kind: 'cardio', focusGroups: ['Cardio'] };
      cardioDays += 1;
    }
  }
  return { ...plan, days };
}

// Schedules follow common coaching templates: full body at low frequency (each muscle
// hit 2-3x/week), upper/lower and chest+triceps / back+biceps pairings at 4 days,
// the classic chest+back / arms+shoulders / legs pairing at 5-6 days, and push/pull/legs
// for experienced lifters. Hard sessions are separated by rest days wherever possible.
// Every day count returns three distinct options; the first is the recommendation.
export function recommendWorkoutPrograms(
  daysPerWeek: number,
  experience: TrainingExperience,
  goal: FitnessGoal = 'general-fitness',
): ProgramBlueprint[] {
  const count = Math.min(7, Math.max(2, Math.round(daysPerWeek)));
  const beginner = experience === 'beginner';
  let options: ProgramBlueprint[];

  if (count === 2) {
    options = [
      week('full-body', [FULL_A, REST, REST, ['Chest', 'Back', 'Legs', 'Arms', 'Shoulders'], REST, REST, REST]),
      week('upper-lower', [[...UPPER, 'Core'], REST, REST, LEGS_CORE, REST, REST, REST]),
      week('torso-limbs', [['Chest', 'Back', 'Core'], REST, REST, ['Legs', 'Shoulders', 'Arms'], REST, REST, REST]),
    ];
  } else if (count === 3) {
    const fullBody = week('full-body', [FULL_A, REST, FULL_B, REST, FULL_C, REST, REST]);
    const pairings = week('chest-back-arms', [CHEST_BACK, REST, ARMS_SHOULDERS, REST, LEGS_CORE, REST, REST]);
    const pushPullLegs = week('push-pull-legs', [PUSH, REST, PULL, REST, LEGS_CORE, REST, REST]);
    options = beginner || goal === 'lose-weight'
      ? [fullBody, pairings, pushPullLegs]
      : [pairings, pushPullLegs, fullBody];
  } else if (count === 4) {
    const upperLower = week('upper-lower', [UPPER, LEGS_CORE, REST, UPPER, LEGS_CORE, REST, REST]);
    const bodyPart = week('body-part', [
      ['Chest', 'Arms'], ['Back', 'Arms'], REST, LEGS_CORE, ['Shoulders', 'Core'], REST, REST,
    ]);
    const fullBody = week('full-body', [FULL_A, FULL_B, REST, FULL_C, REST, FULL_A, REST]);
    options = beginner ? [upperLower, fullBody, bodyPart] : [upperLower, bodyPart, fullBody];
  } else if (count === 5) {
    const pairings = week('chest-back-arms', [
      CHEST_BACK, ARMS_SHOULDERS, LEGS_CORE, CARDIO, CHEST_BACK, ARMS_SHOULDERS, REST,
    ]);
    const hybrid = week('hybrid', [UPPER, LEGS_CORE, REST, PUSH, PULL, ['Legs', 'Core'], REST]);
    const bodyPart = week('body-part', [
      ['Chest'], ['Back'], LEGS_CORE, CARDIO, ['Shoulders'], ['Arms'], REST,
    ]);
    options = beginner ? [pairings, bodyPart, hybrid] : [pairings, hybrid, bodyPart];
  } else if (count === 6) {
    const pushPullLegs = week('push-pull-legs', [PUSH, PULL, LEGS_CORE, PUSH, PULL, LEGS_CORE, REST]);
    const pairings = week('chest-back-arms', [
      CHEST_BACK, ARMS_SHOULDERS, LEGS_CORE, CHEST_BACK, ARMS_SHOULDERS, LEGS_CORE, REST,
    ]);
    const upperLower = week('upper-lower', [UPPER, LEGS_CORE, UPPER, LEGS_CORE, UPPER, LEGS_CORE, REST]);
    options = experience === 'advanced' && goal === 'build-strength'
      ? [pushPullLegs, pairings, upperLower]
      : [pairings, pushPullLegs, upperLower];
  } else {
    // Seven active days: six lifting days plus one cardio / active-recovery day.
    options = [
      week('push-pull-legs', [PUSH, PULL, LEGS_CORE, PUSH, PULL, LEGS_CORE, CARDIO]),
      week('chest-back-arms', [
        CHEST_BACK, ARMS_SHOULDERS, LEGS_CORE, CARDIO, CHEST_BACK, ARMS_SHOULDERS, LEGS_CORE,
      ]),
      week('body-part', [['Chest'], ['Back'], ['Legs'], CARDIO, ['Shoulders'], ['Arms'], ['Core']]),
    ];
  }

  return options.map((option) => withCardio(option, goal));
}

export type StartingWeightContext = {
  bodyWeightKg?: number;
  sex: Sex;
  experience: TrainingExperience;
  weightUnit: WeightUnit;
};

// Working-weight estimates for ~10 reps as a fraction of body weight, based on
// common beginner strength standards. Dumbbell values are per hand.
const LOAD_RATIOS: Partial<Record<MuscleGroup, Record<string, number>>> = {
  Chest: { barbell: 0.45, dumbbell: 0.18, machine: 0.4, cable: 0.2, 'e-z curl bar': 0.2 },
  Back: { barbell: 0.4, dumbbell: 0.18, machine: 0.4, cable: 0.4, 'e-z curl bar': 0.2 },
  Legs: { barbell: 0.6, dumbbell: 0.2, machine: 1, cable: 0.2, kettlebells: 0.2 },
  Shoulders: { barbell: 0.3, dumbbell: 0.12, machine: 0.3, cable: 0.1 },
  Arms: { barbell: 0.2, dumbbell: 0.08, machine: 0.25, cable: 0.25, 'e-z curl bar': 0.2 },
  Core: { cable: 0.25, machine: 0.3 },
};
const EXPERIENCE_LOAD: Record<TrainingExperience, number> = {
  beginner: 1,
  intermediate: 1.4,
  advanced: 1.8,
};

// Returns a conservative starting load in kilograms, rounded to a plate-friendly
// step in the user's unit (5 lb or 2.5 kg). Returns 0 when it cannot be estimated.
export function suggestStartingWeightKg(
  exercise: Pick<ExerciseRecord, 'equipment' | 'mechanic'>,
  muscleGroup: MuscleGroup,
  context: StartingWeightContext,
): number {
  const bodyWeightKg = context.bodyWeightKg;
  if (!bodyWeightKg || !Number.isFinite(bodyWeightKg) || bodyWeightKg <= 0) {
    return 0;
  }
  const ratio = LOAD_RATIOS[muscleGroup]?.[exercise.equipment ?? ''];
  if (!ratio) {
    return 0;
  }
  const isolationFactor = exercise.mechanic !== 'compound' && muscleGroup !== 'Arms' && muscleGroup !== 'Core'
    ? 0.6
    : 1;
  const sexFactor = context.sex === 'female' ? 0.65 : 1;
  const rawKg = bodyWeightKg * ratio * isolationFactor * sexFactor * EXPERIENCE_LOAD[context.experience];
  const step = context.weightUnit === 'lb' ? 5 : 2.5;
  const rawInUnit = weightFromKilograms(rawKg, context.weightUnit);
  const rounded = Math.max(step, Math.round(rawInUnit / step) * step);
  return weightToKilograms(rounded, context.weightUnit);
}

type ProgramVolume = { sets: number; leadSets: number; reps: number };

// 3 sets per exercise is the baseline (10+ weekly sets per muscle comes from training it
// 2x/week). The day's main lift gets a 4th set once you are past the beginner stage.
// Rep ranges: heavier for strength, 8-12 for muscle, higher for toning and fat loss.
export function getProgramVolume(experience: TrainingExperience, goal: FitnessGoal): ProgramVolume {
  const reps = goal === 'build-strength'
    ? experience === 'beginner' ? 10 : experience === 'intermediate' ? 8 : 6
    : goal === 'tone-up'
      ? 15
      : goal === 'lose-weight'
        ? experience === 'beginner' ? 12 : 15
        : experience === 'advanced' ? 10 : 12;
  return { sets: 3, leadSets: experience === 'beginner' ? 3 : 4, reps };
}

const EXERCISE_ORDER: MuscleGroup[] = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core'];

function exerciseCount(group: MuscleGroup, groups: MuscleGroup[]): number {
  const total = groups.length;
  const hasLegs = groups.includes('Legs');
  if (total === 1) {
    return 5;
  }
  if (total === 2) {
    return hasLegs ? (group === 'Legs' ? 4 : 2) : 3;
  }
  if (total === 3) {
    return group === 'Core' ? 1 : 2;
  }
  if (hasLegs) {
    return group === 'Legs' ? 2 : 1;
  }
  return group === 'Core' || group === 'Shoulders' ? 1 : 2;
}

// Push days train triceps, pull days train biceps; mixed days get both.
function armFocusFor(groups: MuscleGroup[]): 'biceps' | 'triceps' | undefined {
  if (groups.includes('Chest') && !groups.includes('Back')) {
    return 'triceps';
  }
  if (groups.includes('Back') && !groups.includes('Chest')) {
    return 'biceps';
  }
  return undefined;
}

export type ProgramOptions = {
  bodyWeightKg?: number;
  sex?: Sex;
  weightUnit?: WeightUnit;
  equipment?: EquipmentSetup;
};

export function createWorkoutProgram(
  blueprintValue: ProgramBlueprint,
  daysPerWeek: number,
  experience: TrainingExperience,
  goal: FitnessGoal,
  options: ProgramOptions = {},
): WorkoutProgram {
  const equipment = options.equipment ?? DEFAULT_EQUIPMENT;
  const days = blueprintValue.days.map((day, index) => ({
    id: `day-${index + 1}`,
    dayNumber: index + 1,
    ...day,
  }));
  const { sets, leadSets, reps } = getProgramVolume(experience, goal);
  const seen = new Map<MuscleGroup, number>();
  const exercises = days.flatMap((day) => {
    if (day.kind !== 'strength') {
      return [];
    }

    const groups = EXERCISE_ORDER.filter((group) => day.focusGroups.includes(group));
    const armFocus = armFocusFor(day.focusGroups);
    const picked = groups.flatMap((muscleGroup) => {
      const occurrence = seen.get(muscleGroup) ?? 0;
      seen.set(muscleGroup, occurrence + 1);
      return pickExercises(
        muscleGroup,
        exerciseCount(muscleGroup, day.focusGroups),
        equipment,
        occurrence,
        muscleGroup === 'Arms' ? armFocus : undefined,
      ).map((exercise, index) => ({ exercise, muscleGroup, index }));
    });

    return picked.map(({ exercise, muscleGroup, index }, position) => ({
      id: `${day.id}-${muscleGroup.toLowerCase()}-${index + 1}`,
      dayId: day.id,
      muscleGroup,
      exerciseName: exercise.name,
      custom: false,
      sets: position === 0 ? leadSets : sets,
      reps,
      weightKg: suggestStartingWeightKg(exercise, muscleGroup, {
        bodyWeightKg: options.bodyWeightKg,
        sex: options.sex ?? 'male',
        experience,
        weightUnit: options.weightUnit ?? 'lb',
      }),
    }));
  });
  return {
    daysPerWeek,
    experience,
    type: blueprintValue.type,
    days,
    exercises,
    equipment,
  };
}

export function createProgramFromRoutine(
  routine: MuscleGroup[],
  experience: TrainingExperience = 'beginner',
): WorkoutProgram {
  const trainingGroups = routine.filter((day) => day !== 'Rest' && day !== 'Cardio').slice(0, 6);
  const days = Array.from({ length: 7 }, () => ({
    kind: 'rest' as TrainingDayKind,
    focusGroups: [] as MuscleGroup[],
  }));
  const positions = trainingGroups.length === 2 ? [0, 3]
    : trainingGroups.length === 3 ? [0, 2, 4]
      : trainingGroups.length === 4 ? [0, 1, 3, 5]
        : trainingGroups.length === 5 ? [0, 1, 2, 4, 5]
          : [0, 1, 2, 4, 5, 6];
  trainingGroups.forEach((group, index) => {
    const position = positions[index];
    if (position !== undefined) {
      days[position] = { kind: 'strength', focusGroups: [group] };
    }
  });
  if (routine.includes('Cardio')) {
    days[3] = { kind: 'cardio', focusGroups: ['Cardio'] };
  }
  const value: ProgramBlueprint = { type: 'full-body', days };
  return createWorkoutProgram(value, trainingGroups.length || 2, experience, 'general-fitness');
}


export function isWorkoutProgram(value: unknown): value is WorkoutProgram {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const program = value as Partial<WorkoutProgram>;
  const days = program.days;
  const equipment = program.equipment;
  return Number.isInteger(program.daysPerWeek)
    && (program.daysPerWeek ?? 0) >= 2
    && (program.daysPerWeek ?? 0) <= 7
    && ['beginner', 'intermediate', 'advanced'].includes(program.experience ?? '')
    && PROGRAM_TYPES.includes(program.type as ProgramType)
    && (equipment === undefined || isEquipmentSetup(equipment))
    && Array.isArray(days)
    && days.length === 7
    && days.every((day, index) =>
      typeof day === 'object'
      && day !== null
      && day.id === `day-${index + 1}`
      && day.dayNumber === index + 1
      && ['strength', 'cardio', 'rest'].includes(day.kind)
      && Array.isArray(day.focusGroups)
      && day.focusGroups.every((group) => [
        'Chest', 'Back', 'Legs', 'Arms', 'Shoulders', 'Core', 'Cardio',
      ].includes(group)),
    )
    && Array.isArray(program.exercises)
    && program.exercises.every((exercise) =>
      typeof exercise === 'object'
      && exercise !== null
      && typeof exercise.id === 'string'
      && typeof exercise.dayId === 'string'
      && typeof exercise.exerciseName === 'string'
      && typeof exercise.custom === 'boolean'
      && Number.isFinite(exercise.sets)
      && Number.isFinite(exercise.reps)
      && Number.isFinite(exercise.weightKg)
      && days.some((day) =>
        day.id === exercise.dayId
        && day.kind === 'strength'
        && day.focusGroups.includes(exercise.muscleGroup),
      ),
    );
}
