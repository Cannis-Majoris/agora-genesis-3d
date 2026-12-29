import { el, clear } from './dom.js';
import { t, translateRichEntry, getLang } from '../i18n/index.js';

export function createSpeechFeed({ sim, getVoiceEnabled, onToggleVoice, onSpeakItem, onSelectCitizen }) {
  let collapsed = typeof window !== 'undefined' && window.innerWidth <= 768;
  let lastSeenId = 0;
  let lastListSig = '';

  const titleEl = el('span', { className: 'speech-feed-title' });
  const voiceBtn = el('button', {
    id: 'btn-voice-toggle',
    type: 'button',
    className: 'btn btn-sm',
    onClick: () => {
      onToggleVoice?.();
      render();
    },
  });
  const collapseBtn = el('button', {
    id: 'btn-speech-collapse',
    type: 'button',
    className: 'btn btn-sm',
    onClick: () => {
      collapsed = !collapsed;
      render();
    },
  });

  const listEl = el('div', { className: 'speech-feed-list' });
  const root = el('aside', {
    id: 'live-speech-panel',
    className: 'speech-feed-panel',
    role: 'region',
  }, [
    el('div', { className: 'speech-feed-head' }, [
      titleEl,
      el('div', { className: 'speech-feed-actions' }, [voiceBtn, collapseBtn]),
    ]),
    listEl,
  ]);

  function render() {
    titleEl.textContent = t('speechFeed.title');
    const voiceOn = Boolean(getVoiceEnabled?.());
    voiceBtn.textContent = voiceOn ? t('speechFeed.voiceOn') : t('speechFeed.voiceOff');
    voiceBtn.setAttribute('aria-pressed', voiceOn ? 'true' : 'false');
    voiceBtn.setAttribute('aria-label', t('speechFeed.voiceAria'));
    collapseBtn.textContent = collapsed ? '+' : '-';
    collapseBtn.setAttribute('aria-label', collapsed ? t('speechFeed.expand') : t('speechFeed.collapse'));

    root.classList.toggle('collapsed', collapsed);

    const log = Array.isArray(sim.liveSpeechLog) ? sim.liveSpeechLog : [];
    const newest = log[0];
    if (newest && newest.id > lastSeenId) {
      lastSeenId = newest.id;
      const text = newest.rawText || translateRichEntry({ key: newest.key, params: newest.params });
      if (voiceOn && text) {
        onSpeakItem?.(newest.citizenId, `${newest.givenName || newest.citizenName}: ${text}`, getLang());
      }
    }

    if (collapsed) {
      if (lastListSig !== 'collapsed') {
        lastListSig = 'collapsed';
        clear(listEl);
      }
      return;
    }

    const lang = getLang();
    const listSig = `${lang}:${log.slice(0, 5).map((it) => `${it.id}:${it.evolutionLevel}`).join(',')}`;
    if (listSig === lastListSig) return;
    lastListSig = listSig;

    clear(listEl);
    if (log.length === 0) {
      listEl.appendChild(el('div', { className: 'muted', style: 'font-size:10px;', text: t('speechFeed.empty') }));
      return;
    }

    for (const item of log.slice(0, 5)) {
      const text = item.rawText || translateRichEntry({ key: item.key, params: item.params });
      const kindCls = item.kind === 'anomaly' ? 'tag warn' : item.kind === 'discovery' ? 'tag ok' : 'tag accent';
      listEl.appendChild(
        el('div', { className: 'speech-feed-item' }, [
          el('div', { className: 'speech-feed-meta' }, [
            el('button', {
              type: 'button',
              className: 'speech-speaker-btn',
              text: item.givenName || item.citizenName,
              onClick: () => onSelectCitizen?.(item.citizenId),
            }),
            el('span', { className: kindCls, text: `T${item.evolutionLevel || 1}` }),
          ]),
          el('div', { className: 'speech-feed-text', text }),
        ])
      );
    }
  }

  return {
    root,
    render,
    setShiftedRight: (open) => root.classList.toggle('shifted-right', Boolean(open)),
  };
}
