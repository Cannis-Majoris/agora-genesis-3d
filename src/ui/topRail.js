import { el, svgMark, svgIcon } from './dom.js';
import { t, getLang, setLang } from '../i18n/index.js';
import { SITES } from '../sim/planet.js';
import { TECH_TREE } from '../sim/techTree.js';

export function createTopRail({
  sim,
  atlasTab,
  getTheme,
  getAudioEnabled,
  onToggleTheme,
  onToggleAudio,
  onToggleChronicle,
  onToggleInspector,
  onOpenParams,
  onOpenResearch,
  onOpenPrompt,
  onOpenLlm,
  onOpenSave,
}) {
  const eraVal = el('span', { className: 'metric-value', text: 'I' });
  const clockVal = el('span', { className: 'metric-value', text: '2026 D1' });
  const popVal = el('span', { className: 'metric-value', text: '0' });
  const techVal = el('span', { className: 'metric-value', text: `0/${TECH_TREE.length}` });
  const weatherVal = el('span', { className: 'metric-value', text: '' });

  const eraLabel = el('span', { className: 'metric-label' });
  const popLabel = el('span', { className: 'metric-label' });
  const techLabel = el('span', { className: 'metric-label' });

  const chronicleText = el('span');
  const chronicleBtn = el('button', {
    id: 'btn-toggle-chronicle',
    type: 'button',
    className: 'btn btn-sm',
    onClick: onToggleChronicle,
  }, [svgIcon('chronicle'), chronicleText]);

  const inspectorText = el('span');
  const inspectorBtn = el('button', {
    id: 'btn-toggle-inspector',
    type: 'button',
    className: 'btn btn-sm',
    onClick: onToggleInspector,
  }, [svgIcon('inspector'), inspectorText]);

  const promptText = el('span');
  const promptBtn = el('button', {
    id: 'btn-open-prompt',
    type: 'button',
    className: 'btn btn-sm btn-ok',
    onClick: onOpenPrompt,
  }, [promptText]);

  const researchBtn = el('button', {
    id:'btn-research', type:'button', className:'btn btn-sm btn-accent',
    'aria-haspopup':'dialog', onClick:onOpenResearch,
  });

  const paramsText = el('span');
  const paramsBtn = el('button', {
    id: 'btn-world-params',
    type: 'button',
    className: 'btn btn-sm btn-accent',
    onClick: onOpenParams,
  }, [svgIcon('sliders'), paramsText]);

  const pauseText = el('span');
  const pauseBtn = el('button', {
    id: 'btn-pause',
    type: 'button',
    className: 'btn btn-sm',
    onClick: () => sim.setPaused(!sim.paused),
  }, [pauseText]);

  const speedBtns = [1, 2, 5, 10, 25].map((spd) =>
    el('button', {
      id: `btn-speed-${spd}`,
      type: 'button',
      className: 'btn btn-sm',
      text: `${spd}x`,
      onClick: () => sim.setSpeed(spd),
    })
  );

  const langBtn = el('button', {
    id: 'btn-lang-toggle',
    type: 'button',
    className: 'btn btn-sm lang-toggle',
    onClick: () => setLang(getLang() === 'fr' ? 'en' : 'fr'),
  });

  const themeBtn = el('button', {
    id: 'btn-theme-toggle',
    type: 'button',
    className: 'btn btn-sm',
    onClick: onToggleTheme,
  });

  const audioIconHost = el('span', { style: 'display:inline-flex;' }, [svgIcon('audioOff')]);
  const audioText = el('span');
  const audioBtn = el('button', {
    id: 'btn-audio-toggle',
    type: 'button',
    className: 'btn btn-sm',
    onClick: onToggleAudio,
  }, [audioIconHost, audioText]);

  const llmDot = el('span', { className: 'mode-dot', dataset: { state: 'local' } });
  const llmText = el('span');
  const llmBtn = el('button', {
    id: 'btn-llm-modal',
    type: 'button',
    className: 'btn btn-sm',
    onClick: onOpenLlm,
  }, [llmDot, llmText]);

  const saveText = el('span');
  const saveBtn = el('button', {
    id: 'btn-save-modal',
    type: 'button',
    className: 'btn btn-sm',
    onClick: onOpenSave,
  }, [svgIcon('save'), saveText]);

  const view = el('a',{id:'world-window',className:'btn btn-sm life-link',
    href:sim.clock.shared ? './' : '?world=shared',
    target:sim.clock.shared ? '_self' : '_blank',rel:'noopener noreferrer'});
  const life = el('span',{id:'world-status',className:'life-clock'});
  const location = el('span',{ className:'city-name' });
  const root = el('header', { className: 'top-rail', role: 'banner' }, [
    el('div', { className: 'rail-section' }, [
      el('div', { className: 'brand-mark' }, [
        svgMark(),
        el('h1', { className: 'brand-title', text: 'AGORA GENESIS' }),
      ]),
      langBtn,
      atlasTab, location, view,
      el('div', { className: 'seg-group', role: 'group' }, [pauseBtn, ...speedBtns]),
      el('div', { className: 'metric-chip' }, [eraLabel, eraVal]),
      el('div', { className: 'metric-chip' }, [clockVal]),
      el('div', { className: 'metric-chip' }, [popLabel, popVal]),
      el('div', { className: 'metric-chip' }, [techLabel, techVal]),
      el('div', { className: 'metric-chip' }, [weatherVal]),
    ]),
    el('div', { className: 'rail-section' }, [
      life, researchBtn,
      chronicleBtn,
      promptBtn,
      paramsBtn,
      audioBtn,
      themeBtn,
      sim.limitTick || import.meta.env.VITE_ALLOW_EXTERNAL_AI !== '1' ? null : llmBtn,
      saveBtn,
      inspectorBtn,
    ]),
  ]);

  let lastAudioState = false;

  function update(uiState = {}) {
    view.textContent=t(sim.clock.shared?'life.personal':'life.shared');
    life.textContent=t(sim.clock.shared?'life.watch':'life.state',{mode:t('life.'+sim.clock.mode)});
    if (sim.clock.shared) life.textContent+=' · '+sim.tick;
    if (sim.clock.mode==='replica') {
      life.textContent+='  /  '+Math.ceil((1-(sim.limitTick()%1))*30)+' s';
    }
    location.textContent = SITES[sim.index].name;
    eraLabel.textContent = t('rail.era');
    eraVal.textContent = t(`eras.${sim.era}.short`);
    const seasonLabel = t(`seasons.${sim.world.season || 'spring'}`);
    const temp = Math.round(sim.world.temperature ?? 16);
    clockVal.textContent = `${t('common.yearShort', { year: sim.world.year, day: sim.world.day })} · ${seasonLabel} ${temp}°C`;
    popLabel.textContent = t('rail.pop');
    popVal.textContent = `${sim.getLivingCount()}/${sim.popCap}`;
    techLabel.textContent = t('rail.tech');
    techVal.textContent = `${sim.getDiscoveryCount()}/${TECH_TREE.length}`;
    weatherVal.textContent = t(`weather.${sim.world.weather}`);

    chronicleText.textContent = t('rail.chronicleBtn');
    chronicleBtn.setAttribute('aria-pressed', uiState.leftOpen ? 'true' : 'false');
    inspectorText.textContent = t('rail.inspectorBtn');
    inspectorBtn.setAttribute('aria-pressed', uiState.rightOpen ? 'true' : 'false');
    promptText.textContent = t('rail.promptBtn');
    promptBtn.setAttribute('aria-label', t('rail.promptAria'));
    researchBtn.textContent = t('research.lab');
    paramsText.textContent = t('rail.paramsBtn');
    paramsBtn.setAttribute('aria-label', t('rail.paramsAria'));

    pauseText.textContent = sim.paused ? t('rail.play') : t('rail.pause');
    pauseBtn.setAttribute('aria-pressed', sim.paused ? 'true' : 'false');
    pauseBtn.setAttribute('aria-label', sim.paused ? t('rail.play') : t('rail.pause'));

    const allowed = [1, 2, 5, 10, 25];
    speedBtns.forEach((btn, idx) => {
      const active = !sim.paused && sim.speed === allowed[idx];
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.setAttribute('aria-label', `${t('rail.speedAria')} ${allowed[idx]}x`);
    });

    const audioOn = Boolean(getAudioEnabled?.());
    if (audioOn !== lastAudioState) {
      lastAudioState = audioOn;
      audioIconHost.replaceChildren(svgIcon(audioOn ? 'audioOn' : 'audioOff'));
    }
    audioText.textContent = audioOn ? t('rail.audioOn') : t('rail.audioOff');
    audioBtn.setAttribute('aria-pressed', audioOn ? 'true' : 'false');
    audioBtn.setAttribute('aria-label', t('rail.audioAria'));

    langBtn.textContent = getLang() === 'fr' ? 'FR | EN' : 'EN | FR';
    langBtn.setAttribute('aria-label', t('rail.langAria'));

    const theme = getTheme();
    themeBtn.textContent = theme === 'paper' ? t('rail.themePaper') : t('rail.themeDark');
    themeBtn.setAttribute('aria-label', t('rail.themeAria'));

    const llmStats = sim.llm.getStats();
    llmDot.dataset.state = llmStats.mode === 'llm'
      ? (llmStats.lastStatus === 'fallback' ? 'warn' : 'llm')
      : 'local';
    llmText.textContent = llmStats.mode === 'llm' ? t('rail.llmBadgeActive') : t('rail.llmBadgeLocal');
    llmBtn.setAttribute('aria-label', t('rail.llmAria'));

    saveText.textContent = t('rail.save');
    saveBtn.setAttribute('aria-label', t('rail.saveAria'));
  }

  return { root, update };
}
