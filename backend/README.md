# LumiMind — Backend FastAPI

## Description

API REST de la Plateforme de Formation LPF. Elle expose les 9 modules fonctionnels (BF-01 à BF-09) et sert le frontend Angular.

## Stack

- **FastAPI** — framework web asynchrone
- **SQLAlchemy 2.x** — ORM
- **Pydantic v2** — validation et schémas
- **Alembic** — migrations de base de données
- **Uvicorn** — serveur ASGI

## Démarrage

```bash
python -m venv .venv
.venv\Scripts\activate        # Windows
python -m pip install -r requirements.txt

infisical login                # une seule fois, si nécessaire
infisical init                 # associer ce dossier au projet Infisical
python app.py                  # secrets injectés automatiquement
```

## Migrations de base de données

Les modèles SQLAlchemy sont dans `app/models/entities.py` et Alembic gère les
migrations. Depuis le dossier `backend/` :

```powershell
$env:DATABASE_URL = "postgresql+psycopg2://USER:PASSWORD@HOST:5432/lumimind"
& .\.venv\Scripts\python.exe -m alembic upgrade head
```

Après une modification des modèles :

```powershell
& .\.venv\Scripts\python.exe -m alembic revision --autogenerate -m "description de la modification"
& .\.venv\Scripts\python.exe -m alembic upgrade head
```

La commande `upgrade head` ne supprime pas les tables existantes. Elle applique
les migrations manquantes sur la base indiquée par `DATABASE_URL`.

Le script utilise l'environnement Infisical `dev` par défaut. Ajoutez-y ces clés
backend avant le premier lancement : `DEBUG`, `DATABASE_URL`, `SECRET_KEY`,
`ACCESS_TOKEN_EXPIRE_MINUTES`, `ORIGINES_CORS`, `KEYCLOAK_URL`,
`KEYCLOAK_REALM`, `KEYCLOAK_CLIENT_ID`, `KEYCLOAK_CLIENT_SECRET`,
`KEYCLOAK_GROUP_APPRENANT`, `KEYCLOAK_GROUP_MANAGER` et
`KEYCLOAK_GROUP_SUPERADMIN`. Les valeurs du fichier `.env` local ne sont plus
chargées par l'application.

Pour choisir un autre environnement, définissez `INFISICAL_ENV`. Si le projet
n'est pas associé par `.infisical.json`, définissez aussi
`INFISICAL_PROJECT_ID`.

```powershell
$env:INFISICAL_ENV = "dev"
$env:INFISICAL_PROJECT_ID = "<project-id>"
python app.py
```

## Documentation API

Une fois le serveur lancé :

- Swagger UI : http://localhost:8000/docs
- ReDoc : http://localhost:8000/redoc

## Structure

```
backend/
├── app.py                  # Point d'entrée uvicorn
├── requirements.txt
├── .env.example
├── app/
│   ├── main.py             # Instance FastAPI + CORS
│   ├── config.py           # Configuration pydantic-settings
│   ├── models/             # Modèles SQLAlchemy (français)
│   ├── schemas/            # Schémas Pydantic (français)
│   ├── services/           # Logique métier (français)
│   ├── routers/            # Endpoints API (technique anglais)
│   └── core/               # Sécurité, base de données
└── tests/
```