# Modules

| Module | Route | Phase | État |
|---|---|---|---|
| Connexion, mot de passe, invitation | `/connexion`, `/mot-de-passe-oublie`, `/nouveau-mot-de-passe`, `/auth/confirm` | 1 | Opérationnel |
| Tableau de bord | `/tableau-de-bord` | 1 puis 7 | Rattachement et rôles ; compteurs agents / services pour la DG |
| Mon compte | `/mon-compte` | 1 | Identité, droits, changement de mot de passe, double authentification |
| Apparence | Barre supérieure, menu du compte | 3 | Mode clair, mode sombre, Auto |
| Référentiel consulaire (onglet Documents relié en phase 4) | `/entreprises`, `/entreprises/[id]`, `/entreprises/nouvelle`, `/entreprises/import`, `/entreprises/export` | 3 | Opérationnel (champs provisoires en attendant le fichier réel) |
| Gestion documentaire | `/documents`, `/documents/nouveau`, `/documents/[id]`, `/documents/[id]/modifier`, `/documents/[id]/fichier`, `/documents/classement` | 4 | Opérationnel (plan de classement et types provisoires) |
| Courriers, circuits, notifications | `/courriers/*`, `/taches`, `/notifications` | 5 | Page réservée |
| Certificats d'origine | `/certificats` | 6 | Page réservée |
| Administration | `/administration` | 7 | Page réservée |
| Archives | `/archives` | 8 | Page réservée |

« Page réservée » : l'accès est déjà contrôlé par les permissions, la page indique la phase de livraison.
