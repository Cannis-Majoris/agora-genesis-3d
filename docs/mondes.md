# Mondes de Genesis

## Essayer les deux vues

Ouvre Genesis et laisse passer quelques secondes. Mets le monde en pause puis actualise la page. Tu dois retrouver les mêmes habitants, la même date et la pause. Relance le temps et ouvre **Monde commun ↗** dans la barre du haut. La fenêtre d’observation permet de changer de ville, de suivre les habitants et de consulter leurs décisions. Les commandes qui modifieraient ce monde sont désactivées. Ferme cette fenêtre pour retrouver la partie personnelle.

Chaque visiteur a son propre monde, identifié par son profil de navigateur sur le même site. Deux personnes qui partagent le même profil partagent aussi la partie. Il n’y a pas de compte ni de synchronisation entre appareils. Les fenêtres privées, la suppression des cookies ou des données du site et le changement de domaine peuvent faire perdre l’accès. Exporte régulièrement un JSON depuis **Sauvegarde**. Une nouvelle partie commence avec un tirage différent. Une sauvegarde conserve les états des générateurs aléatoires.

## Ce qui se passe en ton absence

| Indication affichée | Comportement |
| --- | --- |
| Sur cet appareil | Le navigateur reprend la sauvegarde automatique IndexedDB. Après fermeture ou masquage, il rejoue au retour un cycle par tranche entière de 30 secondes. Le calcul demande du temps, surtout sur mobile. |
| Horloge commune | Tous les visiteurs ayant la même version du moteur calculent la même trajectoire à partir d’une origine commune. Le navigateur se cale sur la date HTTP du site si elle est disponible. L’état en cache accélère les visites suivantes. |
| Serveur en direct | Un processus Node exécute la simulation même sans navigateur. Il stocke séparément les planètes personnelles et la planète commune. Le serveur fixe la date, vérifie les commandes et envoie les états aux visiteurs. |
| Rattrapage du serveur | Le serveur rejoue les cycles dus après une interruption. Les interventions sont suspendues pendant ce rattrapage. |

Sur le déploiement statique, aucune tâche ne tourne quand tous les navigateurs sont fermés. La vue commune part de la graine 738394821 au cycle 96 le 30 décembre 2026 à 06 h UTC. Un cycle dure 30 secondes réelles dans cette vue. Les calculs peuvent diverger en cas d’horloge inexacte, de différences numériques entre navigateurs ou de versions différentes. Le temps de première ouverture augmente avec l’âge du monde. Le serveur autonome évite cette reconstruction chez chaque visiteur.

En local, la planète est enregistrée au démarrage puis toutes les 12 secondes, lors des changements importants et quand la page est masquée. Les anciens enregistrements automatiques sans horodatage sont restaurés sans supposer de durée d’absence. Le dernier état confirmé fait foi après une fermeture brutale. Un contrôle de révision bloque les écritures d’un onglet en retard. En cas de conflit, exporte ta copie avant de recharger. Les expériences du laboratoire gardent leur propre horloge et leurs hypothèses historiques.

## Exécuter le serveur sur une machine déjà disponible

Le programme a été testé avec Node.js 24 et utilise son module SQLite intégré. Depuis la racine du dépôt, exécuter les commandes suivantes.

```sh
npm ci
npm run build
npm start
```

Ouvrir [Genesis sur cette machine](http://127.0.0.1:8080/) et [sa planète commune](http://127.0.0.1:8080/?world=shared). Garder le processus et la machine en fonctionnement. Le mode [local](http://127.0.0.1:8080/?world=local) conserve les commandes de démarrage, d’import et de restauration de parties personnelles sur l’appareil.

Le site statique et le serveur autonome sont deux hébergements distincts. Un déploiement Vite sur Vercel ne lance pas cette commande en permanence. Aucun service externe de stockage, de calcul ou d’IA n’est requis par le serveur. Le coût du matériel, de la connexion, de l’électricité et de l’hébergement éventuel dépend de l’installation.

### Exploitation et limites

- Le serveur écoute sur 127.0.0.1 par défaut. Pour un groupe de confiance, placer cette instance derrière un proxy HTTPS existant et fixer PUBLIC_ORIGIN à l’origine externe exacte, sans chemin ni barre finale. HOST et PORT modifient l’écoute. Restreindre les accès et limiter les requêtes au niveau du proxy avant partage.
- Ce serveur est destiné à un petit groupe. MAX_WORLDS vaut 6 par défaut, en plus de la planète commune. Les planètes restent en mémoire et occupent leur place même après suppression d’un cookie. Augmenter la limite uniquement après avoir mesuré les ressources. Aucun compte n’est automatiquement supprimé. À capacité maximale, les utilisateurs existants et la vue commune restent accessibles.
- Un cookie HttpOnly donne accès à la planète personnelle. La base du serveur contient les parties et les conversations de ces profils. L’administrateur de la machine peut les lire. Aucune sauvegarde existante du navigateur n’est envoyée au serveur. Les visiteurs peuvent exporter une copie de leur monde serveur pour la reprendre dans le mode local.
- Un seul processus utilise le dossier WORLD_DIR, par défaut `.planets`. Conserver ce dossier sur un disque persistant hors de `dist`. Pour une sauvegarde, arrêter proprement le service puis copier le dossier entier. Les données sont enregistrées au démarrage de chaque monde, après intervention, périodiquement et à l’arrêt normal. Un arrêt brutal peut perdre les dernières secondes à vitesse accélérée.
- Le serveur avance à la vitesse choisie quand la planète est consultée. Six secondes après le dernier contact, il ralentit à un cycle toutes les 30 secondes. La pause personnelle reste explicite. Une coupure du serveur est rejouée au rythme lent. Le navigateur vérifie la version à intervalles réguliers. Une commande non confirmée est signalée et ne sera pas rejouée à l’aveugle.
- L’interface démarre en calcul local. Les requêtes vers un fournisseur de modèles sont désactivées par défaut, même en présence d’anciens identifiants. Le serveur autonome n’appelle aucun fournisseur.

## Autonomie simulée

Chaque habitant choisit un objectif mesurable parmi le rétablissement, les relations, les compétences et l’épargne. Il peut le poursuivre sur plusieurs actions, en changer en cas d’urgence et réévaluer ses priorités s’il ne progresse plus. L’inspecteur indique l’objectif, les essais précédents et sa contribution au score. Les effets observés peuvent aussi refléter d’autres changements survenus pendant l’action. L’agent ne connaît pas la cause certaine du résultat.

Les questions posées par un visiteur et les monolithes sont des occasions d’agir. Aucun quota ne réveille les habitants pour faire de la recherche. Les objectifs, les actions possibles et une partie des dialogues restent définis par le modèle. Ce mécanisme d’apprentissage ne démontre ni conscience ni libre arbitre humain.

## Vérification

`npm run test:live` contrôle les objectifs, le changement de stratégie, les accès séparés, le monde commun en lecture seule, la reprise après interruption, les conflits et la pause avec une horloge contrôlée. `node scripts/test-planet.mjs` vérifie la reprise exacte d’une partie complète.

Pour le parcours Chromium, utiliser un répertoire WORLD_DIR temporaire vide. Lancer `npm run build`, puis `npx vite preview --host 127.0.0.1 --port 5182` et `PORT=8182 npm start` dans deux terminaux. Lancer `python scripts/verify-live.py` avec Playwright et Chromium installés. CHROME_PATH permet d’indiquer un exécutable existant.
