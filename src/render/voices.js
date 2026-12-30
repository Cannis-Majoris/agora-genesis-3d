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

const NEURAL_RE = /natural|neural|wavenet|studio|chirp|journey|online.*natural|multilingual|premium|enhanced|siri|^google\b/i;
const NATURAL_NAME_RE = /\b(aria|jenny|guy|davis|andrew|emma|brian|ava|allison|samantha|daniel|karen|moira|denise|henri|vivienne|remy|eloise|thomas|amelie|audrey|aurelie|celine|lea|mathieu|nicolas)\b/i;
const ROBOTIC_RE = /espeak|compact|festival|mbrola|eloquence|albert|bad news|bahh|bells|boing|bubbles|cellos|fred|good news|jester|junior|kathy|organ|ralph|superstar|trinoids|whisper|wobble|zarvox|microsoft (david|zira|mark|hortense|paul|julie) desktop/i;

export function spokenText(item) {
  if (item?.bi && typeof item.bi === 'object') {
    return String(item.bi[getLang()] || item.bi.en || item.bi.fr || '');
  }
  const alt = { 'sim.convTeach':'atlas.teachAlt', 'atlas.learned':'atlas.learnAlt', 'sim.inquiryRaised':'atlas.raiseAlt' };
  const key = (item.id % 2 && alt[item.key]) || lines[item.key] || item.key;
  const text = translateRichEntry({ ...item, key });
  return getLang() === 'fr' && !item.rawText ? text.replace(/(\d)\.(\d) %/g, '$1,$2 %') : text;
}

export function humanizeSpeech(raw, lang = getLang()) {
  const isFr = lang === 'fr';
  let text = String(raw || '')
    .replace(/[«»"“”*_[\]]/g, '')
    .replace(/\s*[·|—–/]\s*/g, ', ')
    .replace(/\bCO(?:₂|2\b)/gi, isFr ? 'dioxyde de carbone' : 'carbon dioxide')
    .replace(/°\s*C\b/g, isFr ? ' degrés Celsius' : ' degrees Celsius')
    .replace(/±\s*/g, isFr ? 'plus ou moins ' : 'plus or minus ')
    .replace(/\bY(\d{4})\s+D(\d+)\b/g, isFr ? 'an $1, jour $2' : 'Year $1, day $2')
    .replace(/\s+,/g, ',')
    .replace(/,\s*,+/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length > 260) {
    const cut = text.slice(0, 260);
    const boundary = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '), cut.lastIndexOf(', '), cut.lastIndexOf(' '));
    text = (boundary > 100 ? cut.slice(0, boundary) : cut).trim();
  }
  if (text && !/[.!?…]$/.test(text)) {
    text += '.';
  }
  return text;
}

function identity(id) {
  let n = 0;
  for (const c of String(id)) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n;
}

export function createVoices(report, host = window) {
  const synth = host.speechSynthesis;
  const settings = { local: false, rate: 1, volume: 0.9, voice: '', channel: 'both', focus: '' };
  let enabled = false, current = null, timer = null, last = '', direct = false;
  const pending = [];

  const rank = v => {
    const name = String(v?.name || '');
    const locale = String(v?.lang || '').replace('_', '-');
    const lang = getLang();
    let score = 0;
    if (/natural|neural|wavenet|studio|chirp|journey/i.test(name)) score += 12;
    if (/online.*natural|multilingual/i.test(name)) score += 10;
    if (/premium|enhanced|siri/i.test(name)) score += 8;
    if (/^google\b/i.test(name)) score += 7;
    if (NATURAL_NAME_RE.test(name)) score += 5;
    if (locale === (lang === 'fr' ? 'fr-FR' : 'en-US') || (lang === 'en' && locale === 'en-GB')) score += 2;
    if (v?.default) score += 1;
    if (ROBOTIC_RE.test(name)) score -= 15;
    return score;
  };

  const voices = () => {
    try {
      const lang = getLang();
      return (synth?.getVoices?.() || [])
        .filter(v => v.lang?.slice(0,2).toLowerCase() === lang && (!settings.local || v.localService))
        .sort((a,b) => rank(b) - rank(a) || a.name.localeCompare(b.name));
    } catch { return []; }
  };

  function pickVoice(pool, n) {
    if (settings.voice) {
      const chosen = pool.find(v => v.voiceURI === settings.voice);
      if (chosen) return chosen;
    }
    const topScore = rank(pool[0]);
    const tier = pool.filter(v => rank(v) >= topScore - 3);
    const cast = tier.length ? tier : pool;
    return cast[n % Math.min(cast.length, 6)];
  }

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
    u.voice = pickVoice(pool, n);
    u.lang = u.voice.lang;
    const isNeural = NEURAL_RE.test(String(u.voice.name || ''));
    if (isNeural) {
      u.rate = settings.rate * (thought ? 0.93 : 1.0) * (0.97 + (n % 7) * 0.01);
      u.pitch = 0.97 + (n % 7) * 0.01;
    } else {
      u.rate = settings.rate * (thought ? 0.91 : 0.98) * (0.96 + (n % 7) * 0.01);
      u.pitch = 0.93 + (n % 14) * 0.01;
    }
    u.volume = settings.volume * (thought ? 0.85 : 1);
    current = u;
    direct = Boolean(item.direct);
    last = text;
    const finish = error => {
      if (current !== u) return;
      clearTimeout(timer);
      current = null;
      report(null, error ? 'error' : null);
      timer = setTimeout(next, thought ? 480 : 320);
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
    const text = humanizeSpeech(spokenText(item));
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
