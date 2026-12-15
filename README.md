# Torpedo Cap Manager

Outil de gestion du plafond salarial pour **Torpedo Nizhny Novgorod**, ligue dynasty Fantrax **Anti-Byfield 2.0**.

Site : https://magc1694.github.io/torpedo-cap-manager/

## Module 1 — Plafond salarial (MVP)

- Masse salariale et espace sous le plafond, calculés au dollar près comme Fantrax
- Limites de joueurs : effectif 23 à 27, IR 3, minor spot 15
- Projection sur 5 ans, avec et sans hypothèse de reconduction des contrats inconnus
- Alertes : alignement illégal, retours de l'IR, cap crunch, contrats à renouveler
- Mode Planner (scénarios nommés, gardés dans le navigateur, sans effet sur le réel) :
  - modifier n'importe quel salaire, saison par saison (clic sur le montant)
  - prédire le prochain contrat des RFA / UFA (affiché en jaune / rouge), ou toutes les échéances d'un coup
  - glisser-déposer les joueurs entre Effectif, IR et Minor spot (poignée ⠿), pour la « saison planifiée » choisie
  - enregistrer un scénario sous forme de lien (autre appareil, partage) : rien n'est stocké sur un serveur
  - libérer un joueur, ajouter un joueur de la ligue (contrat repris) ou un nouveau joueur (salaire, durée, saison d'arrivée)

## Règles de la ligue (`src/data/league.json`)

| Règle | Valeur |
|---|---|
| Plafond 26-27 / 27-28 / 28-29 / 29-30 | 145 / 157 / 171,3 / 191 M$ |
| Plancher 26-27 | 116 M$ (80 % du plafond, ratio appliqué aux saisons futures) |
| Comptent au plafond | Effectif (IR et minor spot exclus) |
| Effectif | Effectif 23 à 27 · 3 IR · 15 minor spot |
| Admissibilité mineures | ≤ 165 PJ carrière (patineurs), ≤ 125 PJ (gardiens) |
| Rachats / retenue de salaire | Non |

## Données

- `src/data/torpedo.json` — alignement Fantrax (11 déc. 2026). Salaire 26-27 = Fantrax.
  Années futures : tirées de l'ancien Excel lorsqu'il concorde avec Fantrax (`source: "excel"`), à confirmer avec PuckPedia.
  `lengthKnown: false` = durée inconnue, à compléter.

## Développement

```bash
npm install
npm test        # moteur de calcul (src/lib/cap.ts)
npm run dev
```

Le déploiement sur GitHub Pages se fait automatiquement à chaque push sur `main`.

## Versions

Version courante : voir `VERSION` (1.0.0 au 14 déc. 2026). Historique : [Changelog](https://claude.ai/artifact/RfU5B63s2cU6KbMof4pDFM) ·
idées et priorités : [Roadmap](https://claude.ai/artifact/CEwBmmC79AArWQv9H1sWRL). Règles de travail : `CLAUDE.md`.

## Feuille de route (résumé)

1. Compléter les contrats via PuckPedia · ajouter les 11 autres équipes · suivi des PJ pour l'admissibilité aux mineures
2. Module 2 — Analyseur d'échanges
3. Module 3 — Comparateur d'équipes et matchmaking
