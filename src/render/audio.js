// Pure Web Audio API generative soundscape (muted by default until user clicks toggle).

export function createSoundscape() {
  let ctx = null;
  let masterGain = null;
  let windGain = null;
  let windFilter = null;
  let rainGain = null;
  let enabled = false;

  function ensureInit() {
    if (ctx) return true;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.0;
      masterGain.connect(ctx.destination);

      // Build soft pink-ish noise buffer (3 seconds looping)
      const len = ctx.sampleRate * 3;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0; let b1 = 0; let b2 = 0;
      for (let i = 0; i < len; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.02) * 0.35;
      }

      // Wind bed
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = buf;
      windSrc.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 320;
      windGain = ctx.createGain();
      windGain.gain.value = 0.14;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(masterGain);
      windSrc.start();

      // Gentle rain / river shimmer
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = buf;
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1150;
      rainFilter.Q.value = 0.7;
      rainGain = ctx.createGain();
      rainGain.gain.value = 0.03;
      rainSrc.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(masterGain);
      rainSrc.start();

      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  function setEnabled(next) {
    enabled = Boolean(next);
    if (enabled) {
      if (!ensureInit()) {
        enabled = false;
        return false;
      }
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      masterGain.gain.setTargetAtTime(0.45, ctx.currentTime, 0.25);
    } else if (ctx && masterGain) {
      masterGain.gain.setTargetAtTime(0.0, ctx.currentTime, 0.18);
    }
    return enabled;
  }

  function update(world) {
    if (!enabled || !ctx || !windFilter || !windGain || !rainGain) return;
    const now = ctx.currentTime;
    const ws = Math.max(0.3, Math.min(2.6, world?.windSpeed || 0.7));
    const isStorm = world?.weather === 'storm';
    const isRain = world?.weather === 'rain';
    windFilter.frequency.setTargetAtTime(220 + ws * 180, now, 0.4);
    windGain.gain.setTargetAtTime(0.09 + ws * 0.05, now, 0.4);
    rainGain.gain.setTargetAtTime(isStorm ? 0.22 : isRain ? 0.13 : 0.025, now, 0.5);
  }

  function playDiscoveryChime(kind = 'discovery') {
    if (!enabled || !ctx || !masterGain) return;
    try {
      const now = ctx.currentTime;
      const notes = kind === 'era' ? [261.6, 329.6, 392.0, 523.2] : [329.6, 440.0];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = now + idx * 0.11;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(0.08, start + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(start);
        osc.stop(start + 0.95);
      });
    } catch {
      // Ignore audio scheduling errors
    }
  }

  return {
    isEnabled: () => enabled,
    setEnabled,
    update,
    playDiscoveryChime,
    dispose: () => {
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}
