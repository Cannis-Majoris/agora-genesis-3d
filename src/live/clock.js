// Server and shared-world clock cadence (1 tick per 30 s).
export const AWAY_MS = 30_000;
// Personal local world cadence while hidden/closed (1 tick per 5 s = 720 ticks/hour).
export const LOCAL_AWAY_MS = 5_000;
export const MAX_LOCAL_CATCHUP = 2880;
export const MAX_REPLICA_CATCHUP = 1440;

export function elapsedSteps(now, since, interval = AWAY_MS) {
  return Number.isSafeInteger(since) && since > 0 && now > since
    ? Math.floor((now-since) / interval) : 0;
}
