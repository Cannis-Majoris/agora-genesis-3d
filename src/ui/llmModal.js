import { el, clear } from './dom.js';
import { t } from '../i18n/index.js';

export function openLlmModal({ host, sim, onClose }) {
  const cfg = sim.llm.getConfig();
  let mode = cfg.mode;
  let provider = cfg.provider;
  let rateLimit = cfg.rateLimitPerMin;

  const baseUrlInput = el('input', {
    id: 'llm-base-url',
    type: 'url',
    className: 'text-input mono',
    value: cfg.baseUrl,
    placeholder: 'https://api.openai.com/v1',
  });
  const modelInput = el('input', {
    id: 'llm-model',
    type: 'text',
    className: 'text-input mono',
    value: cfg.model,
    placeholder: 'gpt-4o-mini',
  });
  const keyInput = el('input', {
    id: 'llm-api-key',
    type: 'password',
    className: 'text-input mono',
    value: cfg.apiKey,
    autocomplete: 'off',
    placeholder: 'sk-...',
  });
  const rateVal = el('span', { className: 'mono tabular', text: String(rateLimit) });
  const rateSlider = el('input', {
    id: 'llm-rate-slider',
    type: 'range',
    className: 'fader',
    min: '1',
    max: '12',
    step: '1',
    value: String(rateLimit),
    onInput: (e) => {
      rateLimit = Number(e.target.value);
      rateVal.textContent = String(rateLimit);
    },
  });

  const body = el('div', { className: 'modal-body scroller' });

  function renderBody() {
    clear(body);
    const stats = sim.llm.getStats();

    const modeLocalBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm',
      'aria-pressed': mode === 'local' ? 'true' : 'false',
      text: t('rail.llmBadgeLocal'),
      onClick: () => { mode = 'local'; renderBody(); },
    });
    const modeLlmBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm',
      'aria-pressed': mode === 'llm' ? 'true' : 'false',
      text: t('rail.llmBadgeActive'),
      onClick: () => { mode = 'llm'; renderBody(); },
    });

    body.appendChild(
      el('div', { className: 'section-block' }, [
        el('div', { className: 'section-heading', text: t('llm.modeLabel') }),
        el('div', { className: 'seg-group' }, [modeLocalBtn, modeLlmBtn]),
        el('div', { className: 'muted', style: 'font-size:10px;', text: mode === 'llm' ? t('llm.modeLlm') : t('llm.modeLocal') }),
      ])
    );

    if (mode === 'llm') {
      const provServerBtn = el('button', {
        type: 'button',
        className: 'btn btn-sm',
        'aria-pressed': provider === 'server' ? 'true' : 'false',
        text: 'Vercel Env',
        onClick: () => { provider = 'server'; renderBody(); },
      });
      const provByokBtn = el('button', {
        type: 'button',
        className: 'btn btn-sm',
        'aria-pressed': provider === 'byok' ? 'true' : 'false',
        text: 'BYOK',
        onClick: () => { provider = 'byok'; renderBody(); },
      });

      const providerBlock = el('div', { className: 'section-block' }, [
        el('div', { className: 'section-heading', text: t('llm.providerLabel') }),
        el('div', { className: 'seg-group' }, [provServerBtn, provByokBtn]),
        el('div', { className: 'muted', style: 'font-size:10px;', text: provider === 'byok' ? t('llm.providerByok') : t('llm.providerServer') }),
      ]);

      if (provider === 'byok') {
        providerBlock.appendChild(el('div', { className: 'field' }, [el('label', { for: 'llm-base-url', text: t('llm.baseUrl') }), baseUrlInput]));
        providerBlock.appendChild(el('div', { className: 'field' }, [el('label', { for: 'llm-model', text: t('llm.model') }), modelInput]));
        providerBlock.appendChild(el('div', { className: 'field' }, [el('label', { for: 'llm-api-key', text: t('llm.apiKey') }), keyInput]));
        providerBlock.appendChild(
          el('div', { className: 'row-actions' }, [
            el('button', {
              type: 'button',
              className: 'btn btn-sm btn-warn',
              text: t('llm.clearKey'),
              onClick: () => { keyInput.value = ''; },
            }),
          ])
        );
      }

      providerBlock.appendChild(
        el('div', { className: 'field' }, [
          el('div', { style: 'display:flex;justify-content:space-between;align-items:center;' }, [
            el('label', { for: 'llm-rate-slider', text: t('llm.rateLimit', { n: rateLimit }) }),
            rateVal,
          ]),
          rateSlider,
        ])
      );
      body.appendChild(providerBlock);
    }

    body.appendChild(
      el('div', { className: 'section-block' }, [
        el('div', { className: 'mono', style: 'font-size:10px;', text: t('llm.stats', stats) }),
        el('div', {
          className: 'muted',
          style: 'font-size:10px;',
          text: t('llm.lastReason', {
            reason: stats.lastStatus === 'ok'
              ? t('llm.statusOk')
              : stats.lastStatus === 'fallback'
                ? t('llm.statusFallback', { reason: stats.lastReason })
                : t('llm.statusIdle'),
          }),
        }),
        el('div', { className: 'muted', style: 'font-size:10px;', text: t('llm.warning') }),
      ])
    );
  }

  renderBody();

  const overlay = el('div', {
    className: 'modal-overlay',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': t('llm.title'),
    onClick: (e) => {
      if (e.target === overlay) close();
    },
  }, [
    el('div', { className: 'modal-panel' }, [
      el('div', { className: 'modal-header' }, [
        el('h2', { className: 'modal-title', text: t('llm.title') }),
        el('button', {
          type: 'button',
          className: 'btn btn-sm',
          text: t('common.close'),
          onClick: close,
        }),
      ]),
      body,
      el('div', { className: 'modal-footer' }, [
        el('button', { type: 'button', className: 'btn btn-sm', text: t('common.cancel'), onClick: close }),
        el('button', {
          id: 'btn-llm-save',
          type: 'button',
          className: 'btn btn-sm btn-accent',
          text: t('llm.saveBtn'),
          onClick: () => {
            sim.llm.setConfig({
              mode,
              provider,
              baseUrl: baseUrlInput.value,
              model: modelInput.value,
              apiKey: keyInput.value,
              rateLimitPerMin: rateLimit,
            });
            close();
          },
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
