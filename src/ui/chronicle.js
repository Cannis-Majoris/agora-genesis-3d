import { el, clear, createBarRow } from './dom.js';
import { t, translateRichEntry } from '../i18n/index.js';
import { TECH_TREE, ERA_ORDER, computeAdoptionRate } from '../sim/techTree.js';

export function createChronicle({ sim, onClose }) {
  let activeTab = 'log'; // 'log' | 'archive' | 'tech'
  let categoryFilter = 'all';

  const titleEl = el('h2', { className: 'drawer-title' });
  const closeBtn = el('button', {
    id: 'btn-close-chronicle',
    type: 'button',
    className: 'btn btn-sm',
    text: 'X',
    onClick: onClose,
  });
  const tabBar = el('div', { className: 'tab-bar', role: 'tablist' });
  const bodyEl = el('div', { className: 'drawer-body scroller' });

  const root = el('aside', {
    id: 'chronicle-drawer',
    className: 'drawer drawer-left collapsed',
    role: 'region',
  }, [
    el('div', { className: 'drawer-header' }, [titleEl, closeBtn]),
    tabBar,
    bodyEl,
  ]);

  function renderTabs() {
    clear(tabBar);
    const tabs = ['log', 'archive', 'tech'];
    for (const tab of tabs) {
      tabBar.appendChild(
        el('button', {
          id: `chronicle-tab-${tab}`,
          type: 'button',
          className: 'tab-btn',
          role: 'tab',
          'aria-selected': activeTab === tab ? 'true' : 'false',
          text: t(`chronicle.tabs.${tab}`),
          onClick: () => {
            activeTab = tab;
            render();
          },
        })
      );
    }
  }

  function renderLogTab() {
    const filters = ['all', 'birth', 'build', 'social', 'discovery', 'debate', 'anomaly'];
    const filterRow = el('div', { className: 'filter-row' }, filters.map((f) =>
      el('button', {
        type: 'button',
        className: 'btn btn-sm',
        'aria-pressed': categoryFilter === f ? 'true' : 'false',
        text: t(`chronicle.filters.${f}`),
        onClick: () => {
          categoryFilter = f;
          render();
        },
      })
    ));
    bodyEl.appendChild(filterRow);

    const items = categoryFilter === 'all'
      ? sim.chronicle
      : sim.chronicle.filter((item) => item.category === categoryFilter);

    for (const entry of items.slice(0, 80)) {
      const text = entry.rawText
        ? entry.rawText
        : entry.rawTitle
          ? t(entry.key, {
              ...entry.params,
              titleKey: undefined,
            })
          : translateRichEntry(entry);

      const tagClass = entry.category === 'anomaly'
        ? 'tag warn'
        : entry.category === 'discovery'
          ? 'tag ok'
          : entry.category === 'debate'
            ? 'tag accent'
            : 'tag';

      bodyEl.appendChild(
        el('div', { className: 'log-item' }, [
          el('div', { className: 'log-meta' }, [
            el('span', { className: tagClass, text: t(`chronicle.filters.${entry.category}`) }),
            el('span', { text: t('common.yearShort', { year: entry.year, day: entry.day }) }),
          ]),
          el('div', { className: 'log-text', text }),
        ])
      );
    }
  }

  function renderArchiveTab() {
    const libCount = sim.buildings.filter((b) => b.stage === 'complete' && b.type === 'library').length;
    bodyEl.appendChild(
      el('div', {
        className: 'mono muted',
        style: 'font-size:10px;',
        text: t('chronicle.archiveLockedNotice', { count: libCount, treatises: sim.archive.length }),
      })
    );

    if (sim.archive.length === 0) {
      bodyEl.appendChild(el('div', { className: 'empty-state', text: t('chronicle.archiveEmpty') }));
      return;
    }

    for (const tr of sim.archive) {
      const title = tr.rawTitle || translateRichEntry({ key: tr.titleKey, params: tr.params });
      const body = tr.rawBody || translateRichEntry({ key: tr.bodyKey, params: tr.params });
      bodyEl.appendChild(
        el('article', { className: 'treatise-card' }, [
          el('h3', { className: 'treatise-title', text: title }),
          el('div', {
            className: 'log-meta',
            text: t('chronicle.archiveAuthor', {
              author: tr.authorName,
              faction: t(`factions.${tr.faction}`),
              year: tr.year,
              day: tr.day,
            }),
          }),
          el('p', { className: 'treatise-body', text: body }),
        ])
      );
    }
  }

  function renderTechTab() {
    const completedTypes = new Set(
      sim.buildings.filter((b) => b.stage === 'complete').map((b) => b.type)
    );

    for (const era of ERA_ORDER) {
      const isCurrent = sim.era === era;
      bodyEl.appendChild(
        el('div', { className: isCurrent ? 'era-header current' : 'era-header' }, [
          el('span', { text: `${era}. ${t(`eras.${era}.name`)}` }),
          el('span', { className: 'tabular', text: isCurrent ? 'ACTIVE' : '' }),
        ])
      );

      const eraTechs = TECH_TREE.filter((item) => item.era === era);
      for (const tech of eraTechs) {
        const st = sim.techState[tech.id];
        const prereqsOk = tech.prerequisites.every((pid) => sim.techState[pid]?.discovered);
        const bOk = tech.requiredBuildings.every((bt) => completedTypes.has(bt));
        const adoption = st?.discovered ? computeAdoptionRate(sim, tech.id) : 0;

        const cls = st?.discovered
          ? 'tech-item discovered'
          : prereqsOk && bOk
            ? 'tech-item'
            : 'tech-item locked';

        const card = el('div', { className: cls }, [
          el('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:4px;' }, [
            el('span', { style: 'font-weight:600;font-size:11px;', text: t(`tech.${tech.id}.name`) }),
            el('span', {
              className: st?.discovered ? 'tag ok' : prereqsOk && bOk ? 'tag accent' : 'tag',
              text: st?.discovered ? `${adoption}%` : prereqsOk && bOk ? t('chronicle.techReady') : '—',
            }),
          ]),
          el('div', { className: 'muted', style: 'font-size:10px;', text: t(`tech.${tech.id}.desc`) }),
        ]);

        if (st?.discovered) {
          card.appendChild(
            el('div', {
              className: 'mono',
              style: 'font-size:9px;color:var(--ok);',
              text: t('chronicle.techDiscoveredBy', { inventor: st.inventorName, year: st.year }),
            })
          );
          card.appendChild(createBarRow(t('chronicle.techAdoption', { pct: adoption }).split(':')[0], adoption, 100, 'ok'));
        } else {
          const reqs = [];
          if (tech.requiredBuildings.length > 0) {
            reqs.push(t('chronicle.techPrereqBuildings', {
              buildings: tech.requiredBuildings.map((bt) => t(`buildings.${bt}`)).join(', '),
            }));
          }
          reqs.push(t('chronicle.techPrereqSkill', {
            skill: t(`skills.${tech.requiredSkill}`),
            level: tech.minSkill,
          }));
          card.appendChild(
            el('div', { className: 'mono muted', style: 'font-size:9px;', text: reqs.join(' · ') })
          );
        }

        bodyEl.appendChild(card);
      }
    }
  }

  function render() {
    titleEl.textContent = t('chronicle.title');
    closeBtn.setAttribute('aria-label', t('common.close'));
    renderTabs();
    clear(bodyEl);
    if (activeTab === 'log') renderLogTab();
    else if (activeTab === 'archive') renderArchiveTab();
    else renderTechTab();
  }

  function setOpen(open) {
    root.classList.toggle('collapsed', !open);
    if (open) render();
  }

  return { root, render, setOpen };
}
