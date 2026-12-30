import { openStorage } from '../sim/planet.js';
import { LOCAL_AWAY_MS, MAX_LOCAL_CATCHUP, MAX_CATCHUP_MS, yieldSlice, elapsedSteps } from './clock.js';
import { t } from '../i18n/index.js';
import { el } from '../ui/dom.js';

const HEARTBEAT_KEY = 'agora_local_clock_v1';

function readHeartbeat() {
  try {
    const raw = localStorage.getItem(HEARTBEAT_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && Number.isSafeInteger(data.at) && data.at > 0 ? data : null;
  } catch {
    return null;
  }
}

function writeHeartbeat(rev, at, tick, paused) {
  try {
    localStorage.setItem(HEARTBEAT_KEY, JSON.stringify({
      rev: rev || null,
      at,
      tick,
      paused: Boolean(paused),
    }));
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

// Compare-and-swap inside the same transaction as the large snapshot. A
// stale tab cannot replace a newer checkpoint, including after a reset.
function checkpoint(db, previous, record) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('snapshots', record ? 'readwrite' : 'readonly');
    const store = tx.objectStore('snapshots');
    const meta = store.get('auto-clock');
    const snapshot = !record && store.get('auto');
    let conflict = false;
    if (record) meta.onsuccess = () => {
      if (meta.result?.revision !== previous) { conflict = true; return; }
      store.put(record.raw, 'auto');
      store.put({ revision: record.revision, at: record.at }, 'auto-clock');
    };
    tx.oncomplete = () => resolve(record ? !conflict : { raw: snapshot.result, ...meta.result });
    tx.onabort = () => reject(tx.error);
  });
}

function backupCorrupt(db, raw) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('snapshots', 'readwrite');
      tx.objectStore('snapshots').put(raw, 'auto-corrupt-backup');
      tx.oncomplete = () => resolve(true);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function localClock(sim, toast) {
  const state = sim.clock = { mode: 'local', advanced: 0 };
  let db, revision, hiddenAt, busy = false, lastSavedTick = -1;
  let saveChain = Promise.resolve();

  function warn(key) {
    state.mode = key;
    toast('life.' + key);
    sim.refresh();
  }

  try {
    db = await openStorage();
  } catch {
    warn('unavailable');
    return;
  }

  try {
    const saved = await checkpoint(db);
    if (saved.raw !== undefined) {
      try {
        sim.deserialize(saved.raw);
        revision = saved.revision;
        hiddenAt = saved.at;
        lastSavedTick = sim.tick;
        const hb = readHeartbeat();
        if (hb && hb.at > (hiddenAt || 0) && (hb.rev === revision || (!hiddenAt && hb.tick === sim.tick))) {
          hiddenAt = hb.at;
        }
      } catch {
        // Back up an unreadable save and recover cleanly so persistence never bricks.
        await backupCorrupt(db, saved.raw);
        revision = saved.revision;
        hiddenAt = undefined;
        toast('life.invalid');
      }
    }
  } catch {
    warn('unavailable');
    return;
  }

  function save(overrideAt) {
    if (state.mode !== 'local') return saveChain;
    saveChain = saveChain.then(async () => {
      if (state.mode !== 'local') return false;
      try {
        const previous = revision;
        const nextRev = crypto.getRandomValues(new Uint32Array(4)).join('-');
        const raw = sim.serialize();
        const at = overrideAt ?? (hiddenAt ?? Date.now());
        const savedTick = sim.tick;
        const ok = await checkpoint(db, previous, { revision: nextRev, raw, at });
        if (!ok) {
          if (state.mode === 'local') warn('conflict');
          return false;
        }
        revision = nextRev;
        lastSavedTick = savedTick;
        writeHeartbeat(revision, at, savedTick, sim.paused);
        return true;
      } catch {
        if (state.mode === 'local') warn('unavailable');
        return false;
      }
    });
    return saveChain;
  }

  async function resume() {
    if (busy) return;
    busy = true;
    const now = Date.now();
    const rawSteps = sim.paused ? 0 : elapsedSteps(now, hiddenAt, LOCAL_AWAY_MS);
    const steps = Math.min(rawSteps, MAX_LOCAL_CATCHUP);
    if (steps > 0) {
      sim.replaying = true;
      if (steps <= 12) {
        try {
          for (let i = 0; i < steps; i += 1) {
            sim.step();
            hiddenAt += LOCAL_AWAY_MS;
          }
          state.advanced = steps;
          if (!document.hidden) toast('life.advanced', { n: state.advanced });
        } finally {
          sim.replaying = false;
        }
      } else {
        // Run the real model in small slices so mobile and Chromebook UIs stay responsive.
        const startedAt = performance.now();
        let skipped = false;
        const progress = el('progress', { max: steps, value: 0 });
        const label = el('p', { text: t('life.progress') });
        const skipBtn = el('button', { type: 'button', className: 'btn btn-sm', text: t('life.skip'), onClick: () => { skipped = true; } });
        const dialog = el('dialog', { className: 'life-replay' }, [label, progress, skipBtn]);
        dialog.oncancel = e => e.preventDefault();
        document.body.append(dialog);
        dialog.showModal();
        try {
          for (let i = 0; i < steps && !document.hidden && !skipped;) {
            const until = performance.now() + 44;
            do {
              sim.step();
              hiddenAt += LOCAL_AWAY_MS;
              i += 1;
            } while (i < steps && !skipped && performance.now() < until);
            progress.value = i;
            label.textContent = t('life.progress') + ' · ' + i + ' / ' + steps;
            if (skipped || (i >= 28 && performance.now() - startedAt >= MAX_CATCHUP_MS)) break;
            if (i < steps) await yieldSlice();
          }
          state.advanced = progress.value;
          if (!document.hidden) toast('life.advanced', { n: state.advanced });
        } finally {
          sim.replaying = false;
          dialog.remove();
        }
      }
    }
    if (!document.hidden) hiddenAt = undefined;
    busy = false;
    void save(Date.now());
    sim.refresh();
  }

  function hide() {
    const now = Date.now();
    hiddenAt ??= now;
    writeHeartbeat(revision, hiddenAt, sim.tick, sim.paused);
    save(hiddenAt);
  }

  document.addEventListener('visibilitychange', () => document.hidden ? hide() : resume());
  window.addEventListener('pagehide', hide);
  window.addEventListener('beforeunload', hide);
  window.addEventListener('pageshow', event => { if (event.persisted) resume(); });

  await resume();

  let pending, queued = false;
  sim.onChange(reason => {
    if (['sync', 'discovery', 'era', 'llm'].includes(reason) || busy) return;
    clearTimeout(pending);
    if (reason === 'params') {
      pending = setTimeout(() => save(), 150);
    } else if (!queued) {
      // Start the transaction in this same turn, after all six clocks agree.
      queued = true;
      queueMicrotask(() => { queued = false; save(); });
    }
  });

  // Frequent foreground autosave so quick reloads never lose progress.
  setInterval(() => {
    if (!document.hidden && !busy && sim.tick !== lastSavedTick) {
      save();
    }
  }, 4000);

  // Continuous background stepping while the tab stays open but hidden.
  setInterval(() => {
    if (!document.hidden || sim.paused || busy || state.mode !== 'local') return;
    const now = Date.now();
    const due = Math.min(6, elapsedSteps(now, hiddenAt, LOCAL_AWAY_MS));
    if (due > 0) {
      sim.replaying = true;
      try {
        for (let i = 0; i < due; i += 1) {
          sim.step();
          hiddenAt += LOCAL_AWAY_MS;
        }
      } finally {
        sim.replaying = false;
      }
      writeHeartbeat(revision, hiddenAt, sim.tick, sim.paused);
      save(hiddenAt);
    }
  }, LOCAL_AWAY_MS);
}
