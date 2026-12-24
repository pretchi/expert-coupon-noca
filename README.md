# Expert Coupon

Frontend web multi-sports (football, basketball, cricket, tennis).

## Déploiement GitHub Pages
Le workflow `.github/workflows/pages.yml` publie automatiquement le site à chaque push sur `main`. Dans GitHub, vérifier une seule fois : **Settings → Pages → Build and deployment → Source : GitHub Actions**.

## API calendrier
Le frontend interroge `GET /api/matches` et attend soit un tableau JSON, soit un objet `{"matches":[]}`.

Chaque rencontre doit respecter ce format minimal :
```json
{
  "sport": "football",
  "competition": "Nom de la compétition",
  "home": "Équipe A",
  "away": "Équipe B",
  "date": "2027-01-10T18:00:00Z",
  "status": "upcoming",
  "venue": "Stade (facultatif)",
  "source": "Source vérifiable (facultatif)",
  "verified_at": "2026-12-24T10:00:00Z"
}
```
Valeurs de `sport` : `football`, `basketball`, `cricket`, `tennis`. Valeurs de `status` : `upcoming`, `live`, `finished`.

**Important :** ce dépôt contient pour l'instant le frontend. Le service `/api/matches` (Worker / backend de collecte) reste à connecter. En attendant, l'interface n'invente aucune rencontre ni statistique et signale l'indisponibilité de l'API. Les cotes et promotions des bookmakers ne doivent pas alimenter les analyses.