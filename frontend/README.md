# Frontend

## Commandes

Depuis `frontend/` :

```bash
npm install
npm start
npm run build
npm test
```

L’application locale est servie sur `http://localhost:4200/`. La configuration de l’URL API se trouve dans `src/environments/`.

## Parcours du code

| Besoin | Emplacement |
| --- | --- |
| Routes, rôles et gardes | `src/app/app.routes.ts`, `src/app/guards/` |
| Écrans de l’apprenant, du manager et du superadmin | `src/app/pages/` |
| Coquilles et navigation des espaces | `src/app/layout/` |
| Requêtes HTTP et contrats TypeScript | `src/app/services/api/api.services.ts` |
| Authentification et redirection | `src/app/services/auth/`, `src/app/services/redirect/` |
| Modèles partagés entre les écrans | `src/app/models/` |
| Composants et utilitaires réutilisables | `src/app/shared/`, `src/app/core/` |

## Suivre un appel API

1. Partir de la page concernée dans `src/app/pages/`.
2. Repérer l’appel `ApiService` dans le fichier TypeScript de la page.
3. Suivre la méthode correspondante dans `src/app/services/api/api.services.ts`.
4. Retrouver l’endpoint FastAPI dans `backend/app/routers/`.

## Repères dans les templates HTML

Les pages manager utilisent des commentaires HTML courts avant les grandes zones : en-tête, filtres, formulaire, résultats, états vides et modales. Ils indiquent la responsabilité d’un bloc ou d’une branche `@if`, sans commenter chaque élément. Conserver cette convention lors de l’ajout d’une section.

## Vérifications

`npm run build` effectue la compilation Angular. `npm test` lance les tests unitaires configurés par le projet.
