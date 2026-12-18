import { describe, expect, it } from 'vitest';

import { formatHeight, heightFromCentimeters, heightToCentimeters, weightFromKilograms, weightToKilograms } from './units';

describe('unit conversions', () => {
  it('converts pounds and kilograms without losing the canonical value', () => {
    expect(weightToKilograms(220.4623, 'lb')).toBeCloseTo(100, 3);
    expect(weightFromKilograms(100, 'lb')).toBeCloseTo(220.4623, 3);
    expect(weightToKilograms(82, 'kg')).toBe(82);
  });

  it('converts centimeters and feet and inches consistently', () => {
    expect(heightToCentimeters(5.5, 'ft-in')).toBeCloseTo(167.64, 2);
    expect(heightFromCentimeters(167.64, 'ft-in')).toBeCloseTo(5.5, 2);
    expect(formatHeight(180.34, 'ft-in')).toBe(`5' 11"`);
    expect(formatHeight(180.34, 'cm')).toBe('180 cm');
  });
});
