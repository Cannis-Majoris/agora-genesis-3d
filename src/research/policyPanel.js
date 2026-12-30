import { el } from '../ui/dom.js';
import { t } from '../i18n/index.js';
import { PARAM_MAP } from '../sim/worldParams.js';
import { SITES } from '../sim/planet.js';
import { policies,policyDefaults,policyRows } from './policy.js';
import { say, node, number, note, row, box, button, card, cards, chart, table, slider, field, select, outputs } from './widgets.js';

export function policyPanel(sim) {
  const panel=el('div',{className:'rl-workspace'});
  const side=el('aside',{className:'rl-side'});
  const report=el('div',{className:'rl-report'});
  const seats=sim.cities.map(c => ({params:{...c.worldParams},cap:c.popCap}));
  const cfg={ ...policyDefaults, site:sim.index };
  let worker, result, plot, metric='unemployment';
  const siteName = () => SITES[cfg.site].name;
  const label = key => t('params.items.'+key+'.name');
  const current = () => seats[cfg.site].params[cfg.key];
  const format = x => number(x,2)+' '+PARAM_MAP[cfg.key].unit;
  const parameter = el('div');
  const status=el('div',{role:'status',className:'rl-note'});
  const run = button(say('begin'),start,'rl-run','active');
  const cancel = button(say('cancel'),() => { stop(); status.textContent=''; },'rl-cancel');
  const progress=el('progress',{'aria-label':say('pairs')});
  const seed = el('input',{id:'rl-seed',type:'number',step:1,min:1,max:1000000000,required:true,value:cfg.seed,
    onInput:() => {cfg.seed=seed.valueAsNumber; invalidate();}});
  const labels = keys => Object.fromEntries(keys.map(k => [k,label(k)]));
  const choices = values => Object.fromEntries(values.map(v => [v,v]));
  const site = select('rl-city',Object.fromEntries(SITES.map((s,i) => [i,s.name])),cfg.site,
    value => {cfg.site=Number(value); configure();});
  const key = select('rl-key',labels(Object.keys(policies)),cfg.key,
    value => {cfg.key=value; cfg.value=policies[value]; configure();});
  const pairs = select('rl-pairs',choices([4,8,16,32,64]),cfg.pairs,
    value => {cfg.pairs=Number(value); invalidate();});
  const ticks = select('rl-ticks',choices([160,320,640,960,1920]),cfg.ticks,
    value => {cfg.ticks=Number(value); invalidate();});
  side.append(node('h3',say('settings')),field(t('atlas.city'),site),field(say('policy'),key),parameter,
    field(say('pairs'),pairs),field(say('ticks'),ticks),field(say('seed'),seed),run,cancel,progress,status,note(say('recipe')));
  panel.append(side,report);

  function configure() {
    const def=PARAM_MAP[cfg.key];
    parameter.replaceChildren(row(node('span',say('control')),node('b',format(current()))),
      slider('rl-value',say('variant'),[def.min,def.max,def.step],cfg.value,def.unit,
        v => {cfg.value=v; invalidate();}));
    invalidate();
  }
  function stop() {
    worker?.terminate();
    worker=null;
    run.disabled=false;
    cancel.hidden=progress.hidden=true;
  }
  function intro() {
    return [node('div',say('site',{name:siteName()}),'rl-meta'),node('h2',say('experiment')),
      note(say('model')),node('p',say('remove'),'rl-caution')];
  }
  function invalidate() {
    stop();
    plot?.dispose();
    result=null;
    status.textContent=current()===cfg.value ? say('equal') : '';
    report.replaceChildren(...intro(),
      box(node('h3',label(cfg.key)),row(card(say('control'),format(current()),siteName()),
        card(say('variant'),format(cfg.value),siteName())),note(t('params.items.'+cfg.key+'.desc')),note(say('noResult'))));
  }
  function fail() {
    stop();
    status.textContent=say('failure');
  }
  function start() {
    if (!seed.reportValidity()) return;
    invalidate();
    progress.max=cfg.pairs;
    progress.value=0;
    run.disabled=true;
    progress.hidden=cancel.hidden=false;
    status.textContent=say('progress',{n:0,total:cfg.pairs});
    try {
      const job = new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
      worker=job;
      job.onerror=() => { if (worker===job) fail(); };
      job.onmessage=({data}) => {
        if (worker!==job) return;
        if (data.error) return fail();
        if (data.result) {
          stop();
          result=data.result;
          render();
          if (!panel.hidden && window.innerWidth<=800) report.scrollIntoView({block:'start'});
        } else {
          progress.value=data.completed;
          status.textContent=say('progress',{n:data.completed,total:cfg.pairs});
        }
      };
      job.postMessage({...cfg,...seats[cfg.site]});
    } catch { fail(); }
  }

  function render() {
    plot?.dispose();
    const end=result.series.at(-1), keys=Object.keys(end).filter(k=>k!=='t');
    const digits=k=>k==='gini' ? 4:2;
    const fmt=(n,k=metric)=>number(n,digits(k));
    const rec=end[metric];
    const menu=select('rl-metric',Object.fromEntries(keys.map(k=>[k,say(k)])),metric,
      value=>{metric=value; render(); report.querySelector('select').focus({preventScroll:true});});
    plot=chart(say('means'),[say('control'),say('variant')],
      result.series.map(p=>({label:say('tick')+' '+p.t,a:p[metric].a,b:p[metric].b})),digits(metric));
    const download=outputs('policy',()=>({type:'policy',result}),()=>policyRows(result));
    report.replaceChildren(...intro(),row(node('h3',label(cfg.key)+'  ·  '+format(current())+' → '+format(cfg.value)),download),
      row(menu,node('b',cfg.pairs+' × '+cfg.ticks+' · '+say('seed')+' '+cfg.seed,'rl-meta')),
      cards(card(say('control'),fmt(rec.a),say(metric)),card(say('variant'),fmt(rec.b),say(metric)),
        card(say('gap'),fmt(rec.delta),'P10 – P90   '+fmt(rec.low)+' / '+fmt(rec.high))),
      box(plot.shell,note(say('direction',rec))),
      box(node('h3',say('endpoints')),table([say('metric'),'A','B','B − A','P10','P90'],
        keys.map(k=>[say(k),...['a','b','delta','low','high'].map(field=>fmt(end[k][field],k))])),
        note(say('spreadNote'))));
  }
  configure();
  return {panel,dispose(){stop(); plot?.dispose();}};
}
