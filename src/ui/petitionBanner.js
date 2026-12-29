import { el, clear } from './dom.js';
import { t, getLang } from '../i18n/index.js';

function formatTargetParam(key) {
  if (!key) return '';
  const paramKey = `params.items.${key}.name`;
  const paramVal = t(paramKey);
  if (paramVal && paramVal !== paramKey) return paramVal;
  const shockKey = `params.shocks.${key}.name`;
  const shockVal = t(shockKey);
  if (shockVal && shockVal !== shockKey) return shockVal;
  return key.replaceAll('_', ' ');
}

export function createPetitionBanner({ sim, onRespond }) {
  let lastSignature = '';
  const root = el('div', {
    id: 'petition-banner',
    className: 'petition-banner hidden',
    role: 'alert',
  });

  function render() {
    const open = (sim.society?.petitions || []).find((p) => p.status === 'open');
    if (!open) {
      if (lastSignature !== 'none') {
        lastSignature = 'none';
        clear(root);
        root.classList.add('hidden');
      }
      return;
    }

    const sig = `${getLang()}:${open.id}:${open.kind}:${open.targetParam}:${open.consensusPct}:${open.supporters}`;
    if (sig === lastSignature) return;
    lastSignature = sig;

    clear(root);
    root.classList.remove('hidden');

    const paramLabel = formatTargetParam(open.targetParam);
    root.appendChild(
      el('div', { className: 'petition-info' }, [
        el('div', { className: 'petition-head' }, [
          el('span', { className: 'tag warn', text: t('petitions.badge') }),
          el('span', { className: 'petition-title', text: t(`petitions.kinds.${open.kind}.title`) }),
          el('span', { className: 'mono muted tabular', style: 'font-size:9px;', text: `${open.consensusPct}% (${open.supporters})` }),
        ]),
        el('div', {
          className: 'petition-desc',
          text: t(`petitions.kinds.${open.kind}.desc`, { param: paramLabel }),
        }),
      ])
    );

    root.appendChild(
      el('div', { className: 'petition-actions' }, [
        el('button', {
          id: 'btn-petition-accept',
          type: 'button',
          className: 'btn btn-sm btn-accent',
          text: t('petitions.accept'),
          onClick: () => {
            onRespond?.(open.id, 'accept');
            render();
          },
        }),
        el('button', {
          id: 'btn-petition-ignore',
          type: 'button',
          className: 'btn btn-sm',
          text: t('petitions.ignore'),
          onClick: () => {
            onRespond?.(open.id, 'ignore');
            render();
          },
        }),
      ])
    );
  }

  return { root, render };
}
