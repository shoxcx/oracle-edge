# Oracle Edge — Site Vitrine (`flores-studio.tekao.fr/oracleedge`)

Site vitrine d'Oracle Edge (Flores Studio), conçu dans le même style spatial en verre fumé que le site Oracle LoL, configuré pour un hébergement sous `https://flores-studio.tekao.fr/oracleedge` et avec un unique abonnement **Free (0€)** sans système de paiement.

## Commandes

```bash
npm install
npm run dev      # http://localhost:3000/oracleedge/
npm run lint
npm run build    # Génère dist/ prêt pour /oracleedge/
npm run preview
```

## Déploiement sur `flores-studio.tekao.fr/oracleedge`

1. Exécuter `npm run build`.
2. Copier le contenu de `dist/` dans le dossier `public/oracleedge/` (ou le répertoire web `/oracleedge/`) de `flores-studio.tekao.fr`.
3. Sur Apache, si le `.htaccess` racine redirige tout vers `/index.html`, ajouter avant les règles React racine :

```apache
# Oracle Edge : normalisation URL + SPA fallback
RewriteRule ^oracleedge$ /oracleedge/ [NC,R=301,L]
RewriteCond %{REQUEST_URI} !^/oracleedge/
RewriteRule ^oracleedge/(.*)$ /oracleedge/$1 [NC,R=301,L]
RewriteRule ^oracleedge/$ oracleedge/index.html [L]
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteCond %{REQUEST_FILENAME} !-l
RewriteRule ^oracleedge/(.*)$ /oracleedge/index.html [L]
```
