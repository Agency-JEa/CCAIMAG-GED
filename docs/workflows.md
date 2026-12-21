# Circuits de validation

Livrés en phase 5 (migration `20261219000100_courrier_circuits.sql`). Conception : analyse de phase 0, section 6.

## Principes

- Un courrier est un document de la GED enrichi d'une ligne `mail_incoming` ou `mail_outgoing` : droits, versions, recherche et journal restent ceux de la GED.
- Les circuits sont des **données** (`workflows`, `workflow_steps`, `workflow_transitions`), versionnées : un dossier termine sur la version du circuit avec laquelle il a commencé. Les modifier passera par l'administration (phase 7) ; aucune écriture par l'API aujourd'hui.
- Une seule porte pour faire avancer un dossier : `public.workflow_perform(tâche, action, motif, choix)`. Dans une seule transaction elle verrouille la tâche, vérifie que l'agent peut la tenir, son droit et le motif, traite le choix (service, agent, envoi), ferme la tâche, crée la suivante avec son échéance, met à jour le statut du document, écrit la trace (`workflow_actions`, journal d'audit au niveau du document) et notifie.
- Une tâche donne accès en lecture au document à ceux qui peuvent la tenir et à ceux qui l'ont tenue, **toujours plafonné par l'habilitation**. Une affectation à quelqu'un qui n'est pas habilité au niveau du document est refusée ; une étape que personne d'habilité ne peut tenir aussi.
- L'étape où le dossier se modifie (rédaction, traitement) ouvre à son titulaire l'ajout de versions et la correction des métadonnées.

## Qui tient une tâche

| Mode | Règle |
|---|---|
| `pool` (file de service) | agents actifs détenant la permission de l'étape par un rôle donné pour ce service, ou par un rôle général et l'appartenance au service. La portée « tous » ne fait pas entrer la Direction générale dans les files des services. Un agent peut « prendre en charge » une tâche de file : elle n'est plus proposée à ses collègues. |
| `chosen_user` | l'agent désigné par l'action (ou, au retour pour correction, celui qui a tenu l'étape la dernière fois). Il doit appartenir au service responsable du dossier. |
| `initiator` | l'auteur du dossier. |

## Courrier entrant (`courrier_entrant`, version 1, proposition à valider)

| Étape | Tenue par | Délai | Actions |
|---|---|---|---|
| Annotation par la Direction générale | file DG, `workflow.instruct` | 1 jour ouvré | Affecter à un service (`workflow.assign`) · Classer sans suite (motif) |
| Répartition par le chef de service | file du service, `workflow.assign` | 1 jour | Confier à un agent · Traiter moi-même · Retourner à la DG (motif) |
| Traitement | agent désigné | 5 jours, ou la date de réponse attendue si plus proche | Soumettre au visa · Retourner au chef (motif) |
| Visa du chef de service | file du service, `workflow.approve` | 2 jours | Viser et clore · Demander une correction (motif, retour au même agent) |

Le numéro CE est attribué quand le fichier est contrôlé, et le circuit démarre au même moment. La réponse est un courrier sortant à part, lié au courrier reçu (« Préparer la réponse »).

## Courrier sortant (`courrier_sortant`, version 1, proposition à valider)

| Étape | Tenue par | Délai | Actions |
|---|---|---|---|
| Rédaction | auteur | 3 jours | Soumettre au visa |
| Visa du chef de service | file du service, `workflow.approve` | 2 jours | Viser · Demander une correction · Refuser (`workflow.reject`, motif) |
| Signature de la Direction générale | file DG, `workflow.approve` | 2 jours | Signer · Demander une correction · Refuser |
| Envoi par le bureau du courrier | file COUR, `workflow.tasks` | 1 jour | Enregistrer l'envoi (date, mode) |

Le numéro CS est attribué à l'enregistrement. La signature enregistre le signataire et l'heure ; les modèles de lettre et la génération du PDF attendent le papier à en-tête officiel.

## Certificat d'origine (`certificat_origine`, version 1, proposition à valider)

Aucune règle de délivrance n'est inventée : qui instruit, qui vise, qui signe, les pièces exigées et le modèle officiel restent à fixer par la Chambre (question 5 de la phase 0). Le circuit ci-dessous est une proposition, modifiable en données sans toucher au code.

| Étape | Qui la tient | Gestes | Statut du document |
|---|---|---|---|
| Instruction de la demande | File du service instructeur (`certificates.instruct`), modifie la demande et ses pièces | Soumettre au visa ; rejeter (motif obligatoire) | En traitement |
| Visa du chef de service | Chef du service (`workflow.approve`) | Viser ; renvoyer à l'instruction (motif) ; rejeter (motif) | En attente de validation |
| Signature de la Direction générale | Direction générale (`workflow.approve`) | Signer et délivrer : numéro `CO-AAAA-NNNNNN` attribué par la base, signataire et date enregistrés ; renvoyer ; rejeter | En attente de validation |
| Remise au demandeur | File du service instructeur | Enregistrer la remise (date, personne qui retire, préremplie avec le représentant légal) | Validé, puis clos |

- Le numéro de certificat n'existe qu'une fois signé : une demande rejetée n'en consomme pas.
- Après l'instruction, la demande, ses marchandises et ses pièces sont figées ; un certificat signé ne se modifie plus.
- Les pièces sont des documents de la GED rattachés à la demande (facture, colisage, transport, justificatif d'origine, autre). Aucune n'est exigée par l'application tant que la Chambre n'a pas fixé la liste.
- L'entreprise est copiée dans la demande au moment du dépôt (dénomination, numéro consulaire, représentant légal) : le certificat garde ce qui était vrai ce jour-là. Une entreprise non active est signalée, sans blocage (aucune règle inventée).

## Gestes communs

Prendre en charge, rendre au service, annoter (`workflow.instruct`, mis en avant dans la trace), ajouter une observation.

## Statut du document

`in_progress` pendant l'annotation, la répartition, le traitement et la rédaction ; `pending_validation` au visa et à la signature ; `validated` à l'envoi ; `closed` à la fin (terminé, classé ou refusé).

## Échéances et alertes

- Jours ouvrés : samedi, dimanche et jours de la table `holidays` exclus, échéance à 17 h (heure de Libreville, paramètre `circuits.heure_echeance`).
- Jours fériés : les fêtes fixes 2026 et 2027 sont saisies comme proposition ; les fêtes mobiles (lundi de Pâques, Ascension, Pentecôte, Aïd) sont à ajouter chaque année par l'administration.
- `public.notify_task_deadlines()`, planifiée toutes les 15 minutes (pg_cron, tâche `ccaimag-echeances`) : « échéance proche » aux titulaires possibles (paramètre `circuits.alerte_echeance_heures`, 24 h), « en retard » aux titulaires et aux responsables du service.

## Notifications

Table `notifications` (chacun ne lit que les siennes, seule la date de lecture se modifie), publiée en temps réel : la cloche du bandeau se met à jour sans recharger, et la boîte de tâches se rafraîchit à l'arrivée d'un dossier.

## Reporté

- Délégation et intérim (question 10 de la phase 0).
- Modèles de courrier et PDF (en attente du papier à en-tête) ; PDF du certificat d'origine (en attente du modèle officiel).
- Courrier reçu par messagerie électronique.
- Écran d'administration des circuits (phase 7).
