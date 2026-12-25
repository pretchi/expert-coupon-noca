# Cahier des charges vivant — Expert Coupon

> Document de reprise du projet pour les prochaines sessions ChatGPT et pour toute personne qui intervient sur le dépôt.  
> **Dernière mise à jour : 25 décembre 2026 — organisation des rubriques confirmée**  
> **Dépôt :** `pretchi/expert-coupon-noca` — branche `main`  
> **Site :** https://pretchi.github.io/expert-coupon-noca/

Ce document est la référence de continuité. Il décrit l'état observé dans GitHub et les décisions confirmées par le propriétaire du projet. Il doit être mis à jour à chaque évolution importante. Ne pas repartir de zéro et ne pas remplacer l'architecture existante sans raison démontrée.

---

## 1. Mission du projet

Construire **Expert Coupon**, une plateforme mobile en français d'information, de vérification et d'analyse sportive multi-sports.

Objectifs :
- présenter les rencontres réelles, leurs sources et leur fraîcheur ;
- fournir des analyses indépendantes des bookmakers ;
- enrichir progressivement la base avec des statistiques vérifiables ;
- conserver l'historique et les archives ;
- coordonner des contrôles spécialisés et rendre leur état visible ;
- rester léger et utilisable depuis un téléphone Android ;
- ne jamais inventer une rencontre, une statistique, une composition ou une certitude.

Le site est un outil d'analyse, pas une promesse de gain.

## 2. Règles impératives et décisions déjà prises

1. **Pas de données inventées.** Toute statistique affichée doit être issue d'une source identifiable, avec date de vérification et niveau de couverture.
2. **Les bookmakers ne pilotent pas l'analyse.** Les cotes, marchés et mouvements de cotes peuvent éventuellement être affichés dans une couche de comparaison séparée, mais ne doivent jamais entrer dans les variables du simulateur ni dicter une prédiction.
3. **Pas de source payante sans autorisation explicite.** Priorité aux sources gratuites. Avant toute activation d'une API, confirmer la gratuité réelle, les quotas et l'absence de facturation automatique.
4. **Pas de boucle de relance après quota épuisé ou erreur bloquante.** Écarter la source pour le cycle et signaler le problème. Réactivation après contrôle manuel.
5. Une tâche confiée à un agent n'est pas une tâche terminée. Seule une sortie vérifiable permet le statut « terminé ».
6. Les rencontres terminées doivent quitter progressivement les listes actives et être conservées dans les archives.
7. Écarter les doublons et les rencontres incomplètes ou contradictoires. Ne pas afficher de fausses cartes « aucune information ».
8. Fuseau horaire d'affichage : **Africa/Algiers**.
9. Interface prioritairement mobile : compacte, rapide, lisible sur téléphone, sans lourde interface de bureau.
10. Préserver les pages et fonctions déjà présentes. Faire des changements ciblés, incrémentaux et vérifiables.
11. **Architecture actuelle à conserver :** GitHub Pages + GitHub Actions + fichiers JSON versionnés. Pas de Cloudflare et pas de retour à Supabase pour le relais actuel.
12. Le propriétaire travaille depuis son téléphone Android, sans PC. Les instructions techniques doivent donc être adaptées au mobile et éviter les longues manipulations manuelles.

## 3. Architecture constatée dans le dépôt

- Hébergement statique : GitHub Pages.
- Dépôt public : `pretchi/expert-coupon-noca`.
- Branche par défaut : `main`.
- Collectes et traitements : scripts JavaScript dans `scripts/`.
- Configuration des agents : `config/agent-prompts.json`.
- Données et rapports : `data/*.json`.
- Workflows : `.github/workflows/`.
- Le site lit les fichiers JSON publiés dans le dépôt.
- Aucun serveur web distant n'est nécessaire au fonctionnement des pages statiques.
- La page IA locale se connecte au relais Termux/Ollama sur le téléphone.

### Fichiers/pages principaux repérés

| Chemin | Rôle |
|---|---|
| `index.html` | Accueil et espace principal des rencontres/analyses |
| `calendar.html` | Calendrier des rencontres |
| `database.html` | Banque de données / connaissances sportives |
| `archive.html` | Archives des rencontres terminées |
| `status.html` | Pilotage, sources, agents, quotas et alertes |
| `local-ai.html` | Connexion au relais local Termux/Ollama et suivi IA |
| `data/matches.json` | Rencontres actives et données associées |
| `data/calendar.json` | Données organisées pour le calendrier |
| `data/system-status.json` | État général calculé |
| `data/agent-health.json` | Santé des contrôles/agents |
| `data/agent-board.json` | Tableau des missions |
| `data/brain-orders.json` | Ordres du coordinateur central |
| `data/archive/` | Index et archives historiques |
| `scripts/collect.mjs` | Collecte principale |
| `scripts/calendar-organizer.mjs` | Organisation du calendrier |
| `scripts/brain-director.mjs` | Coordination et ordres |
| `scripts/build-knowledge-base.mjs` | Construction de la base de connaissances |
| `scripts/analyze-priority-matches.mjs` | Analyse des rencontres prioritaires |
| `scripts/archive.mjs` | Archivage |
| `README.md` | Documentation technique existante |

Ne pas supposer qu'un fichier non listé ici n'existe pas : consulter l'arborescence GitHub avant toute modification.

## 4. État constaté au 25 décembre 2026

### 4.1 État des données publié

Dernier `data/system-status.json` lu : génération du **25/12/2026 à 17:34 UTC**.

- 2 994 rencontres actives et examinées.
- 3 933 rencontres archivées.
- 12 000 observations de sources, dont 3 209 ajoutées au dernier cycle.
- 5 anomalies signalées.
- Répartition déclarée : football 2 460, basketball 528, cricket 6.
- Tennis absent des données de ce cycle.
- 8 sources actives et 21 sources candidates ; 2 domaines découverts en attente de revue.
- OpenLigaDB représente 52,2 % des observations de source.
- 381 rencontres prioritaires.
- 1 307 tâches de revue approfondie en attente.
- 16 missions déclarées : 5 terminées, 6 en attente et 5 nécessitant une revue.
- État général publié : `attention_required`.

Ces chiffres sont un instantané et doivent être relus dans les JSON au début de chaque nouvelle session ; ils ne doivent pas être considérés comme les chiffres actuels après cette date.

### 4.2 Sources et quotas

Le rapport de statut indique :
- TheSportsDB et OpenLigaDB : utilisés lors du cycle observé.
- Tavily, OpenAI et xAI Grok : en attente de confirmation explicite de quota gratuit ; ne pas les activer automatiquement.
- Aucune facturation n'est autorisée sans accord explicite.

Le README documente TheSportsDB avec une clé publique de test et quelques compétitions configurées. Le dépôt contient aussi des collecteurs ESPN et OpenLigaDB. Vérifier le code et les rapports de source avant de déclarer une source réellement active.

### 4.3 Agents et automatisation

Le dépôt possède déjà des scripts déterministes de contrôle, de collecte, de coordination et de rapport. Le rapport `agent-health.json` indique explicitement le mode :

`deterministic_lightweight_audits_not_autonomous_llm`

Cela signifie que les agents affichés ne doivent pas être présentés comme une équipe de modèles IA autonomes : plusieurs contrôles sont des scripts déterministes qui produisent des constats et des missions. La délégation effective à des modèles locaux reste un chantier distinct.

### 4.4 Anomalies connues au dernier rapport

- Tennis absent.
- 5 anomalies à vérifier : statuts de cricket passés encore indiqués comme à venir, équipe générique « TBD » et équipes identiques sur une rencontre basketball.
- Deux sources découvertes attendent une revue.
- Six missions sont en attente.
- Les quotas de Tavily, OpenAI et Grok ne sont pas confirmés.

Ne pas corriger automatiquement une anomalie sportive sans preuve provenant d'une source fiable.

## 5. Cahier des charges fonctionnel des rubriques

### A. Accueil — `index.html`

Doit être le point d'entrée rapide :
- rencontres du jour et à venir ;
- accès clair aux principales rubriques ;
- recherche de rencontre ;
- filtres utiles ;
- cartes compactes et adaptées au téléphone ;
- horaires en heure algérienne ;
- priorité aux rencontres les plus proches ou pertinentes ;
- pas de doublons.

### B. Analyses — espace de l'accueil

Demande utilisateur à réaliser/valider :
- afficher uniquement les rencontres qui disposent réellement d'une analyse ;
- organiser ces rencontres en **cartes/carrés** compacts ;
- au clic sur une carte, ouvrir une fiche ou un panneau de détail avec l'analyse complète de cette rencontre ;
- ne pas mélanger les rencontres non analysées à cette rubrique ;
- afficher clairement les informations absentes et le niveau de fiabilité ;
- ne pas inventer de conclusion quand les données sont insuffisantes.

Les analyses complètes doivent être consultables sans transformer la navigation en changement de page involontaire.

### C. Rencontres

- lister les rencontres connues, avec filtres par sport, compétition et date ;
- afficher source, statut et heure ;
- distinguer à venir, en direct et terminées ;
- exclure les doublons et les entrées non vérifiées ;
- retirer les terminées des listes actives après confirmation et les archiver.

### D. Calendrier — `calendar.html`

- regrouper les rencontres par journée ;
- permettre de replier/déplier chaque journée ;
- classer les matchs par heure de coup d'envoi ;
- afficher les heures en Africa/Algiers ;
- éviter les doublons et conserver une navigation stable.

### E. Banque de données — `database.html`

À enrichir progressivement :
- historiques de matchs et résultats ;
- forme récente des équipes ;
- statistiques d'équipe et, lorsque disponibles, de joueurs ;
- statistiques de match : tirs, tirs cadrés, corners, cartons, fautes, coups francs, touches, buts par période, buteurs et passeurs ;
- source et date de chaque donnée ;
- taille d'échantillon et avertissement si l'échantillon est insuffisant.

Ne jamais fabriquer ces statistiques. Si une source gratuite ne les fournit pas, les laisser indisponibles et chercher une autre source autorisée.

### F. Archives — `archive.html`

- conserver les rencontres passées ;
- permettre une consultation par année/période ;
- distinguer résultat confirmé et simple date passée ;
- ne pas supprimer l'historique lors du nettoyage des rencontres actives.

### G. Pilotage — `status.html`

Montrer l'état réellement mesuré :
- fraîcheur de la collecte ;
- nombre de rencontres et répartition par sport ;
- sources actives, candidates, bloquées ou en attente de quota ;
- requêtes/quotas lorsque connus ;
- agents, missions terminées/en cours/en attente/à revoir ;
- anomalies et alertes ;
- erreurs et dernière exécution.

Ne pas présenter une mission « attribuée » comme « exécutée ».

### H. IA locale — `local-ai.html`

- suivre séparément la disponibilité du relais Termux et d'Ollama ;
- contrôler la connexion sans lancer de génération automatiquement ;
- lancer une génération uniquement sur action de l'utilisateur (ex. bouton de test ou analyse) ;
- garder une interface courte et légère ;
- ne demander aucun mot de passe ou `RELAY_SECRET` dans le flux souhaité par le propriétaire ;
- ne pas annoncer une coopération Qwen/Llama si les deux modèles n'ont pas réellement été testés et confirmés.

## 5.1 Organisation définitive et séparation obligatoire des rubriques

**Décision confirmée par le propriétaire le 25 décembre 2026 : les rubriques doivent être des espaces réellement indépendants.** Il ne suffit pas de présenter des ancres ou des sections différentes dans une seule longue page. Chaque rubrique doit ouvrir sa propre page/contenu, afficher uniquement les informations qui lui appartiennent et conserver une navigation stable. Le défilement vers le haut ou vers le bas ne doit jamais renvoyer automatiquement à Accueil.

| Rubrique | Contenu exclusif attendu | Règle de circulation |
|---|---|---|
| **Accueil** | Rencontres dont le coup d'envoi est prévu dans les prochaines 24 heures, et uniquement celles-ci. | Fenêtre glissante renouvelée continuellement. Dès qu'une rencontre commence, elle quitte Accueil. |
| **À venir** | Toutes les rencontres futures confirmées, au-delà de la fenêtre de 24 heures également. | Une rencontre qui commence quitte À venir et rejoint En direct seulement si son statut live est confirmé par une source. |
| **En direct** | Uniquement les rencontres dont le statut en cours est confirmé par une source fiable. | Ne jamais déduire « en direct » du seul dépassement de l'heure prévue. |
| **Analyses** | Uniquement les rencontres disposant d'une analyse réellement produite. | Présentation en cartes/carrés compacts ; un clic ouvre la fiche avec l'analyse complète. Aucune rencontre non analysée dans cette rubrique. |
| **Banque de données (interne)** | Mémoire centrale des données sportives, statistiques, historiques et provenances ; ressource réservée aux agents et au simulateur. | Aucune page de consultation publique dans la navigation. Les agents interrogent cette mémoire selon le besoin de la rencontre. |
| **Archives (interne)** | Historique brut conservé par année, utilisé comme matière première par l'agent de recherche historique. | Aucune page de consultation publique dans la navigation. Les archives restent conservées et sont étudiées automatiquement après archivage. |
| **Pilotage** | État des sources, quotas, agents, tâches, contrôles, erreurs et automatisations. | Afficher les états mesurés, pas des tâches simplement prévues comme si elles étaient terminées. |
| **IA locale** | Connexion et contrôles Termux/Ollama. | Le contrôle de santé ne déclenche pas de génération ; l'analyse démarre uniquement sur action de l'utilisateur. |

### Cycle de vie obligatoire d'une rencontre

1. Avant le début, la rencontre apparaît dans **À venir** ; elle apparaît aussi dans **Accueil** seulement si son coup d'envoi est dans les prochaines 24 heures.
2. Quand une source confirme le statut live, elle disparaît d'Accueil et d'À venir et apparaît dans **En direct**.
3. Quand une source confirme la fin, elle disparaît des listes actives et est conservée dans **Archives**.
4. Une rencontre dont le statut est incertain ne doit pas être inventée ni faussement classée en direct ou terminée. Elle doit être écartée des rubriques qui exigent un statut confirmé et signalée au Pilotage si nécessaire.

### Exigences de navigation et de présentation

- Chaque rubrique publique doit être une page/route indépendante, pas une simple section d'une page unique.
- La navigation utilisateur contient six rubriques : Accueil, À venir, En direct, Analyses, Pilotage et IA locale. Banque de données et Archives sont des ressources internes, pas des pages de navigation.
- Les liens de navigation doivent pointer vers la bonne page et rester cohérents depuis toutes les pages.
- Le défilement dans une rubrique ne doit pas provoquer de retour à Accueil, de changement de rubrique ni de saut inattendu.
- Les cartes d'analyses doivent être compactes et carrées sur mobile ; le détail complet s'ouvre au clic sans mélanger le contenu des autres rubriques.
- Les horaires restent en fuseau `Africa/Algiers`.
- L'Accueil doit se renouveler avec une fenêtre glissante de 24 heures. Le rafraîchissement de l'horloge/du filtrage ne doit pas déclencher des appels inutiles aux API : respecter les quotas gratuits et la fraîcheur réelle des données.
- La classification live et terminée doit reposer sur un statut de source confirmé, jamais sur le seul passage de l'heure de coup d'envoi.
- Les données brutes et la mémoire historique ne doivent pas être affichées comme des rubriques publiques ; les agents y accèdent en interne.

### État de réalisation de cette organisation

Cette organisation est désormais la référence fonctionnelle approuvée, mais **elle n'est pas déclarée implémentée** tant que chaque page, ses filtres, ses liens et son comportement n'ont pas été inspectés et validés. Le chantier prioritaire est l'audit puis la séparation réelle des rubriques, en commençant par la navigation et les pages Accueil / À venir / En direct / Analyses.

---

## 6. Relais local Termux / Ollama — état et contraintes

Le propriétaire utilise Android/Termux et Ollama sur le même téléphone. Le relais local est actuellement un projet séparé du dépôt, avec le fichier signalé :

`~/expert-coupon-relay/relay.py`

État technique rapporté dans les échanges du 25/12/2026 :
- Flask sur `127.0.0.1:5000`.
- Ollama sur `127.0.0.1:11434`.
- endpoint de santé `/health` et endpoint d'analyse `/analyze`.
- modèle de relais récemment configuré : `default Light` (à recontrôler ; un ancien test a encore rapporté `default Chat`).
- le test local curl avec en-tête Origin autorisé a déjà réussi en HTTP 200.
- une requête sans Origin a été rejetée en HTTP 403, conformément au contrôle d'origine.
- le site a toutefois déjà rencontré des échecs 502 et un état bloqué sur « Envoi » ; la connexion depuis le navigateur du site n'est donc pas considérée comme validée de bout en bout.
- le téléphone et le navigateur peuvent appliquer des restrictions différentes à l'accès loopback depuis une page HTTPS.

Décisions à respecter :
- conserver la liaison directe site → relais Termux → Ollama comme direction actuelle ;
- ne pas réintroduire Supabase ;
- ne pas ajouter Cloudflare ;
- ne pas demander de secret ou mot de passe de relais ;
- réduire la taille du contexte envoyé au modèle et limiter les sorties pour accélérer les analyses ;
- ne pas lancer Ollama en boucle ou démarrer plusieurs serveurs Flask sur le même port ;
- ne pas confondre un test curl local réussi avec une connexion navigateur réellement fonctionnelle.

**Validation restante :** tester depuis la page GitHub Pages sur le téléphone : état `/health`, clic d'analyse, réponse visible, gestion d'erreur et délai. Ne déclarer le relais opérationnel qu'après ce test complet.

## 7. Règles d'analyse et du simulateur

- Le simulateur doit calculer à partir de données sportives historiques vérifiées, pas à partir des cotes.
- Séparer faits observés, calculs, hypothèses et inconnues.
- Afficher la taille de l'échantillon.
- Suspendre une prédiction si l'échantillon est insuffisant (le code actuel mentionne au moins 5 résultats vérifiés par équipe pour certaines prédictions).
- Éviter le biais d'information future : une simulation historique ne doit utiliser que les informations disponibles à la date du match.
- Les statistiques de tirs/corners/cartons/etc. ne sont utilisables que si une source les fournit réellement.
- Les compositions et nouvelles d'effectifs nécessitent une source et un horodatage.
- Une absence de données n'est pas une statistique égale à zéro.

## 8. Organisation cible des agents

Rôles déjà visibles dans les rapports ou les scripts :
- calendar-organizer ;
- fixture-auditor ;
- football-specialist ;
- basketball-specialist ;
- tennis-specialist ;
- cricket-specialist ;
- form-analyst ;
- statistics-analyst ;
- team-news-verifier ;
- verification-agent ;
- central-coordinator ;
- source-provenance-agent ;
- fixture-sanity-agent ;
- coverage-agent ;
- archive-watch-agent ;
- independent-simulator.

À terme, le coordinateur central doit :
1. distribuer les tâches aux spécialistes ;
2. vérifier la source et la fraîcheur des résultats ;
3. comparer les résultats indépendants et signaler les désaccords ;
4. suivre quotas, erreurs, tâches en attente et sorties ;
5. transmettre au simulateur uniquement des données validées ;
6. produire un rapport lisible.

Ne pas construire une architecture multi-agent lourde avant d'avoir stabilisé les données, les tâches et le relais local.

## 9. Ordre de travail prioritaire

### Priorité 1 — Stabiliser l'existant
- vérifier la navigation entre toutes les rubriques ;
- corriger le problème rapporté où le défilement vers le bas/haut dans une rubrique renvoyait à Accueil ;
- vérifier que chaque lien ouvre la bonne rubrique et que le retour arrière fonctionne ;
- conserver l'état de la rubrique active et éviter les redirections/ancres involontaires ;
- tester sur téléphone.

Le propriétaire a indiqué le 25/12 que la correction de navigation semblait bonne. Elle reste à revalider après les changements suivants.

### Priorité 2 — Finaliser la rubrique Analyses
- cartes/carrés uniquement pour les matchs analysés ;
- clic → détail complet de la rencontre ;
- recherche/tri si nécessaire ;
- pas de mélange avec les rencontres non analysées.

### Priorité 3 — Fiabiliser les données
- traiter les anomalies signalées ;
- améliorer la couverture des sports, notamment tennis ;
- dédoublonner et normaliser les rencontres ;
- améliorer les contrôles source/date/statut ;
- ne pas gonfler les chiffres par des doublons.

### Priorité 4 — Enrichir la banque de données
- historiques et forme récente ;
- statistiques détaillées uniquement à partir de sources vérifiées ;
- couverture par sport et compétition ;
- provenance visible.

### Priorité 5 — Valider le relais Termux/Ollama depuis le navigateur
- confirmer `/health` depuis la page ;
- confirmer une vraie réponse `/analyze` affichée ;
- réduire les prompts et la durée de génération ;
- afficher les erreurs proprement et éviter le chargement infini.

### Priorité 6 — Renforcer les analyses et le simulateur
- relier les analyses à la banque vérifiée ;
- séparer la couche bookmaker de la prédiction ;
- suspendre les conclusions insuffisamment documentées.

### Priorité 7 — Faire évoluer les agents
- passer des audits déterministes à une délégation IA réelle seulement quand le relais est stable ;
- conserver les preuves, statuts et quotas ;
- commencer par un flux simple et mesurable.

## 10. Procédure obligatoire au début de chaque nouvelle session

Avant de modifier le site :
1. ouvrir ce document ;
2. vérifier la branche `main` et les derniers commits ;
3. lire `README.md` ;
4. relire `data/system-status.json` et `data/agent-health.json` pour l'état actuel ;
5. inspecter les fichiers concernés avant de les modifier ;
6. comparer le code réel à ce cahier des charges ;
7. reprendre à la première tâche non terminée, sans redemander au propriétaire les informations déjà présentes.

Après chaque évolution :
1. effectuer un changement ciblé ;
2. vérifier les liens, scripts et données concernés ;
3. mettre à jour la section « État constaté » et les tâches ;
4. noter les fichiers modifiés et le résultat du test ;
5. ne jamais annoncer une validation qui n'a pas été effectuée.

## 11. Journal de continuité

### 25 décembre 2026
- Dépôt confirmé : `pretchi/expert-coupon-noca`, branche `main`.
- Les pages principales existent : accueil, calendrier, banque, archives, pilotage et IA locale.
- Le dépôt contient déjà les scripts de collecte, de coordination, d'audit, de base de connaissances, d'analyse prioritaire et d'archivage.
- Les rapports publiés montrent une automatisation déterministe réelle, mais pas encore une équipe d'IA locale autonome.
- Le propriétaire demande une rubrique Analyses organisée en cartes/carrés ouvrant le détail complet.
- Le propriétaire a signalé un problème de navigation entre rubriques lors du défilement ; correction annoncée comme probablement bonne, à revalider.
- Le relais Termux/Ollama fonctionne lors de certains tests curl locaux, mais la connexion depuis le navigateur GitHub Pages reste à valider.
- Le présent cahier des charges est ajouté pour servir de mémoire technique durable.

### À compléter lors des prochaines sessions
- [ ] Vérifier les derniers commits après le 25/12/2026.
- [ ] Confirmer le fonctionnement de la navigation sur téléphone.
- [ ] Vérifier précisément l'état de la rubrique Analyses et terminer les cartes + panneau de détail.
- [ ] Vérifier le flux du relais depuis le navigateur, pas seulement avec curl.
- [ ] Revoir les anomalies et la couverture sportive dans les données les plus récentes.
- [ ] Mettre à jour ce journal après chaque étape validée.

---

## 12. Instruction permanente à l'assistant qui reprend le projet

Tu travailles sur le projet existant **Expert Coupon**. Tu dois préserver le dépôt et les fonctions en place, avancer par petits changements vérifiables et privilégier le travail direct sur GitHub lorsque possible. Le propriétaire utilise principalement son téléphone Android : donne des instructions mobiles simples et n'exige pas de PC.

Ne redemande pas les décisions déjà consignées ici. Ne recommence pas le projet, ne remplace pas l'architecture sans justification, n'ajoute ni Cloudflare ni Supabase au relais actuel, ne crée pas de mot de passe/secret de relais, n'active pas d'API payante et n'utilise jamais les cotes comme facteur prédictif.

À chaque reprise, commence par vérifier les fichiers et les rapports actuels du dépôt : ce document est une mémoire de projet, mais **le code et les données les plus récents font foi**. Mets ce document à jour lorsque l'état change.


---

## Continuité entre les sessions

Pour reprendre le travail après une pause, une coupure ou dans une nouvelle conversation, lire en priorité le **[Carnet de reprise](../.github/project-memory/CARNET-DE-REPRISE.md)**. Il indique le dernier point atteint, les tâches validées ou non, les tests réellement effectués, les blocages et la prochaine action exacte. Mettre ce carnet à jour à chaque étape importante. Le présent cahier des charges décrit les objectifs durables ; le carnet de reprise décrit l'avancement opérationnel. En cas de différence, vérifier les derniers commits et le code réel du dépôt.


### 25 décembre 2026 — Organisation définitive des rubriques confirmée par le propriétaire
- Décision enregistrée : huit rubriques indépendantes — Accueil, À venir, En direct, Analyses, Banque de données, Archives, Pilotage et IA locale.
- Accueil : uniquement les rencontres dont le coup d'envoi est dans les prochaines 24 heures, avec fenêtre glissante.
- À venir : toutes les rencontres futures confirmées.
- En direct : uniquement les rencontres déclarées live par une source ; ne jamais déduire le live de l'heure seule.
- Analyses : uniquement les matchs réellement analysés, en cartes/carrés ; clic pour consulter l'analyse complète.
- Banque de données, Archives, Pilotage et IA locale : chacune conserve exclusivement son rôle décrit dans le tableau de la section 5.1.
- Cycle de vie : À venir → En direct → Archives, avec apparition temporaire dans Accueil lorsque le match entre dans la fenêtre de 24 heures.
- Navigation : chaque rubrique doit être une page indépendante ; aucun retour automatique à Accueil pendant le défilement.
- **Statut :** exigences enregistrées et approuvées ; implémentation complète non encore vérifiée. Prochaine priorité : auditer les pages et les liens, puis implémenter la séparation réelle et tester les filtres/statuts sans épuiser les quotas.


## 5.2 Objectif global de la plateforme — clarification du propriétaire

Expert Coupon doit devenir une **plateforme intelligente d'analyse et de simulation sportive mondiale et multi-sports**, et non un simple calendrier de rencontres.

La chaîne fonctionnelle attendue est la suivante :

1. **Collecter** des rencontres et des données sportives réelles, pour plusieurs sports et compétitions à travers le monde.
2. **Vérifier** les identifiants, dates, statuts, résultats et statistiques par provenance, fraîcheur et recoupement ; isoler les contradictions et les données non confirmées.
3. **Enrichir la mémoire sportive** avec l'historique des équipes et joueurs, leur forme, les résultats et, lorsque les sources les fournissent, les événements détaillés : tirs, tirs cadrés, corners, cartons, fautes, coups francs, touches, buts par période, buteurs et passeurs.
4. **Coordonner des spécialistes** par sport et domaine, sous la supervision d'un coordinateur central. Une mission n'est considérée comme exécutée que si une sortie vérifiable existe.
5. **Alimenter un simulateur indépendant** avec des données sportives vérifiées et antérieures au coup d'envoi. Les cotes, marchés et pronostics des bookmakers restent strictement exclus des variables prédictives.
6. **Produire une analyse complète** qui sépare clairement faits observés, calculs du modèle, hypothèses, limites et informations inconnues.
7. **Évaluer les résultats et les analyses passées** pour mesurer les erreurs, la calibration et la qualité réelle des modèles, sans réécrire rétroactivement les prévisions.
8. **Améliorer progressivement** la couverture, les sources, les contrôles, les modèles et la coordination à partir de preuves et de résultats réels.

Règle supérieure : **mieux vaut ne pas produire d'analyse que fabriquer une donnée, une statistique, une composition, un statut ou une certitude.** Une donnée absente doit rester explicitement indisponible. Les sources gratuites et leurs quotas sont prioritaires ; aucune API payante ne peut être activée sans accord explicite.

## 5.3 État de l'implémentation des rubriques — 25 décembre 2026

Premier lot de séparation réellement engagé dans le dépôt :

- `index.html` : Accueil limité aux rencontres de statut source `upcoming` dont le coup d'envoi se situe dans les 24 prochaines heures. La fenêtre est recalculée côté navigateur chaque minute, sans nouvelle collecte réseau.
- `calendar.html` : rubrique À venir ; le rendu n'affiche que les rencontres explicitement `upcoming` dont l'heure n'est pas dépassée.
- `scripts/calendar-organizer.mjs` : génération du calendrier limitée aux statuts futurs confirmés ; les rencontres live, terminées ou au statut inconnu ne sont pas versées dans cette rubrique.
- `live.html` : nouvelle page indépendante ; elle ne retient que `status === live` publié dans les données.
- `analysis.html` : nouvelle page indépendante ; elle rassemble les simulations publiées et les analyses dont le statut est réellement disponible, avec cartes compactes et ouverture d'une fiche.
- Les huit pages disposent d'une navigation commune : Accueil, À venir, En direct, Analyses, Banque de données, Archives, Pilotage et IA locale.
- `scripts/validate-site.mjs` inclut désormais les huit pages dans le contrôle syntaxique des scripts intégrés.

**État :** code publié sur `main`. Le contrôle syntaxique des huit scripts de page a réussi par compilation ; les scripts Node ont également été contrôlés en tant que modules. L'exécution complète de GitHub Actions et le test réel sur le téléphone restent à confirmer. Ce lot ne suffit pas à déclarer toute l'organisation terminée : les données, le cycle de vie, les cartes d'analyse et la navigation mobile doivent encore être validés en conditions réelles.


### Complément — preuve de source et stabilité du défilement

- Les cartes de l'Accueil, d'À venir et d'En direct exigent maintenant une URL de source HTTP(S) publiée ; une rencontre sans URL consultable est écartée de ces listes.
- La vérification périodique de la fenêtre de 24 heures ne reconstruit l'Accueil que si la liste des rencontres change. Cela évite de réinjecter inutilement tout le contenu DOM à chaque minute et de réintroduire un saut de défilement.
- La page En direct compare la signature des rencontres publiées et ne reconstruit les cartes que lorsque les données changent.
- Le contrôle GitHub Actions a validé l'étape « Validate inline JavaScript » sur un déploiement récent après la correction des expressions de validation des URL. Le dernier déploiement doit encore être vérifié comme terminé.


## 5.4 Banque de données et archives — fonctions internes

La Banque de données et les Archives sont des ressources internes de mémoire sportive et de travail des agents. Elles ne doivent pas être traitées comme des rubriques éditoriales destinées aux visiteurs du site.

- La banque conserve les rencontres, résultats, historiques d'équipes et joueurs, statistiques disponibles, observations et preuves de source.
- Les archives conservent les rencontres terminées et les rencontres passées dont le résultat n'a pas pu être confirmé, en gardant une distinction stricte entre ces deux statuts.
- Les données brutes et historiques servent aux agents spécialisés et au simulateur ; elles ne doivent pas être mélangées aux analyses présentées comme vérifiées.
- Un agent permanent d'étude des archives doit parcourir les historiques après les cycles de collecte, produire des profils et constats réutilisables, mesurer la couverture, repérer les lacunes et préparer des données utiles aux futures analyses.
- L'agent doit exclure les rencontres `past_result_unconfirmed`, les scores absents, les sources non vérifiables et toute donnée sans provenance suffisante.
- Les résultats d'étude doivent conserver le sport, la compétition, la date, l'échantillon, la source, l'URL et la date de vérification.
- Aucune modification automatique des probabilités ou paramètres du simulateur à partir des archives : les constats doivent d'abord être évalués et validés.

**Limite de confidentialité à résoudre :** le dépôt et GitHub Pages sont actuellement publics. Retirer Banque de données et Archives de la navigation ne rendrait pas les fichiers JSON privés ; une vraie confidentialité nécessitera un dépôt privé ou un stockage/API authentifié séparé. Ne pas annoncer ces données comme privées tant que cette architecture n'est pas en place.


## 5.4 Banque de données et Archives — espaces internes de mémoire

Clarification confirmée par le propriétaire le 25 décembre 2026 :

- **Banque de données** et **Archives** ne sont pas des rubriques principales destinées à la navigation courante.
- Elles deviennent des outils internes de mémoire sportive et de recherche, accessibles depuis le Pilotage. Elles ne doivent pas encombrer les rubriques publiques Accueil, À venir, En direct et Analyses.
- La Banque de données conserve les rencontres, résultats, équipes, joueurs lorsque disponibles, statistiques, sources, preuves et dates de vérification.
- Les Archives conservent l'historique, y compris les rencontres passées dont le résultat reste non confirmé ; ces dernières ne doivent jamais être assimilées à des résultats terminés.
- Un agent spécialisé d'étude des archives travaille à chaque cycle de coordination. Il construit des profils historiques d'équipes, des confrontations directes, des statistiques de compétition et les informations de buteurs réellement présentes dans les sources.
- Le simulateur peut réutiliser les résultats historiques uniquement si la rencontre est explicitement terminée, que le score est structuré, que l'URL source et la date de vérification existent, et que les données sont antérieures au coup d'envoi étudié.
- Les confrontations directes peuvent être montrées comme contexte, mais ne doivent pas être injectées dans les probabilités tant que leur rôle n'a pas été validé par une évaluation indépendante.
- Les résultats historiques conservent leur provenance ; aucune donnée absente n'est remplacée par zéro ou estimée.

**Limite technique à ne pas masquer :** le dépôt GitHub et GitHub Pages sont actuellement publics. Retirer ces outils de la navigation principale et ajouter `noindex,nofollow` les rend moins visibles dans l'interface et les moteurs de recherche, mais ne les rend pas privés ni protégés contre un accès direct aux URL ou aux fichiers JSON. Une véritable confidentialité nécessitera ultérieurement un dépôt privé et/ou un backend avec authentification et contrôle d'accès. Ne jamais présenter la configuration actuelle comme une protection de sécurité.

## 5.5 Avancement — mémoire historique interne et agent d'étude

- Les anciennes pages séparées `database.html` et `archive.html` ne font pas partie des six pages de navigation publique. Le Pilotage expose un panneau interne de suivi de la mémoire sportive ; les données détaillées restent dans les fichiers de travail des agents.
- Le panneau du Pilotage affiche les compteurs issus de `data/system-status.json` : volume archivé, résultats vérifiés étudiés, profils d'équipes et confrontations directes.
- Après l'archivage, `scripts/archive-research-agent.mjs` étudie les rencontres explicitement terminées, exige un score structuré et une preuve de source horodatée, puis produit `data/archive-research.json`.
- `scripts/archive-study-agent.mjs` audite la couverture et prépare `data/archive-study.json` et `data/archive-intelligence.json`, sans transformer les statistiques absentes en zéros.
- `scripts/build-knowledge-base.mjs` importe les résultats historiques vérifiés dans `data/match-knowledge.json`. Le simulateur consulte la mémoire historique avant le coup d'envoi, sur une fenêtre limitée, et sépare les confrontations directes du calcul principal.
- Le workflow conserve les rapports de recherche et d'intelligence dans Git afin que la mémoire puisse être réutilisée entre les cycles ; une validation dédiée contrôle la cohérence des preuves, des index et de la base centrale.
- Ces agents sont automatisés et déterministes, pas des LLM autonomes. Ils ne peuvent exploiter que les preuves réellement conservées dans les archives.


## 5.4 Banque de données et archives — fonctionnement exclusivement interne

Décision du propriétaire :

- **Banque de données** et **Archives** ne sont pas des rubriques destinées à la navigation courante de l'utilisateur. Elles ne doivent pas apparaître dans la navigation principale ni dans les raccourcis d'Accueil. L'accès technique de maintenance peut rester disponible depuis Pilotage.
- La banque de données conserve les fiches, statistiques réellement disponibles, résultats, historiques, sources, URL, dates de vérification, échantillons et limites.
- Les archives conservent l'historique des rencontres terminées et les données originales nécessaires aux audits.
- Un agent dédié à l'étude des archives travaille automatiquement après les cycles de collecte/coordination. Il contrôle la preuve source et le score final, établit des profils historiques par équipe/sport/compétition et les confrontations directes, puis produit un rapport de couverture et de qualité.
- Ses résultats alimentent la mémoire sportive réutilisable pour les agents spécialisés et le simulateur. Il transmet l'échantillon, la période, la provenance et les lacunes ; l'historique ne prouve jamais une composition ou une forme actuelle.
- Les archives sans statut terminé confirmé, sans score final structuré ou sans source vérifiable restent conservées pour audit mais sont exclues des statistiques réutilisables.
- Les archives ne modifient pas automatiquement les paramètres du simulateur : tout ajustement doit être soutenu par une évaluation chronologique suffisante et vérifiable.
- Navigation utilisateur : Accueil, À venir, En direct, Analyses, Pilotage et IA locale.

**Implémentation déjà présente dans le dépôt :**
- `scripts/archive.mjs` classe les rencontres terminées et met à jour `data/archive/`.
- `scripts/study-archive.mjs` parcourt les archives et calcule les profils et résultats historiques vérifiés.
- `scripts/archive-study-agent.mjs` produit le rapport d'audit de couverture (`data/archive-study.json`) et l'index réutilisable (`data/archive-intelligence.json`).
- `scripts/build-knowledge-base.mjs` importe les profils de `data/archive-intelligence.json` dans la mémoire sportive réutilisable ; le simulateur consulte aussi `data/archive-research.json`.
- `.github/workflows/agents.yml` exécute l'étude historique, son audit et la construction de la banque de connaissances après la collecte/coordination ; le rapport canonique `data/archive-research.json` est conservé.
- `scripts/brain-director.mjs` suit la fraîcheur et les résultats de l'agent historique.

**Limite de confidentialité :** masquer ces modules dans la navigation et utiliser `noindex` ne rend pas les fichiers privés. Tant que le dépôt GitHub et GitHub Pages sont publics, les données commitées peuvent rester consultables par URL directe. Une confidentialité réelle nécessitera un dépôt privé et/ou un stockage/backend privé authentifié.


### Correction de câblage de l'agent historique — 25 décembre 2026

- Le workflow a été raccordé explicitement au couple actif `scripts/study-archive.mjs` puis `scripts/archive-study-agent.mjs`, dans cet ordre et une seule fois.
- L'étape d'audit écrit `data/archive-study.json` et `data/archive-intelligence.json`. Ce dernier est consommé par `scripts/build-knowledge-base.mjs`, puis la mémoire est disponible pour les agents et les analyses.
- Le simulateur lit également `data/archive-research.json` et signale l'âge de la recherche historique ; les données anciennes ne doivent pas être utilisées lorsque la mémoire a dépassé la fenêtre de fraîcheur.
- Le coordinateur central référence maintenant les deux scripts réellement exécutés.


## 5.4 Clarification propriétaire — Banque de données et Archives internes

Cette clarification remplace, pour ces deux rubriques, toute exigence antérieure de pages publiques visibles dans la navigation.

- **Banque de données : module interne.** La mémoire structurée (rencontres, équipes, résultats, sources, preuves, statistiques disponibles, historiques et liens) sert aux agents, au coordinateur et au simulateur. Elle n'est pas une rubrique publique de consultation.
- **Archives : module interne.** Les rencontres terminées et les historiques sont conservés dans le stockage de travail. Les archives ne doivent pas être téléchargées ni affichées dans l'interface publique.
- **Agent d'étude historique :** `scripts/study-archive.mjs` prépare les résultats historiques à partir des archives ; `scripts/archive-study-agent.mjs` audite la couverture, les scores, les sources et les performances passées, puis produit l'index historique réutilisable `data/archive-intelligence.json`. Le rapport `data/archive-research.json` alimente aussi la mémoire structurée et le simulateur.
- **Réutilisation :** le simulateur ne peut utiliser que les résultats finaux explicitement confirmés, avec URL et horodatage de vérification, compatibles avec le sport et l'identité des équipes, et antérieurs au coup d'envoi analysé. Les archives incertaines restent exclues des calculs.
- **Chaîne interne :** archivage confirmé → étude historique → audit/indice de recherche → banque de connaissances → simulateur → évaluation des prédictions.
- **Interface publique :** la navigation principale ne présente que six espaces : Accueil, À venir, En direct, Analyses, Pilotage et IA locale. Les anciennes pages `database.html` et `archive.html` ne sont pas incluses dans l'artefact GitHub Pages.
- **Publication sélective :** `.github/workflows/pages.yml` construit `_site` avec les six pages publiques et uniquement les fichiers JSON nécessaires à leur affichage. Les dossiers/fichiers internes `data/archive/`, `data/archive-research.json`, `data/archive-study.json`, `data/archive-intelligence.json` et `data/match-knowledge.json` ne sont pas copiés dans l'artefact Pages.

**Limite de confidentialité à ne pas masquer :** le dépôt GitHub est actuellement public. L'exclusion de l'artefact Pages retire ces données du site publié, mais ne les rend pas privées dans GitHub : les fichiers committés restent consultables dans le dépôt public. Une confidentialité réelle exige un dépôt privé ou un stockage/backend privé authentifié. Ne jamais prétendre le contraire.


### Mise à jour d'architecture — agent historique unique

La chaîne active est simplifiée et le présent paragraphe remplace les références précédentes à deux scripts d'étude comme étapes autonomes :

- `scripts/archive-research-agent.mjs` est l'unique agent programmé pour étudier les archives. Il lit les années archivées, retient les rencontres explicitement terminées, exige un score final exploitable et une preuve source horodatée, puis construit les profils d'équipes, les résultats récents, les confrontations directes et les comptes de couverture.
- Sa sortie canonique est `data/archive-research.json`.
- `scripts/build-knowledge-base.mjs` intègre les résultats vérifiés à la mémoire structurée `data/match-knowledge.json`.
- `scripts/simulate-matches.mjs` lit le rapport historique avec un contrôle de fraîcheur, de source et de date antérieure au coup d'envoi.
- `scripts/brain-director.mjs` contrôle la fraîcheur de l'agent historique et ne le marque terminé que lorsqu'un rapport récent existe.
- Le workflow actif exécute une seule fois l'agent historique après l'archivage, puis construit la mémoire et lance le simulateur. Les anciens scripts d'étude séparés ne sont plus des étapes du workflow actif.


### Rectification d'architecture — mémoire historique interne (25 décembre 2026)

Cette section prévaut sur les anciennes descriptions de l'agent d'archives si elles citent des scripts ou index désormais non exécutés.

- Un seul agent actif d'étude historique est déclaré : `archive-research-agent`, exécuté par `scripts/archive-research-agent.mjs`.
- Sa sortie canonique est `data/archive-research.json`, contenant les historiques vérifiés par équipe, les confrontations, les compétitions, les sources, les buteurs disponibles et les métadonnées de couverture.
- `scripts/build-knowledge-base.mjs` intègre ensuite les résultats historiques admissibles dans `data/match-knowledge.json`.
- `scripts/simulate-matches.mjs` lit directement `data/archive-research.json` et ne retient que les résultats antérieurs au coup d'envoi, sourcés et vérifiés, dans sa fenêtre de fraîcheur.
- Le coordinateur central suit la fraîcheur et la couverture de `archive-research-agent` dans `data/brain-orders.json`.
- La chaîne active est : archivage → agent de recherche historique → banque centrale → simulateur → évaluation des résultats.
- `scripts/archive-study-agent.mjs` est un ancien module d'audit secondaire et n'est pas requis dans le cycle actif actuel.
- Les modules Banque de données et Archives restent internes au fonctionnement des agents ; aucune page dédiée ni fichier d'archive brut n'est copié dans l'artefact GitHub Pages.


## 5.4 Décision du propriétaire — Banque de données et Archives en interne

**Décision plus récente :** la Banque de données et les Archives ne sont plus des rubriques destinées à la navigation courante du public. Elles deviennent des espaces de stockage et de travail internes à la plateforme.

### Navigation publique
La navigation principale comporte six rubriques seulement :
1. Accueil
2. À venir
3. En direct
4. Analyses
5. Pilotage
6. IA locale

Aucun lien de navigation vers `database.html` ou `archive.html` ne doit être ajouté. Ces pages ne sont pas nécessaires dans l'interface publique. Les fichiers de données internes restent gérés par les workflows et scripts du dépôt.

### Stockage interne
- Archives historiques : `data/archive/index.json` et `data/archive/matches-YYYY.json`.
- Banque de connaissances sportives : `data/match-knowledge.json`.
- Étude et index réutilisable des archives : `data/archive-research.json`.
- Les données historiques, la provenance, les résultats confirmés et les profils ne doivent pas être exposés comme une rubrique publique.
- Le workflow GitHub Pages doit publier uniquement les pages HTML publiques et les JSON strictement nécessaires au fonctionnement de l'interface. Il ne doit jamais copier `data/archive/`, `data/match-knowledge.json` ni `data/archive-research.json` dans le site public.

### Agent permanent d'étude des archives
Le script `scripts/archive-research-agent.mjs` est l'agent chargé d'étudier les archives à chaque cycle de coordination, après l'archivage et avant la construction de la base de connaissances et la simulation.

Ses missions :
1. Parcourir les archives par année et sport.
2. Séparer les rencontres explicitement terminées des rencontres dont le résultat reste incertain.
3. N'accepter dans la mémoire statistique que les résultats accompagnés d'un score exploitable et d'une preuve de source horodatée.
4. Construire des historiques d'équipes, formes récentes, confrontations directes, compétitions, sources et buteurs lorsque les événements sont réellement disponibles.
5. Produire un index interne consultable par le simulateur et les agents spécialisés.
6. Signaler les volumes étudiés, les données acceptées et les motifs de rejet.
7. Ne jamais transformer une donnée absente ou incertaine en fait.

### Réutilisation future par le simulateur
`scripts/simulate-matches.mjs` doit lire `data/archive-research.json` seulement si l'étude est suffisamment récente et contient des résultats confirmés. Il peut alors utiliser les historiques vérifiés des équipes et les confrontations antérieures au coup d'envoi. Les confrontations directes restent un contexte explicatif et ne doivent pas être injectées dans les probabilités si le modèle ne les utilise pas explicitement.

### Confidentialité et publication
« Interne » signifie non présenté dans la navigation publique et non inclus dans l'artefact GitHub Pages. Les fichiers restent présents dans le dépôt GitHub de travail et sont consommés par les workflows. Attention : le dépôt `pretchi/expert-coupon-noca` est actuellement public. Les archives et bases internes ne sont pas publiées dans l'artefact Pages, mais leurs fichiers bruts restent consultables dans le dépôt public. « Non affiché sur le site » ne signifie donc pas « confidentiel ». Une confidentialité réelle nécessitera un stockage privé séparé ou un changement de visibilité du dépôt, à décider sans casser GitHub Pages.

### État observé le 25 décembre 2026
- La navigation des six pages HTML existantes ne comporte aucun lien vers `database.html` ou `archive.html`.
- `.github/workflows/pages.yml` assemble explicitement le site avec six pages et quatre JSON publics (`matches.json`, `calendar.json`, `simulation-lab.json`, `system-status.json)); les dossiers d'archives et les bases internes ne sont pas copiés.
- `.github/workflows/agents.yml` exécute `scripts/archive-research-agent.mjs` après `scripts/archive.mjs` et avant `scripts/build-knowledge-base.mjs` et `scripts/simulate-matches.mjs`.
- Le simulateur sait fusionner les historiques vérifiés de `archive-research.json` avec les résultats historiques de la base de connaissances et les données de la rencontre.
- Le validateur couvre les six pages publiques existantes.
- **Contrôle à finir :** confirmer qu'un cycle récent a bien généré et commité `data/archive-research.json`, puis vérifier dans `data/simulation-lab.json` que la mémoire d'archives est fraîche et réellement utilisée. Ne pas annoncer cette utilisation comme active tant que ces deux preuves ne sont pas visibles.


## 5.4 Banque de données et archives — fonctionnement interne obligatoire

Décision complémentaire du propriétaire : la Banque de données et les Archives ne doivent plus être des rubriques de consultation dans le site utilisateur. Elles restent au cœur du système, invisibles dans la navigation publique, et sont utilisées par les agents spécialisés et le simulateur.

- Les interfaces publiques `database.html` et `archive.html` ont été retirées du site.
- La navigation des six pages publiques ne propose plus de lien vers ces interfaces.
- Les données brutes restent organisées dans `data/archive/` et la mémoire sportive consolidée dans `data/match-knowledge.json`.
- L'agent `archive-research-agent` parcourt les archives annuelles après le traitement d'archivage et produit `data/archive-research.json`.
- L'agent sépare les rencontres explicitement terminées des rencontres passées dont le résultat reste inconnu. Un bilan W/D/L ou un score n'est calculé que lorsqu'un score final et une preuve source horodatée existent.
- L'index historique conserve les profils par équipe et sport, compétitions, confrontations, résultats récents, événements de buts et buteurs lorsque ces champs sont réellement disponibles, avec URL et horodatage.
- `scripts/build-knowledge-base.mjs` réinjecte les résultats historiques vérifiés dans la mémoire centrale ; `scripts/simulate-matches.mjs` peut ensuite les consulter comme historique antérieur au coup d'envoi.
- Le coordinateur diffuse le chemin et l'état de cette mémoire aux spécialistes ; l'agent central décide quand une référence historique est pertinente.
- L'agent de surveillance des archives continue de vérifier l'index annuel et les volumes conservés.

**Limite de confidentialité à connaître :** retirer les pages de la navigation ne rend pas les fichiers JSON privés. Tant que le dépôt GitHub reste public, les données sous `data/` peuvent être consultées directement dans le dépôt. Une confidentialité réelle nécessiterait un dépôt privé ou un stockage privé séparé ; aucun changement de visibilité du dépôt n'est effectué sans accord explicite.

**État de réalisation :** les deux interfaces publiques ont été supprimées et les liens retirés. Le pipeline existant de recherche historique, de consolidation et de simulation est présent dans le code ; son exécution réelle sur le dernier commit doit être confirmée par GitHub Actions avant de marquer l'agent comme opérationnel.


### Décision de continuité — version faisant foi pour l'étude des archives (25-12-2026)

Les anciennes mentions de `study-archive.mjs`, `archive-study-agent.mjs`, `archive-study.json` et `archive-intelligence.json` dans les notes historiques sont obsolètes. Elles ne décrivent plus le pipeline actif.

La seule chaîne active est :
`archive.mjs` → `archive-research-agent.mjs` → `build-knowledge-base.mjs` → `simulate-matches.mjs` → `track-prediction-outcomes.mjs`.

Le seul rapport canonique de recherche historique est `data/archive-research.json`. Le Pilotage affiche ce rapport ; il ne doit pas charger de second rapport d'audit qui n'est plus généré. Le simulateur et la banque de connaissances doivent consommer les champs réellement présents dans ce rapport (`teams[*].last_results`, `head_to_head`, couverture et provenance).

La Banque de données et les Archives ne sont plus des pages HTML publiques. Leur contenu est une mémoire interne du pipeline et n'est pas proposé comme rubrique dans la navigation utilisateur. La limite de confidentialité du dépôt public reste applicable : les fichiers versionnés peuvent être lus par accès direct au dépôt.


### Contrôle du 25 décembre 2026 après le cycle de 18:33 UTC

L'agent a effectivement produit sa mémoire et le coordinateur a enregistré sa mission comme terminée :

- Archives parcourues : **3 923** fiches.
- Rencontres explicitement terminées examinées : **3 222**.
- Résultats acceptés avec score exploitable et preuve de source horodatée : **3 173**.
- Fiches écartées car statut final non confirmé : **701**.
- Fiches écartées car score manquant : **49**.
- Profils d'équipes : **408** ; paires de confrontations directes : **2 240**.
- Matchs avec données de mi-temps : **3 140** ; événements de but : **3 028** ; buteurs nommés : **2 088**.
- Couverture actuelle de cette mémoire : football seulement, avec OpenLigaDB comme source principale.

Le fichier `data/archive-research.json` a été généré le `2026-12-25T18:33:23.309Z`. `data/brain-orders.json` et `data/system-status.json` marquent `archive-research-agent` comme `completed`.

Le simulateur a consommé cette mémoire fraîche : `archive_research_used: true`, 3 173 résultats archivés confirmés disponibles et 15 confrontations directes vérifiées trouvées. En revanche, `fixtures_with_archived_history: 0` pour les 105 simulations publiées : les profils d'équipes archivés n'ont pas encore de correspondance exploitable avec les équipes de ces rencontres. Le prochain travail doit améliorer la couverture et la résolution d'identité des équipes sans associer des noms par supposition.

**Interprétation de « vérifié » :** score final accompagné d'une URL source et d'un horodatage ; cela ne signifie pas que chaque score a été recoupé par deux fournisseurs indépendants. Le lot actuel ne prouve pas encore une mémoire mondiale et multi-sports complète.

### Limite importante de confidentialité

Le dépôt GitHub `pretchi/expert-coupon-noca` est actuellement public. Le workflow Pages exclut bien les archives et bases internes de l'artefact du site, mais les fichiers versionnés dans le dépôt public restent consultables sur GitHub. « Interne au site » ne signifie donc pas « privé/confidentiel ». Pour empêcher aussi l'accès public aux archives sur GitHub, le propriétaire devra rendre le dépôt privé depuis les paramètres GitHub ou déplacer les données vers un stockage privé autorisé. Ne pas prétendre que le dépôt actuel est privé.


## 5.4 Décision du propriétaire — Banque de données et Archives exclusivement internes

Décision confirmée le 25 décembre 2026 : **la Banque de données et les Archives ne sont pas des rubriques destinées à la navigation de l'utilisateur.** Elles constituent la mémoire de travail interne de la plateforme.

- **Banque de données interne :** conserver les rencontres, résultats, profils d'équipes, statistiques réellement disponibles, historiques, identifiants, sources, URL, licences et dates de vérification. Elle alimente les spécialistes, les contrôles et le simulateur.
- **Archives internes :** conserver l'historique par année sans supprimer les preuves ni transformer une rencontre passée non confirmée en résultat final.
- **Agent mémoire historique :** à chaque cycle de données, étudier les archives, vérifier le statut terminé, le score numérique, la provenance et l'horodatage ; construire des index par sport, équipe, compétition et confrontation ; mesurer les lacunes et la couverture.
- **Réutilisation :** transmettre au simulateur et aux spécialistes les résultats confirmés pertinents, avec taille d'échantillon, période, sport, compétition et source. Exclure les résultats sans preuve.
- **Limites :** un score ne permet pas de déduire les tirs, corners, cartons, fautes, compositions ou blessures. L'historique ne prouve pas la forme actuelle. Aucun apprentissage automatique ne doit modifier les paramètres du simulateur sans backtest chronologique suffisant.
- **Navigation :** seules six pages restent accessibles depuis le menu : Accueil, À venir, En direct, Analyses, Pilotage et IA locale. Les fichiers de données internes ne sont pas présentés comme des pages du site.

**Architecture actuelle :** `data/archive/` pour les fichiers historiques ; `data/archive-research.json` pour l'étude et l'index de recherche ; `data/archive-study.json` pour l'audit de couverture ; `data/archive-intelligence.json` pour la récupération historique ; `data/match-knowledge.json` pour la banque centrale consommée par les agents et le simulateur. Le workflow doit exécuter l'agent d'étude des archives avant la construction de la banque centrale et la simulation, puis valider les sorties avant réutilisation.

**Précision de confidentialité :** « interne » signifie ici non exposé dans la navigation et utilisé par les processus de la plateforme. Les fichiers JSON conservés dans un dépôt GitHub Pages public restent techniquement consultables par URL ; ils ne constituent pas un stockage confidentiel.


### État effectif après mise en place des ressources internes — 25 décembre 2026

- Les pages publiques sont limitées à six espaces : Accueil, À venir, En direct, Analyses, Pilotage et IA locale. Les anciens fichiers d'interface Banque de données et Archives ne sont plus présents à la racine du site.
- Le workflow Pages assemble explicitement un dossier `_site` avec les six pages et seulement les données nécessaires à leur affichage : `matches.json`, `calendar.json`, `simulation-lab.json` et `system-status.json`. Les archives annuelles, la recherche historique et la banque de connaissances ne sont pas copiées dans le site publié.
- Le bloc « Outils internes · mémoire sportive » du Pilotage ne lit plus les rapports historiques bruts ; il affiche uniquement leur résumé contenu dans `system-status.json`.
- Le validateur du site refuse désormais qu'une page publique référence directement `data/archive/`, `archive-research.json`, `archive-study.json`, `archive-intelligence.json` ou `match-knowledge.json`.
- Chaîne interne active : `scripts/archive.mjs` → `scripts/archive-research-agent.mjs` → `scripts/archive-study-agent.mjs` (audit/index de récupération) → `scripts/build-knowledge-base.mjs` → `scripts/validate-archive-memory.mjs` → `scripts/simulate-matches.mjs`.
- Le simulateur lit désormais directement le rapport canonique `data/archive-research.json`, avec contrôle de fraîcheur (36 h), de sport, de date antérieure au coup d'envoi, d'URL source et d'horodatage de vérification. Les résultats historiques sont des observations ; ils ne doivent pas être confondus avec des statistiques détaillées du prochain match.
- Dernier rapport disponible au moment de cette mise à jour : 3 923 archives lues, 3 222 explicitement terminées, 3 173 résultats retenus avec score et source horodatée, 701 entrées rejetées pour statut non confirmé, 49 sans score exploitable, 408 profils d'équipes et 2 240 paires de confrontations. Couverture observée : football uniquement, avec OpenLigaDB comme source de ces résultats ; ne pas présenter cela comme une couverture multi-sources ou multi-sports complète.
- La génération de simulation précédant le dernier raccordement signalait `archive_research_used: false`. Le code est maintenant raccordé au rapport canonique ; le prochain cycle GitHub Actions doit confirmer son utilisation réelle avant de considérer ce point validé.
- **Confidentialité :** le site Pages n'expose plus les fichiers internes, mais le dépôt GitHub reste public. Les fichiers committés restent consultables depuis GitHub ; une confidentialité réelle exige un dépôt privé ou un stockage privé authentifié.


### État actif vérifié — chaîne interne d'étude historique (25 décembre 2026, dernier contrôle)

La chaîne actuellement présente dans `main` comprend deux étapes complémentaires, et non deux études concurrentes :

1. `scripts/archive-research-agent.mjs` lit les archives et produit `data/archive-research.json` avec les résultats finaux vérifiés, les profils, les confrontations, les sources et la couverture.
2. `scripts/archive-study-agent.mjs` audite cette recherche, mesure la couverture historique et l'évaluation des prévisions, puis produit `data/archive-study.json` et `data/archive-intelligence.json` pour la récupération interne.
3. `scripts/build-knowledge-base.mjs` intègre les résultats historiques vérifiés à la mémoire sportive.
4. `scripts/validate-archive-memory.mjs` vérifie la cohérence des archives, les preuves et la mémoire réutilisable.
5. `scripts/simulate-matches.mjs` consulte l'index d'intelligence historique récent ; les résultats sont filtrés par sport, provenance, vérification et antériorité au coup d'envoi.

Le workflow actif exécute ces étapes dans cet ordre après l'archivage. Le site Pages est assemblé dans `_site` à partir des six pages utilisateur et de quatre fichiers de données nécessaires à l'affichage ; les fichiers annuels d'archives et les rapports internes de recherche ne sont pas copiés dans l'artefact Pages. Le dépôt GitHub reste public : les fichiers versionnés peuvent toutefois être consultés directement dans le dépôt.

Ne pas retirer ces étapes sans vérifier les contrats de fichiers du simulateur et du validateur. Les anciennes notes parlant d'une seule sortie canonique peuvent être lues comme historiques ; la chaîne ci-dessus est la référence opérationnelle la plus récente.


## 5.4 Banque de données et archives — mémoire interne, non rubrique publique

Décision du propriétaire : **la Banque de données et les Archives sont des composants internes de la plateforme**. Elles ne doivent pas apparaître comme des pages ou des destinations dans la navigation utilisateur principale. Elles ne doivent pas encombrer les rubriques Accueil, À venir, En direct ou Analyses.

- Les fichiers structurés restent gérés dans `data/` : archives annuelles, index d'archives, banque de connaissances, recherche historique, intelligence d'archives, rapports et registre des sources.
- La conservation d'une rencontre dans les archives ne signifie pas que son résultat est confirmé. Seules les rencontres explicitement terminées, avec score exploitable, URL source et horodatage de vérification, alimentent les statistiques historiques.
- Les archives sans preuve suffisante restent conservées comme éléments non confirmés, mais sont exclues des calculs de forme, bilans, confrontations et simulations.
- Les statistiques absentes (corners, tirs, cartons, fautes, événements joueurs, etc.) restent inconnues ; elles ne sont jamais reconstituées à partir du score final.
- Le tableau Pilotage peut exposer un résumé opérationnel de cette mémoire (volume conservé, résultats confirmés, équipes étudiées, confrontations et fraîcheur de l'agent), mais pas transformer la banque ou les archives en pages publiques de navigation.
- Les fichiers JSON du dépôt GitHub Pages restent techniquement téléchargeables tant que le dépôt est public. « Interne » signifie ici interne à l'architecture et absent de l'interface de navigation, et non secret ou protégé par authentification. Une confidentialité réelle nécessiterait une architecture privée distincte.

### Agent d'étude des archives et restitution au simulateur

Le rôle existant `archive-research-agent` et le traitement `scripts/archive-study-agent.mjs` sont conservés et renforcés ; ne pas créer un agent concurrent inutile.

Chaîne obligatoire à chaque cycle de données :
1. `scripts/archive.mjs` conserve les rencontres archivées et sépare les statuts terminés confirmés des résultats incertains.
2. `scripts/archive-research-agent.mjs` étudie les archives annuelles, contrôle les preuves et construit les profils d'équipes, historiques de résultats, confrontations, compétitions et buteurs documentés.
3. `scripts/archive-study-agent.mjs` audite la couverture et la qualité, puis publie `data/archive-study.json` et `data/archive-intelligence.json`, mémoire interne structurée pour réutilisation.
4. `scripts/build-knowledge-base.mjs` enrichit la base de connaissances.
5. `scripts/validate-archive-memory.mjs` vérifie les preuves, les dates, les scores et la cohérence avant utilisation.
6. `scripts/simulate-matches.mjs` consulte désormais en priorité `data/archive-intelligence.json` lorsque cette mémoire est fraîche et possède des scores confirmés ; sinon, il peut revenir à `data/archive-research.json` si cette dernière est fraîche. Il ne consomme que les résultats antérieurs au coup d'envoi, avec URL source et horodatage valides.
7. Le coordinateur et Pilotage rendent visibles l'état réel, les volumes et les éventuels blocages. Le mode d'exécution doit rester qualifié de déterministe tant qu'un véritable LLM n'exécute pas ces missions.

Le workflow `.github/workflows/agents.yml` exécute l'étude des archives avant la simulation et doit se déclencher si le script d'étude est modifié. Aucune archive ne peut être supprimée uniquement parce qu'elle n'est pas immédiatement utile : elle est conservée pour une recherche future.

Règle de restitution : quand une future analyse demande l'historique d'une équipe, d'un joueur, d'une compétition ou d'une confrontation, l'agent doit retrouver les données pertinentes, fournir leur provenance, leur date, leur échantillon et signaler les lacunes. Ne jamais traiter une absence de données comme une valeur nulle ou une preuve négative.


### Suivi du fonctionnement réel de la mémoire historique — 25 décembre 2026

Le dernier cycle de données observé confirme désormais le raccordement effectif de l'étude historique au simulateur :

- `data/simulation-lab.json` indique `archive_research_used: true`, avec le rapport historique daté du même cycle.
- 3 173 scores finaux historiques sont retenus après lecture de 3 923 archives ; 701 statuts non confirmés et 49 scores absents sont exclus.
- L'index historique contient 408 profils d'équipes et 2 240 paires de confrontations directes.
- Le simulateur a produit 105 simulations sur 112 rencontres candidates et a trouvé des confrontations historiques vérifiées pour 15 rencontres.
- **Limite importante :** aucune des 105 simulations n'a encore incorporé de résultat d'équipe provenant directement de l'archive (`fixtures_with_archived_history: 0`). Le rapport est chargé, mais les clubs présents dans l'archive actuelle ne recoupent pas encore les équipes de ces rencontres prioritaires. Cela ne doit pas être présenté comme une utilisation effective de la forme historique des équipes.
- **Couverture actuelle de l'archive étudiée :** football uniquement ; 100 % des résultats vérifiés proviennent d'OpenLigaDB. La mémoire multi-sports et le recoupement de plusieurs sources restent à développer.
- Aucune performance prédictive n'est revendiquée : 105 prédictions sont en attente de rapprochement et 0 n'est encore réglée dans le rapport étudié.

L'agent historique continue de fonctionner à chaque cycle de collecte (planification du collecteur toutes les quatre heures, puis déclenchement du workflow d'agents après succès). Son mode actuel est un traitement déterministe auditable, et non un agent LLM autonome. Le simulateur doit distinguer : mémoire chargée, mémoire consultée, échantillon réellement utilisé pour une équipe et confrontation directe utilisée.


**Contrôle complémentaire de rapprochement :** l'archive actuelle contient des profils dont les noms correspondent à des équipes de plusieurs compétitions anglaises et européennes. Un contrôle par nom normalisé a retrouvé 25 équipes communes aux 105 simulations du fichier précédent, et des résultats archivés datés dans la fenêtre de 180 jours pour 39 rencontres candidates. Cette vérification confirme que le potentiel de réutilisation existe ; elle ne remplace pas la preuve issue du prochain fichier de simulation généré après l'index historique.


## 5.4 État de référence de la mémoire historique — 25 décembre 2026

Le workflow d'agents `51830280085` a exécuté avec succès l'archivage, l'étude historique, l'audit/indexation interne, la construction de la banque centrale, la validation de la mémoire et la simulation.

Dernier index observé :
- 3 923 rencontres conservées dans les archives annuelles ;
- 3 222 rencontres explicitement terminées ;
- 3 173 résultats avec score final, source et horodatage vérifiés ;
- 49 rencontres terminées sans score exploitable, exclues des calculs ;
- 408 profils d'équipes, 2 240 confrontations directes ;
- 3 028 rencontres avec événements de buts et 2 088 avec buteurs nommés ;
- couverture de cet index vérifié : football uniquement à ce stade.

Dernière simulation issue de cette mémoire :
- 112 rencontres candidates, 105 simulées et 7 écartées pour historique insuffisant ;
- mémoire historique reconnue comme disponible ;
- 15 confrontations directes historiques présentes en contexte ;
- compteur de résultats d'équipe provenant de l'archive dans les échantillons finaux : 0 sur cette exécution. Les échantillons récents fournis par les sources courantes semblent suffire pour ces rencontres ; l'utilisation des archives comme complément doit être mesurée sur les cas où les données récentes sont insuffisantes.

**Critère de réussite futur :** ne pas se limiter à la présence d'un index historique. Vérifier que les résultats d'archives effectivement retenus sont traçables et ajoutés aux échantillons du simulateur lorsque cela apporte une information antérieure utile, sans doublons ni dépassement de la fenêtre temporelle. Étendre la couverture aux autres sports seulement lorsque les scores, unités et sources propres à chaque sport sont vérifiés.

Le dépôt GitHub étant public, les fichiers JSON ne sont pas confidentiels même lorsqu'ils sont absents de la navigation et utilisés uniquement par les agents.


### Mise à jour de validation — réutilisation effective des archives

Le cycle de coordination suivant a terminé avec succès et a corrigé le comptage de provenance lors de la déduplication des historiques.

- Simulation générée le `2026-12-25T18:38:14.348Z`.
- `archive_research_used: true`, mémoire utilisée : `data/archive-intelligence.json`.
- 3 173 résultats historiques vérifiés disponibles.
- 112 rencontres candidates ; 105 simulations publiées ; 7 rencontres écartées faute d'historique suffisant.
- **39 rencontres** ont effectivement intégré au moins un résultat d'archive dans leur historique d'équipe.
- 15 confrontations directes vérifiées étaient disponibles.
- La validation de la mémoire interne et le simulateur ont tous deux terminé avec succès dans le workflow `51830280085`.

Le précédent compteur de 0 provenait de la déduplication : lorsqu'un résultat était déjà présent dans le flux récent, la version archivée et sa provenance étaient écartées. La correction conserve maintenant l'étiquette d'archive vérifiée sur le doublon correspondant. Les archives restent complémentaires et ne remplacent pas les résultats récents.

La couverture vérifiée demeure football uniquement ; ne pas extrapoler ces statistiques à d'autres sports.


### Résultat validé — première réutilisation réelle de la mémoire historique

Le cycle du 25 décembre 2026 a terminé avec succès : recherche des archives, audit, consolidation, validation et simulation. Le simulateur a signalé `archive_research_used: true` et a effectivement intégré des résultats archivés à **39 simulations sur 105** ; 15 confrontations directes ont été disponibles comme contexte non prédictif. L'index comptait 3 173 scores finaux vérifiés, 408 profils d'équipes et 2 240 confrontations.

Cette première intégration prouve le lien technique entre archives, mémoire et simulateur. Elle ne prouve pas encore la performance prédictive : aucune prévision n'était réglée dans le ledger à cette date. Les résultats historiques vérifiés de cet index proviennent d'OpenLigaDB ; la diversification des sources et l'extension aux autres sports restent des priorités.

### Confirmation réelle — historique utilisé par le simulateur (25 décembre 2026)

Le cycle suivant a confirmé la consommation effective de l'archive, et remplace l'ancien résultat de simulation qui affichait zéro rencontre avec historique d'équipe :

- `data/archive-intelligence.json` généré à 18:38:09Z ; 3 923 archives lues, 3 222 rencontres explicitement terminées, 3 173 scores confirmés et 49 rencontres terminées sans score exploitable.
- 408 profils d'équipes, 2 240 paires de confrontations et 3 028 rencontres avec événements de but disponibles.
- `data/simulation-lab.json` généré à 18:38:14Z : `archive_research_used: true`, mémoire utilisée : `data/archive-intelligence.json`, 39 rencontres candidates ont consommé au moins un historique d'équipe archivé, et 15 confrontations vérifiées ont été trouvées.
- 105 simulations sur 112 candidates ; 7 restent sans historique suffisant. Les marchés d'événements (corners, tirs, cartons, fautes, etc.) restent en attente de données événementielles vérifiées.
- La couverture de l'archive étudiée demeure limitée au football et à OpenLigaDB. Cette réussite confirme le raccordement, pas encore la couverture mondiale ou multi-sports.


### Résultat de l'utilisation effective de la mémoire historique — 25 décembre 2026

- Le simulateur privilégie désormais l'index interne frais `data/archive-intelligence.json` produit par l'étape d'audit/recherche, avec repli sur `data/archive-research.json` si l'index enrichi n'est pas disponible.
- La banque centrale `data/match-knowledge.json` continue d'importer les résultats vérifiés depuis `data/archive-research.json`.
- Dernière simulation publiée après raccordement : `archive_research_used: true`, 3 173 scores archivés disponibles, **39 rencontres simulées avec au moins un historique d'équipe issu des archives**, et 15 confrontations directes vérifiées disponibles comme contexte.
- Ce résultat remplace l'ancien constat provisoire de zéro historique d'équipe consommé. Les 39 cas sont désormais un usage observé, pas une promesse.
- La couverture historique reste limitée aux archives football actuellement présentes et à OpenLigaDB comme source observée ; l'extension à d'autres sports dépendra de l'arrivée d'archives vérifiées pour ces sports.


### État de référence — mémoire historique interne, cycle du 25 décembre 2026

- **Rubriques publiques :** six pages seulement : Accueil, À venir, En direct, Analyses, Pilotage et IA locale. Banque de données et Archives sont des services internes de traitement, pas des rubriques publiques.
- **Publication Pages :** le workflow construit explicitement `_site` à partir des six pages et des seuls JSON nécessaires. Il exclut `data/archive/`, `data/match-knowledge.json`, `data/archive-research.json` et les rapports internes.
- **Agent canonique :** `scripts/archive-research-agent.mjs`. Il parcourt les archives, vérifie statut final, score, date et provenance, puis produit `data/archive-research.json` et son audit `data/archive-study.json`. Il est exécuté après l'archivage et avant la base de connaissances et le simulateur.
- **Résultat réellement observé :** 3 923 archives examinées ; 3 222 explicitement terminées ; 3 173 résultats acceptés avec score et source vérifiable ; 701 statuts incertains écartés ; 49 rencontres terminées sans score exploitable écartées des statistiques ; 408 profils d'équipes ; 2 240 paires de confrontations ; 3 028 rencontres avec événements de but ; 2 088 avec noms de buteurs disponibles ; 3 140 avec score à la mi-temps.
- **Provenance :** les 3 173 résultats retenus proviennent d'OpenLigaDB dans ce cycle. Cette concentration est signalée ; plusieurs URL du même fournisseur ne constituent pas des sources indépendantes.
- **Banque de connaissances :** `data/match-knowledge.json` a intégré 3 173 résultats historiques vérifiés et 408 profils d'équipes.
- **Validation :** `scripts/validate-archive-memory.mjs` vérifie la cohérence index/recherche/base, les scores, dates, URL de source et profils réutilisables. L'étape de validation du cycle observé a réussi.
- **Simulateur :** le cycle observé a confirmé `archive_research_used: true`, avec 105 simulations produites sur 112 rencontres examinées et 7 sans historique suffisant. Le compteur de résultats archivés dans les 10 derniers matchs sélectionnés était encore nul ; cela signifie que les données archivées étaient disponibles mais n'ont pas encore été retenues dans les échantillons finaux de ce cycle. Le simulateur est aligné sur le rapport canonique `archive-research.json` pour éviter toute divergence de schéma.
- **Confidentialité :** l'interface et les bases sont exclues de GitHub Pages, mais le dépôt GitHub est public. Les fichiers committés restent consultables dans le dépôt ; une confidentialité réelle nécessitera un dépôt privé ou un stockage privé authentifié.


## 5.5 Premier résultat réel de l'agent mémoire historique — 25 décembre 2026

Le cycle GitHub Actions a exécuté avec succès l'étude des archives, l'audit, la construction de la banque centrale et la simulation. État observé dans les fichiers publiés :

- **3 923** rencontres archivées lues.
- **3 222** rencontres explicitement terminées.
- **3 173** résultats avec score final numérique, date valide, URL source et horodatage de vérification.
- **701** fiches au statut non confirmé, exclues des bilans.
- **49** rencontres terminées sans score final exploitable, exclues des bilans.
- **408** profils d'équipes, **2 240** paires de confrontations directes et **36** compétitions indexées.
- Données événementielles présentes dans les archives : mi-temps sur **3 140** rencontres, événements de but sur **3 028**, buteurs nommés sur **2 088**.
- Couverture actuellement observée : football uniquement dans l'archive vérifiée ; les autres sports ne doivent pas être supposés couverts par ce lot.
- Source des 3 173 résultats confirmés : OpenLigaDB. Il s'agit d'une preuve source horodatée, **pas encore d'un recoupement indépendant entre plusieurs fournisseurs**.

La banque centrale `data/match-knowledge.json` a intégré les résultats historiques vérifiés et profillé 408 équipes. Le simulateur a produit **105** simulations sur 112 rencontres prioritaires de football ; 7 ont été écartées faute d'historique suffisant. **39** rencontres simulées disposaient d'un historique d'archive exploitable et **15** d'une confrontation directe vérifiée. Les cotes bookmakers utilisées comme entrées du simulateur : **0**.

Les 105 prévisions sont encore en attente de résultats finaux vérifiés ; aucune précision prédictive ni calibration ne peut donc être revendiquée à ce stade. Les marchés tirs, tirs cadrés, corners, cartons, fautes, touches et statistiques joueurs restent indisponibles tant que les données événementielles adéquates ne sont pas couvertes.

Le cerveau central a marqué `archive-research-agent` comme terminé après contrôle des rapports frais et cohérents. L'étape `archive-study-agent.mjs` est un contrôle déterministe de couverture et de récupération, pas un second agent LLM autonome.

## 5.5 Consignes opérationnelles permanentes destinées à ChatGPT

Ces points sont des instructions directes pour ChatGPT, pas seulement une description du produit. Ils doivent guider chaque session de travail et chaque modification du dépôt.

1. Relire ce cahier des charges et le carnet de reprise avant de reprendre une tâche importante.
2. Examiner l'état réel de la branche `main`, les fichiers concernés, les horodatages des données et les dernières exécutions GitHub Actions avant de décider quoi modifier.
3. Travailler par petites corrections ciblées sur l'architecture existante. Ne pas recréer un système déjà présent ni supprimer une fonction utile sans preuve.
4. Ne jamais annoncer qu'un agent, une source, une rubrique ou une correction fonctionne sur la seule base de son nom, de sa configuration ou d'un statut déclaré. Chercher une sortie récente, un contrôle réussi et, lorsque possible, une consommation effective par l'étape suivante.
5. Distinguer clairement les scripts déterministes des modèles IA autonomes. Ne jamais présenter les contrôles déterministes comme des agents LLM.
6. Pour la mémoire historique, contrôler la chaîne complète : archives annuelles → index → recherche et audit → mémoire interne → base centrale → récupération par le simulateur. Vérifier les sources, dates, scores, unités, doublons et l'absence de fuite de données.
7. Ne jamais inventer de résultats, statistiques, sources, quotas ou succès. Si une vérification échoue, identifier le point exact et le signaler.
8. Préserver la séparation entre les pages publiques et les traitements internes. Vérifier à la fois le contenu publié par GitHub Pages et la visibilité réelle des fichiers dans GitHub.
9. Après chaque changement, relire le fichier modifié, contrôler le diff ou le commit, puis vérifier le workflow et le résultat publié. Mettre à jour ce cahier et le carnet de reprise avec les résultats confirmés.
10. Montrer à l'utilisateur des résultats concrets, les preuves et les blocages nécessitant réellement son intervention. Ne pas lui demander de répéter une opération déjà vérifiée.

### Contrôle technique observé — 25 décembre 2026

- Dépôt contrôlé : `pretchi/expert-coupon-noca`, branche `main`, dépôt actuellement **public**.
- Le workflow Pages assemble explicitement un site réduit : six pages publiques et quelques fichiers de données opérationnelles. Il exclut bien `data/archive/`, `data/archive-research.json`, `data/archive-intelligence.json`, `data/archive-study.json` et la base de connaissances interne.
- Cette exclusion protège la publication Pages, mais **ne rend pas les fichiers privés sur GitHub** : les fichiers d'archives committés restent accessibles dans le dépôt public. Une confidentialité réelle exige un stockage privé distinct ou un dépôt privé. Ne pas changer la visibilité du dépôt principal sans décision explicite du propriétaire, car cela peut affecter l'accès et le déploiement du site.
- Le workflow `Recurring sports agent coordination` appelle bien `scripts/archive.mjs`, puis `scripts/archive-research-agent.mjs`, construit la base centrale, valide la mémoire, lance le simulateur et produit les rapports. Son déclenchement est lié au succès de la collecte, aux modifications de fichiers suivis et au lancement manuel. Le workflow séparé `Archive finished fixtures` est seulement manuel ; ne pas le confondre avec l'étape d'archivage du workflow principal.
- L'agent canonique est déterministe et auditable, pas un LLM autonome. Le script `scripts/archive-study-agent.mjs` reconstruit aussi les rapports d'étude/intelligence, mais il n'est pas appelé dans la séquence observée du workflow ; vérifier son rôle avant de le conserver ou de le supprimer.
- Dernier instantané de la mémoire lu : index généré à 18:38:08Z, 3 923 archives ; 3 222 rencontres explicitement terminées ; 3 173 scores vérifiés ; 49 rencontres terminées sans score exploitable ; 408 profils d'équipes ; 2 240 paires H2H. Les résultats vérifiés de cet instantané proviennent à 100 % d'OpenLigaDB et couvrent le football uniquement.
- Dernier simulateur lu : 105 simulations sur 112 candidates ; 39 simulations ont réellement intégré au moins un résultat d'archive ; 15 confrontations vérifiées disponibles. Cela prouve un raccordement effectif de la mémoire, pas une performance prédictive. Aucune prédiction n'était réglée dans le ledger à l'instantané consulté.
- Historique des exécutions consulté : le workflow d'agents `51830280085` a réussi. Une exécution ultérieure `51830573020` a échoué à l'étape « Validate internal archive memory and simulator retrieval data » après les étapes de collecte, d'archivage et de construction de la base ; le simulateur et les étapes suivantes ont donc été ignorés. Une nouvelle exécution `51830797016` était en attente lors du contrôle. **Ne pas considérer le dernier cycle comme réparé avant lecture de son résultat et de la validation.**
- Priorité de reprise : diagnostiquer précisément l'échec de validation, vérifier le nouveau cycle, puis contrôler que l'agent d'archives et le simulateur consomment la même version fraîche de la mémoire. Ensuite seulement poursuivre l'enrichissement multi-sports et la confidentialité du stockage.


## 5.6 Contenu attendu d'une fiche d'analyse complète

La page `analysis.html` doit permettre d'ouvrir une fiche complète, pas seulement d'afficher une recommandation courte.

Pour le football, la fiche affiche, uniquement lorsque calculés à partir de données disponibles :
- probabilités 1X2, double chance, lignes de buts, les deux équipes marquent et scores exacts les plus probables ;
- buts attendus et modèle utilisé ;
- taille des échantillons récents domicile/extérieur, part de résultats historiques confirmés et date du dernier résultat utilisé ;
- nombre d'URL de preuve et de domaines distincts, avec liens consultables ;
- confrontations directes en contexte séparé, sans influence sur les probabilités tant que ce rôle n'est pas validé ;
- indépendance vis-à-vis des bookmakers, entrées du modèle, niveau de confiance et limites.

Les statistiques événementielles (tirs, tirs cadrés, corners, cartons, fautes, touches, joueurs) restent « indisponibles » tant que les observations correspondantes ne sont pas sourcées. Une projection de buts ne permet pas de déduire ces marchés.

Le Pilotage doit présenter les indicateurs réels de l'étude d'archives : rencontres conservées, résultats vérifiés, équipes profilées et confrontations directes. Les compteurs doivent provenir des rapports générés et non de valeurs fixes.

### Catalogue externe multi-sports ajouté à la mémoire interne — 25 décembre 2026

Le second agent d'étude indexe maintenant séparément le catalogue de références externes fourni par `data/external-sports-knowledge.json`. Le cycle du 18:42Z a validé le rapport et l'index.

- 20 372 résultats de sélections nationales avec date, URL, licence et date de collecte : football 7 889 ; rugby 1 373 ; basket 2 336 ; volley 3 013 ; handball 2 298 ; cricket 3 463.
- 60 rencontres de cricket détaillées provenant de Cricsheet.
- 19 400 lignes de statistiques de joueurs NFL provenant de nflverse.
- Cette couche est séparée de l'archive canonique des clubs : elle conserve les périmètres nationaux, les sources et les licences, sans mélanger les sports ni transformer ces références en scores confirmés de rencontres de clubs.
- Elle est actuellement cataloguée pour la recherche future ; elle ne modifie pas automatiquement les probabilités du simulateur.

Le cycle de simulation du 18:42:30Z a aussi confirmé 43 rencontres avec au moins un historique d'équipe archivé et 15 confrontations directes vérifiées, sur 105 simulations produites parmi 112 candidates. La couverture de l'archive canonique de résultats reste football/OpenLigaDB ; les autres sports sont des références séparées en attendant leur validation et leur intégration adaptées.


### Validation finale du raccordement historique — 25 décembre 2026, 18:44 UTC

- **GitHub Actions :** le cycle complet de coordination a terminé avec succès, y compris validation de la mémoire d'archives, simulation indépendante, coordinateur central, rapport système et commit des résultats.
- **Mémoire :** 3 923 archives lues ; 3 173 résultats confirmés ; 408 profils d'équipes ; 2 240 confrontations directes ; 36 compétitions indexées ; 500 buteurs indexés au maximum disponible ; 3 140 mi-temps et 3 028 rencontres avec événements de but.
- **Banque de connaissances :** 3 173 résultats archivés vérifiés importés ; 408 profils d'équipes.
- **Simulateur :** 105 simulations sur 112 rencontres considérées ; 7 sans historique suffisant ; mémoire d'archives fraîche et utilisée ; **43 rencontres simulées ont effectivement retenu au moins un résultat d'archive** dans leur échantillon.
- **Règle de séparation :** la mémoire historique est disponible en interne et ne devient pas une donnée publique du site. Les probabilités restent indépendantes des cotes de bookmakers.
- **Prochaine amélioration :** enrichir progressivement les archives multi-sports et les événements détaillés lorsque les sources les publient ; tennis reste absent du flux actuel. Ne jamais combler les lacunes par estimation non documentée.


### Amélioration de la rubrique En direct — 25 décembre 2026
- Les cartes live affichent désormais le score domicile–extérieur uniquement si les deux valeurs numériques sont présentes dans les données publiées par la source.
- Si le score n'est pas communiqué, la carte conserve simplement l'affichage des équipes sans inventer de score.
- Le statut live reste conditionné à une valeur `live` explicite et à une URL de source consultable.
- Contrôle syntaxique relancé : les scripts intégrés des six pages publiques compilent sans erreur et chacune possède les six liens de navigation attendus.


### Enrichissement des dossiers d'analyse — 25 décembre 2026
- Les fiches conservent en priorité les marchés et preuves du simulateur indépendant ; les probabilités et la forme du modèle de rencontre sont fusionnées comme contexte complémentaire, sans écraser les marchés simulés.
- Les dossiers affichent les échantillons d'équipes, forme récente, victoires/nuls/défaites, moyennes de buts ou points, taux disponibles et séparation domicile/extérieur lorsque les données sont présentes.
- Le basket affiche ses propres points marqués/encaissés, forme récente, seuils de total et résultats récents ; les facteurs non collectés (blessures, rotations, rythme, repos) restent explicitement non estimés.
- Les statistiques événementielles non intégrées au flux actuel (tirs, tirs cadrés, corners, cartons, fautes, touches, arrêts et données joueurs) sont signalées comme indisponibles au lieu d'être inventées.
- Contrôle syntaxique des six pages publiques réussi après ces modifications.

### Actualisation automatique de la mémoire historique multi-sports — 25 décembre 2026

Le contrôle a révélé que `data/external-sports-knowledge.json` restait horodaté à 16:50 UTC alors que les cycles de coordination continuaient ensuite. La mémoire était donc disponible aux agents, mais son rafraîchissement n'était pas raccordé au workflow régulier.

Correction proposée sur la branche `fix/refresh-multisport-memory-current-main` : exécuter le collecteur gratuit après l'étude de l'archive canonique et avant la construction de l'index qui le consomme ; contrôler sa syntaxe ; enregistrer le fichier actualisé dans les rapports commités ; permettre au cycle principal de continuer si une source externe échoue, avec l'erreur conservée par source.

Les références EloCross restent limitées aux équipes nationales ; Cricsheet au cricket ; nflverse aux statistiques de joueurs NFL. Elles ne sont pas transformées en résultats de clubs, en statistiques de rencontres à venir ou en entrées automatiques du simulateur football. Le fichier n'est pas publié dans le site Pages, mais le dépôt GitHub étant public, son contenu reste consultable dans le dépôt.

État : correction proposée, validation du workflow et vérification d'un nouvel horodatage encore nécessaires.
