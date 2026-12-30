import { el, clear } from './dom.js';
import { t, getLang } from '../i18n/index.js';
import { createVoices, spokenText } from '../render/voices.js';

export function createSpeechFeed({ sim, onSelectCitizen }) {
  let collapsed = window.innerWidth <= 768;
  let lastListSig = '', lastLang = '', lastWorld, lastPopulation = '';
  const title = el('span', { className: 'speech-feed-title' });
  const status = el('div', { className: 'radio-status', role: 'status' });
  const list = el('div', { className: 'speech-feed-list' });
  const controls = el('div', { className: 'voice-controls', hidden: true });
  const radio = createVoices((item, error) => {
    status.textContent = error ? t('atlas.' + error) : item
      ? (item.givenName || t('atlas.test')) + ' · ' + spokenText(item) : '';
    status.classList.toggle('warn-text', Boolean(error));
  });
  const settings = radio.settings;
  const button = (id, onClick) => el('button', { type:'button', className:'btn btn-sm', id, onClick });
  function listen() {
    const item = sim.liveSpeechLog.find(radio.matches);
    if (item) radio.enqueue(item, true);
    else status.textContent = t('atlas.noEntry');
  }
  const voice = button('btn-voice-toggle', () => {
    radio.setEnabled(!radio.enabled);
    if (radio.enabled) listen();
    render();
  });
  const options = button('btn-voice-settings', () => {
    controls.hidden = !controls.hidden;
    if (!controls.hidden) collapsed = false;
    render();
  });
  const collapse = button('btn-speech-collapse', () => {
    collapsed = !collapsed;
    controls.hidden = true;
    render();
  });
  const root = el('aside', { id:'live-speech-panel', className:'speech-feed-panel' }, [
    el('div', { className:'speech-feed-head' }, [
      title, el('div', { className:'speech-feed-actions' }, [voice, options, collapse]),
    ]), controls, status, list,
  ]);
  const labels = {};
  function control(key, field, attrs = {}) {
    const input = el(attrs.type ? 'input' : 'select', { id:'voice-' + field, ...attrs,
      onChange: () => {
        radio.stop();
        settings[field] = attrs.type === 'checkbox' ? input.checked :
          attrs.type === 'range' ? Number(input.value) : input.value;
        if (field === 'local') { settings.voice = ''; refreshVoices(); }
        lastListSig = '';
        render();
        if (radio.enabled) listen();
      },
    });
    labels[key] = el('span');
    controls.appendChild(el('label', {}, [labels[key], input]));
    return input;
  }
  const channel = control('channel','channel');
  const focus = control('speaker','focus');
  const cast = control('voice','voice');
  control('rate','rate',{type:'range', min:'0.7', max:'1.4', step:'0.05', value:'1'});
  control('volume','volume',{type:'range', min:'0', max:'1', step:'0.05', value:'0.9'});
  control('local','local',{type:'checkbox', checked:false});
  const note = el('small',{className:'muted'});
  const test = button('btn-test-voice', () => radio.enqueue({ key:'atlas.sample', citizenId:settings.focus }, true));
  controls.append(note, test);

  function refreshVoices() {
    cast.replaceChildren(new Option(t('atlas.auto'),''), ...radio.voices().map(v =>
      new Option(v.name + ' · ' + v.lang, v.voiceURI)));
    cast.value = settings.voice;
    if (cast.selectedIndex < 0) settings.voice = cast.value = '';
  }
  window.speechSynthesis?.addEventListener?.('voiceschanged', refreshVoices);
  document.addEventListener('visibilitychange', () => { if (document.hidden) radio.stop(); });
  sim.onSpeech = item => {
    if (!document.getElementById('research-lab') && !document.body.classList.contains('in-orbit') && (!sim.paused || item.direct)) radio.enqueue(item);
  };
  function render() {
    const lang = getLang();
    if (lastWorld !== sim.world || lastLang !== lang) {
      radio.stop();
      if (lastWorld !== sim.world) settings.focus = '';
      if (lastLang !== lang) settings.voice = '';
      lastWorld = sim.world;
      lastLang = lang;
      lastListSig = lastPopulation = '';
      title.textContent = t('atlas.live');
      root.setAttribute('aria-label', t('speechFeed.title'));
      options.textContent = '≡';
      options.title = t('atlas.voiceSettings');
      options.setAttribute('aria-label', options.title);
      for (const [k,v] of Object.entries(labels)) v.textContent = t('atlas.' + k);
      test.textContent = t('atlas.test');
      note.textContent = t('atlas.privacy');
      channel.replaceChildren(...['both','dialogue','thought'].map(k => new Option(t('atlas.'+k),k)));
      channel.value = settings.channel;
      refreshVoices();
    }
    const pop = sim.nextCitizenId + '/' + sim.getLivingCount();
    if (lastPopulation !== pop) {
      lastPopulation = pop;
      const people = sim.citizens.filter(c => c.alive).sort((a,b) => a.name.localeCompare(b.name));
      focus.replaceChildren(new Option(t('atlas.everyone'), ''), ...people.map(c => new Option(c.name,c.id)));
      if (settings.focus && !people.some(c => c.id === settings.focus)) {
        radio.setEnabled(false);
        settings.focus = '';
      }
      focus.value = settings.focus;
    }
    options.setAttribute('aria-expanded', String(!controls.hidden));
    voice.textContent = t(radio.enabled ? 'speechFeed.voiceOn' : 'speechFeed.voiceOff');
    voice.setAttribute('aria-pressed', String(radio.enabled));
    voice.setAttribute('aria-label', t('speechFeed.voiceAria'));
    collapse.textContent = collapsed ? '+' : '−';
    collapse.setAttribute('aria-label', t(collapsed ? 'speechFeed.expand' : 'speechFeed.collapse'));
    root.classList.toggle('collapsed', collapsed);
    if (collapsed) return;
    const log = sim.liveSpeechLog.filter(radio.matches).slice(0, 12);
    const sig = lang + '/' + log.map(item => item.id).join();
    if (sig === lastListSig) return;
    lastListSig = sig;
    clear(list);
    if (!log.length) list.appendChild(el('div', { className:'muted', text:t('speechFeed.empty') }));
    for (const item of log) {
      const thought = item.kind === 'thought';
      const replay = button(null, () => radio.enqueue(item, true));
      replay.textContent = '▷';
      replay.setAttribute('aria-label', t('atlas.replay') + ' · ' + item.givenName);
      list.appendChild(el('div', { className:'speech-feed-item' }, [
        el('div',{className:'speech-feed-meta'},[
          el('button',{ type:'button', className:'speech-speaker-btn', text:item.givenName || item.citizenName,
            onClick:() => onSelectCitizen(item.citizenId) }),
          el('span',{className:'muted', text:t(thought ? 'atlas.thought' : 'atlas.dialogue')}),
          replay,
        ]), el(thought ? 'em' : 'div',{className:'speech-feed-text',text:spokenText(item)}),
      ]));
    }
  }
  function focusCitizen(id) {
    const wasListening = radio.enabled && settings.focus === id;
    radio.setEnabled(!wasListening);
    settings.focus = focus.value = wasListening ? '' : id;
    settings.channel = channel.value = 'both';
    collapsed = false;
    lastListSig = '';
    render();
    if (radio.enabled) listen();
  }
  return { root, render, stop:radio.stop, focusCitizen,
    listeningTo: id => radio.enabled && settings.focus === id,
    setShiftedRight: open => root.classList.toggle('shifted-right', Boolean(open)) };
}
