# CCAIMAG GED : Phase 0, analyse et proposition d'architecture

Version 0.1, 15 décembre 2026. Document soumis à validation, aucune ligne de code applicatif n'est encore écrite.

Légende utilisée tout au long du document :

- **[M]** : élément issu du mémoire ou du cahier des charges.
- **[P]** : proposition ou amélioration de ma part, à valider.
- **[D]** : décision institutionnelle, réglementaire ou technique attendue de ta part ou de la Chambre.

---

## 0. État des lieux (audit de l'existant)

Il n'existe pas encore de projet : le dossier `dev/ccaimag-ged` est créé uniquement pour accueillir cette analyse. Il n'y a donc ni configuration à préserver ni code à reprendre.

Environnement vérifié sur la machine le 15/12/2026 :

| Élément | Version constatée | Remarque |
|---|---|---|
| Docker | 29.8.2, démon actif | OK pour la pile Supabase locale |
| Supabase CLI | 2.121.0 | La v3.6.0 existe. Mise à jour majeure : à lire avant de l'installer (notes de version) |
| Node.js | 26.4.0 | OK |
| npm | 11.17.0 | OK |
| Next.js (dernière) | 16.5.2 | App Router |
| @supabase/supabase-js | 2.120.1 | |
| @supabase/ssr | 0.12.7 | Gestion des sessions par cookies côté serveur |
| Tailwind CSS | 4.3.5 | Configuration en CSS (`@theme`), plus de `tailwind.config.js` obligatoire |

Tout reste en local : Supabase tourne dans Docker via la CLI, rien n'est poussé sur Vercel ni sur un projet Supabase distant.

---

## 1. Interprétation globale du projet

La CCAIMAG ne cherche pas un « Google Drive interne ». Elle cherche à remplacer trois choses qui vivent aujourd'hui en dehors de tout système : **[M]**

1. **Le fichier consulaire** (Excel) : une base structurée des entreprises ressortissantes, avec un identifiant stable.
2. **La circulation physique du papier** : un courrier arrive, passe par la DG, est annoté, descend dans un service, revient pour visa, repart signé. Personne ne sait où il est à un instant donné.
3. **Les armoires et disques dispersés** : des documents sans classement commun, sans version de référence, sans règle de conservation.

La plateforme est donc un **système d'information administratif à trois piliers** reliés entre eux :

```
          Référentiel consulaire (entreprises)
                    │  numéro consulaire
                    ▼
   GED (documents, versions, classement, conservation)
                    ▲
                    │  chaque étape produit / consomme des documents
     Circuits (courrier entrant, sortant, certificats d'origine)
```

Autour de ces piliers : droits d'accès fins, journal d'audit inviolable, notifications, tableaux de bord calculés sur les données réelles, et préparation de l'archivage à long terme.

Le **pilote** recommandé par le mémoire est le **certificat d'origine** **[M]**. Je propose de garder ce pilote en ligne de mire : chaque phase doit rapprocher du jour où un agent peut instruire un certificat de bout en bout dans l'outil. **[P]**

---

## 2. Architecture technique recommandée

### 2.1 Vue d'ensemble

```
Navigateur
  │  (HTML rendu serveur + îlots client)
  ▼
Next.js 16 App Router (JavaScript)
  ├─ Server Components  : lecture, listes, fiches
  ├─ Server Actions     : écritures (formulaires)
  ├─ Route Handlers     : téléchargement signé, exports CSV, webhooks futurs
  ├─ proxy.js           : rafraîchissement de session, redirection si non connecté
  └─ lib/
       ├─ supabase/     : clients (serveur, navigateur, admin isolé)
       ├─ services/     : logique métier (aucun JSX)
       ├─ data/         : requêtes Supabase (aucune logique d'interface)
       ├─ validation/   : schémas zod centralisés
       └─ storage/      : adaptateur de stockage (remplaçable)
  │
  ▼
Supabase (local dans Docker)
  ├─ Postgres  : tables, contraintes, RLS, fonctions SQL, triggers d'audit
  ├─ Auth      : comptes, invitations, MFA TOTP
  ├─ Storage   : bucket privé « documents »
  ├─ Realtime  : compteur de notifications non lues
  └─ pg_cron   : alertes d'échéance, contrôle des retards, échéances de conservation
```

### 2.2 Choix structurants

| Sujet | Choix | Origine |
|---|---|---|
| Langage | JavaScript uniquement, fichiers `.js` / `.jsx`, aucun `.ts` | [M] |
| Rendu | Server Components par défaut, `"use client"` seulement pour l'interactif (filtres, upload, visionneuse, modales) | [M] |
| Écritures | Server Actions qui appellent un **service**, lequel appelle la couche **data** ou une **fonction SQL** | [P] |
| Opérations sensibles | Fonctions SQL transactionnelles (`rpc`) : numérotation, transitions de workflow, versions, destruction | [P] |
| Validation | zod, un schéma par entité dans `lib/validation`, réutilisé côté client (confort) et côté serveur (vérité) | [P] |
| Clés Supabase | Nouvelles clés : `publishable` côté navigateur, `secret` uniquement côté serveur, dans un module importé avec `server-only` | [P] à confirmer dans la doc à jour en phase 1 |
| Session | `@supabase/ssr` avec cookies, vérification de l'utilisateur par `getClaims()` / `getUser()` côté serveur, jamais par `getSession()` seul | [P] à confirmer dans la doc à jour |
| Composants | Une petite bibliothèque maison (Tailwind) : Table, Filtres, Pagination, Badge de statut, Modale, Confirmation, Formulaire, Vide, Chargement, Erreur. Pas de grosse librairie UI | [P] |
| Dépendances prévues | `@supabase/ssr`, `@supabase/supabase-js`, `zod`, `pdf-lib` (génération PDF), `exceljs` ou SheetJS officiel (import Excel), `file-type` (vérification réelle du type de fichier), une librairie de graphiques légère (Recharts). Rien d'autre sans justification | [P] |
| Tests | `supabase test db` (pgTAP) pour RLS et fonctions SQL ; Vitest pour les services ; Playwright pour 3 ou 4 parcours critiques | [P] |

### 2.3 Environnement local Docker

- `supabase start -x logflare,vector` (pile allégée) : Postgres, Auth, Storage, Realtime, Studio, Mailpit pour lire les e-mails d'invitation sans rien envoyer.
- Migrations versionnées dans `supabase/migrations/`, données de démonstration dans `supabase/seed.sql` (fausses entreprises, faux utilisateurs par profil).
- Application Next.js : `npm run dev` sur la machine (rechargement rapide). Un `Dockerfile` + `docker-compose.yml` pour l'application viendra en phase 9 pour simuler la production. **[D]** voir question 14.
- Trois environnements cibles à terme : local, recette, production, chacun avec son projet Supabase. **[M]**

---

## 3. Organisation des modules

| # | Module | Rôle | Dépend de |
|---|---|---|---|
| 1 | Tableau de bord | Indicateurs par profil, calculés en SQL (vues sécurisées) | tous |
| 2 | GED | Documents, fiche, versions, recherche, visionneuse | 7, 9, 12 |
| 3 | Courrier | Entrant / sortant, références, modèles | 2, 4 |
| 4 | Circuits | Moteur de workflow générique + circuits du pilote | 9, 11, 12 |
| 5 | Référentiel consulaire | Entreprises, historique, import Excel/CSV | 12 |
| 6 | Certificats d'origine | Demandes, pièces, instruction, visa, certificat | 2, 4, 5 |
| 7 | Plan de classement | Catégories, types, métadonnées obligatoires | 13 |
| 8 | Conservation et archivage | Règles, échéances, gel, validation de destruction | 2, 7 |
| 9 | Utilisateurs | Comptes, rôles, habilitations | 10 |
| 10 | Services | Organigramme administrable | |
| 11 | Notifications | Centre interne, non lus, préparation e-mail | |
| 12 | Audit | Journal append-only | |
| 13 | Administration | Paramétrage de tout ce qui précède | |

Principe : **chaque module = un dossier de routes + un service + une couche data + ses migrations**. Les modules ne s'appellent qu'à travers les services, jamais en important le composant d'un autre module pour sa logique. **[P]**

---

## 4. Schéma relationnel PostgreSQL proposé

Conventions **[P]** :

- Clé technique `id uuid` partout ; les numéros visibles (`CCAIMAG-2027-000154`, numéro consulaire, référence courrier) sont des colonnes séparées, uniques. **[M]**
- `created_at`, `created_by`, `updated_at`, `updated_by` sur les tables métier, remplis par trigger (pas par le client).
- Pas de suppression physique des objets métier : `deleted_at` ou statut. Les vraies destructions passent par le module 8.
- Tables métier dans le schéma `public` (exposé, RLS obligatoire). Fonctions internes et tables techniques dans un schéma `private` non exposé à l'API.
- Énumérations stables en `enum` Postgres seulement si elles ne doivent jamais être administrées ; sinon tables de référence.

### 4.1 Organisation et sécurité

```
departments (id, code UNIQUE, name, description, head_user_id → profiles, parent_id → departments, is_active)
profiles (id = auth.users.id, full_name, email, phone, job_title, clearance_level → confidentiality_levels, is_active, last_sign_in_at)
department_members (user_id, department_id, is_primary, PK(user_id, department_id))
roles (id, code UNIQUE, name, description, is_system)
permissions (id, code UNIQUE ex. 'documents.read', module, action, description)
role_permissions (role_id, permission_id, scope ∈ {own, department, all})
user_roles (id, user_id, role_id, department_id NULL = toutes, granted_by, granted_at, expires_at)
confidentiality_levels (id, code, label, rank 1..n)   -- ex. Interne, Restreint, Confidentiel, Secret [D]
app_settings (key, value jsonb, updated_by)
```

### 4.2 Référentiel consulaire

```
companies (id, consular_number UNIQUE, legal_name, trade_name, legal_form_id, sector_id,
           founded_on, registered_on, tax_id, address, city, province_id, phone, email,
           legal_representative, status ∈ {active, suspended, struck_off}, notes,
           search_vector tsvector, timestamps)
company_contacts (id, company_id, full_name, role, phone, email, is_primary)
company_activities (company_id, activity_id, is_main)          -- n-n vers un référentiel d'activités
company_status_history (id, company_id, from_status, to_status, reason, decided_on, document_id, by)
company_memberships (id, company_id, year, fee_status, paid_on, document_id)   [P] gestion des adhésions
company_import_batches (id, file_path, mapping jsonb, mode ∈ {simulation, real}, status,
                        stats jsonb, report jsonb, created_by, rolled_back_at)
company_import_rows (id, batch_id, row_number, raw jsonb, company_id, outcome ∈ {created, updated, duplicate, error, skipped}, messages)
ref_legal_forms, ref_sectors, ref_activities, ref_provinces     -- référentiels administrables
```

Le numéro consulaire : soit **repris tel quel** de l'Excel existant, soit **généré** pour les nouvelles entreprises selon un format à définir. **[D]** question 3.

### 4.3 Documents

```
document_categories (id, code UNIQUE '310', label, parent_id, default_department_id, is_active, sort)
document_types (id, code, label, category_id, retention_rule_id, default_confidentiality_id,
                required_fields jsonb, allowed_mime jsonb, max_size_mb)
documents (id, registration_number UNIQUE, title, subject, description,
           type_id, category_id, document_date, registered_at,
           sender_label, sender_company_id, recipient_label, recipient_company_id,
           department_id, company_id, confidentiality_id,
           status ∈ {draft, registered, in_progress, pending_validation, validated, closed, archived},
           current_version_id, retention_start_on, retention_due_on, legal_hold,
           ocr_status ∈ {none, pending, running, done, failed},
           search_vector tsvector, timestamps)
document_versions (id, document_id, version_number, storage_path, original_filename,
                   mime_type, size_bytes, sha256, comment, created_by, created_at,
                   UNIQUE(document_id, version_number))
document_keywords (document_id, keyword)                      -- normalisés en minuscules
document_relations (from_document_id, to_document_id, relation ∈ {reply_to, attachment_of, replaces, related})
document_access_grants (id, document_id, user_id | department_id, reason ∈ {workflow, share}, expires_at)
document_texts (document_id, version_id, content, language, extracted_at)   -- OCR, jamais à la place du fichier
document_retention_rules (id, code, label, duration_years, start_event ∈ {document_date, closure, company_struck_off, career_end},
                          final_disposition ∈ {destroy, keep_permanently, review}, consultation_rule, is_validated)
numbering_counters (scope text, year int, last_value int, PK(scope, year))  -- dans private
```

### 4.4 Courrier

```
incoming_mail (id, document_id UNIQUE, reference UNIQUE, received_on, channel ∈ {post, hand, email, other},
               sender_name, sender_company_id, subject, priority, due_on, workflow_instance_id)
outgoing_mail (id, document_id UNIQUE, reference UNIQUE, in_reply_to_incoming_id, template_id,
               subject, status, signed_on, sent_on, sent_channel, workflow_instance_id)
mail_recipients (id, outgoing_mail_id, name, company_id, address, email, kind ∈ {to, cc})
mail_attachments (mail_id, mail_kind, document_id)
mail_templates (id, code, label, body_html, variables jsonb, is_active, version)
```

Choix **[P]** : un courrier **est** un document (ligne dans `documents`) enrichi d'une ligne `incoming_mail` ou `outgoing_mail`. La recherche, les droits, les versions et la conservation sont donc communs à tout.

### 4.5 Circuits (workflows)

```
workflows (id, code, label, applies_to ∈ {incoming_mail, outgoing_mail, origin_certificate, document}, version, is_active)
workflow_steps (id, workflow_id, code, label, position, assignee_kind ∈ {role, department_head, department, user, previous_actor},
                assignee_ref, sla_hours, is_initial, is_final)
workflow_transitions (id, workflow_id, from_step_id, action ∈ {take, forward, assign, comment, request_changes,
                      return, approve, reject, hold, resume, close}, to_step_id, required_permission,
                      requires_comment bool, condition jsonb)
workflow_instances (id, workflow_id, workflow_version, subject_type, subject_id, current_step_id,
                    status ∈ {running, on_hold, completed, rejected, cancelled}, started_at, due_at, completed_at)
workflow_tasks (id, instance_id, step_id, assigned_user_id, assigned_department_id,
                status ∈ {open, taken, done, cancelled}, taken_by, taken_at, due_at, completed_at)
workflow_actions (id, instance_id, task_id, action, actor_id, comment,
                  from_step_id, to_step_id, from_status, to_status, payload jsonb, created_at)   -- immuable
workflow_comments (id, instance_id, author_id, body, is_instruction bool, created_at)           -- annotations de la DG
```

### 4.6 Certificats d'origine

```
origin_certificate_requests (id, request_number UNIQUE, company_id, company_snapshot jsonb,
                             exporter, consignee, destination_country, goods jsonb, invoice_ref,
                             transport, status, assigned_to, decision, decision_reason,
                             workflow_instance_id, timestamps)
origin_certificate_attachments (request_id, document_id, kind)
origin_certificates (id, certificate_number UNIQUE, request_id UNIQUE, issued_on, document_id, signed_by)
```

`company_snapshot` **[P]** : les informations de l'entreprise sont copiées au moment de la demande, pour qu'un certificat délivré reflète l'état de l'entreprise à cette date même si sa fiche change ensuite. Les champs exacts du certificat dépendent du modèle officiel. **[D]**

### 4.7 Archivage, notifications, audit

```
archive_records (id, document_id, archived_at, archived_by, location, sae_reference, status)
archive_events (id, document_id, event ∈ {archived, hold_set, hold_released, review_opened, destruction_approved, destroyed, transferred}, by, reason, created_at)
retention_reviews (id, document_id, due_on, proposed_disposition, status ∈ {open, approved, rejected, postponed},
                   reviewed_by, second_reviewer, decided_at, reason)
notifications (id, user_id, kind, title, body, link, subject_type, subject_id, read_at, created_at, emailed_at)
audit_logs (id bigint identity, occurred_at, actor_id, actor_ip, action, resource_type, resource_id,
            before jsonb, after jsonb, context jsonb)   -- append-only
```

### 4.8 Index et recherche

- Index B-tree sur toutes les clés étrangères, sur `status`, `department_id`, `document_date`, `due_at`.
- Index GIN sur `search_vector` (documents, companies), alimenté par trigger avec la configuration `french` + `unaccent`.
- `pg_trgm` pour la recherche approximative sur numéros et raisons sociales (fautes de frappe, numéros partiels).
- Pagination par clé (keyset) sur les grandes listes, offset seulement sur les petites.

---

## 5. Authentification et permissions

### 5.1 Authentification

- Supabase Auth, e-mail + mot de passe. **Pas d'inscription publique** : comptes créés par invitation d'un administrateur. **[P]**
- Politique de mot de passe (longueur minimale, vérification des mots de passe compromis si disponible en local) configurée dans `supabase/config.toml`. **[M]**
- MFA TOTP disponible, **obligatoire** pour administrateurs et Direction générale. **[P]** **[D]** question 9.
- Désactivation d'un compte : `profiles.is_active = false` + bannissement Auth (session coupée), jamais de suppression. **[P]**
- Connexions journalisées dans `audit_logs` (événement de connexion côté serveur + `last_sign_in_at`).

### 5.2 Modèle d'autorisation

Trois couches qui se **combinent par ET**, jamais par OU : **[P]**

1. **Permission** (que puis-je faire ?) : `documents.read`, `documents.create`, `mail.register`, `workflow.approve`, `companies.import`, `admin.users`... portées par les rôles.
2. **Portée** (sur quoi ?) : `own`, `department` (les services dont je suis membre ou que le rôle vise), `all`.
3. **Habilitation de confidentialité** : un document de rang 3 n'est jamais visible par un profil habilité au rang 2, **quelle que soit** la permission générale. **[M]** « une permission générale ne doit pas contourner une restriction de confidentialité ».

Exception contrôlée : un utilisateur qui reçoit une **tâche de workflow** obtient un accès en lecture au document concerné (`document_access_grants`, raison `workflow`), mais **toujours plafonné par son habilitation**. Si un dossier confidentiel est affecté à quelqu'un qui n'est pas habilité, l'affectation est refusée. **[P]** **[D]** question 6.

Cumul : les permissions de plusieurs rôles s'additionnent ; la portée retenue est la plus large **pour une même permission** ; l'habilitation est une valeur unique par personne. **[P]**

### 5.3 Où sont vérifiés les droits

| Niveau | Mécanisme |
|---|---|
| Base de données | RLS sur chaque table exposée, via des fonctions `private.has_permission(code, department_id)` et `private.can_read_document(document_id)` |
| Fonctions SQL sensibles | Vérification explicite en début de fonction + écriture d'audit dans la même transaction |
| Serveur Next.js | Chaque Server Action / Route Handler revérifie avant d'agir (défense en profondeur), messages d'erreur propres |
| Interface | Masque les menus et boutons non autorisés (confort seulement, jamais une sécurité) |

Les rôles sont lus **en base** (`user_roles`), jamais dans `user_metadata`. **[M]** Un hook « custom access token » pourra ajouter les rôles au JWT plus tard pour la performance, en lecture seule. **[P]**

### 5.4 Sur les fonctions SECURITY DEFINER

Le cahier des charges demande de les éviter sans nécessité démontrée. **[M]** Elles sont pourtant nécessaires pour deux cas précis, que je documenterai et testerai :

1. Les fonctions d'aide RLS (`has_permission`, `can_read_document`) : sans elles, une politique sur `documents` qui lit `user_roles` déclenche la RLS de `user_roles`, ce qui crée récursions et lenteurs.
2. Les compteurs de numérotation (table non exposée).

Garde-fous systématiques : schéma `private` non exposé, `set search_path = ''`, `revoke execute from public, anon`, aucun paramètre qui permette de lire pour un autre utilisateur que `auth.uid()`, tests pgTAP dédiés, revue par un agent sécurité avant validation de la phase 2.

### 5.5 Matrice initiale (traduction de la proposition du mémoire)

| Profil | Permissions principales | Portée par défaut |
|---|---|---|
| Agent du courrier | `mail.register`, `documents.create`, `documents.update_metadata` (statut `registered` seulement), `workflow.forward` | Courrier non affecté + ce qu'il a enregistré |
| Agent de service | `documents.create`, `documents.read`, `workflow.take`, `workflow.comment`, `workflow.forward` | Son service |
| Chef de service | Agent de service + `workflow.approve`, `workflow.reject`, `workflow.assign`, `documents.update_metadata` | Son service |
| Direction générale | `documents.read`, `workflow.assign`, `workflow.approve`, `workflow.reject`, `workflow.instruct`, `dashboard.global` | Tous, plafonné par habilitation |
| Référent documentaire | `classification.manage`, `retention.manage`, `documents.read_metadata` | Tous (métadonnées, pas les fichiers) |
| Administrateur technique | `admin.users`, `admin.roles`, `admin.settings`, `audit.read` | Tous, **sans** lecture des fichiers par défaut |

Point d'attention : le mémoire donne à l'administrateur technique l'accès au journal mais pas aux contenus. Je respecte cette séparation : il gère les comptes mais ne lit pas les courriers confidentiels. **[M]**

---

## 6. Organisation des workflows

### 6.1 Moteur

- Les circuits sont **des données** (`workflows`, `workflow_steps`, `workflow_transitions`), pas du code dans les composants. **[M]**
- Une seule porte d'entrée : la fonction SQL `workflow_perform(task_id, action, comment, payload)` qui, dans une transaction :
  1. vérifie que l'utilisateur détient la tâche ou a le droit d'agir ;
  2. vérifie que la transition existe depuis l'étape courante et que la permission requise est détenue ;
  3. exige un commentaire si la transition le demande (refus, retour, demande de correction) ;
  4. ferme la tâche, crée la suivante, calcule l'échéance (`sla_hours`) ;
  5. met à jour le statut du document ;
  6. écrit `workflow_actions` (avant / après) et `audit_logs` ;
  7. crée les notifications.
- L'interface ne propose que les actions renvoyées par `workflow_available_actions(task_id)`. **[P]**
- Un circuit modifié devient une **nouvelle version** ; les dossiers en cours terminent sur l'ancienne. **[P]**

### 6.2 Circuit du courrier entrant (pilote) **[M]**

| # | Étape | Responsable | Actions possibles | Statut document |
|---|---|---|---|---|
| 1-3 | Réception, numérisation, indexation, numéro | Agent du courrier | Enregistrer, transmettre | `registered` |
| 4-5 | Direction générale : annotation, instruction | DG | Annoter, affecter à un service, classer sans suite | `in_progress` |
| 6 | Affectation au service | Chef du service désigné | Prendre, affecter à un agent, retourner à la DG | `in_progress` |
| 7-8 | Traitement, préparation de la réponse | Agent de service | Prendre, observer, joindre la réponse, mettre en attente, soumettre | `in_progress` |
| 9-10 | Validation, visa | Chef de service | Viser, demander correction, refuser avec motif | `pending_validation` |
| 11 | Signature | DG (ou délégataire) | Signer (attestation interne), retourner | `validated` |
| 12 | Envoi | Agent du courrier | Enregistrer la date et le mode d'envoi | `validated` |
| 13 | Archivage | Système | Clôture et archivage automatique | `closed` puis `archived` |

« Signer » enregistre la décision et l'identité du signataire ; ce n'est **pas** une signature électronique qualifiée. **[M]**

Les circuits du courrier sortant et du certificat d'origine suivent le même moteur, avec leurs propres étapes. **[D]** questions 4 et 5.

### 6.3 Délais

- `due_at` sur l'instance et sur chaque tâche, calculé depuis `sla_hours` de l'étape. Jours ouvrés et jours fériés gabonais dans une table `holidays` administrable. **[P]**
- Tâche `pg_cron` toutes les 15 minutes : notifications « échéance proche » (seuil paramétrable) et « en retard » à l'agent puis à son chef.
- Vues : dossiers en attente par utilisateur, par service, en retard, temps moyen par étape.

---

## 7. Stockage documentaire

- Un bucket **privé** `documents`, limite de taille et types MIME autorisés définis au niveau du bucket et rappelés par type de document. **[M]**
- Chemin : `{année}/{code_catégorie}/{document_id}/v{n}-{uuid court}.{ext}`, par exemple `2027/310/7f3c.../v1-a91b.pdf`. Le nom d'origine est gardé en base, jamais dans le chemin (pas d'accents, pas d'espaces, pas d'informations confidentielles visibles). **[M]** adapté.
- **Dépôt** : le serveur vérifie les droits et les métadonnées, crée le document en `draft`, puis fournit une URL de dépôt signée ; le navigateur envoie directement le fichier à Storage (évite la limite de taille des fonctions Vercel en production) ; le serveur confirme ensuite : contrôle du vrai type par les premiers octets, calcul de l'empreinte SHA-256, création de la version. **[P]**
- **Téléchargement** : route serveur `/api/documents/[id]/download` qui vérifie `can_read_document`, journalise si le document est sensible, puis redirige vers une URL signée de 60 secondes. **[M]**
- Politiques RLS sur `storage.objects` qui recalculent le droit à partir du `document_id` contenu dans le chemin : connaître le chemin ne suffit pas. **[M]**
- Versions : jamais d'écrasement ; une nouvelle version = un nouvel objet. **[M]**
- Doublons : l'empreinte SHA-256 permet de prévenir « ce fichier existe déjà sous CCAIMAG-2027-000120 ». **[P]**
- `lib/storage/adapter.js` expose `createUploadUrl`, `createDownloadUrl`, `remove`, `stat`, pour pouvoir brancher plus tard un stockage objet externe (S3, MinIO). **[M]**

---

## 8. Arborescence Next.js proposée

```
ccaimag-ged/
├─ app/
│  ├─ (auth)/
│  │  ├─ connexion/page.jsx
│  │  ├─ mot-de-passe/page.jsx
│  │  └─ invitation/page.jsx
│  ├─ (app)/
│  │  ├─ layout.jsx                 # barre latérale, barre supérieure, notifications
│  │  ├─ tableau-de-bord/page.jsx
│  │  ├─ documents/
│  │  │  ├─ page.jsx                # liste + recherche multicritère
│  │  │  ├─ nouveau/page.jsx
│  │  │  └─ [id]/page.jsx           # fiche, visionneuse, versions, historique
│  │  ├─ courriers/
│  │  │  ├─ entrants/{page.jsx, nouveau/, [id]/}
│  │  │  └─ sortants/{page.jsx, nouveau/, [id]/}
│  │  ├─ taches/page.jsx            # boîte de réception des tâches
│  │  ├─ circuits/[id]/page.jsx     # détail d'une instance de workflow
│  │  ├─ entreprises/
│  │  │  ├─ page.jsx
│  │  │  ├─ nouvelle/page.jsx
│  │  │  ├─ import/page.jsx
│  │  │  └─ [id]/{page.jsx, documents/, historique/, modifier/}
│  │  ├─ certificats/{page.jsx, nouvelle/, [id]/}
│  │  ├─ archives/page.jsx
│  │  ├─ notifications/page.jsx
│  │  └─ administration/
│  │     ├─ utilisateurs/  ├─ services/  ├─ roles/
│  │     ├─ classement/    ├─ types/     ├─ conservation/
│  │     ├─ modeles/       ├─ circuits/  ├─ parametres/
│  │     └─ journal/
│  ├─ api/
│  │  ├─ documents/[id]/download/route.js
│  │  └─ exports/[kind]/route.js
│  ├─ layout.jsx
│  └─ globals.css                   # Tailwind 4 + tokens de la charte
├─ components/
│  ├─ ui/        # Button, Input, Select, Table, Pagination, Badge, Modal, ConfirmDialog, EmptyState, Skeleton, Toast
│  ├─ layout/    # Sidebar, Topbar, UserMenu, NotificationBell, QuickSearch
│  └─ modules/   # composants propres à un module (documents/, mail/, companies/...)
├─ lib/
│  ├─ supabase/  # server.js, browser.js, admin.js (server-only), proxy.js
│  ├─ auth/      # getCurrentUser, requirePermission
│  ├─ services/  # documents.js, mail.js, workflow.js, companies.js, certificates.js, imports.js, audit.js
│  ├─ data/      # requêtes par entité
│  ├─ validation/
│  ├─ storage/adapter.js
│  └─ utils/
├─ proxy.js                         # ex middleware (Next 16), à confirmer dans la doc
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/                   # 0001_org.sql, 0002_rbac.sql, 0003_audit.sql ...
│  ├─ seed.sql
│  └─ tests/                        # pgTAP : rls_documents.test.sql, workflow.test.sql ...
├─ tests/                           # Vitest (services) + Playwright (parcours)
├─ docs/                            # architecture, database, permissions, workflows, modules, deployment, changelog
└─ PROJECT_STATUS.md
```

Noms de routes en français (ce que voient les agents), code en anglais (tables, fonctions). **[P]**

---

## 9. Difficultés techniques identifiées

1. **Complexité et performance des politiques RLS.** Trois couches combinées sur chaque ligne. Réponse : fonctions d'aide `stable`, index ciblés, appels enveloppés `(select auth.uid())`, tests de performance avec des volumes réalistes (100 000 documents).
2. **Numérotation sans collision ni trou excessif.** Compteur par (portée, année) incrémenté par `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` dans la même transaction que la création. Un numéro n'est attribué qu'à l'enregistrement définitif (pas au brouillon) pour éviter les trous. **[D]** question 2 sur la remise à zéro annuelle.
3. **Accès par workflow vs confidentialité.** Le cas « dossier confidentiel affecté à quelqu'un de non habilité » doit avoir une règle claire.
4. **Import du fichier consulaire.** Qualité inconnue du fichier réel : doublons, numéros manquants, dates en texte, provinces mal orthographiées. Le mode simulation et le rapport sont essentiels ; l'annulation se fait par lot (`batch_id`) grâce à `company_import_rows`.
5. **Génération PDF.** Courriers et certificats depuis des modèles, avec en-tête officiel, polices accentuées, mise en page fiable. `pdf-lib` côté serveur pour les certificats (positions fixes sur un fond officiel), HTML vers PDF pour les courriers si besoin d'un rendu riche (demande un navigateur sans tête, plus lourd).
6. **OCR.** Tesseract en français est gratuit mais lent et moyen sur des scans de mauvaise qualité ; il doit tourner hors de Next.js (conteneur dédié, file d'attente).
7. **Différence local / Vercel.** Limite de taille des requêtes et durée des fonctions sur Vercel : d'où le dépôt direct vers Storage et l'OCR hors Vercel.
8. **Sauvegardes 3-2-1.** Supabase seul ne suffit pas **[M]** : il faut un export planifié de la base (`pg_dump`) et des fichiers vers un support distinct et une copie hors site, plus des tests de restauration réguliers.
9. **Connexion Internet et électricité au Gabon.** Une institution à Libreville peut subir coupures et lenteurs : interface légère, pages rendues serveur, dépôts reprenables (envoi par morceaux) si possible. **[P]**
10. **Mise à jour de la CLI Supabase v2 vers v3.** Majeure : à faire en début de phase 1 après lecture des notes de version, avant toute migration.

---

## 10. Fonctionnalités qui nécessitent des services externes

| Besoin | Option locale / gratuite | Option externe | Moment |
|---|---|---|---|
| E-mails (invitations, alertes) | Mailpit en local (aucun envoi réel) | SMTP de la Chambre, Resend, Brevo | Production |
| OCR | Tesseract dans un conteneur Docker | Service cloud (Google Document AI, Azure, AWS Textract) : **question de souveraineté des données** | Phase 8 |
| Sauvegarde hors site | Disque externe + NAS | Stockage objet chez un autre fournisseur | Avant mise en production |
| Signature électronique qualifiée | Aucune | Prestataire certifié (à identifier selon le droit gabonais) | Hors périmètre initial |
| Système d'archivage électronique (SAE) | Aucune | Solution à choisir par l'institution | Préparation seulement |
| Hébergement | Docker local | Vercel + Supabase Cloud, ou hébergement local au Gabon | **[D]** question 12 |
| MFA | Intégrée à Supabase (TOTP) | SMS (fournisseur payant) | Phase 1 |

---

## 11. Découpage du développement en tâches concrètes

Chaque phase se termine par : tests, mise à jour de `docs/` et `PROJECT_STATUS.md`, revue par un agent distinct, puis ta validation.

**Phase 1, socle (≈ 2 à 3 jours de travail agent)**
1. Mise à jour de la CLI Supabase, `supabase init`, `config.toml` (auth sans inscription publique, mots de passe, MFA, Mailpit).
2. Projet Next.js 16 JavaScript, Tailwind 4, ESLint, alias `@/`.
3. Clients Supabase (serveur, navigateur, admin isolé `server-only`), `proxy.js` de session.
4. Pages connexion, mot de passe oublié, acceptation d'invitation, déconnexion.
5. Layout applicatif : barre latérale filtrée par permissions, barre supérieure, menu utilisateur, cloche (vide), recherche rapide (vide).
6. Bibliothèque UI de base et pages d'erreur / chargement / vide.
7. Migration minimale : `profiles`, `departments`, `roles`, `user_roles` + seed d'un utilisateur par profil.
8. Charte graphique institutionnelle **[D]** question 13.

**Phase 2, modèle de données et sécurité**
1. Migrations organisation, RBAC complet, habilitations, `app_settings`.
2. Audit : table append-only, triggers génériques, droits révoqués en UPDATE / DELETE.
3. Fonctions d'aide RLS + politiques sur chaque table.
4. Fonction de numérotation.
5. Tests pgTAP : un scénario par profil, tentatives d'élévation de privilège, contournement par confidentialité.
6. Revue sécurité dédiée.

**Phase 3, référentiel consulaire**: liste paginée et filtres, fiche à onglets (identité, contacts, activités, adhésions, documents, historique), création / modification avec historique, changement de statut motivé (radiation), import Excel/CSV en 10 étapes avec simulation et annulation par lot, export CSV des champs autorisés.

**Phase 4, socle GED**: plan de classement initial (29 sous-catégories du mémoire) en seed, types de documents et champs obligatoires, dépôt avec métadonnées, versions, fiche, visionneuse PDF (natif navigateur dans une iframe signée, ou pdf.js si besoin d'annotations), téléchargement signé et journalisé, recherche multicritère + plein texte sur les métadonnées, relations entre documents.

**Phase 5, courrier et workflows**: moteur générique, circuit du courrier entrant, courrier sortant avec modèles et PDF, boîte de tâches, délais et jours fériés, notifications internes + Realtime.

**Phase 6, certificats d'origine**: demande liée à l'entreprise avec instantané, pièces, circuit d'instruction et de visa, rejet motivé, certificat final rattaché à la fiche entreprise, génération PDF dès réception du modèle officiel.

**Phase 7, administration et pilotage**: écrans d'administration (utilisateurs, services, rôles, classement, types, modèles, circuits, paramètres), tableaux de bord par profil, statistiques filtrables, consultation du journal d'audit.

**Phase 8, archivage et OCR**: règles de conservation, échéances, gel pour litige, revue de destruction à double validation, conteneur OCR et file d'attente, recherche dans le texte extrait, format d'export vers un SAE.

**Phase 9, tests et production**: campagne de tests complète, test de restauration documenté, Dockerfile de l'application, guide utilisateur et documentation technique.

---

## 12. Questions qui nécessitent une décision

Les plus bloquantes en premier.

1. **Fichier consulaire réel** : peux-tu obtenir le fichier Excel actuel (ou au moins ses en-têtes de colonnes et quelques lignes anonymisées) ? Les champs de la fiche entreprise en dépendent.
2. **Format des numéros** : `CCAIMAG-2027-000154` remis à zéro chaque année ? Un compteur unique pour tous les documents, ou des séries distinctes (courrier entrant `CE-2027-...`, sortant `CS-2027-...`, certificat `CO-2027-...`) ?
3. **Numéro consulaire** : existe-t-il déjà un format officiel ? Faut-il reprendre les numéros existants tels quels ?
4. **Circuit du courrier sortant** : qui rédige, qui vise, qui signe ? Un seul niveau de visa ou plusieurs (chef de service puis DG) ?
5. **Certificat d'origine** : qui instruit, qui vise, qui signe ? Pièces justificatives exigées ? Modèle officiel disponible ? (Je n'invente aucune règle de délivrance.)
6. **Niveaux de confidentialité** : combien et lesquels (proposition : Interne, Restreint, Confidentiel, Secret) ? Que faire quand un dossier confidentiel doit être traité par une personne non habilitée ?
7. **Liste des services** de la Chambre (noms, codes, responsables) pour le jeu de démonstration et l'organigramme initial.
8. **Durées de conservation** : on les charge comme « proposition non validée », clairement marquées, en attendant la validation de la direction ?
9. **MFA** : obligatoire pour qui ?
10. **Délégation** : un chef absent peut-il déléguer ses validations (intérim) ? Je le recommande, sinon les circuits se bloquent pendant les congés.
11. **Jours ouvrés** : les délais se comptent-ils en jours ouvrés avec les jours fériés gabonais ?
12. **Hébergement final** : Vercel + Supabase Cloud comme prévu, ou un hébergement au Gabon / sur serveur de la Chambre pour des raisons de souveraineté des données ? Cela change le choix de l'OCR et de la sauvegarde.
13. **Identité visuelle** : logo et couleurs officielles de la CCAIMAG disponibles ? Sinon je propose une charte sobre provisoire (bleu institutionnel, gris neutres) et sans logo.
14. **Docker** : la pile Supabase tourne dans Docker via la CLI ; l'application Next.js en `npm run dev` sur la machine pour la rapidité, et conteneurisée seulement en phase 9. Ça te convient, ou tu veux aussi l'application dans Docker dès maintenant ?
15. **Courrier électronique entrant** : à terme, les courriers reçus par e-mail doivent-ils entrer dans la GED (boîte dédiée) ? À prévoir dans le modèle dès maintenant, à développer plus tard.

---

## Récapitulatif : apports par rapport au mémoire **[P]**

- Le courrier est un document enrichi : droits, recherche, versions et conservation communs.
- Instantané de l'entreprise dans chaque demande de certificat.
- Accès temporaire par tâche de workflow, toujours plafonné par l'habilitation.
- Empreinte SHA-256 pour détecter les doublons de fichiers.
- Versionnage des circuits : modifier un circuit n'affecte pas les dossiers en cours.
- Gestion des adhésions annuelles dans le référentiel.
- Délégation / intérim (à valider).
- Revue de destruction à double validation.
- Import consulaire annulable par lot, ligne par ligne.
- Interface pensée pour des connexions lentes ou instables.
