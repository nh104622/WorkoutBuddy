const MAX_EXERCISE_NAME_LENGTH = 80;

export function parseExerciseName(input: string): string | null {
  const name = input
    .normalize('NFKC')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim();

  if (!name || name.length > MAX_EXERCISE_NAME_LENGTH || /[<>]/.test(name)) {
    return null;
  }

  return name;
}
