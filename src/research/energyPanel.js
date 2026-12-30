import { el } from '../ui/dom.js';
import { say, node, number, note, row, box, button, card, cards, chart, table, slider, fileLink, outputs, select } from './widgets.js';
import { energyDefaults, controls, parseSeries, energyStudy, source, header } from './energy.js';

export function energyPanel() {
  let config = {...energyDefaults}, data, custom=false, plot, mode='residual', task=0, frame;
  const panel = el('div',{className:'rl-workspace'});
  const side = el('aside',{className:'rl-side'});
  const report = el('div',{className:'rl-report'});
  const knobs = el('div'), label = node('strong',say('loading'));
  const error = el('p',{role:'alert',className:'rl-error'});
  const restore = button(say('example'),() => read(), 'rl-restore');
  restore.hidden=true;
  const file=el('input',{type:'file',accept:'.csv,text/csv',hidden:true,id:'rl-upload',
    onChange:() => { if (file.files[0]) read(file.files[0]); file.value=''; }});
  const dataBox = box(node('h3',say('data')),label,
    row(button(say('loadFile'),() => file.click(),'rl-import'),fileLink(say('original'),'/research/germany.csv','germany.csv')),
    file,restore,error,el('details',{},[node('summary',say('format')),note(say('fileHelp')),node('code',header)]));
  const reset = button(say('reset'),() => { config={...energyDefaults}; inputs(); render(); },'rl-reset');
  side.append(dataBox,row(node('h3',say('settings')),reset),knobs,note(say('scale')));
  panel.append(side,report);
  function inputs() {
    knobs.replaceChildren(...Object.entries(controls).map(([k,bounds]) =>
      slider('rl-'+k,say(k),bounds,config[k],k==='hours' ? ' h':' %',v => {
        config[k]=v;
        cancelAnimationFrame(frame);
        frame=requestAnimationFrame(render);
      })));
  }

  async function read(local) {
    const id=++task;
    error.textContent='';
    try {
      if (local?.size>1000000) throw Error('size');
      const response = local || await fetch('/research/germany.csv');
      if (!local && !response.ok) throw Error('unavailable');
      const next = parseSeries(await response.text());
      if (id!==task) return;
      energyStudy(next, config);
      data=next;
      custom=Boolean(local);
      label.textContent=say(custom?'personal':'germany')+' · '+data.length+' '+say('days');
      restore.hidden=!custom;
      render();
    } catch (e) {
      if (id!==task) return;
      const [code,line]=e.message.split('/');
      error.textContent=say(['size','length','header','date','value','generation'].includes(code)?code:'unavailable',{line});
      if (!data) { label.textContent=say('unavailable'); restore.hidden=false; }
    }
  }

  function render() {
    if (!data) return;
    plot?.dispose();
    const result = energyStudy(data,config);
    const { a,b,train,test,days,model,best,forecast }=result;
    const download = outputs('energy',() => ({
      type:'energy', result, source:custom ? { title:'user-csv' }:source, input:data,
    }),() => days);
    const choose = select('rl-chart-mode',{residual:say('residual'),forecast:say('testing')},mode,
      value => { mode=value; render(); report.querySelector('select').focus({preventScroll:true}); });
    plot = mode==='residual'
      ? chart(say('profile')+' · GWh',[say('baseline'),say('scenario')],days.map(d => ({label:d.date,a:d.baseline,b:d.residual})))
      : chart(say('profile')+' · GWh',[say('demand'),say('forecast')],days.map(d => ({label:d.date,a:d.demand,b:d.forecast})));

    const tryMix = button(say('apply'),() => { config.windShare=best.windShare; inputs(); render(); },'rl-apply');
    const total = n => a.residual>=1000 ? number(n/1000,2)+' TWh' : number(n,3)+' GWh';
    const cols = [say('metric'),say('baseline'),say('scenario'),'Δ'];
    const stats = ['coverage','residual','p95','worst','spill','loss','delivered','end'].map(k => [
      say(k)+(k==='coverage'?' (%)':' (GWh)'),number(a[k]),number(b[k]),number(b[k]-a[k]),
    ]);
    const citation = custom ? note(say('personal')+' · '+data.length+' '+say('days')) :
      row(fileLink(source.title,source.url),fileLink('J. Walker · CSV',source.daily),fileLink('NOTICE','/research/NOTICE.txt'));
    const details = el('details',{},[
      node('summary',say('months')),
      note(say('monthlyNote')),
      table([say('month'),say('days'),say('baseline'),say('scenario'),say('selected'),say('coverage')],result.months.map(m => [
        m.month,m.count,number(m.baseline),number(m.residual),number(m.selected),number(m.coverage)+' %',
      ])),
    ]);
    const timing = node('div',say(custom?'personal':'germany')+'    /    '+say('fit')+'  '+train.join(' → ')+'     /     '+say('evaluation')+'  '+test.join(' → '),'rl-meta');
    report.replaceChildren(
      timing,row(node('h2',say('question')),download),note(say('energyNote')),
      cards(card(say('coverage'),number(b.coverage)+' %',say('baseline')+' '+number(a.coverage)+' %'),
        card(say('residual'),total(b.residual),say('baseline')+' '+total(a.residual)),
        card(say('p95')+' · GWh',number(b.p95),say('baseline')+' '+number(a.p95))),
      box(row(choose,node('span',mode==='residual' ? say('dayPeak',{date:result.worstDay}) : say('evaluation')+' · '+test.join(' → '),'rl-note')),plot.shell,
        note(mode==='residual' ? say('p95Note'):say('forecastNote',{mae:number(forecast.mae),naive:number(forecast.naive)}))),
      node('p',say('limit'),'rl-caution'),
      el('div',{className:'rl-pair'},[
        box(node('h3',say('mix')),note(config.addition ? say('choice',{share:best.windShare,
          test:number(result.selected.p95),user:number(b.p95)}) : say('noExtra')),
          ...(config.addition && config.windShare!==best.windShare ? [
            note(say('tradeoff',{best:number(result.selected.residual),user:number(b.residual)})), tryMix,
          ] : [])),
        box(node('h3',say('testing')),note(say('forecastNote',{mae:number(forecast.mae),naive:number(forecast.naive)})))]),
      box(details),
      box(node('h3',say('source')),citation,note(say('sizing',{wind:number(model.wind,2),
        solar:number(model.solar,2),cap:number(model.capacity)})),table(cols,stats)));
  }
  inputs();
  read();
  return {panel,dispose(){ task++; cancelAnimationFrame(frame); plot?.dispose(); }};
}
