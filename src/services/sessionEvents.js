const listeners = new Set();
export function onSessionExpired(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}
export function notifySessionExpired() {
  for (const callback of listeners) callback();
}
