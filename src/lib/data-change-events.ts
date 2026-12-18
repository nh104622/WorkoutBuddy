type DataChangeListener = (source: 'local' | 'sync') => void;

const listeners = new Set<DataChangeListener>();

export function subscribeToLocalDataChanges(listener: DataChangeListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notifyLocalDataChanged(source: 'local' | 'sync' = 'local'): void {
  listeners.forEach((listener) => listener(source));
}
