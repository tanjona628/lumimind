# LumiMind

Plateforme de formation avec une interface Angular et une API FastAPI.

## Démarrage rapide

- [Frontend Angular](frontend/README.md) : installation, lancement, tests et carte de l’interface.
- [Backend FastAPI](backend/README.md) : configuration, lancement, migrations et carte de l’API.
- `docker compose up -d db` : démarre PostgreSQL pour le développement local.

## Parcours d’une requête

```text
Page Angular
  -> service métier / ApiService
  -> endpoint FastAPI dans backend/app/routers/
  -> service métier ou modèle SQLAlchemy
  -> base de données
```

Les documents GED et leurs fichiers sont gérés par le routeur GED et stockés sous `backend/storage/ged/`.

## Repères rapides

| Besoin | Point de départ |
| --- | --- |
| Ajouter une page ou modifier la navigation | `frontend/src/app/app.routes.ts` |
| Modifier les écrans par rôle | `frontend/src/app/pages/` |
| Modifier un appel HTTP frontend ou ses types | `frontend/src/app/services/api/api.services.ts` |
| Ajouter ou modifier un endpoint | `backend/app/routers/` |
| Modifier la logique métier des cours | `backend/app/services/course_service.py` |
| Modifier les tables ou validations | `backend/app/models/` et `backend/app/schemas/` |
| Modifier ou vérifier le schéma SQL | `backend/alembic/versions/` et `backend/tests/` |