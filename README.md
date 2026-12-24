# Expert Coupon

Plateforme sportive multi-sports : football, basketball, cricket et tennis.

## Architecture 100 % GitHub (sans Cloudflare)
- **GitHub Pages** héberge le site statique.
- **GitHub Actions** exécute le collecteur automatiquement toutes les 6 heures et sur demande.
- Le collecteur enregistre les rencontres réelles dans `data/matches.json`, versionné dans ce dépôt.
- Le site lit directement `data/matches.json` : aucun serveur externe, Worker, secret ou abonnement n'est nécessaire.

## Source sportive gratuite
- [TheSportsDB – API gratuite](https://www.thesportsdb.com/documentation), clé publique de test `123`.
- Calendriers configurés : Premier League (football, ID 4328), NBA (basketball, ID 4367), Indian Premier League (cricket, ID 4460), ATP World Tour (tennis, ID 4464).
- La documentation annonce jusqu'à 20 prochains événements par ligue avec l'API v1 gratuite.
- Chaque événement conserve sa source et son horodatage de collecte. Les événements sans équipes ou date exploitable sont rejetés.
- Les cotes et promotions des bookmakers ne sont jamais utilisées pour les analyses ou prédictions.

## Collecte automatique
Le workflow `.github/workflows/collect.yml` s'exécute toutes les 6 heures. Il peut aussi être lancé manuellement depuis l'onglet **Actions → Collect sports fixtures → Run workflow**.
Le fichier généré est `data/matches.json`.

## Publication du site
Dans **Settings → Pages → Build and deployment**, sélectionner **GitHub Actions** comme source. Le workflow `.github/workflows/pages.yml` publie ensuite le site.

## Format des données
Chaque rencontre contient : `id`, `sport`, `home`, `away`, `date`, `competition`, `status`, `venue`, `source`, `source_url`, `verified_at`.
Les informations absentes ne sont pas inventées. La couverture dépend des événements effectivement publiés par la source gratuite.
