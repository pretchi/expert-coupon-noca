# CARNET DE REPRISE — EXPERT COUPON

> **But :** permettre à ChatGPT de reprendre le travail exactement là où il s'est arrêté après une pause, une coupure, un changement de conversation ou une interruption technique.  
> **Projet :** pretchi/expert-coupon-noca — branche main  
> **Site :** https://pretchi.github.io/expert-coupon-noca/  
> **Fuseau du projet :** Africa/Algiers  
> **Dernière mise à jour de ce carnet :** 25 décembre 2026

## RÈGLE N°1 — LIRE CE FICHIER AVANT DE REPRENDRE

À chaque nouvelle session, lire ce carnet en premier, puis vérifier le dépôt et les fichiers mentionnés. Ne pas se fier uniquement à la date ou à l'ancien état décrit ici : GitHub et les données les plus récentes font foi.

**Point d'entrée de reprise :** la dernière session datée en fin de carnet, puis la section « Prochaine action exacte » mise à jour ci-dessous.

Ne pas demander à l'utilisateur de répéter les informations déjà présentes dans ce carnet ou dans le cahier des charges.

## 1. POSITION EXACTE DU PROJET

### Dernier jalon enregistré
Le cahier des charges vivant a été créé dans `docs/CAHIER-DES-CHARGES.md`. Ce carnet de reprise est le complément opérationnel qui sert à suivre la progression réelle, session après session.

### Dernier travail fonctionnel demandé
Le propriétaire veut continuer l'organisation des rubriques du site, en particulier :
- rubrique **Analyses** : uniquement les rencontres effectivement analysées, affichées sous forme de cartes/carrés ; le clic ouvre l'analyse complète de la rencontre ;
- rubrique **Banque de données** : enrichissement par des données sportives vérifiables ;
- navigation stable : le défilement dans une rubrique ne doit jamais renvoyer involontairement à Accueil.

Le propriétaire a signalé que le problème de navigation semblait corrigé, mais il faut le retester après les modifications.

### État de réalisation de ce jalon
- [x] Cahier des charges général ajouté dans GitHub.
- [x] Carnet de reprise créé pour les pauses et coupures.
- [ ] Audit détaillé du code actuel de la rubrique Analyses.
- [ ] Cartes/carrés d'analyses et ouverture du détail vérifiés sur téléphone.
- [ ] Banque de données auditée et plan d'enrichissement relié aux sources réelles.
- [ ] Navigation entre toutes les rubriques revalidée après les changements.

**Important :** les cases non cochées ne signifient pas que rien n'existe dans le code. Elles signifient que ce point n'a pas encore été validé comme terminé dans ce carnet.

## 2. PROCHAINE ACTION EXACTE — À FAIRE EN PREMIER

1. Vérifier le dernier résultat GitHub Actions du workflow « Recurring sports agent coordination » et le déploiement Pages.
2. Confirmer que `archive-research-agent` s'exécute après l'archivage, produit `data/archive-research.json` et ne retient que les scores finaux avec source et horodatage vérifiables.
3. Confirmer que `scripts/build-knowledge-base.mjs` réinjecte ces résultats dans la mémoire centrale et que `scripts/simulate-matches.mjs` les consulte uniquement avant le coup d'envoi.
4. Continuer l'audit des données disponibles par sport ; combler les lacunes de couverture sans ajouter d'API payante ni dépasser les quotas.
5. Vérifier les six pages publiques et le comportement du défilement sur téléphone.
6. Approfondir les fiches d'analyse pour afficher les preuves, l'échantillon, les limites et les marchés réellement documentés.
7. Mettre à jour ce carnet après chaque jalon avec les commits et tests réellement exécutés.

Banque de données et Archives sont des ressources internes : ne pas recréer de pages de consultation publique. Ne pas modifier le relais local Termux/Ollama sans demande explicite.

## 3. TABLEAU DE SUIVI DES GRANDS CHANTIERS

| Chantier | État de reprise | Critère de validation |
|---|---|---|
| Navigation entre rubriques | À revalider | Chaque rubrique reste active au défilement, liens et retour fonctionnent |
| Accueil | Existant, audit non consigné ici | Rencontres utiles, données fraîches, affichage mobile |
| Analyses en cartes | À faire/valider | Seulement analyses réelles ; clic ouvre le détail complet |
| Banque de données | Existe, enrichissement à poursuivre | Statistiques sourcées, horodatées, échantillon indiqué |
| Calendrier | Existe | Jours repliables, ordre chronologique, heure algérienne |
| Archives | Existe | Matchs terminés conservés et séparés des listes actives |
| Tableau des agents | Existe | Statuts issus de sorties réelles, tâches et erreurs visibles |
| Qualité des rencontres | À améliorer | Doublons/anomalies détectés, aucune correction non sourcée |
| Couverture multi-sports | Incomplète au dernier rapport | Sports disponibles et manquants explicitement indiqués |
| Simulateur indépendant | Existe partiellement | Données vérifiées ; bookmakers exclus des variables prédictives |
| Relais Termux/Ollama | Tests locaux partiels | Test navigateur GitHub Pages → Termux → Ollama réussi |
| Délégation IA multi-agents | Non validée comme autonome | Tâches exécutées avec preuves et sorties vérifiables |

## 4. DERNIER ÉTAT TECHNIQUE CONNU — À NE PAS PRENDRE POUR UN ÉTAT ACTUEL

Au rapport du 25 décembre 2026 vers 17:34 :
- 2 994 rencontres actives examinées ;
- 3 933 rencontres archivées ;
- 12 000 observations de sources ;
- 5 anomalies ;
- sports présents : football, basketball, cricket ; tennis absent ;
- 8 sources actives, 21 candidates, 2 sources découvertes à examiner ;
- 1 307 tâches de revue approfondie en attente ;
- statut général : `attention_required`.

Sources en attente de confirmation gratuite : Tavily, OpenAI et xAI Grok. Ne pas les activer sans confirmation de l'absence de facturation.

Agents : les rapports indiquent `deterministic_lightweight_audits_not_autonomous_llm`. Les contrôles actuels sont donc en partie des audits déterministes ; ne pas les présenter comme des agents IA autonomes.

## 5. RELAIS LOCAL — POINT DE REPRISE SÉPARÉ

Le propriétaire souhaite conserver le flux direct :
**site GitHub Pages → relais Flask Termux → Ollama local**.

Informations communiquées :
- fichier relais : `~/expert-coupon-relay/relay.py` ;
- Flask : `127.0.0.1:5000` ;
- Ollama : `127.0.0.1:11434` ;
- endpoints : `/health` et `/analyze` ;
- modèle récemment configuré : `default Light`, à confirmer ;
- des tests curl locaux ont réussi, mais des erreurs 502 et un chargement « Envoi » ont été vus depuis le site.

Contraintes absolues :
- pas de Supabase ;
- pas de Cloudflare ;
- pas de mot de passe ni de `RELAY_SECRET` ;
- ne pas confondre succès curl local et succès depuis le navigateur HTTPS ;
- génération uniquement sur action, pas pendant le contrôle de santé ;
- réponses courtes et prompts réduits ;
- éviter les processus Flask multiples sur le même port.

Ne reprendre ce chantier qu'après le jalon Analyses, sauf si le propriétaire le demande explicitement ou si le fonctionnement du site en dépend.

## 6. RÈGLES DE TRAVAIL APRÈS CHAQUE ÉTAPE

Après chaque changement de code :
1. noter le chemin exact de chaque fichier modifié ;
2. noter ce qui a changé, en termes simples ;
3. indiquer les vérifications réellement effectuées ;
4. séparer « fait », « partiellement fait », « non testé » et « bloqué » ;
5. cocher une tâche uniquement après validation ;
6. noter la prochaine action exacte ;
7. mettre à jour ce fichier dans le même ensemble de travail quand c'est possible.

Ne jamais écrire « terminé » si seul le code a été modifié sans test. Ne jamais déclarer le site vérifié si seule l'API GitHub a été consultée. Ne jamais déclarer le relais navigateur opérationnel après un simple test curl local.

## 7. MODÈLE DE JOURNAL À AJOUTER À CHAQUE SESSION

Copier ce modèle à la fin du journal, avec une nouvelle date :

### Session — AAAA-MM-JJ — [sujet]
- **Objectif de la session :**
- **Point de départ :**
- **Fichiers lus :**
- **Fichiers modifiés :**
- **Changements effectués :**
- **Tests réellement exécutés :**
- **Résultat observé :**
- **Problèmes restants :**
- **Décisions confirmées par le propriétaire :**
- **Prochaine action exacte :**
- **Commit GitHub :**

Ne pas effacer les anciennes entrées : le journal doit conserver l'historique des reprises.

## 8. JOURNAL DES SESSIONS

### Session — 2026-12-25 — Création de la mémoire durable
- **Objectif :** documenter le projet et permettre une reprise après pause/coupure.
- **Point de départ :** dépôt `pretchi/expert-coupon-noca`, branche `main`.
- **Fichiers lus :** README, pages principales, rapports de statut et santé, listes de scripts et données du dépôt.
- **Fichiers créés :** `docs/CAHIER-DES-CHARGES.md`, puis `docs/CARNET-DE-REPRISE.md`.
- **Changements :** formalisation de l'architecture, des règles, de l'état constaté, des rubriques, du relais local et de l'ordre des priorités.
- **Tests :** relecture du fichier de cahier des charges après création ; carnet à vérifier après son commit.
- **Non effectué :** aucune modification fonctionnelle du site dans cette session.
- **Prochaine action exacte :** auditer puis finaliser la rubrique Analyses en cartes avec détail complet, sans refonte globale.
- **Commit du cahier des charges :** `225ac6a8a93ce85cf484bbf0c04d61568ac9bd3a`.

## 9. CONSIGNE DE REPRISE À CHATGPT

Tu reprends un projet en cours, pas un nouveau projet. Commence par ce carnet, puis vérifie le cahier des charges et l'état réel de GitHub. Va directement à la « Prochaine action exacte ». N'explique pas à nouveau tout le projet au propriétaire et ne lui demande pas de répéter les étapes précédentes.

Si une information manque, inspecte le dépôt avant de poser une question. Si une coupure survient au milieu d'une tâche, reprends depuis le dernier fichier et le dernier test consignés ; vérifie d'abord si le changement a été commité pour éviter les doublons. Si le code a avancé sans que le carnet soit à jour, le code et les commits priment : reconstruis l'état, puis corrige le carnet.

Le propriétaire travaille principalement depuis son téléphone Android. Privilégie les modifications directes et ciblées sur GitHub, les étapes courtes et les consignes copiables. Ne lui demande pas d'utiliser un PC.

**But final :** à n'importe quelle reprise, savoir ce qui est déjà fait, ce qui ne l'est pas, ce qui a été testé, où la dernière session s'est arrêtée et quelle est la prochaine action concrète.


### Session — 2026-12-25 — Correction du retour involontaire en haut de page
- **Objectif :** empêcher le site de ramener l'utilisateur vers l'accueil pendant la consultation et le défilement des rubriques.
- **Point de départ :** le propriétaire signale que la navigation revient encore à Accueil.
- **Fichiers lus :** `index.html`, `calendar.html`, `database.html`, `status.html`, `local-ai.html`, `archive.html`.
- **Fichier modifié :** `index.html`.
- **Diagnostic :** l'accueil reconstruisait intégralement les listes et la zone d'analyses toutes les 60 secondes avec `render()`. Cette reconstruction automatique pouvait déplacer la position de défilement pendant la consultation.
- **Changement effectué :** suppression de cette reconstruction automatique périodique. L'actualisation des rencontres reste disponible avec le bouton « Actualiser » ; les mises à jour de simulation continuent de mettre à jour la zone d'analyses lorsqu'elles sont chargées.
- **Tests réellement exécutés :** inspection des liens de navigation des six pages et vérification du code modifié sur GitHub. Aucun test réel sur navigateur mobile n'a encore été exécuté.
- **Résultat observé :** commit créé sur `main` : `c11e17068633fef66601816ded1e3e9434e8b939`.
- **Problèmes restants :** validation nécessaire sur le téléphone après le déploiement GitHub Pages. Si le saut persiste, relever la rubrique exacte et le geste qui le déclenche pour isoler un éventuel second problème.
- **Décisions confirmées par le propriétaire :** conserver les rubriques existantes et corriger la navigation sans refonte globale.
- **Prochaine action exacte :** ouvrir le site sur téléphone, parcourir Accueil, Calendrier, Analyses, Banque de données et Pilotage pendant plus d'une minute ; vérifier que le défilement reste dans la rubrique consultée.
- **Commit GitHub :** `c11e17068633fef66601816ded1e3e9434e8b939`.


## 2026-12-25 — Correction du saut de défilement mobile (à tester)
- Fichier modifié : `index.html`.
- Diagnostic : la fonction `render()` capturait `window.scrollY`, puis exécutait systématiquement `window.scrollTo(...)` dans `requestAnimationFrame` après reconstruction des rencontres. Cette restauration forcée pouvait déplacer la page pendant la consultation sur téléphone.
- Correction : suppression de la commande de repositionnement forcé. Les liens de navigation, les rubriques et les données ne sont pas modifiés.
- Commit : `f7d99185c71acd6ebdd152f47201c1f74b37290c`.
- Validation : modification publiée sur `main`; test réel sur navigateur mobile non effectué.
- Prochaine étape : ouvrir le site après actualisation complète, entrer dans une rubrique puis faire défiler vers le bas et vers le haut. Si le saut persiste, examiner les événements de navigation et le comportement du navigateur mobile.


## 2026-12-25 — Deuxième correction ciblée du défilement mobile
- Fichier modifié : `index.html`.
- Diagnostic complémentaire : `IntersectionObserver` déclenchait `refreshSimulationData()` uniquement lorsque la rubrique Analyse approchait de l'écran. Cette fonction reconstruisait les cartes d'analyse pendant le défilement et pouvait modifier la hauteur du document au mauvais moment.
- Correction : chargement des données de simulation dès l'initialisation de la page, suppression du déclenchement différé lié au défilement et retrait de la capture de scroll devenue inutile.
- Commit : `5339cf2dfb1aaeda2be01af9e20d4f8e781889d0`.
- Validation : changement publié sur `main`; pas de test réel sur le navigateur Android de l'utilisateur.
- Prochaine étape : vérifier sur téléphone, après rechargement complet, si le retour/saut pendant le défilement vers le haut a disparu. Si non, reproduire précisément le point de départ et la rubrique où le saut se produit avant une nouvelle modification.


### Session — 2026-12-25 — Première séparation réelle des rubriques

- **Objectif de la session :** commencer l'implémentation des huit espaces indépendants et éliminer les renvois d'Analyses vers une ancre de l'Accueil.
- **Point de départ :** le propriétaire demande de commencer le travail ; le problème de navigation persiste et les rubriques étaient encore mélangées.
- **Fichiers lus :** `index.html`, `calendar.html`, `database.html`, `archive.html`, `status.html`, `local-ai.html`, `data/matches.json`, `data/calendar.json`, `data/simulation-lab.json`, `scripts/calendar-organizer.mjs`, `scripts/validate-site.mjs`, cahier et carnet.
- **Fichiers créés :** `analysis.html`, `live.html`.
- **Fichiers modifiés :** `index.html`, `calendar.html`, `database.html`, `archive.html`, `status.html`, `local-ai.html`, `scripts/calendar-organizer.mjs`, `scripts/validate-site.mjs`, cahier et carnet.
- **Changements effectués :**
  - navigation commune à huit rubriques sur les huit pages ;
  - Accueil filtré sur les rencontres `upcoming` des prochaines 24 heures, avec recalcul local chaque minute et sans nouvelle collecte ;
  - nouvelle page En direct limitée au statut source explicite `live` ;
  - nouvelle page Analyses construite à partir des simulations publiées et des analyses disponibles, sous forme de cartes compactes ouvrant une fiche ;
  - À venir filtré côté navigateur et dans le générateur pour conserver uniquement les rencontres futures explicitement `upcoming` ;
  - validateur étendu aux huit pages.
- **Tests réellement exécutés :**
  - compilation syntaxique réussie des huit scripts JavaScript intégrés aux pages ;
  - compilation syntaxique réussie des deux scripts Node après analyse en mode module ;
  - vérification des huit liens de navigation sur chacune des huit pages ;
  - vérification des liens locaux des pages : aucun lien interne vers une page manquante détecté.
- **Résultat observé :** commits publiés sur `main`, dernier changement fonctionnel connu : `54b1d5b80d0779082acae676f5ee0d0bce4f2fb7` pour le filtre À venir ; les mises à jour de navigation/validation et d'Accueil ont suivi. Une exécution GitHub Actions a été observée en cours, mais son résultat final reste à vérifier.
- **Problèmes restants :** test visuel réel sur Android non effectué ; vérifier que GitHub Pages a bien publié les pages et que le workflow de déploiement/validation est vert ; enrichir la fiche d'analyse et vérifier le cycle de vie avec les prochaines données.
- **Décisions confirmées par le propriétaire :** huit rubriques réellement indépendantes ; analyses en carrés ; ne pas inventer les informations ; Accueil limité à 24 heures.
- **Prochaine action exacte :** vérifier le dernier workflow GitHub Actions et contrôler les pages publiées sur téléphone.
- **Commit GitHub :** commits multiples sur `main` ; dernier code fonctionnel à contrôler : consulter le dernier SHA de la branche.


### Complément de session — preuves et stabilité mobile
- Les pages Accueil, À venir et En direct exigent une URL source HTTP(S) consultable ; les cartes sans preuve de source sont écartées.
- La fenêtre de 24 heures est recalculée chaque minute, mais l'Accueil ne reconstruit ses cartes que si la liste a réellement changé.
- En direct ne reconstruit pas sa liste si la signature des données est identique.
- Contrôle syntaxique : 8 scripts de page compilés sans erreur ; les deux scripts Node modifiés ont été compilés en contexte asynchrone après retrait des déclarations `import` pour le contrôle.
- GitHub Actions : étape « Validate inline JavaScript » observée en succès sur le déploiement récent ; le statut final du dernier run et la publication Pages restent à recontrôler.
- Derniers commits de code de cette série : `c7e19591b457d8623550ba6b62db9a9f079b6f94`, `a767c60252d4ef589883787e1915e79676463065`, `aee1225539d4034937cd0218c94d9caeec50ae7a`, `ac40dfc5f1f098b1ef78fb4e3d426b21a6c2132e`. Les commits suivants concernent la documentation.


### Mise à jour — exécution réelle du cycle de données
- Le workflow « Recurring sports agent coordination » déclenché après les changements de calendrier a terminé avec succès.
- Commit automatique de données créé : `ce741d24b3161b1c8fcba4174df49ae742e11233`.
- Le commit a régénéré notamment `data/calendar.json`, `data/matches.json`, `data/simulation-lab.json`, `data/match-knowledge.json`, les rapports d'agents et les archives.
- Le workflow de déploiement Pages déclenché par cette exécution est en cours ; attendre sa conclusion avant de considérer le dernier cycle publié.
- La dernière validation « Validate inline JavaScript » du workflow Pages précédent a réussi ; aucun test tactile Android n'a encore été effectué.


### Session — 2026-12-25 — Agent d'étude des archives

- **Demande du propriétaire :** Banque de données et Archives utilisées en interne ; un agent doit étudier l'historique pour le rendre exploitable plus tard par les agents et le simulateur.
- **Constat technique :** l'index annonce 3 933 archives. Échantillon vérifié des fichiers annuels 2024–2026 : 3 201 rencontres explicitement terminées, 680 passées au résultat non confirmé ; aucune des 3 201 lignes terminées inspectées ne contient actuellement les deux scores numériques nécessaires à l'étude des résultats. Les données récentes vérifiées existent séparément dans `data/match-knowledge.json`, avec notamment des résultats par équipe et leurs sources.
- **Nouveau fichier :** `scripts/archive-study-agent.mjs`.
- **Fichiers modifiés :** `.github/workflows/agents.yml`, cahier et carnet.
- **Fonction de l'agent :** lecture seule ; analyse les archives annuelles, sépare résultats terminés et résultats non confirmés, vérifie score + URL + date de vérification, produit des profils d'équipes à partir des résultats historiques réellement vérifiés, reprend séparément les résultats récents vérifiés de la base de connaissances, résume la qualité de l'archive et les performances évaluées du registre de prévisions.
- **Sortie attendue :** `data/archive-study.json`, ajoutée au commit automatique des rapports d'agents.
- **Garde-fous :** aucune utilisation des rencontres non confirmées ; aucun score absent transformé en zéro ; aucune modification automatique du simulateur.
- **Intégration :** exécution après l'évaluation des prévisions dans le workflow récurrent ; contrôle `node --check` et déclenchement du workflow lors d'une modification de l'agent.
- **Validation locale disponible :** le script passe le contrôle de syntaxe en contexte module asynchrone. Son exécution réelle et la génération de `data/archive-study.json` restent à confirmer par le prochain workflow.
- **Confidentialité :** le dépôt/GitHub Pages étant publics, les JSON restent publiquement accessibles même si les liens sont retirés. Une vraie protection nécessite une architecture privée séparée ; ne pas prétendre le contraire.
- **Prochaine action :** vérifier le workflow déclenché par les nouveaux commits, lire `data/archive-study.json`, puis corriger la collecte/archivage des scores finaux qui manquent dans les archives.


### Rectification de l'architecture Archives / Banque de données — 25 décembre 2026

Le cahier des charges confirme que Banque de données et Archives sont des modules internes de mémoire, non des rubriques de navigation destinées aux visiteurs. Les pages `database.html` et `archive.html` sont conservées sans lien dans la navigation principale et portent `noindex,nofollow`. **Cela ne protège pas les fichiers JSON : le dépôt et GitHub Pages étant publics, les données restent accessibles par URL directe.** Une confidentialité réelle exige une architecture privée distincte.

Vérification du code réel et corrections apportées :
- L'agent d'étude actuellement présent est `scripts/archive-research-agent.mjs`. Il lit `data/archive/index.json` et les archives annuelles ; il retient seulement les rencontres explicitement terminées avec score final, URL source et date de vérification.
- Sa sortie réelle est `data/archive-research.json`, avec profils d'équipes, résultats historiques, confrontations directes, buteurs, sports, compétitions, sources et mesures de couverture.
- Le simulateur lit maintenant cette sortie réelle (`data/archive-research.json`) au lieu de l'ancien chemin inexistant `data/archive-intelligence.json`. Il peut récupérer les derniers résultats vérifiés et les confrontations historiques ; seules les données antérieures au coup d'envoi et dans la fenêtre d'étude sont admissibles.
- Le coordinateur central lit désormais le même rapport et marque la mission de l'agent d'archives selon la fraîcheur réelle de cette sortie ; la référence à des scripts inexistants `study-archive.mjs` et `archive-study-agent.mjs` a été retirée.
- Le workflow ne tente plus d'ajouter le fichier inexistant `data/archive-intelligence.json` ; il versionne le vrai rapport `data/archive-research.json`.

**Fichiers modifiés dans ce correctif :** `scripts/simulate-matches.mjs`, `scripts/brain-director.mjs`, `.github/workflows/agents.yml`.
**Commit workflow :** `c3c739be142074e33b8829f673e62989d8f72194`.
**Tests en attente :** exécution complète du workflow après ce commit, contrôle de la mission dans `data/brain-orders.json`, confirmation que `data/archive-research.json` est généré et que le simulateur signale `archive_research_used: true` lorsqu'il est assez récent.


### Session — 2026-12-25 — Banque de données et archives réservées au travail interne

- **Demande du propriétaire :** ne pas présenter Banque de données et Archives comme des rubriques publiques de navigation ; conserver ces modules en interne et faire étudier les archives par un agent afin de réutiliser les connaissances plus tard.
- **Audit :** `database.html` et `archive.html` étaient déjà marqués `noindex,nofollow`. Banque de données ne proposait qu'un retour vers Pilotage ; Pilotage donnait accès aux deux outils internes.
- **Navigation modifiée :** les pages publiques ont été harmonisées sur six entrées : Accueil, À venir, En direct, Analyses, Pilotage et IA locale. Les liens d'accès à la banque de données et aux archives restent uniquement dans Pilotage et les outils internes.
- **Agent historique déjà présent dans le workflow :** `scripts/archive.mjs` conserve les rencontres ; `scripts/study-archive.mjs` étudie les archives et construit profils d'équipes, résultats vérifiés, confrontations et buteurs sourcés ; `scripts/archive-study-agent.mjs` contrôle la couverture et l'évaluation des prédictions ; `scripts/build-knowledge-base.mjs` importe les résultats vérifiés dans la mémoire sportive.
- **Automatisation :** `.github/workflows/agents.yml` lance ces tâches après les cycles de collecte/coordination et publie `data/archive-research.json` et `data/archive-study.json`.
- **État honnête :** pipeline déterministe automatisé, pas agent LLM autonome. Il ne doit utiliser que les résultats terminés, scores structurés et preuves sources exigées par les scripts.
- **Confidentialité :** `noindex` et retrait de la navigation ne rendent pas les données privées. Le dépôt public reste consultable par URL directe ; une confidentialité réelle exige un dépôt ou stockage privé authentifié.
- **Prochaine action :** auditer le lien entre mémoire historique et simulateur : statistiques réellement consommées, fraîcheur, tailles d'échantillons et absence de fuite de données postérieures au match.


### Correction de câblage de l'agent historique — 25 décembre 2026

- Le workflow a été raccordé explicitement au couple actif `scripts/study-archive.mjs` puis `scripts/archive-study-agent.mjs`, dans cet ordre et une seule fois.
- L'étape d'audit écrit `data/archive-study.json` et `data/archive-intelligence.json`. Ce dernier est consommé par `scripts/build-knowledge-base.mjs`, puis la mémoire est disponible pour les agents et les analyses.
- Le simulateur lit également `data/archive-research.json` et signale l'âge de la recherche historique ; les données anciennes ne doivent pas être utilisées lorsque la mémoire a dépassé la fenêtre de fraîcheur.
- Le coordinateur central référence maintenant les deux scripts réellement exécutés.


### Session — 25 décembre 2026 — Banque de données et Archives internes

- **Décision propriétaire :** Banque de données et Archives ne sont pas des rubriques publiques de consultation. Elles constituent la mémoire interne des agents et du simulateur.
- **Publication Pages :** `.github/workflows/pages.yml` assemble désormais un dossier `_site` avec seulement les six pages publiques (Accueil, À venir, En direct, Analyses, Pilotage, IA locale) et les quatre JSON nécessaires à leur fonctionnement. Les pages `database.html` et `archive.html` ainsi que les gros fichiers d'historique ne sont pas copiés dans l'artefact.
- **Étude historique existante :** `scripts/study-archive.mjs` prépare `data/archive-research.json` ; `scripts/archive-study-agent.mjs` produit le rapport d'audit `data/archive-study.json` et l'index réutilisable `data/archive-intelligence.json`. Le workflow exécute l'étude après l'archivage, puis construit la banque de connaissances et lance le simulateur.
- **Réutilisation par le simulateur :** `scripts/simulate-matches.mjs` lit les profils historiques récents avec fraîcheur limitée, URL source et date de vérification ; il filtre les résultats pour n'utiliser que ceux antérieurs au coup d'envoi. Les confrontations historiques restent un élément contextuel distinct des variables de probabilité si le modèle le prévoit.
- **Contrôle effectué :** compilation syntaxique réussie des scripts Node concernés ; 7 blocs JavaScript des six pages publiques compilés sans erreur ; contrôle des liens de navigation sans lien vers les modules internes ; vérification de la construction sélective de l'artefact Pages.
- **Limite importante :** dépôt GitHub toujours public. Les fichiers exclus de GitHub Pages restent accessibles depuis le dépôt public. Ne pas appeler cela « privé » ; un dépôt ou stockage privé authentifié est nécessaire pour une confidentialité réelle.
- **À vérifier après le prochain workflow :** exécution complète de l'étude des archives, génération des trois rapports, statut vert de GitHub Actions et déploiement Pages réussi. Le test visuel Android reste à effectuer.


### Correction de continuité — source de vérité de l'agent historique

L'audit du dépôt a montré que plusieurs anciennes notes mentionnaient des scripts d'étude qui ne sont plus présents. Ne pas les réintroduire.

- **Script réel unique :** `scripts/archive-research-agent.mjs`.
- **Rapport canonique réel :** `data/archive-research.json`.
- **Ordre du workflow :** archivage `archive.mjs` → agent `archive-research-agent.mjs` → construction de la banque `build-knowledge-base.mjs` → simulateur `simulate-matches.mjs` → évaluation des prévisions.
- **Consommateurs :** simulateur, banque de connaissances, coordinateur, qualité et état système lisent le rapport canonique.
- **Schéma réellement consommé :** profils `teams[*].last_results`, avec sport, date, équipe, adversaire, score pour/contre, résultat, source_url et verified_at ; confrontations dans `head_to_head`.
- **Important :** le simulateur doit lire `data/archive-research.json`, jamais `data/archive-intelligence.json` ni un ancien fichier `archive-study.json`. Les chemins obsolètes ne doivent pas revenir dans le workflow.
- **Validation en cours :** vérifier la syntaxe Node, les chemins de fichiers du workflow, puis l'exécution réelle et la génération du rapport avant de déclarer le jalon validé.


### Session — 25 décembre 2026 — Mémoire historique strictement interne

- **Demande propriétaire :** la Banque de données et les Archives doivent rester internes ; un agent doit étudier les archives en continu pour permettre leur réutilisation ultérieure lorsque les spécialistes ou le simulateur en ont besoin.
- **Organisation conservée :** les pages Banque de données et Archives ne font pas partie de la navigation publique. Le workflow Pages assemble uniquement Accueil, À venir, En direct, Analyses, Pilotage et IA locale, avec les seuls JSON nécessaires à leur affichage.
- **Agent actif unique :** `archive-research-agent`, via `scripts/archive-research-agent.mjs`. Son index de recherche interne est `data/archive-research.json`.
- **Réutilisation :** `scripts/build-knowledge-base.mjs` intègre les résultats vérifiés dans `data/match-knowledge.json`; `scripts/simulate-matches.mjs` lit aussi directement `data/archive-research.json`, avec contrôle de fraîcheur, provenance et date antérieure au coup d'envoi.
- **Coordination :** `scripts/brain-director.mjs` suit la fraîcheur de la mémoire historique et signale au coordinateur si l'étude n'est pas récente ou si aucune donnée exploitable n'est présente.
- **Contrôles de code :** compilation syntaxique réussie pour l'agent d'archives, la banque de connaissances, le simulateur, le coordinateur et le validateur ; aucun identifiant d'agent dupliqué ; une seule exécution de l'agent de recherche historique dans le workflow.
- **Confidentialité :** l'artefact Pages exclut les données internes. Le dépôt GitHub reste public ; cela ne rend pas les fichiers committés confidentiels. Une confidentialité réelle exige un dépôt privé ou un stockage privé authentifié.
- **À vérifier :** le cycle GitHub Actions déclenché par les dernières modifications est en file d'attente ; confirmer son succès et vérifier que les fichiers `data/archive-research.json` et `data/match-knowledge.json` sont régénérés. Le test mobile reste à faire.


### Session complémentaire — Banque de données et Archives internes
- **Nouvelle décision du propriétaire :** la Banque de données et les Archives ne sont pas des rubriques de navigation publique. Elles restent internes au système ; un agent étudie les archives et prépare les informations pour une réutilisation ultérieure.
- **Navigation constatée :** les six pages publiques ont déjà une navigation limitée à Accueil, À venir, En direct, Analyses, Pilotage et IA locale. Aucun lien vers `database.html` ou `archive.html` n'est présent. Ces deux pages ne figurent pas dans le dépôt actuel.
- **Publication vérifiée dans le workflow :** `.github/workflows/pages.yml` assemble explicitement les six pages et publie seulement `matches.json`, `calendar.json`, `simulation-lab.json` et `system-status.json`. Les archives et la banque de connaissances ne sont pas copiées dans `_site`.
- **Agent déjà présent :** `scripts/archive-research-agent.mjs`. Il lit les archives annuelles, n'accepte les résultats qu'avec statut final explicite, score et source horodatée, puis produit profils d'équipes, historiques, confrontations directes et index de recherche.
- **Orchestration vérifiée :** `.github/workflows/agents.yml` exécute l'archivage, puis l'agent d'étude des archives, puis la base de connaissances, puis le simulateur.
- **Réutilisation vérifiée dans le code :** `scripts/simulate-matches.mjs` lit les profils d'archives et peut fusionner les résultats vérifiés dans les échantillons historiques, tout en filtrant les événements postérieurs au coup d'envoi.
- **Validateur :** `scripts/validate-site.mjs` contrôle les six pages publiques et le JSON de statut.
- **Point non validé :** le fichier `data/archive-research.json` n'était pas visible dans l'arbre GitHub au moment du contrôle (branche main `f884071f3a5b9bb107b512c84da05e0627f643bf`). Le workflow de coordination déclenché ensuite était en attente. Il faut confirmer que l'exécution produit et commit effectivement ce fichier et que `data/simulation-lab.json` confirme `archive_research_used: true`.
- **Prochaine action exacte :** vérifier la fin du workflow `Recurring sports agent coordination`, l'existence de `data/archive-research.json`, puis l'état de couverture du simulateur. Si le fichier manque, corriger le workflow de commit ou la génération avant toute autre extension.


### Session — 25 décembre 2026 — Banque de données et Archives déplacées en interne

- **Demande du propriétaire :** la Banque de données et les Archives ne doivent plus être des rubriques visibles du site ; un agent doit étudier les archives et les conserver comme mémoire réutilisable lorsque les analyses futures en auront besoin.
- **Pages publiques retirées :** `database.html` et `archive.html` supprimées. Les six pages publiques restantes partagent une navigation sans lien vers ces ressources.
- **Pilotage :** les liens directs vers les pages de consultation internes ont été retirés ; le Pilotage peut conserver uniquement des indicateurs agrégés de l'agent et de la couverture historique.
- **Agent historique existant vérifié :** `scripts/archive-research-agent.mjs`, déclaré dans `config/agent-prompts.json`, parcourt les archives annuelles et écrit `data/archive-research.json`. Il exige statut terminé, score final, URL source et horodatage avant de créer des résultats.
- **Intégration mémoire :** `scripts/build-knowledge-base.mjs` lit les profils de `data/archive-research.json` ; `scripts/simulate-matches.mjs` lit la mémoire historique et limite son usage aux données antérieures au coup d'envoi.
- **Coordination :** `scripts/coordinate-agents.mjs` diffuse aux spécialistes le chemin et les règles de consultation de la mémoire historique ; `scripts/brain-director.mjs` affecte la mission de recherche historique.
- **Contrôles effectués :** les six pages publiques ont exactement six liens de navigation ; aucun lien vers `database.html` ou `archive.html` n'a été trouvé ; les deux fichiers HTML ont été confirmés supprimés ; compilation syntaxique réussie des scripts archive, mémoire et simulateur contrôlés.
- **À confirmer :** l'exécution complète du dernier workflow après ces modifications et la publication GitHub Pages ; le test tactile sur le téléphone n'a pas été effectué.
- **Limite importante :** le retrait des interfaces n'est pas une protection d'accès aux fichiers JSON. Si le dépôt est public, les fichiers d'archives restent consultables directement dans GitHub. Aucune modification de confidentialité du dépôt n'a été effectuée.
- **Prochaine action :** vérifier les exécutions GitHub Actions, puis contrôler le contenu des rapports de l'agent historique et l'utilisation effective de ces résultats dans le simulateur.


### Vérification achevée — agent d'étude des archives réellement exécuté
- `data/archive-research.json` existe dans `main`, généré le `2026-12-25T18:33:23.309Z`.
- Résultat : 3 923 fiches lues ; 3 222 explicitement terminées ; 3 173 résultats acceptés avec score et source horodatée ; 701 fiches rejetées pour statut non confirmé ; 49 scores manquants ; 408 profils d'équipes ; 2 240 paires H2H.
- Couverture actuelle : football seulement, une source principale (OpenLigaDB). « Vérifié » signifie score accompagné d'une URL et d'un horodatage, pas recoupement systématique multi-fournisseurs.
- `data/brain-orders.json` et `data/system-status.json` marquent `archive-research-agent` comme terminé.
- `data/simulation-lab.json` confirme `archive_research_used: true`, 3 173 scores archivés disponibles et 15 confrontations directes vérifiées.
- Limite : 0 des 105 simulations ont utilisé des historiques d'équipes issus de cette mémoire ; les identités des équipes prioritaires ne correspondent pas encore aux 408 profils archivés. Ne pas forcer des correspondances non vérifiées.
- Six rubriques publiques uniquement ; Banque de données et Archives restent internes. Le workflow Pages les exclut du site publié.
- Le dépôt GitHub est public : les données sont absentes du site Pages mais restent consultables dans GitHub. Pour une confidentialité réelle, il faudra rendre le dépôt privé ou déplacer ces données vers un stockage privé.
- Prochaine action : améliorer la couverture multi-sports et la résolution vérifiée des identités d'équipes, puis confirmer l'utilisation des profils historiques par les simulations.


### Session — 2026-12-25 — Banque de données et Archives déplacées en mémoire interne

- **Décision du propriétaire :** la Banque de données et les Archives doivent être internes à la plateforme, pas des pages de navigation. Un agent doit étudier les archives en continu et préparer leur réutilisation future.
- **Navigation contrôlée :** les six pages visibles sont Accueil, À venir, En direct, Analyses, Pilotage et IA locale. Aucun lien de navigation ne doit pointer vers database.html ou archive.html.
- **Architecture confirmée :** `data/archive/` conserve les fichiers historiques ; `scripts/archive-research-agent.mjs` étudie les résultats terminés et vérifiés ; `scripts/archive-study-agent.mjs` produit le rapport de couverture et l'index d'intelligence ; `data/match-knowledge.json` centralise les connaissances utilisables par les agents et le simulateur.
- **Contrôles ajoutés :** `scripts/validate-archive-memory.mjs` vérifie la cohérence de l'index, les preuves des résultats historiques, l'import dans la banque centrale et la fraîcheur des rapports de l'agent.
- **Workflow :** l'ordre est désormais archivage → étude historique → audit/index interne → construction de la banque centrale → validation → simulation. Le cerveau central ne marque l'agent mémoire comme terminé que si les sorties de recherche, d'audit et d'intelligence sont fraîches et cohérentes.
- **Correction de données :** la banque centrale doit compter uniquement les résultats avec score final confirmé dans `verified_archived_results`, et non tous les matchs terminés ayant seulement un statut confirmé.
- **Fichiers modifiés/créés :** `scripts/archive-study-agent.mjs` (créé), `scripts/validate-archive-memory.mjs`, `scripts/build-knowledge-base.mjs`, `scripts/brain-director.mjs`, `.github/workflows/agents.yml`, `.github/project-memory/CAHIER-DES-CHARGES.md`.
- **Validation à faire :** le prochain workflow doit exécuter les deux agents d'archives, produire `data/archive-study.json` et `data/archive-intelligence.json`, réussir `validate-archive-memory.mjs`, puis transmettre la mémoire au simulateur. Le test de bout en bout n'est pas encore confirmé.
- **Précision :** données internes au fonctionnement et hors navigation ; les fichiers JSON d'un dépôt GitHub Pages public restent consultables par URL et ne sont pas confidentiels.
- **Prochaine action exacte :** vérifier le workflow GitHub Actions déclenché par les derniers commits, puis inspecter les compteurs réels de résultats confirmés, les profils d'équipes et les confrontations historiques. Ne jamais présenter le nombre total d'archives comme le nombre de résultats vérifiés.


### Session complémentaire — ressources internes et raccordement des archives

- **Demande confirmée :** Banque de données et Archives restent internes au moteur ; l'agent historique étudie les archives pour que les agents et le simulateur puissent réutiliser les résultats plus tard.
- **Pages publiques :** navigation réduite à six rubriques. Les anciennes pages `database.html` et `archive.html` ont été retirées de la racine du site.
- **Publication Pages :** le workflow crée `_site` à partir d'une liste blanche. Il copie les six pages publiques et uniquement `matches.json`, `calendar.json`, `simulation-lab.json`, `system-status.json`. Les fichiers d'archives et de mémoire détaillée restent hors de l'artefact Pages.
- **Pilotage :** le bloc mémoire historique lit désormais le résumé public de `system-status.json`, pas les fichiers internes `archive-research.json` ou `archive-study.json`.
- **Validation de sécurité de publication :** `scripts/validate-site.mjs` interdit les références directes des pages publiques aux fichiers/dossiers internes d'archives et de connaissances.
- **Pipeline actif :** `archive.mjs` → `archive-research-agent.mjs` → `archive-study-agent.mjs` → `build-knowledge-base.mjs` → `validate-archive-memory.mjs` → `simulate-matches.mjs`. Un seul agent de recherche parcourt les archives ; l'étape suivante audite la couverture et prépare l'index de récupération.
- **Raccordement simulateur :** le simulateur lit maintenant `data/archive-research.json` (et non un fichier d'index distinct) ; il exige des résultats antérieurs au coup d'envoi, sourcés et horodatés, et filtre les historiques par football.
- **Snapshot historique disponible :** 3 923 fiches lues ; 3 222 statuts terminés explicites ; 3 173 résultats avec score et preuve retenus ; 701 statuts non confirmés exclus ; 49 scores manquants ; 408 profils d'équipes ; 2 240 paires H2H. Source observée : OpenLigaDB uniquement, football uniquement.
- **Tests de code :** compilation syntaxique réussie des scripts actifs d'archives, de mémoire, de simulation, de coordination et du statut ; script inline du Pilotage compilé sans erreur. Le validateur Pages a été renforcé contre l'accès direct aux fichiers internes.
- **À confirmer au prochain workflow :** la génération précédente indiquait `archive_research_used: false` malgré le rapport existant. Le code est raccordé maintenant ; attendre le nouveau cycle et contrôler `data/simulation-lab.json` pour confirmer `archive_research_used: true` et les résultats réellement consommés.
- **Confidentialité :** les fichiers internes sont absents du site Pages publié, mais le dépôt GitHub reste public ; aucune confidentialité réelle ne peut être revendiquée avant migration vers un stockage privé.


### Dernière vérification — chaîne d'archives réellement active

- Le workflow courant possède deux étapes complémentaires : `archive-research-agent.mjs` construit les historiques vérifiés ; `archive-study-agent.mjs` contrôle la couverture et génère les index internes de récupération.
- `build-knowledge-base.mjs` consolide ensuite les profils dans `match-knowledge.json`.
- `validate-archive-memory.mjs` vérifie les archives, les sources, les résultats et les index avant le simulateur.
- Le simulateur de ce cycle utilise `data/archive-intelligence.json` comme index historique de récupération ; ne pas remplacer son chemin sans adapter le contrat et le validateur.
- Le workflow Pages copie seulement les six pages utilisateur et les données strictement nécessaires à l'affichage ; il ne copie pas les fichiers détaillés d'archives ni les index internes.
- Le dépôt GitHub reste public, donc l'interface est interne mais les fichiers commités peuvent être consultés directement sur GitHub.
- **À confirmer après le run en cours :** `archive_research_used: true`, un nombre positif de scores archivés confirmés et des rencontres dont l'échantillon historique contient effectivement des résultats archivés.


### Session complémentaire — mémoire interne et validation automatique (25 décembre 2026)

- **Demande confirmée :** Banque de données et Archives restent des ressources internes ; l'agent doit étudier l'historique pour que les agents et le simulateur puissent le réutiliser ultérieurement.
- **État constaté :** la navigation publique contient six rubriques et n'expose pas Banque de données ni Archives. Le Pilotage contient un panneau interne de suivi de la mémoire historique.
- **Pipeline vérifié dans le workflow :** archivage → `archive-research-agent.mjs` → `archive-study-agent.mjs` → `build-knowledge-base.mjs` → `validate-archive-memory.mjs` → `simulate-matches.mjs`.
- **Mémoire produite :** `data/archive-research.json` conserve les profils d'équipes, résultats sourcés, confrontations et index de récupération ; `data/archive-study.json` et `data/archive-intelligence.json` conservent l'audit et l'index préparé ; `data/match-knowledge.json` reçoit les résultats réutilisables.
- **Contrôles renforcés :** seuls les statuts terminés explicites avec score structuré, URL de source et horodatage sont réutilisables. Les résultats des autres sports conservent leurs unités de score et ne sont pas présentés comme des buts de football.
- **Correctifs de code :** correction de la déclaration dupliquée dans le constructeur de mémoire et des expressions régulières de preuve de source dans le simulateur ; le validateur contrôle maintenant les liens entre archive, rapport de recherche, index, base centrale et simulateur.
- **Tests réellement exécutés :** compilation syntaxique réussie des cinq scripts concernés (`archive-research-agent.mjs`, `archive-study-agent.mjs`, `validate-archive-memory.mjs`, `build-knowledge-base.mjs`, `simulate-matches.mjs`). La validation de données complète attend le prochain workflow.
- **Publication des rapports :** le workflow ajoute les trois fichiers d'étude à Git pour conserver la mémoire entre les cycles.
- **État des Actions au moment de la note :** workflow de coordination en attente ; aucune réussite complète du nouveau cycle ni preuve de consommation par le simulateur encore revendiquée.
- **Confidentialité :** « interne » signifie non exposé dans la navigation et utilisé par le moteur ; le dépôt GitHub demeure public. Pour rendre les fichiers réellement privés, il faudra une migration vers un dépôt privé ou un stockage authentifié.
- **Prochaine action exacte :** laisser terminer le workflow, lire les logs de l'étape `validate-archive-memory.mjs`, puis vérifier `archive_research_used` et les résultats effectivement retenus dans `data/simulation-lab.json`.


### Session continue — Banque de données et Archives internes

- **Demande du propriétaire :** ne pas présenter Banque de données et Archives comme rubriques publiques de navigation ; conserver ces éléments en interne et charger un agent de les étudier pour les restituer ultérieurement au simulateur lorsqu'ils seront utiles.
- **Audit du dépôt :** les pages de navigation publiées sont Accueil, À venir, En direct, Analyses, Pilotage et IA locale. Aucune page `database.html` ni `archive.html` n'existe dans l'arborescence actuelle ; aucune nouvelle page publique de ce type ne doit être créée.
- **État de l'architecture :** les données internes existent déjà dans `data/archive/`, `data/archive-research.json`, `data/archive-study.json`, `data/archive-intelligence.json`, `data/match-knowledge.json` et `data/prediction-ledger.json`.
- **Agent existant :** `scripts/archive-research-agent.mjs` étudie les archives confirmées ; `scripts/archive-study-agent.mjs` produit un rapport de couverture et une mémoire `archive-intelligence.json). Le workflow `.github/workflows/agents.yml` exécute l'étude et la validation avant la simulation.
- **Amélioration réalisée :** `scripts/simulate-matches.mjs` charge désormais `data/archive-intelligence.json` en priorité lorsque le rapport est récent (36 h maximum), comporte une date d'archive et des scores confirmés. Il utilise les profils d'équipes et confrontations historiques issus de l'agent d'étude. Si cette mémoire n'est pas fraîche, il utilise seulement la recherche d'archives fraîche comme solution de repli. Les contrôles de provenance, de score, d'horodatage et de date antérieure au coup d'envoi restent appliqués.
- **Workflow :** ajout de `scripts/archive-study-agent.mjs` aux chemins déclenchant le workflow quand le code de l'agent change.
- **Pilotage :** la page `status.html` présente déjà un résumé interne des archives (rencontres conservées, résultats vérifiés, équipes et confrontations) sans publier les dossiers détaillés.
- **Limite importante :** les fichiers JSON servis par un dépôt public GitHub Pages sont techniquement téléchargeables. Ils sont internes à l'architecture et masqués de la navigation, mais pas confidentiels. Ne pas prétendre qu'ils sont protégés par authentification.
- **Prochaine action :** laisser le workflow déclenché par la modification de `scripts/simulate-matches.mjs` terminer ; contrôler sa validation de mémoire, le résultat de la simulation et les rapports Pilotage. Puis étendre progressivement la mémoire étudiée aux autres sports, sans supposer que la couverture football actuelle est déjà multi-sports.


### Résultat mesuré de l'étude des archives — cycle du 25-12-2026 à 18:34 UTC

- L'agent `archive-research-agent` a terminé une étude réelle et a publié `data/archive-research.json`.
- Couverture : 3 923 archives lues ; 3 222 rencontres explicitement terminées ; 3 173 résultats finaux vérifiés et sourcés ; 701 rencontres au statut non confirmé exclues ; 49 rencontres terminées sans score exploitable exclues.
- Mémoire construite : 408 profils d'équipes, 2 240 confrontations historiques, 3 028 matchs avec événements de buts, 2 088 matchs avec nom de buteur.
- Limite actuelle : les 3 173 résultats vérifiés de cet index proviennent d'OpenLigaDB ; ce n'est pas encore une validation indépendante multi-fournisseurs et la couverture historique vérifiée est essentiellement football.
- Banque de connaissances après intégration : 3 003 fiches, 1 336 équipes, 6 026 résultats historiques, 8 domaines sources.
- **Point à corriger avant validation finale :** le simulateur d'un cycle antérieur a indiqué `archive_research_used: false`, car le rapport secondaire `archive-intelligence.json` n'avait pas encore été généré dans ce cycle. Le workflow actuel a maintenant les deux étapes ordonnées (`archive-research-agent.mjs` puis `archive-study-agent.mjs`) et un run de coordination est en cours pour vérifier l'utilisation effective de la mémoire par le simulateur.
- Le site Pages ne copie pas les archives annuelles ni les rapports détaillés internes dans son artefact public ; seul le résumé de Pilotage est exposé. Le dépôt GitHub reste public et les fichiers commités restent consultables directement dans le dépôt.


### Vérification réelle de la mémoire historique — 25 décembre 2026

- Le dernier `data/simulation-lab.json` observé confirme `archive_research_used: true` et une référence fraîche à `data/archive-research.json`.
- Résultat observé : 3 923 archives lues ; 3 173 scores confirmés ; 408 profils d'équipes ; 2 240 paires H2H ; 105 simulations générées sur 112 candidates.
- Le simulateur a exploité des confrontations directes historiques pour 15 rencontres, mais `fixtures_with_archived_history: 0` : aucune équipe des 105 simulations n'a encore consommé les historiques de forme issus de cette archive. Cause probable : archive actuelle football/compétitions OpenLigaDB, sans recoupement des équipes prioritaires du cycle. À vérifier par correspondance des noms/identifiants et par extension de la couverture des compétitions.
- Couverture de l'archive : football uniquement ; source unique OpenLigaDB (100 %). L'extension multi-sports et multi-sources reste une priorité.
- 105 prédictions en attente, 0 réglée dans le rapport d'étude : aucune précision prédictive ne doit être annoncée.
- La collecte est planifiée toutes les quatre heures et le workflow d'agents est déclenché après succès de la collecte ; l'agent historique travaille donc de façon récurrente.
- Les pages publiques restent limitées aux six rubriques. Les fichiers historiques et la banque de données ne sont pas copiés dans l'artefact Pages. Attention : le dépôt GitHub est public, donc « interne » ne signifie pas confidentiel.
- **Prochaine action exacte :** améliorer le rapprochement historique équipe/identifiant/alias et étendre les sources d'archives aux autres sports sans introduire de résultats non vérifiés ; puis mesurer les échantillons réellement consommés par le simulateur.


### Correction après contrôle des dates et correspondances d'équipes

- Le fichier `data/simulation-lab.json` précédemment lu (18:35:40Z) est antérieur au rapport `data/archive-research.json` relu ensuite (18:37:06Z). Son compteur `fixtures_with_archived_history: 0` ne permet pas d'évaluer le nouvel index.
- Contrôle indépendant : 25 noms d'équipes parmi les 104 équipes distinctes des 105 simulations précédentes correspondent à des profils historiques par normalisation ; 39 rencontres candidates disposent d'au moins un historique d'équipe vérifié dans les 180 jours avant le coup d'envoi.
- Cela prouve une correspondance potentielle, pas encore une consommation effective par le simulateur. Il faut lire la prochaine simulation créée après l'index historique courant et vérifier `fixtures_with_archived_history`, `home_confirmed_archive_sample` et `away_confirmed_archive_sample`.
- Ne pas modifier le modèle sur la base de cette vérification manuelle ; elle sert uniquement à contrôler le raccordement des données.


### Session — 2026-12-25 — Mémoire historique interne et contrôle du simulateur

- **Demande du propriétaire :** la Banque de données et les Archives doivent rester des ressources internes ; un agent doit étudier l'historique en continu pour fournir des éléments réutilisables aux spécialistes et au simulateur.
- **Organisation vérifiée :** le menu public comporte six rubriques ; les ressources Banque de données et Archives ne figurent pas dans la navigation publique. Les données historiques sont conservées dans le dépôt et traitées par les workflows. Le dépôt étant public, les fichiers JSON ne sont pas confidentiels ni protégés contre une consultation directe par URL.
- **Chaîne exécutée avec succès :** archivage → `scripts/archive-research-agent.mjs` → `scripts/archive-study-agent.mjs` → construction de `data/match-knowledge.json` → `scripts/validate-archive-memory.mjs` → simulation indépendante → rapprochement des prédictions → coordination et pilotage.
- **Workflow GitHub Actions :** run `51830280085`, conclusion `success`. Les étapes d'étude historique, d'audit/indexation, de construction de la banque, de validation de la mémoire, de simulation et de contrôle des rapports sont toutes terminées avec succès.
- **Dernier index historique observé :** 3 923 archives ; 3 222 rencontres explicitement terminées ; 3 173 résultats avec score et source vérifiés ; 49 rencontres terminées sans score exploitable ; 408 profils d'équipes ; 2 240 confrontations ; 3 028 rencontres avec événements de buts ; 2 088 rencontres avec buteurs nommés. La couverture vérifiée de cet index est actuellement football uniquement.
- **Simulation exécutée après l'index :** 112 rencontres considérées, 105 simulées, 7 avec historique insuffisant ; mémoire d'archives marquée disponible ; 15 confrontations directes historiques présentes en contexte. Le rapport indique toutefois `fixtures_with_archived_history: 0` : aucune des 105 simulations n'a compté un résultat d'équipe provenant de l'archive dans son échantillon final de dix matchs. Les résultats récents des sources courantes semblent déjà remplir ces échantillons ; il faut garder ce point mesuré et vérifier les cas où les sources récentes sont insuffisantes.
- **Limite confirmée :** la mémoire archive est bien construite et validée, mais la couverture historique multi-sports n'est pas acquise. Ne pas annoncer de statistiques d'autres sports tant que les archives et leurs scores spécifiques ne sont pas vérifiés.
- **Prochaine action exacte :** améliorer le rapprochement des équipes par identifiants/alias et vérifier, sur les prochaines simulations avec moins de résultats récents, que les archives complètent effectivement les échantillons ; élargir ensuite la collecte historique aux autres sports avec preuves et unités de score propres à chaque sport. Continuer séparément le contrôle mobile des six rubriques publiques et du défilement.


### Résultat du premier cycle complet de mémoire historique — 25 décembre 2026

- **Workflow GitHub Actions :** le cycle `51830280085` a terminé avec succès.
- **Contrôle mémoire :** `validate-archive-memory.mjs` a réussi avant la simulation.
- **Archive canonique :** 3 923 fiches conservées (2024–2026).
- **Étude de l'agent :** 3 923 fiches parcourues ; 3 222 explicitement terminées ; 3 173 scores finaux confirmés avec source et horodatage ; 49 rencontres terminées sans score exploitable exclues des résultats ; 701 statuts non confirmés écartés.
- **Index historique :** 408 profils équipe/sport ; 2 240 confrontations directes indexées ; 3 028 rencontres avec événements de but ; 2 088 avec buteur nommé.
- **Banque centrale :** 1 336 profils d'équipes, 6 026 résultats historiques, 8 domaines de sources. Le nombre de résultats archivés vérifiés est bien 3 173, pas le nombre total de fiches.
- **Couverture actuelle de l'archive :** football uniquement. Le système est conçu pour plusieurs sports, mais il ne faut pas prétendre que l'historique basketball, tennis ou cricket est déjà couvert.
- **Réutilisation par le simulateur :** 105 simulations publiées pendant ce cycle ; 39 rencontres ont utilisé au moins un résultat issu de la mémoire d'archives, soit 340 observations archivées utilisées au total. Les autres dossiers ont utilisé d'autres résultats sportifs vérifiés disponibles. Exemple de simulation : échantillon d'archives nul pour certaines équipes, ce qui doit rester explicitement visible.
- **Agent central :** l'ordre `archive-research-agent` a été marqué `completed` après production des rapports et index frais, avec 3 173 scores confirmés.
- **Limite connue :** les archives ne fournissent pas à elles seules les tirs, corners, cartons ou autres événements non collectés ; ne jamais les déduire du score.
- **Correction suivante :** `coordinate-agents.mjs` a été corrigé pour diffuser le vrai décompte sportif de l'archive aux spécialistes (au lieu d'un objet vide). Le workflow suivant doit confirmer cette transmission.


### Session — 25 décembre 2026 — Mémoire historique interne et réutilisation

- **Décision propriétaire confirmée :** Banque de données et Archives restent des modules internes. Elles ne doivent pas figurer comme rubriques dans le menu principal. Leur rôle est de conserver, étudier et fournir des connaissances aux agents et au simulateur lorsqu'elles sont pertinentes.
- **Contrôle du déploiement public :** `.github/workflows/pages.yml` assemble explicitement les six pages publiques et uniquement les fichiers JSON nécessaires à leur affichage. Les répertoires/fichiers internes `data/archive/`, `data/match-knowledge.json`, `data/archive-research.json`, `data/archive-study.json` et `data/archive-intelligence.json` ne sont pas copiés dans l'artefact GitHub Pages. Le dépôt GitHub reste toutefois public : l'absence dans Pages ne rend pas les fichiers confidentiels au niveau du dépôt.
- **Chaîne de traitement contrôlée :** archivage → `archive-research-agent.mjs` → audit/index interne `archive-study-agent.mjs` → `build-knowledge-base.mjs` → validation `validate-archive-memory.mjs` → simulateur.
- **État du dernier rapport disponible au moment de l'audit :** 3 923 archives indexées ; 3 222 rencontres explicitement terminées ; 3 173 résultats avec score confirmé et source horodatée ; 701 rencontres passées non confirmées ; 49 rencontres terminées sans score exploitable ; 408 profils d'équipes.
- **Constat sur le simulateur :** le rapport de simulation précédent indiquait que la mémoire d'archives était fraîche, mais le compteur de rencontres ayant réellement utilisé des résultats d'archives était à zéro. L'audit des noms a montré des variantes courantes entre sources (ex. « Everton » / « Everton FC », « Tottenham Hotspur » / « Tottenham Hotspur FC »).
- **Correction code :** `scripts/simulate-matches.mjs` ajoute une normalisation prudente des préfixes/suffixes de clubs et une table de correspondance canonique pour les confrontations directes. Les noms exacts restent prioritaires ; les variantes courantes sont utilisées comme repli.
- **Estimation de couverture sur le snapshot courant, avant exécution du nouveau simulateur :** 43 rencontres candidates sur 114 ont au moins un historique d'archive associé ; 36 ont au moins trois résultats d'archive valides pour chacune des deux équipes. Ce calcul statique doit être confirmé par le nouveau `data/simulation-lab.json`.
- **Tests exécutés :** compilation syntaxique réussie des scripts archive, audit, validation, base de connaissances, simulateur, cerveau central et état système ; scripts intégrés de Pilotage compilés sans erreur ; navigation vérifiée sur les six pages publiques.
- **GitHub Actions :** le cycle de coordination `51830505102` est en cours ; les étapes d'étude, d'audit, de validation et de simulation sont présentes dans le workflow. Ne pas déclarer le pipeline de bout en bout validé avant son résultat final et l'inspection des fichiers générés.
- **Prochaine action exacte :** attendre la fin du cycle `51830505102`, vérifier que `data/archive-study.json` et `data/archive-intelligence.json` sont générés, que `validate-archive-memory.mjs` réussit, puis vérifier que `data/simulation-lab.json` indique une utilisation effective des historiques d'équipes et des confrontations. Comparer les nouveaux compteurs aux estimations ci-dessus.


### Validation du raccordement des archives au simulateur — 25 décembre 2026, 18:38 UTC

- **Agent d'étude :** cycle terminé avec succès. L'index `data/archive-research.json` a examiné 3 923 fiches archivées ; 3 222 étaient explicitement terminées ; 3 173 résultats disposent d'un score final et d'une preuve de source ; 701 fiches non confirmées et 49 scores manquants sont exclus des résultats vérifiés.
- **Mémoire historique :** 408 profils d'équipes, 2 240 paires de confrontations directes, 3 028 archives avec événements de buts et 2 088 archives avec buteurs nommés. La couverture historique vérifiée de ce cycle est actuellement football uniquement ; ne pas extrapoler cette couverture aux autres sports.
- **Banque de données enrichie :** 1 336 équipes, 6 026 résultats historiques, 8 domaines de sources ; 3 173 résultats archivés vérifiés intégrés.
- **Consommation réelle par le simulateur :** `data/simulation-lab.json` généré à 18:38:14Z indique `archive_research_used: true`, 3 173 scores historiques disponibles, 39 rencontres simulées avec au moins un résultat d'équipe archivé utilisable et 15 confrontations directes vérifiées. La mémoire n'est pas seulement stockée : elle est effectivement consultée.
- **Garde-fous :** seules les données antérieures au coup d'envoi, datées et sourcées sont admises ; aucun bookmaker n'est utilisé. Les 105 prévisions du cycle restent en attente d'évaluation sur des scores finaux vérifiés ; aucune précision ni performance ne doit être revendiquée à ce stade.
- **Validation GitHub Actions :** le cycle complet de coordination, étude d'archives, audit, enrichissement de la banque, validation de la mémoire, simulation, évaluation et publication des rapports s'est terminé avec succès sur le run `51830280085`.
- **Publication publique :** le workflow Pages a validé les scripts et construit le site public sans inclure les fichiers internes d'archives ni la banque de données ; le déploiement associé a réussi. Les indicateurs agrégés restent visibles dans Pilotage.
- **Confidentialité :** les données sont internes au fonctionnement et absentes de l'artefact GitHub Pages, mais le dépôt GitHub reste public ; les fichiers source restent donc consultables directement sur GitHub. Ne pas qualifier le dépôt de privé.
- **Prochaine action :** étendre progressivement l'index historique aux autres sports et améliorer les alias d'équipes ; garder les échantillons réellement consommés visibles dans les rapports du simulateur.


### Session — raccordement effectif des archives et correction IA locale / Accueil

- **Mémoire historique :** le cycle du 25 décembre 2026 a généré `data/archive-research.json` à 18:38:09Z : 3 923 archives lues, 3 222 statuts terminés explicites, 3 173 scores terminés sourcés, 701 résultats non confirmés exclus et 49 scores absents écartés. Couverture événementielle disponible : 3 140 mi-temps, 3 028 listes d'événements de but, 2 088 avec buteur nommé ; 408 profils et 2 240 paires de confrontations.
- **Simulateur :** `data/simulation-lab.json` généré à 18:38:14Z confirme `archive_research_used: true`, 3 173 scores historiques disponibles et 39 rencontres candidates avec au moins un historique d'équipe issu des archives ; 105 simulations produites sur 112 rencontres de football considérées. Les marchés tirs, tirs cadrés, corners, cartons, fautes, touches, arrêts et joueurs restent indisponibles tant que leurs données sources ne sont pas présentes.
- **Pilotage / IA locale :** `scripts/system-status.mjs` publie maintenant un résumé `recent_orders` limité à 10 ordres sans identifiants de rencontres ; `local-ai.html` lit uniquement `data/system-status.json` et ne tente plus de charger `agent-health.json`, `agent-board.json` ou `brain-orders.json` qui ne sont pas publiés dans l'artefact Pages.
- **Accueil / défilement :** suppression du second `setInterval(render)` qui reconstruisait la page sans condition. L'Accueil conserve seulement le contrôle de fenêtre glissante et ne reconstruit ses cartes que si la liste change.
- **Contrôles :** compilation syntaxique réussie des scripts `system-status`, `validate-site`, `simulate-matches`, `build-knowledge-base`, `archive-research-agent` et `archive-study-agent`. Le déploiement Pages précédent a réussi avec la liste blanche de fichiers ; le déploiement du dernier commit est en cours au moment de cette note.
- **Confidentialité :** les bases et archives restent hors du site Pages ; le dépôt GitHub étant public, elles restent accessibles depuis le dépôt lui-même. Ne pas qualifier ce stockage de confidentiel.
- **Prochaine action :** confirmer le workflow de coordination du dernier commit et le déploiement Pages, puis tester sur Android les six rubriques et le défilement vers le haut/bas. Ensuite poursuivre la résolution d'identité d'équipe et l'élargissement des sources historiques multi-sports.


### Validation finale du cycle archive → mémoire → simulateur — 25-12-2026 18:38 UTC

- **Workflow de coordination :** run `51830346035` terminé avec succès. Les étapes d'étude d'archives, d'audit, de construction de mémoire, de validation et de simulation sont toutes vertes.
- **Rapport historique :** `data/archive-research.json` généré à `18:38:09Z` ; 3 923 fiches lues, 3 222 explicitement terminées, 3 173 résultats finaux confirmés, 701 statuts non confirmés exclus, 49 scores manquants exclus, 408 profils d'équipes, 2 240 confrontations, 3 028 matchs avec événements de buts, 2 088 matchs avec buteur nommé.
- **Audit secondaire :** `data/archive-study.json` et `data/archive-intelligence.json` générés ; 36 compétitions indexées. Aucune prédiction réglée à ce jour : précision, Brier et log-loss restent indisponibles, donc aucune performance ne doit être revendiquée.
- **Banque de connaissances :** 3 003 fiches, 1 336 équipes, 6 026 résultats historiques, 8 domaines sources.
- **Simulateur :** `data/simulation-lab.json` généré à `18:38:14Z` ; 105 simulations, 7 rencontres sans historique suffisant ; `archive_research_used: true`, 3 173 scores historiques confirmés disponibles, 39 simulations ont effectivement intégré des résultats archivés, 15 confrontations historiques disponibles comme contexte. Les confrontations directes ne sont pas utilisées pour calculer les probabilités.
- **Limite de couverture :** les 3 173 résultats historiques confirmés de cet index proviennent d'OpenLigaDB ; le système doit encore diversifier les preuves et étendre la couverture historique vérifiée aux autres sports.
- **Publication :** le workflow Pages assemble uniquement les six pages utilisateur et les données nécessaires à leur affichage ; l'étape d'assemblage sans archives ni base interne a réussi. Le déploiement Pages est en cours au moment de cette note.
- **Prochaine priorité :** étendre la couverture historique multi-sports et multi-fournisseurs, puis augmenter le nombre de rencontres futures disposant d'un historique compatible ; ne pas modifier automatiquement les poids du simulateur tant que l'évaluation chronologique n'est pas suffisante.


### Résultat vérifié — cycle 51830280085

- Le workflow complet a terminé en succès.
- Étude des archives, audit de couverture, base centrale, validation de la mémoire et simulateur : tous en succès.
- Fichiers générés et committés : `data/archive-research.json`, `data/archive-study.json`, `data/archive-intelligence.json`, `data/match-knowledge.json`, `data/simulation-lab.json`.
- Couverture : 3 923 lignes d'archives lues ; 3 222 statuts terminés explicites ; 3 173 résultats confirmés ; 49 scores manquants ; 408 équipes ; 2 240 confrontations ; 3 028 rencontres avec événements de buts ; 2 088 avec buteurs nommés.
- Simulation : 112 candidates, 105 simulées, 7 insuffisantes ; archive utilisée ; 39 rencontres ont réellement retenu au moins un résultat d'archive ; 15 confrontations directes disponibles.
- L'ancien compteur nul a été corrigé en conservant la provenance archive lors de la déduplication avec les résultats déjà présents dans les flux récents.
- Couverture confirmée de cette archive : football uniquement.
- Confidentialité : les fichiers ne sont pas dans l'artefact Pages ni dans la navigation publique, mais le dépôt GitHub est public ; les fichiers bruts restent consultables sur GitHub.
- **Prochaine action :** continuer à améliorer les correspondances d'identités équipe/source et élargir la couverture multi-sports avec des scores structurés et vérifiés. Contrôler ensuite le déploiement Pages du commit de données.

### Résultat confirmé — la mémoire d'archives alimente maintenant le simulateur

- Archive intelligence : 3 173 scores finaux confirmés, 408 profils d'équipes, 2 240 confrontations, 3 028 matchs avec événements de but.
- Simulation du cycle 18:38:14Z : `archive_research_used: true`, source `data/archive-intelligence.json`, 39 rencontres avec au moins un historique d'équipe archivé, 15 confrontations directes vérifiées.
- 105 simulations générées sur 112 rencontres candidates ; 7 manquent encore d'un échantillon historique suffisant.
- L'ancien compteur `fixtures_with_archived_history: 0` provenait du cycle précédent et est désormais remplacé par 39 après amélioration du rapprochement des noms d'équipes.
- Limite restante : l'archive analysée couvre actuellement le football et une seule source principale, OpenLigaDB. Étendre la mémoire aux autres sports et fournisseurs reste le prochain gros chantier.


### Vérification après exécution — archives réellement utilisées par le simulateur

- Workflow de coordination précédent : terminé avec succès ; l'agent d'étude, l'audit historique, la construction de la banque centrale, la validation mémoire et la simulation ont tous réussi.
- Dernier rapport d'archives observé : `2026-12-25T18:38:09Z`, 3 923 fiches lues, 3 173 résultats avec score et source horodatée, 408 profils d'équipes, 2 240 confrontations directes.
- Dernière simulation : `2026-12-25T18:38:14Z`, `archive_research_used: true`, mémoire `data/archive-intelligence.json`, 3 173 scores disponibles, **39 rencontres sur 105 simulées ont effectivement consommé au moins un historique d'équipe archivé**, 15 confrontations directes vérifiées en contexte.
- Correction : le simulateur utilise l'index enrichi `data/archive-intelligence.json` lorsqu'il est frais, et `data/archive-research.json` comme repli. La banque centrale importe parallèlement le rapport canonique de recherche.
- Le constat provisoire précédent de zéro historique d'équipe consommé est dépassé par cette nouvelle exécution.
- Limite persistante : couverture d'archives observée uniquement en football et provenant d'OpenLigaDB ; les autres sports nécessitent leurs propres résultats archivés vérifiés.
- Publication Pages : les fichiers internes restent exclus de l'artefact public ; le dépôt GitHub reste public.
- Prochaine priorité : augmenter la couverture historique d'autres sports et vérifier les performances du simulateur sur des prédictions réglées, sans modifier automatiquement ses paramètres.


### Audit de composition des archives par sport

Lecture des archives annuelles :
- 2026 : 2 905 fiches, dont 2 899 football et 6 cricket ; 2 268 statuts terminés confirmés et 637 résultats non confirmés.
- 2025 : 976 fiches football ; 933 terminées et 43 non confirmées.
- 2024 : 42 fiches football ; 21 terminées et 21 non confirmées.
- L'agent d'étude a validé 3 173 scores historiques sourcés, actuellement tous football. Les 6 fiches cricket n'ont pas encore de résultat final réutilisable selon le contrat actuel.
- **Décision qualité :** ne pas interpréter les scores football comme des scores d'autres sports. Ajouter ensuite des parseurs historiques propres à chaque sport (cricket, basket, tennis, etc.), avec champs, règles et sources adaptés ; tant qu'ils n'existent pas, les données restent en attente et n'alimentent pas les calculs.


### Session complémentaire — étude historique et raccordement au simulateur

- **Agent historique :** `scripts/archive-research-agent.mjs` est le seul agent de recherche historique exécuté dans le workflow. Le traitement est placé après `scripts/archive.mjs`, puis avant `scripts/build-knowledge-base.mjs`, la validation et `scripts/simulate-matches.mjs`.
- **Rapport canonique :** `data/archive-research.json`. Le rapport d'audit `data/archive-study.json` est également généré ; le simulateur et la banque utilisent le rapport canonique.
- **Cycle réel validé :** archives examinées 3 923 ; statuts terminés explicites 3 222 ; résultats vérifiés 3 173 ; non confirmés écartés 701 ; sans score final 49 ; profils équipes 408 ; confrontations 2 240.
- **Banque interne :** `data/match-knowledge.json` affiche `verified_archived_results: 3173` et `archived_teams_profiled: 408`.
- **Validateur :** `scripts/validate-archive-memory.mjs` a terminé avec succès sur le cycle observé.
- **Simulateur :** le cycle précédent a produit 105 simulations sur 112 rencontres et déclaré la mémoire d'archives fraîche. Il n'a toutefois retenu aucun résultat d'archive dans les dix derniers matchs des échantillons finaux ; la mémoire est disponible, mais son apport direct reste à améliorer/mesurer. Le script a été corrigé pour lire exclusivement le rapport canonique et éviter de privilégier un ancien schéma d'intelligence secondaire.
- **Pages publiques :** les six rubriques publiques ne présentent pas Banque de données ni Archives ; l'artefact Pages n'embarque pas les archives ni la base sportive.
- **Limite de confidentialité :** dépôt GitHub public ; exclusion de Pages ≠ confidentialité du dépôt.
- **Prochaine action :** attendre le workflow déclenché par l'alignement du simulateur sur le rapport canonique ; vérifier la validation d'archive, la fraîcheur, le nombre de matchs avec historique réellement utilisé et le succès de la coordination centrale. Ensuite, améliorer le raccordement des échantillons d'archives sans compter deux fois les mêmes rencontres.


### Résultat du dernier contrôle de publication et des rapports locaux

- **GitHub Pages :** déploiement `51830525846` terminé avec succès ; les étapes de validation JavaScript, assemblage de la liste blanche, upload et déploiement sont toutes vertes.
- **Pilotage et IA locale :** `data/system-status.json` contient maintenant 10 ordres récents expurgés ; `local-ai.html` ne charge plus que ce résumé public et n'appelle plus les JSON internes non publiés.
- **Accueil :** le rendu périodique inconditionnel a été supprimé ; seul le contrôle de la fenêtre glissante reconstruit les cartes si la liste change.
- **Workflow des agents :** le run `51830505102` a réussi les étapes de collecte, d'étude d'archives, de validation de mémoire, de simulation, de statut et de validation des rapports ; il a échoué uniquement à la dernière publication Git après trois courses de push concurrentes sur `main`. Les sorties vérifiées sont présentes dans le dépôt, mais le prochain cycle doit confirmer une publication propre sans course.
- **Test téléphone :** pas encore réalisé ; le scroll mobile ne doit pas être déclaré définitivement validé sans contrôle sur Android.


### Suite — récupération historique et relance de validation

- L'archive et la mémoire sont maintenant réellement séparées de l'interface publique : les pages autonomes `database.html` et `archive.html` ne sont plus dans le dépôt ; le workflow Pages assemble uniquement les six pages utilisateur et quatre fichiers de données opérationnelles. Les fichiers `data/archive/`, `data/archive-research.json`, `data/archive-study.json`, `data/archive-intelligence.json` et `data/match-knowledge.json` restent dans le pipeline interne.
- Le workflow exécute l'étude des archives, l'audit de couverture, l'import dans la banque centrale, la validation des liens de récupération, puis le simulateur.
- Le dernier audit historique disponible contient 3 923 fiches lues, 3 222 rencontres explicitement terminées, 3 173 scores confirmés et sourcés, 408 profils d'équipes et 2 240 paires H2H. La couverture étudiée reste actuellement football uniquement.
- Le diagnostic de récupération a identifié une cause au précédent résultat nul : les noms d'équipes diffèrent entre fournisseurs (suffixes FC/AFC, préfixes, variantes). Le simulateur utilise maintenant une normalisation canonique prudente et conserve la provenance des lignes historiques.
- Test de récupération hors exécution du simulateur : sur les 105 rencontres prioritaires de l'échantillon, 43 ont au moins un profil historique récupérable et 36 disposent d'au moins trois résultats archivés pour chacune des deux équipes. Ce chiffre est un contrôle de correspondance, pas encore le résultat d'une simulation publiée.
- Exécution GitHub Actions `51830573020` en cours : la collecte des résultats récents a réussi ; l'étape d'étude des archives, la validation et la nouvelle simulation sont encore à venir.
- **Prochaine action :** attendre la fin de cette exécution, puis lire `data/simulation-lab.json` et vérifier le nombre réel de simulations ayant consommé les archives avant de déclarer la liaison validée.


### Cycle de validation réel — 25 décembre 2026, 18:37 UTC

- **GitHub Actions :** le cycle `Recurring sports agent coordination` (run `51830280085`) s'est terminé avec succès. Étude des archives, audit, banque centrale, validation de cohérence, simulation et orchestration ont tous réussi.
- **Archives :** 3 923 fiches examinées ; 3 222 explicitement terminées ; 3 173 résultats avec score final et source horodatée ; 701 statuts non confirmés exclus ; 49 résultats terminés sans score exploitable exclus.
- **Mémoire :** 408 profils d'équipes, 2 240 confrontations directes, 36 compétitions indexées, 3 028 rencontres avec événements de but, 2 088 avec buteurs nommés. Source historique observée : OpenLigaDB.
- **Banque centrale :** 3 003 fiches de rencontres, 1 336 équipes, 6 026 résultats historiques, 8 domaines de sources ; 3 173 résultats archivés vérifiés intégrés.
- **Simulateur :** 112 rencontres de football considérées, 105 simulations publiées, 7 sans historique suffisant ; 39 rencontres ont effectivement réutilisé des résultats d'archives et 15 disposaient d'une confrontation historique vérifiée. Les cotes bookmaker ne sont pas des entrées. Les marchés corners/tirs/cartons/fautes restent indisponibles sans événements sources.
- **Évaluation :** 105 prévisions en attente ; 0 résultat réglé à ce cycle ; aucune précision ni calibration revendiquée ; aucun ajustement automatique des paramètres.
- **Pages :** déploiement GitHub Pages réussi (run `51830525846`). L'artefact public a passé la validation JavaScript et n'inclut pas les données internes d'archives/banque.
- **Limites de couverture à traiter :** l'historique exploitable est actuellement principalement football/OpenLigaDB ; la couverture tennis reste absente. Il faut diversifier les sources historiques gratuites et valider la couverture basketball/cricket avant de revendiquer un simulateur multi-sports complet.
- **Prochaine action exacte :** étendre la mémoire historique aux autres sports à partir de sources publiques gratuites et vérifiables ; ensuite auditer les fiches d'analyses pour afficher les échantillons d'archives et les limites dans chaque dossier.


### Session — 25 décembre 2026 — mémoire historique interne réellement consommée

- **Demande du propriétaire :** poursuivre le développement ; retirer Banque de données et Archives de l'interface publique et confier l'étude des archives à un agent qui pourra retrouver et transmettre les informations historiques lorsque les spécialistes ou le simulateur en auront besoin.
- **Interface :** les fichiers `database.html` et `archive.html` ont été retirés du site ; les six pages publiques conservées ont chacune les six mêmes liens de navigation. Les données historiques restent dans le dépôt et les workflows, hors navigation utilisateur.
- **Agent enregistré :** `archive-research-agent`. Il parcourt les fichiers annuels en lecture seule, exige statut terminé, score final exploitable, date valide, URL et horodatage source, puis indexe équipes, sports, compétitions, confrontations et événements disponibles. `archive-study-agent.mjs` produit le contrôle de couverture et l'index de récupération consommé par le simulateur ; ce contrôle est déterministe, non un LLM autonome.
- **Chaîne exécutée :** `archive.mjs` → `archive-research-agent.mjs` → `archive-study-agent.mjs` → `build-knowledge-base.mjs` → `validate-archive-memory.mjs` → `simulate-matches.mjs` → `brain-director.mjs`.
- **Résultat des archives :** 3 923 fiches lues ; 3 222 terminées explicitement ; 3 173 scores finaux source-horodatés ; 701 statuts non confirmés écartés ; 49 rencontres terminées sans score exploitable écartées ; 408 profils d'équipes ; 2 240 confrontations ; 36 compétitions.
- **Données d'événements disponibles :** 3 140 mi-temps ; 3 028 fiches avec événements de but ; 2 088 avec buteur nommé. Source des 3 173 résultats : OpenLigaDB uniquement. Ces données sont sourcées et horodatées, mais ne sont pas encore recoupées avec un deuxième fournisseur indépendant.
- **Banque centrale :** 3 173 résultats historiques vérifiés intégrés ; 408 équipes profilées ; 6 026 résultats historiques au total dans l'index de connaissances.
- **Simulateur :** 105 prévisions produites sur 112 rencontres prioritaires de football ; 7 rejetées pour historique insuffisant ; 39 rencontres avec historique d'archive utilisé ; 15 avec confrontation directe vérifiée ; aucune entrée bookmaker. Une correction d'adaptateur a été faite pour lire `last_matches` du rapport d'intelligence, en plus de `last_results`, afin que les archives alimentent réellement les historiques récents.
- **Évaluation :** 105 prévisions en attente, 0 résultat réglé ; aucune précision ni calibration ne doit être annoncée avant les résultats finaux vérifiés.
- **Contrôle :** le validateur de mémoire historique a réussi sur 3 923 archives, 3 173 résultats, 408 profils et 5 020 lignes de résultats d'équipe. Le cerveau central a marqué l'agent historique terminé après contrôle de fraîcheur.
- **Limites restantes :** l'archive vérifiée présente dans ce lot est football uniquement et issue d'OpenLigaDB ; enrichir les autres sports et recouper les résultats avec des fournisseurs indépendants. Les tirs, corners, cartons, fautes et marchés joueurs restent indisponibles sans sources événementielles adaptées.
- **Confidentialité :** les interfaces HTML publiques de Banque de données et Archives sont supprimées. Les fichiers JSON du dépôt public restent accessibles directement sur GitHub ; aucune confidentialité technique n'est garantie par le seul retrait de la navigation.
- **Prochaine action exacte :** contrôler le prochain cycle complet, confirmer que le simulateur conserve l'utilisation effective des archives (pas seulement `archive_research_used=true`, mais aussi des échantillons d'archives non nuls), puis enrichir progressivement la couverture événementielle et multi-sports sans inventer les champs absents.


### Résultat vérifié du cycle d'étude historique — commit `ad4662103a7eacfc3c60f6a6cf12ef655c2b4fff`

- **Étude d'archives :** 3 923 fiches lues ; 3 222 explicitement terminées ; 3 173 résultats confirmés ; 701 passées non confirmées écartées des bilans ; 49 terminées sans score final exploitable ; 408 profils d'équipes ; 2 240 paires de confrontations ; 36 compétitions indexées ; 3 028 rencontres avec événements de buts ; 2 088 avec buteurs nommés.
- **Audit interne :** `data/archive-study.json` et `data/archive-intelligence.json` ont été générés et committés. `validate-archive-memory.mjs` a terminé avec succès dans le cycle observé.
- **Simulation :** `data/simulation-lab.json` confirme `archive_research_used: true`, mémoire fraîche `data/archive-intelligence.json`, 3 173 scores historiques confirmés ; 105 simulations produites sur 112 rencontres examinées ; 39 rencontres avec historique d'équipe réutilisé ; 15 avec confrontation directe vérifiée.
- **Correction des noms d'équipes :** la normalisation canonique des variantes de suffixes/prefixes de clubs a permis de faire passer l'utilisation observée des archives de 0 à 39 rencontres sur le rapport généré après correction.
- **Publication :** commit de données `ad4662103a7eacfc3c60f6a6cf12ef655c2b4fff` ; déploiement Pages associé terminé avec succès.
- **Limite du cycle :** un des runs de coordination a échoué à sa dernière étape de push après plusieurs courses concurrentes, alors que les données issues du cycle ont été committées par un cycle concurrent. Le workflow a été renforcé avec dix tentatives et une pause ; surveiller le prochain run pour confirmer la stabilité de la publication des données.
- **Prochaine action :** vérifier le run le plus récent après les commits du 25 décembre ; conserver les compteurs 3 173 / 39 comme référence seulement jusqu'au prochain cycle. Continuer ensuite à enrichir les sports autres que football et à intégrer les événements détaillés uniquement lorsqu'ils sont sourcés.


### Contrôle d'exécution — validation de l'index historique

- Le run GitHub Actions `51830573020` a bien exécuté l'archivage, l'agent de recherche et la construction de la banque centrale, tous réussis.
- La validation a ensuite arrêté le cycle avec : `retrieval index does not match the current archive index`. La cause est un index de récupération plus ancien que l'index d'archives, car l'étape d'audit de récupération n'était pas présente dans la version du workflow utilisée par ce run.
- Le workflow courant sur `main` contient maintenant l'étape explicite `archive-study-agent` entre la recherche historique et la validation, et conserve les fichiers d'audit. Une nouvelle exécution est en attente ; la simulation de ce cycle n'a donc pas été exécutée après l'échec.
- Ne pas considérer la nouvelle correspondance des noms comme validée en production tant que le prochain run n'a pas passé le validateur puis régénéré `data/simulation-lab.json`.


### Contrôle de workflow et correction de l'ordre d'audit — 25 décembre 2026

- Le déploiement Pages `51830653005` a terminé avec succès. L'étape « Assemble public site without internal archive and database stores » et l'envoi de l'artefact ont réussi.
- Une exécution de coordination ultérieure (`51830573020`) a échoué à `validate-archive-memory.mjs` avec : `retrieval index does not match the current archive index`. Cette exécution n'avait pas lancé l'étape d'audit `archive-study-agent.mjs` avant la validation ; l'index de récupération n'était donc pas régénéré pour le nouvel index d'archives.
- Le workflow courant `.github/workflows/agents.yml` inclut explicitement, dans l'ordre : `archive-research-agent.mjs` → `archive-study-agent.mjs` → `build-knowledge-base.mjs` → `validate-archive-memory.mjs` → `simulate-matches.mjs`.
- Une nouvelle exécution avec cette chaîne corrigée est en attente ; ne pas la déclarer verte avant sa conclusion.
- La dernière simulation publiée après raccordement reste mesurée à 39 rencontres sur 105 utilisant au moins un historique d'équipe archivé, avec 15 confrontations vérifiées disponibles en contexte.


### Audit de couverture multi-sports des archives

- Les archives annuelles actuellement indexées contiennent 3 917 fiches football et 6 fiches cricket ; aucune fiche basketball n'est actuellement présente dans les fichiers annuels examinés.
- Les 6 fiches cricket sont au statut `unknown` / `past_result_unconfirmed`. Deux contiennent des scores d'innings partiels ou en cours, mais aucune ne porte une confirmation de fin exploitable. Elles ne doivent donc pas être intégrées aux bilans historiques comme résultats définitifs.
- La mémoire historique vérifiée actuelle est donc essentiellement football. L'agent sait traiter les sports selon les champs disponibles, mais la couverture multi-sports dépend d'abord de l'archivage de rencontres terminées et confirmées pour basketball, cricket, tennis et les autres sports.
- **Prochaine extension après stabilisation du pipeline :** enrichir les sources historiques multi-sports et leurs statuts de fin ; ne jamais convertir un score partiel de cricket ou un statut inconnu en résultat final.


### Session complémentaire — fiches d'analyse et suivi Pilotage (25 décembre 2026)

- **Page Analyses :** la fiche au clic présente maintenant les marchés effectivement calculés (1X2, double chance, lignes de buts, BTTS, scores les plus probables), les buts attendus, l'échantillon récent, les résultats d'archives utilisés, les sources, les confrontations séparées, le modèle, l'indépendance et les limites.
- **Sources d'analyse :** les liens affichés incluent les URL utilisées par la simulation, pas seulement les URL attachées à la rencontre.
- **Pilotage :** `scripts/system-status.mjs` expose désormais les nombres de confrontations directes, compétitions indexées, entrées de récupération et buteurs étudiés dans les indicateurs internes d'archives.
- **État de données observé au dernier cycle publié :** 3 923 archives conservées ; 3 222 statuts terminés explicites ; 3 173 résultats avec score et preuve ; 701 statuts non confirmés exclus ; 49 scores non prouvés ; 408 profils d'équipes ; 2 240 paires H2H ; 3 028 archives avec événements de but ; 2 088 avec buteurs nommés. Source de ces résultats : OpenLigaDB uniquement, couverture football uniquement.
- **Réutilisation par le simulateur au dernier cycle :** 105 simulations sur 112 rencontres prioritaires ; 39 rencontres avec au moins un historique d'archive utilisé ; 15 confrontations directes vérifiées conservées comme contexte. Les archives H2H ne pilotent pas directement les probabilités.
- **Tests :** compilation syntaxique réussie de `analysis.html`, `system-status.mjs`, `archive-research-agent.mjs`, `archive-study-agent.mjs`, `validate-archive-memory.mjs`, `build-knowledge-base.mjs` et `simulate-matches.mjs`.
- **Publication :** le déploiement Pages incluant la fiche d'analyse complète a terminé avec succès. Le nouveau cycle de coordination après l'ajout des métriques Pilotage est encore en attente ; ne pas déclarer sa validation finale avant les logs.
- **Prochaine action exacte :** vérifier le prochain workflow complet, confirmer que `validate-archive-memory.mjs` réussit et que `data/system-status.json` expose les 2 240 confrontations ; poursuivre ensuite l'audit de couverture multi-sports et des sources événementielles.

### Extension de la mémoire interne aux références multi-sports

- Le second agent catalogue maintenant les références externes séparément de l'archive canonique : 20 372 résultats d'équipes nationales dans six sports (football, rugby, basket, volley, handball, cricket), 60 rencontres Cricsheet et 19 400 lignes NFLverse.
- Le rapport conserve les périmètres, sources, licences et horodatages. Ces références ne sont pas converties en résultats de clubs ni utilisées automatiquement pour modifier les prédictions.
- Validation du cycle d'étude : succès. Simulation du cycle 18:42:30Z : 105/112 candidates simulées, 43 rencontres avec au moins un historique d'équipe archivé, 15 H2H vérifiés.
- La mémoire canonique de clubs reste limitée au football/OpenLigaDB ; priorité suivante : valider l'identité et le périmètre avant d'exploiter les références multi-sports dans les spécialistes correspondants.


### Validation finale — mémoire historique réellement réutilisée

- **Workflow :** exécution complète terminée avec succès le 25 décembre 2026 vers 18:44 UTC. La validation d'archives, le simulateur, le coordinateur central, le rapport système et le commit des données ont tous réussi.
- **Agent d'archives :** 3 923 enregistrements étudiés ; 3 173 résultats acceptés ; 701 statuts incertains rejetés ; 49 résultats sans score final rejetés ; 408 profils d'équipes ; 2 240 confrontations ; 36 compétitions ; 500 buteurs indexés.
- **Banque :** `data/match-knowledge.json` importe 3 173 résultats archivés vérifiés et 408 profils.
- **Simulateur :** `archive_research_used: true`, rapport canonique `data/archive-research.json`, 105 simulations sur 112 rencontres et 7 sans historique suffisant. La nouvelle mesure confirme que 43 rencontres ont effectivement utilisé au moins un résultat archivé dans leur échantillon.
- **Coordinateur central :** étape terminée avec succès ; l'agent `archive-research-agent` a un ordre terminé et une sortie horodatée vérifiable.
- **Résultat :** la mémoire d'archives n'est plus seulement stockée : elle est étudiée, contrôlée, importée et effectivement utilisée par le simulateur quand l'échantillon le nécessite.
- **Limites :** les 3 173 résultats confirmés proviennent d'OpenLigaDB dans ce cycle ; la couverture historique vérifiée est encore principalement football. Tennis reste absent des collectes acceptées.
- **Prochaine action :** poursuivre l'enrichissement des rubriques publiques et des données multi-sports ; élargir les sources historiques indépendantes et les événements de match (tirs, corners, cartons, fautes) uniquement lorsqu'ils sont réellement disponibles.


### Complément — couverture des archives par sport (25 décembre 2026)

- **Audit brut des fichiers d'archives :** 3 917 rencontres football et 6 cricket, soit 3 923 dossiers au total. Aucun tennis ou basketball dans l'archive historique actuelle.
- **Cricket :** les six dossiers ont `archive_status=past_result_unconfirmed` et `status=unknown`. Même lorsque des chaînes de score sont présentes, elles ne sont pas admises dans les bilans tant que la fin et le résultat ne sont pas confirmés.
- **Agent de recherche :** `archive-research-agent.mjs` produit maintenant `sport_coverage` avec, pour chaque sport, le nombre d'archives, de rencontres explicitement terminées, de résultats vérifiés et de dossiers rejetés (statut non confirmé, source absente, score absent).
- **Agent d'audit :** `archive-study-agent.mjs` distingue désormais le volume brut et le nombre de résultats vérifiés par sport ; il ne calcule plus un taux de 100 % à partir d'un échantillon qui ne contenait que des résultats déjà vérifiés.
- **Pilotage :** `system-status.mjs` transmet la couverture par sport et `status.html` l'affiche dans le panneau interne de mémoire sportive.
- **Validation :** `validate-archive-memory.mjs` vérifie que les totaux par sport correspondent au total de l'index et au nombre global de résultats vérifiés.
- **Tests de syntaxe :** compilation réussie de l'agent d'archives, de l'agent d'audit, du validateur, du constructeur de base, du simulateur, du rapport système et de la page Pilotage.
- **État restant :** le workflow de coordination qui doit régénérer les rapports avec cette nouvelle ventilation est en attente ; confirmer sa réussite avant de considérer le nouveau rapport par sport comme publié.

### Session — 2026-12-25 18:45 UTC — Mémoire historique interne validée

- **Décision appliquée :** Banque de données et Archives restent des modules de mémoire internes, absents de la navigation utilisateur et de l'artefact GitHub Pages. Le déploiement public ne copie que les six pages et les quatre JSON nécessaires à leur affichage.
- **Agent historique exécuté :** `archive-research-agent`, suivi de l'étape d'audit et d'index interne. Le workflow `51831222973` s'est terminé avec succès.
- **Archives de clubs étudiées :** 3 923 fiches lues ; 3 222 explicitement terminées ; 3 173 résultats acceptés avec score et preuve source horodatée ; 701 statuts non confirmés et 49 scores absents exclus des bilans. 408 profils d'équipes et 2 240 paires de confrontations ; 3 140 résultats avec mi-temps ; 3 028 événements de buts ; 2 088 fiches avec buteurs nommés.
- **Références externes multi-sports séparées :** 20 372 résultats d'équipes nationales, 927 profils, couvrant football, rugby, basketball, volleyball, handball et cricket ; 60 résumés de matchs de cricket Cricsheet ; 19 400 lignes de statistiques NFL pour 2 024 joueurs. Les profils conservent sport, niveau, source, licence et date ; ils ne sont pas mélangés aux archives des clubs.
- **Simulateur :** mémoire d'archives fraîche utilisée ; 105 simulations sur 112 candidates, 7 sans historique suffisant ; 43 simulations ont intégré au moins un résultat d'archive ; 15 confrontations directes vérifiées disponibles ; aucune donnée bookmaker utilisée. Les prédictions ne sont pas encore évaluées : 0 résultat final rapproché dans le ledger à ce cycle.
- **Mode réel :** traitements déterministes et auditables, pas un LLM autonome. Les données manquantes restent absentes.
- **Confidentialité :** les archives et bases internes sont exclues de l'artefact Pages. Le dépôt GitHub restant public, les fichiers versionnés demeurent consultables directement sur GitHub ; cela n'est pas une confidentialité complète.
- **Prochaine action exacte :** brancher progressivement les références nationales, cricket et statistiques joueurs aux spécialistes de leur sport, sans jamais mélanger sélections nationales et clubs. Vérifier ensuite les sources d'événements (tirs, corners, cartons, fautes) avant de les intégrer au simulateur. Étendre la couverture sans prétendre qu'elle est déjà mondiale ou complète.


### Correctif interface — scores des rencontres en direct
- `live.html` affiche le score lorsque les deux valeurs numériques sont fournies ; sinon il affiche « VS ».
- Aucune estimation ou reconstitution de score n'est faite.
- Les six pages publiques ont repassé le contrôle syntaxique et le contrôle des six liens de navigation.
- Prochaine vérification : déploiement Pages après ce commit et test visuel Android.


### Correctif — fiches d'analyse complètes et multi-sports
- Correction d'un écrasement : lorsqu'une simulation existe, les marchés du simulateur restent prioritaires ; le pronostic de forme de l'équipe est joint comme complément au lieu de remplacer les marchés.
- Les fiches présentent maintenant les statistiques vérifiées d'équipes disponibles (forme, échantillon, buts/points, taux et domicile/extérieur).
- Le basket affiche les points, seuils de total et résultats récents ; les facteurs absents sont signalés sans estimation.
- Les statistiques de match non couvertes par le flux actuel sont explicitement listées comme indisponibles.
- Compilation syntaxique des scripts des six pages et contrôle des six liens de navigation : succès.
- Test visuel sur Android et vérification du déploiement Pages : encore à confirmer.


### Validation finale — mémoire interne multi-sports et Pilotage — 25 décembre 2026

- **Cycle agents vérifié :** workflow `51831598679` terminé avec succès. Les étapes archive, audit, base de connaissances, validation de la mémoire, simulation, état général et commit des rapports sont passées.
- **Mémoire club :** 3 923 fiches d'archives lues ; 3 222 explicitement terminées ; 3 173 scores finaux vérifiés ; 701 statuts non confirmés et 49 scores absents exclus. 408 profils de clubs, 2 240 confrontations directes, 3 028 rencontres avec événements de buts, 3 140 mi-temps et 2 779 buteurs indexés.
- **Mémoire externe :** 20 372 résultats nationaux validés, 927 profils séparés par sport et niveau sur six sports (football, rugby, basketball, volleyball, handball, cricket) ; 60 références de matchs cricket ; 19 400 lignes NFL pour 2 024 joueurs. Les profils nationaux restent séparés des clubs.
- **Simulateur football :** 112 rencontres considérées, 105 simulées, 7 sans historique suffisant ; 43 simulations ont utilisé au moins un résultat d'archive ; 15 confrontations directes vérifiées. Les marchés événementiels non sourcés restent indisponibles.
- **Coordination :** le coordinateur transmet désormais aux spécialistes les chemins `data/archive-research.json` et `data/archive-intelligence.json`, avec les règles de séparation club/sélection et sport/niveau.
- **Pilotage :** ajout d'un résumé des références externes multi-sports à côté de la couverture des archives canoniques.
- **Publication :** workflow Pages `51831639530` terminé avec succès ; étape de validation JavaScript réussie et artefact public assemblé sans les magasins internes d'archives et de banque de données.
- **Contrôles :** compilation syntaxique des scripts d'archive, de validation, de base de connaissances, de simulation et d'état général réussie ; validateur d'archive exécuté avec succès.
- **Limites à conserver :** l'archive canonique de clubs reste essentiellement football ; les six fiches cricket archivées du flux principal ne sont pas des résultats terminés confirmés. Les données externes sont principalement des sélections nationales, pas des historiques de clubs. Le simulateur courant reste football ; les références multi-sports sont préparées pour les spécialistes, pas encore converties en prédictions multi-sports.
- **Prochaine action exacte :** brancher chaque profil externe au spécialiste de son sport avec filtre strict de niveau, format et période ; construire ensuite des simulateurs dédiés aux sports pour lesquels les historiques et statistiques sont suffisants. Ne pas utiliser les résultats nationaux comme historique de clubs.
