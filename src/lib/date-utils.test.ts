import { describe, expect, it } from 'vitest';

import { getCalendarDays } from './date-utils';

describe('calendar days', () => {
  it('aligns a leap-year month to Monday and includes February 29', () => {
    const days = getCalendarDays('2024-02-15');
    expect(days.slice(0, 5)).toEqual([null, null, null, '2024-02-01', '2024-02-02']);
    expect(days.at(-1)).toBe('2024-02-29');
    expect(days.filter(Boolean)).toHaveLength(29);
  });

  it('starts Monday-aligned months without leading blanks', () => {
    expect(getCalendarDays('2026-06-30')[0]).toBe('2026-06-01');
  });
});
