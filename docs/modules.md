# Modules

| Module | Route | Phase | État |
|---|---|---|---|
| Connexion, mot de passe, invitation | `/connexion`, `/mot-de-passe-oublie`, `/nouveau-mot-de-passe`, `/auth/confirm` | 1 | Opérationnel |
| Tableau de bord | `/tableau-de-bord` | 7 | Indicateurs par profil et par période, graphiques, activité par service (DG), mes tâches |
| Mon compte | `/mon-compte` | 1 | Identité, droits, changement de mot de passe, double authentification |
| Apparence | Barre supérieure, menu du compte | 3 | Mode clair, mode sombre, Auto |
| Référentiel consulaire (onglet Documents relié en phase 4) | `/entreprises`, `/entreprises/[id]`, `/entreprises/nouvelle`, `/entreprises/import`, `/entreprises/export` | 3 | Opérationnel (champs provisoires en attendant le fichier réel) |
| Gestion documentaire | `/documents`, `/documents/nouveau`, `/documents/[id]`, `/documents/[id]/modifier`, `/documents/[id]/fichier`, `/documents/classement` | 4 | Opérationnel (plan de classement et types provisoires) |
| Courrier entrant et sortant | `/courriers/entrants`, `/courriers/entrants/nouveau`, `/courriers/sortants`, `/courriers/sortants/nouveau?reponse=`, fiche et circuit sur `/documents/[id]` | 5 | Opérationnel (circuits proposés, modèles de lettre en attente du papier à en-tête) |
| Circuits de validation (boîte de tâches) | `/taches` | 5 | Opérationnel |
| Notifications | `/notifications`, cloche du bandeau en temps réel | 5 | Opérationnel |
| Certificats d'origine | `/certificats`, `/certificats/nouvelle?entreprise=`, fiche, pièces et circuit sur `/documents/[id]` | 6 | Opérationnel (circuit, pièces et champs proposés ; PDF du certificat en attente du modèle officiel) |
| Administration | `/administration` | 7 | Agents, services, rôles, circuits, paramètres et jours fériés, journal d'audit |
| Archives et conservation | `/archives` (à verser, archivés, échéances, revues, gels, registre), `/archives/regles`, `/archives/export`, carte Conservation sur `/documents/[id]` | 8 | Opérationnel (durées et sorts finals proposés, à valider par la Chambre) |
| Adhésions | `/adhesions`, `/adhesions/nouvelle`, `/adhesions/[id]`, `/adhesions/[id]/imprimer`, `/adhesions/bareme` | 10 | Opérationnel (barème et rattachement du poste à confirmer) |
| Messages aux entreprises | `/messages`, `/messages/nouveau`, `/messages/[id]`, bouton « Écrire » sur les fiches | 10 | WhatsApp opérationnel ; e-mails groupés dès que le domaine d'envoi est réglé |
| Contrôle de santé | `/sante` (public) | 9 | 200 si application, authentification et API répondent, 503 sinon |

Lecture du texte des fichiers : programme local `npm run extraction` (voir `docs/deployment.md`). La recherche de la GED trouve aussi les mots du texte, pour qui peut lire le fichier.
