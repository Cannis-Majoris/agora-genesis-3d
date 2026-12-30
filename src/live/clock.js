// The same slow clock powers unattended server worlds and local catch-up.
// An accelerated foreground speed never multiplies an entire absence.
export const AWAY_MS = 30_000;
export const MAX_LOCAL_CATCHUP = 720;
export const MAX_REPLICA_CATCHUP = 720;

export function elapsedSteps(now, since, interval = AWAY_MS) {
  return Number.isSafeInteger(since) && since > 0 && now > since
    ? Math.floor((now-since) / interval) : 0;
}
