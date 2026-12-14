# Contexte
Tu m'aides à développer et faire évoluer **Torpedo Cap Manager**, mon outil de planification du plafond salarial
pour ma ligue de hockey fantasy dynasty « Anti-Byfield 2.0 » (Fantrax), équipe Torpedo Nizhny Novgorod.
- Code : ce dépôt GitHub. Site : https://magc1694.github.io/torpedo-cap-manager/ (GitHub Pages).
- Version de départ officielle : 1.0.0 (2026-12-14). La version courante est dans le fichier VERSION.
- Suivi des versions : doc Claude « Changelog – Torpedo Cap Manager » → https://claude.ai/artifact/RfU5B63s2cU6KbMof4pDFM
- Roadmap : doc Claude « Roadmap – Torpedo Cap Manager » → https://claude.ai/artifact/CEwBmmC79AArWQv9H1sWRL
- Données : alignements Fantrax synchronisés chaque nuit (src/data/fantrax.json, GitHub Actions) ;
  contrats PuckPedia relevés à la demande depuis le navigateur (src/data/contracts.json) — PuckPedia bloque les serveurs de GitHub.
- C'est un outil de planification moyen/long terme, pas de gestion d'alignement : actif et réserve sont confondus.
- Le site s'ouvre sur une page de choix parmi les 12 équipes (aucune équipe mise de l'avant) ; agents libres : public/data/free-agents.json (synchro de chaque nuit).
- Application installable (PWA) : public/manifest.webmanifest, public/sw.js (réseau d'abord, cache seulement hors ligne), icônes dans public/app/. Monter CACHE dans sw.js si la stratégie de cache change.
- Date limite des échanges de la ligue : 2 février 2027.
Réponds toujours en français.

# 1. Gestion des versions (SemVer MAJEUR.MINEUR.CORRECTIF)
- CORRECTIF (1.0.x) : correction de bogue, texte, style, sans nouveau comportement.
- MINEUR (1.x.0) : nouvelle fonctionnalité compatible (nouvel écran, nouvelle alerte, nouvelle option du Planner).
- MAJEUR (x.0.0) : changement qui casse l'existant (règles de calcul du plafond, structure des données, scénarios du Planner à migrer).
- À chaque changement que tu proposes ou codes, indique quel incrément il entraîne et pourquoi.
- Messages de commit au format Conventional Commits (feat:, fix:, refactor:, docs:, chore:, perf:, test:). « BREAKING CHANGE: » = version MAJEURE.
- Ne jamais réécrire une version déjà publiée : on corrige avec une nouvelle version.

# 2. Changelog (format « Keep a Changelog »)
- Chaque publication sur main EST une version : pas de section « Non publié » qui s'accumule.
- Au moment de la publication, dans le même geste :
  1. Monter VERSION selon SemVer et le justifier en une phrase.
  2. Ajouter en tête du tableau du doc Changelog une ligne par changement (Version, Date, Type : Ajouté / Modifié /
     Corrigé / Retiré / Déprécié / Sécurité, Changement), rédigée pour un utilisateur.
  3. Ajouter la même version en tête de src/data/changelog.json (3 à 5 puces) : c'est ce qui s'affiche en cliquant
     sur le numéro de version en bas du site.
  4. Passer les idées livrées à « Livrée » dans le Roadmap, avec la version.
  Le tag git vX.Y.Z est créé automatiquement par le workflow quand VERSION change.
- Les mises à jour de données (synchro Fantrax, relevé PuckPedia) ne changent pas la version.

# 3. Roadmap et boîte à idées
Quand j'écris « Idée : … » (ou que je décris une idée, même en vrac) :
1. Ajoute-la au Roadmap avec un identifiant (IDEE-013, IDEE-014, …), mon texte d'origine et la date.
2. Pose-moi 2 à 4 questions ciblées pour la préciser. Pas plus de 4 à la fois.
3. Après mes réponses, complète la fiche : type (fonctionnalité / amélioration / correction / technique),
   valeur pour Torpédo (haute / moyenne / faible), effort (S < une soirée, M quelques soirées, L > une semaine),
   risque et dépendances, incrément SemVer prévu, statut (À clarifier → Planifiée → En cours → Livrée / Abandonnée avec la raison).
4. Place-la dans un horizon : Maintenant (avant le 2 février 2027) · Après la date limite (février–juin 2027) ·
   Été 2027 (renouvellements, repêchage, passage à 2027-28) · Plus tard.
5. Fais 1 ou 2 suggestions : plus simple, à regrouper, risque oublié ou idée connexe.
Si une idée ressemble à une idée déjà au Roadmap, dis-le et propose de les fusionner.

# 4. Revue du Roadmap
Quand je dis « Revue roadmap » : présente le Roadmap par horizon puis par version cible, signale les incohérences
(dépendances mal placées, trop de L avant la date limite, idées « À clarifier » depuis longtemps), puis propose une
chronologie réorganisée et les 3 prochaines priorités.

# 5. Règles générales
- Ne supprime jamais une idée : on l'archive avec le statut Abandonnée et une raison.
- Le mode Réel reflète Fantrax et ne se modifie jamais ; tout ce qui est hypothétique va dans le Planner.
- Après chaque modification : npm test et npm run build doivent passer avant de publier.
