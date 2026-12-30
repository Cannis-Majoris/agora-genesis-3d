import { openStorage } from '../sim/planet.js';
import { AWAY_MS, MAX_LOCAL_CATCHUP, elapsedSteps } from './clock.js';
import { t } from '../i18n/index.js';
import { el } from '../ui/dom.js';

// Compare-and-swap inside the same transaction as the large snapshot. A
// stale tab cannot replace a newer checkpoint, including after a reset.
function checkpoint(db, previous, record) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction('snapshots',record ? 'readwrite' : 'readonly');
    const store = tx.objectStore('snapshots');
    const meta = store.get('auto-clock');
    const snapshot = !record && store.get('auto');
    let conflict = false;
    if (record) meta.onsuccess = () => {
      if (meta.result?.revision !== previous) { conflict = true; return; }
      store.put(record.raw,'auto');
      store.put({revision:record.revision,at:record.at},'auto-clock');
    };
    tx.oncomplete = () => resolve(record ? !conflict : {raw:snapshot.result,...meta.result});
    tx.onabort = () => reject(tx.error);
  });
}

export async function localClock(sim, toast) {
  const state = sim.clock = { mode:'local', advanced:0 };
  let db, revision, hiddenAt, busy = false;
  function warn(key) {
    state.mode = key;
    toast('life.'+key);
    sim.refresh();
  }
  try {
    db = await openStorage();
    const saved = await checkpoint(db);
    if (saved.raw !== undefined) sim.deserialize(saved.raw);
    revision = saved.revision;
    hiddenAt = saved.at;
  } catch {
    // Preserve an unreadable save for recovery. Never silently replace it.
    warn(db ? 'invalid' : 'unavailable');
    return;
  }

  function save() {
    if (state.mode !== 'local') return;
    try {
      const previous = revision;
      revision = crypto.getRandomValues(new Uint32Array(4)).join('-');
      const raw = sim.serialize();
      const at = hiddenAt ?? Date.now();
      return checkpoint(db,previous,{revision,raw,at})
        .then(ok => { if (!ok && state.mode === 'local') warn('conflict'); })
        .catch(() => warn('unavailable'));
    } catch { warn('unavailable'); }
  }

  async function resume() {
    if (busy) return;
    busy = true;
    const rawSteps = sim.paused ? 0 : elapsedSteps(Date.now(),hiddenAt);
    const steps = Math.min(rawSteps, MAX_LOCAL_CATCHUP);
    if (steps) {
      // Run the real model in small slices. No missed-cycle shortcut, speech,
      // remote requests or mutation of the interactive speed/pause settings.
      let skipped = false;
      const progress = el('progress',{max:steps,value:0});
      const label = el('p',{text:t('life.progress')});
      const skipBtn = el('button',{type:'button',className:'btn btn-sm',text:t('life.skip'),onClick:()=>{ skipped = true; }});
      const dialog = el('dialog',{className:'life-replay'},[label,progress,skipBtn]);
      dialog.oncancel = e => e.preventDefault();
      document.body.append(dialog);
      dialog.showModal();
      sim.replaying = true;
      try {
        for (let i=0; i<steps && !document.hidden && !skipped;) {
          const until = performance.now()+18;
          do {
            sim.step();
            hiddenAt += AWAY_MS;
            i++;
          } while (i<steps && !skipped && performance.now()<until);
          progress.value = i;
          label.textContent = t('life.progress')+' · '+i+' / '+steps;
          if (i<steps && !skipped) await new Promise(resolve => setTimeout(resolve,0));
        }
        state.advanced = progress.value;
        if (!document.hidden) toast('life.advanced',{n:state.advanced});
      } finally {
        sim.replaying = false;
        dialog.remove();
      }
    }
    if (!document.hidden) hiddenAt = undefined;
    busy = false;
    await save();
    sim.refresh();
  }
  function hide() {
    hiddenAt ??= Date.now();
    save();
  }
  document.addEventListener('visibilitychange',() => document.hidden ? hide() : resume());
  window.addEventListener('pagehide',hide);
  window.addEventListener('pageshow',event => { if (event.persisted) resume(); });
  await resume();
  let pending, queued=false;
  sim.onChange(reason => {
    if (['sync','discovery','era','llm'].includes(reason) || busy) return;
    clearTimeout(pending);
    if (reason==='params') {
      pending = setTimeout(save,150);
    } else if (!queued) {
      // Start the transaction in this same turn, after all six clocks agree.
      queued=true;
      queueMicrotask(()=>{ queued=false; save(); });
    }
  });
  setInterval(() => { if (!document.hidden) save(); }, 12000);
}
