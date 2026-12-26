# Présentation de la plateforme GED de la CCAIMAG et guide des rôles

Ce document sert à présenter la plateforme de **Gestion Électronique des Documents (GED)** de la **Chambre de Commerce, d'Agriculture, d'Industrie, des Mines et de l'Artisanat du Gabon (CCAIMAG)** et à expliquer simplement ce que voit et ce que fait chaque rôle, de l'administrateur technique jusqu'au compte désactivé.

---

## 1. À quoi sert la plateforme ?

La plateforme centralise, sécurise et trace le travail documentaire quotidien de la Chambre. Elle regroupe **6 grands usages** :

1. **Gestion documentaire** : enregistrer, classer, versionner, rechercher (y compris dans le texte des fichiers scannés) et consulter les documents.
2. **Courrier entrant et sortant** : enregistrer le courrier reçu (`CE`), préparer les réponses et courriers sortants (`CS`), et les faire circuler pour instruction, visa et signature.
3. **Circuits de validation et notifications** : chaque agent dispose d'une boîte de tâches (*Circuits de validation*) avec des échéances et une cloche de notifications en temps réel.
4. **Référentiel des entreprises ressortissantes (fichier consulaire)** : consulter, créer, mettre à jour, importer (Excel `.xlsx` ou CSV), exporter et suivre le statut des entreprises.
5. **Certificats d'origine** : déposer une demande, rattacher les pièces justificatives, instruire, viser, signer (attribution du numéro `CO`) et enregistrer la remise.
6. **Archives et conservation** : gérer les durées de conservation, verser les documents clos aux archives, poser un gel en cas de litige, valider une élimination à **deux personnes** (jamais d'élimination automatique) et exporter vers un Système d'Archivage Électronique (SAE).

---

## 2. Comment fonctionnent les droits d'accès ?

Avant de détailler chaque rôle, trois principes simples expliquent pourquoi deux personnes ne voient pas la même chose dans l'application :

1. **Le rôle (les permissions)** : définit les actions autorisées (lire, créer, valider, importer, administrer…).
2. **La portée** : définit *où* s'applique le droit — sur ses propres dossiers (`own`), sur son service (`department`), ou sur toute la Chambre (`all`). Un rôle peut aussi être limité à un seul service (comme un chef ou un agent de service).
3. **L'habilitation (niveau de confidentialité)** : définit le plafond secret qu'un agent peut lire. Même avec un rôle large, personne ne voit un document au-dessus de son niveau :
   - **Niveau 1 — Interne** : tout agent de la Chambre.
   - **Niveau 2 — Restreint** : agents habilités du service concerné.
   - **Niveau 3 — Confidentiel** : responsables habilités.
   - **Niveau 4 — Secret** : Direction générale uniquement.

> **À retenir :** Chaque agent ne voit dans le menu de gauche que les écrans correspondant à ses droits. Un menu absent n'est pas une panne.

---

## 3. Vue d'ensemble des rôles et comptes de démonstration

| Ordre | Rôle | Compte de démo | Service | Habilitation | Ce qu'il fait en bref |
| --- | --- | --- | --- | --- | --- |
| 1 | **Administrateur technique** | `admin@ccaimag.test` (Aimé Nzé) | MGSI | 1 — Interne | Gère les comptes, services, rôles, paramètres et le journal d'audit. **Ne lit pas le contenu des documents.** |
| 2 | **Direction générale** | `dg@ccaimag.test` (Brigitte Ondo) | DG | 4 — Secret | Pilote toute la Chambre : voit tout, instruit, affecte, vise, signe, gère les habilitations et co-valide les archives sensibles. |
| 3 | **Chef de service** | `chef.formalites@ccaimag.test` (Christian Mba) | FORM | 3 — Confidentiel | Supervise son service : répartit les tâches, modifie les fiches, vise/valide ou refuse, instruit les certificats, lit les archives du service. |
| 4 | **Agent de service** | `agent.formalites@ccaimag.test` (Éric Nguema) | FORM | 2 — Restreint | Traite les dossiers du quotidien dans son service : documents, courriers sortants, tâches assignées, demandes de certificats d'origine. |
| 5 | **Agent du courrier** | `courrier@ccaimag.test` (Diane Moussavou) | COUR | 2 — Restreint | Porte d'entrée du courrier : enregistre le courrier entrant (`CE`), scanne et lance le circuit. Ne voit que ses propres dossiers. |
| 6 | **Référent documentaire** | `referent@ccaimag.test` (Fanny Obame) | MGSI | 2 — Restreint | Organise la mémoire de la Chambre : plan de classement, règles de conservation, versement, gels, exports SAE. **Voit les fiches, pas les fichiers courants.** |
| 7 | **Responsable du fichier consulaire** | `resp.consulaire@ccaimag.test` (Irène Koumba) | RESS | 2 — Restreint | Pilote le référentiel des entreprises : création, mise à jour, suspension/radiation/réactivation, import Excel/CSV, export CSV et documents de son service. |
| 8 | **Agent du fichier consulaire** | `consulaire@ccaimag.test` (Hervé Mintsa) | RESS | 2 — Restreint | Met à jour le fichier des entreprises ressortissantes (création/modification des fiches) et dépose les documents de son service. |
| 9 | **Base de données et adhésions** | démonstration en ligne : `marie.ovangue@ccaimag.test` (Marie J. M’Peindagha Ovangue) | RESS | 2 : Restreint | Enregistre les formulaires d'adhésion, suit pièces, paiements et renouvellements, tient la base des entreprises, écrit aux entreprises (WhatsApp, e-mail). |
| 10 | **Compte désactivé (inactif)** | `inactif@ccaimag.test` (Gaston Ella) | FORM | 0 (effective) | Ancien agent : connexion refusée, aucune permission, aucune donnée accessible. |

*Note : dans l'environnement local de démonstration, le mot de passe commun des comptes de test est défini dans [seed.sql](file:///Users/user/Documents/dev/ccaimag-ged/supabase/seed.sql).*

---

## 4. Détail de chaque rôle

### 1. Administrateur technique (`admin_technique`)
*Compte de démonstration : **Aimé Nzé** (`admin@ccaimag.test`) · Service MGSI · Habilitation 1 (Interne)*

- **Rôle dans l'organisation** : c'est le garant technique de la plateforme. Il configure l'outil, gère les accès et surveille les journaux, **sans accéder aux contenus métier confidentiels** (séparation des pouvoirs).
- **Ce qu'il voit dans le menu** :
  - *Tableau de bord* (vue personnelle)
  - *Notifications*
  - *Administration* (Agents, Services, Rôles et droits, Circuits, Paramètres et jours fériés, Journal d'audit)
- **Ce qu'il peut faire** :
  - Inviter un nouvel agent, modifier son identité, ses services et ses rôles, activer ou désactiver un compte.
  - Créer/modifier des services, composer des rôles personnalisés et leurs permissions.
  - Adapter les libellés et délais des étapes des circuits de validation.
  - Configurer les paramètres généraux et les jours fériés.
  - Consulter le journal d'audit (plafonné à son habilitation).
- **Ce qu'il ne peut PAS faire (garde-fous)** :
  - Lire les documents, courriers, entreprises, certificats d'origine ou archives.
  - Fixer ou augmenter les habilitations de confidentialité (réservé à la Direction générale).
  - Modifier ses propres rôles, se désactiver, ou agir sur un compte qui possède des droits d'administration qu'il n'a pas.
  - Modifier les droits d'un rôle système ou d'un rôle qu'il détient lui-même.

---

### 2. Direction générale (`direction_generale`)
*Compte de démonstration : **Brigitte Ondo** (`dg@ccaimag.test`) · Service DG · Habilitation 4 (Secret)*

- **Rôle dans l'organisation** : pilotage global, arbitrage et signature finale sur l'ensemble de la Chambre.
- **Ce qu'elle voit dans le menu** :
  - *Tableau de bord* (vue globale de toute la Chambre + filtre par service)
  - *Circuits de validation* et *Notifications*
  - *Courriers entrants* et *Courriers sortants*
  - *Gestion documentaire*, *Entreprises ressortissantes*, *Certificats d'origine*, *Archives*
  - *Administration* (limité à la gestion des habilitations)
- **Ce qu'elle peut faire** :
  - Voir tous les indicateurs, graphiques et l'activité par service.
  - Consulter et enregistrer des documents sur tous les services, y compris jusqu'au niveau **Secret (4)**.
  - Consulter tout le courrier, préparer un courrier sortant, **annoter / donner des instructions**, **affecter un dossier** à un service, **viser, signer** ou **refuser** avec motif.
  - Consulter le référentiel des entreprises et **l'exporter en CSV** (export tracé).
  - Consulter les certificats d'origine et **signer/délivrer** ou rejeter au niveau direction.
  - Consulter les archives, **geler / dégeler** un document pour litige et **valider une élimination** (en co-validation avec une autre personne habilitée).
  - **Fixer l'habilitation** (niveau 1 à 4) des autres agents.
- **Ce qu'elle ne peut PAS faire** :
  - Créer/désactiver des comptes ou modifier la structure technique (rôles, services, paramètres) : c'est le rôle de l'Administrateur technique.
  - Modifier sa propre habilitation ou s'attribuer un rôle.
  - Éliminer un document toute seule (deux validations par deux personnes distinctes sont exigées).

---

### 3. Chef de service (`chef_service`)
*Compte de démonstration : **Christian Mba** (`chef.formalites@ccaimag.test`) · Service Formalités (FORM) · Habilitation 3 (Confidentiel)*

- **Rôle dans l'organisation** : responsable opérationnel d'un service (ex. Formalités). Il répartit le travail, contrôle la qualité et vise les dossiers avant envoi ou remontée vers la Direction générale.
- **Ce qu'il voit dans le menu** :
  - *Tableau de bord* (indicateurs de son service)
  - *Circuits de validation* et *Notifications*
  - *Courriers entrants* et *Courriers sortants* (de son service)
  - *Gestion documentaire*, *Entreprises ressortissantes*, *Certificats d'origine*, *Archives* (de son service)
- **Ce qu'il peut faire** :
  - Consulter, créer et **modifier les métadonnées** des documents de son service (jusqu'au niveau Confidentiel 3).
  - **Affecter / répartir** les tâches reçues vers les agents de son service (seulement ceux ayant une habilitation suffisante).
  - **Viser, valider ou refuser** (avec motif) les courriers sortants et certificats d'origine de son service.
  - Consulter le référentiel des entreprises (en lecture seule, commun à toute la Chambre).
  - Consulter et instruire les demandes de certificats d'origine de son service.
  - Consulter les archives de son service.
- **Ce qu'il ne peut PAS faire** :
  - Voir les documents, courriers, certificats ou archives d'un autre service.
  - Lire un document de niveau **Secret (4)**.
  - Modifier le fichier consulaire (entreprises) ou gérer l'administration/les règles de conservation.

---

### 4. Agent de service (`agent_service`)
*Compte de démonstration : **Éric Nguema** (`agent.formalites@ccaimag.test`) · Service Formalités (FORM) · Habilitation 2 (Restreint)*

- **Rôle dans l'organisation** : utilisateur quotidien au sein d'un service métier. Il traite concrètement les dossiers, courriers et demandes qui lui sont confiés.
- **Ce qu'il voit dans le menu** :
  - *Tableau de bord* (sa vue personnelle : ses tâches, documents, courriers et certificats de son service)
  - *Circuits de validation* et *Notifications*
  - *Courriers entrants* et *Courriers sortants*
  - *Gestion documentaire*, *Entreprises ressortissantes*, *Certificats d'origine*
- **Ce qu'il peut faire** :
  - Voir ses tâches dans *Circuits de validation* et traiter les dossiers qui lui sont affectés.
  - Consulter et enregistrer des documents pour son service (jusqu'au niveau Restreint 2).
  - Consulter les courriers entrants/sortants de son service et **préparer un courrier sortant** (ou une réponse à un courrier entrant).
  - Consulter le fichier des entreprises ressortissantes.
  - **Créer et instruire** les demandes de certificats d'origine de son service (saisie, pièces justificatives, enregistrement de la remise).
- **Ce qu'il ne peut PAS faire** :
  - Modifier les métadonnées d'un document déjà enregistré (sauf lorsqu'il est titulaire de l'étape de traitement en cours).
  - Répartir des tâches aux autres agents, viser ou signer des dossiers.
  - Lire les niveaux Confidentiel (3) ou Secret (4), ni accéder aux Archives ou à l'Administration.

---

### 5. Agent du courrier (`agent_courrier`)
*Compte de démonstration : **Diane Moussavou** (`courrier@ccaimag.test`) · Service Bureau du courrier (COUR) · Habilitation 2 (Restreint)*

- **Rôle dans l'organisation** : porte d'entrée officielle du courrier à la Chambre. Elle numérise, enregistre et lance le circuit des courriers entrants.
- **Ce qu'elle voit dans le menu** :
  - *Tableau de bord* (ses indicateurs)
  - *Circuits de validation* et *Notifications*
  - *Courriers entrants* et *Courriers sortants* (ses propres dossiers uniquement)
  - *Gestion documentaire* (ses propres dépôts uniquement)
  - *Entreprises ressortissantes* (lecture seule)
- **Ce qu'elle peut faire** :
  - **Enregistrer un courrier entrant** (attribution du numéro `CE`, dépôt du scan, lancement du circuit).
  - Créer et compléter les métadonnées de **ses propres** documents/dossiers.
  - Tenir les tâches qui lui sont propres (par exemple l'envoi final d'un courrier sortant au bureau du courrier).
  - Rechercher une entreprise dans le référentiel pour relier un courrier.
- **Ce qu'elle ne peut PAS faire** :
  - Voir les documents ou courriers des autres services auxquels elle n'est pas associée.
  - Affecter un dossier à la place de la Direction, viser, signer ou refuser un courrier.
  - Modifier les entreprises ou accéder aux certificats d'origine, archives ou à l'administration.

---

### 6. Référent documentaire (`referent_documentaire`)
*Compte de démonstration : **Fanny Obame** (`referent@ccaimag.test`) · Service MGSI · Habilitation 2 (Restreint)*

- **Rôle dans l'organisation** : archiviste / responsable de la gouvernance documentaire. Il structure le classement et gère la durée de vie des documents.
- **Ce qu'il voit dans le menu** :
  - *Tableau de bord* (sa vue personnelle)
  - *Notifications*
  - *Gestion documentaire* (**métadonnées uniquement**)
  - *Archives* (à verser, archivés, échéances, revues, gels, registre, règles de conservation)
  - *Administration* (limité au plan de classement / conservation selon ses droits)
- **Ce qu'il peut faire** :
  - Gérer le **plan de classement** et les types de documents.
  - Définir les **règles de conservation** (durée, point de départ, sort final : élimination, tri ou conservation définitive) et ouvrir les revues échues.
  - Consulter les **fiches** (métadonnées) de toute la Chambre, **sans ouvrir le contenu des fichiers courants**.
  - **Verser aux archives**, renseigner l'emplacement papier ou la référence SAE, et **exporter un paquet ZIP BagIt vérifié vers un SAE**.
  - **Geler / dégeler** un document pour litige (avec motif obligatoire).
  - Participer à la **double validation d'élimination** (avec une deuxième personne distincte, par exemple la Direction générale) et confirmer l'élimination des fichiers.
- **Ce qu'il ne peut PAS faire** :
  - Ouvrir ou rechercher dans le texte des fichiers qu'il n'a pas le droit de lire (sa permission `documents.read_metadata` ne donne accès qu'aux fiches).
  - Intervenir dans les circuits de courrier, les certificats d'origine ou le fichier consulaire.
  - Éliminer un document gelé ou sans une seconde validation humaine.

---

### 7. Responsable du fichier consulaire (`responsable_consulaire`)
*Compte de démonstration : **Irène Koumba** (`resp.consulaire@ccaimag.test`) · Service Ressortissants (RESS) · Habilitation 2 (Restreint)*

- **Rôle dans l'organisation** : pilote du référentiel des entreprises ressortissantes. Il garantit la fiabilité de la base consulaire, des imports en masse et des statuts juridiques.
- **Ce qu'il voit dans le menu** :
  - *Tableau de bord* (sa vue personnelle)
  - *Notifications*
  - *Gestion documentaire* (documents de son service RESS)
  - *Entreprises ressortissantes* (y compris l'import et l'export)
- **Ce qu'il peut faire** :
  - Consulter, créer et modifier les fiches entreprises (contacts, activités, adhésions, historique).
  - **Changer le statut** d'une entreprise : suspendre, radier ou réactiver (**motif obligatoire**, conservé dans l'historique).
  - **Importer** un fichier consulaire Excel (`.xlsx`) ou CSV : dépôt, simulation ligne par ligne, contrôle des doublons/erreurs, validation finale ou annulation d'un import.
  - **Exporter** le référentiel en CSV (action tracée).
  - Consulter, enregistrer et **modifier les métadonnées** des documents de son service RESS.
- **Ce qu'il ne peut PAS faire** :
  - Modifier le numéro consulaire permanent d'une entreprise ou supprimer son historique.
  - Gérer les courriers, certificats d'origine, archives ou l'administration de la plateforme.
  - Lire les documents confidentiels de niveau 3 ou 4.

---

### 8. Agent du fichier consulaire (`agent_consulaire`)
*Compte de démonstration : **Hervé Mintsa** (`consulaire@ccaimag.test`) · Service Ressortissants (RESS) · Habilitation 2 (Restreint)*

- **Rôle dans l'organisation** : saisie et tenue à jour quotidienne du fichier des entreprises ressortissantes.
- **Ce qu'il voit dans le menu** :
  - *Tableau de bord* (sa vue personnelle)
  - *Notifications*
  - *Gestion documentaire* (documents de son service RESS)
  - *Entreprises ressortissantes*
- **Ce qu'il peut faire** :
  - Consulter, **créer et mettre à jour** les fiches d'entreprises (coordonnées, contacts, activités, adhésions).
  - Consulter et enregistrer des documents pour son service RESS.
- **Ce qu'il ne peut PAS faire** :
  - Suspendre, radier ou réactiver une entreprise.
  - Lancer un import en masse Excel/CSV ou exporter tout le référentiel en CSV.
  - Modifier les métadonnées d'un document déjà enregistré.
  - Accéder aux courriers, certificats, archives ou à l'administration.

---

### 9. Utilisateur inactif / Compte désactivé (`is_active = false`)
*Compte de démonstration : **Gaston Ella** (`inactif@ccaimag.test`) · Ancien agent Formalités (FORM)*

- **À quoi sert ce statut** : lorsqu'un agent quitte la Chambre ou change de fonction, son compte n'est **pas supprimé** (pour préserver l'historique et la traçabilité de ses actions passées : qui a créé, visé ou signé tel document). Il est simplement **désactivé**.
- **Ce qui se passe concrètement** :
  - La connexion à l'application est **refusée** (avec redirection vers la page dédiée « Compte désactivé »).
  - Même si le compte conserve techniquement son ancien rôle (`agent_service`) et son niveau (`2`) en base, la plateforme ramène immédiatement **toutes ses permissions à zéro** et son **habilitation effective à 0**.
  - Il ne voit aucune donnée, ne reçoit plus aucune nouvelle tâche et ne peut plus effectuer aucune action, même via un appel direct à l'API.
- **Pour tester / démontrer** : se connecter avec `inactif@ccaimag.test` permet de prouver que la révocation d'accès est immédiate et totale sans casser l'historique métier.

---

## 5. Règles de sécurité transversales à expliquer en présentation

- **Double authentification (2FA / TOTP)** : disponible dans *Mon compte* pour chaque agent. Une fois activée, tant que le code à 6 chiffres n'est pas saisi, la base de données refuse tout accès (même si le mot de passe est compromis).
- **Traçabilité complète** : les connexions, modifications de fiches, consultations de fichiers, exports CSV/SAE, changements de statut et éliminations sont enregistrés dans le journal d'audit.
- **Aucune suppression silencieuse** : ni les entreprises, ni les courriers, ni les comptes, ni les archives ne disparaissent sans trace. Une élimination d'archives exige toujours deux validations distinctes et conserve la fiche au registre.
- **Principe du moindre privilège** : un administrateur gère la technique sans lire les secrets métier ; un référent documentaire gère la conservation sans lire les pièces confidentielles ; un compte désactivé perd tout accès instantanément.

---

## 6. Scénario rapide pour faire une démonstration en 5 minutes

1. **Agent du courrier (`courrier@ccaimag.test`)** : enregistre un courrier entrant (`CE`) avec un scan et lance le circuit.
2. **Direction générale (`dg@ccaimag.test`)** : consulte le tableau de bord global, annote le courrier et l'affecte au service *Formalités*.
3. **Chef de service (`chef.formalites@ccaimag.test`)** : répartit la tâche vers l'agent de service.
4. **Agent de service (`agent.formalites@ccaimag.test`)** : traite le dossier depuis *Mes tâches* et prépare la réponse ou une demande de certificat d'origine.
5. **Chef de service puis Direction générale** : visent, signent et délivrent le document final.
6. **Référent documentaire (`referent@ccaimag.test`)** : montre la carte *Conservation*, le versement aux archives ou un gel pour litige.
7. **Administrateur technique (`admin@ccaimag.test`)** : ouvre le *Journal d'audit* pour montrer que toute la chaîne est tracée.
8. **Compte désactivé (`inactif@ccaimag.test`)** : tente de se connecter pour montrer le blocage immédiat.
