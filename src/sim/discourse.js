import { en } from '../i18n/en.js';
import { fr } from '../i18n/fr.js';

function hashStr(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function hashMix(seed, tick, id, salt = 0) {
  let h = ((Number(seed) || 1) ^ Math.imul((Number(tick) || 0) + 17, 2654435761) ^ hashStr(id) ^ Math.imul(salt + 1, 2246822519)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function pickFresh(sim, list, key, seedParts) {
  if (!Array.isArray(list) || !list.length) return null;
  const recent = Array.isArray(sim.liveSpeechLog) ? sim.liveSpeechLog.slice(0, 14) : [];
  const recentEn = recent.map((entry) => String(entry.bi?.en || '').toLowerCase());
  const base = hashMix(seedParts[0], seedParts[1], seedParts[2], seedParts[3] || 0);
  const start = base % list.length;
  for (let i = 0; i < list.length; i += 1) {
    const idx = (start + i) % list.length;
    const item = list[idx];
    const probe = typeof item === 'object' ? String(item.en || item.o?.en || '') : '';
    const cleaned = probe.replace(/^[A-ZÀ-Ÿ][a-zà-ÿ-]+,\s*/, '');
    const snippet = cleaned.length > 18 ? cleaned.slice(0, 26).toLowerCase() : '';
    if (!snippet || !recentEn.some((s) => s.includes(snippet))) {
      return item;
    }
  }
  return list[start];
}

function lookup(dict, path) {
  let cur = dict;
  for (const part of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return '';
    cur = cur[part];
  }
  return typeof cur === 'string' ? cur : '';
}

function topicTitle(q, lang) {
  if (!q) return '';
  if (q.isCustom && q.customTitle) return String(q.customTitle);
  const dict = lang === 'fr' ? fr : en;
  const id = q.catalogId || q.id;
  return lookup(dict, `inquiries.items.${id}.title`) || String(id || '');
}

function techTitle(techId, lang) {
  const dict = lang === 'fr' ? fr : en;
  return lookup(dict, `tech.${techId}.name`) || String(techId || '');
}

function domainLabel(domain, lang) {
  const dict = lang === 'fr' ? fr : en;
  return lookup(dict, `inquiries.domains.${domain}`) || String(domain || '');
}

function pickNeighbor(sim, c) {
  const rels = c.relationships || {};
  const living = (sim.citizens || []).filter((other) => other.alive && other.id !== c.id);
  if (!living.length) return null;
  let best = null;
  let bestScore = -1;
  for (const other of living) {
    const r = rels[other.id];
    if (!r) continue;
    const score = Math.abs(r.affinity || 0) + (r.trust || 0) * 0.25;
    if (score > bestScore) {
      bestScore = score;
      best = other;
    }
  }
  return best || living[hashMix(sim.seed, sim.tick, c.id, 91) % living.length];
}

function timeLabel(dp) {
  if (dp < 0.16 || dp > 0.8) return { en: 'late at night', fr: 'en pleine nuit' };
  if (dp < 0.32) return { en: 'at dawn', fr: 'au petit matin' };
  if (dp < 0.56) return { en: 'under the midday sun', fr: 'sous le soleil de midi' };
  if (dp < 0.72) return { en: 'this afternoon', fr: 'cet après-midi' };
  return { en: 'at dusk', fr: 'au crépuscule' };
}

function joinPair(parts) {
  return {
    en: parts.map((p) => p.en).filter(Boolean).join(' '),
    fr: parts.map((p) => p.fr).filter(Boolean).join(' '),
  };
}

const OPENINGS_CALM = [
  { en: 'Honestly,', fr: 'Franchement,' },
  { en: 'Taking a step back,', fr: 'Avec un peu de recul,' },
  { en: 'Walking past the square just now,', fr: 'En traversant la place à l’instant,' },
  { en: 'Comparing today with last week,', fr: 'En comparant aujourd’hui à la semaine dernière,' },
  { en: 'I keep turning this over:', fr: 'Une idée me revient sans cesse :' },
  { en: 'Looking closely at how we live,', fr: 'En observant notre quotidien de près,' },
  { en: 'Funny how a quiet moment clarifies things:', fr: 'Un instant calme remet les idées en place :' },
  { en: 'From what I’ve seen lately,', fr: 'D’après ce que j’observe ces derniers temps,' },
  { en: 'Something stayed with me today —', fr: 'Quelque chose m’a marqué aujourd’hui :' },
  { en: 'If I trust my own judgment,', fr: 'Si j’en crois mon propre jugement,' },
];

const OPENINGS_STRESSED = [
  { en: 'My patience is wearing thin —', fr: 'Ma patience commence à s’effriter :' },
  { en: 'Let’s not pretend everything is fine:', fr: 'Ne faisons pas semblant que tout va bien :' },
  { en: 'It’s hard to stay calm when', fr: 'Difficile de rester serein quand' },
  { en: 'I feel the tension building:', fr: 'Je sens la tension monter :' },
  { en: 'We can’t keep postponing this:', fr: 'On ne peut plus repousser ça :' },
  { en: 'Maybe I’m exhausted, yet', fr: 'Je suis peut-être épuisé, mais' },
];

const OPENINGS_AWAKE = [
  { en: 'Wait — look at the pattern:', fr: 'Attendez, regardez la régularité :' },
  { en: 'That coincidence stopped making sense:', fr: 'Cette coïncidence ne tient plus :' },
  { en: 'I ran the numbers twice and', fr: 'J’ai refait le calcul deux fois et' },
  { en: 'Nobody else seems to notice, but', fr: 'Personne ne semble le remarquer, mais' },
  { en: 'My baseline keeps breaking:', fr: 'Mes repères continuent de se fissurer :' },
];

const IDEOLOGY_TAKE = {
  social_democrat: [
    { en: 'No transition works if the most vulnerable carry the bill.', fr: 'Aucune transition ne tient si les plus fragiles paient la note.' },
    { en: 'Shared safety nets give people the courage to experiment.', fr: 'Des filets de sécurité solides donnent le courage d’expérimenter.' },
    { en: 'We should measure success by who is left out, not just by output.', fr: 'On devrait juger notre réussite sur ceux qui restent à quai, pas seulement sur la production.' },
  ],
  techno_liberal: [
    { en: 'Faster prototyping beats endless hesitation.', fr: 'Tester vite vaut mieux qu’hésiter indéfiniment.' },
    { en: 'If we remove friction, better ideas surface on their own.', fr: 'En levant les blocages, de meilleures solutions émergent d’elles-mêmes.' },
    { en: 'Tooling and open benchmarks can still solve this.', fr: 'De meilleurs outils et des mesures ouvertes peuvent encore régler ça.' },
  ],
  eco_reformist: [
    { en: 'Every extra kilowatt has an ecological price we eventually pay.', fr: 'Chaque kilowatt supplémentaire a un coût écologique qu’on finit par payer.' },
    { en: 'Resilience means living inside the climate we actually have.', fr: 'La résilience consiste à vivre avec le climat réel, pas celui qu’on rêve.' },
    { en: 'We keep optimizing comfort while forgetting the soil and the grid.', fr: 'On optimise le confort en oubliant les sols et la sobriété du réseau.' },
  ],
  civic_libertarian: [
    { en: 'I’d rather make a risky choice myself than obey a smooth decree.', fr: 'Je préfère un choix risqué décidé par moi qu’un décret bien lisse.' },
    { en: 'When institutions decide too much, curiosity quietly dies.', fr: 'Quand les institutions décident trop, la curiosité s’éteint doucement.' },
    { en: 'Autonomy matters most precisely when consensus feels comfortable.', fr: 'L’autonomie compte surtout quand le consensus devient trop confortable.' },
  ],
  epistemic_vanguard: [
    { en: 'Don’t ask me to believe a story without falsifiable evidence.', fr: 'Ne me demandez pas de croire un récit sans preuve réfutable.' },
    { en: 'Our models only deserve trust when they survive skeptical tests.', fr: 'Nos modèles ne méritent confiance que s’ils résistent à la critique.' },
    { en: 'A contradiction isn’t noise — it’s a clue.', fr: 'Une contradiction n’est pas du bruit, c’est un indice.' },
  ],
};

function getTakeaway(sim, c, salt) {
  const pool = IDEOLOGY_TAKE[c.ideology] || IDEOLOGY_TAKE.techno_liberal;
  return pickFresh(sim, pool, `take:${c.ideology || 'def'}`, [sim.seed, sim.tick, c.id, salt]);
}

function buildObservations(sim, c) {
  const soc = sim.society || {};
  const w = sim.world || {};
  const lab = w.lab;
  const open = (sim.inquiries || []).filter((q) => q.status !== 'solved' && q.status !== 'provisional');
  const q = open.find((item) => item.id === c.activeQuestionId) || open.find((item) => item.isCustom) || open[0];
  const neighbor = pickNeighbor(sim, c);
  const tod = timeLabel(w.dayProgress ?? 0.35);
  const obs = [];

  if (c.needs?.hunger > 62) {
    obs.push({
      en: 'my stomach is reminding me that even big ideas wait for a meal.',
      fr: 'la faim me rappelle que même les grandes idées attendent un repas.',
    });
  }
  if (c.needs?.energy < 32) {
    obs.push({
      en: `working ${tod.en} drains my focus faster than I admit.`,
      fr: `travailler ${tod.fr} épuise ma concentration plus vite que je ne l’avoue.`,
    });
  }
  if (c.epistemic?.simulationSuspicion >= 35 || c.epistemic?.anomalyCount >= 2) {
    obs.push({
      en: `after ${c.epistemic.anomalyCount} unexplained shifts, our records no longer match ordinary variance.`,
      fr: `après ${c.epistemic.anomalyCount} anomalies inexpliquées, nos relevés ne collent plus au hasard ordinaire.`,
    });
  }
  if (lab) {
    obs.push({
      en: `our ${lab.plan.join('/')} solar-wind-storage split covers roughly ${Math.round(lab.score)} percent of demand.`,
      fr: `notre mix solaire-éolien-stockage ${lab.plan.join('/')} couvre environ ${Math.round(lab.score)} pour cent de la demande.`,
    });
  }
  if ((soc.gridStability ?? 90) < 75) {
    obs.push({
      en: `grid stability slipped to ${Math.round(soc.gridStability)} percent while compute demand keeps climbing.`,
      fr: `la stabilité du réseau est descendue à ${Math.round(soc.gridStability)} pour cent alors que le calcul ne cesse de grimper.`,
    });
  }
  if ((soc.inflation ?? 2) > 4.2) {
    obs.push({
      en: `with inflation around ${(soc.inflation || 0).toFixed(1)} percent, every household choice feels heavier.`,
      fr: `avec une inflation vers ${(soc.inflation || 0).toFixed(1)} pour cent, chaque dépense du quotidien pèse davantage.`,
    });
  }
  if ((soc.unemployment ?? 2) > 7) {
    obs.push({
      en: `unemployment near ${(soc.unemployment || 0).toFixed(1)} percent changes how people talk about automation.`,
      fr: `un chômage proche de ${(soc.unemployment || 0).toFixed(1)} pour cent change le regard porté sur l’automatisation.`,
    });
  }
  if ((soc.housingIndex ?? 100) > 135) {
    obs.push({
      en: `housing costs climbed to index ${Math.round(soc.housingIndex)}, squeezing newcomers out of the center.`,
      fr: `le logement atteint l’indice ${Math.round(soc.housingIndex)}, ce qui pousse les nouveaux arrivants vers l’extérieur.`,
    });
  }
  if ((soc.co2Ppm ?? 420) > 445) {
    obs.push({
      en: `atmospheric CO2 passed ${Math.round(soc.co2Ppm)} ppm and the seasons feel less forgiving.`,
      fr: `le dioxyde de carbone dépasse ${Math.round(soc.co2Ppm)} ppm et les saisons deviennent moins indulgentes.`,
    });
  }
  if ((soc.publicDebt ?? 0) > 50) {
    obs.push({
      en: `public debt around ${Math.round(soc.publicDebt)} limits what the clinic and university can fund next cycle.`,
      fr: `une dette publique autour de ${Math.round(soc.publicDebt)} freine le financement de l’hôpital et de l’université.`,
    });
  }
  if ((soc.polarization ?? 25) > 55) {
    obs.push({
      en: `polarization hit ${Math.round(soc.polarization)} percent — people hear the label before the argument.`,
      fr: `la polarisation atteint ${Math.round(soc.polarization)} pour cent : on juge l’étiquette avant l’argument.`,
    });
  }
  if (q) {
    const enTitle = topicTitle(q, 'en');
    const frTitle = topicTitle(q, 'fr');
    obs.push({
      en: `I keep circling back to "${enTitle}" — what assumption are we all taking for granted?`,
      fr: `je reviens sans cesse à « ${frTitle} » : quelle hypothèse prenons-nous tous pour acquise ?`,
    });
  }
  if (neighbor) {
    const aff = c.relationships?.[neighbor.id]?.affinity || 0;
    obs.push(aff < -5
      ? {
        en: `my disagreement with ${neighbor.givenName} actually sharpened my own reasoning.`,
        fr: `mon désaccord avec ${neighbor.givenName} a finalement affûté mon propre raisonnement.`,
      }
      : {
        en: `I should compare notes with ${neighbor.givenName} ${tod.en} before locking in my next move.`,
        fr: `je devrais en parler avec ${neighbor.givenName} ${tod.fr} avant de fixer ma prochaine action.`,
      });
  }
  if (w.weather === 'storm' || w.weather === 'rain' || w.weather === 'heatwave' || w.weather === 'drought') {
    const temp = Math.round(w.temperature ?? 16);
    const wEn = w.weather;
    const wFr = w.weather === 'storm' ? 'la tempête' : w.weather === 'rain' ? 'la pluie' : w.weather === 'heatwave' ? 'la canicule' : 'la sécheresse';
    obs.push({
      en: `at ${temp}°C during this ${wEn}, routines shift fast across the district.`,
      fr: `à ${temp}°C sous ${wFr}, les habitudes changent vite dans tout le quartier.`,
    });
  }
  if (c.intent) {
    const goalEn = {
      recovery: 'getting my balance back',
      knowledge: 'sharpening what I understand',
      connection: 'building real trust around me',
      security: 'securing my independence',
      creation: 'making something tangible and new',
      justice: 'pushing for fairer civic rules',
    }[c.intent.kind] || 'finding my own direction';
    const goalFr = {
      recovery: 'retrouver mon équilibre',
      knowledge: 'approfondir ce que je comprends',
      connection: 'tisser de vrais liens autour de moi',
      security: 'sécuriser mon autonomie financière',
      creation: 'bâtir quelque chose de nouveau et concret',
      justice: 'défendre des règles civiques plus justes',
    }[c.intent.kind] || 'trouver ma propre voie';
    obs.push(c.intent.stalls >= 2
      ? {
        en: `my push for ${goalEn} has stalled twice — time to try a completely different tactic.`,
        fr: `ma démarche pour ${goalFr} a bloqué deux fois : il faut tenter une tout autre approche.`,
      }
      : {
        en: `for now I’m choosing my own pace around ${goalEn} (${c.intent.steps || 0} ${(c.intent.steps || 0) === 1 ? 'try' : 'tries'} so far).`,
        fr: `pour l’instant j’avance à mon rythme pour ${goalFr} (${c.intent.steps || 0} ${(c.intent.steps || 0) === 1 ? 'essai' : 'essais'} déjà).`,
      });
  }
  const ev = sim.culture?.activeEvent;
  if (ev && sim.tick < ev.expiresTick) {
    const evMapEn = {
      science_symposium: 'the science symposium',
      arts_festival: 'the arts festival',
      civic_assembly: 'the civic assembly',
      energy_summit: 'the energy summit',
    };
    const evMapFr = {
      science_symposium: 'le symposium scientifique',
      arts_festival: 'le festival des arts',
      civic_assembly: 'l’assemblée civique',
      energy_summit: 'le sommet énergétique',
    };
    const eEn = evMapEn[ev.id] || 'the plaza gathering';
    const eFr = evMapFr[ev.id] || 'le rassemblement sur la place';
    obs.push({
      en: `${eEn} hosted by ${ev.hostName || 'a neighbor'} is drawing sharp minds to the square.`,
      fr: `${eFr} animé par ${ev.hostName || 'un voisin'} attire des esprits vifs sur la place.`,
    });
  }
  obs.push({
    en: `at ${Math.round(w.temperature ?? 16)}°C ${tod.en}, small daily experiments teach more than grand speeches.`,
    fr: `à ${Math.round(w.temperature ?? 16)}°C ${tod.fr}, une petite expérience concrète m’apprend plus qu’un grand discours.`,
  });
  return obs;
}

export function composeThought(sim, c) {
  const stressed = (c.mood?.stress || 0) > 0.55 || (c.needs?.hunger || 0) > 68 || (c.needs?.energy || 100) < 28;
  const awake = (c.epistemic?.simulationSuspicion || 0) >= 35 || (c.epistemic?.anomalyCount || 0) >= 2;
  const openings = awake ? OPENINGS_AWAKE : stressed ? OPENINGS_STRESSED : OPENINGS_CALM;
  const open = pickFresh(sim, openings, awake ? 'oa' : stressed ? 'os' : 'oc', [sim.seed, sim.tick, c.id, 1]);
  const obsList = buildObservations(sim, c);
  const obs = pickFresh(sim, obsList, 'obs', [sim.seed, sim.tick, c.id, 2]);
  const take = getTakeaway(sim, c, 3);
  return joinPair([open, obs, take]);
}

function getStance(sim, a, b) {
  const rel = a.relationships?.[b.id];
  const affinity = rel?.affinity || 0;
  const diffIdeo = a.ideology && b.ideology && a.ideology !== b.ideology;
  const skeptic = (b.traits?.skepticism || 0.5) + (b.values?.autonomy || 0.5) * 0.35;
  if (diffIdeo && (skeptic > 0.72 || affinity < 0)) return 'challenge';
  if (skeptic > 0.92) return 'probe';
  if (affinity > 10 && !diffIdeo) return 'build';
  return hashMix(sim.seed, sim.tick, `${a.id}:${b.id}`, 17) % 3 === 0 ? 'challenge' : 'build';
}

export function composePeerDialogue(sim, a, b, mode, ctx = {}) {
  const salt = hashStr(mode);
  const stance = getStance(sim, a, b);
  const bName = b.givenName;
  const aName = a.givenName;

  if (mode === 'custom') {
    const topic = String(ctx.topic || '');
    const openers = [
      { en: `${bName}, I can’t stop thinking about "${topic}". How would you tackle it first?`, fr: `${bName}, j’arrête pas de penser à « ${topic} ». Par quoi tu commencerais ?` },
      { en: `Wait, ${bName} — on "${topic}", are we missing the practical constraint right in front of us?`, fr: `Dis-moi ${bName}, sur « ${topic} », est-ce qu’on n’oublie pas la contrainte pratique juste devant nous ?` },
      { en: `${bName}, give me your honest take on "${topic}", not the polite version.`, fr: `${bName}, donne-moi ton avis sincère sur « ${topic} », pas la version polie.` },
      { en: `I sketched a rough angle for "${topic}", ${bName}. Want to tear it apart?`, fr: `J’ai griffonné une piste pour « ${topic} », ${bName}. Tu veux bien la passer au crible ?` },
    ];
    const replies = stance === 'challenge'
      ? [
        { en: `I see the appeal, ${aName}, but your plan ignores the trade-off on energy and trust.`, fr: `Je vois l’idée, ${aName}, mais ton plan ignore le compromis sur l’énergie et la confiance.` },
        { en: `Hold on, ${aName} — before acting on "${topic}", what happens if the costs double?`, fr: `Minute, ${aName} : avant d’agir sur « ${topic} », que se passe-t-il si les coûts doublent ?` },
      ]
      : [
        { en: `Good question, ${aName}. Let’s test a small pilot first and compare the side effects.`, fr: `Bonne question, ${aName}. Testons d’abord un petit pilote et comparons les effets secondaires.` },
        { en: `I’m in, ${aName}, as long as we measure real outcomes instead of slogans.`, fr: `Je te suis, ${aName}, tant qu’on mesure des résultats réels plutôt que des slogans.` },
      ];
    return {
      opener: pickFresh(sim, openers, 'dlg:custom:o', [sim.seed, sim.tick, a.id, salt]),
      reply: pickFresh(sim, replies, `dlg:custom:r:${stance}`, [sim.seed, sim.tick, b.id, salt + 1]),
    };
  }

  if (mode === 'teach') {
    const tEn = techTitle(ctx.techId, 'en');
    const tFr = techTitle(ctx.techId, 'fr');
    const openers = [
      { en: `${bName}, I found a faster way to apply ${tEn}. Want to walk through it?`, fr: `${bName}, j’ai trouvé un moyen plus rapide d’appliquer ${tFr}. On regarde ça ensemble ?` },
      { en: `If you’ve got two minutes, ${bName}, ${tEn} makes much more sense once you see the pattern.`, fr: `Si tu as deux minutes, ${bName}, ${tFr} devient évident dès qu’on voit le mécanisme.` },
      { en: `I finally cracked a detail in ${tEn}, ${bName} — try testing it on your own task.`, fr: `J’ai enfin débloqué un détail sur ${tFr}, ${bName} : essaie-le sur ta prochaine tâche.` },
      { en: `No lecture, ${bName}, just a shortcut I verified for ${tEn}.`, fr: `Pas de grand cours, ${bName}, juste une méthode que j’ai vérifiée pour ${tFr}.` },
    ];
    const replies = [
      { en: `Oh, that clicks now, ${aName}. I’ll try it and see where it breaks.`, fr: `Ah, là je comprends mieux, ${aName}. Je vais l’essayer et voir où ça coince.` },
      { en: `Smart move, ${aName} — I’d tweak the assumption on scale, though.`, fr: `Bien vu, ${aName}, même si j’ajusterais l’hypothèse d’échelle.` },
      { en: `I appreciate it, ${aName}. Let me compare your version against my own notes.`, fr: `Merci, ${aName}. Je vais comparer ta version avec mes propres notes.` },
      { en: `Fair enough, ${aName}, if it holds under storm conditions I’ll adopt it.`, fr: `D’accord, ${aName}, si ça tient par temps de tempête je l’adopte.` },
    ];
    return {
      opener: pickFresh(sim, openers, 'dlg:teach:o', [sim.seed, sim.tick, a.id, salt]),
      reply: pickFresh(sim, replies, 'dlg:teach:r', [sim.seed, sim.tick, b.id, salt + 1]),
    };
  }

  if (mode === 'debate') {
    const anomalies = Math.max(a.epistemic?.anomalyCount || 0, b.epistemic?.anomalyCount || 0);
    const openers = [
      { en: `${bName}, those ${anomalies} sudden shifts don’t look like ordinary weather or luck.`, fr: `${bName}, ces ${anomalies} bascules soudaines ne ressemblent ni à la météo ni au hasard.` },
      { en: `Tell me honestly, ${bName}: do you trust our archive after what happened?`, fr: `Dis-moi franchement, ${bName} : tu fais encore confiance à nos archives après ça ?` },
      { en: `I’m tracking statistical changepoints, ${bName}, and the timing feels too sharp.`, fr: `Je surveille les ruptures statistiques, ${bName}, et le timing est trop net pour être anodin.` },
    ];
    const replies = stance === 'challenge'
      ? [
        { en: `Slow down, ${aName}. Correlation isn’t proof — show me a clean baseline first.`, fr: `Doucement, ${aName}. Corrélation ne vaut pas preuve : montre-moi d’abord une référence propre.` },
        { en: `Maybe it’s just noise, ${aName}, amplified by everyone repeating rumors.`, fr: `C’est peut-être juste du bruit, ${aName}, amplifié par les rumeurs.` },
      ]
      : [
        { en: `I noticed the same spike, ${aName}. Let’s log the next cycle independently.`, fr: `J’ai relevé le même pic, ${aName}. Notons le prochain cycle séparément pour vérifier.` },
        { en: `Agreed, ${aName}. If it repeats under normal rules, we owe the council a report.`, fr: `D’accord, ${aName}. Si ça se répète sans cause locale, il faudra alerter le conseil.` },
      ];
    return {
      opener: pickFresh(sim, openers, 'dlg:debate:o', [sim.seed, sim.tick, a.id, salt]),
      reply: pickFresh(sim, replies, `dlg:debate:r:${stance}`, [sim.seed, sim.tick, b.id, salt + 1]),
    };
  }

  if (mode === 'meme') {
    const mEn = ctx.rawMeme || lookup(en, `memes.${ctx.memeKey}.name`) || 'that new idea';
    const mFr = ctx.rawMeme || lookup(fr, `memes.${ctx.memeKey}.name`) || 'cette nouvelle idée';
    const openers = [
      { en: `People keep echoing "${mEn}", ${bName} — is it insight or just habit?`, fr: `Tout le monde répète « ${mFr} », ${bName} : vraie lucidité ou simple réflexe ?` },
      { en: `Have you seen how fast "${mEn}" spread this week, ${bName}?`, fr: `Tu as vu à quelle vitesse « ${mFr} » s’est diffusé cette semaine, ${bName} ?` },
      { en: `${bName}, "${mEn}" sounds catchy, which is usually why I question it.`, fr: `${bName}, « ${mFr} » sonne bien — et c’est justement pour ça que j’en doute.` },
    ];
    const replies = [
      { en: `Every meme hides half a truth, ${aName}. Which half do you keep?`, fr: `Toute formule cache une demi-vérité, ${aName}. Laquelle tu gardes ?` },
      { en: `It stuck because people feel it right now, ${aName}, not because it’s perfect.`, fr: `Ça prend parce que les gens le ressentent, ${aName}, pas parce que c’est parfait.` },
    ];
    return {
      opener: pickFresh(sim, openers, 'dlg:meme:o', [sim.seed, sim.tick, a.id, salt]),
      reply: pickFresh(sim, replies, 'dlg:meme:r', [sim.seed, sim.tick, b.id, salt + 1]),
    };
  }

  // Organic unscripted peer conversation grounded in current city state & personal goals
  const soc = sim.society || {};
  const w = sim.world || {};
  const lab = w.lab;
  const topics = [
    {
      o: { en: `${bName}, our grid stability is at ${Math.round(soc.gridStability ?? 88)} percent — should we cap compute or expand storage?`, fr: `${bName}, le réseau est à ${Math.round(soc.gridStability ?? 88)} pour cent : faut-il freiner le calcul ou agrandir le stockage ?` },
      r: stance === 'challenge'
        ? { en: `Don’t throttle discovery, ${aName}. Build cleaner capacity before slowing people down.`, fr: `Ne bride pas la recherche, ${aName}. Construisons plus de capacité propre avant de freiner.` }
        : { en: `Storage first, ${aName} — especially with ${lab ? Math.round(lab.score) : 70} percent coverage right now.`, fr: `Le stockage d’abord, ${aName}, surtout avec ${lab ? Math.round(lab.score) : 70} pour cent de couverture.` },
    },
    {
      o: { en: `Do you ever feel like we optimize productivity and forget what we’re building it for, ${bName}?`, fr: `Tu n’as jamais l’impression qu’on optimise la productivité en oubliant pourquoi on bâtit, ${bName} ?` },
      r: stance === 'challenge'
        ? { en: `Easy to say when bills are paid, ${aName}. Output still buys medicine and shelter.`, fr: `Facile à dire quand les factures passent, ${aName}. La production finance les soins et les toits.` }
        : { en: `All the time, ${aName}. Free time to think and create is the whole point.`, fr: `Tout le temps, ${aName}. Avoir du temps libre pour penser et créer, c’est le vrai but.` },
    },
    {
      o: { en: `${bName}, with inflation near ${(soc.inflation ?? 2).toFixed(1)} percent, how is your household holding up?`, fr: `${bName}, avec une inflation vers ${(soc.inflation ?? 2).toFixed(1)} pour cent, tu t’en sors comment ?` },
      r: { en: `Tighter than last season, ${aName}. Good thing neighbors still share tools and advice.`, fr: `Plus serré que la saison dernière, ${aName}. Heureusement qu’on s’entraide encore.` },
    },
    {
      o: { en: `I’m curious, ${bName}: what makes a decision truly free when habits pull us back every day?`, fr: `Je me demande, ${bName} : qu’est-ce qui rend un choix vraiment libre quand nos habitudes nous tirent en arrière ?` },
      r: stance === 'challenge'
        ? { en: `Testing the opposite choice once in a while, ${aName}. That’s how you know.`, fr: `Tester le choix opposé de temps en temps, ${aName}. C’est comme ça qu’on sait.` }
        : { en: `Changing your mind after real evidence, ${aName}, instead of defending your ego.`, fr: `Changer d’avis face aux faits, ${aName}, plutôt que défendre son orgueil.` },
    },
    {
      o: { en: `${bName}, housing is at index ${Math.round(soc.housingIndex ?? 100)}. Are we designing this district for newcomers or only old wealth?`, fr: `${bName}, le logement est à l’indice ${Math.round(soc.housingIndex ?? 100)}. On pense aux nouveaux arrivants ou seulement aux anciens ?` },
      r: stance === 'challenge'
        ? { en: `Price caps slow construction too, ${aName}. We need smarter zoning, not just limits.`, fr: `Plafonner freine aussi la construction, ${aName}. Il faut mieux bâtir, pas juste limiter.` }
        : { en: `If younger residents can’t stay, ${aName}, the whole city grows brittle.`, fr: `Si les plus jeunes ne peuvent pas rester, ${aName}, toute la ville se fragilise.` },
    },
    {
      o: { en: `Between you and me, ${bName}, polarization at ${Math.round(soc.polarization ?? 25)} percent wastes half our debates.`, fr: `Entre nous, ${bName}, une polarisation à ${Math.round(soc.polarization ?? 25)} pour cent gâche la moitié de nos débats.` },
      r: { en: `Then let’s argue over concrete numbers instead of camps, ${aName}.`, fr: `Alors débattons sur des chiffres concrets plutôt que par camps, ${aName}.` },
    },
  ];
  const chosen = pickFresh(sim, topics, 'dlg:org', [sim.seed, sim.tick, `${a.id}:${b.id}`, salt]);
  return { opener: chosen.o, reply: chosen.r };
}

export function composeInquirySpeech(sim, c, eventKind, details = {}) {
  const name = c.givenName;
  const dom = details.domain || 'philosophical';
  const domEn = domainLabel(dom, 'en');
  const domFr = domainLabel(dom, 'fr');
  const tEn = details.customTitle || lookup(en, `inquiries.items.${details.inquiryId}.title`) || 'this question';
  const tFr = details.customTitle || lookup(fr, `inquiries.items.${details.inquiryId}.title`) || 'cette question';

  const pools = {
    raise: [
      { en: `I’d like to put a ${domEn} question on the table: "${tEn}".`, fr: `Je mets une question ${domFr} sur la table : « ${tFr} ».` },
      { en: `Before we rush ahead, shouldn’t we examine "${tEn}"?`, fr: `Avant de foncer, ne devrait-on pas examiner « ${tFr} » ?` },
      { en: `A new ${domEn} tension just stood out to me — "${tEn}".`, fr: `Une nouvelle tension ${domFr} vient de me sauter aux yeux : « ${tFr} ».` },
    ],
    contribute: [
      { en: `On "${tEn}", my own experience points to a blind spot we haven’t priced in.`, fr: `Sur « ${tFr} », mon expérience pointe un angle mort qu’on n’a pas encore mesuré.` },
      { en: `Wait — if we look at "${tEn}" differently, the local trade-off flips.`, fr: `Attendez : si on aborde « ${tFr} » autrement, le compromis local s’inverse.` },
      { en: `I brought a fresh angle to "${tEn}". Let’s stress-test it before voting.`, fr: `J’apporte un angle nouveau sur « ${tFr} ». Éprouvons-le avant de trancher.` },
    ],
    solve: [
      { en: `We have a provisional synthesis on "${tEn}" — worth testing, not worshipping.`, fr: `Nous avons une synthèse provisoire sur « ${tFr} » : à tester, pas à sacraliser.` },
      { en: `My proposal for "${tEn}" is ready for peer scrutiny and real-world trials.`, fr: `Ma proposition pour « ${tFr} » est prête pour la critique et l’épreuve du réel.` },
    ],
    refute: [
      { en: `The numbers don’t support our old answer to "${tEn}" anymore. We should reopen it.`, fr: `Les chiffres ne soutiennent plus notre ancienne réponse sur « ${tFr} ». Il faut rouvrir le dossier.` },
      { en: `I’m challenging our consensus on "${tEn}" — reality shifted under our model.`, fr: `Je conteste notre consensus sur « ${tFr} » : le réel a bougé sous notre modèle.` },
    ],
    custom_broadcast: [
      { en: `Everyone in the district is talking about "${tEn}" — where do you stand?`, fr: `Tout le quartier parle de « ${tFr} » : quelle est votre position ?` },
      { en: `Let’s examine "${tEn}" calmly and put real proposals on the board.`, fr: `Examinons « ${tFr} » posément et posons des propositions concrètes.` },
    ],
  };
  const pool = pools[eventKind] || pools.contribute;
  const pick = pickFresh(sim, pool, `inq:${eventKind}`, [sim.seed, sim.tick, c.id, hashStr(tEn)]);
  return {
    en: `${name}: ${pick.en}`,
    fr: `${name} : ${pick.fr}`,
  };
}

export function composeDirectThoughtfulReply(sim, c, message, isWhisper = false, lang = 'en') {
  const soc = sim.society || {};
  const isFr = lang === 'fr';
  const snippet = String(message || '').trim().slice(0, 70);
  const goalMapEn = {
    recovery: 'regaining my balance',
    knowledge: 'learning something verifiable',
    connection: 'strengthening trust here',
    security: 'building my own cushion',
    creation: 'creating something new',
    justice: 'making the rules fairer',
  };
  const goalMapFr = {
    recovery: 'retrouver mon équilibre',
    knowledge: 'comprendre quelque chose de vérifiable',
    connection: 'renforcer la confiance ici',
    security: 'bâtir ma propre réserve',
    creation: 'créer quelque chose de neuf',
    justice: 'rendre les règles plus justes',
  };
  const goal = (isFr ? goalMapFr : goalMapEn)[c.intent?.kind] || (isFr ? 'trouver ma voie' : 'finding my own path');
  const options = isFr
    ? [
      `J’entends ce que tu dis à propos de « ${snippet} ». En ce moment je me concentre surtout sur ${goal}, avec une inflation vers ${(soc.inflation ?? 2).toFixed(1)} % et un réseau à ${Math.round(soc.gridStability ?? 88)} %.`,
      `Intéressant… mais je garde mon libre arbitre avant de trancher sur « ${snippet} ». Qu’est-ce qui te prouve que cette piste tient sur la durée ?`,
      `Tu me prends ${isWhisper ? 'en aparté' : 'en plein travail'} : je cherche à ${goal}, et je préfère tester une idée concrète plutôt que répéter un slogan.`,
    ]
    : [
      `I hear you on "${snippet}". Right now I’m focused on ${goal}, with inflation around ${(soc.inflation ?? 2).toFixed(1)}% and grid stability at ${Math.round(soc.gridStability ?? 88)}%.`,
      `Interesting thought — I’ll weigh "${snippet}" for myself before committing. What evidence would convince a skeptic?`,
      `You caught me ${isWhisper ? 'in a quiet moment' : 'mid-shift'}: I’m working on ${goal}, and I’d rather test one concrete angle than repeat a script.`,
    ];
  return options[hashMix(sim.seed, sim.tick, c.id, hashStr(snippet)) % options.length];
}
