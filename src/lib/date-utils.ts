import { Instant, LocalDate, ZoneOffset } from '@js-joda/core';

export function parseDate(value: string): LocalDate {
  return LocalDate.parse(value);
}

export function toUtcInstantString(value: string): string {
  const instant = parseDate(value).atStartOfDay(ZoneOffset.UTC).toInstant();
  return `${Instant.ofEpochMilli(instant.toEpochMilli()).toString().replace('Z', '.000Z')}`;
}

export function formatTodayIsoDate(): string {
  return LocalDate.now().toString();
}

export function getCalendarDays(value: string): (string | null)[] {
  const first = LocalDate.parse(value).withDayOfMonth(1);
  return [
    ...Array<null>(first.dayOfWeek().value() - 1).fill(null),
    ...Array.from({ length: first.lengthOfMonth() }, (_, index) => first.plusDays(index).toString()),
  ];
}

export function compareDateStrings(left: string, right: string): number {
  const leftValue = left.includes('T') ? Instant.parse(left) : parseDate(left).atStartOfDay(ZoneOffset.UTC).toInstant();
  const rightValue = right.includes('T') ? Instant.parse(right) : parseDate(right).atStartOfDay(ZoneOffset.UTC).toInstant();

  return leftValue.compareTo(rightValue);
}

export function sortByDateAscending<T extends { date: string }>(values: T[]): T[] {
  return [...values].sort((left, right) => compareDateStrings(left.date, right.date));
}

export function sortByDateDescending<T extends { date: string }>(values: T[]): T[] {
  return [...values].sort((left, right) => compareDateStrings(right.date, left.date));
}
