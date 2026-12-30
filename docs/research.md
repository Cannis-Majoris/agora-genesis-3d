# Laboratoire Agora Genesis 3D

Ce laboratoire distingue une étude rétrospective sur données électriques et une expérience de pensée sur des villes fictives. Les deux utilisent des calculs locaux, exportables et rejouables. Les données allemandes ne servent pas à étalonner les villes.

## Première expérience en cinq minutes

1. Ouvrir **Laboratoire → Électricité**. Sur un ordinateur sans WebGL, ajouter `/?lab=energy` à l’adresse de base du déploiement.
2. Choisir à l’avance une question et un indicateur principal. Par exemple, quelle répartition entre éolien et solaire réduit le 95ᵉ percentile du besoin résiduel journalier, à production ajoutée identique sur la période de réglage ?
3. Garder les hypothèses initiales. L’ajout vaut 60 % de la demande moyenne de réglage et se répartit à parts égales entre éolien et solaire. La demande diminue de 5 %. Le stockage équivaut à huit heures de demande moyenne, avec un rendement aller-retour de 85 %.
4. Consulter **Recherche de répartition** puis comparer les mois et les bilans. Exporter le protocole JSON avant de modifier les hypothèses.
5. Pour une nouvelle évaluation indépendante, réserver une autre période que personne n’a utilisée pour choisir les paramètres. Ajuster le scénario après avoir lu ses résultats sur 2017 rend toute nouvelle comparaison sur 2017 exploratoire.

### Exemple reproductible

Résultats calculés avec `npm run research:example` pour 2017. Le pourcentage éolien porte uniquement sur la production **ajoutée** au profil historique. La référence conserve la demande, le vent et le solaire historiques, sans stockage simulé. Le besoin résiduel est la demande que ces seules sources laissent à d’autres moyens de production, aux échanges ou à la flexibilité. Il ne correspond pas à des coupures observées.

| Configuration | P95 journalier | Besoin total | Demande couverte |
| --- | ---: | ---: | ---: |
| Référence | 1 403,8 GWh | 366,19 TWh | 27,45 % |
| Ajout à 50 % éolien | 922,0 GWh | 62,22 TWh | 87,02 % |
| Ajout à 65 % éolien | 898,0 GWh | 63,82 TWh | 86,69 % |

Le mix sélectionné sur 2015–2016 abaisse le P95 d’environ 24 GWh en 2017 par rapport à la répartition à parts égales. Il augmente pourtant le besoin annuel d’environ 1,60 TWh. Le classement dépend donc de l’objectif. Les volumes d’énergie ajoutés ne sont égaux que sur les jours de réglage. Ce calcul ne compare ni les coûts ni deux capacités installées identiques.

### Provenance et qualité des données

- [Open Power System Data, Time series, version du 30 juin 2018](https://doi.org/10.25832/time_series/2018-06-30). La [documentation des variables](https://data.open-power-system-data.org/time_series/2018-06-30/) identifie la charge ENTSO-E et la production issue des opérateurs allemands.
- [Agrégation de Jennifer Walker](https://github.com/jenfly/opsd/blob/e62374961f90a1accced6d2bbca5afe7f9e05045/time-series-preprocessing.ipynb) et [fichier source](https://github.com/jenfly/opsd/blob/e62374961f90a1accced6d2bbca5afe7f9e05045/opsd_germany_daily.csv). Les séries horaires sont agrégées par jour UTC, avec au moins 24 valeurs et conversion en GWh. Des estimations peuvent exister en amont.
- [Copie locale](../public/research/germany.csv) de 1 096 jours consécutifs du 1ᵉʳ janvier 2015 au 31 décembre 2017, arrondie à cinq décimales. Aucune interpolation par Agora. Voir [attribution et licence du dépôt source](../public/research/NOTICE.txt). Les chiffres décrivent cette archive historique, sans prétention à représenter les conditions actuelles.

Pour importer une série locale, utiliser une ligne par journée consécutive, en ordre croissant. Conserver les mêmes zones géographiques, unités et conventions de temps pour les trois colonnes. Si la source exprime une puissance moyenne en MW, multiplier chaque valeur par la durée de son intervalle en heures et diviser par 1 000 avant de sommer en GWh. Vérifier les jours incomplets et les changements d’heure avant import.

```csv
date,demand_gwh,wind_gwh,solar_gwh
2015-01-01,1111.33600,325.12800,17.07900
2015-01-02,1300.88400,603.55800,7.75800
```

Le fichier complet doit avoir 90 à 5 000 jours, au plus 1 Mo, avec une virgule ou un point-virgule comme séparateur. Les décimales françaises sont acceptées avec le point-virgule. Les dates absentes ou en double, cellules vides, demandes nulles et valeurs négatives sont rejetées. Les deux productions doivent avoir une moyenne positive pendant le réglage. Une erreur laisse la dernière série valide à l’écran. Le traitement se fait dans le navigateur. Le JSON exporté inclut les observations importées, à vérifier avant partage.

### Méthode énergétique

Le [moteur](../src/research/energy.js) réserve les deux premiers tiers des jours, arrondis à l’entier le plus proche, au réglage. La fin est gardée pour l’évaluation chronologique. Les 731 jours de réglage de l’exemple incluent le 29 février 2016. Les 365 jours suivants servent au test.

Les variables D, W et S désignent les moyennes journalières de demande, d’éolien et de solaire sur la période initiale. Avec un ajout relatif r et une part éolienne f exprimés en fractions, les facteurs multiplicatifs fixes sont 1 + r f D / W et 1 + r (1 − f) D / S. La capacité utile vaut D × heures / 24. Ces hypothèses conservent les formes des profils historiques. La réduction de demande s’applique uniformément à tous les jours.

Le stock démarre vide à chaque période indépendante. Chaque jour, la production couvre d’abord la demande. Les excédents chargent la batterie, avec les pertes comptées à la charge. L’énergie disponible est intégralement mobilisable au prochain déficit. Le stock reste compris entre zéro et la capacité utile. Il passe d’un mois au suivant. Le stock final n’est pas crédité comme demande couverte.

Le bilan quotidien vérifié dans les tests est le suivant.

```text
production + stock initial + besoin résiduel
= demande ajustée + stock final + pertes + excédent non stocké
```

Le moteur examine 21 parts éoliennes de 0 à 100 % par pas de 5 points. Le P95 le plus faible en réglage détermine le mix retenu. En cas d’égalité, la première part rencontrée est conservée. Le code calcule les percentiles par interpolation linéaire entre les observations triées, à la position (n − 1) p en partant de zéro.

Le test de prévision compare chaque demande réelle du jour J à deux estimations formées uniquement avec le passé. La première reprend J−7. La seconde moyenne J−7, J−14, J−21 et J−28. En 2017, les erreurs absolues moyennes valent respectivement **54,10 et 60,39 GWh par jour**. Cette comparaison porte sur la demande. Le scénario énergétique utilise les profils réalisés du jour, ce qui en fait une analyse rétrospective.

Cette granularité masque les pointes horaires et le décalage entre le soleil de midi et la demande du soir. Les puissances de charge et décharge, les réseaux, les échanges, les prix, les coûts et les contraintes de construction ne sont pas modélisés. Pour une étude de dimensionnement, il faudrait des données horaires, d’autres années, des contraintes physiques et une validation indépendante.

## Expérience de politique publique

Ouvrir **Laboratoire → Politiques publiques** ou `/?lab=policy`. Le [moteur de comparaison](../src/research/policy.js) reprend la latitude, le profil, le plafond et les paramètres sélectionnés pour la ville. Chaque répétition reconstruit 48 fondateurs. Elle ne copie aucune conversation ni le vécu de la partie. Les villes expérimentales sont isolées des échanges planétaires et des modèles de langage distants.

Chaque paire utilise une graine de départ incrémentée de un. La création applique en plus le décalage propre à la ville. Après 64 cycles communs, le moteur copie l’état et les générateurs aléatoires. Le témoin A continue sans intervention. Une seule variable change dans B, sans alerte artificielle pour les habitants. Les trajectoires peuvent ensuite consommer les tirages dans un ordre différent. Un cycle ne représente pas une période économique réelle.

Les neuf paramètres couvrent automatisation, redistribution, fiscalité, taux d’intérêt, logement, énergie, rareté, apprentissage et natalité. Chaque export CSV contient une ligne par paire et par relevé, du cycle 0 au dernier cycle par pas de 16. Les colonnes suffixées `_a`, `_b` et `_delta` décrivent le témoin, la variante et B − A. Les deux moyennes et les percentiles P10 et P90 des écarts appariés décrivent la variabilité liée aux graines. Ces percentiles ne constituent pas un intervalle de confiance sur une population réelle.

| Indicateur | Définition dans le modèle |
| --- | --- |
| Production, dette, tensions, stabilité du réseau | Indices internes sans conversion en euros ni en mesures physiques |
| Chômage et inflation | Taux du moteur macroéconomique, exprimés en pourcentage. Les écarts sont en points |
| Gini | Inégalités de patrimoine entre tous les habitants vivants, de 0 à 1 |
| Patrimoine adulte P10 | Valeur au rang supérieur de 10 % des adultes triés par patrimoine, en unités internes |
| Population et découvertes | Habitants vivants et technologies découvertes à la date du relevé |

Le scénario par défaut compare 38 % à 65 % d’automatisation à Agora, sur huit paires et 320 cycles avec la graine 20261228. Les [équations économiques](../src/sim/society.js) attribuent directement à l’automatisation un effet sur la productivité et le déplacement d’emplois. Le résultat illustre ces hypothèses. Il ne permet pas de prédire l’effet de l’IA sur l’emploi réel. Changer les hypothèses, répéter sur d’autres villes, augmenter le nombre de paires et comparer à des séries observées seraient des étapes préalables à une éventuelle utilisation empirique.

## Reproduire et contrôler

Avec Node.js 24 et le même commit que l’expérience, exécuter les commandes suivantes à la racine du dépôt.

```bash
npm ci
npm run test:research
npm run research:example
npm run research:replay -- chemin/vers/agora-energy.json
npm run research:replay -- chemin/vers/agora-policy.json
```

Les deux dernières commandes utilisent les fichiers obtenus via **Protocole JSON**. L’outil recalcule les résultats à partir des entrées et échoue s’ils diffèrent. Pour la série fournie, il compare aussi les observations à la copie du dépôt. Archiver le commit, les versions du navigateur et de Node.js, le protocole et le CSV ensemble. Une reproduction numérique ne valide pas les hypothèses scientifiques.

Pour le contrôle en navigateur, installer Playwright pour Python et Chromium, lancer `npm run build` puis `npm run preview`. Dans un deuxième terminal, exécuter `python scripts/verify-research.py`. La variable facultative `CHROME_PATH` désigne un exécutable local. Ce test contrôle deux rejeux, les imports, l’annulation, le format mobile et la suspension de l’horloge 3D.
