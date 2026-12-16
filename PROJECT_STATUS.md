# État du projet CCAIMAG GED

Mis à jour le 17/12/2026. Tout tourne en local (Docker), rien n'est en ligne.

## Phases

| Phase | État |
|---|---|
| 0. Audit et conception | Terminée, validée |
| 1. Socle technique | Terminée, validée |
| 2. Modèle de données et sécurité | Terminée, validée |
| 3. Référentiel consulaire | Terminée, en attente de validation |
| 4 à 9 | À faire |

## Opérationnel

- Connexion, déconnexion, mot de passe oublié, lien d'invitation ou de réinitialisation, choix du mot de passe (règles : 10 caractères, minuscule, majuscule, chiffre).
- Refus des comptes désactivés, inscription publique fermée.
- Navigation filtrée par permissions, contrôle d'accès revérifié sur chaque page.
- Rôles et permissions en base avec RLS, 18 tests pgTAP, relecture de sécurité faite (4 points corrigés).
- Interface : style des références (barre latérale claire repliable, panneau blanc, fil d'Ariane), vérifiée à 1440 px et sur mobile.
- Tableau de bord minimal (rattachement, rôles, compteurs réels pour la DG), page Mon compte.

## Livré en phase 2

- Journal d'audit inaltérable, connexions et échecs journalisés.
- Niveaux de confidentialité (provisoires), habilitations, paramètres généraux.
- Droits par service et plafond de confidentialité (fonctions prêtes pour les données métier).
- Numérotation sans collision (séries provisoires).
- Double authentification, exigée par la base pour qui l'a activée.
- Relecture de sécurité faite, points élevés et moyens corrigés.
- Logo officiel et couleurs du logo intégrés.
- 66 tests pgTAP.

## Livré en phase 3

- Mode clair et mode sombre partout (Clair, Sombre, Auto).
- Référentiel consulaire : liste, recherche sans accents, filtres, fiche à onglets, création, modification, historique lisible.
- Statut motivé (suspension, radiation, réactivation) avec droit dédié.
- Contacts, activités, adhésions annuelles.
- Import Excel (.xlsx) ou CSV en étapes : dépôt archivé, correspondance automatique des colonnes, simulation, import sur confirmation, rapport, annulation par lot qui conserve les retouches.
- Export CSV tracé.
- 120 tests pgTAP, tests du moteur d'import (`npm test`), relecture de sécurité faite (1 point élevé, 3 moyens, 4 faibles : tous corrigés sauf l'export, documenté comme limite).

## En attente de décisions de la Chambre

- Niveaux de confidentialité définitifs (question 6), format des numéros (question 2), rôles soumis à la double authentification obligatoire (question 9).
- **Fichier consulaire réel** (question 1) : les champs de la fiche et la correspondance automatique de l'import restent une proposition tant qu'il n'est pas fourni (en-têtes et quelques lignes anonymisées suffisent).
- Format du numéro consulaire pour les nouvelles entreprises (question 3) : `CONS-AAAA-NNNNNN` provisoire.
- Listes des statuts, formes juridiques, secteurs et activités ; montants d'adhésion (aucun barème dans l'application) ; champs autorisés à l'export ; rôles « agent » et « responsable du fichier consulaire ».

## À traiter en phase 4 (points de la relecture de la phase 2, liés aux documents)

- Plafond de confidentialité aussi sur le journal d'audit quand il contiendra des documents.
- Ne jamais laisser le client fixer le responsable d'un dossier (rempli par déclencheur).
- Double authentification obligatoire par rôle dès que la Chambre aura décidé (paramètre prêt).

## Prochaine phase

Phase 4, gestion documentaire (dépôt, classement, versions, confidentialité, recherche). L'onglet Documents de la fiche entreprise y sera relié par le numéro consulaire.

## Problèmes connus

- Aucun bloquant.
- Import : l'ancien format Excel (.xls) n'est pas lu ; l'agent l'enregistre en .xlsx ou en CSV depuis Excel (message affiché au dépôt).
- Le lien d'un e-mail déjà utilisé, ouvert par un agent déjà connecté, le ramène simplement au tableau de bord.

## Décisions techniques

- CLI Supabase 3.6 installée dans le projet (`npx supabase`), la CLI globale v2 reste intacte pour les autres projets.
- Ports dédiés : app 3010, Supabase 563xx.
- Next 16 avec Cache Components : chaque page met son contenu dépendant de la session dans un `<Suspense>`.
- Liens d'e-mail en `token_hash` vers `/auth/confirm` (fonctionne en rendu serveur).
- Lecture Excel côté serveur avec `read-excel-file` 9.3.28 (MIT), version figée ; première feuille, nombres gardés tels qu'écrits (NIF, téléphones).
- Services et numérotation provisoires en attendant les réponses de la Chambre (questions de la phase 0, section 12).
