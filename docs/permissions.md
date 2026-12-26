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
| `private.guard_scans_company` (phase 10) | Le contrôle doit voir tous les scans du dossier, même ceux que l'agent ne voit pas | Déclencheur non appelable, lecture seule, `search_path = ''` |
| `private.link_scans_to_company` (phase 10) | À l'enregistrement, les scans du dossier rejoignent la fiche ; l'agent n'a pas à pouvoir modifier des documents pour cela | Déclencheur non appelable, documents du dossier sans entreprise seulement, `search_path = ''` |
| `private.guard_company_membership` (phase 10) | Un agent qui modifie une fiche sans gérer les adhésions ne voit pas les dossiers, le contrôle doit les voir | Déclencheur non appelable, lecture seule, `search_path = ''`, ne fait qu'accepter ou refuser |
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

Ajouts de la relecture de sécurité (migration `20261218000300`) :

- `private.holds_document_right()` : l'accès « auteur » à un document enregistré exige de détenir encore `documents.create` ou `documents.read`.
- `public.can_add_document_version(document)` (SECURITY INVOKER) : le serveur revérifie avec la session de l'agent qu'il peut encore ajouter un fichier, avant de lire le stockage avec sa clé.
- Stockage : les agents ne lisent que leur propre dépôt en attente ; tout fichier contrôlé est servi par l'application après `document_file_access`.
- Plafonds : 20 brouillons ouverts et 20 dépôts en attente par agent.
- Limite assumée, à décider par la Chambre : baisser le niveau de confidentialité d'un document ne demande pas de droit particulier au-delà de `documents.update_metadata` et de l'habilitation (le changement est journalisé). Un droit dédié au déclassement peut être ajouté.

Correction : `private.can_on` n'applique plus la règle « ses propres ressources » qu'à la portée « own », lecture directe du stockage refusée, réservations écartées à l'enregistrement, refus sans effet sur une version contrôlée, historique plafonné, plafonds, auteur sans droit.

## Phase 5 : courrier et circuits

| Permission | Usage |
|---|---|
| `mail.incoming.register` | Enregistrer un courrier entrant (bureau du courrier) |
| `mail.outgoing.create` | Préparer un courrier sortant pour son service |
| `workflow.tasks` | Tenir les tâches de son service (dont l'envoi au bureau du courrier) |
| `workflow.instruct` | Annoter (Direction générale) |
| `workflow.assign` | Répartir un dossier (DG vers un service, chef vers un agent) |
| `workflow.approve` | Viser, signer |
| `workflow.reject` | Refuser un courrier sortant |

Règles :

- Toujours plafonné par l'habilitation : une tâche ne s'affecte qu'à un agent habilité au niveau du dossier, et une étape que personne d'habilité ne peut tenir est refusée.
- Pendant un circuit, modifier un courrier demande d'être titulaire de l'étape de rédaction ou de traitement, ou d'avoir le droit de modifier pour le service ; la qualité d'auteur ne suffit plus. Un fichier ne change qu'à l'étape qui modifie.
- Le niveau de confidentialité d'un dossier en circuit ne se change qu'avec `documents.update_metadata` pour son service ; le service ne change que par l'affectation.
- L'accès donné par un dossier déjà tenu dure tant que l'agent garde un rôle de circuit.

Fonctions SECURITY DEFINER ajoutées : `public.workflow_perform`, `workflow_available_actions`, `workflow_choices`, `my_tasks`, `notify_task_deadlines` et les fonctions `private.*` du moteur (détail dans `docs/database.md`). Raison : écrire dans des tables sans aucun droit d'écriture par l'API (tâches, trace, notifications) et lire les rôles d'autres agents pour savoir qui peut tenir une tâche. Garde-fous : verrou de la tâche, revérification du titulaire, du droit et de l'habilitation dans chaque appel, `search_path` vide, `execute` retiré à `anon`. Relecture faite : 2 points élevés, 2 moyens, 3 faibles ; tous corrigés sauf deux faibles laissés en l'état et documentés (annotations lisibles par qui voit la fiche, deux façons de lire un droit dans le moteur).

## Phase 6 : certificats d'origine

| Permission | Usage |
|---|---|
| `certificates.read` | Voir les demandes (liste `/certificats`) |
| `certificates.instruct` | Enregistrer une demande pour son service, l'instruire, enregistrer la remise |
| `workflow.approve` | Viser (chef de service), signer et délivrer (Direction générale) |
| `workflow.reject` | Rejeter au visa ou à la signature |

Règles :

- La lecture d'une demande suit celle du document : service, droit et habilitation, ou titulaire d'une tâche du circuit.
- Une pièce ne se rattache que si l'agent l'a déposée lui-même, et seulement tant que la demande se complète (brouillon de l'auteur, puis étape d'instruction).
- Numéro, signature et remise ne s'écrivent que par le moteur ; un certificat signé ne se modifie plus.

Fonctions SECURITY DEFINER ajoutées : `private.can_complete_certificate`, `certificate_open`, `is_locked_piece`, `piece_workflow_access`, `can_read_certificate` (lisent l'état du circuit et les rattachements sans exposer les tables). `company_snapshot`, `search_certificates` et `prepare_certificate_request` sont en INVOKER. Relecture faite : 3 points moyens et 4 faibles, tous corrigés (migration `20261220000200`) : pièces figées et lisibles par le circuit, contenu réservé aux lecteurs du document (pas aux lecteurs de métadonnées), type de document exigé, contrôles de la remise et des marchandises.

## Phase 7 : administration

| Permission | Usage |
|---|---|
| `admin.access` | Ouvrir l'administration |
| `admin.users` | Inviter, modifier, activer ou désactiver un agent ; ses services et ses rôles |
| `admin.roles` | Créer des rôles, composer leurs droits |
| `admin.settings` | Services, circuits (libellés, délais), paramètres, jours fériés |
| `admin.clearances` (nouveau) | Fixer l'habilitation d'un agent ; proposé pour la Direction générale (portée « toute la Chambre ») |
| `audit.read` | Journal d'audit, plafonné par l'habilitation |
| `dashboard.view`, `dashboard.global` | Tableau de bord ; vue de toute la Chambre et filtre par service |

Règles (vérifiées par la base, déclencheurs en SECURITY INVOKER) :

- Jamais sur soi : ni activation, ni habilitation, ni services, ni rôles.
- Une habilitation ne se fixe pas au-dessus de la sienne, ni sur un agent déjà au-dessus.
- On n'attribue, ne retire ni ne compose un rôle portant un droit `admin.*` qu'on ne détient pas.
- On ne désactive ni ne renomme un compte qui détient un droit `admin.*` qu'on n'a pas (relecture).
- L'activation se répercute sur le compte de connexion (blocage), côté serveur seulement.

Fonctions SECURITY DEFINER ajoutées : `private.missing_admin_rights` et `private.user_admin_rights_beyond_me` (lisent les rôles d'un autre agent, ne renvoient que des codes de droits) ; `private.close_abandoned_uploads` (tâche planifiée, `execute` révoqué pour tous les rôles de l'API). `search_audit`, `audit_resource_types` et `dashboard_stats` sont en INVOKER : chacun ne voit et ne compte que ce que la RLS lui montre.

## Phase 8 : archives et conservation

| Permission | Usage | Proposé pour |
|---|---|---|
| `retention.manage` | Règles de conservation (durée, point de départ, sort final), ouvrir les revues échues | Référent documentaire |
| `archives.read` | Consulter les documents archivés et éliminés (fiche ; fichier archivé si l'habilitation le permet), échéances, registre | Référent, chefs de service (leur service) |
| `archives.manage` (nouveau) | Verser aux archives, lieu et référence SAE, export vers un SAE | Référent |
| `archives.hold` (nouveau) | Geler et dégeler pour litige (motif obligatoire) | Référent, Direction générale |
| `archives.destroy` (nouveau) | Valider une élimination, conserver, reporter, éliminer les fichiers | Référent, Direction générale |

Règles (vérifiées par la base) :

- Aucune élimination automatique. La tâche quotidienne ne fait qu'ouvrir des revues et prévenir les personnes concernées.
- Deux validations par deux personnes distinctes ; un document gelé ne peut être ni validé ni éliminé ; l'élimination des fichiers est un geste séparé, confirmé.
- Un gel annule les validations déjà données ; une fois l'élimination engagée (fichiers en cours d'effacement), un gel est refusé.
- Qui lève le gel posé par une autre personne ne valide pas l'élimination de ce document (relecture).
- Toujours plafonné par l'habilitation et le service : aucun droit d'archives ne montre un document au-dessus du niveau de l'agent.
- La fiche d'un document éliminé reste, avec les deux validations, au registre des éliminations ; le texte extrait est effacé avec le fichier.
- Le texte extrait n'est lisible et cherchable que par qui peut lire le fichier (pas par la lecture des métadonnées seule).

Fonctions SECURITY DEFINER ajoutées, chacune vérifie le droit de l'appelant : `archive_documents`, `decide_retention_review`, `confirm_destruction`, `record_sae_export`, `private.guard_legal_hold`, `private.document_retention`, `private.retention_rule_for`, `private.can_archive_action`, `private.can_destroy`. `private.open_due_reviews` et `private.log_archive_event` : `execute` retiré aux rôles de l'API (tâche planifiée et appels internes). `destruction_targets` (réserve l'élimination puis liste les fichiers), `private.guard_retention_review` et `private.user_can_archive` (tâche planifiée, aucun rôle de l'API) ont été ajoutées par la relecture. `retention_schedule` et `document_retention` (public) sont en INVOKER.

Clé secrète côté serveur, deux usages seulement : effacer du stockage les fichiers que `destruction_targets` a listés sous l'identité de l'agent (puis `confirm_destruction` constate leur absence), et lire les fichiers d'un export SAE après que `record_sae_export` a vérifié, pour chaque document, la gestion des archives et la lecture du fichier. Le programme local de lecture du texte l'utilise aussi, avec des droits limités aux colonnes nécessaires.

## Phase 10 : adhésions et messages

| Permission | Effet |
|---|---|
| `memberships.manage` | Saisir, enregistrer et annuler les dossiers d'adhésion, suivre pièces et paiements |
| `memberships.fees` | Modifier le barème |
| `companies.message` | Écrire aux entreprises (envois groupés et messages individuels), lire l'historique |

Le rôle `gestion_adhesions` est une proposition : l'intitulé du poste et son rattachement restent à confirmer. Seul l'auteur d'un envoi groupé le fait avancer.

## Tests

`13_conservation.test.sql` (35) et `14_conservation_revue.test.sql` (12) couvrent la conservation : règles et priorité du type, gel et levée motivée, revues échues, double validation par deux personnes, gel bloquant, élimination constatée, versement, recherche dans le texte réservée à qui lit le fichier.

`11_administration.test.sql` (29) et `12_administration_corrections.test.sql` (7) couvrent l'administration : comptes, habilitations, anti-élévation, circuits, paramètres, journal, tableau de bord, dépôts abandonnés, corrections de la relecture.

`07_courrier_circuits.test.sql` (51) et `08_courrier_revue.test.sql` (16) couvrent les circuits : parcours complets, refus, habilitation, notifications, corrections de la relecture. `09_certificats.test.sql` (30) et `10_certificats_revue.test.sql` (13) couvrent les certificats : saisie, marchandises, pièces, instruction figée, visa, signature et numéro CO, remise, rejet motivé, recherche.

`05_ged.test.sql` (44) et `06_ged_revue.test.sql` (13) couvrent la GED : plan de classement, brouillon forcé, service et habilitation à la création, métadonnées obligatoires, chemin réservé, contrôle par le serveur, numéro, lectures par profil, fichier refusé au référent, journal plafonné, liens masqués, portée « own ».

`03_referentiel_consulaire.test.sql` (33) et `04_simulation_import.test.sql` (9) couvrent le référentiel : lectures par profil, numéro permanent, NIF unique, statut motivé, import, gel après import, annulation qui conserve les retouches, simulation incomplète refusée, journal des exports.

`supabase/tests/database/01_organisation_roles.test.sql` : 18 assertions (RLS partout, rôle limité à un service sans droit global, rôle d'administration non limitable, TRUNCATE retiré, anonyme refusé, agent limité, auto-attribution refusée, habilitation non modifiable, compte désactivé, administrateur ne peut pas élargir son propre rôle).
