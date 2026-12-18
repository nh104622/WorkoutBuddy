import type { HeightUnit, WeightUnit } from './nutrition';

const POUNDS_PER_KILOGRAM = 2.2046226218;
const CENTIMETERS_PER_INCH = 2.54;
const INCHES_PER_FOOT = 12;

export function weightToKilograms(value: number, unit: WeightUnit): number {
  return unit === 'lb' ? value / POUNDS_PER_KILOGRAM : value;
}

export function weightFromKilograms(value: number, unit: WeightUnit): number {
  return unit === 'lb' ? value * POUNDS_PER_KILOGRAM : value;
}

export function heightToCentimeters(value: number, unit: HeightUnit): number {
  return unit === 'ft-in' ? value * INCHES_PER_FOOT * CENTIMETERS_PER_INCH : value;
}

export function heightFromCentimeters(value: number, unit: HeightUnit): number {
  return unit === 'ft-in' ? value / (INCHES_PER_FOOT * CENTIMETERS_PER_INCH) : value;
}

export function formatHeight(value: number, unit: HeightUnit): string {
  if (unit === 'cm') {
    return `${Math.round(value)} cm`;
  }

  const totalInches = Math.round(value / CENTIMETERS_PER_INCH);
  return `${Math.floor(totalInches / INCHES_PER_FOOT)}' ${totalInches % INCHES_PER_FOOT}"`;
}
