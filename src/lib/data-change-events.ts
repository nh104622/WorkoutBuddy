type DataChangeListener = () => void;

const listeners = new Set<DataChangeListener>();

export function subscribeToLocalDataChanges(listener: DataChangeListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notifyLocalDataChanged(): void {
  listeners.forEach((listener) => listener());
}
