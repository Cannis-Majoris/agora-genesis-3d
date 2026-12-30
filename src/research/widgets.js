import { el } from '../ui/dom.js';
import { t, getLang } from '../i18n/index.js';
import { csv } from './stats.js';

export const say = (key,params) => t('research.'+key,params);
export const number = (value,digits=1) => value.toLocaleString(getLang(),{maximumFractionDigits:digits});
export const node = (tag,text,className) => el(tag,{text,className});
export const note = text => node('p',text,'rl-note');
export const row = (...children) => el('div',{className:'rl-row'},children);
export const box = (...children) => el('section',{className:'rl-box'},children);
export const button = (text,onClick,id,className='') => el('button',{id,text,onClick,type:'button',className:'btn '+className});
export const fileLink = (text,href,download) => el('a',{text,href,download,target:'_blank',rel:'noopener noreferrer'});
export const card = (title,value,sub) => el('div',{className:'rl-card'},[
  node('span',title),node('strong',value),node('small',sub),
]);
export const cards = (...children) => el('div',{className:'rl-cards'},children);

export function field(text,control) {
  return el('label',{className:'rl-field'},[node('span',text),control]);
}

export function select(id,options,current,onChange) {
  const menu = el('select',{id,onChange:() => onChange(menu.value)},
    Object.entries(options).map(([k,v]) => el('option',{value:k,text:v})));
  menu.value = String(current);
  return menu;
}

export function slider(id,text,[min,max,step],value,unit,change) {
  const output = node('b',number(value,2)+unit);
  const input = el('input',{id,type:'range',min,max,step,value,'aria-label':text,
    onInput:() => {
      output.textContent = number(input.valueAsNumber,2)+unit;
      change(input.valueAsNumber);
    },
  });
  return el('label',{className:'rl-slider'},[row(node('span',text),output),input]);
}

export function table(head,rows) {
  const tr = (values,tag) => el('tr',{},values.map((text,i) => el(tag==='th'||i===0 ? 'th':'td',
    {text,scope:tag==='th' ? 'col' : i===0 ? 'row':null})));
  return el('div',{className:'rl-table'},[el('table',{},[
    el('thead',{},[tr(head,'th')]),el('tbody',{},rows.map(values => tr(values,'td'))),
  ])]);
}

function download(name,data,type) {
  const url = URL.createObjectURL(new Blob([data],{type}));
  el('a',{href:url,download:name}).click();
  setTimeout(() => URL.revokeObjectURL(url),2000);
}

export function outputs(type,report,rows) {
  return row(
    button(say('export'),() => download('agora-'+type+'.csv',csv(rows()),'text/csv;charset=utf-8'),'rl-'+type+'-csv'),
    button(say('manifest'),() => download('agora-'+type+'.json',JSON.stringify(report(),null,2),'application/json'),'rl-'+type+'-json')
  );
}

// Canvas plot with a native keyboard-accessible scrubber and exact values.
export function chart(title,labels,points,digits=1) {
  const caption = node('h3',title);
  const legend = labels.map((label,i) => node('span',label,'rl-legend rl-line-'+i));
  const canvas = el('canvas',{'aria-hidden':'true'});
  const readout = el('output');
  const index = el('input',{type:'range',min:0,max:points.length-1,step:1,value:points.length-1,
    'aria-label':say('cursor')});
  const shell = el('div',{className:'rl-chart'},[row(caption,...legend),canvas,row(index,readout)]);
  const values = points.flatMap(p => [p.a,p.b]);
  const min = Math.min(0,...values), max = Math.max(0,...values);
  const gap = max-min || 1;
  const x = (n,w) => 56 + n*(w-68)/(points.length-1);
  const y = (v,h) => 12+(max-v)*(h-43)/gap;
  function draw() {
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1,2);
    canvas.width=w*dpr;
    canvas.height=h*dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr,dpr);
    const style = getComputedStyle(canvas);
    const color = key => style.getPropertyValue('--'+key).trim();
    ctx.font = '11px monospace';
    ctx.fillStyle = color('muted');
    for (let i=0;i<5;i++) {
      const v = max - gap*i/4, py = y(v,h);
      ctx.textAlign='right';
      ctx.fillText(number(v,gap<1 ? 3 : gap<10 ? 2 : 0),49,py+4,48);
      ctx.fillStyle=color('border');
      ctx.fillRect(56,py,w-68,1);
      ctx.fillStyle=color('muted');
    }
    const last = points.length-1;
    for (const i of (w<480 ? [0,last] : [0,Math.floor(last/2),last])) {
      ctx.textAlign=i===0?'left':i===last?'right':'center';
      ctx.fillText(points[i].label,x(i,w),h-7);
    }
    const current = Number(index.value);
    const point = points[current];
    ctx.fillRect(x(current,w),12,1,h-43);
    for (const key of ['a','b']) {
      const primary = key==='b';
      ctx.strokeStyle=ctx.fillStyle=color(primary ? 'accent':'rl-reference');
      ctx.lineWidth=primary ? 1.8:1.55;
      ctx.setLineDash(primary ? [] : [5,3]);
      ctx.beginPath();
      points.forEach((p,i) => ctx.lineTo(x(i,w),y(p[key],h)));
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x(current,w),y(point[key],h),3.7,0,Math.PI*2);
      ctx.fill();
    }
    readout.textContent = point.label+'    '+number(point.a,digits)+'  /  '+number(point.b,digits);
    index.setAttribute('aria-valuetext',point.label+'  '+labels[0]+' '+number(point.a,digits)+'  '+labels[1]+' '+number(point.b,digits));
  }
  function inspect(e) {
    const { left,width } = canvas.getBoundingClientRect();
    index.value = String(Math.round((e.clientX-left-56)/(width-68)*(points.length-1)));
    draw();
  }
  canvas.addEventListener('pointermove',inspect);
  canvas.addEventListener('pointerdown',inspect);
  index.addEventListener('input',draw);
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  const themeObserver = new MutationObserver(draw);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return { shell, dispose: () => { observer.disconnect(); themeObserver.disconnect(); } };
}
