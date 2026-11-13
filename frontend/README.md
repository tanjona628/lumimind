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
| Requêtes HTTP par domaine | `src/app/core/api/` |
| API historique encore utilisée par certains écrans | `src/app/services/api/api.services.ts` |
| Authentification et redirection | `src/app/services/auth/`, `src/app/services/redirect/` |
| Modèles partagés | `src/app/core/models/` |
| Composants et utilitaires réutilisables | `src/app/shared/`, `src/app/core/` |

## Suivre un appel API

1. Partir de la page concernée dans `src/app/pages/`.
2. Repérer le service injecté par la page : les écrans migrés utilisent un service de domaine dans `src/app/core/api/`; certains écrans utilisent encore `ApiService`.
3. Suivre la méthode dans le service correspondant. `ApiService` délègue désormais l’administration, l’utilisateur et les référentiels PLPF à leurs services de domaine.
4. Retrouver l’endpoint FastAPI dans `backend/app/routers/`.

La migration depuis `ApiService` se fait progressivement : conserver ses méthodes publiques le temps de migrer les écrans et centraliser les contrats partagés dans `src/app/core/models/`.

## Repères dans les templates HTML

Les pages manager utilisent des commentaires HTML courts avant les grandes zones : en-tête, filtres, formulaire, résultats, états vides et modales. Ils indiquent la responsabilité d’un bloc ou d’une branche `@if`, sans commenter chaque élément. Conserver cette convention lors de l’ajout d’une section.

## Vérifications

`npm run build` effectue la compilation Angular. `npm test` lance les tests unitaires configurés par le projet.
