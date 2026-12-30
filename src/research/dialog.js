import { el } from '../ui/dom.js';
import { say, node, button } from './widgets.js';
import { energyPanel } from './energyPanel.js';
import { policyPanel } from './policyPanel.js';

export function openResearch({ host, sim, scene, speechFeed, initial, onClose }) {
  if (host.childElementCount) return;
  const energy=energyPanel(), city=policyPanel(sim);
  const title=node('h1',say('lab'));
  title.id='research-heading';
  const dialog=el('dialog',{className:'rl-dialog',id:'research-lab','aria-labelledby':title.id});
  const tabs=[energy,city].map(({panel},i) => {
    const key=i===0?'energy':'city';
    panel.id='rl-panel-'+key;
    const tab=button(say(key),()=>choose(i),'rl-tab-'+key);
    tab.setAttribute('aria-controls',panel.id);
    return tab;
  });
  function choose(index) {
    [energy,city].forEach(({panel},i)=>{
      tabs[i].setAttribute('aria-pressed',String(i===index));
      panel.hidden=i!==index;
    });
  }
  choose(initial==='policy' ? 1 : 0);
  const jump = (label,selector) => button(say(label),()=>{
    dialog.querySelector('.rl-workspace:not([hidden]) '+selector)?.scrollIntoView({block:'start'});
  });
  const mobile = el('div',{className:'rl-jump'},[jump('settings','.rl-side'),jump('results','.rl-report')]);
  dialog.append(el('div',{className:'rl-header'},[
    title,el('div',{className:'rl-tabs'},tabs),button(say('back'),()=>dialog.close(),'rl-close'),
  ]),mobile,energy.panel,city.panel);
  dialog.addEventListener('close',()=>{
    energy.dispose(); city.dispose();
    if (scene) scene.studying=false;
    dialog.remove();
    onClose?.();
    document.getElementById('btn-research')?.focus();
  },{once:true});
  host.append(dialog);
  dialog.showModal();
  speechFeed?.stop();
  if (scene) scene.studying=true;
}
