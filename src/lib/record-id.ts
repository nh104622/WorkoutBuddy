export function createRecordId(prefix: string): string {
  const randomSuffix = Math.random().toString(36).slice(2, 12);
  return `${prefix}-${Date.now()}-${randomSuffix}`;
}
