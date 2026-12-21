#!/bin/sh
# Remplace la commande `tesseract` par l'image Docker ccaimag-ocr.
# Le dossier temporaire du système est monté au même chemin, pour que les
# fichiers passés par le worker d'extraction soient visibles dans le conteneur.
# Construire l'image une fois : npm run ocr:image
TMP="$(node -p 'require("os").tmpdir()')"
exec docker run --rm -v "$TMP:$TMP:ro" ccaimag-ocr "$@"
