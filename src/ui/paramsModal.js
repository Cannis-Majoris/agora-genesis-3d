import { el, clear } from './dom.js';
import { t } from '../i18n/index.js';
import {
  PARAM_CATEGORIES,
  PARAM_DEFS,
  PARAM_MAP,
  WORLD_PRESETS,
  MACRO_SHOCKS,
} from '../sim/worldParams.js';

function formatParamValue(def, value) {
  const num = Number(value);
  const formatted = def.step < 1 ? num.toFixed(String(def.step).split('.')[1]?.length ?? 0) : String(Math.round(num));
  return `${formatted}${def.unit === 'pts' ? ' pts' : def.unit}`;
}

export function openParamsModal({ host, sim, onToast, onClose }) {
  let activeTab = 'economy'; // 'economy' | 'climate' | 'society' | 'cognition' | 'scenarios'

  const tabBar = el('div', { className: 'tab-bar', role: 'tablist' });
  const kpiStrip = el('div', { className: 'params-kpi-strip' });
  const body = el('div', { className: 'modal-body scroller' });

  function renderKpis() {
    clear(kpiStrip);
    const soc = sim.society || {};
    const items = [
      [t('lab.gdp'), `${Math.round(soc.gdp ?? 100)}`],
      [t('lab.gini'), (soc.gini ?? 0.34).toFixed(2)],
      [t('lab.inflation'), `${(soc.inflation ?? 2.8).toFixed(1)}%`],
      [t('lab.co2'), `${Math.round(soc.co2Ppm ?? 425)}`],
      [t('lab.polarization'), `${Math.round(soc.polarization ?? 34)}%`],
      [t('lab.iq'), String(Math.round(soc.meanIq ?? 142))],
      [t('lab.unrest'), `${Math.round(soc.unrest ?? 12)}%`],
      [t('params.items.simulationVeil.name').slice(0, 8), `${Math.round(sim.worldParams?.simulationVeil ?? 90)}%`],
    ];
    for (const [label, val] of items) {
      kpiStrip.appendChild(
        el('div', { className: 'params-kpi-cell' }, [
          el('span', { className: 'kv-key', text: label }),
          el('span', { className: 'mono tabular', style: 'font-size:11px;font-weight:600;', text: val }),
        ])
      );
    }
  }

  function renderTabs() {
    clear(tabBar);
    const tabs = [...PARAM_CATEGORIES, 'scenarios'];
    for (const tab of tabs) {
      tabBar.appendChild(
        el('button', {
          id: `params-tab-${tab}`,
          type: 'button',
          className: 'tab-btn',
          role: 'tab',
          'aria-selected': activeTab === tab ? 'true' : 'false',
          text: t(`params.tabs.${tab}`),
          onClick: () => {
            activeTab = tab;
            renderTabs();
            renderBody();
          },
        })
      );
    }
  }

  function renderBody() {
    clear(body);
    renderKpis();

    body.appendChild(
      el('div', { className: 'params-notice' }, [
        el('span', { className: 'tag accent', text: t('params.hiddenTag') }),
        el('span', { text: t('params.hiddenNotice') }),
      ])
    );

    if (activeTab === 'scenarios') {
      const presetGrid = el('div', { className: 'preset-grid' });
      for (const preset of WORLD_PRESETS) {
        presetGrid.appendChild(
          el('button', {
            id: `btn-preset-${preset.id}`,
            type: 'button',
            className: 'preset-card',
            onClick: () => {
              sim.applyPreset(preset.id);
              if (onToast) onToast('params.presetApplied', { name: t(`params.presets.${preset.id}.name`) });
              renderBody();
            },
          }, [
            el('div', { className: 'preset-name', text: t(`params.presets.${preset.id}.name`) }),
            el('div', { className: 'muted', style: 'font-size:10px;text-align:left;', text: t(`params.presets.${preset.id}.desc`) }),
          ])
        );
      }

      const shockGrid = el('div', { className: 'preset-grid' });
      for (const shockId of MACRO_SHOCKS) {
        shockGrid.appendChild(
          el('button', {
            id: `btn-shock-${shockId}`,
            type: 'button',
            className: 'preset-card shock',
            onClick: () => {
              sim.triggerMacroShock(shockId);
              if (onToast) onToast('params.shockTriggered', { name: t(`params.shocks.${shockId}.name`) });
              renderBody();
            },
          }, [
            el('div', { className: 'preset-name warn-text', text: t(`params.shocks.${shockId}.name`) }),
            el('div', { className: 'muted', style: 'font-size:10px;text-align:left;', text: t(`params.shocks.${shockId}.desc`) }),
          ])
        );
      }

      body.appendChild(
        el('div', { className: 'section-block' }, [
          el('div', { className: 'section-heading', text: t('params.presetsTitle') }),
          presetGrid,
        ])
      );
      body.appendChild(
        el('div', { className: 'section-block' }, [
          el('div', { className: 'section-heading', text: t('params.shocksTitle') }),
          shockGrid,
        ])
      );
      return;
    }

    const defs = PARAM_DEFS.filter((d) => d.category === activeTab);
    const list = el('div', { className: 'params-list' });
    for (const def of defs) {
      const currentVal = sim.worldParams?.[def.key] ?? def.default;
      const valBadge = el('span', {
        id: `param-val-${def.key}`,
        className: 'mono tabular param-val',
        text: formatParamValue(def, currentVal),
      });
      const slider = el('input', {
        id: `param-slider-${def.key}`,
        type: 'range',
        className: 'fader',
        min: String(def.min),
        max: String(def.max),
        step: String(def.step),
        value: String(currentVal),
        'aria-label': t(`params.items.${def.key}.name`),
        onInput: (e) => {
          const v = Number(e.target.value);
          valBadge.textContent = formatParamValue(def, v);
          sim.setWorldParam(def.key, v);
          renderKpis();
        },
      });
      list.appendChild(
        el('div', { className: 'param-row' }, [
          el('div', { className: 'param-head' }, [
            el('label', { for: `param-slider-${def.key}`, className: 'param-name', text: t(`params.items.${def.key}.name`) }),
            valBadge,
          ]),
          el('div', { className: 'muted', style: 'font-size:10px;', text: t(`params.items.${def.key}.desc`) }),
          slider,
          el('div', { className: 'param-bounds mono muted' }, [
            el('span', { text: formatParamValue(def, def.min) }),
            el('span', { text: `${t('params.defaultLabel')}: ${formatParamValue(def, def.default)}` }),
            el('span', { text: formatParamValue(def, def.max) }),
          ]),
        ])
      );
    }
    body.appendChild(list);

    const recentShocks = (sim.hiddenShocks || []).slice(0, 4);
    if (recentShocks.length > 0) {
      const shockBox = el('div', { className: 'section-block' }, [
        el('div', { className: 'section-heading', text: t('params.recentShiftsTitle') }),
      ]);
      for (const sh of recentShocks) {
        const label = PARAM_MAP[sh.key]
          ? t(`params.items.${sh.key}.name`)
          : t(`params.shocks.${sh.key}.name`);
        shockBox.appendChild(
          el('div', { className: 'log-meta' }, [
            el('span', { text: `${label}: ${sh.prev} -> ${sh.next}` }),
            el('span', {
              className: sh.detectedBy?.length > 0 ? 'tag warn' : 'tag',
              text: sh.detectedBy?.length > 0
                ? t('params.detectedBadge', { n: sh.detectedBy.length })
                : t('params.unnoticedBadge'),
            }),
          ])
        );
      }
      body.appendChild(shockBox);
    }
  }

  renderTabs();
  renderBody();

  const overlay = el('div', {
    id: 'params-modal',
    className: 'modal-overlay',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': t('params.title'),
    onClick: (e) => {
      if (e.target === overlay) close();
    },
  }, [
    el('div', { className: 'modal-panel modal-panel-wide' }, [
      el('div', { className: 'modal-header' }, [
        el('h2', { className: 'modal-title', text: t('params.title') }),
        el('button', {
          id: 'btn-params-close',
          type: 'button',
          className: 'btn btn-sm',
          text: t('common.close'),
          onClick: close,
        }),
      ]),
      kpiStrip,
      tabBar,
      body,
      el('div', { className: 'modal-footer' }, [
        el('button', {
          id: 'btn-params-reset',
          type: 'button',
          className: 'btn btn-sm btn-warn',
          text: t('params.resetBtn'),
          onClick: () => {
            sim.applyPreset('contemporary_2026');
            for (const def of PARAM_DEFS) {
              if (def.category === 'atlas') sim.setWorldParam(def.key, def.default);
            }
            if (onToast) onToast('params.resetDone');
            renderBody();
          },
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-sm btn-accent',
          text: t('common.close'),
          onClick: close,
        }),
      ]),
    ]),
  ]);

  function onKey(e) {
    if (e.key === 'Escape') close();
  }
  function close() {
    document.removeEventListener('keydown', onKey);
    clear(host);
    if (onClose) onClose();
  }
  document.addEventListener('keydown', onKey);
  clear(host);
  host.appendChild(overlay);
}
