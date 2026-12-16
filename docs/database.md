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

Migrations `20261218000100_ged.sql`, `20261218000200_portee_own.sql`.

| Table | Rôle | RLS |
|---|---|---|
| `document_categories` | Plan de classement sur deux niveaux. Code unique et figé, service proposé, ordre, actif | Lecture : agents actifs. Écriture : `classification.manage`. Aucune suppression |
| `document_types` | Types : catégorie réservée, confidentialité proposée, métadonnées obligatoires, formats, taille maximale (1 à 50 Mo), provisoire | Idem |
| `documents` | Fiche documentaire : numéro d'enregistrement (unique, attribué par la base), intitulé, objet, description, type, catégorie, date, émetteur, destinataire, service responsable, entreprise, confidentialité, statut, mots-clés (20 au plus), version courante, `search_text` sans accents | Habilitation au moins égale au niveau ET (auteur OU `documents.read` / `documents.read_metadata` sur le service). Brouillons visibles par leur seul auteur. Aucune suppression |
| `document_versions` | Versions : numéro (attribué au contrôle), état (en attente, contrôlée, refusée), chemin, nom d'origine, type MIME, taille, SHA-256, commentaire, auteur | Visibles avec le document ; une version en attente ou refusée seulement par son auteur. Création réservée à la réservation d'un chemin ; aucune modification par l'API |
| `document_relations` | Liens entre documents (répond à, pièce jointe de, remplace, lié à) | Lecture si les deux documents sont visibles ; ajout et retrait par qui peut modifier le document de départ |

Statuts d'un document : brouillon (dépôt en cours, sans numéro), enregistré, puis en traitement, en attente de validation, validé, clos, archivé (phases suivantes), abandonné (brouillon abandonné par son auteur).

Bucket privé `documents` (50 Mo, PDF, images, Office, OpenDocument, texte, CSV). Dépôt : seulement au chemin réservé par une version en attente de l'agent. Lecture : droit sur le fichier du document (pas `documents.read_metadata`). Ni modification ni suppression par l'API.

Fonctions :

- `public.verify_document_version(version, sha256, mime)` et `public.reject_document_version(version, motif)` : réservées au serveur (clé secrète). Lisent la taille et le type réels de l'objet stocké, attribuent le numéro de version et, au premier fichier, le numéro d'enregistrement.
- `public.document_file_access(version, 'preview' | 'download')` (SECURITY DEFINER) : vérifie le droit, journalise, renvoie le chemin.
- `public.document_history(document)` (SECURITY DEFINER) : historique d'un document pour qui voit sa fiche.
- `public.search_documents(...)` (SECURITY INVOKER, soumis à la RLS) et `public.document_category_counts()`.
- `private.prepare_document`, `prepare_document_version` (déclencheurs) : auteur, statut et colonnes système fixés par la base, cohérence type et catégorie, métadonnées obligatoires du type, mots-clés normalisés.
- `private.company_has_dependents` : l'annulation d'un import conserve aussi une entreprise à laquelle un document a été rattaché.

Journal : `audit_logs.confidentiality_rank` ; la lecture du journal exige `audit.read` ET une habilitation suffisante pour la ligne.

## Commandes

```bash
npm run db:start   # démarre la pile locale
npm run db:reset   # recrée la base : migrations + seed (efface les données locales)
npm run db:test    # tests pgTAP
npm test           # tests du moteur d'import (Node)
```
