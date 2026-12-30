# Expert Coupon

Plateforme sportive multi-sports : football, basketball, tennis, baseball et hockey sur glace. Le cricket est retiré de la collecte active et de l'interface.

## Architecture 100 % GitHub (sans Cloudflare)
- **GitHub Pages** héberge le site statique.
- **GitHub Actions** exécute la collecte toutes les 4 heures et la coordination des agents toutes les 2 heures. La publication Pages suit les mises à jour de données réussies.
- Les rencontres actives sont conservées sans perte dans `data/matches-manifest.json` et les petits fichiers `data/matches-shards/` pour éviter les fichiers GitHub trop volumineux.
- Les workflows reconstruisent temporairement `data/matches.json` pour les traitements internes. Le site public lit `data/calendar.json` et ne télécharge que le fichier de statistiques du match ouvert dans `data/match-details/`, sans récupérer les autres rencontres de la journée.

## Source sportive gratuite
- [TheSportsDB – documentation API](https://www.thesportsdb.com/documentation), clé publique de test `123`.
- Compétitions configurées et identifiants :
  - Premier League — football, ID `4328`
  - NBA — basketball, ID `4367`
  - ATP World Tour — tennis, ID `4464`
- Baseball (MLB) et hockey sur glace (NHL) : calendriers ESPN publics sans clé API.
- Chaque événement doit inclure un sport reconnu correspondant au sport attendu de sa compétition. Les événements mal classés ou incomplets sont écartés.
- La couverture dépend des événements réellement publiés par chaque source gratuite ; un sport sans événement disponible reste vide, sans données inventées. Les prochaines intégrations ciblées sont le handball, le rugby et le volleyball, après validation de sources gratuites réutilisables.
- Les cotes et promotions des bookmakers ne sont jamais utilisées pour les analyses ou prédictions.

## Collecte automatique
Le workflow `.github/workflows/collect.yml` s'exécute toutes les 4 heures. Le workflow `.github/workflows/agents.yml` traite les analyses, archives et contrôles toutes les 2 heures, sans répéter la collecte des sources déjà gérée par le collecteur. La collecte peut être lancée manuellement depuis **Actions → Collect sports fixtures → Run workflow**.
Les fichiers produits comprennent `data/matches-manifest.json`, `data/matches-shards/`, `data/agent-board.json`, `data/brain-orders.json`, `data/agent-health.json` et `data/system-status.json`. Le tableau de pilotage est disponible dans `status.html`.

## Publication du site
Dans **Settings → Pages → Build and deployment**, sélectionner **GitHub Actions** comme source. Le workflow `.github/workflows/pages.yml` publie ensuite le site.

## Format des données
Chaque rencontre contient : `id`, `sport`, `home`, `away`, `date`, `competition`, `status`, `venue`, `source`, `source_url`, `verified_at`.
Les informations absentes ne sont pas inventées. La couverture dépend des événements effectivement publiés par la source gratuite.
