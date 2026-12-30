import { el, clear, createBarRow, createKvItem } from './dom.js';
import { t, translateRichEntry } from '../i18n/index.js';
import { getBuildingProgress } from '../sim/buildings.js';

export function createInspector({ sim, scene, onSelectCitizen, onClose, onToast, onListen, listeningTo }) {
  let activeTab = 'mind'; // 'mind' | 'memory' | 'relations' | 'epistemic' | 'talk'
  let selectedEntity = null;
  let draftMessage = '';
  let lastTalkCitizenId = null;
  let directoryMode = false;
  let searchQuery = '';
  let sortBy = 'iq';
  let filterBy = 'all'; // 'all' | 'migrants' | 'awakened' | 'founders'

  const titleEl = el('h2', { className: 'drawer-title' });
  const dirBtn = el('button', {
    id: 'btn-inspector-directory',
    type: 'button',
    className: 'btn btn-sm',
    onClick: () => {
      directoryMode = !directoryMode || !selectedEntity;
      render(true);
    },
  });
  const closeBtn = el('button', {
    id: 'btn-close-inspector',
    type: 'button',
    className: 'btn btn-sm',
    text: 'X',
    onClick: onClose,
  });

  const tabBar = el('div', { className: 'tab-bar', role: 'tablist' });
  const bodyEl = el('div', { className: 'drawer-body scroller' });
  const talkLogEl = el('div', { className: 'chat-log scroller' });
  const dirListEl = el('div', { className: 'directory-list' });
  let dirControlsBuilt = false;

  const root = el('aside', {
    id: 'inspector-drawer',
    className: 'drawer drawer-right collapsed',
    role: 'region',
  }, [
    el('div', { className: 'drawer-header' }, [
      titleEl,
      el('div', { style: 'display:flex;align-items:center;gap:4px;' }, [dirBtn, closeBtn]),
    ]),
    tabBar,
    bodyEl,
  ]);

  const tabButtons = {};
  const tabIds = ['mind', 'memory', 'relations', 'epistemic', 'talk'];
  for (const tab of tabIds) {
    const btn = el('button', {
      id: `inspector-tab-${tab}`,
      type: 'button',
      className: 'tab-btn',
      role: 'tab',
      'aria-selected': activeTab === tab ? 'true' : 'false',
      onClick: () => {
        activeTab = tab;
        directoryMode = false;
        render(true);
      },
    });
    tabButtons[tab] = btn;
    tabBar.appendChild(btn);
  }

  function renderTabs() {
    if (directoryMode || !selectedEntity || selectedEntity.kind !== 'citizen') {
      tabBar.style.display = 'none';
      return;
    }
    tabBar.style.display = 'flex';
    for (const tab of tabIds) {
      const btn = tabButtons[tab];
      btn.setAttribute('aria-selected', activeTab === tab ? 'true' : 'false');
      const label = t(`inspector.tabs.${tab}`);
      if (btn.textContent !== label) btn.textContent = label;
    }
  }

  function renderTalkLog(c) {
    clear(talkLogEl);
    if (!c.directChatLog || c.directChatLog.length === 0) {
      talkLogEl.appendChild(
        el('div', { className: 'empty-state', text: t('inspector.talk.empty') })
      );
      return;
    }
    for (const msg of c.directChatLog) {
      const cls = msg.role === 'user' ? 'chat-msg user' : msg.role === 'whisper' ? 'chat-msg whisper' : 'chat-msg citizen';
      const who = msg.role === 'user'
        ? t('inspector.talk.you')
        : msg.role === 'whisper'
          ? `${t('inspector.talk.you')} · ${t('inspector.talk.whisperTag')}`
          : `${c.givenName}${msg.source === 'llm' ? ' · LLM' : ''}`;
      talkLogEl.appendChild(
        el('div', { className: cls }, [
          el('div', { className: 'log-meta' }, [
            el('span', { text: who }),
            el('span', { text: t('common.yearShort', { year: msg.year, day: msg.day }) }),
          ]),
          el('div', { className: 'log-text', text: msg.text }),
        ])
      );
    }
    talkLogEl.scrollTop = talkLogEl.scrollHeight;
  }

  function renderCitizen(c, forceRebuild) {
    // Avoid stealing focus while the user types in the Direct Talk tab
    if (!forceRebuild && activeTab === 'talk' && lastTalkCitizenId === c.id) {
      const focused = document.activeElement;
      if (focused && (focused.id === 'direct-talk-input' || focused.closest?.('#inspector-drawer'))) {
        renderTalkLog(c);
        return;
      }
    }
    lastTalkCitizenId = c.id;
    clear(bodyEl);

    const isFollowing = scene.followCitizenId === c.id;
    const followBtn = el('button', {
      id: 'btn-follow-cam',
      type: 'button',
      className: isFollowing ? 'btn btn-sm active' : 'btn btn-sm btn-accent',
      'aria-pressed': isFollowing ? 'true' : 'false',
      text: isFollowing ? t('inspector.following') : t('inspector.follow'),
      onClick: () => {
        if (scene.followCitizenId === c.id) {
          scene.setFollowCitizen(null);
          onToast('toasts.followOff');
        } else {
          scene.setFollowCitizen(c.id);
          onToast('toasts.followOn', { name: c.name });
        }
        render(true);
      },
    });

    const startupLabel = c.startupName ? `${c.startupName}` : (c.employed === false ? t('lab.unemployed') : t('lab.employed'));
    // Identity summary header (always shown)
    bodyEl.appendChild(
      el('div', { className: 'section-block' }, [
        el('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:6px;' }, [
          el('div', { style: 'min-width:0;' }, [
            el('div', { style: 'font-weight:700;font-size:13px;', text: c.name }),
            el('div', { className: 'mono muted', style: 'font-size:10px;', text: `${t('common.ageYears', { age: Math.floor(c.age) })} · ${t('common.genShort', { gen: c.generation })} · ${t(`vocations.${c.vocation}`)}` }),
          ]),
          followBtn,
        ]),
        el('div', { className:'row-actions' }, [
          el('button', {
            id:'btn-listen-resident', type:'button', className:'btn btn-sm',
            text: listeningTo(c.id) ? t('atlas.stop') : t('atlas.listen',{name:c.givenName}),
            'aria-pressed':String(listeningTo(c.id)),
            onClick: () => { onListen(c.id); render(true); },
          }),
        ]),
        el('div', { className: 'kv-grid' }, [
          createKvItem(t('lab.iq'), String(Math.round(c.iq ?? c.baseIq ?? 135))),
          createKvItem(t('lab.evolutionLabel'), `${c.evolutionLevel || 1} · ${t(`evolution.${c.evolutionLevel || 1}`)}`),
          createKvItem(t('lab.chronotypeLabel'), t(`chronotypes.${c.chronotype || 'diurnal'}`)),
          createKvItem(t('lab.wealth'), `${Math.round(c.wealth ?? 40)}k€`),
          createKvItem(t('lab.ideology'), t(`ideologies.${c.ideology || 'social_democrat'}`)),
          createKvItem(t('lab.status'), startupLabel),
          createKvItem(t('lab.solvedLabel'), String(c.problemsSolved || 0)),
          createKvItem(t('lab.creationsLabel'), String(c.creationsAuthored || 0)),
          createKvItem(t('lab.dissent'), `${Math.round(c.dissent ?? 0)}%`),
          createKvItem(t('inspector.faction'), t(`factions.${c.epistemic.faction}`)),
          createKvItem(t('inspector.action'), t(`actions.${c.currentAction}`)),
          createKvItem(t('inspector.lineage'), c.lineage),
          ...(c.originCity ? [createKvItem(t('inspector.originCity'), c.originCity)] : []),
        ]),
      ])
    );

    if (activeTab === 'mind') {
      const beliefText = c.coreBeliefRaw || t(c.coreBeliefKey);
      const reflText = c.reflection?.rawText || translateRichEntry(c.reflection);
      const planText = translateRichEntry({ key: c.planKey, params: c.planParams });

      bodyEl.appendChild(
        el('div', { className: 'section-block' }, [
          el('div', { className: 'section-heading', text: t('inspector.sections.plan') }),
          el('div', { className: 'log-text', text: planText }),
          createKvItem(t('lab.ambitionLabel'), t(`ambitions.${c.ambition || 'master_craft'}`)),
          el('div', { className: 'section-heading', text: t('inspector.belief') }),
          el('div', { className: 'log-text serif', text: beliefText }),
          el('div', { className: 'section-heading', text: t('inspector.sections.reflection') }),
          el('div', { className: 'log-text serif', text: reflText }),
        ])
      );

      if (c.lastDecision && Array.isArray(c.lastDecision.scores) && c.lastDecision.scores.length > 0) {
        bodyEl.appendChild(
          el('div', { className: 'section-block' }, [
            el('div', { className: 'section-heading', text: t('lab.decisionTitle') }),
            ...(c.intent ? [
              createKvItem(t('life.goal'), t('life.'+c.intent.kind)),
              createKvItem(t('life.choices'),String(c.intent.steps)),
              createKvItem(t('life.trials'),String(c.lastDecision.trials ?? 0)),
              createKvItem(t('life.strategy'),Number(c.lastDecision.preference ?? 0).toFixed(2)),
            ] : []),
            createKvItem(t('atlas.bonus'), (c.lastDecision.learnedBonus || 0).toFixed(2)),
            ...c.lastDecision.scores.map((sc) =>
              el('div', { className: sc.action === c.lastDecision.chosen ? 'decision-row top' : 'decision-row' }, [
                el('span', { text: t(`actions.${sc.action}`) }),
                el('span', { className: 'mono tabular', text: String(sc.score) }),
              ])
            ),
          ])
        );
      }

      if (c.values && typeof c.values === 'object') {
        bodyEl.appendChild(
          el('div', { className: 'section-block' }, [
            el('div', { className: 'section-heading', text: t('lab.valuesTitle') }),
            ...Object.entries(c.values).map(([k, v]) => createBarRow(t(`values.${k}`), v * 100, 100, k === 'autonomy' || k === 'truth' ? 'ok' : 'accent')),
          ])
        );
      }

      const mood = c.mood || { valence: 0.2, arousal: 0.4, stress: 0.1, awe: 0 };
      bodyEl.appendChild(
        el('div', { className: 'section-block' }, [
          el('div', { className: 'section-heading', text: t('lab.healthMoodTitle') }),
          createBarRow(t('moods.health'), c.health ?? 90, 100, (c.health ?? 90) < 40 ? 'warn' : 'ok'),
          createBarRow(t('moods.valence'), (mood.valence + 1) * 50, 100, mood.valence >= 0 ? 'ok' : 'warn'),
          createBarRow(t('moods.awe'), mood.awe * 100, 100, 'accent'),
          createBarRow(t('moods.stress'), mood.stress * 100, 100, mood.stress > 0.6 ? 'warn' : 'accent'),
        ])
      );

      bodyEl.appendChild(
        el('div', { className: 'section-block' }, [
          el('div', { className: 'section-heading', text: t('inspector.sections.needs') }),
          createBarRow(t('needs.energy'), c.needs.energy, 100, c.needs.energy < 25 ? 'warn' : 'ok'),
          createBarRow(t('needs.hunger'), c.needs.hunger, 100, c.needs.hunger > 70 ? 'warn' : 'accent'),
          createBarRow(t('needs.shelter'), c.needs.shelter, 100, 'ok'),
          createBarRow(t('needs.social'), c.needs.social, 100, 'accent'),
          createBarRow(t('needs.curiosity'), c.needs.curiosity, 100, 'accent'),
        ])
      );

      bodyEl.appendChild(
        el('div', { className: 'section-block' }, [
          el('div', { className: 'section-heading', text: t('inspector.sections.traits') }),
          ...Object.entries(c.traits).map(([k, v]) => createBarRow(t(`traits.${k}`), v * 100, 100, 'accent')),
        ])
      );

      bodyEl.appendChild(
        el('div', { className: 'section-block' }, [
          el('div', { className: 'section-heading', text: t('inspector.sections.skills') }),
          ...Object.entries(c.skills).map(([k, v]) => createBarRow(t(`skills.${k}`), v, 100, 'ok')),
        ])
      );

      bodyEl.appendChild(
        el('div', { className: 'section-block' }, [
          el('div', { className: 'section-heading', text: `${t('inspector.sections.knowledge')} (${c.knownTechs.length})` }),
          el('div', { className: 'row-actions' }, c.knownTechs.length > 0
            ? c.knownTechs.map((tid) => el('span', { className: 'tag ok', text: t(`tech.${tid}.name`) }))
            : [el('span', { className: 'muted', text: t('common.none') })]),
        ])
      );

      if (Array.isArray(c.memes) && c.memes.length > 0) {
        const memeObjs = c.memes.map((mid) => sim.culture?.memes?.find((m) => m.id === mid)).filter(Boolean);
        bodyEl.appendChild(
          el('div', { className: 'section-block' }, [
            el('div', { className: 'section-heading', text: `${t('lab.memesCitizenTitle')} (${memeObjs.length})` }),
            el('div', { className: 'row-actions' }, memeObjs.map((m) =>
              el('span', { className: 'tag accent', text: m.rawName || t(`memes.${m.templateKey}.name`) })
            )),
          ])
        );
      }

      bodyEl.appendChild(
        el('div', { className: 'muted', style: 'font-size:9.5px;line-height:1.35;', text: t('inspector.honestNote') })
      );
    } else if (activeTab === 'memory') {
      if (c.memories.length === 0) {
        bodyEl.appendChild(el('div', { className: 'empty-state', text: t('inspector.memory.empty') }));
      } else {
        for (const m of c.memories) {
          bodyEl.appendChild(
            el('div', { className: 'log-item' }, [
              el('div', { className: 'log-meta' }, [
                el('span', { className: m.type === 'anomaly' ? 'tag warn' : m.type === 'discovery' ? 'tag ok' : 'tag', text: m.type }),
                el('span', { text: t('common.yearShort', { year: m.year, day: m.day }) }),
              ]),
              el('div', { className: 'log-text', text: m.rawText || translateRichEntry(m) }),
            ])
          );
        }
      }
    } else if (activeTab === 'relations') {
      const rels = Object.values(c.relationships).sort((a, b) => b.interactions - a.interactions);
      if (rels.length === 0) {
        bodyEl.appendChild(el('div', { className: 'empty-state', text: t('inspector.relations.empty') }));
      } else {
        for (const r of rels) {
          const targetAlive = sim.citizens.some((o) => o.id === r.targetId && o.alive);
          const item = el('div', {
            className: targetAlive ? 'log-item clickable' : 'log-item',
            onClick: targetAlive ? () => onSelectCitizen(r.targetId) : undefined,
          }, [
            el('div', { className: 'log-meta' }, [
              el('span', { style: 'color:var(--text);font-weight:600;', text: r.name }),
              el('span', { className: r.kind === 'rival' ? 'tag warn' : r.kind === 'mentor' || r.kind === 'kin' ? 'tag accent' : 'tag', text: t(`inspector.relations.${r.kind}`) }),
            ]),
            createBarRow(t('inspector.relations.affinity'), (r.affinity + 100) * 0.5, 100, r.affinity >= 0 ? 'ok' : 'warn'),
            createBarRow(t('inspector.relations.trust'), r.trust, 100, 'accent'),
          ]);
          bodyEl.appendChild(item);
        }
      }
    } else if (activeTab === 'epistemic') {
      const ep = c.epistemic;
      bodyEl.appendChild(
        el('div', { className: 'section-block' }, [
          el('div', { className: 'section-heading', text: t('inspector.sections.epistemicMetrics') }),
          createBarRow(t('inspector.epistemic.understanding'), ep.worldUnderstanding, 100, 'ok'),
          createBarRow(t('inspector.epistemic.suspicion'), ep.simulationSuspicion, 100, ep.simulationSuspicion >= 35 ? 'warn' : 'accent'),
          createKvItem(t('inspector.epistemic.anomalies'), String(ep.anomalyCount)),
          el('div', { className: 'section-heading', text: t('inspector.faction') }),
          el('div', { style: 'font-weight:600;', text: t(`factions.${ep.faction}`) }),
          el('div', { className: 'muted', style: 'font-size:10px;', text: t(`factions.desc.${ep.faction}`) }),
          el('div', { className: 'section-heading', text: t('inspector.hypothesis') }),
          el('div', {
            className: 'log-text serif',
            text: ep.activeHypothesisRaw || (ep.activeHypothesisKey ? t(ep.activeHypothesisKey) : t('inspector.epistemic.noHypothesis')),
          }),
        ])
      );

      const bayes = ep.bayesian || { prior: 0.03, logOdds: -3.48 };
      bodyEl.appendChild(
        el('div', { className: 'section-block' }, [
          el('div', { className: 'section-heading', text: t('lab.bayesTitle') }),
          el('div', { className: 'kv-grid' }, [
            createKvItem(t('lab.bayesPrior'), `${Math.round(bayes.prior * 1000) / 10}%`),
            createKvItem(t('lab.bayesLogOdds'), String(Math.round(bayes.logOdds * 100) / 100)),
            createKvItem(t('lab.bayesPosterior'), `${ep.simulationSuspicion}%`),
            createKvItem(t('lab.bayesExperiments'), String(c.experimentsJoined || 0)),
            createKvItem(t('lab.bayesTreatises'), String(c.treatisesAuthored || 0)),
          ]),
        ])
      );

      const listBlock = el('div', { className: 'section-block' }, [
        el('div', { className: 'section-heading', text: `${t('inspector.sections.witnessed')} (${ep.witnessedAnomalies.length})` }),
      ]);
      if (ep.witnessedAnomalies.length === 0) {
        listBlock.appendChild(el('div', { className: 'muted', style: 'font-size:10px;', text: t('inspector.epistemic.noAnomalies') }));
      } else {
        for (const a of ep.witnessedAnomalies) {
          listBlock.appendChild(
            el('div', { className: 'log-item' }, [
              el('div', { className: 'log-meta' }, [
                el('span', { className: 'tag warn', text: `+${a.delta}%` }),
                el('span', { text: t('common.yearShort', { year: a.year, day: a.day }) }),
              ]),
              el('div', { style: 'font-weight:600;font-size:10.5px;', text: t(`anomalies.${a.type}.label`) }),
              el('div', { className: 'muted', style: 'font-size:10px;', text: t(`anomalies.${a.type}.desc`) }),
            ])
          );
        }
      }
      bodyEl.appendChild(listBlock);
    } else if (activeTab === 'talk') {
      renderTalkLog(c);
      const input = el('textarea', {
        id: 'direct-talk-input',
        className: 'textarea-input',
        maxlength: '500',
        placeholder: t('inspector.talk.placeholder'),
        onInput: (e) => { draftMessage = e.target.value; },
      });
      input.value = draftMessage;

      const sendTalk = () => {
        const txt = input.value.trim();
        if (!txt) return;
        draftMessage = '';
        input.value = '';
        sim.directTalk(c.id, txt);
        renderTalkLog(c);
      };
      const sendWhisper = () => {
        const txt = input.value.trim();
        if (!txt) return;
        draftMessage = '';
        input.value = '';
        sim.whisperToCitizen(c.id, txt);
        onToast('toasts.whisperSent', { name: c.name });
        renderTalkLog(c);
      };

      bodyEl.appendChild(
        el('div', { className: 'section-block' }, [
          el('div', { className: 'section-heading', text: t('inspector.sections.directTalk') }),
          talkLogEl,
          input,
          el('div', { className: 'row-actions' }, [
            el('button', {
              id: 'btn-send-talk',
              type: 'button',
              className: 'btn btn-sm btn-accent',
              text: t('inspector.talk.sendTalk'),
              onClick: sendTalk,
            }),
            el('button', {
              id: 'btn-send-whisper',
              type: 'button',
              className: 'btn btn-sm btn-warn',
              text: t('inspector.talk.sendWhisper'),
              onClick: sendWhisper,
            }),
          ]),
          el('div', { className: 'muted', style: 'font-size:9.5px;', text: t('inspector.sections.whisperHint') }),
        ])
      );
    }
  }

  function renderBuilding(b) {
    clear(bodyEl);
    const pct = Math.round(getBuildingProgress(b) * 100);
    bodyEl.appendChild(
      el('div', { className: 'section-block' }, [
        el('div', { style: 'font-weight:700;font-size:13px;', text: t(`buildings.${b.type}`) }),
        el('div', { className: 'kv-grid' }, [
          createKvItem(t('buildings.inspector.stage'), t(`buildings.stages.${b.stage}`)),
          createKvItem(t('buildings.inspector.progress'), `${pct}%`),
          createKvItem(t('buildings.inspector.tier'), `${b.upgradeTier}/5`),
          createKvItem(t('buildings.inspector.era'), String(b.eraRequired)),
          createKvItem(t('buildings.inspector.pos'), `${b.x}, ${b.z}`),
          ...(b.type === 'library' || b.type === 'university'
            ? [createKvItem(t('buildings.inspector.archiveCount'), String(sim.archive.length))]
            : []),
        ]),
        createBarRow(t('buildings.inspector.progress'), pct, 100, b.stage === 'complete' ? 'ok' : 'accent'),
      ])
    );

    const matBlock = el('div', { className: 'section-block' }, [
      el('div', { className: 'section-heading', text: t('buildings.inspector.materials') }),
    ]);
    for (const [mat, req] of Object.entries(b.materialsRequired)) {
      const del = Math.min(req, b.materialsDelivered[mat] || 0);
      matBlock.appendChild(createBarRow(t(`resources.${mat}`), del, req, del >= req ? 'ok' : 'accent'));
    }
    bodyEl.appendChild(matBlock);
  }

  function renderMonolith(m) {
    clear(bodyEl);
    bodyEl.appendChild(
      el('div', { className: 'section-block' }, [
        el('div', { style: 'font-weight:700;font-size:13px;', text: t('buildings.monolith') }),
        el('p', { className: 'log-text serif', style: 'margin:0;', text: t('buildings.inspector.monolithDesc') }),
        el('div', { className: 'kv-grid' }, [
          createKvItem(t('buildings.inspector.pos'), `${m.x}, ${m.z}`),
          createKvItem(t('buildings.inspector.inspectedBy'), String(m.inspectedBy.length)),
        ]),
      ])
    );
  }

  function renderDirectoryList() {
    clear(dirListEl);
    const q = searchQuery.trim().toLowerCase();
    let list = sim.citizens.filter((c) => c.alive);
    if (filterBy === 'migrants') list = list.filter((c) => Boolean(c.originCity));
    else if (filterBy === 'awakened') list = list.filter((c) => (c.epistemic?.simulationSuspicion || 0) >= 35);
    else if (filterBy === 'founders') list = list.filter((c) => Boolean(c.startupName));
    if (q) {
      list = list.filter((c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.lineage || '').toLowerCase().includes(q) ||
        (c.vocation || '').toLowerCase().includes(q) ||
        t(`vocations.${c.vocation}`).toLowerCase().includes(q) ||
        (c.originCity || '').toLowerCase().includes(q)
      );
    }
    const comparators = {
      iq: (a, b) => (b.iq || 0) - (a.iq || 0),
      wealth: (a, b) => (b.wealth || 0) - (a.wealth || 0),
      evolution: (a, b) => (b.evolutionLevel || 1) - (a.evolutionLevel || 1) || (b.iq || 0) - (a.iq || 0),
      dissent: (a, b) => (b.dissent || 0) - (a.dissent || 0),
      age: (a, b) => (b.age || 0) - (a.age || 0),
      name: (a, b) => (a.name || '').localeCompare(b.name || ''),
    };
    list.sort(comparators[sortBy] || comparators.iq);

    if (!list.length) {
      dirListEl.appendChild(el('div', { className: 'empty-state', text: t('inspector.directoryEmpty') }));
      return;
    }

    for (const c of list) {
      const isFollowing = scene.followCitizenId === c.id;
      const followMini = el('button', {
        type: 'button',
        className: isFollowing ? 'btn btn-sm active' : 'btn btn-sm',
        text: isFollowing ? t('inspector.followingShort') : t('inspector.followShort'),
        'aria-label': `${t('inspector.follow')} ${c.name}`,
        onClick: (e) => {
          e.stopPropagation();
          if (scene.followCitizenId === c.id) {
            scene.setFollowCitizen(null);
            onToast('toasts.followOff');
          } else {
            scene.setFollowCitizen(c.id);
            onToast('toasts.followOn', { name: c.name });
          }
          onSelectCitizen(c.id);
          directoryMode = false;
          render(true);
        },
      });
      const row = el('div', {
        className: 'directory-row',
        role: 'button',
        tabindex: '0',
        onClick: () => {
          directoryMode = false;
          onSelectCitizen(c.id);
        },
        onKeydown: (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            directoryMode = false;
            onSelectCitizen(c.id);
          }
        },
      }, [
        el('div', { className: 'directory-row-top' }, [
          el('div', { style: 'min-width:0;' }, [
            el('div', { className: 'directory-name', text: c.name }),
            el('div', { className: 'mono muted directory-sub', text: `${t(`vocations.${c.vocation}`)} · T${c.evolutionLevel || 1}` }),
          ]),
          followMini,
        ]),
        el('div', { className: 'directory-meta mono tabular' }, [
          el('span', { text: `${t('lab.iq')} ${Math.round(c.iq ?? 135)}` }),
          el('span', { text: `${Math.round(c.wealth ?? 40)}k€` }),
          ...(c.originCity ? [el('span', { className: 'tag ok', text: c.originCity })] : []),
          ...(c.startupName ? [el('span', { className: 'tag accent', text: t('inspector.filterFounders') })] : []),
        ]),
      ]);
      dirListEl.appendChild(row);
    }
  }

  function renderDirectory(forceRebuild = false) {
    const focused = document.activeElement;
    if (!forceRebuild && dirControlsBuilt && focused && (focused.id === 'citizen-search-input' || focused.id === 'citizen-sort-select')) {
      renderDirectoryList();
      return;
    }
    clear(bodyEl);
    const searchInput = el('input', {
      id: 'citizen-search-input',
      type: 'search',
      className: 'input-field directory-search',
      maxlength: '60',
      placeholder: t('inspector.directorySearch'),
      onInput: (e) => {
        searchQuery = e.target.value;
        renderDirectoryList();
      },
    });
    searchInput.value = searchQuery;

    const sortKeys = ['iq', 'wealth', 'evolution', 'dissent', 'age', 'name'];
    const sortSelect = el('select', {
      id: 'citizen-sort-select',
      className: 'directory-select',
      'aria-label': t('inspector.directorySort'),
      onChange: (e) => {
        sortBy = e.target.value;
        renderDirectoryList();
      },
    }, sortKeys.map((k) => el('option', { value: k, text: t(`inspector.sort.${k}`) })));
    sortSelect.value = sortBy;

    const filters = [
      ['all', 'inspector.filterAll'],
      ['migrants', 'inspector.filterMigrants'],
      ['awakened', 'inspector.filterAwakened'],
      ['founders', 'inspector.filterFounders'],
    ];
    const filterRow = el('div', { className: 'filter-row' }, filters.map(([id, key]) =>
      el('button', {
        id: `dir-filter-${id}`,
        type: 'button',
        className: 'btn btn-sm',
        'aria-pressed': filterBy === id ? 'true' : 'false',
        text: t(key),
        onClick: () => {
          filterBy = id;
          renderDirectory(true);
        },
      })
    ));

    bodyEl.appendChild(
      el('div', { className: 'directory-controls' }, [
        el('div', { className: 'directory-bar' }, [searchInput, sortSelect]),
        filterRow,
      ])
    );
    renderDirectoryList();
    bodyEl.appendChild(dirListEl);
    dirControlsBuilt = true;
  }

  function render(forceRebuild = false) {
    titleEl.textContent = directoryMode || !selectedEntity ? t('inspector.directoryTitle') : t('inspector.title');
    dirBtn.textContent = t('inspector.directoryBtn');
    dirBtn.setAttribute('aria-pressed', directoryMode || !selectedEntity ? 'true' : 'false');
    closeBtn.setAttribute('aria-label', t('common.close'));
    renderTabs();

    if (directoryMode || !selectedEntity) {
      renderDirectory(forceRebuild);
      return;
    }

    dirControlsBuilt = false;
    if (selectedEntity.kind === 'citizen') {
      const c = sim.citizens.find((item) => item.id === selectedEntity.id && item.alive);
      if (!c) {
        selectedEntity = null;
        renderTabs();
        renderDirectory(true);
        return;
      }
      renderCitizen(c, forceRebuild);
    } else if (selectedEntity.kind === 'building') {
      const b = sim.buildings.find((item) => item.id === selectedEntity.id);
      if (b) renderBuilding(b);
    } else if (selectedEntity.kind === 'monolith') {
      const m = sim.world.monoliths.find((item) => item.id === selectedEntity.id);
      if (m) renderMonolith(m);
    }
  }

  function setOpen(open) {
    root.classList.toggle('collapsed', !open);
    if (open) render(true);
  }

  function setSelectedEntity(entity) {
    selectedEntity = entity;
    directoryMode = false;
    if (entity?.kind === 'citizen' && entity.id !== lastTalkCitizenId) {
      draftMessage = '';
    }
    render(true);
  }

  function openDirectory() {
    directoryMode = true;
    root.classList.remove('collapsed');
    render(true);
  }

  return { root, render, setOpen, setSelectedEntity, openDirectory };
}
