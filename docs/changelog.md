# Journal des modifications

## 2026-12-18 : Phase 4, gestion documentaire

- Plan de classement administrable sans code : 9 catégories, 29 sous-catégories (proposition), service proposé par défaut, ordre, désactivation sans toucher aux documents déjà classés. Codes figés après création.
- Types de documents (19, provisoires) : catégorie réservée ou non, confidentialité proposée, métadonnées obligatoires, formats acceptés, taille maximale.
- Dépôt d'un ou plusieurs fichiers par glisser-déposer : un document par fichier, métadonnées communes saisies une fois, intitulé proposé d'après le nom du fichier. La catégorie propose le service et filtre les types ; le type propose le niveau de confidentialité et signale ses champs obligatoires. Préremplissage depuis la fiche entreprise.
- Doublons : empreinte SHA-256 calculée dans le navigateur avant l'envoi, fichier identique déjà enregistré signalé avec son numéro.
- Contrôle du fichier par le serveur : vrai format lu dans les premiers octets (un exécutable renommé en .pdf est refusé), taille, empreinte. Fichier refusé retiré du stockage, motif gardé dans l'historique.
- Numéro d'enregistrement unique `CCAIMAG-AAAA-NNNNNN` attribué par la base, seulement après le contrôle du premier fichier (pas de numéro gaspillé par un dépôt abandonné).
- Stockage privé : chemins neutres (année, code de classement, identifiant, suffixe aléatoire), aucun accès par le seul chemin, envoi du navigateur limité au chemin réservé par le serveur.
- Consultation : aperçu PDF et images dans la fiche (sur téléphone, bouton « Ouvrir le PDF »), téléchargement de chaque version. Chaque accès est vérifié par la base, journalisé (aperçu regroupé par 10 minutes), puis servi par l'application avec une adresse signée de 60 secondes jamais montrée au navigateur.
- Versions : numéro, date, auteur, commentaire, fichier ; une version ne remplace jamais la précédente.
- Documents liés : répond à, pièce jointe de, remplace, lié à.
- Historique lisible de chaque document : dépôt, enregistrement, modifications champ par champ, versions, fichiers refusés, liens, consultations et téléchargements.
- Recherche multicritère : numéro, intitulé, objet, émetteur, destinataire, entreprise et numéro consulaire (sans accents ni majuscules), type, catégorie (avec ses sous-catégories), service, statut, confidentialité, mot-clé, période ; six tris ; pagination ; critères gardés dans l'adresse.
- Onglet Documents de la fiche entreprise relié : documents rattachés visibles selon les droits, ajout direct préclassé en 200 Ressortissants.
- Points de la relecture de la phase 2 traités : le journal d'audit porte le niveau de confidentialité de ce qu'il décrit et chacun n'y lit que ce que son habilitation permet ; l'auteur d'un document est fixé par la base.
- Correction de `private.can_on` (phase 2) : un droit limité à un service ne s'étend plus aux propres documents de l'agent dans un autre service (migration `20261218000200_portee_own.sql`).
- Tests pgTAP : 164 (44 nouveaux). Tests des formats : `npm test`.

## 2026-12-17 : Phase 3, référentiel consulaire

- Mode clair et mode sombre sur toute l'interface : bascule soleil / lune dans la barre supérieure, choix Clair, Sombre ou Auto (réglage du système) dans le menu du compte, mémorisé sur l'appareil, appliqué avant l'affichage (pas de flash). Logo posé sur une pastille claire en mode sombre pour garder ses couleurs officielles.
- Liste des entreprises : recherche sans accents ni majuscules (nom, numéro, NIF, représentant, ville), filtres statut, secteur, activité, province appliqués à la saisie et gardés dans l'adresse, pagination, cartes sur téléphone.
- Fiche à onglets : identité, contacts, activités, adhésions, documents (phase 4), historique lisible (qui, quand, quelle valeur avant et après) et décisions de statut.
- Création et modification : seule la raison sociale est obligatoire, numéro consulaire attribué automatiquement s'il est laissé vide, puis permanent. Alerte pendant la saisie quand une fiche au nom proche existe déjà.
- Suspension, radiation, réactivation : motif et date de décision obligatoires, conservés dans l'historique, droit dédié `companies.status`.
- Contacts (un principal), activités (la première devient principale), adhésions annuelles (montant non fixé par l'application).
- Import du fichier consulaire en Excel (.xlsx, lu directement, première feuille) ou en CSV : dépôt par glisser-déposer, fichier d'origine archivé en lecture seule, correspondance des colonnes proposée d'après les en-têtes, simulation ligne par ligne sans rien écrire (à créer, à mettre à jour, inchangée, doublon, erreur, remarques), mise à jour des fiches existantes seulement sur demande, rapport téléchargeable, annulation du lot entier qui ne touche pas aux fiches retouchées depuis.
- Export CSV du référentiel avec les filtres de la liste, tracé dans le journal (droit `companies.export`).
- Rôles proposés : agent du fichier consulaire, responsable du fichier consulaire.
- Relecture de sécurité indépendante, corrigée (migration `20261217000400_corrections_revue.sql`) :
  - l'annulation d'un import conserve une fiche à laquelle un agent a ajouté contacts, activités, adhésions ou décisions (elles auraient été supprimées en cascade) ;
  - l'application d'un import exige aussi le droit de mise à jour, le droit de statut pour un statut autre qu'actif, et une mise à jour doit viser la fiche qui porte le numéro ou le NIF de la ligne ;
  - l'état « simulé » ne s'obtient que par la simulation, les lignes ne sont plus modifiables directement, les statistiques sont recalculées par la base ;
  - une valeur retouchée entre la simulation et l'import n'est plus écrasée ;
  - dépôt du fichier rattaché à son lot, chemin du fichier figé, plafonds de 20 000 lignes et 64 Ko par ligne.
- Tests pgTAP : 120 (54 nouveaux). Tests du moteur d'import : `npm test`.

## 2026-12-16 : Phase 2, modèle de données et sécurité

- Niveaux de confidentialité (4, provisoires) et habilitation des agents liée à ce référentiel.
- Paramètres généraux (`app_settings`).
- Journal d'audit inaltérable : toutes les modifications des tables d'organisation, connexions, échecs de connexion, déconnexions, changements de mot de passe, double authentification.
- Droits appliqués par service (`own`, `department`, `all`) et plafond de confidentialité, prêts pour les données métier des phases suivantes.
- Numérotation administrative sans collision (séries CE, CS, CO, DOC provisoires, remise à zéro annuelle).
- Double authentification : activation et retrait depuis Mon compte, code demandé à la connexion, exigée par la base elle-même.
- Relecture de sécurité de la phase, corrigée : rangs de confidentialité figés (un administrateur pouvait relever sa propre habilitation en renumérotant un niveau), numérotation protégée contre les doublons (capacité contrôlée, longueur et remise à zéro figées, pas de numéro antidaté), journal non falsifiable même avec la clé secrète (fonction `log_app_event` à liste fermée), IP prise auprès du proxy, vérification du code journalisée.
- Identité visuelle officielle : logo de la Chambre (connexion, menu, icône d'onglet) et couleurs du logo. Vert du logo pour les accents, version foncée pour les boutons et liens (contraste 5,1:1), gris tirant sur le vert-gris du logo pour les textes secondaires.
- Tests pgTAP : 66.

## 2026-12-15 : Phase 1, refonte visuelle et corrections de sécurité

- Interface refaite d'après les deux références fournies : fond gris doux, barre latérale claire groupée par sections (Espace de travail, Courrier, Fonds documentaire, Pilotage) et repliable, contenu dans un grand panneau blanc arrondi, fil d'Ariane en tête, recherche dans la barre supérieure, tableaux à en-tête gris clair, cartes à bord fin, états vides illustrés d'une icône.
- Nouveaux composants : `Table`, `SegmentedControl` (bascule liste / grille, prête pour la phase 4).
- Relecture de sécurité indépendante, 4 points corrigés :
  - un rôle limité à un service ne donne plus de droit global (`has_permission` ne compte que les attributions globales) et un rôle d'administration ne peut plus être limité à un service ;
  - redirection après connexion durcie (caractères de contrôle et antislash refusés) ;
  - TRUNCATE, REFERENCES, TRIGGER, MAINTAIN retirés aux rôles `anon` et `authenticated` ;
  - changement de mot de passe : session récente exigée (`secure_password_change`).
- Tests pgTAP : 18 (4 nouveaux).

## 2026-12-15 : Phase 1, socle technique

- Projet Next.js 16 en JavaScript, Tailwind 4, ESLint.
- Supabase local (CLI 3.6 dans le projet), ports dédiés 563xx, inscription publique fermée, mots de passe de 10 caractères avec minuscule, majuscule et chiffre, MFA TOTP activable, modèles d'e-mails en français.
- Migration organisation et rôles : services, profils, rôles, permissions, attributions, RLS sur toutes les tables, 6 profils du mémoire et matrice initiale.
- Jeu de démonstration local : 10 services provisoires, 7 comptes (un par profil et un désactivé).
- Connexion, déconnexion, mot de passe oublié, lien d'invitation ou de réinitialisation, choix du mot de passe, refus des comptes désactivés.
- Cadre de l'application : barre latérale filtrée par permissions (tiroir sur mobile), barre supérieure, menu utilisateur, pages réservées pour les modules à venir, états de chargement, d'erreur et d'accès refusé.
- Tests pgTAP (14) sur la RLS et l'anti-élévation de privilèges.

## 2026-12-15 : Phase 0

- Analyse et proposition d'architecture (`docs/00-analyse-et-architecture.md`).
