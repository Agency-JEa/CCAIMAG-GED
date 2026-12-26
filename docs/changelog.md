# Journal des modifications

## 2026-12-27 : Maquette sans base de données

- `maquette/` : site statique avec les vrais écrans du poste « Base de données et adhésions ». Les données fictives restent dans le navigateur (IndexedDB), aucune connexion à une base ni à un serveur. Règles de la base reprises en JavaScript : numéros, doublons, cotisations, paiement, import et annulation, envoi groupé.
- WhatsApp et e-mail vers une entreprise : écran de simulation, rien ne part.
- `vercel.json` publie la maquette. La version Supabase reste décrite dans `docs/demonstration.md`.
- Correction : entre minuit et 1 h (heure de Libreville), la date du jour était refusée (« Date hors période plausible ») et les noms de fichiers exportés portaient la veille. Contrôles faits à l'heure de Libreville.
- Aperçu des fichiers dans un composant à part (`components/documents/FileFrame.jsx`).
- Tests : `tests/maquette.test.mjs`.

## 2026-12-26 : Démonstration en ligne

- Page de connexion : formulaire simple, sans liste de profils. Un seul compte ouvert, avec des identifiants fictifs ; les comptes en un clic et le code d'accès sont retirés.
- Remise à zéro de nuit (`/api/demo/reinitialiser`, `vercel.json`), protégée par `CRON_SECRET`.
- `npm run demo:en-ligne` : contrôle de la base visée, migrations, vérification des droits, données fictives.
- `supabase/en-ligne/droits-par-defaut.sql` : à passer avant les migrations sur tout projet en ligne neuf, sinon les nouvelles tables seraient ouvertes à l'API.
- Un compte retiré que le journal d'audit cite encore est désactivé, sans rôle.
- Guide : `docs/demonstration.md`.

## 2026-12-26 : Phase 10, adhésions, base des entreprises et messages

- Nouveau rôle « Base de données et adhésions » (`gestion_adhesions`) : accueil, menu et recherche propres à ce poste.
- Adhésions (`/adhesions`) : saisie du formulaire papier dans le même ordre, inscription ou réinscription, société ou coopérative, doublons signalés pendant la frappe, montant tiré du barème par la base, pièces reçues, paiement, impression du formulaire à signer. L'enregistrement crée ou met à jour la fiche de l'entreprise et sa cotisation.
- Suivi : entreprises à renouveler, fiches à compléter, barème modifiable (`memberships.fees`).
- Classeur Excel de la Chambre : import de toutes les feuilles (9 provinces, 5 sections, 29 catégories, 22 colonnes) et export au même format.
- Messages (`/messages`) : envoi groupé d'e-mails ciblé par section, catégorie, province et cotisation ; message individuel par WhatsApp ou e-mail, prérempli puis envoyé par l'agent depuis son application.
- Envoi groupé par Resend (`RESEND_API_KEY`, `MAIL_FROM`). Sans réglage : préparation seulement. En démonstration : envoi simulé, aucun e-mail.
- Scans : bouton « Joindre un scan » sur le formulaire signé et sur chaque pièce (PDF ou image, 20 Mo, plusieurs fichiers par pièce). La pièce se coche, le fichier entre dans la GED en « Restreint » et rejoint la fiche de l'entreprise à l'enregistrement.
- Correction : après un enregistrement, « Nouvelle adhésion » repart d'un formulaire vide.
- Relecture de sécurité indépendante (0 critique, 1 élevé, 4 moyens, 4 faibles), corrigée : liste des destinataires figée et vérifiée par la base, montant relu dans le barème à l'enregistrement, cotisation d'un dossier non modifiable depuis la fiche, base contenant un vrai compte jamais effacée par la démonstration, aucun e-mail réel en démonstration, pas de renvoi automatique après 20 h, désinscription par adresse.
- Seconde relecture (0 critique, 0 élevé, 2 moyens, 3 faibles), corrigée : un dossier ne change pas d'entreprise avec ses scans, comptes de démonstration protégés jusque dans le service d'authentification, désinscription revérifiée à l'envoi, heure de tentative ineffaçable, numéro WhatsApp comparé en entier.
- Secteur « Mines » fusionné dans « Industrie et Mines », comme dans le classeur.
- Démonstration : organigramme de la Chambre (9 services, 2 directions provinciales), noms de personnes fictifs, dossiers d'adhésion.

## 2026-12-19 : Phase 9, préparation de la mise en ligne

- `Dockerfile` de l'application (Next.js en mode autonome, Node 24, utilisateur non administrateur) et `docker/extraction/Dockerfile` du programme de lecture ; `docker-compose.yml` pour simuler la production en local (port 3011), conteneurs en lecture seule et sans privilèges.
- `/sante` : contrôle de santé public, sans donnée (application, authentification, API).
- En-têtes de sécurité sur toutes les réponses ; la route des fichiers garde sa politique propre (`sandbox` hors PDF).
- Contrôle de la configuration (`lib/env.js`) à la construction et au démarrage : clé secrète exposée, variable manquante, http hors poste local.
- `npm run sauvegarde` : rôles, schéma et données (`supabase db dump`), fichiers du stockage, inventaire et empreintes SHA-256, contrôle des empreintes des versions.
- `npm run restauration:test` : restauration sur un projet Supabase jetable (ports 564xx) puis contrôles ; premier test réussi (1 077 lignes, 13 fichiers, schéma identique, protections présentes).
- Constat : le dump de schéma omet les règles d'accès aux fichiers et les déclencheurs sur les comptes ; la restauration repart des migrations.
- Documentation : `docs/exploitation.md`, `docs/guide-utilisateur.md`.
- Relecture de sécurité indépendante (0 critique, 1 élevé, 3 moyens, 4 faibles), corrigée : test de restauration d'une sauvegarde de production réservé à un poste isolé, sauvegarde altérée jamais chargée, relais local coupé par défaut et interdit en https, fichiers de sauvegarde privés et mot de passe masqué, conteneurs sans privilèges, `object-src 'none'`, contrôle à la construction.

## 2026-12-19 : Phase 8, archives, conservation et texte des fichiers

- Règles de conservation (`/archives/regles`) par rubrique ou par type : durée, point de départ (enregistrement, date du document, clôture), sort final (élimination, tri, conservation définitive), fondement. Priorité au type, puis à la sous-rubrique, puis à la rubrique. 10 règles proposées, toutes marquées « Proposition non validée » en attendant la Chambre.
- Archives (`/archives`) : documents à verser (lieu du dossier papier), archivés, échéances, revues, gels, registre des éliminations ; carte Conservation sur chaque document (règle, échéance, gel, versement, revue, texte lu).
- Gel pour litige motivé ; un gel bloque toute élimination et annule les validations déjà données.
- Aucune élimination automatique : chaque jour la base ouvre seulement les revues échues et prévient les décideurs. Élimination après deux validations par deux personnes distinctes, puis geste séparé et confirmé. La fiche reste au registre, fichiers et texte effacés.
- Export vers un SAE : paquet ZIP BagIt (RFC 8493) avec inventaire, fiches, fichiers et empreintes SHA-256 revérifiées ; inscrit au registre.
- Texte des fichiers : programme `npm run extraction` (PDF avec texte, Word, Excel, PowerPoint, OpenDocument ; OCR des scans en français et en anglais par Tesseract 5.3, dans un conteneur Docker `ccaimag-ocr`). La recherche de la GED trouve les mots du texte, seulement pour qui peut lire le fichier.
- Relecture de sécurité indépendante (0 critique, 0 élevé, 3 moyens, 5 faibles), corrigée (migration `20261222000200_corrections_revue_conservation.sql`) :
  - l'élimination est réservée avant l'effacement des fichiers, un gel posé ensuite est refusé ;
  - qui lève le gel posé par une autre personne ne valide pas l'élimination ;
  - le texte d'un fichier éliminé ne peut plus être réécrit par la lecture en cours ;
  - notifications des revues comptées par destinataire (service et habilitation) ;
  - export SAE : il faut aussi pouvoir lire le fichier ; export en POST depuis l'application seulement ;
  - `confirm_destruction` fermé aux visiteurs ; plus de TRUNCATE sur le registre pour la clé de service.
- Tests pgTAP : 370 (47 nouveaux) ; tests unitaires : 17.

## 2026-12-19 : Phase 7, administration et tableau de bord

- Administration (`/administration`), une page par sujet, chacune visible selon ses droits :
  - agents : liste paginée, recherche, filtres (actifs, désactivés, service) ; invitation par e-mail avec service principal et premier rôle ; fiche (identité, services, rôles limités ou non à un service, habilitation, activation) ;
  - services : création, modification, responsable, rattachement, désactivation ;
  - rôles : matrice des droits par rôle et portée, création de rôles ; rôles système verrouillés ;
  - circuits : libellé et délai de chaque étape (ordre et titulaires restent fixés par la Chambre) ;
  - paramètres : nom et sigle de l'organisation, heure d'échéance, délai d'alerte, jours fériés par année ; séries de numéros et niveaux en lecture ;
  - journal d'audit : recherche, filtres (objet, agent, période), avant et après de chaque modification, plafonné par l'habilitation.
- Nouveau droit `admin.clearances` (habilitations), proposé pour la Direction générale ; l'administration technique ne fixe plus les habilitations.
- Anti-élévation en base : on n'attribue ni ne compose un rôle portant un droit d'administration qu'on n'a pas ; jamais sur soi (compte, services, habilitation) ; une habilitation ne se fixe pas au-dessus de la sienne.
- Tableau de bord par profil : période (7 jours à 12 mois) et, pour la Direction générale, filtre par service ; tâches à traiter et retards, documents, courriers reçus et envoyés, certificats (demandés, délivrés, remis, rejetés, délai moyen), graphiques par jour ou par mois, activité par service, types de documents les plus enregistrés. Tout est calculé avec les droits de l'agent (`dashboard_stats`).
- Mon compte affiche aussi les autres services et les rôles.
- Dépôts abandonnés : chaque heure, une version en attente depuis plus de 24 h est refusée et un brouillon vide est annulé (rien n'est supprimé).
- Relecture de sécurité (faite en interne, l'agent de relecture ayant été interrompu), corrigée (migration `20261221000200_corrections_revue_administration.sql`) :
  - l'administration technique ne désactive plus, ne renomme plus et ne retire plus les rôles d'un compte qui détient des droits d'administration qu'elle n'a pas (Direction générale) ;
  - la recherche d'agents neutralise parenthèses et guillemets.
- Test des certificats rendu indépendant de la date du jour.
- Tests pgTAP : 323 (36 nouveaux) ; tests unitaires : 13.

## 2026-12-18 : Phase 6, certificats d'origine

- Interface : apparence native des listes déroulantes, dates, champs de recherche, cases à cocher et boutons de fichier neutralisée dans toute l'application (Safari et WebKit compris), au style du site en clair et en sombre ; infobulle sur chaque bouton à icône seule et sur les options qui le demandent.
- Demande de certificat d'origine (`/certificats/nouvelle`, aussi depuis la fiche d'une entreprise) : demande signée, pièces jointes (nature devinée d'après le nom du fichier), entreprise demandeuse (exportateur prérempli), destinataire, pays, transport, facture, marchandises (1 à 50 lignes, code SH contrôlé), observations. Type, classement 310 et service instructeur déduits.
- Circuit proposé `certificat_origine` : instruction, visa du chef de service, signature de la Direction générale (numéro `CO-AAAA-NNNNNN` attribué par la base à la signature), remise au demandeur (date et personne, préremplie avec le représentant légal). Rejet motivé à chaque étape. Détail dans `docs/workflows.md`.
- Liste `/certificats` paginée : recherche sans accents (numéro, entreprise, numéro consulaire, destination), filtres (en cours, en retard, délivrés, rejetés), étape et titulaire.
- Fiche du certificat sur la page du document : entreprise telle qu'au dépôt, marchandises, signature, remise, pièces (ajout et retrait pendant l'instruction).
- Relecture de sécurité indépendante, corrigée (migration `20261220000200_corrections_revue_certificats.sql`) :
  - une pièce doit être enregistrée, de type pièce justificative, pas plus confidentielle que la demande, et se fige avec elle (plus de renommage, d'annulation ni de nouvelle version après l'instruction) ; ceux qui visent et signent la lisent ;
  - le droit « métadonnées seules » ne donne plus le contenu de la demande ni la copie de l'entreprise ;
  - une demande ne se greffe que sur un document de son type, jamais sur un courrier, et inversement ;
  - remise antérieure à la délivrance refusée ; marchandises limitées aux champs prévus ; nature de pièce active exigée ; copie de l'entreprise faite avec les droits de l'agent.
- Tests pgTAP : 287 (43 nouveaux) ; tests de validation des demandes (`npm test`).

## 2026-12-18 : Phase 5, courrier et circuits de validation

- Courrier entrant : enregistrement par le bureau du courrier (lettre numérisée, expéditeur, sa référence, date et mode de réception, priorité, réponse attendue, entreprise), numéro `CE-AAAA-NNNNNN` attribué par la base au contrôle du fichier, circuit démarré au même moment.
- Courrier sortant : préparation par le service, préremplie depuis le courrier reçu (« Préparer la réponse » : destinataire, objet, service, classement, niveau), numéro `CS-AAAA-NNNNNN`, lien de réponse, signature (signataire et heure) et envoi (date, mode) enregistrés par le circuit.
- Moteur de circuits générique piloté par des données et versionné ; une seule fonction fait avancer un dossier et revérifie tout (titulaire, droit, motif, habilitation, choix).
- Deux circuits proposés : courrier entrant (DG, chef de service, agent, visa) et courrier sortant (rédaction, visa, signature DG, envoi). Détail dans `docs/workflows.md`.
- Boîte de tâches (`/taches`), prise en charge d'une tâche de file, annotation, observation, retour pour correction avec motif.
- Échéances en jours ouvrés (week-ends et jours fériés exclus, 17 h, heure de Libreville), alertes « échéance proche » et « en retard » toutes les 15 minutes.
- Notifications avec cloche en temps réel ; listes du courrier entrant et sortant paginées, recherche et filtres (en cours, en retard, terminé, priorité).
- Accès par le circuit : l'agent à qui un dossier est confié le lit, toujours plafonné par son habilitation.
- Relecture de sécurité indépendante, corrigée (migration `20261219000200_corrections_revue_courrier.sql`) :
  - l'étape de traitement ou de rédaction ne permet plus de baisser le niveau de confidentialité ni de changer le service du dossier ; le service ne change que par le circuit ;
  - une fois le circuit démarré, l'auteur (bureau du courrier) ne retouche plus le courrier ; un fichier ne change qu'à l'étape de rédaction ou de traitement (pas entre le visa et la signature) ;
  - l'accès donné par un dossier déjà tenu cesse quand l'agent perd son rôle ;
  - une notification ne montre ni intitulé ni motif à qui n'est pas habilité ; un relèvement de niveau les efface des notifications déjà envoyées ;
  - calcul des jours ouvrés borné et réservé au moteur.
- Tests pgTAP : 244 (67 nouveaux).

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
- Relecture de sécurité indépendante, corrigée (migration `20261218000300_corrections_revue_ged.sql`) :
  - plus aucune lecture directe du stockage par les agents : un fichier n'est servi qu'après le contrôle de la base, qui journalise l'accès (avant, un lecteur pouvait télécharger sans trace ou se créer une adresse signée de longue durée) ;
  - deux contrôles simultanés du même fichier ne peuvent plus effacer une version déjà validée ;
  - une réservation faite avant l'enregistrement ne peut plus remplacer le fichier d'un document enregistré, le droit d'ajout est revérifié avec la session de l'agent ;
  - l'historique d'un document respecte le niveau de confidentialité de chaque ligne du journal ;
  - plafonds de 20 brouillons et 20 dépôts en attente par agent, dépôts d'un brouillon abandonné refusés et retirés ;
  - l'auteur d'un document perd l'accès s'il n'a plus aucun droit documentaire ;
  - fichier lu en flux par le serveur (taille contrôlée pendant la lecture, sans tout charger en mémoire), adresse et version vérifiées ensemble, en-têtes de protection supplémentaires.
- Tests pgTAP : 177 (57 nouveaux). Tests des formats : `npm test`.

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
