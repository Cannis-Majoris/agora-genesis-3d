// Unattended self-hosted server clock cadence (1 tick per 30 s).
export const AWAY_MS = 30_000;
// Personal local world cadence while hidden/closed (1 tick per 5 s = 720 ticks/hour).
export const LOCAL_AWAY_MS = 5_000;
// Live Shared World observatory cadence (2 ticks/s for continuous walking and discussions).
export const SHARED_TICK_MS = 500;
export const MAX_LOCAL_CATCHUP = 360;
export const MAX_REPLICA_INITIAL = 64;
export const MAX_REPLICA_CATCHUP = 240;
export const MAX_CATCHUP_MS = 1600;

export function yieldSlice() {
  if (typeof MessageChannel !== 'undefined') {
    return new Promise((resolve) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => resolve();
      ch.port2.postMessage(null);
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function elapsedSteps(now, since, interval = AWAY_MS) {
  return Number.isSafeInteger(since) && since > 0 && now > since
    ? Math.floor((now-since) / interval) : 0;
}
