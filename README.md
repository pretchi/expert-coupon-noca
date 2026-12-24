# Expert Coupon

Plateforme d'analyse sportive multi-sports : football, basketball, cricket et tennis.

## Architecture gratuite
- Frontend statique : GitHub Pages.
- Collecteur API : Cloudflare Workers, offre gratuite.
- Sources : [SportScore](https://sportscore.com/developers/) et [TheSportsDB](https://www.thesportsdb.com/documentation).
- Les cotes et promotions des bookmakers sont exclues des données de prédiction.

## Déploiement du collecteur
1. Ajouter dans GitHub → Settings → Secrets and variables → Actions les secrets `CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ACCOUNT_ID`. Le token doit avoir uniquement les droits nécessaires au déploiement des Workers.
2. Lancer l'action **Deploy Expert Coupon API** (ou pousser une modification de `worker.js`).
3. L'URL publique sera de la forme `https://expert-coupon-api.<sous-domaine>.workers.dev`.
4. Inscrire cette URL dans `config.js` : `window.EXPERT_COUPON_API_URL = "https://expert-coupon-api.<sous-domaine>.workers.dev";`
5. Activer GitHub Pages : Settings → Pages → Build and deployment → Source : **GitHub Actions**.

Le point de contrôle `/health` vérifie le Worker. Les rencontres sont servies par `/api/matches`.

## Collecte multi-sources
- **SportScore** : football, basketball, cricket et tennis ; rencontres récentes/en direct et calendriers d'équipes configurées. Le site affiche l'attribution requise « Powered by SportScore ».
- **TheSportsDB** : prochains événements des ligues configurées avec la clé publique gratuite `123`. Configuration actuelle : Premier League (football), NBA (basketball), Indian Premier League (cricket), ATP World Tour (tennis).
- Les identifiants de ligues sont configurés dans `wrangler.toml`. Les calendriers sont limités par les offres gratuites des fournisseurs ; les données absentes ne sont jamais inventées.
- Les rencontres sont normalisées, dédupliquées et conservent leur source et leur date de vérification.

Chaque rencontre comprend `id`, `sport`, `home`, `away`, `date`, `competition`, `status`, `venue`, `source`, `source_url` et `verified_at`.
