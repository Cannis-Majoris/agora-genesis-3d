import { startWorld } from './live/worlds.js';
import './styles/main.css';
import { initLang, onLangChange, t, getLang } from './i18n/index.js';
import { SITES } from './sim/planet.js';
import { createAtlas } from './ui/atlas.js';
import './styles/studio.css';
import './styles/research.css';
import { AgoraScene } from './render/scene.js';
import { createSoundscape } from './render/audio.js';
import { createTopRail } from './ui/topRail.js';
import { createInspector } from './ui/inspector.js';
import { createChronicle } from './ui/chronicle.js';
import { createGodTools } from './ui/godTools.js';
import { createSpeechFeed } from './ui/speechFeed.js';
import { createPetitionBanner } from './ui/petitionBanner.js';
import { maybeEmitPetition } from './sim/society.js';
import { openLlmModal } from './ui/llmModal.js';
import { openSaveModal } from './ui/saveModal.js';
import { openParamsModal } from './ui/paramsModal.js';
import { openPromptModal } from './ui/promptModal.js';
import { el } from './ui/dom.js';

initLang();

const canvas = document.getElementById('sim-canvas');
const speechLayer = document.getElementById('speech-layer');
const hudRoot = document.getElementById('hud-root');
const modalRoot = document.getElementById('modal-root');
const toastRoot = document.getElementById('toast-root');
const viewportRoot = document.getElementById('viewport-root');
const canvasHint = document.getElementById('canvas-hint');

let currentTheme = document.documentElement.getAttribute('data-theme') === 'paper' ? 'paper' : 'dark';
let leftOpen = false;
let rightOpen = false;
let selectedEntity = null;
let uiThrottle = 0;

function showToast(key, params = {}) {
  const node = el('div', { className: 'toast', text: t(key, params) });
  toastRoot.appendChild(node);
  setTimeout(() => {
    node.remove();
  }, 3400);
}

const sim = await startWorld(showToast);
const soundscape = createSoundscape();
sim.onToast = (key, params) => showToast(key, params);
sim.onAudioChime = (kind) => soundscape.playDiscoveryChime(kind);

function applyTheme(theme) {
  currentTheme = theme === 'paper' ? 'paper' : 'dark';
  document.documentElement.setAttribute('data-theme', currentTheme);
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', currentTheme === 'paper' ? 'light' : 'dark');
  }
  try {
    localStorage.setItem('agora_theme', currentTheme);
  } catch {
    // Ignore storage issues
  }
  scene.setTheme(currentTheme);
  refreshHud(false);
}

const scene = new AgoraScene({
  canvas,
  speechLayer,
  sim,
  onSelectEntity: (entity) => {
    selectedEntity = entity;
    rightOpen = true;
    inspector.setSelectedEntity(entity);
    inspector.setOpen(true);
    speechFeed.setShiftedRight(true);
    refreshHud(false);
  },
});
scene.setTheme(currentTheme);

const chronicle = createChronicle({
  sim,
  onToast: showToast,
  onClose: () => {
    leftOpen = false;
    chronicle.setOpen(false);
    godTools.setShifted(false);
    refreshHud(false);
  },
});

const inspector = createInspector({
  onListen: id => speechFeed.focusCitizen(id),
  listeningTo: id => speechFeed.listeningTo(id),
  sim,
  scene,
  onSelectCitizen: (id) => {
    const entity = { kind: 'citizen', id };
    selectedEntity = entity;
    scene.setSelectedEntity(entity);
    inspector.setSelectedEntity(entity);
    rightOpen = true;
    inspector.setOpen(true);
    speechFeed.setShiftedRight(true);
    refreshHud(false);
  },
  onClose: () => {
    rightOpen = false;
    inspector.setOpen(false);
    speechFeed.setShiftedRight(false);
    refreshHud(false);
  },
  onToast: showToast,
});

function handleOpenPrompt() {
  openPromptModal({
    host: modalRoot,
    sim,
    onToast: showToast,
    onSubmitted: () => {
      leftOpen = true;
      if (window.innerWidth <= 768) {
        rightOpen = false;
        inspector.setOpen(false);
        speechFeed.setShiftedRight(false);
      }
      chronicle.setOpen(true);
      chronicle.setTab('inquiries');
      godTools.setShifted(true);
      refreshHud(false);
    },
    onClose: () => refreshHud(false),
  });
}

const godTools = createGodTools({
  sim,
  getSelectedCitizenId: () => (selectedEntity?.kind === 'citizen' ? selectedEntity.id : null),
  getLensMode: () => scene.lensMode,
  onSelectLens: (mode) => {
    scene.setLensMode(mode);
    refreshHud(false);
  },
  onOpenPrompt: handleOpenPrompt,
  onToast: showToast,
});

const speechFeed = createSpeechFeed({
  sim,
  onSelectCitizen: (id) => {
    const entity = { kind: 'citizen', id };
    selectedEntity = entity;
    scene.setSelectedEntity(entity);
    inspector.setSelectedEntity(entity);
    rightOpen = true;
    inspector.setOpen(true);
    speechFeed.setShiftedRight(true);
    refreshHud(false);
  },
});

const petitionBanner = createPetitionBanner({
  sim,
  onRespond: (petId, decision) => {
    sim.respondToPetition(petId, decision);
    showToast(decision === 'accept' ? 'petitions.acceptedToast' : 'petitions.ignoredToast');
    refreshHud(false);
  },
});

const atlas = createAtlas({ sim, scene, viewport: viewportRoot, onOpen: speechFeed.stop });
const topRail = createTopRail({
  atlasTab: atlas.tab,
  onOpenResearch: () => import('./research/dialog.js').then(({ openResearch }) =>
    openResearch({ host: modalRoot, sim, scene, speechFeed })
  ),
  sim,
  getTheme: () => currentTheme,
  getAudioEnabled: () => soundscape.isEnabled(),
  onToggleTheme: () => applyTheme(currentTheme === 'dark' ? 'paper' : 'dark'),
  onToggleAudio: () => {
    const next = !soundscape.isEnabled();
    soundscape.setEnabled(next);
    soundscape.update(sim.world);
    refreshHud(false);
  },
  onToggleChronicle: () => {
    leftOpen = !leftOpen;
    if (window.innerWidth <= 768 && leftOpen) {
      rightOpen = false;
      inspector.setOpen(false);
      speechFeed.setShiftedRight(false);
    }
    chronicle.setOpen(leftOpen);
    godTools.setShifted(leftOpen);
    refreshHud(false);
  },
  onToggleInspector: () => {
    rightOpen = !rightOpen;
    if (window.innerWidth <= 768 && rightOpen) {
      leftOpen = false;
      chronicle.setOpen(false);
      godTools.setShifted(false);
    }
    inspector.setOpen(rightOpen);
    speechFeed.setShiftedRight(rightOpen);
    refreshHud(false);
  },
  onOpenParams: () => {
    openParamsModal({
      host: modalRoot,
      sim,
      onToast: showToast,
      onClose: () => refreshHud(false),
    });
  },
  onOpenPrompt: handleOpenPrompt,
  onOpenLlm: () => {
    openLlmModal({
      host: modalRoot,
      sim,
      onClose: () => refreshHud(false),
    });
  },
  onOpenSave: () => {
    openSaveModal({
      host: modalRoot,
      sim,
      onToast: showToast,
      onAfterChange: () => {
        selectedEntity = null;
        scene.setSelectedEntity(null);
        scene.setFollowCitizen(null);
        inspector.setSelectedEntity(null);
        refreshHud(true);
      },
      onClose: () => refreshHud(false),
    });
  },
});

hudRoot.appendChild(topRail.root);
if (sim.clock.mode==='replica') {
  setInterval(()=>topRail.update({leftOpen,rightOpen}),1000);
}
hudRoot.appendChild(petitionBanner.root);
hudRoot.appendChild(chronicle.root);
hudRoot.appendChild(inspector.root);
hudRoot.appendChild(godTools.root);
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--tools-h', godTools.root.offsetHeight + 'px');
}).observe(godTools.root);
hudRoot.appendChild(speechFeed.root);

function refreshHud(forceInspector = false) {
  viewportRoot.setAttribute('aria-label', t('meta.viewportAria'));
  atlas.render();
  canvasHint.textContent = t('hint.controls');
  canvasHint.classList.toggle('hidden', leftOpen || rightOpen);
  topRail.update({ leftOpen, rightOpen });
  if (!sim.clock.shared) petitionBanner.render();
  godTools.render();
  speechFeed.render();
  if (leftOpen) chronicle.render();
  if (rightOpen) inspector.render(forceInspector);
}

scene.onSimStepped = () => {
  uiThrottle += 1;
  if (uiThrottle % 2 === 0) atlas.render();
  soundscape.update(sim.world);
  if (uiThrottle % 4 === 0 || sim.clock.shared) {
    topRail.update({ leftOpen, rightOpen });
    if (!sim.clock.shared) petitionBanner.render();
    godTools.updateStocks();
    speechFeed.render();
  }
  if (uiThrottle % 10 === 0 || sim.clock.shared) {
    if (leftOpen) chronicle.render();
    if (rightOpen) inspector.render(false);
  }
};

sim.onChange((reason) => {
  if (['visit','reset','load'].includes(reason)) {
    selectedEntity = null;
    rightOpen = leftOpen = false;
    inspector.setOpen(false);
    inspector.setSelectedEntity(null);
    chronicle.setOpen(false);
    godTools.setShifted(false);
    speechFeed.setShiftedRight(false);
    scene.setSelectedEntity(null);
    scene.resetCamera();
    atlas.close();
  }
  if (reason === 'time' && sim.paused) speechFeed.stop();
  if (reason === 'chat' || reason === 'llm') {
    if (rightOpen) inspector.render(false);
    speechFeed.render();
    topRail.update({ leftOpen, rightOpen });
  } else {
    refreshHud(reason === 'reset' || reason === 'load');
  }
});

onLangChange(() => {
  speechFeed.stop();
  refreshHud(true);
});

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  const tag = e.target?.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
    return;
  }
  if (sim.replaying || modalRoot.childElementCount > 0) return;

  if (sim.clock.shared && ['Space','Digit1','Digit2','Digit3','Digit4','Digit5','KeyP','KeyT'].includes(e.code)) return;
  if (e.key === 'Escape' && atlas.open) return atlas.close();
  if (e.key === 'Escape' && scene.followCitizenId) {
    scene.setFollowCitizen(null);
    showToast('toasts.followOff');
    if (rightOpen) inspector.render(true);
    return;
  }
  if (e.code === 'KeyG' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) return atlas.toggle();
  if (e.code === 'Space' && tag === 'button') return;
  if (atlas.open && !['Space','Digit1','Digit2','Digit3','Digit4','Digit5'].includes(e.code)) return;
  if (e.code === 'Space') {
    e.preventDefault();
    sim.setPaused(!sim.paused);
    showToast(sim.paused ? 'toasts.paused' : 'toasts.resumed');
  } else if (e.key === '1') {
    sim.setSpeed(1);
  } else if (e.key === '2') {
    sim.setSpeed(2);
  } else if (e.key === '3') {
    sim.setSpeed(5);
  } else if (e.key === '4') {
    sim.setSpeed(10);
  } else if (e.key === '5') {
    sim.setSpeed(25);
  } else if (e.key === 'p' || e.key === 'P') {
    openParamsModal({
      host: modalRoot,
      sim,
      onToast: showToast,
      onClose: () => refreshHud(false),
    });
  } else if (e.key === 't' || e.key === 'T') {
    handleOpenPrompt();
  } else if (e.key === 'l' || e.key === 'L') {
    const order = ['world', 'social', 'epistemic', 'ecology', 'wealth'];
    const next = order[(order.indexOf(scene.lensMode) + 1) % order.length];
    scene.setLensMode(next);
    showToast('lab.lensToast', { lens: t(`lenses.${next}`) });
    refreshHud(false);
  } else if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    scene.toggleTransit();
  } else if (e.key === 'c' || e.key === 'C') {
    if (window.innerWidth <= 768) {
      leftOpen = false;
      chronicle.setOpen(false);
      godTools.setShifted(false);
    }
    rightOpen = true;
    inspector.openDirectory();
    speechFeed.setShiftedRight(true);
    refreshHud(false);
  } else if (e.key === 'r' || e.key === 'R') {
    scene.resetCamera();
    showToast('toasts.camReset');
  } else if (e.key === 'f' || e.key === 'F') {
    if (selectedEntity?.kind === 'citizen') {
      if (scene.followCitizenId === selectedEntity.id) {
        scene.setFollowCitizen(null);
        showToast('toasts.followOff');
      } else {
        scene.setFollowCitizen(selectedEntity.id);
        const c = sim.citizens.find((item) => item.id === selectedEntity.id);
        showToast('toasts.followOn', { name: c ? c.name : '' });
      }
      if (rightOpen) inspector.render(true);
    } else {
      const top = sim.citizens.filter((c) => c.alive).sort((a, b) => (b.iq || 0) - (a.iq || 0))[0];
      if (top) {
        const entity = { kind: 'citizen', id: top.id };
        selectedEntity = entity;
        scene.setSelectedEntity(entity);
        scene.setFollowCitizen(top.id);
        inspector.setSelectedEntity(entity);
        rightOpen = true;
        inspector.setOpen(true);
        speechFeed.setShiftedRight(true);
        showToast('toasts.followOn', { name: top.name });
        refreshHud(false);
      }
    }
  }
});

// Initial render
refreshHud(true);

window.__AGORA_DEBUG__ = {
  getSnapshot: () => ({
    clock: { ...sim.clock }, seed:sim.seed,
    city: SITES[sim.index].name,
    globalPopulation: sim.population,
    atlas: atlas.open,
    lab: sim.world.lab,
    transfers: sim.events.length,
    lang: getLang(),
    theme: currentTheme,
    era: sim.era,
    year: sim.world.year,
    day: sim.world.day,
    season: sim.world.season,
    temperature: sim.world.temperature,
    lensMode: scene.lensMode,
    activeDecree: sim.culture?.activeDecree?.id || null,
    memeCount: sim.culture?.memes?.length || 0,
    experimentCount: sim.experiments?.length || 0,
    wildlifeCount: (sim.world.wildlife?.birds?.length || 0) + (sim.world.wildlife?.deer?.length || 0),
    telemetrySamples: sim.telemetry?.history?.length || 0,
    gdp: sim.society?.gdp ?? 100,
    gini: sim.society?.gini ?? 0.34,
    inflation: sim.society?.inflation ?? 2.8,
    publicDebt: sim.society?.publicDebt ?? 0,
    computeLoad: sim.society?.computeLoad ?? 24,
    dependencyRatio: sim.society?.dependencyRatio ?? 0.25,
    externalDemand: sim.society?.externalDemand ?? 100,
    falsePositiveAlarms: sim.society?.falsePositiveAlarms ?? 0,
    boycottActive: Boolean(sim.society?.boycottActive),
    openPetitionCount: (sim.society?.petitions || []).filter((p) => p.status === 'open').length,
    liveSpeechCount: (sim.liveSpeechLog || []).length,
    co2Ppm: sim.society?.co2Ppm ?? 425,
    polarization: sim.society?.polarization ?? 34,
    meanIq: sim.society?.meanIq ?? 142,
    unrest: sim.society?.unrest ?? 12,
    lawCount: Object.values(sim.society?.laws || {}).filter(Boolean).length,
    startupCount: sim.society?.startups?.length || 0,
    inquiriesTotal: (sim.inquiries || []).length,
    customInquiriesCount: (sim.inquiries || []).filter((q) => q.isCustom).length,
    inquiriesSolved: (sim.inquiries || []).filter((q) => q.status === 'provisional' || q.status === 'solved').length,
    refutationsCount: (sim.inquiries || []).filter((q) => q.status === 'refuted').length,
    creationsCount: (sim.creations || []).length,
    meanEvolution: (() => {
      const liv = sim.citizens.filter((c) => c.alive);
      if (liv.length === 0) return 1;
      return Math.round((liv.reduce((acc, c) => acc + (c.evolutionLevel || 1), 0) / liv.length) * 100) / 100;
    })(),
    meanSuspicion: (() => {
      const liv = sim.citizens.filter((c) => c.alive);
      if (liv.length === 0) return 0;
      return Math.round((liv.reduce((acc, c) => acc + (c.epistemic?.simulationSuspicion || 0), 0) / liv.length) * 100) / 100;
    })(),
    simulationVeil: sim.worldParams?.simulationVeil ?? 90,
    nocturnalActiveCount: sim.citizens.filter((c) => c.alive && c.chronotype === 'nocturnal' && c.currentAction !== 'rest' && c.currentAction !== 'idle').length,
    worldParams: { ...(sim.worldParams || {}) },
    tick: sim.tick,
    simTime: sim.simTime,
    paused: sim.paused,
    speed: sim.speed,
    weather: sim.world.weather,
    livingCount: sim.getLivingCount(),
    discoveries: sim.getDiscoveryCount(),
    buildings: sim.buildings.length,
    monoliths: sim.world.monoliths.length,
    archiveCount: sim.archive.length,
    selectedEntity,
    citizensSample: sim.citizens.slice(0, 5).map((c) => ({
      id: c.id,
      name: c.name,
      x: Math.round(c.x * 100) / 100,
      z: Math.round(c.z * 100) / 100,
      action: c.currentAction, intent:c.intent?.kind,
      iq: c.iq,
      ideology: c.ideology,
      suspicion: c.epistemic.simulationSuspicion,
      anomalies: c.epistemic.anomalyCount,
    })),
  }),
  getCitizenScreenPos: (index = 0) => scene.getCitizenScreenPos(index),
  triggerTestPetition: () => {
    if (sim.limitTick) return null;
    const existing = (sim.society?.petitions || []).find((pt) => pt.status === 'open');
    const p = existing || maybeEmitPetition(sim, true);
    refreshHud(false);
    return p;
  },
  injectTestPrompt: (opts) => {
    const q = sim.injectCustomPrompt(opts);
    refreshHud(false);
    return q;
  },
};
