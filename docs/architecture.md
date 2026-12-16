# Architecture

Référence détaillée : [00-analyse-et-architecture.md](00-analyse-et-architecture.md) (phase 0, validée le 15/12/2026).

## Pile

| Élément | Version | Rôle |
|---|---|---|
| Next.js | 16.5 (App Router, JavaScript uniquement) | Interface et serveur |
| React | 19.3 | |
| Tailwind CSS | 4.3 | Styles (thème dans `app/globals.css`) |
| @supabase/ssr | 0.12 | Session par cookies côté serveur |
| @supabase/supabase-js | 2.120 | Client Supabase |
| zod | 4 | Validation centralisée (`lib/validation`) |
| Supabase CLI | 3.6, installée dans le projet (`npx supabase`) | Pile locale Docker |

La CLI globale de la machine (v2) n'est pas utilisée ni modifiée : d'autres projets en dépendent.

## Couches

```
app/            pages et layouts (Server Components par défaut)
components/     ui/ (génériques), layout/ (cadre de l'application)
lib/supabase/   clients : server.js (cookies, RLS), browser.js, admin.js (clé secrète, server-only), proxy.js
lib/auth/       contexte de session et contrôle d'accès (getSessionContext, can, requireUser)
lib/services/   logique métier et Server Actions (aucun JSX)
lib/data/       requêtes Supabase en lecture
lib/validation/ schémas zod
proxy.js        rafraîchissement de session, redirection vers /connexion
supabase/       config.jsonc, migrations, seed.sql, tests pgTAP, modèles d'e-mails
```

## Principes appliqués

- Toute lecture passe par le client lié aux cookies : la RLS s'applique toujours.
- La clé secrète n'existe que dans `lib/supabase/admin.js`, protégé par `server-only` (la compilation échoue si un composant navigateur l'importe). Pas encore utilisée en phase 1.
- Identité vérifiée par `supabase.auth.getClaims()` (signature du jeton vérifiée), jamais par `getSession()`.
- Next 16 « Cache Components » est activé : toute page qui lit la session place son contenu dans un `<Suspense>` à son propre niveau (exigence des navigations instantanées), et le client serveur appelle `await io()` avant toute lecture.

## Ports locaux

Choisis pour ne pas entrer en conflit avec les autres projets Supabase de la machine (543xx, 553xx).

| Service | Port |
|---|---|
| Application Next.js | 3010 |
| API Supabase | 56321 |
| Postgres | 56322 |
| Studio | 56323 |
| Mailpit (e-mails locaux) | 56324 |
