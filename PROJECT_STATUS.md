# État du projet CCAIMAG GED

Mis à jour le 26/12/2026. Tout tourne en local (Docker), rien n'est en ligne.

## Phases

| Phase | État |
|---|---|
| 0. Audit et conception | Terminée, validée |
| 1. Socle technique | Terminée, validée |
| 2. Modèle de données et sécurité | Terminée, validée |
| 3. Référentiel consulaire | Terminée, validée |
| 4. Gestion documentaire (socle GED) | Terminée, validée |
| 5. Courrier, circuits, notifications | Terminée, validée |
| 6. Certificats d'origine | Terminée, validée |
| 7. Administration et tableau de bord | Terminée, validée |
| 8. Archives, conservation, texte des fichiers | Terminée, validée |
| 9. Préparation de la mise en ligne | Terminée, validée |
| 10. Adhésions, base des entreprises, messages | Terminée, validée |

## Opérationnel

- Connexion, déconnexion, mot de passe oublié, lien d'invitation ou de réinitialisation, choix du mot de passe (règles : 10 caractères, minuscule, majuscule, chiffre).
- Refus des comptes désactivés, inscription publique fermée.
- Navigation filtrée par permissions, contrôle d'accès revérifié sur chaque page.
- Rôles et permissions en base avec RLS, 18 tests pgTAP, relecture de sécurité faite (4 points corrigés).
- Interface : style des références (barre latérale claire repliable, panneau blanc, fil d'Ariane), vérifiée à 1440 px et sur mobile.
- Tableau de bord par profil et par période, page Mon compte (services et rôles).

## Livré en phase 2

- Journal d'audit inaltérable, connexions et échecs journalisés.
- Niveaux de confidentialité (provisoires), habilitations, paramètres généraux.
- Droits par service et plafond de confidentialité (fonctions prêtes pour les données métier).
- Numérotation sans collision (séries provisoires).
- Double authentification, exigée par la base pour qui l'a activée.
- Relecture de sécurité faite, points élevés et moyens corrigés.
- Logo officiel et couleurs du logo intégrés.
- 66 tests pgTAP.

## Livré en phase 3

- Mode clair et mode sombre partout (Clair, Sombre, Auto).
- Référentiel consulaire : liste, recherche sans accents, filtres, fiche à onglets, création, modification, historique lisible.
- Statut motivé (suspension, radiation, réactivation) avec droit dédié.
- Contacts, activités, adhésions annuelles.
- Import Excel (.xlsx) ou CSV en étapes : dépôt archivé, correspondance automatique des colonnes, simulation, import sur confirmation, rapport, annulation par lot qui conserve les retouches.
- Export CSV tracé.
- 120 tests pgTAP, tests du moteur d'import (`npm test`), relecture de sécurité faite (1 point élevé, 3 moyens, 4 faibles : tous corrigés sauf l'export, documenté comme limite).

## Livré en phase 4

- Plan de classement (9 catégories, 29 sous-catégories) et types de documents (19) administrables sans code, par le référent documentaire.
- Dépôt d'un ou plusieurs fichiers, métadonnées obligatoires par type, alerte de doublon, contrôle du vrai format par le serveur.
- Numéro d'enregistrement `CCAIMAG-AAAA-NNNNNN` attribué par la base.
- Stockage privé, aperçu PDF et images, téléchargement, chaque accès vérifié et journalisé.
- Versions sans écrasement, documents liés, historique lisible.
- Recherche multicritère combinable, tri, pagination.
- Onglet Documents de la fiche entreprise relié.
- Relecture de sécurité faite : 3 points élevés, 4 moyens, 5 faibles ; tous corrigés sauf le déclassement sans droit dédié (décision de la Chambre) et le nettoyage automatique des dépôts jamais terminés (tâche planifiée, phase 7).
- 177 tests pgTAP, tests des formats (`npm test`), build de production propre.

## Livré en phase 5

- Courrier entrant (numéro CE) et sortant (numéro CS), réponse préremplie et liée au courrier reçu.
- Moteur de circuits générique, deux circuits proposés (entrant, sortant), boîte de tâches.
- Échéances en jours ouvrés, alertes automatiques, notifications en temps réel.
- Relecture de sécurité faite : 2 points élevés, 2 moyens, 3 faibles ; tous corrigés sauf 2 faibles documentés.
- 244 tests pgTAP, build de production propre, parcours complet vérifié à l'écran (1440 px, clair et sombre).

## Livré en phase 6

- Apparence native des contrôles de formulaire neutralisée partout (Safari compris), infobulles sur les boutons à icône.
- Demandes de certificat d'origine : saisie, pièces, entreprise copiée au dépôt, marchandises contrôlées.
- Circuit proposé (instruction, visa, signature DG avec numéro CO, remise), liste paginée et filtrée.
- Relecture de sécurité faite : 0 point élevé, 3 moyens, 4 faibles ; tous corrigés.
- 287 tests pgTAP, 9 tests unitaires, build de production propre, parcours complet vérifié à l'écran (clair et sombre).

## Livré en phase 9

- Images Docker : application (Next.js autonome, Node 24, non administrateur, lecture seule, sans privilèges) et programme de lecture (Poppler, Tesseract français et anglais) ; `docker-compose.yml` simule la production en local (port 3011).
- Contrôle de santé public `/sante` ; en-têtes de sécurité sur toutes les réponses.
- Configuration contrôlée : une clé secrète dans une variable `NEXT_PUBLIC_` arrête la construction ; au démarrage, toute configuration dangereuse ou incomplète bloque le serveur.
- Sauvegarde complète vérifiée (`npm run sauvegarde`) : base (outil officiel), fichiers, empreintes ; test de restauration automatique sur un projet jetable (`npm run restauration:test`), réussi.
- Le dump de schéma de Supabase omet les règles d'accès aux fichiers et les déclencheurs sur les comptes : la restauration repart donc des migrations, contrôlée contre le schéma sauvegardé.
- Documentation : `docs/exploitation.md` (environnements, mise en ligne, sauvegardes 3-2-1, restauration, incidents), `docs/guide-utilisateur.md`.
- Relecture de sécurité faite : 1 point élevé, 3 moyens, 4 faibles ; corrigés ou reportés dans le guide d'exploitation.

## Livré en phase 8

- Règles de conservation par rubrique ou type (proposées, non validées), échéances, versement aux archives, gel pour litige.
- Revues à l'échéance, jamais d'élimination automatique ; double validation par deux personnes, élimination confirmée, registre.
- Export SAE au format BagIt ; lecture du texte des fichiers (`npm run extraction`) et recherche dans ce texte.
- Relecture de sécurité faite : 3 points moyens, 5 faibles ; tous corrigés.
- 370 tests pgTAP, 17 tests unitaires, build de production propre, parcours complet vérifié à l'écran en clair et en sombre.

## Livré en phase 7

- Administration : agents (invitation, services, rôles, habilitation, activation), services, rôles et matrice des droits, circuits (libellés, délais), paramètres et jours fériés, journal d'audit consultable.
- Anti-élévation en base ; nouveau droit `admin.clearances` proposé pour la Direction générale.
- Tableau de bord par profil : période, filtre par service (DG), tâches, documents, courrier, certificats, graphiques, activité par service.
- Dépôts abandonnés refermés chaque heure, sans suppression.
- Relecture de sécurité faite : 1 point moyen, 1 faible ; corrigés.
- 323 tests pgTAP, 13 tests unitaires, build de production propre, écrans vérifiés à 1440 px en clair et en sombre.

## Maquette sans base : prête à publier

- `maquette/`, `npm run maquette:build`, publiée par `vercel.json`. Données dans le navigateur, guide dans `docs/demonstration.md`. Parcours vérifié à l'écran le 2026-12-27 (1440 px, mobile, clair et sombre). Jeu de départ réduit à 6 entreprises, 3 dossiers et 5 documents (`scripts/maquette-reduire.mjs`) pour que les ajouts des essais se voient.

## Démonstration en ligne avec Supabase : en réserve

- Guide pas à pas : `docs/demonstration.md`. Un seul compte ouvert, remise à zéro de nuit, préparation de la base par `npm run demo:en-ligne`.
- Répétée en local sur une base jetable réglée comme un projet en ligne. Pas encore essayée sur Supabase et Vercel.

## En attente de décisions de la Chambre

- **Scans d'adhésion** : classés en « Restreint » (pièces d'identité), durée de conservation à fixer.
- **Adhésions** : intitulé exact et rattachement du poste, critère d'une entreprise « nationale », tarif SARLU inférieur à l'entreprise individuelle, tranche de chiffre d'affaires manquante entre 1 et 1,5 milliard, effectifs étrangers absents du classeur.
- **E-mails groupés** : domaine d'envoi officiel de la Chambre et compte Resend.
- **WhatsApp** : numéro officiel, puis API payante de Meta seulement si des envois automatiques ou groupés sont voulus.
- Niveaux de confidentialité définitifs (question 6), format des numéros (question 2), rôles soumis à la double authentification obligatoire (question 9).
- Format du numéro consulaire pour les nouvelles entreprises (question 3) : `CONS-AAAA-NNNNNN` provisoire.
- GED : plan de classement, 19 types, leurs champs obligatoires et niveaux par défaut, attribution des droits documentaires aux rôles (proposition).
- Circuits du courrier (étapes, rôles, délais), qui peut annoter, viser et signer ; ordre et titulaires des étapes restent fixés avec la Chambre (seuls libellés et délais se règlent à l'écran). Jours fériés mobiles à saisir chaque année dans Paramètres.
- Qui fixe les habilitations : `admin.clearances` donné à la Direction générale est une proposition.
- **Certificat d'origine (question 5)** : qui instruit, vise et signe, pièces exigées, champs et modèle officiel du certificat. Le circuit, les natures de pièces (aucune exigée) et les champs sont une proposition.
- **Conservation** : durées et sorts finals par rubrique et par type (10 propositions), qui gèle, qui valide et qui élimine (proposé : référent documentaire et Direction générale, un gel levé par une autre personne écarte celle-ci de la validation), choix du SAE.
- Listes des statuts, formes juridiques, secteurs et activités ; montants d'adhésion (aucun barème dans l'application) ; champs autorisés à l'export ; rôles « agent » et « responsable du fichier consulaire ».

## Points reportés

- Double authentification obligatoire par rôle dès que la Chambre aura décidé (paramètre prêt).
- Modèles de courrier et génération du PDF : en attente du papier à en-tête officiel. PDF du certificat d'origine : en attente du modèle officiel.
- Délégation et intérim (question 10) ; courrier reçu par messagerie électronique.
- À la mise en ligne : images de base figées par empreinte, sorties réseau du programme de lecture limitées à Supabase, débit de `/sante` limité au proxy, politique de scripts par nonce.

## Prochaine phase

Mise en ligne de la recette, dès les décisions de la Chambre : région ou serveur d'hébergement des données, hébergeur de l'application, domaine, serveur d'envoi des e-mails, stratégie de sauvegarde (voir `docs/exploitation.md`).

## Problèmes connus

- Aucun bloquant.
- Import : l'ancien format Excel (.xls) n'est pas lu ; l'agent l'enregistre en .xlsx ou en CSV depuis Excel (message affiché au dépôt).
- Le lien d'un e-mail déjà utilisé, ouvert par un agent déjà connecté, le ramène simplement au tableau de bord.
- Un refus d'administration (compte plus puissant que soi) s'affiche en message d'erreur au clic, les boutons restent visibles.

## Décisions techniques

- CLI Supabase 3.6 installée dans le projet (`npx supabase`), la CLI globale v2 reste intacte pour les autres projets.
- Ports dédiés : app 3010, Supabase 563xx.
- Next 16 avec Cache Components : chaque page met son contenu dépendant de la session dans un `<Suspense>`.
- Liens d'e-mail en `token_hash` vers `/auth/confirm` (fonctionne en rendu serveur).
- Lecture Excel côté serveur avec `read-excel-file` 9.3.28 (MIT), version figée ; première feuille, nombres gardés tels qu'écrits (NIF, téléphones).
- Services et numérotation provisoires en attendant les réponses de la Chambre (questions de la phase 0, section 12).
