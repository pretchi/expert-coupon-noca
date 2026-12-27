# Expert Coupon

Plateforme sportive multi-sports : football, basketball, cricket et tennis.

## Architecture 100 % GitHub (sans Cloudflare)
- **GitHub Pages** héberge le site statique.
- **GitHub Actions** exécute la collecte toutes les 4 heures. Après une collecte réussie, le coordinateur, les contrôles qualité, le cerveau central et le rapport d'état s'exécutent automatiquement.
- Le collecteur enregistre les rencontres dans `data/matches.json`, versionné dans ce dépôt.
- Le site lit directement `./data/matches.json` : aucun serveur externe, Worker, secret ou abonnement n'est nécessaire.

## Source sportive gratuite
- [TheSportsDB – documentation API](https://www.thesportsdb.com/documentation), clé publique de test `123`.
- Compétitions configurées et identifiants :
  - Premier League — football, ID `4328`
  - NBA — basketball, ID `4367`
  - Indian Premier League — cricket, ID `4460`
  - ATP World Tour — tennis, ID `4464`
- Chaque événement doit inclure un sport reconnu correspondant au sport attendu de sa compétition. Les événements mal classés ou incomplets sont écartés.
- La couverture dépend des événements réellement publiés par la source gratuite ; un sport sans événement disponible reste vide, sans données inventées.
- Les cotes et promotions des bookmakers ne sont jamais utilisées pour les analyses ou prédictions.

## Collecte automatique
Le workflow `.github/workflows/collect.yml` s'exécute toutes les 4 heures. Le workflow `.github/workflows/agents.yml` démarre après chaque collecte réussie. Il peut aussi être lancé manuellement depuis **Actions → Collect sports fixtures → Run workflow**.
Les fichiers produits comprennent `data/matches-manifest.json`, `data/matches-shards/`, `data/agent-board.json`, `data/brain-orders.json`, `data/agent-health.json` et `data/system-status.json`. Le tableau de pilotage est disponible dans `status.html`.

## Publication du site
Dans **Settings → Pages → Build and deployment**, sélectionner **GitHub Actions** comme source. Le workflow `.github/workflows/pages.yml` publie ensuite le site.

## Format des données
Chaque rencontre contient : `id`, `sport`, `home`, `away`, `date`, `competition`, `status`, `venue`, `source`, `source_url`, `verified_at`.
Les informations absentes ne sont pas inventées. La couverture dépend des événements effectivement publiés par la source gratuite.
