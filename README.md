# Torpedo Cap Manager

Outil de gestion du plafond salarial pour **Torpedo Nizhny Novgorod**, ligue dynasty Fantrax **Anti-Byfield 2.0**.

Site : https://magc1694.github.io/torpedo-cap-manager/

## Module 1 — Plafond salarial (MVP)

- Masse salariale et espace sous le plafond, calculés au dollar près comme Fantrax
- Limites de joueurs : alignement 23 à 27 (actif et réserve confondus), IR 3, minor spot 15
- Projection sur 5 ans, avec et sans hypothèse de reconduction des contrats inconnus
- Alertes : alignement illégal, retours de l'IR, cap crunch, contrats à renouveler
- Simulateur : changer un statut, libérer un joueur, ajouter une signature (gardé dans le navigateur)

## Règles de la ligue (`src/data/league.json`)

| Règle | Valeur |
|---|---|
| Plafond 26-27 / 27-28 / 28-29 / 29-30 | 145 / 157 / 171,3 / 191 M$ |
| Plancher 26-27 | 116 M$ (80 % du plafond, ratio appliqué aux saisons futures) |
| Comptent au plafond | Alignement (IR et minor spot exclus) |
| Effectif | Alignement 23 à 27 (actif/réserve ignorés) · 3 IR · 15 minor spot |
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

## Feuille de route

1. Compléter les contrats via PuckPedia · ajouter les 11 autres équipes · suivi des PJ pour l'admissibilité aux mineures
2. Module 2 — Analyseur d'échanges
3. Module 3 — Comparateur d'équipes et matchmaking
