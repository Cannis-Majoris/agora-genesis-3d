import { el, clear } from './dom.js';
import { t } from '../i18n/index.js';

export function openSaveModal({ host, sim, onToast, onAfterChange, onClose }) {
  async function restore(slot) {
    const res = await sim.loadFromLocalStorage(slot);
    if (res.ok) {
      onToast('save.loadedOk');
      onAfterChange?.();
      close();
    } else {
      onToast(res.reason === 'missing' ? 'save.loadMissing' : 'save.importError');
    }
  }
  const fileInput = el('input', {
    id: 'save-file-input',
    type: 'file',
    accept: 'application/json,.json',
    style: 'display:none',
    onChange: async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        sim.deserialize(text);
        onToast('save.importOk');
        if (onAfterChange) onAfterChange();
        close();
      } catch {
        onToast('save.importError');
      }
    },
  });

  const overlay = el('div', {
    className: 'modal-overlay',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': t('save.title'),
    onClick: (e) => {
      if (e.target === overlay) close();
    },
  }, [
    el('div', { className: 'modal-panel' }, [
      el('div', { className: 'modal-header' }, [
        el('h2', { className: 'modal-title', text: t('save.title') }),
        el('button', { type: 'button', className: 'btn btn-sm', text: t('common.close'), onClick: close }),
      ]),
      el('div', { className: 'modal-body' }, [
        el('p', { className: 'muted', style: 'margin:0;font-size:11px;', text: t(sim.clock.server ? 'life.hosted' : 'life.details') }),
        el('div', { className: 'section-block' }, [
          el('div', { className: 'row-actions' }, [
            el('button', {
              id: 'btn-save-local',
              type: 'button',
              className: 'btn btn-sm btn-accent',
              text: t('save.localSave'),
              onClick: async () => {
                const res = await sim.saveToLocalStorage();
                onToast(res.ok ? 'save.savedOk' : 'save.storageError');
              },
            }),
            el('button', {
              id: 'btn-load-local',
              type: 'button',
              className: 'btn btn-sm',
              text: t('save.localLoad'),
              onClick: () => restore('latest'),
            }),
            el('button', {
              id: 'btn-load-autosave',
              type: 'button',
              className: 'btn btn-sm',
              text: t('save.loadAuto'),
              onClick: () => restore('auto'),
            }),
          ]),
          el('div', { className: 'row-actions' }, [
            el('button', {
              id: 'btn-export-json',
              type: 'button',
              className: 'btn btn-sm',
              text: t('save.exportJson'),
              onClick: () => {
                const blob = new Blob([sim.serialize()], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = el('a', { href: url, download: `agora-genesis-y${sim.world.year}.json` });
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
                onToast('save.exportOk');
              },
            }),
            el('button', {
              id: 'btn-import-json',
              type: 'button',
              className: 'btn btn-sm',
              text: t('save.importJson'),
              onClick: () => fileInput.click(),
            }),
            fileInput,
          ]),
        ]),
        el('div', { className: 'section-block' }, [
          el('button', {
            id: 'btn-reset-world',
            type: 'button',
            className: 'btn btn-sm btn-warn',
            text: t('save.resetWorld'),
            onClick: () => {
              sim.reset(Date.now() % 10000000);
              onToast('save.resetOk');
              if (onAfterChange) onAfterChange();
              close();
            },
          }),
        ]),
      ]),
      el('div', { className: 'modal-footer' }, [
        el('button', { type: 'button', className: 'btn btn-sm', text: t('common.close'), onClick: close }),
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
  if (sim.clock.server) {
    for (const id of ['btn-load-local','btn-load-autosave','btn-import-json','btn-reset-world']) {
      overlay.querySelector('#'+id).remove();
    }
    overlay.querySelector('.modal-body').append(el('a',{className:'btn',href:'?world=local',text:t('life.local')}));
  }
  host.appendChild(overlay);
}
