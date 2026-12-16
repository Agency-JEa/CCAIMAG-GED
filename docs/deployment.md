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

## Recette et production

Non configurées. Rien n'est mis en ligne pour l'instant. À préparer en phase 9 : projets Supabase distincts, variables Vercel, stratégie de sauvegarde 3-2-1 et tests de restauration.
