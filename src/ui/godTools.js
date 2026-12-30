import { el, clear, svgIcon } from './dom.js';
import { t } from '../i18n/index.js';

export function createGodTools({ sim, getSelectedCitizenId, getLensMode, onSelectLens, onOpenPrompt, onToast }) {
  let activePopover = null;
  let shifted = false;

  const popoverHost = el('div');
  const labelEl = el('span', { className: 'god-label' });

  const stockWood = el('span', { className: 'stock-chip' });
  const stockFood = el('span', { className: 'stock-chip' });
  const stockStone = el('span', { className: 'stock-chip' });
  const stockOre = el('span', { className: 'stock-chip' });
  const stockBar = el('div', { className: 'stock-strip' }, [stockWood, stockFood, stockStone, stockOre]);

  const spawnText = el('span');
  const spawnBtn = el('button', {
    id: 'btn-god-spawn',
    type: 'button',
    className: 'btn btn-sm',
    onClick: () => toggle('spawn'),
  }, [svgIcon('resource'), spawnText]);

  const weatherText = el('span');
  const weatherBtn = el('button', {
    id: 'btn-god-weather',
    type: 'button',
    className: 'btn btn-sm',
    onClick: () => toggle('weather'),
  }, [svgIcon('weather'), weatherText]);

  const monolithText = el('span');
  const monolithBtn = el('button', {
    id: 'btn-god-monolith',
    type: 'button',
    className: 'btn btn-sm btn-accent',
    onClick: () => toggle('monolith'),
  }, [svgIcon('monolith'), monolithText]);

  const whisperText = el('span');
  const whisperBtn = el('button', {
    id: 'btn-god-whisper',
    type: 'button',
    className: 'btn btn-sm btn-warn',
    onClick: () => toggle('whisper'),
  }, [svgIcon('whisper'), whisperText]);

  const lensText = el('span');
  const lensBtn = el('button', {
    id: 'btn-god-lens',
    type: 'button',
    className: 'btn btn-sm',
    onClick: () => toggle('lens'),
  }, [svgIcon('lens'), lensText]);

  const promptText = el('span');
  const promptBtn = el('button', {
    id: 'btn-god-prompt',
    type: 'button',
    className: 'btn btn-sm btn-ok',
    onClick: () => onOpenPrompt?.(),
  }, [promptText]);

  const popCapLabel = el('label', { className: 'god-label', for: 'pop-cap-slider' });
  const popCapValue = el('span', { className: 'mono tabular', text: String(sim.popCap) });
  const popCapSlider = el('input', {
    id: 'pop-cap-slider',
    type: 'range',
    className: 'fader',
    min: '24',
    max: '128',
    step: '2',
    value: String(sim.popCap),
    onInput: (e) => {
      const val = Number(e.target.value);
      sim.setPopCap(val);
      popCapValue.textContent = String(val);
      e.target.setAttribute('aria-valuetext', `${val}`);
    },
  });

  const root = el('aside', { className: 'god-bar' }, [
    popoverHost,
    stockBar,
    el('div', { className: 'god-row' }, [
      labelEl,
      promptBtn,
      spawnBtn,
      weatherBtn,
      monolithBtn,
      whisperBtn,
      lensBtn,
      el('div', { className: 'pop-cap-box' }, [popCapLabel, popCapSlider, popCapValue]),
    ]),
  ]);

  function toggle(name) {
    activePopover = activePopover === name ? null : name;
    render();
  }

  function renderPopover() {
    clear(popoverHost);
    if (!activePopover) return;

    const closeBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm',
      text: 'X',
      'aria-label': t('common.close'),
      onClick: () => { activePopover = null; render(); },
    });

    if (activePopover === 'spawn') {
      const types = ['wood', 'food', 'stone', 'ore'];
      const buttons = types.map((resType) =>
        el('button', {
          id: `btn-spawn-${resType}`,
          type: 'button',
          className: 'btn btn-sm',
          text: t(`resources.${resType}`),
          onClick: () => {
            const node = sim.spawnResource(resType);
            onToast('toasts.spawned', { typeKey: resType, x: node.x, z: node.z });
            activePopover = null;
            render();
          },
        })
      );
      popoverHost.appendChild(
        el('div', { className: 'god-popover' }, [
          el('div', { className: 'section-heading' }, [
            el('span', { text: t('god.spawnTitle') }),
            closeBtn,
          ]),
          el('div', { className: 'row-actions' }, buttons),
        ])
      );
    } else if (activePopover === 'weather') {
      const states = ['clear', 'rain', 'storm'];
      const buttons = states.map((w) =>
        el('button', {
          id: `btn-weather-${w}`,
          type: 'button',
          className: 'btn btn-sm',
          'aria-pressed': sim.world.weather === w ? 'true' : 'false',
          text: t(`weather.${w}`),
          onClick: () => {
            sim.triggerWeather(w);
            onToast('toasts.weatherChanged', { weatherKey: w });
            activePopover = null;
            render();
          },
        })
      );
      popoverHost.appendChild(
        el('div', { className: 'god-popover' }, [
          el('div', { className: 'section-heading' }, [
            el('span', { text: t('god.weatherTitle') }),
            closeBtn,
          ]),
          el('div', { className: 'row-actions' }, buttons),
        ])
      );
    } else if (activePopover === 'monolith') {
      popoverHost.appendChild(
        el('div', { className: 'god-popover' }, [
          el('div', { className: 'section-heading' }, [
            el('span', { text: t('god.monolithTitle') }),
            closeBtn,
          ]),
          el('p', { className: 'muted', style: 'margin:0;font-size:10px;', text: t('god.monolithNote') }),
          el('div', { className: 'row-actions' }, [
            el('button', {
              id: 'btn-confirm-monolith',
              type: 'button',
              className: 'btn btn-sm btn-accent',
              text: t('god.monolithConfirm'),
              onClick: () => {
                const m = sim.dropMonolith();
                onToast('toasts.monolithDropped', { x: m.x, z: m.z });
                activePopover = null;
                render();
              },
            }),
          ]),
        ])
      );
    } else if (activePopover === 'whisper') {
      const selId = getSelectedCitizenId();
      const citizen = selId ? sim.citizens.find((c) => c.id === selId && c.alive) : null;
      const input = el('textarea', {
        id: 'god-whisper-input',
        className: 'textarea-input',
        maxlength: '500',
        placeholder: t('god.whisperPlaceholder'),
      });
      popoverHost.appendChild(
        el('div', { className: 'god-popover' }, [
          el('div', { className: 'section-heading' }, [
            el('span', { text: t('god.whisperTitle') }),
            closeBtn,
          ]),
          citizen
            ? el('div', { className: 'chat-form' }, [
                el('span', { className: 'mono', style: 'font-size:10px;', text: citizen.name }),
                input,
                el('button', {
                  id: 'btn-god-whisper-send',
                  type: 'button',
                  className: 'btn btn-sm btn-warn',
                  text: t('god.whisperSend'),
                  onClick: () => {
                    const txt = input.value.trim();
                    if (!txt) return;
                    sim.whisperToCitizen(citizen.id, txt);
                    onToast('toasts.whisperSent', { name: citizen.name });
                    input.value = '';
                    activePopover = null;
                    render();
                  },
                }),
              ])
            : el('p', { className: 'muted', style: 'margin:0;font-size:10px;', text: t('god.whisperNoCitizen') }),
        ])
      );
    } else if (activePopover === 'lens') {
      const currentLens = getLensMode?.() || 'world';
      const lenses = ['world', 'social', 'epistemic', 'ecology', 'wealth'];
      const lensButtons = lenses.map((mode) =>
        el('button', {
          id: `btn-lens-${mode}`,
          type: 'button',
          className: 'btn btn-sm',
          'aria-pressed': currentLens === mode ? 'true' : 'false',
          text: t(`lenses.${mode}`),
          onClick: () => {
            if (onSelectLens) onSelectLens(mode);
            onToast('lab.lensToast', { lens: t(`lenses.${mode}`) });
            render();
          },
        })
      );
      popoverHost.appendChild(
        el('div', { className: 'god-popover' }, [
          el('div', { className: 'section-heading' }, [
            el('span', { text: t('lenses.label') }),
            closeBtn,
          ]),
          el('div', { className: 'row-actions' }, lensButtons),
          el('div', { className: 'row-actions', style: 'padding-top:4px;border-top:1px solid var(--border);' }, [
            el('button', {
              id: 'btn-eco-bloom',
              type: 'button',
              className: 'btn btn-sm btn-ok',
              text: t('lenses.bloom'),
              onClick: () => {
                sim.triggerEcologicalPulse('bloom');
                onToast('lab.pulseToast', { kind: t('lenses.bloom') });
                activePopover = null;
                render();
              },
            }),
            el('button', {
              id: 'btn-eco-drought',
              type: 'button',
              className: 'btn btn-sm btn-warn',
              text: t('lenses.drought'),
              onClick: () => {
                sim.triggerEcologicalPulse('drought');
                onToast('lab.pulseToast', { kind: t('lenses.drought') });
                activePopover = null;
                render();
              },
            }),
          ]),
        ])
      );
    }
  }

  function updateStocks() {
    const sp = sim.world.stockpile;
    stockWood.textContent = `${t('resources.wood')} ${Math.floor(sp.wood || 0)}`;
    stockFood.textContent = `${t('resources.food')} ${Math.floor(sp.food || 0)}`;
    stockStone.textContent = `${t('resources.stone')} ${Math.floor(sp.stone || 0)}`;
    stockOre.textContent = `${t('resources.ore')} ${Math.floor(sp.ore || 0)}`;

  }

  function render() {
    updateStocks();
    labelEl.textContent = t('god.label');
    promptText.textContent = t('god.promptBtn');
    spawnText.textContent = t('god.spawn');
    spawnBtn.setAttribute('aria-pressed', activePopover === 'spawn' ? 'true' : 'false');
    weatherText.textContent = t('god.weather');
    weatherBtn.setAttribute('aria-pressed', activePopover === 'weather' ? 'true' : 'false');
    monolithText.textContent = t('god.monolith');
    monolithBtn.setAttribute('aria-pressed', activePopover === 'monolith' ? 'true' : 'false');
    whisperText.textContent = t('god.whisper');
    whisperBtn.setAttribute('aria-pressed', activePopover === 'whisper' ? 'true' : 'false');
    lensText.textContent = t('lenses.label');
    lensBtn.setAttribute('aria-pressed', activePopover === 'lens' || (getLensMode?.() && getLensMode() !== 'world') ? 'true' : 'false');
    popCapLabel.textContent = t('god.popCap');
    popCapSlider.value = String(sim.popCap);
    popCapValue.textContent = String(sim.popCap);
    root.classList.toggle('shifted', shifted);
    renderPopover();
  }

  function setShifted(isLeftOpen) {
    shifted = Boolean(isLeftOpen);
    root.classList.toggle('shifted', shifted);
  }

  render();
  return { root, render, updateStocks, setShifted };
}
