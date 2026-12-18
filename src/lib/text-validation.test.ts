import { describe, expect, it } from 'vitest';

import { parseExerciseName } from './text-validation';

describe('parseExerciseName', () => {
  it('trims and normalizes plain text names', () => {
    expect(parseExerciseName('  Dumbbell Press  ')).toBe('Dumbbell Press');
  });

  it('rejects markup, control-only input, and names over the limit', () => {
    expect(parseExerciseName('<script>alert(1)</script>')).toBeNull();
    expect(parseExerciseName('Press\u0000')).toBe('Press');
    expect(parseExerciseName('x'.repeat(81))).toBeNull();
    expect(parseExerciseName('   ')).toBeNull();
  });
});
