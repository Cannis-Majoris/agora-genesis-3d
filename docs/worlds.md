# Agora Genesis — Worlds & 24/7 Continuity Guide

## Trying Both Views

Open Agora Genesis and let a few seconds pass. Pause the simulation and refresh the page: you return to the exact same residents, date, and paused state. Unpause time and click **Shared world ↗** in the top bar. That read-only spectator window lets you switch between all six cities, inspect residents, follow their decisions, and switch between English and French (`EN | FR`) — while every control that would mutate the shared world is locked. Close that window to return to your private world.

Each browser profile on the same origin owns its own **Personal World** (no account required). Because saves live in the browser's IndexedDB on static hosting, clearing site data, using incognito windows, or switching domains resets local storage. Export a JSON snapshot regularly from **Save**. Every new Personal World starts with a randomized seed so two runs evolve differently; saved snapshots preserve RNG state for exact continuation.

## How 24/7 Persistence Works

| Status label | Behavior |
| --- | --- |
| **Personal world · On this device** | Saved continuously to IndexedDB every ~4 seconds (and immediately on major changes, tab hide, `pagehide`, and `beforeunload`), backed by a synchronous `localStorage` clock heartbeat. While the tab is hidden, a background interval steps all six cities once every 5 seconds. After closing the app completely, elapsed time is replayed at 1 tick per 5 seconds on return (capped at `360` ticks / `1.6 s` budget per visit with an instant **Open now** skip button so mobile browsers never freeze). |
| **Spectator · Common clock · Live** | Read-only replica shared by every visitor using the same build. All browsers follow a single UTC origin (`seed 738394821`, tick `96` at `2026-12-30T06:00:00Z`) advancing at **2 ticks/s** with smooth 60fps interpolation so residents walk and debate continuously. Initial cold open is capped at `64` ticks (~0.4 s) and subsequent resumes at `240` ticks (`1.6 s` budget with an instant **Open now** skip button), cached every ~4 seconds with offset metadata; reloads resume right where you left off and tolerate ±24 ticks of clock jitter. |
| **Personal world · Server live** | The optional self-hosted Node.js 24 server runs all private worlds and the shared world continuously in real time even with zero open browsers. State is persisted in SQLite (`node:sqlite`), commands are ordered and validated server-side, and clients receive compressed checkpoints on join/change. |
| **Server catching up** | After a server restart or downtime, the Node server replays missed 30-second cycles automatically. Interactive commands pause briefly until catch-up finishes. |

### Reliability Details
- **Ordered save queue:** IndexedDB writes are strictly serialized (`saveChain`), and the compare-and-swap revision only advances after a transaction commits. Overlapping timer, UI-change, and hide events never race or falsely trigger tab conflicts.
- **Abrupt close safety:** A synchronous `localStorage` heartbeat (`agora_local_clock_v1`) records the last confirmed timestamp on every save, `visibilitychange`, `pagehide`, and `beforeunload`, so killing a browser tab on mobile preserves the exact absence start time.
- **Corrupt-save recovery:** If an automatic IndexedDB checkpoint ever fails deserialization, the raw payload is backed up to `auto-corrupt-backup`, the user sees a notice, and normal autosaving continues cleanly instead of halting persistence.
- **Explicit pause respected:** Pausing your Personal World also pauses background and offline advancement until you press Play (`Space`).

## Running the Always-On 24/7 Server (Optional, Self-Hosted)

On static Vercel hosting, no background process runs while all browsers are closed — Personal World uses continuous browser persistence + offline catch-up, and Shared World uses the deterministic UTC clock + local IndexedDB caching.

If you want a **true always-on process** running 24/7 with zero open browsers (using Node.js built-in SQLite, with zero paid databases or external services):

```sh
npm ci
npm run build
npm start
```

Or run the included Node 24 container with persistent storage:

```sh
docker build -t agora-genesis .
docker run -d --restart unless-stopped -p 127.0.0.1:8080:8080 -v agora-data:/data agora-genesis
```

Open:
- Personal World: `http://127.0.0.1:8080/`
- Shared World (read-only spectator): `http://127.0.0.1:8080/?world=shared`
- Device-local Personal World: `http://127.0.0.1:8080/?world=local`

### Operations & Security Defaults
- **Binding & proxy:** listens on `127.0.0.1:8080` by default. Set `HOST`, `PORT`, and exact `PUBLIC_ORIGIN` (no trailing slash) when deploying behind an HTTPS reverse proxy with access controls and rate limiting.
- **Capacity:** `MAX_WORLDS` defaults to `6` private worlds in addition to the shared world. Worlds stay resident in memory so increase carefully based on host RAM.
- **Storage:** `WORLD_DIR` defaults to `.planets` (keep it outside `dist/` on persistent disk). Stop the server cleanly before backing up the directory.
- **Privacy & access:** each private world is bound to an `HttpOnly; SameSite=Strict` cookie (plus `Secure` over HTTPS), hashed with SHA-256 server-side. Server-hosted worlds never call external LLM providers.
- **Adaptive cadence:** when a visitor is actively connected, the server runs at the chosen speed; 6 seconds after the last heartbeat, it shifts automatically to 1 tick per 30 seconds unless explicitly paused.

## Autonomous Citizen Intentions

Each citizen selects a measurable goal from four priorities: **recovery** (*Regain balance*), **connection** (*Build connections*), **knowledge** (*Develop skills*), and **security** (*Grow savings*). Residents can pursue a goal across several actions, interrupt immediately for emergencies, and re-evaluate strategies when progress stalls. The Inspector displays the active goal, attempted actions, previous trial count, and goal contribution score.

Custom visitor topics (**+ Topic** / `T`) and monoliths create real events inside the city rather than forcing scripted quotas. Citizens have no real consciousness or human sentience — their reasoning is an explicit, inspectable simulation model.

## Verification

- `npm run test:live` — tests citizen goals, strategy switching, multi-user isolation, read-only spectator mode, elapsed-cycle catch-up, pause persistence, conflict detection, and restart recovery.
- `node scripts/test-planet.mjs` — verifies full 6-city serialization round-trips, legacy v1–v4 import, inter-city trade, voice filtering (`EN` default + `FR` switch), and learning dynamics.
- `python3 scripts/verify-live.py` — end-to-end Chromium verification against both static preview and the standalone Node server (requires Playwright and Chromium).
