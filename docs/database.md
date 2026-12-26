# Base de données

Migrations versionnées dans `supabase/migrations/`. Aucune modification manuelle du schéma.

## État après la phase 1

Migration `20261215000100_organisation_et_roles.sql` :

| Table | Rôle | RLS |
|---|---|---|
| `profiles` | Un agent par compte Auth (créé par déclencheur), habilitation `clearance_rank`, `is_active` | Lecture : agents actifs. Écriture : seulement nom, téléphone, fonction de son propre profil (droits par colonne) |
| `departments` | Services, code unique, responsable, service parent | Lecture : agents actifs. Écriture : `admin.departments` |
| `department_members` | Rattachement agent / service, un seul principal | Lecture : agents actifs. Écriture : `admin.users` |
| `roles` | 6 profils du mémoire (`is_system`) | Lecture : agents actifs. Écriture : `admin.roles`, jamais un rôle système |
| `permissions` | Catalogue des permissions (`module.action`) livré par migration | Lecture seule |
| `role_permissions` | Rôle, permission, portée (`own`, `department`, `all`) | Écriture : `admin.roles`, ni rôle système ni rôle détenu par soi |
| `user_roles` | Attribution, éventuellement limitée à un service, avec expiration | Lecture : ses rôles, ou `admin.users`. Écriture : `admin.users`, jamais sur soi-même |

Schéma `private` (non exposé par l'API) : `set_updated_at`, `handle_new_auth_user`, `sync_last_sign_in`, `is_active_user`, `has_permission`, `holds_role`.

Fonction exposée : `public.my_permissions()` (SECURITY INVOKER, soumise à la RLS).

## Ajouts de la phase 2

Migration `20261216000100_securite_audit_numerotation.sql` :

| Table | Rôle | RLS |
|---|---|---|
| `confidentiality_levels` | Niveaux 1 Interne, 2 Restreint, 3 Confidentiel, 4 Secret (**provisoires**). `profiles.clearance_rank` y fait référence | Lecture : agents actifs. Écriture : `admin.settings` |
| `app_settings` | Paramètres généraux (clé, valeur JSON, `is_provisional`) | Lecture : agents actifs. Écriture : `admin.settings` |
| `audit_logs` | Journal inaltérable : acteur, action, ressource, avant / après, IP et navigateur | Lecture : `audit.read`. Aucune écriture directe ; UPDATE, DELETE et TRUNCATE refusés même au propriétaire |
| `numbering_series` | Séries CE, CS, CO, DOC (**provisoires**), préfixe, longueur, remise à zéro annuelle | Lecture : agents actifs. Modification : `admin.settings` |
| `private.numbering_counters` | Compteur par série et par année | Aucun accès direct |

Fonctions internes ajoutées : `write_audit`, `audit_row` (déclencheur générique sur toutes les tables d'organisation), `request_context`, `has_permission_in`, `can_on`, `my_clearance`, `cleared_for`, `mfa_satisfied`, `next_reference`.

Écritures du serveur Next.js : uniquement via `public.log_app_event` (clé secrète), liste fermée d'actions, date imposée, marque `source: app`. Aucun INSERT direct, même pour la clé secrète.

Événements journalisés : toute modification des tables d'organisation et de sécurité ; connexions, changements de mot de passe, activation et retrait de la double authentification (déclencheurs sur `auth.users` et `auth.mfa_factors`) ; échecs de connexion, codes refusés, déconnexions, demandes de réinitialisation (serveur Next.js, clé secrète). Ni mot de passe ni secret n'est jamais enregistré ; l'adresse tentée lors d'un échec l'est, pour détecter les attaques.

Numérotation : `private.next_reference('CE')` renvoie `CE-2027-000154` (date du jour uniquement ; `next_reference_at` est réservée aux tests). Préfixe, longueur et remise à zéro ne sont plus modifiables une fois la série créée ; un dépassement de capacité est refusé plutôt que de produire un doublon. Le compteur est verrouillé pendant la transaction (deux agents ne peuvent pas obtenir le même numéro) et revient en arrière si la transaction échoue (pas de trou). Année calculée à l'heure de Libreville.

`auto_expose_new_tables = false` : une nouvelle table n'est accessible par l'API qu'après un `GRANT` explicite.

## Ajouts de la phase 3

Migrations `20261217000100_referentiel_consulaire.sql`, `20261217000200_simulation_import.sql`, `20261217000300_journal_exports.sql`, `20261217000400_corrections_revue.sql`.

| Table | Rôle | RLS |
|---|---|---|
| `ref_provinces`, `ref_legal_forms`, `ref_sectors`, `ref_activities` | Référentiels (9 provinces du Gabon ; formes juridiques, secteurs et activités **provisoires**) | Lecture : agents actifs. Écriture : `admin.settings` |
| `companies` | Fiche entreprise. `consular_number` unique, permanent, attribué par la série `CONS` (**format provisoire**, question 3) s'il est vide. NIF unique sans tenir compte de la casse. Colonne de recherche `search_text` sans accents, index trigramme | Lecture : `companies.read`. Création : `companies.write`. Modification : `companies.write` (champs) ou `companies.status` (statut). Aucune suppression, sauf annulation d'import |
| `company_status_history` | Décisions de statut : ancien, nouveau, motif, date de décision, auteur. Rempli par déclencheur uniquement | Lecture : `companies.read`. Aucune écriture directe |
| `company_contacts` | Contacts, un seul principal | `companies.read` / `companies.write` |
| `company_activities` | Activités, une seule principale | Idem |
| `company_memberships` | Adhésion par année : à régler, réglée (date obligatoire), exonérée. Montant libre, aucun barème inventé | Idem, sans suppression |
| `company_import_batches` | Lots d'import : fichier, en-têtes, correspondance, statut (déposé, simulé, importé, annulé, abandonné), statistiques | `companies.import` ; un lot importé ou annulé est figé |
| `company_import_rows` | Une ligne par ligne du fichier : valeurs brutes, valeurs lues, verdict, remarques, modifications prévues, état avant import, empreinte après import | `companies.import` ; modifiable seulement avant l'import |

Bucket privé `imports-consulaires` (20 Mo, CSV et Excel) : dépôt et lecture avec `companies.import`, ni modification ni suppression.

Fonctions :

- `public.change_company_status(id, statut, motif, date)` (SECURITY INVOKER) : seul chemin pour un changement de statut motivé.
- `public.company_history(id)` (SECURITY DEFINER) : historique d'une fiche et de ses sous-tables, avec le nom des auteurs.
- `public.save_import_simulation(lot, lignes)` (SECURITY DEFINER depuis la relecture) : seul chemin vers l'état « simulé », enregistre une simulation complète ou rien, recalcule les statistiques.
- `public.apply_company_import(lot, mises_a_jour)` et `public.rollback_company_import(lot)` (SECURITY DEFINER) : application et annulation d'un lot.
- `private.normalize_search`, `private.holds_permission`, `private.company_hash`, `private.import_columns`.

Règles de l'import : une cellule vide n'efface jamais une valeur ; le numéro consulaire et le statut d'une fiche existante ne sont jamais modifiés ; une valeur non reconnue est laissée vide et signalée ; à l'annulation, une fiche retouchée depuis l'import (empreinte différente) ou enrichie (contacts, activités, adhésions, décisions) est conservée et signalée ; à l'application, une valeur modifiée depuis la simulation n'est pas remplacée.

Journal : toutes les tables du référentiel ont le déclencheur `audit_row` ; l'export ajoute l'action `companies.exported` (nombre de fiches et filtres).

## Ajouts de la phase 4

Migrations `20261218000100_ged.sql`, `20261218000200_portee_own.sql`, `20261218000300_corrections_revue_ged.sql`.

| Table | Rôle | RLS |
|---|---|---|
| `document_categories` | Plan de classement sur deux niveaux. Code unique et figé, service proposé, ordre, actif | Lecture : agents actifs. Écriture : `classification.manage`. Aucune suppression |
| `document_types` | Types : catégorie réservée, confidentialité proposée, métadonnées obligatoires, formats, taille maximale (1 à 50 Mo), provisoire | Idem |
| `documents` | Fiche documentaire : numéro d'enregistrement (unique, attribué par la base), intitulé, objet, description, type, catégorie, date, émetteur, destinataire, service responsable, entreprise, confidentialité, statut, mots-clés (20 au plus), version courante, `search_text` sans accents | Habilitation au moins égale au niveau ET (auteur OU `documents.read` / `documents.read_metadata` sur le service). Brouillons visibles par leur seul auteur. Aucune suppression |
| `document_versions` | Versions : numéro (attribué au contrôle), état (en attente, contrôlée, refusée), chemin, nom d'origine, type MIME, taille, SHA-256, commentaire, auteur | Visibles avec le document ; une version en attente ou refusée seulement par son auteur. Création réservée à la réservation d'un chemin ; aucune modification par l'API |
| `document_relations` | Liens entre documents (répond à, pièce jointe de, remplace, lié à) | Lecture si les deux documents sont visibles ; ajout et retrait par qui peut modifier le document de départ |

Statuts d'un document : brouillon (dépôt en cours, sans numéro), enregistré, puis en traitement, en attente de validation, validé, clos, archivé (phases suivantes), abandonné (brouillon abandonné par son auteur).

Bucket privé `documents` (50 Mo, PDF, images, Office, OpenDocument, texte, CSV). Dépôt : seulement au chemin réservé par une version en attente de l'agent. Lecture directe : seulement son propre dépôt en attente ; un fichier contrôlé est toujours servi par l'application après `document_file_access` (droit et journal). Ni modification ni suppression par l'API.

Fonctions :

- `public.verify_document_version(version, sha256, mime)` et `public.reject_document_version(version, motif)` : réservées au serveur (clé secrète). Lisent la taille et le type réels de l'objet stocké, attribuent le numéro de version et, au premier fichier, le numéro d'enregistrement.
- `public.document_file_access(version, 'preview' | 'download')` (SECURITY DEFINER) : vérifie le droit, journalise, renvoie le chemin.
- `public.document_history(document)` (SECURITY DEFINER) : historique d'un document pour qui voit sa fiche.
- `public.search_documents(...)` (SECURITY INVOKER, soumis à la RLS) et `public.document_category_counts()`.
- `private.prepare_document`, `prepare_document_version` (déclencheurs) : auteur, statut et colonnes système fixés par la base, cohérence type et catégorie, métadonnées obligatoires du type, mots-clés normalisés.
- `private.company_has_dependents` : l'annulation d'un import conserve aussi une entreprise à laquelle un document a été rattaché.

Journal : `audit_logs.confidentiality_rank` ; la lecture du journal exige `audit.read` ET une habilitation suffisante pour la ligne.

## Phase 5 : courrier, circuits, notifications

Migration `20261219000100_courrier_circuits.sql`.

| Table | Contenu | Règles d'accès |
|---|---|---|
| `holidays` | Jours fériés (fêtes fixes 2026 et 2027 proposées) | Lecture : agents actifs. Écriture : `admin.settings` |
| `mail_incoming` | Courrier entrant d'un document : numéro CE (attribué par la base), date et mode de réception, expéditeur, sa référence, entreprise, priorité, réponse attendue | Lecture avec le document. Saisie sur son propre brouillon avec `mail.incoming.register` ; correction par qui peut modifier le document |
| `mail_outgoing` | Courrier sortant : numéro CS, en réponse à, destinataire, adresse, courriel, signataire et heure, date et mode d'envoi | Lecture avec le document. Saisie sur son propre brouillon avec `mail.outgoing.create` sur le service du document ; signature et envoi écrits par le moteur seulement |
| `workflows`, `workflow_steps`, `workflow_transitions` | Définition versionnée des circuits | Lecture : agents actifs. Aucune écriture par l'API |
| `workflow_instances` | Circuit en cours d'un document (un seul à la fois), service responsable, auteur, état | Lecture avec le document. Écriture : moteur seulement |
| `workflow_tasks` | Tâches : étape, agent désigné ou file de service, prise en charge, échéance, auteur de la clôture, alertes envoyées | Idem |
| `workflow_actions` | Trace immuable des gestes (action, auteur, motif, étapes, choix) | Idem |
| `notifications` | Notifications de chaque agent, publiées en temps réel | Chacun les siennes ; seule la date de lecture se modifie |

Fonctions : `public.workflow_perform`, `workflow_available_actions`, `workflow_choices`, `my_tasks`, `search_mail` (SECURITY INVOKER), `mark_notifications_read` (INVOKER), `notify_task_deadlines` (pg_cron, toutes les 15 minutes) ; `private.add_working_days`, `user_holds_in`, `user_can_hold_task`, `my_task`, `has_workflow_access`, `has_edit_task`, `create_task`, `start_workflow`, `on_document_registered` (déclencheur : numéro CE ou CS, lien de réponse, démarrage du circuit). Détail dans `docs/workflows.md` et `docs/permissions.md`.

Corrections de la relecture (migration `20261219000200`) : déclencheur `private.guard_circuit_document` (niveau et service protégés pendant un circuit), `private.has_workflow_instance`, `private.scrub_notifications`.

Changements de la GED : un document en circuit se lit aussi par les titulaires de ses tâches (plafonné par l'habilitation) ; ses métadonnées et ses versions s'ouvrent au titulaire de l'étape de rédaction ou de traitement ; une version peut s'ajouter tant que le document est enregistré, en traitement ou en attente de validation ; l'historique inclut le courrier.

## Phase 6 : certificats d'origine

Migration `20261220000100_certificats_origine.sql`.

| Table | Contenu | Règles d'accès |
|---|---|---|
| `certificate_piece_kinds` | Natures de pièces (provisoires, aucune exigée) | Lecture : agents actifs. Écriture : `admin.settings` |
| `origin_certificate_requests` | Demande liée à un document de type « Demande de certificat d'origine » : entreprise et sa copie au dépôt, exportateur, destinataire, pays, transport, facture, marchandises (1 à 50 lignes contrôlées), observations ; numéro CO, signataire, date de délivrance, remise | Lecture avec le document. Saisie sur son propre brouillon avec `certificates.instruct` pour le service du document ; complétée ensuite par le titulaire de l'étape d'instruction ; numéro, signature et remise écrits par le moteur seulement |
| `origin_certificate_attachments` | Pièces : documents de la GED rattachés à une demande, avec leur nature | Lecture si la demande et la pièce sont lisibles. Ajout et retrait tant que la demande se complète, avec une pièce déposée par l'agent lui-même |

Fonctions : `public.search_certificates` (SECURITY INVOKER) ; `private.company_snapshot`, `check_certificate_goods`, `prepare_certificate_request` (INVOKER, colonnes système protégées), `can_complete_certificate`. Remplacées : `workflow_perform` (charge « remise », effet « délivrance »), `on_document_registered`, `dossier_label`, `notify`, `my_tasks`, `audit_document_row`, `document_history` (demande et pièces dans l'historique). Circuit `certificat_origine` ajouté (voir `docs/workflows.md`).

Corrections de la relecture (migration `20261220000200`) : `private.certificate_open`, `is_locked_piece` (pièce figée dans `can_edit_document` et `can_add_version`), `piece_workflow_access` (lecture des pièces par le circuit, ajoutée à `documents_select`), `can_read_certificate`, déclencheur `check_certificate_delivery`, marchandises bornées à 64 Ko.

## Phase 7 : administration et tableau de bord

Migrations `20261221000100_administration.sql` et `20261221000200_corrections_revue_administration.sql`.

- `profiles` : modification par l'administration (fonction, téléphone, nom, activation) et habilitation par `admin.clearances` ; déclencheur `profiles_guard`.
- `department_members` : écriture découpée (ajout, modification, retrait), jamais sur soi.
- `user_roles` et `role_permissions` : déclencheurs anti-élévation à l'attribution, au retrait et à la composition.
- `workflow_steps` : libellé (2 à 120 caractères) et délai modifiables, journalisés.
- `app_settings` : valeurs contrôlées (heure d'échéance 8 à 20, alerte 1 à 168 h, nom et sigle, fuseau fixé à Africa/Libreville).
- Fonctions : `public.search_audit` (limite 100 lignes par page, total), `audit_resource_types`, `dashboard_stats(du, au, service)` (période bornée à 1100 jours, série par jour jusqu'à 31 jours sinon par mois).
- Tâche planifiée `ccaimag-depots-abandonnes` (chaque heure, minute 7) : versions en attente depuis 24 h refusées, brouillons vides annulés, rien de supprimé.

## Phase 8 : archives, conservation, texte des fichiers

Migrations `20261222000100_conservation_archives.sql` et `20261222000200_corrections_revue_conservation.sql` (relecture : `retention_reviews.destruction_started_at`, déclencheurs `retention_reviews_guard` et `document_texts_guard`).

- `retention_rules` : règle par catégorie ou par type (un seul des deux), durée 0 à 100 ans, point de départ (enregistrement, date du document, clôture), sort final (élimination, tri, conservation définitive), fondement, notes, « proposition non validée ». Priorité : type, puis sous-catégorie, puis catégorie parente. 10 règles proposées, toutes marquées non validées.
- `archive_records` : versement (date, auteur, lieu du dossier papier, référence SAE).
- `legal_holds` : gel pour litige, un seul actif par document, levée motivée et définitive.
- `retention_reviews` : revue à l'échéance (à décider, 1 validation sur 2, validée, conservé, reporté, éliminé), deux validateurs distincts.
- `archive_events` : registre (versement, gel, levée, échéance, validations, conservation, report, élimination, export, lieu modifié), écrit seulement par la base.
- `document_texts` : texte extrait de chaque version (en attente, lu, vide, OCR requis, format non lu, échec, effacé), index plein texte français sans accents ; file remplie quand une version est contrôlée.
- `documents.status` accepte `destroyed` ; `document_versions.destroyed_at`.
- Fonctions : `archive_documents`, `retention_schedule` (échues, 12 mois, toutes), `document_retention`, `open_due_reviews`, `decide_retention_review`, `destruction_targets`, `confirm_destruction`, `record_sae_export` ; `search_documents` cherche aussi dans le texte.
- Tâche planifiée `ccaimag-revues-conservation` (chaque jour, 5 h 30) : ouvre les revues échues, n'élimine rien.

## Phase 10 : adhésions et messages

- `ref_categories` (29), `ref_membership_fees` (7 tarifs, nationaux et non nationaux), colonnes du classeur sur `companies` (catégorie, CNSS, RCCM, effectifs, chiffres d'affaires, filiales, WhatsApp, refus des envois groupés).
- `membership_applications` : le formulaire papier (JSON contrôlé), pièces, paiement. Montant recalculé par déclencheur depuis le barème ; contenu figé après enregistrement ; le paiement alimente `company_memberships`.
- `register_membership_application`, `cancel_membership_application`, `similar_companies`, `mailing_audience`, `create_mailing` : toutes SECURITY INVOKER.
- Vue `company_followup` (security_invoker) : dernière année réglée, informations manquantes.
- `membership_application_files` : scans d'un dossier. Chaque scan est un document de la GED ; ce lien indique la pièce. Un lien s'ajoute ou se retire, le document reste.
- `mailings`, `mailing_recipients` (liste figée à la création, une adresse une seule fois), `company_messages` (trace des messages individuels préparés).

## Commandes

```bash
npm run db:start   # démarre la pile locale
npm run db:reset   # recrée la base : migrations + seed (efface les données locales)
npm run db:test    # tests pgTAP
npm test           # tests du moteur d'import (Node)
```
