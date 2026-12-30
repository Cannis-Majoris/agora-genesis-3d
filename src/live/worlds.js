import { createPlanet, storePlanet, openStorage } from '../sim/planet.js';
import { localClock } from './local.js';
import { SHARED_TICK_MS, MAX_REPLICA_INITIAL, MAX_REPLICA_CATCHUP, MAX_CATCHUP_MS, yieldSlice } from './clock.js';
import { t } from '../i18n/index.js';
import { el } from '../ui/dom.js';

const mutations = new Set(['setSpeed','setPaused','setPopCap','spawnResource','triggerWeather',
  'triggerEcologicalPulse','dropMonolith','respondToPetition','setWorldParam','applyPreset',
  'triggerMacroShock','directTalk','whisperToCitizen','injectCustomPrompt']);

function mirror(sim, shared, send) {
  return new Proxy(sim,{
    get(target,key) {
      if (['deserialize','reset','loadFromLocalStorage'].includes(key)) return () => false;
      if (!mutations.has(key)) return target[key];
      if (shared) return () => null;
      return (...args) => {
        if (!send({city:target.index, name:key,args})) return null;
        return target[key](...args);
      };
    },
  });
}

// Read-only fallback for static hosts. Use the same epoch and seed on every
// browser. A private game must never become the public world's checkpoint.
const epoch = Date.UTC(2026,11,30,6);
const publicSeed = 738394821;
const cacheKey = 'observatory-v1';
const cacheMetaKey = 'observatory-meta-v1';
async function observatory() {
  const sim = createPlanet(publicSeed);
  sim.clock = {mode:'replica',shared:true};
  // Estimate UTC from the static host without sharing any local state.
  let offset=0;
  try {
    const response=await fetch('./',{method:'HEAD',cache:'no-store',signal:AbortSignal.timeout(3000)});
    const date=Date.parse(response.headers.get('Date'));
    if (response.ok && Number.isFinite(date)) offset=date-Date.now();
  } catch { /* Offline replicas use the device clock. */ }
  const rawLimit = () => 96 + Math.max(0,Date.now()+offset-epoch)/SHARED_TICK_MS;
  let lag = 0;
  let hasCache = false;
  try {
    const [raw, metaRaw] = await Promise.all([
      storePlanet(cacheKey),
      storePlanet(cacheMetaKey).catch(() => null),
    ]);
    let savedLag = 0;
    if (metaRaw) {
      try {
        const meta = JSON.parse(metaRaw);
        if (meta && meta.seed === publicSeed && Number.isFinite(meta.lag) && meta.lag >= 0) savedLag = meta.lag;
      } catch { /* ignore invalid metadata */ }
    }
    if (raw) {
      sim.deserialize(raw);
      // Tolerate small HTTP Date / device clock jitter without wiping progress.
      if (sim.cities[0].seed!==publicSeed || sim.paused || sim.tick>Math.floor(rawLimit()-savedLag)+24) {
        sim.reset();
      } else {
        lag = savedLag;
        hasCache = true;
      }
    }
  } catch { sim.reset(); }
  const behind = Math.max(0, Math.floor(rawLimit() - lag) - sim.tick);
  if (!hasCache && behind > MAX_REPLICA_INITIAL) {
    lag = Math.floor(rawLimit()) - MAX_REPLICA_INITIAL;
  } else if (hasCache && behind > MAX_REPLICA_CATCHUP) {
    lag += behind - MAX_REPLICA_CATCHUP;
  }
  sim.limitTick = () => rawLimit() - lag;
  const target=()=>Math.floor(sim.limitTick());
  let last=sim.tick;
  let lastMetaLag=-1;
  let cacheChain=Promise.resolve();
  const cache=()=>{
    if (last===sim.tick && lastMetaLag===lag) return cacheChain;
    const snapTick=sim.tick;
    const snapLag=lag;
    cacheChain=cacheChain.then(async()=>{
      if (last===snapTick && lastMetaLag===snapLag) return;
      try {
        const db = await openStorage();
        await new Promise((resolve, reject) => {
          const tx = db.transaction('snapshots', 'readwrite');
          const store = tx.objectStore('snapshots');
          store.put(sim.serialize(), cacheKey);
          store.put(JSON.stringify({ lag: snapLag, seed: publicSeed }), cacheMetaKey);
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onabort = () => { db.close(); reject(tx.error); };
        });
        last=snapTick;
        lastMetaLag=snapLag;
      } catch { /* Keep running even if cache quota is full. */ }
    });
    return cacheChain;
  };
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) cache(); });
  window.addEventListener('pagehide',cache);
  window.addEventListener('beforeunload',cache);
  const initialTarget = target();
  if (sim.tick < initialTarget) {
    const gap = initialTarget - sim.tick;
    sim.replaying=true;
    if (gap <= 12) {
      try {
        while (sim.tick<initialTarget) sim.step();
      } finally {
        sim.replaying=false;
      }
    } else {
      const startTick = sim.tick;
      const startedAt = performance.now();
      let skipped = false;
      const total = Math.max(1, gap);
      const label = el('p',{text:t('life.progress')});
      const progress = el('progress',{max:total,value:0});
      const skipBtn = el('button',{type:'button',className:'btn btn-sm',text:t('life.skip'),onClick:()=>{ skipped = true; }});
      const backLink = el('a',{className:'btn btn-sm',href:'./',text:t('life.personal')});
      const dialog = el('dialog',{className:'life-replay'},[label,progress,skipBtn,backLink]);
      dialog.oncancel=e=>e.preventDefault();
      document.body.append(dialog);
      dialog.showModal();
      try {
        while (sim.tick<initialTarget && !skipped) {
          const until=performance.now()+44;
          do {
            sim.step();
          } while (sim.tick<initialTarget && !skipped && performance.now()<until);
          progress.value = Math.min(progress.max, sim.tick - startTick);
          label.textContent=t('life.progress')+' · '+sim.tick+' / '+initialTarget;
          if (sim.tick-last>1000) cache();
          if (skipped || (sim.tick - startTick >= 24 && performance.now() - startedAt >= MAX_CATCHUP_MS)) break;
          if (sim.tick<initialTarget) await yieldSlice();
        }
        if (sim.tick < initialTarget) {
          lag = Math.max(0, Math.floor(rawLimit()) - sim.tick);
        }
      } finally {
        dialog.remove();
        sim.replaying=false;
      }
    }
    // Persist immediately in the background without blocking first render.
    void cache();
  }
  setInterval(cache,4000);
  return mirror(sim,true);
}

// The server owns time, the history and each private world's command order.
// Fetch compressed checkpoints on join/change, only clock headers otherwise.
async function connected(shared,toast) {
  const sim=createPlanet(1);
  const state=sim.clock={mode:'online',shared,server:true};
  let version, target=0, busy=false, retry=false, started=false;
  const queue=[];
  let anchor=0, received=0;
  // Interpolate between confirmed ticks. Never predict past the server.
  sim.limitTick=()=>Math.min(target, anchor+(performance.now()-received)*sim.speed/250);
  async function poll() {
    if (busy || (started && document.hidden && !queue.length)) return;
    busy=true;
    const commands=queue.splice(0,32);
    try {
      if (target-sim.tick>Math.max(64,12*sim.speed) || sim.tick>target) version=undefined;
      const res = await fetch('/api/world',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({shared,version,commands,join:!started}),
        signal:AbortSignal.timeout(20000),keepalive:commands.length>0,
      });
      if (!res.ok) throw Error(String(res.status));
      target=Number(res.headers.get('X-World-Tick'));
      received=performance.now();
      anchor=Math.max(sim.tick,target-6*sim.speed);
      if (res.status===200) {
        sim.deserialize(await res.text(),'sync');
        anchor=target;
        for (const command of queue) applyPreview(command);
      }
      version=res.headers.get('X-World-Version');
      started=true;
      state.mode=res.headers.get('X-World-Behind')==='1'?'behind':'online';
      retry=false;
      sim.refresh();
    } catch (error) {
      if (!started) throw error;
      // A lost response could already have committed. Never replay a command
      // blindly. Refresh the authoritative state, including on a tab conflict.
      if (commands.length || queue.length) toast('life.unconfirmed');
      queue.length=0;
      version=undefined;
      target=sim.tick;
      retry=true;
      state.mode='disconnected';
      sim.refresh();
    } finally {
      busy=false;
      if (queue.length) schedule();
    }
  }
  function applyPreview({name,city,args}) {
    if (name==='setPaused' || name==='setSpeed') sim[name](...args);
    else sim.cities[city][name](...args);
  }
  let pending;
  function schedule() {
    clearTimeout(pending);
    pending=setTimeout(poll,150);
  }
  await poll();
  setInterval(poll,1500);
  document.addEventListener('visibilitychange',poll);
  window.addEventListener('pagehide',()=>{ if (queue.length) poll(); });
  return mirror(sim,shared,command=>{
    if (retry || state.mode!=='online' || queue.length>=32) {
      toast('life.unconfirmed');
      return false;
    }
    queue.push(command);
    schedule();
    return true;
  });
}

export async function startWorld(toast) {
  const view=new URLSearchParams(location.search).get('world');
  const shared=view==='shared';
  document.body.classList.toggle('observing',shared);
  if (document.documentElement.dataset.live && view!=='local') {
    try { return await connected(shared,toast); }
    catch {
      const dialog=el('dialog',{className:'life-replay'},[
        el('p',{text:t('life.failed')}),
        el('button',{className:'btn',text:t('life.retry'),onClick:()=>location.reload()}),
        el('a',{className:'btn',href:'?world=local',text:t('life.local')}),
      ]);
      dialog.oncancel=e=>e.preventDefault();
      document.body.append(dialog);
      dialog.showModal();
      return new Promise(()=>{});
    }
  }
  if (shared) return observatory();
  const sim=createPlanet(crypto.getRandomValues(new Uint32Array(1))[0] || 1);
  await localClock(sim,toast);
  return sim;
}
