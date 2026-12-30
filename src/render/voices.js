import { getLang, translateRichEntry } from '../i18n/index.js';

const lines = {
  'sim.reflectionGrounded': 'atlas.thinkGrounded', 'sim.reflectionCurious': 'atlas.thinkCurious',
  'sim.reflectionAwakening': 'atlas.thinkAwake',
  'sim.convTeach': 'atlas.teach', 'sim.convDebate': 'atlas.line',
  'sim.convMeme': 'atlas.meme', 'sim.customPeerDebate': 'atlas.custom',
  'sim.inquiryRaised': 'atlas.raise', 'sim.inquirySolved': 'atlas.answer',
  'sim.inquiryRefuted': 'atlas.refute', 'sim.customSolved': 'atlas.answer',
  'sim.discovery': 'atlas.discover',
};

export function spokenText(item) {
  const alt = { 'sim.convTeach':'atlas.teachAlt', 'atlas.learned':'atlas.learnAlt', 'sim.inquiryRaised':'atlas.raiseAlt' };
  const key = (item.id % 2 && alt[item.key]) || lines[item.key] || item.key;
  const text = translateRichEntry({ ...item, key });
  return getLang() === 'fr' && !item.rawText ? text.replace(/(\d)\.(\d) %/g, '$1,$2 %') : text;
}

function identity(id) {
  let n = 0;
  for (const c of String(id)) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n;
}

export function createVoices(report, host = window) {
  const synth = host.speechSynthesis;
  const settings = { local: true, rate: 1, volume: 0.9, voice: '', channel: 'both', focus: '' };
  let enabled = false, current = null, timer = null, last = '', direct = false;
  const pending = [];
  const voices = () => {
    try {
      return (synth?.getVoices?.() || [])
        .filter(v => v.lang?.slice(0,2).toLowerCase() === getLang() && (!settings.local || v.localService))
        .sort((a,b) => rank(b) - rank(a) || a.name.localeCompare(b.name));
    } catch { return []; }
  };
  const rank = v => (/natural|neural|premium|enhanced|multilingual/i.test(v.name) ? 4 : 0)
    + (v.default ? 1 : 0) + (v.lang === (getLang() === 'fr' ? 'fr-FR' : 'en-US') ? 2 : 0);

  function stop() {
    pending.length = 0;
    clearTimeout(timer);
    timer = null;
    const speaking = current;
    current = null;
    last = '';
    if (speaking) {
      try { synth?.cancel?.(); } catch { /* ignore speech cancel errors */ }
    }
    report(null);
  }
  function next() {
    timer = null;
    if (current) return;
    while (pending.length && pending[0].until < Date.now()) pending.shift();
    const entry = pending.shift();
    if (!entry) return;
    const { item, text } = entry;
    const pool = voices();
    if (!synth || !host.SpeechSynthesisUtterance || !pool.length) {
      // Some browsers publish the voice list asynchronously after the first gesture.
      if (Date.now() - entry.created < 2200 && synth && host.SpeechSynthesisUtterance) {
        pending.unshift(entry);
        timer = setTimeout(next, 180);
      } else {
        pending.length = 0;
        report(null, 'silent');
      }
      return;
    }
    const n = identity(item.citizenId);
    const thought = item.kind === 'thought';
    const u = new host.SpeechSynthesisUtterance(text);
    u.voice = pool.find(v => v.voiceURI === settings.voice) || pool[n % Math.min(pool.length, 5)];
    u.lang = u.voice.lang;
    u.rate = settings.rate * (thought ? 0.91 : 0.99) * (0.97 + (n % 7) / 100);
    u.volume = settings.volume * (thought ? 0.85 : 1);
    u.pitch = 0.96 + (n % 9) / 100;
    current = u;
    direct = Boolean(item.direct);
    last = text;
    const finish = error => {
      if (current !== u) return;
      clearTimeout(timer);
      current = null;
      report(null, error ? 'error' : null);
      timer = setTimeout(next, thought ? 320 : 155);
    };
    u.onstart = () => { if (current === u) report(item); };
    u.onend = () => finish(false);
    u.onerror = () => finish(true);
    timer = setTimeout(() => {
      if (current !== u) return;
      finish(true);
      try { synth?.cancel?.(); } catch { /* ignore speech cancel errors */ }
    }, 7500 + text.length * 155 / u.rate);
    try { synth.speak(u); } catch { finish(true); }
  }
  function matches(item) {
    return (!settings.focus || item.citizenId === settings.focus) &&
      (settings.channel === 'both' || settings.channel === (item.kind === 'thought' ? 'thought' : 'dialogue'));
  }
  function enqueue(item, replay = false) {
    if (!replay && (!enabled || !matches(item) || host.document?.hidden)) return;
    const text = spokenText(item).replace(/\s+/g,' ').trim().slice(0, 420);
    if (!text) return;
    if (replay || (item.direct && (!current || !direct))) stop();
    else if (item.direct) pending.length = 0;
    if (text === last || pending.some(e => e.text === text)) return;
    // Keep multi-speaker exchanges together. At high speed skip stale radio traffic.
    const created = Date.now();
    const entry = { item, text, created, until: created + 12500 };
    if (pending.length >= 4) {
      let i = pending.findIndex(e => !e.item.direct && e.item.kind === 'thought');
      if (i < 0 && item.kind === 'thought') return;
      if (i < 0) i = pending.findIndex(e => !e.item.direct);
      if (i < 0) return;
      pending.splice(i, 1);
    }
    pending.push(entry);
    if (!current && !timer) next();
  }
  return {
    settings, voices, matches, enqueue, stop,
    get enabled() { return enabled; },
    setEnabled(value) { enabled = value; stop(); },
  };
}
