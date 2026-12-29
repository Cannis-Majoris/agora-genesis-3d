import { el, clear } from './dom.js';
import { t, tRaw } from '../i18n/index.js';
import { PROMPT_CHANNELS, INQUIRY_DOMAINS } from '../sim/inquiry.js';

export function openPromptModal({ host, sim, onToast, onSubmitted, onClose }) {
  let selectedDomain = 'auto';
  let selectedChannel = 'press_headline';

  const titleInput = el('input', {
    id: 'custom-prompt-title',
    type: 'text',
    className: 'input-field',
    maxlength: '78',
    placeholder: t('promptModal.titlePlaceholder'),
  });

  const promptInput = el('textarea', {
    id: 'custom-prompt-input',
    className: 'textarea-field',
    rows: '4',
    maxlength: '360',
    placeholder: t('promptModal.placeholder'),
  });

  const domainRow = el('div', { className: 'filter-row' });
  const channelRow = el('div', { className: 'filter-row' });
  const inspoRow = el('div', { className: 'inspo-grid' });

  function renderSelectors() {
    clear(domainRow);
    for (const d of ['auto', ...INQUIRY_DOMAINS]) {
      domainRow.appendChild(
        el('button', {
          id: `btn-prompt-domain-${d}`,
          type: 'button',
          className: 'btn btn-sm',
          'aria-pressed': selectedDomain === d ? 'true' : 'false',
          text: d === 'auto' ? t('promptModal.autoDomain') : t(`inquiries.domains.${d}`),
          onClick: () => {
            selectedDomain = d;
            renderSelectors();
          },
        })
      );
    }

    clear(channelRow);
    for (const ch of PROMPT_CHANNELS) {
      channelRow.appendChild(
        el('button', {
          id: `btn-prompt-channel-${ch}`,
          type: 'button',
          className: 'btn btn-sm',
          'aria-pressed': selectedChannel === ch ? 'true' : 'false',
          text: t(`promptModal.channels.${ch}`),
          onClick: () => {
            selectedChannel = ch;
            renderSelectors();
          },
        })
      );
    }
  }

  const rawInspos = tRaw('promptModal.inspirations');
  if (Array.isArray(rawInspos)) {
    for (const sample of rawInspos) {
      inspoRow.appendChild(
        el('button', {
          type: 'button',
          className: 'preset-card',
          text: sample,
          onClick: () => {
            promptInput.value = sample;
            promptInput.focus();
          },
        })
      );
    }
  }

  renderSelectors();

  const veilPct = Math.round(sim.worldParams?.simulationVeil ?? 90);

  const onKey = (e) => {
    if (e.key === 'Escape') closeModal();
  };

  const closeModal = () => {
    document.removeEventListener('keydown', onKey);
    clear(host);
    if (typeof onClose === 'function') onClose();
  };

  const submitPrompt = () => {
    const text = promptInput.value.trim();
    if (!text) {
      promptInput.focus();
      return;
    }
    const created = sim.injectCustomPrompt({
      prompt: text,
      title: titleInput.value.trim(),
      domain: selectedDomain,
      channel: selectedChannel,
    });
    if (created) {
      onToast?.('promptModal.toastAdded', { topic: created.customTitle });
      onSubmitted?.(created);
      closeModal();
    }
  };

  const overlay = el('div', {
    id: 'prompt-modal',
    className: 'modal-overlay',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': t('promptModal.title'),
    onClick: (e) => {
      if (e.target === overlay) closeModal();
    },
  }, [
    el('div', { className: 'modal-panel modal-panel-wide' }, [
      el('div', { className: 'modal-header' }, [
        el('h2', { className: 'modal-title', text: t('promptModal.title') }),
        el('button', {
          id: 'btn-prompt-close',
          type: 'button',
          className: 'btn btn-sm',
          text: t('common.close'),
          'aria-label': t('common.close'),
          onClick: closeModal,
        }),
      ]),
      el('div', { className: 'modal-body scroller' }, [
        el('div', { className: 'muted', style: 'font-size:11px;', text: t('promptModal.subtitle') }),
        el('div', { className: 'params-notice' }, [
          el('span', { className: 'tag ok', text: `${veilPct}%` }),
          el('span', { text: t('promptModal.veilNotice', { pct: veilPct }) }),
        ]),
        el('div', { className: 'section-block' }, [
          el('label', { for: 'custom-prompt-title', className: 'kv-key', text: t('promptModal.titleLabel') }),
          titleInput,
          el('label', { for: 'custom-prompt-input', className: 'kv-key', text: t('promptModal.promptLabel') }),
          promptInput,
        ]),
        el('div', { className: 'section-block' }, [
          el('div', { className: 'kv-key', text: t('promptModal.channelLabel') }),
          channelRow,
        ]),
        el('div', { className: 'section-block' }, [
          el('div', { className: 'kv-key', text: t('promptModal.domainLabel') }),
          domainRow,
        ]),
        el('div', { className: 'section-block' }, [
          el('div', { className: 'kv-key', text: t('promptModal.inspoLabel') }),
          inspoRow,
        ]),
      ]),
      el('div', { className: 'modal-footer' }, [
        el('button', {
          type: 'button',
          className: 'btn btn-sm',
          text: t('common.close'),
          onClick: closeModal,
        }),
        el('button', {
          id: 'btn-submit-prompt',
          type: 'button',
          className: 'btn btn-sm btn-accent',
          text: t('promptModal.submitBtn'),
          onClick: submitPrompt,
        }),
      ]),
    ]),
  ]);

  document.addEventListener('keydown', onKey);
  clear(host);
  host.appendChild(overlay);
  promptInput.focus();
}
