# Boîte Éphémère

Application SaaS en français pour générer des adresses e-mail temporaires réelles, recevoir les messages (notamment les codes OTP) et appliquer un quota gratuit côté serveur.

## Offre gratuite

- 3 adresses temporaires
- 10 messages reçus au total, partagés entre ces adresses
- Détection et copie des codes de vérification

L'offre gratuite s'ouvre après connexion. Les visiteurs peuvent créer un compte avec leur e-mail, ou continuer avec Google lorsque les identifiants Google sont configurés.

L'offre Pro (adresses et messages illimités, conservation prolongée, domaines personnalisés) se paie via FedaPay : Mobile Money MTN, Moov, Celtiis, ou carte.

Un compte administrateur ouvre `/admin` pour voir les comptes, passer un utilisateur en Pro, activer le mode bêta, désactiver un compte ou réinitialiser une boîte. Le compte bêta ouvre un espace simple pour générer une adresse et regarder arriver les messages, avec 8 adresses et 40 messages.

## Architecture

- Next.js App Router, compatible Vercel (fonctions serverless Node.js)
- Fournisseur d'e-mail interchangeable (`src/lib/email`) : [mail.tm](https://mail.tm) aujourd'hui, [Guerrilla Mail](https://www.guerrillamail.com) en secours, SMTP / domaine personnalisé plus tard
- Stockage via une couche unique (`src/lib/db.ts`) :
  - en local : PGlite dans `.pglite/`
  - en production (Vercel, Grok Build, autre hébergeur serverless) : Postgres

Les quotas, sessions et réservations Pro doivent survivre aux redémarrages. Un fichier SQLite ou PGlite local ne convient pas sur Vercel : le système de fichiers est éphémère.

## Développement local

```bash
npm install
npm run dev
```

Aucune base externe n'est requise en local. L'application crée `.pglite/` automatiquement.

## Déploiement Vercel

1. Poussez ce dépôt sur GitHub, puis importez-le dans Vercel.
2. Créez une base Postgres (Vercel Postgres, Neon, Supabase, etc.).
3. Ajoutez l'une de ces variables d'environnement au projet Vercel :
   - `DATABASE_URL` (recommandé)
   - ou `POSTGRES_URL` / `POSTGRES_PRISMA_URL`
   - pour les migrations : `DATABASE_URL_UNPOOLED` ou `POSTGRES_URL_NON_POOLING` si votre fournisseur les expose
4. Laissez la commande de build par défaut : `npm run build`. Elle compile Next.js puis applique `migrations/*.sql`.
5. Associez votre domaine dans Vercel.

Sans `DATABASE_URL` (ou équivalent Postgres), l'application refuse de démarrer en production serverless afin de ne pas contourner les quotas.

`mail.tm` et Guerrilla Mail ne demandent pas de clé API. Aucun secret n'est nécessaire pour la réception actuelle.

Pour la connexion Google et le paiement, ajoutez aussi sur Vercel :
- `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET`, avec l'URL de retour `https://boite-ephemere.vercel.app/api/auth/google/callback`
- `FEDAPAY_SECRET_KEY`, et `FEDAPAY_ENV=live` une fois le compte FedaPay passé en production
- `APP_URL=https://boite-ephemere.vercel.app`
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `BETA_EMAIL` et `BETA_PASSWORD` pour créer les comptes administrateur et bêta au premier accès

Le compte FedaPay s'ouvre gratuitement. Les frais sont prélevés sur chaque paiement, sans abonnement obligatoire pour démarrer.

## Tests

```bash
npm test
npm run build
```
