import { el, clear, createBarRow, createSparkline, createSegmentedBar, createKvItem } from './dom.js';
import { t, translateRichEntry } from '../i18n/index.js';
import { TECH_TREE, ERA_ORDER, computeAdoptionRate } from '../sim/techTree.js';
import { getTopMemes } from '../sim/culture.js';
import { exportTelemetryCsv } from '../sim/telemetry.js';

export function createChronicle({ sim, onClose, onToast }) {
  let activeTab = 'log'; // 'log' | 'archive' | 'tech' | 'lab'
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
    const tabs = ['log', 'archive', 'tech', 'lab'];
    for (const tab of tabs) {
      const label = tab === 'lab' ? t('lab.tab') : t(`chronicle.tabs.${tab}`);
      tabBar.appendChild(
        el('button', {
          id: `chronicle-tab-${tab}`,
          type: 'button',
          className: 'tab-btn',
          role: 'tab',
          'aria-selected': activeTab === tab ? 'true' : 'false',
          text: label,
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
      const citedBy = tr.citedByCount || 0;
      const citesLen = Array.isArray(tr.citations) ? tr.citations.length : 0;

      const badgeRow = el('div', { className: 'row-actions' });
      if (tr.kind === 'experiment') {
        badgeRow.appendChild(el('span', { className: 'tag ok', text: t('lab.statusConcluded') }));
      }
      if (citedBy > 0) {
        badgeRow.appendChild(el('span', { className: 'tag accent', text: t('lab.citedBy', { n: citedBy }) }));
      }
      if (citesLen > 0) {
        badgeRow.appendChild(el('span', { className: 'tag', text: t('lab.citesCount', { n: citesLen }) }));
      }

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
          badgeRow.childElementCount > 0 ? badgeRow : null,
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

  function renderLabTab() {
    const hist = sim.telemetry?.history || [];
    const latest = hist[hist.length - 1];

    // 1. Longitudinal SVG sparklines
    const sparkGrid = el('div', { className: 'sparkline-grid-wrap' }, [
      el('div', { className: 'sparkline-card' }, [
        el('div', { className: 'sparkline-head' }, [
          el('span', { text: t('lab.popChart') }),
          el('span', { className: 'tabular', text: String(latest ? latest.population : sim.getLivingCount()) }),
        ]),
        createSparkline(hist.map((h) => h.population), { tone: 'ok', title: t('lab.popChart'), minOverride: 0 }),
      ]),
      el('div', { className: 'sparkline-card' }, [
        el('div', { className: 'sparkline-head' }, [
          el('span', { text: t('lab.suspChart') }),
          el('span', { className: 'tabular', text: `${latest ? latest.meanSuspicion : 0}%` }),
        ]),
        createSparkline(hist.map((h) => h.meanSuspicion), { tone: 'warn', title: t('lab.suspChart'), minOverride: 0, maxOverride: 100 }),
      ]),
      el('div', { className: 'sparkline-card' }, [
        el('div', { className: 'sparkline-head' }, [
          el('span', { text: t('lab.entropyChart') }),
          el('span', { className: 'tabular', text: String(latest ? latest.culturalEntropy : 0) }),
        ]),
        createSparkline(hist.map((h) => h.culturalEntropy), { tone: 'accent', title: t('lab.entropyChart'), minOverride: 0, maxOverride: 1 }),
      ]),
      el('div', { className: 'sparkline-card' }, [
        el('div', { className: 'sparkline-head' }, [
          el('span', { text: t('lab.foodChart') }),
          el('span', { className: 'tabular', text: `${latest ? latest.foodSecurity : 100}%` }),
        ]),
        createSparkline(hist.map((h) => h.foodSecurity), { tone: 'ok', title: t('lab.foodChart'), minOverride: 0, maxOverride: 100 }),
      ]),
    ]);

    bodyEl.appendChild(
      el('div', { className: 'section-block' }, [
        el('div', { className: 'section-heading' }, [
          el('span', { text: t('lab.macroTitle') }),
          el('button', {
            id: 'btn-export-telemetry',
            type: 'button',
            className: 'btn btn-sm',
            text: t('lab.exportCsv'),
            onClick: () => {
              const csv = exportTelemetryCsv(sim);
              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = el('a', { href: url, download: `agora-telemetry-a${sim.world.year}.csv` });
              document.body.appendChild(a);
              a.click();
              a.remove();
              URL.revokeObjectURL(url);
              if (onToast) onToast('lab.csvOk');
            },
          }),
        ]),
        sparkGrid,
      ])
    );

    // 2. Faction Equilibrium segmented bar
    const f = latest?.factions || { none: 0, traditionalist: 0, empiricist: 0, simulationist: 0 };
    bodyEl.appendChild(
      el('div', { className: 'section-block' }, [
        el('div', { className: 'section-heading', text: t('lab.factionsTitle') }),
        createSegmentedBar([
          { label: t('factions.none'), value: f.none, tone: 'muted' },
          { label: t('factions.traditionalist'), value: f.traditionalist, tone: 'ok' },
          { label: t('factions.empiricist'), value: f.empiricist, tone: 'accent' },
          { label: t('factions.simulationist'), value: f.simulationist, tone: 'warn' },
        ]),
        el('div', { className: 'kv-grid' }, [
          createKvItem(t('factions.traditionalist'), String(f.traditionalist)),
          createKvItem(t('factions.empiricist'), String(f.empiricist)),
          createKvItem(t('factions.simulationist'), String(f.simulationist)),
          createKvItem(t('factions.none'), String(f.none)),
        ]),
      ])
    );

    // 3. Civic Council
    const decree = sim.culture?.activeDecree;
    bodyEl.appendChild(
      el('div', { className: 'section-block' }, [
        el('div', { className: 'section-heading', text: t('lab.councilTitle') }),
        createKvItem(t('lab.speakerLabel'), sim.culture?.speakerName || t('common.none')),
        createKvItem(t('lab.decreeLabel'), decree ? t(`decrees.${decree.id}.name`) : t('lab.noDecree')),
        decree ? el('div', { className: 'muted', style: 'font-size:10px;', text: t(`decrees.${decree.id}.desc`) }) : null,
      ])
    );

    // 4. Formal Scientific Experiments
    const expBlock = el('div', { className: 'section-block' }, [
      el('div', { className: 'section-heading', text: t('lab.experimentsTitle') }),
    ]);
    const exps = sim.experiments || [];
    if (exps.length === 0) {
      expBlock.appendChild(el('div', { className: 'muted', style: 'font-size:10px;', text: t('lab.noExperiments') }));
    } else {
      for (const exp of exps) {
        const isDone = exp.status === 'concluded';
        const pct = Math.min(100, Math.round((exp.samples / exp.targetSamples) * 100));
        expBlock.appendChild(
          el('div', { className: 'experiment-card' }, [
            el('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:4px;' }, [
              el('span', { style: 'font-weight:600;font-size:10.5px;', text: t(`experiments.${exp.id}.name`) }),
              el('span', { className: isDone ? 'tag ok' : 'tag accent', text: isDone ? t('lab.statusConcluded') : t('lab.statusActive') }),
            ]),
            el('div', { className: 'muted', style: 'font-size:9.5px;', text: t(`experiments.${exp.id}.desc`) }),
            createBarRow(`${exp.samples}/${exp.targetSamples}`, pct, 100, isDone ? 'ok' : 'accent'),
            isDone ? el('div', { className: 'mono', style: 'font-size:9.5px;color:var(--ok);', text: `${exp.measuredConstant} · ${t('lab.confidenceLabel', { pct: exp.confidence })}` }) : null,
          ])
        );
      }
    }
    bodyEl.appendChild(expBlock);

    // 5. Emergent Cultural Lexicon
    const memeBlock = el('div', { className: 'section-block' }, [
      el('div', { className: 'section-heading', text: t('lab.memesTitle') }),
    ]);
    const memes = getTopMemes(sim, 8);
    if (memes.length === 0) {
      memeBlock.appendChild(el('div', { className: 'muted', style: 'font-size:10px;', text: t('lab.noMemes') }));
    } else {
      for (const m of memes) {
        const mName = m.rawName || t(`memes.${m.templateKey}.name`);
        const mMeaning = m.rawMeaning || t(`memes.${m.templateKey}.meaning`);
        memeBlock.appendChild(
          el('div', { className: 'meme-item' }, [
            el('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:4px;' }, [
              el('span', { className: 'serif', style: 'font-weight:700;font-size:11px;', text: mName }),
              el('span', { className: 'tag accent tabular', text: `${m.adoptionPct}%` }),
            ]),
            el('div', { className: 'muted', style: 'font-size:9.5px;', text: mMeaning }),
            el('div', { className: 'mono muted', style: 'font-size:9px;', text: t('lab.memeOrigin', { author: m.originatorName, gen: m.generation, pct: m.adoptionPct }) }),
          ])
        );
      }
    }
    bodyEl.appendChild(memeBlock);
  }

  function render() {
    titleEl.textContent = t('chronicle.title');
    closeBtn.setAttribute('aria-label', t('common.close'));
    renderTabs();
    clear(bodyEl);
    if (activeTab === 'log') renderLogTab();
    else if (activeTab === 'archive') renderArchiveTab();
    else if (activeTab === 'lab') renderLabTab();
    else renderTechTab();
  }

  function setOpen(open) {
    root.classList.toggle('collapsed', !open);
    if (open) render();
  }

  return { root, render, setOpen };
}
