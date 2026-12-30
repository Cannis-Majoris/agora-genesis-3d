import { el, clear, createBarRow, createSparkline, createSegmentedBar, createKvItem } from './dom.js';
import { t, translateRichEntry } from '../i18n/index.js';
import { TECH_TREE, ERA_ORDER, computeAdoptionRate } from '../sim/techTree.js';
import { getTopMemes } from '../sim/culture.js';
import { exportTelemetryCsv } from '../sim/telemetry.js';

export function createChronicle({ sim, onClose, onToast }) {
  let activeTab = 'log'; // 'log' | 'archive' | 'tech' | 'lab' | 'inquiries'
  let categoryFilter = 'all';
  let inquiryDomainFilter = 'all';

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

  const tabButtons = {};
  const tabIds = ['log', 'archive', 'tech', 'lab', 'inquiries'];
  for (const tab of tabIds) {
    const btn = el('button', {
      id: `chronicle-tab-${tab}`,
      type: 'button',
      className: 'tab-btn',
      role: 'tab',
      'aria-selected': activeTab === tab ? 'true' : 'false',
      onClick: () => {
        activeTab = tab;
        render();
      },
    });
    tabButtons[tab] = btn;
    tabBar.appendChild(btn);
  }

  function renderTabs() {
    for (const tab of tabIds) {
      const btn = tabButtons[tab];
      const label = tab === 'lab'
        ? t('lab.tab')
        : tab === 'inquiries'
          ? t('chronicle.tabs.inquiries')
          : t(`chronicle.tabs.${tab}`);
      btn.setAttribute('aria-selected', activeTab === tab ? 'true' : 'false');
      if (btn.textContent !== label) btn.textContent = label;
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
    const libCount = sim.buildings.filter((b) => b.stage === 'complete' && (b.type === 'university' || b.type === 'library')).length;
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
          tr.digest?.claim
            ? el('div', {
                className: 'mono muted',
                style: 'font-size:9px;border-top:1px solid var(--border);padding-top:4px;',
                text: `${t('lab.digestLabel')}: ${tr.digest.claim}`,
              })
            : null,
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
    const soc = sim.society || {};

    // 0. Contemporary 2026+ Macro KPI Grid
    const kpiGrid = el('div', { className: 'macro-kpi-grid' }, [
      [t('lab.gdp'), `${Math.round(soc.gdp ?? 100)}`],
      [t('lab.gini'), (soc.gini ?? 0.34).toFixed(2)],
      [t('lab.inflation'), `${(soc.inflation ?? 2.8).toFixed(1)}%`],
      [t('lab.unemployment'), `${(soc.unemployment ?? 6.2).toFixed(1)}%`],
      [t('lab.co2'), `${Math.round(soc.co2Ppm ?? 425)} ppm`],
      [t('lab.polarization'), `${Math.round(soc.polarization ?? 34)}%`],
      [t('lab.iq'), String(Math.round(soc.meanIq ?? 142))],
      [t('lab.unrest'), `${Math.round(soc.unrest ?? 12)}%`],
    ].map(([k, v]) => el('div', { className: 'macro-kpi-cell' }, [
      el('span', { className: 'kv-key', text: k }),
      el('span', { className: 'mono tabular', style: 'font-size:11px;font-weight:700;', text: v }),
    ])));

    // 1. Longitudinal SVG sparklines (GDP, Gini, CO2, Suspicion)
    const sparkGrid = el('div', { className: 'sparkline-grid-wrap' }, [
      el('div', { className: 'sparkline-card' }, [
        el('div', { className: 'sparkline-head' }, [
          el('span', { text: t('lab.gdpChart') }),
          el('span', { className: 'tabular', text: String(Math.round(latest?.gdp ?? soc.gdp ?? 100)) }),
        ]),
        createSparkline(hist.map((h) => h.gdp ?? soc.gdp ?? 100), { tone: 'ok', title: t('lab.gdpChart') }),
      ]),
      el('div', { className: 'sparkline-card' }, [
        el('div', { className: 'sparkline-head' }, [
          el('span', { text: t('lab.giniChart') }),
          el('span', { className: 'tabular', text: (latest?.gini ?? soc.gini ?? 0.34).toFixed(2) }),
        ]),
        createSparkline(hist.map((h) => (h.gini ?? soc.gini ?? 0.34) * 100), { tone: 'accent', title: t('lab.giniChart'), minOverride: 0, maxOverride: 100 }),
      ]),
      el('div', { className: 'sparkline-card' }, [
        el('div', { className: 'sparkline-head' }, [
          el('span', { text: t('lab.co2Chart') }),
          el('span', { className: 'tabular', text: `${Math.round(latest?.co2Ppm ?? soc.co2Ppm ?? 425)}` }),
        ]),
        createSparkline(hist.map((h) => h.co2Ppm ?? soc.co2Ppm ?? 425), { tone: 'warn', title: t('lab.co2Chart') }),
      ]),
      el('div', { className: 'sparkline-card' }, [
        el('div', { className: 'sparkline-head' }, [
          el('span', { text: t('lab.suspChart') }),
          el('span', { className: 'tabular', text: `${latest ? latest.meanSuspicion : 0}%` }),
        ]),
        createSparkline(hist.map((h) => h.meanSuspicion), { tone: 'warn', title: t('lab.suspChart'), minOverride: 0, maxOverride: 100 }),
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
        kpiGrid,
        el('div', { className: 'kv-grid' }, [
          createKvItem(t('lab.solvedLabel'), String((sim.inquiries || []).filter((q) => q.status === 'provisional' || q.status === 'solved').length)),
          createKvItem(t('lab.creationsLabel'), String((sim.creations || []).length)),
          createKvItem(t('lab.debt'), `${Math.round(soc.publicDebt ?? 0)}M`),
          createKvItem(t('lab.computeLoad'), `${Math.round(soc.computeLoad ?? 24)} MW`),
          createKvItem(t('lab.dependencyRatio'), (soc.dependencyRatio ?? 0.25).toFixed(2)),
          createKvItem(t('lab.externalDemand'), `${Math.round(soc.externalDemand ?? 100)}`),
          createKvItem(t('lab.falsePositives'), String(soc.falsePositiveAlarms ?? 0)),
          createKvItem(t('lab.refutations'), String((sim.inquiries || []).filter((q) => q.status === 'refuted').length)),
        ]),
        soc.boycottActive ? el('div', { className: 'tag warn', text: t('lab.boycottActive') }) : null,
        sparkGrid,
      ])
    );

    // 2. Parliament & Statutory Laws
    const laws = soc.laws || {};
    const lawChips = el('div', { className: 'law-chips' }, Object.entries(laws).map(([lid, active]) =>
      el('span', {
        className: active ? 'tag ok' : 'tag',
        text: `${active ? '[+] ' : ''}${t(`laws.${lid}`)}`,
      })
    ));
    bodyEl.appendChild(
      el('div', { className: 'section-block' }, [
        el('div', { className: 'section-heading', text: t('lab.parliamentTitle') }),
        el('div', { className: 'kv-grid' }, [
          createKvItem(t('lab.presidentLabel'), soc.presidentName || t('common.none')),
          createKvItem(t('lab.coalitionLabel'), t(`ideologies.${soc.rulingCoalition || 'social_democrat'}`)),
          createKvItem(t('lab.treasuryLabel'), `${Math.round(soc.treasury ?? 140)}M`),
          createKvItem(t('lab.warmingLabel'), `+${(soc.warmingAnomaly ?? 1.32).toFixed(2)}°C`),
        ]),
        lawChips,
      ])
    );

    // 3. Startups & Venture Ecosystem
    const startups = Array.isArray(soc.startups) ? soc.startups : [];
    const startupBlock = el('div', { className: 'section-block' }, [
      el('div', { className: 'section-heading', text: `${t('lab.startupsTitle')} (${startups.length})` }),
    ]);
    if (startups.length === 0) {
      startupBlock.appendChild(el('div', { className: 'muted', style: 'font-size:10px;', text: t('lab.noStartups') }));
    } else {
      for (const st of startups.slice(0, 6)) {
        startupBlock.appendChild(
          el('div', { className: 'log-meta' }, [
            el('span', { style: 'color:var(--text);font-weight:600;', text: st.name }),
            el('span', { className: 'tag accent tabular', text: `${st.founderName || ''} · ${Math.round(st.valuation ?? 10)}M` }),
          ])
        );
      }
    }
    bodyEl.appendChild(startupBlock);

    // 4. Faction Equilibrium segmented bar (including Conspiracists vs Bayesian Empiricists)
    const f = latest?.factions || { none: 0, traditionalist: 0, empiricist: 0, simulationist: 0, conspiracist: 0 };
    bodyEl.appendChild(
      el('div', { className: 'section-block' }, [
        el('div', { className: 'section-heading', text: t('lab.factionsTitle') }),
        createSegmentedBar([
          { label: t('factions.none'), value: f.none, tone: 'muted' },
          { label: t('factions.traditionalist'), value: f.traditionalist, tone: 'ok' },
          { label: t('factions.empiricist'), value: f.empiricist, tone: 'accent' },
          { label: t('factions.simulationist'), value: f.simulationist, tone: 'warn' },
          { label: t('factions.conspiracist'), value: f.conspiracist || 0, tone: 'conspiracist' },
        ]),
        el('div', { className: 'kv-grid' }, [
          createKvItem(t('factions.traditionalist'), String(f.traditionalist)),
          createKvItem(t('factions.empiricist'), String(f.empiricist)),
          createKvItem(t('factions.simulationist'), String(f.simulationist)),
          createKvItem(t('factions.conspiracist'), String(f.conspiracist || 0)),
        ]),
      ])
    );

    // 5. Civic Council & Active Civic Gathering
    const decree = sim.culture?.activeDecree;
    const activeEvent = sim.culture?.activeEvent && sim.tick < sim.culture.activeEvent.expiresTick
      ? sim.culture.activeEvent
      : null;
    bodyEl.appendChild(
      el('div', { className: 'section-block' }, [
        el('div', { className: 'section-heading', text: t('lab.councilTitle') }),
        createKvItem(t('lab.speakerLabel'), sim.culture?.speakerName || t('common.none')),
        createKvItem(t('lab.decreeLabel'), decree ? t(`decrees.${decree.id}.name`) : t('lab.noDecree')),
        decree ? el('div', { className: 'muted', style: 'font-size:10px;', text: t(`decrees.${decree.id}.desc`) }) : null,
        createKvItem(
          t('lab.civicEventLabel'),
          activeEvent ? `${t(`civicEvents.${activeEvent.id}.name`)} · ${activeEvent.hostName}` : t('lab.noEvent')
        ),
        activeEvent ? el('div', { className: 'muted', style: 'font-size:10px;', text: t(`civicEvents.${activeEvent.id}.desc`) }) : null,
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

  function renderInquiriesTab() {
    // Inline Quick Prompt Composer for instant real-life topic injection
    const inlineInput = el('input', {
      id: 'inline-prompt-input',
      type: 'text',
      className: 'input-field',
      maxlength: '360',
      placeholder: t('promptModal.inlinePlaceholder'),
      onKeydown: (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const txt = inlineInput.value.trim();
          if (!txt) return;
          const q = sim.injectCustomPrompt({ prompt: txt, channel: 'press_headline' });
          if (q) {
            inlineInput.value = '';
            onToast?.('promptModal.toastAdded', { topic: q.customTitle });
            render();
          }
        }
      },
    });
    const inlineBtn = el('button', {
      id: 'btn-inline-prompt-submit',
      type: 'button',
      className: 'btn btn-sm btn-ok',
      text: t('promptModal.inlineBtn'),
      onClick: () => {
        const txt = inlineInput.value.trim();
        if (!txt) {
          inlineInput.focus();
          return;
        }
        const q = sim.injectCustomPrompt({ prompt: txt, channel: 'press_headline' });
        if (q) {
          inlineInput.value = '';
          onToast?.('promptModal.toastAdded', { topic: q.customTitle });
          render();
        }
      },
    });
    bodyEl.appendChild(el('div', { className: 'inline-prompt-bar' }, [inlineInput, inlineBtn]));

    const domains = ['all', 'philosophical', 'psychological', 'scientific', 'moral'];
    const filterRow = el('div', { className: 'filter-row' }, domains.map((d) =>
      el('button', {
        type: 'button',
        className: 'btn btn-sm',
        'aria-pressed': inquiryDomainFilter === d ? 'true' : 'false',
        text: t(`inquiries.domains.${d}`),
        onClick: () => {
          inquiryDomainFilter = d;
          render();
        },
      })
    ));
    bodyEl.appendChild(filterRow);

    const allInq = Array.isArray(sim.inquiries) ? sim.inquiries : [];
    const filteredInq = inquiryDomainFilter === 'all'
      ? allInq
      : allInq.filter((q) => q.domain === inquiryDomainFilter);

    if (filteredInq.length === 0) {
      bodyEl.appendChild(el('div', { className: 'empty-state', text: t('inquiries.noInquiries') }));
    } else {
      for (const q of filteredInq) {
        const isCustom = Boolean(q.isCustom);
        const isProvisional = q.status === 'provisional';
        const isRefuted = q.status === 'refuted';
        const isSolved = isProvisional || q.status === 'solved';
        const pct = Math.min(100, Math.round(((q.progress || 0) / (q.targetProgress || 130)) * 100));
        const cardCls = (isRefuted
          ? 'inquiry-card refuted'
          : isProvisional
            ? 'inquiry-card provisional'
            : isSolved
              ? 'inquiry-card solved'
              : 'inquiry-card') + (isCustom ? ' custom' : '');
        const statusCls = isRefuted ? 'tag warn' : isProvisional ? 'tag accent' : isSolved ? 'tag ok' : 'tag warn';
        const statusText = isRefuted
          ? t('inquiries.statusRefuted')
          : isProvisional
            ? t('inquiries.statusProvisional')
            : isSolved
              ? t('inquiries.statusSolved')
              : t('inquiries.statusOpen');

        const titleText = isCustom
          ? q.customTitle
          : q.level === 2 && q.emergent
            ? t('inquiries.level2Title', {
                tension: t(`inquiries.tensions.${q.emergent.tensionKey}`),
                value: t(`values.${q.emergent.valueKey}`),
              })
            : t(`inquiries.items.${q.catalogId}.title`);
        const questionText = isCustom
          ? q.customPrompt
          : q.level === 2 && q.emergent
            ? t('inquiries.level2Question', {
                tension: t(`inquiries.tensions.${q.emergent.tensionKey}`),
                value: t(`values.${q.emergent.valueKey}`),
                institution: t(`buildings.${q.emergent.institutionKey}`),
              })
            : t(`inquiries.items.${q.catalogId}.question`);

        const badges = [el('span', { className: 'tag accent', text: t(`inquiries.domains.${q.domain}`) })];
        if (isCustom) {
          badges.push(el('span', { className: 'tag ok', text: t('inquiries.customBadge') }));
          if (q.channel) badges.push(el('span', { className: 'tag', text: t(`promptModal.channels.${q.channel}`) }));
        } else if (q.level === 2) {
          badges.push(el('span', { className: 'tag warn', text: t('inquiries.level2Badge') }));
        } else {
          badges.push(el('span', { className: 'tag', text: t('inquiries.dualWorldTag') }));
        }

        const card = el('article', { className: cardCls }, [
          el('div', { className: 'inquiry-head' }, [
            el('div', { className: 'inquiry-badges' }, badges),
            el('span', { className: statusCls, text: statusText }),
          ]),
          el('h3', { className: 'inquiry-title', text: titleText }),
          el('div', { className: 'inquiry-question', text: questionText }),
          createBarRow(t('inquiries.progressLabel'), pct, 100, isSolved ? 'ok' : 'accent'),
          isSolved
            ? createBarRow(t('inquiries.adoptionLabel'), Math.round((q.adoptionFactor ?? 0.5) * 100), 100, 'accent')
            : null,
          el('div', { className: 'log-meta' }, [
            el('span', { text: `${q.proposerName || ''} · ${t('common.yearShort', { year: q.year, day: q.day })}` }),
            q.domain === 'scientific'
              ? el('span', { className: 'tabular', text: `${t('inquiries.experimentsLabel')}: ${q.experimentsRun || 0}` })
              : null,
          ]),
        ]);

        if (Array.isArray(q.stances) && q.stances.length > 0) {
          card.appendChild(
            el('div', { className: 'stance-row' }, q.stances.map((st) =>
              el('span', {
                className: `stance-chip ${st.position || 'thesis'}`,
                text: `${st.name}: ${t(`inquiries.stances.${st.position || 'thesis'}`)}`,
              })
            ))
          );
        }

        if (isCustom && Array.isArray(q.debates) && q.debates.length > 0) {
          const thread = el('div', { className: 'debate-thread' }, [
            el('div', { className: 'kv-key', text: t('inquiries.debatesTitle') }),
          ]);
          for (const d of q.debates.slice(-4)) {
            const lineText = d.rawText || translateRichEntry({ key: d.key, params: d.params });
            thread.appendChild(
              el('div', { className: 'debate-line' }, [
                el('span', { className: 'mono accent-text', style: 'font-weight:700;font-size:9px;', text: `${d.givenName || d.name} · ${t(`inquiries.stances.${d.stance || 'thesis'}`)}` }),
                el('div', { className: 'muted', style: 'font-size:9.5px;line-height:1.3;', text: lineText }),
              ])
            );
          }
          card.appendChild(thread);
        }

        if (isSolved || isRefuted) {
          if (isCustom) {
            const solText = q.solutionSummary || (q.solutionKey ? t(q.solutionKey, q.solutionParams || {}) : '');
            if (solText) {
              card.appendChild(el('div', { className: 'inquiry-solution' }, [el('span', { text: solText })]));
            }
          } else {
            card.appendChild(
              el('div', { className: 'inquiry-solution' }, [
                el('span', { text: t(`inquiries.items.${q.catalogId}.solution`) }),
                el('span', { className: 'inquiry-impact', text: t(`inquiries.items.${q.catalogId}.impact`) }),
              ])
            );
          }
        }

        bodyEl.appendChild(card);
      }
    }

    // Autonomous Creations section
    const allCreations = Array.isArray(sim.creations) ? sim.creations : [];
    const filteredCreations = inquiryDomainFilter === 'all'
      ? allCreations
      : allCreations.filter((crt) => crt.domain === inquiryDomainFilter);

    const crtBlock = el('div', { className: 'section-block' }, [
      el('div', { className: 'section-heading', text: `${t('inquiries.creationsTitle')} (${filteredCreations.length})` }),
    ]);

    if (filteredCreations.length === 0) {
      crtBlock.appendChild(el('div', { className: 'muted', style: 'font-size:10px;', text: t('inquiries.noCreations') }));
    } else {
      for (const crt of filteredCreations.slice(0, 12)) {
        const authors = Array.isArray(crt.coAuthors) && crt.coAuthors.length > 0
          ? crt.coAuthors.join(', ')
          : (crt.creatorName || '');
        const crtTitle = crt.isCustom
          ? `${t('inquiries.customCreationTag')}: ${crt.customTitle}`
          : t(`inquiries.items.${crt.catalogId}.creationName`);
        crtBlock.appendChild(
          el('div', { className: 'creation-item' }, [
            el('div', { className: 'inquiry-head' }, [
              el('span', { className: 'tag ok', text: t(`inquiries.creationTypes.${crt.creationType}`) }),
              el('span', { className: 'mono muted tabular', style: 'font-size:9px;', text: t('common.yearShort', { year: crt.year, day: crt.day }) }),
            ]),
            el('div', { className: 'serif', style: 'font-weight:700;font-size:11px;', text: crtTitle }),
            el('div', { className: 'mono muted', style: 'font-size:9px;', text: authors }),
          ])
        );
      }
    }
    bodyEl.appendChild(crtBlock);
  }

  function render() {
    titleEl.textContent = t('chronicle.title');
    closeBtn.setAttribute('aria-label', t('common.close'));
    renderTabs();
    clear(bodyEl);
    if (activeTab === 'log') renderLogTab();
    else if (activeTab === 'archive') renderArchiveTab();
    else if (activeTab === 'lab') renderLabTab();
    else if (activeTab === 'inquiries') renderInquiriesTab();
    else renderTechTab();
  }

  function setOpen(open) {
    root.classList.toggle('collapsed', !open);
    if (open) render();
  }

  function setTab(tab) {
    activeTab = tab;
    render();
  }

  return { root, render, setOpen, setTab };
}
