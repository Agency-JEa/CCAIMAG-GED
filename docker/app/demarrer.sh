#!/bin/sh
# Démarrage de l'application dans son conteneur.
# RELAIS_LOCAL (simulation sur le poste seulement) : ports de Supabase local à relayer,
# pour que l'adresse http://127.0.0.1:56321 soit la même dans le navigateur et dans le conteneur.
set -e
if [ -n "$RELAIS_LOCAL" ]; then
  # Jamais en recette ni en production : une adresse Supabase en https interdit le relais.
  case "$NEXT_PUBLIC_SUPABASE_URL" in
    https://*) echo "RELAIS_LOCAL est interdit avec une adresse Supabase en https." >&2; exit 1 ;;
  esac
  node relais-local.mjs &
fi
exec node server.js
