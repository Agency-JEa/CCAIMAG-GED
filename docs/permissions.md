# Permissions

## Modèle

Trois couches combinées par ET (voir analyse, section 5) :

1. **Permission** : code `module.action`, portée par les rôles.
2. **Portée** : `own`, `department`, `all`. Un rôle peut être limité à un service (`user_roles.department_id`).
3. **Habilitation** : `profiles.clearance_rank`, plafond de confidentialité. Appliquée aux documents à partir de la phase 4.

Les rôles sont lus en base, jamais dans `user_metadata`.

## Règles anti-élévation (testées)

- Personne ne peut créer, modifier ou supprimer ses propres lignes `user_roles`, même un administrateur.
- On ne peut pas modifier les permissions d'un rôle système, ni d'un rôle que l'on détient.
- Un agent ne peut modifier que `full_name`, `phone`, `job_title` de son profil : ni `clearance_rank`, ni `is_active`, ni `email`.
- Un compte désactivé (`is_active = false`) n'a aucune permission et ne voit aucune donnée ; la connexion le refuse.

- `private.has_permission` ne compte que les attributions **globales**. Un rôle limité à un service ne donne aucun droit global ; la variante qui tient compte du service arrive en phase 2.
- Un rôle portant une permission `admin.*` ne peut pas être attribué à un seul service (déclencheur `user_roles_admin_scope`).
- TRUNCATE (qui ignore la RLS) est retiré à `anon` et `authenticated`.

## Portées appliquées par service (phase 2)

`private.has_permission_in(code, service)` : la permission couvre-t-elle ce service ?

| Attribution | Portée | Services couverts |
|---|---|---|
| Globale | `all` | Tous |
| Globale | `department` | Ceux dont l'agent est membre |
| Limitée à un service | `all` ou `department` | Ce service seulement |
| Quelconque | `own` | Aucun en entier ; seulement les dossiers dont l'agent est responsable, via `private.can_on(code, service, responsable)` |

Équivalent côté serveur pour l'affichage : `canIn(ctx, code, serviceId)` dans `lib/auth/session.js`.

## Habilitation

`private.cleared_for(rang)` : vrai seulement si l'habilitation de l'agent est au moins égale au rang. Se combine toujours par ET avec la permission : une permission générale ne contourne jamais la confidentialité. Compte désactivé : habilitation 0.

## Double authentification

- Chaque agent peut l'activer depuis Mon compte (application TOTP : Google Authenticator, Microsoft Authenticator, 2FAS…). Le retrait demande le code actuel.
- **La base l'exige** : tant qu'un agent qui l'a activée n'a pas saisi son code (session `aal1`), `private.mfa_satisfied()` est faux et toutes les fonctions de droits renvoient faux. Un mot de passe volé ne donne accès à rien, même par l'API directe.
- Obligation par rôle : paramètre `securite.mfa_obligatoire_roles` prévu, vide en attendant la décision de la Chambre (question 9).

## Fonctions SECURITY DEFINER

| Fonction | Pourquoi | Garde-fous |
|---|---|---|
| `private.handle_new_auth_user` | Déclencheur sur `auth.users`, exécuté par le service Auth | Ne lit que la ligne insérée ; `execute` révoqué pour tous |
| `private.sync_last_sign_in` | Idem, date de dernière connexion | Idem |
| `private.write_audit`, `audit_row`, `audit_password_change`, `audit_mfa_factor` | Personne n'a le droit d'écrire dans `audit_logs` ; seules ces fonctions écrivent, avec l'acteur `auth.uid()` | `execute` révoqué pour tous les rôles de l'API |
| `private.next_reference` | Les compteurs ne sont accessibles à personne | Réservée aux agents actifs, schéma non exposé |
| `private.mfa_satisfied`, `has_permission_in`, `can_on`, `my_clearance` | Mêmes raisons que ci-dessous | Mêmes garde-fous |
| `private.holds_permission` (phase 3) | Comme `has_permission`, mais compte aussi un rôle limité à un service : le référentiel consulaire est commun à toute la Chambre, un chef de service y a donc accès en lecture | Mêmes garde-fous, double authentification exigée |
| `private.record_status_change` (phase 3) | Déclencheur : personne n'écrit directement dans `company_status_history` | `execute` révoqué ; motif lu dans la transaction en cours |
| `public.company_history` (phase 3) | `audit_logs` n'est lisible qu'avec `audit.read` ; l'historique d'une fiche doit l'être avec `companies.read` | Vérifie `companies.read`, ne renvoie que les lignes de la fiche et de ses sous-tables |
| `public.save_import_simulation` (phase 3) | Seul chemin vers l'état « simulé » : les lignes ne sont plus modifiables par l'API | Vérifie `companies.import`, lot encore modifiable, simulation complète, statistiques recalculées |
| `public.apply_company_import`, `rollback_company_import` (phase 3) | Créent des fiches avec leur provenance (`import_batch_id`) et peuvent retirer les fiches d'un lot : deux choses interdites aux agents par l'API | Vérifient `companies.import` et `companies.write` (et `companies.status` pour un statut autre qu'actif), une mise à jour doit viser la fiche du même numéro ou NIF, ne traitent que les lignes du lot, colonnes limitées à `private.import_columns()`, jamais le numéro ni le statut d'une fiche existante, nom de colonne échappé (`%I`), retouches postérieures conservées |
| `private.is_active_user`, `has_permission`, `holds_role` | Appelées par les politiques RLS : sans elles, lire `user_roles` depuis une politique redéclenche sa propre RLS (récursion, lenteur) | `search_path = ''`, schéma non exposé, `execute` révoqué pour `public` et `anon`, travaillent uniquement sur `auth.uid()` sans paramètre d'utilisateur |

## Matrice initiale

Définie dans la migration (proposition du mémoire, à ajuster avec la Chambre). Résumé :

| Profil | Principales permissions |
|---|---|
| Administrateur technique | `admin.*`, `audit.read` ; pas d'accès aux contenus |
| Direction générale | Lecture globale, affectation, validation, instructions, `dashboard.global` |
| Chef de service | Lecture et validation sur son service |
| Agent du courrier | Enregistrement du courrier, ses dossiers |
| Agent de service | Lecture et traitement sur son service |
| Référent documentaire | Plan de classement, conservation, archives |

## Référentiel consulaire (phase 3)

| Permission | Effet |
|---|---|
| `companies.read` | Voir les fiches, leurs contacts, activités, adhésions et historique |
| `companies.write` | Créer et modifier les fiches et leurs sous-tables (pas le statut) |
| `companies.status` | Suspendre, radier, réactiver (motif obligatoire) |
| `companies.import` | Déposer, simuler, importer et annuler un import |
| `companies.export` | Exporter le référentiel en CSV (tracé) |

Rôles proposés, à valider : **agent du fichier consulaire** (lecture, écriture) et **responsable du fichier consulaire** (tout le module). La direction générale reçoit aussi l'export. Le numéro consulaire, la provenance d'import et l'auteur ne sont modifiables par personne via l'API ; un déclencheur revérifie le droit sur le statut et sur les autres champs.

Limites assumées, à valider :

- `companies.export` contrôle le bouton d'export et le trace ; il ne peut pas empêcher un agent qui lit les fiches de les lire une à une par l'API (la base ne distingue pas lire et exporter). L'API renvoie au plus 1 000 lignes par requête.
- Les permissions du référentiel valent pour toute la Chambre : attribuer « responsable du fichier consulaire » limité à un service donne quand même l'import sur tout le référentiel, qui est commun.

## Gestion documentaire (phase 4)

| Permission | Effet |
|---|---|
| `documents.read` | Voir les fiches et ouvrir les fichiers des documents de son service (ou de tous avec la portée « tous ») |
| `documents.read_metadata` (nouvelle) | Voir les fiches sans ouvrir les fichiers (référent documentaire) |
| `documents.create` | Enregistrer des documents pour son service ; portée « own » (agent du courrier) : pour tout service, seulement ses propres documents |
| `documents.update_metadata` | Modifier les métadonnées, ajouter une version, lier des documents |
| `classification.manage` | Administrer le plan de classement et les types |

Toujours combinées par ET avec l'habilitation : un document de niveau 3 reste invisible à qui est habilité au niveau 2, quelles que soient ses permissions. L'auteur voit et complète son propre brouillon ; une fois enregistré, il le voit tant que son habilitation le permet.

Attributions proposées, à valider : agent et responsable du fichier consulaire reçoivent `documents.read` et `documents.create` sur leur service (le responsable aussi `documents.update_metadata`) ; le référent documentaire reçoit `documents.read_metadata` sur toute la Chambre. La direction générale lit et enregistre partout, sans modifier les métadonnées (inchangé depuis la phase 2).

Fonctions SECURITY DEFINER ajoutées :

| Fonction | Pourquoi | Garde-fous |
|---|---|---|
| `private.can_read_document_file`, `can_edit_document`, `can_add_version`, `can_read_document_object`, `can_upload_document_object` | Appelées par les politiques du stockage et des versions, qui ne peuvent pas relire `documents` sous la RLS de l'agent sans récursion | Travaillent sur `auth.uid()`, habilitation et double authentification exigées, `execute` révoqué pour `anon` |
| `public.document_file_access` | Écrire dans le journal à chaque accès à un fichier | Revérifie le droit sur le fichier, version contrôlée seulement |
| `public.document_history` | Le journal n'est lisible qu'avec `audit.read` | Même règle de visibilité que la fiche, lignes du seul document |
| `public.verify_document_version`, `reject_document_version` | Attribuer les numéros et lire les métadonnées réelles du stockage | Exécutables seulement par le serveur (`service_role`) |
| `private.audit_document_row` | Journaliser avec le niveau de confidentialité | `execute` révoqué |

Correction : `private.can_on` n'applique plus la règle « ses propres ressources » qu'à la portée « own ».

## Tests

`05_ged.test.sql` (44) couvre la GED : plan de classement, brouillon forcé, service et habilitation à la création, métadonnées obligatoires, chemin réservé, contrôle par le serveur, numéro, lectures par profil, fichier refusé au référent, journal plafonné, liens masqués, portée « own ».

`03_referentiel_consulaire.test.sql` (33) et `04_simulation_import.test.sql` (9) couvrent le référentiel : lectures par profil, numéro permanent, NIF unique, statut motivé, import, gel après import, annulation qui conserve les retouches, simulation incomplète refusée, journal des exports.

`supabase/tests/database/01_organisation_roles.test.sql` : 18 assertions (RLS partout, rôle limité à un service sans droit global, rôle d'administration non limitable, TRUNCATE retiré, anonyme refusé, agent limité, auto-attribution refusée, habilitation non modifiable, compte désactivé, administrateur ne peut pas élargir son propre rôle).
