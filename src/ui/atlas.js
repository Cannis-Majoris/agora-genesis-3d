import { el } from './dom.js';
import { t, getLang } from '../i18n/index.js';
import { SITES } from '../sim/planet.js';
import { createOrbit } from '../render/orbit.js';

function localTime(world) {
  const minutes = Math.floor((world.dayProgress * 24 + 6) % 24 * 60);
  return [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2,'0')).join(':');
}

export function createAtlas({ sim, scene, viewport, onOpen }) {
  let selected = sim.index, open = false, orbit, last = '';
  const tab = el('button', { type:'button', id:'btn-atlas', className:'btn', onClick:toggle });
  const title = el('h2');
  const summary = el('div',{className:'atlas-summary'});
  const hint = el('div',{className:'atlas-hint'});
  const back = el('button',{className:'btn', type:'button', onClick:close});
  const enter = el('button',{id:'btn-enter-city', type:'button', className:'btn active',
    onClick:() => { sim.visit(selected); close(); }});
  function pick(i) {
    selected = i;
    orbit.focus(i, scene.reducedMotion);
    render();
  }
  const pins = SITES.map((s,i) => el('button', {
    className:'atlas-pin', type:'button', text:s.name, onClick:() => pick(i),
  }));
  const places = SITES.map((s,i) => el('button', {
    className:'place', type:'button', id:'site-'+i, onClick:() => pick(i),
  },[el('b',{text:s.name}),el('span')]));
  const details = el('div',{className:'atlas-details'});
  const panel = el('aside',{className:'atlas-panel scroller'},[
    el('div',{className:'atlas-heading'},[title,back]),summary,
    el('div',{className:'places'},places),enter,details,
  ]);
  const root = el('div',{className:'atlas',hidden:true},[hint,...pins,panel]);
  viewport.append(root);
  function close() {
    if (!open) return;
    open = false;
    orbit.controls.enabled = false;
    scene.atlasFrame = null;
    scene.poses = new WeakMap();
    scene.controls.enabled = true;
    root.hidden = true;
    document.body.classList.remove('in-orbit');
    tab.focus();
    render();
  }
  function toggle() {
    if (open) return close();
    open = true;
    onOpen?.();
    selected = sim.index;
    root.hidden = false;
    document.body.classList.add('in-orbit');
    scene.controls.enabled = false;
    orbit ??= createOrbit(scene.renderer, scene.canvas, sim);
    orbit.controls.enabled = true;
    orbit.focus(selected,true);
    scene.atlasFrame = dt => orbit.draw(dt,pins,panel);
    back.focus();
    last = '';
    render();
  }
  function render() {
    tab.textContent = (open ? t('atlas.city') : t('atlas.planet')) + '  /  ' +
      (open ? SITES[sim.index].name : sim.population);
    tab.setAttribute('aria-pressed',String(open));
    if (!open) return;
    const sig = [sim.tick,selected,getLang(),sim.index].join('/');
    if (last === sig) return;
    last = sig;
    title.textContent = t('atlas.title');
    back.textContent = t('atlas.back');
    hint.textContent = t('atlas.drag');
    const metric = (key,n) => el('div',{},[el('strong',{text:n}),el('span',{text:t('atlas.'+key)})]);
    const totalMigrations = sim.cities.reduce((sum, c) => sum + (c.telemetry?.totalMigrationsIn || 0), 0);
    summary.replaceChildren(
      metric('people',sim.population),
      metric('cities',SITES.length),
      metric('migrations',totalMigrations),
      metric('works',sim.cities.reduce((sum,c) => sum + c.creations.length,0))
    );
    sim.cities.forEach((c,i) => {
      places[i].lastChild.textContent = c.getLivingCount() + ' · ' + localTime(c.world) + ' · ' + Math.round(c.world.temperature) + '°';
      pins[i].setAttribute('aria-pressed', String(i===selected));
      places[i].setAttribute('aria-pressed', String(i===selected));
    });
    const city = sim.cities[selected];
    const site = SITES[selected];
    const lab = city.world.lab;
    enter.textContent = t('atlas.enter') + '  /  ' + site.name + '  →';
    const rows = sim.events.filter(e => e.to === selected || e.from === selected).slice(0,6);
    const line = (left,right) => el('div',{className:'atlas-row'},[el('span',{text:left}),el('strong',{text:right})]);
    const heading = key => el('h3',{text:t('atlas.'+key)});
    const pct = n => n.toFixed(1)+'%';
    const meter = (key,value) => el('div',{className:'atlas-meter'},[
      line(t('atlas.'+key),pct(value)), el('progress',{value:String(value),max:'100','aria-label':t('atlas.'+key)})]);
    details.replaceChildren(
      line(site.lat+'° / '+site.lon+'°',t('seasons.'+city.world.season)+' · '+t('weather.'+city.world.weather)),
      line(t('lab.gdp')+' · '+t('lab.unrest'),Math.round(city.society?.gdp ?? 100)+' · '+Math.round(city.society?.unrest ?? 12)+'%'),
      line(t('atlas.science'),city.inquiries.length),line(t('atlas.tech'),city.getDiscoveryCount()),
      line(t('atlas.works'),city.creations.length),
      heading('lab'),el('p',{text:t('atlas.scenario')}),
      meter('start',lab.initial),meter('now',lab.score),
      line(t('atlas.grid'),lab.plan.join(' / ')),
      line(t('atlas.trials')+' · '+t('atlas.accepted'),lab.trials+' / '+lab.accepted),
      ...(lab.author ? [line(t('atlas.author'),lab.author)] : []),
      heading('flow'),
      ...(rows.length ? rows.map(e => line(SITES[e.from].name+' → '+SITES[e.to].name,
        e.kind === 'migration'
          ? t('atlas.migrationFlow', { name: e.migrant || '', vocation: e.vocation ? t('vocations.'+e.vocation) : '' })
          : [e.amount ? (e.to === selected ? '+' : '−')+e.amount+' '+t('resources.'+e.resource) : '',e.tech ? t('tech.'+e.tech+'.name') : ''].filter(Boolean).join(' · ')))
        : [el('p',{text:t('atlas.empty')})]),
      heading('history'),
      ...lab.history.slice(0,5).map(r => line(r.name+' · '+r.candidate.join('/'),
        pct(r.validation)+' · '+t(r.accepted ? 'atlas.adopt' : 'atlas.reject'))),
    );
  }
  return { tab, render, close, toggle, get open() { return open; } };
}
