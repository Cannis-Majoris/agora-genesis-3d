import '../styles/main.css';
import '../styles/studio.css';
import '../styles/research.css';
import { initLang } from '../i18n/index.js';
import { SITES, foundCity } from '../sim/planet.js';
import { openResearch } from './dialog.js';

export function start(mode) {
  initLang();
  const cities = SITES.map((_,i) => foundCity(20261228,i));
  openResearch({
    host: document.getElementById('modal-root'),
    sim: { cities, index:0 },
    initial:mode,
    onClose:() => {
      const url = new URL(location.href);
      url.searchParams.delete('lab');
      location.assign(url.href);
    },
  });
}
