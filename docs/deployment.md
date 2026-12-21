# Déploiement et exploitation

## Local (seul environnement actif)

Prérequis : Docker démarré, Node 20 ou plus.

```bash
npm install
npm run db:start      # Supabase dans Docker (ports 563xx)
npx supabase status   # copier PUBLISHABLE_KEY et SECRET_KEY dans .env.local (voir .env.example)
npm run dev           # http://localhost:3010
```

Comptes de démonstration : en tête de `supabase/seed.sql`. E-mails (invitation, mot de passe oublié) : Mailpit sur http://127.0.0.1:56324, rien n'est envoyé réellement.

Après une modification de `supabase/config.jsonc` ou des modèles d'e-mails : `npx supabase stop && npm run db:start` (les données sont conservées).

## Lecture du texte des fichiers (recherche plein texte)

Programme local, côté serveur uniquement (clé secrète de `.env.local`) :

```bash
npm run extraction            # tourne en continu, reprend la file toutes les 30 s
npm run extraction -- --once  # traite la file une fois puis s'arrête
```

- PDF : `pdftotext` (Poppler). Un PDF scanné, sans texte, passe en « OCR requis ».
- Word, Excel, PowerPoint, OpenDocument : texte lu dans le fichier (`unzip`).
- Images et scans : OCR avec Tesseract (français et anglais, 30 pages au plus). Sans Tesseract, ils restent « en attente d'OCR » et sont lus au passage suivant.
- En local, Tesseract tourne dans Docker (Homebrew ne le fournit plus prêt à l'emploi sur les Mac Intel) : construire l'image une fois avec `npm run ocr:image` (`docker/ocr/Dockerfile`, Ubuntu 24.04, Tesseract 5.3 avec `fra` et `eng`). `npm run extraction` passe alors par `scripts/tesseract-docker.sh`, qui monte le dossier temporaire du système en lecture seule. Sur un serveur Linux, installer les paquets `tesseract-ocr`, `tesseract-ocr-fra`, `tesseract-ocr-eng` et `poppler-utils`, puis indiquer `TESSERACT_PATH=tesseract`.
- Trois échecs de suite : le fichier passe en « lecture impossible », visible sur sa fiche.

## Export vers un SAE

`/archives/export`, en POST depuis l'application seulement (bouton « Exporter vers un SAE » de l'onglet Archivés) produit un paquet ZIP au format BagIt (RFC 8493) : `bagit.txt`, `bag-info.txt`, manifestes SHA-256, `data/inventaire.csv`, et pour chaque document `metadonnees.json` et ses fichiers. 100 documents et 500 Mo au plus par paquet. Chaque empreinte est revérifiée ; un fichier altéré arrête l'export. Le choix du SAE et son format d'import restent à décider par la Chambre.

## Conteneurs, sauvegardes, recette et production

Voir `docs/exploitation.md` : images Docker, simulation locale de la production (`docker compose --env-file .env.local up --build`), mise en ligne d'un environnement, sauvegardes (`npm run sauvegarde`) et test de restauration (`npm run restauration:test`). Rien n'est mis en ligne pour l'instant.
