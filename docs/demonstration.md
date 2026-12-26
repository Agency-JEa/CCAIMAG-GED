# Démonstration en ligne

## La maquette (version publiée)

Site statique, sans base de données ni serveur : les vrais écrans du poste « Base de données et adhésions », avec des données fictives gardées dans le navigateur de la personne (IndexedDB). Chaque navigateur a sa propre copie ; rien ne part sur Internet.

- Connexion : `marie.ovangue@ccaimag.test`, mot de passe dans `maquette/identifiants.js`. Identifiants fictifs, ils ne protègent rien.
- Tout fonctionne : adhésion (brouillon, enregistrement, scans, paiement, impression, abandon, réinscription), fiches, contacts, activités, import Excel avec simulation et annulation, exports Excel et CSV, envoi groupé simulé, WhatsApp et e-mail simulés (écran « Envoyer », rien ne part), dépôt et aperçu de documents.
- Bouton « Réinitialiser » dans le bandeau : retour aux données de départ, dates ramenées au jour même.
- Les autres postes (courrier, archives, certificats, administration) ne sont pas dans la maquette.

### Construire et voir en local

```bash
npm run maquette:build
```

```bash
npm run maquette:voir
```

Puis http://localhost:3014. `maquette/preparer.mjs` copie les écrans de l'application dans `maquette/genere/` (ignoré par Git) et y remplace ce qui parle au serveur. Les données de départ (`maquette/maquette/donnees.json`, `maquette/public/pieces/`) viennent de la base de démonstration locale :

```bash
npm run maquette:donnees
```

### Publier (Vercel)

`vercel.json` construit la maquette : « Add New > Project », choisir le dépôt, « Deploy ». Aucune variable d'environnement.

## Version avec base Supabase (non publiée)

Site publié avec des données fictives, pour le jury puis la Chambre. Rien ici ne sert à la production (voir `exploitation.md`).

## Ce que voit la personne

- Page de connexion simple : adresse et mot de passe. Un seul compte ouvert, « Base de données et adhésions » : `marie.ovangue@ccaimag.test` (adresse fictive, elle ne reçoit rien).
- Le mot de passe est celui de `DEMO_MOT_DE_PASSE`. En local : fichier `.env.demo.local`, à la racine du projet.
- Les autres comptes peuplent les courriers et les circuits. Personne ne connaît leur mot de passe.
- Bouton « Réinitialiser » en haut de l'écran, et remise à zéro chaque nuit vers 3 h (heure de Libreville).
- Aucun e-mail ne part. WhatsApp s'ouvre vraiment, avec des numéros inventés : ne pas envoyer.

## 1. Créer la base (Supabase)

1. supabase.com, « New project », nom `ccaimag-demo`, région Paris (eu-west-3). Notez le mot de passe de la base. Ce projet ne sert qu'à la démonstration : son contenu est effacé chaque nuit.
2. Authentication > Sign In / Providers : « Allow new users to sign up » désactivé. Email > « Confirm email » activé.
3. Authentication > Multi-Factor : TOTP désactivé.

## 2. Remplir les réglages

```bash
cp .env.demo-en-ligne.example .env.demo-en-ligne.local
```

Le fichier explique où trouver chaque valeur. Il reste sur le Mac, Git l'ignore. L'adresse du site est `https://NOM.vercel.app`, NOM étant le nom que vous donnerez au projet Vercel.

## 3. Préparer la base

```bash
npm run demo:en-ligne
```

La commande contrôle la base, crée les tables et charge les données. Depuis le Gabon, comptez une dizaine de minutes (estimation). Elle se relance sans danger et refuse une base qui contient autre chose. Ce qui reste à régler dans Supabase est affiché à la fin.

## 4. Envoyer le code sur GitHub

Créez un dépôt **privé** et vide, puis remplacez l'adresse :

```bash
git add -A
```

```bash
git commit -m "feat: adhésions, messages, scans et démonstration en ligne"
```

```bash
git remote add agence https://github.com/COMPTE/ccaimag-ged.git
```

```bash
git push -u agence main
```

## 5. Publier (Vercel)

1. « Add New > Project », choisissez le dépôt et le nom prévu à l'étape 2.
2. Environment Variables : collez tout le contenu de `.env.demo-en-ligne.local`, pour « Production » seulement.
3. « Deploy ». Si l'adresse obtenue diffère de `NEXT_PUBLIC_SITE_URL`, corrigez la variable et redéployez.

Pour cette version, remettre dans `vercel.json` le cadre Next.js et la tâche de nuit : `"framework": "nextjs"`, `"regions": ["cdg1"]`, `"crons": [{ "path": "/api/demo/reinitialiser", "schedule": "0 2 * * *" }]`, sans `buildCommand`, `outputDirectory` ni `rewrites`.

Offre gratuite de Vercel : usage non commercial, et pas de dépôt privé appartenant à une organisation GitHub. Avec un dépôt d'organisation, il faut l'offre Pro, ou placer le dépôt sur un compte personnel.

## 6. Vérifier avant de présenter

- `https://NOM.vercel.app/sante` affiche `"statut":"ok"`.
- Connexion, une adhésion avec un scan, une réinscription, un envoi groupé simulé.
- « Réinitialiser » juste avant de commencer.

## Limites de la version en ligne

- Import Excel : 4 Mo au maximum (limite d'envoi de Vercel), 20 Mo ailleurs. Les scans ne sont pas concernés, ils vont directement au stockage.
- La recherche dans le texte des fichiers déposés ne fonctionne pas : le programme de lecture ne tourne pas sur Vercel.
- Un projet Supabase gratuit peu utilisé pendant 7 jours est mis en pause. La remise à zéro de nuit crée de l'activité ; vérifiez quand même la veille.
