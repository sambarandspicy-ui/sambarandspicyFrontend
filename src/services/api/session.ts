export type SessionExpiryReason = "session_expired" | "other_device_login";
type Listener = (reason?: SessionExpiryReason) => void;
const listeners = new Set<Listener>();

export function onSessionExpired(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifySessionExpired(reason: SessionExpiryReason = "session_expired") {
  for (const listener of listeners) {
    listener(reason);
  }
}
