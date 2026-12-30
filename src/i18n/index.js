import { fr } from './fr.js';
import { en } from './en.js';

const DICTS = { fr, en };
let currentLang = 'en';
const listeners = new Set();

function resolvePath(obj, key) {
  if (!key || typeof key !== 'string') return undefined;
  const parts = key.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length; i += 1) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[parts[i]];
  }
  return cur;
}

export function getLang() {
  return currentLang;
}

export function setLang(lang) {
  const next = lang === 'fr' ? 'fr' : 'en';
  if (next === currentLang) return;
  currentLang = next;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
    document.title = t('meta.title');
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('agora_lang', next);
    }
  } catch {
    // Ignore storage quota / privacy failures
  }
  for (const fn of listeners) {
    fn(currentLang);
  }
}

export function initLang() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('agora_lang');
      if (saved === 'fr' || saved === 'en') {
        currentLang = saved;
      }
    }
  } catch {
    currentLang = 'en';
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = currentLang;
    document.title = t('meta.title');
  }
}

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function formatTemplate(str, params) {
  if (!params || typeof str !== 'string') return str;
  return str.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k) => {
    const val = params[k];
    if (val === undefined || val === null) return '';
    return String(val);
  });
}

export function t(key, params) {
  const dict = DICTS[currentLang] || en;
  let val = resolvePath(dict, key);
  if (val === undefined) {
    val = resolvePath(en, key);
  }
  if (typeof val !== 'string') {
    return key;
  }
  return formatTemplate(val, params);
}

export function tRaw(key) {
  const dict = DICTS[currentLang] || en;
  const val = resolvePath(dict, key);
  if (val !== undefined) return val;
  return resolvePath(en, key);
}

export function translateRichEntry(entry) {
  if (!entry) return '';
  if (entry.bi && typeof entry.bi === 'object') {
    return String(entry.bi[currentLang] || entry.bi.en || entry.bi.fr || '');
  }
  if (entry.rawText) return String(entry.rawText);
  if (!entry.key) return '';
  const params = { ...(entry.params || {}) };
  if (params.observerKey) params.name = t(`common.${params.observerKey}`);
  if (params.techKey) params.tech = t(`tech.${params.techKey}.name`);
  if (params.buildingKey) params.building = t(`buildings.${params.buildingKey}`);
  if (params.resKey) params.res = t(`resources.${params.resKey}`);
  if (params.typeKey) params.type = t(`resources.${params.typeKey}`);
  if (params.skillKey) params.skill = t(`skills.${params.skillKey}`);
  if (params.weatherKey) params.weather = t(`weather.${params.weatherKey}`);
  if (params.f1Key) params.f1 = t(`factions.${params.f1Key}`);
  if (params.f2Key) params.f2 = t(`factions.${params.f2Key}`);
  if (params.factionKey) params.faction = t(`factions.${params.factionKey}`);
  if (params.actionKey) params.action = t(`actions.${params.actionKey}`);
  if (params.seasonKey) params.season = t(`seasons.${params.seasonKey}`);
  if (params.decreeKey) params.decree = t(`decrees.${params.decreeKey}.name`);
  if (params.eventKey) params.event = t(`civicEvents.${params.eventKey}.name`);
  if (params.ideologyKey) params.ideology = t(`ideologies.${params.ideologyKey}`);
  if (params.lawKey) params.law = t(`laws.${params.lawKey}`);
  if (params.shockKey) params.shock = t(`params.shocks.${params.shockKey}.name`);
  if (params.experimentKey) params.experiment = t(`experiments.${params.experimentKey}.name`);
  if (params.topic) params.inquiry = params.topic;
  else if (params.inquiryKey === 'custom_prompt') params.inquiry = t('inquiries.customBadge');
  else if (params.inquiryKey) params.inquiry = t(`inquiries.items.${params.inquiryKey}.title`);
  if (params.domainKey) params.domain = t(`inquiries.domains.${params.domainKey}`);
  if (params.kindKey) params.kind = t(`petitions.kinds.${params.kindKey}.title`);
  if (params.protocolKey) params.protocol = t(`petitions.protocols.${params.protocolKey}`);
  if (params.ambitionKey) params.ambition = t(`ambitions.${params.ambitionKey}`);
  if (params.rawMeme) params.meme = params.rawMeme;
  else if (params.memeKey) params.meme = t(`memes.${params.memeKey}.name`);
  if (params.lineKey) params.line = t(`sim.debateLines.${params.lineKey}`);
  if (params.eraNum) params.name = t(`eras.${params.eraNum}.name`);
  if (params.lostCount > 0) {
    params.lost = t('sim.deathLostNote', { n: params.lostCount });
  } else if (params.lostCount === 0) {
    params.lost = t('sim.deathSafeNote');
  }
  return t(entry.key, params);
}

export { fr, en };
